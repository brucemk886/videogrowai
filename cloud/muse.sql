CREATE TABLE IF NOT EXISTS muse_devices(owner TEXT PRIMARY KEY, device TEXT NOT NULL UNIQUE, digest TEXT UNIQUE NOT NULL, seen INTEGER DEFAULT 0);
CREATE INDEX IF NOT EXISTS muse_queue ON studio_jobs(owner,version,status,created);
