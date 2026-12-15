import {
  brainError,
  MAX_COURSE_STEPS,
  MAX_PHASES,
  MAX_STEPS_PER_PHASE,
  type BrainError,
  type Commitment,
  type Course,
  type CourseChange,
  type CourseColour,
  type CourseDraftInput,
  type CourseLine,
  type CourseStatus,
  type CreateCourseInput,
  type FitReport,
  type Milestone,
  type MilestoneInput,
  type Phase,
  type PhaseInput,
  type PhasePatch,
  type PreviewCourseInput,
  type PreviewResult,
  type Step,
  type StepInput,
  type Topic,
  type UpdateCourseInput,
} from "../contract";
import { newId } from "../ids";
import { editSection, readFile, rebuildLinks, writeFile } from "../memory/vault";
import { londonDate } from "../time";
import { getGoal, newestActiveGoal } from "./goals";
import { definedKeys, fromJson, toJson, type Row } from "./json";
import {
  canExpandPhase,
  checkFit,
  currentPhase,
  ensurePhaseReviews,
  inClosedPhase,
  intoOnePhase,
  isExpanded,
  normalizePhase,
  normalizePlan,
  normalizeStep,
  phaseLocked,
  reviewLogged,
  scheduleCourse,
  validateOutline,
  type Commitments,
  type PlanFields,
} from "./plan";
import { getProfile } from "./profile";
import { courseTopics, insertTopic, patchTopic } from "./topics";

const COLUMNS = "id, goal_id, title, summary, colour, status, success, notes, next_action, milestones, steps, changes, created_at, updated_at";
const PLAN_COLUMNS = "phases, start_date, target_end_date, horizon_weeks, schedule";
const READ_COLUMNS = `${COLUMNS}, ${PLAN_COLUMNS}`;
const CHANGES = "Changes";

const sameTitle = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const isDone = (step: Step) => step.done_on !== null;
const isWork = (step: { kind: Step["kind"] }) => step.kind !== "review";

export const coursePagePath = (id: string): string => `courses/${id}.md`;
export const sourcePagePath = (id: string): string => `courses/${id}-source.md`;

function toCourse(sql: SqlStorage, row: Row): Course {
  const id = String(row.id);
  const createdAt = String(row.created_at);
  const plan = normalizePlan({
    milestones: fromJson(row.milestones),
    phases: fromJson(row.phases),
    steps: fromJson(row.steps),
    start_date: row.start_date === null ? null : String(row.start_date),
    target_end_date: row.target_end_date === null ? null : String(row.target_end_date),
    horizon_weeks: row.horizon_weeks === null ? null : Number(row.horizon_weeks),
    schedule: fromJson(row.schedule),
    created_at: createdAt,
  });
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
    milestones: plan.milestones,
    phases: plan.phases,
    steps: plan.steps,
    topics: courseTopics(sql, id),
    changes: fromJson(row.changes),
    page: coursePagePath(id),
    start_date: plan.start_date,
    target_end_date: plan.target_end_date,
    horizon_weeks: plan.horizon_weeks,
    schedule: plan.schedule,
    created_at: createdAt,
    updated_at: String(row.updated_at),
  };
}

export function getCourse(sql: SqlStorage, id: string): Course | null {
  const row = sql.exec<Row>(`SELECT ${READ_COLUMNS} FROM courses WHERE id = ?`, id).toArray()[0];
  return row ? toCourse(sql, row) : null;
}

/** The active course updated most recently. */
export function activeCourse(sql: SqlStorage): Course | null {
  const row = sql.exec<Row>(`SELECT ${READ_COLUMNS} FROM courses WHERE status = 'active' ORDER BY updated_at DESC, rowid DESC LIMIT 1`).toArray()[0];
  return row ? toCourse(sql, row) : null;
}

/** Newest first. */
export function listCourses(sql: SqlStorage): CourseLine[] {
  return sql
    .exec<Row>("SELECT id, goal_id, title, status, colour FROM courses ORDER BY created_at DESC, rowid DESC")
    .toArray()
    .map((row) => ({ id: String(row.id), goal_id: String(row.goal_id), title: String(row.title), status: row.status as CourseStatus, colour: row.colour as CourseColour }));
}

/**
 * The step to work on next: the current phase's first upcoming step, else the first upcoming step outside a locked or
 * closed phase. Null while the current phase isn't written out yet, since its sessions come before its review.
 */
