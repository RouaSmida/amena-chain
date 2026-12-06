---
title: AMENA – Accountable Multi-party Endorsement Network for Aid
tagline: Every dinar, traced.
subtitle: Federated blockchain for traceable charity donations
team: Roua Smida, Ghayth Hajji, Koussay Ghanmi, Rooya Jelassi
course: Blockchain, Tunis Business School
date: 6 December 2026
github: https://github.com/RouaSmida/amena-chain
---

[[TOC]]

<!-- pagebreak -->

# 1. Introduction

## 1.1 Problem

Donors to Tunisian charities rarely know whether their money reached the organisation they chose, whether it was spent on the promised project, and whether the goods were actually delivered. In our Part 1 analysis we listed the main problems of the sector: fake campaigns, diversion of funds, inflated or fictitious invoices, collusion between NGO staff and suppliers, and weak, non-standard reporting. Each of these problems reduces donor trust.

The legal context limits what a technical solution may do. Associations are governed by Decree-Law no. 2011-88. Personal data is protected by Organic Law no. 2004-63. Anti-money-laundering obligations fall on banks. The use of crypto-assets for payments is unclear in Tunisian law (Part 1, §8). A solution must therefore keep real money inside the banking system and keep personal data off any shared ledger.

## 1.2 AMENA

AMENA (*Accountable Multi-party Endorsement Network for Aid*; tagline "Every dinar, traced."; called *Transparent Charity Donations* in Parts 1 and 2) is a **federated, permissioned blockchain** shared by the organisations that handle donated money: NGOs, a partner bank and the regulator. The name also comes from the Tunisian word "amena" (trust, safekeeping).

- **The bank moves the money.** Real money (TND) moves through the partner bank. The ledger records each step of spending and enforces the approval rules in smart contracts.
- **No personal data on-chain.** Participants are pseudonymous addresses. Invoices, delivery receipts and bank statements stay off-chain, and only their SHA-256 hash is recorded.
- **No cryptocurrency or token.** Gas is free (gas price 0).
- **The ledger proves who confirmed what, and when.** It does not by itself prove that goods were delivered (the "oracle problem"). AMENA reduces this risk by requiring independent confirmations: the supplier's receipt, a co-signature by a beneficiary representative not appointed by the NGO, a controller's decision on disputes, and the bank's settlement.

## 1.3 Objectives and scope

| Objective | How AMENA addresses it | Status in this project |
|---|---|---|
| Controlled spending | A supplier can be paid only after delivery is co-signed and the invoice verified; approvals depend on the amount | **Implemented** (3 contracts) |
| Segregation of duties | The requester cannot approve; the controller must differ from the treasurer; independent roles cannot be combined | **Implemented and tested** |
| Shared control of the ledger | 4 organisations run the validators; no single member produces blocks alone | **Deployed** on a local 4-validator Besu QBFT network |
| Donation traceability, budget allocation, audit attestation | Campaign, Donation and Audit contracts | Design only |

Table: Objectives of AMENA and what this submission implements

The assignment requires one smart contract scenario. We implemented **"pay a supplier only after verified delivery"**, because this is where most of the fraud listed in Part 1 happens (fake invoices, supplier collusion).

The report follows the three phases of the assignment:
- **Phase 1 (Design):** participants, network type, assets, smart contracts and consensus.
- **Phase 2 (Development):** framework study, prototype, scenario and security audit.
- **Phase 3 (Evaluation):** KPIs and their interpretation.

All code, tests and raw measurement outputs are in the GitHub repository; every number in this report comes from a file in `docs/results/`.

# 2. Phase 1 – Design

## 2.1 Participants of the business network

Part 1 separated two notions: the **business network** (the organisations that run nodes and govern the ledger) and the **participants** (people and organisations that use the network through applications, without running nodes). Part 2 added a third group, **independent control functions**. Figure 1 shows the three groups.

![The AMENA business network: members, control functions and application users](diagrams/01-network.png)

| Group | Participant | Role | On-chain role in the prototype |
|---|---|---|---|
| Network members | **NGO A, NGO B** (registered associations) | Run campaigns, issue purchase orders, request and approve payments. Each runs one validator. | `NGO_FINANCE_ROLE` (finance officer) and `TREASURER_ROLE` (treasurer), held by different staff |
| | **Partner bank** | Records donations and settlements; checks suppliers (identity, sanctions) and approves or suspends them; executes the real transfer and settles on-chain. Runs one validator. | `BANK_ROLE`; admin of `SUPPLIER_ROLE` |
| | **Regulator** | Admits, suspends or removes members; issues identities to the controller, auditor and beneficiary representatives. Cannot create payments. Runs one validator. | Part of governance (`ADMIN_ROLE`) |
| Control functions | **Independent controller** (accounting firm chosen by the consortium) | Checks *before* money moves: co-signs payments strictly above 1,000 TND (must be a different person from the treasurer); resolves disputed delivery evidence | `CONTROLLER_ROLE` |
| | **Auditor** (appointed by the regulator, rotated every 2 years) | Checks *after*: read access, and one write right, publishing an audit attestation | `AUDITOR_ROLE` (no write function implemented) |
| Application users | **Donors** | Donate, follow their donation, request a refund of the unallocated part | none (Donation contract is design only) |
| | **Suppliers** | Accept orders, submit delivery receipts and invoices | `SUPPLIER_ROLE` (= approved by the bank) |
| | **Beneficiary representatives** (appointed by the municipality, identity issued by the regulator) | Co-sign or dispute a delivery | `BENEFICIARY_REP_ROLE` |
| | **General public** | Reads published spending reports | none |

Table: Participants, their roles and the matching on-chain roles

The key design principle is **independence of the confirming parties**. The supplier is approved by the bank, not by the NGO. The beneficiary representative is appointed outside the NGO. The controller is chosen by the consortium. As a result, a dishonest NGO officer cannot pay a fake supplier unless several independent parties collude.

## 2.2 Type of blockchain: federated rather than public or private

We compared the three types of blockchain from Chapter 2 against the needs of the charity sector.

