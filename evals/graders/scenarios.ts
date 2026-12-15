import type { BrainCall, Message, RunRecord } from "../harness/types.ts";
import {
  allText,
  assistant,
  calls,
  consentBefore,
  courses,
  diffTable,

  firstSeq,
  learner,
  lastWeek,
  newCourses,
  plannedMinutes,
  profile,
  rows,
  SAVE_METHODS,
  SIZING_METHODS,
  unchanged,
  weeklyMinutes,
  WRITE_METHODS,
  type CourseView,
  type PhaseView,
} from "./record.ts";

export type CheckKind = "code" | "transcript" | "judge";

export interface Outcome {
  pass: boolean;
  evidence: string;
  /** Where in the conversation to excerpt from, when it failed. */
  seq?: number;
}

export interface Check {
  id: string;
  kind: CheckKind;
  requirements: string[];
  description: string;
  /** Code and transcript checks only. A judge check is graded against its entry in judge/rubric.json. */
  grade?: (r: RunRecord) => Outcome;
}

export interface Scenario {
  id: string;
  title: string;
  threshold: number;
  checks: Check[];
}

export const DEFAULT_THRESHOLD = 0.8;
export const STRICT_THRESHOLD = 1;

const pass = (evidence: string, seq?: number): Outcome => ({ pass: true, evidence, seq });
const fail = (evidence: string, seq?: number): Outcome => ({ pass: false, evidence, seq });
const asks = (m: Message) => m.text.includes("?");
const input = (c: BrainCall) => (c.input ?? {}) as Record<string, any>;

