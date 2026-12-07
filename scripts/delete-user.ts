import { execFileSync } from "node:child_process";
import { parseArgs } from "node:util";

const usage = "usage: pnpm delete-user <username> [--remote]";

const { values, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		remote: { type: "boolean", default: false }
	}
});

const [username] = positionals;
if (!username || positionals.length > 1 || !/^[A-Za-z0-9_.-]+$/.test(username)) {
	console.error(usage);
	process.exit(1);
}

const sql = `DELETE FROM users WHERE username = '${username}' RETURNING id`;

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
const [result] = JSON.parse(output) as { results: unknown[] }[];

if (result.results.length === 0) {
	console.error(`user ${username} does not exist`);
	process.exit(1);
}
console.log(`Deleted user ${username} and its API keys. Its runs stay without an author.`);
