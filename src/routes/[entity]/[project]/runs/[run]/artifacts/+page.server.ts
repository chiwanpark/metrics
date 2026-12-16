import { checkEntity, readIntegerSelection } from "#lib/server/actions.ts";
import { listRunArtifactVersions } from "#lib/server/artifact-viewer.ts";
import { deleteRunArtifactVersions } from "#lib/server/artifacts.ts";
import { getDB } from "#lib/server/db.ts";
import { findRun } from "#lib/server/runs.ts";
import { ArtifactStorage } from "#lib/server/storage.ts";
import { error } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ parent }) => {
	const { run } = await parent();
	return { artifacts: await listRunArtifactVersions(getDB(), run.id) };
};

export const actions = {
	deleteVersions: async ({ params, request, url }) => {
		checkEntity(params.entity);
		const ids = await readIntegerSelection(request, "artifact", "artifact version");
		if (!Array.isArray(ids)) {
			return ids;
		}
		const db = getDB();
		const run = await findRun(db, params.project, params.run);
		if (!run) {
			error(404, `Run "${params.project}/${params.run}" does not exist`);
		}
		const deleted = await deleteRunArtifactVersions(
			db,
			new ArtifactStorage(db, url.origin),
			run.id,
			ids,
			new Date().toISOString()
		);
		return { deleted };
	}
} satisfies Actions;
