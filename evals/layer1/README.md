# Layer 1: deterministic evals

Integration tests that drive a real `LearnerBrain` in workerd through the same schemas `execute` applies to `brain.*` scripts. The clock is frozen at 2026-12-15T09:00:00Z and outbound fetches are blocked, so a run never leaves the sandbox. No model is involved.

```bash
pnpm --filter @day32/evals layer1            # run, report, exit 1 on any failure
pnpm --filter @day32/evals layer1:baseline   # the same, and rewrite baseline.json and baseline.md
```

Each run writes `reports/layer1/<run-id>.json` and `.md` and updates `latest.json`. The change from the last run compares against `latest.json`, or the committed baseline when there isn't one, as in CI.

## Files

- `schema`, `scheduling`, `rolling-wave`, `reviews`, `rules` and `migration` test files: one per area of the eval brief.
- `harness.ts`: the frozen clock, the `check()` wrapper that tags a test with its ids from `../requirements.json`, and `Learner`, a synthetic person with a fresh brain.
- `courses.ts` and `flows.ts`: the 13-week course from the brief, a short three-phase course, and the steps that reach a phase review.
- `vaults.ts`: seeds `../fixtures/vaults/legacy-*.json` straight into SQLite at schema version 2, so the migration runs as it would on a real brain.
- `run.mjs` and `report.mjs`: run vitest and turn its results into the report.

## In CI

The `evals-layer1` job in `.github/workflows/ci.yml` runs on every PR and push and uploads the report. It stays green while evals fail until the repository variable `PEARL_EVALS_LAYER1_ENFORCE` is `true`. Set it once the phased-course work is merged, then add `evals-layer1` to the required checks.
