import { truncateResult } from "@cloudflare/codemode";
import { env } from "cloudflare:workers";
import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler, getMcpAuthContext } from "agents/mcp/server";
import { z } from "zod";
import {
  EXECUTE_TOOL,
  OPEN_TOOL,
  READ_WIKI_TOOL,
  RECALL_TOOL,
  SERVER_INSTRUCTIONS,
  executeToolDescription,
  openDay32Text,
  type ToolWording,
} from "@day32/instructions";
import { brainFor, type Brain } from "../brain";
import { executeInput, isBrainError, openInput, readWikiInput, recallInput, type BrainError, type ToolReply } from "../contract";
import { renderPage } from "../memory/pages";
import { renderRecall } from "../memory/recall";
import { renderSummary } from "../memory/summary";
import { API_TYPES, describedInputs, runScript, type ScriptRun } from "./api";
import { registerScreen } from "./screen";
import type { McpProps } from "./signin";

const SERVER_NAME = "day32-mcp";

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
  const server = new McpServer({ name: SERVER_NAME, version: "0.1.0" }, { instructions: SERVER_INSTRUCTIONS, capabilities: { tools: {}, resources: {} } });

  register(server, OPEN_TOOL, openInput, async (brain) => {
    const summary = await brain.summary();
    return { text: openDay32Text(renderSummary(summary)), data: { summary } };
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
