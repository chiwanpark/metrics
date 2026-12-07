CREATE TABLE deleted_runs (
	project_name TEXT NOT NULL,
	run_name TEXT NOT NULL,
	deleted_at TEXT NOT NULL,
	PRIMARY KEY (project_name, run_name)
) WITHOUT ROWID;
