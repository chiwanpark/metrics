ALTER TABLE projects ADD COLUMN run_count INTEGER NOT NULL DEFAULT 0;

UPDATE projects SET run_count = (SELECT COUNT(*) FROM runs WHERE runs.project_id = projects.id);

CREATE TRIGGER runs_count_insert AFTER INSERT ON runs
BEGIN
	UPDATE projects SET run_count = run_count + 1 WHERE id = NEW.project_id;
END;

CREATE TRIGGER runs_count_delete AFTER DELETE ON runs
BEGIN
	UPDATE projects SET run_count = run_count - 1 WHERE id = OLD.project_id;
END;
