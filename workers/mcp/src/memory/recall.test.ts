import { runInDurableObject } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import type { LearnerBrain } from "../brain";
import { fakeUser, stubFor, withSql } from "../testing";
import { cut, rebuildRecallIndex, recall, renderRecall } from "./recall";
import { remember } from "./remember";
import { writeFile } from "./vault";

const NOW = new Date("2026-12-15T14:05:00Z");
const T = NOW.toISOString();

describe("recall", () => {
  it("finds pages, MEMORY.md included", async () => {
    const hits = await withSql((sql) => {
      remember(sql, "Fake fact about a teapot", NOW);
      writeFile(sql, "notes/fake.md", "# Fake\n\nA fake teapot on a fake shelf.\n", T, "mcp");
      return recall(sql, "teapot");
    });
    expect(hits.map((h) => h.ref).sort()).toEqual(["MEMORY.md", "notes/fake.md"]);
    expect(hits.every((h) => h.source === "page")).toBe(true);
  });

  it("returns at most six hits, each cut at 1,000 characters around the match", async () => {
    const hits = await withSql((sql) => {
      for (let i = 0; i < 8; i++) writeFile(sql, `notes/fake-${i}.md`, `${"x ".repeat(1_000)}Fake run ${"y ".repeat(1_000)}`, T, "mcp");
      return recall(sql, "run");
    });
    expect(hits).toHaveLength(6);
    expect(hits[0].text).toMatch(/^\[cut short\]\n[xy ]+Fake run [xy ]+\n\[cut short\]$/);
    expect(hits[0].text.indexOf("Fake run")).toBeGreaterThan(400);
  });

  it("finds nothing for words that aren't there or a query with no real words", async () => {
    const result = await withSql((sql) => {
      remember(sql, "Fake fact", NOW);
      return { missing: recall(sql, "submarine"), short: recall(sql, "a ?? to") };
    });
    expect(result).toEqual({ missing: [], short: [] });
  });

  it("never finds another person's memory", async () => {
    await runInDurableObject(stubFor(fakeUser()), (brain: LearnerBrain) => {
      brain.init();
      remember(brain.sql, "Fake Alice owns a fake trombone", NOW);
    });
    const hits = await runInDurableObject(stubFor(fakeUser()), (brain: LearnerBrain) => {
      brain.init();
      return recall(brain.sql, "Alice trombone");
    });
    expect(hits).toEqual([]);
  });
});

describe("rebuildRecallIndex", () => {
  it("puts back every page after the index is cleared", async () => {
    const result = await withSql((sql) => {
      writeFile(sql, "notes/fake.md", "# Fake\n\nFake glacier.\n", T, "mcp");
      sql.exec("DELETE FROM recall_index");
      const cleared = recall(sql, "glacier");
      rebuildRecallIndex(sql);
      return { cleared, rebuilt: recall(sql, "glacier").map((h) => h.ref) };
    });
    expect(result).toEqual({ cleared: [], rebuilt: ["notes/fake.md"] });
  });
});

describe("cut", () => {
  it("keeps short text, cuts from the start without a match and centres on one later on", () => {
    const long = `${"a".repeat(1_500)}MATCH${"b".repeat(1_500)}`;
    expect(cut("  Fake short  ")).toBe("Fake short");
    expect(cut(long)).toBe(`${"a".repeat(1_000)}\n[cut short]`);
    expect(cut(long, 1_500)).toBe(`[cut short]\n${"a".repeat(500)}MATCH${"b".repeat(495)}\n[cut short]`);
    expect(cut(long, 2_990)).toBe(`[cut short]\n${long.slice(-1_000)}`);
  });
});

describe("renderRecall", () => {
  it("shows each hit under its ref, or says there's nothing", () => {
    expect(renderRecall([{ source: "page", ref: "MEMORY.md", text: "## Remembered\n\n- Fake fact" }, { source: "page", ref: "notes/fake.md", text: "Fake text." }])).toBe(
      "## MEMORY.md\n## Remembered\n\n- Fake fact\n\n## notes/fake.md\nFake text.",
    );
    expect(renderRecall([])).toBe("Nothing matches that.");
  });
});
