import { readPageQuery } from "#lib/paging.ts";
import { checkEntity, readSelection } from "#lib/server/actions.ts";
import { listProjectArtifacts } from "#lib/server/artifact-viewer.ts";
import { deleteCollection, findCollection } from "#lib/server/artifacts.ts";
import { getDB } from "#lib/server/db.ts";
import { ArtifactStorage } from "#lib/server/storage.ts";
import { error } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ params, url }) => {
	const collections = await listProjectArtifacts(getDB(), params.project, readPageQuery(url));
	if (!collections) {
		error(404, `Project "${params.project}" does not exist`);
	}
	return { collections };
};

export const actions = {
	deleteArtifacts: async ({ params, request, url }) => {
		checkEntity(params.entity);
		const names = await readSelection(request, "artifact", "artifact");
		if (!Array.isArray(names)) {
			return names;
		}
		const db = getDB();
		const storage = new ArtifactStorage(db, url.origin);
		let deleted = 0;
		for (const name of names) {
			const collection = await findCollection(db, params.project, name);
			if (collection) {
				await deleteCollection(db, storage, collection.id);
				deleted++;
			}
		}
		return { deleted };
	}
} satisfies Actions;
