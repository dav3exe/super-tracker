# Session handoff: Super Tracker

Last updated: 16 November 2026.

## 0. Before anything else

- **Uncommitted work.** The fixes for the 16 November audit are in the working tree on branch `fix/audit-findings` (cut from `dev`), not committed. Commit them, then merge into `dev`.
- **Before giving the app to testers, add a shared store** (for example Upstash Redis) for the rate limit and the Helius credit budget. Today both are counted in memory per server instance, so on Vercel they don't add up across instances (see open item 2). The owner asked to be reminded of this.
- **Rotate the leaked keys** (open item 1).

## 1. What the project is

Super Tracker is a Solana memecoin analysis tool. In the owner's words: save memecoin traders time. Whatever they would check across several sites, they get by pasting one token address here.

For one mint address the page shows:

- **Summary:** price, market cap, liquidity, volume, holders, age and links.
- **Verdict strip:** the three findings a trader wants first (safety, organic score, launch buying), each linking to its panel.
- **Price chart:** candles from 1 minute to 1 day.
- **Organic market score:** four signals (wallet breadth, buy and sell balance, steady volume, volume against liquidity), read from a window that matches the token's age.
- **Safety checks:** mint and freeze authority, holder concentration, the creator's holding and history, liquidity depth and liquidity lock.
- **Launch buys:** wallets buying in the same block right after launch, in the token's first 100 transactions.
- **Top 10 holders:** pools and programs labelled, shared funders, new wallets, the creator, launch-group buyers and never-bought wallets flagged. Opening a holder shows its entry, sells and PnL, and on request its whole wallet.

The repo is `github.com/dav3exe/super-tracker` and is **public**. See [README.md](README.md) for data sources, API routes and setup.

## 2. Structure

```
src/
  app/            layout, page, providers, error, not-found, globals.css
  app/api/        Route Handlers: tokens/[mint] (+ chart, holders, holders/origins, launch, liquidity),
                  wallets/[address] (trades, overview)
  server/         env, errors, shared handler (api.ts), rate limit, credit budget, http, helius
  server/services token-overview, price-chart, sol-price, top-holders, holder-origins,
                  launch-history, liquidity-lock, wallet-history, trade-history, wallet-overview
  schemas/        Zod: address, token-search
  services/       thin browser functions that call the app's own /api routes
  hooks/          use-token (URL state), use-token-overview, use-price-chart, use-top-holders,
                  use-token-launch, use-trade-history, use-wallet-overview, use-theme
  lib/            api-client, trades, organic-score, safety-checks, launch, format, format-time,
                  theme, query-keys
  components/     dashboard, search, summary, verdict, safety, chart, score, launch buys,
                  holders, holder row, wallet panel, theme toggle, shared panel/stat/notice
  types/          token, chart, holders, launch, trades, wallet
```

Rules the code follows:

- The browser never calls a data provider. It calls `/api`, and the keys stay on the server.
- Every route goes through `handle()` in `src/server/api.ts`: rate limit, Zod validation, `{ data }` or `{ message, code }`.
- Provider calls are cached with `"use cache"` and `cacheLife`, and responses carry CDN cache headers.
- Errors carry their status and code in `digest`, because that is all that survives a `use cache` boundary in a production build. `readErrorDigest` in `src/server/errors.ts` reads it back.
- Every Helius call is charged against a daily credit budget (`src/server/credit-budget.ts`).
- The wallet routes only answer for a top holder of the `mint` passed with them.
- A wallet's trades are read from the before and after balances of each transaction. The network fee and rent for new accounts are left out for the fee payer, so a claim or a mint isn't read as a buy.
- The mint being analyzed lives in the URL (`/?mint=`).

## 3. What was done

### 15 November 2026

