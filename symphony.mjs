import {stationSchema} from './canvas-queue.mjs'
import {batchSchema} from './batch.mjs'
import {productSchema} from './products.mjs'
import {studioService,uploadSchema} from './studio-service.mjs'
import {studioFetch} from './studio-network.mjs'
import {protect,unprotect} from './vault.mjs'
export function symphony(db,request,canvasOnly=true){
 db.exec(stationSchema)
 db.exec(productSchema)
 if(!db.prepare('PRAGMA table_info(products)').all().some(c=>c.name==='marketing'))db.exec('ALTER TABLE products ADD COLUMN marketing TEXT')
 db.exec(uploadSchema)
 for(const sql of batchSchema)db.exec(sql)
 db.exec(`CREATE TABLE IF NOT EXISTS jobs(owner TEXT,account TEXT,id TEXT,entry TEXT,PRIMARY KEY(owner,account,id));
 CREATE TABLE IF NOT EXISTS studio_accounts(owner TEXT PRIMARY KEY,profile BLOB,version TEXT);
 CREATE TABLE IF NOT EXISTS studio_jobs(id TEXT PRIMARY KEY,owner TEXT,kind TEXT,version TEXT,remote TEXT,prompt TEXT,created INTEGER,status TEXT,urls TEXT);`)

 db.exec(`CREATE TABLE IF NOT EXISTS studio_profiles(
   owner TEXT, accountId TEXT, name TEXT, mode TEXT, enabled INTEGER, profile BLOB, version TEXT UNIQUE,
   PRIMARY KEY(owner,accountId));
   BEGIN IMMEDIATE;
   INSERT OR IGNORE INTO studio_profiles(owner,accountId,name,mode,enabled,profile,version) SELECT owner,'default','默认账号','seedance',1,profile,version FROM studio_accounts;
   DELETE FROM studio_accounts WHERE version IN (SELECT version FROM studio_profiles);
   COMMIT;`)
 const columns=db.prepare('PRAGMA table_info(studio_profiles)').all()
 if(!columns.some(c=>c.name==='ttoId'))db.exec('ALTER TABLE studio_profiles ADD COLUMN ttoId TEXT')
 if(!columns.some(c=>c.name==='web'))db.exec('ALTER TABLE studio_profiles ADD COLUMN web INTEGER DEFAULT 1')
 if(!db.prepare('PRAGMA table_info(studio_jobs)').all().some(c=>c.name==='vids'))db.exec("ALTER TABLE studio_jobs ADD COLUMN vids TEXT DEFAULT '[]'")
 db.exec("CREATE INDEX IF NOT EXISTS studio_owner_jobs ON studio_jobs(owner,kind,created DESC); CREATE INDEX IF NOT EXISTS studio_version_jobs ON studio_jobs(version,remote)")
 return studioService(db,request===fetch?studioFetch:request,{protect,unprotect},process.env.KIE_API_KEY,canvasOnly,process.env)
}
