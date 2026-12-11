# Memo

To: Maya Okonkwo, VP Engineering, Copperline  
From: TRP2 embed (routed-harness)  
Date: 11 December 2026  
Re: Week 1 recommendation on model routing

**Recommendation: do not turn routing on for Copperline engineers this week.** Keep Config A (`anthropic/claude-sonnet-5-5`, default effort) as the fleet default until the shared held-out SWE-rebench list is run as A, B and Best and RESULTS.md shows a save that survives accuracy. We have a working plugin and tests. We do not have held-out pass/fail or dollar figures. Inventing them would be worse than waiting.

What routing would save and cost, on **these** tasks: unknown. The held-out ids are not in HELDOUT.md yet, so there is no table. On paper, Luna is 20× cheaper per input token than Sonnet 5.5, but a switch off a warm Anthropic prefix pays a cache write and drops thinking blocks. Our estimator refuses a step-down that does not beat that penalty. Until Harbor reports cached vs uncached tokens per id, treat “routing saves money” as unproven.

What an engineer will see: Pi model `routed/best`. Footer: virtual name plus the physical model of the last call. `/route` prints engine, policy version, recent decisions (which rule fired, stay vs switch dollars). End of task: a receipt with model mix, estimated vs actual cost, cache hit rate, switch count, and a Config A counterfactual that **reprices the same tokens** — not a replay. Sensitive trees `payments/` and `auth/` cannot fall below Sonnet, even if a ticket says “use cheap.”

How to turn it off: `/route off` pins the **current physical** model; later LLM calls do not enter the router. `/route on` restores `routed/best`. Kill switch for a job: `ROUTED_HARNESS=off`, or run Harbor with `-m anthropic/claude-sonnet-5-5` (Config A) and never select `routed/best`. Jamie’s runbook: that flag, not a boolean in a dashboard.

We will update this memo with RESULTS.md after the Friday id list is executed. If Best loses to A on passes, the recommendation stays “leave it off.”
