import {
  brainError,
  isBrainError,
  MAX_COURSE_STEPS,
  MAX_HORIZON_WEEKS,
  MAX_PHASES,
  MAX_STEPS_PER_PHASE,
  type BrainError,
  type Course,
  type CourseDraftInput,
  type CreateCourseInput,
  type GoalCheck,
  type Goal,
  type ImportFlag,
  type ImportMerge,
  type ImportPlanInput,
  type ImportResult,
  type Milestone,
  type Phase,
  type PhasePlanned,
  type Step,
  type StepInput,
  type StepKind,
} from "../contract";
import { newId } from "../ids";
import { londonDate } from "../time";
import { activeCourse, commitmentsWith, getCourse } from "./courses";
import { getGoal, newestActiveGoal } from "./goals";
import { checkFit, ensurePhaseReviews, normalizePhase, normalizeStep, reviewLogged, scheduleCourse, type Commitments, type PlanFields } from "./plan";

/** A step this many of the learner's sittings long, or longer, is too big for one session. */
export const TOO_BIG_SITTINGS = 2;
/** A step this fraction of a sitting, or less, is too small to be a session of its own. */
export const TOO_SMALL_SITTINGS = 0.25;
/** Fewer minutes than this for each checklist item crams the session. */
export const MIN_MINUTES_PER_ITEM = 10;
/** The sitting length assumed for a kind of step the learner gave no time for. */
export const DEFAULT_SITTING_MINUTES = 30;
/** The share of key words two goals have in common, out of every key word either uses, from which they count as the same goal. */
export const GOAL_MATCH_SHARE = 0.5;

const WRITTEN_OUT_PHASES = 2;
const MAX_DESCRIPTION = 1000;
const STOPWORDS = new Set(
  "a about able also an and any are around as at be become becoming been being better but by can could do for from get getting go going good have how i in into is it its just learn learning make me more my of on one or our out over really so some than that the their them then this to up us use using want way we well what when where which who will with would you your".split(" "),
);

type Draft = CourseDraftInput;
type DraftPhase = NonNullable<Draft["phases"]>[number];

const sameTitle = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const isWork = (step: { kind: StepKind }) => step.kind !== "review";
const trackOf = (kind: StepKind) => (kind === "practice" ? "practice" : "study");

function stem(word: string): string {
  let root = word;
  if (root.endsWith("ies") && root.length > 4) root = `${root.slice(0, -3)}y`;
  else if (root.endsWith("ing") && root.length > 5) root = root.slice(0, -3);
  else if (root.endsWith("ed") && root.length > 4) root = root.slice(0, -2);
  else if (root.endsWith("s") && !root.endsWith("ss") && root.length > 3) root = root.slice(0, -1);
  return root.endsWith("e") && root.length > 3 ? root.slice(0, -1) : root;
}

function keyWords(text: string): Set<string> {
  const words = text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((word) => word.length > 1 && !STOPWORDS.has(word));
  return new Set(words.map(stem));
}

/**
 * Whether two goals share enough key words to be the same goal. Words only one of them uses count against a match, so a
 * short goal that shares the field but aims elsewhere differs. A crude check that errs towards asking the learner.
 */
export function goalsMatch(a: string, b: string): boolean {
  const left = keyWords(a);
  const right = keyWords(b);
  if (!left.size || !right.size) return false;
  const shared = [...left].filter((word) => right.has(word)).length;
  return shared / (left.size + right.size - shared) >= GOAL_MATCH_SHARE;
}

/** Compares the plan's goal with the goal the learner stated in this chat when it isn't saved yet, else with the saved goal. */
export function goalCheck(activeGoal: Goal | null, apparentGoal: string, unsavedGoal?: string): GoalCheck {
  const compared = unsavedGoal ?? activeGoal?.y ?? null;
  const differs = compared !== null && !goalsMatch(compared, apparentGoal);
  return { active_goal: activeGoal, compared_goal: compared, apparent_goal: apparentGoal, differs, needs_choice: differs };
}

