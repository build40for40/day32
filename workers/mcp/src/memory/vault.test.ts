import { describe, expect, it } from "vitest";
import { withSql } from "../testing";
import { editSection, entryText, linkedFrom, listPages, MAX_VERSIONS_PER_PAGE, pageSummary, pageTitle, readFile, rebuildLinks, sectionLines, versionsOf, writeFile } from "./vault";

const T1 = "2026-12-15T10:00:00.000Z";
const T2 = "2026-12-15T11:00:00.000Z";
const T3 = "2026-12-15T12:00:00.000Z";

describe("editSection and sectionLines", () => {
  it("adds a missing section at the end and drops one that ends up empty", () => {
    expect(editSection("# Page\n\nText.", "Seen", () => ["- one"])).toBe("# Page\n\nText.\n\n## Seen\n\n- one\n");
    expect(editSection("# Page\n\n## Seen\n\n- one\n\n## Other\n\n- two\n", "Seen", () => [])).toBe("# Page\n\n## Other\n\n- two\n");
    expect(editSection("", "Remembered", () => ["- a fact"])).toBe("## Remembered\n\n- a fact\n");
  });

  it("rewrites only the lines under its own heading", () => {
    const before = "# Page\n\n## Seen\n\n- one\n\n## Other\n\n- two\n";
    expect(editSection(before, "Seen", (lines) => [...lines, "- three"])).toBe("# Page\n\n## Seen\n\n- one\n- three\n\n## Other\n\n- two\n");
    expect(sectionLines(before, "Other")).toEqual(["- two"]);
    expect(sectionLines(before, "Missing")).toEqual([]);
  });
});

describe("entryText", () => {
  it("strips the bullet and a remembered tag", () => {
    expect(entryText("- Fake fact (remembered 2026-12-15)")).toBe("Fake fact");
    expect(entryText("- Fake fact")).toBe("Fake fact");
  });
});

describe("pageTitle and pageSummary", () => {
  it("takes the first heading, or the path", () => {
    expect(pageTitle("notes/x.md", "# Fake title\n\nText.")).toBe("Fake title");
    expect(pageTitle("MEMORY.md", "")).toBe("MEMORY.md");
  });

  it("summarises a page by its first line of text, cut short", () => {
    expect(pageSummary("---\n# Title\n\n## Part\n\nFirst line.\nSecond.")).toBe("First line.");
    expect(pageSummary("# Only a title")).toBe("");
    expect(pageSummary(`# T\n\n${"x".repeat(200)}`)).toBe(`${"x".repeat(157)}...`);
  });
});

describe("writeFile and versions", () => {
  it("keeps a version with who wrote it for every change, and none when nothing changed", async () => {
    const versions = await withSql((sql) => {
      writeFile(sql, "fake.md", "# Fake\n", T1, "fake-a");
      writeFile(sql, "fake.md", "# Fake\n", T2, "fake-b");
      writeFile(sql, "fake.md", "# Fake\n\nMore.\n", T2, "fake-c");
      return versionsOf(sql, "fake.md");
    });
    expect(versions.map(({ operation, actor, at }) => ({ operation, actor, at }))).toEqual([
      { operation: "modified", actor: "fake-c", at: T2 },
      { operation: "created", actor: "fake-a", at: T1 },
    ]);
  });

  it("reads back the body and when it changed", async () => {
    const file = await withSql((sql) => {
      writeFile(sql, "fake.md", "Text.\n", T1, "mcp");
      return readFile(sql, "fake.md");
    });
    expect(file).toEqual({ body: "Text.\n", updated_at: T1 });
    expect(await withSql((sql) => readFile(sql, "nope.md"))).toBeNull();
  });

  it("keeps only the newest versions of a page", async () => {
    const count = await withSql((sql) => {
      for (let i = 0; i < MAX_VERSIONS_PER_PAGE + 5; i++) writeFile(sql, "fake.md", `# Fake ${i}\n`, T1, "mcp");
      return versionsOf(sql, "fake.md").length;
    });
    expect(count).toBe(MAX_VERSIONS_PER_PAGE);
  });

  it("keeps each page's recall document in step with writes", async () => {
    const indexed = await withSql((sql) => {
      writeFile(sql, "fake.md", "# Fake\n\nFirst.\n", T1, "mcp");
      writeFile(sql, "fake.md", "# Fake\n\nSecond.\n", T2, "mcp");
      return sql.exec<{ key: string; text: string }>("SELECT key, text FROM recall_index WHERE source = 'page' AND key = 'fake.md'").toArray();
    });
    expect(indexed).toEqual([{ key: "fake.md", text: "# Fake\n\nSecond.\n" }]);
  });
});

describe("listPages, rebuildLinks and linkedFrom", () => {
  it("lists pages newest first, then by path, and shows what links to each", async () => {
    const result = await withSql((sql) => {
      writeFile(sql, "notes/fake-b.md", "# Fake B\n\nSee [[notes/fake-target]].\n", T1, "mcp");
      writeFile(sql, "notes/fake-a.md", "# Fake A\n\nSee [[notes/fake-target]] and [[notes/fake-a]].\n", T1, "mcp");
      writeFile(sql, "notes/fake-target.md", "# Fake target\n\nThe one linked to.\n", T3, "mcp");
      rebuildLinks(sql);
      return { pages: listPages(sql), linked: linkedFrom(sql, "notes/fake-target.md"), self: linkedFrom(sql, "notes/fake-a.md") };
    });
    expect(result.pages).toEqual([
      { path: "notes/fake-target.md", title: "Fake target", summary: "The one linked to.", updated_at: T3 },
      { path: "notes/fake-a.md", title: "Fake A", summary: "See [[notes/fake-target]] and [[notes/fake-a]].", updated_at: T1 },
      { path: "notes/fake-b.md", title: "Fake B", summary: "See [[notes/fake-target]].", updated_at: T1 },
    ]);
    expect(result.linked).toEqual(["notes/fake-a.md", "notes/fake-b.md"]);
    expect(result.self).toEqual([]);
  });
});
