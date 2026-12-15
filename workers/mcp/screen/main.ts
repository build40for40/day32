import { App } from "@modelcontextprotocol/ext-apps";
import { CONNECTOR_NAME, SCREEN_TOOL_NAMES } from "@day32/instructions";
import type { Course, CourseColour, Dream, DreamChange, Lesson, ScreenState, Step, Topic } from "../src/contract";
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
  selected: "",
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

const pages = () => state.screen?.lessons ?? [];
const selected = () => pages().find((page) => page.id === state.selected);

function pageLink(page: Lesson): string {
  const when = new Date(page.created_at).toLocaleDateString("en-GB", { dateStyle: "medium", timeZone: "Europe/London" });
  return `<button class="link page-link" data-act="page" data-id="${h(page.id)}">
    <span><strong>${h(page.title)}</strong><span class="label">${h(when)} · ${page.finished_at ? "Finished" : "In progress"}</span></span></button>`;
}

function startButton(step: Step, primary = false): string {
  const open = pages().find((page) => page.step_id === step.id && !page.finished_at);
  const label = open ? "Resume lesson" : "Start lesson";
  return `<button class="${primary ? "next" : "link"}" data-act="${open ? "resume" : "start"}"
    data-id="${h(open?.id ?? step.id)}" ${state.busy ? "disabled" : ""}>${label}</button>`;
}

function renderMap(course: Course, focus: Topic | undefined): string {
  const rows = [...course.topics]
    .sort((a, b) => a.position - b.position)
    .map((topic, i) => {
      const now = topic.id === focus?.id;
      const name = now ? `<strong>${h(topic.name)}</strong><span class="tag">Now</span>` : `<span>${h(topic.name)}</span>`;
      const linked = pages().filter((page) => page.topic_id === topic.id);
      const nextStep = course.steps.find((step) => !step.done_on && focusTopic(course, step)?.id === topic.id);
      const start = nextStep && !now && !linked.some((page) => page.step_id === nextStep.id && !page.finished_at) ? startButton(nextStep) : "";
      return `<li${now ? ` class="now" aria-current="step"` : ""}><span class="n num">${i + 1}</span><div><p class="name">${name}</p>${renderLevel(topic.level)}${linked.map(pageLink).join("")}${start}</div></li>`;
    });
  const other = pages().filter((page) => !course.topics.some((topic) => topic.id === page.topic_id));
  if (!rows.length && !other.length) return "";
  return `<section class="map" aria-labelledby="map-h"><h2 id="map-h">Contents</h2><ol>${rows.join("")}</ol>
    ${other.length ? `<h3 class="summary">Course pages</h3>${other.map(pageLink).join("")}` : ""}</section>`;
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
  return `<section aria-labelledby="today-h"><h2 id="today-h">Today</h2><div class="exercise">${lines.join("")}${startButton(step, true)}</div></section>`;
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
  const progress = course.steps.length ? `<div class="track" aria-hidden="true"><span style="width:${100 * stepsDone / course.steps.length}%"></span></div>
    <p class="label num">${stepsDone} of ${plural(course.steps.length, "step")} done · ${plural(pages().length, "lesson page")}</p>` : "";
  return `${cover(course, "Curriculum", course.title)}
    ${course.summary ? `<p class="summary">${h(course.summary)}</p>` : ""}
    ${course.success ? `<p class="goal">${h(course.success)}</p>` : ""}
    ${progress}
    ${renderToday(screen.today_step, focus)}
    ${renderMap(course, focus)}
    ${renderMilestones(course)}
    ${renderDreams(screen)}
    ${screen.today_step ? (course.next_action ? `<p class="summary">${h(course.next_action)}</p>` : "") : renderNext(course.next_action)}`;
}

function cover(course: Course, label: string, title: string): string {
  return `<header class="cover"><figure class="drawing">${DRAWINGS[course.colour] ?? kneading}</figure>
    <div><p class="label">${h(label)}</p><h1>${h(title)}</h1></div></header>`;
}

// A draft belongs to one page. Never replace it with a poll or a concurrent edit.
let draft: { id: string; text: string; base: string } | undefined;
let saving = false;
let saveError = "";
let timer: number | undefined;
const conflict = () => !!draft && draft.base !== selected()?.learner_notes;

