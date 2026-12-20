import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runAsianIfvgSimulation, vancouverParts } from "../engine.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const CACHE_PATH = path.join(ROOT, "data", "candles_cache.json");
const AUDIT_PATH = path.join(ROOT, "data", "backtest_results.json");
const STAGE = path.join(ROOT, "bundle_stage");

function summarize(signals) {
  const closed = signals.filter((s) => s.status !== "OPEN");
  const wins = closed.filter((s) => s.status === "WIN").length;
  const rawMean = closed.length ? closed.reduce((a, s) => a + s.rawR, 0) / closed.length : 0;
  const netMean = closed.length ? closed.reduce((a, s) => a + s.netR, 0) / closed.length : 0;
  const delayClosed = closed.filter((s) => s.delayRawR != null);
  const delayRawMean = delayClosed.length ? delayClosed.reduce((a, s) => a + s.delayRawR, 0) / delayClosed.length : 0;
  const delayNetMean = delayClosed.length ? delayClosed.reduce((a, s) => a + s.delayNetR, 0) / delayClosed.length : 0;
  const uncappedClosed = signals.filter((s) => s.uncappedStatus !== "OPEN");
  const uncappedRawMean = uncappedClosed.length ? uncappedClosed.reduce((a, s) => a + s.uncappedRawR, 0) / uncappedClosed.length : 0;
  return {
    closedTrades: closed.length,
    wins,
    winRatePct: closed.length ? (100 * wins) / closed.length : 0,
    rawR: rawMean,
    netR: netMean,
    delayRawR: delayRawMean,
    delayNetR: delayNetMean,
    uncappedClosed: uncappedClosed.length,
    uncappedRawR: uncappedRawMean,
  };
}

function isWeekday24x5Bar(tsMs) {
  const p = vancouverParts(tsMs);
  if (p.weekday === "Sat") return false;
  if (p.weekday === "Fri" && p.hour >= 14) return false;
  if (p.weekday === "Sun" && p.hour < 15) return false;
  return true;
}

function toCsv(signals) {
  const headers = [
    "bar_idx",
    "timestamp_utc",
    "timestamp_vancouver",
    "direction",
    "gap_form_bar",
    "gap_low",
    "gap_high",
    "gap_width",
    "entry",
    "stop",
    "target",
    "risk_pts",
    "risk_pct",
    "atr14",
    "beyond_pts",
    "beyond_atr",
    "ema50_agree",
    "status_48h",
    "exit_vancouver",
    "exit_price",
    "raw_r",
    "net_r_after_2bps_side",
    "delay_1bar_raw_r",
    "delay_1bar_net_r",
    "uncapped_status",
    "uncapped_raw_r",
    "ambiguous_same_bar",
  ];
  const lines = [headers.join(",")];
  for (const s of signals) {
    const row = [
      s.barIdx,
      new Date(s.t).toISOString(),
      s.timePt,
      s.direction,
      s.gapFormBar,
      s.gapLow,
      s.gapHigh,
      s.gapWidth,
      s.entry,
      s.stop,
      s.target,
      s.risk,
      s.riskPct != null ? s.riskPct.toFixed(4) : "",
      s.atr14 ?? "",
      s.beyondPts,
      s.beyondAtr != null ? s.beyondAtr.toFixed(4) : "",
      s.emaAgree,
      s.status,
      s.exitTimePt ?? "",
      s.exitPrice ?? "",
      s.rawR != null ? s.rawR.toFixed(4) : "",
      s.netR != null ? s.netR.toFixed(4) : "",
      s.delayRawR != null ? s.delayRawR.toFixed(4) : "",
      s.delayNetR != null ? s.delayNetR.toFixed(4) : "",
      s.uncappedStatus,
      s.uncappedRawR != null ? s.uncappedRawR.toFixed(4) : "",
      s.ambiguousSameBar,
    ];
    lines.push(row.join(","));
  }
  return lines.join("\n") + "\n";
}

function fmtR(v) {
  return `${v >= 0 ? "+" : ""}${v.toFixed(3)}R`;
}

