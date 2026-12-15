import { migrate } from "../../workers/mcp/src/schema";
import { writeFile } from "../../workers/mcp/src/memory/vault";
import type { Learner } from "./harness";

/** The schema version courses were saved at before phases. */
export const PRE_PHASES_VERSION = 2;

export interface LegacyStep {
  id: string;
  title: string;
  kind: "study" | "practice";
  minutes: number;
  topic?: string;
  detail?: string;
  done_on: string | null;
}

export interface LegacyTopic {
  id: string;
  name: string;
  prerequisites?: string[];
  level?: number | null;
  evidence?: string[];
  gaps?: string[];
}

export interface LegacyCourse {
  legacy: true;
  id: string;
  goal_id: string;
  title: string;
  summary: string;
  colour: string;
  status: "active" | "paused" | "done";
  success: string;
  notes: string;
  next_action: string;
  milestones: { title: string; done: boolean }[];
  steps: LegacyStep[];
  topics: LegacyTopic[];
  changes: { date: string; reason: string }[];
  created_at: string;
  updated_at: string;
}

export interface LegacyVault {
  clock: string;
  profile?: { level?: string; interests?: string[]; study?: { minutes: number; per_week: number } | null; practice?: { minutes: number; per_week: number } | null; preferences?: string[] };
  goals: { id: string; x: string; y: string; motivation?: string; status?: string; created_at: string }[];
  courses: LegacyCourse[];
  sessions: { id: string; course_id: string | null; step_id: string | null; date: string; kind: "study" | "practice"; minutes: number; summary: string; topic_ids?: string[]; created_at: string }[];
  checks: { id: string; course_id: string; date: string; kind: "check" | "quiz" | "diagnostic"; results: unknown[]; created_at: string }[];
  reflections: { id: string; course_id: string | null; date: string; summary: string; created_at: string }[];
  pages: { path: string; body: string }[];
}

const json = (value: unknown) => JSON.stringify(value ?? []);

/** Writes the vault straight into SQLite at schema version 2, the way Pearl saved it before phases. The brain migrates on its next call. */
export function seedLegacyVault(learner: Learner, vault: LegacyVault): Promise<void> {
  return learner.inSql((sql) => {
    migrate(sql, vault.clock, PRE_PHASES_VERSION);
    const p = vault.profile;
    if (p) {
      sql.exec(
        "INSERT INTO profile (id, level, interests, study, practice, styles, active_style, preferences, updated_at) VALUES (1, ?, ?, ?, ?, '[]', 'socratic-tutor', ?, ?)",
        p.level ?? "",
        json(p.interests),
        p.study ? JSON.stringify(p.study) : null,
        p.practice ? JSON.stringify(p.practice) : null,
        json(p.preferences),
        vault.clock,
      );
    }
    for (const g of vault.goals) sql.exec("INSERT INTO goals (id, x, y, motivation, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)", g.id, g.x, g.y, g.motivation ?? "", g.status ?? "active", g.created_at, g.created_at);
    for (const c of vault.courses) {
      sql.exec(
        "INSERT INTO courses (id, goal_id, title, summary, colour, status, success, notes, next_action, milestones, steps, changes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        c.id,
        c.goal_id,
        c.title,
        c.summary,
        c.colour,
        c.status,
        c.success,
        c.notes,
        c.next_action,
        json(c.milestones),
        json(c.steps),
        json(c.changes),
        c.created_at,
        c.updated_at,
      );
      c.topics.forEach((t, position) =>
        sql.exec(
          "INSERT INTO topics (id, course_id, position, name, prerequisites, level, evidence, gaps, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
          t.id,
          c.id,
          position,
          t.name,
          json(t.prerequisites),
          t.level ?? null,
          json(t.evidence),
          json(t.gaps),
          c.updated_at,
        ),
      );
    }
    for (const s of vault.sessions)
      sql.exec("INSERT INTO sessions (id, course_id, step_id, date, kind, minutes, summary, learner_notes, topic_ids, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, '', ?, ?)", s.id, s.course_id, s.step_id, s.date, s.kind, s.minutes, s.summary, json(s.topic_ids), s.created_at);
    for (const k of vault.checks) sql.exec("INSERT INTO checks (id, course_id, date, kind, results, created_at) VALUES (?, ?, ?, ?, ?, ?)", k.id, k.course_id, k.date, k.kind, json(k.results), k.created_at);
    for (const r of vault.reflections) sql.exec("INSERT INTO reflections (id, course_id, date, summary, created_at) VALUES (?, ?, ?, ?, ?)", r.id, r.course_id, r.date, r.summary, r.created_at);
    for (const page of vault.pages) writeFile(sql, page.path, page.body, vault.clock, "mcp");
  });
}
