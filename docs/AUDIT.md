# AMENA — Security audit of the smart contracts

**Scope:** `contracts/AmenaRoles.sol`, `contracts/AmenaProcurement.sol`, `contracts/AmenaPayments.sol` (and the shared `AmenaRoleIds.sol`).
**Audited version:** v1, git tag `v1-before-audit`. **Fixed version:** v2, git tag `v2-after-audit`.
**Method:** a manual review of every function against the checklist below and against the rules in [ARCHITECTURE.md](ARCHITECTURE.md) §3.4. Each finding was then **reproduced as an attack test** (`test/security.test.ts`, cases `A01`–`A10`) and run against v1 *before* any fix. The fixes were then checked with the same tests on v2, plus exact-error tests in `test/hardening.test.ts`.
**Checklist:** access control · state checks · input validation · reentrancy · integer / amount handling · event coverage · front-running · denial of service · admin / role risks.

**Severity scale** (impact × likelihood in a permissioned consortium):
- **High:** money can go to the wrong party, or a core business rule can be bypassed by one insider.
- **Medium:** a rule can be bypassed by a privileged account, or governance can be lost.
- **Low:** misconfiguration, or a weakness with no direct loss.
- **Info:** checked; no issue, or a recommendation only.

Raw evidence:
- [results/security-v1.txt](results/security-v1.txt): attack suite on v1, 23 rejected / **10 succeeded**.
- [results/security-v2.txt](results/security-v2.txt): attack suite on v2.
- [results/tests-v1.txt](results/tests-v1.txt) and [results/tests-v2.txt](results/tests-v2.txt): full test runs.

---

## Findings

The four last columns compare our own audit with the AI tools cross-check by Ghayth Hajji ([LLMs_audit/](LLMs_audit/), scores in [files_findings_LLMs.csv](LLMs_audit/files_findings_LLMs.csv)). `yes` = found the issue (for AUD-10, 11, 12 and 14: checked the area and correctly reported no issue); `no` = missed it. "weak" marks a borderline match counted as found in the CSV.

