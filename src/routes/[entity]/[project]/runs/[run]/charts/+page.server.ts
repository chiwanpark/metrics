import { getDB } from "#lib/server/db.ts";
import { readChartData } from "#lib/server/viewer.ts";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ parent }) => {
	const { run } = await parent();
	const db = getDB();
	const [history, events] = await Promise.all([
		readChartData(db, "history", run),
		readChartData(db, "events", run)
	]);
	return { history, events };
};
