import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { openPearlText } from "./index.ts";
import { parseSkill } from "./skills.ts";
import { DRAFTS_PATH, SKILLS_DIR, readDraft, renderDrafts, renderSkills } from "./skill.ts";

const RUN = "run `pnpm --filter @day32/instructions skill` after changing a skill";

describe("the generated skills", () => {
  const files = renderSkills();

  it("renders plan, session, reflect and socratic-tutor with its licence", () => {
    expect([...files.keys()]).toEqual(["plan/SKILL.md", "session/SKILL.md", "reflect/SKILL.md", "socratic-tutor/SKILL.md", "socratic-tutor/LICENSE"]);
    const names = [...files].filter(([path]) => path.endsWith("SKILL.md")).map(([, text]) => /^---\nname: "?([a-z-]+)"?\n/.exec(text)?.[1]);
    expect(names).toEqual(["plan", "session", "reflect", "socratic-tutor"]);
  });

  it(`matches every committed file, so ${RUN}`, () => {
    for (const [path, text] of files) expect(readFileSync(join(SKILLS_DIR, path), "utf8"), path).toBe(text);
  });

  it(`keeps drafts.ts in step with learning design, so ${RUN}`, () => {
    expect(readFileSync(DRAFTS_PATH, "utf8")).toBe(renderDrafts(readDraft("plan"), readDraft("reflect")));
  });

  it("hands the notebook to both installed and chat-only clients, even when a review is due", () => {
    for (const route of ["plan", "session", "reflect"] as const) {
      const { body } = parseSkill(files.get(`${route}/SKILL.md`)!);
      const reply = openPearlText("Saved course.", route);
      expect(body).toContain("`show_course`");
      expect(reply).toContain(body);
      const guide = reply.slice(0, reply.indexOf(body));
      for (const method of ["startLesson", "getLesson", "updateLesson"]) {
        expect(guide).toContain(`brain.${method}`);
        expect(files.get("session/SKILL.md")).toContain(`brain.${method}`);
      }
    }
  });

  it("no longer has the day32 skill or the old tool name", () => {
    expect(existsSync(join(SKILLS_DIR, "day32"))).toBe(false);
    for (const text of files.values()) expect(text).not.toContain("open_day32");
  });

  it("carries the MIT notice without a contact email", () => {
    const licence = files.get("socratic-tutor/LICENSE")!;
    expect(licence).toContain("Copyright (c) 2026 Jane Street Group, LLC\n");
    expect(licence).not.toContain("@");
  });
});
