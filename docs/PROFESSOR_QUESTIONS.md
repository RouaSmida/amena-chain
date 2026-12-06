# AMENA: professor questions, from easy to tricky

A preparation sheet for the Q&A after the pitch. It covers mostly **architecture and design**, not code. Each question is marked:
- 🟢 **Easy**: expect it, answer in two sentences;
- 🟠 **Tricky**: it tests whether we understand the trade-offs;
- 🔴 **Trap**: it tries to make us overclaim. Answer honestly and name the limit.

It complements [presentation/QA.md](presentation/QA.md) (the short list for the pitch). Every figure here comes from [results/kpis.md](results/kpis.md) or [results/besu-kpis.md](results/besu-kpis.md). The design reference is [ARCHITECTURE.md](ARCHITECTURE.md).

**Three rules for every answer**
1. If a number is not in `docs/results/`, say **"we did not measure that"**. Never estimate one live.
2. **Target design** (one Besu validator per organisation, on its own servers) is not the **prototype** (4 validators in Docker on one laptop). Say which one you are talking about.
3. Hardhat timings are never network performance, and 9.3 tx/s is never "our throughput".

---

## 1. Blockchain fundamentals (the professor checks the course basics)

**1.1 🟢 What is a blockchain, in one sentence?**
A shared, replicated, append-only ledger. Several organisations hold a copy, agree on each new block through a consensus protocol, and cannot change a committed block without the others noticing. The course's four properties are consensus, provenance, immutability and finality, and AMENA uses all four.

**1.2 🟢 What is a smart contract?**
A program stored on the ledger and executed identically by every validator. In AMENA, the business rules ("pay only after verified delivery", "above 1,000 TND the controller co-signs") are smart contracts. No single organisation's application can skip them.

**1.3 🟢 What does "immutable" mean in practice for you?**
A committed transaction is never edited. A mistake is corrected by a **new** transaction: a rejected invoice is resubmitted, and a rejected payment frees the order for a new request. The history of both stays visible.

**1.4 🟢 What is finality, and what kind do you have?**
Finality is the point after which a transaction cannot be reversed. QBFT gives **immediate finality**: once 3 of 4 validators commit a block, it is final, and there are no forks. Proof of work only gives probabilistic finality: you wait for more blocks. On Ethereum mainnet, economic finality comes after about 13 minutes.

**1.5 🟢 What is a hash, and why do you store hashes instead of documents?**
A hash is a fixed-size fingerprint of a document. Change one byte and the hash changes. We store the SHA-256 hash (`bytes32`) of each invoice, receipt and bank reference on-chain, and keep the document off-chain. Anyone holding the document can prove it was not altered afterwards, and the chain holds no personal data.

**1.6 🟠 Is your system account-based or UTXO? Why does it matter?**
Account-based (EVM). Our contracts keep state (orders, payments, roles) and change it through function calls. That fits a workflow with states better than UTXO, which is designed for coin transfers. We have no coin anyway.

**1.7 🟠 What is the difference between a validator and an ordinary node?**
A validator takes part in consensus: it proposes blocks in turn and votes on them. An ordinary (RPC) node keeps a full copy and serves applications, but does not vote. In the target design, each member runs one validator and one RPC node. The regulator runs only a validator.

---

## 2. Problem and use case

**2.1 🟢 What problem do you solve?**
Donors cannot check that their money reached the charity, was spent as promised, and bought goods that were actually delivered. Known abuses include fake campaigns, diverted funds, fake invoices through collusion with suppliers, and weak reporting.

**2.2 🟢 Why this scenario ("pay a supplier only after verified delivery") and not donations?**
The assignment asks for **one** smart contract scenario. We chose the step where money leaves the charity, because diversion and fake invoices happen there. A donation is easy to record, while proving that the goods arrived before paying for them is where shared control matters most. Campaign, Donation and Audit are in the design but not implemented.

**2.3 🟠 Do you really need a blockchain? Wouldn't a database do?**
A database has one owner who can edit or delete records, and in charity that owner (an NGO or the bank) is exactly the party under suspicion. AMENA needs several organisations that do not fully trust each other to write to the same record, under rules none of them can change alone. That is the case where the course's use-case test points to a permissioned blockchain. If everyone trusted one operator, a database would be enough, and we would say so.

