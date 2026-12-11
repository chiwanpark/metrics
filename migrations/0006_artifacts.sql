CREATE TABLE artifact_types (
	id INTEGER PRIMARY KEY,
	project_id INTEGER NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
	name TEXT NOT NULL,
	created_at TEXT NOT NULL,
	UNIQUE (project_id, name)
);

CREATE TABLE artifact_collections (
	id INTEGER PRIMARY KEY,
	project_id INTEGER NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
	type_id INTEGER NOT NULL REFERENCES artifact_types (id) ON DELETE CASCADE,
	name TEXT NOT NULL,
	description TEXT,
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL,
	UNIQUE (project_id, name)
);

CREATE INDEX artifact_collections_type ON artifact_collections (type_id, updated_at);

CREATE TABLE artifacts (
	id INTEGER PRIMARY KEY,
	collection_id INTEGER NOT NULL REFERENCES artifact_collections (id) ON DELETE CASCADE,
	version_index INTEGER,
	state TEXT NOT NULL,
	digest TEXT NOT NULL,
	description TEXT,
	metadata TEXT,
	tags TEXT NOT NULL DEFAULT '[]',
	pending_aliases TEXT NOT NULL DEFAULT '[]',
	ttl_duration_seconds INTEGER,
	history_step INTEGER,
	client_id TEXT,
	sequence_client_id TEXT,
	run_id INTEGER REFERENCES runs (id) ON DELETE SET NULL,
	manifest_key TEXT,
	size INTEGER NOT NULL DEFAULT 0,
	file_count INTEGER NOT NULL DEFAULT 0,
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL,
	committed_at TEXT,
	UNIQUE (collection_id, version_index)
);

CREATE INDEX artifacts_collection_digest ON artifacts (collection_id, digest);
CREATE INDEX artifacts_run ON artifacts (run_id);
CREATE INDEX artifacts_client_id ON artifacts (client_id);

CREATE TABLE artifact_aliases (
	collection_id INTEGER NOT NULL REFERENCES artifact_collections (id) ON DELETE CASCADE,
	alias TEXT NOT NULL,
	artifact_id INTEGER NOT NULL REFERENCES artifacts (id) ON DELETE CASCADE,
	created_at TEXT NOT NULL,
	PRIMARY KEY (collection_id, alias)
) WITHOUT ROWID;

CREATE INDEX artifact_aliases_artifact ON artifact_aliases (artifact_id);

CREATE TABLE artifact_files (
	artifact_id INTEGER NOT NULL REFERENCES artifacts (id) ON DELETE CASCADE,
	name TEXT NOT NULL,
	digest TEXT NOT NULL,
	size INTEGER,
	ref TEXT,
	object_key TEXT,
	birth_artifact_id INTEGER,
	PRIMARY KEY (artifact_id, name)
) WITHOUT ROWID;

CREATE INDEX artifact_files_object_key ON artifact_files (object_key);

CREATE TABLE artifact_usages (
	run_id INTEGER NOT NULL REFERENCES runs (id) ON DELETE CASCADE,
	artifact_id INTEGER NOT NULL REFERENCES artifacts (id) ON DELETE CASCADE,
	used_as TEXT,
	created_at TEXT NOT NULL,
	PRIMARY KEY (run_id, artifact_id)
) WITHOUT ROWID;

CREATE INDEX artifact_usages_artifact ON artifact_usages (artifact_id);

CREATE TABLE server_secrets (
	name TEXT PRIMARY KEY,
	value TEXT NOT NULL
) WITHOUT ROWID;
