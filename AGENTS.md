# Pearl (Day 32)

Day 32 of 40 for 40, built live on Twitch on Tuesday 15 December 2026. The problem is "Unclear problem submission", from Shahnawaz. Work is tracked on the Superthread `day32` board.

- **Form factor:** MCP server with skills, memory and UI (like Day 24 EncoreXL).
- **Live at:** https://build40for40.com/day32/.
- **Licence:** MIT (`LICENSE`).

Read `brand/brand.json` before building any UI or writing anything users will see.

Shared 40 for 40 context, services and rules live in `../AGENTS.md`.

## Layout

A pnpm workspace, so the day can add artifacts without restructuring.

- `apps/landing`: the landing page. Plain HTML in `public/day32/`, served as static assets by a Cloudflare Worker named `day32`. The folder is named after the URL path so the files match it.
- `workers/mcp`: the `day32-mcp` Worker (`@day32/mcp`), which serves Pearl. OAuth and the MCP server for ChatGPT and Claude at `pearl.build40for40.com/mcp`, a REST API at `build40for40.com/day32/api`, one `LearnerBrain` Durable Object per person with the learning tables and the dream pass, and the Pearl install page in `landing/` (also at `build40for40.com/pearl/`). See `workers/mcp/README.md`.
- `workers/mcp/screen`: the MCP App screen that `show_course` draws in the chat. Built into `src/mcp/screen-html.generated.ts` (gitignored) by `scripts/build-screen.mjs`.
- `instructions`: `@day32/instructions`, every tool name, description and skill text, the guide `open_pearl` returns, and the learning styles.
- `plugin/skills/{plan,session,reflect,socratic-tutor}`: the Claude skills, generated from `instructions` with `pnpm --filter @day32/instructions skill`.
- `brand`: the brand guidelines. `brand.json` is the source of truth, `tokens.css` has the same values for code, `illustrations/` holds the course drawings, and `guidelines.html` and `guidelines.pdf` show it all to people. Change them together.
- `design`: the unbranded UI kit. `units.html` shows every unit of a lesson (course map, key idea, quiz, reflection and so on) and three assembled pages, with its greyscale values in `tokens.css`. To brand it, swap in `brand/tokens.css`, which uses the same names.
- `docs`: [`architecture.md`](docs/architecture.md) (how the Worker fits together and how its Cloudflare and WorkOS setup was done), `plan.md` (what the scaffold is, what it ported from Day 24 and what's still open) and `spec.md` (the contract). `docs/learning-design/` holds the team's hand-written source drafts for skills and wording. `@day32/instructions` copies the `plan` and `reflect` drafts into the generated skills in `plugin/skills/` (`plan`, `session`, `reflect` and `socratic-tutor`).
- `apps/`, `workers/` and `packages/`: where the day's other apps, Workers and shared code go.

`pnpm-workspace.yaml` lists the packages, the only lockfile is the root `pnpm-lock.yaml`, and the pnpm version is pinned in the root `package.json`. Run `pnpm install` from the root and `pnpm --filter <package> add <dep>` to add a dependency. Never npm or yarn, and never a `package-lock.json`. A new dependency with an install script needs an entry under `allowBuilds` in `pnpm-workspace.yaml`.

## Commands

- `pnpm dev`: the landing page at http://localhost:8787/day32/.
- `pnpm test` and `pnpm typecheck`: run across every package that has them.
- `pnpm --filter @day32/mcp dev`: the MCP Worker locally, with secrets in `workers/mcp/.dev.vars`.
- `pnpm --filter @day32/instructions skill`: regenerate the skills in `plugin/skills/`.
- `pnpm run deploy`: deploy the landing page as the `40for40` wrangler profile. CI does this on every push to `main`.
- Run wrangler as `pnpm --filter landing wrangler <args>` or `pnpm --filter @day32/mcp wrangler <args>`, never `npx wrangler`.

## CI and CD

`.github/workflows/ci.yml` runs on every PR and every push to `main`, with no paths filter so it can be a required check. It dry-runs the landing deploy, typechecks and tests `instructions` and `workers/mcp`, dry-runs the `workers/mcp` deploy, and gives PRs a preview link for the landing page in a comment once its Worker exists.

Pushes to `main` deploy the landing page, then the MCP Worker (Pearl, at `pearl.build40for40.com` and `build40for40.com/pearl/`). Deploys use the `CLOUDFLARE_API_TOKEN` organisation secret, and the MCP deploy also sends `WORKOS_API_KEY` and `ANTHROPIC_API_KEY`. The MCP Worker has no PR preview, because Cloudflare gives none to a Worker with a Durable Object. Setup is in [docs/architecture.md](docs/architecture.md).

## The problem

I know something's wrong but I cannot articulate it.

## What we're building

A personalized learning MCP server (with skills, memory and an opinionated UI) that helps people who are overwhelmed about what to learn, or cannot articulate what is missing, move from a before state (`x`) to an after state (`y`). Like Day 24 (`encoreXL`), the chat model drives the experience through MCP tools while our Cloudflare Worker holds the persistent learning brain, course plans, daily logs, quizzes and progress.

## From the brief and plan

From the Superthread page "Day 32 - plan & brief" (page 241).

- **Problem:** People are overwhelmed about what to learn and which courses to take, often cannot articulate what is wrong, and default to unstructured AI chats. Generic courses teach to the average learner, while DIY LLM-designed courses are janky, scattered across chats, lack holistic tracking and pitch material at the wrong level when foundational concepts are missing.
- **Core product (MVP):** A personalized learning MCP with skills, persistent memory, tools and opinionated UI elements/artifacts, modelled on Day 24 (`encoreXL`):
  - **Before and after state (`x -> y`):** Onboard the learner using the Socratic method to map where they are and where they want to get to (for example, 100k to 110k, or casual AI user to building a personal Wikipedia), and bridge the gap without forcing them to pick a curriculum from scratch.
  - **Persistent learning thread and brain:** Catalogues courses, learning profile, current level, interests, preferred learning styles, daily commitment and daily logs.
  - **Tools:** Onboarding (profile, current level, interests, daily time commitment), learning style selection/tracking, create course, update course, quiz/test mode at each session or milestone (with stored results that adapt the course), and a reflection tool.
  - **Opinionated UI:** Visualises courses, milestones and progress (MCP App / artifacts).
  - **Learning methods library:** Draw from structured frameworks (Socratic, dialectic, Kumon, active recall, spaced repetition, problem-based learning, Montessori, experiential) and switch methods when something is not clicking.
- **Decided:**
  - Build as an MCP server with skills, memory and UI, modelled closely on Day 24 (`encoreXL`): Cloudflare Worker + WorkOS AuthKit OAuth + MCP server (`createMcpHandler` from `agents`, `@modelcontextprotocol/server`, `@cloudflare/workers-oauth-provider`) + one Durable Object per person with SQLite + an `instructions/` package + MCP App UI.
- **Open questions:**
  - Whether onboarding always needs an explicit end state (`y`) or can start with an assessment (like Brain Age).
  - Whether to design courses from scratch or recommend existing courses alongside custom modules.
- **Stretch goals:**
  - WhatsApp channel alongside the MCP.
  - Meta-learning engine that rates learning speed and automatically switches teaching methods.
  - Auto-curriculum from live industry job requirements, or AI skill-building that reviews real work/code and suggests what to practise tomorrow.
  - Brain-training game skin on top of the learning engine.
- **Next steps:**
  - Settle the MVP scope (core tools, memory schema and MCP App screen).
  - Write `docs/plan.md` and `docs/spec.md` and scaffold the MCP Worker and `instructions/` package following `day24/`.

## Onboarding and course updates

See [Samira’s learning design scope and team handoffs](docs/learning-design/AGENTS.md) for ownership, skill drafts, weekly review rules and QA examples.

Learning can cover any subject. A learner might want to earn £10k more, understand what makes a relationship healthy, or explore *How to Win Friends and Influence People*. A CV is optional. Start from the learner's words and help them identify something they can practise and demonstrate.

### Onboarding prompt

Find out what the learner wants to learn, what they can already do and how they would recognise progress. Ask separately how much time they can spend studying and doing practical exercises, and how often. Summarise the proposed goal and schedule for the learner to correct.

### Update course prompt

Review the saved course alongside practice attempts, quiz results, reflections and changes in availability. Decide whether to keep the plan or adjust upcoming work. Preserve completed work. When the course changes, tell the learner what changed, what prompted it and what to do next.

### Proposed outputs for tools and memory

These describe responsibilities. The tool names and memory tables are now under Decided below. Field names and schemas are still open.

- **Profile** records the learner's goals, starting point, preferences and separate study and practice commitments.
- **Topics** records the skills involved, prerequisites, evidence of progress and remaining gaps for this course.
- **Create course** turns a new goal into milestones, lessons, practical exercises and a first action within both time budgets.
- **Update course** changes only the affected parts of an existing course and records why. A review can leave the plan unchanged.
- **Learning log** keeps dated attempts, feedback, reflections and the next review point. Save only details relevant to learning.

## Decided

- **Name (15 December 2026):** Pearl. It starts with something that bothers you and, layer by layer, becomes something worth keeping. How to write and use it is under `name` in `brand/brand.json`. The repo, Workers, URLs, package names and tool names still say `day32` until they're renamed together.

- **Scope:** General-purpose learning across personal, professional and other interests. Earning £10k more is one example.

- **Architecture base:** Model the MCP server on Day 24 (`encoreXL`): Cloudflare Worker with WorkOS AuthKit OAuth, one Durable Object per person (SQLite + markdown vault + FTS5 recall), an `instructions/` package that generates the Claude skill, and an MCP App UI.
- **Tools (15 December 2026):** read tools `open_pearl`, `get_course`, `get_history`, `get_style`, `recall` and `read_wiki`, the `show_course` screen, and one `execute` tool for every write, through a typed `brain.*` API. Details are in `docs/plan.md`.
- **Memory:** tables for `profile`, `goals`, `courses`, `topics` (each with a level from 0 to 5 and the evidence for it), `sessions`, `checks`, `reflections` and `dreams`, plus a vault with `LEARNER.md`, `MEMORY.md` and a page per course. No table for method switches: learned preferences are synthesised into the profile or memory.
- **Skills:** three, `plan` (onboards on first use), `session` and `reflect` (also runs the check and quiz at weekly intervals). Samira owns their wording in `docs/learning-design/`, where `onboard-learner` becomes `plan` and `weekly-learning-review` becomes `reflect`.
- **Learning styles:** each style is its own skill. The default is Jane Street's [`socratic-tutor`](https://github.com/janestreet/agent_skills/blob/master/socratic-tutor/SKILL.md) (MIT), kept word for word with its licence notice. The profile holds the active style, and `get_style` serves it to ChatGPT, which has no skills. Learners may write their own styles later.
- **Dream pass:** only the `reflect` skill starts it, by calling `brain.reflect` at the end of a reflection. `plan` and `session` never call it, and no other write schedules it. It's a background Opus pass that proposes changes to the course, profile, goals and memory. Nothing applies until the learner confirms: `open_pearl` shows pending proposals as old against new, and the learner accepts or dismisses them.
- **Weekly check:** an MCP server can't start a conversation, so `open_pearl` flags when a check is due and the model offers it.
- **Name:** the app is Pearl, at pearl.build40for40.com (install page also at build40for40.com/pearl/).
- **Keep other architecture, design or tech choices out of this section** until the team has made them.
