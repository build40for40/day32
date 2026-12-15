import { describe, expect, it } from "vitest";
import * as wording from "./index.ts";
import {
  API_NAMES,
  BRAIN_API,
  EXECUTE_TOOL,
  NEVER_STORE,
  OPEN_GUIDE,
  SCREEN_TOOLS,
  SCREEN_TOOL_NAMES,
  SERVER_INSTRUCTIONS,
  SKILL_BODY,
  SKILL_DESCRIPTION,
  TOOLS,
  TOOL_NAMES,
  executeToolDescription,
  openDay32Text,
} from "./index.ts";

function allText(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(allText);
  if (value && typeof value === "object") return Object.values(value).flatMap(allText);
  return [];
}

describe("the server's wording", () => {
  it("never joins clauses with an em or en dash", () => {
    for (const text of allText(wording)) expect(text).not.toMatch(/[–—]/);
  });

  it("has one tool per name, in order, each with a short description and a description for every input", () => {
    expect(TOOLS.map((t) => t.name)).toEqual(Object.values(TOOL_NAMES));
    expect(new Set(TOOLS.map((t) => t.name)).size).toBe(TOOLS.length);
    for (const tool of TOOLS) {
      expect(tool.name).toMatch(/^[a-z][a-z0-9_]*$/);
      expect(tool.description.length).toBeGreaterThan(30);
      expect(tool.description.length).toBeLessThanOrEqual(300);
      for (const text of Object.values(tool.inputs)) expect(text.length).toBeGreaterThan(5);
    }
  });

  it("marks every tool but execute read-only, and execute as the one that writes", () => {
    for (const tool of TOOLS) {
      expect(tool.annotations.readOnlyHint).toBe(tool.name !== TOOL_NAMES.execute);
      expect(tool.annotations.destructiveHint).toBe(tool.name === TOOL_NAMES.execute);
      expect(tool.annotations.openWorldHint).toBe(false);
    }
  });

  it("has one screen tool per name, none clashing with the model's, each read-only", () => {
    expect(SCREEN_TOOLS.map((t) => t.name)).toEqual(Object.values(SCREEN_TOOL_NAMES));
    for (const tool of SCREEN_TOOLS) {
      expect(tool.name).toMatch(/^screen_[a-z_]+$/);
      expect(tool.description.length).toBeGreaterThan(30);
      expect(tool.annotations).toEqual({ readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false });
      for (const text of Object.values(tool.inputs)) expect(text.length).toBeGreaterThan(5);
    }
  });

  it("has one API method per name, in order, each saying what it returns", () => {
    expect(BRAIN_API.map((m) => m.name)).toEqual(Object.values(API_NAMES));
    for (const method of BRAIN_API) {
      expect(method.description.length).toBeGreaterThan(30);
      expect(method.returns.length).toBeGreaterThan(5);
      for (const text of Object.values(method.inputs)) expect(text.length).toBeGreaterThan(5);
    }
  });

  it("builds execute's description from the short one, an example and the generated types", () => {
    const description = executeToolDescription("declare const brain: {}");
    expect(description.startsWith(EXECUTE_TOOL.description)).toBe(true);
    expect(description).toContain("await brain.remember(");
    expect(description).toContain("await brain.writePage(");
    expect(description.endsWith("declare const brain: {}")).toBe(true);
  });

  it("puts opening first and never storing in the first 512 characters of the server instructions", () => {
    const head = SERVER_INSTRUCTIONS.slice(0, 512);
    for (const phrase of ["open_day32", "start of every conversation", "Never store", NEVER_STORE]) expect(head).toContain(phrase);
  });

  it("only names tools and API methods that exist", () => {
    const tools = new Set<string>([...Object.values(TOOL_NAMES), ...Object.values(SCREEN_TOOL_NAMES)]);
    const methods = new Set<string>(Object.values(API_NAMES));
    const texts = [OPEN_GUIDE, SKILL_BODY, SERVER_INSTRUCTIONS, executeToolDescription(""), ...BRAIN_API.map((m) => m.description)];
    for (const text of texts) {
      for (const [word] of text.matchAll(/\b[a-z]+_[a-z0-9_]+\b/g)) expect(tools.has(word), word).toBe(true);
      for (const [, name] of text.matchAll(/\bbrain\.([a-zA-Z]+)/g)) expect(methods.has(name), name).toBe(true);
    }
  });

  it("keeps the skill description within Claude's limit", () => {
    expect(SKILL_DESCRIPTION.length).toBeLessThanOrEqual(1024);
  });

  it("returns the guide followed by the summary", () => {
    expect(openDay32Text("No pages yet.")).toBe(`${OPEN_GUIDE}\n\n## What it holds\n\nNo pages yet.`);
  });
});
