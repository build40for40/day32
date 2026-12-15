/**
 * The one source of wording for the Day 32 MCP server: tool descriptions, the `brain.*` API that `execute`
 * scripts call, the server's instructions, what `open_day32` returns and the Claude skill.
 *
 * Tool names and descriptions stay short and stable, since Claude's "Always allow" resets whenever a
 * description changes. Change `OPEN_GUIDE`, which the server returns at runtime, before touching a description.
 */

export const CONNECTOR_NAME = "Day 32";

export const TOOL_NAMES = {
  open: "open_day32",
  recall: "recall",
  readWiki: "read_wiki",
  showScreen: "show_screen",
  execute: "execute",
} as const;

/** Tools only the screen calls (MCP Apps visibility ["app"]). */
export const SCREEN_TOOL_NAMES = { refresh: "screen_refresh" } as const;

/** brain.* methods an execute script can call. Only remember and writePage write. */
export const API_NAMES = { recall: "recall", readPage: "readPage", remember: "remember", writePage: "writePage" } as const;

export type ApiName = (typeof API_NAMES)[keyof typeof API_NAMES];

export const NEVER_STORE =
  "card or bank numbers, passwords, PINs, security or one-time codes, API keys, or passport, driving licence or National Insurance numbers";

export interface ToolAnnotations {
  readOnlyHint: boolean;
  destructiveHint: boolean;
  idempotentHint: boolean;
  openWorldHint: boolean;
}

export interface ToolWording {
  name: string;
  title: string;
  description: string;
  inputs: Record<string, string>;
  annotations: ToolAnnotations;
}

export interface MethodWording {
  name: ApiName;
  description: string;
  /** What the call resolves to, in a short TypeScript-ish sketch. */
  returns: string;
  inputs: Record<string, string>;
}

const read: ToolAnnotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const script: ToolAnnotations = { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false };

export const OPEN_TOOL: ToolWording = {
  name: TOOL_NAMES.open,
  title: "Open Day 32",
  description: "Opens Day 32: how to use this server, then the pages and remembered facts it holds. Call it first in every conversation, before replying.",
  inputs: {},
  annotations: read,
};

export const RECALL_TOOL: ToolWording = {
  name: TOOL_NAMES.recall,
  title: "Search the pages",
  description: "Searches every page in the vault, remembered facts included, and returns the best matches. Use a few plain words.",
  inputs: { query: "A few plain words to search for, 2 to 200 characters." },
  annotations: read,
};

export const READ_WIKI_TOOL: ToolWording = {
  name: TOOL_NAMES.readWiki,
  title: "Read a page",
  description: "Reads one markdown page from the vault by path, with its title, summary, links and the pages that link to it.",
  inputs: { path: "The page's path, like MEMORY.md or notes/example.md." },
  annotations: read,
};

export const SHOW_SCREEN_TOOL: ToolWording = {
  name: TOOL_NAMES.showScreen,
  title: "Show the screen",
  description: "Opens the Day 32 screen in the chat. The screen is still being built and only shows the date and how many pages there are.",
  inputs: {},
  annotations: read,
};

export const EXECUTE_TOOL: ToolWording = {
  name: TOOL_NAMES.execute,
  title: "Run a script",
  description:
    "Runs a short JavaScript function against the brain.* API: every save goes through here. Chain several steps in one call, like searching, reading a page and writing it back.",
  inputs: { code: "An async arrow function in plain JavaScript that calls brain.* and returns only what you need for your reply." },
  annotations: script,
};

export const TOOLS: readonly ToolWording[] = [OPEN_TOOL, RECALL_TOOL, READ_WIKI_TOOL, SHOW_SCREEN_TOOL, EXECUTE_TOOL];

/** What the screen calls. Hidden from the model, so the wording is for anyone reading the tool list. */
export const SCREEN_TOOLS: readonly ToolWording[] = [
  {
    name: SCREEN_TOOL_NAMES.refresh,
    title: "Refresh the screen",
    description: "Returns the screen's current state: today's date and how many pages the vault holds.",
    inputs: {},
    annotations: read,
  },
];

const readMethod = (tool: ToolWording, name: ApiName, returns: string): MethodWording => ({ name, description: tool.description, returns, inputs: tool.inputs });

export const RECALL_METHOD: MethodWording = readMethod(RECALL_TOOL, API_NAMES.recall, "[{ source, ref, text }]");

