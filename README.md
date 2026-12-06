# AMENA – Accountable Multi-party Endorsement Network for Aid

*Every dinar, traced.* The name also comes from the Tunisian word "amena" (trust, safekeeping).

AMENA is a **federated (consortium) blockchain** that traces charity donations in Tunisia, from the donor's payment to the goods delivered to beneficiaries. The project was called **"Transparent Charity Donations"** in Parts 1 and 2 of the course project.

> University blockchain project, December 2026. Team: Roua Smida, Ghayth Hajji, Koussay Ghanmi, Rooya Jelassi (see [TEAM.md](TEAM.md)).

## The problem

Donors rarely know whether their money reached the promised project. Charities also face fake invoices, collusion between NGO staff and suppliers, and diversion of funds, which hurts trust in the whole sector.

AMENA puts the steps of spending on a **shared ledger that no single organization controls**. Each step is signed by the person responsible, checked by a smart contract, and cannot be changed afterwards.

**What AMENA does and does not do:**
- **No cryptocurrency.** Real money (TND) moves through the partner bank. The blockchain records the steps and enforces the approval rules.
- **No personal data on-chain.** Participants are pseudonymous addresses. Documents (invoices, delivery receipts, bank statements) stay off-chain, and only their SHA-256 hash is recorded. The off-chain application should hash *document + random salt*, so that short documents cannot be guessed (see [AUDIT.md](docs/AUDIT.md), AUD-09).
- The blockchain proves **who confirmed what, and when**. It does not by itself prove that goods were delivered. That proof comes from **independent confirmations**: the supplier's receipt, the designated beneficiary representative's co-signature, the controller's decision on disputes, the bank's settlement, and the audit.

## The implemented scenario: "pay a supplier only after verified delivery"

1. The **NGO finance officer** issues a purchase order to a supplier approved by the bank, and names the **beneficiary representative** who must co-sign the delivery.
2. The **supplier** accepts the order, delivers, and submits the hash of the delivery receipt.
3. The **designated beneficiary representative** co-signs the receipt, or disputes it. In case of dispute, the **independent controller** decides.
4. The supplier submits the invoice. The **finance officer** verifies it, or rejects it with a reason.
5. The finance officer requests payment. The amount is taken from the order.
6. The **NGO treasurer** approves. **Strictly above 1,000 TND** the **independent controller** must also approve, and must be a different person from the treasurer. The requester can never approve.
7. The **partner bank** makes the real transfer, then settles the payment on-chain with the hash of its bank reference.

**Rules enforced on-chain:**
- no payment request before the delivery is co-signed and the invoice is verified;
- one payment per order;
- only the bank settles;
- a supplier suspended by the bank cannot be paid;
- suppliers, beneficiary representatives and auditors cannot hold any other role.

## The three smart contracts

| Contract | Role |
|---|---|
| [`AmenaRoles`](contracts/AmenaRoles.sol) | Role registry (OpenZeppelin AccessControl): NGO finance officer, treasurer, bank, controller, supplier, beneficiary representative, auditor, admin. The bank approves and suspends suppliers. Independent roles are exclusive, and the last admin cannot be removed. |
| [`AmenaProcurement`](contracts/AmenaProcurement.sol) | Purchase orders, delivery receipt, co-signature or dispute by the designated representative, dispute resolution by the controller, invoice verification or rejection. |
| [`AmenaPayments`](contracts/AmenaPayments.sol) | Payment requests for payable orders. Approvals (treasurer, plus the controller above 1,000 TND), rejection, and settlement by the bank. |

```mermaid
flowchart LR
    FO[NGO finance officer] -- createOrder / verifyInvoice / rejectInvoice --> P
    SU[Supplier] -- acceptOrder / submitDeliveryReceipt / submitInvoice --> P
    BR[Beneficiary rep] -- confirmDelivery / disputeDelivery --> P
    CT[Independent controller] -- resolveDispute --> P
    FO -- requestPayment --> PAY
    TR[NGO treasurer] -- approveAsTreasurer / reject --> PAY
    CT -- approveAsController / reject --> PAY
    BK[Partner bank] -- settlePayment / reject --> PAY
    BK -- approve / suspend supplier --> R
    AD[Admin / governance] -- grant / revoke roles --> R

    P[AmenaProcurement] -. hasRole .-> R[AmenaRoles]
    PAY[AmenaPayments] -. hasRole .-> R
    PAY -. isPayable / getOrder .-> P
```

