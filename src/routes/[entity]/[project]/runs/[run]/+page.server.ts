import { projectPath } from "#lib/paths.ts";
import { checkEntity } from "#lib/server/actions.ts";
import { getDB } from "#lib/server/db.ts";
import { UserError } from "#lib/server/errors.ts";
import {
	addRunTag,
	addSummaryKey,
	checkSummaryKey,
	checkTag,
	deleteSummaryKey,
	editRunSummary,
	parseSummaryPath,
	parseSummaryValue,
	removeRunTag,
	setSummaryValue
} from "#lib/server/run-edits.ts";
import { deleteRun, findRun, type RunRow } from "#lib/server/runs.ts";
import { error, fail, redirect } from "@sveltejs/kit";
import type { Actions, RequestEvent } from "./$types";

const field = (form: FormData, name: string): string => {
	const value = form.get(name);
	return typeof value === "string" ? value : "";
};

const editRun = async (
	{ params, request }: RequestEvent,
	edit: (db: D1Database, run: RunRow, form: FormData) => Promise<void>
) => {
	checkEntity(params.entity);
	const db = getDB();
	const run = await findRun(db, params.project, params.run);
	if (!run) {
		error(404, `Run "${params.project}/${params.run}" does not exist`);
	}
	try {
		await edit(db, run, await request.formData());
	} catch (cause) {
		if (cause instanceof UserError) {
			return fail(400, { message: cause.message });
		}
		throw cause;
	}
	return { saved: true };
};

export const actions = {
	addTag: (event) =>
		editRun(event, (db, run, form) => addRunTag(db, run.id, checkTag(field(form, "tag")))),
	removeTag: (event) =>
		editRun(event, (db, run, form) => removeRunTag(db, run.id, field(form, "tag"))),
	addSummary: (event) =>
		editRun(event, (db, run, form) => {
			const key = checkSummaryKey(field(form, "key"));
			const value = parseSummaryValue(field(form, "value"));
			return editRunSummary(db, run.id, addSummaryKey(key, value));
		}),
	setSummary: (event) =>
		editRun(event, (db, run, form) => {
			const path = parseSummaryPath(field(form, "path"));
			const value = parseSummaryValue(field(form, "value"));
			return editRunSummary(db, run.id, setSummaryValue(path, value));
		}),
	deleteSummary: (event) =>
		editRun(
			event,
			(db, run, form) =>
				editRunSummary(db, run.id, deleteSummaryKey(parseSummaryPath(field(form, "path"))))
		),
	delete: async ({ params }) => {
		checkEntity(params.entity);
		const db = getDB();
		const run = await findRun(db, params.project, params.run);
		if (run) {
			await deleteRun(db, run.id, new Date().toISOString());
		}
		redirect(303, projectPath(params.entity, params.project));
	}
} satisfies Actions;
