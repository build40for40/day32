import { describe, expect, it } from "vitest";
import { migrate, SCHEMA_VERSION } from "./schema";
import { withSql } from "./testing";

const RECALL_INDEX = ["recall_index", ...["config", "content", "data", "docsize", "idx"].map((shadow) => `recall_index_${shadow}`)];
const TABLES = ["checks", "courses", "dreams", "file_versions", "files", "goals", "links", "profile", ...RECALL_INDEX, "reflections", "schema_migrations", "sessions", "topics"];
const T = "2026-12-15T14:05:00.000Z";

describe("migrate", () => {
  it("creates every table once, and reports the version it started from", async () => {
    await withSql((sql) => {
      const tables = sql.exec<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name").toArray();
      expect(tables.map((t) => t.name)).toEqual(TABLES);
      expect(migrate(sql, T)).toBe(SCHEMA_VERSION);
    });
  });

  it("keeps a topic's level between 0 and 5", async () => {
    await withSql((sql) => {
      sql.exec("INSERT INTO goals (id, x, y, created_at, updated_at) VALUES ('gl_fake000001', 'Fake x', 'Fake y', ?, ?)", T, T);
      sql.exec("INSERT INTO courses (id, goal_id, title, created_at, updated_at) VALUES ('co_fake000001', 'gl_fake000001', 'Fake course', ?, ?)", T, T);
      const insert = (id: string, level: number) => sql.exec("INSERT INTO topics (id, course_id, position, name, level, updated_at) VALUES (?, 'co_fake000001', 0, 'Fake topic', ?, ?)", id, level, T);
      insert("tp_fake000005", 5);
      expect(() => insert("tp_fake000006", 6)).toThrow(/CHECK constraint failed/);
    });
  });
});
