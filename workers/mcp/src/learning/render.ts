import type { LearningStyle } from "@day32/instructions";
import { MAX_LEVEL, type Check, type Course, type Dream, type DreamChange, type History, type Phase, type PhaseReview, type Reflection, type Resource, type Session, type Step } from "../contract";
import { londonDate, shortDay } from "../time";
import { canStartPhase, currentPhase, isExpanded } from "./plan";

const MAX_CHANGES_SHOWN = 5;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const stop = (value: string) => (/[.!?]$/.test(value) ? value : `${value}.`);
const sentence = (label: string, value: string) => (value ? ` ${label}: ${stop(value)}` : "");
const list = (label: string, values: string[]) => sentence(label, values.join("; "));

export function renderLevel(level: number | null): string {
  return level === null ? "not yet assessed" : `${level}/${MAX_LEVEL}`;
}

const dated = (date: string) => `${shortDay(date).slice(0, 3)} ${date}`;

export function renderStep(step: Step): string {
  const topic = step.topic ? `, ${step.topic}` : "";
  const state = step.done_on ? `done ${step.done_on}` : step.scheduled_date ? `scheduled ${dated(step.scheduled_date)}` : "upcoming";
  return `${step.id}: ${step.title} (${step.kind}, ${step.minutes} min${topic}, ${state}).${step.detail ? ` ${stop(step.detail)}` : ""}`;
}

function renderResource(resource: Resource): string {
  const by = resource.author ? ` by ${resource.author}` : "";
  return `${resource.title}${by} (${resource.kind}${resource.url ? `, ${resource.url}` : ""})`;
}

/** Everything a written-out session holds beyond its one line, each part on its own indented line. */
export function renderStepDetail(step: Step): string {
  const quiz = step.quiz
    ? `${step.quiz.question_count} questions on ${step.quiz.topic_ids.join(", ") || "every topic in the phase"}. Pass at ${step.quiz.pass_rule.min_percent}%${step.quiz.pass_rule.every_topic ? " with every topic passing" : ""}`
    : "";
  return [
    ["Objectives", step.objectives.join("; ")],
    ["Outline", step.outline.map((part) => `${part.label} (${part.kind}, ${part.minutes} min)`).join("; ")],
    ["Resources", step.resources.map(renderResource).join("; ")],
    ["Output", step.output],
    ["Check question", step.check_question],
    ["Checklist", step.checklist.join("; ")],
    ["Quiz", quiz],
  ]
    .filter(([, value]) => value)
    .map(([label, value]) => `  ${label}: ${stop(value)}`)
    .join("\n");
}

const renderFullStep = (step: Step) => [`- ${renderStep(step)}`, renderStepDetail(step)].filter(Boolean).join("\n");

/** "Phase 2, Reading papers (ph_abc123def4)" */
export function phaseLabel(course: Pick<Course, "phases">, phaseId: string): string {
  const index = course.phases.findIndex((phase) => phase.id === phaseId);
  return index < 0 ? phaseId : `Phase ${index + 1}, ${course.phases[index].title} (${phaseId})`;
}

const weeks = (phase: Pick<Phase, "week_start" | "week_end">) => (phase.week_start === phase.week_end ? `week ${phase.week_start}` : `weeks ${phase.week_start} to ${phase.week_end}`);

const STATUS_TEXT: Record<Phase["status"], string> = {
  planned: "not started",
  active: "active",
  in_review: "in review",
  passed: "passed",
  extended: "extended after its review",
  moved_on: "moved on from",
};

/** "Phase 2 of 5: Reading papers (ph_abc123def4), weeks 3 to 5, active." and whether the next phase waits on its review. */
export function renderPhaseLine(course: Pick<Course, "phases">, phase: Phase): string {
  const index = course.phases.indexOf(phase);
  const next = course.phases[index + 1];
  const lock = next && !canStartPhase(course.phases, index + 1) ? ` Phase ${index + 2} stays locked until this phase's review is logged.` : "";
  return `Phase ${index + 1} of ${course.phases.length}: ${phase.title} (${phase.id}), ${weeks(phase)}, ${STATUS_TEXT[phase.status]}.${lock}`;
}