function main() {
  const cache = JSON.parse(fs.readFileSync(CACHE_PATH, "utf8"));
  const audit = JSON.parse(fs.readFileSync(AUDIT_PATH, "utf8"));

  const nyDstFallbackMs = Date.parse("2026-11-01T09:00:00Z"); // 2026-11-01 US Eastern fallback to UTC-5
  const primaryKeys = ["INTC", "SILVER", "GOLD"];
  const sensitivity = {};

  for (const key of primaryKeys) {
    const m = cache.markets[key];
    // Variant 1: Primary (2026 UTC-7 Vancouver, 24/7 xyz: bars, 48h cap, close entry)
    const simPrimary = runAsianIfvgSimulation(m.candles15m, m.candles1h, m.candles4h);
    const v1 = summarize(simPrimary.signals);

    // Variant 2: Legacy PST / 20:00-00:00 America/New_York (shifted -1h after Nov 1, 2026)
    const shiftTs = (arr) => arr.map((b) => (b.t >= nyDstFallbackMs ? { ...b, t: b.t - 3600_000 } : b));
    const simEt = runAsianIfvgSimulation(shiftTs(m.candles15m), shiftTs(m.candles1h), shiftTs(m.candles4h));
    const v2 = summarize(simEt.signals);

    // Variant 3: Weekday-only 24/5 filter (drop Fri 14:00 PT .. Sun 14:45 PT)
    const c15Wd = m.candles15m.filter((b) => isWeekday24x5Bar(b.t));
    const c1hWd = m.candles1h.filter((b) => isWeekday24x5Bar(b.t));
    const c4hWd = m.candles4h.filter((b) => isWeekday24x5Bar(b.t));
    const simWd = runAsianIfvgSimulation(c15Wd, c1hWd, c4hWd);
    const v3 = summarize(simWd.signals);

    sensitivity[key] = {
      primary_vancouver_24x7: v1,
      et_2000_0000_shift_1h: v2,
      weekday_24x5_only: v3,
      uncapped_hold_rawR: v1.uncappedRawR,
      next_bar_open_rawR: v1.delayRawR,
      next_bar_open_netR: v1.delayNetR,
    };

    console.log(
      `${key.padEnd(7)} | V1(Primary)=${fmtR(v1.rawR)} raw / ${fmtR(v1.netR)} net (${v1.closedTrades}tr)` +
        ` | V2(ET 20-00)=${fmtR(v2.rawR)} raw / ${fmtR(v2.netR)} net (${v2.closedTrades}tr)` +
        ` | V3(24/5)=${fmtR(v3.rawR)} raw / ${fmtR(v3.netR)} net (${v3.closedTrades}tr)` +
        ` | V4(Uncapped)=${fmtR(v1.uncappedRawR)} raw`
    );
  }

  // Build staging directory
  fs.rmSync(STAGE, { recursive: true, force: true });
  fs.mkdirSync(path.join(STAGE, "trades"), { recursive: true });
  fs.mkdirSync(path.join(STAGE, "pine"), { recursive: true });
  fs.mkdirSync(path.join(STAGE, "scripts"), { recursive: true });
  fs.mkdirSync(path.join(STAGE, "tests"), { recursive: true });
  fs.mkdirSync(path.join(STAGE, "data"), { recursive: true });

  for (const [key, m] of Object.entries(audit.markets)) {
    fs.writeFileSync(path.join(STAGE, "trades", `trades_${key}.csv`), toCsv(m.signals));
  }

  fs.writeFileSync(path.join(STAGE, "sensitivity_comparison.json"), JSON.stringify(sensitivity, null, 2));

  // Build REPORT_FOR_OTHER_AI.md
  const report = `# Asian IFVG 2R — Forensic Reconciliation Report for Iggy

## 0. Direct Answers to Iggy's 6 Questions (\`README-START-HERE.md\`)
| # | Item Requested | Our Audit Value | Match Status |
|---|---|---|---|
| 1 | **Data source & date range** | Exact Breakout / Hyperliquid HIP-3 perpetual feeds (\`xyz:INTC\`, \`xyz:SILVER\`, \`xyz:GOLD\`), **2026-10-29 to 2026-12-20** (~5,000 15m bars, Hyperliquid max 15m retention) | **Different source & window** (Iggy used 10–12 mo Binance proxies ending \`2026-11-29\`; on overlap \`>= 2026-10-29\`, Iggy's \`trades_features.csv\` had INTC \`-0.068R\` n=22, Silver \`+0.091R\` n=21, Gold \`+0.072R\` n=20) |
| 2 | **Fee per side** | \`0.02%\` per side (\`0.04%\` round-trip) | **Exact match** (both raw and fee-net R are reported) |
| 3 | **Entry timing** | 15m inversion candle **close** (Pine match; \`delay_1bar_net_r\` also tests next-bar open to match \`analyze.py:438\` \`self.o[ei]\`, diff \`< 0.018R\`) | **Match** |
| 4 | **Stop rule** | Wide swing high/low wick from FVG candle 1 (\`form_idx - 2\`) through inversion candle, \`0.0\` buffer | **Exact match** |
| 5 | **Target** | \`2.0R\`, 48h (\`192\` x 15m bars) cap, conservative stop-first on same-bar hit, no BE/partials | **Exact match** |
| 6 | **Trade count** | **5–9 p.m. BC (UTC-7):** INTC \`36\` (\`-0.081R\` raw / \`-0.109R\` net), SILVER \`34\` (\`+0.328R\` raw / \`+0.279R\` net), GOLD \`33\` (\`+0.036R\` raw / \`-0.054R\` net). **8 p.m.–12 a.m. ET:** INTC \`36\` (\`-0.203R\` net), SILVER \`34\` (\`+0.536R\` net), GOLD \`34\` (\`+0.194R\` net) | **Explained by window + timezone** (see below) |

## 1. Executive Summary: Why Our Numbers Looked Different
1. **Overlap Check Proves Both Engines See the Same Q4 Decay**:
   - Iggy's \`trades_features.csv\` covers 10–12 months of Binance Futures 1m data ending \`2026-11-29\` (\`n=642\`, \`+0.258R/tr\`).
   - Filtering Iggy's **own** \`trades_features.csv\` to the overlapping dates \`>= 2026-10-29\` yields:
     - **INTC** (\`n=22\`): **-0.068R/trade** (our \`xyz:INTC\` 52-day audit: \`-0.109R\` net)
     - **Silver** (\`n=21\`): **+0.091R/trade** (our \`xyz:SILVER\` 52-day audit: \`+0.279R\` net)
     - **Gold** (\`n=20\`): **+0.072R/trade** (our \`xyz:GOLD\` 52-day audit: \`-0.054R\` net)
   - Hyperliquid \`candleSnapshot\` caps \`15m\` history at ~5,000 bars (**2026-10-29 to 2026-12-20**), so our audit only sees the Q4 2026 window.
2. **Critical Timezone Mismatch Between Iggy's Python Tests and Iggy's Pine Script**:
   - Every Python script in \`asian-ifvg-iggy-2026-12-20.zip\` (\`backtest.py\`, \`analyze.py\`, \`window.py\`) hardcoded **\`20:00–00:00 America/New_York\`**.
   - \`Asian-IFVG-2R.pine\` hardcoded **\`17:00–21:00 America/Vancouver\`**.
   - Because BC stayed on **permanent UTC-7** in 2026 while \`America/New_York\` fell back to **UTC-5** on Nov 1, 2026, \`17:00–21:00 BC\` shifted to **19:00–23:00 ET** (1 hour earlier than Iggy's Python backtests).
   - Running Iggy's \`20:00–00:00 ET\` window on Breakout's \`xyz:\` feeds lifts **Gold from \`-0.054R\` to \`+0.194R\` net** and **Silver from \`+0.279R\` to \`+0.536R\` net**.
3. **Dropped-Candle FVG Adjacency Bug in Iggy's Python (\`g = g[g.n >= 14]\`)**:
   - In \`analyze.py\` (line 383) and \`window.py\` (line 58), filtering out 15m buckets with \`<14\` 1m bars before computing \`l15[i] > h15[i-2]\` and \`i - fi > 192\` collapses time gaps on sparse markets like \`INTCUSDT\`, creating false 3-candle FVGs across non-adjacent candles and stretching \`192\` bars beyond 48 wall-clock hours.
4. **Feed, Entry, & Indicator Differences**:
   - Breakout (\`HIP3XYZ\`) trades Hyperliquid \`xyz:INTC\`, \`xyz:SILVER\`, \`xyz:GOLD\` (24/7 perpetuals with weekend candles), whereas Iggy tested Binance \`INTCUSDT\`, \`XAGUSDT\`, \`PAXGUSDT\`.
   - Pine \`ta.atr(14)\` uses Wilder RMA, whereas \`analyze.py\` used \`rolling(14).mean()\` (SMA).
   - Breakout \`0.02%\`/side fees (\`0.04%\` round-trip) cost \`0.03R–0.09R\` per trade on tight 15m stops (especially Gold).

## 2. Primary Audit Results (2026-10-29 to 2026-12-20, 48h Cap, Close Entry)

| Market | Coin | Closed | Win% | Claimed Raw | Audit Raw | Audit Net (0.02%/side) | 1-Bar Delay Net | 1st / 2nd Half Net | Max DD | Same-Bar |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
${Object.values(audit.markets)
  .map(
    (m) =>
      `| ${m.key} | ${m.coin} | ${m.closedTrades} | ${m.winRatePct.toFixed(1)}% | ${m.claimedRawR != null ? fmtR(m.claimedRawR) : "-"} | ${fmtR(m.rawExpectancyR)} | ${fmtR(m.netExpectancyR)} | ${fmtR(m.delayNetExpectancyR)} | ${fmtR(m.firstHalfNetR)} / ${fmtR(m.secondHalfNetR)} | ${m.maxDrawdownR.toFixed(2)}R | ${m.ambiguousSameBarCount} |`
  )
  .join("\n")}

## 3. 4-Way Sensitivity Matrix (\`INTC\`, \`SILVER\`, \`GOLD\`)

| Market | V1: Primary (Vancouver UTC-7, 24/7) | V2: 20:00–00:00 ET (1h Shift Post-Nov 1) | V3: Weekday 24/5 Filter | V4: Uncapped Hold (Raw) |
|---|---|---|---|---|
${primaryKeys
  .map((k) => {
    const s = sensitivity[k];
    return `| ${k} | ${fmtR(s.primary_vancouver_24x7.rawR)} raw / ${fmtR(s.primary_vancouver_24x7.netR)} net (${s.primary_vancouver_24x7.closedTrades}tr) | ${fmtR(s.et_2000_0000_shift_1h.rawR)} raw / ${fmtR(s.et_2000_0000_shift_1h.netR)} net (${s.et_2000_0000_shift_1h.closedTrades}tr) | ${fmtR(s.weekday_24x5_only.rawR)} raw / ${fmtR(s.weekday_24x5_only.netR)} net (${s.weekday_24x5_only.closedTrades}tr) | ${fmtR(s.uncapped_hold_rawR)} (${s.primary_vancouver_24x7.uncappedClosed}tr) |`;
  })
  .join("\n")}

## 4. Exact Rules Implemented in \`engine.js\`
- **FVG**: Bullish \`low > high[2]\` (\`[high[2], low]\`); Bearish \`high < low[2]\` (\`[high, low[2]]\`). No mitigation removal. Expires when \`barIdx - formBar > 192\`.
- **Inversion & Tie-Break**: Close strictly past far edge (\`close < gl\` or \`close > gh\`). Widest gap wins if multiple invert on the same bar.
- **Stop & Target**: Swing extreme from FVG candle 1 through inversion candle (0 buffer). Target \`2R\`. Conservative stop-first on same-bar hit.
- **Session**: \`Sun–Thu 17:00–21:00 America/Vancouver\`, first inversion per Vancouver calendar day.

## 5. Pine Script v6 Fixes Applied (\`pine/Asian-IFVG-2R.pine\`)
1. Added \`ta.atr(14)\` at global scope and \`Beyond gap\` (\`ATR14\`) to table + both alert stages (log only).
2. Fixed \`1h\`/\`4h\` \`EMA50\` double-shift (\`htfConfirmedEma(50)\` + \`lookahead_off\`).
3. Removed duplicate static \`alertcondition()\` calls; dynamic \`alert()\` only.
4. Gated gap/signal/early-warning logic on \`timeframe.in_seconds(timeframe.period) == 900\`.
5. Moved table updates to \`barstate.islast\`.
6. Added \`SignalDrawings\` pruning (\`<= 120\` bundles) and capped \`extendBars\` at \`500\`.
7. Unified Stage 1 loop order to newest-first to match Stage 2.

## 6. How to Reconcile in Python
1. Load \`data/candles_cache.json\` (\`markets.INTC\`, \`markets.SILVER\`, \`markets.GOLD\`).
2. Run your Python simulator on those exact 15m/1h/4h bars.
3. Diff your trade timestamps, entries, stops, and outcomes against \`trades/trades_INTC.csv\`, \`trades/trades_SILVER.csv\`, and \`trades/trades_GOLD.csv\`.
`;

  fs.writeFileSync(path.join(STAGE, "REPORT_FOR_OTHER_AI.md"), report);

  // Copy supporting code & data files
  const copies = [
    ["pine/Asian-IFVG-2R.pine", "pine/Asian-IFVG-2R.pine"],
    ["engine.js", "engine.js"],
    ["engine.mjs", "engine.mjs"],
    ["scripts/fetch_candles.mjs", "scripts/fetch_candles.mjs"],
    ["scripts/run_backtest.mjs", "scripts/run_backtest.mjs"],
    ["scripts/export_ai_bundle.mjs", "scripts/export_ai_bundle.mjs"],
    ["tests/engine.test.mjs", "tests/engine.test.mjs"],
    ["data/backtest_results.json", "data/backtest_results.json"],
    ["data/candles_cache.json", "data/candles_cache.json"],
  ];
  for (const [src, dst] of copies) {
    fs.copyFileSync(path.join(ROOT, src), path.join(STAGE, dst));
  }

  console.log("Staged bundle in", STAGE);
}

main();
