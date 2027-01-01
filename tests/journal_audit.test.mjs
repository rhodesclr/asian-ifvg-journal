import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import Engine from "../engine.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function makeEl(id = "") {
  const listeners = new Map();
  const children = [];
  const el = {
    id,
    value: "",
    innerHTML: "",
    textContent: "",
    hidden: false,
    open: false,
    dataset: {},
    style: {},
    classList: {
      _set: new Set(),
      add(c) { this._set.add(c); },
      remove(c) { this._set.delete(c); },
      contains(c) { return this._set.has(c); },
      toggle(c, force) {
        const want = force !== undefined ? Boolean(force) : !this._set.has(c);
        if (want) this._set.add(c); else this._set.delete(c);
        return want;
      },
    },
    addEventListener(ev, fn) {
      if (!listeners.has(ev)) listeners.set(ev, []);
      listeners.get(ev).push(fn);
    },
    dispatch(ev, evtObj) {
      for (const fn of listeners.get(ev) || []) fn(evtObj);
    },
    querySelectorAll() { return []; },
    querySelector() { return null; },
    closest() { return null; },
    reset() {},
    scrollIntoView() {},
    focus() {},
    blur() {},
    select() {},
    click() {},
    appendChild(c) { children.push(c); },
    removeChild() {},
  };
  return el;
}