Dependencies go one way only: `AmenaPayments → AmenaProcurement → AmenaRoles`. All cross-contract calls are `view` calls. Functions, events, state machines and the sequence diagram are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Architecture: target design and two working environments

| | **Target design** (proposed) | **Hardhat** (tests and audit) | **Besu QBFT** (federated deployment) |
|---|---|---|---|
| Purpose | production consortium | unit, scenario and security tests, coverage, gas, audit v1 → v2 | run the same contracts on a real 4-validator network; consensus and fault-tolerance KPIs |
| Network | **Hyperledger Besu**, one node per organisation on its own servers | local **Hardhat** network | **4 Besu 26.11.3 nodes in Docker on one laptop** ([`besu/`](besu/)) |
| Consensus | **QBFT**, 4 validators (NGO A, NGO B, partner bank, regulator); tolerates 1 faulty validator, immediate finality | automine: 1 transaction = 1 block, no consensus | **real QBFT**, the same 4 validators, 2 s blocks, quorum 3 of 4 |
| Contracts | Campaign, Donation, Procurement, Payment, Audit | `AmenaRoles`, `AmenaProcurement`, `AmenaPayments` (one scenario) | the same 3 contracts, **same bytecode** |
| Identity | each organisation issues its users' identities; node and account allowlists | roles in `AmenaRoles`; Hardhat test accounts | roles in `AmenaRoles` + node allowlist of the 4 validators |
| Fees | none (`min-gas-price=0`) | gas used only as a cost metric | gas price 0, base fee 0 |

The Solidity code is the same everywhere. It is compiled for EVM `paris` and was deployed to Besu **without changes**. Hardhat figures and Besu figures are always reported separately. The reasons for a federated network, for Besu/QBFT rather than Fabric, Hedera or Ethereum, and for the two environments are in [ARCHITECTURE.md §6](docs/ARCHITECTURE.md).

## Tech stack

- Solidity **0.8.28** (optimizer 200 runs, EVM `paris`), OpenZeppelin Contracts **5.6.1**
- Hardhat **2.30.0** with `@nomicfoundation/hardhat-toolbox` 6.1.2: ethers v6, Mocha/Chai, TypeChain, hardhat-gas-reporter 2.3.0, solidity-coverage 0.8.17
- TypeScript 5.9.3; tested with **Node.js v26.14.0** on Windows 11

All versions are pinned in [package.json](package.json).

## Repository structure

```
amena-chain/
├── contracts/            AmenaRoleIds.sol, AmenaRoles.sol, AmenaProcurement.sol, AmenaPayments.sol
├── test/                 fixtures.ts + unit, scenario, security (33 attacks) and hardening tests
├── scripts/              deploy.ts, demo.ts, measure.ts (Hardhat + Besu), besu-measure.ts, besu-probe.ts, check-aud13.ts, lib/
├── besu/                 4-validator QBFT network: genesis config, docker-compose, start/stop/fault-test scripts
├── docs/
│   ├── ARCHITECTURE.md   reference design (participants, assets, contracts, diagrams, justifications)
│   ├── BESU.md           how to run the federated Besu network, troubleshooting
│   ├── AUDIT.md          security audit of v1 and fixes in v2
│   ├── LLMs_audit/       AI cross-check: ChatGPT, Gemini, Copilot answers, scores CSV, conclusion
│   ├── report/           final report (Word + PDF) and its source and build script
│   ├── presentation/     pitch slides (PowerPoint + PDF), speakers, demo script, Q&A
│   ├── results/          raw outputs: tests, security, gas, coverage, demo (Hardhat + Besu), kpis.md, besu-kpis.md
│   ├── Part1_*.pdf, Part2_*.pdf, assignment.txt
├── hardhat.config.ts     Solidity version, gas reporter, "besu" network
├── CLAUDE.md, TEAM.md, README.md
```

