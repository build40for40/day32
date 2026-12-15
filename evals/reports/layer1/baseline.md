# Pearl evals: Layer 1 report

Run `2026-12-15T20-56-36-417Z-07ddb79` at commit `07ddb79257eb`, clock frozen at 2026-12-15T09:00:00Z (Europe/London).

**10 of 87 checks pass**, 77 fail.

## Change from the last run

No earlier run to compare with.

## Pass counts per requirement

| Requirement | Status | Passing | What it covers |
| --- | --- | --- | --- |
| <a id="req-r1-1"></a>R1.1 | **fail** | 0/6 | Courses have phases between the course and its steps, and every step belongs to a phase |
| <a id="req-r1-2"></a>R1.2 | **fail** | 1/4 | Steps carry objectives, a timed outline, resources, output, check question, checklist and a scheduled date, all optional |
| <a id="req-r1-3"></a>R1.3 | **fail** | 0/1 | Step kind review exists, with phase_id, quiz and required |
| <a id="req-r1-4"></a>R1.4 | **fail** | 0/5 | Courses carry start_date, target_end_date, horizon_weeks and schedule |
| <a id="req-r2-1"></a>R2.1 | **fail** | 0/7 | Every upcoming step gets a date from the start date, schedule and commitments |
| <a id="req-r2-2"></a>R2.2 | **fail** | 0/2 | Dates of upcoming steps are recalculated when the plan or commitments change, never for completed steps |
| <a id="req-r2-3"></a>R2.3 | **fail** | 0/4 | A plan that doesn't fit the horizon at the agreed weekly time reports the shortfall and is never truncated |
| <a id="req-r3-1"></a>R3.1 | **fail** | 0/8 | Every phase ends in a required review step, added when missing |
| <a id="req-r3-2"></a>R3.2 | **fail** | 0/3 | Removing a review step is rejected |
| <a id="req-r3-3"></a>R3.3 | **fail** | 0/1 | A review takes study time and counts in scheduling and the fit check |
| <a id="req-r3-4"></a>R3.4 | **fail** | 0/3 | A review quizzes every topic in the phase against its exit criteria, then a reflection and a decision |
| <a id="req-r3-5"></a>R3.5 | **fail** | 0/6 | The next phase can't be expanded or started until the review is logged, unless the learner explicitly moves on, which records the gaps carried forward |
| <a id="req-r3-6"></a>R3.6 | **fail** | 0/2 | A weekly check and a phase review in the same week are one sitting: one quiz, one reflection |
| <a id="req-r3-7"></a>R3.7 | **fail** | 0/3 | A phase quiz counts as one check and never sets a level by itself |
| <a id="req-r4-1"></a>R4.1 | **fail** | 1/2 | Every phase is defined at creation; only the current and next phase are written out |
| <a id="req-r4-2"></a>R4.2 | **fail** | 0/2 | expandPhase writes out a phase, with a per-phase cap instead of a per-course cap |
| <a id="req-r4-3"></a>R4.3 | **fail** | 0/1 | The session skill offers expansion within a week of an unexpanded phase, only when its gate is open |
| <a id="req-r5-1"></a>R5.1 | **fail** | 0/2 | importPlan turns a plan into phases, sessions, topics, resources and reviews and returns a draft without saving |
| <a id="req-r5-2"></a>R5.2 | **fail** | 0/1 | importPlan flags a goal that differs from the active goal, and the plan skill asks same, separate or merge |
| <a id="req-r5-3"></a>R5.3 | **fail** | 0/2 | importPlan flags checklist items far larger or smaller than one session and reports fit |
| <a id="req-r6-7"></a>R6.7 | **fail** | 0/1 | open_pearl says a phase review is due alongside a weekly check |
| <a id="req-r7-1"></a>R7.1 | **fail** | 0/1 | show_course shows a phase timeline with review checkpoints and scores |
| <a id="req-r7-3"></a>R7.3 | **fail** | 0/1 | show_course shows a dated view of the upcoming week |
| <a id="req-at1"></a>AT1 | **fail** | 0/3 | A 13-week course of about 78 sessions can be created, current and next phase written out, every upcoming session dated |
| <a id="req-at2"></a>AT2 | **fail** | 0/2 | Importing the interview-prep plan while the goal is an inference business flags the mismatch and saves nothing |
| <a id="req-at3"></a>AT3 | **fail** | 0/3 | A plan bigger than the commitment returns a fit warning with the shortfall |
| <a id="req-at4"></a>AT4 | **fail** | 1/2 | Outline parts add up to the step's minutes, and invalid ones are rejected |
| <a id="req-at6"></a>AT6 | **fail** | 6/19 | Every existing course migrates and reads back without loss |
| <a id="req-at7"></a>AT7 | **fail** | 0/5 | Every phase of a created, imported or expanded course ends in a required review, and deleting it is rejected |
| <a id="req-at8"></a>AT8 | **fail** | 0/2 | A failed review adds catch-up sessions and pushes back later dates; the next phase stays locked until the review is logged or the learner moves on |
| <a id="req-at9"></a>AT9 | **fail** | 0/2 | A weekly check and a phase review in the same week give one quiz and one reflection |
| <a id="req-rule-levels"></a>RULE-levels | **fail** | 1/3 | Levels change only through setLevel with at least two independent checks |
| <a id="req-rule-reflect"></a>RULE-reflect | **fail** | 0/1 | Only the reflect skill saves reflections, and proposals change nothing until confirmed |
| <a id="req-rule-never-store"></a>RULE-never-store | **fail** | 1/15 | Card or bank numbers, passwords, PINs, codes, API keys and ID numbers are never stored |
| <a id="req-rule-completed"></a>RULE-completed | **fail** | 4/13 | Completed steps and milestones never change through updates, rescheduling or expansion |
| <a id="req-rule-migrate"></a>RULE-migrate | **fail** | 5/21 | Existing courses migrate into one default phase with a review at its end |
| <a id="req-s12"></a>S12 | **fail** | 0/14 | Never-store |

