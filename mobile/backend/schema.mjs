export const BACKEND_VERSION = '0.1.0';
export const SCHEMA_VERSION = 1;

// One service instance per app process. Open the database before rendering callers.
export async function initialize(db) {
  await db.execAsync('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;');
  await db.withExclusiveTransactionAsync(async tx => {
    const { user_version: version } = await tx.getFirstAsync('PRAGMA user_version');
    if (version > SCHEMA_VERSION) throw new Error('Database requires a newer app');
    if (version === 0) await tx.execAsync(`
      CREATE TABLE feeders(hub TEXT, node TEXT, name TEXT NOT NULL, pond TEXT NOT NULL,
        reachable INTEGER NOT NULL, seen INTEGER NOT NULL, unit TEXT NOT NULL, maximum INTEGER NOT NULL,
        PRIMARY KEY(hub,node));
      CREATE TABLE commands(id TEXT PRIMARY KEY NOT NULL, hub TEXT NOT NULL, node TEXT NOT NULL,
        amount INTEGER NOT NULL, unit TEXT NOT NULL, created INTEGER NOT NULL, state TEXT NOT NULL,
        reviewed INTEGER NOT NULL DEFAULT 0);
      CREATE UNIQUE INDEX one_pending ON commands(hub,node)
        WHERE state IN ('requested','accepted','unknown') AND reviewed=0;
      CREATE INDEX command_history ON commands(hub,node,created DESC,id DESC);
      CREATE TABLE cursors(hub TEXT PRIMARY KEY NOT NULL, cursor TEXT);
      CREATE TABLE events(hub TEXT, event TEXT, node TEXT NOT NULL, command TEXT, state TEXT NOT NULL,
        observed INTEGER, received INTEGER NOT NULL, PRIMARY KEY(hub,event));
      CREATE INDEX device_history ON events(hub,node,received DESC,event DESC);
      CREATE TABLE readings(hub TEXT,node TEXT,metric TEXT,value REAL NOT NULL,unit TEXT NOT NULL,
        observed INTEGER NOT NULL,received INTEGER NOT NULL,PRIMARY KEY(hub,node,metric));
      CREATE TABLE labels(hub TEXT,node TEXT,name TEXT NOT NULL,pond TEXT NOT NULL,PRIMARY KEY(hub,node));
      CREATE TABLE schedules(hub TEXT, node TEXT, id TEXT, rule TEXT NOT NULL, state TEXT NOT NULL,
        PRIMARY KEY(hub,node,id));
      PRAGMA user_version=1;
    `);
    await tx.runAsync("UPDATE commands SET state='unknown' WHERE state IN ('requested','accepted')");
  });
}
