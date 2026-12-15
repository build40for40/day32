import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { brainFor, prepare, type LearnerBrain } from "./brain";
import { recall } from "./memory/recall";
import { SCHEMA_VERSION } from "./schema";
import { fakeUser, stubFor } from "./testing";

const inBrain = <T>(sub: string, fn: (brain: LearnerBrain, sql: SqlStorage) => T | Promise<T>) => runInDurableObject(stubFor(sub), (brain: LearnerBrain, state) => fn(brain, state.storage.sql));

const paths = (sql: SqlStorage) => sql.exec<{ path: string }>("SELECT path FROM files ORDER BY path").toArray().map((row) => row.path);

const tableCount = (sql: SqlStorage) => sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'").one().n;

describe("LearnerBrain", () => {
  it("migrates once, however often it's opened, and seeds nothing", async () => {
    await inBrain(fakeUser(), (brain, sql) => {
      brain.init();
      brain.init();
      const versions = sql.exec<{ version: number }>("SELECT version FROM schema_migrations").toArray();
      expect(versions.map((v) => v.version)).toEqual(Array.from({ length: SCHEMA_VERSION }, (_, i) => i + 1));
      expect(paths(sql)).toEqual([]);
    });
  });

  it("gives two people separate Durable Objects", async () => {
    const alice = fakeUser();
    const bob = fakeUser();
    expect(stubFor(alice).id.toString()).not.toBe(stubFor(bob).id.toString());
    await brainFor(env, alice).writePage({ path: "fake-alice.md", body: "# Fake Alice\n" });
    expect(await inBrain(bob, (brain, sql) => (brain.init(), paths(sql)))).toEqual([]);
    expect(await inBrain(alice, (_, sql) => paths(sql))).toEqual(["fake-alice.md"]);
  });

  it("wipes every table, then migrates afresh when it's next used", async () => {
    const sub = fakeUser();
    await brainFor(env, sub).remember("Fake fact that goes soon");
    await brainFor(env, sub).wipe();
    expect(await inBrain(sub, (_, sql) => tableCount(sql))).toBe(0);
    expect(await brainFor(env, sub).summary()).toMatchObject({ page_count: 0, pages: [], remembered: [] });
  });

  it("shows a remembered fact in the summary", async () => {
    const brain = brainFor(env, fakeUser());
    expect(await brain.remember("Fake fact about fake things")).toMatchObject({ saved: true });
    const summary = await brain.summary();
    expect(summary.remembered).toEqual(["Fake fact about fake things"]);
    expect(summary.pages.map((p) => p.path)).toEqual(["MEMORY.md"]);
  });

  it("reads back and recalls a page it wrote", async () => {
    const brain = brainFor(env, fakeUser());
    expect(await brain.writePage({ path: "notes/fake-page.md", body: "# Fake page\n\nFake zebra text.\n" })).toEqual({ path: "notes/fake-page.md", created: true });
    expect(await brain.readPage("notes/fake-page.md")).toMatchObject({ title: "Fake page", summary: "Fake zebra text.", body: "# Fake page\n\nFake zebra text.\n" });
    expect((await brain.recall("zebra")).map((hit) => hit.ref)).toEqual(["notes/fake-page.md"]);
    expect(await brain.writePage({ path: "MEMORY.md", body: "# Fake\n" })).toMatchObject({ error: "page_protected" });
  });

  it("backfills the recall index when an existing brain started below the recall index version", async () => {
    await inBrain(fakeUser(), (brain, sql) => {
      brain.init();
      sql.exec("INSERT INTO files (path, body, updated_at) VALUES (?, ?, ?)", "notes/fake.md", "# Fake\n\nFake glacier.\n", "2026-12-15T14:05:00.000Z");
      expect(recall(sql, "glacier")).toEqual([]);
      prepare(sql, "2026-12-15T14:05:00.000Z", 1);
      expect(recall(sql, "glacier")).toEqual([]);
      prepare(sql, "2026-12-15T14:05:00.000Z", SCHEMA_VERSION + 1);
      expect(recall(sql, "glacier").map((hit) => hit.ref)).toEqual(["notes/fake.md"]);
    });
  });
});
