import fs from "fs";
import path from "path";
import { ethers, network } from "hardhat";
import type { AmenaProcurement } from "../typechain-types";
import { loadValidators, proposerOf, rpc, waitForReceipt } from "./lib/chain";

/**
 * Small probe used by besu/fault-test.sh (all via the NGO A node's JSON-RPC):
 *   MODE=status                       head block, age of the head, peers, validators
 *   MODE=watch   SECONDS=12           sample the head block every 2 s (shows if blocks are produced)
 *   MODE=send    N=3 TIMEOUT=30       send N createOrder transactions, wait up to TIMEOUT s each;
 *                                     an unconfirmed hash is written to besu/generated/pending-tx.txt
 *   MODE=recover TIMEOUT=300          wait until the head advances again; print the elapsed time;
 *                                     then check the transaction saved in pending-tx.txt
 */
const MODE = process.env.MODE ?? "status";
const sha = (s: string) => ethers.sha256(ethers.toUtf8Bytes(s));
const PENDING = path.join(__dirname, "..", "besu", "generated", "pending-tx.txt");
const now = () => new Date().toISOString().slice(11, 19);

async function head() {
  const n = await ethers.provider.getBlockNumber();
  const b = await ethers.provider.getBlock(n);
  return { n, age: Math.round(Date.now() / 1000 - (b?.timestamp ?? 0)) };
}

async function main() {
  if (network.name !== "besu") throw new Error("Run with --network besu");
  const validators = loadValidators();

  if (MODE === "status") {
    const h = await head();
    const vals = await rpc<string[]>("qbft_getValidatorsByBlockNumber", ["latest"]);
    console.log(`[${now()}] head block #${h.n} (produced ${h.age}s ago), NGO A peers: ${Number(await rpc<string>("net_peerCount"))}, validators: ${vals.length}`);
  } else if (MODE === "watch") {
    const secs = Number(process.env.SECONDS ?? 12);
    const start = await head();
    for (let t = 0; t < secs; t += 2) {
      await new Promise((r) => setTimeout(r, 2000));
      const h = await head();
      const p = h.n > 0 ? await proposerOf(h.n, validators) : "-";
      console.log(`[${now()}] head block #${h.n} (age ${h.age}s) last proposer ${p}`);
    }
    const end = await head();
    console.log(`=> ${end.n - start.n} new blocks in ${secs} s (#${start.n} -> #${end.n})`);
  } else if (MODE === "send") {
    const n = Number(process.env.N ?? 3);
    const timeout = Number(process.env.TIMEOUT ?? 30) * 1000;
    const dep = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "deployments", "besu.json"), "utf8"));
    const [, , finance, , , supplier, rep] = await ethers.getSigners();
    const proc = (await ethers.getContractAt("AmenaProcurement", dep.contracts.AmenaProcurement)) as unknown as AmenaProcurement;
    let ok = 0;
    for (let i = 0; i < n; i++) {
      const tag = `probe-${Date.now()}-${i}`;
      const t0 = performance.now();
      const tx = await proc.connect(finance).createOrder(sha(`c-${tag}`), sha(`a-${tag}`), supplier.address, rep.address, ethers.parseUnits("100", 3), sha(`i-${tag}`));
      const rc = await waitForReceipt(tx.hash, timeout);
      const ms = performance.now() - t0;
      if (rc && rc.status === 1) {
        ok++;
        console.log(`[${now()}] tx ${i + 1}/${n} COMMITTED in block #${rc.blockNumber} after ${ms.toFixed(0)} ms, proposer ${await proposerOf(rc.blockNumber, validators)}  ${tx.hash}`);
      } else {
        fs.writeFileSync(PENDING, tx.hash);
        console.log(`[${now()}] tx ${i + 1}/${n} NOT CONFIRMED after ${(ms / 1000).toFixed(0)} s (still pending in the NGO A transaction pool)  ${tx.hash}`);
        break;
      }
    }
    console.log(`=> ${ok}/${n} transactions committed`);
  } else if (MODE === "recover") {
    const timeout = Number(process.env.TIMEOUT ?? 300) * 1000;
    const start = await head();
    const t0 = performance.now();
    let h = start;
    while (h.n === start.n && performance.now() - t0 < timeout) {
      await new Promise((r) => setTimeout(r, 200));
      h = await head();
    }
    const s = ((performance.now() - t0) / 1000).toFixed(1);
    if (h.n === start.n) {
      console.log(`[${now()}] head still #${start.n} after ${s} s: NOT recovered`);
      return;
    }
    console.log(`[${now()}] block production resumed: #${start.n} -> #${h.n} after ${s} s (measured from the end of 'docker start'), proposer ${await proposerOf(h.n, validators)}`);
    if (fs.existsSync(PENDING)) {
      const hash = fs.readFileSync(PENDING, "utf8").trim();
      const rc = await waitForReceipt(hash, 60_000);
      console.log(rc
        ? `[${now()}] pending transaction ${hash} COMMITTED in block #${rc.blockNumber} (status ${rc.status}), proposer ${await proposerOf(rc.blockNumber, validators)}`
        : `[${now()}] pending transaction ${hash} still not committed`);
      fs.unlinkSync(PENDING);
    }
  } else {
    throw new Error(`unknown MODE ${MODE}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
