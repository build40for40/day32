# Pearl spec

The contract Pearl (Day 32) is built against: exact routes, tables, tools and signatures, for the design locked in `docs/plan.md` ("Decided design"). `docs/plan.md` also says what was ported from Day 24 and what's still open. Where this page and the code disagree, fix one of them in the same change.

## 1. Hosts and routes

```
ChatGPT / Claude ─ OAuth token (OAUTH_KV) ─▶ https://pearl.build40for40.com/mcp ─▶ mcp/server.ts ─┐
web or phone ─ WorkOS access token ─▶ build40for40.com/day32/api/me ─▶ index.ts ──────────────────┤ LEARNER_BRAIN.idFromName(sub)
                                                                                                    ▼
                                         LearnerBrain (brain.ts): thin RPC methods, one SQLite per person
                                           ├─ learning/  profile, goals, courses, topics, sessions, checks, reflections, dreams
                                           ├─ memory/    vault, versions, wikilinks, MEMORY.md, recall and its index, the summary
                                           └─ alarm ─▶ dream.ts ─▶ Anthropic (DREAM_MODEL), proposals only
```

| Thing | Value |
| --- | --- |
| Folder, package | `workers/mcp`, `@day32/mcp`, entry `src/index.ts` |
| Worker name | `day32-mcp` |
| Durable Object | class `LearnerBrain`, binding `LEARNER_BRAIN`, migration tag `v1` with `new_sqlite_classes: ["LearnerBrain"]`, named by WorkOS user id (`sub`) |
| KV | binding `OAUTH_KV` (OAuth clients, grants and tokens), namespace `day32-oauth` |
| Worker loader | binding `LOADER`, the Dynamic Workers that run `execute` scripts |
| Assets | binding `ASSETS`, the install page in `landing/`, with `run_worker_first` |
| Vars | `WORKOS_CLIENT_ID=client_01M6E5ZDQ9XBYYE28XYN7H3XTJ` (the shared AuthKit client), `MCP_RESOURCE=https://pearl.build40for40.com/mcp`, `DREAM_MODEL=claude-opus-5-5` |
| Secrets | `WORKOS_API_KEY`, and `ANTHROPIC_API_KEY` (optional, the dream pass). Both typed in `src/env.d.ts` and read as possibly unset |
| Routes | The custom domain `pearl.build40for40.com`, then `build40for40.com/day32/api`, `build40for40.com/day32/api/*`, `build40for40.com/pearl` and `build40for40.com/pearl/*` on the `build40for40.com` zone |
| Names | Connector, display and MCP `serverInfo.name` `Pearl`. The Worker name `day32-mcp`, the log event `day32_tool` and the REST realm `day32` stay |

### The MCP host

Everything on `MCP_RESOURCE`'s origin. `routeHost` in `src/hosts.ts` runs first, then the OAuth provider.

| Path | Method | Does |
| --- | --- | --- |
| `/` | `GET` or `HEAD` accepting `text/html` | The install page from `landing/` |
| `/` | anything else | Rewritten to `/mcp`, since a bare host is an easy thing to paste into ChatGPT |
| `/mcp` | | MCP over streamable HTTP, stateless, with a new server per request. Needs a token from this Worker, else `401` with the provider's `WWW-Authenticate` pointing at the resource metadata |
| `/authorize` | `GET` | The consent page for the MCP client asking |
| `/authorize` | `POST` | Approve sends `302` to WorkOS AuthKit, deny sends `302` back to the client with an error. Other methods `405` with `Allow: GET, POST` |
| `/callback` | `GET` | Back from WorkOS: a page showing the signed-in account. Other methods `405` |
| `/account` | `POST` | Continue completes the authorization and sends `302` to the client. Switch account sets the `__Host-pearl-switch` cookie and sends `302` to the WorkOS logout URL. Other methods `405` |
| `/switch-account` | `GET` | Back from the WorkOS logout: `302` straight to AuthKit's sign-in in the same authorization. Other methods `405` |
| `/token`, `/register` | `POST` | The provider's token and dynamic client registration endpoints. Client id metadata documents are on too |
| `/.well-known/oauth-authorization-server` | `GET` | The provider's authorization server metadata |
| `/.well-known/oauth-protected-resource/mcp` | `GET` | The provider's protected resource metadata, `{ resource: MCP_RESOURCE }` |
| `/.well-known/oauth-protected-resource` | `GET` | An alias for the one above, since Claude looks at the root |
| `/day32/api/*` | | The REST API, below |
| anything else | | Served from `landing/` |

Without `WORKOS_API_KEY`, the four sign-in paths answer `503` with a page saying sign-in isn't switched on yet. Sign-in pages are titled with `CONNECTOR_NAME` (`Pearl`). Token props are `McpProps`: `{ sub, client? }`.

### build40for40.com/pearl

`routeHost` handles `build40for40.com/pearl` and everything under it, so the site's usual `/<app>/` address serves Pearl's install page. Tokens are bound to the MCP host, so the app's own routes only work there.

| Path | Does |
| --- | --- |
| `/pearl` | `301` to `/pearl/`, keeping the query, so the page's relative links work |
| `/pearl/mcp`, `/pearl/authorize`, `/pearl/callback`, `/pearl/token`, `/pearl/register`, `/pearl/.well-known/*` | `301` to the same path on the MCP host |
| anything else under `/pearl/` | Rewritten onto the MCP host without the prefix, so `/pearl/` serves the install page |

Other paths on `build40for40.com`, `/day32/api` included, pass through as they are.

### The REST API

Base `/day32/api` on both `build40for40.com` and the MCP host. Every route needs `Authorization: Bearer <WorkOS access token>`; without a valid one, `401 { "error": "sign_in_required" }` with `WWW-Authenticate: Bearer realm="day32"`. Errors are `{ "error": code, ... }`.

| Method and path | 2xx response | Errors |
| --- | --- | --- |
| `GET /me` | `200 { id, summary: BrainSummary }` | |
| `DELETE /me` | `204`, after `revokeMcpGrants`, then `brain.wipe()`, then deleting the WorkOS user | `503 account_deletion_unavailable` without `WORKOS_API_KEY`, `502 account_deletion_failed` (safe to retry) |
| any other method on `/me` | | `405` with `Allow: GET, DELETE` |
| any other path | | `404 not_found` |

Logs are JSON lines with ids, counts and timings only, never what anyone said or what's in memory.

## 2. SQLite schema

`src/schema.ts` runs numbered migrations inside `transactionSync`, once per Durable Object instance, and returns the version it started from. Migration 1 holds the vault:

```sql
CREATE TABLE files (path TEXT PRIMARY KEY, body TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL);
CREATE TABLE file_versions (id INTEGER PRIMARY KEY AUTOINCREMENT, path TEXT NOT NULL,
  operation TEXT NOT NULL CHECK (operation IN ('created', 'modified')), body TEXT NOT NULL, actor TEXT NOT NULL, at TEXT NOT NULL);
CREATE INDEX file_versions_path ON file_versions (path, id);
CREATE TABLE links (src TEXT NOT NULL, dst TEXT NOT NULL, PRIMARY KEY (src, dst));
CREATE INDEX links_dst ON links (dst);
CREATE VIRTUAL TABLE recall_index USING fts5(source UNINDEXED, key UNINDEXED, ref, text, tokenize = 'porter unicode61 remove_diacritics 2');
```

| Table | Holds |
| --- | --- |
| `files` | The markdown vault, one row per page by path |
| `file_versions` | Every change to a page with the actor that made it, the newest `MAX_VERSIONS_PER_PAGE` (50) per page |
| `links` | `[[wikilinks]]` between pages, rebuilt after each page write |
| `recall_index` | An FTS5 copy of every recall document, kept in step with each write |

Migration 2 adds the learning tables. Columns holding lists or objects store JSON text that's parsed on read:

