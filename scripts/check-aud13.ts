/**
 * AUD-13 check (liveness): can an order get stuck when the beneficiary representative never
 * confirms or disputes a submitted delivery receipt? Read-only check of the current contracts (v2);
 * nothing is changed. Every path out of `receiptStatus == Submitted` is tried with staticCall.
 *
 *   npx hardhat run scripts/check-aud13.ts      (output saved in docs/results/aud13-check.txt)
 */
import { ethers } from "hardhat";
import { deployAmena } from "./deploy";

const sha = (s: string) => ethers.sha256(ethers.toUtf8Bytes(s));
const EVIDENCE = ["None", "Submitted", "Verified", "Disputed", "Rejected"];
const STATUS = ["Issued", "Accepted", "Delivered", "Cancelled"];

async function attempt(label: string, call: () => Promise<unknown>, iface: { parseError(d: string): { name: string } | null }) {
  try {
    await call();
    console.log(`  ALLOWED   ${label}`);
    return true;
  } catch (e: unknown) {
    const data = (e as { data?: string }).data;
    let reason = (e as Error).message.split("\n")[0];
    if (data) { const p = iface.parseError(data); if (p) reason = p.name; }
    console.log(`  REVERTS   ${label}  -> ${reason}`);
    return false;
  }
}

async function main() {
  const { roles, procurement, payments, actors } = await deployAmena(() => {});
  const ifaces = { parseError: (d: string) => procurement.interface.parseError(d) ?? payments.interface.parseError(d) ?? roles.interface.parseError(d) };

  const newOrder = async () => {
    await (await procurement.connect(actors.finance).createOrder(sha("campaign"), sha("allocation"),
      actors.supplier.address, actors.rep.address, 2_500_000n, sha("items"))).wait();
    const id = await procurement.orderCount();
    await (await procurement.connect(actors.supplier).acceptOrder(id)).wait();
    await (await procurement.connect(actors.supplier).submitDeliveryReceipt(id, sha("receipt"))).wait();
    return id;
  };
  const show = async (id: bigint) => {
    const o = await procurement.getOrder(id);
    console.log(`  state: order ${STATUS[Number(o.status)]}, receipt ${EVIDENCE[Number(o.receiptStatus)]}`);
  };
  const tryAll = async (id: bigint) => {
    let ways = 0;
    if (await attempt("finance officer: cancelOrder", () => procurement.connect(actors.finance).cancelOrder.staticCall(id), ifaces)) ways++;
    if (await attempt("controller: resolveDispute(accepted=true)", () => procurement.connect(actors.controller).resolveDispute.staticCall(id, true), ifaces)) ways++;
    if (await attempt("controller: resolveDispute(accepted=false)", () => procurement.connect(actors.controller).resolveDispute.staticCall(id, false), ifaces)) ways++;
    if (await attempt("controller: confirmDelivery", () => procurement.connect(actors.controller).confirmDelivery.staticCall(id), ifaces)) ways++;
    if (await attempt("finance officer: confirmDelivery", () => procurement.connect(actors.finance).confirmDelivery.staticCall(id), ifaces)) ways++;
    if (await attempt("supplier: submitDeliveryReceipt again", () => procurement.connect(actors.supplier).submitDeliveryReceipt.staticCall(id, sha("receipt-2")), ifaces)) ways++;
    if (await attempt("finance officer: requestPayment", () => payments.connect(actors.finance).requestPayment.staticCall(id), ifaces)) ways++;
    return ways;
  };

  console.log("AUD-13 check on the current contracts (v2), Hardhat in-process network\n");
  console.log("Case 1: receipt Submitted, the representative does nothing");
  const a = await newOrder();
  await show(a);
  const waysA = await tryAll(a);
  await attempt("representative: confirmDelivery (the only way out)", () => procurement.connect(actors.rep).confirmDelivery.staticCall(a), ifaces);
  console.log(`  => ${waysA} way(s) out for anyone else than the named representative\n`);

  console.log("Case 2: receipt Submitted, then the representative's role is revoked by the admin");
  const b = await newOrder();
  await (await roles.connect(actors.admin).revokeRole(await roles.BENEFICIARY_REP_ROLE(), actors.rep.address)).wait();
  await show(b);
  const waysB = await tryAll(b);
  await attempt("representative (revoked): confirmDelivery", () => procurement.connect(actors.rep).confirmDelivery.staticCall(b), ifaces);
  await attempt("representative (revoked): disputeDelivery", () => procurement.connect(actors.rep).disputeDelivery.staticCall(b, sha("reason")), ifaces);
  console.log(`  => ${waysB} way(s) out; only that same representative, holding the role again, can unblock it; no function reassigns the representative or ends the order by timeout\n`);

  console.log("Other orders are not affected: each order is independent (role granted again, new order):");
  await (await roles.connect(actors.admin).grantRole(await roles.BENEFICIARY_REP_ROLE(), actors.rep.address)).wait();
  const c = await newOrder();
  await attempt(`new order #${c}: representative confirmDelivery`, () => procurement.connect(actors.rep).confirmDelivery.staticCall(c), ifaces);
}

main().catch((e) => { console.error(e); process.exit(1); });
