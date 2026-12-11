import { readPageQuery } from "#lib/paging.ts";
import { artifactsPath } from "#lib/paths.ts";
import { checkEntity, readIntegerSelection } from "#lib/server/actions.ts";
import { listArtifactVersions } from "#lib/server/artifact-viewer.ts";
import { deleteArtifactVersions, deleteCollection, findCollection } from "#lib/server/artifacts.ts";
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
	deleteVersions: async ({ params, request, url }) => {
		checkEntity(params.entity);
		const versions = await readIntegerSelection(request, "version", "version");
		if (!Array.isArray(versions)) {
			return versions;
		}
		const db = getDB();
		const collection = await findCollection(db, params.project, params.name);
		if (!collection || collection.typeName !== params.type) {
			error(404, `Artifact "${params.project}/${params.name}" does not exist`);
		}
		const deleted = await deleteArtifactVersions(
			db,
			new ArtifactStorage(db, url.origin),
			collection.id,
			versions,
			new Date().toISOString()
		);
		return { deleted };
	},
	delete: async ({ params, url }) => {
		checkEntity(params.entity);
		const db = getDB();
		const collection = await findCollection(db, params.project, params.name);
		if (collection && collection.typeName === params.type) {
			await deleteCollection(db, new ArtifactStorage(db, url.origin), collection.id);
		}
		redirect(303, artifactsPath(params.entity, params.project));
	}
} satisfies Actions;