```sql
CREATE TABLE profile (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  level TEXT NOT NULL DEFAULT '',
  interests TEXT NOT NULL DEFAULT '[]',
  study TEXT,
  practice TEXT,
  styles TEXT NOT NULL DEFAULT '[]',
  active_style TEXT NOT NULL DEFAULT 'socratic-tutor',
  preferences TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL
);
CREATE TABLE goals (
  id TEXT PRIMARY KEY,
  x TEXT NOT NULL,
  y TEXT NOT NULL,
  motivation TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'done', 'dropped')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE courses (
  id TEXT PRIMARY KEY,
  goal_id TEXT NOT NULL REFERENCES goals (id),
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  colour TEXT NOT NULL DEFAULT 'clay' CHECK (colour IN ('clay', 'moss', 'indigo', 'ochre', 'plum')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'done')),
  success TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  next_action TEXT NOT NULL DEFAULT '',
  milestones TEXT NOT NULL DEFAULT '[]',
  steps TEXT NOT NULL DEFAULT '[]',
  changes TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX courses_goal ON courses (goal_id);
CREATE TABLE topics (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL REFERENCES courses (id),
  position INTEGER NOT NULL,
  name TEXT NOT NULL,
  prerequisites TEXT NOT NULL DEFAULT '[]',
  level INTEGER CHECK (level BETWEEN 0 AND 5),
  evidence TEXT NOT NULL DEFAULT '[]',
  gaps TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL
);
CREATE INDEX topics_course ON topics (course_id, position);
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  course_id TEXT,
  step_id TEXT,
  date TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('study', 'practice')),
  minutes INTEGER NOT NULL,
  summary TEXT NOT NULL,
  learner_notes TEXT NOT NULL DEFAULT '',
  topic_ids TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);
CREATE INDEX sessions_date ON sessions (date);
CREATE TABLE checks (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL,
  date TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('check', 'quiz', 'diagnostic')),
  results TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX checks_date ON checks (date);
CREATE TABLE reflections (
  id TEXT PRIMARY KEY,
  course_id TEXT,
  date TEXT NOT NULL,
  summary TEXT NOT NULL,
  learner_said TEXT NOT NULL DEFAULT '',
  requests TEXT NOT NULL DEFAULT '[]',
  limits TEXT NOT NULL DEFAULT '[]',
  next_action TEXT NOT NULL DEFAULT '',
  check_ids TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);
CREATE INDEX reflections_date ON reflections (date);
CREATE TABLE dreams (
  id TEXT PRIMARY KEY,
  reflection_id TEXT NOT NULL,
  course_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('queued', 'pending', 'confirmed', 'dismissed', 'failed', 'empty')),
  summary TEXT NOT NULL DEFAULT '',
  changes TEXT NOT NULL DEFAULT '[]',
  model TEXT NOT NULL DEFAULT '',
  attempts INTEGER NOT NULL DEFAULT 0,
  error TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX dreams_status ON dreams (status, created_at);
```


| Table | Holds |
| --- | --- |
| `profile` | One row (`id = 1`): `level`, `interests`, `study` and `practice` commitments (`{ minutes, per_week }` or NULL), `styles`, `active_style` (default `socratic-tutor`), `preferences` |
| `goals` | `id`, `x`, `y`, `motivation`, `status` (`active`, `done`, `dropped`) |
| `courses` | `id`, `goal_id`, `title`, `summary`, `colour` (`clay`, `moss`, `indigo`, `ochre`, `plum`), `status` (`active`, `paused`, `done`), `success`, `notes`, `next_action`, `milestones`, `steps` (done ones first, then upcoming by phase, each phase ending in its review), `changes` (newest last), and from migration 3 `phases`, `start_date`, `target_end_date`, `horizon_weeks`, `schedule` |
| `topics` | `id`, `course_id`, `position`, `name`, `prerequisites`, `level` (0 to 5, NULL until assessed), `evidence`, `gaps` |
| `sessions` | `id`, `course_id`, `step_id`, `date`, `kind` (`study`, `practice`), `minutes`, `summary`, `learner_notes`, `topic_ids` |
| `checks` | `id`, `course_id`, `date`, `kind` (`check`, `quiz`, `diagnostic`), `results` (per topic: asked, right, skipped, hints, gaps, notes), and from migration 3 `phase_id` (the phase a review quiz belongs to, or NULL) |
| `reflections` | `id`, `course_id`, `date`, `summary`, `learner_said`, `requests`, `limits`, `next_action`, `check_ids` |
| `dreams` | `id`, `reflection_id`, `course_id`, `status` (`queued`, `pending`, `confirmed`, `dismissed`, `failed`, `empty`), `summary`, `changes`, `model`, `attempts`, `error` |

Migration 3 gives courses phases and a timeline. Phases stay JSON on the course row beside the steps, and every course write reads the whole course, validates it, schedules it and saves it in one `UPDATE`:

```sql
ALTER TABLE courses ADD COLUMN phases TEXT NOT NULL DEFAULT '[]';
ALTER TABLE courses ADD COLUMN start_date TEXT;
ALTER TABLE courses ADD COLUMN target_end_date TEXT;
ALTER TABLE courses ADD COLUMN horizon_weeks INTEGER;
ALTER TABLE courses ADD COLUMN schedule TEXT;
ALTER TABLE checks  ADD COLUMN phase_id TEXT;
```

`sessions.kind` stays `study` or `practice`: a review is logged as study time.

Every table has `created_at` and `updated_at` timestamps where they apply. Ids are `newId(prefix)`: goal `gl`, course `co`, phase `ph`, milestone `ms`, topic `tp`, step `st`, session `se`, check `ck`, reflection `rf`, dream `dr`. Dream change ids are `c1`, `c2` and so on within one dream.

The vault keeps three kinds of page beside the model's own: `MEMORY.md` (only `remember` writes it), `LEARNER.md` (regenerated from the profile and goals on every `setProfile` and `setGoal`, so `writePage` on it is `page_protected`) and `courses/<course id>.md` (written by `createCourse`, with a `## Changes` line appended on every `updateCourse`).

New migrations go on the end of the list, never edited in place. `RECALL_INDEX_VERSION` (1) is the version whose recall index covers every source in `documents.ts`. When a migration adds a source, raise it to that migration's number, and `LearnerBrain.init` rebuilds the index once for every brain that started below it, so existing rows become searchable.

`RECALL_INDEX_VERSION` stays 1, since migrations 2 and 3 add no recall source. New recall sources plug in through `allDocuments` in `src/memory/documents.ts`.

`PHASES_VERSION` (3) is the version that gives courses phases. `prepare()` runs `migrateCoursesToPhases` once for a brain that started below it: milestones get ids, each course gets one active phase covering every topic with `success` as its exit criterion, every step is tagged with it and has the new fields filled, a 30-minute review step goes on the end, `start_date` becomes the London date of `created_at`, upcoming steps are dated, and the change log gains "Moved into phases". Reading a course fills any missing field too (`normalizePlan`), so an unmigrated row still loads.

## 3. MCP tools

Tool names, titles, descriptions, input descriptions and annotations come from `@day32/instructions`. Input schemas are the zod schemas in `src/contract.ts`, each top-level field described from the tool's `inputs`. A tool returns its text as content and, where listed, its data as `structuredContent`. A `BrainError` comes back as `{ content: [text(message)], isError: true }`. Every call logs `{ event: "day32_tool", tool, ms, error? }`, and `execute` adds `calls`, the `brain.*` methods that finished.

| Tool | Input | `readOnlyHint` | Text | `structuredContent` |
| --- | --- | --- | --- | --- |
| `open_pearl` | `openInput` `{}` | true | `openPearlText(renderSummary(s), skillRoute({ course: !!s.course, check_due: s.check_due, review_due: s.review_due !== null, pending_dreams: s.dreams.length }))`: the guide, the routed skill's body, then `## What it holds` and the summary | `{ summary: BrainSummary }` |
| `get_course` | `getCourseInput` `{ course_id? }` | true | `renderCourse(course)`, the active course by default, or `course_not_found` | `{ course: Course }` |
| `get_history` | `getHistoryInput` `{ from?, to?, course_id? }` | true | `renderHistory(history)`, the last 14 days by default, at most `MAX_HISTORY_DAYS` (366) | `{ history: History }` |
| `get_style` | `getStyleInput` `{ id? }` | true | `renderStyle(style)`: the style's skill, then its notice. The profile's active style by default, `style_not_found` for an unknown id | `{ style: { id, title, skill } }` |
| `recall` | `recallInput` `{ query }`, 2 to 200 characters | true | `renderRecall(hits)` | `{ hits: RecallHit[] }`, at most `MAX_RECALL_HITS` (6) |
| `read_wiki` | `readWikiInput` `{ path }` | true | `renderPage(page)`, or `page_not_found` as `isError` | `{ page: Page }` |
| `show_course` | `showCourseInput` `{ course_id? }` | true | `renderScreen(state)` | `ScreenState` |
| `execute` | `executeInput` `{ code }`, 1 to 20,000 characters | false, `destructiveHint` true | `renderScriptRun(run)` | none |

`skillRoute` sends a learner with no course to `plan`, one with pending dreams, a check due or a phase review due to `reflect`, and everyone else to `session`.

