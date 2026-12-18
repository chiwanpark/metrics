export type Entry = [key: string, value: unknown];

export type PathEntry = [key: string, value: unknown, path: string[]];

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

export interface LogSegment {
	index: number;
	segmentId: string;
	firstLine: number;
	lineCount: number;
	startedAt: string | null;
}

export interface LogPage extends Paged<LogRow> {
	segments: LogSegment[];
	segment: number | null;
	startsSegment: boolean;
}

export interface Paged<T> {
	items: T[];
	page: number;
	pages: number;
	size: number;
	total: number;
}

export type LineStream = "history" | "events";

export interface ChartSeries {
	key: string;
	points: string;
}

export interface ChartData {
	stride: number;
	series: ChartSeries[];
}

export interface ChartIndex {
	history: string[];
	events: string[];
	start: number | null;
}

export interface CompareRun extends RunListItem {
	charts: ChartIndex;
}

export interface ChartDataRequest {
	runs: {
		name: string;
		history: string[];
		events: string[];
	}[];
}

export interface RunChartData {
	name: string;
	history: ChartData;
	events: ChartData;
}

export interface ChartDataResponse {
	runs: RunChartData[];
}

export interface ApiKeyItem {
	id: number;
	createdAt: string;
}

export interface ArtifactCollectionItem {
	name: string;
	type: string;
	description: string | null;
	versionCount: number;
	latestVersion: number | null;
	size: number;
	createdAt: string;
	updatedAt: string;
}

export interface ArtifactVersionItem {
	id: number;
	name: string;
	type: string;
	versionIndex: number;
	aliases: string[];
	digest: string;
	description: string | null;
	size: number;
	fileCount: number;
	createdAt: string;
	runName: string | null;
	runDisplayName: string | null;
}

export interface ArtifactRunItem {
	name: string;
	displayName: string | null;
	usedAt: string;
}

export interface ArtifactDetails {
	version: ArtifactVersionItem;
	tags: string[];
	metadata: Entry[];
	ttlDurationSeconds: number | null;
	usedBy: ArtifactRunItem[];
}

export interface ArtifactFileItem {
	name: string;
	digest: string;
	size: number | null;
	ref: string | null;
}
