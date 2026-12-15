import { findStyle, STYLES } from "@day32/instructions";
import { z } from "zod";
import { ID_PATTERN } from "./ids";
import { isDate } from "./time";

export const MAX_PAGE_CHARS = 20_000;
export const MAX_PATH_CHARS = 120;
/** Up to four folders, names of letters, digits, - and _, ending .md. No dots in a name, so no "..". */
export const PAGE_PATH = /^(?:[A-Za-z0-9][A-Za-z0-9_-]*\/){0,4}[A-Za-z0-9][A-Za-z0-9_-]*\.md$/;

export const COURSE_COLOURS = ["clay", "moss", "indigo", "ochre", "plum"] as const;
export type CourseColour = (typeof COURSE_COLOURS)[number];
export const MAX_LEVEL = 5;
export const MIN_LEVEL_CHECKS = 2;
export const MAX_HISTORY_DAYS = 366;

const text = (max: number) => z.string().trim().max(max);
const count = (min: number, max: number) => z.number().int().min(min).max(max);

export const pagePath = z
  .string()
  .trim()
  .max(MAX_PATH_CHARS)
  .regex(PAGE_PATH, "Use a path of letters, digits, - and _, at most four folders deep, ending .md, like notes/example.md.");

export const entityId = z.string().trim().regex(ID_PATTERN, "Use an id exactly as Pearl gave it, like co_abc123def4.");
export const isoDate = z.string().trim().refine(isDate, "Use a date like 2026-12-15.");
export const courseColour = z.enum(COURSE_COLOURS);
export const styleId = z
  .string()
  .trim()
  .max(60)
  .refine((id) => findStyle(id) !== undefined, `Use a style Pearl knows: ${STYLES.map((style) => style.id).join(", ")}.`);
export const commitment = z.object({
  minutes: count(0, 600).describe("Minutes per sitting."),
  per_week: count(0, 14).describe("Sittings per week."),
});
export const textList = (max: number, each: number) => z.array(text(each).min(1)).max(max);

export const MAX_PHASES = 16;
export const MAX_STEPS_PER_PHASE = 40;
export const MAX_COURSE_STEPS = 300;
export const MAX_HORIZON_WEEKS = 104;
export const MAX_SOURCE_CHARS = 20_000;
export const DEFAULT_REVIEW_MINUTES = 30;
export const MIN_REVIEW_MINUTES = 15;
export const MAX_REVIEW_MINUTES = 90;
export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
export type Weekday = (typeof WEEKDAYS)[number];
export const STEP_KINDS = ["study", "practice", "review"] as const;
export type StepKind = (typeof STEP_KINDS)[number];
export const OUTLINE_KINDS = ["concept", "example", "exercise", "check", "reading"] as const;
export type OutlineKind = (typeof OUTLINE_KINDS)[number];
export const RESOURCE_KINDS = ["paper", "docs", "book", "article", "video", "course", "tool", "other"] as const;
export type ResourceKind = (typeof RESOURCE_KINDS)[number];
export const PHASE_STATUSES = ["planned", "active", "in_review", "passed", "extended", "moved_on"] as const;
export type PhaseStatus = (typeof PHASE_STATUSES)[number];
export const REVIEW_OUTCOMES = ["passed", "extended", "moved_on"] as const;
export type ReviewOutcome = (typeof REVIEW_OUTCOMES)[number];
export const IMPORT_MODES = ["new_course", "merge"] as const;
export type ImportMode = (typeof IMPORT_MODES)[number];
export interface PassRule {
  min_percent: number;
  every_topic: boolean;
}
export const PASS_RULE: PassRule = { min_percent: 70, every_topic: true };

/** Null when the outline is empty or its parts add up to the step's minutes, else what's wrong. */
export function outlineProblem(minutes: number, outline: readonly { minutes: number }[] | undefined): string | null {
  if (!outline?.length) return null;
  const total = outline.reduce((sum, part) => sum + part.minutes, 0);
  return total === minutes ? null : `The outline adds up to ${total} minutes but the step takes ${minutes}. Make the parts add up to the step's minutes.`;
}