| Requirement | Public (e.g. Ethereum) | Private (one operator) | **Federated / consortium** |
|---|---|---|---|
| Participants identified and legally accountable | No: anyone can join anonymously | Yes | **Yes**: members admitted by governance |
| No personal data exposed | Every node and observer sees all data | Operator sees all | Data shared only among members; only hashes and pseudonyms on-chain |
| No cryptocurrency | Fees paid in a native token | Possible | **Possible**: gas price 0 |
| No single party can rewrite or hide records | Yes | **No**: the operator controls the ledger, so the original trust problem remains | **Yes**: a block needs 3 of 4 validators |
| Finality and cost | Probabilistic or delayed finality; variable fees | Fast | Immediate finality (BFT), predictable cost |

Table: Choice of the blockchain type

- **Public:** a public chain fails on accountability, privacy and the "no cryptocurrency" constraint.
- **Private:** a private chain run by the bank or by one NGO would bring back exactly the problem AMENA is meant to solve: that party could alter its own records.
- **Federated:** a consortium of independent organisations that **check each other** gives shared control, known identities, immediate finality and zero fees. This is the "shared, replicated, permissioned ledger" of Chapter 1.

## 2.3 Assets and their attributes

Part 2 defined seven assets. AMENA groups them into five design contracts. Only fields needed to enforce rules are stored on-chain; descriptive data (item lists, names, documents) stays off-chain behind a hash. Amounts are integers in **millimes** (1 TND = 1,000 millimes), so no decimals are needed.

| Asset | Main on-chain attributes | States | Implemented? |
|---|---|---|---|
| **Purchase order** (+ evidence) | orderId, campaignId, allocationId, issuedBy, supplier, beneficiaryRep, totalAmount, itemsHash, receiptHash + receiptStatus, invoiceHash + invoiceStatus, issuedAt | Issued, Accepted, Delivered, Cancelled; evidence: None, Submitted, Verified, Disputed, Rejected | **Yes** (`AmenaProcurement`) |
| **Payment** | paymentId, orderId, supplier, amount (copied from the order), requestedBy, treasurerApproval, controllerApproval, needsController, bankReferenceHash, rejectionReasonHash | Requested, Approved, Settled, Rejected | **Yes** (`AmenaPayments`) |
| **Supplier** | approval by the bank = holding `SUPPLIER_ROLE`; suspension = revocation | Approved, Suspended | **Yes**, as a role (`AmenaRoles`) |
| Campaign | campaignId, titleHash, purposeHash, ngoId, targetAmount, dates, totalDonated | Draft, Active, Suspended, Closed | Design |
| Donation | donationId, campaignId, donorPseudonym, amount, allocatedAmount, bankReferenceHash | Confirmed, Refunded | Design |
| Budget allocation | allocationId, campaignId, ceilingAmount, spentAmount, approvals | Proposed, Authorized, Exhausted, Cancelled | Design |
| Milestone, Audit attestation | descriptionHash, confirmedBy; auditorId, period, opinion, reportHash | Pending/Confirmed/Rejected; Published | Design |

Table: Assets, attributes and states (from Part 2)

One simplification was made in the prototype: Part 2's separate Evidence asset is stored as one receipt and one invoice field per order. Who submitted and who co-signed each document is recorded in events.

## 2.4 Smart contracts: the design and the implemented subset

The target design has five business contracts plus a shared role registry (Figure 2): **Campaign** (campaigns, budget allocations, milestones), **Donation** (donations, refunds), **Procurement** (suppliers, purchase orders, evidence), **Payment** (request, approvals, settlement) and **Audit** (access log, attestations). The flow of money is: Donation credits a Campaign; Procurement orders stay within an authorised allocation; Payment pays a delivered order and spends the allocation; Audit reads everything.

![Target design: five business contracts and the role registry (implemented contracts highlighted)](diagrams/02-design-contracts.png)

For the required scenario we implemented three contracts (Solidity 0.8.28, OpenZeppelin 5.6.1):

| Contract | Responsibility | Main functions |
|---|---|---|
| `AmenaRoles` | Role registry (OpenZeppelin `AccessControl`). The bank administers `SUPPLIER_ROLE`. v2: independent roles are exclusive, and the last admin cannot be removed. | `grantRole`, `revokeRole`, `renounceRole`, `hasRole` |
| `AmenaProcurement` | Purchase orders, delivery receipt, co-signature or dispute by the designated representative, dispute resolution by the controller, invoice verification or rejection | `createOrder`, `acceptOrder`, `cancelOrder`, `submitDeliveryReceipt`, `confirmDelivery`, `disputeDelivery`, `resolveDispute`, `submitInvoice`, `verifyInvoice`, `rejectInvoice`, `isPayable` |
| `AmenaPayments` | Payment requests for payable orders; treasurer and controller approvals; rejection; settlement by the bank | `requestPayment`, `approveAsTreasurer`, `approveAsController`, `rejectPayment`, `settlePayment` |

Table: The three implemented contracts

Figure 3 shows how accounts and contracts interact. Dependencies go one way only: `AmenaPayments → AmenaProcurement → AmenaRoles`, and `AmenaPayments → AmenaRoles`. All calls between contracts are read-only (`view`), so no contract can call back into another during a state change; this removes the reentrancy risk by construction. The contracts use custom errors, and every state change emits an event; these events form the audit trail.

![Interaction between accounts, the three implemented contracts and off-chain storage](diagrams/03-implemented-contracts.png)

The life cycles of the two implemented assets are shown in Figure 4 and Figure 5.

![State machine of a purchase order](diagrams/04a-order-states.png)

![State machine of a payment](diagrams/04b-payment-states.png)

## 2.5 Consensus protocol: QBFT

AMENA uses **QBFT** (a Byzantine fault tolerant protocol of the PBFT/Istanbul family, implemented in Hyperledger Besu). Each of the 4 member organisations runs one validator.

- **Proposing and voting:** for every block, one validator proposes it (the proposer rotates round-robin). The others validate it, then exchange *prepare* and *commit* messages.
- **Finality:** a block is final once a quorum of 3 of the 4 validators has committed it. There are no forks, so there is no need to wait for confirmations.
- **Failures:** with n = 3f + 1 = 4 validators, the network tolerates **f = 1** faulty validator, whether it has crashed or is dishonest. If the proposer does not respond, a *round change* elects the next proposer.