/** The draft topics a phase covers: the names it lists, else the topics its steps name. */
function phaseTopics(phase: DraftPhase, draft: Draft): string[] {
  if (phase.topics) return phase.topics;
  return draft.topics.map((topic) => topic.name).filter((name) => (phase.steps ?? []).some((step) => step.topic !== undefined && sameTitle(step.topic, name)));
}

function draftProblem(draft: Draft, mode: ImportPlanInput["mode"]): string | null {
  if (!draft.phases) return "Group the plan into phases, each with its steps.";
  if (draft.steps !== undefined) return "Put each step inside its phase, not in steps.";
  for (const [i, phase] of draft.phases.entries()) {
    const unknown = (phase.topics ?? []).find((name) => !draft.topics.some((topic) => sameTitle(topic.name, name)));
    if (unknown) return `Phase ${i + 1} covers "${unknown}", which isn't one of the draft's topics. Add it to topics or use a topic's name.`;
    if (!phaseTopics(phase, draft).length) return `Phase ${i + 1} covers none of the draft's topics, so its review would have nothing to quiz. List the ones it covers in topics.`;
    if (phase.milestone && !draft.milestones.some((m) => sameTitle(m.title, phase.milestone!)))
      return `Phase ${i + 1} reaches "${phase.milestone}", which isn't one of the draft's milestones.`;
    const work = (phase.steps ?? []).filter(isWork).length;
    if (work === 0 && !phase.planned) return `Phase ${i + 1} has no sessions. Give it the plan's steps, or planned sessions if the plan doesn't break it down.`;
    if (mode === "new_course" && i < WRITTEN_OUT_PHASES && work === 0) return `Write out phase ${i + 1}'s sessions from the plan: a new course writes out its first two phases.`;
  }
  return null;
}

function sizeIssue(step: StepInput, commitments: Commitments): Pick<ImportFlag, "issue" | "message"> | null {
  const track = trackOf(step.kind);
  const sitting = commitments[track]?.minutes || DEFAULT_SITTING_MINUTES;
  const sittings = step.minutes / sitting;
  const items = step.checklist?.length ?? 0;
  if (sittings >= TOO_BIG_SITTINGS)
    return { issue: "too_big", message: `Takes ${step.minutes} minutes, about ${Math.round(sittings * 10) / 10} of their ${sitting}-minute ${track} sittings. Split it into sessions of one sitting each.` };
  if (sittings <= TOO_SMALL_SITTINGS)
    return { issue: "too_small", message: `Takes ${step.minutes} minutes, a small slice of a ${sitting}-minute ${track} sitting. Fold it into the session next to it.` };
  if (items > 1 && items * MIN_MINUTES_PER_ITEM > step.minutes)
    return { issue: "too_big", message: `Packs ${items} checklist items into ${step.minutes} minutes, under ${MIN_MINUTES_PER_ITEM} minutes each. Move some into another session or give it more time.` };
  return null;
}

/** Steps far bigger or smaller than one of the learner's sittings, indexed as the draft was sent. Reviews aren't flagged. */
function sizeFlags(phases: DraftPhase[], commitments: Commitments): ImportFlag[] {
  return phases.flatMap((phase, phaseIndex) =>
    (phase.steps ?? []).flatMap((step, stepIndex) => {
      const issue = isWork(step) ? sizeIssue(step, commitments) : null;
      return issue ? [{ phase_index: phaseIndex, step_index: stepIndex, title: step.title, ...issue }] : [];
    }),
  );
}

function toStep({ id: _id, quiz, ...input }: StepInput, phaseId: string): Step {
  return normalizeStep({ ...input, id: newId("st"), phase_id: phaseId, quiz: quiz && { question_count: quiz.question_count } });
}

