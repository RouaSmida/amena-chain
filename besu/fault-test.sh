#!/usr/bin/env bash
# QBFT fault-tolerance test on the AMENA Besu network (run from the repo root, after
# ./besu/start.sh and npx hardhat run scripts/deploy.ts --network besu).
#
# n = 4 validators, QBFT needs 3 commit seals per block (tolerates f = 1 faulty node).
#   Phase 0  all 4 validators up            -> blocks and transactions commit
#   Phase 1  stop NGO B (1 of 4 down)       -> blocks and transactions still commit
#   Phase 2  also stop Regulator (2 of 4)   -> block production stops, a transaction stays pending
#   Phase 3  restart both                   -> block production resumes, pending transaction commits
# NGO A is never stopped: it is the node that exposes JSON-RPC.
#
# Usage: ./besu/fault-test.sh [output-file]
set -uo pipefail
cd "$(dirname "$0")/.."
export MSYS_NO_PATHCONV=1
OUT="${1:-docs/results/besu-fault-tolerance.txt}"
: > "$OUT"

log() { echo "$*" | tee -a "$OUT"; }
run() { # print the command, then run it and log its output
  log "\$ $*"
  "$@" 2>&1 | grep -vE "^\s*$" | tee -a "$OUT"
}
probe() { # probe <MODE> [VAR=value ...]
  local mode="$1"; shift
  log "\$ MODE=$mode $* npx hardhat run scripts/besu-probe.ts --network besu"
  env MODE="$mode" "$@" npx hardhat run scripts/besu-probe.ts --network besu 2>&1 | grep -vE "^\s*$" | tee -a "$OUT"
}
ps_nodes() { run docker ps --filter "name=amena-" --format "table {{.Names}}\t{{.Status}}"; }

log "AMENA - QBFT fault-tolerance test ($(date -u '+%Y-%m-%d %H:%M:%S UTC'))"
log "4 validators (NGO A, NGO B, Partner bank, Regulator), Besu 26.11.3 in Docker on one machine."
log "QBFT quorum: 3 of 4 commit seals. Expected: 1 node down OK, 2 nodes down = no new blocks."
log ""
log "=== Phase 0: all 4 validators running ==="
ps_nodes
probe status
probe send N=3 TIMEOUT=30

log ""
log "=== Phase 1: stop 1 of 4 validators (NGO B) ==="
run docker stop amena-ngo-b
ps_nodes
probe watch SECONDS=10
probe send N=5 TIMEOUT=30

log ""
log "=== Phase 2: stop a 2nd validator (Regulator): only 2 of 4 left, below the quorum of 3 ==="
run docker stop amena-regulator
ps_nodes
probe watch SECONDS=16
probe send N=1 TIMEOUT=20
probe status

log ""
log "=== Phase 3: restart NGO B and Regulator ==="
run docker start amena-ngo-b amena-regulator
probe recover TIMEOUT=300
ps_nodes
probe watch SECONDS=10
probe send N=3 TIMEOUT=30
probe status
log ""
log "Done ($(date -u '+%Y-%m-%d %H:%M:%S UTC'))."
