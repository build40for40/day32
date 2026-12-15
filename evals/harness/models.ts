import Anthropic from "@anthropic-ai/sdk";
import type { Role, Usage } from "./types.ts";

export type ModelCall = (role: Role, params: Anthropic.MessageCreateParamsNonStreaming) => Promise<Anthropic.Message>;

export const DEFAULT_MODELS: Record<Role, string> = { mut: "claude-opus-5-5", learner: "claude-sonnet-5-5", judge: "claude-opus-5-5" };

const outboundFetch = globalThis.fetch.bind(globalThis);

/** Calls the Messages API with a fetch captured before any test mock replaces the global one. */
export function anthropicCall(apiKey: string): ModelCall {
  const client = new Anthropic({ apiKey, maxRetries: 4, timeout: 10 * 60_000, fetch: (input, init) => outboundFetch(input, init) });
  return (_role, params) => client.messages.stream(params).finalMessage();
}

export function usageOf(message: Anthropic.Message): Usage {
  const u = message.usage;
  return { input: u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0), output: u.output_tokens };
}

export function addUsage(into: Usage, more: Usage): Usage {
  into.input += more.input;
  into.output += more.output;
  return into;
}

export const textOf = (message: Anthropic.Message): string =>
  message.content
    .flatMap((block) => (block.type === "text" ? [block.text] : []))
    .join("\n")
    .trim();
