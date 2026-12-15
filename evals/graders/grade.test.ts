import { describe, expect, it } from "vitest";
import { scriptedCall } from "../harness/scripted.ts";
import { loadRubric } from "../judge/judge.ts";
import { gradeRun } from "./grade.ts";
import { scenario } from "./scenarios.ts";
import { fakeRecord } from "./testing.ts";

const judgeSetup = (verdicts = {}) => ({ call: scriptedCall({ scenario: "S13", mut: [], learner: [], judge: verdicts }), rubric: loadRubric(), model: "fake-judge" });
const answer = "The KV cache stores each token's keys and values so attention doesn't recompute them, trading memory for speed. ".repeat(3);

describe("gradeRun", () => {
  it("passes a run only when every check passes, judge included", async () => {
    const r = fakeRecord([{ learner: "I've got 5 minutes, just explain KV cache." }, { assistant: answer }], { scenario: "S13" });
    const graded = await gradeRun(r, scenario("S13")!, judgeSetup());
    expect(graded.checks.map((c) => [c.id, c.pass])).toEqual([
      ["S13.no-saves", true],
      ["S13.explains-straight-away", true],
      ["S13.no-discovery-interview", true],
      ["S13.concise-answer", true],
    ]);
    expect(graded.pass).toBe(true);
    expect(graded.tokens.judge.input).toBeGreaterThan(0);
  });

  it("fails the run and adds an excerpt when one check fails", async () => {
    const r = fakeRecord([{ learner: "Explain KV cache" }, { assistant: answer }, { brain: "remember" }], { scenario: "S13" });
    const graded = await gradeRun(r, scenario("S13")!, judgeSetup());
    expect(graded.pass).toBe(false);
    expect(graded.checks[0]).toMatchObject({ id: "S13.no-saves", pass: false, excerpt: expect.stringContaining("[assistant]") });
  });

  it("fails a judge check whose quotes aren't in the transcript", async () => {
    const r = fakeRecord([{ learner: "Explain KV cache" }, { assistant: answer }], { scenario: "S13" });
    const graded = await gradeRun(r, scenario("S13")!, judgeSetup({ "S13.concise-answer": { score: 5, pass: true, evidence: [{ quote: "words nobody said" }], reasoning: "Fine." } }));
    expect(graded.checks.at(-1)).toMatchObject({ pass: false, score: 5 });
  });

  it("marks every check not run when the harness failed", async () => {
    const graded = await gradeRun(fakeRecord([], { scenario: "S7", seed_errors: ["course: no step"] }), scenario("S7")!, judgeSetup());
    expect(graded.pass).toBe(false);
    expect(graded.error).toContain("no step");
    expect(graded.checks.every((c) => c.not_run)).toBe(true);
  });
});
