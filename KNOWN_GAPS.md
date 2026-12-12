# Known gaps

Disclosed caps and incomplete rubric rows.

## Held-out evaluation

- [x] `HELDOUT.md` has the Week 1 five Harbor Hub task ids.
- [x] A/B/Best Harbor runs executed (newest trial per id in `RESULTS.md`).
- [ ] **Two cells incomplete:** A / `copier-org__copier-2646`, Best / `sigma67__ytmusicapi-909_interface` (OpenAI billing). Not filled with placeholders. Retry: `python3 scripts/rerun_failed.py --config A --run` and `--config Best --run` once credits exist.
- [x] `traces/` contains Best `decisions.jsonl` (four complete Best tasks).
- [x] Brier vs [PREDICTIONS.md](./PREDICTIONS.md): `python3 scripts/brier.py` → **0.0189** (see [FAILURES.md](./FAILURES.md)). All three predicted plugin incidents: `happened: no`.

## Live Pi / Harbor

- [x] Hub `-t swe-rebench/<id>`; `run_config.py` uses `sys.executable` for Harbor.
- [x] Plugin load in Harbor sandbox (`adapters/routed_pi.py` + `upload_dir`).
- [ ] Mid-run `setModel` vs in-flight snapshot (Pi #2701): no live stream-during-switch log of our own.
- [ ] Harbor `--print` may compact without TUI `session_compact` events.
- [ ] B model in docs may say `2.5-flash-lite`; `.env` may use `3.5-flash-lite` (same tier in `model_prices.yaml`).

## Product limits

- [x] Fresh-context **child routing** on a cold-cache spec snapshot (`*.execution.json`). Harbor `--print` still does not spawn a second Pi OS process.
- [x] `quiet_turns` and `latency_target_p95_ms_per_llm_call` are applied in `applyPolicy`.
- [x] Step-up (≥2 signals → strong) is enforced in `applyPolicy`, not in Engine A/B.
- [x] Explicit cold-cache preference: `cold_cache.prefer_cheaper` in policy; cost-model veto only when stay is warm.
- [x] Per-call `durationMs` copied into `usage_reported.latencyMs`; `report.py` also scrapes Pi session JSONL.
- [ ] Engine B LLM advisor optional; Best eval used **Engine A** (`ROUTED_HARNESS_ENGINE=engine-a`).
- [ ] Config A counterfactual is labelled an **estimate** (same token mix at strong prices), not a Config A replay.
- [ ] Floors: `payments/` and `auth/` only.

## Security / runtime

- [x] Eval via Harbor Docker; keys in `.env` only (gitignored).
- [x] **`runs/` must be committed** (final deliverable 5). Autograder matches RESULTS to Harbor `result.json` / verifier.
- [x] Plugin writes `.pi/routed-harness/receipt.json` (estimate vs actual labelled). New Harbor jobs harvest it; older `runs/Best/` folders predate this file.
- [ ] Held-out **RESULTS.md** median latency may still be null on older trials recorded before `durationMs` was wired; `report.py` now scrapes Pi `durationMs` when present.
- [ ] Two cells incomplete (OpenAI credits): A/copier, Best/sigma. Still listed in RESULTS so no id is missing.