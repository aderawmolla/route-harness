# routed-harness

Pi coding-agent extension that routes each LLM call (and optional written sub-tasks) to a **model** and **reasoning effort**, with policy floors, stay-vs-switch cost logging, and Harbor + SWE-rebench evaluation.

Default hypothesis: routing adds nothing until traces prove otherwise.

**Customer:** Copperline Payments. Readable, stoppable routing with honest cost and accuracy accounting.

## Pinned platform

| Component | Pin | Record |
|-----------|-----|--------|
| Pi | `@earendil-works/pi-coding-agent@1.8.0` | [VERSIONS.json](./VERSIONS.json) |
| Harbor | `harbor==0.28.0`, agent `-a pi` | [VERSIONS.json](./VERSIONS.json) |
| Dataset | [SWE-rebench V2.1 Harbor](https://huggingface.co/datasets/ibragim-bad/SWE-rebench-V2.1-harbor) | not SWE-bench Verified |
| Best adapter | `adapters.routed_pi:RoutedPi` | deploys this plugin into the Harbor Docker sandbox |

The plugin uses Pi 1.8.0 `registerVirtualModel` (`routed/best`). It does **not** rewrite provider payloads. Pi itself runs **inside Harbor Docker**, not on the host, for evaluation.

## One command: install the plugin into the pinned Pi

```bash
bash scripts/install-plugin.sh
```

Requires Node 22+. Installs `@earendil-works/pi-coding-agent@1.8.0` as a dev dependency if needed, bundles `src/index.ts` → `dist/extension.js`, and links it into `$PI_CODING_AGENT_DIR/extensions/routed-harness` (default `~/.pi/agent`).

Then, in Pi: `/model routed/best`. Commands: `/route`, `/route off`, `/route on`.

## One command: run a configuration through Harbor on a list of task ids

```bash
python3 scripts/run_config.py --config A --task-ids HELDOUT.md
python3 scripts/run_config.py --config B --task-ids HELDOUT.md
python3 scripts/run_config.py --config Best --task-ids HELDOUT.md
```

| Config | Model | Routing |
|--------|-------|---------|
| **A** | `google/gemini-4-hydrogen`, default effort | off (physical model) |
| **B** | `openai/gpt-6-luna` | off |
| **Best** | `routed/best` + this plugin, Engine A | on |

Override the eval pool with `ROUTED_CONFIG_A_MODEL` (strong / Harbor A), `ROUTED_CONFIG_B_MODEL` (economy / Harbor B), and optional `ROUTED_CONFIG_STANDARD_MODEL` (middle tier for Best). Harbor and the plugin read the same vars — see [.env.example](./.env.example). `policy.yaml` stays the fallback when unset.

Keys (`GEMINI_API_KEY`, `OPENAI_API_KEY`) stay in the environment, never in git. Best needs **both** keys so a switch can actually land on the other provider.

**Setup and model choice:** [docs/RUNNING.md](./docs/RUNNING.md)

Report from artifacts only:

```bash
python3 scripts/report.py --jobs-dir runs
```

## Layout

| Path | What |
|------|------|
| `src/` | Plugin (policy, engines, cost, signals, virtual model, `/route`, JSONL) |
| `adapters/routed_pi.py` | Harbor Best agent: stock `pi` plus this plugin |
| `policy.yaml` | Machine-readable policy (version 2) |
| `POLICY.md` | Same rules, for a non-engineer |
| `DESIGN.md` | Architecture, ≤ 2 pages |
| `HELDOUT.md` | Shared task ids, unchanged |
| `runs/` | Harbor output for A, B, Best |
| `traces/` | Best-run JSONL decision records |
| `RESULTS.md` | Held-out table only |
| `PREDICTIONS.md` | Incident probabilities (commit before first held-out run) |

```bash
npm test
```

## Credits

- [Pi](https://www.npmjs.com/package/@earendil-works/pi-coding-agent) `@earendil-works/pi-coding-agent@1.8.0` — extension host and virtual-model API. The example `examples/extensions/jev-router.ts` in that package showed the `registerVirtualModel` shape. **Our** policy, floors, stay-vs-switch estimator, Engine A, traces, `/route`, and Harbor adapter are original.
- [Harbor](https://pypi.org/project/harbor/) `0.28.0` — SWE-rebench runner, built-in agent `pi`.
- [pi-jev-router](https://github.com/mejiasd3v/pi-jev-router) (MIT) — **not forked**. Engine B may call Jev through Pi's `classify()` when that catalog entry exists; otherwise a small Gemini HTTP advisor, otherwise Engine A.