The Vite app was migrated to Next.js 16 and merged into `main` (PR #1). Then each item below was its own branch, merged into the local `dev`:

1. **`fix/data-layer-safety`**: RPC errors throw instead of reading as empty data; holder owners classified in one call; known AMM pools recognised; scans capped and cancellable; the whole-wallet panel on demand.
2. **`feat/light-mode`**: a brighter dark theme and an icy light theme with a remembered toggle.
3. **`feat/server-data-layer`**: all data behind Route Handlers; Jupiter for the overview, DexScreener for links, GeckoTerminal for candles with Birdeye as fallback; trades from Helius `getTransactionsForAddress` filtered by mint; SOL priced on the day of each trade.
4. **`fix/number-accuracy`**: two format bugs fixed; Vitest added.
5. **`feat/score-and-clusters`**: the new organic score, and a lookup of who funded each top holder's wallet.
6. **`feat/product-gaps`**: safety checks, holder share of supply, shareable URL, search form on React Hook Form and Zod.
7. **`feat/launch-and-liquidity`**: the liquidity lock check (RugCheck) and the launch buys panel.
8. **`feat/design-review-fixes`** and **`feat/design-review-layout`**: the verdict strip, and design fixes to the safety, launch and score panels.

### 16 November 2026

An audit of `dev` confirmed seven defects. All are fixed on **`fix/audit-findings`** (uncommitted):

1. **Launch buys counted mints and airdrops.** A buy now needs a wallet that signed, paid SOL or a stablecoin, and gained the token. BONK showed "Creator's own buy: 113.64%"; it no longer does.
2. **Holder PnL counted sales of transferred-in tokens as profit.** Only the bought share of a sale counts; the rest is shown separately as `unmatchedSellUsd`.
3. **A claim with high fees read as a buy.** The fee and new-account rent are left out for the fee payer.
4. **The verdict strip said "No risks found" when nothing was checked.** It now says that only when every check answered (`summarizeSafetyVerdict`).
5. **Failed funder lookups read as "no shared funders".** They are counted and shown, a partial answer is cached for 30 seconds, and a total failure is an error.
6. **Provider failures became a plain 500 in production.** Errors now carry their facts in `digest`.
7. **One visitor could use up the month's Helius credits.** A daily budget (`HELIUS_DAILY_CREDIT_BUDGET`, default 30,000) and top-holder-only wallet routes.

Smaller audit items, fixed on the same branch:

- **Security headers** on every response (`next.config.ts`): `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`. `X-Powered-By` is off. There is no Content-Security-Policy yet.
- **Large pools are no longer marked thin.** A pool of $1M or more passes the liquidity depth check whatever its share of market cap.
- **The holder fallback is removed.** It listed ten accounts in no particular order as "top holders".
- **Helius "overloaded" errors are retried once.** Large tokens such as BONK hit this on `getTokenLargestAccounts`.
- **`shadcn` moved to `devDependencies`**, so `npm audit --omit=dev` reports 0 issues.
- **Tests for the shared route handler** (`src/server/api.test.ts`) and the Helius client.

### Verification on `fix/audit-findings`

- `npx tsc --noEmit`, `npm run lint`, `npm test` (94 tests in 10 files) and `npm run build` pass.
- On a local production build (`next start`):
  - an invalid Helius key returns 502 with `UPSTREAM_ERROR`, not 500;
  - a budget of 2 credits returns 503 with `BUDGET_EXHAUSTED`;
  - a wallet that isn't a top holder returns 404, and a missing `mint` returns 400;
  - BONK no longer shows a creator buy, and the pump.fun test token still shows its real launch groups;
  - a holder's entry, PnL and whole-wallet panel were read live;
  - the four security headers are sent on pages and API routes, and `X-Powered-By` is not;
  - BONK loads its 10 holders and shows liquidity depth as good.

### Not verified

- The failed-funder message and the "sold more than it bought" note with live data (unit tested only).
- A token whose first 100 transactions hold no purchases, which shows "Couldn't tell" for launch buying (logic tested, not seen live).
- "Load more history" (needs a wallet with more than 500 moves of one token).
- A token where top holders really share a funder.
- The non-SOL swap notice and the program-account badge with real data.
- Anything on Vercel: function duration for the wallet overview (3 to 6 seconds locally), and how the per-instance counters behave.
- Mobile layout and keyboard use of the screens changed on 16 November; screen-reader passes.

## 4. Open items

1. **Rotate the keys.** The Birdeye, Helius and Bitquery keys are in public git history (commits `2853898` and `0858952`). The owner will do this. A history rewrite needs the owner's explicit yes and does not undo the leak.
2. **Add a shared store before testers use the app.** The rate limit, the Helius credit budget and the in-memory cache are per server instance. On Vercel several instances can run at once and each restarts at zero, so the daily cap isn't a true global limit. Move the counters to a shared store such as Upstash Redis; it needs the owner's account and two environment variables.
3. **Vercel environment.** Set `HELIUS_API_KEY`, and optionally `HELIUS_DAILY_CREDIT_BUDGET`, `BIRDEYE_API_KEY` and `BIRDEYE_API_URL`. Remove the old `NEXT_PUBLIC_*` variables.
4. **Same-block groups may over-flag busy launches.** Three wallets in one later block count as a group; on a hot launch they can be strangers. Not yet measured against real launches.
5. **No Content-Security-Policy.** The theme script in `<head>` and Next's inline scripts need nonces first.
6. **Launch and liquidity checks have limits.** Launch buys read only the first 100 transactions. The liquidity lock can't be read for concentrated-liquidity pools (Orca Whirlpool, Meteora DLMM, Raydium CLMM). The creator's past tokens are shown only as a count.
7. **Score thresholds** in `src/lib/organic-score.ts` and `src/lib/safety-checks.ts` are rules of thumb, not fitted to labelled tokens.
8. **Funder check limits.** Wallets with 1,000 or more transactions are skipped. A shared funder can be an exchange withdrawal wallet; the UI says so.
9. **Small trades.** SOL movements under about 0.003 SOL are read as transfers. A first deposit under 0.02 SOL into a brand-new account is read as rent, so a creator's very small buy in the creation transaction can be missed.
10. **Unpriced swaps.** Buys paid in a token other than SOL, USDC or USDT are counted but not priced.
11. **The Helius retry covers one error only** ("overloaded, please try again"). HTTP 429 and timeouts are not retried on the server; the browser retries failed requests twice.
12. **Chart toggles are 28px tall**; 44px is the touch-target recommendation.
13. **No tests for the individual route files or the components.** The shared handler, the Helius client and the pure logic are covered.
14. `reactCompiler` in `next.config.ts` is still off.

## 5. How to run

```bash
npm install
cp .env.example .env   # fill in HELIUS_API_KEY
npm run dev            # http://localhost:3000
```

Checks: `npx tsc --noEmit`, `npm run lint`, `npm test`, `npm run build`.

To test against a production build locally: `npm run build`, then `npx next start -p 3111`.

Use a small token for testing where possible. A wallet overview costs about 110 Helius credits, and the free plan is 1,000,000 a month.

## 6. Git state and owner preferences

- **Branches:**
  - `main` (`6542550`, pushed): the Next.js migration.
  - `dev` (`4571150`, local only): everything from 15 November. `origin/dev` is an old WIP commit. The owner asked to push `dev` on 15 November; the pre-push checks passed (24 commits, all by dav3exe, no attribution lines, no secrets) but the push itself was never run. Push after the audit fixes are merged in.
  - `fix/audit-findings` (local, uncommitted): the 16 November fixes.
- **Backup:** `stash@{0}` still holds the pre-migration Vite work.
- **Commits:** in the owner's name only, with no Claude attribution lines. Check `git log --format='%an <%ae>'` before any push.
- **Branching:** one feature branch per milestone, merged into `dev`; the owner tests `dev` at the end. Never commit straight to `main`.
- **Constraint:** everything runs on free API tiers. Count Helius credits for any new feature.
- **Line endings:** source files use CRLF, so scripted multi-line replacements must convert line endings or they silently miss.
