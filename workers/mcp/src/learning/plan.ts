import {
  DEFAULT_REVIEW_MINUTES,
  outlineProblem,
  PASS_RULE,
  WEEKDAYS,
  type CheckWaits,
  type Commitment,
  type Course,
  type ExpansionDue,
  type FitReport,
  type FitWeek,
  type Milestone,
  type OutlinePart,
  type Phase,
  type PhaseStatus,
  type Quiz,
  type ReviewDue,
  type Schedule,
  type Step,
  type StepKind,
  type WeekDay,
} from "../contract";
import { newId } from "../ids";
import { addDays, londonDate, mondayIndex } from "../time";
import { daysBetween } from "./json";

export interface Commitments {
  study: Commitment | null;
  practice: Commitment | null;
}

/** The parts of a course that phases, steps and dates live in. */
export type PlanFields = Pick<Course, "milestones" | "phases" | "steps" | "start_date" | "target_end_date" | "horizon_weeks" | "schedule">;

type Track = "study" | "practice";

type Loose<T> = { [K in keyof T]?: T[K] | null };

export type StepLike = Pick<Step, "id" | "title" | "kind" | "minutes"> & Loose<Omit<Step, "id" | "title" | "kind" | "minutes" | "quiz">> & { quiz?: Partial<Quiz> | null };
export type PhaseLike = Pick<Phase, "id" | "title"> & Loose<Omit<Phase, "id" | "title">>;
export type MilestoneLike = Pick<Milestone, "title"> & Loose<Omit<Milestone, "title">>;

export interface RawPlan {
  milestones?: MilestoneLike[] | null;
  phases?: PhaseLike[] | null;
  steps?: StepLike[] | null;
  start_date?: string | null;
  target_end_date?: string | null;
  horizon_weeks?: number | null;
  schedule?: Schedule | null;
  created_at: string;
}

const CLOSED: readonly PhaseStatus[] = ["passed", "moved_on"];
const NO_COMMITMENTS: Commitments = { study: null, practice: null };
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];
const PRACTICE_DAY_ORDER = [5, 6, 4, 3, 2, 1, 0];
const REVIEW_DECISION_MINUTES = 5;
const REVIEW_DETAIL = "Quiz on every topic in this phase, a short reflection, then decide together: pass, extend or move on.";

const trackOf = (kind: StepKind): Track => (kind === "practice" ? "practice" : "study");
const isDone = (step: Step) => step.done_on !== null;
const isReview = (step: { kind: StepKind }) => step.kind === "review";
const later = (a: string, b: string) => (a > b ? a : b);
const weekMonday = (date: string) => addDays(date, -mondayIndex(date));
const isClosed = (phase: Pick<Phase, "status">) => CLOSED.includes(phase.status);

/** A step logged on a date: it's dated that day from then on, so a done step never shows the date it was last planned for. */
export const markDone = (step: Step, date: string): Step => ({ ...step, done_on: date, scheduled_date: date });

export const defaultQuestionCount = (topicCount: number): number => Math.min(50, Math.max(5, topicCount));

export function normalizeMilestone(raw: MilestoneLike): Milestone {
  return { id: raw.id ?? "", title: raw.title, done: raw.done ?? false };
}

/** Fills every field a step gained after it was saved, so an older row reads back in today's shape. */
export function normalizeStep(raw: StepLike): Step {
  const step: Step = {
    id: raw.id,
    phase_id: raw.phase_id ?? "",
    title: raw.title,
    kind: raw.kind,
    minutes: raw.minutes,
    topic: raw.topic ?? "",
    detail: raw.detail ?? "",
    done_on: raw.done_on ?? null,
    objectives: raw.objectives ?? [],
    outline: raw.outline ?? [],
    resources: raw.resources ?? [],
    output: raw.output ?? "",
    check_question: raw.check_question ?? "",
    checklist: raw.checklist ?? [],
    scheduled_date: raw.scheduled_date ?? null,
  };
  if (!isReview(step)) return step;
  const topicIds = raw.quiz?.topic_ids ?? [];
  return {
    ...step,
    quiz: { topic_ids: topicIds, question_count: raw.quiz?.question_count ?? defaultQuestionCount(topicIds.length), pass_rule: raw.quiz?.pass_rule ?? PASS_RULE },
    required: true,
  };
}

