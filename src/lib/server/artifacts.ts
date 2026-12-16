import { isJsonObject } from "../loose-json";
import { UserError } from "./errors";
import { fromGlobalId } from "./global-id";
import { ensureProject, RUN_SELECT, type RunRow } from "./runs";
import { type ArtifactStorage, objectKeyForDigest } from "./storage";

export type ArtifactState = "PENDING" | "COMMITTED";

export interface ArtifactRow {
	id: number;
	collectionId: number;
	collectionName: string;
	typeId: number;
	typeName: string;
	projectId: number;
	projectName: string;
	versionIndex: number | null;
	state: ArtifactState;
	digest: string;
	description: string | null;
	metadata: string | null;
	tags: string;
	pendingAliases: string;
	ttlDurationSeconds: number | null;
	historyStep: number | null;
	clientId: string | null;
	sequenceClientId: string | null;
	runId: number | null;
	manifestKey: string | null;
	size: number;
	fileCount: number;
	createdAt: string;
	updatedAt: string;
	committedAt: string | null;
}

export interface CollectionRow {
	id: number;
	projectId: number;
	projectName: string;
	typeId: number;
	typeName: string;
	name: string;
	description: string | null;
	createdAt: string;
	updatedAt: string;
}

export interface ArtifactTypeRow {
	id: number;
	projectId: number;
	projectName: string;
	name: string;
	createdAt: string;
}

export interface AliasRow {
	artifactId: number;
	collectionId: number;
	alias: string;
}

export interface ArtifactFileRow {
	artifactId: number;
	name: string;
	digest: string;
	size: number | null;
	ref: string | null;
	objectKey: string | null;
	birthArtifactId: number | null;
}

export interface ManifestFile {
	name: string;
	digest: string;
	size: number | null;
	ref: string | null;
	objectKey: string | null;
	birthArtifactId: number | null;
}

export interface PendingFile {
	name: string;
	digest: string;
	objectKey: string;
}

export interface Page {
	offset: number;
	limit: number;
}

export interface PageResult<T> {
	items: T[];
	total: number;
	hasMore: boolean;
}

export interface NewArtifact {
	projectName: string;
	typeName: string;
	collectionName: string;
	digest: string;
	description: string | null;
	metadata: string | null;
	aliases: string[];
	tags: string[];
	ttlDurationSeconds: number | null;
	historyStep: number | null;
	clientId: string | null;
	sequenceClientId: string | null;
	runName: string | null;
}

export interface ArtifactUpdate {
	description?: string | null;
	metadata?: string | null;
	ttlDurationSeconds?: number | null;
	tagsToAdd: string[];
	tagsToDelete: string[];
}

const ARTIFACT_SELECT = `SELECT a.id, a.collection_id AS collectionId, c.name AS collectionName,
	c.type_id AS typeId, t.name AS typeName, c.project_id AS projectId, p.name AS projectName,
	a.version_index AS versionIndex, a.state, a.digest, a.description, a.metadata, a.tags,
	a.pending_aliases AS pendingAliases, a.ttl_duration_seconds AS ttlDurationSeconds,
	a.history_step AS historyStep, a.client_id AS clientId,
	a.sequence_client_id AS sequenceClientId, a.run_id AS runId, a.manifest_key AS manifestKey,
	a.size, a.file_count AS fileCount, a.created_at AS createdAt, a.updated_at AS updatedAt,
	a.committed_at AS committedAt
FROM artifacts a
JOIN artifact_collections c ON c.id = a.collection_id
JOIN artifact_types t ON t.id = c.type_id
JOIN projects p ON p.id = c.project_id`;

const COLLECTION_SELECT = `SELECT c.id, c.project_id AS projectId, p.name AS projectName,
	c.type_id AS typeId, t.name AS typeName, c.name, c.description, c.created_at AS createdAt,
	c.updated_at AS updatedAt
FROM artifact_collections c
JOIN artifact_types t ON t.id = c.type_id
JOIN projects p ON p.id = c.project_id`;

const TYPE_SELECT = `SELECT t.id, t.project_id AS projectId, p.name AS projectName, t.name,
	t.created_at AS createdAt
FROM artifact_types t JOIN projects p ON p.id = t.project_id`;

const FILE_SELECT = `SELECT artifact_id AS artifactId, name, digest, size, ref,
	object_key AS objectKey, birth_artifact_id AS birthArtifactId FROM artifact_files`;

