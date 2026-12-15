# Day 32: Pearl

Pearl is a learning companion inside Claude and ChatGPT, for when you know something's wrong but cannot articulate it. Tell it what feels off. It works out where you are and where you want to be, builds a course at your level and changes it as you learn. Day 32 of [40 for 40](https://build40for40.com), built live on Twitch from London.

Add `https://pearl.build40for40.com/mcp` to Claude or ChatGPT as a connector. The install page at [pearl.build40for40.com](https://pearl.build40for40.com) (also at [build40for40.com/pearl](https://build40for40.com/pearl/)) walks through it.

## Develop

```sh
pnpm install
pnpm dev        # the landing page, at http://localhost:8787/day32/
pnpm test       # every package's tests
pnpm typecheck
```

Pearl's MCP server is a Worker in [workers/mcp](workers/mcp/README.md), which also says how to run it locally. The design is in [docs/plan.md](docs/plan.md), the contract in [docs/spec.md](docs/spec.md) and the setup in [docs/architecture.md](docs/architecture.md).

## Deploy

The Day 32 page is live at https://build40for40.com/day32/. Merging to `main` deploys the landing page and the MCP Worker (`day32-mcp`, serving Pearl at `pearl.build40for40.com` and `build40for40.com/pearl/`), and every pull request gets a preview link for the landing page in a comment.

## Licence

[MIT](LICENSE). Use it, fork it, ship it.
