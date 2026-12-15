import type { RecallHit } from "../contract";
import type { RecallDocument } from "./documents";

const REF_WEIGHT = 2;
const MARK = "\u0001";
const MAX_QUERY_TERMS = 8;

/** A hit with how well it matched, higher is better. `at` is where the match starts in `text`, when known. */
export interface ScoredHit extends RecallHit {
  score: number;
  at?: number;
}

/** The query's distinct words of 3+ letters or digits, lowercased, at most 8. */
export const queryTerms = (query: string): string[] => [...new Set(query.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [])].slice(0, MAX_QUERY_TERMS);

/** Replaces the indexed document for one row, or removes it when the row has nothing to search any more. */
export function syncDocument(sql: SqlStorage, source: RecallDocument["source"], key: string, doc: RecallDocument | null): void {
  sql.exec("DELETE FROM recall_index WHERE source = ? AND key = ?", source, key);
  if (doc) sql.exec("INSERT INTO recall_index (source, key, ref, text) VALUES (?, ?, ?, ?)", doc.source, doc.key, doc.ref, doc.text);
}

export const indexDocument = (sql: SqlStorage, doc: RecallDocument): void => syncDocument(sql, doc.source, doc.key, doc);

export function replaceIndex(sql: SqlStorage, docs: RecallDocument[]): void {
  sql.exec("DELETE FROM recall_index");
  for (const doc of docs) indexDocument(sql, doc);
}

/** Each term quoted, so nothing typed is read as FTS5 syntax, and ORed, since FTS5 would otherwise need every term. */
export const matchExpression = (terms: string[]): string => terms.map((term) => `"${term.replaceAll('"', '""')}"`).join(" OR ");

/** SQLite FTS5 over recall_index: stemmed words, ranked by BM25 with the ref counting double. */
export function searchFts(sql: SqlStorage, query: string, limit: number): ScoredHit[] {
  const terms = queryTerms(query);
  if (!terms.length) return [];
  return sql
    .exec<{ source: ScoredHit["source"]; ref: string; text: string; marked: string; rank: number }>(
      `SELECT source, ref, text, highlight(recall_index, 3, ?, '') AS marked, bm25(recall_index, 0, 0, ?, 1) AS rank
       FROM recall_index WHERE recall_index MATCH ?
       ORDER BY rank, ref LIMIT ?`,
      MARK,
      REF_WEIGHT,
      matchExpression(terms),
      limit,
    )
    .toArray()
    .map(({ source, ref, text, marked, rank }) => {
      const at = marked.indexOf(MARK);
      return { source, ref, text, score: -rank, ...(at >= 0 && { at }) };
    });
}
