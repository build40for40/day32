# Pearl MCP

The Worker behind Pearl, Day 32's learning companion: an MCP server that ChatGPT and Claude drive through tools, in front of one `LearnerBrain` Durable Object per person. The Worker is still called `day32-mcp` and the package `@day32/mcp`.

The design is in [docs/plan.md](../../docs/plan.md) ("Decided design"), the contract (routes, tables, tools, signatures) in [docs/spec.md](../../docs/spec.md), and the Cloudflare and WorkOS setup in [docs/architecture.md](../../docs/architecture.md).

## How a request flows

```
ChatGPT / Claude ─ OAuth token from this Worker ─▶ pearl.build40for40.com/mcp ─▶ OAuthProvider ─▶ MCP handler ─┐
                                                                                                                ▼
web or phone ─ WorkOS access token ─▶ build40for40.com/day32/api/me ─────────────────────────────────────▶ LearnerBrain
                                                                                                  (one Durable Object per person,
                                                                                                   its own SQLite, its own alarm)
```

- **Worker:** `src/index.ts` runs `routeHost` from `src/hosts.ts` first. On the MCP host it points the root resource metadata at `/mcp`'s and sends a bare `/` from an MCP client to `/mcp`. Under `build40for40.com/pearl/` it serves the install page and redirects the app's own routes (`/pearl/mcp`, `/pearl/authorize` and so on) to the MCP host, where tokens are bound. Then everything goes to the OAuth provider.
- **OAuthProvider:** `@cloudflare/workers-oauth-provider` is the OAuth server for MCP clients. It owns discovery, `/token` and `/register`, and checks the token on every request to `/mcp`.
- **Sign-in:** `/authorize` shows a consent page, then sends the person to the shared WorkOS AuthKit app. Back on `/callback`, a page shows which account they're signing in with, with a button that signs out of AuthKit (back to `/switch-account`) to pick another. The token carries the WorkOS user id.
- **MCP handler:** `createMcpHandler` from `agents`, with a new server per request. Each tool reaches the signed-in person's brain by their WorkOS user id.
- **LearnerBrain:** one Durable Object per WorkOS user id with its own SQLite, so nothing is shared between people and deleting an account is one wipe. Its alarm runs the dream pass.

The install page in `landing/` is served at the MCP host's root in a browser and at `build40for40.com/pearl/`, so its links stay relative. The REST API answers under `/day32/api` on both `build40for40.com` and the MCP host, and has only `/me`.

## Tools

| Tool | Does |
| --- | --- |
| `open_pearl` | Call first. The guide, the skill that fits right now (`plan`, `session` or `reflect`), and a summary: profile, goal, active course, today's step and the coming week, the active style, the wiki index, whether a phase review, a weekly check or both are due, whether the next phase needs writing out and any dream proposals waiting |
| `get_course` | One course with its topics, levels, milestones, phases and dated steps. The active course by default |
| `get_history` | Sessions, checks and reflections over a date range, the last 14 days by default |
| `get_style` | The text of a learning style, the active one by default, for clients without skills |
| `recall` | Searches the vault with full-text search |
| `read_wiki` | Reads one vault page by path |
| `show_course` | Opens the course screen, an MCP App |
| `execute` | Runs a short JavaScript function against the `brain.*` API. The only way the model saves anything |

All but `execute` are read-only, so ChatGPT doesn't ask before using them, and all but `execute` return their data as JSON in `structuredContent` too.

`execute` runs the script in a Dynamic Worker (the `LOADER` binding) with no network and nothing in scope but `brain`, whose methods are bound to the signed-in person on the host. Each call is checked against the zod schemas in `src/contract.ts` and saves as it runs.

| `brain.*` method | Does |
| --- | --- |
| `recall` | The same search as the `recall` tool, as structured data |
| `readPage` | One page by path, with its links and what links to it |
| `setProfile` | Level, interests, study and practice time, learning styles, the active style and learned preferences. Regenerates `LEARNER.md` |
| `setGoal` | Creates or updates a goal: where the learner is (`x`) and where they want to be (`y`). Regenerates `LEARNER.md` |
| `createCourse` | A course for a goal, with its topics, milestones, phases, the first two phases' sessions, its timeline, next action and its page in `courses/`. Every phase ends with a review. Refused with the shortfall when it doesn't fit the learner's time, unless `allow_overrun` |
| `updateCourse` | Changes only the given parts and phases of a course and records why. Done steps and done milestones are kept, reviews can't be removed and upcoming dates are worked out again |
| `previewCourse` | Checks and dates a course as `createCourse` would, with a fit report, and saves nothing |
| `importPlan` | Checks a plan the learner brought, structured by the chat model: adds reviews, dates it, compares its goal with theirs and flags oversized checklist items. Saves nothing |
| `expandPhase` | Writes out a later phase's sessions once the phase before has started |
| `closePhase` | Logs the agreed decision at a phase review: passed, extended with catch-up sessions, or moved on |
| `setLevel` | A topic's level from 0 to 5, with evidence from at least two checks on that topic |
| `logSession` | One dated study or practice session, marking its step done. Not for review steps, which `closePhase` closes |
| `recordCheck` | A check, quiz or diagnostic: asked, right, skipped, hints and gaps per topic, with a `phase_id` for a phase review's quiz |
| `reflect` | Saves a reflection and schedules the dream pass. Only the `reflect` skill calls it |
| `confirmDream` | Applies all or some of a dream's proposed changes |
| `dismissDream` | Drops all or some of them |
| `remember` | Saves one lasting fact to `MEMORY.md` |
| `writePage` | Creates or replaces a page |

