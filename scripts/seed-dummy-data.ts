import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";

const usage = "usage: pnpm db:seed:local [--clean]";

const { values, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		clean: { type: "boolean", default: false }
	}
});

if (positionals.length > 0) {
	console.error(usage);
	process.exit(1);
}

const USERNAME = "demo";
const PROJECTS = ["demo-mnist", "demo-llm-finetune", "demo-empty"];
const MAX_STATEMENT_BYTES = 90_000;
const MAX_EVENT_LINES = 600;
const EVENT_INTERVAL_MS = 15_000;
const LOG_EVERY_STEPS = 25;
const NOW = Date.now();
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const ID_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
const HEX_ALPHABET = "0123456789abcdef";
const NON_FINITE_MARK = "__non_finite__:";

type Metrics = Record<string, unknown>;
type Kind = "mnist" | "llm";

interface RunSpec {
	project: string;
	displayName: string;
	kind: Kind;
	state: string;
	exitCode: number | null;
	steps: number;
	startedAgo: number;
	lastSeenAgo: number;
	lr: number;
	tags: string[];
	group?: string;
	jobType?: string;
	notes?: string;
	description?: string;
	divergeAt?: number;
	resumeAt?: number;
	rewind?: { step: number; at: number; lr: number };
}

interface Phase {
	segmentId: string;
	from: number;
	to: number;
	diverge: boolean;
	lr: number;
}

interface LineRecord {
	segmentId: string;
	lineNum: number;
	step: number | null;
	data: string;
	rewound: boolean;
}

interface LogRecord {
	segmentId: string;
	lineNum: number;
	level: string;
	timestamp: string;
	content: string;
}

let seed = 20_261_207;
const random = (): number => {
	seed = (seed + 0x6d2b79f5) | 0;
	let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
	t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
	return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
};
const noise = (scale: number): number => (random() - 0.5) * 2 * scale;
const randomId = (length: number, alphabet = ID_ALPHABET): string =>
	Array.from({ length }, () => alphabet[Math.floor(random() * alphabet.length)]).join("");
const randomHex = (length: number): string => randomId(length, HEX_ALPHABET);
const round = (value: number, digits = 6): number => Number(value.toFixed(digits));
const clamp = (value: number, min: number, max: number): number =>
	Math.min(max, Math.max(min, value));
const iso = (ms: number): string => new Date(ms).toISOString();
const logTimestamp = (ms: number): string => iso(ms).replace("Z", "000");
const ansi = (code: string, text: string): string => `\u001b[${code}m${text}\u001b[0m`;
const formatMetric = (value: unknown): string =>
	typeof value === "number" ? String(round(value, 4)) : String(value);

const toJson = (value: unknown): string =>
	JSON.stringify(
		value,
		(_key, item: unknown) =>
			typeof item === "number" && !Number.isFinite(item) ? NON_FINITE_MARK + String(item) : item
	).replaceAll(new RegExp(`"${NON_FINITE_MARK}(-?Infinity|NaN)"`, "g"), "$1");

const quote = (value: string | number | null): string => {
	if (value === null) {
		return "NULL";
	}
	return typeof value === "number" ? String(value) : `'${value.replaceAll("'", "''")}'`;
};