export function todayStep(course: Course): Step | null {
  const upcoming = course.steps.filter((step) => step.done_on === null);
  const phase = currentPhase(course);
  if (phase && !isExpanded(phase)) return null;
  const own = phase ? upcoming.find((step) => step.phase_id === phase.id) : undefined;
  return own ?? upcoming.find((step) => !phaseLocked(course.phases, step.phase_id) && !inClosedPhase(course, step)) ?? null;
}

/** A fresh step from its input, in the given phase. */
export const newStep = ({ id: _, quiz, ...input }: StepInput, phaseId?: string): Step =>
  normalizeStep({ ...input, phase_id: phaseId ?? input.phase_id, id: newId("st"), quiz: quiz && { question_count: quiz.question_count } });

/** A saved step with the fields an input gives laid over it, so details it leaves out are kept. */
function mergedStep(saved: Step, { id: _, quiz, ...input }: StepInput, phaseId: string): Step {
  const fields = definedKeys(input);
  return normalizeStep({ ...saved, ...fields, phase_id: phaseId, quiz: quiz ? { ...saved.quiz, question_count: quiz.question_count } : saved.quiz });
}

/** Keeps the id it was given, or the id of a saved milestone with the same title, else a new one. */
const newMilestone = (input: MilestoneInput, saved: readonly Milestone[] = []): Milestone => ({
  id: input.id ?? saved.find((m) => sameTitle(m.title, input.title))?.id ?? newId("ms"),
  title: input.title,
  done: input.done ?? false,
});

export function commitmentsOf(sql: SqlStorage): Commitments {
  const profile = getProfile(sql);
  return { study: profile?.study ?? null, practice: profile?.practice ?? null };
}

export const planOf = (course: Course): PlanFields => ({
  milestones: course.milestones,
  phases: course.phases,
  steps: course.steps,
  start_date: course.start_date,
  target_end_date: course.target_end_date,
  horizon_weeks: course.horizon_weeks,
  schedule: course.schedule,
});

/** The first phase whose review isn't logged becomes active once the phase before it is closed. */
function activateCurrent(phases: Phase[]): Phase[] {
  const index = phases.findIndex((phase) => !reviewLogged(phase));
  if (index < 0 || phases[index].status !== "planned") return phases;
  return phases.map((phase, i) => (i === index ? { ...phase, status: "active" } : phase));
}

function capProblem(plan: PlanFields): string | null {
  if (plan.phases.length > MAX_PHASES) return `A course holds at most ${MAX_PHASES} phases.`;
  if (plan.steps.length > MAX_COURSE_STEPS) return `A course holds at most ${MAX_COURSE_STEPS} steps, done ones included.`;
  for (const phase of plan.phases) {
    const work = plan.steps.filter((step) => step.phase_id === phase.id && !isDone(step) && isWork(step)).length;
    if (work > MAX_STEPS_PER_PHASE) return `"${phase.title}" would hold ${work} upcoming sessions. A phase holds at most ${MAX_STEPS_PER_PHASE}.`;
  }
  return null;
}

/**
 * Gives every open phase its review, checks outlines and caps, and dates every upcoming step from the learner's time.
 * Every course write goes through it, so done steps are never touched and upcoming dates are always current.
 */
export function finishPlan(plan: PlanFields, commitments: Commitments, today: string): PlanFields | BrainError {
  const reviewed = { ...plan, ...ensurePhaseReviews({ phases: activateCurrent(plan.phases), steps: plan.steps }) };
  const outline = validateOutline(reviewed.steps.filter((step) => !isDone(step)));
  if (outline) return brainError("invalid_input", outline);
  const cap = capProblem(reviewed);
  if (cap) return brainError("invalid_input", cap);
  return scheduleCourse(reviewed, commitments, today);
}

/** A course with a horizon has to fit the learner's time. Courses saved before horizons have none, so they never become unfit. */
const boundByTime = (plan: PlanFields): boolean => plan.horizon_weeks !== null;

/** Once the learner agrees to run over or to extend a phase, the horizon grows to wherever the rescheduled phases end. */
export const stretchHorizon = (plan: PlanFields): PlanFields =>
  plan.horizon_weeks === null ? plan : { ...plan, horizon_weeks: Math.max(plan.horizon_weeks, ...plan.phases.map((phase) => phase.week_end)) };

const minutes = (n: number) => `${n} minute${n === 1 ? "" : "s"}`;

