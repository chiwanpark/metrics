import { readPageQuery } from "#lib/paging.ts";
import { getDB } from "#lib/server/db.ts";
import { listRuns } from "#lib/server/viewer.ts";
import { error } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ params, url }) => {
	const runs = await listRuns(getDB(), params.project, readPageQuery(url), Date.now());
	if (!runs) {
		error(404, `Project "${params.project}" does not exist`);
	}
	return { runs };
};
