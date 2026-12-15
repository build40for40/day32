import { brainError, type BrainError, type Goal, type GoalStatus, type SetGoalInput } from "../contract";
import { newId } from "../ids";
import { definedKeys, type Row } from "./json";
import { writeLearnerPage } from "./profile";

const COLUMNS = "id, x, y, motivation, status, created_at, updated_at";

const toGoal = (row: Row): Goal => ({
  id: String(row.id),
  x: String(row.x),
  y: String(row.y),
  motivation: String(row.motivation),
  status: row.status as GoalStatus,
  created_at: String(row.created_at),
  updated_at: String(row.updated_at),
});

export function getGoal(sql: SqlStorage, id: string): Goal | null {
  const row = sql.exec<Row>(`SELECT ${COLUMNS} FROM goals WHERE id = ?`, id).toArray()[0];
  return row ? toGoal(row) : null;
}

/** Newest first. */
export function listGoals(sql: SqlStorage): Goal[] {
  return sql.exec<Row>(`SELECT ${COLUMNS} FROM goals ORDER BY created_at DESC, rowid DESC`).toArray().map(toGoal);
}

export const newestActiveGoal = (sql: SqlStorage): Goal | null => listGoals(sql).find((g) => g.status === "active") ?? null;

/** Without an id it creates a goal from x and y. With one it patches the given keys. */
export function setGoal(sql: SqlStorage, input: SetGoalInput, now: Date): Goal | BrainError {
  const at = now.toISOString();
  const { id, ...fields } = input;
  let goal: Goal;
  if (id === undefined) {
    if (!fields.x || !fields.y) return brainError("invalid_input", "A new goal needs both x, where they are now, and y, where they want to get to.");
    goal = { id: newId("gl"), x: fields.x, y: fields.y, motivation: fields.motivation ?? "", status: fields.status ?? "active", created_at: at, updated_at: at };
    sql.exec(`INSERT INTO goals (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?)`, goal.id, goal.x, goal.y, goal.motivation, goal.status, goal.created_at, goal.updated_at);
  } else {
    const current = getGoal(sql, id);
    if (!current) return brainError("goal_not_found", `No goal with id ${id}.`);
    goal = { ...current, ...definedKeys(fields), updated_at: at };
    sql.exec("UPDATE goals SET x = ?, y = ?, motivation = ?, status = ?, updated_at = ? WHERE id = ?", goal.x, goal.y, goal.motivation, goal.status, goal.updated_at, id);
  }
  writeLearnerPage(sql, now);
  return goal;
}
