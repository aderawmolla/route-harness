"""Harbor agent adapter: stock Pi plus the routed-harness extension.

Harbor's built-in `pi` agent (harbor.agents.installed.pi) only auto-injects
MCP and max-turns extensions. This adapter deploys our bundled plugin into
the sandbox before Pi starts, then harvests decisions.jsonl afterwards.

Module path is `adapters.routed_pi` so it does not shadow the `harbor` package.
"""
from __future__ import annotations

import base64
import shlex
from pathlib import Path

from harbor.agents.installed.pi import Pi
from harbor.environments.base import BaseEnvironment
from harbor.models.agent.context import AgentContext

ROOT = Path(__file__).resolve().parents[1]
BUNDLE = ROOT / "dist" / "extension.js"
POLICY = ROOT / "policy.yaml"
PRICES = ROOT / "config" / "model_prices.yaml"


class RoutedPi(Pi):
    @staticmethod
    def name() -> str:
        return "routed-pi"

    @classmethod
    def check_model_credentials(cls, connection, *, kwargs, env, explicit_env=None):
        provider = getattr(connection, "provider", None) or ""
        if provider == "routed":
            return
        return super().check_model_credentials(
            connection, kwargs=kwargs, env=env, explicit_env=explicit_env
        )

    async def run(self, instruction: str, environment: BaseEnvironment, context: AgentContext) -> None:
        await self._deploy_plugin(environment)
        await super().run(instruction, environment, context)
        await self._harvest_traces(environment)

    async def _deploy_plugin(self, environment: BaseEnvironment) -> None:
        if not BUNDLE.is_file():
            raise FileNotFoundError(f"Build the plugin first: {BUNDLE} missing (npm run build)")
        files = {
            "index.js": BUNDLE.read_bytes(),
            "policy.yaml": POLICY.read_bytes(),
            "model_prices.yaml": PRICES.read_bytes(),
        }
        python = ["python3 - <<'PY'"]
        python.append("import base64, pathlib")
        python.append("root = pathlib.Path.home() / '.pi/agent/extensions/routed-harness'")
        python.append("root.mkdir(parents=True, exist_ok=True)")
        for name, data in files.items():
            b64 = base64.b64encode(data).decode("ascii")
            python.append(f"(root / '{name}').write_bytes(base64.b64decode('{b64}'))")
        python.append("print(root)")
        python.append("PY")
        await self.exec_as_agent(environment, command="\n".join(python))

    async def _harvest_traces(self, environment: BaseEnvironment) -> None:
        remote = Path(self.environment_logs_dir) / "routed-harness"
        quoted = shlex.quote(remote.as_posix())
        await self.exec_as_agent(
            environment,
            command=(
                f"mkdir -p {quoted} && "
                f"cp -a .pi/routed-harness/. {quoted}/ 2>/dev/null || true"
            ),
        )
