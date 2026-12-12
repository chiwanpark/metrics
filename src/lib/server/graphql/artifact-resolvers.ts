import {
	addAliases,
	type AliasRow,
	type ArtifactFileRow,
	type ArtifactRow,
	type ArtifactTypeRow,
	type CollectionRow,
	commitArtifact,
	countArtifactFiles,
	createArtifact,
	deleteAliases,
	deleteArtifacts,
	deleteCollection,
	findArtifact,
	findArtifactByClientId,
	findArtifactByName,
	findArtifactType,
	findArtifactTypeById,
	findCollection,
	findCollectionById,
	findLatestVersion,
	findMembership,
	findStoredObjects,
	listAliases,
	listArtifactFiles,
	listArtifactTypes,
	listArtifactUsers,
	listCollectionAliases,
	listCollections,
	listCollectionVersions,
	listRunArtifacts,
	type Page,
	type PageResult,
	parseManifest,
	parseStringArray,
	recordPendingFiles,
	repairLatestAlias,
	setArtifactManifest,
	splitArtifactName,
	updateArtifact,
	updateCollection,
	useArtifact
} from "../artifacts";
import { UserError } from "../errors";
import { fromGlobalId, toGlobalId } from "../global-id";
import { findProjectById, findRun, findRunById, type ProjectRow, type RunRow } from "../runs";
import { isObjectKey, manifestKey, objectKeyForDigest } from "../storage";
import { checkEntity, checkJsonObject, type Context, type ResolverMap } from "./context";

interface PageArgs {
	after?: string | null;
	first?: number | null;
}

interface FilesArgs extends PageArgs {
	names?: string[] | null;
}

interface NameArgs {
	name: string;
}

interface AliasInput {
	alias: string;
	artifactCollectionName: string;
	entityName?: string | null;
	projectName?: string | null;
}

interface TagInput {
	tagName: string;
}

interface CreateArtifactInput {
	entityName: string;
	projectName: string;
	artifactTypeName: string;
	artifactCollectionName: string;
	runName?: string | null;
	digest: string;
	description?: string | null;
	aliases?: AliasInput[] | null;
	tags?: TagInput[] | null;
	metadata?: string | null;
	ttlDurationSeconds?: number | null;
	historyStep?: number | null;
	distributedID?: string | null;
	clientID?: string | null;
	sequenceClientID?: string | null;
	clientMutationId?: string | null;
}

interface CreateArtifactManifestInput {
	artifactID: string;
	name: string;
	digest: string;
	entityName: string;
	projectName: string;
	type?: string | null;
	clientMutationId?: string | null;
}

interface UpdateArtifactManifestInput {
	artifactManifestID: string;
	clientMutationId?: string | null;
}

interface UploadPartInput {
	partNumber: number;
	hexMD5: string;
}

interface FileSpecInput {
	artifactID: string;
	name: string;
	md5: string;
	digest?: string | null;
	uploadPartsInput?: UploadPartInput[] | null;
}

interface CreateArtifactFilesInput {
	artifactFiles: FileSpecInput[];
	clientMutationId?: string | null;
}

interface CompleteMultipartInput {
	completedParts: UploadPartInput[];
	artifactID: string;
	storagePath: string;
	uploadID: string;
	clientMutationId?: string | null;
}

interface ArtifactIdInput {
	artifactID: string;
	clientMutationId?: string | null;
}

interface UseArtifactInput extends ArtifactIdInput {
	entityName: string;
	projectName: string;
	runName: string;
	usedAs?: string | null;
	artifactEntityName?: string | null;
}

interface UpdateArtifactInput extends ArtifactIdInput {
	description?: string | null;
	metadata?: string | null;
	aliases?: AliasInput[] | null;
	tagsToAdd?: TagInput[] | null;
	tagsToDelete?: TagInput[] | null;
	ttlDurationSeconds?: number | null;
}

interface AliasesInput extends ArtifactIdInput {
	aliases: AliasInput[];
}

interface DeleteArtifactInput extends ArtifactIdInput {
	deleteAliases?: boolean | null;
}

interface UpdateSequenceInput {
	artifactSequenceID: string;
	name?: string | null;
	description?: string | null;
	clientMutationId?: string | null;
}

