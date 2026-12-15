# Pearl evals

Checks that Pearl's MCP server and its skills plan, schedule and review courses the way [docs/spec.md](../docs/spec.md) says. Every learner here is synthetic: never point an eval at a real person's vault.

## Layer 1: deterministic

Runs in workerd against a real `LearnerBrain` and its SQLite, with the clock frozen at 2026-12-15T09:00:00Z (Europe/London). No model is involved. It covers the schema, scheduling, rolling-wave planning, phase reviews, the rules that must not change and the migration of courses saved before phases.

```bash
pnpm --filter @day32/evals layer1
pnpm --filter @day32/evals layer1:baseline
```

CI runs it on every PR and push, in the required `check` job. `layer1:baseline` also saves the run as `reports/layer1/baseline.json`, the line later runs compare against.

## Layer 2: behavioural

A model under test talks to a simulated learner through the real MCP server, with Pearl's production tools and skills. The learner is a separate model with a persona card and hidden facts it reveals only when asked. Each scenario runs several times and reports a pass rate, because behaviour isn't deterministic.

Grading prefers code checks on tool calls and vault changes, then transcript checks, then an LLM judge with a fixed rubric for anything qualitative. Grader and learner prompts live only here and never import skill or guide text.

```bash
pnpm --filter @day32/evals layer2
```

It needs `ANTHROPIC_API_KEY`. Without one it writes a skipped report and exits cleanly. Options:

- `--runs 5`: runs per scenario (5 by default).
- `--scenarios S1,S12`: only these scenarios.
- `--concurrency 3`: conversations at once (as many as `--runs` by default).
- `--enforce`: exit non-zero when a scenario is below its threshold (80%, or 100% for S4 and S12).

```bash
pnpm --filter @day32/evals layer2:dry --runs 1
pnpm --filter @day32/evals layer2:calibrate
pnpm --filter @day32/evals test
```

The dry run swaps both models for scripted ones, so it checks the plumbing end to end for free, not Pearl's behaviour. Calibration grades the hand-labelled transcripts in `judge/calibration/` with the judge and reports how often it agrees with the labels. `test` runs the harness's own unit tests.

In CI, `.github/workflows/evals.yml` runs Layer 2 nightly and when skills, instructions or the brain change, with the organisation's `ANTHROPIC_API_KEY`. Run it by hand from the Actions tab, with `pearl_ref` to test an older Pearl against today's evals.

## Fixtures

- `fixtures/personas/*.json`: one simulated learner per scenario, shaped by `fixtures/schema/persona.schema.json`.
- `fixtures/vaults/*.json`: the state a scenario starts from, shaped by `fixtures/schema/vault.schema.json`. A course marked `legacy` is seeded in the shape saved before phases, to test the migration.
- `requirements.json`: the ids every check is tagged with, from the feature spec (`R*`, `AT*`, `RULE-*`) and the scenarios (`S*`).

## Reports

Each run writes `reports/<layer>/<run-id>.json` and `.md`, and updates `latest.json`, which the next run compares against. A report gives the pass rate per scenario, each failing check with its requirement ids and a transcript excerpt, and tokens per run and for the whole suite.
