# CLAUDE.md — AMENA ("every dinar, traced")

University blockchain project. Due **6 December 2026**; pitch on Monday.
Team of 4: Roua Smida, Ghayth Hajji, Koussay Ghanmi, Rooya Jelassi (roles and branches in TEAM.md).
The reference design is **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**.

## Working rules (mandatory)
1. **Run every command yourself** (compile, test, coverage, gas report, demo). Never ask a team member to run something just so you can report its result.
2. **Never invent test results, numbers or measurements.** Every figure in the README, report or slides must come from a command that was actually run, and its raw output must be saved in `docs/results/`. If something was not measured, write "not measured".
3. **Keep code, README and report consistent with docs/ARCHITECTURE.md.** If a design change is needed, update ARCHITECTURE.md first, then the code, then the README and report.
4. Always keep **target design** (Besu/QBFT, multi-site) separate from the **prototype** (Hardhat + local 4-node Besu). Do not present Hardhat timings as Besu performance, nor local Besu timings as multi-site performance.

## Project
- AMENA (formerly "Transparent Charity Donations" in Parts 1 and 2) is a federated blockchain that traces charity donations in Tunisia, from the donor's payment to the goods delivered to beneficiaries.
- Real money (TND) moves through a partner bank. The blockchain records and enforces the rules.
- **No cryptocurrency. No personal data on-chain.** Documents are stored off-chain; only their hashes go on-chain.

## Assignment (3 phases)
1. **Design:** participants and roles, type (public / private / federated) with justification, assets, smart contracts, consensus.
2. **Development:** study which framework fits (Hyperledger, Hedera, Ethereum, …), then build it. Only **one** smart contract scenario is required.
3. **Evaluation:** define KPIs and carry out an evaluation study.

**Deliverables:** report in an editable format (Word or LaTeX) + PDF, and the code on GitHub (`RouaSmida/amena-chain`).

## Fixed decisions (keep consistent with Part 2)
- **Participants:**
  - Network members: NGOs, partner bank, regulator.
  - Control functions: independent controller, auditor.
  - App users: donors, suppliers, beneficiary representatives.
- **Type:** federated / consortium, permissioned.
- **Target network:** Hyperledger Besu with QBFT consensus. Nodes are run by the NGOs, the bank and the regulator.
- **Prototype:** Solidity, in two environments:
  - **Hardhat:** tests, coverage, gas, audit.
  - **Besu QBFT network (added 6 Dec 2026):** 4 validators (NGO A, NGO B, partner bank, regulator), `hyperledger/besu:26.11.3` in Docker on one machine (`besu/`), with the same contracts unchanged. Settings: block period 2 s, gas price 0, node allowlist, RPC on NGO A only (`127.0.0.1:8545`). Hardhat network name: `besu`. See docs/BESU.md; measured values are in docs/results/besu-kpis.md.
- **Smart contracts (design):** Campaign, Donation, Procurement, Payment, Audit.
- **Implemented scenario:** "pay a supplier only after verified delivery".
  1. `AmenaRoles`: role management for NGO finance officer, treasurer, bank, controller, supplier, beneficiary representative, auditor and admin.
  2. `AmenaProcurement`: purchase orders, supplier delivery receipt, co-signature (or dispute) by the designated beneficiary representative, invoice verification by the **NGO finance officer**. The **independent controller** resolves disputed delivery evidence.
  3. `AmenaPayments`: request, approve, reject and settle payments, with these rules:
     - the order must be delivered and its invoice verified;
     - the requester cannot approve;
     - **strictly above** 1,000 TND the independent controller must also approve, and must be a different person from the treasurer who approved;
     - one payment per order;
     - the amount is taken from the order;
     - only the bank settles, and it records the bank reference hash.
  - Call graph: `AmenaPayments` calls `AmenaProcurement` and `AmenaRoles`; `AmenaProcurement` calls `AmenaRoles`.
- **Team roles:**
  - Roua: project lead, architecture, report.
  - Ghayth: KPI evaluation and professor Q&A.
  - Koussay: smart contract review and testing.
  - Rooya: slides and live demo.

## Decisions taken on 5 Dec 2026
- ARCHITECTURE.md is aligned with **Part 2** (`docs/Part2_Project_Definition.pdf`) for names, roles, states and the 1,000 TND rule.
  - Part 2 chose Hyperledger Fabric; we now target Besu/QBFT. The report explains this in "Changes since Part 2" as the result of the Phase 2 framework study.
- The bank approves and suspends suppliers (it is the admin of `SUPPLIER_ROLE`).
- In the prototype, one deployer account holds the admin role. In the target design, governance holds it.
- A rejected payment frees the order for a new request.
- ~~No Besu Docker network~~ (superseded on 6 Dec 2026: see the Besu QBFT network above). Report only Besu figures that were measured on that network. Always say it runs on one machine, and never present it as multi-site performance or as maximum throughput.
- **Report format:** Word (`docs/report/AMENA_Report.docx`), exported to PDF.
- **Keep Node 26.** Only raise it if Hardhat actually fails because of it.

## Conventions
- Amounts are in millimes (`uint256`; 1 TND = 1,000 millimes). The controller threshold is `1_000_000`.
- Document references are `bytes32` SHA-256 hashes.
- Use custom errors, emit an event on every state change, and write at least one negative test per business rule.
- Course material (PDFs) is not kept in the repository (`docs/course/` was removed on 6 Dec 2026).
- Part 1 and Part 2 submissions are in `docs/`.
- The assignment text is in `docs/assignment.txt`.
- The report goes in `docs/report/`.
