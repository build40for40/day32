# Pearl plan: the scaffold and the decided design

This page records what the scaffold is, what it ported from Day 24, and the design the team has since locked for the tools, memory and skills. The app is called Pearl, at `pearl.build40for40.com`. The open questions below are still the team's to choose. `docs/spec.md` has the exact routes, tables, tools and signatures.

## What the scaffold is

An MCP server that ChatGPT and Claude drive through tools, built on Day 24's plumbing with its domain taken out. The scaffold started with five placeholder tools and nothing about learning. The decided design below has since replaced them with Pearl's tools, learning tables, skills and dream pass.

```
ChatGPT / Claude ─ OAuth token from this Worker ─▶ OAuthProvider: token checked, props.sub ─▶ MCP tools ─┐
                                                                                                         ▼
web or phone client ─ WorkOS access token ─▶ REST API at /day32/api ─────────────────────────▶ LearnerBrain
                                                                                                 (one Durable Object
                                                                                                  per person, SQLite)
```

### Layout

| Folder | What |
| --- | --- |
| `workers/mcp` | `@day32/mcp`, the `day32-mcp` Worker: OAuth, the MCP server, the REST API and the `LearnerBrain` Durable Object, plus the install page in `landing/` |
| `workers/mcp/screen` | The MCP App screen, built into `src/mcp/screen-html.generated.ts` (gitignored) by `scripts/build-screen.mjs` |
| `instructions` | `@day32/instructions`: every tool name, description and the guide, and the generator for the Claude skill |
| `plugin/skills/{plan,session,reflect,socratic-tutor}` | The Claude skills, generated from `instructions` |
| `apps/landing` | The Day 32 landing page at `build40for40.com/day32/`, which presents Pearl |

### Stack

The same as Day 24, at the same versions: a Cloudflare Worker, `@cloudflare/workers-oauth-provider` as the OAuth server for MCP clients, the shared WorkOS AuthKit app for sign-in, `createMcpHandler` from `agents` with `@modelcontextprotocol/server`, `@modelcontextprotocol/ext-apps` for the screen, `@cloudflare/codemode` for `execute`, `zod` for every input and `jose` for WorkOS tokens. Tests run in `@cloudflare/vitest-plugin`.

### Fixed names

| Thing | Name |
| --- | --- |
| Worker package, folder, entry | `@day32/mcp`, `workers/mcp`, `src/index.ts` |
| Worker | `day32-mcp` |
| Durable Object | class `LearnerBrain`, binding `LEARNER_BRAIN`, one per WorkOS user id |
| Instructions package | `@day32/instructions` in `instructions/` |
| App, connector and skill display name | Pearl |
| Skills | `plugin/skills/{plan,session,reflect,socratic-tutor}/SKILL.md` |
| Tools | `open_pearl`, `get_course`, `get_history`, `get_style`, `recall`, `read_wiki`, `show_course`, `execute`, and `screen_refresh`, `screen_confirm_dream` and `screen_dismiss_dream` for the screen only |
| `brain.*` methods | `recall`, `readPage`, `setProfile`, `setGoal`, `createCourse`, `updateCourse`, `previewCourse`, `importPlan`, `expandPhase`, `closePhase`, `setLevel`, `logSession`, `recordCheck`, `reflect`, `confirmDream`, `dismissDream`, `remember`, `writePage` |
| Vars | `WORKOS_CLIENT_ID` (the shared client), `MCP_RESOURCE=https://pearl.build40for40.com/mcp`, `DREAM_MODEL=claude-opus-5-5` |
| Secrets | `WORKOS_API_KEY`, and `ANTHROPIC_API_KEY` (optional, the dream pass) |
| Hosts | `pearl.build40for40.com` (the MCP host and install page), `build40for40.com/pearl/` (the same install page) |
| REST API | `build40for40.com/day32/api` |

## Decided design

Locked on 15 December 2026 (see Decided in `AGENTS.md`). The names above are this design's.

### Tools

| Tool | What it does |
| --- | --- |
| `open_pearl` | Called first. The guide, profile, goal, active course, today's step and the coming week, the active style, the wiki index, whether a phase review, a weekly check or both are due, whether the next phase needs writing out, and any dream proposals waiting for the learner |
| `get_course` | One course with its topics, levels, phases, reviews, dated steps and progress (the active course by default) |
| `get_history` | Sessions, checks and reflections over a date range |
| `get_style` | The text of a learning style, for clients without skills |
| `recall` / `read_wiki` | Search the vault, and read one page |
| `show_course` | The MCP App screen: a phase timeline with review checkpoints, expandable session cards, the coming week, topics and levels (replaces `show_screen`) |
| `execute` | Runs a script against `brain.*`. The only way anything is saved |

