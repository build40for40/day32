import type { CreateCourseInput, PhaseInput, StepInput } from "../../workers/mcp/src/contract";

export const START = "2026-12-21";
export const HORIZON_END = "2027-03-21";
export const SCHEDULE = { study_days: ["Mon", "Tue", "Wed", "Thu", "Fri"], practice_days: ["Sat"] } as const;

export const TOPICS = ["Fake serving basics", "Fake batching and KV cache", "Fake quantisation", "Fake routing and cost", "Fake market map"];
export const MILESTONES = ["Fake model served end to end", "Fake serving cost halved", "Fake router choosing models", "Fake opportunity sized"];

export const RICH_STEP: StepInput = {
  title: "Fake read on what a KV cache stores",
  kind: "study",
  minutes: 30,
  topic: TOPICS[1],
  detail: "Fake detail on attention keys and values.",
  objectives: ["Fake: explain what a KV cache stores", "Fake: estimate its memory per token"],
  outline: [
    { label: "Fake reading on attention", minutes: 10, kind: "reading" },
    { label: "Fake worked memory estimate", minutes: 15, kind: "example" },
    { label: "Fake check question", minutes: 5, kind: "check" },
  ],
  resources: [
    { title: "Fake paper on paged attention", author: "Fake Author", url: "https://example.com/fake-paged-attention", kind: "paper" },
    { title: "Fake serving docs", kind: "docs" },
  ],
  output: "A fake one-paragraph memory estimate",
  check_question: "Fake: why does the cache grow with sequence length?",
  checklist: ["Fake: read section 2", "Fake: write the estimate"],
};

export const study = (n: number, topic: string): StepInput => ({
  title: `Fake study ${n} on ${topic}`,
  kind: "study",
  minutes: 30,
  topic,
  outline: [
    { label: "Fake reading", minutes: 10, kind: "reading" },
    { label: "Fake example", minutes: 15, kind: "example" },
    { label: "Fake check", minutes: 5, kind: "check" },
  ],
});

export const practice = (n: number, topic: string): StepInput => ({
  title: `Fake practice ${n} on ${topic}`,
  kind: "practice",
  minutes: 120,
  topic,
  output: `Fake build ${n}`,
});

/** Five 30-minute studies and a 120-minute practice a week, with one study fewer in the last week so the review takes its place. */
export function weeksOfSteps(weeks: number, topics: string[], from = 1): StepInput[] {
  const steps: StepInput[] = [];
  let n = from;
  for (let week = 1; week <= weeks; week++) {
    const studies = week === weeks ? 4 : 5;
    for (let i = 0; i < studies; i++) steps.push(study(n++, topics[(n - from) % topics.length]));
    steps.push(practice(n++, topics[0]));
  }
  return steps;
}

const phase = (title: string, weekStart: number, weekEnd: number, topics: string[], milestone: string, extra: Partial<PhaseInput>): PhaseInput => ({
  title,
  purpose: `Fake purpose of ${title}`,
  week_start: weekStart,
  week_end: weekEnd,
  exit_criteria: [`Fake exit: can explain ${topics.join(" and ")}`, `Fake exit: built something with ${topics[0]}`],
  topics,
  milestone,
  description: `Fake description of ${title}`,
  ...extra,
});

/**
 * The course from the brief: 13 weeks of 5 x 30 minutes study and 1 x 120 minutes practice. Four phases, the first two
 * written out, 74 sessions plus four reviews, which fits the commitment to the minute: 1950 study and 1560 practice.
 */
export function thirteenWeekCourse(goalId?: string, overrides: Partial<CreateCourseInput> = {}): CreateCourseInput {
  const phaseOne = weeksOfSteps(3, TOPICS.slice(0, 2));
  phaseOne[1] = RICH_STEP;
  return {
    goal_id: goalId,
    title: "Fake AI inference for founders",
    summary: "A fake course from serving a model to sizing a business.",
    colour: "indigo",
    success: "Fake: sizes an inference business opportunity with real numbers",
    notes: "Fake notes",
    next_action: "Fake: read the first serving page",
    milestones: MILESTONES.map((title) => ({ title, done: false })),
    topics: TOPICS.map((name) => ({ name })),
    start_date: START,
    horizon_weeks: 13,
    schedule: { study_days: [...SCHEDULE.study_days], practice_days: [...SCHEDULE.practice_days] },
    phases: [
      phase("Fake serving fundamentals", 1, 3, TOPICS.slice(0, 2), MILESTONES[0], { steps: phaseOne }),
      phase("Fake making it cheap", 4, 6, [TOPICS[2]], MILESTONES[1], { steps: weeksOfSteps(3, [TOPICS[2]], 100) }),
      phase("Fake routing", 7, 10, [TOPICS[3]], MILESTONES[2], { planned: { study_sessions: 19, practice_sessions: 4, minutes: 19 * 30 + 4 * 120 } }),
      phase("Fake market map", 11, 13, [TOPICS[4]], MILESTONES[3], { planned: { study_sessions: 14, practice_sessions: 3, minutes: 14 * 30 + 3 * 120 } }),
    ],
    ...overrides,
  } as CreateCourseInput;
}

/** Two one-week phases: phase 1 ends in its review within days, which the review and gate tests need. */
export function shortCourse(goalId?: string, overrides: Partial<CreateCourseInput> = {}): CreateCourseInput {
  return {
    goal_id: goalId,
    title: "Fake two-week sprint on serving",
    summary: "A fake short course.",
    colour: "moss",
    success: "Fake: serves a model and halves its cost",
    next_action: "Fake: start the first study",
    milestones: [{ title: MILESTONES[0], done: false }, { title: MILESTONES[1], done: false }],
    topics: TOPICS.slice(0, 3).map((name) => ({ name })),
    start_date: START,
    horizon_weeks: 3,
    schedule: { study_days: [...SCHEDULE.study_days], practice_days: [...SCHEDULE.practice_days] },
    phases: [
      phase("Fake week one", 1, 1, TOPICS.slice(0, 2), MILESTONES[0], { steps: weeksOfSteps(1, TOPICS.slice(0, 2)) }),
      phase("Fake week two", 2, 2, [TOPICS[2]], MILESTONES[1], { steps: weeksOfSteps(1, [TOPICS[2]], 50) }),
      phase("Fake week three", 3, 3, [TOPICS[2]], MILESTONES[1], { planned: { study_sessions: 4, practice_sessions: 1, minutes: 4 * 30 + 120 } }),
    ],
    ...overrides,
  } as CreateCourseInput;
}

/** The shape createCourse took before phases: a flat list of steps. */
export function flatCourse(goalId?: string): CreateCourseInput {
  return {
    goal_id: goalId,
    title: "Fake flat course from before phases",
    summary: "A fake course with only steps.",
    colour: "clay",
    success: "Fake: explains batching",
    next_action: "Fake: read the batching page",
    milestones: [{ title: "Fake batching understood", done: false }],
    topics: [{ name: TOPICS[1] }],
    steps: [study(1, TOPICS[1]), study(2, TOPICS[1]), practice(3, TOPICS[1])],
  } as CreateCourseInput;
}
