import type { BrainError, ImportPlanInput, ImportResult } from "../contract";

/** Checks a plan the chat model structured from pasted or linked text against the active goal and the learner's time. Saves nothing. */
export function importPlan(_sql: SqlStorage, _input: ImportPlanInput, _now: Date): ImportResult | BrainError {
  throw new Error("not implemented: importPlan");
}