export function normalizePhase(raw: PhaseLike): Phase {
  const weekStart = raw.week_start ?? 1;
  const weekEnd = raw.week_end ?? weekStart;
  return {
    id: raw.id,
    title: raw.title,
    purpose: raw.purpose ?? "",
    week_start: weekStart,
    week_end: weekEnd,
    agreed_weeks: raw.agreed_weeks ?? { start: weekStart, end: weekEnd },
    exit_criteria: raw.exit_criteria ?? [],
    topic_ids: raw.topic_ids ?? [],
    milestone_id: raw.milestone_id ?? null,
    review_step_id: raw.review_step_id ?? "",
    description: raw.description ?? "",
    planned: raw.planned ?? null,
    status: raw.status ?? "planned",
    reviews: (raw.reviews ?? []).map((review) => ({
      date: review.date,
      outcome: review.outcome,
      check_id: review.check_id ?? null,
      reflection_id: review.reflection_id ?? null,
      score: review.score ?? null,
      gaps: review.gaps ?? [],
    })),
    carried_gaps: raw.carried_gaps ?? [],
  };
}

/** A course's plan as saved, with every missing field filled. The start date defaults to the London day it was created. */
export function normalizePlan(raw: RawPlan): PlanFields {
  return {
    milestones: (raw.milestones ?? []).map(normalizeMilestone),
    phases: (raw.phases ?? []).map(normalizePhase),
    steps: (raw.steps ?? []).map(normalizeStep),
    start_date: raw.start_date ?? londonDate(raw.created_at),
    target_end_date: raw.target_end_date ?? null,
    horizon_weeks: raw.horizon_weeks ?? null,
    schedule: raw.schedule ?? null,
  };
}

/** Quiz, reflection and decision, adding up to the review's minutes. */
export function reviewOutline(minutes: number): OutlinePart[] {
  const decide = Math.min(REVIEW_DECISION_MINUTES, Math.max(1, Math.floor(minutes / 3)));
  const reflect = Math.round((minutes - decide) / 3);
  return [
    { label: "Quiz on every topic in the phase", minutes: minutes - decide - reflect, kind: "check" },
    { label: "Reflect on what the quiz showed", minutes: reflect, kind: "exercise" },
    { label: "Decide: pass, extend or move on", minutes: decide, kind: "check" },
  ].filter((part) => part.minutes > 0) as OutlinePart[];
}

/** The phase's review, built on an existing review step when there is one. Its quiz always covers every topic in the phase. */
export function reviewStep(phase: Pick<Phase, "id" | "title" | "topic_ids" | "exit_criteria">, from?: StepLike, makeId: () => string = () => newId("st")): Step {
  const base = normalizeStep(from ? { ...from, kind: "review" } : { id: makeId(), title: `Review: ${phase.title}`, kind: "review", minutes: DEFAULT_REVIEW_MINUTES });
  return {
    ...base,
    phase_id: phase.id,
    detail: base.detail || REVIEW_DETAIL,
    objectives: base.objectives.length ? base.objectives : [...phase.exit_criteria],
    outline: base.outline.length ? base.outline : reviewOutline(base.minutes),
    quiz: { topic_ids: [...phase.topic_ids], question_count: from?.quiz?.question_count ?? defaultQuestionCount(phase.topic_ids.length), pass_rule: PASS_RULE },
    required: true,
  };
}

/**
 * Gives every open phase exactly one upcoming review, as its last upcoming step. A missing review is added, a misplaced
 * one moves to the end, and a duplicate merges into the one kept. Steps come back done first, then upcoming by phase.
 */
