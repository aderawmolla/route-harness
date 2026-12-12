#!/usr/bin/env python3
"""Delete superseded Harbor job folders; keep newest trial per HELDOUT id (same as report.py)."""
from __future__ import annotations

import argparse
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT / "scripts") not in sys.path:
    sys.path.insert(0, str(ROOT / "scripts"))

from report import iter_trials, read_heldout, summarize  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description="Remove old runs/ jobs; keep newest trial per task id")
    parser.add_argument("--runs-dir", default=str(ROOT / "runs"))
    parser.add_argument("--heldout", default=str(ROOT / "HELDOUT.md"))
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    runs = Path(args.runs_dir)
    ids = read_heldout(Path(args.heldout))
    keep: set[Path] = set()
    for cfg in ("A", "B", "Best"):
        d = runs / cfg
        if not d.is_dir():
            continue
        for row in summarize(cfg, d, ids):
            if row.get("trial"):
                keep.add(Path(row["trial"]).resolve())

    jobs_to_remove: set[Path] = set()
    for cfg in ("A", "B", "Best"):
        d = runs / cfg
        if not d.is_dir():
            continue
        for trial in iter_trials(d):
            t = trial.resolve()
            if t not in keep:
                jobs_to_remove.add(t.parent)

    for job in sorted(jobs_to_remove):
        rel = job.relative_to(runs)
        if args.dry_run:
            print(f"would remove {rel}")
        else:
            shutil.rmtree(job)
            print(f"removed {rel}")

    print(f"kept {len(keep)} trials", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())