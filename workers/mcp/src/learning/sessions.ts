import { brainError, type BrainError, type LogSessionInput, type Session } from "../contract";
import { newId } from "../ids";
import { londonDate } from "../time";
import { activeCourse, getCourse, rescheduleCourse, saveSteps } from "./courses";
import { fromJson, rangeQuery, toJson, type Row } from "./json";
import { markDone, phaseLocked } from "./plan";

export interface HistoryRange {
  from: string;
  to: string;
  course_id?: string;
}

const COLUMNS = "id, course_id, step_id, date, kind, minutes, summary, learner_notes, topic_ids, created_at";

const toSession = (row: Row): Session => ({
  id: String(row.id),
  course_id: row.course_id === null ? null : String(row.course_id),
  step_id: row.step_id === null ? null : String(row.step_id),
  date: String(row.date),
  kind: row.kind as Session["kind"],
  minutes: Number(row.minutes),
  summary: String(row.summary),
  learner_notes: String(row.learner_notes),
  topic_ids: fromJson(row.topic_ids),
  created_at: String(row.created_at),
});

export function listSessions(sql: SqlStorage, range: HistoryRange): Session[] {
  const [query, bindings] = rangeQuery("sessions", COLUMNS, range);
  return sql.exec<Row>(query, ...bindings).toArray().map(toSession);
}

/** Logs a session, marks its step done and dates the steps after it again. Logging a step that's already done gives back the session that did it. A review closes through closePhase instead, and a step in a locked phase waits. */
export function logSession(sql: SqlStorage, input: LogSessionInput, now: Date): Session | BrainError {
  const today = londonDate(now);
  const date = input.date ?? today;
  if (date > today) return brainError("invalid_input", `${date} hasn't happened yet. Log a session on or before ${today}.`);
  const course = input.course_id === undefined ? activeCourse(sql) : getCourse(sql, input.course_id);
  if (input.course_id !== undefined && !course) return brainError("course_not_found", `No course with id ${input.course_id}.`);

  const step = input.step_id === undefined ? undefined : course?.steps.find((s) => s.id === input.step_id);
  if (input.step_id !== undefined && !step) return brainError("step_not_found", `No step ${input.step_id} in ${course ? course.title : "any course"}.`);
  if (step?.kind === "review" && !step.done_on) return brainError("invalid_input", `"${step.title}" is a phase review. Run it with the reflect skill and log its decision with brain.closePhase.`);
  if (course && step && !step.done_on && phaseLocked(course.phases, step.phase_id)) {
    const index = course.phases.findIndex((phase) => phase.id === step.phase_id);
    return brainError("phase_locked", `"${step.title}" is in "${course.phases[index].title}", which starts once the review of "${course.phases[index - 1].title}" is logged with brain.closePhase.`);
  }
  if (step?.done_on) {
    const done = sql.exec<Row>(`SELECT ${COLUMNS} FROM sessions WHERE step_id = ? ORDER BY created_at, rowid LIMIT 1`, step.id).toArray()[0];
    if (done) return toSession(done);
  }
  const topicIds = input.topic_ids ?? [];
  const unknown = topicIds.find((id) => !course?.topics.some((t) => t.id === id));
  if (unknown) return brainError("topic_not_found", `No topic ${unknown} in ${course ? course.title : "any course"}.`);

  const session: Session = {
    id: newId("se"),
    course_id: course?.id ?? null,
    step_id: step?.id ?? null,
    date,
    kind: input.kind,
    minutes: input.minutes,
    summary: input.summary,
    learner_notes: input.learner_notes ?? "",
    topic_ids: topicIds,
    created_at: now.toISOString(),
  };
  insertSession(sql, session);
  if (course && step && !step.done_on) {
    const steps = course.steps.map((s) => (s.id === step.id ? markDone(s, date) : s));
    saveSteps(sql, course.id, [...steps.filter((s) => s.done_on !== null), ...steps.filter((s) => s.done_on === null)], now);
    rescheduleCourse(sql, getCourse(sql, course.id)!, now);
  }
  return session;
}

export function insertSession(sql: SqlStorage, session: Session): void {
  sql.exec(
    `INSERT INTO sessions (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    session.id,
    session.course_id,
    session.step_id,
    session.date,
    session.kind,
    session.minutes,
    session.summary,
    session.learner_notes,
    toJson(session.topic_ids),
    session.created_at,
  );
}
