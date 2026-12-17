CREATE TABLE IF NOT EXISTS muse_pool(
 device TEXT PRIMARY KEY, owner TEXT NOT NULL, name TEXT NOT NULL, digest TEXT UNIQUE,
 seen INTEGER NOT NULL DEFAULT 0, poll INTEGER NOT NULL DEFAULT 0,
 enabled INTEGER NOT NULL DEFAULT 1, turn INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS muse_pool_owner ON muse_pool(owner,turn);
INSERT OR IGNORE INTO muse_pool(device,owner,name,digest,seen)
 SELECT device,owner,'Muse 01',digest,coalesce(seen,0) FROM muse_devices;
CREATE TRIGGER IF NOT EXISTS muse_rotate AFTER UPDATE OF remote ON studio_jobs
 WHEN NEW.version='muse-hook' AND NEW.status='processing' AND json_extract(NEW.remote,'$.device') IS NOT NULL
 BEGIN
 UPDATE muse_pool SET turn=(SELECT coalesce(max(turn),0)+1 FROM muse_pool WHERE owner=NEW.owner)
 WHERE device=json_extract(NEW.remote,'$.device') AND owner=NEW.owner;
 END;

CREATE TABLE IF NOT EXISTS muse_quota(device TEXT PRIMARY KEY,reset_at INTEGER NOT NULL);
