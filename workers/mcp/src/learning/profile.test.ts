import { DEFAULT_STYLE_ID } from "@day32/instructions";
import { describe, expect, it } from "vitest";
import { readFile } from "../memory/vault";
import { FAKE_GOAL, withSql } from "../testing";
import { setGoal } from "./goals";
import { getProfile, LEARNER_MD, setProfile } from "./profile";

const NOW = new Date("2026-12-15T14:05:00Z");

describe("setProfile", () => {
  it("starts from defaults and replaces only the given keys", async () => {
    const result = await withSql((sql) => {
      const before = getProfile(sql);
      setProfile(sql, { level: "Fake beginner", interests: ["fake ferns", "fake figs"], styles: ["visual"] }, NOW);
      return { before, after: setProfile(sql, { interests: ["fake cacti"] }, NOW), read: getProfile(sql) };
    });
    expect(result.before).toBeNull();
    expect(result.after).toEqual({ level: "Fake beginner", interests: ["fake cacti"], study: null, practice: null, styles: ["visual"], active_style: DEFAULT_STYLE_ID, preferences: [], updated_at: NOW.toISOString() });
    expect(result.read).toEqual(result.after);
  });

  it("clears a commitment given as null", async () => {
    const profile = await withSql((sql) => {
      setProfile(sql, { study: { minutes: 30, per_week: 3 }, practice: { minutes: 20, per_week: 1 } }, NOW);
      return setProfile(sql, { study: null }, NOW);
    });
    expect(profile.study).toBeNull();
    expect(profile.practice).toEqual({ minutes: 20, per_week: 1 });
  });

  it("rebuilds LEARNER.md from the profile and the active goals", async () => {
    const pages = await withSql((sql) => {
      setProfile(sql, { level: "Fake beginner", study: { minutes: 30, per_week: 3 } }, NOW);
      const first = readFile(sql, LEARNER_MD)?.body;
      const goal = setGoal(sql, FAKE_GOAL, NOW);
      const second = readFile(sql, LEARNER_MD)?.body;
      if ("id" in goal) setGoal(sql, { id: goal.id, status: "dropped" }, NOW);
      return { first, second, third: readFile(sql, LEARNER_MD)?.body };
    });
    expect(pages.first).toContain("- Level: Fake beginner");
    expect(pages.first).toContain("- Study: 30 minutes, 3 times a week");
    expect(pages.first).toContain("- None yet");
    expect(pages.second).toContain(`- ${FAKE_GOAL.x} -> ${FAKE_GOAL.y}`);
    expect(pages.third).not.toContain(FAKE_GOAL.x!);
  });
});
