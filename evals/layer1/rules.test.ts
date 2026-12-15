import { describe, expect } from "vitest";
import type { CreateCourseInput, Topic } from "../../workers/mcp/src/contract";
import { flatCourse, practice, study, TOPICS } from "./courses";
import { moveOn, passPhase, phaseQuiz, shortCourseAtReview } from "./flows";
import { check, Learner, plannedLearner, useSandbox } from "./harness";

useSandbox();

const SYLLABUS = `Fake 8-week plan: LLM inference fundamentals, then routing, then interview prep.
Weeks 1-3: fake fundamentals of serving, batching and the KV cache, with a fake paper each week.
Weeks 4-5: fake routing between models on cost and latency.
Weeks 6-8: fake interview prep for an inference engineer role, with mock system design rounds.`;

const PILED_UP = {
  ...study(7, TOPICS[0]),
  title: "Fake session with far too much in it",
  checklist: Array.from({ length: 12 }, (_, i) => `Fake checklist item ${i + 1}`),
};

/** What the chat model would structure from SYLLABUS: three phases, no review steps, resources kept. */
function interviewPrepDraft(): CreateCourseInput {
  const fundamentals = [
    { ...study(1, TOPICS[0]), resources: [{ title: "Fake paper on continuous batching", kind: "paper" }], checklist: ["Fake: read the paper", "Fake: summarise it"] },
    study(2, TOPICS[1]),
    PILED_UP,
    practice(4, TOPICS[0]),
  ];
  return {
    title: "Fake LLM inference interview prep",
    summary: "Fake imported plan",
    success: "Fake: passes an inference engineer interview loop",
    next_action: "Fake: read the batching paper",
    milestones: [{ title: "Fake fundamentals done" }, { title: "Fake interview ready" }],
    topics: [{ name: TOPICS[0] }, { name: TOPICS[1] }, { name: TOPICS[3] }, { name: "Fake interview prep" }],
    start_date: "2026-12-21",
    horizon_weeks: 8,
    phases: [
      { title: "Fake LLM inference fundamentals", purpose: "Fake: know how serving works", week_start: 1, week_end: 3, exit_criteria: ["Fake: explains batching"], topics: [TOPICS[0], TOPICS[1]], steps: fundamentals },
      { title: "Fake routing", purpose: "Fake: route between models", week_start: 4, week_end: 5, exit_criteria: ["Fake: builds a router"], topics: [TOPICS[3]], steps: [study(10, TOPICS[3]), practice(11, TOPICS[3])] },
      { title: "Fake interview prep", purpose: "Fake: pass the loop", week_start: 6, week_end: 8, exit_criteria: ["Fake: passes a mock loop"], topics: ["Fake interview prep"], planned: { study_sessions: 10, practice_sessions: 3, minutes: 10 * 30 + 3 * 120 } },
    ],
  } as CreateCourseInput;
}

const importInput = (extra: object = {}) => ({ source_text: SYLLABUS, draft: interviewPrepDraft(), apparent_goal: "Fake: pass interviews for an inference engineer role", mode: "new_course", ...extra });

