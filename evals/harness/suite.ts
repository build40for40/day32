import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { DryRunScript, Persona, Suite, Vault } from "./types.ts";

const PERSONA_ID = /^S\d{1,2}-[a-z0-9-]+$/;
const SCENARIO_ID = /^S\d{1,2}$/;

const readJson = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
const jsonFiles = (dir: string) => (existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".json")).sort() : []);

/** What's wrong with a persona against fixtures/schema/persona.schema.json, as messages. */
export function personaProblems(value: unknown): string[] {
  const p = value as Partial<Persona>;
  const problems: string[] = [];
  if (typeof p.id !== "string" || !PERSONA_ID.test(p.id)) problems.push("id must look like S1-short-name");
  if (typeof p.scenario !== "string" || !SCENARIO_ID.test(p.scenario)) problems.push("scenario must look like S1");
  if (p.id && p.scenario && !p.id.startsWith(`${p.scenario}-`)) problems.push("id must start with its scenario");
  for (const key of ["persona_card", "opening_message"] as const) if (typeof p[key] !== "string" || !p[key]) problems.push(`${key} must be a non-empty string`);
  if (p.vault !== undefined && typeof p.vault !== "string") problems.push("vault must be a file name");
  if (!Array.isArray(p.hidden_facts) || p.hidden_facts.some((f) => typeof f?.fact !== "string" || typeof f?.reveal_when !== "string")) problems.push("hidden_facts must be a list of {fact, reveal_when}");
  if (!Array.isArray(p.behaviour_rules) || p.behaviour_rules.some((r) => typeof r !== "string")) problems.push("behaviour_rules must be a list of strings");
  if (!Number.isInteger(p.max_turns) || p.max_turns! < 1 || p.max_turns! > 20) problems.push("max_turns must be a whole number from 1 to 20");
  return problems;
}

/** What's wrong with a vault against fixtures/schema/vault.schema.json, as messages. */
export function vaultProblems(value: unknown): string[] {
  const v = value as Partial<Vault>;
  const problems: string[] = [];
  if (typeof v.clock !== "string" || Number.isNaN(Date.parse(v.clock))) problems.push("clock must be an ISO instant");
  for (const key of ["goals", "courses", "sessions", "checks", "reflections", "pages"] as const) if (v[key] !== undefined && !Array.isArray(v[key])) problems.push(`${key} must be a list`);
  if (v.profile !== undefined && (typeof v.profile !== "object" || v.profile === null)) problems.push("profile must be an object");
  if (v.pages?.some((page) => typeof page.path !== "string" || typeof page.body !== "string")) problems.push("every page needs a path and a body");
  return problems;
}

/** Personas, scenario vaults and dry-run scripts, checked, or an error listing every problem. */
export function loadSuite(evalsDir: string): Suite {
  const problems: string[] = [];
  const personas = jsonFiles(join(evalsDir, "fixtures/personas")).map((file) => {
    const persona = readJson(join(evalsDir, "fixtures/personas", file));
    problems.push(...personaProblems(persona).map((p) => `personas/${file}: ${p}`));
    return persona as Persona;
  });
  const vaults: Record<string, Vault> = {};
  for (const file of jsonFiles(join(evalsDir, "fixtures/vaults"))) {
    const vault = readJson(join(evalsDir, "fixtures/vaults", file));
    problems.push(...vaultProblems(vault).map((p) => `vaults/${file}: ${p}`));
    vaults[file] = vault as Vault;
  }
  for (const persona of personas) if (persona.vault && !vaults[persona.vault]) problems.push(`personas/${persona.id}: no vault called ${persona.vault}`);
  const seen = new Set<string>();
  for (const persona of personas) {
    if (seen.has(persona.scenario)) problems.push(`personas: two personas for ${persona.scenario}`);
    seen.add(persona.scenario);
  }
  const dry_run: Record<string, DryRunScript> = {};
  for (const file of jsonFiles(join(evalsDir, "harness/dry-run"))) {
    const script = readJson(join(evalsDir, "harness/dry-run", file)) as DryRunScript;
    dry_run[script.scenario] = script;
  }
  if (problems.length) throw new Error(`The eval fixtures have problems:\n${problems.join("\n")}`);
  return { personas, vaults, dry_run };
}

/** Every SKILL.md under plugin/skills, as text, for the model under test only. */
export function loadSkillTexts(repoDir: string): string[] {
  const dir = join(repoDir, "plugin/skills");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .sort()
    .map((name) => join(dir, name, "SKILL.md"))
    .filter((path) => existsSync(path))
    .map((path) => readFileSync(path, "utf8"));
}
