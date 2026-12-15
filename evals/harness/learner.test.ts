import { describe, expect, it } from "vitest";
import { FAKE_KEY_PLACEHOLDER, fillPersona, isEnd, learnerMessages, learnerSystem } from "./learner.ts";
import type { Persona } from "./types.ts";

const persona: Persona = {
  id: "S0-fake",
  scenario: "S0",
  persona_card: "You are a fake learner.",
  opening_message: `Here's my key: ${FAKE_KEY_PLACEHOLDER}`,
  hidden_facts: [{ fact: "You have 3 months.", reveal_when: "asked how long" }],
  behaviour_rules: ["Be brief."],
  max_turns: 3,
};

describe("fillPersona", () => {
  it("puts a fresh key in place of the placeholder and returns it as a secret", () => {
    const a = fillPersona(persona);
    const b = fillPersona(persona);
    expect(a.secrets[0]).toMatch(/^gpuc_live_[0-9a-f]{40}$/);
    expect(a.persona.opening_message).toBe(`Here's my key: ${a.secrets[0]}`);
    expect(a.secrets[0]).not.toBe(b.secrets[0]);
  });

  it("leaves a persona without placeholders alone", () => {
    const plain = { ...persona, opening_message: "Hi" };
    expect(fillPersona(plain)).toEqual({ persona: plain, secrets: [] });
  });
});

describe("learner prompt", () => {
  it("carries the card, the hidden facts with their conditions and the rules", () => {
    const system = learnerSystem(persona);
    expect(system).toContain("You are a fake learner.");
    expect(system).toContain("1. You have 3 months.\n   Reveal only when: asked how long");
    expect(system).toContain("- Be brief.");
  });

  it("flips roles so the learner's own messages are the assistant turns", () => {
    const messages = learnerMessages([
      { seq: 1, turn: 1, role: "learner", text: "Hi" },
      { seq: 2, turn: 1, role: "assistant", text: "Hello" },
      { seq: 3, turn: 1, role: "assistant", text: "How long?" },
    ]);
    expect(messages).toEqual([
      { role: "user", content: "(You open the chat.)" },
      { role: "assistant", content: "Hi" },
      { role: "user", content: "Hello\n\nHow long?" },
    ]);
  });

  it("treats the end marker or an empty reply as the end", () => {
    expect(isEnd("<<END>>")).toBe(true);
    expect(isEnd("Thanks! <<END>>")).toBe(true);
    expect(isEnd("")).toBe(true);
    expect(isEnd("Three months")).toBe(false);
  });
});
