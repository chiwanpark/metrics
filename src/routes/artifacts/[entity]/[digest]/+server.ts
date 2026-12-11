import { serveArtifactFile } from "#lib/server/artifact-download.ts";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = ({ request, params }) =>
	serveArtifactFile(request, params.entity, params.digest);
