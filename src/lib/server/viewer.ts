import { stripAnsi } from "../ansi";
import { compareKeys } from "../format";
import { isJsonObject, parseJsonWithNonFinite } from "../loose-json";
import { pageCount, type PageQuery } from "../paging";
import type {
	ChartData,
	ChartDataRequest,
	ChartDataResponse,
	ChartIndex,
	ChartSeries,
	CompareRun,
	Entry,
	LineRow,
	LogPage,
	LogRow,
	LogSegment,
	LogStream,
	Paged,
	PathEntry,
	ProjectSummary,
	RewindItem,
	RunChartData,
	RunListItem,
	RunMeta
} from "../types";
import {
	findProject,
	findRun,
	KEYS_COLUMN,
	LINE_TABLE,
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
	segment: number | null;
}

type LogRun = Pick<RunMeta, "id">;

export interface RunDetails {
	run: RunMeta;
	config: Entry[];
	summary: PathEntry[];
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

const flatten = (value: unknown, path: string[], out: PathEntry[]): void => {
	if (
		isJsonObject(value)
		&& (path.length === 0 || (!("_type" in value) && Object.keys(value).length > 0))
	) {
		for (const [childKey, child] of Object.entries(value)) {
			flatten(child, [...path, childKey], out);
		}
		return;
	}
	out.push([path.join("."), value, path]);
};

export const toPathEntries = (object: Record<string, unknown>): PathEntry[] => {
	const entries: PathEntry[] = [];
	flatten(object, [], entries);
	return entries.toSorted(([a], [b]) => compareKeys(a, b));
};

export const toEntries = (object: Record<string, unknown>): Entry[] =>
	toPathEntries(object).map(([key, value]): Entry => [key, value]);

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

interface PageWindow {
	reversed: boolean;
	limit: number;
	offset: number;
}

const pageWindow = (start: number, size: number, total: number): PageWindow => {
	const fromEnd = total - start - size;
	return fromEnd < start
		? {
			reversed: true,
			limit: Math.max(Math.min(size, total - start), 0),
			offset: Math.max(fromEnd, 0)
		}
		: { reversed: false, limit: size, offset: start };
};

const inPageOrder = <T>(window: PageWindow, rows: T[]): T[] =>
	window.reversed ? rows.toReversed() : rows;

export const listRuns = async (
	db: D1Database,
	projectName: string,
	query: PageQuery,
	now: number
): Promise<Paged<RunListItem> | null> => {
	const project = await db
		.prepare("SELECT id, run_count AS runCount FROM projects WHERE name = ?")
		.bind(projectName)
		.first<{ id: number; runCount: number }>();
	if (!project) {
		return null;
	}
	const total = project.runCount;
	const pages = pageCount(total, query.size);
	const page = Math.min(query.page, pages);
	const window = pageWindow((page - 1) * query.size, query.size, total);
	const order = window.reversed ? "ASC" : "DESC";
	const { results } = await db
		.prepare(
			`SELECT r.name, r.display_name AS displayName, r.state,
				r.created_at AS createdAt, r.updated_at AS updatedAt, r.heartbeat_at AS heartbeatAt,
				r.tags, r.group_name AS groupName, r.job_type AS jobType,
				r.history_line_count AS historyLineCount, r.events_line_count AS eventsLineCount,
				r.log_line_count AS logLineCount
			FROM runs r
			WHERE r.project_id = ?
			ORDER BY r.created_at ${order}, r.id ${order}
			LIMIT ? OFFSET ?`
		)
		.bind(project.id, window.limit, window.offset)
		.all<RunListRow>();
	return {
		items: inPageOrder(window, results).map((row) => ({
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
		summary: toPathEntries(parseObject(run.summaryMetrics))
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

const LOG_SEGMENTS_SQL = `WITH RECURSIVE s (id) AS (
		SELECT (SELECT segment_id FROM run_logs WHERE run_id = ?1 ORDER BY segment_id LIMIT 1)
		UNION ALL
		SELECT (
			SELECT segment_id FROM run_logs WHERE run_id = ?1 AND segment_id > s.id
			ORDER BY segment_id LIMIT 1
		) FROM s WHERE s.id IS NOT NULL
	)
	SELECT id AS segmentId,
		(SELECT MIN(line_num) FROM run_logs WHERE run_id = ?1 AND segment_id = s.id) AS firstLine,
		(SELECT MAX(line_num) FROM run_logs WHERE run_id = ?1 AND segment_id = s.id) AS lastLine,
		(
			SELECT timestamp FROM run_logs WHERE run_id = ?1 AND segment_id = s.id
			ORDER BY line_num LIMIT 1
		) AS startedAt
	FROM s WHERE id IS NOT NULL`;

interface LogSegmentRow {
	segmentId: string;
	firstLine: number;
	lastLine: number;
	startedAt: string | null;
}

const compareSegments = (a: LogSegmentRow, b: LogSegmentRow): number =>
	a.firstLine - b.firstLine
	|| (a.startedAt ?? "").localeCompare(b.startedAt ?? "")
	|| a.segmentId.localeCompare(b.segmentId);

export const listLogSegments = async (db: D1Database, runId: number): Promise<LogSegment[]> => {
	const { results } = await db.prepare(LOG_SEGMENTS_SQL).bind(runId).all<LogSegmentRow>();
	return results.toSorted(compareSegments).map((row, index) => ({
		index: index + 1,
		segmentId: row.segmentId,
		firstLine: row.firstLine,
		lineCount: row.lastLine - row.firstLine + 1,
		startedAt: toUtcTimestamp(row.startedAt)
	}));
};

interface LogSlice {
	segment: LogSegment;
	total: number;
	start: number;
	limit: number;
}

const sliceLogPage = (
	segments: { segment: LogSegment; total: number }[],
	start: number,
	size: number
): LogSlice[] => {
	const slices: LogSlice[] = [];
	let offset = 0;
	for (const { segment, total } of segments) {
		const from = Math.max(start - offset, 0);
		const to = Math.min(start + size - offset, total);
		if (from < to) {
			slices.push({ segment, total, start: from, limit: to - from });
		}
		offset += total;
	}
	return slices;
};

const countLogLines = async (
	db: D1Database,
	runId: number,
	segments: LogSegment[],
	filter: { sql: string; params: string[] }
): Promise<{ segment: LogSegment; total: number }[]> => {
	if (!filter.sql) {
		return segments.map((segment) => ({ segment, total: segment.lineCount }));
	}
	const only = segments.length === 1 ? " AND segment_id = ?" : "";
	const { results } = await db
		.prepare(
			`SELECT segment_id AS segmentId, COUNT(*) AS total FROM run_logs
			WHERE run_id = ?${only}${filter.sql} GROUP BY segment_id`
		)
		.bind(runId, ...(only ? [segments[0].segmentId] : []), ...filter.params)
		.all<{ segmentId: string; total: number }>();
	const totals = new Map(results.map((row) => [row.segmentId, row.total]));
	return segments.map((segment) => ({ segment, total: totals.get(segment.segmentId) ?? 0 }));
};

const sliceStatement = (
	db: D1Database,
	runId: number,
	slice: LogSlice,
	filter: { sql: string; params: string[] }
): { statement: D1PreparedStatement; reversed: boolean } => {
	const { segment } = slice;
	if (!filter.sql) {
		const first = segment.firstLine + slice.start;
		return {
			statement: db
				.prepare(
					`${LOG_SELECT} WHERE run_id = ? AND segment_id = ? AND line_num >= ? AND line_num < ?
					ORDER BY line_num`
				)
				.bind(runId, segment.segmentId, first, first + slice.limit),
			reversed: false
		};
	}
	const window = pageWindow(slice.start, slice.limit, slice.total);
	const order = window.reversed ? "DESC" : "ASC";
	return {
		statement: db
			.prepare(
				`${LOG_SELECT} WHERE run_id = ? AND segment_id = ?${filter.sql}
				ORDER BY line_num ${order} LIMIT ? OFFSET ?`
			)
			.bind(runId, segment.segmentId, ...filter.params, window.limit, window.offset),
		reversed: window.reversed
	};
};

export const readLogPage = async (
	db: D1Database,
	run: LogRun,
	query: LogQuery
): Promise<LogPage> => {
	const segments = await listLogSegments(db, run.id);
	const selected = segments.find((segment) => segment.index === query.segment) ?? null;
	const filter = logFilter(query);
	const counts = await countLogLines(db, run.id, selected ? [selected] : segments, filter);
	const total = counts.reduce((sum, count) => sum + count.total, 0);
	const pages = pageCount(total, query.size);
	const page = Math.min(query.page ?? pages, pages);
	const slices = sliceLogPage(counts, (page - 1) * query.size, query.size);
	const statements = slices.map((slice) => sliceStatement(db, run.id, slice, filter));
	const results = statements.length > 0
		? await db.batch<LogRow>(statements.map((item) => item.statement))
		: [];
	const rows = results.flatMap((result, index) =>
		statements[index].reversed ? result.results.toReversed() : result.results
	);
	return {
		items: rows.map((row) => ({
			...row,
			timestamp: toUtcTimestamp(row.timestamp)
		})),
		page,
		pages,
		size: query.size,
		total,
		segments,
		segment: selected?.index ?? null,
		startsSegment: slices[0]?.start === 0
	};
};

const LOG_TEXT_LINES = 10_000;

const MAX_LOG_TEXT_QUERIES = 40;

const NO_LOG_FILTER = { sql: "", params: [] };

const logTextChunks = async (db: D1Database, runId: number): Promise<LogSlice[][]> => {
	const segments = await listLogSegments(db, runId);
	const counts = segments.map((segment) => ({ segment, total: segment.lineCount }));
	const total = counts.reduce((sum, count) => sum + count.total, 0);
	const span = Math.max(LOG_TEXT_LINES, Math.ceil(total / MAX_LOG_TEXT_QUERIES));
	const chunks: LogSlice[][] = [];
	for (let start = 0; start < total; start += span) {
		chunks.push(sliceLogPage(counts, start, span));
	}
	return chunks;
};

export const streamLogText = (db: D1Database, run: LogRun): ReadableStream<Uint8Array> => {
	const encoder = new TextEncoder();
	let chunks: LogSlice[][] | null = null;
	return new ReadableStream({
		async pull(controller) {
			chunks ??= await logTextChunks(db, run.id);
			for (;;) {
				const slices = chunks.shift();
				if (!slices) {
					controller.close();
					return;
				}
				const results = await db.batch<LogRow>(
					slices.map((slice) => sliceStatement(db, run.id, slice, NO_LOG_FILTER).statement)
				);
				const text = results
					.flatMap((result) => result.results)
					.map((row) => `${stripAnsi(row.content)}\n`)
					.join("");
				if (text) {
					controller.enqueue(encoder.encode(text));
					return;
				}
			}
		}
	});
};

const CHART_POINTS: Record<LineStream, number> = { history: 500, events: 250 };

const MAX_CHART_AGGREGATES = 100;

const MAX_CHART_COLUMNS = 100;

const CHART_LINE_COLUMNS = 3;

const MAX_CHART_SQL_BYTES = 90_000;

const CHART_INDEX_SQL_BYTES = 32;

const roundSql = (value: string) => `CAST(printf('%.6g', ${value}) AS REAL)`;

const sqlString = (text: string) => `'${text.replaceAll("'", "''")}'`;

const CHART_RANGE = `line_num >= b.column1 * ?2
	AND line_num < IIF(b.column1 = ?3, 9e18, (b.column1 + 1) * ?2)`;

const CHART_DATA = "CASE WHEN json_valid(data, 6) THEN data ELSE '{}' END";
const CHART_NUMERIC = `j.type IN ('integer', 'real') AND abs(j.value) < 1e308
	AND substr(j.key, 1, 1) <> '_'`;

interface ChartSpec {
	lines: (values: string) => string;
	fixedAggregates: string[];
	aggregates: (value: string, index: number) => string;
	point: (index: number) => string;
	keyAggregates: number;
}

const CHART_SPEC: Record<LineStream, ChartSpec> = {
	history: {
		lines: (values) => `SELECT step, d ->> '$._timestamp' AS t, ${values}
			FROM (
				SELECT step, ${CHART_DATA} AS d FROM run_history INDEXED BY run_history_line
				WHERE run_id = ?1 AND ${CHART_RANGE} AND rewind_id IS NULL
				LIMIT -1
			) LIMIT -1`,
		fixedAggregates: ["MIN(t) AS t"],
		aggregates: (value, i) => `MIN(CASE WHEN ${value} IS NOT NULL THEN step END) AS x${i},
				MIN(${value}) AS lo${i}, MAX(${value}) AS hi${i}, AVG(${value}) AS avg${i}`,
		keyAggregates: 4,
		point: (i) => `CASE WHEN x${i} IS NULL THEN NULL
				WHEN lo${i} < hi${i}
				THEN json_array(x${i}, t, ${roundSql(`avg${i}`)},
					${roundSql(`lo${i}`)}, ${roundSql(`hi${i}`)})
				ELSE json_array(x${i}, t, ${roundSql(`avg${i}`)}) END`
	},
	events: {
		lines: (values) => `SELECT d ->> '$._runtime' AS x, d ->> '$._timestamp' AS t, ${values}
			FROM (
				SELECT ${CHART_DATA} AS d FROM run_events INDEXED BY run_events_line
				WHERE run_id = ?1 AND ${CHART_RANGE}
				LIMIT -1
			) LIMIT -1`,
		fixedAggregates: ["MIN(x) AS x", "MIN(t) AS t"],
		aggregates: (value, i) => `AVG(${value}) AS avg${i}`,
		keyAggregates: 1,
		point: (i) => `CASE WHEN x IS NOT NULL AND avg${i} IS NOT NULL
				THEN json_array(x, t, ${roundSql(`avg${i}`)}) END`
	}
};

const chartValue = (key: string): string => `d -> ${sqlString(`$.${JSON.stringify(key)}`)}`;

const chartNumber = (column: string): string => {
	const number = `CAST(${column} AS NUMERIC)`;
	return `CASE WHEN ${column} GLOB '[-0-9]*' AND abs(${number}) < 1e308 THEN ${number} END`;
};

const chartSql = (spec: ChartSpec, values: string[], buckets: number): string => {
	const columns = values.map((value, i) => `${value} AS c${i}`).join(",\n");
	const aggregates = [
		...spec.fixedAggregates,
		...values.map((_, i) => spec.aggregates(chartNumber(`c${i}`), i))
	].join(",\n");
	const points = values.map((_, i) => spec.point(i)).join(",\n");
	const outputs = values
		.map((_, i) => `group_concat(r ->> '$[${i}]', ',') AS s${i}`)
		.join(", ");
	const rows = Array.from({ length: buckets }, (_, i) => `(${i})`).join(",");
	return `SELECT ${outputs} FROM (
		SELECT (SELECT json_array(${points}) FROM (
			SELECT ${aggregates} FROM (${spec.lines(columns)})
		)) AS r
		FROM (VALUES ${rows}) AS b
		LIMIT -1
	)`;
};

const chunkChartKeys = (
	spec: ChartSpec,
	keys: string[],
	buckets: number
): { keys: string[]; sql: string }[] => {
	const encoder = new TextEncoder();
	const sqlBytes = (values: string[]) => encoder.encode(chartSql(spec, values, buckets)).length;
	const baseBytes = sqlBytes([]);
	const keyBytes = sqlBytes(["", ""]) - sqlBytes([""]) + CHART_INDEX_SQL_BYTES;
	const maxKeys = Math.min(
		Math.floor((MAX_CHART_AGGREGATES - spec.fixedAggregates.length) / spec.keyAggregates),
		MAX_CHART_COLUMNS - CHART_LINE_COLUMNS
	);
	const chunks: { keys: string[]; sql: string }[] = [];
	let chunk: string[] = [];
	let values: string[] = [];
	let size = baseBytes;
	const flush = () => {
		if (chunk.length > 0) {
			chunks.push({ keys: chunk, sql: chartSql(spec, values, buckets) });
		}
		chunk = [];
		values = [];
		size = baseBytes;
	};
	for (const key of keys) {
		const value = chartValue(key);
		const valueSize = encoder.encode(value).length + keyBytes;
		if (baseBytes + valueSize > MAX_CHART_SQL_BYTES) {
			console.warn(`skipping a chart key of ${valueSize} bytes`);
			continue;
		}
		if (chunk.length >= maxKeys || size + valueSize > MAX_CHART_SQL_BYTES) {
			flush();
		}
		chunk.push(key);
		values.push(value);
		size += valueSize;
	}
	flush();
	return chunks;
};

const parseKeys = (text: string | null): string[] => {
	const parsed: unknown = JSON.parse(text ?? "[]");
	return Array.isArray(parsed) ? parsed.map(String) : [];
};

const backfillChartKeys = async (
	db: D1Database,
	stream: LineStream,
	runId: number
): Promise<string[]> => {
	const column = KEYS_COLUMN[stream];
	const backfill = db
		.prepare(
			`UPDATE runs SET ${column} = (
				SELECT json_group_array(DISTINCT j.key)
				FROM ${LINE_TABLE[stream]} l, json_each(${CHART_DATA}) j
				WHERE l.run_id = ?1 AND ${CHART_NUMERIC}
			) WHERE id = ?1 AND ${column} IS NULL`
		)
		.bind(runId);
	const select = db.prepare(`SELECT ${column} AS keys FROM runs WHERE id = ?`).bind(runId);
	const [, selected] = await db.batch<{ keys: string | null }>([backfill, select]);
	return parseKeys(selected?.results[0]?.keys ?? null);
};

const chartKeys = (
	db: D1Database,
	stream: LineStream,
	runId: number,
	stored: string | null
): Promise<string[]> =>
	stored === null ? backfillChartKeys(db, stream, runId) : Promise.resolve(parseKeys(stored));

const firstTimestamp = (
	table: string,
	index: string,
	filter = ""
) => `(SELECT (${CHART_DATA}) ->> '$._timestamp' FROM ${table} INDEXED BY ${index}
		WHERE run_id = ?1${filter} ORDER BY line_num LIMIT 1)`;

const CHART_INDEX_SQL = `SELECT history_keys AS history, events_keys AS events,
	${firstTimestamp("run_history", "run_history_line", " AND rewind_id IS NULL")} AS historyStart,
	${firstTimestamp("run_events", "run_events_line")} AS eventsStart
	FROM runs WHERE id = ?1`;

interface ChartIndexRow {
	history: string | null;
	events: string | null;
	historyStart: unknown;
	eventsStart: unknown;
}

export const readChartIndex = async (db: D1Database, runId: number): Promise<ChartIndex> => {
	const row = await db.prepare(CHART_INDEX_SQL).bind(runId).first<ChartIndexRow>();
	if (!row) {
		return { history: [], events: [], start: null };
	}
	const [history, events] = await Promise.all([
		chartKeys(db, "history", runId, row.history),
		chartKeys(db, "events", runId, row.events)
	]);
	const starts = [row.historyStart, row.eventsStart].filter(
		(value): value is number => typeof value === "number" && Number.isFinite(value)
	);
	return {
		history: history.toSorted(compareKeys),
		events: events.toSorted(compareKeys),
		start: starts.length > 0 ? Math.min(...starts) : null
	};
};

const chartStride = (stream: LineStream, lines: number): number =>
	Math.max(1, Math.ceil(lines / CHART_POINTS[stream]));

const readChartData = async (
	db: D1Database,
	stream: LineStream,
	run: Pick<RunMeta, "id" | "historyLineCount" | "eventsLineCount">,
	keys: string[]
): Promise<ChartData> => {
	const lines = stream === "history" ? run.historyLineCount : run.eventsLineCount;
	const stride = chartStride(stream, lines);
	const buckets = Math.max(1, Math.ceil(lines / stride));
	const chunks = chunkChartKeys(CHART_SPEC[stream], keys, buckets);
	const results = chunks.length === 0
		? []
		: await db.batch(
			chunks.map((chunk) => db.prepare(chunk.sql).bind(run.id, stride, buckets - 1))
		);
	const series = chunks.flatMap((chunk, i) => {
		const row = results[i]?.results[0] as Record<string, string | null> | undefined;
		return chunk.keys.flatMap((key, column): ChartSeries[] => {
			const points = row?.[`s${column}`];
			return points ? [{ key, points: `[${points}]` }] : [];
		});
	});
	return {
		stride,
		series: series.toSorted((a, b) => compareKeys(a.key, b.key))
	};
};

interface ChartRunRow {
	id: number;
	name: string;
	historyLineCount: number;
	eventsLineCount: number;
	historyKeys: string | null;
	eventsKeys: string | null;
}

const readRequestedChartData = async (
	db: D1Database,
	stream: LineStream,
	run: ChartRunRow,
	requested: string[]
): Promise<ChartData> => {
	if (requested.length === 0) {
		const lines = stream === "history" ? run.historyLineCount : run.eventsLineCount;
		return { stride: chartStride(stream, lines), series: [] };
	}
	const stored = stream === "history" ? run.historyKeys : run.eventsKeys;
	const known = new Set(await chartKeys(db, stream, run.id, stored));
	const keys = [...new Set(requested)].filter((key) => known.has(key));
	return readChartData(db, stream, run, keys);
};

export const readRunsChartData = async (
	db: D1Database,
	projectName: string,
	request: ChartDataRequest
): Promise<ChartDataResponse | null> => {
	const project = await findProject(db, projectName);
	if (!project) {
		return null;
	}
	if (request.runs.length === 0) {
		return { runs: [] };
	}
	const { results } = await db
		.prepare(
			`SELECT id, name, history_line_count AS historyLineCount,
				events_line_count AS eventsLineCount, history_keys AS historyKeys,
				events_keys AS eventsKeys
			FROM runs WHERE project_id = ? AND name IN (${request.runs.map(() => "?").join(", ")})`
		)
		.bind(project.id, ...request.runs.map((run) => run.name))
		.all<ChartRunRow>();
	const byName = new Map(results.map((run) => [run.name, run]));
	const runs = request.runs.flatMap((requested) => {
		const run = byName.get(requested.name);
		return run ? [{ run, requested }] : [];
	});
	return {
		runs: await Promise.all(
			runs.map(async ({ run, requested }): Promise<RunChartData> => {
				const [history, events] = await Promise.all([
					readRequestedChartData(db, "history", run, requested.history),
					readRequestedChartData(db, "events", run, requested.events)
				]);
				return { name: run.name, history, events };
			})
		)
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
		runs.map(async (run) => ({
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
			charts: await readChartIndex(db, run.id)
		}))
	);
};
