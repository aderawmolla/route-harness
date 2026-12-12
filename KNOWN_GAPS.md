# Known gaps

Disclosed caps and incomplete rubric rows.

## Held-out evaluation

- [x] `HELDOUT.md` has the Week 1 five Harbor Hub task ids.
- [x] A/B/Best Harbor runs executed (newest trial per id in `RESULTS.md`).
- [ ] **Two cells incomplete:** A / `copier-org__copier-2646`, Best / `sigma67__ytmusicapi-909_interface` (OpenAI billing).
- [x] `traces/` contains Best `decisions.jsonl` (four complete Best tasks).
- [ ] Brier vs [PREDICTIONS.md](./PREDICTIONS.md): optional; not computed in this submission.

## Live Pi / Harbor

- [x] Hub `-t swe-rebench/<id>`; `run_config.py` uses `sys.executable` for Harbor.
- [x] Plugin load in Harbor sandbox (`adapters/routed_pi.py` + `upload_dir`).
- [ ] Mid-run `setModel` vs in-flight snapshot (Pi #2701): no live stream-during-switch log of our own.
- [ ] Harbor `--print` may compact without TUI `session_compact` events.
- [ ] B model in docs may say `2.5-flash-lite`; `.env` may use `3.5-flash-lite` (same tier in `model_prices.yaml`).

## Product limits

- [ ] Fresh-context sub-tasks: spec only; Harbor does not fork a second Pi session.
- [ ] Engine B LLM advisor optional; Best eval used **Engine A** (`ROUTED_HARNESS_ENGINE=engine-a`).
- [ ] Config A counterfactual reprices token counts; not a full Config A replay.
- [ ] Floors: `payments/` and `auth/` only.

## Security / runtime

- [x] Eval via Harbor Docker; keys in `.env` only (gitignored).
- [x] **`runs/` must be committed** (final deliverable 5). Autograder matches RESULTS to Harbor `result.json` / verifier.
- [ ] **Median LLM-call latency** is **null** in RESULTS: Harbor `agent_result` has no per-call latency; Pi session JSONL has `durationMs` on some messages but `report.py` does not scrape it. Wall-clock per **task** is present.
- [ ] **Receipt** is computed in-plugin (`src/receipt/build.ts`) and shown via `/route` / UI notify. Harbor `runs/Best/` does not contain a separate `receipt.json`; mix/cost/switches are in `traces/` JSONL and `result.json`.
- [ ] Two cells incomplete (OpenAI credits): A/copier, Best/sigma. Still listed in RESULTS so no id is missing.