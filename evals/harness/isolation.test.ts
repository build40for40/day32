import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { checkPromptIsolation, isolationProblems } from "./isolation.ts";

describe("prompt isolation", () => {
  it("flags a grader that reads skill text", () => {
    expect(isolationProblems([{ path: "graders/x.ts", text: 'import { SKILLS } from "@day32/instructions";' }])).toEqual(["graders/x.ts imports the guide or skill text"]);
    expect(isolationProblems([{ path: "judge/x.ts", text: 'import { parseSkill } from "../harness/mut.ts";' }])).toEqual(["judge/x.ts imports the module that loads skills"]);
  });

  it("holds for the learner, graders, judge and report as written", () => {
    expect(checkPromptIsolation(fileURLToPath(new URL("..", import.meta.url)))).toEqual([]);
  });
});
