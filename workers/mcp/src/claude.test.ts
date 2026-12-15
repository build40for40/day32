import Anthropic from "@anthropic-ai/sdk";
import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createClient, DEFAULT_DREAM_MODEL, DREAM_TIMEOUT_MS, dreamModel } from "./claude";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("dreamModel", () => {
  it("reads DREAM_MODEL, falling back to Opus when it's blank", () => {
    expect(dreamModel(env)).toBe("claude-opus-5-5");
    expect(dreamModel({ DREAM_MODEL: " claude-fake-model " })).toBe("claude-fake-model");
    expect(dreamModel({ DREAM_MODEL: " " })).toBe(DEFAULT_DREAM_MODEL);
    expect(dreamModel({ DREAM_MODEL: undefined as unknown as string })).toBe(DEFAULT_DREAM_MODEL);
  });
});

describe("createClient", () => {
  it("builds a client with the key and timeout without touching the network", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const client = createClient("fake-anthropic-key");
    expect(client).toBeInstanceOf(Anthropic);
    expect(client.apiKey).toBe("fake-anthropic-key");
    expect(client.timeout).toBe(DREAM_TIMEOUT_MS);
    expect(client.maxRetries).toBe(1);
    expect(createClient("fake-anthropic-key", 5_000).timeout).toBe(5_000);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
