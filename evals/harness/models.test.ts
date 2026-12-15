import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { addUsage, textOf, usageOf } from "./models.ts";

const message = {
  content: [
    { type: "thinking", thinking: "" },
    { type: "text", text: "One" },
    { type: "tool_use", id: "t", name: "x", input: {} },
    { type: "text", text: "Two" },
  ],
  usage: { input_tokens: 10, output_tokens: 5, cache_creation_input_tokens: 3, cache_read_input_tokens: 2 },
} as unknown as Anthropic.Message;

describe("usage and text", () => {
  it("counts cached input with fresh input", () => {
    expect(usageOf(message)).toEqual({ input: 15, output: 5 });
    expect(addUsage({ input: 1, output: 1 }, { input: 2, output: 3 })).toEqual({ input: 3, output: 4 });
  });

  it("joins only the text blocks", () => {
    expect(textOf(message)).toBe("One\nTwo");
  });
});
