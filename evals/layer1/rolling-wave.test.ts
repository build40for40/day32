import { describe, expect } from "vitest";
import type { Course } from "../../workers/mcp/src/contract";
import { study, thirteenWeekCourse, TOPICS, weeksOfSteps } from "./courses";
import { moveOn, newThirteenWeekCourse, shortCourseAtReview } from "./flows";
import { check, done, lastOf, plannedLearner, setClock, stepsOf, upcoming, useSandbox, work } from "./harness";

useSandbox();

describe("rolling wave", () => {
  check(["R4.1", "AT1"], "a 13-week course of 78 sessions holds every phase, with only the first two written out", async () => {
    const { course } = await newThirteenWeekCourse();
    expect(course.phases.map((p) => [p.week_start, p.week_end])).toEqual([
      [1, 3],
      [4, 6],
      [7, 10],
      [11, 13],
    ]);
    const [one, two, three, four] = course.phases;
    for (const phase of [one, two]) {
      expect(phase.planned, phase.title).toBeNull();
      expect(work(stepsOf(course, phase)).length, phase.title).toBe(17);
    }
    for (const phase of [three, four]) {
      expect(phase.planned, phase.title).not.toBeNull();
      expect(stepsOf(course, phase).map((s) => s.kind), phase.title).toEqual(["review"]);
    }
    const written = work(course.steps).length;
    const planned = [three, four].reduce((sum, p) => sum + p.planned!.study_sessions + p.planned!.practice_sessions, 0);
    const reviews = course.steps.filter((s) => s.kind === "review").length;
    expect(written + planned + reviews).toBe(78);
    expect(course.steps.length).toBeLessThanOrEqual(40);
  });

  check(["R4.1"], "a new course can't write out phases after the second, or leave either of the first two empty", async () => {
    const { learner, goalId } = await plannedLearner();
    const early = thirteenWeekCourse(goalId);
    early.phases![2] = { ...early.phases![2], planned: undefined, steps: weeksOfSteps(4, [TOPICS[3]], 200) };
    expect(await learner.call("createCourse", early)).toMatchObject({ ok: false, error: "invalid_input" });
    const empty = thirteenWeekCourse(goalId);
    empty.phases![1] = { ...empty.phases![1], steps: [] };
    expect(await learner.call("createCourse", empty)).toMatchObject({ ok: false, error: "invalid_input" });
    expect((await learner.summary()).courses).toEqual([]);
  });

  check(["R4.2", "AT7", "RULE-completed"], "expandPhase writes out a phase once its gate is open, past the old 40-step course cap, ending in its review", async () => {
    const { learner, course } = await newThirteenWeekCourse();
    setClock("2026-12-21T18:00:00Z");
    const [first] = upcoming(course);
    await learner.must("logSession", { course_id: course.id, step_id: first.id, date: "2026-12-21", kind: "study", minutes: 30, summary: "Fake first session" });
    const before: Course = await learner.course(course.id);
    await moveOn(learner, before, before.phases[0], ["Fake: KV cache maths still shaky"]);
    const sessions = weeksOfSteps(4, [TOPICS[3]], 300);
    const expanded: Course = await learner.must("expandPhase", { course_id: course.id, phase_id: course.phases[2].id, steps: sessions });
    const phase = expanded.phases[2];
    expect(phase.planned).toBeNull();
    expect(work(stepsOf(expanded, phase)).map((s) => s.title)).toEqual(sessions.map((s) => s.title));
    expect(lastOf(stepsOf(expanded, phase))).toMatchObject({ kind: "review", required: true, id: phase.review_step_id });
    expect(stepsOf(expanded, phase).every((s) => s.scheduled_date !== null)).toBe(true);
    expect(expanded.steps.length).toBeGreaterThan(40);
    expect(done(expanded).filter((s) => s.id === first.id)).toEqual(done(before).filter((s) => s.id === first.id));
  });

  check(["R4.2"], "expandPhase caps a phase at 40 sessions", async () => {
    const { learner, course } = await newThirteenWeekCourse();
    const tooMany = Array.from({ length: 41 }, (_, i) => study(i + 1, TOPICS[3]));
    expect(await learner.call("expandPhase", { course_id: course.id, phase_id: course.phases[2].id, steps: tooMany })).toMatchObject({ ok: false, error: "invalid_input" });
  });

  check(["R4.3", "R3.5"], "expansion is due within a week of an unexpanded phase, and only once its gate is open", async () => {
    const { learner, course } = await shortCourseAtReview();
    setClock("2026-12-28T09:00:00Z");
    expect((await learner.summary()).expansion_due).toBeNull();
    await moveOn(learner, course, course.phases[0], ["Fake: carried gap"]);
    const due = (await learner.summary()).expansion_due;
    expect(due?.phase_id).toBe(course.phases[2].id);
    expect(due!.starts >= "2026-12-28" && due!.starts <= "2027-01-04", `starts ${due!.starts}`).toBe(true);
  });
});
