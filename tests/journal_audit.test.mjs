import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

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

function loadAppWithPreState(preStateObj) {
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
    },
    navigator: { clipboard: { writeText: async () => {} } },
    fetch: async () => ({ ok: false, status: 503, json: async () => [] }),
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;

  vm.createContext(ctx);
  for (const rel of ["engine.js", "data/backtest_results.js", "data/heater_radar.js", "data/breakout_account.js", "app.js"]) {
    const code = fs.readFileSync(path.join(ROOT, rel), "utf8");
    vm.runInContext(code, ctx, { filename: rel });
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

  const { elements, getState } = loadAppWithPreState(pollutedState);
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

  // 3) Top Breakout Guard shows exact $9,763.63, $319.79 daily, $63.63 static, Suggested Risk Per Trade $21.21 & 3.0x safe stops incl. fees
  const guardHtml = elements.get("boDrawdownGrid").innerHTML;
  assert.match(guardHtml, /\$9,763\.63/);
  assert.match(guardHtml, /\$1,?136\.37 left/);
  assert.match(guardHtml, /\$319\.79 left/);
  assert.match(guardHtml, /\$63\.63 left/);
  assert.match(guardHtml, /Suggested Risk Per Trade/);
  assert.match(guardHtml, /data-copy="21\.21"/);
  assert.match(guardHtml, /Safe \$21\.21/);
  assert.match(guardHtml, /Incl\. 0\.02%\/side fees/);
  assert.match(guardHtml, /3\.0x/);
  assert.match(guardHtml, /\$43\.94/);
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

  // 6) Pending GOLD ($21.21 cap, Entry 3672.30, Stop 3688.00 from further_1715_c1) sizes to 1.2351 incl. fees
  assert.match(todayHtml, /data-act="edit-qty" data-id="auto_GOLD_20261220" value="1\.2351"/);
  assert.match(todayHtml, /Risk \$21\.21 \(incl\. \$1\.82 fee\)/);

  // 7) Historical GOLD XTW44OS (-$37.22, fee $1.54 -> gross -$35.68 -> 1R = $35.68, Actual R = -1.04R)
  assert.match(histHtml, /1R: \$35\.68/);
  assert.match(histHtml, /-1\.04R/);
});

test("Heater Radar color-codes active heaters, cooling-off rules, cold benches, and fake heater traps", () => {
  const { elements } = loadAppWithPreState(null);
  const coreHtml = elements.get("heaterCoreGrid").innerHTML;
  const tblHtml = elements.get("heaterTableBody").innerHTML;

  // Active Top-4 cards rendered with Silver ON A HEATER (Green) and DOT (#4 Crypto Heater)
  assert.match(coreHtml, /SILVER/);
  assert.match(coreHtml, /GOLD/);
  assert.match(coreHtml, /INTC/);
  assert.match(coreHtml, /DOT/);
  assert.match(tblHtml, /CRWV/);
  assert.match(coreHtml, /heat-green/);
  assert.match(coreHtml, /ON A HEATER/);
  assert.match(coreHtml, /Cooldown triggers if Last 5/);

  // Table highlights cold proven market (MU) in red and fake-heater negative-year market (CL / BCH) in purple trap
  assert.match(tblHtml, /heat-red/);
  assert.match(tblHtml, /ICE COLD · CUT/);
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

test("Top-4 Rotating Roster enforces Crypto One-Way +5..8.5R Heater rules across all 25 crypto assets", () => {
  const { elements, ctx } = loadAppWithPreState(null);
  assert.equal(ctx.HEATER_RADAR_DATA.markets.filter((m) => m.group === "crypto").length, 25);

  const coreHtmlInit = elements.get("heaterCoreGrid").innerHTML;
  assert.match(coreHtmlInit, /ROSTER #1.*SILVER/);
  assert.match(coreHtmlInit, /ROSTER #4.*DOT/);
  assert.match(coreHtmlInit, /ON A HEATER \(LONG\)/);
  assert.match(coreHtmlInit, /LONG 10: <strong class="good">\+6\.46R<\/strong>/);
  assert.match(elements.get("onDeckNote").innerHTML, /On Deck:.*BCH/);
  // Mixed-chop NEAR (+6.8R) and LTC (+4.5R) are flagged FAKE HEATER, not active; BCH shows SHORT +6.12R
  const tblInit = elements.get("heaterTableBody").innerHTML;
  assert.match(tblInit, /SHORT \+6\.12R/);
  assert.match(tblInit, /FAKE HEATER[\s\S]{0,400}NEAR[\s\S]{0,2000}L:\+[\d.]+R \/ S:\+[\d.]+R/);
  assert.match(tblInit, /FAKE HEATER[\s\S]{0,400}LTC/);

  // Simulate NBIS heating up to +7.0R (beating DOT's +6.5R)
  const mutated = JSON.parse(JSON.stringify(ctx.HEATER_RADAR_DATA.markets));
  const nbis = mutated.find((m) => m.sym === "NBIS");
  nbis.last10R = 7.0;
  nbis.last10Wins = 6;
  nbis.last5R = 4.7;
  nbis.lossStreak = 0;
  ctx.HEATER_RADAR_DATA.markets = mutated;
  ctx.document.getElementById("radarGroupFilter").dispatch("change");

  const coreHtml = elements.get("heaterCoreGrid").innerHTML;
  assert.match(coreHtml, /ROSTER #1.*SILVER/);
  assert.match(coreHtml, /ROSTER #4.*NBIS/);
  assert.equal(/ROSTER #[1-4].*CRWV/.test(coreHtml), false);
});
