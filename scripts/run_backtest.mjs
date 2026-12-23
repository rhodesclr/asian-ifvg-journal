import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  vancouverParts,
  computeAtrSeries,
  runAsianFvgSimulation,
} from "../engine.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CACHE_PATH = path.resolve(__dirname, "..", "data", "year_15m_cache.json");
const OUT_JSON = path.resolve(__dirname, "..", "data", "backtest_results.json");
const OUT_JS = path.resolve(__dirname, "..", "data", "backtest_results.js");

const MARKET_CONFIGS = {
  INTC:   { coin: "xyz:INTC",   role: "Active (17:00 SL / C1 if <0.6 ATR · Stretch 2-3.5R · Hold)",                           waitCandles: 0, stopCandle: "1700_c1_min06",        stopBufferAtr: 0.0,  useTightStretch: true,  minStopAtr: 0.0, morningCutoffHour: null },
  CRWV:   { coin: "xyz:CRWV",   role: "Active (Closer(17:00, C1) >=0.6 ATR +0.05 ATR buf SL · Flat 2R · 11:00 a.m. Exit)",   waitCandles: 0, stopCandle: "closer_1700_c1_min06", stopBufferAtr: 0.05, useTightStretch: false, minStopAtr: 0.0, morningCutoffHour: 11 },
  SILVER: { coin: "xyz:SILVER", role: "Active (Wait 1 · Closer(17:00, FVG C1) SL · Stretch · Min 1.2 · 11:00 a.m. Exit)",   waitCandles: 1, stopCandle: "closer_1700_c1",       stopBufferAtr: 0.0,  useTightStretch: true,  minStopAtr: 1.2, morningCutoffHour: 11 },
  GOLD:   { coin: "xyz:GOLD",   role: "Active (Wait 1 · Further(17:15, FVG C1) SL · Stretch · Min 1.2 ATR)",                 waitCandles: 1, stopCandle: "further_1715_c1",      stopBufferAtr: 0.0,  useTightStretch: true,  minStopAtr: 1.2, morningCutoffHour: null },
};

const SESSION_DAYS = new Set(["Sun", "Mon", "Tue", "Wed", "Thu"]);

function summarizeTrades(trades, keyFn, useNet = false) {
  const groups = new Map();
  for (const t of trades) {
    const k = keyFn(t);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(t);
  }
  const out = {};
  for (const [k, arr] of groups.entries()) {
    const vals = arr.map((t) => (useNet ? t.netR : t.rawR));
    const wins = arr.filter((t) => t.status === "WIN" || t.rawR > 0).length;
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    out[k] = {
      trades: arr.length,
      winRate: (100 * wins) / arr.length,
      expectancyR: mean,
    };
  }
  return out;
}

function calcMaxDrawdown(rValues) {
  let eq = 0;
  let peak = 0;
  let maxDd = 0;
  for (const r of rValues) {
    eq += r;
    if (eq > peak) peak = eq;
    const dd = peak - eq;
    if (dd > maxDd) maxDd = dd;
  }
  return maxDd;
}

