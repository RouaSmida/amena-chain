# AMENA — Architecture

> *"Every dinar, traced."* A federated blockchain that traces charity donations in Tunisia, from the donor's payment to the goods delivered to beneficiaries.
> Formerly "Transparent Charity Donations" ([Part 1](Part1_Blockchain_Project_Revised_Ideation.pdf), [Part 2](Part2_Project_Definition.pdf)).

**Status:** design v2, 5 Dec 2026. Approved by the team, then aligned with Part 2. §3.6 added after the security audit of contracts v1 (see [AUDIT.md](AUDIT.md)).
**This document is the reference.** The code, README and report must match it. If one of them has to change, change this document first.

**Base principles** (Part 2 §1)
- Real money moves through the **partner bank** (TND). The chain records the steps and enforces the approvals. **There is no cryptocurrency and no token.**
- **No personal data on-chain.** Accounts are pseudonymous addresses. The organization that issued an identity keeps the link between a person and an address off-chain (Part 2 §2.3).
- **Documents stay off-chain** (invoices, delivery receipts, photos, bank statements). Only their `bytes32` hash (SHA-256) goes on-chain.
- **Finality:** a committed transaction is never changed. A correction is a new transaction.
- **A supplier is paid only after an independent beneficiary representative has confirmed the delivery.**
- Amounts are stored as **millimes** (`uint256`, 1 TND = 1,000 millimes), so no decimals are needed.

**Target vs prototype.** These are kept apart everywhere in this document and in the report:

| | **Target design** (what we propose) | **Prototype A: Hardhat** (tests, audit, gas) | **Prototype B: Besu QBFT** (federated deployment) |
|---|---|---|---|
| Network | Hyperledger Besu, permissioned, **one node per organization on its own servers** | Local Hardhat network (in-process EVM) | **4 Besu 26.11.3 nodes in Docker on one machine** (`besu/`) |
| Consensus | QBFT, 4 validators (NGO A, NGO B, bank, regulator), tolerates 1 dishonest validator | Hardhat automine (1 tx = 1 block, no real consensus) | **Real QBFT**, 4 validators (NGO A, NGO B, bank, regulator), block period 2 s, quorum 3 of 4 |
| Contracts | Campaign, Donation, Procurement, Payment, Audit | **AmenaRoles, AmenaProcurement, AmenaPayments** (one scenario) | the same 3 contracts, same bytecode |
| Identity and permissioning | Each organization issues its users' identities; Besu node and account allowlists | Roles inside the contracts only | Roles inside the contracts + **node allowlist** of the 4 validator enodes (no account allowlist) |
| Gas | Free (`min-gas-price=0`), gas used only as a cost metric | Hardhat default; gas used only as a cost metric | Free (`min-gas-price=0`, base fee 0) |
| Keys | Each organization's HSM / key vault | Hardhat test accounts | Node keys generated locally by `besu/start.sh` (not committed); Hardhat test accounts for users |

The Solidity contracts are the same in all columns: the bytecode tested on Hardhat was deployed to Besu over JSON-RPC **without changes**. Prototype B is a real 4-validator QBFT network, but it runs **on one laptop**: it shows consensus, finality and fault tolerance, not the network latency between organisations. Hardhat figures and Besu figures are always reported separately ([kpis.md](results/kpis.md), [besu-kpis.md](results/besu-kpis.md)). How to run it: [BESU.md](BESU.md).

### Changes since Part 2 (to explain in the report)

| Part 2 | Now | Why |
|---|---|---|
| Hyperledger Fabric, one channel, one orderer per organization with BFT ordering | **Hyperledger Besu with QBFT**, one validator per organization | Result of the Phase 2 framework study (§6.2). The requirement Part 2 set, BFT tolerance of a dishonest member, is kept. Besu's QBFT meets it, and we can write and test the contracts in Solidity with Hardhat. |
| Technical endorsement by NGO and bank peers (Fabric endorsement policy) | Every validator executes every transaction; a block is final when 3 of the 4 validators sign it (QBFT, 2f+1) | Besu has no endorsement step. The *business* approval level (the right person signs) is unchanged and is enforced inside the contracts. |
| Private data collections for payment details | No confidential data on-chain: only amounts, statuses, pseudonymous addresses and hashes. Details stay off-chain. | We do not rely on private transactions. Every member can see payment amounts on the ledger; amounts are not personal data. |
| Chaincode functions | Solidity contracts | Same business rules, different language. |

Everything else (participants, roles, issuers of identities, assets, states, the 1,000 TND rule) follows Part 2.

---

## 1. Participants and roles

### 1.1 Business network members (run nodes, govern the network)

| Member | Part 2 nodes → Besu target | Main actions (Part 2 §2.1) | On-chain role(s) in the prototype |
|---|---|---|---|
| **NGO A, NGO B** (registered associations) | 2 peers + 1 orderer each → 1 validator + 1 RPC node each | Create and close campaigns, propose allocations, register suppliers, issue orders, request and approve payments | `NGO_FINANCE_ROLE` (finance officer), `TREASURER_ROLE` (treasurer), given to **different staff** |
| **Partner bank** | 2 peers + 1 orderer → 1 validator + 1 RPC node | Record donations, refunds and settlements; check suppliers (identity, sanctions) and approve or suspend them; settle or reject payments | `BANK_ROLE`; **admin of `SUPPLIER_ROLE`** (only the bank approves or suspends suppliers) |
| **Regulator** (department in charge of associations) | 1 peer + 1 orderer → 1 validator | Admit, suspend or remove members; suspend or close campaigns; issue identities to the controller, auditor and beneficiary representatives. **Cannot create payments.** | Part of `ADMIN_ROLE` governance (see note) |

