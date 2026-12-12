#!/usr/bin/env python3
"""Run Harbor SWE-rebench trials for config A, B, or Best.

Pi runs inside Harbor's Docker sandbox. This script does not invoke host `pi`.
"""
from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REPO = "https://huggingface.co/datasets/ibragim-bad/SWE-rebench-V2.1-harbor"
PI_VERSION = "1.8.0"
HARBOR_VERSION = "0.28.0"

# Two providers, ≥3× input and output vs Luna (see README).
MODELS = {
    "A": os.environ.get("ROUTED_CONFIG_A_MODEL", "google/gemini-4-hydrogen"),
    "B": os.environ.get("ROUTED_CONFIG_B_MODEL", "openai/gpt-6-luna"),
    "Best": "routed/best",
}

# Harbor forwards these into the Pi sandbox when set on the host.
_REQUIRED_ENV = ("GEMINI_API_KEY", "OPENAI_API_KEY")
# Forward into the agent sandbox (Best plugin reads these for policy tiers).
_POOL_ENV = (
    "ROUTED_CONFIG_A_MODEL",
    "ROUTED_CONFIG_B_MODEL",
    "ROUTED_CONFIG_STANDARD_MODEL",
)


def read_ids(path: Path) -> list[str]:
    ids: list[str] = []
    for line in path.read_text(encoding="utf-8").splitlines():
        s = line.strip()
        if not s or s.startswith("#"):
            continue
        # Skip markdown prose; real SWE-rebench instance ids are single tokens.
        if " " in s or len(s) > 256:
            continue
        ids.append(s)
    return ids


def main() -> int:
    parser = argparse.ArgumentParser(description="Harbor runner for routed-harness eval configs")
    parser.add_argument("--config", choices=["A", "B", "Best"], required=True)
    parser.add_argument("--task-ids", required=True, help="File with one instance id per line (HELDOUT.md)")
    parser.add_argument("--repo", default=REPO)
    parser.add_argument("--jobs-dir", default=None)
    args = parser.parse_args()

    ids = read_ids(Path(args.task_ids))
    if not ids:
        print(
            f"No task ids in {args.task_ids}. Paste the program team's HELDOUT list unchanged.",
            file=sys.stderr,
        )
        return 2

    harbor = shutil.which("harbor")
    if harbor is None:
        print("harbor CLI not found. pip install 'harbor==0.28.0'", file=sys.stderr)
        return 2

    missing = [name for name in _REQUIRED_ENV if not os.environ.get(name)]
    if missing:
        print(
            "Set API keys in the environment (one key per provider is enough for all models on that provider): "
            + ", ".join(missing),
            file=sys.stderr,
        )
        return 2

    jobs_dir = Path(args.jobs_dir or ROOT / "runs" / args.config)
    jobs_dir.mkdir(parents=True, exist_ok=True)
    model = MODELS[args.config]

    agent = "pi"
    if args.config == "Best":
        agent = "adapters.routed_pi:RoutedPi"

    cmd: list[str] = [
        harbor,
        "run",
        "--repo",
        args.repo,
        "-a",
        agent,
        "--ak",
        f"version={PI_VERSION}",
        "-m",
        model,
        "--jobs-dir",
        str(jobs_dir),
        "-e",
        "docker",
    ]
    for task_id in ids:
        cmd.extend(["-i", task_id])

    env = os.environ.copy()
    env["PYTHONPATH"] = str(ROOT) + os.pathsep + env.get("PYTHONPATH", "")
    # Keys stay in `env` for Harbor → Docker → Pi. Do not put secrets on the command line.

    if args.config == "Best":
        cmd.extend(
            [
                "--ae",
                "ROUTED_HARNESS=on",
                "--ae",
                "ROUTED_HARNESS_ENGINE=engine-a",
            ]
        )
        for key in _POOL_ENV:
            val = os.environ.get(key)
            if val:
                cmd.extend(["--ae", f"{key}={val}"])

    print(" ".join(cmd), file=sys.stderr)
    print(f"expected harbor=={HARBOR_VERSION} agent=pi pi=={PI_VERSION}", file=sys.stderr)
    return subprocess.call(cmd, env=env)


if __name__ == "__main__":
    raise SystemExit(main())
