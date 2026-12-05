# AMENA live demo: 5 minutes on the 4-validator Besu network

Presenter: **Rooya Jelassi** (slide 11). Full Besu guide and troubleshooting: [docs/BESU.md](../BESU.md).

The whole script was rehearsed on 6 Dec 2026 on the team laptop, and every step succeeded. The raw log, with the wall-clock time of each command, is in [docs/results/demo-rehearsal-besu.txt](../results/demo-rehearsal-besu.txt). The commands themselves take about 100 s; the rest of the 5 minutes is for explaining.

| Step | Command | Measured in rehearsal |
|---|---|---|
| Stop and reset the chain | `./besu/stop.sh` | 3.5 s |
| Start 4 validators | `./besu/start.sh` | 21.9 s |
| Deploy the 3 contracts | `deploy.ts --network besu` | 20.8 s |
| Run the scenario (11 transactions) | `demo.ts --network besu` | 23.5 s |
| Stop NGO B | `docker stop amena-ngo-b` | 2.5 s |
| Send 3 transactions with 3 of 4 validators | `besu-probe.ts`, MODE=send N=3 | 12.9 s (3/3 committed) |
| Restart NGO B | `docker start amena-ngo-b` | 0.5 s |

---

## Before the pitch (30 minutes before, not on stage)

1. Start **Docker Desktop** and wait for "Engine running".
2. Open **Git Bash** (not PowerShell: the `.sh` scripts and the `MODE=...` syntax are bash) in the repository root, `amena-chain/`.
3. Check that nothing is missing:
   ```bash
   docker image ls hyperledger/besu    # 26.11.3 must be listed (no download on stage)
   npx hardhat compile                 # "Nothing to compile" or a successful compile
   ```
4. Do one full rehearsal with the commands below. Then leave the network **running**, as a fallback for step 1.
5. Increase the terminal font size. Clear the screen (`clear`). Keep this file open on a second screen or printed.

**Never stop `amena-ngo-a`**: it is the only node that exposes JSON-RPC (127.0.0.1:8545). Never use `./besu/stop.sh --reset` on stage: it deletes the keys.

---

## On stage (5:00)

### 0:00–0:40 · Step 1: start the federated network

```bash
./besu/stop.sh && ./besu/start.sh
```

**Say:** "Four Hyperledger Besu validators, one per consortium member: NGO A, NGO B, the partner bank and the regulator. QBFT consensus, a block every 2 seconds, gas price zero, and only these 4 nodes are allowlisted. They run in Docker on this laptop."

**Point at:** the line `Network up: block …, NGO A connected to 3 peers (expected 3)` and the list of 4 validators.

> If you prefer not to restart live, skip `stop.sh`/`start.sh` and show the network that is already running:
> `docker ps --filter name=amena- --format "table {{.Names}}\t{{.Status}}"` and `npx hardhat run scripts/besu-probe.ts --network besu`. Then run step 2 anyway: `deploy.ts` overwrites `deployments/besu.json`.

### 0:40–1:10 · Step 2: deploy the same contracts, unchanged

```bash
npx hardhat run scripts/deploy.ts --network besu
```

**Say:** "These are the same three contracts we tested on Hardhat, unchanged: AmenaRoles, AmenaProcurement and AmenaPayments. The script also gives each actor their role."

### 1:10–2:40 · Step 3: run the scenario

```bash
npx hardhat run scripts/demo.ts --network besu
```

**Say:** "A 2,500 TND food-parcel order. It is above 1,000 TND, so the independent controller must co-sign." Then scroll up and point at:
- **Step [4]:** `requestPayment … BEFORE the representative co-signed`, then `REJECTED by the contract - revert OrderNotPayable(1); status 0 (no state change)`. "The finance officer tried to request payment before the beneficiary representative confirmed the delivery. The contract refused."
- For each step: the **transaction hash**, the **block number** and **which validator proposed the block**. "The proposer rotates: the regulator, NGO A, NGO B, the bank. No single member writes the ledger."
- The final state: `Payment #1: status Settled`, with the treasurer and the controller as two different addresses, and the bank reference hash.
- The summary: 10 successful transactions and 1 rejected attempt, 955,337 gas, confirmation about 2 s. "These timings are 4 validators on one machine, not a multi-site network."

