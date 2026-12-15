import { describe, expect, it } from "vitest";
import type { Course, Dream, Step } from "../contract";
import { normalizeStep } from "./plan";
import { renderCourse, renderDream, renderHistory, renderLevel, renderStep, renderStyle } from "./render";

const AT = "2026-12-14T10:00:00.000Z";

const doneStep: Step = normalizeStep({ id: "st_fakestep01", title: "Fake reading", kind: "study", minutes: 20, topic: "Fake topic", detail: "", done_on: "2026-12-14" });
const nextStep: Step = normalizeStep({ id: "st_fakestep02", title: "Fake drill", kind: "practice", minutes: 15, topic: "", detail: "Fake detail", done_on: null });

const course: Course = {
  id: "co_fakecours1",
  goal_id: "gl_fakegoal01",
  title: "Fake course",
  summary: "A fake summary.",
  colour: "indigo",
  status: "active",
  success: "Fake success",
  notes: "",
  next_action: "Fake next action",
  milestones: [
    { id: "ms_fakemile01", title: "Fake first milestone", done: true },
    { id: "ms_fakemile02", title: "Fake second milestone", done: false },
  ],
  phases: [],
  steps: [doneStep, nextStep],
  topics: [
    { id: "tp_faketopic1", course_id: "co_fakecours1", position: 0, name: "Fake topic", prerequisites: [], level: null, evidence: [], gaps: ["Fake gap"], updated_at: AT },
    { id: "tp_faketopic2", course_id: "co_fakecours1", position: 1, name: "Other fake topic", prerequisites: ["Fake topic"], level: 3, evidence: ["2026-12-14: level 3. Fake."], gaps: [], updated_at: AT },
  ],
  changes: [{ date: "2026-12-01", reason: "Created" }],
  page: "courses/co_fakecours1.md",
  start_date: "2026-12-01",
  target_end_date: null,
  horizon_weeks: null,
  schedule: null,
  created_at: AT,
  updated_at: AT,
};

const dream: Dream = {
  id: "dr_fakedream1",
  reflection_id: "rf_fakerefl01",
  course_id: "co_fakecours1",
  status: "pending",
  summary: "Fake summary",
  changes: [
    { id: "c1", area: "course", target: "co_fakecours1", field: "next_action", current: "Fake next action", proposed: "Fake better action", reason: "Fake reason", evidence: "Fake evidence", state: "pending" },
    { id: "c2", area: "memory", target: null, field: "fact", current: null, proposed: "Fake fact", reason: "Fake reason", evidence: "", state: "accepted" },
  ],
  model: "fake-model",
  attempts: 1,
  error: "",
  created_at: AT,
  updated_at: AT,
};

describe("renderLevel", () => {
  it("reads a level out of five, or says it isn't assessed", () => {
    expect(renderLevel(3)).toBe("3/5");
    expect(renderLevel(0)).toBe("0/5");
    expect(renderLevel(null)).toBe("not yet assessed");
  });
});

describe("renderStep", () => {
  it("shows the id, kind, minutes and whether it's done", () => {
    expect(renderStep(doneStep)).toBe("st_fakestep01: Fake reading (study, 20 min, Fake topic, done 2026-12-14).");
    expect(renderStep(nextStep)).toBe("st_fakestep02: Fake drill (practice, 15 min, upcoming). Fake detail.");
  });
});

describe("renderCourse", () => {
  it("lists the ids, topic levels, milestones, done and upcoming steps and the page", () => {
    const text = renderCourse(course);
    for (const part of [
      "# Fake course (co_fakecours1)",
      "Next action: Fake next action.",
      "- tp_faketopic1: Fake topic, level not yet assessed. Gaps: Fake gap.",
      "- tp_faketopic2: Other fake topic, level 3/5. Needs: Fake topic. Latest evidence: 2026-12-14: level 3. Fake.",
      "- [x] Fake first milestone",
      "- [ ] Fake second milestone",
      "1 step done, 1 upcoming.",
      `Done:\n- ${renderStep(doneStep)}`,
      `Upcoming:\n- ${renderStep(nextStep)}`,
      "- 2026-12-01: Created",
      "Notes page: courses/co_fakecours1.md",
    ])
      expect(text).toContain(part);
    expect(text).not.toContain("## Notes\n");
  });
});

describe("renderDream", () => {
  it("shows each change as current against proposed, with its state", () => {
    const text = renderDream(dream);
    expect(text).toContain("Dream dr_fakedream1 (pending on co_fakecours1, from reflection rf_fakerefl01 on 2026-12-14). Fake summary.");
    expect(text).toContain('- c1 [pending] course co_fakecours1 next_action: "Fake next action" -> "Fake better action". Why: Fake reason. Evidence: Fake evidence.');
    expect(text).toContain('- c2 [accepted] memory fact: new -> "Fake fact". Why: Fake reason.');
  });
});

describe("renderHistory", () => {
  it("says when there's nothing in the range", () => {
    expect(renderHistory({ from: "2026-12-01", to: "2026-12-14", sessions: [], checks: [], reflections: [] })).toBe("No sessions, checks or reflections from 2026-12-01 to 2026-12-14.");
  });

  it("lists sessions, checks and reflections with their ids", () => {
    const text = renderHistory({
      from: "2026-12-01",
      to: "2026-12-14",
      sessions: [{ id: "se_fakesess01", course_id: "co_fakecours1", step_id: "st_fakestep01", date: "2026-12-14", kind: "study", minutes: 20, summary: "Fake session", learner_notes: "", topic_ids: [], created_at: AT }],
      checks: [
        {
          id: "ck_fakecheck1",
          course_id: "co_fakecours1",
          phase_id: null,
          date: "2026-12-14",
          kind: "quiz",
          results: [{ topic_id: "tp_faketopic1", topic: "Fake topic", asked: 5, right: 4, skipped: 1, hints: 0, gaps: [], notes: "" }],
          created_at: AT,
        },
      ],
      reflections: [],
    });
    expect(text).toContain("- 2026-12-14 se_fakesess01: study, 20 min, on co_fakecours1, step st_fakestep01. Fake session.");
    expect(text).toContain("  - Fake topic (tp_faketopic1): 4/5 right, 1 skipped.");
    expect(text).not.toContain("Reflections");
  });
});

describe("renderStyle", () => {
  it("gives the skill word for word, then its notice", () => {
    expect(renderStyle({ id: "fake-style", title: "Fake style", description: "Fake.", skill: "# Fake skill\n\nFake body.", notice: "Fake notice." })).toBe("# Fake skill\n\nFake body.\n\nFake notice.");
  });
});
