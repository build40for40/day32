import { brainError, MAX_HISTORY_DAYS, type BrainError, type GetHistoryInput, type History } from "../contract";
import { addDays, londonDate } from "../time";
import { listChecks } from "./checks";
import { daysBetween } from "./json";
import { listReflections } from "./reflections";
import { listSessions, type HistoryRange } from "./sessions";

export const DEFAULT_HISTORY_DAYS = 14;

/** The last fortnight by default, newest first. */
export function history(sql: SqlStorage, input: GetHistoryInput, now: Date): History | BrainError {
  const to = input.to ?? londonDate(now);
  const from = input.from ?? addDays(to, 1 - DEFAULT_HISTORY_DAYS);
  if (from > to) return brainError("invalid_input", `The range starts on ${from}, after it ends on ${to}.`);
  if (daysBetween(from, to) + 1 > MAX_HISTORY_DAYS) return brainError("invalid_input", `Ask for at most ${MAX_HISTORY_DAYS} days at a time.`);
  const range: HistoryRange = { from, to, ...(input.course_id === undefined ? {} : { course_id: input.course_id }) };
  return { from, to, sessions: listSessions(sql, range), checks: listChecks(sql, range), reflections: listReflections(sql, range) };
}
