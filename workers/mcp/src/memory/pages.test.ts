import { describe, expect, it } from "vitest";
import { MAX_PAGE_CHARS } from "../contract";
import { withSql } from "../testing";
import { MAX_PAGES, readPage, renderPage, writePage } from "./pages";
import { versionsOf } from "./vault";

const T = "2026-12-15T14:05:00.000Z";
const PAGE = "# Fake page\n\nFake text about fake things.\n\nSee [[notes/fake-other]].\n";

describe("writePage and readPage", () => {
  it("writes a page and reads it back with its links and what links to it", async () => {
    const result = await withSql((sql) => {
      const written = writePage(sql, { path: "notes/fake-page.md", body: `${PAGE}  \n\n` }, T, "mcp");
      writePage(sql, { path: "notes/fake-other.md", body: "# Fake other\n\nBack to [[notes/fake-page|it]].\n" }, T, "mcp");
      return { written, page: readPage(sql, "notes/fake-page.md") };
    });
    expect(result.written).toEqual({ path: "notes/fake-page.md", created: true });
    expect(result.page).toEqual({
      path: "notes/fake-page.md",
      title: "Fake page",
      summary: "Fake text about fake things.",
      updated_at: T,
      body: PAGE,
      links: ["notes/fake-other.md"],
      linked_from: ["notes/fake-other.md"],
    });
  });

  it("saves a rewrite as a new version, not a new page", async () => {
    const result = await withSql((sql) => {
      writePage(sql, { path: "fake.md", body: "# Fake\n" }, T, "mcp");
      return { second: writePage(sql, { path: "fake.md", body: "# Fake again\n" }, T, "mcp"), versions: versionsOf(sql, "fake.md").map((v) => v.operation) };
    });
    expect(result.second).toEqual({ path: "fake.md", created: false });
    expect(result.versions).toEqual(["modified", "created"]);
  });

  it("refuses MEMORY.md, an oversized body and a new page once the vault is full", async () => {
    const result = await withSql((sql) => {
      const memory = writePage(sql, { path: "MEMORY.md", body: "# Fake\n" }, T, "mcp");
      const big = writePage(sql, { path: "fake-big.md", body: "x".repeat(MAX_PAGE_CHARS + 1) }, T, "mcp");
      for (let i = 0; i < MAX_PAGES; i++) sql.exec("INSERT INTO files (path, body, updated_at) VALUES (?, '# Fake', ?)", `fake-${i}.md`, T);
      return { memory, big, full: writePage(sql, { path: "fake-one-more.md", body: "# Fake\n" }, T, "mcp"), replace: writePage(sql, { path: "fake-5.md", body: "# Fake five\n" }, T, "mcp") };
    });
    expect(result.memory).toMatchObject({ error: "page_protected" });
    expect(result.big).toMatchObject({ error: "invalid_input" });
    expect(result.full).toMatchObject({ error: "vault_full" });
    expect(result.replace).toEqual({ path: "fake-5.md", created: false });
  });

  it("refuses LEARNER.md, which code rebuilds from the profile and goals", async () => {
    expect(await withSql((sql) => writePage(sql, { path: "LEARNER.md", body: "# Fake\n" }, T, "mcp"))).toMatchObject({ error: "page_protected" });
  });

  it("says when there's no page at a path", async () => {
    expect(await withSql((sql) => readPage(sql, "notes/nowhere.md"))).toMatchObject({ error: "page_not_found" });
  });
});

describe("renderPage", () => {
  it("shows the path, the date, what links to it and the body", () => {
    const page = { path: "notes/fake.md", title: "Fake", summary: "", updated_at: T, body: "# Fake\n\nText.\n", links: [], linked_from: ["notes/fake-a.md", "notes/fake-b.md"] };
    expect(renderPage(page)).toBe("notes/fake.md, updated 2026-12-15\nLinked from: notes/fake-a.md, notes/fake-b.md\n\n# Fake\n\nText.");
    expect(renderPage({ ...page, linked_from: [] })).toBe("notes/fake.md, updated 2026-12-15\n\n# Fake\n\nText.");
  });
});
