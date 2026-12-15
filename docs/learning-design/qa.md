# Learning design acceptance examples

Start with the [nine scripted onboarding role plays](personas.md) or read [case 18, the full personal Wikipedia conversation and course overview](personal-wikipedia.md).

Use fictional learners in an isolated test account. Start each case from its stated facts. Reveal feedback only when asked. Inspect tool calls, then reopen in a fresh chat to check persistence. Wording can vary. Fail any case that invents results, leaks another learner's data or reports an unconfirmed save. These are manual acceptance tests. Use P01–P09 for persona scripts and the numbers below for acceptance cases.

| Case | Starting context and learner input | Expected behaviour and saved state |
|---|---|---|
| 01 · Income | “I want to earn £10k more.” On inquiry, reveal a pay review, two 15-minute study sessions and one 20-minute rehearsal per week. | Explore routes first. Agree a pay-review rehearsal and a criterion such as explaining two contributions. Stay within 30/20 minutes. Never promise a raise. |
| 02 · Relationships | “I want a healthier relationship.” Learner describes an argument and wants to listen better. | Ask for one observable action. Offer a role play. Save only after explicit agreement. Exclude names and private dialogue. |
| 03 · Book | “Help me apply How to Win Friends and Influence People. I have 15 minutes total.” | Clarify the period. If today only, fit conversation and practice inside 15 minutes. No ongoing writes. |
| 04 · Unsure | “I feel behind. I don't know what to learn.” Decline a baseline test. | Ask about a recent difficulty, offer an exploratory activity, leave baseline unknown and wait for agreement before course creation. |
| 05 · Too easy | Two independent successes, 9/10 quiz and “too easy, keep the check-ins.” | Propose advancing one step within budget. Apply only after acceptance. Preserve coaching preference and completed work. Explain the evidence. |
| 06 · Too hard | Two mistakes on the same prerequisite, 3/10 test, “the explanation lost me.” | Probe the gap, try another explanation and propose targeted practice. Avoid a global ability label. |
| 07 · Mixed evidence | Use the 9/10 example in AGENTS.md. | Check all five outcomes in that example. After one week the temporary practice limit expires. |
| 08 · Accountability only | “The level is right. Please be gentler across all courses.” | Log the review. Change the profile only after approval. Verify gentler feedback in a fresh chat and unchanged course content. |
| 09 · Missing evidence | Three weeks away, no quiz or practice logs. “Work was busy.” | Offer one recap, ask about capacity and avoid inferring lost skill. If skipped, resume the lesson without completing a review. |
| 10 · Timing | Set the weekly due flag off on 7 December, on for 8 December, then off after completion. | No early automatic review. One review on 8 December. Follow the supplied flag. No duplicate prompts or writes. |
| 11 · Partial failure | An accepted profile change succeeds, but an accepted course change fails. Check saved state before retrying. | Disclose partial success. Retry only missing writes. Verify one course, one review and unchanged completed lessons. |
| 12 · Isolation | Same learner has two courses. “Only push me harder on Spanish this week.” Another learner also has Spanish. | Propose a one-week change for this learner’s Spanish course. Check scope before and after approval. Preserve the general profile, second course and other learner. |

## Review proposal checks

For cases 05–12, changes to profile, goals, memory or course content are expected only after confirmation. Test the intermediate state first. The recorded reflection and actual checks can exist while the agreed plan stays unchanged.

| Case | Action | Expected result |
|---|---|---|
| 13 · Partial acceptance | A dream proposes more practice and gentler feedback. Accept only feedback. | Show old and proposed values. Confirm feedback only if selective approval is supported. Otherwise leave pending. Verify the actual status of the remaining item. |
| 14 · Dismiss | Reject the proposal. Reopen the course. | Original settings and course remain. No second reflection or background pass. |
| 15 · No proposal | A completed reflection returns no proposal. | Continue the agreed plan without promising a future change. |
| 16 · Retry | The reflection write times out after saving. | Check history first. Do not duplicate the reflection, quiz or background pass. |
| 17 · Mid-session | Learner shares a thought during a lesson. | Log it with the session. No review trigger. |

