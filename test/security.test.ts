import { expect } from "chai";
import { loadFixture } from "@nomicfoundation/hardhat-network-helpers";
import {
  ALLOCATION, CAMPAIGN, ITEMS, TND, deployAmena, deliveredOrder, docHash, issueAndSubmitReceipt, issueOrder,
  payableOrder, requestedPayment, type Amena,
} from "./fixtures";

/**
 * Unauthorized-operation suite (KPI "unauthorized-operation rejection rate").
 * Each case is ONE operation that the AMENA rules forbid. The case passes when the
 * operation is rejected (reverted) by the contracts. The same file is run against
 * contracts v1 (tag v1-before-audit) and v2 (tag v2-after-audit).
 *
 * Groups:  W = wrong role on a restricted function
 *          B = business-rule bypass
 *          A = attacks found during the security audit (docs/AUDIT.md)
 */
type Case = { id: string; title: string; attack: (f: Amena) => Promise<unknown> };

const R = docHash("reason");
const REF = docHash("bank-ref");

const cases: Case[] = [
  // ---------------------------------------------------------------- wrong role
  { id: "W01", title: "outsider issues a purchase order", attack: async (f) =>
      f.procurement.connect(f.outsider).createOrder(CAMPAIGN, ALLOCATION, f.supplier.address, f.rep.address, TND(10), ITEMS) },
  { id: "W02", title: "another supplier accepts the order", attack: async (f) => {
      const id = await issueOrder(f); return f.procurement.connect(f.supplier2).acceptOrder(id); } },
  { id: "W03", title: "treasurer cancels an order", attack: async (f) => {
      const id = await issueOrder(f); return f.procurement.connect(f.treasurer).cancelOrder(id); } },
  { id: "W04", title: "another supplier submits the delivery receipt", attack: async (f) => {
      const id = await issueOrder(f); await f.procurement.connect(f.supplier).acceptOrder(id);
      return f.procurement.connect(f.supplier2).submitDeliveryReceipt(id, docHash("r")); } },
  { id: "W05", title: "a different representative confirms the delivery", attack: async (f) => {
      const id = await issueAndSubmitReceipt(f); return f.procurement.connect(f.rep2).confirmDelivery(id); } },
  { id: "W06", title: "supplier disputes (or confirms) its own delivery", attack: async (f) => {
      const id = await issueAndSubmitReceipt(f); return f.procurement.connect(f.supplier).disputeDelivery(id, R); } },
  { id: "W07", title: "finance officer resolves a dispute", attack: async (f) => {
      const id = await issueAndSubmitReceipt(f); await f.procurement.connect(f.rep).disputeDelivery(id, R);
      return f.procurement.connect(f.finance).resolveDispute(id, true); } },
  { id: "W08", title: "another supplier submits the invoice", attack: async (f) => {
      const id = await deliveredOrder(f); return f.procurement.connect(f.supplier2).submitInvoice(id, docHash("i")); } },
  { id: "W09", title: "supplier verifies its own invoice", attack: async (f) => {
      const id = await deliveredOrder(f); await f.procurement.connect(f.supplier).submitInvoice(id, docHash("i"));
      return f.procurement.connect(f.supplier).verifyInvoice(id); } },
  { id: "W10", title: "supplier rejects an invoice", attack: async (f) => {
      const id = await deliveredOrder(f); await f.procurement.connect(f.supplier).submitInvoice(id, docHash("i"));
      return f.procurement.connect(f.supplier).rejectInvoice(id, R); } },
  { id: "W11", title: "treasurer requests a payment", attack: async (f) => {
      const id = await payableOrder(f); return f.payments.connect(f.treasurer).requestPayment(id); } },
  { id: "W12", title: "finance officer (no treasurer role) approves as treasurer", attack: async (f) => {
      const { paymentId } = await requestedPayment(f); return f.payments.connect(f.finance2).approveAsTreasurer(paymentId); } },
  { id: "W13", title: "treasurer approves as controller", attack: async (f) => {
      const { paymentId } = await requestedPayment(f); return f.payments.connect(f.treasurer).approveAsController(paymentId); } },
  { id: "W14", title: "supplier rejects a payment", attack: async (f) => {
      const { paymentId } = await requestedPayment(f); return f.payments.connect(f.supplier).rejectPayment(paymentId, R); } },
  { id: "W15", title: "treasurer settles a payment", attack: async (f) => {
      const { paymentId } = await requestedPayment(f, TND(500));
      await f.payments.connect(f.treasurer).approveAsTreasurer(paymentId);
      return f.payments.connect(f.treasurer).settlePayment(paymentId, REF); } },
  { id: "W16", title: "non-admin grants the treasurer role", attack: async (f) =>
      f.roles.connect(f.finance).grantRole(f.ROLE.TREASURER, f.outsider.address) },
  { id: "W17", title: "admin approves a supplier (bank-only)", attack: async (f) =>
      f.roles.connect(f.admin).grantRole(f.ROLE.SUPPLIER, f.outsider.address) },

  // ---------------------------------------------------------------- business rules
  { id: "B01", title: "payment requested before the representative co-signed", attack: async (f) => {
      const id = await issueAndSubmitReceipt(f); return f.payments.connect(f.finance).requestPayment(id); } },
  { id: "B02", title: "payment requested before the invoice is verified", attack: async (f) => {
      const id = await deliveredOrder(f); await f.procurement.connect(f.supplier).submitInvoice(id, docHash("i"));
      return f.payments.connect(f.finance).requestPayment(id); } },
  { id: "B03", title: "requester approves own payment", attack: async (f) => {
      await f.roles.connect(f.admin).grantRole(f.ROLE.TREASURER, f.finance.address);
      const { paymentId } = await requestedPayment(f, TND(500));
      return f.payments.connect(f.finance).approveAsTreasurer(paymentId); } },
  { id: "B04", title: "payment above 1,000 TND settled without the controller", attack: async (f) => {
      const { paymentId } = await requestedPayment(f, TND(2500));
      await f.payments.connect(f.treasurer).approveAsTreasurer(paymentId);
      return f.payments.connect(f.bank).settlePayment(paymentId, REF); } },
  { id: "B05", title: "same person approves as treasurer and as controller", attack: async (f) => {
      await f.roles.connect(f.admin).grantRole(f.ROLE.CONTROLLER, f.treasurer.address);
      const { paymentId } = await requestedPayment(f, TND(2500));
      await f.payments.connect(f.treasurer).approveAsTreasurer(paymentId);
      return f.payments.connect(f.treasurer).approveAsController(paymentId); } },
  { id: "B06", title: "second payment for the same order", attack: async (f) => {
      const { orderId } = await requestedPayment(f); return f.payments.connect(f.finance2).requestPayment(orderId); } },

  // ---------------------------------------------------------------- audit findings
  { id: "A01", title: "[AUD-01] payment requested for a supplier suspended after delivery", attack: async (f) => {
      const id = await payableOrder(f, TND(500));
      await f.roles.connect(f.bank).revokeRole(f.ROLE.SUPPLIER, f.supplier.address);
      return f.payments.connect(f.finance).requestPayment(id); } },
  { id: "A02", title: "[AUD-01] approved payment settled after the supplier was suspended", attack: async (f) => {
      const { paymentId } = await requestedPayment(f, TND(500));
      await f.payments.connect(f.treasurer).approveAsTreasurer(paymentId);
      await f.roles.connect(f.bank).revokeRole(f.ROLE.SUPPLIER, f.supplier.address);
      return f.payments.connect(f.bank).settlePayment(paymentId, REF); } },
  { id: "A03", title: "[AUD-01] suspended supplier submits a delivery receipt", attack: async (f) => {
      const id = await issueOrder(f); await f.procurement.connect(f.supplier).acceptOrder(id);
      await f.roles.connect(f.bank).revokeRole(f.ROLE.SUPPLIER, f.supplier.address);
      return f.procurement.connect(f.supplier).submitDeliveryReceipt(id, docHash("r")); } },
  { id: "A04", title: "[AUD-01] suspended supplier submits an invoice", attack: async (f) => {
      const id = await deliveredOrder(f);
      await f.roles.connect(f.bank).revokeRole(f.ROLE.SUPPLIER, f.supplier.address);
      return f.procurement.connect(f.supplier).submitInvoice(id, docHash("i")); } },
  { id: "A05", title: "[AUD-03] revoked representative confirms a delivery", attack: async (f) => {
      const id = await issueAndSubmitReceipt(f);
      await f.roles.connect(f.admin).revokeRole(f.ROLE.BENEFICIARY_REP, f.rep.address);
      return f.procurement.connect(f.rep).confirmDelivery(id); } },
  { id: "A06", title: "[AUD-02] bank approves itself as a supplier", attack: async (f) =>
      f.roles.connect(f.bank).grantRole(f.ROLE.SUPPLIER, f.bank.address) },
  { id: "A07", title: "[AUD-02] supplier made representative confirms its own delivery", attack: async (f) => {
      await f.roles.connect(f.admin).grantRole(f.ROLE.BENEFICIARY_REP, f.supplier.address);
      await f.procurement.connect(f.finance).createOrder(CAMPAIGN, ALLOCATION, f.supplier.address, f.supplier.address, TND(900), ITEMS);
      const id = await f.procurement.orderCount();
      await f.procurement.connect(f.supplier).acceptOrder(id);
      await f.procurement.connect(f.supplier).submitDeliveryReceipt(id, docHash("r"));
      return f.procurement.connect(f.supplier).confirmDelivery(id); } },
  { id: "A08", title: "[AUD-02] finance officer approved as supplier orders from himself", attack: async (f) => {
      await f.roles.connect(f.bank).grantRole(f.ROLE.SUPPLIER, f.finance.address);
      return f.procurement.connect(f.finance).createOrder(CAMPAIGN, ALLOCATION, f.finance.address, f.rep.address, TND(900), ITEMS); } },
  { id: "A09", title: "[AUD-04] admin grants itself the bank role", attack: async (f) =>
      f.roles.connect(f.admin).grantRole(f.ROLE.BANK, f.admin.address) },
  { id: "A10", title: "[AUD-05] admin renounces the last admin role (governance lost)", attack: async (f) =>
      f.roles.connect(f.admin).renounceRole(f.ROLE.ADMIN, f.admin.address) },
];

describe("Unauthorized operations (must all be rejected)", function () {
  for (const c of cases) {
    it(`${c.id} rejects: ${c.title}`, async function () {
      const f = await loadFixture(deployAmena);
      await expect(c.attack(f)).to.be.reverted;
    });
  }
});
