import { SOCRATIC_TUTOR } from "./socratic-tutor/skill.ts";

export interface LearningStyle {
  id: string;
  title: string;
  description: string;
  /** The style's whole SKILL.md, word for word. */
  skill: string;
  /** One line with the licence and source. */
  notice: string;
}

export const DEFAULT_STYLE_ID = "socratic-tutor";

export const STYLES: readonly LearningStyle[] = [SOCRATIC_TUTOR];

export function findStyle(id: string): LearningStyle | undefined {
  return STYLES.find((style) => style.id === id);
}