export function ensurePhaseReviews(plan: Pick<PlanFields, "phases" | "steps">, makeId?: () => string): Pick<PlanFields, "phases" | "steps"> {
  if (!plan.phases.length) return plan;
  const upcoming = plan.steps.filter((step) => !isDone(step));
  const placed = new Set<string>();
  const ordered: Step[] = [];
  const phases = plan.phases.map((phase) => {
    const own = upcoming.filter((step) => step.phase_id === phase.id);
    for (const step of own) placed.add(step.id);
    if (CLOSED.includes(phase.status)) {
      ordered.push(...own);
      return phase;
    }
    const reviews = own.filter(isReview);
    const kept = reviews.find((step) => step.id === phase.review_step_id) ?? reviews[0];
    const review = reviewStep(phase, kept, makeId);
    ordered.push(...own.filter((step) => !isReview(step)), review);
    return { ...phase, review_step_id: review.id };
  });
  const orphans = upcoming.filter((step) => !placed.has(step.id));
  return { phases, steps: [...plan.steps.filter(isDone), ...ordered, ...orphans] };
}

/** Null when every step's outline adds up to its minutes, else the first problem, naming the step. */
export function validateOutline(steps: readonly Pick<Step, "title" | "minutes" | "outline">[]): string | null {
  for (const step of steps) {
    const problem = outlineProblem(step.minutes, step.outline);
    if (problem) return `"${step.title}": ${problem}`;
  }
  return null;
}

function spreadDays(track: Track, perWeek: number): number[] {
  const n = Math.min(7, perWeek);
  if (n <= 0) return [];
  if (track === "practice") return PRACTICE_DAY_ORDER.slice(0, n).sort((a, b) => a - b);
  if (n >= 5) return EVERY_DAY.slice(0, n);
  if (n === 1) return [0];
  return Array.from({ length: n }, (_, i) => Math.round((i * 4) / (n - 1)));
}

/** The weekdays (0 Monday to 6 Sunday) the learner sits down for a track: the schedule's, else their sittings a week spread out. */
export function trackDays(track: Track, schedule: Schedule | null, commitments: Commitments): number[] {
  if (schedule) return (track === "practice" ? schedule.practice_days : schedule.study_days).map((day) => WEEKDAYS.indexOf(day)).sort((a, b) => a - b);
  return spreadDays(track, commitments[track]?.per_week ?? 0);
}

/** Where steps of a track go: its own days, else the other track's, else every day, so no step is ever left undated. */
function placementDays(track: Track, schedule: Schedule | null, commitments: Commitments): Set<number> {
  const own = trackDays(track, schedule, commitments);
  if (own.length) return new Set(own);
  const other = trackDays(track === "study" ? "practice" : "study", schedule, commitments);
  return new Set(other.length ? other : EVERY_DAY);
}

/** Planned minutes split by kind, weighted by each kind's sitting length when both are known, else by session count. */
function splitPlanned(planned: NonNullable<Phase["planned"]>, commitments: Commitments): Record<Track, number> {
  const byLength = commitments.study?.minutes && commitments.practice?.minutes;
  const study = planned.study_sessions * (byLength ? commitments.study!.minutes : 1);
  const practice = planned.practice_sessions * (byLength ? commitments.practice!.minutes : 1);
  if (study + practice === 0) return { study: 0, practice: 0 };
  const studyMinutes = Math.round((planned.minutes * study) / (study + practice));
  return { study: studyMinutes, practice: planned.minutes - studyMinutes };
}

interface Sitting {
  track: Track;
  minutes: number;
  step?: Step;
}

const sittingOf = (step: Step): Sitting => ({ track: trackOf(step.kind), minutes: step.minutes, step });

