import type { Course, Phase, PhaseReview, ReviewDue, Step, WeekDay } from "../src/contract";
import { addDays, shortDay } from "../src/time";

export const h = (value: unknown): string =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const icon = (path: string) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
const TICK = icon(`<path d="M5 12.5l4.5 4.5L19 7.5"/>`);
const OPEN = icon(`<circle cx="12" cy="12" r="7"/>`);
const AGAIN = icon(`<path d="M18.5 9A7 7 0 1 0 19 13"/><path d="M19 4.5V9h-4.5"/>`);
const ONWARD = icon(`<path d="M5 12h13"/><path d="M13 7l5 5-5 5"/>`);
const LOCK = icon(`<rect x="5.5" y="11" width="13" height="8.5" rx="1"/><path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3"/>`);

export const stateWord = (svg: string, word: string): string => `<span class="state">${svg}${h(word)}</span>`;
export const done = (word: string): string => stateWord(TICK, word);
export const notYet = (word = "Not yet"): string => stateWord(OPEN, word);

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
const isWebLink = (url: string | undefined): url is string => !!url && /^https?:\/\//i.test(url);

export function dayLabel(date: string, today: string): string {
  const gap = daysBetween(today, date);
  if (gap === 0) return "Today";
  if (gap === 1) return "Tomorrow";
  return shortDay(date);
}

const phaseStart = (course: Course, phase: Phase) => addDays(course.start_date, (phase.week_start - 1) * 7);
const phaseEnd = (course: Course, phase: Phase) => addDays(course.start_date, phase.week_end * 7 - 1);
const isClosed = (phase: Phase) => phase.status === "passed" || phase.status === "moved_on";
const weekRange = (phase: Phase) => (phase.week_start === phase.week_end ? `Week ${phase.week_start}` : `Weeks ${phase.week_start} to ${phase.week_end}`);

export const courseWeeks = (course: Course): number => Math.max(course.horizon_weeks ?? 0, ...course.phases.map((phase) => phase.week_end));
export const courseWeek = (course: Course, today: string): number => Math.floor(daysBetween(course.start_date, today) / 7) + 1;
export const currentPhase = (course: Course): Phase | undefined => course.phases.find((phase) => !isClosed(phase));

function kindWord(step: Step): string {
  if (step.kind === "review") return "Phase review";
  return step.kind === "practice" ? "Practice" : "Study";
}

function stepWhen(step: Step, today: string): string {
  if (step.done_on) return `Done ${dayLabel(step.done_on, today)}`;
  return step.scheduled_date ? dayLabel(step.scheduled_date, today) : "Not dated yet";
}

function quizText(step: Step): string {
  if (!step.quiz) return "";
  const rule = step.quiz.pass_rule;
  return `${plural(step.quiz.question_count, "question")} on ${plural(step.quiz.topic_ids.length, "topic")}. Pass at ${rule.min_percent}%${rule.every_topic ? ", with every topic passing" : ""}.`;
}

const part = (label: string, body: string) => (body ? `<div class="part"><h4 class="label">${h(label)}</h4>${body}</div>` : "");
const bullets = (items: string[]) => (items.length ? `<ul class="bullets">${items.map((item) => `<li>${h(item)}</li>`).join("")}</ul>` : "");

/** What a session holds: objectives, the timed outline, resources, what they'll make, the check question and the checklist. */
export function renderSessionBody(step: Step): string {
  const outline = step.outline.length
    ? `<ol class="outline">${step.outline.map((p) => `<li><span>${h(p.label)}</span><span class="num muted">${p.minutes} min</span></li>`).join("")}</ol>`
    : "";
  const resources = step.resources.length
    ? `<ul class="resources">${step.resources
        .map((r) => {
          const title = isWebLink(r.url) ? `<a href="${h(r.url)}" target="_blank" rel="noopener noreferrer" data-act="link" data-url="${h(r.url)}">${h(r.title)}</a>` : h(r.title);
          const about = [r.author, r.kind].filter(Boolean).join(", ");
          return `<li>${title}${about ? ` <span class="muted small">${h(about)}</span>` : ""}</li>`;
        })
        .join("")}</ul>`
    : "";
  const checklist = step.checklist.length ? `<ul class="checklist">${step.checklist.map((item) => `<li>${OPEN}<span>${h(item)}</span></li>`).join("")}</ul>` : "";
  return [
    step.detail ? `<p>${h(step.detail)}</p>` : "",
    part("By the end you can", bullets(step.objectives)),
    part("The plan", outline),
    part("The quiz", step.quiz ? `<p>${h(quizText(step))}</p>` : ""),
    part("Read or watch", resources),
    part("You'll come away with", step.output ? `<p>${h(step.output)}</p>` : ""),
    part("Check yourself", step.check_question ? `<p>${h(step.check_question)}</p>` : ""),
    part("Checklist", checklist),
  ].join("");
}

