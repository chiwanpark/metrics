import type { GraphQLFieldResolver } from "graphql";
import { findUserById, type User } from "../auth";
import { fromGlobalId, toGlobalId } from "../global-id";
import { isJsonObject, parseLooseJson } from "../loose-json";
import {
	findProject,
	findRun,
	findRunById,
	type ProjectRow,
	readLineTail,
	rewindRun,
	type RunFields,
	type RunRow,
	runState,
	updateRun,
	upsertRun
} from "../runs";

export interface Context {
	db: D1Database;
	user: User;
	entityName: string;
}

export class UserError extends Error {}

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

const DEFAULT_PROJECT = "uncategorized";
const REWIND_METRIC = "_step";
const TAIL_LINES = 10;
const RUN_NAME_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

const generateRunName = (): string =>
	Array.from(
		crypto.getRandomValues(new Uint8Array(8)),
		(b) => RUN_NAME_ALPHABET[b % RUN_NAME_ALPHABET.length]
	).join("");

const checkEntity = (entityName: string | null | undefined, context: Context): void => {
	if (entityName && entityName !== context.entityName) {
		throw new UserError(
			`entity "${entityName}" does not exist; this server has only entity "${context.entityName}"`
		);
	}
};

const checkJsonObject = (value: string | null | undefined, field: string): string | null => {
	if (value === null || value === undefined) {
		return null;
	}
	let parsed: unknown;
	try {
		parsed = parseLooseJson(value);
	} catch {
		throw new UserError(`${field} is not valid JSON`);
	}
	if (!isJsonObject(parsed)) {
		throw new UserError(`${field} must be a JSON object`);
	}
	return value;
};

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

const query = {
	viewer: (_source: unknown, _args: unknown, context: Context) => context.user,
	serverInfo: () => ({ features: [] }),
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
		const { run, inserted } = await upsertRun(
			context.db,
			input.modelName || DEFAULT_PROJECT,
			input.name || generateRunName(),
			context.user.id,
			fields,
			now
		);
		return { bucket: run, inserted, clientMutationId: input.clientMutationId };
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
	}
};

const user = {
	id: (source: User) => toGlobalId("User", source.id),
	name: (source: User) => source.username,
	entity: (_source: User, _args: unknown, context: Context) => context.entityName,
	admin: () => false,
	flags: () => "{}",
	teams: (_source: User, _args: unknown, context: Context) => ({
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
	wandbConfig: (source: RunRow, args: { keys?: string[] | null }) =>
		selectWandbConfig(source.config, args.keys),
	tags: (source: RunRow) => JSON.parse(source.tags) as string[],
	group: (source: RunRow) => source.groupName,
	stopped: () => false,
	project: (source: RunRow, _args: unknown, context: Context) =>
		findProject(context.db, source.projectName),
	user: (source: RunRow, _args: unknown, context: Context) =>
		source.userId === null ? null : findUserById(context.db, source.userId),
	logLineCount: () => 0,
	historyTail: async (source: RunRow, _args: unknown, context: Context) =>
		JSON.stringify(await readLineTail(context.db, "history", source.id, TAIL_LINES)),
	eventsTail: async (source: RunRow, _args: unknown, context: Context) =>
		JSON.stringify(await readLineTail(context.db, "events", source.id, TAIL_LINES))
};

export const resolvers: Record<
	string,
	Record<string, GraphQLFieldResolver<never, Context, never>>
> = {
	Query: query,
	Mutation: mutation,
	User: user,
	Entity: entity,
	Project: project,
	Run: run
};
