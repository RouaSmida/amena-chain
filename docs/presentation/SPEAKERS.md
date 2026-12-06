# AMENA – Accountable Multi-party Endorsement Network for Aid

*Every dinar, traced.* Pitch: speakers, slides and timing (25 minutes).

Deck: [AMENA_Presentation.pptx](AMENA_Presentation.pptx) (PDF: [AMENA_Presentation.pdf](AMENA_Presentation.pdf)), 24 slides. Every slide has speaker notes in PowerPoint (View → Notes). Each note starts with the speaker and the target time, and is written for that time, about 1 minute per slide.

| Order | Speaker | Slides | Target | Ends at |
|---|---|---|---|---|
| 1 | Roua Smida | 1–7: title, outline, problem, solution, why federated, how the 3 smart contracts work together, from business rule to smart contract check | 5 min | 5:00 |
| 2 | Koussay Ghanmi | 8–14: assets, contracts overview, AmenaRoles, AmenaProcurement, AmenaPayments, consensus, framework study | 6 min | 11:00 |
| 3 | Rooya Jelassi | 15–17: scenario walkthrough, live demo part 1 (deploy and run), live demo part 2 (stop one node) | 7 min | 18:00 |
| 4 | Ghayth Hajji | 18–24: audit method, findings v1 vs v2, AI tools comparison, KPIs Hardhat, KPIs Besu, limits, conclusion | 6 min | 24:00 |
| | | Margin | about 1 min | 25:00 |

Questions come after the talk ([QA.md](QA.md)).

**Rules for everyone**
- Use only the numbers on the slides. They all come from `docs/results/`.
- Say "4 validators in Docker **on one laptop**". Never say "multi-site", and never call 9.3 tx/s a throughput.
- Hardhat timings are never consensus performance.
- Watch the "Ends at" column. If you are more than 30 s late, shorten your last slide, not the demo.
- End with the handover sentence.

---

## 1. Roua Smida: slides 1–7 (5:00)

| Slide | Time | Talking points |
|---|---|---|
| 1 Title | 0:20 | Team AMENA: Roua, Ghayth, Koussay, Rooya. AMENA = Accountable Multi-party Endorsement Network for Aid; tagline "Every dinar, traced."; the name also comes from the Tunisian word "amena" (trust, safekeeping). A federated blockchain that traces charity donations in Tunisia. Called "Transparent Charity Donations" in Parts 1 and 2. |
| 2 Outline | 0:25 | The 3 phases of the assignment: design, development, evaluation. Who presents what (said aloud; no names or minutes on the slide). Questions at the end. |
| 3 Problem | 0:45 | Donors do not know whether the money reached the charity, was spent as promised, or bought goods that were delivered. Fake campaigns, diverted funds, fake invoices through collusion, weak reporting. The law (Decree-Law 2011-88, Organic Law 2004-63, AML duties on banks): money stays in the bank, personal data off the ledger. |
| 4 Solution | 0:50 | A shared ledger no single organisation controls. One sentence on the participants (members who run nodes: two NGOs, the bank, the regulator; the independent controller and auditor; app users: donors, suppliers, beneficiary representatives). Core rule: pay only after an independent representative co-signs the delivery and the invoice is verified; controller co-signs strictly above 1,000 TND; only the bank settles. No cryptocurrency, no personal data on-chain, every step signed. Oracle problem. |
| 5 Why federated | 0:40 | Public fails: anonymous participants, all data visible, crypto fees. Private fails: the operator can rewrite its own records. Federated: known members, 3 of 4 validators per block, no fees, immediate finality. Bridge: the rules are enforced by smart contracts. |
| 6 How the 3 smart contracts work together | 0:55 | AmenaProcurement (orders and evidence), AmenaPayments (payments), AmenaRoles (role registry). requestPayment reads `isPayable` and `getOrder` from AmenaProcurement; every restricted function calls `hasRole` on AmenaRoles. Calls go one way and are read-only (no reentrancy surface). Every state change emits an event: the audit trail. |
| 7 From business rule to smart contract check | 1:05 | Read the table: each rule, the function that checks it, and the error if broken: `OrderNotPayable`, `NotOrderBeneficiaryRep`, `RequesterCannotApprove`, `ControllerMustDifferFromTreasurer`, `PaymentAlreadyExists`, `MissingRole`, `SupplierSuspended`. A broken rule reverts the whole transaction; Rooya will show one live. *Handover:* "Koussay will now present the assets, each smart contract in detail, the consensus and the framework study." |

## 2. Koussay Ghanmi: slides 8–14 (6:00)