**2.4 🔴 "Every dinar, traced": but your prototype doesn't trace donations at all.**
Correct. The tagline describes the **target design**. In the prototype, we trace the riskiest part: an order, its delivery evidence, and the payment to the supplier with its bank reference. Tracing from the donation through the allocation to the order needs the Campaign and Donation contracts, which are design only. We say this on the limits slide.

**2.5 🟠 Who would actually use this in Tunisia?**
In the target design:
- **network members:** NGOs (registered associations), a partner bank and the regulator (the department in charge of associations);
- **control functions:** an independent controller (an accounting firm) and an auditor appointed by the regulator;
- **app users:** donors, suppliers and beneficiary representatives;
- **the public:** reads published spending reports.

The legal agreement between the members is outside the scope of this project.

---

## 3. Blockchain type: federated / consortium

**3.1 🟢 Why federated and not public?**
On a public chain, participants are anonymous, all data is visible to everyone, and fees are paid in a cryptocurrency. We need identified, accountable participants, no personal data exposed, and payments through a bank in TND.

**3.2 🟢 Why not private?**
A private chain run by one organisation (the bank or one NGO) lets that operator rewrite or hide its own records. That brings back the trust problem we started with.

**3.3 🟠 What makes it "federated" exactly?**
Several independent organisations share control: NGO A, NGO B, the bank and the regulator each run a validator, a block needs 3 of the 4, and members are admitted by governance. In the prototype, governance is simulated by one admin account (limit). In the target design, it is a multisig of the members, where the regulator admits new members.

**3.4 🔴 4 nodes, one of them the regulator. Isn't that just centralisation with extra steps?**
It is not decentralised like Bitcoin, and we don't claim that. The goal is that **no single organisation** can rewrite, hide or block the record. With 4 validators, one member, even the regulator or the bank, cannot produce or finalise a block alone (3 of 4 are needed). The regulator also cannot create payments: it has no payment role in the design.

**3.5 🟠 Why does the regulator run a validator at all?**
It is the neutral party with legal authority over associations. It admits and suspends members and issues identities to the controller, the auditor and the beneficiary representatives. As a validator, it adds a party with no commercial interest in the payments, which makes collusion between an NGO and the bank harder. Part 2 already gave it nodes.

**3.6 🟠 Why permissioned? What exactly is "permissioned" in your network?**
Two levels:
- **Network:** only allowlisted nodes can connect. In the prototype, the node allowlist contains exactly the 4 validator enodes (measured with `perm_getNodesAllowlist`).
- **Application:** each account needs a role in `AmenaRoles` to call a restricted function.

The target design also has an **account allowlist**. The prototype does not (stated limit).

---

## 4. Participants, roles and governance

**4.1 🟢 Who are the participants?**
- **Network members (run nodes):** NGOs, the partner bank, the regulator.
- **Control functions:** the independent controller and the auditor.
- **App users:** donors, suppliers, beneficiary representatives.

**4.2 🟢 What does each role do in your scenario?**

| Step | Who does it |
|---|---|
| Approve or suspend suppliers | Bank |
| Issue an order, verify the invoice, request the payment | NGO finance officer |
| Accept the order, submit the receipt and the invoice | Supplier |
| Co-sign or dispute the delivery | The named beneficiary representative |
| Resolve a disputed delivery; co-sign payments strictly above 1,000 TND | Controller |
| Approve the payment | NGO treasurer |
| Settle the payment, recording the bank reference | Bank |

**4.3 🟠 Why does the bank approve suppliers, and not the NGO?**
Separation of duties. If the NGO approved its own suppliers, a dishonest officer could register a fake supplier and pay it. The bank checks identity and sanctions (its anti-money-laundering duty), and in the contracts it is the only admin of `SUPPLIER_ROLE`.

**4.4 🟠 Why is the beneficiary representative appointed by the municipality and not the NGO?**
So the person confirming the delivery is independent of the person paying for it. Each order names **one** representative, and only that address can confirm or dispute that order.

**4.5 🟠 What is the difference between the controller and the auditor?**
The controller checks **before** money moves: it co-signs large payments, can reject them, and resolves disputes. The auditor checks **after**: it reads the ledger and publishes a signed attestation (Audit contract, design only). The auditor is appointed by the regulator, never by the NGO, and rotated every 2 years.