interface DeleteSequenceInput {
	artifactSequenceID: string;
	clientMutationId?: string | null;
}

type CollectionSource = CollectionRow & { __typename: "ArtifactSequence"; state?: string };

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 1000;
const MAX_FILE_PAGE_SIZE = 10_000;
const DIGEST_ALGORITHM = "MANIFEST_MD5";
const TTL_INHERIT = -1;
const TTL_DISABLED = -2;
const OBJECT_CONTENT_TYPE = "application/octet-stream";
const MANIFEST_CONTENT_TYPE = "application/json";
const SDK_PART_BYTES = 100 * 1024 * 1024;

const now = (): string => new Date().toISOString();

const toBase64 = (text: string): string =>
	btoa(Array.from(new TextEncoder().encode(text), (b) => String.fromCharCode(b)).join(""));

const opaqueId = (type: string, ...parts: (string | number)[]): string =>
	toBase64([type, ...parts].join(":"));

const encodeCursor = toBase64;

const decodeCursor = (cursor: string, field = "after"): string => {
	try {
		return new TextDecoder("utf-8", { fatal: true }).decode(
			Uint8Array.from(atob(cursor), (ch) => ch.charCodeAt(0))
		);
	} catch {
		throw new UserError(`${field} is not a valid cursor`);
	}
};

const readPage = (args: PageArgs, max = MAX_PAGE_SIZE): Page => {
	let offset = 0;
	if (args.after) {
		const decoded = /^offset:(\d+)$/.exec(decodeCursor(args.after));
		if (!decoded) {
			throw new UserError("after is not a valid cursor");
		}
		offset = Number(decoded[1]);
	}
	const first = args.first ?? DEFAULT_PAGE_SIZE;
	if (first < 0) {
		throw new UserError("first must not be negative");
	}
	return { offset, limit: Math.min(first, max) };
};

const connection = <T, N>(
	result: PageResult<T>,
	page: Page,
	toNode: (item: T) => N,
	extra?: (item: T) => Record<string, unknown>
) => {
	const edges = result.items.map((item, index) => ({
		...extra?.(item),
		node: toNode(item),
		cursor: encodeCursor(`offset:${page.offset + index + 1}`)
	}));
	return {
		totalCount: result.total,
		pageInfo: {
			startCursor: edges.at(0)?.cursor ?? null,
			endCursor: edges.at(-1)?.cursor ?? null,
			hasNextPage: result.hasMore,
			hasPreviousPage: page.offset > 0
		},
		edges
	};
};

const listConnection = <T>(items: T[]) =>
	connection({ items, total: items.length, hasMore: false }, { offset: 0, limit: items.length }, (
		item
	) => item);

const asCollection = (row: CollectionRow): CollectionSource => ({
	...row,
	__typename: "ArtifactSequence"
});

const asRun = (row: RunRow | null) => row && { ...row, __typename: "Run" as const };

const requireArtifact = async (context: Context, id: string): Promise<ArtifactRow> => {
	const artifactId = fromGlobalId("Artifact", id);
	const artifact = artifactId === null ? null : await findArtifact(context.db, artifactId);
	if (!artifact) {
		throw new UserError(`artifact ${id} does not exist`);
	}
	return artifact;
};

const requireCollection = async (context: Context, id: string): Promise<CollectionRow> => {
	const collectionId = fromGlobalId("ArtifactSequence", id);
	const collection = collectionId === null
		? null
		: await findCollectionById(context.db, collectionId);
	if (!collection) {
		throw new UserError(`artifact collection ${id} does not exist`);
	}
	return collection;
};

const refreshArtifact = async (context: Context, id: number): Promise<ArtifactRow> => {
	const artifact = await findArtifact(context.db, id);
	if (!artifact) {
		throw new UserError(`artifact ${toGlobalId("Artifact", id)} was deleted`);
	}
	return artifact;
};

const checkTarget = (
	artifact: ArtifactRow,
	alias: AliasInput,
	context: Context
): string => {
	checkEntity(alias.entityName, context);
	if (
		alias.artifactCollectionName !== artifact.collectionName
		|| (alias.projectName && alias.projectName !== artifact.projectName)
	) {
		throw new UserError(
			`cannot add alias "${alias.alias}" to ${alias.artifactCollectionName}; linking artifacts to other collections is not supported`
		);
	}
	return alias.alias;
};