`brain.*` writes:

| Method | Does |
| --- | --- |
| `setProfile` | Level, interests, study and practice time, learning styles, the active style |
| `setGoal` | The before and after state (`x -> y`) |
| `createCourse` / `updateCourse` | A course with its topics, phases, sessions and timeline. Refused with the shortfall when it doesn't fit the learner's time, unless they agreed to overrun. An update changes only the affected future work and records why |
| `previewCourse` | Checks and dates a course as `createCourse` would, with a fit report, and saves nothing |
| `importPlan` | Checks a plan the learner brought, structured by the chat model: adds reviews, dates it, compares its goal with theirs and flags oversized items. Saves nothing |
| `expandPhase` | Writes out a later phase's sessions once the phase before has started |
| `closePhase` | The agreed decision at a phase review: passed, extended with catch-up sessions, or moved on |
| `setLevel` | A topic's level from 0 to 5, with evidence. Levels are earned across two or more independent checks |
| `logSession` | One dated session in the learning log, including anything the learner reflects on mid-session |
| `recordCheck` | A check or quiz: answers, score and gaps per topic, linked to a phase for a phase review |
| `reflect` | Saves a reflection and starts the dream pass. Only the `reflect` skill calls it |
| `confirmDream` / `dismissDream` | Applies all or part of a dream proposal, or drops it |
| `remember` / `writePage` | A lasting fact in `MEMORY.md`, or a vault page |

### Memory

| Where | Holds |
| --- | --- |
| `profile` | Level, interests, study and practice commitments, styles, the active style, learned preferences |
| `goals` | `x` and `y` per goal |
| `courses` | A course per goal: milestones, phases, steps, start date, horizon, schedule and next action |
| `topics` | A course's skills, prerequisites, level 0 to 5, evidence and gaps |
| `sessions` | The dated learning log |
| `checks` | Check and quiz results per topic |
| `reflections` | Dated reflections |
| `dreams` | Each dream pass's proposed changes, old against new, and whether the learner confirmed or dismissed them |
| Vault | `LEARNER.md`, `MEMORY.md`, a notes page per course |

### Phased, time-bound courses

Added on 15 December 2026, after a learner asked for three months and got a flat five-week list of titles.

- **Phases:** a course runs across a horizon in weeks, split into phases with a purpose, a week range and exit criteria. Sessions carry objectives, a timed outline, resources, an output and a check question, and every upcoming one has a date worked out from the start date, the schedule and the learner's commitments.
- **Reviews:** every phase ends with a required review: a quiz on its topics against its exit criteria, a short reflection and a decision. The next phase can't start until the review is logged, unless the learner chooses to move on. A weekly check in the same week joins it as one sitting.
- **Rolling wave:** every phase is defined at creation, but only the first two are written out. Later phases hold a planned session count and a description until `expandPhase` writes them out, once the phase before has started.
- **Fit:** a plan that needs more time than the learner committed is refused with the shortfall, and saved only after they agree to overrun.
- **Imports:** the chat model structures a plan the learner brings, and `importPlan` checks it without saving. When its goal differs from the active one, plan asks whether it's the same course, a separate course or material to merge.
- **Levels:** a phase quiz counts as one check, so passing a phase never raises a level by itself.

### Skills and styles

- **`plan`:** onboards on first use (Socratic questions to map `x` and `y`), asks the horizon and whether they already have a plan, previews the full dated course, then creates or updates it.
- **`session`:** runs today's step in the active style and logs it, hands a review step to `reflect`, and offers to write out the next phase when it's a week away. With `socratic-tutor`, its skill map levels are saved through `setLevel` and its "save state" happens automatically.
- **`reflect`:** runs when asked, when a phase review is due, or when `open_pearl` says a week has passed. It runs the check and quiz, records the reflection, and `brain.reflect` starts the dream pass. At a phase review it ends with the decision the learner agrees to, through `closePhase`.
- **Styles:** one skill per style, generated alongside the three above. The default is Jane Street's `socratic-tutor`, kept word for word with its MIT notice. Learner-written styles come later, stored in the brain and read through `get_style`.

