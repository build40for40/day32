import { DurableObject } from "cloudflare:workers";
import {
  brainError,
  isBrainError,
  type BrainError,
  type BrainSummary,
  type Check,
  type ClosePhaseInput,
  type ClosePhaseResult,
  type ConfirmDreamInput,
  type Course,
  type CreateCourseInput,
  type DismissDreamInput,
  type DreamDecision,
  type ExpandPhaseInput,
  type GetHistoryInput,
  type Goal,
  type History,
  type ImportPlanInput,
  type ImportResult,
  type Lesson,
  type SaveNotesInput,
  type StartLessonInput,
  type UpdateLessonInput,
  type LogSessionInput,
  type Page,
  type PreviewCourseInput,
  type PreviewResult,
  type Profile,
  type RecallHit,
  type RecordCheckInput,
  type ReflectInput,
  type ReflectResult,
  type RememberResult,
  type Rpc,
  type ScreenState,
  type Session,
  type SetGoalInput,
  type SetLevelInput,
  type SetProfileInput,
  type Topic,
  type UpdateCourseInput,
  type WritePageInput,
  type WritePageResult,
} from "./contract";
import { runDreams, scheduleDream } from "./dream";
import { recordCheck } from "./learning/checks";
import { activeCourse, createCourse, getCourse, previewCourse, updateCourse } from "./learning/courses";
import { confirmDream, dismissDream, DreamRollback } from "./learning/dreams";
import { setGoal } from "./learning/goals";
import { history } from "./learning/history";
import { importPlan } from "./learning/import";
import { migrateCoursesToPhases } from "./learning/migrate-phases";
import { closePhase, expandPhase } from "./learning/phases";
import { getProfile, setProfile } from "./learning/profile";
import { saveReflection } from "./learning/reflections";
import { getLesson, startLesson, updateLesson, saveNotes } from "./learning/lessons";
import { logSession } from "./learning/sessions";
import { setLevel } from "./learning/topics";
import * as pages from "./memory/pages";
import { rebuildRecallIndex, recall } from "./memory/recall";
import { neverStoreError } from "./memory/never-store";
import { remember } from "./memory/remember";
import { buildScreenState, buildSummary } from "./memory/summary";
import { migrate, PHASES_VERSION, RECALL_INDEX_VERSION } from "./schema";

const ACTOR = "mcp";

/** One person's memory, in this object's own SQLite. */
export class LearnerBrain extends DurableObject<Env> {
  private ready = false;

  get sql(): SqlStorage {
    return this.ctx.storage.sql;
  }

  /** Migrates the database the first time this instance is used, backfills a new recall index and moves older courses into phases. Safe to call from every method. */
  init(): void {
    if (this.ready) return;
    this.ctx.storage.transactionSync(() => prepare(this.sql, new Date().toISOString()));
    this.ready = true;
  }

  async wipe(): Promise<void> {
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    this.ready = false;
  }

  async alarm(): Promise<void> {
    this.init();
    await runDreams({ sql: this.sql, storage: this.ctx.storage, env: this.env });
  }

  private read<T>(fn: (sql: SqlStorage, now: Date) => T): T {
    this.init();
    return fn(this.sql, new Date());
  }

  private write<T>(fn: (sql: SqlStorage, now: Date) => T): T {
    this.init();
    return this.ctx.storage.transactionSync(() => fn(this.sql, new Date()));
  }

  /** A write of learner text, refused whole when the text holds a secret Pearl never stores. */
  private writeText<T>(input: unknown, fn: (sql: SqlStorage, now: Date) => T): T | BrainError {
    return neverStoreError(input) ?? this.write(fn);
  }

  /** A write that a DreamRollback undoes whole, answering with its error. */
  private writeAll<T>(fn: (sql: SqlStorage, now: Date) => T): T | BrainError {
    try {
      return this.write(fn);
    } catch (e) {
      if (e instanceof DreamRollback) return e.brainError;
      throw e;
    }
  }

  summary(): BrainSummary {
    return this.read(buildSummary);
  }

  profile(): Profile | null {
    return this.read(getProfile);
  }

  getCourse(courseId?: string): Course | BrainError {
    return this.read((sql) => {
      if (courseId === undefined) return activeCourse(sql) ?? brainError("course_not_found", "No course yet. Plan one first.");
      return getCourse(sql, courseId) ?? brainError("course_not_found", `No course with id ${courseId}.`);
    });
  }

  history(input: GetHistoryInput): History | BrainError {
    return this.read((sql, now) => history(sql, input, now));
  }