/** An unexpanded phase's planned sessions, interleaved a week's worth of study then a week's worth of practice. */
function plannedSittings(planned: NonNullable<Phase["planned"]>, schedule: Schedule | null, commitments: Commitments): Sitting[] {
  const split = splitPlanned(planned, commitments);
  const total = { study: planned.study_sessions, practice: planned.practice_sessions };
  const remaining = { ...total };
  const minutesOf = (track: Track, i: number) => Math.floor((split[track] * (i + 1)) / total[track]) - Math.floor((split[track] * i) / total[track]);
  const perWeek = { study: placementDays("study", schedule, commitments).size, practice: placementDays("practice", schedule, commitments).size };
  const sittings: Sitting[] = [];
  while (remaining.study + remaining.practice > 0) {
    for (const track of ["study", "practice"] as const) {
      const n = Math.min(perWeek[track], remaining[track]);
      for (let i = 0; i < n; i++) sittings.push({ track, minutes: minutesOf(track, total[track] - remaining[track] + i) });
      remaining[track] -= n;
    }
  }
  return sittings;
}

interface Placed {
  date: string;
  track: Track;
  minutes: number;
}

/**
 * Dates every upcoming step from max(start_date, today) over the learner's days, one sitting per day and track, packing
 * steps into a sitting while they fit its minutes. Steps keep their order and none is dated before the one ahead of it.
 * A review is study time but may sit on a practice day too, so a week that ends in practice can end its phase.
 * Done steps are never touched. No phase starts before its agreed first week, and a phase that runs past its agreed last
 * week pushes every later phase back by as many weeks. Weeks are worked out from the agreed ones every time, so a phase
 * pushed back returns once the phase before it catches up. Unexpanded phases take their planned sessions' room before
 * their review. Steps left behind in a closed phase stay in the course undated and take no room.
 */
export function scheduleCourse(plan: PlanFields, commitments: Commitments | null, today: string): PlanFields {
  return layOut(plan, commitments, today).plan;
}

