# AMENA — KPIs on the federated Besu QBFT network

All values come from commands run on 5 Dec 2026 between 22:09 and 22:18 UTC. The raw outputs are in this folder:
- [demo-besu-output.txt](demo-besu-output.txt): the scenario on Besu;
- [besu-measure.txt](besu-measure.txt): consensus facts read from the nodes, 20 sequential transactions, a burst of 20;
- [besu-fault-tolerance.txt](besu-fault-tolerance.txt): stopping and restarting validators, with node log excerpts;
- [deploy-besu-output.txt](deploy-besu-output.txt): deployment.

**Setup:**
- **Network:** 4 Hyperledger Besu **26.11.3** validators (NGO A, NGO B, partner bank, regulator) with **QBFT** consensus, each in its own Docker container, **all on one Windows 11 laptop** (Docker Desktop, one bridge network).
- **Settings:** block period 2 s, gas price 0, node allowlist of the 4 enodes.
- **Contracts:** v2 (tag `v2-after-audit`), **unchanged**: the same bytecode as on Hardhat.
- **Measurement:** confirmation time is the wall-clock time from sending a transaction to receiving its receipt, polled every 100 ms through the NGO A node's JSON-RPC.

These figures are **separate from the Hardhat figures** in [kpis.md](kpis.md). Hardhat mines instantly and has no consensus; the figures here come from real QBFT consensus between 4 nodes.

## 1. Consensus, read from the nodes

| Check | Result | Method |
|---|---|---|
| Client | `besu/v26.11.3/linux-x86_64/openjdk-java-25` | `web3_clientVersion` |
| Chain id | 2026 | `eth_chainId` |
| Validators | **4**: NGO A `0x2189…2670`, NGO B `0x48d7…76a5`, Partner bank `0xe573…fbd3`, Regulator `0xe685…a5ec`; the same set at block 1 and at the latest block | `qbft_getValidatorsByBlockNumber("latest")`, `("0x1")` |
| Proposer rotation | blocks 1–99: NGO A 24, NGO B 25, Partner bank 25, Regulator 24 | `qbft_getSignerMetrics` |
| Block period | **2.00 s** observed over blocks 69–99 (genesis `blockperiodseconds = 2`) | block timestamps |
| Permissioning | `perm_getNodesAllowlist` returns exactly the 4 validator enodes; NGO A has 3 peers | `perm_getNodesAllowlist`, `net_peerCount` |
| No cryptocurrency | `eth_gasPrice` = 0 wei, `baseFeePerGas` = 0 | `eth_gasPrice`, latest block |
| Same bytecode as Hardhat | full scenario gas = **955,337** on Besu, identical to Hardhat | [demo-besu-output.txt](demo-besu-output.txt) vs [demo-output.txt](demo-output.txt) |

## 2. Confirmation time on QBFT (all 4 validators up)

| Sample | n | min | median | mean | p95 | max | Blocks |
|---|---|---|---|---|---|---|---|
| Demo scenario, successful transactions (one after the other) | 10 | 673 ms | **1,974 ms** | **1,861 ms** | — | 2,074 ms | 10 (#71–#81) |
| 20 `createOrder` sent one after the other (each waits for its receipt) | 20 | 1,528 ms | **1,981 ms** | **1,970 ms** | 2,069 ms | 2,069 ms | 20 (#100–#119) |
| Burst: 20 `createOrder` sent back to back | 20 | 1,346 ms | **1,721 ms** | **1,727 ms** | 2,100 ms | 2,100 ms | **1** (#120) |

- **What this means:** a transaction is final as soon as the next QBFT block that contains it is committed by 3 of the 4 validators. There is no "wait for N confirmations". With a 2-second block period, confirmation takes about 2 s at most (median ≈ 2.0 s when transactions are sent one after the other).
- **Burst:** all 20 transactions fitted in one block and were all confirmed 2,153 ms after the first was sent, which is 9.3 tx/s *for this burst*. This is **not** a maximum-throughput test.
- **Compared with Hardhat:** the median there was 13.7 ms through the local node, because Hardhat mines instantly. The roughly 2 s on Besu is the cost of real consensus with a 2 s block period.

## 3. Fault tolerance (QBFT, n = 4, quorum = 3, tolerates f = 1)

Test script: [`besu/fault-test.sh`](../../besu/fault-test.sh). NGO A is never stopped, because it is the node that exposes JSON-RPC. "Stopped" here means the container is down (a crash fault).

| Phase | Validators running | What we did | Result (measured) |
|---|---|---|---|
| 0 | 4 / 4 | sent 3 transactions | 3/3 committed (blocks #144–#146), 1.4–2.0 s each |
| 1 | **3 / 4** (`docker stop amena-ngo-b`) | watched 10 s, sent 5 transactions | **blocks still produced** (3 new blocks in 10 s); **5/5 transactions committed** (blocks #152–#156). One took 5,930 ms: when the stopped NGO B was due to propose, the round timed out and the next validator proposed. |
| 2 | **2 / 4** (`docker stop amena-regulator`) | watched 16 s, sent 1 transaction | **block production stopped**: head stuck at #156 (0 new blocks in 16 s; head 50 s old when checked). The transaction was **not confirmed after 20 s** and stayed pending. NGO A peers: 1. |
| 3 | 4 / 4 (`docker start amena-ngo-b amena-regulator`) | waited for the head to move, then sent 3 transactions | **recovered**: block #157 produced **67.7 s** after `docker start` returned. The pending transaction **committed in #157**. Then 5 new blocks in 10 s, 3/3 transactions committed, 3 peers. |

**Why recovery took 67.7 s** (from the node logs in [besu-fault-tolerance.txt](besu-fault-tolerance.txt)):
- The restarted Besu process was up in about **6.7 s** (22:16:11.6 "Starting Besu" → 22:16:18.3 "main loop is up").
- While blocks were stuck, the 2 remaining validators kept timing out, and their round timer doubled each time (4 s → 8 s → 16 s → 32 s → 64 s). They reached **round 4** at 22:16:19.
- The restarted nodes started at round 1 and moved up to round 4 at 22:17:18. At that point 3 validators agreed on the same round, and block #157 was imported at 22:17:18.5.

So recovery time **depends on how long quorum was lost**: the longer the outage, the longer the round timers. Lowering `requesttimeoutseconds` would shorten this, but that was not tested.

## Limits of these measurements

- **One laptop.** All 4 validators share one CPU and one Docker bridge network. There is no real network latency between organisations; on separate servers or sites, confirmation times would be higher.
- **Crash faults only.** We stopped containers. We did **not** test a *dishonest* (Byzantine) validator, such as one sending conflicting votes. QBFT is designed to tolerate f = 1 Byzantine validator out of 4, but that was not demonstrated here.
- **Small samples:** 10 + 20 + 20 transactions and one fault-tolerance run. There was no load test and no maximum-throughput test.
- **Single entry point.** One JSON-RPC entry point (NGO A) was used for the demo. Consensus does not depend on it, but the client does: if NGO A is down, the demo cannot send transactions. In production each organisation would use its own node.
- **Keys.** Node keys are generated locally by `besu/start.sh` and are not protected by an HSM. The demo accounts use the public Hardhat test mnemonic and are for local testing only.
