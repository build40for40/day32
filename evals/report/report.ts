import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { CheckResult, GradedRun } from "../graders/grade.ts";
import type { Scenario } from "../graders/scenarios.ts";
import type { Usage } from "../harness/types.ts";

export type ReportMode = "live" | "dry-run" | "skipped";

export interface CheckReport {
  id: string;
  kind: string;
  description: string;
  requirements: string[];
  passes: number;
  runs: number;
  pass_rate: number;
  failures: { run: number; evidence: string; excerpt?: string }[];
}

export interface RunTokens {
  run: number;
  mut: Usage;
  learner: Usage;
  judge: Usage;
  total: Usage;
}

export interface ScenarioReport {
  id: string;
  title: string;
  requirements: string[];
  threshold: number;
  runs: number;
  passed_runs: number;
  pass_rate: number;
  meets_threshold: boolean;
  errors: string[];
  checks: CheckReport[];
  tokens: { per_run: RunTokens[]; total: Usage };
}

export interface ScenarioChange {
  id: string;
  before: number | null;
  after: number;
  delta: number | null;
}

export interface Layer2Report {
  layer: "layer2";
  run_id: string;
  mode: ReportMode;
  reason?: string;
  started_at: string;
  finished_at: string;
  pearl_ref: string;
  evals_ref: string;
  models: Record<string, string>;
  runs_per_scenario: number;
  scenarios: ScenarioReport[];
  tokens: { mut: Usage; learner: Usage; judge: Usage; total: Usage };
  change: { from_run_id: string; scenarios: ScenarioChange[] } | null;
  thresholds_met: boolean;
}

export interface ReportInput {
  runId: string;
  mode: Exclude<ReportMode, "skipped">;
  startedAt: string;
  finishedAt: string;
  pearlRef: string;
  evalsRef: string;
  models: Record<string, string>;
  runs: number;
  scenarios: Scenario[];
  graded: GradedRun[];
  failures: { scenario: string; error: string }[];
  previous: Layer2Report | null;
}

const add = (a: Usage, b: Usage): Usage => ({ input: a.input + b.input, output: a.output + b.output });
const zero = (): Usage => ({ input: 0, output: 0 });
const rate = (passes: number, runs: number) => (runs ? passes / runs : 0);

function checkReport(id: string, results: { run: number; check: CheckResult }[]): CheckReport {
  const first = results[0].check;
  const passes = results.filter((r) => r.check.pass).length;
  return {
    id,
    kind: first.kind,
    description: first.description,
    requirements: first.requirements,
    passes,
    runs: results.length,
    pass_rate: rate(passes, results.length),
    failures: results.filter((r) => !r.check.pass).map((r) => ({ run: r.run, evidence: r.check.evidence, ...(r.check.excerpt ? { excerpt: r.check.excerpt } : {}) })),
  };
}

function scenarioReport(scenario: Scenario, graded: GradedRun[], failures: { scenario: string; error: string }[]): ScenarioReport {
  const runs = graded.filter((g) => g.scenario === scenario.id).sort((a, b) => a.run - b.run);
  const passed = runs.filter((g) => g.pass).length;
  const perRun = runs.map((g) => ({ run: g.run, ...g.tokens, total: add(add(g.tokens.mut, g.tokens.learner), g.tokens.judge) }));
  const errors = [...runs.filter((g) => g.error).map((g) => `Run ${g.run}: ${g.error}`), ...failures.filter((f) => f.scenario === scenario.id).map((f) => f.error)];
  const checks = scenario.checks
    .map((c) => ({ id: c.id, results: runs.flatMap((g) => g.checks.filter((x) => x.id === c.id).map((check) => ({ run: g.run, check }))) }))
    .filter((c) => c.results.length > 0)
    .map((c) => checkReport(c.id, c.results));
  const pass_rate = rate(passed, runs.length);
  return {
    id: scenario.id,
    title: scenario.title,
    requirements: [...new Set(scenario.checks.flatMap((c) => c.requirements))],
    threshold: scenario.threshold,
    runs: runs.length,
    passed_runs: passed,
    pass_rate,
    meets_threshold: runs.length > 0 && pass_rate >= scenario.threshold,
    errors,
    checks,
    tokens: { per_run: perRun, total: perRun.reduce((sum, r) => add(sum, r.total), zero()) },
  };
}

