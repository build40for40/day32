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

export const milestoneInput = z.object({ title: text(200).min(2), done: z.boolean().default(false) });
export const stepInput = z.object({
  title: text(200).min(3),
  kind: z.enum(["study", "practice"]),
  minutes: count(1, 240),
  topic: text(100).optional().describe("The topic's name, if the step is about one."),
  detail: text(1000).optional(),
});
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
const goalStatus = z.enum(["active", "done", "dropped"]);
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
export const createCourseInput = z.object({
  goal_id: entityId.optional(),
  title: courseFields.title,
  summary: courseFields.summary,
  colour: courseColour.default("clay"),
  success: courseFields.success,
  notes: courseFields.notes.optional(),
  next_action: courseFields.next_action,
  milestones: milestones.min(1),
  steps: steps.min(1).max(40),
  topics: z.array(topicInput).min(1).max(12),
});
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
    steps: steps.max(40).optional(),
    topics: z.array(topicPatch).min(1).max(12).optional(),
  })
  .refine((input) => hasAnyKey(input, ["id", "reason"]), "Give at least one field to change besides id and reason.");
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
export type UpdateCourseInput = z.infer<typeof updateCourseInput>;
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
  title: string;
  done: boolean;
}
export interface Step {
  id: string;
  title: string;
  kind: "study" | "practice";
  minutes: number;
  topic: string;
  detail: string;
  done_on: string | null;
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
  steps: Step[];
  topics: Topic[];
  changes: CourseChange[];
  page: string;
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
  course: { ...courseFields, milestones, steps: steps.max(40), new_topic: topicInput },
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
  check_due: boolean;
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
  | "style_not_found";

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
