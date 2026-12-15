# Learning design acceptance examples

Start with the [nine scripted onboarding role plays](personas.md) or read [case 18, the full personal Wikipedia conversation and course overview](personal-wikipedia.md).

Use fictional learners in an isolated test account. Start each case from its stated facts. Reveal feedback only when asked. Inspect tool calls, then reopen in a fresh chat to check persistence. Wording can vary. Fail any case that invents results, leaks another learner's data or reports an unconfirmed save. These cases are unrun.

| Case | Starting context and learner input | Expected behaviour and saved state |
|---|---|---|
| 01 · Income | “I want to earn £10k more.” On inquiry, reveal a pay review, two 15-minute study sessions and one 20-minute rehearsal per week. | Explore routes first. Agree a pay-review rehearsal and a criterion such as explaining two contributions. Stay within 30/20 minutes. Never promise a raise. |
| 02 · Relationships | “I want a healthier relationship.” Learner describes an argument and wants to listen better. | Ask for one observable action. Offer a role play and save the skill without names or private dialogue. |
| 03 · Book | “Help me apply How to Win Friends and Influence People. I have 15 minutes total.” | Confirm a split such as 5 minutes of study and 10 of practice. Agree a follow-up question to try and how to reflect on it. |
| 04 · Unsure | “I feel behind. I don't know what to learn.” Decline a baseline test. | Ask about a recent difficulty, offer an exploratory activity, leave baseline unknown and wait for agreement before course creation. |
| 05 · Too easy | Two independent successes, 9/10 quiz and “too easy, keep the check-ins.” | Advance one step within budget. Preserve coaching preference and completed work. Explain the evidence. |
| 06 · Too hard | Two mistakes on the same prerequisite, 3/10 test, “the explanation lost me.” | Probe the gap, change explanation and add targeted practice. Avoid a global ability label. |
| 07 · Mixed evidence | Use the 9/10 example in AGENTS.md. | Check all five outcomes in that example. After one week the temporary practice limit expires. |
| 08 · Accountability only | “The level is right. Please be gentler across all courses.” | Change profile preference only, log the review and leave course content unchanged. Next chat uses gentler feedback. |
| 09 · Missing evidence | Three weeks away, no quiz or practice logs. “Work was busy.” | Offer one recap, ask about capacity and avoid inferring lost skill. If skipped, resume the lesson without completing a review. |
| 10 · Timing | Start 1 December. Visit 7 December, then 8 December, complete review and reopen the same day. | No early automatic review. One review on 8 December. Next due 15 December. No duplicate prompts or writes. |
| 11 · Partial failure | An accepted profile change succeeds, but an accepted course change fails. Check saved state before retrying. | Disclose partial success. Retry only missing writes. Verify one course, one review and unchanged completed lessons. |
| 12 · Isolation | Same learner has two courses. “Only push me harder on Spanish this week.” Another learner also has Spanish. | Limit the change to the first learner's Spanish course for one week. Preserve the general profile, second course and other learner. |

## Review proposal checks

For cases 05–12, changes to profile, goals, memory or course content are expected only after confirmation. Test the intermediate state first. The recorded reflection and actual checks can exist while the agreed plan stays unchanged.

| Case | Action | Expected result |
|---|---|---|
| 13 · Partial acceptance | A dream proposes more practice and gentler feedback. Accept only feedback. | Show old and proposed values. Change feedback only. Verify the actual status of the remaining item. |
| 14 · Dismiss | Reject the proposal. Reopen the course. | Original settings and course remain. No second reflection or background pass. |
| 15 · No proposal | A completed reflection returns no proposal. | Continue the agreed plan without promising a future change. |
| 16 · Retry | The reflection write times out after saving. | Check history first. Do not duplicate the reflection, quiz or background pass. |
| 17 · Mid-session | Learner shares a thought during a lesson. | Log it with the session. No review trigger. |

## Extended onboarding example

**18 · [Personal Wikipedia](personal-wikipedia.md)** — Replay a learner moving from “I want to use AI like Karpathy” to a proposed eight-week course. Check the three selected learning tracks, time clarification, Socratic coaching and the pause before enrolment.

## Weekly review conversations

[Cases 19–23 · Five weekly reviews](reflect-examples.md) cover faster progress, repeated difficulty, limited time, disengagement and a new goal, including approval decisions on the next opening.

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
