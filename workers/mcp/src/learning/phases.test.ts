import { describe, expect, it } from "vitest";
import { isBrainError, type BrainError, type Check, type Course, type StepInput } from "../contract";
import { FAKE_PHASED_COURSE, seedPhasedCourseSql, withSql } from "../testing";
import { recordCheck } from "./checks";
import { getCourse, updateCourse } from "./courses";
import { closePhase, expandPhase } from "./phases";
import { saveReflection } from "./reflections";
import { listSessions, logSession } from "./sessions";

const MONDAY = new Date("2026-12-14T09:00:00Z");
const WEDNESDAY = new Date("2026-12-16T18:00:00Z");

const must = <T>(value: T | BrainError): T => {
  if (isBrainError(value)) throw new Error(value.message);
  return value;
};

const WATERING: StepInput[] = [
  { title: "Read about fake watering", kind: "study", minutes: 30, topic: "Fake watering" },
  { title: "Draw up a fake watering rota", kind: "study", minutes: 30, topic: "Fake watering" },
];

/** Logs both sessions of the first phase, then records its quiz with `right` out of 5 and a reflection, on Wednesday. */
function reviewFirstPhase(sql: SqlStorage, course: Course, right: number): { check: Check; reflectionId: string } {
  for (const step of course.steps.slice(0, 2)) must(logSession(sql, { step_id: step.id, kind: "study", minutes: 30, summary: "Fake session done" }, WEDNESDAY));
  const check = must(recordCheck(sql, { kind: "quiz", phase_id: course.phases[0].id, results: [{ topic_id: course.topics[0].id, asked: 5, right, skipped: 0, hints: 0 }] }, WEDNESDAY));
  const reflection = must(saveReflection(sql, { summary: "Fake phase review" }, WEDNESDAY));
  return { check, reflectionId: reflection.reflection.id };
}

describe("expandPhase", () => {
  it("waits until the phase before has started, then writes the phase out with its review and dates", async () => {
    const result = await withSql((sql) => {
      const { course } = seedPhasedCourseSql(sql, MONDAY);
      const watering = course.phases[2];
      const locked = expandPhase(sql, { course_id: course.id, phase_id: watering.id, steps: WATERING }, MONDAY);
      const { check, reflectionId } = reviewFirstPhase(sql, course, 5);
      must(closePhase(sql, { phase_id: course.phases[0].id, outcome: "passed", check_id: check.id, reflection_id: reflectionId }, WEDNESDAY));
      const expanded = must(expandPhase(sql, { course_id: course.id, phase_id: watering.id, steps: WATERING }, WEDNESDAY));
      const again = expandPhase(sql, { course_id: course.id, phase_id: watering.id, steps: WATERING }, WEDNESDAY);
      return { course, locked, expanded, again };
    });
    const watering = result.course.phases[2];
    expect(result.locked).toMatchObject({ error: "phase_locked" });
    const phase = result.expanded.phases[2];
    expect(phase.planned).toBeNull();
    const own = result.expanded.steps.filter((s) => s.phase_id === watering.id);
    expect(own.map((s) => [s.title, s.kind, s.scheduled_date])).toEqual([
      ["Read about fake watering", "study", "2026-12-28"],
      ["Draw up a fake watering rota", "study", "2026-12-29"],
      ["Review: Fake watering", "review", "2026-12-30"],
    ]);
    expect(own.at(-1)!.id).toBe(watering.review_step_id);
    expect(result.expanded.changes.at(-1)!.reason).toBe('Wrote out "Fake watering"');
    expect(result.again).toMatchObject({ error: "invalid_input" });
  });

  it("holds at most 40 sessions a phase", async () => {
    const result = await withSql((sql) => {
      const { course } = seedPhasedCourseSql(sql, MONDAY);
      const { check, reflectionId } = reviewFirstPhase(sql, course, 5);
      must(closePhase(sql, { phase_id: course.phases[0].id, outcome: "passed", check_id: check.id, reflection_id: reflectionId }, WEDNESDAY));
      const many = Array.from({ length: 41 }, (_, i) => ({ title: `Fake watering ${i + 1}`, kind: "study" as const, minutes: 30 }));
      return expandPhase(sql, { course_id: course.id, phase_id: course.phases[2].id, steps: many, allow_overrun: true }, WEDNESDAY);
    });
    expect(result).toMatchObject({ error: "invalid_input" });
    expect((result as BrainError).message).toContain("at most 40");
  });
});

