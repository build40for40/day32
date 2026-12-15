import { describe, expect, it } from "vitest";
import { migrate, SCHEMA_VERSION } from "./schema";
import { withSql } from "./testing";

const RECALL_INDEX = ["recall_index", ...["config", "content", "data", "docsize", "idx"].map((shadow) => `recall_index_${shadow}`)];
const TABLES = ["file_versions", "files", "links", ...RECALL_INDEX, "schema_migrations"];

describe("migrate", () => {
  it("creates every table once, and reports the version it started from", async () => {
    await withSql((sql) => {
      const tables = sql.exec<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name").toArray();
      expect(tables.map((t) => t.name)).toEqual(TABLES);
      expect(migrate(sql, "2026-12-15T14:05:00.000Z")).toBe(SCHEMA_VERSION);
    });
  });
});
