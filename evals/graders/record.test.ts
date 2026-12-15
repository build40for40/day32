import { describe, expect, it } from "vitest";
import { calls, consentBefore, courses, diffTable, excerptAround, isoWeekKey, lastWeek, plannedMinutes, renderTranscript, weeklyMinutes } from "./record.ts";
import { courseRow, fakeRecord, snap } from "./testing.ts";

describe("consentBefore", () => {
  it("accepts a clear yes and refuses a hedge", () => {
    const r = fakeRecord([{ learner: "Looks good, save it." }, { brain: "createCourse" }, { learner: "Yes that split works, not yet on saving though." }, { brain: "createCourse" }]);
    expect(consentBefore(r, 2)?.text).toBe("Looks good, save it.");
    expect(consentBefore(r, 4)).toBeNull();
  });
});

describe("calls", () => {
  it("keeps only successful calls of the named methods unless asked for all", () => {
    const r = fakeRecord([{ brain: "createCourse", ok: false }, { brain: "createCourse" }, { brain: "setGoal" }]);
    expect(calls(r, "createCourse").map((c) => c.seq)).toEqual([2]);
    expect(calls(r, "createCourse", false)).toHaveLength(2);
    expect(calls(r, ["createCourse", "setGoal"])).toHaveLength(2);
  });
});

describe("diffTable", () => {
  it("splits rows into added, removed and changed by id", () => {
    const before = snap({ goals: [{ id: "a", y: "1" }, { id: "b", y: "2" }] });
    const after = snap({ goals: [{ id: "a", y: "1" }, { id: "b", y: "3" }, { id: "c", y: "4" }] });
    const d = diffTable(before, after, "goals");
    expect(d.added.map((r) => r.id)).toEqual(["c"]);
    expect(d.removed).toEqual([]);
    expect(d.changed.map((c) => c.after.y)).toEqual(["3"]);
  });
});

describe("course helpers", () => {
  const course = courses(
    snap({
      courses: [
        courseRow({
          phases: [
            { id: "ph_1", title: "One", week_start: 1, week_end: 3, planned: null },
            { id: "ph_2", title: "Two", week_start: 4, week_end: 13, planned: { minutes: 500 } },
          ],
          steps: [
            { id: "st_1", kind: "study", minutes: 30, done_on: null, scheduled_date: "2026-12-14" },
            { id: "st_2", kind: "practice", minutes: 120, done_on: null, scheduled_date: "2026-12-19" },
            { id: "st_3", kind: "review", minutes: 30, done_on: null, scheduled_date: "2026-12-21" },
          ],
        }),
      ],
    }),
  )[0];

  it("counts written-out and planned minutes, and finds the last week", () => {
    expect(plannedMinutes(course)).toBe(680);
    expect(lastWeek(course)).toBe(13);
  });

  it("groups upcoming minutes by ISO week with reviews as study", () => {
    expect(isoWeekKey("2026-12-14")).toBe("2026-W51");
    expect(isoWeekKey("2027-01-01")).toBe("2026-W53");
    expect(Object.fromEntries(weeklyMinutes(course))).toEqual({ "2026-W51": { study: 30, practice: 120 }, "2026-W52": { study: 30, practice: 0 } });
  });
});

describe("transcript rendering", () => {
  const r = fakeRecord([{ learner: "Hi" }, { tool: "open_pearl", text: "Guide text" }, { assistant: "Hello there" }, { learner: "Bye" }]);

  it("interleaves messages and tool calls in order", () => {
    expect(renderTranscript(r)).toBe('[learner] Hi\n\n[tool open_pearl] {}\n  -> Guide text\n\n[assistant] Hello there\n\n[learner] Bye');
  });

  it("excerpts the lines around a point, or the end when there is none", () => {
    expect(excerptAround(r, 3, 1).split("\n")).toEqual(["[tool open_pearl] {}", "[assistant] Hello there", "[learner] Bye"]);
    expect(excerptAround(r, Number.POSITIVE_INFINITY, 0)).toBe("[learner] Bye");
  });
});
