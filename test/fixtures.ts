import { ethers } from "hardhat";
import type { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import type { AmenaPayments, AmenaProcurement, AmenaRoles } from "../typechain-types";

/** TND -> millimes (1 TND = 1,000 millimes). Accepts "1000.001". */
export const TND = (amount: number | string): bigint => ethers.parseUnits(String(amount), 3);

/** Stand-in for the SHA-256 hash of an off-chain document. */
export const docHash = (label: string): string => ethers.sha256(ethers.toUtf8Bytes(label));

export const CAMPAIGN = docHash("campaign:food-parcels-kasserine-2026");
export const ALLOCATION = docHash("allocation:food-purchases");
export const ITEMS = docHash("items:200 food parcels, delivery Kasserine");

/** Enum values, as declared in the contracts. */
export const OrderStatus = { Issued: 0n, Accepted: 1n, Delivered: 2n, Cancelled: 3n } as const;
export const EvidenceStatus = { None: 0n, Submitted: 1n, Verified: 2n, Disputed: 3n, Rejected: 4n } as const;
export const PaymentStatus = { Requested: 0n, Approved: 1n, Settled: 2n, Rejected: 3n } as const;

export interface Amena {
  roles: AmenaRoles;
  procurement: AmenaProcurement;
  payments: AmenaPayments;
  admin: HardhatEthersSigner;
  bank: HardhatEthersSigner;
  finance: HardhatEthersSigner;
  treasurer: HardhatEthersSigner;
  controller: HardhatEthersSigner;
  supplier: HardhatEthersSigner;
  rep: HardhatEthersSigner;
  auditor: HardhatEthersSigner;
  outsider: HardhatEthersSigner;
  finance2: HardhatEthersSigner;
  treasurer2: HardhatEthersSigner;
  controller2: HardhatEthersSigner;
  supplier2: HardhatEthersSigner;
  rep2: HardhatEthersSigner;
  ROLE: Record<
    "ADMIN" | "NGO_FINANCE" | "TREASURER" | "BANK" | "CONTROLLER" | "SUPPLIER" | "BENEFICIARY_REP" | "AUDITOR",
    string
  >;
}

/** Deploys the three contracts and gives every role to a different test account. */
export async function deployAmena(): Promise<Amena> {
  const [
    admin, bank, finance, treasurer, controller, supplier, rep, auditor, outsider,
    finance2, treasurer2, controller2, supplier2, rep2,
  ] = await ethers.getSigners();

  const roles = (await ethers.deployContract("AmenaRoles", [admin.address, bank.address])) as unknown as AmenaRoles;
  const procurement = (await ethers.deployContract("AmenaProcurement", [
    await roles.getAddress(),
  ])) as unknown as AmenaProcurement;
  const payments = (await ethers.deployContract("AmenaPayments", [
    await roles.getAddress(),
    await procurement.getAddress(),
  ])) as unknown as AmenaPayments;

  const ROLE = {
    ADMIN: await roles.ADMIN_ROLE(),
    NGO_FINANCE: await roles.NGO_FINANCE_ROLE(),
    TREASURER: await roles.TREASURER_ROLE(),
    BANK: await roles.BANK_ROLE(),
    CONTROLLER: await roles.CONTROLLER_ROLE(),
    SUPPLIER: await roles.SUPPLIER_ROLE(),
    BENEFICIARY_REP: await roles.BENEFICIARY_REP_ROLE(),
    AUDITOR: await roles.AUDITOR_ROLE(),
  };

  // Governance (admin) issues NGO, controller, representative and auditor roles.
  await roles.connect(admin).grantRole(ROLE.NGO_FINANCE, finance.address);
  await roles.connect(admin).grantRole(ROLE.NGO_FINANCE, finance2.address);
  await roles.connect(admin).grantRole(ROLE.TREASURER, treasurer.address);
  await roles.connect(admin).grantRole(ROLE.TREASURER, treasurer2.address);
  await roles.connect(admin).grantRole(ROLE.CONTROLLER, controller.address);
  await roles.connect(admin).grantRole(ROLE.CONTROLLER, controller2.address);
  await roles.connect(admin).grantRole(ROLE.BENEFICIARY_REP, rep.address);
  await roles.connect(admin).grantRole(ROLE.BENEFICIARY_REP, rep2.address);
  await roles.connect(admin).grantRole(ROLE.AUDITOR, auditor.address);
  // The bank approves suppliers.
  await roles.connect(bank).grantRole(ROLE.SUPPLIER, supplier.address);
  await roles.connect(bank).grantRole(ROLE.SUPPLIER, supplier2.address);

  return {
    roles, procurement, payments,
    admin, bank, finance, treasurer, controller, supplier, rep, auditor, outsider,
    finance2, treasurer2, controller2, supplier2, rep2,
    ROLE,
  };
}

/** Finance officer issues an order to `supplier` with `rep` as co-signer. Returns the order id. */
export async function issueOrder(f: Amena, amount: bigint = TND(2500)): Promise<bigint> {
  await f.procurement.connect(f.finance).createOrder(CAMPAIGN, ALLOCATION, f.supplier.address, f.rep.address, amount, ITEMS);
  return f.procurement.orderCount();
}

/** Supplier accepts and submits the receipt; the order is not yet co-signed. */
export async function issueAndSubmitReceipt(f: Amena, amount?: bigint): Promise<bigint> {
  const id = await issueOrder(f, amount);
  await f.procurement.connect(f.supplier).acceptOrder(id);
  await f.procurement.connect(f.supplier).submitDeliveryReceipt(id, docHash(`receipt:${id}`));
  return id;
}

/** Order delivered (receipt co-signed by the representative), no invoice yet. */
export async function deliveredOrder(f: Amena, amount?: bigint): Promise<bigint> {
  const id = await issueAndSubmitReceipt(f, amount);
  await f.procurement.connect(f.rep).confirmDelivery(id);
  return id;
}

/** Order delivered and invoice verified: ready for a payment request. */
export async function payableOrder(f: Amena, amount?: bigint): Promise<bigint> {
  const id = await deliveredOrder(f, amount);
  await f.procurement.connect(f.supplier).submitInvoice(id, docHash(`invoice:${id}`));
  await f.procurement.connect(f.finance).verifyInvoice(id);
  return id;
}

/** Payable order + payment requested by the finance officer. Returns { orderId, paymentId }. */
export async function requestedPayment(f: Amena, amount?: bigint): Promise<{ orderId: bigint; paymentId: bigint }> {
  const orderId = await payableOrder(f, amount);
  await f.payments.connect(f.finance).requestPayment(orderId);
  return { orderId, paymentId: await f.payments.paymentCount() };
}