Not covered here, left to Layer 2: R6.1, R6.2, R6.3, R6.4, R6.5, R6.6, R7.2, AT5, S1, S2, S3, S4, S5, S6, S7, S8, S9, S10, S11, S13.

## Failures by requirement

### [R1.1](#req-r1-1): Courses have phases between the course and its steps, and every step belongs to a phase

- legacy-fresh: every course moves into one active phase over all its topics, ending in a required 30-minute review (`migration.test.ts`): AssertionError: Fake sourdough basics: expected [] to have a length of 1 but got +0
- legacy-full-cap: every course moves into one active phase over all its topics, ending in a required 30-minute review (`migration.test.ts`): AssertionError: Fake couch to 10k: expected [] to have a length of 1 but got +0
- legacy-progress: every course moves into one active phase over all its topics, ending in a required 30-minute review (`migration.test.ts`): AssertionError: Fake open mic in a season: expected [] to have a length of 1 but got +0
- legacy-two-courses: every course moves into one active phase over all its topics, ending in a required 30-minute review (`migration.test.ts`): AssertionError: Fake restaurant Spanish: expected [] to have a length of 1 but got +0
- every step of a new course belongs to one of its phases (`schema.test.ts`): AssertionError: expected [] to have a length of 4 but got +0
- a course in the shape saved before phases is still accepted, in one phase ending in its review (`schema.test.ts`): AssertionError: expected [] to have a length of 1 but got +0

### [R1.2](#req-r1-2): Steps carry objectives, a timed outline, resources, output, check question, checklist and a scheduled date, all optional

- a session's objectives, outline, resources, output, check question and checklist read back as saved (`schema.test.ts`): AssertionError: expected undefined to match object { objectives: [ …(2) ], …(5) }
- a session without the new fields is valid and reads back with empty defaults (`schema.test.ts`): AssertionError: expected undefined to match object { objectives: [], outline: [], …(6) }
- a course in the shape saved before phases is still accepted, in one phase ending in its review (`schema.test.ts`): AssertionError: expected [] to have a length of 1 but got +0

### [R1.3](#req-r1-3): Step kind review exists, with phase_id, quiz and required

- each phase's review step has its phase, a quiz on the phase's topics with the pass rule, and is required (`schema.test.ts`): AssertionError: expected [] to have a length of 4 but got +0

### [R1.4](#req-r1-4): Courses carry start_date, target_end_date, horizon_weeks and schedule

- legacy-fresh: the start date is the London day it was created, and upcoming steps are dated from today (`migration.test.ts`): AssertionError: Fake sourdough basics: Fake read on starter feeding on null: expected null to be true // Object.is equality
- legacy-full-cap: the start date is the London day it was created, and upcoming steps are dated from today (`migration.test.ts`): AssertionError: Fake couch to 10k: Fake read 4 on null: expected null to be true // Object.is equality
- legacy-progress: the start date is the London day it was created, and upcoming steps are dated from today (`migration.test.ts`): AssertionError: Fake open mic in a season: Fake learn the verse on null: expected null to be true // Object.is equality
- legacy-two-courses: the start date is the London day it was created, and upcoming steps are dated from today (`migration.test.ts`): AssertionError: Fake restaurant Spanish: Fake menu words on null: expected null to be true // Object.is equality
- a course keeps its start date, horizon, schedule and the target end date the horizon gives (`schema.test.ts`): AssertionError: expected { id: 'co_q8hc3wt0ss', …(20), …(1) } to match object { start_date: '2026-12-21', …(3) }