function runEveningDriftBaseline(bars15m, dir, feeRatePerSide = 0.0002) {
  const atr14 = computeAtrSeries(bars15m, 14);
  const trades = [];
  let lastDate = null;

  for (let i = 15; i < bars15m.length - 1; i++) {
    const b = bars15m[i];
    const vp = vancouverParts(b.t);
    // 17:00 Vancouver open bar (Sunday-Thursday)
    if (SESSION_DAYS.has(vp.weekday) && vp.hour === 17 && vp.minute === 0 && lastDate !== vp.dateKey) {
      lastDate = vp.dateKey;
      const risk = atr14[i];
      if (!Number.isFinite(risk) || risk <= 0) continue;
      const entry = b.o;
      const stop = entry - dir * risk;
      const target = entry + dir * 2.0 * risk;

      const end = Math.min(bars15m.length - 1, i + 192);
      let rawR = null;
      let exitPrice = null;
      for (let j = i; j <= end; j++) {
        const bj = bars15m[j];
        const hitS = dir > 0 ? bj.l <= stop : bj.h >= stop;
        const hitT = dir > 0 ? bj.h >= target : bj.l <= target;
        if (hitS) {
          rawR = -1.0;
          exitPrice = stop;
          break;
        }
        if (hitT) {
          rawR = 2.0;
          exitPrice = target;
          break;
        }
      }
      if (rawR === null && i + 192 < bars15m.length) {
        exitPrice = bars15m[i + 192].c;
        rawR = (dir * (exitPrice - entry)) / risk;
      }
      if (rawR !== null) {
        const netR = rawR - ((entry + exitPrice) * feeRatePerSide) / risk;
        trades.push({ rawR, netR });
      }
    }
  }
  if (trades.length === 0) return { trades: 0, rawR: null, netR: null };
  return {
    trades: trades.length,
    rawR: trades.reduce((a, b) => a + b.rawR, 0) / trades.length,
    netR: trades.reduce((a, b) => a + b.netR, 0) / trades.length,
  };
}

function atrBucket(v) {
  if (v == null || !Number.isFinite(v)) return "n/a";
  if (v < 0.25) return "<0.25";
  if (v < 0.5) return "0.25-0.50";
  if (v <= 1.0) return "0.50-1.00";
  return ">1.00";
}