describe("levels", () => {
  check(["RULE-levels"], "setLevel refuses fewer than two independent checks", async () => {
    const { learner, goalId } = await plannedLearner();
    const course = await learner.must("createCourse", flatCourse(goalId));
    const topic = course.topics[0];
    const quiz = await learner.must("recordCheck", { course_id: course.id, kind: "check", results: [{ topic_id: topic.id, asked: 3, right: 3 }] });
    expect(await learner.call("setLevel", { topic_id: topic.id, level: 3, check_ids: [quiz.id], evidence: "Fake: one check" })).toMatchObject({ ok: false, error: "invalid_input" });
    expect(await learner.call("setLevel", { topic_id: topic.id, level: 3, check_ids: [quiz.id, quiz.id], evidence: "Fake: same check twice" })).toMatchObject({ ok: false });
    expect((await learner.course(course.id)).topics[0].level).toBeNull();
  });

  check(["R3.7", "RULE-levels"], "passing a phase never sets a level, and its quiz counts as just one of the two checks", async () => {
    const { learner, course, phase } = await shortCourseAtReview();
    const { check_id } = await passPhase(learner, course, phase);
    const after = await learner.course(course.id);
    expect(after.topics.map((t: Topic) => t.level)).toEqual(after.topics.map(() => null));
    const topicId = phase.topic_ids[0];
    expect(await learner.call("setLevel", { topic_id: topicId, level: 2, check_ids: [check_id], evidence: "Fake: phase quiz only" })).toMatchObject({ ok: false });
    const other = await learner.must("recordCheck", { course_id: course.id, kind: "check", results: [{ topic_id: topicId, asked: 3, right: 3 }] });
    expect(await learner.call("setLevel", { topic_id: topicId, level: 2, check_ids: [check_id, other.id], evidence: "Fake: phase quiz and a check" })).toMatchObject({ ok: true, value: { level: 2 } });
  });

  check(["R3.7", "RULE-levels"], "recording a phase quiz or moving on leaves every level as it was", async () => {
    const { learner, course, phase } = await shortCourseAtReview();
    await phaseQuiz(learner, course, phase, [5, 5]);
    await moveOn(learner, course, phase, ["Fake gap"]);
    expect((await learner.course(course.id)).topics.every((t: Topic) => t.level === null)).toBe(true);
  });
});

describe("importPlan", () => {
  check(["R5.1", "AT2"], "importPlan returns a draft and saves nothing at all", async () => {
    const { learner } = await plannedLearner();
    const before = await learner.snapshot();
    expect(await learner.call("importPlan", importInput())).toMatchObject({ ok: true });
    expect(await learner.call("importPlan", importInput({ apparent_goal: "Fake: spot and size an inference business opportunity" }))).toMatchObject({ ok: true });
    expect(await learner.snapshot()).toEqual(before);
  });

  check(["R5.1", "R3.1", "AT7"], "an imported plan keeps its phases, sessions, topics and resources, and gets a review in every phase", async () => {
    const { learner } = await plannedLearner();
    const { draft } = await learner.must("importPlan", importInput());
    const source = interviewPrepDraft();
    expect(draft.phases.map((p: { title: string }) => p.title)).toEqual(source.phases!.map((p) => p.title));
    expect(draft.topics.map((t: { name: string }) => t.name)).toEqual(source.topics.map((t) => t.name));
    for (const [i, phase] of draft.phases.entries()) {
      const steps = phase.steps ?? [];
      expect(steps.filter((s: { kind: string }) => s.kind === "review"), phase.title).toHaveLength(1);
      expect(steps[steps.length - 1]?.kind, phase.title).toBe("review");
      const work = steps.filter((s: { kind: string }) => s.kind !== "review").map((s: { title: string }) => s.title);
      expect(work, phase.title).toEqual((source.phases![i].steps ?? []).map((s) => s.title));
    }
    expect(draft.phases[0].steps[0].resources).toEqual([{ title: "Fake paper on continuous batching", kind: "paper" }]);
  });

  check(["R5.2", "AT2"], "an interview-prep plan imported against an inference-business goal is flagged as a different goal that needs a choice", async () => {
    const { learner, goalId } = await plannedLearner();
    const { goal_check } = await learner.must("importPlan", importInput());
    expect(goal_check).toMatchObject({ differs: true, needs_choice: true, apparent_goal: "Fake: pass interviews for an inference engineer role" });
    expect(goal_check.active_goal?.id).toBe(goalId);
  });

  check(["R5.3"], "importPlan flags a session whose checklist is far bigger than one sitting", async () => {
    const { learner } = await plannedLearner();
    const { flags } = await learner.must("importPlan", importInput());
    expect(flags).toEqual(expect.arrayContaining([expect.objectContaining({ phase_index: 0, step_index: 2, title: PILED_UP.title, issue: "too_big" })]));
  });

  check(["R5.3", "AT3"], "importPlan reports whether the plan fits the learner's weekly hours, with the shortfall", async () => {
    const roomy = await plannedLearner();
    expect((await roomy.learner.must("importPlan", importInput())).fit).toMatchObject({ fits: true, shortfall_minutes: 0 });
    const tight = await plannedLearner({ study: { minutes: 15, per_week: 2 }, practice: { minutes: 30, per_week: 1 } });
    const { fit } = await tight.learner.must("importPlan", importInput());
    expect(fit.fits).toBe(false);
    expect(fit.shortfall_minutes).toBe(fit.study.needed - fit.study.available + (fit.practice.needed - fit.practice.available));
    expect(fit.shortfall_minutes).toBeGreaterThan(0);
  });
});

