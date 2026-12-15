import { z } from "zod";

export const MAX_PAGE_CHARS = 20_000;
export const MAX_PATH_CHARS = 120;
/** Up to four folders, names of letters, digits, - and _, ending .md. No dots in a name, so no "..". */
export const PAGE_PATH = /^(?:[A-Za-z0-9][A-Za-z0-9_-]*\/){0,4}[A-Za-z0-9][A-Za-z0-9_-]*\.md$/;

const text = (max: number) => z.string().trim().max(max);

export const pagePath = z
  .string()
  .trim()
  .max(MAX_PATH_CHARS)
  .regex(PAGE_PATH, "Use a path of letters, digits, - and _, at most four folders deep, ending .md, like notes/example.md.");

export const openInput = z.object({});
export const recallInput = z.object({ query: text(200).min(2) });
export const readWikiInput = z.object({ path: pagePath });
export const readPageInput = readWikiInput;
export const rememberInput = z.object({ fact: text(300).min(3) });
export const writePageInput = z.object({
  path: pagePath,
  body: z.string().max(MAX_PAGE_CHARS).refine((body) => body.trim() !== "", "A page needs some text."),
});
export const executeInput = z.object({ code: z.string().trim().min(1).max(20_000) });
export const showScreenInput = z.object({});
export const screenRefreshInput = z.object({});

export type RecallInput = z.infer<typeof recallInput>;
export type WritePageInput = z.infer<typeof writePageInput>;

export interface RecallHit {
  source: "page";
  ref: string;
  text: string;
}
export interface PageSummary {
  path: string;
  title: string;
  summary: string;
  updated_at: string;
}
export interface Page extends PageSummary {
  body: string;
  links: string[];
  linked_from: string[];
}
export interface PageVersion {
  id: number;
  path: string;
  operation: "created" | "modified";
  actor: string;
  at: string;
}
export interface RememberResult {
  saved: boolean;
  line: string;
}
export interface WritePageResult {
  path: string;
  created: boolean;
}
export interface BrainSummary {
  /** YYYY-MM-DD in Europe/London. */
  today: string;
  /** HH:MM in Europe/London. */
  time: string;
  page_count: number;
  /** Newest first. */
  pages: PageSummary[];
  /** Newest last. */
  remembered: string[];
}
export interface ScreenState {
  today: string;
  page_count: number;
}
/** What a tool handler returns: text for the chat, and optional structuredContent. */
export interface ToolReply {
  text: string;
  data?: object;
}

export type BrainErrorCode = "invalid_input" | "page_not_found" | "page_protected" | "vault_full";

export const BRAIN_ERROR_STATUS: Record<BrainErrorCode, number> = {
  invalid_input: 400,
  page_not_found: 404,
  page_protected: 400,
  vault_full: 400,
};

export interface BrainError {
  error: BrainErrorCode;
  message: string;
}

export function brainError(error: BrainErrorCode, message: string): BrainError {
  return { error, message };
}

export function isBrainError(value: unknown): value is BrainError {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const { error, message } = value as Record<string, unknown>;
  return typeof error === "string" && Object.hasOwn(BRAIN_ERROR_STATUS, error) && typeof message === "string";
}

/** A Durable Object stub typed from the class, since generated stub types recurse too deeply on JSON. */
export type Rpc<T> = { [K in keyof T]: T[K] extends (...args: infer A) => infer R ? (...args: A) => Promise<Awaited<R>> : never };
