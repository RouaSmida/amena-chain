# AMENA — KPI results (Phase 3)

All figures below come from commands that were run on 5 Dec 2026 (UTC). The raw output of each one is in this folder.
- **Machine:** Windows 11, Node v26.14.0, Hardhat 2.30.0, solc 0.8.28 (optimizer 200 runs, EVM `paris`).
- **v1** = git tag `v1-before-audit`. **v2** = git tag `v2-after-audit` (see [../AUDIT.md](../AUDIT.md)).
- **Two environments, never mixed:**
  - **Part A (sections 1–5): local Hardhat network.** Tests, security, gas, coverage. No consensus.
  - **Part B (section 6): 4-validator Hyperledger Besu QBFT network** in Docker on the same laptop. Consensus, confirmation time and fault tolerance. Full details: [besu-kpis.md](besu-kpis.md).

## Summary

| KPI | v1 (before audit) | v2 (after audit) | Source |
|---|---|---|---|
| Test pass rate, same 76 tests (step-3 unit + scenario suite) | **71 / 76 = 93.4 %** | **76 / 76 = 100 %** | [tests-v1.txt](tests-v1.txt), [tests-v2.txt](tests-v2.txt) |
| Test pass rate, full v2 suite (127 tests) | not meaningful on v1 (see note 1) | **127 / 127 = 100 %** | [tests-v2.txt](tests-v2.txt) |
| Unauthorized-operation rejection rate (33 forbidden operations) | **23 / 33 = 69.7 %** | **33 / 33 = 100 %** | [security-v1.txt](security-v1.txt), [security-v2.txt](security-v2.txt) |
| Transactions per scenario, payment > 1,000 TND | 10 | 10 | `scenario.test.ts`, [measure-v1.txt](measure-v1.txt), [measure-v2.txt](measure-v2.txt) |
| Transactions per scenario, payment ≤ 1,000 TND | 9 | 9 | same |
| Gas, full scenario 2,500 TND (fresh deployment) | 929,391 | 955,337 (+25,946, **+2.79 %**) | [measure-v1.txt](measure-v1.txt), [measure-v2.txt](measure-v2.txt) |
| Gas, full scenario 800 TND | 831,628 | 857,552 (+25,924, **+3.12 %**) | same |
| Gas, full scenario 2,500 TND (steady state, 22nd order) | 895,191 | 921,137 (+25,946, **+2.90 %**) | same |
| Code coverage (v2, full suite) | — | statements 100 %, branches 97.5 %, functions 100 %, lines 100 % | [coverage-v2.txt](coverage-v2.txt) |
| Local confirmation time, **Hardhat automine**, JSON-RPC to local node (200 tx) | — | median 13.7 ms, mean 14.6 ms, p95 21.6 ms (min 7.5, max 31.9) | [measure-v2-localhost.txt](measure-v2-localhost.txt) |
| Local confirmation time, **Hardhat automine**, in-process network (200 tx) | — | median 1.1 ms, mean 1.2 ms, p95 2.3 ms (min 0.7, max 5.2) | [measure-v2.txt](measure-v2.txt) |

**Part B: Besu QBFT network (v2 contracts, 4 validators on one laptop)**

| KPI | Value (v2) | Source |
|---|---|---|
| Validators (`qbft_getValidatorsByBlockNumber`) | 4: NGO A, NGO B, partner bank, regulator | [besu-measure.txt](besu-measure.txt) |
| Observed block period | 2.00 s | same |
| Confirmation time, demo scenario (10 tx) | median 1,974 ms, mean 1,861 ms (min 673, max 2,074) | [demo-besu-output.txt](demo-besu-output.txt) |
| Confirmation time, 20 tx sent one after the other | median 1,981 ms, mean 1,970 ms, p95 2,069 ms (min 1,528) | [besu-measure.txt](besu-measure.txt) |
| Burst of 20 tx | all in 1 block, all confirmed after 2,153 ms; per tx median 1,721 ms, mean 1,727 ms | same |
| Gas, full 2,500 TND scenario on Besu | 955,337 (identical to Hardhat) | [demo-besu-output.txt](demo-besu-output.txt) |
| 1 of 4 validators stopped | blocks continue; 5/5 tx committed | [besu-fault-tolerance.txt](besu-fault-tolerance.txt) |
| 2 of 4 validators stopped | block production stops; tx stays pending | same |
| Both restarted | blocks resume after 67.7 s; pending tx committed | same |

