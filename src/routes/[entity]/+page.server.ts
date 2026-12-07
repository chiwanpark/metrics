import { getDB } from "#lib/server/db.ts";
import { listProjects } from "#lib/server/viewer.ts";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async () => ({ projects: await listProjects(getDB()) });