const RUNS: RunSpec[] = [
	{
		project: "demo-mnist",
		displayName: "cnn-lr-1e-3",
		kind: "mnist",
		state: "finished",
		exitCode: 0,
		steps: 1000,
		startedAgo: 26 * HOUR,
		lastSeenAgo: 25 * HOUR,
		lr: 1e-3,
		tags: ["baseline", "cnn"],
		group: "lr-sweep",
		jobType: "train"
	},
	{
		project: "demo-mnist",
		displayName: "cnn-lr-1e-2",
		kind: "mnist",
		state: "failed",
		exitCode: 1,
		steps: 420,
		startedAgo: 24 * HOUR,
		lastSeenAgo: 24 * HOUR - 25 * MINUTE,
		lr: 1e-2,
		tags: ["cnn"],
		group: "lr-sweep",
		jobType: "train",
		divergeAt: 300,
		notes: "Loss became NaN after step 340."
	},
	{
		project: "demo-mnist",
		displayName: "mlp-small",
		kind: "mnist",
		state: "running",
		exitCode: null,
		steps: 640,
		startedAgo: 40 * MINUTE,
		lastSeenAgo: 20_000,
		lr: 3e-3,
		tags: ["mlp"],
		jobType: "train"
	},
	{
		project: "demo-mnist",
		displayName: "resnet18",
		kind: "mnist",
		state: "running",
		exitCode: null,
		steps: 900,
		startedAgo: 6 * HOUR,
		lastSeenAgo: 4 * HOUR,
		lr: 1e-3,
		tags: ["resnet"],
		jobType: "train",
		notes: "The node stopped responding. This run shows as crashed."
	},
	{
		project: "demo-mnist",
		displayName: "cnn-resumed",
		kind: "mnist",
		state: "finished",
		exitCode: 0,
		steps: 1200,
		startedAgo: 12 * HOUR,
		lastSeenAgo: 9 * HOUR,
		lr: 1e-3,
		tags: ["cnn", "resumed"],
		jobType: "train",
		resumeAt: 520,
		notes: "Resumed after a node preemption. Rows come from two segments."
	},
	{
		project: "demo-mnist",
		displayName: "cnn-rewind",
		kind: "mnist",
		state: "finished",
		exitCode: 0,
		steps: 1000,
		startedAgo: 8 * HOUR,
		lastSeenAgo: 6 * HOUR,
		lr: 2e-3,
		tags: ["cnn", "rewind"],
		jobType: "train",
		divergeAt: 450,
		rewind: { step: 400, at: 560, lr: 2e-2 },
		notes: "Diverged with lr 2e-2. Rewound to step 400 and continued with lr 2e-3."
	},
	{
		project: "demo-llm-finetune",
		displayName: "lora-r8",
		kind: "llm",
		state: "finished",
		exitCode: 0,
		steps: 2000,
		startedAgo: 30 * HOUR,
		lastSeenAgo: 23 * HOUR,
		lr: 2e-4,
		tags: ["lora", "r8"],
		group: "lora-rank",
		jobType: "finetune",
		description: "LoRA rank 8 on a 7B base model."
	},
	{
		project: "demo-llm-finetune",
		displayName: "lora-r16",
		kind: "llm",
		state: "preempting",
		exitCode: null,
		steps: 750,
		startedAgo: 3 * HOUR,
		lastSeenAgo: MINUTE,
		lr: 1e-4,
		tags: ["lora", "r16"],
		group: "lora-rank",
		jobType: "finetune"
	}
];

const GPU_COUNT: Record<Kind, number> = { mnist: 1, llm: 8 };
const HOST: Record<Kind, string> = { mnist: "gpu-node-02", llm: "gpu-node-07" };

const mnistMetrics = (step: number, spec: RunSpec, phase: Phase): Metrics => {
	const progress = step / spec.steps;
	let loss = 0.04 + 2.26 * Math.exp(-progress * 6 * Math.min(phase.lr / 1e-3, 3)) + noise(0.03);
	if (phase.diverge && spec.divergeAt !== undefined && step >= spec.divergeAt) {
		const over = step - spec.divergeAt;
		loss = over > 40 ? NaN : loss * Math.exp(over / 8);
	}
	const row: Metrics = {
		"train/loss": round(loss),
		"train/acc": round(clamp(1 - loss / 2.4 + noise(0.01), 0, 1)),
		"train/lr": round(phase.lr * 0.5 * (1 + Math.cos(Math.PI * progress)), 9),
		epoch: Math.floor(progress * 10)
	};
	if ((step + 1) % 100 === 0) {
		row["val/loss"] = Number.isNaN(loss) ? Infinity : round(loss * 1.08 + noise(0.02));
		row["val/acc"] = Number.isNaN(loss) ? NaN : round(clamp(1 - loss / 2.3, 0, 1));
	}
	return row;
};

