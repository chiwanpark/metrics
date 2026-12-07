import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { parseArgs } from "node:util";

const usage = "usage: pnpm create-api-key <username> [--email <email>] [--remote]";

const { values, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		email: { type: "string" },
		remote: { type: "boolean", default: false }
	}
});

const [username] = positionals;
if (!username || positionals.length > 1 || !/^[A-Za-z0-9_.-]+$/.test(username)) {
	console.error(usage);
	process.exit(1);
}
if (values.email !== undefined && !/^[^\s'@]+@[^\s'@]+$/.test(values.email)) {
	console.error(`invalid email: ${values.email}`);
	process.exit(1);
}

const apiKey = `metrics-${randomBytes(24).toString("hex")}`;
const keyHash = createHash("sha256").update(apiKey).digest("hex");
const email = values.email === undefined ? "NULL" : `'${values.email}'`;
const sql = [
	`INSERT INTO users (username, email) VALUES ('${username}', ${email})`,
	"ON CONFLICT (username) DO UPDATE SET email = COALESCE(excluded.email, email);",
	`INSERT INTO api_keys (user_id, key_hash) SELECT id, '${keyHash}' FROM users`,
	`WHERE username = '${username}';`
].join(" ");

execFileSync(
	"pnpm",
	[
		"exec",
		"wrangler",
		"d1",
		"execute",
		"DB",
		values.remote ? "--remote" : "--local",
		"--command",
		sql
	],
	{ stdio: ["ignore", "ignore", "inherit"] }
);

console.log(`API key for ${username}: ${apiKey}`);
