import { describe, expect, it } from "vitest";
import { withSql } from "../testing";
import { MEMORY_MD, remember, rememberedLines } from "./remember";
import { readFile, versionsOf } from "./vault";

const NOW = new Date("2026-12-15T14:05:00Z");

describe("remember", () => {
  it("saves one line under Remembered with its date, and skips the same fact again whatever its case", async () => {
    const result = await withSql((sql) => {
      const first = remember(sql, "  Fake fact about   fake things ", NOW);
      const again = remember(sql, "fake fact about fake things", NOW);
      return { first, again, body: readFile(sql, MEMORY_MD)!.body, actors: versionsOf(sql, MEMORY_MD).map((v) => v.actor) };
    });
    expect(result.first).toEqual({ saved: true, line: "- Fake fact about fake things (remembered 2026-12-15)" });
    expect(result.again).toEqual({ saved: false, line: "- Fake fact about fake things (remembered 2026-12-15)" });
    expect(result.body).toBe("## Remembered\n\n- Fake fact about fake things (remembered 2026-12-15)\n");
    expect(result.actors).toEqual(["mcp"]);
  });

  it("tidies wikilink brackets, whitespace and a leading bullet", async () => {
    const line = await withSql((sql) => remember(sql, "- Fake   fact [[notes/x]]\n", NOW).line);
    expect(line).toBe("- Fake fact notes/x (remembered 2026-12-15)");
  });
});

describe("rememberedLines", () => {
  it("returns what was remembered as plain text, oldest first, or nothing", async () => {
    const result = await withSql((sql) => {
      const before = rememberedLines(sql);
      remember(sql, "Fake first", NOW);
      remember(sql, "Fake second", NOW);
      return { before, after: rememberedLines(sql) };
    });
    expect(result).toEqual({ before: [], after: ["Fake first", "Fake second"] });
  });
});
