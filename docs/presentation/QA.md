# AMENA: likely professor questions and short answers

Lead for Q&A: **Ghayth Hajji**. The others answer in their own area (contracts: Koussay; demo and Besu: Rooya; design: Roua).

Sources: [report](../report/AMENA_Report.pdf), [ARCHITECTURE.md](../ARCHITECTURE.md), [AUDIT.md](../AUDIT.md), [BESU.md](../BESU.md), [kpis.md](../results/kpis.md), [besu-kpis.md](../results/besu-kpis.md).

**Rule:** if a number is not here or in `docs/results/`, say "we did not measure that". Never present Hardhat timings as consensus performance, and never present the local Besu network as a multi-site deployment.

---

## A. Design choices

**1. Why a blockchain and not a normal database?**
A database has one owner who can change or delete records, and in charity the owner (an NGO, or the bank) is exactly the party whose records are in question.
- With AMENA, the ledger is shared by NGOs, the bank and the regulator, and a block needs 3 of the 4 validators. No single organisation can rewrite, hide or block the record.
- The rules ("pay only after verified delivery", the 1,000 TND controller rule) are enforced in shared code that every member executes, not in one party's application.
- If all parties trusted one operator, a database would be enough. They do not, and that is the case where a federated blockchain makes sense.

**2. Why federated, not public or private?**
- **Public:** participants are anonymous, all data is visible to everyone, and fees are paid in a cryptocurrency, whose use for payments is unclear in Tunisian law.
- **Private:** one operator controls the ledger and can alter its own records, so the original trust problem remains.
- **Federated:** known, accountable members admitted by governance, shared control (3 of 4 validators), gas price 0 and immediate finality.

**3. "You claim federated, but everything runs on one laptop, and one account holds the admin role."**
Correct, and we say so on slides 22 and 23 and in the report (§4.7).
- **What is real:** 4 independent Besu validators with real QBFT consensus. Blocks are proposed in rotation (24/25/25/24 over blocks 1–99). Each block needs 3 of 4 signatures. It survives one node down and halts with two down.
- **What is simulated:** the 4 organisations are 4 containers on one machine, so there is no network latency between sites. One deployer account stands in for governance.
- **Target design:** one validator per organisation on its own servers, keys in each organisation's HSM, and an admin role held by a governance multisig of the members. The prototype shows consensus behaviour, not a multi-site deployment.

**4. Part 2 chose Hyperledger Fabric. Why Besu now?**
It is the result of the Phase 2 framework study (comparison of Besu, Fabric, Hedera and Ethereum).
- Besu + QBFT meets all the hard constraints together: run by the members, tolerates a dishonest member (BFT), no fees, immediate finality, and Solidity, which the team knows, with Hardhat for testing.
- Fabric is still a valid alternative. But the orderers we studied in Chapter 5 (Solo, Kafka, Raft) tolerate crashes only, and it meant a new language and a heavier test setup.
- The business design did not change: participants, roles, identity issuers, assets, states and the 1,000 TND rule all follow Part 2.

**5. Why QBFT?**
- The validators are 4 known organisations, so no mining or staking is needed. PoW and PoS also need a token, which AMENA excludes.
- Raft tolerates crashes only. Our threat model includes a dishonest member, such as an NGO colluding with a supplier.
- QBFT is Byzantine fault tolerant with n = 3f + 1 = 4, so it tolerates f = 1 faulty or dishonest validator. A block is final once 3 of 4 commit it: no forks, no waiting for confirmations.

**6. Why only 4 validators?**
4 is the smallest QBFT network that tolerates one fault (3f + 1 with f = 1). It is also one node per member type in our design: two NGOs, the bank and the regulator. To tolerate 2 faults you would need 7 validators. More NGOs can join later through QBFT validator voting, which is listed as future work.

**7. How are participants identified?**
Each organisation issues the identities of its own users, as in Part 2:
- the bank issues supplier identities (after an identity and sanctions check) and donor pseudonyms (after KYC);
- the regulator issues identities to the controller, the auditor and the beneficiary representatives (appointed by the municipality, not by the NGO);
- each NGO issues identities to its staff.

On-chain, each person is a pseudonymous address with a role (`AccessControl` in AmenaRoles). Only the issuing organisation keeps the link between person and address, off-chain. At network level, only the 4 validator nodes are allowlisted. In the prototype, user accounts are Hardhat test accounts and there is no account allowlist (a limit we state).

**8. Privacy: what exactly is on-chain?**
Only what is needed to enforce the rules:
- pseudonymous addresses and roles;
- order and payment status;
- amounts in millimes;
- SHA-256 hashes of documents (items list, delivery receipt, invoice, bank reference).

