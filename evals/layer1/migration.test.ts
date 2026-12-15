import { describe, expect } from "vitest";
import type { Course } from "../../workers/mcp/src/contract";
import { check, Learner, TODAY, useSandbox } from "./harness";
import { seedLegacyVault, type LegacyCourse, type LegacyVault } from "./vaults";

useSandbox();

const FIXTURES = Object.entries(import.meta.glob<LegacyVault>("../fixtures/vaults/legacy-*.json", { eager: true, import: "default" })).map(([path, vault]) => ({
  name: path.split("/").pop()!.replace(/\.json$/, ""),
  vault,
}));

const londonDate = (at: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(at));

/** A learner whose brain holds the fixture as saved before phases, plus every row as it was before the migration ran. */
async function migrated(vault: LegacyVault): Promise<{ learner: Learner; before: Record<string, any[]>; courses: Map<string, Course> }> {
  const learner = new Learner();
  await seedLegacyVault(learner, vault);
  const before = await learner.snapshot();
  const courses = new Map<string, Course>();
  for (const legacy of vault.courses) courses.set(legacy.id, await learner.course(legacy.id));
  return { learner, before, courses };
}

const allCourses = (vault: LegacyVault) => vault.courses.map((legacy) => ({ legacy, title: legacy.title }));

describe("migration", () => {
  check(["RULE-migrate", "AT6"], "there are at least four legacy fixture courses, one with done steps and done milestones", async () => {
    const courses = FIXTURES.flatMap((f) => f.vault.courses);
    expect(courses.length).toBeGreaterThanOrEqual(4);
    expect(courses.some((c) => c.steps.some((s) => s.done_on) && c.milestones.some((m) => m.done))).toBe(true);
  });

  for (const { name, vault } of FIXTURES) {
    describe(name, () => {
      check(["RULE-migrate", "AT6", "R1.1", "R3.1"], `${name}: every course moves into one active phase over all its topics, ending in a required 30-minute review`, async () => {
        const { courses } = await migrated(vault);
        for (const { legacy, title } of allCourses(vault)) {
          const course = courses.get(legacy.id)!;
          expect(course.phases, title).toHaveLength(1);
          const [phase] = course.phases;
          expect(phase.status, title).toBe("active");
          expect([...phase.topic_ids].sort(), title).toEqual(legacy.topics.map((t) => t.id).sort());
          expect(phase.exit_criteria, title).toEqual([legacy.success]);
          for (const step of course.steps) expect(step.phase_id, `${title}: ${step.title}`).toBe(phase.id);
          const last = course.steps[course.steps.length - 1];
          expect(last, title).toMatchObject({ kind: "review", minutes: 30, required: true, id: phase.review_step_id, done_on: null });
          expect(course.steps.filter((s) => s.kind === "review"), title).toHaveLength(1);
        }
      });

      check(["RULE-migrate", "AT6", "RULE-completed"], `${name}: every step keeps its id, order, title, kind, minutes, topic, detail and done date`, async () => {
        const { courses } = await migrated(vault);
        for (const { legacy, title } of allCourses(vault)) {
          const course = courses.get(legacy.id)!;
          const kept = course.steps.filter((s) => s.kind !== "review");
          expect(kept.map((s) => s.id), title).toEqual(legacy.steps.map((s) => s.id));
          legacy.steps.forEach((old, i) => expect(kept[i], `${title}: ${old.title}`).toMatchObject({ ...old, topic: old.topic ?? "", detail: old.detail ?? "" }));
        }
      });

      check(["RULE-migrate", "AT6", "RULE-completed"], `${name}: milestones keep their titles and done marks, and each gets an id`, async () => {
        const { courses } = await migrated(vault);
        for (const { legacy, title } of allCourses(vault)) {
          const course = courses.get(legacy.id)!;
          expect(course.milestones.map(({ title, done }) => ({ title, done })), title).toEqual(legacy.milestones);
          for (const m of course.milestones) expect(m.id, `${title}: ${m.title}`).toMatch(/^ms_[a-z0-9]{10}$/);
          expect(new Set(course.milestones.map((m) => m.id)).size).toBe(course.milestones.length);
        }
      });

      check(["RULE-migrate", "R1.4", "R2.1"], `${name}: the start date is the London day it was created, and upcoming steps are dated from today`, async () => {
        const { courses } = await migrated(vault);
        for (const { legacy, title } of allCourses(vault)) {
          const course = courses.get(legacy.id)!;
          expect(course.start_date, title).toBe(londonDate(legacy.created_at));
          for (const step of course.steps.filter((s) => s.done_on === null)) expect(step.scheduled_date && step.scheduled_date >= TODAY, `${title}: ${step.title} on ${step.scheduled_date}`).toBe(true);
        }
      });

      check(["RULE-migrate", "AT6"], `${name}: the change log says it moved into phases, and topics, levels, sessions, checks and pages are untouched`, async () => {
        const { learner, before, courses } = await migrated(vault);
        for (const { legacy, title } of allCourses(vault)) {
          const course = courses.get(legacy.id)!;
          expect(course.changes.slice(0, legacy.changes.length), title).toEqual(legacy.changes);
          expect(course.changes.some((c) => /moved into phases/i.test(c.reason)), title).toBe(true);
          expect(course.topics.map(({ id, name, level, evidence, gaps }) => ({ id, name, level, evidence, gaps })), title).toEqual(
            legacy.topics.map((t: LegacyCourse["topics"][number]) => ({ id: t.id, name: t.name, level: t.level ?? null, evidence: t.evidence ?? [], gaps: t.gaps ?? [] })),
          );
        }
        const after = await learner.snapshot();
        expect(after.sessions).toEqual(before.sessions);
        expect(after.reflections).toEqual(before.reflections);
        expect(after.checks.map(({ phase_id, ...rest }: any) => rest)).toEqual(before.checks);
        expect(after.checks.every((row: any) => row.phase_id === null)).toBe(true);
        for (const page of vault.pages.filter((p) => !p.path.startsWith("courses/"))) expect(after.files.find((f: any) => f.path === page.path)?.body).toBe(page.body);
      });
    });
  }

  check(["AT6"], "a course row in the old shape still reads back, with every new field filled", async () => {
    const [{ vault }] = FIXTURES;
    const learner = new Learner();
    await learner.must("setProfile", { level: "Fake" });
    const legacy = vault.courses[0];
    await learner.inSql((sql) => {
      sql.exec("INSERT INTO goals (id, x, y, motivation, status, created_at, updated_at) VALUES (?, ?, ?, '', 'active', ?, ?)", legacy.goal_id, "Fake x", "Fake y", legacy.created_at, legacy.created_at);
      sql.exec(
        "INSERT INTO courses (id, goal_id, title, summary, colour, status, success, notes, next_action, milestones, steps, changes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        legacy.id,
        legacy.goal_id,
        legacy.title,
        legacy.summary,
        legacy.colour,
        legacy.status,
        legacy.success,
        legacy.notes,
        legacy.next_action,
        JSON.stringify(legacy.milestones),
        JSON.stringify(legacy.steps),
        JSON.stringify(legacy.changes),
        legacy.created_at,
        legacy.updated_at,
      );
    });
    const course = await learner.course(legacy.id);
    expect(course.steps.slice(0, legacy.steps.length).map((s) => s.title)).toEqual(legacy.steps.map((s) => s.title));
    for (const step of course.steps) expect(step).toMatchObject({ objectives: expect.any(Array), outline: expect.any(Array), resources: expect.any(Array), checklist: expect.any(Array) });
    expect(course.start_date).toBe(londonDate(legacy.created_at));
  });
});