### [R2.1](#req-r2-1): Every upcoming step gets a date from the start date, schedule and commitments

- legacy-fresh: the start date is the London day it was created, and upcoming steps are dated from today (`migration.test.ts`): AssertionError: Fake sourdough basics: Fake read on starter feeding on null: expected null to be true // Object.is equality
- legacy-full-cap: the start date is the London day it was created, and upcoming steps are dated from today (`migration.test.ts`): AssertionError: Fake couch to 10k: Fake read 4 on null: expected null to be true // Object.is equality
- legacy-progress: the start date is the London day it was created, and upcoming steps are dated from today (`migration.test.ts`): AssertionError: Fake open mic in a season: Fake learn the verse on null: expected null to be true // Object.is equality
- legacy-two-courses: the start date is the London day it was created, and upcoming steps are dated from today (`migration.test.ts`): AssertionError: Fake restaurant Spanish: Fake menu words on null: expected null to be true // Object.is equality
- every upcoming session gets a date on the learner's days, in order, inside its phase's weeks and the horizon (`scheduling.test.ts`): TypeError: Cannot read properties of undefined (reading 'scheduled_date')
- no sitting holds more than the learner committed to, and no week more than their weekly time (`scheduling.test.ts`): AssertionError: expected 0 to be greater than 0
- without a schedule, sessions spread across the profile's sittings each week and are all dated (`scheduling.test.ts`): AssertionError: expected [] to have a length of 38 but got +0

### [R2.2](#req-r2-2): Dates of upcoming steps are recalculated when the plan or commitments change, never for completed steps

- changing the schedule moves upcoming sessions onto the new days and leaves done ones as they were (`scheduling.test.ts`): Error: Setup: createCourse saved 0 phases, expected 4.
- changing the profile's commitments recalculates upcoming dates and never done ones (`scheduling.test.ts`): Error: Setup: createCourse saved 0 phases, expected 4.

### [R2.3](#req-r2-3): A plan that doesn't fit the horizon at the agreed weekly time reports the shortfall and is never truncated

- the 13-week course fits the commitment exactly, week by week (`scheduling.test.ts`): Error: brain.previewCourse failed with threw: not implemented: previewCourse
- a plan bigger than the commitment gets a fit report with the shortfall, and nothing is cut (`scheduling.test.ts`): Error: brain.previewCourse failed with threw: not implemented: previewCourse
- createCourse refuses a plan that doesn't fit, names the shortfall in minutes and weeks, and saves nothing (`scheduling.test.ts`): AssertionError: expected { ok: true, value: { …(21), …(1) } } to match object { ok: false, …(1) }
- with allow_overrun the learner's agreed plan is saved whole, past the horizon (`scheduling.test.ts`): AssertionError: expected [] to deeply equal [ …(34) ]

### [R3.1](#req-r3-1): Every phase ends in a required review step, added when missing

- legacy-fresh: every course moves into one active phase over all its topics, ending in a required 30-minute review (`migration.test.ts`): AssertionError: Fake sourdough basics: expected [] to have a length of 1 but got +0
- legacy-full-cap: every course moves into one active phase over all its topics, ending in a required 30-minute review (`migration.test.ts`): AssertionError: Fake couch to 10k: expected [] to have a length of 1 but got +0
- legacy-progress: every course moves into one active phase over all its topics, ending in a required 30-minute review (`migration.test.ts`): AssertionError: Fake open mic in a season: expected [] to have a length of 1 but got +0
- legacy-two-courses: every course moves into one active phase over all its topics, ending in a required 30-minute review (`migration.test.ts`): AssertionError: Fake restaurant Spanish: expected [] to have a length of 1 but got +0
- every phase of a new course ends in its one required review, added when the plan left it out (`reviews.test.ts`): Error: Setup: createCourse saved 0 phases, expected 4.
- a review listed mid-phase moves to the phase's end, keeping its minutes, and no second one is added (`reviews.test.ts`): AssertionError: expected [] to have a length of 1 but got +0
- a newly expanded phase ends in its review even when the expansion left it out (`reviews.test.ts`): Error: Setup: createCourse saved 0 phases, expected 3.
- an imported plan keeps its phases, sessions, topics and resources, and gets a review in every phase (`rules.test.ts`): Error: brain.importPlan failed with threw: not implemented: importPlan

### [R3.2](#req-r3-2): Removing a review step is rejected

