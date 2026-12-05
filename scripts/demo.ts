import fs from "fs";
import path from "path";
import { ethers, network } from "hardhat";
import type { ContractTransactionResponse, Interface, TransactionReceipt } from "ethers";
import type { AmenaPayments, AmenaProcurement, AmenaRoles } from "../typechain-types";
import { ACTOR_LABELS, type ActorKey, deployAmena } from "./deploy";

/**
 * Live demo of the scenario "pay a supplier only after verified delivery"
 * (ARCHITECTURE.md §5): a 2,500 TND food-parcel order, including the rejected payment
 * request before the beneficiary representative co-signs.
 *
 * Uses deployments/<network>.json written by scripts/deploy.ts, or deploys if missing.
 * Prints for each step: who acts, what happens, transaction hash, gas used, result.
 * "Confirmation time" is the wall-clock time from sending the transaction to receiving
 * its receipt on the local Hardhat node (automine: one block per transaction). It is NOT
 * a measurement of Besu/QBFT consensus performance.
 */

const sha = (s: string) => ethers.sha256(ethers.toUtf8Bytes(s));
const TND = (n: string) => ethers.parseUnits(n, 3);
const fmtTND = (m: bigint) => `${ethers.formatUnits(m, 3)} TND`;
const ORDER_STATUS = ["Issued", "Accepted", "Delivered", "Cancelled"];
const EVIDENCE_STATUS = ["None", "Submitted", "Verified", "Disputed", "Rejected"];
const PAYMENT_STATUS = ["Requested", "Approved", "Settled", "Rejected"];

type Row = { step: number; actor: string; action: string; hash: string; gasUsed: bigint; ms: number; ok: boolean };
const rows: Row[] = [];