`show_course` carries `SCREEN_TOOL_META`: `{ ui: { resourceUri: "ui://pearl/course.html" }, "ui/resourceUri": "ui://pearl/course.html" }`. The server lists that resource, and `resources/read` returns `SCREEN_HTML`, one self-contained page, as the MCP Apps HTML mime type with `_meta.ui.prefersBorder: true`.

The screen has three tools of its own, each with `_meta.ui.visibility: ["app"]`, so hosts keep them out of the model's tool list. Each replies like `show_course`.

| Screen tool | Input | Does |
| --- | --- | --- |
| `screen_refresh` | `screenRefreshInput` `{ course_id? }` | Re-reads the screen. Read-only |
| `screen_confirm_dream` | `screenDreamInput` `{ dream_id, change_ids?, course_id? }` | `brain.confirmDream({ dream_id, change_ids })`, then re-reads the screen |
| `screen_dismiss_dream` | `screenDreamInput` | `brain.dismissDream(...)`, then re-reads the screen |

`ScreenState` is `{ today, course, today_step, style, dreams, review_due, week }`, from `brain.screen(course_id)`. The screen draws a phase timeline with each review as a checkpoint (passed, due, extended and the quiz score), expandable session cards and a dated strip of the coming week.

### execute

`execute` takes an async arrow function in plain JavaScript. `src/mcp/api.ts` runs it with `DynamicWorkerExecutor` from `@cloudflare/codemode` through the `LOADER` binding, in a fresh isolate with no network, no env and a 30 second timeout. The only thing in scope is `brain`, whose methods are host functions bound to the signed-in person's `LearnerBrain`, so a script can't name another person, see the WorkOS id or reach a secret.

Each `brain.<method>(input)` takes one object, checks it against the contract schema, calls the `LearnerBrain` RPC method and resolves to its result. Bad input or a `BrainError` throws `brain.<method>: <message>`. Each call is its own transaction, so a script that throws keeps what the calls before it saved.

The tool's description is `executeToolDescription(API_TYPES)`: how to write a script, an example, then TypeScript declarations generated from each method's described input schema.

It replies with the returned value as compact JSON (a string as it is, `Done.` for nothing), cut down when it's large, then `Logs:` and the `console` lines. On an error it's `isError: true` with `Error: <message>`, then which `brain.*` calls finished before it, or that nothing ran before it.

