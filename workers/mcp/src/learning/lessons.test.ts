import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { brainFor } from "../brain";
import { saveNotesInput, updateLessonInput, type Lesson } from "../contract";
import { renderSummary } from "../memory/summary";
import { fakeUser, seedCourse, seedCourseSql, withSql } from "../testing";
import { updateCourse } from "./courses";
import { listLessons, startLesson } from "./lessons";

async function setup() {
  const user = fakeUser();
  const { course } = await seedCourse(user);
  const brain = brainFor(env, user);
  const input = { course_id: course.id, step_id: course.steps[0].id, content: "Compare two leaf edges." };
  const page = await brain.startLesson(input) as Lesson;
  return { user, brain, course, input, page };
}

describe("lesson notebook", () => {
  it("reopens across chats, preserves the learner's own text and refuses stale changes in either direction", async () => {
    const { brain, user, page, course, input } = await setup();
    const { id, revision } = page;
    expect(page).toMatchObject({ revision: 1, topic_id: course.topics[0].id, finished_at: null });
    expect(renderSummary(await brain.summary())).toContain(`Open lesson: ${id}, step ${input.step_id}, revision 1`);
    const learner_notes = "   My own words\n\n";
    expect(await brain.saveNotes({ id, revision, learner_notes })).toMatchObject({ revision: 2 });
    expect(await brain.updateLesson({ id, revision, content: "Stale text" })).toMatchObject({ error: "lesson_stale" });
    const finished = await brain.updateLesson({ id, revision: 2, content: "Worked example", summary: "Compare edges" });
    expect(finished).toMatchObject({ learner_notes, revision: 3, finished_at: expect.any(String) });
    expect((await brain.summary()).open_lesson).toBeUndefined();
    expect(await brain.saveNotes({ id, revision: 2, learner_notes: "" })).toMatchObject({ error: "lesson_stale" });
    expect(await brain.updateLesson({ id, revision: 3, content: "Overwrite" })).toMatchObject({ error: "completed_work" });
    expect(await brainFor(env, user).getLesson(id)).toEqual(finished);
    expect(await brain.saveNotes({ id, revision: 3, learner_notes: "A later thought" })).toMatchObject({ revision: 4, summary: "Compare edges" });
    expect(await brainFor(env, fakeUser()).getLesson(id)).toMatchObject({ error: "lesson_not_found" });
  });

  it("retries safely, separates deliberate repeats and only hydrates the selected page", async () => {
    const { brain, page, input } = await setup();
    expect(await brain.startLesson({ ...input, content: "Retry" })).toEqual(page);
    const repeat = { ...input, previous_id: page.id, content: "Try again" };
    expect(await brain.startLesson(repeat)).toMatchObject({ error: "invalid_input" });
    await brain.updateLesson({ id: page.id, revision: 1, summary: "Tidy" });
    const next = await brain.startLesson(repeat) as Lesson;
    expect(next.id).not.toBe(page.id);
    expect(await brain.startLesson(repeat)).toEqual(next);
    expect(await brain.screen()).toMatchObject({ lessons: [{ id: next.id, content: "" }, { id: page.id, summary: "", content: "" }] });
    expect(await brain.screen(undefined, next.id)).toMatchObject({ lesson_id: next.id, lessons: [next, { id: page.id, summary: "", content: "" }] });
    expect(await brain.screen(input.course_id, "ls_fake000000")).toMatchObject({ error: "lesson_not_found" });
  });

  it("checks course ownership of steps and topics and keeps pages through a replan", async () => {
    await withSql((sql) => {
      const now = new Date();
      const { course } = seedCourseSql(sql, now);
      const input = { course_id: course.id, step_id: course.steps[0].id };
      expect(startLesson(sql, { ...input, step_id: "st_fake000000" }, now)).toMatchObject({ error: "step_not_found" });
      expect(startLesson(sql, { ...input, topic_id: "tp_fake000000" }, now)).toMatchObject({ error: "topic_not_found" });
      const page = startLesson(sql, input, now) as Lesson;
      updateCourse(sql, { id: course.id, reason: "New focus", steps: [{ title: "Another task", kind: "study", minutes: 5 }] }, now);
      expect(listLessons(sql, course.id, page.id)).toEqual([page]);
      expect(startLesson(sql, input, now)).toEqual(page);
    });
  });

  it("keeps sources on the selected page through edits, closing and a later reading recommendation", async () => {
    const { brain, page, course } = await setup();
    const source = { kind: "source" as const, url: "https://example.org/leaf", title: "Leaves", reason: "Compare leaf edges." };
    const id = page.id;
    expect(await brain.updateLesson({ id, revision: 1, references: [source] })).toMatchObject({ references: [source] });
    expect(await brain.updateLesson({ id, revision: 1, references: [] })).toMatchObject({ error: "lesson_stale" });
    expect(await brain.saveNotes({ id, revision: 2, learner_notes: "Curved edges." })).toMatchObject({ references: [source] });
    const finished = await brain.updateLesson({ id, revision: 3, summary: "Done." }) as Lesson;
    expect(finished.references).toEqual([source]);
    const references = [source, { ...source, kind: "video" as const, url: "https://example.org/watch" }];
    await brain.updateLesson({ id, revision: 4, references });
    expect(await brain.screen(course.id)).toMatchObject({ lessons: [{ references: [] }] });
    expect(await brain.screen(course.id, id)).toMatchObject({ lessons: [{ references, finished_at: finished.finished_at, learner_notes: "Curved edges.", summary: "Done." }] });
    const input = { id, revision: 5 };
    expect(updateLessonInput.safeParse({ ...input, references }).success).toBe(true);
    for (const url of ["javascript:alert(1)", "http://example.org", "https://user:pass@example.org", "not a link"]) {
      expect(updateLessonInput.safeParse({ ...input, references: [{ ...source, url }] }).success).toBe(false);
    }
    expect(updateLessonInput.safeParse({ ...input, references: Array(9).fill(source) }).success).toBe(false);
  });

  it("keeps learner and tutor permissions separate and bounds page sizes", () => {
    const revision = { id: "ls_fake000000", revision: 1 };
    expect(updateLessonInput.safeParse({ ...revision, content: "Edit", learner_notes: "Replace" }).success).toBe(false);
    expect(saveNotesInput.safeParse({ ...revision, learner_notes: "", summary: "Finish" }).success).toBe(false);
    expect(saveNotesInput.safeParse({ ...revision, learner_notes: "x".repeat(12001) }).success).toBe(false);
    expect(updateLessonInput.safeParse({ ...revision, summary: " " }).success).toBe(false);
  });
});
