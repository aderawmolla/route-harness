# RESULTS (held-out only)

This file reports A, B and Best on the ids in [HELDOUT.md](./HELDOUT.md) and nothing else.

**Status:** no held-out Harbor runs yet. `HELDOUT.md` does not contain the program team's list. Numbers will come from `python3 scripts/report.py --jobs-dir runs` reading `runs/` and `traces/`. Hand-typed metrics are forbidden.

When runs exist, each row is: task id × configuration, with:

- pass / fail (Harbor verifier)
- total cost USD and cost per passed task (from provider-reported usage on the trial)
- cached input tokens, uncached input tokens, output tokens, cache hit rate
- median model-call latency, wall-clock time
- model switches (Best only; A and B must be 0)
- Best receipt (model mix, estimated vs actual, config-A counterfactual)

If Best is worse than A on pass rate or on cost-per-pass, that row will say so in plain language. Until then there is no figure to compare.
