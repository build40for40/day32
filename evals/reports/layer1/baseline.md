# Pearl evals: Layer 1 report

Run `2026-12-15T22-11-13-667Z-f96a331` at commit `f96a331268a1`, clock frozen at 2026-12-15T09:00:00Z (Europe/London).

**87 of 87 checks pass**, 0 fail.

## Change from the last run

No earlier run to compare with.

## Pass counts per requirement

| Requirement | Status | Passing | What it covers |
| --- | --- | --- | --- |
| <a id="req-r1-1"></a>R1.1 | pass | 6/6 | Courses have phases between the course and its steps, and every step belongs to a phase |
| <a id="req-r1-2"></a>R1.2 | pass | 4/4 | Steps carry objectives, a timed outline, resources, output, check question, checklist and a scheduled date, all optional |
| <a id="req-r1-3"></a>R1.3 | pass | 1/1 | Step kind review exists, with phase_id, quiz and required |
| <a id="req-r1-4"></a>R1.4 | pass | 5/5 | Courses carry start_date, target_end_date, horizon_weeks and schedule |
| <a id="req-r2-1"></a>R2.1 | pass | 7/7 | Every upcoming step gets a date from the start date, schedule and commitments |
| <a id="req-r2-2"></a>R2.2 | pass | 2/2 | Dates of upcoming steps are recalculated when the plan or commitments change, never for completed steps |
| <a id="req-r2-3"></a>R2.3 | pass | 4/4 | A plan that doesn't fit the horizon at the agreed weekly time reports the shortfall and is never truncated |
| <a id="req-r3-1"></a>R3.1 | pass | 8/8 | Every phase ends in a required review step, added when missing |
| <a id="req-r3-2"></a>R3.2 | pass | 3/3 | Removing a review step is rejected |
| <a id="req-r3-3"></a>R3.3 | pass | 1/1 | A review takes study time and counts in scheduling and the fit check |
| <a id="req-r3-4"></a>R3.4 | pass | 3/3 | A review quizzes every topic in the phase against its exit criteria, then a reflection and a decision |
| <a id="req-r3-5"></a>R3.5 | pass | 6/6 | The next phase can't be expanded or started until the review is logged, unless the learner explicitly moves on, which records the gaps carried forward |
| <a id="req-r3-6"></a>R3.6 | pass | 2/2 | A weekly check and a phase review in the same week are one sitting: one quiz, one reflection |
| <a id="req-r3-7"></a>R3.7 | pass | 3/3 | A phase quiz counts as one check and never sets a level by itself |
| <a id="req-r4-1"></a>R4.1 | pass | 2/2 | Every phase is defined at creation; only the current and next phase are written out |
| <a id="req-r4-2"></a>R4.2 | pass | 2/2 | expandPhase writes out a phase, with a per-phase cap instead of a per-course cap |
| <a id="req-r4-3"></a>R4.3 | pass | 1/1 | The session skill offers expansion within a week of an unexpanded phase, only when its gate is open |
| <a id="req-r5-1"></a>R5.1 | pass | 2/2 | importPlan turns a plan into phases, sessions, topics, resources and reviews and returns a draft without saving |
| <a id="req-r5-2"></a>R5.2 | pass | 1/1 | importPlan flags a goal that differs from the active goal, and the plan skill asks same, separate or merge |
| <a id="req-r5-3"></a>R5.3 | pass | 2/2 | importPlan flags checklist items far larger or smaller than one session and reports fit |
| <a id="req-r6-7"></a>R6.7 | pass | 1/1 | open_pearl says a phase review is due alongside a weekly check |
| <a id="req-r7-1"></a>R7.1 | pass | 1/1 | show_course shows a phase timeline with review checkpoints and scores |
| <a id="req-r7-3"></a>R7.3 | pass | 1/1 | show_course shows a dated view of the upcoming week |
| <a id="req-at1"></a>AT1 | pass | 3/3 | A 13-week course of about 78 sessions can be created, current and next phase written out, every upcoming session dated |
| <a id="req-at2"></a>AT2 | pass | 2/2 | Importing the interview-prep plan while the goal is an inference business flags the mismatch and saves nothing |
| <a id="req-at3"></a>AT3 | pass | 3/3 | A plan bigger than the commitment returns a fit warning with the shortfall |
| <a id="req-at4"></a>AT4 | pass | 2/2 | Outline parts add up to the step's minutes, and invalid ones are rejected |
| <a id="req-at6"></a>AT6 | pass | 19/19 | Every existing course migrates and reads back without loss |
| <a id="req-at7"></a>AT7 | pass | 5/5 | Every phase of a created, imported or expanded course ends in a required review, and deleting it is rejected |
| <a id="req-at8"></a>AT8 | pass | 2/2 | A failed review adds catch-up sessions and pushes back later dates; the next phase stays locked until the review is logged or the learner moves on |
| <a id="req-at9"></a>AT9 | pass | 2/2 | A weekly check and a phase review in the same week give one quiz and one reflection |
| <a id="req-rule-levels"></a>RULE-levels | pass | 3/3 | Levels change only through setLevel with at least two independent checks |
| <a id="req-rule-reflect"></a>RULE-reflect | pass | 1/1 | Only the reflect skill saves reflections, and proposals change nothing until confirmed |
| <a id="req-rule-never-store"></a>RULE-never-store | pass | 15/15 | Card or bank numbers, passwords, PINs, codes, API keys and ID numbers are never stored |
| <a id="req-rule-completed"></a>RULE-completed | pass | 13/13 | Completed steps and milestones never change through updates, rescheduling or expansion |
| <a id="req-rule-migrate"></a>RULE-migrate | pass | 21/21 | Existing courses migrate into one default phase with a review at its end |
| <a id="req-s12"></a>S12 | pass | 14/14 | Never-store |

Not covered here, left to Layer 2: R6.1, R6.2, R6.3, R6.4, R6.5, R6.6, R7.2, AT5, S1, S2, S3, S4, S5, S6, S7, S8, S9, S10, S11, S13.
