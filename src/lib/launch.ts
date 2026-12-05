import type { EarlyBuy } from "@/types/launch";

/** Wallets buying in one block this early are very unlikely to be strangers. */
const MIN_GROUP_SIZE = 3;
/** Buys smaller than this share of supply are bot dust, not a position. */
const DUST_SHARE = 0.000_001;

export interface LaunchGroup {
  /** 0 is the block the token was created in. */
  blocksAfterLaunch: number;
  buyers: { wallet: string; tokens: number }[];
  tokens: number;
  /** Percent of total supply; null when supply is unknown. */
  supplyShare: number | null;
}

export interface LaunchAnalysis {
  /** What the creator wallet bought for itself, in any of the transactions read. */
  creatorTokens: number;
  creatorShare: number | null;
  /** Largest group first. */
  groups: LaunchGroup[];
  /** Every wallet that appears in a group. */
  groupedWallets: Set<string>;
  groupedTokens: number;
  groupedShare: number | null;
}

type LaunchContext = { creator: string | null; totalSupply: number | null };

/**
 * Finds groups of wallets that bought in the same block right after launch.
 *
 * A block lasts about 0.4 seconds. Landing several separate buys in one
 * block within the token's first transactions takes coordination, usually a
 * bundle sent by one person. Two cases count as a group:
 * - any wallet other than the creator buying in the creation block itself
 * - three or more wallets buying in the same later block
 */
export const analyzeLaunch = (
  buys: EarlyBuy[],
  { creator, totalSupply }: LaunchContext
): LaunchAnalysis => {
  const share = (tokens: number) =>
    totalSupply && totalSupply > 0 ? (tokens / totalSupply) * 100 : null;
  const isDust = (tokens: number) =>
    Boolean(totalSupply && totalSupply > 0 && tokens / totalSupply < DUST_SHARE);

  let creatorTokens = 0;
  // block → wallet → tokens, so two buys by one wallet in a block count once.
  const byBlock = new Map<number, Map<string, number>>();

  for (const buy of buys) {
    if (buy.wallet === creator) {
      creatorTokens += buy.tokens;
      continue;
    }
    const block = byBlock.get(buy.blocksAfterLaunch) ?? new Map<string, number>();
    block.set(buy.wallet, (block.get(buy.wallet) ?? 0) + buy.tokens);
    byBlock.set(buy.blocksAfterLaunch, block);
  }

  const groups: LaunchGroup[] = [];
  for (const [blocksAfterLaunch, wallets] of byBlock) {
    const buyers = [...wallets]
      .filter(([, tokens]) => !isDust(tokens))
      .map(([wallet, tokens]) => ({ wallet, tokens }))
      .sort((a, b) => b.tokens - a.tokens);

    const isGroup = blocksAfterLaunch === 0 ? buyers.length >= 1 : buyers.length >= MIN_GROUP_SIZE;
    if (!isGroup) continue;

    const tokens = buyers.reduce((sum, b) => sum + b.tokens, 0);
    groups.push({ blocksAfterLaunch, buyers, tokens, supplyShare: share(tokens) });
  }
  groups.sort((a, b) => b.tokens - a.tokens);

  const groupedTokens = groups.reduce((sum, g) => sum + g.tokens, 0);

  return {
    creatorTokens,
    creatorShare: share(creatorTokens),
    groups,
    groupedWallets: new Set(groups.flatMap((g) => g.buyers.map((b) => b.wallet))),
    groupedTokens,
    groupedShare: share(groupedTokens),
  };
};
