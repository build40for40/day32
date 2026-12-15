import { DurableObject } from "cloudflare:workers";
import type { BrainError, BrainSummary, Page, RecallHit, RememberResult, Rpc, WritePageInput, WritePageResult } from "./contract";
import * as pages from "./memory/pages";
import { rebuildRecallIndex, recall } from "./memory/recall";
import { remember } from "./memory/remember";
import { buildSummary } from "./memory/summary";
import { migrate, RECALL_INDEX_VERSION } from "./schema";

const ACTOR = "mcp";

/** One person's memory, in this object's own SQLite. */
export class LearnerBrain extends DurableObject<Env> {
  private ready = false;

  get sql(): SqlStorage {
    return this.ctx.storage.sql;
  }

  /** Migrates the database the first time this instance is used and backfills a new recall index. Safe to call from every method. */
  init(): void {
    if (this.ready) return;
    this.ctx.storage.transactionSync(() => prepare(this.sql, new Date().toISOString()));
    this.ready = true;
  }

  async wipe(): Promise<void> {
    await this.ctx.storage.deleteAll();
    this.ready = false;
  }

  private read<T>(fn: (sql: SqlStorage) => T): T {
    this.init();
    return fn(this.sql);
  }

  private write<T>(fn: (sql: SqlStorage) => T): T {
    this.init();
    return this.ctx.storage.transactionSync(() => fn(this.sql));
  }

  summary(): BrainSummary {
    return this.read((sql) => buildSummary(sql, new Date()));
  }

  recall(query: string): RecallHit[] {
    return this.read((sql) => recall(sql, query));
  }

  readPage(path: string): Page | BrainError {
    return this.read((sql) => pages.readPage(sql, path));
  }

  remember(fact: string): RememberResult {
    return this.write((sql) => remember(sql, fact, new Date()));
  }

  writePage(input: WritePageInput): WritePageResult | BrainError {
    return this.write((sql) => pages.writePage(sql, input, new Date().toISOString(), ACTOR));
  }
}

export function prepare(sql: SqlStorage, now: string, recallIndexVersion = RECALL_INDEX_VERSION): void {
  const from = migrate(sql, now);
  if (from > 0 && from < recallIndexVersion) rebuildRecallIndex(sql);
}

export type Brain = Rpc<LearnerBrain>;

export function brainFor(env: Pick<Env, "LEARNER_BRAIN">, userId: string): Brain {
  return env.LEARNER_BRAIN.get(env.LEARNER_BRAIN.idFromName(userId)) as unknown as Brain;
}