| Method | Input | Resolves to | Writes |
| --- | --- | --- | --- |
| `brain.recall` | `recallInput` `{ query }` | `RecallHit[]` | no |
| `brain.readPage` | `readPageInput` `{ path }` | `Page` | no |
| `brain.setProfile` | `setProfileInput`: at least one of `level`, `interests`, `study`, `practice`, `styles`, `active_style`, `preferences` | `Profile` | `profile`, `LEARNER.md` |
| `brain.setGoal` | `setGoalInput`: `{ x, y, motivation? }` to create, `{ id, ...changes }` to update | `Goal` | `goals`, `LEARNER.md` |
| `brain.createCourse` | `createCourseInput`: `goal_id?`, `title`, `summary`, `colour`, `success`, `notes?`, `next_action`, `milestones`, `topics`, and either `phases` or `steps`, which Pearl puts in one phase with a review. Also `start_date?`, `horizon_weeks?` (the last phase's week when phases are sent), `schedule?`, `allow_overrun?`, `source_text?` | `Course` | `courses`, `topics`, the course page, `courses/<id>-source.md` |
| `brain.updateCourse` | `updateCourseInput`: `id`, `reason` and at least one change. `steps` replaces the upcoming steps of each phase it touches, so a phase's list names its review by id, `phases` changes only the phases it names, `remove_step_ids` drops upcoming steps. Also `start_date?`, `horizon_weeks?`, `schedule?`, `allow_overrun?`, `source_text?` | `Course` | `courses`, `topics`, the course page, `courses/<id>-source.md` |
| `brain.previewCourse` | `previewCourseInput`, `createCourseInput` plus `study?` and `practice?` for time not saved yet. Needs no saved goal | `{ course: Course, fit: FitReport }` | no |
| `brain.importPlan` | `importPlanInput` `{ source_text, draft, apparent_goal, goal_id?, goal?, course_id?, mode: "new_course" \| "merge", study?, practice? }`, `draft` in `createCourseInput`'s shape without the rolling-wave rule, `goal` an unsaved goal to compare with | `ImportResult`, its draft carrying `source_text` | no |
| `brain.expandPhase` | `expandPhaseInput` `{ course_id, phase_id, steps, allow_overrun? }` | `Course` | `courses`, the course page |
| `brain.closePhase` | `closePhaseInput` `{ course_id?, phase_id, outcome: "passed" \| "extended" \| "moved_on", check_id?, reflection_id?, catch_up?, gaps?, minutes? }` | `{ course: Course, phase: Phase, session: Session }` | `courses`, `sessions`, the course page |
| `brain.setLevel` | `setLevelInput` `{ topic_id, level, check_ids, evidence }` | `Topic` | `topics` |
| `brain.logSession` | `logSessionInput` `{ course_id?, step_id?, date?, kind, minutes, summary, learner_notes?, topic_ids? }` | `Session` | `sessions`, the step's `done_on` and `scheduled_date` |
| `brain.recordCheck` | `recordCheckInput` `{ course_id?, date?, kind, results, phase_id? }` | `Check` | `checks` |
| `brain.reflect` | `reflectInput` `{ course_id?, summary, learner_said?, requests?, limits?, next_action?, check_ids? }` | `{ reflection, created, dream: "scheduled" \| "unavailable" \| "not_scheduled" }` | `reflections`, `dreams`, the alarm |
| `brain.confirmDream` | `confirmDreamInput` `{ dream_id, change_ids? }`, every pending change when omitted | `DreamDecision` | whatever each accepted change touches, and `dreams` |
| `brain.dismissDream` | `dismissDreamInput`, the same shape | `DreamDecision` | `dreams` |
| `brain.remember` | `rememberInput` `{ fact }`, 3 to 300 characters | `{ saved: boolean }` | `MEMORY.md` |
| `brain.writePage` | `writePageInput` `{ path, body }`, a non-blank body up to `MAX_PAGE_CHARS` (20,000) | `{ path, created }` | the page |

The learning writes behave like this:

- **Defaults:** "the active course" is the newest updated course with status `active`. `createCourse` uses the newest active goal when `goal_id` is left out, `logSession` and `reflect` the active course or none, and `recordCheck` the active course.
- **Courses:** a non-done course for the same goal with the same title is `course_exists`. An update keeps done steps and refuses to drop or un-done a done milestone (`completed_work`). A topic patch with an `id` never touches its level, and one without an `id` adds a topic. Every update adds `{ date, reason }` to `changes` and to the course page.
- **Levels:** `setLevel` needs at least `MIN_LEVEL_CHECKS` (2) distinct checks on the topic's course, each with a result for that topic that asked at least one question, else `not_enough_evidence`.
- **Sessions:** a date can't be in the future. Logging a step that's already done returns the session that did it and writes nothing.
- **Reflections:** a second reflection on the same course and day returns the first with `created: false` and schedules nothing.
- **Weekly check:** `check_due` is true when there's an active course and at least `CHECK_INTERVAL_DAYS` (7) have passed since its last reflection, or since it was created.
- **Phases:** a new course defines every phase up front and writes out the steps of only the first two. Later phases hold `planned` and their review step. Caps are `MAX_STEPS_PER_PHASE` (40), `MAX_PHASES` (16) and `MAX_COURSE_STEPS` (300). Phases are listed in order with no overlapping weeks and end by `horizon_weeks` when it's set. An outline's parts add up to its step's minutes, else `invalid_input`.
- **Reviews:** every open phase ends in exactly one required review step, `DEFAULT_REVIEW_MINUTES` (30, allowed 15 to 90) of study, with a quiz on every topic in the phase and `PASS_RULE` `{ min_percent: 70, every_topic: true }`. `createCourse`, `updateCourse`, `expandPhase` and `importPlan` add a missing one and move a misplaced one to the end. Removing one (through `remove_step_ids`, changing its kind, or dropping it while its phase stays) is `review_required`.
- **The gate:** starting phase N needs phase N-1's review logged as passed or moved on, else its steps are `phase_locked`. Writing out phase N needs phase N-1 to have started. Passing phase N's review starts N+1 and opens N+2 for writing out.
- **Closing a phase:** `passed` needs a quiz recorded with that `phase_id` covering every phase topic and meeting the pass rule, and a `reflection_id`, else `invalid_input`. `extended` adds `catch_up` steps and a fresh review at the end of the phase and pushes later phases back. `moved_on` records the choice and `carried_gaps`. Each marks the review step done and writes a study session. Steps left undone in a phase that passed or was moved on from stay in the course as a record, undated: they take no room in the schedule, push no phase back and need no time in the fit. They can still be logged. `logSession` refuses a review step (use `closePhase`) and a step in a locked phase.
- **Scheduling:** every write dates the upcoming steps from max(`start_date`, today) over the schedule's days, one sitting a day per kind of the profile's minutes, packing steps into a sitting while they fit. Steps keep their order and none is dated before the one ahead of it. A review is study time but may sit on a practice day. A step is dated the day it's logged, and done steps are never touched after that. No phase starts before its agreed first week, and one that overruns its agreed last week pushes every later phase back. Weeks are worked out from the agreed ones on every write, so a pushed phase returns once the one before catches up. A closed phase counts as running over only for work done past its weeks, not for a review logged late. `fit.per_week` counts minutes in the weeks the sessions are dated, planned sessions included. Without a schedule the profile's sittings a week are spread across the week. Dates are Europe/London `YYYY-MM-DD`.
- **Topics:** every phase covers at least one course topic, named in `topics` or through its steps' topics, since its review quizzes them, else `invalid_input`.
- **Source plans:** `source_text` on `createCourse` or `updateCourse` keeps the plan the learner brought on `courses/<id>-source.md`, a later one added below, so later phases are written out from it.
- **Fit:** a course with a `horizon_weeks` is time-bound. Courses saved before phases have none, so they never become unfit. A plan whose upcoming minutes, reviews and unexpanded phases' planned minutes included, need more study or practice time than the learner committed between max(`start_date`, today) and the end of its last week, or whose schedule runs past that end because its phases' weeks can't hold their sessions, is refused with `plan_does_not_fit`, naming the shortfall in minutes and weeks, unless `allow_overrun: true` after the learner agreed. Nothing is ever dropped to make it fit. `extra_weeks_needed` is the weeks of their time the shortfall needs, or with no shortfall, the weeks the schedule runs past the end. `overloaded_weeks` names weeks up to the end that hold more minutes of a kind than committed that week, such as a step longer than a sitting, without making the plan unfit. A change to a plan that already doesn't fit is refused only when it leaves it further short or running later. An agreed overrun or an extended phase stretches `horizon_weeks` to the end of the rescheduled phases. `updateCourse` refuses only the phases it places past the horizon.
- **Levels and phases:** a phase quiz is one check towards `setLevel`'s two, and passing a phase never sets a level.
- **Due flags:** `review_due` is a phase review when the next step is the current phase's review, the weekly check, or `both` as one sitting when both are due, with `check_due` false since the review covers it. A due weekly check waits in `check_waits`, with `check_due` false, while the phase review is dated later the same ISO week with sessions before it. `expansion_due` is the first unexpanded phase when it starts within 7 days and its gate is open. `week` lists the next 7 days and their steps, anything overdue showing today. `skillRoute` sends a review step to `reflect`.

### Courses, phases and steps

```ts
interface Milestone { id: string; title: string; done: boolean }
interface Step {
  id: string; phase_id: string; title: string; kind: "study" | "practice" | "review"; minutes: number; topic: string; detail: string; done_on: string | null;
  objectives: string[]; outline: { label: string; minutes: number; kind: "concept" | "example" | "exercise" | "check" | "reading" }[];
  resources: { title: string; author?: string; url?: string; kind: "paper" | "docs" | "book" | "article" | "video" | "course" | "tool" | "other" }[];
  output: string; check_question: string; checklist: string[]; scheduled_date: string | null;
  quiz?: { topic_ids: string[]; question_count: number; pass_rule: { min_percent: number; every_topic: boolean } }; // review steps only
  required?: true;                                                                                                   // review steps only
}
interface Phase {
  id: string; title: string; purpose: string; week_start: number; week_end: number; exit_criteria: string[]; topic_ids: string[];
  agreed_weeks: { start: number; end: number }; // week_start and week_end move later while an earlier phase runs over, never before these
  milestone_id: string | null; review_step_id: string; description: string;
  planned: { study_sessions: number; practice_sessions: number; minutes: number } | null; // set while unexpanded
  status: "planned" | "active" | "in_review" | "passed" | "extended" | "moved_on";
  reviews: { date: string; outcome: "passed" | "extended" | "moved_on"; check_id: string | null; reflection_id: string | null; score: number | null; gaps: string[] }[];
  carried_gaps: string[];
}
// Course adds: phases: Phase[]; start_date: string; target_end_date: string | null; horizon_weeks: number | null;
//   schedule: { study_days: Weekday[]; practice_days: Weekday[] } | null, with Weekday "Mon" to "Sun".
interface FitReport {
  fits: boolean; study: { needed: number; available: number }; practice: { needed: number; available: number };
  shortfall_minutes: number; extra_weeks_needed: number | null; overloaded_weeks: number[]; per_week: { week: number; study_minutes: number; practice_minutes: number }[];
}
interface ImportResult {
  draft: CreateCourseInput; goal_check: { active_goal: Goal | null; apparent_goal: string; differs: boolean; needs_choice: boolean };
  fit: FitReport; flags: { phase_index: number; step_index: number; title: string; issue: "too_big" | "too_small"; message: string }[];
  merge: {
    course_id: string;
    phases_added: { title: string; week_start: number; week_end: number; written_out: boolean; steps: string[] }[];
    steps_added: { phase_id: string; phase_title: string; title: string; kind: "study" | "practice" | "review"; written_out: boolean }[];
    topics_added: string[];
  } | null; // null for mode new_course
}
```

Weeks count from `start_date`, week 1 first. `importPlan` makes no model call: the chat model structures the source into `draft` and `apparent_goal`, fetching any link itself, and the server validates, adds missing reviews, schedules, checks the fit, compares the goals and flags checklist items far bigger or smaller than one session. The returned `draft` is ready for `createCourse`: every phase ends in its review and phases after the first two hold `planned` sessions, their session titles kept in `description`. `goal_check.differs` compares key words of `apparent_goal` and the goal's `y` (`GOAL_MATCH_SHARE`, 0.5, of the shorter's words in common), against `goal_id`, else the merged course's goal, else the newest active goal; `needs_choice` follows `differs`. A work step is flagged `too_big` at `TOO_BIG_SITTINGS` (2) or more of the learner's sittings for its kind, or with more than one checklist item and under `MIN_MINUTES_PER_ITEM` (10) minutes each, and `too_small` at `TOO_SMALL_SITTINGS` (0.25) of a sitting or less, assuming `DEFAULT_SITTING_MINUTES` (30) without a commitment. With `mode: "merge"` a phase whose title matches an open phase of the course adds its new steps there, the rest go after the course's last phase, and `fit` is for the merged course. A dream may still propose `course.steps` (upcoming, phase-tagged), confirmed through `updateCourse` so the review rules and scheduling apply. Phases and dates aren't proposable.

### The dream pass

`brain.reflect` is the only write that starts it, and only the `reflect` skill calls it. Without `ANTHROPIC_API_KEY` it answers `dream: "unavailable"` and writes no dream. Otherwise it queues a dream and sets the Durable Object alarm `DREAM_DELAY_MS` (60 seconds) out, unless an earlier alarm is already set.

The alarm runs `runDreams` from `src/dream.ts`, which never throws. For each queued dream it gathers the reflection, recent sessions and checks, the profile, goals, course and vault, and makes one call to `dreamModel(env)`. The model answers `{ summary, changes: [{ area, target, field, proposed_json, reason, evidence }] }`. The request is `DREAM_PROMPT` as the system prompt, the gathered input as one user message, `DREAM_MAX_TOKENS` (32,000) the `dreamOutput` JSON schema as the output format and `effort: "high"`, with no tools. `proposed_json` is the whole proposed value, JSON encoded, and `target` is `""` for profile and memory. `toProposal` decodes each change and keeps it only if `parseProposedChange` accepts it against `DREAM_FIELDS` and it would change something: profile fields, a goal's `x`, `y` and `motivation`, a course's text, milestones, steps and `new_topic`, a topic's `name`, `prerequisites` and `gaps`, and a memory `fact`. Levels are never proposable. A target must carry its area's id prefix (`gl_`, `co_`, `tp_`), and `reason` is 3 to 500 characters. At most `MAX_DREAM_CHANGES` (20) are kept. `saveProposal` stores the kept changes with their current values as `pending`, or the dream as `empty` with none.