### 2:40–3:50 · Step 4: stop 1 of the 4 validators live

```bash
docker stop amena-ngo-b
docker ps --filter name=amena- --format "table {{.Names}}\t{{.Status}}"
MODE=send N=3 TIMEOUT=30 npx hardhat run scripts/besu-probe.ts --network besu
```

**Say:** "We stop NGO B's node. Only 3 validators are left, which is still the QBFT quorum of 3 out of 4." When `3/3 transactions committed` appears: "The ledger keeps working with one member down."

**Expect:** one transaction can take longer, around 5–6 s (5,552 ms in the rehearsal, 5,930 ms in the recorded test). This happens when it is the stopped node's turn to propose: QBFT changes round and the next validator proposes instead. Say so if the professor notices.

### 3:50–4:40 · Step 5: restart the node and show recovery

```bash
docker start amena-ngo-b
MODE=watch SECONDS=10 npx hardhat run scripts/besu-probe.ts --network besu
npx hardhat run scripts/besu-probe.ts --network besu
```

**Say:** "NGO B is back. It catches up with the chain and reconnects: NGO A shows 3 peers again." In the rehearsal, `peers: 3` appeared about 15 s after `docker start`. If it still shows 2, run the last command again after a few seconds.

### 4:40–5:00 · Wrap-up

**Say:** "So: the rule 'pay only after verified delivery' is enforced on a real federated network, transactions are final in about 2 seconds, and losing one member does not stop the ledger. With 2 of 4 down it halts safely; we measured that too (slide 13)."

Do **not** stop a second node live. Recovery from 2 down took 67.7 s in our test (QBFT round-change timers), which is too long for the demo. Show [docs/results/besu-fault-tolerance.txt](../results/besu-fault-tolerance.txt) if asked.

---

## Backup plan

Decide quickly: if a step fails and a second try does not fix it within 30 s, switch.

**Plan B: the same scenario on Hardhat** (no Docker needed, one command, about 3–4 s):

```bash
npx hardhat run scripts/demo.ts
```

It deploys on Hardhat's in-process network and runs the same 11 transactions, including the `OrderNotPayable` rejection (955,337 gas). **Say clearly:** "This is our test environment. It has no consensus, so there is no proposer and the timings are not network performance."

Variant with a separate node (two Git Bash windows):
```bash
npx hardhat node                                         # window 1, leave it open
npx hardhat run scripts/deploy.ts --network localhost    # window 2
npx hardhat run scripts/demo.ts   --network localhost
```

**Plan C: show the recorded Besu runs** (no command at all):
- [docs/results/demo-besu-output.txt](../results/demo-besu-output.txt): the scenario on Besu, with the rejected step [4], hashes, blocks and proposers.
- [docs/results/besu-fault-tolerance.txt](../results/besu-fault-tolerance.txt): 1 of 4 down (5/5 committed), 2 of 4 down (halted), restart and recovery.
- [docs/results/demo-rehearsal-besu.txt](../results/demo-rehearsal-besu.txt): this exact script, run on 6 Dec 2026.

## Quick fixes

| Problem | Fix |
|---|---|
| `ERROR: Docker is not running` | Start Docker Desktop and wait for "Engine running"; then go to Plan B if the time is up. |
| `start.sh` waits, then `RPC did not answer` | `docker logs amena-ngo-a`; otherwise Plan B. |
| `demo.ts` fails with an address or contract error | `deployments/besu.json` is stale: run `deploy.ts --network besu` again. |
| Run the demo a second time | Just run `demo.ts` again: it creates a new order (#2, #3, …) on the same deployment. |
| In PowerShell instead of Git Bash | `$env:MODE="send"; $env:N="3"; npx hardhat run scripts/besu-probe.ts --network besu`; the `.sh` scripts still need Git Bash. |

After the pitch: `./besu/stop.sh` stops and removes the 4 containers.