### 1.2 Independent control functions

| Function | Who | Main actions | On-chain role |
|---|---|---|---|
| **Independent controller** | Accounting firm chosen by the consortium | Checks **before** money moves: co-signs payments **strictly above 1,000 TND** (must be a different person from the treasurer who approved), can reject a payment, **resolves disputed delivery evidence**. Also co-signs allocations (Campaign contract, design only). | `CONTROLLER_ROLE` |
| **Auditor** | Audit firm appointed by the regulator (never by the NGO), rotated every 2 years | Checks **after**: read access to audited campaigns; one write right only, publishing a signed audit attestation (Audit contract, design only) | `AUDITOR_ROLE` (no write function in the prototype) |

### 1.3 Participants (application users)

| Participant | Identity issued by | Main actions | On-chain role |
|---|---|---|---|
| **Donors** | Bank (pseudonym after KYC) | Donate, follow their donation, ask for a refund of the unallocated part | none in the prototype (Donation contract, design only) |
| **Suppliers** | Bank, after identity and sanction check | Accept orders, submit delivery receipts and invoices | `SUPPLIER_ROLE` (= approved supplier) |
| **Beneficiary representatives** | Regulator, after appointment by the municipality (not the NGO) | Co-sign deliveries or **dispute** them | `BENEFICIARY_REP_ROLE` |
| **General public** | none | Read published spending reports | none |

*Admin note (design choice 6).* In the prototype, `ADMIN_ROLE` is held by the deployer account. In the target design it is a governance multisig of the members, where the regulator admits members, so no single member can grant roles alone. In the prototype the bank administers `SUPPLIER_ROLE` (`_setRoleAdmin(SUPPLIER_ROLE, BANK_ROLE)`), which follows Part 2: suppliers are approved and suspended by the bank. The NGO board's actions (activating campaigns, authorizing allocations) belong to the Campaign contract, which is design only, so the prototype has no NGO board role.

### 1.4 Who performs and who approves each step of the implemented scenario (from Part 2 §2.4)

| Action | Performed by | Approval or check enforced on-chain |
|---|---|---|
| Approve / suspend a supplier | Bank | grants / revokes `SUPPLIER_ROLE` |
| Issue a purchase order | NGO finance officer | supplier holds `SUPPLIER_ROLE`; a beneficiary representative is assigned |
| Confirm a delivery | Designated beneficiary representative | co-signs the receipt; order becomes `Delivered` automatically |
| Resolve disputed evidence | Independent controller | accepts or rejects the disputed receipt |
| Verify the invoice | NGO finance officer | order delivered, invoice submitted |
| Request a payment | NGO finance officer | order delivered **and** invoice verified |
| Approve a payment | NGO treasurer | + controller strictly above 1,000 TND; the requester cannot approve |
| Settle a payment | Bank | bank reference hash recorded |

---

## 2. Asset model (on-chain fields only)

Part 2's assets are grouped into the five design contracts:
- Campaign → Campaign, Budget allocation, Milestone
- Donation → Donation
- Procurement → Supplier, Purchase order, Evidence
- Payment → Payment
- Audit → Audit attestation

The prototype implements **Supplier** (as a role), **Purchase order + Evidence**, and **Payment**.

### 2.1 Implemented assets

**PurchaseOrder** (`AmenaProcurement`). The tangible asset: it stands for the food delivered.

| Field | Type | Part 2 attribute / meaning |
|---|---|---|
| `orderId` | `uint256` | orderID, sequential from 1 |
| `campaignId` | `bytes32` | Reference to the campaign (Campaign contract is design only) |
| `allocationId` | `bytes32` | allocationID, reference to the authorized budget allocation (design only) |
| `issuedBy` | `address` | NGO finance officer who issued it |
| `supplier` | `address` | supplierID, must hold `SUPPLIER_ROLE` |
| `beneficiaryRep` | `address` | The **only** representative allowed to co-sign or dispute this delivery |
| `totalAmount` | `uint256` | totalAmount in millimes. **The payment amount is taken from this field.** |
| `itemsHash` | `bytes32` | Hash of the items list (name, quantity, unit price) and delivery location, kept off-chain |
| `receiptHash` | `bytes32` | Evidence: hash of the delivery receipt |
| `receiptStatus` | `enum EvidenceStatus` | `None`, `Submitted`, `Verified`, `Disputed`, `Rejected` |
| `invoiceHash` | `bytes32` | Evidence: hash of the invoice |
| `invoiceStatus` | `enum EvidenceStatus` | `None`, `Submitted`, `Verified`, `Rejected` |
| `status` | `enum OrderStatus` | `Issued`, `Accepted`, `Delivered`, `Cancelled` (Part 2 states) |
| `issuedAt` | `uint64` | Block timestamp |

