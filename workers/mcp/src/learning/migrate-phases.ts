import { newId } from "../ids";
import { londonDate } from "../time";
import { commitmentsOf, finishPlan, getCourse, logChange, planOf, savePlan } from "./courses";
import { normalizePhase } from "./plan";

/** Moves every course saved before phases into one active phase with a review at its end. Runs once, from prepare(). */
export function migrateCoursesToPhases(sql: SqlStorage, now: string): void {
  const at = new Date(now);
  const today = londonDate(at);
  const commitments = commitmentsOf(sql);
  const rows = sql.exec<{ id: string }>("SELECT id FROM courses WHERE phases = '[]' ORDER BY created_at, rowid").toArray();
  for (const { id } of rows) {
    const course = getCourse(sql, id)!;
    const phase = normalizePhase({
      id: newId("ph"),
      title: course.title,
      purpose: course.summary || course.success,
      week_start: 1,
      week_end: 1,
      exit_criteria: course.success ? [course.success] : [],
      topic_ids: course.topics.map((topic) => topic.id),
      status: "active",
    });
    const plan = finishPlan(
      {
        ...planOf(course),
        milestones: course.milestones.map((milestone) => ({ ...milestone, id: milestone.id || newId("ms") })),
        phases: [phase],
        steps: course.steps.map((step) => ({ ...step, phase_id: phase.id })),
        start_date: londonDate(course.created_at),
      },
      commitments,
      today,
    );
    if ("error" in plan) {
      console.error(`Left ${id} out of phases: ${plan.message}`);
      continue;
    }
    savePlan(sql, id, plan, at, false);
    logChange(sql, course, "Moved into phases", at);
  }
}
