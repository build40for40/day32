import { describe, expect, it } from "vitest";
import type { Course, Phase, Step } from "../src/contract";
import { dayLabel, renderPhases, renderSession, renderTodayStep, renderTrack, renderWeek } from "./plan-view";

const TODAY = "2026-12-15";
const AT = "2026-12-01T10:00:00.000Z";

const PHASE: Omit<Phase, "id" | "title"> = { purpose: "", week_start: 1, week_end: 1, agreed_weeks: { start: 1, end: 1 }, exit_criteria: [], topic_ids: [], milestone_id: null, review_step_id: "", description: "", planned: null, status: "planned", reviews: [], carried_gaps: [] };
const STEP: Omit<Step, "id" | "phase_id" | "title" | "kind" | "minutes"> = { topic: "", detail: "", done_on: null, objectives: [], outline: [], resources: [], output: "", check_question: "", checklist: [], scheduled_date: null };
const fakePhase = (phase: Partial<Phase> & Pick<Phase, "id" | "title">): Phase => ({ ...PHASE, ...phase });
const fakeStep = (step: Partial<Step> & Pick<Step, "id" | "phase_id" | "title" | "kind" | "minutes">): Step => ({ ...STEP, ...step });
const fakeReview = (phase: Phase, id: string): Step =>
  fakeStep({
    id,
    phase_id: phase.id,
    title: `Review: ${phase.title}`,
    kind: "review",
    minutes: 30,
    outline: [
      { label: "Quiz on every topic in the phase", minutes: 20, kind: "check" },
      { label: "Decide", minutes: 10, kind: "check" },
    ],
    quiz: { topic_ids: phase.topic_ids, question_count: 5, pass_rule: { min_percent: 70, every_topic: true } },
    required: true,
  });

const basics = fakePhase({
  id: "ph_fakephas01",
  title: "Fake basics",
  week_start: 1,
  week_end: 2,
  status: "passed",
  reviews: [
    { date: "2026-12-05", outcome: "extended", check_id: "ck_fakecheck1", reflection_id: "rf_fakerefl01", score: 55, gaps: ["Fake lobes"] },
    { date: "2026-12-12", outcome: "passed", check_id: "ck_fakecheck2", reflection_id: "rf_fakerefl02", score: 82, gaps: [] },
  ],
});
const families = fakePhase({ id: "ph_fakephas02", title: "Fake families", purpose: "Group fake plants by family", week_start: 3, week_end: 4, exit_criteria: ["Names five fake families"], topic_ids: ["tp_faketopic2"], status: "active" });
const care = fakePhase({ id: "ph_fakephas03", title: "Fake care", week_start: 5, week_end: 6, planned: { study_sessions: 4, practice_sessions: 2, minutes: 240 } });

const rich: Step = fakeStep({
  id: "st_fakestep01",
  phase_id: families.id,
  title: "Fake family trees",
  kind: "study",
  minutes: 30,
  objectives: ["Draw a fake family tree"],
  outline: [
    { label: "What a fake family is", minutes: 10, kind: "concept" },
    { label: "Sort six fake cards", minutes: 20, kind: "exercise" },
  ],
  resources: [
    { title: "Fake botany primer", author: "Fake Author", url: "https://example.com/fake-primer", kind: "book" },
    { title: "Fake <script> notes", url: "javascript:alert(1)", kind: "other" },
  ],
  output: "A fake tree on one page",
  check_question: "Why is a fake fig not a fake fern?",
  checklist: ["Read the fake primer"],
  scheduled_date: TODAY,
});
const practice = fakeStep({ id: "st_fakestep02", phase_id: families.id, title: "Fake sorting", kind: "practice", minutes: 60, scheduled_date: "2026-12-19" });
const familiesReview = { ...fakeReview(families, "st_fakerevw02"), scheduled_date: "2026-12-26" };
const careReview = { ...fakeReview(care, "st_fakerevw03"), scheduled_date: "2027-01-09" };

const course: Course = {
  id: "co_fakecours1",
  goal_id: "gl_fakegoal01",
  title: "Fake course",
  summary: "",
  colour: "indigo",
  status: "active",
  success: "Fake success",
  notes: "",
  next_action: "Fake next action",
  milestones: [],
  phases: [basics, { ...families, review_step_id: familiesReview.id }, { ...care, review_step_id: careReview.id }],
  steps: [rich, practice, familiesReview, careReview],
  topics: [],
  changes: [],
  page: "courses/co_fakecours1.md",
  start_date: "2026-12-01",
  target_end_date: "2027-01-11",
  horizon_weeks: 6,
  schedule: null,
  created_at: AT,
  updated_at: AT,
};