describe("closePhase", () => {
  it("passes a phase on a quiz that meets the rule: the review is done and logged, the milestone reached, the next phase started, and no level moves", async () => {
    const result = await withSql((sql) => {
      const { course } = seedPhasedCourseSql(sql, MONDAY);
      const { check, reflectionId } = reviewFirstPhase(sql, course, 4);
      const closed = must(closePhase(sql, { phase_id: course.phases[0].id, outcome: "passed", check_id: check.id, reflection_id: reflectionId }, WEDNESDAY));
      return { course, check, reflectionId, closed, sessions: listSessions(sql, { from: "2026-12-01", to: "2026-12-31" }) };
    });
    const { course, closed } = result;
    expect(closed.phase).toMatchObject({ status: "passed", reviews: [{ date: "2026-12-16", outcome: "passed", check_id: result.check.id, reflection_id: result.reflectionId, score: 80, gaps: [] }] });
    expect(closed.course.phases.map((p) => p.status)).toEqual(["passed", "active", "planned"]);
    expect(closed.course.steps.find((s) => s.id === course.phases[0].review_step_id)).toMatchObject({ done_on: "2026-12-16", scheduled_date: "2026-12-16" });
    expect(closed.course.milestones[0]).toMatchObject({ title: "Fake leaf shapes known", done: true });
    expect(closed.session).toMatchObject({ step_id: course.phases[0].review_step_id, kind: "study", minutes: 30, topic_ids: [course.topics[0].id] });
    expect(result.sessions.map((s) => s.id)).toContain(closed.session.id);
    expect(closed.course.topics.map((t) => t.level)).toEqual([null, null, null]);
  });

  it("refuses to pass below the rule, without the phase's quiz, or with topics the quiz missed", async () => {
    const result = await withSql((sql) => {
      const { course } = seedPhasedCourseSql(sql, MONDAY, {
        phases: [{ ...FAKE_PHASED_COURSE.phases![0], topics: ["Fake leaf shapes", "Fake plant families"] }, ...FAKE_PHASED_COURSE.phases!.slice(1)],
      });
      const { check, reflectionId } = reviewFirstPhase(sql, course, 5);
      const loose = must(recordCheck(sql, { kind: "quiz", results: [{ topic_id: course.topics[0].id, asked: 5, right: 5, skipped: 0, hints: 0 }, { topic_id: course.topics[1].id, asked: 5, right: 5, skipped: 0, hints: 0 }] }, WEDNESDAY));
      const low = must(recordCheck(sql, { kind: "quiz", phase_id: course.phases[0].id, results: [{ topic_id: course.topics[0].id, asked: 5, right: 5, skipped: 0, hints: 0 }, { topic_id: course.topics[1].id, asked: 5, right: 2, skipped: 0, hints: 0 }] }, WEDNESDAY));
      const pass = (checkId: string) => closePhase(sql, { phase_id: course.phases[0].id, outcome: "passed", check_id: checkId, reflection_id: reflectionId }, WEDNESDAY);
      return { missed: pass(check.id), loose: pass(loose.id), low: pass(low.id), after: getCourse(sql, course.id)! };
    });
    expect(result.missed).toMatchObject({ error: "invalid_input" });
    expect((result.missed as BrainError).message).toContain("Fake plant families");
    expect(result.loose).toMatchObject({ error: "invalid_input" });
    expect(result.low).toMatchObject({ error: "invalid_input" });
    expect((result.low as BrainError).message).toContain("70%");
    expect(result.after.phases[0]).toMatchObject({ status: "active", reviews: [] });
  });

  it("extends a failed phase with catch-up sessions and a fresh review, pushes later steps back and keeps the next phase shut until the learner moves on", async () => {
    const result = await withSql((sql) => {
      const { course } = seedPhasedCourseSql(sql, MONDAY);
      const before = getCourse(sql, course.id)!;
      const { check, reflectionId } = reviewFirstPhase(sql, course, 2);
      const extended = must(
        closePhase(sql, {
          phase_id: course.phases[0].id,
          outcome: "extended",
          check_id: check.id,
          reflection_id: reflectionId,
          gaps: ["Fake lobes"],
          catch_up: [
            { title: "Fake lobes again", kind: "study", minutes: 30, topic: "Fake leaf shapes" },
            { title: "Fake teeth again", kind: "study", minutes: 30, topic: "Fake leaf shapes" },
            { title: "Fake mixed sort", kind: "study", minutes: 30, topic: "Fake leaf shapes" },
          ],
        }, WEDNESDAY),
      );
      const familyStep = course.steps.find((s) => s.phase_id === course.phases[1].id)!;
      const lockedLog = logSession(sql, { step_id: familyStep.id, kind: "study", minutes: 30, summary: "Fake early start" }, WEDNESDAY);
      const lockedExpand = expandPhase(sql, { course_id: course.id, phase_id: course.phases[2].id, steps: WATERING }, WEDNESDAY);
      const movedOn = must(closePhase(sql, { phase_id: course.phases[0].id, outcome: "moved_on", gaps: ["Fake teeth"] }, WEDNESDAY));
      const expanded = expandPhase(sql, { course_id: course.id, phase_id: course.phases[2].id, steps: WATERING, allow_overrun: true }, WEDNESDAY);
      return { course, before, extended, lockedLog, lockedExpand, movedOn, expanded };
    });
    const { course, before, extended } = result;
    const first = course.phases[0];
    expect(extended.phase).toMatchObject({ status: "extended", reviews: [{ outcome: "extended", score: 40, gaps: ["Fake lobes"] }] });
    expect(extended.phase.review_step_id).not.toBe(first.review_step_id);
    const own = extended.course.steps.filter((s) => s.phase_id === first.id && s.done_on === null);
    expect(own.map((s) => [s.title, s.scheduled_date])).toEqual([
      ["Fake lobes again", "2026-12-17"],
      ["Fake teeth again", "2026-12-18"],
      ["Fake mixed sort", "2026-12-21"],
      ["Review: Fake leaves", "2026-12-22"],
    ]);
    const later = (c: Course) => c.steps.filter((s) => s.phase_id !== first.id).map((s) => s.scheduled_date!);
    later(extended.course).forEach((date, i) => expect(date > later(before)[i]).toBe(true));
    expect(extended.course.phases.map((p) => p.status)).toEqual(["extended", "planned", "planned"]);
    expect(extended.course.phases[2].planned).not.toBeNull();
    expect(result.lockedLog).toMatchObject({ error: "phase_locked" });
    expect(result.lockedExpand).toMatchObject({ error: "phase_locked" });

    expect(result.movedOn.phase).toMatchObject({ status: "moved_on", reviews: [{ outcome: "extended" }, { outcome: "moved_on", score: null, gaps: ["Fake teeth"] }] });
    expect(result.movedOn.course.phases[1]).toMatchObject({ status: "active", carried_gaps: ["Fake teeth"] });
    expect(result.expanded).toMatchObject({ phases: [{}, {}, { planned: null }] });
  });

  it("stretches the horizon when an extension pushes the phases past it, so later phase edits still save", async () => {
    const result = await withSql((sql) => {
      const { course } = seedPhasedCourseSql(sql, MONDAY);
      const { check, reflectionId } = reviewFirstPhase(sql, course, 2);
      const catch_up = Array.from({ length: 8 }, (_, i): StepInput => ({ title: `Fake catch-up ${i + 1}`, kind: "study", minutes: 30, topic: "Fake leaf shapes" }));
      const extended = must(closePhase(sql, { phase_id: course.phases[0].id, outcome: "extended", check_id: check.id, reflection_id: reflectionId, catch_up }, WEDNESDAY)).course;
      const reworded = updateCourse(sql, { id: course.id, reason: "Fake rewording", phases: [{ id: course.phases[2].id, purpose: "Water fake plants better" }] }, WEDNESDAY);
      return { course, extended, reworded };
    });
    const lastWeek = Math.max(...result.extended.phases.map((p) => p.week_end));
    expect(result.course.horizon_weeks).toBe(3);
    expect(lastWeek).toBeGreaterThan(3);
    expect(result.extended.horizon_weeks).toBe(lastWeek);
    expect(result.reworded).toMatchObject({ phases: [{}, {}, { purpose: "Water fake plants better" }] });
  });

  it("refuses a closed phase, a locked one and an unknown one", async () => {
    const result = await withSql((sql) => {
      const { course } = seedPhasedCourseSql(sql, MONDAY);
      const locked = closePhase(sql, { phase_id: course.phases[1].id, outcome: "moved_on" }, MONDAY);
      must(closePhase(sql, { phase_id: course.phases[0].id, outcome: "moved_on" }, MONDAY));
      return { locked, closed: closePhase(sql, { phase_id: course.phases[0].id, outcome: "moved_on" }, MONDAY), unknown: closePhase(sql, { phase_id: "ph_fake000000", outcome: "moved_on" }, MONDAY) };
    });
    expect(result.locked).toMatchObject({ error: "phase_locked" });
    expect(result.closed).toMatchObject({ error: "invalid_input" });
    expect(result.unknown).toMatchObject({ error: "invalid_input" });
  });
});
