import { projectPath } from "#lib/paths.ts";
import { getEntityName } from "#lib/server/config.ts";
import { getDB } from "#lib/server/db.ts";
import { deleteRun, findRun } from "#lib/server/runs.ts";
import { error, redirect } from "@sveltejs/kit";
import type { Actions } from "./$types";

export const actions = {
	delete: async ({ params }) => {
		if (params.entity !== getEntityName()) {
			error(404, `Entity "${params.entity}" does not exist`);
		}
		const db = getDB();
		const run = await findRun(db, params.project, params.run);
		if (run) {
			await deleteRun(db, run.id, new Date().toISOString());
		}
		redirect(303, projectPath(params.entity, params.project));
	}
} satisfies Actions;
