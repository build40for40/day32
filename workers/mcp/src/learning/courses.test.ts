import { describe, expect, it } from "vitest";
import { isBrainError, type Course, type UpdateCourseInput } from "../contract";
import { ID_PATTERN } from "../ids";
import { readFile } from "../memory/vault";
import { FAKE_COURSE, FAKE_GOAL, seedCourseSql, withSql } from "../testing";
import { activeCourse, coursePagePath, createCourse, getCourse, listCourses, todayStep, updateCourse } from "./courses";
import { setGoal } from "./goals";
import { logSession } from "./sessions";

const NOW = new Date("2026-12-15T14:05:00Z");
const LATER = new Date("2026-12-16T09:00:00Z");

const updated = (sql: SqlStorage, input: UpdateCourseInput, now = LATER): Course => {
  const course = updateCourse(sql, input, now);
  if (isBrainError(course)) throw new Error(course.message);
  return course;
};

describe("createCourse", () => {
  it("creates topics, steps and milestones with fresh ids, a changes log and its page", async () => {
    const { course, page, read } = await withSql((sql) => {
      const { course } = seedCourseSql(sql, NOW);
      return { course, page: readFile(sql, coursePagePath(course.id))?.body, read: getCourse(sql, course.id) };
    });
    expect(course.id).toMatch(ID_PATTERN);
    expect(course).toMatchObject({ title: FAKE_COURSE.title, colour: "indigo", status: "active", page: `courses/${course.id}.md`, changes: [{ date: "2026-12-15", reason: "Created" }] });
    expect(course.topics.map((t) => [t.name, t.position, t.level])).toEqual([
      ["Fake leaf shapes", 0, null],
      ["Fake plant families", 1, null],
    ]);
    expect(course.topics[0].gaps).toEqual(["Mixes up fake lobes and fake teeth"]);
    expect(course.steps.map((s) => [s.id.slice(0, 3), s.kind, s.done_on])).toEqual([
      ["st_", "study", null],
      ["st_", "practice", null],
      ["st_", "study", null],
    ]);
    expect(course.milestones.map(({ title, done }) => ({ title, done }))).toEqual(FAKE_COURSE.milestones);
    for (const milestone of course.milestones) expect(milestone.id).toMatch(/^ms_/);
    expect(page).toBe(`# ${FAKE_COURSE.title}\n\n${FAKE_COURSE.summary}\n\n## Changes\n\n- 2026-12-15: Created\n`);
    expect(read).toEqual(course);
  });

  it("defaults to the newest active goal and refuses with none", async () => {
    const result = await withSql((sql) => {
      const none = createCourse(sql, FAKE_COURSE, NOW);
      const goal = setGoal(sql, FAKE_GOAL, NOW);
      const course = createCourse(sql, FAKE_COURSE, NOW);
      return { none, goal, course, unknown: createCourse(sql, { ...FAKE_COURSE, goal_id: "gl_fake000000" }, NOW) };
    });
    expect(result.none).toMatchObject({ error: "goal_not_found", message: "Set a goal with brain.setGoal first." });
    expect(result.course).toMatchObject({ goal_id: (result.goal as { id: string }).id });
    expect(result.unknown).toMatchObject({ error: "goal_not_found" });
  });

  it("refuses a second course with the same title for the same goal, naming the first", async () => {
    const { course, twin } = await withSql((sql) => {
      const { course, goal } = seedCourseSql(sql, NOW);
      return { course, twin: createCourse(sql, { ...FAKE_COURSE, goal_id: goal.id, title: FAKE_COURSE.title.toUpperCase() }, NOW) };
    });
    expect(twin).toMatchObject({ error: "course_exists" });
    expect((twin as { message: string }).message).toContain(course.id);
  });

  it("picks the active course updated most recently and lists every course newest first", async () => {
    const result = await withSql((sql) => {
      const { course: first, goal } = seedCourseSql(sql, NOW);
      const second = createCourse(sql, { ...FAKE_COURSE, goal_id: goal.id, title: "Fake second course" }, LATER) as Course;
      const activeBefore = activeCourse(sql)?.id;
      updated(sql, { id: first.id, reason: "Fake nudge", notes: "Fake newer notes" }, new Date("2026-12-17T09:00:00Z"));
      return { first: first.id, second: second.id, activeBefore, activeAfter: activeCourse(sql)?.id, listed: listCourses(sql).map((c) => c.id) };
    });
    expect(result.activeBefore).toBe(result.second);
    expect(result.activeAfter).toBe(result.first);
    expect(result.listed).toEqual([result.second, result.first]);
  });
});