**4.6 🟠 Why does the 1,000 TND rule say "strictly above"?**
It follows Part 2. Exactly 1,000.000 TND is approved by the treasurer alone, and 1,000.001 TND needs the controller. Both edges are tested. The point is that small, frequent purchases are not slowed down, while large ones get a second, independent signature.

**4.7 🟠 Why can't the controller be the same person as the treasurer?**
Two signatures from one person are one signature. The contract checks that the controller's address differs from the treasurer who approved the same payment. Also, the requester can approve neither as treasurer nor as controller.

**4.8 🔴 Your admin is one account. Can't it do everything?**
In the prototype, one deployer holds the admin role. That is a stated limit, and the target is a governance multisig. After the audit (v2), the admin role is **exclusive**: an admin cannot also hold a business role, so it cannot run a payment alone. The last admin cannot be removed either, so governance is never lost.

**4.9 🟠 How does a new NGO join?**
In the target design: the regulator admits it through governance, the NGO issues identities to its staff, and, if it should run a validator, the existing validators vote it in through QBFT validator voting. Validator voting was not demonstrated in the prototype (future work).

**4.10 🔴 With 50 NGOs, do you get 50 validators?**
Not necessarily, and we did not test it. Not every NGO needs to vote on blocks. Some could run non-validating nodes and still hold a full copy. BFT protocols exchange more messages as the number of validators grows, so the validator set should stay moderate. More validators also means more tolerated faults: 7 validators tolerate 2. This is a design argument; we did not measure scalability.

---

## 5. Assets and data

**5.1 🟢 What are your assets?**
Implemented:
- the **purchase order**, with its receipt and invoice evidence and their states;
- the **payment**;
- the **supplier**, as a role granted by the bank.

Design only: campaign, donation, budget allocation, milestone, audit attestation.

**5.2 🟢 What is on-chain and what is off-chain?**
- **On-chain:** pseudonymous addresses, roles, statuses, amounts in millimes, and SHA-256 hashes.
- **Off-chain:** names, invoices, receipts, item lists, bank statements, and the link between a person and an address (kept by the organisation that issued the identity).

**5.3 🟢 Why millimes?**
Solidity has no decimal type. Storing millimes (`uint256`, 1 TND = 1,000 millimes) avoids rounding entirely. The controller threshold is `1_000_000` millimes.

**5.4 🟠 Why is the payment amount not a parameter?**
So nobody can pay more than was ordered. `requestPayment` takes only the order id and **copies** the amount and the supplier from the order. There is no amount to tamper with.

**5.5 🟠 Why one payment per order? What about partial deliveries?**
It is a simplification. One order is one delivery and one payment, which makes double payment impossible (`activePaymentOf[orderId]`). Partial deliveries would be several orders, or a milestone model, which is design only. A rejected payment frees the order for a new request.

**5.6 🔴 If only a hash is on-chain, can't someone guess what's behind it?**
For short or predictable documents, yes: you hash candidates until one matches. That is audit finding AUD-09, which we accepted. The fix belongs off-chain: the application hashes *document + random salt*, and the salt stays with the document.

**5.7 🔴 Can members see each other's payments? Isn't that confidential?**
Yes, every member sees amounts and statuses. That is deliberate: amounts are not personal data, and visibility is what makes mutual control work. Part 2 used Fabric private data collections. We dropped them because we don't need private transactions. Names and bank details stay off-chain.

---

## 6. Smart contract architecture (design level)

**6.1 🟢 How many contracts in the design, and how many implemented?**
5 in the design: Campaign, Donation, Procurement, Payment, Audit. 3 implemented: `AmenaRoles`, `AmenaProcurement`, `AmenaPayments`, in Solidity 0.8.28 with OpenZeppelin.

**6.2 🟢 Why split into three contracts instead of one?**
Each has one job: who may do what (roles), the evidence of delivery (procurement), and the money decision (payments). Procurement knows nothing about payments, so the evidence workflow can be reused or audited on its own. One large contract would be harder to review and to test.

**6.3 🟠 How do they call each other, and why that direction?**
`Payments → Procurement → Roles`, and `Payments → Roles`. Dependencies point one way, and every call between contracts is read-only (`hasRole`, `isPayable`, `getOrder`). So there is no re-entrancy surface between them, and no cycle.

