import { truncateResult } from "@cloudflare/codemode";
import { env } from "cloudflare:workers";
import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler, getMcpAuthContext } from "agents/mcp/server";
import { z } from "zod";
import {
  CONNECTOR_NAME,
  DEFAULT_STYLE_ID,
  EXECUTE_TOOL,
  GET_COURSE_TOOL,
  GET_HISTORY_TOOL,
  GET_STYLE_TOOL,
  OPEN_TOOL,
  READ_WIKI_TOOL,
  RECALL_TOOL,
  SERVER_INSTRUCTIONS,
  executeToolDescription,
  findStyle,
  openPearlText,
  skillRoute,
  type ToolWording,
} from "@day32/instructions";
import { brainFor, type Brain } from "../brain";
import {
  brainError,
  executeInput,
  getCourseInput,
  getHistoryInput,
  getStyleInput,
  isBrainError,
  openInput,
  readWikiInput,
  recallInput,
  type BrainError,
  type ToolReply,
} from "../contract";
import { renderCourse, renderHistory, renderStyle } from "../learning/render";
import { renderPage } from "../memory/pages";
import { renderRecall } from "../memory/recall";
import { renderSummary } from "../memory/summary";
import { API_TYPES, describedInputs, runScript, type ScriptRun } from "./api";
import { registerScreen } from "./screen";
import type { McpProps } from "./signin";

function signedInBrain(): Brain {
  const sub = (getMcpAuthContext()?.props as McpProps | undefined)?.sub;
  if (typeof sub !== "string" || !sub) throw new Error("Not signed in.");
  return brainFor(env, sub);
}

const textContent = (text: string) => ({ content: [{ type: "text" as const, text }] });

function register<S extends z.ZodObject>(
  server: McpServer,
  tool: ToolWording,
  schema: S,
  run: (brain: Brain, input: z.infer<S>) => Promise<ToolReply | BrainError>,
  _meta?: Record<string, unknown>,
): void {
  server.registerTool(
    tool.name,
    { title: tool.title, description: tool.description, annotations: tool.annotations, inputSchema: describedInputs(schema, tool) as z.ZodObject, ...(_meta ? { _meta } : {}) },
    async (input) => {
      const started = Date.now();
      try {
        const result = await run(signedInBrain(), input as z.infer<S>);
        if (isBrainError(result)) {
          logTool(tool.name, started, result.error);
          return { ...textContent(result.message), isError: true };
        }
        logTool(tool.name, started);
        return { ...textContent(result.text), ...(result.data ? { structuredContent: result.data as Record<string, unknown> } : {}) };
      } catch (e) {
        logTool(tool.name, started, "exception");
        throw e;
      }
    },
  );
}

function logTool(tool: string, started: number, error?: string, extra: Record<string, unknown> = {}): void {
  console.log(JSON.stringify({ event: "day32_tool", tool, ms: Date.now() - started, ...extra, ...(error ? { error } : {}) }));
}

/** What execute sends back: the returned value as compact JSON, then any console lines. On an error, which calls had already saved. */
export function renderScriptRun({ result, error, logs, calls }: ScriptRun): string {
  const finished = calls.length ? `Finished before it, and saved: ${calls.map((name) => `brain.${name}`).join(", ")}.` : "Nothing ran before it.";
  const body = error
    ? `Error: ${error}\n${finished}`
    : result === undefined
      ? "Done."
      : typeof result === "string"
        ? result
        : JSON.stringify(truncateResult(result));
  return logs?.length ? `${body}\n\nLogs:\n${logs.join("\n")}` : body;
}

function registerExecute(server: McpServer): void {
  server.registerTool(
    EXECUTE_TOOL.name,
    {
      title: EXECUTE_TOOL.title,
      description: executeToolDescription(API_TYPES),
      annotations: EXECUTE_TOOL.annotations,
      inputSchema: describedInputs(executeInput, EXECUTE_TOOL) as z.ZodObject,
    },
    async (input) => {
      const started = Date.now();
      const run = await runScript((input as z.infer<typeof executeInput>).code, signedInBrain(), env.LOADER);
      logTool(EXECUTE_TOOL.name, started, run.error ? "script_error" : undefined, { calls: run.calls });
      return { ...textContent(renderScriptRun(run)), ...(run.error ? { isError: true } : {}) };
    },
  );
}

/** A new server per request: clients share one MCP session across chats and send no conversation id, so nothing is kept between calls. */
export function createServer(): McpServer {
  const server = new McpServer({ name: CONNECTOR_NAME, version: "0.1.0" }, { instructions: SERVER_INSTRUCTIONS, capabilities: { tools: {}, resources: {} } });

  register(server, OPEN_TOOL, openInput, async (brain) => {
    const summary = await brain.summary();
    const route = skillRoute({ course: summary.course !== null, check_due: summary.check_due, review_due: summary.review_due !== null, pending_dreams: summary.dreams.length });
    return { text: openPearlText(renderSummary(summary), route), data: { summary } };
  });

  register(server, GET_COURSE_TOOL, getCourseInput, async (brain, { course_id }) => {
    const course = await brain.getCourse(course_id);
    return isBrainError(course) ? course : { text: renderCourse(course), data: { course } };
  });

  register(server, GET_HISTORY_TOOL, getHistoryInput, async (brain, input) => {
    const history = await brain.history(input);
    return isBrainError(history) ? history : { text: renderHistory(history), data: { history } };
  });

  register(server, GET_STYLE_TOOL, getStyleInput, async (brain, { id }) => {
    const wanted = id || (await brain.profile())?.active_style || DEFAULT_STYLE_ID;
    const style = findStyle(wanted);
    if (!style) return brainError("style_not_found", `No style called "${wanted}". Leave the id out for the learner's active style.`);
    return { text: renderStyle(style), data: { style: { id: style.id, title: style.title, skill: style.skill } } };
  });

  register(server, RECALL_TOOL, recallInput, async (brain, { query }) => {
    const hits = await brain.recall(query);
    return { text: renderRecall(hits), data: { hits } };
  });

  register(server, READ_WIKI_TOOL, readWikiInput, async (brain, { path }) => {
    const page = await brain.readPage(path);
    return isBrainError(page) ? page : { text: renderPage(page), data: { page } };
  });

  registerExecute(server);

  registerScreen(server, (tool, schema, run, meta) => register(server, tool, schema, run, meta));

  return server;
}

const resource = new URL(env.MCP_RESOURCE);

export const mcpHandler = createMcpHandler(createServer, { route: resource.pathname, allowedHostnames: [resource.hostname] });
