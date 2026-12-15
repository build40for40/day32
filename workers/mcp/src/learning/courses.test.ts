import { describe, expect, it } from "vitest";
import { isBrainError, type BrainError, type Course, type CreateCourseInput, type Goal, type PreviewResult, type StepInput, type UpdateCourseInput } from "../contract";
import { ID_PATTERN } from "../ids";
import { readFile } from "../memory/vault";
import { FAKE_COURSE, FAKE_GOAL, FAKE_PHASED_COURSE, seedCourseSql, seedPhasedCourseSql, withSql } from "../testing";
import { activeCourse, coursePagePath, createCourse, getCourse, listCourses, previewCourse, sourcePagePath, todayStep, updateCourse } from "./courses";
import { setGoal } from "./goals";
import { setProfile } from "./profile";
import { logSession } from "./sessions";

const NOW = new Date("2026-12-15T14:05:00Z");
const LATER = new Date("2026-12-16T09:00:00Z");

const updated = (sql: SqlStorage, input: UpdateCourseInput, now = LATER): Course => {
  const course = updateCourse(sql, input, now);
  if (isBrainError(course)) throw new Error(course.message);
  return course;
};

describe("createCourse", () => {
  it("creates topics, steps and milestones with fresh ids, a changes log and its page, putting steps sent without phases in one phase with a review", async () => {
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
      ["st_", "review", null],
    ]);
    expect(course.phases).toHaveLength(1);
    expect(course.phases[0]).toMatchObject({ status: "active", review_step_id: course.steps[3].id, topic_ids: course.topics.map((t) => t.id), exit_criteria: [FAKE_COURSE.success] });
    expect(course.steps.every((s) => s.phase_id === course.phases[0].id)).toBe(true);
    expect(course.horizon_weeks).toBeNull();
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
      const review = course.steps[3];
      const steps = [{ title: "Five fake minutes of leaves", kind: "practice" as const, minutes: 5 }, { id: review.id, title: review.title, kind: review.kind, minutes: review.minutes }];
      return { done: course.steps[0], course: updated(sql, { id: course.id, reason: "Fake week is shorter", steps }) };
    });
    expect(course.steps.map((s) => s.kind)).toEqual(["study", "practice", "review"]);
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

const MONDAY = new Date("2026-12-14T09:00:00Z");
const WEEKDAYS_AND_SAT = { study_days: ["Mon", "Tue", "Wed", "Thu", "Fri"], practice_days: ["Sat"] } as const;
const STUDY_30 = { minutes: 30, per_week: 5 };
const PRACTICE_120 = { minutes: 120, per_week: 1 };
const INFERENCE_TOPICS = ["Fake batching", "Fake caching", "Fake routing", "Fake serving costs"];

/** n weeks of five 30-minute study sessions then a 120-minute practice, with one study session fewer in the last week to leave room for the review. */
function weeksOf(n: number, topic: string): StepInput[] {
  return Array.from({ length: n }, (_, week) => [
    ...Array.from({ length: week === n - 1 ? 4 : 5 }, (_, i) => ({ title: `Fake ${topic} reading ${week + 1}.${i + 1}`, kind: "study" as const, minutes: 30, topic })),
    { title: `Fake ${topic} build ${week + 1}`, kind: "practice" as const, minutes: 120, topic },
  ]).flat();
}