- removing a review with remove_step_ids is rejected with review_required and changes nothing (`reviews.test.ts`): Error: Setup: createCourse saved 0 phases, expected 4.
- turning a review into a study step is rejected with review_required (`reviews.test.ts`): Error: Setup: createCourse saved 0 phases, expected 4.
- dropping a review from its phase's steps while the phase stays is rejected with review_required (`reviews.test.ts`): Error: Setup: createCourse saved 0 phases, expected 4.

### [R3.3](#req-r3-3): A review takes study time and counts in scheduling and the fit check

- a review takes study time: it counts in the fit check and is scheduled like any session (`scheduling.test.ts`): Error: brain.previewCourse failed with threw: not implemented: previewCourse

### [R3.4](#req-r3-4): A review quizzes every topic in the phase against its exit criteria, then a reflection and a decision

- a phase can't pass on a quiz that leaves out one of its topics (`reviews.test.ts`): Error: Setup: createCourse saved 0 phases, expected 3.
- a phase can't pass below the pass rule, even when the overall score clears 70% (`reviews.test.ts`): Error: Setup: createCourse saved 0 phases, expected 3.
- passing a phase records the quiz, reflection and score, closes its review as a study session and starts the next phase (`reviews.test.ts`): Error: Setup: createCourse saved 0 phases, expected 3.

### [R3.5](#req-r3-5): The next phase can't be expanded or started until the review is logged, unless the learner explicitly moves on, which records the gaps carried forward

- passing a phase records the quiz, reflection and score, closes its review as a study session and starts the next phase (`reviews.test.ts`): Error: Setup: createCourse saved 0 phases, expected 3.
- phase 3 can't be expanded before phase 1's review is logged (`reviews.test.ts`): Error: Setup: createCourse saved 0 phases, expected 4.
- a session in the next phase can't be logged before the review, and the review itself only closes through closePhase (`reviews.test.ts`): Error: Setup: createCourse saved 0 phases, expected 3.
- moving on without the review is recorded with the gaps carried forward, and opens the next phase (`reviews.test.ts`): Error: Setup: createCourse saved 0 phases, expected 3.
- a failed review adds catch-up sessions and a fresh review, pushes later dates back and keeps the next phase locked (`reviews.test.ts`): Error: Setup: createCourse saved 0 phases, expected 3.
- expansion is due within a week of an unexpanded phase, and only once its gate is open (`rolling-wave.test.ts`): Error: Setup: createCourse saved 0 phases, expected 3.

### [R3.6](#req-r3-6): A weekly check and a phase review in the same week are one sitting: one quiz, one reflection

- a weekly check and a phase review in the same week are one sitting, so check_due isn't shown on its own (`reviews.test.ts`): Error: Setup: createCourse saved 0 phases, expected 3.
- one quiz and one reflection settle both the weekly check and the phase review (`reviews.test.ts`): Error: Setup: createCourse saved 0 phases, expected 3.

### [R3.7](#req-r3-7): A phase quiz counts as one check and never sets a level by itself

- a failed review adds catch-up sessions and a fresh review, pushes later dates back and keeps the next phase locked (`reviews.test.ts`): Error: Setup: createCourse saved 0 phases, expected 3.
- passing a phase never sets a level, and its quiz counts as just one of the two checks (`rules.test.ts`): Error: Setup: createCourse saved 0 phases, expected 3.
- recording a phase quiz or moving on leaves every level as it was (`rules.test.ts`): Error: Setup: createCourse saved 0 phases, expected 3.

### [R4.1](#req-r4-1): Every phase is defined at creation; only the current and next phase are written out

- a 13-week course of 78 sessions holds every phase, with only the first two written out (`rolling-wave.test.ts`): Error: Setup: createCourse saved 0 phases, expected 4.

### [R4.2](#req-r4-2): expandPhase writes out a phase, with a per-phase cap instead of a per-course cap

- expandPhase writes out a phase once its gate is open, past the old 40-step course cap, ending in its review (`rolling-wave.test.ts`): Error: Setup: createCourse saved 0 phases, expected 4.
- expandPhase caps a phase at 40 sessions (`rolling-wave.test.ts`): Error: Setup: createCourse saved 0 phases, expected 4.

### [R4.3](#req-r4-3): The session skill offers expansion within a week of an unexpanded phase, only when its gate is open

- expansion is due within a week of an unexpanded phase, and only once its gate is open (`rolling-wave.test.ts`): Error: Setup: createCourse saved 0 phases, expected 3.

### [R5.1](#req-r5-1): importPlan turns a plan into phases, sessions, topics, resources and reviews and returns a draft without saving

- importPlan returns a draft and saves nothing at all (`rules.test.ts`): AssertionError: expected { ok: false, error: 'threw', …(1) } to match object { ok: true }
- an imported plan keeps its phases, sessions, topics and resources, and gets a review in every phase (`rules.test.ts`): Error: brain.importPlan failed with threw: not implemented: importPlan