function main() {
  const cache = JSON.parse(fs.readFileSync(CACHE_PATH, "utf8"));
  const audit = {
    generatedAt: new Date().toISOString(),
    candlesFetchedAt: cache.fetchedAt,
    feeRatePerSide: 0.0002,
    markets: {},
  };

  console.log("=== ASIAN 3-CANDLE FVG 2R (17:00 OPEN STOP) — BREAKOUT AUDIT ===\n");

  for (const [key, cfg] of Object.entries(MARKET_CONFIGS)) {
    const m = cache.markets[key];
    if (!m || !m.bars15m?.length) continue;
    const sim = runAsianFvgSimulation(m.bars15m, [], [], {
      tpR: 2.0,
      useTightStretch: cfg.useTightStretch,
      stretchStartAtr: 3.0,
      stretchSlopeR: 0.5,
      stretchMaxR: 3.5,
      stopBuffer: 0.0,
      stopBufferAtr: cfg.stopBufferAtr ?? 0.0,
      round2Decimals: true,
      minGapAtr: 0.30,
      minGapWidth: 0.0,
      minStopAtr: cfg.minStopAtr,
      maxStopAtr: 4.0,
      waitCandles: cfg.waitCandles || 0,
      stopCandle: cfg.stopCandle || "1700",
      morningCutoffHour: cfg.morningCutoffHour,
      onlyFirst: true,
      maxHoldBars: 192,
      feeRatePerSide: 0.0002,
    });

    const closed = sim.signals.filter((s) => s.status !== "OPEN");
    const wins = closed.filter((s) => s.status === "WIN" || s.rawR > 0).length;
    const time6amExits = closed.filter((s) => s.status === "TIME_6AM").length;
    const rawMean = closed.length ? closed.reduce((a, s) => a + s.rawR, 0) / closed.length : 0;
    const netMean = closed.length ? closed.reduce((a, s) => a + s.netR, 0) / closed.length : 0;
    const totalNetR = closed.reduce((a, s) => a + s.netR, 0);
    const hold48Closed = closed.filter((s) => s.hold48hNetR != null);
    const hold48hNetMean = hold48Closed.length ? hold48Closed.reduce((a, s) => a + s.hold48hNetR, 0) / hold48Closed.length : 0;
    const delayClosed = closed.filter((s) => s.delayRawR != null);
    const delayRawMean = delayClosed.length ? delayClosed.reduce((a, s) => a + s.delayRawR, 0) / delayClosed.length : 0;
    const delayNetMean = delayClosed.length ? delayClosed.reduce((a, s) => a + s.delayNetR, 0) / delayClosed.length : 0;

    const mid = Math.floor(closed.length / 2);
    const firstHalf = closed.slice(0, mid);
    const secondHalf = closed.slice(mid);
    const firstHalfNetR = firstHalf.length ? firstHalf.reduce((a, s) => a + s.netR, 0) / firstHalf.length : null;
    const secondHalfNetR = secondHalf.length ? secondHalf.reduce((a, s) => a + s.netR, 0) / secondHalf.length : null;

    const ambiguousCount = closed.filter((s) => s.ambiguousSameBar).length;
    const maxDdR = calcMaxDrawdown(closed.map((s) => s.netR));

    const driftLong = runEveningDriftBaseline(m.bars15m, 1);
    const driftShort = runEveningDriftBaseline(m.bars15m, -1);

    const startPt = m.bars15m.length ? vancouverParts(m.bars15m[0].t).label : "-";
    const endPt = m.bars15m.length ? vancouverParts(m.bars15m[m.bars15m.length - 1].t).label : "-";

    const summary = {
      key,
      coin: cfg.coin,
      role: cfg.role,
      bars15m: m.bars15m.length,
      startPt,
      endPt,
      totalSignals: sim.signals.length,
      closedTrades: closed.length,
      openTrades: sim.signals.length - closed.length,
      wins,
      time6amExits,
      winRatePct: closed.length ? (100 * wins) / closed.length : 0,
      claimedRawR: null,
      rawExpectancyR: rawMean,
      netExpectancyR: netMean,
      hold48hNetExpectancyR: hold48hNetMean,
      totalNetR,
      delayRawExpectancyR: delayRawMean,
      delayNetExpectancyR: delayNetMean,
      firstHalfNetR,
      secondHalfNetR,
      maxDrawdownR: maxDdR,
      ambiguousSameBarCount: ambiguousCount,
      byEmaAgree: summarizeTrades(closed, (s) => `${s.emaAgree}/3`, true),
      byBeyondAtr: summarizeTrades(closed, (s) => atrBucket(s.beyondAtr), true),
      driftBaseline: { long: driftLong, short: driftShort },
      signals: sim.signals.slice(-80),
    };

    audit.markets[key] = summary;

    console.log(
      `${key.padEnd(7)} (${cfg.coin.padEnd(10)}) | ${startPt.slice(0, 10)}..${endPt.slice(0, 10)} | ` +
        `Closed=${String(closed.length).padStart(2)} | WR=${summary.winRatePct.toFixed(1)}% | ` +
        `Raw=${rawMean >= 0 ? "+" : ""}${rawMean.toFixed(3)}R | Net=${netMean >= 0 ? "+" : ""}${netMean.toFixed(3)}R | ` +
        `1-BarDelayNet=${delayNetMean >= 0 ? "+" : ""}${delayNetMean.toFixed(3)}R | ` +
        `1st/2nd=${firstHalfNetR != null ? firstHalfNetR.toFixed(2) : "-"}/${secondHalfNetR != null ? secondHalfNetR.toFixed(2) : "-"} | ` +
        `MaxDD=${maxDdR.toFixed(2)}R | SameBar=${ambiguousCount}`
    );
    console.log(
      `   17:00 Drift Baseline (1 ATR stop, 2R target): LONG=${driftLong.netR != null ? driftLong.netR.toFixed(3) : "-"}R (${driftLong.trades}), SHORT=${driftShort.netR != null ? driftShort.netR.toFixed(3) : "-"}R (${driftShort.trades})`
    );
  }

  fs.writeFileSync(OUT_JSON, JSON.stringify(audit, null, 2));
  fs.writeFileSync(OUT_JS, `window.BACKTEST_AUDIT = ${JSON.stringify(audit)};\n`);
  console.log("\nWrote backtest audit to", OUT_JSON);
}

main();
