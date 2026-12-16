import { isJsonObject, parseJsonWithNonFinite, stringifyWithNonFinite } from "../loose-json";
import { MAX_SUMMARY_KEY_LENGTH, MAX_SUMMARY_VALUE_LENGTH, parseValueText } from "../summary-value";
import { UserError } from "./errors";
import { toPathEntries } from "./viewer";

export const MAX_TAG_LENGTH = 64;
const SUMMARY_ATTEMPTS = 3;

type JsonObject = Record<string, unknown>;

export const checkTag = (value: string): string => {
	const tag = value.trim();
	if (!tag) {
		throw new UserError("Enter a tag.");
	}
	if (tag.length > MAX_TAG_LENGTH) {
		throw new UserError(`A tag can have at most ${MAX_TAG_LENGTH} characters.`);
	}
	return tag;
};

export const addRunTag = async (db: D1Database, runId: number, tag: string): Promise<void> => {
	await db
		.prepare(
			`UPDATE runs SET tags = json_insert(tags, '$[#]', ?2)
			WHERE id = ?1 AND NOT EXISTS (SELECT 1 FROM json_each(runs.tags) WHERE value = ?2)`
		)
		.bind(runId, tag)
		.run();
};

export const removeRunTag = async (db: D1Database, runId: number, tag: string): Promise<void> => {
	await db
		.prepare(
			`UPDATE runs SET tags = (
				SELECT json_group_array(value) FROM json_each(runs.tags) WHERE value IS NOT ?2
			) WHERE id = ?1`
		)
		.bind(runId, tag)
		.run();
};

export const checkSummaryKey = (value: string): string => {
	const key = value.trim();
	if (!key) {
		throw new UserError("Enter a key.");
	}
	if (key.length > MAX_SUMMARY_KEY_LENGTH) {
		throw new UserError(`A key can have at most ${MAX_SUMMARY_KEY_LENGTH} characters.`);
	}
	return key;
};

export const parseSummaryValue = (text: string): unknown => {
	if (text.trim() === "") {
		throw new UserError('Enter a value. To save an empty string, enter "".');
	}
	if (text.length > MAX_SUMMARY_VALUE_LENGTH) {
		throw new UserError(`A value can have at most ${MAX_SUMMARY_VALUE_LENGTH} characters.`);
	}
	return parseValueText(text);
};

export const parseSummaryPath = (text: string): string[] => {
	let path: unknown;
	try {
		path = JSON.parse(text);
	} catch {
		path = null;
	}
	if (
		!Array.isArray(path)
		|| path.length === 0
		|| !path.every((part): part is string => typeof part === "string")
	) {
		throw new UserError("The summary key is not valid.");
	}
	return path;
};

const setOwn = (object: JsonObject, key: string, value: unknown): void => {
	Object.defineProperty(object, key, {
		value,
		enumerable: true,
		writable: true,
		configurable: true
	});
};

const findParents = (summary: JsonObject, path: string[]): JsonObject[] | null => {
	const parents = [summary];
	for (const part of path.slice(0, -1)) {
		const parent = parents.at(-1) as JsonObject;
		const child = Object.hasOwn(parent, part) ? parent[part] : undefined;
		if (!isJsonObject(child)) {
			return null;
		}
		parents.push(child);
	}
	const leaf = path.at(-1) as string;
	return Object.hasOwn(parents.at(-1) as JsonObject, leaf) ? parents : null;
};

const requireParents = (summary: JsonObject, path: string[]): JsonObject[] => {
	const parents = findParents(summary, path);
	if (!parents) {
		throw new UserError(`The summary key "${path.join(".")}" does not exist.`);
	}
	return parents;
};

export type SummaryEdit = (summary: JsonObject) => void;

export const addSummaryKey = (key: string, value: unknown): SummaryEdit => (summary) => {
	if (
		Object.hasOwn(summary, key) || toPathEntries(summary).some(([existing]) => existing === key)
	) {
		throw new UserError(`The summary key "${key}" already exists.`);
	}
	setOwn(summary, key, value);
};

export const setSummaryValue = (path: string[], value: unknown): SummaryEdit => (summary) => {
	const parents = requireParents(summary, path);
	setOwn(parents.at(-1) as JsonObject, path.at(-1) as string, value);
};

export const deleteSummaryKey = (path: string[]): SummaryEdit => (summary) => {
	const parents = requireParents(summary, path);
	for (let depth = path.length - 1; depth >= 0; depth--) {
		const parent = parents[depth];
		delete parent[path[depth]];
		if (depth === 0 || Object.keys(parent).length > 0) {
			break;
		}
	}
};

const parseSummary = (text: string | null): JsonObject => {
	if (text === null) {
		return {};
	}
	let summary: unknown;
	try {
		summary = parseJsonWithNonFinite(text);
	} catch {
		summary = null;
	}
	if (!isJsonObject(summary)) {
		throw new UserError("The summary of the run is not a JSON object.");
	}
	return summary;
};

export const editRunSummary = async (
	db: D1Database,
	runId: number,
	edit: SummaryEdit
): Promise<void> => {
	for (let attempt = 0; attempt < SUMMARY_ATTEMPTS; attempt++) {
		const row = await db
			.prepare("SELECT summary_metrics AS summary FROM runs WHERE id = ?")
			.bind(runId)
			.first<{ summary: string | null }>();
		if (!row) {
			throw new UserError("The run does not exist.");
		}
		const summary = parseSummary(row.summary);
		edit(summary);
		const result = await db
			.prepare("UPDATE runs SET summary_metrics = ?3 WHERE id = ?1 AND summary_metrics IS ?2")
			.bind(runId, row.summary, stringifyWithNonFinite(summary))
			.run();
		if (result.meta.changes > 0) {
			return;
		}
	}
	throw new UserError("The summary changed while saving. Try again.");
};
