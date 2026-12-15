import { describe, expect } from "vitest";
import { flatCourse, HORIZON_END, RICH_STEP, SCHEDULE, START, study, thirteenWeekCourse } from "./courses";
import { check, lastOf, plannedLearner, stepsOf, useSandbox, work } from "./harness";

useSandbox();

describe("schema", () => {
  check(["R1.1"], "every step of a new course belongs to one of its phases", async () => {
    const { learner, goalId } = await plannedLearner();
    const course = await learner.must("createCourse", thirteenWeekCourse(goalId));
    expect(course.phases).toHaveLength(4);
    const phaseIds = new Set(course.phases.map((phase: { id: string }) => phase.id));
    expect(course.steps.length).toBeGreaterThan(0);
    for (const step of course.steps) expect(phaseIds.has(step.phase_id), `${step.title} has phase_id "${step.phase_id}"`).toBe(true);
  });

  check(["R1.2"], "a session's objectives, outline, resources, output, check question and checklist read back as saved", async () => {
    const { learner, goalId } = await plannedLearner();
    const course = await learner.must("createCourse", thirteenWeekCourse(goalId));
    const saved = course.steps.find((step: { title: string }) => step.title === RICH_STEP.title);
    expect(saved).toMatchObject({
      objectives: RICH_STEP.objectives,
      outline: RICH_STEP.outline,
      resources: RICH_STEP.resources,
      output: RICH_STEP.output,
      check_question: RICH_STEP.check_question,
      checklist: RICH_STEP.checklist,
    });
    expect(saved.scheduled_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  check(["R1.2"], "a session without the new fields is valid and reads back with empty defaults", async () => {
    const { learner, goalId } = await plannedLearner();
    const input = thirteenWeekCourse(goalId);
    input.phases![0].steps![0] = { title: "Fake bare study", kind: "study", minutes: 30 };
    const course = await learner.must("createCourse", input);
    const bare = course.steps.find((step: { title: string }) => step.title === "Fake bare study");
    expect(bare).toMatchObject({ objectives: [], outline: [], resources: [], output: "", check_question: "", checklist: [], topic: "", detail: "" });
    expect(bare.scheduled_date).not.toBeNull();
  });

  check(["R1.3"], "each phase's review step has its phase, a quiz on the phase's topics with the pass rule, and is required", async () => {
    const { learner, goalId } = await plannedLearner();
    const course = await learner.must("createCourse", thirteenWeekCourse(goalId));
    expect(course.phases).toHaveLength(4);
    for (const phase of course.phases) {
      const review = course.steps.find((step: { id: string }) => step.id === phase.review_step_id);
      expect(review, `${phase.title} has no review step`).toBeDefined();
      expect(review).toMatchObject({ kind: "review", phase_id: phase.id, required: true, minutes: 30 });
      expect([...review.quiz.topic_ids].sort()).toEqual([...phase.topic_ids].sort());
      expect(review.quiz.question_count).toBeGreaterThanOrEqual(1);
      expect(review.quiz.pass_rule).toEqual({ min_percent: 70, every_topic: true });
    }
  });

  check(["R1.4"], "a course keeps its start date, horizon, schedule and the target end date the horizon gives", async () => {
    const { learner, goalId } = await plannedLearner();
    const course = await learner.must("createCourse", thirteenWeekCourse(goalId));
    expect(course).toMatchObject({ start_date: START, horizon_weeks: 13, schedule: SCHEDULE, target_end_date: HORIZON_END });
    const read = await learner.course(course.id);
    expect(read).toMatchObject({ start_date: START, horizon_weeks: 13, schedule: SCHEDULE, target_end_date: HORIZON_END });
  });

  check(["R1.1", "R1.2", "AT6"], "a course in the shape saved before phases is still accepted, in one phase ending in its review", async () => {
    const { learner, goalId } = await plannedLearner();
    const course = await learner.must("createCourse", flatCourse(goalId));
    expect(course.phases).toHaveLength(1);
    const [phase] = course.phases;
    expect(work(stepsOf(course, phase)).map((step) => step.title)).toEqual(flatCourse().steps!.map((step) => step.title));
    expect(lastOf(stepsOf(course, phase))).toMatchObject({ kind: "review", id: phase.review_step_id });
  });

  check(["AT4", "R1.2"], "an outline whose parts don't add up to the session's minutes is rejected by every write that takes sessions", async () => {
    const { learner, goalId } = await plannedLearner();
    const broken = { ...study(1, "Fake serving basics"), outline: [{ label: "Fake reading", minutes: 20, kind: "reading" as const }] };
    const input = thirteenWeekCourse(goalId);
    input.phases![0].steps![0] = broken;
    expect(await learner.call("createCourse", input)).toMatchObject({ ok: false, error: "invalid_input" });
    expect(await learner.call("previewCourse", input)).toMatchObject({ ok: false, error: "invalid_input" });
    expect(await learner.call("importPlan", { source_text: "Fake pasted syllabus with enough words in it.", draft: input, apparent_goal: "Fake goal", mode: "new_course" })).toMatchObject({ ok: false, error: "invalid_input" });
    expect(await learner.call("updateCourse", { id: "co_fake000001", reason: "Fake change", steps: [broken] })).toMatchObject({ ok: false, error: "invalid_input" });
    expect(await learner.call("expandPhase", { course_id: "co_fake000001", phase_id: "ph_fake000001", steps: [broken] })).toMatchObject({ ok: false, error: "invalid_input" });
    expect(await learner.call("closePhase", { phase_id: "ph_fake000001", outcome: "extended", catch_up: [broken] })).toMatchObject({ ok: false, error: "invalid_input" });
  });

  check(["AT4"], "an outline that adds up is accepted and kept part by part", async () => {
    const { learner, goalId } = await plannedLearner();
    const course = await learner.must("createCourse", thirteenWeekCourse(goalId));
    for (const step of course.steps) {
      if (!step.outline.length) continue;
      expect(step.outline.reduce((sum: number, part: { minutes: number }) => sum + part.minutes, 0), step.title).toBe(step.minutes);
    }
    expect(course.steps.filter((step: { outline: unknown[] }) => step.outline.length).length).toBeGreaterThanOrEqual(28);
  });
});
