export interface User {
	id: number;
	username: string;
	email: string | null;
}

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

export const findUserById = (db: D1Database, id: number): Promise<User | null> =>
	db.prepare("SELECT id, username, email FROM users WHERE id = ?").bind(id).first<User>();

export const authenticate = async (db: D1Database, request: Request): Promise<User | null> => {
	const apiKey = readApiKey(request);
	if (!apiKey) {
		return null;
	}
	return db
		.prepare(
			`SELECT u.id, u.username, u.email
			FROM api_keys k JOIN users u ON u.id = k.user_id
			WHERE k.key_hash = ?`
		)
		.bind(await hashApiKey(apiKey))
		.first<User>();
};
