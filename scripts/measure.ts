import { ethers, network } from "hardhat";
import type { ContractTransactionResponse } from "ethers";
import { deployAmena } from "./deploy";

/**
 * KPI measurement (docs/results/kpis.md):
 *  - gas per step of the scenario, for a payment above 1,000 TND (2,500 TND) and at or
 *    below 1,000 TND (800 TND), on a fresh deployment;
 *  - transactions per scenario;
 *  - local confirmation time: wall-clock from sending each transaction to receiving its
 *    receipt, over ITER repetitions of the 2,500 TND flow.
 * Timing is Hardhat automine on this machine. It is NOT Besu/QBFT consensus performance.
 *
 *   npx hardhat run scripts/measure.ts --network localhost      (timing through JSON-RPC)
 *   ITER=20 npx hardhat run scripts/measure.ts                  (in-process network)
 */
const ITER = Number(process.env.ITER ?? 20);
const sha = (s: string) => ethers.sha256(ethers.toUtf8Bytes(s));

async function main() {
  const { procurement, payments, actors } = await deployAmena(() => {});
  const a = actors;
  const times: number[] = [];

  async function flow(amountTND: string, tag: string) {
    const steps: { step: string; gas: bigint; ms: number }[] = [];
    const send = async (step: string, p: Promise<ContractTransactionResponse>) => {
      const t0 = performance.now();
      const rc = await (await p).wait();
      const ms = performance.now() - t0;
      if (!rc || rc.status !== 1) throw new Error(`${step} failed`);
      steps.push({ step, gas: rc.gasUsed, ms });
    };
    await send("createOrder", procurement.connect(a.finance).createOrder(sha(`c-${tag}`), sha(`a-${tag}`), a.supplier.address, a.rep.address, ethers.parseUnits(amountTND, 3), sha(`i-${tag}`)));
    const id = await procurement.orderCount();
    await send("acceptOrder", procurement.connect(a.supplier).acceptOrder(id));
    await send("submitDeliveryReceipt", procurement.connect(a.supplier).submitDeliveryReceipt(id, sha(`r-${tag}`)));
    await send("confirmDelivery", procurement.connect(a.rep).confirmDelivery(id));
    await send("submitInvoice", procurement.connect(a.supplier).submitInvoice(id, sha(`inv-${tag}`)));
    await send("verifyInvoice", procurement.connect(a.finance).verifyInvoice(id));
    await send("requestPayment", payments.connect(a.finance).requestPayment(id));
    const pid = await payments.paymentCount();
    await send("approveAsTreasurer", payments.connect(a.treasurer).approveAsTreasurer(pid));
    if ((await payments.getPayment(pid)).needsController) {
      await send("approveAsController", payments.connect(a.controller).approveAsController(pid));
    }
    await send("settlePayment", payments.connect(a.bank).settlePayment(pid, sha(`ref-${tag}`)));
    return steps;
  }

  const print = (title: string, steps: { step: string; gas: bigint }[]) => {
    console.log(`\n${title}`);
    for (const s of steps) console.log(`  ${s.step.padEnd(22)} ${String(s.gas).padStart(8)}`);
    console.log(`  ${"TOTAL".padEnd(22)} ${String(steps.reduce((x, s) => x + s.gas, 0n)).padStart(8)}   (${steps.length} transactions)`);
  };

  console.log(`AMENA KPI measurement - network "${network.name}", ITER=${ITER}`);
  // First flows on a fresh deployment (first order and first payment: counters go 0 -> 1).
  const big1 = await flow("2500", "big-1");
  const small1 = await flow("800", "small-1");
  print("Gas per step - 2,500 TND (> 1,000 TND), first order on a fresh deployment", big1);
  print("Gas per step - 800 TND (<= 1,000 TND), second order", small1);

  // Repetitions for timing (and steady-state gas).
  let last = big1;
  for (let i = 0; i < ITER; i++) {
    last = await flow("2500", `t-${i}`);
    times.push(...last.map((s) => s.ms));
  }
  print(`Gas per step - 2,500 TND, steady state (repetition ${ITER})`, last);

  times.sort((x, y) => x - y);
  const q = (p: number) => times[Math.min(times.length - 1, Math.floor(p * times.length))];
  const mean = times.reduce((x, y) => x + y, 0) / times.length;
  console.log(`\nLocal confirmation time (send -> receipt), ${times.length} transactions = ${ITER} x 10-tx flows`);
  console.log(`  min ${times[0].toFixed(1)} ms | median ${q(0.5).toFixed(1)} ms | mean ${mean.toFixed(1)} ms | p95 ${q(0.95).toFixed(1)} ms | max ${times[times.length - 1].toFixed(1)} ms`);
  console.log("  Hardhat automine (1 block per transaction) on this machine - NOT Besu/QBFT consensus performance.");
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
