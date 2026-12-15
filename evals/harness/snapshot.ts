import type { Snapshot } from "./types.ts";

const SKIPPED_TABLE = /^(sqlite_|_cf_|recall_index)/;

const parseJsonText = (value: unknown): unknown => {
  if (typeof value !== "string" || !/^\s*[[{]/.test(value)) return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
};

/** Every row of every table a person's brain keeps, with JSON columns parsed. Search indexes are left out: they repeat what the tables hold. */
export function snapshotSql(sql: SqlStorage): Snapshot {
  const names = sql
    .exec<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
    .toArray()
    .map((row) => row.name)
    .filter((name) => !SKIPPED_TABLE.test(name));
  const tables: Snapshot["tables"] = {};
  for (const name of names) {
    tables[name] = sql
      .exec<Record<string, SqlStorageValue>>(`SELECT * FROM "${name}"`)
      .toArray()
      .map((row) => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, parseJsonText(value)])));
  }
  return { tables };
}
