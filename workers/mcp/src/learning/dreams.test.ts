import { runInDurableObject } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import type { LearnerBrain } from "../brain";
import { z } from "zod";
import { isBrainError, stepInput, type BrainError, type Course, type DreamDecision, type Goal, type ProposedChange } from "../contract";
import { rememberedLines } from "../memory/remember";
import { FAKE_PHASED_COURSE, FAKE_STUDY_TIME, fakeUser, seedCourseSql, stubFor } from "../testing";
import { createCourse, getCourse, updateCourse } from "./courses";
import { confirmDream, currentValue, dismissDream, DreamRollback, failDream, getDream, pendingDreams, queueDream, saveProposal } from "./dreams";
import { getGoal } from "./goals";
import { getProfile, setProfile } from "./profile";
import { saveReflection } from "./reflections";

const NOW = new Date("2026-12-15T14:05:00Z");
const LATER = new Date("2026-12-15T15:00:00Z");

interface Seeded {
  sql: SqlStorage;
  transaction: <T>(fn: () => T) => T;
  goal: Goal;
  course: Course;
  dreamId: string;
}

/** A course, a reflection on it and a queued dream, with the storage to run a confirm in a transaction. */
function inDream<T>(fn: (seeded: Seeded) => T): Promise<T> {
  return runInDurableObject(stubFor(fakeUser()), (brain: LearnerBrain, state) => {
    brain.init();
    const sql = brain.sql;
    setProfile(sql, { level: "Fake beginner" }, NOW);
    const { goal, course } = seedCourseSql(sql, NOW);
    const saved = saveReflection(sql, { summary: "Fake reflection" }, NOW);
    if (isBrainError(saved)) throw new Error(saved.message);
    const dreamId = queueDream(sql, saved.reflection.id, NOW).id;
    return fn({ sql, transaction: (run) => state.storage.transactionSync(run), goal, course, dreamId });
  });
}

/** Runs confirmDream the way the brain does: in a transaction that a DreamRollback undoes. */
function confirmIn(seeded: Seeded, changeIds?: string[]): DreamDecision | BrainError {
  try {
    return seeded.transaction(() => confirmDream(seeded.sql, { dream_id: seeded.dreamId, change_ids: changeIds }, LATER));
  } catch (e) {
    if (e instanceof DreamRollback) return e.brainError;
    throw e;
  }
}

const must = <T>(value: T | BrainError): T => {
  if (isBrainError(value)) throw new Error(value.message);
  return value;
};

const change = (area: ProposedChange["area"], target: string | null, field: string, proposed: unknown): ProposedChange => ({ area, target, field, proposed, reason: `Fake reason for ${field}`, evidence: "Fake evidence" });

const propose = (seeded: Seeded, changes: ProposedChange[]) => saveProposal(seeded.sql, seeded.dreamId, { summary: "Fake proposal", changes }, "fake-model", NOW);

describe("saveProposal", () => {
  it("numbers the changes, keeps what each would replace and changes nothing else", async () => {
    const result = await inDream((seeded) => {
      const dream = propose(seeded, [
        change("profile", null, "level", "Fake improver"),
        change("goal", "gl_fake000000", "y", "Fake y for a goal that's gone"),
        change("course", seeded.course.id, "next_action", "Fake next action"),
        change("memory", null, "fact", "Fake fact from a dream"),
      ]);
      return { dream, profile: getProfile(seeded.sql), course: getCourse(seeded.sql, seeded.course.id), remembered: rememberedLines(seeded.sql), pending: pendingDreams(seeded.sql).map((d) => d.id) };
    });
    expect(result.dream).toMatchObject({ status: "pending", summary: "Fake proposal", model: "fake-model", course_id: result.course!.id });
    expect(result.dream.changes.map((c) => [c.id, c.field, c.current, c.state])).toEqual([
      ["c1", "level", "Fake beginner", "pending"],
      ["c2", "next_action", result.course!.next_action, "pending"],
      ["c3", "fact", null, "pending"],
    ]);
    expect(result.profile?.level).toBe("Fake beginner");
    expect(result.course?.changes).toHaveLength(1);
    expect(result.remembered).toEqual([]);
    expect(result.pending).toEqual([result.dream.id]);
  });

  it("marks a dream with nothing left to propose as empty, and counts failures", async () => {
    const result = await inDream((seeded) => {
      const empty = propose(seeded, [change("topic", "tp_fake000000", "name", "Fake gone")]);
      const retry = failDream(seeded.sql, seeded.dreamId, "fake_timeout", NOW, false);
      const failed = failDream(seeded.sql, seeded.dreamId, "fake_timeout", NOW, true);
      return { empty, retry, failed };
    });
    expect(result.empty).toMatchObject({ status: "empty", changes: [] });
    expect(result.retry).toMatchObject({ status: "queued", attempts: 1, error: "fake_timeout" });
    expect(result.failed).toMatchObject({ status: "failed", attempts: 2 });
  });
});

