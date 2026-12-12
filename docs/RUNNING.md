# How to run

Setup, eval commands, and env vars live in the root [README.md](../README.md). This file is a short pointer so old links still work.

1. `npm install` and `pip install 'harbor==0.28.0'`
2. `set -a && source .env && set +a`
3. `npm test` then `python3 scripts/verify_eval_env.py`
4. `python3 scripts/run_config.py --config A|B|Best --task-ids HELDOUT.md`
5. `python3 scripts/report.py --jobs-dir runs` and `python3 scripts/collect_traces.py`
