# AMENA live demo: 6 minutes on the 4-validator Besu network

Presenter: **Rooya Jelassi**, slides 16–17, right after the scenario slide (15).
- Rooya's total time is 7 minutes: 1 minute for the scenario, then this 6-minute demo.
- Full Besu guide and troubleshooting: [docs/BESU.md](../BESU.md).

The commands were rehearsed on 6 Dec 2026 on the team laptop, and every step succeeded. The raw log, with the wall-clock time of each command, is in [docs/results/demo-rehearsal-besu.txt](../results/demo-rehearsal-besu.txt).

| Step | Command | Measured in rehearsal |
|---|---|---|
| Stop and reset the chain | `./besu/stop.sh` | 3.5 s |
| Start 4 validators | `./besu/start.sh` | 21.9 s |
| Deploy the 3 contracts | `deploy.ts --network besu` | 20.8 s |
| Run the scenario (11 transactions) | `demo.ts --network besu` | 23.5 s |
| Stop NGO B | `docker stop amena-ngo-b` | 2.5 s |
| Send 3 transactions with 3 of 4 validators | `besu-probe.ts`, MODE=send N=3 | 12.9 s (3/3 committed; one took 5,552 ms) |
| Restart NGO B | `docker start amena-ngo-b` | 0.5 s |
| Watch blocks for 10 s | `besu-probe.ts`, MODE=watch | 13.2 s |
| Status | `besu-probe.ts` | 3.3 s (NGO A: 3 peers) |

The commands take about 100 s in total; the rest of the 6 minutes is for explaining. While a command runs, keep talking: each "Say" below is written to cover its waiting time.

---

## Before the pitch (30 minutes before, not on stage)

1. Start **Docker Desktop** and wait for "Engine running".
2. Open **Git Bash** in the repository root, `amena-chain/`. Do not use PowerShell: the `.sh` scripts and the `MODE=...` syntax are bash.
3. Check that nothing needs downloading:
   ```bash
   docker image ls hyperledger/besu    # 26.11.3 must be listed
   npx hardhat compile                 # "Nothing to compile" or a successful compile
   ```
4. Do one full rehearsal with the commands below. Then leave the network **running**, as a fallback for step 1.
5. Set the terminal font to a large size, maximise the window, and run `clear`. Keep this file open on a second screen or printed.

**Never stop `amena-ngo-a`**: it is the only node with JSON-RPC (127.0.0.1:8545). **Never use `./besu/stop.sh --reset`** on stage: it deletes the keys.

---

## On stage

### Slide 16 · 0:00–0:30 · Introduce the demo

**Say:** "This diagram shows our two environments. On the right, Hardhat, where we ran the 127 tests and the audit. On the left, what you will see now: a real Hyperledger Besu network with four QBFT validators, one per consortium member: NGO A, NGO B, the partner bank and the regulator. They run in Docker on this laptop, and we deploy the same contracts, unchanged."

Switch to the terminal.

### 0:30–1:15 · Step 1: start the federated network

```bash
./besu/stop.sh && ./besu/start.sh
```

**Say, while it starts (about 25 s):** "We start from a clean chain. The script starts four Besu nodes. Each has its own key, and only these four nodes are allowed to connect: that is the node allowlist. Blocks come every 2 seconds, and the gas price is zero, so there is no cryptocurrency at all."

**Point at:** `Network up: block …, NGO A connected to 3 peers (expected 3)`, and the list of the 4 validators. "Four validators, three peers each: the federation is up."

> If you prefer not to restart live, skip `stop.sh`/`start.sh` and show the network that is already running:
> `docker ps --filter name=amena- --format "table {{.Names}}\t{{.Status}}"`, then `npx hardhat run scripts/besu-probe.ts --network besu`.
> Then go on with step 2 as usual: `deploy.ts` overwrites `deployments/besu.json`.

### 1:15–2:00 · Step 2: deploy the same contracts, unchanged

```bash
npx hardhat run scripts/deploy.ts --network besu
```

**Say, while it runs (about 20 s):** "We deploy the three contracts Koussay presented: AmenaRoles, AmenaProcurement and AmenaPayments. This is the same bytecode we tested on Hardhat; nothing was changed for Besu. The script also gives each actor its role. Note that the bank, not the NGO, approves the supplier. Every deployment is itself a transaction that 3 of the 4 validators must agree on."

### 2:00–3:30 · Step 3: run the scenario

```bash
npx hardhat run scripts/demo.ts --network besu
```

**Say, while it runs (about 25 s):** "This is the scenario from the previous slide: 2,500 TND of food parcels. That is above 1,000 TND, so the independent controller will have to co-sign. Each line is one signed transaction, by one actor, confirmed by the network in about 2 seconds."

When it finishes, scroll up and **point at**:
1. **Step [4]:** `requestPayment … BEFORE the representative co-signed`, then `REJECTED by the contract - revert OrderNotPayable(1); status 0 (no state change)`.
   "The finance officer tried to request payment before the beneficiary representative confirmed the delivery. The contract refused, and the rejected attempt is itself on the ledger."
