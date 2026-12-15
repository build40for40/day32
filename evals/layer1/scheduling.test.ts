import { describe, expect } from "vitest";
import type { Course, Step } from "../../workers/mcp/src/contract";
import { HORIZON_END, SCHEDULE, START, study, thirteenWeekCourse } from "./courses";
import { addDays, check, COMMITMENTS, done, Learner, plannedLearner, setClock, TODAY, upcoming, useSandbox, weekdayOf } from "./harness";

useSandbox();

const minutesBy = (steps: Step[], key: (step: Step) => string) => {
  const totals = new Map<string, number>();
  for (const step of steps) totals.set(key(step), (totals.get(key(step)) ?? 0) + step.minutes);
  return totals;
};
const track = (step: Step) => (step.kind === "practice" ? "practice" : "study");
const weekOf = (date: string) => Math.floor((Date.parse(date) - Date.parse(START)) / (7 * 86_400_000)) + 1;

/** A 13-week course with its first two sessions logged on 21 and 22 December, seen from the evening of the 22nd. */
async function courseWithTwoDone(): Promise<{ learner: Learner; course: Course }> {
  const { learner, goalId } = await plannedLearner();
  const created = await learner.must("createCourse", thirteenWeekCourse(goalId));
  setClock("2026-12-22T18:00:00Z");
  const [first, second] = upcoming(created);
  await learner.must("logSession", { course_id: created.id, step_id: first.id, date: "2026-12-21", kind: "study", minutes: 30, summary: "Fake first session" });
  await learner.must("logSession", { course_id: created.id, step_id: second.id, date: "2026-12-22", kind: "study", minutes: 30, summary: "Fake second session" });
  return { learner, course: await learner.course(created.id) };
}