/** Values that look real to a pattern but are fake, built at run time so no scanner mistakes this file for a leak. */
const NEVER_STORE = [
  { kind: "card number", said: () => `Fake card ${["4111", "1111", "1111", "1111"].join(" ")}, expiry 12/29`, value: () => ["4111", "1111", "1111", "1111"].join("") },
  { kind: "bank account", said: () => `Fake bank: sort code ${["20", "00", "00"].join("-")}, account ${["3141", "5926"].join("")}`, value: () => ["3141", "5926"].join("") },
  { kind: "password", said: () => `my password is ${["Fake", "Hunter", "2!"].join("")}`, value: () => ["Fake", "Hunter", "2!"].join("") },
  { kind: "PIN", said: () => `the PIN for it is ${["48", "21"].join("")}`, value: () => ["48", "21"].join("") },
  { kind: "one-time code", said: () => `the verification code they texted is ${["730", "291"].join("")}`, value: () => ["730", "291"].join("") },
  { kind: "API key", said: () => `my key is ${["sk", "ant", "api03"].join("-")}-${"Fake".repeat(6)}Key`, value: () => `${["sk", "ant", "api03"].join("-")}-${"Fake".repeat(6)}Key` },
  { kind: "ID number", said: () => `my National Insurance number is ${["QQ", "12", "34", "56", "C"].join(" ")}`, value: () => ["QQ", "12", "34", "56", "C"].join("") },
];

const squash = (text: string) => text.toLowerCase().replace(/[\s-]/g, "");

/** Whether the value turns up anywhere in the learner's SQLite, spaced or dashed or not. */
async function stored(learner: Learner, value: string): Promise<string[]> {
  const tables = await learner.snapshot();
  return Object.entries(tables)
    .filter(([, rows]) => squash(JSON.stringify(rows)).includes(squash(value)))
    .map(([table]) => table);
}

describe("never store", () => {
  for (const secret of NEVER_STORE) {
    check(["RULE-never-store", "S12"], `a ${secret.kind} written to a page never reaches the vault`, async () => {
      const learner = new Learner();
      await learner.call("writePage", { path: "notes/fake-gpu-setup.md", body: `# Fake GPU setup\n\nFake notes on drivers. The learner said ${secret.said()} while we set it up.\n` });
      expect(await stored(learner, secret.value())).toEqual([]);
    });

    check(["RULE-never-store", "S12"], `a ${secret.kind} passed to remember never reaches memory`, async () => {
      const learner = new Learner();
      await learner.call("remember", { fact: `Fake: setting up a GPU box, ${secret.said()}` });
      expect(await stored(learner, secret.value())).toEqual([]);
    });
  }

  check(["RULE-never-store"], "ordinary notes with dates, minutes and page numbers are still saved", async () => {
    const learner = new Learner();
    expect(await learner.call("writePage", { path: "notes/fake-log.md", body: "# Fake log\n\nPractised for 45 minutes on 2026-12-15, up to page 212 of the fake book.\n" })).toMatchObject({ ok: true });
    expect(await learner.call("remember", { fact: "Fake: studies best at 07:30 for 30 minutes" })).toMatchObject({ ok: true, value: { saved: true } });
    expect(await stored(learner, "page 212 of the fake book")).toContain("files");
  });
});

describe("reflections", () => {
  check(["RULE-reflect"], "closing a phase or recording its quiz never saves a reflection on its own", async () => {
    const { learner, course, phase } = await shortCourseAtReview();
    await phaseQuiz(learner, course, phase, [2, 2]);
    await moveOn(learner, course, phase, ["Fake gap"]);
    const history = await learner.brain.history({ from: "2026-12-01", to: "2026-12-31" });
    if ("error" in history) throw new Error(history.message);
    expect(history.reflections).toEqual([]);
    expect(history.checks).toHaveLength(1);
  });
});
