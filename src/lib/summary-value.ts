import { parseJsonWithNonFinite, stringifyWithNonFinite } from "./loose-json";

export const MAX_SUMMARY_KEY_LENGTH = 256;
export const MAX_SUMMARY_VALUE_LENGTH = 100_000;

export const parseValueText = (text: string): unknown => {
	try {
		return parseJsonWithNonFinite(text);
	} catch {
		return text;
	}
};

export const formatValueText = (value: unknown): string => {
	if (typeof value === "string") {
		return value !== "" && parseValueText(value) === value ? value : JSON.stringify(value);
	}
	return stringifyWithNonFinite(value ?? null, typeof value === "object" && value !== null ? 2 : 0);
};
