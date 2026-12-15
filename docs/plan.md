# Day 32 plan: the scaffold

This page records what the scaffold is, what it ported from Day 24, and the design the team has since locked for the tools, memory and skills. The name and the open questions below are still the team's to choose. `docs/spec.md` has the exact routes, tables, tools and signatures.

## What the scaffold is

An MCP server that ChatGPT and Claude drive through tools, built on Day 24's plumbing with its domain taken out. Five placeholder tools drive the machinery end to end, and nothing in it is about learning yet.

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
| `plugin/skills/day32` | The Claude skill, generated from `instructions` |
| `apps/landing` | The Day 32 landing page at `build40for40.com/day32/`, unchanged |

### Stack

The same as Day 24, at the same versions: a Cloudflare Worker, `@cloudflare/workers-oauth-provider` as the OAuth server for MCP clients, the shared WorkOS AuthKit app for sign-in, `createMcpHandler` from `agents` with `@modelcontextprotocol/server`, `@modelcontextprotocol/ext-apps` for the screen, `@cloudflare/codemode` for `execute`, `zod` for every input and `jose` for WorkOS tokens. Tests run in `@cloudflare/vitest-plugin`.

### Fixed names

| Thing | Name |
| --- | --- |
| Worker package, folder, entry | `@day32/mcp`, `workers/mcp`, `src/index.ts` |
| Worker | `day32-mcp` |
| Durable Object | class `LearnerBrain`, binding `LEARNER_BRAIN`, one per WorkOS user id |
| Instructions package | `@day32/instructions` in `instructions/` |
| Skill | `plugin/skills/day32/SKILL.md` |
| Tools | `open_day32`, `recall`, `read_wiki`, `execute`, `show_screen`, and `screen_refresh` for the screen only |
| `brain.*` methods | `recall`, `readPage`, `remember`, `writePage` |
| Vars | `WORKOS_CLIENT_ID` (the shared client), `MCP_RESOURCE=https://day32.build40for40.com/mcp` |
| Secrets | `WORKOS_API_KEY`, and `ANTHROPIC_API_KEY` (optional, unused so far) |
| REST API | `build40for40.com/day32/api` |

## Decided design

Locked on 15 December 2026 (see Decided in `AGENTS.md`). Not built yet: the scaffold still serves the placeholder tools above.

### Tools

| Tool | What it does |
| --- | --- |
| `open_day32` | Called first. The guide, profile, goal, active course and today's step, the active style, the wiki index, whether a weekly check is due, and any dream proposals waiting for the learner |
| `get_course` | One course with its topics, their levels and progress (the active course by default) |
| `get_history` | Sessions, checks and reflections over a date range |
| `get_style` | The text of a learning style, for clients without skills |
| `recall` / `read_wiki` | Search the vault, and read one page |
| `show_course` | The MCP App screen: course, topics, levels and progress (replaces `show_screen`) |
| `execute` | Runs a script against `brain.*`. The only way anything is saved |

`brain.*` writes:

| Method | Does |
| --- | --- |
| `setProfile` | Level, interests, study and practice time, learning styles, the active style |
| `setGoal` | The before and after state (`x -> y`) |
| `createCourse` / `updateCourse` | A course and its topics. An update changes only the affected future work and records why |
| `setLevel` | A topic's level from 0 to 5, with evidence. Levels are earned across two or more independent checks |
| `logSession` | One dated session in the learning log, including anything the learner reflects on mid-session |
| `recordCheck` | A check or quiz: answers, score and gaps per topic |
| `reflect` | Saves a reflection and starts the dream pass. Only the `reflect` skill calls it |
| `confirmDream` / `dismissDream` | Applies all or part of a dream proposal, or drops it |
| `remember` / `writePage` | A lasting fact in `MEMORY.md`, or a vault page |

### Memory

| Where | Holds |
| --- | --- |
| `profile` | Level, interests, study and practice commitments, styles, the active style, learned preferences |
| `goals` | `x` and `y` per goal |
| `courses` | A course per goal, its milestones and next action |
| `topics` | A course's skills, prerequisites, level 0 to 5, evidence and gaps |
| `sessions` | The dated learning log |
| `checks` | Check and quiz results per topic |
| `reflections` | Dated reflections |
| `dreams` | Each dream pass's proposed changes, old against new, and whether the learner confirmed or dismissed them |
| Vault | `LEARNER.md`, `MEMORY.md`, a notes page per course |

