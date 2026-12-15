import { describe, expect, it } from "vitest";
import { readFile } from "../memory/vault";
import { FAKE_GOAL, withSql } from "../testing";
import { coursePagePath, getCourse, updateCourse } from "./courses";
import { setGoal } from "./goals";
import { migrateCoursesToPhases } from "./migrate-phases";
import { setProfile } from "./profile";
import { insertTopic } from "./topics";

const CREATED = "2026-12-01T10:00:00.000Z";
const NOW = "2026-12-15T09:00:00.000Z";

const LEGACY_MILESTONES = [
  { title: "Fake leaf shapes known", done: true },
  { title: "Ten fake plants named", done: false },
];
const LEGACY_STEPS = [
  { id: "st_fakeleg001", title: "Read about fake leaf shapes", kind: "study", minutes: 20, topic: "Fake leaf shapes", detail: "Fake detail one", done_on: "2026-12-02" },
  { id: "st_fakeleg002", title: "Sort five fake leaves by shape", kind: "practice", minutes: 15, topic: "Fake leaf shapes", detail: "", done_on: null },
  { id: "st_fakeleg003", title: "Read about fake plant families", kind: "study", minutes: 25, topic: "Fake plant families", detail: "Fake detail three", done_on: null },
];

/** A course row exactly as Pearl saved it before phases: milestones without ids, steps without the new fields, no phases. */
function seedLegacy(sql: SqlStorage): string {
  const goal = setGoal(sql, FAKE_GOAL, new Date(CREATED));
  if ("error" in goal) throw new Error(goal.message);
  sql.exec(
    "INSERT INTO courses (id, goal_id, title, summary, colour, status, success, notes, next_action, milestones, steps, changes, created_at, updated_at) VALUES (?, ?, ?, ?, 'indigo', 'active', ?, ?, ?, ?, ?, ?, ?, ?)",
    "co_fakelegacy",
    goal.id,
    "Fake houseplants from scratch",
    "A fake course about fake houseplants.",
    "Names ten fake houseplants without a hint",
    "Fake notes",
    "Sort five fake leaves",
    JSON.stringify(LEGACY_MILESTONES),
    JSON.stringify(LEGACY_STEPS),
    JSON.stringify([{ date: "2026-12-01", reason: "Created" }]),
    CREATED,
    CREATED,
  );
  for (const name of ["Fake leaf shapes", "Fake plant families"]) insertTopic(sql, "co_fakelegacy", { name }, new Date(CREATED));
  return "co_fakelegacy";
}

describe("migrateCoursesToPhases", () => {
  it("reads an unmigrated course, then moves it into one active phase with a review, losing nothing", async () => {
    const result = await withSql((sql) => {
      setProfile(sql, { study: { minutes: 30, per_week: 3 }, practice: { minutes: 20, per_week: 1 } }, new Date(CREATED));
      const id = seedLegacy(sql);
      const unmigrated = getCourse(sql, id)!;
      migrateCoursesToPhases(sql, NOW);
      const migrated = getCourse(sql, id)!;
      migrateCoursesToPhases(sql, NOW);
      return { unmigrated, migrated, again: getCourse(sql, id)!, page: readFile(sql, coursePagePath(id))?.body };
    });
    const { unmigrated, migrated } = result;
    expect(unmigrated.phases).toEqual([]);
    expect(unmigrated.steps.map((s) => s.id)).toEqual(LEGACY_STEPS.map((s) => s.id));
    expect(unmigrated.start_date).toBe("2026-12-01");

    expect(migrated.phases).toHaveLength(1);
    const [phase] = migrated.phases;
    expect(phase).toMatchObject({ status: "active", title: "Fake houseplants from scratch", exit_criteria: ["Names ten fake houseplants without a hint"], topic_ids: migrated.topics.map((t) => t.id), planned: null });
    expect(phase.id).toMatch(/^ph_/);
    LEGACY_STEPS.forEach((legacy, i) => expect(migrated.steps[i]).toMatchObject({ ...legacy, phase_id: phase.id }));
    expect(migrated.steps[0].scheduled_date).toBeNull();
    expect(migrated.steps.slice(1).every((s) => s.scheduled_date !== null)).toBe(true);
    expect(migrated.steps).toHaveLength(4);
    expect(migrated.steps[3]).toMatchObject({ id: phase.review_step_id, kind: "review", minutes: 30, required: true, phase_id: phase.id, quiz: { topic_ids: phase.topic_ids } });
    expect(migrated.milestones.map(({ title, done }) => ({ title, done }))).toEqual(LEGACY_MILESTONES);
    for (const milestone of migrated.milestones) expect(milestone.id).toMatch(/^ms_/);
    expect(migrated).toMatchObject({ title: unmigrated.title, summary: unmigrated.summary, notes: unmigrated.notes, next_action: unmigrated.next_action, success: unmigrated.success, topics: unmigrated.topics, start_date: "2026-12-01", updated_at: CREATED });
    expect(migrated.changes).toEqual([...unmigrated.changes, { date: "2026-12-15", reason: "Moved into phases" }]);
    expect(result.page).toContain("- 2026-12-15: Moved into phases");
    expect(result.again).toEqual(migrated);
  });

  it("leaves a migrated course without a horizon, so more work is never refused as not fitting their time", async () => {
    const result = await withSql((sql) => {
      setProfile(sql, { study: { minutes: 20, per_week: 3 } }, new Date(CREATED));
      const id = seedLegacy(sql);
      migrateCoursesToPhases(sql, NOW);
      const migrated = getCourse(sql, id)!;
      const kept = migrated.steps.filter((s) => s.done_on === null).map(({ id, title, kind, minutes }) => ({ id, title, kind, minutes }));
      const added = updateCourse(sql, { id, reason: "Fake extra reading", steps: [{ title: "Read about fake roots", kind: "study", minutes: 20 }, ...kept] }, new Date(NOW));
      if ("error" in added) throw new Error(added.message);
      return { migrated, added };
    });
    expect(result.migrated.horizon_weeks).toBeNull();
    expect(result.added.horizon_weeks).toBeNull();
    expect(result.added.steps.map((s) => s.title)).toContain("Read about fake roots");
  });
});
