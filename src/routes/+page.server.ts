import { entityPath } from "#lib/paths.ts";
import { getEntityName } from "#lib/server/config.ts";
import { redirect } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = () => {
	redirect(307, entityPath(getEntityName()));
};
