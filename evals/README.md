# Pearl evals

Checks that Pearl's MCP server and its skills plan, schedule and review courses the way [docs/spec.md](../docs/spec.md) says. Every learner here is synthetic: never point an eval at a real person's vault.

## Layer 1: deterministic

Runs in workerd against a real `LearnerBrain` and its SQLite, with the clock frozen at 2026-12-15T09:00:00Z (Europe/London). No model is involved. It covers the schema, scheduling, rolling-wave planning, phase reviews, the rules that must not change and the migration of courses saved before phases.

```bash
pnpm --filter @day32/evals layer1
```

## Layer 2: behavioural

A model under test talks to a simulated learner through the real MCP server, with Pearl's production tools and skills. The learner is a separate model with a persona card and hidden facts it reveals only when asked. Each scenario runs several times and reports a pass rate, because behaviour isn't deterministic.

Grading prefers code checks on tool calls and vault changes, then transcript checks, then an LLM judge with a fixed rubric for anything qualitative. Grader and learner prompts live only here and never import skill or guide text.

```bash
pnpm --filter @day32/evals layer2
```

It needs `ANTHROPIC_API_KEY`. Without one it writes a skipped report and exits cleanly.

## Fixtures

- `fixtures/personas/*.json`: one simulated learner per scenario, shaped by `fixtures/schema/persona.schema.json`.
- `fixtures/vaults/*.json`: the state a scenario starts from, shaped by `fixtures/schema/vault.schema.json`. A course marked `legacy` is seeded in the shape saved before phases, to test the migration.
- `requirements.json`: the ids every check is tagged with, from the feature spec (`R*`, `AT*`, `RULE-*`) and the scenarios (`S*`).

## Reports

Each run writes `reports/<layer>/<run-id>.json` and `.md`, and updates `latest.json`, which the next run compares against. A report gives the pass rate per scenario, each failing check with its requirement ids and a transcript excerpt, and tokens per run and for the whole suite.