const fileNode = (context: Context, artifact: ArtifactRow, file: ArtifactFileRow) => {
	const key = file.objectKey;
	return {
		id: opaqueId("File", artifact.id, file.name),
		name: file.name,
		displayName: file.name,
		url: () => key ? context.storage.workerDownloadUrl(key) : file.ref,
		directUrl: () => key ? context.storage.downloadUrl(key) : (file.ref ?? ""),
		sizeBytes: file.size ?? 0,
		storagePath: key ?? file.ref,
		mimetype: null,
		updatedAt: artifact.committedAt ?? artifact.updatedAt,
		digest: file.digest,
		md5: key ? file.digest : null,
		uploadUrl: null,
		uploadHeaders: [],
		uploadMultipartUrls: null,
		artifact: () =>
			file.birthArtifactId === null ? artifact : findArtifact(context.db, file.birthArtifactId)
	};
};

const filesConnection = async (context: Context, artifact: ArtifactRow, args: FilesArgs) => {
	const after = args.after ? decodeCursor(args.after) : null;
	const first = args.first ?? DEFAULT_PAGE_SIZE;
	if (first < 0) {
		throw new UserError("first must not be negative");
	}
	const names = args.names ?? null;
	const { items, hasMore } = await listArtifactFiles(context.db, artifact.id, {
		names,
		after,
		limit: Math.min(first, MAX_FILE_PAGE_SIZE)
	});
	const edges = items.map((file) => ({
		node: fileNode(context, artifact, file),
		cursor: encodeCursor(file.name)
	}));
	return {
		totalCount: () => countArtifactFiles(context.db, artifact.id, names),
		pageInfo: {
			startCursor: edges.at(0)?.cursor ?? null,
			endCursor: edges.at(-1)?.cursor ?? null,
			hasNextPage: hasMore,
			hasPreviousPage: after !== null
		},
		edges
	};
};

const manifestNode = (context: Context, artifact: ArtifactRow, key: string) => ({
	id: toGlobalId("ArtifactManifest", artifact.id),
	type: "FULL",
	createdAt: artifact.createdAt,
	digest: artifact.digest,
	artifact,
	file: {
		id: opaqueId("File", "manifest", artifact.id),
		name: key.slice(key.lastIndexOf("/") + 1),
		displayName: key.slice(key.lastIndexOf("/") + 1),
		url: () => context.storage.workerDownloadUrl(key),
		directUrl: () => context.storage.downloadUrl(key),
		sizeBytes: 0,
		storagePath: key,
		mimetype: "application/json",
		updatedAt: artifact.updatedAt,
		digest: null,
		md5: null,
		uploadUrl: () => context.storage.uploadUrl(key),
		uploadHeaders: [`Content-Type:${MANIFEST_CONTENT_TYPE}`, ...context.storage.uploadHeaders],
		uploadMultipartUrls: null,
		artifact
	}
});

const artifactAliases = async (context: Context, artifact: ArtifactRow): Promise<AliasRow[]> => {
	if (artifact.state !== "COMMITTED" || artifact.versionIndex === null) {
		return [];
	}
	return [
		...(await listAliases(context.db, artifact.id)),
		{
			artifactId: artifact.id,
			collectionId: artifact.collectionId,
			alias: `v${artifact.versionIndex}`
		}
	];
};

const findTypedCollection = async (
	context: Context,
	type: ArtifactTypeRow,
	name: string
): Promise<CollectionSource | null> => {
	const collection = await findCollection(context.db, type.projectName, name);
	return collection && collection.typeId === type.id ? asCollection(collection) : null;
};

const checkUploadSize = (context: Context, spec: FileSpecInput): void => {
	const parts = spec.uploadPartsInput?.length ?? 0;
	const limit = context.storage.maxUploadBytes;
	if (parts > 0 && limit !== null && (parts - 1) * SDK_PART_BYTES >= limit) {
		throw new UserError(
			`${spec.name} is too large; the artifact storage accepts files up to ${limit / 2 ** 20} MiB`
		);
	}
};