**6.4 🟠 Why is role management a separate contract?**
Every contract asks the same registry, so a role revoked once (a supplier suspended by the bank) is revoked everywhere at the same moment. After the audit, `AmenaPayments` also checks that it uses the **same** registry as `AmenaProcurement` (`RolesMismatch`).

**6.5 🟠 What is a state machine here, and why model it?**
Each order and payment can only move along allowed transitions, for example `Requested → Approved → Settled`, or `→ Rejected`. Anything else reverts with an error naming the current state. It makes the workflow explicit, testable, and readable by an auditor.

**6.6 🟢 Why emit an event on every state change?**
Events are the audit trail: who did what, on which order, with which document hash. The auditor and the public reports read them, and they cost less than storing the same history in contract storage.

**6.7 🟠 What happens when a rule is broken?**
The transaction reverts with a named custom error, such as `OrderNotPayable`, `RequesterCannotApprove` or `SupplierSuspended`, and **nothing** changes. It is all or nothing. In the demo, the early payment request is rejected this way.

**6.8 🔴 Can you upgrade the contracts if there's a bug?**
They are deliberately not upgradeable: an upgradeable proxy would let whoever controls it change the rules. A new version is a new deployment approved through governance, which is what we did from v1 to v2 (git tags `v1-before-audit` and `v2-after-audit`). Migrating live data between versions is not addressed in the prototype.

---

## 7. Consensus

**7.1 🟢 Which consensus and why?**
QBFT, a Byzantine fault-tolerant protocol for a known set of validators. It needs no mining and no token, gives immediate finality, and tolerates a **dishonest** member, which is in our threat model (an NGO colluding with a supplier).

**7.2 🟢 How many faults can you tolerate?**
n = 3f + 1. With n = 4, f = 1. A block needs 3 of the 4 validators to commit it.

**7.3 🟠 Explain how a QBFT block is produced.**
The proposer for the round (it rotates) proposes a block. The validators check it and broadcast *prepare*, then *commit*, messages. Once 3 of 4 commit, the block is final. If the proposer is down or too slow, a timeout starts a **round change**, and the next validator proposes. In our network, proposers rotated evenly: 24 / 25 / 25 / 24 blocks over blocks 1–99.

**7.4 🟠 Why not Raft?**
Raft tolerates crashes only. It assumes every node is honest. Our threat model includes a dishonest member, which is why Part 2 already moved from Raft to BFT.

**7.5 🟠 Why not proof of work or proof of stake?**
Both need a cryptocurrency, as the reward or as the stake, and AMENA excludes one. PoW also wastes energy, and both give probabilistic or delayed finality. With 4 known organisations there is nothing to mine or stake: identity replaces it.

**7.6 🟠 What happens with 2 of 4 validators down? Why does it stop?**
It stops producing blocks, and we measured it: head stuck at block #156, and a transaction stayed pending. QBFT prefers **safety over liveness**. Without a quorum of 3, it refuses to finalise anything rather than risk two conflicting histories. When the nodes came back, the pending transaction committed in the first new block (#157), and nothing was lost.

**7.7 🔴 What if 2 members collude, or 3?**
- **2 dishonest out of 4:** beyond f = 1, so QBFT no longer guarantees progress. They can block the network, but they cannot finalise a block alone (a block needs 3 commits).
- **3 colluding:** they control the quorum. That is outside any BFT guarantee, and the same is true for every consensus protocol.

What remains is replication and accountability. The honest member and the auditor keep a full copy and signed history, so a rewrite would be visible and attributable. Also, at the business level, a fraudulent payment needs several **different** independent parties, not just several nodes. We tested crash faults only, never a Byzantine validator.

**7.8 🟠 Can a validator censor a transaction?**
Only during its own turn. The proposer rotates every block, so the next proposer can include it. This is protocol behaviour. We did not run a censorship test.

**7.9 🟠 Why is the block period 2 seconds?**
It is a configuration choice. It is short enough for a payment workflow, and long enough that blocks carry several transactions. Confirmation is about one block period: median 1,981 ms over 20 sequential transactions. We did not test other block periods.

---

## 8. Framework study

**8.1 🟢 Which frameworks did you compare?**
Hyperledger Besu + QBFT, Hyperledger Fabric (the Part 2 choice), Hedera, and Ethereum mainnet.

**8.2 🟢 Why Besu?**
It is the only option that meets all our constraints together: run by the members themselves, permissioned, tolerates a dishonest member (BFT), no fees, immediate finality, and Solidity (which the team knows), with Hardhat for testing.

