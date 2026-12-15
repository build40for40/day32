import { DEFAULT_STYLE_ID, findStyle } from "@day32/instructions";
import { brainError, isBrainError, type BrainError, type BrainSummary, type Commitment, type Profile, type ScreenState, type StyleRef } from "../contract";
import { activeCourse, getCourse, listCourses, todayStep } from "../learning/courses";
import { getLesson, listLessons, openLesson } from "../learning/lessons";
import { pendingDreams, queuedDreams } from "../learning/dreams";
import { getGoal, newestActiveGoal } from "../learning/goals";
import { commitmentText, getProfile } from "../learning/profile";
import { checkDue, lastReflectionDate } from "../learning/reflections";
import { renderDream, renderStep } from "../learning/render";
import { londonDate, londonTime, longDay } from "../time";
import { rememberedLines } from "./remember";
import { listPages } from "./vault";

export const MAX_SUMMARY_PAGES = 50;
export const MAX_SUMMARY_REMEMBERED = 40;

function styleRef(profile: Profile | null): StyleRef {
  const id = profile?.active_style ?? DEFAULT_STYLE_ID;
  return { id, title: findStyle(id)?.title ?? id };
}

export function buildSummary(sql: SqlStorage, now: Date): BrainSummary {
  const today = londonDate(now);
  const pages = listPages(sql);
  const profile = getProfile(sql);
  const course = activeCourse(sql);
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
    check_due: checkDue(sql, course, today),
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
  const lessons = course ? listLessons(sql, course.id, lessonId) : [];
  if (lessonId && !lessons.some((lesson) => lesson.id === lessonId)) return brainError("lesson_not_found", "Choose a page from this course.");
  return {
    today: londonDate(now), course, today_step: course ? todayStep(course) : null, style: styleRef(getProfile(sql)), dreams: pendingDreams(sql),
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

function renderCourseSection({ course, today_step, courses }: BrainSummary): string {
  const others = courses.filter((line) => line.id !== course?.id);
  const otherLines = others.length ? `\nOther courses:\n${others.map((line) => `- ${line.id}: ${line.title} (${line.status})`).join("\n")}` : "";
  if (!course) return `No active course yet.${otherLines}`;
  const done = course.steps.filter((step) => step.done_on !== null).length;
  const step = today_step ? `Today's step: ${renderStep(today_step)}` : "Every step is done. Time to plan what's next.";
  return `Active course: ${course.title} (${course.id}), ${done} of ${course.steps.length} steps done. Next action: ${course.next_action || "not set"}\n${step}${otherLines}`;
}

export function renderSummary(summary: BrainSummary): string {
  const { today, time, page_count, pages, remembered, goal, style, check_due, last_reflection, dreams, dream_queued } = summary;
  const shown = pages.length < page_count ? ` (the newest ${pages.length} of ${page_count})` : "";
  const reflection = [check_due ? "A weekly check is due." : "", last_reflection ? `Last reflection: ${last_reflection}.` : ""].filter(Boolean).join(" ");
  const dreamText = [dreams.length ? `Dream proposals waiting for the learner:\n${dreams.map(renderDream).join("\n\n")}` : "", dream_queued ? "A dream pass is still running." : ""].filter(Boolean).join("\n\n");
  return [
    `It's ${time} on ${longDay(today)}, UK time.`,
    renderProfile(summary.profile),
    goal ? `Goal (${goal.id}): ${goal.x} -> ${goal.y}` : "No goal yet.",
    renderCourseSection(summary),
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
