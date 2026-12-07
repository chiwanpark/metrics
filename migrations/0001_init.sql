CREATE TABLE users (
	id INTEGER PRIMARY KEY,
	username TEXT NOT NULL UNIQUE,
	email TEXT,
	created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE api_keys (
	id INTEGER PRIMARY KEY,
	user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	key_hash TEXT NOT NULL UNIQUE,
	created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE projects (
	id INTEGER PRIMARY KEY,
	name TEXT NOT NULL UNIQUE,
	created_at TEXT NOT NULL
);

CREATE TABLE runs (
	id INTEGER PRIMARY KEY,
	project_id INTEGER NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
	name TEXT NOT NULL,
	user_id INTEGER REFERENCES users (id) ON DELETE SET NULL,
	display_name TEXT,
	description TEXT,
	notes TEXT,
	state TEXT NOT NULL,
	config TEXT,
	summary_metrics TEXT,
	tags TEXT NOT NULL DEFAULT '[]',
	group_name TEXT,
	job_type TEXT,
	host TEXT,
	program TEXT,
	repo TEXT,
	commit_hash TEXT,
	sweep_name TEXT,
	exit_code INTEGER,
	history_line_count INTEGER NOT NULL DEFAULT 0,
	events_line_count INTEGER NOT NULL DEFAULT 0,
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL,
	heartbeat_at TEXT,
	UNIQUE (project_id, name)
);

CREATE INDEX runs_project_created_at ON runs (project_id, created_at);

CREATE TABLE run_rewinds (
	id INTEGER PRIMARY KEY,
	run_id INTEGER NOT NULL REFERENCES runs (id) ON DELETE CASCADE,
	step INTEGER NOT NULL,
	config TEXT,
	summary_metrics TEXT,
	created_at TEXT NOT NULL
);

CREATE INDEX run_rewinds_run ON run_rewinds (run_id);

CREATE TABLE run_history (
	run_id INTEGER NOT NULL REFERENCES runs (id) ON DELETE CASCADE,
	segment_id TEXT NOT NULL,
	line_num INTEGER NOT NULL,
	step INTEGER,
	rewind_id INTEGER REFERENCES run_rewinds (id),
	data TEXT NOT NULL,
	PRIMARY KEY (run_id, segment_id, line_num)
) WITHOUT ROWID;

CREATE INDEX run_history_line ON run_history (run_id, line_num);
CREATE INDEX run_history_step ON run_history (run_id, step);

CREATE TABLE run_events (
	run_id INTEGER NOT NULL REFERENCES runs (id) ON DELETE CASCADE,
	segment_id TEXT NOT NULL,
	line_num INTEGER NOT NULL,
	data TEXT NOT NULL,
	PRIMARY KEY (run_id, segment_id, line_num)
) WITHOUT ROWID;
