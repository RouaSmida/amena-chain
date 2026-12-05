# AMENA — *every dinar, traced*

AMENA is a **federated (consortium) blockchain** that traces charity donations in Tunisia, from the donor's payment to the goods delivered to beneficiaries. The project was called **"Transparent Charity Donations"** in Parts 1 and 2 of the course project.

> University blockchain project, December 2026. Team: Roua Smida, Koussay, Rooya Jelassi, Ghaith (see [TEAM.md](TEAM.md)).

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

## Design target vs prototype

| | **Target design** (proposed) | **Prototype** (built and tested here) |
|---|---|---|
| Network | **Hyperledger Besu**, permissioned consortium | Local **Hardhat** network |
| Consensus | **QBFT**, 4 validators (NGO A, NGO B, partner bank, regulator); tolerates 1 dishonest validator, immediate finality | Hardhat automine (1 transaction = 1 block, no consensus) |
| Contracts | Campaign, Donation, Procurement, Payment, Audit | `AmenaRoles`, `AmenaProcurement`, `AmenaPayments` (one scenario) |
| Identity | Each organization issues its users' identities; Besu node and account allowlists | Roles in `AmenaRoles`; Hardhat test accounts |
| Fees | none (`min-gas-price=0`) | gas used only as a cost metric |

The Solidity code is the same in both columns: it is compiled for EVM `paris`, so it can be deployed to Besu as is. **No Besu network was built in this submission**, so no Besu performance figures are reported. The reasons for a federated network, for Besu/QBFT rather than Fabric, Hedera or Ethereum, and for using Hardhat for the prototype are in [ARCHITECTURE.md §6](docs/ARCHITECTURE.md).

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
├── scripts/              deploy.ts, demo.ts, measure.ts
├── docs/
│   ├── ARCHITECTURE.md   reference design (participants, assets, contracts, diagrams, justifications)
│   ├── AUDIT.md          security audit of v1 and fixes in v2
│   ├── results/          raw outputs: tests v1/v2, security v1/v2, gas, coverage, demo, kpis.md
│   ├── Part1_*.pdf, Part2_*.pdf, assignment.txt, course/
├── hardhat.config.ts     Solidity version and gas reporter settings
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

## Key results

From [docs/results/kpis.md](docs/results/kpis.md). Every value comes from a command that was actually run; the raw output is in `docs/results/`.

| KPI | v1 (before audit) | v2 (after audit) |
|---|---|---|
| Test pass rate, same 76 tests | 71 / 76 (93.4 %) | 76 / 76 (100 %) |
| Full test suite | — | 127 / 127 (100 %) |
| Unauthorized operations rejected (33 cases) | 23 / 33 (69.7 %) | 33 / 33 (100 %) |
| Transactions per scenario (> 1,000 TND / ≤ 1,000 TND) | 10 / 9 | 10 / 9 |
| Gas, full 2,500 TND scenario | 929,391 | 955,337 (+2.79 %) |
| Coverage (v2) | — | 100 % statements, functions and lines; 97.5 % branches |
| Local confirmation time (**Hardhat automine, not consensus**) | — | median 13.7 ms through the local node, 1.1 ms in-process |

**Security audit** ([docs/AUDIT.md](docs/AUDIT.md)): 14 findings (2 High, 4 Medium, 3 Low, 5 Info).
- **Fixed in v2:** 7 findings. They include a suspended supplier still being payable, and roles that could be combined (the bank approving itself as supplier, a supplier confirming its own delivery).
- **Accepted and documented:** 2. One is the lack of per-NGO scoping; the other is guessable document hashes, handled off-chain with a salt.

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): reference design. Participants and roles, asset model, contract functions, events and access rules, state machines, interaction and sequence diagrams, design justifications, changes since Part 2.
- [docs/AUDIT.md](docs/AUDIT.md): security audit, fixes, and the prompt for the cross-check with ChatGPT, Gemini and Copilot.
- [docs/results/kpis.md](docs/results/kpis.md): Phase 3 evaluation.
- [TEAM.md](TEAM.md): team roles and Git workflow.

## Team

| Member | Role |
|---|---|
| **Roua Smida** | Project lead: architecture, smart contracts integration, report |
| **Koussay** | Smart contract review and testing |
| **Rooya Jelassi** | Slides and live demo |
| **Ghaith** | KPI evaluation and professor Q&A |
