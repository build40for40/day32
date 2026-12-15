import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SCREEN_TOOLS, SERVER_INSTRUCTIONS, TOOLS, executeToolDescription } from "@day32/instructions";
import { callMcp, fakeUser, mockWorkos, signInToMcp, type WorkosMock } from "../testing";
import { API_TYPES } from "./api";

let workos: WorkosMock;
beforeEach(() => {
  workos = mockWorkos();
});
afterEach(() => {
  vi.restoreAllMocks();
});

interface ToolResult {
  text: string;
  isError: boolean;
  data?: any;
}

async function callTool(token: string, name: string, args: Record<string, unknown> = {}): Promise<ToolResult> {
  const { result, error } = await (await callMcp(token, "tools/call", { name, arguments: args })).rpc();
  if (error) throw new Error(`${name} failed: ${error.message}`);
  return { text: result.content.map((part: { text: string }) => part.text).join("\n"), isError: result.isError === true, data: result.structuredContent };
}

async function execute(token: string, code: string): Promise<any> {
  const { text, isError } = await callTool(token, "execute", { code });
  if (isError) throw new Error(text);
  return JSON.parse(text);
}

const FACT = "Fake fact: keeps a fake marmalade jar";
const PAGE = "notes/fake-page.md";

describe("the MCP server", () => {
  it("introduces itself with the server instructions", async () => {
    const token = await signInToMcp(fakeUser(), workos);
    const { result } = await (await callMcp(token, "initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "Fake MCP client", version: "0.0.0" } })).rpc();
    expect(result.serverInfo.name).toBe("day32-mcp");
    expect(result.instructions).toBe(SERVER_INSTRUCTIONS);
  });

  it("lists every tool and the screen's, with their hints, one described input per contract field and the brain API in execute's description", async () => {
    const token = await signInToMcp(fakeUser(), workos);
    const { tools } = (await (await callMcp(token, "tools/list")).rpc()).result;
    expect(tools.map((tool: { name: string }) => tool.name).sort()).toEqual([...TOOLS, ...SCREEN_TOOLS].map((tool) => tool.name).sort());
    for (const expected of [...TOOLS, ...SCREEN_TOOLS]) {
      const listed = tools.find((tool: { name: string }) => tool.name === expected.name);
      expect(listed.title).toBe(expected.title);
      expect(listed.annotations).toMatchObject(expected.annotations);
      const properties: Record<string, { description?: string }> = listed.inputSchema.properties ?? {};
      expect(Object.keys(properties).sort(), expected.name).toEqual(Object.keys(expected.inputs).sort());
      for (const [key, description] of Object.entries(expected.inputs)) expect(properties[key].description).toBe(description);
    }
    const readOnly = tools.filter((tool: { annotations: { readOnlyHint: boolean } }) => tool.annotations.readOnlyHint).map((tool: { name: string }) => tool.name);
    expect(readOnly.sort()).toEqual(["open_day32", "read_wiki", "recall", "screen_refresh", "show_screen"]);
    expect(tools.find((tool: { name: string }) => tool.name === "execute").description).toBe(executeToolDescription(API_TYPES));
  });

  it("refuses a tool call without a token", async () => {
    const response = await callMcp(null, "tools/call", { name: "open_day32", arguments: {} });
    expect(response.status).toBe(401);
  });

  it("remembers and writes a page through execute, reads both back, and shows none of it to anyone else", async () => {
    const alice = await signInToMcp(fakeUser(), workos);

    const saved = await execute(alice, `async () => {
      const { saved } = await brain.remember({ fact: ${JSON.stringify(FACT)} });
      const page = await brain.writePage({ path: "${PAGE}", body: "# Fake page\\n\\nFake text about a fake lighthouse.\\n" });
      return { saved, page };
    }`);
    expect(saved).toEqual({ saved: true, page: { path: PAGE, created: true } });

    const opened = await callTool(alice, "open_day32");
    expect(opened.text).toContain(PAGE);
    expect(opened.text).toContain(FACT);
    expect(opened.data.summary.pages.map((page: { path: string }) => page.path)).toContain(PAGE);
    expect(opened.data.summary.remembered).toEqual([FACT]);

    expect((await callTool(alice, "recall", { query: "lighthouse" })).text).toContain(`## ${PAGE}`);
    expect((await callTool(alice, "recall", { query: "marmalade" })).text).toContain("## MEMORY.md");

    const page = await callTool(alice, "read_wiki", { path: PAGE });
    expect(page.text).toContain("Fake text about a fake lighthouse.");
    expect(page.data.page).toMatchObject({ path: PAGE, title: "Fake page" });
    expect(await callTool(alice, "read_wiki", { path: "notes/nowhere.md" })).toMatchObject({ isError: true, text: expect.stringContaining("notes/nowhere.md") });

    const bob = await signInToMcp(fakeUser(), workos);
    const theirs = await callTool(bob, "open_day32");
    for (const secret of [PAGE, "marmalade"]) expect(theirs.text).not.toContain(secret);
    expect((await callTool(bob, "recall", { query: "lighthouse" })).data).toEqual({ hits: [] });
    expect((await callTool(bob, "read_wiki", { path: PAGE })).isError).toBe(true);
  });

  it("says which field is wrong, and what had already saved", async () => {
    const token = await signInToMcp(fakeUser(), workos);
    const refused = await callTool(token, "execute", { code: `async () => brain.writePage({ path: "../fake.md", body: "Fake" })` });
    expect(refused.isError).toBe(true);
    expect(refused.text).toMatch(/^Error: brain\.writePage: .*path/s);
    expect(refused.text).toContain("Nothing ran before it.");

    const partial = await callTool(token, "execute", {
      code: `async () => { await brain.remember({ fact: ${JSON.stringify(FACT)} }); await brain.writePage({ path: "${PAGE}", body: " " }); }`,
    });
    expect(partial).toMatchObject({ isError: true, text: expect.stringMatching(/Finished before it, and saved: brain\.remember\.$/) });
  });

  it("passes console lines back and saves a repeated fact once", async () => {
    const token = await signInToMcp(fakeUser(), workos);
    const result = await callTool(token, "execute", {
      code: `async () => {
        const first = await brain.remember({ fact: ${JSON.stringify(FACT)} });
        const again = await brain.remember({ fact: ${JSON.stringify(FACT.toLowerCase())} });
        console.log("fake line");
        return [first.saved, again.saved];
      }`,
    });
    expect(result).toEqual({ isError: false, text: "[true,false]\n\nLogs:\nfake line" });
  });
});
