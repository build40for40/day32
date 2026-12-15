import { londonDate } from "../time";
import { commitmentsOf, finishPlan, getCourse, logChange, planOf, savePlan } from "./courses";
import { intoOnePhase } from "./plan";

/** Moves every course saved before phases into one active phase with a review at its end. Runs once, from prepare(). */
export function migrateCoursesToPhases(sql: SqlStorage, now: string): void {
  const at = new Date(now);
  const today = londonDate(at);
  const commitments = commitmentsOf(sql);
  const rows = sql.exec<{ id: string }>("SELECT id FROM courses WHERE phases = '[]' ORDER BY created_at, rowid").toArray();
  for (const { id } of rows) {
    const course = getCourse(sql, id)!;
    const phased = intoOnePhase({ ...planOf(course), start_date: londonDate(course.created_at) }, course, course.topics.map((topic) => topic.id));
    const plan = finishPlan(phased, commitments, today);
    if ("error" in plan) {
      console.error(`Left ${id} out of phases: ${plan.message}`);
      continue;
    }
    savePlan(sql, id, plan, at, false);
    logChange(sql, course, "Moved into phases", at);
  }
}
