import { runInDurableObject } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { migrate, SCHEMA_VERSION } from "./schema";
import { getCourse } from "./learning/courses";
import { startLesson } from "./learning/lessons";
import { fakeUser, seedCourseSql, stubFor, withSql } from "./testing";

const RECALL_INDEX = ["recall_index", ...["config", "content", "data", "docsize", "idx"].map((shadow) => `recall_index_${shadow}`)];
const TABLES = ["checks", "courses", "dreams", "file_versions", "files", "goals", "lessons", "links", "profile", ...RECALL_INDEX, "reflections", "schema_migrations", "sessions", "topics"];
const T = "2026-12-15T14:05:00.000Z";

describe("migrate", () => {
  it("creates every table once, and reports the version it started from", async () => {
    await withSql((sql) => {
      const tables = sql.exec<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name").toArray();
      expect(tables.map((t) => t.name)).toEqual(TABLES);
      expect(migrate(sql, T)).toBe(SCHEMA_VERSION);
    });
  });

  it("adds lessons to an existing learner without replacing their curriculum", async () => {
    await runInDurableObject(stubFor(fakeUser()), (_, state) => {
      const sql = state.storage.sql;
      migrate(sql, T, 2);
      const { course } = seedCourseSql(sql, new Date(T));
      expect(migrate(sql, T)).toBe(2);
      expect(getCourse(sql, course.id)).toEqual(course);
      const input = { course_id: course.id, step_id: course.steps[0].id };
      expect(startLesson(sql, input, new Date(T))).toMatchObject({ ...input, revision: 1 });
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