/** scheduleCourse, along with every upcoming sitting it dated: steps and the planned sessions of unexpanded phases. */
function layOut(plan: PlanFields, commitments: Commitments | null, today: string): { plan: PlanFields; placed: Placed[] } {
  const mine = commitments ?? NO_COMMITMENTS;
  const from = later(plan.start_date, today);
  const days: Record<Track, Set<number>> = { study: placementDays("study", plan.schedule, mine), practice: placementDays("practice", plan.schedule, mine) };
  const reviewDays = new Set([...days.study, ...days.practice]);
  const used = new Map<string, number>();
  for (const step of plan.steps) {
    if (step.done_on === null || step.done_on < from) continue;
    const key = `${step.done_on}|${trackOf(step.kind)}`;
    used.set(key, (used.get(key) ?? 0) + step.minutes);
  }
  let earliest = from;
  const placed: Placed[] = [];
  const place = (sitting: Sitting): string => {
    const capacity = mine[sitting.track]?.minutes ?? 0;
    for (let date = earliest; ; date = addDays(date, 1)) {
      if (!(sitting.step && isReview(sitting.step) ? reviewDays : days[sitting.track]).has(mondayIndex(date))) continue;
      const key = `${date}|${sitting.track}`;
      const taken = used.get(key) ?? 0;
      if (taken === 0 || taken + sitting.minutes <= capacity) {
        used.set(key, taken + sitting.minutes);
        placed.push({ date, track: sitting.track, minutes: sitting.minutes });
        earliest = date;
        return date;
      }
    }
  };
  const weekOf = (date: string) => Math.floor(daysBetween(plan.start_date, date) / 7) + 1;
  const firstDay = (week: number) => addDays(plan.start_date, (week - 1) * 7);

  const upcoming = plan.steps.filter((step) => !isDone(step));
  const inPhase = new Set<string>();
  const ordered: Step[] = [];
  const dateOf = (step: Step): Step => ({ ...step, scheduled_date: place(sittingOf(step)) });
  let shift = 0;
  const phases = plan.phases.map((phase) => {
    const agreed = phase.agreed_weeks;
    const closed = isClosed(phase);
    const own = upcoming.filter((step) => step.phase_id === phase.id);
    for (const step of own) inPhase.add(step.id);
    if (closed) ordered.push(...own.map((step) => ({ ...step, scheduled_date: null })));
    const virtual = phase.planned && !closed ? plannedSittings(phase.planned, plan.schedule, mine) : [];
    if (closed || (!own.length && !virtual.length)) {
      const lastWork = plan.steps.filter((step) => step.phase_id === phase.id && isDone(step) && !isReview(step)).reduce((last, step) => later(last, step.done_on!), plan.start_date);
      const weekEnd = Math.max(phase.week_start, agreed.end + shift, weekOf(lastWork));
      shift = weekEnd - agreed.end;
      return { ...phase, week_end: weekEnd };
    }
    earliest = later(earliest, firstDay(agreed.start + shift));
    const sittings: Sitting[] = [
      ...own.filter((step) => !isReview(step)).map(sittingOf),
      ...virtual,
      ...own.filter(isReview).map(sittingOf),
    ];
    let first: string | null = null;
    for (const sitting of sittings) {
      const date = place(sitting);
      first ??= date;
      if (sitting.step) ordered.push({ ...sitting.step, scheduled_date: date });
    }
    if (phase.status === "planned") shift += Math.max(0, weekOf(first!) - (agreed.start + shift));
    const weekStart = agreed.start + shift;
    const plannedEnd = agreed.end + shift;
    const weekEnd = Math.max(plannedEnd, weekOf(earliest));
    shift += weekEnd - plannedEnd;
    return { ...phase, week_start: weekStart, week_end: weekEnd };
  });
  const orphans = upcoming.filter((step) => !inPhase.has(step.id)).map(dateOf);
  const steps = [...plan.steps.filter(isDone), ...ordered, ...orphans];
  const lastWeek = Math.max(plan.horizon_weeks ?? 0, ...phases.map((phase) => phase.week_end));
  const lastDated = steps.reduce<string | null>((last, step) => (step.scheduled_date && (!last || step.scheduled_date > last) ? step.scheduled_date : last), null);
  const end = lastWeek > 0 ? addDays(plan.start_date, lastWeek * 7 - 1) : null;
  const target_end_date = end && lastDated ? later(end, lastDated) : (end ?? lastDated ?? plan.target_end_date);
  return { plan: { ...plan, phases, steps, target_end_date }, placed };
}

function minutesByTrack(plan: Pick<PlanFields, "phases" | "steps">, commitments: Commitments): Record<Track, number> {
  const needed = { study: 0, practice: 0 };
  const closed = new Set(plan.phases.filter(isClosed).map((phase) => phase.id));
  for (const step of plan.steps) if (!isDone(step) && !closed.has(step.phase_id)) needed[trackOf(step.kind)] += step.minutes;
  for (const phase of plan.phases) {
    if (!phase.planned || closed.has(phase.id)) continue;
    const split = splitPlanned(phase.planned, commitments);
    needed.study += split.study;
    needed.practice += split.practice;
  }
  return needed;
}

/**
 * The time still ahead against the time the learner committed, from max(start_date, today) to the end of the course's
 * last week: the horizon when set, else the last phase's last week. Reviews count as study, and unexpanded phases count
 * their planned minutes. It fits only when the minutes add up and the schedule's last sitting lands by that end. Weeks
 * holding more of a kind than the learner committed that week are named, since a step longer than a sitting can do that
 * without the plan running late. Nothing is dropped to make a plan fit.
 */
