import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildReport, previousReport, REPORTS, writeReport } from "./report.mjs";

const LAYER1 = dirname(fileURLToPath(import.meta.url));
const ROOT = join(LAYER1, "..", "..");
const RESULTS = join(REPORTS, ".vitest-results.json");
const baseline = process.argv.includes("--baseline");

const run = (command, args) => spawnSync(command, args, { cwd: join(LAYER1, ".."), stdio: "inherit" }).status ?? 1;
const git = (args) => spawnSync("git", args, { cwd: ROOT, encoding: "utf8" }).stdout?.trim() || "unknown";

if (run(process.execPath, [join(ROOT, "workers", "mcp", "scripts", "build-screen.mjs")]) !== 0) process.exit(1);

mkdirSync(REPORTS, { recursive: true });
rmSync(RESULTS, { force: true });
const startedAt = new Date().toISOString();
const vitest = run("vitest", ["run", "--config", join(LAYER1, "vitest.config.ts"), "--reporter=default", "--reporter=json", `--outputFile.json=${RESULTS}`]);

if (!existsSync(RESULTS)) {
  console.error(`Layer 1 produced no results (vitest exited ${vitest}).`);
  process.exit(1);
}

const commit = (process.env.GITHUB_SHA ?? git(["rev-parse", "HEAD"])).slice(0, 12);
const runId = `${startedAt.replace(/[:.]/g, "-")}-${commit.slice(0, 7)}`;
const report = buildReport(JSON.parse(readFileSync(RESULTS, "utf8")), { runId, startedAt, commit, previous: baseline ? null : previousReport() });
const markdown = writeReport(report, { baseline });
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown);

const { totals, change, problems } = report;
console.log(`\nLayer 1: ${totals.passed} of ${totals.tests} checks pass, ${totals.failed} fail.`);
if (change) console.log(`Against ${change.against}: passing ${change.passed.from} -> ${change.passed.to}.`);
for (const problem of problems) console.error(`Tagging problem: ${problem}`);
console.log(`Report: ${join("evals", "reports", "layer1", `${runId}.md`)}`);
process.exit(totals.failed > 0 || problems.length > 0 || vitest !== 0 ? 1 : 0);
