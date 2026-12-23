# Momentum Rotation Bot

A deterministic paper-trading bot for hourly Solana bars, long-only and offline.

[![make.fun](https://make.fun/badge/u-anhtan7d123-hourly-solana-trading-c7512e04.svg)](https://make.fun/bounty/u-anhtan7d123-hourly-solana-trading-c7512e04)
[![rank](https://make.fun/badge/u-anhtan7d123-hourly-solana-trading-c7512e04/ssjeje998-afk/hourly-solana-bot-dec23/rank.svg)](https://make.fun/bounty/u-anhtan7d123-hourly-solana-trading-c7512e04/leaderboard)
[![reward](https://make.fun/badge/u-anhtan7d123-hourly-solana-trading-c7512e04/ssjeje998-afk/hourly-solana-bot-dec23/reward.svg)](https://make.fun/bounty/u-anhtan7d123-hourly-solana-trading-c7512e04)

Entry for the make.fun bounty [Hourly Solana Trading Bot Challenge (Dec 22)](https://make.fun/bounty/u-anhtan7d123-hourly-solana-trading-c7512e04):
a deterministic paper-trading bot on the `solana-bars-1h` template (hourly
bars, 10,000 USDC paper capital, long only, no leverage, 25% max weight per
symbol, ranked by net PnL against the buy-and-hold baseline). Paper money
only; no real funds are traded.

## Strategy

Momentum ranking across seven coins, holding the top four.

Waits for 12 bars of history, then every 12 hourly bars ranks FARTCOIN, JITOSOL, POPCAT, RAY, SOL, WETH and WIF by volatility-adjusted trailing momentum (up to 36h), keeps the top 4 that also trade above their 24h EMA, and
targets 24% in each. A basket-regime scale cuts exposure to 60% / 25% when the universe's 24h return is mildly / strongly negative, so a falling market mostly means holding cash. Rebalancing uses an 8%-of-equity band to limit fee churn.

A small probe-trade guardrail guarantees the template's minimum of 8 trades
even if the strategy itself stays quiet. The bot is fully deterministic: no
clock, no randomness, no network — the same bars always produce the same
orders.

## Dev-window result

Graded locally with the kit's own `grade-local` on the published dev window
(136 hourly bars, a falling market): **net PnL -201.65 USDC (-2.02%), 22 trades, max drawdown 2.52%**, versus the
buy-and-hold baseline's **-869.34 USDC (-8.69%)**, 7 trades, max drawdown
10.92%. Past dev performance does not guarantee the forward window.

## Layout

- `main.ts` — the strategy (Node 22, erasable TypeScript, no dependencies)
- `vendor/makefun-bars.ts` — the kit's bars-replay protocol shim
- `LICENSE` — MIT
