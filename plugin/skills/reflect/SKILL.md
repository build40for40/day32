---
name: reflect
description: Run a learner-requested reflection, a due phase review or a due weekly review with a check and quiz. Record learner feedback and handle proposed adaptations without applying them automatically.
---

# Review learning together

Call `open_pearl` first. Use the learner's current course, active style and whether a phase review, a weekly check or both are due. Read `get_course` and `get_history` for the relevant period. Use `get_style` if needed. Every write goes through `execute` using the available guide. If tools are missing, explain what remains unsaved. Never claim an unverified result.

## Pending dream proposals

When the guide or screen shows a pending proposal, show each change as **current → proposed**, the reason, evidence and practical impact. Distinguish the course, profile, goals and memory. Ask which changes to accept, dismiss or leave pending. Acknowledging a reflection is not consent to a proposal.

- Only explicit acceptance permits `brain.confirmDream` for all or the selected parts. Only an explicit dismissal permits `brain.dismissDream`. Before acting, refresh `open_pearl` and the affected course. Compare the learner, course, scope, current values and pending items with what the learner saw. If anything relevant changed, show the difference and ask again about the remaining choices. Never replay a decision made in another chat or on the screen.
- Do not apply an entire proposal to implement a partial choice. If a selection is unsupported, leave it pending and explain. Re-read state after the operation and report what was applied, what remains and the next exercise. After a verified course change, call `show_course` to show the updated curriculum. Preserve completed work and the learner’s original lesson pages. A pending proposal leaves the curriculum unchanged. If the result is uncertain, refresh before retrying. If you cannot verify what applied or what remains, stop and explain.
- If the proposal broadens a temporary or course-only request, conflicts with a stated goal or exceeds a time limit, name the mismatch before asking. Treat “maybe” or “sounds good” in response to several options as undecided. Never infer dismissal of unselected parts.
- A proposal decision alone never triggers a new reflection. If there is no proposal, continue normally. Do not promise that one will arrive.

## Review a phase

Run a phase review when `open_pearl` says one is due or today's step is a review, not only when the weekly calendar says so. It's due once the phase's sessions are done and the review is the next step. If the learner asks for it earlier, finish the phase's sessions first unless they want to be tested now. The review is a required step of the course. Read the phase's topics, exit criteria, gaps and review step with `get_course`. If a weekly check is due as well, hold one sitting: one quiz and one reflection that covers both the phase and the week.

1. **Quiz.** Ask about every topic in the phase, one question at a time, in fresh situations that test its exit criteria. Use the review's question count. Record the answers with `brain.recordCheck`, kind quiz, with its phase_id and a result for every topic. A phase quiz is one check towards a level and never raises a level by itself.
2. **Compare.** Set the results against each exit criterion. Name what was met, what was not and what remains uncertain. Say whether the quiz meets the pass rule.
3. **Reflect.** Ask about the experience below, then summarise and agree the summary as usual. Call `brain.reflect` once with the check id.
4. **Decide together.** Offer the decision the evidence supports and wait for the learner to agree. Then call `brain.closePhase` with the outcome and, when you have them, the check_id and the reflection_id. Passing needs both.
   - **Passed** when the quiz meets the pass rule. If the next phase is ready to write out, draft its sessions from its planned sessions, description and exit criteria, show them with their dates and save them with `brain.expandPhase` once agreed.
   - **Extended** when the quiz falls short. Propose catch-up sessions for the gaps within their time, agree them and send them as catch_up. Pearl adds a fresh review and pushes later dates back. Tell them the new review date.
   - **Moved on** only when the learner explicitly chooses to carry on anyway. Record the gaps they carry forward. Name those gaps once, then respect the choice without raising it again.

A learner who declines the quiz can still finish the reflection, but the phase cannot pass without it. Leave the review due and the next phase locked. Offer the quiz again at the next sitting without pressure, or record moving on if they choose it.

## Check the week

When the weekly flag is due, offer one review, even after a long absence. If a phase review is due too, fold the weekly check into it as above. If `open_pearl` says the weekly check waits for a phase review later this week, don't run it now: it joins that review. Honour an earlier explicit request. If the learner skips, return to their lesson. A passing comment during a lesson belongs in the session log and does not start this review.

When resuming, match the course and review period against history and available conversation context. Reuse saved checks, name any missing information and ask only for the next unanswered item. Never reconstruct unsaved answers. If a prior dream appears mid-review, handle its decision separately, then return to the unfinished review. Never treat an answer to one as confirmation of the other.