**8.3 🟠 Part 2 chose Fabric. Was Part 2 wrong?**
No. Fabric is still a valid alternative. The Phase 2 study weighed it against Besu:
- the Fabric orderers we studied in the course (Solo, Kafka, Raft) tolerate crashes only, and BFT ordering exists only in recent releases;
- Fabric meant a new language for chaincode and a heavier test network.

The business design (participants, roles, assets, states, the 1,000 TND rule) did not change. The report explains this under "Changes since Part 2".

**8.4 🟠 What did you lose by leaving Fabric?**
Two things:
- **Endorsement policies:** in Besu, every validator executes every transaction. We moved the "who must sign" logic into the contracts (roles and approvals).
- **Private data collections:** we accepted that members see amounts (see 5.7).

**8.5 🟠 Why not Hedera, since it is also fast and has finality?**
It is a public network governed by Hedera's council, so our members would not run the nodes. Every transaction also costs HBAR, a cryptocurrency.

**8.6 🟠 Why Hardhat, if the target is Besu?**
Hardhat runs the same EVM bytecode with instant blocks, which suits 127 tests, coverage, gas reports and the audit in seconds. But it has **no consensus** (1 transaction = 1 block), so its timings say nothing about the network. We deployed the same contracts, unchanged, on a real 4-validator Besu network.

**8.7 🔴 How do you know the Hardhat contracts are the ones running on Besu?**
They are the same compiled contracts, deployed with the same scripts. The full 2,500 TND scenario uses **955,337 gas on both**. Gas depends only on the executed EVM instructions, so an identical figure means identical execution.

---

## 9. Trust, attacks and the real world

**9.1 🟢 How do you stop a dishonest NGO officer from paying a fake supplier?**
Several independent parties would all have to collude:
- the bank must have approved the supplier;
- the named representative (appointed outside the NGO) must confirm the delivery;
- the requester cannot approve, so a different treasurer must sign;
- above 1,000 TND, the controller must also sign;
- only the bank settles.

Every step is signed and recorded.

**9.2 🔴 The blockchain can't see the food. How do you know it was delivered?**
It can't. This is the **oracle problem**, and we state it. The chain proves *who confirmed what, and when*, not that goods arrived. We reduce the risk with independent confirmations: the supplier's receipt, the representative's co-signature or dispute, the controller's decision on disputes, the bank's settlement, and the auditor's sampling afterwards. Collusion remains possible, but it is harder and leaves signed evidence.

**9.3 🔴 The bank says "settled" on-chain. What if it never sent the money?**
The chain records the bank's claim and the hash of its bank reference. It cannot see the bank's ledger (again the oracle problem). The bank is a regulated institution, and the auditor can match the reference against the bank statement off-chain. If they don't match, the false claim is signed by the bank and permanent.

**9.4 🟠 What if a key is stolen?**
- **User key:** the issuing organisation revokes the role and grants it to a new address. Since v2, roles are re-checked at every step, so the old key can do nothing more. Before revocation, the damage stays within that role: a stolen treasurer key cannot pay alone.
- **Validator key:** the other 3 keep the network running. In the target design, keys live in an HSM per organisation.
- **Admin key:** the target design uses a multisig. In the prototype, losing the single admin key would freeze role changes (stated limit).

**9.5 🟠 Gas price is 0. What stops someone flooding the network with transactions?**
Only permissioned nodes can connect. In the target design, an account allowlist means only known accounts can send transactions, and each block still has a gas limit. Spam would come from an identified member and be visible. The prototype has no account allowlist, and we did not test spam.

**9.6 🔴 What can't your system detect?**
- Collusion between all the independent parties of one payment.
- A false document whose hash was recorded honestly (the hash proves integrity, not truth).
- An NGO B officer acting on NGO A's orders (AUD-08: no per-NGO scoping yet).
- An order stuck forever if the representative never acts (AUD-13).

---

## 10. Privacy and law

**10.1 🟢 Is there personal data on-chain?**
No. Accounts are pseudonymous addresses. Only the organisation that issued an identity keeps the link to a real person, off-chain. Documents stay off-chain, and only their hashes are stored.

**10.2 🟠 Which laws did you consider?**
- Decree-Law 2011-88 on associations;
- Organic Law 2004-63 on personal data protection;
- the banks' anti-money-laundering duties.

