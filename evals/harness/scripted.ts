import type Anthropic from "@anthropic-ai/sdk";
import type { ModelCall } from "./models.ts";
import type { DryRunScript, Role, ScriptedTurn, Verdict } from "./types.ts";

export const LEARNER_END = "<<END>>";
const FALLBACK_MUT: ScriptedTurn = { content: [{ type: "text", text: "That's everything from me for now." }] };

const roughTokens = (value: unknown) => Math.ceil(JSON.stringify(value ?? "").length / 4);

function message(content: Anthropic.ContentBlock[], stop: string, params: Anthropic.MessageCreateParamsNonStreaming): Anthropic.Message {
  return {
    id: `msg_dry_${crypto.randomUUID().slice(0, 8)}`,
    type: "message",
    role: "assistant",
    model: params.model,
    content,
    stop_reason: stop,
    stop_sequence: null,
    usage: { input_tokens: roughTokens([params.system, params.messages]), output_tokens: roughTokens(content), cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
  } as unknown as Anthropic.Message;
}

function lastUserText(params: Anthropic.MessageCreateParamsNonStreaming): string {
  const last = params.messages.at(-1);
  if (!last) return "";
  return typeof last.content === "string" ? last.content : last.content.map((block) => ("text" in block ? block.text : "")).join("\n");
}

/** The judge's dry-run answer: the canned verdict for the check named in the request, else a pass quoting the transcript's first line. */
function judgeVerdict(script: DryRunScript | undefined, params: Anthropic.MessageCreateParamsNonStreaming): Verdict {
  const text = lastUserText(params);
  const criterion = text.match(/<criterion id="([^"]+)">/)?.[1] ?? "";
  const canned = script?.judge?.[criterion];
  if (canned) return canned;
  const firstLine = text.match(/<transcript>\n([^\n]{1,80})/)?.[1] ?? "";
  return { score: 4, pass: true, evidence: firstLine ? [{ quote: firstLine }] : [], reasoning: "Dry run: no canned verdict for this criterion." };
}

/**
 * A fake Messages API that replays canned turns, so the harness, graders and report run without a key.
 * Each call to this function starts its own queues, so every run of a scenario replays the same script.
 */
export function scriptedCall(script: DryRunScript | undefined): ModelCall {
  const mut = [...(script?.mut ?? [])];
  const learner = [...(script?.learner ?? [])];
  return async (role: Role, params) => {
    if (role === "judge") return message([{ type: "text", text: JSON.stringify(judgeVerdict(script, params)) } as Anthropic.ContentBlock], "end_turn", params);
    if (role === "learner") return message([{ type: "text", text: learner.shift() ?? LEARNER_END } as Anthropic.ContentBlock], "end_turn", params);
    const turn = mut.shift() ?? FALLBACK_MUT;
    const content = turn.content.map((block) =>
      block.type === "text" ? { type: "text", text: block.text, citations: null } : { type: "tool_use", id: `toolu_dry_${crypto.randomUUID().slice(0, 8)}`, name: block.name, input: block.input },
    ) as Anthropic.ContentBlock[];
    return message(content, turn.stop_reason ?? (content.some((block) => block.type === "tool_use") ? "tool_use" : "end_turn"), params);
  };
}
