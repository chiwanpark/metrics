import { isJsonObject, parseLooseJson } from "./loose-json";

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
	userId: number | null;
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

export interface FileStreamData {
	segmentId: string;
	history: LineChunk | null;
	events: LineChunk | null;
	summary: string | null;
	preempting: boolean;
	complete: boolean;
	exitCode: number | null;
}

export type LineStream = "history" | "events";

export const CRASH_TIMEOUT_MS = 5 * 60 * 1000;

const RUN_SELECT = `SELECT
	r.id, r.project_id AS projectId, p.name AS projectName, r.name, r.user_id AS userId,
	r.display_name AS displayName, r.description, r.notes, r.state, r.config,
	r.summary_metrics AS summaryMetrics, r.tags, r.group_name AS groupName, r.job_type AS jobType,
	r.host, r.program, r.repo, r.commit_hash AS "commit", r.sweep_name AS sweepName,
	r.exit_code AS exitCode, r.history_line_count AS historyLineCount,
	r.events_line_count AS eventsLineCount, r.created_at AS createdAt, r.updated_at AS updatedAt,
	r.heartbeat_at AS heartbeatAt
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

export const findProject = (db: D1Database, name: string): Promise<ProjectRow | null> =>
	db
		.prepare("SELECT id, name, created_at AS createdAt FROM projects WHERE name = ?")
		.bind(name)
		.first<ProjectRow>();

const ensureProject = async (db: D1Database, name: string, now: string): Promise<ProjectRow> => {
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
	userId: number,
	fields: RunFields,
	now: string
): Promise<{ run: RunRow; inserted: boolean }> => {
	const existing = await findRun(db, projectName, runName);
	if (existing) {
		return { run: await updateRun(db, existing.id, fields, now), inserted: false };
	}
	const project = await ensureProject(db, projectName, now);
	const row = await db
		.prepare(
			`INSERT INTO runs (
				display_name, description, notes, config, summary_metrics, tags, group_name, job_type,
				host, program, repo, commit_hash, sweep_name, state, updated_at,
				project_id, name, user_id, created_at
			) VALUES (
				?1, ?2, ?3, ?4, ?5, COALESCE(?6, '[]'), ?7, ?8,
				?9, ?10, ?11, ?12, ?13, COALESCE(?14, 'running'), ?15,
				?16, ?17, ?18, ?15
			)
			ON CONFLICT (project_id, name) DO UPDATE SET ${RUN_FIELDS_SET}
			RETURNING id`
		)
		.bind(...fieldParams(fields, now), project.id, runName, userId)
		.first<{ id: number }>();
	if (!row) {
		throw new Error(`failed to create run ${projectName}/${runName}`);
	}
	return { run: await requireRun(db, row.id), inserted: true };
};

const readStep = (line: string): number | null => {
	try {
		const row = parseLooseJson(line);
		if (isJsonObject(row) && Number.isSafeInteger(row._step)) {
			return row._step as number;
		}
	} catch {
		return null;
	}
	return null;
};

const lineInsertStatements = (
	db: D1Database,
	stream: LineStream,
	run: { id: number; segmentId: string },
	chunk: LineChunk
): D1PreparedStatement[] => {
	const encoder = new TextEncoder();
	const statements: D1PreparedStatement[] = [];
	let items: string[] = [];
	let size = 2;
	const flush = () => {
		if (items.length > 0) {
			statements.push(
				db
					.prepare(LINE_INSERT_SQL[stream])
					.bind(run.id, run.segmentId, `[${items.join(",")}]`)
			);
		}
		items = [];
		size = 2;
	};
	chunk.content.forEach((line, index) => {
		const lineNum = chunk.offset + index;
		const step = stream === "history" ? readStep(line) : null;
		const item = JSON.stringify([lineNum, step, line]);
		const itemSize = encoder.encode(item).length + 1;
		if (itemSize > MAX_LINE_PARAM_BYTES) {
			console.warn(`skipping ${stream} line ${lineNum} of run ${run.id}: ${itemSize} bytes`);
			return;
		}
		if (size + itemSize > MAX_LINE_PARAM_BYTES) {
			flush();
		}
		items.push(item);
		size += itemSize;
	});
	flush();
	return statements;
};

export const recordFileStream = async (
	db: D1Database,
	runId: number,
	data: FileStreamData,
	now: string
): Promise<void> => {
	const statements: D1PreparedStatement[] = [];
	const target = { id: runId, segmentId: data.segmentId };
	if (data.history) {
		statements.push(...lineInsertStatements(db, "history", target, data.history));
	}
	if (data.events) {
		statements.push(...lineInsertStatements(db, "events", target, data.events));
	}
	const historyEnd = data.history ? data.history.offset + data.history.content.length : 0;
	const eventsEnd = data.events ? data.events.offset + data.events.content.length : 0;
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
					updated_at = ?6
				WHERE id = ?7`
			)
			.bind(
				historyEnd,
				eventsEnd,
				data.summary,
				state,
				data.complete ? data.exitCode : null,
				now,
				runId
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
