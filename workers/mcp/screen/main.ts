import { App } from "@modelcontextprotocol/ext-apps";
import { CONNECTOR_NAME, SCREEN_TOOL_NAMES } from "@day32/instructions";
import type { Course, CourseColour, Dream, DreamChange, ScreenState, Step, Topic } from "../src/contract";
import deciding from "../../../brand/illustrations/deciding.svg";
import kneading from "../../../brand/illustrations/kneading.svg";
import planting from "../../../brand/illustrations/planting.svg";
import reading from "../../../brand/illustrations/reading.svg";
import talking from "../../../brand/illustrations/talking.svg";

interface CallResult {
  isError?: boolean;
  content?: { type: string; text?: string }[];
  structuredContent?: Record<string, unknown>;
}

const DRAWINGS: Record<CourseColour, string> = { clay: kneading, moss: planting, indigo: reading, ochre: deciding, plum: talking };
const MAX_LEVEL = 5;
const TRY_AGAIN = "That didn't work. Try again in a moment.";

const FIELD_LABELS: Record<string, string> = {
  "profile.level": "Your level",
  "profile.interests": "Interests",
  "profile.styles": "How you like to learn",
  "profile.active_style": "Teaching style",
  "profile.preferences": "Preferences",
  "profile.study": "Study time",
  "profile.practice": "Practice time",
  "goal.x": "Where you are",
  "goal.y": "Where you want to be",
  "goal.motivation": "Why it matters",
  "course.title": "Course title",
  "course.summary": "Course summary",
  "course.success": "What done looks like",
  "course.notes": "Course notes",
  "course.next_action": "Next action",
  "course.milestones": "Milestones",
  "course.steps": "Upcoming steps",
  "course.new_topic": "A new topic",
  "topic.name": "Topic name",
  "topic.prerequisites": "What it builds on",
  "topic.gaps": "Gaps",
  "memory.fact": "Something to remember",
};

const state = {
  screen: null as ScreenState | null,
  busy: false,
  failed: "",
};

const root = document.getElementById("root")!;
const app = new App({ name: `${CONNECTOR_NAME} course`, version: "0.1.0" }, {}, { autoResize: true });

const h = (value: unknown) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const TICK = `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;
const OPEN = `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7"/></svg>`;
const done = (word: string) => `<span class="state">${TICK}${h(word)}</span>`;
const notYet = (word = "Not yet") => `<span class="state">${OPEN}${h(word)}</span>`;

const resultText = (result: CallResult) => (result.content ?? []).map((part) => part.text ?? "").join("\n").trim();

async function call(name: string, args: Record<string, unknown>): Promise<CallResult> {
  const result = (await app.callServerTool({ name, arguments: args })) as CallResult;
  if (result.isError) throw new Error(resultText(result) || TRY_AGAIN);
  return result;
}

const isScreenState = (value: unknown): value is ScreenState =>
  typeof value === "object" && value !== null && typeof (value as ScreenState).today === "string" && Array.isArray((value as ScreenState).dreams);

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function formatValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "Nothing yet";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return value.length ? value.map(formatValue).join("; ") : "Nothing yet";
  if (typeof value === "object") {
    const item = value as Record<string, unknown>;
    if (typeof item.minutes === "number" && typeof item.per_week === "number") return `${item.minutes} min, ${plural(item.per_week, "time")} a week`;
    if (typeof item.title === "string") return typeof item.minutes === "number" ? `${item.title} (${item.minutes} min)` : item.title;
    if (typeof item.name === "string") return item.name;
    if (typeof item.fact === "string") return item.fact;
  }
  return JSON.stringify(value);
}

function focusTopic(course: Course, step: Step | null): Topic | undefined {
  const wanted = step?.topic.trim().toLowerCase();
  return wanted ? course.topics.find((topic) => topic.name.trim().toLowerCase() === wanted) : undefined;
}

function renderLevel(level: number | null): string {
  const bar = `<span class="bar" aria-hidden="true">${Array.from({ length: MAX_LEVEL }, (_, i) => `<i${level !== null && i < level ? ` class="on"` : ""}></i>`).join("")}</span>`;
  return `<p class="level label">${level === null ? "Not yet assessed" : `Level ${level} of ${MAX_LEVEL}`}${bar}</p>`;
}

function renderMap(course: Course, focus: Topic | undefined): string {
  if (!course.topics.length) return "";
  const rows = [...course.topics]
    .sort((a, b) => a.position - b.position)
    .map((topic, i) => {
      const now = topic.id === focus?.id;
      const name = now ? `<strong>${h(topic.name)}</strong><span class="tag">Now</span>` : `<span>${h(topic.name)}</span>`;
      return `<li${now ? ` class="now" aria-current="step"` : ""}><span class="n num">${i + 1}</span><div><p class="name">${name}</p>${renderLevel(topic.level)}</div></li>`;
    });
  return `<section class="map" aria-labelledby="map-h"><h2 id="map-h">Contents</h2><ol>${rows.join("")}</ol></section>`;
}

