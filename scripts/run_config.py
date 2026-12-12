#!/usr/bin/env python3
"""Run Harbor SWE-rebench trials for config A, B, or Best.

Pi runs inside Harbor's Docker sandbox. This script does not invoke host `pi`.
"""
from __future__ import annotations

import argparse
import os
import subprocess
import sys
from pathlib import Path

# `harbor` on PATH often uses /usr/local/bin/python3.14 without _ctypes. Run Harbor with the
# same interpreter as this script (e.g. uv's Python where `import ctypes` works).
_HARBOR_CLI_BOOT = (
    "import sys; from harbor.cli.main import app; sys.argv=['harbor']+sys.argv[1:]; app()"
)

ROOT = Path(__file__).resolve().parents[1]
_SCRIPTS = Path(__file__).resolve().parent
if str(_SCRIPTS) not in sys.path:
    sys.path.insert(0, str(_SCRIPTS))
# Week 1 held-out ids are Harbor Hub task names (hub.harborframework.com/tasks/swe-rebench/…).
HUB_TASK_PREFIX = os.environ.get("ROUTED_HARBOR_TASK_PREFIX", "swe-rebench")
# Optional legacy path: HF git dataset + -i filters (names differ from Hub; do not use for cohort HELDOUT).
HF_REPO = "https://huggingface.co/datasets/ibragim-bad/SWE-rebench-V2.1-harbor"
PI_VERSION = "1.8.0"
HARBOR_VERSION = "0.28.0"