function loadAppWithPreState(preStateObj, overrideBoSnap = null, overrideEarningsCal = null, customFetch = null) {
  const storageMap = new Map();
  if (preStateObj) {
    storageMap.set("asian_ifvg_journal_v1", JSON.stringify(preStateObj));
  }
  const elements = new Map();
  const getEl = (id) => {
    if (!elements.has(id)) {
      const el = makeEl(id);
      if (id === "filterMarket" || id === "historyFilterMarket" || id === "skippedFilterMarket" || id === "radarGroupFilter") el.value = "ALL";
      if (id === "radarTierFilter") el.value = "RELEVANT";
      if (id === "auditMarketSelect") el.value = "INTC";
      elements.set(id, el);
    }
    return elements.get(id);
  };
  const doc = {
    getElementById: getEl,
    querySelectorAll: () => [],
    querySelector: () => null,
    createElement: () => makeEl(),
    execCommand: () => true,
    body: makeEl("body"),
  };
  const ctx = {
    console,
    Date,
    Math,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Map,
    Set,
    JSON,
    Intl,
    RegExp,
    Error,
    Promise,
    setTimeout: () => 1,
    setInterval: () => 1,
    clearTimeout: () => {},
    document: doc,
    localStorage: {
      getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
      setItem: (k, v) => storageMap.set(k, String(v)),
      removeItem: (k) => storageMap.delete(k),
    },
    window: null,
    history: { replaceState: () => {} },
    location: { protocol: "file:", origin: "", pathname: "/index.html", hash: "" },
    navigator: { clipboard: { writeText: async () => {} } },
    fetch: customFetch || (async () => ({ ok: false, status: 503, json: async () => [] })),
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;

  vm.createContext(ctx);
  for (const rel of ["engine.js", "data/backtest_results.js", "data/heater_radar.js", "data/earnings_calendar.js", "data/breakout_account.js", "app.js"]) {
    if (rel === "data/breakout_account.js" && overrideBoSnap) {
      vm.runInContext(`window.BREAKOUT_LIVE_ACCOUNT = ${JSON.stringify(overrideBoSnap)};`, ctx, { filename: rel });
    } else if (rel === "data/earnings_calendar.js" && overrideEarningsCal) {
      vm.runInContext(`window.STOCK_EARNINGS_CALENDAR = ${JSON.stringify(overrideEarningsCal)};`, ctx, { filename: rel });
    } else {
      const code = fs.readFileSync(path.join(ROOT, rel), "utf8");
      vm.runInContext(code, ctx, { filename: rel });
    }
  }
  return { ctx, elements, storageMap, getState: () => JSON.parse(storageMap.get("asian_ifvg_journal_v1")) };
}

test("Journal separates PAPER trades from Breakout balance, cures $36.55 bug, merges CRWV, and computes exact Actual R", () => {
  const pollutedState = {
    mode: "PAPER",
    boPlan: "turbo1",
    acctSize: 10000,
    riskPct: 0.45,
    feePct: 0.02,
    migratedRisk075_v26: true,
    floorRecovery: false,
    boBalanceOffset: 0,
    lastBreakoutAccountSync: "2026-12-21T04:52:00Z", // even when sync timestamp already matches!
    trades: [
      {
        id: "auto_INTC_20261220",
        auto: true,
        decision: "ENTERED",
        mode: "PAPER",
        market: "INTC",
        direction: "LONG",
        timePt: "2026-12-20 19:00",
        dateKey: 20261220,
        entry: 58.231,
        fill: 58.231,
        stop: 58.027,
        target: 58.8578,
        tpR: 3.07,
        outcome: "WIN",
        exitPrice: 58.8578,
        customRiskDollars: 36.55,
        lockedRiskUsd: 36.55,
        lockedAtEnter: true,
      },
      {
        id: "auto_CRWV_20261220",
        auto: true,
        decision: "ENTERED",
        mode: "LIVE",
        market: "CRWV",
        direction: "LONG",
        timePt: "2026-12-20 19:15",
        dateKey: 20261220,
        entry: 56.275,
        fill: 56.275,
        stop: 55.862,
        target: 57.101,
        tpR: 2.0,
        outcome: "WIN",
        customRiskDollars: 36.55,
        lockedRiskUsd: 36.55,
        lockedAtEnter: true,
      },
      {
        id: "bo_live_XTNT7WO",
        auto: false,
        decision: "ENTERED",
        mode: "LIVE",
        market: "CRWV",
        direction: "LONG",
        timePt: "2026-12-20 19:12",
        dateKey: 20261220,
        closedTs: Date.parse("2026-12-21T03:12:00Z"),
        entry: 56.281,
        fill: 56.281,
        stop: 0,
        target: 0,
        outcome: "WIN",
        actualNetDollars: 13.78,
        actualFeeDollars: 0.38,
        customRiskDollars: 36.55,
        lockedRiskUsd: 36.55,
        lockedAtEnter: true,
      },
      {
        id: "bo_live_XT5RF6Q",
        auto: false,
        decision: "ENTERED",
        mode: "LIVE",
        market: "SILVER",
        direction: "LONG",
        timePt: "2026-12-20 17:42",
        dateKey: 20261220,
        closedTs: Date.parse("2026-12-21T01:42:00Z"),
        entry: 43.470,
        fill: 43.470,
        stop: 0,
        target: 0,
        outcome: "LOSS",
        actualNetDollars: -23.62,
        actualFeeDollars: 1.35,
        customRiskDollars: 36.55,
        lockedRiskUsd: 36.55,
        lockedAtEnter: true,
      },
      {
        id: "bo_live_XTW44OS",
        auto: false,
        decision: "ENTERED",
        mode: "LIVE",
        market: "GOLD",
        direction: "LONG",
        timePt: "2026-12-18 02:16",
        dateKey: 20261218,
        closedTs: Date.parse("2026-12-18T10:16:00Z"),
        entry: 3678.2,
        fill: 3678.2,
        stop: 0,
        target: 0,
        outcome: "LOSS",
        actualNetDollars: -37.22,
        actualFeeDollars: 1.54,
        customRiskDollars: 7.38,
        lockedRiskUsd: 7.38,
        lockedAtEnter: true,
      },
    ],
  };

  const turboEval7Snap = {
    syncedAt: "2026-12-23T22:18:27Z",
    plan: "turbo1",
    startAcct: 10000.00,
    liveBalance: 9709.52,
    dailyFloor: 9470.72,
    staticFloor: 9700.00,
    profitTarget: 10900.00,
    openPositions: [],
    trades: [
      { id: "XTUCK6J", market: "INTC",   direction: "SHORT", timePt: "2026-12-22 18:00", dateKey: 20261222, closedTs: Date.parse("2026-12-23T20:05:00Z"), entry: 56.402,  stop: 57.234, target: 54.683, qty: 22.00, actualNetDollars: -19.14, actualFeeDollars: 0.77 },
      { id: "XT4EQRH", market: "SILVER", direction: "SHORT", timePt: "2026-12-22 19:49", dateKey: 20261222, closedTs: Date.parse("2026-12-23T17:00:00Z"), entry: 41.280,  stop: 41.590, target: 40.517, qty: 45.9,  actualNetDollars: -15.44, actualFeeDollars: 1.07 },
      { id: "XTCVGVI", market: "NBIS",   direction: "SHORT", timePt: "2026-12-22 18:01", dateKey: 20261222, closedTs: Date.parse("2026-12-23T14:49:00Z"), entry: 93.20,   stop: 94.45,  target: 89.99,  qty: 14.99, actualNetDollars: -19.53, actualFeeDollars: 0.79 },
      { id: "XTKD52J", market: "SILVER", direction: "SHORT", timePt: "2026-12-21 18:49", dateKey: 20261221, closedTs: Date.parse("2026-12-22T04:07:00Z"), entry: 42.131,  stop: 42.300, target: 41.711, qty: 68.9,  actualNetDollars: 27.71,  actualFeeDollars: 1.15 },
      { id: "XTNT7WO", market: "CRWV",   direction: "LONG",  timePt: "2026-12-20 19:31", dateKey: 20261220, closedTs: Date.parse("2026-12-21T03:12:00Z"), entry: 56.281,  stop: 55.862, target: 57.106, qty: 17.18, actualNetDollars: 13.78,  actualFeeDollars: 0.38 },
      { id: "XT5RF6Q", market: "SILVER", direction: "LONG",  timePt: "2026-12-20 17:47", dateKey: 20261220, closedTs: Date.parse("2026-12-21T01:42:00Z"), entry: 43.4703, stop: 43.1849, qty: 78.0,  actualNetDollars: -23.62, actualFeeDollars: 1.35 },
      { id: "XTW44OS", market: "GOLD",   direction: "LONG",  timePt: "2026-12-18 02:16", dateKey: 20261218, closedTs: Date.parse("2026-12-18T10:16:00Z"), entry: 3678.2,  actualNetDollars: -37.22, actualFeeDollars: 1.54 },
    ],
  };

  const { elements, getState } = loadAppWithPreState(pollutedState, turboEval7Snap);
  const st = getState();

  // 1) Zero $36.55 anywhere in state
  assert.equal(st.trades.some((t) => t.lockedRiskUsd === 36.55 || t.customRiskDollars === 36.55), false);

  // 2) Only ONE CRWV row (merged!)
  const crwvRows = st.trades.filter((t) => t.market === "CRWV" && t.dateKey === 20261220);
  assert.equal(crwvRows.length, 1);
  assert.equal(crwvRows[0].id, "auto_CRWV_20261220");
  assert.equal(crwvRows[0].boQty, 17.18);
  assert.equal(crwvRows[0].boActualRiskUsd, 7.2); // |56.281 - 55.862| * 17.18 = 7.198 -> 7.20
  assert.equal(crwvRows[0].actualNetDollars, 13.78);
  assert.equal(crwvRows[0].actualFeeDollars, 0.38);

  // 3) Top Breakout Guard shows exact $9,709.52, daily buffer, $9.52 static, before-fee Breakout Risk $2.14 (max $2.38 after fee+swap) & 4.0x safe stops
  const guardHtml = elements.get("boDrawdownGrid").innerHTML;
  assert.match(guardHtml, /\$9,709\.52/);
  assert.match(guardHtml, /\$1,?190\.48 left/);
  assert.match(guardHtml, /\$(?:238\.80|291\.29) left/);
  assert.match(guardHtml, /\$9\.52 left/);
  assert.match(guardHtml, /Breakout Risk \$ \(Before Fees\)/);
  assert.match(guardHtml, /data-copy="2\.14"/);
  assert.match(guardHtml, /Safe \$2\.14/);
  assert.match(guardHtml, /max \$2\.38 after auto fees: Stk\/Met 0\.02%\/side · Crypto 0\.04%\/side \+ 0\.033%\/d swap/);
  assert.match(guardHtml, /4\.0x/);
  assert.match(guardHtml, /3\+1 Tight/);
  assert.equal(/6\.4x/.test(guardHtml), false);

  // 4) Rendered CRWV row has editable Position Qty = 17.18, Risk $7.58 (incl. $0.38 fee), Actual R = +1.91R
  const todayHtml = elements.get("tradeLogBody").innerHTML;
  const histHtml = elements.get("historyLogBody").innerHTML;
  const renderedHtml = todayHtml + "\n" + histHtml;
  assert.equal(/data-act="risk-usd"/.test(renderedHtml), false);
  assert.match(renderedHtml, /data-act="edit-qty" data-id="auto_CRWV_20261220" value="17\.18"/);
  assert.match(renderedHtml, /Risk \$7\.58 \(incl\. \$0\.38 fee\)/);
  assert.match(renderedHtml, /1R: \$7\.20/);
  assert.match(renderedHtml, /\+1\.91R/);

  // 5) Rendered SILVER XT5RF6Q shows editable Position Qty = 78.0, Risk $23.61 (incl. $1.35 fee), Actual R = -1.06R
  assert.match(renderedHtml, /value="78\.0"/);
  assert.match(renderedHtml, /Risk \$23\.61 \(incl\. \$1\.35 fee\)/);
  assert.match(renderedHtml, /1R: \$22\.26/);
  assert.match(renderedHtml, /-1\.06R/);

  // 5b) Synced Dec 21 SILVER XTKD52J is present once (ENTERED, LIVE, qty 68.9, +$27.71 net, $1.15 fee, 1R $11.64, +2.38R)
  const silverDec21 = st.trades.filter((t) => t.market === "SILVER" && t.dateKey === 20261221);
  assert.equal(silverDec21.length, 1);
  assert.equal(silverDec21[0].decision, "ENTERED");
  assert.equal(silverDec21[0].mode, "LIVE");
  assert.equal(silverDec21[0].boQty, 68.9);
  assert.equal(silverDec21[0].actualNetDollars, 27.71);
  assert.equal(silverDec21[0].actualFeeDollars, 1.15);
  assert.match(renderedHtml, /value="68\.9"/);
  assert.match(renderedHtml, /Risk \$12\.79 \(incl\. \$1\.15 fee\)/);
  assert.match(renderedHtml, /1R: \$11\.64/);
  assert.match(renderedHtml, /\+2\.38R/);

  // 5c) Synced Dec 22/23 INTC, SILVER, NBIS closed trades are each present once as ENTERED + LIVE with exact quantities, fees, and net P&L
  for (const [mkt, expQty, expNet, expFee] of [
    ["INTC", 22, -19.14, 0.77],
    ["SILVER", 45.9, -15.44, 1.07],
    ["NBIS", 14.99, -19.53, 0.79],
  ]) {
    const rows = st.trades.filter((t) => t.market === mkt && t.dateKey === 20261222);
    assert.equal(rows.length, 1, `Expected 1 deduplicated ${mkt} row on 20261222`);
    assert.equal(rows[0].decision, "ENTERED");
    assert.equal(rows[0].mode, "LIVE");
    assert.equal(rows[0].boQty, expQty);
    assert.equal(rows[0].actualNetDollars, expNet);
    assert.equal(rows[0].actualFeeDollars, expFee);
  }

  // 6) Historical entered GOLD XTW44OS stays intact and excluded SKHY/SNDK never sneak into synced trades
  assert.equal(st.trades.some((t) => t.market === "SKHY" || t.market === "SNDK"), false);
  assert.match(histHtml, /1R: \$35\.68/);
  assert.match(histHtml, /-1\.04R/);
});

test("Graded risk A+/A/B/C respects Safe $15.91 (1/4 buf) ceiling and live-fill slippage stop guard", () => {
  const mkPending = (id, market, timePt, emaAgree, entry, fill, stop) => ({
    id,
    auto: true,
    decision: "PENDING",
    mode: "LIVE",
    market,
    direction: "LONG",
    timePt,
    dateKey: 20261222,
    entry,
    fill,
    stop,
    target: entry + 2 * (entry - stop),
    tpR: 2.0,
    emaAgree,
    outcome: "OPEN",
  });

  const fixedSnap = { syncedAt: "2026-12-22T04:15:19Z", plan: "turbo1", startAcct: 10000, liveBalance: 9763.63, staticFloor: 9700, profitTarget: 10900, trades: [] };
  // With graded risk ON (default): SILVER 18:15 3/3 = A+ (clamped to Safe $15.91), CRWV 19:30 = C (0.50x -> $7.95), SILVER slippage-fill guard
  const { elements } = loadAppWithPreState({
    mode: "LIVE",
    boPlan: "turbo1",
    acctSize: 10000,
    riskPct: 0.45,
    feePct: 0.02,
    useGradedRisk: true,
    autoTierScale: false,
    nightlyScaleDown: false,
    dailyShield: false,
    floorRecovery: false,
    trades: [
      mkPending("p_silver_aplus", "SILVER", "2026-12-22 18:15", 3, 42.0, 42.0, 41.0), // 1.50x clamped at Safe $15.91
      mkPending("p_crwv_c", "CRWV", "2026-12-22 19:30", 3, 55.0, 55.0, 54.0),       // Grade C 0.50x -> $7.95
      mkPending("p_slip", "NBIS", "2026-12-22 18:00", 1, 80.0, 81.0, 79.0),          // liveDist=2.0 > chartDist=1.0 -> Grade B 0.75x ($11.93) sized on $2.00 stop distance (~5.81 qty)
    ],
  }, fixedSnap);
  const html = elements.get("tradeLogBody").innerHTML;
  assert.match(html, /p_silver_aplus[\s\S]{0,600}grade-aplus/);
  assert.match(html, /Breakout <strong>\$15\.50<\/strong>[\s\S]{0,160}Risk \$15\.90/); // floored 15.5 SILVER <= $15.91 Safe cap incl. trade+swap fees!
  assert.match(html, /p_crwv_c[\s\S]{0,600}grade-c/);
  assert.match(html, /Breakout <strong>\$7\.69<\/strong>[\s\S]{0,160}Risk \$7\.95/);
  assert.match(html, /data-act="edit-qty" data-id="p_slip" value="5\.8[12]"/);
});

test("Heater Radar unlocks GOLD Heater and color-codes Bybit Crypto & Stock Heaters", () => {
  const { elements } = loadAppWithPreState(null);
  const coreHtml = elements.get("heaterCoreGrid").innerHTML;
  const tblHtml = elements.get("heaterTableBody").innerHTML;

  // Active Top-4 cards rendered under v39 US Metals Clock: #1 SILVER, #2 INTC, #3 BCH (Bybit SHORT), #4 GOLD (+7.74R!), while NBIS stays ON A HEATER in table
  assert.match(coreHtml, /SILVER/);
  assert.match(coreHtml, /INTC/);
  assert.match(coreHtml, /BCH/);
  assert.match(coreHtml, /GOLD/);
  assert.match(coreHtml, /heat-green/);
  assert.match(coreHtml, /ON A HEATER/);
  assert.match(coreHtml, /Cooldown triggers if Last 5/);

  // GOLD & NBIS are unlocked ON A HEATER (no longer FTMO ONLY), while fake-heater BTC stays flagged FAKE HEATER
  assert.match(tblHtml, /ON A HEATER[\s\S]{0,400}GOLD/);
  assert.match(tblHtml, /ON A HEATER[\s\S]{0,400}NBIS/);
  assert.equal(/FTMO ONLY/.test(tblHtml), false);
  assert.match(tblHtml, /heat-trap/);
  assert.match(tblHtml, /FAKE HEATER/);

  // Secondary tabs (skipped, scanner, audit, setup) are tucked inside #moreTabsMenu
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const menuMatch = html.match(/<details class="more-tabs" id="moreTabsMenu">([\s\S]*?)<\/details>/);
  assert.ok(menuMatch, "#moreTabsMenu exists in index.html");
  for (const k of ["skipped", "scanner", "audit", "setup"]) {
    assert.match(menuMatch[1], new RegExp(`data-tab="${k}"`));
  }
});

test("Top-4 Rotating Roster enforces Bybit Crypto One-Way +5..8.5R Heater rules and allows GOLD promotion", () => {
  const { elements, ctx } = loadAppWithPreState(null);
  assert.equal(ctx.HEATER_RADAR_DATA.markets.filter((m) => m.group === "crypto").length, 25);

  const coreHtmlInit = elements.get("heaterCoreGrid").innerHTML;
  assert.match(coreHtmlInit, /ROSTER #1.*SILVER/);
  assert.match(coreHtmlInit, /ROSTER #2.*INTC/);
  assert.match(coreHtmlInit, /ROSTER #3.*BCH/);
  assert.match(coreHtmlInit, /ROSTER #4.*GOLD/);
  assert.match(coreHtmlInit, /ON A HEATER \(SHORT\)/);
  assert.match(coreHtmlInit, /SHORT 10: <strong class="good">\+6\.76R<\/strong>/);
  assert.match(coreHtmlInit, /L2 streak/);
  assert.match(coreHtmlInit, /L1 streak/);
  assert.match(coreHtmlInit, /W4 streak/);

  // Mixed-chop BTC (+6.57R split L/S) is flagged FAKE HEATER, not active
  const tblInit = elements.get("heaterTableBody").innerHTML;
  assert.match(tblInit, /FAKE HEATER[\s\S]{0,400}BTC[\s\S]{0,2000}L:\+[\d.]+R \/ S:\+[\d.]+R/);

  // Simulate TSLA heating up to +9.0R -> rotates into #4 Wildcard ahead of NBIS
  const mutated = JSON.parse(JSON.stringify(ctx.HEATER_RADAR_DATA.markets));
  const tsla = mutated.find((m) => m.sym === "TSLA");
  tsla.last10R = 9.0;
  tsla.last10Wins = 7;
  tsla.last5R = 5.2;
  tsla.lossStreak = 0;
  ctx.HEATER_RADAR_DATA.markets = mutated;
  ctx.document.getElementById("radarGroupFilter").dispatch("change");

  const coreHtml = elements.get("heaterCoreGrid").innerHTML;
  assert.match(coreHtml, /ROSTER #1.*SILVER/);
  assert.match(coreHtml, /ROSTER #4.*TSLA/);
  assert.equal(/ROSTER #[1-4].*CRWV/.test(coreHtml), false);
});

test("Repo contains zero hardcoded Supabase keys and includes mobile PWA manifest", () => {
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  assert.match(html, /rel="manifest" href="manifest\.webmanifest"/);
  assert.equal(fs.existsSync(path.join(ROOT, "manifest.webmanifest")), true);

  const trackedCandidates = ["index.html", "app.js", "engine.js", "engine.mjs", "styles.css", "manifest.webmanifest", "data/breakout_account.js", "scripts/sync_latest_candles.mjs", "scripts/build_heater_radar.mjs", "scripts/run_v26_complete_audit_mc.mjs", "scripts/run_v27_complete_audit_suite.mjs", "scripts/run_v28_complete_audit_suite.mjs", "scripts/run_v29_complete_audit_suite.mjs", "scripts/run_v31_complete_audit_suite.mjs", "scripts/run_v32_complete_audit_suite.mjs", "scripts/run_v33_complete_audit_suite.mjs"];
  for (const rel of trackedCandidates) {
    const raw = fs.readFileSync(path.join(ROOT, rel), "utf8");
    assert.equal(/sb_publishable_|sb_secret_|eyJhbGciOiJIUzI1Ni/.test(raw), false, `Found hardcoded key in ${rel}`);
  }
});

test("Early Warning Pre-Stage Card computes exact locked Stop, Est. Target, Grade, and copyable Breakout Qty", () => {
  const fixedSnap = { syncedAt: "2026-12-22T04:15:19Z", plan: "turbo1", startAcct: 10000, liveBalance: 9763.63, staticFloor: 9700, profitTarget: 10900, trades: [] };
  const { ctx, elements } = loadAppWithPreState({
    mode: "LIVE",
    boPlan: "turbo1",
    acctSize: 10000,
    riskPct: 0.45,
    feePct: 0.02,
    useGradedRisk: true,
    trades: [],
  }, fixedSnap);
  const MIN15 = 15 * 60_000;
  // Tuesday 2026-12-22 17:00 LA (18:00 BC) = 2026-12-23T01:00:00Z for SILVER US Metals Clock
  const tSilver1700 = Date.parse("2026-12-23T01:00:00Z");
  const bars = [];
  for (let k = -20; k < 0; k++) {
    bars.push({ t: tSilver1700 + k * MIN15, o: 42.0, h: 42.2, l: 41.8, c: 42.0, v: 100 });
  }
  // 17:00 LA open bar (18:00 BC, range 41.9..42.1)
  bars.push({ t: tSilver1700 + 0 * MIN15, o: 42.0, h: 42.1, l: 41.9, c: 42.0, v: 100 });
  // 17:15 LA bar (18:15 BC, waitCandles=1 on SILVER -> valid C1 with low=41.5, high=42.0)
  bars.push({ t: tSilver1700 + 1 * MIN15, o: 42.0, h: 42.0, l: 41.5, c: 41.9, v: 100 });
  // 17:30 LA bar (18:30 BC, displaces bullishly above 17:15 high 42.0)
  bars.push({ t: tSilver1700 + 2 * MIN15, o: 41.9, h: 42.6, l: 41.9, c: 42.55, v: 100 });
  // 17:45 LA live forming Candle 3 (18:45 BC, low=42.25 > 17:15 high=42.0 -> bullish gap 0.25, stop=41.9)
  const formingTs = tSilver1700 + 3 * MIN15;
  bars.push({ t: formingTs, o: 42.55, h: 42.7, l: 42.25, c: 42.55, v: 50 });
  // Tuesday 2026-12-22 17:00 BC = 2026-12-23T00:00:00Z for Stocks & Crypto
  const t1700 = Date.parse("2026-12-23T00:00:00Z");
  const stockFormingTs = t1700 + 3 * MIN15;

  const silverLim = { coin: "xyz:SILVER", maxLev: 5, maxNotional: 200000, waitCandles: 1, stopCandle: "closer_1700_c1", useStretch: true, minStopAtr: 1.2, cutoff: 11 };
  const sig = ctx.__detectFormingSignalForTest("SILVER", silverLim, bars, [], [], null, formingTs + 5 * 60_000);
  assert.ok(sig, "Expected forming SILVER pre-stage signal");
  assert.equal(sig.direction, "LONG");
  assert.equal(sig.stop, 41.9);
  assert.ok(sig.target > sig.entry + 2 * (sig.entry - sig.stop)); // Stretch target > 2.0R!
  assert.ok(Number(sig.qtyStr) > 0);
  assert.ok(sig.beforeFeeRiskUsd > 0 && sig.beforeFeeRiskUsd < sig.totalRiskUsd);
  assert.ok(sig.totalRiskUsd <= 15.91, `Risk ${sig.totalRiskUsd} must stay <= $15.91 Safe cap incl. swap`);

  ctx.__renderEarlyWarnForTest([sig]);
  const html = elements.get("earlyWarnBanner").innerHTML;
  assert.equal(elements.get("earlyWarnBanner").hidden, false);
  assert.match(html, /EARLY WARNING · PRE-STAGE/);
  assert.match(html, /Breakout Risk \$ <span class="good">\(Before Fee\)<\/span>/);
  assert.match(html, new RegExp(`data-copy="${sig.beforeFeeRiskUsd.toFixed(2).replace(".", "\\.")}"`));
  assert.match(html, /Stop <span class="good">\(LOCKED\)<\/span>/);
  assert.match(html, /data-copy="41\.90"/);
  assert.match(html, /data-close-ts="/);

  // NBIS SHORT Pre-Stage Warning gets +0.05 ATR cushion and 2-decimal UP-rounded Stop & Target within Safe $21.21
  const nbisBars = [];
  for (let k = -20; k < 0; k++) {
    nbisBars.push({ t: t1700 + k * MIN15, o: 94.0, h: 94.3, l: 93.7, c: 94.0, v: 100 });
  }
  nbisBars.push({ t: t1700 + 0 * MIN15, o: 94.2, h: 94.589, l: 94.1, c: 94.3, v: 100 });
  nbisBars.push({ t: t1700 + 1 * MIN15, o: 94.2, h: 94.458, l: 93.8, c: 93.9, v: 100 });
  nbisBars.push({ t: t1700 + 2 * MIN15, o: 93.9, h: 93.95, l: 93.0, c: 93.15, v: 100 });
  nbisBars.push({ t: stockFormingTs, o: 93.15, h: 93.3, l: 92.6, c: 93.081, v: 50 });
  const nbisLim = { coin: "xyz:NBIS", maxLev: 5, maxNotional: 100000, waitCandles: 0, stopCandle: "closer_1700_c1_min06", stopBufferAtr: 0.05, useStretch: true, minStopAtr: 0.0, cutoff: 11 };
  const nbisSig = ctx.__detectFormingSignalForTest("NBIS", nbisLim, nbisBars, [], [], null, stockFormingTs + 5 * 60_000);
  assert.ok(nbisSig, "Expected forming NBIS SHORT pre-stage signal");
  assert.ok(nbisSig.stop >= 94.49, `Expected buffered NBIS stop >= 94.49, got ${nbisSig.stop}`);
  assert.ok(nbisSig.totalRiskUsd <= 15.91, `Risk ${nbisSig.totalRiskUsd} must stay <= $15.91 Safe cap`);
  ctx.__renderEarlyWarnForTest([nbisSig]);
  const nbisHtml = elements.get("earlyWarnBanner").innerHTML;
  assert.match(nbisHtml, /data-copy="\d+\.\d{2}"/);
  assert.equal(/data-copy="\d+\.\d{3,}"/.test(nbisHtml), false);

  // Crypto coin with NO 3/3 EMA50 match must NOT false-warn
  const stockCryptoBars = bars.map((b) => ({ ...b, t: b.t - 3600_000 }));
  const cryptoLim = { coin: "BCH", isCrypto: true, maxLev: 10, maxNotional: 250000, waitCandles: 0, stopCandle: "closer_1700_c1_min06", useStretch: true, minStopAtr: 0, cutoff: 11 };
  const blockedCrypto = ctx.__detectFormingSignalForTest("BCH", cryptoLim, stockCryptoBars, [], [], { domDir: "SHORT", domR: 6.98 }, stockFormingTs + 5 * 60_000);
  assert.equal(blockedCrypto, null);
});

test("3+1 Wildcard allows #4 wildcard on healthy ($300) cushion, tightens <$150, and deducts open live risk", () => {
  const mkRow = (id, market, timePt, decision = "PENDING", outcome = "OPEN", extra = {}) => ({
    id, auto: true, decision, mode: "LIVE", market, direction: "LONG",
    timePt, dateKey: 20261224, entry: 50, fill: 50, stop: 49, target: 52, tpR: 2, emaAgree: 2, outcome, ...extra,
  });

  // 1) Healthy $10,000 ($300 buffer >= $150): 1 Metal (SILVER) + 1 Stock (INTC) + 1 Crypto (BCH) + 1 Wildcard Stock (NBIS) allowed; 3rd Stock (CRWV) blocked!
  const healthySnap = { syncedAt: "2026-12-23T00:00:00Z", plan: "turbo1", startAcct: 10000, liveBalance: 10000, dailyFloor: 9700, staticFloor: 9700, profitTarget: 10900, trades: [] };
  const hApp = loadAppWithPreState({
    mode: "LIVE", boPlan: "turbo1", acctSize: 10000, riskPct: 0.45, feePct: 0.02, holidayPause: false, migratedRisk075_v26: true,
    trades: [
      mkRow("s_silver", "SILVER", "2026-12-24 18:00"),
      mkRow("s_intc",   "INTC",   "2026-12-24 18:15"),
      mkRow("s_bch",    "BCH",    "2026-12-24 18:30"),
      mkRow("s_nbis",   "NBIS",   "2026-12-24 18:45"),
      mkRow("s_crwv",   "CRWV",   "2026-12-24 19:00"),
    ],
  }, healthySnap);
  const hMap = hApp.ctx.__evaluateNightly3Plus1ForTest(20261224);
  assert.equal(hMap.get("s_silver").slotType, "PRIMARY");
  assert.equal(hMap.get("s_intc").slotType, "PRIMARY");
  assert.equal(hMap.get("s_bch").slotType, "PRIMARY");
  assert.equal(hMap.get("s_nbis").allowed, true);
  assert.equal(hMap.get("s_nbis").slotType, "WILDCARD");
  assert.equal(hMap.get("s_crwv").allowed, false);
  assert.equal(hMap.get("s_crwv").slotType, "BLOCKED");

  // 2) Tight $9,763.63 ($63.63 buffer < $150) + Open Risk Deduction:
  //    Entering 1 open INTC runner trade with qty=15 ($15 price risk + $0.30 trade fee + $0.2475 24h swap = $15.54 committed)
  //    reduces uncommitted buffer ($63.63 - $15.54 = $48.09 -> Safe $12.02 max -> before-fee Breakout $10.82),
  //    AND tightens 3+1 to strict 1-per-category so NBIS (2nd stock) is BLOCKED!
  const tightSnap = { syncedAt: "2026-12-23T00:00:00Z", plan: "turbo1", startAcct: 10000, liveBalance: 9763.63, staticFloor: 9700, profitTarget: 10900, trades: [] };
  const tApp = loadAppWithPreState({
    mode: "LIVE", boPlan: "turbo1", acctSize: 10000, riskPct: 0.45, feePct: 0.02, holidayPause: false, migratedRisk075_v26: true, floorRecovery: false,
    trades: [
      mkRow("s_intc", "INTC", "2026-12-24 18:15", "ENTERED", "OPEN", { boQty: 15 }),
      mkRow("s_nbis", "NBIS", "2026-12-24 18:45", "PENDING", "OPEN"),
      mkRow("s_silver", "SILVER", "2026-12-24 18:00", "PENDING", "OPEN"),
    ],
  }, tightSnap);
  const tMap = tApp.ctx.__evaluateNightly3Plus1ForTest(20261224);
  assert.equal(tMap.get("s_silver").allowed, true);
  assert.equal(tMap.get("s_nbis").allowed, false);
  const guardHtml = tApp.elements.get("boDrawdownGrid").innerHTML;
  assert.match(guardHtml, /Open risk -\$15\.54 deducted/);
  assert.match(guardHtml, /Safe \$10\.82/);
  assert.match(guardHtml, /max \$12\.02/);
  assert.match(guardHtml, /3\+1 Tight/);
});

test("Healthy 1-Step Classic scales FTMO grades above 1.0x (A+ 1.35x, C 0.50x) at 0.75% and 1.00% and caps Trade #2 daily room", () => {
  const classicSnap = { syncedAt: "2026-12-23T00:00:00Z", plan: "classic1", startAcct: 10000, liveBalance: 10000, dailyFloor: 9700, staticFloor: 9400, profitTarget: 11000, trades: [] };
  const mkPending = (id, market, timePt, emaAgree) => ({
    id, auto: true, decision: "PENDING", mode: "LIVE", market, direction: "LONG",
    timePt, dateKey: 20261224, entry: 100, fill: 100, stop: 99, target: 102, tpR: 2, emaAgree, outcome: "OPEN",
  });

  // 1) 0.75% base ($75): GOLD Grade A+ scales to 1.50x = $112.50 incl. fees+swap; Grade C scales to 0.50x = $37.50!
  const app75 = loadAppWithPreState({
    mode: "LIVE", boPlan: "classic1", acctSize: 10000, riskPct: 0.75, feePct: 0.02, useGradedRisk: true, autoTierScale: false, nightlyScaleDown: false, dailyShield: false, floorRecovery: false, holidayPause: false,
    trades: [
      mkPending("c_aplus", "GOLD", "2026-12-24 18:15", 3), // A+ 1.50x -> $112.50 max risk
      mkPending("c_c", "SILVER", "2026-12-24 20:30", 3),   // C  0.50x -> $37.50 max risk (20:30 BC = 19:30 LA winter)
    ],
  }, classicSnap);
  const h75 = app75.elements.get("tradeLogBody").innerHTML;
  assert.match(h75, /c_aplus[\s\S]{0,1200}Risk \$112\.[45]/);
  assert.match(h75, /c_c[\s\S]{0,1200}Risk \$37\.4/);

  // 2) 1.00% base ($100) with open Trade #1 ($135.00 total risk): Trade #2 sees uncommitted daily room ($300 - $135 = $165 -> 1/2 = $82.50 cap)!
  const app100 = loadAppWithPreState({
    mode: "LIVE", boPlan: "classic1", acctSize: 10000, riskPct: 1.00, feePct: 0.02, useGradedRisk: true, autoTierScale: false, nightlyScaleDown: false, dailyShield: false, floorRecovery: false, holidayPause: false,
    trades: [
      { ...mkPending("t1_open", "GOLD", "2026-12-24 18:00", 3), decision: "ENTERED", boQty: 125.84 }, // 125.84 * (1 + 0.0398 + 0.033) = $135.00 open committed
      mkPending("t2_pend", "INTC", "2026-12-24 18:30", 3),
    ],
  }, classicSnap);
  const g100 = app100.elements.get("boDrawdownGrid").innerHTML;
  assert.match(g100, /Open risk -\$135\.00/);
  assert.match(g100, /max \$82\.50/);
});

test("Automatic per-asset Breakout fees deduct 0.04%/side+swap on Crypto, 0.02%/side+24h swap on Runners, and 0.02%/side+swap on Stocks/Silver", () => {
  const classicSnap = { syncedAt: "2026-12-23T00:00:00Z", plan: "classic1", startAcct: 10000, liveBalance: 10000, dailyFloor: 9700, staticFloor: 9400, profitTarget: 11000, trades: [] };
  const mkPending = (id, market) => ({
    id, auto: true, decision: "PENDING", mode: "LIVE", market, direction: "LONG",
    timePt: "2026-12-24 18:15", dateKey: 20261224, entry: 100, fill: 100, stop: 99, target: 102, tpR: 2, emaAgree: 3, outcome: "OPEN",
  });
  const appAuto = loadAppWithPreState({
    mode: "LIVE", boPlan: "classic1", acctSize: 10000, riskPct: 1.00, useGradedRisk: false, autoTierScale: false, nightlyScaleDown: false, dailyShield: false, floorRecovery: false, holidayPause: false,
    trades: [
      mkPending("fee_bch", "BCH"),
      mkPending("fee_gold", "GOLD"),
      mkPending("fee_nbis", "NBIS"),
    ],
  }, classicSnap);

  const pBch = appAuto.ctx.__getMarketFeeProfileForTest("BCH");
  const pSilver = appAuto.ctx.__getMarketFeeProfileForTest("SILVER");
  const pGold = appAuto.ctx.__getMarketFeeProfileForTest("GOLD");
  assert.equal(pBch.sideFeePct, 0.04);
  assert.equal(pBch.swapPct, 0.022);
  assert.equal(pSilver.sideFeePct, 0.02);
  assert.equal(pSilver.swapPct, 0.022);
  assert.equal(pGold.sideFeePct, 0.02);
  assert.equal(pGold.swapPct, 0.033);

  const html = appAuto.elements.get("tradeLogBody").innerHTML;
  // Total ceiling = $100.00 each; fee holdback automatically scales down Breakout before-fee $: Crypto > Runner > 11am Stock
  assert.match(html, /fee_bch[\s\S]{0,1200}Breakout <strong>\$90\.77<\/strong>[\s\S]{0,160}Risk \$99\.99 \(incl\. \$9\.22 fee\)/);
  assert.match(html, /fee_gold[\s\S]{0,1200}Breakout <strong>\$93\.21<\/strong>[\s\S]{0,160}Risk \$100\.00 \(incl\. \$6\.79 fee\)/);
  assert.match(html, /fee_nbis[\s\S]{0,1200}Breakout <strong>\$94\.17<\/strong>[\s\S]{0,160}Risk \$99\.99 \(incl\. \$5\.82 fee\)/);
});

test("Removed 1L brake allows subsequent setups after early stop-out, and Fast-Copy bar + Chime toggle work", () => {
  const todayIso = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Vancouver" }).format(new Date());
  const todayDk = Number(todayIso.replace(/-/g, ""));
  const todayDow = new Date(`${todayIso}T12:00:00Z`).getUTCDay();
  const isWkndToday = todayDow === 5 || todayDow === 6;
  const pendMkt = isWkndToday ? "BCH" : "SILVER";
  const earlyCloseMs = Date.parse(`${todayIso}T18:10:00-07:00`);
  const classicSnap = { syncedAt: "2026-12-23T00:00:00Z", plan: "classic1", startAcct: 10000, liveBalance: 10000, dailyFloor: 9700, staticFloor: 9400, profitTarget: 11000, trades: [] };
  const appFast = loadAppWithPreState({
    mode: "LIVE", boPlan: "classic1", acctSize: 10000, riskPct: 0.75, useGradedRisk: true, holidayPause: false, boConfigVersion: 38, migratedMetalsUsClock_v39: true, weekendSignals: true, warmStart050: false,
    trades: [
      { id: "loss_intc", auto: true, decision: "ENTERED", mode: "LIVE", market: "INTC", direction: "LONG", timePt: `${todayIso} 17:45`, dateKey: todayDk, closedTs: earlyCloseMs, entry: 50, fill: 50, stop: 49, target: 52, tpR: 2, emaAgree: 3, outcome: "LOSS", actualNetDollars: -90.00 },
      { id: "pend_silver", auto: true, decision: "PENDING", mode: "LIVE", market: pendMkt, direction: "LONG", timePt: `${todayIso} 18:15`, dateKey: todayDk, entry: 42, fill: 42, stop: 41, target: 44.5, tpR: 2.5, emaAgree: 3, outcome: "OPEN" },
    ],
  }, classicSnap);

  // 1) No 1L brake: subsequent setup remains allowed on the same night after INTC stopped out early
  const slots = appFast.ctx.__evaluateNightly3Plus1ForTest(todayDk);
  assert.equal(slots.get("pend_silver").allowed, true);
  const fastBannerEl = appFast.elements.get("fastExecBanner");
  assert.equal(fastBannerEl.hidden, false);
  const fastHtml = fastBannerEl.innerHTML;
  assert.equal(/NIGHT PAUSED/.test(fastHtml), false);

  // 2) Fast-Copy bar shows all 4 sequential step buttons + inline Enter/Skip
  assert.match(fastHtml, /CONFIRMED · FAST-COPY/);
  assert.match(fastHtml, new RegExp(`data-step="1" data-copy="${pendMkt}"`));
  assert.match(fastHtml, /data-step="2" data-copy="\d+\.\d{2}"/);
  assert.match(fastHtml, /data-step="3" data-copy="41\.00"/);
  assert.match(fastHtml, /data-step="4" data-copy="44\.50"/);
  assert.match(fastHtml, /data-act="enter" data-id="pend_silver"/);
  assert.match(fastHtml, /data-act="skip" data-id="pend_silver"/);

  // 3) Chime button defaults ON and toggles soundChime cleanly
  const chimeBtn = appFast.elements.get("soundChimeBtn");
  assert.equal(appFast.getState().soundChime, true);
  chimeBtn.dispatch("click");
  assert.equal(appFast.getState().soundChime, false);
  assert.match(chimeBtn.textContent, /Muted/);
});

test("v26 enforces Dec 24-Jan 2 Holiday Pause toggle and resolves PST/PDT timestamps accurately", () => {
  const classicSnap = { syncedAt: "2026-12-23T00:00:00Z", plan: "classic1", startAcct: 10000, liveBalance: 10000, dailyFloor: 9700, staticFloor: 9400, profitTarget: 11000, trades: [] };
  const fresh = loadAppWithPreState(null, classicSnap);
  assert.equal(fresh.getState().riskPct, 0.50);
  assert.equal(fresh.getState().holidayPause, true);

  const migrated = loadAppWithPreState({
    mode: "LIVE", boPlan: "classic1", acctSize: 10000, riskPct: 0.45,
    trades: [
      { id: "h_dec24", auto: true, decision: "PENDING", mode: "LIVE", market: "SILVER", direction: "LONG", timePt: "2026-12-24 18:15", dateKey: 20261224, entry: 42, fill: 42, stop: 41, target: 44, tpR: 2, emaAgree: 3, outcome: "OPEN" },
      { id: "h_jan04", auto: true, decision: "PENDING", mode: "LIVE", market: "SILVER", direction: "LONG", timePt: "2027-01-04 18:15", dateKey: 20270104, entry: 42, fill: 42, stop: 41, target: 44, tpR: 2, emaAgree: 3, outcome: "OPEN" },
    ],
  }, classicSnap);
  assert.equal(migrated.getState().riskPct, 0.75);
  assert.equal(migrated.getState().migratedRisk075_v26, true);

  // Holiday Pause ON blocks Dec 24 but allows Jan 4
  const mDec24 = migrated.ctx.__evaluateNightly3Plus1ForTest(20261224);
  const mJan04 = migrated.ctx.__evaluateNightly3Plus1ForTest(20270104);
  assert.equal(mDec24.get("h_dec24").allowed, false);
  assert.equal(mDec24.get("h_dec24").badge, "HOLIDAY PAUSE");
  assert.equal(mJan04.get("h_jan04").allowed, true);

  // Unchecking Holiday Pause immediately allows Dec 24
  const holChk = migrated.elements.get("holidayPauseChk");
  holChk.checked = false;
  holChk.dispatch("change");
  assert.equal(migrated.getState().holidayPause, false);
  assert.equal(migrated.ctx.__evaluateNightly3Plus1ForTest(20261224).get("h_dec24").allowed, true);

  // Exact Vancouver PST (-08:00 in Jan 2026) vs UTC-7 (-07:00 in Dec 2026) timestamp parsing
  assert.equal(migrated.ctx.__getTradeTimestampMsForTest({ timePt: "2026-01-15 18:00" }), Date.parse("2026-01-16T02:15:00Z"));
  assert.equal(migrated.ctx.__getTradeTimestampMsForTest({ timePt: "2026-12-22 18:00" }), Date.parse("2026-12-23T01:15:00Z"));
});

test("v27/v29 enforces unforced <4 Top-4 roster and Category 3+1 wildcard slots", () => {
  const classicSnap = { syncedAt: "2026-12-23T00:00:00Z", plan: "classic1", startAcct: 10000, liveBalance: 10000, dailyFloor: 9700, staticFloor: 9400, profitTarget: 11000, trades: [] };

  // 1) Unforced Top-4 roster: when Core=SILVER & INTC healthy, GOLD cooling, CRWV < +4R, and NO non-core hits >= +4.0R -> ONLY 2 active slots
  const appSparse = loadAppWithPreState({ mode: "LIVE", boPlan: "classic1", acctSize: 10000, riskPct: 0.75, holidayPause: false }, classicSnap);
  const pruned = appSparse.ctx.HEATER_RADAR_DATA.markets.map((m) => {
    if (m.sym === "GOLD") return { ...m, last10R: -1.5, last5R: -3.0, lossStreak: 2 };
    if (m.isCore) return m;
    return { ...m, last10R: 2.5, last5R: 1.0, lossStreak: 0, long10R: 1.0, short10R: 1.0, domDir: null, domR: 1.0 };
  });
  appSparse.ctx.HEATER_RADAR_DATA.markets = pruned;
  appSparse.ctx.document.getElementById("radarGroupFilter").dispatch("change");
  const coreSparse = appSparse.elements.get("heaterCoreGrid").innerHTML;
  assert.match(coreSparse, /ROSTER #1.*SILVER/);
  assert.match(coreSparse, /ROSTER #2.*INTC/);
  assert.equal(/ROSTER #[34]/.test(coreSparse), false);
  assert.equal(/CRWV/.test(coreSparse), false);

  // 2) Wildcard #4 slot: only ONE #4 wildcard allowed per night on healthy cushion (>= $150), whether 2nd Stock or 2nd Metal
  const mk = (id, market, timePt, dk, decision = "PENDING", outcome = "OPEN") => ({
    id, auto: true, decision, mode: "LIVE", market, direction: "LONG",
    timePt, dateKey: dk, entry: 50, fill: 50, stop: 49, target: 52, tpR: 2, emaAgree: 3, outcome,
  });
  const sameNightApp = loadAppWithPreState({
    mode: "LIVE", boPlan: "classic1", acctSize: 10000, riskPct: 0.75, holidayPause: false,
    trades: [
      mk("m_sil", "SILVER", "2027-01-05 18:00", 20270105, "ENTERED", "OPEN"),
      mk("m_intc", "INTC", "2027-01-05 18:15", 20270105, "ENTERED", "OPEN"),
      mk("m_gold", "GOLD", "2027-01-05 18:30", 20270105, "PENDING", "OPEN"),
      mk("m_nbis", "NBIS", "2027-01-05 18:45", 20270105, "PENDING", "OPEN"),
    ],
  }, classicSnap);
  const sameMap = sameNightApp.ctx.__evaluateNightly3Plus1ForTest(20270105);
  assert.equal(sameMap.get("m_gold").allowed, true);
  assert.equal(sameMap.get("m_gold").slotType, "WILDCARD");
  assert.equal(sameMap.get("m_nbis").allowed, false);
  assert.equal(sameMap.get("m_nbis").badge, "3+1 CAP");
});

test("v28 excludes SKHY/SNDK, enforces ls>=3 cooling parity, and blocks same-symbol 48h overlap", () => {
  const classicSnap = { syncedAt: "2026-12-23T00:00:00Z", plan: "classic1", startAcct: 10000, liveBalance: 10000, dailyFloor: 9700, staticFloor: 9400, profitTarget: 11000, trades: [] };

  // 1) Even if SKHY and SNDK show +12R, excluded markets are labeled BENCHED (DATA) and never enter Top-4
  const appBenched = loadAppWithPreState({ mode: "LIVE", boPlan: "classic1", acctSize: 10000, riskPct: 0.75, holidayPause: false }, classicSnap);
  appBenched.ctx.HEATER_RADAR_DATA.markets = appBenched.ctx.HEATER_RADAR_DATA.markets.map((m) => {
    if (m.sym === "SKHY" || m.sym === "SNDK") return { ...m, last10R: 12.0, last5R: 8.0, lossStreak: 0 };
    if (m.sym === "NBIS") return { ...m, last10R: 3.0, last5R: 4.0, lossStreak: 3, volRatio: 1.4 }; // 3 losses on HIGH vol -> must STILL be COOLING!
    return m;
  });
  appBenched.ctx.document.getElementById("radarGroupFilter").dispatch("change");
  const coreHtml = appBenched.elements.get("heaterCoreGrid").innerHTML;
  const tblHtmlRel = appBenched.elements.get("heaterTableBody").innerHTML;
  assert.equal(/SKHY|SNDK/.test(coreHtml), false);
  assert.equal(/NBIS/.test(coreHtml), false);
  assert.match(tblHtmlRel, /COOLING OFF[\s\S]{0,400}NBIS/);
  appBenched.elements.get("radarTierFilter").value = "ALL";
  appBenched.ctx.document.getElementById("radarTierFilter").dispatch("change");
  const tblHtmlAll = appBenched.elements.get("heaterTableBody").innerHTML;
  assert.match(tblHtmlAll, /BENCHED \(DATA\)[\s\S]{0,400}(?:SKHY|SNDK)/);

  // 2) Prior OPEN INTC runner from 2027-01-04 blocks a second INTC trade on 2027-01-05 (Breakout 1-way netting)
  const mk = (id, market, timePt, dk, decision = "PENDING", outcome = "OPEN") => ({
    id, auto: true, decision, mode: "LIVE", market, direction: "LONG",
    timePt, dateKey: dk, entry: 50, fill: 50, stop: 49, target: 52, tpR: 2, emaAgree: 3, outcome,
  });
  const overlapApp = loadAppWithPreState({
    mode: "LIVE", boPlan: "classic1", acctSize: 10000, riskPct: 0.75, holidayPause: false,
    trades: [
      mk("prev_intc", "INTC", "2027-01-04 18:15", 20270104, "ENTERED", "OPEN"),
      mk("tonight_intc", "INTC", "2027-01-05 18:15", 20270105, "PENDING", "OPEN"),
    ],
  }, classicSnap);
  const ovMap = overlapApp.ctx.__evaluateNightly3Plus1ForTest(20270105);
  assert.equal(ovMap.get("tonight_intc").allowed, false);
  assert.equal(ovMap.get("tonight_intc").badge, "OPEN RUNNER");
});

test("v29 enforces Category 3+1 roster (1 Metal + 1 Stock + 1 Crypto + #4 Any Heater incl. 2nd Metal)", () => {
  const classicSnap = { syncedAt: "2026-12-23T00:00:00Z", plan: "classic1", startAcct: 10000, liveBalance: 10000, dailyFloor: 9700, staticFloor: 9400, profitTarget: 11000, trades: [] };
  const tightSnap = { syncedAt: "2026-12-23T00:00:00Z", plan: "classic1", startAcct: 10000, liveBalance: 9520, dailyFloor: 9234, staticFloor: 9400, profitTarget: 11000, trades: [] };

  // 1) When SILVER (+13.12R), INTC (+9.87R), BCH (+6.76R SHORT), and GOLD heats up to +8.5R (beating NBIS +5.92R),
  //    GOLD takes ROSTER #4 Wildcard even though SILVER already holds #1 Metal.
  const appGoldWild = loadAppWithPreState({ mode: "LIVE", boPlan: "classic1", acctSize: 10000, riskPct: 0.75, holidayPause: false }, classicSnap);
  appGoldWild.ctx.HEATER_RADAR_DATA.markets = appGoldWild.ctx.HEATER_RADAR_DATA.markets.map((m) =>
    m.sym === "GOLD" ? { ...m, last10R: 8.5, last5R: 5.0, lossStreak: 0 } : m
  );
  appGoldWild.ctx.document.getElementById("radarGroupFilter").dispatch("change");
  const coreHtml = appGoldWild.elements.get("heaterCoreGrid").innerHTML;
  assert.match(coreHtml, /ROSTER #1.*SILVER/);
  assert.match(coreHtml, /ROSTER #2.*INTC/);
  assert.match(coreHtml, /ROSTER #3.*BCH/);
  assert.match(coreHtml, /ROSTER #4.*GOLD/);

  // 2) Nightly 3+1 allows GOLD as WILDCARD #4 alongside SILVER on healthy cushion ($300 >= $150),
  //    blocks 2nd metal on tight cushion (< $150), and blocks same-symbol open GOLD runner with OPEN RUNNER.
  const mk = (id, market, timePt, dk, decision = "PENDING", outcome = "OPEN") => ({
    id, auto: true, decision, mode: "LIVE", market, direction: "LONG",
    timePt, dateKey: dk, entry: 50, fill: 50, stop: 49, target: 52, tpR: 2, emaAgree: 3, outcome,
  });
  const allowGoldApp = loadAppWithPreState({
    mode: "LIVE", boPlan: "classic1", acctSize: 10000, riskPct: 0.75, holidayPause: false,
    trades: [
      mk("w_sil", "SILVER", "2027-01-05 18:00", 20270105, "ENTERED", "OPEN"),
      mk("w_gold", "GOLD", "2027-01-05 18:30", 20270105, "PENDING", "OPEN"),
    ],
  }, classicSnap);
  const wMap = allowGoldApp.ctx.__evaluateNightly3Plus1ForTest(20270105);
  assert.equal(wMap.get("w_gold").allowed, true);
  assert.equal(wMap.get("w_gold").slotType, "WILDCARD");
  assert.equal(wMap.get("w_gold").badge, "WILDCARD #4");

  const tightGoldApp = loadAppWithPreState({
    mode: "LIVE", boPlan: "classic1", acctSize: 10000, riskPct: 0.75, holidayPause: false,
    trades: [
      mk("t_sil", "SILVER", "2027-01-05 18:00", 20270105, "ENTERED", "OPEN"),
      mk("t_gold", "GOLD", "2027-01-05 18:30", 20270105, "PENDING", "OPEN"),
    ],
  }, tightSnap);
  const tMap = tightGoldApp.ctx.__evaluateNightly3Plus1ForTest(20270105);
  assert.equal(tMap.get("t_gold").allowed, false);
  assert.equal(tMap.get("t_gold").badge, "3+1 CAP");

  const sameGoldApp = loadAppWithPreState({
    mode: "LIVE", boPlan: "classic1", acctSize: 10000, riskPct: 0.75, holidayPause: false,
    trades: [
      mk("prev_gold", "GOLD", "2027-01-04 18:15", 20270104, "ENTERED", "OPEN"),
      mk("next_gold", "GOLD", "2027-01-05 18:15", 20270105, "PENDING", "OPEN"),
    ],
  }, classicSnap);
  const sMap = sameGoldApp.ctx.__evaluateNightly3Plus1ForTest(20270105);
  assert.equal(sMap.get("next_gold").allowed, false);
  assert.equal(sMap.get("next_gold").badge, "OPEN RUNNER");
});

test("v30 swaps journal to fresh 2027 $10k 1-Step Classic, blocks stale cloud resurrection, and auto-resumes Jan 3, 2027", () => {
  const bustedPreState = {
    mode: "LIVE",
    boPlan: "turbo1",
    acctSize: 10000,
    riskPct: 0.75,
    feePct: 0.02,
    accountEpoch: 0,
    boBalanceOffset: -290.48,
    lastBreakoutAccountSync: "2026-12-23T22:18:27Z",
    trades: [
      { id: "bo_live_XTCVGVI", auto: false, decision: "ENTERED", mode: "LIVE", market: "NBIS", direction: "SHORT", timePt: "2026-12-22 18:01", dateKey: 20261222, entry: 93.2, fill: 93.2, stop: 94.45, target: 89.99, outcome: "LOSS", actualNetDollars: -19.53, actualFeeDollars: 0.79 },
      { id: "bo_live_XTUCK6J", auto: false, decision: "ENTERED", mode: "LIVE", market: "INTC", direction: "SHORT", timePt: "2026-12-22 18:00", dateKey: 20261222, entry: 56.402, fill: 56.402, stop: 57.234, target: 54.683, outcome: "LOSS", actualNetDollars: -19.14, actualFeeDollars: 0.77 },
    ],
  };

  // Load with real disk data/breakout_account.js (accountEpoch: 20270101, $10k 1-Step Classic)
  const fresh = loadAppWithPreState(bustedPreState);
  const st = fresh.getState();

  // 1) Epoch migration cleanly wipes busted Turbo Eval 7 trades, binds W7EFJ9HLYE65W4VG, and applies v38 defaults (Warm-Start 0.50%)
  assert.equal(st.accountEpoch, 20270101);
  assert.equal(st.boAccountId, "W7EFJ9HLYE65W4VG");
  assert.equal(st.freshStartDateKey, 20261226);
  assert.equal(st.mode, "LIVE");
  assert.equal(st.boPlan, "classic1");
  assert.equal(st.acctSize, 10000);
  assert.equal(st.riskPct, 0.50);
  assert.equal(st.holidayPause, false);
  assert.equal(st.trades.some((t) => t.decision !== "SKIPPED"), false);

  const guardHtml = fresh.elements.get("boDrawdownGrid").innerHTML;
  assert.match(guardHtml, /Live Balance \(1-Step Classic\)/);
  assert.match(guardHtml, /#W7EFJ9HLYE65W4VG/);
  assert.match(guardHtml, /\$10,000\.00/);
  assert.match(guardHtml, /Target \(\$11,000\): <strong>\$1000\.00 left<\/strong>/);
  assert.match(guardHtml, /\$300\.00 left/);
  assert.match(guardHtml, /Floor: \$9700\.00/);
  assert.match(guardHtml, /\$600\.00 left/);
  assert.match(guardHtml, /Permanent floor: \$9400\.00/);
  assert.match(guardHtml, /data-copy="45\.00"/);
  assert.match(guardHtml, /max \$50\.00/);
  assert.match(guardHtml, /3\+1 Wildcard READY/);

  const todayHtml = fresh.elements.get("tradeLogBody").innerHTML;
  const histHtml = fresh.elements.get("historyLogBody").innerHTML;
  assert.equal(/data-act="del"/.test(todayHtml), false);
  assert.equal(/data-act="del"/.test(histHtml), false);
  assert.match(todayHtml, /spawn-practice/);

  // 2) Stale pre-epoch Supabase remote payload cannot resurrect busted trades even with newer wall-clock updatedAt
  const mergedStale = fresh.ctx.__mergeRemoteStateForTest({
    accountEpoch: 0,
    updatedAt: Date.now() + 999999,
    boPlan: "turbo1",
    trades: bustedPreState.trades,
  });
  assert.equal(mergedStale, false);
  assert.equal(fresh.getState().trades.some((t) => t.id === "bo_live_XTCVGVI"), false);

  // 3) Changing Start $ to $25,000 immediately clears snapshot floor overrides and recalculates $1,500 static room & $23,500 floor
  const acctEl = fresh.elements.get("acctSize");
  acctEl.value = "25000";
  acctEl.dispatch("input");
  const g25 = fresh.elements.get("boDrawdownGrid").innerHTML;
  assert.match(g25, /\$25,000\.00/);
  assert.match(g25, /\$1500\.00 left/);
  assert.match(g25, /Permanent floor: \$23500\.00/);
  assert.match(g25, /\$750\.00 left/);

  // 4) Manual Fresh Account button preserves chosen $25k Classic, clears any trades, and advances epoch
  fresh.getState().trades.push({ id: "manual_test_1", auto: false, decision: "ENTERED", mode: "LIVE", market: "GOLD", direction: "LONG", timePt: "2027-01-03 18:15", dateKey: 20270103, entry: 4000, fill: 4000, stop: 3980, target: 4040, outcome: "LOSS", actualNetDollars: -50 });
  fresh.elements.get("freshAccountBtn").dispatch("click");
  const afterReset = fresh.getState();
  assert.equal(afterReset.trades.some((t) => t.id === "manual_test_1"), false);
  assert.ok(afterReset.accountEpoch > 20270101);
  assert.equal(afterReset.acctSize, 25000);

  // 5) Automatic Jan 3, 2027 wakeup when Holiday Pause is manually enabled
  const wakeApp = loadAppWithPreState({
    mode: "LIVE", boPlan: "classic1", acctSize: 10000, riskPct: 0.75, holidayPause: true, boAccountId: "W7EFJ9HLYE65W4VG", accountEpoch: 20270101, freshStartDateKey: 20270103,
    trades: [
      { id: "hol_jan02", auto: true, decision: "PENDING", mode: "LIVE", market: "SILVER", direction: "LONG", timePt: "2027-01-02 18:15", dateKey: 20270102, entry: 42, fill: 42, stop: 41, target: 44, tpR: 2, emaAgree: 3, outcome: "OPEN" },
      { id: "live_jan03", auto: true, decision: "PENDING", mode: "LIVE", market: "SILVER", direction: "LONG", timePt: "2027-01-03 18:15", dateKey: 20270103, entry: 42, fill: 42, stop: 41, target: 44, tpR: 2, emaAgree: 3, outcome: "OPEN" },
    ],
  });
  const mJan02 = wakeApp.ctx.__evaluateNightly3Plus1ForTest(20270102);
  const mJan03 = wakeApp.ctx.__evaluateNightly3Plus1ForTest(20270103);
  assert.equal(mJan02.get("hol_jan02").allowed, false);
  assert.equal(mJan02.get("hol_jan02").badge, "HOLIDAY PAUSE");
  assert.equal(mJan03.get("live_jan03").allowed, true);
  assert.equal(mJan03.get("live_jan03").badge, "1 METAL");
});

test("v31/v32 enforces Smart Grading (0/3=A, 1/3=B), Auto Balance-Tier Scaling ($9.5k..$25k+), Flat Slot Weights, and 44% Daily Shield", () => {
  const mkPending = (id, market, timePt, emaAgree) => ({
    id, auto: true, decision: "PENDING", mode: "LIVE", market, direction: "LONG",
    timePt, dateKey: 20270105, entry: 100, fill: 100, stop: 99, target: 103, tpR: 3, emaAgree, outcome: "OPEN",
  });
  const app31 = loadAppWithPreState({
    mode: "LIVE", boPlan: "classic1", acctSize: 10000, holidayPause: false, boConfigVersion: 38, warmStart050: false, rule4OppDir: false, accountEpoch: 20270101, freshStartDateKey: 20270103,
    trades: [
      mkPending("n1_gold", "GOLD", "2027-01-05 18:15", 3),   // Slot #1 A+ 1.50x -> $112.50
      mkPending("n2_intc", "INTC", "2027-01-05 18:15", 3),   // Slot #2 capped at daily shield -> $56.10
      mkPending("n3_bch",  "BCH",  "2027-01-05 18:15", 3),   // Slot #3 capped at daily shield -> $27.47
      mkPending("n4_sil",  "SILVER", "2027-01-05 18:15", 3), // Slot #4 capped at daily shield -> $13.45
    ],
  });

  // 0) Verify NIGHTLY_SLOT_WEIGHTS order penalty has been completely removed in v32
  const appSrc = fs.readFileSync(path.join(ROOT, "app.js"), "utf8");
  const suiteSrc = fs.readFileSync(path.join(ROOT, "scripts", "run_v32_complete_audit_suite.mjs"), "utf8");
  assert.equal(/NIGHTLY_SLOT_WEIGHTS/.test(appSrc), false);
  assert.equal(/NIGHTLY_SLOT_WEIGHTS/.test(suiteSrc), false);

  // 1) All 8 balance tiers on $10,000 start
  const tierFn = app31.ctx.__calcAutoTierBaseRiskForTest;
  assert.equal(Number(tierFn(9450, 10000).baseUsd.toFixed(2)), 47.25);  // <=$9,500: 0.50%
  assert.equal(Number(tierFn(9600, 10000).baseUsd.toFixed(2)), 57.60);  // $9.5k-$9.75k: 0.60%
  assert.equal(Number(tierFn(10000, 10000).baseUsd.toFixed(2)), 75.00); // $9.75k-$10.25k: 0.75%
  assert.equal(Number(tierFn(10250, 10000).baseUsd.toFixed(2)), 100.00);// $10.25k-$12.5k: $100
  assert.equal(Number(tierFn(12500, 10000).baseUsd.toFixed(2)), 125.00);// $12.5k-$15k: $125
  assert.equal(Number(tierFn(15000, 10000).baseUsd.toFixed(2)), 150.00);// $15k-$17.5k: $150
  assert.equal(Number(tierFn(17500, 10000).baseUsd.toFixed(2)), 175.00);// $17.5k-$20k: $175
  assert.equal(Number(tierFn(20000, 10000).baseUsd.toFixed(2)), 200.00);// $20k+: 1.00% live ($200)
  assert.equal(Number(tierFn(25000, 10000).baseUsd.toFixed(2)), 250.00);// $25k: 1.00% live ($250)

  // 2) Smart Grading: 0/3 gets Grade A (1.00x = $75.00), while 1/3 gets Grade B (0.75x = $56.25)
  const bo10k = { baseRiskUsd: 75, dailyRoomLeft: 300, maxDdRoomLeft: 600, openCommittedRiskUsd: 0, liveBalance: 10000, maxSafeUsd: 113.52 };
  const s0 = app31.ctx.__calcSuggestedTradeRiskForTest(mkPending("g0", "GOLD", "2027-01-05 18:15", 0), bo10k, { nightOrder: 1, slotMult: 1, priorPendingUsd: 0 });
  const s1 = app31.ctx.__calcSuggestedTradeRiskForTest(mkPending("g1", "GOLD", "2027-01-05 18:15", 1), bo10k, { nightOrder: 1, slotMult: 1, priorPendingUsd: 0 });
  assert.equal(s0.grade, "A");
  assert.equal(s0.gradeMult, 1.0);
  assert.equal(s0.suggestedUsd, 75);
  assert.equal(s1.grade, "B");
  assert.equal(s1.gradeMult, 0.75);
  assert.equal(s1.suggestedUsd, 56.25);

  // 3) 4 concurrent A+ trades ordered by Roster (#1 SILVER -> #2 INTC -> #3 BCH -> #4 GOLD) at $10k ($300 daily limit):
  //    total risk = $112.50 + $56.10 + $27.47 + $13.45 = $209.52 (< $300!) via Daily Shield alone
  const slotsMap = app31.ctx.__evaluateNightly3Plus1ForTest(20270105);
  const trMap = new Map(app31.getState().trades.map((t) => [t.id, t]));
  const rSil = app31.ctx.__calcSuggestedTradeRiskForTest(trMap.get("n4_sil"),  bo10k, slotsMap.get("n4_sil"));
  const rInt = app31.ctx.__calcSuggestedTradeRiskForTest(trMap.get("n2_intc"), bo10k, slotsMap.get("n2_intc"));
  const rBch = app31.ctx.__calcSuggestedTradeRiskForTest(trMap.get("n3_bch"),  bo10k, slotsMap.get("n3_bch"));
  const rGld = app31.ctx.__calcSuggestedTradeRiskForTest(trMap.get("n1_gold"), bo10k, slotsMap.get("n1_gold"));
  assert.equal(Number(rSil.suggestedUsd.toFixed(2)), 112.50);
  assert.equal(Number(rInt.suggestedUsd.toFixed(2)), 56.10);
  assert.equal(Number(rBch.suggestedUsd.toFixed(2)), 27.47);
  assert.equal(Number(rGld.suggestedUsd.toFixed(2)), 13.45);
  const total4 = rSil.suggestedUsd + rInt.suggestedUsd + rBch.suggestedUsd + rGld.suggestedUsd;
  assert.ok(total4 > 209 && total4 < 210, `Expected 4x A+ sum ~$209.52, got ${total4.toFixed(2)}`);

  // 4) Skipping Slot #1 (SILVER) cleanly promotes Slot #2 (INTC) to Slot #1 (Grade A+ 1.35x -> $101.25)
  const stSkip = app31.getState();
  stSkip.trades.find((x) => x.id === "n4_sil").decision = "SKIPPED";
  app31.ctx.localStorage.setItem("asian_ifvg_journal_v1", JSON.stringify(stSkip));
  const afterSkip = loadAppWithPreState(stSkip);
  const skipSlots = afterSkip.ctx.__evaluateNightly3Plus1ForTest(20270105);
  const intcTr = afterSkip.getState().trades.find((x) => x.id === "n2_intc");
  const intcAfterSkip = afterSkip.ctx.__calcSuggestedTradeRiskForTest(intcTr, bo10k, skipSlots.get("n2_intc"));
  assert.equal(skipSlots.get("n2_intc").nightOrder, 1);
  assert.equal(Number(intcAfterSkip.suggestedUsd.toFixed(2)), 101.25);

  // 5) v32 Flat Slot Weights proof:
  //    a) 4 x Grade A (1.0x) gives Slot #1=$75.00 AND Slot #2=$75.00 (no 75% order haircut), then Shield caps #3=$36.96, #4=$18.10 ($205.06 < $300)
  const app4A = loadAppWithPreState({
    mode: "LIVE", boPlan: "classic1", acctSize: 10000, holidayPause: false, boConfigVersion: 38, warmStart050: false, accountEpoch: 20270101, freshStartDateKey: 20270103,
    trades: [
      mkPending("a4_gld",  "GOLD",   "2027-01-05 18:15", 2),
      mkPending("a2_intc", "INTC",   "2027-01-05 18:15", 2),
      mkPending("a3_bch",  "BCH",    "2027-01-05 18:15", 3), // crypto always 1.0x Grade A
      mkPending("a1_sil",  "SILVER", "2027-01-05 18:15", 2),
    ],
  });
  const m4A = app4A.ctx.__evaluateNightly3Plus1ForTest(20270105);
  const t4A = new Map(app4A.getState().trades.map((t) => [t.id, t]));
  const a1 = app4A.ctx.__calcSuggestedTradeRiskForTest(t4A.get("a1_sil"),  bo10k, m4A.get("a1_sil")).suggestedUsd;
  const a2 = app4A.ctx.__calcSuggestedTradeRiskForTest(t4A.get("a2_intc"), bo10k, m4A.get("a2_intc")).suggestedUsd;
  const a3 = app4A.ctx.__calcSuggestedTradeRiskForTest(t4A.get("a3_bch"),  bo10k, m4A.get("a3_bch")).suggestedUsd;
  const a4 = app4A.ctx.__calcSuggestedTradeRiskForTest(t4A.get("a4_gld"),  bo10k, m4A.get("a4_gld")).suggestedUsd;
  assert.equal(Number(a1.toFixed(2)), 75.00);
  assert.equal(Number(a2.toFixed(2)), 75.00);
  assert.equal(Number(a3.toFixed(2)), 36.96);
  assert.equal(Number(a4.toFixed(2)), 18.10);

  //    b) Legacy Grade C (#1, 0.5x = $37.50 when skipPlainC=false) followed by prime Grade A+ (#2, 1.5x) gets full Shield-safe $94.38 (not docked to $84.38!)
  const appCA = loadAppWithPreState({
    mode: "LIVE", boPlan: "classic1", acctSize: 10000, holidayPause: false, skipPlainC: false, boConfigVersion: 38, warmStart050: false, accountEpoch: 20270101, freshStartDateKey: 20270103,
    trades: [
      mkPending("ca_sil", "SILVER", "2027-01-05 20:30", 3), // Roster #1 -> Grade C (0.50x = $37.50; 20:30 BC = 19:30 LA winter)
      mkPending("ca_gld", "GOLD",   "2027-01-05 18:15", 3), // Roster #2 -> Grade A+ (1.50x, capped by Shield at $94.38)
    ],
  });
  const mCA = appCA.ctx.__evaluateNightly3Plus1ForTest(20270105);
  const tCA = new Map(appCA.getState().trades.map((t) => [t.id, t]));
  const c1 = appCA.ctx.__calcSuggestedTradeRiskForTest(tCA.get("ca_sil"), bo10k, mCA.get("ca_sil")).suggestedUsd;
  const c2 = appCA.ctx.__calcSuggestedTradeRiskForTest(tCA.get("ca_gld"), bo10k, mCA.get("ca_gld")).suggestedUsd;
  assert.equal(Number(c1.toFixed(2)), 37.50);
  assert.equal(Number(c2.toFixed(2)), 94.38);
});

test("v33 decouples Daily Shield from Auto Tier and enforces $9,550 Fixed-$10 recovery + $9,450 hard floor pause", () => {
  const mkPending = (id, market, timePt, emaAgree = 3) => ({
    id, auto: true, decision: "PENDING", mode: "LIVE", market, direction: "LONG",
    timePt, dateKey: 20270105, entry: 100, fill: 100, stop: 99, target: 103, tpR: 3, emaAgree, outcome: "OPEN",
  });

  // 1) Unchecking Auto Tier sets autoTierScale=false while keeping dailyShield=true (still protects manual 0.75% Slot #2 = $56.10!)
  const decoupled = loadAppWithPreState({
    mode: "LIVE", boPlan: "classic1", acctSize: 10000, riskPct: 0.75, holidayPause: false, boConfigVersion: 38, warmStart050: false,
    accountEpoch: 20270101, freshStartDateKey: 20270103,
    trades: [
      mkPending("d1_sil", "SILVER", "2027-01-05 18:15", 3),
      mkPending("d2_intc", "INTC", "2027-01-05 18:15", 3),
    ],
  });
  const tierChk = decoupled.elements.get("autoTierRiskChk");
  tierChk.checked = false;
  tierChk.dispatch("change");
  assert.equal(decoupled.getState().autoTierScale, false);
  assert.equal(decoupled.getState().dailyShield, true);
  assert.equal(decoupled.elements.get("dailyShieldChk").checked, true);

  const dSlots = decoupled.ctx.__evaluateNightly3Plus1ForTest(20270105);
  const dBo = { baseRiskUsd: 75, dailyRoomLeft: 300, maxDdRoomLeft: 600, openCommittedRiskUsd: 0, liveBalance: 10000, maxSafeUsd: 113.52 };
  const d2Sug = decoupled.ctx.__calcSuggestedTradeRiskForTest(decoupled.getState().trades.find((t) => t.id === "d2_intc"), dBo, dSlots.get("d2_intc"));
  assert.equal(Number(d2Sug.suggestedUsd.toFixed(2)), 56.10);

  // 2) Floor Review band ($9,450 < bal <= $9,550): $9,520 balance activates FLOOR REVIEW and caps A+ at Fixed $10.00
  const snap9520 = { syncedAt: "2027-01-05T00:00:00Z", accountEpoch: 20270101, plan: "classic1", startAcct: 10000, liveBalance: 9520, dailyFloor: 9234, staticFloor: 9400, profitTarget: 11000, trades: [] };
  const appRec = loadAppWithPreState({
    mode: "LIVE", boPlan: "classic1", acctSize: 10000, holidayPause: false,
    accountEpoch: 20270101, freshStartDateKey: 20270103,
    trades: [mkPending("rec_sil", "SILVER", "2027-01-05 18:15", 3)],
  }, snap9520);
  const recGrid = appRec.elements.get("boDrawdownGrid").innerHTML;
  assert.match(recGrid, /FLOOR REVIEW/);
  assert.match(recGrid, /Fixed \$10\.00 recovery/);
  const recHtml = appRec.elements.get("tradeLogBody").innerHTML;
  assert.match(recHtml, /Safe \$10\.00/);
  assert.match(recHtml, /Breakout <strong>\$9\.40<\/strong>[\s\S]{0,160}Risk \$9\.98/);

  // 3) Hard Floor Pause (bal <= $9,450): $9,450 balance blocks setups with FLOOR PAUSE and $0 risk
  const snap9450 = { syncedAt: "2027-01-05T00:00:00Z", accountEpoch: 20270101, plan: "classic1", startAcct: 10000, liveBalance: 9450, dailyFloor: 9166.5, staticFloor: 9400, profitTarget: 11000, trades: [] };
  const appPause = loadAppWithPreState({
    mode: "LIVE", boPlan: "classic1", acctSize: 10000, holidayPause: false,
    accountEpoch: 20270101, freshStartDateKey: 20270103,
    trades: [mkPending("pause_sil", "SILVER", "2027-01-05 18:15", 3)],
  }, snap9450);
  const pauseGrid = appPause.elements.get("boDrawdownGrid").innerHTML;
  assert.match(pauseGrid, /FLOOR PAUSED/);
  assert.match(pauseGrid, /Paused \$0\.00/);
  const pSlots = appPause.ctx.__evaluateNightly3Plus1ForTest(20270105);
  assert.equal(pSlots.get("pause_sil").allowed, false);
  assert.equal(pSlots.get("pause_sil").badge, "FLOOR PAUSE");
});

test("v33.1 Quick-Trade cockpit forces dailyShield=true + floorRecovery=true on legacy upgrade and supports Rule #4 toggle", () => {
  // 1) Legacy state with nightlyScaleDown:false and undefined dailyShield/floorRecovery must upgrade BOTH to true, while v38 enables rule4OppDir=true by default
  const upgraded = loadAppWithPreState({
    mode: "LIVE", boPlan: "classic1", acctSize: 10000, riskPct: 0.75, nightlyScaleDown: false,
    holidayPause: false, accountEpoch: 20270101, freshStartDateKey: 20270103, trades: [],
  });
  assert.equal(upgraded.getState().dailyShield, true);
  assert.equal(upgraded.getState().floorRecovery, true);
  assert.equal(upgraded.getState().rule4OppDir, true);
  assert.equal(upgraded.elements.get("dailyShieldChk").checked, true);
  assert.equal(upgraded.elements.get("rule4OppDirChk").checked, true);

  // Clean cockpit elements render (#tonightLineupStrip + closed #settingsDrawer + closed #statsDrawer in index.html)
  const lineupHtml = upgraded.elements.get("tonightLineupStrip").innerHTML;
  assert.match(lineupHtml, /Tonight's Top-4:/);
  assert.match(lineupHtml, /SILVER/);
  const htmlRaw = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  assert.match(htmlRaw, /<details class="settings-drawer" id="settingsDrawer">/);
  assert.match(htmlRaw, /<details class="card manual-drawer" id="statsDrawer">/);
  assert.equal(/id="settingsDrawer"[^>]*open/.test(htmlRaw), false);
  assert.equal(/id="statsDrawer"[^>]*open/.test(htmlRaw), false);

  // 2) With rule4OppDir=false, same-direction BNB SHORT is still allowed; toggling rule4OppDirChk ON switches to Rule #4
  const classicSnap = { syncedAt: "2027-01-05T00:00:00Z", accountEpoch: 20270101, plan: "classic1", startAcct: 10000, liveBalance: 10000, dailyFloor: 9700, staticFloor: 9400, profitTarget: 11000, trades: [] };
  const appToggle = loadAppWithPreState({ mode: "LIVE", boPlan: "classic1", acctSize: 10000, holidayPause: false, boConfigVersion: 38, rule4OppDir: false }, classicSnap);
  appToggle.ctx.HEATER_RADAR_DATA.markets = appToggle.ctx.HEATER_RADAR_DATA.markets.map((m) => {
    if (m.group === "stock") return { ...m, last10R: -3.0, last5R: -3.0, lossStreak: 3 };
    if (m.sym === "GOLD") return { ...m, last10R: 4.8, last5R: 2.0, lossStreak: 0 };
    if (m.sym === "BNB") return { ...m, long10R: -1.0, short10R: 5.8, last10R: 4.8, last5R: 3.5, lossStreak: 0, domDir: "SHORT", domR: 5.8 };
    if (m.sym === "SOL") return { ...m, long10R: 6.2, short10R: -1.0, last10R: 5.2, last5R: 4.2, lossStreak: 0, domDir: "LONG", domR: 6.2 };
    return m;
  });
  appToggle.ctx.document.getElementById("radarGroupFilter").dispatch("change");
  assert.match(appToggle.elements.get("heaterCoreGrid").innerHTML, /ROSTER #2.*BCH/);
  assert.match(appToggle.elements.get("heaterCoreGrid").innerHTML, /ROSTER #3.*SOL/);

  // Enable Rule #4 via checkbox: now with SOL cool, same-dir BNB SHORT is blocked and GOLD takes #3; with SOL LONG +6.2R, SOL takes #3
  appToggle.elements.get("rule4OppDirChk").checked = true;
  appToggle.elements.get("rule4OppDirChk").dispatch("change");
  assert.equal(appToggle.getState().rule4OppDir, true);
  assert.match(appToggle.elements.get("heaterCoreGrid").innerHTML, /ROSTER #3.*SOL/);

  appToggle.ctx.HEATER_RADAR_DATA.markets = appToggle.ctx.HEATER_RADAR_DATA.markets.map((m) =>
    m.sym === "SOL" ? { ...m, long10R: 1.0, short10R: 0.5, last10R: 1.5, last5R: 0.5, lossStreak: 0, domDir: null, domR: 1.0 } : m
  );
  appToggle.ctx.document.getElementById("radarGroupFilter").dispatch("change");
  const r4NoSol = appToggle.elements.get("heaterCoreGrid").innerHTML;
  assert.match(r4NoSol, /ROSTER #3.*GOLD/);
  assert.equal(/BNB/.test(r4NoSol), false);

  // Toggling OFF restores v33 immediately (BNB allowed into #3 ahead of GOLD)
  appToggle.elements.get("rule4OppDirChk").checked = false;
  appToggle.elements.get("rule4OppDirChk").dispatch("change");
  assert.match(appToggle.elements.get("heaterCoreGrid").innerHTML, /ROSTER #3.*BNB/);

  // 3) Nightly 3+1 respects rule4OppDir flag: OFF allows BNB SHORT as WILDCARD #4; ON blocks BNB SHORT with SAME-DIR CRYPTO
  const mkCr = (id, market, direction, timePt) => ({
    id, auto: true, decision: "PENDING", mode: "LIVE", market, direction,
    timePt, dateKey: 20270105, entry: 100, fill: 100, stop: direction === "LONG" ? 99 : 101, target: direction === "LONG" ? 102 : 98, tpR: 2, emaAgree: 3, outcome: "OPEN",
  });
  const nightApp = loadAppWithPreState({
    mode: "LIVE", boPlan: "classic1", acctSize: 10000, holidayPause: false, boConfigVersion: 38, rule4OppDir: false,
    accountEpoch: 20270101, freshStartDateKey: 20270103,
    trades: [
      mkCr("c1_bch", "BCH", "SHORT", "2027-01-05 18:00"),
      mkCr("c2_bnb", "BNB", "SHORT", "2027-01-05 18:15"),
      mkCr("c3_sol", "SOL", "LONG", "2027-01-05 18:30"),
    ],
  }, classicSnap);
  assert.equal(nightApp.ctx.__evaluateNightly3Plus1ForTest(20270105).get("c2_bnb").badge, "WILDCARD #4");
  nightApp.elements.get("rule4OppDirChk").checked = true;
  nightApp.elements.get("rule4OppDirChk").dispatch("change");
  const r4Night = nightApp.ctx.__evaluateNightly3Plus1ForTest(20270105);
  assert.equal(r4Night.get("c2_bnb").allowed, false);
  assert.equal(r4Night.get("c2_bnb").badge, "SAME-DIR CRYPTO");
  assert.equal(r4Night.get("c3_sol").badge, "WILDCARD #4");
});

test("v35 Option A #1: INTC open on confirmed AMC earnings day gets 11:00 AM PT cutoff + 12:30 PM backup alert banner", () => {
  const amcCal = {
    updatedAt: "2027-01-26T16:00:00Z",
    source: "api.nasdaq.com",
    events: [{ sym: "INTC", startDk: 20270128, endDk: 20270128, timing: "AMC", timingConfirmed: true, estimatedWindow: false }],
  };
  const snap = { syncedAt: "2027-01-28T00:00:00Z", accountEpoch: 20270101, plan: "classic1", startAcct: 10000, liveBalance: 10150, dailyFloor: 9845.5, staticFloor: 9400, profitTarget: 11000, trades: [] };
  const openIntc = {
    id: "auto_INTC_20270126", auto: true, decision: "ENTERED", mode: "LIVE", market: "INTC", direction: "LONG",
    timePt: "2027-01-26 18:15", dateKey: 20270126, entry: 25.0, fill: 25.0, stop: 24.5, target: 27.0, tpR: 4.0, emaAgree: 3, outcome: "OPEN",
  };
  const app = loadAppWithPreState({ mode: "LIVE", boPlan: "classic1", acctSize: 10000, holidayPause: false, accountEpoch: 20270101, freshStartDateKey: 20270103, trades: [openIntc] }, snap, amcCal);
  const stTrade = app.getState().trades[0];
  const cut = app.ctx.__getPreEarningsIntcCutoffInfoForTest(stTrade);
  assert.equal(cut.cutoffDk, 20270128);
  assert.equal(cut.cutoffHour, 11);

  // Morning (09:00 PT = 16:00 UTC in permanent UTC-7) shows 11:00 AM PT warning; 12:35 PT (19:35 UTC) escalates to urgent red backup!
  app.ctx.__renderEarningsAlertBannerForTest(Date.parse("2027-01-28T16:00:00Z"));
  const mornEl = app.elements.get("earningsAlertBanner");
  assert.equal(mornEl.hidden, false);
  assert.equal(mornEl.classList.contains("urgent"), false);
  assert.match(mornEl.innerHTML, /PRE-EARNINGS 11:00 AM PT EXIT TODAY/);

  app.ctx.__renderEarningsAlertBannerForTest(Date.parse("2027-01-28T19:35:00Z"));
  assert.equal(mornEl.classList.contains("urgent"), true);
  assert.match(mornEl.innerHTML, /URGENT BACKUP \(12:30 PM PT\)/);

  // evaluateLockedOpenTrade closes open INTC at 11:00 PT candle close (10:45 PT bar open -> close 11:00 PT = 18:00 UTC) before 13:00 earnings!
  const bars = [
    { t: Date.parse("2027-01-27T01:15:00Z"), o: 25.0, h: 25.2, l: 24.9, c: 25.0 },
    { t: Date.parse("2027-01-28T17:30:00Z"), o: 25.2, h: 25.3, l: 25.1, c: 25.25 },
    { t: Date.parse("2027-01-28T17:45:00Z"), o: 25.25, h: 25.5, l: 25.2, c: 25.4 }, // closes 11:00 PT (UTC-7)
    { t: Date.parse("2027-01-28T20:00:00Z"), o: 20.0, h: 20.1, l: 19.5, c: 19.8 }, // 13:00 PT shock avoided!
  ];
  const tradeRef = app.ctx.__evaluateLockedOpenTradeForTest;
  const simTrade = { ...openIntc };
  const changed = tradeRef(simTrade, bars, { cutoff: null });
  assert.equal(changed, true);
  assert.equal(simTrade.outcome, "TIME_6AM");
  assert.equal(simTrade.exitPrice, 25.4);
  assert.equal(simTrade.preEarningsExit, true);
});

test("v35 Option A #2: T-1 entry on unconfirmed or BMO stock earnings gets PRE-EARNINGS SKIP without burning Wildcard", () => {
  const snap = { syncedAt: "2027-01-27T00:00:00Z", accountEpoch: 20270101, plan: "classic1", startAcct: 10000, liveBalance: 10200, dailyFloor: 9894, staticFloor: 9400, profitTarget: 11000, trades: [] };
  const mkSig = (id, market, timePt, dk) => ({
    id, auto: true, decision: "PENDING", mode: "LIVE", market, direction: "LONG",
    timePt, dateKey: dk, entry: 100, fill: 100, stop: 99, target: 102, tpR: 2, emaAgree: 3, outcome: "OPEN",
  });
  const app = loadAppWithPreState({
    mode: "LIVE", boPlan: "classic1", acctSize: 10000, holidayPause: false, accountEpoch: 20270101, freshStartDateKey: 20270103,
    trades: [
      mkSig("sig_sil", "SILVER", "2027-01-27 17:45", 20270127),
      mkSig("sig_intc", "INTC", "2027-01-27 18:00", 20270127),
      mkSig("sig_gold", "GOLD", "2027-01-27 18:15", 20270127),
    ],
  }, snap);

  assert.equal(app.ctx.__getStockEarningsGuardForTest("TSLA", 20270126).badge, "PRE-EARNINGS SKIP");
  assert.equal(app.ctx.__getStockEarningsGuardForTest("NBIS", 20270210).badge, "PRE-EARNINGS SKIP");

  const slots = app.ctx.__evaluateNightly3Plus1ForTest(20270127);
  assert.equal(slots.get("sig_sil").badge, "1 METAL");
  assert.equal(slots.get("sig_intc").allowed, false);
  assert.equal(slots.get("sig_intc").badge, "PRE-EARNINGS SKIP");
  assert.equal(slots.get("sig_gold").allowed, true);
  assert.equal(slots.get("sig_gold").badge, "WILDCARD #4");
});

test("v35 Option A #3: Estimated windows guard every date in range and T0 evening renders POST-EARNINGS caution badge", () => {
  const snap = { syncedAt: "2027-01-28T23:00:00Z", accountEpoch: 20270101, plan: "classic1", startAcct: 10000, liveBalance: 10200, dailyFloor: 9894, staticFloor: 9400, profitTarget: 11000, trades: [] };
  const t0Intc = {
    id: "auto_INTC_20270128", auto: true, decision: "PENDING", mode: "LIVE", market: "INTC", direction: "SHORT",
    timePt: "2027-01-28 18:15", dateKey: 20270128, entry: 25.0, fill: 25.0, stop: 25.5, target: 24.0, tpR: 2, emaAgree: 3, outcome: "OPEN",
  };
  const app = loadAppWithPreState({
    mode: "LIVE", boPlan: "classic1", acctSize: 10000, holidayPause: false, accountEpoch: 20270101, freshStartDateKey: 20270103,
    trades: [t0Intc],
  }, snap);

  // Every T-1 night touching NVDA estimated window 2027-02-24..2027-02-26 is skipped
  for (const dk of [20270223, 20270224, 20270225]) {
    const g = app.ctx.__getStockEarningsGuardForTest("NVDA", dk);
    assert.equal(g.allowed, false);
    assert.equal(g.badge, "PRE-EARNINGS SKIP");
  }

  // T0 evening after INTC 2027-01-28 release is allowed with POST-EARNINGS caution
  const t0Slots = app.ctx.__evaluateNightly3Plus1ForTest(20270128);
  const t0Info = t0Slots.get("auto_INTC_20270128");
  assert.equal(t0Info.allowed, true);
  assert.equal(t0Info.postEarningsCaution, true);

  // Confirm #fastExecBanner displays POST-EARNINGS pill when T0 trade is rendered in Today's Trades
  const nowOrig = Date.now;
  Date.now = () => Date.parse("2027-01-29T02:20:00Z"); // 2027-01-28 18:20 PT
  try {
    app.ctx.document.getElementById("filterMarket").dispatch("change");
    const fastHtml = app.elements.get("fastExecBanner").innerHTML;
    assert.match(fastHtml, /POST-EARNINGS/);
  } finally {
    Date.now = nowOrig;
  }
});

test("v35 Option A #4: Pine v6 Rotator parity, data/earnings_calendar.js completeness, and zero secrets", () => {
  const pine = fs.readFileSync(path.join(ROOT, "pine", "Asian-FVG-Heater-Rotator.pine"), "utf8");
  assert.match(pine, /enableEarningsGuard/);
  assert.match(pine, /stockEarnState/);
  assert.match(pine, /isIntcEarn11amCut/);
  assert.match(pine, /POST-EARNINGS CAUTION/);
  assert.match(pine, /20270127/);
  assert.match(pine, /20270128/);
  assert.match(pine, /20270211/);
  const secCalls = (pine.match(/request\.security\(/g) || []).length;
  assert.equal(secCalls <= 40, true);

  const calRaw = fs.readFileSync(path.join(ROOT, "data", "earnings_calendar.js"), "utf8");
  assert.equal(/sb_publishable_|eyJ[A-Za-z0-9_-]{10,}/.test(calRaw), false);
  const syms = new Set(["TSLA", "INTC", "GOOGL", "NBIS", "NVDA", "CRWV", "MU"]);
  for (const s of syms) assert.match(calRaw, new RegExp(`"${s}"`));
});

test("v35.1 adds 2027 FOMC early-exit warnings, cloud earnings calendar sync, and instant live-radar lineup redraw", async () => {
  const snap = { syncedAt: "2027-01-05T00:00:00Z", accountEpoch: 20270101, plan: "classic1", startAcct: 10000, liveBalance: 10000, dailyFloor: 9700, staticFloor: 9400, profitTarget: 11000, trades: [] };
  const openSilver = {
    id: "auto_SILVER_20270316", auto: true, decision: "ENTERED", mode: "LIVE", market: "SILVER", direction: "LONG",
    timePt: "2027-03-16 18:15", dateKey: 20270316, entry: 42.0, fill: 42.0, stop: 41.0, target: 44.5, tpR: 2.5, emaAgree: 3, outcome: "OPEN",
  };
  const app = loadAppWithPreState({
    mode: "LIVE", boPlan: "classic1", acctSize: 10000, holidayPause: false, accountEpoch: 20270101, freshStartDateKey: 20270103,
    updatedAt: Date.now() + 999999,
    trades: [openSilver],
  }, snap);

  // 1) 2027 FOMC Warning Banner & Pill (EDT 11:00 AM PT -> close 10:45 AM PT; EST Jan 27 12:00 PM PT -> 11:45 AM PT; normal day -> no Fed pill)
  app.ctx.__renderEarningsAlertBannerForTest(Date.parse("2027-03-17T17:40:00Z")); // 10:40 AM PT (UTC-7)
  const eb = app.elements.get("earningsAlertBanner");
  assert.equal(eb.hidden, false);
  assert.equal(eb.classList.contains("urgent"), true);
  assert.match(eb.innerHTML, /FED RATE DECISION TODAY \(11:00 AM PT\)/);
  assert.match(eb.innerHTML, /10:45 AM PT/);

  app.ctx.__renderEarningsAlertBannerForTest(Date.parse("2027-01-27T18:00:00Z")); // 11:00 AM PT (UTC-7)
  assert.match(eb.innerHTML, /FED RATE DECISION TODAY \(12:00 PM PT\)/);
  assert.match(eb.innerHTML, /11:45 AM PT/);

  app.ctx.__renderTonightLineupStripForTest(Date.parse("2027-03-16T18:00:00Z"));
  assert.match(app.elements.get("tonightLineupStrip").innerHTML, /Fed 11am PT/);
  app.ctx.__renderTonightLineupStripForTest(Date.parse("2027-01-26T18:00:00Z"));
  assert.match(app.elements.get("tonightLineupStrip").innerHTML, /Fed 12pm PT/);
  app.ctx.__renderTonightLineupStripForTest(Date.parse("2027-01-05T18:00:00Z"));
  assert.equal(/Fed \d+pm|Fed \d+am/.test(app.elements.get("tonightLineupStrip").innerHTML), false);

  // 2) Phone Cloud Sync merges newer cloudEarningsCalendar even if remoteState wall-clock updatedAt is older
  const merged = app.ctx.__mergeRemoteStateForTest({
    accountEpoch: 20270101,
    updatedAt: 100,
    cloudEarningsCalendar: {
      updatedAt: "2027-01-25T18:00:00Z",
      source: "api.nasdaq.com",
      events: [{ sym: "INTC", startDk: 20270128, endDk: 20270128, timing: "BMO", timingConfirmed: true, estimatedWindow: false }],
    },
    trades: [],
  });
  assert.equal(merged, true);
  assert.equal(app.getState().cloudEarningsCalendar.updatedAt, "2027-01-25T18:00:00Z");
  const guardIntc = app.ctx.__getStockEarningsGuardForTest("INTC", 20270127);
  assert.equal(guardIntc.allowed, false);
  assert.equal(guardIntc.badge, "PRE-EARNINGS SKIP");

  // 3) refreshHeaterRadarLive immediately redraws #tonightLineupStrip & #earningsAlertBanner without waiting 60s
  // Build 11 winning Asian FVG sessions for GOLD so GOLD jumps to +20R and promotes into #4 Wildcard / #1 Metal
  const synBars = [];
  const MIN15 = 15 * 60_000;
  for (let day = 0; day < 11; day++) {
    const t1700 = Date.parse("2026-12-01T01:00:00Z") + day * 86400_000; // 17:00 LA / 18:00 BC winter
    for (let k = -20; k < 0; k++) synBars.push({ t: t1700 + k * MIN15, o: 4000, h: 4001, l: 3999, c: 4000, v: 10 });
    synBars.push({ t: t1700 + 0 * MIN15, o: 4000, h: 4001, l: 3999.5, c: 4000, v: 10 }); // 17:00
    synBars.push({ t: t1700 + 1 * MIN15, o: 4000, h: 4001, l: 3998,   c: 4000.5, v: 10 }); // 17:15
    synBars.push({ t: t1700 + 2 * MIN15, o: 4000.5, h: 4005, l: 4000.5, c: 4004.5, v: 10 }); // 17:30 displaces
    synBars.push({ t: t1700 + 3 * MIN15, o: 4004.5, h: 4006, l: 4002.5, c: 4005, v: 10 }); // 17:45 FVG C3 long (stop 3998 -> ~7 pts)
    synBars.push({ t: t1700 + 4 * MIN15, o: 4005, h: 4030, l: 4004, c: 4028, v: 10 }); // hits 2.5R+ TP cleanly
  }
  app.ctx.fetch = async (url, opts) => {
    const body = String(opts?.body || "");
    if (body.includes('"xyz:GOLD"')) {
      return { ok: true, status: 200, json: async () => synBars };
    }
    return { ok: false, status: 503, json: async () => [] };
  };
  app.elements.get("tonightLineupStrip").innerHTML = "";
  await app.ctx.__refreshHeaterRadarLiveForTest();
  const redrawn = app.elements.get("tonightLineupStrip").innerHTML;
  assert.match(redrawn, /Tonight's Top-4:/);
  assert.match(redrawn, /GOLD/);
});

test("v36 Metals 24h Swing-Sweep boosts GOLD/SILVER (C -> A+ 1.50x) respecting toggle, Daily Shield, non-metal exclusion, and Pine v6 parity", () => {
  const mkPending = (id, market, timePt, emaAgree, swept24h) => ({
    id, auto: true, decision: "PENDING", mode: "LIVE", market, direction: "LONG",
    timePt, dateKey: 20270105, entry: 100, fill: 100, stop: 99, target: 102, tpR: 2, emaAgree, swept24h, outcome: "OPEN",
  });
  const bo10k = { baseRiskUsd: 75, dailyRoomLeft: 300, maxDdRoomLeft: 600, openCommittedRiskUsd: 0, liveBalance: 10000, maxSafeUsd: 113.52 };
  const app = loadAppWithPreState({
    mode: "LIVE", boPlan: "classic1", acctSize: 10000, holidayPause: false,
    accountEpoch: 20270101, freshStartDateKey: 20270103,
    trades: [
      mkPending("swp_gold", "GOLD",   "2027-01-05 20:30", 3, true), // 20:30 BC = 19:30 LA -> normally C ($37.50) -> promoted to A+ ($112.50)
      mkPending("swp_sil",  "SILVER", "2027-01-05 18:30", 1, true), // 18:30 BC = 17:30 LA -> normally B ($56.25) -> promoted to A+ ($112.50)
      mkPending("swp_crwv", "CRWV",   "2027-01-05 19:30", 3, true), // stock ignores sweep -> stays C ($37.50)
      mkPending("swp_intc", "INTC",   "2027-01-05 19:30", 1, true), // INTC ignores sweep -> stays B ($56.25)
      mkPending("swp_bch",  "BCH",    "2027-01-05 19:30", 3, true), // crypto ignores sweep -> stays A ($75.00)
    ],
  });
  assert.equal(app.getState().metalSweepBoost, true);
  assert.equal(app.elements.get("metalSweepChk").checked, true);

  const byId = new Map(app.getState().trades.map((t) => [t.id, t]));
  const slot1 = { nightOrder: 1, slotMult: 1, priorPendingUsd: 0 };

  const rGold = app.ctx.__calcSuggestedTradeRiskForTest(byId.get("swp_gold"), bo10k, slot1);
  assert.equal(rGold.grade, "A+");
  assert.equal(rGold.gradeLabel, "C → A+");
  assert.equal(rGold.promoted, true);
  assert.equal(Number(rGold.suggestedUsd.toFixed(2)), 112.50);
  assert.match(rGold.reason, /24h sweep/);

  const rSil = app.ctx.__calcSuggestedTradeRiskForTest(byId.get("swp_sil"), bo10k, slot1);
  assert.equal(rSil.grade, "A+");
  assert.equal(rSil.gradeLabel, "B → A+");
  assert.equal(Number(rSil.suggestedUsd.toFixed(2)), 112.50);

  // Respects Daily Shield when a prior pending trade already committed risk
  const rGoldShield = app.ctx.__calcSuggestedTradeRiskForTest(byId.get("swp_gold"), bo10k, { nightOrder: 2, slotMult: 1, priorPendingUsd: 112.50 });
  assert.equal(Number(rGoldShield.suggestedUsd.toFixed(2)), 56.10);

  // Non-metals must NOT promote on swept24h
  const rCrwv = app.ctx.__calcSuggestedTradeRiskForTest(byId.get("swp_crwv"), bo10k, slot1);
  assert.equal(rCrwv.grade, "C");
  assert.equal(rCrwv.promoted, false);
  assert.equal(Number(rCrwv.suggestedUsd.toFixed(2)), 37.50);

  const rIntc = app.ctx.__calcSuggestedTradeRiskForTest(byId.get("swp_intc"), bo10k, slot1);
  assert.equal(rIntc.grade, "B");
  assert.equal(rIntc.promoted, false);
  assert.equal(Number(rIntc.suggestedUsd.toFixed(2)), 56.25);

  const rBch = app.ctx.__calcSuggestedTradeRiskForTest(byId.get("swp_bch"), bo10k, slot1);
  assert.equal(rBch.grade, "A");
  assert.equal(rBch.promoted, false);
  assert.equal(Number(rBch.suggestedUsd.toFixed(2)), 75.00);

  // Toggle OFF reverts GOLD back to base Grade C ($37.50)
  app.elements.get("metalSweepChk").checked = false;
  app.elements.get("metalSweepChk").dispatch("change");
  assert.equal(app.getState().metalSweepBoost, false);
  const rGoldOff = app.ctx.__calcSuggestedTradeRiskForTest(byId.get("swp_gold"), bo10k, slot1);
  assert.equal(rGoldOff.grade, "C");
  assert.equal(rGoldOff.promoted, false);
  assert.equal(Number(rGoldOff.suggestedUsd.toFixed(2)), 37.50);

  // Remote cloud sync flips metalSweepBoost back ON when remote is newer
  app.ctx.__mergeRemoteStateForTest({
    accountEpoch: 20270101,
    updatedAt: Date.now() + 500000,
    metalSweepBoost: true,
    trades: [],
  });
  assert.equal(app.getState().metalSweepBoost, true);
  assert.equal(app.elements.get("metalSweepChk").checked, true);

  // Both Pine v6 scripts contain v36 sweep detection & Rotator stays <= 40 security feeds
  const singlePine = fs.readFileSync(path.join(ROOT, "pine", "Asian-IFVG-2R.pine"), "utf8");
  const rotPine = fs.readFileSync(path.join(ROOT, "pine", "Asian-FVG-Heater-Rotator.pine"), "utf8");
  for (const [name, src] of [["Asian-IFVG-2R.pine", singlePine], ["Asian-FVG-Heater-Rotator.pine", rotPine]]) {
    assert.match(src, /metalSweepBoost/, `${name} missing metalSweepBoost`);
    assert.match(src, /ta\.lowest\(low\[1\],\s*96\)/, `${name} missing prior 96-bar low`);
    assert.match(src, /ta\.highest\(high\[1\],\s*96\)/, `${name} missing prior 96-bar high`);
    assert.match(src, /24h SWEEP/, `${name} missing 24h SWEEP tag`);
  }
  const secCalls = (rotPine.match(/request\.security\(/g) || []).length;
  assert.equal(secCalls <= 40, true, `Rotator has ${secCalls} request.security calls (>40)`);
  assert.match(rotPine, /Top-4 \(v38 3\+1\)/);
  assert.match(fs.readFileSync(path.join(ROOT, "index.html"), "utf8"), /id="copyRotatorPineBtn"/);
});

test("v37 skips unpromoted Plain Grade C (>7pm), preserves 24h Metal Sweep C->A+ 1.50x, sizes Grade B at 0.75x, and keeps Pine v6 parity", () => {
  const mkPending = (id, market, timePt, emaAgree, swept24h) => ({
    id, auto: true, decision: "PENDING", mode: "LIVE", market, direction: "LONG",
    timePt, dateKey: 20270105, entry: 100, fill: 100, stop: 99, target: 102, tpR: 2, emaAgree, swept24h, outcome: "OPEN",
  });
  const bo10k = { baseRiskUsd: 75, dailyRoomLeft: 300, maxDdRoomLeft: 600, openCommittedRiskUsd: 0, liveBalance: 10000, maxSafeUsd: 113.52, wildcardUnlocked: true, wildcardReadyThreshold: 150, inFloorRecovery: false, isFloorPaused: false };

  // Roster order on default radar snapshot: #1 SILVER, #2 INTC, #3 BCH, #4 GOLD (bench/alt)
  // Unpromoted SILVER 19:30 (Plain C) and CRWV 19:30 with swept24h=true (stocks stay Plain C) must be BLOCKED (PLAIN C OFF)
  // WITHOUT consuming 1 METAL / 1 STOCK / Wildcard slots, leaving GOLD 19:45 (swept24h=true -> C->A+ 1.50x), INTC 20:15 (1/3 -> B 0.75x),
  // and BCH 20:30 (3/3 -> A 1.00x) active cleanly!
  const app = loadAppWithPreState({
    mode: "LIVE", boPlan: "classic1", acctSize: 10000, holidayPause: false,
    accountEpoch: 20270101, freshStartDateKey: 20270103,
    trades: [
      mkPending("v37_sil_plain_c", "SILVER", "2027-01-05 20:30", 3, false),
      mkPending("v37_gold_swp_c",  "GOLD",   "2027-01-05 20:45", 3, true),
      mkPending("v37_crwv_plain_c","CRWV",   "2027-01-05 19:30", 3, true),
      mkPending("v37_intc_b",      "INTC",   "2027-01-05 20:15", 1, false),
      mkPending("v37_bch_a",       "BCH",    "2027-01-05 20:30", 3, false),
    ],
  });
  assert.equal(app.getState().skipPlainC, true);
  assert.equal(app.elements.get("skipPlainCChk").checked, true);

  const slots = app.ctx.__evaluateNightly3Plus1ForTest(20270105, bo10k);
  const silSl = slots.get("v37_sil_plain_c");
  const gldSl = slots.get("v37_gold_swp_c");
  const crwSl = slots.get("v37_crwv_plain_c");
  const intSl = slots.get("v37_intc_b");
  const bchSl = slots.get("v37_bch_a");

  assert.equal(silSl.allowed, false);
  assert.equal(silSl.badge, "PLAIN C OFF");
  assert.equal(crwSl.allowed, false);
  assert.equal(crwSl.badge, "PLAIN C OFF");

  assert.equal(gldSl.allowed, true);
  assert.equal(gldSl.badge, "1 METAL");
  assert.equal(intSl.allowed, true);
  assert.equal(intSl.badge, "1 STOCK");
  assert.equal(bchSl.allowed, true);
  assert.equal(bchSl.badge, "1 CRYPTO");

  const byId = new Map(app.getState().trades.map((t) => [t.id, t]));
  // Roster order on snapshot is #2 INTC ($56.25) -> #3 BCH ($75.00) -> #4 GOLD (shielded after $131.25 prior pending = $46.53; unshielded Slot #1 = $112.50)
  const rInt = app.ctx.__calcSuggestedTradeRiskForTest(byId.get("v37_intc_b"), bo10k, intSl);
  assert.equal(rInt.grade, "B");
  assert.equal(rInt.gradeMult, 0.75);
  assert.equal(Number(rInt.suggestedUsd.toFixed(2)), 56.25);

  const rGld = app.ctx.__calcSuggestedTradeRiskForTest(byId.get("v37_gold_swp_c"), bo10k, gldSl);
  assert.equal(rGld.grade, "A+");
  assert.equal(rGld.gradeLabel, "C → A+");
  assert.equal(Number(rGld.suggestedUsd.toFixed(2)), 46.53);
  const rGldSlot1 = app.ctx.__calcSuggestedTradeRiskForTest(byId.get("v37_gold_swp_c"), bo10k, { nightOrder: 1, slotMult: 1, priorPendingUsd: 0 });
  assert.equal(Number(rGldSlot1.suggestedUsd.toFixed(2)), 112.50);

  // Fast-Copy banner hides PLAIN C OFF cards and renders allowed ones
  const fastHtml = app.elements.get("fastExecBanner").innerHTML;
  assert.equal(/v37_sil_plain_c|v37_crwv_plain_c/.test(fastHtml), false);
  assert.match(fastHtml, /v37_gold_swp_c/);
  assert.match(fastHtml, /v37_intc_b/);
  assert.match(fastHtml, /v37_bch_a/);

  // Toggling Skip Plain C OFF allows Plain C back in at 0.50x
  app.elements.get("skipPlainCChk").checked = false;
  app.elements.get("skipPlainCChk").dispatch("change");
  assert.equal(app.getState().skipPlainC, false);
  const slotsOff = app.ctx.__evaluateNightly3Plus1ForTest(20270105, bo10k);
  assert.equal(slotsOff.get("v37_sil_plain_c").allowed, true);
  assert.equal(slotsOff.get("v37_sil_plain_c").badge, "1 METAL");

  // Cloud sync flips skipPlainC back ON when remote is newer
  app.ctx.__mergeRemoteStateForTest({
    accountEpoch: 20270101,
    updatedAt: Date.now() + 600000,
    skipPlainC: true,
    trades: [],
  });
  assert.equal(app.getState().skipPlainC, true);
  assert.equal(app.elements.get("skipPlainCChk").checked, true);

  // Both Pine v6 scripts include v37 skipPlainC + 0.75 Grade B parity and <= 40 request.security feeds
  const singlePine = fs.readFileSync(path.join(ROOT, "pine", "Asian-IFVG-2R.pine"), "utf8");
  const rotPine = fs.readFileSync(path.join(ROOT, "pine", "Asian-FVG-Heater-Rotator.pine"), "utf8");
  for (const [name, src] of [["Asian-IFVG-2R.pine", singlePine], ["Asian-FVG-Heater-Rotator.pine", rotPine]]) {
    assert.match(src, /skipPlainC\s*=\s*input\.bool\(true/, `${name} missing skipPlainC input`);
    assert.match(src, /0\.75/, `${name} missing 0.75 Grade B multiplier`);
  }
  assert.equal(/0\.80/.test(singlePine), false, "Asian-IFVG-2R.pine still contains 0.80");
  assert.equal(/0\.80/.test(rotPine), false, "Asian-FVG-Heater-Rotator.pine still contains 0.80");
  assert.equal((rotPine.match(/request\.security\(/g) || []).length <= 40, true);
  assert.match(fs.readFileSync(path.join(ROOT, "index.html"), "utf8"), /id="skipPlainCChk"/);
});

test("v37.1 binds Breakout account W7EFJ9HLYE65W4VG, unlocks Holiday Pause starting 2026-12-26, and isolates PAPER Practice Drill cards from LIVE 3+1 slots", () => {
  const nowOrig37 = Date.now;
  try {
    Date.now = () => Date.parse("2026-12-28T02:00:00Z"); // Sun Dec 27, 2026 19:00 BC (practice week)
    // 1) Pre-existing user state at accountEpoch=20270101 with holidayPause=true upgrades automatically to W7EFJ9HLYE65W4VG + holidayPause=false
  const existingUser = loadAppWithPreState({
    mode: "LIVE", boPlan: "classic1", acctSize: 10000, riskPct: 0.75, holidayPause: true,
    accountEpoch: 20270101, freshStartDateKey: 20270103,
    trades: [
      { id: "auto_SILVER_20261227", auto: true, decision: "SKIPPED", outcome: "SKIPPED", notes: "Holiday Pause (Dec 24 - Jan 2) — archived for paper tracking", mode: "LIVE", market: "SILVER", direction: "LONG", timePt: "2026-12-27 18:15", dateKey: 20261227, entry: 42.5, fill: 42.5, stop: 41.5, target: 45.0, tpR: 2.5, emaAgree: 3 },
    ],
  });
  const st = existingUser.getState();
  assert.equal(st.boAccountId, "W7EFJ9HLYE65W4VG");
  assert.equal(st.holidayPause, false);
  assert.equal(st.freshStartDateKey, 20261226);
  assert.equal(existingUser.elements.get("holidayPauseChk").checked, false);

  // Stale cloud payload without boAccountId cannot re-lock holidayPause back to true
  existingUser.ctx.__mergeRemoteStateForTest({
    accountEpoch: 20270101,
    updatedAt: Date.now() + 800000,
    holidayPause: true,
    freshStartDateKey: 20270103,
    trades: [],
  });
  assert.equal(existingUser.getState().boAccountId, "W7EFJ9HLYE65W4VG");
  assert.equal(existingUser.getState().holidayPause, false);
  assert.equal(existingUser.getState().freshStartDateKey, 20261226);

  // Unlocked Sunday 2026-12-27 SILVER signal gets allowed in 1 METAL
  const dec27Slots = existingUser.ctx.__evaluateNightly3Plus1ForTest(20261227);
  const silDec27 = dec27Slots.get("auto_SILVER_20261227");
  assert.equal(silDec27.allowed, true);
  assert.equal(silDec27.badge, "1 METAL");

  // 2) Practice Fast-Copy Card spawns as PAPER, renders 4-step copy buttons, cycles samples, and NEVER touches LIVE balance or 3+1 slots
  const pracBtn = existingUser.elements.get("practiceDrillBtn");
  assert.match(pracBtn.textContent, /Practice Card/);
  pracBtn.dispatch("click");

  const fastHtml1 = existingUser.elements.get("fastExecBanner").innerHTML;
  assert.equal(existingUser.elements.get("fastExecBanner").hidden, false);
  assert.match(fastHtml1, /PRACTICE DRILL/);
  assert.match(fastHtml1, /data-step="1" data-copy="SILVER"/);
  assert.match(fastHtml1, /data-step="2" data-copy="/);
  assert.match(fastHtml1, /data-step="3" data-copy="/);
  assert.match(fastHtml1, /data-step="4" data-copy="/);
  assert.match(pracBtn.textContent, /Clear Practice/);

  // Practice card leaves LIVE balance untouched ($10,000.00) and doesn't count against LIVE 3+1 slots on same dateKey
  const pracRow = existingUser.getState().trades.find((t) => t.practiceDrill);
  assert.equal(pracRow.mode, "PAPER");
  const realMkt = "INTC";
  const todaySlotMap = existingUser.ctx.__evaluateNightly3Plus1ForTest("20270105", null, {
    id: "real_live_today", auto: true, decision: "PENDING", mode: "LIVE", market: realMkt, direction: "LONG",
    timePt: "2027-01-05 18:15", dateKey: 20270105, entry: 42.7, fill: 42.7, stop: 42.2, target: 43.7, tpR: 2.0, emaAgree: 3, outcome: "OPEN",
  });
  assert.equal(existingUser.ctx.__evaluateNightly3Plus1ForTest(pracRow.dateKey).get("practice_drill_card").badge, "🎯 PRACTICE · PAPER");
  assert.equal(todaySlotMap.get("real_live_today").allowed, true);
  assert.equal(todaySlotMap.get("real_live_today").badge, "1 STOCK");
  assert.match(existingUser.elements.get("boDrawdownGrid").innerHTML, /\$10,000\.00/);

  // 3) v38 Weekend Signals OFF by default & survives stale cloud merge
  assert.equal(st.weekendSignals, false);
  assert.equal(existingUser.elements.get("weekendSignalsChk").checked, false);

  existingUser.ctx.__mergeRemoteStateForTest({
    accountEpoch: 20270101,
    updatedAt: Date.now() + 900000,
    holidayPause: true,
    weekendSignals: true,
    freshStartDateKey: 20270103,
    trades: [],
  });
  assert.equal(existingUser.getState().weekendSignals, false);

  // While PAPER SILVER practice card is active, Saturday Dec 26 non-Crypto SILVER is ignored
  const satOpenMs = Date.parse("2026-12-27T00:00:00Z"); // Sat Dec 26 17:00 PT
  const c15Sat = [];
  for (let i = 20; i >= 1; i--) {
    const t = satOpenMs - i * 15 * 60_000;
    c15Sat.push([t, 42.0, 42.2, 41.8, 42.0, 100]);
  }
  c15Sat.push([satOpenMs + 0 * 15 * 60_000, 42.0, 42.2, 41.6, 42.1, 100]); // 17:00 PT
  c15Sat.push([satOpenMs + 1 * 15 * 60_000, 42.1, 42.3, 41.9, 42.2, 100]); // 17:15 PT
  c15Sat.push([satOpenMs + 2 * 15 * 60_000, 42.2, 43.0, 42.1, 42.9, 100]); // 17:30 PT
  c15Sat.push([satOpenMs + 3 * 15 * 60_000, 42.9, 43.3, 42.7, 43.1, 100]); // 17:45 PT forming bar
  const satSilverForming = existingUser.ctx.__detectFormingSignalForTest(
    "SILVER",
    { waitCandles: 1, stopCandle: "closer_1700_c1", minStopAtr: 0, useStretch: true, cutoff: 11 },
    c15Sat, [], [], null, satOpenMs + 3 * 15 * 60_000 + 60_000
  );
  assert.equal(satSilverForming, null, "Saturday non-Crypto SILVER must stay silent on weekends");

  // Clear practice card cleanly
  pracBtn.dispatch("click");
  assert.equal(existingUser.getState().trades.some((t) => t.practiceDrill), false);
  assert.match(pracBtn.textContent, /Practice Card/);

  // 4) Both Pine scripts default holidayPause = false and includeWeekends = false with Crypto-Only guards if toggled ON
  const rotPine = fs.readFileSync(path.join(ROOT, "pine", "Asian-FVG-Heater-Rotator.pine"), "utf8");
  const ifvgPine = fs.readFileSync(path.join(ROOT, "pine", "Asian-IFVG-2R.pine"), "utf8");
  assert.match(rotPine, /holidayPause\s*=\s*input\.bool\(false/);
  assert.match(rotPine, /includeWeekends\s*=\s*input\.bool\(false/);
  assert.match(rotPine, /isWkndBar\s*=\s*includeWeekends\s+and\s+isCrypto\s+and\s+not\s+inSessCore/);
  assert.match(ifvgPine, /includeWeekends\s*=\s*input\.bool\(false/);
    assert.match(ifvgPine, /isWkndSess\s*=\s*includeWeekends\s+and\s+\(not\s+useAuto\s+or\s+isCryptoAuto\)\s+and\s+not\s+coreInSess/);
  } finally {
    Date.now = nowOrig37;
  }
});

test("v37.2 enforces Weekend Crypto-Only when weekendSignals is explicitly enabled", () => {
  const wkndApp = loadAppWithPreState({
    mode: "LIVE", boPlan: "classic1", acctSize: 10000, riskPct: 0.50, holidayPause: false, boConfigVersion: 38, weekendSignals: true,
    accountEpoch: 20270101, boAccountId: "W7EFJ9HLYE65W4VG", freshStartDateKey: 20261226,
    trades: [
      { id: "auto_CRWV_20261226", auto: true, decision: "PENDING", mode: "LIVE", market: "CRWV", direction: "LONG", timePt: "2026-12-26 17:30", dateKey: 20261226, entry: 56.44, fill: 56.44, stop: 55.80, target: 57.72, tpR: 2.0, emaAgree: 3, outcome: "OPEN" },
    ],
  });

  // Stale un-entered Saturday non-Crypto auto row is purged automatically on startup
  assert.equal(wkndApp.getState().trades.some((t) => t.id === "auto_CRWV_20261226"), false);

  // Nightly 3+1 blocks any non-Crypto candidate on Saturday 20261226 while allowing Crypto
  const crwvBlocked = wkndApp.ctx.__evaluateNightly3Plus1ForTest(20261226, null, {
    id: "cand_crwv_sat", auto: true, decision: "PENDING", mode: "LIVE", market: "CRWV", direction: "LONG",
    timePt: "2026-12-26 17:30", dateKey: 20261226, entry: 56.44, fill: 56.44, stop: 55.80, target: 57.72, tpR: 2.0, emaAgree: 3, outcome: "OPEN",
  });
  assert.equal(crwvBlocked.get("cand_crwv_sat").allowed, false);
  assert.equal(crwvBlocked.get("cand_crwv_sat").badge, "WEEKEND CRYPTO-ONLY");

  // Saturday Dec 26 2026 17:30 PT: CRWV forming signal returns null, while 24/7 Crypto BCH SHORT (3/3 EMA matching Heater) triggers!
  const satOpenMs = Date.parse("2026-12-27T00:00:00Z"); // Sat Dec 26 17:00 PT
  const crwvBars = [];
  for (let i = 60; i >= 1; i--) crwvBars.push([satOpenMs - i * 15 * 60_000, 56.0, 56.1, 55.9, 56.0, 100]);
  crwvBars.push([satOpenMs + 0 * 15 * 60_000, 56.0, 56.1, 55.8, 56.05, 100]);
  crwvBars.push([satOpenMs + 1 * 15 * 60_000, 56.1, 57.0, 56.05, 56.8, 100]);
  crwvBars.push([satOpenMs + 2 * 15 * 60_000, 56.8, 57.4, 56.5, 57.2, 100]);
  const crwvForming = wkndApp.ctx.__detectFormingSignalForTest(
    "CRWV",
    { waitCandles: 0, stopCandle: "closer_1700_c1_min06", stopBufferAtr: 0.05, minStopAtr: 0, useStretch: false, cutoff: 11 },
    crwvBars, [], [], null, satOpenMs + 2 * 15 * 60_000 + 60_000
  );
  assert.equal(crwvForming, null);

  // Build bearish BCH 15m/1h/4h bars so 15m/1h/4h EMA50 all confirm SHORT (3/3 agree)
  const bch15 = [], bch1h = [], bch4h = [];
  for (let i = 70; i >= 1; i--) {
    const px = 210 - (70 - i) * 0.2;
    bch15.push([satOpenMs - i * 15 * 60_000, px, px + 0.5, px - 0.5, px - 0.1, 500]);
    bch1h.push([satOpenMs - i * 60 * 60_000, px + 10, px + 11, px + 9, px + 10, 500]);
    bch4h.push([satOpenMs - i * 240 * 60_000, px + 20, px + 21, px + 19, px + 20, 500]);
  }
  bch15.push([satOpenMs + 0 * 15 * 60_000, 195.8, 196.2, 194.8, 195.0, 500]); // 17:00 C1 (low 194.8)
  bch15.push([satOpenMs + 1 * 15 * 60_000, 195.0, 195.1, 192.5, 192.8, 500]); // 17:15 C2 closes below 194.8
  bch15.push([satOpenMs + 2 * 15 * 60_000, 192.8, 193.2, 191.5, 192.0, 500]); // 17:30 C3 forming bearish FVG (193.2 < 194.8)

  const bchForming = wkndApp.ctx.__detectFormingSignalForTest(
    "BCH",
    { isCrypto: true, waitCandles: 0, stopCandle: "closer_1700_c1_min06", minStopAtr: 0, useStretch: true, cutoff: 11 },
    bch15, bch1h, bch4h, { domDir: "SHORT", domR: 6.8 }, satOpenMs + 2 * 15 * 60_000 + 60_000
  );
  assert.ok(bchForming, "Saturday 24/7 Crypto BCH SHORT Heater should still trigger when Weekend Crypto-Only is enabled");
  assert.equal(bchForming.market, "BCH");
  assert.equal(bchForming.direction, "SHORT");
  assert.equal(bchForming.emaAgree, 3);
});

test("v38 enforces Sun-Thu only (Weekend OFF), Dec 27-Jan 2 Paper Speed-Rep week -> Jan 3 LIVE, Rule #4 ON, Warm-Start 0.50%, and Pine parity", () => {
  const nowOrig38 = Date.now;
  Date.now = () => Date.parse("2026-12-29T02:20:00Z"); // Mon Dec 28, 2026 18:20 PT (practice week)
  try {
  // 1) v37.2 -> v38 upgrade migrates weekendSignals:false, rule4OppDir:true, warmStart050:true, riskPct:0.50, liveLaunchDateKey:20270103
  //    and blocks stale v37.2 Supabase payloads from reverting v38 config
  const v37User = loadAppWithPreState({
    mode: "LIVE", boPlan: "classic1", acctSize: 10000, riskPct: 0.75, holidayPause: false, weekendSignals: true, rule4OppDir: false,
    boAccountId: "W7EFJ9HLYE65W4VG", accountEpoch: 20270101, freshStartDateKey: 20261226,
    trades: [
      { id: "auto_BCH_20261226", auto: true, decision: "PENDING", mode: "LIVE", market: "BCH", direction: "SHORT", timePt: "2026-12-26 18:00", dateKey: 20261226, entry: 185, fill: 185, stop: 187, target: 181, tpR: 2, emaAgree: 3, outcome: "OPEN" },
      { id: "auto_SILVER_20261228", auto: true, decision: "PENDING", mode: "LIVE", market: "SILVER", direction: "LONG", timePt: "2026-12-28 18:15", dateKey: 20261228, entry: 42.5, fill: 42.5, stop: 41.5, target: 45.0, tpR: 2.5, emaAgree: 3, outcome: "OPEN" },
    ],
  });
  const st = v37User.getState();
  assert.equal(st.boConfigVersion, 38);
  assert.equal(st.weekendSignals, false);
  assert.equal(st.rule4OppDir, true);
  assert.equal(st.warmStart050, true);
  assert.equal(st.riskPct, 0.50);
  assert.equal(st.liveLaunchDateKey, 20270103);
  assert.equal(v37User.elements.get("weekendSignalsChk").checked, false);
  assert.equal(v37User.elements.get("rule4OppDirChk").checked, true);
  assert.equal(v37User.elements.get("warmStartChk").checked, true);

  // Stale un-entered Saturday BCH row is purged automatically when weekendSignals is OFF
  assert.equal(st.trades.some((t) => t.id === "auto_BCH_20261226"), false);

  // Un-entered Mon Dec 28 row is converted automatically to PAPER Holiday Speed-Rep
  const monRow = st.trades.find((t) => t.id === "auto_SILVER_20261228");
  assert.equal(monRow.mode, "PAPER");
  assert.equal(monRow.holidayPaperRep, true);

  // Stale v37.2 cloud sync cannot revert weekendSignals/rule4OppDir/warmStart050/riskPct
  v37User.ctx.__mergeRemoteStateForTest({
    accountEpoch: 20270101,
    updatedAt: Date.now() + 950000,
    weekendSignals: true,
    rule4OppDir: false,
    warmStart050: false,
    riskPct: 0.75,
    trades: [],
  });
  assert.equal(v37User.getState().weekendSignals, false);
  assert.equal(v37User.getState().rule4OppDir, true);
  assert.equal(v37User.getState().warmStart050, true);
  assert.equal(v37User.getState().riskPct, 0.50);

  // 2) Weekend OFF blocks BOTH Stocks/Metals AND Crypto on Saturday 20261226
  const wkBch = v37User.ctx.__evaluateNightly3Plus1ForTest(20261226, null, {
    id: "sat_bch", auto: true, decision: "PENDING", mode: "PAPER", market: "BCH", direction: "SHORT",
    timePt: "2026-12-26 18:00", dateKey: 20261226, entry: 185, fill: 185, stop: 187, target: 181, tpR: 2, emaAgree: 3, outcome: "OPEN",
  });
  assert.equal(wkBch.get("sat_bch").allowed, false);
  assert.equal(wkBch.get("sat_bch").badge, "WEEKEND OFF");

  // Saturday Crypto forming signal returns null when weekendSignals is false
  const satOpenMs = Date.parse("2026-12-27T00:00:00Z"); // Sat Dec 26 17:00 PT
  const bch15 = [], bch1h = [], bch4h = [];
  for (let i = 70; i >= 1; i--) {
    const px = 210 - (70 - i) * 0.2;
    bch15.push([satOpenMs - i * 15 * 60_000, px, px + 0.5, px - 0.5, px - 0.1, 500]);
    bch1h.push([satOpenMs - i * 60 * 60_000, px + 10, px + 11, px + 9, px + 10, 500]);
    bch4h.push([satOpenMs - i * 240 * 60_000, px + 20, px + 21, px + 19, px + 20, 500]);
  }
  bch15.push([satOpenMs + 0 * 15 * 60_000, 195.8, 196.2, 194.8, 195.0, 500]);
  bch15.push([satOpenMs + 1 * 15 * 60_000, 195.0, 195.1, 192.5, 192.8, 500]);
  bch15.push([satOpenMs + 2 * 15 * 60_000, 192.8, 193.2, 191.5, 192.0, 500]);
  const satBchForming = v37User.ctx.__detectFormingSignalForTest(
    "BCH",
    { isCrypto: true, waitCandles: 0, stopCandle: "closer_1700_c1_min06", minStopAtr: 0, useStretch: true, cutoff: 11 },
    bch15, bch1h, bch4h, { domDir: "SHORT", domR: 6.8 }, satOpenMs + 2 * 15 * 60_000 + 60_000
  );
  assert.equal(satBchForming, null, "Saturday Crypto must be silent when Weekend Signals are OFF");

  // 3) Warm-Start 0.50% sizing: <$10,250 uses 0.50% ($50 A / $75 A+ / $67.50 INTC A+ / $37.50 B); >=$10,250 jumps to $100 (1.00%)
  const tierFn = v37User.ctx.__calcAutoTierBaseRiskForTest;
  assert.equal(Number(tierFn(9600, 10000).baseUsd.toFixed(2)), 48.00);
  assert.equal(Number(tierFn(10000, 10000).baseUsd.toFixed(2)), 50.00);
  assert.equal(Number(tierFn(10249, 10000).baseUsd.toFixed(2)), 51.25);
  assert.equal(Number(tierFn(10250, 10000).baseUsd.toFixed(2)), 100.00);

  const boWarm10k = { baseRiskUsd: 50, dailyRoomLeft: 300, maxDdRoomLeft: 600, openCommittedRiskUsd: 0, liveBalance: 10000, maxSafeUsd: 113.52, wildcardUnlocked: true, wildcardReadyThreshold: 150, inFloorRecovery: false, isFloorPaused: false };
  const s1 = { nightOrder: 1, slotMult: 1, priorPendingUsd: 0 };
  const mkG = (market, emaAgree, timePt = "2027-01-05 18:15") => ({ id: `g_${market}`, auto: true, decision: "PENDING", mode: "LIVE", market, direction: "LONG", timePt, dateKey: 20270105, entry: 100, fill: 100, stop: 99, target: 102, tpR: 2, emaAgree, outcome: "OPEN" });
  assert.equal(Number(v37User.ctx.__calcSuggestedTradeRiskForTest(mkG("SILVER", 3), boWarm10k, s1).suggestedUsd.toFixed(2)), 75.00);
  assert.equal(Number(v37User.ctx.__calcSuggestedTradeRiskForTest(mkG("INTC", 3), boWarm10k, s1).suggestedUsd.toFixed(2)), 67.50);
  assert.equal(Number(v37User.ctx.__calcSuggestedTradeRiskForTest(mkG("GOLD", 2), boWarm10k, s1).suggestedUsd.toFixed(2)), 50.00);
  assert.equal(Number(v37User.ctx.__calcSuggestedTradeRiskForTest(mkG("GOLD", 1), boWarm10k, s1).suggestedUsd.toFixed(2)), 37.50);

  // 4) Holiday Paper Speed-Rep Week (Dec 28) vs Auto-LIVE Launch (Jan 3): Fast-Copy badge switches cleanly & PAPER loss never changes LIVE $10k balance
  const nowOrig = Date.now;
  try {
    Date.now = () => Date.parse("2026-12-29T02:20:00Z"); // Mon Dec 28 18:20 PT
    v37User.ctx.document.getElementById("filterMarket").dispatch("change");
    const dec28Fast = v37User.elements.get("fastExecBanner").innerHTML;
    assert.match(dec28Fast, /HOLIDAY PAPER REP \(PAPER · LIVE STARTS JAN 3\)/);

    // Click Entered & log -$50 loss on Mon Dec 28 PAPER rep -> LIVE balance stays $10,000.00
    monRow.outcome = "LOSS";
    monRow.actualNetDollars = -50;
    monRow.decision = "ENTERED";
    v37User.ctx.document.getElementById("filterMarket").dispatch("change");
    assert.match(v37User.elements.get("boDrawdownGrid").innerHTML, /\$10,000\.00/);
  } finally {
    Date.now = nowOrig;
  }

  // On Sun Jan 3, 2027 (20270103), auto signals arrive as LIVE with ⚡ CONFIRMED · FAST-COPY
  } finally {
    Date.now = nowOrig38;
  }
  const jan3App = loadAppWithPreState({
    mode: "LIVE", boPlan: "classic1", acctSize: 10000, riskPct: 0.50, holidayPause: false, boConfigVersion: 38,
    boAccountId: "W7EFJ9HLYE65W4VG", accountEpoch: 20270101, freshStartDateKey: 20261226, liveLaunchDateKey: 20270103,
    trades: [
      { id: "auto_SILVER_20270103", auto: true, decision: "PENDING", mode: "LIVE", market: "SILVER", direction: "LONG", timePt: "2027-01-03 18:15", dateKey: 20270103, entry: 42.5, fill: 42.5, stop: 41.5, target: 45.0, tpR: 2.5, emaAgree: 3, outcome: "OPEN" },
    ],
  });
  const nowOrig2 = Date.now;
  try {
    Date.now = () => Date.parse("2027-01-04T02:20:00Z"); // Sun Jan 3 18:20 PT
    jan3App.ctx.document.getElementById("filterMarket").dispatch("change");
    assert.match(jan3App.elements.get("fastExecBanner").innerHTML, /CONFIRMED · FAST-COPY/);
    assert.equal(/HOLIDAY PAPER REP/.test(jan3App.elements.get("fastExecBanner").innerHTML), false);
  } finally {
    Date.now = nowOrig2;
  }

  // 5) Pine v6 parity check for v38 Rule #4 ON + Weekends OFF + <= 40 feeds
  const rotPine = fs.readFileSync(path.join(ROOT, "pine", "Asian-FVG-Heater-Rotator.pine"), "utf8");
  const ifvgPine = fs.readFileSync(path.join(ROOT, "pine", "Asian-IFVG-2R.pine"), "utf8");
  assert.match(rotPine, /useRule4OppCrypto\s*=\s*input\.bool\(true/);
  assert.match(rotPine, /includeWeekends\s*=\s*input\.bool\(false/);
  assert.match(rotPine, /nightFirstCrDir/);
  assert.match(rotPine, /Top-4 \(v38 3\+1\)/);
  assert.equal((rotPine.match(/request\.security\(/g) || []).length <= 40, true);
  assert.match(ifvgPine, /includeWeekends\s*=\s*input\.bool\(false/);
  assert.match(fs.readFileSync(path.join(ROOT, "index.html"), "utf8"), /id="warmStartChk"/);
});

test("v38.1 deducts auto-closed LIVE chart stop-outs before Net $ is typed, stamps closedTs across 17:30 PT daily reset on 48h runners, and preserves post-snapshot LIVE P&L against static breakout_account.js", () => {
  const nowOrig = Date.now;
  try {
    // Tue Jan 5, 2027 18:45 PT (2027-01-06T01:45:00Z, AFTER Tue 17:30 PT / 00:30 UTC daily reset!)
    Date.now = () => Date.parse("2027-01-06T01:45:00Z");

    // 1) Monday 18:00 PT GOLD 48h runner ($75 locked risk, qty 3.71) auto-closes on Tuesday 18:15 PT candle hitting Stop (3980)
    const appAutoLoss = loadAppWithPreState({
      mode: "LIVE", boPlan: "classic1", acctSize: 10000, riskPct: 0.50, holidayPause: false, boConfigVersion: 38,
      boAccountId: "W7EFJ9HLYE65W4VG", accountEpoch: 20270101, freshStartDateKey: 20261226, liveLaunchDateKey: 20270103,
      lastBreakoutAccountSync: "2026-12-27T04:15:00Z",
      trades: [
        { id: "auto_GOLD_20270104", auto: true, decision: "ENTERED", mode: "LIVE", market: "GOLD", direction: "LONG", timePt: "2027-01-04 18:00", dateKey: 20270104, entry: 4000, fill: 4000, stop: 3980, target: 4050, tpR: 2.5, emaAgree: 3, outcome: "OPEN", lockedAtEnter: true, lockedRiskUsd: 75, lockedQty: "3.7100" },
      ],
    });
    const gTr = appAutoLoss.getState().trades[0];
    const barsTue = [
      { t: Date.parse("2027-01-05T01:00:00Z"), o: 4000, h: 4002, l: 3998, c: 4000 }, // Mon 18:00 PT signal bar
      { t: Date.parse("2027-01-06T01:00:00Z"), o: 3990, h: 3991, l: 3978, c: 3982 }, // Tue 18:00 PT bar closing 18:15 PT hits stop!
    ];
    const closedNow = appAutoLoss.ctx.__evaluateLockedOpenTradeForTest(gTr, barsTue, { cutoff: null });
    assert.equal(closedNow, true);
    assert.equal(gTr.outcome, "LOSS");
    assert.equal(gTr.closedTs, Date.parse("2027-01-06T01:15:00Z")); // Tue 18:15 PT!

    // Reload with the auto-closed trade (NO actualNetDollars typed yet) against REAL disk data/breakout_account.js
    const stAfterAuto = appAutoLoss.getState();
    stAfterAuto.trades[0] = gTr;
    const appPendingLoss = loadAppWithPreState(stAfterAuto);
    assert.equal(appPendingLoss.getState().boBalanceOffset, 0);
    const gHtmlAuto = appPendingLoss.elements.get("boDrawdownGrid").innerHTML;
    assert.equal(/\$10,000\.00/.test(gHtmlAuto), false, "Auto-closed LIVE loss must immediately reduce Live Balance below $10,000");
    assert.match(gHtmlAuto, /\$9,9(?:1\d|2\d)\.\d{2}/);
    assert.match(gHtmlAuto, /Today:\s*-\$(?:7\d|8\d)\.\d{2}/);
    assert.match(gHtmlAuto, /Daily Loss Buffer[\s\S]{0,160}\$2(?:1\d|2\d)\.\d{2} left/);

    // 2) User types -$75.00 actualNetDollars; reload against REAL disk data/breakout_account.js -> boBalanceOffset MUST remain 0 (not +75!)
    stAfterAuto.trades[0].actualNetDollars = -75;
    stAfterAuto.trades[0].userEditedPnl = true;
    const appRealizedLoss = loadAppWithPreState(stAfterAuto);
    assert.equal(appRealizedLoss.getState().boBalanceOffset, 0);
    const gHtmlReal = appRealizedLoss.elements.get("boDrawdownGrid").innerHTML;
    assert.match(gHtmlReal, /\$9,925\.00/);
    assert.match(gHtmlReal, /Daily Loss Buffer[\s\S]{0,160}\$225\.00 left/);
    assert.match(gHtmlReal, /Today:\s*-\$75\.00/);
    assert.match(gHtmlReal, /Max Static Drawdown[\s\S]{0,160}\$525\.00 left/);

    // 3) Unconfirmed chart WIN (actualNetDollars == null) must NOT inflate Live Balance above $10,000 until realized Net $ is entered
    const appPendingWin = loadAppWithPreState({
      mode: "LIVE", boPlan: "classic1", acctSize: 10000, riskPct: 0.50, holidayPause: false, boConfigVersion: 38,
      boAccountId: "W7EFJ9HLYE65W4VG", accountEpoch: 20270101, freshStartDateKey: 20261226, liveLaunchDateKey: 20270103,
      lastBreakoutAccountSync: "2026-12-27T04:15:00Z",
      trades: [
        { id: "auto_SILVER_20270105", auto: true, decision: "ENTERED", mode: "LIVE", market: "SILVER", direction: "LONG", timePt: "2027-01-05 18:00", dateKey: 20270105, closedTs: Date.parse("2027-01-06T01:30:00Z"), entry: 42.5, fill: 42.5, stop: 41.5, target: 45.0, tpR: 2.5, emaAgree: 3, outcome: "WIN", exitPrice: 45.0, lockedAtEnter: true, lockedRiskUsd: 75 },
      ],
    });
    assert.match(appPendingWin.elements.get("boDrawdownGrid").innerHTML, /\$10,000\.00/);
    const stWinReal = appPendingWin.getState();
    stWinReal.trades[0].actualNetDollars = 150;
    stWinReal.trades[0].userEditedPnl = true;
    const appRealizedWin = loadAppWithPreState(stWinReal);
    assert.equal(appRealizedWin.getState().boBalanceOffset, 0);
    assert.match(appRealizedWin.elements.get("boDrawdownGrid").innerHTML, /\$10,150\.00/);
  } finally {
    Date.now = nowOrig;
  }
});

test("v38.2 eliminates cold-boot radar race, blocks out-of-roster Wildcard #4, sweeps stale auto_INTC_20261227, and blocks cloud resurrection", async () => {
  const nowOrig = Date.now;
  try {
    // Sun Dec 27, 2026 20:30 PT (2026-12-28T03:30:00Z)
    Date.now = () => Date.parse("2026-12-28T03:30:00Z");

    const MIN15 = 15 * 60_000;
    const buildBars = (winDays, loseDays, openDec27 = true) => {
      const byT = new Map();
      const baseStart = Date.parse("2026-12-10T00:00:00Z");
      for (let i = 0; i < 240; i++) {
        const t = baseStart + i * MIN15;
        byT.set(t, { t, o: 100, h: 100.1, l: 99.9, c: 100, v: 10 });
      }
      const addSession = (utc00Str, mode) => {
        const t1700 = Date.parse(utc00Str); // 17:00 PT (UTC-7)
        for (let k = -20; k < 0; k++) {
          const tk = t1700 + k * MIN15;
          if (!byT.has(tk)) byT.set(tk, { t: tk, o: 100, h: 100.1, l: 99.9, c: 100, v: 10 });
        }
        byT.set(t1700 + 0 * MIN15, { t: t1700 + 0 * MIN15, o: 100.0, h: 100.1, l: 99.95, c: 100.0, v: 10 });
        byT.set(t1700 + 1 * MIN15, { t: t1700 + 1 * MIN15, o: 100.0, h: 100.1, l: 99.8,  c: 100.05, v: 10 });
        byT.set(t1700 + 2 * MIN15, { t: t1700 + 2 * MIN15, o: 100.05, h: 100.5, l: 100.05, c: 100.45, v: 10 });
        byT.set(t1700 + 3 * MIN15, { t: t1700 + 3 * MIN15, o: 100.45, h: 100.6, l: 100.25, c: 100.5, v: 10 });
        if (mode === "WIN") {
          byT.set(t1700 + 4 * MIN15, { t: t1700 + 4 * MIN15, o: 100.5, h: 103.5, l: 100.4, c: 103.2, v: 10 });
        } else if (mode === "LOSS") {
          byT.set(t1700 + 4 * MIN15, { t: t1700 + 4 * MIN15, o: 100.5, h: 100.6, l: 99.5, c: 99.6, v: 10 });
        } else {
          byT.set(t1700 + 4 * MIN15, { t: t1700 + 4 * MIN15, o: 100.5, h: 100.55, l: 100.4, c: 100.48, v: 10 });
        }
      };
      for (const d of winDays) addSession(d, "WIN");
      for (const d of loseDays) addSession(d, "LOSS");
      if (openDec27) addSession("2026-12-28T00:00:00Z", "OPEN");
      return [...byT.values()].sort((a, b) => a.t - b.t);
    };

    const barsByCoin = {
      "xyz:SILVER": buildBars(["2026-12-16T01:00:00Z", "2026-12-17T01:00:00Z", "2026-12-18T01:00:00Z", "2026-12-21T01:00:00Z", "2026-12-22T01:00:00Z", "2026-12-23T01:00:00Z"], []).concat([
        { t: Date.parse("2026-12-28T01:00:00Z"), o: 100.0, h: 100.1, l: 99.95, c: 100.0, v: 10 },
        { t: Date.parse("2026-12-28T01:15:00Z"), o: 100.0, h: 100.1, l: 99.8,  c: 100.05, v: 10 },
        { t: Date.parse("2026-12-28T01:30:00Z"), o: 100.05, h: 100.5, l: 100.05, c: 100.45, v: 10 },
        { t: Date.parse("2026-12-28T01:45:00Z"), o: 100.45, h: 100.6, l: 100.25, c: 100.5, v: 10 },
        { t: Date.parse("2026-12-28T02:00:00Z"), o: 100.5, h: 100.55, l: 100.4, c: 100.48, v: 10 },
      ]),
      "xyz:NBIS":   buildBars(["2026-12-16T00:00:00Z", "2026-12-17T00:00:00Z", "2026-12-18T00:00:00Z", "2026-12-21T00:00:00Z", "2026-12-22T00:00:00Z", "2026-12-23T00:00:00Z"], []),
      "xyz:INTC":   buildBars(["2026-12-16T00:00:00Z", "2026-12-17T00:00:00Z"], ["2026-12-21T00:00:00Z", "2026-12-22T00:00:00Z", "2026-12-23T00:00:00Z", "2026-12-24T00:00:00Z"]),
    };

    const fetchLog = [];
    const customFetch = async (url, opts) => {
      if (String(url).includes("api.hyperliquid.xyz")) {
        const payload = JSON.parse(String(opts?.body || "{}"));
        const req = payload?.req || {};
        const stepMs = req.interval === "15m" ? MIN15 : (req.interval === "1h" ? 60 * 60_000 : 240 * 60_000);
        const barsBack = Math.round((Number(req.endTime || 0) - Number(req.startTime || 0)) / stepMs);
        fetchLog.push({ coin: req.coin, interval: req.interval, barsBack });
        if (barsByCoin[req.coin] && req.interval === "15m") {
          return { ok: true, status: 200, json: async () => barsByCoin[req.coin] };
        }
        return { ok: true, status: 200, json: async () => [] };
      }
      return { ok: false, status: 503, json: async () => [] };
    };

    const pollutedDec27 = {
      mode: "LIVE", boPlan: "classic1", acctSize: 10000, riskPct: 0.50, holidayPause: false, boConfigVersion: 38,
      boAccountId: "W7EFJ9HLYE65W4VG", accountEpoch: 20270101, freshStartDateKey: 20261226, liveLaunchDateKey: 20270103,
      trades: [
        { id: "auto_INTC_20261227", auto: true, decision: "PENDING", mode: "PAPER", market: "INTC", direction: "LONG", timePt: "2026-12-27 17:45", dateKey: 20261227, entry: 100.5, fill: 100.5, stop: 99.8, target: 101.9, tpR: 2, emaAgree: 3, outcome: "OPEN" },
        { id: "auto_NBIS_20261227", auto: true, decision: "PENDING", mode: "PAPER", market: "NBIS", direction: "LONG", timePt: "2026-12-27 17:45", dateKey: 20261227, entry: 100.5, fill: 100.5, stop: 99.8, target: 101.9, tpR: 2, emaAgree: 3, outcome: "OPEN" },
      ],
    };

    // Cold boot: NO asian_ifvg_live_radar_v2 in localStorage
    const coldApp = loadAppWithPreState(pollutedDec27, null, null, customFetch);
    for (let i = 0; i < 40; i++) await new Promise((r) => setTimeout(r, 10));

    // 1) All ~600-bar autoSyncLive requests ran AFTER the ~4800-bar radar scan finished, and autoSyncLive NEVER scanned benched xyz:INTC
    const lastRadarIdx = fetchLog.reduce((mx, x, idx) => (x.barsBack >= 4000 ? idx : mx), -1);
    const firstSyncIdx = fetchLog.findIndex((x) => x.barsBack > 0 && x.barsBack <= 650);
    assert.ok(lastRadarIdx >= 0, "Radar 4800-bar scan must execute on cold boot");
    assert.ok(firstSyncIdx > lastRadarIdx, `autoSyncLive (idx ${firstSyncIdx}) ran before radar scan finished (idx ${lastRadarIdx})`);
    assert.equal(fetchLog.some((x) => x.coin === "xyz:INTC" && x.barsBack <= 650), false, "autoSyncLive must NEVER request 600-bar candles for benched INTC");

    // 2) Tonight's Top-4 includes SILVER + NBIS and excludes INTC
    const lineupHtml = coldApp.elements.get("tonightLineupStrip").innerHTML;
    assert.match(lineupHtml, /SILVER/);
    assert.match(lineupHtml, /NBIS/);
    assert.equal(/INTC/.test(lineupHtml), false);

    // 3) Polluted auto_INTC_20261227 was automatically swept to SKIPPED and removed from Fast-Copy banner
    const intcRow = coldApp.getState().trades.find((t) => t.id === "auto_INTC_20261227");
    assert.equal(intcRow.decision, "SKIPPED");
    assert.equal(intcRow.outcome, "SKIPPED");
    assert.match(intcRow.notes, /outside Tonight's Top-4/);
    const fastHtml = coldApp.elements.get("fastExecBanner").innerHTML;
    assert.equal(/auto_INTC_20261227/.test(fastHtml), false);
    assert.match(fastHtml, /auto_NBIS_20261227/);

    // 4) evaluateNightly3Plus1 hard-blocks any out-of-roster auto PENDING candidate with NOT IN TOP-4 (never WILDCARD #4)
    const candMap = coldApp.ctx.__evaluateNightly3Plus1ForTest(20261227, null, {
      id: "cand_intc_extra", auto: true, decision: "PENDING", mode: "PAPER", market: "INTC", direction: "LONG",
      timePt: "2026-12-27 18:15", dateKey: 20261227, entry: 100.5, fill: 100.5, stop: 99.8, target: 101.9, tpR: 2, emaAgree: 3, outcome: "OPEN",
    });
    assert.equal(candMap.get("cand_intc_extra").allowed, false);
    assert.equal(candMap.get("cand_intc_extra").badge, "NOT IN TOP-4");

    // 5) Remote cloud resurrection of PENDING auto_INTC_20261227 is immediately swept back to SKIPPED, while an ENTERED trade stays protected
    coldApp.ctx.__mergeRemoteStateForTest({
      accountEpoch: 20270101,
      updatedAt: Date.now() + 50000,
      trades: [
        { id: "auto_INTC_20261227", auto: true, decision: "PENDING", mode: "PAPER", market: "INTC", direction: "LONG", timePt: "2026-12-27 17:45", dateKey: 20261227, entry: 100.5, fill: 100.5, stop: 99.8, target: 101.9, tpR: 2, emaAgree: 3, outcome: "OPEN", rowUpdatedAt: Date.now() + 50000 },
        { id: "auto_CRWV_20261227", auto: true, decision: "ENTERED", mode: "LIVE", market: "CRWV", direction: "LONG", timePt: "2026-12-27 17:45", dateKey: 20261227, entry: 50, fill: 50, stop: 49, target: 52, tpR: 2, emaAgree: 3, outcome: "OPEN", rowUpdatedAt: Date.now() + 50000 },
      ],
    });
    assert.equal(coldApp.getState().trades.find((t) => t.id === "auto_INTC_20261227").decision, "SKIPPED");
    assert.equal(coldApp.getState().trades.find((t) => t.id === "auto_CRWV_20261227").decision, "ENTERED");
  } finally {
    Date.now = nowOrig;
  }
});

test("v38.3 draws non-repainting 24h Sweep High/Low lines and wick markers on Asian-IFVG-2R.pine", () => {
  const ifvgPine = fs.readFileSync(path.join(ROOT, "pine", "Asian-IFVG-2R.pine"), "utf8");
  assert.match(ifvgPine, /showSweepLevels/);
  assert.match(ifvgPine, /sweepDisplayScope/);
  assert.match(ifvgPine, /24h High \(Short Sweep -> A\+\)/);
  assert.match(ifvgPine, /24h Low \(Long Sweep -> A\+\)/);
  assert.match(ifvgPine, /24h Sweep Lvls/);
  assert.match(ifvgPine, /plot\.style_steplinebr/);
  assert.match(ifvgPine, /table\.new\(position\.top_right, 2, 13/);
});

test("v39 locks GOLD & SILVER to US Market Clock (6-10p BC winter / 5-9p BC summer), keeps Stocks/Crypto 5-9p BC, and puts [TICKER] first in TradingView alerts", () => {
  // 1) Real Sun Dec 27, 2026 xyz:GOLD paper test skips pre-session 17:00 BC LONG and triggers 18:45 BC (17:45 LA) SHORT @ 3619.40
  const lgPath = path.join(ROOT, "data", "xyz_gold_live_dec2026_15m.json");
  if (fs.existsSync(lgPath)) {
    const lg = JSON.parse(fs.readFileSync(lgPath, "utf8"));
    const simG = Engine.runAsianFvgSimulation(lg.bars15m, lg.bars1h, lg.bars4h, {
      marketKey: "GOLD", isCrypto: false, tpR: 2.0, minGapAtr: 0.30, maxStopAtr: 4.0,
      minStopAtr: 1.2, waitCandles: 1, stopCandle: "further_1715_c1", round2Decimals: true,
      useTightStretch: true, morningCutoffHour: null, feeRatePerSide: 0.0002, swapRatePer4h: 0.000055,
    });
    const dec27 = simG.signals.find((s) => s.dateKey === 20261227);
    assert.ok(dec27, "Expected Dec 27 GOLD signal under US clock");
    assert.equal(dec27.direction, "SHORT");
    assert.equal(dec27.entry, 3619.4);
    assert.equal(dec27.stop, 3641);
    assert.equal(dec27.timePt, "2026-12-27 18:45");
    assert.equal(dec27.sessionTime, "2026-12-27 17:45");
  }

  // 2) Winter (Jan 5 2027) vs Summer (Jul 15 2027) session + grade + cutoff parity
  // Winter 18:00 BC = 17:00 LA -> GOLD/SILVER IN session, 19:30 BC = 18:30 LA -> Prime (not Plain C), 20:30 BC = 19:30 LA -> Late C
  const jan1800Bc = Date.parse("2027-01-06T01:00:00Z"); // 2027-01-05 18:00 BC = 17:00 LA
  assert.equal(Engine.isMarketInAsianSession(jan1800Bc, "GOLD", false), true);
  assert.equal(Engine.isMarketInAsianSession(jan1800Bc - 3600_000, "GOLD", false), false); // 17:00 BC = 16:00 LA (outside Metals)
  assert.equal(Engine.isMarketInAsianSession(jan1800Bc - 3600_000, "INTC", false), true);  // 17:00 BC (inside Stocks)
  assert.equal(Engine.gradeAsianFvgSignal("2027-01-05 19:30", null, 3, "GOLD", false).grade, "A+");
  assert.equal(Engine.gradeAsianFvgSignal("2027-01-05 20:30", null, 3, "GOLD", false).grade, "C");
  assert.equal(Engine.gradeAsianFvgSignal("2027-01-05 19:30", null, 3, "CRWV", false).grade, "C");

  // Summer Jul 15 2027: BC == LA (PDT UTC-7), so 19:30 BC == 19:30 LA -> GOLD & CRWV both Late C
  assert.equal(Engine.gradeAsianFvgSignal("2027-07-15 19:30", null, 3, "GOLD", false).grade, "C");
  assert.equal(Engine.gradeAsianFvgSignal("2027-07-15 19:30", null, 3, "CRWV", false).grade, "C");

  // SILVER winter morning cutoff = 11:00 LA = 12:00 BC (not 11:00 BC)
  const janSigBarTs = Date.parse("2027-01-06T01:45:00Z"); // Tue Jan 5 18:45 BC (17:45 LA)
  const janBarsSil = [
    { t: janSigBarTs, o: 42.0, h: 42.2, l: 41.8, c: 42.0 },
    { t: Date.parse("2027-01-06T18:00:00Z"), o: 42.3, h: 42.4, l: 42.1, c: 42.35 }, // Wed 11:00 BC (10:00 LA) -> stays OPEN!
    { t: Date.parse("2027-01-06T18:45:00Z"), o: 42.35, h: 42.45, l: 42.2, c: 42.4 }, // Wed 11:45 BC -> 12:00 BC (11:00 LA) close!
  ];
  const silTr = { market: "SILVER", direction: "LONG", timePt: "2027-01-05 18:45", dateKey: 20270105, entry: 42.0, fill: 42.0, stop: 41.0, target: 44.5, outcome: "OPEN" };
  const appCut = loadAppWithPreState({ mode: "LIVE", trades: [] });
  assert.equal(appCut.ctx.__evaluateLockedOpenTradeForTest({ ...silTr }, janBarsSil.slice(0, 2), { cutoff: 11 }), false);
  assert.equal(appCut.ctx.__evaluateLockedOpenTradeForTest(silTr, janBarsSil, { cutoff: 11 }), true);
  assert.equal(silTr.outcome, "TIME_6AM");
  assert.equal(silTr.closedTs, Date.parse("2027-01-06T19:00:00Z")); // 12:00 BC = 11:00 LA!

  // 3) migratedMetalsUsClock_v39 purges stale un-entered post-Nov-1 auto GOLD/SILVER rows, preserves ENTERED, and blocks stale cloud restore
  const migApp = loadAppWithPreState({
    mode: "LIVE", boPlan: "classic1", acctSize: 10000, holidayPause: false, boConfigVersion: 38,
    accountEpoch: 20270101, boAccountId: "W7EFJ9HLYE65W4VG", freshStartDateKey: 20261226,
    trades: [
      { id: "auto_GOLD_20261227", auto: true, decision: "PENDING", mode: "PAPER", market: "GOLD", direction: "LONG", timePt: "2026-12-27 18:00", dateKey: 20261227, entry: 3641, fill: 3641, stop: 3620.4, target: 3682.2, outcome: "OPEN" },
      { id: "auto_SILVER_20261221", auto: true, decision: "ENTERED", mode: "LIVE", market: "SILVER", direction: "SHORT", timePt: "2026-12-21 18:49", dateKey: 20261221, boMergedId: "XTKD52J", entry: 42.1, fill: 42.1, stop: 42.5, target: 41.3, outcome: "WIN" },
    ],
  });
  assert.equal(migApp.getState().migratedMetalsUsClock_v39, true);
  assert.equal(migApp.getState().trades.some((t) => t.id === "auto_GOLD_20261227"), false);
  assert.equal(migApp.getState().trades.some((t) => t.id === "auto_SILVER_20261221"), true);
  migApp.ctx.__mergeRemoteStateForTest({
    accountEpoch: 20270101, boConfigVersion: 38, updatedAt: Date.now() + 900000,
    trades: [
      { id: "auto_SILVER_20261228", auto: true, decision: "PENDING", mode: "PAPER", market: "SILVER", direction: "LONG", timePt: "2026-12-28 18:00", dateKey: 20261228, entry: 42, fill: 42, stop: 41, target: 44, outcome: "OPEN" },
    ],
  });
  assert.equal(migApp.getState().trades.some((t) => t.id === "auto_SILVER_20261228"), false);

  // 4) parseTradingViewAlert & Pine v6 ticker-first alerts + metalsTzInput parity
  const pNbis = Engine.parseTradingViewAlert("🚨 [NBIS] LONG — CONFIRMED (Top-4 · Roster #4)\n[Grade A+ | 1.5x]\nEntry 94.10  Stop 92.80  Target 97.35 (2.5R) · Gap 0.45 ATR");
  assert.equal(pNbis.market, "NBIS");
  assert.equal(pNbis.stage, "CONFIRMED");
  assert.equal(pNbis.direction, "LONG");
  assert.equal(pNbis.grade, "A+");
  const pBch = Engine.parseTradingViewAlert("⏳ [BCH] SHORT — EARLY WARNING (UNCONFIRMED · Top-3)\n[Grade A | 1x] (Heater +6.8R) · Wait for 15m close\nEst. Entry 185.40  Stop 187.40  Target 180.40 (2.5R)");
  assert.equal(pBch.market, "BCH");
  assert.equal(pBch.stage, "UNCONFIRMED");
  assert.equal(pBch.direction, "SHORT");
  const pCrwv = Engine.parseTradingViewAlert("⏰ [CRWV] SHORT — TIME EXIT (11:00)\nClose trade now at 54.10 (+1.12R)");
  assert.equal(pCrwv.market, "CRWV");
  assert.equal(pCrwv.stage, "TIME_EXIT");
  assert.equal(pCrwv.exitPrice, 54.1);

  const rotPine = fs.readFileSync(path.join(ROOT, "pine", "Asian-FVG-Heater-Rotator.pine"), "utf8");
  const ifvgPine = fs.readFileSync(path.join(ROOT, "pine", "Asian-IFVG-2R.pine"), "utf8");
  assert.match(rotPine, /metalsTzInput\s*=\s*input\.string\("America\/Los_Angeles"/);
  assert.match(rotPine, /"🚨 \[\{2\}\] \{1\} — CONFIRMED/);
  assert.match(rotPine, /"⏳ \[\{2\}\] \{1\} — EARLY WARNING/);
  assert.match(rotPine, /"⏰ \[\{2\}\] \{1\} — TIME EXIT/);
  assert.equal((rotPine.match(/request\.security\(/g) || []).length <= 40, true);
  assert.match(ifvgPine, /metalsTzInput\s*=\s*input\.string\("America\/Los_Angeles"/);
  assert.match(ifvgPine, /"🚨 \[\{1\}\] \{0\} — CONFIRMED/);
  assert.match(ifvgPine, /"⏳ \[\{1\}\] \{0\} — EARLY WARNING/);
  assert.match(ifvgPine, /"⏰ \[\{2\}\] \{1\} — TIME EXIT/);
});

test("v39.1 Sunday Jan 3 clean-launch cutover, Silver winter 12PM BC cutoff badge, and Tab 2 US-clock scanner parity", async () => {
  const nowOrig = Date.now;

  const bootWithStatsFilter = (preStateObj, customFetch = null) => {
    const storageMap = new Map();
    if (preStateObj) storageMap.set("asian_ifvg_journal_v1", JSON.stringify(preStateObj));
    const elements = new Map();
    const getEl = (id) => {
      if (!elements.has(id)) {
        const el = makeEl(id);
        if (id === "filterMarket" || id === "historyFilterMarket" || id === "skippedFilterMarket" || id === "radarGroupFilter") el.value = "ALL";
        if (id === "radarTierFilter") el.value = "RELEVANT";
        if (id === "auditMarketSelect") el.value = "INTC";
        elements.set(id, el);
      }
      return elements.get(id);
    };
    const statsBtns = ["ALL", "PAPER", "LIVE"].map((f) => {
      const b = makeEl(`stats_${f}`);
      b.dataset = { f };
      return b;
    });
    const docListeners = new Map();
    const doc = {
      getElementById: getEl,
      querySelectorAll: (sel) => (sel === "#statsFilter button" ? statsBtns : []),
      querySelector: () => null,
      createElement: () => makeEl(),
      execCommand: () => true,
      body: makeEl("body"),
      visibilityState: "visible",
      addEventListener: (ev, fn) => {
        if (!docListeners.has(ev)) docListeners.set(ev, []);
        docListeners.get(ev).push(fn);
      },
      dispatch: (ev) => {
        for (const fn of docListeners.get(ev) || []) fn();
      },
    };
    const ctx = {
      console, Date, Math, Number, String, Boolean, Array, Object, Map, Set, JSON, Intl, RegExp, Error, Promise,
      setTimeout: () => 1, setInterval: () => 1, clearTimeout: () => {},
      document: doc,
      localStorage: {
        getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
        setItem: (k, v) => storageMap.set(k, String(v)),
        removeItem: (k) => storageMap.delete(k),
      },
      window: null,
      history: { replaceState: () => {} },
      location: { protocol: "file:", origin: "", pathname: "/index.html", hash: "" },
      navigator: { clipboard: { writeText: async () => {} } },
      fetch: customFetch || (async () => ({ ok: false, status: 503, json: async () => [] })),
    };
    ctx.window = ctx;
    ctx.globalThis = ctx;
    vm.createContext(ctx);
    for (const rel of ["engine.js", "data/backtest_results.js", "data/heater_radar.js", "data/earnings_calendar.js", "data/breakout_account.js", "app.js"]) {
      vm.runInContext(fs.readFileSync(path.join(ROOT, rel), "utf8"), ctx, { filename: rel });
    }
    return { ctx, elements, statsBtns, getState: () => JSON.parse(storageMap.get("asian_ifvg_journal_v1")) };
  };

  const makePreLaunchState = () => ({
    mode: "PAPER",
    boPlan: "classic1",
    boConfigVersion: 38,
    migratedMetalsUsClock_v39: true,
    acctSize: 10000,
    accountEpoch: 20270101,
    boAccountId: "W7EFJ9HLYE65W4VG",
    freshStartDateKey: 20261226,
    liveLaunchDateKey: 20270103,
    riskPct: 0.5,
    feePct: 0.02,
    weekendSignals: false,
    holidayPause: false,
    rule4OppDir: true,
    earningsGuard: true,
    trades: [
      {
        id: "auto_SILVER_20261229",
        auto: true,
        decision: "ENTERED",
        mode: "PAPER",
        holidayPaperRep: true,
        market: "SILVER",
        direction: "LONG",
        timePt: "2026-12-29 18:45",
        dateKey: 20261229,
        entry: 72.0, fill: 72.0, stop: 71.0, target: 74.2, tpR: 2.2,
        emaAgree: 3, grade: "A+", riskMult: 1.5,
        outcome: "WIN", exitPrice: 74.2,
        acctSize: 10000, riskPct: 0.5, feePct: 0.02, boQty: 75, riskDollarsBeforeFees: 75,
      },
      {
        id: "auto_GOLD_20261231",
        auto: true,
        decision: "PENDING",
        mode: "PAPER",
        holidayPaperRep: true,
        market: "GOLD",
        direction: "SHORT",
        timePt: "2026-12-31 19:00",
        dateKey: 20261231,
        entry: 4350.0, fill: 4350.0, stop: 4370.0, target: 4305.0, tpR: 2.25,
        emaAgree: 2, grade: "A", riskMult: 1.0,
        outcome: "OPEN",
        acctSize: 10000, riskPct: 0.5, feePct: 0.02,
      },
      {
        id: "practice_drill_card",
        practiceDrill: true,
        dateKey: 20261230,
        timePt: "2026-12-30 18:45",
        market: "SILVER",
        direction: "LONG",
        mode: "PAPER",
        decision: "PENDING",
        entry: 71.5, fill: 71.5, stop: 70.5, target: 73.8, tpR: 2.3,
        emaAgree: 3, grade: "A+", riskMult: 1.5,
        outcome: "OPEN",
        acctSize: 10000, riskPct: 0.5, feePct: 0.02,
      },
    ],
  });

  try {
    // 1) Before launch: Sat Jan 2, 2027 19:00 BC (2027-01-03T02:00:00Z) keeps practice week intact
    Date.now = () => Date.parse("2027-01-03T02:00:00Z");
    const jan2 = bootWithStatsFilter(makePreLaunchState());
    assert.equal(jan2.getState().mode, "PAPER");
    assert.equal(Boolean(jan2.getState().migratedJan3LiveLaunch_v40), false);
    assert.match(jan2.elements.get("fastExecBanner").innerHTML, /auto_GOLD_20261231/);
    assert.match(jan2.elements.get("fastExecBanner").innerHTML, /practice_drill_card/);
    assert.match(jan2.elements.get("kpiGrid").innerHTML, /Closed Trades<\/div><div class="k-val">1</);

    // 2) Launch night: Sun Jan 3, 2027 19:01 BC (2027-01-04T02:01:00Z)
    Date.now = () => Date.parse("2027-01-04T02:01:00Z");
    const jan3 = bootWithStatsFilter(makePreLaunchState());
    const st3 = jan3.getState();
    assert.equal(st3.mode, "LIVE");
    assert.equal(st3.migratedJan3LiveLaunch_v40, true);
    assert.equal(st3.trades.some((t) => t.id === "practice_drill_card"), false);
    const goldDec31 = st3.trades.find((t) => t.id === "auto_GOLD_20261231");
    assert.equal(goldDec31.decision, "SKIPPED");
    assert.equal(goldDec31.outcome, "SKIPPED");
    assert.equal(jan3.elements.get("fastExecBanner").hidden, true);
    assert.equal(jan3.elements.get("tradeLogBody").innerHTML.includes("auto_GOLD_20261231"), false);
    assert.match(jan3.elements.get("historyLogBody").innerHTML, /auto_SILVER_20261229/);
    // Excluded from default ALL stats on launch night
    assert.match(jan3.elements.get("kpiGrid").innerHTML, /Closed Trades<\/div><div class="k-val">0</);
    // Reappears when user clicks PAPER filter
    jan3.statsBtns.find((b) => b.dataset.f === "PAPER").dispatch("click");
    assert.match(jan3.elements.get("kpiGrid").innerHTML, /Closed Trades<\/div><div class="k-val">1</);
    // Back to LIVE filter -> 0
    jan3.statsBtns.find((b) => b.dataset.f === "LIVE").dispatch("click");
    assert.match(jan3.elements.get("kpiGrid").innerHTML, /Closed Trades<\/div><div class="k-val">0</);

    // Stale cloud payload cannot revert mode to PAPER or resurrect pre-Jan-3 drill/PENDING clutter
    jan3.ctx.__mergeRemoteStateForTest({
      accountEpoch: 20270101,
      boConfigVersion: 38,
      mode: "PAPER",
      updatedAt: Date.now() + 999999,
      trades: [
        { id: "practice_drill_card", practiceDrill: true, dateKey: 20261230, timePt: "2026-12-30 18:45", market: "SILVER", direction: "LONG", mode: "PAPER", decision: "PENDING", outcome: "OPEN", entry: 71.5, stop: 70.5, target: 73.8, rowUpdatedAt: Date.now() + 999999 },
        { id: "auto_GOLD_20261231", auto: true, holidayPaperRep: true, dateKey: 20261231, timePt: "2026-12-31 19:00", market: "GOLD", direction: "SHORT", mode: "PAPER", decision: "PENDING", outcome: "OPEN", entry: 4350, stop: 4370, target: 4305, rowUpdatedAt: Date.now() + 999999 },
      ],
    });
    assert.equal(jan3.getState().mode, "LIVE");
    assert.equal(jan3.getState().trades.some((t) => t.id === "practice_drill_card"), false);
    assert.equal(jan3.getState().trades.find((t) => t.id === "auto_GOLD_20261231").decision, "SKIPPED");

    // Clicking Practice Card on Jan 3 spawns a fresh Jan 3 drill card without touching $10,000 live balance
    jan3.elements.get("practiceDrillBtn").dispatch("click");
    const freshPrac = jan3.getState().trades.find((t) => t.practiceDrill);
    assert.ok(freshPrac);
    assert.equal(freshPrac.dateKey, 20270103);
    assert.equal(freshPrac.mode, "PAPER");
    assert.match(jan3.elements.get("boDrawdownGrid").innerHTML, /\$10,000\.00/);

    // 3) SILVER winter vs summer morning cutoff badge parity
    const badgeApp = bootWithStatsFilter({
      mode: "LIVE", boPlan: "classic1", boConfigVersion: 38, migratedMetalsUsClock_v39: true,
      migratedJan3LiveLaunch_v40: true, accountEpoch: 20270101, boAccountId: "W7EFJ9HLYE65W4VG",
      freshStartDateKey: 20261226, liveLaunchDateKey: 20270103, acctSize: 10000, riskPct: 0.5,
      trades: [
        { id: "sil_winter", decision: "ENTERED", mode: "LIVE", market: "SILVER", direction: "LONG", timePt: "2027-01-05 18:45", dateKey: 20270105, entry: 42, fill: 42, stop: 41, target: 44.5, outcome: "TIME_6AM", exitPrice: 42.4, closedTs: Date.parse("2027-01-06T19:00:00Z") },
        { id: "crwv_winter", decision: "ENTERED", mode: "LIVE", market: "CRWV", direction: "LONG", timePt: "2027-01-05 18:00", dateKey: 20270105, entry: 50, fill: 50, stop: 49, target: 52, outcome: "TIME_6AM", exitPrice: 50.5, closedTs: Date.parse("2027-01-06T18:00:00Z") },
        { id: "sil_summer", decision: "ENTERED", mode: "LIVE", market: "SILVER", direction: "LONG", timePt: "2027-07-15 17:45", dateKey: 20270715, entry: 42, fill: 42, stop: 41, target: 44.5, outcome: "TIME_6AM", exitPrice: 42.3, closedTs: Date.parse("2027-07-16T18:00:00Z") },
      ],
    });
    const histAll = badgeApp.elements.get("historyLogBody").innerHTML;
    assert.match(histAll, /sil_winter[\s\S]{0,1200}TIME_12PM_BC \(11AM US\)/);
    assert.match(histAll, /crwv_winter[\s\S]{0,1200}TIME_11AM/);
    assert.match(histAll, /sil_summer[\s\S]{0,1200}TIME_11AM/);

    // 4) Tab 2 refreshScanner uses US Metals Clock (18:00-22:00 BC winter), applies 24h sweep, and hides unswept Plain C
    Date.now = () => Date.parse("2027-01-06T01:30:00Z"); // Tue Jan 5, 2027 18:30 BC (17:30 LA -> inside Metals US session)
    const MIN15 = 15 * 60_000;
    const goldBars = [];
    const baseT = Date.parse("2027-01-04T00:00:00Z");
    for (let k = 0; k < 200; k++) {
      const t = baseT + k * MIN15;
      if (t > Date.now()) break;
      let o = 4000, h = 4002, l = 3998, c = 4000;
      // 2027-01-05 17:00 LA (2027-01-06T01:00:00Z) = 18:00 BC sweeps prior 24h low (3998 -> 3994)
      if (t === Date.parse("2027-01-06T01:00:00Z")) { o = 4000; h = 4001; l = 3994; c = 3999; }
      if (t === Date.parse("2027-01-06T01:15:00Z")) { o = 3999; h = 4000; l = 3997; c = 4000; }
      if (t === Date.parse("2027-01-06T01:30:00Z")) { o = 4000; h = 4006; l = 3999; c = 4005; }
      // Late unswept Plain C bar on Jan 4 (19:30 LA = 2027-01-05T03:30:00Z)
      if (t === Date.parse("2027-01-05T01:00:00Z")) { o = 4000; h = 4001; l = 3999; c = 4000; }
      if (t === Date.parse("2027-01-05T03:00:00Z")) { o = 4000; h = 4001; l = 3999; c = 4000; }
      if (t === Date.parse("2027-01-05T03:15:00Z")) { o = 4000; h = 4007; l = 4000; c = 4006; }
      if (t === Date.parse("2027-01-05T03:30:00Z")) { o = 4006; h = 4009; l = 4004; c = 4008; }
      goldBars.push({ t, o, h, l, c, v: 50 });
    }
    const scanCalls = [];
    const scanFetch = async (url, opts) => {
      if (String(url).includes("api.hyperliquid.xyz")) {
        const body = JSON.parse(String(opts?.body || "{}"));
        scanCalls.push(body?.req?.coin || "");
        if (body?.req?.interval === "15m" && (body?.req?.coin === "xyz:GOLD" || body?.req?.coin === "xyz:SILVER")) {
          return { ok: true, status: 200, json: async () => goldBars };
        }
        return { ok: true, status: 200, json: async () => [] };
      }
      return { ok: false, status: 503, json: async () => [] };
    };
    const scanApp = bootWithStatsFilter({
      mode: "LIVE", boPlan: "classic1", boConfigVersion: 38, migratedMetalsUsClock_v39: true,
      migratedJan3LiveLaunch_v40: true, accountEpoch: 20270101, boAccountId: "W7EFJ9HLYE65W4VG",
      freshStartDateKey: 20261226, liveLaunchDateKey: 20270103, acctSize: 10000, riskPct: 0.5,
      skipPlainC: true, metalSweepBoost: true, trades: [],
    }, scanFetch);
    scanApp.elements.get("refreshScanBtn").dispatch("click");
    for (let i = 0; i < 25; i++) await new Promise((r) => setTimeout(r, 5));
    const gridHtml = scanApp.elements.get("scannerGrid").innerHTML;
    assert.match(gridHtml, /IN SESSION \(US 17:00–21:00 \(18:00–22:00 BC\)\)/);
    assert.match(gridHtml, /11am US \(12pm BC winter\) Exit/);
    assert.equal(gridHtml.includes("01-04 20:30"), false);

    // 5) Phone-unlock visibilitychange immediately triggers clock update, cloud pull, and live candle sync
    const callsBeforeWake = scanCalls.length;
    const origVis = scanApp.ctx.document.visibilityState;
    scanApp.ctx.document.visibilityState = "visible";
    scanApp.ctx.document.dispatch("visibilitychange");
    for (let i = 0; i < 25; i++) await new Promise((r) => setTimeout(r, 5));
    assert.ok(scanCalls.length > callsBeforeWake, "Expected visibilitychange wake to trigger immediate live candle sync");
    assert.ok(scanApp.elements.get("ptClock").textContent.length > 0, "Expected visibilitychange wake to refresh clock");
    scanApp.ctx.document.visibilityState = origVis;
  } finally {
    Date.now = nowOrig;
  }
});


