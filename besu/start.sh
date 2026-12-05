#!/usr/bin/env bash
# Start the AMENA 4-validator Besu QBFT network (NGO A, NGO B, partner bank, regulator).
# Works on Linux/macOS and on Windows (Git Bash + Docker Desktop).
#
# First run: generates the QBFT genesis and the 4 node keys with
#   besu operator generate-blockchain-config
# then writes the node allowlist (permissions_config.toml) and static-nodes.json.
# Generated files live in besu/generated/ (git-ignored: they contain private keys).
set -euo pipefail

cd "$(dirname "$0")"
export MSYS_NO_PATHCONV=1            # Git Bash: do not rewrite /config, /work paths
IMAGE="hyperledger/besu:26.11.3"
RPC="http://127.0.0.1:8545"
NAMES=(ngo-a ngo-b bank regulator)
LABELS=("NGO A" "NGO B" "Partner bank" "Regulator")
IPS=(172.31.226.11 172.31.226.12 172.31.226.13 172.31.226.14)

# Host path of this folder, in a form Docker accepts (C:/... on Windows).
HOST_DIR="$(pwd -W 2>/dev/null || pwd)"

rpc() { # rpc <method> <params-json>
  curl -s -m 3 -X POST -H "Content-Type: application/json" \
    --data "{\"jsonrpc\":\"2.0\",\"method\":\"$1\",\"params\":$2,\"id\":1}" "$RPC" || true
}

if ! docker info >/dev/null 2>&1; then
  echo "ERROR: Docker is not running. Start Docker Desktop and try again." >&2
  exit 1
fi

if [ ! -f generated/genesis.json ]; then
  echo "==> Generating QBFT genesis and 4 validator keys ($IMAGE)"
  rm -rf generated
  mkdir -p generated
  # Generate inside the container, then copy out (writing directly to a Docker Desktop
  # bind mount fails with "Output directory already exists" on Windows).
  docker run --rm --entrypoint sh -v "$HOST_DIR:/work" "$IMAGE" -c \
    "besu operator generate-blockchain-config --config-file=/work/qbftConfigFile.json \
       --to=/tmp/networkFiles --private-key-file-name=key && cp -r /tmp/networkFiles /work/generated/"
  cp generated/networkFiles/genesis.json generated/genesis.json

  enodes=()
  validators_json="{"
  i=0
  for dir in generated/networkFiles/keys/*/; do
    addr="$(basename "$dir")"
    name="${NAMES[$i]}"
    mkdir -p "generated/nodes/$name"
    cp "$dir/key" "$dir/key.pub" "generated/nodes/$name/"
    pub="$(tr -d '\r\n' < "$dir/key.pub" | sed 's/^0x//')"
    enode="enode://$pub@${IPS[$i]}:30303"
    enodes+=("\"$enode\"")
    [ $i -gt 0 ] && validators_json+=","
    validators_json+="\"$addr\":{\"name\":\"$name\",\"label\":\"${LABELS[$i]}\",\"ip\":\"${IPS[$i]}\",\"container\":\"amena-$name\"}"
    i=$((i + 1))
  done
  validators_json+="}"
  if [ "$i" -ne 4 ]; then echo "ERROR: expected 4 keys, found $i" >&2; exit 1; fi

  list="$(IFS=,; echo "${enodes[*]}")"
  echo "nodes-allowlist=[$list]" > generated/permissions_config.toml
  echo "[$list]" > generated/static-nodes.json
  echo "$validators_json" > generated/validators.json
  echo "==> Validators:"
  for n in "${!NAMES[@]}"; do
    a=$(basename "$(ls -d generated/networkFiles/keys/*/ | sed -n "$((n + 1))p")")
    echo "    ${LABELS[$n]}  ${a}  (${IPS[$n]})"
  done
fi

echo "==> Starting 4 Besu nodes (docker compose up -d)"
docker compose -f docker-compose.yml up -d

echo "==> Waiting for JSON-RPC on $RPC (NGO A) and for blocks..."
for _ in $(seq 1 90); do
  bn="$(rpc eth_blockNumber '[]' | sed -n 's/.*"result":"\(0x[0-9a-fA-F]*\)".*/\1/p')"
  if [ -n "$bn" ] && [ "$((bn))" -ge 2 ]; then break; fi
  sleep 2
done
if [ -z "${bn:-}" ]; then
  echo "ERROR: RPC did not answer. Check: docker compose -f besu/docker-compose.yml logs ngo-a" >&2
  exit 1
fi
peers="$(rpc net_peerCount '[]' | sed -n 's/.*"result":"\(0x[0-9a-fA-F]*\)".*/\1/p')"
echo "==> Network up: block $((bn)), NGO A connected to $((peers)) peers (expected 3)"
echo "    Validators (qbft_getValidatorsByBlockNumber latest):"
rpc qbft_getValidatorsByBlockNumber '["latest"]' | sed 's/.*"result":\[\(.*\)\].*/\1/' | tr ',' '\n' | sed 's/^/      /'
echo
echo "Next: npx hardhat run scripts/deploy.ts --network besu"
echo "      npx hardhat run scripts/demo.ts   --network besu"
