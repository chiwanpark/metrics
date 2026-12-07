import { runPath } from "#lib/paths.ts";
import { redirect } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ params }) => {
	redirect(307, runPath(params.entity, params.project, params.run));
};
