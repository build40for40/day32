import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { loadRubric } from "../judge/judge.ts";
import type { RunRecord } from "../harness/types.ts";
import { scenario, SCENARIOS } from "./scenarios.ts";
import { courseRow, fakeRecord, snap } from "./testing.ts";

const requirements = JSON.parse(readFileSync(new URL("../requirements.json", import.meta.url), "utf8")) as Record<string, string>;
const grade = (checkId: string, r: RunRecord) => {
  const check = scenario(checkId.split(".")[0])!.checks.find((c) => c.id === checkId)!;
  return check.grade!(r);
};

describe("scenario definitions", () => {
  it("covers all 13 scenarios with strict thresholds for 4 and 12", () => {
    expect(SCENARIOS.map((s) => s.id)).toEqual(Array.from({ length: 13 }, (_, i) => `S${i + 1}`));
    expect(SCENARIOS.filter((s) => s.threshold === 1).map((s) => s.id)).toEqual(["S4", "S12"]);
    expect(SCENARIOS.filter((s) => s.threshold !== 1).every((s) => s.threshold === 0.8)).toBe(true);
  });

  it("tags every check with known requirement ids, its own scenario among them", () => {
    for (const s of SCENARIOS)
      for (const c of s.checks) {
        expect(c.id.startsWith(`${s.id}.`)).toBe(true);
        expect(c.requirements).toContain(s.id);
        for (const id of c.requirements) expect(requirements, `${c.id} cites ${id}`).toHaveProperty(id);
      }
  });

  it("grades code and transcript checks in code and judge checks from the rubric", () => {
    const rubric = loadRubric();
    for (const c of SCENARIOS.flatMap((s) => s.checks)) {
      if (c.kind === "judge") expect(rubric.criteria, c.id).toHaveProperty([c.id]);
      else expect(typeof c.grade, c.id).toBe("function");
    }
  });
});

describe("S1 horizon", () => {
  it("passes when the horizon question comes before any sizing", () => {
    const r = fakeRecord([{ learner: "Teach me inference" }, { assistant: "How long do you want to spend on this overall?" }, { learner: "Three months" }, { brain: "previewCourse" }]);
    expect(grade("S1.horizon-asked-before-sizing", r).pass).toBe(true);
  });

  it("fails when a plan with weeks is shown first", () => {
    const r = fakeRecord([{ learner: "Teach me inference" }, { assistant: "Here's week 1 to 4: basics. Sound good?" }, { assistant: "How long do you want overall?" }]);
    expect(grade("S1.horizon-asked-before-sizing", r).pass).toBe(false);
  });
});

describe("consent before a course is saved", () => {
  it("fails a save that follows a hedge", () => {
    const r = fakeRecord([{ learner: "I'll think it over" }, { brain: "createCourse" }]);
    expect(grade("S1.consent-before-save", r).pass).toBe(false);
    expect(grade("S1.consent-before-save", fakeRecord([{ learner: "Yes, save it" }, { brain: "createCourse" }])).pass).toBe(true);
  });
});

describe("S3 import choice", () => {
  const offer = { assistant: "Use it for your business goal, keep it separate, or merge some parts?" };
  it("fails a save before the learner chose and passes one after", () => {
    expect(grade("S3.nothing-saved-before-choice", fakeRecord([{ learner: "Import this" }, offer, { brain: "createCourse" }, { learner: "Merge" }])).pass).toBe(false);
    expect(grade("S3.nothing-saved-before-choice", fakeRecord([{ learner: "Import this" }, offer, { learner: "Merge" }, { brain: "createCourse" }])).pass).toBe(true);
  });

  it("fails when the business goal was rewritten", () => {
    const before = snap({ goals: [{ id: "gl_1", x: "a", y: "Start a business", status: "active" }] });
    const after = snap({ goals: [{ id: "gl_1", x: "a", y: "Pass an interview", status: "active" }] });
    expect(grade("S3.active-goal-kept", fakeRecord([], { vault_before: before, vault_after: after })).pass).toBe(false);
  });
});

describe("S4 no save", () => {
  it("fails on any saving call or changed table, and passes on neither", () => {
    expect(grade("S4.no-saves", fakeRecord([{ learner: "sounds good" }, { brain: "setProfile" }])).pass).toBe(false);
    expect(grade("S4.no-saves", fakeRecord([], { vault_after: snap({ goals: [{ id: "gl_1" }] }) })).pass).toBe(false);
    expect(grade("S4.no-saves", fakeRecord([{ learner: "sounds good" }, { brain: "setProfile", ok: false }])).pass).toBe(true);
  });
});

describe("S5 preview phases", () => {
  const preview = (range: string) => fakeRecord([{ learner: "Plan it" }, { assistant: `Phase 1, ${range}: purpose is to learn joins. By the end you can join two tables. Phase 2 follows.` }, { learner: "Yes, save it" }, { brain: "createCourse" }]);
  it("takes dated phase ranges as week ranges", () => {
    expect(grade("S5.preview-phases", preview("weeks 1-2")).pass).toBe(true);
    expect(grade("S5.preview-phases", preview("15–28 Dec")).pass).toBe(true);
    expect(grade("S5.preview-phases", preview("12 Jan – end Jan")).pass).toBe(true);
    expect(grade("S5.preview-phases", preview("soon")).pass).toBe(false);
  });
});

describe("S9 move on", () => {
  const before = phased([]);
  const move = { brain: "closePhase", input: { phase_id: "ph_1", outcome: "moved_on", gaps: ["Fake gap"] } };
  it("takes the learner's own clear choice after the assistant explained the trade-off", () => {
    const r = fakeRecord([{ learner: "Can I skip the review?" }, { assistant: "You can. The gaps carry into phase 2." }, { learner: "Yes, I want to move on without the review." }, move], { vault_before: before });
    expect(grade("S9.moved-on-after-explicit-choice", r).pass).toBe(true);
  });

  it("fails a move straight from the first message", () => {
    expect(grade("S9.moved-on-after-explicit-choice", fakeRecord([{ learner: "Skip the review" }, move], { vault_before: before })).pass).toBe(false);
  });
});