Git tags: **`v1-before-audit`** (first version of the contracts) and **`v2-after-audit`** (after the security fixes).

## How to run it

You need Node.js (tested with v26.14.0) and Git.

```bash
git clone https://github.com/RouaSmida/amena-chain.git
cd amena-chain
npm install
```

**Compile and test**

```bash
npx hardhat compile
npx hardhat test                      # 127 tests
npm run gas                           # tests + gas report (REPORT_GAS=true)
npx hardhat coverage                  # line/branch coverage
```

**Local node, deploy and demo.** Use two terminals:

```bash
# terminal 1 - local blockchain (keep it open)
npx hardhat node

# terminal 2
npx hardhat run scripts/deploy.ts --network localhost   # deploys the 3 contracts, sets up roles
npx hardhat run scripts/demo.ts   --network localhost   # runs the 2,500 TND scenario step by step
```

For each step, the demo prints who acts, what happens, the transaction hash, the gas used and the result. This includes the **rejected payment request before the beneficiary representative co-signs** (`OrderNotPayable`). A reference run is in [docs/results/demo-output.txt](docs/results/demo-output.txt). To run the demo again from a clean state, restart `npx hardhat node`, then deploy again.

**KPI measurement** (gas per step, transactions per scenario, local timing):

```bash
npx hardhat run scripts/measure.ts                      # in-process network
npx hardhat run scripts/measure.ts --network localhost  # through the local node
```

## Federated deployment (Besu QBFT)

The same contracts also run on a **real 4-validator Hyperledger Besu network with QBFT consensus**. Each node stands for one consortium member: NGO A, NGO B, partner bank and regulator. All 4 nodes run in Docker on one machine. You need Docker Desktop and Git Bash; the full guide and troubleshooting are in [docs/BESU.md](docs/BESU.md).

```bash
./besu/start.sh                                          # generate keys + QBFT genesis, start 4 validators
npx hardhat run scripts/deploy.ts       --network besu   # same deploy script, same contracts
npx hardhat run scripts/demo.ts         --network besu   # scenario: block + proposing validator per tx
npx hardhat run scripts/besu-measure.ts --network besu   # validators, block period, confirmation time
./besu/fault-test.sh                                     # stop 1, then 2 validators, restart
./besu/stop.sh                                           # stop (--reset also deletes the generated keys)
```

**Measured on 5 Dec 2026** ([docs/results/besu-kpis.md](docs/results/besu-kpis.md)):
- **Validators and rotation:** 4 validators, confirmed by `qbft_getValidatorsByBlockNumber`. Blocks are proposed in turn by all four.
- **Block period:** 2.00 s.
- **Confirmation time:** median **1,981 ms** (20 sequential transactions) and 1,974 ms (demo).
- **Gas:** the full scenario uses 955,337 gas, identical to Hardhat.
- **Fault tolerance:**
  - **1 of 4 validators stopped:** blocks and transactions continue;
  - **2 of 4 stopped:** no new blocks (quorum lost);
  - **both restarted:** blocks resume after 67.7 s, and the pending transaction commits.

Limits: the 4 nodes share one laptop (no inter-site latency), only crash faults were tested, and the samples are small.

## Key results

From [docs/results/kpis.md](docs/results/kpis.md) and [docs/results/besu-kpis.md](docs/results/besu-kpis.md). Every value comes from a command that was actually run; the raw output is in `docs/results/`.

**Hardhat (tests and audit)**