function fitMessage(fit: FitReport): string {
  const short = (["study", "practice"] as const)
    .filter((track) => fit[track].needed > fit[track].available)
    .map((track) => `${track} needs ${minutes(fit[track].needed)} and they have ${minutes(fit[track].available)}`)
    .join(", ");
  const weeks =
    fit.extra_weeks_needed === null
      ? "They have no regular time for that yet: save it with brain.setProfile first."
      : `At their current time that's about ${fit.extra_weeks_needed} more week${fit.extra_weeks_needed === 1 ? "" : "s"}.`;
  const why =
    fit.shortfall_minutes > 0
      ? `it's ${minutes(fit.shortfall_minutes)} short (${short}). ${weeks}`
      : `the minutes add up, but the sessions don't fit into the weeks their phases have, so the schedule runs ${fit.extra_weeks_needed} week${fit.extra_weeks_needed === 1 ? "" : "s"} past the end.`;
  return `This plan doesn't fit their time: ${why} Ask whether to cut sessions, add time or run longer. Save it with allow_overrun: true only if they agree to run over.`;
}

const lastScheduledWeek = (fit: FitReport) => fit.per_week.findLast((week) => week.study_minutes + week.practice_minutes > 0)?.week ?? 0;

/** Further short in minutes, or with sessions ending later. */
const worseFit = (fit: FitReport, before: FitReport): boolean => fit.shortfall_minutes > before.shortfall_minutes || lastScheduledWeek(fit) > lastScheduledWeek(before);

/**
 * The plan_does_not_fit error for a time-bound plan that doesn't fit, unless the learner agreed to run over. Given the
 * plan before a change, only a change that leaves it further short or running later is refused, so an overrun they agreed
 * to stays agreed.
 */
export function fitProblem(plan: PlanFields, commitments: Commitments, today: string, allowOverrun: boolean | undefined, before?: PlanFields): BrainError | null {
  if (allowOverrun || !boundByTime(plan)) return null;
  const fit = checkFit(plan, commitments, today);
  if (fit.fits) return null;
  if (before && boundByTime(before)) {
    const was = checkFit(before, commitments, today);
    if (!was.fits && !worseFit(fit, was)) return null;
  }
  return brainError("plan_does_not_fit", fitMessage(fit));
}

/** Saves a course's milestones, phases, steps and timeline, stamping it as just worked on unless told otherwise. */
export function savePlan(sql: SqlStorage, courseId: string, plan: PlanFields, now: Date, touch = true): void {
  sql.exec(
    `UPDATE courses SET milestones = ?, phases = ?, steps = ?, start_date = ?, target_end_date = ?, horizon_weeks = ?, schedule = ?${touch ? ", updated_at = ?" : ""} WHERE id = ?`,
    toJson(plan.milestones),
    toJson(plan.phases),
    toJson(plan.steps),
    plan.start_date,
    plan.target_end_date,
    plan.horizon_weeks,
    plan.schedule === null ? null : toJson(plan.schedule),
    ...(touch ? [now.toISOString()] : []),
    courseId,
  );
}

/** Works out the course's upcoming dates again and saves them. */
export function rescheduleCourse(sql: SqlStorage, course: Course, now: Date, touch = true): Course | BrainError {
  const plan = finishPlan(planOf(course), commitmentsOf(sql), londonDate(now));
  if ("error" in plan) return plan;
  savePlan(sql, course.id, plan, now, touch);
  return getCourse(sql, course.id)!;
}

/** Called when the learner's study or practice time changes: every active course's upcoming steps get new dates. */
export function rescheduleActiveCourses(sql: SqlStorage, now: Date): void {
  for (const { id } of sql.exec<{ id: string }>("SELECT id FROM courses WHERE status = 'active'").toArray()) rescheduleCourse(sql, getCourse(sql, id)!, now, false);
}

/** Saves a course's steps and stamps it as just worked on. */
export function saveSteps(sql: SqlStorage, courseId: string, steps: Step[], now: Date): void {
  sql.exec("UPDATE courses SET steps = ?, updated_at = ? WHERE id = ?", toJson(steps), now.toISOString(), courseId);
}

/** Keeps the text of a plan the learner brought on a page beside the course, so later phases are written out from it. */
function saveSource(sql: SqlStorage, course: { id: string; title: string }, text: string, now: Date): void {
  const path = sourcePagePath(course.id);
  const section = `## Brought in on ${londonDate(now)}\n\n${text}`;
  const saved = readFile(sql, path)?.body;
  const body = saved ? `${saved.trimEnd()}\n\n${section}` : `# Source plan for ${course.title}\n\nThe plan as the learner brought it. Write out later phases from it.\n\n${section}`;
  writeFile(sql, path, body, now.toISOString(), "mcp");
  rebuildLinks(sql);
}

