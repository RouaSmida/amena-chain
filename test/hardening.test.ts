import { expect } from "chai";
import { ethers } from "hardhat";
import { loadFixture } from "@nomicfoundation/hardhat-network-helpers";
import {
  ALLOCATION, CAMPAIGN, ITEMS, PaymentStatus, TND, deployAmena, deliveredOrder, docHash, issueAndSubmitReceipt,
  issueOrder, payableOrder, requestedPayment,
} from "./fixtures";

/** v2 fixes from docs/AUDIT.md, checked with their exact custom errors. */
describe("Hardening v2 (audit fixes)", function () {
  describe("AUD-01 suspended supplier", function () {
    it("payment request reverts with SupplierSuspended", async function () {
      const f = await loadFixture(deployAmena);
      const id = await payableOrder(f, TND(500));
      await f.roles.connect(f.bank).revokeRole(f.ROLE.SUPPLIER, f.supplier.address);
      await expect(f.payments.connect(f.finance).requestPayment(id))
        .to.be.revertedWithCustomError(f.payments, "SupplierSuspended").withArgs(f.supplier.address);
    });

    it("settlement reverts with SupplierSuspended; the bank can reject the payment instead", async function () {
      const f = await loadFixture(deployAmena);
      const { paymentId } = await requestedPayment(f, TND(500));
      await f.payments.connect(f.treasurer).approveAsTreasurer(paymentId);
      await f.roles.connect(f.bank).revokeRole(f.ROLE.SUPPLIER, f.supplier.address);
      await expect(f.payments.connect(f.bank).settlePayment(paymentId, docHash("ref")))
        .to.be.revertedWithCustomError(f.payments, "SupplierSuspended").withArgs(f.supplier.address);
      await f.payments.connect(f.bank).rejectPayment(paymentId, docHash("sanction hit"));
      expect((await f.payments.getPayment(paymentId)).status).to.equal(PaymentStatus.Rejected);
    });

    it("suspended supplier cannot submit a receipt or an invoice (MissingRole)", async function () {
      const f = await loadFixture(deployAmena);
      const a = await issueOrder(f);
      await f.procurement.connect(f.supplier).acceptOrder(a);
      const b = await deliveredOrder(f);
      await f.roles.connect(f.bank).revokeRole(f.ROLE.SUPPLIER, f.supplier.address);
      await expect(f.procurement.connect(f.supplier).submitDeliveryReceipt(a, docHash("r")))
        .to.be.revertedWithCustomError(f.procurement, "MissingRole").withArgs(f.ROLE.SUPPLIER, f.supplier.address);
      await expect(f.procurement.connect(f.supplier).submitInvoice(b, docHash("i")))
        .to.be.revertedWithCustomError(f.procurement, "MissingRole").withArgs(f.ROLE.SUPPLIER, f.supplier.address);
    });
  });

  describe("AUD-03 revoked beneficiary representative", function () {
    it("cannot confirm or dispute (MissingRole)", async function () {
      const f = await loadFixture(deployAmena);
      const id = await issueAndSubmitReceipt(f);
      await f.roles.connect(f.admin).revokeRole(f.ROLE.BENEFICIARY_REP, f.rep.address);
      await expect(f.procurement.connect(f.rep).confirmDelivery(id))
        .to.be.revertedWithCustomError(f.procurement, "MissingRole").withArgs(f.ROLE.BENEFICIARY_REP, f.rep.address);
      await expect(f.procurement.connect(f.rep).disputeDelivery(id, docHash("d")))
        .to.be.revertedWithCustomError(f.procurement, "MissingRole").withArgs(f.ROLE.BENEFICIARY_REP, f.rep.address);
    });
  });

  describe("AUD-02 / AUD-04 exclusive independent roles", function () {
    it("bank cannot approve itself as a supplier", async function () {
      const f = await loadFixture(deployAmena);
      await expect(f.roles.connect(f.bank).grantRole(f.ROLE.SUPPLIER, f.bank.address))
        .to.be.revertedWithCustomError(f.roles, "RoleConflict").withArgs(f.ROLE.SUPPLIER, f.ROLE.BANK, f.bank.address);
    });

    it("a supplier cannot become beneficiary representative (no self-confirmation)", async function () {
      const f = await loadFixture(deployAmena);
      await expect(f.roles.connect(f.admin).grantRole(f.ROLE.BENEFICIARY_REP, f.supplier.address))
        .to.be.revertedWithCustomError(f.roles, "RoleConflict").withArgs(f.ROLE.BENEFICIARY_REP, f.ROLE.SUPPLIER, f.supplier.address);
    });

    it("a finance officer cannot be approved as supplier", async function () {
      const f = await loadFixture(deployAmena);
      await expect(f.roles.connect(f.bank).grantRole(f.ROLE.SUPPLIER, f.finance.address))
        .to.be.revertedWithCustomError(f.roles, "RoleConflict").withArgs(f.ROLE.SUPPLIER, f.ROLE.NGO_FINANCE, f.finance.address);
    });

    it("admin cannot grant itself an operational role", async function () {
      const f = await loadFixture(deployAmena);
      await expect(f.roles.connect(f.admin).grantRole(f.ROLE.BANK, f.admin.address))
        .to.be.revertedWithCustomError(f.roles, "RoleConflict").withArgs(f.ROLE.BANK, f.ROLE.ADMIN, f.admin.address);
    });

    it("an operational account cannot be made admin", async function () {
      const f = await loadFixture(deployAmena);
      await expect(f.roles.connect(f.admin).grantRole(f.ROLE.ADMIN, f.treasurer.address))
        .to.be.revertedWithCustomError(f.roles, "RoleConflict").withArgs(f.ROLE.ADMIN, f.ROLE.TREASURER, f.treasurer.address);
    });

    it("the auditor cannot take an approving role, and the reverse", async function () {
      const f = await loadFixture(deployAmena);
      await expect(f.roles.connect(f.admin).grantRole(f.ROLE.TREASURER, f.auditor.address))
        .to.be.revertedWithCustomError(f.roles, "RoleConflict").withArgs(f.ROLE.TREASURER, f.ROLE.AUDITOR, f.auditor.address);
      await expect(f.roles.connect(f.admin).grantRole(f.ROLE.AUDITOR, f.controller.address))
        .to.be.revertedWithCustomError(f.roles, "RoleConflict").withArgs(f.ROLE.AUDITOR, f.ROLE.CONTROLLER, f.controller.address);
    });

    it("NGO roles can still be combined (per-payment checks apply), and re-granting is a no-op", async function () {
      const f = await loadFixture(deployAmena);
      await f.roles.connect(f.admin).grantRole(f.ROLE.TREASURER, f.finance.address);
      expect(await f.roles.hasRole(f.ROLE.TREASURER, f.finance.address)).to.equal(true);
      await f.roles.connect(f.bank).grantRole(f.ROLE.SUPPLIER, f.supplier.address); // already holds it
      expect(await f.roles.isExclusiveRole(f.ROLE.SUPPLIER)).to.equal(true);
      expect(await f.roles.isExclusiveRole(f.ROLE.TREASURER)).to.equal(false);
    });
  });

  describe("AUD-05 last admin", function () {
    it("the last admin cannot renounce or be revoked", async function () {
      const f = await loadFixture(deployAmena);
      expect(await f.roles.adminCount()).to.equal(1n);
      await expect(f.roles.connect(f.admin).renounceRole(f.ROLE.ADMIN, f.admin.address))
        .to.be.revertedWithCustomError(f.roles, "LastAdminCannotBeRemoved");
      await expect(f.roles.connect(f.admin).revokeRole(f.ROLE.ADMIN, f.admin.address))
        .to.be.revertedWithCustomError(f.roles, "LastAdminCannotBeRemoved");
    });

    it("with a second admin, the first one can step down", async function () {
      const f = await loadFixture(deployAmena);
      await f.roles.connect(f.admin).grantRole(f.ROLE.ADMIN, f.outsider.address);
      expect(await f.roles.adminCount()).to.equal(2n);
      await f.roles.connect(f.admin).renounceRole(f.ROLE.ADMIN, f.admin.address);
      expect(await f.roles.adminCount()).to.equal(1n);
      expect(await f.roles.hasRole(f.ROLE.ADMIN, f.admin.address)).to.equal(false);
    });
  });

  describe("AUD-06 / AUD-07 deployment and inputs", function () {
    it("AmenaRoles: zero admin, zero bank, admin == bank, grant to zero address", async function () {
      const f = await loadFixture(deployAmena);
      const factory = await ethers.getContractFactory("AmenaRoles");
      await expect(factory.deploy(ethers.ZeroAddress, f.bank.address)).to.be.revertedWithCustomError(f.roles, "ZeroAddress");
      await expect(factory.deploy(f.admin.address, ethers.ZeroAddress)).to.be.revertedWithCustomError(f.roles, "ZeroAddress");
      await expect(factory.deploy(f.admin.address, f.admin.address)).to.be.revertedWithCustomError(f.roles, "RoleConflict");
      await expect(f.roles.connect(f.admin).grantRole(f.ROLE.TREASURER, ethers.ZeroAddress))
        .to.be.revertedWithCustomError(f.roles, "ZeroAddress");
    });

    it("AmenaProcurement / AmenaPayments: zero addresses", async function () {
      const f = await loadFixture(deployAmena);
      const proc = await ethers.getContractFactory("AmenaProcurement");
      const pay = await ethers.getContractFactory("AmenaPayments");
      await expect(proc.deploy(ethers.ZeroAddress)).to.be.revertedWithCustomError(f.procurement, "ZeroAddress");
      await expect(pay.deploy(ethers.ZeroAddress, await f.procurement.getAddress())).to.be.revertedWithCustomError(f.payments, "ZeroAddress");
      await expect(pay.deploy(await f.roles.getAddress(), ethers.ZeroAddress)).to.be.revertedWithCustomError(f.payments, "ZeroAddress");
    });

    it("AmenaPayments rejects a procurement contract that uses another role registry", async function () {
      const f = await loadFixture(deployAmena);
      const otherRoles = await ethers.deployContract("AmenaRoles", [f.admin.address, f.bank.address]);
      const pay = await ethers.getContractFactory("AmenaPayments");
      await expect(pay.deploy(await otherRoles.getAddress(), await f.procurement.getAddress()))
        .to.be.revertedWithCustomError(f.payments, "RolesMismatch");
    });

    it("an order still works end to end with fresh accounts after the fixes", async function () {
      const f = await loadFixture(deployAmena);
      await f.procurement.connect(f.finance).createOrder(CAMPAIGN, ALLOCATION, f.supplier2.address, f.rep2.address, TND(300), ITEMS);
      const id = await f.procurement.orderCount();
      await f.procurement.connect(f.supplier2).acceptOrder(id);
      await f.procurement.connect(f.supplier2).submitDeliveryReceipt(id, docHash("r"));
      await f.procurement.connect(f.rep2).confirmDelivery(id);
      await f.procurement.connect(f.supplier2).submitInvoice(id, docHash("i"));
      await f.procurement.connect(f.finance2).verifyInvoice(id);
      await f.payments.connect(f.finance2).requestPayment(id);
      const pid = await f.payments.paymentCount();
      await f.payments.connect(f.treasurer2).approveAsTreasurer(pid);
      await f.payments.connect(f.bank).settlePayment(pid, docHash("ref"));
      expect((await f.payments.getPayment(pid)).status).to.equal(PaymentStatus.Settled);
    });
  });
});
