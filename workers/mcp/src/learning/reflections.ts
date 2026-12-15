import { brainError, type BrainError, type Course, type ReflectInput, type Reflection } from "../contract";
import { newId } from "../ids";
import { londonDate } from "../time";
import { activeCourse, getCourse } from "./courses";
import { daysBetween, fromJson, rangeQuery, toJson, type Row } from "./json";
import type { HistoryRange } from "./sessions";

export const CHECK_INTERVAL_DAYS = 7;

const COLUMNS = "id, course_id, date, summary, learner_said, requests, limits, next_action, check_ids, created_at";

const toReflection = (row: Row): Reflection => ({
  id: String(row.id),
  course_id: row.course_id === null ? null : String(row.course_id),
  date: String(row.date),
  summary: String(row.summary),
  learner_said: String(row.learner_said),
  requests: fromJson(row.requests),
  limits: fromJson(row.limits),
  next_action: String(row.next_action),
  check_ids: fromJson(row.check_ids),
  created_at: String(row.created_at),
});

export function getReflection(sql: SqlStorage, id: string): Reflection | null {
  const row = sql.exec<Row>(`SELECT ${COLUMNS} FROM reflections WHERE id = ?`, id).toArray()[0];
  return row ? toReflection(row) : null;
}

export function listReflections(sql: SqlStorage, range: HistoryRange): Reflection[] {
  const [query, bindings] = rangeQuery("reflections", COLUMNS, range);
  return sql.exec<Row>(query, ...bindings).toArray().map(toReflection);
}

export function lastReflectionDate(sql: SqlStorage, courseId: string): string | null {
  return sql.exec<{ date: string | null }>("SELECT MAX(date) AS date FROM reflections WHERE course_id = ?", courseId).one().date;
}

/** One reflection per course a day: a second on the same day gives back the first, with created false. */
export function saveReflection(sql: SqlStorage, input: ReflectInput, now: Date): { reflection: Reflection; created: boolean } | BrainError {
  const course = input.course_id === undefined ? activeCourse(sql) : getCourse(sql, input.course_id);
  if (input.course_id !== undefined && !course) return brainError("course_not_found", `No course with id ${input.course_id}.`);
  const courseId = course?.id ?? null;
  const date = londonDate(now);
  const existing = sql.exec<Row>(`SELECT ${COLUMNS} FROM reflections WHERE course_id IS ? AND date = ? ORDER BY rowid LIMIT 1`, courseId, date).toArray()[0];
  if (existing) return { reflection: toReflection(existing), created: false };

  const reflection: Reflection = {
    id: newId("rf"),
    course_id: courseId,
    date,
    summary: input.summary,
    learner_said: input.learner_said ?? "",
    requests: input.requests ?? [],
    limits: input.limits ?? [],
    next_action: input.next_action ?? "",
    check_ids: input.check_ids ?? [],
    created_at: now.toISOString(),
  };
  sql.exec(
    `INSERT INTO reflections (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    reflection.id,
    reflection.course_id,
    reflection.date,
    reflection.summary,
    reflection.learner_said,
    toJson(reflection.requests),
    toJson(reflection.limits),
    reflection.next_action,
    toJson(reflection.check_ids),
    reflection.created_at,
  );
  return { reflection, created: true };
}

/** A week or more since the active course's last reflection, or since it started when it has none. */
export function checkDue(sql: SqlStorage, course: Course | null, today: string): boolean {
  if (!course || course.status !== "active") return false;
  const since = lastReflectionDate(sql, course.id) ?? londonDate(course.created_at);
  return daysBetween(since, today) >= CHECK_INTERVAL_DAYS;
}