export function appendChange(sql: SqlStorage, course: { id: string; title: string; summary: string }, change: CourseChange, now: Date): void {
  const path = coursePagePath(course.id);
  const body = readFile(sql, path)?.body ?? [`# ${course.title}`, course.summary].filter(Boolean).join("\n\n");
  writeFile(sql, path, editSection(body, CHANGES, (lines) => [...lines, `- ${change.date}: ${change.reason}`]), now.toISOString(), "mcp");
  rebuildLinks(sql);
}

/** Records why a course changed, on the course row and its page. */
export function logChange(sql: SqlStorage, course: Pick<Course, "id" | "title" | "summary" | "changes">, reason: string, now: Date): void {
  const change: CourseChange = { date: londonDate(now), reason };
  sql.exec("UPDATE courses SET changes = ? WHERE id = ?", toJson([...course.changes, change]), course.id);
  appendChange(sql, course, change, now);
}

type TopicRef = Pick<Topic, "id" | "name">;

/** The course topics a phase covers: the names it lists, else its steps' topics. Its review quizzes them, so it needs at least one. */
function topicIds(names: readonly string[] | undefined, steps: readonly Step[], topics: readonly TopicRef[], phaseTitle: string): string[] | BrainError {
  const none = brainError("invalid_input", `"${phaseTitle}" covers none of the course's topics, so its review would have nothing to quiz. List the ones it covers in topics: ${topics.map((t) => t.name).join(", ")}.`);
  if (names === undefined) {
    const named = new Set(steps.map((step) => step.topic.trim().toLowerCase()).filter(Boolean));
    const ids = topics.filter((topic) => named.has(topic.name.trim().toLowerCase())).map((topic) => topic.id);
    return ids.length ? ids : none;
  }
  if (!names.length) return none;
  const ids: string[] = [];
  for (const name of names) {
    const topic = topics.find((t) => sameTitle(t.name, name));
    if (!topic) return brainError("invalid_input", `"${phaseTitle}" lists the topic "${name}", which isn't one of the course's topics: ${topics.map((t) => t.name).join(", ")}.`);
    if (!ids.includes(topic.id)) ids.push(topic.id);
  }
  return ids;
}

function milestoneId(title: string | undefined, milestones: readonly Milestone[], phaseTitle: string): string | null | BrainError {
  if (title === undefined) return null;
  const milestone = milestones.find((m) => sameTitle(m.title, title));
  return milestone?.id ?? brainError("invalid_input", `"${phaseTitle}" reaches the milestone "${title}", which isn't one of the course's milestones.`);
}

/** A course's phases and steps from createCourse's input, before reviews and dates. */
function phasesFromInput(inputs: readonly PhaseInput[], topics: readonly TopicRef[], milestones: readonly Milestone[]): Pick<PlanFields, "phases" | "steps"> | BrainError {
  const phases: Phase[] = [];
  const steps: Step[] = [];
  for (const input of inputs) {
    const id = newId("ph");
    const own = (input.steps ?? []).map((step) => newStep(step, id));
    const topic_ids = topicIds(input.topics, own, topics, input.title);
    if (!Array.isArray(topic_ids)) return topic_ids;
    const milestone_id = milestoneId(input.milestone, milestones, input.title);
    if (milestone_id !== null && typeof milestone_id !== "string") return milestone_id;
    const expanded = own.some(isWork);
    phases.push(
      normalizePhase({
        id,
        title: input.title,
        purpose: input.purpose,
        week_start: input.week_start,
        week_end: input.week_end,
        exit_criteria: input.exit_criteria,
        topic_ids,
        milestone_id,
        description: input.description ?? "",
        planned: expanded ? null : (input.planned ?? null),
        status: "planned",
      }),
    );
    steps.push(...own);
  }
  return { phases, steps };
}

interface Draft {
  course: Course;
  plan: PlanFields;
  fit: FitReport;
  commitments: Commitments;
}

type DraftInput = CourseDraftInput & { study?: Commitment; practice?: Commitment };

/** The saved profile's study and practice time, with any time the learner gave in this chat but hasn't saved laid over it. */
export function commitmentsWith(sql: SqlStorage, unsaved: { study?: Commitment; practice?: Commitment }): Commitments {
  const saved = commitmentsOf(sql);
  return { study: unsaved.study ?? saved.study, practice: unsaved.practice ?? saved.practice };
}