export function checkFit(plan: PlanFields, commitments: Commitments | null, today: string): FitReport {
  const mine = commitments ?? NO_COMMITMENTS;
  const from = later(plan.start_date, today);
  const weekOf = (date: string) => Math.floor(daysBetween(plan.start_date, date) / 7) + 1;
  const datedWeeks = plan.steps.filter((step) => !isDone(step) && step.scheduled_date).map((step) => weekOf(step.scheduled_date!));
  const lastWeek = plan.horizon_weeks ?? (plan.phases.length ? Math.max(...plan.phases.map((phase) => phase.week_end)) : Math.max(1, ...datedWeeks));
  const end = addDays(plan.start_date, lastWeek * 7 - 1);
  const needed = minutesByTrack(plan, mine);

  const sittingDays = { study: new Set(trackDays("study", plan.schedule, mine)), practice: new Set(trackDays("practice", plan.schedule, mine)) };
  const available = { study: 0, practice: 0 };
  const committed = new Map<number, Record<Track, number>>();
  for (let date = from; date <= end; date = addDays(date, 1)) {
    const n = weekOf(date);
    const room = committed.get(n) ?? committed.set(n, { study: 0, practice: 0 }).get(n)!;
    for (const track of ["study", "practice"] as const) {
      if (!sittingDays[track].has(mondayIndex(date))) continue;
      available[track] += mine[track]?.minutes ?? 0;
      room[track] += mine[track]?.minutes ?? 0;
    }
  }

  let extraWeeks: number | null = 0;
  for (const track of ["study", "practice"] as const) {
    const short = needed[track] - available[track];
    if (short <= 0) continue;
    const weekly = sittingDays[track].size * (mine[track]?.minutes ?? 0);
    extraWeeks = weekly === 0 || extraWeeks === null ? null : Math.max(extraWeeks, Math.ceil(short / weekly));
  }
  const shortfall = Math.max(0, needed.study - available.study) + Math.max(0, needed.practice - available.practice);

  const weeks = new Map<number, FitWeek>();
  const week = (n: number) => weeks.get(n) ?? weeks.set(n, { week: n, study_minutes: 0, practice_minutes: 0 }).get(n)!;
  for (const sitting of layOut(plan, mine, today).placed) week(weekOf(sitting.date))[`${sitting.track}_minutes`] += sitting.minutes;
  const firstWeek = weekOf(from);
  const lastShown = Math.max(lastWeek, ...weeks.keys());
  const per_week = Array.from({ length: Math.max(0, lastShown - firstWeek + 1) }, (_, i) => week(firstWeek + i));

  const weeksPast = Math.max(0, lastShown - lastWeek);
  const overloaded_weeks = per_week
    .filter((w) => w.week <= lastWeek && (["study", "practice"] as const).some((track) => w[`${track}_minutes`] > (committed.get(w.week)?.[track] ?? 0)))
    .map((w) => w.week);

  return {
    fits: shortfall === 0 && weeksPast === 0,
    study: { needed: needed.study, available: available.study },
    practice: { needed: needed.practice, available: available.practice },
    shortfall_minutes: shortfall,
    extra_weeks_needed: shortfall === 0 ? weeksPast : extraWeeks,
    overloaded_weeks,
    per_week,
  };
}

/** A review logged as passed or moved on. Extended means another review is still to come. */
export const reviewLogged = (phase: Pick<Phase, "status">): boolean => CLOSED.includes(phase.status);
export const phaseStarted = (phase: Pick<Phase, "status">): boolean => phase.status !== "planned";
export const isExpanded = (phase: Pick<Phase, "planned">): boolean => phase.planned === null;

/** Starting phase N needs phase N-1's review logged. */
export const canStartPhase = (phases: readonly Pick<Phase, "status">[], index: number): boolean => index <= 0 || reviewLogged(phases[index - 1]);

/** Writing out phase N needs phase N-1 to have started. The first two phases are written out at creation. */
export const canExpandPhase = (phases: readonly Pick<Phase, "status">[], index: number): boolean => index <= 1 || phaseStarted(phases[index - 1]);

/** Whether a phase's steps can't be worked on yet because the phase before hasn't had its review logged. */
export function phaseLocked(phases: readonly Pick<Phase, "id" | "status">[], phaseId: string): boolean {
  const index = phases.findIndex((phase) => phase.id === phaseId);
  return index > 0 && !canStartPhase(phases, index);
}

