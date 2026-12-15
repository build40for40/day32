import { describe, expect, it } from "vitest";
import { isBrainError, type Goal } from "../contract";
import { ID_PATTERN } from "../ids";
import { FAKE_GOAL, withSql } from "../testing";
import { getGoal, listGoals, setGoal } from "./goals";

const NOW = new Date("2026-12-15T14:05:00Z");
const LATER = new Date("2026-12-16T09:00:00Z");

const created = (sql: SqlStorage, input = FAKE_GOAL, now = NOW): Goal => {
  const goal = setGoal(sql, input, now);
  if (isBrainError(goal)) throw new Error(goal.message);
  return goal;
};

describe("setGoal", () => {
  it("creates an active goal without an id", async () => {
    const { goal, read } = await withSql((sql) => {
      const goal = created(sql);
      return { goal, read: getGoal(sql, goal.id) };
    });
    expect(goal).toMatchObject({ x: FAKE_GOAL.x, y: FAKE_GOAL.y, motivation: FAKE_GOAL.motivation, status: "active", created_at: NOW.toISOString() });
    expect(goal.id).toMatch(ID_PATTERN);
    expect(goal.id.startsWith("gl_")).toBe(true);
    expect(read).toEqual(goal);
  });

  it("patches only the given keys, including the status", async () => {
    const goal = await withSql((sql) => setGoal(sql, { id: created(sql).id, y: "Fake learner who can name twenty fake plants", status: "done" }, LATER));
    expect(goal).toMatchObject({ x: FAKE_GOAL.x, y: "Fake learner who can name twenty fake plants", status: "done", created_at: NOW.toISOString(), updated_at: LATER.toISOString() });
  });

  it("lists goals newest first", async () => {
    const ids = await withSql((sql) => {
      const older = created(sql, FAKE_GOAL, NOW).id;
      const newer = created(sql, { x: "Fake x again", y: "Fake y again" }, LATER).id;
      return { older, newer, listed: listGoals(sql).map((g) => g.id) };
    });
    expect(ids.listed).toEqual([ids.newer, ids.older]);
  });

  it("refuses an unknown id and a new goal without both ends", async () => {
    const result = await withSql((sql) => ({ unknown: setGoal(sql, { id: "gl_fake000000", status: "done" }, NOW), half: setGoal(sql, { x: "Fake x only" }, NOW) }));
    expect(result.unknown).toMatchObject({ error: "goal_not_found" });
    expect(result.half).toMatchObject({ error: "invalid_input" });
  });
});
