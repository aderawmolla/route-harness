# How to run this project

## What it does (30 seconds)

This is a **Pi plugin**, not a separate coding agent. Pi still runs tools and edits code. Before each LLM call, the plugin picks:

- **which model** (Google vs OpenAI in your setup), and  
- **reasoning effort**,

using **policy** (floors on `payments/` / `auth/`, cost cap, no-switch during compaction) and **Engine A** rules (or optional **Engine B** advisor). It logs **stay vs switch** cost estimates and writes **JSONL decision traces**.

Harbor runs Pi in **Docker** on SWE-rebench tasks. You compare three runs:

| Config | Meaning |
|--------|---------|
| **A** | Always the strong model (pinned) |
| **B** | Always the cheap model (pinned) |
| **Best** | `routed/best` virtual model + this plugin |

## Your model choice (Gemini + GPT)

Tutor constraints: **two providers**, **≥3× price gap on input and output**, stay within free/low spend.

| Role | Pi model | Provider | List price (input / output per 1M) |
|------|----------|----------|-----------------------------------|
| **A – strong** | `google/gemini-4-hydrogen` | Google (`GEMINI_API_KEY`) | $1.50 / $7.50 |
| **B – cheap** | `openai/gpt-6-luna` | OpenAI (`OPENAI_API_KEY`) | $0.10 / $0.50 |
| **Best pool** | Hydrogen + `gemini-3.8-flash` + Luna | both keys | Router moves between them |

Ratios vs Luna: **15×** on input and **15×** on output.

**One API key per provider is enough** — you do not need a separate key per model. `GEMINI_API_KEY` covers all `google/...` models; `OPENAI_API_KEY` covers all `openai/...` models.

If `gemini-4-hydrogen` is not enabled on your Google project, set:

```bash
export ROUTED_CONFIG_A_MODEL=google/gemini-3.8-flash
```

(Still ≥3× vs Luna on both input and output.)

**OpenRouter + Nemotron (tutor path):** Some cohorts use free `openrouter/nvidia/nemotron-...:free` plus Gemini. That needs `OPENROUTER_API_KEY` and changing `allowed_models` / Harbor model strings. Your **direct Gemini + GPT** setup is valid for the assignment and simpler. Extra OpenRouter keys do not always increase quota.

**Grok:** Only add xAI if Pi has your `XAI_API_KEY` and you want a third provider. The rubric only requires two.

## Environment variables

| Variable | Required? | Purpose |
|----------|-----------|---------|
| `GEMINI_API_KEY` | **Yes** for eval | All Google models in Pi |
| `OPENAI_API_KEY` | **Yes** for eval | All OpenAI models in Pi |
| `ROUTED_CONFIG_A_MODEL` | No | Default `google/gemini-4-hydrogen` |
| `ROUTED_CONFIG_B_MODEL` | No | Default `openai/gpt-6-luna` |
| `ROUTED_HARNESS_ENGINE` | No | `engine-a` (default) or `engine-b` |
| `ROUTED_HARNESS` | No | `off` disables routing |
| `DOCKER` / Harbor | **Yes** | Eval runs use `-e docker` |

Harbor does **not** read `.env` automatically. From the repo root:

```bash
cp .env.example .env
# edit .env — paste keys only, no quotes needed
set -a && source .env && set +a
```

## Steps

```bash
cd /home/andrew/My_Folder/AI/10Academy/router
npm install
npm test                    # unit tests
bash scripts/install-plugin.sh   # optional: local Pi TUI try

pip install 'harbor==0.28.0'
# Paste program HELDOUT ids into HELDOUT.md (one per line)

python3 scripts/run_config.py --config A --task-ids HELDOUT.md
python3 scripts/run_config.py --config B --task-ids HELDOUT.md
python3 scripts/run_config.py --config Best --task-ids HELDOUT.md
```

Try local Pi (optional):

```bash
pi --model google/gemini-4-hydrogen   # after /login or env keys
pi --model routed/best                 # with plugin installed
/route
```

## Local try without Harbor

1. `bash scripts/install-plugin.sh`
2. Export `GEMINI_API_KEY` and `OPENAI_API_KEY`
3. `pi -e ./dist/extension.js` or installed extension
4. `/model routed/best`