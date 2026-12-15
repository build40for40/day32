import type { PageSummary, PageVersion } from "../contract";
import type { RecallDocument } from "./documents";
import { indexDocument } from "./recall-fts";
import { parseWikilinks } from "./wikilinks";

export const MAX_VERSIONS_PER_PAGE = 50;
const MAX_SUMMARY_CHARS = 160;

interface FileRow extends Record<string, SqlStorageValue> {
  path: string;
  body: string;
  updated_at: string;
}

export interface VaultFile {
  body: string;
  updated_at: string;
}

const fileRow = (sql: SqlStorage, path: string) => sql.exec<FileRow>("SELECT path, body, updated_at FROM files WHERE path = ?", path).toArray()[0];

export function readFile(sql: SqlStorage, path: string): VaultFile | null {
  const row = fileRow(sql, path);
  return row ? { body: row.body, updated_at: row.updated_at } : null;
}

/** Saves a page and keeps the version with who wrote it, leaving both untouched when nothing changed. */
export function writeFile(sql: SqlStorage, path: string, body: string, now: string, actor: string): void {
  const current = fileRow(sql, path);
  if (current && current.body === body) return;
  sql.exec("INSERT INTO files (path, body, updated_at) VALUES (?, ?, ?) ON CONFLICT (path) DO UPDATE SET body = excluded.body, updated_at = excluded.updated_at", path, body, now);
  indexDocument(sql, pageDocument(path, body));
  sql.exec("INSERT INTO file_versions (path, operation, body, actor, at) VALUES (?, ?, ?, ?, ?)", path, current ? "modified" : "created", body, actor, now);
  sql.exec("DELETE FROM file_versions WHERE path = ? AND id NOT IN (SELECT id FROM file_versions WHERE path = ? ORDER BY id DESC LIMIT ?)", path, path, MAX_VERSIONS_PER_PAGE);
}

/** Rewrites the list under `## heading`, adding the section at the end when it's missing and dropping it when it ends up empty. */
export function editSection(body: string, heading: string, edit: (lines: string[]) => string[]): string {
  const lines = body.replace(/\s+$/, "").split("\n");
  const start = lines.indexOf(`## ${heading}`);
  const end = start === -1 ? lines.length : nextHeading(lines, start + 1);
  const current = start === -1 ? [] : lines.slice(start + 1, end).filter((l) => l.trim());
  const next = edit(current);
  const before = (start === -1 ? lines : lines.slice(0, start)).join("\n").replace(/\s+$/, "");
  const after = lines.slice(end).join("\n").replace(/\s+$/, "");
  const section = next.length ? `## ${heading}\n\n${next.join("\n")}` : "";
  const joined = [before, section, after].filter(Boolean).join("\n\n");
  return joined ? `${joined}\n` : "";
}

function nextHeading(lines: string[], from: number): number {
  for (let i = from; i < lines.length; i++) if (/^#{1,2} /.test(lines[i])) return i;
  return lines.length;
}

export function sectionLines(body: string, heading: string): string[] {
  let found: string[] = [];
  editSection(body, heading, (lines) => (found = lines));
  return found;
}

/** A remembered line without its bullet or the date it was remembered. */
export function entryText(line: string): string {
  return line.replace(/^- /, "").replace(/ \(remembered \d{4}-\d{2}-\d{2}\)$/, "");
}

/** The first heading of a page, or its path when it has none. */
export function pageTitle(path: string, body: string): string {
  return body.match(/^# (.+)$/m)?.[1].trim() ?? path;
}

/** The first line of text after the title, cut short for lists. */
export function pageSummary(body: string): string {
  const line = body
    .split("\n")
    .map((l) => l.trim())
    .find((l) => l && !l.startsWith("#") && l !== "---");
  if (!line) return "";
  return line.length > MAX_SUMMARY_CHARS ? `${line.slice(0, MAX_SUMMARY_CHARS - 3).trimEnd()}...` : line;
}

/** Throws away the links table and reads it back from every page's [[wikilinks]], so it can never drift from the pages. */
export function rebuildLinks(sql: SqlStorage): void {
  sql.exec("DELETE FROM links");
  for (const { path, body } of sql.exec<FileRow>("SELECT path, body FROM files ORDER BY path").toArray()) {
    for (const dst of parseWikilinks(body)) {
      if (dst !== path) sql.exec("INSERT OR IGNORE INTO links (src, dst) VALUES (?, ?)", path, dst);
    }
  }
}

export function linkedFrom(sql: SqlStorage, path: string): string[] {
  return sql
    .exec<{ src: string }>("SELECT src FROM links WHERE dst = ? ORDER BY src", path)
    .toArray()
    .map((row) => row.src);
}

const summaryOf = (row: FileRow): PageSummary => ({ path: row.path, title: pageTitle(row.path, row.body), summary: pageSummary(row.body), updated_at: row.updated_at });

/** Every page, newest first, then by path. */
export function listPages(sql: SqlStorage): PageSummary[] {
  return sql.exec<FileRow>("SELECT path, body, updated_at FROM files ORDER BY updated_at DESC, path").toArray().map(summaryOf);
}

/** Every kept version of a page, newest first. */
export function versionsOf(sql: SqlStorage, path: string): PageVersion[] {
  return sql.exec<PageVersion & Record<string, SqlStorageValue>>("SELECT id, path, operation, actor, at FROM file_versions WHERE path = ? ORDER BY id DESC", path).toArray();
}

export const pageDocument = (path: string, body: string): RecallDocument => ({ source: "page", key: path, ref: path, text: body });

export function pageDocuments(sql: SqlStorage): RecallDocument[] {
  return sql
    .exec<FileRow>("SELECT path, body FROM files ORDER BY path")
    .toArray()
    .map((row) => pageDocument(row.path, row.body));
}
