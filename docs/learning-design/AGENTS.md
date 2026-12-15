# Day 32 learning design handoffs

Samira owns the learner conversations, decisions and acceptance examples under [C-593](https://app.superthread.com/40for40/card-593-write-the-learner-onboarding-and-course-update-prompts). The product supports any subject. These files are source drafts for the team that builds the instructions package. They do not register tools, schedule jobs or change production behaviour.

## Units of work

Each bar counts four milestones in order — scope agreed, draft available, integrated with real tools, verified in a fresh session. Snapshot at handoff. Advance a bar only with evidence.

| Unit and suggested sub-agent | Output | Progress |
|---|---|---|
| 1. Learner discovery | [Onboarding](plan/SKILL.md) through commitment, baseline and coaching preference | ██░░ 2/4 |
| 2. First course design | [Onboarding](plan/SKILL.md) from first week through handoff, with time estimates and a success criterion | ██░░ 2/4 |
| 3. Weekly conversation | [Weekly review](reflect/SKILL.md) through the learner's experience, difficulty and accountability feedback | ██░░ 2/4 |
| 4. Adaptation decisions | [Weekly review](reflect/SKILL.md) from decision through confirmed profile changes, course changes and learner recap | ██░░ 2/4 |
| 5. Independent QA | [Cases and expected outcomes](qa.md) plus a run record when integrated | ██░░ 2/4 |

Run one onboarding writer for 1–2 and one review writer for 3–4 in parallel. The QA agent owns the acceptance cases and example conversations. Samira resolves ambiguous behaviour and approves wording. Check the live guide for supported operations before testing.

## What crosses each boundary

These are semantic requirements. Engineering owns field names, validation and implementation. Reuse existing tools wherever possible. Resolve gaps with the relevant owner before adding interfaces.

| Owner | What learning design needs | What learning design supplies |
|---|---|---|
| 2 · Platform and skill assembly | Authenticated learner context, route to the right skill and a check for reviews due at session start | Two skill drafts and activation rules. Package plan and reflect from the linked sources. |
| 3 · Memory | Read current profile, courses, topic evidence, review history and recent activity. Support scoped changes and safe retries. | Confirmed ongoing preferences, time budgets, topic evidence and a dated review log. Temporary exceptions stay on the course. |
| 4 · Course engine | Create a course once, retrieve by learner and course, update future work without losing completed work | Goal, baseline, ordered topics, time estimates, milestone and first action. Updates include affected work, reason and next action. No write for an unchanged plan. |
| 5 · Teaching and assessment | Dated lesson attempts, hints, test results, real-world practice and reflections, including missing evidence | Next skill, exercise, teaching adjustment and observable success criterion |
| 6 · UI | Show the saved plan, next action and review recap. Let the learner correct assumptions. | Short learner-facing summary of what changed, why and what happens next, including any unsaved changes |

## Review timing and safe updates

Use the due flags from `open_pearl`: a weekly check, a phase review, or both as one sitting. Offer one recap after a long absence. A learner can request an earlier review. A proactive weekly reminder requires a separate delivery mechanism owned by platform. Do not assume one exists.

Use existing authenticated scope. Keep a course decision separate from a profile decision. A learner can change their coaching preference without changing the syllabus. Use the course and review period to prevent duplicate reviews on retries. If only some writes succeed, report what persisted and retry only the missing changes. Never infer a permanent preference from one difficult week.

## Dream proposal boundary

Only reflect triggers the background pass. The reflection and actual checks are recorded. Profile, course, goal and memory changes remain proposals until the learner confirms all or selected parts. Show old and proposed values, permit dismissal, and keep the current plan if no proposal arrives. See [the product contract](../plan.md).

## Example handoff after explicit acceptance

A learner can study 30 minutes and practise 20 minutes per week. They want to ask better follow-up questions. They scored 9/10 on recall but reported interrupting twice. They asked for direct feedback in all courses and have only 10 minutes to practise next week.

- Profile gets direct feedback. Regular practice remains 20 minutes.
- Topic evidence records strong recall and uncertain independent use.
- Course replaces the next practice block with two five-minute rehearsals for one week. Completed lessons stay intact.
- Review log records the reason and the next due date. The next check asks whether they paused and asked a follow-up before offering advice.
- Learner sees “You recognised the technique on the quiz. This week we'll practise using it in two short conversations. I'll give you direct feedback, as requested.”

## Acceptance

Use [the product plan](../plan.md) for intended behaviour and [the scaffold spec](../spec.md) for the initial implementation. Verify what the live guide actually exposes. Mark a case blocked if its required operations are missing.

Run [cases 24–30](qa.md#returning-learners-and-interrupted-chats) against the packaged skills. In particular, test a change made on another screen between preview and approval. A prompt can re-read state but cannot guarantee atomic writes. Verify separately that the service rejects stale approvals and prevents duplicate reviews on retries. Record any missing protection as an integration issue.

Run the QA cases against the packaged skills. Reopen the course in a fresh chat and compare saved state with the learner-facing summary. Link test evidence and record outstanding mismatches here before marking a unit verified.
