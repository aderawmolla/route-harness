# CLAIMS

Each claim is limited to what the cited file actually shows. Confidence is 1 (guess) to 5 (held-out + trace). Nothing here reaches beyond the held-out runs we do not yet have.

| ID | Claim | Confidence | Evidence |
|----|--------|------------|----------|
| C1 | Path floors apply **after** the engine. A “use cheap” engine answer cannot select economy on `src/payments/`. | 4 | `tests/policy.test.ts`; `src/policy/apply.ts` |
| C2 | `payments/` matches `src/payments/refunds.py`, not only paths that start with `payments/`. | 4 | `tests/policy.test.ts`; `pathHitsFloor` |
| C3 | Stay-versus-switch treats a warm Google prefix as **cold** on `openai/gpt-6-luna` (cache write, not cache read). | 4 | `tests/cost.test.ts`; `src/cost/estimator.ts` |
| C4 | Compaction is a cache reset: same-model call after `compactionReset` pays cache-write, not cache-read. | 4 | `tests/cost.test.ts`; `session_compact` in `src/index.ts` |
| C5 | `/route off` keeps the pinned physical model even if the engine asks to jump. | 4 | `tests/route-off.integration.test.ts`; `no_switch.routing_disabled` |
| C6 | Engines A and B share `RoutingEngine`; swapping B does not change floor behaviour. | 4 | `tests/engine.test.ts` |
| C7 | A model change on `routed/best` is chosen in `route()`, which Pi 1.8.0 runs before the next LLM request. | 3 | `tests/next-llm-call.test.ts`; Pi `docs/virtual-models.md`. Not yet confirmed with a live provider log in this workspace. |
| C8 | Strongest allowed input price is ≥ 3× cheapest (`gemini-4-hydrogen` $1.50 vs `gpt-6-luna` $0.10 per 1M; same ratio on output). | 5 | `config/model_prices.yaml`; Google and OpenAI list prices in Pi catalogs 2026-12-11 |
| C9 | Routing will save money or raise pass rate on the held-out SWE-rebench list. | 1 | **No held-out runs.** Null hypothesis stands. RESULTS.md is empty of figures. |
| C10 | Harbor Best trials load this extension. | 2 | Adapter `adapters/routed_pi.py` writes `~/.pi/agent/extensions/routed-harness`. Not proven with a Harbor job log in this workspace. |
| C11 | Pi 1.8.0's bundled `openai.json` has `promptCache: null` for `gpt-6-luna`, while OpenAI's 2026 pricing page lists 30‑minute cache writes at 1.25× uncached input. We priced from the public page, not from Pi's null. | 4 | `node_modules/@earendil-works/pi-ai/dist/providers/data/openai.json`; https://developers.openai.com/api/docs/pricing opened 2026-12-11; `config/model_prices.yaml` `cache_ttl_seconds: 1800` |

Weakest claim: **C9** (and C10). C9 is intentionally low. Do not quote a savings percentage.

**Ownership finding (C11):** Pi's catalog is not a pricing source of truth for OpenAI cache TTL on Luna. Using it would have made every OpenAI stay look like a guaranteed miss or an invented TTL. We logged actual `cacheRead`/`cacheWrite` from `message_end` separately from the estimate.
