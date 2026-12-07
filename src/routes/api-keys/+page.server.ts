import { createApiKey, deleteApiKey, listApiKeys } from "#lib/server/api-keys.ts";
import { getDB } from "#lib/server/db.ts";
import { fail } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async () => ({ apiKeys: await listApiKeys(getDB()) });

export const actions = {
	create: async () => ({ apiKey: await createApiKey(getDB()) }),
	delete: async ({ request }) => {
		const value = (await request.formData()).get("id");
		const id = typeof value === "string" && value ? Number(value) : Number.NaN;
		if (!Number.isSafeInteger(id)) {
			return fail(400, { message: "The API key ID is not valid." });
		}
		await deleteApiKey(getDB(), id);
		return { deleted: true };
	}
} satisfies Actions;