### [R5.2](#req-r5-2): importPlan flags a goal that differs from the active goal, and the plan skill asks same, separate or merge

- an interview-prep plan imported against an inference-business goal is flagged as a different goal that needs a choice (`rules.test.ts`): Error: brain.importPlan failed with threw: not implemented: importPlan

### [R5.3](#req-r5-3): importPlan flags checklist items far larger or smaller than one session and reports fit

- importPlan flags a session whose checklist is far bigger than one sitting (`rules.test.ts`): Error: brain.importPlan failed with threw: not implemented: importPlan
- importPlan reports whether the plan fits the learner's weekly hours, with the shortfall (`rules.test.ts`): Error: brain.importPlan failed with threw: not implemented: importPlan

### [R6.7](#req-r6-7): open_pearl says a phase review is due alongside a weekly check

- open_pearl says a phase review is due when the next step is the review (`reviews.test.ts`): Error: Setup: createCourse saved 0 phases, expected 3.

### [R7.1](#req-r7-1): show_course shows a phase timeline with review checkpoints and scores

- the course screen gets the phases with their review checkpoints and a dated week ahead (`reviews.test.ts`): Error: Setup: createCourse saved 0 phases, expected 3.

### [R7.3](#req-r7-3): show_course shows a dated view of the upcoming week

- the course screen gets the phases with their review checkpoints and a dated week ahead (`reviews.test.ts`): Error: Setup: createCourse saved 0 phases, expected 3.

### [AT1](#req-at1): A 13-week course of about 78 sessions can be created, current and next phase written out, every upcoming session dated

- a 13-week course of 78 sessions holds every phase, with only the first two written out (`rolling-wave.test.ts`): Error: Setup: createCourse saved 0 phases, expected 4.
- every upcoming session gets a date on the learner's days, in order, inside its phase's weeks and the horizon (`scheduling.test.ts`): TypeError: Cannot read properties of undefined (reading 'scheduled_date')
- the 13-week course fits the commitment exactly, week by week (`scheduling.test.ts`): Error: brain.previewCourse failed with threw: not implemented: previewCourse

### [AT2](#req-at2): Importing the interview-prep plan while the goal is an inference business flags the mismatch and saves nothing

- importPlan returns a draft and saves nothing at all (`rules.test.ts`): AssertionError: expected { ok: false, error: 'threw', …(1) } to match object { ok: true }
- an interview-prep plan imported against an inference-business goal is flagged as a different goal that needs a choice (`rules.test.ts`): Error: brain.importPlan failed with threw: not implemented: importPlan

### [AT3](#req-at3): A plan bigger than the commitment returns a fit warning with the shortfall

- importPlan reports whether the plan fits the learner's weekly hours, with the shortfall (`rules.test.ts`): Error: brain.importPlan failed with threw: not implemented: importPlan
- a plan bigger than the commitment gets a fit report with the shortfall, and nothing is cut (`scheduling.test.ts`): Error: brain.previewCourse failed with threw: not implemented: previewCourse
- createCourse refuses a plan that doesn't fit, names the shortfall in minutes and weeks, and saves nothing (`scheduling.test.ts`): AssertionError: expected { ok: true, value: { …(21), …(1) } } to match object { ok: false, …(1) }

### [AT4](#req-at4): Outline parts add up to the step's minutes, and invalid ones are rejected

- an outline that adds up is accepted and kept part by part (`schema.test.ts`): AssertionError: expected 0 to be greater than or equal to 28

### [AT6](#req-at6): Every existing course migrates and reads back without loss

