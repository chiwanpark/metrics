import { verifyAccessRequest } from "#lib/server/access.ts";
import { getAccessConfig } from "#lib/server/config.ts";
import { dev } from "$app/env";
import type { Handle } from "@sveltejs/kit/hooks";

const UNGUARDED_ROUTES = new Set<string | null>([
	null,
	"/graphql",
	"/files/[entity]/[project]/[run]/file_stream",
	"/sdk/objects/[...key]",
	"/artifactsV2/[...path]",
	"/artifacts/[entity]/[digest]"
]);

export const handle: Handle = async ({ event, resolve }) => {
	if (dev || UNGUARDED_ROUTES.has(event.route.id)) {
		return resolve(event);
	}
	const config = getAccessConfig();
	if (!config) {
		console.error("Set ACCESS_TEAM_DOMAIN and ACCESS_AUD to use Cloudflare Access");
		return new Response("Cloudflare Access is not configured", { status: 500 });
	}
	if (!(await verifyAccessRequest(event.request, config))) {
		return new Response("Forbidden", { status: 403 });
	}
	return resolve(event);
};
