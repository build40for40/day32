import { DEFAULT_STYLE_ID, findStyle } from "@day32/instructions";
import { describe, expect, it } from "vitest";
import { isBrainError, type BrainSummary, type Phase, type Step } from "../contract";
import { queueDream, saveProposal } from "../learning/dreams";
import { normalizePhase, normalizeStep, reviewStep, type PhaseLike } from "../learning/plan";
import { saveReflection } from "../learning/reflections";
import { FAKE_COURSE, FAKE_GOAL, seedCourseSql, withSql } from "../testing";
import { remember } from "./remember";
import { buildScreenState, buildSummary, MAX_SUMMARY_PAGES, MAX_SUMMARY_REMEMBERED, renderSummary } from "./summary";
import { writeFile } from "./vault";

const NOW = new Date("2026-12-15T14:05:00Z");
const DEFAULT_STYLE = { id: DEFAULT_STYLE_ID, title: findStyle(DEFAULT_STYLE_ID)?.title ?? DEFAULT_STYLE_ID };

const EMPTY: BrainSummary = {
  today: "2026-12-15",
  time: "14:05",
  page_count: 0,
  pages: [],
  remembered: [],
  profile: null,
  goal: null,
  course: null,
  courses: [],
  today_step: null,
  style: DEFAULT_STYLE,
  check_due: false,
  check_waits: null,
  review_due: null,
  expansion_due: null,
  week: [],
  last_reflection: null,
  dreams: [],
  dream_queued: false,
};

const fakePhase = (n: number, raw: Omit<PhaseLike, "id" | "title">): Phase => normalizePhase({ id: `ph_fakephas0${n}`, title: `Fake phase ${n}`, ...raw });
const fakeStep = (id: string, phase: Phase, raw: Partial<Step> = {}): Step => normalizeStep({ id, title: `Fake session ${id}`, kind: "study", minutes: 30, phase_id: phase.id, ...raw });
const fakeReview = (id: string, phase: Phase, raw: Partial<Step> = {}): Step => ({ ...reviewStep(phase, undefined, () => id), ...raw });

/** Puts phases and steps on a seeded course, with each phase pointing at the review among the steps. */
function savePlan(sql: SqlStorage, courseId: string, phases: Phase[], steps: Step[], startDate = "2026-12-07"): void {
  const withReviews = phases.map((phase) => ({ ...phase, review_step_id: steps.find((step) => step.kind === "review" && step.phase_id === phase.id)?.id ?? "" }));
  sql.exec("UPDATE courses SET phases = ?, steps = ?, start_date = ? WHERE id = ?", JSON.stringify(withReviews), JSON.stringify(steps), startDate, courseId);
}

/** Phase 1 in weeks 1 and 2 with its sessions done and its review on Friday 18 December, then phase 2. */
function seedReviewWeek(sql: SqlStorage, createdAt: Date, reviewOn = "2026-12-18"): void {
  const { course } = seedCourseSql(sql, createdAt);
  const one = fakePhase(1, { week_start: 1, week_end: 2, status: "active", exit_criteria: ["Fake criterion"] });
  const two = fakePhase(2, { week_start: 3, week_end: 4 });
  savePlan(sql, course.id, [one, two], [
    fakeStep("st_fakedone01", one, { done_on: "2026-12-08" }),
    fakeReview("st_fakerevw01", one, { scheduled_date: reviewOn }),
    fakeStep("st_fakenext01", two, { scheduled_date: "2026-12-21" }),
    fakeReview("st_fakerevw02", two, { scheduled_date: "2026-12-26" }),
  ]);
}

