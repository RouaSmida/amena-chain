# AMENA pitch: speakers and talking points

Deck: [AMENA_Presentation.pptx](AMENA_Presentation.pptx) (PDF: [AMENA_Presentation.pdf](AMENA_Presentation.pdf)), 14 slides. Each slide's full speaker notes are in PowerPoint (View → Notes).

| Order | Speaker | Slides | Time |
|---|---|---|---|
| 1 | Roua Smida | 1–5: intro, problem, solution, business network, why federated | about 3 min |
| 2 | Koussay Ghanmi | 6–9: assets, smart contracts, consensus, framework study | about 3 min |
| 3 | Rooya Jelassi | 10–11: scenario and live demo | about 2 min + 5 min demo |
| 4 | Ghayth Hajji | 12–14: security audit, KPIs, limits and conclusion | about 3 min |

Total: about 11 minutes of talk plus a 5-minute demo, then questions ([QA.md](QA.md)).

**Rules for everyone**
- Use only the numbers on the slides. They all come from `docs/results/`.
- Say "4 validators in Docker **on one laptop**". Never say "multi-site", and never call 9.3 tx/s a throughput.
- Hardhat timings are never consensus performance.
- End with the handover sentence, so the next speaker starts on time.

---

## 1. Roua Smida (slides 1–5, about 3 min)

**Slide 1: Title (20 s)**
- We are team AMENA: Roua, Ghayth, Koussay and Rooya.
- "Every dinar, traced." AMENA is a federated blockchain that traces charity donations in Tunisia, from the donor's payment to the goods delivered.
- In Parts 1 and 2 the project was called "Transparent Charity Donations".

**Slide 2: Problem (40 s)**
- Donors cannot see whether their money reached the charity, was spent on the promised project, or bought goods that were really delivered.
- From Part 1: fake campaigns, diverted funds, fake or inflated invoices (often through collusion between NGO staff and suppliers), and weak reporting.
- Legal context: Decree-Law 2011-88 (associations), Organic Law 2004-63 (personal data), and anti-money-laundering duties on banks.
- Therefore real money stays in the bank, and personal data stays off the ledger.

**Slide 3: Solution (45 s)**
- A shared ledger that no single organisation controls.
- Core rule: a supplier is paid only after an independent representative co-signs the delivery and the invoice is verified.
- Approvals: the treasurer approves. Strictly above 1,000 TND, the independent controller must also co-sign. Only the bank settles.
- No cryptocurrency, no personal data on-chain (only document hashes), and every step is signed.
- Honest limit: the chain proves *who confirmed what, and when*, not that the goods arrived. That is why the confirmations come from independent parties.

**Slide 4: Business network (40 s)**
- Network members run a validator and govern: NGO A, NGO B, the partner bank and the regulator.
- Control functions: the controller checks *before* money moves; the auditor checks *after*.
- Users have roles but no node: donors, suppliers (approved by the bank), and beneficiary representatives (appointed outside the NGO).
- So one dishonest NGO officer cannot pay a fake supplier alone.

**Slide 5: Why federated (35 s)**
- **Public:** participants are anonymous, all data is visible, and fees are paid in cryptocurrency.
- **Private:** one operator could rewrite its own records, so the trust problem stays.
- **Federated:** known, accountable members; a block needs 3 of the 4 validators; no fees; immediate finality.
- *Handover:* "Koussay will now present the assets, the contracts and the consensus."

---

## 2. Koussay Ghanmi (slides 6–9, about 3 min)

**Slide 6: Assets (40 s)**
- On-chain we store only what is needed to enforce the rules; documents stay off-chain behind a SHA-256 hash.
- Implemented assets:
  - purchase order: Issued → Accepted → Delivered, with receipt and invoice evidence;
  - payment: Requested → Approved → Settled, with the amount copied from the order;
  - supplier: approved or suspended by the bank.
- Design only: campaign, donation, budget allocation, milestone, audit attestation.
- Amounts are in millimes (1 TND = 1,000 millimes), so there are no decimals.

**Slide 7: Smart contracts (50 s)**
- The design has 5 business contracts. For the required scenario we implemented 3, in Solidity 0.8.28 with OpenZeppelin.
- **AmenaRoles:** who may do what. The bank administers the supplier role, and since the audit, independent roles cannot be combined.
- **AmenaProcurement:** orders, delivery receipt, co-signature or dispute, and invoice verification.
- **AmenaPayments:** request, approvals, rejection and bank settlement.
- Dependencies go one way, and calls between contracts are read-only. Every state change emits an event, and those events are the audit trail.

