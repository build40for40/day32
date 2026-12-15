import { describe, expect, it } from "vitest";
import { createCourseInput, importPlanInput, isBrainError, type BrainError, type CourseDraftInput, type ImportPlanInput, type ImportResult, type SetProfileInput, type StepInput } from "../contract";
import { withSql } from "../testing";
import { createCourse, previewCourse } from "./courses";
import { setGoal } from "./goals";
import { goalsMatch, importPlan } from "./import";
import { toJson } from "./json";
import { normalizePhase, normalizeStep } from "./plan";
import { setProfile } from "./profile";
import { insertTopic } from "./topics";

const NOW = new Date("2026-12-15T09:00:00Z");
const FIVE_BY_30_ONE_BY_90: SetProfileInput = { study: { minutes: 30, per_week: 5 }, practice: { minutes: 90, per_week: 1 } };
const BUSINESS_GOAL = {
  x: "Fake CTO who uses AI tools daily but can't see where inference makes money",
  y: "Spot opportunities in AI inference and build a business around one",
};
const INTERVIEW_GOAL = "Pass interviews for an inference engineering role";

/** A fictional plan a learner might paste in, as text. */
const INFERENCE_PLAN_TEXT = `8 weeks to inference engineer interviews (a fictional plan)

Weeks 1 to 3, LLM inference fundamentals. Purpose: know what happens between a prompt and a token, and where the time goes.
- Prefill and decode, step by step. Tokens, logits and sampling. Memory bandwidth as the bottleneck.
- The KV cache. Read the PagedAttention paper end to end and reproduce its numbers. Bookmark the vLLM docs.
- Batching: static, dynamic, continuous. Quantisation basics. Speculative decoding.
Each Saturday, a hands-on lab: time prefill and decode, add a KV cache to a toy decoder, benchmark batch sizes.

Weeks 4 to 6, serving and routing. Purpose: run models behind an API and send each request to the cheapest model that can answer it.
- Serving engines compared, OpenAI-compatible APIs, autoscaling on GPUs.
- Routing by difficulty, cascades and fallbacks, measuring quality per route.
- Cost per million tokens, latency budgets, caching responses.
Labs: serve a small model, build a two-model router, cut cost by a third without losing quality.

Weeks 7 to 8, interview prep. Purpose: explain all of it out loud under time pressure.
- Inference system design drills, back-of-envelope GPU maths, explaining trade-offs.
- Mock interviews, a written design doc, a final review of weak spots.`;

const study = (title: string, extra: Partial<StepInput> = {}): StepInput => ({ title, kind: "study", minutes: 30, ...extra });
const practice = (title: string, extra: Partial<StepInput> = {}): StepInput => ({ title, kind: "practice", minutes: 90, ...extra });