### Dream pass

The dream pass runs only after the `reflect` skill. `brain.reflect` is the one trigger, and only the `reflect` skill's instructions mention it: `plan` and `session` never call it, a thought the learner shares mid-session goes in `logSession`, and no other write sets the alarm. `brain.reflect` sets a Durable Object alarm. The alarm makes one Opus call over the reflection, recent sessions and checks, the profile, goals, course and vault, and saves a proposal in `dreams`. It changes nothing itself. The next `open_pearl` (and the screen) show the proposal as old against new, and the learner confirms all or part of it (`confirmDream`) or dismisses it (`dismissDream`). It needs `ANTHROPIC_API_KEY`, and without one every tool still works and no proposals appear.

## Ported from Day 24

Day 24's generic machinery, file for file where it could be:

- **Auth and sign-in:** the OAuth provider setup, the consent page, WorkOS sign-in with the switch-account page, token verification and revoking every grant when an account is deleted.
- **Hosts and routing:** the root alias for protected resource metadata, a bare `/` on the MCP host going to `/mcp` for MCP clients, and the install page on the MCP host.
- **Helpers:** HTTP responses and errors, body and input parsing, ids, and Europe/London dates and times.
- **The Durable Object shell:** one per person, migrated once per instance, wiped in one call.
- **SQLite:** the numbered migration mechanism, with one migration holding the vault, its versions, links and the FTS5 index.
- **Memory:** the markdown vault with versions, `[[wikilinks]]`, the recall documents seam, FTS5 recall with stemming and BM25, and `remember` writing to `MEMORY.md`.
- **The execute sandbox:** a model-written script run in a Dynamic Worker with no network, against a typed API generated from the zod schemas.
- **Tool registration:** described inputs, per-call logging, structured content, and errors returned as `isError`.
- **The screen build pipeline:** an MCP App page bundled inline by esbuild, with an app-only tool.
- **Instructions:** one package for every tool name and description, and the skill generated from it.
- **Test helpers:** signed tokens, a WorkOS fake, MCP sign-in and JSON-RPC calls, and a fresh migrated brain.

## Taken out

Everything about Day 24's own product: its domain records and their tables, its bundled catalogue, its planning and logging rules, its safety warnings, the profile and `USER.md`, session notes, its persona, brand and copy, and every tool and `brain.*` method beyond the five and four above.

Some generic pieces were left out too, because nothing here needs them yet:

- Background reflection, consolidation and the wiki lint (so `@cfworker/json-schema` isn't a dependency). The dream pass has since brought back one alarm and one model call through `@anthropic-ai/sdk`.
- The `wiki/` zone with its schema page, index and log, and the edit, move, remove, list, search and check methods. Pages can live at any valid path except `MEMORY.md`.
- The recall strategy registry and its plain word fallback. Recall is FTS5 only.
- Per-person settings, and the `kind` and `frontmatter` columns on the vault.
- Every REST route but `/me`.
- The `build40for40.com/<app>/` alias and the Worker's custom domain route, since added back for Pearl.
- The ChatGPT custom-instruction lines.

## Open seams

Places left empty for a product decision:

- **Deploying `day32-mcp`:** pushes to `main` deploy it to `pearl.build40for40.com` and `build40for40.com/pearl/`, as [architecture.md](architecture.md) says.
- **Recall:** recall searches the vault pages only, so a hit's `source` is only `"page"`. `src/memory/documents.ts` is where the learning tables would plug in as recall sources. Where `remember` writes (`MEMORY.md`, `## Remembered`) is a mechanical port of Day 24's, and the team may restructure it.
- **Never store:** keeping `NEVER_STORE`, the list of what never to save, is a safety call for the team to confirm.
- **REST:** only `/me`.
- **Product proposals:** the "Onboarding and course updates" section of `AGENTS.md`, the drafts in `docs/learning-design/` and the open questions below stay with the team. `@day32/instructions` copies the `plan` and `reflect` drafts word for word into the generated skills in `plugin/skills/`, so changes to them start in `docs/learning-design/`.

## Open questions

Copied from `AGENTS.md`:

- Whether onboarding always needs an explicit end state (`y`) or can start with an assessment (like Brain Age).
- Whether to design courses from scratch or recommend existing courses alongside custom modules.