## 1. Test pass rate

**v1, against the 76 step-3 tests** (written from ARCHITECTURE.md and Part 1/2 before the audit): 71 passed, 5 failed. Each failure is a real gap in v1:
- A supplier suspended after delivery can still have a payment **requested** (1 test) and **settled** (1 test). This breaks Part 1 §6 and Part 2 §2.4.
- A zero address is accepted when deploying `AmenaRoles`, `AmenaProcurement` and `AmenaPayments` (3 tests).

**v2:** the same 76 tests pass (76/76). The full v2 suite also passes, 127/127:
- the 76 step-3 tests, plus 1 test added on 6 Dec (see below);
- 33 unauthorized-operation cases;
- 17 hardening tests.

*Test added on 6 Dec 2026:* "a second delivery receipt while one is pending (Submitted) or disputed is rejected" (`AmenaProcurement.test.ts`). It passes on v2, and it also passes on v1 (run with `--grep`, v1 contracts checked out temporarily): v1 already enforced this rule, so the v1/v2 comparison above does not change. With this test, line coverage went from 99.44 % to 100 % and branch coverage from 96.88 % to 97.5 %.

*Note 1.* We also tried running the full 126-test suite on v1. This is not a valid measurement. `hardening.test.ts` checks custom errors that only exist in v2, so on v1 the matcher fails before it has waited for the transaction. That transaction then most likely lands in the next test's state: test W17 passed when the attack suite ran alone but failed after the hardening tests. Because the result was contaminated, the file was not kept. The v1 figures above come only from runs where every test can execute correctly on v1.

## 2. Unauthorized-operation rejection rate

`test/security.test.ts` contains 33 operations that the AMENA rules forbid. A case passes when the contracts reject the operation (the transaction reverts). The same file was run against v1 and v2.

| Group | Cases | v1 rejected | v2 rejected |
|---|---|---|---|
| W: wrong role on each restricted function (and role administration) | 17 | 17 | 17 |
| B: business-rule bypass (before co-signature, before invoice verification, self-approval, missing controller, controller = treasurer, second payment) | 6 | 6 | 6 |
| A: attacks found in the audit (AUD-01 to AUD-05) | 10 | **0** | 10 |
| **Total** | **33** | **23 (69.7 %)** | **33 (100 %)** |

Read this as follows: v1 already enforced every rule written in the specification. The 10 attacks found during the audit, however, all succeeded on v1. They are:
- paying or progressing a suspended supplier;
- a revoked beneficiary representative confirming a delivery;
- the bank approving itself as supplier;
- a supplier acting as its own beneficiary representative;
- a finance officer acting as a supplier;
- the admin taking the bank role;
- the admin removing the last admin.

*Limitation:* the attack cases were written during the audit, after v1 was frozen. The v1 rate therefore measures how many of the *known* attacks v1 resisted. It is not an independent estimate of how many vulnerabilities remain.

## 3. Gas per function (hardhat-gas-reporter)

From [gas-report-v2.txt](gas-report-v2.txt) (v2, full 127-test suite, `REPORT_GAS=true`). Values are gas units. On Besu with `min-gas-price=0` this is a measure of computing cost, not money.