const VERSION_ALIAS = /^v(\d+)$/;
const MAX_NAME_LENGTH = 128;
const LATEST_ALIAS = "latest";
const MAX_JSON_PARAM_BYTES = 1_900_000;
const FILE_DELETE_CHUNK = 50_000;
const ARTIFACT_DELETE_GROUP = 100;

const encoder = new TextEncoder();

export const parseStringArray = (text: string): string[] => {
	try {
		const parsed: unknown = JSON.parse(text);
		return Array.isArray(parsed) ? parsed.filter((item) => typeof item === "string") : [];
	} catch {
		return [];
	}
};

const checkName = (value: string, field: string): string => {
	if (!value || value.length > MAX_NAME_LENGTH || /[/:]/.test(value)) {
		throw new UserError(
			`${field} "${value}" is not valid; use at most ${MAX_NAME_LENGTH} characters without "/" or ":"`
		);
	}
	return value;
};

export const checkAlias = (alias: string): string => {
	checkName(alias, "alias");
	if (VERSION_ALIAS.test(alias)) {
		throw new UserError(`alias "${alias}" is reserved for versions`);
	}
	return alias;
};

const unique = (values: string[]): string[] => [...new Set(values)];

const jsonChunks = (items: string[]): string[] => {
	const chunks: string[] = [];
	let batch: string[] = [];
	let size = 2;
	for (const item of items) {
		const itemSize = encoder.encode(item).length + 1;
		if (batch.length > 0 && size + itemSize > MAX_JSON_PARAM_BYTES) {
			chunks.push(`[${batch.join(",")}]`);
			batch = [];
			size = 2;
		}
		batch.push(item);
		size += itemSize;
	}
	if (batch.length > 0) {
		chunks.push(`[${batch.join(",")}]`);
	}
	return chunks;
};

const paged = async <T>(
	db: D1Database,
	countSql: string,
	selectSql: string,
	params: unknown[],
	page: Page
): Promise<PageResult<T>> => {
	const [counted, { results }] = await Promise.all([
		db.prepare(countSql).bind(...params).first<{ total: number }>(),
		db
			.prepare(`${selectSql} LIMIT ? OFFSET ?`)
			.bind(...params, page.limit + 1, page.offset)
			.all<T>()
	]);
	return {
		items: results.slice(0, page.limit),
		total: counted?.total ?? 0,
		hasMore: results.length > page.limit
	};
};

export const findArtifact = (db: D1Database, id: number): Promise<ArtifactRow | null> =>
	db.prepare(`${ARTIFACT_SELECT} WHERE a.id = ?`).bind(id).first<ArtifactRow>();

export const findArtifactByClientId = (
	db: D1Database,
	clientId: string
): Promise<ArtifactRow | null> =>
	db
		.prepare(`${ARTIFACT_SELECT} WHERE a.client_id = ? ORDER BY a.id DESC LIMIT 1`)
		.bind(clientId)
		.first<ArtifactRow>();

export const findCollection = (
	db: D1Database,
	projectName: string,
	name: string
): Promise<CollectionRow | null> =>
	db
		.prepare(`${COLLECTION_SELECT} WHERE p.name = ? AND c.name = ?`)
		.bind(projectName, name)
		.first<CollectionRow>();

export const findCollectionById = (db: D1Database, id: number): Promise<CollectionRow | null> =>
	db.prepare(`${COLLECTION_SELECT} WHERE c.id = ?`).bind(id).first<CollectionRow>();

export const findArtifactType = (
	db: D1Database,
	projectName: string,
	name: string
): Promise<ArtifactTypeRow | null> =>
	db
		.prepare(`${TYPE_SELECT} WHERE p.name = ? AND t.name = ?`)
		.bind(projectName, name)
		.first<ArtifactTypeRow>();

export const findArtifactTypeById = (
	db: D1Database,
	id: number
): Promise<ArtifactTypeRow | null> =>
	db.prepare(`${TYPE_SELECT} WHERE t.id = ?`).bind(id).first<ArtifactTypeRow>();

export const listArtifactTypes = (
	db: D1Database,
	projectId: number,
	page: Page
): Promise<PageResult<ArtifactTypeRow>> =>
	paged(
		db,
		"SELECT COUNT(*) AS total FROM artifact_types WHERE project_id = ?",
		`${TYPE_SELECT} WHERE t.project_id = ? ORDER BY t.name`,
		[projectId],
		page
	);

