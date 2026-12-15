import { getDB } from "#lib/server/db.ts";
import { readChartIndex } from "#lib/server/viewer.ts";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ parent }) => {
	const { run } = await parent();
	return { charts: await readChartIndex(getDB(), run.id) };
};