*Simplification:* Part 2 has a separate Evidence asset (evidenceID, type, documentHash, submittedBy, coSignedBy, status). The prototype keeps **one receipt and one invoice per order** as fields of the order. Who submitted and who co-signed each one is recorded in the events.

**Payment** (`AmenaPayments`)

| Field | Type | Part 2 attribute / meaning |
|---|---|---|
| `paymentId` | `uint256` | paymentID, sequential from 1 |
| `orderId` | `uint256` | orderID, the delivered order it pays |
| `supplier` | `address` | supplierID, copied from the order |
| `amount` | `uint256` | Copied from the order's `totalAmount`. **Never entered by the user.** |
| `requestedBy` | `address` | NGO finance officer |
| `treasurerApproval` | `address` | approvals: treasurer (0 if none) |
| `controllerApproval` | `address` | approvals: controller (0 if none) |
| `needsController` | `bool` | `amount > 1_000_000` millimes (**strictly above 1,000 TND**) |
| `bankReferenceHash` | `bytes32` | bankReferenceHash, set on settlement |
| `rejectionReasonHash` | `bytes32` | Hash of the rejection reason document |
| `status` | `enum PaymentStatus` | `Requested`, `Approved`, `Settled`, `Rejected` (Part 2 states) |

Lookup: `activePaymentOf[orderId] → paymentId` is used to enforce **one payment per order** (a `Rejected` payment frees the order: design choice 4).

**Supplier and role assignment** (`AmenaRoles`): `role → account → bool`. Holding `SUPPLIER_ROLE` means the bank has approved the supplier. Revoking it means suspension.

### 2.2 Design-only assets (target, not implemented)

| Asset | On-chain fields (Part 2) | States |
|---|---|---|
| Campaign | campaignID, titleHash, purposeHash, ngoID, location, targetAmount, startDate, endDate, totalDonated, status | Draft, Active, Suspended, Closed |
| Donation | donationID, campaignID, donorPseudonym, amount, allocatedAmount, bankReferenceHash, date | Confirmed, Refunded |
| Budget allocation | allocationID, campaignID, purposeHash, ceilingAmount, spentAmount, fundingSources, approvals | Proposed, Authorized, Exhausted, Cancelled |
| Supplier (full registry) | supplierID, registrationDocHash, verifiedBy, sanctionCheckDate (legal name and tax ID stay off-chain) | Pending, Approved, Suspended |
| Milestone | milestoneID, campaignID, descriptionHash, requiredEvidence, confirmedBy, date | Pending, Confirmed, Rejected |
| Audit attestation | attestationID, auditorID, campaignID, period, opinion, reportHash | Published |

---

## 3. The three implemented contracts

**Common rules.** Solidity `^0.8.x` (exact version pinned in `hardhat.config`). Custom errors are used instead of revert strings. Every state change emits an event, and those events are the audit trail. Contracts are not upgradeable: a new version means a new deployment, approved through governance.

### 3.1 `AmenaRoles`

It is built on OpenZeppelin `AccessControl`.

| Function | Who may call | Effect |
|---|---|---|
| `constructor(admin, bank)` | deployer | Gives `DEFAULT_ADMIN_ROLE` to `admin` and `BANK_ROLE` to `bank`; sets `BANK_ROLE` as admin of `SUPPLIER_ROLE` |
| `grantRole(role, account)` | admin of that role (`ADMIN_ROLE`, or `BANK_ROLE` for `SUPPLIER_ROLE`) | Assigns a role (approves a supplier) |
| `revokeRole(role, account)` | admin of that role | Removes a role (suspends a supplier) |
| `renounceRole(role, self)` | the account itself | Gives up its own role |
| `hasRole(role, account)` → `bool` | anyone (view) | Used by the other two contracts |

- **Role constants:** `NGO_FINANCE_ROLE`, `TREASURER_ROLE`, `BANK_ROLE`, `CONTROLLER_ROLE`, `SUPPLIER_ROLE`, `BENEFICIARY_REP_ROLE`, `AUDITOR_ROLE`. Each is defined as `keccak256("<NAME>")`. `ADMIN_ROLE` is OpenZeppelin's `DEFAULT_ADMIN_ROLE`.
- **Events:** `RoleGranted`, `RoleRevoked`, `RoleAdminChanged` (from OpenZeppelin).

### 3.2 `AmenaProcurement`

The constructor takes the `AmenaRoles` address and stores it as `immutable`.