export const listCollections = (
	db: D1Database,
	projectId: number,
	typeId: number | null,
	page: Page
): Promise<PageResult<CollectionRow>> =>
	paged(
		db,
		"SELECT COUNT(*) AS total FROM artifact_collections WHERE project_id = ?1 AND (?2 IS NULL OR type_id = ?2)",
		`${COLLECTION_SELECT} WHERE c.project_id = ?1 AND (?2 IS NULL OR c.type_id = ?2)
		ORDER BY c.updated_at DESC, c.id DESC`,
		[projectId, typeId],
		page
	);

export const listCollectionVersions = (
	db: D1Database,
	collectionId: number,
	page: Page
): Promise<PageResult<ArtifactRow>> =>
	paged(
		db,
		"SELECT COUNT(*) AS total FROM artifacts WHERE collection_id = ? AND state = 'COMMITTED'",
		`${ARTIFACT_SELECT} WHERE a.collection_id = ? AND a.state = 'COMMITTED'
		ORDER BY a.version_index DESC`,
		[collectionId],
		page
	);

export const findLatestVersion = (
	db: D1Database,
	collectionId: number
): Promise<ArtifactRow | null> =>
	db
		.prepare(
			`${ARTIFACT_SELECT} WHERE a.collection_id = ? AND a.state = 'COMMITTED'
			ORDER BY a.version_index DESC LIMIT 1`
		)
		.bind(collectionId)
		.first<ArtifactRow>();

export const findMembership = (
	db: D1Database,
	collectionId: number,
	alias: string
): Promise<ArtifactRow | null> => {
	const version = VERSION_ALIAS.exec(alias);
	if (version) {
		return db
			.prepare(
				`${ARTIFACT_SELECT} WHERE a.collection_id = ? AND a.version_index = ?
				AND a.state = 'COMMITTED'`
			)
			.bind(collectionId, Number(version[1]))
			.first<ArtifactRow>();
	}
	return db
		.prepare(
			`${ARTIFACT_SELECT} JOIN artifact_aliases l ON l.artifact_id = a.id
			WHERE l.collection_id = ? AND l.alias = ? AND a.state = 'COMMITTED'`
		)
		.bind(collectionId, alias)
		.first<ArtifactRow>();
};

export const splitArtifactName = (name: string): { collection: string; alias: string } => {
	const separator = name.lastIndexOf(":");
	return separator === -1
		? { collection: name, alias: LATEST_ALIAS }
		: { collection: name.slice(0, separator), alias: name.slice(separator + 1) };
};

export const findArtifactByName = async (
	db: D1Database,
	projectName: string,
	name: string
): Promise<ArtifactRow | null> => {
	const { collection, alias } = splitArtifactName(name);
	const row = await findCollection(db, projectName, collection);
	return row ? findMembership(db, row.id, alias) : null;
};

export const listAliases = async (db: D1Database, artifactId: number): Promise<AliasRow[]> => {
	const { results } = await db
		.prepare(
			`SELECT artifact_id AS artifactId, collection_id AS collectionId, alias
			FROM artifact_aliases WHERE artifact_id = ? ORDER BY alias`
		)
		.bind(artifactId)
		.all<AliasRow>();
	return results;
};

export const listCollectionAliases = (
	db: D1Database,
	collectionId: number,
	page: Page
): Promise<PageResult<AliasRow>> =>
	paged(
		db,
		"SELECT COUNT(*) AS total FROM artifact_aliases WHERE collection_id = ?",
		`SELECT artifact_id AS artifactId, collection_id AS collectionId, alias
		FROM artifact_aliases WHERE collection_id = ? ORDER BY alias`,
		[collectionId],
		page
	);

export const listRunArtifacts = (
	db: D1Database,
	runId: number,
	direction: "output" | "input",
	page: Page
): Promise<PageResult<ArtifactRow>> =>
	direction === "output"
		? paged(
			db,
			"SELECT COUNT(*) AS total FROM artifacts WHERE run_id = ? AND state = 'COMMITTED'",
			`${ARTIFACT_SELECT} WHERE a.run_id = ? AND a.state = 'COMMITTED' ORDER BY a.id`,
			[runId],
			page
		)
		: paged(
			db,
			`SELECT COUNT(*) AS total FROM artifact_usages u
			JOIN artifacts a ON a.id = u.artifact_id
			WHERE u.run_id = ? AND a.state = 'COMMITTED'`,
			`${ARTIFACT_SELECT} JOIN artifact_usages u ON u.artifact_id = a.id
			WHERE u.run_id = ? AND a.state = 'COMMITTED' ORDER BY u.created_at, a.id`,
			[runId],
			page
		);

