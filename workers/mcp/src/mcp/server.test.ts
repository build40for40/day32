import { runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_STYLE_ID, SCREEN_TOOLS, SERVER_INSTRUCTIONS, TOOLS, executeToolDescription, findStyle, openPearlText, type SkillName } from "@day32/instructions";
import type { LearnerBrain } from "../brain";
import { queuedDreams, saveProposal } from "../learning/dreams";
import { renderCourse, renderStyle } from "../learning/render";
import { renderSummary } from "../memory/summary";
import { callMcp, callTool, fakeUser, mockWorkos, seedCourse, signInToMcp, stubFor, type ToolResult, type WorkosMock } from "../testing";
import { API_TYPES } from "./api";

let workos: WorkosMock;
beforeEach(() => {
  workos = mockWorkos();
});
afterEach(() => {
  vi.restoreAllMocks();
});

async function execute(token: string, code: string): Promise<any> {
  const { text, isError } = await callTool(token, "execute", { code });
  if (isError) throw new Error(text);
  return text === "Done." ? undefined : JSON.parse(text);
}

const expectRoute = (opened: ToolResult, route: SkillName) => expect(opened.text).toBe(openPearlText(renderSummary(opened.data.summary), route));

const inBrain = (sub: string, fn: (sql: SqlStorage) => void) =>
  runInDurableObject(stubFor(sub), (brain: LearnerBrain) => {
    brain.init();
    fn(brain.sql);
  });

const FACT = "Fake fact: keeps a fake marmalade jar";
const PAGE = "notes/fake-page.md";

describe("the MCP server", () => {
  it("introduces itself with the server instructions", async () => {
    const token = await signInToMcp(fakeUser(), workos);
    const { result } = await (await callMcp(token, "initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "Fake MCP client", version: "0.0.0" } })).rpc();
    expect(result.serverInfo.name).toBe("Pearl");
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
    expect(readOnly.sort()).toEqual(["get_course", "get_history", "get_style", "open_pearl", "read_wiki", "recall", "screen_refresh", "show_course"]);
    expect(tools.find((tool: { name: string }) => tool.name === "execute").description).toBe(executeToolDescription(API_TYPES));
  });

  it("refuses a tool call without a token", async () => {
    const response = await callMcp(null, "tools/call", { name: "open_pearl", arguments: {} });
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

    const opened = await callTool(alice, "open_pearl");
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
    const theirs = await callTool(bob, "open_pearl");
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

describe("open_pearl", () => {
  it("routes to plan with no course, then to session once there is one", async () => {
    const sub = fakeUser();
    const token = await signInToMcp(sub, workos);
    expectRoute(await callTool(token, "open_pearl"), "plan");

    const { course } = await seedCourse(sub);
    const opened = await callTool(token, "open_pearl");
    expectRoute(opened, "session");
    expect(opened.data.summary.course.id).toBe(course.id);
  });

  it("routes to reflect when a weekly check is due", async () => {
    const sub = fakeUser();
    const token = await signInToMcp(sub, workos);
    const { course } = await seedCourse(sub);
    const started = new Date(Date.now() - 8 * 86_400_000).toISOString();
    await inBrain(sub, (sql) => sql.exec("UPDATE courses SET created_at = ? WHERE id = ?", started, course.id));

    const opened = await callTool(token, "open_pearl");
    expect(opened.data.summary.check_due).toBe(true);
    expectRoute(opened, "reflect");
  });

  it("routes to reflect while a dream proposal waits for the learner", async () => {
    const sub = fakeUser();
    const token = await signInToMcp(sub, workos);
    const { course } = await seedCourse(sub);
    await execute(token, `async () => { await brain.reflect({ summary: "Fake reflection on a fake week" }); }`);
    await inBrain(sub, (sql) => {
      const [queued] = queuedDreams(sql);
      saveProposal(
        sql,
        queued.id,
        { summary: "Fake proposal", changes: [{ area: "course", target: course.id, field: "next_action", proposed: "Fake better action", reason: "Fake reason", evidence: "Fake evidence" }] },
        "fake-model",
        new Date(),
      );
    });

    const opened = await callTool(token, "open_pearl");
    expect(opened.data.summary.check_due).toBe(false);
    expect(opened.data.summary.dreams).toHaveLength(1);
    expectRoute(opened, "reflect");
  });
});

describe("get_course and get_history", () => {
  it("says there's no course yet, then shows the active one", async () => {
    const sub = fakeUser();
    const token = await signInToMcp(sub, workos);
    expect(await callTool(token, "get_course")).toMatchObject({ isError: true, text: expect.stringContaining("No course yet") });

    const { course } = await seedCourse(sub);
    const shown = await callTool(token, "get_course");
    expect(shown.isError).toBe(false);
    expect(shown.data.course.id).toBe(course.id);
    expect(shown.text).toBe(renderCourse(shown.data.course));
    expect((await callTool(token, "get_course", { course_id: "co_nowhere000" })).isError).toBe(true);
  });

  it("shows a logged session in the history, to its owner only", async () => {
    const sub = fakeUser();
    const token = await signInToMcp(sub, workos);
    const { course } = await seedCourse(sub);
    await execute(token, `async () => { await brain.logSession({ kind: "study", minutes: 25, summary: "Fake session about fake knots" }); }`);

    const history = await callTool(token, "get_history");
    expect(history.text).toContain("Fake session about fake knots");
    expect(history.data.history.sessions).toMatchObject([{ course_id: course.id, minutes: 25 }]);

    const other = await signInToMcp(fakeUser(), workos);
    expect((await callTool(other, "get_history")).data.history.sessions).toEqual([]);
  });
});

describe("get_style", () => {
  it("serves the active style word for word, and refuses one it doesn't know", async () => {
    const token = await signInToMcp(fakeUser(), workos);
    const style = findStyle(DEFAULT_STYLE_ID)!;
    const served = await callTool(token, "get_style");
    expect(served.text).toBe(renderStyle(style));
    expect(served.text).toContain(style.skill);
    expect(served.data.style).toEqual({ id: style.id, title: style.title, skill: style.skill });
    expect((await callTool(token, "get_style", { id: DEFAULT_STYLE_ID })).text).toBe(served.text);

    expect(await callTool(token, "get_style", { id: "fake-style" })).toMatchObject({ isError: true, text: expect.stringContaining("fake-style") });
  });
});
