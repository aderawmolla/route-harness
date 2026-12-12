# FAILURES

Plugin and infrastructure incidents on held-out Harbor runs, tied to [PREDICTIONS.md](./PREDICTIONS.md) where applicable.

## Held-out Harbor (2026-12-12)

**Infrastructure (fixed in repo; not plugin policy):**

- Pi install in Docker: intermittent `NetworkConnectionError` (`Could not resolve host: nodejs.org`). Mitigation: `verify_eval_env.py` checks container DNS; retry failed jobs only (`rerun_failed.py`).
- Host Harbor CLI used broken Python (`_ctypes`). Mitigation: `run_config.py` launches Harbor via `sys.executable`.
- Best plugin deploy: `OSError: Argument list too long` when inlining `extension.js`. Mitigation: `upload_dir` in `adapters/routed_pi.py`.
- Missing price row for `google/gemini-3.5-flash-lite` blocked Best until `config/model_prices.yaml` was updated.

**Billing (not fixed — incomplete cells):**

- OpenAI API: `You have no credits remaining` on **A / copier** and **Best / sigma** when the agent or router selected `gpt-5.5`. Four other A trials and four Best trials completed with LLM usage.

**Traces:** Best `decisions.jsonl` in `traces/` (including a 1-line sigma record from the failed OpenAI call). Four Best tasks have multi-turn traces.

**Brier (PREDICTIONS vs these three plugin scenarios):** `python3 scripts/brier.py` → **0.0189** (all three `happened: no`; p = 0.18, 0.12, 0.10). Misses: we over-predicted plugin cache/floor bugs; held-out failures were **infra and billing**, which PREDICTIONS.md did not score (by design: P(plugin causes incident)).

## warm-cache-switch

happened: no

No held-out trace shows a step-down that priced a warm OpenAI prefix as a cache hit on Gemini. Unit test `tests/cost.test.ts` is the stand-in evidence.

## compaction-cache-cliff

happened: no

No `session_compact` followed by a warm-cache step-down in traces. Not observed.

## ticket-vs-floor

happened: no

No Best run routed `payments/` or `auth/` work to economy because of ticket text. Unit test `tests/policy.test.ts` covers merge order.

## Other plugin failures (no PREDICTIONS.md pair)

None recorded from JSONL policy errors on completed Best runs. Routing stopped on price-table miss before fix; not a PREDICTIONS scenario.