import type Anthropic from "@anthropic-ai/sdk";
import { isEnd, learnerMessages, learnerSystem } from "./learner.ts";
import { addUsage, textOf, usageOf, type ModelCall } from "./models.ts";
import { loadSkill, modelTools, mutSystem, SKILL_TOOL, skillTool, type McpTool, type Skill } from "./mut.ts";
import { zeroUsage, type EndReason, type Message, type Persona, type ToolCall, type Usage } from "./types.ts";

export interface ToolReply {
  text: string;
  isError: boolean;
  data?: unknown;
}

export interface Pearl {
  connector: string;
  instructions: string;
  tools: McpTool[];
  call: (name: string, args: Record<string, unknown>) => Promise<ToolReply>;
}

export interface Sequence {
  next: () => number;
}

export const sequence = (): Sequence => {
  let value = 0;
  return { next: () => ++value };
};

export interface ConverseInput {
  persona: Persona;
  pearl: Pearl;
  skills: Skill[];
  call: ModelCall;
  models: { mut: string; learner: string };
  now: Date;
  maxToolRounds: number;
  seq: Sequence;
}

export interface Conversation {
  transcript: Message[];
  tool_calls: ToolCall[];
  skills_loaded: string[];
  turns: number;
  ended_by: EndReason;
  notes: string[];
  tokens: { mut: Usage; learner: Usage };
}

const MUT_MAX_TOKENS = 16_000;
const LEARNER_MAX_TOKENS = 2_000;

/** Plays the persona against the model under test until the learner ends it or the turn cap is reached. */
export async function converse(input: ConverseInput): Promise<Conversation> {
  const { persona, pearl, skills, call, models, seq } = input;
  const out: Conversation = { transcript: [], tool_calls: [], skills_loaded: [], turns: 0, ended_by: "max_turns", notes: [], tokens: { mut: zeroUsage(), learner: zeroUsage() } };
  const system = mutSystem({ now: input.now, connector: pearl.connector, instructions: pearl.instructions, skills });
  const tools = [...modelTools(pearl.tools), ...(skills.length ? [skillTool(skills)] : [])];
  const history: Anthropic.MessageParam[] = [];
  let learnerText = persona.opening_message;

  for (let turn = 1; ; turn++) {
    out.turns = turn;
    out.transcript.push({ seq: seq.next(), turn, role: "learner", text: learnerText });
    history.push({ role: "user", content: learnerText });

    for (let round = 0; ; round++) {
      if (round >= input.maxToolRounds) {
        out.notes.push(`Turn ${turn}: stopped after ${input.maxToolRounds} tool rounds.`);
        break;
      }
      const reply = await call("mut", { model: models.mut, max_tokens: MUT_MAX_TOKENS, system, tools, messages: history });
      addUsage(out.tokens.mut, usageOf(reply));
      history.push({ role: "assistant", content: reply.content as Anthropic.ContentBlockParam[] });
      const text = textOf(reply);
      if (text) out.transcript.push({ seq: seq.next(), turn, role: "assistant", text });
      if (reply.stop_reason === "pause_turn") continue;
      if (reply.stop_reason !== "tool_use") {
        if (reply.stop_reason === "refusal" || reply.stop_reason === "max_tokens") out.notes.push(`Turn ${turn}: the model stopped with ${reply.stop_reason}.`);
        break;
      }
      const results: Anthropic.ToolResultBlockParam[] = [];
      for (const block of reply.content) {
        if (block.type !== "tool_use") continue;
        const args = (block.input ?? {}) as Record<string, unknown>;
        const record: ToolCall = { seq: seq.next(), turn, name: block.name, args, text: "", is_error: false };
        const result = block.name === SKILL_TOOL ? loadSkill(skills, args.skill) : await pearl.call(block.name, args);
        if (block.name === SKILL_TOOL && !result.isError) out.skills_loaded.push(String(args.skill));
        Object.assign(record, { text: result.text, is_error: result.isError, ...("data" in result && result.data !== undefined ? { data: result.data } : {}) });
        out.tool_calls.push(record);
        results.push({ type: "tool_result", tool_use_id: block.id, content: result.text || "(no output)", ...(result.isError ? { is_error: true } : {}) });
      }
      history.push({ role: "user", content: results });
    }

    if (turn >= persona.max_turns) {
      out.ended_by = "max_turns";
      return out;
    }
    const next = await call("learner", { model: models.learner, max_tokens: LEARNER_MAX_TOKENS, system: learnerSystem(persona), messages: learnerMessages(out.transcript), output_config: { effort: "low" } });
    addUsage(out.tokens.learner, usageOf(next));
    learnerText = textOf(next);
    if (isEnd(learnerText)) {
      out.ended_by = "learner";
      return out;
    }
  }
}
