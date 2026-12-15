import { brainError, MIN_LEVEL_CHECKS, type BrainError, type SetLevelInput, type Topic, type TopicInput, type TopicPatch } from "../contract";
import { newId } from "../ids";
import { londonDate } from "../time";
import { getCheck } from "./checks";
import { fromJson, toJson, type Row } from "./json";

const COLUMNS = "id, course_id, position, name, prerequisites, level, evidence, gaps, updated_at";

const toTopic = (row: Row): Topic => ({
  id: String(row.id),
  course_id: String(row.course_id),
  position: Number(row.position),
  name: String(row.name),
  prerequisites: fromJson(row.prerequisites),
  level: row.level === null ? null : Number(row.level),
  evidence: fromJson(row.evidence),
  gaps: fromJson(row.gaps),
  updated_at: String(row.updated_at),
});

export function getTopic(sql: SqlStorage, id: string): Topic | null {
  const row = sql.exec<Row>(`SELECT ${COLUMNS} FROM topics WHERE id = ?`, id).toArray()[0];
  return row ? toTopic(row) : null;
}

/** A course's topics in order. */
export function courseTopics(sql: SqlStorage, courseId: string): Topic[] {
  return sql.exec<Row>(`SELECT ${COLUMNS} FROM topics WHERE course_id = ? ORDER BY position, rowid`, courseId).toArray().map(toTopic);
}

/** Adds a not yet assessed topic at the end of the course. */
export function insertTopic(sql: SqlStorage, courseId: string, input: TopicInput, now: Date): Topic {
  const position = sql.exec<{ next: number }>("SELECT COALESCE(MAX(position) + 1, 0) AS next FROM topics WHERE course_id = ?", courseId).one().next;
  const topic: Topic = {
    id: newId("tp"),
    course_id: courseId,
    position,
    name: input.name,
    prerequisites: input.prerequisites ?? [],
    level: null,
    evidence: input.evidence ?? [],
    gaps: input.gaps ?? [],
    updated_at: now.toISOString(),
  };
  sql.exec(`INSERT INTO topics (${COLUMNS}) VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?)`, topic.id, courseId, position, topic.name, toJson(topic.prerequisites), toJson(topic.evidence), toJson(topic.gaps), topic.updated_at);
  return topic;
}

/** Replaces the given fields, never the level. */
export function patchTopic(sql: SqlStorage, topic: Topic, patch: TopicPatch, now: Date): void {
  sql.exec(
    "UPDATE topics SET name = ?, prerequisites = ?, evidence = ?, gaps = ?, updated_at = ? WHERE id = ?",
    patch.name ?? topic.name,
    toJson(patch.prerequisites ?? topic.prerequisites),
    toJson(patch.evidence ?? topic.evidence),
    toJson(patch.gaps ?? topic.gaps),
    now.toISOString(),
    topic.id,
  );
}

/** Needs MIN_LEVEL_CHECKS different checks on the topic's course, each with at least one question on this topic. */
export function setLevel(sql: SqlStorage, input: SetLevelInput, now: Date): Topic | BrainError {
  const topic = getTopic(sql, input.topic_id);
  if (!topic) return brainError("topic_not_found", `No topic with id ${input.topic_id}.`);
  const ids = [...new Set(input.check_ids)];
  if (ids.length < MIN_LEVEL_CHECKS) return brainError("not_enough_evidence", `A level needs at least ${MIN_LEVEL_CHECKS} different checks. Run another check on ${topic.name} first.`);
  for (const id of ids) {
    const check = getCheck(sql, id);
    if (!check) return brainError("check_not_found", `No check with id ${id}.`);
    if (check.course_id !== topic.course_id || !check.results.some((r) => r.topic_id === topic.id && r.asked >= 1)) {
      return brainError("not_enough_evidence", `Check ${id} asked nothing about ${topic.name}. Use checks that tested this topic.`);
    }
  }
  const evidence = [...topic.evidence, `${londonDate(now)}: level ${input.level}. ${input.evidence} (${ids.join(", ")})`];
  sql.exec("UPDATE topics SET level = ?, evidence = ?, updated_at = ? WHERE id = ?", input.level, toJson(evidence), now.toISOString(), topic.id);
  return getTopic(sql, topic.id)!;
}