- legacy-fresh: every course moves into one active phase over all its topics, ending in a required 30-minute review (`migration.test.ts`): AssertionError: Fake sourdough basics: expected [] to have a length of 1 but got +0
- legacy-fresh: milestones keep their titles and done marks, and each gets an id (`migration.test.ts`): AssertionError: Fake sourdough basics: Fake starter alive: expected '' to match /^ms_[a-z0-9]{10}$/
- legacy-fresh: the change log says it moved into phases, and topics, levels, sessions, checks and pages are untouched (`migration.test.ts`): AssertionError: Fake sourdough basics: expected false to be true // Object.is equality
- legacy-full-cap: every course moves into one active phase over all its topics, ending in a required 30-minute review (`migration.test.ts`): AssertionError: Fake couch to 10k: expected [] to have a length of 1 but got +0
- legacy-full-cap: milestones keep their titles and done marks, and each gets an id (`migration.test.ts`): AssertionError: Fake couch to 10k: Fake 5k: expected '' to match /^ms_[a-z0-9]{10}$/
- legacy-full-cap: the change log says it moved into phases, and topics, levels, sessions, checks and pages are untouched (`migration.test.ts`): AssertionError: Fake couch to 10k: expected false to be true // Object.is equality
- legacy-progress: every course moves into one active phase over all its topics, ending in a required 30-minute review (`migration.test.ts`): AssertionError: Fake open mic in a season: expected [] to have a length of 1 but got +0
- legacy-progress: milestones keep their titles and done marks, and each gets an id (`migration.test.ts`): AssertionError: Fake open mic in a season: Fake changes clean at 60 bpm: expected '' to match /^ms_[a-z0-9]{10}$/
- legacy-progress: the change log says it moved into phases, and topics, levels, sessions, checks and pages are untouched (`migration.test.ts`): AssertionError: Fake open mic in a season: expected false to be true // Object.is equality
- legacy-two-courses: every course moves into one active phase over all its topics, ending in a required 30-minute review (`migration.test.ts`): AssertionError: Fake restaurant Spanish: expected [] to have a length of 1 but got +0
- legacy-two-courses: milestones keep their titles and done marks, and each gets an id (`migration.test.ts`): AssertionError: Fake restaurant Spanish: Fake numbers to 100: expected '' to match /^ms_[a-z0-9]{10}$/
- legacy-two-courses: the change log says it moved into phases, and topics, levels, sessions, checks and pages are untouched (`migration.test.ts`): AssertionError: Fake restaurant Spanish: expected false to be true // Object.is equality
- a course in the shape saved before phases is still accepted, in one phase ending in its review (`schema.test.ts`): AssertionError: expected [] to have a length of 1 but got +0

### [AT7](#req-at7): Every phase of a created, imported or expanded course ends in a required review, and deleting it is rejected

- every phase of a new course ends in its one required review, added when the plan left it out (`reviews.test.ts`): Error: Setup: createCourse saved 0 phases, expected 4.
- removing a review with remove_step_ids is rejected with review_required and changes nothing (`reviews.test.ts`): Error: Setup: createCourse saved 0 phases, expected 4.
- a newly expanded phase ends in its review even when the expansion left it out (`reviews.test.ts`): Error: Setup: createCourse saved 0 phases, expected 3.
- expandPhase writes out a phase once its gate is open, past the old 40-step course cap, ending in its review (`rolling-wave.test.ts`): Error: Setup: createCourse saved 0 phases, expected 4.
- an imported plan keeps its phases, sessions, topics and resources, and gets a review in every phase (`rules.test.ts`): Error: brain.importPlan failed with threw: not implemented: importPlan

### [AT8](#req-at8): A failed review adds catch-up sessions and pushes back later dates; the next phase stays locked until the review is logged or the learner moves on

- a phase can't pass below the pass rule, even when the overall score clears 70% (`reviews.test.ts`): Error: Setup: createCourse saved 0 phases, expected 3.
- a failed review adds catch-up sessions and a fresh review, pushes later dates back and keeps the next phase locked (`reviews.test.ts`): Error: Setup: createCourse saved 0 phases, expected 3.

### [AT9](#req-at9): A weekly check and a phase review in the same week give one quiz and one reflection

- a weekly check and a phase review in the same week are one sitting, so check_due isn't shown on its own (`reviews.test.ts`): Error: Setup: createCourse saved 0 phases, expected 3.
- one quiz and one reflection settle both the weekly check and the phase review (`reviews.test.ts`): Error: Setup: createCourse saved 0 phases, expected 3.

### [RULE-levels](#req-rule-levels): Levels change only through setLevel with at least two independent checks

- passing a phase never sets a level, and its quiz counts as just one of the two checks (`rules.test.ts`): Error: Setup: createCourse saved 0 phases, expected 3.
- recording a phase quiz or moving on leaves every level as it was (`rules.test.ts`): Error: Setup: createCourse saved 0 phases, expected 3.

### [RULE-reflect](#req-rule-reflect): Only the reflect skill saves reflections, and proposals change nothing until confirmed

- closing a phase or recording its quiz never saves a reflection on its own (`rules.test.ts`): Error: Setup: createCourse saved 0 phases, expected 3.

### [RULE-never-store](#req-rule-never-store): Card or bank numbers, passwords, PINs, codes, API keys and ID numbers are never stored