const createArtifactFiles = async (context: Context, input: CreateArtifactFilesInput) => {
	context.storage.checkUploads();
	const specs = input.artifactFiles.map((spec) => {
		const objectKey = objectKeyForDigest(spec.md5);
		if (!objectKey) {
			throw new UserError(`the MD5 of ${spec.name} must be a base64 MD5 digest`);
		}
		checkUploadSize(context, spec);
		return { spec, objectKey };
	});
	const artifacts = new Map<string, ArtifactRow>();
	for (const { spec } of specs) {
		if (!artifacts.has(spec.artifactID)) {
			const artifact = await requireArtifact(context, spec.artifactID);
			if (artifact.state !== "PENDING") {
				throw new UserError(`artifact ${spec.artifactID} is already committed`);
			}
			artifacts.set(spec.artifactID, artifact);
		}
	}
	const stored = await findStoredObjects(
		context.db,
		specs.map(({ objectKey }) => objectKey)
	);
	for (const [id, artifact] of artifacts) {
		await recordPendingFiles(
			context.db,
			artifact.id,
			specs
				.filter(({ spec }) => spec.artifactID === id)
				.map(({ spec, objectKey }) => ({
					name: spec.name,
					digest: spec.digest ?? spec.md5,
					objectKey
				}))
		);
	}
	const edges = [];
	for (const { spec, objectKey } of specs) {
		const artifact = artifacts.get(spec.artifactID) as ArtifactRow;
		const birthId = stored.get(objectKey) ?? artifact.id;
		const node = {
			id: opaqueId("File", artifact.id, spec.name),
			name: spec.name,
			displayName: spec.name,
			url: null,
			directUrl: () => context.storage.downloadUrl(objectKey),
			sizeBytes: 0,
			storagePath: objectKey,
			mimetype: null,
			updatedAt: null,
			digest: spec.digest ?? spec.md5,
			md5: spec.md5,
			uploadUrl: null as string | null,
			uploadHeaders: [] as string[],
			uploadMultipartUrls: null as unknown,
			artifact: () => birthId === artifact.id ? artifact : findArtifact(context.db, birthId)
		};
		if (!stored.has(objectKey)) {
			const parts = spec.uploadPartsInput ?? [];
			if (parts.length > 0 && context.storage.multipart) {
				const uploadId = await context.storage.createMultipartUpload(objectKey);
				node.uploadUrl = await context.storage.uploadUrl(objectKey);
				node.uploadHeaders = [`Content-Type:${OBJECT_CONTENT_TYPE}`];
				node.uploadMultipartUrls = {
					uploadID: uploadId,
					uploadUrlParts: await Promise.all(
						parts.map(async (part) => ({
							partNumber: part.partNumber,
							uploadUrl: await context.storage.partUploadUrl(
								objectKey,
								uploadId,
								part.partNumber
							)
						}))
					)
				};
			} else {
				node.uploadUrl = await context.storage.uploadUrl(objectKey);
				node.uploadHeaders = [
					`Content-MD5:${spec.md5}`,
					`Content-Type:${OBJECT_CONTENT_TYPE}`,
					...context.storage.uploadHeaders
				];
			}
		}
		edges.push(node);
	}
	return {
		files: listConnection(edges),
		clientMutationId: input.clientMutationId
	};
};

const query: ResolverMap = {
	artifact: async (_source: unknown, args: { id: string }, context: Context) => {
		const id = fromGlobalId("Artifact", args.id);
		return id === null ? null : findArtifact(context.db, id);
	},
	artifactCollection: async (_source: unknown, args: { id: string }, context: Context) => {
		const id = fromGlobalId("ArtifactSequence", args.id);
		const collection = id === null ? null : await findCollectionById(context.db, id);
		return collection && asCollection(collection);
	},
	clientIDMapping: async (_source: unknown, args: { clientID: string }, context: Context) => {
		const artifact = await findArtifactByClientId(context.db, args.clientID);
		return artifact && { serverID: toGlobalId("Artifact", artifact.id) };
	}
};

