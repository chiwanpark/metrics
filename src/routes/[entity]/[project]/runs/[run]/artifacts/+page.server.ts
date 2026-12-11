import { listRunArtifactVersions } from "#lib/server/artifact-viewer.ts";
import { getDB } from "#lib/server/db.ts";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ parent }) => {
	const { run } = await parent();
	return { artifacts: await listRunArtifactVersions(getDB(), run.id) };
};