export const milestoneInput = z.object({
  id: entityId.optional().describe("An existing milestone's id to keep it. Leave it out for a new milestone."),
  title: text(200).min(2),
  done: z.boolean().default(false),
});
export const outlinePartInput = z.object({ label: text(200).min(2), minutes: count(1, 240), kind: z.enum(OUTLINE_KINDS) });
export const resourceInput = z.object({ title: text(200).min(2), author: text(200).optional(), url: text(500).optional(), kind: z.enum(RESOURCE_KINDS) });
export const stepInput = z
  .object({
    id: entityId.optional().describe("An existing step's id to keep it. Leave it out for a new step."),
    phase_id: entityId.optional().describe("The phase it belongs to, when the step is listed outside its phase."),
    title: text(200).min(3),
    kind: z.enum(STEP_KINDS),
    minutes: count(1, 240),
    topic: text(100).optional().describe("The topic's name, if the step is about one."),
    detail: text(1000).optional(),
    objectives: textList(8, 300).optional(),
    outline: z.array(outlinePartInput).max(12).optional().describe("Timed parts whose minutes add up to the step's minutes."),
    resources: z.array(resourceInput).max(10).optional(),
    output: text(500).optional().describe("What they'll make or show by the end."),
    check_question: text(500).optional(),
    checklist: textList(12, 300).optional(),
    quiz: z.object({ question_count: count(1, 50) }).optional().describe("Review steps only."),
  })
  .superRefine((step, ctx) => {
    const problem = outlineProblem(step.minutes, step.outline);
    if (problem) ctx.addIssue({ code: "custom", message: problem, path: ["outline"] });
    if (step.kind === "review" && (step.minutes < MIN_REVIEW_MINUTES || step.minutes > MAX_REVIEW_MINUTES))
      ctx.addIssue({ code: "custom", message: `A review takes ${MIN_REVIEW_MINUTES} to ${MAX_REVIEW_MINUTES} minutes.`, path: ["minutes"] });
    if (step.kind !== "review" && step.quiz) ctx.addIssue({ code: "custom", message: "Only a review step has a quiz.", path: ["quiz"] });
  });
export const plannedInput = z
  .object({ study_sessions: count(0, MAX_STEPS_PER_PHASE), practice_sessions: count(0, MAX_STEPS_PER_PHASE), minutes: count(0, MAX_STEPS_PER_PHASE * 240) })
  .refine((planned) => planned.study_sessions + planned.practice_sessions <= MAX_STEPS_PER_PHASE, `A phase plans at most ${MAX_STEPS_PER_PHASE} sessions.`);
export const scheduleInput = z
  .object({ study_days: z.array(z.enum(WEEKDAYS)).max(7), practice_days: z.array(z.enum(WEEKDAYS)).max(7) })
  .refine((schedule) => new Set(schedule.study_days).size === schedule.study_days.length && new Set(schedule.practice_days).size === schedule.practice_days.length, "List each day once.");
const phaseFields = {
  title: text(120).min(3),
  purpose: text(500).min(3),
  week_start: count(1, MAX_HORIZON_WEEKS),
  week_end: count(1, MAX_HORIZON_WEEKS),
  exit_criteria: textList(8, 300).min(1),
  topics: textList(12, 100).describe("The names of the course topics this phase covers."),
  milestone: text(200).describe("The title of the milestone this phase reaches."),
  description: text(1000),
  planned: plannedInput.describe("For a phase not written out yet: its planned sessions and minutes."),
  steps: z.array(stepInput).max(MAX_STEPS_PER_PHASE),
};
const weeksInOrder = (phase: { week_start?: number; week_end?: number }) => phase.week_start === undefined || phase.week_end === undefined || phase.week_end >= phase.week_start;
const WEEKS_IN_ORDER = { message: "week_end can't be before week_start.", path: ["week_end"] };
export const phaseInput = z
  .object({
    title: phaseFields.title,
    purpose: phaseFields.purpose,
    week_start: phaseFields.week_start,
    week_end: phaseFields.week_end,
    exit_criteria: phaseFields.exit_criteria,
    topics: phaseFields.topics.optional(),
    milestone: phaseFields.milestone.optional(),
    description: phaseFields.description.optional(),
    planned: phaseFields.planned.optional(),
    steps: phaseFields.steps.optional(),
  })
  .refine(weeksInOrder, WEEKS_IN_ORDER);
export const phasePatch = z
  .object({
    id: entityId.optional().describe("An existing phase's id to change it. Leave it out to add a new phase."),
    title: phaseFields.title.optional(),
    purpose: phaseFields.purpose.optional(),
    week_start: phaseFields.week_start.optional(),
    week_end: phaseFields.week_end.optional(),
    exit_criteria: phaseFields.exit_criteria.optional(),
    topics: phaseFields.topics.optional(),
    milestone: phaseFields.milestone.optional(),
    description: phaseFields.description.optional(),
    planned: phaseFields.planned.optional(),
    steps: phaseFields.steps.optional(),
  })
  .refine(
    (phase) => phase.id !== undefined || [phase.title, phase.purpose, phase.week_start, phase.week_end, phase.exit_criteria].every((field) => field !== undefined),
    "A new phase needs a title, purpose, week_start, week_end and exit_criteria.",
  )
  .refine(weeksInOrder, WEEKS_IN_ORDER);
export const topicInput = z.object({
  name: text(100).min(2),
  prerequisites: textList(8, 100).optional(),
  evidence: textList(8, 300).optional(),
  gaps: textList(8, 300).optional(),
});
export const topicPatch = topicInput
  .partial()
  .extend({ id: entityId.optional().describe("An existing topic's id to change it. Leave it out to add a new topic.") })
  .refine((topic) => topic.id !== undefined || topic.name !== undefined, { message: "A new topic needs a name.", path: ["name"] });
export const checkResultInput = z
  .object({
    topic_id: entityId,
    asked: count(1, 50),
    right: count(0, 50),
    skipped: count(0, 50).default(0),
    hints: count(0, 50).default(0),
    gaps: textList(8, 300).optional(),
    notes: text(1000).optional(),
  })
  .refine((result) => result.right <= result.asked, { message: "right can't be more than asked.", path: ["right"] });