/**
 * Builds, reviews and dates a course from createCourse's input without saving anything. Its topics get ids of their own,
 * which createCourse swaps for the saved topics' ids. A preview needs no saved goal, since the learner hasn't agreed to one yet.
 */
export function draftCourse(sql: SqlStorage, input: DraftInput, now: Date, preview = false): Draft | BrainError {
  const goal = input.goal_id === undefined ? newestActiveGoal(sql) : getGoal(sql, input.goal_id);
  if (input.goal_id !== undefined && !goal) return brainError("goal_not_found", `No goal with id ${input.goal_id}.`);
  if (!goal && !preview) return brainError("goal_not_found", "Set a goal with brain.setGoal first.");
  const title = input.title.toLowerCase();
  const twin = goal
    ? sql
        .exec<{ id: string; title: string }>("SELECT id, title FROM courses WHERE goal_id = ? AND status != 'done'", goal.id)
        .toArray()
        .find((row) => row.title.toLowerCase() === title)
    : undefined;
  if (twin) return brainError("course_exists", `There's already a course called "${twin.title}" for this goal: ${twin.id}. Change it with brain.updateCourse.`);

  const at = now.toISOString();
  const today = londonDate(now);
  const id = newId("co");
  const topics: Topic[] = input.topics.map((topic, position) => ({
    id: newId("tp"),
    course_id: id,
    position,
    name: topic.name,
    prerequisites: topic.prerequisites ?? [],
    level: null,
    evidence: topic.evidence ?? [],
    gaps: topic.gaps ?? [],
    updated_at: at,
  }));
  const milestones = input.milestones.map((m) => newMilestone(m));
  const timeline = { start_date: input.start_date ?? today, target_end_date: null, schedule: input.schedule ?? null };
  let laidOut: PlanFields;
  if (input.phases) {
    const structure = phasesFromInput(input.phases, topics, milestones);
    if ("error" in structure) return structure;
    laidOut = { milestones, ...structure, ...timeline, horizon_weeks: input.horizon_weeks ?? Math.max(...input.phases.map((phase) => phase.week_end)) };
  } else {
    const flat = { milestones, phases: [], steps: (input.steps ?? []).map((step) => newStep(step, "")), ...timeline, horizon_weeks: input.horizon_weeks ?? null };
    laidOut = intoOnePhase(flat, { title: input.title, summary: input.summary, success: input.success }, topics.map((topic) => topic.id));
  }
  const commitments = commitmentsWith(sql, input);
  const plan = finishPlan(laidOut, commitments, today);
  if ("error" in plan) return plan;
  const course: Course = {
    id,
    goal_id: goal?.id ?? "",
    title: input.title,
    summary: input.summary ?? "",
    colour: input.colour ?? "clay",
    status: "active",
    success: input.success,
    notes: input.notes ?? "",
    next_action: input.next_action,
    ...plan,
    topics,
    changes: [{ date: today, reason: "Created" }],
    page: coursePagePath(id),
    created_at: at,
    updated_at: at,
  };
  return { course, plan, fit: checkFit(plan, commitments, today), commitments };
}

/** Swaps topic ids everywhere a plan holds them: phases and review quizzes. */
function remapTopics(plan: PlanFields, ids: ReadonlyMap<string, string>): PlanFields {
  const swap = (list: string[]) => list.map((id) => ids.get(id) ?? id);
  return {
    ...plan,
    phases: plan.phases.map((phase) => ({ ...phase, topic_ids: swap(phase.topic_ids) })),
    steps: plan.steps.map((step) => (step.quiz ? { ...step, quiz: { ...step.quiz, topic_ids: swap(step.quiz.topic_ids) } } : step)),
  };
}

/** Validates and schedules a course like createCourse, works out whether it fits, and saves nothing. */
export function previewCourse(sql: SqlStorage, input: PreviewCourseInput, now: Date): PreviewResult | BrainError {
  const draft = draftCourse(sql, input, now, true);
  if ("error" in draft) return draft;
  return { course: draft.course, fit: draft.fit };
}

