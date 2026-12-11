#!/usr/bin/env python3
"""Aggregate metrics from Harbor jobs + routing JSONL only. No hand-typed numbers."""
from __future__ import annotations

import argparse
import json
import math
import statistics
from pathlib import Path
from typing import Any


def load_json(path: Path) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None


def iter_trials(jobs_dir: Path) -> list[Path]:
    trials: list[Path] = []
    for child in sorted(jobs_dir.rglob("result.json")):
        trials.append(child.parent)
    return trials


def reward_of(trial: Path) -> bool | None:
    data = load_json(trial / "result.json")
    if not isinstance(data, dict):
        return None
    for key in ("reward", "is_resolved", "resolved", "pass"):
        if key in data:
            val = data[key]
            if isinstance(val, bool):
                return val
            if isinstance(val, (int, float)):
                return float(val) >= 1.0
    return None


def usage_of(trial: Path) -> dict[str, float]:
    out = {
        "cost": 0.0,
        "cached": 0.0,
        "uncached": 0.0,
        "output": 0.0,
        "latency_ms": [],
        "wall_s": 0.0,
        "switches": 0.0,
    }
    for name in ("metrics.json", "agent/metrics.json", "result.json"):
        data = load_json(trial / name)
        if not isinstance(data, dict):
            continue
        for src in (data, data.get("metrics") or {}, data.get("agent") or {}):
            if not isinstance(src, dict):
                continue
            out["cost"] = float(src.get("cost_usd") or src.get("n_cost") or out["cost"] or 0) or out["cost"]
            out["cached"] += float(src.get("n_cache_tokens") or src.get("cached_tokens") or 0)
            out["output"] += float(src.get("n_output_tokens") or src.get("completion_tokens") or 0)
            inp = float(src.get("n_input_tokens") or src.get("prompt_tokens") or 0)
            if inp:
                out["uncached"] += max(0.0, inp - float(src.get("n_cache_tokens") or 0))
            if src.get("duration_sec"):
                out["wall_s"] = float(src["duration_sec"])
    traces = list(trial.rglob("decisions.jsonl"))
    for trace in traces:
        for line in trace.read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            rec = json.loads(line)
            prev = rec.get("previous") or {}
            sel = rec.get("selected") or {}
            if prev and (prev.get("modelId") != sel.get("modelId") or prev.get("provider") != sel.get("provider")):
                out["switches"] += 1
            usage = rec.get("usage_reported") or {}
            if usage.get("latencyMs") is not None:
                out["latency_ms"].append(float(usage["latencyMs"]))
            if usage.get("cacheRead"):
                out["cached"] += float(usage["cacheRead"])
            if usage.get("input"):
                out["uncached"] += float(usage["input"])
            if usage.get("output"):
                out["output"] += float(usage["output"])
            if usage.get("costUsd"):
                out["cost"] += float(usage["costUsd"])
    return out


def summarize(label: str, jobs_dir: Path, ids: list[str]) -> list[dict[str, Any]]:
    rows = []
    trials = {p.name: p for p in iter_trials(jobs_dir)}
    for task_id in ids:
        match = next((p for name, p in trials.items() if task_id in name), None)
        if match is None:
            rows.append({"config": label, "id": task_id, "missing": True})
            continue
        passed = reward_of(match)
        usage = usage_of(match)
        lat = usage["latency_ms"]
        rows.append(
            {
                "config": label,
                "id": task_id,
                "missing": False,
                "pass": passed,
                "cost_usd": usage["cost"],
                "cached_input": usage["cached"],
                "uncached_input": usage["uncached"],
                "output": usage["output"],
                "cache_hit_rate": (usage["cached"] / (usage["cached"] + usage["uncached"]))
                if (usage["cached"] + usage["uncached"])
                else 0.0,
                "median_latency_ms": statistics.median(lat) if lat else None,
                "wall_s": usage["wall_s"],
                "switches": usage["switches"],
                "trial": str(match),
            }
        )
    return rows


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--jobs-dir", required=True, help="Parent of runs/A runs/B runs/Best, or a single config dir")
    parser.add_argument("--heldout", default=str(Path(__file__).resolve().parents[1] / "HELDOUT.md"))
    args = parser.parse_args()
    root = Path(args.jobs_dir)
    ids = [
        line.strip()
        for line in Path(args.heldout).read_text(encoding="utf-8").splitlines()
        if line.strip() and not line.strip().startswith("#")
    ]
    configs = []
    for name in ("A", "B", "Best"):
        d = root / name if (root / name).is_dir() else (root if root.name == name else None)
        if d and d.is_dir():
            configs.append((name, d))
    if not configs and root.is_dir():
        configs.append((root.name, root))
    rows: list[dict[str, Any]] = []
    for name, d in configs:
        rows.extend(summarize(name, d, ids))
    print(json.dumps(rows, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
