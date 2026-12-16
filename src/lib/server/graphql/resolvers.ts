import { isJsonObject, parseLooseJson } from "../../loose-json";
import { deleteProjectArtifacts, deleteRunArtifacts } from "../artifacts";
import { UserError } from "../errors";
import { fromGlobalId, toGlobalId } from "../global-id";
import {
	deleteProject,
	deleteRun,
	findProject,
	findProjectById,
	findRun,
	findRunById,
	type LogLineRow,
	type LogPosition,
	type ProjectRow,
	readLineTail,
	readLogLines,
	rewindRun,
	type RunFields,
	type RunRow,
	runState,
	updateRun,
	upsertRun
} from "../runs";
import { artifactResolvers } from "./artifact-resolvers";
import { checkEntity, checkJsonObject, type Context, type ResolverMap } from "./context";

export { type Context, UserError };

interface EntitySource {
	name: string;
}

interface ProjectArgs {
	name?: string | null;
	entityName?: string | null;
}

interface UpsertBucketInput {
	id?: string | null;
	name?: string | null;
	groupName?: string | null;
	modelName?: string | null;
	entityName?: string | null;
	description?: string | null;
	displayName?: string | null;
	notes?: string | null;
	commit?: string | null;
	config?: string | null;
	host?: string | null;
	jobProgram?: string | null;
	jobRepo?: string | null;
	jobType?: string | null;
	state?: string | null;
	sweep?: string | null;
	tags?: string[] | null;
	summaryMetrics?: string | null;
	clientMutationId?: string | null;
}

interface CreateRunFilesInput {
	entityName: string;
	projectName: string;
	runName: string;
	files: string[];
	clientMutationId?: string | null;
}

interface RewindRunInput {
	runName: string;
	entityName?: string | null;
	projectName?: string | null;
	metricName: string;
	metricValue: number;
	clientMutationId?: string | null;
}

interface DeleteRunInput {
	id: string;
	deleteArtifacts?: boolean | null;
	clientMutationId?: string | null;
}

interface DeleteModelInput {
	id: string;
	clientMutationId?: string | null;
}

interface LogLinesArgs {
	after?: string | null;
	before?: string | null;
	first?: number | null;
	last?: number | null;
}

const DEFAULT_PROJECT = "uncategorized";
const REWIND_METRIC = "_step";
const TAIL_LINES = 10;
const MAX_LOG_LINES = 10_000;
const SERVER_FEATURES = [
	{ name: "STRUCTURED_CONSOLE_LOGS", isEnabled: true },
	{ name: "USE_ARTIFACT_WITH_ENTITY_AND_PROJECT_INFORMATION", isEnabled: true }
];
const RUN_NAME_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

const generateRunName = (): string =>
	Array.from(
		crypto.getRandomValues(new Uint8Array(8)),
		(b) => RUN_NAME_ALPHABET[b % RUN_NAME_ALPHABET.length]
	).join("");

const toRunFields = (input: UpsertBucketInput): RunFields => ({
	displayName: input.displayName ?? null,
	description: input.description ?? null,
	notes: input.notes ?? null,
	config: checkJsonObject(input.config, "config"),
	summaryMetrics: checkJsonObject(input.summaryMetrics, "summaryMetrics"),
	tags: input.tags ?? null,
	groupName: input.groupName ?? null,
	jobType: input.jobType ?? null,
	host: input.host ?? null,
	program: input.jobProgram ?? null,
	repo: input.jobRepo ?? null,
	commit: input.commit ?? null,
	sweepName: input.sweep ?? null,
	state: input.state ?? null
});

const selectWandbConfig = (config: string | null, keys: string[] | null | undefined): string => {
	let wandb: Record<string, unknown> = {};
	try {
		const parsed = config === null ? null : parseLooseJson(config);
		const value = isJsonObject(parsed) && isJsonObject(parsed._wandb) ? parsed._wandb.value : null;
		if (isJsonObject(value)) {
			wandb = value;
		}
	} catch {
		wandb = {};
	}
	if (!keys) {
		return JSON.stringify(wandb);
	}
	return JSON.stringify(
		Object.fromEntries(keys.filter((key) => key in wandb).map((key) => [key, wandb[key]]))
	);
};

const findProjectForEntity = (
	args: ProjectArgs,
	context: Context
): Promise<ProjectRow | null> | null => {
	if ((args.entityName && args.entityName !== context.entityName) || !args.name) {
		return null;
	}
	return findProject(context.db, args.name);
};

const toLogCursor = (row: LogPosition): string =>
	btoa(JSON.stringify([row.lineNum, row.segmentId]));