const changeIds = z
  .array(z.string().regex(/^c\d{1,3}$/, "Use a change id from the dream, like c1."))
  .min(1)
  .max(50);
const steps = z.array(stepInput);
const milestones = z.array(milestoneInput).max(12);

type PlanLike = { steps?: { kind: StepKind; phase_id?: string }[]; phases?: { week_start?: number; week_end?: number; steps?: unknown[] }[]; horizon_weeks?: number };

/** The course and per-phase step caps. Steps listed outside a phase count towards the phase they name. */
function stepCapIssues(plan: PlanLike, ctx: z.RefinementCtx): void {
  const phases = plan.phases ?? [];
  const total = (plan.steps?.length ?? 0) + phases.reduce((sum, phase) => sum + (phase.steps?.length ?? 0), 0);
  if (total > MAX_COURSE_STEPS) ctx.addIssue({ code: "custom", message: `A course holds at most ${MAX_COURSE_STEPS} steps.`, path: ["steps"] });
  const perPhase = new Map<string, number>();
  for (const step of plan.steps ?? []) perPhase.set(step.phase_id ?? "", (perPhase.get(step.phase_id ?? "") ?? 0) + 1);
  if ([...perPhase.values()].some((n) => n > MAX_STEPS_PER_PHASE)) ctx.addIssue({ code: "custom", message: `A phase holds at most ${MAX_STEPS_PER_PHASE} steps.`, path: ["steps"] });
}

/** Step caps, phases in order without overlapping weeks, and phases inside the horizon. */
function planIssues(plan: PlanLike, ctx: z.RefinementCtx): void {
  stepCapIssues(plan, ctx);
  const phases = plan.phases ?? [];
  phases.forEach((phase, i) => {
    const before = phases[i - 1];
    if (before?.week_end !== undefined && phase.week_start !== undefined && phase.week_start <= before.week_end)
      ctx.addIssue({ code: "custom", message: `Phase ${i + 1} starts in week ${phase.week_start}, before phase ${i} ends. List phases in order without overlapping weeks.`, path: ["phases", i, "week_start"] });
  });
  const lastWeek = Math.max(0, ...phases.map((phase) => phase.week_end ?? 0));
  if (plan.horizon_weeks !== undefined && lastWeek > plan.horizon_weeks)
    ctx.addIssue({ code: "custom", message: `The phases run to week ${lastWeek} but the horizon is ${plan.horizon_weeks} weeks.`, path: ["horizon_weeks"] });
}

const isWork = (step: { kind: StepKind }) => step.kind !== "review";

/** A new course writes out only its first two phases: later ones hold a plan, and at most their review step. */
function rollingWaveIssues(plan: { steps?: unknown[]; phases?: { steps?: { kind: StepKind }[]; planned?: unknown }[] }, ctx: z.RefinementCtx): void {
  if (plan.phases === undefined) {
    if (!plan.steps?.length) ctx.addIssue({ code: "custom", message: "Give the course its phases, or at least one step.", path: ["steps"] });
    return;
  }
  if (plan.steps !== undefined) ctx.addIssue({ code: "custom", message: "Put each step inside its phase, not in steps.", path: ["steps"] });
  plan.phases.forEach((phase, i) => {
    const work = (phase.steps ?? []).filter(isWork).length;
    if (i < 2 && work === 0) ctx.addIssue({ code: "custom", message: `Write out phase ${i + 1}'s sessions: a new course writes out its first two phases.`, path: ["phases", i, "steps"] });
    if (i >= 2 && work > 0) ctx.addIssue({ code: "custom", message: `Phase ${i + 1} is written out later with brain.expandPhase. Give it planned sessions instead of steps.`, path: ["phases", i, "steps"] });
    if (i >= 2 && phase.planned === undefined) ctx.addIssue({ code: "custom", message: `Give phase ${i + 1} its planned sessions and minutes.`, path: ["phases", i, "planned"] });
  });
}
const goalStatus = z.enum(["active", "done", "dropped"]);
const sourceText = z.string().trim().min(20).max(MAX_SOURCE_CHARS);
const courseStatus = z.enum(["active", "paused", "done"]);
const checkIds = (min: number) =>
  z
    .array(entityId)
    .min(min)
    .max(10)
    .refine((ids) => new Set(ids).size === ids.length, "List each check once.");

const hasAnyKey = (value: object, except: string[] = []) => Object.entries(value).some(([key, field]) => field !== undefined && !except.includes(key));

