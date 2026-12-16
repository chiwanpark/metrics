import { isJsonObject, parseLooseJson } from "../loose-json";
import type { LineStream } from "../types";

export interface ProjectRow {
	id: number;
	name: string;
	createdAt: string;
}

export interface RunRow {
	id: number;
	projectId: number;
	projectName: string;
	name: string;
	displayName: string | null;
	description: string | null;
	notes: string | null;
	state: string;
	config: string | null;
	summaryMetrics: string | null;
	tags: string;
	groupName: string | null;
	jobType: string | null;
	host: string | null;
	program: string | null;
	repo: string | null;
	commit: string | null;
	sweepName: string | null;
	exitCode: number | null;
	historyLineCount: number;
	eventsLineCount: number;
	logLineCount: number;
	historyKeys: string | null;
	eventsKeys: string | null;
	createdAt: string;
	updatedAt: string;
	heartbeatAt: string | null;
}

export interface RunFields {
	displayName: string | null;
	description: string | null;
	notes: string | null;
	config: string | null;
	summaryMetrics: string | null;
	tags: string[] | null;
	groupName: string | null;
	jobType: string | null;
	host: string | null;
	program: string | null;
	repo: string | null;
	commit: string | null;
	sweepName: string | null;
	state: string | null;
}

export interface LineChunk {
	offset: number;
	content: string[];
}

export interface LogLine {
	level: string;
	label: string;
	timestamp: string | null;
	content: string;
}

export interface LogChunk {
	offset: number;
	lines: LogLine[];
}

export interface LogLineRow extends LogLine {
	segmentId: string;
	lineNum: number;
}

export interface LogPosition {
	lineNum: number;
	segmentId: string;
}

export interface LogLineQuery {
	after: LogPosition | null;
	before: LogPosition | null;
	limit: number;
	fromEnd: boolean;
}

export interface FileStreamData {
	segmentId: string;
	history: LineChunk | null;
	events: LineChunk | null;
	summary: string | null;
	logs: LogChunk | null;
	preempting: boolean;
	complete: boolean;
	exitCode: number | null;
}

export type { LineStream } from "../types";

interface RunSize {
	id: number;
	historyLineCount: number;
	eventsLineCount: number;
	logLineCount: number;
}

type RunSizeCount = Exclude<keyof RunSize, "id">;

export const CRASH_TIMEOUT_MS = 5 * 60 * 1000;

export const RUN_SELECT = `SELECT
	r.id, r.project_id AS projectId, p.name AS projectName, r.name,
	r.display_name AS displayName, r.description, r.notes, r.state, r.config,
	r.summary_metrics AS summaryMetrics, r.tags, r.group_name AS groupName, r.job_type AS jobType,
	r.host, r.program, r.repo, r.commit_hash AS "commit", r.sweep_name AS sweepName,
	r.exit_code AS exitCode, r.history_line_count AS historyLineCount,
	r.events_line_count AS eventsLineCount, r.log_line_count AS logLineCount,
	r.history_keys AS historyKeys, r.events_keys AS eventsKeys,
	r.created_at AS createdAt, r.updated_at AS updatedAt, r.heartbeat_at AS heartbeatAt
FROM runs r JOIN projects p ON p.id = r.project_id`;

const RUN_FIELDS_SET = `display_name = COALESCE(?1, display_name),
	description = COALESCE(?2, description),
	notes = COALESCE(?3, notes),
	config = COALESCE(?4, config),
	summary_metrics = COALESCE(?5, summary_metrics),
	tags = COALESCE(?6, tags),
	group_name = COALESCE(?7, group_name),
	job_type = COALESCE(?8, job_type),
	host = COALESCE(?9, host),
	program = COALESCE(?10, program),
	repo = COALESCE(?11, repo),
	commit_hash = COALESCE(?12, commit_hash),
	sweep_name = COALESCE(?13, sweep_name),
	state = COALESCE(?14, state),
	updated_at = ?15`;

const MAX_LINE_PARAM_BYTES = 1_900_000;

const DELETE_CHUNK_LINES = 100_000;

const RUN_SIZE_SELECT = `SELECT id, history_line_count AS historyLineCount,
	events_line_count AS eventsLineCount, log_line_count AS logLineCount FROM runs`;

const LINE_TABLES: [table: string, count: RunSizeCount][] = [
	["run_history", "historyLineCount"],
	["run_events", "eventsLineCount"],
	["run_logs", "logLineCount"]
];

export const LINE_TABLE: Record<LineStream, string> = {
	history: "run_history",
	events: "run_events"
};