const llmMetrics = (step: number, spec: RunSpec): Metrics => {
	const progress = step / spec.steps;
	const warmup = Math.min(1, step / 100);
	const loss = 1.25 + 1.4 * Math.exp(-progress * 4) + noise(0.05);
	const row: Metrics = {
		"train/loss": round(loss),
		"train/grad_norm": round(0.4 + 2 * Math.exp(-progress * 8) + Math.abs(noise(0.15))),
		"train/lr": round(spec.lr * warmup * 0.5 * (1 + Math.cos(Math.PI * progress)), 9),
		"train/tokens_per_sec": round(3200 + noise(150), 1),
		"train/global_tokens": (step + 1) * 4096 * 32
	};
	if ((step + 1) % 50 === 0) {
		const evalLoss = loss + 0.06 + noise(0.02);
		row["eval/loss"] = round(evalLoss);
		row["eval/perplexity"] = round(Math.exp(evalLoss), 4);
	}
	if (step === spec.steps - 1) {
		row["eval/samples"] = {
			_type: "table-file",
			path: `media/table/eval/samples_${step}_${randomId(20)}.table.json`,
			sha256: randomHex(64),
			size: 18_342,
			ncols: 3,
			nrows: 16
		};
	}
	return row;
};

const systemMetrics = (kind: Kind, runtime: number, busy: boolean): Metrics => {
	const row: Metrics = {
		"system.cpu": round(clamp((busy ? 45 : 5) + noise(8), 0, 100), 2),
		"system.memory_percent": round(clamp(38 + noise(4), 0, 100), 2),
		"system.proc.memory.rssMB": round(5200 + noise(300), 2),
		"system.proc.memory.percent": round(8 + noise(1), 2),
		"system.disk./.usagePercent": round(61.4 + runtime / 36_000, 3),
		"system.disk./.usageGB": round(286.2 + runtime / 7200, 3),
		"system.network.sent": Math.round(runtime * 52_000 + random() * 10_000),
		"system.network.recv": Math.round(runtime * 180_000 + random() * 50_000)
	};
	for (let gpu = 0; gpu < GPU_COUNT[kind]; gpu++) {
		row[`system.gpu.${gpu}.gpu`] = round(busy ? clamp(92 + noise(6), 0, 100) : 0, 1);
		row[`system.gpu.${gpu}.memory`] = round(busy ? 55 + noise(10) : 0, 1);
		row[`system.gpu.${gpu}.memoryAllocated`] = round(busy ? 71 + noise(2) : 1, 2);
		row[`system.gpu.${gpu}.temp`] = round(busy ? 68 + noise(4) : 35, 1);
		row[`system.gpu.${gpu}.powerWatts`] = round(busy ? 290 + noise(25) : 60, 2);
		row[`system.gpu.${gpu}.powerPercent`] = round(busy ? 72 + noise(6) : 15, 2);
	}
	return row;
};

const buildConfig = (spec: RunSpec, lr: number, segments: string[]): string => {
	const config: Metrics = spec.kind === "mnist"
		? {
			lr,
			batch_size: 64,
			epochs: 10,
			seed: 42,
			dataset: "mnist",
			optimizer: { name: "adamw", betas: [0.9, 0.999], weight_decay: 0.01 },
			model: { arch: spec.displayName.split("-")[0], hidden: 256, dropout: 0.1 }
		}
		: {
			lr,
			base_model: "example/llm-7b",
			max_steps: spec.steps,
			warmup_steps: 100,
			batch_size: 4,
			grad_accum: 8,
			seq_len: 4096,
			bf16: true,
			lora: { r: Number(spec.tags[1].slice(1)), alpha: 16, dropout: 0.05 }
		};
	const wandb = {
		cli_version: "0.31.0",
		python_version: "3.12.7",
		t: { "1": [1, 5, 55], "2": [1, 5, 55], "3": [13, 16, 23], "4": "3.12.7", "5": "0.31.0" },
		e: Object.fromEntries(
			segments.map((id) => [
				id,
				{
					os: "Linux-6.8.0-x86_64-with-glibc2.39",
					python: "CPython 3.12.7",
					program: "train.py",
					host: HOST[spec.kind],
					gpu_count: GPU_COUNT[spec.kind],
					cpu_count: 32
				}
			])
		)
	};
	return toJson(
		Object.fromEntries(
			[...Object.entries(config), ["_wandb", wandb]].map(([key, value]) => [
				key,
				{ desc: null, value }
			])
		)
	);
};