That is why money stays in the bank in TND, and personal data stays off the ledger.

**10.3 🔴 The ledger is immutable. What about the right to delete personal data?**
Since only hashes and pseudonymous addresses are on-chain, deleting the off-chain document and the person–address link removes the personal data. What remains on-chain is a meaningless hash and an address, provided the hashes are salted (AUD-09).

**10.4 🟠 How can donors stay anonymous if banks must know their customers?**
They are pseudonymous, not anonymous. The bank performs KYC and gives the donor a pseudonym. The public and the other members see only the pseudonym, while the bank can still answer to the authorities. (The Donation contract is design only.)

**10.5 🟠 Why no cryptocurrency, even a stablecoin?**
Real dinars move through the partner bank, which keeps its regulatory duties. The use of cryptocurrency for payments is unclear in Tunisian law, and charities should not carry that risk. The chain records and enforces the steps; it doesn't move money.

---

## 11. Prototype and demo

**11.1 🟢 What does your prototype contain?**
- 3 Solidity contracts;
- 127 tests on Hardhat;
- a security audit (v1 → v2);
- a real QBFT network of 4 Besu 26.11.3 validators (NGO A, NGO B, bank, regulator) in Docker on one laptop, running the same contracts unchanged.

**11.2 🔴 "You claim federated but it all runs on one laptop."**
Yes, and we say so. What is real: 4 independent validators, real QBFT, rotating proposers, blocks needing 3 of 4, surviving one node down and halting safely with two. What is simulated: the 4 organisations are containers on one machine, so there is no network latency between sites, and one admin account stands in for governance. The prototype shows **consensus behaviour**, not a multi-site deployment.

**11.3 🟠 Why does only NGO A expose RPC? Isn't that a single point of failure?**
For the demo client, yes. If NGO A is down, the demo cannot send transactions. But consensus doesn't depend on it: blocks need any 3 of 4. In production, each organisation uses its own node. That is why we never stopped NGO A in the fault test.

**11.4 🟠 In the demo, one transaction took about 6 seconds with a node down. Why?**
It was the stopped node's turn to propose. Nobody proposed, the round timed out, and the next validator proposed. Measured: 5,930 ms for that one transaction, while all 5 committed.

**11.5 🟠 Recovery took 67.7 s, but Besu restarts in about 7 s. Why the difference?**
The restart itself took about 6.7 s. The rest is QBFT's round-change backoff: while quorum was lost, the round timer doubled (4 → 8 → 16 → 32 → 64 s), and all nodes had to reach the same round before producing a block. So recovery time depends on how long quorum was lost. Lowering `requesttimeoutseconds` could shorten it, but we did not test that.

---

## 12. Evaluation and KPIs

**12.1 🟢 What are your KPIs?**

| KPI | Result |
|---|---|
| Correctness | 127/127 tests pass |
| Rule coverage | a negative test per business rule |
| Code coverage | 100 % lines, 97.5 % branches |
| Security | 23/33 unauthorised operations rejected in v1, 33/33 in v2 |
| Cost (gas per flow) | 955,337 for 2,500 TND, 857,552 for 800 TND |
| Process | 10 transactions above 1,000 TND, 9 at or below |
| Besu: confirmation | median 1,981 ms (p95 2,069 ms) |
| Besu: fault tolerance | 1 down → still commits; 2 down → halts; recovery after 67.7 s |

**12.2 🔴 What is your throughput?**
Not measured, because we did not run a load test. In one burst, 20 transactions all went into one block and were confirmed within 2,153 ms. That is 9.3 tx/s **for that burst only**, not a maximum and not a throughput figure.

**12.3 🔴 Does 33/33 mean the contracts are secure?**
No. It means they reject the 33 attacks **we wrote**. It cannot count the vulnerabilities nobody thought of. Branch coverage is 97.5 %, not 100 %. And the AI cross-check proved the point: Gemini found AUD-13, which our own review had missed.

**12.4 🟠 Why measure gas if there are no fees?**
With gas price 0, gas costs no money. It measures **computation**, the load each transaction puts on every validator. It lets us compare v1 and v2: the security fixes cost +2.79 % on the 2,500 TND flow.

**12.5 🟠 Why median and p95 rather than the mean?**
The median is not distorted by one slow transaction (for example a round change). The p95 shows the worst typical case. We report the mean too.

