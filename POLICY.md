# Routing policy (readable)

This is the human version of [policy.yaml](./policy.yaml). You do not need to read the code to use it.

**Policy version:** 2

Copperline runs this on Pi. The router may *suggest* a model. This policy is the last word.

## Allowed models

| Name in Pi | Role | When we use it |
|------------|------|----------------|
| `google/gemini-4-hydrogen` | Strong | Payments, auth, or when the job is failing |
| `google/gemini-3.8-flash` | Standard | Ordinary coding that is not on a sensitive path |
| `openai/gpt-6-luna` | Economy | Cheap default when nothing above applies |

These are the only models the plugin may pick. Strongest list input ($1.50 / million tokens) is 15× the cheapest ($0.10); output is 15× as well. Two providers (Google and OpenAI).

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

## Step down

Move to a cheaper model only when **all** of these hold:

- those signals are quiet
- the path is not under a floor
- the cost model says switching is cheaper than staying, after the cache penalty

If rewriting the prompt on the cheap model would cost more than staying on the warm expensive prefix, we **stay**. That is deliberate.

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