| KPI | v1 (before audit) | v2 (after audit) |
|---|---|---|
| Test pass rate, same 76 tests | 71 / 76 (93.4 %) | 76 / 76 (100 %) |
| Full test suite | — | 127 / 127 (100 %) |
| Unauthorized operations rejected (33 cases) | 23 / 33 (69.7 %) | 33 / 33 (100 %) |
| Transactions per scenario (> 1,000 TND / ≤ 1,000 TND) | 10 / 9 | 10 / 9 |
| Gas, full 2,500 TND scenario | 929,391 | 955,337 (+2.79 %) |
| Coverage (v2) | — | 100 % statements, functions and lines; 97.5 % branches |
| Local confirmation time (**Hardhat automine, not consensus**) | — | median 13.7 ms through the local node, 1.1 ms in-process |

**Besu QBFT (federated deployment, v2 contracts, 4 validators on one laptop)**

| KPI | Value |
|---|---|
| Validators / block period | 4 (NGO A, NGO B, partner bank, regulator) / 2.00 s |
| Confirmation time, 20 sequential tx | median 1,981 ms, mean 1,970 ms, p95 2,069 ms |
| Confirmation time, demo (10 tx) | median 1,974 ms, mean 1,861 ms |
| Burst of 20 tx | all in one block, all confirmed in 2,153 ms |
| 1 of 4 validators stopped | still commits (5/5 tx) |
| 2 of 4 validators stopped | halts (0 blocks, tx pending) |
| Recovery after restart | 67.7 s to the next block (QBFT round-change backoff); pending tx committed |

**Security audit** ([docs/AUDIT.md](docs/AUDIT.md)): 14 findings (2 High, 4 Medium, 4 Low, 4 Info): 7 fixed in v2, 3 accepted (AUD-08, AUD-09, and AUD-13, an order that stays blocked if the representative never acts), 4 with no issue. Cross-checked with ChatGPT, Gemini and Copilot by Ghayth Hajji ([docs/LLMs_audit/](docs/LLMs_audit/)): together they found 7 of the 10 real issues, our audit 9 of 10.
- **Fixed in v2:** 7 findings. They include a suspended supplier still being payable, and roles that could be combined (the bank approving itself as supplier, a supplier confirming its own delivery).
- **Accepted and documented:** 2. One is the lack of per-NGO scoping; the other is guessable document hashes, handled off-chain with a salt.

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): reference design. Participants and roles, asset model, contract functions, events and access rules, state machines, interaction and sequence diagrams, design justifications, changes since Part 2.
- [docs/AUDIT.md](docs/AUDIT.md): security audit, fixes, the AI cross-check results, and its prompt.
- [docs/LLMs_audit/](docs/LLMs_audit/): raw ChatGPT, Gemini and Copilot answers, comparison CSV with scores, and conclusion (Ghayth Hajji).
- [docs/BESU.md](docs/BESU.md): the federated Besu QBFT network: what, why, how to run, troubleshooting.
- [docs/results/kpis.md](docs/results/kpis.md) and [docs/results/besu-kpis.md](docs/results/besu-kpis.md): Phase 3 evaluation (Hardhat and Besu).
- [docs/report/](docs/report/): final report (`AMENA_Report.docx`, `AMENA_Report.pdf`), built from `report.md` with `cd docs/report && npm install && npm run build`.
- [docs/presentation/](docs/presentation/): Monday pitch. Slides (`AMENA_Presentation.pptx`, `.pdf`; 24 slides in a LaTeX Beamer style with speaker notes, for a 25-minute talk, built with `cd docs/presentation && npm install && npm run build`), [SPEAKERS.md](docs/presentation/SPEAKERS.md) (who presents what), [DEMO_SCRIPT.md](docs/presentation/DEMO_SCRIPT.md) (6-minute live demo on Besu, with backup plan) and [QA.md](docs/presentation/QA.md) (25 likely questions).
- [TEAM.md](TEAM.md): team roles and Git workflow.

## Team

| Member | Role |
|---|---|
| **Roua Smida** | Project lead: architecture, smart contracts integration, report |
| **Ghayth Hajji** | KPI evaluation and professor Q&A |
| **Koussay Ghanmi** | Smart contract review and testing |
| **Rooya Jelassi** | Slides and live demo |