**12.6 🔴 Your sample sizes are tiny. Are these results meaningful?**
They describe what we measured and nothing more: 10 + 20 + 20 transactions and one fault test, on one laptop. They show the behaviour (about one block period to confirm, survives one node down), not statistically robust performance. A multi-site test with load is future work.

**12.7 🟠 How did you evaluate the security?**
- Froze v1 (git tag) and reviewed it against a checklist.
- Turned each finding into an attack test.
- Fixed the findings in v2, and ran the same tests on both versions.

The result was 14 findings (2 High, 4 Medium, 4 Low, 4 Info): 7 fixed, 3 accepted, 4 with no issue. We then cross-checked with three AI tools on the same v1 contracts.

**12.8 🟠 What was the most serious finding?**
- **AUD-01:** a supplier suspended by the bank could still be paid, because the role was checked only when the order was created.
- **AUD-02:** independent roles could be combined, for example a supplier confirming its own delivery.

Both were High and both are fixed in v2: roles are re-checked at every step, and independent roles are exclusive.

**12.9 🟠 How did the AI tools compare to your audit?**
Out of 10 real issues, our audit found 9, Copilot 6, ChatGPT 5 and Gemini 5 ("partly" counted as found). Together, the three tools found 7, and none found AUD-05, 08 or 09. Our takeaway: a cheap cross-check that catches different angles, not a substitute for a tested review.

---

## 13. Limits and future work

**13.1 🟢 What are the main limits?**
- One laptop, so no latency between sites.
- Only crash faults tested, not a dishonest validator.
- Small samples, and no throughput test.
- No per-NGO scoping (AUD-08).
- An order can stay blocked if the representative never acts (AUD-13).
- 3 of the 5 contracts implemented.
- One admin account instead of governance.
- The oracle problem.

**13.2 🟠 What would you do next?**
Each limit has a matching next step:
- per-NGO scoping (`orgOf[account]`, `order.ngo`);
- a timeout or a governed reassignment for AUD-13;
- the Campaign, Donation and Audit contracts;
- a governance multisig and validator voting;
- an off-chain layer (salted document store, portals for donors, suppliers and representatives);
- a multi-site test with latency, load and a Byzantine validator.

**13.3 🔴 Why didn't you fix AUD-08 and AUD-13 if you knew about them?**
- **AUD-08** needs an organisation model on-chain. That is a design change to every NGO-role function, not a patch.
- **AUD-13** was found late, by the AI cross-check. Fixing it means choosing a governance rule (who may unblock an order, after how long).

We documented both and checked AUD-13 on v2 with a script, rather than rushing an untested change before the deadline.

**13.4 🔴 If you had to start again, what would you change?**
Model the organisation (which NGO an account belongs to) from day one, which avoids AUD-08. And give every step that waits for a person a deadline, which avoids AUD-13. Both came from the same blind spot: we modelled roles, but not organisations or time.

---

## 14. Curveballs

**14.1 🔴 Couldn't the NGO just not put a transaction on-chain at all?**
For an order paid **through AMENA**, no. The bank settles only payments that reached `Approved` on-chain, and settlement is recorded with its bank reference. An NGO could still spend money outside the system. That is a governance and legal matter: the bank and the regulator would have to make AMENA the required channel for campaign funds.

**14.2 🔴 Why would an NGO agree to be watched like this?**
Trust attracts donations. An NGO that can show "every payment was confirmed by an independent representative and settled by the bank" has an argument other NGOs don't. The regulator can also require it. We did not study adoption; this is a reasoned answer, not a finding.

**14.3 🟠 What does each node need to run, and what does it cost?**
We did not cost it. In the prototype, all 4 validators run in Docker on one laptop, so the software is light. The real cost is operational: servers, an HSM and staff per organisation.

**14.4 🟠 Who decides when the rules change, for example the 1,000 TND threshold?**
In the target design, governance does (a multisig of the members). The threshold is a constant in the contract, so changing it means deploying a new version approved by the members. That is slow on purpose: nobody can lower the bar quietly.

**14.5 🔴 If every validator re-executes every transaction, isn't that wasteful?**
It is the price of not trusting a single executor: each member checks the rules itself. With 4 validators and gas price 0, the cost is small computation, not energy-hungry mining.
