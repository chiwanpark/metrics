const NON_FINITE_TOKENS = ["-Infinity", "Infinity", "NaN"];

const replaceNonFinite = (text: string): string => {
	const parts: string[] = [];
	let start = 0;
	let inString = false;
	for (let i = 0; i < text.length; i++) {
		const ch = text[i];
		if (inString) {
			if (ch === "\\") {
				i++;
			} else if (ch === '"') {
				inString = false;
			}
			continue;
		}
		if (ch === '"') {
			inString = true;
			continue;
		}
		if (ch !== "N" && ch !== "I" && ch !== "-") {
			continue;
		}
		const token = NON_FINITE_TOKENS.find((t) => text.startsWith(t, i));
		if (token) {
			parts.push(text.slice(start, i), "null");
			i += token.length - 1;
			start = i + 1;
		}
	}
	if (start === 0) {
		return text;
	}
	parts.push(text.slice(start));
	return parts.join("");
};

export const parseLooseJson = (text: string): unknown => JSON.parse(replaceNonFinite(text));

export const isJsonObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);
