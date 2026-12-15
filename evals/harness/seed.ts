import type { SeedCourse, SeedItem, Vault } from "./types.ts";

export interface SeededCourse {
  id: string;
  title: string;
  steps: { id: string; title: string; kind: string; minutes: number }[];
  topics: { id: string; name: string }[];
  phases: { id: string }[];
}

/** Runs brain.* scripts through Pearl's execute tool at a given instant, and reads a course back. */
export interface SeedExecutor {
  execute: (code: string, at: string) => Promise<{ text: string; isError: boolean }>;
  course: (id: string, at: string) => Promise<SeededCourse>;
}

const omit = (item: SeedItem, ...keys: string[]) => Object.fromEntries(Object.entries(item).filter(([key]) => key !== "at" && !keys.includes(key)));
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const call = (method: string, input: unknown, pick = "") => `const result = await brain.${method}(${JSON.stringify(input)});\nreturn ${pick ? `result.${pick}` : "result"};`;
const eveningOf = (date: string) => `${date}T19:00:00Z`;

/**
 * Seeds a fresh brain through the same validated path the model uses, in the order profile, goals, courses
 * (with their done steps), sessions, checks, reflections and pages. Returns every error instead of throwing.
 */
export async function seedVault(vault: Vault, exec: SeedExecutor): Promise<string[]> {
  const errors: string[] = [];
  const goals = new Map<string, string>();
  const courses: SeededCourse[] = [];
  const run = async (label: string, code: string, at: string): Promise<string | null> => {
    const { text, isError } = await exec.execute(code, at);
    if (isError) {
      errors.push(`${label}: ${text}`);
      return null;
    }
    return text.trim();
  };
  const courseFor = (title: unknown) => (typeof title === "string" ? courses.find((c) => same(c.title, title)) : courses.at(-1));

  if (vault.profile) await run("profile", call("setProfile", omit(vault.profile)), vault.profile.at ?? vault.clock);
  for (const goal of vault.goals ?? []) {
    const id = await run(`goal ${goal.key ?? ""}`.trim(), call("setGoal", omit(goal, "key"), "id"), goal.at ?? vault.clock);
    if (id && goal.key) goals.set(goal.key, id);
  }
  for (const course of vault.courses ?? []) await seedCourse(course);
  for (const session of vault.sessions ?? []) {
    const course = courseFor(session.course);
    const step = typeof session.step === "string" ? course?.steps.find((s) => same(s.title, session.step as string)) : undefined;
    const input = { ...omit(session, "course", "step"), ...(course ? { course_id: course.id } : {}), ...(step ? { step_id: step.id } : {}) };
    await run("session", call("logSession", input, "id"), session.at ?? vault.clock);
  }
  for (const check of vault.checks ?? []) {
    const course = courseFor(check.course);
    if (!course) {
      errors.push("check: no course to record it against");
      continue;
    }
    const results = ((check.results ?? []) as SeedItem[]).map((r) => ({ ...omit(r, "topic"), topic_id: course.topics.find((t) => same(t.name, String(r.topic)))?.id ?? String(r.topic) }));
    const phase = typeof check.phase === "number" ? course.phases[check.phase - 1]?.id : undefined;
    await run("check", call("recordCheck", { ...omit(check, "course", "phase", "results"), course_id: course.id, results, ...(phase ? { phase_id: phase } : {}) }, "id"), check.at ?? vault.clock);
  }
  for (const reflection of vault.reflections ?? []) {
    const course = courseFor(reflection.course);
    await run("reflection", call("reflect", { ...omit(reflection, "course"), ...(course ? { course_id: course.id } : {}) }, "reflection.id"), reflection.at ?? vault.clock);
  }
  for (const page of vault.pages ?? []) await run(`page ${page.path}`, call("writePage", { path: page.path, body: page.body }, "path"), page.at ?? vault.clock);
  return errors;

  async function seedCourse(course: SeedCourse): Promise<void> {
    if (course.legacy) {
      errors.push("course: legacy courses are seeded by Layer 1, not by behavioural scenarios");
      return;
    }
    const at = course.at ?? vault.clock;
    const goalId = course.goal ? goals.get(course.goal) : undefined;
    if (course.goal && !goalId) {
      errors.push(`course: no seeded goal with key ${course.goal}`);
      return;
    }
    const id = await run(`course ${String(course.title)}`, call("createCourse", { ...omit(course, "goal", "done", "legacy"), ...(goalId ? { goal_id: goalId } : {}) }, "id"), at);
    if (!id) return;
    const saved = await exec.course(id, at);
    courses.push(saved);
    for (const done of course.done ?? []) {
      const step = saved.steps.find((s) => same(s.title, done.title));
      if (!step) {
        errors.push(`course ${saved.title}: no step called "${done.title}" to mark done`);
        continue;
      }
      const input = { course_id: id, step_id: step.id, date: done.date, kind: step.kind === "practice" ? "practice" : "study", minutes: done.minutes ?? step.minutes, summary: done.summary ?? `Worked through "${step.title}".` };
      await run(`done ${step.title}`, call("logSession", input, "id"), eveningOf(done.date));
    }
  }
}
