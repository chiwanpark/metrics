import { getEntityName } from "#lib/server/config.ts";
import { getDB } from "#lib/server/db.ts";
import { findRun } from "#lib/server/runs.ts";
import { contentDisposition } from "#lib/server/storage-common.ts";
import { streamLogText } from "#lib/server/viewer.ts";
import { error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async ({ params }) => {
	if (params.entity !== getEntityName()) {
		error(404, `Entity "${params.entity}" does not exist`);
	}
	const db = getDB();
	const run = await findRun(db, params.project, params.run);
	if (!run) {
		error(404, `Run "${params.project}/${params.run}" does not exist`);
	}
	return new Response(streamLogText(db, run), {
		headers: {
			"Content-Type": "text/plain; charset=utf-8",
			"Content-Disposition": contentDisposition(`${run.name}-output.log`),
			"Cache-Control": "private, no-store"
		}
	});
};