describe("buildSummary", () => {
  it("gives an empty learner the London time, the default style and nothing else", async () => {
    expect(await withSql((sql) => buildSummary(sql, NOW))).toEqual(EMPTY);
  });

  it("lists pages newest first and what was remembered", async () => {
    const summary = await withSql((sql) => {
      writeFile(sql, "notes/fake-old.md", "# Fake old\n\nOlder.\n", "2026-12-14T09:00:00.000Z", "mcp");
      writeFile(sql, "notes/fake-new.md", "# Fake new\n\nNewer.\n", "2026-12-15T09:00:00.000Z", "mcp");
      remember(sql, "Fake fact", NOW);
      return buildSummary(sql, NOW);
    });
    expect(summary.page_count).toBe(3);
    expect(summary.pages.map((p) => p.path)).toEqual(["MEMORY.md", "notes/fake-new.md", "notes/fake-old.md"]);
    expect(summary.remembered).toEqual(["Fake fact"]);
  });

  it("caps the pages and keeps the newest remembered lines", async () => {
    const summary = await withSql((sql) => {
      for (let i = 0; i < MAX_SUMMARY_PAGES + 3; i++) sql.exec("INSERT INTO files (path, body, updated_at) VALUES (?, '# Fake', ?)", `fake-${i}.md`, NOW.toISOString());
      for (let i = 0; i < MAX_SUMMARY_REMEMBERED + 2; i++) remember(sql, `Fake fact ${i}`, NOW);
      return buildSummary(sql, NOW);
    });
    expect(summary.page_count).toBe(MAX_SUMMARY_PAGES + 4);
    expect(summary.pages).toHaveLength(MAX_SUMMARY_PAGES);
    expect(summary.remembered).toHaveLength(MAX_SUMMARY_REMEMBERED);
    expect(summary.remembered.at(-1)).toBe(`Fake fact ${MAX_SUMMARY_REMEMBERED + 1}`);
  });

  it("shows the goal, the active course with today's step and a weekly check once a week has passed", async () => {
    const summary = await withSql((sql) => {
      seedCourseSql(sql, new Date("2026-12-07T12:00:00Z"));
      return buildSummary(sql, NOW);
    });
    expect(summary.goal).toMatchObject({ x: FAKE_GOAL.x, y: FAKE_GOAL.y });
    expect(summary.course).toMatchObject({ title: FAKE_COURSE.title });
    expect(summary.courses.map((c) => c.title)).toEqual([FAKE_COURSE.title]);
    expect(summary.today_step).toEqual(summary.course!.steps[0]);
    expect(summary.check_due).toBe(true);
    expect(summary.last_reflection).toBeNull();
  });

  it("lists a pending dream, and a queued one as still running", async () => {
    const summary = await withSql((sql) => {
      seedCourseSql(sql, NOW);
      const saved = saveReflection(sql, { summary: "Fake reflection" }, NOW);
      if (isBrainError(saved)) throw new Error(saved.message);
      const pending = queueDream(sql, saved.reflection.id, NOW);
      saveProposal(sql, pending.id, { summary: "Fake proposal", changes: [{ area: "memory", target: null, field: "fact", proposed: "Fake fact", reason: "Fake reason", evidence: "Fake evidence" }] }, "fake-model", NOW);
      queueDream(sql, saved.reflection.id, NOW);
      return buildSummary(sql, NOW);
    });
    expect(summary.dreams.map((d) => [d.status, d.summary])).toEqual([["pending", "Fake proposal"]]);
    expect(summary.dream_queued).toBe(true);
    expect(summary.last_reflection).toBe("2026-12-15");
    expect(renderSummary(summary)).toContain(`Dream proposals waiting for the learner:\nDream ${summary.dreams[0].id}`);
  });
});

describe("phase reviews and weekly checks", () => {
  it("makes a phase review and a weekly check in the same week one sitting, with one quiz and one reflection and no separate check_due", async () => {
    const summary = await withSql((sql) => {
      seedReviewWeek(sql, new Date("2026-12-07T12:00:00Z"));
      return buildSummary(sql, NOW);
    });
    expect(summary.check_due).toBe(false);
    expect(summary.review_due).toEqual({ kind: "both", phase_id: "ph_fakephas01", step_id: "st_fakerevw01", date: "2026-12-18" });
    expect(summary.today_step?.id).toBe("st_fakerevw01");
    const text = renderSummary(summary);
    expect(text).toContain(
      "A phase review is due for Phase 1, Fake phase 1 (ph_fakephas01) (step st_fakerevw01, Fri 18 Dec). A weekly check is due the same week, so make them one sitting: one quiz on every topic in the phase, one reflection, then the decision.",
    );
    expect(text.match(/A weekly check is due/g)).toHaveLength(1);
    expect(text.match(/quiz/g)).toHaveLength(1);
    expect(text).toContain("It's the phase review, so run it with the reflect skill, not as a lesson.");
  });

  it("says a phase review is due on its own when no weekly check is", async () => {
    const summary = await withSql((sql) => {
      seedReviewWeek(sql, new Date("2026-12-14T12:00:00Z"));
      return buildSummary(sql, NOW);
    });
    expect(summary.review_due).toMatchObject({ kind: "phase", step_id: "st_fakerevw01" });
    const text = renderSummary(summary);
    expect(text).toContain("A phase review is due for Phase 1, Fake phase 1 (ph_fakephas01) (step st_fakerevw01, Fri 18 Dec). Run it with the reflect skill");
    expect(text).not.toContain("A weekly check is due");
  });

  it("holds a due weekly check for a phase review later the same week while sessions come first, and teaches today's step", async () => {
    const summary = await withSql((sql) => {
      const { course } = seedCourseSql(sql, new Date("2026-12-07T12:00:00Z"));
      const one = fakePhase(1, { week_start: 1, week_end: 2, status: "active" });
      savePlan(sql, course.id, [one], [fakeStep("st_fakenext01", one, { scheduled_date: "2026-12-16" }), fakeReview("st_fakerevw01", one, { scheduled_date: "2026-12-18" })]);
      return buildSummary(sql, NOW);
    });
    expect(summary).toMatchObject({ check_due: false, review_due: null, check_waits: { phase_id: "ph_fakephas01", step_id: "st_fakerevw01", date: "2026-12-18" } });
    expect(summary.today_step?.id).toBe("st_fakenext01");
    const text = renderSummary(summary);
    expect(text).toContain("A weekly check is due, but the review of Phase 1, Fake phase 1 (ph_fakephas01) (step st_fakerevw01) is dated Fri 18 Dec, the same week, with sessions still to do before it.");
    expect(text).not.toContain("A phase review is due");
  });

  it("keeps a weekly check separate from a phase review in a later week", async () => {
    const summary = await withSql((sql) => {
      const { course } = seedCourseSql(sql, new Date("2026-12-07T12:00:00Z"));
      const one = fakePhase(1, { week_start: 1, week_end: 3, status: "active" });
      savePlan(sql, course.id, [one], [fakeStep("st_fakenext01", one, { scheduled_date: "2026-12-16" }), fakeReview("st_fakerevw01", one, { scheduled_date: "2026-12-26" })]);
      return buildSummary(sql, NOW);
    });
    expect(summary.review_due).toEqual({ kind: "weekly", phase_id: null, step_id: null, date: "2026-12-15" });
    const text = renderSummary(summary);
    expect(text).toContain("A weekly check is due.");
    expect(text).not.toContain("A phase review is due");
  });
});

