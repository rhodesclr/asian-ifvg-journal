import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Engine from "../engine.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const YEAR_CACHE_PATH = path.resolve(ROOT, "data", "year_15m_cache.json");
const STRICT_CACHE_PATH = path.resolve(ROOT, "data", "breakout_strict1700_cache.json");
const AUDIT_CACHE_PATH = path.resolve(ROOT, "data", "audit_47mkt_15m_candles.json");
const OUT_JS_PATH = path.resolve(ROOT, "data", "heater_radar.js");

const CORE_RULES = {
  INTC:   { coin: "xyz:INTC",   group: "stock", isCore: true,  excludedFtmo: false, waitCandles: 0, stopCandle: "1700_c1_min06",        stopBufferAtr: 0.0,  useTightStretch: true,  minStopAtr: 0.0, morningCutoffHour: null },
  CRWV:   { coin: "xyz:CRWV",   group: "stock", isCore: false, excludedFtmo: false, waitCandles: 0, stopCandle: "closer_1700_c1_min06", stopBufferAtr: 0.05, useTightStretch: false, minStopAtr: 0.0, morningCutoffHour: 11   },
  SILVER: { coin: "xyz:SILVER", group: "rwa",   isCore: true,  excludedFtmo: false, waitCandles: 1, stopCandle: "closer_1700_c1",       stopBufferAtr: 0.0,  useTightStretch: true,  minStopAtr: 1.2, morningCutoffHour: 11   },
  GOLD:   { coin: "xyz:GOLD",   group: "rwa",   isCore: true,  excludedFtmo: false, waitCandles: 1, stopCandle: "further_1715_c1",      stopBufferAtr: 0.0,  useTightStretch: true,  minStopAtr: 1.2, morningCutoffHour: null },
};

function computeHeaterMetrics(sym, group, coin, isCore, barsRaw, opts) {
  const bars = barsRaw.map(Engine.normalizeCandle).filter(Boolean).sort((a, b) => a.t - b.t);
  const sim = Engine.runAsianFvgSimulation(bars, [], [], {
    marketKey: sym,
    isCrypto: group === "crypto",
    tpR: 2.0,
    minGapAtr: 0.30,
    maxStopAtr: 4.0,
    minStopAtr: opts.minStopAtr ?? 0.0,
    waitCandles: opts.waitCandles ?? 0,
    stopCandle: opts.stopCandle || "closer_1700_c1",
    stopBufferAtr: opts.stopBufferAtr ?? 0.0,
    round2Decimals: true,
    useTightStretch: opts.useTightStretch ?? true,
    morningCutoffHour: opts.morningCutoffHour !== undefined ? opts.morningCutoffHour : 11,
    feeRatePerSide: group === "crypto" ? 0.0004 : 0.0002,
    swapRatePer4h: 0.000055,
  });

  const cl = sim.signals.filter((s) => s.status !== "OPEN");
  const sumR = (arr) => arr.reduce((a, x) => a + Number(x.netR || 0), 0);
  const winsOf = (arr) => arr.filter((x) => Number(x.netR || 0) > 0).length;

  const yearTrades = cl.length;
  const yearTotalR = Number(sumR(cl).toFixed(2));
  const yearAvgR = yearTrades ? Number((yearTotalR / yearTrades).toFixed(3)) : 0;
  const yearWinRate = yearTrades ? Number(((100 * winsOf(cl)) / yearTrades).toFixed(1)) : 0;

  const maxT = bars.length ? bars[bars.length - 1].t : Date.now();
  const last30 = cl.filter((s) => s.t >= maxT - 30 * 86400_000);
  const last10 = cl.slice(-10);
  const last5 = cl.slice(-5);
  const long10R = Number(sumR(last10.filter((s) => s.direction === "LONG")).toFixed(2));
  const short10R = Number(sumR(last10.filter((s) => s.direction === "SHORT")).toFixed(2));
  const domDir = long10R >= 5.0 && long10R >= short10R ? "LONG" : (short10R >= 5.0 ? "SHORT" : null);
  const domR = Number((domDir === "LONG" ? long10R : (domDir === "SHORT" ? short10R : Math.max(long10R, short10R))).toFixed(2));

  let lossStreak = 0;
  let winStreak = 0;
  for (let i = cl.length - 1; i >= 0; i--) {
    const r = Number(cl[i].netR || 0);
    if (i === cl.length - 1) {
      if (r <= 0) lossStreak = 1;
      else winStreak = 1;
    } else if (lossStreak > 0 && r <= 0) {
      lossStreak++;
    } else if (winStreak > 0 && r > 0) {
      winStreak++;
    } else {
      break;
    }
  }

  const atr = Engine.computeAtrSeries(bars, 14);
  const bIdx = bars.length - 1;
  let atrMean = 0;
  let cnt = 0;
  for (let k = Math.max(20, bIdx - 1920); k < bIdx; k += 16) {
    if (Number.isFinite(atr[k])) {
      atrMean += atr[k];
      cnt++;
    }
  }
  atrMean = cnt ? atrMean / cnt : atr[bIdx];
  const volRatio = atrMean > 0 && Number.isFinite(atr[bIdx]) ? Number((atr[bIdx] / atrMean).toFixed(2)) : 1.0;

  let eff5d = 0;
  if (bIdx > 480) {
    const netMove = Math.abs(bars[bIdx].c - bars[bIdx - 480].c);
    let pathSum = 0;
    for (let c = bIdx - 480; c < bIdx; c += 16) {
      let hi = -Infinity;
      let lo = Infinity;
      for (let z = c; z < Math.min(bIdx, c + 16); z++) {
        hi = Math.max(hi, bars[z].h);
        lo = Math.min(lo, bars[z].l);
      }
      pathSum += hi - lo;
    }
    eff5d = pathSum > 0 ? Number((netMove / pathSum).toFixed(2)) : 0;
  }

  return {
    sym,
    group,
    coin,
    isCore,
    excludedFtmo: Boolean(opts.excludedFtmo),
    ruleOpts: {
      waitCandles: opts.waitCandles ?? 0,
      stopCandle: opts.stopCandle || "closer_1700_c1",
      stopBufferAtr: opts.stopBufferAtr ?? 0.0,
      useTightStretch: opts.useTightStretch ?? true,
      minStopAtr: opts.minStopAtr ?? 0.0,
      morningCutoffHour: opts.morningCutoffHour !== undefined ? opts.morningCutoffHour : 11,
    },
    yearTrades,
    yearWinRate,
    yearAvgR,
    yearTotalR,
    last30N: last30.length,
    last30R: Number(sumR(last30).toFixed(2)),
    last30WR: last30.length ? Number(((100 * winsOf(last30)) / last30.length).toFixed(1)) : 0,
    last10R: Number(sumR(last10).toFixed(2)),
    last10Wins: winsOf(last10),
    long10R,
    short10R,
    domDir,
    domR,
    last10Dots: last10.map((s) => ({
      dir: s.direction,
      netR: Number(Number(s.netR || 0).toFixed(2)),
      date: String(s.timePt || "").slice(5, 10),
    })),
    last5R: Number(sumR(last5).toFixed(2)),
    last5Wins: winsOf(last5),
    lossStreak,
    winStreak,
    volRatio,
    eff5d,
    lastBarTs: bars.length ? bars[bars.length - 1].t : null,
  };
}