### Skills and styles

- **`plan`:** onboards on first use (Socratic questions to map `x` and `y`), then creates or updates the course.
- **`session`:** runs today's step in the active style and logs it. With `socratic-tutor`, its skill map levels are saved through `setLevel` and its "save state" happens automatically.
- **`reflect`:** runs when asked or when `open_day32` says a week has passed. It runs the check and quiz, records the reflection, and `brain.reflect` starts the dream pass.
- **Styles:** one skill per style, generated alongside the three above. The default is Jane Street's `socratic-tutor`, kept word for word with its MIT notice. Learner-written styles come later, stored in the brain and read through `get_style`.

### Dream pass

The dream pass runs only after the `reflect` skill. `brain.reflect` is the one trigger, and only the `reflect` skill's instructions mention it: `plan` and `session` never call it, a thought the learner shares mid-session goes in `logSession`, and no other write sets the alarm. `brain.reflect` sets a Durable Object alarm. The alarm makes one Opus call over the reflection, recent sessions and checks, the profile, goals, course and vault, and saves a proposal in `dreams`. It changes nothing itself. The next `open_day32` (and the screen) show the proposal as old against new, and the learner confirms all or part of it (`confirmDream`) or dismisses it (`dismissDream`). It needs `ANTHROPIC_API_KEY`, and without one every tool still works and no proposals appear.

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

- Background reflection, consolidation and the wiki lint, with the alarm that ran them and the model calls (so `@anthropic-ai/sdk` and `@cfworker/json-schema` aren't dependencies).
- The `wiki/` zone with its schema page, index and log, and the edit, move, remove, list, search and check methods. Pages can live at any valid path except `MEMORY.md`.
- The recall strategy registry and its plain word fallback. Recall is FTS5 only.
- Per-person settings, and the `kind` and `frontmatter` columns on the vault.
- Every REST route but `/me`.
- The `build40for40.com/<app>/` alias and the Worker's custom domain route.
- The ChatGPT custom-instruction lines.

## Open seams

Places left empty for a product decision:

- **App name and host:** `MCP_RESOURCE` (`day32.build40for40.com`), the connector name ("Day 32") and the skill name (`day32`) are placeholders. There's no `build40for40.com/<app>/` alias in `hosts.ts`.
- **Deploying `day32-mcp`:** CI doesn't deploy it yet. The `OAUTH_KV` namespace and the WorkOS redirect and logout URIs for `day32.build40for40.com` and `localhost:8787` exist. What's left (the final name, the custom domain route and the deploy step) is in [architecture.md](architecture.md).
- **Learning memory:** the schema has only the vault, versions, links and FTS tables. `src/memory/documents.ts` is where new recall sources plug in, and a recall hit's `source` is only `"page"`. Where `remember` writes (`MEMORY.md`, `## Remembered`) is a mechanical port of Day 24's, and the team may restructure it.
- **Tools and wording:** five placeholder tools, four `brain.*` methods and one screen tool. The guide, server instructions and skill only describe mechanics. Keeping `NEVER_STORE`, the list of what never to save, is a safety call for the team to confirm.
- **Not ported:** no background reflection or alarm, and nothing calls a model.
- **No product UI:** the screen and the install page are unbranded.
- **REST:** only `/me`.
- **Product proposals:** the "Onboarding and course updates" section of `AGENTS.md`, the drafts in `docs/learning-design/`, the open questions below and the app name all stay with the team. The learning-design drafts are hand-written sources for skills and wording, still to be folded into `@day32/instructions`, and separate from the generated `plugin/skills/day32`.

## Open questions

Copied from `AGENTS.md`:

- Whether onboarding always needs an explicit end state (`y`) or can start with an assessment (like Brain Age).
- Whether to design courses from scratch or recommend existing courses alongside custom modules.
- App name (still `day32` until named).