describe("today's step, expansion and the week ahead", () => {
  it("never picks a step in a locked phase, and skips what was left behind in a phase moved on from", async () => {
    const result = await withSql((sql) => {
      const { course } = seedCourseSql(sql, new Date("2026-12-07T12:00:00Z"));
      const one = fakePhase(1, { week_start: 1, week_end: 1, status: "active" });
      const two = fakePhase(2, { week_start: 2, week_end: 2 });
      savePlan(sql, course.id, [one, two], [fakeStep("st_fakelock01", two), fakeReview("st_fakerevw01", one), fakeReview("st_fakerevw02", two)]);
      const locked = buildSummary(sql, NOW).today_step?.id;
      savePlan(sql, course.id, [{ ...one, status: "moved_on" }, { ...two, status: "active" }], [fakeStep("st_fakeleft01", one), fakeStep("st_fakelock01", two), fakeReview("st_fakerevw02", two)]);
      return { locked, movedOn: buildSummary(sql, NOW).today_step?.id };
    });
    expect(result).toEqual({ locked: "st_fakerevw01", movedOn: "st_fakelock01" });
  });

  it("has no step while the current phase isn't written out, and asks for it to be expanded", async () => {
    const summary = await withSql((sql) => {
      const { course } = seedCourseSql(sql, new Date("2026-12-07T12:00:00Z"));
      const one = fakePhase(1, { week_start: 1, week_end: 1, status: "passed" });
      const two = fakePhase(2, { week_start: 2, week_end: 3, status: "active", planned: { study_sessions: 3, practice_sessions: 1, minutes: 120 } });
      savePlan(sql, course.id, [one, two], [fakeReview("st_fakerevw01", one, { done_on: "2026-12-13" }), fakeReview("st_fakerevw02", two, { scheduled_date: "2026-12-26" })]);
      return buildSummary(sql, NOW);
    });
    expect(summary.today_step).toBeNull();
    expect(summary.expansion_due).toEqual({ phase_id: "ph_fakephas02", starts: "2026-12-14" });
    const text = renderSummary(summary);
    expect(text).toContain("Phase 2, Fake phase 2 (ph_fakephas02) isn't written out yet. Write out its sessions with brain.expandPhase before the next session.");
    expect(text).toContain("Phase 2, Fake phase 2 (ph_fakephas02) was due to start Mon 14 Dec and isn't written out yet. Offer to write out its sessions with brain.expandPhase.");
  });

  it("shows where the course is, the current phase and the dated sessions of the next 7 days", async () => {
    const summary = await withSql((sql) => {
      seedReviewWeek(sql, new Date("2026-12-14T12:00:00Z"), "2026-12-15");
      return buildSummary(sql, NOW);
    });
    expect(summary.week.map((day) => day.steps.map((step) => step.id))).toEqual([["st_fakerevw01"], [], [], [], [], [], ["st_fakenext01"]]);
    const text = renderSummary(summary);
    expect(text).toContain("Week 2 of 4, 2026-12-07 to");
    expect(text).toContain("Current phase: Phase 1 of 2: Fake phase 1 (ph_fakephas01), weeks 1 to 2, active. Phase 2 stays locked until this phase's review is logged.");
    expect(text).toContain("Next 7 days:\n- Tue 15 Dec (today): st_fakerevw01 Review: Fake phase 1 (review, 30 min)\n- Mon 21 Dec: st_fakenext01 Fake session st_fakenext01 (study, 30 min)");
  });

  it("falls back to the first upcoming step for a course without phases", async () => {
    const { course, summary } = await withSql((sql) => ({ course: seedCourseSql(sql, NOW).course, summary: buildSummary(sql, NOW) }));
    expect(summary.today_step).toEqual(course.steps[0]);
  });
});

