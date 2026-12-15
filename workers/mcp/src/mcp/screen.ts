import { RESOURCE_MIME_TYPE, RESOURCE_URI_META_KEY } from "@modelcontextprotocol/ext-apps/server";
import type { McpServer } from "@modelcontextprotocol/server";
import { CONNECTOR_NAME, SCREEN_TOOL_NAMES, SCREEN_TOOLS, SHOW_COURSE_TOOL, type ToolWording } from "@day32/instructions";
import type { z } from "zod";
import { isBrainError, saveNotesInput, startLessonInput, screenDreamInput, screenRefreshInput, showCourseInput, type BrainError, type DreamDecision, type Lesson, type ScreenState, type ToolReply } from "../contract";
import type { Brain } from "../brain";
import { currentPhase, isExpanded } from "../learning/plan";
import { phaseLabel, renderPhaseLine, renderStep } from "../learning/render";
import { SCREEN_HTML } from "./screen-html.generated";

export const SCREEN_URI = "ui://pearl/course.html";
const SCREEN_NAME = `${CONNECTOR_NAME} course`;

/** Tool `_meta` for MCP Apps hosts: the screen to draw, under both the current key and the older flat one some hosts still read. */
export const SCREEN_TOOL_META = { ui: { resourceUri: SCREEN_URI }, [RESOURCE_URI_META_KEY]: SCREEN_URI };
const APP_ONLY_META = { ui: { visibility: ["app"] } };
const SCREEN_UI = { prefersBorder: true, csp: { resourceDomains: ["https://fonts.googleapis.com", "https://fonts.gstatic.com"] } };

export type Register = <S extends z.ZodObject>(
  tool: ToolWording,
  schema: S,
  run: (brain: Brain, input: z.infer<S>) => Promise<ToolReply | BrainError>,
  meta?: Record<string, unknown>,
) => void;

export function renderScreen(state: ScreenState): string {
  const lines = [`The ${CONNECTOR_NAME} course screen is open on ${state.today}.`];
  const { course } = state;
  if (course) {
    lines.push(`Course: ${course.title} (${course.id}), ${course.topics.length} topic${course.topics.length === 1 ? "" : "s"}. Next action: ${course.next_action}`);
    const phase = currentPhase(course);
    if (phase) lines.push(`It shows ${course.phases.length} phase${course.phases.length === 1 ? "" : "s"} on a timeline, each review as a checkpoint. Current phase: ${renderPhaseLine(course, phase)}`);
    const waiting = phase && !isExpanded(phase) ? `${phaseLabel(course, phase.id)} isn't written out yet.` : "No step left on this course.";
    lines.push(state.today_step ? `Today's step: ${renderStep(state.today_step)}` : waiting);
    const due = state.review_due;
    if (due?.kind === "weekly") lines.push("A weekly check is due.");
    else if (due) lines.push(`A phase review is due for ${phaseLabel(course, due.phase_id ?? "")}${due.kind === "both" ? ", together with the weekly check as one sitting" : ""}.`);
    const sessions = state.week.reduce((n, day) => n + day.steps.length, 0);
    lines.push(`The week strip shows ${sessions} session${sessions === 1 ? "" : "s"} over the next 7 days. Each session opens to show its objectives, timed outline, resources, output and check question.`);
  } else {
    lines.push("There's no course yet, so it invites the learner to plan one.");
  }
  for (const page of state.lessons ?? []) {
    lines.push(`Lesson ${page.id} for step ${page.step_id}: ${page.title} (${page.finished_at ? "finished" : "in progress"}, revision ${page.revision})${state.lesson_id === page.id ? " [open]" : ""}`);
  }
  for (const dream of state.dreams) {
    const pending = dream.changes.filter((change) => change.state === "pending").map((change) => change.id);
    lines.push(`Dream ${dream.id} waits for the learner with ${pending.length} pending change${pending.length === 1 ? "" : "s"} (${pending.join(", ")}). They accept or dismiss each on the screen.`);
  }
  return lines.join("\n");
}

async function screenReply(brain: Brain, courseId?: string, lessonId?: string): Promise<ToolReply | BrainError> {
  const state = await brain.screen(courseId, lessonId);
  return isBrainError(state) ? state : { text: renderScreen(state), data: state };
}

/** Every decision returns the redrawn screen, so the page shows what was saved. */
async function afterDecision(brain: Brain, decision: DreamDecision | BrainError, courseId?: string): Promise<ToolReply | BrainError> {
  return isBrainError(decision) ? decision : screenReply(brain, courseId);
}

async function afterEdit(brain: Brain, page: Lesson | BrainError): Promise<ToolReply | BrainError> {
  return isBrainError(page) ? page : screenReply(brain, page.course_id, page.id);
}

const screenTool = (name: string) => SCREEN_TOOLS.find((tool) => tool.name === name)!;

export function registerScreen(server: McpServer, register: Register): void {
  server.registerResource(
    SCREEN_NAME,
    SCREEN_URI,
    { title: SCREEN_NAME, description: "The active course as a contents page, today's step and any suggested changes waiting for the learner.", mimeType: RESOURCE_MIME_TYPE },
    async () => ({ contents: [{ uri: SCREEN_URI, mimeType: RESOURCE_MIME_TYPE, text: SCREEN_HTML, _meta: { ui: SCREEN_UI } }] }),
  );

  register(SHOW_COURSE_TOOL, showCourseInput, (brain, { course_id, lesson_id }) => screenReply(brain, course_id, lesson_id), SCREEN_TOOL_META);
  register(screenTool(SCREEN_TOOL_NAMES.refresh), screenRefreshInput, (brain, { course_id, lesson_id }) => screenReply(brain, course_id, lesson_id), APP_ONLY_META);
  register(screenTool(SCREEN_TOOL_NAMES.startLesson), startLessonInput, async (brain, input) => afterEdit(brain, await brain.startLesson(input)), APP_ONLY_META);
  register(screenTool(SCREEN_TOOL_NAMES.saveNotes), saveNotesInput, async (brain, input) => afterEdit(brain, await brain.saveNotes(input)), APP_ONLY_META);
  register(
    screenTool(SCREEN_TOOL_NAMES.confirmDream),
    screenDreamInput,
    async (brain, { dream_id, change_ids, course_id }) => afterDecision(brain, await brain.confirmDream({ dream_id, ...(change_ids ? { change_ids } : {}) }), course_id),
    APP_ONLY_META,
  );
  register(
    screenTool(SCREEN_TOOL_NAMES.dismissDream),
    screenDreamInput,
    async (brain, { dream_id, change_ids, course_id }) => afterDecision(brain, await brain.dismissDream({ dream_id, ...(change_ids ? { change_ids } : {}) }), course_id),
    APP_ONLY_META,
  );
}