/** The brief's 13-week course: four phases, 5×30 minutes of study and 1×120 of practice a week, the first two phases written out. */
const THIRTEEN_WEEKS: CreateCourseInput = {
  title: "Fake inference for founders",
  summary: "A fake 13-week course on fake inference.",
  colour: "indigo",
  success: "Spots three fake inference business openings",
  next_action: "Read the fake batching primer, 30 minutes",
  milestones: [{ title: "Fake serving basics", done: false }],
  topics: INFERENCE_TOPICS.map((name) => ({ name })),
  schedule: { study_days: [...WEEKDAYS_AND_SAT.study_days], practice_days: [...WEEKDAYS_AND_SAT.practice_days] },
  horizon_weeks: 13,
  phases: [
    { title: "Fake batching", purpose: "Fake purpose one", week_start: 1, week_end: 3, exit_criteria: ["Explains fake batching"], topics: ["Fake batching"], milestone: "Fake serving basics", steps: weeksOf(3, "Fake batching") },
    { title: "Fake caching", purpose: "Fake purpose two", week_start: 4, week_end: 6, exit_criteria: ["Explains fake caching"], topics: ["Fake caching"], steps: weeksOf(3, "Fake caching") },
    { title: "Fake routing", purpose: "Fake purpose three", week_start: 7, week_end: 9, exit_criteria: ["Explains fake routing"], topics: ["Fake routing"], planned: { study_sessions: 14, practice_sessions: 3, minutes: 14 * 30 + 3 * 120 } },
    { title: "Fake costs", purpose: "Fake purpose four", week_start: 10, week_end: 13, exit_criteria: ["Prices fake serving"], topics: ["Fake serving costs"], planned: { study_sessions: 19, practice_sessions: 4, minutes: 19 * 30 + 4 * 120 } },
  ],
};

function seedThirteen(sql: SqlStorage, study = STUDY_30, input: Partial<CreateCourseInput> = {}): Course | BrainError {
  setProfile(sql, { study, practice: PRACTICE_120 }, MONDAY);
  const goal = setGoal(sql, FAKE_GOAL, MONDAY) as Goal;
  return createCourse(sql, { ...THIRTEEN_WEEKS, goal_id: goal.id, ...input }, MONDAY);
}

const must = <T>(value: T | BrainError): T => {
  if (isBrainError(value)) throw new Error(value.message);
  return value;
};

const upcomingOf = (course: Course) => course.steps.filter((step) => step.done_on === null);

