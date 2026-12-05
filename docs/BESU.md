# AMENA on a federated Besu QBFT network

## What it is

`besu/` starts a **real permissioned blockchain** of 4 Hyperledger Besu nodes. Each node is a QBFT validator and stands for one organisation of the consortium:

| Node (container) | Organisation | IP on the Docker network | JSON-RPC |
|---|---|---|---|
| `amena-ngo-a` | NGO A | 172.31.226.11 | **yes**: `http://127.0.0.1:8545` (localhost only) |
| `amena-ngo-b` | NGO B | 172.31.226.12 | no |
| `amena-bank` | Partner bank | 172.31.226.13 | no |
| `amena-regulator` | Regulator | 172.31.226.14 | no |

**Settings:**
- **Image:** `hyperledger/besu:26.11.3` (official, pinned).
- **Consensus:** QBFT, chain id 2026.
- **Block period:** 2 s.
- **Fault tolerance:** a block needs 3 of 4 validator signatures, so the network tolerates 1 faulty validator.
- **Fees:** gas price 0 and base fee 0. There is **no cryptocurrency**; the demo accounts are prefunded only because Ethereum transactions need a balance field.
- **EVM:** Berlin/London at block 0. The contracts are compiled for `paris`, so there is no `PUSH0`.
- **Permissioning:** discovery is off. Nodes connect through `static-nodes.json`, and a **node allowlist** accepts only the 4 validator enodes.
- **Keys and genesis:** generated with `besu operator generate-blockchain-config` on the first start.

The **contracts are unchanged**: the same `AmenaRoles`, `AmenaProcurement` and `AmenaPayments` (tag `v2-after-audit`) are deployed with the same `deploy.ts` and `demo.ts`.

## Why it was added (6 Dec 2026)

Hardhat (used for tests, audit and gas) mines instantly in one process. It cannot show what makes AMENA *federated*:
- several organisations produce the blocks together;
- no single member can rewrite the ledger;
- the ledger keeps working when one member goes down.

With this network we can **show and measure** that:
- the 4 validators take turns proposing blocks;
- a transaction is final after about 2 s;
- with 1 node stopped the chain continues, and with 2 stopped it halts.

All 4 nodes run on **one laptop**, so this is a faithful QBFT network but not a measurement of a real multi-site deployment.

## Requirements

- **Docker Desktop** running (Windows/macOS), or Docker Engine with the Compose plugin (Linux).
- **Git Bash** on Windows (the `.sh` scripts are bash).
- `npm install` already done (Node 26 tested).
- Free: TCP port **8545** on 127.0.0.1 and the subnet **172.31.226.0/24**.

## Run it (from the repo root)

```bash
# 1. Start: generates keys + genesis on the first run, starts 4 nodes, waits for blocks
./besu/start.sh

# 2. Deploy the 3 contracts and set up the demo roles
npx hardhat run scripts/deploy.ts --network besu      # or: npm run besu:deploy

# 3. Run the 2,500 TND scenario (shows the block and the proposing validator of each tx)
npx hardhat run scripts/demo.ts --network besu        # or: npm run besu:demo

# 4. Measurements: validators, block period, 20 sequential tx + burst of 20
npx hardhat run scripts/besu-measure.ts --network besu   # or: npm run besu:measure

# 5. Fault test: stop NGO B, then the regulator, then restart both
#    (writes docs/results/besu-fault-tolerance.txt; takes about 3-4 minutes)
./besu/fault-test.sh

# 6. Stop
./besu/stop.sh            # removes the containers (the chain restarts from block 0 next time)
./besu/stop.sh --reset    # also deletes besu/generated/ (new keys and genesis next time)
```

Each `start.sh` after a `stop.sh` begins a **new chain** (the node data is not kept), so run `deploy.ts` again.

**Useful checks:**
```bash
docker ps --filter name=amena-                       # 4 containers "Up"
docker logs -f amena-ngo-a                           # "Imported #N" every 2 s
npx hardhat run scripts/besu-probe.ts --network besu # head block, peers, validators (MODE=status)
```

**Live demo of fault tolerance by hand** (for the pitch):
```bash
docker stop amena-ngo-b                               # 3 of 4 left: blocks continue
MODE=send N=2 npx hardhat run scripts/besu-probe.ts --network besu   # transactions commit
docker start amena-ngo-b                              # back to 4 of 4
```
Do not stop `amena-ngo-a`: it is the node the scripts talk to.