export function createCourse(sql: SqlStorage, input: CreateCourseInput, now: Date): Course | BrainError {
  const draft = draftCourse(sql, input, now);
  if ("error" in draft) return draft;
  const { course } = draft;
  const unfit = fitProblem(draft.plan, draft.commitments, londonDate(now), input.allow_overrun);
  if (unfit) return unfit;
  const plan = input.allow_overrun ? stretchHorizon(draft.plan) : draft.plan;

  sql.exec(
    `INSERT INTO courses (${COLUMNS}) VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?, '[]', '[]', ?, ?, ?)`,
    course.id,
    course.goal_id,
    course.title,
    course.summary,
    course.colour,
    course.success,
    course.notes,
    course.next_action,
    toJson(course.changes),
    course.created_at,
    course.updated_at,
  );
  const ids = new Map(input.topics.map((topic, i) => [course.topics[i].id, insertTopic(sql, course.id, topic, now).id]));
  savePlan(sql, course.id, remapTopics(plan, ids), now);
  if (!readFile(sql, course.page)) appendChange(sql, course, course.changes[0], now);
  if (input.source_text) saveSource(sql, course, input.source_text, now);
  return getCourse(sql, course.id)!;
}

const PLAN_FIELDS = ["steps", "phases", "remove_step_ids", "start_date", "horizon_weeks", "schedule"] as const;

/** Applies phase patches: changes named phases, adds new ones, and keeps them in week order. */
function patchPhases(phases: Phase[], patches: readonly PhasePatch[], topics: readonly TopicRef[], milestones: readonly Milestone[], steps: readonly Step[]): { phases: Phase[]; ids: string[] } | BrainError {
  const next = [...phases];
  const ids: string[] = [];
  for (const patch of patches) {
    const index = patch.id === undefined ? -1 : next.findIndex((phase) => phase.id === patch.id);
    if (patch.id !== undefined && index < 0) return brainError("invalid_input", `No phase ${patch.id} in this course.`);
    const saved = index < 0 ? null : next[index];
    const title = patch.title ?? saved?.title ?? "";
    const own = steps.filter((step) => step.phase_id === saved?.id);
    let topic_ids = saved?.topic_ids ?? [];
    if (patch.topics !== undefined || !saved) {
      const resolved = topicIds(patch.topics, (patch.steps ?? []).map((step) => newStep(step)), topics, title);
      if (!Array.isArray(resolved)) return resolved;
      topic_ids = resolved;
    }
    let milestone_id = saved?.milestone_id ?? null;
    if (patch.milestone !== undefined) {
      const resolved = milestoneId(patch.milestone, milestones, title);
      if (resolved !== null && typeof resolved !== "string") return resolved;
      milestone_id = resolved;
    }
    if (saved && reviewLogged(saved) && (patch.steps !== undefined || patch.planned !== undefined)) return brainError("invalid_input", `"${saved.title}" is closed, so its sessions can't change.`);
    if (patch.planned !== undefined && saved && saved.planned === null && own.some(isWork)) return brainError("invalid_input", `"${saved.title}" is already written out, so it has no planned sessions. Change its steps instead.`);
    const moved = patch.week_start !== undefined || patch.week_end !== undefined;
    const phase = normalizePhase({
      ...(saved ?? { status: "planned" }),
      ...(moved ? { agreed_weeks: null } : {}),
      ...definedKeys({ title: patch.title, purpose: patch.purpose, week_start: patch.week_start, week_end: patch.week_end, exit_criteria: patch.exit_criteria, description: patch.description, planned: patch.planned }),
      id: saved?.id ?? newId("ph"),
      title,
      topic_ids,
      milestone_id,
    });
    if (phase.week_end < phase.week_start) return brainError("invalid_input", `"${phase.title}" ends in week ${phase.week_end}, before it starts in week ${phase.week_start}.`);
    if (index < 0) next.push(phase);
    else next[index] = phase;
    ids.push(phase.id);
  }
  next.sort((a, b) => a.week_start - b.week_start);
  for (let i = 1; i < next.length; i++) {
    if (next[i].week_start <= next[i - 1].week_end) return brainError("invalid_input", `"${next[i].title}" starts in week ${next[i].week_start}, before "${next[i - 1].title}" ends in week ${next[i - 1].week_end}. Phases can't overlap.`);
  }
  return { phases: next, ids };
}

/**
 * Replaces the upcoming steps of every phase that gets steps, keeping a step whose id is sent. Each phase keeps its
 * review: leaving it out, sending it as another kind or removing it is review_required.
 */
