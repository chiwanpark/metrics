import { compareKeys } from "./format";
import type { ChartData } from "./types";

export type AxisKind = "step" | "runtime";

export type XAxis = "step" | "time";

export interface ChartLine {
	key: string;
	label: string;
	points: number[][];
}

export interface ChartSpec {
	id: string;
	title: string;
	axis: AxisKind;
	lines: ChartLine[];
}

export interface ChartSection {
	title: string;
	sync: string;
	charts: ChartSpec[];
}

const INDEX_SEGMENT = /(?<=^|[./])\d+(?=$|[./])/g;

export const DEFAULT_SECTION = "Charts";

const groupCharts = (data: ChartData, axis: AxisKind): ChartSpec[] => {
	const groups = new Map<string, ChartLine[]>();
	for (const series of data.series) {
		const pattern = series.key.replaceAll(INDEX_SEGMENT, "*");
		const label = series.key.match(INDEX_SEGMENT)?.join(",") ?? series.key;
		const lines = groups.get(pattern) ?? [];
		const points = JSON.parse(series.points) as number[][];
		lines.push({ key: series.key, label, points });
		groups.set(pattern, lines);
	}
	return [...groups.entries()].map(([pattern, lines]) => {
		const single = lines.length === 1;
		return {
			id: `${axis}:${pattern}`,
			title: single ? lines[0].key : pattern,
			axis,
			lines: single ? [{ ...lines[0], label: lines[0].key }] : lines
		};
	});
};

const historySection = (key: string): string => {
	const slash = key.indexOf("/");
	return slash > 0 ? key.slice(0, slash) : DEFAULT_SECTION;
};

export const buildSections = (history: ChartData, events: ChartData): ChartSection[] => {
	const sections = new Map<string, ChartSpec[]>();
	for (const chart of groupCharts(history, "step")) {
		const title = historySection(chart.title);
		sections.set(title, [...(sections.get(title) ?? []), chart]);
	}
	const ordered = [...sections.entries()]
		.toSorted(([a], [b]) =>
			Number(b === DEFAULT_SECTION) - Number(a === DEFAULT_SECTION) || compareKeys(a, b)
		)
		.map(([title, charts]) => ({ title, sync: "history", charts }));
	const system = groupCharts(events, "runtime");
	if (system.length > 0) {
		ordered.push({ title: "System", sync: "events", charts: system });
	}
	return ordered;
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
