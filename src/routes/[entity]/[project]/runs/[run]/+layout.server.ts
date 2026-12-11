import { countRunArtifacts } from "#lib/server/artifact-viewer.ts";
import { getDB } from "#lib/server/db.ts";
import { readRunDetails } from "#lib/server/viewer.ts";
import { error } from "@sveltejs/kit";
import type { LayoutServerLoad } from "./$types";

export const load: LayoutServerLoad = async ({ params }) => {
	const db = getDB();
	const details = await readRunDetails(db, params.project, params.run, Date.now());
	if (!details) {
		error(404, `Run "${params.project}/${params.run}" does not exist`);
	}
	return { ...details, artifactCount: await countRunArtifacts(db, details.run.id) };
};