| Slide | Time | Talking points |
|---|---|---|
| 8 Assets | 0:45 | Only the fields needed to enforce the rules go on-chain. Implemented assets: the purchase order (with receipt and invoice evidence and their states), the payment (amount copied from the order) and the supplier (a role given by the bank). The other assets are design only. Amounts are in millimes. |
| 9 Contracts overview | 0:40 | 5 contracts in the design; 3 implemented (Solidity 0.8.28 + OpenZeppelin). Dependencies go one way, calls between contracts are read-only (no reentrancy surface), and an event is emitted on every state change. |
| 10 AmenaRoles | 0:45 | grant, revoke, renounce and hasRole. The bank is the admin of SUPPLIER_ROLE. v2 rules: exclusive roles (RoleConflict) and the last admin cannot be removed. Prototype: one deployer is the admin; target design: a multisig. |
| 11 AmenaProcurement | 0:55 | The order states. createOrder checks that the supplier is approved and records the named representative. Only that representative confirms or disputes; the controller resolves disputes. The invoice comes only after delivery. isPayable is what the payment contract reads. |
| 12 AmenaPayments | 0:55 | The payment states. requestPayment: the order must be payable, one active payment per order, and the amount is read from the order. The treasurer cannot be the requester. Above 1,000,000 millimes the controller must also approve, and must differ from the treasurer. A rejection frees the order. Only the bank settles, with a reference hash. v2 re-checks that the supplier is not suspended. |
| 13 Consensus | 0:50 | QBFT: proposers rotate; a block is final with 3 of 4, so there are no forks. n = 3f + 1 = 4, so f = 1, crash or dishonest. PoW and PoS need a token; Raft tolerates crashes only, but our threat model includes a dishonest member. |
| 14 Framework study | 0:50 | Part 2 chose Fabric. Comparison of 4 platforms: Besu + QBFT is the only one that meets all the constraints. Fabric is valid, but the Chapter 5 orderers tolerate crashes only and it means a new stack. Hedera and Ethereum are public and need a coin. Hardhat for tests, the same contracts on Besu. *Handover:* "Rooya will now walk through the scenario and run the live demo." |

## 3. Rooya Jelassi: slides 15–17 (7:00)

| Slide | Time | Talking points |
|---|---|---|
| 15 Scenario | 1:00 | 2,500 TND food order, so the controller is needed. Read the three phases left to right: order and delivery (steps 1–3), evidence checked (4–6), payment (7–10). The orange box: a payment requested before step 4 is rejected with `OrderNotPayable`, and nothing changes. In phase 3 the amount comes from the order, the controller must differ from the treasurer, and only the bank settles. 10 transactions (9 at or below 1,000 TND). |
| 16 Live demo 1/2 | 3:30 | Start the network, deploy, run the scenario. Point at step [4] REJECTED, the tx hashes, the blocks, the rotating proposer and the final Settled state. See [DEMO_SCRIPT.md](DEMO_SCRIPT.md) for the exact commands and words. |
| 17 Live demo 2/2 | 2:30 | Stop NGO B: 3 of 4 is still a quorum, so 3/3 transactions commit. One transaction may take about 5–6 s (round change). Restart NGO B. Do not stop a second node. *Handover:* "Ghayth will now present the security audit and the evaluation." |

Keep the demo window at a large font size. Switch back to slide 17 before handing over.

## 4. Ghayth Hajji: slides 18–24 (6:00)

| Slide | Time | Talking points |
|---|---|---|
| 18 Audit method and result | 0:55 | Freeze v1, use a checklist, turn each finding into an attack test, fix in v2 (git tags). 14 findings: 2 High, 4 Medium, 4 Low, 4 Info; 7 fixed, 3 accepted, 4 with no issue. Chart: v1 rejected 17/17 wrong-role calls and 6/6 rule bypasses, but 0/10 audit attacks. Result: 23/33 (69.7 %) → 33/33. |
| 19 Findings v1 vs v2 | 0:55 | AUD-01 (suspended supplier paid) and AUD-02 (roles combined): High, both fixed. AUD-03 to AUD-05: Medium, fixed. AUD-08 (no per-NGO scoping), AUD-09 (guessable hashes) and AUD-13 (order blocked if the representative never acts): accepted. Cost of the fixes: +2.79 % gas. |
| 20 AI tools comparison | 0:45 | Same prompt, v1 contracts, new chat, our findings not given. Real issues found of 10: our audit 9, Copilot 6, ChatGPT 5, Gemini 5; together the tools 7. None found AUD-05, 08, 09. Gemini alone raised AUD-13, which we had missed: v2 does not handle it, so it is a known limitation. Takeaway: a cheap cross-check, not a substitute for tested review. |
| 21 KPIs Hardhat | 0:55 | 127/127 tests; 71/76 → 76/76 on the specification tests; coverage 100 % lines, 97.5 % branches. Gas per flow: 955,337 (+2.79 %) and 857,552 (+3.12 %), identical on Besu. Hardhat timings are not network performance. |
| 22 KPIs Besu | 1:00 | Median confirmation 1,981 ms (p95 2,069), about one 2 s block; proposers 24/25/25/24; burst of 20 in one block (not a throughput test). Fault tolerance: 1 down, 5/5 committed; 2 down, halted safely; restart, block #157 after 67.7 s (round-change timers; the restart itself took about 6.7 s). All on one laptop. |
| 23 Limits and future work | 0:55 | The limits, read from the slide (one laptop, crash faults only, small samples, AUD-08, AUD-13, 3 of 5 contracts, one admin, oracle problem), then the future work that addresses each one. |
| 24 Conclusion | 0:30 | Rules enforced in code; audited (69.7 % → 100 %); really federated (about 2 s, survives one member down). Main message, then "Thank you, questions?" |