describe("createCourse with phases", () => {
  it("plans all 13 weeks with about 78 sessions, writes out only the first two phases and dates every upcoming session", async () => {
    const course = must(await withSql((sql) => seedThirteen(sql)));
    expect(course.phases.map((p) => [p.week_start, p.week_end, p.status, p.planned === null])).toEqual([
      [1, 3, "active", true],
      [4, 6, "planned", true],
      [7, 9, "planned", false],
      [10, 13, "planned", false],
    ]);
    const planned = course.phases.reduce((sum, p) => sum + (p.planned ? p.planned.study_sessions + p.planned.practice_sessions : 0), 0);
    expect(course.steps.length + planned).toBe(78);
    expect(course.steps.filter((s) => s.phase_id === course.phases[2].id).map((s) => s.kind)).toEqual(["review"]);
    expect(course.start_date).toBe("2026-12-14");
    expect(course.target_end_date).toBe("2027-03-14");
    for (const step of upcomingOf(course)) {
      expect(step.scheduled_date).not.toBeNull();
      expect(step.scheduled_date! >= "2026-12-14" && step.scheduled_date! <= "2027-03-14").toBe(true);
    }
    const dates = course.steps.map((s) => s.scheduled_date!);
    expect(dates).toEqual([...dates].sort());
    expect(course.phases.map((p) => course.steps.find((s) => s.id === p.review_step_id)?.scheduled_date)).toEqual(["2027-01-02", "2027-01-23", "2027-02-13", "2027-03-13"]);
  });

  it("ends every phase in a required review on the phase's topics and keeps every agreed detail", async () => {
    const course = must(await withSql((sql) => seedPhasedCourseSql(sql, MONDAY).course));
    for (const phase of course.phases) {
      const own = course.steps.filter((s) => s.phase_id === phase.id);
      expect(own.at(-1)).toMatchObject({ id: phase.review_step_id, kind: "review", required: true, minutes: 30, quiz: { topic_ids: phase.topic_ids, pass_rule: { min_percent: 70, every_topic: true } } });
      expect(phase.topic_ids).toHaveLength(1);
    }
    expect(course.phases[0]).toMatchObject({ milestone_id: course.milestones[0].id, exit_criteria: ["Names five fake leaf shapes"], topic_ids: [course.topics[0].id] });
    expect(course.steps[0]).toMatchObject({
      objectives: ["Name five fake leaf shapes"],
      outline: [{ label: "Fake shapes explained", minutes: 20 }, { label: "Fake shape quiz", minutes: 10 }],
      resources: [{ title: "Fake leaf guide", author: "Fake Author", kind: "article" }],
      output: "A fake sketch of five leaf shapes",
      check_question: "Which fake leaf has lobes?",
      checklist: ["Read the fake guide", "Sketch five fake shapes"],
      scheduled_date: "2026-12-14",
    });
    expect(course.steps.map((s) => s.scheduled_date)).toEqual(["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-30"]);
  });

  it("refuses a plan that doesn't fit their time with the shortfall, and saves it only with allow_overrun", async () => {
    const result = await withSql((sql) => {
      const refused = seedThirteen(sql, { minutes: 20, per_week: 5 });
      const none = listCourses(sql).length;
      const allowed = createCourse(sql, { ...THIRTEEN_WEEKS, allow_overrun: true }, MONDAY);
      return { refused, none, allowed };
    });
    expect(result.refused).toMatchObject({ error: "plan_does_not_fit" });
    expect((result.refused as BrainError).message).toContain("650 minutes short");
    expect((result.refused as BrainError).message).toContain("about 5 more weeks");
    expect(result.none).toBe(0);
    expect(result.allowed).toMatchObject({ title: THIRTEEN_WEEKS.title });
  });

  it("refuses an unknown phase topic or milestone, and a phase that covers no topic", async () => {
    const result = await withSql((sql) => {
      const goal = setGoal(sql, FAKE_GOAL, MONDAY) as Goal;
      const [first, ...rest] = FAKE_PHASED_COURSE.phases!;
      const create = (phase: typeof first) => createCourse(sql, { ...FAKE_PHASED_COURSE, goal_id: goal.id, allow_overrun: true, phases: [phase, ...rest] }, MONDAY);
      const untagged = { ...first, topics: undefined, steps: first.steps!.map((step) => ({ ...step, topic: "Leaf shapes" })) };
      return { topic: create({ ...first, topics: ["Fake mystery"] }), milestone: create({ ...first, milestone: "Fake nowhere" }), none: create(untagged), courses: listCourses(sql) };
    });
    expect(result.topic).toMatchObject({ error: "invalid_input" });
    expect(result.none).toMatchObject({ error: "invalid_input", message: expect.stringContaining("covers none of the course's topics") });
    expect((result.topic as BrainError).message).toContain("Fake mystery");
    expect(result.milestone).toMatchObject({ error: "invalid_input" });
    expect(result.courses).toEqual([]);
  });
});

describe("source plans", () => {
  it("keeps the text of a plan they brought on a page beside the course, adding a later one below it", async () => {
    const page = await withSql((sql) => {
      const { course } = seedPhasedCourseSql(sql, MONDAY, { source_text: "Fake week 1: read the fake leaf guide. Fake week 5: the fake roots paper." });
      updated(sql, { id: course.id, reason: "Fake merge", source_text: "Fake extra plan: the fake soil docs." }, MONDAY);
      return readFile(sql, sourcePagePath(course.id))?.body;
    });
    expect(page).toContain("# Source plan for Fake houseplants in phases");
    expect(page).toContain("Fake week 5: the fake roots paper.");
    expect(page!.indexOf("Fake extra plan")).toBeGreaterThan(page!.indexOf("Fake week 5"));
  });
});

