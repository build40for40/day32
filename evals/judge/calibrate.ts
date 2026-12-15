import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { anthropicCall, DEFAULT_MODELS, type ModelCall } from "../harness/models.ts";
import { scriptedCall } from "../harness/scripted.ts";
import { judge, loadRubric, type Judgement, type Rubric } from "./judge.ts";

export interface CalibrationItem {
  id: string;
  criterion: string;
  labelled_by: string;
  label: { pass: boolean; score: number };
  notes: string;
  transcript: string;
}

export interface CalibrationRow {
  id: string;
  criterion: string;
  label: { pass: boolean; score: number };
  judge: { pass: boolean; score: number; error?: string };
  agrees: boolean;
}

export interface CalibrationSummary {
  items: number;
  agreement: number;
  mean_score_gap: number;
  draft_labels: number;
  rows: CalibrationRow[];
}

export const DRAFT_WARNING =
  "These labels were drafted by Claude (labelled_by: claude-draft). Until a person has checked every label, this agreement figure says how often the judge agrees with another model, not with a human.";

export const CALIBRATION_DIR = fileURLToPath(new URL("./calibration/", import.meta.url));

export function loadCalibration(dir = CALIBRATION_DIR): CalibrationItem[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")) as CalibrationItem);
}

export function summarise(items: CalibrationItem[], judgements: Judgement[]): CalibrationSummary {
  const rows = items.map((item, i) => {
    const j = judgements[i];
    return { id: item.id, criterion: item.criterion, label: item.label, judge: { pass: j.pass, score: j.score, ...(j.error ? { error: j.error } : {}) }, agrees: j.pass === item.label.pass };
  });
  const n = rows.length || 1;
  return {
    items: rows.length,
    agreement: rows.filter((r) => r.agrees).length / n,
    mean_score_gap: rows.reduce((sum, r) => sum + Math.abs(r.judge.score - r.label.score), 0) / n,
    draft_labels: items.filter((item) => item.labelled_by === "claude-draft").length,
    rows,
  };
}

export async function calibrate(call: ModelCall, rubric: Rubric, items: CalibrationItem[], model: string): Promise<CalibrationSummary> {
  const judgements: Judgement[] = [];
  for (const item of items) judgements.push(await judge(call, rubric, item.criterion, item.transcript, model));
  return summarise(items, judgements);
}

export function renderSummary(summary: CalibrationSummary): string {
  const lines = summary.rows.map((r) => `${r.agrees ? "agree   " : "DISAGREE"}  ${r.id.padEnd(24)} label ${r.label.pass ? "pass" : "fail"} ${r.label.score}  judge ${r.judge.pass ? "pass" : "fail"} ${r.judge.score}${r.judge.error ? `  (${r.judge.error})` : ""}`);
  lines.push("", `Agreement on pass or fail: ${Math.round(summary.agreement * 100)}% of ${summary.items}. Mean score gap: ${summary.mean_score_gap.toFixed(2)}.`);
  if (summary.draft_labels) lines.push("", `WARNING: ${summary.draft_labels} of ${summary.items} labels need a human pass. ${DRAFT_WARNING}`);
  return lines.join("\n");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { values } = parseArgs({ options: { "dry-run": { type: "boolean", default: false } } });
  const key = process.env.ANTHROPIC_API_KEY?.trim();
  if (!values["dry-run"] && !key) {
    console.log("Judge calibration skipped: no ANTHROPIC_API_KEY. Use --dry-run to check the command without one.");
    process.exit(0);
  }
  const items = loadCalibration();
  const model = process.env.EVAL_JUDGE_MODEL || DEFAULT_MODELS.judge;
  const summary = await calibrate(values["dry-run"] ? scriptedCall(undefined) : anthropicCall(key!), loadRubric(), items, model);
  const dir = fileURLToPath(new URL(`../reports/judge-calibration${values["dry-run"] ? "-dry-run" : ""}/`, import.meta.url));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "latest.json"), `${JSON.stringify({ model, dry_run: values["dry-run"], warning: summary.draft_labels ? DRAFT_WARNING : null, ...summary }, null, 2)}\n`);
  if (values["dry-run"]) console.log("Dry run: the judge's answers are canned, so the agreement below only shows the command works.\n");
  console.log(renderSummary(summary));
}