const buildSummary = (rows: Metrics[], runtime: number): string =>
	toJson({ ...Object.assign({}, ...rows), _wandb: { runtime: Math.round(runtime) } });

const runIdSql = (
	spec: RunSpec,
	name: string
): string => `(SELECT r.id FROM runs r JOIN projects p ON p.id = r.project_id
	WHERE p.name = ${quote(spec.project)} AND r.name = ${quote(name)})`;

const chunkInserts = (head: string, tuples: string[]): string[] => {
	const statements: string[] = [];
	let batch: string[] = [];
	let size = head.length;
	const flush = () => {
		if (batch.length > 0) {
			statements.push(`${head}${batch.join(",\n")});`);
		}
		batch = [];
		size = head.length;
	};
	for (const tuple of tuples) {
		const tupleSize = Buffer.byteLength(tuple) + 2;
		if (size + tupleSize > MAX_STATEMENT_BYTES) {
			flush();
		}
		batch.push(tuple);
		size += tupleSize;
	}
	flush();
	return statements;
};

const buildPhases = (spec: RunSpec): Phase[] => {
	const first = randomId(8);
	if (spec.rewind) {
		return [
			{ segmentId: first, from: 0, to: spec.rewind.at, diverge: true, lr: spec.rewind.lr },
			{
				segmentId: randomId(8),
				from: spec.rewind.step + 1,
				to: spec.steps,
				diverge: false,
				lr: spec.lr
			}
		];
	}
	if (spec.resumeAt !== undefined) {
		return [
			{ segmentId: first, from: 0, to: spec.resumeAt, diverge: false, lr: spec.lr },
			{ segmentId: randomId(8), from: spec.resumeAt, to: spec.steps, diverge: false, lr: spec.lr }
		];
	}
	return [{ segmentId: first, from: 0, to: spec.steps, diverge: true, lr: spec.lr }];
};

