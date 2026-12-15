import type { LearningStyle } from "@day32/instructions";
import { MAX_LEVEL, type Check, type Course, type Dream, type DreamChange, type History, type Reflection, type Session, type Step } from "../contract";
import { londonDate } from "../time";

const MAX_CHANGES_SHOWN = 5;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const stop = (value: string) => (/[.!?]$/.test(value) ? value : `${value}.`);
const sentence = (label: string, value: string) => (value ? ` ${label}: ${stop(value)}` : "");
const list = (label: string, values: string[]) => sentence(label, values.join("; "));

export function renderLevel(level: number | null): string {
  return level === null ? "not yet assessed" : `${level}/${MAX_LEVEL}`;
}

export function renderStep(step: Step): string {
  const topic = step.topic ? `, ${step.topic}` : "";
  const state = step.done_on ? `done ${step.done_on}` : "upcoming";
  return `${step.id}: ${step.title} (${step.kind}, ${step.minutes} min${topic}, ${state}).${step.detail ? ` ${stop(step.detail)}` : ""}`;
}

export function renderCourse(course: Course): string {
  const done = course.steps.filter((step) => step.done_on !== null);
  const upcoming = course.steps.filter((step) => step.done_on === null);
  const changes = course.changes.slice(-MAX_CHANGES_SHOWN);
  return [
    `# ${course.title} (${course.id})`,
    `Status: ${course.status}. Goal: ${course.goal_id}. Colour: ${course.colour}.${course.summary ? `\n${course.summary}` : ""}`,
    `Success looks like: ${stop(course.success || "not set")}\nNext action: ${stop(course.next_action || "not set")}`,
    `## Topics\n${
      course.topics
        .map((topic) => {
          const latest = topic.evidence.at(-1) ?? "";
          return `- ${topic.id}: ${topic.name}, level ${renderLevel(topic.level)}.${list("Needs", topic.prerequisites)}${list("Gaps", topic.gaps)}${sentence("Latest evidence", latest)}`;
        })
        .join("\n") || "No topics yet."
    }`,
    `## Milestones\n${course.milestones.map((milestone) => `- [${milestone.done ? "x" : " "}] ${milestone.title}`).join("\n") || "No milestones yet."}`,
    `## Steps\n${plural(done.length, "step")} done, ${upcoming.length} upcoming.${done.length ? `\nDone:\n${done.map((step) => `- ${renderStep(step)}`).join("\n")}` : ""}${
      upcoming.length ? `\nUpcoming:\n${upcoming.map((step) => `- ${renderStep(step)}`).join("\n")}` : ""
    }`,
    ...(course.notes ? [`## Notes\n${course.notes}`] : []),
    `## Changes\n${changes.map((change) => `- ${change.date}: ${change.reason}`).join("\n") || "None yet."}`,
    `Notes page: ${course.page}`,
  ].join("\n\n");
}

const renderValue = (value: unknown) => (value === null || value === undefined ? "nothing" : JSON.stringify(value));

function renderTarget(change: DreamChange): string {
  return change.target ? `${change.area} ${change.target} ${change.field}` : `${change.area} ${change.field}`;
}

function renderChange(change: DreamChange): string {
  const isNew = change.field === "new_topic" || change.area === "memory";
  const values = isNew ? `new -> ${renderValue(change.proposed)}` : `${renderValue(change.current)} -> ${renderValue(change.proposed)}`;
  return `- ${change.id} [${change.state}] ${renderTarget(change)}: ${values}.${sentence("Why", change.reason)}${sentence("Evidence", change.evidence)}`;
}

export function renderDream(dream: Dream): string {
  const course = dream.course_id ? ` on ${dream.course_id}` : "";
  const header = `Dream ${dream.id} (${dream.status}${course}, from reflection ${dream.reflection_id} on ${londonDate(dream.created_at)}).${dream.summary ? ` ${stop(dream.summary)}` : ""}`;
  return dream.changes.length ? `${header}\n${dream.changes.map(renderChange).join("\n")}` : `${header}\nNo changes proposed.`;
}

function renderSession(session: Session): string {
  const where = [session.course_id ? `on ${session.course_id}` : "", session.step_id ? `step ${session.step_id}` : ""].filter(Boolean).join(", ");
  return `- ${session.date} ${session.id}: ${session.kind}, ${session.minutes} min${where ? `, ${where}` : ""}. ${stop(session.summary)}${sentence("Learner notes", session.learner_notes)}${list("Topics", session.topic_ids)}`;
}

function renderCheck(check: Check): string {
  const results = check.results.map((result) => {
    const extras = [result.skipped ? `${result.skipped} skipped` : "", result.hints ? plural(result.hints, "hint") : ""].filter(Boolean).join(", ");
    return `  - ${result.topic} (${result.topic_id}): ${result.right}/${result.asked} right${extras ? `, ${extras}` : ""}.${list("Gaps", result.gaps)}${sentence("Notes", result.notes)}`;
  });
  return `- ${check.date} ${check.id}: ${check.kind} on ${check.course_id}.\n${results.join("\n")}`;
}

function renderReflection(reflection: Reflection): string {
  const course = reflection.course_id ? ` on ${reflection.course_id}` : "";
  return `- ${reflection.date} ${reflection.id}${course}: ${stop(reflection.summary)}${sentence("Learner said", reflection.learner_said)}${list("Requests", reflection.requests)}${list("Limits", reflection.limits)}${sentence("Next action", reflection.next_action)}${list("Checks", reflection.check_ids)}`;
}

export function renderHistory(history: History): string {
  const { from, to, sessions, checks, reflections } = history;
  if (!sessions.length && !checks.length && !reflections.length) return `No sessions, checks or reflections from ${from} to ${to}.`;
  const section = <T>(title: string, items: T[], render: (item: T) => string) => (items.length ? [`## ${title} (${items.length})\n${items.map(render).join("\n")}`] : []);
  return [
    `History from ${from} to ${to}, newest first.`,
    ...section("Sessions", sessions, renderSession),
    ...section("Checks", checks, renderCheck),
    ...section("Reflections", reflections, renderReflection),
  ].join("\n\n");
}

export function renderStyle(style: LearningStyle): string {
  return `${style.skill}\n\n${style.notice}`;
}