function replaceSteps(phases: Phase[], upcoming: Step[], replacements: ReadonlyMap<string, StepInput[]>, savedSteps: readonly Step[]): Step[] | BrainError {
  let next = [...upcoming];
  for (const [phaseId, inputs] of replacements) {
    const index = phases.findIndex((phase) => phase.id === phaseId);
    if (index < 0) return brainError("invalid_input", `No phase ${phaseId} in this course.`);
    const phase = phases[index];
    if (reviewLogged(phase)) return brainError("invalid_input", `"${phase.title}" is closed, so its sessions can't change.`);
    if (inputs.some(isWork) && !canExpandPhase(phases, index))
      return brainError("phase_locked", `"${phase.title}" is written out once "${phases[index - 1].title}" has started. Give it planned sessions for now, and write it out later with brain.expandPhase.`);
    const built: Step[] = [];
    for (const input of inputs) {
      if (input.id === undefined) {
        built.push(newStep(input, phaseId));
        continue;
      }
      const saved = savedSteps.find((step) => step.id === input.id);
      if (!saved) return brainError("step_not_found", `No step ${input.id} in this course.`);
      if (isDone(saved)) return brainError("completed_work", `"${saved.title}" is done, so it can't change.`);
      if (saved.kind === "review" && input.kind !== "review") return brainError("review_required", `"${saved.title}" is a phase review and stays one: every phase ends in a review.`);
      const owner = phases.find((p) => p.id === saved.phase_id);
      if (saved.kind === "review" && owner && owner.id !== phaseId && !reviewLogged(owner)) return brainError("review_required", `"${saved.title}" is the review of "${owner.title}" and stays in that phase.`);
      built.push(mergedStep(saved, input, phaseId));
    }
    const review = upcoming.find((step) => step.id === phase.review_step_id);
    if (review && !built.some((step) => step.id === review.id))
      return brainError("review_required", `Keep "${review.title}" (${review.id}) in the steps of "${phase.title}": every phase ends in a review. Send it with its id.`);
    const ids = new Set(built.map((step) => step.id));
    next = [...next.filter((step) => step.phase_id !== phaseId && !ids.has(step.id)), ...built];
  }
  return next;
}

/** Changes only the given fields. Done steps and done milestones stay, and every update records why. */
export function updateCourse(sql: SqlStorage, input: UpdateCourseInput, now: Date): Course | BrainError {
  const course = getCourse(sql, input.id);
  if (!course) return brainError("course_not_found", `No course with id ${input.id}.`);
  const today = londonDate(now);

  for (const patch of input.topics ?? []) {
    if (patch.id !== undefined && !course.topics.some((t) => t.id === patch.id)) return brainError("topic_not_found", `No topic ${patch.id} in ${course.title}.`);
    if (patch.id === undefined && !patch.name) return brainError("invalid_input", "A new topic needs a name.");
  }
  const milestones = input.milestones?.map((m) => newMilestone(m, course.milestones));
  if (milestones) {
    const lost = course.milestones.find((done) => done.done && !milestones.some((m) => m.done && sameTitle(m.title, done.title)));
    if (lost) return brainError("completed_work", `"${lost.title}" is done. Keep it in milestones, marked done.`);
  }

  const newTopics = (input.topics ?? []).filter((patch) => patch.id === undefined).map((patch) => ({ id: newId("tp"), name: patch.name! }));
  const topics: TopicRef[] = [
    ...course.topics.map((topic) => ({ id: topic.id, name: (input.topics ?? []).find((patch) => patch.id === topic.id)?.name ?? topic.name })),
    ...newTopics,
  ];
  const touchesPlan = PLAN_FIELDS.some((field) => input[field] !== undefined);
  let plan = course.phases.length ? planOf(course) : intoOnePhase(planOf(course), course, course.topics.map((topic) => topic.id));
  if (milestones) plan = { ...plan, milestones };
  if (touchesPlan) {
    const edited = editPlan(plan, input, topics);
    if ("error" in edited) return edited;
    plan = edited;
  }
  const commitments = commitmentsOf(sql);
  let finished = finishPlan(plan, commitments, today);
  if ("error" in finished) return finished;
  if (touchesPlan) {
    const before = finishPlan(planOf(course), commitments, today);
    const unfit = fitProblem(finished, commitments, today, input.allow_overrun, "error" in before ? undefined : before);
    if (unfit) return unfit;
  }
  if (input.allow_overrun) finished = stretchHorizon(finished);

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
    `UPDATE courses SET title = ?, summary = ?, colour = ?, status = ?, success = ?, notes = ?, next_action = ? WHERE id = ?`,
    next.title,
    next.summary,
    next.colour,
    next.status,
    next.success,
    next.notes,
    next.next_action,
    course.id,
  );
  const ids = new Map<string, string>();
  for (const patch of input.topics ?? []) {
    const topic = patch.id === undefined ? undefined : course.topics.find((t) => t.id === patch.id);
    if (topic) patchTopic(sql, topic, patch, now);
    else ids.set(newTopics[ids.size].id, insertTopic(sql, course.id, { ...patch, name: patch.name! }, now).id);
  }
  savePlan(sql, course.id, remapTopics(finished, ids), now);
  logChange(sql, { ...course, ...next }, input.reason, now);
  if (input.source_text) saveSource(sql, { id: course.id, title: next.title }, input.source_text, now);
  return getCourse(sql, course.id)!;
}

