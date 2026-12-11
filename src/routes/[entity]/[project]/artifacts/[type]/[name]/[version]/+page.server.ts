import { readPageQuery } from "#lib/paging.ts";
import { artifactPath } from "#lib/paths.ts";
import {
	findArtifactVersion,
	listArtifactFilePage,
	readArtifactDetails
} from "#lib/server/artifact-viewer.ts";
import { deleteArtifacts, repairLatestAlias } from "#lib/server/artifacts.ts";
import { getEntityName } from "#lib/server/config.ts";
import { getDB } from "#lib/server/db.ts";
import { ArtifactStorage } from "#lib/server/storage.ts";
import { error, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";

const notFound = (params: { project: string; name: string; version: string }): never =>
	error(404, `Artifact "${params.project}/${params.name}:${params.version}" does not exist`);

export const load: PageServerLoad = async ({ params, url }) => {
	const db = getDB();
	const artifact = await findArtifactVersion(
		db,
		params.project,
		params.type,
		params.name,
		params.version
	);
	if (!artifact) {
		return notFound(params);
	}
	const [details, files] = await Promise.all([
		readArtifactDetails(db, artifact),
		listArtifactFilePage(db, artifact.id, readPageQuery(url))
	]);
	return { details, files };
};

export const actions = {
	delete: async ({ params, url }) => {
		if (params.entity !== getEntityName()) {
			error(404, `Entity "${params.entity}" does not exist`);
		}
		const db = getDB();
		const artifact = await findArtifactVersion(
			db,
			params.project,
			params.type,
			params.name,
			params.version
		);
		if (artifact) {
			await deleteArtifacts(db, new ArtifactStorage(db, url.origin), [artifact.id]);
			await repairLatestAlias(db, artifact.collectionId, new Date().toISOString());
		}
		redirect(303, artifactPath(params.entity, params.project, params.type, params.name));
	}
} satisfies Actions;