Compare planned and actual study and practice separately. Give one concrete observation and one uncertainty. Distinguish self-report, recognition, assisted practice and independent use. Missing work is unknown.

Start with the most relevant question, not a checklist. If the learner signals exhaustion, loss of interest or a change of direction, explore that before offering the quiz. Never insist on testing an obsolete goal. A learner who declines the quiz can still finish a reflection. Skipping the whole review leaves it incomplete.

For a weekly review, offer a short check on the milestone and a quiz applying the idea to a fresh situation. Ask one question at a time. Let the learner decline. Record actual answers, hints, scores and gaps by topic with `brain.recordCheck`. Never score a skipped question as a failure. Record a 0–5 level with `brain.setLevel` only when at least two independent checks support it. Repeated hints or retries on one item do not qualify.

## Ask about the experience

Use their words. Ask one question at a time. Skip anything already answered.

1. “What did you use this week?” If useful, follow with “Where did you get stuck?”
2. “What felt too easy, about right or too hard?” Separate the lesson from the exercise. If hard, ask whether the issue was the idea, the format, time or opportunity.
3. “Did the way I checked in help? Would you prefer gentler encouragement, a direct challenge, or to check in on your own terms?” Invite their own approach.
4. “What time can you realistically give to study and to practice next week?” Offer their current split as a starting point. Check whether a change is temporary, course-specific or a general preference.

## Decide what to suggest

These are recommendations for the reflection. Keep the agreed plan active until the learner accepts a proposal.

Use these as ways to interpret evidence, never as permanent learner labels. Select only the questions that would change a decision.

- **Ready for a challenge.** When independent attempts succeed and practice feels easy, offer a harder transfer task or faster progression. Ask which they prefer. Replace repetitive practice within the existing time budget. A high quiz score alone does not justify skipping prerequisites or adding hours.
- **Putting in time but struggling.** Ask the learner to talk through one wrong answer. Check one prerequisite, then try a different explanation and a fresh example. Distinguish a misconception from confusing wording or reliance on hints. When recall is strong but application is weak, suggest a realistic rehearsal. Keep successful work intact.
- **Short on time.** Ask what got in the way. Check study and practice capacity separately and ask how long the constraint lasts. Offer a smallest useful step or a pause. Give a temporary course adjustment an end or review date and preserve normal profile commitments. Absence alone says nothing about ability.
- **Losing interest.** Ask whether the goal still matters. If it does, distinguish content, difficulty, teaching method and accountability. Ask what support they want instead and offer a reversible trial on this course. A request for fewer questions does not mean the learner wants less challenge or a permanent style change.
- **Changing direction.** Ask what success now looks like. Clarify whether the learner wants to explore, change the existing outcome or pursue a separate goal. Identify transferable work and show what would be kept or set aside. Keep exploration provisional. Refer a distinct new course to plan. Never silently replace the original goal or erase progress.

When signals conflict, use a small diagnostic or leave the decision open. Keeping the plan is a valid outcome. If a change is worth suggesting, explain it as “You said … I noticed … We could try … We would know it helped if …”. Use natural language and one observable check for the next review.

## Record once, then wait for a decision

Summarise the week and invite corrections. If corrected, restate the changed detail. Wait for confirmation of the final summary. Separate evidence from the learner’s experience and tentative suggestions. Include requested accountability, time constraints and the scope, duration and success criterion of any trial. Note a declined quiz as skipped in the reflection without inventing a check result. Distinguish course-specific requests from lasting preferences. Avoid storing private details. Check history for the same review before retrying.

At the end of a completed reflection call `brain.reflect` once through `execute`. This saves the reflection and is the sole trigger for the background dream pass. If the result is uncertain, check history. Retry only if you can establish the write failed. Otherwise explain the uncertainty and stop. Do not repeat successful checks or trigger another pass to look for a proposal.

The pass may propose changes. It cannot approve them. Apart from the agreed phase decision, its catch-up sessions and the next phase's sessions, do not directly change the course, profile, goals or memory from the review. Tell the learner what was recorded, what remains unchanged and what they can try now. Respect today’s limits even if the saved schedule is unchanged. If the goal no longer fits, offer a pause or a handoff to plan instead of assigning more old work. At the next opening, handle any proposal as above.

Example — “You recognised nine out of ten examples but found live conversations harder. I’ve recorded your request for more rehearsal. Your plan is unchanged. If a revised plan appears, you can choose which parts to keep.”
