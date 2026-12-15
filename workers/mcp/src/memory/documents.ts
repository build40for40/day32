import type { RecallHit } from "../contract";
import { pageDocuments } from "./vault";

/** One searchable thing. `key` is the row it was built from, so a write can replace it. */
export interface RecallDocument {
  source: RecallHit["source"];
  key: string;
  ref: string;
  text: string;
}

/** Everything recall searches. Each source builds its own documents, and the full-text index stores the same ones as they're written. */
export function allDocuments(sql: SqlStorage): RecallDocument[] {
  return pageDocuments(sql);
}
