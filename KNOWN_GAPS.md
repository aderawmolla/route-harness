# Known gaps

A gap grading finds that this file does not disclose caps every rubric row at 3. This list is meant to be complete.

## Held-out evaluation

- [ ] `HELDOUT.md` does not yet contain the program team's shared id list.
- [ ] No Harbor jobs in `runs/` for A, B, or Best. **RESULTS.md has no numbers.**
- [ ] `traces/` has no Best JSONL from held-out tasks.
- [ ] Brier score against held-out FAILURES.md cannot be computed from real trials yet. Offline tests are not held-out outcomes.

## Live Pi / Harbor

- [ ] `harbor` CLI and Docker evals were not smoke-tested in this workspace at implementation time.
- [ ] Plugin load inside a Harbor sandbox is implemented (`adapters/routed_pi.py`) but not proven by a job log (claim C10).
- [ ] Mid-run `setModel` vs in-flight snapshot (Pi issue #2701): we route with `registerVirtualModel.route()` to hit the **next request**, but we have no live stream-during-switch log of our own.
- [ ] Harbor `--print` may compact without the TUI `session_compact` events. If that happens, `compactionReset` would not fire (prediction residual on compaction-cache-cliff).
- [ ] Effort-only change vs prompt cache: we do not claim a hit or a miss; we keep the same-model cache key and log the assumption. No provider log yet.

## Product limits

- [ ] Fresh-context sub-tasks write a spec; Harbor print mode does not fork a new Pi session. Level-2 routing is therefore documented and estimated, not executed as a second agent.
- [ ] Engine B HTTP path needs `ANTHROPIC_API_KEY`. Without it, Engine B returns null and decide() uses Engine A / stay. Best default is Engine A.
- [ ] `pi-jev-router` is not vendored. Jev is used only if Pi's catalog has `typesafe/jev-latest`.
- [ ] Config A counterfactual prices the **same token counts** at Sonnet 5.5 rates. That is not a replay of Config A, so it over- or under-states if routing changed *how many* tokens were used.
- [ ] Sensitive-path floors cover `payments/` and `auth/` only. Other trees are unprotected.
- [ ] Pi catalog `openai.json` has `promptCache: null` for `gpt-6-luna` while OpenAI's 2026 pricing page lists 30‑minute writes. We used the public page (1800 s TTL), not Pi's null. If Pi's runtime cache accounting differs, estimates will drift — log actual `cacheRead`/`cacheWrite` from `message_end` and do not silent-correct.

## Security / runtime

- [ ] Host `pi` must not be the eval runner. Harbor Docker is the intended sandbox. `scripts/run_config.py` uses `-e docker`.
- [ ] API keys must never be committed. `.env` is gitignored.