# Two providers, ≥3× input and output (gpt-5.5 vs gemini-2.5-flash-lite).
MODELS = {
    "A": os.environ.get("ROUTED_CONFIG_A_MODEL", "openai/gpt-5.5"),
    "B": os.environ.get("ROUTED_CONFIG_B_MODEL", "google/gemini-2.5-flash-lite"),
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


def _api_key_name_for_model(model: str) -> str | None:
    """Harbor LiteLLM often cannot resolve google/*; Pi still uses native Gemini."""
    if model.startswith("google/"):
        if os.environ.get("GEMINI_API_KEY"):
            return "GEMINI_API_KEY"
        if os.environ.get("GOOGLE_API_KEY"):
            return "GOOGLE_API_KEY"
    if model.startswith("openai/"):
        return "OPENAI_API_KEY"
    return None


def _append_agent_api_keys(cmd: list[str]) -> None:
    for key in ("GEMINI_API_KEY", "GOOGLE_API_KEY", "OPENAI_API_KEY"):
        val = os.environ.get(key)
        if val:
            cmd.extend(["--ae", f"{key}={val}"])


def _redact_cmd(cmd: list[str]) -> str:
    redacted: list[str] = []
    i = 0
    while i < len(cmd):
        if cmd[i] == "--ae" and i + 1 < len(cmd) and "=" in cmd[i + 1]:
            name, _, _val = cmd[i + 1].partition("=")
            if name.endswith("_KEY") or "API_KEY" in name:
                redacted.extend(["--ae", f"{name}=***"])
                i += 2
                continue
        redacted.append(cmd[i])
        i += 1
    return " ".join(redacted)


def _harbor_import_ok() -> bool:
    try:
        import harbor  # noqa: F401
    except ImportError:
        return False
    return True


def _launch_harbor(harbor_argv: list[str]) -> list[str]:
    """Prefix argv for subprocess: harbor_argv is everything after `harbor` (e.g. run, flags)."""
    return [sys.executable, "-c", _HARBOR_CLI_BOOT, *harbor_argv]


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
    parser.add_argument(
        "--repo",
        default=None,
        help=f"If set, use HF/git dataset (default: Harbor Hub -t {HUB_TASK_PREFIX}/<id>).",
    )
    parser.add_argument("--jobs-dir", default=None)
    parser.add_argument(
        "--limit",
        type=int,
        default=None,
        metavar="N",
        help="Run only the first N task ids (smoke test; same file as full eval).",
    )
    parser.add_argument(
        "--skip-complete",
        action=argparse.BooleanOptionalAction,
        default=True,
        help=(
            "Skip task ids whose latest trial already ran the agent with LLM usage "
            "(default: true; report.py picks newest trial per id)."
        ),
    )
    args = parser.parse_args()

    ids = read_ids(Path(args.task_ids))
    if not ids:
        print(
            f"No task ids in {args.task_ids}. Paste the program team's HELDOUT list unchanged.",
            file=sys.stderr,
        )
        return 2

    if args.limit is not None:
        if args.limit < 1:
            print("--limit must be >= 1", file=sys.stderr)
            return 2
        ids = ids[: args.limit]
        print(f"Smoke: running {len(ids)} task(s) from {args.task_ids}", file=sys.stderr)

    jobs_dir = Path(args.jobs_dir or ROOT / "runs" / args.config)

    if args.skip_complete and jobs_dir.is_dir():
        from report import should_rerun_trial, summarize

        rows = summarize(args.config, jobs_dir, ids)
        by_id = {r["id"]: r for r in rows}
        keep: list[str] = []
        for task_id in ids:
            row = by_id.get(task_id) or {"id": task_id, "missing": True}
            if should_rerun_trial(row, "infra"):
                keep.append(task_id)
            else:
                print(f"skip complete: {task_id} ({row.get('trial', 'n/a')})", file=sys.stderr)
        ids = keep
        if not ids:
            print("All listed tasks already have a complete trial; nothing to run.", file=sys.stderr)
            return 0

    if not _harbor_import_ok():
        print(
            f"harbor package not found for {sys.executable}. "
            f"pip install 'harbor=={HARBOR_VERSION}'",
            file=sys.stderr,
        )
        return 2

    missing = [name for name in _REQUIRED_ENV if not os.environ.get(name)]
    if missing:
        print(
            "Set API keys in the environment (one key per provider is enough for all models on that provider): "
            + ", ".join(missing),
            file=sys.stderr,
        )
        return 2

    jobs_dir.mkdir(parents=True, exist_ok=True)
    model = MODELS[args.config]

    agent = "pi"
    if args.config == "Best":
        agent = "adapters.routed_pi:RoutedPi"

    env = os.environ.copy()
    env["PYTHONPATH"] = str(ROOT) + os.pathsep + env.get("PYTHONPATH", "")
    # Keys stay in `env` for Harbor → Docker → Pi. Do not put secrets on the command line.

    def base_harbor_argv() -> list[str]:
        cmd: list[str] = [
            "run",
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
        key_name = _api_key_name_for_model(model)
        if key_name:
            cmd.extend(["--api-key-name", key_name])
        _append_agent_api_keys(cmd)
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
        return cmd

    repo = args.repo or os.environ.get("ROUTED_HARBOR_REPO")
    exit_code = 0
    print(f"Harbor via {sys.executable}", file=sys.stderr)

    if repo:
        argv = base_harbor_argv()
        argv.extend(["--repo", repo])
        for task_id in ids:
            argv.extend(["-i", task_id])
        cmd = _launch_harbor(argv)
        print(_redact_cmd(cmd), file=sys.stderr)
        print(f"expected harbor=={HARBOR_VERSION} agent=pi pi=={PI_VERSION}", file=sys.stderr)
        return subprocess.call(cmd, env=env)

    # Harbor Hub: one `harbor run -t swe-rebench/<name>` per held-out id (CLI accepts one -t per job).
    print(
        f"Harbor Hub tasks under {HUB_TASK_PREFIX}/ (set ROUTED_HARBOR_REPO for HF dataset mode)",
        file=sys.stderr,
    )
    print(f"expected harbor=={HARBOR_VERSION} agent=pi pi=={PI_VERSION}", file=sys.stderr)
    for task_id in ids:
        argv = base_harbor_argv()
        argv.extend(["-t", f"{HUB_TASK_PREFIX}/{task_id}"])
        cmd = _launch_harbor(argv)
        print(_redact_cmd(cmd), file=sys.stderr)
        rc = subprocess.call(cmd, env=env)
        if rc != 0:
            exit_code = rc
    return exit_code


if __name__ == "__main__":
    raise SystemExit(main())