| Function | Who may call | Preconditions | Effect |
|---|---|---|---|
| `createOrder(campaignId, allocationId, supplier, beneficiaryRep, totalAmount, itemsHash)` → `orderId` | `NGO_FINANCE_ROLE` | `supplier` has `SUPPLIER_ROLE`; `beneficiaryRep` has `BENEFICIARY_REP_ROLE`; `totalAmount > 0`; ids and hash `≠ 0` | status `Issued` |
| `acceptOrder(orderId)` | the order's `supplier` | status `Issued`; supplier still approved | status `Accepted` |
| `cancelOrder(orderId)` | `NGO_FINANCE_ROLE` | status `Issued` or `Accepted`; no receipt `Submitted` or `Disputed` | status `Cancelled` (final) |
| `submitDeliveryReceipt(orderId, receiptHash)` | the order's `supplier` | status `Accepted`; `receiptStatus` is `None` or `Rejected`; hash `≠ 0` | `receiptStatus = Submitted` |
| `confirmDelivery(orderId)` | the order's `beneficiaryRep` | `receiptStatus == Submitted` | `receiptStatus = Verified`; status `Delivered` (automatic) |
| `disputeDelivery(orderId, reasonHash)` | the order's `beneficiaryRep` | `receiptStatus == Submitted`; hash `≠ 0` | `receiptStatus = Disputed` |
| `resolveDispute(orderId, accepted)` | `CONTROLLER_ROLE` | `receiptStatus == Disputed` | accepted → `Verified` + status `Delivered`; rejected → `Rejected` (supplier may resubmit) |
| `submitInvoice(orderId, invoiceHash)` | the order's `supplier` | status `Delivered`; `invoiceStatus` is `None` or `Rejected`; hash `≠ 0` | `invoiceStatus = Submitted` |
| `verifyInvoice(orderId)` | `NGO_FINANCE_ROLE` | `invoiceStatus == Submitted` | `invoiceStatus = Verified` |
| `rejectInvoice(orderId, reasonHash)` | `NGO_FINANCE_ROLE` | `invoiceStatus == Submitted`; hash `≠ 0` | `invoiceStatus = Rejected` (supplier may resubmit) |
| `getOrder(orderId)` → `PurchaseOrder` | anyone (view) | order exists | — |
| `isPayable(orderId)` → `bool` | anyone (view) | — | `status == Delivered && invoiceStatus == Verified` |

- **Events:** `OrderIssued(orderId, campaignId, allocationId, supplier, totalAmount)`, `OrderAccepted(orderId)`, `OrderCancelled(orderId, by)`, `DeliveryReceiptSubmitted(orderId, receiptHash)`, `DeliveryConfirmed(orderId, beneficiaryRep)`, `DeliveryDisputed(orderId, beneficiaryRep, reasonHash)`, `DisputeResolved(orderId, controller, accepted)`, `InvoiceSubmitted(orderId, invoiceHash)`, `InvoiceVerified(orderId, verifiedBy)`, `InvoiceRejected(orderId, by, reasonHash)`.
- **Errors:** `MissingRole(role, account)`, `NotOrderSupplier()`, `NotOrderBeneficiaryRep()`, `InvalidOrderStatus(current)`, `InvalidEvidenceStatus(current)`, `InvalidInput()`, `OrderNotFound()`.

### 3.3 `AmenaPayments`

The constructor takes the `AmenaRoles` and `AmenaProcurement` addresses (both `immutable`).
It defines `CONTROLLER_THRESHOLD = 1_000_000` millimes (1,000 TND) as a constant. The controller is required when `amount > CONTROLLER_THRESHOLD`.

| Function | Who may call | Rules enforced | New status |
|---|---|---|---|
| `requestPayment(orderId)` → `paymentId` | `NGO_FINANCE_ROLE` | `procurement.isPayable(orderId)` (delivered **and** invoice verified); no active (non-rejected) payment for this order; `amount` and `supplier` are **read from the order** | `Requested` |
| `approveAsTreasurer(paymentId)` | `TREASURER_ROLE` | status `Requested`; caller ≠ `requestedBy`; no treasurer approval yet | `Approved` if `!needsController`, otherwise stays `Requested` |
| `approveAsController(paymentId)` | `CONTROLLER_ROLE` | status `Requested`; `needsController`; caller ≠ `requestedBy`; caller ≠ `treasurerApproval` | `Approved` once both approvals are present (in either order) |
| `rejectPayment(paymentId, reasonHash)` | `TREASURER_ROLE` or `CONTROLLER_ROLE` (status `Requested`); `BANK_ROLE` (status `Requested` or `Approved`) | caller ≠ `requestedBy`; `reasonHash ≠ 0` | `Rejected` (frees the order for a new request) |
| `settlePayment(paymentId, bankReferenceHash)` | `BANK_ROLE` **only** | status `Approved`; `bankReferenceHash ≠ 0` | `Settled` (final) |
| `getPayment(paymentId)` → `Payment` | anyone (view) | — | — |

- **Events:** `PaymentRequested(paymentId, orderId, supplier, amount, requestedBy)`, `PaymentApproved(paymentId, approver, role)`, `PaymentFullyApproved(paymentId)`, `PaymentRejected(paymentId, by, reasonHash)`, `PaymentSettled(paymentId, bankReferenceHash)`.
- **Errors:** `MissingRole(role, account)`, `OrderNotPayable(orderId)`, `PaymentAlreadyExists(orderId, paymentId)`, `RequesterCannotApprove()`, `ControllerMustDifferFromTreasurer()`, `AlreadyApproved()`, `ControllerNotRequired()`, `UnauthorizedRejecter(account)`, `InvalidPaymentStatus(current)`, `InvalidInput()`, `PaymentNotFound()`.

### 3.4 Rule → enforcement map

Each row gets at least one negative test.

