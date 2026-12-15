import type { BrainError, ClosePhaseInput, ClosePhaseResult, Course, ExpandPhaseInput } from "../contract";

/** Writes out a phase's sessions once its gate is open, adds its review if missing and reschedules the course. */
export function expandPhase(_sql: SqlStorage, _input: ExpandPhaseInput, _now: Date): Course | BrainError {
  throw new Error("not implemented: expandPhase");
}

/** Logs a phase's review as passed, extended or moved on, marks the review step done and writes its study session. */
export function closePhase(_sql: SqlStorage, _input: ClosePhaseInput, _now: Date): ClosePhaseResult | BrainError {
  throw new Error("not implemented: closePhase");
}