function toStepInput(step: Step): StepInput {
  const input: StepInput = { title: step.title, kind: step.kind, minutes: step.minutes };
  if (step.topic) input.topic = step.topic;
  if (step.detail) input.detail = step.detail;
  if (step.objectives.length) input.objectives = step.objectives;
  if (step.outline.length) input.outline = step.outline;
  if (step.resources.length) input.resources = step.resources;
  if (step.output) input.output = step.output;
  if (step.check_question) input.check_question = step.check_question;
  if (step.checklist.length) input.checklist = step.checklist;
  if (step.quiz) input.quiz = { question_count: step.quiz.question_count };
  return input;
}

const plannedOf = (steps: readonly Step[]): PhasePlanned => ({
  study_sessions: steps.filter((step) => step.kind === "study").length,
  practice_sessions: steps.filter((step) => step.kind === "practice").length,
  minutes: steps.reduce((sum, step) => sum + step.minutes, 0),
});

const addPlanned = (a: PhasePlanned, b: PhasePlanned): PhasePlanned => ({
  study_sessions: a.study_sessions + b.study_sessions,
  practice_sessions: a.practice_sessions + b.practice_sessions,
  minutes: a.minutes + b.minutes,
});

function plannedDescription(description: string, titles: readonly string[]): string {
  const text = [description, titles.length ? `Sessions from the imported plan: ${titles.join("; ")}.` : ""].filter(Boolean).join(" ");
  return text.length > MAX_DESCRIPTION ? `${text.slice(0, MAX_DESCRIPTION - 1)}…` : text;
}

/** The draft as a plan, every phase written out as the source had it and ending in its review, with ids that are never saved. */
function buildPlan(draft: Draft, today: string, topicId: (name: string) => string): PlanFields {
  const milestones: Milestone[] = draft.milestones.map((m) => ({ id: newId("ms"), title: m.title, done: m.done ?? false }));
  const phases: Phase[] = [];
  const steps: Step[] = [];
  for (const [i, input] of draft.phases!.entries()) {
    const written = (input.steps ?? []).some(isWork);
    const phase = normalizePhase({
      id: newId("ph"),
      title: input.title,
      purpose: input.purpose,
      week_start: input.week_start,
      week_end: input.week_end,
      exit_criteria: input.exit_criteria,
      topic_ids: phaseTopics(input, draft).map(topicId),
      milestone_id: input.milestone ? milestones.find((m) => sameTitle(m.title, input.milestone!))?.id : null,
      description: input.description,
      planned: written ? null : input.planned,
      status: i === 0 ? "active" : "planned",
    });
    phases.push(phase);
    steps.push(...(input.steps ?? []).map((step) => toStep(step, phase.id)));
  }
  return {
    milestones,
    ...ensurePhaseReviews({ phases, steps }),
    start_date: draft.start_date ?? today,
    target_end_date: null,
    horizon_weeks: draft.horizon_weeks ?? Math.max(...phases.map((phase) => phase.week_end)),
    schedule: draft.schedule ?? null,
  };
}

/** Folds the work steps of every written-out phase from `first` on into planned sessions, keeping their reviews. */
function holdPhases(plan: PlanFields, first: number): PlanFields {
  const held = new Set(plan.phases.slice(first).filter((phase) => phase.planned === null).map((phase) => phase.id));
  const phases = plan.phases.map((phase) => {
    if (!held.has(phase.id)) return phase;
    const work = plan.steps.filter((step) => step.phase_id === phase.id && isWork(step));
    return { ...phase, planned: plannedOf(work), description: plannedDescription(phase.description, work.map((step) => step.title)) };
  });
  return { ...plan, phases, steps: plan.steps.filter((step) => !held.has(step.phase_id) || !isWork(step)) };
}

