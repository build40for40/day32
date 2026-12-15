import { describe, expect, it } from "vitest";
import type { Course } from "../contract";
import { FAKE_COURSE, seedCourseSql, withSql } from "../testing";
import { getCheck, recordCheck } from "./checks";
import { createCourse, getCourse } from "./courses";

const NOW = new Date("2026-12-15T14:05:00Z");

describe("recordCheck", () => {
  it("records results on the active course with each topic's name, and leaves the topics alone", async () => {
    const result = await withSql((sql) => {
      const { course } = seedCourseSql(sql, NOW);
      const check = recordCheck(sql, { kind: "check", results: [{ topic_id: course.topics[0].id, asked: 5, right: 3, skipped: 1, hints: 2, gaps: ["Fake lobes"] }] }, NOW);
      return { course, check, read: "id" in check ? getCheck(sql, check.id) : null, after: getCourse(sql, course.id) };
    });
    expect(result.check).toMatchObject({
      course_id: result.course.id,
      date: "2026-12-15",
      kind: "check",
      results: [{ topic_id: result.course.topics[0].id, topic: "Fake leaf shapes", asked: 5, right: 3, skipped: 1, hints: 2, gaps: ["Fake lobes"], notes: "" }],
    });
    expect(result.read).toEqual(result.check);
    expect(result.after!.topics).toEqual(result.course.topics);
  });

  it("refuses a topic from another course, and no course at all", async () => {
    const result = await withSql((sql) => {
      const none = recordCheck(sql, { kind: "quiz", results: [{ topic_id: "tp_fake000000", asked: 1, right: 1, skipped: 0, hints: 0 }] }, NOW);
      const { course, goal } = seedCourseSql(sql, NOW);
      const other = createCourse(sql, { ...FAKE_COURSE, goal_id: goal.id, title: "Fake other course" }, NOW) as Course;
      return { none, foreign: recordCheck(sql, { course_id: course.id, kind: "quiz", results: [{ topic_id: other.topics[0].id, asked: 1, right: 1, skipped: 0, hints: 0 }] }, NOW) };
    });
    expect(result.none).toMatchObject({ error: "course_not_found" });
    expect(result.foreign).toMatchObject({ error: "topic_not_found" });
  });
});
