import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { parseArgs } from "node:util";

const usage = "usage: pnpm create-api-key [--remote]";

const { values, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		remote: { type: "boolean", default: false }
	}
});

if (positionals.length > 0) {
	console.error(usage);
	process.exit(1);
}

const apiKey = `metrics-${randomBytes(24).toString("hex")}`;
const keyHash = createHash("sha256").update(apiKey).digest("hex");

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
		`INSERT INTO api_keys (key_hash) VALUES ('${keyHash}');`
	],
	{ stdio: ["ignore", "ignore", "inherit"] }
);

console.log(`API key: ${apiKey}`);
