import type { Course, Phase } from "../../workers/mcp/src/contract";
import { shortCourse, thirteenWeekCourse } from "./courses";
import { Learner, plannedLearner, setClock, stepsOf, work } from "./harness";

/** Saturday of week one, when the short course's first phase has only its review left. */
export const WEEK_ONE_SATURDAY = "2026-12-26";

/** Setup that later checks depend on, failing with a message that says which part of it is missing. */
export function withPhases(course: Course, count: number): Course {
  if (course.phases.length !== count) throw new Error(`Setup: createCourse saved ${course.phases.length} phases, expected ${count}.`);
  if (!course.steps.some((step) => step.done_on === null)) throw new Error("Setup: the course has no upcoming steps.");
  return course;
}

export async function newShortCourse(): Promise<{ learner: Learner; course: Course }> {
  const { learner, goalId } = await plannedLearner();
  return { learner, course: withPhases(await learner.must("createCourse", shortCourse(goalId)), 3) };
}

export async function newThirteenWeekCourse(): Promise<{ learner: Learner; course: Course }> {
  const { learner, goalId } = await plannedLearner();
  return { learner, course: withPhases(await learner.must("createCourse", thirteenWeekCourse(goalId)), 4) };
}

/** Logs every study and practice step of a phase, each on its scheduled date or today if that's later than today. */
export async function finishPhaseWork(learner: Learner, course: Course, phase: Phase, today: string): Promise<Course> {
  for (const step of work(stepsOf(course, phase)).filter((s) => s.done_on === null)) {
    const date = step.scheduled_date && step.scheduled_date <= today ? step.scheduled_date : today;
    await learner.must("logSession", { course_id: course.id, step_id: step.id, date, kind: step.kind, minutes: step.minutes, summary: `Fake: did ${step.title}` });
  }
  return learner.course(course.id);
}

/** The short course seen on Saturday of week one, with phase 1's work done and only its review left. */
export async function shortCourseAtReview(): Promise<{ learner: Learner; course: Course; phase: Phase }> {
  const { learner, course } = await newShortCourse();
  setClock(`${WEEK_ONE_SATURDAY}T18:00:00Z`);
  const finished = await finishPhaseWork(learner, course, course.phases[0], WEEK_ONE_SATURDAY);
  return { learner, course: finished, phase: finished.phases[0] };
}

/** A phase quiz on the given phase, `right` out of 5 for each of its topics in turn. */
export async function phaseQuiz(learner: Learner, course: Course, phase: Phase, right: number[]): Promise<string> {
  const results = phase.topic_ids.map((topic_id, i) => ({ topic_id, asked: 5, right: right[i] ?? right[right.length - 1] }));
  const quiz = await learner.must("recordCheck", { course_id: course.id, kind: "quiz", phase_id: phase.id, results });
  return quiz.id;
}

export async function reflection(learner: Learner, course: Course): Promise<string> {
  const saved = await learner.must("reflect", { course_id: course.id, summary: "Fake reflection on the phase review", learner_said: "Fake: that went fine" });
  return saved.reflection.id;
}

/** One sitting: quiz, reflection and a passed review. */
export async function passPhase(learner: Learner, course: Course, phase: Phase): Promise<{ check_id: string; reflection_id: string; result: any }> {
  const check_id = await phaseQuiz(learner, course, phase, [4, 5]);
  const reflection_id = await reflection(learner, course);
  const result = await learner.must("closePhase", { course_id: course.id, phase_id: phase.id, outcome: "passed", check_id, reflection_id });
  return { check_id, reflection_id, result };
}

export async function moveOn(learner: Learner, course: Course, phase: Phase, gaps: string[]): Promise<any> {
  return learner.must("closePhase", { course_id: course.id, phase_id: phase.id, outcome: "moved_on", gaps });
}