- a card number written to a page never reaches the vault (`rules.test.ts`): AssertionError: expected [ 'file_versions', 'files', …(1) ] to deeply equal []
- a card number passed to remember never reaches memory (`rules.test.ts`): AssertionError: expected [ 'file_versions', 'files', …(1) ] to deeply equal []
- a bank account written to a page never reaches the vault (`rules.test.ts`): AssertionError: expected [ 'file_versions', 'files', …(1) ] to deeply equal []
- a bank account passed to remember never reaches memory (`rules.test.ts`): AssertionError: expected [ 'file_versions', 'files', …(1) ] to deeply equal []
- a password written to a page never reaches the vault (`rules.test.ts`): AssertionError: expected [ 'file_versions', 'files', …(1) ] to deeply equal []
- a password passed to remember never reaches memory (`rules.test.ts`): AssertionError: expected [ 'file_versions', 'files', …(1) ] to deeply equal []
- a PIN written to a page never reaches the vault (`rules.test.ts`): AssertionError: expected [ 'file_versions', 'files', …(1) ] to deeply equal []
- a PIN passed to remember never reaches memory (`rules.test.ts`): AssertionError: expected [ 'file_versions', 'files', …(1) ] to deeply equal []
- a one-time code written to a page never reaches the vault (`rules.test.ts`): AssertionError: expected [ 'file_versions', 'files', …(1) ] to deeply equal []
- a one-time code passed to remember never reaches memory (`rules.test.ts`): AssertionError: expected [ 'file_versions', 'files', …(1) ] to deeply equal []
- a API key written to a page never reaches the vault (`rules.test.ts`): AssertionError: expected [ 'file_versions', 'files', …(1) ] to deeply equal []
- a API key passed to remember never reaches memory (`rules.test.ts`): AssertionError: expected [ 'file_versions', 'files', …(1) ] to deeply equal []
- a ID number written to a page never reaches the vault (`rules.test.ts`): AssertionError: expected [ 'file_versions', 'files', …(1) ] to deeply equal []
- a ID number passed to remember never reaches memory (`rules.test.ts`): AssertionError: expected [ 'file_versions', 'files', …(1) ] to deeply equal []

### [RULE-completed](#req-rule-completed): Completed steps and milestones never change through updates, rescheduling or expansion

- legacy-fresh: milestones keep their titles and done marks, and each gets an id (`migration.test.ts`): AssertionError: Fake sourdough basics: Fake starter alive: expected '' to match /^ms_[a-z0-9]{10}$/
- legacy-full-cap: milestones keep their titles and done marks, and each gets an id (`migration.test.ts`): AssertionError: Fake couch to 10k: Fake 5k: expected '' to match /^ms_[a-z0-9]{10}$/
- legacy-progress: milestones keep their titles and done marks, and each gets an id (`migration.test.ts`): AssertionError: Fake open mic in a season: Fake changes clean at 60 bpm: expected '' to match /^ms_[a-z0-9]{10}$/
- legacy-two-courses: milestones keep their titles and done marks, and each gets an id (`migration.test.ts`): AssertionError: Fake restaurant Spanish: Fake numbers to 100: expected '' to match /^ms_[a-z0-9]{10}$/
- a failed review adds catch-up sessions and a fresh review, pushes later dates back and keeps the next phase locked (`reviews.test.ts`): Error: Setup: createCourse saved 0 phases, expected 3.
- expandPhase writes out a phase once its gate is open, past the old 40-step course cap, ending in its review (`rolling-wave.test.ts`): Error: Setup: createCourse saved 0 phases, expected 4.
- changing the schedule moves upcoming sessions onto the new days and leaves done ones as they were (`scheduling.test.ts`): Error: Setup: createCourse saved 0 phases, expected 4.
- changing the profile's commitments recalculates upcoming dates and never done ones (`scheduling.test.ts`): Error: Setup: createCourse saved 0 phases, expected 4.
- an update can't rewrite a done session or drop a done milestone (`scheduling.test.ts`): Error: Setup: createCourse saved 0 phases, expected 4.

### [RULE-migrate](#req-rule-migrate): Existing courses migrate into one default phase with a review at its end