| Business rule (Part 2) | Where it is enforced |
|---|---|
| Only bank-approved suppliers receive orders | `createOrder` checks `SUPPLIER_ROLE`; only `BANK_ROLE` can grant it |
| Delivery co-signed by the **designated** beneficiary representative | `confirmDelivery` / `disputeDelivery`: `msg.sender == order.beneficiaryRep` |
| Disputed evidence is decided by the independent controller | `resolveDispute`: `CONTROLLER_ROLE` only |
| Invoice verified (or rejected with a reason) by the NGO finance officer | `verifyInvoice` / `rejectInvoice`: `NGO_FINANCE_ROLE`, after delivery |
| Pay only after delivery confirmed and invoice verified | `requestPayment` → `procurement.isPayable` |
| The requester cannot approve | `approveAs*` and `rejectPayment`: `msg.sender != requestedBy` |
| Strictly above 1,000 TND the controller must also approve | `needsController`; `Approved` only when both approvals are present |
| Controller ≠ treasurer on the same payment | `approveAsController` / `approveAsTreasurer` cross-check |
| One payment per order | `activePaymentOf[orderId]` |
| The amount cannot be changed | copied from `totalAmount`; no amount parameter |
| Only the bank settles, with a bank reference | `settlePayment`: `BANK_ROLE` + `bankReferenceHash ≠ 0` |
| A suspended supplier is not paid (Part 1 §6, Part 2 §2.4) — *v2* | `requestPayment` and `settlePayment` re-check `SUPPLIER_ROLE` |
| Suppliers, beneficiary representatives and auditors are independent — *v2* | `AmenaRoles`: these roles cannot be combined with any other role |

### 3.6 Security hardening (contracts v2, after the audit)

The audit of v1 ([AUDIT.md](AUDIT.md)) led to these additional rules. They change no function signature.

| Rule | Contract / function | New error |
|---|---|---|
| A role check is repeated at every step, not only when the order is issued: a suspended supplier cannot submit a receipt or invoice, cannot have a payment requested, and cannot be paid; a revoked representative cannot confirm or dispute | `AmenaProcurement.submitDeliveryReceipt`, `submitInvoice`, `confirmDelivery`, `disputeDelivery`; `AmenaPayments.requestPayment`, `settlePayment` | `MissingRole` (procurement), `SupplierSuspended(supplier)` (payments) |
| **Independent roles are exclusive:** an account holding `SUPPLIER_ROLE`, `BENEFICIARY_REP_ROLE`, `AUDITOR_ROLE` or `ADMIN_ROLE` cannot hold any other role. This prevents a supplier confirming its own delivery, a finance officer ordering from himself, the bank approving itself as supplier, and the admin running a payment alone. NGO and bank roles may still be combined; the per-payment checks (requester ≠ approver, controller ≠ treasurer) still apply. | `AmenaRoles._grantRole` | `RoleConflict(role, existingRole, account)` |
| The last admin cannot be removed (revoke or renounce), so the network never loses its governance | `AmenaRoles._revokeRole` (keeps an `adminCount`) | `LastAdminCannotBeRemoved()` |
| No zero address in constructors or role grants; `admin ≠ bank` | all constructors, `AmenaRoles._grantRole` | `ZeroAddress()`, `RoleConflict` |
| `AmenaPayments` must use the same role registry as `AmenaProcurement` | `AmenaPayments` constructor | `RolesMismatch()` |

**Accepted (not fixed in the prototype):** there is no per-NGO scoping, so a finance officer or treasurer of NGO B can act on NGO A's orders. Fixing this needs an organization model on-chain (`orgOf[account]`, `order.ngo`). It is listed as future work and in AUDIT.md.

**Known limitation (AUD-13, accepted; contracts not changed):** an order can stay blocked if the designated beneficiary representative never confirms or disputes a submitted receipt. While the receipt is `Submitted`, `cancelOrder` reverts, `resolveDispute` accepts only `Disputed` receipts, and only `order.beneficiaryRep` (still holding `BENEFICIARY_REP_ROLE`) can act; no function reassigns the representative or ends the order by timeout. Only that order is blocked, not others. Checked on v2 with `scripts/check-aud13.ts` ([results/aud13-check.txt](results/aud13-check.txt)). Future work: a timeout after which the controller may resolve a `Submitted` receipt, or a governed reassignment of the representative. Found by Gemini in the AI cross-check ([LLMs_audit/](LLMs_audit/)).

### 3.5 State machines

```mermaid
stateDiagram-v2
    direction LR
    state "Purchase order" as PO {
        [*] --> Issued: createOrder (finance officer)
        Issued --> Accepted: acceptOrder (supplier)
        Issued --> Cancelled: cancelOrder
        Accepted --> Cancelled: cancelOrder
        Accepted --> Delivered: receipt Verified\n(rep co-signs, or controller accepts dispute)
    }
    state "Payment" as PAY {
        [*] --> Requested: requestPayment (order payable)
        Requested --> Approved: treasurer (+ controller if > 1,000 TND)
        Requested --> Rejected: treasurer / controller / bank
        Approved --> Rejected: bank
        Approved --> Settled: settlePayment (bank)
    }
```

