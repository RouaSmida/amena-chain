import { HardhatUserConfig } from "hardhat/config";
import "@nomicfoundation/hardhat-toolbox";

const config: HardhatUserConfig = {
  solidity: {
    // Fixed compiler version. evmVersion "paris" (no PUSH0) keeps the bytecode
    // deployable on a Besu QBFT network whose genesis does not enable Shanghai.
    version: "0.8.28",
    settings: {
      optimizer: { enabled: true, runs: 200 },
      evmVersion: "paris",
    },
  },
  networks: {
    localhost: { url: "http://127.0.0.1:8545" },
    // 4-validator Hyperledger Besu QBFT network (besu/). JSON-RPC exposed by the NGO A node only.
    // Gas is free (min-gas-price=0, zeroBaseFee). Accounts = the public Hardhat test mnemonic,
    // prefunded in besu/qbftConfigFile.json. Never use these keys on a real network.
    besu: {
      url: process.env.BESU_RPC_URL || "http://127.0.0.1:8545",
      chainId: 2026,
      accounts: { mnemonic: "test test test test test test test test test test test junk", count: 10 },
      gasPrice: 0,
      timeout: 120_000,
    },
  },
  gasReporter: {
    enabled: process.env.REPORT_GAS === "true",
    outputFile: process.env.GAS_REPORT_FILE || undefined,
    noColors: true,
    offline: true,
    reportPureAndViewMethods: false,
  },
  mocha: { timeout: 60_000 },
};

export default config;