export const listArtifactUsers = (
	db: D1Database,
	artifactId: number,
	page: Page
): Promise<PageResult<RunRow>> =>
	paged(
		db,
		"SELECT COUNT(*) AS total FROM artifact_usages WHERE artifact_id = ?",
		`${RUN_SELECT} JOIN artifact_usages u ON u.run_id = r.id
		WHERE u.artifact_id = ? ORDER BY u.created_at, r.id`,
		[artifactId],
		page
	);

export const countArtifactFiles = async (
	db: D1Database,
	artifact: Pick<ArtifactRow, "id" | "state" | "fileCount">,
	names: string[] | null
): Promise<number> => {
	if (names === null && artifact.state === "COMMITTED") {
		return artifact.fileCount;
	}
	const statement = names === null
		? db
			.prepare("SELECT COUNT(*) AS total FROM artifact_files WHERE artifact_id = ?")
			.bind(artifact.id)
		: db
			.prepare(
				`SELECT COUNT(*) AS total FROM artifact_files
				WHERE artifact_id = ? AND name IN (SELECT value FROM json_each(?))`
			)
			.bind(artifact.id, JSON.stringify(names));
	const row = await statement.first<{ total: number }>();
	return row?.total ?? 0;
};

export const listArtifactFiles = async (
	db: D1Database,
	artifactId: number,
	query: { names: string[] | null; after: string | null; limit: number }
): Promise<{ items: ArtifactFileRow[]; hasMore: boolean }> => {
	const conditions = ["artifact_id = ?"];
	const params: (number | string)[] = [artifactId];
	if (query.names !== null) {
		conditions.push("name IN (SELECT value FROM json_each(?))");
		params.push(JSON.stringify(query.names));
	}
	if (query.after !== null) {
		conditions.push("name > ?");
		params.push(query.after);
	}
	const { results } = await db
		.prepare(`${FILE_SELECT} WHERE ${conditions.join(" AND ")} ORDER BY name LIMIT ?`)
		.bind(...params, query.limit + 1)
		.all<ArtifactFileRow>();
	return { items: results.slice(0, query.limit), hasMore: results.length > query.limit };
};

export const findArtifactFile = (
	db: D1Database,
	artifactId: number,
	name: string
): Promise<ArtifactFileRow | null> =>
	db
		.prepare(`${FILE_SELECT} WHERE artifact_id = ? AND name = ?`)
		.bind(artifactId, name)
		.first<ArtifactFileRow>();

export const hasObjectKey = async (db: D1Database, objectKey: string): Promise<boolean> => {
	const row = await db
		.prepare("SELECT 1 AS found FROM artifact_files WHERE object_key = ? LIMIT 1")
		.bind(objectKey)
		.first<{ found: number }>();
	return row !== null;
};

const ensureArtifactType = async (
	db: D1Database,
	projectId: number,
	name: string,
	now: string
): Promise<number> => {
	const row = await db
		.prepare(
			`INSERT INTO artifact_types (project_id, name, created_at) VALUES (?, ?, ?)
			ON CONFLICT (project_id, name) DO UPDATE SET name = excluded.name
			RETURNING id`
		)
		.bind(projectId, name, now)
		.first<{ id: number }>();
	if (!row) {
		throw new Error(`failed to create artifact type ${name}`);
	}
	return row.id;
};

const ensureCollection = async (
	db: D1Database,
	projectId: number,
	typeId: number,
	typeName: string,
	name: string,
	now: string
): Promise<number> => {
	const row = await db
		.prepare(
			`INSERT INTO artifact_collections (project_id, type_id, name, created_at, updated_at)
			VALUES (?, ?, ?, ?, ?)
			ON CONFLICT (project_id, name) DO UPDATE SET name = excluded.name
			RETURNING id, type_id AS typeId`
		)
		.bind(projectId, typeId, name, now, now)
		.first<{ id: number; typeId: number }>();
	if (!row) {
		throw new Error(`failed to create artifact collection ${name}`);
	}
	if (row.typeId !== typeId) {
		const existing = await findArtifactTypeById(db, row.typeId);
		throw new UserError(
			`artifact ${name} already exists with type "${existing?.name}"; cannot create another with type "${typeName}"`
		);
	}
	return row.id;
};

const aliasUpsertSql = `INSERT INTO artifact_aliases (collection_id, alias, artifact_id, created_at)
	SELECT a.collection_id, j.value, a.id, ?3 FROM artifacts a, json_each(?2) j WHERE a.id = ?1
	ON CONFLICT (collection_id, alias)
	DO UPDATE SET artifact_id = excluded.artifact_id, created_at = excluded.created_at`;

