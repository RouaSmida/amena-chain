# AMENA — Team

Deadline: report and code on **6 December 2026**. Pitch on **Monday**.
The reference for every decision is [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). If something has to change, it changes there first.

## Roles, tasks and deliverables

| Member | Role | Tasks | Deliverables | Branch |
|---|---|---|---|---|
| **Roua Smida** | Project lead | Architecture; smart contracts integration; writing and assembling the report; final consistency check (code, README, report all match ARCHITECTURE.md) | `docs/ARCHITECTURE.md`; Word report + PDF in `docs/report/`; merged `main` | `feature/roua-report` |
| **Koussay** | Smart contract review and testing | Review the three contracts; run `npm install`, `npx hardhat test` and the demo **on his own laptop** and report any difference from `docs/results/`; run the audit prompt in **ChatGPT** and fill the **ChatGPT** column of `docs/AUDIT.md`; present the smart contracts part of the pitch | Filled ChatGPT column + `docs/results/audit-chatgpt.md`; short note confirming the test and demo results on a second machine | `feature/koussay-contracts` |
| **Rooya Jelassi** | Slides and live demo | Build the slides; rehearse the live demo (`npx hardhat node` + deploy + demo); run the audit prompt in **Gemini** and fill the **Gemini** column of `docs/AUDIT.md`; present the demo | Slides; demo rehearsed with a backup (`docs/results/demo-output.txt`); filled Gemini column + `docs/results/audit-gemini.md` | `feature/rooya-demo` |
| **Ghaith** | KPI evaluation and professor Q&A | Check `docs/results/kpis.md` against the raw outputs in `docs/results/`; run the audit prompt in **Copilot** and fill the **Copilot** column of `docs/AUDIT.md`; prepare answers to likely questions (why federated, why Besu/QBFT, Hardhat vs Besu timing, limits of the oracle problem); present the evaluation | Checked kpis.md (or corrections); filled Copilot column + `docs/results/audit-copilot.md`; Q&A sheet | `feature/ghaith-evaluation` |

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
- Do not commit `node_modules/`, `artifacts/`, `cache/`, `typechain-types/`, `coverage/` or `deployments/` (all already ignored).
- Keep pull requests small and about one topic. Pull `main` again before starting new work.
