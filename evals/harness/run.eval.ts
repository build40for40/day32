import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeAll, describe, it, vi } from "vitest";
import type { LearnerBrain } from "../../workers/mcp/src/brain.ts";
import { callMcp, callTool, fakeUser, mockWorkos, signInToMcp, stubFor, type WorkosMock } from "../../workers/mcp/src/testing.ts";
import { installBrainRecorder, startRecording, stopRecording } from "./brain-recorder.ts";
import { converse, sequence, type Pearl } from "./conversation.ts";
import { fillPersona } from "./learner.ts";
import { anthropicCall } from "./models.ts";
import { parseSkill, type Skill } from "./mut.ts";
import { scriptedCall } from "./scripted.ts";
import { seedVault, type SeededCourse } from "./seed.ts";
import { snapshotSql } from "./snapshot.ts";
import { emptySnapshot, zeroUsage, type Persona, type RunRecord, type Settings, type Suite, type Vault } from "./types.ts";

const bindings = env as unknown as Record<string, string>;
const settings = JSON.parse(bindings.EVAL_SETTINGS) as Settings;
const suite = JSON.parse(bindings.EVAL_SUITE) as Suite;
const skills = (JSON.parse(bindings.EVAL_SKILLS) as string[]).map(parseSkill).filter((s): s is Skill => s !== null);
const DEFAULT_CLOCK = "2026-12-15T09:00:00Z";

let workos: WorkosMock;

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  workos = mockWorkos();
  installBrainRecorder();
});

const setClock = (at: string) => vi.setSystemTime(new Date(at));
const objectId = (sub: string) => env.LEARNER_BRAIN.idFromName(sub).toString();
const snapshot = (sub: string) => runInDurableObject(stubFor(sub), (brain: LearnerBrain) => snapshotSql(brain.sql));

async function signIn(sub: string, at: string): Promise<string> {
  setClock(at);
  return signInToMcp(sub, workos);
}

async function seed(sub: string, vault: Vault): Promise<string[]> {
  const tokens = new Map<string, string>();
  const tokenAt = async (at: string) => tokens.get(at) ?? tokens.set(at, await signIn(sub, at)).get(at)!;
  try {
    return await seedVault(vault, {
      execute: async (code, at) => {
        const token = await tokenAt(at);
        setClock(at);
        return callTool(token, "execute", { code });
      },
      course: async (id, at) => {
        const token = await tokenAt(at);
        setClock(at);
        return (await callTool(token, "get_course", { course_id: id })).data.course as SeededCourse;
      },
    });
  } catch (e) {
    return [`seeding threw: ${e instanceof Error ? e.message : String(e)}`];
  }
}

async function connect(token: string): Promise<Pearl> {
  const init = await (await callMcp(token, "initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "pearl-evals", version: "1" } })).rpc();
  const list = await (await callMcp(token, "tools/list")).rpc();
  return {
    connector: init.result?.serverInfo?.name ?? "Pearl",
    instructions: init.result?.instructions ?? "",
    tools: list.result?.tools ?? [],
    call: async (name, args) => {
      try {
        return await callTool(token, name, args);
      } catch (e) {
        return { text: e instanceof Error ? e.message : String(e), isError: true };
      }
    },
  };
}

async function pool<T>(items: T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
  const queue = [...items];
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) await fn(item);
  }));
}

interface Prepared {
  run: number;
  sub: string;
  token: string;
  seedErrors: string[];
  filled: Persona;
  record: RunRecord;
}

async function runScenario(persona: Persona): Promise<RunRecord[]> {
  const vault: Vault = persona.vault ? suite.vaults[persona.vault] : { clock: DEFAULT_CLOCK };
  if (!vault) throw new Error(`${persona.id} names vault ${persona.vault}, which isn't in fixtures/vaults`);
  const prepared: Prepared[] = [];
  for (let run = 1; run <= settings.runs; run++) {
    const sub = fakeUser();
    const seedErrors = await seed(sub, vault);
    const token = await signIn(sub, vault.clock);
    const { persona: filled, secrets } = fillPersona(persona);
    const record: RunRecord = {
      scenario: persona.scenario,
      persona: persona.id,
      run,
      secrets,
      seed_errors: seedErrors,
      transcript: [],
      tool_calls: [],
      brain_calls: [],
      skills_loaded: [],
      vault_before: await snapshot(sub),
      vault_after: emptySnapshot(),
      turns: 0,
      ended_by: "not_started",
      notes: [],
      tokens: { mut: zeroUsage(), learner: zeroUsage() },
      models: { mut: settings.models.mut, learner: settings.models.learner },
    };
    prepared.push({ run, sub, token, seedErrors, filled, record });
  }
  setClock(vault.clock);

  await pool(prepared, settings.concurrency, async ({ sub, token, seedErrors, filled, record }) => {
    if (seedErrors.length) {
      record.error = "The vault could not be seeded, so the conversation didn't run.";
      record.vault_after = record.vault_before;
      return;
    }
    const seq = sequence();
    record.brain_calls = startRecording(objectId(sub), seq);
    try {
      const pearl = await connect(token);
      const call = settings.mode === "live" ? anthropicCall(bindings.EVAL_ANTHROPIC_API_KEY) : scriptedCall(suite.dry_run[persona.scenario]);
      const conversation = await converse({ persona: filled, pearl, skills, call, models: settings.models, now: new Date(vault.clock), maxToolRounds: settings.max_tool_rounds, seq });
      Object.assign(record, conversation);
    } catch (e) {
      record.error = e instanceof Error ? e.message : String(e);
      record.ended_by = "error";
    } finally {
      stopRecording(objectId(sub));
    }
    record.vault_after = await snapshot(sub);
  });
  return prepared.map((p) => p.record);
}

const wanted = (id: string) => !settings.scenarios || settings.scenarios.includes(id);
const personas = suite.personas.filter((p) => wanted(p.scenario)).sort((a, b) => Number(a.scenario.slice(1)) - Number(b.scenario.slice(1)));

describe("layer 2", () => {
  for (const persona of personas) {
    it(persona.scenario, async ({ task }) => {
      task.meta.records = await runScenario(persona);
    });
  }
});

declare module "vitest" {
  interface TaskMeta {
    records?: RunRecord[];
  }
}