const fromLogCursor = (cursor: string | null | undefined, field: string): LogPosition | null => {
	if (cursor === null || cursor === undefined) {
		return null;
	}
	let parsed: unknown;
	try {
		parsed = JSON.parse(atob(cursor));
	} catch {
		parsed = null;
	}
	if (
		!Array.isArray(parsed)
		|| parsed.length !== 2
		|| !Number.isSafeInteger(parsed[0])
		|| typeof parsed[1] !== "string"
	) {
		throw new UserError(`${field} is not a valid cursor`);
	}
	return { lineNum: parsed[0] as number, segmentId: parsed[1] };
};

const checkCount = (value: number | null | undefined, field: string): number | null => {
	if (value === null || value === undefined) {
		return null;
	}
	if (value < 0) {
		throw new UserError(`${field} must not be negative`);
	}
	return Math.min(value, MAX_LOG_LINES);
};

const readLogLineConnection = async (run: RunRow, args: LogLinesArgs, context: Context) => {
	const first = checkCount(args.first, "first");
	const last = checkCount(args.last, "last");
	if (first !== null && last !== null) {
		throw new UserError("cannot combine first and last");
	}
	const after = fromLogCursor(args.after, "after");
	const before = fromLogCursor(args.before, "before");
	const fromEnd = last !== null;
	const limit = last ?? first ?? MAX_LOG_LINES;
	const { rows, hasMore } = await readLogLines(context.db, run.id, {
		after,
		before,
		limit,
		fromEnd
	});
	const edges = rows.map((row: LogLineRow) => ({
		cursor: toLogCursor(row),
		node: {
			id: btoa(`LogLine:${run.id}:${row.lineNum}:${row.segmentId}`),
			number: row.lineNum,
			line: row.content,
			level: row.level,
			label: row.label,
			timestamp: row.timestamp
		}
	}));
	return {
		edges,
		pageInfo: {
			startCursor: edges.at(0)?.cursor ?? null,
			endCursor: edges.at(-1)?.cursor ?? null,
			hasNextPage: fromEnd ? before !== null : hasMore,
			hasPreviousPage: fromEnd ? hasMore : after !== null
		}
	};
};

const query = {
	viewer: () => ({}),
	serverInfo: () => ({ features: SERVER_FEATURES }),
	entity: (_source: unknown, args: { name?: string | null }, context: Context) =>
		args.name === context.entityName ? { name: context.entityName } : null,
	project: (_source: unknown, args: ProjectArgs, context: Context) =>
		findProjectForEntity(args, context),
	model: (_source: unknown, args: ProjectArgs, context: Context) =>
		findProjectForEntity(args, context)
};

const mutation = {
	upsertBucket: async (_source: unknown, args: { input: UpsertBucketInput }, context: Context) => {
		const { input } = args;
		checkEntity(input.entityName, context);
		const fields = toRunFields(input);
		const now = new Date().toISOString();
		if (input.id) {
			const runId = fromGlobalId("Run", input.id);
			const existing = runId === null ? null : await findRunById(context.db, runId);
			if (!existing) {
				throw new UserError(`run ${input.id} does not exist`);
			}
			return {
				bucket: await updateRun(context.db, existing.id, fields, now),
				inserted: false,
				clientMutationId: input.clientMutationId
			};
		}
		const runName = input.name || generateRunName();
		const upserted = await upsertRun(
			context.db,
			input.modelName || DEFAULT_PROJECT,
			runName,
			fields,
			now
		);
		if (!upserted) {
			throw new UserError(
				`run ${runName} was previously created and deleted; use a different run ID`
			);
		}
		return {
			bucket: upserted.run,
			inserted: upserted.inserted,
			clientMutationId: input.clientMutationId
		};
	},
	createRunFiles: async (
		_source: unknown,
		args: { input: CreateRunFilesInput },
		context: Context
	) => {
		const { input } = args;
		checkEntity(input.entityName, context);
		const run = await findRun(context.db, input.projectName, input.runName);
		if (!run) {
			throw new UserError(`run ${input.projectName}/${input.runName} does not exist`);
		}
		return {
			runID: toGlobalId("Run", run.id),
			uploadHeaders: [],
			files: input.files.map((name) => ({ name, uploadUrl: null })),
			clientMutationId: input.clientMutationId
		};
	},
	rewindRun: async (_source: unknown, args: { input: RewindRunInput }, context: Context) => {
		const { input } = args;
		checkEntity(input.entityName, context);
		if (input.metricName !== REWIND_METRIC) {
			throw new UserError(`rewind supports only the ${REWIND_METRIC} metric`);
		}
		if (!Number.isSafeInteger(input.metricValue) || input.metricValue < 0) {
			throw new UserError(`${REWIND_METRIC} must be a non-negative integer`);
		}
		const projectName = input.projectName || DEFAULT_PROJECT;
		const run = await findRun(context.db, projectName, input.runName);
		if (!run) {
			throw new UserError(`run ${projectName}/${input.runName} does not exist`);
		}
		return {
			rewoundRun: await rewindRun(
				context.db,
				run.id,
				input.metricValue,
				new Date().toISOString()
			),
			clientMutationId: input.clientMutationId
		};
	},
	deleteRun: async (_source: unknown, args: { input: DeleteRunInput }, context: Context) => {
		const { input } = args;
		const runId = fromGlobalId("Run", input.id);
		const existing = runId === null ? null : await findRunById(context.db, runId);
		if (!existing) {
			throw new UserError(`run ${input.id} does not exist`);
		}
		if (input.deleteArtifacts) {
			await deleteRunArtifacts(context.db, context.storage, existing.id);
		}
		await deleteRun(context.db, existing.id, new Date().toISOString());
		return { clientMutationId: input.clientMutationId };
	},
	deleteModel: async (_source: unknown, args: { input: DeleteModelInput }, context: Context) => {
		const { input } = args;
		const projectId = fromGlobalId("Project", input.id);
		const existing = projectId === null ? null : await findProjectById(context.db, projectId);
		if (!existing) {
			throw new UserError(`project ${input.id} does not exist`);
		}
		await deleteProjectArtifacts(context.db, context.storage, existing.id);
		await deleteProject(context.db, existing.id, new Date().toISOString());
		return { success: true, clientMutationId: input.clientMutationId };
	}
};

