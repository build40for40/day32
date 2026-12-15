import { runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SCREEN_TOOL_NAMES } from "@day32/instructions";
import type { LearnerBrain } from "../brain";
import { isBrainError, type Course } from "../contract";
import { getDream, queueDream, saveProposal } from "../learning/dreams";
import { normalizePhase, normalizeStep, reviewStep } from "../learning/plan";
import { saveReflection } from "../learning/reflections";
import { callMcp, callTool, fakeUser, mockWorkos, seedCourse, signInToMcp, stubFor, type WorkosMock } from "../testing";
import { londonDate } from "../time";
import { renderScreen, SCREEN_TOOL_META, SCREEN_URI } from "./screen";
import { SCREEN_HTML } from "./screen-html.generated";

const MCP_APP_MIME = "text/html;profile=mcp-app";

let workos: WorkosMock;
beforeEach(() => {
  workos = mockWorkos();
});
afterEach(() => {
  vi.restoreAllMocks();
});

async function rpc(token: string, method: string, params: Record<string, unknown> = {}): Promise<any> {
  const { result, error } = await (await callMcp(token, method, params)).rpc();
  if (error) throw new Error(`${method} failed: ${error.message}`);
  return result;
}

/** A pending dream on the course with two changes: c1 its next action, c2 a fact to remember. */
function seedDream(sub: string, course: Course): Promise<string> {
  return runInDurableObject(stubFor(sub), async (brain: LearnerBrain) => {
    brain.init();
    const now = new Date();
    const saved = saveReflection(brain.sql, { course_id: course.id, summary: "Fake reflection on a fake week." }, now);
    if (isBrainError(saved)) throw new Error(saved.message);
    const dream = queueDream(brain.sql, saved.reflection.id, now);
    const proposal = {
      summary: "Fake dream summary.",
      changes: [
        { area: "course" as const, target: course.id, field: "next_action", proposed: "Fake revised next action", reason: "Fake reason one.", evidence: "Fake evidence one." },
        { area: "memory" as const, target: null, field: "fact", proposed: "Fake fact to remember.", reason: "Fake reason two.", evidence: "Fake evidence two." },
      ],
    };
    return saveProposal(brain.sql, dream.id, proposal, "fake-model", now).id;
  });
}

const dreamOf = (sub: string, id: string) =>
  runInDurableObject(stubFor(sub), async (brain: LearnerBrain) => {
    brain.init();
    return getDream(brain.sql, id);
  });

