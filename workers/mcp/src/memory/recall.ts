import type { RecallHit } from "../contract";
import { allDocuments } from "./documents";
import { replaceIndex, searchFts } from "./recall-fts";

export const MAX_RECALL_HITS = 6;
const MAX_HIT_CHARS = 1_000;
const CUT = "[cut short]";

export function rebuildRecallIndex(sql: SqlStorage): void {
  replaceIndex(sql, allDocuments(sql));
}

/** Up to 1,000 characters around `at`, or from the start, marking each end that was cut. */
export function cut(text: string, at = 0): string {
  const trimmed = text.trim();
  if (trimmed.length <= MAX_HIT_CHARS) return trimmed;
  const match = Math.max(0, at - (text.length - text.trimStart().length));
  const from = Math.min(Math.max(0, match - MAX_HIT_CHARS / 2), trimmed.length - MAX_HIT_CHARS);
  const to = from + MAX_HIT_CHARS;
  return [from > 0 && CUT, trimmed.slice(from, to), to < trimmed.length && CUT].filter(Boolean).join("\n");
}

/** The documents that best match the query, best first. */
export function recall(sql: SqlStorage, query: string): RecallHit[] {
  return searchFts(sql, query, MAX_RECALL_HITS)
    .slice(0, MAX_RECALL_HITS)
    .map(({ source, ref, text, at }) => ({ source, ref, text: cut(text, at) }));
}

export function renderRecall(hits: RecallHit[]): string {
  if (!hits.length) return "Nothing matches that.";
  return hits.map(({ ref, text }) => `## ${ref}\n${text}`).join("\n\n");
}