/** The draft in createCourse's shape: reviews added, horizon set, and phases after the first two holding planned sessions. */
function toDraft(draft: Draft, plan: PlanFields, sourceText: string): CreateCourseInput {
  const { allow_overrun: _overrun, ...rest } = draft;
  const phases = draft.phases!.map((input, i) => {
    const phase = plan.phases[i];
    const { steps: _steps, planned: _planned, description: _description, ...fields } = input;
    return {
      ...fields,
      ...(phase.description ? { description: phase.description } : {}),
      ...(phase.planned ? { planned: phase.planned } : {}),
      steps: plan.steps.filter((step) => step.phase_id === phase.id).map(toStepInput),
    };
  });
  return { ...rest, horizon_weeks: plan.horizon_weeks ?? undefined, phases, source_text: sourceText } as CreateCourseInput;
}

function capProblem(plan: Pick<PlanFields, "phases" | "steps">): string | null {
  if (plan.phases.length > MAX_PHASES) return `Merged, the course would have ${plan.phases.length} phases, more than ${MAX_PHASES}. Merge fewer phases.`;
  if (plan.steps.length > MAX_COURSE_STEPS) return `Merged, the course would have ${plan.steps.length} steps, more than ${MAX_COURSE_STEPS}. Merge fewer steps.`;
  const full = plan.phases.find((phase) => plan.steps.filter((step) => step.phase_id === phase.id).length > MAX_STEPS_PER_PHASE);
  if (full) return `Merged, "${full.title}" would have more than ${MAX_STEPS_PER_PHASE} steps. Merge fewer steps into it.`;
  const lastWeek = Math.max(0, ...plan.phases.map((phase) => phase.week_end));
  if (lastWeek > MAX_HORIZON_WEEKS) return `Merged, the course would run to week ${lastWeek}, past ${MAX_HORIZON_WEEKS}. Merge fewer phases.`;
  return null;
}

/**
 * The course with the imported plan folded in. A phase whose title matches an open phase of the course adds its new steps
 * there. The other phases go after the course's last one, the first starting the week after it and the rest keeping
 * their spacing. Phases beyond the course's current and next hold planned sessions, as do steps added to a phase that
 * isn't written out yet.
 */
function mergePlan(course: Course, imported: PlanFields, commitments: Commitments, today: string, topicsAdded: string[]): { plan: PlanFields; merge: ImportMerge } | BrainError {
  const current = course.phases.findIndex((phase) => !reviewLogged(phase));
  const lastWritable = (current < 0 ? course.phases.length : current) + 1;
  const lastWeek = Math.max(0, ...course.phases.map((phase) => phase.week_end));
  let offset: number | null = null;
  const phases = [...course.phases];
  const steps = [...course.steps];
  const merge: ImportMerge = { course_id: course.id, phases_added: [], steps_added: [], topics_added: topicsAdded };

  for (const incoming of imported.phases) {
    const own = imported.steps.filter((step) => step.phase_id === incoming.id);
    const work = own.filter(isWork);
    const index = phases.findIndex((phase) => sameTitle(phase.title, incoming.title) && !reviewLogged(phase));
    if (index >= 0) {
      const match = phases[index];
      const fresh = work.filter((step) => !steps.some((saved) => saved.phase_id === match.id && sameTitle(saved.title, step.title)));
      const writtenOut = match.planned === null;
      if (writtenOut) steps.push(...fresh.map((step) => ({ ...step, phase_id: match.id })));
      const topicIds = [...new Set([...match.topic_ids, ...incoming.topic_ids])];
      phases[index] = { ...match, topic_ids: topicIds, planned: writtenOut || !fresh.length ? match.planned : addPlanned(match.planned!, plannedOf(fresh)) };
      merge.steps_added.push(...fresh.map((step) => ({ phase_id: match.id, phase_title: match.title, title: step.title, kind: step.kind, written_out: writtenOut })));
      continue;
    }
    offset ??= lastWeek + 1 - incoming.week_start;
    const writtenOut = phases.length <= lastWritable && work.length > 0;
    const review = own.find((step) => step.id === incoming.review_step_id)!;
    const weeks = { start: incoming.week_start + offset, end: incoming.week_end + offset };
    const phase: Phase = {
      ...incoming,
      week_start: weeks.start,
      week_end: weeks.end,
      agreed_weeks: weeks,
      status: "planned",
      milestone_id: null,
      planned: writtenOut ? incoming.planned : (incoming.planned ?? plannedOf(work)),
      description: writtenOut || incoming.planned ? incoming.description : plannedDescription(incoming.description, work.map((step) => step.title)),
    };
    phases.push(phase);
    steps.push(...(writtenOut ? work : []), review);
    merge.phases_added.push({ title: phase.title, week_start: phase.week_start, week_end: phase.week_end, written_out: writtenOut, steps: [...work, review].map((step) => step.title) });
  }

  const problem = capProblem({ phases, steps });
  if (problem) return brainError("invalid_input", problem);
  const mergedEnd = Math.max(...phases.map((phase) => phase.week_end));
  const plan: PlanFields = {
    milestones: course.milestones,
    ...ensurePhaseReviews({ phases, steps }),
    start_date: course.start_date,
    target_end_date: course.target_end_date,
    horizon_weeks: course.horizon_weeks === null ? null : Math.max(course.horizon_weeks, mergedEnd),
    schedule: course.schedule,
  };
  return { plan: scheduleCourse(plan, commitments, today), merge };
}