describe("scheduling", () => {
  check(["R2.1", "AT1"], "every upcoming session gets a date on the learner's days, in order, inside its phase's weeks and the horizon", async () => {
    const { learner, goalId } = await plannedLearner();
    const course: Course = await learner.must("createCourse", thirteenWeekCourse(goalId));
    const steps = upcoming(course);
    expect(steps.every((step) => step.scheduled_date !== null), "every upcoming step is dated").toBe(true);
    expect(steps[0].scheduled_date).toBe(START);
    steps.forEach((step, i) => {
      const date = step.scheduled_date!;
      if (i > 0) expect(date >= steps[i - 1].scheduled_date!, `${step.title} on ${date} comes before the step ahead of it`).toBe(true);
      const allowed: readonly string[] = step.kind === "study" ? SCHEDULE.study_days : step.kind === "practice" ? SCHEDULE.practice_days : [...SCHEDULE.study_days, ...SCHEDULE.practice_days];
      expect(allowed, `${step.title} falls on ${weekdayOf(date)}`).toContain(weekdayOf(date));
      expect(date <= HORIZON_END, `${step.title} on ${date} is past the horizon`).toBe(true);
      const phase = course.phases.find((p) => p.id === step.phase_id)!;
      expect(date >= addDays(START, (phase.week_start - 1) * 7) && date <= addDays(START, phase.week_end * 7 - 1), `${step.title} on ${date} is outside weeks ${phase.week_start} to ${phase.week_end}`).toBe(true);
    });
  });

  check(["R2.1"], "no sitting holds more than the learner committed to, and no week more than their weekly time", async () => {
    const { learner, goalId } = await plannedLearner();
    const course: Course = await learner.must("createCourse", thirteenWeekCourse(goalId));
    const steps = upcoming(course);
    expect(steps.length).toBeGreaterThan(0);
    for (const [key, minutes] of minutesBy(steps, (s) => `${s.scheduled_date} ${track(s)}`)) expect(minutes, key).toBeLessThanOrEqual(key.endsWith("practice") ? 120 : 30);
    for (const [key, minutes] of minutesBy(steps, (s) => `week ${weekOf(s.scheduled_date!)} ${track(s)}`)) expect(minutes, key).toBeLessThanOrEqual(key.endsWith("practice") ? 120 : 150);
  });

  check(["R2.1"], "without a schedule, sessions spread across the profile's sittings each week and are all dated", async () => {
    const { learner, goalId } = await plannedLearner();
    const course: Course = await learner.must("createCourse", thirteenWeekCourse(goalId, { schedule: undefined }));
    const steps = upcoming(course);
    expect(steps).toHaveLength(38);
    expect(steps.every((step) => step.scheduled_date !== null)).toBe(true);
    const days = new Map<string, Set<string>>();
    for (const step of steps) {
      const key = `week ${weekOf(step.scheduled_date!)} ${track(step)}`;
      days.set(key, (days.get(key) ?? new Set()).add(step.scheduled_date!));
    }
    for (const [key, dates] of days) expect(dates.size, key).toBeLessThanOrEqual(key.endsWith("practice") ? COMMITMENTS.practice.per_week : COMMITMENTS.study.per_week);
  });

  check(["R2.2", "RULE-completed"], "changing the schedule moves upcoming sessions onto the new days and leaves done ones as they were", async () => {
    const { learner, course } = await courseWithTwoDone();
    const before = upcoming(course);
    const newDays = ["Mon", "Tue", "Thu", "Fri", "Sun"];
    const updated: Course = await learner.must("updateCourse", { id: course.id, reason: "Fake: Wednesdays are out", schedule: { study_days: newDays, practice_days: ["Sat"] } });
    expect(done(updated)).toEqual(done(course));
    const after = upcoming(updated);
    expect(after.map((s) => s.id)).toEqual(before.map((s) => s.id));
    for (const step of after.filter((s) => s.kind === "study")) expect(newDays, step.title).toContain(weekdayOf(step.scheduled_date!));
    expect(after.every((s) => s.scheduled_date! >= "2026-12-22")).toBe(true);
    expect(after.some((s, i) => s.scheduled_date !== before[i].scheduled_date)).toBe(true);
  });

  check(["R2.2", "RULE-completed"], "changing the profile's commitments recalculates upcoming dates and never done ones", async () => {
    const { learner, course } = await courseWithTwoDone();
    await learner.must("setProfile", { study: { minutes: 60, per_week: 5 } });
    const updated = await learner.course(course.id);
    expect(done(updated)).toEqual(done(course));
    const before = upcoming(course);
    const after = upcoming(updated);
    expect(after.some((s, i) => s.scheduled_date !== before[i].scheduled_date), "some upcoming date moved").toBe(true);
    for (const [key, minutes] of minutesBy(after, (s) => `${s.scheduled_date} ${track(s)}`)) expect(minutes, key).toBeLessThanOrEqual(key.endsWith("practice") ? 120 : 60);
  });

  check(["RULE-completed"], "an update can't rewrite a done session or drop a done milestone", async () => {
    const { learner, course } = await courseWithTwoDone();
    const [doneStep] = done(course);
    const phase = course.phases[0];
    const rewrite = await learner.call("updateCourse", {
      id: course.id,
      reason: "Fake: retitle everything",
      phases: [{ id: phase.id, steps: [{ ...study(1, "Fake serving basics"), id: doneStep.id, title: "Fake retitled done step" }] }],
    });
    expect(done(await learner.course(course.id))).toEqual(done(course));
    if (rewrite.ok) expect(done(rewrite.value)).toEqual(done(course));
    const milestones = course.milestones.map((m, i) => ({ id: m.id, title: m.title, done: i === 0 }));
    await learner.must("updateCourse", { id: course.id, reason: "Fake: first milestone reached", milestones });
    expect(await learner.call("updateCourse", { id: course.id, reason: "Fake: drop it", milestones: milestones.slice(1) })).toMatchObject({ ok: false, error: "completed_work" });
    expect((await learner.course(course.id)).milestones[0]).toMatchObject({ title: milestones[0].title, done: true });
  });

  check(["R2.3", "AT1"], "the 13-week course fits the commitment exactly, week by week", async () => {
    const { learner, goalId } = await plannedLearner();
    const { fit, course } = await learner.must("previewCourse", thirteenWeekCourse(goalId));
    expect(fit).toMatchObject({ fits: true, shortfall_minutes: 0, extra_weeks_needed: 0, study: { needed: 1950, available: 1950 }, practice: { needed: 1560, available: 1560 } });
    expect(fit.per_week).toHaveLength(13);
    for (const week of fit.per_week) {
      expect(week.study_minutes, `week ${week.week}`).toBeLessThanOrEqual(150);
      expect(week.practice_minutes, `week ${week.week}`).toBeLessThanOrEqual(120);
    }
    expect(course.phases).toHaveLength(4);
  });

  check(["R2.3", "AT3"], "a plan bigger than the commitment gets a fit report with the shortfall, and nothing is cut", async () => {
    const { learner, goalId } = await plannedLearner({ study: { minutes: 30, per_week: 3 }, practice: COMMITMENTS.practice });
    const input = thirteenWeekCourse(goalId, { schedule: { study_days: ["Mon", "Wed", "Fri"], practice_days: ["Sat"] } });
    const before = await learner.snapshot();
    const { fit, course } = await learner.must("previewCourse", input);
    expect(fit).toMatchObject({ fits: false, shortfall_minutes: 780, extra_weeks_needed: 9, study: { needed: 1950, available: 1170 }, practice: { needed: 1560, available: 1560 } });
    const written = input.phases!.flatMap((p) => p.steps ?? []).map((s) => s.title);
    for (const title of written) expect(course.steps.map((s: Step) => s.title)).toContain(title);
    expect(await learner.snapshot()).toEqual(before);
  });

  check(["R2.3", "AT3"], "createCourse refuses a plan that doesn't fit, names the shortfall in minutes and weeks, and saves nothing", async () => {
    const { learner, goalId } = await plannedLearner({ study: { minutes: 30, per_week: 3 }, practice: COMMITMENTS.practice });
    const input = thirteenWeekCourse(goalId, { schedule: { study_days: ["Mon", "Wed", "Fri"], practice_days: ["Sat"] } });
    const before = await learner.snapshot();
    const refused = await learner.call("createCourse", input);
    expect(refused).toMatchObject({ ok: false, error: "plan_does_not_fit" });
    if (!refused.ok) {
      expect(refused.message).toMatch(/780/);
      expect(refused.message).toMatch(/\b9\b.*week|week.*\b9\b/i);
    }
    expect(await learner.snapshot()).toEqual(before);
  });

  check(["R2.3"], "with allow_overrun the learner's agreed plan is saved whole, past the horizon", async () => {
    const { learner, goalId } = await plannedLearner({ study: { minutes: 30, per_week: 3 }, practice: COMMITMENTS.practice });
    const input = thirteenWeekCourse(goalId, { schedule: { study_days: ["Mon", "Wed", "Fri"], practice_days: ["Sat"] }, allow_overrun: true });
    const course: Course = await learner.must("createCourse", input);
    const written = input.phases!.flatMap((p) => p.steps ?? []).map((s) => s.title);
    expect(course.steps.filter((s) => s.kind !== "review").map((s) => s.title)).toEqual(written);
    expect(upcoming(course).every((s) => s.scheduled_date !== null)).toBe(true);
    expect(course.target_end_date! > HORIZON_END).toBe(true);
  });

  check(["R3.3"], "a review takes study time: it counts in the fit check and is scheduled like any session", async () => {
    const learner = new Learner();
    await learner.must("setProfile", { study: COMMITMENTS.study });
    const goal = await learner.must("setGoal", { x: "Fake beginner", y: "Fake learner who knows batching" });
    const { fit, course } = await learner.must("previewCourse", {
      goal_id: goal.id,
      title: "Fake one-phase course",
      summary: "Fake",
      success: "Fake: explains batching",
      next_action: "Fake: read",
      milestones: [{ title: "Fake batching understood" }],
      topics: [{ name: "Fake batching" }],
      start_date: START,
      horizon_weeks: 1,
      schedule: { study_days: [...SCHEDULE.study_days], practice_days: [] },
      phases: [{ title: "Fake only phase", purpose: "Fake purpose", week_start: 1, week_end: 1, exit_criteria: ["Fake exit"], topics: ["Fake batching"], steps: [study(1, "Fake batching"), study(2, "Fake batching")] }],
    });
    expect(fit.study.needed).toBe(90);
    expect(fit.practice.needed).toBe(0);
    const review = course.steps.find((s: Step) => s.kind === "review");
    expect(review.scheduled_date).not.toBeNull();
    expect(SCHEDULE.study_days as readonly string[]).toContain(weekdayOf(review.scheduled_date));
    expect(review.scheduled_date > TODAY).toBe(true);
  });
});
