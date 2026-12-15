import { brainError, type BrainError, type Check, type CheckResult, type RecordCheckInput } from "../contract";
import { newId } from "../ids";
import { londonDate } from "../time";
import { activeCourse, getCourse } from "./courses";
import { fromJson, rangeQuery, toJson, type Row } from "./json";
import type { HistoryRange } from "./sessions";

const COLUMNS = "id, course_id, phase_id, date, kind, results, created_at";

const toCheck = (row: Row): Check => ({
  id: String(row.id),
  course_id: String(row.course_id),
  phase_id: row.phase_id === null ? null : String(row.phase_id),
  date: String(row.date),
  kind: row.kind as Check["kind"],
  results: fromJson(row.results),
  created_at: String(row.created_at),
});

export function getCheck(sql: SqlStorage, id: string): Check | null {
  const row = sql.exec<Row>(`SELECT ${COLUMNS} FROM checks WHERE id = ?`, id).toArray()[0];
  return row ? toCheck(row) : null;
}

export function listChecks(sql: SqlStorage, range: HistoryRange): Check[] {
  const [query, bindings] = rangeQuery("checks", COLUMNS, range);
  return sql.exec<Row>(query, ...bindings).toArray().map(toCheck);
}

/** Saves the results against the course's topics. Levels only change through setLevel. */
export function recordCheck(sql: SqlStorage, input: RecordCheckInput, now: Date): Check | BrainError {
  const course = input.course_id === undefined ? activeCourse(sql) : getCourse(sql, input.course_id);
  if (!course) return brainError("course_not_found", input.course_id === undefined ? "No course yet. Plan one first." : `No course with id ${input.course_id}.`);
  if (input.phase_id !== undefined && !course.phases.some((phase) => phase.id === input.phase_id)) return brainError("invalid_input", `No phase ${input.phase_id} in ${course.title}.`);
  const results: CheckResult[] = [];
  for (const result of input.results) {
    const topic = course.topics.find((t) => t.id === result.topic_id);
    if (!topic) return brainError("topic_not_found", `No topic ${result.topic_id} in ${course.title}.`);
    results.push({
      topic_id: topic.id,
      topic: topic.name,
      asked: result.asked,
      right: result.right,
      skipped: result.skipped ?? 0,
      hints: result.hints ?? 0,
      gaps: result.gaps ?? [],
      notes: result.notes ?? "",
    });
  }
  const check: Check = { id: newId("ck"), course_id: course.id, phase_id: input.phase_id ?? null, date: input.date ?? londonDate(now), kind: input.kind, results, created_at: now.toISOString() };
  sql.exec(`INSERT INTO checks (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?)`, check.id, check.course_id, check.phase_id, check.date, check.kind, toJson(check.results), check.created_at);
  return check;
}