| ID | Issue | Category | Severity | Location (v1) | Fix (v2) | Status | Evidence | Our audit | ChatGPT | Gemini | Copilot |
|---|---|---|---|---|---|---|---|---|---|---|---|
| AUD-01 | **A suspended supplier can still be paid.** The supplier role is only checked in `createOrder` and `acceptOrder`. If the bank suspends a supplier after a sanction hit, the order can still be delivered, invoiced, requested, approved and **settled**. | Access control / state | **High** | `AmenaPayments.requestPayment`, `settlePayment`; `AmenaProcurement.submitDeliveryReceipt`, `submitInvoice` | Re-check `SUPPLIER_ROLE` at every supplier step. `requestPayment` and `settlePayment` revert with `SupplierSuspended(supplier)`; the bank can still `rejectPayment`. | Fixed | A01–A04 succeed on v1, rejected on v2; 2 step-3 tests fail on v1 | yes | yes | yes | yes |
| AUD-02 | **Independent roles can be combined, which allows self-dealing.** (a) The bank administers `SUPPLIER_ROLE` and can approve **itself** as supplier. (b) An account can be both supplier and beneficiary representative and **confirm its own delivery**. (c) A finance officer approved as supplier can **issue an order to himself** and verify his own invoice. This defeats the "independent confirmation" principle (Part 1 §7.2, collusion NGO–supplier). | Admin / role risks | **High** | `AmenaRoles` (no conflict check on `grantRole`); `AmenaProcurement.createOrder` | `SUPPLIER_ROLE`, `BENEFICIARY_REP_ROLE`, `AUDITOR_ROLE` and `ADMIN_ROLE` are **exclusive**: an account holding one cannot hold any other role (`RoleConflict`). NGO and bank roles may still be combined; the per-payment checks still apply. | Fixed | A06–A08 succeed on v1, rejected on v2 | yes | yes | yes (weak) | yes |
| AUD-03 | **A revoked beneficiary representative can still confirm or dispute** an order where they were designated, because only `msg.sender == order.beneficiaryRep` is checked. | Access control | Medium | `AmenaProcurement.confirmDelivery`, `disputeDelivery` | Also require `BENEFICIARY_REP_ROLE` (`MissingRole`). | Fixed | A05 succeeds on v1, rejected on v2 | yes | yes | yes | yes |
| AUD-04 | **The admin can grant itself operational roles** (bank, treasurer, controller, finance officer), so a single compromised admin key can run a payment flow and approve suppliers. | Admin / role risks | Medium | `AmenaRoles` (`grantRole`) | `ADMIN_ROLE` is exclusive (part of the AUD-02 fix). **Residual risk:** the admin can still grant roles to *other* accounts it controls. In the target design `ADMIN_ROLE` is held by a governance multisig of the members, not by one key. | Fixed (residual risk documented) | A09 succeeds on v1, rejected on v2 | yes | yes | no | yes (weak) |
| AUD-05 | **Governance can be lost for good.** The last admin can `renounceRole` (or be revoked). After that nobody can suspend a compromised NGO account, add a member or rotate keys. | Admin / role risks | Medium | `AmenaRoles` (OpenZeppelin `renounceRole` / `revokeRole`) | `adminCount` is tracked; removing the last admin reverts with `LastAdminCannotBeRemoved()`. | Fixed | A10 succeeds on v1, rejected on v2 | yes | no | no | no |
| AUD-06 | **Zero addresses accepted.** Constructors accept `address(0)` for the role registry, procurement contract, admin or bank, which gives a dead deployment or a network with no admin. `grantRole` to `address(0)` is accepted. `admin == bank` is accepted. | Input validation | Low | All 3 constructors; `AmenaRoles.grantRole` | `ZeroAddress()` in every constructor and in `_grantRole`; `admin == bank` reverts with `RoleConflict`. | Fixed | 3 step-3 tests fail on v1, pass on v2 | yes | yes | yes | yes |
| AUD-07 | **Inconsistent wiring possible.** `AmenaPayments` can be deployed with a procurement contract that uses a *different* role registry, so payments and procurement would apply different permissions. | Input validation / configuration | Low | `AmenaPayments` constructor | Constructor checks `procurement.roles() == roles` (`RolesMismatch()`). | Fixed | `hardening.test.ts` | yes | no | no | yes |
| AUD-08 | **No per-NGO scoping.** Any finance officer or treasurer of NGO B can cancel, verify invoices of, or approve payments for NGO A's orders. | Access control | Medium | `AmenaProcurement`, `AmenaPayments` (all NGO-role functions) | **Not fixed in the prototype**: it needs an organization model on-chain (`orgOf[account]`, `order.ngo`) and changes the function signatures. Mitigation: off-chain monitoring of cross-NGO actions (all are in the events), and auditor review. Listed as future work. | Accepted | — | yes | no | no | no |
| AUD-09 | Document hashes of low-entropy content (for example a short rejection reason) could be **guessed** by hashing candidate texts, which would reveal off-chain content. | Privacy | Low | All `bytes32` hash parameters (off-chain practice) | **Process fix, not code:** the off-chain application must hash `document ‖ random salt` and keep the salt with the document. Stated in the README and report. | Accepted (off-chain) | — | yes | no | no | no |
| AUD-10 | Reentrancy | Reentrancy | Info | — | No ETH or token transfer. The only external calls are `view` calls (`hasRole`, `isPayable`, `getOrder`, `roles()`) to `immutable` AMENA contracts. No callback into untrusted code. No action needed. | No issue | — | yes | yes | yes | yes |
| AUD-11 | Integer / amount handling | Integer / amounts | Info | — | Solidity 0.8 checked arithmetic. Amounts are integer millimes. The only arithmetic is the `++` counters (and `adminCount` in v2). The payment amount is **copied** from the order (no user input). The threshold is strict (`> 1_000_000`), tested at 1,000.000 and 1,000.001 TND. The `uint64(block.timestamp)` cast is safe. No action needed. | No issue | threshold tests | yes | yes | yes | yes |
| AUD-12 | Front-running / transaction ordering | Front-running | Info | — | Every state change is role-gated, and there is nothing to extract (no price, no auction, no transfer of value on-chain). Races such as bank `rejectPayment` vs `settlePayment`, or rep `confirmDelivery` vs `disputeDelivery`, are resolved by the status checks: the second transaction reverts. On Besu, validators see pending transactions, but these contain only hashes and amounts (see AUD-09). No action needed. | No issue | — | yes | yes | yes | no |
| AUD-13 | **An order can stay blocked if the representative never acts on a submitted receipt** (liveness). While `receiptStatus == Submitted`, `cancelOrder` reverts, `resolveDispute` accepts only `Disputed`, and only the designated `beneficiaryRep` (still holding the role) can confirm or dispute. No function reassigns the representative or ends the order by timeout. Only that order is blocked; there are no loops over user data and other orders are independent. *Our first review checked denial of service and marked it "no issue": it missed this case, which Gemini reported in the AI cross-check.* | Denial of service / liveness | Low | `AmenaProcurement.cancelOrder`, `confirmDelivery`, `disputeDelivery`, `resolveDispute` | **Not fixed (known limitation; contracts not changed).** Future work: a timeout after which the controller may resolve a `Submitted` receipt, or a governed reassignment of the representative. Operational mitigation: the NGO follows up open receipts off-chain. | Accepted (known limitation) | v2 still affected: [results/aud13-check.txt](results/aud13-check.txt) (`scripts/check-aud13.ts`) | no | no | yes (side remark) | no |
| AUD-14 | Event coverage | Events | Info | — | Every state-changing function emits an event (10 in procurement, 5 in payments, plus OpenZeppelin `RoleGranted` / `RoleRevoked` / `RoleAdminChanged`), so the audit trail is complete. Recommendation (future): add a decision-reason hash to `DisputeResolved`. | No issue | — | yes | yes | no | yes |

