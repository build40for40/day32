import { describe, expect, it } from "vitest";
import type { Check, Course, RecordCheckInput } from "../contract";
import { FAKE_COURSE, seedCourseSql, withSql } from "../testing";
import { recordCheck } from "./checks";
import { createCourse } from "./courses";
import { getTopic, setLevel } from "./topics";

const NOW = new Date("2026-12-15T14:05:00Z");

const check = (sql: SqlStorage, course: Course, results: RecordCheckInput["results"]) => recordCheck(sql, { course_id: course.id, kind: "quiz", results }, NOW) as Check;
const asked = (topicId: string, n = 5) => ({ topic_id: topicId, asked: n, right: Math.min(n, 4), skipped: 0, hints: 0 });

describe("setLevel", () => {
  it("sets the level from two checks on the topic and appends the evidence", async () => {
    const { topic, a, b } = await withSql((sql) => {
      const { course } = seedCourseSql(sql, NOW);
      const id = course.topics[0].id;
      const a = check(sql, course, [asked(id)]);
      const b = check(sql, course, [asked(id)]);
      return { a, b, topic: setLevel(sql, { topic_id: id, level: 3, check_ids: [a.id, b.id], evidence: "Fake 8 of 10 across two quizzes" }, NOW) };
    });
    expect(topic).toMatchObject({ level: 3 });
    expect((topic as { evidence: string[] }).evidence.at(-1)).toBe(`2026-12-15: level 3. Fake 8 of 10 across two quizzes (${a.id}, ${b.id})`);
  });

  it("refuses one check, or the same check twice", async () => {
    const result = await withSql((sql) => {
      const { course } = seedCourseSql(sql, NOW);
      const id = course.topics[0].id;
      const a = check(sql, course, [asked(id)]);
      return {
        one: setLevel(sql, { topic_id: id, level: 2, check_ids: [a.id], evidence: "Fake one check" }, NOW),
        twice: setLevel(sql, { topic_id: id, level: 2, check_ids: [a.id, a.id], evidence: "Fake same check" }, NOW),
        level: getTopic(sql, id)?.level,
      };
    });
    expect(result.one).toMatchObject({ error: "not_enough_evidence" });
    expect(result.twice).toMatchObject({ error: "not_enough_evidence" });
    expect(result.level).toBeNull();
  });

  it("refuses a check from another course, one that skipped the topic and one that doesn't exist", async () => {
    const result = await withSql((sql) => {
      const { course, goal } = seedCourseSql(sql, NOW);
      const other = createCourse(sql, { ...FAKE_COURSE, goal_id: goal.id, title: "Fake other course" }, NOW) as Course;
      const [first, second] = course.topics.map((t) => t.id);
      const good = check(sql, course, [asked(first)]);
      const elsewhere = check(sql, other, [asked(other.topics[0].id)]);
      const unrelated = check(sql, course, [asked(second)]);
      const input = (ids: string[]) => ({ topic_id: first, level: 2, check_ids: ids, evidence: "Fake evidence" });
      return {
        elsewhere: setLevel(sql, input([good.id, elsewhere.id]), NOW),
        unrelated: setLevel(sql, input([good.id, unrelated.id]), NOW),
        missing: setLevel(sql, input([good.id, "ck_fake000000"]), NOW),
        topic: setLevel(sql, { ...input([good.id, unrelated.id]), topic_id: "tp_fake000000" }, NOW),
      };
    });
    expect(result.elsewhere).toMatchObject({ error: "not_enough_evidence" });
    expect(result.unrelated).toMatchObject({ error: "not_enough_evidence" });
    expect(result.missing).toMatchObject({ error: "check_not_found" });
    expect(result.topic).toMatchObject({ error: "topic_not_found" });
  });

  it("leaves a level outside 0 to 5 to the database to refuse", async () => {
    await withSql((sql) => {
      const { course } = seedCourseSql(sql, NOW);
      const id = course.topics[0].id;
      const ids = [check(sql, course, [asked(id)]).id, check(sql, course, [asked(id)]).id];
      expect(() => setLevel(sql, { topic_id: id, level: 6, check_ids: ids, evidence: "Fake too high" }, NOW)).toThrow(/CHECK constraint failed/);
    });
  });
});
