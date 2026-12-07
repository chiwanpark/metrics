CREATE TABLE api_keys_new (
	id INTEGER PRIMARY KEY,
	key_hash TEXT NOT NULL UNIQUE,
	created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

INSERT INTO api_keys_new (id, key_hash, created_at) SELECT id, key_hash, created_at FROM api_keys;

DROP TABLE api_keys;
ALTER TABLE api_keys_new RENAME TO api_keys;

DELETE FROM users;
