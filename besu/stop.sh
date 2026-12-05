#!/usr/bin/env bash
# Stop the AMENA Besu network.
#   ./besu/stop.sh          stop and remove the 4 containers (the chain is reset on next start;
#                           keys and genesis in besu/generated/ are kept)
#   ./besu/stop.sh --reset  same, and delete besu/generated/ (new keys + genesis on next start)
set -euo pipefail
cd "$(dirname "$0")"
export MSYS_NO_PATHCONV=1

docker compose -f docker-compose.yml down
rm -f ../deployments/besu.json   # contract addresses are no longer valid

if [ "${1:-}" = "--reset" ]; then
  rm -rf generated
  echo "==> besu/generated/ deleted: new keys and genesis will be generated on next start."
fi
echo "==> AMENA Besu network stopped."