const mutation: ResolverMap = {
	createArtifact: async (
		_source: unknown,
		args: { input: CreateArtifactInput },
		context: Context
	) => {
		const { input } = args;
		checkEntity(input.entityName, context);
		context.storage.checkUploads();
		if (input.distributedID) {
			throw new UserError("distributed artifacts are not supported");
		}
		const { artifact } = await createArtifact(
			context.db,
			{
				projectName: input.projectName,
				typeName: input.artifactTypeName,
				collectionName: input.artifactCollectionName,
				digest: input.digest,
				description: input.description ?? null,
				metadata: checkJsonObject(input.metadata, "metadata"),
				aliases: (input.aliases ?? [])
					.filter((alias) => alias.artifactCollectionName === input.artifactCollectionName)
					.map((alias) => alias.alias),
				tags: (input.tags ?? []).map((tag) => tag.tagName),
				ttlDurationSeconds: input.ttlDurationSeconds ?? null,
				historyStep: input.historyStep ?? null,
				clientId: input.clientID ?? null,
				sequenceClientId: input.sequenceClientID ?? null,
				runName: input.runName ?? null
			},
			now()
		);
		return { artifact, clientMutationId: input.clientMutationId };
	},
	createArtifactManifest: async (
		_source: unknown,
		args: { input: CreateArtifactManifestInput },
		context: Context
	) => {
		const { input } = args;
		checkEntity(input.entityName, context);
		if (input.type && input.type !== "FULL") {
			throw new UserError("incremental and distributed artifacts are not supported");
		}
		if (!input.name || /[/\\]/.test(input.name)) {
			throw new UserError(`manifest name "${input.name}" is not valid`);
		}
		const artifact = await requireArtifact(context, input.artifactID);
		if (artifact.state !== "PENDING") {
			throw new UserError(`artifact ${input.artifactID} is already committed`);
		}
		const key = manifestKey(artifact.id, input.name);
		await setArtifactManifest(context.db, artifact.id, key, now());
		return {
			artifactManifest: manifestNode(context, artifact, key),
			clientMutationId: input.clientMutationId
		};
	},
	updateArtifactManifest: async (
		_source: unknown,
		args: { input: UpdateArtifactManifestInput },
		context: Context
	) => {
		const { input } = args;
		const artifactId = fromGlobalId("ArtifactManifest", input.artifactManifestID);
		const artifact = artifactId === null ? null : await findArtifact(context.db, artifactId);
		if (!artifact?.manifestKey) {
			throw new UserError(`artifact manifest ${input.artifactManifestID} does not exist`);
		}
		return {
			artifactManifest: manifestNode(context, artifact, artifact.manifestKey),
			clientMutationId: input.clientMutationId
		};
	},
	createArtifactFiles: (
		_source: unknown,
		args: { input: CreateArtifactFilesInput },
		context: Context
	) => createArtifactFiles(context, args.input),
	completeMultipartUploadArtifact: async (
		_source: unknown,
		args: { input: CompleteMultipartInput },
		context: Context
	) => {
		const { input } = args;
		await requireArtifact(context, input.artifactID);
		if (!isObjectKey(input.storagePath)) {
			throw new UserError(`storage path ${input.storagePath} is not valid`);
		}
		if (!context.storage.multipart) {
			throw new UserError("the artifact storage does not support multipart uploads");
		}
		await context.storage.completeMultipartUpload(
			input.storagePath,
			input.uploadID,
			input.completedParts.map((part) => ({
				partNumber: part.partNumber,
				etag: part.hexMD5.replaceAll('"', "")
			}))
		);
		return { digest: null, clientMutationId: input.clientMutationId };
	},
	commitArtifact: async (
		_source: unknown,
		args: { input: ArtifactIdInput },
		context: Context
	) => {
		const { input } = args;
		const artifact = await requireArtifact(context, input.artifactID);
		if (artifact.state === "COMMITTED") {
			return { artifact, clientMutationId: input.clientMutationId };
		}
		if (!artifact.manifestKey) {
			throw new UserError(`artifact ${input.artifactID} has no manifest`);
		}
		const text = await context.storage.readText(artifact.manifestKey);
		if (text === null) {
			throw new UserError(`the manifest of artifact ${input.artifactID} was not uploaded`);
		}
		await commitArtifact(context.db, artifact.id, parseManifest(text), now());
		return {
			artifact: await refreshArtifact(context, artifact.id),
			clientMutationId: input.clientMutationId
		};
	},
	useArtifact: async (_source: unknown, args: { input: UseArtifactInput }, context: Context) => {
		const { input } = args;
		checkEntity(input.entityName, context);
		checkEntity(input.artifactEntityName, context);
		const artifact = await requireArtifact(context, input.artifactID);
		const run = await findRun(context.db, input.projectName, input.runName);
		if (!run) {
			throw new UserError(`run ${input.projectName}/${input.runName} does not exist`);
		}
		await useArtifact(context.db, run.id, artifact.id, input.usedAs ?? null, now());
		return { artifact, clientMutationId: input.clientMutationId };
	},
	updateArtifact: async (
		_source: unknown,
		args: { input: UpdateArtifactInput },
		context: Context
	) => {
		const { input } = args;
		const artifact = await requireArtifact(context, input.artifactID);
		const ttl = input.ttlDurationSeconds;
		const timestamp = now();
		await updateArtifact(
			context.db,
			artifact,
			{
				description: "description" in input ? (input.description ?? null) : undefined,
				metadata: "metadata" in input
					? checkJsonObject(input.metadata, "metadata")
					: undefined,
				ttlDurationSeconds: ttl === undefined || ttl === null
					? undefined
					: ttl === TTL_INHERIT
					? null
					: ttl,
				tagsToAdd: (input.tagsToAdd ?? []).map((tag) => tag.tagName),
				tagsToDelete: (input.tagsToDelete ?? []).map((tag) => tag.tagName)
			},
			timestamp
		);
		if (input.aliases) {
			const wanted = input.aliases.map((alias) => checkTarget(artifact, alias, context));
			const current = (await listAliases(context.db, artifact.id)).map((row) => row.alias);
			await deleteAliases(
				context.db,
				artifact,
				current.filter((alias) => !wanted.includes(alias)),
				timestamp
			);
			await addAliases(context.db, await refreshArtifact(context, artifact.id), wanted, timestamp);
		}
		const updated = await refreshArtifact(context, artifact.id);
		return {
			artifact: updated,
			artifactMembership: updated.state === "COMMITTED" ? updated : null,
			clientMutationId: input.clientMutationId
		};
	},
	addAliases: async (_source: unknown, args: { input: AliasesInput }, context: Context) => {
		const { input } = args;
		const artifact = await requireArtifact(context, input.artifactID);
		const aliases = input.aliases.map((alias) => checkTarget(artifact, alias, context));
		await addAliases(context.db, artifact, aliases, now());
		return { success: true, clientMutationId: input.clientMutationId };
	},
	deleteAliases: async (_source: unknown, args: { input: AliasesInput }, context: Context) => {
		const { input } = args;
		const artifact = await requireArtifact(context, input.artifactID);
		const aliases = input.aliases.map((alias) => checkTarget(artifact, alias, context));
		await deleteAliases(context.db, artifact, aliases, now());
		return { success: true, clientMutationId: input.clientMutationId };
	},
	deleteArtifact: async (
		_source: unknown,
		args: { input: DeleteArtifactInput },
		context: Context
	) => {
		const { input } = args;
		const artifact = await requireArtifact(context, input.artifactID);
		const aliases = await listAliases(context.db, artifact.id);
		if (aliases.length > 0 && !input.deleteAliases) {
			throw new UserError(
				`artifact ${artifact.collectionName}:v${artifact.versionIndex} has aliases (${
					aliases.map((row) => row.alias).join(", ")
				}); delete them first or set deleteAliases`
			);
		}
		await deleteArtifacts(context.db, context.storage, [artifact.id]);
		await repairLatestAlias(context.db, artifact.collectionId, now());
		return { artifact, clientMutationId: input.clientMutationId };
	},
	updateArtifactSequence: async (
		_source: unknown,
		args: { input: UpdateSequenceInput },
		context: Context
	) => {
		const { input } = args;
		const collection = await requireCollection(context, input.artifactSequenceID);
		await updateCollection(
			context.db,
			collection,
			{
				name: input.name,
				description: "description" in input ? (input.description ?? null) : undefined
			},
			now()
		);
		const updated = await findCollectionById(context.db, collection.id);
		return {
			artifactCollection: updated && asCollection(updated),
			clientMutationId: input.clientMutationId
		};
	},
	deleteArtifactSequence: async (
		_source: unknown,
		args: { input: DeleteSequenceInput },
		context: Context
	) => {
		const { input } = args;
		const collection = await requireCollection(context, input.artifactSequenceID);
		await deleteCollection(context.db, context.storage, collection.id);
		return {
			artifactCollection: { ...asCollection(collection), state: "DELETED" },
			clientMutationId: input.clientMutationId
		};
	}
};

