import { expect } from "chai";
import { ethers } from "hardhat";
import { loadFixture } from "@nomicfoundation/hardhat-network-helpers";
import {
  ALLOCATION, CAMPAIGN, ITEMS, EvidenceStatus, OrderStatus, TND, deployAmena, deliveredOrder, docHash,
  issueAndSubmitReceipt, issueOrder, payableOrder,
} from "./fixtures";

describe("AmenaProcurement", function () {
  describe("happy path", function () {
    it("issue -> accept -> receipt -> co-sign -> invoice -> verify makes the order payable", async function () {
      const f = await loadFixture(deployAmena);
      const { procurement, finance, supplier, rep } = f;

      await expect(procurement.connect(finance).createOrder(CAMPAIGN, ALLOCATION, supplier.address, rep.address, TND(2500), ITEMS))
        .to.emit(procurement, "OrderIssued")
        .withArgs(1n, CAMPAIGN, ALLOCATION, supplier.address, TND(2500));
      await expect(procurement.connect(supplier).acceptOrder(1)).to.emit(procurement, "OrderAccepted").withArgs(1n);
      const receipt = docHash("receipt:1");
      await expect(procurement.connect(supplier).submitDeliveryReceipt(1, receipt))
        .to.emit(procurement, "DeliveryReceiptSubmitted").withArgs(1n, receipt);
      await expect(procurement.connect(rep).confirmDelivery(1))
        .to.emit(procurement, "DeliveryConfirmed").withArgs(1n, rep.address);
      const invoice = docHash("invoice:1");
      await expect(procurement.connect(supplier).submitInvoice(1, invoice))
        .to.emit(procurement, "InvoiceSubmitted").withArgs(1n, invoice);
      expect(await procurement.isPayable(1)).to.equal(false);
      await expect(procurement.connect(finance).verifyInvoice(1))
        .to.emit(procurement, "InvoiceVerified").withArgs(1n, finance.address);

      const o = await procurement.getOrder(1);
      expect(o.status).to.equal(OrderStatus.Delivered);
      expect(o.receiptStatus).to.equal(EvidenceStatus.Verified);
      expect(o.invoiceStatus).to.equal(EvidenceStatus.Verified);
      expect(o.issuedBy).to.equal(finance.address);
      expect(o.totalAmount).to.equal(TND(2500));
      expect(await procurement.isPayable(1)).to.equal(true);
    });

    it("finance officer cancels an issued or accepted order", async function () {
      const f = await loadFixture(deployAmena);
      const id = await issueOrder(f);
      await expect(f.procurement.connect(f.finance).cancelOrder(id))
        .to.emit(f.procurement, "OrderCancelled").withArgs(id, f.finance.address);
      expect((await f.procurement.getOrder(id)).status).to.equal(OrderStatus.Cancelled);

      const id2 = await issueOrder(f);
      await f.procurement.connect(f.supplier).acceptOrder(id2);
      await f.procurement.connect(f.finance).cancelOrder(id2);
      expect((await f.procurement.getOrder(id2)).status).to.equal(OrderStatus.Cancelled);
    });
  });

  describe("disputed delivery", function () {
    it("a disputed receipt blocks delivery; controller accepts -> Delivered", async function () {
      const f = await loadFixture(deployAmena);
      const id = await issueAndSubmitReceipt(f);
      const reason = docHash("dispute: 40 parcels missing");
      await expect(f.procurement.connect(f.rep).disputeDelivery(id, reason))
        .to.emit(f.procurement, "DeliveryDisputed").withArgs(id, f.rep.address, reason);
      expect((await f.procurement.getOrder(id)).receiptStatus).to.equal(EvidenceStatus.Disputed);
      // While disputed: no invoice, no confirmation, no cancellation
      await expect(f.procurement.connect(f.supplier).submitInvoice(id, docHash("inv")))
        .to.be.revertedWithCustomError(f.procurement, "InvalidOrderStatus");
      await expect(f.procurement.connect(f.rep).confirmDelivery(id))
        .to.be.revertedWithCustomError(f.procurement, "InvalidEvidenceStatus").withArgs(EvidenceStatus.Disputed);
      await expect(f.procurement.connect(f.finance).cancelOrder(id))
        .to.be.revertedWithCustomError(f.procurement, "InvalidEvidenceStatus").withArgs(EvidenceStatus.Disputed);

      await expect(f.procurement.connect(f.controller).resolveDispute(id, true))
        .to.emit(f.procurement, "DisputeResolved").withArgs(id, f.controller.address, true);
      const o = await f.procurement.getOrder(id);
      expect(o.receiptStatus).to.equal(EvidenceStatus.Verified);
      expect(o.status).to.equal(OrderStatus.Delivered);
    });

    it("controller rejects the disputed receipt -> supplier resubmits -> rep confirms", async function () {
      const f = await loadFixture(deployAmena);
      const id = await issueAndSubmitReceipt(f);
      await f.procurement.connect(f.rep).disputeDelivery(id, docHash("dispute"));
      await f.procurement.connect(f.controller).resolveDispute(id, false);
      let o = await f.procurement.getOrder(id);
      expect(o.receiptStatus).to.equal(EvidenceStatus.Rejected);
      expect(o.status).to.equal(OrderStatus.Accepted);
      expect(await f.procurement.isPayable(id)).to.equal(false);

      const newReceipt = docHash("receipt v2");
      await f.procurement.connect(f.supplier).submitDeliveryReceipt(id, newReceipt);
      await f.procurement.connect(f.rep).confirmDelivery(id);
      o = await f.procurement.getOrder(id);
      expect(o.receiptHash).to.equal(newReceipt);
      expect(o.status).to.equal(OrderStatus.Delivered);
    });

    it("rejects: resolveDispute when nothing is disputed", async function () {
      const f = await loadFixture(deployAmena);
      const id = await issueAndSubmitReceipt(f);
      await expect(f.procurement.connect(f.controller).resolveDispute(id, true))
        .to.be.revertedWithCustomError(f.procurement, "InvalidEvidenceStatus").withArgs(EvidenceStatus.Submitted);
    });
  });

  describe("rejected invoice", function () {
    it("finance officer rejects the invoice with a reason; supplier resubmits; then verified", async function () {
      const f = await loadFixture(deployAmena);
      const id = await deliveredOrder(f);
      await f.procurement.connect(f.supplier).submitInvoice(id, docHash("invoice: 2,700 TND (wrong)"));
      const reason = docHash("reason: amount differs from order");
      await expect(f.procurement.connect(f.finance).rejectInvoice(id, reason))
        .to.emit(f.procurement, "InvoiceRejected").withArgs(id, f.finance.address, reason);
      expect((await f.procurement.getOrder(id)).invoiceStatus).to.equal(EvidenceStatus.Rejected);
      expect(await f.procurement.isPayable(id)).to.equal(false);
      await expect(f.procurement.connect(f.finance).verifyInvoice(id))
        .to.be.revertedWithCustomError(f.procurement, "InvalidEvidenceStatus").withArgs(EvidenceStatus.Rejected);

      const fixed = docHash("invoice: 2,500 TND");
      await f.procurement.connect(f.supplier).submitInvoice(id, fixed);
      await f.procurement.connect(f.finance).verifyInvoice(id);
      const o = await f.procurement.getOrder(id);
      expect(o.invoiceHash).to.equal(fixed);
      expect(await f.procurement.isPayable(id)).to.equal(true);
    });

    it("rejects: invoice submitted twice without a rejection in between", async function () {
      const f = await loadFixture(deployAmena);
      const id = await deliveredOrder(f);
      await f.procurement.connect(f.supplier).submitInvoice(id, docHash("inv"));
      await expect(f.procurement.connect(f.supplier).submitInvoice(id, docHash("inv2")))
        .to.be.revertedWithCustomError(f.procurement, "InvalidEvidenceStatus").withArgs(EvidenceStatus.Submitted);
    });

    it("rejects: invoice before delivery is confirmed", async function () {
      const f = await loadFixture(deployAmena);
      const id = await issueAndSubmitReceipt(f);
      await expect(f.procurement.connect(f.supplier).submitInvoice(id, docHash("inv")))
        .to.be.revertedWithCustomError(f.procurement, "InvalidOrderStatus").withArgs(OrderStatus.Accepted);
    });
  });

  describe("suspended supplier", function () {
    it("rejects: order to a supplier the bank has suspended", async function () {
      const f = await loadFixture(deployAmena);
      await f.roles.connect(f.bank).revokeRole(f.ROLE.SUPPLIER, f.supplier.address);
      await expect(f.procurement.connect(f.finance).createOrder(CAMPAIGN, ALLOCATION, f.supplier.address, f.rep.address, TND(100), ITEMS))
        .to.be.revertedWithCustomError(f.procurement, "MissingRole").withArgs(f.ROLE.SUPPLIER, f.supplier.address);
    });

    it("rejects: a supplier suspended after the order was issued cannot accept it", async function () {
      const f = await loadFixture(deployAmena);
      const id = await issueOrder(f);
      await f.roles.connect(f.bank).revokeRole(f.ROLE.SUPPLIER, f.supplier.address);
      await expect(f.procurement.connect(f.supplier).acceptOrder(id))
        .to.be.revertedWithCustomError(f.procurement, "MissingRole").withArgs(f.ROLE.SUPPLIER, f.supplier.address);
    });
  });

  describe("wrong role on every restricted function", function () {
    it("createOrder: only NGO finance officer", async function () {
      const f = await loadFixture(deployAmena);
      for (const s of [f.treasurer, f.controller, f.bank, f.supplier, f.rep, f.auditor, f.admin, f.outsider]) {
        await expect(f.procurement.connect(s).createOrder(CAMPAIGN, ALLOCATION, f.supplier.address, f.rep.address, TND(10), ITEMS))
          .to.be.revertedWithCustomError(f.procurement, "MissingRole").withArgs(f.ROLE.NGO_FINANCE, s.address);
      }
    });

    it("acceptOrder: only the order's supplier", async function () {
      const f = await loadFixture(deployAmena);
      const id = await issueOrder(f);
      for (const s of [f.supplier2, f.finance, f.rep, f.outsider]) {
        await expect(f.procurement.connect(s).acceptOrder(id)).to.be.revertedWithCustomError(f.procurement, "NotOrderSupplier");
      }
    });

    it("cancelOrder: only NGO finance officer", async function () {
      const f = await loadFixture(deployAmena);
      const id = await issueOrder(f);
      for (const s of [f.treasurer, f.supplier, f.controller, f.outsider]) {
        await expect(f.procurement.connect(s).cancelOrder(id))
          .to.be.revertedWithCustomError(f.procurement, "MissingRole").withArgs(f.ROLE.NGO_FINANCE, s.address);
      }
    });

    it("submitDeliveryReceipt: only the order's supplier", async function () {
      const f = await loadFixture(deployAmena);
      const id = await issueOrder(f);
      await f.procurement.connect(f.supplier).acceptOrder(id);
      for (const s of [f.supplier2, f.finance, f.rep, f.outsider]) {
        await expect(f.procurement.connect(s).submitDeliveryReceipt(id, docHash("r")))
          .to.be.revertedWithCustomError(f.procurement, "NotOrderSupplier");
      }
    });

    it("confirmDelivery: only the designated beneficiary representative", async function () {
      const f = await loadFixture(deployAmena);
      const id = await issueAndSubmitReceipt(f);
      for (const s of [f.rep2, f.supplier, f.finance, f.controller, f.outsider]) {
        await expect(f.procurement.connect(s).confirmDelivery(id))
          .to.be.revertedWithCustomError(f.procurement, "NotOrderBeneficiaryRep");
      }
    });

    it("disputeDelivery: only the designated beneficiary representative", async function () {
      const f = await loadFixture(deployAmena);
      const id = await issueAndSubmitReceipt(f);
      for (const s of [f.rep2, f.supplier, f.finance, f.outsider]) {
        await expect(f.procurement.connect(s).disputeDelivery(id, docHash("x")))
          .to.be.revertedWithCustomError(f.procurement, "NotOrderBeneficiaryRep");
      }
    });

    it("resolveDispute: only the independent controller", async function () {
      const f = await loadFixture(deployAmena);
      const id = await issueAndSubmitReceipt(f);
      await f.procurement.connect(f.rep).disputeDelivery(id, docHash("x"));
      for (const s of [f.finance, f.treasurer, f.rep, f.bank, f.auditor, f.outsider]) {
        await expect(f.procurement.connect(s).resolveDispute(id, true))
          .to.be.revertedWithCustomError(f.procurement, "MissingRole").withArgs(f.ROLE.CONTROLLER, s.address);
      }
    });

    it("submitInvoice: only the order's supplier", async function () {
      const f = await loadFixture(deployAmena);
      const id = await deliveredOrder(f);
      for (const s of [f.supplier2, f.finance, f.outsider]) {
        await expect(f.procurement.connect(s).submitInvoice(id, docHash("i")))
          .to.be.revertedWithCustomError(f.procurement, "NotOrderSupplier");
      }
    });

    it("verifyInvoice and rejectInvoice: only NGO finance officer", async function () {
      const f = await loadFixture(deployAmena);
      const id = await deliveredOrder(f);
      await f.procurement.connect(f.supplier).submitInvoice(id, docHash("i"));
      for (const s of [f.supplier, f.treasurer, f.controller, f.bank, f.outsider]) {
        await expect(f.procurement.connect(s).verifyInvoice(id))
          .to.be.revertedWithCustomError(f.procurement, "MissingRole").withArgs(f.ROLE.NGO_FINANCE, s.address);
        await expect(f.procurement.connect(s).rejectInvoice(id, docHash("why")))
          .to.be.revertedWithCustomError(f.procurement, "MissingRole").withArgs(f.ROLE.NGO_FINANCE, s.address);
      }
    });
  });

  describe("state checks", function () {
    it("rejects: receipt before the supplier accepted the order", async function () {
      const f = await loadFixture(deployAmena);
      const id = await issueOrder(f);
      await expect(f.procurement.connect(f.supplier).submitDeliveryReceipt(id, docHash("r")))
        .to.be.revertedWithCustomError(f.procurement, "InvalidOrderStatus").withArgs(OrderStatus.Issued);
    });

    it("rejects: confirmation before a receipt exists", async function () {
      const f = await loadFixture(deployAmena);
      const id = await issueOrder(f);
      await expect(f.procurement.connect(f.rep).confirmDelivery(id))
        .to.be.revertedWithCustomError(f.procurement, "InvalidEvidenceStatus").withArgs(EvidenceStatus.None);
    });

    it("rejects: cancelling a delivered order or a cancelled order", async function () {
      const f = await loadFixture(deployAmena);
      const id = await deliveredOrder(f);
      await expect(f.procurement.connect(f.finance).cancelOrder(id))
        .to.be.revertedWithCustomError(f.procurement, "InvalidOrderStatus").withArgs(OrderStatus.Delivered);
      const id2 = await issueOrder(f);
      await f.procurement.connect(f.finance).cancelOrder(id2);
      await expect(f.procurement.connect(f.finance).cancelOrder(id2))
        .to.be.revertedWithCustomError(f.procurement, "InvalidOrderStatus").withArgs(OrderStatus.Cancelled);
    });

    it("rejects: cancelling while a receipt waits for co-signature", async function () {
      const f = await loadFixture(deployAmena);
      const id = await issueAndSubmitReceipt(f);
      await expect(f.procurement.connect(f.finance).cancelOrder(id))
        .to.be.revertedWithCustomError(f.procurement, "InvalidEvidenceStatus").withArgs(EvidenceStatus.Submitted);
    });

    it("rejects: a second delivery receipt while one is pending (Submitted) or disputed", async function () {
      const f = await loadFixture(deployAmena);
      const id = await issueAndSubmitReceipt(f);
      await expect(f.procurement.connect(f.supplier).submitDeliveryReceipt(id, docHash("receipt v2")))
        .to.be.revertedWithCustomError(f.procurement, "InvalidEvidenceStatus").withArgs(EvidenceStatus.Submitted);
      await f.procurement.connect(f.rep).disputeDelivery(id, docHash("dispute"));
      await expect(f.procurement.connect(f.supplier).submitDeliveryReceipt(id, docHash("receipt v3")))
        .to.be.revertedWithCustomError(f.procurement, "InvalidEvidenceStatus").withArgs(EvidenceStatus.Disputed);
      expect((await f.procurement.getOrder(id)).receiptHash).to.equal(docHash(`receipt:${id}`));
    });

    it("rejects: accepting an order twice", async function () {
      const f = await loadFixture(deployAmena);
      const id = await issueOrder(f);
      await f.procurement.connect(f.supplier).acceptOrder(id);
      await expect(f.procurement.connect(f.supplier).acceptOrder(id))
        .to.be.revertedWithCustomError(f.procurement, "InvalidOrderStatus").withArgs(OrderStatus.Accepted);
    });
  });

  describe("invalid inputs", function () {
    it("rejects: zero amount", async function () {
      const f = await loadFixture(deployAmena);
      await expect(f.procurement.connect(f.finance).createOrder(CAMPAIGN, ALLOCATION, f.supplier.address, f.rep.address, 0, ITEMS))
        .to.be.revertedWithCustomError(f.procurement, "InvalidInput");
    });

    it("rejects: zero campaign id, allocation id or items hash", async function () {
      const f = await loadFixture(deployAmena);
      const Z = ethers.ZeroHash;
      const c = f.procurement.connect(f.finance);
      await expect(c.createOrder(Z, ALLOCATION, f.supplier.address, f.rep.address, TND(1), ITEMS)).to.be.revertedWithCustomError(f.procurement, "InvalidInput");
      await expect(c.createOrder(CAMPAIGN, Z, f.supplier.address, f.rep.address, TND(1), ITEMS)).to.be.revertedWithCustomError(f.procurement, "InvalidInput");
      await expect(c.createOrder(CAMPAIGN, ALLOCATION, f.supplier.address, f.rep.address, TND(1), Z)).to.be.revertedWithCustomError(f.procurement, "InvalidInput");
    });

    it("rejects: zero address as supplier or beneficiary representative", async function () {
      const f = await loadFixture(deployAmena);
      const c = f.procurement.connect(f.finance);
      await expect(c.createOrder(CAMPAIGN, ALLOCATION, ethers.ZeroAddress, f.rep.address, TND(1), ITEMS)).to.be.reverted;
      await expect(c.createOrder(CAMPAIGN, ALLOCATION, f.supplier.address, ethers.ZeroAddress, TND(1), ITEMS)).to.be.reverted;
    });

    it("rejects: beneficiary representative without BENEFICIARY_REP_ROLE", async function () {
      const f = await loadFixture(deployAmena);
      await expect(f.procurement.connect(f.finance).createOrder(CAMPAIGN, ALLOCATION, f.supplier.address, f.outsider.address, TND(1), ITEMS))
        .to.be.revertedWithCustomError(f.procurement, "MissingRole").withArgs(f.ROLE.BENEFICIARY_REP, f.outsider.address);
    });

    it("rejects: zero receipt, invoice, dispute-reason and invoice-rejection hashes", async function () {
      const f = await loadFixture(deployAmena);
      const Z = ethers.ZeroHash;
      const a = await issueOrder(f);
      await f.procurement.connect(f.supplier).acceptOrder(a);
      await expect(f.procurement.connect(f.supplier).submitDeliveryReceipt(a, Z)).to.be.revertedWithCustomError(f.procurement, "InvalidInput");
      await f.procurement.connect(f.supplier).submitDeliveryReceipt(a, docHash("r"));
      await expect(f.procurement.connect(f.rep).disputeDelivery(a, Z)).to.be.revertedWithCustomError(f.procurement, "InvalidInput");
      await f.procurement.connect(f.rep).confirmDelivery(a);
      await expect(f.procurement.connect(f.supplier).submitInvoice(a, Z)).to.be.revertedWithCustomError(f.procurement, "InvalidInput");
      await f.procurement.connect(f.supplier).submitInvoice(a, docHash("i"));
      await expect(f.procurement.connect(f.finance).rejectInvoice(a, Z)).to.be.revertedWithCustomError(f.procurement, "InvalidInput");
    });

    it("rejects: unknown order ids (0 and 99)", async function () {
      const f = await loadFixture(deployAmena);
      await payableOrder(f); // order 1 exists
      for (const id of [0n, 99n]) {
        await expect(f.procurement.getOrder(id)).to.be.revertedWithCustomError(f.procurement, "OrderNotFound");
        await expect(f.procurement.connect(f.supplier).acceptOrder(id)).to.be.revertedWithCustomError(f.procurement, "OrderNotFound");
        await expect(f.procurement.connect(f.finance).cancelOrder(id)).to.be.revertedWithCustomError(f.procurement, "OrderNotFound");
        await expect(f.procurement.connect(f.supplier).submitDeliveryReceipt(id, docHash("r"))).to.be.revertedWithCustomError(f.procurement, "OrderNotFound");
        await expect(f.procurement.connect(f.rep).confirmDelivery(id)).to.be.revertedWithCustomError(f.procurement, "OrderNotFound");
        await expect(f.procurement.connect(f.rep).disputeDelivery(id, docHash("d"))).to.be.revertedWithCustomError(f.procurement, "OrderNotFound");
        await expect(f.procurement.connect(f.controller).resolveDispute(id, true)).to.be.revertedWithCustomError(f.procurement, "OrderNotFound");
        await expect(f.procurement.connect(f.supplier).submitInvoice(id, docHash("i"))).to.be.revertedWithCustomError(f.procurement, "OrderNotFound");
        await expect(f.procurement.connect(f.finance).verifyInvoice(id)).to.be.revertedWithCustomError(f.procurement, "OrderNotFound");
        await expect(f.procurement.connect(f.finance).rejectInvoice(id, docHash("x"))).to.be.revertedWithCustomError(f.procurement, "OrderNotFound");
        expect(await f.procurement.isPayable(id)).to.equal(false);
      }
    });

    it("rejects: deployment with a zero roles address", async function () {
      const factory = await ethers.getContractFactory("AmenaProcurement");
      await expect(factory.deploy(ethers.ZeroAddress)).to.be.reverted;
    });
  });
});
