# Super Tracker

Solana memecoin analysis on one page. Paste a token mint address and get:

- **Token header**: price and 24h change, market cap, liquidity, 24h volume, holders, age and links.
- **Price chart**: the latest 500 candles at 1m, 5m, 15m, 1H, 4H or 1D.
- **Organic market score**: 0–100 from wallet breadth, buy and sell balance, steady volume and volume against liquidity. A rule of thumb, not a verdict.
- **Safety checks**: mint and freeze authority, largest holders, the creator's holding and history, liquidity depth, and whether liquidity is locked or burned.
- **Launch buys**: wallets that bought in the same block in the token's first 100 transactions.
- **Top 10 holders**: pools and program accounts labelled, holders that share a funding wallet flagged, each holder's share of supply, entry, sells and PnL, and a whole-wallet overview on demand.

An analysis lives in the URL (`/?mint=<address>`), so it can be shared and survives a refresh. Light and dark themes.

## Stack

Next.js 16 (App Router), React 19, TypeScript (strict), Tailwind CSS 4, shadcn/ui, TanStack React Query, React Hook Form, Zod, lightweight-charts, Vitest.

## Setup

```bash
npm install
cp .env.example .env   # then fill in your keys
npm run dev            # http://localhost:3000
```

| Variable | Required | Used for |
| --- | --- | --- |
| `HELIUS_API_KEY` | Yes | Holders, wallet history, portfolio |
| `BIRDEYE_API_KEY` | No | Fallback chart source |
| `BIRDEYE_API_URL` | No | Defaults to `https://public-api.birdeye.so` |
| `HELIUS_DAILY_CREDIT_BUDGET` | No | Most Helius credits the server may spend in a day (UTC). Defaults to `30000` |

The keys are read only on the server. The browser calls this app's own `/api` routes.

## Data sources

| Data | Source | Key | Cost |
| --- | --- | --- | --- |
| Price, supply, safety facts, trading stats | Jupiter Tokens v2 | None | Free |
| Website and social links | DexScreener | None | Free |
| Locked or burned liquidity | RugCheck | None | Free |
| First 100 transactions (launch buys) | Helius `getTransactionsForAddress` | Required | 10 credits, cached for a day |
| Candles | GeckoTerminal, then Birdeye | None / optional | Free (30 calls a minute) |
| SOL price, now and by day | Jupiter, GeckoTerminal | None | Free |
| Top holders and who owns them | Helius RPC | Required | 3 credits |
| Who funded each top holder | Helius RPC | Required | Up to about 40 credits |
| One holder's trades in the token | Helius `getTransactionsForAddress` | Required | About 10 credits |
| Whole-wallet overview | Helius DAS and `getTransactionsForAddress` | Required | Up to about 110 credits |

Provider responses are cached on the server and at the CDN, so repeat views of the same token cost little or nothing.

## API

Every route is a public `GET`, validates its input with Zod, and is rate limited per client. Success is `{ data }`; failure is `{ message, code }`.

| Route | Returns |
| --- | --- |
| `/api/tokens/:mint` | Token overview |
| `/api/tokens/:mint/chart?interval=15m` | Candles |
| `/api/tokens/:mint/holders` | Top holders, classified |
| `/api/tokens/:mint/holders/origins` | Each holder's funder and shared-funder groups |
| `/api/tokens/:mint/launch` | Buys in the token's first 100 transactions |
| `/api/tokens/:mint/liquidity` | Share of pooled liquidity that is locked or burned |
| `/api/wallets/:address/trades?mint=…&cursor=…` | A holder's trades in one token |
| `/api/wallets/:address/overview?mint=…` | Holdings and a year of trading PnL |

The two wallet routes only answer for a wallet that is one of the top holders of `mint`; any other wallet gets a 404. Once the day's Helius credit budget is spent, routes that need Helius return 503 with the code `BUDGET_EXHAUSTED` until the next UTC day.

## Scripts

- `npm run dev`: development server
- `npm run build`: production build
- `npm run lint`: ESLint
- `npm test`: unit tests
- `npx tsc --noEmit`: type check

## Deploying

Set `HELIUS_API_KEY` (and optionally the Birdeye variables) in the host's environment settings. The old `NEXT_PUBLIC_*` variables are no longer read and should be removed.
