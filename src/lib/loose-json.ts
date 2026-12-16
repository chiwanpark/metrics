const NON_FINITE_TOKENS = ["-Infinity", "Infinity", "NaN"];
const NON_FINITE_VALUES: Record<string, number> = {
	"-Infinity": -Infinity,
	Infinity,
	NaN
};
const NON_FINITE_MARK = "\u0000non-finite:";
const NON_FINITE_STRING = /"\\u0000non-finite:(-Infinity|Infinity|NaN)"/g;

const replaceNonFinite = (text: string, replace: (token: string) => string): string => {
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
			parts.push(text.slice(start, i), replace(token));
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

export const parseLooseJson = (text: string): unknown =>
	JSON.parse(replaceNonFinite(text, () => "null"));

export const parseJsonWithNonFinite = (text: string): unknown =>
	JSON.parse(
		replaceNonFinite(text, (token) => JSON.stringify(NON_FINITE_MARK + token)),
		(_key, value: unknown) =>
			typeof value === "string" && value.startsWith(NON_FINITE_MARK)
				? NON_FINITE_VALUES[value.slice(NON_FINITE_MARK.length)]
				: value
	);

export const stringifyWithNonFinite = (value: unknown, space?: number): string =>
	JSON.stringify(
		value,
		(_key, item: unknown) =>
			typeof item === "number" && !Number.isFinite(item) ? NON_FINITE_MARK + String(item) : item,
		space
	).replace(NON_FINITE_STRING, "$1");

export const isJsonObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);