**Slide 8: Consensus, QBFT (45 s)**
- One validator per member. Validators take turns to propose; a block is final once 3 of 4 commit it. There are no forks.
- n = 4 = 3f + 1, so f = 1 faulty *or dishonest* validator is tolerated.
- PoW and PoS need a token. Raft tolerates crashes only, and our threat model includes a dishonest member.

**Slide 9: Framework study (45 s)**
- Part 2 chose Fabric. In Phase 2 we compared Besu, Fabric, Hedera and Ethereum.
- Besu + QBFT meets all the hard constraints: run by our members, BFT, no fees, immediate finality, Solidity.
- Fabric: the ordering services in Chapter 5 tolerate crashes only, and it meant a new stack. Hedera and Ethereum mainnet are public and need a cryptocurrency.
- Why Hardhat: the same bytecode, so it is fast to test, measure coverage and gas, and audit. Then we deployed the unchanged contracts on the 4-validator Besu network.
- *Handover:* "Rooya will now walk through the scenario and the live demo."

---

## 3. Rooya Jelassi (slides 10–11, about 2 min + 5 min demo)

**Slide 10: Scenario (1 min)**
- The order is 2,500 TND of food parcels, which is above 1,000 TND, so the controller must co-sign.
- The order goes to a bank-approved supplier and names the representative. The supplier accepts, delivers and records the receipt hash.
- **In red:** a payment request *before* the co-signature is rejected (`OrderNotPayable`), and nothing changes.
- Co-signature, invoice, verification and request (the amount is read from the order), then treasurer and controller approvals, then bank settlement with its reference hash.
- 10 transactions in total, or 9 at or below 1,000 TND.

**Slide 11: Live demo (30 s intro + 5 min)**
- "This is a real Hyperledger Besu network with 4 QBFT validators, one per member, in Docker on this laptop."
- Follow [DEMO_SCRIPT.md](DEMO_SCRIPT.md) step by step.
- Point at the rejected early request, the transaction hashes and the proposer of each block. Then stop one node and show that transactions still commit.
- *Handover:* "Ghayth will now present the security audit and the evaluation."

---

## 4. Ghayth Hajji (slides 12–14, about 3 min)

**Slide 12: Security audit (1 min)**
- Method: we froze v1, reviewed every function against a checklist, and reproduced each finding as an attack test before fixing it.
- 14 findings: 2 High, 4 Medium, 3 Low, 5 Info.
  - High: a suspended supplier could still be paid, and independent roles could be combined.
- 7 were fixed. 2 were accepted: per-NGO scoping is future work, and short documents need salted hashes off-chain.
- **Unauthorised operations rejected: 23/33 in v1 (69.7 %), 33/33 in v2.**
- AI tools cross-check: *still to be completed* (ChatGPT, Gemini and Copilot columns of AUDIT.md). If it is not filled by Monday, say so plainly.

**Slide 13: KPIs (1 min)**
- Correctness: 127/127 tests pass; v1 failed 5 of the 76 specification tests. Coverage: 100 % lines, 97.5 % branches.
- Cost: 955,337 gas for the 2,500 TND flow, identical on Hardhat and Besu. The security fixes added 2.79 %.
- Process: 10 transactions above 1,000 TND, 9 at or below.
- Besu QBFT:
  - median confirmation 1.98 s over 20 transactions (block period 2 s);
  - 1 of 4 down: 5/5 transactions committed;
  - 2 of 4 down: halts safely;
  - after the restart, the next block came after 67.7 s, mostly QBFT round-change timers.
- "4 validators on one laptop; this is not a multi-site measurement."

**Slide 14: Limits, future work, conclusion (1 min)**
- Limits:
  - one laptop, so no latency between sites;
  - crash faults only, not a dishonest validator;
  - small samples and no throughput test;
  - no per-NGO scoping (AUD-08).
- Future work: per-NGO scoping; the Campaign, Donation and Audit contracts; a governance multisig; a multi-site deployment with a Byzantine test.
- Closing line: "No single organisation can produce, rewrite or block the record of how donated money is spent. Thank you; we are happy to take your questions."