export const createArtifact = async (
	db: D1Database,
	input: NewArtifact,
	now: string
): Promise<{ artifact: ArtifactRow; latestArtifactId: number | null }> => {
	checkName(input.collectionName, "artifact name");
	checkName(input.typeName, "artifact type");
	const aliases = unique([...input.aliases.map(checkAlias), LATEST_ALIAS]);
	const project = await ensureProject(db, input.projectName, now);
	const typeId = await ensureArtifactType(db, project.id, input.typeName, now);
	const collectionId = await ensureCollection(
		db,
		project.id,
		typeId,
		input.typeName,
		input.collectionName,
		now
	);
	const run = input.runName === null
		? null
		: await db
			.prepare("SELECT id FROM runs WHERE project_id = ? AND name = ?")
			.bind(project.id, input.runName)
			.first<{ id: number }>();
	const latest = await findLatestVersion(db, collectionId);
	const existing = await db
		.prepare(
			`SELECT id, state FROM artifacts WHERE collection_id = ? AND digest = ?
			ORDER BY state = 'COMMITTED' DESC, id DESC LIMIT 1`
		)
		.bind(collectionId, input.digest)
		.first<{ id: number; state: ArtifactState }>();
	let artifactId: number;
	if (existing?.state === "COMMITTED") {
		artifactId = existing.id;
		await db.batch([
			db.prepare(aliasUpsertSql).bind(artifactId, JSON.stringify(aliases), now),
			db.prepare("UPDATE artifact_collections SET updated_at = ? WHERE id = ?").bind(
				now,
				collectionId
			)
		]);
	} else if (existing) {
		artifactId = existing.id;
		await db
			.prepare(
				`UPDATE artifacts SET description = ?2, metadata = ?3, tags = ?4,
					pending_aliases = ?5, ttl_duration_seconds = ?6, history_step = ?7,
					client_id = ?8, sequence_client_id = ?9, run_id = ?10, updated_at = ?11
				WHERE id = ?1`
			)
			.bind(
				artifactId,
				input.description,
				input.metadata,
				JSON.stringify(unique(input.tags)),
				JSON.stringify(aliases),
				input.ttlDurationSeconds,
				input.historyStep,
				input.clientId,
				input.sequenceClientId,
				run?.id ?? null,
				now
			)
			.run();
	} else {
		const row = await db
			.prepare(
				`INSERT INTO artifacts (
					collection_id, state, digest, description, metadata, tags, pending_aliases,
					ttl_duration_seconds, history_step, client_id, sequence_client_id, run_id,
					created_at, updated_at
				) VALUES (?1, 'PENDING', ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?12)
				RETURNING id`
			)
			.bind(
				collectionId,
				input.digest,
				input.description,
				input.metadata,
				JSON.stringify(unique(input.tags)),
				JSON.stringify(aliases),
				input.ttlDurationSeconds,
				input.historyStep,
				input.clientId,
				input.sequenceClientId,
				run?.id ?? null,
				now
			)
			.first<{ id: number }>();
		if (!row) {
			throw new Error(`failed to create artifact ${input.collectionName}`);
		}
		artifactId = row.id;
	}
	const artifact = await findArtifact(db, artifactId);
	if (!artifact) {
		throw new Error(`artifact ${artifactId} disappeared`);
	}
	const latestArtifactId = latest && latest.id !== artifactId ? latest.id : null;
	return { artifact, latestArtifactId };
};

export const setArtifactManifest = async (
	db: D1Database,
	artifactId: number,
	key: string,
	now: string
): Promise<void> => {
	await db
		.prepare("UPDATE artifacts SET manifest_key = ?, updated_at = ? WHERE id = ?")
		.bind(key, now, artifactId)
		.run();
};

const fileInsertStatements = (
	db: D1Database,
	artifactId: number,
	files: ManifestFile[]
): D1PreparedStatement[] =>
	jsonChunks(
		files.map((file) =>
			JSON.stringify([
				file.name,
				file.digest,
				file.size,
				file.ref,
				file.objectKey,
				file.birthArtifactId
			])
		)
	).map((chunk) =>
		db
			.prepare(
				`INSERT INTO artifact_files
					(artifact_id, name, digest, size, ref, object_key, birth_artifact_id)
				SELECT ?1, json_extract(j.value, '$[0]'), json_extract(j.value, '$[1]'),
					json_extract(j.value, '$[2]'), json_extract(j.value, '$[3]'),
					json_extract(j.value, '$[4]'), json_extract(j.value, '$[5]')
				FROM json_each(?2) AS j WHERE true
				ON CONFLICT (artifact_id, name) DO UPDATE SET digest = excluded.digest,
					size = excluded.size, ref = excluded.ref, object_key = excluded.object_key,
					birth_artifact_id = excluded.birth_artifact_id`
			)
			.bind(artifactId, chunk)
	);

