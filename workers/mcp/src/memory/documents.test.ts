import { describe, expect, it } from "vitest";
import { withSql } from "../testing";
import { allDocuments } from "./documents";
import { remember } from "./remember";
import { writeFile } from "./vault";

describe("allDocuments", () => {
  it("covers every page, MEMORY.md included", async () => {
    const docs = await withSql((sql) => {
      writeFile(sql, "notes/fake.md", "# Fake\n\nFake text.\n", "2026-12-15T14:05:00.000Z", "mcp");
      remember(sql, "Fake fact", new Date("2026-12-15T14:05:00Z"));
      return allDocuments(sql);
    });
    expect(docs).toEqual([
      { source: "page", key: "MEMORY.md", ref: "MEMORY.md", text: "## Remembered\n\n- Fake fact (remembered 2026-12-15)\n" },
      { source: "page", key: "notes/fake.md", ref: "notes/fake.md", text: "# Fake\n\nFake text.\n" },
    ]);
  });
});
