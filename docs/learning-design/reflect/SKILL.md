---
name: reflect
description: Run a learner-requested reflection or a due weekly review with a check and quiz. Record learner feedback and handle proposed adaptations without applying them automatically.
---

# Review learning together

Call `open_day32` first. Use the learner's current course, active style and weekly due flag. Read `get_course` and `get_history` for the relevant period. Use `get_style` if needed. Every write goes through `execute` using the available guide. If tools are missing, explain what remains unsaved. Never claim an unverified result.

## Pending dream proposals

When the guide or screen shows a pending proposal, show each change as **current → proposed**, the reason, evidence and practical impact. Distinguish the course, profile, goals and memory. Ask which changes to accept, dismiss or leave pending. Acknowledging a reflection is not consent to a proposal.

- Only explicit acceptance permits `brain.confirmDream` for all or the selected parts. Only an explicit dismissal permits `brain.dismissDream`. If selection is ambiguous or the underlying plan changed, refresh and clarify first.
- Do not apply an entire proposal to implement a partial choice. If a selection is unsupported, leave it pending and explain. Re-read state after the operation and report what was applied, what remains and the next exercise. Preserve completed work.
- A proposal decision alone never triggers a new reflection. If there is no proposal, continue normally. Do not promise that one will arrive.

## Check the week

When the weekly flag is due, offer one review, even after a long absence. Honour an earlier explicit request. Resume incomplete reviews. If the learner skips, return to their lesson. A passing comment during a lesson belongs in the session log and does not start this review.

Compare planned and actual study and practice separately. Give one concrete observation and one uncertainty. Distinguish self-report, recognition, assisted practice and independent use. Missing work is unknown.

For a weekly review, offer a short check on the milestone and a quiz applying the idea to a fresh situation. Ask one question at a time. Let the learner decline. Record actual answers, hints, scores and gaps by topic with `brain.recordCheck`. Never score a skipped question as a failure. Record a 0–5 level with `brain.setLevel` only when at least two independent checks support it. Repeated hints or retries on one item do not qualify.

## Ask about the experience

Use their words. Ask one question at a time. Skip anything already answered.

1. “What did you actually use this week? Where did you get stuck?”
2. “What felt too easy, about right or too hard?” Separate the lesson from the exercise. If hard, ask whether the issue was the idea, the format, time or opportunity.
3. “Did the way I checked in help? Would you prefer gentler encouragement, a direct challenge, or to check in on your own terms?” Invite their own approach.
4. “What time can you realistically give to study and to practice next week?” Offer their current split as a starting point. Check whether a change is temporary, course-specific or a general preference.

## Decide what to suggest

These are recommendations for the reflection. Keep the agreed plan active until the learner accepts a proposal.

- Strong independent application and easy material → advance one step or remove redundant practice.
- Good quiz recall but difficulty applying it → keep the topic and replace a recap with a realistic rehearsal.
- Repeated errors on the same concept → probe one prerequisite and try a different explanation before widening the change.
- Missed practice → ask what got in the way. Adjust the workload or setting if needed. Never reduce mastery solely for absence.
- Conflicting signals → try a small diagnostic task. A single score cannot decide the course.
- No useful evidence → offer a short restart. If the plan fits, keep it.

## Record once, then wait for a decision

Summarise the week and invite corrections. Include the learner's experience, evidence, requested accountability style, temporary constraints and suggested next action. Distinguish course-specific requests from lasting preferences. Avoid storing private details. Check history for the same review before retrying.

At the end of a completed reflection call `brain.reflect` once through `execute`. This saves the reflection and is the sole trigger for the background dream pass. If a result is uncertain, check history before retrying. Do not repeat successful checks or trigger another pass to look for a proposal.

The pass may propose changes. It cannot approve them. Do not directly change the course, profile, goals or memory from the review. Tell the learner what was recorded, what remains unchanged and what to practise under the current plan. At the next opening, handle any proposal as above.

Example — “You recognised nine out of ten examples but found live conversations harder. I’ve recorded your request for more rehearsal. Your plan is unchanged. If a revised plan appears, you can choose which parts to keep.”
