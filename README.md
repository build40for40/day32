# Day 32

A 40 for 40 app for when you know something's wrong but cannot articulate it. Day 32 of [40 for 40](https://build40for40.com), built live on Twitch from London.

## Develop

```sh
pnpm install
pnpm dev        # the landing page, at http://localhost:8787/day32/
pnpm test       # every package's tests
pnpm typecheck
```

The MCP server is a Worker in [workers/mcp](workers/mcp/README.md), which also says how to run it locally and connect it to Claude and ChatGPT. What the scaffold holds is in [docs/plan.md](docs/plan.md) and the contract in [docs/spec.md](docs/spec.md).

## Deploy

Live at https://build40for40.com/day32/. Merging to `main` deploys the landing page only for now, and every pull request gets a preview link for it in a comment. The MCP Worker is deployed once the app is named.

## Licence

[MIT](LICENSE). Use it, fork it, ship it.
