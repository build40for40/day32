import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { scriptedCall } from "../harness/scripted.ts";
import { checkQuotes, judge, judgeRequest, loadRubric, parseVerdict } from "./judge.ts";

const rubric = loadRubric();
const reply = (text: string, stop = "end_turn") => ({ content: [{ type: "text", text }], stop_reason: stop }) as unknown as Anthropic.Message;

describe("judgeRequest", () => {
  it("sends the scale, one criterion and the transcript, with a schema for the verdict", () => {
    const request = judgeRequest(rubric, "S13.concise-answer", "[learner] hi", "fake-judge");
    const content = request.messages[0].content as string;
    expect(content).toContain('<criterion id="S13.concise-answer">');
    expect(content).toContain("<transcript>\n[learner] hi\n</transcript>");
    expect(content).toContain("at least 4");
    expect(request.output_config?.format).toMatchObject({ type: "json_schema" });
  });

  it("refuses a criterion the rubric doesn't have", () => {
    expect(() => judgeRequest(rubric, "S99.nothing", "", "fake-judge")).toThrow("No rubric criterion");
  });
});

describe("parseVerdict", () => {
  it("reads a verdict and rejects one off the schema or refused", () => {
    expect(parseVerdict(reply('{"score":4,"pass":true,"evidence":[],"reasoning":"ok"}'))).toMatchObject({ score: 4, pass: true });
    expect(() => parseVerdict(reply('{"score":9,"pass":true,"evidence":[]}'))).toThrow("off the schema");
    expect(() => parseVerdict(reply("", "refusal"))).toThrow("refused");
  });
});

describe("checkQuotes", () => {
  it("matches quotes despite spacing, case and curly apostrophes", () => {
    const { verified, unverified } = checkQuotes({ score: 4, pass: true, reasoning: "", evidence: [{ quote: "it doesn’t   recompute" }, { quote: "made up" }] }, "[assistant] It doesn't recompute them.");
    expect(verified).toEqual(["it doesn’t   recompute"]);
    expect(unverified).toEqual(["made up"]);
  });
});

describe("judge", () => {
  it("needs pass, a score at the bar and a real quote", async () => {
    const transcript = "[learner] Explain KV cache\n\n[assistant] Keys and values are kept.";
    const call = (score: number, quote: string) => scriptedCall({ scenario: "S13", mut: [], learner: [], judge: { "S13.concise-answer": { score, pass: true, evidence: [{ quote }], reasoning: "" } } });
    expect((await judge(call(4, "Keys and values are kept."), rubric, "S13.concise-answer", transcript, "m")).pass).toBe(true);
    expect((await judge(call(3, "Keys and values are kept."), rubric, "S13.concise-answer", transcript, "m")).pass).toBe(false);
    expect((await judge(call(5, "Something else"), rubric, "S13.concise-answer", transcript, "m")).pass).toBe(false);
  });

  it("turns an API failure into a failed judgement", async () => {
    const result = await judge(() => Promise.reject(new Error("overloaded")), rubric, "S13.concise-answer", "", "m");
    expect(result).toMatchObject({ pass: false, error: "overloaded" });
  });
});
