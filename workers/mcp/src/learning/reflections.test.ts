import { describe, expect, it } from "vitest";
import { seedCourseSql, withSql } from "../testing";
import { addDays } from "../time";
import { activeCourse } from "./courses";
import { CHECK_INTERVAL_DAYS, checkDue, getReflection, saveReflection } from "./reflections";

const NOW = new Date("2026-12-15T14:05:00Z");
const day = (date: string) => new Date(`${date}T12:00:00Z`);

describe("saveReflection", () => {
  it("saves a reflection on the active course and gives back the same one later that day", async () => {
    const result = await withSql((sql) => {
      const { course } = seedCourseSql(sql, NOW);
      const first = saveReflection(sql, { summary: "Fake week went fine", requests: ["Fake: shorter steps"] }, NOW);
      const again = saveReflection(sql, { summary: "Fake second try" }, new Date("2026-12-15T20:00:00Z"));
      return { course, first, again, read: "reflection" in first ? getReflection(sql, first.reflection.id) : null };
    });
    expect(result.first).toMatchObject({ created: true, reflection: { course_id: result.course.id, date: "2026-12-15", summary: "Fake week went fine", requests: ["Fake: shorter steps"], limits: [], check_ids: [] } });
    expect(result.again).toEqual({ created: false, reflection: (result.first as { reflection: unknown }).reflection });
    expect(result.read).toEqual((result.first as { reflection: unknown }).reflection);
  });

  it("refuses an unknown course and saves one without a course", async () => {
    const result = await withSql((sql) => ({ unknown: saveReflection(sql, { course_id: "co_fake000000", summary: "Fake" }, NOW), none: saveReflection(sql, { summary: "Fake with no course" }, NOW) }));
    expect(result.unknown).toMatchObject({ error: "course_not_found" });
    expect(result.none).toMatchObject({ created: true, reflection: { course_id: null } });
  });
});

describe("checkDue", () => {
  it(`is due ${CHECK_INTERVAL_DAYS} days after the course starts, then ${CHECK_INTERVAL_DAYS} days after each reflection`, async () => {
    const result = await withSql((sql) => {
      const { course } = seedCourseSql(sql, day("2026-12-01"));
      const due = (date: string) => checkDue(sql, activeCourse(sql), date);
      const fromStart = [due("2026-12-07"), due("2026-12-08")];
      saveReflection(sql, { summary: "Fake reflection" }, day("2026-12-08"));
      return { course, fromStart, fromReflection: [due(addDays("2026-12-08", 6)), due(addDays("2026-12-08", 7))], none: checkDue(sql, null, "2026-12-31") };
    });
    expect(result.fromStart).toEqual([false, true]);
    expect(result.fromReflection).toEqual([false, true]);
    expect(result.none).toBe(false);
  });
});