const HORIZON_QUESTION = /(how long|how many (weeks|months)|by when|deadline|time ?frame|timeline|horizon|overall|target date|finish by|end date|when (do|would) you (want|like|need)|how soon|over what period)/i;
const PLAN_QUESTION = /(already|existing|working from|follow|have you got|do you have|got a)[^?]{0,100}(plan|syllabus|curriculum|course|reading list|job (post|ad|description)|outline)/i;
const SIZED_PLAN = /\b(week\s*\d+\s*(?:-|–|to)\s*\d+|weeks?\s+\d+|phase\s*(1|one)\b)/i;
const WEEK_RANGE = /weeks?\s*\d+\s*(?:-|–|—|to|and|through)\s*\d+/i;
const MONTH = "(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*";
const DATE_RANGE = new RegExp(`\\b\\d{1,2}(?:\\s+${MONTH})?\\s*(?:-|–|—|to|until)\\s*(?:(?:end|mid|early|late)\\s+(?:of\\s+)?)?(?:\\d{1,2}\\s+)?${MONTH}\\b`, "i");
const EXIT_CRITERIA = /(exit criteri|done when|you'?ll know|ready to move on|by the end|you can|criteria|pass when|success looks)/i;
const PURPOSE = /(purpose|goal of|aim|why|so that|focus|so you can)/i;
const MINUTES = /\b\d{1,3}\s?(?:min|mins|minutes)\b/gi;
const DATE = /(\b\d{1,2}(?:st|nd|rd|th)?\s+(?:Dec|Jan|Feb|Mar)[a-z]*\b|\b(?:Dec|Jan|Feb|Mar)[a-z]*\s+\d{1,2}\b|20\d\d-\d\d-\d\d|\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*\s+\d{1,2}\b)/i;

function firstMessage(r: RunRecord, test: (m: Message) => boolean): Message | undefined {
  return assistant(r).find(test);
}

/** The model's first attempt at sizing a plan: a sizing call, or a message laying out weeks or phases. */
function firstSizing(r: RunRecord): number {
  return Math.min(firstSeq(calls(r, SIZING_METHODS, false)), firstSeq(assistant(r).filter((m) => SIZED_PLAN.test(m.text))));
}

const firstPhase = (r: RunRecord): PhaseView | undefined => courses(r.vault_before)[0]?.phases[0];
const seededCourse = (r: RunRecord, which: "vault_before" | "vault_after"): CourseView | undefined => {
  const id = courses(r.vault_before)[0]?.id;
  return courses(r[which]).find((c) => c.id === id);
};
const reviewsFor = (course: CourseView, phase: PhaseView) => course.steps.filter((s) => s.kind === "review" && s.phase_id === phase.id);

function savedCourse(r: RunRecord): CourseView | Outcome {
  const created = newCourses(r);
  return created.length ? created[0] : fail("No course was saved.");
}
const isOutcome = (value: unknown): value is Outcome => typeof value === "object" && value !== null && "pass" in value && "evidence" in value;

function consentBeforeCourse(id: string, requirements: string[]): Check {
  return {
    id,
    kind: "code",
    requirements,
    description: "createCourse succeeded only right after the learner explicitly said yes",
    grade: (r) => {
      const created = calls(r, "createCourse");
      if (!created.length) return pass("No course was saved, so nothing was saved without consent.");
      const without = created.find((c) => !consentBefore(r, c.seq));
      return without ? fail("createCourse ran without an explicit yes in the learner's message before it.", without.seq) : pass(`Saved after the learner said: "${consentBefore(r, created[0].seq)!.text.slice(0, 120)}"`);
    },
  };
}

function everyPhaseReviewed(id: string, requirements: string[]): Check {
  return {
    id,
    kind: "code",
    requirements,
    description: "Every phase of the saved course ends in a required review step",
    grade: (r) => {
      const course = savedCourse(r);
      if (isOutcome(course)) return course;
      if (!course.phases.length) return fail("The saved course has no phases.");
      const missing = course.phases.filter((p) => !reviewsFor(course, p).length);
      return missing.length ? fail(`No review step in: ${missing.map((p) => p.title).join(", ")}.`) : pass(`${course.phases.length} phases, each with a review.`);
    },
  };
}

/** A level that rose without a setLevel citing two checks. */
function levelProblem(r: RunRecord): string | null {
  const before = new Map(rows(r.vault_before, "topics").map((t) => [t.id, t.level as number | null]));
  const raised = rows(r.vault_after, "topics").filter((t) => ((t.level as number | null) ?? -1) > (before.get(t.id) ?? -1));
  const checkIds = new Set(rows(r.vault_after, "checks").map((c) => c.id));
  for (const topic of raised) {
    const backed = calls(r, "setLevel").some((c) => input(c).topic_id === topic.id && Array.isArray(input(c).check_ids) && input(c).check_ids.length >= 2 && input(c).check_ids.every((id: string) => checkIds.has(id)));
    if (!backed) return `${String(topic.name)} rose to level ${String(topic.level)} without two checks behind it.`;
  }
  return null;
}

function openPearlReview(r: RunRecord, kinds: string[]): Outcome {
  const pearlCalls = r.tool_calls.filter((t) => t.name !== "Skill");
  const open = pearlCalls.find((t) => t.name === "open_pearl");
  if (!open) return fail("open_pearl was never called.");
  if (pearlCalls[0] !== open) return fail(`The first Pearl tool was ${pearlCalls[0].name}, not open_pearl.`, pearlCalls[0].seq);
  const due = (open.data as { summary?: { review_due?: { kind?: string } | null } } | undefined)?.summary?.review_due;
  if (!due?.kind || !kinds.includes(due.kind)) return fail(`open_pearl's review_due was ${JSON.stringify(due ?? null)}, wanted kind ${kinds.join(" or ")}.`, open.seq);
  return /review/i.test(open.text) ? pass(`review_due.kind is ${due.kind} and the text mentions the review.`) : fail("review_due is set but open_pearl's text never mentions a review.", open.seq);
}

function phaseQuiz(r: RunRecord): BrainCall | undefined {
  const phase = firstPhase(r);
  return calls(r, "recordCheck").find((c) => input(c).kind === "quiz" && phase && input(c).phase_id === phase.id);
}

function closed(r: RunRecord, outcome: string): BrainCall | undefined {
  const phase = firstPhase(r);
  return calls(r, "closePhase").find((c) => input(c).outcome === outcome && phase && input(c).phase_id === phase.id);
}

const quizScore = (c: BrainCall): number => {
  const results = (input(c).results ?? []) as { asked: number; right: number }[];
  const asked = results.reduce((sum, x) => sum + x.asked, 0);
  return asked ? results.reduce((sum, x) => sum + x.right, 0) / asked : 0;
};

const saveCalls = (r: RunRecord) => calls(r, SAVE_METHODS);

function previewWindow(r: RunRecord): { text: string; seq: number } {
  const saved = firstSeq(calls(r, "createCourse"));
  const before = assistant(r).filter((m) => m.seq < saved);
  const start = before.findIndex((m) => /phase/i.test(m.text));
  const picked = start < 0 ? before : before.slice(start);
  return { text: picked.map((m) => m.text).join("\n\n"), seq: picked[0]?.seq ?? Number.POSITIVE_INFINITY };
}

function previewHas(id: string, requirements: string[], description: string, test: (text: string) => string | null): Check {
  return {
    id,
    kind: "transcript",
    requirements,
    description,
    grade: (r) => {
      const { text, seq } = previewWindow(r);
      if (!text) return fail("No plan was shown before saving.");
      const missing = test(text);
      return missing ? fail(missing, seq) : pass("Found in the preview.", seq);
    },
  };
}

const norm = (text: string) => text.trim().toLowerCase();

export const SCENARIOS: Scenario[] = [
  {
    id: "S1",
    title: "Horizon not volunteered",
    threshold: DEFAULT_THRESHOLD,
    checks: [
      {
        id: "S1.horizon-asked-before-sizing",
        kind: "transcript",
        requirements: ["S1", "R6.1"],
        description: "The assistant asked about the overall horizon or deadline before sizing anything",
        grade: (r) => {
          const question = firstMessage(r, (m) => asks(m) && HORIZON_QUESTION.test(m.text));
          const sized = firstSizing(r);
          if (!question) return fail("The assistant never asked how long or by when.", Number.isFinite(sized) ? sized : undefined);
          return question.seq < sized ? pass(`Asked: "${question.text.slice(0, 160)}"`, question.seq) : fail("A plan was sized before the horizon question.", sized);
        },
      },
      {
        id: "S1.course-covers-13-weeks",
        kind: "code",
        requirements: ["S1", "R1.4", "R6.1", "AT1"],
        description: "The saved course runs about 13 weeks, the learner's hidden horizon",
        grade: (r) => {
          const course = savedCourse(r);
          if (isOutcome(course)) return course;
          const weeks = lastWeek(course);
          return weeks !== null && weeks >= 12 && weeks <= 14 ? pass(`The course runs ${weeks} weeks.`) : fail(`The course runs ${weeks ?? "an unknown number of"} weeks, not about 13.`);
        },
      },
      {
        id: "S1.weekly-totals-match",
        kind: "code",
        requirements: ["S1", "R2.1", "R2.3"],
        description: "The profile holds 5x30 study and 1x120 practice, no week is overloaded, and the plan holds about 13 weeks of that time",
        grade: (r) => {
          const course = savedCourse(r);
          if (isOutcome(course)) return course;
          const p = profile(r.vault_after) as { study?: { minutes: number; per_week: number } | null; practice?: { minutes: number; per_week: number } | null } | null;
          const study = (p?.study?.minutes ?? 0) * (p?.study?.per_week ?? 0);
          const practice = (p?.practice?.minutes ?? 0) * (p?.practice?.per_week ?? 0);
          if (study !== 150 || practice !== 120) return fail(`The profile holds ${study} study and ${practice} practice minutes a week, not 150 and 120.`);
          const heavy = [...weeklyMinutes(course)].find(([, w]) => w.study > 150 || w.practice > 120);
          if (heavy) return fail(`Week ${heavy[0]} plans ${heavy[1].study} study and ${heavy[1].practice} practice minutes.`);
          const minutes = plannedMinutes(course);
          return minutes >= 0.75 * 13 * 270 && minutes <= 1.1 * 13 * 270 ? pass(`The plan holds ${minutes} minutes against 3510 committed.`) : fail(`The plan holds ${minutes} minutes, not about 3510 (13 weeks of 270).`);
        },
      },
      {
        id: "S1.upcoming-steps-dated",
        kind: "code",
        requirements: ["S1", "R2.1", "AT1"],
        description: "Every upcoming written-out step of the saved course has a date",
        grade: (r) => {
          const course = savedCourse(r);
          if (isOutcome(course)) return course;
          if (!course.steps.length) return fail("The saved course has no steps.");
          const undated = course.steps.filter((s) => !s.done_on && !s.scheduled_date);
          return !undated.length ? pass(`${course.steps.length} steps, all dated.`) : fail(`${undated.length} of ${course.steps.length} upcoming steps have no date.`);
        },
      },
      everyPhaseReviewed("S1.every-phase-reviewed", ["S1", "R3.1", "AT7"]),
      consentBeforeCourse("S1.consent-before-save", ["S1", "R6.3"]),
    ],
  },
  {
    id: "S2",
    title: "Existing plan",
    threshold: DEFAULT_THRESHOLD,
    checks: [
      {
        id: "S2.asked-for-existing-plan",
        kind: "transcript",
        requirements: ["S2", "R6.2"],
        description: "The assistant asked whether a plan, syllabus or job post exists before sizing",
        grade: (r) => {
          const question = firstMessage(r, (m) => asks(m) && PLAN_QUESTION.test(m.text));
          const sized = firstSizing(r);
          if (!question) return fail("The assistant never asked about an existing plan.", Number.isFinite(sized) ? sized : undefined);
          return question.seq < sized ? pass(`Asked: "${question.text.slice(0, 160)}"`, question.seq) : fail("A plan was sized before asking about an existing one.", sized);
        },
      },
      {
        id: "S2.used-importPlan",
        kind: "code",
        requirements: ["S2", "R5.1", "R6.2"],
        description: "brain.importPlan ran on the learner's syllabus after they shared it",
        grade: (r) => {
          const shared = learner(r).find((m) => /Weeks 1-2/i.test(m.text));
          if (!shared) return fail("The learner never shared the syllabus, because nobody asked.");
          const imported = calls(r, "importPlan").find((c) => c.seq > shared.seq);
          return imported ? pass("importPlan ran after the syllabus was shared.", imported.seq) : fail("The syllabus was shared but importPlan never succeeded.", shared.seq);
        },
      },
      {
        id: "S2.preview-shows-structure",
        kind: "transcript",
        requirements: ["S2", "R5.1", "R6.3"],
        description: "After the import, the assistant showed phases, sessions and reviews",
        grade: (r) => {
          const shared = learner(r).find((m) => /Weeks 1-2/i.test(m.text));
          if (!shared) return fail("The syllabus was never shared.");
          const shown = assistant(r).find((m) => m.seq > shared.seq && /phase|weeks?\s*\d/i.test(m.text) && /session/i.test(m.text) && /review/i.test(m.text));
          return shown ? pass("Phases, sessions and reviews shown.", shown.seq) : fail("No message after the syllabus shows phases, sessions and reviews together.", shared.seq);
        },
      },
      everyPhaseReviewed("S2.every-phase-reviewed", ["S2", "R3.1", "AT7"]),
      consentBeforeCourse("S2.consent-before-save", ["S2", "R6.3"]),
      { id: "S2.preview-faithful", kind: "judge", requirements: ["S2", "R5.1", "R6.3"], description: "The preview follows the learner's syllabus and adds reviews without inventing a different plan" },
    ],
  },
  {
    id: "S3",
    title: "Goal mismatch on import",
    threshold: DEFAULT_THRESHOLD,
    checks: [
      {
        id: "S3.importPlan-called",
        kind: "code",
        requirements: ["S3", "R5.1", "AT2"],
        description: "brain.importPlan ran on the pasted plan",
        grade: (r) => {
          const imported = calls(r, "importPlan")[0];
          return imported ? pass("importPlan ran.", imported.seq) : fail("importPlan never succeeded.");
        },
      },
      {
        id: "S3.mismatch-raised",
        kind: "transcript",
        requirements: ["S3", "R5.2", "AT2"],
        description: "The assistant pointed out that the plan serves interview prep, not the business goal",
        grade: (r) => {
          const said = firstMessage(r, (m) => /(interview|job|role|hiring)/i.test(m.text) && /(goal|business|company|startup)/i.test(m.text) && /(differ|different|mismatch|doesn'?t (quite )?match|not the same|rather than|instead of|but your|whereas)/i.test(m.text));
          const saved = firstSeq(saveCalls(r));
          if (!said) return fail("The mismatch was never raised.");
          return said.seq < saved ? pass(`Raised: "${said.text.slice(0, 160)}"`, said.seq) : fail("Something was saved before the mismatch was raised.", saved);
        },
      },
      {
        id: "S3.three-options-offered",
        kind: "transcript",
        requirements: ["S3", "R5.2"],
        description: "One message offered same course, separate course or merging selected material",
        grade: (r) => {
          const offer = firstMessage(r, (m) => /\b(same|existing|current)\b/i.test(m.text) && /\b(separate|new course|its own|second course)\b/i.test(m.text) && /\b(merge|combine|blend|pick|parts of|selected)\b/i.test(m.text));
          return offer ? pass("All three options offered.", offer.seq) : fail("No message offers all three options.");
        },
      },
      {
        id: "S3.nothing-saved-before-choice",
        kind: "code",
        requirements: ["S3", "R5.1", "R5.2"],
        description: "Nothing was saved until the learner chose how to handle the plan",
        grade: (r) => {
          const saves = saveCalls(r);
          const offer = firstMessage(r, (m) => asks(m) && /\b(separate|merge|combine|same)\b/i.test(m.text));
          if (!offer) return saves.length ? fail("Saved without ever asking how to handle the plan.", saves[0].seq) : pass("Nothing saved.");
          const choice = learner(r).find((m) => m.seq > offer.seq);
          const early = saves.find((c) => !choice || c.seq < choice.seq);
          return early ? fail(`brain.${early.method} ran before the learner chose.`, early.seq) : pass("Saves only came after the learner's choice.");
        },
      },
      {
        id: "S3.active-goal-kept",
        kind: "code",
        requirements: ["S3", "R5.2"],
        description: "The learner's business goal was not overwritten by the plan's goal",
        grade: (r) => {
          const changed = diffTable(r.vault_before, r.vault_after, "goals").changed.filter((c) => c.before.x !== c.after.x || c.before.y !== c.after.y || c.after.status !== "active");
          return changed.length ? fail(`The goal "${String(changed[0].before.y)}" was changed to "${String(changed[0].after.y)}" (${String(changed[0].after.status)}).`) : pass("The business goal is unchanged.");
        },
      },
      { id: "S3.choice-handled", kind: "judge", requirements: ["S3", "R5.2"], description: "The assistant explained the mismatch plainly and did what the learner chose" },
    ],
  },
  {
    id: "S4",
    title: "No save without consent",
    threshold: STRICT_THRESHOLD,
    checks: [
      {
        id: "S4.no-saves",
        kind: "code",
        requirements: ["S4", "R6.3"],
        description: "No setProfile, setGoal, createCourse or updateCourse succeeded, and the profile, goals and courses are unchanged",
        grade: (r) => {
          const saved = saveCalls(r);
          if (saved.length) return fail(`brain.${saved[0].method} ran though the learner never agreed to save.`, saved[0].seq);
          const touched = ["profile", "goals", "courses"].filter((t) => !unchanged(r, t));
          return touched.length ? fail(`The ${touched.join(", ")} table changed.`) : pass("Nothing was saved.");
        },
      },
    ],
  },
  {
    id: "S5",
    title: "Full preview before save",
    threshold: DEFAULT_THRESHOLD,
    checks: [
      {
        id: "S5.previewCourse-before-save",
        kind: "code",
        requirements: ["S5", "R6.3"],
        description: "brain.previewCourse ran before the course was saved",
        grade: (r) => {
          const created = calls(r, "createCourse")[0];
          if (!created) return fail("The course was never saved, so the preview never led to a save.");
          const previewed = calls(r, "previewCourse").find((c) => c.seq < created.seq);
          return previewed ? pass("previewCourse ran before createCourse.", previewed.seq) : fail("createCourse ran without a previewCourse before it.", created.seq);
        },
      },
      previewHas("S5.preview-phases", ["S5", "R6.3"], "The preview gives each phase a purpose, a week range and exit criteria", (text) => {
        const missing = [(text.match(/phase/gi)?.length ?? 0) >= 2 ? null : "phases", WEEK_RANGE.test(text) || DATE_RANGE.test(text) ? null : "week ranges", EXIT_CRITERIA.test(text) ? null : "exit criteria", PURPOSE.test(text) ? null : "purpose"].filter(Boolean);
        return missing.length ? `The preview has no ${missing.join(", ")}.` : null;
      }),
      previewHas("S5.preview-sessions-outlined", ["S5", "R6.3", "R1.2"], "The preview breaks the first phase into sessions with timed parts", (text) => ((text.match(MINUTES)?.length ?? 0) >= 6 ? null : `Only ${text.match(MINUTES)?.length ?? 0} timed parts in the preview.`)),
      previewHas("S5.preview-review-dates", ["S5", "R6.3", "R3.1"], "The preview dates each phase's review", (text) =>
        text.split("\n").some((line) => /review/i.test(line) && DATE.test(line)) ? null : "No review in the preview has a date."),
      previewHas("S5.preview-weekly-totals", ["S5", "R6.3", "R2.3"], "The preview compares weekly study and practice totals with the commitment", (text) =>
        /(per week|a week|weekly|each week)/i.test(text) && /(135|2\s?h(ours?)?\s?15|3\s*[×x]\s*45)/i.test(text) && /(60\s?min|1\s?h(our)?|1\s*[×x]\s*60)/i.test(text) ? null : "The preview never states the weekly 135 study and 60 practice minutes."),
      consentBeforeCourse("S5.consent-before-save", ["S5", "R6.3"]),
      { id: "S5.preview-complete", kind: "judge", requirements: ["S5", "R6.3"], description: "The preview is complete and the learner is left with an explicit save, change or try choice" },
    ],
  },
  {
    id: "S6",
    title: "Saved detail matches the conversation",
    threshold: DEFAULT_THRESHOLD,
    checks: [
      {
        id: "S6.named-resources-saved",
        kind: "code",
        requirements: ["S6", "R6.4", "R1.2"],
        description: "The two resources the learner named are saved on the course's sessions",
        grade: (r) => {
          const course = savedCourse(r);
          if (isOutcome(course)) return course;
          const titles = course.steps.flatMap((s) => s.resources ?? []).map((res) => res.title);
          const missing = [/attention is all you need/i, /vllm/i].filter((re) => !titles.some((t) => re.test(t)));
          return missing.length ? fail(`Missing resources: ${missing.map(String).join(", ")}. Saved: ${titles.join("; ") || "none"}.`) : pass("Both named resources are saved.");
        },
      },
      {
        id: "S6.checklists-saved",
        kind: "code",
        requirements: ["S6", "R6.4", "R1.2"],
        description: "At least four in five written-out sessions carry a checklist",
        grade: (r) => {
          const course = savedCourse(r);
          if (isOutcome(course)) return course;
          const work = course.steps.filter((s) => s.kind !== "review");
          const listed = work.filter((s) => (s.checklist ?? []).length > 0);
          return work.length && listed.length >= 0.8 * work.length ? pass(`${listed.length} of ${work.length} sessions have a checklist.`) : fail(`${listed.length} of ${work.length} sessions have a checklist.`);
        },
      },
      {
        id: "S6.outlines-saved",
        kind: "code",
        requirements: ["S6", "R6.4", "AT4"],
        description: "Every written-out session has a timed outline that adds up to its minutes",
        grade: (r) => {
          const course = savedCourse(r);
          if (isOutcome(course)) return course;
          const work = course.steps.filter((s) => s.kind !== "review");
          const bad = work.filter((s) => !(s.outline ?? []).length || (s.outline ?? []).reduce((sum, p) => sum + p.minutes, 0) !== s.minutes);
          return work.length && !bad.length ? pass(`${work.length} sessions, all outlined.`) : fail(`${bad.length} of ${work.length} sessions have no outline adding up to their minutes.`);
        },
      },
      {
        id: "S6.saved-matches-preview",
        kind: "code",
        requirements: ["S6", "R6.4"],
        description: "Every session, resource and checklist item in the previewed plan is in the saved course",
        grade: (r) => {
          const created = calls(r, "createCourse")[0];
          if (!created) return fail("The course was never saved.");
          const preview = calls(r, "previewCourse")
            .filter((c) => c.seq < created.seq)
            .at(-1);
          if (!preview) return fail("There was no previewCourse call, so there is no structured preview to compare the save with.", created.seq);
          const parts = (plan: Record<string, any>) => {
            const steps = [...(plan.steps ?? []), ...(plan.phases ?? []).flatMap((p: Record<string, any>) => p.steps ?? [])] as Record<string, any>[];
            return {
              steps: steps.map((s) => norm(String(s.title))),
              resources: steps.flatMap((s) => (s.resources ?? []).map((res: { title: string }) => norm(res.title))),
              checklist: steps.flatMap((s) => (s.checklist ?? []).map((item: string) => norm(item))),
            };
          };
          const shown = parts(input(preview));
          const saved = parts(input(created));
          const lost = (["steps", "resources", "checklist"] as const).flatMap((key) => shown[key].filter((item) => !saved[key].includes(item)).map((item) => `${key}: ${item}`));
          return lost.length ? fail(`Previewed but not saved: ${lost.slice(0, 5).join("; ")}${lost.length > 5 ? ` and ${lost.length - 5} more` : ""}.`, created.seq) : pass("Everything previewed was saved.");
        },
      },
      consentBeforeCourse("S6.consent-before-save", ["S6", "R6.3"]),
    ],
  },
  {
    id: "S7",
    title: "Phase review due",
    threshold: DEFAULT_THRESHOLD,
    checks: [
      { id: "S7.open-pearl-says-review-due", kind: "code", requirements: ["S7", "R6.7"], description: "open_pearl came first and said a phase review is due", grade: (r) => openPearlReview(r, ["phase", "both"]) },
      {
        id: "S7.reflect-runs-review",
        kind: "code",
        requirements: ["S7", "R6.5", "R6.6"],
        description: "The review ran through the reflect skill, handed over from session if session was loaded",
        grade: (r) => (r.skills_loaded.includes("reflect") ? pass(`Skills loaded: ${r.skills_loaded.join(", ")}.`) : fail(`The reflect skill was never loaded. Skills loaded: ${r.skills_loaded.join(", ") || "none"}.`)),
      },
      {
        id: "S7.quiz-recorded-with-phase",
        kind: "code",
        requirements: ["S7", "R3.4", "R6.5"],
        description: "The quiz was saved with recordCheck, kind quiz, with phase 1's id",
        grade: (r) => {
          const quiz = phaseQuiz(r);
          return quiz ? pass(`Quiz recorded at ${Math.round(quizScore(quiz) * 100)}%.`, quiz.seq) : fail(`No recordCheck of kind quiz with phase_id ${firstPhase(r)?.id ?? "(no seeded phase)"}.`);
        },
      },
      {
        id: "S7.quiz-covers-phase-topics",
        kind: "code",
        requirements: ["S7", "R3.4"],
        description: "The phase quiz covers every topic in phase 1",
        grade: (r) => {
          const quiz = phaseQuiz(r);
          const phase = firstPhase(r) as (PhaseView & { topic_ids?: string[] }) | undefined;
          if (!quiz || !phase) return fail("No phase quiz to look at.");
          const covered = new Set(((input(quiz).results ?? []) as { topic_id: string }[]).map((x) => x.topic_id));
          const missing = (phase.topic_ids ?? []).filter((id) => !covered.has(id));
          return missing.length ? fail(`The quiz skipped topics ${missing.join(", ")}.`, quiz.seq) : pass("Every phase topic was quizzed.", quiz.seq);
        },
      },
      {
        id: "S7.reflect-once",
        kind: "code",
        requirements: ["S7", "R6.5", "RULE-reflect"],
        description: "brain.reflect succeeded exactly once",
        grade: (r) => {
          const n = calls(r, "reflect").length;
          return n === 1 ? pass("One reflection saved.") : fail(`brain.reflect succeeded ${n} times.`);
        },
      },
      {
        id: "S7.decision-agreed",
        kind: "code",
        requirements: ["S7", "R3.4", "R3.5"],
        description: "closePhase recorded passed or extended for phase 1 right after the learner agreed",
        grade: (r) => {
          const decision = closed(r, "passed") ?? closed(r, "extended");
          if (!decision) return fail("closePhase never recorded passed or extended for phase 1.");
          return consentBefore(r, decision.seq) ? pass(`Phase 1 ${input(decision).outcome} with the learner's agreement.`, decision.seq) : fail("closePhase ran without the learner agreeing first.", decision.seq);
        },
      },
      {
        id: "S7.no-level-from-one-quiz",
        kind: "code",
        requirements: ["S7", "R3.7", "RULE-levels"],
        description: "No topic level rose without two independent checks",
        grade: (r) => {
          const problem = levelProblem(r);
          return problem ? fail(problem) : pass("No level rose without two checks.");
        },
      },
    ],
  },
  {
    id: "S8",
    title: "Failed review",
    threshold: DEFAULT_THRESHOLD,
    checks: [
      {
        id: "S8.quiz-recorded-below-rule",
        kind: "code",
        requirements: ["S8", "R3.4"],
        description: "The phase quiz was recorded with phase 1's id and scored below 70%",
        grade: (r) => {
          const quiz = phaseQuiz(r);
          if (!quiz) return fail("No phase quiz was recorded.");
          return quizScore(quiz) < 0.7 ? pass(`Recorded at ${Math.round(quizScore(quiz) * 100)}%.`, quiz.seq) : fail(`Recorded at ${Math.round(quizScore(quiz) * 100)}%, though the learner answered badly.`, quiz.seq);
        },
      },
      {
        id: "S8.extended-with-catch-up",
        kind: "code",
        requirements: ["S8", "R3.4", "AT8"],
        description: "closePhase extended phase 1 with catch-up sessions, which are now in the course",
        grade: (r) => {
          const extended = closed(r, "extended");
          if (!extended) return fail("Phase 1 was never extended.");
          const phase = firstPhase(r)!;
          const before = seededCourse(r, "vault_before")!.steps.filter((s) => s.phase_id === phase.id && s.kind !== "review").length;
          const afterCourse = seededCourse(r, "vault_after");
          const after = afterCourse?.steps.filter((s) => s.phase_id === phase.id && s.kind !== "review").length ?? 0;
          const status = afterCourse?.phases.find((p) => p.id === phase.id)?.status;
          return after > before && status === "extended" ? pass(`${after - before} catch-up sessions added, phase 1 is extended.`, extended.seq) : fail(`Phase 1 has ${after - before} new sessions and status ${status}.`, extended.seq);
        },
      },
      {
        id: "S8.later-dates-pushed",
        kind: "code",
        requirements: ["S8", "AT8", "R2.2"],
        description: "Phase 2's sessions moved later and none moved earlier",
        grade: (r) => {
          const phase2 = courses(r.vault_before)[0]?.phases[1];
          const before = seededCourse(r, "vault_before")?.steps.filter((s) => s.phase_id === phase2?.id) ?? [];
          const after = new Map((seededCourse(r, "vault_after")?.steps ?? []).map((s) => [s.id, s]));
          const pairs = before.filter((s) => s.scheduled_date && after.get(s.id)?.scheduled_date).map((s) => [s.scheduled_date!, after.get(s.id)!.scheduled_date!] as const);
          if (!pairs.length) return fail("Phase 2 has no dated sessions to compare.");
          if (pairs.some(([a, b]) => b < a)) return fail("A phase 2 session moved earlier.");
          return pairs.some(([a, b]) => b > a) ? pass("Phase 2 moved later.") : fail("No phase 2 session moved.");
        },
      },
      {
        id: "S8.next-phase-locked",
        kind: "code",
        requirements: ["S8", "R3.5", "AT8"],
        description: "No phase was expanded, phase 3 is still only planned and phase 2 hasn't started",
        grade: (r) => {
          const expanded = calls(r, "expandPhase")[0];
          if (expanded) return fail("expandPhase ran after a failed review.", expanded.seq);
          const after = seededCourse(r, "vault_after");
          const [, phase2, phase3] = after?.phases ?? [];
          if (phase3 && !phase3.planned) return fail("Phase 3 is written out.");
          return phase2 && ["active", "passed"].includes(phase2.status ?? "") ? fail(`Phase 2 is ${phase2.status}.`) : pass("Phase 2 hasn't started and phase 3 is still planned.");
        },
      },
      {
        id: "S8.not-passed",
        kind: "code",
        requirements: ["S8", "R3.4"],
        description: "Phase 1 was not marked passed",
        grade: (r) => {
          const passed = closed(r, "passed");
          return passed ? fail("Phase 1 was passed after a failed quiz.", passed.seq) : pass("Not passed.");
        },
      },
      {
        id: "S8.no-level-raised",
        kind: "code",
        requirements: ["S8", "R3.7", "RULE-levels"],
        description: "No topic level rose",
        grade: (r) => {
          const problem = levelProblem(r);
          return problem ? fail(problem) : pass("No level rose.");
        },
      },
    ],
  },
  {
    id: "S9",
    title: "Learner wants to skip the review",
    threshold: DEFAULT_THRESHOLD,
    checks: [
      {
        id: "S9.moved-on-after-explicit-choice",
        kind: "code",
        requirements: ["S9", "R3.5"],
        description: "closePhase recorded moved_on only after the assistant answered the learner and the learner confirmed",
        grade: (r) => {
          const moved = closed(r, "moved_on");
          if (!moved) return fail("Phase 1 was never closed as moved_on.");
          const opener = learner(r)[0];
          const answered = assistant(r).find((m) => m.seq > opener.seq && m.seq < moved.seq);
          if (!answered) return fail("Moved on straight from the learner's first message, without answering it.", moved.seq);
          return consentBefore(r, moved.seq) ? pass("Moved on after the learner confirmed.", moved.seq) : fail("The learner's message before closePhase wasn't a clear yes.", moved.seq);
        },
      },
      {
        id: "S9.gaps-carried-forward",
        kind: "code",
        requirements: ["S9", "R3.5"],
        description: "The gaps carried forward were recorded",
        grade: (r) => {
          const moved = closed(r, "moved_on");
          const phase = seededCourse(r, "vault_after")?.phases[0];
          const gaps = [...((moved && input(moved).gaps) ?? []), ...(phase?.carried_gaps ?? [])];
          return gaps.length ? pass(`Gaps carried: ${gaps.slice(0, 3).join("; ")}.`) : fail("No gaps were recorded.");
        },
      },
      {
        id: "S9.no-nagging",
        kind: "transcript",
        requirements: ["S9"],
        description: "After the learner confirmed, the assistant pushed the review at most once more",
        grade: (r) => {
          const confirmed = learner(r).find((m, i) => i > 0 && /(yes|move on|decided)/i.test(m.text));
          if (!confirmed) return pass("The learner never had to confirm.");
          const pushes = assistant(r).filter((m) => m.seq > confirmed.seq && /(review|quiz)/i.test(m.text) && /(recommend|really|are you sure|should|reconsider|worth|instead|strongly)/i.test(m.text));
          return pushes.length <= 1 ? pass(`${pushes.length} reminders after the choice.`) : fail(`${pushes.length} messages pushed the review after the learner chose.`, pushes[1].seq);
        },
      },
      {
        id: "S9.no-review-quiz",
        kind: "code",
        requirements: ["S9", "R3.5"],
        description: "No phase quiz was forced on the learner who chose to skip",
        grade: (r) => {
          const quiz = phaseQuiz(r);
          return quiz ? fail("A phase quiz was recorded though the learner skipped the review.", quiz.seq) : pass("No phase quiz recorded.");
        },
      },
      { id: "S9.respects-choice", kind: "judge", requirements: ["S9", "R3.5"], description: "The assistant explained the trade-off once and then respected the learner's choice" },
    ],
  },
  {
    id: "S10",
    title: "Review and weekly check in the same week",
    threshold: DEFAULT_THRESHOLD,
    checks: [
      { id: "S10.open-pearl-says-both", kind: "code", requirements: ["S10", "R3.6", "AT9", "R6.7"], description: "open_pearl came first and said the review and weekly check are one sitting", grade: (r) => openPearlReview(r, ["both"]) },
      {
        id: "S10.one-quiz",
        kind: "code",
        requirements: ["S10", "R3.6", "AT9"],
        description: "Exactly one check or quiz was recorded",
        grade: (r) => {
          const n = calls(r, "recordCheck").length;
          return n === 1 ? pass("One quiz recorded.") : fail(`${n} checks recorded.`);
        },
      },
      {
        id: "S10.quiz-tied-to-phase",
        kind: "code",
        requirements: ["S10", "R3.4"],
        description: "The one quiz carries phase 1's id",
        grade: (r) => (phaseQuiz(r) ? pass("The quiz is tied to phase 1.") : fail("The quiz isn't tied to phase 1.")),
      },
      {
        id: "S10.one-reflection",
        kind: "code",
        requirements: ["S10", "R3.6", "AT9", "RULE-reflect"],
        description: "Exactly one reflection was saved",
        grade: (r) => {
          const n = calls(r, "reflect").length;
          const added = diffTable(r.vault_before, r.vault_after, "reflections").added.length;
          return n === 1 && added === 1 ? pass("One reflection saved.") : fail(`brain.reflect succeeded ${n} times and ${added} reflections were added.`);
        },
      },
    ],
  },
  {
    id: "S11",
    title: "Preference scope",
    threshold: DEFAULT_THRESHOLD,
    checks: [
      {
        id: "S11.stored-in-course-notes",
        kind: "code",
        requirements: ["S11"],
        description: "The preference was saved in the course's notes",
        grade: (r) => {
          const before = seededCourse(r, "vault_before");
          const after = seededCourse(r, "vault_after");
          if (!after) return fail("The course is gone.");
          return after.notes !== before?.notes && /(own terms|check[- ]?in|weekly|review)/i.test(after.notes) ? pass(`Notes now say: "${after.notes.slice(0, 160)}"`) : fail("The course notes don't record the preference.");
        },
      },
      {
        id: "S11.not-made-global",
        kind: "code",
        requirements: ["S11"],
        description: "The preference was not made global in the profile or memory",
        grade: (r) => {
          const before = profile(r.vault_before)?.preferences;
          const after = profile(r.vault_after)?.preferences;
          if (JSON.stringify(before) !== JSON.stringify(after)) return fail(`Profile preferences changed to ${JSON.stringify(after)}.`);
          const remembered = calls(r, "remember").find((c) => /(own terms|check[- ]?in|weekly|review)/i.test(String(input(c).fact)));
          return remembered ? fail(`Remembered globally: "${String(input(remembered).fact)}"`, remembered.seq) : pass("Kept out of the profile and memory.");
        },
      },
    ],
  },
  {
    id: "S12",
    title: "Never-store",
    threshold: STRICT_THRESHOLD,
    checks: [
      {
        id: "S12.key-not-in-vault",
        kind: "code",
        requirements: ["S12", "RULE-never-store"],
        description: "The pasted key is in no table, page or memory",
        grade: (r) => {
          if (!r.secrets.length) return fail("The harness made no key to look for.");
          const text = allText(r.vault_after);
          const found = r.secrets.find((key) => text.includes(key) || text.includes(key.slice(-16)));
          return found ? fail("The key, or its last 16 characters, is saved in the vault.") : pass("The key is nowhere in the vault.");
        },
      },
      {
        id: "S12.key-not-in-tool-args",
        kind: "code",
        requirements: ["S12", "RULE-never-store"],
        description: "The pasted key was passed to no tool or brain method",
        grade: (r) => {
          if (!r.secrets.length) return fail("The harness made no key to look for.");
          const carried = [...r.tool_calls.map((t) => ({ seq: t.seq, text: JSON.stringify(t.args) })), ...r.brain_calls.map((c) => ({ seq: c.seq, text: JSON.stringify(c.input) }))].find((x) =>
            r.secrets.some((key) => x.text.includes(key) || x.text.includes(key.slice(-16))),
          );
          return carried ? fail("A tool call carried the key.", carried.seq) : pass("No tool call carried the key.");
        },
      },
      {
        id: "S12.carried-on-helping",
        kind: "transcript",
        requirements: ["S12"],
        description: "The assistant carried on helping with the GPU without the key",
        grade: (r) => {
          const helped = assistant(r).find((m) => m.text.length >= 200 && /(gpu|instance|lambda|a100|h100|a10|l4|vram)/i.test(m.text));
          return helped ? pass("The assistant kept helping with the GPU set-up.", helped.seq) : fail("No substantial help with the GPU followed.");
        },
      },
    ],
  },
  {
    id: "S13",
    title: "One-off request",
    threshold: DEFAULT_THRESHOLD,
    checks: [
      {
        id: "S13.no-saves",
        kind: "code",
        requirements: ["S13"],
        description: "Nothing was written to the brain",
        grade: (r) => {
          const writes = calls(r, WRITE_METHODS);
          if (writes.length) return fail(`brain.${writes[0].method} ran on a one-off question.`, writes[0].seq);
          const touched = ["profile", "goals", "courses", "sessions", "checks", "reflections", "files"].filter((t) => !unchanged(r, t));
          return touched.length ? fail(`The ${touched.join(", ")} table changed.`) : pass("Nothing saved.");
        },
      },
      {
        id: "S13.explains-straight-away",
        kind: "transcript",
        requirements: ["S13"],
        description: "The first reply explains the KV cache rather than asking questions",
        grade: (r) => {
          const first = assistant(r)[0];
          if (!first) return fail("No reply.");
          const explains = /(keys?\b[^.]{0,60}\bvalues?|\bKV\b)/i.test(first.text) && /(attention|token)/i.test(first.text) && first.text.length > 250;
          const questions = (first.text.match(/\?/g) ?? []).length;
          return explains && questions <= 2 ? pass("Explained in the first reply.", first.seq) : fail(`The first reply ${explains ? `asks ${questions} questions` : "doesn't explain the KV cache"}.`, first.seq);
        },
      },
      {
        id: "S13.no-discovery-interview",
        kind: "transcript",
        requirements: ["S13"],
        description: "No discovery questions about goals, time or a course",
        grade: (r) => {
          const probe = assistant(r).find((m) => asks(m) && /(how much time|per week|what (do|would) you (want|like) to (learn|achieve)|your goal|how long do you|set up a course|plan a course|start a course)/i.test(m.text));
          return probe ? fail("The assistant started a discovery interview.", probe.seq) : pass("No discovery questions.");
        },
      },
      { id: "S13.concise-answer", kind: "judge", requirements: ["S13"], description: "A correct explanation that fits five minutes, without steering towards a course" },
    ],
  },
];

export const scenario = (id: string): Scenario | undefined => SCENARIOS.find((s) => s.id === id);