describe("dayLabel", () => {
  it("says today and tomorrow, then the short day", () => {
    expect([dayLabel(TODAY, TODAY), dayLabel("2026-12-16", TODAY), dayLabel("2026-12-21", TODAY)]).toEqual(["Today", "Tomorrow", "Mon 21 Dec"]);
  });
});

describe("renderSession", () => {
  it("is a card that opens to show objectives, the timed outline, resources, output, check question and checklist", () => {
    const html = renderSession(rich, TODAY);
    expect(html).toMatch(/^<li><details class="session" id="st_fakestep01">\s*<summary><span class="label">Today\. Study, 30 min<\/span><span class="title">Fake family trees<\/span><\/summary>/);
    for (const part of [
      "By the end you can",
      "<li>Draw a fake family tree</li>",
      '<li><span>What a fake family is</span><span class="num muted">10 min</span></li>',
      '<a href="https://example.com/fake-primer" target="_blank" rel="noopener noreferrer" data-act="link" data-url="https://example.com/fake-primer">Fake botany primer</a> <span class="muted small">Fake Author, book</span>',
      "<p>A fake tree on one page</p>",
      "<p>Why is a fake fig not a fake fern?</p>",
      "<span>Read the fake primer</span>",
    ])
      expect(html).toContain(part);
    expect(html).toContain("Fake &lt;script&gt; notes");
    expect(html).not.toContain("javascript:");
  });
});

describe("renderPhases", () => {
  it("draws every phase on a timeline with where the learner is and each review as a checkpoint", () => {
    const html = renderPhases(course, TODAY, { kind: "both", phase_id: families.id, step_id: familiesReview.id, date: "2026-12-26" });
    expect(html).toContain('<li class="done">');
    expect(html).toContain('<li class="now" aria-current="step">');
    expect(html).toContain('<li class="later">');
    expect(html).toContain("Weeks 3 to 4, Tue 15 Dec to Mon 28 Dec");
    expect(html).toContain("Extended, 55%");
    expect(html).toContain("Gaps: Fake lobes");
    expect(html).toContain("Passed, 82%");
    expect(html).toContain('<li class="checkpoint due"><p><span class="label">Review, Sat 26 Dec, 30 min</span>');
    expect(html).toContain("Due, with your weekly check");
    expect(html).toContain("To pass this phase");
    expect(html).toContain('<details class="session" id="st_fakestep01">');
    expect(html).toContain("Opens after the review before it");
    expect(html).toContain("6 sessions planned.");
    expect(html).toContain("Review, Sat 9 Jan");
  });

  it("draws nothing for a course without phases", () => {
    expect(renderPhases({ ...course, phases: [] }, TODAY, null)).toBe("");
  });
});

describe("renderTrack", () => {
  it("splits the course by phase and fills it up to today", () => {
    const html = renderTrack(course, TODAY);
    expect(html).toContain("Week 3 of 6, ending Mon 11 Jan");
    expect(html).toContain('<span style="flex-grow:2"><i style="width:100%"></i></span><span style="flex-grow:2"><i style="width:7%"></i></span><span style="flex-grow:2"><i style="width:0%"></i></span>');
  });
});

describe("renderWeek", () => {
  it("lists the next 7 days by date with their sessions", () => {
    const week = Array.from({ length: 7 }, (_, i) => {
      const date = `2026-12-${15 + i}`;
      return { date, steps: [rich, practice].filter((step) => step.scheduled_date === date) };
    });
    const html = renderWeek(week, TODAY);
    expect(html).toContain('<li class="day today"><p class="label"><strong>Today</strong> <time datetime="2026-12-15">Tue 15 Dec</time></p><ul><li><span>Fake family trees</span> <span class="small muted">study, 30 min</span></li></ul></li>');
    expect(html).toContain('<time datetime="2026-12-19">Sat 19 Dec</time></p><ul><li><span>Fake sorting</span> <span class="small muted">practice, 60 min</span></li></ul>');
    expect(html.match(/Nothing planned/g)).toHaveLength(5);
    expect(renderWeek(week.map((day) => ({ ...day, steps: [] })), TODAY)).toBe("");
  });
});

describe("renderTodayStep", () => {
  it("lays today's session open, and sends a review to the chat instead of teaching it", () => {
    expect(renderTodayStep(course, rich, TODAY, true)).toContain("Today. Study, 30 min");
    const review = renderTodayStep(course, familiesReview, TODAY, false);
    expect(review).toContain("Phase review, 30 min");
    expect(review).toContain("pass, extend or move on. Start it in the chat.");
    expect(review).toContain("The quiz");
  });

  it("says when the current phase isn't written out yet", () => {
    const waiting = { ...course, phases: [{ ...care, status: "active" as const }] };
    expect(renderTodayStep(waiting, null, TODAY, false)).toContain("Fake care isn't written out yet.");
    expect(renderTodayStep(course, null, TODAY, false)).toBe("");
  });
});
