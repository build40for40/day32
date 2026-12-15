import type { RememberResult } from "../contract";
import { londonDate } from "../time";
import { editSection, entryText, readFile, sectionLines, writeFile } from "./vault";

export const MEMORY_MD = "MEMORY.md";
export const REMEMBERED = "Remembered";

export const tidyFact = (fact: string) =>
  fact
    .replace(/\[\[|\]\]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^- /, "");

/** Appends "- <fact> (remembered YYYY-MM-DD)" under "## Remembered" in MEMORY.md, unless the same fact (case-insensitive) is there. */
export function remember(sql: SqlStorage, fact: string, now: Date): RememberResult {
  const text = tidyFact(fact);
  const body = readFile(sql, MEMORY_MD)?.body ?? "";
  const existing = sectionLines(body, REMEMBERED).find((line) => entryText(line).toLowerCase() === text.toLowerCase());
  if (existing) return { saved: false, line: existing };
  const line = `- ${text} (remembered ${londonDate(now)})`;
  writeFile(sql, MEMORY_MD, editSection(body, REMEMBERED, (lines) => [...lines, line]), now.toISOString(), "mcp");
  return { saved: true, line };
}

/** What was remembered, as plain lines, oldest first. */
export function rememberedLines(sql: SqlStorage): string[] {
  return sectionLines(readFile(sql, MEMORY_MD)?.body ?? "", REMEMBERED).map(entryText);
}
