import { brainError, type BrainError, type Check, type ClosePhaseInput, type ClosePhaseResult, type Course, type ExpandPhaseInput, type Phase, type PhaseReview, type Session } from "../contract";
import { newId } from "../ids";
import { londonDate } from "../time";
import { getCheck } from "./checks";
import { activeCourse, commitmentsOf, finishPlan, fitProblem, getCourse, logChange, newStep, planOf, savePlan, stretchHorizon } from "./courses";
import { canExpandPhase, isExpanded, markDone, phaseLocked, reviewLogged } from "./plan";
import { getReflection } from "./reflections";
import { insertSession } from "./sessions";

function findPhase(course: Course, phaseId: string): { phase: Phase; index: number } | BrainError {
  const index = course.phases.findIndex((phase) => phase.id === phaseId);
  if (index < 0) return brainError("invalid_input", `No phase ${phaseId} in ${course.title}.`);
  return { phase: course.phases[index], index };
}

/** Writes out a phase's sessions once its gate is open, adds its review if missing and reschedules the course. */
export function expandPhase(sql: SqlStorage, input: ExpandPhaseInput, now: Date): Course | BrainError {
  const course = getCourse(sql, input.course_id);
  if (!course) return brainError("course_not_found", `No course with id ${input.course_id}.`);
  const found = findPhase(course, input.phase_id);
  if ("error" in found) return found;
  const { phase, index } = found;
  if (isExpanded(phase)) return brainError("invalid_input", `"${phase.title}" is already written out. Change its sessions with brain.updateCourse.`);
  if (!canExpandPhase(course.phases, index))
    return brainError("phase_locked", `"${phase.title}" is written out once "${course.phases[index - 1].title}" has started, after the review of the phase before it.`);

  const steps = [...course.steps, ...input.steps.map((step) => newStep(step, phase.id))];
  const phases = course.phases.map((p) => (p.id === phase.id ? { ...p, planned: null } : p));
  const today = londonDate(now);
  const commitments = commitmentsOf(sql);
  const plan = finishPlan({ ...planOf(course), phases, steps }, commitments, today);
  if ("error" in plan) return plan;
  const before = finishPlan(planOf(course), commitments, today);
  const unfit = fitProblem(plan, commitments, today, input.allow_overrun, "error" in before ? undefined : before);
  if (unfit) return unfit;
  savePlan(sql, course.id, input.allow_overrun ? stretchHorizon(plan) : plan, now);
  logChange(sql, course, `Wrote out "${phase.title}"`, now);
  return getCourse(sql, course.id)!;
}

/** Percent right on the phase's topics, and whether it meets the pass rule: every topic asked, each at the minimum when every_topic. */
function scoreQuiz(check: Check, phase: Phase, minPercent: number, everyTopic: boolean): { score: number; passes: boolean; missing: string[] } {
  const results = check.results.filter((result) => phase.topic_ids.includes(result.topic_id));
  const asked = results.reduce((sum, result) => sum + result.asked, 0);
  const right = results.reduce((sum, result) => sum + result.right, 0);
  const score = asked ? Math.round((100 * right) / asked) : 0;
  const missing = phase.topic_ids.filter((id) => !results.some((result) => result.topic_id === id && result.asked > 0));
  const topicsPass = !everyTopic || results.every((result) => result.asked === 0 || (100 * result.right) / result.asked >= minPercent);
  return { score, passes: missing.length === 0 && score >= minPercent && topicsPass, missing };
}

function phaseCheck(sql: SqlStorage, course: Course, phase: Phase, checkId: string): Check | BrainError {
  const check = getCheck(sql, checkId);
  if (!check || check.course_id !== course.id) return brainError("check_not_found", `No check ${checkId} on ${course.title}.`);
  if (check.phase_id !== phase.id) return brainError("invalid_input", `Check ${checkId} isn't this phase's quiz. Record the quiz with brain.recordCheck({ kind: "quiz", phase_id: "${phase.id}", ... }).`);
  return check;
}

