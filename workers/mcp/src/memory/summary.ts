import { DEFAULT_STYLE_ID, findStyle } from "@day32/instructions";
import { brainError, isBrainError, type BrainError, type BrainSummary, type CheckWaits, type Commitment, type Course, type ExpansionDue, type Profile, type ReviewDue, type ScreenState, type Step, type StyleRef, type WeekDay } from "../contract";
import { activeCourse, getCourse, listCourses, todayStep } from "../learning/courses";
import { getLesson, listLessons, openLesson } from "../learning/lessons";
import { pendingDreams, queuedDreams } from "../learning/dreams";
import { getGoal, newestActiveGoal } from "../learning/goals";
import { commitmentText, getProfile } from "../learning/profile";
import { checkWaits, currentPhase, expansionDue, isExpanded, reviewDue, weekAhead } from "../learning/plan";
import { checkDue, lastReflectionDate } from "../learning/reflections";
import { daysBetween } from "../learning/json";
import { phaseLabel, renderDream, renderPhaseLine, renderStep } from "../learning/render";
import { londonDate, londonTime, longDay, shortDay } from "../time";
import { rememberedLines } from "./remember";
import { listPages } from "./vault";

export const MAX_SUMMARY_PAGES = 50;
export const MAX_SUMMARY_REMEMBERED = 40;

interface Due {
  check_due: boolean;
  check_waits: CheckWaits | null;
  review_due: ReviewDue | null;
  expansion_due: ExpansionDue | null;
  week: WeekDay[];
}

/** What's due on a course, read the same way by open_pearl and the screen. */
function dueOn(sql: SqlStorage, course: Course, today: string): Due {
  const weekly = checkDue(sql, course, today);
  const check_waits = checkWaits(course, today, weekly);
  const review_due = reviewDue(course, today, weekly && check_waits === null);
  const check_due = review_due?.kind === "weekly";
  return { check_due, check_waits, review_due, expansion_due: expansionDue(course, today), week: weekAhead(course, today) };
}

const NOTHING_DUE = { check_waits: null, review_due: null, expansion_due: null, week: [] };

function styleRef(profile: Profile | null): StyleRef {
  const id = profile?.active_style ?? DEFAULT_STYLE_ID;
  return { id, title: findStyle(id)?.title ?? id };
}

export function buildSummary(sql: SqlStorage, now: Date): BrainSummary {
  const today = londonDate(now);
  const pages = listPages(sql);
  const profile = getProfile(sql);
  const course = activeCourse(sql);
  const due = course ? dueOn(sql, course, today) : { ...NOTHING_DUE, check_due: checkDue(sql, null, today) };
  const open = course && openLesson(sql, course.id);
  return {
    ...(open ? { open_lesson: open } : {}),
    today,
    time: londonTime(now),
    page_count: pages.length,
    pages: pages.slice(0, MAX_SUMMARY_PAGES),
    remembered: rememberedLines(sql).slice(-MAX_SUMMARY_REMEMBERED),
    profile,
    goal: (course && getGoal(sql, course.goal_id)) ?? newestActiveGoal(sql),
    course,
    courses: listCourses(sql),
    today_step: course ? todayStep(course) : null,
    style: styleRef(profile),
    check_due: due.check_due,
    check_waits: due.check_waits,
    review_due: due.review_due,
    expansion_due: due.expansion_due,
    week: due.week,
    last_reflection: course ? lastReflectionDate(sql, course.id) : null,
    dreams: pendingDreams(sql),
    dream_queued: queuedDreams(sql).length > 0,
  };
}

/** What the course screen shows: the given course, or the active one. */
export function buildScreenState(sql: SqlStorage, now: Date, courseId?: string, lessonId?: string): ScreenState | BrainError {
  if (lessonId && !courseId) {
    const lesson = getLesson(sql, lessonId);
    if (isBrainError(lesson)) return lesson;
    courseId = lesson.course_id;
  }
  const course = courseId === undefined ? activeCourse(sql) : getCourse(sql, courseId);
  if (courseId !== undefined && !course) return brainError("course_not_found", `No course with id ${courseId}.`);
  const today = londonDate(now);
  const { review_due, week } = course ? dueOn(sql, course, today) : NOTHING_DUE;
  const lessons = course ? listLessons(sql, course.id, lessonId) : [];
  if (lessonId && !lessons.some((lesson) => lesson.id === lessonId)) return brainError("lesson_not_found", "Choose a page from this course.");
  return {
    today,
    course,
    today_step: course ? todayStep(course) : null,
    style: styleRef(getProfile(sql)),
    dreams: pendingDreams(sql),
    review_due,
    week,
    ...(lessons.length ? { lessons } : {}),
    ...(lessonId ? { lesson_id: lessonId } : {}),
  };
}

const commitment = (label: string, c: Commitment | null) => (c ? `${label}: ${commitmentText(c)}` : "");
const listed = (label: string, items: string[]) => (items.length ? `${label}: ${items.join(", ")}` : "");

function renderProfile(profile: Profile | null): string {
  if (!profile) return "No profile yet.";
  const parts = [
    profile.level ? `Level: ${profile.level}` : "",
    listed("Interests", profile.interests),
    commitment("Study", profile.study),
    commitment("Practice", profile.practice),
    listed("Learning styles", profile.styles),
    listed("Preferences", profile.preferences),
  ].filter(Boolean);
  return `Profile:\n${parts.map((part) => `- ${part}`).join("\n") || "- Nothing filled in yet"}`;
}