export const openInput = z.object({});
export const getCourseInput = z.object({ course_id: entityId.optional() });
export const getHistoryInput = z.object({ from: isoDate.optional(), to: isoDate.optional(), course_id: entityId.optional() });
export const getStyleInput = z.object({ id: z.string().trim().max(60).optional() });
export const recallInput = z.object({ query: text(200).min(2) });
export const readWikiInput = z.object({ path: pagePath });
export const readPageInput = readWikiInput;
export const showCourseInput = z.object({ course_id: entityId.optional(), lesson_id: entityId.optional() });
export const getLessonInput = z.strictObject({ id: entityId });
export const startLessonInput = z.strictObject({
  course_id: entityId,
  step_id: entityId,
  topic_id: entityId.optional(),
  previous_id: entityId.optional(),
  title: text(180).min(1).optional(),
  content: text(12000).optional(),
});
const lessonRevision = { id: entityId, revision: z.number().int().positive() };
const referenceInput = z.strictObject({
  kind: z.enum(["source", "reading", "video"]),
  title: text(150).min(1),
  url: text(1500).refine((value) => {
    const url = URL.parse(value);
    return url?.protocol === "https:" && !url.username && !url.password;
  }, "Use a public HTTPS link without credentials."),
  reason: text(240).min(1),
});
export type LessonReference = z.infer<typeof referenceInput>;
export const updateLessonInput = z.strictObject({
  ...lessonRevision,
  references: z.array(referenceInput).max(8).optional(),
  content: text(12000).min(1).optional(),
  summary: text(2000).min(1).optional(),
}).refine((input) => input.content !== undefined || input.summary !== undefined || input.references !== undefined, "Give lesson text, references or a closing summary.");
export const saveNotesInput = z.strictObject({ ...lessonRevision, learner_notes: z.string().max(12000) });
export const executeInput = z.object({ code: z.string().trim().min(1).max(20_000) });
export const screenRefreshInput = showCourseInput;
export const screenDreamInput = z.object({ dream_id: entityId, change_ids: changeIds.optional(), course_id: entityId.optional() });

const profileFields = {
  level: text(300),
  interests: textList(12, 100),
  study: commitment.nullable(),
  practice: commitment.nullable(),
  styles: textList(8, 60),
  active_style: styleId,
  preferences: textList(20, 300),
};
const goalFields = { x: text(500).min(3), y: text(500).min(3), motivation: text(500) };
const courseFields = {
  title: text(120).min(3),
  summary: text(1000),
  success: text(500).min(3),
  notes: text(2000),
  next_action: text(300).min(3),
};

export const setProfileInput = z
  .object({
    level: profileFields.level.optional(),
    interests: profileFields.interests.optional(),
    study: profileFields.study.optional(),
    practice: profileFields.practice.optional(),
    styles: profileFields.styles.optional(),
    active_style: profileFields.active_style.optional(),
    preferences: profileFields.preferences.optional(),
  })
  .refine((input) => hasAnyKey(input), "Give at least one profile field to change.");
export const setGoalInput = z
  .object({
    id: entityId.optional(),
    x: goalFields.x.optional(),
    y: goalFields.y.optional(),
    motivation: goalFields.motivation.optional(),
    status: goalStatus.optional(),
  })
  .refine((input) => input.id !== undefined || (input.x !== undefined && input.y !== undefined), "A new goal needs both x and y.")
  .refine((input) => input.id === undefined || hasAnyKey(input, ["id"]), "Give at least one field to change besides id.");
const courseShape = z.object({
  goal_id: entityId.optional(),
  title: courseFields.title,
  summary: courseFields.summary,
  colour: courseColour.default("clay"),
  success: courseFields.success,
  notes: courseFields.notes.optional(),
  next_action: courseFields.next_action,
  milestones: milestones.min(1),
  steps: steps.max(MAX_STEPS_PER_PHASE).optional(),
  topics: z.array(topicInput).min(1).max(12),
  phases: z.array(phaseInput).min(1).max(MAX_PHASES).optional(),
  start_date: isoDate.optional(),
  horizon_weeks: count(1, MAX_HORIZON_WEEKS).optional(),
  schedule: scheduleInput.optional(),
  allow_overrun: z.boolean().optional(),
  source_text: sourceText.optional(),
});
/** Time the learner gave in this chat that isn't saved in their profile yet. */
const unsavedTime = { study: commitment.optional(), practice: commitment.optional() };
/** A course in createCourse's shape before the rolling-wave rules: what importPlan takes as its draft. */
export const courseDraftInput = courseShape.superRefine(planIssues);
export const createCourseInput = courseShape.superRefine(planIssues).superRefine(rollingWaveIssues);
export const previewCourseInput = courseShape.extend(unsavedTime).superRefine(planIssues).superRefine(rollingWaveIssues);
export const updateCourseInput = z
  .object({
    id: entityId,
    reason: text(500).min(3),
    title: courseFields.title.optional(),
    summary: courseFields.summary.optional(),
    colour: courseColour.optional(),
    success: courseFields.success.optional(),
    notes: courseFields.notes.optional(),
    next_action: courseFields.next_action.optional(),
    status: courseStatus.optional(),
    milestones: milestones.optional(),
    steps: steps.max(MAX_COURSE_STEPS).optional(),
    topics: z.array(topicPatch).min(1).max(12).optional(),
    phases: z.array(phasePatch).min(1).max(MAX_PHASES).optional(),
    remove_step_ids: z.array(entityId).min(1).max(MAX_COURSE_STEPS).optional(),
    start_date: isoDate.optional(),
    horizon_weeks: count(1, MAX_HORIZON_WEEKS).optional(),
    schedule: scheduleInput.optional(),
    allow_overrun: z.boolean().optional(),
    source_text: sourceText.optional(),
  })
  .refine((input) => hasAnyKey(input, ["id", "reason", "allow_overrun"]), "Give at least one field to change besides id and reason.")
  .superRefine(stepCapIssues);
