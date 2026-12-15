import { LearnerBrain } from "../../workers/mcp/src/brain.ts";
import type { Sequence } from "./conversation.ts";
import type { BrainCall } from "./types.ts";

const METHODS = [
  "summary",
  "getCourse",
  "history",
  "recall",
  "readPage",
  "setProfile",
  "setGoal",
  "createCourse",
  "updateCourse",
  "previewCourse",
  "importPlan",
  "expandPhase",
  "closePhase",
  "setLevel",
  "logSession",
  "recordCheck",
  "reflect",
  "confirmDream",
  "dismissDream",
  "remember",
  "writePage",
];
const MAX_RESULT_CHARS = 40_000;

const recordings = new Map<string, { seq: Sequence; calls: BrainCall[] }>();
let installed = false;

const isBrainError = (value: unknown): value is { error: string; message: string } =>
  typeof value === "object" && value !== null && typeof (value as { error?: unknown }).error === "string" && typeof (value as { message?: unknown }).message === "string";

function keep(value: unknown): unknown {
  if (value === undefined) return undefined;
  const json = JSON.stringify(value);
  return json.length > MAX_RESULT_CHARS ? { truncated: true, chars: json.length } : JSON.parse(json);
}

/**
 * Wraps the brain's methods on the class, so every call made while a person is being recorded is logged with its
 * parsed input and outcome, whichever tool or script made it. Nothing in the server changes.
 */
export function installBrainRecorder(): void {
  if (installed) return;
  installed = true;
  const proto = LearnerBrain.prototype as unknown as Record<string, (...args: unknown[]) => unknown>;
  for (const method of METHODS) {
    const original = proto[method];
    if (typeof original !== "function") continue;
    proto[method] = function (this: { ctx: DurableObjectState }, ...args: unknown[]) {
      const recording = recordings.get(this.ctx.id.toString());
      if (!recording) return original.apply(this, args);
      const entry: BrainCall = { seq: recording.seq.next(), method, input: keep(args[0]) ?? null, ok: false };
      recording.calls.push(entry);
      const settle = (result: unknown) => {
        entry.ok = !isBrainError(result);
        if (isBrainError(result)) entry.error = `${result.error}: ${result.message}`;
        entry.result = keep(result);
        return result;
      };
      const fail = (e: unknown) => {
        entry.error = e instanceof Error ? e.message : String(e);
        throw e;
      };
      try {
        const out = original.apply(this, args);
        return out instanceof Promise ? out.then(settle, fail) : settle(out);
      } catch (e) {
        return fail(e);
      }
    };
  }
}

export function startRecording(objectId: string, seq: Sequence): BrainCall[] {
  const calls: BrainCall[] = [];
  recordings.set(objectId, { seq, calls });
  return calls;
}

export const stopRecording = (objectId: string) => recordings.delete(objectId);