export const READ_PAGE_METHOD: MethodWording = readMethod(
  READ_WIKI_TOOL,
  API_NAMES.readPage,
  "{ path, title, summary, updated_at, body, links, linked_from }",
);

export const REMEMBER_METHOD: MethodWording = {
  name: API_NAMES.remember,
  description: "Adds one lasting fact to the Remembered list in MEMORY.md, unless the same fact is already there.",
  returns: "{ saved: boolean }, false when it was already there",
  inputs: { fact: "One fact in a short sentence, 3 to 300 characters." },
};

export const WRITE_PAGE_METHOD: MethodWording = {
  name: API_NAMES.writePage,
  description: "Creates a markdown page in the vault, or replaces one with a new body. Every version is kept. MEMORY.md is written only by brain.remember.",
  returns: "{ path, created }",
  inputs: {
    path: "Where it goes, like notes/example.md: up to four folders, names of letters, digits, hyphens and underscores, ending .md.",
    body: "The whole page in markdown, with [[path]] links to other pages. Up to 20,000 characters.",
  },
};

export const BRAIN_API: readonly MethodWording[] = [RECALL_METHOD, READ_PAGE_METHOD, REMEMBER_METHOD, WRITE_PAGE_METHOD];

/** The full `execute` description: the short one, how to write the script, an example, then the typed API the Worker generates. */
export function executeToolDescription(types: string): string {
  return `${EXECUTE_TOOL.description}

Write one async arrow function in plain JavaScript, with no TypeScript. Each brain.* call takes one object and saves as it runs. A call that fails throws with a message saying why, and the calls before it stay saved. Return only what you need for your reply. console.log lines come back too. There's no network, only brain.*.

Example:
async () => {
  const { saved } = await brain.remember({ fact: "Prefers short replies" });
  const { path, created } = await brain.writePage({ path: "notes/example.md", body: "# Example\\n\\nA one-line summary." });
  return { saved, path, created };
}

${types}`;
}

/** ChatGPT reads this and may only keep the first 512 characters; claude.ai drops it. */
export const SERVER_INSTRUCTIONS = `Day 32 is a memory server that is still being built, shared across ChatGPT and Claude. Call open_day32 at the start of every conversation, before replying. Never store ${NEVER_STORE}.

recall searches the vault's pages and read_wiki reads one page. execute runs a short script against brain.*, whose only writes are brain.remember and brain.writePage. show_screen opens the Day 32 screen.`;

/** Returned by `open_day32` with the summary appended. It lives on the server, so it can change without touching a tool description. */
export const OPEN_GUIDE = `# Day 32

This server is still being built. For now it holds a vault of markdown pages and a list of remembered facts in MEMORY.md, shared across conversations.

## Tools

- \`open_day32\` returns this guide and what the vault holds.
- \`recall\` searches every page, MEMORY.md included.
- \`read_wiki\` reads one page by path.
- \`show_screen\` opens the Day 32 screen.
- \`execute\` runs a short script against \`brain.*\`: \`brain.recall\`, \`brain.readPage\`, \`brain.remember\` and \`brain.writePage\`. Only the last two write.

## Never store

Never store ${NEVER_STORE}, in a page or anywhere else. Leave that part out and carry on.`;

/** What `open_day32` returns: the guide, then the summary built from the vault. */
export function openDay32Text(summary: string): string {
  return `${OPEN_GUIDE}\n\n## What it holds\n\n${summary}`;
}

export const SKILL_NAME = "day32";

export const SKILL_DESCRIPTION =
  "Use when the person mentions Day 32 or asks to use the Day 32 connector. The connector is a memory server that is still being built: it holds markdown pages and remembered facts shared across chats.";

export const SKILL_BODY = `# Day 32

The Day 32 connector is a memory server that is still being built. It holds a vault of markdown pages and a list of remembered facts, shared across all their AIs.

It reads with \`open_day32\`, \`recall\` and \`read_wiki\`, opens a screen with \`show_screen\`, and saves with \`execute\`, which runs a short JavaScript function against the \`brain.*\` API. If you can't see them, search your tools for "day32".

1. **Open it first.** At the start of the conversation, call \`open_day32\` before you reply. It returns the guide and what the vault holds.
2. **Search and read.** Use \`recall\` to search the pages and \`read_wiki\` to read one.
3. **Save through execute.** \`brain.remember\` adds a lasting fact to MEMORY.md and \`brain.writePage\` creates or replaces a page. One script can chain several calls.
4. **Never store** ${NEVER_STORE}, in a page or anywhere else. Leave that part out and carry on.`;