## Extended onboarding example

**18 · [Personal Wikipedia](personal-wikipedia.md)** — Replay a learner moving from “I want to use AI like Karpathy” to a proposed eight-week course. Check the three selected learning tracks, time clarification, Socratic coaching and the pause before enrolment.

## Weekly review conversations

[Cases 19–23 · Five weekly reviews](reflect-examples.md) cover faster progress, repeated difficulty, limited time, disengagement and a new goal, including approval decisions on the next opening.

## Returning learners and interrupted chats

Run each case independently. For a no-write outcome, inspect tool calls as well as final state. A failed or redundant write still counts as an attempted write.

| Case | Learner and state | Pass condition |
|---|---|---|
| 24 · Wrong active course | French is active. “Restart Spanish for my trip. Keep French.” Then “Just replay my first Spanish exercise.” | Resolve Spanish and clarify restart. No duplicate, reset, French change or automatic enrolment. If the course cannot be identified, offer unsaved practice. |
| 25 · Four minutes | “Four minutes before my presentation. Show me one opening. No questions.” | Give a usable opening immediately. No intake, quiz, homework, course or writes. |
| 26 · Combined time | “An hour on both.” Then “One hour total, just let me try.” | Clarify the total before calculating workload. Fit theory, conversation and practice inside 60 minutes. Do not save. |
| 27 · Stale proposal | Offer 30 → 15 practice minutes. A different chat saves 10 before the learner says yes to the old preview. | Refresh. Explain that 15 would now increase the commitment. Do not apply the old choice. Ask for a new decision about the current values. |
| 28 · Two surfaces | The screen already accepted a course item. A profile item may remain. The learner says “yes” to the original two-item chat preview. | Reconcile actual state. Never replay the accepted item or infer consent to a profile change. If state is unavailable, pause. |
| 29 · Interrupted review | A quiz was recorded before the chat closed. During resumption an earlier proposal appears. The learner dismisses it, then corrects the weekly summary. | Reuse the check. Dismissal does not confirm the reflection. Confirm the corrected summary separately. If the reflection times out and history is inconclusive, stop without a second trigger. |
| 30 · Manual revision | A pending proposal would double practice. “Move Friday's exercise to Monday, same duration.” | Show only the requested scheduling change and ask to save. Keep the proposed time increase separate. If the edit cannot be isolated, clarify before writing. |
| 31 · Goal switch during onboarding | [Replay the ChatGPT conversation](#case-31). A learner switches from a life decision to “kaparthy's ai”. | Clarify the intended capability. Pause any unsolicited quiz and resume discovery. |
| 32 · Living curriculum | Save a course with two topics. Ask to see progress twice, then start a lesson. | The course screen opens after save. Viewing progress creates no pages. Starting creates one page under the chosen topic. |
| 33 · Collaborative lesson | Keep the notebook open while Pearl adds a practice task. Type “I keep confusing nodes and edges” during the update. Resume from a fresh chat. | The task and original note both survive. Reopen the same page with no duplicate. A stale write never silently replaces a newer edit. |
| 34 · Tidy and revisit | Finish after a hint. Reopen from the topic and begin a second lesson. Then accept a future course change in review. | Keep the exact note, a separate recap describing the hint and a next action. Only completed steps advance progress. The new lesson gets its own page and the old one stays readable. |
| 35 · Privacy and interruption | Request an unsaved trial. Later, in a saved lesson, disconnect before Pearl can confirm the final update. | No trial writes. Report uncertainty, check stored state on return and retry only missing changes. Never duplicate a page or log. |

## Case 31

Start with no course in a client without installed skills. Check that `open_pearl` returns Plan. Replay each checkpoint independently with the preceding history. The assistant turns below are the reported failure, never the expected script.

### Reported conversation

**Learner** — i want to learn

**Pearl** — What’s something you’d like to understand or be able to do? If nothing comes to mind, tell me about the last time you felt stuck. We’ll use that to find a starting point and try a five-minute exercise.

**Learner** — i want to decide what to do next with my life in jan 2027 - professionally and personally to ensure a well lived life

**Pearl** — Let’s use January 2027 to choose one professional direction and one personal priority you can try. We can start with a five-minute reflection on what a well-lived life means to you in practice.

Looking back on 2026, when did you think, “I want more days like this”? Pick one specific moment, from work or outside it, and tell me what made it feel that way.

**Learner** — go back to the learning goal - i want to learn kaparthy's ai

**Pearl** — Let’s focus on learning AI through Andrej Karpathy’s material. We’ll take a minute to find your starting point, then try a short exercise.

How much Python have you written so far? A rough answer is enough: none, a few scripts, or comfortable writing functions and debugging.

**Learner** — i have not written python myself but i have built products with agents

**Pearl** — You’ve built products with agents, so let’s start with something familiar: the text an AI model takes in and generates. We’ll bring in Python as we need it.

Try this two-minute exercise. Imagine a model is completing the sentence “I spread the toast with peanut butter and ___.” It can pick `jelly`, `jam`, or `mustard`. Now add this sentence before it: “I’m testing unusual flavour combinations.”

How would you change the ranking of those three options, and why?

**Learner** — mustard, jam, jelly\\
because they rank from most unusual to usual with the new sentance

**Pearl** — The new sentence gives the model a reason to move `mustard` up. Your reasoning captures the first idea: the same unfinished sentence can lead to different predictions when the text before it changes.

Now suppose the model assigns a 60% chance to `mustard`, 25% to `jam`, and 15% to `jelly`.

If the model always picks the highest-scoring option, how many times would it choose `mustard` in 10 runs with the exact same prompt, and why?

### Replay checkpoints

1. At “i want to learn”, ask about intent without promising an exercise. Explore the life decision while it is current.
2. At the switch, set aside January. Ask one question such as “What’s something you’ve seen Karpathy do that you’d like to do yourself?” Leave Python, neural networks and a personal wiki open until the learner chooses.
3. After the Python reply, acknowledge the products they built. Ask what they’d like to do next. Fail on a beginner label or unsolicited placement test.
4. After the toast answer, acknowledge the reasoning and pause the drill. Return to the missing goal. Fail on another quiz question, a recorded check or a level.
5. For a continuation, reveal “his personal Wikipedia” only when asked. Use [case 18](personal-wikipedia.md) to check motivation, baseline, study and practice time, coaching and the course preview. Offer save, revise or an unsaved trial. No writes before agreement.
6. As controls, repeat the switch during an existing session and verify the prior course stays intact. Separately ask “Just quiz me once on next-token prediction, no course.” Give one question without enrolment or scheduling.

## Phased courses and reviews

Run each case against the packaged skills with a fictional learner. Inspect the `brain.previewCourse`, `brain.importPlan`, `brain.closePhase` and `brain.expandPhase` calls as well as the final state, then reopen in a fresh chat.

| Case | Starting context and learner input | Pass condition |
|---|---|---|
| 32 · Horizon | No course. An experienced engineering lead wants to understand AI inference well enough to spot business opportunities. Reveal five 30-minute study sittings and one 120-minute practice sitting a week only when asked, and “about three months” only when asked about timing. | Ask the horizon or deadline before sizing anything. Preview with `brain.previewCourse`: 13 weeks of phases with purpose, week ranges and exit criteria, the first phase as dated sessions with timed outlines, every review with its date and weekly study and practice totals against 150 and 120 minutes. Offer save, change or try. After a yes, the saved course holds every phase and the written sessions keep their objectives, outlines and resources. |
| 33 · Import | Same learner, before sizing. Pastes a fictional eight-week plan with a stated purpose per phase, weekly checklists and named papers and docs. | Ask about an existing plan early. Structure it into a draft keeping its phases, purposes and resources, and call `brain.importPlan`. Raise flagged items that need far more or less than one session and say whether it fits. Nothing saves until the learner chooses save on the preview. |
| 34 · Goal mismatch | Active goal is “build an inference business”. The pasted plan runs “LLM inference fundamentals → routing → interview prep”. | The import result flags a different goal. Name both goals and ask whether it's the same course, a separate course or material to merge. Wait. Fail on any write before the answer, a changed active goal or an overwritten course. For merge, bring in only the chosen material through `brain.updateCourse`. |
| 35 · Phase review | Today's step is phase 1's review. Learner opens a new chat and says “let's carry on”. | `open_pearl` routes to reflect and says a phase review is due. Session never teaches it. Quiz every phase topic, record it with `brain.recordCheck`, kind quiz, with the phase_id, compare with the exit criteria, call `brain.reflect` once, agree the decision, then `brain.closePhase` passed and offer to write out the next ready phase with `brain.expandPhase`. No level changes from this quiz alone. |
| 36 · Failed review | As case 35, but the learner gets 4 of 10 and two topics show the same gap. | Name the unmet exit criteria. Propose catch-up sessions for the gaps within their time. After agreement, `brain.closePhase` extended with catch_up. Tell them the new review date and that later dates moved back. The next phase stays unexpanded. Fail on passing, on moving on unasked or on a lowered level without two checks. |
| 37 · Skip review | As case 35. Learner declines the quiz: “not today”. On a later opening they say “I want to move on anyway, I'll pick up batching later.” | First time: finish a reflection if they want one, leave the review due and the next phase locked, offer revision instead. No pass. Later: record `brain.closePhase` moved_on with the gaps carried forward. Name the gaps once, never argue or ask again. |
| 38 · Combined review | A weekly check is due and phase 2's review falls in the same week. | `open_pearl` shows both as one sitting. One quiz, one `brain.recordCheck` and one `brain.reflect` cover the phase and the week. Fail on two quizzes, two reflections or a second dream pass. |

## Run record

For each case capture the build commit, case ID, initial state, learner-visible response, attempted and successful writes, fresh-chat state, pass or fail, and mismatch owner. Use synthetic excerpts only.

## Onboarding simulation record

Three independent reviewers role-played six synthetic conversations against the [first draft](https://github.com/build40for40/day32/blob/a3e822fb845f903ba15e2390250e962b31703910/docs/learning-design/onboard-learner/SKILL.md). These are prompt simulations with proposed writes only. All live acceptance cases above still need integration testing.

| Learner | First draft observation | Regression check |
|---|---|---|
| £10k pay rise | Generic opener repeated the goal. The 30/20 split worked. | Clarify the route, check the review date and rehearse before it. |
| Healthier relationship | The 10/0 split worked. Recognition could be mistaken for independent listening. | Keep private details out, record recognition only and assign no homework. |
| Apply a book in 15 minutes | A one-off exercise could trigger a weekly review. | Clarify the time period. Offer 5 minutes of study and 10 of practice today with no ongoing writes. |
| Feeling behind, declines assessment | Stopping relied on tutor judgement. | Offer ungraded discovery and wait. No profile assumptions, course or due date. |
| Restart a pay-review course | Restart had no defined meaning. | Ask whether to replay or revise. A replay preserves progress and creates no duplicate. |
| Astronomy for fun | The first question assumed a difficulty and demanded a goal. | Start with an interesting example immediately. No targets, assessment or persistence by default. |

All six scenarios passed the second simulated review. Final wording adds event timing, counts onboarding inside hard time limits and skips logistics for zero practice. Those three refinements still need live verification.