export const KEYS_COLUMN: Record<LineStream, string> = {
	history: "history_keys",
	events: "events_keys"
};

const KEYS_MERGE_SQL = (stream: LineStream) => `UPDATE runs SET ${KEYS_COLUMN[stream]} = (
		SELECT json_group_array(key) FROM (
			SELECT value AS key FROM json_each(runs.${KEYS_COLUMN[stream]})
			UNION SELECT value FROM json_each(?2)
		)
	) WHERE id = ?1 AND ${KEYS_COLUMN[stream]} IS NOT NULL`;

const LINE_INSERT_SQL: Record<LineStream, string> = {
	history: `INSERT INTO run_history (run_id, segment_id, line_num, step, data)
		SELECT ?1, ?2, json_extract(j.value, '$[0]'), json_extract(j.value, '$[1]'),
			json_extract(j.value, '$[2]')
		FROM json_each(?3) AS j WHERE true
		ON CONFLICT (run_id, segment_id, line_num)
		DO UPDATE SET step = excluded.step, data = excluded.data`,
	events: `INSERT INTO run_events (run_id, segment_id, line_num, data)
		SELECT ?1, ?2, json_extract(j.value, '$[0]'), json_extract(j.value, '$[2]')
		FROM json_each(?3) AS j WHERE true
		ON CONFLICT (run_id, segment_id, line_num) DO UPDATE SET data = excluded.data`
};

const LOG_INSERT_SQL = `INSERT INTO run_logs
		(run_id, segment_id, line_num, level, label, timestamp, content)
	SELECT ?1, ?2, json_extract(j.value, '$[0]'), json_extract(j.value, '$[1]'),
		json_extract(j.value, '$[2]'), json_extract(j.value, '$[3]'), json_extract(j.value, '$[4]')
	FROM json_each(?3) AS j WHERE true
	ON CONFLICT (run_id, segment_id, line_num)
	DO UPDATE SET level = excluded.level, label = excluded.label, timestamp = excluded.timestamp,
		content = excluded.content`;

export const LOG_SELECT =
	`SELECT segment_id AS segmentId, line_num AS lineNum, level, label, timestamp,
	content FROM run_logs`;

const LINE_TAIL_SQL: Record<LineStream, string> = {
	history: `SELECT data FROM run_history WHERE run_id = ? AND rewind_id IS NULL
		ORDER BY line_num DESC, segment_id DESC LIMIT ?`,
	events: `SELECT data FROM run_events WHERE run_id = ?
		ORDER BY line_num DESC, segment_id DESC LIMIT ?`
};

const fieldParams = (fields: RunFields, now: string) => [
	fields.displayName,
	fields.description,
	fields.notes,
	fields.config,
	fields.summaryMetrics,
	fields.tags === null ? null : JSON.stringify(fields.tags),
	fields.groupName,
	fields.jobType,
	fields.host,
	fields.program,
	fields.repo,
	fields.commit,
	fields.sweepName,
	fields.state,
	now
];

const PROJECT_SELECT = "SELECT id, name, created_at AS createdAt FROM projects";

export const findProject = (db: D1Database, name: string): Promise<ProjectRow | null> =>
	db.prepare(`${PROJECT_SELECT} WHERE name = ?`).bind(name).first<ProjectRow>();

export const findProjectById = (db: D1Database, id: number): Promise<ProjectRow | null> =>
	db.prepare(`${PROJECT_SELECT} WHERE id = ?`).bind(id).first<ProjectRow>();

export const ensureProject = async (
	db: D1Database,
	name: string,
	now: string
): Promise<ProjectRow> => {
	const project = await db
		.prepare(
			`INSERT INTO projects (name, created_at) VALUES (?, ?)
			ON CONFLICT (name) DO UPDATE SET name = excluded.name
			RETURNING id, name, created_at AS createdAt`
		)
		.bind(name, now)
		.first<ProjectRow>();
	if (!project) {
		throw new Error(`failed to create project ${name}`);
	}
	return project;
};

export const findRunById = (db: D1Database, id: number): Promise<RunRow | null> =>
	db.prepare(`${RUN_SELECT} WHERE r.id = ?`).bind(id).first<RunRow>();

export const findRun = (
	db: D1Database,
	projectName: string,
	runName: string
): Promise<RunRow | null> =>
	db
		.prepare(`${RUN_SELECT} WHERE p.name = ? AND r.name = ?`)
		.bind(projectName, runName)
		.first<RunRow>();