function renderNoStep(course: Course): string {
  const phase = currentPhase(course);
  if (phase && !isExpanded(phase)) return `${phaseLabel(course, phase.id)} isn't written out yet. Write out its sessions with brain.expandPhase before the next session.`;
  return course.phases.length && !phase ? "Every phase has had its review. Time to plan what's next." : "Every step is done. Time to plan what's next.";
}

function renderToday(step: Step): string {
  const review = step.kind === "review" ? " It's the phase review, so run it with the reflect skill, not as a lesson." : "";
  return `Today's step: ${renderStep(step)}${review}`;
}

function renderCourseSection({ course, today_step, courses, today }: BrainSummary): string {
  const others = courses.filter((line) => line.id !== course?.id);
  const otherLines = others.length ? `\nOther courses:\n${others.map((line) => `- ${line.id}: ${line.title} (${line.status})`).join("\n")}` : "";
  if (!course) return `No active course yet.${otherLines}`;
  const done = course.steps.filter((step) => step.done_on !== null).length;
  const phase = currentPhase(course);
  const lines = [
    `Active course: ${course.title} (${course.id}), ${done} of ${course.steps.length} steps done.${renderTimeline(course, today)} Next action: ${course.next_action || "not set"}`,
    phase ? `Current phase: ${renderPhaseLine(course, phase)}` : "",
    today_step ? renderToday(today_step) : renderNoStep(course),
  ];
  return `${lines.filter(Boolean).join("\n")}${otherLines}`;
}

function renderTimeline(course: Course, today: string): string {
  if (!course.phases.length) return "";
  const weeks = Math.max(course.horizon_weeks ?? 0, ...course.phases.map((phase) => phase.week_end));
  const week = Math.floor(daysBetween(course.start_date, today) / 7) + 1;
  const position = week < 1 ? `Starts ${shortDay(course.start_date)}` : week > weeks ? `Past its ${weeks} weeks` : `Week ${week} of ${weeks}`;
  return ` ${position}, ${course.start_date} to ${course.target_end_date ?? "no end date yet"}.`;
}

function renderDue({ course, review_due, check_due, check_waits }: BrainSummary): string {
  if (check_waits) {
    const phase = course ? phaseLabel(course, check_waits.phase_id) : "the current phase";
    return `A weekly check is due, but the review of ${phase} (step ${check_waits.step_id}) is dated ${shortDay(check_waits.date)}, the same week, with sessions still to do before it. Carry on with today's step and hold the check for that review, as one sitting.`;
  }
  if (!review_due) return check_due ? "A weekly check is due." : "";
  if (review_due.kind === "weekly") return "A weekly check is due.";
  const phase = course && review_due.phase_id ? phaseLabel(course, review_due.phase_id) : "the current phase";
  const due = `A phase review is due for ${phase} (step ${review_due.step_id}, ${shortDay(review_due.date)}).`;
  if (review_due.kind === "both") return `${due} A weekly check is due the same week, so make them one sitting: one quiz on every topic in the phase, one reflection, then the decision.`;
  return `${due} Run it with the reflect skill: a quiz on every topic in the phase, a short reflection, then the decision.`;
}

function renderExpansion({ course, expansion_due, today }: BrainSummary): string {
  if (!course || !expansion_due) return "";
  const when = expansion_due.starts < today ? `was due to start ${shortDay(expansion_due.starts)}` : `starts ${shortDay(expansion_due.starts)}`;
  return `${phaseLabel(course, expansion_due.phase_id)} ${when} and isn't written out yet. Offer to write out its sessions with brain.expandPhase.`;
}

function renderWeek({ course, week, today }: BrainSummary): string {
  if (!course || !week.length) return "";
  const days = week.filter((day) => day.steps.length);
  if (!days.length) return "Nothing is dated in the next 7 days.";
  const line = (day: WeekDay) => `- ${shortDay(day.date)}${day.date === today ? " (today)" : ""}: ${day.steps.map((step) => `${step.id} ${step.title} (${step.kind}, ${step.minutes} min)`).join("; ")}`;
  return `Next 7 days:\n${days.map(line).join("\n")}`;
}

export function renderSummary(summary: BrainSummary): string {
  const { today, time, page_count, pages, remembered, goal, style, last_reflection, dreams, dream_queued } = summary;
  const shown = pages.length < page_count ? ` (the newest ${pages.length} of ${page_count})` : "";
  const reflection = [renderDue(summary), last_reflection ? `Last reflection: ${last_reflection}.` : ""].filter(Boolean).join(" ");
  const dreamText = [dreams.length ? `Dream proposals waiting for the learner:\n${dreams.map(renderDream).join("\n\n")}` : "", dream_queued ? "A dream pass is still running." : ""].filter(Boolean).join("\n\n");
  return [
    `It's ${time} on ${longDay(today)}, UK time.`,
    renderProfile(summary.profile),
    goal ? `Goal (${goal.id}): ${goal.x} -> ${goal.y}` : "No goal yet.",
    renderCourseSection(summary),
    renderWeek(summary),
    renderExpansion(summary),
    summary.open_lesson ? `Open lesson: ${summary.open_lesson.id}, step ${summary.open_lesson.step_id}, revision ${summary.open_lesson.revision}.` : "",
    `Style: ${style.title} (${style.id}).`,
    reflection,
    dreamText,
    pages.length ? `Pages${shown}:\n${pages.map(({ path, title, summary }) => `- ${path}: ${title}${summary ? `. ${summary}` : ""}`).join("\n")}` : "No pages yet.",
    remembered.length ? `Remembered:\n${remembered.map((line) => `- ${line}`).join("\n")}` : "Nothing remembered yet.",
  ]
    .filter(Boolean)
    .join("\n\n");
}
