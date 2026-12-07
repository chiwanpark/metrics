import { readPageQuery } from "#lib/paging.ts";
import { getDB } from "#lib/server/db.ts";
import { readLinePage } from "#lib/server/viewer.ts";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ parent, url }) => {
	const { run } = await parent();
	return {
		lines: await readLinePage(getDB(), "events", run, {
			...readPageQuery(url),
			includeRewound: false
		})
	};
};