  screen(courseId?: string, lessonId?: string): ScreenState | BrainError {
    return this.read((sql, now) => buildScreenState(sql, now, courseId, lessonId));
  }

  recall(query: string): RecallHit[] {
    return this.read((sql) => recall(sql, query));
  }

  readPage(path: string): Page | BrainError {
    return this.read((sql) => pages.readPage(sql, path));
  }

  setProfile(input: SetProfileInput): Profile | BrainError {
    return this.writeText(input, (sql, now) => setProfile(sql, input, now));
  }

  setGoal(input: SetGoalInput): Goal | BrainError {
    return this.writeText(input, (sql, now) => setGoal(sql, input, now));
  }

  createCourse(input: CreateCourseInput): Course | BrainError {
    return this.writeText(input, (sql, now) => createCourse(sql, input, now));
  }

  updateCourse(input: UpdateCourseInput): Course | BrainError {
    return this.writeText(input, (sql, now) => updateCourse(sql, input, now));
  }

  previewCourse(input: PreviewCourseInput): PreviewResult | BrainError {
    return this.read((sql, now) => previewCourse(sql, input, now));
  }

  importPlan(input: ImportPlanInput): ImportResult | BrainError {
    return this.read((sql, now) => importPlan(sql, input, now));
  }

  expandPhase(input: ExpandPhaseInput): Course | BrainError {
    return this.writeText(input, (sql, now) => expandPhase(sql, input, now));
  }

  closePhase(input: ClosePhaseInput): ClosePhaseResult | BrainError {
    return this.writeText(input, (sql, now) => closePhase(sql, input, now));
  }

  setLevel(input: SetLevelInput): Topic | BrainError {
    return this.writeText(input, (sql, now) => setLevel(sql, input, now));
  }

  getLesson(id: string): Lesson | BrainError {
    return this.read((sql) => getLesson(sql, id));
  }

  startLesson(input: StartLessonInput): Lesson | BrainError {
    return this.writeText(input, (sql, now) => startLesson(sql, input, now));
  }

  updateLesson(input: UpdateLessonInput): Lesson | BrainError {
    return this.writeText(input, (sql, now) => updateLesson(sql, input, now));
  }

  saveNotes(input: SaveNotesInput): Lesson | BrainError {
    return this.writeText(input, (sql, now) => saveNotes(sql, input, now));
  }

  logSession(input: LogSessionInput): Session | BrainError {
    return this.writeText(input, (sql, now) => logSession(sql, input, now));
  }

  recordCheck(input: RecordCheckInput): Check | BrainError {
    return this.writeText(input, (sql, now) => recordCheck(sql, input, now));
  }

  /** Saves the reflection, then schedules the dream pass over it. A repeat on the same day schedules nothing. */
  async reflect(input: ReflectInput): Promise<ReflectResult | BrainError> {
    const saved = this.writeText(input, (sql, now) => saveReflection(sql, input, now));
    if (isBrainError(saved)) return saved;
    if (!saved.created) return { ...saved, dream: "not_scheduled" };
    return { ...saved, dream: await scheduleDream(this.ctx.storage, saved.reflection.id, this.env) };
  }

  confirmDream(input: ConfirmDreamInput): DreamDecision | BrainError {
    return this.writeAll((sql, now) => confirmDream(sql, input, now));
  }

  dismissDream(input: DismissDreamInput): DreamDecision | BrainError {
    return this.write((sql, now) => dismissDream(sql, input, now));
  }

  remember(fact: string): RememberResult | BrainError {
    return this.writeText(fact, (sql, now) => remember(sql, fact, now));
  }

  writePage(input: WritePageInput): WritePageResult | BrainError {
    return this.writeText(input, (sql, now) => pages.writePage(sql, input, now.toISOString(), ACTOR));
  }
}

export function prepare(sql: SqlStorage, now: string, recallIndexVersion = RECALL_INDEX_VERSION, phasesVersion = PHASES_VERSION): void {
  const from = migrate(sql, now);
  if (from > 0 && from < recallIndexVersion) rebuildRecallIndex(sql);
  if (from > 0 && from < phasesVersion) migrateCoursesToPhases(sql, now);
}

export type Brain = Rpc<LearnerBrain>;

export function brainFor(env: Pick<Env, "LEARNER_BRAIN">, userId: string): Brain {
  return env.LEARNER_BRAIN.get(env.LEARNER_BRAIN.idFromName(userId)) as unknown as Brain;
}
