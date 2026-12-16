export interface AnsiSpan {
	text: string;
	style: string;
}

interface AnsiStyle {
	color: string | null;
	bold: boolean;
	dim: boolean;
	italic: boolean;
	underline: boolean;
}

const COLORS = [
	"var(--fg-muted)",
	"var(--red)",
	"var(--green)",
	"var(--amber)",
	"var(--blue)",
	"light-dark(#a3279e, #e07ce0)",
	"light-dark(#0f7b8a, #5ccfe6)",
	"var(--fg-muted)"
];

// oxlint-disable-next-line no-control-regex
const ESCAPE = /\u001b\[([0-9;:?]*)([@-~])|\u001b/g;

const plain = (): AnsiStyle => ({
	color: null,
	bold: false,
	dim: false,
	italic: false,
	underline: false
});

const extendedColor = (codes: number[], index: number): { color: string | null; used: number } => {
	if (codes[index + 1] === 5) {
		const n = codes[index + 2];
		return { color: n !== undefined && n < 16 ? COLORS[n % 8] : null, used: 2 };
	}
	if (codes[index + 1] === 2) {
		const [r, g, b] = codes.slice(index + 2, index + 5);
		const valid = [r, g, b].every((c) => c !== undefined && c >= 0 && c <= 255);
		return { color: valid ? `rgb(${r} ${g} ${b})` : null, used: 4 };
	}
	return { color: null, used: 0 };
};

const applySgr = (style: AnsiStyle, params: string): AnsiStyle => {
	const codes = params === "" ? [0] : params.split(/[;:]/).map((code) => Number(code || 0));
	let next = { ...style };
	for (let i = 0; i < codes.length; i++) {
		const code = codes[i];
		if (code === 0) {
			next = plain();
		} else if (code === 1) {
			next.bold = true;
		} else if (code === 2) {
			next.dim = true;
		} else if (code === 3) {
			next.italic = true;
		} else if (code === 4) {
			next.underline = true;
		} else if (code === 22) {
			next.bold = false;
			next.dim = false;
		} else if (code === 23) {
			next.italic = false;
		} else if (code === 24) {
			next.underline = false;
		} else if ((code >= 30 && code <= 37) || (code >= 90 && code <= 97)) {
			next.color = COLORS[code % 10];
		} else if (code === 39) {
			next.color = null;
		} else if (code === 38 || code === 48) {
			const extended = extendedColor(codes, i);
			if (code === 38) {
				next.color = extended.color;
			}
			i += extended.used;
		}
	}
	return next;
};

const toCss = (style: AnsiStyle): string =>
	[
		style.color && `color: ${style.color}`,
		style.bold && "font-weight: 600",
		style.dim && "opacity: 0.7",
		style.italic && "font-style: italic",
		style.underline && "text-decoration: underline"
	].filter(Boolean).join("; ");

export const stripAnsi = (text: string): string => text.replace(ESCAPE, "");

export const parseAnsi = (text: string): AnsiSpan[] => {
	const spans: AnsiSpan[] = [];
	let style = plain();
	let start = 0;
	const push = (end: number) => {
		if (end > start) {
			spans.push({ text: text.slice(start, end), style: toCss(style) });
		}
	};
	for (const match of text.matchAll(ESCAPE)) {
		push(match.index);
		if (match[2] === "m") {
			style = applySgr(style, match[1]);
		}
		start = match.index + match[0].length;
	}
	push(text.length);
	return spans;
};
