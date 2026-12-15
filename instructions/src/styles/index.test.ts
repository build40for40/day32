import { describe, expect, it } from "vitest";
import { DEFAULT_STYLE_ID, STYLES, findStyle } from "./index.ts";

describe("learning styles", () => {
  it("has the default style", () => {
    expect(findStyle(DEFAULT_STYLE_ID)?.title).toBe("Socratic tutor");
  });

  it("finds nothing for an unknown id", () => {
    expect(findStyle("interpretive-dance")).toBeUndefined();
    expect(findStyle("")).toBeUndefined();
  });

  it("has unique ids, each matching the skill's name, with a licence notice", () => {
    expect(new Set(STYLES.map((s) => s.id)).size).toBe(STYLES.length);
    for (const style of STYLES) {
      expect(style.skill).toMatch(new RegExp(`^---\\nname: "?${style.id}"?\\n`));
      expect(style.notice).toMatch(/licence/i);
    }
  });

  it("keeps socratic-tutor word for word, starting with its upstream frontmatter", () => {
    const { skill } = findStyle("socratic-tutor")!;
    expect(skill.startsWith('---\nname: "socratic-tutor"\ndescription: "Structured Socratic tutoring when the user explicitly asks')).toBe(true);
    expect(skill).toContain("\n# Socratic Tutor\n");
    expect(skill.endsWith("restore it and continue where it\n  left off\n")).toBe(true);
  });
});
