import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { brainFor, prepare, type LearnerBrain } from "./brain";
import { isBrainError, type Check, type Course, type DreamDecision, type ReflectResult, type Topic } from "./contract";
import { queuedDreams, saveProposal } from "./learning/dreams";
import { recall } from "./memory/recall";
import { SCHEMA_VERSION } from "./schema";
import { fakeUser, FAKE_COURSE, seedCourse, stubFor } from "./testing";

const inBrain = <T>(sub: string, fn: (brain: LearnerBrain, sql: SqlStorage) => T | Promise<T>) => runInDurableObject(stubFor(sub), (brain: LearnerBrain, state) => fn(brain, state.storage.sql));

const alarmOf = (sub: string) => runInDurableObject(stubFor(sub), (_: LearnerBrain, state) => state.storage.getAlarm());

const paths = (sql: SqlStorage) => sql.exec<{ path: string }>("SELECT path FROM files ORDER BY path").toArray().map((row) => row.path);

const tableCount = (sql: SqlStorage) => sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'").one().n;

describe("LearnerBrain", () => {
  it("migrates once, however often it's opened, and seeds nothing", async () => {
    await inBrain(fakeUser(), (brain, sql) => {
      brain.init();
      brain.init();
      const versions = sql.exec<{ version: number }>("SELECT version FROM schema_migrations").toArray();
      expect(versions.map((v) => v.version)).toEqual(Array.from({ length: SCHEMA_VERSION }, (_, i) => i + 1));
      expect(paths(sql)).toEqual([]);
    });
  });

  it("gives two people separate Durable Objects", async () => {
    const alice = fakeUser();
    const bob = fakeUser();
    expect(stubFor(alice).id.toString()).not.toBe(stubFor(bob).id.toString());
    await brainFor(env, alice).writePage({ path: "fake-alice.md", body: "# Fake Alice\n" });
    expect(await inBrain(bob, (brain, sql) => (brain.init(), paths(sql)))).toEqual([]);
    expect(await inBrain(alice, (_, sql) => paths(sql))).toEqual(["fake-alice.md"]);
  });

  it("wipes every table, then migrates afresh when it's next used", async () => {
    const sub = fakeUser();
    await brainFor(env, sub).remember("Fake fact that goes soon");
    await seedCourse(sub);
    expect(await brainFor(env, sub).reflect({ summary: "Fake reflection that goes soon" })).toMatchObject({ dream: "scheduled" });
    await brainFor(env, sub).wipe();
    expect(await inBrain(sub, (_, sql) => tableCount(sql))).toBe(0);
    expect(await alarmOf(sub)).toBeNull();
    expect(await brainFor(env, sub).summary()).toMatchObject({ page_count: 0, pages: [], remembered: [], profile: null, course: null, dreams: [] });
  });

  it("shows a remembered fact in the summary", async () => {
    const brain = brainFor(env, fakeUser());
    expect(await brain.remember("Fake fact about fake things")).toMatchObject({ saved: true });
    const summary = await brain.summary();
    expect(summary.remembered).toEqual(["Fake fact about fake things"]);
    expect(summary.pages.map((p) => p.path)).toEqual(["MEMORY.md"]);
  });

  it("reads back and recalls a page it wrote", async () => {
    const brain = brainFor(env, fakeUser());
    expect(await brain.writePage({ path: "notes/fake-page.md", body: "# Fake page\n\nFake zebra text.\n" })).toEqual({ path: "notes/fake-page.md", created: true });
    expect(await brain.readPage("notes/fake-page.md")).toMatchObject({ title: "Fake page", summary: "Fake zebra text.", body: "# Fake page\n\nFake zebra text.\n" });
    expect((await brain.recall("zebra")).map((hit) => hit.ref)).toEqual(["notes/fake-page.md"]);
    expect(await brain.writePage({ path: "MEMORY.md", body: "# Fake\n" })).toMatchObject({ error: "page_protected" });
  });

  it("backfills the recall index when an existing brain started below the recall index version", async () => {
    await inBrain(fakeUser(), (brain, sql) => {
      brain.init();
      sql.exec("INSERT INTO files (path, body, updated_at) VALUES (?, ?, ?)", "notes/fake.md", "# Fake\n\nFake glacier.\n", "2026-12-15T14:05:00.000Z");
      expect(recall(sql, "glacier")).toEqual([]);
      prepare(sql, "2026-12-15T14:05:00.000Z", 1);
      expect(recall(sql, "glacier")).toEqual([]);
      prepare(sql, "2026-12-15T14:05:00.000Z", SCHEMA_VERSION + 1);
      expect(recall(sql, "glacier").map((hit) => hit.ref)).toEqual(["notes/fake.md"]);
    });
  });

  it("saves a learner's profile, goal and course, and reads them back", async () => {
    const sub = fakeUser();
    const brain = brainFor(env, sub);
    expect(await brain.profile()).toBeNull();
    expect(await brain.getCourse()).toMatchObject({ error: "course_not_found", message: "No course yet. Plan one first." });
    const { goal, course } = await seedCourse(sub);
    expect(await brain.profile()).toMatchObject({ level: "Fake beginner" });
    expect(await brain.setProfile({ preferences: ["Fake direct feedback"] })).toMatchObject({ level: "Fake beginner", preferences: ["Fake direct feedback"] });
    expect(await brain.setGoal({ id: goal.id, motivation: "Fake new motivation" })).toMatchObject({ id: goal.id, motivation: "Fake new motivation" });
    expect(await brain.createCourse({ ...FAKE_COURSE, goal_id: goal.id })).toMatchObject({ error: "course_exists" });
    expect(await brain.getCourse()).toEqual(course);
    expect(await brain.getCourse("co_fake000000")).toMatchObject({ error: "course_not_found" });
    expect(await brain.updateCourse({ id: course.id, reason: "Fake reason", next_action: "Fake next action" })).toMatchObject({ next_action: "Fake next action" });
    expect(await brain.readPage("LEARNER.md")).toMatchObject({ title: "Learner" });
    expect(await brain.writePage({ path: "LEARNER.md", body: "# Fake\n" })).toMatchObject({ error: "page_protected" });
  });

  it("logs sessions and checks, earns a level and shows them in history and on the screen", async () => {
    const sub = fakeUser();
    const brain = brainFor(env, sub);
    const { course } = await seedCourse(sub);
    const topic = course.topics[0];
    const session = await brain.logSession({ step_id: course.steps[0].id, kind: "study", minutes: 20, summary: "Fake reading done" });
    expect(session).toMatchObject({ course_id: course.id, step_id: course.steps[0].id });
    const checks = [];
    for (const kind of ["quiz", "check"] as const) checks.push((await brain.recordCheck({ kind, results: [{ topic_id: topic.id, asked: 4, right: 3, skipped: 0, hints: 1 }] })) as Check);
    expect(await brain.setLevel({ topic_id: topic.id, level: 3, check_ids: [checks[0].id], evidence: "Fake one check" })).toMatchObject({ error: "not_enough_evidence" });
    expect(await brain.setLevel({ topic_id: topic.id, level: 3, check_ids: checks.map((c) => c.id), evidence: "Fake two checks" })).toMatchObject({ level: 3 });
    const history = await brain.history({});
    expect(history).toMatchObject({ sessions: [{ id: (session as { id: string }).id }], checks: [{}, {}], reflections: [] });
    const screen = await brain.screen();
    expect(screen).toMatchObject({ course: { id: course.id }, today_step: { id: course.steps[1].id }, dreams: [] });
    expect(((screen as { course: Course }).course.topics[0] as Topic).level).toBe(3);
    expect(await brain.screen("co_fake000000")).toMatchObject({ error: "course_not_found" });
  });

  it("schedules a dream on reflect, once a day, and confirms or dismisses its proposal", async () => {
    const sub = fakeUser();
    const brain = brainFor(env, sub);
    const { course } = await seedCourse(sub);
    const first = (await brain.reflect({ summary: "Fake week went fine" })) as ReflectResult;
    expect(first).toMatchObject({ created: true, dream: "scheduled", reflection: { course_id: course.id } });
    expect(await brain.reflect({ summary: "Fake retry" })).toEqual({ ...first, created: false, dream: "not_scheduled" });
    expect(await alarmOf(sub)).not.toBeNull();
    const dreamId = await inBrain(sub, (_, sql) => {
      const [queued, ...rest] = queuedDreams(sql);
      expect(rest).toEqual([]);
      expect(queued.reflection_id).toBe(first.reflection.id);
      saveProposal(sql, queued.id, { summary: "Fake proposal", changes: [
        { area: "profile", target: null, field: "level", proposed: "Fake improver", reason: "Fake reason", evidence: "Fake evidence" },
        { area: "course", target: course.id, field: "milestones", proposed: [], reason: "Fake reason", evidence: "Fake evidence" },
        { area: "memory", target: null, field: "fact", proposed: "Fake fact from a dream", reason: "Fake reason", evidence: "Fake evidence" },
      ] }, "fake-model", new Date());
      return queued.id;
    });
    expect((await brain.summary()).dreams.map((d) => d.id)).toEqual([dreamId]);
    expect(await brain.confirmDream({ dream_id: dreamId, change_ids: ["c1"] })).toMatchObject({ applied: ["c1"], remaining: ["c2", "c3"] });
    expect(await brain.dismissDream({ dream_id: dreamId, change_ids: ["c2"] })).toMatchObject({ dismissed: ["c2"], remaining: ["c3"] });
    const last = (await brain.confirmDream({ dream_id: dreamId })) as DreamDecision;
    expect(last).toMatchObject({ applied: ["c3"], remaining: [], dream: { status: "confirmed" } });
    expect(await brain.profile()).toMatchObject({ level: "Fake improver" });
    expect((await brain.summary()).remembered).toEqual(["Fake fact from a dream"]);
  });

  it("answers a failed change in a confirm with its error and keeps the rest unapplied", async () => {
    const sub = fakeUser();
    const brain = brainFor(env, sub);
    const { course } = await seedCourse(sub);
    await brain.updateCourse({ id: course.id, reason: "Fake milestone", milestones: [{ title: "Fake leaf shapes known", done: true }] });
    const reflected = await brain.reflect({ summary: "Fake reflection" });
    if (isBrainError(reflected)) throw new Error(reflected.message);
    const dreamId = await inBrain(sub, (_, sql) => {
      const [queued] = queuedDreams(sql);
      saveProposal(sql, queued.id, { summary: "Fake proposal", changes: [
        { area: "profile", target: null, field: "level", proposed: "Fake improver", reason: "Fake reason", evidence: "Fake evidence" },
        { area: "course", target: course.id, field: "milestones", proposed: [], reason: "Fake reason", evidence: "Fake evidence" },
      ] }, "fake-model", new Date());
      return queued.id;
    });
    expect(await brain.confirmDream({ dream_id: dreamId })).toMatchObject({ error: "completed_work" });
    expect(await brain.profile()).toMatchObject({ level: "Fake beginner" });
    expect((await brain.summary()).dreams.map((d) => d.changes.map((c) => c.state))).toEqual([["pending", "pending"]]);
  });
});
