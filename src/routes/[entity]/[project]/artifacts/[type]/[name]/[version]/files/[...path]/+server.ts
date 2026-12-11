import { findArtifactVersion } from "#lib/server/artifact-viewer.ts";
import { findArtifactFile } from "#lib/server/artifacts.ts";
import { getEntityName } from "#lib/server/config.ts";
import { getDB } from "#lib/server/db.ts";
import { getArtifactsBucket, serveObject } from "#lib/server/storage.ts";
import { error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async ({ params, request }) => {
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
	const file = artifact ? await findArtifactFile(db, artifact.id, params.path) : null;
	if (!file?.objectKey) {
		error(404, `File "${params.path}" does not exist`);
	}
	return serveObject(
		getArtifactsBucket(),
		file.objectKey,
		request,
		params.path.slice(params.path.lastIndexOf("/") + 1)
	);
};
