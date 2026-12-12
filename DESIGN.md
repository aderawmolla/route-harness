# DESIGN (routed-harness)

Prove on held-out SWE-rebench tasks what model routing saves and what it costs. Null hypothesis: routing does not help until traces say otherwise.

## Engines and shared interface

Both engines implement `RoutingEngine` in `src/engine/interface.ts`:

`advise(sessionState) → { provider, modelId, effort, confidence, reason }`

Advice only. Engine A (`src/engine/engine-a.ts`) is deterministic: path hints, first-turn keywords, step-down when signals are quiet. No LLM. Engine B (`src/engine/engine-b.ts`) calls a hosted advisor (Pi `classify()` if Jev is in the catalog, otherwise a short Gemini Flash-Lite HTTP call). Its tokens, latency and dollars are recorded on the decision via `onUsage`. Swap with `ROUTED_HARNESS_ENGINE=engine-a|engine-b`. Policy does not change.

Floors, **step-up** (≥2 live signals → strong), no-switch, cost ceiling, **cold-cache prefer-cheaper**, and step-down veto live in `src/policy/apply.ts` and `src/routing/decide.ts`, **after** `advise()`. An engine cannot go below a path floor or skip a step-up. Task text is not an input to the floor matcher.

## Two routing levels

**1. Between LLM calls (same Pi session).** Implemented as `pi.registerVirtualModel({ provider: "routed", id: "best" })`. Pi calls `route()` before every request when the session is on `routed/best` (docs: `docs/virtual-models.md` in Pi 1.8.0). Context the engine sees: turn index, task text, touched paths, runtime signals, prefix token estimate (`ctx.getContextUsage()`), cache warmth, current physical model, spend, compaction flag. Context `route()` also receives `reason` (`user` / `continuation` / `retry` / `direct`), `previous` physical model, and `messages`. We do **not** rewrite `messages`. `before_provider_request` is unused for mutation.

**2. Fresh-context sub-tasks.** When policy allows (`subtask.enabled`, prefix ≥ `min_prefix_tokens`), `decide()` writes a spec under `.pi/routed-harness/subtasks/` **and** runs a **child routing pass** on a cold-cache snapshot (`childStateFromSpec`): the child's prompt is the spec markdown only; parent messages and prompt-cache are not copied. The child decision (model, stay/switch at cold prefix) is written to `<id>.execution.json`. Harbor `--print` still does not spawn a second Pi process; the child pass is the executable routing level. A host spawn is opt-in (`ROUTED_SUBTASK_SPAWN=1`).

## Switch-cost model

Before any accepted model change, `src/cost/estimator.ts` logs **stay** and **switch** (USD):

- Prefix tokens × cache-read price if same provider+model, cache warm, TTL not expired, and no compaction since the last write.
- Otherwise prefix tokens × **cache-write** (5‑minute Anthropic 1.25× input; OpenAI 30‑minute 1.25× input on this pool) plus new uncached input × input price plus expected output × output price.
- Cache is **never** assumed to transfer across providers or model ids (`cross_provider_cache: false`).
- Prices: `config/model_prices.yaml`, sourced 2026-12-11 from Anthropic and OpenAI pricing pages. Refusing to invent a missing row.

A step-down is vetoed when `switch.usd ≥ stay.usd` **and** the stay cache is still **warm** (`step_down.cost_model_may_veto`). If stay is already cold, policy prefers the cheaper model (`cold_cache.prefer_cheaper`) and decide() does not apply that veto. Step-up and path floors still switch when more expensive.

## What a switch loses

Logged on every decision as `switch_loses`:

- Prompt-cache for the previous provider/model (prefix rewritten at cache-write price).
- Prior model's thinking blocks. Pi 1.8.0 changelog: model switching drops thinking blocks from earlier assistant messages of a different model; they are not sent as text.
- If the current agent run has not settled, the in-flight snapshot may still use the old provider (Pi issue #2701). `route()` is the next-request hook, not a mid-stream rewrite.

## Compaction

`session_before_compact` sets a no-switch flag. `session_compact` marks the cache **cold** (`compactionReset`). Pi compaction docs: summarization requests **disable prompt-cache writes**. After compact, the next call is a cache write even on the same model. We do not call compact ourselves.

## When a model change takes effect

On `routed/best`, Pi invokes `route()` immediately before the provider request. The physical model returned is the one that call uses. Test: `tests/next-llm-call.test.ts` asserts we register that hook and do not patch `before_provider_request` payloads; Pi 1.8.0 `virtual-models.md` states the timing. `/route off` calls `pi.setModel(physical)` so later calls never enter `route()`. `/route on` selects `routed/best` again.

## Credits

- Pi `@earendil-works/pi-coding-agent@1.8.0` — host, virtual-model API, `examples/extensions/jev-router.ts` (pattern only).
- Harbor `0.28.0` agent `pi` (`harbor.agents.installed.pi`). Our adapter `adapters.routed_pi:RoutedPi` only deploys the plugin; we did not fork Harbor. The folder is named `adapters/` so it does not shadow the `harbor` Python package.
- `pi-jev-router` (MIT) — not vendored. Engine B may call Jev through Pi's `classify()` if present; the policy, cost model, floors, traces and Engine A are ours.
