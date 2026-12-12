# Memo

To: Maya Okonkwo, VP Engineering, Copperline  
From: TRP2 embed (routed-harness)  
Date: 12 December 2026  
Re: Week 1 recommendation on model routing

**Recommendation: do not turn routing on for Copperline engineers this week.** Keep Config A (`openai/gpt-5.5`, default effort) as the fleet default. Held-out A/B/Best on the program five ids is in [RESULTS.md](./RESULTS.md): routing (Best) did **not** improve pass rate (0/5 vs 1/5 on A); reported spend on completed Best rows is much lower than A but agents did not solve tasks. Two cells lacked OpenAI credits (A/copier, Best/sigma).

On **these** tasks, treat “routing saves money *and* keeps quality” as **unproven**. A warm-prefix switch still pays cache-write and drops thinking blocks; the estimator can veto a step-down. See traces for rule-level behaviour on four Best tasks.

What an engineer will see: Pi model `routed/best`. Footer: virtual name plus the physical model of the last call. `/route` prints engine, policy version, recent decisions (which rule fired, stay vs switch dollars). End of task: a receipt with model mix, estimated vs actual cost, cache hit rate, switch count, and a Config A counterfactual that **reprices the same tokens** — not a replay. Sensitive trees `payments/` and `auth/` cannot fall below the **strong** tier (`openai/gpt-5.5`), even if a ticket says “use cheap.”

How to turn it off: `/route off` pins the **current physical** model; later LLM calls do not enter the router. `/route on` restores `routed/best`. Kill switch for a job: `ROUTED_HARNESS=off`, or run Harbor with `-m openai/gpt-5.5` (Config A) and never select `routed/best`. Jamie’s runbook: that flag, not a boolean in a dashboard.

If Best later beats A on pass rate at similar cost, revisit; with the current table, leave routing off.