const runStatements = (spec: RunSpec): string[] => {
	const name = randomId(8);
	const start = NOW - spec.startedAgo;
	const end = NOW - spec.lastSeenAgo;
	const phases = buildPhases(spec);
	const totalRows = phases.reduce((sum, phase) => sum + phase.to - phase.from, 0);
	const rowTime = (index: number) => start + ((end - start) * (index + 1)) / totalRows;

	const history: LineRecord[] = [];
	const currentRows: Metrics[] = [];
	const rewoundRows: Metrics[] = [];
	const phaseEnds: { time: number; segmentId: string }[] = [];
	const logs: LogRecord[] = [];
	const log = (phase: Phase, time: number, content: string, level = "") =>
		logs.push({
			segmentId: phase.segmentId,
			lineNum: logs.length,
			level,
			timestamp: logTimestamp(time),
			content
		});
	let index = 0;
	for (const phase of phases) {
		const phaseStart = index === 0 ? start : rowTime(index - 1) + 1000;
		log(
			phase,
			phaseStart,
			`${ansi("34;1", "wandb")}: Tracking run with wandb version 0.31.0`,
			"error"
		);
		if (phase !== phases[0]) {
			log(
				phase,
				phaseStart + 200,
				spec.rewind
					? `Rewinding to step ${phase.from - 1} with lr ${phase.lr}`
					: `Resuming from checkpoint at step ${phase.from}`
			);
		}
		log(
			phase,
			phaseStart + 500,
			spec.kind === "mnist" ? "Loading dataset mnist..." : "Loading base model example/llm-7b..."
		);
		log(
			phase,
			phaseStart + 900,
			"UserWarning: TypedStorage is deprecated. It will be removed in the future.",
			"error"
		);
		let warnedNaN = false;
		for (let step = phase.from; step < phase.to; step++, index++) {
			const time = rowTime(index);
			const row = {
				...(spec.kind === "mnist" ? mnistMetrics(step, spec, phase) : llmMetrics(step, spec)),
				_step: step,
				_runtime: round((time - start) / 1000, 3),
				_timestamp: round(time / 1000, 3)
			};
			const rewound = spec.rewind !== undefined && phase === phases[0] && step > spec.rewind.step;
			(rewound ? rewoundRows : currentRows).push(row);
			history.push({ segmentId: phase.segmentId, lineNum: step, step, data: toJson(row), rewound });
			const loss = row["train/loss"];
			if (typeof loss === "number" && Number.isNaN(loss) && !warnedNaN) {
				warnedNaN = true;
				log(phase, time, ansi("33", `WARNING: train/loss is NaN at step ${step}`), "error");
			}
			if ((step + 1) % LOG_EVERY_STEPS === 0) {
				log(
					phase,
					time,
					`step ${step + 1}/${spec.steps} | loss ${formatMetric(loss)} | lr ${
						formatMetric(row["train/lr"])
					}`
				);
			}
			const evalKey = spec.kind === "mnist" ? "val/loss" : "eval/loss";
			if (evalKey in row) {
				log(
					phase,
					time + 100,
					`${ansi("32", "eval")} step ${step + 1}: loss ${
						formatMetric(row[evalKey as keyof typeof row])
					}`
				);
			}
		}
		const phaseEnd = rowTime(index - 1);
		if (phase === phases.at(-1)) {
			if (spec.state === "failed") {
				for (const line of [
					"Traceback (most recent call last):",
					'  File "train.py", line 142, in <module>',
					'    raise RuntimeError("loss is not finite")',
					ansi("31;1", "RuntimeError: loss is not finite")
				]) {
					log(phase, phaseEnd + 200, line, "error");
				}
			} else if (spec.state === "finished") {
				log(phase, phaseEnd + 200, "Training complete.");
			}
		}
		phaseEnds.push({ time: phaseEnd, segmentId: phase.segmentId });
	}

	const eventCount = clamp(Math.floor((end - start) / EVENT_INTERVAL_MS), 1, MAX_EVENT_LINES);
	const events: LineRecord[] = Array.from({ length: eventCount }, (_, lineNum) => {
		const time = start + ((end - start) * (lineNum + 1)) / eventCount;
		const runtime = (time - start) / 1000;
		const phase = phaseEnds.find((item) => time <= item.time) ?? phaseEnds[phaseEnds.length - 1];
		const row = {
			...systemMetrics(spec.kind, runtime, lineNum > 0),
			_wandb: true,
			_timestamp: round(time / 1000, 3),
			_runtime: round(runtime, 3)
		};
		return {
			segmentId: phase.segmentId,
			lineNum,
			step: null,
			data: toJson(row),
			rewound: false
		};
	});

	const segments = phases.map((phase) => phase.segmentId);
	const runId = runIdSql(spec, name);
	const statements = [
		`INSERT INTO runs (
			project_id, name, user_id, display_name, description, notes, state, config,
			summary_metrics, tags, group_name, job_type, host, program, repo, commit_hash, exit_code,
			history_line_count, events_line_count, log_line_count, created_at, updated_at, heartbeat_at
		) VALUES (
			(SELECT id FROM projects WHERE name = ${quote(spec.project)}), ${quote(name)},
			(SELECT id FROM users WHERE username = ${quote(USERNAME)}),
			${quote(spec.displayName)}, ${quote(spec.description ?? null)},
			${quote(spec.notes ?? null)}, ${quote(spec.state)},
			${quote(buildConfig(spec, spec.lr, segments))},
			${quote(buildSummary(currentRows, (end - start) / 1000))},
			${quote(JSON.stringify(spec.tags))}, ${quote(spec.group ?? null)},
			${quote(spec.jobType ?? null)}, ${quote(HOST[spec.kind])}, 'train.py',
			${quote(`git@github.com:example/${spec.kind}.git`)}, ${quote(randomHex(40))},
			${quote(spec.exitCode)}, ${spec.steps}, ${eventCount}, ${logs.length},
			${quote(iso(start))}, ${quote(iso(end))}, ${quote(iso(end))}
		);`
	];
	if (spec.rewind) {
		const rewindTime = phaseEnds[0].time + MINUTE;
		const rewoundSummary = buildSummary(
			[...currentRows.slice(0, spec.rewind.step + 1), ...rewoundRows],
			(rewindTime - start) / 1000
		);
		statements.push(
			`INSERT INTO run_rewinds (run_id, step, config, summary_metrics, created_at) VALUES (
				${runId}, ${spec.rewind.step},
				${quote(buildConfig(spec, spec.rewind.lr, segments.slice(0, 1)))},
				${quote(rewoundSummary)}, ${quote(iso(rewindTime))}
			);`
		);
	}
	for (const rewound of [false, true]) {
		const rewindId = rewound
			? `(SELECT MAX(id) FROM run_rewinds WHERE run_id = ${runId})`
			: "NULL";
		statements.push(
			...chunkInserts(
				`INSERT INTO run_history (run_id, segment_id, line_num, step, rewind_id, data)
				SELECT ${runId}, column1, column2, column3, ${rewindId}, column4 FROM (VALUES\n`,
				history
					.filter((line) => line.rewound === rewound)
					.map((line) =>
						`(${quote(line.segmentId)}, ${line.lineNum}, ${line.step}, ${quote(line.data)})`
					)
			)
		);
	}
	statements.push(
		...chunkInserts(
			`INSERT INTO run_events (run_id, segment_id, line_num, data)
			SELECT ${runId}, column1, column2, column3 FROM (VALUES\n`,
			events.map((line) => `(${quote(line.segmentId)}, ${line.lineNum}, ${quote(line.data)})`)
		)
	);
	statements.push(
		...chunkInserts(
			`INSERT INTO run_logs (run_id, segment_id, line_num, level, label, timestamp, content)
			SELECT ${runId}, column1, column2, column3, '', column4, column5 FROM (VALUES\n`,
			logs.map((line) =>
				`(${quote(line.segmentId)}, ${line.lineNum}, ${quote(line.level)}, ${
					quote(line.timestamp)
				}, ${quote(line.content)})`
			)
		)
	);
	return statements;
};

