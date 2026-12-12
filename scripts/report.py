#!/usr/bin/env python3
"""Aggregate metrics from Harbor jobs + routing JSONL only. No hand-typed numbers."""
from __future__ import annotations

import argparse
import json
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
        data = load_json(child)
        if not isinstance(data, dict):
            continue
        if not data.get("task_name") and not (data.get("task_id") or {}).get("name"):
            continue
        trials.append(child.parent)
    return trials


def task_id_of(trial: Path) -> str | None:
    data = load_json(trial / "result.json")
    if not isinstance(data, dict):
        return None
    tid = data.get("task_id")
    if isinstance(tid, dict) and tid.get("name"):
        return str(tid["name"])
    name = data.get("task_name")
    if isinstance(name, str) and "/" in name:
        return name.rsplit("/", 1)[-1]
    if isinstance(name, str) and name:
        return name
    return None


def reward_of(trial: Path) -> bool | None:
    report = load_json(trial / "verifier" / "report.json")
    if isinstance(report, dict) and "resolved" in report:
        return bool(report["resolved"])
    data = load_json(trial / "result.json")
    if not isinstance(data, dict):
        return None
    vr = data.get("verifier_result")
    if isinstance(vr, dict):
        rewards = vr.get("rewards")
        if isinstance(rewards, dict) and "reward" in rewards:
            return float(rewards["reward"]) >= 1.0
        if "resolved" in vr:
            return bool(vr["resolved"])
    for key in ("reward", "is_resolved", "resolved", "pass"):
        if key in data:
            val = data[key]
            if isinstance(val, bool):
                return val
            if isinstance(val, (int, float)):
                return float(val) >= 1.0
    return None


def usage_of(trial: Path) -> dict[str, float]:
    out: dict[str, Any] = {
        "cost": 0.0,
        "cached": 0.0,
        "uncached": 0.0,
        "output": 0.0,
        "latency_ms": [],
        "wall_s": 0.0,
        "switches": 0.0,
    }
    data = load_json(trial / "result.json")
    if isinstance(data, dict):
        agent = data.get("agent_result") if isinstance(data.get("agent_result"), dict) else {}
        for src in (data, data.get("stats") or {}, agent, data.get("metrics") or {}):
            if not isinstance(src, dict):
                continue
            cost = src.get("cost_usd") or src.get("n_cost")
            if cost is not None:
                out["cost"] = float(cost)
            cached = src.get("n_cache_tokens") or src.get("cached_tokens")
            if cached:
                out["cached"] += float(cached)
            out_tok = src.get("n_output_tokens") or src.get("completion_tokens")
            if out_tok:
                out["output"] += float(out_tok)
            inp = src.get("n_input_tokens") or src.get("prompt_tokens")
            if inp:
                out["uncached"] += max(0.0, float(inp) - float(cached or 0))
        started = data.get("started_at")
        finished = data.get("finished_at")
        if isinstance(started, str) and isinstance(finished, str):
            try:
                from datetime import datetime

                t0 = datetime.fromisoformat(started.replace("Z", "+00:00"))
                t1 = datetime.fromisoformat(finished.replace("Z", "+00:00"))
                out["wall_s"] = max(0.0, (t1 - t0).total_seconds())
            except ValueError:
                pass
    for name in ("metrics.json", "agent/metrics.json"):
        extra = load_json(trial / name)
        if not isinstance(extra, dict):
            continue
        if extra.get("cost_usd") is not None:
            out["cost"] = float(extra["cost_usd"])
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
    if not out["latency_ms"]:
        for session in trial.rglob("*.jsonl"):
            name = str(session).replace("\\", "/")
            if session.name == "decisions.jsonl":
                continue
            if "pi/sessions" not in name and not name.endswith("agent/pi.txt"):
                continue
            try:
                text = session.read_text(encoding="utf-8", errors="replace")
            except OSError:
                continue
            for line in text.splitlines():
                if "durationMs" not in line:
                    continue
                try:
                    rec = json.loads(line)
                except json.JSONDecodeError:
                    continue
                msg = rec.get("message") if isinstance(rec, dict) else None
                dur = msg.get("durationMs") if isinstance(msg, dict) else None
                if dur is None and isinstance(rec, dict):
                    dur = rec.get("durationMs")
                if dur is not None:
                    try:
                        out["latency_ms"].append(float(dur))
                    except (TypeError, ValueError):
                        pass
    return out


def read_heldout(path: Path) -> list[str]:
    return [
        line.strip()
        for line in path.read_text(encoding="utf-8").splitlines()
        if line.strip() and not line.strip().startswith("#") and " " not in line.strip()
    ]


def is_infra_complete(trial: Path) -> bool:
    """Agent finished a real LLM session (pass or fail). Infra errors return False."""
    data = load_json(trial / "result.json")
    if not isinstance(data, dict):
        return False
    if data.get("exception_info"):
        return False
    agent_exec = data.get("agent_execution")
    if not isinstance(agent_exec, dict) or not agent_exec.get("finished_at"):
        return False
    agent = data.get("agent_result")
    if isinstance(agent, dict):
        for key in ("n_output_tokens", "n_input_tokens"):
            val = agent.get(key)
            if val is not None and int(val) > 0:
                return True
    return False


def should_rerun_trial(row: dict[str, Any], mode: str = "infra") -> bool:
    """Whether to schedule another Harbor job for this task id."""
    if mode == "infra":
        if row.get("missing"):
            return True
        return not row.get("infra_complete")
    if mode == "unresolved":
        return row.get("pass") is not True
    raise ValueError(f"unknown rerun mode: {mode}")


def rerun_task_ids(label: str, jobs_dir: Path, ids: list[str], mode: str = "infra") -> list[str]:
    rows = summarize(label, jobs_dir, ids)
    return [r["id"] for r in rows if should_rerun_trial(r, mode)]


def pick_trial(candidates: list[Path]) -> Path | None:
    if not candidates:
        return None

    def key(p: Path) -> str:
        data = load_json(p / "result.json") or {}
        return str(data.get("started_at") or p.parent.name)

    return max(candidates, key=key)


def summarize(label: str, jobs_dir: Path, ids: list[str]) -> list[dict[str, Any]]:
    rows = []
    by_id: dict[str, list[Path]] = {i: [] for i in ids}
    for trial in iter_trials(jobs_dir):
        tid = task_id_of(trial)
        if tid in by_id:
            by_id[tid].append(trial)
    for task_id in ids:
        match = pick_trial(by_id[task_id])
        if match is None:
            rows.append({"config": label, "id": task_id, "missing": True})
            continue
        data = load_json(match / "result.json") or {}
        exc = data.get("exception_info") if isinstance(data, dict) else None
        passed = reward_of(match)
        usage = usage_of(match)
        lat = usage["latency_ms"]
        rows.append(
            {
                "config": label,
                "id": task_id,
                "missing": False,
                "infra_complete": is_infra_complete(match),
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
                "exception": (exc or {}).get("exception_type") if isinstance(exc, dict) else None,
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
    ids = read_heldout(Path(args.heldout))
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
