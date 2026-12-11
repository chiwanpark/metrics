import { type ActionFailure, error, fail } from "@sveltejs/kit";
import { getEntityName } from "./config";

export const MAX_SELECTION = 1000;

export const checkEntity = (entity: string): void => {
	if (entity !== getEntityName()) {
		error(404, `Entity "${entity}" does not exist`);
	}
};

export const readSelection = async (
	request: Request,
	field: string,
	unit: string
): Promise<string[] | ActionFailure<{ message: string }>> => {
	const values = new Set<string>();
	for (const value of (await request.formData()).getAll(field)) {
		if (typeof value === "string" && value) {
			values.add(value);
		}
	}
	if (values.size === 0) {
		return fail(400, { message: `Select at least one ${unit}.` });
	}
	if (values.size > MAX_SELECTION) {
		return fail(400, { message: `Select at most ${MAX_SELECTION} ${unit}s.` });
	}
	return [...values];
};

export const readIntegerSelection = async (
	request: Request,
	field: string,
	unit: string
): Promise<number[] | ActionFailure<{ message: string }>> => {
	const values = await readSelection(request, field, unit);
	if (!Array.isArray(values)) {
		return values;
	}
	const numbers = values.map(Number);
	if (!numbers.every((value) => Number.isSafeInteger(value) && value >= 0)) {
		return fail(400, { message: `The selected ${unit}s are not valid.` });
	}
	return numbers;
};