/**
 * Checks a plan the chat model structured from pasted or linked text, against the learner's goal and time. It adds the
 * missing reviews, dates the plan, works out whether it fits and flags steps far from one sitting. Saves nothing.
 */
export function importPlan(sql: SqlStorage, input: ImportPlanInput, now: Date): ImportResult | BrainError {
  const today = londonDate(now);
  const { draft, mode } = input;
  if (mode === "new_course" && input.course_id !== undefined) return brainError("invalid_input", "course_id is only for mode merge. Leave it out for a new course.");
  const problem = draftProblem(draft, mode);
  if (problem) return brainError("invalid_input", problem);

  const course = mode === "merge" ? (input.course_id === undefined ? activeCourse(sql) : getCourse(sql, input.course_id)) : null;
  if (mode === "merge" && !course)
    return brainError("course_not_found", input.course_id === undefined ? "There's no active course to merge into. Import it with mode new_course." : `No course with id ${input.course_id}.`);
  const goal = input.goal_id === undefined ? ((course && getGoal(sql, course.goal_id)) ?? newestActiveGoal(sql)) : getGoal(sql, input.goal_id);
  if (input.goal_id !== undefined && !goal) return brainError("goal_not_found", `No goal with id ${input.goal_id}.`);

  const commitments = commitmentsWith(sql, input);
  const newTopics = new Map<string, string>();
  const topicsAdded: string[] = [];
  const topicId = (name: string): string => {
    const saved = course?.topics.find((topic) => sameTitle(topic.name, name));
    if (saved) return saved.id;
    const key = name.trim().toLowerCase();
    if (!newTopics.has(key)) newTopics.set(key, newId("tp"));
    return newTopics.get(key)!;
  };
  for (const topic of draft.topics) if (!course?.topics.some((saved) => sameTitle(saved.name, topic.name))) topicsAdded.push(topic.name);

  const imported = buildPlan(draft, today, topicId);
  const held = holdPhases(imported, WRITTEN_OUT_PHASES);
  const merged = course ? mergePlan(course, imported, commitments, today, topicsAdded) : null;
  if (isBrainError(merged)) return merged;
  const plan = merged?.plan ?? scheduleCourse(held, commitments, today);

  return {
    draft: toDraft(draft, held, input.source_text),
    goal_check: goalCheck(goal, input.apparent_goal, input.goal),
    fit: checkFit(plan, commitments, today),
    flags: sizeFlags(draft.phases!, commitments),
    merge: merged?.merge ?? null,
  };
}
