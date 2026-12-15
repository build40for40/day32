import { RESOURCE_MIME_TYPE, RESOURCE_URI_META_KEY } from "@modelcontextprotocol/ext-apps/server";
import type { McpServer } from "@modelcontextprotocol/server";
import { SCREEN_TOOL_NAMES, SCREEN_TOOLS, SHOW_SCREEN_TOOL, type ToolWording } from "@day32/instructions";
import type { z } from "zod";
import { screenRefreshInput, showScreenInput, type BrainError, type ScreenState, type ToolReply } from "../contract";
import type { Brain } from "../brain";
import { SCREEN_HTML } from "./screen-html.generated";

export const SCREEN_URI = "ui://day32/screen.html";
const SCREEN_NAME = "Day 32 screen";

/** Tool `_meta` for MCP Apps hosts: the screen to draw, under both the current key and the older flat one some hosts still read. */
export const SCREEN_TOOL_META = { ui: { resourceUri: SCREEN_URI }, [RESOURCE_URI_META_KEY]: SCREEN_URI };
const APP_ONLY_META = { ui: { visibility: ["app"] } };
const SCREEN_UI = { prefersBorder: true };

export type Register = <S extends z.ZodObject>(
  tool: ToolWording,
  schema: S,
  run: (brain: Brain, input: z.infer<S>) => Promise<ToolReply | BrainError>,
  meta?: Record<string, unknown>,
) => void;

export function renderScreen(state: ScreenState): string {
  return `The screen is open on ${state.today}. The vault holds ${state.page_count} page${state.page_count === 1 ? "" : "s"}.`;
}

async function screenReply(brain: Brain): Promise<ToolReply> {
  const { today, page_count } = await brain.summary();
  const state: ScreenState = { today, page_count };
  return { text: renderScreen(state), data: state };
}

const screenTool = (name: string) => SCREEN_TOOLS.find((tool) => tool.name === name)!;

export function registerScreen(server: McpServer, register: Register): void {
  server.registerResource(SCREEN_NAME, SCREEN_URI, { title: SCREEN_NAME, description: "The Day 32 MCP App screen.", mimeType: RESOURCE_MIME_TYPE }, async () => ({
    contents: [{ uri: SCREEN_URI, mimeType: RESOURCE_MIME_TYPE, text: SCREEN_HTML, _meta: { ui: SCREEN_UI } }],
  }));

  register(SHOW_SCREEN_TOOL, showScreenInput, screenReply, SCREEN_TOOL_META);
  register(screenTool(SCREEN_TOOL_NAMES.refresh), screenRefreshInput, screenReply, APP_ONLY_META);
}
