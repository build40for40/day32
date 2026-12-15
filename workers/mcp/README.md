# Day 32 MCP

The Worker behind Day 32: an MCP server that ChatGPT and Claude drive through tools, in front of one `LearnerBrain` Durable Object per person.

This is a scaffold. The tools below are placeholders that only drive the plumbing ported from Day 24, and the Worker isn't deployed yet. The contract (routes, tables, tools, signatures) is in [docs/spec.md](../../docs/spec.md), and what was ported and what's still open is in [docs/plan.md](../../docs/plan.md).

## How a request flows

```
ChatGPT / Claude ─ OAuth token from this Worker ─▶ day32.build40for40.com/mcp ─▶ OAuthProvider ─▶ MCP handler ─┐
                                                                                                                ▼
web or phone ─ WorkOS access token ─▶ build40for40.com/day32/api/me ─────────────────────────────────────▶ LearnerBrain
                                                                                                  (one Durable Object per person,
                                                                                                   its own SQLite)
```

- **Worker:** `src/index.ts` routes the MCP host (the root alias for resource metadata, and a bare `/` for MCP clients), then hands everything to the OAuth provider.
- **OAuthProvider:** `@cloudflare/workers-oauth-provider` is the OAuth server for MCP clients. It owns discovery, `/token` and `/register`, and checks the token on every request to `/mcp`.
- **Sign-in:** `/authorize` shows a consent page, then sends the person to the shared WorkOS AuthKit app. Back on `/callback`, a page shows which account they're signing in with, with a button that signs out of AuthKit (back to `/switch-account`) to pick another. The token carries the WorkOS user id.
- **MCP handler:** `createMcpHandler` from `agents`, with a new server per request. Each tool reaches the signed-in person's brain by their WorkOS user id.
- **LearnerBrain:** one Durable Object per WorkOS user id with its own SQLite, so nothing is shared between people and deleting an account is one wipe.

The install page in `landing/` is served at the MCP host's root in a browser. The REST API answers under `/day32/api` on both `build40for40.com` and the MCP host, and today has only `/me`.

## Tools

| Tool | Does |
| --- | --- |
| `open_day32` | Call first. Returns the guide and a short summary of what the brain holds |
| `recall` | Searches the vault with full-text search |
| `read_wiki` | Reads one vault page by path |
| `show_screen` | Opens the MCP App screen |
| `execute` | Runs a short JavaScript function against the `brain.*` API. The only way the model saves anything |

All but `execute` are read-only, so ChatGPT doesn't ask before using them, and all but `execute` return their data as JSON in `structuredContent` too.

`execute` runs the script in a Dynamic Worker (the `LOADER` binding) with no network and nothing in scope but `brain`, whose methods are bound to the signed-in person on the host. Each call is checked against the zod schemas in `src/contract.ts` and saves as it runs.

| `brain.*` method | Does |
| --- | --- |
| `recall` | The same search as the `recall` tool, as structured data |
| `readPage` | One page by path, with its links and what links to it |
| `remember` | Saves one lasting fact to `MEMORY.md` |
| `writePage` | Creates or replaces a page |

Only `remember` and `writePage` write.

The screen is an [MCP App](https://modelcontextprotocol.io/extensions/apps/overview) at `ui://day32/screen.html`, one self-contained HTML page that Claude and ChatGPT draw in a sandboxed frame. It's an unbranded shell for now. Its one tool, `screen_refresh`, has `visibility: ["app"]` so the model never sees it, and re-reads the same state `show_screen` returns.

The page lives in `screen/`. `scripts/build-screen.mjs` bundles it with esbuild into one inline script and writes `src/mcp/screen-html.generated.ts`, which is gitignored. `test`, `typecheck`, and wrangler's `build` step before `dev` and `deploy` all run it, or run it on its own with `pnpm --filter @day32/mcp screen`.

## Memory

| Where | What | Written by |
| --- | --- | --- |
| `files` | The markdown vault, one row per page | `brain.writePage`, and `brain.remember` for `MEMORY.md` |
| `file_versions` | Every change to a page, with who made it | Code, on every write |
| `links` | The `[[wikilinks]]` between pages | Code, rebuilt after each page write |
| `recall_index` | An FTS5 copy of the pages, with stemming and BM25 | Code, on every write |

`MEMORY.md` holds a `## Remembered` list, one `- <fact> (remembered YYYY-MM-DD)` line per fact, written only by `brain.remember`, which skips a fact that's already there. `brain.writePage` can't touch it.

Code enforces the limits: page paths are letters, digits, `-` and `_`, at most four folders deep and 120 characters, ending `.md`. Pages are up to 20,000 characters, there are at most 200, and the newest 50 versions of each are kept.

## Develop

From the repo root:

```sh
pnpm install
pnpm --filter @day32/mcp dev         # wrangler dev, with secrets read from .dev.vars
pnpm --filter @day32/mcp test        # builds the screen, then the tests, no network
pnpm --filter @day32/mcp typecheck   # builds the screen, then tsc for the Worker and the screen
pnpm --filter @day32/mcp screen      # just the screen build
pnpm --filter @day32/mcp types       # regenerate worker-configuration.d.ts
```

Copy `.dev.vars.example` to `.dev.vars` for local secrets. It points sign-in at the staging WorkOS client and `MCP_RESOURCE` at `http://localhost:8787/mcp`, so put the staging WorkOS key in it. See [docs/architecture.md](../../docs/architecture.md). `WORKOS_API_KEY` is only needed for sign-in and account deletion, and nothing calls a model yet, so `ANTHROPIC_API_KEY` can stay empty. Run wrangler as `pnpm --filter @day32/mcp wrangler <args>`, never `npx wrangler`. Tests fake WorkOS.

## Connect it

The MCP URL will be `https://day32.build40for40.com/mcp`, a placeholder until the app is named. It isn't live yet, so these steps work once the Worker is deployed. Sign in with your 40 for 40 WorkOS account when asked. The install page at the MCP host's root has the same steps.

### Claude

1. Open Settings, then Connectors, and add a custom connector.
2. Name it Day 32 and paste the MCP URL.
3. Sign in, then start a chat. Claude calls `open_day32` first.

Or install the skill in `plugin/skills/day32/SKILL.md`, which tells Claude when to reach for the connector. It's generated from the instructions package with `pnpm --filter @day32/instructions skill`.

### ChatGPT

1. Turn on developer mode under Settings, then Apps, then Advanced.
2. Create an app (connector) with the same MCP URL and sign in.
3. Start a chat and ask it to use Day 32.
