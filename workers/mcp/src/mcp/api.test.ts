import { env } from "cloudflare:workers";
import { API_NAMES, BRAIN_API } from "@day32/instructions";
import { describe, expect, it, vi } from "vitest";
import type { Brain } from "../brain";
import { brainError } from "../contract";
import { API_TYPES, brainApi, METHODS, runScript } from "./api";

const fakeBrain = (overrides: Partial<Record<keyof Brain, unknown>> = {}) => overrides as unknown as Brain;

describe("METHODS", () => {
  it("has a method for every brain.* wording, with the same input keys as its schema", () => {
    expect(Object.keys(METHODS).sort()).toEqual(Object.values(API_NAMES).sort());
    for (const wording of BRAIN_API) expect(Object.keys(wording.inputs).sort(), wording.name).toEqual(Object.keys(METHODS[wording.name].schema.shape).sort());
  });
});

describe("API_TYPES", () => {
  it("declares every method on brain, once, with its input type and no duplicated field descriptions", () => {
    expect(API_TYPES).toContain("declare const brain: {");
    expect(Object.values(API_NAMES)).toHaveLength(14);
    for (const name of Object.values(API_NAMES)) expect(API_TYPES.split(`\t${name}: (input: `)).toHaveLength(2);
    expect(API_TYPES).not.toMatch(/@param|Output|codemode/);
  });
});

describe("brainApi", () => {
  it("checks the input before it reaches the brain", async () => {
    const remember = vi.fn();
    const setGoal = vi.fn();
    const api = brainApi(fakeBrain({ remember, setGoal }));
    await expect(api.remember({ fact: 3 })).rejects.toThrow(/^brain\.remember: .*fact/s);
    await expect(api.setGoal({ x: "Fake before state" })).rejects.toThrow(/^brain\.setGoal: .*x and y/s);
    expect(remember).not.toHaveBeenCalled();
    expect(setGoal).not.toHaveBeenCalled();
  });

  it("throws a brain error's message and counts only the calls that finished", async () => {
    const calls: string[] = [];
    const api = brainApi(
      fakeBrain({
        remember: async () => ({ saved: true, line: "x" }),
        readPage: async () => brainError("page_not_found", "No page at fake.md."),
        setLevel: async () => brainError("not_enough_evidence", "Fake: those checks never asked about this topic."),
      }),
      (name) => calls.push(name),
    );
    expect(await api.remember({ fact: "Fake fact" })).toEqual({ saved: true });
    await expect(api.readPage({ path: "fake.md" })).rejects.toThrow("brain.readPage: No page at fake.md.");
    await expect(api.setLevel({ topic_id: "tp_faketopic1", level: 2, check_ids: ["ck_fakecheck1", "ck_fakecheck2"], evidence: "Fake evidence" })).rejects.toThrow(
      "brain.setLevel: Fake: those checks never asked about this topic.",
    );
    expect(calls).toEqual(["remember"]);
  });

  it("refuses a bad page path before it reaches the brain", async () => {
    const writePage = vi.fn();
    const api = brainApi(fakeBrain({ writePage }));
    await expect(api.writePage({ path: "../MEMORY.md", body: "Forged" })).rejects.toThrow(/^brain\.writePage: .*path/s);
    await expect(api.writePage({ path: "fake", body: "Forged" })).rejects.toThrow(/^brain\.writePage: /);
    expect(writePage).not.toHaveBeenCalled();
  });
});

describe("runScript", () => {
  it("chains calls and returns the value and the console lines", async () => {
    const brain = fakeBrain({ remember: async () => ({ saved: true, line: "x" }), recall: async () => [{ source: "page", ref: "MEMORY.md", text: "Fake" }] });
    const run = await runScript(`async () => { await brain.remember({ fact: "Fake fact" }); console.log("fake line"); return (await brain.recall({ query: "fake" })).length; }`, brain, env.LOADER);
    expect(run).toEqual({ result: 1, logs: ["fake line"], calls: ["remember", "recall"] });
  });

  it("chains a goal, a course and a session, passing each id along", async () => {
    const setGoal = vi.fn(async (_input: unknown) => ({ id: "gl_fakegoal01" }));
    const createCourse = vi.fn(async (_input: unknown) => ({ id: "co_fakecours1", steps: [{ id: "st_fakestep01" }] }));
    const logSession = vi.fn(async (_input: unknown) => ({ id: "se_fakesess01" }));
    const run = await runScript(
      `async () => {
        const goal = await brain.setGoal({ x: "Fake before state", y: "Fake after state" });
        const course = await brain.createCourse({
          goal_id: goal.id, title: "Fake course", summary: "Fake summary", success: "Fake success", next_action: "Fake next action",
          milestones: [{ title: "Fake milestone" }],
          steps: [{ title: "Fake step", kind: "study", minutes: 20 }],
          topics: [{ name: "Fake topic" }],
        });
        const session = await brain.logSession({ course_id: course.id, step_id: course.steps[0].id, kind: "study", minutes: 20, summary: "Fake session" });
        return session.id;
      }`,
      fakeBrain({ setGoal, createCourse, logSession }),
      env.LOADER,
    );
    expect(run).toMatchObject({ result: "se_fakesess01", calls: ["setGoal", "createCourse", "logSession"] });
    expect(createCourse).toHaveBeenCalledWith(expect.objectContaining({ goal_id: "gl_fakegoal01", colour: "clay", milestones: [{ title: "Fake milestone", done: false }] }));
    expect(logSession).toHaveBeenCalledWith(expect.objectContaining({ course_id: "co_fakecours1", step_id: "st_fakestep01" }));
  });

  it("has no network and no environment", async () => {
    const run = await runScript(`async () => { const seen = typeof env; await fetch("https://example.com"); return seen; }`, fakeBrain(), env.LOADER);
    expect(run.error).toMatch(/not permitted to access the internet/);
    expect((await runScript("async () => typeof env + typeof LEARNER_BRAIN", fakeBrain(), env.LOADER)).result).toBe("undefinedundefined");
  });
});
