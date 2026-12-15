import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PLAN_SKILL, REFLECT_SKILL, SESSION_SKILL, parseSkill, skillMarkdown } from "./skills.ts";

const source = (name: string) => readFileSync(new URL(`../../docs/learning-design/${name}/SKILL.md`, import.meta.url), "utf8");

describe("the skills", () => {
  it("copies plan and reflect from learning design, changing only open_day32 to open_pearl", () => {
    expect(skillMarkdown(PLAN_SKILL)).toBe(source("plan").replaceAll("open_day32", "open_pearl"));
    expect(skillMarkdown(REFLECT_SKILL)).toBe(source("reflect").replaceAll("open_day32", "open_pearl"));
    expect(PLAN_SKILL.name).toBe("plan");
    expect(REFLECT_SKILL.name).toBe("reflect");
  });

  it("leaves starting a reflection to reflect", () => {
    expect(SESSION_SKILL.body).not.toContain("brain.reflect");
    expect(PLAN_SKILL.body).not.toContain("brain.reflect");
    expect(REFLECT_SKILL.body).toContain("brain.reflect");
  });

  it("names Pearl in the session description and keeps it plain YAML within Claude's limit", () => {
    expect(SESSION_SKILL.description).toContain("Pearl");
    expect(SESSION_SKILL.description.length).toBeLessThanOrEqual(1024);
    expect(SESSION_SKILL.description).not.toMatch(/: | #|^["'[{>|&*!%@`-]/);
  });

  it("parses what it renders", () => {
    expect(parseSkill(skillMarkdown(SESSION_SKILL))).toEqual(SESSION_SKILL);
    expect(() => parseSkill("# No frontmatter\n")).toThrow();
  });
});
