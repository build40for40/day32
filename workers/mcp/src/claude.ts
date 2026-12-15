import Anthropic from "@anthropic-ai/sdk";

export const DEFAULT_DREAM_MODEL = "claude-opus-5-5";
export const DREAM_TIMEOUT_MS = 10 * 60_000;

export function dreamModel(env: Pick<Env, "DREAM_MODEL">): string {
  return env.DREAM_MODEL?.trim() || DEFAULT_DREAM_MODEL;
}

export function createClient(apiKey: string, timeout = DREAM_TIMEOUT_MS): Anthropic {
  return new Anthropic({
    apiKey,
    maxRetries: 1,
    timeout,
    // The Workers global can throw "Illegal invocation" when it's called unbound.
    fetch: (input, init) => fetch(input, init),
  });
}