describe("updateCourse", () => {
  it("replaces the upcoming steps and keeps done ones as they are", async () => {
    const { course, done } = await withSql((sql) => {
      const { course } = seedCourseSql(sql, NOW);
      logSession(sql, { course_id: course.id, step_id: course.steps[0].id, kind: "study", minutes: 20, summary: "Fake reading done" }, NOW);
      return { done: course.steps[0], course: updated(sql, { id: course.id, reason: "Fake week is shorter", steps: [{ title: "Five fake minutes of leaves", kind: "practice", minutes: 5 }] }) };
    });
    expect(course.steps).toHaveLength(2);
    expect(course.steps[0]).toEqual({ ...done, done_on: "2026-12-15" });
    expect(course.steps[1]).toMatchObject({ title: "Five fake minutes of leaves", kind: "practice", minutes: 5, topic: "", detail: "", done_on: null });
    expect(course.steps[1].id).not.toBe(done.id);
    expect(todayStep(course)?.title).toBe("Five fake minutes of leaves");
  });

  it("refuses to drop or undo a done milestone", async () => {
    const result = await withSql((sql) => {
      const { course } = seedCourseSql(sql, NOW);
      updated(sql, { id: course.id, reason: "Fake milestone reached", milestones: [{ title: "Fake leaf shapes known", done: true }, { title: "Ten fake plants named", done: false }] });
      return {
        dropped: updateCourse(sql, { id: course.id, reason: "Fake drop", milestones: [{ title: "Ten fake plants named", done: false }] }, LATER),
        undone: updateCourse(sql, { id: course.id, reason: "Fake undo", milestones: [{ title: "Fake leaf shapes known", done: false }] }, LATER),
        kept: updateCourse(sql, { id: course.id, reason: "Fake rename", milestones: [{ title: "fake leaf shapes known", done: true }] }, LATER),
      };
    });
    expect(result.dropped).toMatchObject({ error: "completed_work" });
    expect(result.undone).toMatchObject({ error: "completed_work" });
    expect(result.kept).toMatchObject({ milestones: [{ title: "fake leaf shapes known", done: true }] });
  });

  it("patches a topic by id without touching its level, and appends one without an id", async () => {
    const course = await withSql((sql) => {
      const { course } = seedCourseSql(sql, NOW);
      sql.exec("UPDATE topics SET level = 2 WHERE id = ?", course.topics[0].id);
      return updated(sql, { id: course.id, reason: "Fake topic change", topics: [{ id: course.topics[0].id, name: "Fake leaf edges", gaps: [] }, { name: "Fake soil" }] });
    });
    expect(course.topics.map((t) => [t.name, t.position, t.level, t.gaps])).toEqual([
      ["Fake leaf edges", 0, 2, []],
      ["Fake plant families", 1, null, []],
      ["Fake soil", 2, null, []],
    ]);
  });

  it("logs every change with its reason, on the course and its page", async () => {
    const { course, page } = await withSql((sql) => {
      const { course } = seedCourseSql(sql, NOW);
      const changed = updated(sql, { id: course.id, reason: "Fake learner asked for shorter steps", next_action: "Sort three fake leaves" });
      return { course: changed, page: readFile(sql, coursePagePath(course.id))?.body };
    });
    expect(course.next_action).toBe("Sort three fake leaves");
    expect(course.title).toBe(FAKE_COURSE.title);
    expect(course.changes).toEqual([
      { date: "2026-12-15", reason: "Created" },
      { date: "2026-12-16", reason: "Fake learner asked for shorter steps" },
    ]);
    expect(page).toContain("## Changes\n\n- 2026-12-15: Created\n- 2026-12-16: Fake learner asked for shorter steps\n");
  });

  it("refuses an unknown course, and a topic from another course without writing anything", async () => {
    const result = await withSql((sql) => {
      const { course, goal } = seedCourseSql(sql, NOW);
      const other = createCourse(sql, { ...FAKE_COURSE, goal_id: goal.id, title: "Fake other course" }, NOW) as Course;
      return {
        unknown: updateCourse(sql, { id: "co_fake000000", reason: "Fake reason", notes: "Fake" }, LATER),
        foreign: updateCourse(sql, { id: course.id, reason: "Fake reason", notes: "Fake changed", topics: [{ id: other.topics[0].id, name: "Fake stolen" }] }, LATER),
        after: getCourse(sql, course.id),
      };
    });
    expect(result.unknown).toMatchObject({ error: "course_not_found" });
    expect(result.foreign).toMatchObject({ error: "topic_not_found" });
    expect(result.after).toMatchObject({ notes: FAKE_COURSE.notes, changes: [{ reason: "Created" }] });
  });
});