Receipt evidence: `None → Submitted → Verified`, or `Submitted → Disputed → Verified | Rejected`, and `Rejected → Submitted` when the supplier resubmits.
Invoice evidence: `None → Submitted → Verified`, or `Submitted → Rejected → Submitted` when the supplier resubmits.

---

## 4. How the contracts interact

```mermaid
flowchart LR
    subgraph Users["Accounts (pseudonymous addresses)"]
        FO[NGO finance officer]
        TR[NGO treasurer]
        CT[Independent controller]
        SU[Supplier]
        BR[Beneficiary rep]
        BK[Partner bank]
        AD[Admin / governance]
    end

    subgraph Chain["Smart contracts"]
        R[AmenaRoles<br/>who may do what]
        P[AmenaProcurement<br/>orders, receipt, dispute, invoice]
        PAY[AmenaPayments<br/>request, approve, reject, settle]
    end

    AD -- grant / revoke roles --> R
    BK -- approve / suspend supplier --> R
    FO -- createOrder / cancelOrder / verifyInvoice / rejectInvoice --> P
    SU -- acceptOrder / submitDeliveryReceipt / submitInvoice --> P
    BR -- confirmDelivery / disputeDelivery --> P
    CT -- resolveDispute --> P
    FO -- requestPayment --> PAY
    TR -- approveAsTreasurer / reject --> PAY
    CT -- approveAsController / reject --> PAY
    BK -- settlePayment / reject --> PAY

    P -. hasRole .-> R
    PAY -. hasRole .-> R
    PAY -. isPayable / getOrder .-> P

    OFF[(Off-chain storage<br/>items list, receipts, invoices,<br/>bank statements)]
    OFF -. SHA-256 hash only .-> P
    OFF -. SHA-256 hash only .-> PAY
```

Dependencies point one way: `Payments → Procurement → Roles`, and `Payments → Roles`. Procurement knows nothing about payments. All cross-contract calls are `view` calls, so there is no re-entrancy surface.

---

## 5. Payment scenario: "pay a supplier only after verified delivery"

Example: a food parcel order worth **2,500 TND** (2,500,000 millimes). That is strictly above 1,000 TND, so the controller must co-sign. The diagram includes **one rejected attempt**: a payment request sent before the beneficiary representative has co-signed the delivery is reverted.

```mermaid
sequenceDiagram
    autonumber
    actor FO as NGO finance officer
    actor SU as Supplier
    actor BR as Beneficiary rep
    actor TR as NGO treasurer
    actor CT as Controller
    actor BK as Partner bank
    participant P as AmenaProcurement
    participant PAY as AmenaPayments
    participant R as AmenaRoles

    Note over BK,R: Before: bank approved the supplier (grantRole SUPPLIER_ROLE)
    FO->>P: createOrder(campaign, allocation, supplier, rep, 2_500_000, itemsHash)
    P->>R: hasRole checks (FO, supplier, rep)
    P-->>FO: OrderIssued(#1), status Issued
    SU->>P: acceptOrder(#1)
    P-->>SU: OrderAccepted, status Accepted
    SU->>P: submitDeliveryReceipt(#1, receiptHash)
    P-->>SU: DeliveryReceiptSubmitted

    rect rgb(255, 230, 230)
    Note over FO,PAY: Rejected attempt: delivery not yet co-signed
    FO->>PAY: requestPayment(#1)
    PAY->>P: isPayable(#1)?
    P-->>PAY: false (status Accepted, receipt Submitted)
    PAY-->>FO: revert OrderNotPayable(1), no state change
    end

    BR->>P: confirmDelivery(#1)
    P-->>BR: DeliveryConfirmed, status Delivered
    SU->>P: submitInvoice(#1, invoiceHash)
    FO->>P: verifyInvoice(#1)
    P-->>FO: InvoiceVerified

    FO->>PAY: requestPayment(#1)
    PAY->>P: isPayable(#1) / getOrder(#1)
    P-->>PAY: true, amount 2_500_000, supplier
    PAY-->>FO: PaymentRequested(#1), needsController = true

    TR->>PAY: approveAsTreasurer(#1)
    PAY-->>TR: PaymentApproved (still Requested: controller needed)
    CT->>PAY: approveAsController(#1)
    PAY-->>CT: PaymentApproved + PaymentFullyApproved, status Approved

    Note over BK: Real TND transfer made in the bank's own system (off-chain)
    BK->>PAY: settlePayment(#1, bankReferenceHash)
    PAY->>R: hasRole(BANK_ROLE, bank)
    PAY-->>BK: PaymentSettled, status Settled (final)
```

Other cases covered by tests but not drawn:
- The requester tries to approve their own payment.
- The treasurer tries to co-sign as controller on the same payment.
- A non-bank account tries to settle.
- A second payment is requested for the same order.
- A wrong supplier submits the receipt, or the wrong representative confirms.
- An order is placed with a supplier the bank has not approved (or has suspended).
- A disputed delivery is rejected and then resubmitted.
- The bank rejects an approved payment.
- Threshold edges: exactly 1,000.000 TND is approved by the treasurer alone; 1,000.001 TND needs the controller.

---

## 6. Design justifications

### 6.1 Why federated (consortium), permissioned

