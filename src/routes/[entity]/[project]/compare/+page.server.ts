import { MAX_COMPARE_RUNS } from "#lib/charts.ts";
import { getDB } from "#lib/server/db.ts";
import { readCompareRuns } from "#lib/server/viewer.ts";
import { error } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ params, url }) => {
	const names = [...new Set(url.searchParams.getAll("run").filter(Boolean))];
	if (names.length > MAX_COMPARE_RUNS) {
		error(400, `Select at most ${MAX_COMPARE_RUNS} runs to compare`);
	}
	const runs = await readCompareRuns(getDB(), params.project, names, Date.now());
	if (!runs) {
		error(404, `Project "${params.project}" does not exist`);
	}
	const found = new Set(runs.map((run) => run.name));
	return { runs, missing: names.filter((name) => !found.has(name)) };
};