describe("previewCourse", () => {
  it("previews before any goal or time is saved, checking the fit against the time they gave", async () => {
    const result = await withSql((sql) => ({
      unsaved: previewCourse(sql, { ...THIRTEEN_WEEKS, study: { minutes: 20, per_week: 5 }, practice: PRACTICE_120 }, MONDAY),
      saved: previewCourse(sql, THIRTEEN_WEEKS, MONDAY),
      goals: sql.exec("SELECT COUNT(*) AS n FROM goals").one().n,
    }));
    expect(result.unsaved).toMatchObject({ course: { goal_id: "" }, fit: { study: { available: 1300 }, practice: { available: 1560 } } });
    expect(result.saved).toMatchObject({ fit: { study: { available: 0 }, practice: { available: 0 } } });
    expect(result.goals).toBe(0);
  });

  it("dates the course and reports the fit without saving anything", async () => {
    const result = await withSql((sql) => {
      setProfile(sql, { study: { minutes: 20, per_week: 5 }, practice: PRACTICE_120 }, MONDAY);
      setGoal(sql, FAKE_GOAL, MONDAY);
      const preview = previewCourse(sql, THIRTEEN_WEEKS, MONDAY);
      return { preview, courses: listCourses(sql), topics: sql.exec("SELECT COUNT(*) AS n FROM topics").one().n, pages: readFile(sql, coursePagePath((preview as PreviewResult).course.id)) };
    });
    const { course, fit } = result.preview as PreviewResult;
    expect(fit).toMatchObject({ fits: false, shortfall_minutes: 650, extra_weeks_needed: 5, study: { available: 1300 }, practice: { available: 1560 } });
    expect(fit.study.needed + fit.practice.needed).toBe(1950 + 1560);
    expect(fit.per_week).toHaveLength(13);
    expect(upcomingOf(course).every((s) => s.scheduled_date !== null)).toBe(true);
    expect(course.phases[0].topic_ids).toEqual([course.topics[0].id]);
    expect(result.courses).toEqual([]);
    expect(result.topics).toBe(0);
    expect(result.pages).toBeNull();
  });
});