export const recordPendingFiles = async (
	db: D1Database,
	artifactId: number,
	files: PendingFile[]
): Promise<void> => {
	const statements = fileInsertStatements(
		db,
		artifactId,
		files.map((file) => ({
			name: file.name,
			digest: file.digest,
			size: null,
			ref: null,
			objectKey: file.objectKey,
			birthArtifactId: artifactId
		}))
	);
	if (statements.length > 0) {
		await db.batch(statements);
	}
};

export const findStoredObjects = async (
	db: D1Database,
	objectKeys: string[]
): Promise<Map<string, number>> => {
	const stored = new Map<string, number>();
	if (objectKeys.length === 0) {
		return stored;
	}
	const { results } = await db
		.prepare(
			`SELECT f.object_key AS objectKey,
				MIN(COALESCE(f.birth_artifact_id, f.artifact_id)) AS birthArtifactId
			FROM artifact_files f JOIN artifacts a ON a.id = f.artifact_id
			WHERE a.state = 'COMMITTED'
				AND f.object_key IN (SELECT value FROM json_each(?))
			GROUP BY f.object_key`
		)
		.bind(JSON.stringify(objectKeys))
		.all<{ objectKey: string; birthArtifactId: number }>();
	for (const row of results) {
		stored.set(row.objectKey, row.birthArtifactId);
	}
	return stored;
};

const optionalString = (value: unknown): string | null =>
	typeof value === "string" && value !== "" ? value : null;

export const parseManifest = (text: string): ManifestFile[] => {
	let manifest: unknown;
	try {
		manifest = JSON.parse(text);
	} catch {
		throw new UserError("the artifact manifest is not valid JSON");
	}
	if (!isJsonObject(manifest) || !isJsonObject(manifest.contents)) {
		throw new UserError("the artifact manifest has no contents");
	}
	if (manifest.version !== 1) {
		throw new UserError(`artifact manifest version ${String(manifest.version)} is not supported`);
	}
	return Object.entries(manifest.contents).map(([name, entry]) => {
		if (!isJsonObject(entry) || typeof entry.digest !== "string") {
			throw new UserError(`the manifest entry ${name} has no digest`);
		}
		const ref = optionalString(entry.ref);
		const objectKey = ref === null ? objectKeyForDigest(entry.digest) : null;
		if (ref === null && objectKey === null) {
			throw new UserError(`the manifest entry ${name} does not have an MD5 digest`);
		}
		const birth = optionalString(entry.birthArtifactID);
		return {
			name,
			digest: entry.digest,
			size: Number.isSafeInteger(entry.size) ? (entry.size as number) : null,
			ref,
			objectKey,
			birthArtifactId: birth === null ? null : fromGlobalId("Artifact", birth)
		};
	});
};

export const commitArtifact = async (
	db: D1Database,
	artifactId: number,
	files: ManifestFile[],
	now: string
): Promise<void> => {
	const size = files.reduce((total, file) => total + (file.size ?? 0), 0);
	await db.batch([
		db.prepare("DELETE FROM artifact_files WHERE artifact_id = ?").bind(artifactId),
		...fileInsertStatements(db, artifactId, files),
		db
			.prepare(
				`UPDATE artifacts SET state = 'COMMITTED',
					version_index = (
						SELECT COALESCE(MAX(version_index), -1) + 1 FROM artifacts
						WHERE collection_id = (SELECT collection_id FROM artifacts WHERE id = ?1)
					),
					size = ?2, file_count = ?3, committed_at = ?4, updated_at = ?4
				WHERE id = ?1 AND state = 'PENDING'`
			)
			.bind(artifactId, size, files.length, now),
		db
			.prepare(
				`INSERT INTO artifact_aliases (collection_id, alias, artifact_id, created_at)
				SELECT a.collection_id, j.value, a.id, ?2
				FROM artifacts a, json_each(a.pending_aliases) j WHERE a.id = ?1
				ON CONFLICT (collection_id, alias)
				DO UPDATE SET artifact_id = excluded.artifact_id, created_at = excluded.created_at`
			)
			.bind(artifactId, now),
		db.prepare("UPDATE artifacts SET pending_aliases = '[]' WHERE id = ?").bind(artifactId),
		db
			.prepare(
				`UPDATE artifact_collections SET updated_at = ?2
				WHERE id = (SELECT collection_id FROM artifacts WHERE id = ?1)`
			)
			.bind(artifactId, now)
	]);
};

