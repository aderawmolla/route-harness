#!/usr/bin/env python3
"""Verify Harbor eval prerequisites without running paid agent trials (no LLM calls).

Uses Harbor `run --dry-run` only (metadata / config preflight).
"""
from __future__ import annotations

import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
_HARBOR_CLI_BOOT = (
    "import sys; from harbor.cli.main import app; sys.argv=['harbor']+sys.argv[1:]; app()"
)
HUB_TASK_PREFIX = os.environ.get("ROUTED_HARBOR_TASK_PREFIX", "swe-rebench")
SAMPLE_TASK = "nesquena__hermes-webui-330_interface"
PI_VERSION = "1.8.0"


def ok(msg: str) -> None:
    print(f"  OK  {msg}")


def fail(msg: str) -> None:
    print(f"  FAIL  {msg}", file=sys.stderr)


def check_ctypes() -> bool:
    print("1. Python ctypes (Harbor host process)")
    print(f"     interpreter: {sys.executable}")
    try:
        from _ctypes import Union  # noqa: F401
        import ctypes  # noqa: F401

        ok("_ctypes and ctypes import")
    except ImportError as e:
        fail(str(e))
        return False
    try:
        from harbor.trial.workspace_watcher import TEXT_LIMIT  # noqa: F401

        ok(f"harbor workspace_watcher (TEXT_LIMIT={TEXT_LIMIT})")
    except ImportError as e:
        fail(f"Harbor workspace path failed (this was the _ctypes crash): {e}")
        return False
    harbor_sh = shutil.which("harbor")
    if harbor_sh:
        try:
            first = Path(harbor_sh).read_text(encoding="utf-8").splitlines()[0]
            print(f"     note: `harbor` on PATH → {first}")
            if "usr/local/bin/python3.14" in first:
                print("     note: ignore `harbor` CLI; use python3 scripts/run_config.py")
        except OSError:
            pass
    return True


def check_harbor_pkg() -> bool:
    print("2. Harbor package")
    try:
        import harbor

        v = getattr(harbor, "__version__", None)
        ok(f"harbor import{f' {v}' if v else ''}")
        return True
    except ImportError:
        fail(f"pip install harbor for {sys.executable}")
        return False


def check_docker() -> bool:
    print("3. Docker daemon")
    r = subprocess.run(["docker", "info"], capture_output=True, text=True)
    if r.returncode != 0:
        fail("docker not running or not permitted")
        return False
    ok("docker info")
    print("3b. Docker DNS (Pi install needs nodejs.org)")
    dns = subprocess.run(
        [
            "docker",
            "run",
            "--rm",
            "alpine:3.20",
            "wget",
            "-q",
            "-O",
            "/dev/null",
            "--timeout=8",
            "https://nodejs.org/",
        ],
        capture_output=True,
        text=True,
    )
    if dns.returncode == 0:
        ok("container can reach nodejs.org")
        return True
    fail("container cannot reach nodejs.org (NetworkConnectionError on Pi install)")
    if dns.stderr:
        print(f"     {dns.stderr.strip()[:200]}", file=sys.stderr)
    return False


def check_keys() -> bool:
    print("4. API keys (presence only, not values)")
    good = True
    for name in ("OPENAI_API_KEY", "GEMINI_API_KEY"):
        if os.environ.get(name, "").strip():
            ok(f"{name} set")
        else:
            fail(f"{name} missing — source .env")
            good = False
    return good


def check_plugin_build() -> bool:
    print("5. Plugin bundle (needed for Best)")
    bundle = ROOT / "dist" / "extension.js"
    if bundle.is_file():
        ok(str(bundle))
        return True
    fail("run: npm run build")
    return False


def harbor_dry_run(model: str, agent: str, extra_argv: list[str] | None = None) -> bool:
    argv = [
        "run",
        "--dry-run",
        "-t",
        f"{HUB_TASK_PREFIX}/{SAMPLE_TASK}",
        "-a",
        agent,
        "--ak",
        f"version={PI_VERSION}",
        "-m",
        model,
        "-e",
        "docker",
    ]
    if extra_argv:
        argv.extend(extra_argv)
    cmd = [sys.executable, "-c", _HARBOR_CLI_BOOT, *argv]
    print(f"     dry-run: -m {model} -a {agent}")
    r = subprocess.run(cmd, cwd=ROOT, env=os.environ.copy(), text=True)
    if r.returncode == 0:
        ok("harbor run --dry-run exited 0")
        return True
    fail(f"harbor dry-run exit {r.returncode}")
    return False


def check_harbor_dry_runs() -> bool:
    print("6. Harbor dry-run (no trial execution, no LLM billing)")
    env = os.environ.copy()
    env["PYTHONPATH"] = str(ROOT) + os.pathsep + env.get("PYTHONPATH", "")
    old = os.environ.copy()
    os.environ.update(env)
    try:
        a = os.environ.get("ROUTED_CONFIG_A_MODEL", "openai/gpt-5.5")
        b = os.environ.get("ROUTED_CONFIG_B_MODEL", "google/gemini-2.5-flash-lite")
        ok_a = harbor_dry_run(a, "pi", ["--api-key-name", "OPENAI_API_KEY"])
        ok_b = harbor_dry_run(b, "pi", ["--api-key-name", "GEMINI_API_KEY"])
        ok_best = harbor_dry_run(
            "routed/best",
            "adapters.routed_pi:RoutedPi",
            ["--ae", "ROUTED_HARNESS=on"],
        )
        return ok_a and ok_b and ok_best
    finally:
        os.environ.clear()
        os.environ.update(old)


def main() -> int:
    print("verify_eval_env.py — no paid Harbor trials\n")
    checks = [
        check_ctypes(),
        check_harbor_pkg(),
        check_docker(),
        check_keys(),
        check_plugin_build(),
        check_harbor_dry_runs(),
    ]
    print()
    if all(checks):
        print("All checks passed. Safe to run:")
        print("  python3 scripts/run_config.py --config B --task-ids HELDOUT.md")
        return 0
    print("Fix failures above before running full eval (costs API + time).", file=sys.stderr)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())