/** A session as a card that opens to show everything in it. */
export function renderSession(step: Step, today: string): string {
  const doneMark = step.done_on ? `${TICK}` : "";
  const label = `${stepWhen(step, today)}. ${kindWord(step)}, ${step.minutes} min`;
  const body = renderSessionBody(step);
  return `<li><details class="session${step.done_on ? " done" : ""}${step.kind === "review" ? " review" : ""}" id="${h(step.id)}">
    <summary><span class="label">${doneMark}${h(label)}</span><span class="title">${h(step.title)}</span></summary>
    ${body ? `<div class="session-body">${body}</div>` : ""}</details></li>`;
}

function renderCheckpoint(review: PhaseReview, today: string): string {
  const score = review.score === null ? "" : `, ${review.score}%`;
  const word = review.outcome === "passed" ? stateWord(TICK, `Passed${score}`) : review.outcome === "extended" ? stateWord(AGAIN, `Extended${score}`) : stateWord(ONWARD, `Moved on${score}`);
  const gaps = review.gaps.length ? `<p class="small muted">Gaps: ${h(review.gaps.join("; "))}</p>` : "";
  return `<li class="checkpoint"><p><span class="label">Review, ${h(dayLabel(review.date, today))}</span>${word}</p>${gaps}</li>`;
}

function upcomingCheckpoint(course: Course, phase: Phase, today: string, due: ReviewDue | null): string {
  if (isClosed(phase)) return "";
  const step = course.steps.find((s) => s.id === phase.review_step_id && s.done_on === null);
  if (!step) return "";
  const when = step.scheduled_date ? dayLabel(step.scheduled_date, today) : "not dated yet";
  const isDue = due !== null && due.phase_id === phase.id;
  const word = isDue ? stateWord(OPEN, due.kind === "both" ? "Due, with your weekly check" : "Due") : stateWord(OPEN, "Coming up");
  return `<li class="checkpoint${isDue ? " due" : ""}"><p><span class="label">Review, ${h(when)}, ${step.minutes} min</span>${word}</p></li>`;
}

function phaseState(phase: Phase, locked: boolean, now: boolean): string {
  if (phase.status === "passed") return done("Passed");
  if (phase.status === "moved_on") return stateWord(ONWARD, "Moved on");
  if (locked) return stateWord(LOCK, "Opens after the review before it");
  if (phase.status === "extended") return stateWord(AGAIN, "Extended, catching up");
  if (phase.status === "in_review") return notYet("In review");
  return now ? notYet("In progress") : notYet("Coming up");
}

function phaseSessions(course: Course, phase: Phase, now: boolean, today: string): string {
  if (phase.planned) {
    const { study_sessions, practice_sessions } = phase.planned;
    return `<p class="small muted">${h(plural(study_sessions + practice_sessions, "session"))} planned. Pearl writes them out the week before.</p>`;
  }
  const steps = course.steps.filter((step) => step.phase_id === phase.id && step.kind !== "review");
  if (!steps.length) return "";
  const list = `<ol class="sessions">${steps.map((step) => renderSession(step, today)).join("")}</ol>`;
  return now ? list : `<details class="more"><summary>${h(plural(steps.length, "session"))}</summary>${list}</details>`;
}

