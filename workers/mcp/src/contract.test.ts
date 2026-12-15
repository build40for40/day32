import { describe, expect, it } from "vitest";
import { BRAIN_ERROR_STATUS, brainError, isBrainError, MAX_PAGE_CHARS, pagePath, recallInput, writePageInput } from "./contract";

describe("input schemas", () => {
  it("takes page paths of up to four folders ending .md, and refuses anything else", () => {
    expect(pagePath.parse(" a/b.md ")).toBe("a/b.md");
    expect(pagePath.safeParse("MEMORY.md").success).toBe(true);
    expect(pagePath.safeParse("a/b/c/d/e.md").success).toBe(true);
    const tooLong = `${"a".repeat(118)}.md`;
    for (const path of ["../x.md", "a/../x.md", "/x.md", "fake", "fake.txt", "a b.md", "a/b/c/d/e/f.md", tooLong]) expect(pagePath.safeParse(path).success, path).toBe(false);
  });

  it("refuses a blank or oversized page", () => {
    expect(writePageInput.safeParse({ path: "fake.md", body: "Fake text." }).success).toBe(true);
    expect(writePageInput.safeParse({ path: "fake.md", body: "  \n " }).success).toBe(false);
    expect(writePageInput.safeParse({ path: "fake.md", body: "x".repeat(MAX_PAGE_CHARS + 1) }).success).toBe(false);
  });

  it("bounds a recall query", () => {
    expect(recallInput.parse({ query: " fake query " })).toEqual({ query: "fake query" });
    expect(recallInput.safeParse({ query: "x" }).success).toBe(false);
    expect(recallInput.safeParse({ query: "x".repeat(201) }).success).toBe(false);
  });
});

describe("brain errors", () => {
  it("maps each code to its HTTP status", () => {
    expect(BRAIN_ERROR_STATUS).toEqual({ invalid_input: 400, page_not_found: 404, page_protected: 400, vault_full: 400 });
  });

  it("tells a brain error from anything else", () => {
    expect(brainError("page_not_found", "No page at fake.md.")).toEqual({ error: "page_not_found", message: "No page at fake.md." });
    expect(isBrainError(brainError("vault_full", "Fake."))).toBe(true);
    expect(isBrainError({ error: "made_up", message: "Fake." })).toBe(false);
    expect(isBrainError({ error: "invalid_input" })).toBe(false);
    expect(isBrainError([])).toBe(false);
    expect(isBrainError(null)).toBe(false);
  });
});
