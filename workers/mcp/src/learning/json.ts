export type Row = Record<string, SqlStorageValue>;

export const MAX_HISTORY_ROWS = 100;

export function fromJson<T>(text: SqlStorageValue): T {
  return (text === null ? null : JSON.parse(String(text))) as T;
}

export const toJson = (value: unknown): string => JSON.stringify(value);

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, canonical(v)]));
  return value;
}

/** Compares two JSON values regardless of key order. */
export const sameJson = (a: unknown, b: unknown): boolean => JSON.stringify(canonical(a ?? null)) === JSON.stringify(canonical(b ?? null));

export function definedKeys<T extends object>(input: T): Partial<T> {
  return Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined)) as Partial<T>;
}

/** Whole days from one YYYY-MM-DD date to another. */
export const daysBetween = (from: string, to: string): number => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** The query for a table's rows dated within a history range, newest first and at most MAX_HISTORY_ROWS. */
export function rangeQuery(table: string, columns: string, range: { from: string; to: string; course_id?: string }): [string, SqlStorageValue[]] {
  const course = range.course_id === undefined ? "" : " AND course_id = ?";
  const bindings: SqlStorageValue[] = [range.from, range.to, ...(range.course_id === undefined ? [] : [range.course_id]), MAX_HISTORY_ROWS];
  return [`SELECT ${columns} FROM ${table} WHERE date BETWEEN ? AND ?${course} ORDER BY date DESC, created_at DESC, rowid DESC LIMIT ?`, bindings];
}
