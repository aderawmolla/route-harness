#!/usr/bin/env python3
"""Copy Best-run decisions.jsonl into traces/ (repo-relative, for submission)."""
from __future__ import annotations

import argparse
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--jobs-dir", default=str(ROOT / "runs" / "Best"))
    parser.add_argument("--out", default=str(ROOT / "traces"))
    args = parser.parse_args()
    jobs = Path(args.jobs_dir)
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    sources = sorted(jobs.rglob("decisions.jsonl"))
    if not sources:
        print("No decisions.jsonl under", jobs, "(Best harvest may still be in Harbor trial logs)")
        return 1

    n = 0
    for src in sources:
        # …/<trial>/agent/routed-harness/decisions.jsonl
        trial_dir = src.parent.parent.parent
        dest = out / f"{trial_dir.name}-decisions.jsonl"
        shutil.copy2(src, dest)
        n += 1
        print(dest)

    for receipt in jobs.rglob("receipt.json"):
        trial_dir = receipt.parent
        while trial_dir.name in {"agent", "routed-harness"} and trial_dir.parent != trial_dir:
            trial_dir = trial_dir.parent
        dest = out / f"{trial_dir.name}-receipt.json"
        shutil.copy2(receipt, dest)
        print(dest)

    merged = out / "routed-harness-decisions.jsonl"
    with merged.open("w", encoding="utf-8") as outf:
        for src in sources:
            for line in src.read_text(encoding="utf-8").splitlines():
                if line.strip():
                    outf.write(line + "\n")
    print(merged, f"({n} trial file(s) concatenated)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())