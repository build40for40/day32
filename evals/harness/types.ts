export interface HiddenFact {
  fact: string;
  reveal_when: string;
}

export interface Persona {
  id: string;
  scenario: string;
  vault?: string;
  persona_card: string;
  opening_message: string;
  hidden_facts: HiddenFact[];
  behaviour_rules: string[];
  max_turns: number;
}

export interface SeedItem {
  at?: string;
  [field: string]: unknown;
}

export interface SeedCourse extends SeedItem {
  legacy?: boolean;
  goal?: string;
  done?: { title: string; date: string; summary?: string; minutes?: number }[];
}

export interface Vault {
  clock: string;
  profile?: SeedItem;
  goals?: (SeedItem & { key?: string })[];
  courses?: SeedCourse[];
  sessions?: SeedItem[];
  checks?: SeedItem[];
  reflections?: SeedItem[];
  pages?: (SeedItem & { path: string; body: string })[];
}

export interface Snapshot {
  tables: Record<string, Record<string, unknown>[]>;
}

export type Speaker = "learner" | "assistant";

export interface Message {
  seq: number;
  turn: number;
  role: Speaker;
  text: string;
}

export interface ToolCall {
  seq: number;
  turn: number;
  name: string;
  args: Record<string, unknown>;
  text: string;
  is_error: boolean;
  data?: unknown;
}

export interface BrainCall {
  seq: number;
  method: string;
  input: unknown;
  ok: boolean;
  error?: string;
  result?: unknown;
}

export interface Usage {
  input: number;
  output: number;
}

export type Role = "mut" | "learner" | "judge";

export type EndReason = "learner" | "max_turns" | "error" | "not_started";

export interface RunRecord {
  scenario: string;
  persona: string;
  run: number;
  secrets: string[];
  seed_errors: string[];
  transcript: Message[];
  tool_calls: ToolCall[];
  brain_calls: BrainCall[];
  skills_loaded: string[];
  vault_before: Snapshot;
  vault_after: Snapshot;
  turns: number;
  ended_by: EndReason;
  notes: string[];
  error?: string;
  tokens: Record<"mut" | "learner", Usage>;
  models: Record<"mut" | "learner", string>;
}

export interface Settings {
  mode: "live" | "dry-run";
  runs: number;
  scenarios: string[] | null;
  concurrency: number;
  models: Record<Role, string>;
  max_tool_rounds: number;
}

export interface ScriptedTurn {
  content: ({ type: "text"; text: string } | { type: "tool_use"; name: string; input: Record<string, unknown> })[];
  stop_reason?: string;
}

export interface Verdict {
  score: number;
  pass: boolean;
  evidence: { quote: string; speaker?: string }[];
  reasoning: string;
}

export interface DryRunScript {
  scenario: string;
  mut: ScriptedTurn[];
  learner: string[];
  judge?: Record<string, Verdict>;
}

export interface Suite {
  personas: Persona[];
  vaults: Record<string, Vault>;
  dry_run: Record<string, DryRunScript>;
}

export const emptySnapshot = (): Snapshot => ({ tables: {} });
export const zeroUsage = (): Usage => ({ input: 0, output: 0 });
