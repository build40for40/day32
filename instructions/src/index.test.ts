import { describe, expect, it } from "vitest";
import * as wording from "./index.ts";
import {
  API_NAMES,
  BRAIN_API,
  CONNECTOR_NAME,
  EXECUTE_TOOL,
  NEVER_STORE,
  OPEN_GUIDE,
  PLAN_SKILL,
  REFLECT_SKILL,
  SCREEN_TOOLS,
  SCREEN_TOOL_NAMES,
  SERVER_INSTRUCTIONS,
  SESSION_SKILL,
  TOOLS,
  TOOL_NAMES,
  executeToolDescription,
  openPearlText,
  skillRoute,
} from "./index.ts";

function allText(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(allText);
  if (value && typeof value === "object") return Object.values(value).flatMap(allText);
  return [];
}

const VERBATIM = new Set(["PLAN_SKILL", "REFLECT_SKILL", "STYLES"]);
const EXAMPLE_ID = /^[a-z]{2}_[a-z0-9]{10}$/;

describe("the server's wording", () => {
  it("uses the final names", () => {
    expect(CONNECTOR_NAME).toBe("Pearl");
    expect(Object.values(TOOL_NAMES)).toEqual(["open_pearl", "get_course", "get_history", "get_style", "recall", "read_wiki", "show_course", "execute"]);
    expect(Object.values(SCREEN_TOOL_NAMES)).toEqual(["screen_refresh", "screen_confirm_dream", "screen_dismiss_dream", "screen_start_lesson", "screen_save_notes"]);
    expect(Object.keys(API_NAMES)).toEqual(Object.values(API_NAMES));
    expect(Object.values(API_NAMES)).toEqual([
      "recall",
      "readPage",
      "setProfile",
      "setGoal",
      "createCourse",
      "updateCourse",
      "previewCourse",
      "importPlan",
      "expandPhase",
      "closePhase",
      "setLevel",
      "logSession",
      "startLesson",
      "getLesson",
      "updateLesson",
      "recordCheck",
      "reflect",
      "confirmDream",
      "dismissDream",
      "remember",
      "writePage",
    ]);
  });

  it("never joins clauses with an em or en dash, outside the texts copied word for word", () => {
    const ours = Object.entries(wording).filter(([name]) => !VERBATIM.has(name));
    for (const text of allText(ours.map(([, value]) => value))) expect(text).not.toMatch(/[–—]/);
  });

  it("has one tool per name, in order, each with a short description and a description for every input", () => {
    expect(TOOLS.map((t) => t.name)).toEqual(Object.values(TOOL_NAMES));
    for (const tool of TOOLS) {
      expect(tool.description.length).toBeGreaterThan(30);
      expect(tool.description.length).toBeLessThanOrEqual(300);
      for (const text of Object.values(tool.inputs)) expect(text.length).toBeGreaterThan(5);
    }
  });

  it("describes exactly the inputs each tool takes", () => {
    const inputs = Object.fromEntries(TOOLS.map((t) => [t.name, Object.keys(t.inputs)]));
    expect(inputs).toEqual({
      open_pearl: [],
      get_course: ["course_id"],
      get_history: ["from", "to", "course_id"],
      get_style: ["id"],
      recall: ["query"],
      read_wiki: ["path"],
      show_course: ["course_id", "lesson_id"],
      execute: ["code"],
    });
  });

  it("marks every tool but execute read-only, and execute as the one that writes", () => {
    for (const tool of TOOLS) {
      expect(tool.annotations.readOnlyHint).toBe(tool.name !== TOOL_NAMES.execute);
      expect(tool.annotations.destructiveHint).toBe(tool.name === TOOL_NAMES.execute);
      expect(tool.annotations.openWorldHint).toBe(false);
    }
  });

  it("has one screen tool per name, refresh read-only and the dream decisions idempotent writes", () => {
    expect(SCREEN_TOOLS.map((t) => t.name)).toEqual(Object.values(SCREEN_TOOL_NAMES));
    const [refresh, confirm, dismiss] = SCREEN_TOOLS;
    expect(refresh!.annotations).toEqual({ readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false });
    expect(Object.keys(refresh!.inputs)).toEqual(["course_id", "lesson_id"]);
    for (const tool of [confirm!, dismiss!]) {
      expect(tool.annotations).toEqual({ readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false });
      expect(Object.keys(tool.inputs)).toEqual(["dream_id", "change_ids", "course_id"]);
    }
    for (const tool of SCREEN_TOOLS) {
      expect(tool.description.length).toBeGreaterThan(30);
      for (const text of Object.values(tool.inputs)) expect(text.length).toBeGreaterThan(5);
    }
  });

  it("has one API method per name, in order, each saying what it returns and describing every input", () => {
    expect(BRAIN_API.map((m) => m.name)).toEqual(Object.values(API_NAMES));
    for (const method of BRAIN_API) {
      expect(method.description.length).toBeGreaterThan(30);
      expect(method.returns.length).toBeGreaterThan(5);
      for (const text of Object.values(method.inputs)) expect(text.length).toBeGreaterThan(5);
    }
    const inputs = Object.fromEntries(BRAIN_API.map((m) => [m.name, Object.keys(m.inputs)]));
    expect(inputs.setLevel).toEqual(["topic_id", "level", "check_ids", "evidence"]);
    expect(inputs.logSession).toEqual(["course_id", "step_id", "date", "kind", "minutes", "summary", "learner_notes", "topic_ids"]);
    expect(inputs.confirmDream).toEqual(["dream_id", "change_ids"]);
  });

  it("builds execute's description from the short one, an example saving through logSession and the generated types", () => {
    const description = executeToolDescription("declare const brain: {}");
    expect(description.startsWith(EXECUTE_TOOL.description)).toBe(true);
    expect(description).toContain("await brain.logSession(");
    expect(description.endsWith("declare const brain: {}")).toBe(true);
  });

  it("puts opening first and never storing in the first 512 characters of the server instructions", () => {
    const head = SERVER_INSTRUCTIONS.slice(0, 512);
    for (const phrase of ["open_pearl", "start of every conversation", "Never store", NEVER_STORE]) expect(head).toContain(phrase);
  });

  it("only names tools, inputs and API methods that exist", () => {
    const known = new Set<string>([
      ...Object.values(TOOL_NAMES),
      ...Object.values(SCREEN_TOOL_NAMES),
      ...[...TOOLS, ...SCREEN_TOOLS, ...BRAIN_API].flatMap((w) => Object.keys(w.inputs)),
    ]);
    for (const documented of allText(BRAIN_API.map((m) => [m.returns, m.inputs]))) for (const [word] of documented.matchAll(/\b[a-z]+_[a-z0-9_]+\b/g)) known.add(word);
    const methods = new Set<string>(Object.values(API_NAMES));
    const texts = [
      OPEN_GUIDE,
      SERVER_INSTRUCTIONS,
      PLAN_SKILL.body,
      SESSION_SKILL.body,
      REFLECT_SKILL.body,
      executeToolDescription(""),
      ...TOOLS.map((t) => t.description),
      ...BRAIN_API.map((m) => m.description),
    ];
    for (const text of texts) {
      for (const [word] of text.matchAll(/\b[a-z]+_[a-z0-9_]+\b/g)) {
        if (!EXAMPLE_ID.test(word)) expect(known.has(word), word).toBe(true);
      }
      for (const [, name] of text.matchAll(/\bbrain\.([a-zA-Z]+)/g)) expect(methods.has(name), name).toBe(true);
    }
  });

  it("tells the guide what Pearl needs said every time", () => {
    for (const phrase of ["`execute`", "brain.confirmDream", "brain.dismissDream", "weekly check", "phase review", "brain.previewCourse", "brain.importPlan", "current, then proposed", NEVER_STORE]) {
      expect(OPEN_GUIDE).toContain(phrase);
    }
    expect(OPEN_GUIDE).not.toContain("brain.reflect");
  });
});

