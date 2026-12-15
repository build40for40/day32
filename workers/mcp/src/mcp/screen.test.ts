import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SCREEN_TOOL_NAMES } from "@day32/instructions";
import { callMcp, fakeUser, mockWorkos, signInToMcp, type WorkosMock } from "../testing";
import { londonDate } from "../time";
import { SCREEN_URI } from "./screen";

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

async function callTool(token: string, name: string, args: Record<string, unknown> = {}): Promise<{ text: string; isError: boolean; data?: any }> {
  const result = await rpc(token, "tools/call", { name, arguments: args });
  return { text: result.content.map((part: { text: string }) => part.text).join("\n"), isError: result.isError === true, data: result.structuredContent };
}

async function writePage(token: string, path: string): Promise<void> {
  const { text, isError } = await callTool(token, "execute", { code: `async () => brain.writePage({ path: "${path}", body: "# Fake page\\n\\nFake body." })` });
  if (isError) throw new Error(text);
}

describe("the screen", () => {
  it("is served as an MCP App, shown by show_screen and refreshed through a tool the model can't see", async () => {
    const token = await signInToMcp(fakeUser(), workos);
    const { resources } = await rpc(token, "resources/list");
    expect(resources).toContainEqual(expect.objectContaining({ uri: SCREEN_URI, mimeType: "text/html;profile=mcp-app" }));
    const { contents } = await rpc(token, "resources/read", { uri: SCREEN_URI });
    expect(contents).toEqual([{ uri: SCREEN_URI, mimeType: "text/html;profile=mcp-app", text: expect.stringContaining("<script>"), _meta: { ui: { prefersBorder: true } } }]);
    expect(contents[0].text).not.toMatch(/<script src=|<link /);

    const { tools } = await rpc(token, "tools/list");
    const meta = (name: string) => tools.find((tool: { name: string }) => tool.name === name)._meta;
    expect(meta("show_screen")).toEqual({ ui: { resourceUri: SCREEN_URI }, "ui/resourceUri": SCREEN_URI });
    for (const name of Object.values(SCREEN_TOOL_NAMES)) expect(meta(name)).toEqual({ ui: { visibility: ["app"] } });
    expect(meta("recall")).toBeUndefined();
  });

  it("counts the pages written through execute", async () => {
    const token = await signInToMcp(fakeUser(), workos);
    const today = londonDate(new Date());
    expect((await callTool(token, "show_screen")).data).toEqual({ today, page_count: 0 });

    await writePage(token, "fake/one.md");
    expect((await callTool(token, "show_screen")).data).toEqual({ today, page_count: 1 });
    const refreshed = await callTool(token, SCREEN_TOOL_NAMES.refresh);
    expect(refreshed).toMatchObject({ isError: false, data: { today, page_count: 1 } });
    expect(refreshed.text).toContain("1 page.");
  });

  it("never counts another person's pages", async () => {
    const alice = await signInToMcp(fakeUser(), workos);
    await writePage(alice, "fake/alice.md");
    const bob = await signInToMcp(fakeUser(), workos);
    expect((await callTool(bob, SCREEN_TOOL_NAMES.refresh)).data).toMatchObject({ page_count: 0 });
    expect((await callTool(alice, SCREEN_TOOL_NAMES.refresh)).data).toMatchObject({ page_count: 1 });
  });
});