export const expandPhaseInput = z
  .object({
    course_id: entityId,
    phase_id: entityId,
    steps: z.array(stepInput).min(1).max(MAX_STEPS_PER_PHASE),
    allow_overrun: z.boolean().optional(),
  })
  .refine((input) => input.steps.every((step) => step.phase_id === undefined || step.phase_id === input.phase_id), { message: "Every step goes in the phase being expanded.", path: ["steps"] });
export const closePhaseInput = z
  .object({
    course_id: entityId.optional(),
    phase_id: entityId,
    outcome: z.enum(REVIEW_OUTCOMES),
    check_id: entityId.optional(),
    reflection_id: entityId.optional(),
    catch_up: z.array(stepInput).min(1).max(MAX_STEPS_PER_PHASE).optional(),
    gaps: textList(12, 300).optional(),
    minutes: count(0, 600).optional(),
  })
  .refine((input) => input.outcome !== "passed" || (input.check_id !== undefined && input.reflection_id !== undefined), {
    message: "Passing a phase needs the phase quiz's check_id and the review's reflection_id.",
    path: ["outcome"],
  })
  .refine((input) => input.outcome !== "extended" || input.catch_up !== undefined, { message: "Extending a phase needs catch_up steps for the gaps.", path: ["catch_up"] })
  .refine((input) => input.outcome === "extended" || input.catch_up === undefined, { message: "Only an extended phase takes catch_up steps.", path: ["catch_up"] })
  .refine((input) => (input.catch_up ?? []).every(isWork), { message: "catch_up holds study and practice steps. Pearl adds the fresh review itself.", path: ["catch_up"] });
export const importPlanInput = z
  .object({
    source_text: sourceText,
    draft: courseDraftInput,
    apparent_goal: text(500).min(3),
    goal_id: entityId.optional(),
    goal: goalFields.y.optional(),
    course_id: entityId.optional(),
    mode: z.enum(IMPORT_MODES),
    ...unsavedTime,
  })
  .refine((input) => input.goal_id === undefined || input.goal === undefined, { message: "Send goal_id for a saved goal or goal for one that isn't saved yet, not both.", path: ["goal"] });
export const setLevelInput = z.object({
  topic_id: entityId,
  level: count(0, MAX_LEVEL),
  check_ids: checkIds(MIN_LEVEL_CHECKS),
  evidence: text(500).min(3),
});
export const logSessionInput = z.object({
  course_id: entityId.optional(),
  step_id: entityId.optional(),
  date: isoDate.optional(),
  kind: z.enum(["study", "practice"]),
  minutes: count(0, 600),
  summary: text(2000).min(3),
  learner_notes: text(2000).optional(),
  topic_ids: z.array(entityId).max(12).optional(),
});
export const recordCheckInput = z.object({
  course_id: entityId.optional(),
  date: isoDate.optional(),
  kind: z.enum(["check", "quiz", "diagnostic"]),
  results: z.array(checkResultInput).min(1).max(12),
  phase_id: entityId.optional(),
});
export const reflectInput = z.object({
  course_id: entityId.optional(),
  summary: text(2000).min(3),
  learner_said: text(2000).optional(),
  requests: textList(10, 300).optional(),
  limits: textList(10, 300).optional(),
  next_action: text(300).optional(),
  check_ids: checkIds(0).optional(),
});
export const confirmDreamInput = z.object({ dream_id: entityId, change_ids: changeIds.optional() });
export const dismissDreamInput = confirmDreamInput;
export const rememberInput = z.object({ fact: text(300).min(3) });
export const writePageInput = z.object({
  path: pagePath,
  body: z.string().max(MAX_PAGE_CHARS).refine((body) => body.trim() !== "", "A page needs some text."),
});

export type GetLessonInput = z.infer<typeof getLessonInput>;
export type StartLessonInput = z.infer<typeof startLessonInput>;
export type UpdateLessonInput = z.infer<typeof updateLessonInput>;
export type SaveNotesInput = z.infer<typeof saveNotesInput>;
export type GetHistoryInput = z.infer<typeof getHistoryInput>;
export type RecallInput = z.infer<typeof recallInput>;
export type WritePageInput = z.infer<typeof writePageInput>;
export type SetProfileInput = z.infer<typeof setProfileInput>;
export type SetGoalInput = z.infer<typeof setGoalInput>;
export type CreateCourseInput = z.infer<typeof createCourseInput>;
export type CourseDraftInput = z.infer<typeof courseDraftInput>;
export type PreviewCourseInput = z.infer<typeof previewCourseInput>;
export type UpdateCourseInput = z.infer<typeof updateCourseInput>;
export type ExpandPhaseInput = z.infer<typeof expandPhaseInput>;
export type ClosePhaseInput = z.infer<typeof closePhaseInput>;
export type ImportPlanInput = z.infer<typeof importPlanInput>;
export type PhaseInput = z.infer<typeof phaseInput>;
export type PhasePatch = z.infer<typeof phasePatch>;
export type MilestoneInput = z.infer<typeof milestoneInput>;
export type SetLevelInput = z.infer<typeof setLevelInput>;
export type LogSessionInput = z.infer<typeof logSessionInput>;
export type RecordCheckInput = z.infer<typeof recordCheckInput>;
export type ReflectInput = z.infer<typeof reflectInput>;
export type ConfirmDreamInput = z.infer<typeof confirmDreamInput>;
export type DismissDreamInput = z.infer<typeof dismissDreamInput>;
export type StepInput = z.infer<typeof stepInput>;
export type TopicInput = z.infer<typeof topicInput>;
export type TopicPatch = z.infer<typeof topicPatch>;
export type CheckResultInput = z.infer<typeof checkResultInput>;

