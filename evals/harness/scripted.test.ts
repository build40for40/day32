import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { LEARNER_END, scriptedCall } from "./scripted.ts";

const params = (content = "hi"): Anthropic.MessageCreateParamsNonStreaming => ({ model: "fake", max_tokens: 10, messages: [{ role: "user", content }] });

describe("scriptedCall", () => {
  it("replays model turns in order, as tool use when they call a tool", async () => {
    const call = scriptedCall({ scenario: "S0", mut: [{ content: [{ type: "tool_use", name: "open_pearl", input: {} }] }, { content: [{ type: "text", text: "Hello" }] }], learner: [] });
    const first = await call("mut", params());
    expect(first.stop_reason).toBe("tool_use");
    expect(first.content[0]).toMatchObject({ type: "tool_use", name: "open_pearl" });
    expect((await call("mut", params())).content[0]).toMatchObject({ type: "text", text: "Hello" });
    expect((await call("mut", params())).stop_reason).toBe("end_turn");
  });

  it("ends the learner once its lines run out, and counts rough tokens", async () => {
    const call = scriptedCall({ scenario: "S0", mut: [], learner: ["Three months"] });
    const reply = await call("learner", params("a".repeat(400)));
    expect(reply.content[0]).toMatchObject({ text: "Three months" });
    expect(reply.usage.input_tokens).toBeGreaterThan(100);
    expect((await call("learner", params())).content[0]).toMatchObject({ text: LEARNER_END });
  });

  it("gives each call to scriptedCall its own queues", async () => {
    const script = { scenario: "S0", mut: [], learner: ["Once"] };
    expect((await scriptedCall(script)("learner", params())).content[0]).toMatchObject({ text: "Once" });
    expect((await scriptedCall(script)("learner", params())).content[0]).toMatchObject({ text: "Once" });
  });
});