/** Every phase in order, where the learner is, and each review as a checkpoint between phases. */
export function renderPhases(course: Course, today: string, due: ReviewDue | null): string {
  if (!course.phases.length) return "";
  const current = currentPhase(course);
  const items = course.phases.map((phase, i) => {
    const now = phase.id === current?.id;
    const locked = i > 0 && !isClosed(course.phases[i - 1]);
    const cls = isClosed(phase) ? "done" : now ? "now" : "later";
    const marker = isClosed(phase) ? TICK : String(i + 1);
    const criteria = !isClosed(phase) && phase.exit_criteria.length ? part("To pass this phase", bullets(phase.exit_criteria)) : "";
    const reviews = phase.reviews.map((review) => renderCheckpoint(review, today)).join("") + upcomingCheckpoint(course, phase, today, due);
    return `<li class="${cls}"${now ? ` aria-current="step"` : ""}>
      <span class="marker num" aria-hidden="true">${marker}</span>
      <h3 class="name">${h(phase.title)}${now ? ` <span class="tag">Now</span>` : ""}</h3>
      <p class="label">${weekRange(phase)}, ${h(shortDay(phaseStart(course, phase)))} to ${h(shortDay(phaseEnd(course, phase)))}</p>
      ${phase.purpose ? `<p class="small">${h(phase.purpose)}</p>` : ""}
      <p class="label">${phaseState(phase, locked, now)}</p>
      ${criteria}
      ${phaseSessions(course, phase, now, today)}
      ${reviews ? `<ol class="checkpoints">${reviews}</ol>` : ""}
      ${phase.carried_gaps.length ? `<p class="small muted">Carried forward: ${h(phase.carried_gaps.join("; "))}</p>` : ""}
    </li>`;
  });
  return `<section aria-labelledby="phases-h"><h2 id="phases-h">Phases</h2>${renderTrack(course, today)}<ol class="phases">${items.join("")}</ol></section>`;
}

/** The whole course as one bar split by phase, filled up to today, with the week it's in. */
export function renderTrack(course: Course, today: string): string {
  const weeks = courseWeeks(course);
  const week = courseWeek(course, today);
  const segments = course.phases.map((phase) => {
    const span = phase.week_end - phase.week_start + 1;
    const elapsed = isClosed(phase) ? 1 : Math.min(1, Math.max(0, (daysBetween(phaseStart(course, phase), today) + 1) / (span * 7)));
    return `<span style="flex-grow:${span}"><i style="width:${Math.round(elapsed * 100)}%"></i></span>`;
  });
  const where = week < 1 ? `Starts ${shortDay(course.start_date)}` : week > weeks ? `Past week ${weeks}` : `Week ${week} of ${weeks}`;
  const end = course.target_end_date ? `, ending ${shortDay(course.target_end_date)}` : "";
  return `<p class="label">${h(where)}${h(end)}</p><div class="phase-track" aria-hidden="true">${segments.join("")}</div>`;
}

/** The next 7 days, each with its sessions. */
export function renderWeek(week: WeekDay[], today: string): string {
  if (!week.length || !week.some((day) => day.steps.length)) return "";
  const days = week.map((day) => {
    const sessions = day.steps.length
      ? `<ul>${day.steps.map((step) => `<li><span>${h(step.title)}</span> <span class="small muted">${h(kindWord(step).toLowerCase())}, ${step.minutes} min</span></li>`).join("")}</ul>`
      : `<p class="small muted">Nothing planned</p>`;
    const isToday = day.date === today;
    return `<li class="day${isToday ? " today" : ""}"><p class="label">${isToday ? `<strong>Today</strong> ` : ""}<time datetime="${h(day.date)}">${h(shortDay(day.date))}</time></p>${sessions}</li>`;
  });
  return `<section aria-labelledby="week-h"><h2 id="week-h">This week</h2><ol class="week">${days.join("")}</ol></section>`;
}

/** Today's session laid open, or why there isn't one yet. */
export function renderTodayStep(course: Course, step: Step | null, today: string, nowTag: boolean, action = ""): string {
  if (!step) {
    const phase = currentPhase(course);
    if (!phase?.planned) return "";
    return `<section aria-labelledby="today-h"><h2 id="today-h">Today</h2><div class="exercise"><p>${h(phase.title)} isn't written out yet. Ask Pearl in the chat to plan its sessions.</p></div></section>`;
  }
  const review = step.kind === "review" ? `<p>Quiz on every topic in this phase, a short reflection, then you decide together: pass, extend or move on. Start it in the chat.</p>` : "";
  const lines = [
    `<p class="label">${h(stepWhen(step, today))}. ${h(kindWord(step))}, ${step.minutes} min</p>`,
    `<h3 class="name">${h(step.title)}${nowTag ? ` <span class="tag">Now</span>` : ""}</h3>`,
    review,
    renderSessionBody(step),
  ];
  return `<section aria-labelledby="today-h"><h2 id="today-h">Today</h2><div class="exercise">${lines.join("")}${action}</div></section>`;
}