async function main() {
  const net = await ethers.provider.getNetwork();
  console.log("================================================================================");
  console.log(" AMENA - every dinar, traced");
  console.log(" Demo: pay a supplier only after verified delivery (2,500 TND food parcels)");
  console.log(` Network: ${network.name} (chainId ${net.chainId}) - local Hardhat node, automine`);
  console.log("================================================================================");

  const { roles, procurement, payments, actors } = await load();
  const ifaces: Interface[] = [procurement.interface, payments.interface, roles.interface];
  let step = 0;

  const who = (k: ActorKey) => `${ACTOR_LABELS[k]} (${actors[k].address.slice(0, 8)}…)`;

  async function send(k: ActorKey, action: string, txp: Promise<ContractTransactionResponse>) {
    step++;
    const t0 = performance.now();
    const tx = await txp;
    const rc = (await tx.wait()) as TransactionReceipt;
    const ms = performance.now() - t0;
    console.log(`\n[${String(step).padStart(2)}] ${who(k)}`);
    console.log(`     action : ${action}`);
    console.log(`     tx     : ${rc.hash}  (block ${rc.blockNumber})`);
    console.log(`     gas    : ${rc.gasUsed}   confirmation: ${ms.toFixed(1)} ms (Hardhat automine)`);
    console.log(`     result : SUCCESS - ${events(rc, ifaces).join("; ")}`);
    rows.push({ step, actor: ACTOR_LABELS[k], action, hash: rc.hash, gasUsed: rc.gasUsed, ms, ok: true });
    return rc;
  }

  async function sendExpectRevert(k: ActorKey, action: string, contract: AmenaPayments, fn: "requestPayment", args: [bigint]) {
    step++;
    // 1) Read the reason without spending gas (eth_call).
    let reason = "unknown";
    try {
      await contract.connect(actors[k])[fn].staticCall(...args);
      reason = "NOT REVERTED (unexpected)";
    } catch (e: any) {
      // In-process network: e.data is the hex string; JSON-RPC node: nested under error.data(.data)
      const candidates = [e?.data, e?.error?.data, e?.error?.data?.data, e?.info?.error?.data];
      const data = candidates.find((d) => typeof d === "string" && d.startsWith("0x"));
      const parsed = data ? contract.interface.parseError(data) : null;
      const m = /custom error '([^']+)'/.exec(String(e?.message ?? ""));
      reason = parsed ? `${parsed.name}(${parsed.args.join(", ")})` : m ? m[1] : String(e?.shortMessage ?? e);
    }
    // 2) Send it anyway with a fixed gas limit, so the failed attempt is mined and visible
    //    on the ledger (status 0) - exactly what happens if someone forces it on Besu.
    //    A Hardhat node mines the reverted transaction but answers the RPC call with an
    //    error, so the hash is taken from the latest block.
    const t0 = performance.now();
    const before = await ethers.provider.getBlockNumber();
    let hash: string | undefined;
    try {
      const tx = await contract.connect(actors[k])[fn](...args, { gasLimit: 300_000 });
      hash = tx.hash;
      await tx.wait();
    } catch {
      /* expected: reverted */
    }
    if (!hash) {
      const block = await ethers.provider.getBlock("latest", true);
      const target = (await contract.getAddress()).toLowerCase();
      const mined = block && block.number > before
        ? block.prefetchedTransactions.find((t) => t.from === actors[k].address && t.to?.toLowerCase() === target)
        : undefined;
      hash = mined?.hash;
    }
    const rc = hash ? await ethers.provider.getTransactionReceipt(hash) : null;
    const ms = performance.now() - t0;
    console.log(`\n[${String(step).padStart(2)}] ${who(k)}`);
    console.log(`     action : ${action}`);
    console.log(`     tx     : ${hash ?? "(not mined)"}  (block ${rc?.blockNumber ?? "-"})`);
    console.log(`     gas    : ${rc?.gasUsed}   confirmation: ${ms.toFixed(1)} ms (Hardhat automine)`);
    console.log(`     result : REJECTED by the contract - revert ${reason}; status ${rc?.status} (no state change)`);
    rows.push({ step, actor: ACTOR_LABELS[k], action, hash: hash ?? "(not mined)", gasUsed: rc?.gasUsed ?? 0n, ms, ok: false });
  }

  // ------------------------------------------------------------------ scenario
  const amount = TND("2500.000");
  const threshold = await payments.CONTROLLER_THRESHOLD();
  console.log(`\nOrder value ${fmtTND(amount)} > controller threshold ${fmtTND(threshold)} -> controller co-signature required.`);

  await send("finance", `createOrder(campaign, allocation, supplier, rep, ${fmtTND(amount)}, itemsHash)`,
    procurement.connect(actors.finance).createOrder(
      sha("campaign:food-parcels-kasserine-2026"), sha("allocation:food-purchases"),
      actors.supplier.address, actors.rep.address, amount, sha("items:200 food parcels; delivery Kasserine")));
  const orderId = await procurement.orderCount();

  await send("supplier", `acceptOrder(#${orderId})`, procurement.connect(actors.supplier).acceptOrder(orderId));
  await send("supplier", `submitDeliveryReceipt(#${orderId}, receiptHash)`,
    procurement.connect(actors.supplier).submitDeliveryReceipt(orderId, sha("delivery-receipt:200 parcels signed at school")));

  await sendExpectRevert("finance", `requestPayment(#${orderId})  <-- BEFORE the representative co-signed`,
    payments, "requestPayment", [orderId]);

  await send("rep", `confirmDelivery(#${orderId})  - co-signs the receipt`, procurement.connect(actors.rep).confirmDelivery(orderId));
  await send("supplier", `submitInvoice(#${orderId}, invoiceHash)`,
    procurement.connect(actors.supplier).submitInvoice(orderId, sha("invoice:INV-2026-118 2500.000 TND")));
  await send("finance", `verifyInvoice(#${orderId})`, procurement.connect(actors.finance).verifyInvoice(orderId));
  await send("finance", `requestPayment(#${orderId})`, payments.connect(actors.finance).requestPayment(orderId));
  const paymentId = await payments.paymentCount();
  await send("treasurer", `approveAsTreasurer(#${paymentId})`, payments.connect(actors.treasurer).approveAsTreasurer(paymentId));
  await send("controller", `approveAsController(#${paymentId})`, payments.connect(actors.controller).approveAsController(paymentId));
  console.log("\n     ... the partner bank makes the real TND transfer in its own system (off-chain) ...");
  const bankRef = sha("bank-ref:TRF-2026-12-06-000123");
  await send("bank", `settlePayment(#${paymentId}, bankReferenceHash)`, payments.connect(actors.bank).settlePayment(paymentId, bankRef));

  // ------------------------------------------------------------------ final state
  const o = await procurement.getOrder(orderId);
  const p = await payments.getPayment(paymentId);
  console.log("\n--------------------------------------------------------------------------------");
  console.log(" Final state (read from the ledger)");
  console.log("--------------------------------------------------------------------------------");
  console.log(` Order   #${orderId}: status ${ORDER_STATUS[Number(o.status)]}, receipt ${EVIDENCE_STATUS[Number(o.receiptStatus)]}, invoice ${EVIDENCE_STATUS[Number(o.invoiceStatus)]}, amount ${fmtTND(o.totalAmount)}`);
  console.log(` Payment #${paymentId}: status ${PAYMENT_STATUS[Number(p.status)]}, amount ${fmtTND(p.amount)}, needsController ${p.needsController}`);
  console.log(`   requested by ${p.requestedBy}, treasurer ${p.treasurerApproval}, controller ${p.controllerApproval}`);
  console.log(`   bank reference hash ${p.bankReferenceHash}`);

  const okRows = rows.filter((r) => r.ok);
  const totalGas = okRows.reduce((a, r) => a + r.gasUsed, 0n);
  const times = okRows.map((r) => r.ms);
  console.log("\n--------------------------------------------------------------------------------");
  console.log(" Summary");
  console.log("--------------------------------------------------------------------------------");
  console.log(` Successful transactions (order -> settlement): ${okRows.length}`);
  console.log(` Rejected attempts mined with status 0:          ${rows.length - okRows.length}`);
  console.log(` Gas used by the successful transactions:        ${totalGas}`);
  console.log(` Confirmation time, Hardhat automine (ms):       min ${Math.min(...times).toFixed(1)}, ` +
    `mean ${(times.reduce((a, b) => a + b, 0) / times.length).toFixed(1)}, max ${Math.max(...times).toFixed(1)}`);
  console.log(" NOTE: local automine timing, not Besu/QBFT consensus performance (not measured).");
  console.log("\n step | actor                      | gas     | ms     | result   | tx hash");
  for (const r of rows) {
    console.log(` ${String(r.step).padStart(4)} | ${r.actor.padEnd(26)} | ${String(r.gasUsed).padStart(7)} | ${r.ms.toFixed(1).padStart(6)} | ${(r.ok ? "success" : "REJECTED").padEnd(8)} | ${r.hash}`);
  }
}

