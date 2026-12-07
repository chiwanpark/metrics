export type Entry = [key: string, value: unknown];

export interface ProjectSummary {
	name: string;
	createdAt: string;
	runCount: number;
	updatedAt: string | null;
}

export interface RunListItem {
	name: string;
	displayName: string | null;
	state: string;
	createdAt: string;
	updatedAt: string;
	heartbeatAt: string | null;
	tags: string[];
	groupName: string | null;
	jobType: string | null;
	historyLineCount: number;
	eventsLineCount: number;
	logLineCount: number;
}

export interface RewindItem {
	id: number;
	step: number;
	createdAt: string;
}

export interface RunMeta extends RunListItem {
	id: number;
	host: string | null;
	program: string | null;
	repo: string | null;
	commit: string | null;
	sweepName: string | null;
	exitCode: number | null;
	notes: string | null;
	description: string | null;
	rewinds: RewindItem[];
}

export interface LineRow {
	lineNum: number;
	segmentId: string;
	rewindId: number | null;
	values: Record<string, unknown> | null;
	raw: string | null;
}

export type LogStream = "all" | "stdout" | "stderr";

export const LOG_STREAMS: LogStream[] = ["all", "stdout", "stderr"];

export interface LogRow {
	lineNum: number;
	segmentId: string;
	level: string;
	label: string;
	timestamp: string | null;
	content: string;
}

export interface Paged<T> {
	items: T[];
	page: number;
	pages: number;
	size: number;
	total: number;
}

export interface ChartSeries {
	key: string;
	points: string;
}

export interface ChartData {
	stride: number;
	series: ChartSeries[];
}

export interface ApiKeyItem {
	id: number;
	createdAt: string;
}
