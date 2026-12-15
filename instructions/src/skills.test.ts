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

  it("plans from the horizon, an existing plan and a full dated preview, and saves every agreed detail", () => {
    for (const phrase of ["horizon or deadline", "Do you already have a plan, syllabus or job post", "brain.importPlan", "same course, a separate course", "brain.previewCourse", "exit criteria", "allow_overrun", "save this course, change something or try the first exercise", "Save every agreed detail"]) {
      expect(PLAN_SKILL.body, phrase).toContain(phrase);
    }
  });

  it("reviews a phase in reflect with one quiz, one reflection and an agreed decision", () => {
    for (const phrase of ["## Review a phase", "kind quiz, with its phase_id", "brain.closePhase", "brain.expandPhase", "catch_up", "explicitly chooses to carry on", "one quiz and one reflection"]) {
      expect(REFLECT_SKILL.body, phrase).toContain(phrase);
    }
  });

  it("hands a review from session to reflect and writes out the next phase only when Pearl flags it", () => {
    for (const phrase of ["## Hand a review to reflect", "Never teach a review as a lesson", "brain.expandPhase", "Pearl flags it only when the phase before has started"]) {
      expect(SESSION_SKILL.body, phrase).toContain(phrase);
    }
    expect(SESSION_SKILL.body).not.toContain("brain.closePhase(");
  });

  it("keeps the never-store rule in the session skill", () => {
    expect(SESSION_SKILL.body).toContain("Never store card or bank numbers, passwords, codes or ID numbers");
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