export interface RecallHit {
  source: "page";
  ref: string;
  text: string;
}
export interface PageSummary {
  path: string;
  title: string;
  summary: string;
  updated_at: string;
}
export interface Page extends PageSummary {
  body: string;
  links: string[];
  linked_from: string[];
}
export interface PageVersion {
  id: number;
  path: string;
  operation: "created" | "modified";
  actor: string;
  at: string;
}
export interface RememberResult {
  saved: boolean;
  line: string;
}
export interface WritePageResult {
  path: string;
  created: boolean;
}

export interface Commitment {
  minutes: number;
  per_week: number;
}
export interface Profile {
  level: string;
  interests: string[];
  study: Commitment | null;
  practice: Commitment | null;
  styles: string[];
  active_style: string;
  preferences: string[];
  updated_at: string;
}
export type GoalStatus = "active" | "done" | "dropped";
export interface Goal {
  id: string;
  x: string;
  y: string;
  motivation: string;
  status: GoalStatus;
  created_at: string;
  updated_at: string;
}
export interface Milestone {
  id: string;
  title: string;
  done: boolean;
}
export interface OutlinePart {
  label: string;
  minutes: number;
  kind: OutlineKind;
}
export interface Resource {
  title: string;
  author?: string;
  url?: string;
  kind: ResourceKind;
}
export interface Quiz {
  topic_ids: string[];
  question_count: number;
  pass_rule: PassRule;
}
export interface Step {
  id: string;
  phase_id: string;
  title: string;
  kind: StepKind;
  minutes: number;
  topic: string;
  detail: string;
  done_on: string | null;
  objectives: string[];
  outline: OutlinePart[];
  resources: Resource[];
  output: string;
  check_question: string;
  checklist: string[];
  /** YYYY-MM-DD in Europe/London, null until scheduled. */
  scheduled_date: string | null;
  /** Review steps only. */
  quiz?: Quiz;
  /** Review steps only. */
  required?: true;
}
export interface PhasePlanned {
  study_sessions: number;
  practice_sessions: number;
  minutes: number;
}
export interface PhaseReview {
  date: string;
  outcome: ReviewOutcome;
  check_id: string | null;
  reflection_id: string | null;
  /** Percent right on the phase quiz, null without one. */
  score: number | null;
  gaps: string[];
}
export interface Phase {
  id: string;
  title: string;
  purpose: string;
  /** Weeks count from the course's start_date, week 1 first. They move later while an earlier phase runs over. */
  week_start: number;
  week_end: number;
  /** The weeks the learner agreed to, which scheduling never moves the phase before. */
  agreed_weeks: { start: number; end: number };
  exit_criteria: string[];
  topic_ids: string[];
  milestone_id: string | null;
  /** The phase's current review step. */
  review_step_id: string;
  description: string;
  /** Set while the phase isn't written out yet. */
  planned: PhasePlanned | null;
  status: PhaseStatus;
  /** Oldest first. */
  reviews: PhaseReview[];
  carried_gaps: string[];
}
export interface Schedule {
  study_days: Weekday[];
  practice_days: Weekday[];
}
export interface CourseChange {
  date: string;
  reason: string;
}
export interface Topic {
  id: string;
  course_id: string;
  position: number;
  name: string;
  prerequisites: string[];
  level: number | null;
  evidence: string[];
  gaps: string[];
  updated_at: string;
}
export type CourseStatus = "active" | "paused" | "done";
export interface Course {
  id: string;
  goal_id: string;
  title: string;
  summary: string;
  colour: CourseColour;
  status: CourseStatus;
  success: string;
  notes: string;
  next_action: string;
  milestones: Milestone[];
  phases: Phase[];
  /** Done steps first, then upcoming ones in phase order, each phase ending in its review. */
  steps: Step[];
  topics: Topic[];
  changes: CourseChange[];
  page: string;
  start_date: string;
  target_end_date: string | null;
  horizon_weeks: number | null;
  schedule: Schedule | null;
  created_at: string;
  updated_at: string;
}
export interface CourseLine {
  id: string;
  goal_id: string;
  title: string;
  status: CourseStatus;
  colour: CourseColour;
}
export interface Lesson {
  references: LessonReference[];
  id: string;
  course_id: string;
  step_id: string;
  topic_id: string | null;
  title: string;
  content: string;
  learner_notes: string;
  summary: string;
  revision: number;
  created_at: string;
  updated_at: string;
  finished_at: string | null;
}
export interface Session {
  id: string;
  course_id: string | null;
  step_id: string | null;
  date: string;
  kind: "study" | "practice";
  minutes: number;
  summary: string;
  learner_notes: string;
  topic_ids: string[];
  created_at: string;
}
export interface CheckResult {
  topic_id: string;
  topic: string;
  asked: number;
  right: number;
  skipped: number;
  hints: number;
  gaps: string[];
  notes: string;
}
export interface Check {
  id: string;
  course_id: string;
  phase_id: string | null;
  date: string;
  kind: "check" | "quiz" | "diagnostic";
  results: CheckResult[];
  created_at: string;
}
export interface Reflection {
  id: string;
  course_id: string | null;
  date: string;
  summary: string;
  learner_said: string;
  requests: string[];
  limits: string[];
  next_action: string;
  check_ids: string[];
  created_at: string;
}
/** Each list newest first, at most 100. */
export interface History {
  from: string;
  to: string;
  sessions: Session[];
  checks: Check[];
  reflections: Reflection[];
}
export interface FitSide {
  needed: number;
  available: number;
}
export interface FitWeek {
  week: number;
  study_minutes: number;
  practice_minutes: number;
}
/** Minutes still ahead against the time the learner committed, from max(start_date, today) to the course's last week. Reviews count as study. */
export interface FitReport {
  fits: boolean;
  study: FitSide;
  practice: FitSide;
  shortfall_minutes: number;
  /** Weeks of the learner's time the shortfall needs, null when that kind has no weekly time. With no shortfall, the weeks the sessions run past the end. */
  extra_weeks_needed: number | null;
  /** Weeks up to the end that hold more minutes of a kind than the learner committed that week. They don't make a plan unfit. */
  overloaded_weeks: number[];
  per_week: FitWeek[];
}
export interface PreviewResult {
  course: Course;
  fit: FitReport;
}
export interface ClosePhaseResult {
  course: Course;
  phase: Phase;
  session: Session;
}
export interface GoalCheck {
  active_goal: Goal | null;
  /** The goal the plan was compared with: the unsaved goal sent, else the saved goal's y. */
  compared_goal: string | null;
  apparent_goal: string;
  differs: boolean;
  needs_choice: boolean;
}
export interface ImportFlag {
  phase_index: number;
  step_index: number;
  title: string;
  issue: "too_big" | "too_small";
  message: string;
}
export interface ImportMergePhase {
  title: string;
  week_start: number;
  week_end: number;
  /** False when the phase would hold planned sessions until it's expanded. */
  written_out: boolean;
  steps: string[];
}
export interface ImportMergeStep {
  phase_id: string;
  phase_title: string;
  title: string;
  kind: StepKind;
  written_out: boolean;
}
/** What merging the draft would add to the course: new phases after its last one, new steps into phases of the same title, new topics. */
export interface ImportMerge {
  course_id: string;
  phases_added: ImportMergePhase[];
  steps_added: ImportMergeStep[];
  topics_added: string[];
}
export interface ImportResult {
  draft: CreateCourseInput;
  goal_check: GoalCheck;
  /** For mode merge, the course with the draft merged in. */
  fit: FitReport;
  flags: ImportFlag[];
  /** Null for mode new_course. */
  merge: ImportMerge | null;
}
export interface ReviewDue {
  kind: "phase" | "weekly" | "both";
  phase_id: string | null;
  step_id: string | null;
  date: string;
}
/** A phase review dated later in the same ISO week as a due weekly check, which waits to join it. */
export interface CheckWaits {
  phase_id: string;
  step_id: string;
  date: string;
}
export interface ExpansionDue {
  phase_id: string;
  starts: string;
}
export interface WeekDay {
  date: string;
  steps: Step[];
}

