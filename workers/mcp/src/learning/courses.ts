import {
  brainError,
  type BrainError,
  type Course,
  type CourseChange,
  type CourseColour,
  type CourseLine,
  type CourseStatus,
  type CreateCourseInput,
  type Milestone,
  type Step,
  type StepInput,
  type UpdateCourseInput,
} from "../contract";
import { newId } from "../ids";
import { editSection, readFile, rebuildLinks, writeFile } from "../memory/vault";
import { londonDate } from "../time";
import { getGoal, newestActiveGoal } from "./goals";
import { fromJson, toJson, type Row } from "./json";
import { courseTopics, insertTopic, patchTopic } from "./topics";

const COLUMNS = "id, goal_id, title, summary, colour, status, success, notes, next_action, milestones, steps, changes, created_at, updated_at";
const CHANGES = "Changes";

export const coursePagePath = (id: string): string => `courses/${id}.md`;

function toCourse(sql: SqlStorage, row: Row): Course {
  const id = String(row.id);
  return {
    id,
    goal_id: String(row.goal_id),
    title: String(row.title),
    summary: String(row.summary),
    colour: row.colour as CourseColour,
    status: row.status as CourseStatus,
    success: String(row.success),
    notes: String(row.notes),
    next_action: String(row.next_action),
    milestones: fromJson(row.milestones),
    steps: fromJson(row.steps),
    topics: courseTopics(sql, id),
    changes: fromJson(row.changes),
    page: coursePagePath(id),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export function getCourse(sql: SqlStorage, id: string): Course | null {
  const row = sql.exec<Row>(`SELECT ${COLUMNS} FROM courses WHERE id = ?`, id).toArray()[0];
  return row ? toCourse(sql, row) : null;
}

/** The active course updated most recently. */
export function activeCourse(sql: SqlStorage): Course | null {
  const row = sql.exec<Row>(`SELECT ${COLUMNS} FROM courses WHERE status = 'active' ORDER BY updated_at DESC, rowid DESC LIMIT 1`).toArray()[0];
  return row ? toCourse(sql, row) : null;
}

/** Newest first. */
export function listCourses(sql: SqlStorage): CourseLine[] {
  return sql
    .exec<Row>("SELECT id, goal_id, title, status, colour FROM courses ORDER BY created_at DESC, rowid DESC")
    .toArray()
    .map((row) => ({ id: String(row.id), goal_id: String(row.goal_id), title: String(row.title), status: row.status as CourseStatus, colour: row.colour as CourseColour }));
}

export const todayStep = (course: Course): Step | null => course.steps.find((step) => step.done_on === null) ?? null;

const newStep = (input: StepInput): Step => ({ id: newId("st"), title: input.title, kind: input.kind, minutes: input.minutes, topic: input.topic ?? "", detail: input.detail ?? "", done_on: null });

const newMilestone = (input: { title: string; done?: boolean }): Milestone => ({ title: input.title, done: input.done ?? false });

/** Saves a course's steps and stamps it as just worked on. */
export function saveSteps(sql: SqlStorage, courseId: string, steps: Step[], now: Date): void {
  sql.exec("UPDATE courses SET steps = ?, updated_at = ? WHERE id = ?", toJson(steps), now.toISOString(), courseId);
}

function appendChange(sql: SqlStorage, course: { id: string; title: string; summary: string }, change: CourseChange, now: Date): void {
  const path = coursePagePath(course.id);
  const body = readFile(sql, path)?.body ?? [`# ${course.title}`, course.summary].filter(Boolean).join("\n\n");
  writeFile(sql, path, editSection(body, CHANGES, (lines) => [...lines, `- ${change.date}: ${change.reason}`]), now.toISOString(), "mcp");
  rebuildLinks(sql);
}

export function createCourse(sql: SqlStorage, input: CreateCourseInput, now: Date): Course | BrainError {
  const goal = input.goal_id === undefined ? newestActiveGoal(sql) : getGoal(sql, input.goal_id);
  if (!goal) return brainError("goal_not_found", input.goal_id === undefined ? "Set a goal with brain.setGoal first." : `No goal with id ${input.goal_id}.`);
  const title = input.title.toLowerCase();
  const twin = sql
    .exec<{ id: string; title: string }>("SELECT id, title FROM courses WHERE goal_id = ? AND status != 'done'", goal.id)
    .toArray()
    .find((row) => row.title.toLowerCase() === title);
  if (twin) return brainError("course_exists", `There's already a course called "${twin.title}" for this goal: ${twin.id}. Change it with brain.updateCourse.`);

  const at = now.toISOString();
  const id = newId("co");
  const changes: CourseChange[] = [{ date: londonDate(now), reason: "Created" }];
  sql.exec(
    `INSERT INTO courses (${COLUMNS}) VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    goal.id,
    input.title,
    input.summary ?? "",
    input.colour ?? "clay",
    input.success,
    input.notes ?? "",
    input.next_action,
    toJson(input.milestones.map(newMilestone)),
    toJson(input.steps.map(newStep)),
    toJson(changes),
    at,
    at,
  );
  for (const topic of input.topics) insertTopic(sql, id, topic, now);
  if (!readFile(sql, coursePagePath(id))) appendChange(sql, { id, title: input.title, summary: input.summary ?? "" }, changes[0], now);
  return getCourse(sql, id)!;
}

const sameTitle = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Changes only the given fields. Done steps and done milestones stay, and every update records why. */
export function updateCourse(sql: SqlStorage, input: UpdateCourseInput, now: Date): Course | BrainError {
  const course = getCourse(sql, input.id);
  if (!course) return brainError("course_not_found", `No course with id ${input.id}.`);

  for (const patch of input.topics ?? []) {
    if (patch.id !== undefined && !course.topics.some((t) => t.id === patch.id)) return brainError("topic_not_found", `No topic ${patch.id} in ${course.title}.`);
    if (patch.id === undefined && !patch.name) return brainError("invalid_input", "A new topic needs a name.");
  }
  const milestones = input.milestones?.map(newMilestone);
  if (milestones) {
    const lost = course.milestones.find((done) => done.done && !milestones.some((m) => m.done && sameTitle(m.title, done.title)));
    if (lost) return brainError("completed_work", `"${lost.title}" is done. Keep it in milestones, marked done.`);
  }
  const steps = input.steps ? [...course.steps.filter((s) => s.done_on !== null), ...input.steps.map(newStep)] : course.steps;
  const change: CourseChange = { date: londonDate(now), reason: input.reason };
  const next = {
    title: input.title ?? course.title,
    summary: input.summary ?? course.summary,
    colour: input.colour ?? course.colour,
    status: input.status ?? course.status,
    success: input.success ?? course.success,
    notes: input.notes ?? course.notes,
    next_action: input.next_action ?? course.next_action,
  };
  sql.exec(
    `UPDATE courses SET title = ?, summary = ?, colour = ?, status = ?, success = ?, notes = ?, next_action = ?, milestones = ?, steps = ?, changes = ?, updated_at = ? WHERE id = ?`,
    next.title,
    next.summary,
    next.colour,
    next.status,
    next.success,
    next.notes,
    next.next_action,
    toJson(milestones ?? course.milestones),
    toJson(steps),
    toJson([...course.changes, change]),
    now.toISOString(),
    course.id,
  );
  for (const patch of input.topics ?? []) {
    const topic = patch.id === undefined ? undefined : course.topics.find((t) => t.id === patch.id);
    if (topic) patchTopic(sql, topic, patch, now);
    else insertTopic(sql, course.id, { ...patch, name: patch.name! }, now);
  }
  appendChange(sql, { id: course.id, ...next }, change, now);
  return getCourse(sql, course.id)!;
}
