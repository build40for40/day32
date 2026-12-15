# Day 32 architecture

How the Day 32 MCP server is put together and which outside services it depends on: what was set up, where, and how to redo it. The contract (routes, tables, tools, signatures) is in [spec.md](spec.md), and what was ported from Day 24 is in [plan.md](plan.md).

## The shape

```
ChatGPT / Claude
   │  MCP over HTTPS, OAuth token issued by this Worker
   ▼
day32.build40for40.com/mcp ──▶ day32-mcp Worker
                                 ├─ OAuthProvider ──── OAUTH_KV (clients, grants, tokens)
                                 ├─ /authorize, /callback, /switch-account ──▶ WorkOS AuthKit
                                 ├─ MCP handler ──▶ execute ──▶ LOADER (Dynamic Worker, no network)
                                 └─ LearnerBrain Durable Object, one per WorkOS user id, own SQLite
```

One Worker, `day32-mcp` in `workers/mcp`, does everything. It's its own OAuth server for MCP clients, and hands the actual sign-in to the shared WorkOS AuthKit app. Every token carries the WorkOS user id, and every tool call reaches that person's `LearnerBrain` and nothing else.

## Services

| Service | What | Where it's configured |
| --- | --- | --- |
| Cloudflare Worker | `day32-mcp` | `workers/mcp/wrangler.jsonc` |
| Durable Object | `LearnerBrain`, binding `LEARNER_BRAIN`, SQLite backed | `wrangler.jsonc` migration `v1` |
| Workers KV | `day32-oauth`, binding `OAUTH_KV`, id `2ee880831e7e4f65bbfaeb9a90485cd5` | `wrangler.jsonc` |
| Dynamic Workers | binding `LOADER`, runs `execute` scripts | `wrangler.jsonc` |
| WorkOS AuthKit | the shared 40 for 40 application, production and staging | WorkOS dashboard, see below |
| Anthropic | optional, nothing calls a model yet | `ANTHROPIC_API_KEY` secret |

## How it was set up

### OAuth KV namespace

`@cloudflare/workers-oauth-provider` keeps registered MCP clients, grants and tokens in KV. The namespace was created on the shared Cloudflare account on 15 December 2026:

```bash
pnpm --filter @day32/mcp wrangler kv namespace create day32-oauth --update-config=false
```

Its id is in `wrangler.jsonc`. Day 24's equivalent is `day24-oauth`.

### WorkOS redirect and logout URIs

Day 32 reuses the shared AuthKit application, so it only needed its own URLs added to each environment's allowlists. Sign-in finishes on the server, so no web origin (CORS) entry is needed.

| Environment | Client id | Redirect URI | Logout URI |
| --- | --- | --- | --- |
| Production | `client_01M6E5ZDQ9XBYYE28XYN7H3XTJ` | `https://day32.build40for40.com/callback` | `https://day32.build40for40.com/switch-account` |
| Staging | `client_01M6E5ZDCH31RFHPJTD8N5JQZY` | `http://localhost:8787/callback` | `http://localhost:8787/switch-account` |

- **Redirect URI:** where AuthKit sends someone back after they sign in. The Worker builds it from `MCP_RESOURCE`, so it always matches the MCP host.
- **Logout URI:** where AuthKit lands someone after "switch account" signs them out. WorkOS refuses any `return_to` that isn't on this list.

Both lists are replaced whole on every save, whether in the WorkOS dashboard (Redirects, under the AuthKit application) or through the WorkOS MCP server (`setRedirectUris` and `setAuthkitApplicationLogoutUris`). Send every existing entry back with its id, and dry-run first. Other days' apps share these lists.

### Secrets

| Secret | Production | Local `.dev.vars` |
| --- | --- | --- |
| `WORKOS_API_KEY` | the `WORKOS_API_KEY` org secret, sent by the deploy | the staging key (`WORKOS_API_KEY_STAGING`) |
| `ANTHROPIC_API_KEY` | optional | optional |

Without `WORKOS_API_KEY`, sign-in answers 503 and everything else still runs.

## Local development

```bash
cp workers/mcp/.dev.vars.example workers/mcp/.dev.vars
```

Fill in `WORKOS_API_KEY` with the staging key, then:

```bash
pnpm --filter @day32/mcp dev
```

The `dev` script passes `--local-upstream localhost:8787`, because otherwise `wrangler dev` rewrites every request to the first route's host (`build40for40.com`) and nothing matches `MCP_RESOURCE`. `.dev.vars` overrides two of `wrangler.jsonc`'s vars: `WORKOS_CLIENT_ID` points at the staging client and `MCP_RESOURCE` at `http://localhost:8787/mcp`, so the callback is `http://localhost:8787/callback`, which is on the staging allowlist. Connect an MCP client such as the MCP Inspector to `http://localhost:8787/mcp`.

The landing page's `pnpm dev` also uses port 8787, so run one or the other. Sign-in only works on 8787, because that's the port WorkOS knows.

## Before the Worker goes live

CI typechecks, tests and dry-runs `day32-mcp` but doesn't deploy it yet. To ship it:

1. Settle the app name and host. If the host changes from `day32.build40for40.com`, update `MCP_RESOURCE` and add the new host's redirect and logout URIs to production WorkOS (and remove the old ones).
2. Add the custom domain route for the MCP host to `wrangler.jsonc`, as Day 24 does for `encorexl.build40for40.com`. Deploying creates the DNS record.
3. Add a deploy step for `workers/mcp` to `.github/workflows/ci.yml` that sends `WORKOS_API_KEY` (and `ANTHROPIC_API_KEY` once something calls a model).
