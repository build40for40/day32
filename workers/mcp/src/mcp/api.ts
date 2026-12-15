import { DynamicWorkerExecutor, generateTypesFromJsonSchema, type ExecuteResult } from "@cloudflare/codemode";
import { BRAIN_API, type ApiName } from "@day32/instructions";
import { z } from "zod";
import type { Brain } from "../brain";
import {
  closePhaseInput,
  confirmDreamInput,
  createCourseInput,
  dismissDreamInput,
  expandPhaseInput,
  importPlanInput,
  isBrainError,
  logSessionInput,
  previewCourseInput,
  startLessonInput,
  getLessonInput,
  updateLessonInput,
  readPageInput,
  recallInput,
  recordCheckInput,
  reflectInput,
  rememberInput,
  setGoalInput,
  setLevelInput,
  setProfileInput,
  updateCourseInput,
  writePageInput,
} from "../contract";

const SCRIPT_TIMEOUT_MS = 30_000;

/** The contract's schema with each field described from the instructions package, so the wording lives in one place. */
export function describedInputs<S extends z.ZodObject>(schema: S, wording: { inputs: Record<string, string> }): S {
  const described = Object.fromEntries(Object.entries(schema.shape).map(([key, field]) => [key, (field as z.ZodType).describe(wording.inputs[key] ?? "")]));
  return schema.safeExtend(described) as unknown as S;
}

interface Method<S extends z.ZodObject> {
  schema: S;
  run: (brain: Brain, input: z.infer<S>) => Promise<unknown>;
}

const method = <S extends z.ZodObject>(schema: S, run: Method<S>["run"]): Method<S> => ({ schema, run });

export const METHODS: Record<ApiName, Method<z.ZodObject>> = {
  recall: method(recallInput, (brain, { query }) => brain.recall(query)),
  readPage: method(readPageInput, (brain, { path }) => brain.readPage(path)),
  setProfile: method(setProfileInput, (brain, input) => brain.setProfile(input)),
  setGoal: method(setGoalInput, (brain, input) => brain.setGoal(input)),
  createCourse: method(createCourseInput, (brain, input) => brain.createCourse(input)),
  updateCourse: method(updateCourseInput, (brain, input) => brain.updateCourse(input)),
  previewCourse: method(previewCourseInput, (brain, input) => brain.previewCourse(input)),
  importPlan: method(importPlanInput, (brain, input) => brain.importPlan(input)),
  expandPhase: method(expandPhaseInput, (brain, input) => brain.expandPhase(input)),
  closePhase: method(closePhaseInput, (brain, input) => brain.closePhase(input)),
  setLevel: method(setLevelInput, (brain, input) => brain.setLevel(input)),
  logSession: method(logSessionInput, (brain, input) => brain.logSession(input)),
  startLesson: method(startLessonInput, (brain, input) => brain.startLesson(input)),
  getLesson: method(getLessonInput, (brain, { id }) => brain.getLesson(id)),
  updateLesson: method(updateLessonInput, (brain, input) => brain.updateLesson(input)),
  recordCheck: method(recordCheckInput, (brain, input) => brain.recordCheck(input)),
  reflect: method(reflectInput, (brain, input) => brain.reflect(input)),
  confirmDream: method(confirmDreamInput, (brain, input) => brain.confirmDream(input)),
  dismissDream: method(dismissDreamInput, (brain, input) => brain.dismissDream(input)),
  remember: method(rememberInput, async (brain, { fact }) => {
    const result = await brain.remember(fact);
    return isBrainError(result) ? result : { saved: result.saved };
  }),
  writePage: method(writePageInput, (brain, input) => brain.writePage(input)),
} as Record<ApiName, Method<z.ZodObject>>;

/**
 * The `brain.*` declarations that go in execute's description, generated from the contract and the instructions' wording.
 * The generator repeats every field's description as an `@param` line and declares an `unknown` output per method,
 * so those lines go: the input types already carry the descriptions, and each method says what it resolves to.
 */
export const API_TYPES = generateTypesFromJsonSchema(
  Object.fromEntries(
    BRAIN_API.map((wording) => [
      wording.name,
      {
        description: `${wording.description} Resolves to ${wording.returns}.`,
        inputSchema: z.toJSONSchema(describedInputs(METHODS[wording.name].schema, wording), { io: "input" }) as never,
      },
    ]),
  ),
)
  .replace("declare const codemode:", "declare const brain:")
  .replace(/^\s*\* @param .*\n/gm, "")
  .replace(/^type \w+Output = unknown\n/gm, "")
  .replace(/Promise<\w+Output>/g, "Promise<any>");

/** The methods a script can call, bound to one person's brain. A call either resolves or throws a message the model can act on. */
export function brainApi(brain: Brain, onCall: (name: ApiName) => void = () => {}): Record<ApiName, (input?: unknown) => Promise<unknown>> {
  const entries = (Object.entries(METHODS) as [ApiName, Method<z.ZodObject>][]).map(([name, { schema, run }]) => [
    name,
    async (input: unknown = {}) => {
      const parsed = schema.safeParse(input);
      if (!parsed.success) throw new Error(`brain.${name}: ${z.prettifyError(parsed.error)}`);
      const result = await run(brain, parsed.data);
      if (isBrainError(result)) throw new Error(`brain.${name}: ${result.message}`);
      onCall(name);
      return result;
    },
  ]);
  return Object.fromEntries(entries);
}

export interface ScriptRun extends ExecuteResult {
  /** The brain.* calls that finished, in order. */
  calls: ApiName[];
}

/** Runs the model's script in a fresh isolate with no network, no env and nothing but `brain.*`, which is bound to `brain` here on the host. */
export async function runScript(code: string, brain: Brain, loader: WorkerLoader): Promise<ScriptRun> {
  const calls: ApiName[] = [];
  const executor = new DynamicWorkerExecutor({ loader, timeout: SCRIPT_TIMEOUT_MS });
  try {
    return { ...(await executor.execute(code, [{ name: "brain", fns: brainApi(brain, (name) => calls.push(name)) }])), calls };
  } catch (e) {
    return { result: undefined, error: e instanceof Error ? e.message : String(e), calls };
  }
}