Names, invoices, receipts and bank statements stay off-chain. The hash proves a document was not changed afterwards. Short documents could be guessed by hashing candidates (audit finding AUD-09), so the off-chain application must hash *document + random salt*. Every member can see amounts; amounts are not personal data. This respects Organic Law 2004-63 on personal data.

**9. Why no cryptocurrency? How does the money move?**
Real dinars move through the partner bank, in its own system, which keeps its anti-money-laundering duties. The blockchain only records and enforces the steps. After the transfer, the bank calls `settlePayment` with the hash of its bank reference. Gas price is 0, so no token is needed to send transactions; we use gas only as a measure of computation.

## B. Trust and attacks

**10. What if a member is dishonest?**
- **At consensus level:** QBFT tolerates 1 dishonest validator out of 4. One member cannot produce, rewrite or block blocks alone. We tested crash faults only (stopped containers), not a Byzantine validator; that is stated as a limit.
- **At business level:** independence of the confirming parties.
  - The supplier is approved by the bank, not by the NGO.
  - The representative is appointed outside the NGO.
  - The requester cannot approve.
  - Above 1,000 TND, a controller who must be a different person from the treasurer co-signs.
  - Only the bank settles.

  So a dishonest NGO officer cannot pay a fake supplier unless several independent parties collude, and every action is signed and recorded in an event.

**11. What if someone loses their key, or it is stolen?**
- **User key:** the issuing organisation revokes the role from the old address and grants it to a new one. The contracts re-check roles at each action (fixed in AUD-01 and AUD-03), so a revoked key can do nothing more. History stays on the ledger.
  - Before revocation, a stolen key can act only within its role, and segregation of duties limits the damage. For example, a stolen treasurer key cannot pay alone: it needs a different requester, the controller above 1,000 TND, and the bank to settle.
- **Validator key:** the other 3 validators keep the network running. In the target design keys are in each organisation's HSM, and the validators would vote to replace the node; validator voting is future work, not shown in the prototype.
- **Admin key:** the last admin cannot be removed (AUD-05). In the target design the admin is a multisig, so losing one key does not lose governance. In the prototype, losing the single deployer key would block role changes; that is a known prototype limit.

**12. The blockchain cannot see the food. How do you know it was delivered? (oracle problem)**
It cannot, and we say so. The chain proves *who confirmed what, and when*, not that the goods arrived. We reduce the risk with independent confirmations:
- the supplier's receipt;
- a co-signature by the named beneficiary representative (appointed outside the NGO), who can also dispute;
- the controller's decision on disputes;
- the bank's settlement.

Collusion between several independent parties remains possible, but it is harder and leaves signed evidence.

**13. What did the security audit find?**
14 findings: 2 High, 4 Medium, 4 Low, 4 Info.
- **High:**
  - a supplier suspended by the bank could still be paid (AUD-01);
  - independent roles could be combined, for example the bank approving itself as a supplier, or a supplier confirming its own delivery (AUD-02).
- 7 were fixed in v2 (AUD-01 to AUD-07).
- 3 were accepted: no per-NGO scoping (AUD-08), salted hashes handled off-chain (AUD-09), and an order that stays blocked if the representative never confirms or disputes (AUD-13, a known limitation; contracts not changed).
- 4 checks found no issue: reentrancy, integers, front-running, events.
- Honest point: AUD-13 was missed by our own review and raised by the AI cross-check (Gemini). We checked it on v2 with a script (docs/results/aud13-check.txt).

**Result:** unauthorised operations rejected went from 23/33 (69.7 %) in v1 to 33/33 in v2. The 10 that v1 missed are exactly the audit attacks. The fixes cost +2.79 % gas on the 2,500 TND flow.

**14. Does 33/33 mean the contracts have no vulnerabilities?**
No. It measures resistance to the 33 *known* attacks we wrote, not how many vulnerabilities remain. The attack tests were also written after v1 was frozen. Branch coverage is 97.5 %, not 100 %. The AI cross-check proves the point: Gemini raised AUD-13, which our own review had missed. Together the three tools found 7 of the 10 real issues; none found AUD-05, AUD-08 or AUD-09.

**15. What is AUD-08, and why not fix it?**
A finance officer or treasurer of NGO B can act on NGO A's orders. Fixing it needs an organisation model on-chain (`orgOf[account]`, `order.ngo`), checked in every NGO-role function. That is a design change, so we listed it as future work.

Meanwhile other controls limit the risk, and every such action is visible in the events:
- the requester cannot approve;
- the bank and the controller check payments;
- the auditor reviews afterwards.