const requireRun = async (db: D1Database, id: number): Promise<RunRow> => {
	const run = await findRunById(db, id);
	if (!run) {
		throw new Error(`run ${id} disappeared`);
	}
	return run;
};

export const updateRun = async (
	db: D1Database,
	runId: number,
	fields: RunFields,
	now: string
): Promise<RunRow> => {
	await db
		.prepare(`UPDATE runs SET ${RUN_FIELDS_SET} WHERE id = ?16`)
		.bind(...fieldParams(fields, now), runId)
		.run();
	return requireRun(db, runId);
};

export const upsertRun = async (
	db: D1Database,
	projectName: string,
	runName: string,
	fields: RunFields,
	now: string
): Promise<{ run: RunRow; inserted: boolean } | null> => {
	const existing = await findRun(db, projectName, runName);
	if (existing) {
		return { run: await updateRun(db, existing.id, fields, now), inserted: false };
	}
	const deleted = await db
		.prepare("SELECT 1 AS deleted FROM deleted_runs WHERE project_name = ? AND run_name = ?")
		.bind(projectName, runName)
		.first<{ deleted: number }>();
	if (deleted) {
		return null;
	}
	const project = await ensureProject(db, projectName, now);
	const row = await db
		.prepare(
			`INSERT INTO runs (
				display_name, description, notes, config, summary_metrics, tags, group_name, job_type,
				host, program, repo, commit_hash, sweep_name, state, updated_at,
				project_id, name, created_at, history_keys, events_keys
			) VALUES (
				?1, ?2, ?3, ?4, ?5, COALESCE(?6, '[]'), ?7, ?8,
				?9, ?10, ?11, ?12, ?13, COALESCE(?14, 'running'), ?15,
				?16, ?17, ?15, '[]', '[]'
			)
			ON CONFLICT (project_id, name) DO UPDATE SET ${RUN_FIELDS_SET}
			RETURNING id`
		)
		.bind(...fieldParams(fields, now), project.id, runName)
		.first<{ id: number }>();
	if (!row) {
		throw new Error(`failed to create run ${projectName}/${runName}`);
	}
	return { run: await requireRun(db, row.id), inserted: true };
};

const parseLine = (line: string): Record<string, unknown> | null => {
	try {
		const row = parseLooseJson(line);
		return isJsonObject(row) ? row : null;
	} catch {
		return null;
	}
};

const addChartKeys = (row: Record<string, unknown>, keys: Set<string>): void => {
	for (const [key, value] of Object.entries(row)) {
		if (typeof value === "number" && !key.startsWith("_")) {
			keys.add(key);
		}
	}
};

const parseKeys = (keys: string | null): Set<string> | null => {
	if (keys === null) {
		return null;
	}
	try {
		const parsed: unknown = JSON.parse(keys);
		return new Set(Array.isArray(parsed) ? parsed.map(String) : []);
	} catch {
		return new Set();
	}
};

const bulkInsertStatements = (
	db: D1Database,
	sql: string,
	name: string,
	run: { id: number; segmentId: string },
	items: { lineNum: number; item: string }[]
): D1PreparedStatement[] => {
	const encoder = new TextEncoder();
	const statements: D1PreparedStatement[] = [];
	let batch: string[] = [];
	let size = 2;
	const flush = () => {
		if (batch.length > 0) {
			statements.push(db.prepare(sql).bind(run.id, run.segmentId, `[${batch.join(",")}]`));
		}
		batch = [];
		size = 2;
	};
	for (const { lineNum, item } of items) {
		const itemSize = encoder.encode(item).length + 1;
		if (itemSize > MAX_LINE_PARAM_BYTES) {
			console.warn(`skipping ${name} line ${lineNum} of run ${run.id}: ${itemSize} bytes`);
			continue;
		}
		if (size + itemSize > MAX_LINE_PARAM_BYTES) {
			flush();
		}
		batch.push(item);
		size += itemSize;
	}
	flush();
	return statements;
};

const lineInsertStatements = (
	db: D1Database,
	stream: LineStream,
	run: { id: number; segmentId: string; keys: string | null },
	chunk: LineChunk
): D1PreparedStatement[] => {
	const keys = new Set<string>();
	const statements = bulkInsertStatements(
		db,
		LINE_INSERT_SQL[stream],
		stream,
		run,
		chunk.content.map((line, index) => {
			const lineNum = chunk.offset + index;
			const row = parseLine(line);
			if (row) {
				addChartKeys(row, keys);
			}
			const step = stream === "history" && row && Number.isSafeInteger(row._step)
				? (row._step as number)
				: null;
			return { lineNum, item: JSON.stringify([lineNum, step, line]) };
		})
	);
	const known = parseKeys(run.keys);
	const added = known ? [...keys].filter((key) => !known.has(key)) : [...keys];
	if (added.length > 0) {
		statements.push(
			db.prepare(KEYS_MERGE_SQL(stream)).bind(run.id, JSON.stringify(added))
		);
	}
	return statements;
};