function renderMilestones(course: Course): string {
  if (!course.milestones.length) return "";
  const rows = course.milestones.map((m) => `<li><span>${h(m.title)}</span>${m.done ? done("Done") : notYet()}</li>`);
  return `<section aria-labelledby="ms-h"><h2 id="ms-h">Milestones</h2><ul class="milestones">${rows.join("")}</ul></section>`;
}

function renderToday(step: Step | null, focus: Topic | undefined): string {
  if (!step) return "";
  const kind = step.kind === "practice" ? "Practice" : "Study";
  const lines = [
    `<p class="label">${kind}, ${step.minutes} min</p>`,
    `<h3 class="name">${h(step.title)}${focus ? "" : ` <span class="tag">Now</span>`}</h3>`,
    step.detail ? `<p>${h(step.detail)}</p>` : "",
  ];
  return `<section aria-labelledby="today-h"><h2 id="today-h">Today</h2><div class="exercise">${lines.join("")}</div></section>`;
}

function changeLabel(change: DreamChange, course: Course | null): string {
  const label = FIELD_LABELS[`${change.area}.${change.field}`] ?? change.field;
  if (change.area !== "topic") return label;
  const topic = course?.topics.find((t) => t.id === change.target);
  return topic ? `${label}: ${topic.name}` : label;
}

function renderChange(dream: Dream, change: DreamChange, course: Course | null): string {
  const decided = change.state === "accepted" ? done("Accepted") : change.state === "dismissed" ? notYet("Dismissed") : "";
  const isNew = change.field === "new_topic" || change.area === "memory";
  const values = isNew
    ? `<div class="proposed"><span class="label">Proposed</span><p>${h(formatValue(change.proposed))}</p></div>`
    : `<div><span class="label">Current</span><p>${h(formatValue(change.current))}</p></div><div class="proposed"><span class="label">Proposed</span><p>${h(formatValue(change.proposed))}</p></div>`;
  const actions =
    change.state === "pending"
      ? `<div class="row"><button class="quiet" data-act="confirm" data-dream="${h(dream.id)}" data-change="${h(change.id)}" ${state.busy ? "disabled" : ""}>Accept</button><button class="quiet" data-act="dismiss" data-dream="${h(dream.id)}" data-change="${h(change.id)}" ${state.busy ? "disabled" : ""}>Dismiss</button></div>`
      : `<p class="label">${decided}</p>`;
  return `<li class="change"><h3>${h(changeLabel(change, course))}</h3><div class="values">${values}</div><p class="reason">${h(change.reason)}</p>${actions}</li>`;
}

function renderDream(dream: Dream, course: Course | null): string {
  const pending = dream.changes.filter((change) => change.state === "pending");
  const all =
    pending.length > 1
      ? `<div class="row"><button class="quiet" data-act="confirm" data-dream="${h(dream.id)}" ${state.busy ? "disabled" : ""}>Accept all</button><button class="quiet" data-act="dismiss" data-dream="${h(dream.id)}" ${state.busy ? "disabled" : ""}>Dismiss all</button></div>`
      : "";
  return `<section class="dream" aria-label="Suggested changes">
    <p>${h(dream.summary || "After your last reflection, here's what could change. Nothing changes until you accept it.")}</p>
    <ul>${dream.changes.map((change) => renderChange(dream, change, course)).join("")}</ul>${all}</section>`;
}

function renderDreams(screen: ScreenState): string {
  if (!screen.dreams.length) return "";
  return `<h2>Suggested changes</h2><p class="label">Nothing changes until you accept it.</p>${screen.dreams.map((dream) => renderDream(dream, screen.course)).join("")}`;
}

function renderNext(text: string): string {
  if (!text) return "";
  if (app.getHostCapabilities()?.message) return `<button class="next" data-act="next" ${state.busy ? "disabled" : ""}>${h(text)}</button>`;
  return `<p class="next-text">${h(text)}</p>`;
}

function renderCourse(screen: ScreenState, course: Course): string {
  const focus = focusTopic(course, screen.today_step);
  const stepsDone = course.steps.filter((step) => step.done_on !== null).length;
  const progress = course.steps.length ? `<p class="label">${stepsDone} of ${plural(course.steps.length, "step")} done</p>` : "";
  return `<figure class="drawing">${DRAWINGS[course.colour] ?? kneading}</figure>
    <h1>${h(course.title)}</h1>
    ${course.summary ? `<p class="summary">${h(course.summary)}</p>` : ""}
    ${progress}
    ${renderMap(course, focus)}
    ${renderToday(screen.today_step, focus)}
    ${renderMilestones(course)}
    ${renderDreams(screen)}
    ${renderNext(course.next_action)}`;
}