export const useArtifact = async (
	db: D1Database,
	runId: number,
	artifactId: number,
	usedAs: string | null,
	now: string
): Promise<void> => {
	await db
		.prepare(
			`INSERT INTO artifact_usages (run_id, artifact_id, used_as, created_at)
			VALUES (?, ?, ?, ?) ON CONFLICT (run_id, artifact_id) DO NOTHING`
		)
		.bind(runId, artifactId, usedAs, now)
		.run();
};

export const addAliases = async (
	db: D1Database,
	artifact: ArtifactRow,
	aliases: string[],
	now: string
): Promise<void> => {
	const checked = unique(aliases.map(checkAlias));
	if (artifact.state !== "COMMITTED") {
		await db
			.prepare("UPDATE artifacts SET pending_aliases = ?, updated_at = ? WHERE id = ?")
			.bind(
				JSON.stringify(unique([...parseStringArray(artifact.pendingAliases), ...checked])),
				now,
				artifact.id
			)
			.run();
		return;
	}
	await db.prepare(aliasUpsertSql).bind(artifact.id, JSON.stringify(checked), now).run();
};

export const deleteAliases = async (
	db: D1Database,
	artifact: ArtifactRow,
	aliases: string[],
	now: string
): Promise<void> => {
	await db.batch([
		db
			.prepare(
				`DELETE FROM artifact_aliases WHERE artifact_id = ?
				AND alias IN (SELECT value FROM json_each(?))`
			)
			.bind(artifact.id, JSON.stringify(aliases)),
		db
			.prepare("UPDATE artifacts SET pending_aliases = ?, updated_at = ? WHERE id = ?")
			.bind(
				JSON.stringify(
					parseStringArray(artifact.pendingAliases).filter((alias) => !aliases.includes(alias))
				),
				now,
				artifact.id
			)
	]);
};

export const updateArtifact = async (
	db: D1Database,
	artifact: ArtifactRow,
	update: ArtifactUpdate,
	now: string
): Promise<void> => {
	const tags = unique([...parseStringArray(artifact.tags), ...update.tagsToAdd]).filter((tag) =>
		!update.tagsToDelete.includes(tag)
	);
	await db
		.prepare(
			`UPDATE artifacts SET description = ?2, metadata = ?3, ttl_duration_seconds = ?4,
				tags = ?5, updated_at = ?6
			WHERE id = ?1`
		)
		.bind(
			artifact.id,
			update.description === undefined ? artifact.description : update.description,
			update.metadata === undefined ? artifact.metadata : update.metadata,
			update.ttlDurationSeconds === undefined
				? artifact.ttlDurationSeconds
				: update.ttlDurationSeconds,
			JSON.stringify(tags),
			now
		)
		.run();
};

export const updateCollection = async (
	db: D1Database,
	collection: CollectionRow,
	update: { name?: string | null; description?: string | null },
	now: string
): Promise<void> => {
	const name = update.name ? checkName(update.name, "artifact name") : collection.name;
	if (name !== collection.name) {
		const existing = await findCollection(db, collection.projectName, name);
		if (existing) {
			throw new UserError(`artifact ${name} already exists in ${collection.projectName}`);
		}
	}
	await db
		.prepare(
			"UPDATE artifact_collections SET name = ?, description = ?, updated_at = ? WHERE id = ?"
		)
		.bind(
			name,
			update.description === undefined ? collection.description : update.description,
			now,
			collection.id
		)
		.run();
};

const deleteArtifactGroup = async (
	db: D1Database,
	storage: ArtifactStorage,
	artifactIds: number[]
): Promise<void> => {
	const ids = JSON.stringify(artifactIds);
	const [manifests, objects] = await db.batch<{ key: string }>([
		db
			.prepare(
				`SELECT manifest_key AS key FROM artifacts
				WHERE id IN (SELECT value FROM json_each(?1)) AND manifest_key IS NOT NULL`
			)
			.bind(ids),
		db
			.prepare(
				`SELECT DISTINCT f.object_key AS key FROM artifact_files f
				WHERE f.artifact_id IN (SELECT value FROM json_each(?1)) AND f.object_key IS NOT NULL
					AND NOT EXISTS (
						SELECT 1 FROM artifact_files g
						WHERE g.object_key = f.object_key
							AND g.artifact_id NOT IN (SELECT value FROM json_each(?1))
					)`
			)
			.bind(ids)
	]);
	for (;;) {
		const result = await db
			.prepare(
				`DELETE FROM artifact_files WHERE (artifact_id, name) IN (
					SELECT artifact_id, name FROM artifact_files
					WHERE artifact_id IN (SELECT value FROM json_each(?1)) LIMIT ?2
				)`
			)
			.bind(ids, FILE_DELETE_CHUNK)
			.run();
		if (result.meta.changes < FILE_DELETE_CHUNK) {
			break;
		}
	}
	await db
		.prepare("DELETE FROM artifacts WHERE id IN (SELECT value FROM json_each(?))")
		.bind(ids)
		.run();
	await storage.deleteKeys([...objects.results, ...manifests.results].map((row) => row.key));
};

