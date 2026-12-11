import { authenticate } from "#lib/server/auth.ts";
import { getEntityName } from "#lib/server/config.ts";
import { getDB } from "#lib/server/db.ts";
import { executeGraphQL } from "#lib/server/graphql/index.ts";
import { isJsonObject } from "#lib/server/loose-json.ts";
import { ArtifactStorage } from "#lib/server/storage.ts";
import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

const error = (status: number, message: string) => json({ errors: [{ message }] }, { status });

export const POST: RequestHandler = async ({ request, url }) => {
	const db = getDB();
	if (!(await authenticate(db, request))) {
		return error(401, "invalid API key");
	}
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return error(400, "request body must be JSON");
	}
	if (!isJsonObject(body)) {
		return error(400, "request body must be a JSON object");
	}
	const result = await executeGraphQL(body, {
		db,
		entityName: getEntityName(),
		storage: new ArtifactStorage(db, url.origin)
	});
	return json(result.body, { status: result.status });
};