function renderReferences(page: Lesson): string {
  const items = (page.references ?? []).flatMap((ref) => {
    let url: URL;
    try { url = new URL(ref.url); } catch { return []; }
    if (url.protocol !== "https:" || url.username || url.password) return [];
    const type = ref.kind === "source" ? "Source" : ref.kind === "video" ? "Watch" : "Read";
    return [`<li><a href="${h(url.href)}" target="_blank" rel="noopener noreferrer">${h(ref.title)}</a>
      <p class="label">${type} · ${h(url.hostname)}</p><p>${h(ref.reason)}</p></li>`];
  });
  return `<details class="references"><summary>References &amp; further learning${items.length ? " (" + items.length + ")" : ""}</summary>
    ${items.length ? "<ul>" + items.join("") + "</ul>" : "<p>Ask Pearl for a source, an article or a short video about this lesson.</p>"}
    <p role="status"></p></details>`;
}

root.addEventListener("click", (event) => {
  const link = (event.target as HTMLElement).closest<HTMLAnchorElement>(".references a");
  if (!link || !app.getHostCapabilities()?.openLinks) return;
  event.preventDefault();
  const fallback = () => {
    const status = root.querySelector(".references [role=status]");
    if (status) status.textContent = "Copy this link into your browser. " + link.href;
  };
  void app.openLink({ url: link.href }).then((result) => { if (result.isError) fallback(); }, fallback);
});

function renderLesson(course: Course, page: Lesson): string {
  const topic = course.topics.find((item) => item.id === page.topic_id);
  const step = course.steps.find((item) => item.id === page.step_id);
  const status = page.finished_at ? "Finished" : "In progress";
  const actions = app.getHostCapabilities()?.message
    ? `<button class="quiet" data-act="finish">Finish lesson</button>`
    : "";
  return `<button class="link" data-act="back">‹ Back to curriculum</button>
    ${cover(course, (topic?.name ?? course.title) + " · " + status, page.title)}
    ${step ? `<p class="summary label">${step.kind === "practice" ? "Practice" : "Study"} · ${step.minutes} min</p>` : ""}
    ${page.content || step?.detail ? `<div class="exercise sheet">${h(page.content || step?.detail)}</div>` : ""}
    ${page.summary ? `<h2>Lesson summary</h2><p class="sheet summary">${h(page.summary)}</p>` : ""}
    ${page.finished_at ? "" : '<p class="summary"><strong>Answer in chat.</strong></p>'}
    <details class="notes" data-page="${h(page.id)}"><summary>My notes${page.learner_notes ? "" : " (optional)"}</summary>
    <label for="notes" class="label">What would you like to remember?</label>
    <p class="label" id="hint">Pearl can read saved notes. Writing here won’t send a chat message.</p>
    <textarea id="notes" rows="6" maxlength="12000" aria-describedby="hint" placeholder="A thought to keep…"></textarea>
    <p role="status" class="label" id="save"></p><div id="resolve"></div>
    </details>
    ${renderReferences(page)}
    <div class="row">${page.finished_at ? (step ? `<button class="primary" data-act="start" data-id="${h(step.id)}">Start another lesson</button>` : "") : actions}</div>`;
}

