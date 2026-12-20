import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runAsianFvgSimulation, vancouverParts } from "../engine.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const CACHE_PATH = path.join(ROOT, "data", "candles_cache.json");
const AUDIT_PATH = path.join(ROOT, "data", "backtest_results.json");
const STAGE = path.join(ROOT, "bundle_stage");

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

function summarize(signals) {
  const closed = signals.filter((s) => s.status !== "OPEN");
  const positiveTrades = closed.filter((s) => s.status === "WIN" || s.rawR > 0).length;
  const full2rWins = closed.filter((s) => s.status === "WIN").length;
  const time6amExits = closed.filter((s) => s.status === "TIME_6AM").length;
  const rawMean = closed.length ? closed.reduce((a, s) => a + s.rawR, 0) / closed.length : 0;
  const netMean = closed.length ? closed.reduce((a, s) => a + s.netR, 0) / closed.length : 0;
  const totalNetR = closed.reduce((a, s) => a + s.netR, 0);
  const delayClosed = closed.filter((s) => s.delayNetR != null);
  const delayNetMean = delayClosed.length ? delayClosed.reduce((a, s) => a + s.delayNetR, 0) / delayClosed.length : 0;
  const hold48Closed = closed.filter((s) => s.hold48hNetR != null);
  const hold48hNetMean = hold48Closed.length ? hold48Closed.reduce((a, s) => a + s.hold48hNetR, 0) / hold48Closed.length : 0;
  const maxDrawdownR = calcMaxDrawdown(closed.map((s) => s.netR));
  return {
    closedTrades: closed.length,
    positiveTrades,
    full2rWins,
    time6amExits,
    winRatePct: closed.length ? (100 * positiveTrades) / closed.length : 0,
    rawR: rawMean,
    netR: netMean,
    totalNetR,
    delayNetR: delayNetMean,
    hold48hNetR: hold48hNetMean,
    maxDrawdownR,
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
    "gap_low",
    "gap_high",
    "gap_width",
    "entry",
    "stop",
    "target",
    "risk_pts",
    "risk_pct",
    "atr14",
    "gap_atr",
    "ema50_agree",
    "status_6am",
    "exit_vancouver",
    "exit_price",
    "raw_r",
    "net_r_after_2bps_side",
    "hold48h_status",
    "hold48h_net_r",
    "delay_1bar_net_r",
    "ambiguous_same_bar",
  ];
  const lines = [headers.join(",")];
  for (const s of signals) {
    const row = [
      s.barIdx,
      new Date(s.t).toISOString(),
      s.timePt,
      s.direction,
      s.gapLow,
      s.gapHigh,
      s.gapWidth,
      s.entry,
      s.stop,
      s.target,
      s.risk,
      s.riskPct != null ? s.riskPct.toFixed(4) : "",
      s.atr14 ?? "",
      s.beyondAtr != null ? s.beyondAtr.toFixed(4) : "",
      s.emaAgree,
      s.status,
      s.exitTimePt ?? "",
      s.exitPrice ?? "",
      s.rawR != null ? s.rawR.toFixed(4) : "",
      s.netR != null ? s.netR.toFixed(4) : "",
      s.hold48hStatus ?? "",
      s.hold48hNetR != null ? s.hold48hNetR.toFixed(4) : "",
      s.delayNetR != null ? s.delayNetR.toFixed(4) : "",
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

  const primaryKeys = ["INTC", "SILVER", "GOLD"];
  const sensitivity = {};

  for (const key of primaryKeys) {
    const m = cache.markets[key];
    const vPrimary = summarize(
      runAsianFvgSimulation(m.candles15m, m.candles1h, m.candles4h, {
        tpR: 2.0, minGapAtr: 0.30, maxStopAtr: 4.0, morningCutoffHour: 6,
      }).signals
    );
    const vHold48h = summarize(
      runAsianFvgSimulation(m.candles15m, m.candles1h, m.candles4h, {
        tpR: 2.0, minGapAtr: 0.30, maxStopAtr: 4.0, morningCutoffHour: null,
      }).signals
    );
    const vNoMaxStop = summarize(
      runAsianFvgSimulation(m.candles15m, m.candles1h, m.candles4h, {
        tpR: 2.0, minGapAtr: 0.30, maxStopAtr: 0.0, morningCutoffHour: 6,
      }).signals
    );
    const vTight35 = summarize(
      runAsianFvgSimulation(m.candles15m, m.candles1h, m.candles4h, {
        tpR: 2.0, minGapAtr: 0.30, maxStopAtr: 3.5, morningCutoffHour: 6,
      }).signals
    );
    const vCutoff7am = summarize(
      runAsianFvgSimulation(m.candles15m, m.candles1h, m.candles4h, {
        tpR: 2.0, minGapAtr: 0.30, maxStopAtr: 4.0, morningCutoffHour: 7,
      }).signals
    );
    const c15Wd = m.candles15m.filter((b) => isWeekday24x5Bar(b.t));
    const c1hWd = m.candles1h.filter((b) => isWeekday24x5Bar(b.t));
    const c4hWd = m.candles4h.filter((b) => isWeekday24x5Bar(b.t));
    const vWeekday = summarize(
      runAsianFvgSimulation(c15Wd, c1hWd, c4hWd, {
        tpR: 2.0, minGapAtr: 0.30, maxStopAtr: 4.0, morningCutoffHour: 6,
      }).signals
    );

    sensitivity[key] = {
      primary_6am_4xAtr: vPrimary,
      hold_48h_4xAtr: vHold48h,
      no_max_stop_6am: vNoMaxStop,
      tight_3_5xAtr_6am: vTight35,
      cutoff_7am_bc: vCutoff7am,
      weekday_24x5_ftmo_proxy: vWeekday,
    };

    console.log(
      `${key.padEnd(7)} | 6am+4xATR=${fmtR(vPrimary.netR)} (${vPrimary.closedTrades}tr, DD=${vPrimary.maxDrawdownR.toFixed(2)}R)` +
        ` | 48h+4xATR=${fmtR(vHold48h.netR)} | NoMaxStop=${fmtR(vNoMaxStop.netR)}` +
        ` | 3.5xATR=${fmtR(vTight35.netR)} | 24x5=${fmtR(vWeekday.netR)}`
    );
  }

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

  const readme = `# Asian FVG 2R — Strategy Rules, 52-Day Audit & FTMO Bot Second-Opinion Package

## 1. Exact Strategy Rules (\`pine/Asian-IFVG-2R.pine\` & \`engine.js\`)
- **Timeframe**: \`15m\` candles only.
- **Markets**:
  - Breakout (Hyperliquid HIP-3 24/7 perpetuals): \`HIP3XYZ:GOLDUSDC.P\`, \`HIP3XYZ:SILVERUSDC.P\`, \`HIP3XYZ:INTCUSDC.P\` (\`xyz:GOLD\`, \`xyz:SILVER\`, \`xyz:INTC\`).
  - FTMO (24/5 CFDs): \`XAUUSD\` (Gold) and \`XAGUSD\` (Silver) only — see Section 4 for why FTMO cannot trade \`INTC\` during Asian hours.
- **Session**: \`Sun–Thu 17:00–21:00 America/Vancouver\` (\`UTC-7\` year-round in 2026 = \`00:00–04:00 UTC\`).
- **Setup (Full 3-Candle FVG)**:
  - All 3 candles (\`i-2\`, \`i-1\`, \`i\`) must open inside \`17:00–20:45\` Vancouver time (\`inSession && inSession[1] && inSession[2]\`; earliest signal is the \`17:30\` candle closing at \`17:45\`).
  - **Bullish FVG (LONG)**: \`low[i] > high[i-2]\` and \`(low[i] - high[i-2]) >= 0.30 * ATR14\` (Wilder RMA 14).
  - **Bearish FVG (SHORT)**: \`high[i] < low[i-2]\` and \`(low[i-2] - high[i]) >= 0.30 * ATR14\`.
- **Entry**: Immediate market entry at Candle 3 close (\`= Candle 4 open\`) in the **same direction** as the FVG.
- **Stop Loss (\`0.0\` buffer)**:
  - \`17:00\` opening candle Low (for Longs, provided \`entry > sessOpenLow && sessOpenLow <= Candle1_Low\`; otherwise session swing low / Candle 1 low).
  - \`17:00\` opening candle High (for Shorts, provided \`entry < sessOpenHigh && sessOpenHigh >= Candle1_High\`; otherwise session swing high / Candle 1 high).
- **Maximum Stop Filter (\`4.0 x ATR14\`)**:
  - \`risk = Math.abs(entry - stop)\`. Only the first valid 3-candle FVG per session is evaluated (\`onlyFirst = true\`).
  - If \`risk > 4.0 * ATR14\`, the entire session is skipped with zero alerts and zero trades (blocks blown-out setups like Nov 22 Gold where \`risk = 44.30\` pts = \`4.02x ATR14\`).
- **Target & Morning Time Exit**:
  - \`2.0R\` target (\`entry +/- 2 * risk\`), no breakeven move, no partials.
  - **6:00 a.m. Cutoff**: If neither SL nor 2R TP is hit before \`06:00 a.m. America/Vancouver\` (\`13:00 UTC\`) the next morning (checked at \`time_close\` of the \`05:45\` bar = \`06:00:00\` sharp), close the trade at market (\`TIME_6AM\`).
- **Log-Only Fields (Never Filters)**: \`EMA50\` agreement (\`15m\` / \`1h\` / \`4h\`, completed HTF bars with zero lookahead) and \`Gap size / ATR14\`.

## 2. Primary 52-Day Audit Results (2026-10-29 to 2026-12-20, 4x ATR Max Stop + 6:00 a.m. Exit, 0.02%/side Fee)

| Market | Coin | Closed | Pos% | 6am Exits | Raw Exp | Net Exp (6am) | Net Exp (48h Hold) | Max DD | Same-Bar |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
${Object.values(audit.markets)
  .map(
    (m) =>
      `| ${m.key} | ${m.coin} | ${m.closedTrades} | ${m.winRatePct.toFixed(1)}% | ${m.time6amExits ?? 0} | ${fmtR(m.rawExpectancyR)} | ${fmtR(m.netExpectancyR)} | ${fmtR(m.hold48hNetExpectancyR ?? 0)} | ${m.maxDrawdownR.toFixed(2)}R | ${m.ambiguousSameBarCount} |`
  )
  .join("\n")}

## 3. Sensitivity Comparison (\`INTC\`, \`SILVER\`, \`GOLD\`)

| Market | Primary (6am + 4x ATR) | 48h Hold + 4x ATR | No Max Stop (6am) | Tighter 3.5x ATR (6am) | Weekday 24/5 Proxy (6am) |
|---|---|---|---|---|---|
${primaryKeys
  .map((k) => {
    const s = sensitivity[k];
    return `| ${k} | ${fmtR(s.primary_6am_4xAtr.netR)} (${s.primary_6am_4xAtr.closedTrades}tr) | ${fmtR(s.hold_48h_4xAtr.netR)} (${s.hold_48h_4xAtr.closedTrades}tr) | ${fmtR(s.no_max_stop_6am.netR)} (${s.no_max_stop_6am.closedTrades}tr) | ${fmtR(s.tight_3_5xAtr_6am.netR)} (${s.tight_3_5xAtr_6am.closedTrades}tr) | ${fmtR(s.weekday_24x5_ftmo_proxy.netR)} (${s.weekday_24x5_ftmo_proxy.closedTrades}tr) |`;
  })
  .join("\n")}

## 4. FTMO Automated Bot Second-Opinion Checklist
1. **FTMO Stock CFD Hours Blocker (\`INTC\`)**: FTMO \`INTC\` only trades regular US cash hours (\`06:30–13:00 BC\` / \`09:30–16:00 ET\`) and is **closed** during \`17:00–21:00 BC\`. An FTMO bot can only trade **\`XAUUSD\` (Gold)** and **\`XAGUSD\` (Silver)**, not \`INTC\`.
2. **FTMO \`XAUUSD\` / \`XAGUSD\` Daily Break & Spread Guard**: FTMO metals close \`14:00–15:00 BC\` (\`17:00–18:00 ET\`) and reopen 2 hours before \`17:00 BC\`. Enforce a live max-spread filter at entry and at \`06:00 a.m. BC\` exit.
3. **FTMO Restricted News Rule (\`05:30 a.m. BC\` = \`08:30 a.m. ET\`)**: Major Tier-1 USD news (CPI, NFP, Retail Sales, PPI) prints at \`05:30 a.m. BC\`, 30 minutes before the \`06:00 a.m. BC\` cutoff. On an **FTMO Normal** account, trading/closing within \`+/- 2 minutes\` of restricted news is a violation; use an **FTMO Swing** account (no news or weekend restrictions, \`1:30\` leverage) or add a pre-news exit check.
4. **FTMO Daily Loss Reset Alignment**: FTMO resets daily drawdown at \`00:00 CE(S)T\` (\`15:00 BC\` winter / \`16:00 BC\` summer). Because positions open \`17:30–21:00 BC\` and close by \`06:00 a.m. BC\`, zero trades stay open across FTMO's daily reset or Friday weekend close.
5. **Sample Size & Out-of-Sample Ask**: This Hyperliquid \`15m\` dataset covers \`52\` days (\`23–26\` trades/market). Please ask the second AI to run a \`12–24+\` month out-of-sample backtest on FTMO/Dukascopy \`XAUUSD\` and \`XAGUSD\` \`15m\` bid/ask data with FTMO spreads/commissions before deploying live bot capital.

## 5. Files Included in This Zip
- \`README_RULES_AND_FTMO_REVIEW.md\` (this file) & \`REPORT_FOR_OTHER_AI.md\`
- \`pine/Asian-IFVG-2R.pine\` (TradingView Pine v6 indicator matching the live chart)
- \`engine.js\`, \`engine.mjs\`, \`tests/engine.test.mjs\`, \`scripts/run_backtest.mjs\`, \`scripts/fetch_candles.mjs\`, \`scripts/export_ai_bundle.mjs\`
- \`index.html\`, \`app.js\`, \`styles.css\` (local trading journal & scanner)
- \`trades/trades_*.csv\`, \`sensitivity_comparison.json\`, \`data/backtest_results.json\`, \`data/candles_cache.json\`
`;

  fs.writeFileSync(path.join(STAGE, "README_RULES_AND_FTMO_REVIEW.md"), readme);
  fs.writeFileSync(path.join(STAGE, "REPORT_FOR_OTHER_AI.md"), readme);

  const copies = [
    ["pine/Asian-IFVG-2R.pine", "pine/Asian-IFVG-2R.pine"],
    ["engine.js", "engine.js"],
    ["engine.mjs", "engine.mjs"],
    ["index.html", "index.html"],
    ["app.js", "app.js"],
    ["styles.css", "styles.css"],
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

  console.log("Staged updated bundle in", STAGE);
}

main();