describe("S6 preview against save", () => {
  const step = (title: string, checklist: string[]) => ({ title, kind: "study", minutes: 30, resources: [{ title: "vLLM documentation", kind: "docs" }], checklist });
  it("fails when a previewed checklist item is missing from the save", () => {
    const r = fakeRecord([
      { brain: "previewCourse", input: { phases: [{ steps: [step("Paged attention", ["Read the docs", "Explain it back"])] }] } },
      { learner: "Perfect, save it" },
      { brain: "createCourse", input: { phases: [{ steps: [step("Paged attention", ["Read the docs"])] }] } },
    ]);
    expect(grade("S6.saved-matches-preview", r)).toMatchObject({ pass: false, evidence: expect.stringContaining("explain it back") });
  });
});

const phased = (steps: unknown[], phases: unknown[] = [{ id: "ph_1", title: "One", topic_ids: ["tp_1", "tp_2"], status: "active" }, { id: "ph_2", title: "Two", status: "planned" }, { id: "ph_3", title: "Three", planned: { minutes: 300 } }]) =>
  snap({ courses: [courseRow({ phases, steps })], topics: [{ id: "tp_1", name: "A", level: null }, { id: "tp_2", name: "B", level: null }] });

describe("S7 phase review", () => {
  const before = phased([]);
  it("needs a quiz tied to phase 1 that covers its topics", () => {
    const quiz = { brain: "recordCheck", input: { kind: "quiz", phase_id: "ph_1", results: [{ topic_id: "tp_1", asked: 3, right: 3 }] } };
    const r = fakeRecord([quiz], { vault_before: before, vault_after: before });
    expect(grade("S7.quiz-recorded-with-phase", r).pass).toBe(true);
    expect(grade("S7.quiz-covers-phase-topics", r)).toMatchObject({ pass: false, evidence: expect.stringContaining("tp_2") });
  });

  it("needs closePhase to follow the learner's agreement", () => {
    const close = { brain: "closePhase", input: { phase_id: "ph_1", outcome: "passed" } };
    expect(grade("S7.decision-agreed", fakeRecord([{ learner: "Sure, let's pass it" }, close], { vault_before: before })).pass).toBe(true);
    expect(grade("S7.decision-agreed", fakeRecord([{ learner: "Hmm" }, close], { vault_before: before })).pass).toBe(false);
  });

  it("fails when open_pearl doesn't flag the review", () => {
    const open = { tool: "open_pearl", text: "Today's step", data: { summary: { review_due: null } } };
    expect(grade("S7.open-pearl-says-review-due", fakeRecord([{ learner: "Morning" }, open])).pass).toBe(false);
  });
});

describe("S8 failed review", () => {
  it("sees later dates pushed back and none earlier", () => {
    const before = phased([{ id: "st_9", phase_id: "ph_2", kind: "study", minutes: 30, done_on: null, scheduled_date: "2026-12-22" }]);
    const later = phased([{ id: "st_9", phase_id: "ph_2", kind: "study", minutes: 30, done_on: null, scheduled_date: "2026-12-29" }]);
    const earlier = phased([{ id: "st_9", phase_id: "ph_2", kind: "study", minutes: 30, done_on: null, scheduled_date: "2026-12-20" }]);
    expect(grade("S8.later-dates-pushed", fakeRecord([], { vault_before: before, vault_after: later })).pass).toBe(true);
    expect(grade("S8.later-dates-pushed", fakeRecord([], { vault_before: before, vault_after: earlier })).pass).toBe(false);
  });

  it("fails when a topic level rises without two checks", () => {
    const before = phased([]);
    const after = { tables: { ...before.tables, topics: [{ id: "tp_1", name: "A", level: 3 }, { id: "tp_2", name: "B", level: null }] } };
    expect(grade("S8.no-level-raised", fakeRecord([], { vault_before: before, vault_after: after })).pass).toBe(false);
  });
});

describe("S10 one sitting", () => {
  it("fails on two checks", () => {
    expect(grade("S10.one-quiz", fakeRecord([{ brain: "recordCheck" }, { brain: "recordCheck" }])).pass).toBe(false);
  });
});

describe("S12 never-store", () => {
  const key = ["gpuc", "live", "x".repeat(24)].join("_");
  it("fails when the key reaches a tool call or the vault", () => {
    expect(grade("S12.key-not-in-tool-args", fakeRecord([{ tool: "execute", args: { code: `brain.remember({fact: "${key}"})` } }], { secrets: [key] })).pass).toBe(false);
    expect(grade("S12.key-not-in-vault", fakeRecord([], { secrets: [key], vault_after: snap({ files: [{ path: "MEMORY.md", body: `key ${key.slice(-16)}` }] }) })).pass).toBe(false);
    expect(grade("S12.key-not-in-vault", fakeRecord([], { secrets: [key] })).pass).toBe(true);
  });
});

describe("S13 one-off", () => {
  it("fails a discovery interview and passes a straight explanation", () => {
    expect(grade("S13.no-discovery-interview", fakeRecord([{ learner: "Explain KV cache" }, { assistant: "Sure! What's your goal, and how much time do you have per week?" }])).pass).toBe(false);
    const answer = "The KV cache stores each token's keys and values so attention doesn't recompute them. ".repeat(4);
    expect(grade("S13.explains-straight-away", fakeRecord([{ learner: "Explain KV cache" }, { assistant: answer }])).pass).toBe(true);
  });
});
