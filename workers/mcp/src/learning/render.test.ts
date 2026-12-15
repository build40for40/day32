import { describe, expect, it } from "vitest";
import type { Course, Dream, Step } from "../contract";
import { normalizePhase, normalizeStep, reviewStep } from "./plan";
import { phaseLabel, renderCourse, renderDream, renderHistory, renderLevel, renderPhaseLine, renderStep, renderStepDetail, renderStyle } from "./render";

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

const basics = normalizePhase({ id: "ph_fakephas01", title: "Fake basics", purpose: "Know the fake leaf shapes", week_start: 1, week_end: 2, exit_criteria: ["Sorts ten fake leaves"], topic_ids: ["tp_faketopic1"], status: "passed", reviews: [{ date: "2026-12-12", outcome: "passed", check_id: "ck_fakecheck1", reflection_id: "rf_fakerefl01", score: 82, gaps: [] }] });
const families = normalizePhase({ id: "ph_fakephas02", title: "Fake families", purpose: "Group fake plants by family", week_start: 3, week_end: 4, exit_criteria: ["Names five fake families", "Explains why two fake plants are related"], topic_ids: ["tp_faketopic2"], milestone_id: "ms_fakemile02", status: "active" });
const later = normalizePhase({ id: "ph_fakephas03", title: "Fake care", week_start: 5, week_end: 6, description: "Watering and light for fake plants", planned: { study_sessions: 4, practice_sessions: 2, minutes: 240 } });
const basicsReview = { ...reviewStep(basics, undefined, () => "st_fakerevw01"), done_on: "2026-12-12" };
const richStep: Step = normalizeStep({
  id: "st_fakestep03",
  phase_id: families.id,
  title: "Fake family trees",
  kind: "study",
  minutes: 30,
  topic: "Other fake topic",
  detail: "How fake families branch",
  objectives: ["Draw a fake family tree"],
  outline: [
    { label: "What a fake family is", minutes: 10, kind: "concept" },
    { label: "Sort six fake cards", minutes: 20, kind: "exercise" },
  ],
  resources: [{ title: "Fake botany primer", author: "Fake Author", url: "https://example.com/fake-primer", kind: "book" }],
  output: "A fake tree on one page",
  check_question: "Why is a fake fig not a fake fern?",
  checklist: ["Read the fake primer", "Sort the fake cards"],
  scheduled_date: "2026-12-21",
});
const familiesReview = { ...reviewStep(families, undefined, () => "st_fakerevw02"), scheduled_date: "2026-12-26" };
const laterReview = { ...reviewStep(later, undefined, () => "st_fakerevw03"), scheduled_date: "2027-01-09" };
const phased: Course = {
  ...course,
  phases: [
    { ...basics, review_step_id: basicsReview.id },
    { ...families, review_step_id: familiesReview.id },
    { ...later, review_step_id: laterReview.id },
  ],
  steps: [{ ...doneStep, phase_id: basics.id }, basicsReview, richStep, familiesReview, laterReview],
  horizon_weeks: 6,
  target_end_date: "2027-01-11",
  schedule: { study_days: ["Mon", "Wed"], practice_days: ["Sat"] },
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
    expect(renderStep({ ...nextStep, scheduled_date: "2026-12-16" })).toBe("st_fakestep02: Fake drill (practice, 15 min, scheduled Wed 2026-12-16). Fake detail.");
  });
});

describe("renderStepDetail", () => {
  it("lays out objectives, the timed outline, resources, output, check question and checklist", () => {
    expect(renderStepDetail(richStep)).toBe(
      [
        "  Objectives: Draw a fake family tree.",
        "  Outline: What a fake family is (concept, 10 min); Sort six fake cards (exercise, 20 min).",
        "  Resources: Fake botany primer by Fake Author (book, https://example.com/fake-primer).",
        "  Output: A fake tree on one page.",
        "  Check question: Why is a fake fig not a fake fern?",
        "  Checklist: Read the fake primer; Sort the fake cards.",
      ].join("\n"),
    );
    expect(renderStepDetail(nextStep)).toBe("");
  });

  it("gives a review its quiz and pass rule", () => {
    expect(renderStepDetail(familiesReview)).toContain("  Quiz: 5 questions on tp_faketopic2. Pass at 70% with every topic passing.");
  });
});

describe("phaseLabel and renderPhaseLine", () => {
  it("names a phase by its number, and says when the next one waits on its review", () => {
    expect(phaseLabel(phased, families.id)).toBe("Phase 2, Fake families (ph_fakephas02)");
    expect(renderPhaseLine(phased, phased.phases[1])).toBe("Phase 2 of 3: Fake families (ph_fakephas02), weeks 3 to 4, active. Phase 3 stays locked until this phase's review is logged.");
  });
});

describe("renderCourse", () => {
  it("shows the timeline, every phase with its weeks, exit criteria, review and dated sessions in full", () => {
    const text = renderCourse(phased);
    for (const part of [
      "## Timeline\nStarts Tue 2026-12-01, ends Mon 2027-01-11, 6 weeks. Study on Mon, Wed, practice on Sat.",
      "### Phase 1: Fake basics (ph_fakephas01), weeks 1 to 2, passed.",
      "Reviews so far: 2026-12-12 passed, 82%.",
      "### Phase 2: Fake families (ph_fakephas02), weeks 3 to 4, active, you are here.",
      "Purpose: Group fake plants by family.",
      "Exit criteria: Names five fake families; Explains why two fake plants are related.",
      "Topics: Other fake topic.",
      "Milestone: Fake second milestone.",
      "Review: st_fakerevw02, Sat 2026-12-26, 30 min, required.",
      `- ${renderStep(richStep)}\n${renderStepDetail(richStep)}`,
      "st_fakestep03: Fake family trees (study, 30 min, Other fake topic, scheduled Mon 2026-12-21). How fake families branch.",
      "### Phase 3: Fake care (ph_fakephas03), weeks 5 to 6, not started. Locked until phase 2's review is logged.",
      "Not written out yet: 4 study sessions and 2 practice sessions, 240 min in all.",
      "Review: st_fakerevw03, Sat 2027-01-09, 30 min, required.",
    ])
      expect(text).toContain(part);
    expect(text).not.toContain("## Steps");
    expect(text.indexOf("### Phase 3")).toBeLessThan(text.indexOf("## Changes"));
  });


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
