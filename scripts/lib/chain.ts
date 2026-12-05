import fs from "fs";
import path from "path";
import { ethers, network } from "hardhat";
import type { TransactionReceipt } from "ethers";

/**
 * Polls eth_getTransactionReceipt every `pollMs` (default 100 ms). hardhat-ethers' tx.wait()
 * polls only every 500 ms on non-Hardhat networks, which would blur the confirmation times.
 * Returns null on timeout.
 */
export async function waitForReceipt(hash: string, timeoutMs = 120_000, pollMs = 100): Promise<TransactionReceipt | null> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const rc = await ethers.provider.getTransactionReceipt(hash);
    if (rc) return rc;
    await new Promise((r) => setTimeout(r, pollMs));
  }
  return null;
}

type ValidatorInfo = { name: string; label: string; ip: string; container: string };

/** Besu validator map written by besu/start.sh (address -> organisation). Empty off Besu. */
export function loadValidators(): Record<string, ValidatorInfo> {
  if (network.name !== "besu") return {};
  const file = path.join(__dirname, "..", "..", "besu", "generated", "validators.json");
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
}

/** Proposer of a QBFT block = the block's coinbase/miner on Besu. */
export async function proposerOf(blockNumber: number, validators: Record<string, ValidatorInfo>): Promise<string> {
  const block = await ethers.provider.getBlock(blockNumber);
  const miner = (block?.miner ?? "").toLowerCase();
  const v = validators[miner];
  return v ? `${v.label} (${miner.slice(0, 10)}…)` : miner;
}

/** Raw JSON-RPC call (for qbft_*, perm_*, net_* methods). */
export async function rpc<T = unknown>(method: string, params: unknown[] = []): Promise<T> {
  return (await ethers.provider.send(method, params)) as T;
}

export function stats(values: number[]) {
  const v = [...values].sort((a, b) => a - b);
  const q = (p: number) => v[Math.min(v.length - 1, Math.floor(p * v.length))];
  const mean = v.reduce((a, b) => a + b, 0) / v.length;
  const median = v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2;
  return { n: v.length, min: v[0], median, mean, p95: q(0.95), max: v[v.length - 1] };
}
