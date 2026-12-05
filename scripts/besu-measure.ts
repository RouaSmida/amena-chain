import fs from "fs";
import path from "path";
import { ethers, network } from "hardhat";
import type { AmenaProcurement } from "../typechain-types";
import { loadValidators, proposerOf, rpc, stats, waitForReceipt } from "./lib/chain";

/**
 * Besu QBFT measurements (docs/results/besu-kpis.md). Run after deploy.ts:
 *   npx hardhat run scripts/besu-measure.ts --network besu
 *
 * 1. Consensus facts read from the nodes: validators (qbft_getValidatorsByBlockNumber),
 *    proposer counts (qbft_getSignerMetrics), observed block period, peers, node allowlist.
 * 2. Confirmation time of 20 transactions sent one after the other (each waits for its receipt).
 * 3. Confirmation time of a burst of 20 transactions sent back to back (explicit nonces).
 * Receipts are polled every 100 ms. All 4 validators run in Docker on ONE machine.
 */
const N = Number(process.env.N ?? 20);
const sha = (s: string) => ethers.sha256(ethers.toUtf8Bytes(s));
const fmt = (s: ReturnType<typeof stats>) =>
  `n=${s.n}  min ${s.min.toFixed(0)} | median ${s.median.toFixed(0)} | mean ${s.mean.toFixed(0)} | p95 ${s.p95.toFixed(0)} | max ${s.max.toFixed(0)} ms`;

async function main() {
  if (network.name !== "besu") throw new Error("Run with --network besu");
  const validators = loadValidators();
  const label = (a: string) => validators[a.toLowerCase()]?.label ?? "?";

  console.log("=== 1. Consensus and network, read from the nodes ===");
  console.log(`client            : ${await rpc<string>("web3_clientVersion")}`);
  console.log(`chainId           : ${Number(await rpc<string>("eth_chainId"))}`);
  const head = await ethers.provider.getBlockNumber();
  console.log(`latest block      : ${head}`);
  const vals = await rpc<string[]>("qbft_getValidatorsByBlockNumber", ["latest"]);
  console.log(`qbft_getValidatorsByBlockNumber("latest") -> ${vals.length} validators`);
  for (const v of vals) console.log(`   ${v}  ${label(v)}`);
  const vals1 = await rpc<string[]>("qbft_getValidatorsByBlockNumber", ["0x1"]);
  console.log(`qbft_getValidatorsByBlockNumber("0x1")    -> ${vals1.length} validators (same set: ${JSON.stringify([...vals1].sort()) === JSON.stringify([...vals].sort())})`);
  const metrics = await rpc<{ address: string; proposedBlockCount: string; lastProposedBlockNumber: string }[]>(
    "qbft_getSignerMetrics", [ethers.toQuantity(Math.max(1, head - 99)), ethers.toQuantity(head)]);
  console.log(`qbft_getSignerMetrics (blocks ${Math.max(1, head - 99)}..${head}): proposed blocks per validator`);
  for (const m of metrics) console.log(`   ${label(m.address).padEnd(13)} ${Number(m.proposedBlockCount)} blocks (last #${Number(m.lastProposedBlockNumber)})`);
  const from = Math.max(1, head - 30);
  const b0 = await ethers.provider.getBlock(from);
  const b1 = await ethers.provider.getBlock(head);
  const period = (b1!.timestamp - b0!.timestamp) / (head - from);
  console.log(`observed block period over blocks ${from}..${head}: ${period.toFixed(2)} s (genesis: blockperiodseconds = 2)`);
  console.log(`net_peerCount (NGO A node): ${Number(await rpc<string>("net_peerCount"))}`);
  const allow = await rpc<string[]>("perm_getNodesAllowlist");
  console.log(`perm_getNodesAllowlist: ${allow.length} enodes`);
  for (const e of allow) console.log(`   ${e.replace(/^enode:\/\/(.{12}).*@/, "enode://$1…@")}`);
  const gp = await rpc<string>("eth_gasPrice");
  const blk = await ethers.provider.getBlock("latest");
  console.log(`eth_gasPrice: ${BigInt(gp)} wei; latest baseFeePerGas: ${blk?.baseFeePerGas}`);

  // ------------------------------------------------------------------ transactions
  const dep = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "deployments", "besu.json"), "utf8"));
  const signers = await ethers.getSigners();
  const [, , finance, , , supplier, rep] = signers;
  const procurement = (await ethers.getContractAt("AmenaProcurement", dep.contracts.AmenaProcurement)) as unknown as AmenaProcurement;
  const order = (tag: string, nonce?: number) =>
    procurement.connect(finance).createOrder(sha(`campaign-${tag}`), sha(`alloc-${tag}`), supplier.address, rep.address,
      ethers.parseUnits("150", 3), sha(`items-${tag}`), nonce === undefined ? {} : { nonce });

  console.log(`\n=== 2. ${N} transactions sent one after the other (createOrder, each waits for its receipt) ===`);
  const seq: number[] = [];
  const seqBlocks = new Set<number>();
  for (let i = 0; i < N; i++) {
    const t0 = performance.now();
    const tx = await order(`seq-${Date.now()}-${i}`);
    const rc = await waitForReceipt(tx.hash);
    const ms = performance.now() - t0;
    if (!rc || rc.status !== 1) throw new Error(`tx ${i} failed`);
    seq.push(ms);
    seqBlocks.add(rc.blockNumber);
    console.log(`  #${String(i + 1).padStart(2)} block ${rc.blockNumber}  ${ms.toFixed(0).padStart(5)} ms  proposer ${await proposerOf(rc.blockNumber, validators)}  ${rc.hash}`);
  }
  console.log(`  -> ${fmt(stats(seq))}; ${seqBlocks.size} blocks`);

  console.log(`\n=== 3. Burst of ${N} transactions sent back to back (explicit nonces), then all receipts awaited ===`);
  const nonce0 = await ethers.provider.getTransactionCount(finance.address, "pending");
  const t0 = performance.now();
  const sent: { hash: string; sentAt: number }[] = [];
  for (let i = 0; i < N; i++) {
    const tx = await order(`burst-${Date.now()}-${i}`, nonce0 + i);
    sent.push({ hash: tx.hash, sentAt: performance.now() });
  }
  const sendDone = performance.now() - t0;
  const burst: number[] = [];
  const burstBlocks = new Map<number, number>();
  await Promise.all(sent.map(async (s) => {
    const rc = await waitForReceipt(s.hash, 180_000);
    if (!rc || rc.status !== 1) throw new Error(`burst tx failed ${s.hash}`);
    burst.push(performance.now() - s.sentAt);
    burstBlocks.set(rc.blockNumber, (burstBlocks.get(rc.blockNumber) ?? 0) + 1);
  }));
  const total = performance.now() - t0;
  console.log(`  sending ${N} transactions took ${sendDone.toFixed(0)} ms; all ${N} confirmed after ${total.toFixed(0)} ms`);
  console.log(`  blocks used: ${[...burstBlocks.entries()].sort((a, b) => a[0] - b[0]).map(([b, c]) => `#${b}: ${c} tx`).join(", ")}`);
  console.log(`  -> per-transaction confirmation (send -> receipt): ${fmt(stats(burst))}`);
  console.log(`  -> ${N} transactions committed in ${(total / 1000).toFixed(1)} s = ${(N / (total / 1000)).toFixed(1)} tx/s for this burst (not a max-throughput test)`);
  console.log("\nAll 4 validators run in Docker on ONE machine: no real network latency between organisations.");
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
