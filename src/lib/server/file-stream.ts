import { isJsonObject, parseLooseJson } from "../loose-json";
import type { FileStreamData, LineChunk, LogChunk, LogLine } from "./runs";

const HISTORY_FILE = "wandb-history.jsonl";
const EVENTS_FILE = "wandb-events.jsonl";
const SUMMARY_FILE = "wandb-summary.json";
const OUTPUT_FILE = "output.log";

const LEGACY_LOG_LINE =
	/^(ERROR )?(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?) (.*)$/s;

export class FileStreamRequestError extends Error {}

const readChunk = (files: Record<string, unknown>, name: string): LineChunk | null => {
	const chunk = files[name];
	if (chunk === undefined || chunk === null) {
		return null;
	}
	if (
		!isJsonObject(chunk)
		|| !Number.isSafeInteger(chunk.offset)
		|| (chunk.offset as number) < 0
		|| !Array.isArray(chunk.content)
		|| !chunk.content.every((line) => typeof line === "string")
	) {
		throw new FileStreamRequestError(`files["${name}"] must be {offset, content: string[]}`);
	}
	return { offset: chunk.offset as number, content: chunk.content as string[] };
};

const readSummary = (chunk: LineChunk | null): string | null => {
	const summary = chunk?.content.at(-1);
	if (summary === undefined) {
		return null;
	}
	try {
		if (isJsonObject(parseLooseJson(summary))) {
			return summary;
		}
	} catch {
		console.warn("ignoring summary that is not valid JSON");
		return null;
	}
	console.warn("ignoring summary that is not a JSON object");
	return null;
};

const optionalString = (value: unknown): string | null => typeof value === "string" ? value : null;

const parseStructuredLogLine = (line: string): LogLine | null => {
	let parsed: unknown;
	try {
		parsed = JSON.parse(line);
	} catch {
		return null;
	}
	if (!isJsonObject(parsed) || typeof parsed.content !== "string") {
		return null;
	}
	return {
		level: optionalString(parsed.level) ?? "",
		label: optionalString(parsed.label) ?? "",
		timestamp: optionalString(parsed.ts),
		content: parsed.content
	};
};

const parseLogLine = (line: string): LogLine => {
	if (line.startsWith("{")) {
		const structured = parseStructuredLogLine(line);
		if (structured) {
			return structured;
		}
	}
	const legacy = LEGACY_LOG_LINE.exec(line);
	if (!legacy) {
		return { level: "", label: "", timestamp: null, content: line };
	}
	return { level: legacy[1] ? "error" : "", label: "", timestamp: legacy[2], content: legacy[3] };
};

const readLogs = (chunk: LineChunk | null): LogChunk | null =>
	chunk && { offset: chunk.offset, lines: chunk.content.map(parseLogLine) };

export const parseFileStreamRequest = (
	body: unknown,
	segmentId: string
): FileStreamData => {
	if (!isJsonObject(body)) {
		throw new FileStreamRequestError("request body must be a JSON object");
	}
	const files = body.files ?? {};
	if (!isJsonObject(files)) {
		throw new FileStreamRequestError("files must be an object");
	}
	const exitCode = body.exitcode;
	if (exitCode !== undefined && exitCode !== null && !Number.isSafeInteger(exitCode)) {
		throw new FileStreamRequestError("exitcode must be an integer");
	}
	return {
		segmentId,
		history: readChunk(files, HISTORY_FILE),
		events: readChunk(files, EVENTS_FILE),
		summary: readSummary(readChunk(files, SUMMARY_FILE)),
		logs: readLogs(readChunk(files, OUTPUT_FILE)),
		preempting: body.preempting === true,
		complete: body.complete === true,
		exitCode: (exitCode as number | null | undefined) ?? null
	};
};