export function changeFrom(previous: Layer2Report | null, scenarios: ScenarioReport[]): Layer2Report["change"] {
  if (!previous || previous.mode === "skipped") return null;
  const before = new Map(previous.scenarios.map((s) => [s.id, s.pass_rate]));
  return {
    from_run_id: previous.run_id,
    scenarios: scenarios.map((s) => {
      const was = before.get(s.id) ?? null;
      return { id: s.id, before: was, after: s.pass_rate, delta: was === null ? null : s.pass_rate - was };
    }),
  };
}

export function buildReport(input: ReportInput): Layer2Report {
  const ran = new Set([...input.graded.map((g) => g.scenario), ...input.failures.map((f) => f.scenario)]);
  const scenarios = input.scenarios.filter((s) => ran.has(s.id)).map((s) => scenarioReport(s, input.graded, input.failures));
  const sum = (key: "mut" | "learner" | "judge") => input.graded.reduce((total, g) => add(total, g.tokens[key]), zero());
  const tokens = { mut: sum("mut"), learner: sum("learner"), judge: sum("judge"), total: zero() };
  tokens.total = add(add(tokens.mut, tokens.learner), tokens.judge);
  return {
    layer: "layer2",
    run_id: input.runId,
    mode: input.mode,
    started_at: input.startedAt,
    finished_at: input.finishedAt,
    pearl_ref: input.pearlRef,
    evals_ref: input.evalsRef,
    models: input.models,
    runs_per_scenario: input.runs,
    scenarios,
    tokens,
    change: changeFrom(input.previous, scenarios),
    thresholds_met: scenarios.length > 0 && scenarios.every((s) => s.meets_threshold),
  };
}

export function skippedReport({ runId, at, reason, pearlRef, evalsRef }: { runId: string; at: string; reason: string; pearlRef: string; evalsRef: string }): Layer2Report {
  return {
    layer: "layer2",
    run_id: runId,
    mode: "skipped",
    reason,
    started_at: at,
    finished_at: at,
    pearl_ref: pearlRef,
    evals_ref: evalsRef,
    models: {},
    runs_per_scenario: 0,
    scenarios: [],
    tokens: { mut: zero(), learner: zero(), judge: zero(), total: zero() },
    change: null,
    thresholds_met: true,
  };
}

/** Scenarios below their threshold, as lines for the CI log. */
export const thresholdFailures = (report: Layer2Report): string[] =>
  report.scenarios.filter((s) => !s.meets_threshold).map((s) => `${s.id} ${s.title}: ${pct(s.pass_rate)} of ${s.runs} runs passed, needs ${pct(s.threshold)}`);

const pct = (value: number) => `${Math.round(value * 100)}%`;
const signed = (delta: number | null) => (delta === null ? "new" : delta === 0 ? "same" : `${delta > 0 ? "+" : ""}${Math.round(delta * 100)} pts`);
const tok = (u: Usage) => `${u.input.toLocaleString("en-GB")} in, ${u.output.toLocaleString("en-GB")} out`;
const cell = (text: string) => text.replace(/\|/g, "\\|").replace(/\n/g, " ");

