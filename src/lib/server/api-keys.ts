import type { ApiKeyItem } from "../types";
import { hashApiKey } from "./auth";

const newApiKey = (): string => {
	const bytes = crypto.getRandomValues(new Uint8Array(24));
	return `metrics-${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
};

export const listApiKeys = async (db: D1Database): Promise<ApiKeyItem[]> => {
	const { results } = await db
		.prepare(
			`SELECT id, created_at AS createdAt FROM api_keys
			ORDER BY created_at DESC, id DESC`
		)
		.all<ApiKeyItem>();
	return results;
};

export const createApiKey = async (db: D1Database): Promise<string> => {
	const apiKey = newApiKey();
	await db
		.prepare("INSERT INTO api_keys (key_hash) VALUES (?)")
		.bind(await hashApiKey(apiKey))
		.run();
	return apiKey;
};

export const deleteApiKeys = async (db: D1Database, ids: number[]): Promise<number> => {
	const result = await db
		.prepare("DELETE FROM api_keys WHERE id IN (SELECT value FROM json_each(?))")
		.bind(JSON.stringify(ids))
		.run();
	return result.meta.changes;
};