| Protocol | Fault model | Finality | Fit for AMENA |
|---|---|---|---|
| Proof of Work | Honest majority of computing power | Probabilistic (blocks can be reorganised) | No: energy cost, anonymous miners, needs a reward token; no reason for mining among 4 known organisations |
| Proof of Stake | Honest majority of stake | Economic finality after several epochs | No: requires a staked cryptocurrency, which AMENA excludes; voting power would follow money, not membership |
| Raft (crash fault tolerant) | Tolerates f crashed nodes out of 2f + 1, **but no dishonest node** | Immediate | Insufficient: our threat model (Part 1 §7.2) includes a **dishonest member**, e.g. an NGO colluding with a supplier; a malicious Raft leader can reorder or censor transactions |
| **QBFT (BFT)** | Tolerates f faulty or **dishonest** validators out of 3f + 1 | **Immediate** | **Chosen**: known validators, no token, deterministic finality, tolerates one dishonest member out of four |

Table: Comparison of consensus protocols

Part 2 had already moved the design from Raft to BFT ordering for this reason. The choice was later checked in practice on a real 4-validator QBFT network (Section 4.6).

## 2.6 Changes since Part 2

Part 2 chose Hyperledger Fabric. After the Phase 2 framework study (Section 3.1) we target **Hyperledger Besu with QBFT**. The business design is unchanged: participants, roles, identity issuers, assets, states and the 1,000 TND rule all follow Part 2.

| Part 2 (Fabric) | Now (Besu) | Reason |
|---|---|---|
| One channel, one orderer per organisation, BFT ordering | One QBFT validator per organisation | Keeps Part 2's requirement of tolerating a dishonest member. Besu's QBFT is a mature BFT protocol, and the contracts can be written and tested in Solidity with Hardhat. |
| Technical endorsement by NGO and bank peers (endorsement policy) | Every validator executes every transaction; a block is final when 3 of 4 validators sign it | Besu has no endorsement step. The *business* approval rules (who must sign) are enforced inside the contracts instead. |
| Private data collections for payment details | No confidential data on-chain; only amounts, statuses, pseudonymous addresses and hashes | We do not rely on private transactions. Amounts are not personal data; details stay off-chain. |
| Chaincode (Go/Java/JS) | Solidity contracts | Same rules, different language |

Table: Changes since Part 2 and their reasons

# 3. Phase 2 – Development

## 3.1 Framework study

We compared four candidate platforms against criteria derived from the design: a permissioned consortium run by the members themselves, tolerance of a dishonest member, immediate finality, no cryptocurrency fees, and the contract language and test tooling available to our team.

| Criterion | **Hyperledger Besu + QBFT** | Hyperledger Fabric | Hedera | Ethereum mainnet |
|---|---|---|---|---|
| Consortium run by its members | Yes: node and account allowlists | Yes: MSPs, channels | No: public network governed by the Hedera council; we would not run the consensus nodes | No: public |
| Tolerates a dishonest member | **Yes**: BFT, n = 3f + 1 | The orderers covered in Chapter 5 (Solo, Kafka, Raft) tolerate crashes only; BFT ordering exists only in recent releases | aBFT, but run by third parties | PoS, public validators |
| Finality | Immediate | Immediate | Immediate | Probabilistic, then economic finality after about 13 minutes |
| Fees | None (`min-gas-price = 0`) | None | Paid in HBAR per transaction | Paid in ETH (gas) |
| Smart-contract language | Solidity (EVM) | Go / Java / JavaScript chaincode | Solidity (EVM) | Solidity |
| Local test tooling | Hardhat; the same bytecode runs on Besu | Fabric test network (Docker, heavier) | Local node or testnet | Hardhat |
| Team skills | Solidity known | New stack | Medium | Solidity known |

Table: Framework study

**Decision: Hyperledger Besu with QBFT.**
- It is the only candidate that meets every hard constraint at once: a consortium run by the members, BFT, no fees and immediate finality.
- It lets us develop in Solidity with mature tools (Hardhat, OpenZeppelin, coverage and gas reporting).
- Fabric remains a valid alternative, but it would have meant a new language and a heavier test setup for a four-person team.
- Hedera and Ethereum mainnet were rejected because the consortium would not control the consensus nodes, and because both require a cryptocurrency for fees.

## 3.2 Architecture of the prototype

The same Solidity code runs in two environments (Figure 6):

- **Environment A: Hardhat 2.30** (in-process EVM, automine) is used for unit, scenario and security tests, coverage, gas measurement and the before/after audit comparison. It mines each transaction instantly and **has no consensus**, so its timings are never used as performance figures.
- **Environment B: a federated Hyperledger Besu network.** It has **4 validators** (Besu 26.11.3, image `hyperledger/besu:26.11.3`), one per member: NGO A, NGO B, the partner bank and the regulator. Each runs in its own Docker container, all on one laptop. Its settings are:
  - **Keys and genesis:** QBFT genesis and node keys generated with `besu operator generate-blockchain-config`;
  - **Block period:** 2 seconds;
  - **Fees:** gas price and base fee 0;
  - **Permissioning:** peer discovery disabled, and a node allowlist containing only the 4 validators;
  - **Access:** JSON-RPC exposed only by NGO A, on `127.0.0.1:8545`.

  The contracts were deployed there **unchanged**, by the same `deploy.ts` and `demo.ts` scripts (`--network besu`).

![Prototype architecture: one code base, two environments](diagrams/06-prototype.png)

The contracts are compiled for the EVM version `paris`, which Besu supports, so the bytecode tested on Hardhat is the bytecode deployed on Besu. This was confirmed by measurement: the full scenario uses exactly **955,337 gas** on both networks.

| Item | Version / setting |
|---|---|
| Solidity compiler | 0.8.28, optimizer 200 runs, EVM `paris` |
| Libraries | OpenZeppelin Contracts 5.6.1 |
| Test stack | Hardhat 2.30.0, hardhat-toolbox 6.1.2 (ethers v6, Mocha/Chai, TypeChain), hardhat-gas-reporter 2.3.0, solidity-coverage 0.8.17 |
| Runtime | Node.js 26.14.0, TypeScript 5.9.3, Windows 11, Docker Desktop |
| Besu network | 4 validators, QBFT, chain id 2026, block period 2 s, gas price 0 |

Table: Software versions used

## 3.3 The developed scenario: "pay a supplier only after verified delivery"

The demo uses a food-parcel order of **2,500 TND** (2,500,000 millimes). This is strictly above 1,000 TND, so the independent controller must co-sign. Figure 7 shows the sequence, including one deliberately rejected attempt.

![Sequence of the scenario, including the rejected early payment request](diagrams/05-sequence.png)

