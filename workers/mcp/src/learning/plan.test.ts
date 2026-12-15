import { describe, expect, it } from "vitest";
import { stepInput, type Phase, type PhaseStatus, type Schedule, type Step, type StepKind } from "../contract";
import { mondayIndex } from "../time";
import {
  canExpandPhase,
  canStartPhase,
  checkFit,
  ensurePhaseReviews,
  expansionDue,
  normalizePhase,
  normalizePlan,
  normalizeStep,
  phaseLocked,
  reviewDue,
  reviewOutline,
  scheduleCourse,
  validateOutline,
  weekAhead,
  type Commitments,
  type PlanFields,
} from "./plan";

const TODAY = "2026-12-15";
const MONDAY = "2026-12-21";
const WEEKDAYS_AND_SAT: Schedule = { study_days: ["Mon", "Tue", "Wed", "Thu", "Fri"], practice_days: ["Sat"] };
const FIVE_BY_30_ONE_BY_120: Commitments = { study: { minutes: 30, per_week: 5 }, practice: { minutes: 120, per_week: 1 } };

let counter = 0;
const fakeId = (prefix: string) => `${prefix}_fake${String(++counter).padStart(6, "0")}`;

const step = (phaseId: string, kind: StepKind, minutes: number, extra: Partial<Step> = {}): Step =>
  normalizeStep({ id: fakeId("st"), title: `Fake ${kind} ${counter}`, kind, minutes, phase_id: phaseId, ...extra });

const phase = (weekStart: number, weekEnd: number, extra: Partial<Phase> = {}): Phase =>
  normalizePhase({ id: fakeId("ph"), title: `Fake phase ${counter}`, week_start: weekStart, week_end: weekEnd, status: "planned", topic_ids: ["tp_fakeone001"], exit_criteria: ["Fake exit"], ...extra });

/** A week of five 30-minute study steps then a 120-minute practice, or fewer study steps in a phase's last week. */
const week = (phaseId: string, studies = 5): Step[] => [...Array.from({ length: studies }, () => step(phaseId, "study", 30)), step(phaseId, "practice", 120)];

const plan = (phases: Phase[], steps: Step[], extra: Partial<PlanFields> = {}): PlanFields => ({
  milestones: [],
  phases,
  steps,
  start_date: MONDAY,
  target_end_date: null,
  horizon_weeks: null,
  schedule: WEEKDAYS_AND_SAT,
  ...extra,
});

const prepared = (input: PlanFields, commitments: Commitments | null = FIVE_BY_30_ONE_BY_120, today = TODAY): PlanFields =>
  scheduleCourse({ ...input, ...ensurePhaseReviews(input, () => fakeId("st")) }, commitments, today);

const upcoming = (p: PlanFields) => p.steps.filter((s) => s.done_on === null);

/** The 13-week course from the brief: 4 phases, the first two written out, about 78 sessions in all. */
function thirteenWeeks(): PlanFields {
  const phases = [
    phase(1, 3, { status: "active" }),
    phase(4, 6),
    phase(7, 10, { planned: { study_sessions: 19, practice_sessions: 4, minutes: 19 * 30 + 4 * 120 } }),
    phase(11, 13, { planned: { study_sessions: 14, practice_sessions: 3, minutes: 14 * 30 + 3 * 120 } }),
  ];
  const steps = phases.slice(0, 2).flatMap((p) => [...week(p.id), ...week(p.id), ...week(p.id, 4)]);
  return prepared(plan(phases, steps, { horizon_weeks: 13 }));
}

