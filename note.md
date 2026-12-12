# Routed Harness — commands to run

Repo: `/home/andrew/My_Folder/AI/10Academy/router`

**Docker note:** Pi runs **inside Docker** only during Harbor eval (`run_config.py`). The commands below mostly run on your **host** (they start Harbor and build the plugin). There is no project `Dockerfile`; you need Docker installed on the host for eval.

**API keys:** Fill `GEMINI_API_KEY` and `OPENAI_API_KEY` in `.env` (never commit `.env`).

---

## Every new terminal (before Harbor)

```bash
cd /home/andrew/My_Folder/AI/10Academy/router
set -a && source .env && set +a
```

| Purpose |
|--------|
| Loads keys into the shell so `run_config.py` and Harbor can pass them into task containers. Harbor does not read `.env` by itself. |

---

## One-time setup

```bash
cd /home/andrew/My_Folder/AI/10Academy/router
npm install
```

| Purpose |
|--------|
| Installs Node dependencies (pinned Pi package). Needed to build the plugin and run tests. |

```bash
pip install 'harbor==0.28.0'
```

| Purpose |
|--------|
| Installs the Harbor CLI for SWE-rebench eval. Requires **Docker daemon** running on your machine. |

---

## Verify Harbor without API cost (before paid eval)

```bash
cd /home/andrew/My_Folder/AI/10Academy/router
set -a && source .env && set +a
python3 scripts/verify_eval_env.py
```

| Purpose |
|--------|
| Checks `_ctypes`, Harbor workspace import, Docker, keys, plugin build, and **`harbor run --dry-run` only** (no LLM trials). Exit 0 = safe to run `run_config.py`. |

**One paid task (smoke)** — after verify passes, use the real `HELDOUT.md` with `--limit 1` (do not use `head -1 HELDOUT.md`; line 1 is a `#` comment):

```bash
python3 scripts/run_config.py --config B --task-ids HELDOUT.md --limit 1
```

---

## Verify the plugin (do this before long Harbor runs)

```bash
cd /home/andrew/My_Folder/AI/10Academy/router
npm test
```

| Purpose |
|--------|
| Builds `dist/extension.js`, type-checks tests, runs the Node suite under `tests/` (policy, engines, cost, `/route`, cold-cache, policy step-up). Best eval needs `dist/extension.js` to exist. |

If tests fail, fix before running `--config Best`.

---

## Before eval: held-out task ids

1. Open `HELDOUT.md`.
2. Paste the program team’s task ids (**unchanged**), one id per line.

| Purpose |
|--------|
| Same tasks for A, B, and Best. Rubric forbids tuning on these ids. |

If `HELDOUT.md` is empty, `run_config.py` exits with an error.

**Optional (rubric):** Commit `PREDICTIONS.md` in git **before** your first Harbor run on real HELDOUT ids.

---

## Main evaluation (A → B → Best)

With `.env` sourced and ids in `HELDOUT.md`:

```bash
cd /home/andrew/My_Folder/AI/10Academy/router
set -a && source .env && set +a

python3 scripts/run_config.py --config A --task-ids HELDOUT.md
python3 scripts/run_config.py --config B --task-ids HELDOUT.md
python3 scripts/run_config.py --config Best --task-ids HELDOUT.md
```

| Command | Purpose |
|---------|---------|
| **A** | Always **strong** model (`openai/gpt-5.5`). Quality/cost baseline. Routing **off**. Uses `OPENAI_API_KEY`. |
| **B** | Always **cheap** model (`google/gemini-2.5-flash-lite`). Cost baseline. Routing **off**. Uses `GEMINI_API_KEY`. |
| **Best** | Virtual model `routed/best` + this plugin (Engine A). Routing **on**. Needs **both** keys. Pi + plugin run in **Harbor Docker**; outputs under `runs/Best/`. |

Outputs: `runs/A/`, `runs/B/`, `runs/Best/` (Harbor job folders).

**Rerun only what broke (recommended):** `report.py` keeps the **newest** trial per task id, so you can retry infra failures without redoing good runs.

