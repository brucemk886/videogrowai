CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,name TEXT NOT NULL UNIQUE COLLATE NOCASE,role TEXT,digest TEXT,enabled INTEGER DEFAULT 1,reset INTEGER DEFAULT 1,works TEXT DEFAULT '[]',revision INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS jobs(owner TEXT,account TEXT,id TEXT,entry TEXT,PRIMARY KEY(owner,account,id));
CREATE TABLE IF NOT EXISTS permissions(owner TEXT PRIMARY KEY,settings TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS geelark(owner TEXT PRIMARY KEY,secret TEXT NOT NULL,scope TEXT NOT NULL,expires INTEGER);
CREATE TABLE IF NOT EXISTS studio_profiles(owner TEXT,accountId TEXT,name TEXT,mode TEXT,enabled INTEGER,profile TEXT,version TEXT UNIQUE,ttoId TEXT,web INTEGER DEFAULT 1,PRIMARY KEY(owner,accountId));
CREATE TABLE IF NOT EXISTS result_dismissals(viewer TEXT NOT NULL,job TEXT NOT NULL,slot INTEGER NOT NULL,PRIMARY KEY(viewer,job,slot));
CREATE TABLE IF NOT EXISTS studio_jobs(id TEXT PRIMARY KEY,owner TEXT,kind TEXT,version TEXT,remote TEXT,prompt TEXT,created INTEGER,status TEXT,urls TEXT,vids TEXT DEFAULT '[]');
CREATE INDEX IF NOT EXISTS studio_owner_jobs ON studio_jobs(owner,kind,created DESC);
CREATE INDEX IF NOT EXISTS studio_version_jobs ON studio_jobs(version,remote);
CREATE TABLE IF NOT EXISTS sessions(key TEXT PRIMARY KEY,owner TEXT,revision INTEGER,nonce TEXT,expires INTEGER);
CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires);
CREATE TABLE IF NOT EXISTS attempts(key TEXT PRIMARY KEY,n INTEGER,expires INTEGER);

CREATE TABLE IF NOT EXISTS account_groups(scope TEXT PRIMARY KEY, revision INTEGER NOT NULL, catalog TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS products(id TEXT PRIMARY KEY,name TEXT NOT NULL,sku TEXT,benefit TEXT,audience TEXT,scene TEXT,thumb TEXT,photo TEXT,edited INTEGER NOT NULL,marketing TEXT);

CREATE TABLE IF NOT EXISTS creative_queue(id TEXT PRIMARY KEY,owner TEXT,batch TEXT,kind TEXT,product TEXT,plan TEXT,state TEXT,created INTEGER,touched INTEGER,error TEXT DEFAULT '');
CREATE INDEX IF NOT EXISTS creative_state ON creative_queue(state,touched);
CREATE INDEX IF NOT EXISTS creative_owner ON creative_queue(owner,created DESC);
CREATE TABLE IF NOT EXISTS creative_templates(owner TEXT PRIMARY KEY,config TEXT);

CREATE TABLE IF NOT EXISTS creative_tags(owner TEXT,product TEXT,config TEXT NOT NULL,PRIMARY KEY(owner,product));

CREATE TABLE IF NOT EXISTS canvas_stations(version TEXT PRIMARY KEY,seen INTEGER NOT NULL,balance INTEGER NOT NULL,checked INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS canvas_runs(id TEXT PRIMARY KEY,version TEXT NOT NULL,project TEXT UNIQUE,node TEXT,execution TEXT,balance INTEGER,created INTEGER);
CREATE TABLE IF NOT EXISTS studio_upload_cache (cacheKey TEXT PRIMARY KEY, payload TEXT NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS album_topics(id TEXT PRIMARY KEY,owner TEXT NOT NULL,product TEXT NOT NULL,name TEXT NOT NULL,body TEXT NOT NULL,uses INTEGER NOT NULL DEFAULT 0,updated INTEGER NOT NULL,UNIQUE(owner,product,name,body));
