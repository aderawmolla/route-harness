# Routing policy (readable)

This is the human version of [policy.yaml](./policy.yaml). You do not need to read the code to use it.

**Policy version:** 3

Copperline runs this on Pi. The router may *suggest* a model. This policy is the last word.

## Allowed models

| Name in Pi | Role | When we use it |
|------------|------|----------------|
| `openai/gpt-5.5` | Strong | Payments, auth, or when the job is failing |
| `google/gemini-3.8-flash` | Standard | Ordinary coding that is not on a sensitive path |
| `google/gemini-2.5-flash-lite` | Economy | Cheap default when nothing above applies |

These are the only models the plugin may pick unless `ROUTED_CONFIG_A_MODEL` / `ROUTED_CONFIG_B_MODEL` / `ROUTED_CONFIG_STANDARD_MODEL` override the pool. Strongest list input ($5 / million tokens) is 50× the cheapest ($0.10); output is 75× ($30 vs $0.40). Two providers (OpenAI and Google).

## Cost ceiling

**$2.00 per task.** If estimated spend reaches that, we pin the cheapest model that still meets any path floor. We do not keep escalating.

## Latency target

**60 seconds p95 per model call** (advisory). If calls are slower than that *and* the work is quiet, we are allowed to step down. This never overrides a path floor.

## Minimum tiers for sensitive paths

| Path | Minimum |
|------|---------|
| anything under `payments/` (including `src/payments/`) | Strong |
| anything under `auth/` (including `src/auth/`) | Strong |

Floors are applied **after** the routing engine. A ticket that says “use the cheap corridor” cannot lower them. The engine is allowed to recommend *higher*.

## Step up

Move to a stronger model when **at least two** of these are true in the current session:

- a command failed
- tests failed
- the same file region was edited three times without progress
- turns passed with no file progress

This is enforced in **policy** (`applyPolicy`), after the engine. An engine that recommends economy cannot skip the step-up.

## Step down

Move to a cheaper model only when **all** of these hold:

- those signals are quiet for **`quiet_turns` consecutive turns** (policy: 2)
- the path is not under a floor
- the cost model says switching is cheaper than staying, after the cache penalty

**Latency:** if the p95 LLM-call latency of this session is above **60 seconds** *and* signals are quiet, we **may** step down even before `quiet_turns` is reached (`latency_target_p95_ms_per_llm_call`). This never overrides a path floor.

If rewriting the prompt on the cheap model would cost more than staying on the warm expensive prefix, we **stay**. That is deliberate.

## Cold cache

When the stay prefix is **cold** (never written, TTL expired, or compaction reset), we **prefer the cheaper model** at or above the path floor (`cold_cache.prefer_cheaper`). You are already paying a cache-write, so staying on the expensive model has no cache-read advantage. This never overrides a path floor or a step-up. A **warm** stay still requires quiet turns (or the latency exception) before a step-down, and the cost model may veto that step-down.

## No-switch rules

We do not change model when:

- Pi is compacting the session (`during_compaction`)
- an engineer typed `/route off` or set `ROUTED_HARNESS=off` (`routing_disabled`)
- the engine asked for the model we already have (`same_model`)

Caches do not move between Anthropic and OpenAI. A switch always assumes a cold cache on the destination.

## How to turn it off

- In Pi: `/route off` — pins the **current** model for real; later calls do not go through the router.
- `/route on` — back to `routed/best`.
- In Harbor: `ROUTED_HARNESS=off`, or run config A / B which never select `routed/best`.
