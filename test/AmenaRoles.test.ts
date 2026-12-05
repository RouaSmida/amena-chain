import { expect } from "chai";
import { ethers } from "hardhat";
import { loadFixture } from "@nomicfoundation/hardhat-network-helpers";
import { deployAmena } from "./fixtures";

describe("AmenaRoles", function () {
  describe("setup", function () {
    it("role ids are keccak256 of the role name", async function () {
      const { ROLE } = await loadFixture(deployAmena);
      expect(ROLE.ADMIN).to.equal(ethers.ZeroHash);
      for (const name of ["NGO_FINANCE", "TREASURER", "BANK", "CONTROLLER", "SUPPLIER", "BENEFICIARY_REP", "AUDITOR"] as const) {
        expect(ROLE[name]).to.equal(ethers.id(`${name}_ROLE`));
      }
    });

    it("constructor gives ADMIN_ROLE to admin and BANK_ROLE to bank", async function () {
      const { roles, ROLE, admin, bank } = await loadFixture(deployAmena);
      expect(await roles.hasRole(ROLE.ADMIN, admin.address)).to.equal(true);
      expect(await roles.hasRole(ROLE.BANK, bank.address)).to.equal(true);
    });

    it("the bank administers SUPPLIER_ROLE; admin administers the other roles", async function () {
      const { roles, ROLE } = await loadFixture(deployAmena);
      expect(await roles.getRoleAdmin(ROLE.SUPPLIER)).to.equal(ROLE.BANK);
      expect(await roles.getRoleAdmin(ROLE.TREASURER)).to.equal(ROLE.ADMIN);
      expect(await roles.getRoleAdmin(ROLE.BANK)).to.equal(ROLE.ADMIN);
    });
  });

  describe("access rules", function () {
    it("bank approves and suspends a supplier", async function () {
      const { roles, ROLE, bank, outsider } = await loadFixture(deployAmena);
      await expect(roles.connect(bank).grantRole(ROLE.SUPPLIER, outsider.address))
        .to.emit(roles, "RoleGranted")
        .withArgs(ROLE.SUPPLIER, outsider.address, bank.address);
      await expect(roles.connect(bank).revokeRole(ROLE.SUPPLIER, outsider.address))
        .to.emit(roles, "RoleRevoked")
        .withArgs(ROLE.SUPPLIER, outsider.address, bank.address);
      expect(await roles.hasRole(ROLE.SUPPLIER, outsider.address)).to.equal(false);
    });

    it("rejects: admin cannot approve a supplier (only the bank can)", async function () {
      const { roles, ROLE, admin, outsider } = await loadFixture(deployAmena);
      await expect(roles.connect(admin).grantRole(ROLE.SUPPLIER, outsider.address))
        .to.be.revertedWithCustomError(roles, "AccessControlUnauthorizedAccount")
        .withArgs(admin.address, ROLE.BANK);
    });

    it("rejects: non-admin cannot grant an operational role", async function () {
      const { roles, ROLE, outsider, finance } = await loadFixture(deployAmena);
      await expect(roles.connect(finance).grantRole(ROLE.TREASURER, outsider.address))
        .to.be.revertedWithCustomError(roles, "AccessControlUnauthorizedAccount")
        .withArgs(finance.address, ROLE.ADMIN);
    });

    it("rejects: non-admin cannot revoke a role", async function () {
      const { roles, ROLE, outsider, treasurer } = await loadFixture(deployAmena);
      await expect(roles.connect(outsider).revokeRole(ROLE.TREASURER, treasurer.address))
        .to.be.revertedWithCustomError(roles, "AccessControlUnauthorizedAccount")
        .withArgs(outsider.address, ROLE.ADMIN);
    });

    it("rejects: a supplier cannot approve another supplier", async function () {
      const { roles, ROLE, supplier, outsider } = await loadFixture(deployAmena);
      await expect(roles.connect(supplier).grantRole(ROLE.SUPPLIER, outsider.address))
        .to.be.revertedWithCustomError(roles, "AccessControlUnauthorizedAccount")
        .withArgs(supplier.address, ROLE.BANK);
    });
  });

  describe("invalid inputs", function () {
    it("rejects: deployment with a zero admin or zero bank address", async function () {
      const [a] = await ethers.getSigners();
      const factory = await ethers.getContractFactory("AmenaRoles");
      await expect(factory.deploy(ethers.ZeroAddress, a.address)).to.be.reverted;
      await expect(factory.deploy(a.address, ethers.ZeroAddress)).to.be.reverted;
    });
  });
});