function main() {
  const hasFull = fs.existsSync(YEAR_CACHE_PATH) && fs.existsSync(STRICT_CACHE_PATH);
  const yearCache = fs.existsSync(YEAR_CACHE_PATH) ? JSON.parse(fs.readFileSync(YEAR_CACHE_PATH, "utf8")) : { markets: {} };
  const strictCache = fs.existsSync(STRICT_CACHE_PATH) ? JSON.parse(fs.readFileSync(STRICT_CACHE_PATH, "utf8")) : { markets: {} };
  const auditCache = !hasFull && fs.existsSync(AUDIT_CACHE_PATH) ? JSON.parse(fs.readFileSync(AUDIT_CACHE_PATH, "utf8")) : null;
  const marketsOut = [];

  if (auditCache?.markets) {
    for (const [sym, obj] of Object.entries(auditCache.markets)) {
      const cfg = CORE_RULES[sym];
      const bars = obj.bars15m;
      if (!Array.isArray(bars) || bars.length < 200) continue;
      if (cfg) {
        marketsOut.push(computeHeaterMetrics(sym, cfg.group, cfg.coin, Boolean(cfg.isCore), bars, cfg));
      } else {
        const group = obj.group || "stock";
        const isRwa = group === "rwa";
        const coin = obj.coin || (group === "crypto" ? sym : `xyz:${sym}`);
        marketsOut.push(computeHeaterMetrics(sym, group, coin, false, bars, {
          waitCandles: isRwa ? 1 : 0,
          stopCandle: isRwa ? "closer_1700_c1" : "closer_1700_c1_min06",
          stopBufferAtr: group === "stock" ? 0.05 : 0.0,
          useTightStretch: true,
          minStopAtr: isRwa ? 1.2 : 0.0,
          morningCutoffHour: 11,
        }));
      }
    }
  } else {
    for (const [sym, cfg] of Object.entries(CORE_RULES)) {
      const bars = yearCache.markets?.[sym]?.bars15m;
      if (!Array.isArray(bars) || !bars.length) continue;
      marketsOut.push(computeHeaterMetrics(sym, cfg.group, cfg.coin, Boolean(cfg.isCore), bars, cfg));
    }

    for (const [sym, obj] of Object.entries(strictCache.markets || {})) {
      if (CORE_RULES[sym]) continue;
      const bars = obj.bars15m;
      if (!Array.isArray(bars) || bars.length < 500) continue;
      const group = obj.group || "stock";
      const isRwa = group === "rwa";
      const coin = obj.coin || (group === "crypto" ? sym : `xyz:${sym}`);
      marketsOut.push(
        computeHeaterMetrics(sym, group, coin, false, bars, {
          waitCandles: isRwa ? 1 : 0,
          stopCandle: isRwa ? "closer_1700_c1" : "closer_1700_c1_min06",
          stopBufferAtr: group === "stock" ? 0.05 : 0.0,
          useTightStretch: true,
          minStopAtr: isRwa ? 1.2 : 0.0,
          morningCutoffHour: 11,
        })
      );
    }
  }

  const payload = {
    generatedAt: new Date().toISOString(),
    markets: marketsOut,
  };
  fs.writeFileSync(OUT_JS_PATH, `window.HEATER_RADAR_DATA = ${JSON.stringify(payload)};\n`, "utf8");
  console.log(`Generated Heater Radar for ${marketsOut.length} markets -> ${OUT_JS_PATH}`);
}

main();
