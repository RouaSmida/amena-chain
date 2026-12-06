# AMENA — Team

> **What changed (6 Dec 2026)**
> - **What:** the prototype is now **actually federated**. Besides Hardhat (tests and audit), the same 3 contracts, unchanged, run on a **4-validator Hyperledger Besu network with QBFT consensus**. The validators are NGO A, NGO B, the partner bank and the regulator, each in its own Docker container. We measured confirmation time (about 2 s) and fault tolerance (1 node down: still works; 2 down: halts; restart: recovers).
> - **Why:** Hardhat has no consensus, so it could not show what makes AMENA federated: no single organisation controls the ledger, and it survives one member going down.
> - **Where to read:** [docs/BESU.md](docs/BESU.md) (how to run it) and [docs/results/besu-kpis.md](docs/results/besu-kpis.md) (measured values). See also the "Federated deployment" section of the [README](README.md).
> - Also: `docs/course/` (course PDFs) was removed from the repository.

Deadline: report and code on **6 December 2026**. Pitch on **Monday**.
The reference for every decision is [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). If something has to change, it changes there first.

## Roles, tasks and deliverables

| Member | Role | Tasks | Deliverables | Branch |
|---|---|---|---|---|
| **Roua Smida** | Project lead | Architecture; smart contracts integration; writing and assembling the report; final consistency check (code, README, report all match ARCHITECTURE.md) | `docs/ARCHITECTURE.md`; Word report + PDF in `docs/report/`; merged `main` | `feature/roua-report` |
| **Ghayth Hajji** | KPI evaluation and professor Q&A | Check `docs/results/kpis.md` and `besu-kpis.md` against the raw outputs in `docs/results/`; **present the fault-tolerance and confirmation-time KPIs** from the Besu network (1 of 4 down still commits, 2 of 4 halts, recovery after 67.7 s; median ≈ 2 s); run the audit prompt in **Copilot** and fill the **Copilot** column of `docs/AUDIT.md`; prepare answers to likely questions (why federated, why Besu/QBFT, Hardhat vs Besu timing, why recovery takes about a minute, why 4 nodes on one laptop is not a multi-site test, limits of the oracle problem); present the evaluation | Checked kpis.md (or corrections); filled Copilot column + `docs/results/audit-copilot.md`; Q&A sheet | `feature/ghayth-evaluation` |
| **Koussay Ghanmi** | Smart contract review and testing | Review the three contracts; run `npm install`, `npx hardhat test` and the demo **on his own laptop** and report any difference from `docs/results/`; **run the Besu deployment once on his laptop** (`./besu/start.sh`, `deploy.ts` and `demo.ts --network besu`, `./besu/stop.sh`; see [docs/BESU.md](docs/BESU.md)) and note any problem; run the audit prompt in **ChatGPT** and fill the **ChatGPT** column of `docs/AUDIT.md`; present the smart contracts part of the pitch | Filled ChatGPT column + `docs/results/audit-chatgpt.md`; short note confirming the test, demo and Besu deployment on a second machine | `feature/koussay-contracts` |
| **Rooya Jelassi** | Slides and live demo | Build the slides; rehearse the live demo **on Besu** (`./besu/start.sh` + `deploy.ts` + `demo.ts --network besu`), including **stopping one validator live** (`docker stop amena-ngo-b`, show that transactions still commit, then `docker start amena-ngo-b`); keep the Hardhat demo as a fallback; run the audit prompt in **Gemini** and fill the **Gemini** column of `docs/AUDIT.md`; present the demo | Slides; Besu demo rehearsed with a backup (`docs/results/demo-besu-output.txt`, `besu-fault-tolerance.txt`); filled Gemini column + `docs/results/audit-gemini.md` | `feature/rooya-demo` |

**Pitch on Monday:** everything is in [docs/presentation/](docs/presentation/). Slides: `AMENA_Presentation.pptx` (speaker notes on every slide) and `.pdf`. Who presents which slides: [SPEAKERS.md](docs/presentation/SPEAKERS.md) for the 25-minute talk (Roua 1–7, about 5 min; Koussay 8–14, about 6 min; Rooya 15–17 including the 6-minute demo, about 7 min; Ghayth 18–24, about 6 min). Rooya rehearses the live demo with [DEMO_SCRIPT.md](docs/presentation/DEMO_SCRIPT.md); Ghayth leads the questions with [QA.md](docs/presentation/QA.md), and everyone reads it.

The audit prompt is at the end of [docs/AUDIT.md](docs/AUDIT.md). Use a new chat in each tool, paste the **v1** contracts (`git show v1-before-audit:contracts/<file>`), and do not tell the tool about our findings. For each finding, record `yes`, `no` or `partly` in your column, and list any new issue the tool reports.

**Rule for every member:** never write a number that does not come from a command you actually ran. If something was not measured, write "not measured".

## Git workflow

```bash
# 1. Clone and install (once)
git clone https://github.com/RouaSmida/amena-chain.git
cd amena-chain
npm install

# 2. Create your branch from an up-to-date main
git checkout main
git pull
git checkout -b feature/<name>-<topic>      # e.g. feature/koussay-contracts

# 3. Work, check, commit
npx hardhat test                            # must stay green if you touched contracts/ or test/
git add <files>
git commit -m "Short, clear description of the change"

# 4. Push your branch
git push -u origin feature/<name>-<topic>

# 5. Open a pull request to main on GitHub; Roua reviews and merges
```

**Rules**
- **Never push directly to `main`.** Every change goes through a pull request.
- **Never commit `.env` files, private keys, mnemonics or passwords.** `.env` is already in `.gitignore`. The Hardhat test accounts are public test keys; never reuse them on a real network.
- Do not commit `node_modules/`, `artifacts/`, `cache/`, `typechain-types/`, `coverage/`, `deployments/` or **`besu/generated/`** (node private keys). All are already ignored.
- Keep pull requests small and about one topic. Pull `main` again before starting new work.
