import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createCourseInput } from "../../workers/mcp/src/contract.ts";
import { seedVault, type SeedExecutor } from "./seed.ts";
import type { Vault } from "./types.ts";

function fakeExecutor() {
  const ran: { code: string; at: string }[] = [];
  const exec: SeedExecutor = {
    execute: async (code, at) => {
      ran.push({ code, at });
      if (code.includes("setGoal")) return { text: "gl_fake000001", isError: false };
      if (code.includes("createCourse")) return { text: "co_fake000001", isError: false };
      if (code.includes("FAIL")) return { text: "Error: nope", isError: true };
      return { text: "ok", isError: false };
    },
    course: async (id) => ({ id, title: "Fake course", steps: [{ id: "st_1", title: "Read the paper", kind: "study", minutes: 30 }], topics: [{ id: "tp_1", name: "Basics" }], phases: [{ id: "ph_1" }] }),
  };
  return { ran, exec };
}

describe("seedVault", () => {
  it("seeds in order through brain scripts, resolving goal keys, done steps, topics and phases", async () => {
    const { ran, exec } = fakeExecutor();
    const vault: Vault = {
      clock: "2026-12-15T09:00:00Z",
      profile: { level: "x" },
      goals: [{ key: "g", x: "from", y: "to", at: "2026-11-30T18:00:00Z" }],
      courses: [{ title: "Fake course", goal: "g", done: [{ title: "read the paper", date: "2026-12-01" }] }],
      checks: [{ kind: "quiz", phase: 1, results: [{ topic: "Basics", asked: 2, right: 1 }] }],
      reflections: [{ summary: "Fine", at: "2026-12-06T19:00:00Z" }],
    };
    expect(await seedVault(vault, exec)).toEqual([]);
    expect(ran.map((r) => r.code.match(/brain\.(\w+)/)![1])).toEqual(["setProfile", "setGoal", "createCourse", "logSession", "recordCheck", "reflect"]);
    expect(ran[1].at).toBe("2026-11-30T18:00:00Z");
    expect(ran[2].code).toContain('"goal_id":"gl_fake000001"');
    expect(ran[2].code).not.toContain('"done"');
    expect(ran[3]).toMatchObject({ at: "2026-12-01T19:00:00Z", code: expect.stringContaining('"step_id":"st_1"') });
    expect(ran[4].code).toContain('"topic_id":"tp_1"');
    expect(ran[4].code).toContain('"phase_id":"ph_1"');
  });

  it("collects errors instead of throwing", async () => {
    const { exec } = fakeExecutor();
    const errors = await seedVault({ clock: "2026-12-15T09:00:00Z", courses: [{ legacy: true }, { title: "Fake course", goal: "missing" }], pages: [{ path: "FAIL.md", body: "x" }] }, exec);
    expect(errors).toEqual([expect.stringContaining("legacy"), "course: no seeded goal with key missing", "page FAIL.md: Error: nope"]);
  });
});

describe("scenario vault fixtures", () => {
  it("hold courses that pass the contract's createCourse validation", () => {
    const dir = new URL("../fixtures/vaults/", import.meta.url);
    for (const file of readdirSync(dir)) {
      const vault = JSON.parse(readFileSync(new URL(file, dir), "utf8")) as Vault;
      for (const { at, goal, done, legacy, ...course } of vault.courses ?? []) {
        const parsed = createCourseInput.safeParse(course);
        expect(parsed.success, `${file}: ${parsed.error?.message}`).toBe(true);
      }
    }
  });
});