/** Logs a phase's review as passed, extended or moved on, marks the review step done and writes its study session. */
export function closePhase(sql: SqlStorage, input: ClosePhaseInput, now: Date): ClosePhaseResult | BrainError {
  const course = input.course_id === undefined ? activeCourse(sql) : getCourse(sql, input.course_id);
  if (!course) return brainError("course_not_found", input.course_id === undefined ? "No course yet. Plan one first." : `No course with id ${input.course_id}.`);
  const found = findPhase(course, input.phase_id);
  if ("error" in found) return found;
  const { phase, index } = found;
  if (reviewLogged(phase)) return brainError("invalid_input", `"${phase.title}" is already closed (${phase.status.replace("_", " ")}).`);
  if (phaseLocked(course.phases, phase.id)) return brainError("phase_locked", `"${phase.title}" hasn't started: log the review of "${course.phases[index - 1].title}" first.`);
  const review = course.steps.find((step) => step.id === phase.review_step_id && step.done_on === null);
  if (!review?.quiz) return brainError("step_not_found", `"${phase.title}" has no review waiting.`);

  const check = input.check_id === undefined ? null : phaseCheck(sql, course, phase, input.check_id);
  if (check && "error" in check) return check;
  const result = check ? scoreQuiz(check, phase, review.quiz.pass_rule.min_percent, review.quiz.pass_rule.every_topic) : null;
  if (input.reflection_id !== undefined) {
    const reflection = getReflection(sql, input.reflection_id);
    if (!reflection || reflection.course_id !== course.id) return brainError("invalid_input", `No reflection ${input.reflection_id} on ${course.title}. Save the review's reflection with brain.reflect first.`);
  }
  if (input.outcome === "passed") {
    if (result!.missing.length) {
      const names = result!.missing.map((id) => course.topics.find((topic) => topic.id === id)?.name ?? id);
      return brainError("invalid_input", `The quiz didn't cover every topic in "${phase.title}": ${names.join(", ")} still need questions. Quiz them and record it before passing.`);
    }
    if (!result!.passes)
      return brainError("invalid_input", `The quiz scored ${result!.score}% and the pass rule is ${review.quiz.pass_rule.min_percent}%${review.quiz.pass_rule.every_topic ? " on every topic" : ""}. Extend the phase with catch-up sessions, or move on if the learner chooses to.`);
  }

  const today = londonDate(now);
  const gaps = input.gaps ?? [];
  const entry: PhaseReview = { date: today, outcome: input.outcome, check_id: check?.id ?? null, reflection_id: input.reflection_id ?? null, score: result?.score ?? null, gaps };
  const status = input.outcome;
  let phases = course.phases.map((p) => (p.id === phase.id ? { ...p, status, reviews: [...p.reviews, entry] } : p));
  if (input.outcome === "moved_on" && gaps.length && phases[index + 1]) phases = phases.map((p, i) => (i === index + 1 ? { ...p, carried_gaps: [...p.carried_gaps, ...gaps] } : p));
  const done = course.steps.map((step) => (step.id === review.id ? markDone(step, today) : step));
  const steps = [...done.filter((step) => step.done_on !== null), ...done.filter((step) => step.done_on === null), ...(input.catch_up ?? []).map((step) => newStep(step, phase.id))];
  const milestones = input.outcome === "passed" && phase.milestone_id ? course.milestones.map((m) => (m.id === phase.milestone_id ? { ...m, done: true } : m)) : course.milestones;

  const plan = finishPlan({ ...planOf(course), milestones, phases, steps }, commitmentsOf(sql), today);
  if ("error" in plan) return plan;
  const session: Session = {
    id: newId("se"),
    course_id: course.id,
    step_id: review.id,
    date: today,
    kind: "study",
    minutes: input.minutes ?? review.minutes,
    summary: reviewSummary(phase, input, result?.score ?? null, gaps),
    learner_notes: "",
    topic_ids: phase.topic_ids.filter((id) => course.topics.some((topic) => topic.id === id)),
    created_at: now.toISOString(),
  };
  insertSession(sql, session);
  savePlan(sql, course.id, input.outcome === "extended" ? stretchHorizon(plan) : plan, now);
  logChange(sql, course, session.summary, now);
  const saved = getCourse(sql, course.id)!;
  return { course: saved, phase: saved.phases.find((p) => p.id === phase.id)!, session };
}

function reviewSummary(phase: Phase, input: ClosePhaseInput, score: number | null, gaps: string[]): string {
  const scored = score === null ? "" : ` with ${score}% on the quiz`;
  const gapText = gaps.length ? ` Gaps: ${gaps.join("; ")}.` : "";
  switch (input.outcome) {
    case "passed":
      return `Passed the review of "${phase.title}"${scored}.${gapText}`;
    case "extended":
      return `Extended "${phase.title}"${scored}: ${input.catch_up!.length} catch-up session${input.catch_up!.length === 1 ? "" : "s"} and a fresh review.${gapText}`;
    case "moved_on":
      return `Moved on from "${phase.title}"${scored}, by the learner's choice.${gaps.length ? ` Gaps carried forward: ${gaps.join("; ")}.` : ""}`;
  }
}
