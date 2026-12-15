import { describe, expect, it } from "vitest";
import { MAX_HISTORY_DAYS, type Course } from "../contract";
import { FAKE_COURSE, seedCourseSql, withSql } from "../testing";
import { addDays } from "../time";
import { recordCheck } from "./checks";
import { createCourse } from "./courses";
import { history } from "./history";
import { saveReflection } from "./reflections";
import { logSession } from "./sessions";

const NOW = new Date("2026-12-15T14:05:00Z");
const fake = { kind: "study" as const, minutes: 10, summary: "Fake session" };

describe("history", () => {
  it("covers the last fortnight by default, newest first", async () => {
    const result = await withSql((sql) => {
      const { course } = seedCourseSql(sql, new Date("2026-11-01T12:00:00Z"));
      for (const date of ["2026-12-01", "2026-12-02", "2026-12-10", "2026-12-15"]) logSession(sql, { ...fake, date }, NOW);
      recordCheck(sql, { kind: "quiz", date: "2026-12-14", results: [{ topic_id: course.topics[0].id, asked: 2, right: 2, skipped: 0, hints: 0 }] }, NOW);
      saveReflection(sql, { summary: "Fake reflection" }, NOW);
      return history(sql, {}, NOW);
    });
    expect(result).toMatchObject({ from: "2026-12-02", to: "2026-12-15" });
    const { sessions, checks, reflections } = result as { sessions: { date: string }[]; checks: unknown[]; reflections: unknown[] };
    expect(sessions.map((s) => s.date)).toEqual(["2026-12-15", "2026-12-10", "2026-12-02"]);
    expect(checks).toHaveLength(1);
    expect(reflections).toHaveLength(1);
  });

  it("filters by range and by course", async () => {
    const result = await withSql((sql) => {
      const { course, goal } = seedCourseSql(sql, NOW);
      const other = createCourse(sql, { ...FAKE_COURSE, goal_id: goal.id, title: "Fake other course" }, NOW) as Course;
      logSession(sql, { ...fake, course_id: course.id, date: "2026-12-05" }, NOW);
      logSession(sql, { ...fake, course_id: other.id, date: "2026-12-06" }, NOW);
      logSession(sql, { ...fake, course_id: other.id, date: "2026-12-09" }, NOW);
      return { course, other, range: history(sql, { from: "2026-12-05", to: "2026-12-08" }, NOW), filtered: history(sql, { from: "2026-12-01", course_id: other.id }, NOW) };
    });
    expect((result.range as { sessions: { date: string }[] }).sessions.map((s) => s.date)).toEqual(["2026-12-06", "2026-12-05"]);
    expect((result.filtered as { sessions: { course_id: string }[] }).sessions.map((s) => s.course_id)).toEqual([result.other.id, result.other.id]);
  });

  it("refuses a range that runs backwards or is too long", async () => {
    const result = await withSql((sql) => ({
      backwards: history(sql, { from: "2026-12-10", to: "2026-12-01" }, NOW),
      long: history(sql, { from: addDays("2026-12-15", -MAX_HISTORY_DAYS), to: "2026-12-15" }, NOW),
      longest: history(sql, { from: addDays("2026-12-15", 1 - MAX_HISTORY_DAYS), to: "2026-12-15" }, NOW),
    }));
    expect(result.backwards).toMatchObject({ error: "invalid_input" });
    expect(result.long).toMatchObject({ error: "invalid_input" });
    expect(result.longest).toMatchObject({ sessions: [] });
  });
});