describe("confirmDream", () => {
  it("applies every pending change through the same writes the model uses", async () => {
    const result = await inDream((seeded) => {
      const topic = seeded.course.topics[0];
      propose(seeded, [
        change("profile", null, "preferences", ["Fake direct feedback"]),
        change("goal", seeded.goal.id, "y", "Fake learner who can name twelve fake plants"),
        change("course", seeded.course.id, "next_action", "Sort three fake leaves"),
        change("course", seeded.course.id, "new_topic", { name: "Fake soil" }),
        change("topic", topic.id, "gaps", ["Fake teeth"]),
        change("memory", null, "fact", "Fake fact from a dream"),
      ]);
      return { decision: confirmIn(seeded), profile: getProfile(seeded.sql), goal: getGoal(seeded.sql, seeded.goal.id), course: getCourse(seeded.sql, seeded.course.id)!, remembered: rememberedLines(seeded.sql) };
    });
    expect(result.decision).toMatchObject({ applied: ["c1", "c2", "c3", "c4", "c5", "c6"], dismissed: [], remaining: [], dream: { status: "confirmed" } });
    expect((result.decision as DreamDecision).dream.changes.every((c) => c.state === "accepted")).toBe(true);
    expect(result.profile?.preferences).toEqual(["Fake direct feedback"]);
    expect(result.goal?.y).toBe("Fake learner who can name twelve fake plants");
    expect(result.course.next_action).toBe("Sort three fake leaves");
    expect(result.course.topics.map((t) => t.name)).toEqual(["Fake leaf shapes", "Fake plant families", "Fake soil"]);
    expect(result.course.topics[0].gaps).toEqual(["Fake teeth"]);
    expect(result.course.changes.at(-1)?.reason).toBe("Accepted from a dream: Fake reason for gaps");
    expect(result.remembered).toEqual(["Fake fact from a dream"]);
  });

  it("applies a subset and keeps the rest pending, then dismissing the rest confirms the dream", async () => {
    const result = await inDream((seeded) => {
      propose(seeded, [change("profile", null, "level", "Fake improver"), change("memory", null, "fact", "Fake fact from a dream")]);
      const first = confirmIn(seeded, ["c1"]);
      const rest = dismissDream(seeded.sql, { dream_id: seeded.dreamId }, LATER);
      return { first, rest, level: getProfile(seeded.sql)?.level, remembered: rememberedLines(seeded.sql) };
    });
    expect(result.first).toMatchObject({ applied: ["c1"], remaining: ["c2"], dream: { status: "pending" } });
    expect(result.rest).toMatchObject({ applied: [], dismissed: ["c2"], remaining: [], dream: { status: "confirmed" } });
    expect(result.level).toBe("Fake improver");
    expect(result.remembered).toEqual([]);
  });

  it("refuses a stale change and applies nothing", async () => {
    const result = await inDream((seeded) => {
      propose(seeded, [change("profile", null, "level", "Fake improver"), change("course", seeded.course.id, "next_action", "Fake dream action")]);
      updateCourse(seeded.sql, { id: seeded.course.id, reason: "Fake learner changed it", next_action: "Fake learner's own action" }, LATER);
      return { decision: confirmIn(seeded), level: getProfile(seeded.sql)?.level, dream: getDream(seeded.sql, seeded.dreamId) };
    });
    expect(result.decision).toMatchObject({ error: "dream_stale" });
    expect(result.level).toBe("Fake beginner");
    expect(result.dream?.status).toBe("pending");
  });

  it("refuses a change to a field that was empty at the dream and has been set since", async () => {
    const result = await inDream((seeded) => {
      propose(seeded, [change("profile", null, "study", { minutes: 30, per_week: 3 })]);
      setProfile(seeded.sql, { study: { minutes: 20, per_week: 2 } }, LATER);
      return { decision: confirmIn(seeded), study: getProfile(seeded.sql)?.study };
    });
    expect(result.decision).toMatchObject({ error: "dream_stale" });
    expect(result.study).toEqual({ minutes: 20, per_week: 2 });
  });

  it("rolls back every change when one fails", async () => {
    const result = await inDream((seeded) => {
      updateCourse(seeded.sql, { id: seeded.course.id, reason: "Fake milestone", milestones: [{ title: "Fake leaf shapes known", done: true }] }, NOW);
      propose(seeded, [change("profile", null, "level", "Fake improver"), change("course", seeded.course.id, "milestones", [{ title: "Fake new milestone", done: false }])]);
      return { decision: confirmIn(seeded), level: getProfile(seeded.sql)?.level, dream: getDream(seeded.sql, seeded.dreamId), course: getCourse(seeded.sql, seeded.course.id) };
    });
    expect(result.decision).toMatchObject({ error: "completed_work" });
    expect(result.level).toBe("Fake beginner");
    expect(result.dream?.changes.map((c) => c.state)).toEqual(["pending", "pending"]);
    expect(result.course?.milestones).toMatchObject([{ title: "Fake leaf shapes known", done: true }]);
  });

  it("applies phase-tagged upcoming steps through updateCourse, which refuses to drop a review and dates them again", async () => {
    const result = await inDream((seeded) => {
      setProfile(seeded.sql, { study: FAKE_STUDY_TIME }, NOW);
      const phased = must(createCourse(seeded.sql, { ...FAKE_PHASED_COURSE, goal_id: seeded.goal.id }, NOW));
      const upcoming = z.array(stepInput).parse(currentValue(seeded.sql, { area: "course", target: phased.id, field: "steps" }));
      const first = phased.phases[0].id;
      const added = [...upcoming.filter((s) => s.phase_id === first && s.kind !== "review"), { title: "Fake extra leaf drill", kind: "study" as const, minutes: 30, phase_id: first }, ...upcoming.filter((s) => s.phase_id !== first || s.kind === "review")];
      const dropped = upcoming.filter((s) => s.id !== phased.phases[1].review_step_id);
      propose(seeded, [change("course", phased.id, "steps", added), change("course", phased.id, "steps", dropped)]);
      const refused = confirmIn(seeded, ["c2"]);
      return { phased, refused, applied: confirmIn(seeded, ["c1"]), after: getCourse(seeded.sql, phased.id)! };
    });
    expect(result.applied).toMatchObject({ applied: ["c1"] });
    const first = result.after.steps.filter((s) => s.phase_id === result.phased.phases[0].id);
    expect(first.map((s) => [s.title, s.scheduled_date])).toEqual([
      ["Read about fake leaf shapes", "2026-12-15"],
      ["Sort fake leaves by shape", "2026-12-16"],
      ["Fake extra leaf drill", "2026-12-17"],
      ["Review: Fake leaves", "2026-12-18"],
    ]);
    expect(first[0]).toMatchObject({ id: result.phased.steps[0].id, resources: result.phased.steps[0].resources });
    expect(result.refused).toMatchObject({ error: "review_required" });
  });

  it("refuses an unknown dream or change, and a dream already decided", async () => {
    const result = await inDream((seeded) => {
      propose(seeded, [change("profile", null, "level", "Fake improver")]);
      const unknownChange = confirmIn(seeded, ["c9"]);
      const unknownDream = confirmDream(seeded.sql, { dream_id: "dr_fake000000" }, LATER);
      const dismissed = dismissDream(seeded.sql, { dream_id: seeded.dreamId }, LATER);
      return { unknownChange, unknownDream, dismissed, again: confirmIn(seeded), level: getProfile(seeded.sql)?.level };
    });
    expect(result.unknownChange).toMatchObject({ error: "change_not_found" });
    expect(result.unknownDream).toMatchObject({ error: "dream_not_found" });
    expect(result.dismissed).toMatchObject({ dismissed: ["c1"], dream: { status: "dismissed" } });
    expect(result.again).toMatchObject({ error: "dream_not_pending" });
    expect(result.level).toBe("Fake beginner");
  });
});

describe("currentValue", () => {
  it("reads upcoming steps only, and is undefined for a missing target or field", async () => {
    const result = await inDream(({ sql, course }) => ({
      steps: currentValue(sql, { area: "course", target: course.id, field: "steps" }),
      gone: currentValue(sql, { area: "course", target: "co_fake000000", field: "title" }),
      level: currentValue(sql, { area: "topic", target: course.topics[0].id, field: "level" }),
    }));
    expect(result.steps).toHaveLength(4);
    expect(result.gone).toBeUndefined();
    expect(result.level).toBeUndefined();
  });
});
