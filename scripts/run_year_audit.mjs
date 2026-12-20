import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runAsianFvgSimulation } from "../engine.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const IN_PATH = path.resolve(__dirname, "..", "data", "year_15m_cache.json");
const OUT_PATH = path.resolve(__dirname, "..", "data", "year_backtest_results.json");

function calcMaxDd(vals) {
  let eq = 0, pk = 0, dd = 0;
  for (const r of vals) {
    eq += r;
    if (eq > pk) pk = eq;
    if (pk - eq > dd) dd = pk - eq;
  }
  return dd;
}

function summarizeSplit(vals) {
  if (!vals.length) return { n: 0, posPct: 0, netR: 0, totalNetR: 0, h1NetR: 0, h2NetR: 0, bothPos: false, maxDdR: 0 };
  const mid = Math.floor(vals.length / 2);
  const h1 = vals.slice(0, mid);
  const h2 = vals.slice(mid);
  const netR = vals.reduce((a, b) => a + b, 0) / vals.length;
  const totalNetR = vals.reduce((a, b) => a + b, 0);
  const h1NetR = h1.length ? h1.reduce((a, b) => a + b, 0) / h1.length : 0;
  const h2NetR = h2.length ? h2.reduce((a, b) => a + b, 0) / h2.length : 0;
  const posPct = (100 * vals.filter((r) => r > 0).length) / vals.length;
  return {
    n: vals.length,
    posPct,
    netR,
    totalNetR,
    h1NetR,
    h2NetR,
    bothPos: h1NetR > 0 && h2NetR > 0,
    maxDdR: calcMaxDd(vals),
  };
}

function fmtR(v) {
  return `${v >= 0 ? "+" : ""}${v.toFixed(3)}R`;
}

function main() {
  const cache = JSON.parse(fs.readFileSync(IN_PATH, "utf8"));
  const rows = [];

  for (const [sym, item] of Object.entries(cache.markets)) {
    const bars = item.bars15m || [];
    if (bars.length < 500) continue;

    const sim = runAsianFvgSimulation(bars, [], [], {
      tpR: 2.0,
      minGapAtr: 0.30,
      maxStopAtr: 4.0,
      morningCutoffHour: 6,
      feeRatePerSide: 0.0002,
    });

    const closed = sim.signals.filter((s) => s.status !== "OPEN");
    const closed48 = sim.signals.filter((s) => s.hold48hStatus !== "OPEN" && s.hold48hNetR != null);
    const m6 = summarizeSplit(closed.map((s) => s.netR));
    const m48 = summarizeSplit(closed48.map((s) => s.hold48hNetR));
    const time6amExits = closed.filter((s) => s.status === "TIME_6AM").length;

    const startDate = new Date(bars[0].t).toISOString().slice(0, 10);
    const endDate = new Date(bars[bars.length - 1].t).toISOString().slice(0, 10);
    const months = (bars[bars.length - 1].t - bars[0].t) / (30.44 * 86400_000);

    const bestMode = m6.netR >= m48.netR - 0.05 ? "6AM_EXIT" : "NO_6AM";
    const bestNet = bestMode === "6AM_EXIT" ? m6.netR : m48.netR;
    const bestH2 = bestMode === "6AM_EXIT" ? m6.h2NetR : m48.h2NetR;
    const alertEligible = months >= 5.0 && bestNet >= 0.08 && bestH2 > 0;

    rows.push({
      symbol: sym,
      group: item.group,
      source: item.source,
      dayNtlVlm: item.dayNtlVlm,
      bars15m: bars.length,
      startDate,
      endDate,
      months: Number(months.toFixed(1)),
      time6amExits,
      with6am: m6,
      without6am: m48,
      bestMode,
      use6amExit: bestMode === "6AM_EXIT",
      bestNetR: bestNet,
      alertEligible,
    });
  }

  const stocks = rows.filter((r) => r.group === "stock").sort((a, b) => Math.max(b.with6am.netR, b.without6am.netR) - Math.max(a.with6am.netR, a.without6am.netR));
  const rwas = rows.filter((r) => r.group === "rwa").sort((a, b) => Math.max(b.with6am.netR, b.without6am.netR) - Math.max(a.with6am.netR, a.without6am.netR));

  const printTbl = (title, list) => {
    console.log(`\n=== ${title} ===`);
    console.log("Symbol     | Mo   | n   | With6am  | Tot6am  | DD6am  | No6am48h | Tot48h  | DD48h  | Best     | Alert?");
    for (const r of list) {
      console.log(
        `${r.symbol.padEnd(10)} | ${String(r.months).padStart(4)} | ${String(r.with6am.n).padStart(3)} | ` +
          `${fmtR(r.with6am.netR).padStart(8)} | ${fmtR(r.with6am.totalNetR).padStart(7)} | ${r.with6am.maxDdR.toFixed(1).padStart(5)}R | ` +
          `${fmtR(r.without6am.netR).padStart(8)} | ${fmtR(r.without6am.totalNetR).padStart(7)} | ${r.without6am.maxDdR.toFixed(1).padStart(5)}R | ` +
          `${r.bestMode.padEnd(8)} | ${r.alertEligible ? "YES" : "no"}`
      );
    }
  };

  printTbl("1-YEAR AUDIT: QUALIFYING BREAKOUT STOCKS", stocks);
  printTbl("1-YEAR AUDIT: ALL BREAKOUT RWAs", rwas);

  fs.writeFileSync(OUT_PATH, JSON.stringify({ generatedAt: new Date().toISOString(), fetchedAt: cache.fetchedAt, stocks, rwas }, null, 2));
  console.log("\nSaved 1-year audit to", OUT_PATH);
}

main();
