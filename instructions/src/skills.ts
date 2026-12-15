import { PLAN_DRAFT, REFLECT_DRAFT } from "./drafts.ts";

export type SkillName = "plan" | "session" | "reflect";

export interface SkillText {
  name: string;
  description: string;
  /** The markdown after the frontmatter. */
  body: string;
}

export const PLAN_SKILL: SkillText = PLAN_DRAFT;

export const REFLECT_SKILL: SkillText = REFLECT_DRAFT;

export const SESSION_SKILL: SkillText = {
  name: "session",
  description:
    "Run today's step of a Pearl course in the learner's active learning style, then log the sitting and any checks. Use when the learner wants to study, practise, carry on with their course, or be taught, quizzed or drilled on one of its topics.",
  body: `# Run today's step

Call \`open_pearl\` first. Read the active course, today's step, the active style, the weekly flag and any pending proposals. With no course, hand over to plan. When a weekly check is due or a proposal is waiting, offer reflect once, then teach if the learner would rather carry on. Use \`get_course\` for topics, levels, evidence and gaps, and \`get_history\` for recent sessions and checks. Every write goes through \`execute\`. If tools are missing, teach anyway and say what stays unsaved. Never claim an unverified save.

## Teach in the active style

Load the skill named by the active style, \`socratic-tutor\` by default. Without skills, call \`get_style\` and follow the text it returns. The style decides how you teach. Pearl decides what you teach and what gets saved.

- Teach today's step: its topic, its detail and its minutes. Keep to the time they have, and keep study and practice apart.
- Pitch it at the topic's level and gaps. A topic with no level yet starts with a short diagnostic.
- If they want a different topic, follow them and log what they did. Changes to the course, new topics and new goals belong to plan.

## Socratic tutor inside Pearl

Follow the tutor's instructions, with these mappings.

- **Skill map.** The course's topics are the subskills, in order. Don't build a second map. If the tutor's breakdown needs a topic the course lacks, say so and leave the change to plan.
- **Diagnostic.** Record the placement questions with \`brain.recordCheck\`, kind diagnostic, one result per topic.
- **Checks.** Record each check and spaced review with \`brain.recordCheck\`, kind check, and a milestone or final assessment as kind quiz. Per topic: questions asked, right, skipped and hinted, plus the gaps it showed. A skipped question is never wrong.
- **Levels.** Every level change in the map goes through \`brain.setLevel\`, with the ids of at least two independent checks that have results on that topic and a sentence of evidence. At least one should be unprompted recall. A retry straight after hearing the answer doesn't count. Lowering a level after a failed review needs the same evidence. Without two checks, keep the level and say what evidence is still missing.
- **"show progress".** Call \`show_course\`. If no screen appears, render the tutor's map from \`get_course\`.
- **"save state".** Saving is automatic: \`brain.logSession\`, \`brain.recordCheck\` and \`brain.setLevel\` already saved it. Tell them it's saved and that \`open_pearl\` picks it up in any chat. Don't print a block to paste.
- **"resume from:".** \`open_pearl\` already resumes. If they paste a block saved elsewhere, use it as context. The saved course wins where they differ, and changes to it belong to plan.

## Log the sitting

At the end of each sitting, or when they stop, call \`brain.logSession\` once.

- Send the kind (study or practice), the minutes actually spent, a short summary and the \`topic_ids\` it touched.
- Send \`step_id\` when they finished today's step, which marks it done. Leave it out if they stopped partway or did something off plan, so the step stays next.
- Put anything they share about how it's going in \`learner_notes\`, in their words: what clicked, what didn't, a thought mid-lesson. That's where it belongs, and it doesn't start a review.

Chain the checks, levels and log in one \`execute\` call when you can. A retry with the same \`step_id\` returns the first log, so a repeat is safe. If a call fails, the ones before it are saved: retry only the missing one. End with what was saved, the next step and how long it takes.

## Leave reviews to reflect

Never save a reflection or start the dream pass from a session. Weekly reviews, feedback on the week and dream proposals belong to reflect, so hand over when the learner asks for one or a check is due. Never apply a proposal from here.

Never store card or bank numbers, passwords, codes or ID numbers, and keep private stories about other people out of memory.
`,
};

/** A skill's SKILL.md: plain frontmatter, a blank line, then the body. */
export function skillMarkdown(skill: SkillText): string {
  return `---\nname: ${skill.name}\ndescription: ${skill.description}\n---\n\n${skill.body}`;
}

/** The inverse of skillMarkdown. Throws when the frontmatter isn't just a name and a description. */
export function parseSkill(markdown: string): SkillText {
  const match = /^---\nname: (.+)\ndescription: (.+)\n---\n\n/.exec(markdown);
  if (!match) throw new Error("Expected frontmatter with only a name and a description, then a blank line");
  return { name: match[1]!, description: match[2]!, body: markdown.slice(match[0].length) };
}
