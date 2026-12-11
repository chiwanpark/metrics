import { readIntegerSelection } from "#lib/server/actions.ts";
import { createApiKey, deleteApiKeys, listApiKeys } from "#lib/server/api-keys.ts";
import { getDB } from "#lib/server/db.ts";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async () => ({ apiKeys: await listApiKeys(getDB()) });

export const actions = {
	create: async () => ({ apiKey: await createApiKey(getDB()) }),
	delete: async ({ request }) => {
		const ids = await readIntegerSelection(request, "id", "API key");
		if (!Array.isArray(ids)) {
			return ids;
		}
		return { deleted: await deleteApiKeys(getDB(), ids) };
	}
} satisfies Actions;
