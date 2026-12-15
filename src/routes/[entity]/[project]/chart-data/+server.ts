import { MAX_COMPARE_RUNS } from "#lib/charts.ts";
import { getEntityName } from "#lib/server/config.ts";
import { getDB } from "#lib/server/db.ts";
import { isJsonObject } from "#lib/server/loose-json.ts";
import { readRunsChartData } from "#lib/server/viewer.ts";
import type { ChartDataRequest } from "#lib/types.ts";
import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

const isStringArray = (value: unknown): value is string[] =>
	Array.isArray(value) && value.every((item) => typeof item === "string");

const parseRequest = (body: unknown): ChartDataRequest | null => {
	if (!isJsonObject(body) || !Array.isArray(body.runs) || body.runs.length > MAX_COMPARE_RUNS) {
		return null;
	}
	const runs: ChartDataRequest["runs"] = [];
	for (const run of body.runs as unknown[]) {
		if (
			!isJsonObject(run) || typeof run.name !== "string" || !isStringArray(run.history)
			|| !isStringArray(run.events)
		) {
			return null;
		}
		runs.push({ name: run.name, history: run.history, events: run.events });
	}
	return { runs };
};

export const POST: RequestHandler = async ({ params, request }) => {
	if (params.entity !== getEntityName()) {
		error(404, `Entity "${params.entity}" does not exist`);
	}
	const body: unknown = await request.json().catch(() => null);
	const parsed = parseRequest(body);
	if (!parsed) {
		error(400, "Invalid chart data request");
	}
	const data = await readRunsChartData(getDB(), params.project, parsed);
	if (!data) {
		error(404, `Project "${params.project}" does not exist`);
	}
	return json(data);
};
