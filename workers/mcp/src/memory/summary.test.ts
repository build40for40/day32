import { DEFAULT_STYLE_ID, findStyle } from "@day32/instructions";
import { describe, expect, it } from "vitest";
import { isBrainError, type BrainSummary } from "../contract";
import { queueDream, saveProposal } from "../learning/dreams";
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
  review_due: null,
  expansion_due: null,
  week: [],
  last_reflection: null,
  dreams: [],
  dream_queued: false,
};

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
    expect(text).toContain(`Active course: ${FAKE_COURSE.title} (${summary.course!.id}), 0 of 3 steps done.`);
    expect(text).toContain(`Today's step: ${summary.today_step!.id}: Read about fake leaf shapes`);
    expect(text).toContain("A weekly check is due.");
  });
});
