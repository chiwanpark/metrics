import { compareKeys } from "../format";
import { pageCount, type PageQuery } from "../paging";
import type {
	ChartData,
	ChartSeries,
	CompareRun,
	Entry,
	LineRow,
	LogRow,
	LogStream,
	Paged,
	ProjectSummary,
	RewindItem,
	RunListItem,
	RunMeta
} from "../types";
import { isJsonObject, parseJsonWithNonFinite } from "./loose-json";
import {
	findProject,
	findRun,
	type LineStream,
	LOG_SELECT,
	RUN_SELECT,
	type RunRow,
	runState
} from "./runs";

interface RunListRow extends Omit<RunListItem, "tags"> {
	tags: string;
}

interface LineDataRow {
	segmentId: string;
	lineNum: number;
	rewindId: number | null;
	data: string;
}

export interface LineQuery extends PageQuery {
	includeRewound: boolean;
}

export interface LogQuery {
	page: number | null;
	size: number;
	stream: LogStream;
	search: string;
}

type LogRun = Pick<RunMeta, "id" | "logLineCount">;

export interface RunDetails {
	run: RunMeta;
	config: Entry[];
	summary: Entry[];
}

const parseTags = (tags: string): string[] => {
	try {
		const parsed: unknown = JSON.parse(tags);
		return Array.isArray(parsed) ? parsed.map(String) : [];
	} catch {
		return [];
	}
};

export const parseObject = (text: string | null): Record<string, unknown> => {
	if (text === null) {
		return {};
	}
	try {
		const parsed = parseJsonWithNonFinite(text);
		return isJsonObject(parsed) ? parsed : {};
	} catch {
		return {};
	}
};

const flatten = (value: unknown, key: string, out: Entry[]): void => {
	if (isJsonObject(value) && !("_type" in value) && Object.keys(value).length > 0) {
		for (const [childKey, child] of Object.entries(value)) {
			flatten(child, key ? `${key}.${childKey}` : childKey, out);
		}
		return;
	}
	out.push([key, value]);
};

export const toEntries = (object: Record<string, unknown>): Entry[] => {
	const entries: Entry[] = [];
	flatten(object, "", entries);
	return entries.toSorted(([a], [b]) => compareKeys(a, b));
};

const unwrapConfig = (config: Record<string, unknown>): Record<string, unknown> =>
	Object.fromEntries(
		Object.entries(config).map(([key, value]) => [
			key,
			isJsonObject(value) && "value" in value ? value.value : value
		])
	);

export const listProjects = async (db: D1Database): Promise<ProjectSummary[]> => {
	const { results } = await db
		.prepare(
			`SELECT p.name, p.created_at AS createdAt, COUNT(r.id) AS runCount,
				MAX(r.updated_at) AS updatedAt
			FROM projects p LEFT JOIN runs r ON r.project_id = p.id
			GROUP BY p.id
			ORDER BY COALESCE(MAX(r.updated_at), p.created_at) DESC, p.name`
		)
		.all<ProjectSummary>();
	return results;
};

export const listRuns = async (
	db: D1Database,
	projectName: string,
	query: PageQuery,
	now: number
): Promise<Paged<RunListItem> | null> => {
	const project = await findProject(db, projectName);
	if (!project) {
		return null;
	}
	const counted = await db
		.prepare("SELECT COUNT(*) AS total FROM runs WHERE project_id = ?")
		.bind(project.id)
		.first<{ total: number }>();
	const total = counted?.total ?? 0;
	const pages = pageCount(total, query.size);
	const page = Math.min(query.page, pages);
	const { results } = await db
		.prepare(
			`SELECT r.name, r.display_name AS displayName, r.state,
				r.created_at AS createdAt, r.updated_at AS updatedAt, r.heartbeat_at AS heartbeatAt,
				r.tags, r.group_name AS groupName, r.job_type AS jobType,
				r.history_line_count AS historyLineCount, r.events_line_count AS eventsLineCount,
				r.log_line_count AS logLineCount
			FROM runs r
			WHERE r.project_id = ?
			ORDER BY r.created_at DESC, r.id DESC
			LIMIT ? OFFSET ?`
		)
		.bind(project.id, query.size, (page - 1) * query.size)
		.all<RunListRow>();
	return {
		items: results.map((row) => ({
			...row,
			state: runState(row, now),
			tags: parseTags(row.tags)
		})),
		page,
		pages,
		size: query.size,
		total
	};
};

const toRunMeta = (run: RunRow, rewinds: RewindItem[], now: number): RunMeta => ({
	id: run.id,
	name: run.name,
	displayName: run.displayName,
	state: runState(run, now),
	createdAt: run.createdAt,
	updatedAt: run.updatedAt,
	heartbeatAt: run.heartbeatAt,
	tags: parseTags(run.tags),
	groupName: run.groupName,
	jobType: run.jobType,
	historyLineCount: run.historyLineCount,
	eventsLineCount: run.eventsLineCount,
	logLineCount: run.logLineCount,
	host: run.host,
	program: run.program,
	repo: run.repo,
	commit: run.commit,
	sweepName: run.sweepName,
	exitCode: run.exitCode,
	notes: run.notes,
	description: run.description,
	rewinds
});