/** The phases and steps an update asks for, before reviews and dates. */
function editPlan(plan: PlanFields, input: UpdateCourseInput, topics: readonly TopicRef[]): PlanFields | BrainError {
  const done = plan.steps.filter(isDone);
  let upcoming = plan.steps.filter((step) => !isDone(step));
  let phases = plan.phases;
  const patchIds: string[] = [];
  if (input.phases) {
    const patched = patchPhases(phases, input.phases, topics, plan.milestones, plan.steps);
    if ("error" in patched) return patched;
    phases = patched.phases;
    patchIds.push(...patched.ids);
  }
  const horizon = input.horizon_weeks ?? plan.horizon_weeks;
  const placed = (input.phases ?? []).flatMap((patch, i) => (patch.id === undefined || patch.week_start !== undefined || patch.week_end !== undefined ? [phases.find((phase) => phase.id === patchIds[i])!] : []));
  const beyond = placed.find((phase) => horizon !== null && phase.week_end > horizon);
  if (beyond) return brainError("invalid_input", `"${beyond.title}" runs to week ${beyond.week_end} but the horizon is ${horizon} weeks.`);

  for (const id of input.remove_step_ids ?? []) {
    const step = plan.steps.find((s) => s.id === id);
    if (!step) return brainError("step_not_found", `No step ${id} in this course.`);
    if (isDone(step)) return brainError("completed_work", `"${step.title}" is done, so it stays.`);
    const owner = phases.find((phase) => phase.id === step.phase_id);
    if (step.kind === "review" && owner && !reviewLogged(owner)) return brainError("review_required", `"${step.title}" is the review of "${owner.title}". Every phase ends in a review, so it can't be removed.`);
  }
  upcoming = upcoming.filter((step) => !input.remove_step_ids?.includes(step.id));

  const current = currentPhase({ phases }) ?? phases[phases.length - 1];
  const replacements = new Map<string, StepInput[]>();
  const add = (phaseId: string, step: StepInput) => replacements.set(phaseId, [...(replacements.get(phaseId) ?? []), step]);
  for (const step of input.steps ?? []) add(step.phase_id ?? plan.steps.find((s) => s.id === step.id)?.phase_id ?? current.id, step);
  (input.phases ?? []).forEach((patch, i) => {
    for (const step of patch.steps ?? []) add(patchIds[i], step);
  });
  const replaced = replaceSteps(phases, upcoming, replacements, plan.steps);
  if ("error" in replaced) return replaced;
  const known = new Set(phases.map((phase) => phase.id));
  upcoming = replaced.map((step) => (known.has(step.phase_id) ? step : { ...step, phase_id: current.id }));

  phases = phases.map((phase) => {
    const written = upcoming.some((step) => step.phase_id === phase.id && isWork(step)) || done.some((step) => step.phase_id === phase.id && isWork(step));
    return written ? { ...phase, planned: null } : phase;
  });
  const empty = phases.find((phase) => !reviewLogged(phase) && phase.planned === null && !upcoming.some((step) => step.phase_id === phase.id && isWork(step)) && !done.some((step) => step.phase_id === phase.id));
  if (empty) return brainError("invalid_input", `"${empty.title}" has no sessions. Give it steps, or planned sessions if it's written out later.`);
  return { ...plan, phases, steps: [...done, ...upcoming], ...timeline(plan, input) };
}

const timeline = (plan: PlanFields, input: UpdateCourseInput): Pick<PlanFields, "start_date" | "horizon_weeks" | "schedule"> => ({
  start_date: input.start_date ?? plan.start_date,
  horizon_weeks: input.horizon_weeks ?? plan.horizon_weeks,
  schedule: input.schedule ?? plan.schedule,
});