**Summary:** 2 High, 4 Medium, 4 Low, 4 Info. 7 findings fixed in v2 (AUD-01 to AUD-07). 3 accepted: AUD-08 and AUD-09 with mitigation, AUD-13 as a known limitation. 4 checks with no issue (AUD-10, AUD-11, AUD-12, AUD-14).
*Change on 6 Dec 2026:* AUD-13 was "Info, no issue" until the AI cross-check; it is now Low, accepted (see above). The 33 attack cases and their results are unchanged.

---

## Cross-check with AI tools (ChatGPT, Gemini, Copilot)

Analysis by **Ghayth Hajji**: [docs/LLMs_audit/](LLMs_audit/). It contains the raw answers ([ChatGPT](LLMs_audit/results_audit-chatgpt.md), [Gemini](LLMs_audit/results_audit-gemini.md), [Copilot](LLMs_audit/results_audit-copilot.md)), the comparison and scores ([files_findings_LLMs.csv](LLMs_audit/files_findings_LLMs.csv)) and his [conclusion](LLMs_audit/conclusion.md). Each tool got the prompt below and the v1 contracts. Our own audit is counted as a fourth "tool".

| | Real issues found (AUD-01–09, AUD-13; 10 in total) | No-issue areas correctly cleared (AUD-10, 11, 12, 14) | Real extra findings | False alarms | Over-rated extras |
|---|---|---|---|---|---|
| **Our audit** | **9 / 10** (missed AUD-13); AUD-01–07 covered by attack, unit or hardening tests | 4 / 4 | — | 0 | — |
| ChatGPT | 5 / 10 | 4 / 4 | 5 | 0 | 1 |
| Gemini | 5 / 10 (including AUD-13) | 3 / 4 | 2 | 1 | 0 |
| Copilot | 6 / 10 | 3 / 4 | 3 | 0 | 2 |