2. **Any step:** the `tx` hash, the `block` number, and `proposed by validator …`.
   "Every transaction has a hash anyone in the consortium can check. And look at the proposer: it rotates between the regulator, NGO A, NGO B and the bank. No single member writes the ledger."
3. **Final state:** `Payment #1: status Settled`. The `treasurer` and `controller` are two different addresses, and the `bank reference hash` is recorded.
   "Two different people approved, and the bank settled with its reference. The real dinars moved in the bank's own system."
4. **Summary:** 10 successful transactions, 1 rejected, 955,337 gas, confirmation median about 2 s.
   "These are 4 nodes on one machine, so there is no network latency between sites in these timings."

### Slide 17 · 3:30–3:50 · Explain what comes next

Switch to slide 17 for a few seconds.

**Say:** "Now the property that makes the ledger federated: it does not depend on any single member. QBFT needs 3 of the 4 validators. We will stop NGO B's node live."

Switch back to the terminal.

### 3:50–5:10 · Step 4: stop 1 of the 4 validators

```bash
docker stop amena-ngo-b
docker ps --filter name=amena- --format "table {{.Names}}\t{{.Status}}"
```

**Say:** "NGO B is down: only three containers are left. Three is still the quorum."

```bash
MODE=send N=3 TIMEOUT=30 npx hardhat run scripts/besu-probe.ts --network besu
```

**Say, while it runs (about 13 s):** "We send three new orders through NGO A's node."

When `3/3 transactions committed` appears, say: "All three committed, with one member offline."

If one transaction took about 5–6 s (5,552 ms in the rehearsal, 5,930 ms in the recorded test), say: "This one was slower because it was NGO B's turn to propose. Nobody did, so after a timeout QBFT changed round and the next validator proposed. Nothing is lost; it only waits for the next proposer."

### 5:10–5:45 · Step 5: restart the node

```bash
docker start amena-ngo-b
MODE=watch SECONDS=10 npx hardhat run scripts/besu-probe.ts --network besu
npx hardhat run scripts/besu-probe.ts --network besu
```

**Say:** "NGO B restarts with its data, catches up with the blocks it missed, and rejoins. You can see a new block every 2 seconds, and NGO A is back to 3 peers."

In the rehearsal, `peers: 3` appeared about 15 s after `docker start`. If it still shows 2, run the last command again.

### 5:45–6:00 · Wrap-up and handover

Switch back to the slides.

**Say:** "So the rule 'pay only after verified delivery' is enforced on a real federated network: transactions are final in about 2 seconds, and losing one member does not stop the ledger. With 2 of 4 down the network halts safely; we measured that too, and Ghayth will show it. Ghayth, over to you."

Do **not** stop a second node live. Recovery from 2 down took 67.7 s in our test (QBFT round-change timers), which is too long for the demo. Show [docs/results/besu-fault-tolerance.txt](../results/besu-fault-tolerance.txt) if asked.

---

## Backup plan

**Switching rule:** if a step fails and a second try does not fix it within 30 s, switch, and say so calmly: "Let me show the same thing on our test environment."

**Plan B: the same scenario on Hardhat.** No Docker needed; one command, about 3–4 s:

```bash
npx hardhat run scripts/demo.ts
```

It deploys on Hardhat's in-process network and runs the same 11 transactions, including the `OrderNotPayable` rejection (955,337 gas). **Say clearly:** "This is our test environment. It has no consensus, so there is no proposer, and the timings are not network performance."

Then use the time you saved to show the recorded fault-tolerance run (Plan C).

**Variant with a separate node** (two Git Bash windows):
```bash
npx hardhat node                                         # window 1, leave it open
npx hardhat run scripts/deploy.ts --network localhost    # window 2
npx hardhat run scripts/demo.ts   --network localhost
```

**Plan C: show the recorded Besu runs** (no command needed):
- [docs/results/demo-besu-output.txt](../results/demo-besu-output.txt): the scenario on Besu, with the rejected step [4], hashes, blocks and proposers.
- [docs/results/besu-fault-tolerance.txt](../results/besu-fault-tolerance.txt): 1 of 4 down (5/5 committed), 2 of 4 down (halted), restart and recovery.
- [docs/results/demo-rehearsal-besu.txt](../results/demo-rehearsal-besu.txt): this exact script, run on 6 Dec 2026.

## Quick fixes

| Problem | Fix |
|---|---|
| `ERROR: Docker is not running` | Start Docker Desktop. If there is no time, go to Plan B. |
| `start.sh` waits, then `RPC did not answer` | Run `docker logs amena-ngo-a`; otherwise go to Plan B. |
| `demo.ts` fails with an address or contract error | `deployments/besu.json` is stale: run `deploy.ts --network besu` again. |
| You need to run the demo again | Just run `demo.ts` again: it creates a new order (#2, #3, …) on the same deployment. |
| You are in PowerShell, not Git Bash | `$env:MODE="send"; $env:N="3"; npx hardhat run scripts/besu-probe.ts --network besu`. The `.sh` scripts still need Git Bash. |

After the pitch: `./besu/stop.sh` stops and removes the 4 containers.
