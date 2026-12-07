import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { parseArgs } from "node:util";

const usage = "usage: pnpm delete-api-key <api key> [--remote]";

const { values, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		remote: { type: "boolean", default: false }
	}
});

const [apiKey] = positionals;
if (!apiKey || positionals.length > 1) {
	console.error(usage);
	process.exit(1);
}

const keyHash = createHash("sha256").update(apiKey).digest("hex");
const sql = [
	"DELETE FROM api_keys",
	`WHERE key_hash = '${keyHash}'`,
	"RETURNING (SELECT username FROM users WHERE id = user_id) AS username"
].join(" ");

const output = execFileSync(
	"pnpm",
	[
		"exec",
		"wrangler",
		"d1",
		"execute",
		"DB",
		values.remote ? "--remote" : "--local",
		"--json",
		"--command",
		sql
	],
	{ encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] }
);
const [result] = JSON.parse(output) as { results: { username: string | null }[] }[];

if (result.results.length === 0) {
	console.error("the API key does not exist");
	process.exit(1);
}
console.log(`Deleted an API key of ${result.results[0].username ?? "an unknown user"}.`);
