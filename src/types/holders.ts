export interface RawHolder {
  address: string;
  uiAmount: number;
}

export interface Holder {
  tokenAccount: string;
  walletAddress: string;
  uiAmount: number;
  /** The tokens sit in a known AMM's liquidity pool. */
  isLP: boolean;
  /** Held by some other on-chain program (locker, vesting, staking), not a person. */
  isProgram: boolean;
}

/** "Excluded" covers pools and program accounts, which can't be bundled wallets. */
export type BundlingRisk = "Excluded" | "High" | "Medium" | "Low";

export interface AnalyzedHolder extends Holder {
  bundlingScore: number;
  bundlingRisk: BundlingRisk;
  isSuspected: boolean;
}