export const readRunDetails = async (
	db: D1Database,
	projectName: string,
	runName: string,
	now: number
): Promise<RunDetails | null> => {
	const run = await findRun(db, projectName, runName);
	if (!run) {
		return null;
	}
	const rewinds = await db
		.prepare(
			`SELECT id, step, created_at AS createdAt FROM run_rewinds
			WHERE run_id = ? ORDER BY id`
		)
		.bind(run.id)
		.all<RewindItem>();
	return {
		run: toRunMeta(run, rewinds.results, now),
		config: toEntries(unwrapConfig(parseObject(run.config))),
		summary: toEntries(parseObject(run.summaryMetrics))
	};
};

const LINE_PAGE_SQL = {
	history: `SELECT segment_id AS segmentId, line_num AS lineNum, rewind_id AS rewindId, data
		FROM run_history
		WHERE run_id = ?1 AND line_num >= ?2 AND line_num < ?3 AND (?4 OR rewind_id IS NULL)
		ORDER BY line_num, rewind_id IS NULL, rewind_id, segment_id`,
	events: `SELECT segment_id AS segmentId, line_num AS lineNum, NULL AS rewindId, data
		FROM run_events
		WHERE run_id = ?1 AND line_num >= ?2 AND line_num < ?3
		ORDER BY line_num, segment_id`
} satisfies Record<LineStream, string>;

const toLineRow = (row: LineDataRow): LineRow => {
	let parsed: unknown = null;
	try {
		parsed = parseJsonWithNonFinite(row.data);
	} catch {
		parsed = null;
	}
	const values = isJsonObject(parsed) ? parsed : null;
	return {
		lineNum: row.lineNum,
		segmentId: row.segmentId,
		rewindId: row.rewindId,
		values,
		raw: values === null ? row.data : null
	};
};

const countLines = async (
	db: D1Database,
	stream: LineStream,
	run: Pick<RunMeta, "id" | "historyLineCount" | "eventsLineCount">,
	includeRewound: boolean
): Promise<number> => {
	if (stream === "events") {
		return run.eventsLineCount;
	}
	if (!includeRewound) {
		return run.historyLineCount;
	}
	const row = await db
		.prepare("SELECT MAX(line_num) + 1 AS total FROM run_history WHERE run_id = ?")
		.bind(run.id)
		.first<{ total: number | null }>();
	return Math.max(run.historyLineCount, row?.total ?? 0);
};

export const readLinePage = async (
	db: D1Database,
	stream: LineStream,
	run: Pick<RunMeta, "id" | "historyLineCount" | "eventsLineCount">,
	query: LineQuery
): Promise<Paged<LineRow>> => {
	const total = await countLines(db, stream, run, query.includeRewound);
	const pages = pageCount(total, query.size);
	const page = Math.min(query.page, pages);
	const start = (page - 1) * query.size;
	const params = [run.id, start, start + query.size];
	if (stream === "history") {
		params.push(query.includeRewound ? 1 : 0);
	}
	const { results } = await db
		.prepare(LINE_PAGE_SQL[stream])
		.bind(...params)
		.all<LineDataRow>();
	return { items: results.map(toLineRow), page, pages, size: query.size, total };
};

const toUtcTimestamp = (timestamp: string | null): string | null =>
	timestamp === null || /(?:Z|[+-]\d{2}:\d{2})$/.test(timestamp) ? timestamp : `${timestamp}Z`;

const logFilter = (query: LogQuery): { sql: string; params: string[] } => {
	const conditions: string[] = [];
	const params: string[] = [];
	if (query.stream === "stderr") {
		conditions.push("level = 'error'");
	} else if (query.stream === "stdout") {
		conditions.push("level <> 'error'");
	}
	if (query.search) {
		conditions.push("instr(lower(content), lower(?)) > 0");
		params.push(query.search);
	}
	return { sql: conditions.map((condition) => ` AND ${condition}`).join(""), params };
};

export const readLogPage = async (
	db: D1Database,
	run: LogRun,
	query: LogQuery
): Promise<Paged<LogRow>> => {
	const filter = logFilter(query);
	let total = run.logLineCount;
	if (filter.sql) {
		const counted = await db
			.prepare(`SELECT COUNT(*) AS total FROM run_logs WHERE run_id = ?${filter.sql}`)
			.bind(run.id, ...filter.params)
			.first<{ total: number }>();
		total = counted?.total ?? 0;
	}
	const pages = pageCount(total, query.size);
	const page = Math.min(query.page ?? pages, pages);
	const start = (page - 1) * query.size;
	const statement = filter.sql
		? db
			.prepare(
				`${LOG_SELECT} WHERE run_id = ?${filter.sql}
				ORDER BY line_num, segment_id LIMIT ? OFFSET ?`
			)
			.bind(run.id, ...filter.params, query.size, start)
		: db
			.prepare(
				`${LOG_SELECT} WHERE run_id = ? AND line_num >= ? AND line_num < ?
				ORDER BY line_num, segment_id`
			)
			.bind(run.id, start, start + query.size);
	const { results } = await statement.all<LogRow>();
	return {
		items: results.map((row) => ({ ...row, timestamp: toUtcTimestamp(row.timestamp) })),
		page,
		pages,
		size: query.size,
		total
	};
};

