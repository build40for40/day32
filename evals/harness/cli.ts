import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { gradeRun, type GradedRun } from "../graders/grade.ts";
import { scenario as scenarioById, SCENARIOS } from "../graders/scenarios.ts";
import { loadRubric } from "../judge/judge.ts";
import { buildReport, readLatest, skippedReport, thresholdFailures, writeReport } from "../report/report.ts";
import { checkPromptIsolation } from "./isolation.ts";
import { anthropicCall, DEFAULT_MODELS } from "./models.ts";
import { scriptedCall } from "./scripted.ts";
import { loadSuite } from "./suite.ts";
import type { RunRecord, Settings } from "./types.ts";

const evalsDir = fileURLToPath(new URL("..", import.meta.url));
const repoDir = fileURLToPath(new URL("../..", import.meta.url));

const { values } = parseArgs({
  options: {
    "dry-run": { type: "boolean", default: false },
    runs: { type: "string" },
    scenarios: { type: "string" },
    concurrency: { type: "string" },
    enforce: { type: "boolean", default: false },
  },
});

const git = (args: string[]) => spawnSync("git", args, { cwd: repoDir, encoding: "utf8" }).stdout?.trim() || "unknown";
const now = () => new Date().toISOString();
const runId = now().replace(/\.\d+Z$/, "Z").replace(/:/g, "");
const dryRun = values["dry-run"];
const reportDir = join(evalsDir, "reports", dryRun ? "layer2-dry-run" : "layer2");
const requirements = JSON.parse(readFileSync(join(evalsDir, "requirements.json"), "utf8")) as Record<string, string>;
const evalsRef = process.env.EVALS_REF || git(["rev-parse", "HEAD"]);
const pearlRef = process.env.PEARL_REF || evalsRef;
const apiKey = process.env.ANTHROPIC_API_KEY?.trim() ?? "";

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const isolation = checkPromptIsolation(evalsDir);
if (isolation.length) fail(`Grader and learner prompts must not see skill or guide text:\n${isolation.join("\n")}`);

if (!dryRun && !apiKey) {
  const { md } = writeReport(reportDir, skippedReport({ runId: `${runId}-skipped`, at: now(), reason: "skipped: no key. Set ANTHROPIC_API_KEY to run the behavioural evals, or use --dry-run", pearlRef, evalsRef }));
  console.log(`Layer 2 skipped: no ANTHROPIC_API_KEY. Wrote ${md}`);
  process.exit(0);
}

const runs = Number(values.runs ?? process.env.EVAL_RUNS ?? 5);
if (!Number.isInteger(runs) || runs < 1) fail("--runs must be a whole number of at least 1.");
const wanted = (values.scenarios ?? process.env.EVAL_SCENARIOS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const unknown = wanted.filter((id) => !scenarioById(id));
if (unknown.length) fail(`No scenario called ${unknown.join(", ")}.`);
const settings: Settings = {
  mode: dryRun ? "dry-run" : "live",
  runs,
  scenarios: wanted.length ? wanted : null,
  concurrency: Number(values.concurrency ?? process.env.EVAL_CONCURRENCY ?? runs),
  models: {
    mut: process.env.EVAL_MUT_MODEL || DEFAULT_MODELS.mut,
    learner: process.env.EVAL_LEARNER_MODEL || DEFAULT_MODELS.learner,
    judge: process.env.EVAL_JUDGE_MODEL || DEFAULT_MODELS.judge,
  },
  max_tool_rounds: 20,
};

const suite = loadSuite(evalsDir);
const missing = SCENARIOS.filter((s) => !suite.personas.some((p) => p.scenario === s.id));
if (missing.length) fail(`No persona for ${missing.map((s) => s.id).join(", ")}.`);

const startedAt = now();
const built = spawnSync(process.execPath, ["scripts/build-screen.mjs"], { cwd: join(repoDir, "workers/mcp"), stdio: "inherit" });
if (built.status !== 0) fail("Building the course screen failed.");

const rawOut = join(mkdtempSync(join(tmpdir(), "pearl-evals-")), "records.json");
const vitest = join(evalsDir, "node_modules/.bin/vitest");
const ran = spawnSync(vitest, ["run", "--config", "harness/vitest.layer2.config.ts"], {
  cwd: evalsDir,
  stdio: "inherit",
  env: { ...process.env, EVAL_SETTINGS: JSON.stringify(settings), EVAL_RAW_OUT: rawOut },
});
if (!existsSync(rawOut)) fail(`The harness wrote no records (vitest exited with ${ran.status}).`);
const raw = JSON.parse(readFileSync(rawOut, "utf8")) as { records: RunRecord[]; failures: { scenario: string; error: string }[] };

const rubric = loadRubric();
const liveJudge = dryRun ? null : anthropicCall(apiKey);
const graded: GradedRun[] = [];
const queue = [...raw.records];
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let record = queue.shift(); record; record = queue.shift()) {
      const spec = scenarioById(record.scenario);
      if (!spec) continue;
      graded.push(await gradeRun(record, spec, { call: liveJudge ?? scriptedCall(suite.dry_run[record.scenario]), rubric, model: settings.models.judge }));
    }
  }),
);

const report = buildReport({
  runId,
  mode: settings.mode,
  startedAt,
  finishedAt: now(),
  pearlRef,
  evalsRef,
  models: settings.models,
  runs,
  scenarios: SCENARIOS,
  graded,
  failures: raw.failures,
  previous: readLatest(reportDir),
});
const { json, md } = writeReport(reportDir, report, requirements);
for (const s of report.scenarios) console.log(`${s.id.padEnd(4)} ${String(Math.round(s.pass_rate * 100)).padStart(3)}%  ${s.passed_runs}/${s.runs}  ${s.meets_threshold ? "ok" : "below threshold"}  ${s.title}`);
console.log(`Tokens: ${report.tokens.total.input} in, ${report.tokens.total.output} out. Report: ${md} and ${json}`);
const below = thresholdFailures(report);
if (below.length) console.log(`Below threshold:\n${below.join("\n")}`);
if (values.enforce && !report.thresholds_met) process.exit(1);