describe("skillRoute", () => {
  it("plans when there's no course, even with a check or proposal waiting", () => {
    expect(skillRoute({ course: false, check_due: true, review_due: true, pending_dreams: 2 })).toBe("plan");
  });

  it("reflects when a check is due or a proposal is waiting", () => {
    expect(skillRoute({ course: true, check_due: true, review_due: false, pending_dreams: 0 })).toBe("reflect");
    expect(skillRoute({ course: true, check_due: false, review_due: false, pending_dreams: 1 })).toBe("reflect");
  });

  it("reflects when today's step is a phase review", () => {
    expect(skillRoute({ course: true, check_due: false, review_due: true, pending_dreams: 0 })).toBe("reflect");
  });

  it("runs a session otherwise", () => {
    expect(skillRoute({ course: true, check_due: false, review_due: false, pending_dreams: 0 })).toBe("session");
  });
});

describe("openPearlText", () => {
  it("puts discovery before teaching for a new learner and keeps goal switches visible in a session (case 31)", () => {
    const route = skillRoute({ course: false, check_due: false, review_due: false, pending_dreams: 0 });
    const first = openPearlText("No course yet.", route);
    expect(SERVER_INSTRUCTIONS).toContain("use Plan first");
    expect(first).toContain("Stay in planning until the learner chooses");
    expect(first).toContain("return to the next missing planning question");
    expect(first).not.toContain(SESSION_SKILL.body.trimEnd());
    const session = openPearlText("Existing course.", "session");
    expect(session.split(SESSION_SKILL.body.trimEnd())[0]).toContain("A new or changed goal starts Plan even mid-session");
  });

  it("returns the guide, the routed skill's body, then the summary", () => {
    const text = openPearlText("No course yet.", "session");
    expect(text.startsWith(`${OPEN_GUIDE}\n\n${SESSION_SKILL.body.trimEnd()}\n\n`)).toBe(true);
    expect(text.endsWith("\n\n## What it holds\n\nNo course yet.")).toBe(true);
    expect(text).not.toContain(PLAN_SKILL.body.trimEnd());
  });

  it("carries the plan and reflect steps for clients without skills", () => {
    expect(openPearlText("", "plan")).toContain(PLAN_SKILL.body.trimEnd());
    expect(openPearlText("", "reflect")).toContain(REFLECT_SKILL.body.trimEnd());
  });
});