function renderReview(review: PhaseReview): string {
  const score = review.score === null ? "" : `, ${review.score}%`;
  return `${review.date} ${review.outcome}${score}${review.gaps.length ? `, gaps: ${review.gaps.join("; ")}` : ""}`;
}

function renderPhase(course: Course, phase: Phase, index: number): string {
  const topics = phase.topic_ids.map((id) => course.topics.find((topic) => topic.id === id)?.name ?? id);
  const milestone = phase.milestone_id ? course.milestones.find((m) => m.id === phase.milestone_id)?.title : undefined;
  const steps = course.steps.filter((step) => step.phase_id === phase.id);
  const review = steps.find((step) => step.id === phase.review_step_id && step.done_on === null);
  const now = currentPhase(course)?.id === phase.id ? ", you are here" : "";
  const locked = canStartPhase(course.phases, index) ? "" : ` Locked until phase ${index}'s review is logged.`;
  const planned = phase.planned
    ? `Not written out yet: ${plural(phase.planned.study_sessions, "study session")} and ${plural(phase.planned.practice_sessions, "practice session")}, ${phase.planned.minutes} min in all.`
    : "";
  const body = [
    `### Phase ${index + 1}: ${phase.title} (${phase.id}), ${weeks(phase)}, ${STATUS_TEXT[phase.status]}${now}.${locked}`,
    phase.purpose ? `Purpose: ${stop(phase.purpose)}` : "",
    phase.description ? stop(phase.description) : "",
    phase.exit_criteria.length ? `Exit criteria: ${stop(phase.exit_criteria.join("; "))}` : "",
    topics.length ? `Topics: ${topics.join(", ")}.` : "",
    milestone ? `Milestone: ${stop(milestone)}` : "",
    review ? `Review: ${review.id}, ${review.scheduled_date ? dated(review.scheduled_date) : "not dated yet"}, ${review.minutes} min, required.` : "",
    phase.reviews.length ? `Reviews so far: ${phase.reviews.map(renderReview).join("; ")}.` : "",
    phase.carried_gaps.length ? `Gaps carried forward: ${stop(phase.carried_gaps.join("; "))}` : "",
    planned,
    isExpanded(phase) || steps.some((step) => step.kind !== "review") ? `Sessions:\n${steps.map(renderFullStep).join("\n")}` : "",
  ];
  return body.filter(Boolean).join("\n");
}

function renderTimeline(course: Course): string {
  const schedule = course.schedule
    ? ` Study on ${course.schedule.study_days.join(", ") || "no set days"}, practice on ${course.schedule.practice_days.join(", ") || "no set days"}.`
    : "";
  const horizon = course.horizon_weeks ? `, ${plural(course.horizon_weeks, "week")}` : "";
  return `## Timeline\nStarts ${dated(course.start_date)}, ends ${course.target_end_date ? dated(course.target_end_date) : "with no end date yet"}${horizon}.${schedule}`;
}

function renderSteps(course: Course): string {
  const phased = new Set(course.phases.map((phase) => phase.id));
  const loose = course.steps.filter((step) => !phased.has(step.phase_id));
  if (course.phases.length && !loose.length) return "";
  const done = loose.filter((step) => step.done_on !== null);
  const upcoming = loose.filter((step) => step.done_on === null);
  return `## ${course.phases.length ? "Steps outside any phase" : "Steps"}\n${plural(done.length, "step")} done, ${upcoming.length} upcoming.${done.length ? `\nDone:\n${done.map((step) => `- ${renderStep(step)}`).join("\n")}` : ""}${
    upcoming.length ? `\nUpcoming:\n${upcoming.map(renderFullStep).join("\n")}` : ""
  }`;
}

export function renderCourse(course: Course): string {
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
    ...(course.phases.length ? [renderTimeline(course), `## Phases\n${course.phases.map((phase, i) => renderPhase(course, phase, i)).join("\n\n")}`] : []),
    renderSteps(course),
    ...(course.notes ? [`## Notes\n${course.notes}`] : []),
    `## Changes\n${changes.map((change) => `- ${change.date}: ${change.reason}`).join("\n") || "None yet."}`,
    `Notes page: ${course.page}`,
  ]
    .filter(Boolean)
    .join("\n\n");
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
