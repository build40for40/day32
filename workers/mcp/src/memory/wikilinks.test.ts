import { describe, expect, it } from "vitest";
import { parseWikilinks, resolveLink, wikilink } from "./wikilinks";

describe("parseWikilinks", () => {
  it("finds plain, labelled and heading links, once each, in order", () => {
    const body = ["Did [[notes/fake-a]] and [[fake-b|the other one]].", "See [[notes/fake-a#Part]] and [[MEMORY.md]]."].join("\n");
    expect(parseWikilinks(body)).toEqual(["notes/fake-a.md", "fake-b.md", "MEMORY.md"]);
  });

  it("ignores empty and broken links", () => {
    expect(parseWikilinks("[[]] [[#Heading]] [[ ]] [[half [single] [[two\nlines]] plain text")).toEqual([]);
  });
});

describe("resolveLink and wikilink", () => {
  it("adds .md unless the target already has an extension", () => {
    expect(resolveLink(" /notes/abc ")).toBe("notes/abc.md");
    expect(resolveLink("notes/abc.md")).toBe("notes/abc.md");
    expect(resolveLink("  ")).toBeNull();
  });

  it("writes links without the extension", () => {
    expect(wikilink("notes/abc.md")).toBe("[[notes/abc]]");
    expect(wikilink("notes/abc.md", "that page")).toBe("[[notes/abc|that page]]");
  });
});