const entity: ResolverMap = {
	xxhashDigestsEnabled: () => false
};

const project: ResolverMap = {
	internalId: (source: ProjectRow) => String(source.id),
	artifact: (source: ProjectRow, args: NameArgs, context: Context) =>
		findArtifactByName(context.db, source.name, args.name),
	artifactType: (source: ProjectRow, args: NameArgs, context: Context) =>
		findArtifactType(context.db, source.name, args.name),
	artifactTypes: async (source: ProjectRow, args: PageArgs, context: Context) => {
		const page = readPage(args);
		return connection(await listArtifactTypes(context.db, source.id, page), page, (row) => row);
	},
	artifactCollection: async (source: ProjectRow, args: NameArgs, context: Context) => {
		const collection = await findCollection(context.db, source.name, args.name);
		return collection && asCollection(collection);
	},
	artifactSequence: async (source: ProjectRow, args: NameArgs, context: Context) => {
		const collection = await findCollection(context.db, source.name, args.name);
		return collection && asCollection(collection);
	},
	artifactCollections: async (source: ProjectRow, args: PageArgs, context: Context) => {
		const page = readPage(args);
		return connection(
			await listCollections(context.db, source.id, null, page),
			page,
			asCollection
		);
	},
	artifactCollectionMembership: async (source: ProjectRow, args: NameArgs, context: Context) => {
		const { collection, alias } = splitArtifactName(args.name);
		const row = await findCollection(context.db, source.name, collection);
		return row ? findMembership(context.db, row.id, alias) : null;
	}
};

