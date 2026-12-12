import { pageCount, type PageQuery } from "../paging";
import type {
	ArtifactCollectionItem,
	ArtifactDetails,
	ArtifactFileItem,
	ArtifactRunItem,
	ArtifactVersionItem,
	Paged
} from "../types";
import { type ArtifactRow, findCollection, findMembership, parseStringArray } from "./artifacts";
import { findProject } from "./runs";
import { parseObject, toEntries } from "./viewer";

interface VersionRow extends Omit<ArtifactVersionItem, "aliases"> {
	aliases: string;
}

const VERSION_SELECT = `SELECT a.id, c.name, t.name AS type, a.version_index AS versionIndex,
	a.digest, a.description, a.size, a.file_count AS fileCount,
	COALESCE(a.committed_at, a.created_at) AS createdAt,
	r.name AS runName, r.display_name AS runDisplayName,
	(SELECT json_group_array(alias) FROM (
		SELECT alias FROM artifact_aliases WHERE artifact_id = a.id ORDER BY alias
	)) AS aliases
FROM artifacts a
JOIN artifact_collections c ON c.id = a.collection_id
JOIN artifact_types t ON t.id = c.type_id
LEFT JOIN runs r ON r.id = a.run_id`;

const toVersionItem = (row: VersionRow): ArtifactVersionItem => ({
	...row,
	aliases: parseStringArray(row.aliases)
});

const paged = async <T>(
	db: D1Database,
	count: D1PreparedStatement,
	select: (limit: number, offset: number) => D1PreparedStatement,
	query: PageQuery
): Promise<Paged<T>> => {
	const total = (await count.first<{ total: number }>())?.total ?? 0;
	const pages = pageCount(total, query.size);
	const page = Math.min(query.page, pages);
	const { results } = await select(query.size, (page - 1) * query.size).all<T>();
	return { items: results, page, pages, size: query.size, total };
};

export const listProjectArtifacts = async (
	db: D1Database,
	projectName: string,
	query: PageQuery
): Promise<Paged<ArtifactCollectionItem> | null> => {
	const project = await findProject(db, projectName);
	if (!project) {
		return null;
	}
	return paged<ArtifactCollectionItem>(
		db,
		db
			.prepare("SELECT COUNT(*) AS total FROM artifact_collections WHERE project_id = ?")
			.bind(project.id),
		(limit, offset) =>
			db
				.prepare(
					`SELECT c.name, t.name AS type, c.description, c.created_at AS createdAt,
						c.updated_at AS updatedAt,
						COUNT(a.id) AS versionCount, MAX(a.version_index) AS latestVersion,
						COALESCE(SUM(a.size), 0) AS size
					FROM artifact_collections c
					JOIN artifact_types t ON t.id = c.type_id
					LEFT JOIN artifacts a ON a.collection_id = c.id AND a.state = 'COMMITTED'
					WHERE c.project_id = ?
					GROUP BY c.id
					ORDER BY t.name, c.updated_at DESC, c.id DESC
					LIMIT ? OFFSET ?`
				)
				.bind(project.id, limit, offset),
		query
	);
};

export const listArtifactVersions = async (
	db: D1Database,
	projectName: string,
	type: string,
	name: string,
	query: PageQuery
): Promise<Paged<ArtifactVersionItem> | null> => {
	const collection = await findCollection(db, projectName, name);
	if (!collection || collection.typeName !== type) {
		return null;
	}
	const result = await paged<VersionRow>(
		db,
		db
			.prepare(
				"SELECT COUNT(*) AS total FROM artifacts WHERE collection_id = ? AND state = 'COMMITTED'"
			)
			.bind(collection.id),
		(limit, offset) =>
			db
				.prepare(
					`${VERSION_SELECT} WHERE a.collection_id = ? AND a.state = 'COMMITTED'
					ORDER BY a.version_index DESC LIMIT ? OFFSET ?`
				)
				.bind(collection.id, limit, offset),
		query
	);
	return { ...result, items: result.items.map(toVersionItem) };
};

export const findArtifactVersion = async (
	db: D1Database,
	projectName: string,
	type: string,
	name: string,
	version: string
): Promise<ArtifactRow | null> => {
	const collection = await findCollection(db, projectName, name);
	if (!collection || collection.typeName !== type) {
		return null;
	}
	return findMembership(db, collection.id, version);
};

export const readArtifactDetails = async (
	db: D1Database,
	artifact: ArtifactRow
): Promise<ArtifactDetails> => {
	const [version, usedBy] = await Promise.all([
		db.prepare(`${VERSION_SELECT} WHERE a.id = ?`).bind(artifact.id).first<VersionRow>(),
		db
			.prepare(
				`SELECT r.name, r.display_name AS displayName, u.created_at AS usedAt
				FROM artifact_usages u JOIN runs r ON r.id = u.run_id
				WHERE u.artifact_id = ? ORDER BY u.created_at`
			)
			.bind(artifact.id)
			.all<ArtifactRunItem>()
	]);
	if (!version) {
		throw new Error(`artifact ${artifact.id} disappeared`);
	}
	return {
		version: toVersionItem(version),
		tags: parseStringArray(artifact.tags),
		metadata: toEntries(parseObject(artifact.metadata)),
		ttlDurationSeconds: artifact.ttlDurationSeconds !== null && artifact.ttlDurationSeconds > 0
			? artifact.ttlDurationSeconds
			: null,
		usedBy: usedBy.results
	};
};

export const listArtifactFilePage = async (
	db: D1Database,
	artifact: Pick<ArtifactRow, "id" | "fileCount">,
	query: PageQuery
): Promise<Paged<ArtifactFileItem>> => {
	const total = artifact.fileCount;
	const pages = pageCount(total, query.size);
	const page = Math.min(query.page, pages);
	const { results } = await db
		.prepare(
			`SELECT name, digest, size, ref FROM artifact_files WHERE artifact_id = ?
			ORDER BY name LIMIT ? OFFSET ?`
		)
		.bind(artifact.id, query.size, (page - 1) * query.size)
		.all<ArtifactFileItem>();
	return { items: results, page, pages, size: query.size, total };
};

export const listRunArtifactVersions = async (
	db: D1Database,
	runId: number
): Promise<{ output: ArtifactVersionItem[]; input: ArtifactVersionItem[] }> => {
	const [output, input] = await Promise.all([
		db
			.prepare(
				`${VERSION_SELECT} WHERE a.run_id = ? AND a.state = 'COMMITTED' ORDER BY a.id`
			)
			.bind(runId)
			.all<VersionRow>(),
		db
			.prepare(
				`${VERSION_SELECT} JOIN artifact_usages u ON u.artifact_id = a.id
				WHERE u.run_id = ? AND a.state = 'COMMITTED' ORDER BY u.created_at, a.id`
			)
			.bind(runId)
			.all<VersionRow>()
	]);
	return {
		output: output.results.map(toVersionItem),
		input: input.results.map(toVersionItem)
	};
};

export const countRunArtifacts = async (db: D1Database, runId: number): Promise<number> => {
	const row = await db
		.prepare(
			`SELECT
				(SELECT COUNT(*) FROM artifacts WHERE run_id = ?1 AND state = 'COMMITTED')
				+ (SELECT COUNT(*) FROM artifact_usages WHERE run_id = ?1) AS total`
		)
		.bind(runId)
		.first<{ total: number }>();
	return row?.total ?? 0;
};