const projectList = PROJECTS.map(quote).join(", ");
const demoRuns = `SELECT r.id FROM runs r JOIN projects p ON p.id = r.project_id
	WHERE p.name IN (${projectList})`;
const statements = [
	`DELETE FROM run_history WHERE run_id IN (${demoRuns});`,
	`DELETE FROM run_events WHERE run_id IN (${demoRuns});`,
	`DELETE FROM run_logs WHERE run_id IN (${demoRuns});`,
	`DELETE FROM run_rewinds WHERE run_id IN (${demoRuns});`,
	`DELETE FROM runs WHERE id IN (${demoRuns});`,
	`DELETE FROM projects WHERE name IN (${projectList});`,
	`DELETE FROM deleted_runs WHERE project_name IN (${projectList});`
];
if (values.clean) {
	statements.push(
		`DELETE FROM users WHERE username = ${quote(USERNAME)}
		AND NOT EXISTS (SELECT 1 FROM api_keys WHERE user_id = users.id)
		AND NOT EXISTS (SELECT 1 FROM runs WHERE user_id = users.id);`
	);
} else {
	statements.push(
		`INSERT INTO users (username) VALUES (${quote(USERNAME)}) ON CONFLICT (username) DO NOTHING;`,
		...PROJECTS.map((name, i) => `INSERT INTO projects (name, created_at)
			VALUES (${quote(name)}, ${quote(iso(NOW - (40 - i) * HOUR))});`),
		...RUNS.flatMap(runStatements)
	);
}

const dir = mkdtempSync(join(tmpdir(), "metrics-seed-"));
try {
	const file = join(dir, "seed.sql");
	writeFileSync(file, statements.join("\n"));
	execFileSync("pnpm", ["exec", "wrangler", "d1", "execute", "DB", "--local", "--file", file], {
		stdio: ["ignore", "ignore", "inherit"]
	});
} finally {
	rmSync(dir, { recursive: true, force: true });
}

console.log(
	values.clean
		? "Removed the dummy data from the local database."
		: `Saved ${PROJECTS.length} projects and ${RUNS.length} runs of dummy data in the local database.`
);