function updateSave(): void {
  const status = document.getElementById("save");
  const resolve = document.getElementById("resolve");
  if (!status || !resolve) return;
  const notes = root.querySelector<HTMLDetailsElement>(".notes");
  const different = conflict();
  if (notes) {
    if (different || saveError) notes.open = true;
    const summary = notes.querySelector("summary")!;
    summary.textContent = draft || saving ? "My notes · Saving…" : selected()?.learner_notes ? "My notes" : "My notes (optional)";
    if (different || saveError) summary.textContent = "My notes · Check your changes";
  }
  status.textContent = saving ? "Saving…" : different ? "Your notes changed elsewhere. Your draft is still here." :
    saveError || (draft ? "Unsaved changes" : "Up to date");
  resolve.innerHTML = saving ? "" : different ? `<div class="exercise"><strong>Saved version</strong><p class="sheet">${h(selected()?.learner_notes)}</p></div>
    <div class="row"><button class="quiet" data-act="mine">Replace with my draft</button><button class="quiet" data-act="theirs">Discard my draft</button></div>`
    : saveError ? `<button class="link" data-act="retry">Retry save</button>` : "";
  for (const button of root.querySelectorAll<HTMLButtonElement>("[data-act=back],[data-act=teach],[data-act=finish],[data-act=start],[data-act=refresh]")) {
    button.disabled = !!draft || saving || state.busy;
  }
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
  const page = selected();
  const body = screen.course ? page ? renderLesson(screen.course, page) : renderCourse(screen, screen.course) : renderEmpty(screen);
  const keepOpen = root.querySelector<HTMLDetailsElement>(".references[open]")?.dataset.lesson === page?.id;
  const notesOpen = root.querySelector<HTMLDetailsElement>(".notes[open]")?.dataset.page === page?.id;
  const old = root.querySelector<HTMLTextAreaElement>("#notes");
  const editing = old && old === document.activeElement;
  const alert = state.failed ? `<p class="alert" role="alert">${h(state.failed)}</p>` : "";
  root.innerHTML = `${body}${alert}<p class="label" id="sync" role="status"></p>
    <div class="foot"><p class="label">${h(screen.style.title)} style · Auto-refresh on</p><button class="quiet" data-act="refresh" ${state.busy ? "disabled" : ""}>${state.busy ? "Refreshing…" : "Refresh"}</button></div>`;
  if (page) {
    const refs = root.querySelector<HTMLDetailsElement>(".references")!;
    refs.dataset.lesson = page.id;
    refs.open = keepOpen;
    root.querySelector<HTMLDetailsElement>(".notes")!.open = notesOpen || !!draft;
    const area = root.querySelector<HTMLTextAreaElement>("#notes")!;
    area.value = draft?.text ?? page.learner_notes;
    area.readOnly = state.busy;
    if (editing) {
      area.focus({ preventScroll: true });
      area.setSelectionRange(old.selectionStart, old.selectionEnd);
      area.scrollTop = old.scrollTop;
    }
    updateSave();
  }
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
  if (!isScreenState(result.structuredContent)) throw new Error(TRY_AGAIN);
  if (draft && (result.structuredContent.lesson_id !== draft.id || !result.structuredContent.lessons?.some((page) => page.id === draft?.id))) {
    throw new Error("Couldn't reload this page. Your draft is still here.");
  }
  state.screen = result.structuredContent;
  state.selected = state.screen.lesson_id ?? "";
}

const activeArgs = () => ({ ...courseArgs(), ...(state.selected ? { lesson_id: state.selected } : {}) });
const refresh = () => run(async () => show(await call(SCREEN_TOOL_NAMES.refresh, activeArgs())));

let polling = false;
async function poll(): Promise<void> {
  if (document.hidden || polling || state.busy || saving || !state.screen) return;
  polling = true;
  const previous = state.screen;
  const id = state.selected;
  try {
    const fresh = await call(SCREEN_TOOL_NAMES.refresh, activeArgs());
    if (state.busy || saving || state.screen !== previous || state.selected !== id) return;
    const sync = document.getElementById("sync");
    if (sync) sync.textContent = "";
    if (JSON.stringify(previous) === JSON.stringify(fresh.structuredContent)) return;
    show(fresh);
    render();
  } catch {
    const sync = document.getElementById("sync");
    if (sync) sync.textContent = "Updates paused. Retrying shortly.";
  } finally {
    polling = false;
  }
}

async function save(retry = true): Promise<void> {
  const page = selected();
  if (!draft || !page || page.id !== draft.id || saving || conflict()) return;
  const sent = draft.text;
  saving = true;
  updateSave();
  try {
    const result = await call(SCREEN_TOOL_NAMES.saveNotes, { id: page.id, revision: page.revision, learner_notes: sent });
    show(result);
    if (selected()?.learner_notes !== sent) throw new Error("Check the saved version before trying again.");
    draft = draft.text === sent ? undefined : { ...draft, base: sent };
    saveError = "";
    if (draft) scheduleSave();
    if (selected()?.content !== page.content || selected()?.summary !== page.summary) render();
  } catch (error) {
    saveError = error instanceof Error ? error.message : TRY_AGAIN;
    // A simultaneous Pearl edit may have advanced the revision. Reconcile both
    // copies before the learner retries, even if the save response was lost.
    try {
      show(await call(SCREEN_TOOL_NAMES.refresh, activeArgs()));
      if (selected()?.learner_notes === sent) {
        draft = draft?.text === sent ? undefined : { id: page.id, text: draft?.text ?? sent, base: sent };
        saveError = "";
        if (draft) scheduleSave();
      } else if (retry && selected()?.revision !== page.revision && !conflict()) {
        // Pearl changed its own text while the learner was typing. Retry once
        // against the new revision only when the saved learner text is unchanged.
        clearTimeout(timer);
        timer = window.setTimeout(() => void save(false), 100);
      }
      render();
    } catch { /* Keep the local draft visible. */ }
  } finally {
    saving = false;
    updateSave();
  }
}