describe("buildScreenState", () => {
  it("uses the active course, a given one, or refuses an unknown id", async () => {
    const result = await withSql((sql) => {
      const empty = buildScreenState(sql, NOW);
      const { course } = seedCourseSql(sql, NOW);
      return { empty, course, active: buildScreenState(sql, NOW), given: buildScreenState(sql, NOW, course.id), unknown: buildScreenState(sql, NOW, "co_fake000000") };
    });
    const week = ["2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20", "2026-12-21"].map((date) => ({ date, steps: result.course.steps.filter((step) => step.scheduled_date === date) }));
    expect(result.empty).toEqual({ today: "2026-12-15", course: null, today_step: null, style: DEFAULT_STYLE, dreams: [], review_due: null, week: [] });
    expect(result.active).toEqual({ today: "2026-12-15", course: result.course, today_step: result.course.steps[0], style: DEFAULT_STYLE, dreams: [], review_due: null, week });
    expect(result.given).toEqual(result.active);
    expect(result.unknown).toMatchObject({ error: "course_not_found" });
  });

  it("carries the same review, today's step and week as open_pearl", async () => {
    const { summary, screen } = await withSql((sql) => {
      seedReviewWeek(sql, new Date("2026-12-07T12:00:00Z"));
      return { summary: buildSummary(sql, NOW), screen: buildScreenState(sql, NOW) };
    });
    expect(screen).toMatchObject({ review_due: summary.review_due, today_step: summary.today_step, week: summary.week });
  });
});

describe("renderSummary", () => {
  it("says there's nothing yet for an empty learner", () => {
    expect(renderSummary(EMPTY)).toBe(
      `It's 14:05 on Tuesday 15 December 2026, UK time.\n\nNo profile yet.\n\nNo goal yet.\n\nNo active course yet.\n\nStyle: ${DEFAULT_STYLE.title} (${DEFAULT_STYLE_ID}).\n\nNo pages yet.\n\nNothing remembered yet.`,
    );
  });

  it("lists pages and remembered lines, and says when the list is cut", () => {
    const text = renderSummary({
      ...EMPTY,
      page_count: 3,
      pages: [
        { path: "notes/fake-a.md", title: "Fake A", summary: "First line.", updated_at: NOW.toISOString() },
        { path: "notes/fake-b.md", title: "Fake B", summary: "", updated_at: NOW.toISOString() },
      ],
      remembered: ["Fake fact"],
    });
    expect(text).toContain("\n\nPages (the newest 2 of 3):\n- notes/fake-a.md: Fake A. First line.\n- notes/fake-b.md: Fake B\n\nRemembered:\n- Fake fact");
  });

  it("shows the profile, goal, course, today's step and a due check", async () => {
    const summary = await withSql((sql) => {
      seedCourseSql(sql, new Date("2026-12-07T12:00:00Z"));
      return buildSummary(sql, NOW);
    });
    const text = renderSummary({ ...summary, profile: { level: "Fake beginner", interests: ["fake ferns"], study: { minutes: 20, per_week: 3 }, practice: null, styles: [], active_style: DEFAULT_STYLE_ID, preferences: [], updated_at: NOW.toISOString() } });
    expect(text).toContain("Profile:\n- Level: Fake beginner\n- Interests: fake ferns\n- Study: 20 minutes, 3 times a week");
    expect(text).toContain(`Goal (${summary.goal!.id}): ${FAKE_GOAL.x} -> ${FAKE_GOAL.y}`);
    expect(text).toContain(`Active course: ${FAKE_COURSE.title} (${summary.course!.id}), 0 of 4 steps done.`);
    expect(text).toContain(`Today's step: ${summary.today_step!.id}: Read about fake leaf shapes`);
    expect(text).toContain("A weekly check is due.");
  });
});