One alarm runs up to `DREAMS_PER_ALARM` (3) dreams that are due: a first attempt `DREAM_DELAY_MS` after it was queued, a retry `DREAM_RETRY_MINUTES` (1, 5, then 30 minutes) after its last failure, so a dream is tried at most four times. Only a connection error and HTTP 408, 409, 429 and 5xx are retried. A refusal, an answer cut off at `max_tokens`, output that isn't JSON or doesn't match the schema, a missing reflection (`reflection_missing`) or no key (`no_key`) is final. `failDream` counts each attempt and marks the last one `failed`, with the error code and none of the text. The alarm is re-armed at the earliest due time while queued dreams remain.

A saved proposal (`Dream`, status `pending`) looks like this:

```json
{
  "id": "dr_0a1b2c3d4e", "reflection_id": "rf_0a1b2c3d4e", "course_id": "co_0a1b2c3d4e", "status": "pending",
  "summary": "Fake summary to the learner.", "model": "claude-opus-5-5", "attempts": 0, "error": "",
  "changes": [
    { "id": "c1", "area": "course", "target": "co_0a1b2c3d4e", "field": "next_action", "current": "Fake old action", "proposed": "Fake new action", "reason": "Fake reason.", "evidence": "Fake evidence.", "state": "pending" },
    { "id": "c2", "area": "memory", "target": null, "field": "fact", "current": null, "proposed": "Fake fact", "reason": "Fake reason.", "evidence": "", "state": "pending" }
  ],
  "created_at": "2026-12-15T14:05:00.000Z", "updated_at": "2026-12-15T14:06:10.000Z"
}
```

A change's `state` is `pending`, `accepted` or `dismissed`.

Nothing changes until the learner decides. `confirmDream` re-reads each selected change's current value first and refuses with `dream_stale` if any differ, a value that was unset (null) when proposed included. Only `course.new_topic` and `memory.fact` skip this, since they replace nothing. It then applies them in one transaction through the same write functions (`updateCourse` with the reason `Accepted from a dream: <reason>`), rolling back all of them if one fails. `learning/dreams.ts` signals that rollback by throwing `DreamRollback`, which carries the `BrainError`, and `LearnerBrain.confirmDream` catches it outside `transactionSync`. A dream becomes `confirmed` once no change is pending and at least one was accepted, else `dismissed`.

A page path matches `PAGE_PATH`: up to four folders, each name of letters, digits, `-` and `_`, ending `.md`, at most `MAX_PATH_CHARS` (120) characters. No dots in a name, so no `..`.

`brain.remember` appends `- <fact> (remembered YYYY-MM-DD)` under `## Remembered` in `MEMORY.md`, unless the same fact (case-insensitive) is already there, when `saved` is false. `brain.writePage` upserts, versions and indexes the page, rebuilds links, and does nothing when the body is unchanged.

### BrainError

| Code | Status | When |
| --- | --- | --- |
| `invalid_input` | 400 | A page body over `MAX_PAGE_CHARS`, a future session date, or a history range that's backwards or longer than `MAX_HISTORY_DAYS` |
| `page_not_found` | 404 | `readPage` or `read_wiki` on a path with no page |
| `page_protected` | 400 | `writePage` on `MEMORY.md` or `LEARNER.md` |
| `vault_full` | 400 | A new page past `MAX_PAGES` (200) |
| `goal_not_found` | 404 | An unknown goal id, or `createCourse` with no active goal |
| `course_not_found` | 404 | An unknown course id, or no active course where one is needed |
| `course_exists` | 409 | `createCourse` with the title of a non-done course for the same goal |
| `topic_not_found` | 404 | A topic id that isn't in the course |
| `step_not_found` | 404 | A step id that isn't in the course |
| `check_not_found` | 404 | `setLevel` naming a check that doesn't exist |
| `not_enough_evidence` | 400 | `setLevel` without two checks on that topic |
| `completed_work` | 409 | `updateCourse` dropping or un-doing a done milestone |
| `dream_not_found` | 404 | An unknown dream id |
| `dream_not_pending` | 409 | Confirming or dismissing a dream that isn't `pending` |
| `change_not_found` | 404 | A change id that isn't pending in that dream |
| `dream_stale` | 409 | A change whose current value moved since it was proposed |
| `style_not_found` | 404 | `get_style` with an unknown id |
| `plan_does_not_fit` | 400 | A course write whose plan needs more time than the learner committed, without `allow_overrun` |
| `review_required` | 409 | `updateCourse` removing a phase's review step |
| `phase_locked` | 409 | Logging or expanding a step in a phase whose gate is closed |

`BRAIN_ERROR_STATUS` maps each code to its status, and `brainErrorResponse` turns one into `{ error, message }` for the REST API.

## 4. Modules and signatures

All Worker paths are under `workers/mcp/`. Imports inside the Worker are relative with no extension, and the instructions package imports with `.ts` extensions. Each `foo.ts` has its tests in a colocated `foo.test.ts`.

| Module | Holds |
| --- | --- |
| `src/index.ts` | `LearnerBrain` re-export, the OAuth provider, the install page and the REST API |
| `src/hosts.ts` | `routeHost`, `wantsPage`, `isInstallPage` |
| `src/http.ts` | Responses, errors and input parsing |
| `src/workos.ts` | WorkOS token checks, code exchange and user deletion |
| `src/ids.ts`, `src/time.ts` | Ids, and Europe/London dates and times |
| `src/mcp/signin.ts` | The consent, callback, account and switch-account pages |
| `src/brain.ts` | `LearnerBrain` and `brainFor` |
| `src/schema.ts` | Migrations |
| `src/memory/*` | Wikilinks, documents, FTS recall, the vault, `remember`, pages, the summary and the screen state |
| `src/learning/*` | Profile, goals, courses, topics, sessions, checks, reflections, history, dreams and their renderers |
| `src/dream.ts`, `src/claude.ts` | Scheduling and running the dream pass, and the Anthropic client |
| `src/contract.ts` | Zod inputs, shared types, `DREAM_FIELDS` and `BrainError` |
| `src/mcp/api.ts` | The `brain.*` API and the script runner |
| `src/mcp/server.ts` | The MCP server and handler |
| `src/mcp/screen.ts`, `screen/*`, `scripts/build-screen.mjs` | The screen, its resource and tools, and its build |
| `src/testing.ts` | Test helpers, with no test file of its own |
| `instructions/src/index.ts`, `instructions/src/skill.ts` | Tool wording, the guide, the skills, the learning styles and the skill generator |

### instructions/src/index.ts

```ts
export const CONNECTOR_NAME = "Pearl";
export const TOOL_NAMES = { open: "open_pearl", getCourse: "get_course", getHistory: "get_history", getStyle: "get_style", recall: "recall", readWiki: "read_wiki", showCourse: "show_course", execute: "execute" } as const;
export const SCREEN_TOOL_NAMES = { refresh: "screen_refresh", confirmDream: "screen_confirm_dream", dismissDream: "screen_dismiss_dream" } as const;
export const API_NAMES; // recall, readPage, setProfile, setGoal, createCourse, updateCourse, previewCourse, importPlan, expandPhase, closePhase, setLevel, logSession, recordCheck, reflect, confirmDream, dismissDream, remember, writePage, each value equal to its key
export type ApiName = (typeof API_NAMES)[keyof typeof API_NAMES];
export const NEVER_STORE: string;

export interface ToolAnnotations { readOnlyHint: boolean; destructiveHint: boolean; idempotentHint: boolean; openWorldHint: boolean }
export interface ToolWording { name: string; title: string; description: string; inputs: Record<string, string>; annotations: ToolAnnotations }
export interface MethodWording { name: ApiName; description: string; returns: string; inputs: Record<string, string> }

export const OPEN_TOOL, GET_COURSE_TOOL, GET_HISTORY_TOOL, GET_STYLE_TOOL, RECALL_TOOL, READ_WIKI_TOOL, SHOW_COURSE_TOOL, EXECUTE_TOOL: ToolWording;
export const TOOLS: readonly ToolWording[];        // those 8, in that order
export const SCREEN_TOOLS: readonly ToolWording[]; // refresh, confirm, dismiss
export const RECALL_METHOD, READ_PAGE_METHOD, SET_PROFILE_METHOD, SET_GOAL_METHOD, CREATE_COURSE_METHOD, UPDATE_COURSE_METHOD, PREVIEW_COURSE_METHOD, IMPORT_PLAN_METHOD, EXPAND_PHASE_METHOD, CLOSE_PHASE_METHOD, SET_LEVEL_METHOD, LOG_SESSION_METHOD, RECORD_CHECK_METHOD, REFLECT_METHOD, CONFIRM_DREAM_METHOD, DISMISS_DREAM_METHOD, REMEMBER_METHOD, WRITE_PAGE_METHOD: MethodWording;
export const BRAIN_API: readonly MethodWording[];  // 18, in API_NAMES order

export function executeToolDescription(types: string): string;
export const SERVER_INSTRUCTIONS: string;          // the first 512 characters stand alone and name open_pearl
export const OPEN_GUIDE: string;
export type SkillName = "plan" | "session" | "reflect";
export interface SkillText { name: string; description: string; body: string }
export const PLAN_SKILL: SkillText;
export const SESSION_SKILL: SkillText;
export const REFLECT_SKILL: SkillText;
export function skillRoute(state: { course: boolean; check_due: boolean; review_due: boolean; pending_dreams: number }): SkillName;
export function openPearlText(summary: string, route: SkillName): string;

export interface LearningStyle { id: string; title: string; description: string; skill: string; notice: string }
export const DEFAULT_STYLE_ID = "socratic-tutor";
export const STYLES: readonly LearningStyle[];
export function findStyle(id: string): LearningStyle | undefined;
```