/** The first phase whose review isn't logged yet. */
export const currentPhase = (course: Pick<Course, "phases">): Phase | null => course.phases.find((phase) => !reviewLogged(phase)) ?? null;

/** A step left behind in a phase that was passed or moved on from. */
export function inClosedPhase(course: Pick<Course, "phases">, step: Pick<Step, "phase_id">): boolean {
  const phase = course.phases.find((p) => p.id === step.phase_id);
  return phase !== undefined && reviewLogged(phase);
}

export const phaseStartDate = (course: Pick<Course, "start_date">, phase: Pick<Phase, "week_start">): string => addDays(course.start_date, (phase.week_start - 1) * 7);

/** The first unexpanded phase, when it starts within 7 days and its gate is open. */
export function expansionDue(course: Pick<Course, "phases" | "start_date">, today: string): ExpansionDue | null {
  const index = course.phases.findIndex((phase) => !isExpanded(phase));
  if (index < 0) return null;
  const phase = course.phases[index];
  const starts = phaseStartDate(course, phase);
  return daysBetween(today, starts) <= 7 && canExpandPhase(course.phases, index) ? { phase_id: phase.id, starts } : null;
}

/** The current phase's upcoming review, and whether it's the next step to do. */
function currentReview(course: Pick<Course, "phases" | "steps">): { phase: Phase; review: Step; next: boolean } | null {
  const phase = currentPhase(course);
  const review = phase ? course.steps.find((step) => step.id === phase.review_step_id && !isDone(step)) : undefined;
  if (!phase || !review) return null;
  const next = course.steps.find((step) => !isDone(step) && !inClosedPhase(course, step));
  return { phase, review, next: next?.id === review.id };
}

/** A phase review is due once it's the next step outside a closed phase. A due weekly check then joins it as one sitting. */
export function reviewDue(course: Pick<Course, "phases" | "steps">, today: string, weeklyDue: boolean): ReviewDue | null {
  const current = currentReview(course);
  if (current?.next) return { kind: weeklyDue ? "both" : "phase", phase_id: current.phase.id, step_id: current.review.id, date: current.review.scheduled_date ?? today };
  return weeklyDue ? { kind: "weekly", phase_id: null, step_id: null, date: today } : null;
}

/** A due weekly check waits for the phase review when the review is dated later the same ISO week, with sessions still before it. */
export function checkWaits(course: Pick<Course, "phases" | "steps">, today: string, weeklyDue: boolean): CheckWaits | null {
  const current = currentReview(course);
  const date = current?.review.scheduled_date;
  if (!weeklyDue || !current || current.next || !date || weekMonday(date) !== weekMonday(today)) return null;
  return { phase_id: current.phase.id, step_id: current.review.id, date };
}

/** Steps saved or sent without phases, in one active phase that covers every topic, with the course's success as its exit criterion. */
export function intoOnePhase(plan: PlanFields, course: { title: string; summary: string; success: string }, topicIds: readonly string[]): PlanFields {
  const phase = normalizePhase({
    id: newId("ph"),
    title: course.title,
    purpose: course.summary || course.success,
    week_start: 1,
    week_end: plan.horizon_weeks ?? 1,
    exit_criteria: course.success ? [course.success] : [],
    topic_ids: [...topicIds],
    status: "active",
  });
  return {
    ...plan,
    milestones: plan.milestones.map((milestone) => ({ ...milestone, id: milestone.id || newId("ms") })),
    phases: [phase],
    steps: plan.steps.map((step) => ({ ...step, phase_id: phase.id })),
  };
}

/** The next 7 days from today, each with its upcoming steps. Anything dated before today and not done shows today. */
export function weekAhead(course: Pick<Course, "steps">, today: string): WeekDay[] {
  const upcoming = course.steps.filter((step) => !isDone(step) && step.scheduled_date);
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(today, i);
    return { date, steps: upcoming.filter((step) => (i === 0 ? step.scheduled_date! <= date : step.scheduled_date === date)) };
  });
}