The screen is an [MCP App](https://modelcontextprotocol.io/extensions/apps/overview) at `ui://pearl/course.html`, one self-contained HTML page that Claude and ChatGPT draw in a sandboxed frame. It shows a phase timeline with each review as a checkpoint, expandable session cards, the coming week, the topics and levels, and any dream proposals. Its tools, `screen_refresh`, `screen_confirm_dream` and `screen_dismiss_dream`, have `visibility: ["app"]`, so the model never sees them, and they reply with the same state `show_course` returns.

The page lives in `screen/`. `scripts/build-screen.mjs` bundles it with esbuild into one inline script and writes `src/mcp/screen-html.generated.ts`, which is gitignored. `test`, `typecheck`, and wrangler's `build` step before `dev` and `deploy` all run it, or run it on its own with `pnpm --filter @day32/mcp screen`.

## The dream pass

After a reflection, a background pass looks over the week and proposes changes to the profile, goals, course, topics and memory. It only proposes: nothing changes until the learner says yes.

1. `brain.reflect` saves the reflection and queues a dream, then sets the Durable Object's alarm a minute out. It's the only write that does. A second reflection on the same course and day returns the first and queues nothing.
2. The alarm (`src/dream.ts`) gathers the reflection, recent sessions and checks, the profile, goals, course and vault, and makes one call to `DREAM_MODEL` (`claude-opus-5-5` unless overridden). Each proposed change is checked against `DREAM_FIELDS` in `src/contract.ts`, and levels are never proposable. A failed call is retried by the next alarm, up to a limit.
3. The proposal is saved in `dreams` with each change's current value, so `open_pearl` and the screen show it as old against new.
4. `brain.confirmDream` applies the chosen changes in one transaction through the same write functions as everything else, and refuses with `dream_stale` if anything changed since. `brain.dismissDream` drops them.

Without `ANTHROPIC_API_KEY`, `brain.reflect` still saves the reflection, no dream is queued and every tool still works.

## Memory

| Where | What | Written by |
| --- | --- | --- |
| `profile` | One row: level, interests, study and practice commitments, styles, the active style and learned preferences | `setProfile` |
| `goals` | Each goal's `x`, `y`, motivation and status | `setGoal` |
| `courses` | A course per goal: summary, colour, success, milestones, phases, steps, start date, horizon, schedule, next action and its change log | `createCourse`, `updateCourse`, `expandPhase`, `closePhase` |
| `topics` | A course's skills, prerequisites, level 0 to 5, evidence and gaps | `createCourse`, `updateCourse`, `setLevel` |
| `sessions` | The dated learning log | `logSession` |
| `checks` | Check and quiz results per topic, and the phase a quiz reviews | `recordCheck` |
| `reflections` | Dated reflections | `reflect` |
| `dreams` | Each dream pass's proposed changes and what the learner decided | The alarm, `confirmDream`, `dismissDream` |
| `files` | The markdown vault, one row per page: `LEARNER.md`, `MEMORY.md`, `courses/<id>.md` and the model's own pages | `writePage`, `remember`, and code for `LEARNER.md` and course pages |
| `file_versions` | Every change to a page, with who made it | Code, on every write |
| `links` | The `[[wikilinks]]` between pages | Code, rebuilt after each page write |
| `recall_index` | An FTS5 copy of the pages, with stemming and BM25 | Code, on every write |

`LEARNER.md` is regenerated from the profile and goals, so `writePage` can't touch it. `MEMORY.md` holds a `## Remembered` list written only by `brain.remember`. Each course page gets a `## Changes` line for every update.

Code enforces the limits: page paths are letters, digits, `-` and `_`, at most four folders deep and 120 characters, ending `.md`. Pages are up to 20,000 characters, there are at most 200, and the newest 50 versions of each are kept.

## Develop

From the repo root:

```sh
pnpm install
pnpm --filter @day32/mcp dev         # wrangler dev at http://localhost:8787, with secrets read from .dev.vars
pnpm --filter @day32/mcp test        # builds the screen, then the tests, no network
pnpm --filter @day32/mcp typecheck   # builds the screen, then tsc for the Worker and the screen
pnpm --filter @day32/mcp screen      # just the screen build
pnpm --filter @day32/mcp types       # regenerate worker-configuration.d.ts
```

Copy `.dev.vars.example` to `.dev.vars` for local secrets. It points sign-in at the staging WorkOS client and `MCP_RESOURCE` at `http://localhost:8787/mcp`, so put the staging WorkOS key in it and connect an MCP client such as the MCP Inspector to `http://localhost:8787/mcp`. The install page is at `http://localhost:8787/`. `WORKOS_API_KEY` is only needed for sign-in and account deletion. `ANTHROPIC_API_KEY` turns on the dream pass, and `DREAM_MODEL` can be overridden there too. Run wrangler as `pnpm --filter @day32/mcp wrangler <args>`, never `npx wrangler`. Tests fake WorkOS and never call a model.

## Connect it

The MCP URL is `https://pearl.build40for40.com/mcp`. Sign in with your 40 for 40 WorkOS account when asked. The install page at the MCP host's root, and at `build40for40.com/pearl/`, has the same steps.

### Claude

1. Open Settings, then Connectors, and add a custom connector.
2. Name it Pearl and paste the MCP URL.
3. Sign in, then start a chat. Claude calls `open_pearl` first.

Or install the skills in `plugin/skills/` (`plan`, `session`, `reflect` and the `socratic-tutor` style), which tell Claude how to run each part of the learning. They're generated from the instructions package with `pnpm --filter @day32/instructions skill`.

### ChatGPT

1. Turn on developer mode under Settings, then Apps, then Advanced.
2. Create an app called Pearl with the same MCP URL, choose OAuth and sign in.
3. Start a chat and ask Pearl to help you learn something.