/** The same plan as the chat model would structure it, with no reviews: importPlan adds them. */
const INFERENCE_PLAN_DRAFT: CourseDraftInput = {
  title: "Fake inference engineer in 8 weeks",
  summary: "LLM inference fundamentals, then serving and routing, then interview prep.",
  colour: "indigo",
  success: "Explains an inference system design out loud and passes a mock interview",
  next_action: "Watch a forward pass, prefill then decode",
  milestones: [
    { title: "Explains a forward pass and the KV cache", done: false },
    { title: "Built a cost-aware router", done: false },
    { title: "Passed a mock inference interview", done: false },
  ],
  topics: [{ name: "Transformer inference" }, { name: "KV cache and batching" }, { name: "Serving engines" }, { name: "Model routing" }, { name: "Inference system design" }],
  start_date: "2026-12-21",
  horizon_weeks: 8,
  schedule: { study_days: ["Mon", "Tue", "Wed", "Thu", "Fri"], practice_days: ["Sat"] },
  phases: [
    {
      title: "Inference fundamentals",
      purpose: "Know what happens between a prompt and a token, and where the time goes.",
      week_start: 1,
      week_end: 3,
      exit_criteria: ["Explains prefill against decode", "Explains why the KV cache saves time and costs memory"],
      topics: ["Transformer inference", "KV cache and batching"],
      milestone: "Explains a forward pass and the KV cache",
      steps: [
        study("Prefill and decode, step by step", {
          topic: "Transformer inference",
          objectives: ["Tell prefill from decode"],
          outline: [
            { label: "Prefill, the whole prompt at once", minutes: 12, kind: "concept" },
            { label: "Decode, one token at a time", minutes: 12, kind: "concept" },
            { label: "Sketch both on paper", minutes: 6, kind: "check" },
          ],
          resources: [{ title: "Fake notes on transformer inference", kind: "article" }],
          checklist: ["Draw prefill", "Draw decode"],
        }),
        study("Tokens, logits and sampling", { topic: "Transformer inference" }),
        study("Memory bandwidth as the bottleneck", { topic: "Transformer inference" }),
        practice("Time a small model's prefill and decode", { output: "A table of prefill and decode times" }),
        study("How the KV cache works", { topic: "KV cache and batching" }),
        study("Read the PagedAttention paper end to end and reproduce its numbers", { minutes: 180, resources: [{ title: "PagedAttention paper", kind: "paper" }] }),
        study("Bookmark the vLLM docs", { minutes: 5 }),
        practice("Add a KV cache to a toy decoder"),
        study("Static, dynamic and continuous batching", { topic: "KV cache and batching" }),
        study("Quantisation basics"),
        study("Speculative decoding", { checklist: ["Draft model", "Verify step", "Acceptance rate", "When it doesn't help"] }),
        practice("Benchmark batch sizes"),
      ],
    },
    {
      title: "Serving and routing",
      purpose: "Run models behind an API and send each request to the cheapest model that can answer it.",
      week_start: 4,
      week_end: 6,
      exit_criteria: ["Serves a model behind an API", "Routes requests by difficulty and measures quality per route"],
      topics: ["Serving engines", "Model routing"],
      milestone: "Built a cost-aware router",
      steps: [
        study("Serving engines compared"),
        study("OpenAI-compatible APIs"),
        study("Autoscaling on GPUs"),
        practice("Serve a small model"),
        study("Routing by difficulty"),
        study("Cascades and fallbacks"),
        study("Measuring quality per route"),
        practice("Build a two-model router"),
        study("Cost per million tokens"),
        study("Latency budgets"),
        study("Caching responses"),
        practice("Cut cost by a third without losing quality"),
      ],
    },
    {
      title: "Interview prep",
      purpose: "Explain all of it out loud under time pressure.",
      week_start: 7,
      week_end: 8,
      exit_criteria: ["Answers an inference system design question in 45 minutes"],
      topics: ["Inference system design"],
      milestone: "Passed a mock inference interview",
      steps: [
        study("Inference system design drills"),
        study("Back-of-envelope GPU maths"),
        study("Explaining trade-offs"),
        practice("Mock interview"),
        study("Write a design doc"),
        study("Final review of weak spots"),
        practice("Second mock interview"),
      ],
    },
  ],
};

const importInput = (overrides: Partial<ImportPlanInput> = {}, draft: CourseDraftInput = INFERENCE_PLAN_DRAFT): ImportPlanInput =>
  importPlanInput.parse({ source_text: INFERENCE_PLAN_TEXT, draft, apparent_goal: INTERVIEW_GOAL, mode: "new_course", ...overrides });

const imported = (result: ImportResult | BrainError): ImportResult => {
  if (isBrainError(result)) throw new Error(result.message);
  return result;
};

/** Every row of every table, the vault's files and versions included. */
function snapshot(sql: SqlStorage): Record<string, unknown[]> {
  const tables = sql.exec<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name").toArray();
  return Object.fromEntries(tables.map(({ name }) => [name, sql.exec(`SELECT * FROM "${name}"`).toArray()]));
}

function seed(sql: SqlStorage, profile: SetProfileInput = FIVE_BY_30_ONE_BY_90) {
  setProfile(sql, profile, NOW);
  const goal = setGoal(sql, BUSINESS_GOAL, NOW);
  if (isBrainError(goal)) throw new Error(goal.message);
  return goal;
}