function scheduleSave(): void {
  clearTimeout(timer);
  timer = window.setTimeout(() => void save(), 600);
}

root.addEventListener("input", (event) => {
  const page = selected();
  const area = event.target;
  if (!page || !(area instanceof HTMLTextAreaElement)) return;
  draft = { id: page.id, base: draft?.base ?? page.learner_notes, text: area.value };
  saveError = "";
  updateSave();
  scheduleSave();
});

async function teach(finish = false): Promise<void> {
  const page = selected();
  if (!page || page.finished_at || !app.getHostCapabilities()?.message) return;
  const action = finish ? "Finish this lesson and tidy up the page. Preserve my notes." : "Teach me on this lesson page.";
  const text = `${action} Course ${page.course_id}, lesson ${page.id}.`;
  const sent = await app.sendMessage({ role: "user", content: [{ type: "text", text }] });
  if (sent.isError) throw new Error("Ask Pearl to continue in the chat.");
}

function openPage(action: string, id: string) {
  return run(async () => {
    const course = state.screen?.course;
    if (!course) return;
    if (action === "start") {
      const step = course.steps.find((item) => item.id === id);
      if (!step) return;
      const topic = focusTopic(course, step);
      const prior = pages().find((page) => page.step_id === id && page.finished_at);
      show(await call(SCREEN_TOOL_NAMES.startLesson, {
        ...courseArgs(), step_id: id, ...(topic ? { topic_id: topic.id } : {}),
        ...(prior ? { previous_id: prior.id } : {}),
      }));
    } else {
      show(await call(SCREEN_TOOL_NAMES.refresh, { ...courseArgs(), lesson_id: id }));
    }
    if (action !== "page") await teach();
  });
}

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
  if (state.busy || saving) return;
  if (act === "mine" && draft) {
    draft.base = selected()!.learner_notes;
    void save();
  } else if (act === "theirs") {
    draft = undefined;
    saveError = "";
    render();
  } else if (act === "retry") void save();
  else if (draft) return;
  else if (act === "back") {
    state.selected = "";
    state.failed = "";
    render();
    void poll();
  } else if (act === "start" || act === "page" || act === "resume") void openPage(act, el.dataset.id!);
  else if (act === "finish") void run(() => teach(true));
  else if (act === "refresh") void refresh();
  else if (act === "next") void next();
  else if ((act === "confirm" || act === "dismiss") && dream) void decide(act, dream, change);
});

let gotResult = false;
app.ontoolresult = (result) => {
  if (draft || saving || state.busy) return;
  const first = !gotResult;
  gotResult = true;
  if (result.isError || !isScreenState(result.structuredContent)) {
    root.innerHTML = `<h1>Couldn't open your course</h1><p class="summary">${h(resultText(result as CallResult) || "Ask for it again in the chat.")}</p>`;
    return;
  }
  show(result as CallResult);
  render();
  // An old message replays the result it was sent with, so fetch what's saved now.
  if (first) void poll();
};
app.ontoolcancelled = () => {
  if (!state.screen) root.innerHTML = `<h1>Cancelled</h1><p class="summary">Ask for your course again in the chat.</p>`;
};
app.onhostcontextchanged = () => render();

app.connect().then(
  () => {
    window.setInterval(poll, 8000);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) void poll();
      else if (draft && !saveError) void save();
    });
    // Opened from a pin or the side panel there may be no tool result to draw, so it loads its own.
    setTimeout(() => {
      if (!gotResult) void refresh();
    }, 1500);
  },
  () => {
    root.innerHTML = `<h1>This page needs the chat</h1><p class="summary">Open it from Claude or ChatGPT with the ${h(CONNECTOR_NAME)} connector.</p>`;
  },
);