## Files

| File | Purpose |
|---|---|
| `besu/qbftConfigFile.json` | input to `generate-blockchain-config`: genesis (chain id, QBFT settings, prefunded demo accounts) and "generate 4 node keys" |
| `besu/config.toml` | settings shared by all nodes (gas price 0, discovery off, node allowlist on) |
| `besu/docker-compose.yml` | the 4 services, fixed IPs, RPC only on NGO A |
| `besu/start.sh`, `besu/stop.sh` | start/stop; `start.sh` also writes `permissions_config.toml`, `static-nodes.json` and `validators.json` |
| `besu/fault-test.sh` | the automated fault-tolerance test |
| `besu/generated/` | **created on your machine, never committed**: node private keys, genesis, allowlist |
| `scripts/besu-measure.ts`, `scripts/besu-probe.ts`, `scripts/lib/chain.ts` | measurements and probes |

Because keys are generated per machine, **validator addresses differ on each laptop**. The contract addresses are the same, because they depend only on the deployer account and its nonce.

## Results

Measured on 5 Dec 2026; see [results/besu-kpis.md](results/besu-kpis.md) for the full numbers and raw outputs:
- **Validators and rotation:** 4 validators, confirmed by `qbft_getValidatorsByBlockNumber`. Proposers rotated evenly (24 / 25 / 25 / 24 blocks over blocks 1–99).
- **Block period:** 2.00 s observed.
- **Confirmation time:**
  - median 1,981 ms (20 sequential transactions);
  - median 1,974 ms (demo, 10 transactions);
  - a burst of 20 fitted in one block.
- **Fault tolerance:**
  - 1 of 4 validators stopped: still commits;
  - 2 of 4 stopped: no blocks;
  - after restart: blocks resumed after 67.7 s, and the pending transaction committed.

## Common problems (Windows / Docker)

| Symptom | Cause / fix |
|---|---|
| `ERROR: Docker is not running` | Start Docker Desktop and wait until it says "Engine running". |
| Paths like `C:/Program Files/Git/config/...` in errors | Git Bash rewrites paths that start with `/`. The scripts set `MSYS_NO_PATHCONV=1`; do the same if you type `docker` commands with container paths by hand. |
| `Output directory already exists` during generation | Writing straight to a Docker Desktop bind mount fails. `start.sh` generates in the container's `/tmp` and copies out; if a half-finished `besu/generated/` exists, run `./besu/stop.sh --reset`. |
| `port is already allocated` / `address already in use` on 8545 | A `npx hardhat node` is still running. Stop it with Ctrl+C. If a `node.exe` is still running, end it in Task Manager. |
| `Pool overlaps with other one on this address space` | Another Docker network uses 172.31.226.0/24. Remove it (`docker network ls`, `docker network rm ...`) or change the subnet and IPs in `docker-compose.yml` and `start.sh`. |
| Hardhat: `could not decode result data` / contract not found | The chain was restarted, so the old deployment is gone. Run `deploy.ts --network besu` again. |
| `start.sh` waits, then `RPC did not answer` | Check `docker logs amena-ngo-a`. The first start downloads the Besu image (791 MB on disk here), which can take a while. |
| Peers < 3 | One container is down (`docker ps -a`), or the keys don't match the allowlist: `./besu/stop.sh --reset && ./besu/start.sh`. |
| After restarting stopped nodes, no block for about 1 minute | Normal. QBFT round-change timers double while quorum is lost (4 → 8 → 16 → 32 → 64 s); the nodes must reach the same round again. |
| `bash\r: No such file or directory` | The script has CRLF endings (should not happen, `.gitattributes` forces LF). Run `git config core.autocrlf input`, then check it out again (or `dos2unix besu/*.sh`). |

## Limits

- All 4 validators run on one machine and one Docker network, so there is **no real network latency** between organisations.
- Only **crash** faults were tested (stopped containers). A dishonest (Byzantine) validator was not simulated.
- Only one node exposes JSON-RPC. In production each organisation would use its own node, with TLS and authentication.
- There is no account permissioning: anyone who can reach the RPC can send transactions, and the contracts' roles decide what is allowed. The demo accounts use the **public** Hardhat test mnemonic.
