import type { ModelCall } from "../harness/models.ts";
import { zeroUsage, type EndReason, type RunRecord, type Usage } from "../harness/types.ts";
import { judge, type Rubric } from "../judge/judge.ts";
import { excerptAround, renderTranscript } from "./record.ts";
import type { CheckKind, Scenario } from "./scenarios.ts";

export interface CheckResult {
  id: string;
  kind: CheckKind;
  requirements: string[];
  description: string;
  pass: boolean;
  evidence: string;
  excerpt?: string;
  score?: number;
  not_run?: boolean;
}

export interface GradedRun {
  scenario: string;
  run: number;
  pass: boolean;
  error?: string;
  turns: number;
  ended_by: EndReason;
  notes: string[];
  checks: CheckResult[];
  tokens: { mut: Usage; learner: Usage; judge: Usage };
}

export interface JudgeSetup {
  call: ModelCall;
  rubric: Rubric;
  model: string;
}

const harnessError = (record: RunRecord): string | undefined =>
  record.seed_errors.length ? `Seeding failed: ${record.seed_errors.join(" | ")}` : record.error;

/** Grades one run: code and transcript checks first, then the judge for anything qualitative. A run passes when every check does. */
export async function gradeRun(record: RunRecord, scenario: Scenario, judgeSetup: JudgeSetup): Promise<GradedRun> {
  const tokens = { mut: { ...record.tokens.mut }, learner: { ...record.tokens.learner }, judge: zeroUsage() };
  const base = { scenario: scenario.id, run: record.run, turns: record.turns, ended_by: record.ended_by, notes: record.notes, tokens };
  const error = harnessError(record);
  if (error) {
    const checks = scenario.checks.map((c) => ({ id: c.id, kind: c.kind, requirements: c.requirements, description: c.description, pass: false, evidence: "Not run: the harness hit an error first.", not_run: true }));
    return { ...base, pass: false, error, checks };
  }
  const transcript = renderTranscript(record);
  const checks: CheckResult[] = [];
  for (const check of scenario.checks) {
    const head = { id: check.id, kind: check.kind, requirements: check.requirements, description: check.description };
    if (check.kind === "judge") {
      const judged = await judge(judgeSetup.call, judgeSetup.rubric, check.id, transcript, judgeSetup.model);
      tokens.judge.input += judged.usage.input;
      tokens.judge.output += judged.usage.output;
      const evidence = judged.error
        ? `Judge error: ${judged.error}`
        : `Score ${judged.score}/5. ${judged.verdict.reasoning}${judged.verified.length ? ` Quotes: ${judged.verified.map((q) => `"${q}"`).join(" ")}` : " No quote from the judge was found in the transcript."}`;
      checks.push({ ...head, pass: judged.pass, evidence, score: judged.score, ...(judged.pass ? {} : { excerpt: judged.verified[0] ?? excerptAround(record, Number.POSITIVE_INFINITY) }) });
      continue;
    }
    try {
      const outcome = check.grade!(record);
      checks.push({ ...head, pass: outcome.pass, evidence: outcome.evidence, ...(outcome.pass ? {} : { excerpt: excerptAround(record, outcome.seq ?? Number.POSITIVE_INFINITY) }) });
    } catch (e) {
      checks.push({ ...head, pass: false, evidence: `The check threw: ${e instanceof Error ? e.message : String(e)}` });
    }
  }
  return { ...base, pass: checks.every((c) => c.pass), checks };
}
