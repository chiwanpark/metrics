import { getEntityName } from "#lib/server/config.ts";
import { error } from "@sveltejs/kit";
import type { LayoutServerLoad } from "./$types";

export const load: LayoutServerLoad = ({ params }) => {
	if (params.entity !== getEntityName()) {
		error(404, `Entity "${params.entity}" does not exist`);
	}
};