**16. Can a validator censor transactions?**
In QBFT the proposer rotates every block, as measured (24/25/25/24 over 99 blocks). A validator that ignores a transaction only controls its own turn, and the next proposers can include it. This is protocol behaviour; we did not run a censorship test.

## C. Evaluation

**17. What are your KPIs and results?**
- **Correctness:** 127/127 tests pass; v1 passed 71/76 on the specification suite.
- **Coverage:** 100 % statements, functions and lines; 97.5 % branches.
- **Security:** 23/33 unauthorised operations rejected in v1, 33/33 in v2.
- **Cost:** 955,337 gas for the 2,500 TND flow (+2.79 % after the fixes), identical on Hardhat and Besu.
- **Process:** 10 transactions above 1,000 TND, 9 at or below.
- **Besu QBFT network:**
  - median confirmation 1,981 ms over 20 sequential transactions (p95 2,069 ms);
  - 1 of 4 validators down: 5/5 transactions committed;
  - 2 of 4 down: halted;
  - after the restart: recovered in 67.7 s.

**18. What is your throughput?**
Not measured. We did not run a load or maximum-throughput test. In one burst, 20 transactions were sent in 806 ms, all went into one block (#120), and all were confirmed within 2,153 ms. That is 9.3 tx/s for this burst only, not a maximum.

**19. Why is confirmation about 2 seconds?**
The QBFT block period is configured at 2 s. A transaction waits for the next block and is final as soon as that block is committed, so the median (1,981 ms) is about one block period. Some are faster (min 1,528 ms in the series) when they arrive just before a block. On separate sites, network latency would add to this; we did not measure that.

**20. Why did recovery take 67.7 seconds when Besu restarts in a few seconds?**
The Besu restart itself took about 6.7 s. The rest is QBFT's round-change backoff. While the quorum was lost, the two remaining validators kept timing out, and the round timeout doubles each time (4 → 8 → 16 → 32 → 64 s). All nodes must reach the same round again before a block is produced. No transaction was lost: the pending one committed in the first block after recovery, #157. The timeout (`requesttimeoutseconds`) could be tuned; that is future work.

**21. Why did one transaction take 5.9 s with one node down?**
When it was the stopped node's turn to propose, nobody proposed. After the round timeout, QBFT changed round and the next validator proposed. That delays one block; the other transactions stayed around 2 s (5/5 committed).

**22. Why use Hardhat at all if you have Besu? Are the Hardhat timings meaningful?**
Hardhat runs the same EVM bytecode with instant blocks, so it is fast for 127 tests, coverage, gas reports and the audit. It has **no consensus** (1 transaction = 1 block), so its timings (median 13.7 ms through the local node) say nothing about network performance, and we never use them as such. Network figures come only from the Besu network, which runs the same contracts unchanged. Gas is identical on both.

## D. Limits and real deployment

**23. What are the limits of your prototype?**
- All 4 validators run on one laptop: no latency between sites.
- Only crash faults were tested, not a dishonest validator.
- Samples are small (10 + 20 + 20 transactions, one fault test), with no throughput test.
- No per-NGO scoping (AUD-08).
- Only 3 contracts are implemented; Campaign, Donation and Audit are design only.
- One deployer account stands in for governance.
- Only NGO A exposes RPC, and there is no account allowlist.
- The demo uses public Hardhat test keys.
- An order can stay blocked if the representative never acts (AUD-13); the fix would be a deadline or a reassignment.
- The oracle problem remains.

**24. How could this work for real in Tunisia?**
As designed:
- the consortium is the NGOs, a partner bank and the regulator (the department in charge of associations);
- each runs one Besu validator and one RPC node on its own servers, with keys in an HSM, TLS, and node and account allowlists;
- money stays in TND in the banking system, which keeps its anti-money-laundering duties, so there is no cryptocurrency;
- personal data stays off-chain, consistent with Organic Law 2004-63, and associations stay under Decree-Law 2011-88;
- the regulator admits members through a governance multisig, and new NGOs join by validator voting.

Before that, we need:
- per-NGO scoping;
- the Campaign, Donation and Audit contracts;
- an off-chain layer (salted document store; portals for donors, suppliers and representatives);
- a multi-site test with latency, throughput and a Byzantine validator.

The legal and organisational agreement between the members is outside the scope of this project.

**25. Can the contracts be changed or fixed after deployment? And can data be deleted?**
The contracts are not upgradeable. A new version means a new deployment approved through governance, which is what we did from v1 to v2 (tags `v1-before-audit` and `v2-after-audit`). On-chain records cannot be deleted; that is the point. Since only hashes and pseudonymous addresses are stored, deleting an off-chain document or the person–address link removes the personal data, and the hash alone reveals nothing (with salted hashes, AUD-09).