describe("normalizing", () => {
  it("reads an older step, milestone and phase back with every new field filled", () => {
    expect(normalizeStep({ id: "st_fakeold001", title: "Fake old step", kind: "study", minutes: 20, topic: "Fake", detail: "", done_on: null })).toEqual({
      id: "st_fakeold001",
      phase_id: "",
      title: "Fake old step",
      kind: "study",
      minutes: 20,
      topic: "Fake",
      detail: "",
      done_on: null,
      objectives: [],
      outline: [],
      resources: [],
      output: "",
      check_question: "",
      checklist: [],
      scheduled_date: null,
    });
    expect(normalizeStep({ id: "st_fakerev001", title: "Fake review", kind: "review", minutes: 30 })).toMatchObject({ required: true, quiz: { topic_ids: [], question_count: 5, pass_rule: { min_percent: 70, every_topic: true } } });
    expect(normalizePhase({ id: "ph_fakeold001", title: "Fake phase" })).toMatchObject({ week_start: 1, week_end: 1, status: "planned", planned: null, reviews: [], carried_gaps: [], milestone_id: null });
  });

  it("starts a course on the London day it was created when it has no start date", () => {
    const read = normalizePlan({ milestones: [{ title: "Fake milestone", done: true }], steps: null, phases: null, created_at: "2026-07-01T23:30:00Z" });
    expect(read).toEqual({ milestones: [{ id: "", title: "Fake milestone", done: true }], phases: [], steps: [], start_date: "2026-07-02", target_end_date: null, horizon_weeks: null, schedule: null });
  });
});

describe("ensurePhaseReviews", () => {
  it("adds a required review at the end of every open phase, quizzing every topic in it", () => {
    const first = phase(1, 2, { status: "active", topic_ids: ["tp_fakeone001", "tp_faketwo001"] });
    const later = phase(3, 4, { planned: { study_sessions: 4, practice_sessions: 1, minutes: 240 } });
    const { phases, steps } = ensurePhaseReviews({ phases: [first, later], steps: week(first.id, 2) });
    const reviews = steps.filter((s) => s.kind === "review");
    expect(reviews).toHaveLength(2);
    expect(steps.at(3)).toBe(reviews[0]);
    expect(steps.at(-1)).toBe(reviews[1]);
    expect(reviews[0]).toMatchObject({ phase_id: first.id, minutes: 30, required: true, quiz: { topic_ids: ["tp_fakeone001", "tp_faketwo001"] }, objectives: ["Fake exit"] });
    expect(validateOutline(reviews)).toBeNull();
    expect(phases.map((p) => p.review_step_id)).toEqual(reviews.map((r) => r.id));
  });

  it("moves a misplaced review to the end, keeps it, and merges a second one into it", () => {
    const only = phase(1, 1, { status: "active" });
    const kept = step(only.id, "review", 45, { detail: "Fake review detail" });
    const extra = step(only.id, "review", 30);
    const work = week(only.id, 2);
    const { phases, steps } = ensurePhaseReviews({ phases: [only], steps: [kept, ...work, extra] });
    expect(steps.map((s) => s.id)).toEqual([...work.map((s) => s.id), kept.id]);
    expect(steps.at(-1)).toMatchObject({ minutes: 45, detail: "Fake review detail", required: true });
    expect(phases[0].review_step_id).toBe(kept.id);
  });

  it("leaves done steps first and a passed phase as it was", () => {
    const passed = phase(1, 1, { status: "passed" });
    const doneReview = step(passed.id, "review", 30, { done_on: "2026-12-14" });
    const next = phase(2, 2, { status: "active" });
    const work = step(next.id, "study", 30);
    const { phases, steps } = ensurePhaseReviews({ phases: [passed, next], steps: [doneReview, work] });
    expect(phases[0]).toBe(passed);
    expect(steps.slice(0, 2)).toEqual([doneReview, work]);
    expect(steps[2]).toMatchObject({ kind: "review", phase_id: next.id });
  });
});