describe("updateCourse with phases", () => {
  it("replaces only the named phase's upcoming steps, keeping a sent id and its details, and never touches done steps", async () => {
    const result = await withSql((sql) => {
      const { course } = seedPhasedCourseSql(sql, MONDAY);
      must(logSession(sql, { step_id: course.steps[1].id, kind: "study", minutes: 30, summary: "Fake sorting done" }, MONDAY));
      const before = getCourse(sql, course.id)!;
      const [phase1, phase2] = before.phases;
      const review1 = before.steps.find((s) => s.id === phase1.review_step_id)!;
      const reading = before.steps.find((s) => s.id === course.steps[0].id)!;
      const after = updated(sql, {
        id: course.id,
        reason: "Fake learner wants a drawing session",
        phases: [{ id: phase1.id, steps: [{ id: reading.id, title: "Read about fake leaf shapes again", kind: "study", minutes: 30 }, { title: "Draw fake leaves", kind: "study", minutes: 30 }, { id: review1.id, title: review1.title, kind: "review", minutes: 30 }] }],
      }, MONDAY);
      return { before, after, phase2, reading };
    });
    const { before, after, phase2, reading } = result;
    expect(after.steps[0]).toEqual(before.steps[0]);
    const kept = after.steps.find((s) => s.id === reading.id)!;
    expect(kept).toMatchObject({ title: "Read about fake leaf shapes again", resources: reading.resources, outline: reading.outline, phase_id: reading.phase_id });
    expect(after.steps.filter((s) => s.phase_id === before.phases[0].id && s.done_on === null).map((s) => s.title)).toEqual(["Read about fake leaf shapes again", "Draw fake leaves", "Review: Fake leaves"]);
    expect(after.steps.filter((s) => s.phase_id === phase2.id).map((s) => s.id)).toEqual(before.steps.filter((s) => s.phase_id === phase2.id).map((s) => s.id));
    expect(after.changes.at(-1)).toMatchObject({ reason: "Fake learner wants a drawing session" });
  });

  it("refuses to remove a review, turn it into a lesson or leave it out of its phase's steps", async () => {
    const result = await withSql((sql) => {
      const { course } = seedPhasedCourseSql(sql, MONDAY);
      const phase = course.phases[0];
      const review = course.steps.find((s) => s.id === phase.review_step_id)!;
      const base = { id: course.id, reason: "Fake change" };
      return {
        removed: updateCourse(sql, { ...base, remove_step_ids: [review.id] }, MONDAY),
        demoted: updateCourse(sql, { ...base, steps: [{ id: review.id, title: review.title, kind: "study", minutes: 30, phase_id: phase.id }] }, MONDAY),
        dropped: updateCourse(sql, { ...base, phases: [{ id: phase.id, steps: [{ title: "Fake only lesson", kind: "study", minutes: 30 }] }] }, MONDAY),
        after: getCourse(sql, course.id),
        course,
      };
    });
    expect(result.removed).toMatchObject({ error: "review_required" });
    expect(result.demoted).toMatchObject({ error: "review_required" });
    expect(result.dropped).toMatchObject({ error: "review_required" });
    expect(result.after!.steps).toEqual(result.course.steps);
  });

  it("refuses sessions for a phase whose gate is closed, and changes to a done step", async () => {
    const result = await withSql((sql) => {
      const { course } = seedPhasedCourseSql(sql, MONDAY);
      must(logSession(sql, { step_id: course.steps[0].id, kind: "study", minutes: 30, summary: "Fake reading done" }, MONDAY));
      return {
        locked: updateCourse(sql, { id: course.id, reason: "Fake early", phases: [{ id: course.phases[2].id, steps: [{ title: "Fake early watering", kind: "study", minutes: 30 }] }] }, MONDAY),
        done: updateCourse(sql, { id: course.id, reason: "Fake rewrite", steps: [{ id: course.steps[0].id, title: "Fake rewritten", kind: "study", minutes: 30 }] }, MONDAY),
      };
    });
    expect(result.locked).toMatchObject({ error: "phase_locked" });
    expect(result.done).toMatchObject({ error: "completed_work" });
  });

  it("adds a new phase with its review and dates, and refuses one that overlaps", async () => {
    const result = await withSql((sql) => {
      const { course } = seedPhasedCourseSql(sql, MONDAY);
      const added = updated(sql, { id: course.id, reason: "Fake extra phase", horizon_weeks: 4, phases: [{ title: "Fake repotting", purpose: "Repot fake plants", week_start: 4, week_end: 4, exit_criteria: ["Repots a fake fern"], topics: ["Fake watering"], planned: { study_sessions: 2, practice_sessions: 0, minutes: 60 } }] }, MONDAY);
      const overlap = updateCourse(sql, { id: course.id, reason: "Fake overlap", phases: [{ title: "Fake clash", purpose: "Clash with week 4", week_start: 4, week_end: 5, exit_criteria: ["Fake"], planned: { study_sessions: 1, practice_sessions: 0, minutes: 30 } }] }, MONDAY);
      return { added, overlap };
    });
    const phase = result.added.phases[3];
    expect(phase).toMatchObject({ title: "Fake repotting", status: "planned", planned: { study_sessions: 2 } });
    expect(result.added.steps.find((s) => s.id === phase.review_step_id)).toMatchObject({ kind: "review", scheduled_date: "2027-01-06" });
    expect(result.overlap).toMatchObject({ error: "invalid_input" });
  });

  it("makes a phase's new weeks the agreed ones, and leaves the other phases' as they were", async () => {
    const course = await withSql((sql) => {
      const created = must(seedThirteen(sql));
      return must(updateCourse(sql, { id: created.id, reason: "Fake: one more week on costs", horizon_weeks: 14, phases: [{ id: created.phases[3].id, week_end: 14 }] }, MONDAY));
    });
    expect(course.phases.map((p) => [p.week_start, p.week_end])).toEqual([[1, 3], [4, 6], [7, 9], [10, 14]]);
    expect(course.phases.map((p) => p.agreed_weeks)).toEqual([{ start: 1, end: 3 }, { start: 4, end: 6 }, { start: 7, end: 9 }, { start: 10, end: 14 }]);
  });

  it("dates upcoming steps again when their time changes, without counting as an update", async () => {
    const result = await withSql((sql) => {
      const { course } = seedPhasedCourseSql(sql, MONDAY);
      setProfile(sql, { study: { minutes: 60, per_week: 5 } }, LATER);
      return { course, after: getCourse(sql, course.id)! };
    });
    expect(result.course.steps.slice(0, 3).map((s) => s.scheduled_date)).toEqual(["2026-12-14", "2026-12-15", "2026-12-16"]);
    expect(result.after.steps.slice(0, 3).map((s) => s.scheduled_date)).toEqual(["2026-12-16", "2026-12-16", "2026-12-17"]);
    expect(result.after.updated_at).toBe(result.course.updated_at);
  });
});
