import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runAsianFvgSimulation } from "../engine.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const IN_PATH = path.resolve(__dirname, "..", "data", "xyz_stocks_15m.json");
const OUT_PATH = path.resolve(__dirname, "..", "data", "breakout_stocks_scan.json");

const NON_STOCKS = new Set([
  "GOLD", "SILVER", "COPPER", "PLATINUM", "PALLADIUM", "ALU", "ALUMINIUM",
  "CL", "WTI", "BRENTOIL", "NATGAS", "USOIL", "UKOIL",
  "XYZ100", "SP500", "NDX", "DJI", "RUT", "EWZ", "EEM", "EWY", "EWJ", "GLD", "SLV",
  "EUR", "JPY", "GBP", "AUD", "CAD", "CHF", "NZD", "DXY",
  "BTC", "ETH", "SOL",
]);

function classify(coin) {
  const sym = coin.replace(/^xyz:/i, "").toUpperCase();
  return NON_STOCKS.has(sym) ? "commodity_index_fx" : "stock";
}

function calcMaxDd(vals) {
  let eq = 0, pk = 0, dd = 0;
  for (const r of vals) {
    eq += r;
    if (eq > pk) pk = eq;
    if (pk - eq > dd) dd = pk - eq;
  }
  return dd;
}

function evalSplit(vals) {
  if (!vals.length) return { n: 0, mean: 0, tot: 0, posPct: 0, first: 0, second: 0, bothPos: false, maxDd: 0 };
  const mid = Math.floor(vals.length / 2);
  const h1 = vals.slice(0, mid);
  const h2 = vals.slice(mid);
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  const tot = vals.reduce((a, b) => a + b, 0);
  const first = h1.length ? h1.reduce((a, b) => a + b, 0) / h1.length : 0;
  const second = h2.length ? h2.reduce((a, b) => a + b, 0) / h2.length : 0;
  const posPct = (100 * vals.filter((r) => r > 0).length) / vals.length;
  return {
    n: vals.length,
    mean,
    tot,
    posPct,
    first,
    second,
    bothPos: first > 0 && second > 0,
    maxDd: calcMaxDd(vals),
  };
}

function main() {
  const raw = JSON.parse(fs.readFileSync(IN_PATH, "utf8"));
  const results = [];

  for (const item of raw.universe) {
    if (!item.candles15m || item.candles15m.length < 1000) continue;
    const sim = runAsianFvgSimulation(item.candles15m, [], [], {
      tpR: 2.0,
      minGapAtr: 0.30,
      maxStopAtr: 4.0,
      morningCutoffHour: 6,
      feeRatePerSide: 0.0002,
    });
    const closed = sim.signals.filter((s) => s.status !== "OPEN");
    const m6 = evalSplit(closed.map((s) => s.netR));
    const closed48 = sim.signals.filter((s) => s.hold48hStatus !== "OPEN" && s.hold48hNetR != null);
    const m48 = evalSplit(closed48.map((s) => s.hold48hNetR));

    results.push({
      coin: item.coin,
      symbol: item.coin.replace(/^xyz:/i, ""),
      category: classify(item.coin),
      bars15m: item.candles15m.length,
      dayNtlVlm: item.dayNtlVlm,
      maxLeverage: item.maxLeverage,
      markPx: item.markPx,
      cutoff6am: m6,
      hold48h: m48,
    });
  }

  const stocks = results
    .filter((r) => r.category === "stock" && r.cutoff6am.n >= 15 && r.dayNtlVlm >= 100000)
    .sort((a, b) => {
      if (a.cutoff6am.bothPos !== b.cutoff6am.bothPos) return a.cutoff6am.bothPos ? -1 : 1;
      return b.cutoff6am.mean - a.cutoff6am.mean;
    });

  console.log(`\n=== BREAKOUT STOCKS SCAN (n >= 15, 24h Vol >= $100k, 52d, net of 0.02%/side fee) ===`);
  console.log("Symbol     | 24hVol   | n  | 6amPos% | 6amNet   | 1st/2ndHalf   | DD    | 48hNet");
  for (const r of stocks) {
    const m = r.cutoff6am;
    const f = (v) => `${v >= 0 ? "+" : ""}${v.toFixed(3)}R`;
    const volStr = r.dayNtlVlm >= 1e6 ? `$${(r.dayNtlVlm / 1e6).toFixed(1)}M` : `$${(r.dayNtlVlm / 1e3).toFixed(0)}k`;
    console.log(
      `${r.symbol.padEnd(10)} | ${volStr.padStart(8)} | ${String(m.n).padStart(2)} | ${m.posPct.toFixed(1).padStart(5)}%  | ` +
        `${f(m.mean).padStart(8)} | ${(f(m.first) + "/" + f(m.second)).padStart(15)} | ${m.maxDd.toFixed(2).padStart(5)}R | ${f(r.hold48h.mean)}`
    );
  }

  fs.writeFileSync(OUT_PATH, JSON.stringify({ fetchedAt: raw.fetchedAt, scannedAt: new Date().toISOString(), totalMarkets: results.length, stocks, all: results }, null, 2));
  console.log(`\nSaved scan to ${OUT_PATH}`);
}

main();
