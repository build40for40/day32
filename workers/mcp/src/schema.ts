/** Append-only: once the Worker has been deployed, never edit a migration, add a new one. */
const migrations: string[] = [
  `
  CREATE TABLE files (
    path TEXT PRIMARY KEY,
    body TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  );
  CREATE TABLE file_versions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    path TEXT NOT NULL,
    operation TEXT NOT NULL CHECK (operation IN ('created', 'modified')),
    body TEXT NOT NULL,
    actor TEXT NOT NULL,
    at TEXT NOT NULL
  );
  CREATE INDEX file_versions_path ON file_versions (path, id);
  CREATE TABLE links (src TEXT NOT NULL, dst TEXT NOT NULL, PRIMARY KEY (src, dst));
  CREATE INDEX links_dst ON links (dst);
  CREATE VIRTUAL TABLE recall_index USING fts5(source UNINDEXED, key UNINDEXED, ref, text, tokenize = 'porter unicode61 remove_diacritics 2');
  `,
];

export const SCHEMA_VERSION = migrations.length;
/** The version whose recall index covers every source: a database that started below it needs the index backfilled. */
export const RECALL_INDEX_VERSION = 1;

/** Applies pending migrations, up to `to`, and returns the version the database started at. */
export function migrate(sql: SqlStorage, now: string, to = migrations.length): number {
  sql.exec("CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)");
  const from = sql.exec<{ version: number }>("SELECT COALESCE(MAX(version), 0) AS version FROM schema_migrations").one().version;
  for (let version = from + 1; version <= to; version++) {
    sql.exec(migrations[version - 1]);
    sql.exec("INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)", version, now);
  }
  return from;
}
