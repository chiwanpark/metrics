export type ValueKind = "num" | "str" | "bool" | "null" | "obj";

export interface FormattedValue {
	text: string;
	title: string;
	kind: ValueKind;
}

const pad = (value: number, length = 2): string => String(value).padStart(length, "0");

export const formatNumber = (value: number): string => {
	if (!Number.isFinite(value) || Number.isInteger(value)) {
		return String(value);
	}
	const abs = Math.abs(value);
	if (abs >= 1e6 || abs < 1e-4) {
		return value.toExponential(3);
	}
	return String(Number(value.toPrecision(6)));
};

export const formatValue = (value: unknown): FormattedValue => {
	if (value === null || value === undefined) {
		return { text: value === null ? "null" : "", title: "", kind: "null" };
	}
	if (typeof value === "number") {
		const text = formatNumber(value);
		const full = String(value);
		return { text, title: text === full ? "" : full, kind: "num" };
	}
	if (typeof value === "boolean") {
		return { text: String(value), title: "", kind: "bool" };
	}
	if (typeof value === "string") {
		return { text: value, title: value, kind: "str" };
	}
	const json = JSON.stringify(value);
	if (typeof value === "object" && "_type" in value && typeof value._type === "string") {
		return { text: `<${value._type}>`, title: json, kind: "obj" };
	}
	return { text: json, title: json, kind: "obj" };
};

export const formatDateTime = (date: Date, local: boolean): string => {
	if (Number.isNaN(date.getTime())) {
		return "";
	}
	if (!local) {
		return `${date.toISOString().slice(0, 19).replace("T", " ")}Z`;
	}
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${
		pad(date.getHours())
	}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
};

export const formatDuration = (seconds: number): string => {
	if (!Number.isFinite(seconds) || seconds < 0) {
		return "";
	}
	if (seconds < 60) {
		return `${Number(seconds.toFixed(seconds < 10 ? 1 : 0))}s`;
	}
	const total = Math.floor(seconds);
	const days = Math.floor(total / 86_400);
	const hours = Math.floor((total % 86_400) / 3600);
	const minutes = Math.floor((total % 3600) / 60);
	if (days > 0) {
		return `${days}d ${hours}h`;
	}
	if (hours > 0) {
		return `${hours}h ${pad(minutes)}m`;
	}
	return `${minutes}m ${pad(total % 60)}s`;
};

const BYTE_UNITS = ["B", "KB", "MB", "GB", "TB", "PB"];

export const formatBytes = (bytes: number): string => {
	let value = bytes;
	let unit = 0;
	while (Math.abs(value) >= 1024 && unit < BYTE_UNITS.length - 1) {
		value /= 1024;
		unit++;
	}
	return unit === 0 ? `${value} B` : `${value.toFixed(value < 10 ? 2 : 1)} ${BYTE_UNITS[unit]}`;
};

export const runDuration = (run: {
	createdAt: string;
	updatedAt: string;
	heartbeatAt: string | null;
}): number => (Date.parse(run.heartbeatAt ?? run.updatedAt) - Date.parse(run.createdAt)) / 1000;

export const formatCell = (key: string, value: unknown, local: boolean): FormattedValue => {
	if (typeof value === "number" && key === "_timestamp") {
		return {
			text: formatDateTime(new Date(value * 1000), local),
			title: String(value),
			kind: "num"
		};
	}
	if (typeof value === "number" && key === "_runtime") {
		return { text: formatDuration(value), title: String(value), kind: "num" };
	}
	return formatValue(value);
};

export const compareKeys = (a: string, b: string): number => {
	const internal = Number(a.startsWith("_")) - Number(b.startsWith("_"));
	return internal || a.localeCompare(b, "en", { numeric: true });
};

export const keyMatcher = (filter: string): (key: string) => boolean => {
	const terms = filter.toLowerCase().split(/[\s,]+/).filter(Boolean);
	if (terms.length === 0) {
		return () => true;
	}
	return (key) => {
		const lower = key.toLowerCase();
		return terms.some((term) => lower.includes(term));
	};
};
