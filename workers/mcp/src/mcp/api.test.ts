import { env } from "cloudflare:workers";
import { API_NAMES } from "@day32/instructions";
import { describe, expect, it, vi } from "vitest";
import type { Brain } from "../brain";
import { brainError } from "../contract";
import { API_TYPES, brainApi, runScript } from "./api";

const fakeBrain = (overrides: Partial<Record<keyof Brain, unknown>> = {}) => overrides as unknown as Brain;

describe("API_TYPES", () => {
  it("declares every method on brain, once, with its input type and no duplicated field descriptions", () => {
    expect(API_TYPES).toContain("declare const brain: {");
    for (const name of Object.values(API_NAMES)) expect(API_TYPES.split(`\t${name}: (input: `)).toHaveLength(2);
    expect(API_TYPES).not.toMatch(/@param|Output|codemode/);
  });
});

describe("brainApi", () => {
  it("checks the input before it reaches the brain", async () => {
    const remember = vi.fn();
    await expect(brainApi(fakeBrain({ remember })).remember({ fact: 3 })).rejects.toThrow(/^brain\.remember: .*fact/s);
    expect(remember).not.toHaveBeenCalled();
  });

  it("throws a brain error's message and counts only the calls that finished", async () => {
    const calls: string[] = [];
    const api = brainApi(
      fakeBrain({ remember: async () => ({ saved: true, line: "x" }), readPage: async () => brainError("page_not_found", "No page at fake.md.") }),
      (name) => calls.push(name),
    );
    expect(await api.remember({ fact: "Fake fact" })).toEqual({ saved: true });
    await expect(api.readPage({ path: "fake.md" })).rejects.toThrow("brain.readPage: No page at fake.md.");
    expect(calls).toEqual(["remember"]);
  });

  it("refuses a bad page path before it reaches the brain", async () => {
    const writePage = vi.fn();
    const api = brainApi(fakeBrain({ writePage }));
    await expect(api.writePage({ path: "../MEMORY.md", body: "Forged" })).rejects.toThrow(/^brain\.writePage: .*path/s);
    await expect(api.writePage({ path: "fake", body: "Forged" })).rejects.toThrow(/^brain\.writePage: /);
    expect(writePage).not.toHaveBeenCalled();
  });
});

describe("runScript", () => {
  it("chains calls and returns the value and the console lines", async () => {
    const brain = fakeBrain({ remember: async () => ({ saved: true, line: "x" }), recall: async () => [{ source: "page", ref: "MEMORY.md", text: "Fake" }] });
    const run = await runScript(`async () => { await brain.remember({ fact: "Fake fact" }); console.log("fake line"); return (await brain.recall({ query: "fake" })).length; }`, brain, env.LOADER);
    expect(run).toEqual({ result: 1, logs: ["fake line"], calls: ["remember", "recall"] });
  });

  it("has no network and no environment", async () => {
    const run = await runScript(`async () => { const seen = typeof env; await fetch("https://example.com"); return seen; }`, fakeBrain(), env.LOADER);
    expect(run.error).toMatch(/not permitted to access the internet/);
    expect((await runScript("async () => typeof env + typeof LEARNER_BRAIN", fakeBrain(), env.LOADER)).result).toBe("undefinedundefined");
  });
});
