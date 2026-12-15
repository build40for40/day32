import { describe, expect, it } from "vitest";
import { loadSkill, modelTools, mutSystem, parseSkill, skillTool } from "./mut.ts";

const skill = parseSkill('---\nname: "plan"\ndescription: Plan a course.\n---\n\n# Plan\nAsk first.')!;

describe("skills", () => {
  it("reads the frontmatter and keeps the body for when the skill is loaded", () => {
    expect(skill).toEqual({ name: "plan", description: "Plan a course.", body: "# Plan\nAsk first." });
    expect(parseSkill("no frontmatter")).toBeNull();
  });

  it("lists skills by name in the Skill tool and returns a body only on call", () => {
    expect(skillTool([skill]).input_schema).toMatchObject({ properties: { skill: { enum: ["plan"] } } });
    expect(loadSkill([skill], "plan")).toEqual({ text: "# Plan\nAsk first.", isError: false });
    expect(loadSkill([skill], "nope").isError).toBe(true);
  });

  it("puts only names and descriptions in the system prompt", () => {
    const system = mutSystem({ now: new Date("2026-12-15T09:00:00Z"), connector: "Pearl", instructions: "Call open_pearl first.", skills: [skill] });
    expect(system).toContain("Tuesday 15 December 2026");
    expect(system).toContain("Call open_pearl first.");
    expect(system).toContain('<skill name="plan">Plan a course.</skill>');
    expect(system).not.toContain("Ask first.");
  });
});

describe("modelTools", () => {
  it("hides tools an MCP App keeps for its screen", () => {
    const tools = modelTools([
      { name: "open_pearl", description: "Open", inputSchema: { type: "object" } },
      { name: "screen_refresh", inputSchema: { type: "object" }, _meta: { ui: { visibility: ["app"] } } },
      { name: "show_course", inputSchema: { type: "object" }, _meta: { ui: { visibility: ["model", "app"] } } },
    ]);
    expect(tools.map((t) => t.name)).toEqual(["open_pearl", "show_course"]);
  });
});