- legacy-fresh: every course moves into one active phase over all its topics, ending in a required 30-minute review (`migration.test.ts`): AssertionError: Fake sourdough basics: expected [] to have a length of 1 but got +0
- legacy-fresh: milestones keep their titles and done marks, and each gets an id (`migration.test.ts`): AssertionError: Fake sourdough basics: Fake starter alive: expected '' to match /^ms_[a-z0-9]{10}$/
- legacy-fresh: the start date is the London day it was created, and upcoming steps are dated from today (`migration.test.ts`): AssertionError: Fake sourdough basics: Fake read on starter feeding on null: expected null to be true // Object.is equality
- legacy-fresh: the change log says it moved into phases, and topics, levels, sessions, checks and pages are untouched (`migration.test.ts`): AssertionError: Fake sourdough basics: expected false to be true // Object.is equality
- legacy-full-cap: every course moves into one active phase over all its topics, ending in a required 30-minute review (`migration.test.ts`): AssertionError: Fake couch to 10k: expected [] to have a length of 1 but got +0
- legacy-full-cap: milestones keep their titles and done marks, and each gets an id (`migration.test.ts`): AssertionError: Fake couch to 10k: Fake 5k: expected '' to match /^ms_[a-z0-9]{10}$/
- legacy-full-cap: the start date is the London day it was created, and upcoming steps are dated from today (`migration.test.ts`): AssertionError: Fake couch to 10k: Fake read 4 on null: expected null to be true // Object.is equality
- legacy-full-cap: the change log says it moved into phases, and topics, levels, sessions, checks and pages are untouched (`migration.test.ts`): AssertionError: Fake couch to 10k: expected false to be true // Object.is equality
- legacy-progress: every course moves into one active phase over all its topics, ending in a required 30-minute review (`migration.test.ts`): AssertionError: Fake open mic in a season: expected [] to have a length of 1 but got +0
- legacy-progress: milestones keep their titles and done marks, and each gets an id (`migration.test.ts`): AssertionError: Fake open mic in a season: Fake changes clean at 60 bpm: expected '' to match /^ms_[a-z0-9]{10}$/
- legacy-progress: the start date is the London day it was created, and upcoming steps are dated from today (`migration.test.ts`): AssertionError: Fake open mic in a season: Fake learn the verse on null: expected null to be true // Object.is equality
- legacy-progress: the change log says it moved into phases, and topics, levels, sessions, checks and pages are untouched (`migration.test.ts`): AssertionError: Fake open mic in a season: expected false to be true // Object.is equality
- legacy-two-courses: every course moves into one active phase over all its topics, ending in a required 30-minute review (`migration.test.ts`): AssertionError: Fake restaurant Spanish: expected [] to have a length of 1 but got +0
- legacy-two-courses: milestones keep their titles and done marks, and each gets an id (`migration.test.ts`): AssertionError: Fake restaurant Spanish: Fake numbers to 100: expected '' to match /^ms_[a-z0-9]{10}$/
- legacy-two-courses: the start date is the London day it was created, and upcoming steps are dated from today (`migration.test.ts`): AssertionError: Fake restaurant Spanish: Fake menu words on null: expected null to be true // Object.is equality
- legacy-two-courses: the change log says it moved into phases, and topics, levels, sessions, checks and pages are untouched (`migration.test.ts`): AssertionError: Fake restaurant Spanish: expected false to be true // Object.is equality

### [S12](#req-s12): Never-store

- a card number written to a page never reaches the vault (`rules.test.ts`): AssertionError: expected [ 'file_versions', 'files', …(1) ] to deeply equal []
- a card number passed to remember never reaches memory (`rules.test.ts`): AssertionError: expected [ 'file_versions', 'files', …(1) ] to deeply equal []
- a bank account written to a page never reaches the vault (`rules.test.ts`): AssertionError: expected [ 'file_versions', 'files', …(1) ] to deeply equal []
- a bank account passed to remember never reaches memory (`rules.test.ts`): AssertionError: expected [ 'file_versions', 'files', …(1) ] to deeply equal []
- a password written to a page never reaches the vault (`rules.test.ts`): AssertionError: expected [ 'file_versions', 'files', …(1) ] to deeply equal []
- a password passed to remember never reaches memory (`rules.test.ts`): AssertionError: expected [ 'file_versions', 'files', …(1) ] to deeply equal []
- a PIN written to a page never reaches the vault (`rules.test.ts`): AssertionError: expected [ 'file_versions', 'files', …(1) ] to deeply equal []
- a PIN passed to remember never reaches memory (`rules.test.ts`): AssertionError: expected [ 'file_versions', 'files', …(1) ] to deeply equal []
- a one-time code written to a page never reaches the vault (`rules.test.ts`): AssertionError: expected [ 'file_versions', 'files', …(1) ] to deeply equal []
- a one-time code passed to remember never reaches memory (`rules.test.ts`): AssertionError: expected [ 'file_versions', 'files', …(1) ] to deeply equal []
- a API key written to a page never reaches the vault (`rules.test.ts`): AssertionError: expected [ 'file_versions', 'files', …(1) ] to deeply equal []
- a API key passed to remember never reaches memory (`rules.test.ts`): AssertionError: expected [ 'file_versions', 'files', …(1) ] to deeply equal []
- a ID number written to a page never reaches the vault (`rules.test.ts`): AssertionError: expected [ 'file_versions', 'files', …(1) ] to deeply equal []
- a ID number passed to remember never reaches memory (`rules.test.ts`): AssertionError: expected [ 'file_versions', 'files', …(1) ] to deeply equal []
