import { cacheLife } from "next/cache";
import { UpstreamError } from "@/server/errors";
import { heliusRpc } from "@/server/helius";
import { getTopHoldersWithOwners } from "@/server/services/top-holders";
import type { FundingCluster, HolderOrigins, WalletOrigin } from "@/types/holders";

const SIGNATURE_LIMIT = 1000;
/** Wallets looked up at once, to stay under the provider's requests-per-second limit. */
const CONCURRENCY = 4;

type SignatureInfo = { signature: string; blockTime: number | null };
type ParsedTransaction = {
  transaction: { message: { accountKeys: { pubkey: string }[] } };
} | null;

/** A wallet too busy or too old to trace: a real answer, not a failed lookup. */
const UNTRACEABLE: WalletOrigin = { txCount: null, firstSeen: null, funder: null };

/**
 * Two cheap requests per wallet. A wallet with fewer than 1,000 transactions
 * returns its whole history in one page, so the last entry is its first
 * transaction, and whoever paid that transaction's fee is who funded it.
 * Older, busier wallets are left untraced: they aren't freshly made.
 * Returns null when the lookup itself failed, which says nothing about the wallet.
 */
const getWalletOrigin = async (wallet: string): Promise<WalletOrigin | null> => {
  try {
    const signatures = await heliusRpc<SignatureInfo[]>("getSignaturesForAddress", [
      wallet,
      { limit: SIGNATURE_LIMIT },
    ]);
    if (signatures.length === 0 || signatures.length >= SIGNATURE_LIMIT) return UNTRACEABLE;

    const first = signatures[signatures.length - 1];
    const tx = await heliusRpc<ParsedTransaction>("getTransaction", [
      first.signature,
      { encoding: "jsonParsed", maxSupportedTransactionVersion: 0 },
    ]);
    const feePayer = tx?.transaction.message.accountKeys[0]?.pubkey;

    return {
      txCount: signatures.length,
      firstSeen: first.blockTime,
      funder: feePayer && feePayer !== wallet ? feePayer : null,
    };
  } catch (error) {
    // One wallet failing shouldn't hide the others' results.
    console.warn("Wallet origin lookup failed:", error);
    return null;
  }
};

/** Groups of two or more holders that share a funder, or that funded one another. */
export const findFundingClusters = (origins: Record<string, WalletOrigin>): FundingCluster[] => {
  const holders = new Set(Object.keys(origins));
  const byFunder = new Map<string, string[]>();

  for (const [wallet, origin] of Object.entries(origins)) {
    if (!origin.funder) continue;
    byFunder.set(origin.funder, [...(byFunder.get(origin.funder) ?? []), wallet]);
  }

  const clusters: FundingCluster[] = [];
  for (const [funder, wallets] of byFunder) {
    // A funder that is itself a top holder belongs to the group it funded.
    const members = holders.has(funder) ? [funder, ...wallets] : wallets;
    if (members.length >= 2) clusters.push({ funder, wallets: members });
  }
  return clusters.sort((a, b) => b.wallets.length - a.wallets.length);
};

/** Origins of the top holders' wallets, and which of them share a funder. */
export const getHolderOrigins = async (mint: string): Promise<HolderOrigins> => {
  "use cache";

  const holders = await getTopHoldersWithOwners(mint);
  const wallets = [
    ...new Set(holders.filter((h) => !h.isLP && !h.isProgram).map((h) => h.walletAddress)),
  ];

  const origins: Record<string, WalletOrigin> = {};
  let failedLookups = 0;
  for (let i = 0; i < wallets.length; i += CONCURRENCY) {
    const batch = wallets.slice(i, i + CONCURRENCY);
    const results = await Promise.all(batch.map(getWalletOrigin));
    batch.forEach((wallet, index) => {
      const origin = results[index];
      if (origin) origins[wallet] = origin;
      else failedLookups += 1;
    });
  }

  // Nothing could be read: fail, so the caller sees an error and nothing is cached.
  if (wallets.length > 0 && failedLookups === wallets.length) {
    throw new UpstreamError("Helius", "every wallet origin lookup failed");
  }

  // A partial answer is kept only briefly, so the missing wallets are retried soon.
  if (failedLookups > 0) cacheLife({ stale: 15, revalidate: 30, expire: 60 });
  else cacheLife({ stale: 600, revalidate: 900, expire: 3600 });

  return { origins, clusters: findFundingClusters(origins), failedLookups };
};