const logInsertStatements = (
	db: D1Database,
	run: { id: number; segmentId: string },
	chunk: LogChunk
): D1PreparedStatement[] =>
	bulkInsertStatements(
		db,
		LOG_INSERT_SQL,
		"log",
		run,
		chunk.lines.map((line, index) => {
			const lineNum = chunk.offset + index;
			return {
				lineNum,
				item: JSON.stringify([lineNum, line.level, line.label, line.timestamp, line.content])
			};
		})
	);

export const recordFileStream = async (
	db: D1Database,
	run: Pick<RunRow, "id" | "historyKeys" | "eventsKeys">,
	data: FileStreamData,
	now: string
): Promise<void> => {
	const statements: D1PreparedStatement[] = [];
	const runId = run.id;
	const target = { id: runId, segmentId: data.segmentId };
	if (data.history) {
		statements.push(
			...lineInsertStatements(db, "history", { ...target, keys: run.historyKeys }, data.history)
		);
	}
	if (data.events) {
		statements.push(
			...lineInsertStatements(db, "events", { ...target, keys: run.eventsKeys }, data.events)
		);
	}
	if (data.logs) {
		statements.push(...logInsertStatements(db, target, data.logs));
	}
	const historyEnd = data.history ? data.history.offset + data.history.content.length : 0;
	const eventsEnd = data.events ? data.events.offset + data.events.content.length : 0;
	const logsEnd = data.logs ? data.logs.offset + data.logs.lines.length : 0;
	let state = "running";
	if (data.complete) {
		state = data.exitCode ? "failed" : "finished";
	} else if (data.preempting) {
		state = "preempting";
	}
	statements.push(
		db
			.prepare(
				`UPDATE runs SET
					history_line_count = MAX(history_line_count, ?1),
					events_line_count = MAX(events_line_count, ?2),
					summary_metrics = COALESCE(?3, summary_metrics),
					state = ?4,
					exit_code = ?5,
					heartbeat_at = ?6,
					updated_at = ?6,
					log_line_count = MAX(log_line_count, ?8)
				WHERE id = ?7`
			)
			.bind(
				historyEnd,
				eventsEnd,
				data.summary,
				state,
				data.complete ? data.exitCode : null,
				now,
				runId,
				logsEnd
			)
	);
	await db.batch(statements);
};

export const readLineTail = async (
	db: D1Database,
	stream: LineStream,
	runId: number,
	limit: number
): Promise<string[]> => {
	const { results } = await db
		.prepare(LINE_TAIL_SQL[stream])
		.bind(runId, limit)
		.all<{ data: string }>();
	return results.map((row) => row.data).toReversed();
};

export const readLogLines = async (
	db: D1Database,
	runId: number,
	query: LogLineQuery
): Promise<{ rows: LogLineRow[]; hasMore: boolean }> => {
	const conditions = ["run_id = ?"];
	const params: (number | string)[] = [runId];
	if (query.after) {
		conditions.push("(line_num, segment_id) > (?, ?)");
		params.push(query.after.lineNum, query.after.segmentId);
	}
	if (query.before) {
		conditions.push("(line_num, segment_id) < (?, ?)");
		params.push(query.before.lineNum, query.before.segmentId);
	}
	const order = query.fromEnd ? "DESC" : "ASC";
	const { results } = await db
		.prepare(
			`${LOG_SELECT} WHERE ${conditions.join(" AND ")}
			ORDER BY line_num ${order}, segment_id ${order} LIMIT ?`
		)
		.bind(...params, query.limit + 1)
		.all<LogLineRow>();
	const rows = results.slice(0, query.limit);
	return { rows: query.fromEnd ? rows.toReversed() : rows, hasMore: results.length > query.limit };
};

