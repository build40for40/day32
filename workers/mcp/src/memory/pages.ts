import { brainError, MAX_PAGE_CHARS, type BrainError, type Page, type WritePageInput, type WritePageResult } from "../contract";
import { LEARNER_MD } from "../learning/profile";
import { londonDate } from "../time";
import { MEMORY_MD } from "./remember";
import { linkedFrom, pageSummary, pageTitle, readFile, rebuildLinks, writeFile } from "./vault";
import { parseWikilinks } from "./wikilinks";

export const MAX_PAGES = 200;

const tidyBody = (body: string) => `${body.replace(/\s+$/, "")}\n`;

const pageCount = (sql: SqlStorage) => sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM files").one().n;

export function readPage(sql: SqlStorage, path: string): Page | BrainError {
  const file = readFile(sql, path);
  if (!file) return brainError("page_not_found", `No page at ${path}.`);
  return { path, title: pageTitle(path, file.body), summary: pageSummary(file.body), updated_at: file.updated_at, body: file.body, links: parseWikilinks(file.body), linked_from: linkedFrom(sql, path) };
}

function save(sql: SqlStorage, path: string, body: string, now: string, actor: string): WritePageResult | BrainError {
  const tidy = tidyBody(body);
  if (tidy.length > MAX_PAGE_CHARS) return brainError("invalid_input", `${path} would be ${tidy.length} characters, over ${MAX_PAGE_CHARS}. Split it into linked pages.`);
  const created = !readFile(sql, path);
  if (created && pageCount(sql) >= MAX_PAGES) return brainError("vault_full", `The vault has ${MAX_PAGES} pages, the most it holds.`);
  writeFile(sql, path, tidy, now, actor);
  rebuildLinks(sql);
  return { path, created };
}

/** MEMORY.md and LEARNER.md give page_protected, over MAX_PAGE_CHARS gives invalid_input, a new page past MAX_PAGES gives vault_full. Rebuilds links. */
export function writePage(sql: SqlStorage, { path, body }: WritePageInput, now: string, actor: string): WritePageResult | BrainError {
  if (path === MEMORY_MD) return brainError("page_protected", `${MEMORY_MD} is written by brain.remember.`);
  if (path === LEARNER_MD) return brainError("page_protected", `${LEARNER_MD} is rebuilt from the profile and goals. Change them with brain.setProfile and brain.setGoal.`);
  return save(sql, path, body, now, actor);
}

export function renderPage(page: Page): string {
  const meta = [`${page.path}, updated ${londonDate(page.updated_at)}`, page.linked_from.length ? `Linked from: ${page.linked_from.join(", ")}` : ""].filter(Boolean).join("\n");
  return `${meta}\n\n${page.body.trimEnd()}`;
}
