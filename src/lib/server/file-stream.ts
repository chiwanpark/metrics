import { isJsonObject, parseLooseJson } from "./loose-json";
import type { FileStreamData, LineChunk } from "./runs";

const HISTORY_FILE = "wandb-history.jsonl";
const EVENTS_FILE = "wandb-events.jsonl";
const SUMMARY_FILE = "wandb-summary.json";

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
		preempting: body.preempting === true,
		complete: body.complete === true,
		exitCode: (exitCode as number | null | undefined) ?? null
	};
};