const CHART_POINTS: Record<LineStream, number> = { history: 500, events: 250 };

const roundSql = (value: string) => `CAST(printf('%.6g', ${value}) AS REAL)`;

const CHART_BUCKET = "line_num / CAST(?2 AS INTEGER)";
const CHART_DATA = "CASE WHEN json_valid(data, 6) THEN data ELSE '{}' END";
const CHART_NUMERIC = `j.type IN ('integer', 'real') AND abs(j.value) < 1e308
	AND substr(j.key, 1, 1) <> '_'`;
const CHART_TIME = `MIN(json_extract(${CHART_DATA}, '$._timestamp'))`;

const CHART_SQL: Record<LineStream, string> = {
	history: `WITH xs AS (
			SELECT ${CHART_BUCKET} AS bucket, ${CHART_TIME} AS time
			FROM run_history WHERE run_id = ?1 AND rewind_id IS NULL
			GROUP BY bucket
		),
		buckets AS (
			SELECT j.key AS key, ${CHART_BUCKET} AS bucket, MIN(h.step) AS x,
				AVG(j.value) AS mean, MIN(j.value) AS lo, MAX(j.value) AS hi
			FROM run_history h, json_each(${CHART_DATA}) j
			WHERE h.run_id = ?1 AND h.rewind_id IS NULL AND ${CHART_NUMERIC}
			GROUP BY j.key, bucket
		)
		SELECT b.key AS key, json_group_array(
			CASE WHEN b.lo < b.hi
			THEN json_array(b.x, xs.time, ${roundSql("b.mean")},
				${roundSql("b.lo")}, ${roundSql("b.hi")})
			ELSE json_array(b.x, xs.time, ${roundSql("b.mean")}) END
		) AS points
		FROM buckets b LEFT JOIN xs ON xs.bucket = b.bucket
		WHERE b.x IS NOT NULL GROUP BY b.key`,
	events: `WITH xs AS (
			SELECT ${CHART_BUCKET} AS bucket, MIN(json_extract(${CHART_DATA}, '$._runtime')) AS x,
				${CHART_TIME} AS time
			FROM run_events WHERE run_id = ?1
			GROUP BY bucket
		),
		buckets AS (
			SELECT j.key AS key, ${CHART_BUCKET} AS bucket, AVG(j.value) AS mean
			FROM run_events e, json_each(${CHART_DATA}) j
			WHERE e.run_id = ?1 AND ${CHART_NUMERIC}
			GROUP BY j.key, bucket
		)
		SELECT b.key AS key,
			json_group_array(json_array(xs.x, xs.time, ${roundSql("b.mean")})) AS points
		FROM buckets b JOIN xs ON xs.bucket = b.bucket
		WHERE xs.x IS NOT NULL GROUP BY b.key`
};

export const readChartData = async (
	db: D1Database,
	stream: LineStream,
	run: Pick<RunMeta, "id" | "historyLineCount" | "eventsLineCount">
): Promise<ChartData> => {
	const lines = stream === "history" ? run.historyLineCount : run.eventsLineCount;
	const stride = Math.max(1, Math.ceil(lines / CHART_POINTS[stream]));
	const { results } = await db
		.prepare(CHART_SQL[stream])
		.bind(run.id, stride)
		.all<ChartSeries>();
	return {
		stride,
		series: results.toSorted((a, b) => compareKeys(a.key, b.key))
	};
};

export const readCompareRuns = async (
	db: D1Database,
	projectName: string,
	names: string[],
	now: number
): Promise<CompareRun[] | null> => {
	const project = await findProject(db, projectName);
	if (!project) {
		return null;
	}
	if (names.length === 0) {
		return [];
	}
	const { results } = await db
		.prepare(
			`${RUN_SELECT} WHERE r.project_id = ? AND r.name IN (${names.map(() => "?").join(", ")})`
		)
		.bind(project.id, ...names)
		.all<RunRow>();
	const byName = new Map(results.map((run) => [run.name, run]));
	const runs = names.flatMap((name) => byName.get(name) ?? []);
	return Promise.all(
		runs.map(async (run) => {
			const [history, events] = await Promise.all([
				readChartData(db, "history", run),
				readChartData(db, "events", run)
			]);
			return {
				name: run.name,
				displayName: run.displayName,
				state: runState(run, now),
				createdAt: run.createdAt,
				updatedAt: run.updatedAt,
				heartbeatAt: run.heartbeatAt,
				tags: parseTags(run.tags),
				groupName: run.groupName,
				jobType: run.jobType,
				historyLineCount: run.historyLineCount,
				eventsLineCount: run.eventsLineCount,
				logLineCount: run.logLineCount,
				history,
				events
			};
		})
	);
};