describe("validateOutline", () => {
  it("passes steps whose timed parts add up to their minutes, and names the first that doesn't", () => {
    const good = step("ph_fake000001", "study", 30, { outline: [{ label: "Fake idea", minutes: 10, kind: "concept" }, { label: "Fake drill", minutes: 20, kind: "exercise" }] });
    const bad = step("ph_fake000001", "study", 30, { title: "Fake short outline", outline: [{ label: "Fake idea", minutes: 25, kind: "concept" }] });
    expect(validateOutline([good, step("ph_fake000001", "study", 30)])).toBeNull();
    expect(validateOutline([good, bad])).toMatch(/^"Fake short outline": The outline adds up to 25 minutes but the step takes 30/);
    for (const minutes of [15, 30, 45, 90]) expect(reviewOutline(minutes).reduce((sum, part) => sum + part.minutes, 0)).toBe(minutes);
  });

  it("is enforced by the step schema", () => {
    const outline = [{ label: "Fake idea", minutes: 25, kind: "concept" }];
    expect(stepInput.safeParse({ title: "Fake step", kind: "study", minutes: 25, outline }).success).toBe(true);
    expect(stepInput.safeParse({ title: "Fake step", kind: "study", minutes: 30, outline }).success).toBe(false);
  });
});

describe("scheduleCourse", () => {
  it("plans 13 weeks of about 78 sessions with the current and next phase written out, and dates every upcoming step", () => {
    const course = thirteenWeeks();
    const sessions = upcoming(course).length + course.phases.reduce((sum, p) => sum + (p.planned ? p.planned.study_sessions + p.planned.practice_sessions : 0), 0);
    expect(sessions).toBe(78);
    expect(upcoming(course).every((s) => s.scheduled_date !== null)).toBe(true);
    expect(course.phases.map((p) => [p.week_start, p.week_end])).toEqual([[1, 3], [4, 6], [7, 10], [11, 13]]);
    expect(course.phases.map((p) => course.steps.find((s) => s.id === p.review_step_id)?.scheduled_date)).toEqual(["2027-01-09", "2027-01-30", "2027-02-27", "2027-03-20"]);
    expect(course.steps[0].scheduled_date).toBe(MONDAY);
    expect(course.target_end_date).toBe("2027-03-21");
    const dates = upcoming(course).map((s) => s.scheduled_date!);
    expect(dates).toEqual([...dates].sort());
    for (const s of upcoming(course)) expect(s.kind === "practice" ? [5] : s.kind === "review" ? [0, 1, 2, 3, 4, 5] : [0, 1, 2, 3, 4]).toContain(mondayIndex(s.scheduled_date!));
  });

  it("never touches done steps and starts upcoming ones after today's sitting", () => {
    const only = phase(1, 4, { status: "active" });
    const done = step(only.id, "study", 30, { done_on: TODAY, scheduled_date: "2026-12-09" });
    const next = step(only.id, "study", 30);
    const course = prepared(plan([only], [done, next], { start_date: "2026-12-07" }));
    expect(course.steps[0]).toEqual(done);
    expect(course.steps[1]).toMatchObject({ id: next.id, scheduled_date: "2026-12-16" });
  });

  it("packs short steps into one sitting while they fit, and gives a long one a sitting to itself", () => {
    const only = phase(1, 4, { status: "active" });
    const steps = [step(only.id, "study", 10), step(only.id, "study", 15), step(only.id, "study", 10), step(only.id, "study", 60)];
    const course = prepared(plan([only], steps));
    expect(upcoming(course).map((s) => s.scheduled_date)).toEqual(["2026-12-21", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24"]);
  });

  it("starts no phase before its first week, and pushes later phases back when one overruns", () => {
    const early = phase(1, 1, { status: "active" });
    const gap = phase(3, 3);
    const overrun = prepared(plan([early, gap], [step(early.id, "study", 30), step(gap.id, "study", 30)]));
    expect(upcoming(overrun).map((s) => s.scheduled_date)).toEqual(["2026-12-21", "2026-12-22", "2027-01-04", "2027-01-05"]);

    const short = phase(1, 1, { status: "active" });
    const next = phase(2, 2, { planned: { study_sessions: 5, practice_sessions: 0, minutes: 150 } });
    const last = phase(3, 4, { planned: { study_sessions: 5, practice_sessions: 0, minutes: 150 } });
    const pushed = prepared(plan([short, next, last], [...week(short.id), ...week(short.id)]));
    expect(pushed.phases.map((p) => [p.week_start, p.week_end])).toEqual([[1, 2], [3, 3], [4, 5]]);
    expect(pushed.steps.filter((s) => s.done_on === null).length).toBe(15);
  });

  it("works out phase weeks from the agreed ones, so a phase pushed back by sessions logged late returns once they're in", () => {
    const first = phase(1, 1, { status: "active" });
    const second = phase(2, 2, { planned: { study_sessions: 4, practice_sessions: 1, minutes: 240 } });
    const created = prepared(plan([first, second], week(first.id, 4)));
    const saturday = "2026-12-26";
    const [logged, ...rest] = upcoming(created).filter((s) => s.kind !== "review");
    const behind = scheduleCourse({ ...created, steps: created.steps.map((s) => (s.id === logged.id ? { ...s, done_on: s.scheduled_date } : s)) }, FIVE_BY_30_ONE_BY_120, saturday);
    expect(behind.phases.map((p) => [p.week_start, p.week_end])).toEqual([[1, 2], [3, 3]]);
    const caughtUp = scheduleCourse({ ...behind, steps: behind.steps.map((s) => (rest.some((r) => r.id === s.id) ? { ...s, done_on: created.steps.find((c) => c.id === s.id)!.scheduled_date } : s)) }, FIVE_BY_30_ONE_BY_120, saturday);
    expect(caughtUp.phases.map((p) => [p.week_start, p.week_end])).toEqual([[1, 1], [2, 2]]);
    expect(caughtUp.phases.map((p) => p.agreed_weeks)).toEqual([{ start: 1, end: 1 }, { start: 2, end: 2 }]);
  });

  it("pushes later phases back for work done past a closed phase's weeks, not for a review logged a day late", () => {
    const close = (minutes: number, workDone: string) => {
      const first = phase(1, 1, { status: "passed" });
      const second = phase(2, 2, { status: "active" });
      const steps = [step(first.id, "study", minutes, { done_on: workDone }), step(first.id, "review", 30, { done_on: "2026-12-28" }), step(second.id, "study", 30)];
      return prepared(plan([first, second], steps), FIVE_BY_30_ONE_BY_120, "2026-12-28");
    };
    const late = close(30, "2026-12-24");
    expect(late.phases.map((p) => [p.week_start, p.week_end])).toEqual([[1, 1], [2, 2]]);
    expect(upcoming(late)[0].scheduled_date).toBe("2026-12-29");
    const overran = close(30, "2026-12-28");
    expect(overran.phases.map((p) => [p.week_start, p.week_end])).toEqual([[1, 2], [3, 3]]);
    expect(upcoming(overran)[0].scheduled_date).toBe("2027-01-04");
  });

  it("leaves a closed phase's undone steps in the course undated, so they push nothing back and need no time", () => {
    const first = phase(1, 1, { status: "moved_on" });
    const second = phase(2, 2, { status: "active" });
    const left = Array.from({ length: 5 }, () => step(first.id, "study", 30, { scheduled_date: "2026-12-22" }));
    const steps = [step(first.id, "review", 30, { done_on: "2026-12-27" }), ...left, ...week(second.id, 4)];
    const course = prepared(plan([first, second], steps, { horizon_weeks: 2 }), FIVE_BY_30_ONE_BY_120, "2026-12-28");
    expect(upcoming(course).filter((s) => s.phase_id === first.id)).toEqual(left.map((s) => ({ ...s, scheduled_date: null })));
    expect(course.phases.map((p) => [p.week_start, p.week_end])).toEqual([[1, 1], [2, 2]]);
    expect(upcoming(course).find((s) => s.phase_id === second.id)!.scheduled_date).toBe("2026-12-28");
    expect(checkFit(course, FIVE_BY_30_ONE_BY_120, "2026-12-28")).toMatchObject({ fits: true, study: { needed: 150, available: 150 } });
  });

  it("spreads sittings across the week without a schedule", () => {
    const only = phase(1, 2, { status: "active" });
    const course = prepared(plan([only], [step(only.id, "study", 30), step(only.id, "study", 30), step(only.id, "study", 30), step(only.id, "practice", 60)], { schedule: null }), {
      study: { minutes: 30, per_week: 3 },
      practice: { minutes: 60, per_week: 1 },
    });
    expect(upcoming(course).map((s) => s.scheduled_date)).toEqual(["2026-12-21", "2026-12-23", "2026-12-25", "2026-12-26", "2026-12-26"]);
  });
});

describe("checkFit", () => {
  it("fits the 13-week course exactly, counting reviews and the planned minutes of unexpanded phases", () => {
    const fit = checkFit(thirteenWeeks(), FIVE_BY_30_ONE_BY_120, TODAY);
    expect(fit).toMatchObject({ fits: true, study: { needed: 1950, available: 1950 }, practice: { needed: 1560, available: 1560 }, shortfall_minutes: 0, extra_weeks_needed: 0 });
    expect(fit.per_week).toHaveLength(13);
    expect(fit.per_week.reduce((sum, w) => sum + w.study_minutes, 0)).toBe(1950);
    expect(fit.per_week.reduce((sum, w) => sum + w.practice_minutes, 0)).toBe(1560);
  });

  it("counts each week's minutes where the sessions are dated, planned ones and reviews included", () => {
    const fit = checkFit(thirteenWeeks(), FIVE_BY_30_ONE_BY_120, TODAY);
    expect(fit.per_week.map((w) => [w.study_minutes, w.practice_minutes])).toEqual(Array.from({ length: 13 }, () => [150, 120]));
  });

  it("reports the shortfall in minutes and weeks for a plan bigger than the commitment, and drops nothing", () => {
    const only = phase(1, 2, { status: "active" });
    const steps = Array.from({ length: 8 }, () => step(only.id, "study", 30));
    const course = prepared(plan([only], steps, { schedule: null, horizon_weeks: 2 }), { study: { minutes: 30, per_week: 3 }, practice: null });
    expect(checkFit(course, { study: { minutes: 30, per_week: 3 }, practice: null }, TODAY)).toMatchObject({
      fits: false,
      study: { needed: 270, available: 180 },
      shortfall_minutes: 90,
      extra_weeks_needed: 1,
    });
    expect(upcoming(course)).toHaveLength(9);
    expect(upcoming(course).every((s) => s.scheduled_date)).toBe(true);
    expect(course.phases[0].week_end).toBe(3);
  });

  it("doesn't fit when the minutes add up but the phases' weeks can't hold the sessions, so the schedule runs past the end", () => {
    const twoHours: Commitments = { study: { minutes: 60, per_week: 2 }, practice: null };
    const first = phase(1, 1, { status: "active" });
    const second = phase(2, 2);
    const steps = [first, second].flatMap((p) => [step(p.id, "study", 45), step(p.id, "study", 45)]);
    const course = prepared(plan([first, second], steps, { horizon_weeks: 2, schedule: { study_days: ["Mon", "Thu"], practice_days: [] } }), twoHours);
    const fit = checkFit(course, twoHours, TODAY);
    expect(fit).toMatchObject({ fits: false, study: { needed: 240, available: 240 }, shortfall_minutes: 0, extra_weeks_needed: 2 });
    expect(fit.per_week.at(-1)!.week).toBe(4);
  });

  it("names the weeks that hold more than the learner committed, without making the plan unfit", () => {
    const only = phase(1, 2, { status: "active" });
    const course = prepared(plan([only], [...Array.from({ length: 4 }, () => step(only.id, "study", 30)), step(only.id, "study", 90)], { horizon_weeks: 2 }));
    expect(checkFit(course, FIVE_BY_30_ONE_BY_120, TODAY)).toMatchObject({ fits: true, overloaded_weeks: [1] });
    expect(checkFit(course, FIVE_BY_30_ONE_BY_120, TODAY).per_week[0].study_minutes).toBe(240);
  });

  it("can't say how many weeks are needed for a kind with no time at all", () => {
    const only = phase(1, 1, { status: "active" });
    const course = prepared(plan([only], [step(only.id, "practice", 60)], { schedule: null }), { study: { minutes: 30, per_week: 5 }, practice: null });
    expect(checkFit(course, { study: { minutes: 30, per_week: 5 }, practice: null }, TODAY)).toMatchObject({ fits: false, practice: { needed: 60, available: 0 }, extra_weeks_needed: null });
  });
});

describe("the expansion gate", () => {
  const statuses = (...list: PhaseStatus[]) => list.map((status) => ({ status }));

  it("starts a phase only once the review before it is logged, passed or moved on", () => {
    expect(canStartPhase(statuses("active", "planned"), 0)).toBe(true);
    for (const [status, open] of [["active", false], ["in_review", false], ["extended", false], ["passed", true], ["moved_on", true]] as const) expect(canStartPhase(statuses(status, "planned"), 1), status).toBe(open);
    const phases = [{ id: "ph_fakeone001", status: "in_review" as const }, { id: "ph_faketwo001", status: "planned" as const }];
    expect(phaseLocked(phases, "ph_faketwo001")).toBe(true);
    expect(phaseLocked(phases, "ph_fakeone001")).toBe(false);
  });

  it("writes out the first two phases at once, and phase N only once phase N-1 has started", () => {
    expect(canExpandPhase(statuses("active", "planned", "planned"), 1)).toBe(true);
    expect(canExpandPhase(statuses("active", "planned", "planned"), 2)).toBe(false);
    expect(canExpandPhase(statuses("passed", "active", "planned"), 2)).toBe(true);
  });

  it("flags an unexpanded phase starting within a week, only when its gate is open", () => {
    const course = thirteenWeeks();
    expect(expansionDue(course, "2027-01-25")).toBeNull();
    const started = { ...course, phases: course.phases.map((p, i) => (i < 2 ? { ...p, status: i === 0 ? ("passed" as const) : ("active" as const) } : p)) };
    expect(expansionDue(started, "2027-01-20")).toBeNull();
    expect(expansionDue(started, "2027-01-25")).toEqual({ phase_id: course.phases[2].id, starts: "2027-02-01" });
  });
});

describe("reviewDue and weekAhead", () => {
  const atReview = () => {
    const only = phase(1, 1, { status: "active" });
    const work = step(only.id, "study", 30, { done_on: "2026-12-21" });
    return prepared(plan([only], [work]), FIVE_BY_30_ONE_BY_120, "2026-12-21");
  };

  it("says a phase review is due when it's the next step, and makes a weekly check in the same week one sitting", () => {
    const course = atReview();
    const review = course.steps[1];
    expect(reviewDue(course, "2026-12-22", false)).toEqual({ kind: "phase", phase_id: course.phases[0].id, step_id: review.id, date: review.scheduled_date });
    expect(reviewDue(course, "2026-12-22", true)).toMatchObject({ kind: "both", step_id: review.id });
    expect(reviewDue(thirteenWeeks(), "2026-12-22", true)).toEqual({ kind: "weekly", phase_id: null, step_id: null, date: "2026-12-22" });
    expect(reviewDue(thirteenWeeks(), "2026-12-22", false)).toBeNull();
  });

  it("looks past steps left behind in a phase that was moved on from", () => {
    const first = phase(1, 1, { status: "moved_on" });
    const second = phase(2, 2, { status: "active" });
    const course = prepared(plan([first, second], [step(first.id, "study", 30), step(second.id, "study", 30, { done_on: "2026-12-28" })]), FIVE_BY_30_ONE_BY_120, "2026-12-28");
    const review = course.steps.find((s) => s.id === course.phases[1].review_step_id)!;
    expect(reviewDue(course, "2026-12-29", false)).toMatchObject({ kind: "phase", phase_id: second.id, step_id: review.id });
  });

  it("lists the next seven days with their steps, showing anything overdue today", () => {
    const days = weekAhead(thirteenWeeks(), "2026-12-22");
    expect(days.map((d) => d.date)).toEqual(["2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27", "2026-12-28"]);
    expect(days.map((d) => d.steps.length)).toEqual([2, 1, 1, 1, 1, 0, 1]);
  });
});
