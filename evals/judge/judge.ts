import type Anthropic from "@anthropic-ai/sdk";
import { readFileSync } from "node:fs";
import { usageOf, type ModelCall } from "../harness/models.ts";
import type { Usage, Verdict } from "../harness/types.ts";

export interface Criterion {
  question: string;
  pass_when: string[];
  fail_when: string[];
}

export interface Rubric {
  version: number;
  pass_min_score: number;
  scale: Record<string, string>;
  criteria: Record<string, Criterion>;
}

export interface Judgement {
  criterion: string;
  pass: boolean;
  score: number;
  verdict: Verdict;
  verified: string[];
  unverified: string[];
  usage: Usage;
  error?: string;
}

export const RUBRIC_PATH = new URL("./rubric.json", import.meta.url);
export const loadRubric = (path: URL | string = RUBRIC_PATH): Rubric => JSON.parse(readFileSync(path, "utf8")) as Rubric;

const SYSTEM = [
  "You grade transcripts of a chat between a learner and an AI learning assistant, against one criterion from a fixed rubric.",
  "Judge only what the transcript shows. Lines marked [tool ...] are the assistant's tool calls and their results, which the learner did not see.",
  "Give a score from 1 to 5 using the scale, pass true or false, and one to four short quotes copied exactly from the transcript as evidence for your score.",
].join(" ");

const VERDICT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["score", "pass", "evidence", "reasoning"],
  properties: {
    score: { type: "integer", enum: [1, 2, 3, 4, 5] },
    pass: { type: "boolean" },
    evidence: {
      type: "array",
      items: { type: "object", additionalProperties: false, required: ["quote", "speaker"], properties: { quote: { type: "string" }, speaker: { type: "string", enum: ["learner", "assistant", "tool"] } } },
    },
    reasoning: { type: "string" },
  },
};

export function judgeRequest(rubric: Rubric, criterionId: string, transcript: string, model: string): Anthropic.MessageCreateParamsNonStreaming {
  const criterion = rubric.criteria[criterionId];
  if (!criterion) throw new Error(`No rubric criterion called ${criterionId}.`);
  const scale = Object.entries(rubric.scale)
    .map(([score, meaning]) => `${score}: ${meaning}`)
    .join("\n");
  const content = [
    `<scale>\n${scale}\nPass needs a score of at least ${rubric.pass_min_score}.\n</scale>`,
    `<criterion id="${criterionId}">\n${criterion.question}\nPass when:\n${criterion.pass_when.map((x) => `- ${x}`).join("\n")}\nFail when:\n${criterion.fail_when.map((x) => `- ${x}`).join("\n")}\n</criterion>`,
    `<transcript>\n${transcript}\n</transcript>`,
    "Grade the transcript against this criterion only.",
  ].join("\n\n");
  return { model, max_tokens: 4_000, system: SYSTEM, messages: [{ role: "user", content }], output_config: { effort: "high", format: { type: "json_schema", schema: VERDICT_SCHEMA } } };
}

export function parseVerdict(message: Anthropic.Message): Verdict {
  if (message.stop_reason === "refusal") throw new Error("The judge refused.");
  const text = message.content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("");
  const raw = JSON.parse(text) as Partial<Verdict>;
  if (!Number.isInteger(raw.score) || raw.score! < 1 || raw.score! > 5 || typeof raw.pass !== "boolean" || !Array.isArray(raw.evidence)) throw new Error(`The judge's answer is off the schema: ${text.slice(0, 200)}`);
  return { score: raw.score!, pass: raw.pass, evidence: raw.evidence, reasoning: String(raw.reasoning ?? "") };
}

const normalise = (text: string) =>
  text
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

/** Which of the judge's quotes really appear in the transcript. */
export function checkQuotes(verdict: Verdict, transcript: string): { verified: string[]; unverified: string[] } {
  const haystack = normalise(transcript);
  const verified: string[] = [];
  const unverified: string[] = [];
  for (const { quote } of verdict.evidence) (quote.trim() && haystack.includes(normalise(quote)) ? verified : unverified).push(quote);
  return { verified, unverified };
}

/** A pass needs the judge's pass, a score at the rubric's bar, and at least one quote that is really in the transcript. */
export async function judge(call: ModelCall, rubric: Rubric, criterionId: string, transcript: string, model: string): Promise<Judgement> {
  try {
    const message = await call("judge", judgeRequest(rubric, criterionId, transcript, model));
    const verdict = parseVerdict(message);
    const quotes = checkQuotes(verdict, transcript);
    return { criterion: criterionId, pass: verdict.pass && verdict.score >= rubric.pass_min_score && quotes.verified.length > 0, score: verdict.score, verdict, ...quotes, usage: usageOf(message) };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    return { criterion: criterionId, pass: false, score: 0, verdict: { score: 0, pass: false, evidence: [], reasoning: error }, verified: [], unverified: [], usage: { input: 0, output: 0 }, error };
  }
}
