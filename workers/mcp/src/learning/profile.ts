import { DEFAULT_STYLE_ID } from "@day32/instructions";
import type { Commitment, Goal, Profile, SetProfileInput } from "../contract";
import { rebuildLinks, writeFile } from "../memory/vault";
import { rescheduleActiveCourses } from "./courses";
import { listGoals } from "./goals";
import { definedKeys, fromJson, toJson, type Row } from "./json";

export const LEARNER_MD = "LEARNER.md";

const EMPTY_PROFILE: Omit<Profile, "updated_at"> = { level: "", interests: [], study: null, practice: null, styles: [], active_style: DEFAULT_STYLE_ID, preferences: [] };

export function getProfile(sql: SqlStorage): Profile | null {
  const row = sql.exec<Row>("SELECT level, interests, study, practice, styles, active_style, preferences, updated_at FROM profile WHERE id = 1").toArray()[0];
  if (!row) return null;
  return {
    level: String(row.level),
    interests: fromJson(row.interests),
    study: fromJson(row.study),
    practice: fromJson(row.practice),
    styles: fromJson(row.styles),
    active_style: String(row.active_style),
    preferences: fromJson(row.preferences),
    updated_at: String(row.updated_at),
  };
}

/** The saved profile, or the one a first setProfile starts from. */
export const profileOrDefault = (sql: SqlStorage): Omit<Profile, "updated_at"> => getProfile(sql) ?? EMPTY_PROFILE;

/** Given keys replace what's saved, arrays whole, and a null commitment clears it. New study or practice time dates every active course again. */
export function setProfile(sql: SqlStorage, input: SetProfileInput, now: Date): Profile {
  const next: Profile = { ...profileOrDefault(sql), ...definedKeys(input), updated_at: now.toISOString() } as Profile;
  sql.exec(
    `INSERT INTO profile (id, level, interests, study, practice, styles, active_style, preferences, updated_at) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET level = excluded.level, interests = excluded.interests, study = excluded.study, practice = excluded.practice,
       styles = excluded.styles, active_style = excluded.active_style, preferences = excluded.preferences, updated_at = excluded.updated_at`,
    next.level,
    toJson(next.interests),
    next.study === null ? null : toJson(next.study),
    next.practice === null ? null : toJson(next.practice),
    toJson(next.styles),
    next.active_style,
    toJson(next.preferences),
    next.updated_at,
  );
  writeLearnerPage(sql, now);
  if (input.study !== undefined || input.practice !== undefined) rescheduleActiveCourses(sql, now);
  return next;
}

export const commitmentText = (c: Commitment | null): string => (c ? `${c.minutes} minutes, ${c.per_week === 1 ? "once" : `${c.per_week} times`} a week` : "not set");
const listText = (items: string[]) => (items.length ? items.join(", ") : "none yet");

export function learnerPage(profile: Profile | null, goals: Goal[]): string {
  const p = profile ?? EMPTY_PROFILE;
  const lines = [
    "# Learner",
    "",
    "Pearl keeps this page in step with the profile and goals. Change them with brain.setProfile and brain.setGoal.",
    "",
    "## Profile",
    "",
    `- Level: ${p.level || "not set"}`,
    `- Interests: ${listText(p.interests)}`,
    `- Study: ${commitmentText(p.study)}`,
    `- Practice: ${commitmentText(p.practice)}`,
    `- Learning styles: ${listText(p.styles)}`,
    `- Active style: ${p.active_style}`,
    `- Preferences: ${listText(p.preferences)}`,
    "",
    "## Goals",
    "",
    ...(goals.length ? goals.map((g) => `- ${g.x} -> ${g.y}${g.motivation ? `. Why: ${g.motivation}` : ""} (${g.id})`) : ["- None yet"]),
  ];
  return `${lines.join("\n")}\n`;
}

export function writeLearnerPage(sql: SqlStorage, now: Date): void {
  writeFile(sql, LEARNER_MD, learnerPage(getProfile(sql), listGoals(sql).filter((g) => g.status === "active")), now.toISOString(), "mcp");
  rebuildLinks(sql);
}