export type DreamScheduling = "scheduled" | "unavailable" | "not_scheduled";
export interface ReflectResult {
  reflection: Reflection;
  created: boolean;
  dream: DreamScheduling;
}

export const DREAM_AREAS = ["profile", "goal", "course", "topic", "memory"] as const;
export type DreamArea = (typeof DREAM_AREAS)[number];

/** Which field of which area a dream may propose, with the schema its proposed value must pass. Levels are never proposable. */
export const DREAM_FIELDS = {
  profile: profileFields,
  goal: goalFields,
  course: { ...courseFields, milestones, steps: steps.max(MAX_COURSE_STEPS), new_topic: topicInput },
  topic: { name: topicInput.shape.name, prerequisites: textList(8, 100), gaps: textList(8, 300) },
  memory: { fact: rememberInput.shape.fact },
};

const TARGET_PREFIX: Record<DreamArea, string | null> = { profile: null, goal: "gl", course: "co", topic: "tp", memory: null };

export interface ProposedChange {
  area: DreamArea;
  target: string | null;
  field: string;
  proposed: unknown;
  reason: string;
  evidence: string;
}
export interface DreamProposal {
  summary: string;
  changes: ProposedChange[];
}

const proposedChange = z.object({
  area: z.enum(DREAM_AREAS),
  target: z.string().nullable(),
  field: z.string(),
  proposed: z.unknown(),
  reason: text(500).min(3),
  evidence: text(1000),
});

