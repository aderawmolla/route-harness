#!/usr/bin/env python3
"""Run Harbor only for held-out tasks that need another attempt.

Uses the same latest-trial-per-id logic as report.py (new successful runs replace bad ones).
"""
from __future__ import annotations

import argparse
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT / "scripts") not in sys.path:
    sys.path.insert(0, str(ROOT / "scripts"))

from report import read_heldout, rerun_task_ids, summarize  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(
        description="List or rerun HELDOUT tasks that failed infra (default) or are unresolved"
    )
    parser.add_argument("--config", choices=["A", "B", "Best"], required=True)
    parser.add_argument(
        "--jobs-dir",
        default=None,
        help="Harbor jobs root for this config (default: runs/<config>)",
    )
    parser.add_argument("--heldout", default=str(ROOT / "HELDOUT.md"))
    parser.add_argument(
        "--mode",
        choices=["infra", "unresolved"],
        default="infra",
        help=(
            "infra: missing trials, exceptions, or zero LLM usage (retry DNS / Best deploy); "
            "unresolved: anything not passed (re-runs full columns including costly B baselines)"
        ),
    )
    parser.add_argument(
        "--run",
        action="store_true",
        help="Invoke run_config.py for the selected ids (default: print only)",
    )
    args = parser.parse_args()

    jobs_dir = Path(args.jobs_dir or ROOT / "runs" / args.config)
    ids = read_heldout(Path(args.heldout))
    if not ids:
        print(f"No task ids in {args.heldout}", file=sys.stderr)
        return 2

    if not jobs_dir.is_dir():
        print(f"Jobs dir missing: {jobs_dir} (nothing to compare; use --run with full HELDOUT?)", file=sys.stderr)
        return 2

    todo = rerun_task_ids(args.config, jobs_dir, ids, mode=args.mode)
    rows = summarize(args.config, jobs_dir, ids)
    by_id = {r["id"]: r for r in rows}

    print(f"config={args.config} mode={args.mode} jobs_dir={jobs_dir}", file=sys.stderr)
    if not todo:
        print("Nothing to rerun.", file=sys.stderr)
        return 0

    for task_id in todo:
        r = by_id[task_id]
        exc = r.get("exception") or "-"
        passed = r.get("pass")
        print(f"  {task_id}  pass={passed}  exception={exc}  trial={r.get('trial', '')}", file=sys.stderr)

    if not args.run:
        print("\n".join(todo))
        print(f"\n{len(todo)} task(s). Re-run with --run to invoke run_config.py.", file=sys.stderr)
        return 0

    with tempfile.NamedTemporaryFile("w", suffix=".txt", delete=False, encoding="utf-8") as f:
        for task_id in todo:
            f.write(task_id + "\n")
        list_path = f.name

    cmd = [
        sys.executable,
        str(ROOT / "scripts" / "run_config.py"),
        "--config",
        args.config,
        "--task-ids",
        list_path,
        "--jobs-dir",
        str(jobs_dir),
        "--skip-complete",
    ]
    print("Running:", " ".join(cmd), file=sys.stderr)
    return subprocess.call(cmd)


if __name__ == "__main__":
    raise SystemExit(main())