export function renderMarkdown(report: Layer2Report, requirements: Record<string, string> = {}): string {
  const lines = [`# Pearl behavioural evals: ${report.run_id}`, ""];
  if (report.mode === "skipped") return [...lines, `Skipped: ${report.reason ?? "no reason given"}.`, ""].join("\n");
  lines.push(
    `- **Mode:** ${report.mode}`,
    `- **Pearl ref:** ${report.pearl_ref}`,
    `- **Evals ref:** ${report.evals_ref}`,
    `- **Models:** ${Object.entries(report.models)
      .map(([role, model]) => `${role} ${model}`)
      .join(", ")}`,
    `- **Runs per scenario:** ${report.runs_per_scenario}`,
    `- **Tokens:** ${tok(report.tokens.total)} (model under test ${tok(report.tokens.mut)}, learner ${tok(report.tokens.learner)}, judge ${tok(report.tokens.judge)})`,
    `- **Change from:** ${report.change?.from_run_id ?? "no earlier run"}`,
    `- **Thresholds met:** ${report.thresholds_met ? "yes" : "no"}`,
    "",
    "| Scenario | Pass rate | Threshold | Change | Tokens | Status |",
    "| --- | --- | --- | --- | --- | --- |",
  );
  const change = new Map(report.change?.scenarios.map((c) => [c.id, c.delta]) ?? []);
  for (const s of report.scenarios)
    lines.push(`| ${s.id} ${cell(s.title)} | ${s.passed_runs}/${s.runs} (${pct(s.pass_rate)}) | ${pct(s.threshold)} | ${report.change ? signed(change.get(s.id) ?? null) : "n/a"} | ${tok(s.tokens.total)} | ${s.meets_threshold ? "pass" : "below"} |`);
  for (const s of report.scenarios) {
    lines.push("", `## ${s.id} ${s.title}`, "", `${s.passed_runs} of ${s.runs} runs passed (${pct(s.pass_rate)}), threshold ${pct(s.threshold)}. Requirements: ${s.requirements.join(", ")}.`, "");
    for (const error of s.errors) lines.push(`- **Harness error:** ${error}`);
    if (s.errors.length) lines.push("");
    lines.push("| Check | Kind | Requirements | Passed |", "| --- | --- | --- | --- |");
    for (const c of s.checks) lines.push(`| ${c.id}: ${cell(c.description)} | ${c.kind} | ${c.requirements.join(", ")} | ${c.passes}/${c.runs} |`);
    const failing = s.checks.filter((c) => c.failures.length && !c.failures.every((f) => f.evidence.startsWith("Not run")));
    if (failing.length) lines.push("", "### Failures", "");
    for (const c of failing) {
      const covers = c.requirements.map((id) => (requirements[id] ? `${id} (${requirements[id]})` : id)).join("; ");
      lines.push(`- **${c.id}** covers ${covers}`);
      for (const f of c.failures.slice(0, 3)) {
        lines.push(`  - Run ${f.run}: ${f.evidence}`);
        if (f.excerpt) lines.push("", "    ```text", ...f.excerpt.split("\n").map((l) => `    ${l}`), "    ```", "");
      }
      if (c.failures.length > 3) lines.push(`  - And ${c.failures.length - 3} more runs.`);
    }
    lines.push("", "| Run | Model under test | Learner | Judge |", "| --- | --- | --- | --- |");
    for (const t of s.tokens.per_run) lines.push(`| ${t.run} | ${tok(t.mut)} | ${tok(t.learner)} | ${tok(t.judge)} |`);
  }
  return [...lines, ""].join("\n");
}

export function readLatest(dir: string): Layer2Report | null {
  const path = join(dir, "latest.json");
  return existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as Layer2Report) : null;
}

/** Writes the run's JSON and markdown, and makes it latest.json unless it was skipped. */
export function writeReport(dir: string, report: Layer2Report, requirements: Record<string, string> = {}): { json: string; md: string } {
  mkdirSync(dir, { recursive: true });
  const json = join(dir, `${report.run_id}.json`);
  const md = join(dir, `${report.run_id}.md`);
  writeFileSync(json, `${JSON.stringify(report, null, 2)}\n`);
  writeFileSync(md, renderMarkdown(report, requirements));
  if (report.mode !== "skipped") writeFileSync(join(dir, "latest.json"), `${JSON.stringify(report, null, 2)}\n`);
  return { json, md };
}
