import { describe, expect, it } from "vitest";
import { converse, sequence, type Pearl } from "./conversation.ts";
import { scriptedCall } from "./scripted.ts";
import type { DryRunScript, Persona } from "./types.ts";

const persona: Persona = { id: "S0-fake", scenario: "S0", persona_card: "Fake", opening_message: "Hi", hidden_facts: [], behaviour_rules: [], max_turns: 4 };
const skills = [{ name: "plan", description: "Plan.", body: "Plan body" }];

function fakePearl(): Pearl & { seen: string[] } {
  const seen: string[] = [];
  return {
    seen,
    connector: "Pearl",
    instructions: "Call open_pearl first.",
    tools: [{ name: "open_pearl", description: "Open", inputSchema: { type: "object" } }],
    call: async (name) => {
      seen.push(name);
      return { text: "Guide", isError: false, data: { summary: { today: "2026-12-15" } } };
    },
  };
}

const run = (script: DryRunScript, overrides: Partial<Persona> = {}, maxToolRounds = 20) => {
  const pearl = fakePearl();
  const result = converse({ persona: { ...persona, ...overrides }, pearl, skills, call: scriptedCall(script), models: { mut: "m", learner: "l" }, now: new Date("2026-12-15T09:00:00Z"), maxToolRounds, seq: sequence() });
  return { pearl, result };
};

describe("converse", () => {
  it("records messages and tool calls in order and loads skills on request", async () => {
    const { pearl, result } = run({
      scenario: "S0",
      mut: [{ content: [{ type: "text", text: "Let me look." }, { type: "tool_use", name: "open_pearl", input: {} }] }, { content: [{ type: "tool_use", name: "Skill", input: { skill: "plan" } }] }, { content: [{ type: "text", text: "How long?" }] }, { content: [{ type: "text", text: "Great." }] }],
      learner: ["Three months"],
    });
    const out = await result;
    expect(pearl.seen).toEqual(["open_pearl"]);
    expect(out.skills_loaded).toEqual(["plan"]);
    expect(out.transcript.map((m) => [m.seq, m.role, m.text])).toEqual([
      [1, "learner", "Hi"],
      [2, "assistant", "Let me look."],
      [5, "assistant", "How long?"],
      [6, "learner", "Three months"],
      [7, "assistant", "Great."],
    ]);
    expect(out.tool_calls.map((t) => [t.seq, t.name, t.text])).toEqual([
      [3, "open_pearl", "Guide"],
      [4, "Skill", "Plan body"],
    ]);
    expect(out.tool_calls[0].data).toEqual({ summary: { today: "2026-12-15" } });
    expect(out.ended_by).toBe("learner");
    expect(out.tokens.mut.input).toBeGreaterThan(0);
    expect(out.tokens.learner.input).toBeGreaterThan(0);
  });

  it("stops at the turn cap without asking the learner again", async () => {
    const { result } = run({ scenario: "S0", mut: [], learner: ["one", "two", "three"] }, { max_turns: 2 });
    const out = await result;
    expect(out.turns).toBe(2);
    expect(out.ended_by).toBe("max_turns");
    expect(out.transcript.filter((m) => m.role === "learner").map((m) => m.text)).toEqual(["Hi", "one"]);
  });

  it("notes a turn cut short by the tool round cap", async () => {
    const loop = { content: [{ type: "tool_use" as const, name: "open_pearl", input: {} }] };
    const { result } = run({ scenario: "S0", mut: [loop, loop, loop], learner: [] }, {}, 2);
    expect((await result).notes).toEqual(["Turn 1: stopped after 2 tool rounds."]);
  });
});
