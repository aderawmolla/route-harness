#!/usr/bin/env python3
"""Brier score of PREDICTIONS.md events against FAILURES.md (Brier 1950)."""
from __future__ import annotations

import argparse
import re
from pathlib import Path

EVENTS = ("warm-cache-switch", "compaction-cache-cliff", "ticket-vs-floor")


def probabilities(text: str) -> dict[str, float]:
    out: dict[str, float] = {}
    current = None
    for line in text.splitlines():
        h = re.match(r"^##\s+([a-z0-9-]+)\s*$", line.strip())
        if h and h.group(1) in EVENTS:
            current = h.group(1)
            continue
        m = re.match(r"^\*\*P\s*=\s*([0-9.]+)\*\*", line.strip())
        if m and current:
            out[current] = float(m.group(1))
            current = None
    return out


def outcomes(text: str) -> dict[str, int]:
    found = {e: 0 for e in EVENTS}
    lower = text.lower()
    for e in EVENTS:
        if re.search(rf"\b{e}\b", lower) and "did not occur" not in lower.split(e, 1)[-1][:200]:
            # Explicit happened: line starting with the id and not marked absent.
            pass
    for e in EVENTS:
        if re.search(rf"^##\s+{e}\b.*happened", lower, re.M) or re.search(
            rf"scenario:\s*{e}\s*\n.*happened", lower
        ):
            found[e] = 1
        if re.search(rf"^##\s+{e}\b", text, re.M):
            section = text.split(f"## {e}", 1)[-1].split("## ", 1)[0].lower()
            if "happened: yes" in section or "occurred: yes" in section:
                found[e] = 1
            elif "happened: no" in section or "did not occur" in section or "occurred: no" in section:
                found[e] = 0
    return found


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--predictions", default="PREDICTIONS.md")
    parser.add_argument("--failures", default="FAILURES.md")
    args = parser.parse_args()
    preds = probabilities(Path(args.predictions).read_text(encoding="utf-8"))
    obs = outcomes(Path(args.failures).read_text(encoding="utf-8"))
    scores = []
    for e in EVENTS:
        p = preds[e]
        o = obs[e]
        scores.append((p - o) ** 2)
        print(f"{e}: p={p} outcome={o} contrib={(p - o) ** 2:.4f}")
    print(f"Brier={sum(scores) / len(scores):.4f}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