1. **Order.** The NGO finance officer calls `createOrder` with the campaign and allocation references, the supplier, the designated beneficiary representative, the amount and the hash of the items list. The contract checks that the supplier holds `SUPPLIER_ROLE` (approved by the bank) and that the representative holds `BENEFICIARY_REP_ROLE`.
2. **Acceptance and delivery.** The supplier calls `acceptOrder`, delivers the goods, and records the hash of the delivery receipt (`submitDeliveryReceipt`).
3. **Rejected attempt.** The finance officer calls `requestPayment` before the representative has co-signed. `isPayable` returns false, and the call reverts with `OrderNotPayable(1)`; no state changes.
4. **Co-signature.** Only the representative named in the order can confirm. The order becomes `Delivered` automatically. If the representative disputes instead, only the controller can accept or reject the receipt.

```solidity
function confirmDelivery(uint256 orderId) external {
    PurchaseOrder storage o = _order(orderId);
    if (msg.sender != o.beneficiaryRep) revert NotOrderBeneficiaryRep();
    _requireRole(AmenaRoleIds.BENEFICIARY_REP_ROLE, msg.sender); // AUD-03
    if (o.receiptStatus != EvidenceStatus.Submitted) revert InvalidEvidenceStatus(o.receiptStatus);
    o.receiptStatus = EvidenceStatus.Verified;
    o.status = OrderStatus.Delivered;
    emit DeliveryConfirmed(orderId, msg.sender);
}
```

5. **Invoice.** The supplier submits the invoice hash; the finance officer verifies it (or rejects it with a reason hash, after which the supplier may resubmit).
6. **Payment request.** The amount and supplier are **read from the order**, never typed by the user. There is one active payment per order, and the controller requirement is fixed at request time.

```solidity
function requestPayment(uint256 orderId) external onlyRole(AmenaRoleIds.NGO_FINANCE_ROLE)
    returns (uint256 paymentId) {
    if (!procurement.isPayable(orderId)) revert OrderNotPayable(orderId);
    uint256 existing = activePaymentOf[orderId];
    if (existing != 0) revert PaymentAlreadyExists(orderId, existing);
    AmenaProcurement.PurchaseOrder memory o = procurement.getOrder(orderId);
    _requireSupplierActive(o.supplier); // AUD-01
    paymentId = ++paymentCount;
    Payment storage p = _payments[paymentId];
    p.paymentId = paymentId;  p.orderId = orderId;  p.supplier = o.supplier;
    p.amount = o.totalAmount;  p.requestedBy = msg.sender;
    p.needsController = o.totalAmount > CONTROLLER_THRESHOLD; // strictly above 1,000 TND
    p.status = PaymentStatus.Requested;
    activePaymentOf[orderId] = paymentId;
    emit PaymentRequested(paymentId, orderId, o.supplier, o.totalAmount, msg.sender);
}
```

7. **Approvals.** The treasurer approves. Because 2,500 TND exceeds the threshold, the payment stays `Requested` until the controller also approves. The requester can never approve, and the controller must be a different account from the treasurer.

```solidity
function approveAsController(uint256 paymentId) external onlyRole(AmenaRoleIds.CONTROLLER_ROLE) {
    Payment storage p = _payment(paymentId);
    if (p.status != PaymentStatus.Requested) revert InvalidPaymentStatus(p.status);
    if (!p.needsController) revert ControllerNotRequired();
    if (msg.sender == p.requestedBy) revert RequesterCannotApprove();
    if (p.controllerApproval != address(0)) revert AlreadyApproved();
    if (msg.sender == p.treasurerApproval) revert ControllerMustDifferFromTreasurer();
    p.controllerApproval = msg.sender;
    emit PaymentApproved(paymentId, msg.sender, AmenaRoleIds.CONTROLLER_ROLE);
    _tryFinalApproval(paymentId, p); // Approved once treasurer (+ controller if needed) signed
}
```

8. **Settlement.** The bank makes the real transfer in its own system, then calls `settlePayment` with the hash of its bank reference. Only `BANK_ROLE` can settle, and v2 re-checks that the supplier has not been suspended in the meantime.

On the Besu network, the demo ran this scenario in blocks 71 to 81. The four validators proposed in turn (regulator, NGO A, NGO B, bank, …). The rejected attempt appears as a transaction mined with status 0:

```text
[ 4] NGO A finance officer (0x3C44Cd…)
     action : requestPayment(#1)  <-- BEFORE the representative co-signed
     tx     : 0x44c251ff2b2256161992e3a6d9bdfaa17caf24fc6b6e0421607fcc24e85145a4  (block 74)
     block  : proposed by validator Partner bank (0xe573c800…)
     gas    : 32667   confirmation: 2026.6 ms (Besu QBFT)
     result : REJECTED by the contract - revert OrderNotPayable(1); status 0 (no state change)
```

Every business rule of Part 2 is mapped to a check in the code. Each rule has at least one negative test: a test that tries to break the rule and expects the transaction to revert.

| Business rule | Enforcement |
|---|---|
| Only bank-approved suppliers receive orders | `createOrder` checks `SUPPLIER_ROLE`; only `BANK_ROLE` can grant it |
| Delivery co-signed by the designated representative | `confirmDelivery` / `disputeDelivery`: `msg.sender == order.beneficiaryRep` |
| Disputes decided by the independent controller | `resolveDispute`: `CONTROLLER_ROLE` only |
| Pay only after co-signed delivery and verified invoice | `requestPayment` → `procurement.isPayable` |
| The requester cannot approve | `approveAs*`, `rejectPayment`: `msg.sender != requestedBy` |
| Strictly above 1,000 TND the controller must also approve, and differ from the treasurer | `needsController`; cross-check of the two approver addresses |
| One payment per order; amount cannot be changed | `activePaymentOf[orderId]`; amount copied from `totalAmount` |
| Only the bank settles, with a bank reference | `settlePayment`: `BANK_ROLE` and `bankReferenceHash ≠ 0` |
| A suspended supplier is not paid (v2) | `requestPayment` and `settlePayment` re-check `SUPPLIER_ROLE` |
| Suppliers, representatives and auditors are independent (v2) | `AmenaRoles`: these roles cannot be combined with any other |

Table: Business rules and where they are enforced

## 3.4 Security audit

