import { readPageQuery } from "#lib/paging.ts";
import { entityPath } from "#lib/paths.ts";
import { deleteProjectArtifacts } from "#lib/server/artifacts.ts";
import { getEntityName } from "#lib/server/config.ts";
import { getDB } from "#lib/server/db.ts";
import { deleteProject, deleteRunsByName, findProject } from "#lib/server/runs.ts";
import { ArtifactStorage } from "#lib/server/storage.ts";
import { listRuns } from "#lib/server/viewer.ts";
import { error, fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";

const MAX_DELETE_RUNS = 1000;

export const load: PageServerLoad = async ({ params, url }) => {
	const runs = await listRuns(getDB(), params.project, readPageQuery(url), Date.now());
	if (!runs) {
		error(404, `Project "${params.project}" does not exist`);
	}
	return { runs };
};

const checkEntity = (entity: string): void => {
	if (entity !== getEntityName()) {
		error(404, `Entity "${entity}" does not exist`);
	}
};

export const actions = {
	deleteRuns: async ({ params, request }) => {
		checkEntity(params.entity);
		const names = (await request.formData()).getAll("run").filter((name) =>
			typeof name === "string"
		);
		if (names.length === 0) {
			return fail(400, { message: "Select at least one run." });
		}
		if (names.length > MAX_DELETE_RUNS) {
			return fail(400, { message: `Select at most ${MAX_DELETE_RUNS} runs.` });
		}
		const db = getDB();
		const project = await findProject(db, params.project);
		if (!project) {
			error(404, `Project "${params.project}" does not exist`);
		}
		return { deleted: await deleteRunsByName(db, project.id, names, new Date().toISOString()) };
	},
	deleteProject: async ({ params, url }) => {
		checkEntity(params.entity);
		const db = getDB();
		const project = await findProject(db, params.project);
		if (project) {
			await deleteProjectArtifacts(db, new ArtifactStorage(db, url.origin), project.id);
			await deleteProject(db, project.id, new Date().toISOString());
		}
		redirect(303, entityPath(params.entity));
	}
} satisfies Actions;