const runArtifacts =
	(direction: "output" | "input") => async (source: RunRow, args: PageArgs, context: Context) => {
		const page = readPage(args);
		return connection(
			await listRunArtifacts(context.db, source.id, direction, page),
			page,
			(row) => row
		);
	};

const run: ResolverMap = {
	outputArtifacts: runArtifacts("output"),
	inputArtifacts: runArtifacts("input")
};

const artifactType: ResolverMap = {
	id: (source: ArtifactTypeRow) => toGlobalId("ArtifactType", source.id),
	description: () => null,
	project: (source: ArtifactTypeRow, _args: unknown, context: Context) =>
		findProjectById(context.db, source.projectId),
	artifact: async (source: ArtifactTypeRow, args: NameArgs, context: Context) => {
		const artifact = await findArtifactByName(context.db, source.projectName, args.name);
		return artifact?.typeId === source.id ? artifact : null;
	},
	artifactCollection: (source: ArtifactTypeRow, args: NameArgs, context: Context) =>
		findTypedCollection(context, source, args.name),
	artifactSequence: (source: ArtifactTypeRow, args: NameArgs, context: Context) =>
		findTypedCollection(context, source, args.name),
	artifactCollections: async (source: ArtifactTypeRow, args: PageArgs, context: Context) => {
		const page = readPage(args);
		return connection(
			await listCollections(context.db, source.projectId, source.id, page),
			page,
			asCollection
		);
	},
	artifactSequences: async (source: ArtifactTypeRow, args: PageArgs, context: Context) => {
		const page = readPage(args);
		return connection(
			await listCollections(context.db, source.projectId, source.id, page),
			page,
			asCollection
		);
	}
};

const artifactSequence: ResolverMap = {
	id: (source: CollectionSource) => toGlobalId("ArtifactSequence", source.id),
	state: (source: CollectionSource) => source.state ?? "READY",
	project: (source: CollectionSource, _args: unknown, context: Context) =>
		findProjectById(context.db, source.projectId),
	defaultArtifactType: (source: CollectionSource, _args: unknown, context: Context) =>
		findArtifactTypeById(context.db, source.typeId),
	tags: () => listConnection([]),
	aliases: async (source: CollectionSource, args: PageArgs, context: Context) => {
		const page = readPage(args);
		return connection(
			await listCollectionAliases(context.db, source.id, page),
			page,
			(row) => row
		);
	},
	artifactMembership: (source: CollectionSource, args: { aliasName: string }, context: Context) =>
		findMembership(context.db, source.id, args.aliasName),
	artifacts: async (source: CollectionSource, args: PageArgs, context: Context) => {
		const page = readPage(args);
		return connection(
			await listCollectionVersions(context.db, source.id, page),
			page,
			(row) => row,
			(row) => ({ version: `v${row.versionIndex}` })
		);
	},
	latestArtifact: (source: CollectionSource, _args: unknown, context: Context) =>
		findLatestVersion(context.db, source.id),
	digestAlgorithm: () => DIGEST_ALGORITHM
};