/** Checks area, field, target shape and proposed value against DREAM_FIELDS. Returns the parsed change or null. */
export function parseProposedChange(raw: unknown): ProposedChange | null {
  const change = proposedChange.safeParse(raw);
  if (!change.success) return null;
  const { area, target, field } = change.data;
  const fields: Record<string, z.ZodType> = DREAM_FIELDS[area];
  if (!Object.hasOwn(fields, field)) return null;
  const prefix = TARGET_PREFIX[area];
  const targetFits = prefix === null ? target === null : target !== null && ID_PATTERN.test(target) && target.startsWith(`${prefix}_`);
  if (!targetFits) return null;
  const proposed = fields[field].safeParse(change.data.proposed);
  if (!proposed.success) return null;
  return { ...change.data, proposed: proposed.data };
}

export type DreamChangeState = "pending" | "accepted" | "dismissed";
export interface DreamChange extends ProposedChange {
  id: string;
  /** The saved value when proposed, null for course.new_topic and memory.fact. */
  current: unknown;
  state: DreamChangeState;
}
export type DreamStatus = "queued" | "pending" | "confirmed" | "dismissed" | "failed" | "empty";
export interface Dream {
  id: string;
  reflection_id: string;
  course_id: string | null;
  status: DreamStatus;
  summary: string;
  changes: DreamChange[];
  model: string;
  attempts: number;
  error: string;
  created_at: string;
  updated_at: string;
}
export interface DreamDecision {
  dream: Dream;
  applied: string[];
  dismissed: string[];
  remaining: string[];
}

export interface StyleRef {
  id: string;
  title: string;
}
export interface BrainSummary {
  open_lesson?: Pick<Lesson, "id" | "step_id" | "revision">;
  /** YYYY-MM-DD in Europe/London. */
  today: string;
  /** HH:MM in Europe/London. */
  time: string;
  page_count: number;
  /** Newest first. */
  pages: PageSummary[];
  /** Newest last. */
  remembered: string[];
  /** Null until the first setProfile. */
  profile: Profile | null;
  /** The active course's goal, else the newest active goal. */
  goal: Goal | null;
  course: Course | null;
  /** Newest first. */
  courses: CourseLine[];
  today_step: Step | null;
  style: StyleRef;
  /** False while a due weekly check waits for a phase review later the same week. */
  check_due: boolean;
  /** A phase review once it's the next step, a weekly check, or both in one sitting. */
  review_due: ReviewDue | null;
  check_waits: CheckWaits | null;
  expansion_due: ExpansionDue | null;
  /** The next 7 days from today, each with its upcoming steps. */
  week: WeekDay[];
  /** Date of the newest reflection on the active course. */
  last_reflection: string | null;
  /** Pending dreams, oldest first. */
  dreams: Dream[];
  dream_queued: boolean;
}
export interface ScreenState {
  lessons?: Lesson[];
  lesson_id?: string;
  today: string;
  course: Course | null;
  today_step: Step | null;
  style: StyleRef;
  dreams: Dream[];
  review_due: ReviewDue | null;
  week: WeekDay[];
}
/** What a tool handler returns: text for the chat, and optional structuredContent. */
export interface ToolReply {
  text: string;
  data?: object;
}

export type BrainErrorCode =
  | "invalid_input"
  | "lesson_not_found"
  | "lesson_stale"
  | "page_not_found"
  | "page_protected"
  | "vault_full"
  | "goal_not_found"
  | "course_not_found"
  | "course_exists"
  | "topic_not_found"
  | "step_not_found"
  | "check_not_found"
  | "not_enough_evidence"
  | "completed_work"
  | "dream_not_found"
  | "dream_not_pending"
  | "change_not_found"
  | "dream_stale"
  | "style_not_found"
  | "plan_does_not_fit"
  | "review_required"
  | "phase_locked"
  | "never_store";

export const BRAIN_ERROR_STATUS: Record<BrainErrorCode, number> = {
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
  plan_does_not_fit: 400,
  review_required: 409,
  phase_locked: 409,
  never_store: 400,
};

export interface BrainError {
  error: BrainErrorCode;
  message: string;
}

export function brainError(error: BrainErrorCode, message: string): BrainError {
  return { error, message };
}

export function isBrainError(value: unknown): value is BrainError {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const { error, message } = value as Record<string, unknown>;
  return typeof error === "string" && Object.hasOwn(BRAIN_ERROR_STATUS, error) && typeof message === "string";
}

/** A Durable Object stub typed from the class, since generated stub types recurse too deeply on JSON. */
export type Rpc<T> = { [K in keyof T]: T[K] extends (...args: infer A) => infer R ? (...args: A) => Promise<Awaited<R>> : never };
