export const hashApiKey = async (apiKey: string): Promise<string> => {
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(apiKey));
	return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
};

const readApiKey = (request: Request): string | null => {
	const header = request.headers.get("Authorization");
	if (!header) {
		return null;
	}
	const [scheme, credentials] = header.split(" ", 2);
	if (scheme.toLowerCase() !== "basic" || !credentials) {
		return null;
	}
	let decoded: string;
	try {
		decoded = atob(credentials);
	} catch {
		return null;
	}
	const separator = decoded.indexOf(":");
	const apiKey = separator === -1 ? "" : decoded.slice(separator + 1);
	return apiKey || null;
};

export const authenticate = async (db: D1Database, request: Request): Promise<boolean> => {
	const apiKey = readApiKey(request);
	if (!apiKey) {
		return false;
	}
	const row = await db
		.prepare("SELECT 1 AS found FROM api_keys WHERE key_hash = ?")
		.bind(await hashApiKey(apiKey))
		.first<{ found: number }>();
	return row !== null;
};
