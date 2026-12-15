import { describe, expect, it } from "vitest";
import { withSql } from "../testing";
import { remember } from "./remember";
import { buildSummary, MAX_SUMMARY_PAGES, MAX_SUMMARY_REMEMBERED, renderSummary } from "./summary";
import { writeFile } from "./vault";

const NOW = new Date("2026-12-15T14:05:00Z");

describe("buildSummary", () => {
  it("gives an empty brain the London time and nothing else", async () => {
    expect(await withSql((sql) => buildSummary(sql, NOW))).toEqual({ today: "2026-12-15", time: "14:05", page_count: 0, pages: [], remembered: [] });
  });

  it("lists pages newest first and what was remembered", async () => {
    const summary = await withSql((sql) => {
      writeFile(sql, "notes/fake-old.md", "# Fake old\n\nOlder.\n", "2026-12-14T09:00:00.000Z", "mcp");
      writeFile(sql, "notes/fake-new.md", "# Fake new\n\nNewer.\n", "2026-12-15T09:00:00.000Z", "mcp");
      remember(sql, "Fake fact", NOW);
      return buildSummary(sql, NOW);
    });
    expect(summary.page_count).toBe(3);
    expect(summary.pages.map((p) => p.path)).toEqual(["MEMORY.md", "notes/fake-new.md", "notes/fake-old.md"]);
    expect(summary.remembered).toEqual(["Fake fact"]);
  });

  it("caps the pages and keeps the newest remembered lines", async () => {
    const summary = await withSql((sql) => {
      for (let i = 0; i < MAX_SUMMARY_PAGES + 3; i++) sql.exec("INSERT INTO files (path, body, updated_at) VALUES (?, '# Fake', ?)", `fake-${i}.md`, NOW.toISOString());
      for (let i = 0; i < MAX_SUMMARY_REMEMBERED + 2; i++) remember(sql, `Fake fact ${i}`, NOW);
      return buildSummary(sql, NOW);
    });
    expect(summary.page_count).toBe(MAX_SUMMARY_PAGES + 4);
    expect(summary.pages).toHaveLength(MAX_SUMMARY_PAGES);
    expect(summary.remembered).toHaveLength(MAX_SUMMARY_REMEMBERED);
    expect(summary.remembered.at(-1)).toBe(`Fake fact ${MAX_SUMMARY_REMEMBERED + 1}`);
  });
});

describe("renderSummary", () => {
  it("says there's nothing yet for an empty brain", () => {
    expect(renderSummary({ today: "2026-12-15", time: "14:05", page_count: 0, pages: [], remembered: [] })).toBe(
      "It's 14:05 on Tuesday 15 December 2026, UK time.\n\nNo pages yet.\n\nNothing remembered yet.",
    );
  });

  it("lists pages and remembered lines, and says when the list is cut", () => {
    const text = renderSummary({
      today: "2026-12-15",
      time: "14:05",
      page_count: 3,
      pages: [
        { path: "notes/fake-a.md", title: "Fake A", summary: "First line.", updated_at: NOW.toISOString() },
        { path: "notes/fake-b.md", title: "Fake B", summary: "", updated_at: NOW.toISOString() },
      ],
      remembered: ["Fake fact"],
    });
    expect(text).toBe(
      "It's 14:05 on Tuesday 15 December 2026, UK time.\n\nPages (the newest 2 of 3):\n- notes/fake-a.md: Fake A. First line.\n- notes/fake-b.md: Fake B\n\nRemembered:\n- Fake fact",
    );
  });
});
