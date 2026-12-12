# RESULTS (held-out only)

Ids: [HELDOUT.md](./HELDOUT.md) only. No other tasks.

**How figures were computed:** `python3 scripts/report.py --jobs-dir runs` on the **newest** Harbor trial per `(config, task id)`. Pass = Harbor `verifier/report.json` `resolved`. Cost and tokens = Harbor `result.json` `agent_result` (provider-reported). Switches = Best `decisions.jsonl` model-id changes. Wall-clock = `started_at`–`finished_at` on the trial.

**Pool:** A = `openai/gpt-5.5` (routing off). B = `google/gemini-3.5-flash-lite` (routing off). Best = `routed/best` + Engine A.

**Where Best did worse than A:** Best **pass rate 0/5** vs A **1/5**. Best spend is lower because sessions stayed on economy / ended early, not because routing solved more tasks. **Do not treat Best as a quality win.**

**Incomplete cells (still listed):** A/`copier-org__copier-2646` and Best/`sigma67__ytmusicapi-909_interface` — OpenAI *no credits remaining* on `gpt-5.5`; `n_input_tokens` = 0. Cost treated as **0**. Rows still present so no HELDOUT id is missing. These two cells were **not** invented or rerun; filling them needs working OpenAI billing (`python3 scripts/rerun_failed.py --config A|Best --run`).

**Plugin vs this table:** Harbor trials below were collected before policy v3 (step-up moved into `applyPolicy`; explicit `cold_cache.prefer_cheaper`). Numbers were not regenerated.

**Median LLM-call latency:** Pi `durationMs` scraped from session JSONL by `report.py` (Harbor `result.json` has no per-call latency). Values below are median of those samples per config’s five newest trials.

## Configuration totals

| Config | Passed / 5 | Cost USD (paid) | Cost per passed | Cached in | Uncached in | Output | Cache hit | Median latency ms | Switches |
|--------|------------|-----------------|-----------------|-----------|-------------|--------|-----------|-------------------|----------|
| A | 1 | 3.857 | 3.86 | 3,676,928 | 214,376 | 31,546 | 0.945 | 1350 | 0 |
| B | 0 | 0.242 | n/a (0 passed) | 1,438,321 | 346,324 | 38,158 | 0.806 | 705 | 0 |
| Best | 0 | 0.063 | n/a (0 passed) | 169,652 | 158,880 | 4,040 | 0.516 | 682 | 3 |

A totals exclude the incomplete copier trial (all zeros). Best totals exclude incomplete sigma (zeros). Cache hit = cached / (cached + uncached).

## Every held-out id × A, B, Best

Pass is `resolved`; wall_s is trial wall-clock.

### nesquena__hermes-webui-330_interface

| Cfg | Pass | Cost | Cached | Uncached | Output | Hit | Wall s | Lat ms | Sw |
|-----|------|------|--------|----------|--------|-----|--------|--------|-----|
| A | fail | 1.380 | 1,433,600 | 79,076 | 8,913 | 0.948 | 255 | 195 | 0 |
| B | fail | 0.027 | 165,247 | 61,247 | 1,455 | 0.730 | 115 | 754 | 0 |
| Best | fail | 0.005 | 0 | 14,272 | 158 | 0.000 | 157 | 592 | 1 |

Trials: `runs/A/2026-12-12__04-06-58/…VHaCnk4`, `runs/B/2026-12-12__03-40-49/…W7Mr4VB`, `runs/Best/2026-12-12__12-12-41/…v3KjtTS`.

### pyinfra-dev__pyinfra-1679_interface

| Cfg | Pass | Cost | Cached | Uncached | Output | Hit | Wall s | Lat ms | Sw |
|-----|------|------|--------|----------|--------|-----|--------|--------|-----|
| A | **pass** | 0.476 | 217,600 | 30,268 | 7,194 | 0.878 | 200 | 1599 | 0 |
| B | fail | 0.081 | 410,790 | 73,988 | 18,540 | 0.847 | 185 | 694 | 0 |
| Best | fail | 0.021 | 28,428 | 46,094 | 2,408 | 0.381 | 123 | 682 | 1 |

### copier-org__copier-2646

| Cfg | Pass | Cost | Cached | Uncached | Output | Hit | Wall s | Lat ms | Sw |
|-----|------|------|--------|----------|--------|-----|--------|--------|-----|
| A | fail (incomplete) | 0 | 0 | 0 | 0 | — | 232 | 1351 | 0 |
| B | fail | 0.060 | 445,771 | 83,878 | 8,671 | 0.842 | 245 | 705 | 0 |
| Best | fail | 0.035 | 141,224 | 95,010 | 950 | 0.598 | 164 | 456 | 0 |

### olofk__fusesoc-776_interface

| Cfg | Pass | Cost | Cached | Uncached | Output | Hit | Wall s | Lat ms | Sw |
|-----|------|------|--------|----------|--------|-----|--------|--------|-----|
| A | fail | 0.692 | 669,952 | 32,947 | 6,404 | 0.953 | 255 | 994 | 0 |
| B | fail | 0.041 | 224,839 | 58,979 | 6,804 | 0.792 | 157 | 881 | 0 |
| Best | fail | 0.002 | 0 | 3,504 | 524 | 0.000 | 140 | 1302 | 1 |

### sigma67__ytmusicapi-909_interface

| Cfg | Pass | Cost | Cached | Uncached | Output | Hit | Wall s | Lat ms | Sw |
|-----|------|------|--------|----------|--------|-----|--------|--------|-----|
| A | fail | 1.309 | 1,355,776 | 72,085 | 9,035 | 0.950 | 283 | 1350 | 0 |
| B | fail | 0.033 | 191,674 | 68,232 | 2,688 | 0.737 | 85 | 215 | 0 |
| Best | fail (incomplete) | 0 | 0 | 0 | 0 | — | 148 | 1918 | 0 |

Best traces: [traces/](./traces/). Regenerated with `python3 scripts/collect_traces.py`.
