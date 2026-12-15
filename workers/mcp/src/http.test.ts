import { describe, expect, it } from "vitest";
import { brainError, rememberInput } from "./contract";
import { BASE_PATH, brainErrorResponse, HttpError, isApiPath, parseInput, readJson } from "./http";

const post = (body: string, headers: Record<string, string> = {}) => new Request("https://example.com/", { method: "POST", body, headers });

async function thrown(fn: () => unknown): Promise<HttpError> {
  try {
    await fn();
  } catch (e) {
    if (e instanceof HttpError) return e;
    throw e;
  }
  throw new Error("Nothing was thrown");
}

describe("isApiPath", () => {
  it("takes the base path and anything under it, and nothing that only starts the same", () => {
    expect(isApiPath(BASE_PATH)).toBe(true);
    expect(isApiPath(`${BASE_PATH}/me`)).toBe(true);
    expect(isApiPath(`${BASE_PATH}x`)).toBe(false);
    expect(isApiPath("/day32")).toBe(false);
    expect(isApiPath("/")).toBe(false);
  });
});

describe("readJson", () => {
  it("parses a body under the limit", async () => {
    expect(await readJson(post('{"fact":"Fake"}'), 100)).toEqual({ fact: "Fake" });
  });

  it("refuses a body that's too big or isn't JSON", async () => {
    expect((await thrown(() => readJson(post("x".repeat(101)), 100))).code).toBe("body_too_large");
    expect((await thrown(() => readJson(post("{}", { "Content-Length": "101" }), 100))).status).toBe(413);
    expect((await thrown(() => readJson(post("{not json"), 100))).code).toBe("invalid_json");
  });
});

describe("parseInput", () => {
  it("returns the parsed input, or a 400 listing each issue by path", async () => {
    expect(parseInput(rememberInput, { fact: "  Fake fact  " })).toEqual({ fact: "Fake fact" });
    const e = await thrown(() => parseInput(rememberInput, { fact: 4 }));
    expect([e.status, e.code]).toEqual([400, "invalid_input"]);
    expect(e.extra).toEqual({ issues: [{ path: "fact", message: expect.any(String) }] });
  });
});

describe("brainErrorResponse", () => {
  it("answers with the code's status and message", async () => {
    const response = brainErrorResponse(brainError("page_not_found", "No page at fake.md."));
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "page_not_found", message: "No page at fake.md." });
    expect(brainErrorResponse(brainError("invalid_input", "Fake.")).status).toBe(400);
  });
});
