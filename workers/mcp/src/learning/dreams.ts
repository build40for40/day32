import {
  brainError,
  DREAM_FIELDS,
  isBrainError,
  type BrainError,
  type ConfirmDreamInput,
  type DismissDreamInput,
  type Dream,
  type DreamChange,
  type DreamDecision,
  type DreamProposal,
  type DreamStatus,
  type ProposedChange,
} from "../contract";
import { newId } from "../ids";
import { remember } from "../memory/remember";
import { getCourse, updateCourse } from "./courses";
import { getGoal, setGoal } from "./goals";
import { fromJson, sameJson, toJson, type Row } from "./json";
import { profileOrDefault, setProfile } from "./profile";
import { getReflection } from "./reflections";
import { getTopic } from "./topics";

const COLUMNS = "id, reflection_id, course_id, status, summary, changes, model, attempts, error, created_at, updated_at";

/** Thrown inside the confirm transaction so a failed change undoes every change before it. */
export class DreamRollback extends Error {
  constructor(readonly brainError: BrainError) {
    super(brainError.message);
  }
}

const toDream = (row: Row): Dream => ({
  id: String(row.id),
  reflection_id: String(row.reflection_id),
  course_id: row.course_id === null ? null : String(row.course_id),
  status: row.status as DreamStatus,
  summary: String(row.summary),
  changes: fromJson(row.changes),
  model: String(row.model),
  attempts: Number(row.attempts),
  error: String(row.error),
  created_at: String(row.created_at),
  updated_at: String(row.updated_at),
});

const dreamsWith = (sql: SqlStorage, status: DreamStatus): Dream[] =>
  sql.exec<Row>(`SELECT ${COLUMNS} FROM dreams WHERE status = ? ORDER BY created_at, rowid`, status).toArray().map(toDream);

export function getDream(sql: SqlStorage, id: string): Dream | null {
  const row = sql.exec<Row>(`SELECT ${COLUMNS} FROM dreams WHERE id = ?`, id).toArray()[0];
  return row ? toDream(row) : null;
}

/** Oldest first. */
export const queuedDreams = (sql: SqlStorage): Dream[] => dreamsWith(sql, "queued");

/** Oldest first. */
export const pendingDreams = (sql: SqlStorage): Dream[] => dreamsWith(sql, "pending");

export function queueDream(sql: SqlStorage, reflectionId: string, now: Date): Dream {
  const at = now.toISOString();
  const id = newId("dr");
  sql.exec(`INSERT INTO dreams (id, reflection_id, course_id, status, created_at, updated_at) VALUES (?, ?, ?, 'queued', ?, ?)`, id, reflectionId, getReflection(sql, reflectionId)?.course_id ?? null, at, at);
  return getDream(sql, id)!;
}

/** The saved value a change would replace: undefined when its target is gone, null for a new topic or a memory. */
export function currentValue(sql: SqlStorage, { area, target, field }: Pick<ProposedChange, "area" | "target" | "field">): unknown {
  const fields: object | undefined = DREAM_FIELDS[area];
  if (!fields || !Object.hasOwn(fields, field)) return undefined;
  switch (area) {
    case "profile":
      return profileOrDefault(sql)[field as keyof typeof DREAM_FIELDS.profile];
    case "goal": {
      const goal = target ? getGoal(sql, target) : null;
      return goal ? goal[field as keyof typeof DREAM_FIELDS.goal] : undefined;
    }
    case "course": {
      const course = target ? getCourse(sql, target) : null;
      if (!course) return undefined;
      if (field === "new_topic") return null;
      if (field === "steps") return course.steps.filter((s) => s.done_on === null).map(({ scheduled_date: _, ...step }) => step);
      return course[field as Exclude<keyof typeof DREAM_FIELDS.course, "new_topic" | "steps">];
    }
    case "topic": {
      const topic = target ? getTopic(sql, target) : null;
      return topic ? topic[field as keyof typeof DREAM_FIELDS.topic] : undefined;
    }
    case "memory":
      return null;
  }
}

/** Keeps the changes whose target still exists, numbered c1, c2 and so on. With none left the dream is empty. */
export function saveProposal(sql: SqlStorage, dreamId: string, proposal: DreamProposal, model: string, now: Date): Dream {
  if (!getDream(sql, dreamId)) throw new Error(`No dream with id ${dreamId}.`);
  const changes: DreamChange[] = [];
  for (const change of proposal.changes) {
    const current = currentValue(sql, change);
    if (current === undefined) continue;
    changes.push({ ...change, id: `c${changes.length + 1}`, current, state: "pending" });
  }
  sql.exec(
    "UPDATE dreams SET status = ?, summary = ?, changes = ?, model = ?, error = '', updated_at = ? WHERE id = ?",
    changes.length ? "pending" : "empty",
    proposal.summary,
    toJson(changes),
    model,
    now.toISOString(),
    dreamId,
  );
  return getDream(sql, dreamId)!;
}

