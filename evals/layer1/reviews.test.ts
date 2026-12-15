import { describe, expect } from "vitest";
import type { Course, Step } from "../../workers/mcp/src/contract";
import { callTool, signInToMcp } from "../../workers/mcp/src/testing";
import { shortCourse, study, thirteenWeekCourse, TOPICS, weeksOfSteps } from "./courses";
import { finishPhaseWork, moveOn, withPhases, newShortCourse, newThirteenWeekCourse, passPhase, phaseQuiz, reflection, shortCourseAtReview, WEEK_ONE_SATURDAY } from "./flows";
import { check, done, lastOf, plannedLearner, setClock, stepsOf, upcoming, useSandbox, work, workos } from "./harness";

useSandbox();

const reviewsIn = (course: Course, phaseId: string) => stepsOf(course, course.phases.find((p) => p.id === phaseId)!).filter((s) => s.kind === "review" && s.done_on === null);

describe("reviews", () => {
  check(["R3.1", "AT7"], "every phase of a new course ends in its one required review, added when the plan left it out", async () => {
    const { course } = await newThirteenWeekCourse();
    expect(course.phases).toHaveLength(4);
    for (const phase of course.phases) {
      const own = stepsOf(course, phase).filter((s) => s.done_on === null);
      expect(lastOf(own), phase.title).toMatchObject({ kind: "review", required: true, id: phase.review_step_id });
      expect(own.filter((s) => s.kind === "review"), phase.title).toHaveLength(1);
    }
  });

  check(["R3.1"], "a review listed mid-phase moves to the phase's end, keeping its minutes, and no second one is added", async () => {
    const { learner, goalId } = await plannedLearner();
    const input = thirteenWeekCourse(goalId, { allow_overrun: true });
    input.phases![0].steps!.splice(3, 0, { title: "Fake early review", kind: "review", minutes: 45 });
    const course: Course = await learner.must("createCourse", input);
    const phase = course.phases[0];
    const own = stepsOf(course, phase);
    expect(own.filter((s) => s.kind === "review")).toHaveLength(1);
    expect(lastOf(own)).toMatchObject({ kind: "review", title: "Fake early review", minutes: 45, id: phase.review_step_id });
  });

  check(["R3.2", "AT7"], "removing a review with remove_step_ids is rejected with review_required and changes nothing", async () => {
    const { learner, course } = await newThirteenWeekCourse();
    const result = await learner.call("updateCourse", { id: course.id, reason: "Fake: skip the review", remove_step_ids: [course.phases[0].review_step_id] });
    expect(result).toMatchObject({ ok: false, error: "review_required" });
    expect((await learner.course(course.id)).steps).toEqual(course.steps);
  });

  check(["R3.2"], "turning a review into a study step is rejected with review_required", async () => {
    const { learner, course } = await newThirteenWeekCourse();
    const phase = course.phases[0];
    const steps = stepsOf(course, phase).map(({ id, title, kind, minutes }) => ({ id, title, kind: id === phase.review_step_id ? "study" : kind, minutes }));
    expect(await learner.call("updateCourse", { id: course.id, reason: "Fake: make it a lesson", phases: [{ id: phase.id, steps }] })).toMatchObject({ ok: false, error: "review_required" });
    expect((await learner.course(course.id)).steps).toEqual(course.steps);
  });

  check(["R3.2"], "dropping a review from its phase's steps while the phase stays is rejected with review_required", async () => {
    const { learner, course } = await newThirteenWeekCourse();
    const phase = course.phases[0];
    const steps = work(stepsOf(course, phase)).map(({ id, title, kind, minutes }) => ({ id, title, kind, minutes }));
    expect(await learner.call("updateCourse", { id: course.id, reason: "Fake: no review please", phases: [{ id: phase.id, steps }] })).toMatchObject({ ok: false, error: "review_required" });
    expect((await learner.course(course.id)).steps).toEqual(course.steps);
  });

  check(["R3.4"], "a phase can't pass on a quiz that leaves out one of its topics", async () => {
    const { learner, course, phase } = await shortCourseAtReview();
    const partial = await learner.must("recordCheck", { course_id: course.id, kind: "quiz", phase_id: phase.id, results: [{ topic_id: phase.topic_ids[0], asked: 5, right: 5 }] });
    const reflection_id = await reflection(learner, course);
    expect(phase.topic_ids.length).toBe(2);
    expect(await learner.call("closePhase", { course_id: course.id, phase_id: phase.id, outcome: "passed", check_id: partial.id, reflection_id })).toMatchObject({ ok: false });
    expect((await learner.course(course.id)).phases[0].status).not.toBe("passed");
  });

  check(["R3.4", "AT8"], "a phase can't pass below the pass rule, even when the overall score clears 70%", async () => {
    const { learner, course, phase } = await shortCourseAtReview();
    const check_id = await phaseQuiz(learner, course, phase, [5, 3]);
    const reflection_id = await reflection(learner, course);
    expect(await learner.call("closePhase", { course_id: course.id, phase_id: phase.id, outcome: "passed", check_id, reflection_id })).toMatchObject({ ok: false });
    expect((await learner.course(course.id)).phases[0].status).not.toBe("passed");
  });

  check(["R3.4", "R3.5"], "passing a phase records the quiz, reflection and score, closes its review as a study session and starts the next phase", async () => {
    const { learner, course, phase } = await shortCourseAtReview();
    const { check_id, reflection_id, result } = await passPhase(learner, course, phase);
    expect(result.phase).toMatchObject({ id: phase.id, status: "passed" });
    expect(lastOf(result.phase.reviews)).toMatchObject({ outcome: "passed", check_id, reflection_id, score: 90, date: WEEK_ONE_SATURDAY });
    const after: Course = await learner.course(course.id);
    expect(after.steps.find((s) => s.id === phase.review_step_id)?.done_on).toBe(WEEK_ONE_SATURDAY);
    expect(result.session).toMatchObject({ step_id: phase.review_step_id, kind: "study", date: WEEK_ONE_SATURDAY });
    expect(after.phases[1].status).toBe("active");
  });

  check(["R3.5"], "phase 3 can't be expanded before phase 1's review is logged", async () => {
    const { learner, course } = await newThirteenWeekCourse();
    const result = await learner.call("expandPhase", { course_id: course.id, phase_id: course.phases[2].id, steps: weeksOfSteps(4, [TOPICS[3]], 300) });
    expect(result).toMatchObject({ ok: false, error: "phase_locked" });
    expect((await learner.course(course.id)).phases[2].planned).not.toBeNull();
  });

  check(["R3.5"], "a session in the next phase can't be logged before the review, and the review itself only closes through closePhase", async () => {
    const { learner, course, phase } = await shortCourseAtReview();
    const next = work(stepsOf(course, course.phases[1]))[0];
    expect(await learner.call("logSession", { course_id: course.id, step_id: next.id, kind: "study", minutes: 30, summary: "Fake: jumped ahead" })).toMatchObject({ ok: false, error: "phase_locked" });
    expect(await learner.call("logSession", { course_id: course.id, step_id: phase.review_step_id, kind: "study", minutes: 30, summary: "Fake: called it a review" })).toMatchObject({ ok: false });
    const after: Course = await learner.course(course.id);
    expect(after.steps.find((s) => s.id === phase.review_step_id)?.done_on).toBeNull();
    expect(after.steps.find((s) => s.id === next.id)?.done_on).toBeNull();
  });

  check(["R3.5"], "moving on without the review is recorded with the gaps carried forward, and opens the next phase", async () => {
    const { learner, course, phase } = await shortCourseAtReview();
    const gaps = ["Fake: can't yet estimate KV cache size"];
    const result = await moveOn(learner, course, phase, gaps);
    const after: Course = await learner.course(course.id);
    expect(after.phases[0].status).toBe("moved_on");
    expect(lastOf(after.phases[0].reviews)).toMatchObject({ outcome: "moved_on" });
    expect([...after.phases[0].carried_gaps, ...after.phases[1].carried_gaps]).toEqual(expect.arrayContaining(gaps));
    expect(result.session).toMatchObject({ step_id: phase.review_step_id, kind: "study" });
    const next = work(stepsOf(after, after.phases[1]))[0];
    expect(await learner.call("logSession", { course_id: course.id, step_id: next.id, kind: "study", minutes: 30, summary: "Fake: next phase" })).toMatchObject({ ok: true });
  });

  check(["AT8", "R3.5", "R3.7", "RULE-completed"], "a failed review adds catch-up sessions and a fresh review, pushes later dates back and keeps the next phase locked", async () => {
    const { learner, course, phase } = await shortCourseAtReview();
    const doneBefore = done(course);
    const laterBefore = stepsOf(course, course.phases[1]).map((s) => s.scheduled_date!);
    const check_id = await phaseQuiz(learner, course, phase, [2, 3]);
    const reflection_id = await reflection(learner, course);
    expect(await learner.call("closePhase", { course_id: course.id, phase_id: phase.id, outcome: "passed", check_id, reflection_id })).toMatchObject({ ok: false });
    const catchUp = [study(901, TOPICS[0]), study(902, TOPICS[1])];
    const gaps = ["Fake: mixes up prefill and decode", "Fake: can't size the cache"];
    await learner.must("closePhase", { course_id: course.id, phase_id: phase.id, outcome: "extended", check_id, reflection_id, catch_up: catchUp, gaps });
    const after: Course = await learner.course(course.id);
    const extended = after.phases[0];
    expect(extended.status).toBe("extended");
    expect(lastOf(extended.reviews)).toMatchObject({ outcome: "extended", check_id, score: 50 });
    const open = stepsOf(after, extended).filter((s) => s.done_on === null);
    expect(open.map((s) => s.title)).toEqual([...catchUp.map((s) => s.title), expect.any(String)]);
    expect(lastOf(open)).toMatchObject({ kind: "review", required: true, id: extended.review_step_id });
    expect(extended.review_step_id).not.toBe(phase.review_step_id);
    for (const step of doneBefore) expect(after.steps.find((s) => s.id === step.id)).toEqual(step);
    const laterAfter = stepsOf(after, after.phases[1]).map((s) => s.scheduled_date!);
    laterAfter.forEach((date, i) => expect(date >= laterBefore[i], `phase 2 step ${i + 1} moved earlier`).toBe(true));
    expect(laterAfter[0] > laterBefore[0], "phase 2 starts later").toBe(true);
    expect(after.phases[1].status).toBe("planned");
    expect(await learner.call("expandPhase", { course_id: course.id, phase_id: after.phases[2].id, steps: weeksOfSteps(1, [TOPICS[2]], 400) })).toMatchObject({ ok: false, error: "phase_locked" });
    expect(after.topics.every((t) => t.level === null)).toBe(true);
  });

  check(["R3.6", "AT9"], "a weekly check and a phase review in the same week are one sitting, so check_due isn't shown on its own", async () => {
    const { learner, course } = await shortCourseAtReview();
    const summary = await learner.summary();
    expect(summary.review_due).toMatchObject({ kind: "both", phase_id: course.phases[0].id, step_id: course.phases[0].review_step_id });
    expect(summary.check_due).toBe(false);
  });

  check(["R3.6", "AT9"], "one quiz and one reflection settle both the weekly check and the phase review", async () => {
    const { learner, course, phase } = await shortCourseAtReview();
    await passPhase(learner, course, phase);
    const summary = await learner.summary();
    expect(summary.review_due).toBeNull();
    expect(summary.check_due).toBe(false);
    const history = await learner.brain.history({ from: "2026-12-01", to: WEEK_ONE_SATURDAY });
    if ("error" in history) throw new Error(history.message);
    expect(history.checks).toHaveLength(1);
    expect(history.reflections).toHaveLength(1);
  });

  check(["R6.7"], "open_pearl says a phase review is due when the next step is the review", async () => {
    const { learner, course } = await newShortCourse();
    setClock("2026-12-21T18:00:00Z");
    await reflection(learner, course);
    setClock(`${WEEK_ONE_SATURDAY}T18:00:00Z`);
    await finishPhaseWork(learner, course, course.phases[0], WEEK_ONE_SATURDAY);
    const summary = await learner.summary();
    expect(summary.review_due).toMatchObject({ kind: "phase", phase_id: course.phases[0].id });
    const token = await signInToMcp(learner.sub, workos);
    const opened = await callTool(token, "open_pearl");
    expect(opened.data.summary.review_due).toMatchObject({ kind: "phase" });
    expect(opened.text).toMatch(/phase review/i);
  });

  check(["R7.1", "R7.3"], "the course screen gets the phases with their review checkpoints and a dated week ahead", async () => {
    const { learner, course } = await newShortCourse();
    setClock("2026-12-21T09:00:00Z");
    const screen = await learner.brain.screen(course.id);
    if ("error" in screen) throw new Error(screen.message);
    expect(screen.course?.phases.map((p) => p.review_step_id)).toEqual(course.phases.map((p) => p.review_step_id));
    expect(screen.week).toHaveLength(7);
    expect(screen.week[0].date).toBe("2026-12-21");
    const dated: Step[] = screen.week.flatMap((day) => day.steps);
    expect(dated.length).toBeGreaterThanOrEqual(5);
    for (const day of screen.week) for (const step of day.steps) expect(step.scheduled_date, step.title).toBe(day.date);
  });

  check(["R3.1", "AT7"], "a newly expanded phase ends in its review even when the expansion left it out", async () => {
    const { learner, goalId } = await plannedLearner();
    const course = withPhases(await learner.must("createCourse", shortCourse(goalId)), 3);
    setClock(`${WEEK_ONE_SATURDAY}T18:00:00Z`);
    await moveOn(learner, course, course.phases[0], ["Fake gap"]);
    const expanded: Course = await learner.must("expandPhase", { course_id: course.id, phase_id: course.phases[2].id, steps: weeksOfSteps(1, [TOPICS[2]], 400) });
    const phase = expanded.phases[2];
    expect(reviewsIn(expanded, phase.id)).toHaveLength(1);
    expect(lastOf(stepsOf(expanded, phase))).toMatchObject({ kind: "review", id: phase.review_step_id, required: true });
    expect(upcoming(expanded).filter((s) => s.phase_id !== course.phases[0].id).every((s) => s.scheduled_date !== null)).toBe(true);
  });
});
