import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { loadSkillTexts, loadSuite, personaProblems, vaultProblems } from "./suite.ts";

const evalsDir = fileURLToPath(new URL("..", import.meta.url));

describe("fixture checks", () => {
  it("lists what's wrong with a persona or vault", () => {
    expect(personaProblems({ id: "S1-x", scenario: "S2", persona_card: "", opening_message: "Hi", hidden_facts: [], behaviour_rules: [], max_turns: 30 })).toEqual([
      "id must start with its scenario",
      "persona_card must be a non-empty string",
      "max_turns must be a whole number from 1 to 20",
    ]);
    expect(vaultProblems({ clock: "soon", goals: {} })).toEqual(["clock must be an ISO instant", "goals must be a list"]);
  });

  it("loads one valid persona per scenario, their vaults and the dry-run scripts", () => {
    const suite = loadSuite(evalsDir);
    expect(suite.personas.map((p) => p.scenario).sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)))).toEqual(Array.from({ length: 13 }, (_, i) => `S${i + 1}`));
    for (const p of suite.personas) if (p.vault) expect(suite.vaults).toHaveProperty([p.vault]);
    expect(Object.keys(suite.dry_run).sort()).toEqual(["S1", "S12", "S13", "S4"]);
  });

  it("reads the skills the model under test is offered", () => {
    expect(loadSkillTexts(fileURLToPath(new URL("../..", import.meta.url))).map((t) => t.match(/^name:\s*"?([\w-]+)/m)?.[1])).toEqual(["plan", "reflect", "session", "socratic-tutor"]);
  });
});
