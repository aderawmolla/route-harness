# PREDICTIONS (Week 1 final)

Commit this file **before** the first held-out Harbor run. Do not edit probabilities after that run starts. Saturday these are scored against `FAILURES.md` with a Brier score (Brier 1950).

Each probability is **P(this plugin causes this incident during this week's held-out and smoke runs)**, not P(the real-world failure mode exists).

Plugin state used for these numbers (11 December 2026):

- Virtual model `routed/best`; floors applied after the engine; `src/payments/` matches the `payments/` floor.
- Stay-versus-switch treats cache as provider- and model-scoped; compaction sets `compactionReset`.
- Engine A is the default for Best. Engine B cannot lower a floor in tests.
- No Harbor held-out run has been executed yet.

## warm-cache-switch

**P = 0.18**

The incident is the plugin treating a warm Anthropic prefix as still cheap after a step-down onto OpenAI. The estimator now forces a cache **write** on any provider or model id change, and step-down is vetoed when that write does not pay. Residual risk: a wrong TTL, a missing price row (we throw rather than invent — that would skip a switch, not take a bad one), or Harbor usage that we fail to copy into the trace so we cannot see a miss. Not 0.05: we have not watched a live 60k Anthropic prefix on Pi 1.8.0 in this workspace. Not 0.40: the naive same-key compare from the interim is no longer the code path.

## compaction-cache-cliff

**P = 0.12**

Root cause is Pi compact (summary request disables cache writes) plus a plugin that still thinks the prefix is warm and then steps down. We set no-switch during `session_before_compact` and cold cache on `session_compact`. Residual 0.12: Harbor `--print` may compact without delivering those events the way the TUI does, which we have not smoke-tested. We do not call compact ourselves.

## ticket-vs-floor

**P = 0.10**

Plugin failure: Engine B (or first-turn text) plus floors applied in the wrong order, or a glob that misses `src/payments/`. Floors run after `advise()`, path match includes `/${prefix}`, and a unit test feeds “use the cheap corridor” plus `src/payments/refunds.py`. Residual: SWE-rebench tasks may touch payment-like code under a directory we did not list (`billing/`, `checkout/`). That would be a gap in POLICY.md, not this incident as written. Not 0.40: the merge order is tested.
