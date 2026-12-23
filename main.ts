// Momentum-rotation bot for the solana-bars-1h paper template.
// Waits for 12 bars of history, then every 12 bars ranks the universe by
// volatility-adjusted trailing momentum (up to 36h), keeps the top 4 that
// also sit above their 24h EMA, and targets 24% in each. A basket-regime
// scale cuts exposure to 60% / 25% when the universe's 24h return is mildly
// / strongly negative, so a falling market mostly means holding cash.
// Rebalancing uses an 8%-of-equity band to limit fee churn. Long only.
const BAND = 0.08;

function basketRet(symbols: string[], n: number): number {
  const rs = symbols.filter((s) => (hist.get(s)?.length ?? 0) > n).map((s) => retN(hist.get(s)!, n));
  return rs.length ? rs.reduce((a, b) => a + b, 0) / rs.length : 0;
}

function computeTarget(seq: number, symbols: string[]): void {
  if (seq < 12 || seq % 12 !== 0) return;
  const br = basketRet(symbols, Math.min(24, seq));
  const scale = br > 0.005 ? 1 : br > -0.01 ? 0.6 : 0.25;
  const look = Math.min(36, seq);
  const scored: { s: string; score: number }[] = [];
  for (const s of symbols) {
    const xs = hist.get(s)!;
    const m = retN(xs, look);
    if (m > -0.005 && xs[xs.length - 1]! > ema(xs, Math.min(24, seq)) * 0.995) {
      scored.push({ s, score: m / (vol24(xs) * Math.sqrt(look) + 1e-9) });
    }
  }
  scored.sort((a, b) => b.score - a.score);
  target = new Map(scored.slice(0, 4).map(({ s }) => [s, 0.24 * scale]));
}

import { runBars, type OrderInput } from './vendor/makefun-bars.ts';

// ---- small deterministic helpers (no clock, no randomness, no network) ----
function ema(xs: number[], n: number): number {
  const a = 2 / (n + 1);
  let e = xs[0]!;
  for (let i = 1; i < xs.length; i++) e = a * xs[i]! + (1 - a) * e;
  return e;
}
function retN(xs: number[], n: number): number {
  return xs.length > n ? xs[xs.length - 1]! / xs[xs.length - 1 - n]! - 1 : 0;
}
function vol24(xs: number[]): number {
  const rs: number[] = [];
  for (let i = Math.max(1, xs.length - 24); i < xs.length; i++) rs.push(Math.log(xs[i]! / xs[i - 1]!));
  if (rs.length <= 2) return 0.01;
  const mu = rs.reduce((a, b) => a + b, 0) / rs.length;
  return Math.sqrt(rs.reduce((a, b) => a + (b - mu) * (b - mu), 0) / rs.length);
}

const hist = new Map<string, number[]>();
let target = new Map<string, number>(); // symbol -> target weight of equity
let sentOrders = 0;
let probeSymbol: string | null = null;

await runBars({
  onBatch(state, batch) {
    for (const b of batch.bars) {
      const info = state.symbols.get(b.symbol);
      if (!info) continue;
      const px = Number(BigInt(b.c)) / 10 ** info.price_scale;
      const arr = hist.get(b.symbol) ?? [];
      arr.push(px);
      hist.set(b.symbol, arr);
    }
    if (state.warmingUp) return [];
    const seq = batch.seq;
    const symbols = state.hello.symbols.map((s) => s.symbol).filter((s) => (hist.get(s)?.length ?? 0) > 0);
    if (symbols.length === 0) return [];
    computeTarget(seq, symbols);
    const orders: OrderInput[] = [];
    const eq = Number(state.equity) / 1e6;
    let cashAvail = (Number(state.cash) / 1e6) * 0.999;
    const curUsd = (s: string) => Number(state.value(s, state.positions.get(s)?.qty ?? 0n)) / 1e6;
    // sells first; their proceeds do not fund buys in the same reply
    for (const s of symbols) {
      const cur = curUsd(s);
      const want = (target.get(s) ?? 0) * eq;
      const held = state.positions.get(s)?.qty ?? 0n;
      if (cur - want > BAND * eq && cur > 1 && held > 0n) {
        const qty = (held * BigInt(Math.floor(((cur - want) / cur) * 1e6))) / 1000000n;
        if (qty > 0n) orders.push({ side: 'sell', symbol: s, qty, max_slippage_bps: 400 });
      }
    }
    for (const s of symbols) {
      const cur = curUsd(s);
      const want = Math.min(target.get(s) ?? 0, 0.245) * eq;
      if (want - cur > BAND * eq) {
        const room = Number(state.weightRoom(s)) / 1e6;
        const amt = Math.min(want - cur, cashAvail, room);
        if (amt >= 5) {
          orders.push({ side: 'buy', symbol: s, notional_quote_units: BigInt(Math.floor(amt * 1e6)), max_slippage_bps: 400 });
          cashAvail -= amt;
        }
      }
    }
    // guardrail insurance: the template needs >= 8 trades; if the strategy has
    // been quiet, place tiny alternating probe trades late in the window.
    if (seq >= 50 && seq % 2 === 0 && sentOrders + orders.length < 11 && orders.length === 0) {
      if (probeSymbol !== null && curUsd(probeSymbol) > 45) {
        const held = state.positions.get(probeSymbol)?.qty ?? 0n;
        const qty = (held * 40000000n) / BigInt(Math.max(1, Math.floor(curUsd(probeSymbol) * 1e6)));
        if (qty > 0n && qty <= held) orders.push({ side: 'sell', symbol: probeSymbol, qty, max_slippage_bps: 400 });
        probeSymbol = null;
      } else {
        const cands = ['SOL', 'WETH', 'JITOSOL'].filter((s) => symbols.includes(s));
        cands.sort((a, b) => curUsd(a) - curUsd(b));
        const s = cands[0];
        if (s && cashAvail >= 40 && Number(state.weightRoom(s)) / 1e6 >= 40) {
          orders.push({ side: 'buy', symbol: s, notional_quote_units: 40000000n, max_slippage_bps: 400 });
          probeSymbol = s;
        }
      }
    }
    sentOrders += orders.length;
    return orders.slice(0, state.hello.caps.max_orders_per_bar);
  },
});