This follows the three types of blockchain in Chapter 2, Part 2 §4, and the use-case test in Chapter 4 (Blockchain Application Design).

- **Not public:** participants must be identified and accountable, personal data must be protected, and payments go through a bank, not a cryptocurrency. Public chains also have crypto fees and probabilistic finality.
- **Not private:** if one organization (the bank or one NGO) ran the whole ledger, it could rewrite or hide records. That brings back the trust problem we are trying to solve.
- **Federated:** independent members (NGO A, NGO B, bank, regulator) share control and **check each other**. Identities are known, finality is fast and costs are low. This is the "shared, replicated, permissioned ledger" model of Chapter 1, with consensus, provenance, immutability and finality.

### 6.2 Phase 2 framework study: why Hyperledger Besu + QBFT as the target

| Criterion | **Besu + QBFT** | Hyperledger Fabric (Part 2 choice) | Hedera | Ethereum mainnet |
|---|---|---|---|---|
| Permissioned consortium | Yes (node and account allowlists) | Yes (MSP, channels) | Public network governed by Hedera's council, not by our members | No |
| Tolerates a **dishonest** member (Part 2 requirement) | **Yes**: BFT, *n = 3f+1* | The orderers in Ch. 5 are Solo/Kafka, which only tolerate crashes; BFT ordering exists only in recent Fabric releases | aBFT, but we would not run the nodes | PoS, public |
| Finality | Immediate (no forks) | Immediate | Immediate | Probabilistic, then economic finality after about 13 min |
| Fees | None (`min-gas-price=0`) | None | HBAR per transaction | ETH gas |
| Smart contract language | Solidity (EVM) | Go / Java / JS chaincode | Solidity (EVM) | Solidity |
| Local test tools | Hardhat; the same bytecode runs on Besu | Fabric test network (Docker, heavier) | Local node or testnet | Hardhat |
| Team skills | Solidity | New stack | Medium | Solidity |

- **Validator layout:** the 4 organizations of Part 2 (NGO A, NGO B, bank, regulator) each run one validator. With *n = 4*, the network tolerates *f = 1* dishonest validator, and a block needs 3 commit signatures. A new NGO is added as a validator through a QBFT vote.
- **Why BFT matters:** Part 2 changed the design from Raft to BFT because the threat model includes a **dishonest member**, for example an NGO colluding with a supplier (Part 1 §7.2). Crash fault tolerance (Raft or Kafka) is not enough for that.
- **Mapping to the course:** Fabric's *endorse → order → validate* flow (Ch. 5) corresponds to Besu's *sign tx → QBFT propose / prepare / commit → every validator executes and commits*. Fabric endorsement policies, such as `AND('NGO.member','Bank.member')`, become role and approval checks inside the contracts.

### 6.3 Why Hardhat for the prototype

- It is a local EVM that runs the **same Solidity bytecode** as Besu, so the prototype contracts are the target contracts.
- It includes the test tools we need (ethers + Mocha/Chai), `solidity-coverage`, and a gas reporter. These give us the measurable KPIs.
- It runs in seconds with no infrastructure, which suits a 4-person team with one day to build.
- **Limitation, stated in the report:** Hardhat has no real consensus and mines instantly. **Latency and throughput on Hardhat do not describe Besu/QBFT.** Consensus figures come only from the Besu network (§6.4).

### 6.4 Why a local Besu QBFT network as well (added 6 Dec 2026)

- Hardhat alone cannot show the property that justifies a federated design: **no single organisation produces the blocks**, and the ledger keeps working when one member is down.
- `besu/` runs **4 Besu validators** (NGO A, NGO B, partner bank, regulator) with QBFT in Docker. Genesis and node keys are generated with `besu operator generate-blockchain-config`; only the 4 validator enodes are allowlisted; gas price is 0; JSON-RPC is exposed on NGO A only (`127.0.0.1:8545`).
- The **same contracts** are deployed with the same `deploy.ts` and `demo.ts` (`--network besu`). Measured on this network: confirmation time, proposer rotation, validators, and fault tolerance (1 of 4 stopped → still commits; 2 of 4 stopped → blocks stop; restart → recovers). Results: [results/besu-kpis.md](results/besu-kpis.md).
- **Limits:** all 4 nodes are on one machine (no inter-site latency); only crash faults were tested, not a Byzantine validator; small samples.

---

## 7. Repository structure

