import { expect } from "chai";
import { loadFixture } from "@nomicfoundation/hardhat-network-helpers";
import type { ContractTransactionResponse } from "ethers";
import {
  ALLOCATION, CAMPAIGN, ITEMS, OrderStatus, PaymentStatus, TND, deployAmena, docHash, type Amena,
} from "./fixtures";

/**
 * Full scenario "pay a supplier only after verified delivery" (ARCHITECTURE.md §5),
 * from order creation to bank settlement. Every mined transaction is counted.
 */
async function runScenario(f: Amena, amount: bigint) {
  const { procurement, payments, finance, supplier, rep, treasurer, controller, bank } = f;
  const mined: { step: string; gasUsed: bigint }[] = [];
  const send = async (step: string, tx: Promise<ContractTransactionResponse>) => {
    const receipt = await (await tx).wait();
    expect(receipt!.status).to.equal(1);
    mined.push({ step, gasUsed: receipt!.gasUsed });
  };

  await send("createOrder", procurement.connect(finance).createOrder(CAMPAIGN, ALLOCATION, supplier.address, rep.address, amount, ITEMS));
  const orderId = await procurement.orderCount();
  await send("acceptOrder", procurement.connect(supplier).acceptOrder(orderId));
  await send("submitDeliveryReceipt", procurement.connect(supplier).submitDeliveryReceipt(orderId, docHash("receipt")));

  // Rejected attempt: request before co-signature. Reverts, nothing is mined.
  await expect(payments.connect(finance).requestPayment(orderId))
    .to.be.revertedWithCustomError(payments, "OrderNotPayable").withArgs(orderId);

  await send("confirmDelivery", procurement.connect(rep).confirmDelivery(orderId));
  await send("submitInvoice", procurement.connect(supplier).submitInvoice(orderId, docHash("invoice")));
  await send("verifyInvoice", procurement.connect(finance).verifyInvoice(orderId));
  await send("requestPayment", payments.connect(finance).requestPayment(orderId));
  const paymentId = await payments.paymentCount();
  await send("approveAsTreasurer", payments.connect(treasurer).approveAsTreasurer(paymentId));
  if ((await payments.getPayment(paymentId)).needsController) {
    await send("approveAsController", payments.connect(controller).approveAsController(paymentId));
  }
  await send("settlePayment", payments.connect(bank).settlePayment(paymentId, docHash("bank-ref")));

  return { orderId, paymentId, mined };
}

describe("Scenario: pay a supplier only after verified delivery", function () {
  it("above 1,000 TND (2,500 TND): 10 transactions, controller co-signs, settled", async function () {
    const f = await loadFixture(deployAmena);
    const { orderId, paymentId, mined } = await runScenario(f, TND(2500));

    expect(mined.map((m) => m.step)).to.deep.equal([
      "createOrder", "acceptOrder", "submitDeliveryReceipt", "confirmDelivery", "submitInvoice",
      "verifyInvoice", "requestPayment", "approveAsTreasurer", "approveAsController", "settlePayment",
    ]);
    expect(mined.length).to.equal(10);

    const o = await f.procurement.getOrder(orderId);
    const p = await f.payments.getPayment(paymentId);
    expect(o.status).to.equal(OrderStatus.Delivered);
    expect(p.status).to.equal(PaymentStatus.Settled);
    expect(p.amount).to.equal(TND(2500));
    expect(p.treasurerApproval).to.equal(f.treasurer.address);
    expect(p.controllerApproval).to.equal(f.controller.address);
    expect(p.requestedBy).to.equal(f.finance.address);
  });

  it("at or below 1,000 TND (800 TND): 9 transactions, no controller, settled", async function () {
    const f = await loadFixture(deployAmena);
    const { paymentId, mined } = await runScenario(f, TND(800));

    expect(mined.map((m) => m.step)).to.not.include("approveAsController");
    expect(mined.length).to.equal(9);
    const p = await f.payments.getPayment(paymentId);
    expect(p.status).to.equal(PaymentStatus.Settled);
    expect(p.controllerApproval).to.equal("0x0000000000000000000000000000000000000000");
  });
});