/** An active course on the business goal with two phases, the first written out and holding one step the plan also has. */
function seedCourse(sql: SqlStorage, goalId: string): string {
  const id = "co_fakemerg01";
  const at = NOW.toISOString();
  sql.exec("INSERT INTO courses (id, goal_id, title, success, next_action, created_at, updated_at) VALUES (?, ?, 'Fake inference business', 'Fake success', 'Fake next', ?, ?)", id, goalId, at, at);
  const fundamentals = insertTopic(sql, id, { name: "Transformer inference" }, NOW);
  const business = insertTopic(sql, id, { name: "Fake business models" }, NOW);
  const phases = [
    normalizePhase({ id: "ph_fakemerg01", title: "Inference fundamentals", week_start: 1, week_end: 2, topic_ids: [fundamentals.id], review_step_id: "st_fakemerg03", status: "active", exit_criteria: ["Fake exit"] }),
    normalizePhase({ id: "ph_fakemerg02", title: "Fake business models", week_start: 3, week_end: 4, topic_ids: [business.id], review_step_id: "st_fakemerg04", planned: { study_sessions: 5, practice_sessions: 1, minutes: 240 }, exit_criteria: ["Fake exit"] }),
  ];
  const steps = [
    normalizeStep({ id: "st_fakemerg01", phase_id: "ph_fakemerg01", title: "Prefill and decode, step by step", kind: "study", minutes: 30, done_on: "2026-12-14" }),
    normalizeStep({ id: "st_fakemerg02", phase_id: "ph_fakemerg01", title: "Fake market map", kind: "study", minutes: 30 }),
    normalizeStep({ id: "st_fakemerg03", phase_id: "ph_fakemerg01", title: "Review: Inference fundamentals", kind: "review", minutes: 30 }),
    normalizeStep({ id: "st_fakemerg04", phase_id: "ph_fakemerg02", title: "Review: Fake business models", kind: "review", minutes: 30 }),
  ];
  sql.exec("UPDATE courses SET phases = ?, steps = ?, start_date = '2026-12-14', horizon_weeks = 4 WHERE id = ?", toJson(phases), toJson(steps), id);
  return id;
}

