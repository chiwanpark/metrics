import { readPageQuery } from "#lib/paging.ts";
import { artifactsPath } from "#lib/paths.ts";
import { listArtifactVersions } from "#lib/server/artifact-viewer.ts";
import { deleteCollection, findCollection } from "#lib/server/artifacts.ts";
import { getEntityName } from "#lib/server/config.ts";
import { getDB } from "#lib/server/db.ts";
import { ArtifactStorage } from "#lib/server/storage.ts";
import { error, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ params, url }) => {
	const versions = await listArtifactVersions(
		getDB(),
		params.project,
		params.type,
		params.name,
		readPageQuery(url)
	);
	if (!versions) {
		error(404, `Artifact "${params.project}/${params.name}" does not exist`);
	}
	return { versions };
};

export const actions = {
	delete: async ({ params, url }) => {
		if (params.entity !== getEntityName()) {
			error(404, `Entity "${params.entity}" does not exist`);
		}
		const db = getDB();
		const collection = await findCollection(db, params.project, params.name);
		if (collection && collection.typeName === params.type) {
			await deleteCollection(db, new ArtifactStorage(db, url.origin), collection.id);
		}
		redirect(303, artifactsPath(params.entity, params.project));
	}
} satisfies Actions;
