import { readPageQuery } from "#lib/paging.ts";
import { listProjectArtifacts } from "#lib/server/artifact-viewer.ts";
import { getDB } from "#lib/server/db.ts";
import { error } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ params, url }) => {
	const collections = await listProjectArtifacts(getDB(), params.project, readPageQuery(url));
	if (!collections) {
		error(404, `Project "${params.project}" does not exist`);
	}
	return { collections };
};
