# Day 32 plan: the scaffold

This page records what the scaffold is and what it ported from Day 24. It makes no product decisions: the learning design, the tools, the memory structure and the name are still the team's to choose. `docs/spec.md` has the exact routes, tables, tools and signatures.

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
