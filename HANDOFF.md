# Session handoff: Super Tracker

Last updated: 15 November 2026. Everything below is merged into the local `dev` branch. `dev` is not pushed.

## 1. What the project is

Super Tracker is a Solana memecoin analysis tool. In the owner's words: save memecoin traders time. Whatever they would check across several sites, they get by pasting one token address here.

The repo is `github.com/dav3exe/super-tracker` and is **public**. See [README.md](README.md) for the feature list, data sources, API routes and setup.

## 2. Structure

```
src/
  app/            layout, page, providers, error, not-found, globals.css
  app/api/        Route Handlers: tokens/[mint] (+ chart, holders, holders/origins),
                  wallets/[address] (trades, overview)
  server/         env, errors, shared handler (api.ts), rate limit, http, helius
  server/services token-overview, price-chart, sol-price, top-holders, holder-origins,
                  wallet-history, trade-history, wallet-overview
  schemas/        Zod: address, token-search
  services/       thin browser functions that call the app's own /api routes
  hooks/          use-token (URL state), use-token-overview, use-price-chart, use-top-holders,
                  use-trade-history, use-wallet-overview, use-theme
  lib/            api-client, trades (holder summary), organic-score, format, format-time,
                  theme, query-keys
  components/     dashboard, search, summary, safety, chart, score, holders, holder row,
                  wallet panel, theme toggle, shared panel/stat/notice
  types/          token, chart, holders, trades, wallet
```

Rules the code follows:

- The browser never calls a data provider. It calls `/api`, and the keys stay on the server.
- Every route goes through `handle()` in `src/server/api.ts`: rate limit, Zod validation, `{ data }` or `{ message, code }`.
- Provider calls are cached with `"use cache"` and `cacheLife`, and responses carry CDN cache headers.
- A holder's trades are read from the before and after balances of each transaction, not from its list of transfers.
- The mint being analyzed lives in the URL (`/?mint=`).

## 3. What was done on 15 November 2026

Each item was its own branch, merged into `dev`.

1. **`fix/data-layer-safety`**: RPC errors throw instead of reading as empty data; holder owners classified in one call instead of scanning every token account; known AMM pools recognised; scans capped and cancellable; the insider label only after a complete, successful read; the whole-wallet panel on demand; the `getAssetsByOwner` option that returned nothing fixed; a failed background refresh no longer wipes the page.
2. **`feat/light-mode`**: brighter dark theme, an icy light theme, a remembered toggle, theme-aware chart and toasts.
3. **`feat/server-data-layer`**: all data behind Route Handlers; Jupiter for the overview, DexScreener for links, GeckoTerminal for candles with Birdeye as fallback; trades from Helius `getTransactionsForAddress` filtered by mint (about 10 credits instead of 500); SOL priced on the day of each trade; wallet PnL by average cost with unmatched sells reported separately; axios and the browser-side API clients removed.
4. **`fix/number-accuracy`**: two format bugs fixed; Vitest added with tests for formatting, the trade summary and trade classification.
5. **`feat/score-and-clusters`**: new organic score (four measured signals, a window that matches the token's real age, no score for a token that is barely trading); the balance-similarity "bundle risk" replaced by a lookup of who funded each top holder's wallet.
6. **`feat/product-gaps`**: safety checks panel, holder share of supply, shareable URL, search form on React Hook Form and Zod, fuller token header.
7. **`feat/launch-and-liquidity`**: a liquidity lock check in the safety panel (RugCheck), and a launch panel that finds wallets buying in the same block in the token's first 100 transactions, with matching badges on holders.

### Verification

- `npx tsc --noEmit`, `npm run lint`, `npm test` (37 tests) and `npm run build` pass on `dev`.
- Checked live against real tokens: overview, chart, holders, pool labelling, holder origins, a holder's trades (SOL and stablecoin buys, sells), the wallet overview, the shared link, the back button, and the search form's empty, EVM, malformed, padded and double-submit cases.
- Looked at in both themes, and at 375px in light mode with no sideways scroll.
- Each route's bad-input and not-found responses were checked with curl.

### Not verified

- "Load more history" (needs a wallet with more than 500 moves of one token).
- A token where top holders do share a funder; the grouping is unit tested but was not seen live.
- The non-SOL swap notice and the program-account badge with real data.
- Error mapping in a production build. In development a provider failure inside a cached function keeps its name and maps to 502; a production build may strip it and return a plain 500.
- Behaviour on Vercel: function duration for the wallet overview (measured 3 to 6 seconds locally), and how well the in-memory cache and rate limit hold across serverless instances.
- Full keyboard-only and screen-reader passes.

## 4. Open items

1. **Rotate the keys.** The Birdeye, Helius and Bitquery keys are in public git history (commits `2853898` and `0858952`). The owner will do this. A history rewrite needs the owner's explicit yes and does not undo the leak.
2. **Vercel environment.** Add `HELIUS_API_KEY` (and optionally `BIRDEYE_API_KEY`, `BIRDEYE_API_URL`); remove the old `NEXT_PUBLIC_*` variables.
3. **Rate limit and cache are per instance.** For a real global limit, move the counter to a shared store such as Upstash Redis.
4. **Launch and liquidity checks have limits.** Launch buys read only the first 100 transactions, so later groups are missed. The liquidity lock comes from RugCheck and can't be read for concentrated-liquidity pools (Orca Whirlpool, Meteora DLMM, Raydium CLMM). The creator's past tokens are shown only as a count.
5. **Score thresholds** in `src/lib/organic-score.ts` and `src/components/token-safety.tsx` are rules of thumb. They have not been fitted to labelled tokens.
6. **Funder check limits.** Wallets with 1,000 or more transactions are skipped. A shared funder can be an exchange withdrawal wallet, and the UI says so.
7. **Trades under about 0.003 SOL** are read as transfers, because that is the size of a fee plus token-account rent.
8. **Unpriced swaps.** Buys paid in a token other than SOL, USDC or USDT are counted but not priced.
9. **Chart toggles are 28px tall**; 44px is the touch-target recommendation.
10. **No tests for the Route Handlers or components.** The pure logic is covered.
11. `reactCompiler` in `next.config.ts` is still off.

## 5. How to run

```bash
npm install
cp .env.example .env   # fill in HELIUS_API_KEY
npm run dev            # http://localhost:3000
```

Checks: `npx tsc --noEmit`, `npm run lint`, `npm test`, `npm run build`.

## 6. Git state and owner preferences

- **Branches:** `dev` (local) holds all of the above. `main` and `origin/dev` are unchanged. Nothing has been pushed.
- **Backup:** `stash@{0}` still holds the pre-migration Vite work.
- **Commits:** in the owner's name only, with no Claude attribution lines. Check `git log --format='%an <%ae>'` before any push.
- **Branching:** feature branches merged into `dev`; never commit straight to `main`.
- **Constraint:** everything runs on free API tiers. Count Helius credits for any new feature.