```
amena-chain/
├── CLAUDE.md                 # fixed decisions + working rules
├── README.md                 # what AMENA is, setup, run tests, run demo
├── TEAM.md                   # members, roles, contributions
├── package.json              # pinned versions
├── hardhat.config.ts         # Solidity version fixed here
├── tsconfig.json
├── .gitignore
├── contracts/
│   ├── AmenaRoles.sol
│   ├── AmenaProcurement.sol
│   └── AmenaPayments.sol
├── test/
│   ├── fixtures.ts           # shared deployment + role setup
│   ├── AmenaRoles.test.ts
│   ├── AmenaProcurement.test.ts
│   ├── AmenaPayments.test.ts
│   ├── scenario.test.ts      # full §5 scenario end to end
│   ├── security.test.ts      # 33 unauthorized operations (KPI, run on v1 and v2)
│   └── hardening.test.ts     # v2 audit fixes, exact errors
├── scripts/
│   ├── deploy.ts             # deploy + grant demo roles
│   ├── demo.ts               # runs the §5 scenario step by step (live demo; Hardhat or Besu)
│   ├── measure.ts            # KPI measurement on Hardhat: gas per step, tx count, local timing
│   ├── besu-measure.ts       # Besu: validators, block period, confirmation time (20 seq. + burst of 20)
│   ├── besu-probe.ts         # Besu: status / watch / send / recover, used by besu/fault-test.sh
│   └── lib/chain.ts          # receipt polling, validator labels, proposer of a block
├── besu/
│   ├── qbftConfigFile.json   # QBFT genesis input (chainId 2026, 2 s blocks, prefunded demo accounts)
│   ├── config.toml           # shared node settings (gas price 0, no discovery, node allowlist)
│   ├── docker-compose.yml    # 4 validators; RPC on NGO A only (127.0.0.1:8545)
│   ├── start.sh / stop.sh    # generate keys + genesis, start / stop the network (Git Bash)
│   ├── fault-test.sh         # stop 1, then 2 validators, restart; logs to docs/results/
│   └── generated/            # keys, genesis, allowlist (created by start.sh, NOT committed)
└── docs/
    ├── ARCHITECTURE.md       # this file
    ├── BESU.md               # how to run the federated Besu QBFT network
    ├── AUDIT.md              # security review of v1, fixes in v2
    ├── results/              # raw outputs: tests-v1/v2, demo (Hardhat + Besu), gas report, kpis.md, besu-kpis.md
    ├── assignment.txt        # assignment text (3 phases, deliverables)
    ├── Part1_Blockchain_Project_Revised_Ideation.pdf
    ├── Part2_Project_Definition.pdf
    └── report/               # report.md (source), build.js (-> AMENA_Report.docx + .pdf), diagrams/
```

---

## 8. Step-by-step plan

| # | Step | Owner | Done when |
|---|---|---|---|
| 0 | ~~Approve design; move PDFs; choose report format (Word)~~ | Roua (all) | Done 5 Dec |
| 1 | Set up Hardhat project, OpenZeppelin, pin versions, `.gitignore` (Node 26 kept) | Claude + Koussay | `npx hardhat compile` succeeds |
| 2 | Write `AmenaRoles`, then `AmenaProcurement`, then `AmenaPayments`, exactly as in §3 | Claude, reviewed by Koussay | Compiles with no warnings |
| 3 | Unit tests: happy path + **at least one negative test per row of §3.4** + the cases listed under §5 | Claude + Koussay | `npx hardhat test` all green (real output saved) |
| 4 | `scenario.test.ts` + `scripts/demo.ts` reproducing §5, including the reverted attempt | Claude + Rooya | Demo runs from a clean clone |
| 5 | Measure KPIs: gas per function, gas per full flow, line and branch coverage, rules covered by tests, tx count per payment | Ghayth (Claude runs the tools) | Raw output in `docs/results/` |
| 6 | README (setup, test, demo) + TEAM.md | Claude + Roua | A teammate follows the README successfully |
| 7 | ~~Report (Word):~~ Phase 1 design (§1–2, §6.1), Phase 2 framework study + implementation (§3–5, §6.2–6.3, changes since Part 2), Phase 3 KPIs + results + limitations; export to PDF | Roua (Claude drafts) | Done 6 Dec: `docs/report/`; AI cross-check (Ghayth, `docs/LLMs_audit/`) added 6 Dec |
| 7b | ~~Federated deployment: 4-validator Besu QBFT network in Docker, same contracts deployed, Besu KPIs and fault test~~ | Claude (Koussay re-runs) | Done 6 Dec: `docs/results/besu-kpis.md` |
| 8 | Push to GitHub (`RouaSmida/amena-chain`), final consistency check across code, README and report | Roua | Tag `v1.0-submission` |

**Proposed KPIs (Phase 3).** Only measured values will be reported:
- **Correctness:** % of business rules in §3.4 with a passing negative test (target 100%); number of tests passing.
- **Coverage:** line and branch coverage of the 3 contracts (`solidity-coverage`).
- **Cost:** gas per function, and per full flow at or below 1,000 TND vs above 1,000 TND. On Besu this is the computing cost, not money.
- **Process:** on-chain transactions from order to settlement. As designed in §3: 10 above 1,000 TND, 9 at or below. To be confirmed by the scenario test.
- **Consensus (Besu QBFT, local 4-node network):** confirmation time (average and median), validators and proposer rotation, block period, fault tolerance (1 and 2 validators stopped, recovery time).
- **Not measured:** latency between organisations on separate sites, maximum throughput, behaviour under a Byzantine (dishonest) validator. Stated as future work.

**Known limitations.**
- The blockchain proves who *claimed* what and when. It does not by itself prove that the goods were delivered. AMENA reduces this risk with independent confirmations (supplier receipt + designated beneficiary representative, controller decision on disputes, bank settlement, auditor sampling), as in Part 1 §10. It does not remove the risk.
- Campaign suspension, budget allocations and the audit attestation are design only.
- In the prototype, one admin account stands in for governance.
