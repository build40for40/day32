import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const FORBIDDEN: [RegExp, string][] = [
  [/plugin\/skills/, "reads the skills folder"],
  [/SKILL\.md/, "reads a skill file"],
  [/@day32\/instructions|instructions\/src/, "imports the guide or skill text"],
  [/docs\/learning-design/, "reads the skill drafts"],
  [/EVAL_SKILLS/, "reads the skills binding"],
  [/from\s+["'][^"']*\/(mut|suite)(\.ts)?["']/, "imports the module that loads skills"],
];

/** The files whose prompts must stay independent of the skills under test: the learner, the graders, the judge and the report. */
export function isolatedFiles(evalsDir: string): string[] {
  const inDir = (dir: string) =>
    readdirSync(join(evalsDir, dir))
      .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))
      .map((f) => join(dir, f));
  return ["harness/learner.ts", "harness/scripted.ts", ...inDir("graders"), ...inDir("judge"), ...inDir("report")];
}

export function isolationProblems(files: { path: string; text: string }[]): string[] {
  return files.flatMap(({ path, text }) => FORBIDDEN.filter(([re]) => re.test(text)).map(([, why]) => `${path} ${why}`));
}

/** Problems with the rule that grader and learner prompts never see skill or guide text. */
export const checkPromptIsolation = (evalsDir: string): string[] =>
  isolationProblems(isolatedFiles(evalsDir).map((path) => ({ path, text: readFileSync(join(evalsDir, path), "utf8") })));