- **Together** the three tools found 7 of the 10 real issues. **None** found AUD-05 (last-admin lockout), AUD-08 (NGO scoping) or AUD-09 (hash salting).
- **Unique catches:** Copilot alone found AUD-07 (role-registry mismatch) and the non-unique bank reference hash; Gemini alone found AUD-13; ChatGPT alone noted that `AUDITOR_ROLE` is never used, and gave the fullest coverage of admin risk (AUD-04).
- **Weaknesses:** Gemini had one false alarm (approver roles "not re-checked") and under-rated AUD-01 and AUD-03; Copilot skipped front-running and over-rated two design notes; ChatGPT over-rated "different addresses are not different people" as High.
- **Useful extras not in our list** (not fixed, noted for future work): unique bank reference hash, the unused `AUDITOR_ROLE`, `beneficiaryRep` and `issuedBy` in `OrderIssued`, and stating the retry-after-rejection rule explicitly.
- **Takeaway (Ghayth):** the tools are a cheap cross-check that reaches different angles, not a substitute for a tested, project-specific review.

---

## Prompt for the cross-check with ChatGPT, Gemini and Copilot

Paste the prompt below, then paste the **v1** contract files, exactly as tagged. To print them:

```
git show v1-before-audit:contracts/AmenaRoleIds.sol
git show v1-before-audit:contracts/AmenaRoles.sol
git show v1-before-audit:contracts/AmenaProcurement.sol
git show v1-before-audit:contracts/AmenaPayments.sol
```

Use a new chat for each tool and do not tell the tool about our findings. The answers are saved in [docs/LLMs_audit/](LLMs_audit/).

```text
You are a smart-contract security auditor. Audit the Solidity contracts below (Solidity 0.8.28,
OpenZeppelin 5.6.1 AccessControl). They will run on a permissioned Hyperledger Besu network with
QBFT consensus; gas is free and only approved accounts can send transactions.

Business context: AMENA traces charity donations in Tunisia. No cryptocurrency moves on-chain:
the partner bank makes the real transfer in TND and records it on-chain. Amounts are integers in
millimes (1 TND = 1,000 millimes). Documents are stored off-chain; only their SHA-256 hash is
on-chain. The scenario is "pay a supplier only after verified delivery":
- An NGO finance officer issues a purchase order to a supplier approved by the bank, and names
  the beneficiary representative who must co-sign the delivery.
- The supplier accepts, submits the delivery receipt hash; the designated representative confirms
  (or disputes it; the independent controller then accepts or rejects the receipt).
- The supplier submits the invoice hash; the finance officer verifies or rejects it.
- The finance officer requests payment (only if delivered and invoice verified); the amount is
  copied from the order. The NGO treasurer approves; strictly above 1,000 TND the independent
  controller must also approve and must be a different person from the treasurer. The requester
  cannot approve. One payment per order. Only the bank settles, recording a bank reference hash.
- The bank approves and suspends suppliers (it administers SUPPLIER_ROLE). Suppliers,
  beneficiary representatives and auditors are meant to be independent of the NGO and the bank.

Check at least: access control, state-machine checks, input validation, reentrancy,
integer/amount handling, event coverage, front-running/transaction ordering, denial of service,
admin and role-management risks, and any way a single insider or two colluding insiders could get
a supplier paid without a genuine, independently confirmed delivery.

Answer with a Markdown table with the columns:
ID | Issue | Severity (High/Medium/Low/Info) | Location (contract.function) | Exploit scenario | Recommended fix
Then list anything you checked and found safe. Do not invent issues: if you are unsure, say so.

[PASTE THE FOUR CONTRACT FILES HERE]
```
