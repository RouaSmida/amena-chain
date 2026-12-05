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
