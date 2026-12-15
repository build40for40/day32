import { describe, expect, it } from "vitest";
import {
  BRAIN_ERROR_STATUS,
  brainError,
  checkResultInput,
  isBrainError,
  MAX_PAGE_CHARS,
  pagePath,
  parseProposedChange,
  recallInput,
  setGoalInput,
  setLevelInput,
  setProfileInput,
  updateCourseInput,
  writePageInput,
} from "./contract";

const GOAL = "gl_fakegoal01";
const COURSE = "co_fakecours1";
const TOPIC = "tp_faketopic1";

describe("input schemas", () => {
  it("takes page paths of up to four folders ending .md, and refuses anything else", () => {
    expect(pagePath.parse(" a/b.md ")).toBe("a/b.md");
    expect(pagePath.safeParse("MEMORY.md").success).toBe(true);
    expect(pagePath.safeParse("a/b/c/d/e.md").success).toBe(true);
    const tooLong = `${"a".repeat(118)}.md`;
    for (const path of ["../x.md", "a/../x.md", "/x.md", "fake", "fake.txt", "a b.md", "a/b/c/d/e/f.md", tooLong]) expect(pagePath.safeParse(path).success, path).toBe(false);
  });

  it("refuses a blank or oversized page", () => {
    expect(writePageInput.safeParse({ path: "fake.md", body: "Fake text." }).success).toBe(true);
    expect(writePageInput.safeParse({ path: "fake.md", body: "  \n " }).success).toBe(false);
    expect(writePageInput.safeParse({ path: "fake.md", body: "x".repeat(MAX_PAGE_CHARS + 1) }).success).toBe(false);
  });

  it("bounds a recall query", () => {
    expect(recallInput.parse({ query: " fake query " })).toEqual({ query: "fake query" });
    expect(recallInput.safeParse({ query: "x" }).success).toBe(false);
    expect(recallInput.safeParse({ query: "x".repeat(201) }).success).toBe(false);
  });

  it("needs x and y to create a goal, and a change to patch one", () => {
    expect(setGoalInput.safeParse({ x: "Fake before", y: "Fake after" }).success).toBe(true);
    expect(setGoalInput.safeParse({ x: "Fake before" }).success).toBe(false);
    expect(setGoalInput.safeParse({ id: GOAL, status: "done" }).success).toBe(true);
    expect(setGoalInput.safeParse({ id: GOAL }).success).toBe(false);
  });

  it("needs a change besides the id and reason to update a course", () => {
    expect(updateCourseInput.safeParse({ id: COURSE, reason: "Fake reason", next_action: "Fake next step" }).success).toBe(true);
    expect(updateCourseInput.safeParse({ id: COURSE, reason: "Fake reason" }).success).toBe(false);
    expect(updateCourseInput.safeParse({ id: COURSE, reason: "Fake reason", topics: [{ gaps: ["Fake gap"] }] }).success).toBe(false);
  });

  it("needs two distinct check ids to set a level", () => {
    const level = { topic_id: TOPIC, level: 3, evidence: "Fake evidence" };
    expect(setLevelInput.safeParse({ ...level, check_ids: ["ck_fakecheck1", "ck_fakecheck2"] }).success).toBe(true);
    expect(setLevelInput.safeParse({ ...level, check_ids: ["ck_fakecheck1"] }).success).toBe(false);
    expect(setLevelInput.safeParse({ ...level, check_ids: ["ck_fakecheck1", "ck_fakecheck1"] }).success).toBe(false);
    expect(setLevelInput.safeParse({ ...level, level: 6, check_ids: ["ck_fakecheck1", "ck_fakecheck2"] }).success).toBe(false);
  });

  it("refuses more right answers than questions asked", () => {
    expect(checkResultInput.parse({ topic_id: TOPIC, asked: 5, right: 5 })).toMatchObject({ skipped: 0, hints: 0 });
    expect(checkResultInput.safeParse({ topic_id: TOPIC, asked: 5, right: 6 }).success).toBe(false);
  });

  it("takes only a style Pearl knows, and at least one profile field", () => {
    expect(setProfileInput.safeParse({ active_style: "socratic-tutor" }).success).toBe(true);
    expect(setProfileInput.safeParse({ active_style: "fake-style" }).success).toBe(false);
    expect(setProfileInput.safeParse({}).success).toBe(false);
  });
});

describe("parseProposedChange", () => {
  const change = (area: string, target: string | null, field: string, proposed: unknown) => ({ area, target, field, proposed, reason: "Fake reason", evidence: "Fake evidence" });

  it("accepts a valid change in every area", () => {
    for (const valid of [
      change("profile", null, "styles", ["hands-on"]),
      change("profile", null, "study", null),
      change("goal", GOAL, "y", "Fake after state"),
      change("course", COURSE, "next_action", "Fake next step"),
      change("course", COURSE, "new_topic", { name: "Fake topic" }),
      change("topic", TOPIC, "gaps", ["Fake gap"]),
      change("memory", null, "fact", "Fake fact about the learner"),
    ]) expect(parseProposedChange(valid), `${valid.area}.${valid.field}`).toEqual(valid);
  });

  it("refuses a field the area doesn't allow, including levels", () => {
    expect(parseProposedChange(change("profile", null, "nickname", "Fake"))).toBeNull();
    expect(parseProposedChange(change("topic", TOPIC, "level", 4))).toBeNull();
    expect(parseProposedChange(change("dream", null, "fact", "Fake fact"))).toBeNull();
  });

  it("refuses a target of the wrong shape", () => {
    expect(parseProposedChange(change("profile", GOAL, "level", "Fake level"))).toBeNull();
    expect(parseProposedChange(change("goal", null, "y", "Fake after state"))).toBeNull();
    expect(parseProposedChange(change("course", TOPIC, "next_action", "Fake next step"))).toBeNull();
    expect(parseProposedChange(change("topic", "not-an-id", "gaps", ["Fake gap"]))).toBeNull();
  });

  it("refuses a bad proposed value", () => {
    expect(parseProposedChange(change("profile", null, "active_style", "fake-style"))).toBeNull();
    expect(parseProposedChange(change("goal", GOAL, "x", "x"))).toBeNull();
    expect(parseProposedChange(change("course", COURSE, "steps", [{ title: "Fake step", kind: "nap", minutes: 10 }]))).toBeNull();
    expect(parseProposedChange(change("memory", null, "fact", undefined))).toBeNull();
  });
});

describe("brain errors", () => {
  it("maps each code to its HTTP status", () => {
    expect(BRAIN_ERROR_STATUS).toEqual({
      invalid_input: 400,
      lesson_not_found: 404,
      lesson_stale: 409,
      page_not_found: 404,
      page_protected: 400,
      vault_full: 400,
      goal_not_found: 404,
      course_not_found: 404,
      course_exists: 409,
      topic_not_found: 404,
      step_not_found: 404,
      check_not_found: 404,
      not_enough_evidence: 400,
      completed_work: 409,
      dream_not_found: 404,
      dream_not_pending: 409,
      change_not_found: 404,
      dream_stale: 409,
      style_not_found: 404,
    });
  });

  it("tells a brain error from anything else", () => {
    expect(brainError("page_not_found", "No page at fake.md.")).toEqual({ error: "page_not_found", message: "No page at fake.md." });
    expect(isBrainError(brainError("vault_full", "Fake."))).toBe(true);
    expect(isBrainError({ error: "made_up", message: "Fake." })).toBe(false);
    expect(isBrainError({ error: "invalid_input" })).toBe(false);
    expect(isBrainError([])).toBe(false);
    expect(isBrainError(null)).toBe(false);
  });
});
