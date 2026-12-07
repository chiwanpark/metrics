import { authenticate } from "#lib/server/auth.ts";
import { getEntityName } from "#lib/server/config.ts";
import { getDB } from "#lib/server/db.ts";
import { FileStreamRequestError, parseFileStreamRequest } from "#lib/server/file-stream.ts";
import { findRun, recordFileStream } from "#lib/server/runs.ts";
import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

const error = (status: number, message: string) => json({ error: message }, { status });

export const POST: RequestHandler = async ({ request, params }) => {
	const db = getDB();
	const user = await authenticate(db, request);
	if (!user) {
		return error(401, "invalid API key");
	}
	if (params.entity !== getEntityName()) {
		return error(404, `entity "${params.entity}" does not exist`);
	}
	const run = await findRun(db, params.project, params.run);
	if (!run) {
		return error(404, `run ${params.project}/${params.run} does not exist`);
	}
	let data;
	try {
		data = parseFileStreamRequest(
			await request.json(),
			request.headers.get("X-Wandb-Segment-Id") ?? ""
		);
	} catch (e) {
		if (e instanceof SyntaxError || e instanceof FileStreamRequestError) {
			return error(400, e.message);
		}
		throw e;
	}
	await recordFileStream(db, run.id, data, new Date().toISOString());
	return json({});
};