Every `inputs` has exactly the top-level keys of its zod schema. `instructions/src/skill.ts` exports `SKILLS_DIR` (the absolute path to `plugin/skills`) and `renderSkills(drafts?): Map<string, string>`, keyed by path under it: `plan/SKILL.md`, `session/SKILL.md`, `reflect/SKILL.md`, `socratic-tutor/SKILL.md` and `socratic-tutor/LICENSE`. The `plan` and `reflect` skill text is copied word for word from `docs/learning-design/plan/SKILL.md` and `docs/learning-design/reflect/SKILL.md` into `instructions/src/drafts.ts`, with `open_day32` changed to `open_pearl`, by the same `skill` script (`readDraft`, `renderDrafts`, `DRAFTS_PATH`). `skills.ts` also exports `skillMarkdown` and `parseSkill`.

### src/contract.ts

```ts
export const MAX_PAGE_CHARS = 20_000;
export const MAX_PATH_CHARS = 120;
export const PAGE_PATH = /^(?:[A-Za-z0-9][A-Za-z0-9_-]*\/){0,4}[A-Za-z0-9][A-Za-z0-9_-]*\.md$/;

export const pagePath: z.ZodString;
export const openInput: z.ZodObject;          // {}
export const recallInput: z.ZodObject;        // { query: 2 to 200 chars }
export const readWikiInput: z.ZodObject;      // { path: pagePath }
export const readPageInput: z.ZodObject;      // readWikiInput
export const rememberInput: z.ZodObject;      // { fact: 3 to 300 chars }
export const writePageInput: z.ZodObject;     // { path: pagePath, body: non-blank, up to MAX_PAGE_CHARS }
export const executeInput: z.ZodObject;       // { code: 1 to 20,000 chars }

export const COURSE_COLOURS = ["clay", "moss", "indigo", "ochre", "plum"] as const;
export const MAX_LEVEL = 5;
export const MIN_LEVEL_CHECKS = 2;
export const MAX_HISTORY_DAYS = 366;
// Tool inputs: getCourseInput, getHistoryInput, getStyleInput, showCourseInput, screenRefreshInput, screenDreamInput.
// brain.* inputs: setProfileInput, setGoalInput, createCourseInput, previewCourseInput, updateCourseInput, expandPhaseInput,
// closePhaseInput, importPlanInput (its draft is courseDraftInput), setLevelInput, logSessionInput, recordCheckInput,
// reflectInput, confirmDreamInput, dismissDreamInput. Parts: stepInput, phaseInput, phasePatch, milestoneInput, scheduleInput.
// No input schema carries a .transform.
// Types: Profile, Goal, Course, CourseLine, Milestone, Phase, PhaseReview, PhasePlanned, Step, OutlinePart, Resource, Quiz,
// Schedule, Topic, Session, Check, CheckResult, Reflection, History, FitReport, PreviewResult, ImportResult, GoalCheck,
// ImportFlag, ClosePhaseResult, ReviewDue, ExpansionDue, WeekDay, ReflectResult, Dream, DreamChange, ProposedChange,
// DreamProposal, DreamDecision, StyleRef.
export const MAX_PHASES = 16;
export const MAX_STEPS_PER_PHASE = 40;
export const MAX_COURSE_STEPS = 300;
export const MAX_HORIZON_WEEKS = 104;
export const DEFAULT_REVIEW_MINUTES = 30; // MIN_REVIEW_MINUTES 15, MAX_REVIEW_MINUTES 90
export const PASS_RULE = { min_percent: 70, every_topic: true };
export function outlineProblem(minutes: number, outline?: { minutes: number }[]): string | null;
export const DREAM_AREAS = ["profile", "goal", "course", "topic", "memory"] as const;
export const DREAM_FIELDS; // per area, the fields a dream may propose and the schema each value must pass
export function parseProposedChange(raw: unknown): ProposedChange | null;
export type DreamScheduling = "scheduled" | "unavailable" | "not_scheduled";
export interface ReflectResult { reflection: Reflection; created: boolean; dream: DreamScheduling }
export interface ProposedChange { area: DreamArea; target: string | null; field: string; proposed: unknown; reason: string; evidence: string }
export interface DreamProposal { summary: string; changes: ProposedChange[] }
export interface DreamChange extends ProposedChange { id: string; current: unknown; state: "pending" | "accepted" | "dismissed" }
export type DreamStatus = "queued" | "pending" | "confirmed" | "dismissed" | "failed" | "empty";
export interface Dream { id: string; reflection_id: string; course_id: string | null; status: DreamStatus; summary: string; changes: DreamChange[]; model: string; attempts: number; error: string; created_at: string; updated_at: string }
export interface DreamDecision { dream: Dream; applied: string[]; dismissed: string[]; remaining: string[] }

export interface RecallHit { source: "page"; ref: string; text: string }
export interface PageSummary { path: string; title: string; summary: string; updated_at: string }
export interface Page extends PageSummary { body: string; links: string[]; linked_from: string[] }
export interface PageVersion { id: number; path: string; operation: "created" | "modified"; actor: string; at: string }
export interface RememberResult { saved: boolean; line: string }
export interface WritePageResult { path: string; created: boolean }
export interface BrainSummary {
  today: string; time: string; page_count: number; pages: PageSummary[]; remembered: string[];
  profile: Profile | null; goal: Goal | null; course: Course | null; courses: CourseLine[]; today_step: Step | null;
  style: StyleRef; check_due: boolean; check_waits: CheckWaits | null; review_due: ReviewDue | null; expansion_due: ExpansionDue | null; week: WeekDay[];
  last_reflection: string | null; dreams: Dream[]; dream_queued: boolean;
}
export interface ReviewDue { kind: "phase" | "weekly" | "both"; phase_id: string | null; step_id: string | null; date: string }
export interface CheckWaits { phase_id: string; step_id: string; date: string }
export interface ExpansionDue { phase_id: string; starts: string }
export interface WeekDay { date: string; steps: Step[] }
export interface ScreenState { today: string; course: Course | null; today_step: Step | null; style: StyleRef; dreams: Dream[]; review_due: ReviewDue | null; week: WeekDay[] }
export interface ToolReply { text: string; data?: object }

export type BrainErrorCode = "invalid_input" | "page_not_found" | "page_protected" | "vault_full" | "goal_not_found" | "course_not_found" | "course_exists" | "topic_not_found" | "step_not_found" | "check_not_found" | "not_enough_evidence" | "completed_work" | "dream_not_found" | "dream_not_pending" | "change_not_found" | "dream_stale" | "style_not_found" | "plan_does_not_fit" | "review_required" | "phase_locked";
export const BRAIN_ERROR_STATUS: Record<BrainErrorCode, number>;
export interface BrainError { error: BrainErrorCode; message: string }
export function brainError(error: BrainErrorCode, message: string): BrainError;
export function isBrainError(value: unknown): value is BrainError;
export type Rpc<T>; // a Durable Object stub typed from the class
```

`BrainSummary` has `today` (`YYYY-MM-DD`) and `time` (`HH:MM`) in Europe/London, `pages` newest first and at most `MAX_SUMMARY_PAGES` (50), and `remembered` as plain lines, newest last and at most `MAX_SUMMARY_REMEMBERED` (40).

### Auth modules

