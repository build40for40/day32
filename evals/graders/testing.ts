import { emptySnapshot, zeroUsage, type BrainCall, type Message, type RunRecord, type Snapshot, type ToolCall } from "../harness/types.ts";

type Entry = { learner: string } | { assistant: string } | { tool: string; args?: Record<string, unknown>; text?: string; data?: unknown } | { brain: string; input?: unknown; ok?: boolean };

/** A fake run built from a script of messages, tool calls and brain calls, numbered in order like a real run. */
export function fakeRecord(entries: Entry[], extra: Partial<RunRecord> = {}): RunRecord {
  const transcript: Message[] = [];
  const tool_calls: ToolCall[] = [];
  const brain_calls: BrainCall[] = [];
  let turn = 0;
  entries.forEach((entry, i) => {
    const seq = i + 1;
    if ("learner" in entry) transcript.push({ seq, turn: ++turn, role: "learner", text: entry.learner });
    else if ("assistant" in entry) transcript.push({ seq, turn, role: "assistant", text: entry.assistant });
    else if ("tool" in entry) tool_calls.push({ seq, turn, name: entry.tool, args: entry.args ?? {}, text: entry.text ?? "", is_error: false, ...(entry.data ? { data: entry.data } : {}) });
    else brain_calls.push({ seq, method: entry.brain, input: entry.input ?? {}, ok: entry.ok ?? true });
  });
  return {
    scenario: "S0",
    persona: "S0-fake",
    run: 1,
    secrets: [],
    seed_errors: [],
    transcript,
    tool_calls,
    brain_calls,
    skills_loaded: [],
    vault_before: emptySnapshot(),
    vault_after: emptySnapshot(),
    turns: turn,
    ended_by: "learner",
    notes: [],
    tokens: { mut: zeroUsage(), learner: zeroUsage() },
    models: { mut: "fake-mut", learner: "fake-learner" },
    ...extra,
  };
}

export const snap = (tables: Snapshot["tables"]): Snapshot => ({ tables });

/** A phased course row as the courses table holds it, with JSON columns already parsed. */
export function courseRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { id: "co_fake000001", goal_id: "gl_fake000001", title: "Fake course", notes: "", status: "active", start_date: "2026-12-01", target_end_date: null, horizon_weeks: 6, phases: [], steps: [], ...overrides };
}
