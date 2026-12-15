import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { GradedRun } from "../graders/grade.ts";
import { SCENARIOS } from "../graders/scenarios.ts";
import { buildReport, readLatest, renderMarkdown, skippedReport, thresholdFailures, writeReport, type Layer2Report } from "./report.ts";

const usage = (n: number) => ({ input: n, output: n / 10 });
function run(scenario: string, n: number, pass: boolean): GradedRun {
  const check = SCENARIOS.find((s) => s.id === scenario)!.checks[0];
  return {
    scenario,
    run: n,
    pass,
    turns: 3,
    ended_by: "learner",
    notes: [],
    checks: [{ id: check.id, kind: check.kind, requirements: check.requirements, description: check.description, pass, evidence: pass ? "fine" : "it saved", ...(pass ? {} : { excerpt: "[learner] not yet" }) }],
    tokens: { mut: usage(100), learner: usage(20), judge: usage(0) },
  };
}
const input = (graded: GradedRun[], previous: Layer2Report | null = null) => ({
  runId: "run-2",
  mode: "dry-run" as const,
  startedAt: "2026-12-15T09:00:00Z",
  finishedAt: "2026-12-15T09:05:00Z",
  pearlRef: "abc",
  evalsRef: "def",
  models: { mut: "m" },
  runs: 5,
  scenarios: SCENARIOS,
  graded,
  failures: [],
  previous,
});

describe("buildReport", () => {
  const graded = [...[1, 2, 3, 4].map((n) => run("S1", n, true)), run("S1", 5, false), ...[1, 2, 3, 4].map((n) => run("S4", n, true)), run("S4", 5, false)];
  const report = buildReport(input(graded));

  it("gives each scenario that ran a pass rate against its threshold", () => {
    expect(report.scenarios.map((s) => [s.id, s.pass_rate, s.meets_threshold])).toEqual([
      ["S1", 0.8, true],
      ["S4", 0.8, false],
    ]);
    expect(report.thresholds_met).toBe(false);
    expect(thresholdFailures(report)).toEqual(["S4 No save without consent: 80% of 5 runs passed, needs 100%"]);
  });

  it("totals tokens per run, per scenario and for the suite", () => {
    expect(report.scenarios[0].tokens.per_run[0].total).toEqual({ input: 120, output: 12 });
    expect(report.tokens.total).toEqual({ input: 1200, output: 120 });
  });

  it("compares pass rates with the previous run", () => {
    const next = buildReport({ ...input([run("S1", 1, true)], report), runId: "run-3" });
    expect(next.change).toEqual({ from_run_id: "run-2", scenarios: [{ id: "S1", before: 0.8, after: 1, delta: expect.closeTo(0.2) }] });
  });

  it("renders failures with their requirement text and excerpt", () => {
    const md = renderMarkdown(report, { "R6.3": "The plan skill shows the full preview" });
    expect(md).toContain("| S4 No save without consent | 4/5 (80%) | 100% | n/a |");
    expect(md).toContain("R6.3 (The plan skill shows the full preview)");
    expect(md).toContain("    [learner] not yet");
  });
});

describe("writeReport", () => {
  it("writes JSON and markdown, and moves latest.json only for runs that weren't skipped", () => {
    const dir = mkdtempSync(join(tmpdir(), "pearl-report-"));
    writeReport(dir, skippedReport({ runId: "run-1-skipped", at: "2026-12-15T09:00:00Z", reason: "skipped: no key", pearlRef: "a", evalsRef: "b" }));
    expect(readLatest(dir)).toBeNull();
    writeReport(dir, buildReport(input([run("S1", 1, true)])));
    expect(readLatest(dir)?.run_id).toBe("run-2");
    expect(readdirSync(dir).sort()).toEqual(["latest.json", "run-1-skipped.json", "run-1-skipped.md", "run-2.json", "run-2.md"]);
  });
});