| Contract.function | Min | Max | Avg | Calls |
|---|---|---|---|---|
| AmenaProcurement.createOrder | 243,124 | 260,224 | 259,177 | 98 |
| AmenaProcurement.acceptOrder | — | — | 37,984 | 89 |
| AmenaProcurement.submitDeliveryReceipt | 46,134 | 80,182 | 79,777 | 84 |
| AmenaProcurement.confirmDelivery | — | — | 43,411 | 67 |
| AmenaProcurement.disputeDelivery | 39,201 | 39,213 | 39,211 | 7 |
| AmenaProcurement.resolveDispute | 36,668 | 41,726 | 40,040 | 3 |
| AmenaProcurement.submitInvoice | 44,189 | 61,137 | 60,859 | 61 |
| AmenaProcurement.verifyInvoice | — | — | 36,166 | 53 |
| AmenaProcurement.rejectInvoice | — | — | 37,059 | 2 |
| AmenaProcurement.cancelOrder | 38,555 | 38,718 | 38,596 | 4 |
| AmenaPayments.requestPayment | 210,132 | 247,132 | 235,695 | 46 |
| AmenaPayments.approveAsTreasurer | 60,371 | 81,650 | 74,477 | 27 |
| AmenaPayments.approveAsController | 43,250 | 64,817 | 56,190 | 5 |
| AmenaPayments.rejectPayment | 63,735 | 86,926 | 78,413 | 8 |
| AmenaPayments.settlePayment | — | — | 63,913 | 10 |
| AmenaRoles.grantRole | 29,656 | 74,400 | 68,224 | 23 |
| AmenaRoles.revokeRole | 29,650 | 29,662 | 29,652 | 15 |
| AmenaRoles.renounceRole | — | — | 30,280 | 1 |
| **Deployment** AmenaRoles / AmenaProcurement / AmenaPayments | | | 724,814 / 1,218,834 / 1,217,841 | |

**Gas per step of the scenario** (exact values from one run, [measure-v1.txt](measure-v1.txt) and [measure-v2.txt](measure-v2.txt), 2,500 TND, first order on a fresh deployment):

| Step | v1 | v2 | Δ | Why |
|---|---|---|---|---|
| createOrder | 260,088 | 260,224 | +136 | |
| acceptOrder | 37,919 | 37,984 | +65 | |
| submitDeliveryReceipt | 74,462 | 80,182 | +5,720 | AUD-01: supplier role re-checked |
| confirmDelivery | 37,685 | 43,411 | +5,726 | AUD-03: representative role re-checked |
| submitInvoice | 55,417 | 61,137 | +5,720 | AUD-01 |
| verifyInvoice | 36,107 | 36,166 | +59 | |
| requestPayment | 243,953 | 247,132 | +3,179 | AUD-01: supplier not suspended |
| approveAsTreasurer | 60,349 | 60,371 | +22 | |
| approveAsController | 64,795 | 64,817 | +22 | |
| settlePayment | 58,616 | 63,913 | +5,297 | AUD-01: supplier not suspended |
| **Total (10 tx)** | **929,391** | **955,337** | **+25,946 (+2.79 %)** | |

The security fixes cost about **+2.8 % to +3.1 % gas per payment flow**. Deployment of `AmenaRoles` grows from about 448k to 725k gas, because of the role-conflict and last-admin checks. `AmenaProcurement` deployment shrinks from about 1.38M to 1.22M gas, because v2 moved the repeated role checks into one helper function. The gas-reporter averages for v1 ([gas-report-v1.txt](gas-report-v1.txt)) and for v2 on the same 76 tests ([gas-report-v2-step3.txt](gas-report-v2-step3.txt)) are kept for reference. Their call mix differs slightly, because 5 tests that fail on v1 stop early, so the table above is the like-for-like comparison.

## 4. Transactions per scenario

The scenario test (`test/scenario.test.ts`) asserts the exact list of mined transactions, and it passes on v1 and v2. [measure-v2.txt](measure-v2.txt) and [demo-output.txt](demo-output.txt) give the same counts:

| Flow | Transactions (order → settlement) | Steps |
|---|---|---|
| Payment > 1,000 TND | **10** | createOrder, acceptOrder, submitDeliveryReceipt, confirmDelivery, submitInvoice, verifyInvoice, requestPayment, approveAsTreasurer, approveAsController, settlePayment |
| Payment ≤ 1,000 TND | **9** | same, without approveAsController |

These match the counts designed in ARCHITECTURE.md §8. The rejected request in the demo (before co-signature) is an extra transaction that is mined with status 0 and changes no state.

## 5. Local confirmation time (Hardhat automine; this is not consensus performance)

This is the wall-clock time from sending a transaction to receiving its receipt, measured over 20 repetitions of the 10-transaction flow (200 transactions) with `scripts/measure.ts`:

| Path | min | median | mean | p95 | max |
|---|---|---|---|---|---|
| JSON-RPC to `npx hardhat node` (as in the demo) | 7.5 ms | 13.7 ms | 14.6 ms | 21.6 ms | 31.9 ms |
| In-process Hardhat network | 0.7 ms | 1.1 ms | 1.2 ms | 2.3 ms | 5.2 ms |

The demo run itself (10 successful transactions) measured min 8.9 ms, mean 15.1 ms and max 20.7 ms ([demo-output.txt](demo-output.txt)).

**This is not a measure of blockchain performance.** Hardhat mines each transaction immediately in a single process, with no network, no validators and no consensus. On the target Besu network, a transaction is final once a QBFT block is committed by 3 of the 4 validators. Its latency depends on the configured block period and on the network, and it was measured on the local Besu QBFT network: see section 6.

## 6. Besu QBFT network (Part B)

Summary only; the full tables, commands and explanations are in [besu-kpis.md](besu-kpis.md).
- **Consensus confirmed from the nodes:** 4 validators, the same set from block 1. Proposer counts over blocks 1–99 were 24 / 25 / 25 / 24. Block period 2.00 s, gas price 0. Exactly the 4 validator enodes are allowlisted.
- **Confirmation time:** about 2 s, the block period. Sent one after the other, the median was 1,981 ms over 20 transactions; the demo median was 1,974 ms over 10 transactions.
- **Fault tolerance:**
  - with 1 of 4 validators stopped, transactions still committed; the slowest took 5,930 ms, because of one round change;
  - with 2 of 4 stopped, there were no new blocks;
  - after restarting both, blocks resumed after 67.7 s. Most of that delay was the QBFT round-change backoff, not the node restart, which took about 6.7 s.
- **Limits:** all 4 nodes run on one laptop; only crash faults were tested; samples are small.

## Known gaps

- **Branch coverage is 97.5 %, not 100 %.** Line coverage is 100 %. Four revert branches are never taken by a test:
  - `AmenaPayments.sol:115`: treasurer approves a payment that is no longer Requested;
  - `AmenaPayments.sol:131`: a second controller approval while the treasurer has not approved yet;
  - `AmenaProcurement.sol:184`: dispute when no receipt is pending;
  - `AmenaProcurement.sol:233`: invoice rejection when no invoice is pending.
  The second-receipt case (formerly line 159) is now covered.
- **Not measured:** maximum throughput and behaviour under load; latency between organisations on separate machines (the Besu network runs on one laptop); a Byzantine (dishonest) validator. Gas on Besu **was** checked: 955,337 for the full scenario, identical to Hardhat.
- **Cross-check of the audit with ChatGPT, Gemini and Copilot:** done by Ghayth Hajji on 6 Dec 2026 ([../LLMs_audit/](../LLMs_audit/), summary in [../AUDIT.md](../AUDIT.md)). It is a qualitative comparison, not a measurement: real issues found of 10, our audit 9, Copilot 6, ChatGPT 5, Gemini 5. It raised AUD-13, checked on v2 in [aud13-check.txt](aud13-check.txt).