/** Counts a failed attempt. A final failure stops the dream, otherwise it stays queued for another try. */
export function failDream(sql: SqlStorage, dreamId: string, error: string, now: Date, final: boolean): Dream {
  sql.exec("UPDATE dreams SET attempts = attempts + 1, error = ?, status = ?, updated_at = ? WHERE id = ?", error, final ? "failed" : "queued", now.toISOString(), dreamId);
  const dream = getDream(sql, dreamId);
  if (!dream) throw new Error(`No dream with id ${dreamId}.`);
  return dream;
}

function pendingSelection(sql: SqlStorage, input: ConfirmDreamInput): { dream: Dream; selected: DreamChange[] } | BrainError {
  const dream = getDream(sql, input.dream_id);
  if (!dream) return brainError("dream_not_found", `No dream with id ${input.dream_id}.`);
  if (dream.status !== "pending") return brainError("dream_not_pending", `That dream is ${dream.status}, so there's nothing left to decide.`);
  const pending = dream.changes.filter((c) => c.state === "pending");
  if (input.change_ids === undefined) return { dream, selected: pending };
  const ids = [...new Set(input.change_ids)];
  const missing = ids.find((id) => !pending.some((c) => c.id === id));
  if (missing) return brainError("change_not_found", `No pending change ${missing} in ${dream.id}. Pending: ${pending.map((c) => c.id).join(", ") || "none"}.`);
  return { dream, selected: pending.filter((c) => ids.includes(c.id)) };
}

function decide(sql: SqlStorage, dream: Dream, ids: string[], state: "accepted" | "dismissed", now: Date): DreamDecision {
  const changes = dream.changes.map((c) => (ids.includes(c.id) ? { ...c, state } : c));
  const remaining = changes.filter((c) => c.state === "pending").map((c) => c.id);
  const status: DreamStatus = remaining.length ? "pending" : changes.some((c) => c.state === "accepted") ? "confirmed" : "dismissed";
  sql.exec("UPDATE dreams SET changes = ?, status = ?, updated_at = ? WHERE id = ?", toJson(changes), status, now.toISOString(), dream.id);
  return { dream: getDream(sql, dream.id)!, applied: state === "accepted" ? ids : [], dismissed: state === "dismissed" ? ids : [], remaining };
}

function apply(sql: SqlStorage, change: DreamChange, now: Date): void {
  const reason = `Accepted from a dream: ${change.reason}`;
  const fail = (result: unknown) => {
    if (isBrainError(result)) throw new DreamRollback(result);
  };
  switch (change.area) {
    case "profile":
      setProfile(sql, { [change.field]: change.proposed }, now);
      return;
    case "goal":
      return fail(setGoal(sql, { id: change.target!, [change.field]: change.proposed }, now));
    case "course":
      return fail(updateCourse(sql, change.field === "new_topic" ? { id: change.target!, reason, topics: [change.proposed as never] } : { id: change.target!, reason, [change.field]: change.proposed }, now));
    case "topic": {
      const topic = getTopic(sql, change.target!);
      if (!topic) throw new DreamRollback(brainError("topic_not_found", `No topic with id ${change.target}.`));
      return fail(updateCourse(sql, { id: topic.course_id, reason, topics: [{ id: topic.id, [change.field]: change.proposed }] }, now));
    }
    case "memory":
      remember(sql, String(change.proposed), now);
  }
}

/** Applies the chosen pending changes, or every pending one, all or nothing. Run it in a transaction: a failed change throws DreamRollback. */
export function confirmDream(sql: SqlStorage, input: ConfirmDreamInput, now: Date): DreamDecision | BrainError {
  const selection = pendingSelection(sql, input);
  if (isBrainError(selection)) return selection;
  const { dream, selected } = selection;
  for (const change of selected) {
    if (change.area === "memory" || change.field === "new_topic") continue;
    const current = currentValue(sql, change);
    if (current === undefined || !sameJson(current, change.current)) {
      return brainError("dream_stale", `${change.id} would replace a ${change.area} ${change.field} that has changed since the dream. Dismiss it and reflect again for a fresh one.`);
    }
  }
  for (const change of selected) apply(sql, change, now);
  return decide(sql, dream, selected.map((c) => c.id), "accepted", now);
}

export function dismissDream(sql: SqlStorage, input: DismissDreamInput, now: Date): DreamDecision | BrainError {
  const selection = pendingSelection(sql, input);
  if (isBrainError(selection)) return selection;
  return decide(sql, selection.dream, selection.selected.map((c) => c.id), "dismissed", now);
}