**Method.** We followed an audit-then-fix process with two frozen versions:
1. **Freeze v1.** The first complete version of the contracts was tagged `v1-before-audit`.
2. **Manual review.** Every function was reviewed against a checklist (access control, state checks, input validation, reentrancy, integer and amount handling, event coverage, front-running, denial of service, admin and role risks) and against the business rules.
3. **Reproduce.** Each finding was reproduced as an attack test (`test/security.test.ts`, cases A01–A10) and run against v1 *before* any fix.
4. **Fix.** The fixes produced v2, tagged `v2-after-audit`.
5. **Re-test.** The same attack suite was run on v2, together with 17 exact-error tests (`test/hardening.test.ts`).

**Severity scale:** *High*, money can go to the wrong party or one insider can bypass a core rule; *Medium*, a privileged account can bypass a rule or governance can be lost; *Low*, misconfiguration or a weakness with no direct loss; *Info*, checked with no issue.

| ID | Finding | Severity | Status in v2 |
|---|---|---|---|
| AUD-01 | A supplier suspended by the bank could still be paid: the supplier role was checked only when the order was issued and accepted | High | Fixed: role re-checked at receipt, invoice, request and settlement (`SupplierSuspended`) |
| AUD-02 | Independent roles could be combined: the bank could approve itself as supplier; a supplier could also be the representative and confirm its own delivery; a finance officer could order from himself | High | Fixed: supplier, representative, auditor and admin roles are exclusive (`RoleConflict`) |
| AUD-03 | A revoked beneficiary representative could still confirm or dispute | Medium | Fixed: `BENEFICIARY_REP_ROLE` re-checked |
| AUD-04 | The admin could grant itself operational roles and run a payment alone | Medium | Fixed (admin role exclusive); residual risk documented: the target design uses a governance multisig |
| AUD-05 | The last admin could renounce, so governance would be lost for good | Medium | Fixed: `LastAdminCannotBeRemoved` |
| AUD-06 | Zero addresses accepted in constructors and role grants; admin = bank accepted | Low | Fixed: `ZeroAddress`, `RoleConflict` |
| AUD-07 | `AmenaPayments` could be wired to a procurement contract that uses another role registry | Low | Fixed: `RolesMismatch` |
| AUD-08 | No per-NGO scoping: a finance officer of NGO B can act on NGO A's orders | Medium | **Accepted**: needs an on-chain organisation model; future work |
| AUD-09 | Hashes of short documents could be guessed by hashing candidate texts | Low | **Accepted**, handled off-chain: hash *document + random salt* |
| AUD-13 | An order can stay blocked if the designated representative never confirms or disputes a submitted receipt (no timeout, no reassignment) | Low | **Accepted**: known limitation, contracts unchanged; timeout or reassignment as future work (aud13-check.txt) |
| AUD-10–12, 14 | Reentrancy, integer handling, front-running, event coverage | Info | No issue found |

Table: Audit findings (details in docs/AUDIT.md)

**Summary:** 14 findings (2 High, 4 Medium, 4 Low, 4 Info). 7 were fixed in v2, 3 were accepted (AUD-08, AUD-09, AUD-13), and 4 checks found no issue. AUD-13 was first marked "no issue" by our review; the AI cross-check (Section 3.5) raised it, and a check on v2 confirmed it. The most important fix is the role-exclusivity rule (AUD-02). It implements in code the independence principle of Section 2.1:

```solidity
bool newIsExclusive = isExclusiveRole(role);
for (uint256 i = 0; i < all.length; i++) {
    bytes32 existing = all[i];
    if (existing != role && hasRole(existing, account) &&
        (newIsExclusive || isExclusiveRole(existing))) {
        revert RoleConflict(role, existing, account);
    }
}
```

**Results of the attack tests on v1 and v2.** The same 33 forbidden operations were run against both versions. A case passes when the contracts reject the operation.

| Group of forbidden operations | Cases | v1 rejected | v2 rejected |
|---|---|---|---|
| W: wrong role on each restricted function | 17 | 17 | 17 |
| B: business-rule bypass (before co-signature, before invoice verification, self-approval, missing controller, controller = treasurer, second payment) | 6 | 6 | 6 |
| A: attacks found in the audit (AUD-01 to AUD-05) | 10 | **0** | **10** |
| **Total** | **33** | **23 (69.7 %)** | **33 (100 %)** |

Table: Unauthorised operations rejected, v1 vs v2 (security-v1.txt, security-v2.txt)

v1 already enforced every rule written in the specification (groups W and B). However, all 10 attacks found during the audit succeeded on v1. They are scenarios the specification had not anticipated: role combinations, and suspension or revocation after an order was issued. v2 rejects all 33.

## 3.5 Cross-check of the audit with AI tools

*Analysis by Ghayth Hajji; raw answers, scores and conclusion in `docs/LLMs_audit/`.* The audit prompt (in `docs/AUDIT.md`) and the **v1** contracts were given to ChatGPT, Gemini and Copilot, each in a new chat and without our findings. Each answer was compared with our list AUD-01 to AUD-14. Our own audit counts as a fourth tool.

| Finding | Our audit | ChatGPT | Gemini | Copilot |
|---|---|---|---|---|
| AUD-01 Suspended supplier paid | Yes | Yes | Yes | Yes |
| AUD-02 Roles combined | Yes | Yes | Partly | Yes |
| AUD-03 Revoked representative | Yes | Yes | Yes | Yes |
| AUD-04 Admin runs a payment alone | Yes | Yes | No | Partly |
| AUD-05 Last admin renounces | Yes | No | No | No |
| AUD-06 Zero addresses | Yes | Yes | Yes | Yes |
| AUD-07 Role-registry mismatch | Yes | No | No | Yes |
| AUD-08 No per-NGO scoping | Yes | No | No | No |
| AUD-09 Guessable hashes | Yes | No | No | No |
| AUD-13 Order stuck if representative never acts | No | No | Partly (side remark) | No |
| AUD-10, 11, 12, 14 cleared (no issue) | 4 / 4 | 4 / 4 | 3 / 4 | 3 / 4 |

Table: Audit findings found by each tool, on the v1 contracts (files_findings_LLMs.csv)

| Tool | Real issues found (of 10) | Real extra findings | False alarms | Over-rated extras |
|---|---|---|---|---|
| Our audit | **9** (missed AUD-13) | — | 0 | — |
| ChatGPT | 5 | 5 | 0 | 1 |
| Gemini | 5 (including AUD-13) | 2 | 1 | 0 |
| Copilot | 6 | 3 | 0 | 2 |

