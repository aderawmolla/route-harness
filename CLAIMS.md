# CLAIMS

Each claim is limited to what the cited file actually shows. Confidence is 1 (guess) to 5 (held-out + trace). Held-out figures: [RESULTS.md](./RESULTS.md).

| ID | Claim | Confidence | Evidence |
|----|--------|------------|----------|
| C1 | Path floors apply **after** the engine. A “use cheap” engine answer cannot select economy on `src/payments/`. | 4 | `tests/policy.test.ts`; `src/policy/apply.ts` |
| C2 | `payments/` matches `src/payments/refunds.py`, not only paths that start with `payments/`. | 4 | `tests/policy.test.ts`; `pathHitsFloor` |
| C3 | Stay-versus-switch treats a warm OpenAI prefix as **cold** on `google/gemini-2.5-flash-lite` (cache write, not cache read). | 4 | `tests/cost.test.ts`; `src/cost/estimator.ts` |
| C4 | Compaction is a cache reset: same-model call after `compactionReset` pays cache-write, not cache-read. | 4 | `tests/cost.test.ts`; `session_compact` in `src/index.ts` |
| C5 | `/route off` keeps the pinned physical model even if the engine asks to jump. | 4 | `tests/route-off.integration.test.ts`; `no_switch.routing_disabled` |
| C6 | Engines A and B share `RoutingEngine`; swapping B does not change floor behaviour. | 4 | `tests/engine.test.ts` |
| C7 | A model change on `routed/best` is chosen in `route()`, which Pi 1.8.0 runs before the next LLM request. | 4 | `tests/next-llm-call.test.ts`; Best `decisions.jsonl` / `traces/` on four held-out tasks. |
| C8 | Strongest allowed input price is ≥ 3× cheapest (`gpt-5.5` $5 vs `gemini-2.5-flash-lite` $0.10 per 1M; output $30 vs $0.40). | 5 | `config/model_prices.yaml`; Google and OpenAI list prices in Pi catalogs 2026-12-12 |
| C9 | Routing will save money or raise pass rate on the held-out SWE-rebench list. | 2 | [RESULTS.md](./RESULTS.md): Best spend ≪ A on completed rows; pass rate 0 on B/Best, 1/5 on A. No accuracy win shown. |
| C10 | Harbor Best trials load this extension. | 4 | `adapters/routed_pi.py`; four Best trials with `agent/routed-harness/decisions.jsonl`. |
| C11 | Pi 1.8.0's bundled `openai.json` has `promptCache: null` for `gpt-6-luna`, while OpenAI's 2026 pricing page lists 30‑minute cache writes at 1.25× uncached input. We priced from the public page, not from Pi's null. | 4 | `node_modules/@earendil-works/pi-ai/dist/providers/data/openai.json`; https://developers.openai.com/api/docs/pricing opened 2026-12-11; `config/model_prices.yaml` `cache_ttl_seconds: 1800` |
| C12 | Step-up (≥2 live signals → strong) is applied in `applyPolicy`, so a cheap engine answer cannot skip it. | 4 | `tests/policy.test.ts`; `tests/engine.test.ts` |
| C13 | A cold stay cache prefers the cheaper model at or above the path floor; a warm stay still requires quiet turns / may be cost-vetoed. | 4 | `tests/policy.test.ts`; `tests/decide.test.ts`; `src/policy/apply.ts` |

Weakest claim: **C9** (and C10). C9 is intentionally low. Do not quote a savings percentage.

**Ownership finding (C11):** Pi's catalog is not a pricing source of truth for OpenAI cache TTL on Luna. Using it would have made every OpenAI stay look like a guaranteed miss or an invented TTL. We logged actual `cacheRead`/`cacheWrite` from `message_end` separately from the estimate.