const ROLE_NAMES: Record<string, string> = Object.fromEntries(
  ["NGO_FINANCE_ROLE", "TREASURER_ROLE", "BANK_ROLE", "CONTROLLER_ROLE", "SUPPLIER_ROLE", "BENEFICIARY_REP_ROLE", "AUDITOR_ROLE"]
    .map((n) => [ethers.id(n), n]));

function fmtArg(a: unknown): string {
  if (typeof a === "bigint") return a.toString();
  const s = String(a);
  return ROLE_NAMES[s] ?? s.slice(0, 12);
}

function events(rc: TransactionReceipt, ifaces: Interface[]): string[] {
  const out: string[] = [];
  for (const log of rc.logs) {
    for (const i of ifaces) {
      try {
        const ev = i.parseLog(log);
        if (ev) {
          out.push(`${ev.name}(${ev.args.map(fmtArg).join(", ")})`);
          break;
        }
      } catch {
        /* not this contract */
      }
    }
  }
  return out.length ? out : ["(no event)"];
}

async function load() {
  const file = path.join(__dirname, "..", "deployments", `${network.name}.json`);
  if (fs.existsSync(file)) {
    const d = JSON.parse(fs.readFileSync(file, "utf8"));
    const code = await ethers.provider.getCode(d.contracts.AmenaPayments);
    if (code !== "0x") {
      console.log(`Using deployment from ${path.relative(process.cwd(), file)} (${d.deployedAt})`);
      const signers = await ethers.getSigners();
      const keys = Object.keys(ACTOR_LABELS) as ActorKey[];
      const actors = Object.fromEntries(keys.map((k, i) => [k, signers[i]])) as Record<ActorKey, (typeof signers)[number]>;
      return {
        roles: (await ethers.getContractAt("AmenaRoles", d.contracts.AmenaRoles)) as unknown as AmenaRoles,
        procurement: (await ethers.getContractAt("AmenaProcurement", d.contracts.AmenaProcurement)) as unknown as AmenaProcurement,
        payments: (await ethers.getContractAt("AmenaPayments", d.contracts.AmenaPayments)) as unknown as AmenaPayments,
        actors,
      };
    }
  }
  console.log("No deployment found on this node: deploying now.");
  return deployAmena();
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
