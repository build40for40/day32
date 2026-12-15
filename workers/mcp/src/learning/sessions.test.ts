import { describe, expect, it } from "vitest";
import type { Session } from "../contract";
import { withSql, seedCourseSql } from "../testing";
import { getCourse, todayStep } from "./courses";
import { listSessions, logSession } from "./sessions";

const NOW = new Date("2026-12-15T14:05:00Z");

describe("logSession", () => {
  it("logs a session without any course", async () => {
    const session = await withSql((sql) => logSession(sql, { kind: "study", minutes: 10, summary: "Fake reading with no course" }, NOW));
    expect(session).toMatchObject({ course_id: null, step_id: null, date: "2026-12-15", minutes: 10, learner_notes: "", topic_ids: [] });
  });

  it("logs against the active course and marks the step done, so today's step moves on", async () => {
    const result = await withSql((sql) => {
      const { course } = seedCourseSql(sql, NOW);
      const session = logSession(sql, { step_id: course.steps[1].id, kind: "practice", minutes: 15, summary: "Fake sorting", learner_notes: "Fake: lobes still tricky", topic_ids: [course.topics[0].id] }, NOW);
      return { course, session, after: getCourse(sql, course.id)! };
    });
    expect(result.session).toMatchObject({ course_id: result.course.id, step_id: result.course.steps[1].id, learner_notes: "Fake: lobes still tricky" });
    expect(result.after.steps.map((s) => [s.id, s.done_on])).toEqual([
      [result.course.steps[1].id, "2026-12-15"],
      [result.course.steps[0].id, null],
      [result.course.steps[2].id, null],
    ]);
    expect(todayStep(result.after)?.id).toBe(result.course.steps[0].id);
  });

  it("gives back the first session when a done step is logged again", async () => {
    const result = await withSql((sql) => {
      const { course } = seedCourseSql(sql, NOW);
      const input = { step_id: course.steps[0].id, kind: "study" as const, minutes: 20, summary: "Fake reading" };
      const first = logSession(sql, input, NOW) as Session;
      const retry = logSession(sql, input, new Date("2026-12-15T15:00:00Z")) as Session;
      return { first, retry, all: listSessions(sql, { from: "2026-12-01", to: "2026-12-31" }) };
    });
    expect(result.retry).toEqual(result.first);
    expect(result.all).toHaveLength(1);
  });

  it("refuses a future date, an unknown course, step or topic", async () => {
    const result = await withSql((sql) => {
      const { course } = seedCourseSql(sql, NOW);
      const base = { kind: "study" as const, minutes: 5, summary: "Fake summary" };
      return {
        future: logSession(sql, { ...base, date: "2026-12-16" }, NOW),
        course: logSession(sql, { ...base, course_id: "co_fake000000" }, NOW),
        step: logSession(sql, { ...base, step_id: "st_fake000000" }, NOW),
        topic: logSession(sql, { ...base, topic_ids: ["tp_fake000000"] }, NOW),
        past: logSession(sql, { ...base, date: "2026-12-14", course_id: course.id }, NOW),
      };
    });
    expect(result.future).toMatchObject({ error: "invalid_input" });
    expect(result.course).toMatchObject({ error: "course_not_found" });
    expect(result.step).toMatchObject({ error: "step_not_found" });
    expect(result.topic).toMatchObject({ error: "topic_not_found" });
    expect(result.past).toMatchObject({ date: "2026-12-14" });
  });
});