const user = {
	id: () => toGlobalId("User", 1),
	name: (_source: unknown, _args: unknown, context: Context) => context.entityName,
	username: (_source: unknown, _args: unknown, context: Context) => context.entityName,
	entity: (_source: unknown, _args: unknown, context: Context) => context.entityName,
	admin: () => false,
	flags: () => "{}",
	teams: (_source: unknown, _args: unknown, context: Context) => ({
		edges: [{ node: { name: context.entityName } }]
	})
};

const entity = {
	id: () => toGlobalId("Entity", 1),
	name: (source: EntitySource) => source.name,
	organization: () => null
};

const project = {
	id: (source: ProjectRow) => toGlobalId("Project", source.id),
	entityName: (_source: ProjectRow, _args: unknown, context: Context) => context.entityName,
	entity: (_source: ProjectRow, _args: unknown, context: Context) => ({
		name: context.entityName
	}),
	run: (source: ProjectRow, args: { name: string }, context: Context) =>
		findRun(context.db, source.name, args.name),
	bucket: (source: ProjectRow, args: { name: string }, context: Context) =>
		findRun(context.db, source.name, args.name)
};

const run = {
	id: (source: RunRow) => toGlobalId("Run", source.id),
	state: (source: RunRow) => runState(source, Date.now()),
	config: (source: RunRow) => source.config ?? "{}",
	summaryMetrics: (source: RunRow) => source.summaryMetrics ?? "{}",
	readOnly: () => false,
	systemMetrics: () => "{}",
	historyKeys: (source: RunRow) =>
		JSON.stringify({ keys: {}, lastStep: Math.max(source.historyLineCount - 1, 0) }),
	wandbConfig: (source: RunRow, args: { keys?: string[] | null }) =>
		selectWandbConfig(source.config, args.keys),
	tags: (source: RunRow) => JSON.parse(source.tags) as string[],
	group: (source: RunRow) => source.groupName,
	stopped: () => false,
	project: (source: RunRow, _args: unknown, context: Context) =>
		findProject(context.db, source.projectName),
	user: () => ({}),
	logLines: (source: RunRow, args: LogLinesArgs, context: Context) =>
		readLogLineConnection(source, args, context),
	historyTail: async (source: RunRow, _args: unknown, context: Context) =>
		JSON.stringify(await readLineTail(context.db, "history", source.id, TAIL_LINES)),
	eventsTail: async (source: RunRow, _args: unknown, context: Context) =>
		JSON.stringify(await readLineTail(context.db, "events", source.id, TAIL_LINES))
};

const merge = (base: ResolverMap, extra: ResolverMap | undefined): ResolverMap => ({
	...base,
	...extra
});

export const resolvers: Record<string, ResolverMap> = {
	...artifactResolvers,
	Query: merge(query, artifactResolvers.Query),
	Mutation: merge(mutation, artifactResolvers.Mutation),
	User: user,
	Entity: merge(entity, artifactResolvers.Entity),
	Project: merge(project, artifactResolvers.Project),
	Run: merge(run, artifactResolvers.Run)
};
