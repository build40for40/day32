# Pearl architecture

How Pearl, the Day 32 MCP server, is put together and which outside services it depends on: what was set up, where, and how to redo it. The contract (routes, tables, tools, signatures) is in [spec.md](spec.md), and what was ported from Day 24 is in [plan.md](plan.md).

## The shape

```
ChatGPT / Claude
   │  MCP over HTTPS, OAuth token issued by this Worker
   ▼
pearl.build40for40.com/mcp ──▶ day32-mcp Worker
                                 ├─ OAuthProvider ──── OAUTH_KV (clients, grants, tokens)
                                 ├─ /authorize, /callback, /switch-account ──▶ WorkOS AuthKit
                                 ├─ MCP handler ──▶ execute ──▶ LOADER (Dynamic Worker, no network)
                                 └─ LearnerBrain Durable Object, one per WorkOS user id, own SQLite
                                      └─ alarm: the dream pass ──▶ Anthropic (DREAM_MODEL)

build40for40.com/pearl/ ──▶ the same install page, with /pearl/mcp and the sign-in routes redirected to pearl.build40for40.com
build40for40.com/day32/api ──▶ the REST API
```

One Worker, `day32-mcp` in `workers/mcp`, does everything. It's its own OAuth server for MCP clients, and hands the actual sign-in to the shared WorkOS AuthKit app. Every token carries the WorkOS user id, and every tool call reaches that person's `LearnerBrain` and nothing else.

## Services

| Service | What | Where it's configured |
| --- | --- | --- |
| Cloudflare Worker | `day32-mcp` | `workers/mcp/wrangler.jsonc` |
| Custom domain | `pearl.build40for40.com`, the MCP host, matching `MCP_RESOURCE` | `wrangler.jsonc` routes, created on deploy |
| Zone routes | `build40for40.com/pearl` and `/pearl/*` (the install page), `build40for40.com/day32/api` and `/day32/api/*` (REST) | `wrangler.jsonc` routes |
| Durable Object | `LearnerBrain`, binding `LEARNER_BRAIN`, SQLite backed | `wrangler.jsonc` migration `v1` |
| Workers KV | `day32-oauth`, binding `OAUTH_KV`, id `2ee880831e7e4f65bbfaeb9a90485cd5` | `wrangler.jsonc` |
| Dynamic Workers | binding `LOADER`, runs `execute` scripts | `wrangler.jsonc` |
| WorkOS AuthKit | the shared 40 for 40 application, production and staging | WorkOS dashboard, see below |
| Anthropic | the dream pass after `brain.reflect`, one call per reflection to `DREAM_MODEL` (`claude-opus-5-5`). Optional | `ANTHROPIC_API_KEY` secret, `DREAM_MODEL` var |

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
| Production | `client_01M6E5ZDQ9XBYYE28XYN7H3XTJ` | `https://pearl.build40for40.com/callback` | `https://pearl.build40for40.com/switch-account` |
| Staging | `client_01M6E5ZDCH31RFHPJTD8N5JQZY` | `http://localhost:8787/callback` | `http://localhost:8787/switch-account` |

- **Redirect URI:** where AuthKit sends someone back after they sign in. The Worker builds it from `MCP_RESOURCE`, so it always matches the MCP host.
- **Logout URI:** where AuthKit lands someone after "switch account" signs them out. WorkOS refuses any `return_to` that isn't on this list.

The production URIs were first added for `day32.build40for40.com` and replaced with the `pearl.build40for40.com` ones once the app was named, all on 15 December 2026.

Both lists are replaced whole on every save, whether in the WorkOS dashboard (Redirects, under the AuthKit application) or through the WorkOS MCP server (`setRedirectUris` and `setAuthkitApplicationLogoutUris`). Send every existing entry back with its id, and dry-run first. Other days' apps share these lists.

### Secrets

| Secret | Production | Local `.dev.vars` |
| --- | --- | --- |
| `WORKOS_API_KEY` | the `WORKOS_API_KEY` org secret, sent by the deploy | the staging key (`WORKOS_API_KEY_STAGING`) |
| `ANTHROPIC_API_KEY` | the `ANTHROPIC_API_KEY` org secret, sent by the deploy | optional |

Without `WORKOS_API_KEY`, sign-in answers 503 and everything else still runs. Without `ANTHROPIC_API_KEY`, `brain.reflect` queues no dream and no proposals appear, and every tool still works. The deploy only sends a secret that's set, and leaves the Worker's value alone otherwise.

## Local development

```bash
cp workers/mcp/.dev.vars.example workers/mcp/.dev.vars
```

Fill in `WORKOS_API_KEY` with the staging key, then:

```bash
pnpm --filter @day32/mcp dev
```

The `dev` script passes `--local-upstream localhost:8787`, because otherwise `wrangler dev` rewrites every request to the first route's host (`build40for40.com`) and nothing matches `MCP_RESOURCE`. `.dev.vars` overrides two of `wrangler.jsonc`'s vars (and can override `DREAM_MODEL`): `WORKOS_CLIENT_ID` points at the staging client and `MCP_RESOURCE` at `http://localhost:8787/mcp`, so the callback is `http://localhost:8787/callback`, which is on the staging allowlist. Connect an MCP client such as the MCP Inspector to `http://localhost:8787/mcp`. The install page is at `http://localhost:8787/`.

The landing page's `pnpm dev` also uses port 8787, so run one or the other. Sign-in only works on 8787, because that's the port WorkOS knows.

## Deploy

Pushes to `main` deploy the landing page and then `day32-mcp`, sending `WORKOS_API_KEY` and `ANTHROPIC_API_KEY` from the organisation secrets. Deploying `day32-mcp` creates the `pearl.build40for40.com` custom domain and its DNS record, and the `build40for40.com/pearl` and `/day32/api` routes. Cloudflare gives no preview URL to a Worker with a Durable Object, so PRs only dry-run it.

If the host ever changes, update `MCP_RESOURCE` and the custom domain route, and swap the production WorkOS redirect and logout URIs first, or sign-in fails at WorkOS.
