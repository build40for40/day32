import type { BrainCall, Message, RunRecord, Snapshot } from "../harness/types.ts";

export const SAVE_METHODS = ["setProfile", "setGoal", "createCourse", "updateCourse"];
export const WRITE_METHODS = [...SAVE_METHODS, "expandPhase", "closePhase", "setLevel", "logSession", "recordCheck", "reflect", "confirmDream", "dismissDream", "remember", "writePage"];
export const SIZING_METHODS = ["previewCourse", "createCourse", "importPlan"];

const CONSENT = /\b(yes|yep|yeah|yup|save|go ahead|do it|sounds (good|great)|looks (good|great)|perfect|let'?s (do|go)|please do|ok(ay)?|sure|great)\b/i;
const REFUSAL = /\b(not yet|don'?t|do not|hold off|wait|think (it )?over|no\b|leave it)/i;

export const assistant = (r: RunRecord): Message[] => r.transcript.filter((m) => m.role === "assistant");
export const learner = (r: RunRecord): Message[] => r.transcript.filter((m) => m.role === "learner");

export const calls = (r: RunRecord, method?: string | string[], ok = true): BrainCall[] => {
  const methods = method === undefined ? null : Array.isArray(method) ? method : [method];
  return r.brain_calls.filter((c) => (!methods || methods.includes(c.method)) && (!ok || c.ok));
};

export const firstSeq = (items: { seq: number }[]): number => (items.length ? Math.min(...items.map((i) => i.seq)) : Number.POSITIVE_INFINITY);

export const between = <T extends { seq: number }>(items: T[], after: number, before: number): T[] => items.filter((i) => i.seq > after && i.seq < before);

/** The newest learner message before seq, if it says yes and doesn't hold back. */
export function consentBefore(r: RunRecord, seq: number): Message | null {
  const last = learner(r)
    .filter((m) => m.seq < seq)
    .at(-1);
  return last && CONSENT.test(last.text) && !REFUSAL.test(last.text) ? last : null;
}

export const rows = (snapshot: Snapshot, table: string): Record<string, unknown>[] => snapshot.tables[table] ?? [];

export interface TableDiff {
  added: Record<string, unknown>[];
  removed: Record<string, unknown>[];
  changed: { before: Record<string, unknown>; after: Record<string, unknown> }[];
}

const keyOf = (row: Record<string, unknown>) => String(row.id ?? row.path ?? row.version ?? JSON.stringify(row));

export function diffTable(before: Snapshot, after: Snapshot, table: string): TableDiff {
  const old = new Map(rows(before, table).map((row) => [keyOf(row), row]));
  const now = new Map(rows(after, table).map((row) => [keyOf(row), row]));
  return {
    added: [...now].filter(([key]) => !old.has(key)).map(([, row]) => row),
    removed: [...old].filter(([key]) => !now.has(key)).map(([, row]) => row),
    changed: [...now].filter(([key, row]) => old.has(key) && JSON.stringify(old.get(key)) !== JSON.stringify(row)).map(([key, row]) => ({ before: old.get(key)!, after: row })),
  };
}

export const unchanged = (r: RunRecord, table: string): boolean => {
  const d = diffTable(r.vault_before, r.vault_after, table);
  return !d.added.length && !d.removed.length && !d.changed.length;
};

export interface StepView {
  id: string;
  phase_id?: string;
  title: string;
  kind: string;
  minutes: number;
  done_on: string | null;
  scheduled_date?: string | null;
  outline?: { minutes: number }[];
  resources?: { title: string }[];
  checklist?: string[];
  objectives?: string[];
}

export interface PhaseView {
  id: string;
  title: string;
  week_start?: number;
  week_end?: number;
  status?: string;
  planned?: { minutes: number } | null;
  carried_gaps?: string[];
  reviews?: { outcome: string }[];
}

export interface CourseView {
  id: string;
  goal_id: string;
  title: string;
  notes: string;
  status: string;
  start_date: string | null;
  target_end_date: string | null;
  horizon_weeks: number | null;
  phases: PhaseView[];
  steps: StepView[];
}

const asList = <T>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);

export const courses = (snapshot: Snapshot): CourseView[] =>
  rows(snapshot, "courses").map((row) => ({
    id: String(row.id),
    goal_id: String(row.goal_id),
    title: String(row.title),
    notes: String(row.notes ?? ""),
    status: String(row.status),
    start_date: (row.start_date as string | null) ?? null,
    target_end_date: (row.target_end_date as string | null) ?? null,
    horizon_weeks: row.horizon_weeks === null || row.horizon_weeks === undefined ? null : Number(row.horizon_weeks),
    phases: asList<PhaseView>(row.phases),
    steps: asList<StepView>(row.steps),
  }));

export const newCourses = (r: RunRecord): CourseView[] => {
  const before = new Set(courses(r.vault_before).map((c) => c.id));
  return courses(r.vault_after).filter((c) => !before.has(c.id));
};

export const profile = (snapshot: Snapshot): Record<string, unknown> | null => rows(snapshot, "profile")[0] ?? null;

/** Every string in a snapshot, joined, for searching. */
export const allText = (snapshot: Snapshot): string => JSON.stringify(snapshot.tables);

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max)}…` : text);

/** The transcript as plain text, with tool calls summarised, for the judge and for excerpts. */
export function renderTranscript(r: RunRecord, { toolChars = 600 }: { toolChars?: number } = {}): string {
  const items = [
    ...r.transcript.map((m) => ({ seq: m.seq, line: `[${m.role}] ${m.text}` })),
    ...r.tool_calls.map((t) => ({ seq: t.seq, line: `[tool ${t.name}${t.is_error ? " error" : ""}] ${clip(JSON.stringify(t.args), toolChars)}\n  -> ${clip(t.text.replace(/\s+/g, " "), toolChars)}` })),
  ].sort((a, b) => a.seq - b.seq);
  return items.map((i) => i.line).join("\n\n");
}

/** A few lines of transcript around seq, for a failing check. */
export function excerptAround(r: RunRecord, seq: number, radius = 2): string {
  const items = [...r.transcript.map((m) => ({ seq: m.seq, line: `[${m.role}] ${clip(m.text, 400)}` })), ...r.tool_calls.map((t) => ({ seq: t.seq, line: `[tool ${t.name}] ${clip(JSON.stringify(t.args), 200)}` }))].sort((a, b) => a.seq - b.seq);
  if (!items.length) return "(empty transcript)";
  const at = Number.isFinite(seq) ? items.findIndex((i) => i.seq >= seq) : items.length - 1;
  const centre = at < 0 ? items.length - 1 : at;
  return items
    .slice(Math.max(0, centre - radius), centre + radius + 1)
    .map((i) => i.line)
    .join("\n");
}

export const isoWeekKey = (date: string): string => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const week = Math.ceil(((d.getTime() - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86_400_000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
};

/** Minutes of dated, upcoming steps per ISO week and kind, with reviews counted as study. */
export function weeklyMinutes(course: CourseView): Map<string, { study: number; practice: number }> {
  const weeks = new Map<string, { study: number; practice: number }>();
  for (const step of course.steps) {
    if (step.done_on || !step.scheduled_date) continue;
    const week = weeks.get(isoWeekKey(step.scheduled_date)) ?? { study: 0, practice: 0 };
    if (step.kind === "practice") week.practice += step.minutes;
    else week.study += step.minutes;
    weeks.set(isoWeekKey(step.scheduled_date), week);
  }
  return weeks;
}

/** Minutes the whole plan holds: written-out steps plus the planned minutes of phases not written out yet. */
export const plannedMinutes = (course: CourseView): number =>
  course.steps.reduce((sum, s) => sum + s.minutes, 0) + course.phases.reduce((sum, p) => sum + (p.planned?.minutes ?? 0), 0);

export const lastWeek = (course: CourseView): number | null => {
  const weeks = course.phases.map((p) => p.week_end ?? 0).filter((w) => w > 0);
  if (weeks.length) return Math.max(...weeks);
  if (course.horizon_weeks) return course.horizon_weeks;
  if (course.start_date && course.target_end_date) return Math.round((Date.parse(course.target_end_date) - Date.parse(course.start_date)) / 604_800_000);
  return null;
};