```ts
// src/time.ts
export const TIME_ZONE = "Europe/London";
export function londonDate(at: Date | string): string;
export function londonTime(at: Date | string): string;
export function longDay(date: string): string;  // "Tuesday 15 December 2026"
export function shortDay(date: string): string; // "Tue 15 Dec"
export function isDate(value: string): boolean;
export function addDays(date: string, days: number): string;
export function mondayIndex(date: string): number; // 0 Monday to 6 Sunday

// src/ids.ts
export const ID_PATTERN: RegExp; // /^[a-z]{2}_[a-z0-9]{10}$/
export function newId(prefix: string): string;
export function isId(value: string): boolean;

// src/http.ts
export const BASE_PATH = "/day32/api";
export function isApiPath(pathname: string): boolean;
export function json(body: unknown, status?: number, headers?: HeadersInit): Response;
export function error(status: number, code: string, extra?: Record<string, unknown>, headers?: HeadersInit): Response;
export class HttpError extends Error { constructor(status: number, code: string, extra?: Record<string, unknown>); toResponse(): Response }
export function readJson(request: Request, maxBytes: number): Promise<unknown>;
export function isPlainObject(value: unknown): value is Record<string, unknown>;
export function parseInput<S extends z.ZodType>(schema: S, input: unknown): z.infer<S>;
export function brainErrorResponse(e: BrainError): Response;
export function methodNotAllowed(allow: string): Response;

// src/hosts.ts
export const PROTECTED_RESOURCE_METADATA = "/.well-known/oauth-protected-resource";
export function wantsPage(request: Request): boolean;
export function routeHost(request: Request, mcpResource: string): Request | Response; // a Response is a redirect under build40for40.com/pearl
export function isInstallPage(url: URL, mcpResource: string): boolean;

// src/workos.ts
export function authenticate(request: Request, clientId: string): Promise<string | null>;
export function deleteWorkosUser(userId: string, apiKey: string): Promise<boolean>;
export interface WorkosSignIn { userId: string; email?: string; sessionId: string }
export function exchangeWorkosCode(code: string, clientId: string, apiKey: string): Promise<WorkosSignIn | null>;
// plus workosIssuer, workosJwksUrl, workosUserUrl, workosAuthenticateUrl, workosLogoutUrl, workosAuthorizeUrl

// src/mcp/signin.ts
export const AUTHORIZE_PATH = "/authorize";
export const CALLBACK_PATH = "/callback";
export const ACCOUNT_PATH = "/account";
export const SWITCH_ACCOUNT_PATH = "/switch-account";
export type SignInEnv = Env & { OAUTH_PROVIDER: OAuthHelpers };
export interface McpProps extends Record<string, unknown> { sub: string; client?: string }
export function signIn(request: Request, env: SignInEnv): Promise<Response | null>;
export function revokeMcpGrants(oauth: OAuthHelpers, userId: string): Promise<void>;
```

### Brain modules

```ts
// src/brain.ts
export function prepare(sql: SqlStorage, now: string, recallIndexVersion?: number, phasesVersion?: number): void;
export class LearnerBrain extends DurableObject<Env> {
  get sql(): SqlStorage;
  init(): void;
  wipe(): Promise<void>;
  alarm(): Promise<void>; // runs the dream pass
  summary(): BrainSummary;
  profile(): Profile | null;
  getCourse(courseId?: string): Course | BrainError;
  history(input: GetHistoryInput): History | BrainError;
  screen(courseId?: string): ScreenState | BrainError;
  recall(query: string): RecallHit[];
  readPage(path: string): Page | BrainError;
  setProfile(input: SetProfileInput): Profile;
  setGoal(input: SetGoalInput): Goal | BrainError;
  createCourse(input: CreateCourseInput): Course | BrainError;
  updateCourse(input: UpdateCourseInput): Course | BrainError;
  previewCourse(input: PreviewCourseInput): PreviewResult | BrainError;
  importPlan(input: ImportPlanInput): ImportResult | BrainError;
  expandPhase(input: ExpandPhaseInput): Course | BrainError;
  closePhase(input: ClosePhaseInput): ClosePhaseResult | BrainError;
  setLevel(input: SetLevelInput): Topic | BrainError;
  logSession(input: LogSessionInput): Session | BrainError;
  recordCheck(input: RecordCheckInput): Check | BrainError;
  reflect(input: ReflectInput): Promise<ReflectResult | BrainError>;
  confirmDream(input: ConfirmDreamInput): DreamDecision | BrainError;
  dismissDream(input: DismissDreamInput): DreamDecision | BrainError;
  remember(fact: string): RememberResult;
  writePage(input: WritePageInput): WritePageResult | BrainError;
}
export type Brain = Rpc<LearnerBrain>;
export function brainFor(env: Pick<Env, "LEARNER_BRAIN">, userId: string): Brain;

// src/schema.ts
export const SCHEMA_VERSION: number;
export const RECALL_INDEX_VERSION: number;
export const PHASES_VERSION: number;
export function migrate(sql: SqlStorage, now: string, to?: number): number;

// src/memory/wikilinks.ts
export function resolveLink(target: string): string | null;
export function parseWikilinks(body: string): string[];
export function wikilink(path: string, label?: string): string;

// src/memory/documents.ts
export interface RecallDocument { source: RecallHit["source"]; key: string; ref: string; text: string }
export function allDocuments(sql: SqlStorage): RecallDocument[];

// src/memory/recall-fts.ts
export interface ScoredHit extends RecallHit { score: number; at?: number }
export const queryTerms: (query: string) => string[];
export function syncDocument(sql: SqlStorage, source: RecallDocument["source"], key: string, doc: RecallDocument | null): void;
export const indexDocument: (sql: SqlStorage, doc: RecallDocument) => void;
export function replaceIndex(sql: SqlStorage, docs: RecallDocument[]): void;
export const matchExpression: (terms: string[]) => string;
export function searchFts(sql: SqlStorage, query: string, limit: number): ScoredHit[];

// src/memory/recall.ts
export const MAX_RECALL_HITS = 6;
export function cut(text: string, at?: number): string;
export function recall(sql: SqlStorage, query: string): RecallHit[];
export function rebuildRecallIndex(sql: SqlStorage): void;
export function renderRecall(hits: RecallHit[]): string;

// src/memory/vault.ts
export const MAX_VERSIONS_PER_PAGE = 50;
export interface VaultFile { body: string; updated_at: string }
export function readFile(sql: SqlStorage, path: string): VaultFile | null;
export function writeFile(sql: SqlStorage, path: string, body: string, now: string, actor: string): void;
export function editSection(body: string, heading: string, edit: (lines: string[]) => string[]): string;
export function sectionLines(body: string, heading: string): string[];
export function entryText(line: string): string;
export function pageTitle(path: string, body: string): string;
export function pageSummary(body: string): string;
export function rebuildLinks(sql: SqlStorage): void;
export function linkedFrom(sql: SqlStorage, path: string): string[];
export function listPages(sql: SqlStorage): PageSummary[];
export function versionsOf(sql: SqlStorage, path: string): PageVersion[];
export const pageDocument: (path: string, body: string) => RecallDocument;
export function pageDocuments(sql: SqlStorage): RecallDocument[];

// src/memory/remember.ts
export const MEMORY_MD = "MEMORY.md";
export const REMEMBERED = "Remembered";
export function remember(sql: SqlStorage, fact: string, now: Date): RememberResult;
export function rememberedLines(sql: SqlStorage): string[];

// src/memory/pages.ts
export const MAX_PAGES = 200;
export function readPage(sql: SqlStorage, path: string): Page | BrainError;
export function writePage(sql: SqlStorage, input: WritePageInput, now: string, actor: string): WritePageResult | BrainError;
export function renderPage(page: Page): string;

// src/memory/summary.ts
export const MAX_SUMMARY_PAGES = 50;
export const MAX_SUMMARY_REMEMBERED = 40;
export function buildSummary(sql: SqlStorage, now: Date): BrainSummary;
export function renderSummary(summary: BrainSummary): string;
export function buildScreenState(sql: SqlStorage, now: Date, courseId?: string): ScreenState | BrainError;
```

The `src/learning/*` modules export one read and one write function per table (`getProfile`, `setProfile`, `getGoal`, `listGoals`, `setGoal`, `getCourse`, `activeCourse`, `listCourses`, `todayStep`, `createCourse`, `updateCourse`, `getTopic`, `setLevel`, `logSession`, `listSessions`, `recordCheck`, `getCheck`, `listChecks`, `saveReflection`, `getReflection`, `listReflections`, `checkDue`, `history`), each write taking `now: Date`. `src/learning/dreams.ts` is the only module that writes `dreams`: `queueDream`, `queuedDreams`, `getDream`, `pendingDreams`, `currentValue`, `saveProposal`, `failDream`, `confirmDream`, `dismissDream` and the `DreamRollback` error. A caller of `confirmDream` runs it inside a transaction and catches `DreamRollback`. `src/learning/render.ts` holds `renderLevel`, `renderStep`, `renderCourse`, `renderDream`, `renderHistory` and `renderStyle`. `src/learning/courses.ts` also holds `previewCourse`, `src/learning/phases.ts` holds `expandPhase` and `closePhase`, `src/learning/import.ts` holds `importPlan`, and `src/learning/migrate-phases.ts` holds `migrateCoursesToPhases`.

