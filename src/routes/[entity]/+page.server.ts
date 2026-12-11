import { checkEntity, readSelection } from "#lib/server/actions.ts";
import { deleteProjectArtifacts } from "#lib/server/artifacts.ts";
import { getDB } from "#lib/server/db.ts";
import { deleteProject, findProject } from "#lib/server/runs.ts";
import { ArtifactStorage } from "#lib/server/storage.ts";
import { listProjects } from "#lib/server/viewer.ts";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async () => ({ projects: await listProjects(getDB()) });

export const actions = {
	deleteProjects: async ({ params, request, url }) => {
		checkEntity(params.entity);
		const names = await readSelection(request, "project", "project");
		if (!Array.isArray(names)) {
			return names;
		}
		const db = getDB();
		const storage = new ArtifactStorage(db, url.origin);
		let deleted = 0;
		for (const name of names) {
			const project = await findProject(db, name);
			if (project) {
				await deleteProjectArtifacts(db, storage, project.id);
				await deleteProject(db, project.id, new Date().toISOString());
				deleted++;
			}
		}
		return { deleted };
	}
} satisfies Actions;
