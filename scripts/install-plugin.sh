#!/usr/bin/env bash
# Install routed-harness into the pinned Pi agent directory.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PI_VERSION="$(node -p "require('$ROOT/package.json').devDependencies['@earendil-works/pi-coding-agent'].replace(/^\^/, '')")"
AGENT_DIR="${PI_CODING_AGENT_DIR:-$HOME/.pi/agent}"
EXT_DIR="$AGENT_DIR/extensions/routed-harness"

echo "Pi package pin: @earendil-works/pi-coding-agent@${PI_VERSION}"
echo "Agent dir: $AGENT_DIR"

cd "$ROOT"
if [[ ! -d node_modules/@earendil-works/pi-coding-agent ]]; then
  npm install
fi
npm run build

mkdir -p "$EXT_DIR"
ln -sfn "$ROOT/dist/extension.js" "$EXT_DIR/index.js"
cp -f "$ROOT/policy.yaml" "$EXT_DIR/policy.yaml"
mkdir -p "$AGENT_DIR"
cp -f "$ROOT/config/model_prices.yaml" "$EXT_DIR/model_prices.yaml"
echo "Linked extension -> $EXT_DIR/index.js"
echo "Restart Pi, or run Harbor with the routed-pi adapter. Eval runs must use Docker (Harbor), not host Pi."
