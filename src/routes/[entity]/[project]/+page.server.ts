import { readPageQuery } from "#lib/paging.ts";
import { entityPath } from "#lib/paths.ts";
import { checkEntity, readSelection } from "#lib/server/actions.ts";
import { deleteProjectArtifacts } from "#lib/server/artifacts.ts";
import { getDB } from "#lib/server/db.ts";
import { deleteProject, deleteRunsByName, findProject } from "#lib/server/runs.ts";
import { ArtifactStorage } from "#lib/server/storage.ts";
import { listRuns } from "#lib/server/viewer.ts";
import { error, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ params, url }) => {
	const runs = await listRuns(getDB(), params.project, readPageQuery(url), Date.now());
	if (!runs) {
		error(404, `Project "${params.project}" does not exist`);
	}
	return { runs };
};

export const actions = {
	deleteRuns: async ({ params, request }) => {
		checkEntity(params.entity);
		const names = await readSelection(request, "run", "run");
		if (!Array.isArray(names)) {
			return names;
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
