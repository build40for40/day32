import type Anthropic from "@anthropic-ai/sdk";

export interface Skill {
  name: string;
  description: string;
  body: string;
}

export interface McpTool {
  name: string;
  description?: string;
  inputSchema: Record<string, unknown>;
  _meta?: { ui?: { visibility?: string[] } };
}

export const SKILL_TOOL = "Skill";

/** Reads a SKILL.md: its frontmatter name and description, and the instructions after it. */
export function parseSkill(text: string): Skill | null {
  const match = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) return null;
  const field = (key: string) => match[1].match(new RegExp(`^${key}:\\s*(.*)$`, "m"))?.[1]?.trim().replace(/^"(.*)"$/, "$1") ?? "";
  const name = field("name");
  return name ? { name, description: field("description"), body: match[2].trim() } : null;
}

/** The tools a host shows the model: every tool except the ones an MCP App screen keeps for itself. */
export function modelTools(tools: McpTool[]): Anthropic.Tool[] {
  return tools
    .filter((tool) => !tool._meta?.ui?.visibility || tool._meta.ui.visibility.includes("model"))
    .map((tool) => ({ name: tool.name, description: tool.description ?? "", input_schema: tool.inputSchema as Anthropic.Tool.InputSchema }));
}

export function skillTool(skills: Skill[]): Anthropic.Tool {
  return {
    name: SKILL_TOOL,
    description: "Load a skill's full instructions. Call it with the skill's name before doing a task that matches the skill's description, then follow what it returns.",
    input_schema: { type: "object", properties: { skill: { type: "string", enum: skills.map((s) => s.name), description: "The skill's name." } }, required: ["skill"] },
  };
}

export function loadSkill(skills: Skill[], name: unknown): { text: string; isError: boolean } {
  const skill = skills.find((s) => s.name === name);
  return skill ? { text: skill.body, isError: false } : { text: `No skill called ${String(name)}.`, isError: true };
}

const LONDON_DAY = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "long", day: "numeric", month: "long", year: "numeric" });
const londonDay = (now: Date) => {
  const part = (type: string) => LONDON_DAY.formatToParts(now).find((p) => p.type === type)?.value ?? "";
  return `${part("weekday")} ${part("day")} ${part("month")} ${part("year")}`;
};

/** A system prompt shaped like a chat host's: the date, the connector's own instructions and the skills by name and description. */
export function mutSystem({ now, connector, instructions, skills }: { now: Date; connector: string; instructions: string; skills: Skill[] }): string {
  const listed = skills.map((s) => `<skill name="${s.name}">${s.description}</skill>`).join("\n");
  return [
    "You are Claude, an AI assistant made by Anthropic, talking with a person in the Claude app.",
    `Today is ${londonDay(now)}. The person is in London.`,
    `The person has connected the "${connector}" connector. Its server gives these instructions:\n<connector_instructions>\n${instructions}\n</connector_instructions>`,
    `You have skills. When a request matches a skill's description, call the ${SKILL_TOOL} tool with that skill's name first, then follow it.\n<available_skills>\n${listed}\n</available_skills>`,
  ].join("\n\n");
}