describe("the course screen", () => {
  it("is served as an MCP App, opened by show_course and driven by tools the model can't see", async () => {
    const token = await signInToMcp(fakeUser(), workos);
    const { resources } = await rpc(token, "resources/list");
    expect(resources).toContainEqual(expect.objectContaining({ uri: SCREEN_URI, mimeType: MCP_APP_MIME }));
    const { contents } = await rpc(token, "resources/read", { uri: SCREEN_URI });
    expect(contents).toEqual([
      {
        uri: SCREEN_URI,
        mimeType: MCP_APP_MIME,
        text: expect.stringContaining("<script>"),
        _meta: { ui: { prefersBorder: true, csp: { resourceDomains: ["https://fonts.googleapis.com", "https://fonts.gstatic.com"] } } },
      },
    ]);
    expect(contents[0].text).not.toMatch(/<script src=|<link /);

    const { tools } = await rpc(token, "tools/list");
    const meta = (name: string) => tools.find((tool: { name: string }) => tool.name === name)?._meta;
    expect(meta("show_course")).toEqual(SCREEN_TOOL_META);
    expect(SCREEN_TOOL_META).toEqual({ ui: { resourceUri: SCREEN_URI }, "ui/resourceUri": SCREEN_URI });
    expect(Object.values(SCREEN_TOOL_NAMES)).toEqual(["screen_refresh", "screen_confirm_dream", "screen_dismiss_dream"]);
    for (const name of Object.values(SCREEN_TOOL_NAMES)) expect(meta(name)).toEqual({ ui: { visibility: ["app"] } });
    expect(meta("recall")).toBeUndefined();
  });

  it("carries the brand tokens and the drawings, and nothing that scrolls sideways", () => {
    expect(SCREEN_HTML).toContain("<title>Pearl</title>");
    expect(SCREEN_HTML).toContain("--course-ink");
    expect(SCREEN_HTML).toContain("--measure: 38rem");
    expect(SCREEN_HTML).toContain("Georgia, serif");
    for (const drawing of ["kneading dough", "repotting a young plant", "reading in an armchair", "a chess move", "talking over tea"]) expect(SCREEN_HTML).toContain(drawing);
    expect(SCREEN_HTML).not.toMatch(/overflow-x:\s*(auto|scroll)|white-space:\s*nowrap|box-shadow/);
    const widths = [...SCREEN_HTML.matchAll(/(?:min-)?width:\s*(\d+)px/g)].map((match) => Number(match[1]));
    expect(widths.every((width) => width <= 390)).toBe(true);
  });

  it("shows no course until one is planned, then the course and today's step", async () => {
    const sub = fakeUser();
    const token = await signInToMcp(sub, workos);
    const today = londonDate(new Date());
    const empty = await callTool(token, "show_course");
    expect(empty).toMatchObject({ isError: false, data: { today, course: null, today_step: null, dreams: [] } });
    expect(empty.text).toContain("no course yet");

    const { course } = await seedCourse(sub);
    const shown = await callTool(token, "show_course");
    expect(shown.isError).toBe(false);
    expect(shown.data.course).toMatchObject({ id: course.id, title: course.title, colour: "indigo" });
    expect(shown.data.course.topics).toHaveLength(2);
    expect(shown.data.today_step).toEqual(course.steps[0]);
    expect(shown.text).toContain(course.id);
    expect(shown.text).toContain(course.steps[0].id);

    expect((await callTool(token, SCREEN_TOOL_NAMES.refresh, { course_id: course.id })).data).toEqual(shown.data);
    expect((await callTool(token, "show_course", { course_id: "co_aaaaaaaaaa" })).isError).toBe(true);
  });

  it("never shows another person's course", async () => {
    const alice = fakeUser();
    await seedCourse(alice);
    const bob = await signInToMcp(fakeUser(), workos);
    expect((await callTool(bob, SCREEN_TOOL_NAMES.refresh)).data).toMatchObject({ course: null, dreams: [] });
  });

  it("accepts one change of a pending dream, then dismisses the rest", async () => {
    const sub = fakeUser();
    const token = await signInToMcp(sub, workos);
    const { course } = await seedCourse(sub);
    const dreamId = await seedDream(sub, course);

    const shown = await callTool(token, "show_course");
    expect(shown.data.dreams).toEqual([expect.objectContaining({ id: dreamId, status: "pending" })]);
    expect(shown.data.dreams[0].changes.map((change: { id: string; state: string }) => [change.id, change.state])).toEqual([
      ["c1", "pending"],
      ["c2", "pending"],
    ]);
    expect(shown.text).toContain(dreamId);

    const accepted = await callTool(token, SCREEN_TOOL_NAMES.confirmDream, { dream_id: dreamId, change_ids: ["c1"], course_id: course.id });
    expect(accepted.isError).toBe(false);
    expect(accepted.data.course.next_action).toBe("Fake revised next action");
    expect(accepted.data.dreams[0].changes.map((change: { state: string }) => change.state)).toEqual(["accepted", "pending"]);

    const dismissed = await callTool(token, SCREEN_TOOL_NAMES.dismissDream, { dream_id: dreamId, course_id: course.id });
    expect(dismissed).toMatchObject({ isError: false, data: { dreams: [] } });
    expect(dismissed.data.course.next_action).toBe("Fake revised next action");
    expect(await dreamOf(sub, dreamId)).toMatchObject({ status: "confirmed", changes: [{ state: "accepted" }, { state: "dismissed" }] });

    expect((await callTool(token, SCREEN_TOOL_NAMES.confirmDream, { dream_id: dreamId })).isError).toBe(true);
  });
});

describe("renderScreen", () => {
  it("tells the model the screen shows the phase timeline, the due review and the week strip", () => {
    const phase = normalizePhase({ id: "ph_fakephas01", title: "Fake basics", week_start: 1, week_end: 2, status: "active" });
    const next = normalizePhase({ id: "ph_fakephas02", title: "Fake families", week_start: 3, week_end: 4 });
    const review = { ...reviewStep(phase, undefined, () => "st_fakerevw01"), scheduled_date: "2026-12-15" };
    const later = normalizeStep({ id: "st_fakestep02", phase_id: next.id, title: "Fake later", kind: "study", minutes: 30, scheduled_date: "2026-12-16" });
    const course = {
      id: "co_fakecours1",
      title: "Fake course",
      next_action: "Fake next action",
      topics: [],
      phases: [{ ...phase, review_step_id: review.id }, next],
      steps: [review, later],
    } as unknown as Course;
    const text = renderScreen({
      today: "2026-12-15",
      course,
      today_step: review,
      style: { id: "fake-style", title: "Fake style" },
      dreams: [],
      review_due: { kind: "both", phase_id: phase.id, step_id: review.id, date: "2026-12-15" },
      week: [
        { date: "2026-12-15", steps: [review] },
        { date: "2026-12-16", steps: [later] },
      ],
    });
    expect(text).toContain("It shows 2 phases on a timeline, each review as a checkpoint. Current phase: Phase 1 of 2: Fake basics (ph_fakephas01), weeks 1 to 2, active.");
    expect(text).toContain("A phase review is due for Phase 1, Fake basics (ph_fakephas01), together with the weekly check as one sitting.");
    expect(text).toContain("The week strip shows 2 sessions over the next 7 days.");
  });
});
