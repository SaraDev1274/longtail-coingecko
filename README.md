# Token Due-Diligence Agent

**A Solana token due-diligence agent powered by the CoinGecko API.**
Built for **Long Tail: a CoinGecko API Hackathon on Solana** (Superteam Earn), **AI Agents** track.

Give it a Solana token address (or a ticker) and it acts as a research agent:
it calls the CoinGecko API for price history, onchain liquidity, holder
concentration, mint/freeze authority (security flags) and same-category peers,
then writes a short memo in which **every number is backed by a linked
CoinGecko source**. The verdict label (WATCH / CAUTION / AVOID) is the agent's
own computation — not a CoinGecko field — and the UI/README say so.

- **Live sample output:** `examples/bonk/memo.md`, `examples/jup/memo.md` (generated live 2026-12-09)
- **Dashboard:** `docs/index.html` (static page rendering the sample memos)

## What is new (originality note — feature built from 1 Dec 2026)

This entry is a **new feature built on 2026-12-09, after 1 Dec 2026**, as the
hackathon rules require for work that reuses an earlier project. It reuses only
the *scoring idea* of the author's earlier CMC Token Radar (a deterministic
ranking dashboard). Everything CoinGecko/Solana/agent-related is new code
written for Long Tail:

| New for Long Tail | File |
|---|---|
| CoinGecko API client — Pro (Analyst) mode + public/GeckoTerminal fallback, retry, call log | `lib/coingecko.ts` |
| Due-diligence agent: address/ticker → evidence-linked memo, risk flags, verdict | `lib/agent.ts` |
| CLI entry point + evidence log writer | `main.ts`, `evidence/` |
| Static memo dashboard | `docs/` |

## How CoinGecko API is used

CoinGecko data is the core of the product — the agent has no other data source:

- `/onchain/networks/solana/tokens/{address}/info` — name, GT Score, **mint/freeze authority**, holder distribution
- `/onchain/networks/solana/tokens/{address}` (`include=top_pools`) — price, market cap, FDV, 24h volume, total reserve (liquidity), top Solana pools
- `/onchain/networks/solana/tokens/{address}/top_holders` — holder concentration (Analyst plan)
- `/onchain/networks/solana/pools/{pool}/ohlcv/day` — 30-day price history of the top pool
- `/search`, `/coins/{id}`, `/coins/markets?category=…` — ticker resolution and same-category peer comparison

With an Analyst key (`COINGECKO_API_KEY`, Pro base `https://pro-api.coingecko.com/api/v3`,
header `x-cg-pro-api-key`) the agent uses the Pro endpoints incl. Analyst-only
top holders. Without a key it falls back to the CoinGecko public API +
GeckoTerminal v2 (CoinGecko's onchain API) and labels the memo accordingly —
holder concentration then comes from token info's distribution, never invented.

## How Solana is used

All onchain data is **Solana** data: the network id `solana` is used in every
onchain path, tokens are addressed by their Solana mint address, liquidity and
price history come from Solana DEX pools, and the security checks read Solana
mint/freeze authorities. Ticker input is resolved to the coin's Solana address
via CoinGecko (`platforms.solana`).

## Run it

```bash
# Node 22+ (native fetch + type-stripping; no dependencies, no build step)
node main.ts DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263   # BONK by address
node main.ts JUP                                              # Jupiter by ticker
# optional Analyst key: COINGECKO_API_KEY=… node main.ts …  (or .coingecko_api_key file, git-ignored)
# output: out/memo.md + out/memo.json, call log in evidence/api-calls.json
open docs/index.html
```

See `.env.example`. Never commit an API key.

## Screenshots

![Title](screenshots/01-title.png)
![BONK memo summary](screenshots/02-bonk-memo.png)
![JUP memo summary](screenshots/03-jup-memo.png)

Sample memos are in `examples/` and the static dashboard is in `docs/`.
Demo video (84 seconds): see the submission / repository About link.

## License

MIT (see `LICENSE`). Data: CoinGecko API. This is research assistance, not financial advice.