```ts
// src/learning/plan.ts: pure, no SQL
export interface Commitments { study: Commitment | null; practice: Commitment | null }
export type PlanFields = Pick<Course, "milestones" | "phases" | "steps" | "start_date" | "target_end_date" | "horizon_weeks" | "schedule">;
export function normalizeStep(raw: StepLike): Step;
export function normalizePhase(raw: PhaseLike): Phase;
export function normalizeMilestone(raw: MilestoneLike): Milestone;
export function normalizePlan(raw: RawPlan): PlanFields;
export function reviewOutline(minutes: number): OutlinePart[];
export function reviewStep(phase: Pick<Phase, "id" | "title" | "topic_ids" | "exit_criteria">, from?: StepLike, makeId?: () => string): Step;
export function ensurePhaseReviews(plan: Pick<PlanFields, "phases" | "steps">, makeId?: () => string): Pick<PlanFields, "phases" | "steps">;
export function validateOutline(steps: readonly Pick<Step, "title" | "minutes" | "outline">[]): string | null;
export function trackDays(track: "study" | "practice", schedule: Schedule | null, commitments: Commitments): number[];
export function scheduleCourse(plan: PlanFields, commitments: Commitments | null, today: string): PlanFields;
export function checkFit(plan: PlanFields, commitments: Commitments | null, today: string): FitReport;
export const reviewLogged, phaseStarted, isExpanded; // (phase) => boolean
export const canStartPhase, canExpandPhase;           // (phases, index) => boolean
export function phaseLocked(phases: readonly Pick<Phase, "id" | "status">[], phaseId: string): boolean;
export const currentPhase: (course: Pick<Course, "phases">) => Phase | null;
export const phaseStartDate: (course: Pick<Course, "start_date">, phase: Pick<Phase, "week_start">) => string;
export function expansionDue(course: Pick<Course, "phases" | "start_date">, today: string): ExpansionDue | null;
export function reviewDue(course: Pick<Course, "phases" | "steps">, today: string, weeklyDue: boolean): ReviewDue | null;
export function weekAhead(course: Pick<Course, "steps">, today: string): WeekDay[];
```

```ts
// src/claude.ts
export const DEFAULT_DREAM_MODEL = "claude-opus-5-5";
export const DREAM_TIMEOUT_MS = 10 * 60_000;
export function dreamModel(env: Pick<Env, "DREAM_MODEL">): string;
export function createClient(apiKey: string, timeout?: number): Anthropic;

// src/dream.ts
export type DreamEnv = Pick<Env, "ANTHROPIC_API_KEY" | "DREAM_MODEL">;
export type DreamCall = (request: Anthropic.MessageCreateParamsNonStreaming) => Promise<Anthropic.Message>;
export interface DreamHost { sql: SqlStorage; storage: DurableObjectStorage; env: DreamEnv }
export const DREAM_DELAY_MS = 60_000;
export const DREAM_RETRY_MINUTES = [1, 5, 30] as const;
export const DREAMS_PER_ALARM = 3;
export const DREAM_MAX_TOKENS = 32_000;
export const MAX_DREAM_CHANGES = 20;
export const DREAM_PROMPT: string;
export const dreamOutput: z.ZodObject; // { summary, changes: [{ area, target, field, proposed_json, reason, evidence }] }
export class DreamError extends Error { code: "refusal" | "max_tokens" | "not_json" | "off_schema" | "reflection_missing" | "no_key" }
export function gatherDream(sql: SqlStorage, reflection: Reflection): DreamInput;
export function renderDreamInput(input: DreamInput): string;
export function dreamRequest(input: DreamInput, model: string): Anthropic.MessageCreateParamsNonStreaming;
export function parseDreamOutput(message: Anthropic.Message): DreamOutput;
export function toProposal(sql: SqlStorage, output: DreamOutput): { proposal: DreamProposal; dropped: number };
export function scheduleDream(storage: DurableObjectStorage, reflectionId: string, env: DreamEnv, now?: Date): Promise<DreamScheduling>;
export function dueAt(dream: Dream): number;
export function isRetryable(e: unknown): boolean;
export function errorCode(e: unknown): string;
export function runDreams(host: DreamHost, options?: { now?: Date; call?: DreamCall }): Promise<void>;
```

`LearnerBrain`'s alarm is the only place a model is called.

### MCP modules

```ts
// src/mcp/api.ts
export function describedInputs<S extends z.ZodObject>(schema: S, wording: { inputs: Record<string, string> }): S;
export const API_TYPES: string;
export function brainApi(brain: Brain, onCall?: (name: ApiName) => void): Record<ApiName, (input?: unknown) => Promise<unknown>>;
export interface ScriptRun extends ExecuteResult { calls: ApiName[] }
export function runScript(code: string, brain: Brain, loader: WorkerLoader): Promise<ScriptRun>;

// src/mcp/server.ts
export function renderScriptRun(run: ScriptRun): string;
export function createServer(): McpServer; // serverInfo name CONNECTOR_NAME ("Pearl"), version "0.1.0", SERVER_INSTRUCTIONS
export const mcpHandler: ReturnType<typeof createMcpHandler>;

// src/mcp/screen.ts
export const SCREEN_URI = "ui://pearl/course.html";
export const SCREEN_TOOL_META: { ui: { resourceUri: string }; [RESOURCE_URI_META_KEY]: string };
export type Register = <S extends z.ZodObject>(
  tool: ToolWording,
  schema: S,
  run: (brain: Brain, input: z.infer<S>) => Promise<ToolReply | BrainError>,
  meta?: Record<string, unknown>,
) => void;
export function renderScreen(state: ScreenState): string;
export function registerScreen(server: McpServer, register: Register): void; // the resource, show_course and the three screen_ tools

// src/mcp/screen-html.generated.ts (built, gitignored)
export const SCREEN_HTML: string;
```

The signed-in brain in a tool is `brainFor(env, getMcpAuthContext().props.sub)`. `screen/main.ts` connects an `App` from `@modelcontextprotocol/ext-apps`, draws the `ScreenState` from each tool result, and calls `screen_refresh`, `screen_confirm_dream` and `screen_dismiss_dream` from its buttons.

### src/testing.ts

```ts
export interface TokenOptions { sub?: string; issuer?: string; expiresAt?: number; key?: CryptoKey }
export function signToken(options?: TokenOptions): Promise<string>;
export const otherKey: Promise<CryptoKey>;
export interface WorkosMock { deletedUsers: string[]; deleteStatus: number; codes: Map<string, string> }
export function mockWorkos(): WorkosMock;
export const fakeUser: () => string;
export function api(path: string, opts?: { sub?: string | null; method?: string; body?: unknown }): Promise<Response>;
export const stubFor: (sub: string) => DurableObjectStub<LearnerBrain>;
export function withSql<T>(fn: (sql: SqlStorage) => T | Promise<T>): Promise<T>;
export const MCP_ORIGIN: string;
export const CLIENT_REDIRECT_URI = "https://client.example/callback";
export function cookiesFrom(...responses: Response[]): string;
export function accountAction(html: string): string;
export function registerMcpClient(): Promise<string>;
export function pkce(): Promise<{ verifier: string; challenge: string }>;
export function authorizeUrl(clientId: string, challenge: string): string;
export const consentHandle: (html: string) => string;
export function signInToMcp(sub: string, workos: WorkosMock): Promise<string>;
export interface JsonRpcResponse { id: number; result?: any; error?: { code: number; message: string } }
export function callMcp(token: string | null, method: string, params?: Record<string, unknown>): Promise<Response & { rpc: () => Promise<JsonRpcResponse> }>;
export interface ToolResult { text: string; isError: boolean; data: any }
export function callTool(token: string, name: string, args?: Record<string, unknown>): Promise<ToolResult>;
export const FAKE_GOAL: SetGoalInput;
export const FAKE_COURSE: CreateCourseInput;
export function seedCourse(sub: string): Promise<{ goal: Goal; course: Course }>;
export function seedCourseSql(sql: SqlStorage, now: Date, course?: Partial<CreateCourseInput>): { goal: Goal; course: Course };
```

Tests bind a fake `ANTHROPIC_API_KEY`, so `reflect` schedules an alarm 60 seconds out that never fires during a test.

`mockWorkos` spies on `fetch` and throws on any other outbound request, so tests never reach the network.
