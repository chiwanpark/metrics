ALTER TABLE runs ADD COLUMN log_line_count INTEGER NOT NULL DEFAULT 0;

CREATE TABLE run_logs (
	run_id INTEGER NOT NULL REFERENCES runs (id) ON DELETE CASCADE,
	segment_id TEXT NOT NULL,
	line_num INTEGER NOT NULL,
	level TEXT NOT NULL,
	label TEXT NOT NULL,
	timestamp TEXT,
	content TEXT NOT NULL,
	PRIMARY KEY (run_id, segment_id, line_num)
) WITHOUT ROWID;

CREATE INDEX run_logs_line ON run_logs (run_id, line_num, segment_id);
