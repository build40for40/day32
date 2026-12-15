import { App, applyHostFonts, type McpUiHostContext } from "@modelcontextprotocol/ext-apps";
import { CONNECTOR_NAME, SCREEN_TOOL_NAMES } from "@day32/instructions";
import type { ScreenState } from "../src/contract";

interface CallResult {
  isError?: boolean;
  content?: { type: string; text?: string }[];
  structuredContent?: Record<string, unknown>;
}

const state = {
  screen: null as ScreenState | null,
  busy: false,
  failed: "",
};

const root = document.getElementById("root")!;
const app = new App({ name: "Day 32 screen", version: "0.0.0" }, {}, { autoResize: true });

const h = (value: unknown) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const resultText = (result: CallResult) => (result.content ?? []).map((part) => part.text ?? "").join("\n").trim();

async function call(name: string, args: Record<string, unknown>): Promise<CallResult> {
  const result = (await app.callServerTool({ name, arguments: args })) as CallResult;
  if (result.isError) throw new Error(resultText(result) || "That didn't work. Try again.");
  return result;
}

const isScreenState = (value: unknown): value is ScreenState =>
  typeof value === "object" && value !== null && typeof (value as ScreenState).today === "string" && typeof (value as ScreenState).page_count === "number";

function render(): void {
  const screen = state.screen;
  if (!screen) return;
  const pages = `${screen.page_count} page${screen.page_count === 1 ? "" : "s"}`;
  root.innerHTML = `<h1>${h(CONNECTOR_NAME)}</h1>
    <p>This screen is being built.</p>
    <p>${h(pages)} · ${h(screen.today)}</p>
    ${state.failed ? `<p role="alert">${h(state.failed)}</p>` : ""}
    <button data-act="refresh" ${state.busy ? "disabled" : ""}>${state.busy ? "Refreshing…" : "Refresh"}</button>`;
}

async function refresh(): Promise<void> {
  if (state.busy) return;
  state.busy = true;
  state.failed = "";
  render();
  try {
    const { structuredContent } = await call(SCREEN_TOOL_NAMES.refresh, {});
    if (isScreenState(structuredContent)) state.screen = structuredContent;
  } catch (error) {
    state.failed = error instanceof Error ? error.message : "That didn't work. Try again.";
  } finally {
    state.busy = false;
    render();
  }
}

root.addEventListener("click", (event) => {
  const el = (event.target as HTMLElement).closest<HTMLElement>("[data-act]");
  if (el?.dataset.act === "refresh") void refresh();
});

let gotResult = false;
app.ontoolresult = (result) => {
  gotResult = true;
  const screen = result.structuredContent;
  if (result.isError || !isScreenState(screen)) {
    root.innerHTML = `<h1>Couldn't open the screen</h1><p>${h(resultText(result as CallResult) || "Try again from the chat.")}</p>`;
    return;
  }
  state.screen = screen;
  render();
};
app.ontoolcancelled = () => {
  if (!state.screen) root.innerHTML = `<h1>Cancelled</h1><p>Ask for the screen again in the chat.</p>`;
};
app.onhostcontextchanged = (ctx) => {
  const fonts = (ctx as McpUiHostContext).styles?.css?.fonts;
  if (fonts) applyHostFonts(fonts);
  render();
};

app.connect().then(
  () => {
    const fonts = app.getHostContext()?.styles?.css?.fonts;
    if (fonts) applyHostFonts(fonts);
    // Opened from a pin or the side panel there may be no tool result to draw, so it loads its own.
    setTimeout(() => {
      if (!gotResult) void refresh();
    }, 1500);
  },
  () => {
    root.innerHTML = `<h1>This screen needs the chat</h1><p>Open it from Claude or ChatGPT with the ${h(CONNECTOR_NAME)} connector.</p>`;
  },
);
