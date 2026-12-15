import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, it, vi } from "vitest";
import requirements from "../requirements.json";
import { brainFor, type LearnerBrain } from "../../workers/mcp/src/brain";
import { isBrainError, type Course, type Phase, type Step } from "../../workers/mcp/src/contract";
import { METHODS } from "../../workers/mcp/src/mcp/api";
import { fakeUser, mockWorkos, stubFor, type WorkosMock } from "../../workers/mcp/src/testing";

type ApiName = keyof typeof METHODS;

export const NOW = "2026-12-15T09:00:00Z";
export const TODAY = "2026-12-15";

type RequirementId = keyof typeof requirements;

/** A test tagged with the requirement ids it covers, which the report reads back from the title. */
export function check(ids: RequirementId[], title: string, fn: () => Promise<void>, timeout?: number): void {
  const unknown = ids.filter((id) => !Object.hasOwn(requirements, id));
  if (!ids.length || unknown.length) throw new Error(`"${title}" needs requirement ids from evals/requirements.json. Unknown: ${unknown.join(", ") || "none given"}`);
  it(`${title} [${ids.join(" ")}]`, fn, timeout);
}

export function setClock(at: string): void {
  vi.setSystemTime(new Date(at));
}

export let workos: WorkosMock;

/** Every Layer 1 file freezes the clock and blocks outbound fetches, so a dream pass a test sets off never leaves the sandbox. */
export function useSandbox(): void {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    setClock(NOW);
    workos = mockWorkos();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
}

export type Outcome<T = any> = { ok: true; value: T } | { ok: false; error: string; message: string };

/** One synthetic learner with a fresh brain, called through the same schemas execute applies to brain.* scripts. */
export class Learner {
  readonly sub = fakeUser();
  readonly brain = brainFor(env, this.sub);

  async call<T = any>(name: ApiName, input: unknown = {}): Promise<Outcome<T>> {
    const method = METHODS[name];
    const parsed = method.schema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "invalid_input", message: parsed.error.issues.map((issue: { path: PropertyKey[]; message: string }) => `${issue.path.join(".")}: ${issue.message}`).join("; ") };
    try {
      const result = await method.run(this.brain, parsed.data);
      return isBrainError(result) ? { ok: false, error: result.error, message: result.message } : { ok: true, value: result as T };
    } catch (e) {
      return { ok: false, error: "threw", message: e instanceof Error ? e.message : String(e) };
    }
  }

  /** A call the test needs to succeed before it can check anything. */
  async must<T = any>(name: ApiName, input: unknown = {}): Promise<T> {
    const outcome = await this.call<T>(name, input);
    if (!outcome.ok) throw new Error(`brain.${name} failed with ${outcome.error}: ${outcome.message}`);
    return outcome.value;
  }

  async course(id?: string): Promise<Course> {
    const course = await this.brain.getCourse(id);
    if (isBrainError(course)) throw new Error(course.message);
    return course;
  }

  summary() {
    return this.brain.summary();
  }

  /** Every row of every table, to prove a call saved nothing. */
  snapshot(): Promise<Record<string, any[]>> {
    return this.inSql((sql) => {
      const tables = sql
        .exec<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'recall_index_%' ORDER BY name")
        .toArray()
        .map((row) => row.name);
      return Object.fromEntries(tables.map((table) => [table, sql.exec(`SELECT * FROM "${table}"`).toArray()]));
    });
  }

  inSql<T>(fn: (sql: SqlStorage, brain: LearnerBrain) => T | Promise<T>): Promise<T> {
    return runInDurableObject(stubFor(this.sub), (brain: LearnerBrain, state) => fn(state.storage.sql, brain));
  }
}

export const COMMITMENTS = { study: { minutes: 30, per_week: 5 }, practice: { minutes: 120, per_week: 1 } };

/** A learner with a profile and an active goal, ready for a course. */
export async function plannedLearner(commitments: Partial<typeof COMMITMENTS> = COMMITMENTS): Promise<{ learner: Learner; goalId: string }> {
  const learner = new Learner();
  await learner.must("setProfile", { level: "Fake senior engineer, new to model serving", ...commitments });
  const goal = await learner.must("setGoal", {
    x: "Fake engineer who has never served a model in production",
    y: "Fake founder who can spot and size an inference business opportunity",
    motivation: "Fake plan to start a company",
  });
  return { learner, goalId: goal.id };
}

const DAY_MS = 86_400_000;
export const addDays = (date: string, days: number): string => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string): number => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
export const WEEKDAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
export const weekdayOf = (date: string): (typeof WEEKDAY_NAMES)[number] => WEEKDAY_NAMES[(new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7];

export const upcoming = (course: Course): Step[] => course.steps.filter((step) => step.done_on === null);
export const done = (course: Course): Step[] => course.steps.filter((step) => step.done_on !== null);
export const stepsOf = (course: Course, phase: Phase): Step[] => course.steps.filter((step) => step.phase_id === phase.id);
export const work = (steps: Step[]): Step[] => steps.filter((step) => step.kind !== "review");
export const lastOf = <T>(items: T[]): T | undefined => items[items.length - 1];
