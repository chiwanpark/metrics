import { serveArtifactFile } from "#lib/server/artifact-download.ts";
import type { RequestHandler } from "./$types";

const MIN_SEGMENTS = 6;

export const GET: RequestHandler = ({ request, params }) => {
	const segments = params.path.split("/");
	if (segments.length < MIN_SEGMENTS) {
		return new Response("Not Found", { status: 404 });
	}
	return serveArtifactFile(request, segments[1], segments[segments.length - 2]);
};
