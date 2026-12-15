import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const EVALS = dirname(dirname(fileURLToPath(import.meta.url)));
export const REPORTS = join(EVALS, "reports", "layer1");
const REQUIREMENTS = JSON.parse(readFileSync(join(EVALS, "requirements.json"), "utf8"));
const TAGS = /\s\[([A-Za-z0-9.\- ]+)\]$/;

/** The requirement ids a test title ends with, like "... [R2.1 AT1]". */
export function idsOf(title) {
  return title.match(TAGS)?.[1].split(" ").filter(Boolean) ?? [];
}

const firstLine = (messages) =>
  (messages ?? [])
    .join("\n")
    .replace(/\u001b\[[0-9;]*m/g, "")
    .split("\n")
    .map((line) => line.trim())
    .find(Boolean) ?? "";

/** Turns vitest's JSON results into the Layer 1 report: tests, pass counts per requirement and the change from the last run. */
export function buildReport(results, { runId, startedAt, commit, previous }) {
  const tests = results.testResults.flatMap((file) => {
    const assertions = file.assertionResults.map((test) => ({
      file: basename(file.name),
      name: test.fullName,
      title: test.title.replace(TAGS, ""),
      ids: idsOf(test.title),
      status: test.status === "passed" ? "passed" : test.status === "failed" ? "failed" : "skipped",
      failure: test.status === "failed" ? firstLine(test.failureMessages) : null,
    }));
    if (!assertions.length && file.status === "failed")
      return [{ file: basename(file.name), name: `${basename(file.name)} did not load`, title: "the file did not load", ids: [], status: "failed", failure: firstLine([file.message]) }];
    return assertions;
  });

  const problems = [];
  for (const test of tests) {
    if (!test.ids.length) problems.push(`"${test.name}" names no requirement id`);
    for (const id of test.ids) if (!Object.hasOwn(REQUIREMENTS, id)) problems.push(`"${test.name}" names unknown requirement ${id}`);
  }

  const requirements = Object.fromEntries(
    Object.entries(REQUIREMENTS).map(([id, description]) => {
      const covering = tests.filter((test) => test.ids.includes(id));
      const passed = covering.filter((test) => test.status === "passed").length;
      const failed = covering.filter((test) => test.status === "failed").length;
      const status = covering.length === 0 ? "not_in_layer1" : failed === 0 && passed > 0 ? "pass" : "fail";
      return [id, { description, total: covering.length, passed, failed, status }];
    }),
  );

  const totals = {
    tests: tests.length,
    passed: tests.filter((t) => t.status === "passed").length,
    failed: tests.filter((t) => t.status === "failed").length,
    skipped: tests.filter((t) => t.status === "skipped").length,
  };

  return { layer: "layer1", run_id: runId, started_at: startedAt, commit, clock: "2026-12-15T09:00:00Z", totals, problems, requirements, tests, change: compare(previous, { totals, requirements, tests }) };
}

function compare(previous, current) {
  if (!previous) return null;
  const was = new Map(previous.tests.map((test) => [test.name, test.status]));
  const now = new Map(current.tests.map((test) => [test.name, test.status]));
  return {
    against: previous.run_id,
    passed: { from: previous.totals.passed, to: current.totals.passed },
    failed: { from: previous.totals.failed, to: current.totals.failed },
    newly_passing: current.tests.filter((t) => t.status === "passed" && was.has(t.name) && was.get(t.name) !== "passed").map((t) => t.name),
    newly_failing: current.tests.filter((t) => t.status === "failed" && was.get(t.name) !== "failed" && was.has(t.name)).map((t) => t.name),
    added: current.tests.filter((t) => !was.has(t.name)).map((t) => t.name),
    removed: previous.tests.filter((t) => !now.has(t.name)).map((t) => t.name),
    requirements: Object.entries(current.requirements)
      .map(([id, req]) => ({ id, from: previous.requirements[id] ? `${previous.requirements[id].passed}/${previous.requirements[id].total}` : "none", to: `${req.passed}/${req.total}` }))
      .filter((row) => row.from !== row.to),
  };
}

const escape = (text) => String(text).replaceAll("|", "\\|");
const anchor = (id) => `req-${id.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
const link = (id) => `[${id}](#${anchor(id)})`;

export function renderMarkdown(report) {
  const lines = [];
  const { totals } = report;
  lines.push(`# Pearl evals: Layer 1 report`, "");
  lines.push(`Run \`${report.run_id}\` at commit \`${report.commit}\`, clock frozen at ${report.clock} (Europe/London).`, "");
  lines.push(`**${totals.passed} of ${totals.tests} checks pass**, ${totals.failed} fail${totals.skipped ? `, ${totals.skipped} skipped` : ""}.`, "");
  if (report.problems.length) lines.push("## Tagging problems", "", ...report.problems.map((p) => `- ${p}`), "");

  lines.push("## Change from the last run", "");
  const change = report.change;
  if (!change) lines.push("No earlier run to compare with.", "");
  else {
    lines.push(`Against \`${change.against}\`: passing ${change.passed.from} → ${change.passed.to}, failing ${change.failed.from} → ${change.failed.to}.`, "");
    const list = (title, names) => names.length && lines.push(`${title}:`, "", ...names.map((n) => `- ${escape(n)}`), "");
    list("Newly passing", change.newly_passing);
    list("Newly failing", change.newly_failing);
    list("Added", change.added);
    list("Removed", change.removed);
    if (change.requirements.length) lines.push("| Requirement | Was | Now |", "| --- | --- | --- |", ...change.requirements.map((r) => `| ${link(r.id)} | ${r.from} | ${r.to} |`), "");
  }

  lines.push("## Pass counts per requirement", "", "| Requirement | Status | Passing | What it covers |", "| --- | --- | --- | --- |");
  for (const [id, req] of Object.entries(report.requirements)) {
    if (req.status === "not_in_layer1") continue;
    lines.push(`| <a id="${anchor(id)}"></a>${id} | ${req.status === "pass" ? "pass" : "**fail**"} | ${req.passed}/${req.total} | ${escape(req.description)} |`);
  }
  const elsewhere = Object.entries(report.requirements).filter(([, req]) => req.status === "not_in_layer1");
  lines.push("", `Not covered here, left to Layer 2: ${elsewhere.map(([id]) => id).join(", ")}.`, "");

  const failures = report.tests.filter((t) => t.status === "failed");
  if (failures.length) {
    lines.push("## Failures by requirement", "");
    const byId = new Map();
    for (const test of failures) for (const id of test.ids.length ? test.ids : ["untagged"]) byId.set(id, [...(byId.get(id) ?? []), test]);
    for (const id of [...Object.keys(REQUIREMENTS), "untagged"]) {
      const tests = byId.get(id);
      if (!tests) continue;
      lines.push(`### ${id === "untagged" ? "Untagged" : `${link(id)}: ${REQUIREMENTS[id]}`}`, "");
      for (const test of tests) lines.push(`- ${escape(test.title)} (\`${test.file}\`): ${escape(test.failure.slice(0, 300))}`);
      lines.push("");
    }
  }
  return `${lines.join("\n").trimEnd()}\n`;
}

/** Writes <run-id>.json and .md, updates latest.json, and with `baseline` also writes baseline.json and baseline.md. */
export function writeReport(report, { baseline = false } = {}) {
  mkdirSync(REPORTS, { recursive: true });
  const json = `${JSON.stringify(report, null, 2)}\n`;
  const markdown = renderMarkdown(report);
  writeFileSync(join(REPORTS, `${report.run_id}.json`), json);
  writeFileSync(join(REPORTS, `${report.run_id}.md`), markdown);
  writeFileSync(join(REPORTS, "latest.json"), json);
  if (baseline) {
    writeFileSync(join(REPORTS, "baseline.json"), json);
    writeFileSync(join(REPORTS, "baseline.md"), markdown);
  }
  return markdown;
}

/** The run to compare against: the last one on this machine, else the committed baseline. */
export function previousReport() {
  for (const name of ["latest.json", "baseline.json"]) {
    const path = join(REPORTS, name);
    if (existsSync(path)) return JSON.parse(readFileSync(path, "utf8"));
  }
  return null;
}
