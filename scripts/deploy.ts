import fs from "fs";
import path from "path";
import { ethers, network } from "hardhat";
import type { AmenaPayments, AmenaProcurement, AmenaRoles } from "../typechain-types";

/**
 * Deploys AmenaRoles, AmenaProcurement and AmenaPayments and sets up the roles with the
 * Hardhat test accounts (ARCHITECTURE.md §1). Writes deployments/<network>.json.
 *
 *   account #0 admin (governance)      #4 independent controller
 *   account #1 partner bank            #5 supplier (approved by the bank)
 *   account #2 NGO A finance officer   #6 beneficiary representative
 *   account #3 NGO A treasurer         #7 auditor
 */
export const ACTOR_LABELS = {
  admin: "Admin (governance)",
  bank: "Partner bank",
  finance: "NGO A finance officer",
  treasurer: "NGO A treasurer",
  controller: "Independent controller",
  supplier: "Supplier",
  rep: "Beneficiary representative",
  auditor: "Auditor",
} as const;
export type ActorKey = keyof typeof ACTOR_LABELS;

export async function deployAmena(log: (s: string) => void = console.log) {
  const signers = await ethers.getSigners();
  const keys = Object.keys(ACTOR_LABELS) as ActorKey[];
  const actors = Object.fromEntries(keys.map((k, i) => [k, signers[i]])) as Record<ActorKey, (typeof signers)[number]>;

  const roles = (await ethers.deployContract("AmenaRoles", [actors.admin.address, actors.bank.address])) as unknown as AmenaRoles;
  await roles.waitForDeployment();
  const procurement = (await ethers.deployContract("AmenaProcurement", [await roles.getAddress()])) as unknown as AmenaProcurement;
  await procurement.waitForDeployment();
  const payments = (await ethers.deployContract("AmenaPayments", [
    await roles.getAddress(),
    await procurement.getAddress(),
  ])) as unknown as AmenaPayments;
  await payments.waitForDeployment();

  log(`AmenaRoles        ${await roles.getAddress()}`);
  log(`AmenaProcurement  ${await procurement.getAddress()}`);
  log(`AmenaPayments     ${await payments.getAddress()}`);

  const grants: [ActorKey, ActorKey, string][] = [
    ["admin", "finance", await roles.NGO_FINANCE_ROLE()],
    ["admin", "treasurer", await roles.TREASURER_ROLE()],
    ["admin", "controller", await roles.CONTROLLER_ROLE()],
    ["admin", "rep", await roles.BENEFICIARY_REP_ROLE()],
    ["admin", "auditor", await roles.AUDITOR_ROLE()],
    ["bank", "supplier", await roles.SUPPLIER_ROLE()], // the bank approves suppliers
  ];
  const roleName: Record<string, string> = {
    [await roles.NGO_FINANCE_ROLE()]: "NGO_FINANCE_ROLE",
    [await roles.TREASURER_ROLE()]: "TREASURER_ROLE",
    [await roles.CONTROLLER_ROLE()]: "CONTROLLER_ROLE",
    [await roles.BENEFICIARY_REP_ROLE()]: "BENEFICIARY_REP_ROLE",
    [await roles.AUDITOR_ROLE()]: "AUDITOR_ROLE",
    [await roles.SUPPLIER_ROLE()]: "SUPPLIER_ROLE",
  };
  for (const [by, to, role] of grants) {
    await (await roles.connect(actors[by]).grantRole(role, actors[to].address)).wait();
    log(`  ${ACTOR_LABELS[by].padEnd(22)} granted ${roleName[role].padEnd(21)} to ${ACTOR_LABELS[to]} (${actors[to].address})`);
  }
  log(`  (BANK_ROLE given to ${ACTOR_LABELS.bank} and ADMIN_ROLE to ${ACTOR_LABELS.admin} by the AmenaRoles constructor)`);

  return { roles, procurement, payments, actors };
}

async function main() {
  console.log(`Deploying AMENA on network "${network.name}" (chainId ${(await ethers.provider.getNetwork()).chainId})`);
  const { roles, procurement, payments, actors } = await deployAmena();
  const out = {
    network: network.name,
    chainId: Number((await ethers.provider.getNetwork()).chainId),
    deployedAt: new Date().toISOString(),
    contracts: {
      AmenaRoles: await roles.getAddress(),
      AmenaProcurement: await procurement.getAddress(),
      AmenaPayments: await payments.getAddress(),
    },
    accounts: Object.fromEntries(Object.entries(actors).map(([k, s]) => [k, s.address])),
  };
  const dir = path.join(__dirname, "..", "deployments");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${network.name}.json`);
  fs.writeFileSync(file, JSON.stringify(out, null, 2));
  console.log(`Saved ${path.relative(process.cwd(), file)}`);
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
}