export const rewindRun = async (
	db: D1Database,
	runId: number,
	step: number,
	now: string
): Promise<RunRow> => {
	await db.batch([
		db
			.prepare(
				`INSERT INTO run_rewinds (run_id, step, config, summary_metrics, created_at)
				SELECT id, ?2, config, summary_metrics, ?3 FROM runs WHERE id = ?1`
			)
			.bind(runId, step, now),
		db
			.prepare(
				`UPDATE run_history
				SET rewind_id = (SELECT MAX(id) FROM run_rewinds WHERE run_id = ?1)
				WHERE run_id = ?1 AND rewind_id IS NULL AND step > ?2`
			)
			.bind(runId, step),
		db
			.prepare(
				`UPDATE runs SET
					history_line_count = COALESCE(
						(SELECT MAX(line_num) + 1 FROM run_history
						WHERE run_id = ?1 AND rewind_id IS NULL),
						0
					),
					summary_metrics = NULL, state = 'running', exit_code = NULL,
					heartbeat_at = ?2, updated_at = ?2
				WHERE id = ?1`
			)
			.bind(runId, now)
	]);
	return requireRun(db, runId);
};

const markDeleted = (db: D1Database, where: string, param: number | string, now: string) =>
	db
		.prepare(
			`INSERT INTO deleted_runs (project_name, run_name, deleted_at)
			SELECT p.name, r.name, ?2 FROM runs r JOIN projects p ON p.id = r.project_id
			WHERE ${where}
			ON CONFLICT (project_name, run_name) DO UPDATE SET deleted_at = excluded.deleted_at`
		)
		.bind(param, now);

const deleteRunRows = async (db: D1Database, ids: number[], now: string): Promise<void> => {
	if (ids.length === 0) {
		return;
	}
	const param = JSON.stringify(ids);
	await db.batch([
		markDeleted(db, "r.id IN (SELECT value FROM json_each(?1))", param, now),
		db.prepare("DELETE FROM runs WHERE id IN (SELECT value FROM json_each(?))").bind(param)
	]);
};

const deleteLargeRun = async (db: D1Database, run: RunSize, now: string): Promise<void> => {
	for (const [table, count] of LINE_TABLES) {
		for (let end = DELETE_CHUNK_LINES; end < run[count]; end += DELETE_CHUNK_LINES) {
			await db
				.prepare(`DELETE FROM ${table} WHERE run_id = ? AND line_num < ?`)
				.bind(run.id, end)
				.run();
		}
	}
	await deleteRunRows(db, [run.id], now);
};

const deleteRunSizes = async (db: D1Database, runs: RunSize[], now: string): Promise<void> => {
	let group: number[] = [];
	let groupLines = 0;
	for (const run of runs) {
		const lines = run.historyLineCount + run.eventsLineCount + run.logLineCount;
		if (lines > DELETE_CHUNK_LINES) {
			await deleteLargeRun(db, run, now);
			continue;
		}
		if (groupLines + lines > DELETE_CHUNK_LINES) {
			await deleteRunRows(db, group, now);
			group = [];
			groupLines = 0;
		}
		group.push(run.id);
		groupLines += lines;
	}
	await deleteRunRows(db, group, now);
};

export const deleteRun = async (db: D1Database, runId: number, now: string): Promise<void> => {
	const run = await db.prepare(`${RUN_SIZE_SELECT} WHERE id = ?`).bind(runId).first<RunSize>();
	await deleteRunSizes(db, run ? [run] : [], now);
};

export const deleteRunsByName = async (
	db: D1Database,
	projectId: number,
	names: string[],
	now: string
): Promise<number> => {
	const { results } = await db
		.prepare(
			`${RUN_SIZE_SELECT} WHERE project_id = ? AND name IN (SELECT value FROM json_each(?))`
		)
		.bind(projectId, JSON.stringify(names))
		.all<RunSize>();
	await deleteRunSizes(db, results, now);
	return results.length;
};

export const deleteProject = async (
	db: D1Database,
	projectId: number,
	now: string
): Promise<void> => {
	const { results } = await db
		.prepare(`${RUN_SIZE_SELECT} WHERE project_id = ?`)
		.bind(projectId)
		.all<RunSize>();
	await deleteRunSizes(db, results, now);
	await db.batch([
		markDeleted(db, "r.project_id = ?1", projectId, now),
		db.prepare("DELETE FROM projects WHERE id = ?").bind(projectId)
	]);
};

export const runState = (
	run: Pick<RunRow, "state" | "heartbeatAt" | "updatedAt">,
	now: number
): string => {
	if (run.state !== "running") {
		return run.state;
	}
	const lastSeen = Date.parse(run.heartbeatAt ?? run.updatedAt);
	return now - lastSeen > CRASH_TIMEOUT_MS ? "crashed" : run.state;
};
