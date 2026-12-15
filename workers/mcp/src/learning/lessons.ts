import { brainError, isBrainError, type BrainError, type Lesson, type SaveNotesInput, type StartLessonInput, type UpdateLessonInput } from "../contract";
import { newId } from "../ids";
import { getCourse } from "./courses";

type LessonRow = { [K in Exclude<keyof Lesson, "references">]: Lesson[K] } & { resources: string };
function toLesson({ resources, ...page }: LessonRow): Lesson {
  return { ...page, references: JSON.parse(resources) };
}
const HEADER = "id, course_id, step_id, topic_id, title, revision, created_at, updated_at, finished_at";
const COLUMNS = `${HEADER}, content, learner_notes, summary, resources`;

export function getLesson(sql: SqlStorage, id: string): Lesson | BrainError {
  const row = sql.exec<LessonRow>(`SELECT ${COLUMNS} FROM lessons WHERE id = ?`, id).toArray()[0];
  return row ? toLesson(row) : brainError("lesson_not_found", "That lesson is missing. Reopen the course and choose a page.");
}

/** Send only the open page's text to the workspace, even for a long course. */
export function listLessons(sql: SqlStorage, courseId: string, lessonId?: string): Lesson[] {
  return sql.exec<LessonRow>(
    `SELECT ${HEADER}, CASE WHEN id = ? THEN content ELSE '' END AS content,
      CASE WHEN id = ? THEN learner_notes ELSE '' END AS learner_notes,
      CASE WHEN id = ? THEN summary ELSE '' END AS summary,
      CASE WHEN id = ? THEN resources ELSE '[]' END AS resources
    FROM lessons WHERE course_id = ? ORDER BY rowid DESC`,
    lessonId ?? null, lessonId ?? null, lessonId ?? null, lessonId ?? null, courseId,
  ).toArray().map(toLesson);
}

export function openLesson(sql: SqlStorage, courseId: string) {
  return sql.exec<{ id: string; step_id: string; revision: number }>(
    "SELECT id, step_id, revision FROM lessons WHERE course_id = ? AND finished_at IS NULL ORDER BY updated_at DESC, rowid DESC LIMIT 1",
    courseId,
  ).toArray()[0];
}

/** A step's first page has no predecessor. A deliberate repeat names its finished predecessor.
 * The unique key makes retries safe, even if the curriculum changes after the original call. */
export function startLesson(sql: SqlStorage, input: StartLessonInput, now: Date): Lesson | BrainError {
  const { course_id, step_id, previous_id = "" } = input;
  const existing = sql.exec<LessonRow>(
    `SELECT ${COLUMNS} FROM lessons WHERE course_id = ? AND step_id = ? AND previous_id = ?`, course_id, step_id, previous_id,
  ).toArray()[0];
  if (existing) return toLesson(existing);
  const course = getCourse(sql, course_id);
  if (!course) return brainError("course_not_found", "Choose a saved course first.");
  const step = course.steps.find((s) => s.id === step_id);
  if (!step) return brainError("step_not_found", "Choose a step in this course.");
  const topic = course.topics.find((t) => input.topic_id ? t.id === input.topic_id : t.name.trim().toLowerCase() === step.topic.trim().toLowerCase());
  if (input.topic_id && !topic) return brainError("topic_not_found", "Choose a topic in this course.");
  if (previous_id) {
    const previous = getLesson(sql, previous_id);
    if (isBrainError(previous)) return previous;
    if (previous.course_id !== course_id || previous.step_id !== step_id || !previous.finished_at) {
      return brainError("invalid_input", "A repeat needs the previous finished page for this step.");
    }
  }
  const id = newId("ls");
  sql.exec(
    `INSERT INTO lessons (id, course_id, step_id, previous_id, topic_id, title, content, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id, course_id, step_id, previous_id, topic?.id ?? null, input.title ?? step.title, input.content ?? step.detail, now.toISOString(), now.toISOString(),
  );
  return getLesson(sql, id);
}

function saved(sql: SqlStorage, id: string, rows: number): Lesson | BrainError {
  const lesson = getLesson(sql, id);
  if (rows || isBrainError(lesson)) return lesson;
  return brainError("lesson_stale", "This page changed. Refresh and compare your changes before saving again.");
}

export function updateLesson(sql: SqlStorage, input: UpdateLessonInput, now: Date): Lesson | BrainError {
  const lesson = getLesson(sql, input.id);
  if (isBrainError(lesson)) return lesson;
  if (lesson.finished_at && (input.content !== undefined || input.summary !== undefined)) return brainError("completed_work", "That page is finished. Start a new page for another attempt.");
  const at = now.toISOString();
  const result = sql.exec(
    `UPDATE lessons SET content = ?, summary = ?, finished_at = ?, resources = ?, revision = revision + 1, updated_at = ?
     WHERE id = ? AND revision = ?`,
    input.content ?? lesson.content, input.summary ?? lesson.summary, input.summary ? at : lesson.finished_at,
    JSON.stringify(input.references ?? lesson.references), at, input.id, input.revision,
  );
  return saved(sql, input.id, result.rowsWritten);
}

/** Learner text stays editable, even after Pearl has finished organising the lesson. */
export function saveNotes(sql: SqlStorage, input: SaveNotesInput, now: Date): Lesson | BrainError {
  const result = sql.exec(
    "UPDATE lessons SET learner_notes = ?, revision = revision + 1, updated_at = ? WHERE id = ? AND revision = ?",
    input.learner_notes, now.toISOString(), input.id, input.revision,
  );
  return saved(sql, input.id, result.rowsWritten);
}
