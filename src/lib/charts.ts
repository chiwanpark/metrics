import { compareKeys } from "./format";
import type { ChartData } from "./types";

export type AxisKind = "step" | "runtime";

export type XAxis = "step" | "wall" | "real";

export const PALETTE = [
	"#3b82f6",
	"#ef4444",
	"#10b981",
	"#f59e0b",
	"#8b5cf6",
	"#ec4899",
	"#14b8a6",
	"#f97316",
	"#6366f1",
	"#84cc16"
];

export const MAX_COMPARE_RUNS = PALETTE.length;

export interface ChartLine {
	key: string;
	label: string;
	points: number[][];
	color?: string;
	title?: string;
	start?: number;
}

export interface ChartSpec {
	id: string;
	title: string;
	axis: AxisKind;
	keys: string[];
	lines: ChartLine[];
}

export interface ChartSection {
	title: string;
	sync: string;
	charts: ChartSpec[];
}

const INDEX_SEGMENT = /(?<=^|[./])\d+(?=$|[./])/g;

export const DEFAULT_SECTION = "Charts";

export interface CompareRunData {
	name: string;
	label: string;
	color: string;
	history: ChartData;
	events: ChartData;
}

interface ParsedSeries {
	key: string;
	points: number[][];
}

const parseSeries = (data: ChartData): ParsedSeries[] =>
	data.series.map((series) => ({
		key: series.key,
		points: JSON.parse(series.points) as number[][]
	}));

const startTime = (...streams: ParsedSeries[][]): number | undefined => {
	let start = Infinity;
	for (const { points } of streams.flat()) {
		for (const point of points) {
			if (typeof point[1] === "number" && point[1] < start) {
				start = point[1];
			}
		}
	}
	return Number.isFinite(start) ? start : undefined;
};

const groupCharts = (data: ParsedSeries[], axis: AxisKind, start?: number): ChartSpec[] => {
	const groups = new Map<string, ChartLine[]>();
	for (const { key, points } of data) {
		const pattern = key.replaceAll(INDEX_SEGMENT, "*");
		const label = key.match(INDEX_SEGMENT)?.join(",") ?? key;
		const lines = groups.get(pattern) ?? [];
		lines.push({ key, label, points, start });
		groups.set(pattern, lines);
	}
	return [...groups.entries()].map(([pattern, lines]) => {
		const single = lines.length === 1;
		return {
			id: `${axis}:${pattern}`,
			title: single ? lines[0].key : pattern,
			axis,
			keys: lines.map((line) => line.key),
			lines: single ? [{ ...lines[0], label: lines[0].key }] : lines
		};
	});
};

const historySection = (key: string): string => {
	const slash = key.indexOf("/");
	return slash > 0 ? key.slice(0, slash) : DEFAULT_SECTION;
};

const toSections = (history: ChartSpec[], system: ChartSpec[]): ChartSection[] => {
	const sections = new Map<string, ChartSpec[]>();
	for (const chart of history) {
		const title = historySection(chart.title);
		sections.set(title, [...(sections.get(title) ?? []), chart]);
	}
	const ordered = [...sections.entries()]
		.toSorted(([a], [b]) =>
			Number(b === DEFAULT_SECTION) - Number(a === DEFAULT_SECTION) || compareKeys(a, b)
		)
		.map(([title, charts]) => ({ title, sync: "history", charts }));
	if (system.length > 0) {
		ordered.push({ title: "System", sync: "events", charts: system });
	}
	return ordered;
};

export const buildSections = (history: ChartData, events: ChartData): ChartSection[] => {
	const historySeries = parseSeries(history);
	const eventsSeries = parseSeries(events);
	const start = startTime(historySeries, eventsSeries);
	return toSections(
		groupCharts(historySeries, "step", start),
		groupCharts(eventsSeries, "runtime", start)
	);
};

interface ParsedRun {
	run: CompareRunData;
	history: ParsedSeries[];
	events: ParsedSeries[];
	start?: number;
}

const compareCharts = (
	runs: ParsedRun[],
	stream: "history" | "events",
	axis: AxisKind
): ChartSpec[] => {
	const charts = new Map<string, ChartLine[]>();
	for (const parsed of runs) {
		const { run, start } = parsed;
		for (const { key, points } of parsed[stream]) {
			const lines = charts.get(key) ?? [];
			lines.push({
				key: run.name,
				label: run.label,
				points,
				color: run.color,
				title: run.label === run.name ? run.name : `${run.label} (${run.name})`,
				start
			});
			charts.set(key, lines);
		}
	}
	return [...charts.entries()]
		.toSorted(([a], [b]) => compareKeys(a, b))
		.map(([key, lines]) => ({ id: `${axis}:${key}`, title: key, axis, keys: [key], lines }));
};

export const buildCompareSections = (runs: CompareRunData[]): ChartSection[] => {
	const parsed = runs.map((run): ParsedRun => {
		const history = parseSeries(run.history);
		const events = parseSeries(run.events);
		return { run, history, events, start: startTime(history, events) };
	});
	return toSections(
		compareCharts(parsed, "history", "step"),
		compareCharts(parsed, "events", "runtime")
	);
};

export const smooth = (values: (number | null)[], weight: number): (number | null)[] => {
	if (weight <= 0) {
		return values;
	}
	let last = 0;
	let debias = 0;
	return values.map((value) => {
		if (value === null) {
			return null;
		}
		last = last * weight + (1 - weight) * value;
		debias = debias * weight + (1 - weight);
		return last / debias;
	});
};

export const formatTick = (value: number): string => {
	const abs = Math.abs(value);
	if (abs === 0) {
		return "0";
	}
	if (abs >= 1e15 || abs < 1e-3) {
		return value.toExponential(1);
	}
	for (
		const [scale, suffix] of [
			[1e12, "T"],
			[1e9, "G"],
			[1e6, "M"],
			[1e3, "k"]
		] as const
	) {
		if (abs >= scale) {
			return `${Number((value / scale).toPrecision(3))}${suffix}`;
		}
	}
	return String(Number(value.toPrecision(4)));
};

const pad2 = (value: number) => String(value).padStart(2, "0");

export const formatTimeTick = (seconds: number, increment: number): string => {
	const date = new Date(seconds * 1000);
	const midnight = date.getHours() === 0 && date.getMinutes() === 0 && date.getSeconds() === 0;
	if (increment >= 86_400 || (midnight && increment >= 60)) {
		return `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
	}
	const time = `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
	return increment < 60 ? `${time}:${pad2(date.getSeconds())}` : time;
};
