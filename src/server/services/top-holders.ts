import { cacheLife } from "next/cache";
import { heliusRpc } from "@/server/helius";
import type { AnalyzedHolder, Holder, RawHolder } from "@/types/holders";

const SYSTEM_PROGRAM = "11111111111111111111111111111111";

type ParsedMintAccount = {
  value: { data?: { parsed?: { info?: { decimals?: number } } } } | null;
};
type LargestTokenAccount = { address: string; uiAmount: number | null };
type DasTokenAccountsResult = { token_accounts?: { address: string; amount: number }[] };
type AccountInfo = {
  owner: string;
  data?: { parsed?: { info?: { owner?: string } } } | [string, string];
};

// ─── 1. Get top holders ──────────────────────────────────────────────────────
const getTopHolders = async (
  mintAddress: string
): Promise<RawHolder[]> => {
  // Returns at most 20 accounts.
  const largest = await heliusRpc<{ value: LargestTokenAccount[] }>(
    "getTokenLargestAccounts",
    [mintAddress, { commitment: "finalized" }]
  );
  if (largest.value.length > 0) {
    return largest.value.map((acc) => ({
      address: acc.address,
      uiAmount: acc.uiAmount ?? 0,
    }));
  }

  const [mintInfo, das] = await Promise.all([
    heliusRpc<ParsedMintAccount>(
      "getAccountInfo",
      [mintAddress, { encoding: "jsonParsed" }]
    ),
    heliusRpc<DasTokenAccountsResult>(
      "getTokenAccounts",
      { mint: mintAddress, limit: 10, options: { showZeroBalance: false } }
    ),
  ]);
  const decimals = mintInfo.value?.data?.parsed?.info?.decimals ?? 6;

  return (das.token_accounts ?? []).map((acc) => ({
    address: acc.address,
    uiAmount: acc.amount / Math.pow(10, decimals),
  }));
};

// ─── 2. Classify who owns each holding ──────────────────────────────────────
// Pool vaults are owned either by a pool account that belongs to the AMM
// program, or by one shared authority address per AMM. The authorities are
// plain system accounts, so they have to be listed by address.

// Program IDs checked on-chain (executable) on 2026-11-15.
const AMM_PROGRAMS = new Set([
  "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8", // Raydium AMM v4
  "CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C", // Raydium CPMM
  "CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK", // Raydium CLMM
  "LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj", // Raydium LaunchLab
  "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P", // Pump.fun bonding curve
  "pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA", // PumpSwap
  "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc", // Orca Whirlpool
  "LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo", // Meteora DLMM
  "cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG", // Meteora DAMM v2
  "Eo7WjKq67rjJQSZxS6z3YkapzY3eMj6Xy8X5EQVn5UaB", // Meteora dynamic pools
  "24Uqj9JCLxUeoC3hGfh5W3s9FM9uCHDS2SG3LYwBpyTi", // Meteora vault (holds dynamic pool funds)
  "dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN", // Meteora dynamic bonding curve
]);

// Each derived from its program ID and seed on 2026-11-15.
const AMM_AUTHORITIES = new Set([
  "5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1", // Raydium AMM v4
  "GpMZbSM2GgvTKHJirzeGfMFoaZ8UR2X7F4v8vHTvxFbL", // Raydium CPMM
  "WLHv2UAZm6z4KyaaELi5pjdbJh6RESMva1Rnn8pJVVh", // Raydium LaunchLab
  "HLnpSz9h2S4hiLQ43rnSD9XkcUThA7B8hQMKmDaiTLcC", // Meteora DAMM v2
  "FhVo3mqL8PW5pH5U2CN4XE33DokiyZnUwuGpH2hmHLuM", // Meteora dynamic bonding curve
]);

type OwnerKind = "wallet" | "pool" | "program";

/**
 * One request for up to 100 owners (the RPC limit); top holders are at most 20.
 * Replaces a scan of every token account of the mint.
 */
const classifyOwners = async (
  owners: string[]
): Promise<Map<string, OwnerKind>> => {
  const unique = [...new Set(owners)];
  const kinds = new Map<string, OwnerKind>();
  if (unique.length === 0) return kinds;

  const res = await heliusRpc<{ value: (AccountInfo | null)[] }>(
    "getMultipleAccounts",
    [unique, { encoding: "base64", dataSlice: { offset: 0, length: 0 } }]
  );

  unique.forEach((address, i) => {
    const program = res.value[i]?.owner;
    if (AMM_AUTHORITIES.has(address) || (program && AMM_PROGRAMS.has(program))) {
      kinds.set(address, "pool");
    } else if (program && program !== SYSTEM_PROGRAM) {
      kinds.set(address, "program");
    } else {
      // System-owned, or an address with no account yet: an ordinary wallet.
      kinds.set(address, "wallet");
    }
  });

  return kinds;
};

