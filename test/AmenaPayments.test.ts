import { expect } from "chai";
import { ethers } from "hardhat";
import { loadFixture } from "@nomicfoundation/hardhat-network-helpers";
import {
  PaymentStatus, TND, deployAmena, deliveredOrder, docHash, issueAndSubmitReceipt, payableOrder, requestedPayment,
} from "./fixtures";

const REASON = docHash("reason: price above benchmark");
const BANK_REF = docHash("bank-ref: TN59-2026-000123");

describe("AmenaPayments", function () {
  describe("threshold (1,000 TND = 1,000,000 millimes, controller strictly above)", function () {
    it("CONTROLLER_THRESHOLD is 1,000,000 millimes", async function () {
      const { payments } = await loadFixture(deployAmena);
      expect(await payments.CONTROLLER_THRESHOLD()).to.equal(TND(1000));
    });

    it("exactly 1,000.000 TND: treasurer alone approves", async function () {
      const f = await loadFixture(deployAmena);
      const { paymentId } = await requestedPayment(f, TND("1000.000"));
      expect((await f.payments.getPayment(paymentId)).needsController).to.equal(false);
      await expect(f.payments.connect(f.treasurer).approveAsTreasurer(paymentId))
        .to.emit(f.payments, "PaymentFullyApproved").withArgs(paymentId);
      expect((await f.payments.getPayment(paymentId)).status).to.equal(PaymentStatus.Approved);
    });

    it("1,000.001 TND: controller required", async function () {
      const f = await loadFixture(deployAmena);
      const { paymentId } = await requestedPayment(f, TND("1000.001"));
      expect((await f.payments.getPayment(paymentId)).needsController).to.equal(true);
    });

    it("rejects: controller approval on a payment at or below 1,000 TND", async function () {
      const f = await loadFixture(deployAmena);
      const { paymentId } = await requestedPayment(f, TND(800));
      await expect(f.payments.connect(f.controller).approveAsController(paymentId))
        .to.be.revertedWithCustomError(f.payments, "ControllerNotRequired");
    });
  });

  describe("pay only after verified delivery", function () {
    it("rejects: request before the beneficiary representative co-signed", async function () {
      const f = await loadFixture(deployAmena);
      const id = await issueAndSubmitReceipt(f);
      await expect(f.payments.connect(f.finance).requestPayment(id))
        .to.be.revertedWithCustomError(f.payments, "OrderNotPayable").withArgs(id);
    });

    it("rejects: request after delivery but before the invoice is submitted", async function () {
      const f = await loadFixture(deployAmena);
      const id = await deliveredOrder(f);
      await expect(f.payments.connect(f.finance).requestPayment(id))
        .to.be.revertedWithCustomError(f.payments, "OrderNotPayable").withArgs(id);
    });

    it("rejects: request when the invoice is submitted but not verified", async function () {
      const f = await loadFixture(deployAmena);
      const id = await deliveredOrder(f);
      await f.procurement.connect(f.supplier).submitInvoice(id, docHash("inv"));
      await expect(f.payments.connect(f.finance).requestPayment(id))
        .to.be.revertedWithCustomError(f.payments, "OrderNotPayable").withArgs(id);
    });

    it("rejects: request on a disputed delivery", async function () {
      const f = await loadFixture(deployAmena);
      const id = await issueAndSubmitReceipt(f);
      await f.procurement.connect(f.rep).disputeDelivery(id, docHash("missing parcels"));
      await expect(f.payments.connect(f.finance).requestPayment(id))
        .to.be.revertedWithCustomError(f.payments, "OrderNotPayable").withArgs(id);
    });

    it("amount and supplier are copied from the order", async function () {
      const f = await loadFixture(deployAmena);
      const id = await payableOrder(f, TND("2500.250"));
      await expect(f.payments.connect(f.finance).requestPayment(id))
        .to.emit(f.payments, "PaymentRequested")
        .withArgs(1n, id, f.supplier.address, TND("2500.250"), f.finance.address);
      const p = await f.payments.getPayment(1);
      expect(p.amount).to.equal(TND("2500.250"));
      expect(p.supplier).to.equal(f.supplier.address);
      expect(p.status).to.equal(PaymentStatus.Requested);
    });
  });

  describe("approvals", function () {
    it("rejects: requester approves own payment (treasurer path)", async function () {
      const f = await loadFixture(deployAmena);
      await f.roles.connect(f.admin).grantRole(f.ROLE.TREASURER, f.finance.address); // same person holds both roles
      const { paymentId } = await requestedPayment(f, TND(500));
      await expect(f.payments.connect(f.finance).approveAsTreasurer(paymentId))
        .to.be.revertedWithCustomError(f.payments, "RequesterCannotApprove");
    });

    it("rejects: requester approves own payment (controller path)", async function () {
      const f = await loadFixture(deployAmena);
      await f.roles.connect(f.admin).grantRole(f.ROLE.CONTROLLER, f.finance.address);
      const { paymentId } = await requestedPayment(f, TND(2500));
      await expect(f.payments.connect(f.finance).approveAsController(paymentId))
        .to.be.revertedWithCustomError(f.payments, "RequesterCannotApprove");
    });

    it("rejects: requester rejects own payment", async function () {
      const f = await loadFixture(deployAmena);
      await f.roles.connect(f.admin).grantRole(f.ROLE.TREASURER, f.finance.address);
      const { paymentId } = await requestedPayment(f, TND(500));
      await expect(f.payments.connect(f.finance).rejectPayment(paymentId, REASON))
        .to.be.revertedWithCustomError(f.payments, "RequesterCannotApprove");
    });

    it("missing controller above 1,000 TND: treasurer approval alone leaves it Requested and it cannot be settled", async function () {
      const f = await loadFixture(deployAmena);
      const { paymentId } = await requestedPayment(f, TND(2500));
      await expect(f.payments.connect(f.treasurer).approveAsTreasurer(paymentId))
        .to.emit(f.payments, "PaymentApproved").withArgs(paymentId, f.treasurer.address, f.ROLE.TREASURER)
        .and.not.to.emit(f.payments, "PaymentFullyApproved");
      expect((await f.payments.getPayment(paymentId)).status).to.equal(PaymentStatus.Requested);
      await expect(f.payments.connect(f.bank).settlePayment(paymentId, BANK_REF))
        .to.be.revertedWithCustomError(f.payments, "InvalidPaymentStatus").withArgs(PaymentStatus.Requested);
    });

    it("above 1,000 TND: approvals accepted in either order", async function () {
      const f = await loadFixture(deployAmena);
      const { paymentId } = await requestedPayment(f, TND(2500));
      await f.payments.connect(f.controller).approveAsController(paymentId);
      expect((await f.payments.getPayment(paymentId)).status).to.equal(PaymentStatus.Requested);
      await expect(f.payments.connect(f.treasurer).approveAsTreasurer(paymentId))
        .to.emit(f.payments, "PaymentFullyApproved").withArgs(paymentId);
      expect((await f.payments.getPayment(paymentId)).status).to.equal(PaymentStatus.Approved);
    });

    it("rejects: controller = treasurer (treasurer first)", async function () {
      const f = await loadFixture(deployAmena);
      await f.roles.connect(f.admin).grantRole(f.ROLE.CONTROLLER, f.treasurer.address);
      const { paymentId } = await requestedPayment(f, TND(2500));
      await f.payments.connect(f.treasurer).approveAsTreasurer(paymentId);
      await expect(f.payments.connect(f.treasurer).approveAsController(paymentId))
        .to.be.revertedWithCustomError(f.payments, "ControllerMustDifferFromTreasurer");
    });

    it("rejects: controller = treasurer (controller first)", async function () {
      const f = await loadFixture(deployAmena);
      await f.roles.connect(f.admin).grantRole(f.ROLE.TREASURER, f.controller.address);
      const { paymentId } = await requestedPayment(f, TND(2500));
      await f.payments.connect(f.controller).approveAsController(paymentId);
      await expect(f.payments.connect(f.controller).approveAsTreasurer(paymentId))
        .to.be.revertedWithCustomError(f.payments, "ControllerMustDifferFromTreasurer");
    });

    it("rejects: a second treasurer or controller approval", async function () {
      const f = await loadFixture(deployAmena);
      const { paymentId } = await requestedPayment(f, TND(2500));
      await f.payments.connect(f.treasurer).approveAsTreasurer(paymentId);
      await expect(f.payments.connect(f.treasurer2).approveAsTreasurer(paymentId))
        .to.be.revertedWithCustomError(f.payments, "AlreadyApproved");
      await f.payments.connect(f.controller).approveAsController(paymentId);
      await expect(f.payments.connect(f.controller2).approveAsController(paymentId))
        .to.be.revertedWithCustomError(f.payments, "InvalidPaymentStatus").withArgs(PaymentStatus.Approved);
    });
  });

  describe("one payment per order", function () {
    it("rejects: second payment for the same order (while requested, and after settlement)", async function () {
      const f = await loadFixture(deployAmena);
      const { orderId, paymentId } = await requestedPayment(f, TND(500));
      await expect(f.payments.connect(f.finance2).requestPayment(orderId))
        .to.be.revertedWithCustomError(f.payments, "PaymentAlreadyExists").withArgs(orderId, paymentId);
      await f.payments.connect(f.treasurer).approveAsTreasurer(paymentId);
      await f.payments.connect(f.bank).settlePayment(paymentId, BANK_REF);
      await expect(f.payments.connect(f.finance).requestPayment(orderId))
        .to.be.revertedWithCustomError(f.payments, "PaymentAlreadyExists").withArgs(orderId, paymentId);
    });

    it("a rejected payment frees the order for a new request", async function () {
      const f = await loadFixture(deployAmena);
      const { orderId, paymentId } = await requestedPayment(f, TND(500));
      await expect(f.payments.connect(f.treasurer).rejectPayment(paymentId, REASON))
        .to.emit(f.payments, "PaymentRejected").withArgs(paymentId, f.treasurer.address, REASON);
      expect(await f.payments.activePaymentOf(orderId)).to.equal(0n);
      await f.payments.connect(f.finance).requestPayment(orderId);
      expect(await f.payments.activePaymentOf(orderId)).to.equal(2n);
    });
  });

  describe("rejection and settlement", function () {
    it("treasurer, controller and bank can reject a requested payment", async function () {
      const f = await loadFixture(deployAmena);
      for (const s of [f.treasurer, f.controller, f.bank]) {
        const { paymentId } = await requestedPayment(f, TND(2500));
        await f.payments.connect(s).rejectPayment(paymentId, REASON);
        const p = await f.payments.getPayment(paymentId);
        expect(p.status).to.equal(PaymentStatus.Rejected);
        expect(p.rejectionReasonHash).to.equal(REASON);
      }
    });

    it("bank can reject an approved payment; treasurer and controller cannot", async function () {
      const f = await loadFixture(deployAmena);
      const { paymentId } = await requestedPayment(f, TND(500));
      await f.payments.connect(f.treasurer).approveAsTreasurer(paymentId);
      for (const s of [f.treasurer, f.controller]) {
        await expect(f.payments.connect(s).rejectPayment(paymentId, REASON))
          .to.be.revertedWithCustomError(f.payments, "UnauthorizedRejecter").withArgs(s.address);
      }
      await f.payments.connect(f.bank).rejectPayment(paymentId, REASON);
      expect((await f.payments.getPayment(paymentId)).status).to.equal(PaymentStatus.Rejected);
    });

    it("rejects: rejecting a settled or rejected payment", async function () {
      const f = await loadFixture(deployAmena);
      const { paymentId } = await requestedPayment(f, TND(500));
      await f.payments.connect(f.treasurer).approveAsTreasurer(paymentId);
      await f.payments.connect(f.bank).settlePayment(paymentId, BANK_REF);
      await expect(f.payments.connect(f.bank).rejectPayment(paymentId, REASON))
        .to.be.revertedWithCustomError(f.payments, "InvalidPaymentStatus").withArgs(PaymentStatus.Settled);
      const second = await requestedPayment(f, TND(500));
      await f.payments.connect(f.bank).rejectPayment(second.paymentId, REASON);
      await expect(f.payments.connect(f.bank).rejectPayment(second.paymentId, REASON))
        .to.be.revertedWithCustomError(f.payments, "InvalidPaymentStatus").withArgs(PaymentStatus.Rejected);
    });

    it("bank settles an approved payment and records the bank reference hash", async function () {
      const f = await loadFixture(deployAmena);
      const { paymentId } = await requestedPayment(f, TND(500));
      await f.payments.connect(f.treasurer).approveAsTreasurer(paymentId);
      await expect(f.payments.connect(f.bank).settlePayment(paymentId, BANK_REF))
        .to.emit(f.payments, "PaymentSettled").withArgs(paymentId, BANK_REF);
      const p = await f.payments.getPayment(paymentId);
      expect(p.status).to.equal(PaymentStatus.Settled);
      expect(p.bankReferenceHash).to.equal(BANK_REF);
    });

    it("rejects: settlement by a non-bank account", async function () {
      const f = await loadFixture(deployAmena);
      const { paymentId } = await requestedPayment(f, TND(500));
      await f.payments.connect(f.treasurer).approveAsTreasurer(paymentId);
      for (const s of [f.admin, f.finance, f.treasurer, f.controller, f.supplier, f.rep, f.auditor, f.outsider]) {
        await expect(f.payments.connect(s).settlePayment(paymentId, BANK_REF))
          .to.be.revertedWithCustomError(f.payments, "MissingRole").withArgs(f.ROLE.BANK, s.address);
      }
    });

    it("rejects: settling twice", async function () {
      const f = await loadFixture(deployAmena);
      const { paymentId } = await requestedPayment(f, TND(500));
      await f.payments.connect(f.treasurer).approveAsTreasurer(paymentId);
      await f.payments.connect(f.bank).settlePayment(paymentId, BANK_REF);
      await expect(f.payments.connect(f.bank).settlePayment(paymentId, BANK_REF))
        .to.be.revertedWithCustomError(f.payments, "InvalidPaymentStatus").withArgs(PaymentStatus.Settled);
    });
  });

  describe("suspended supplier", function () {
    // Part 1 §6 / Part 2 §2.4: the bank suspends a supplier after a sanction hit;
    // a suspended supplier must not be paid.
    it("rejects: payment request for a supplier suspended after delivery", async function () {
      const f = await loadFixture(deployAmena);
      const id = await payableOrder(f, TND(500));
      await f.roles.connect(f.bank).revokeRole(f.ROLE.SUPPLIER, f.supplier.address);
      await expect(f.payments.connect(f.finance).requestPayment(id)).to.be.reverted;
    });

    it("rejects: settlement of an approved payment after the supplier was suspended", async function () {
      const f = await loadFixture(deployAmena);
      const { paymentId } = await requestedPayment(f, TND(500));
      await f.payments.connect(f.treasurer).approveAsTreasurer(paymentId);
      await f.roles.connect(f.bank).revokeRole(f.ROLE.SUPPLIER, f.supplier.address);
      await expect(f.payments.connect(f.bank).settlePayment(paymentId, BANK_REF)).to.be.reverted;
    });
  });

  describe("wrong role on every restricted function", function () {
    it("requestPayment: only NGO finance officer", async function () {
      const f = await loadFixture(deployAmena);
      const id = await payableOrder(f);
      for (const s of [f.treasurer, f.controller, f.bank, f.supplier, f.rep, f.auditor, f.admin, f.outsider]) {
        await expect(f.payments.connect(s).requestPayment(id))
          .to.be.revertedWithCustomError(f.payments, "MissingRole").withArgs(f.ROLE.NGO_FINANCE, s.address);
      }
    });

    it("approveAsTreasurer: only treasurer", async function () {
      const f = await loadFixture(deployAmena);
      const { paymentId } = await requestedPayment(f);
      for (const s of [f.finance2, f.controller, f.bank, f.supplier, f.rep, f.auditor, f.admin, f.outsider]) {
        await expect(f.payments.connect(s).approveAsTreasurer(paymentId))
          .to.be.revertedWithCustomError(f.payments, "MissingRole").withArgs(f.ROLE.TREASURER, s.address);
      }
    });

    it("approveAsController: only controller", async function () {
      const f = await loadFixture(deployAmena);
      const { paymentId } = await requestedPayment(f);
      for (const s of [f.finance2, f.treasurer, f.bank, f.supplier, f.rep, f.auditor, f.admin, f.outsider]) {
        await expect(f.payments.connect(s).approveAsController(paymentId))
          .to.be.revertedWithCustomError(f.payments, "MissingRole").withArgs(f.ROLE.CONTROLLER, s.address);
      }
    });

    it("rejectPayment: only treasurer, controller or bank", async function () {
      const f = await loadFixture(deployAmena);
      const { paymentId } = await requestedPayment(f);
      for (const s of [f.finance2, f.supplier, f.rep, f.auditor, f.admin, f.outsider]) {
        await expect(f.payments.connect(s).rejectPayment(paymentId, REASON))
          .to.be.revertedWithCustomError(f.payments, "UnauthorizedRejecter").withArgs(s.address);
      }
    });
  });

  describe("invalid inputs", function () {
    it("rejects: zero rejection reason and zero bank reference", async function () {
      const f = await loadFixture(deployAmena);
      const { paymentId } = await requestedPayment(f, TND(500));
      await expect(f.payments.connect(f.treasurer).rejectPayment(paymentId, ethers.ZeroHash))
        .to.be.revertedWithCustomError(f.payments, "InvalidInput");
      await f.payments.connect(f.treasurer).approveAsTreasurer(paymentId);
      await expect(f.payments.connect(f.bank).settlePayment(paymentId, ethers.ZeroHash))
        .to.be.revertedWithCustomError(f.payments, "InvalidInput");
    });

    it("rejects: unknown payment ids (0 and 99) and unknown order id", async function () {
      const f = await loadFixture(deployAmena);
      await requestedPayment(f, TND(500)); // payment 1 exists
      for (const id of [0n, 99n]) {
        await expect(f.payments.getPayment(id)).to.be.revertedWithCustomError(f.payments, "PaymentNotFound");
        await expect(f.payments.connect(f.treasurer).approveAsTreasurer(id)).to.be.revertedWithCustomError(f.payments, "PaymentNotFound");
        await expect(f.payments.connect(f.controller).approveAsController(id)).to.be.revertedWithCustomError(f.payments, "PaymentNotFound");
        await expect(f.payments.connect(f.bank).rejectPayment(id, REASON)).to.be.revertedWithCustomError(f.payments, "PaymentNotFound");
        await expect(f.payments.connect(f.bank).settlePayment(id, BANK_REF)).to.be.revertedWithCustomError(f.payments, "PaymentNotFound");
      }
      await expect(f.payments.connect(f.finance).requestPayment(99))
        .to.be.revertedWithCustomError(f.payments, "OrderNotPayable").withArgs(99n);
    });

    it("rejects: deployment with a zero roles or zero procurement address", async function () {
      const f = await loadFixture(deployAmena);
      const factory = await ethers.getContractFactory("AmenaPayments");
      await expect(factory.deploy(ethers.ZeroAddress, await f.procurement.getAddress())).to.be.reverted;
      await expect(factory.deploy(await f.roles.getAddress(), ethers.ZeroAddress)).to.be.reverted;
    });
  });
});