Table: Scores of the AI cross-check (the 10 real issues are AUD-01 to AUD-09 and AUD-13)

**Conclusion of the cross-check (shortened from Ghayth Hajji's analysis):**
- **Copilot** found the most real issues (6 of 10). It alone caught the role-registry mismatch (AUD-07) and the non-unique bank reference hash, but it skipped front-running and over-rated two design notes.
- **Gemini** alone noticed the stuck-receipt problem (AUD-13), as a side remark. It also had the only false alarm and under-rated AUD-01 and AUD-03.
- **ChatGPT** gave the clearest attack scenarios, the fullest coverage of admin risk (AUD-04), and cleared all 4 no-issue areas. It over-rated "different addresses are not different people" as High.
- **Together** the three tools found 7 of the 10 real issues; **none** found AUD-05 (last-admin lockout), AUD-08 (NGO scoping) or AUD-09 (hash salting).
- **Our audit** found 9 of 10 and tested AUD-01 to AUD-07 with attack, unit or hardening tests, but it missed AUD-13. The tools also added useful extras we did not have: a unique bank reference hash, the unused `AUDITOR_ROLE`, more fields in `OrderIssued`, and an explicit retry-after-rejection rule.
- **Takeaway:** AI tools are a cheap cross-check that reaches different angles, not a substitute for a tested, project-specific review.

**AUD-13 checked on v2.** A read-only script (`scripts/check-aud13.ts`, output in `docs/results/aud13-check.txt`) tried every way out of a submitted receipt when the representative does nothing. Cancelling the order, resolving it as a dispute, confirming as the controller or the finance officer, resubmitting the receipt and requesting payment all revert. If the representative's role is revoked, the order is blocked until that same representative holds the role again. Other orders are not affected. v2 therefore does not handle AUD-13; it is listed as a known limitation (Section 4.7), and the contracts were not changed.

# 4. Phase 3 – Evaluation

## 4.1 KPI definitions and results

All KPIs were measured on 5 December 2026. Their raw outputs are in `docs/results/` (file names in the last column). Hardhat measurements describe the **contracts** (correctness, security, cost). Besu measurements describe the **federated network** (consensus, latency, fault tolerance). Hardhat timings are not consensus performance and are therefore not used as a KPI of the network.

| KPI | Definition | How measured | Result | Source |
|---|---|---|---|---|
| Test pass rate | Passing tests / total tests | `npx hardhat test` on v1 and v2 | v1: **71 / 76 (93.4 %)**; v2: **76 / 76** on the same tests; full v2 suite **127 / 127 (100 %)** | tests-v1.txt, tests-v2.txt |
| Unauthorised-operation rejection rate | Forbidden operations that revert / forbidden operations attempted | `test/security.test.ts`, 33 cases, same file on v1 and v2 | v1: **23 / 33 (69.7 %)**; v2: **33 / 33 (100 %)** | security-v1.txt, security-v2.txt |
| Code coverage | Statements, branches, functions and lines executed by the tests | `npx hardhat coverage` (v2) | statements **100 %**, branches **97.5 %**, functions **100 %**, lines **100 %** | coverage-v2.txt |
| Gas per scenario | Total gas of all successful transactions from order to settlement | `scripts/measure.ts`, fresh deployment | 2,500 TND: v1 **929,391** → v2 **955,337** (+2.79 %); 800 TND: 831,628 → **857,552** (+3.12 %) | measure-v1.txt, measure-v2.txt |
| Transactions per scenario | On-chain transactions from order to settlement | `scenario.test.ts` (asserted), `measure.ts`, demo | **10** above 1,000 TND; **9** at or below 1,000 TND | measure-v2.txt, demo-output.txt |
| Confirmation time (Besu QBFT) | Time from sending a transaction to receiving its receipt (polled every 100 ms) | `besu-measure.ts`, demo on Besu | 20 sequential transactions: median **1,981 ms**, mean **1,970 ms**, p95 2,069 ms; demo (10 tx): median **1,974 ms**, mean **1,861 ms** | besu-measure.txt, demo-besu-output.txt |
| Consensus configuration | Validators and block production observed on the chain | `qbft_getValidatorsByBlockNumber`, `qbft_getSignerMetrics`, block timestamps | **4 validators**; proposers over blocks 1–99: 24 / 25 / 25 / 24; block period **2.00 s** | besu-measure.txt |
| Fault tolerance | Whether blocks and transactions continue with validators stopped | `besu/fault-test.sh` (`docker stop` / `docker start`) | 1 of 4 stopped: **still commits** (5/5 tx); 2 of 4 stopped: **halts** (0 blocks in 16 s); recovery: **67.7 s** to the next block, pending tx committed | besu-fault-tolerance.txt |

Table: KPI definitions, method and results

## 4.2 Correctness and security

On the 76 tests written from the specification, v1 failed 5:
- a payment could be **requested** for a supplier suspended after delivery (1 test);
- such a payment could be **settled** (1 test);
- `AmenaRoles`, `AmenaProcurement` and `AmenaPayments` each accepted a **zero address** at deployment (3 tests).

All 5 pass on v2.

The full v2 suite has 127 tests: 9 for `AmenaRoles`, 32 for `AmenaProcurement`, 34 for `AmenaPayments`, 2 end-to-end scenario tests, 33 unauthorised-operation cases and 17 hardening tests. Every business rule in the rule table of Section 3.3 has at least one negative test.

Coverage is 100 % of lines, but 97.5 % of branches. Four revert branches are never reached by a test:
- the treasurer approving a payment that is no longer `Requested`;
- a second controller approval before the treasurer has approved;
- a dispute when no receipt is pending;
- an invoice rejection when no invoice is pending.

They are reported as known gaps.

The rejection rate rose from 69.7 % to 100 %. The 10 cases that v1 missed are exactly the audit attacks. This rate measures resistance to the *known* attacks; it is not an estimate of how many vulnerabilities remain. The attack cases were written after v1 was frozen, which is also a limitation.

## 4.3 Cost: gas per step and per scenario

On Besu with gas price 0, gas is not money; it measures computation. We report it to show the cost of the security fixes.

| Step | v1 gas | v2 gas | Δ | Reason |
|---|---|---|---|---|
| createOrder | 260,088 | 260,224 | +136 | |
| acceptOrder | 37,919 | 37,984 | +65 | |
| submitDeliveryReceipt | 74,462 | 80,182 | +5,720 | AUD-01: supplier role re-checked |
| confirmDelivery | 37,685 | 43,411 | +5,726 | AUD-03: representative role re-checked |
| submitInvoice | 55,417 | 61,137 | +5,720 | AUD-01 |
| verifyInvoice | 36,107 | 36,166 | +59 | |
| requestPayment | 243,953 | 247,132 | +3,179 | AUD-01 |
| approveAsTreasurer | 60,349 | 60,371 | +22 | |
| approveAsController | 64,795 | 64,817 | +22 | |
| settlePayment | 58,616 | 63,913 | +5,297 | AUD-01 |
| **Total (10 transactions)** | **929,391** | **955,337** | **+25,946 (+2.79 %)** | |

Table: Gas per step of the 2,500 TND scenario, v1 vs v2 (measure-v1.txt, measure-v2.txt)

- **Most expensive steps:** `createOrder` and `requestPayment`, because they create new storage records.
- **Cheaper steps:** the other steps only update a status and cost between 37,984 and 80,182 gas in this scenario.
- **Cost of the security fixes:** about **+2.8 % to +3.1 % gas per payment flow**.
- **Deployment (v2):** `AmenaRoles` 724,814 gas, `AmenaProcurement` 1,218,834 gas, `AmenaPayments` 1,217,841 gas.

## 4.4 Process efficiency

A payment above 1,000 TND needs **10** on-chain transactions from order to settlement; at or below 1,000 TND it needs **9** (no controller co-signature). Each transaction is signed by the actor responsible for that step:
- the finance officer: 3 transactions (order, invoice verification, payment request);
- the supplier: 3 (acceptance, receipt, invoice);
- the representative, the treasurer, the controller and the bank: 1 each.

No step can be skipped, and no actor can perform another actor's step. The rejected early request costs 32,667 gas and changes no state.

## 4.5 Confirmation time on the Besu QBFT network

| Sample (all 4 validators running) | n | min | median | mean | p95 | max | Blocks used |
|---|---|---|---|---|---|---|---|
| Demo scenario, successful transactions | 10 | 673 ms | 1,974 ms | 1,861 ms | — | 2,074 ms | 10 (#71–#81) |
| 20 `createOrder`, sent one after the other | 20 | 1,528 ms | 1,981 ms | 1,970 ms | 2,069 ms | 2,069 ms | 20 (#100–#119) |
| Burst of 20 `createOrder`, sent back to back | 20 | 1,346 ms | 1,721 ms | 1,727 ms | 2,100 ms | 2,100 ms | 1 (#120) |

Table: Confirmation time on Besu QBFT (besu-measure.txt, demo-besu-output.txt)

**Interpretation:**
- **About one block period.** With a 2-second block period, a transaction waits at most until the next block, so confirmation is bounded by about one block period. The median of 1.98 s matches this. Because QBFT finality is immediate, this is also the time to *final* settlement of the record; there is no need to wait for further confirmations.
- **Burst.** The 20 back-to-back transactions were sent in 806 ms. All fitted in one block, and all were confirmed 2,153 ms after the first was sent (9.3 tx/s for this burst). This shows that block capacity was not the bottleneck at this load. It is **not** a maximum-throughput measurement.
- **Comparison with Hardhat.** Hardhat confirms a transaction in a median of 13.7 ms through its local node, because it mines instantly in one process. That figure describes the test tool, not a blockchain, and is not comparable.

## 4.6 Fault tolerance

QBFT with n = 4 needs 3 commit signatures per block, so it should survive one stopped validator but not two. We tested this with `besu/fault-test.sh`, which stops and restarts Docker containers. NGO A was never stopped, because it is the node the client talks to.

| Phase | Validators running | Action | Measured result |
|---|---|---|---|
| 0 | 4 / 4 | Send 3 transactions | 3/3 committed (blocks #144–#146), 1.4–2.0 s each |
| 1 | **3 / 4** | `docker stop amena-ngo-b`; watch 10 s; send 5 transactions | Blocks continue (3 new blocks in 10 s); **5/5 committed** (#152–#156). One took 5,930 ms: when the stopped node was due to propose, the round timed out and the next validator proposed. |
| 2 | **2 / 4** | `docker stop amena-regulator`; watch 16 s; send 1 transaction | **No new block** (head stuck at #156, 50 s old when checked); the transaction is **not confirmed after 20 s** and stays pending |
| 3 | 4 / 4 | `docker start amena-ngo-b amena-regulator` | Block #157 produced **67.7 s** after the restart; the pending transaction **committed in #157**; then 5 blocks in 10 s and 3/3 transactions committed |

Table: Fault-tolerance test (besu-fault-tolerance.txt)

The network behaved exactly as QBFT predicts. Losing one member out of four does not stop the ledger. Losing two stops it *safely*: no block is produced without a quorum, so no conflicting history can appear, and no transaction is lost; it waits in the pool and commits after recovery.

The node logs explain the 67.7-second recovery:
- **The restart itself was quick.** The restarted Besu process was ready after about 6.7 s.
- **The wait came from the round timers.** While the quorum was lost, the two remaining validators kept timing out, and QBFT doubles the round timeout each time (4 → 8 → 16 → 32 → 64 s). They had reached round 4.
- **Waiting for agreement.** The restarted nodes started at round 1 and had to reach the same round. Block #157 was produced when 3 validators agreed on round 4.

Recovery time therefore grows with the length of the outage. A shorter `requesttimeoutseconds` would reduce it, but that was not tested.

## 4.7 Limits of the evaluation

- **One laptop.** All 4 validators run on one machine and one Docker network, so there is no latency between organisations. On separate sites, confirmation times would be higher. Our figures show consensus behaviour, not a multi-site deployment.
- **Crash faults only.** Validators were stopped; a *dishonest* (Byzantine) validator sending conflicting messages was not simulated. QBFT is designed to tolerate one, but we did not demonstrate it.
- **Small samples.** 10 + 20 + 20 transactions on Besu and one fault-tolerance run; there was no load test and no maximum-throughput test.
- **No per-NGO scoping (AUD-08).** Any finance officer or treasurer can act on another NGO's orders. Other controls limit the risk, and all such actions are visible in the events: the requester cannot approve, the bank and the controller check payments, and the auditor reviews afterwards. But the rule is not enforced in code.
- **Scope of the prototype.**
  - Two of the five design contracts are implemented (Procurement and Payment, plus the role registry); Campaign, Donation and Audit are design only.
  - One deployer account stands in for governance.
  - Only NGO A exposes JSON-RPC, and there is no account allowlist.
  - The demo accounts use the public Hardhat test keys.
- **The oracle problem remains.** The chain proves who confirmed a delivery, not that the delivery happened. Independent confirmations reduce this risk but do not remove it.
- **Coverage and attack tests.** Branch coverage is 97.5 %, not 100 %. The attack tests cover known attacks only. The AI cross-check (Section 3.5) found one issue our own review had missed (AUD-13).
- **An order can stay blocked (AUD-13).** If the designated representative never confirms or disputes a submitted receipt, nobody else can move the order forward or cancel it. No money is lost (nothing is paid), but the order is stuck. The contracts were not changed for this.

## 4.8 Future work

1. **Per-NGO scoping:** add an organisation field to accounts and orders (`orgOf[account]`, `order.ngo`), and check it in every NGO-role function (fixes AUD-08).
2. **Remaining contracts:** implement Campaign (allocations with a spending ceiling checked by `createOrder`), Donation (bank-confirmed donations and refunds) and Audit (attestations), as designed in Section 2.4.
3. **Governance:** replace the single admin with a multisig of the members, and use QBFT validator voting to admit a new NGO.
4. **Multi-site deployment:** run one validator per organisation on separate machines, with one RPC node per member, TLS, and an account allowlist. Then measure latency between sites, maximum throughput, and a Byzantine validator scenario. Tune `requesttimeoutseconds` and measure the effect on recovery time.
5. **Liveness of orders (AUD-13):** a deadline after which the controller can resolve a pending receipt, or a governed reassignment of the representative.
6. **Smaller audit extras:** unique bank reference hash, use or removal of `AUDITOR_ROLE`, more fields in `OrderIssued` (from the AI cross-check).
7. **Off-chain layer:** a document store that hashes *document + salt* (AUD-09), and portals for donors, suppliers and representatives.

# 5. Conclusion

AMENA shows that a federated blockchain can enforce the rule "pay a supplier only after verified delivery" without cryptocurrency and without personal data on-chain:
- Three Solidity contracts implement the procurement and payment scenario of Part 2. They enforce segregation of duties, the 1,000 TND controller rule, one payment per order, and bank-only settlement.
- A structured security audit found 14 issues. Fixing the 7 actionable ones raised the rejection rate of unauthorised operations from 69.7 % to 100 %, at a cost of about +2.8 % gas per payment flow.
- All 127 tests pass, with 100 % line coverage.

We did not stop at a local test chain. The unchanged contracts run on a real 4-validator Hyperledger Besu network with QBFT consensus, operated by containers that stand for NGO A, NGO B, the partner bank and the regulator:
- transactions are final in about 2 seconds;
- the four validators take turns producing blocks;
- the ledger keeps working with one member down, and stops safely, then recovers, with two down.

This is the property that justifies a federated design over a private one: no single organisation can produce, rewrite or block the record of how donated money is spent. The main open points are per-NGO scoping, the remaining design contracts, and a multi-site deployment with Byzantine testing.

# References

1. Course material, *Blockchain*, Tunis Business School: Chapter 1 – Introduction; Chapter 2 – Blockchain Overview and Examples; Chapter 4 – Blockchain Application Design; Chapter 5 – Hyperledger Fabric consensus; Blockchain project brief.
2. Team AMENA, *Transparent Charity Donations – Revised Ideation* (Part 1), `docs/Part1_Blockchain_Project_Revised_Ideation.pdf`.
3. Team AMENA, *Project Definition* (Part 2), `docs/Part2_Project_Definition.pdf`.
4. Hyperledger Besu documentation: QBFT consensus, node permissioning, `operator generate-blockchain-config`, JSON-RPC API (`qbft_*`, `perm_*`). https://besu.hyperledger.org
5. Hyperledger Fabric documentation (ordering service, endorsement policies, private data). https://hyperledger-fabric.readthedocs.io
6. Hedera documentation. https://docs.hedera.com
7. Ethereum developer documentation (proof of stake, gas, finality). https://ethereum.org/developers/docs
8. Solidity 0.8.28 documentation. https://docs.soliditylang.org
9. OpenZeppelin Contracts 5.x documentation, Access Control. https://docs.openzeppelin.com/contracts/5.x/access-control
10. Hardhat documentation. https://hardhat.org/docs
11. AMENA source code, tests and raw results: https://github.com/RouaSmida/amena-chain (files `docs/ARCHITECTURE.md`, `docs/AUDIT.md`, `docs/BESU.md`, `docs/results/`).

# Appendix A. How to run the project

**Requirements:** Node.js (tested with v26.14.0) and Git. For the Besu network you also need Docker Desktop, and on Windows, Git Bash.

```bash
git clone https://github.com/RouaSmida/amena-chain.git
cd amena-chain
npm install
npx hardhat compile
npx hardhat test                 # 127 tests
npm run gas                      # tests + gas report
npx hardhat coverage             # coverage
```

**Demo on a local Hardhat node** (two terminals):

```bash
npx hardhat node                                         # terminal 1
npx hardhat run scripts/deploy.ts --network localhost    # terminal 2
npx hardhat run scripts/demo.ts   --network localhost
```

**Federated deployment on the 4-validator Besu QBFT network:**

```bash
./besu/start.sh                                          # generate keys + genesis, start 4 validators
npx hardhat run scripts/deploy.ts       --network besu
npx hardhat run scripts/demo.ts         --network besu   # block and proposer per transaction
npx hardhat run scripts/besu-measure.ts --network besu   # validators, block period, confirmation time
./besu/fault-test.sh                                     # stop 1, then 2 validators, restart
./besu/stop.sh                                           # stop (--reset deletes the generated keys)
```

Common problems (Docker not running, Git Bash path conversion, port 8545 already used by a Hardhat node, a subnet conflict, a restarted chain that needs a new deployment) are covered in `docs/BESU.md`.

**Rebuilding this report:** the source is `docs/report/report.md`. Run `cd docs/report && npm install && npm run build`; this renders the diagrams and produces `AMENA_Report.docx`, and the PDF export uses Microsoft Word.