// ─── 3. Resolve token account → wallet owner in one batch call ──────────────
const getMultipleAccountOwners = async (
  tokenAccounts: string[]
): Promise<{ address: string; owner: string }[]> => {
  if (tokenAccounts.length === 0) return [];

  const res = await heliusRpc<{ value: (AccountInfo | null)[] }>(
    "getMultipleAccounts",
    [tokenAccounts, { encoding: "jsonParsed" }]
  );

  return tokenAccounts.map((address, i) => {
    const data = res.value[i]?.data;
    const owner = data && !Array.isArray(data) ? data.parsed?.info?.owner : undefined;
    return { address, owner: owner ?? address };
  });
};

// ─── 4. Bundle detection ─────────────────────────────────────────────────────
const detectBundling = (holders: Holder[]): AnalyzedHolder[] => {
  const isExcluded = (h: Holder) => h.isLP || h.isProgram;
  const realHolders = holders.filter((h) => !isExcluded(h));
  if (realHolders.length === 0) {
    return holders.map((h) => ({
      ...h,
      bundlingScore: 0,
      bundlingRisk: "Excluded",
      isSuspected: false,
    }));
  }

  const sorted = [...realHolders].sort((a, b) => b.uiAmount - a.uiAmount);
  const totalSupplyHeld = sorted.reduce((sum, h) => sum + h.uiAmount, 0);
  const trimmed = sorted.slice(1);

  const top5Ratio =
    sorted.slice(0, 5).reduce((s, h) => s + h.uiAmount, 0) / totalSupplyHeld;
  const top10Ratio =
    sorted.slice(0, 10).reduce((s, h) => s + h.uiAmount, 0) / totalSupplyHeld;

  const similarityThreshold = 0.03;
  const similarityClusters: string[] = [];
  for (let i = 0; i < trimmed.length; i++) {
    for (let j = i + 1; j < trimmed.length; j++) {
      const a = trimmed[i].uiAmount;
      const b = trimmed[j].uiAmount;
      if (Math.abs(a - b) / Math.max(a, b) < similarityThreshold) {
        similarityClusters.push(trimmed[i].walletAddress, trimmed[j].walletAddress);
      }
    }
  }
  const clusteredWallets = [...new Set(similarityClusters)];

  const entropy = -sorted.reduce((sum, h) => {
    const p = h.uiAmount / totalSupplyHeld;
    return p <= 0 ? sum : sum + p * Math.log2(p);
  }, 0);

  let globalScore = 0;
  if (top5Ratio > 0.5) globalScore += 25;
  if (top5Ratio > 0.7) globalScore += 40;
  if (top10Ratio > 0.8) globalScore += 20;
  if (clusteredWallets.length >= 3) globalScore += 25;
  if (clusteredWallets.length >= 5) globalScore += 40;
  if (entropy < 2) globalScore += 20;
  if (entropy < 1.5) globalScore += 35;
  globalScore = Math.min(globalScore, 100);

  return holders.map((holder): AnalyzedHolder => {
    if (isExcluded(holder)) {
      return { ...holder, bundlingScore: 0, bundlingRisk: "Excluded", isSuspected: false };
    }

    let walletScore = 0;
    if (clusteredWallets.includes(holder.walletAddress)) walletScore += 40;

    const ownershipRatio = holder.uiAmount / totalSupplyHeld;
    if (ownershipRatio > 0.1) walletScore += 20;
    if (ownershipRatio > 0.2) walletScore += 35;

    walletScore += globalScore * 0.5;
    walletScore = Math.min(walletScore, 100);

    return {
      ...holder,
      bundlingScore: walletScore,
      bundlingRisk: walletScore >= 70 ? "High" : walletScore >= 40 ? "Medium" : "Low",
      isSuspected: walletScore >= 40,
    };
  });
};

// ─── 5. Top holders with owners, in three requests ──────────────────────────
export const getTopHoldersWithOwners = async (mintAddress: string): Promise<AnalyzedHolder[]> => {
  "use cache";
  cacheLife({ stale: 120, revalidate: 120, expire: 900 });

  const rawHolders = await getTopHolders(mintAddress);
  const accountInfos = await getMultipleAccountOwners(rawHolders.map((h) => h.address));
  const ownerKinds = await classifyOwners(accountInfos.map((a) => a.owner));

  return detectBundling(
    rawHolders.map((h, i) => {
      const { owner } = accountInfos[i];
      const kind = ownerKinds.get(owner);
      return {
        tokenAccount: h.address,
        walletAddress: owner,
        uiAmount: h.uiAmount,
        isLP: kind === "pool",
        isProgram: kind === "program",
      };
    })
  );
};