```bash
# Preview: infra = missing, Harbor exception, or zero LLM usage (not “tests failed”)
python3 scripts/rerun_failed.py --config A
python3 scripts/rerun_failed.py --config Best --run

# After fixing Best plugin / Docker DNS — both columns
python3 scripts/rerun_failed.py --config A --run
python3 scripts/rerun_failed.py --config Best --run
```

Use `--mode unresolved` only if you intentionally want to re-run every task that did not pass (includes full **B** column).

`run_config.py` defaults to **`--skip-complete`**: if the **newest** trial for a task already finished the agent with LLM usage, that id is skipped (safe even if you pass full `HELDOUT.md`). Force a full re-run with `--no-skip-complete`.

```bash
python3 scripts/verify_eval_env.py   # includes Docker → nodejs.org check before you pay
```

**Clean rerun (only if you want a fresh tree):** archive old jobs, then A/B/Best once with `--no-skip-complete`.

```bash
mv runs runs.bak-$(date +%Y%m%d-%H%M)
mkdir -p runs
```

If Docker cannot reach `nodejs.org`, Pi install fails (`NetworkConnectionError`). Fix DNS/VPN before retrying.

---

## After eval: numbers for RESULTS.md

```bash
cd /home/andrew/My_Folder/AI/10Academy/router
python3 scripts/report.py --jobs-dir runs
python3 scripts/collect_traces.py
```

| Purpose |
|--------|
| Aggregates pass/cost/cache metrics from Harbor artifacts only. Use output to update `RESULTS.md` (no hand-typed metrics). Copies Best `decisions.jsonl` into `traces/`. |

```bash
python3 scripts/brier.py
```

| Purpose |
|--------|
| Brier score of `PREDICTIONS.md` vs `FAILURES.md` (Brier 1950). Held-out result: **0.0189** (three plugin scenarios, all `happened: no`). Do not change PREDICTIONS.md probabilities after the first Harbor run. |

Copy Best routing JSONL from job logs into `traces/` if your rubric asks for committed traces. Update `FAILURES.md` from real incidents.

---

## Optional — local Pi (not required for Harbor submit)

```bash
cd /home/andrew/My_Folder/AI/10Academy/router
bash scripts/install-plugin.sh
```

| Purpose |
|--------|
| Links plugin into `~/.pi/agent` for interactive try on the host (not the graded eval path). |

```bash
set -a && source .env && set +a
pi --model routed/best
# in Pi: /route
```

| Purpose |
|--------|
| Manual demo of routing commands. Eval grading uses Harbor Docker, not this. |

---

## Optional — tests only in a Node container (no Harbor)

```bash
cd /home/andrew/My_Folder/AI/10Academy/router
docker run --rm -v "$PWD:/workspace" -w /workspace node:22-bookworm bash -lc "npm ci && npm test"
```

| Purpose |
|--------|
| Build + test without installing Node on host. Does **not** run SWE-rebench. |

---

## Quick copy-paste (full path when HELDOUT has ids)

```bash
cd /home/andrew/My_Folder/AI/10Academy/router
set -a && source .env && set +a
npm test
python3 scripts/run_config.py --config A --task-ids HELDOUT.md
python3 scripts/run_config.py --config B --task-ids HELDOUT.md
python3 scripts/run_config.py --config Best --task-ids HELDOUT.md
python3 scripts/report.py --jobs-dir runs
```

---

## If you skip something

| Skip | Effect |
|------|--------|
| `source .env` | Eval fails: missing API keys. |
| `npm test` / no build | Best may fail: missing `dist/extension.js`. |
| Docker not running | Harbor cannot start task containers. |
| Empty `HELDOUT.md` | `run_config.py` refuses to run. |
| A or B | No baselines to compare Best against. |
| Best | No routed harness / traces for the assignment core. |
| `report.py` | You must scrape `runs/` yourself for `RESULTS.md`. |
| `install-plugin.sh` | Fine if Harbor Best already ran. |

---

## Submit checklist

- `npm test` passes.
- `.env` **not** in git; keys only on your machine.
- Docs present: `README.md`, `DESIGN.md`, `POLICY.md`, `HELDOUT.md`, `RESULTS.md`, `PREDICTIONS.md`, etc.
- Push or zip per your cohort instructions (Git remote / LMS — see course email).