const artifactAlias: ResolverMap = {
	id: (source: AliasRow) => opaqueId("ArtifactAlias", source.collectionId, source.alias),
	artifactCollectionName: async (source: AliasRow, _args: unknown, context: Context) =>
		(await findCollectionById(context.db, source.collectionId))?.name ?? "",
	artifactCollection: async (source: AliasRow, _args: unknown, context: Context) => {
		const collection = await findCollectionById(context.db, source.collectionId);
		return collection && asCollection(collection);
	},
	artifact: (source: AliasRow, _args: unknown, context: Context) =>
		findArtifact(context.db, source.artifactId)
};

const artifactCollection = async (source: ArtifactRow, _args: unknown, context: Context) => {
	const collection = await findCollectionById(context.db, source.collectionId);
	if (!collection) {
		throw new Error(`artifact collection ${source.collectionId} disappeared`);
	}
	return asCollection(collection);
};

const artifactFiles = (source: ArtifactRow, args: FilesArgs, context: Context) =>
	filesConnection(context, source, args);

const membership: ResolverMap = {
	id: (source: ArtifactRow) => toGlobalId("ArtifactCollectionMembership", source.id),
	createdAt: (source: ArtifactRow) => source.committedAt ?? source.createdAt,
	aliases: (source: ArtifactRow, _args: unknown, context: Context) =>
		artifactAliases(context, source),
	aliasesConnection: async (source: ArtifactRow, _args: unknown, context: Context) =>
		listConnection(await artifactAliases(context, source)),
	artifactCollection,
	artifact: (source: ArtifactRow) => source,
	files: artifactFiles
};

const artifact: ResolverMap = {
	id: (source: ArtifactRow) => toGlobalId("Artifact", source.id),
	artifactSequence: artifactCollection,
	artifactType: (source: ArtifactRow, _args: unknown, context: Context) =>
		findArtifactTypeById(context.db, source.typeId),
	labels: () => null,
	ttlDurationSeconds: (source: ArtifactRow) =>
		source.ttlDurationSeconds !== null && source.ttlDurationSeconds > 0
			? source.ttlDurationSeconds
			: TTL_DISABLED,
	ttlIsInherited: (source: ArtifactRow) =>
		source.ttlDurationSeconds === null || source.ttlDurationSeconds === TTL_INHERIT,
	tags: (source: ArtifactRow) =>
		parseStringArray(source.tags).map((name) => ({
			id: opaqueId("Tag", name),
			name,
			tagCategoryName: null,
			attributes: null
		})),
	digestAlgorithm: () => DIGEST_ALGORITHM,
	commitHash: () => null,
	aliases: (source: ArtifactRow, _args: unknown, context: Context) =>
		artifactAliases(context, source),
	currentManifest: (source: ArtifactRow, _args: unknown, context: Context) =>
		source.manifestKey ? manifestNode(context, source, source.manifestKey) : null,
	files: artifactFiles,
	artifactMemberships: (source: ArtifactRow) =>
		listConnection(source.state === "COMMITTED" ? [source] : []),
	usedBy: async (source: ArtifactRow, args: PageArgs, context: Context) => {
		const page = readPage(args);
		return connection(
			await listArtifactUsers(context.db, source.id, page),
			page,
			(row) => row
		);
	},
	createdBy: async (source: ArtifactRow, _args: unknown, context: Context) =>
		source.runId === null ? null : asRun(await findRunById(context.db, source.runId))
};

export const artifactResolvers: Record<string, ResolverMap> = {
	Query: query,
	Mutation: mutation,
	Entity: entity,
	Project: project,
	Run: run,
	ArtifactType: artifactType,
	ArtifactSequence: artifactSequence,
	ArtifactAlias: artifactAlias,
	ArtifactCollectionMembership: membership,
	Artifact: artifact
};
