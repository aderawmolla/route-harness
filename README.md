# routed-harness

A **Pi plugin** (not a separate coding agent) that chooses **which model** and **reasoning effort** for each LLM call, with a readable policy, stay-vs-switch cost estimates, and Harbor + SWE-rebench evaluation.

Pi still runs tools and edits code. The plugin only **routes**. Hypothesis: routing adds nothing until held-out traces say otherwise.

**Who it is for:** Copperline Payments (Toronto) — engineers who distrust opaque routers. `/route` explains decisions; `/route off` pins one model.

## Requirements (to run this repo)

| Need | Version / notes |
|------|-----------------|
| Node.js | 22+ |
| Python | 3.11+ with working `ctypes` (Harbor must use **this** interpreter, not a broken `/usr/local` `harbor` script) |
| Harbor | `harbor==0.28.0` (`pip install 'harbor==0.28.0'`) |
| Docker | Daemon running; ~4 GB RAM and ~30 GB disk for SWE-rebench (course brief) |
| API keys | `OPENAI_API_KEY` and `GEMINI_API_KEY` in `.env` (never commit `.env`) |

Harbor does **not** read `.env` by itself. In every terminal before eval:

```bash
set -a && source .env && set +a
```

## Tools / pins

| Piece | Pin | Role |
|-------|-----|------|
| Pi | `@earendil-works/pi-coding-agent@1.8.0` | Coding agent **inside Docker** during eval |
| Harbor | `0.28.0` | SWE-rebench runner; `-e docker` |
| Dataset | Harbor Hub `swe-rebench/<id>` | **Not** SWE-bench Verified |
| A/B agent | Harbor built-in `pi` | Pinned model |
| Best agent | `adapters.routed_pi:RoutedPi` | Stock Pi + this plugin copied into the sandbox |

Recorded in [VERSIONS.json](./VERSIONS.json).

## One command: install the plugin into the pinned Pi (host demo)

```bash
npm install
bash scripts/install-plugin.sh
```

Then: `pi --model routed/best`. Commands: `/route`, `/route off`, `/route on`.

**Graded eval does not use host Pi.** Harbor installs Pi inside the task container.

## One command: run a configuration through Harbor

```bash
python3 scripts/run_config.py --config A --task-ids HELDOUT.md
python3 scripts/run_config.py --config B --task-ids HELDOUT.md
python3 scripts/run_config.py --config Best --task-ids HELDOUT.md
```

| Config | Model | Routing |
|--------|--------|---------|
| **A** | `openai/gpt-5.5` (or `ROUTED_CONFIG_A_MODEL`) | Off |
| **B** | cheap Gemini (`ROUTED_CONFIG_B_MODEL`, e.g. `google/gemini-3.5-flash-lite`) | Off |
| **Best** | `routed/best` + Engine A | On (needs **both** keys) |

## Setup and eval (copy-paste)

```bash
cd /path/to/router
npm install
pip install 'harbor==0.28.0'

set -a && source .env && set +a
npm test                                    # build + unit/integration tests
python3 scripts/verify_eval_env.py          # no paid trials (ctypes, Docker, dry-run)

python3 scripts/run_config.py --config A --task-ids HELDOUT.md
python3 scripts/run_config.py --config B --task-ids HELDOUT.md
python3 scripts/run_config.py --config Best --task-ids HELDOUT.md

python3 scripts/report.py --jobs-dir runs   # numbers for RESULTS.md only
python3 scripts/collect_traces.py           # Best decisions.jsonl → traces/
```

Smoke one cheap task: `python3 scripts/run_config.py --config B --task-ids HELDOUT.md --limit 1`

Retry incomplete jobs only (does not re-run successful trials):

```bash
python3 scripts/rerun_failed.py --config A --run
python3 scripts/rerun_failed.py --config Best --run
```

`run_config.py` defaults to `--skip-complete`. Force everything: `--no-skip-complete`.

## Environment variables

Copy [.env.example](./.env.example). One key per provider is enough.

| Variable | Required? | Purpose |
|----------|-----------|---------|
| `GEMINI_API_KEY` | Yes for B/Best | Google models |
| `OPENAI_API_KEY` | Yes for A/Best | OpenAI models |
| `ROUTED_CONFIG_A_MODEL` | No | Default `openai/gpt-5.5` |
| `ROUTED_CONFIG_B_MODEL` | No | Default `google/gemini-2.5-flash-lite` |
| `ROUTED_CONFIG_STANDARD_MODEL` | No | Default `google/gemini-3.8-flash` |
| `ROUTED_HARNESS_ENGINE` | No | `engine-a` (Best default) or `engine-b` |
| `ROUTED_HARNESS` | No | `off` disables routing |

List prices (see `config/model_prices.yaml`): gpt-5.5 vs flash-lite is **50×** input and **75×** output (≥3× required; two providers).

## What the plugin does

- **Policy** (`policy.yaml` / [POLICY.md](./POLICY.md)): allowed models, $2/task ceiling, latency target, `payments/` + `auth/` floors, step-up (in policy, not engines), cold-cache prefer-cheaper, step-down, no-switch. Engines cannot go below a floor or skip a step-up.
- **Engine A:** rules only (no LLM): path hints, first-turn keywords, step-down. **Engine B:** optional Gemini/Jev advisor. Swap with `ROUTED_HARNESS_ENGINE`.
- **Cost:** stay vs switch before a change; log estimates vs provider usage. Warm stay may veto a step-down; cold stay prefers cheaper.
- **Signals:** failed commands, failing tests, repeated edits, no progress (≥2 → policy step-up).
- **Levels:** (1) `route()` before each LLM call on `routed/best`; (2) written sub-task spec (Harbor print does not fork a second agent).
- **Engineer:** `/route`, receipt, JSONL in `traces/`.

## Layout

| Path | What |
|------|------|
| `src/` | Plugin |
| `adapters/routed_pi.py` | Harbor Best adapter |
| `scripts/run_config.py` | A / B / Best Harbor runner |
| `policy.yaml` | Machine policy (v2) |
| `HELDOUT.md` | Shared task ids (unchanged) |
| `runs/` | Harbor A, B, Best (**commit for grading**) |
| `traces/` | Best JSONL decisions (**commit**) |
| `RESULTS.md` | Held-out table only |
| `MEMO.md` | One-page recommendation to Copperline VP |

## Tests

```bash
npm test
python3 scripts/brier.py
```

`npm test` builds `dist/extension.js` (needed for Best) and runs the Node test files under `tests/` (policy, engines, cost, `/route off`, next-LLM-call hook). `python3 scripts/brier.py` scores [PREDICTIONS.md](./PREDICTIONS.md) against [FAILURES.md](./FAILURES.md) (Brier 1950); the held-out number is in FAILURES.md (**0.0189**). Do not edit PREDICTIONS.md probabilities after the first Harbor run.

## Credits (what is ours)

- [Pi](https://www.npmjs.com/package/@earendil-works/pi-coding-agent) 1.8.0 — host and `registerVirtualModel`. Example `jev-router.ts` showed the **shape** only.
- [Harbor](https://pypi.org/project/harbor/) 0.28.0 — SWE-rebench + agent `pi`.
- [pi-jev-router](https://github.com/mejiasd3v/pi-jev-router) (MIT) — **not forked**. Engine B may use Pi `classify()` if Jev is in the catalog.

**Ours:** policy, floors, stay-vs-switch estimator, Engine A, traces, `/route`, receipts, Harbor `RoutedPi` adapter.

## Security

Pi has no permission prompts. **Eval runs Pi only in Harbor Docker**, not on a machine with your personal credentials. Never commit `.env`.