export const deleteArtifacts = async (
	db: D1Database,
	storage: ArtifactStorage,
	artifactIds: number[]
): Promise<void> => {
	for (let start = 0; start < artifactIds.length; start += ARTIFACT_DELETE_GROUP) {
		await deleteArtifactGroup(db, storage, artifactIds.slice(start, start + ARTIFACT_DELETE_GROUP));
	}
};

const repairLatestAliasStatement = (
	db: D1Database,
	collectionId: number,
	now: string
): D1PreparedStatement =>
	db
		.prepare(
			`INSERT INTO artifact_aliases (collection_id, alias, artifact_id, created_at)
			SELECT collection_id, ?2, id, ?3 FROM artifacts
			WHERE collection_id = ?1 AND state = 'COMMITTED'
			ORDER BY version_index DESC LIMIT 1
			ON CONFLICT (collection_id, alias) DO NOTHING`
		)
		.bind(collectionId, LATEST_ALIAS, now);

export const repairLatestAlias = async (
	db: D1Database,
	collectionId: number,
	now: string
): Promise<void> => {
	await repairLatestAliasStatement(db, collectionId, now).run();
};

const selectIds = async (db: D1Database, sql: string, param: number): Promise<number[]> => {
	const { results } = await db.prepare(sql).bind(param).all<{ id: number }>();
	return results.map((row) => row.id);
};

export const deleteArtifactVersions = async (
	db: D1Database,
	storage: ArtifactStorage,
	collectionId: number,
	versionIndexes: number[],
	now: string
): Promise<number> => {
	const { results } = await db
		.prepare(
			`SELECT id FROM artifacts
			WHERE collection_id = ? AND version_index IN (SELECT value FROM json_each(?))`
		)
		.bind(collectionId, JSON.stringify(versionIndexes))
		.all<{ id: number }>();
	await deleteArtifacts(db, storage, results.map((row) => row.id));
	if (results.length > 0) {
		await repairLatestAlias(db, collectionId, now);
	}
	return results.length;
};

export const deleteRunArtifactVersions = async (
	db: D1Database,
	storage: ArtifactStorage,
	runId: number,
	artifactIds: number[],
	now: string
): Promise<number> => {
	const { results } = await db
		.prepare(
			`SELECT id, collection_id AS collectionId FROM artifacts
			WHERE run_id = ? AND id IN (SELECT value FROM json_each(?))`
		)
		.bind(runId, JSON.stringify(artifactIds))
		.all<{ id: number; collectionId: number }>();
	await deleteArtifacts(db, storage, results.map((row) => row.id));
	const collections = [...new Set(results.map((row) => row.collectionId))];
	if (collections.length > 0) {
		await db.batch(collections.map((id) => repairLatestAliasStatement(db, id, now)));
	}
	return results.length;
};

export const deleteRunArtifacts = async (
	db: D1Database,
	storage: ArtifactStorage,
	runId: number
): Promise<void> =>
	deleteArtifacts(
		db,
		storage,
		await selectIds(db, "SELECT id FROM artifacts WHERE run_id = ?", runId)
	);

export const deleteProjectArtifacts = async (
	db: D1Database,
	storage: ArtifactStorage,
	projectId: number
): Promise<void> =>
	deleteArtifacts(
		db,
		storage,
		await selectIds(
			db,
			`SELECT a.id FROM artifacts a JOIN artifact_collections c ON c.id = a.collection_id
			WHERE c.project_id = ?`,
			projectId
		)
	);

export const deleteCollection = async (
	db: D1Database,
	storage: ArtifactStorage,
	collectionId: number
): Promise<void> => {
	await deleteArtifacts(
		db,
		storage,
		await selectIds(db, "SELECT id FROM artifacts WHERE collection_id = ?", collectionId)
	);
	await db.prepare("DELETE FROM artifact_collections WHERE id = ?").bind(collectionId).run();
};