describe("importPlan", () => {
  it("flags an interview prep plan against a business goal and saves nothing", async () => {
    const { result, before, after, goalId } = await withSql((sql) => {
      const goal = seed(sql);
      const before = snapshot(sql);
      const result = imported(importPlan(sql, importInput(), NOW));
      return { result, before, after: snapshot(sql), goalId: goal.id };
    });
    expect(result.goal_check).toEqual({ active_goal: expect.objectContaining({ id: goalId }), compared_goal: BUSINESS_GOAL.y, apparent_goal: INTERVIEW_GOAL, differs: true, needs_choice: true });
    expect(Object.keys(before)).toEqual(expect.arrayContaining(["courses", "topics", "goals", "profile", "files", "file_versions", "sessions", "checks"]));
    expect(after).toEqual(before);
  });

  it("returns a draft createCourse takes, each phase ending in one review and later phases held as planned sessions", async () => {
    const { draft, fit, preview, created } = await withSql((sql) => {
      seed(sql);
      const { draft, fit } = imported(importPlan(sql, importInput(), NOW));
      const parsed = createCourseInput.parse(draft);
      return { draft, fit, preview: previewCourse(sql, parsed, NOW), created: createCourse(sql, parsed, NOW) };
    });
    expect(preview).toMatchObject({ fit });
    if (isBrainError(created)) throw new Error(created.message);
    expect(created.phases.map((phase) => phase.status)).toEqual(["active", "planned", "planned"]);
    for (const phase of draft.phases!) {
      expect(phase.steps!.filter((step) => step.kind === "review")).toHaveLength(1);
      expect(phase.steps!.at(-1)).toMatchObject({ kind: "review", minutes: 30, title: `Review: ${phase.title}`, quiz: { question_count: 5 } });
    }
    expect(draft.phases!.map((phase) => phase.steps!.length)).toEqual([13, 13, 1]);
    expect(draft.phases![2].planned).toEqual({ study_sessions: 5, practice_sessions: 2, minutes: 330 });
    expect(draft.phases![2].description).toContain("Mock interview");
    expect(draft.phases![0].steps![0]).toEqual(INFERENCE_PLAN_DRAFT.phases![0].steps![0]);
    expect(draft.horizon_weeks).toBe(8);
    expect(draft.source_text).toBe(INFERENCE_PLAN_TEXT);
  });

  it("moves a review the draft put first to the end of its phase", async () => {
    const [first, ...rest] = INFERENCE_PLAN_DRAFT.phases!;
    const withReview = { ...INFERENCE_PLAN_DRAFT, phases: [{ ...first, steps: [{ title: "Fake check-in", kind: "review" as const, minutes: 45 }, ...first.steps!] }, ...rest] };
    const { draft } = await withSql((sql) => {
      seed(sql);
      return imported(importPlan(sql, importInput({}, withReview), NOW));
    });
    const steps = draft.phases![0].steps!;
    expect(steps.filter((step) => step.kind === "review")).toHaveLength(1);
    expect(steps.at(-1)).toMatchObject({ title: "Fake check-in", kind: "review", minutes: 45 });
  });

  it("reports the fit against the learner's time, with the shortfall when it doesn't", async () => {
    const [fits, short] = await withSql((sql) => {
      seed(sql);
      const fits = imported(importPlan(sql, importInput(), NOW)).fit;
      setProfile(sql, { study: { minutes: 10, per_week: 5 } }, NOW);
      return [fits, imported(importPlan(sql, importInput(), NOW)).fit];
    });
    expect(fits).toMatchObject({ fits: true, shortfall_minutes: 0, practice: { needed: 720, available: 720 } });
    expect(fits.per_week.map((week) => week.week)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(short.fits).toBe(false);
    expect(short.shortfall_minutes).toBe(Math.max(0, short.study.needed - short.study.available) + Math.max(0, short.practice.needed - short.practice.available));
    expect(short.shortfall_minutes).toBeGreaterThan(0);
    expect(short.extra_weeks_needed).toBeGreaterThan(0);
  });

  it("flags steps far bigger or smaller than one sitting", async () => {
    const { flags } = await withSql((sql) => {
      seed(sql);
      return imported(importPlan(sql, importInput(), NOW));
    });
    expect(flags.map(({ phase_index, step_index, title, issue }) => ({ phase_index, step_index, title, issue }))).toEqual([
      { phase_index: 0, step_index: 5, title: "Read the PagedAttention paper end to end and reproduce its numbers", issue: "too_big" },
      { phase_index: 0, step_index: 6, title: "Bookmark the vLLM docs", issue: "too_small" },
      { phase_index: 0, step_index: 10, title: "Speculative decoding", issue: "too_big" },
    ]);
    expect(flags[0].message).toContain("about 6 of their 30-minute study sittings");
  });

  it("compares with the newest active goal, or goal_id when given", async () => {
    const { newest, chosen, same, businessId } = await withSql((sql) => {
      const business = seed(sql);
      const interview = setGoal(sql, { x: "Fake engineer outside AI", y: "Land an inference engineering role" }, NOW);
      if (isBrainError(interview)) throw new Error(interview.message);
      const check = (overrides: Partial<ImportPlanInput>) => imported(importPlan(sql, importInput(overrides), NOW)).goal_check;
      return {
        newest: check({}),
        chosen: check({ goal_id: business.id }),
        same: check({ goal_id: business.id, apparent_goal: "Build a business on AI inference opportunities" }),
        businessId: business.id,
      };
    });
    expect(newest).toMatchObject({ active_goal: { y: "Land an inference engineering role" }, differs: false, needs_choice: false });
    expect(chosen).toMatchObject({ active_goal: { id: businessId }, differs: true, needs_choice: true });
    expect(same).toMatchObject({ active_goal: { id: businessId }, differs: false, needs_choice: false });
  });

  it("before anything is saved, compares with the goal they stated and checks the fit against the time they gave", async () => {
    const result = await withSql((sql) => imported(importPlan(sql, importInput({ goal: BUSINESS_GOAL.y, study: { minutes: 30, per_week: 5 }, practice: { minutes: 90, per_week: 1 } }), NOW)));
    expect(result.goal_check).toEqual({ active_goal: null, compared_goal: BUSINESS_GOAL.y, apparent_goal: INTERVIEW_GOAL, differs: true, needs_choice: true });
    expect(result.fit.study.available).toBeGreaterThan(0);
    expect(result.fit.practice.available).toBeGreaterThan(0);
  });

  it("refuses a draft it can't check", async () => {
    const [first, second, third] = INFERENCE_PLAN_DRAFT.phases!;
    const results = await withSql((sql) => {
      seed(sql);
      return {
        noGoal: importPlan(sql, importInput({ goal_id: "gl_fakegoal01" }), NOW),
        unknownTopic: importPlan(sql, importInput({}, { ...INFERENCE_PLAN_DRAFT, phases: [{ ...first, topics: ["Fake GPU kernels"] }, second, third] }), NOW),
        noPhases: importPlan(sql, importInput({}, { ...INFERENCE_PLAN_DRAFT, phases: undefined, steps: first.steps }), NOW),
        secondUnwritten: importPlan(sql, importInput({}, { ...INFERENCE_PLAN_DRAFT, phases: [first, { ...second, steps: undefined, planned: { study_sessions: 9, practice_sessions: 3, minutes: 540 } }, third] }), NOW),
        courseForNew: importPlan(sql, importInput({ course_id: "co_fakemerg01" }), NOW),
        nothingToMerge: importPlan(sql, importInput({ mode: "merge" }), NOW),
      };
    });
    expect(results.noGoal).toMatchObject({ error: "goal_not_found" });
    expect(results.unknownTopic).toMatchObject({ error: "invalid_input", message: expect.stringContaining("Fake GPU kernels") });
    expect(results.noPhases).toMatchObject({ error: "invalid_input" });
    expect(results.secondUnwritten).toMatchObject({ error: "invalid_input", message: expect.stringContaining("phase 2") });
    expect(results.courseForNew).toMatchObject({ error: "invalid_input" });
    expect(results.nothingToMerge).toMatchObject({ error: "course_not_found" });
  });

  it("rejects a session whose outline doesn't add up to its minutes", () => {
    const [first, ...rest] = INFERENCE_PLAN_DRAFT.phases!;
    const draft = { ...INFERENCE_PLAN_DRAFT, phases: [{ ...first, steps: [study("Fake bad outline", { outline: [{ label: "Fake part", minutes: 20, kind: "concept" }] }), ...first.steps!] }, ...rest] };
    expect(importPlanInput.safeParse({ source_text: INFERENCE_PLAN_TEXT, draft, apparent_goal: INTERVIEW_GOAL, mode: "new_course" }).success).toBe(false);
  });

  it("in merge mode reports what it would add to the active course, and saves nothing", async () => {
    const { result, before, after, courseId } = await withSql((sql) => {
      const goal = seed(sql);
      const courseId = seedCourse(sql, goal.id);
      const before = snapshot(sql);
      const result = imported(importPlan(sql, importInput({ mode: "merge" }), NOW));
      return { result, before, after: snapshot(sql), courseId };
    });
    expect(after).toEqual(before);
    const merge = result.merge!;
    expect(merge.course_id).toBe(courseId);
    expect(merge.topics_added).toEqual(["KV cache and batching", "Serving engines", "Model routing", "Inference system design"]);
    expect(merge.steps_added).toHaveLength(11);
    expect(merge.steps_added.every((step) => step.phase_id === "ph_fakemerg01" && step.written_out)).toBe(true);
    expect(merge.steps_added.map((step) => step.title)).not.toContain("Prefill and decode, step by step");
    expect(merge.phases_added.map(({ title, week_start, week_end, written_out }) => ({ title, week_start, week_end, written_out }))).toEqual([
      { title: "Serving and routing", week_start: 5, week_end: 7, written_out: false },
      { title: "Interview prep", week_start: 8, week_end: 9, written_out: false },
    ]);
    expect(merge.phases_added[1].steps.at(-1)).toBe("Review: Interview prep");
    expect(result.goal_check.differs).toBe(true);
    expect(result.fit.per_week.at(-1)!.week).toBeGreaterThanOrEqual(9);
  });
});

describe("goalsMatch", () => {
  it("matches goals that share most of their key words, whatever the word forms", () => {
    expect(goalsMatch("Build an inference business", "Building businesses on inference")).toBe(true);
    expect(goalsMatch(BUSINESS_GOAL.y, INTERVIEW_GOAL)).toBe(false);
    expect(goalsMatch(BUSINESS_GOAL.y, "Spot AI inference opportunities and build a business")).toBe(true);
    expect(goalsMatch("", INTERVIEW_GOAL)).toBe(false);
  });

  it("tells apart a short goal that shares the field but aims elsewhere", () => {
    expect(goalsMatch(BUSINESS_GOAL.y, "AI inference interview prep")).toBe(false);
    expect(goalsMatch(BUSINESS_GOAL.y, "Get an AI inference job")).toBe(false);
  });
});
