import { authenticate } from "#lib/server/auth.ts";
import { getEntityName } from "#lib/server/config.ts";
import { getDB } from "#lib/server/db.ts";
import { executeGraphQL } from "#lib/server/graphql/index.ts";
import { isJsonObject } from "#lib/server/loose-json.ts";
import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

const error = (status: number, message: string) => json({ errors: [{ message }] }, { status });

export const POST: RequestHandler = async ({ request }) => {
	const db = getDB();
	const user = await authenticate(db, request);
	if (!user) {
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
	const result = await executeGraphQL(body, { db, user, entityName: getEntityName() });
	return json(result.body, { status: result.status });
};