function renderEmpty(screen: ScreenState): string {
  return `<figure class="drawing">${kneading}</figure>
    <h1>No course yet</h1>
    <p class="summary">You don't need to know what's wrong yet. Tell me what feels off, or where you'd like to get to, and we'll plan a course together.</p>
    ${renderDreams(screen)}
    ${renderNext("Help me plan a course")}`;
}

function render(): void {
  const screen = state.screen;
  if (!screen) {
    if (state.failed) root.innerHTML = `<h1>Couldn't open your course</h1><p class="summary" role="alert">${h(state.failed)}</p><div class="foot"><button class="quiet" data-act="refresh" ${state.busy ? "disabled" : ""}>Try again</button></div>`;
    return;
  }
  document.documentElement.dataset.course = screen.course?.colour ?? "clay";
  const body = screen.course ? renderCourse(screen, screen.course) : renderEmpty(screen);
  const alert = state.failed ? `<p class="alert" role="alert">${h(state.failed)}</p>` : "";
  root.innerHTML = `${body}${alert}
    <div class="foot"><p class="label">${h(screen.style.title)} style</p><button class="quiet" data-act="refresh" ${state.busy ? "disabled" : ""}>${state.busy ? "Refreshing…" : "Refresh"}</button></div>`;
}

async function run(task: () => Promise<void>): Promise<void> {
  if (state.busy) return;
  state.busy = true;
  state.failed = "";
  render();
  try {
    await task();
  } catch (error) {
    state.failed = error instanceof Error && error.message ? error.message : TRY_AGAIN;
  } finally {
    state.busy = false;
    render();
  }
}

const courseArgs = () => (state.screen?.course ? { course_id: state.screen.course.id } : {});

function show(result: CallResult): void {
  if (isScreenState(result.structuredContent)) state.screen = result.structuredContent;
}

const refresh = () => run(async () => show(await call(SCREEN_TOOL_NAMES.refresh, courseArgs())));

function decide(action: "confirm" | "dismiss", dreamId: string, changeId: string | undefined): Promise<void> {
  return run(async () => {
    const tool = action === "confirm" ? SCREEN_TOOL_NAMES.confirmDream : SCREEN_TOOL_NAMES.dismissDream;
    const result = await call(tool, { dream_id: dreamId, ...(changeId ? { change_ids: [changeId] } : {}), ...courseArgs() });
    show(result);
    if (app.getHostCapabilities()?.updateModelContext) {
      const what = `${action === "confirm" ? "accepted" : "dismissed"} ${changeId ? `change ${changeId}` : "every pending change"} of dream ${dreamId}`;
      await app.updateModelContext({ content: [{ type: "text", text: `On the ${CONNECTOR_NAME} screen, the learner ${what}.\n\n${resultText(result)}` }] }).catch(() => {});
    }
  });
}

function next(): Promise<void> {
  const text = state.screen?.course?.next_action || "Help me plan a course";
  return run(async () => {
    const sent = await app.sendMessage({ role: "user", content: [{ type: "text", text }] });
    if (sent.isError) throw new Error("The chat didn't take that. Type it in the chat instead.");
  });
}

root.addEventListener("click", (event) => {
  const el = (event.target as HTMLElement).closest<HTMLElement>("[data-act]");
  if (!el) return;
  const { act, dream = "", change } = el.dataset;
  if (act === "refresh") void refresh();
  else if (act === "next") void next();
  else if ((act === "confirm" || act === "dismiss") && dream) void decide(act, dream, change);
});

let gotResult = false;
app.ontoolresult = (result) => {
  const first = !gotResult;
  gotResult = true;
  if (result.isError || !isScreenState(result.structuredContent)) {
    root.innerHTML = `<h1>Couldn't open your course</h1><p class="summary">${h(resultText(result as CallResult) || "Ask for it again in the chat.")}</p>`;
    return;
  }
  state.screen = result.structuredContent;
  render();
  // An old message replays the result it was sent with, so fetch what's saved now.
  if (first)
    void call(SCREEN_TOOL_NAMES.refresh, courseArgs())
      .then((fresh) => {
        if (state.busy) return;
        show(fresh);
        render();
      })
      .catch(() => {});
};
app.ontoolcancelled = () => {
  if (!state.screen) root.innerHTML = `<h1>Cancelled</h1><p class="summary">Ask for your course again in the chat.</p>`;
};
app.onhostcontextchanged = () => render();

app.connect().then(
  () => {
    // Opened from a pin or the side panel there may be no tool result to draw, so it loads its own.
    setTimeout(() => {
      if (!gotResult) void refresh();
    }, 1500);
  },
  () => {
    root.innerHTML = `<h1>This page needs the chat</h1><p class="summary">Open it from Claude or ChatGPT with the ${h(CONNECTOR_NAME)} connector.</p>`;
  },
);
