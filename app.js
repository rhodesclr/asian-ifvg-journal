(function () {
  "use strict";

  const Engine = window.IFVGEngine;
  const API_URL = "https://api.hyperliquid.xyz/info";
  const BYBIT_KLINE_URL = "https://api.bybit.com/v5/market/kline";
  const STORAGE_KEY = "asian_ifvg_journal_v1";
  const LIVE_RADAR_STORAGE_KEY = "asian_ifvg_live_radar_v3";
  const CLOUD_CFG_STORAGE_KEY = "asian_ifvg_cloud_cfg_v1";
  const CLOUD_SESS_STORAGE_KEY = "asian_ifvg_cloud_sess_v1";
  const AUTO_ACTIVE_START_DATEKEY = 20261220;
  let PUBLIC_PAGES_URL = "https://rhodesclr.github.io/asian-ifvg-journal/";

  const CRYPTO_HEATER_RULE = "Crypto Heater · One-Way +5..8.5R + 3/3 EMA50 · Closer(17:00, C1) >=0.6 ATR · Stretch · 11:00 a.m. Exit";
  const MARKET_LIMITS = {
    INTC:   { coin: "xyz:INTC",   maxLev: 10, maxNotional: 100000, tv: "HIP3XYZ:INTCUSDC.P",   waitCandles: 0, stopCandle: "1700_c1_min06",        stopBufferAtr: 0.0,  useStretch: true,  minStopAtr: 0.0, cutoff: null, ruleLabel: "17:00 SL (C1 if <0.6 ATR) · Stretch 2.0-3.5R · Hold" },
    CRWV:   { coin: "xyz:CRWV",   maxLev: 5,  maxNotional: 100000, tv: "HIP3XYZ:CRWVUSDC.P",   waitCandles: 0, stopCandle: "closer_1700_c1_min06", stopBufferAtr: 0.05, useStretch: false, minStopAtr: 0.0, cutoff: 11,   ruleLabel: "Backup Pool · Closer(17:00, C1) >=0.6 ATR +0.05 ATR buf SL · Flat 2.0R · 11:00 a.m. Exit" },
    SILVER: { coin: "xyz:SILVER", maxLev: 5,  maxNotional: 200000, tv: "HIP3XYZ:SILVERUSDC.P", waitCandles: 1, stopCandle: "closer_1700_c1",       stopBufferAtr: 0.0,  useStretch: true,  minStopAtr: 1.2, cutoff: 11,   ruleLabel: "US 5-9p (6-10p BC winter) · Wait 1 · Closer(17:00, FVG C1) SL · Stretch (min 1.2 ATR) · 11am US (12pm BC winter) Exit" },
    GOLD:   { coin: "xyz:GOLD",   maxLev: 5,  maxNotional: 500000, tv: "HIP3XYZ:GOLDUSDC.P",   waitCandles: 1, stopCandle: "further_1715_c1", stopBufferAtr: 0.0, useStretch: true, minStopAtr: 1.2, cutoff: null, ruleLabel: "Core Metal · US 5-9p (6-10p BC winter) · Wait 1 · Further(17:15, C1) SL · Stretch (min 1.2 ATR) · Hold" },
    NBIS:   { coin: "xyz:NBIS",   maxLev: 5,  maxNotional: 100000, tv: "HIP3XYZ:NBISUSDC.P",   waitCandles: 0, stopCandle: "closer_1700_c1_min06", stopBufferAtr: 0.05, useStretch: true,  minStopAtr: 0.0, cutoff: 11,   ruleLabel: "Backup Pool · Closer(17:00, C1) >=0.6 ATR +0.05 ATR buf SL · Stretch · 11:00 a.m. Exit" },
    GOOGL:  { coin: "xyz:GOOGL",  maxLev: 10, maxNotional: 100000, tv: "HIP3XYZ:GOOGLUSDC.P",  waitCandles: 0, stopCandle: "closer_1700_c1_min06", stopBufferAtr: 0.05, useStretch: true,  minStopAtr: 0.0, cutoff: 11,   ruleLabel: "Backup Pool · Closer(17:00, C1) >=0.6 ATR +0.05 ATR buf SL · Stretch · 11:00 a.m. Exit" },
    SNDK:   { coin: "xyz:SNDK",   maxLev: 5,  maxNotional: 100000, tv: "HIP3XYZ:SNDKUSDC.P",   waitCandles: 0, stopCandle: "closer_1700_c1_min06", stopBufferAtr: 0.05, useStretch: true,  minStopAtr: 0.0, cutoff: 11,   ruleLabel: "Benched (corrupt Oct/Nov feed jumps)" },
    MU:     { coin: "xyz:MU",     maxLev: 5,  maxNotional: 100000, tv: "HIP3XYZ:MUUSDC.P",     waitCandles: 0, stopCandle: "closer_1700_c1_min06", stopBufferAtr: 0.05, useStretch: true,  minStopAtr: 0.0, cutoff: 11,   ruleLabel: "Backup Pool · Closer(17:00, C1) >=0.6 ATR +0.05 ATR buf SL · Stretch · 11:00 a.m. Exit" },
    SKHY:   { coin: "xyz:SKHY",   maxLev: 5,  maxNotional: 100000, tv: "HIP3XYZ:SKHYUSDC.P",   waitCandles: 0, stopCandle: "closer_1700_c1_min06", stopBufferAtr: 0.05, useStretch: true,  minStopAtr: 0.0, cutoff: 11,   ruleLabel: "Benched (corrupt Oct/Dec contract jumps)" },
    TSLA:   { coin: "xyz:TSLA",   maxLev: 10, maxNotional: 100000, tv: "HIP3XYZ:TSLAUSDC.P",   waitCandles: 0, stopCandle: "closer_1700_c1_min06", stopBufferAtr: 0.05, useStretch: true,  minStopAtr: 0.0, cutoff: 11,   ruleLabel: "Backup Pool · Closer(17:00, C1) >=0.6 ATR +0.05 ATR buf SL · Stretch · 11:00 a.m. Exit" },
    NVDA:   { coin: "xyz:NVDA",   maxLev: 10, maxNotional: 100000, tv: "HIP3XYZ:NVDAUSDC.P",   waitCandles: 0, stopCandle: "closer_1700_c1_min06", stopBufferAtr: 0.05, useStretch: true,  minStopAtr: 0.0, cutoff: 11,   ruleLabel: "Backup Pool · Closer(17:00, C1) >=0.6 ATR +0.05 ATR buf SL · Stretch · 11:00 a.m. Exit" },
    ETH:    { coin: "ETH",        maxLev: 20, maxNotional: 500000, tv: "BYBIT:ETHUSDT.P",      isCrypto: true, waitCandles: 0, stopCandle: "closer_1700_c1_min06", useStretch: true, minStopAtr: 0.0, cutoff: 11, ruleLabel: CRYPTO_HEATER_RULE },
    BTC:    { coin: "BTC",        maxLev: 20, maxNotional: 500000, tv: "BYBIT:BTCUSDT.P",      isCrypto: true, waitCandles: 0, stopCandle: "closer_1700_c1_min06", useStretch: true, minStopAtr: 0.0, cutoff: 11, ruleLabel: CRYPTO_HEATER_RULE },
    SOL:    { coin: "SOL",        maxLev: 20, maxNotional: 250000, tv: "BYBIT:SOLUSDT.P",      isCrypto: true, waitCandles: 0, stopCandle: "closer_1700_c1_min06", useStretch: true, minStopAtr: 0.0, cutoff: 11, ruleLabel: CRYPTO_HEATER_RULE },
    XRP:    { coin: "XRP",        maxLev: 10, maxNotional: 250000, tv: "BYBIT:XRPUSDT.P",      isCrypto: true, waitCandles: 0, stopCandle: "closer_1700_c1_min06", useStretch: true, minStopAtr: 0.0, cutoff: 11, ruleLabel: CRYPTO_HEATER_RULE },
    BNB:    { coin: "BNB",        maxLev: 10, maxNotional: 250000, tv: "BYBIT:BNBUSDT.P",      isCrypto: true, waitCandles: 0, stopCandle: "closer_1700_c1_min06", useStretch: true, minStopAtr: 0.0, cutoff: 11, ruleLabel: CRYPTO_HEATER_RULE },
    ADA:    { coin: "ADA",        maxLev: 10, maxNotional: 250000, tv: "BYBIT:ADAUSDT.P",      isCrypto: true, waitCandles: 0, stopCandle: "closer_1700_c1_min06", useStretch: true, minStopAtr: 0.0, cutoff: 11, ruleLabel: CRYPTO_HEATER_RULE },
    AVAX:   { coin: "AVAX",       maxLev: 10, maxNotional: 250000, tv: "BYBIT:AVAXUSDT.P",     isCrypto: true, waitCandles: 0, stopCandle: "closer_1700_c1_min06", useStretch: true, minStopAtr: 0.0, cutoff: 11, ruleLabel: CRYPTO_HEATER_RULE },
    LINK:   { coin: "LINK",       maxLev: 10, maxNotional: 250000, tv: "BYBIT:LINKUSDT.P",     isCrypto: true, waitCandles: 0, stopCandle: "closer_1700_c1_min06", useStretch: true, minStopAtr: 0.0, cutoff: 11, ruleLabel: CRYPTO_HEATER_RULE },
    SUI:    { coin: "SUI",        maxLev: 10, maxNotional: 250000, tv: "BYBIT:SUIUSDT.P",      isCrypto: true, waitCandles: 0, stopCandle: "closer_1700_c1_min06", useStretch: true, minStopAtr: 0.0, cutoff: 11, ruleLabel: CRYPTO_HEATER_RULE },
    LTC:    { coin: "LTC",        maxLev: 10, maxNotional: 250000, tv: "BYBIT:LTCUSDT.P",      isCrypto: true, waitCandles: 0, stopCandle: "closer_1700_c1_min06", useStretch: true, minStopAtr: 0.0, cutoff: 11, ruleLabel: CRYPTO_HEATER_RULE },
    DOT:    { coin: "DOT",        maxLev: 10, maxNotional: 250000, tv: "BYBIT:DOTUSDT.P",      isCrypto: true, waitCandles: 0, stopCandle: "closer_1700_c1_min06", useStretch: true, minStopAtr: 0.0, cutoff: 11, ruleLabel: CRYPTO_HEATER_RULE },
    NEAR:   { coin: "NEAR",       maxLev: 10, maxNotional: 250000, tv: "BYBIT:NEARUSDT.P",     isCrypto: true, waitCandles: 0, stopCandle: "closer_1700_c1_min06", useStretch: true, minStopAtr: 0.0, cutoff: 11, ruleLabel: CRYPTO_HEATER_RULE },
    APT:    { coin: "APT",        maxLev: 10, maxNotional: 250000, tv: "BYBIT:APTUSDT.P",      isCrypto: true, waitCandles: 0, stopCandle: "closer_1700_c1_min06", useStretch: true, minStopAtr: 0.0, cutoff: 11, ruleLabel: CRYPTO_HEATER_RULE },
    ARB:    { coin: "ARB",        maxLev: 10, maxNotional: 250000, tv: "BYBIT:ARBUSDT.P",      isCrypto: true, waitCandles: 0, stopCandle: "closer_1700_c1_min06", useStretch: true, minStopAtr: 0.0, cutoff: 11, ruleLabel: CRYPTO_HEATER_RULE },
    OP:     { coin: "OP",         maxLev: 10, maxNotional: 250000, tv: "BYBIT:OPUSDT.P",       isCrypto: true, waitCandles: 0, stopCandle: "closer_1700_c1_min06", useStretch: true, minStopAtr: 0.0, cutoff: 11, ruleLabel: CRYPTO_HEATER_RULE },
    AAVE:   { coin: "AAVE",       maxLev: 10, maxNotional: 250000, tv: "BYBIT:AAVEUSDT.P",     isCrypto: true, waitCandles: 0, stopCandle: "closer_1700_c1_min06", useStretch: true, minStopAtr: 0.0, cutoff: 11, ruleLabel: CRYPTO_HEATER_RULE },
    UNI:    { coin: "UNI",        maxLev: 10, maxNotional: 250000, tv: "BYBIT:UNIUSDT.P",      isCrypto: true, waitCandles: 0, stopCandle: "closer_1700_c1_min06", useStretch: true, minStopAtr: 0.0, cutoff: 11, ruleLabel: CRYPTO_HEATER_RULE },
    TRX:    { coin: "TRX",        maxLev: 10, maxNotional: 250000, tv: "BYBIT:TRXUSDT.P",      isCrypto: true, waitCandles: 0, stopCandle: "closer_1700_c1_min06", useStretch: true, minStopAtr: 0.0, cutoff: 11, ruleLabel: CRYPTO_HEATER_RULE },
    HYPE:   { coin: "HYPE",       maxLev: 10, maxNotional: 250000, tv: "BYBIT:HYPEUSDT.P",     isCrypto: true, waitCandles: 0, stopCandle: "closer_1700_c1_min06", useStretch: true, minStopAtr: 0.0, cutoff: 11, ruleLabel: CRYPTO_HEATER_RULE },
    BCH:    { coin: "BCH",        maxLev: 10, maxNotional: 250000, tv: "BYBIT:BCHUSDT.P",      isCrypto: true, waitCandles: 0, stopCandle: "closer_1700_c1_min06", useStretch: true, minStopAtr: 0.0, cutoff: 11, ruleLabel: CRYPTO_HEATER_RULE },
    XLM:    { coin: "XLM",        maxLev: 10, maxNotional: 250000, tv: "BYBIT:XLMUSDT.P",      isCrypto: true, waitCandles: 0, stopCandle: "closer_1700_c1_min06", useStretch: true, minStopAtr: 0.0, cutoff: 11, ruleLabel: CRYPTO_HEATER_RULE },
    ATOM:   { coin: "ATOM",       maxLev: 10, maxNotional: 250000, tv: "BYBIT:ATOMUSDT.P",     isCrypto: true, waitCandles: 0, stopCandle: "closer_1700_c1_min06", useStretch: true, minStopAtr: 0.0, cutoff: 11, ruleLabel: CRYPTO_HEATER_RULE },
    INJ:    { coin: "INJ",        maxLev: 10, maxNotional: 250000, tv: "BYBIT:INJUSDT.P",      isCrypto: true, waitCandles: 0, stopCandle: "closer_1700_c1_min06", useStretch: true, minStopAtr: 0.0, cutoff: 11, ruleLabel: CRYPTO_HEATER_RULE },
    RENDER: { coin: "RENDER",     maxLev: 10, maxNotional: 250000, tv: "BYBIT:RENDERUSDT.P",   isCrypto: true, waitCandles: 0, stopCandle: "closer_1700_c1_min06", useStretch: true, minStopAtr: 0.0, cutoff: 11, ruleLabel: CRYPTO_HEATER_RULE },
    TAO:    { coin: "TAO",        maxLev: 10, maxNotional: 250000, tv: "BYBIT:TAOUSDT.P",      isCrypto: true, waitCandles: 0, stopCandle: "closer_1700_c1_min06", useStretch: true, minStopAtr: 0.0, cutoff: 11, ruleLabel: CRYPTO_HEATER_RULE },
  };
  const EXCLUDED_BREAKOUT_MARKETS = new Set(["SKHY", "SNDK"]);
  const ACTIVE_MARKETS = ["SILVER", "INTC", "GOLD"];
  const POOL_MARKETS = Object.keys(MARKET_LIMITS).filter((k) => !EXCLUDED_BREAKOUT_MARKETS.has(k));
  const POOL_SET = new Set(POOL_MARKETS);

  const BREAKOUT_PLANS = {
    classic1: { name: "1-Step Classic", dailyPct: 3, maxDdPct: 6, targetPct: 10 },
    pro1:     { name: "1-Step Pro",     dailyPct: 3, maxDdPct: 5, targetPct: 12 },
    turbo1:   { name: "1-Step Turbo",   dailyPct: 3, maxDdPct: 3, targetPct: 9 },
    step2:    { name: "2-Step",         dailyPct: 4, maxDdPct: 6, targetPct: 10 },
  };

  let state = loadState();
  let statsFilter = "ALL";
  let scopeFilter = "ENTERED";
  let decisionFilter = "ALL";
  let historyDecisionFilter = "ALL";
  const nowVpInit = Engine.vancouverParts(Date.now());
  let calYear = nowVpInit.year;
  let calMonth = nowVpInit.month - 1;
  let selectedCalDate = null;

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.trades)) {
          if (!parsed.boPlan) parsed.boPlan = "classic1";
          if (!Number.isFinite(Number(parsed.boBalanceOffset))) parsed.boBalanceOffset = 0;
          if (!Array.isArray(parsed.importedTradeIds)) parsed.importedTradeIds = [];
          if (parsed.useGradedRisk === undefined) parsed.useGradedRisk = true;
          if (parsed.silverCaution65 === undefined) parsed.silverCaution65 = false;
          if (parsed.holidayPause === undefined) parsed.holidayPause = true;
          if (parsed.weekendSignals === undefined) parsed.weekendSignals = false;
          if (parsed.earningsGuard === undefined) parsed.earningsGuard = true;
          if (parsed.soundChime === undefined) parsed.soundChime = true;
          if (!parsed.migratedRisk075_v26) {
            if (parsed.riskPct == null || Number(parsed.riskPct) === 0.45) parsed.riskPct = 0.75;
            parsed.migratedRisk075_v26 = true;
          }
          if (!parsed.migratedSmartScale_v31) {
            if (parsed.autoTierScale === undefined) parsed.autoTierScale = true;
            if (parsed.nightlyScaleDown === undefined) parsed.nightlyScaleDown = true;
            parsed.migratedSmartScale_v31 = true;
          }
          if (parsed.dailyShield === undefined) {
            parsed.dailyShield = true;
          }
          if (parsed.floorRecovery === undefined) {
            parsed.floorRecovery = true;
          }
          if (parsed.rule4OppDir === undefined) {
            parsed.rule4OppDir = true;
          }
          if (parsed.warmStart050 === undefined) {
            parsed.warmStart050 = true;
          }
          if (parsed.liveLaunchDateKey === undefined) {
            parsed.liveLaunchDateKey = 20270103;
          }
          if (parsed.metalSweepBoost === undefined) {
            parsed.metalSweepBoost = true;
          }
          if (parsed.skipPlainC === undefined) {
            parsed.skipPlainC = true;
          }
          if (!parsed.migratedMetalsUsClock_v39) {
            if (Number(parsed.boConfigVersion || 0) >= 38) {
              parsed.trades = parsed.trades.filter((t) => !(
                t && t.auto && !t.boMergedId &&
                (t.market === "GOLD" || t.market === "SILVER") &&
                Number(t.dateKey) >= 20261226 && Number(t.dateKey) <= 20261228 &&
                (t.decision || "PENDING") !== "ENTERED"
              ));
            }
            parsed.migratedMetalsUsClock_v39 = true;
          }
          const needPreTodayFix = !parsed.migratedPreTodaySkipped;
          parsed.trades.forEach((t) => {
            if (!t.decision) t.decision = t.outcome === "SKIPPED" ? "SKIPPED" : "ENTERED";
            if (needPreTodayFix && t.decision === "PENDING") {
              const dk = Number(t.dateKey);
              const tDate = String(t.timePt || "").slice(0, 10);
              if ((Number.isFinite(dk) && dk > 0 && dk < AUTO_ACTIVE_START_DATEKEY) || (tDate && tDate < "2026-12-20")) {
                t.decision = "SKIPPED";
              }
            }
          });
          parsed.migratedPreTodaySkipped = true;
          return parsed;
        }
      }
    } catch (_) {}
    return {
      mode: "LIVE",
      boPlan: "classic1",
      boBalanceOffset: 0,
      importedTradeIds: [],
      boConfigVersion: 38,
      accountEpoch: 0,
      freshStartDateKey: 20261226,
      liveLaunchDateKey: 20270103,
      acctSize: 10000,
      riskPct: 0.50,
      feePct: 0.02,
      useGradedRisk: true,
      metalSweepBoost: true,
      skipPlainC: true,
      autoTierScale: true,
      warmStart050: true,
      dailyShield: true,
      floorRecovery: true,
      earningsGuard: true,
      rule4OppDir: true,
      nightlyScaleDown: true,
      silverCaution65: false,
      holidayPause: true,
      weekendSignals: false,
      soundChime: true,
      migratedRisk075_v26: true,
      migratedSmartScale_v31: true,
      migratedWeekendUnlock_v37_1: true,
      migratedMetalsUsClock_v39: true,
      updatedAt: 0,
      trades: [],
    };
  }

  function saveState(markDirty = true) {
    if (markDirty) state.updatedAt = Date.now();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    if (markDirty && typeof scheduleCloudPush === "function") scheduleCloudPush();
  }

  const $ = (id) => document.getElementById(id);

  function esc(s) {
    return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function fmtNum(v, d = 2) {
    if (v == null || !Number.isFinite(v)) return "-";
    return v.toFixed(d);
  }

  function fmtPrice(v, dir = 0) {
    if (v == null || !Number.isFinite(Number(v))) return "-";
    const num = Number(v);
    const rounded = Engine.roundDirectionalPrice ? Engine.roundDirectionalPrice(num, dir) : num;
    const ax = Math.abs(rounded);
    if (ax >= 1.0 || ax === 0) return rounded.toFixed(2);
    if (ax >= 0.1) return rounded.toFixed(4);
    return rounded.toFixed(5);
  }

  function fmtSignedR(v) {
    if (v == null || !Number.isFinite(v)) return "-";
    return `${v >= 0 ? "+" : ""}${v.toFixed(2)}R`;
  }

  // -------------------- Clock & Session Countdown --------------------
  let lastCloseTriggeredTs = 0;
  function updateClock() {
    const now = Date.now();
    if (enforceLiveLaunchCutover(now, true)) {
      renderAll();
    }
    const vp = Engine.vancouverParts(now);
    const sec = String(new Date(now).getSeconds()).padStart(2, "0");
    $("ptClock").textContent = `${vp.label}:${sec}`;
    const useWknd = state.weekendSignals !== false;
    const inStocks = Engine.isMarketInAsianSession(now, "INTC", false);
    const inMetals = Engine.isMarketInAsianSession(now, "GOLD", false);
    const inCrypto = Engine.isMarketInAsianSession(now, "BTC", useWknd);
    const inSess = inStocks || inMetals || inCrypto;
    const badge = $("sessionBadge");
    let badgeText = "OUTSIDE";
    if (inSess) {
      if (vp.weekday === "Fri" || vp.weekday === "Sat") badgeText = "IN SESSION · CRYPTO";
      else if (inMetals && !inStocks) badgeText = "IN SESSION · METALS";
      else if (inStocks && !inMetals) badgeText = "IN SESSION · STOCKS/CRYPTO";
      else badgeText = "IN SESSION";
    }
    badge.textContent = badgeText;
    badge.className = `badge ${inSess ? "in" : "off"}`;
    const isWinterShift = typeof Engine.laParts === "function" && vp.hour !== Engine.laParts(now).hour;
    if ($("sessionSubLbl")) {
      if (isWinterShift) {
        $("sessionSubLbl").textContent = useWknd
          ? "Sun–Thu Stocks/Crypto 5–9p · Metals 6–10p PT (US 5–9p) · Fri/Sat Crypto 5–9p · Quick-Copy"
          : "Sun–Thu Stocks/Crypto 5–9p · Metals 6–10p PT (US 5–9p) · Quick-Copy";
      } else {
        $("sessionSubLbl").textContent = useWknd
          ? "Sun–Thu All · Fri/Sat Crypto 5:00–9:00 p.m. PT · Quick-Copy Breakout Execution"
          : "Sun–Thu 5:00–9:00 p.m. PT · Quick-Copy Breakout Execution";
      }
    }

    // Find next boundary in 15m steps up to 72h
    let msg = "";
    const step = 60_000;
    for (let m = 1; m <= 72 * 60; m++) {
      const t = now + m * step;
      if (Engine.isInAsianSession(t, useWknd) !== inSess) {
        const hrs = Math.floor(m / 60);
        const mins = m % 60;
        msg = inSess ? `closes in ${hrs}h ${mins}m` : `opens in ${hrs}h ${mins}m`;
        break;
      }
    }
    $("sessionCountdown").textContent = msg;
    if (typeof renderEarningsAlertBanner === "function") renderEarningsAlertBanner(now);

    const eb = $("earlyWarnBanner");
    if (eb && !eb.hidden && typeof eb.querySelectorAll === "function") {
      eb.querySelectorAll("[data-close-ts]").forEach((el) => {
        const closeTs = Number(el.dataset?.closeTs || 0);
        if (!closeTs) return;
        const msLeft = closeTs - now;
        if (msLeft > 0) {
          const totalSec = Math.ceil(msLeft / 1000);
          const m = Math.floor(totalSec / 60);
          const s = String(totalSec % 60).padStart(2, "0");
          el.textContent = `Closes in ${m}:${s}`;
        } else {
          el.textContent = "CONFIRMING CLOSE…";
          if (now >= closeTs + 1500 && lastCloseTriggeredTs < closeTs) {
            lastCloseTriggeredTs = closeTs;
            autoSyncLive();
          }
        }
      });
    }
  }

  // -------------------- Mode Toggle & Tabs --------------------
  function syncModeUI() {
    document.querySelectorAll("#modeToggle button").forEach((b) => {
      b.classList.toggle("on", b.dataset.mode === state.mode);
    });
    $("fMode").value = state.mode;
    const pill = $("formModePill");
    pill.textContent = state.mode === "LIVE" ? "LIVE FUNDED" : "PAPER";
    pill.className = `badge ${state.mode === "LIVE" ? "live" : "paper"}`;
  }

  document.querySelectorAll("#modeToggle button").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.mode = btn.dataset.mode;
      saveState();
      syncModeUI();
    });
  });

  const MORE_TAB_KEYS = new Set(["skipped", "scanner", "audit", "setup"]);
  document.querySelectorAll(".tabs button[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tabs button[data-tab]").forEach((b) => b.classList.remove("on"));
      document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
      btn.classList.add("on");
      $(`tab-${btn.dataset.tab}`).classList.add("active");
      const menu = $("moreTabsMenu");
      const sum = $("moreTabsSummary");
      if (menu) {
        menu.open = false;
        if (MORE_TAB_KEYS.has(btn.dataset.tab)) {
          menu.classList.add("has-active");
          if (sum) sum.textContent = `More: ${btn.textContent} ▾`;
        } else {
          menu.classList.remove("has-active");
          if (sum) sum.textContent = "More / Archive ▾";
        }
      }
    });
  });

  if (typeof document.addEventListener === "function") {
    document.addEventListener("click", (e) => {
      const m = $("moreTabsMenu");
      if (m && m.open && e.target && typeof e.target.closest === "function" && !e.target.closest("#moreTabsMenu")) {
        m.open = false;
      }
    });
  }

  // -------------------- Position Size & Fee Guard --------------------
  function updateSizeCalc() {
    const market = $("fMarket").value;
    const dir = $("fDir").value === "LONG" ? 1 : -1;
    const entry = Number($("fFill").value || $("fEntry").value);
    const stop = Number($("fStop").value);
    const acct = Number($("acctSize").value || 25000);
    const riskPct = Number($("riskPct").value || 0.5);
    const feeProf = getMarketFeeProfile(market);

    state.acctSize = acct;
    state.riskPct = riskPct;
    state.feePct = feeProf.sideFeePct;
    if ($("feePct")) $("feePct").value = String(feeProf.sideFeePct);
    saveState();

    // Auto-compute 2R target if entry & stop valid and user hasn't edited target
    if (Number.isFinite(entry) && Number.isFinite(stop) && entry > 0 && stop > 0) {
      const riskPts = dir * (entry - stop);
      if (riskPts > 0 && !$("fTarget").dataset.manual) {
        $("fTarget").value = (entry + dir * 2.0 * riskPts).toFixed(4).replace(/\.?0+$/, "");
      }
    }

    const warnBox = $("calcWarn");
    if (!Number.isFinite(entry) || !Number.isFinite(stop) || entry <= 0 || stop <= 0) {
      $("calcStats").textContent = "Enter entry & stop to compute Breakout size, leverage, and fee drag.";
      warnBox.hidden = true;
      return;
    }

    const riskPts = dir * (entry - stop);
    if (riskPts <= 0) {
      $("calcStats").textContent = "Stop must be below entry for LONG or above entry for SHORT.";
      warnBox.hidden = true;
      return;
    }

    const riskDollars = acct * (riskPct / 100);
    const stopFeePerUnit = getStopFeeAndSwapPerUnit(entry, stop, market);
    const totalRiskPerUnit = riskPts + stopFeePerUnit;
    const qty = totalRiskPerUnit > 0 ? riskDollars / totalRiskPerUnit : 0;
    const notional = qty * entry;
    const lev = notional / acct;
    const rtFeeDollars = qty * stopFeePerUnit;
    const priceRiskDollars = qty * riskPts;
    const feeR = priceRiskDollars > 0 ? rtFeeDollars / priceRiskDollars : 0;

    $("calcStats").innerHTML =
      `Risk (incl. fee): <strong>$${riskDollars.toFixed(2)}</strong> (${riskPct}% · Price $${priceRiskDollars.toFixed(2)}) · ` +
      `Qty: <strong>${qty.toFixed(4)}</strong> · ` +
      `Notional: <strong>$${notional.toLocaleString(undefined, { maximumFractionDigits: 0 })}</strong> · ` +
      `Lev: <strong>${lev.toFixed(2)}x</strong> · ` +
      `Est. RT Fee+Swap (${feeProf.sideFeePct.toFixed(2)}%/side + ${feeProf.swapPct.toFixed(3)}%): <strong>$${rtFeeDollars.toFixed(2)}</strong> (${feeR.toFixed(3)}R)`;

    const limits = MARKET_LIMITS[market];
    const warns = [];
    if (lev > limits.maxLev) {
      warns.push(`Required leverage (${lev.toFixed(2)}x) exceeds Breakout ${market} max (${limits.maxLev}x).`);
    }
    if (notional > limits.maxNotional) {
      warns.push(`Notional ($${notional.toFixed(0)}) exceeds Breakout ${market} cap ($${limits.maxNotional.toLocaleString()}).`);
    }
    if (feeR > 0.15) {
      warns.push(`Stop is very tight: round-trip Breakout fees consume ${feeR.toFixed(2)}R of risk.`);
    }
    if (warns.length) {
      warnBox.textContent = warns.join(" ");
      warnBox.hidden = false;
    } else {
      warnBox.hidden = true;
    }
  }

  ["fMarket", "fDir", "fEntry", "fFill", "fStop", "acctSize", "riskPct", "feePct"].forEach((id) => {
    $(id).addEventListener("input", updateSizeCalc);
  });
  $("fTarget").addEventListener("input", () => {
    $("fTarget").dataset.manual = "1";
  });

  // -------------------- Alert Parser --------------------
  $("parseAlertBtn").addEventListener("click", () => {
    const parsed = Engine.parseTradingViewAlert($("alertPaste").value);
    if (!parsed) {
      $("parseStatus").textContent = "Could not parse alert text.";
      return;
    }
    if (parsed.market) $("fMarket").value = parsed.market;
    if (parsed.direction) $("fDir").value = parsed.direction;
    if (parsed.signalTime) $("fTime").value = parsed.signalTime;
    if (parsed.entry != null) {
      $("fEntry").value = parsed.entry;
      $("fFill").value = parsed.entry;
    }
    if (parsed.stop != null) $("fStop").value = parsed.stop;
    if (parsed.target != null) {
      delete $("fTarget").dataset.manual;
      $("fTarget").value = parsed.target;
    }
    if (parsed.emaAgree != null) $("fAgree").value = String(parsed.emaAgree);
    if (parsed.beyondAtr != null) $("fBeyond").value = parsed.beyondAtr;
    if ($("tradeForm")) $("tradeForm").dataset.swept24h = parsed.swept24h ? "1" : "0";
    if (parsed.stage === "TIME_EXIT") {
      $("fOutcome").value = "TIME_6AM";
      if (parsed.exitPrice != null) $("fExit").value = parsed.exitPrice;
    }
    updateSizeCalc();
    const swpTxt = parsed.swept24h ? " [24h SWEEP]" : "";
    $("parseStatus").textContent = `Parsed ${parsed.stage} ${parsed.direction || ""} ${parsed.market || ""}${swpTxt}`.trim();
  });

  // -------------------- Trade CRUD & Metrics --------------------
  function getBreakoutWindowInfo(nowMs = Date.now()) {
    const d = new Date(nowMs);
    let winStart = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, 30, 0, 0);
    if (nowMs < winStart) winStart -= 86400_000;
    const nextReset = winStart + 86400_000;
    const minsLeft = Math.max(0, Math.round((nextReset - nowMs) / 60_000));
    return {
      winStart,
      nextReset,
      resetCountdown: `${Math.floor(minsLeft / 60)}h ${minsLeft % 60}m`,
    };
  }

  function parseVancouverIsoToMs(isoBase) {
    const ms7 = Date.parse(`${isoBase}-07:00`);
    if (!Number.isFinite(ms7)) return 0;
    const reqHr = Number(isoBase.slice(11, 13));
    return Engine.vancouverParts(ms7).hour === reqHr ? ms7 : ms7 + 3600_000;
  }

  function isHolidayPauseDate(dateKey) {
    const dk = Number(dateKey);
    const md = dk % 10000;
    return state.holidayPause !== false && dk >= 20261224 && (md >= 1224 || md <= 102);
  }

  function getLiveLaunchDateKey() {
    const n = Number(state.liveLaunchDateKey ?? window.BREAKOUT_LIVE_ACCOUNT?.liveLaunchDateKey ?? 20270103);
    return Number.isFinite(n) && n > 0 ? n : 20270103;
  }

  function isHolidayPaperRepDate(dateKey) {
    const dk = Number(dateKey);
    return state.holidayPause === false && Number.isFinite(dk) && dk >= 20261226 && dk < getLiveLaunchDateKey();
  }

  function isPreLaunchPaperRep(t) {
    if (!t) return false;
    const liveDk = getLiveLaunchDateKey();
    const dk = Number(t.dateKey || 0);
    return t.mode === "PAPER" && dk > 0 && dk < liveDk && (Boolean(t.holidayPaperRep) || dk >= 20261226);
  }

  function formatMorningCutoffOutcome(t) {
    if (!t || t.outcome !== "TIME_6AM") return t?.outcome || "";
    if (t.preEarningsExit) return "PRE-EARN 11AM";
    const cutoff = MARKET_LIMITS[t.market]?.cutoff;
    if (!cutoff) return "TIME_EXIT";
    if (typeof Engine.isMetalMarketKey === "function" && Engine.isMetalMarketKey(t.market) && typeof Engine.laParts === "function") {
      const rawIso = String(t.timePt || "").trim().replace(" ", "T");
      const ptMs = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(rawIso) ? parseVancouverIsoToMs(rawIso.slice(0, 16) + ":00") : 0;
      const refMs = Number(t.closedTs) > 0 ? Number(t.closedTs) : (ptMs || Date.now());
      const shiftHrs = Engine.vancouverParts(refMs).hour - Engine.laParts(refMs).hour;
      if (shiftHrs === 1 || shiftHrs === -23) {
        const bcHr = cutoff + 1;
        const bcLbl = bcHr === 12 ? "12PM" : (bcHr > 12 ? `${bcHr - 12}PM` : `${bcHr}AM`);
        return `TIME_${bcLbl}_BC (${cutoff}AM US)`;
      }
    }
    return `TIME_${cutoff}AM`;
  }

  function enforceLiveLaunchCutover(nowMs = Date.now(), persist = true) {
    const nowDk = Engine.vancouverParts(nowMs).dateKey;
    const liveDk = getLiveLaunchDateKey();
    if (!(nowDk >= liveDk)) return false;
    const hasLaunchAcct = Number(state.accountEpoch || 0) >= 20270101 || Boolean(state.boAccountId) || state.trades.some((t) => Boolean(t?.holidayPaperRep));
    if (!hasLaunchAcct) return false;

    let changed = false;
    if (!state.migratedJan3LiveLaunch_v40) {
      if (state.mode !== "LIVE") state.mode = "LIVE";
      state.migratedJan3LiveLaunch_v40 = true;
      changed = true;
    }

    const beforeLen = state.trades.length;
    state.trades = state.trades.filter((t) => !((t.practiceDrill || t.id === "practice_drill_card") && Number(t.dateKey || 0) < liveDk));
    if (state.trades.length !== beforeLen) changed = true;

    for (const t of state.trades) {
      if (isPreLaunchPaperRep(t) && (t.decision || "PENDING") !== "ENTERED" && (t.decision !== "SKIPPED" || t.outcome !== "SKIPPED")) {
        t.decision = "SKIPPED";
        t.outcome = "SKIPPED";
        if (!t.notes) t.notes = "Auto-archived pre-Jan-3 paper practice alert at live launch";
        t.rowUpdatedAt = Math.max(nowMs, Number(t.rowUpdatedAt || 0) + 1);
        changed = true;
      }
    }

    if (changed) {
      state.updatedAt = Math.max(nowMs, Number(state.updatedAt || 0) + 1);
      if (persist) saveState(false);
      syncModeUI();
    }
    return changed;
  }

  function isWeekendDateKey(dk) {
    const n = Number(dk);
    if (!Number.isFinite(n) || n < 19000101) return false;
    const dow = new Date(Date.UTC(Math.floor(n / 10000), Math.floor((n % 10000) / 100) - 1, n % 100)).getUTCDay();
    return dow === 5 || dow === 6;
  }

  const DEFAULT_EARNINGS_EVENTS = [
    { sym: "TSLA", startDk: 20270127, endDk: 20270127, timing: "AMC", timingConfirmed: false, estimatedWindow: false },
    { sym: "INTC", startDk: 20270128, endDk: 20270128, timing: "AMC", timingConfirmed: false, estimatedWindow: false },
    { sym: "GOOGL", startDk: 20270203, endDk: 20270203, timing: "AMC", timingConfirmed: false, estimatedWindow: false },
    { sym: "NBIS", startDk: 20270211, endDk: 20270211, timing: "BMO", timingConfirmed: false, estimatedWindow: false },
    { sym: "NVDA", startDk: 20270224, endDk: 20270226, timing: "AMC", timingConfirmed: false, estimatedWindow: true },
    { sym: "CRWV", startDk: 20270225, endDk: 20270304, timing: "AMC", timingConfirmed: false, estimatedWindow: true },
    { sym: "MU", startDk: 20270317, endDk: 20270324, timing: "AMC", timingConfirmed: false, estimatedWindow: true },
  ];

  const FOMC_2027_EVENTS = [
    { dk: 20270127, releaseHourPt: 12, earlyExitTxt: "11:45 AM PT", releaseTxt: "12:00 PM PT", hits11amCutoff: false },
    { dk: 20270317, releaseHourPt: 11, earlyExitTxt: "10:45 AM PT", releaseTxt: "11:00 AM PT", hits11amCutoff: true },
    { dk: 20270428, releaseHourPt: 11, earlyExitTxt: "10:45 AM PT", releaseTxt: "11:00 AM PT", hits11amCutoff: true },
    { dk: 20270609, releaseHourPt: 11, earlyExitTxt: "10:45 AM PT", releaseTxt: "11:00 AM PT", hits11amCutoff: true },
    { dk: 20270728, releaseHourPt: 11, earlyExitTxt: "10:45 AM PT", releaseTxt: "11:00 AM PT", hits11amCutoff: true },
    { dk: 20270915, releaseHourPt: 11, earlyExitTxt: "10:45 AM PT", releaseTxt: "11:00 AM PT", hits11amCutoff: true },
    { dk: 20271117, releaseHourPt: 12, earlyExitTxt: "11:45 AM PT", releaseTxt: "12:00 PM PT", hits11amCutoff: false },
  ];

  function getFomcEventForDate(dk) {
    const n = Number(dk);
    return FOMC_2027_EVENTS.find((f) => f.dk === n) || null;
  }

  function addCalendarDaysDk(dk, deltaDays) {
    const n = Number(dk);
    if (!Number.isFinite(n) || n < 19000101) return 0;
    const y = Math.floor(n / 10000);
    const m = Math.floor((n % 10000) / 100) - 1;
    const d = n % 100;
    const dt = new Date(Date.UTC(y, m, d + deltaDays));
    return dt.getUTCFullYear() * 10000 + (dt.getUTCMonth() + 1) * 100 + dt.getUTCDate();
  }

  function dkToUtcMs(dk) {
    const n = Number(dk);
    if (!Number.isFinite(n) || n < 19000101) return 0;
    return Date.UTC(Math.floor(n / 10000), Math.floor((n % 10000) / 100) - 1, n % 100);
  }

  function fmtDkIso(dk) {
    const s = String(dk || "");
    return s.length === 8 ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}` : s;
  }

  function getActiveEarningsCalendar() {
    const winCal = (typeof window !== "undefined" && window.STOCK_EARNINGS_CALENDAR && Array.isArray(window.STOCK_EARNINGS_CALENDAR.events))
      ? window.STOCK_EARNINGS_CALENDAR
      : null;
    const stCal = (state && state.cloudEarningsCalendar && Array.isArray(state.cloudEarningsCalendar.events))
      ? state.cloudEarningsCalendar
      : null;
    if (winCal && stCal) {
      const wTs = Date.parse(winCal.updatedAt || "") || 0;
      const sTs = Date.parse(stCal.updatedAt || "") || 0;
      return sTs > wTs ? stCal : winCal;
    }
    return winCal || stCal || { updatedAt: "", source: "default", events: DEFAULT_EARNINGS_EVENTS };
  }

  function getStockEarningsEvents(sym = null) {
    const raw = getActiveEarningsCalendar().events;
    if (!sym) return raw;
    const u = String(sym).toUpperCase();
    return raw.filter((e) => String(e.sym || "").toUpperCase() === u);
  }

  function getStockEarningsGuard(sym, nightDk) {
    if (state.earningsGuard === false || getMarketCategory(sym) !== "stock") {
      return { action: "NONE", allowed: true };
    }
    const dk = Number(nightDk);
    const nextDayDk = addCalendarDaysDk(dk, 1);
    const evs = getStockEarningsEvents(sym);
    const evNext = evs.find((e) => nextDayDk >= Number(e.startDk) && nextDayDk <= Number(e.endDk));
    if (evNext) {
      const confirmedAmc = evNext.timing === "AMC" && evNext.timingConfirmed === true && !evNext.estimatedWindow;
      if (!confirmedAmc) {
        const why = evNext.estimatedWindow ? "est. window" : (evNext.timingConfirmed ? evNext.timing : "unconfirmed time");
        return {
          action: "SKIP_PRE_EARNINGS",
          allowed: false,
          badge: "PRE-EARNINGS SKIP",
          event: evNext,
          targetDk: nextDayDk,
          reason: `Pre-Earnings Guard (${sym} ${fmtDkIso(nextDayDk)} · ${why}) — auto-skipped before morning session`,
        };
      }
      return {
        action: "AMC_TOMORROW",
        allowed: true,
        badge: "EARN AMC TMRW (11AM EXIT)",
        event: evNext,
        targetDk: nextDayDk,
        reason: `Pre-Earnings Guard: ${sym} confirmed AMC tomorrow (${fmtDkIso(nextDayDk)}) — will force-close by 11:00 AM PT`,
      };
    }
    const evToday = evs.find((e) => dk >= Number(e.startDk) && dk <= Number(e.endDk));
    if (evToday) {
      return {
        action: "CAUTION_POST_EARNINGS",
        allowed: true,
        badge: "POST-EARNINGS",
        event: evToday,
        targetDk: dk,
        reason: `Post-earnings evening (${sym} ${fmtDkIso(dk)}) — verify normal Breakout spread & liquidity`,
      };
    }
    return { action: "NONE", allowed: true };
  }

  function getPreEarningsIntcCutoffInfo(t) {
    if (!t || state.earningsGuard === false || getMarketCategory(t.market) !== "stock") return null;
    const lim = MARKET_LIMITS[t.market];
    if (!lim || lim.cutoff != null) return null;
    const sigDk = Number(t.dateKey || String(t.timePt || "").slice(0, 10).replace(/-/g, ""));
    if (!Number.isFinite(sigDk) || sigDk < 19000101) return null;
    const evs = getStockEarningsEvents(t.market);
    const day1 = addCalendarDaysDk(sigDk, 1);
    const day2 = addCalendarDaysDk(sigDk, 2);
    const ev1 = evs.find((e) => day1 >= Number(e.startDk) && day1 <= Number(e.endDk));
    if (ev1) {
      return { cutoffDk: day1, cutoffHour: 11, event: ev1, reason: `Pre-Earnings 11:00 AM PT exit (${t.market} ${fmtDkIso(day1)})` };
    }
    const ev2 = evs.find((e) => day2 >= Number(e.startDk) && day2 <= Number(e.endDk));
    if (ev2) {
      const confirmedAmc = ev2.timing === "AMC" && ev2.timingConfirmed === true && !ev2.estimatedWindow;
      const cutDk = confirmedAmc ? day2 : day1;
      return {
        cutoffDk: cutDk,
        cutoffHour: 11,
        event: ev2,
        reason: confirmedAmc
          ? `Pre-Earnings 11:00 AM PT exit before ${t.market} AMC (${fmtDkIso(day2)})`
          : `Pre-Earnings 11:00 AM PT exit on D-1 (${fmtDkIso(cutDk)}) before ${t.market} (${fmtDkIso(day2)} ${ev2.timingConfirmed ? ev2.timing : "unconfirmed"})`,
      };
    }
    return null;
  }

  function getTradeTimestampMs(t) {
    if (t.closedTs && Number.isFinite(Number(t.closedTs))) return Number(t.closedTs);
    if (t.timePt && /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}/.test(t.timePt)) {
      const base = t.timePt.slice(0, 16).replace(" ", "T") + ":00";
      return parseVancouverIsoToMs(base) + 15 * 60_000;
    }
    const dk = String(t.dateKey || "");
    if (dk.length === 8) {
      return parseVancouverIsoToMs(`${dk.slice(0, 4)}-${dk.slice(4, 6)}-${dk.slice(6, 8)}T18:00:00`);
    }
    return 0;
  }

  function getMarketCategory(market) {
    const m = String(market || "").toUpperCase();
    if (m === "SILVER" || m === "GOLD" || m === "COPPER") return "metal";
    if (MARKET_LIMITS[m]?.isCrypto) return "crypto";
    return "stock";
  }

  function getMarketFeeProfile(market) {
    const m = String(market || "").toUpperCase();
    const lim = MARKET_LIMITS[m];
    if (lim?.isCrypto) {
      // Breakout Crypto: 0.04%/side (0.080% RT) + up to 4 x 4h swap intervals (0.022%) to 11am PT cutoff
      return { sideFeePct: 0.04, sideFeeRate: 0.0004, swapIntervals: 4, swapPct: 0.022, swapRate: 0.00022, label: "Crypto 0.04%/side + 0.022% swap" };
    }
    if (lim && lim.cutoff === null) {
      // 48h Runner Hold (GOLD, INTC): 0.02%/side (0.040% RT) + 6 x 4h (24h = 0.033%) swap reserve
      return { sideFeePct: 0.02, sideFeeRate: 0.0002, swapIntervals: 6, swapPct: 0.033, swapRate: 0.00033, label: "Runner 0.02%/side + 0.033% 24h swap" };
    }
    // 11am-Exit Stocks & SILVER: 0.02%/side (0.040% RT) + up to 4 x 4h swap intervals (0.022%)
    return { sideFeePct: 0.02, sideFeeRate: 0.0002, swapIntervals: 4, swapPct: 0.022, swapRate: 0.00022, label: "Stock/Metal 0.02%/side + 0.022% swap" };
  }

  function getStopFeeAndSwapPerUnit(entry, stop, marketKey = "") {
    if (!(entry > 0)) return 0;
    const s = stop > 0 ? stop : entry;
    const prof = getMarketFeeProfile(marketKey);
    return (entry + s) * prof.sideFeeRate + entry * prof.swapRate;
  }

  function getOpenCommittedRiskUsd() {
    let sum = 0;
    for (const t of state.trades) {
      const dec = t.decision || (t.outcome === "SKIPPED" ? "SKIPPED" : "ENTERED");
      if (dec !== "ENTERED" || t.mode !== "LIVE" || t.outcome !== "OPEN" || t.actualNetDollars != null) continue;
      const qty = Number(t.boQty || t.lockedQty || 0);
      const entry = Number(t.fill || t.entry || 0);
      const stop = Number(t.stop || 0);
      if (qty > 0 && entry > 0 && stop > 0) {
        sum += Math.abs(entry - stop) * qty + getStopFeeAndSwapPerUnit(entry, stop, t.market) * qty;
      } else {
        sum += Number(t.boActualRiskUsd || t.lockedRiskUsd || t.customRiskDollars || 0);
      }
    }
    return sum;
  }

  function calcAutoTierBaseRisk(liveBalance, startAcct, warmStart = (state?.warmStart050 !== false)) {
    const s = Math.max(100, Number(startAcct || 10000));
    const bal = Math.max(0, Number(liveBalance || s));
    const ratio = bal / s;
    if (warmStart && ratio < 1.025) {
      return { baseUsd: bal * 0.005, effPct: 0.50, tierLbl: "<102.5% Warm-Start (0.50%)" };
    }
    if (ratio <= 0.95) return { baseUsd: bal * 0.005, effPct: 0.50, tierLbl: "≤95% (0.50%)" };
    if (ratio < 0.975) return { baseUsd: bal * 0.006, effPct: 0.60, tierLbl: "95–97.5% (0.60%)" };
    if (ratio < 1.025) return { baseUsd: bal * 0.0075, effPct: 0.75, tierLbl: "97.5–102.5% (0.75%)" };
    if (ratio < 1.25) return { baseUsd: s * 0.010, effPct: Number(((100 * (s * 0.010)) / bal).toFixed(2)), tierLbl: "102.5–125% (1.00% start)" };
    if (ratio < 1.50) return { baseUsd: s * 0.0125, effPct: Number(((100 * (s * 0.0125)) / bal).toFixed(2)), tierLbl: "125–150% (1.25% start)" };
    if (ratio < 1.75) return { baseUsd: s * 0.015, effPct: Number(((100 * (s * 0.015)) / bal).toFixed(2)), tierLbl: "150–175% (1.50% start)" };
    if (ratio < 2.00) return { baseUsd: s * 0.0175, effPct: Number(((100 * (s * 0.0175)) / bal).toFixed(2)), tierLbl: "175–200% (1.75% start)" };
    return { baseUsd: bal * 0.010, effPct: 1.00, tierLbl: "200%+ (1.00% live)" };
  }

  function computeBreakoutStatus() {
    const plan = BREAKOUT_PLANS[state.boPlan] || BREAKOUT_PLANS.classic1;
    const startAcct = Number(state.acctSize || 10000);
    const { winStart, resetCountdown } = getBreakoutWindowInfo(Date.now());
    let totalEnteredPnl = 0;
    let todayPnl = 0;

    for (const t of state.trades) {
      const dec = t.decision || (t.outcome === "SKIPPED" ? "SKIPPED" : "ENTERED");
      if (dec !== "ENTERED" || t.mode !== "LIVE") continue;
      const res = computeTradeResult(t);
      const isPendingChartLoss = !res.isActualUsd && t.outcome !== "OPEN" && res.netDollars != null && Number(res.netDollars) < 0;
      if ((!res.isActualUsd && !isPendingChartLoss) || res.netDollars == null || !Number.isFinite(res.netDollars)) continue;
      totalEnteredPnl += res.netDollars;
      if (getTradeTimestampMs(t) >= winStart) {
        todayPnl += res.netDollars;
      }
    }

    const offset = Number(state.boBalanceOffset || 0);
    const liveBalance = startAcct + offset + totalEnteredPnl;
    const dayResetBalance = liveBalance - todayPnl;
    const dailyLimitUsd = Math.max(0, dayResetBalance * (plan.dailyPct / 100));
    const hasFloorOverrides = state.boFloorWindowStart === winStart;
    const dailyFloor = hasFloorOverrides && Number.isFinite(Number(state.boDailyFloorOverride))
      ? Number(state.boDailyFloorOverride)
      : dayResetBalance - dailyLimitUsd;
    const dailyRoomLeft = Math.max(0, liveBalance - dailyFloor);
    const dailyUsedUsd = Math.max(0, (dailyFloor + dailyLimitUsd) - liveBalance);
    const dailyUsedPct = dailyLimitUsd > 0 ? Math.min(100, (100 * dailyUsedUsd) / dailyLimitUsd) : 0;

    const maxDdUsd = Math.max(0, startAcct * (plan.maxDdPct / 100));
    const staticFloor = Number.isFinite(Number(state.boStaticFloorOverride))
      ? Number(state.boStaticFloorOverride)
      : startAcct - maxDdUsd;
    const maxDdRoomLeft = Math.max(0, liveBalance - staticFloor);
    const maxDdUsedUsd = Math.max(0, startAcct - liveBalance);
    const maxDdUsedPct = maxDdUsd > 0 ? Math.min(100, (100 * maxDdUsedUsd) / maxDdUsd) : 0;

    const targetUsd = Number.isFinite(Number(state.boTargetOverride)) && Number(state.boTargetOverride) > 0
      ? Number(state.boTargetOverride)
      : startAcct * (1 + plan.targetPct / 100);
    const toTargetUsd = Math.max(0, targetUsd - liveBalance);

    const openCommittedRiskUsd = Number(getOpenCommittedRiskUsd().toFixed(2));
    const uncommittedDailyRoom = Math.max(0, dailyRoomLeft - openCommittedRiskUsd);
    const uncommittedMaxDdRoom = Math.max(0, maxDdRoomLeft - openCommittedRiskUsd);

    const useAutoTier = state.autoTierScale !== false;
    const useDailyShield = state.dailyShield !== false;
    const useFloorRule = state.floorRecovery !== false;
    const manualRiskPct = Number(state.riskPct || 0.50);
    const tierInfo = useAutoTier ? calcAutoTierBaseRisk(liveBalance, startAcct) : null;
    const baseRiskUsd = useAutoTier ? Math.max(0, tierInfo.baseUsd) : Math.max(0, liveBalance * (manualRiskPct / 100));
    const effRiskPct = useAutoTier ? tierInfo.effPct : manualRiskPct;
    const tierLabel = useAutoTier ? tierInfo.tierLbl : `${manualRiskPct.toFixed(2)}%`;

    const isBreached = maxDdRoomLeft <= 0 || window.BREAKOUT_LIVE_ACCOUNT?.accountStatus === "BREACHED";
    const floorReviewRoom = Number((0.25 * maxDdUsd).toFixed(2));
    const floorStopRoom = Number(((50 / 600) * maxDdUsd).toFixed(2));
    const floorFixedUsd = Number((0.001 * startAcct).toFixed(2));
    const floorSafetyBuf = Number((0.002 * startAcct).toFixed(2));
    const isFloorPaused = useFloorRule && !isBreached && maxDdRoomLeft <= floorStopRoom;
    const inFloorRecovery = useFloorRule && !isBreached && !isFloorPaused && maxDdRoomLeft <= floorReviewRoom;

    const safeDailyPool = Math.max(0, dailyRoomLeft * 0.86 - openCommittedRiskUsd * 1.16);
    const maxSafeUsd = isFloorPaused
      ? 0
      : (useDailyShield
        ? Math.max(0, Math.min(safeDailyPool * 0.44, uncommittedMaxDdRoom / 4))
        : Math.max(0, Math.min(uncommittedDailyRoom / 2, uncommittedMaxDdRoom / 4)));
    let safeRiskUsd = Math.max(0, Math.min(baseRiskUsd, maxSafeUsd));
    if (inFloorRecovery) {
      const recCap = Math.max(0, Math.min(maxSafeUsd, uncommittedMaxDdRoom - floorSafetyBuf));
      safeRiskUsd = Math.max(0, Math.min(floorFixedUsd, recCap));
    }
    const effectiveRoomLeft = Math.min(uncommittedDailyRoom, uncommittedMaxDdRoom);
    const limitingFloorLbl = uncommittedMaxDdRoom <= uncommittedDailyRoom ? "uncommitted DD left" : "uncommitted daily left";
    const safeStopsLeft = safeRiskUsd > 0 ? effectiveRoomLeft / safeRiskUsd : 0;
    const lossesLeftToday = baseRiskUsd > 0 ? uncommittedDailyRoom / baseRiskUsd : 0;
    const wildcardReadyThreshold = Number(Math.min(150, 0.5 * maxDdUsd).toFixed(2));
    const wildcardUnlocked = !isBreached && !isFloorPaused && maxDdRoomLeft >= wildcardReadyThreshold;

    return {
      plan,
      startAcct,
      totalEnteredPnl,
      offset,
      liveBalance,
      todayPnl,
      dayResetBalance,
      dailyLimitUsd,
      dailyFloor,
      dailyRoomLeft,
      dailyUsedPct,
      maxDdUsd,
      staticFloor,
      maxDdRoomLeft,
      maxDdUsedPct,
      targetUsd,
      toTargetUsd,
      openCommittedRiskUsd,
      uncommittedDailyRoom,
      uncommittedMaxDdRoom,
      wildcardReadyThreshold,
      wildcardUnlocked,
      isBreached,
      useFloorRule,
      floorReviewRoom,
      floorStopRoom,
      floorFixedUsd,
      floorSafetyBuf,
      inFloorRecovery,
      isFloorPaused,
      baseRiskUsd,
      effRiskPct,
      tierLabel,
      useDailyShield,
      useScaleDown: useDailyShield,
      maxSafeUsd,
      safeRiskUsd,
      effectiveRoomLeft,
      limitingFloorLbl,
      safeStopsLeft,
      lossesLeftToday,
      resetCountdown,
    };
  }

  function evaluateNightly3Plus1(dateKey, boStatus = null, extraCandidate = null) {
    const st = boStatus || computeBreakoutStatus();
    const rosterKeys = getActiveRosterKeys();
    const dkNum = Number(dateKey);
    const list = state.trades.filter((t) => Number(t.dateKey) === dkNum && !isSkippedTrade(t));
    if (extraCandidate && !list.some((t) => !t.practiceDrill && t.market === extraCandidate.market)) {
      list.push(extraCandidate);
    }

    const practiceRows = list.filter((t) => t.practiceDrill);
    const realList = list.filter((t) => !t.practiceDrill);

    const sorted = [...realList].sort((a, b) => {
      const da = (a.decision || "ENTERED") === "ENTERED" ? 0 : 1;
      const db = (b.decision || "ENTERED") === "ENTERED" ? 0 : 1;
      if (da !== db) return da - db;
      if (da === 0) return String(a.timePt || "").localeCompare(String(b.timePt || ""));
      const ra = rosterKeys.indexOf(a.market);
      const rb = rosterKeys.indexOf(b.market);
      const ia = ra >= 0 ? ra : 999;
      const ib = rb >= 0 ? rb : 999;
      if (ia !== ib) return ia - ib;
      const tc = String(a.timePt || "").localeCompare(String(b.timePt || ""));
      return tc !== 0 ? tc : String(a.market || "").localeCompare(String(b.market || ""));
    });

    const priorOpenMode = isHolidayPaperRepDate(dkNum) ? "PAPER" : state.mode;
    const priorOpenSymbols = new Set();
    for (const t of state.trades) {
      const dec = t.decision || (t.outcome === "SKIPPED" ? "SKIPPED" : "ENTERED");
      if (dec === "ENTERED" && t.outcome === "OPEN" && t.actualNetDollars == null && Number(t.dateKey) < dkNum && t.mode === priorOpenMode) {
        priorOpenSymbols.add(t.market);
      }
    }

    const catCnt = { metal: 0, stock: 0, crypto: 0 };
    let wildUsed = false;
    let firstCryptoDir = null;
    let takenCnt = 0;
    let pendingCommittedUsd = 0;
    const decisions = new Map();
    for (const pt of practiceRows) {
      decisions.set(pt.id, {
        allowed: true,
        slotType: "PRIMARY",
        badge: "🎯 PRACTICE · PAPER",
        reason: "Safe PAPER practice drill — zero effect on LIVE balance or 3+1 slots",
        nightOrder: 1,
        slotMult: 1.0,
        priorPendingUsd: 0,
      });
    }
    const useDailyShield = state.dailyShield !== false;
    const useRule4 = Boolean(state.rule4OppDir);

    for (const t of sorted) {
      const dec = t.decision || (t.outcome === "SKIPPED" ? "SKIPPED" : "ENTERED");
      const cat = getMarketCategory(t.market);
      if (dec === "ENTERED") {
        const isWild = catCnt[cat] >= 1;
        if (isWild) wildUsed = true;
        if (cat === "crypto" && !firstCryptoDir && t.direction) firstCryptoDir = t.direction;
        catCnt[cat]++;
        takenCnt++;
        decisions.set(t.id, {
          allowed: true,
          slotType: isWild ? "WILDCARD" : "PRIMARY",
          badge: isWild ? "WILDCARD #4" : `1 ${cat.toUpperCase()}`,
          reason: "",
          nightOrder: takenCnt,
          slotMult: 1.0,
          priorPendingUsd: pendingCommittedUsd,
        });
        continue;
      }
      if (isHolidayPauseDate(dkNum)) {
        decisions.set(t.id, {
          allowed: false,
          slotType: "BLOCKED",
          badge: "HOLIDAY PAUSE",
          reason: "Holiday Pause (Dec 24 - Jan 2) — archived for paper tracking",
        });
      } else if (isWeekendDateKey(dkNum) && state.weekendSignals === false) {
        decisions.set(t.id, {
          allowed: false,
          slotType: "BLOCKED",
          badge: "WEEKEND OFF",
          reason: "Weekend signals OFF (Fri/Sat) — trading resumes Sun 5:00 p.m. PT",
        });
      } else if (isWeekendDateKey(dkNum) && !MARKET_LIMITS[t.market]?.isCrypto) {
        decisions.set(t.id, {
          allowed: false,
          slotType: "BLOCKED",
          badge: "WEEKEND CRYPTO-ONLY",
          reason: "Weekend Signals (Fri/Sat) allow 24/7 Crypto only — Stocks & Metals resume Sun 5:00 p.m. PT",
        });
      } else if (
        t.auto &&
        Array.isArray(liveRadarCache) &&
        liveRadarCache.length > 0 &&
        (dkNum === Engine.vancouverParts(Date.now()).dateKey || t.outcome === "OPEN") &&
        !rosterKeys.includes(t.market)
      ) {
        decisions.set(t.id, {
          allowed: false,
          slotType: "BLOCKED",
          badge: "NOT IN TOP-4",
          reason: `${t.market} is outside Tonight's Top-4 (${rosterKeys.join(", ")}) — benched/cooling`,
        });
      } else if (st.isFloorPaused) {
        decisions.set(t.id, {
          allowed: false,
          slotType: "BLOCKED",
          badge: "FLOOR PAUSE",
          reason: `Floor Rule (≤$${(st.staticFloor + st.floorStopRoom).toFixed(0)} / ≤$${st.floorStopRoom.toFixed(0)} DD left) — stop & review forward log`,
        });
      } else if (takenCnt >= 4) {
        decisions.set(t.id, {
          allowed: false,
          slotType: "BLOCKED",
          badge: "3+1 CAP",
          reason: "Max 4 trades/night reached",
        });
      } else if (priorOpenSymbols.has(t.market)) {
        decisions.set(t.id, {
          allowed: false,
          slotType: "BLOCKED",
          badge: "OPEN RUNNER",
          reason: `${t.market} 48h runner still open (Breakout 1-way netting — wait for exit)`,
        });
      } else {
        if (state.skipPlainC !== false && getTradeGradeInfo(t).grade === "C") {
          decisions.set(t.id, {
            allowed: false,
            slotType: "BLOCKED",
            badge: "PLAIN C OFF",
            reason: "Plain Grade C (>7:00 PM PT without 24h Metal Sweep) — auto-skipped",
          });
          continue;
        }
        const earnGuard = getStockEarningsGuard(t.market, dkNum);
        if (!earnGuard.allowed) {
          decisions.set(t.id, {
            allowed: false,
            slotType: "BLOCKED",
            badge: "PRE-EARNINGS SKIP",
            reason: earnGuard.reason,
          });
          continue;
        }
        const postEarnCaut = earnGuard.action === "CAUTION_POST_EARNINGS";
        const earnNote = earnGuard.reason || "";
        if (catCnt[cat] === 0) {
          if (cat === "crypto" && !firstCryptoDir && t.direction) firstCryptoDir = t.direction;
          catCnt[cat]++;
          takenCnt++;
          const rowSlot = {
            allowed: true,
            slotType: "PRIMARY",
            badge: `1 ${cat.toUpperCase()}`,
            reason: earnNote,
            postEarningsCaution: postEarnCaut,
            earnAction: earnGuard.action,
            nightOrder: takenCnt,
            slotMult: 1.0,
            priorPendingUsd: Number(pendingCommittedUsd.toFixed(2)),
          };
          decisions.set(t.id, rowSlot);
          if (useDailyShield && Number(t.entry) > 0 && Number(t.stop) > 0) {
            pendingCommittedUsd += calcSuggestedTradeRisk(t, st, rowSlot).suggestedUsd;
          }
        } else if (useRule4 && cat === "crypto" && st.wildcardUnlocked && !wildUsed && firstCryptoDir && t.direction && t.direction === firstCryptoDir) {
          decisions.set(t.id, {
            allowed: false,
            slotType: "BLOCKED",
            badge: "SAME-DIR CRYPTO",
            reason: `Rule #4: 2nd crypto requires opposite direction (1 LONG + 1 SHORT; already ${firstCryptoDir} tonight)`,
          });
        } else if (st.wildcardUnlocked && !wildUsed) {
          catCnt[cat]++;
          wildUsed = true;
          takenCnt++;
          const rowSlot = {
            allowed: true,
            slotType: "WILDCARD",
            badge: "WILDCARD #4",
            reason: earnNote || `Uses #4 Wildcard slot (cushion >= $${st.wildcardReadyThreshold.toFixed(0)})`,
            postEarningsCaution: postEarnCaut,
            earnAction: earnGuard.action,
            nightOrder: takenCnt,
            slotMult: 1.0,
            priorPendingUsd: Number(pendingCommittedUsd.toFixed(2)),
          };
          decisions.set(t.id, rowSlot);
          if (useDailyShield && Number(t.entry) > 0 && Number(t.stop) > 0) {
            pendingCommittedUsd += calcSuggestedTradeRisk(t, st, rowSlot).suggestedUsd;
          }
        } else {
          decisions.set(t.id, {
            allowed: false,
            slotType: "BLOCKED",
            badge: "3+1 CAP",
            reason: st.wildcardUnlocked
              ? "Wildcard already used tonight"
              : `Tight cushion (<$${st.wildcardReadyThreshold.toFixed(0)}): max 1 ${cat}/night`,
          });
        }
      }
    }
    return decisions;
  }

  function renderBreakoutGuard() {
    const grid = $("boDrawdownGrid");
    if (!grid) return;
    const st = computeBreakoutStatus();
    if ($("riskPct")) {
      if (state.autoTierScale !== false) {
        $("riskPct").value = st.effRiskPct;
        $("riskPct").disabled = true;
        $("riskPct").title = `Auto Tier active: ${st.tierLabel} ($${st.baseRiskUsd.toFixed(2)} base) — uncheck "Auto Tier" to set manually (Daily Shield stays active)`;
      } else {
        $("riskPct").value = state.riskPct;
        $("riskPct").disabled = false;
        $("riskPct").title = "Manual Risk % per trade";
      }
    }
    const pnlSign = st.liveBalance - st.startAcct >= 0 ? "+" : "-";
    const pnlAbs = Math.abs(st.liveBalance - st.startAcct).toFixed(2);
    const dailyBarCls = st.dailyUsedPct >= 75 ? "danger" : st.dailyUsedPct >= 45 ? "warn" : "ok";
    const ddBarCls = st.isBreached || st.maxDdUsedPct >= 75 ? "danger" : st.maxDdUsedPct >= 45 ? "warn" : "ok";
    const riskWarn = st.safeRiskUsd < st.baseRiskUsd - 0.01;
    const openNote = st.openCommittedRiskUsd > 0 ? ` · Open risk -$${st.openCommittedRiskUsd.toFixed(2)} deducted` : "";
    const shieldNote = st.useDailyShield ? " · Daily Shield (44%)" : " · ⚠ Shield OFF";
    const floorNote = st.inFloorRecovery
      ? ` · ⚠ FLOOR REVIEW (≤$${(st.staticFloor + st.floorReviewRoom).toFixed(0)}): Fixed $${st.floorFixedUsd.toFixed(2)} recovery (stops ≤$${(st.staticFloor + st.floorStopRoom).toFixed(0)})`
      : "";
    const modeNote = (st.wildcardUnlocked
      ? "3+1 Wildcard READY"
      : `3+1 Tight (<$${st.wildcardReadyThreshold.toFixed(0)}) · Max 1/cat`) + shieldNote + floorNote;
    const beforeFeeSafeUsd = (st.isBreached || st.isFloorPaused) ? 0 : Number((st.safeRiskUsd * 0.90).toFixed(2));
    const beforeFeeBaseUsd = Number((st.baseRiskUsd * 0.90).toFixed(2));
    const feeSwapDesc = `Before fees for Breakout (max $${st.safeRiskUsd.toFixed(2)} after auto fees: Stk/Met 0.02%/side · Crypto 0.04%/side + 0.033%/d swap)`;
    const baseDesc = state.autoTierScale !== false
      ? `Auto Tier ${esc(st.tierLabel)}`
      : `${Number(state.riskPct || 0.50).toFixed(2)}% of live balance`;
    const riskSubHtml = st.isBreached
      ? `Static floor breached ($${st.staticFloor.toFixed(2)}) · Pause live entries`
      : (st.isFloorPaused
        ? `⚠ FLOOR PAUSED (≤$${(st.staticFloor + st.floorStopRoom).toFixed(0)} / $${st.maxDdRoomLeft.toFixed(2)} DD left) · Stop &amp; review forward log`
        : (st.inFloorRecovery
          ? `${feeSwapDesc} · <strong>FLOOR REVIEW (Fixed $${st.floorFixedUsd.toFixed(2)} recovery)</strong> · <strong>${st.safeStopsLeft.toFixed(1)}x</strong> stops in $${st.effectiveRoomLeft.toFixed(2)} ${st.limitingFloorLbl}${openNote} · ${modeNote}`
          : (st.baseRiskUsd > st.effectiveRoomLeft
            ? `${feeSwapDesc} · 1/4 of $${st.effectiveRoomLeft.toFixed(2)} ${st.limitingFloorLbl} · <strong>${st.safeStopsLeft.toFixed(1)}x</strong> safe stops left${openNote} · ${modeNote}`
            : (riskWarn
              ? `${feeSwapDesc} · Capped from <span class="copy-px mono" data-copy="${beforeFeeBaseUsd.toFixed(2)}" title="Click to copy $${beforeFeeBaseUsd.toFixed(2)}">$${beforeFeeBaseUsd.toFixed(2)}</span> (1/4 buf) · <strong>${st.safeStopsLeft.toFixed(1)}x</strong> safe stops in $${st.effectiveRoomLeft.toFixed(2)} ${st.limitingFloorLbl}${openNote} · ${modeNote}`
              : `${feeSwapDesc} · ${baseDesc} · <strong>${st.safeStopsLeft.toFixed(1)}x</strong> stops in $${st.effectiveRoomLeft.toFixed(2)} ${st.limitingFloorLbl}${openNote} · ${modeNote}`))));

    const ddLeftTxt = st.isBreached
      ? "$0.00 left (FLOOR HIT)"
      : (st.isFloorPaused ? `$${st.maxDdRoomLeft.toFixed(2)} left (FLOOR PAUSE)` : `$${st.maxDdRoomLeft.toFixed(2)} left`);
    const pillTxt = (st.isBreached || st.isFloorPaused)
      ? "Paused $0.00"
      : `${riskWarn ? "Safe " : ""}$${beforeFeeSafeUsd.toFixed(2)} <span class="copy-ico">⧉</span>`;
    const briefRiskHtml = st.isBreached
      ? `Static floor breached (\$${st.staticFloor.toFixed(2)}) · Pause entries`
      : (st.isFloorPaused
        ? `⚠ FLOOR PAUSED (≤$${(st.staticFloor + st.floorStopRoom).toFixed(0)} / $${st.maxDdRoomLeft.toFixed(2)} left)`
        : `Max $${st.safeRiskUsd.toFixed(2)} incl. fees · <strong>${st.safeStopsLeft.toFixed(1)}x</strong> stops · ${st.inFloorRecovery ? `FLOOR $${st.floorFixedUsd.toFixed(0)}/tr` : (st.wildcardUnlocked ? "3+1 Ready" : "Max 1/cat")}${st.useDailyShield ? " · Shield ON" : " · ⚠ Shield OFF"}`);

    renderTonightLineupStrip();
    renderEarningsAlertBanner();

    const acctIdBadge = (state.boAccountId || window.BREAKOUT_LIVE_ACCOUNT?.accountId)
      ? ` · <span class="mono">#${esc(state.boAccountId || window.BREAKOUT_LIVE_ACCOUNT.accountId)}</span>`
      : "";

    grid.innerHTML = `
      <div class="dd-card">
        <div class="dd-lbl">Live Balance (${esc(st.plan.name)})${acctIdBadge}</div>
        <div class="dd-val ${st.liveBalance >= st.startAcct ? "good" : "bad"}">$${st.liveBalance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
        <div class="dd-sub">Net: <strong class="${st.liveBalance >= st.startAcct ? "good" : "bad"}">${pnlSign}$${pnlAbs}</strong> · Target ($${st.targetUsd.toLocaleString(undefined, { maximumFractionDigits: 0 })}): <strong>$${st.toTargetUsd.toFixed(2)} left</strong></div>
      </div>
      <div class="dd-card">
        <div class="dd-lbl">Daily Loss Buffer (${st.plan.dailyPct}% · resets 17:30 PT)</div>
        <div class="dd-val ${!st.isBreached && st.dailyRoomLeft > st.baseRiskUsd * 2 ? "good" : "bad"}">$${st.dailyRoomLeft.toFixed(2)} left</div>
        <div class="dd-meter"><div class="dd-bar ${dailyBarCls}" style="width:${st.dailyUsedPct.toFixed(1)}%"></div></div>
        <div class="dd-sub">Floor: $${st.dailyFloor.toFixed(2)} · Today: ${st.todayPnl >= 0 ? "+" : "-"}$${Math.abs(st.todayPnl).toFixed(2)} · Reset in ${st.resetCountdown}</div>
      </div>
      <div class="dd-card">
        <div class="dd-lbl">Max Static Drawdown (${st.plan.maxDdPct}%)</div>
        <div class="dd-val ${!st.isBreached && st.maxDdRoomLeft > st.baseRiskUsd * 3 ? "good" : "bad"}">${ddLeftTxt}</div>
        <div class="dd-meter"><div class="dd-bar ${ddBarCls}" style="width:${st.maxDdUsedPct.toFixed(1)}%"></div></div>
        <div class="dd-sub">Permanent floor: $${st.staticFloor.toFixed(2)} (${st.maxDdUsedPct.toFixed(1)}% used)</div>
      </div>
      <div class="dd-card">
        <div class="dd-lbl">Breakout Risk $ (Before Fees)</div>
        <div><button type="button" class="risk-pill ${st.isBreached || st.isFloorPaused || riskWarn ? "warn" : "ok"} mono" data-copy="${(st.isBreached || st.isFloorPaused) ? "0.00" : beforeFeeSafeUsd.toFixed(2)}" title="Click to copy $${(st.isBreached || st.isFloorPaused) ? "0.00" : beforeFeeSafeUsd.toFixed(2)} before-fee Breakout risk (holds back ~10% for trade + overnight fees)">${pillTxt}</button></div>
        <div class="dd-sub dd-sub-brief">${briefRiskHtml}</div>
        <div class="dd-sub dd-sub-detail">${riskSubHtml}</div>
      </div>
    `;
  }

  $("boDrawdownGrid")?.addEventListener("click", (e) => {
    const copyEl = e.target.closest("[data-copy]");
    if (!copyEl) return;
    const val = copyEl.dataset.copy;
    copyTextReliable(val).then((ok) => {
      if (!ok) return;
      const origHtml = copyEl.innerHTML;
      copyEl.classList.add("copied");
      if (copyEl.classList.contains("risk-pill")) copyEl.innerHTML = `✓ Copied $${esc(val)}`;
      setTimeout(() => {
        copyEl.classList.remove("copied");
        if (copyEl.classList.contains("risk-pill")) copyEl.innerHTML = origHtml;
      }, 1200);
    });
  });

  function getTradeRiskDollars(t) {
    if (t.userCustomRisk && t.customRiskDollars != null && t.customRiskDollars !== "" && Number.isFinite(Number(t.customRiskDollars)) && Number(t.customRiskDollars) > 0) {
      return Number(t.customRiskDollars);
    }
    if (Number(t.boActualRiskUsd) > 0) {
      return Number(t.boActualRiskUsd);
    }
    if (t.lockedAtEnter && Number(t.lockedRiskUsd) > 0) {
      return Number(t.lockedRiskUsd);
    }
    const baseAcct = Number(t.acctSize || state.acctSize || 2500);
    const liveBal = t.acctSize ? baseAcct : Math.max(100, baseAcct + Number(state.boBalanceOffset || 0));
    return liveBal * (Number(t.riskPct || state.riskPct || 0.75) / 100);
  }

  function computeTradeResult(t) {
    const dir = t.direction === "LONG" ? 1 : -1;
    const sigEntry = Number(t.entry);
    const fill = Number(t.fill || t.entry);
    const stop = Number(t.stop);
    const target = Number(t.target);
    const riskPts = dir * (fill - stop);
    const defaultRiskDollars = getTradeRiskDollars(t);
    const hasCustomRisk = Boolean(t.userCustomRisk && t.customRiskDollars != null && t.customRiskDollars !== "" && Number(t.customRiskDollars) > 0);
    const hasActualUsd = t.actualNetDollars != null && t.actualNetDollars !== "" && Number.isFinite(Number(t.actualNetDollars));
    const hasActualFee = t.actualFeeDollars != null && t.actualFeeDollars !== "" && Number.isFinite(Number(t.actualFeeDollars));

    if (t.outcome === "SKIPPED") {
      return { rawR: null, netR: null, netDollars: null, feeDollars: null, estFeeDollars: null, estNetDollars: null, riskDollars: defaultRiskDollars, hasCustomRisk, slippageR: 0, isActualUsd: false, hasActualFee: false };
    }

    let estRawR = null;
    let estNetR = null;
    let estNetDollars = null;
    let estFeeDollars = null;
    const slippageR = riskPts > 0 ? (dir * (sigEntry - fill)) / riskPts : 0;

    if (riskPts > 0 && t.outcome !== "OPEN") {
      let exitPrice = Number(t.exitPrice);
      if (t.outcome === "WIN") exitPrice = target;
      else if (t.outcome === "LOSS") exitPrice = stop;
      if (Number.isFinite(exitPrice)) {
        estRawR = (dir * (exitPrice - fill)) / riskPts;
        const feeProf = getMarketFeeProfile(t.market);
        const feeR = ((fill + exitPrice) * feeProf.sideFeeRate + fill * (t.outcome === "LOSS" ? feeProf.swapRate : feeProf.swapRate * 0.5)) / riskPts;
        estFeeDollars = feeR * defaultRiskDollars;
        estNetR = estRawR - feeR;
        estNetDollars = estNetR * defaultRiskDollars;
      }
    }

    if (hasActualUsd) {
      const netDollars = Number(t.actualNetDollars);
      const feeDollars = hasActualFee ? Math.abs(Number(t.actualFeeDollars)) : 0;
      const grossDollars = netDollars + feeDollars;

      let chartRawR = null;
      if (t.outcome === "LOSS" || (netDollars < 0 && (t.outcome === "OPEN" || estRawR == null || estRawR >= 0))) {
        chartRawR = -1.0;
      } else if (t.outcome === "WIN" || (netDollars > 0 && (t.outcome === "OPEN" || estRawR == null || estRawR <= 0))) {
        chartRawR = Number(t.tpR) || (riskPts > 0 ? (dir * (target - fill)) / riskPts : 2.0);
      } else if (estRawR != null && Math.abs(estRawR) >= 0.15) {
        chartRawR = estRawR;
      }

      let effectiveRisk1R = defaultRiskDollars;
      if (hasCustomRisk) {
        effectiveRisk1R = Number(t.customRiskDollars);
      } else if (Number(t.boActualRiskUsd) > 0) {
        effectiveRisk1R = Number(t.boActualRiskUsd);
      } else if (chartRawR != null && grossDollars / chartRawR > 0) {
        effectiveRisk1R = grossDollars / chartRawR;
      }

      const netR = effectiveRisk1R > 0 ? netDollars / effectiveRisk1R : 0;
      const rawR = effectiveRisk1R > 0 ? grossDollars / effectiveRisk1R : netR;
      return {
        rawR,
        netR,
        netDollars,
        feeDollars: hasActualFee ? feeDollars : estFeeDollars,
        estFeeDollars,
        estNetDollars,
        riskDollars: effectiveRisk1R,
        hasCustomRisk,
        slippageR: 0,
        isActualUsd: true,
        hasActualFee,
      };
    }

    return {
      rawR: estRawR,
      netR: estNetR,
      netDollars: estNetDollars,
      feeDollars: hasActualFee ? Math.abs(Number(t.actualFeeDollars)) : estFeeDollars,
      estFeeDollars,
      estNetDollars,
      riskDollars: defaultRiskDollars,
      hasCustomRisk,
      slippageR,
      isActualUsd: false,
      hasActualFee,
    };
  }

  $("tradeForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const id = $("editId").value || `tr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const entry = Number($("fEntry").value);
    const fill = $("fFill").value ? Number($("fFill").value) : entry;
    const stop = Number($("fStop").value);
    const target = Number($("fTarget").value);

    const trade = {
      id,
      mode: $("fMode").value,
      market: $("fMarket").value,
      direction: $("fDir").value,
      timePt: $("fTime").value.trim() || Engine.vancouverParts(Date.now()).label,
      entry,
      fill,
      stop,
      target,
      emaAgree: Number($("fAgree").value),
      beyondAtr: $("fBeyond").value !== "" ? Number($("fBeyond").value) : null,
      gapAge: $("fGapAge").value !== "" ? Number($("fGapAge").value) : null,
      outcome: $("fOutcome").value,
      exitPrice: $("fExit").value !== "" ? Number($("fExit").value) : null,
      customRiskDollars: $("fRiskUsd") && $("fRiskUsd").value !== "" ? Number($("fRiskUsd").value) : null,
      actualNetDollars: $("fActualUsd") && $("fActualUsd").value !== "" ? Number($("fActualUsd").value) : null,
      actualFeeDollars: $("fFeeUsd") && $("fFeeUsd").value !== "" ? Math.abs(Number($("fFeeUsd").value)) : null,
      acctSize: Number($("acctSize").value || 25000),
      riskPct: Number($("riskPct").value || 0.5),
      feePct: getMarketFeeProfile($("fMarket").value).sideFeePct,
      rules: {
        first: $("cFirst").checked,
        market: $("cMarket").checked,
        wick: $("cWick").checked,
        noBe: $("cNoBe").checked,
      },
      notes: $("fNotes").value.trim(),
    };

    const idx = state.trades.findIndex((x) => x.id === id);
    const parsedSwp = $("tradeForm").dataset.swept24h;
    if (parsedSwp === "1") {
      trade.swept24h = true;
    } else if (parsedSwp === "0") {
      trade.swept24h = false;
    } else if (idx >= 0 && state.trades[idx].swept24h !== undefined) {
      trade.swept24h = Boolean(state.trades[idx].swept24h);
    } else {
      trade.swept24h = false;
    }
    const merged = idx >= 0 ? { ...state.trades[idx], ...trade } : trade;
    if ((merged.outcome !== "OPEN" && merged.outcome !== "SKIPPED") || merged.actualNetDollars != null) {
      if (!merged.closedTs) merged.closedTs = Date.now();
    } else if (merged.outcome === "OPEN" && merged.actualNetDollars == null) {
      delete merged.closedTs;
    }
    const fRiskPts = (merged.direction === "LONG" ? 1 : -1) * (Number(merged.fill || merged.entry) - Number(merged.stop));
    if (fRiskPts > 0 && Number(merged.target) > 0) {
      merged.tpR = Number((((merged.direction === "LONG" ? 1 : -1) * (Number(merged.target) - Number(merged.fill || merged.entry))) / fRiskPts).toFixed(4));
    }
    if ((merged.decision || (merged.outcome === "SKIPPED" ? "SKIPPED" : "ENTERED")) === "ENTERED") {
      freezeTradeOnEnter(merged, null, true);
    }
    if (idx >= 0) state.trades[idx] = merged;
    else state.trades.unshift(merged);

    saveState();
    resetForm();
    renderAll();
  });

  function formatBreakoutQty(market, qty) {
    if (!Number.isFinite(qty) || qty <= 0) return "0";
    const dec = market === "SILVER" ? 1 : (market === "GOLD" || market === "ETH" || market === "BTC") ? 4 : 2;
    const factor = 10 ** dec;
    const floored = Math.floor(qty * factor + 1e-9) / factor;
    return floored.toFixed(dec);
  }

  async function copyTextReliable(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_) {}
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch (_) {
      return false;
    }
  }

  function getTradeGradeInfo(t) {
    const lim = MARKET_LIMITS[t?.market];
    const mktArg = lim?.isCrypto ? "CRYPTO" : String(t?.market || "");
    const swept = Boolean(t?.swept24h);
    const applySweep = state.metalSweepBoost !== false && swept;
    if (typeof Engine.gradeAsianFvgSignal === "function") {
      const base = Engine.gradeAsianFvgSignal(t?.timePt || "18:00", null, Number(t?.emaAgree ?? 0), mktArg, false);
      const eff = applySweep
        ? Engine.gradeAsianFvgSignal(t?.timePt || "18:00", null, Number(t?.emaAgree ?? 0), mktArg, true)
        : base;
      const promoted = eff.grade !== base.grade || eff.riskMult !== base.riskMult;
      return {
        grade: eff.grade,
        riskMult: eff.riskMult,
        baseGrade: base.grade,
        baseRiskMult: base.riskMult,
        swept24h: swept,
        promoted,
        gradeLabel: promoted ? `${base.grade} → ${eff.grade}` : eff.grade,
      };
    }
    return { grade: "A", riskMult: 1.0, baseGrade: "A", baseRiskMult: 1.0, swept24h: swept, promoted: false, gradeLabel: "A" };
  }

  function calcSuggestedTradeRisk(t, boStatus, slotInfo = undefined) {
    const baseUsd = boStatus.baseRiskUsd;
    const gInfo = getTradeGradeInfo(t);
    const useGraded = state.useGradedRisk !== false;
    const useDailyShield = state.dailyShield !== false;
    const effSlot = slotInfo !== undefined
      ? slotInfo
      : (t?.dateKey && t?.id && Number(t.dateKey) >= AUTO_ACTIVE_START_DATEKEY && !isSkippedTrade(t)
        ? evaluateNightly3Plus1(t.dateKey, boStatus, t).get(t.id)
        : null);
    const slotMult = 1.0;
    const priorPend = (useDailyShield && effSlot && effSlot.priorPendingUsd > 0) ? effSlot.priorPendingUsd : 0;

    if (boStatus.isFloorPaused) {
      return { suggestedUsd: 0, baseUsd, slotMult, nightOrder: effSlot?.nightOrder || 1, reason: "floor pause", grade: gInfo.grade, gradeMult: gInfo.riskMult, gradeLabel: gInfo.gradeLabel, promoted: gInfo.promoted, swept24h: gInfo.swept24h };
    }

    let guardCapUsd = boStatus.maxSafeUsd != null ? boStatus.maxSafeUsd : boStatus.safeRiskUsd;
    if (useDailyShield) {
      const totCommitted = boStatus.openCommittedRiskUsd + priorPend;
      const slotDailyPool = Math.max(0, boStatus.dailyRoomLeft * 0.86 - totCommitted * 1.16);
      const slotStaticCap = Math.max(0, boStatus.maxDdRoomLeft - totCommitted) / 4;
      guardCapUsd = Math.max(0, Math.min(slotDailyPool * 0.44, slotStaticCap));
    }

    let suggestedUsd;
    const reasons = [];
    if (boStatus.inFloorRecovery) {
      const totCommitted = boStatus.openCommittedRiskUsd + priorPend;
      const recCap = Math.max(0, Math.min(guardCapUsd, boStatus.maxDdRoomLeft - totCommitted - (boStatus.floorSafetyBuf || 20)));
      suggestedUsd = Math.min(boStatus.floorFixedUsd || 10, recCap);
      reasons.push(`floor $${(boStatus.floorFixedUsd || 10).toFixed(0)} recovery`);
    } else {
      const slotRefUsd = Math.min(baseUsd, guardCapUsd);
      suggestedUsd = useGraded ? Math.min(guardCapUsd, slotRefUsd * gInfo.riskMult) : slotRefUsd;
      if (useGraded && gInfo.promoted) {
        reasons.push(`${gInfo.baseGrade}→${gInfo.grade} ${gInfo.riskMult.toFixed(2)}x (24h sweep)`);
      } else if (useGraded && gInfo.riskMult !== 1.0) {
        reasons.push(`${gInfo.grade} ${gInfo.riskMult.toFixed(2)}x`);
      }
      if (state.silverCaution65 && t?.market === "SILVER") {
        suggestedUsd *= 0.65;
        reasons.push("Silver 0.65x");
      }
      suggestedUsd = Math.min(guardCapUsd, Math.max(0, suggestedUsd));
      if (suggestedUsd < baseUsd - 0.01 && !reasons.length) reasons.push("dd cap");
    }

    const lim = MARKET_LIMITS[t.market];
    const dir = t.direction === "LONG" ? 1 : -1;
    const entry = Number(t.fill || t.entry);
    const stop = Number(t.stop);
    const chartEntry = Number(t.entry || entry);
    const liveDist = dir * (entry - stop);
    const chartDist = dir * (chartEntry - stop);
    const riskPts = Math.max(chartDist > 0 ? chartDist : liveDist, liveDist);
    if (lim && entry > 0 && riskPts > 0) {
      const maxNotionalByAcct = Math.min(boStatus.liveBalance * lim.maxLev, lim.maxNotional);
      const maxUnits = maxNotionalByAcct / entry;
      const maxRiskByMarket = maxUnits * (riskPts + getStopFeeAndSwapPerUnit(entry, stop, t.market));
      if (suggestedUsd > maxRiskByMarket) {
        suggestedUsd = Math.max(0, maxRiskByMarket);
        reasons.push(`${lim.maxLev}x cap`);
      }
    }
    return { suggestedUsd, baseUsd, slotMult, nightOrder: effSlot?.nightOrder || 1, reason: reasons.join(" · "), grade: gInfo.grade, gradeMult: gInfo.riskMult, gradeLabel: gInfo.gradeLabel, promoted: gInfo.promoted, swept24h: gInfo.swept24h };
  }

  function calcBreakoutSize(t, suggestedUsd = null) {
    const dir = t.direction === "LONG" ? 1 : -1;
    const entry = Number(t.fill || t.entry);
    const sigEntry = Number(t.entry || entry);
    const stop = Number(t.stop);
    const liveDist = dir * (entry - stop);
    const chartDist = dir * (sigEntry - stop);
    const riskPts = Math.max(chartDist > 0 ? chartDist : liveDist, liveDist);
    if (!Number.isFinite(entry) || !Number.isFinite(stop) || entry <= 0 || liveDist <= 0) return null;
    const acct = Number(t.acctSize || state.acctSize || 2500);
    const stopFeePerUnit = getStopFeeAndSwapPerUnit(entry, stop, t.market);
    const totalRiskPerUnit = riskPts + stopFeePerUnit;
    const hasCustom = Boolean(t.userCustomRisk && t.customRiskDollars != null && t.customRiskDollars !== "" && Number(t.customRiskDollars) > 0);
    const riskDollars = hasCustom ? Number(t.customRiskDollars) : (suggestedUsd != null ? suggestedUsd : getTradeRiskDollars(t));
    const qty = totalRiskPerUnit > 0 ? riskDollars / totalRiskPerUnit : 0;
    const notional = qty * entry;
    const lev = notional / acct;
    const priceRiskDollars = qty * liveDist;
    const estStopFeeDollars = qty * stopFeePerUnit;
    return { qty, notional, lev, riskDollars, priceRiskDollars, estStopFeeDollars, slippageProtected: liveDist > chartDist + 1e-9 };
  }

  function isSkippedTrade(t) {
    const dec = t.decision || (t.outcome === "SKIPPED" ? "SKIPPED" : "ENTERED");
    return dec === "SKIPPED" || t.outcome === "SKIPPED";
  }

  function clearTradeLock(t) {
    delete t.lockedAtEnter;
    delete t.lockedRiskUsd;
    delete t.lockedQty;
    delete t.lockedNotional;
    delete t.lockedLev;
    if (!t.userCustomRisk) t.customRiskDollars = null;
  }

  function recalcActualRiskFromBoQty(t) {
    if (!t || !(Number(t.boQty) > 0)) return false;
    const qty = Number(t.boQty);
    const entry = Number(t.fill || t.entry || 0);
    const stop = Number(t.stop || 0);
    t.lockedQty = formatBreakoutQty(t.market, qty);
    if (entry > 0) t.lockedNotional = Math.round(qty * entry);
    if (entry > 0 && stop > 0) {
      const dist = Math.abs(entry - stop);
      if (dist > 0) {
        t.boActualRiskUsd = Number((dist * qty).toFixed(2));
        if (!t.userCustomRisk) {
          t.lockedRiskUsd = t.boActualRiskUsd;
          t.lockedAtEnter = true;
        }
        return true;
      }
    }
    return false;
  }

  function freezeTradeOnEnter(t, boStatus = null, force = false) {
    if (!t) return;
    if (t.lockedAtEnter && !force) return;
    if (!t.userCustomRisk && Number(t.boQty) > 0 && recalcActualRiskFromBoQty(t)) return;
    const st = boStatus || computeBreakoutStatus();
    const hasCustom = Boolean(t.userCustomRisk && t.customRiskDollars != null && t.customRiskDollars !== "" && Number(t.customRiskDollars) > 0);
    const sug = calcSuggestedTradeRisk(t, st);
    const riskUsd = hasCustom ? Number(t.customRiskDollars) : Number(sug.suggestedUsd.toFixed(2));
    const sz = calcBreakoutSize(t, riskUsd);
    t.lockedAtEnter = true;
    t.lockedRiskUsd = Number(riskUsd.toFixed(2));
    if (sz && !(Number(t.boQty) > 0)) {
      t.lockedQty = formatBreakoutQty(t.market, sz.qty);
      t.lockedNotional = Math.round(sz.notional);
      t.lockedLev = Number(sz.lev.toFixed(1));
    }
  }

  function evaluateLockedOpenTrade(t, bars15m, lim) {
    if (!Array.isArray(bars15m) || !bars15m.length || !t || t.outcome !== "OPEN") return false;
    const bars = bars15m.map(Engine.normalizeCandle).filter(Boolean).sort((a, b) => a.t - b.t);
    const dir = t.direction === "LONG" ? 1 : -1;
    const entry = Number(t.fill || t.entry);
    const stop = Number(t.stop);
    const target = Number(t.target);
    if (!(entry > 0 && stop > 0 && target > 0 && dir * (entry - stop) > 0)) return false;
    const sigBar = bars.find((b) => Engine.vancouverParts(b.t).label >= t.timePt);
    const startIdx = sigBar ? bars.indexOf(sigBar) + 1 : -1;
    if (startIdx < 0) return false;
    const sigDateKey = Engine.marketParts(sigBar.t, t.market).dateKey;
    const earnCut = getPreEarningsIntcCutoffInfo(t);
    const limit = Math.min(bars.length - 1, startIdx + 192);
    for (let j = startIdx; j <= limit; j++) {
      const b = bars[j];
      const hitS = dir > 0 ? b.l <= stop : b.h >= stop;
      const hitT = dir > 0 ? b.h >= target : b.l <= target;
      const barCloseTs = b.t + 15 * 60_000;
      if (hitS) { t.outcome = "LOSS"; t.exitPrice = stop; t.closedTs = barCloseTs; return true; }
      if (hitT) { t.outcome = "WIN"; t.exitPrice = target; t.closedTs = barCloseTs; return true; }
      const vpClose = Engine.vancouverParts(barCloseTs);
      if (earnCut && ((vpClose.dateKey === earnCut.cutoffDk && vpClose.hour >= earnCut.cutoffHour) || vpClose.dateKey > earnCut.cutoffDk)) {
        t.outcome = "TIME_6AM";
        t.exitPrice = b.c;
        t.closedTs = barCloseTs;
        t.preEarningsExit = true;
        return true;
      }
      if (lim && lim.cutoff != null) {
        const mClose = Engine.marketParts(barCloseTs, t.market);
        if (mClose.dateKey > sigDateKey && mClose.hour >= lim.cutoff) {
          t.outcome = "TIME_6AM";
          t.exitPrice = b.c;
          t.closedTs = barCloseTs;
          return true;
        }
      }
    }
    return false;
  }

  function renderEarningsAlertBanner(nowMs = Date.now()) {
    const eb = $("earningsAlertBanner");
    if (!eb) return;
    if (state.earningsGuard === false) {
      eb.hidden = true;
      eb.classList.remove("urgent");
      eb.innerHTML = "";
      return;
    }
    const vpNow = Engine.vancouverParts(nowMs);
    const todayDk = vpNow.dateKey;
    const isUrgentTime = vpNow.hour * 60 + vpNow.minute >= 12 * 60 + 30;
    const alerts = [];
    let urgent = false;

    for (const t of state.trades) {
      const dec = t.decision || (t.outcome === "SKIPPED" ? "SKIPPED" : "ENTERED");
      if (dec !== "ENTERED" || t.outcome !== "OPEN") continue;
      const cut = getPreEarningsIntcCutoffInfo(t);
      if (!cut) continue;
      if (todayDk >= cut.cutoffDk) {
        const pastCutoff = vpNow.hour >= cut.cutoffHour || todayDk > cut.cutoffDk;
        if (isUrgentTime && pastCutoff) {
          urgent = true;
          alerts.push(`🚨 <strong>URGENT BACKUP (12:30 PM PT): Close open ${esc(t.market)} ${esc(t.direction)} NOW</strong> before 1:00 PM PT earnings! (${esc(cut.reason)})`);
        } else {
          alerts.push(`⏰ <strong>PRE-EARNINGS 11:00 AM PT EXIT TODAY:</strong> Open <strong>${esc(t.market)} ${esc(t.direction)}</strong> must close by 11:00 AM PT (${esc(cut.reason)}).`);
        }
      } else if (addCalendarDaysDk(todayDk, 1) === cut.cutoffDk) {
        alerts.push(`📅 <strong>Open ${esc(t.market)} ${esc(t.direction)} Guarded:</strong> Auto time-exit set to 11:00 AM PT tomorrow (${esc(fmtDkIso(cut.cutoffDk))}).`);
      }
    }

    const activeKeys = getActiveRosterKeys();
    for (const sym of activeKeys) {
      if (getMarketCategory(sym) !== "stock") continue;
      const g = getStockEarningsGuard(sym, todayDk);
      if (g.action === "SKIP_PRE_EARNINGS") {
        alerts.push(`🛡 <strong>PRE-EARNINGS SKIP (${esc(sym)}):</strong> Tonight's T-1 setup is auto-skipped (${esc(fmtDkIso(g.targetDk))} · ${g.event?.estimatedWindow ? "est. window" : (g.event?.timingConfirmed ? g.event.timing : "unconfirmed time")}).`);
      } else if (g.action === "CAUTION_POST_EARNINGS") {
        alerts.push(`⚠ <strong>POST-EARNINGS (${esc(sym)}):</strong> Tonight's setup is allowed after release — confirm normal Breakout spread before entering.`);
      } else if (g.action === "AMC_TOMORROW") {
        alerts.push(`📅 <strong>${esc(sym)} Earnings Tomorrow (AMC):</strong> Any ${esc(sym)} entry tonight closes early at 11:00 AM PT tomorrow.`);
      }
    }

    const fomcToday = getFomcEventForDate(todayDk);
    const fomcTmrw = getFomcEventForDate(addCalendarDaysDk(todayDk, 1));
    if (fomcToday) {
      const nowMins = vpNow.hour * 60 + vpNow.minute;
      const relMins = fomcToday.releaseHourPt * 60;
      if (nowMins < relMins + 30) {
        const hasOpenEntered = state.trades.some((t) => (t.decision || (t.outcome === "SKIPPED" ? "SKIPPED" : "ENTERED")) === "ENTERED" && t.outcome === "OPEN");
        if (nowMins >= relMins - 25 && nowMins <= relMins + 15 && hasOpenEntered) urgent = true;
        if (fomcToday.hits11amCutoff) {
          alerts.push(`🏦 <strong>FED RATE DECISION TODAY (${esc(fomcToday.releaseTxt)}):</strong> Close open 11:00 AM trades 15 min early at <strong>${esc(fomcToday.earlyExitTxt)}</strong> (and check any 48h runner) before the 11:00 AM Fed whipsaw.`);
        } else {
          alerts.push(`🏦 <strong>FED RATE DECISION TODAY (${esc(fomcToday.releaseTxt)}):</strong> 11:00 AM trades close 1h before Fed; if holding an open 48h GOLD/INTC runner, review/protect before <strong>${esc(fomcToday.earlyExitTxt)}</strong>.`);
        }
      }
    } else if (fomcTmrw) {
      alerts.push(`🏦 <strong>FED DECISION TOMORROW (${esc(fmtDkIso(fomcTmrw.dk))} · ${esc(fomcTmrw.releaseTxt)}):</strong> ${fomcTmrw.hits11amCutoff ? `Plan manual early close at ${esc(fomcTmrw.earlyExitTxt)} tomorrow morning.` : `11:00 AM trades close 1h before Fed; watch any 48h GOLD/INTC runner by ${esc(fomcTmrw.earlyExitTxt)}.`}`);
    }

    if (!alerts.length) {
      eb.hidden = true;
      eb.classList.remove("urgent");
      eb.innerHTML = "";
      return;
    }
    eb.classList.toggle("urgent", urgent);
    eb.innerHTML = alerts.map((a) => `<div>${a}</div>`).join("");
    eb.hidden = false;
  }

  function upsertAutoSignals(marketKey, signals, cutoffMs, bars15m = null) {
    let added = 0;
    let updated = 0;
    const lim = MARKET_LIMITS[marketKey];
    const activeStartDk = Math.max(AUTO_ACTIVE_START_DATEKEY, Number(state.freshStartDateKey || 0));
    for (const s of signals) {
      if (s.t < cutoffMs) continue;
      const autoId = `auto_${marketKey}_${s.dateKey}`;
      const existing = state.trades.find((x) => x.id === autoId);
      if (!existing) {
        const isHol = isHolidayPauseDate(s.dateKey);
        const isPreStart = Number(s.dateKey) < activeStartDk;
        const isPaperRep = !isPreStart && !isHol && isHolidayPaperRepDate(s.dateKey);
        state.trades.push({
          id: autoId,
          auto: true,
          decision: (isPreStart || isHol) ? "SKIPPED" : "PENDING",
          mode: isPaperRep ? "PAPER" : state.mode,
          holidayPaperRep: isPaperRep,
          market: marketKey,
          direction: s.direction,
          timePt: s.timePt,
          dateKey: s.dateKey,
          entry: s.entry,
          fill: s.entry,
          stop: s.stop,
          target: s.target,
          tpR: s.tpR ?? 2.0,
          emaAgree: s.emaAgree ?? 0,
          swept24h: Boolean(s.swept24h),
          baseGrade: s.baseGrade || null,
          beyondAtr: s.beyondAtr ?? null,
          gapAge: 0,
          outcome: s.status || "OPEN",
          exitPrice: s.exitPrice ?? null,
          acctSize: state.acctSize,
          riskPct: state.riskPct,
          feePct: getMarketFeeProfile(marketKey).sideFeePct,
          rules: { first: true, market: true, wick: true, noBe: true },
          notes: isHol ? "Holiday Pause (Dec 24 - Jan 2) — archived for paper tracking" : (isPreStart ? "Pre-2027 fresh-journal archive" : (isPaperRep ? "Holiday Paper Speed-Rep (Dec 27 – Jan 2) — LIVE launches Sun Jan 3" : "")),
        });
        added++;
      } else {
        const dec = existing.decision || (existing.outcome === "SKIPPED" ? "SKIPPED" : "ENTERED");
        if (dec === "ENTERED") {
          // Hard freeze: never change entry, fill, stop, target, or size once live/entered
          if (!existing.lockedAtEnter) {
            freezeTradeOnEnter(existing);
            updated++;
          }
          if (existing.outcome === "OPEN" && !existing.userLockedOutcome && bars15m) {
            if (evaluateLockedOpenTrade(existing, bars15m, lim)) updated++;
          }
          continue;
        }
        const nextOutcome = s.status || "OPEN";
        const nextExit = s.exitPrice ?? null;
        let rowChanged = false;
        if (isHolidayPaperRepDate(existing.dateKey) && !existing.userToggledMode && (existing.mode !== "PAPER" || !existing.holidayPaperRep)) {
          existing.mode = "PAPER";
          existing.holidayPaperRep = true;
          rowChanged = true;
        }
        if (existing.direction !== s.direction || existing.timePt !== s.timePt || existing.emaAgree !== (s.emaAgree ?? existing.emaAgree) || existing.entry !== s.entry || existing.stop !== s.stop || existing.target !== s.target || existing.tpR !== (s.tpR ?? existing.tpR)) {
          if (existing.fill === existing.entry) existing.fill = s.entry;
          existing.direction = s.direction;
          existing.timePt = s.timePt;
          existing.emaAgree = s.emaAgree ?? existing.emaAgree;
          existing.entry = s.entry;
          existing.stop = s.stop;
          existing.target = s.target;
          existing.tpR = s.tpR ?? existing.tpR;
          rowChanged = true;
        }
        const nextSwept = Boolean(s.swept24h);
        const nextBaseGrade = s.baseGrade || null;
        if (Boolean(existing.swept24h) !== nextSwept || (existing.baseGrade || null) !== nextBaseGrade) {
          existing.swept24h = nextSwept;
          existing.baseGrade = nextBaseGrade;
          rowChanged = true;
        }
        const keepLockedOutcome = existing.userLockedOutcome && (nextOutcome === "OPEN" || existing.actualNetDollars != null);
        if (!keepLockedOutcome && (existing.outcome !== nextOutcome || existing.exitPrice !== nextExit)) {
          existing.outcome = nextOutcome;
          existing.exitPrice = nextExit;
          if (nextOutcome !== "OPEN") existing.userLockedOutcome = false;
          rowChanged = true;
        }
      if (rowChanged) updated++;
      }
    }
    if ((marketKey === "GOLD" || marketKey === "SILVER") && Array.isArray(bars15m) && bars15m.length >= 200) {
      const sigDks = new Set(signals.map((s) => Number(s.dateKey)));
      const firstDk = Engine.marketParts(bars15m[0].t, marketKey).dateKey;
      const lastDk = Engine.marketParts(bars15m[bars15m.length - 1].t, marketKey).dateKey;
      const beforeLen = state.trades.length;
      state.trades = state.trades.filter((tr) => {
        if (!tr || !tr.auto || tr.boMergedId || tr.market !== marketKey) return true;
        if ((tr.decision || "PENDING") === "ENTERED") return true;
        const dk = Number(tr.dateKey);
        if (dk < 20261101 || dk < firstDk || dk > lastDk) return true;
        return sigDks.has(dk);
      });
      if (state.trades.length !== beforeLen) updated += beforeLen - state.trades.length;
    }
    state.trades.sort((a, b) => String(b.timePt || "").localeCompare(String(a.timePt || "")));
    return { added, updated };
  }

  function seedFromEmbeddedAudit() {
    const audit = window.BACKTEST_AUDIT;
    if (!audit || !audit.markets) return;
    const cutoffMs = Date.now() - 30 * 86400_000;
    for (const key of ACTIVE_MARKETS) {
      if (EXCLUDED_BREAKOUT_MARKETS.has(key)) continue;
      const m = audit.markets[key];
      if (m && Array.isArray(m.signals)) {
        upsertAutoSignals(key, m.signals, cutoffMs);
      }
    }
    saveState(false);
  }

  function detectFormingSignal(key, lim, c15, c1hClosed = [], c4hClosed = [], cStats = null, nowMs = Date.now()) {
    if (!Array.isArray(c15) || c15.length < 20) return null;
    const bars = c15.map(Engine.normalizeCandle).filter(Boolean).sort((a, b) => a.t - b.t);
    if (bars.length < 20) return null;
    const lastBar = bars[bars.length - 1];
    const b1 = bars[bars.length - 2];
    const b2 = bars[bars.length - 3];
    const useWknd = Boolean(lim?.isCrypto && state.weekendSignals !== false);
    if (!lastBar || lastBar.t > nowMs || lastBar.t + 15 * 60_000 <= nowMs) return null;
    if (!Engine.isMarketInAsianSession(lastBar.t, key, useWknd) || !Engine.isMarketInAsianSession(b1.t, key, useWknd) || !Engine.isMarketInAsianSession(b2.t, key, useWknd)) return null;
    const bullDisplaced = b1.c > b2.h && lastBar.l > b2.h;
    const bearDisplaced = b1.c < b2.l && lastBar.h < b2.l;
    if (!bullDisplaced && !bearDisplaced) return null;

    const barsForPreview = [...bars.filter((b) => b.t + 15 * 60_000 <= nowMs), lastBar];
    const previewSim = Engine.runAsianFvgSimulation(barsForPreview, c1hClosed, c4hClosed, {
      marketKey: key,
      isCrypto: Boolean(lim?.isCrypto),
      tpR: 2.0,
      minGapAtr: 0.30,
      maxStopAtr: 4.0,
      minStopAtr: lim?.minStopAtr ?? 0.0,
      waitCandles: lim?.waitCandles || 0,
      stopCandle: lim?.stopCandle || "1700",
      stopBufferAtr: lim?.stopBufferAtr ?? 0.0,
      round2Decimals: true,
      useTightStretch: Boolean(lim?.useStretch),
      morningCutoffHour: lim?.cutoff !== undefined ? lim.cutoff : 11,
      feeRatePerSide: lim?.isCrypto ? 0.0004 : 0.0002,
      swapRatePer4h: 0.000055,
      metalSweepBoost: state.metalSweepBoost !== false,
      includeWeekends: useWknd,
    });
    const sig = previewSim.signals.length ? previewSim.signals[previewSim.signals.length - 1] : null;
    if (!sig || sig.t !== lastBar.t) return null;
    if (isHolidayPauseDate(sig.dateKey)) return null;
    if (lim?.isCrypto && !(cStats && cStats.domDir && sig.direction === cStats.domDir && sig.emaAgree === 3)) return null;
    if (state.trades.some((t) => !t.practiceDrill && t.market === key && Number(t.dateKey) === Number(sig.dateKey) && !isSkippedTrade(t))) return null;

    const boStatus = computeBreakoutStatus();
    const previewId = `__preview_${key}_${sig.dateKey}`;
    const nightlySlots = evaluateNightly3Plus1(sig.dateKey, boStatus, {
      id: previewId,
      market: key,
      direction: sig.direction,
      timePt: sig.timePt,
      dateKey: sig.dateKey,
      entry: sig.entry,
      fill: sig.entry,
      stop: sig.stop,
      target: sig.target,
      tpR: sig.tpR,
      emaAgree: sig.emaAgree,
      swept24h: Boolean(sig.swept24h),
      baseGrade: sig.baseGrade || null,
      decision: "PENDING",
      outcome: "OPEN",
    });
    const slotInfo = nightlySlots.get(previewId);
    if (slotInfo && !slotInfo.allowed) return null;
    const tmpTrade = {
      id: previewId,
      market: key,
      direction: sig.direction,
      timePt: sig.timePt,
      dateKey: sig.dateKey,
      entry: sig.entry,
      fill: sig.entry,
      stop: sig.stop,
      target: sig.target,
      tpR: sig.tpR,
      emaAgree: sig.emaAgree,
      swept24h: Boolean(sig.swept24h),
      baseGrade: sig.baseGrade || null,
      acctSize: state.acctSize,
      riskPct: state.riskPct,
      feePct: getMarketFeeProfile(key).sideFeePct,
    };
    const sug = calcSuggestedTradeRisk(tmpTrade, boStatus, slotInfo);
    const sz = calcBreakoutSize(tmpTrade, sug.suggestedUsd);
    const qtyStr = sz ? formatBreakoutQty(key, sz.qty) : "0";
    const qtyNum = Number(qtyStr || 0);
    const feeUsd = Number((getStopFeeAndSwapPerUnit(sig.entry, sig.stop, key) * qtyNum).toFixed(2));
    const beforeFeeRiskUsd = Number((Math.abs(sig.entry - sig.stop) * qtyNum).toFixed(2));
    const totalRiskUsd = Number((beforeFeeRiskUsd + feeUsd).toFixed(2));

    return {
      market: key,
      direction: sig.direction,
      timePt: sig.timePt,
      dateKey: sig.dateKey,
      closeTs: lastBar.t + 15 * 60_000,
      entry: sig.entry,
      stop: sig.stop,
      target: sig.target,
      tpR: sig.tpR,
      emaAgree: sig.emaAgree,
      swept24h: Boolean(sig.swept24h),
      grade: sug.grade,
      gradeMult: sug.gradeMult,
      gradeLabel: sug.gradeLabel || sug.grade,
      slotType: slotInfo?.slotType || "PRIMARY",
      slotBadge: slotInfo?.badge || "",
      postEarningsCaution: Boolean(slotInfo?.postEarningsCaution),
      earnReason: slotInfo?.reason || "",
      qtyStr,
      beforeFeeRiskUsd,
      totalRiskUsd,
      feeUsd,
    };
  }

  let alertAudioCtx = null;
  const chimedEarlyKeys = new Set();
  const chimedConfirmedIds = new Set();
  let chimeBootstrapped = false;

  function playAlertChime(kind = "confirmed", forceTest = false) {
    if (!forceTest && state.soundChime === false) return;
    try {
      const Ctx = (typeof window !== "undefined" && (window.AudioContext || window.webkitAudioContext)) || null;
      if (!Ctx) return;
      if (!alertAudioCtx) alertAudioCtx = new Ctx();
      if (alertAudioCtx.state === "suspended" && typeof alertAudioCtx.resume === "function") {
        alertAudioCtx.resume().catch(() => {});
      }
      const now = alertAudioCtx.currentTime;
      const notes = kind === "early" ? [523.25, 659.25] : [587.33, 739.99, 880.0];
      notes.forEach((freq, idx) => {
        const osc = alertAudioCtx.createOscillator();
        const gain = alertAudioCtx.createGain();
        const t0 = now + idx * 0.11;
        osc.type = kind === "early" ? "sine" : "triangle";
        osc.frequency.setValueAtTime(freq, t0);
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.exponentialRampToValueAtTime(kind === "early" ? 0.11 : 0.16, t0 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.24);
        osc.connect(gain);
        gain.connect(alertAudioCtx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.25);
      });
    } catch (_) {}
  }

  function updateSoundBtnUi() {
    const btn = $("soundChimeBtn");
    if (!btn) return;
    const on = state.soundChime !== false;
    btn.classList.toggle("on", on);
    btn.textContent = on ? "🔔 Chime: ON" : "🔇 Muted";
  }

  $("soundChimeBtn")?.addEventListener("click", () => {
    state.soundChime = state.soundChime === false;
    updateSoundBtnUi();
    saveState();
    if (state.soundChime) playAlertChime("confirmed", true);
  });

  function renderEarlyWarnBanner(formingList) {
    const eb = $("earlyWarnBanner");
    if (!eb) return;
    if (!Array.isArray(formingList) || !formingList.length) {
      eb.hidden = true;
      eb.innerHTML = "";
      return;
    }
    const now = Date.now();
    eb.innerHTML = formingList
      .map((f) => {
        const gCls = f.grade === "A+" ? "aplus" : String(f.grade || "B").toLowerCase();
        const dirCls = f.direction === "LONG" ? "good" : "bad";
        const tpLbl = Number(f.tpR || 2).toFixed(2).replace(/\.?0+$/, "");
        const msLeft = f.closeTs - now;
        const cdTxt = msLeft > 0 ? `Closes in ${Math.floor(Math.ceil(msLeft / 1000) / 60)}:${String(Math.ceil(msLeft / 1000) % 60).padStart(2, "0")}` : "CONFIRMING CLOSE…";
        const fDir = f.direction === "LONG" ? 1 : -1;
        const stopStr = fmtPrice(f.stop, fDir);
        const tgtStr = fmtPrice(f.target, fDir);
        const entStr = fmtPrice(f.entry);
        const slotPill = f.slotType === "WILDCARD" ? `<span class="slot-pill slot-wildcard">WILDCARD #4</span>` : "";
        const earnPill = f.postEarningsCaution ? `<span class="slot-pill slot-post-earn" title="${esc(f.earnReason || "Post-earnings evening")}">⚠ POST-EARNINGS</span>` : "";
        const paperRepPill = isHolidayPaperRepDate(f.dateKey) ? `<span class="badge warn-badge">🎯 PAPER REP → JAN 3</span>` : "";
        return `<div class="prestage-card">
          <div class="prestage-top">
            <div class="prestage-title">
              <span class="badge warn-badge">EARLY WARNING · PRE-STAGE</span>
              ${paperRepPill}
              <strong class="mono">${esc(f.market)}</strong>
              <strong class="${dirCls} mono">${esc(f.direction)}</strong>
              <span class="grade-pill grade-${gCls}">${esc(f.gradeLabel || f.grade)}</span>
              ${slotPill}${earnPill}
              <span class="small muted">Do not submit until close</span>
            </div>
            <span class="mono prestage-cd" data-close-ts="${f.closeTs}">${cdTxt}</span>
          </div>
          <div class="prestage-pills">
            <div class="prestage-item">
              <span class="lbl">1. Market</span>
              <button type="button" class="copy-qty-btn mono" data-copy="${esc(f.market)}" title="Copy market ticker for Breakout">${esc(f.market)} ⧉</button>
            </div>
            <div class="prestage-item">
              <span class="lbl">Breakout Risk $ <span class="good">(Before Fee)</span></span>
              <button type="button" class="copy-qty-btn mono" data-copy="${esc(f.beforeFeeRiskUsd.toFixed(2))}" title="Type this before-fee dollar amount into Breakout — stays within Safe cap after trade + overnight fees">$${esc(f.beforeFeeRiskUsd.toFixed(2))} ⧉</button>
            </div>
            <div class="prestage-item">
              <span class="lbl">Stop <span class="good">(LOCKED)</span></span>
              <button type="button" class="copy-qty-btn mono" data-copy="${esc(stopStr)}" title="Final stop price — locked before candle close">${esc(stopStr)} ⧉</button>
            </div>
            <div class="prestage-item">
              <span class="lbl">Est. Target (${tpLbl}R)</span>
              <button type="button" class="copy-qty-btn mono" data-copy="${esc(tgtStr)}" title="Live estimate — locks at candle close">${esc(tgtStr)} ⧉</button>
            </div>
            <div class="prestage-item">
              <span class="lbl">Est. Qty</span>
              <button type="button" class="copy-qty-btn mono" data-copy="${esc(f.qtyStr)}" title="Sized to Safe cap incl. trade + overnight fees">${esc(f.qtyStr)} ⧉</button>
            </div>
            <div class="prestage-meta mono small muted">
              Est. Entry ${esc(entStr)} · Risk $${f.totalRiskUsd.toFixed(2)} (incl. $${f.feeUsd.toFixed(2)} fee) · EMA ${f.emaAgree}/3
            </div>
          </div>
        </div>`;
      })
      .join("");
    eb.hidden = false;
  }

  const PRACTICE_SAMPLES = [
    { market: "SILVER", direction: "LONG", hhmm: "18:15", entry: 42.72, stop: 42.32, target: 43.72, tpR: 2.5, emaAgree: 3, swept24h: false },
    { market: "GOLD", direction: "LONG", hhmm: "19:30", entry: 3644.0, stop: 3626.0, target: 3689.0, tpR: 2.5, emaAgree: 3, swept24h: true },
    { market: "INTC", direction: "SHORT", hhmm: "18:30", entry: 56.45, stop: 57.05, target: 55.01, tpR: 2.4, emaAgree: 1, swept24h: false },
    { market: "BCH", direction: "SHORT", hhmm: "19:00", entry: 185.4, stop: 187.4, target: 180.4, tpR: 2.5, emaAgree: 3, swept24h: false },
  ];

  function updatePracticeBtnUi() {
    const btn = $("practiceDrillBtn");
    if (!btn) return;
    const hasPractice = state.trades.some((t) => t.practiceDrill);
    btn.textContent = hasPractice ? "✕ Clear Practice" : "🎯 Practice Card";
    btn.classList.toggle("primary", hasPractice);
  }

  function spawnOrCyclePracticeDrill(cycleNext = false) {
    const vp = Engine.vancouverParts(Date.now());
    const todayIso = vp.label.slice(0, 10);
    const cur = state.trades.find((t) => t.practiceDrill);
    const nextIdx = cur ? (cycleNext ? (Number(cur.practiceIdx || 0) + 1) % PRACTICE_SAMPLES.length : Number(cur.practiceIdx || 0)) : 0;
    const s = PRACTICE_SAMPLES[nextIdx];
    const row = {
      id: "practice_drill_card",
      practiceDrill: true,
      practiceIdx: nextIdx,
      auto: false,
      decision: "PENDING",
      mode: "PAPER",
      market: s.market,
      direction: s.direction,
      timePt: `${todayIso} ${s.hhmm}`,
      dateKey: vp.dateKey,
      entry: s.entry,
      fill: s.entry,
      stop: s.stop,
      target: s.target,
      tpR: s.tpR,
      emaAgree: s.emaAgree,
      swept24h: s.swept24h,
      outcome: "OPEN",
      notes: "Safe PAPER practice drill — paste into Breakout ticket to rehearse, then cancel without clicking Buy/Sell!",
      rowUpdatedAt: Date.now(),
    };
    state.trades = [row, ...state.trades.filter((t) => t.id !== "practice_drill_card")];
    saveState(false);
    renderAll();
  }

  function clearPracticeDrill() {
    const before = state.trades.length;
    state.trades = state.trades.filter((t) => !t.practiceDrill && t.id !== "practice_drill_card");
    if (state.trades.length !== before) {
      saveState(false);
      renderAll();
    }
  }

  function renderFastExecBanner(pendingRows, boStatus, getRowSlot) {
    const fb = $("fastExecBanner");
    updatePracticeBtnUi();
    if (!fb) return;
    const actionable = (pendingRows || []).filter((t) => {
      const dec = t.decision || "PENDING";
      if (t.practiceDrill) return dec !== "SKIPPED";
      if (dec !== "PENDING" || t.outcome !== "OPEN") return false;
      const sl = getRowSlot ? getRowSlot(t) : null;
      return !sl || sl.allowed !== false;
    });
    if (!actionable.length) {
      fb.hidden = true;
      fb.innerHTML = "";
      return;
    }
    fb.innerHTML = actionable
      .map((t) => {
        const sl = getRowSlot ? getRowSlot(t) : null;
        const res = computeTradeResult(t);
        const sug = calcSuggestedTradeRisk(t, boStatus, sl);
        const sz = calcBreakoutSize(t, sug.suggestedUsd);
        const qtyStr = t.boQty > 0 ? formatBreakoutQty(t.market, Number(t.boQty)) : (sz ? formatBreakoutQty(t.market, sz.qty) : "");
        const qtyNum = Number(qtyStr || 0);
        const entryPx = Number(t.fill || t.entry || 0);
        const stopPx = Number(t.stop || 0);
        const hasValidStop = qtyNum > 0 && entryPx > 0 && stopPx > 0 && Math.abs(entryPx - stopPx) > 0;
        const priceRiskUsd = hasValidStop ? Number((Math.abs(entryPx - stopPx) * qtyNum).toFixed(2)) : sug.suggestedUsd;
        const feeForRow = hasValidStop ? Number((getStopFeeAndSwapPerUnit(entryPx, stopPx, t.market) * qtyNum).toFixed(2)) : 0;
        const totalRiskWithFee = Number((priceRiskUsd + feeForRow).toFixed(2));
        const dirNum = t.userEditedPrices ? 0 : (t.direction === "LONG" ? 1 : -1);
        const entryClean = fmtPrice(entryPx);
        const stopClean = t.stop ? fmtPrice(t.stop, dirNum) : "-";
        const tgtClean = t.target ? fmtPrice(t.target, dirNum) : "-";
        const tpLbl = t.tpR ? Number(t.tpR).toFixed(2).replace(/\.?0+$/, "") : "2";
        const gCls = sug.grade === "A+" ? "aplus" : sug.grade.toLowerCase();
        const dirCls = t.direction === "LONG" ? "good" : "bad";
        const slotPill = sl ? `<span class="slot-pill ${sl.slotType === "WILDCARD" ? "slot-wildcard" : "slot-primary"}">${esc(sl.badge)}</span>` : "";
        const earnPill = sl?.postEarningsCaution ? `<span class="slot-pill slot-post-earn" title="${esc(sl.reason || "Post-earnings evening")}">⚠ POST-EARNINGS</span>` : "";
        const isPrac = Boolean(t.practiceDrill);
        const pracDone = isPrac && (t.decision || "PENDING") === "ENTERED";
        const isPaperRep = !isPrac && (Boolean(t.holidayPaperRep) || isHolidayPaperRepDate(t.dateKey)) && t.mode === "PAPER";
        const leadBadge = isPrac
          ? `<span class="badge warn-badge">🎯 PRACTICE DRILL (PAPER · TEST ONLY — DO NOT SUBMIT LIVE)</span>`
          : (isPaperRep
            ? `<span class="badge warn-badge">🎯 HOLIDAY PAPER REP (PAPER · LIVE STARTS JAN 3)</span>`
            : `<span class="badge in">⚡ CONFIRMED · FAST-COPY</span>`);
        const cardActions = isPrac
          ? `<button type="button" class="btn sm" data-act="next-practice" title="Load next sample setup (${esc(PRACTICE_SAMPLES.map((x) => x.market).join(" / "))})">↻ Next Sample</button>
              <button type="button" class="btn-enter ${pracDone ? "on" : ""}" data-act="enter" data-id="${esc(t.id)}" title="Practice clicking Entered (PAPER mode — $0 LIVE impact)">${pracDone ? "✓ Practiced Entered" : "✓ Test Entered"}</button>
              <button type="button" class="btn-skip" data-act="clear-practice" title="Dismiss practice card">✕ Clear Practice</button>`
          : `<button type="button" class="btn-enter" data-act="enter" data-id="${esc(t.id)}" title="Mark Entered in Journal">✓ Entered</button>
              <button type="button" class="btn-skip" data-act="skip" data-id="${esc(t.id)}" title="Skip this alert">✕ Skip</button>`;
        return `<div class="fast-exec-card" data-fast-id="${esc(t.id)}">
          <div class="fast-exec-top">
            <div class="prestage-title">
              ${leadBadge}
              <strong class="mono">${esc(t.market)}</strong>
              <strong class="${dirCls} mono">${esc(t.direction)}</strong>
              <span class="grade-pill grade-${gCls}">${esc(sug.gradeLabel || sug.grade)}</span>
              ${slotPill}${earnPill}
              <span class="mono small muted">${esc(t.timePt)} PT</span>
            </div>
            <div class="fast-exec-actions">
              ${cardActions}
            </div>
          </div>
          <div class="fast-step-grid">
            <button type="button" class="fast-step-btn next-step mono" data-step="1" data-copy="${esc(t.market)}" title="Step 1: Copy Market Ticker">
              <span class="fast-step-lbl">1. Market</span>
              <span class="fast-step-val">${esc(t.market)} ⧉</span>
            </button>
            <button type="button" class="fast-step-btn mono" data-step="2" data-copy="${priceRiskUsd.toFixed(2)}" title="Step 2: Copy Before-Fee Dollar Risk for Breakout">
              <span class="fast-step-lbl">2. Before-Fee $</span>
              <span class="fast-step-val">$${priceRiskUsd.toFixed(2)} ⧉</span>
            </button>
            <button type="button" class="fast-step-btn mono" data-step="3" data-copy="${esc(stopClean)}" title="Step 3: Copy Stop Price">
              <span class="fast-step-lbl">3. Stop Price</span>
              <span class="fast-step-val">${esc(stopClean)} ⧉</span>
            </button>
            <button type="button" class="fast-step-btn mono" data-step="4" data-copy="${esc(tgtClean)}" title="Step 4: Copy Target Price">
              <span class="fast-step-lbl">4. Target (${tpLbl}R)</span>
              <span class="fast-step-val">${esc(tgtClean)} ⧉</span>
            </button>
          </div>
          <div class="fast-exec-sub mono small muted">
            Entry ${esc(entryClean)} · Est. Qty ${esc(qtyStr || "-")} · Total Risk $${totalRiskWithFee.toFixed(2)} (incl. $${feeForRow.toFixed(2)} fee) · EMA ${Number(t.emaAgree ?? 0)}/3
          </div>
        </div>`;
      })
      .join("");
    fb.hidden = false;
  }

  $("practiceDrillBtn")?.addEventListener("click", () => {
    if (state.trades.some((t) => t.practiceDrill)) clearPracticeDrill();
    else spawnOrCyclePracticeDrill(false);
  });

  $("fastExecBanner")?.addEventListener("click", (e) => {
    const actBtn = e.target.closest("[data-act]");
    if (actBtn) {
      const act = actBtn.dataset.act;
      if (act === "next-practice") spawnOrCyclePracticeDrill(true);
      else if (act === "clear-practice") clearPracticeDrill();
      else if (act === "enter" || act === "skip") applyDecisionToggle(actBtn.dataset.id, act);
      return;
    }
    const copyEl = e.target.closest("[data-copy]");
    if (!copyEl) return;
    const val = copyEl.dataset.copy;
    const card = copyEl.closest(".fast-exec-card");
    const curStep = Number(copyEl.dataset.step || 0);
    if (card && curStep > 0) {
      card.querySelectorAll(".fast-step-btn").forEach((b) => b.classList.remove("next-step"));
      const nextBtn = card.querySelector(`.fast-step-btn[data-step="${curStep + 1}"]`);
      if (nextBtn) nextBtn.classList.add("next-step");
    }
    copyTextReliable(val).then((ok) => {
      if (!ok) return;
      const valEl = copyEl.querySelector(".fast-step-val") || copyEl;
      const origHtml = valEl.innerHTML;
      copyEl.classList.add("copied");
      valEl.innerHTML = `✓ Copied`;
      setTimeout(() => {
        copyEl.classList.remove("copied");
        valEl.innerHTML = origHtml;
      }, 1200);
    });
  });

  $("earlyWarnBanner")?.addEventListener("click", (e) => {
    const copyEl = e.target.closest("[data-copy]");
    if (!copyEl) return;
    const val = copyEl.dataset.copy;
    copyTextReliable(val).then((ok) => {
      if (!ok) return;
      const origHtml = copyEl.innerHTML;
      copyEl.classList.add("copied");
      copyEl.innerHTML = `✓ Copied ${esc(val)}`;
      setTimeout(() => {
        copyEl.classList.remove("copied");
        copyEl.innerHTML = origHtml;
      }, 1200);
    });
  });

  window.__detectFormingSignalForTest = detectFormingSignal;
  window.__renderEarlyWarnForTest = renderEarlyWarnBanner;
  window.__evaluateNightly3Plus1ForTest = evaluateNightly3Plus1;
  window.__getMarketFeeProfileForTest = getMarketFeeProfile;
  window.__getTradeTimestampMsForTest = getTradeTimestampMs;
  window.__mergeRemoteStateForTest = mergeRemoteState;
  window.__calcAutoTierBaseRiskForTest = calcAutoTierBaseRisk;
  window.__calcSuggestedTradeRiskForTest = calcSuggestedTradeRisk;
  window.__getStockEarningsGuardForTest = getStockEarningsGuard;
  window.__getPreEarningsIntcCutoffInfoForTest = getPreEarningsIntcCutoffInfo;
  window.__evaluateLockedOpenTradeForTest = evaluateLockedOpenTrade;
  window.__renderEarningsAlertBannerForTest = renderEarningsAlertBanner;
  window.__getFomcEventForDateForTest = getFomcEventForDate;
  window.__renderTonightLineupStripForTest = renderTonightLineupStrip;
  window.__refreshHeaterRadarLiveForTest = refreshHeaterRadarLive;

  let syncBusy = false;
  let resyncQueued = false;
  async function autoSyncLive() {
    if (!initialRadarReady) {
      resyncQueued = true;
      return;
    }
    if (syncBusy) {
      resyncQueued = true;
      return;
    }
    syncBusy = true;
    resyncQueued = false;
    const statusEl = $("autoSyncStatus");
    if (statusEl) statusEl.textContent = "Checking live Breakout candles…";
    try {
      const cutoffMs = Date.now() - 30 * 86400_000;
      let totalAdded = 0, totalUpdated = 0;
      const formingList = [];

      await Promise.all(
        getActiveRosterKeys().map(async (key) => {
          if (EXCLUDED_BREAKOUT_MARKETS.has(key)) return;
          const lim = MARKET_LIMITS[key];
          if (!lim) return;
          const [c15, c1h, c4h] = await Promise.all([
            fetchCandles(lim.coin, "15m", 600),
            fetchCandles(lim.coin, "1h", 200),
            fetchCandles(lim.coin, "4h", 120),
          ]);
          const nowSyncMs = Date.now();
          const c15Closed = (c15 || []).filter((b) => Number(b.t) + 15 * 60_000 <= nowSyncMs);
          const c1hClosed = (c1h || []).filter((b) => Number(b.t) + 60 * 60_000 <= nowSyncMs);
          const c4hClosed = (c4h || []).filter((b) => Number(b.t) + 240 * 60_000 <= nowSyncMs);
          const sim = Engine.runAsianFvgSimulation(c15Closed, c1hClosed, c4hClosed, {
            marketKey: key,
            isCrypto: Boolean(lim.isCrypto),
            tpR: 2.0,
            minGapAtr: 0.30,
            maxStopAtr: 4.0,
            minStopAtr: lim.minStopAtr,
            waitCandles: lim.waitCandles || 0,
            stopCandle: lim.stopCandle || "1700",
            stopBufferAtr: lim.stopBufferAtr ?? 0.0,
            round2Decimals: true,
            useTightStretch: lim.useStretch,
            morningCutoffHour: lim.cutoff,
            feeRatePerSide: lim.isCrypto ? 0.0004 : 0.0002,
            swapRatePer4h: 0.000055,
            metalSweepBoost: state.metalSweepBoost !== false,
            includeWeekends: Boolean(lim.isCrypto && state.weekendSignals !== false),
          });
          let sigsToSync = sim.signals;
          let cStats = null;
          if (lim.isCrypto) {
            const radarList = liveRadarCache || (window.HEATER_RADAR_DATA && Array.isArray(window.HEATER_RADAR_DATA.markets) ? window.HEATER_RADAR_DATA.markets : []);
            const rm = radarList.find((x) => x.sym === key);
            cStats = rm ? getCryptoDirStats(rm) : { domDir: null, domR: 0 };
            sigsToSync = sim.signals.filter((s) => Number(s.dateKey) < AUTO_ACTIVE_START_DATEKEY || (cStats.domDir && s.direction === cStats.domDir && s.emaAgree === 3));
          }
          const r = upsertAutoSignals(key, sigsToSync, cutoffMs, c15Closed);
          totalAdded += r.added;
          totalUpdated += r.updated;
          const forming = detectFormingSignal(key, lim, c15, c1hClosed, c4hClosed, cStats, nowSyncMs);
          if (forming) formingList.push(forming);
        })
      );

      reconcileBreakoutAutoDuplicates();
      const snapOpen = window.BREAKOUT_LIVE_ACCOUNT?.openPositions;
      if (Array.isArray(snapOpen) && snapOpen.length) {
        applyBreakoutLiveSnapshot(true);
      }

      const activeDateKeys = [...new Set(state.trades.filter((tr) => Number(tr.dateKey) >= 20261223 && !isSkippedTrade(tr)).map((tr) => Number(tr.dateKey)))];
      const postSyncStatus = computeBreakoutStatus();
      for (const dk of activeDateKeys) {
        const slotsMap = evaluateNightly3Plus1(dk, postSyncStatus);
        for (const tr of state.trades) {
          if (Number(tr.dateKey) !== dk || !tr.auto || (tr.decision || "PENDING") !== "PENDING") continue;
          const sl = slotsMap.get(tr.id);
          if (sl && !sl.allowed) {
            tr.decision = "SKIPPED";
            tr.outcome = "SKIPPED";
            tr.autoSkipped3Plus1 = true;
            tr.notes = sl.reason || "3+1 Wildcard nightly rule";
            tr.rowUpdatedAt = Date.now();
            totalUpdated++;
          }
        }
      }

      saveState(false);
      renderAll();

      renderEarlyWarnBanner(formingList);

      const newEarly = formingList.filter((f) => {
        const k = `${f.market}_${f.closeTs}`;
        if (chimedEarlyKeys.has(k)) return false;
        chimedEarlyKeys.add(k);
        return true;
      });
      const todayIsoChime = Engine.vancouverParts(Date.now()).label.slice(0, 10);
      const newConf = state.trades.filter((tr) =>
        getTradeDateIso(tr) === todayIsoChime &&
        !isSkippedTrade(tr) &&
        (tr.decision || "PENDING") === "PENDING" &&
        tr.outcome === "OPEN" &&
        !chimedConfirmedIds.has(tr.id)
      );
      if (newConf.length) {
        newConf.forEach((tr) => chimedConfirmedIds.add(tr.id));
        if (chimeBootstrapped) playAlertChime("confirmed");
      } else if (newEarly.length && chimeBootstrapped) {
        playAlertChime("early");
      }

      const nowPt = Engine.vancouverParts(Date.now()).label;
      if (statusEl) {
        statusEl.textContent = `Live synced ${nowPt} PT` + (totalAdded || totalUpdated ? ` (+${totalAdded} new, ${totalUpdated} updated)` : " (auto every 60s)");
      }
    } catch (err) {
      if (statusEl) statusEl.textContent = `Offline/Sync paused (${err.message}) — showing cached alerts`;
    } finally {
      syncBusy = false;
      if (resyncQueued) {
        resyncQueued = false;
        autoSyncLive();
      }
    }
  }

  $("useGradedRiskChk")?.addEventListener("change", () => {
    state.useGradedRisk = $("useGradedRiskChk").checked;
    saveState();
    renderAll();
  });
  $("metalSweepChk")?.addEventListener("change", () => {
    state.metalSweepBoost = Boolean($("metalSweepChk").checked);
    saveState();
    renderAll();
  });
  $("skipPlainCChk")?.addEventListener("change", () => {
    state.skipPlainC = Boolean($("skipPlainCChk").checked);
    saveState();
    renderAll();
  });
  $("autoTierRiskChk")?.addEventListener("change", () => {
    state.autoTierScale = Boolean($("autoTierRiskChk").checked);
    saveState();
    renderAll();
  });
  $("warmStartChk")?.addEventListener("change", () => {
    state.warmStart050 = Boolean($("warmStartChk").checked);
    saveState();
    renderAll();
  });
  $("dailyShieldChk")?.addEventListener("change", () => {
    state.dailyShield = Boolean($("dailyShieldChk").checked);
    saveState();
    renderAll();
  });
  $("silverCautionChk")?.addEventListener("change", () => {
    state.silverCaution65 = $("silverCautionChk").checked;
    saveState();
    renderAll();
  });
  $("holidayPauseChk")?.addEventListener("change", () => {
    state.holidayPause = Boolean($("holidayPauseChk").checked);
    if (!state.holidayPause) {
      const nowDk = Engine.vancouverParts(Date.now()).dateKey;
      if (Number(state.freshStartDateKey || 0) > nowDk) state.freshStartDateKey = nowDk;
      state.trades.forEach((tr) => {
        if (tr.auto && String(tr.notes || "").startsWith("Holiday Pause")) {
          tr.decision = "PENDING";
          if (tr.outcome === "SKIPPED") tr.outcome = "OPEN";
          tr.rowUpdatedAt = Date.now();
        }
      });
    }
    saveState();
    renderAll();
  });
  $("weekendSignalsChk")?.addEventListener("change", () => {
    state.weekendSignals = Boolean($("weekendSignalsChk").checked);
    saveState();
    updateClock();
    renderAll();
    if (state.weekendSignals) autoSyncLive();
  });
  $("earningsGuardChk")?.addEventListener("change", () => {
    state.earningsGuard = Boolean($("earningsGuardChk").checked);
    saveState();
    renderAll();
  });
  $("rule4OppDirChk")?.addEventListener("change", () => {
    state.rule4OppDir = Boolean($("rule4OppDirChk").checked);
    saveState();
    renderAll();
  });
  $("syncNowBtn")?.addEventListener("click", () => {
    pullCloudState();
    refreshHeaterRadarLive({ forceAutoSync: true });
  });
  $("restoreBoBtn")?.addEventListener("click", () => {
    applyBreakoutLiveSnapshot(true);
    renderAll();
  });
  $("freshAccountBtn")?.addEventListener("click", () => {
    const ok = typeof window.confirm === "function"
      ? window.confirm("Start a Fresh Breakout Account? This clears old trade rows and resets balance/drawdown to your selected Plan & Start $.")
      : true;
    if (!ok) return;
    const inpAcct = Number($("acctSize")?.value);
    if (Number.isFinite(inpAcct) && inpAcct >= 100) state.acctSize = inpAcct;
    if ($("boPlan")?.value && BREAKOUT_PLANS[$("boPlan").value]) state.boPlan = $("boPlan").value;
    state.mode = "LIVE";
    state.boBalanceOffset = 0;
    delete state.userManualBalOffset;
    delete state.boDailyFloorOverride;
    delete state.boStaticFloorOverride;
    delete state.boTargetOverride;
    delete state.boFloorWindowStart;
    state.importedTradeIds = [];
    state.trades = [];
    state.accountEpoch = Date.now();
    const nowDk = Engine.vancouverParts(Date.now()).dateKey;
    state.freshStartDateKey = isHolidayPauseDate(nowDk) ? 20270103 : nowDk;
    seedFromEmbeddedAudit();
    if ($("boPlan")) $("boPlan").value = state.boPlan;
    if ($("acctSize")) $("acctSize").value = state.acctSize;
    syncModeUI();
    saveState();
    renderAll();
  });

  function resetForm() {
    $("editId").value = "";
    $("tradeForm").reset();
    $("fMode").value = state.mode;
    $("acctSize").value = state.acctSize;
    $("riskPct").value = state.riskPct;
    $("feePct").value = state.feePct;
    delete $("fTarget").dataset.manual;
    if ($("tradeForm")) delete $("tradeForm").dataset.swept24h;
    $("saveTradeBtn").textContent = "Save Trade";
    updateSizeCalc();
  }
  $("resetFormBtn").addEventListener("click", resetForm);

  document.querySelectorAll("#statsFilter button").forEach((b) => {
    b.addEventListener("click", () => {
      document.querySelectorAll("#statsFilter button").forEach((x) => x.classList.remove("on"));
      b.classList.add("on");
      statsFilter = b.dataset.f;
      renderAll();
    });
  });
  document.querySelectorAll("#scopeFilter button").forEach((b) => {
    b.addEventListener("click", () => {
      document.querySelectorAll("#scopeFilter button").forEach((x) => x.classList.remove("on"));
      b.classList.add("on");
      scopeFilter = b.dataset.s;
      renderAll();
    });
  });
  document.querySelectorAll("#decisionFilter button").forEach((b) => {
    b.addEventListener("click", () => {
      document.querySelectorAll("#decisionFilter button").forEach((x) => x.classList.remove("on"));
      b.classList.add("on");
      decisionFilter = b.dataset.d;
      renderTradeTable();
    });
  });
  $("filterMarket").addEventListener("change", renderAll);
  document.querySelectorAll("#historyDecisionFilter button").forEach((b) => {
    b.addEventListener("click", () => {
      document.querySelectorAll("#historyDecisionFilter button").forEach((x) => x.classList.remove("on"));
      b.classList.add("on");
      historyDecisionFilter = b.dataset.d;
      renderTradeTable();
    });
  });
  if ($("historyFilterMarket")) $("historyFilterMarket").addEventListener("change", renderTradeTable);
  if ($("skippedFilterMarket")) $("skippedFilterMarket").addEventListener("change", renderTradeTable);

  function renderAll() {
    const isPostLiveLaunch = Engine.vancouverParts(Date.now()).dateKey >= getLiveLaunchDateKey();
    const filteredForStats = state.trades.filter((t) => {
      if (isPostLiveLaunch && statsFilter === "ALL" && isPreLaunchPaperRep(t)) return false;
      const modeOk = statsFilter === "ALL" || t.mode === statsFilter;
      const dec = t.decision || (t.outcome === "SKIPPED" ? "SKIPPED" : "ENTERED");
      const scopeOk = scopeFilter === "ALL" ? dec !== "SKIPPED" : dec === "ENTERED";
      return modeOk && scopeOk;
    });
    const closed = filteredForStats
      .map((t) => ({ t, res: computeTradeResult(t) }))
      .filter((x) => x.res.netR != null);

    const wins = closed.filter((x) => x.t.outcome === "WIN" || x.res.rawR > 0).length;
    const wr = closed.length ? (100 * wins) / closed.length : 0;
    const rawExp = closed.length ? closed.reduce((a, b) => a + b.res.rawR, 0) / closed.length : 0;
    const netExp = closed.length ? closed.reduce((a, b) => a + b.res.netR, 0) / closed.length : 0;
    const totalNetR = closed.reduce((a, b) => a + b.res.netR, 0);
    const totalNetUsd = closed.reduce((a, b) => a + b.res.netDollars, 0);
    const avgSlip = closed.length ? closed.reduce((a, b) => a + b.res.slippageR, 0) / closed.length : 0;

    // Max DD (chronological order)
    let eq = 0, peak = 0, maxDd = 0;
    const eqPoints = [0];
    const chronoClosed = [...closed].sort((a, b) => getTradeTimestampMs(a.t) - getTradeTimestampMs(b.t));
    for (const x of chronoClosed) {
      eq += x.res.netR;
      eqPoints.push(eq);
      if (eq > peak) peak = eq;
      if (peak - eq > maxDd) maxDd = peak - eq;
    }

    $("kpiGrid").innerHTML = `
      <div class="kpi"><div class="k-lbl">Closed Trades</div><div class="k-val">${closed.length}</div></div>
      <div class="kpi"><div class="k-lbl">Win Rate (BE 33.3%)</div><div class="k-val ${wr >= 33.3 ? "good" : ""}">${closed.length ? wr.toFixed(1) + "%" : "-"}</div></div>
      <div class="kpi"><div class="k-lbl">Raw Exp / Trade</div><div class="k-val ${rawExp >= 0 ? "good" : "bad"}">${closed.length ? fmtSignedR(rawExp) : "-"}</div></div>
      <div class="kpi"><div class="k-lbl">Net Exp (after fee)</div><div class="k-val ${netExp >= 0 ? "good" : "bad"}">${closed.length ? fmtSignedR(netExp) : "-"}</div></div>
      <div class="kpi"><div class="k-lbl">Total Net R</div><div class="k-val ${totalNetR >= 0 ? "good" : "bad"}">${closed.length ? fmtSignedR(totalNetR) : "-"}</div></div>
      <div class="kpi"><div class="k-lbl">Total Net $</div><div class="k-val ${totalNetUsd >= 0 ? "good" : "bad"}">${closed.length ? (totalNetUsd >= 0 ? "+$" : "-$") + Math.abs(totalNetUsd).toFixed(2) : "-"}</div></div>
      <div class="kpi"><div class="k-lbl">Max Drawdown</div><div class="k-val bad">${closed.length ? maxDd.toFixed(2) + "R" : "-"}</div></div>
      <div class="kpi"><div class="k-lbl">Avg Slippage</div><div class="k-val">${closed.length ? fmtSignedR(avgSlip) : "-"}</div></div>
    `;

    renderEquitySvg(eqPoints);
    renderFactorTable($("tblByMarket"), closed, (x) => x.t.market, ["INTC", "CRWV", "SILVER", "GOLD"]);
    renderFactorTable($("tblByAgree"), closed, (x) => `${x.t.emaAgree}/3`, ["0/3", "1/3", "2/3", "3/3"]);
    renderFactorTable($("tblByAtr"), closed, (x) => {
      const v = x.t.beyondAtr;
      if (v == null) return "n/a";
      return v <= 0.4 ? "<=0.40" : ">0.40";
    }, ["<=0.40", ">0.40"]);

    renderCalendar(filteredForStats);
    renderBreakoutGuard();
    renderTradeTable();
    renderHeaterRadar();
  }

  function getTradeDateIso(t) {
    if (t.timePt && /^\d{4}-\d{2}-\d{2}/.test(t.timePt)) return t.timePt.slice(0, 10);
    const dk = String(t.dateKey || "");
    if (dk.length === 8) return `${dk.slice(0, 4)}-${dk.slice(4, 6)}-${dk.slice(6, 8)}`;
    return "";
  }

  function renderCalendar(filteredTrades) {
    const calEl = $("pnlCalendar");
    const lblEl = $("calMonthLbl");
    const sumEl = $("calSummary");
    if (!calEl || !lblEl) return;

    const monthName = new Date(Date.UTC(calYear, calMonth, 1)).toLocaleString("en-US", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });
    lblEl.textContent = monthName;

    const dayMap = new Map();
    for (const t of filteredTrades) {
      const iso = getTradeDateIso(t);
      if (!iso) continue;
      if (!dayMap.has(iso)) dayMap.set(iso, { usd: 0, r: 0, wins: 0, losses: 0, closed: 0, open: 0 });
      const d = dayMap.get(iso);
      const res = computeTradeResult(t);
      if (res.netR != null) {
        d.usd += res.netDollars || 0;
        d.r += res.netR;
        d.closed++;
        if (res.netR >= 0) d.wins++;
        else d.losses++;
      } else if (t.outcome === "OPEN") {
        d.open++;
      }
    }

    const monthPrefix = `${calYear}-${String(calMonth + 1).padStart(2, "0")}`;
    let mUsd = 0, mR = 0, mTrades = 0, greenDays = 0, redDays = 0;
    for (const [iso, d] of dayMap.entries()) {
      if (iso.startsWith(monthPrefix) && d.closed > 0) {
        mUsd += d.usd;
        mR += d.r;
        mTrades += d.closed;
        if (d.usd > 0) greenDays++;
        else if (d.usd < 0) redDays++;
      }
    }
    if (sumEl) {
      const mSign = mUsd >= 0 ? "+" : "-";
      sumEl.innerHTML =
        `Month Net: <strong class="${mUsd >= 0 ? "good" : "bad"}">${mSign}$${Math.abs(mUsd).toFixed(2)}</strong> ` +
        `(${fmtSignedR(mR)}) · Green days: <strong class="good">${greenDays}</strong> · Red days: <strong class="bad">${redDays}</strong> · Closed: ${mTrades}`;
    }

    const firstDow = new Date(Date.UTC(calYear, calMonth, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(calYear, calMonth + 1, 0)).getUTCDate();
    const totalCells = Math.ceil((firstDow + daysInMonth) / 7) * 7;
    const todayIso = Engine.vancouverParts(Date.now()).label.slice(0, 10);

    let html = `<div class="cal-grid">`;
    for (const dow of ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Week"]) {
      html += `<div class="cal-dow">${dow}</div>`;
    }

    for (let idx = 0; idx < totalCells; idx += 7) {
      let wkUsd = 0, wkR = 0, wkClosed = 0;
      for (let c = 0; c < 7; c++) {
        const dt = new Date(Date.UTC(calYear, calMonth, 1 - firstDow + idx + c));
        const y = dt.getUTCFullYear();
        const m = dt.getUTCMonth();
        const dayNum = dt.getUTCDate();
        const iso = `${y}-${String(m + 1).padStart(2, "0")}-${String(dayNum).padStart(2, "0")}`;
        const inCurMonth = m === calMonth;
        const d = dayMap.get(iso);

        if (d && d.closed > 0) {
          wkUsd += d.usd;
          wkR += d.r;
          wkClosed += d.closed;
        }

        const cls = ["cal-day"];
        if (!inCurMonth) cls.push("muted-month");
        if (iso === todayIso) cls.push("today");
        if (selectedCalDate === iso) cls.push("selected-day");
        if (d && d.closed > 0) {
          cls.push(d.usd > 0 ? "win-day" : d.usd < 0 ? "loss-day" : "flat-day");
        }

        const openBadge = d && d.open > 0 ? `<span class="cal-open-dot">${d.open} OPEN</span>` : "";
        let bodyHtml = `<div class="cal-usd muted">—</div><div class="cal-meta"></div>`;
        if (d && d.closed > 0) {
          const uCls = d.usd >= 0 ? "good" : "bad";
          const uStr = `${d.usd >= 0 ? "+" : "-"}$${Math.abs(d.usd).toFixed(2)}`;
          bodyHtml = `<div class="cal-usd mono ${uCls}">${uStr}</div>
            <div class="cal-meta mono">${fmtSignedR(d.r)} · ${d.wins}W ${d.losses}L</div>`;
        } else if (d && d.open > 0) {
          bodyHtml = `<div class="cal-usd warn-txt mono">LIVE</div><div class="cal-meta">${d.open} open trade</div>`;
        }

        html += `<div class="${cls.join(" ")}" data-date="${iso}" title="Click to filter trade log to ${iso}">
          <div class="cal-day-top"><span class="cal-day-num mono">${dayNum}</span>${openBadge}</div>
          ${bodyHtml}
        </div>`;
      }

      const wkCls = ["cal-week-col"];
      if (wkClosed > 0) wkCls.push(wkUsd > 0 ? "win-day" : wkUsd < 0 ? "loss-day" : "flat-day");
      const wkUsdStr = wkClosed > 0 ? `${wkUsd >= 0 ? "+" : "-"}$${Math.abs(wkUsd).toFixed(2)}` : "—";
      const wkMetaStr = wkClosed > 0 ? `${fmtSignedR(wkR)} · ${wkClosed}t` : "0 trades";
      html += `<div class="${wkCls.join(" ")}">
        <div class="cal-day-top"><span class="cal-day-num">WK ${Math.floor(idx / 7) + 1}</span></div>
        <div class="cal-usd mono ${wkClosed > 0 ? (wkUsd >= 0 ? "good" : "bad") : "muted"}">${wkUsdStr}</div>
        <div class="cal-meta mono">${wkMetaStr}</div>
      </div>`;
    }
    html += `</div>`;
    calEl.innerHTML = html;

    const detailCard = $("calDayDetailCard");
    const detailTbl = $("calDayDetailTbl");
    const detailTitle = $("calDayDetailTitle");
    if (detailCard && detailTbl) {
      if (!selectedCalDate) {
        detailCard.hidden = true;
      } else {
        const dayTrades = filteredTrades.filter((t) => getTradeDateIso(t) === selectedCalDate);
        detailTitle.textContent = `Trades on ${selectedCalDate} (${dayTrades.length})`;
        if (!dayTrades.length) {
          detailTbl.innerHTML = `<tbody><tr><td class="muted" style="padding:12px">No entered trades on ${esc(selectedCalDate)}.</td></tr></tbody>`;
        } else {
          detailTbl.innerHTML = `<thead><tr><th>Mode</th><th>Time (PT)</th><th>Market</th><th>Dir</th><th>Entry</th><th>Stop</th><th>Target</th><th>Outcome</th><th>Fee $</th><th>Net $</th><th>Actual R</th></tr></thead><tbody>` +
            dayTrades.map((t) => {
              const res = computeTradeResult(t);
              const rc = res.netR == null ? "muted" : res.netR >= 0 ? "good" : "bad";
              const uStr = res.netDollars == null ? "-" : `${res.netDollars >= 0 ? "+" : "-"}$${Math.abs(res.netDollars).toFixed(2)}`;
              const fStr = res.feeDollars != null ? `$${res.feeDollars.toFixed(2)}` : "-";
              return `<tr>
                <td><span class="badge ${t.mode === "LIVE" ? "live" : "paper"}">${esc(t.mode)}</span></td>
                <td class="mono">${esc(t.timePt)}</td>
                <td class="mono"><strong>${esc(t.market)}</strong></td>
                <td class="${t.direction === "LONG" ? "good" : "bad"}"><strong>${esc(t.direction)}</strong></td>
                <td class="mono">${fmtPrice(t.entry)}</td>
                <td class="mono">${t.stop ? fmtPrice(t.stop, t.userEditedPrices ? 0 : (t.direction === "LONG" ? 1 : -1)) : "-"}</td>
                <td class="mono">${t.target ? fmtPrice(t.target, t.userEditedPrices ? 0 : (t.direction === "LONG" ? 1 : -1)) : "-"}</td>
                <td class="mono">${esc(t.outcome)}</td>
                <td class="mono">${fStr}</td>
                <td class="mono ${rc}"><strong>${uStr}</strong></td>
                <td class="mono ${rc}">${fmtSignedR(res.netR)}</td>
              </tr>`;
            }).join("") + `</tbody>`;
        }
        detailCard.hidden = false;
      }
    }
  }

  function renderEquitySvg(points) {
    const svg = $("equitySvg");
    const w = 600, h = 150, pad = 12;
    if (points.length < 2) {
      svg.innerHTML = `<line x1="0" y1="${h / 2}" x2="${w}" y2="${h / 2}" stroke="#232d3f" stroke-dasharray="4 4"/>` +
        `<text x="${w / 2}" y="${h / 2 - 8}" fill="#566074" font-size="12" text-anchor="middle">Close trades to plot cumulative R</text>`;
      return;
    }
    const minY = Math.min(0, ...points);
    const maxY = Math.max(1, ...points);
    const spanY = maxY - minY || 1;
    const xOf = (i) => pad + (i / (points.length - 1)) * (w - 2 * pad);
    const yOf = (v) => h - pad - ((v - minY) / spanY) * (h - 2 * pad);
    const zeroY = yOf(0);
    const poly = points.map((v, i) => `${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(" ");
    const last = points[points.length - 1];
    const stroke = last >= 0 ? "#3ecf8e" : "#f0605b";
    svg.innerHTML = `
      <line x1="${pad}" y1="${zeroY.toFixed(1)}" x2="${w - pad}" y2="${zeroY.toFixed(1)}" stroke="#2c384e" stroke-dasharray="4 4"/>
      <polyline fill="none" stroke="${stroke}" stroke-width="2.5" points="${poly}"/>
    `;
  }

  function renderFactorTable(tbl, items, keyFn, order) {
    const groups = new Map();
    for (const x of items) {
      const k = keyFn(x);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(x);
    }
    const keys = [...new Set([...order, ...groups.keys()])];
    let html = `<tr><th>Bucket</th><th>N</th><th>Win%</th><th>Net R</th></tr>`;
    for (const k of keys) {
      const arr = groups.get(k) || [];
      if (arr.length === 0) {
        html += `<tr><td>${k}</td><td class="mono muted">0</td><td class="mono muted">-</td><td class="mono muted">-</td></tr>`;
      } else {
        const wins = arr.filter((x) => x.res.rawR > 0).length;
        const mean = arr.reduce((a, b) => a + b.res.netR, 0) / arr.length;
        html += `<tr><td>${k}</td><td class="mono">${arr.length}</td><td class="mono">${((100 * wins) / arr.length).toFixed(0)}%</td><td class="mono ${mean >= 0 ? "good" : "bad"}">${fmtSignedR(mean)}</td></tr>`;
      }
    }
    tbl.innerHTML = html;
  }

  function renderTradeTable() {
    const mktFilter = $("filterMarket").value;
    const historyMktFilter = $("historyFilterMarket") ? $("historyFilterMarket").value : "ALL";
    const todayIso = Engine.vancouverParts(Date.now()).label.slice(0, 10);
    const todayDkNum = Number(todayIso.replace(/-/g, ""));
    const isPostLiveLaunch = todayDkNum >= getLiveLaunchDateKey();
    const calBar = $("calFilterBar");
    if (calBar) {
      if (selectedCalDate) {
        calBar.innerHTML = `<span>Showing trades for <strong>${esc(selectedCalDate)}</strong> (Vancouver day)</span><button id="clearCalFilterBtn" class="btn sm" type="button">Show All Days</button>`;
        calBar.hidden = false;
      } else {
        calBar.hidden = true;
      }
    }
    const todayRows = state.trades.filter((t) => {
      if (isSkippedTrade(t)) return false;
      if (t.practiceDrill) return true;
      if (isPostLiveLaunch && isPreLaunchPaperRep(t)) return false;
      const isTodayOrOpen = getTradeDateIso(t) === todayIso || t.outcome === "OPEN";
      if (!isTodayOrOpen) return false;
      const dec = t.decision || "ENTERED";
      const decOk = decisionFilter === "ALL" || dec === decisionFilter;
      const modeOk = statsFilter === "ALL" || t.mode === statsFilter;
      const mktOk = mktFilter === "ALL" || t.market === mktFilter;
      return decOk && modeOk && mktOk;
    });
    const historyRows = state.trades.filter((t) => {
      if (isSkippedTrade(t)) return false;
      const isTodayOrOpen = getTradeDateIso(t) === todayIso || t.outcome === "OPEN";
      const movedPreLaunchPaper = isPostLiveLaunch && isPreLaunchPaperRep(t);
      if (isTodayOrOpen && !movedPreLaunchPaper) return false;
      const dec = t.decision || "ENTERED";
      const decOk = historyDecisionFilter === "ALL" || dec === historyDecisionFilter;
      const modeOk = statsFilter === "ALL" || t.mode === statsFilter;
      const mktOk = historyMktFilter === "ALL" || t.market === historyMktFilter;
      return decOk && modeOk && mktOk;
    });
    const skippedMktFilter = $("skippedFilterMarket") ? $("skippedFilterMarket").value : "ALL";
    const allSkipped = state.trades.filter((t) => isSkippedTrade(t));
    const skippedRows = allSkipped.filter((t) => {
      const modeOk = statsFilter === "ALL" || t.mode === statsFilter;
      const mktOk = skippedMktFilter === "ALL" || t.market === skippedMktFilter;
      return modeOk && mktOk;
    });
    if ($("skippedTabBtn")) {
      $("skippedTabBtn").textContent = allSkipped.length > 0 ? `Archived Skips (${allSkipped.length})` : "Archived Skips";
    }

    const boStatus = computeBreakoutStatus();
    const acctRiskPct = Number(state.riskPct || 0.75);
    const nightlySlotMaps = new Map();
    const getRowSlot = (t) => {
      if (Number(t.dateKey) < AUTO_ACTIVE_START_DATEKEY || isSkippedTrade(t)) return null;
      const dk = Number(t.dateKey);
      if (!nightlySlotMaps.has(dk)) nightlySlotMaps.set(dk, evaluateNightly3Plus1(dk, boStatus));
      return nightlySlotMaps.get(dk).get(t.id) || null;
    };
    const renderRowsHtml = (rows, emptyMsg) => {
      if (rows.length === 0) {
        return `<tr><td colspan="12" class="muted" style="text-align:center;padding:18px">${emptyMsg}</td></tr>`;
      }
      return rows
      .map((t) => {
        const dec = t.decision || (t.outcome === "SKIPPED" ? "SKIPPED" : "ENTERED");
        const isFrozen = dec === "ENTERED" && t.lockedAtEnter && t.lockedRiskUsd != null;
        const res = computeTradeResult(t);
        const rowSlot = getRowSlot(t);
        const sug = calcSuggestedTradeRisk(t, boStatus, rowSlot);
        const dispRiskUsd = dec === "ENTERED"
          ? Number(res.isActualUsd || t.boActualRiskUsd || isFrozen ? res.riskDollars : (isFrozen ? t.lockedRiskUsd : sug.suggestedUsd))
          : sug.suggestedUsd;
        const sz = calcBreakoutSize(t, dispRiskUsd);
        const qtyStr = t.boQty > 0
          ? (t.userCustomQty ? String(Number(Number(t.boQty).toFixed(4))) : formatBreakoutQty(t.market, Number(t.boQty)))
          : (isFrozen && t.lockedQty ? t.lockedQty : (sz ? formatBreakoutQty(t.market, sz.qty) : null));
        const notionalDisp = t.boQty > 0
          ? Math.round(Number(t.boQty) * Number(t.fill || t.entry || 0))
          : (isFrozen && t.lockedNotional != null ? t.lockedNotional : (sz ? Math.round(sz.notional) : 0));
        const levDisp = t.boQty > 0 && boStatus.liveBalance > 0
          ? ((Number(t.boQty) * Number(t.fill || t.entry || 0)) / boStatus.liveBalance)
          : (isFrozen && t.lockedLev != null ? t.lockedLev : (sz ? sz.lev : 0));
        const qtyNum = Number(qtyStr || 0);
        const entryPx = Number(t.fill || t.entry || 0);
        const stopPx = Number(t.stop || 0);
        const hasValidStop = qtyNum > 0 && entryPx > 0 && stopPx > 0 && Math.abs(entryPx - stopPx) > 0;
        const priceRiskUsd = hasValidStop
          ? Number((Math.abs(entryPx - stopPx) * qtyNum).toFixed(2))
          : (dec === "ENTERED" ? res.riskDollars : dispRiskUsd);
        const feeForRow = res.hasActualFee
          ? Math.abs(Number(t.actualFeeDollars))
          : (hasValidStop ? Number((getStopFeeAndSwapPerUnit(entryPx, stopPx, t.market) * qtyNum).toFixed(2)) : 0);
        const totalRiskWithFee = Number((priceRiskUsd + feeForRow).toFixed(2));
        const boBeforeFeeHtml = (!res.isActualUsd && priceRiskUsd > 0)
          ? `Breakout <strong>$${priceRiskUsd.toFixed(2)}</strong> <button type="button" class="mini-copy" data-copy="${priceRiskUsd.toFixed(2)}" title="Copy $${priceRiskUsd.toFixed(2)} before-fee dollar risk for Breakout">⧉</button> · `
          : "";
        const szStr = (qtyStr || dec === "ENTERED")
          ? `<div class="px-cell"><input type="text" inputmode="decimal" class="qty-inline mono" data-act="edit-qty" data-id="${esc(t.id)}" value="${esc(qtyStr || "")}" placeholder="Qty" title="Position size (units/shares) — type your actual size"><button type="button" class="mini-copy" data-copy="${esc(qtyStr || "")}" title="Click to copy ${esc(qtyStr || "")} ${esc(t.market)}" ${qtyStr ? "" : "hidden"}>⧉</button></div><span class="sub-1r">${boBeforeFeeHtml}${totalRiskWithFee > 0 ? `Risk $${totalRiskWithFee.toFixed(2)} (incl. $${feeForRow.toFixed(2)} fee)` : ""}${notionalDisp > 0 ? ` · $${Number(notionalDisp).toLocaleString()} (${Number(levDisp).toFixed(1)}x)` : ""}</span>`
          : "-";
        const dirNum = t.userEditedPrices ? 0 : (t.direction === "LONG" ? 1 : -1);
        const entryClean = fmtPrice(t.fill != null ? t.fill : t.entry);
        const stopClean = t.stop ? fmtPrice(t.stop, dirNum) : null;
        const tgtClean = t.target ? fmtPrice(t.target, dirNum) : null;
        const rCls = res.netR == null ? "muted" : res.netR >= 0 ? "good" : "bad";
        const estPlaceholder = res.estNetDollars == null ? "+$ / -$" : `${res.estNetDollars >= 0 ? "+" : "-"}$${Math.abs(res.estNetDollars).toFixed(2)}`;
        const actualValStr = res.isActualUsd
          ? `${res.netDollars >= 0 ? "+" : "-"}$${Math.abs(res.netDollars).toFixed(2)}`
          : "";
        const feePlaceholder = res.estFeeDollars != null ? `$${res.estFeeDollars.toFixed(2)}` : "$0.00";
        const feeValStr = res.hasActualFee ? `$${Number(t.actualFeeDollars).toFixed(2)}` : "";
        const actualRSub = res.isActualUsd ? `<span class="sub-1r">1R: $${res.riskDollars.toFixed(2)}</span>` : "";
        const rowCls = dec === "PENDING" ? "pending-row" : dec === "SKIPPED" ? "skipped-row" : "";
        const tpLabel = t.tpR ? ` (${Number(t.tpR).toFixed(2).replace(/\.?0+$/, "")}R)` : "";
        const gCls = sug.grade === "A+" ? "aplus" : sug.grade.toLowerCase();
        const gradeTip = `Setup Grade ${sug.gradeLabel || sug.grade}${sug.promoted ? " (24h sweep)" : ""} (${sug.gradeMult.toFixed(2)}x size${state.useGradedRisk === false ? " · graded OFF" : ""}${sug.slotMult < 1 ? ` · Slot #${sug.nightOrder} ${Math.round(sug.slotMult * 100)}%` : ""}) · Safe $${sug.suggestedUsd.toFixed(2)}`;
        const slotCls = rowSlot ? (rowSlot.slotType === "WILDCARD" ? "slot-wildcard" : (rowSlot.slotType === "BLOCKED" ? "slot-blocked" : "slot-primary")) : "";
        const slotHtml = rowSlot ? `<span class="slot-pill ${slotCls}" title="${esc(rowSlot.reason || rowSlot.badge)}">${esc(rowSlot.badge)}</span>` : "";
        const earnHtml = rowSlot?.postEarningsCaution ? `<span class="slot-pill slot-post-earn" title="${esc(rowSlot.reason || "Post-earnings evening")}">⚠ POST-EARNINGS</span>` : "";
        return `<tr class="${rowCls}">
          <td>
            <div class="act-pills">
              <button class="btn-enter ${dec === "ENTERED" ? "on" : ""}" data-act="enter" data-id="${esc(t.id)}" title="Mark that you took this trade">✓ Entered</button>
              <button class="btn-skip ${dec === "SKIPPED" ? "on" : ""}" data-act="skip" data-id="${esc(t.id)}" title="Mark that you skipped this alert">✕ Skip</button>
              <span class="badge mode-clickable ${t.mode === "LIVE" ? "live" : "paper"}" data-act="toggle-mode" data-id="${esc(t.id)}" title="Click to toggle Paper / Live">${esc(t.mode)}</span>
            </div>
          </td>
          <td class="mono small">${esc(t.timePt)}</td>
          <td class="mono"><strong>${esc(t.market)}</strong> <span class="${t.direction === "LONG" ? "good" : "bad"}"><strong>${esc(t.direction)}</strong></span><span class="grade-pill grade-${gCls}" title="${esc(gradeTip)}">${esc(sug.gradeLabel || sug.grade)}</span>${slotHtml}${earnHtml}</td>
          <td class="mono"><div class="px-cell"><input type="text" inputmode="decimal" class="px-inline mono" data-act="edit-entry" data-id="${esc(t.id)}" value="${esc(entryClean)}" title="Type to update entry/fill price"><button type="button" class="mini-copy" data-copy="${esc(entryClean)}" title="Click to copy entry">⧉</button></div></td>
          <td class="mono"><div class="px-cell"><input type="text" inputmode="decimal" class="px-inline mono" data-act="edit-stop" data-id="${esc(t.id)}" value="${esc(stopClean || "")}" placeholder="-" title="Type to update stop price">${stopClean ? `<button type="button" class="mini-copy" data-copy="${esc(stopClean)}" title="Click to copy stop">⧉</button>` : ""}</div></td>
          <td class="mono"><div class="px-cell"><input type="text" inputmode="decimal" class="px-inline mono" data-act="edit-target" data-id="${esc(t.id)}" value="${esc(tgtClean || "")}" placeholder="-" title="Type to update target price">${tgtClean ? `<button type="button" class="mini-copy" data-copy="${esc(tgtClean)}" title="Click to copy target">⧉</button>` : ""}<span class="muted small">${tpLabel}</span></div></td>
          <td class="mono small">${szStr}</td>
          <td class="mono small">${esc(formatMorningCutoffOutcome(t))}</td>
          <td>
            <div class="net-cell">
              <button type="button" class="btn-sign" data-act="flip-sign" data-id="${esc(t.id)}" title="Flip between positive (+) and negative (-)">±</button>
              <input type="text" inputmode="decimal" class="usd-inline mono ${res.isActualUsd ? (res.netDollars >= 0 ? "good" : "bad") : ""}" data-act="actual-usd" data-id="${esc(t.id)}" value="${esc(actualValStr)}" placeholder="${esc(estPlaceholder)}" title="Total $ made (e.g. 28.50) or lost (e.g. -22.26) after fees">
            </div>
          </td>
          <td><input type="text" inputmode="decimal" class="fee-inline mono" data-act="fee-usd" data-id="${esc(t.id)}" value="${esc(feeValStr)}" placeholder="${esc(feePlaceholder)}" title="Total fee $ paid on this trade (e.g. 0.67)"></td>
          <td class="mono ${rCls}"><strong>${fmtSignedR(res.netR)}</strong>${actualRSub}</td>
          <td>
            <button class="btn sm" data-act="edit" data-id="${esc(t.id)}">Edit</button>
            <button class="btn sm" data-act="del" data-id="${esc(t.id)}">Del</button>
          </td>
        </tr>`;
      })
      .join("");
    };
    const paperRepBanner = isHolidayPaperRepDate(todayDkNum)
      ? `🎯 <strong>Holiday Paper-Rep Week (Dec 27 – Jan 2 · Auto-LIVE Sun Jan 3)</strong> · `
      : "";
    const emptyTodayMsg = isHolidayPauseDate(todayDkNum)
      ? `🎄 <strong>Holiday Pause Active (Dec 24 – Jan 2)</strong> · Fresh <strong>$${Number(state.acctSize || 10000).toLocaleString()} ${esc(boStatus.plan.name)}</strong> ready. Live entries &amp; TradingView alerts resume automatically on <strong>Sun Jan 3, 2027 at 5:00 p.m. PT</strong> (watching <strong>${esc(getActiveRosterKeys().join(", "))}</strong>). Any holiday setups go to <button type="button" class="btn sm" data-goto-tab="skipped" style="margin:0 4px">Archived Skips (${skippedRows.length})</button>.`
      : `${paperRepBanner}No valid alerts have fired yet tonight (${esc(todayIso)} · watching <strong>${esc(getActiveRosterKeys().join(", "))}</strong>). <button type="button" class="btn sm" data-act="spawn-practice" style="margin:0 4px">🎯 Practice Fast-Copy Card (Paper)</button> <button type="button" class="btn sm" data-goto-tab="history" style="margin:0 4px">Past Trades (${historyRows.length})</button> <button type="button" class="btn sm" data-goto-tab="calendar">P&amp;L Calendar</button>`;
    renderFastExecBanner(todayRows, boStatus, getRowSlot);
    $("tradeLogBody").innerHTML = renderRowsHtml(todayRows, emptyTodayMsg);
    if ($("historyLogBody")) {
      $("historyLogBody").innerHTML = renderRowsHtml(historyRows, "No past trades match this filter.");
    }
    if ($("skippedLogBody")) {
      $("skippedLogBody").innerHTML = renderRowsHtml(skippedRows, "No skipped alerts archived yet.");
    }
  }

  function applyDecisionToggle(id, act) {
    const t = state.trades.find((x) => x.id === id);
    if (!t) return;
    if (t.practiceDrill && act === "skip") {
      clearPracticeDrill();
      return;
    }
    if (act === "enter") {
      t.decision = t.decision === "ENTERED" ? "PENDING" : "ENTERED";
      if (t.decision === "ENTERED") {
        if (t.outcome === "SKIPPED") t.outcome = "OPEN";
        t.acctSize = state.acctSize;
        t.riskPct = state.riskPct;
        t.feePct = getMarketFeeProfile(t.market).sideFeePct;
        freezeTradeOnEnter(t, null, true);
      } else if (t.actualNetDollars == null) {
        clearTradeLock(t);
      }
    } else if (act === "skip") {
      t.decision = t.decision === "SKIPPED" ? "PENDING" : "SKIPPED";
      if (t.decision === "SKIPPED") {
        if (t.actualNetDollars == null) clearTradeLock(t);
      } else if (t.outcome === "SKIPPED") {
        t.outcome = "OPEN";
      }
    }
    reconcileBreakoutAutoDuplicates();
    const snapOpen = window.BREAKOUT_LIVE_ACCOUNT?.openPositions;
    if (Array.isArray(snapOpen) && snapOpen.length) {
      applyBreakoutLiveSnapshot(true);
    }
    saveState();
    renderAll();
  }

  function bindTradeTableEvents(tbodyEl) {
    if (!tbodyEl) return;
    tbodyEl.addEventListener("click", (e) => {
    const gotoBtn = e.target.closest("[data-goto-tab]");
    if (gotoBtn) {
      document.querySelector(`.tabs button[data-tab="${gotoBtn.dataset.gotoTab}"]`)?.click();
      return;
    }
    if (e.target.closest('[data-act="spawn-practice"]')) {
      spawnOrCyclePracticeDrill(false);
      return;
    }
    const copyEl = e.target.closest("[data-copy]");
    if (copyEl) {
      const val = copyEl.dataset.copy;
      copyTextReliable(val).then((ok) => {
        if (!ok) return;
        const origHtml = copyEl.innerHTML;
        copyEl.classList.add("copied");
        if (copyEl.classList.contains("copy-qty-btn") || copyEl.classList.contains("risk-pill")) {
          copyEl.innerHTML = `✓ Copied ${esc(val)}`;
        } else if (copyEl.classList.contains("mini-copy")) {
          copyEl.textContent = "✓";
        }
        setTimeout(() => {
          copyEl.classList.remove("copied");
          if (copyEl.classList.contains("copy-qty-btn") || copyEl.classList.contains("risk-pill") || copyEl.classList.contains("mini-copy")) copyEl.innerHTML = origHtml;
        }, 1200);
      });
      return;
    }

    const btn = e.target.closest("[data-act]");
    if (!btn) return;
    const id = btn.dataset.id;
    const t = state.trades.find((x) => x.id === id);
    if (!t) return;
    const act = btn.dataset.act;
    if (act === "enter" || act === "skip") {
      applyDecisionToggle(id, act);
    } else if (act === "toggle-mode") {
      t.mode = t.mode === "LIVE" ? "PAPER" : "LIVE";
      t.userToggledMode = true;
      reconcileBreakoutAutoDuplicates();
      const snapOpen = window.BREAKOUT_LIVE_ACCOUNT?.openPositions;
      if (Array.isArray(snapOpen) && snapOpen.length) {
        applyBreakoutLiveSnapshot(true);
      }

      saveState();
      renderAll();
    } else if (act === "flip-sign") {
      if (t.actualNetDollars != null && t.actualNetDollars !== "" && Number.isFinite(Number(t.actualNetDollars))) {
        t.actualNetDollars = -Number(t.actualNetDollars);
        if (t.userLockedOutcome || t.outcome === "WIN" || t.outcome === "LOSS") {
          t.outcome = t.actualNetDollars >= 0 ? "WIN" : "LOSS";
        }
        saveState();
        renderAll();
      }
    } else if (act === "del") {
      state.trades = state.trades.filter((x) => x.id !== id);
      reconcileBreakoutAutoDuplicates();
      const snapOpen = window.BREAKOUT_LIVE_ACCOUNT?.openPositions;
      if (Array.isArray(snapOpen) && snapOpen.length) {
        applyBreakoutLiveSnapshot(true);
      }

      saveState();
      renderAll();
    } else if (act === "edit") {
      const drawer = $("manualDrawer");
      if (drawer) drawer.open = true;
      $("editId").value = t.id;
      $("fMode").value = t.mode;
      $("fMarket").value = t.market;
      $("fDir").value = t.direction;
      $("fTime").value = t.timePt;
      $("fEntry").value = t.entry;
      $("fFill").value = t.fill;
      $("fStop").value = t.stop;
      $("fTarget").value = t.target;
      $("fAgree").value = String(t.emaAgree ?? 0);
      $("fBeyond").value = t.beyondAtr != null ? t.beyondAtr : "";
      $("fGapAge").value = t.gapAge != null ? t.gapAge : "";
      $("fOutcome").value = t.outcome;
      $("fExit").value = t.exitPrice != null ? t.exitPrice : "";
      if ($("fRiskUsd")) $("fRiskUsd").value = t.customRiskDollars != null ? t.customRiskDollars : "";
      if ($("fActualUsd")) $("fActualUsd").value = t.actualNetDollars != null ? t.actualNetDollars : "";
      if ($("fFeeUsd")) $("fFeeUsd").value = t.actualFeeDollars != null ? t.actualFeeDollars : "";
      $("fNotes").value = t.notes || "";
      $("saveTradeBtn").textContent = "Update Trade";
      updateSizeCalc();
      drawer?.scrollIntoView({ behavior: "smooth" });
    }
  });

    tbodyEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.target.matches('input[data-act="actual-usd"]') || e.target.matches('input[data-act="fee-usd"]') || e.target.matches('input[data-act="risk-usd"]') || e.target.matches('input[data-act="edit-entry"]') || e.target.matches('input[data-act="edit-stop"]') || e.target.matches('input[data-act="edit-target"]') || e.target.matches('input[data-act="edit-qty"]'))) {
      e.preventDefault();
      e.target.blur();
    }
  });

    tbodyEl.addEventListener("change", (e) => {
    const qtyInp = e.target.closest('input[data-act="edit-qty"]');
    if (qtyInp) {
      const t = state.trades.find((x) => x.id === qtyInp.dataset.id);
      if (!t) return;
      const cleaned = qtyInp.value.trim().replace(/[$,\s]/g, "");
      if (!cleaned) {
        delete t.userCustomQty;
        t.boQty = null;
        t.boActualRiskUsd = null;
        if (!t.userCustomRisk) clearTradeLock(t);
        if (t.decision === "ENTERED") freezeTradeOnEnter(t, null, true);
        saveState();
        renderAll();
        return;
      }
      const num = Number(cleaned);
      if (!Number.isFinite(num) || num <= 0) {
        renderTradeTable();
        return;
      }
      t.boQty = num;
      t.userCustomQty = true;
      delete t.userCustomRisk;
      t.customRiskDollars = null;
      recalcActualRiskFromBoQty(t);
      t.lockedQty = String(Number(num.toFixed(4)));
      reconcileBreakoutAutoDuplicates();
      const snapOpen = window.BREAKOUT_LIVE_ACCOUNT?.openPositions;
      if (Array.isArray(snapOpen) && snapOpen.length) {
        applyBreakoutLiveSnapshot(true);
      }

      saveState();
      renderAll();
      return;
    }
    const pxInp = e.target.closest('input[data-act="edit-entry"], input[data-act="edit-stop"], input[data-act="edit-target"]');
    if (pxInp) {
      const t = state.trades.find((x) => x.id === pxInp.dataset.id);
      if (!t) return;
      const cleaned = pxInp.value.trim().replace(/[$,\s]/g, "");
      const num = Number(cleaned);
      if (!cleaned || !Number.isFinite(num) || num <= 0) {
        renderTradeTable();
        return;
      }
      const actPx = pxInp.dataset.act;
      if (actPx === "edit-entry") {
        t.entry = num;
        t.fill = num;
      } else if (actPx === "edit-stop") {
        t.stop = num;
      } else if (actPx === "edit-target") {
        t.target = num;
      }
      t.userEditedPrices = true;
      if (Number(t.boQty) > 0 && !t.userCustomRisk) recalcActualRiskFromBoQty(t);
      const dir = t.direction === "LONG" ? 1 : -1;
      const riskPts = dir * (Number(t.fill || t.entry) - Number(t.stop));
      if (riskPts > 0 && Number(t.target) > 0) {
        t.tpR = Number(((dir * (Number(t.target) - Number(t.fill || t.entry))) / riskPts).toFixed(4));
      }
      reconcileBreakoutAutoDuplicates();
      const snapOpen = window.BREAKOUT_LIVE_ACCOUNT?.openPositions;
      if (Array.isArray(snapOpen) && snapOpen.length) {
        applyBreakoutLiveSnapshot(true);
      }

      saveState();
      renderAll();
      return;
    }

    const feeInp = e.target.closest('input[data-act="fee-usd"]');
    if (feeInp) {
      const t = state.trades.find((x) => x.id === feeInp.dataset.id);
      if (!t) return;
      const cleaned = feeInp.value.trim().replace(/[$,+\s-]/g, "");
      if (!cleaned) {
        t.actualFeeDollars = null;
        saveState();
        renderAll();
        return;
      }
      const num = Number(cleaned);
      if (!Number.isFinite(num) || num < 0) {
        renderTradeTable();
        return;
      }
      t.actualFeeDollars = Number(Math.abs(num).toFixed(2));
      t.userEditedFee = true;
      if (t.decision !== "ENTERED") {
        t.decision = "ENTERED";
        t.acctSize = state.acctSize;
        t.riskPct = state.riskPct;
        t.feePct = getMarketFeeProfile(t.market).sideFeePct;
      }
      freezeTradeOnEnter(t);
      reconcileBreakoutAutoDuplicates();
      const snapOpen = window.BREAKOUT_LIVE_ACCOUNT?.openPositions;
      if (Array.isArray(snapOpen) && snapOpen.length) {
        applyBreakoutLiveSnapshot(true);
      }

      saveState();
      renderAll();
      return;
    }
    const riskInp = e.target.closest('input[data-act="risk-usd"]');
    if (riskInp) {
      const t = state.trades.find((x) => x.id === riskInp.dataset.id);
      if (!t) return;
      const cleaned = riskInp.value.trim().replace(/[$,+\s-]/g, "");
      if (!cleaned) {
        t.customRiskDollars = null;
        delete t.userCustomRisk;
        saveState();
        renderAll();
        return;
      }
      const num = Number(cleaned);
      if (!Number.isFinite(num) || num <= 0) {
        renderTradeTable();
        return;
      }
      t.customRiskDollars = Number(num.toFixed(2));
      t.userCustomRisk = true;
      if (t.decision !== "ENTERED") {
        t.decision = "ENTERED";
        t.acctSize = state.acctSize;
        t.riskPct = state.riskPct;
        t.feePct = state.feePct;
      }
      freezeTradeOnEnter(t, null, true);
      reconcileBreakoutAutoDuplicates();
      const snapOpen = window.BREAKOUT_LIVE_ACCOUNT?.openPositions;
      if (Array.isArray(snapOpen) && snapOpen.length) {
        applyBreakoutLiveSnapshot(true);
      }

      saveState();
      renderAll();
      return;
    }

    const inp = e.target.closest('input[data-act="actual-usd"]');
    if (!inp) return;
    const t = state.trades.find((x) => x.id === inp.dataset.id);
    if (!t) return;
    const raw = inp.value.trim();
    const cleaned = raw.replace(/[$,\s]/g, "");
    if (!cleaned) {
      t.actualNetDollars = null;
      if (t.outcome === "OPEN") delete t.closedTs;
      reconcileBreakoutAutoDuplicates();
      const snapOpen = window.BREAKOUT_LIVE_ACCOUNT?.openPositions;
      if (Array.isArray(snapOpen) && snapOpen.length) {
        applyBreakoutLiveSnapshot(true);
      }

      saveState();
      renderAll();
      return;
    }
    let num = Number(cleaned);
    if (!Number.isFinite(num)) {
      renderTradeTable();
      return;
    }
    if (t.outcome === "LOSS" && num > 0 && !raw.startsWith("+")) {
      num = -Math.abs(num);
    }
    if (t.outcome === "OPEN" && num !== 0) {
      t.outcome = num >= 0 ? "WIN" : "LOSS";
      t.userLockedOutcome = true;
    }
    t.actualNetDollars = Number(num.toFixed(2));
    t.userEditedPnl = true;
    if (!t.closedTs) t.closedTs = Date.now();
    t.rowUpdatedAt = Date.now();
    if (t.decision !== "ENTERED") {
      t.decision = "ENTERED";
      t.acctSize = state.acctSize;
      t.riskPct = state.riskPct;
      t.feePct = state.feePct;
    }
    freezeTradeOnEnter(t);
    saveState();
    renderAll();
  });
  }
  bindTradeTableEvents($("tradeLogBody"));
  bindTradeTableEvents($("historyLogBody"));
  bindTradeTableEvents($("skippedLogBody"));

  // -------------------- Export / Import --------------------
  $("exportCsvBtn").addEventListener("click", () => {
    const cols = ["decision", "mode", "timePt", "market", "direction", "entry", "fill", "stop", "target", "emaAgree", "beyondAtr", "gapAge", "outcome", "exitPrice", "riskDollarsBeforeFees", "actualNetDollars", "actualFeeDollars", "netR", "netDollars", "notes"];
    const lines = [cols.join(",")];
    for (const t of state.trades) {
      const res = computeTradeResult(t);
      const row = [
        t.decision || "ENTERED", t.mode, t.timePt, t.market, t.direction, t.entry, t.fill, t.stop, t.target, t.emaAgree,
        t.beyondAtr ?? "", t.gapAge ?? "", t.outcome, t.exitPrice ?? "", res.riskDollars != null ? res.riskDollars.toFixed(2) : "", t.actualNetDollars ?? "", t.actualFeeDollars ?? "", res.netR != null ? res.netR.toFixed(4) : "",
        res.netDollars != null ? res.netDollars.toFixed(2) : "", `"${(t.notes || "").replace(/"/g, '""')}"`
      ];
      lines.push(row.join(","));
    }
    downloadBlob(lines.join("\n"), `asian-ifvg-journal-${new Date().toISOString().slice(0, 10)}.csv`, "text/csv");
  });

  $("exportJsonBtn").addEventListener("click", () => {
    downloadBlob(JSON.stringify(state, null, 2), `asian-ifvg-backup-${new Date().toISOString().slice(0, 10)}.json`, "application/json");
  });

  $("importJsonInput").addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (Array.isArray(parsed.trades)) {
          state = parsed;
          saveState();
          syncModeUI();
          renderAll();
        }
      } catch (_) {
        alert("Invalid JSON backup file.");
      }
    };
    reader.readAsText(file);
  });

  function downloadBlob(text, filename, type) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = filename;
    a.click();
  }

  // -------------------- Live Bybit / Hyperliquid Fetch --------------------
  async function fetchBybitCandles(sym, interval, barsBack) {
    const bybitInt = interval === "15m" ? "15" : interval === "1h" ? "60" : "240";
    const symbol = `${String(sym).toUpperCase()}USDT`;
    const byT = new Map();
    let cursorEnd = Date.now();
    const maxPages = Math.min(6, Math.max(1, Math.ceil(barsBack / 1000)));
    for (let page = 0; page < maxPages; page++) {
      const url = `${BYBIT_KLINE_URL}?category=linear&symbol=${encodeURIComponent(symbol)}&interval=${bybitInt}&limit=1000&end=${cursorEnd}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Bybit HTTP ${res.status}`);
      const data = await res.json();
      if (Number(data?.retCode) !== 0 || !Array.isArray(data?.result?.list)) {
        throw new Error(`Bybit retCode ${data?.retCode}`);
      }
      const list = data.result.list;
      if (!list.length) break;
      let oldestT = Infinity;
      for (const r of list) {
        const t = Number(r[0]), o = Number(r[1]), h = Number(r[2]), l = Number(r[3]), c = Number(r[4]), v = Number(r[5] || 0);
        if (!Number.isFinite(t) || !Number.isFinite(c)) continue;
        if (t < oldestT) oldestT = t;
        byT.set(t, { t, o, h, l, c, v });
      }
      if (!Number.isFinite(oldestT) || list.length < 1000 || byT.size >= barsBack) break;
      cursorEnd = oldestT - 1;
    }
    return [...byT.values()].sort((a, b) => a.t - b.t);
  }

  async function fetchCandles(coin, interval, barsBack) {
    if (!String(coin).startsWith("xyz:")) {
      try {
        const bb = await fetchBybitCandles(coin, interval, barsBack);
        if (Array.isArray(bb) && bb.length >= 20) return bb;
      } catch (_) {}
    }
    const stepMs = interval === "15m" ? 15 * 60_000 : interval === "1h" ? 60 * 60_000 : 240 * 60_000;
    const endTime = Date.now();
    const startTime = endTime - barsBack * stepMs;
    const res = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "candleSnapshot", req: { coin, interval, startTime, endTime } }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  $("checkOpenBtn")?.addEventListener("click", async () => {
    const openTrades = state.trades.filter((t) => t.outcome === "OPEN");
    if (!openTrades.length) {
      $("openCheckMsg").textContent = "No OPEN trades to check.";
      return;
    }
    $("openCheckMsg").textContent = "Checking live Breakout (xyz:) 15m candles…";
    try {
      const markets = [...new Set(openTrades.map((t) => t.market))];
      const cache = {};
      for (const m of markets) {
        cache[m] = (await fetchCandles(MARKET_LIMITS[m].coin, "15m", 260)).map(Engine.normalizeCandle);
      }
      let updated = 0;
      for (const t of openTrades) {
        if (evaluateLockedOpenTrade(t, cache[t.market], MARKET_LIMITS[t.market])) updated++;
      }
      reconcileBreakoutAutoDuplicates();
      const snapOpen = window.BREAKOUT_LIVE_ACCOUNT?.openPositions;
      if (Array.isArray(snapOpen) && snapOpen.length) {
        applyBreakoutLiveSnapshot(true);
      }

      saveState();
      renderAll();
      $("openCheckMsg").textContent = `Checked ${openTrades.length} open trade(s). Updated ${updated}.`;
    } catch (err) {
      $("openCheckMsg").textContent = `Live check failed: ${err.message}`;
    }
  });

  // -------------------- Tab 2: Live Scanner --------------------
  async function refreshScanner() {
    $("scanUpdated").textContent = "Fetching xyz:INTC, xyz:CRWV, xyz:SILVER, xyz:GOLD…";
    const grid = $("scannerGrid");
    try {
      const entries = await Promise.all(
        getActiveRosterKeys().map(async (key) => {
          const lim = MARKET_LIMITS[key];
          const coin = lim.coin;
          const [c15, c1h, c4h] = await Promise.all([
            fetchCandles(coin, "15m", 600),
            fetchCandles(coin, "1h", 200),
            fetchCandles(coin, "4h", 120),
          ]);
          const sim = Engine.runAsianFvgSimulation(c15, c1h, c4h, {
            marketKey: key,
            isCrypto: Boolean(lim.isCrypto),
            tpR: 2.0,
            minGapAtr: 0.30,
            maxStopAtr: 4.0,
            minStopAtr: lim.minStopAtr,
            waitCandles: lim.waitCandles || 0,
            stopCandle: lim.stopCandle || "1700",
            stopBufferAtr: lim.stopBufferAtr ?? 0.0,
            round2Decimals: true,
            useTightStretch: lim.useStretch,
            morningCutoffHour: lim.cutoff,
            feeRatePerSide: lim.isCrypto ? 0.0004 : 0.0002,
            swapRatePer4h: 0.000055,
            metalSweepBoost: state.metalSweepBoost !== false,
            includeWeekends: Boolean(lim.isCrypto && state.weekendSignals !== false),
          });
          return { key, coin, lim, sim };
        })
      );

      $("scanUpdated").textContent = `Updated ${Engine.vancouverParts(Date.now()).label} PT`;
      grid.innerHTML = entries
        .map(({ key, coin, lim, sim }) => {
          const l = sim.latest;
          if (!l) return `<div class="scan-card"><strong>${key}</strong><span class="muted">No data</span></div>`;
          const above15 = l.ema15 ? (l.close > l.ema15 ? "▲" : "▼") : "-";
          const above1h = l.ema1h ? (l.close > l.ema1h ? "▲" : "▼") : "-";
          const above4h = l.ema4h ? (l.close > l.ema4h ? "▲" : "▼") : "-";
          const visibleSignals = sim.signals.filter((s) => {
            if (state.skipPlainC === false) return true;
            const g = Engine.gradeAsianFvgSignal(s.timePt, null, s.emaAgree, lim.isCrypto ? "CRYPTO" : key, state.metalSweepBoost !== false && Boolean(s.swept24h));
            return g.grade !== "C";
          });
          const recent = [...visibleSignals].reverse().slice(0, 5);
          const isMetalClock = typeof Engine.isMetalMarketKey === "function" && Engine.isMetalMarketKey(key);
          const isWinterMetal = isMetalClock && typeof Engine.laParts === "function" && Engine.vancouverParts(Date.now()).hour !== Engine.laParts(Date.now()).hour;
          const sessWindowTxt = isWinterMetal ? "US 17:00–21:00 (18:00–22:00 BC)" : "17:00–21:00 PT";

          return `<div class="scan-card">
            <div class="scan-head">
              <div><strong>${key}</strong> <span class="small mono muted">(${coin})</span></div>
              <div class="scan-price">${fmtPrice(l.close)}</div>
            </div>
            <div class="small mono muted">
              ATR14: ${fmtPrice(l.atr14)} · EMA50: 15m ${above15} · 1h ${above1h} · 4h ${above4h}
            </div>
            <div class="small">
              <strong>Rule:</strong> ${lim.ruleLabel}<br>
              <span class="muted">Session: ${l.inSession ? `IN SESSION (${sessWindowTxt})` : `Outside ${sessWindowTxt}`}</span>
            </div>
            <div>
              <div class="lbl">Recent Session Signals</div>
              <table class="mini-tbl">
                <tr><th>Time PT</th><th>Dir</th><th>Entry</th><th>TP</th><th>Status</th><th></th></tr>
                ${recent
                  .map(
                    (s) => `<tr>
                      <td class="mono">${s.timePt.slice(5)}</td>
                      <td class="${s.direction === "LONG" ? "good" : "bad"}">${s.direction}</td>
                      <td class="mono">${fmtPrice(s.entry)}</td>
                      <td class="mono">${s.tpR ? s.tpR.toFixed(2) + "R" : "2R"}</td>
                      <td class="mono">${s.status}</td>
                      <td><button class="btn sm send-sig" data-mkt="${key}" data-sig='${JSON.stringify(s).replace(/'/g, "&#39;")}'>Log</button></td>
                    </tr>`
                  )
                  .join("")}
              </table>
            </div>
          </div>`;
        })
        .join("");
    } catch (err) {
      $("scanUpdated").textContent = `Error: ${err.message}`;
    }
  }

  $("refreshScanBtn").addEventListener("click", refreshScanner);

  $("scannerGrid").addEventListener("click", (e) => {
    const btn = e.target.closest("button.send-sig");
    if (!btn) return;
    const s = JSON.parse(btn.dataset.sig);
    $("fMarket").value = btn.dataset.mkt;
    $("fDir").value = s.direction;
    $("fTime").value = s.timePt;
    $("fEntry").value = s.entry;
    $("fFill").value = s.entry;
    $("fStop").value = s.stop;
    delete $("fTarget").dataset.manual;
    $("fTarget").value = s.target;
    $("fAgree").value = String(s.emaAgree);
    $("fBeyond").value = s.beyondAtr != null ? s.beyondAtr.toFixed(2) : "";
    $("fGapAge").value = s.gapAge != null ? String(s.gapAge) : "";
    $("fOutcome").value = s.status === "WIN" || s.status === "LOSS" || s.status === "TIME_6AM" || s.status === "TIME_48H" ? s.status : "OPEN";
    $("fExit").value = s.exitPrice != null ? s.exitPrice : "";
    updateSizeCalc();
    document.querySelector('.tabs button[data-tab="journal"]').click();
  });

  // -------------------- Tab 3: Backtest Audit --------------------
  function renderAudit() {
    const audit = window.BACKTEST_AUDIT;
    if (!audit) {
      $("auditMeta").textContent = "Run scripts/run_backtest.mjs to populate audit.";
      return;
    }
    $("auditMeta").textContent = `Exact Hyperliquid (xyz:) 15m candles · Fee model: ${(audit.feeRatePerSide * 100).toFixed(2)}%/side · Generated ${audit.generatedAt.slice(0, 10)}`;

    const rows = Object.values(audit.markets);
    $("auditSummaryTbl").innerHTML = `
      <thead>
        <tr>
          <th>Market</th><th>Role</th><th>Window (PT)</th><th>Closed</th><th>Win%</th>
          <th>Claimed Raw</th><th>Audit Raw</th><th>Audit Net (Fee)</th>
          <th>1-Bar Delay Net</th><th>1st / 2nd Half Net</th><th>Max DD</th><th>Same-Bar</th>
        </tr>
      </thead>
      <tbody>
        ${rows
          .map(
            (m) => `<tr>
              <td><strong>${m.key}</strong> <span class="muted small">(${m.coin})</span></td>
              <td class="small muted">${m.role}</td>
              <td class="mono small">${m.startPt.slice(0, 10)}..${m.endPt.slice(0, 10)}</td>
              <td class="mono">${m.closedTrades}</td>
              <td class="mono">${m.winRatePct.toFixed(1)}%</td>
              <td class="mono">${m.claimedRawR != null ? fmtSignedR(m.claimedRawR) : "-"}</td>
              <td class="mono ${m.rawExpectancyR >= 0 ? "good" : "bad"}">${fmtSignedR(m.rawExpectancyR)}</td>
              <td class="mono ${m.netExpectancyR >= 0 ? "good" : "bad"}"><strong>${fmtSignedR(m.netExpectancyR)}</strong></td>
              <td class="mono">${fmtSignedR(m.delayNetExpectancyR)}</td>
              <td class="mono">${fmtSignedR(m.firstHalfNetR)} / ${fmtSignedR(m.secondHalfNetR)}</td>
              <td class="mono bad">${m.maxDrawdownR.toFixed(2)}R</td>
              <td class="mono">${m.ambiguousSameBarCount}</td>
            </tr>`
          )
          .join("")}
      </tbody>
    `;

    renderAuditDetail($("auditMarketSelect").value);
  }

  function renderAuditDetail(key) {
    const audit = window.BACKTEST_AUDIT;
    if (!audit || !audit.markets[key]) return;
    const m = audit.markets[key];

    const mkTbl = (title, obj) => {
      const entries = Object.entries(obj || {});
      return `<div><div class="lbl">${title}</div><table class="mini-tbl">
        <tr><th>Bucket</th><th>N</th><th>Win%</th><th>Net R</th></tr>
        ${entries
          .map(
            ([k, v]) => `<tr><td>${k}</td><td class="mono">${v.trades}</td><td class="mono">${v.winRate.toFixed(0)}%</td><td class="mono ${v.expectancyR >= 0 ? "good" : "bad"}">${fmtSignedR(v.expectancyR)}</td></tr>`
          )
          .join("")}
      </table></div>`;
    };

    $("auditFactorGrid").innerHTML =
      mkTbl(`${key}: By EMA50 Agree (Net R)`, m.byEmaAgree) +
      mkTbl(`${key}: By Beyond-Gap ATR (Net R)`, m.byBeyondAtr);

    $("auditTradesTbl").innerHTML = `
      <thead><tr><th>Time PT</th><th>Dir</th><th>Entry</th><th>Stop</th><th>Agree</th><th>Beyond</th><th>Status</th><th>Net R</th></tr></thead>
      <tbody>
        ${[...m.signals]
          .reverse()
          .map(
            (s) => `<tr>
              <td class="mono small">${s.timePt}</td>
              <td class="${s.direction === "LONG" ? "good" : "bad"}">${s.direction}</td>
              <td class="mono">${fmtPrice(s.entry)}</td>
              <td class="mono">${fmtPrice(s.stop)}</td>
              <td class="mono">${s.emaAgree}/3</td>
              <td class="mono">${s.beyondAtr != null ? s.beyondAtr.toFixed(2) : "-"}</td>
              <td class="mono">${s.status}</td>
              <td class="mono ${s.netR != null ? (s.netR >= 0 ? "good" : "bad") : "muted"}">${fmtSignedR(s.netR)}</td>
            </tr>`
          )
          .join("")}
      </tbody>
    `;
  }

  $("auditMarketSelect").addEventListener("change", (e) => renderAuditDetail(e.target.value));

  // -------------------- Tab 2B: Heater Radar --------------------
  let liveRadarCache = null;
  let liveRadarFresh = false;
  let initialRadarReady = false;

  function getCryptoDirStats(m) {
    if (Number.isFinite(Number(m.long10R)) && Number.isFinite(Number(m.short10R))) {
      const long10R = Number(m.long10R);
      const short10R = Number(m.short10R);
      const domDir = long10R >= 5.0 && long10R >= short10R ? "LONG" : (short10R >= 5.0 ? "SHORT" : null);
      const domR = domDir === "LONG" ? long10R : (domDir === "SHORT" ? short10R : Math.max(long10R, short10R));
      return { long10R, short10R, domDir, domR };
    }
    const dots = Array.isArray(m.last10Dots) ? m.last10Dots : [];
    const long10R = Number(dots.filter((d) => d.dir === "LONG").reduce((a, x) => a + Number(x.netR || 0), 0).toFixed(2));
    const short10R = Number(dots.filter((d) => d.dir === "SHORT").reduce((a, x) => a + Number(x.netR || 0), 0).toFixed(2));
    const domDir = long10R >= 5.0 && long10R >= short10R ? "LONG" : (short10R >= 5.0 ? "SHORT" : null);
    const domR = domDir === "LONG" ? long10R : (domDir === "SHORT" ? short10R : Math.max(long10R, short10R));
    return { long10R, short10R, domDir, domR };
  }

  function classifyHeater(m) {
    if (EXCLUDED_BREAKOUT_MARKETS.has(m.sym)) {
      return {
        tier: "NO_EDGE",
        order: 6,
        cls: "heat-gray",
        dot: "⚪",
        label: "BENCHED (DATA)",
        action: "Excluded from active pool until clean feed history",
        reason: "Historical contract price jump in cache — benched for safety",
      };
    }
    if (m.excludedFtmo) {
      return {
        tier: "NO_EDGE",
        order: 6,
        cls: "heat-gray",
        dot: "⚪",
        label: "FTMO ONLY",
        action: "Excluded from Breakout (Traded on FTMO)",
        reason: "Reserved for FTMO account so Top-4 goes to next best markets",
      };
    }
    const l10 = Number(m.last10R || 0);
    const l5 = Number(m.last5R || 0);
    const l30 = Number(m.last30R || 0);
    const ls = Number(m.lossStreak || 0);
    const vr = Number(m.volRatio || 1);
    const eff = Number(m.eff5d || 0);
    const boost = vr >= 1.10 || eff >= 0.22;

    if (m.group === "crypto") {
      const { long10R, short10R, domDir, domR } = getCryptoDirStats(m);
      if (domDir !== null && domR <= 8.5 && l10 >= 0 && l5 > -2.5 && ls < 3) {
        return {
          tier: "HEATER",
          order: 0,
          cls: "heat-green",
          dot: "🟢",
          label: `ON A HEATER (${domDir})`,
          action: `${domDir}S ONLY · Require 3/3 EMA50 · 11am Exit`,
          reason: `${domDir} ${fmtSignedR(domR)} in Last 10 (Total ${fmtSignedR(l10)}) · Prime +5..8.5R window`,
          domDir,
          domR,
        };
      }
      if (domDir !== null && domR > 8.5 && l10 >= 0 && l5 > -2.5 && ls < 3) {
        return {
          tier: "COOLING",
          order: 2,
          cls: "heat-yellow",
          dot: "🟡",
          label: "OVERHEATED (>8.5R)",
          action: "Tiring · Bench for fresher +5..8.5R heaters",
          reason: `${domDir} ${fmtSignedR(domR)} (> +8.5R crypto exhaustion zone)`,
          domDir,
          domR,
        };
      }
      if ((l10 >= 4.0 || l30 >= 6.0) && domDir === null) {
        return {
          tier: "TRAP",
          order: 4,
          cls: "heat-trap",
          dot: "🟣",
          label: "FAKE HEATER",
          action: "DO NOT CHASE · Mixed Long/Short chop (< +5R one-way)",
          reason: `Split Long ${fmtSignedR(long10R)} / Short ${fmtSignedR(short10R)} — needs ≥ +5.0R one-way + 3/3 EMA`,
        };
      }
      if (l10 <= -4.0 || ls >= 5) {
        return {
          tier: "COLD",
          order: 3,
          cls: "heat-red",
          dot: "🔴",
          label: "ICE COLD · CUT",
          action: "CUT / BENCH · Wait for One-Way +5.0R",
          reason: ls >= 5 ? `${ls} losses in a row` : `Last 10 at ${fmtSignedR(l10)}`,
        };
      }
      if (l5 <= -2.5 || ls >= 3) {
        return {
          tier: "COOLING",
          order: 2,
          cls: "heat-yellow",
          dot: "🟡",
          label: "COOLING OFF",
          action: "Bench · Recent momentum fading",
          reason: l5 <= -2.5 ? `Last 5 at ${fmtSignedR(l5)}` : `${ls} straight losses`,
        };
      }
      if (domR >= 2.5 && l10 > 0) {
        return {
          tier: "STEADY",
          order: 1,
          cls: "heat-blue",
          dot: "🔵",
          label: "WARMING (WAIT +5R)",
          action: "Do NOT jump early · Wait for One-Way ≥ +5.0R",
          reason: `Best side ${fmtSignedR(domR)} (+2.5..5R false-dawn zone)`,
        };
      }
      return {
        tier: "NO_EDGE",
        order: 5,
        cls: "heat-gray",
        dot: "⚪",
        label: "NO EDGE",
        action: "Bench · Wait for One-Way ≥ +5.0R",
        reason: `Last 10 ${fmtSignedR(l10)}`,
      };
    }

    if (!POOL_SET.has(m.sym)) {
      if (EXCLUDED_BREAKOUT_MARKETS.has(m.sym)) {
        return {
          tier: "NO_EDGE",
          order: 5,
          cls: "heat-gray",
          dot: "⚪",
          label: "BENCHED (DATA)",
          action: "Excluded from active pool until clean feed history",
          reason: "Historical contract price jump in cache — benched for safety",
        };
      }
      if (l10 >= 4.0 || l30 >= 6.0) {
        return {
          tier: "TRAP",
          order: 4,
          cls: "heat-trap",
          dot: "🟣",
          label: "FAKE HEATER",
          action: "DO NOT CHASE · Negative full-year edge",
          reason: `Hot recently (${fmtSignedR(l30)} 30d), but ${fmtSignedR(m.yearAvgR)}/trade over ${m.yearTrades} trades`,
        };
      }
      return {
        tier: "NO_EDGE",
        order: 5,
        cls: "heat-gray",
        dot: "⚪",
        label: "NO EDGE",
        action: "Ignore · Outside 34-market pool",
        reason: `Full year ${fmtSignedR(m.yearAvgR)}/trade`,
      };
    }

    if (l10 <= -4.0 || ls >= 5) {
      const why = ls >= 5 ? `${ls} losses in a row` : `Last 10 at ${fmtSignedR(l10)} (${m.last10Wins}/10 wins)`;
      return {
        tier: "COLD",
        order: 3,
        cls: "heat-red",
        dot: "🔴",
        label: "ICE COLD · CUT",
        action: "CUT / BENCH · Pause live until Last 5 ≥ +2.0R",
        reason: why,
      };
    }

    const coolReasons = [];
    if (l5 <= -2.5) coolReasons.push(`Last 5 at ${fmtSignedR(l5)} (${m.last5Wins}/5 wins)`);
    if (ls >= 3) coolReasons.push(`${ls} straight losses (cooling bench until win)`);
    if (l10 < 0) coolReasons.push(`Last 10 slipped negative (${fmtSignedR(l10)})`);
    if (coolReasons.length > 0) {
      return {
        tier: "COOLING",
        order: 2,
        cls: "heat-yellow",
        dot: "🟡",
        label: "COOLING OFF",
        action: "Warning · Cut risk 50% or require 1h candle match",
        reason: coolReasons[0],
      };
    }

    if (l10 >= 4.0) {
      return {
        tier: "HEATER",
        order: 0,
        cls: "heat-green",
        dot: "🟢",
        label: "ON A HEATER",
        action: m.isCore ? "Active · Full Safe Risk" : "Promote / Paper-Test Candidate",
        reason: `${fmtSignedR(l10)} last 10 (${m.last10Wins}/10)${boost ? " · Vol/Trend Boost" : ""}`,
      };
    }

    return {
      tier: "STEADY",
      order: 1,
      cls: "heat-blue",
      dot: "🔵",
      label: "STEADY",
      action: m.isCore ? "Active · Normal Rules" : "Watchlist · Wait for Last 10 ≥ +4.0R",
      reason: `${fmtSignedR(l10)} last 10 (${m.last10Wins}/10)`,
    };
  }

  function renderDotsHtml(dots, activeDir = null) {
    if (!Array.isArray(dots) || !dots.length) return `<span class="muted small">-</span>`;
    return `<span class="form-dots">${dots
      .map((d) => {
        const skipped = activeDir && d.dir !== activeDir;
        const tip = `${d.date} ${d.dir} ${fmtSignedR(d.netR)}${skipped ? ` (skipped — ${activeDir}S only)` : ""}`;
        return `<span class="f-dot ${d.netR > 0 ? "w" : "l"}"${skipped ? ' style="opacity:0.25"' : ""} title="${esc(tip)}"></span>`;
      })
      .join("")}</span>`;
  }

  function formatHeaterL10Html(m, isCard = false) {
    if (m.group === "crypto") {
      const { long10R, short10R, domDir, domR } = getCryptoDirStats(m);
      const dots = Array.isArray(m.last10Dots) ? m.last10Dots : [];
      if (domDir) {
        const dirDots = dots.filter((d) => d.dir === domDir);
        const dirWins = dirDots.filter((d) => Number(d.netR) > 0).length;
        if (isCard) {
          return `<span>${domDir} 10: <strong class="good">${fmtSignedR(domR)}</strong> (${dirWins}/${dirDots.length} · All ${fmtSignedR(m.last10R)})</span>`;
        }
        return `<span class="mono small good"><strong>${domDir} ${fmtSignedR(domR)}</strong> (${dirWins}/${dirDots.length}) <span class="muted">· All ${fmtSignedR(m.last10R)}</span></span>`;
      }
      if (isCard) {
        return `<span>Last 10: <strong class="${m.last10R >= 0 ? "good" : "bad"}">${fmtSignedR(m.last10R)}</strong> (L:${fmtSignedR(long10R)} / S:${fmtSignedR(short10R)})</span>`;
      }
      return `<span class="mono small ${m.last10R >= 0 ? "good" : "bad"}"><strong>${fmtSignedR(m.last10R)}</strong> <span class="muted">(L:${fmtSignedR(long10R)} / S:${fmtSignedR(short10R)})</span></span>`;
    }
    if (isCard) {
      return `<span>Last 10: <strong class="${m.last10R >= 0 ? "good" : "bad"}">${fmtSignedR(m.last10R)}</strong> (${m.last10Wins}/10)</span>`;
    }
    return `<span class="mono small ${m.last10R >= 0 ? "good" : "bad"}"><strong>${fmtSignedR(m.last10R)}</strong> (${m.last10Wins}/10)</span>`;
  }

  function computeActiveRoster(radarList) {
    const pool = (radarList || []).filter((m) => POOL_SET.has(m.sym));
    if (!pool.length) return { activeKeys: [...ACTIVE_MARKETS], slots: new Map(), onDeck: null, ranked: [] };

    const scored = pool.map((m) => {
      const st = classifyHeater(m);
      const cat = getMarketCategory(m.sym);
      const l10 = Number(m.last10R || 0);
      const l5 = Number(m.last5R || 0);
      const ls = Number(m.lossStreak || 0);
      if (m.group === "crypto") {
        const { domDir, domR } = getCryptoDirStats(m);
        const isHeater = st.tier === "HEATER" && domDir !== null && domR <= 8.5 && l10 >= 0 && l5 > -2.5 && ls < 3;
        const primaryScore = isHeater ? domR : domR - 100.0;
        return { ...m, cat, status: st, domDir, domR, isHeater, eligible: isHeater, primaryScore, heaterScore: domR, rotScore: primaryScore };
      }
      const healthy = st.tier !== "COLD" && st.tier !== "COOLING" && st.tier !== "NO_EDGE" && st.tier !== "TRAP" && l10 >= 0 && l5 > -2.5 && ls < 3;
      const isHeater = healthy && l10 >= 4.0;
      const eligible = healthy && (m.isCore || isHeater);
      const bonus = (cat === "stock" && m.isCore) ? 1.5 : 0.0;
      const primaryScore = eligible ? l10 + bonus : l10 - 100.0;
      return { ...m, cat, status: st, isHeater, eligible, primaryScore, heaterScore: l10, rotScore: primaryScore };
    });

    const pickBest = (list, catName) => {
      let best = null;
      for (const x of list) {
        if (x.cat === catName && x.eligible && (!best || x.primaryScore > best.primaryScore)) best = x;
      }
      return best;
    };

    const topCrypto = pickBest(scored, "crypto");
    const chosen = [
      pickBest(scored, "metal"),
      pickBest(scored, "stock"),
      topCrypto,
    ].filter(Boolean);
    const chosenSet = new Set(chosen.map((x) => x.sym));
    const useRule4 = Boolean(state.rule4OppDir);

    let bestWildcard = null;
    for (const x of scored) {
      const oppCryptoOk = !useRule4 || x.cat !== "crypto" || !topCrypto || (Boolean(x.domDir) && Boolean(topCrypto.domDir) && x.domDir !== topCrypto.domDir);
      if (!chosenSet.has(x.sym) && x.isHeater && oppCryptoOk && (!bestWildcard || x.heaterScore > bestWildcard.heaterScore)) {
        bestWildcard = x;
      }
    }
    if (bestWildcard && chosen.length < 4) chosen.push(bestWildcard);

    let shadowWildcard = null;
    if (!useRule4 && bestWildcard && bestWildcard.cat === "crypto" && topCrypto && bestWildcard.domDir === topCrypto.domDir) {
      for (const x of scored) {
        const oppCryptoOk = x.cat !== "crypto" || !topCrypto || (Boolean(x.domDir) && Boolean(topCrypto.domDir) && x.domDir !== topCrypto.domDir);
        if (!chosenSet.has(x.sym) && x.isHeater && oppCryptoOk && (!shadowWildcard || x.heaterScore > shadowWildcard.heaterScore)) {
          shadowWildcard = x;
        }
      }
    }

    const slots = new Map();
    const activeKeys = [];
    for (const item of chosen) {
      activeKeys.push(item.sym);
      slots.set(item.sym, activeKeys.length);
    }

    scored.sort((a, b) => b.rotScore - a.rotScore);
    const remSorted = [...scored].filter((x) => !slots.has(x.sym)).sort((a, b) => b.heaterScore - a.heaterScore);
    const onDeck = remSorted.find((x) => x.status.tier !== "COLD" && x.status.tier !== "NO_EDGE" && x.status.tier !== "TRAP") || remSorted[0] || null;
    return {
      activeKeys: activeKeys.length ? activeKeys : [...ACTIVE_MARKETS],
      slots,
      onDeck,
      ranked: scored,
      chosenItems: chosen,
      shadowDiff: shadowWildcard ? { v33Sym: bestWildcard.sym, r4Sym: shadowWildcard.sym } : null,
    };
  }

  function renderTonightLineupStrip(nowMs = Date.now()) {
    const el = $("tonightLineupStrip");
    if (!el) return;
    const base = liveRadarCache || (window.HEATER_RADAR_DATA && Array.isArray(window.HEATER_RADAR_DATA.markets) ? window.HEATER_RADAR_DATA.markets : []);
    const roster = computeActiveRoster(base);
    const items = roster.chosenItems || [];
    const pills = items.map((m, idx) => {
      const dirTag = m.group === "crypto" && m.domDir
        ? ` <span class="${m.domDir === "LONG" ? "good" : "bad"}">${esc(m.domDir)}</span>`
        : "";
      return `<span class="lineup-pill mono">#${idx + 1} <strong>${esc(m.sym)}</strong>${dirTag}</span>`;
    }).join("");
    const todayDk = Engine.vancouverParts(nowMs).dateKey;
    const todayMs = dkToUtcMs(todayDk);
    const earnPills = items.map((m) => {
      if (m.cat !== "stock" || state.earningsGuard === false) return "";
      const ev = getStockEarningsEvents(m.sym).find((e) => {
        const dMs = dkToUtcMs(e.startDk) - todayMs;
        return Number(e.endDk) >= todayDk && dMs <= 7 * 86400_000;
      });
      if (!ev) return "";
      const dTxt = String(ev.startDk).slice(4, 6) + "-" + String(ev.startDk).slice(6, 8);
      return `<span class="earn-pill" title="${esc(ev.note || "Upcoming stock earnings guard")}">📅 ${esc(m.sym)} Earn ${esc(dTxt)}</span>`;
    }).join("");
    const fomcEv = state.earningsGuard !== false
      ? (getFomcEventForDate(todayDk) || getFomcEventForDate(addCalendarDaysDk(todayDk, 1)))
      : null;
    const fedPill = fomcEv
      ? `<span class="earn-pill" title="Fed FOMC rate decision ${esc(fmtDkIso(fomcEv.dk))} at ${esc(fomcEv.releaseTxt)} — close/check open trades by ${esc(fomcEv.earlyExitTxt)}">🏦 Fed ${fomcEv.releaseHourPt === 12 ? "12pm" : "11am"} PT</span>`
      : "";
    const holBadge = isHolidayPauseDate(todayDk)
      ? `<span class="badge off" title="Paused Dec 24 – Jan 2; resumes Sun Jan 3 at 5:00 p.m. PT">🎄 Paused → Jan 3</span>`
      : "";
    const shadowTag = roster.shadowDiff
      ? `<span class="small muted" title="Rule #4 shadow tracking: ${esc(roster.shadowDiff.v33Sym)} same-dir crypto would swap to ${esc(roster.shadowDiff.r4Sym)}">· Shadow R4: ${esc(roster.shadowDiff.r4Sym)}</span>`
      : "";
    el.innerHTML = `<span class="muted small">Tonight's Top-4:</span>${pills}${earnPills}${fedPill}${holBadge}${shadowTag}`;
  }

  function getActiveRosterKeys() {
    const base = liveRadarCache || (window.HEATER_RADAR_DATA && Array.isArray(window.HEATER_RADAR_DATA.markets) ? window.HEATER_RADAR_DATA.markets : []);
    return computeActiveRoster(base).activeKeys;
  }

  function renderHeaterRadar() {
    const coreEl = $("heaterCoreGrid");
    const tbodyEl = $("heaterTableBody");
    if (!coreEl || !tbodyEl) return;
    const base = liveRadarCache || (window.HEATER_RADAR_DATA && Array.isArray(window.HEATER_RADAR_DATA.markets) ? window.HEATER_RADAR_DATA.markets : []);
    if (!base.length) {
      coreEl.innerHTML = `<div class="muted small">Run scripts/build_heater_radar.mjs to populate Heater Radar.</div>`;
      tbodyEl.innerHTML = "";
      return;
    }

    const roster = computeActiveRoster(base);
    const enriched = base.map((m) => ({
      ...m,
      status: classifyHeater(m),
      rosterSlot: roster.slots.get(m.sym) || 0,
    }));
    const bySym = new Map(enriched.map((m) => [m.sym, m]));

    if ($("onDeckNote")) {
      if (roster.onDeck) {
        const od = roster.onDeck;
        const weakActive = roster.activeKeys.map((k) => bySym.get(k)).filter(Boolean).slice(-1)[0];
        const weakScore = weakActive ? Number(weakActive.heaterScore ?? weakActive.rotScore ?? 4.0) : 4.0;
        const needed = Math.max(4.0, weakScore).toFixed(1);
        const odScoreTxt = od.group === "crypto" ? `${getCryptoDirStats(od).domDir || "1-Way"} ${fmtSignedR(getCryptoDirStats(od).domR)}` : fmtSignedR(od.last10R);
        $("onDeckNote").innerHTML = `<strong>#5 On Deck:</strong> ${esc(od.sym)} (${odScoreTxt} last 10) · Needs ≥ <strong>+${needed}R</strong> to swap into Top 4${weakActive ? ` (ahead of #4 ${esc(weakActive.sym)})` : ""}.`;
      } else {
        $("onDeckNote").textContent = "";
      }
    }

    let warnCount = 0;
    coreEl.innerHTML = roster.activeKeys
      .map((k) => {
        const m = bySym.get(k);
        if (!m) return "";
        const st = m.status;
        if (st.tier === "COOLING" || st.tier === "COLD") warnCount++;
        const streakTxt = m.lossStreak > 0 ? `L${m.lossStreak} streak` : `W${m.winStreak} streak`;
        const triggerHint = st.tier === "HEATER" || st.tier === "STEADY"
          ? `Cooldown triggers if Last 5 ≤ -2.5R (now ${fmtSignedR(m.last5R)}) or 3L on low vol`
          : st.reason;
        const actDir = m.group === "crypto" ? getCryptoDirStats(m).domDir : null;
        return `<div class="heater-card ${st.cls}">
          <div class="heater-card-top">
            <div><span class="badge in">ROSTER #${m.rosterSlot}</span> <strong>${esc(m.sym)}</strong> <span class="muted small">(${esc(m.coin)})</span></div>
            <span class="heat-pill ${st.cls}">${st.dot} ${esc(st.label)}</span>
          </div>
          <div class="heater-metrics mono">
            ${formatHeaterL10Html(m, true)}
            <span>Last 5: <strong class="${m.last5R >= 0 ? "good" : "bad"}">${fmtSignedR(m.last5R)}</strong></span>
          </div>
          <div class="heater-metrics">
            ${renderDotsHtml(m.last10Dots, actDir)}
            <span class="mono small muted">${streakTxt} · Vol ${Number(m.volRatio || 1).toFixed(2)}x</span>
          </div>
          <div class="small"><strong>${esc(st.action)}</strong></div>
          <div class="small muted">${esc(triggerHint)}</div>
        </div>`;
      })
      .join("");

    if ($("radarTabBtn")) {
      $("radarTabBtn").textContent = warnCount > 0 ? `Heater Radar (⚠ ${warnCount})` : "Heater Radar";
    }

    const grp = $("radarGroupFilter") ? $("radarGroupFilter").value : "ALL";
    const tierF = $("radarTierFilter") ? $("radarTierFilter").value : "RELEVANT";
    const filtered = enriched
      .filter((m) => {
        if (grp !== "ALL" && m.group !== grp) return false;
        if (tierF === "RELEVANT") return m.status.tier !== "NO_EDGE" || m.isCore || m.rosterSlot > 0;
        if (tierF === "HEATER") return m.status.tier === "HEATER";
        if (tierF === "WARN") return m.status.tier === "COOLING" || m.status.tier === "COLD";
        return true;
      })
      .sort((a, b) => {
        if ((a.rosterSlot > 0) !== (b.rosterSlot > 0)) return a.rosterSlot > 0 ? -1 : 1;
        if (a.rosterSlot > 0 && b.rosterSlot > 0) return a.rosterSlot - b.rosterSlot;
        const sa = a.group === "crypto" && getCryptoDirStats(a).domDir ? getCryptoDirStats(a).domR : a.last10R;
        const sb = b.group === "crypto" && getCryptoDirStats(b).domDir ? getCryptoDirStats(b).domR : b.last10R;
        return (a.status.order - b.status.order) || (sb - sa);
      });

    if (!filtered.length) {
      tbodyEl.innerHTML = `<tr><td colspan="9" class="muted" style="text-align:center;padding:16px">No Breakout markets match this filter.</td></tr>`;
      return;
    }

    tbodyEl.innerHTML = filtered
      .map((m) => {
        const st = m.status;
        const streakStr = m.lossStreak > 0 ? `<span class="bad">L${m.lossStreak}</span>` : `<span class="good">W${m.winStreak}</span>`;
        const tagHtml = m.rosterSlot > 0
          ? `<span class="badge in">ROSTER #${m.rosterSlot}</span>`
          : (POOL_SET.has(m.sym) ? `<span class="badge off">BACKUP POOL</span>` : `<span class="muted small">${esc(m.group)}</span>`);
        const actDir = m.group === "crypto" ? getCryptoDirStats(m).domDir : null;
        return `<tr>
          <td><span class="heat-pill ${st.cls}">${st.dot} ${esc(st.label)}</span></td>
          <td class="mono"><strong>${esc(m.sym)}</strong> ${tagHtml}</td>
          <td><div style="display:flex;align-items:center;gap:6px">${renderDotsHtml(m.last10Dots, actDir)} ${formatHeaterL10Html(m, false)}</div></td>
          <td class="mono small ${m.last5R >= 0 ? "good" : "bad"}">${fmtSignedR(m.last5R)} (${m.last5Wins}/5)</td>
          <td class="mono small">${streakStr}</td>
          <td class="mono small ${m.last30R >= 0 ? "good" : "bad"}">${fmtSignedR(m.last30R)} <span class="muted">(${m.last30N})</span></td>
          <td class="mono small">${Number(m.volRatio || 1).toFixed(2)}x · ${Math.round(Number(m.eff5d || 0) * 100)}%</td>
          <td class="mono small ${m.yearAvgR >= 0 ? "good" : "bad"}">${fmtSignedR(m.yearTotalR)} <span class="muted">(${fmtSignedR(m.yearAvgR)}/tr · ${m.yearWinRate}%)</span></td>
          <td class="small"><strong>${esc(st.action)}</strong><br><span class="muted">${esc(st.reason)}</span></td>
        </tr>`;
      })
      .join("");
  }

  async function refreshHeaterRadarLive(opts = {}) {
    const base = window.HEATER_RADAR_DATA && Array.isArray(window.HEATER_RADAR_DATA.markets) ? window.HEATER_RADAR_DATA.markets : [];
    if (!base.length) {
      initialRadarReady = true;
      return;
    }
    const statusEl = $("radarUpdated");
    if (statusEl) statusEl.textContent = "Scanning live Bybit & Hyperliquid 15m feeds…";
    const prevKeys = getActiveRosterKeys().join(",");
    const nowMs = Date.now();
    let liveOkCount = 0;
    let rosterChanged = false;
    try {
      const updated = [];
      for (let i = 0; i < base.length; i += 6) {
        const batch = base.slice(i, i + 6);
        const resBatch = await Promise.all(
          batch.map(async (m) => {
            try {
              const c15 = await fetchCandles(m.coin, "15m", 4800);
              if (!Array.isArray(c15) || c15.length < 200) return m;
              const bars = c15
                .map(Engine.normalizeCandle)
                .filter((b) => b && b.t + 15 * 60_000 <= nowMs)
                .sort((a, b) => a.t - b.t);
              if (bars.length < 200) return m;
              const sim = Engine.runAsianFvgSimulation(bars, [], [], {
                marketKey: m.sym,
                isCrypto: m.group === "crypto",
                tpR: 2.0,
                minGapAtr: 0.30,
                maxStopAtr: 4.0,
                minStopAtr: m.ruleOpts?.minStopAtr ?? 0.0,
                waitCandles: m.ruleOpts?.waitCandles ?? 0,
                stopCandle: m.ruleOpts?.stopCandle || "closer_1700_c1",
                stopBufferAtr: m.ruleOpts?.stopBufferAtr ?? (m.group === "stock" && m.sym !== "INTC" ? 0.05 : 0.0),
                round2Decimals: true,
                useTightStretch: m.ruleOpts?.useTightStretch ?? true,
                morningCutoffHour: m.ruleOpts?.morningCutoffHour !== undefined ? m.ruleOpts.morningCutoffHour : 11,
                feeRatePerSide: m.group === "crypto" ? 0.0004 : 0.0002,
                swapRatePer4h: 0.000055,
              });
              const cl = sim.signals.filter((s) => s.status !== "OPEN");
              if (!cl.length) return m;
              liveOkCount++;
              const maxT = bars[bars.length - 1].t;
              const last30 = cl.filter((s) => s.t >= maxT - 30 * 86400_000);
              const last10 = cl.slice(-10);
              const last5 = cl.slice(-5);
              const sumR = (arr) => arr.reduce((a, x) => a + Number(x.netR || 0), 0);
              const winsOf = (arr) => arr.filter((x) => Number(x.netR || 0) > 0).length;
              let ls = 0, ws = 0;
              for (let j = cl.length - 1; j >= 0; j--) {
                const r = Number(cl[j].netR || 0);
                if (j === cl.length - 1) { if (r <= 0) ls = 1; else ws = 1; }
                else if (ls > 0 && r <= 0) ls++;
                else if (ws > 0 && r > 0) ws++;
                else break;
              }
              const atr = Engine.computeAtrSeries(bars, 14);
              const bIdx = bars.length - 1;
              let atrMean = 0, cnt = 0;
              for (let k = Math.max(20, bIdx - 1920); k < bIdx; k += 16) {
                if (Number.isFinite(atr[k])) { atrMean += atr[k]; cnt++; }
              }
              atrMean = cnt ? atrMean / cnt : atr[bIdx];
              const volRatio = atrMean > 0 && Number.isFinite(atr[bIdx]) ? Number((atr[bIdx] / atrMean).toFixed(2)) : m.volRatio;
              let eff5d = m.eff5d;
              if (bIdx > 480) {
                const netMove = Math.abs(bars[bIdx].c - bars[bIdx - 480].c);
                let pathSum = 0;
                for (let c = bIdx - 480; c < bIdx; c += 16) {
                  let hi = -Infinity, lo = Infinity;
                  for (let z = c; z < Math.min(bIdx, c + 16); z++) { hi = Math.max(hi, bars[z].h); lo = Math.min(lo, bars[z].l); }
                  pathSum += hi - lo;
                }
                eff5d = pathSum > 0 ? Number((netMove / pathSum).toFixed(2)) : eff5d;
              }
              const last10R = Number(sumR(last10).toFixed(2));
              const long10R = Number(sumR(last10.filter((s) => s.direction === "LONG")).toFixed(2));
              const short10R = Number(sumR(last10.filter((s) => s.direction === "SHORT")).toFixed(2));
              const domDir = long10R >= 5.0 && long10R >= short10R ? "LONG" : (short10R >= 5.0 ? "SHORT" : null);
              const domR = Number((domDir === "LONG" ? long10R : (domDir === "SHORT" ? short10R : Math.max(long10R, short10R))).toFixed(2));
              return {
                ...m,
                last30N: last30.length,
                last30R: Number(sumR(last30).toFixed(2)),
                last30WR: last30.length ? Number(((100 * winsOf(last30)) / last30.length).toFixed(1)) : 0,
                last10R,
                last10Wins: winsOf(last10),
                long10R,
                short10R,
                domDir,
                domR,
                last10Dots: last10.map((s) => ({ dir: s.direction, netR: Number(Number(s.netR || 0).toFixed(2)), date: String(s.timePt || "").slice(5, 10) })),
                last5R: Number(sumR(last5).toFixed(2)),
                last5Wins: winsOf(last5),
                lossStreak: ls,
                winStreak: ws,
                volRatio,
                eff5d,
              };
            } catch {
              return m;
            }
          })
        );
        updated.push(...resBatch);
      }
      if (liveOkCount > 0) {
        liveRadarCache = updated;
        liveRadarFresh = true;
        try {
          localStorage.setItem(LIVE_RADAR_STORAGE_KEY, JSON.stringify({ updatedAt: Date.now(), markets: updated }));
        } catch (_) {}
        if (statusEl) statusEl.textContent = `Live Bybit + HL scan (${liveOkCount}/${base.length}) updated ${Engine.vancouverParts(Date.now()).label} PT`;
        rosterChanged = getActiveRosterKeys().join(",") !== prevKeys;
        const swept = sweepOutOfRosterAutoPendingRows(true);
        renderHeaterRadar();
        renderTonightLineupStrip();
        renderEarningsAlertBanner();
        if (swept) renderAll();
      } else if (statusEl) {
        statusEl.textContent = `Showing embedded Bybit + HL snapshot (${Engine.vancouverParts(Date.now()).label} PT)`;
      }
    } finally {
      const shouldSync = !initialRadarReady || Boolean(opts && opts.forceAutoSync) || resyncQueued || rosterChanged;
      initialRadarReady = true;
      if (shouldSync) {
        resyncQueued = false;
        await autoSyncLive();
      }
    }
  }

  $("refreshRadarBtn")?.addEventListener("click", refreshHeaterRadarLive);
  $("radarGroupFilter")?.addEventListener("change", renderHeaterRadar);
  $("radarTierFilter")?.addEventListener("change", renderHeaterRadar);

  $("copyPineBtn")?.addEventListener("click", async () => {
    try {
      const res = await fetch("pine/Asian-IFVG-2R.pine");
      const text = await res.text();
      const ok = await copyTextReliable(text);
      if (!ok) throw new Error("clipboard");
      $("copyPineBtn").textContent = "Copied!";
      setTimeout(() => ($("copyPineBtn").textContent = "Copy Single-Chart Pine"), 2000);
    } catch (_) {
      alert("Open pine/Asian-IFVG-2R.pine directly to copy when running from file://.");
    }
  });
  $("copyRotatorPineBtn")?.addEventListener("click", async () => {
    try {
      const res = await fetch("pine/Asian-FVG-Heater-Rotator.pine");
      const text = await res.text();
      const ok = await copyTextReliable(text);
      if (!ok) throw new Error("clipboard");
      $("copyRotatorPineBtn").textContent = "Copied!";
      setTimeout(() => ($("copyRotatorPineBtn").textContent = "Copy Top-4 Rotator Pine"), 2000);
    } catch (_) {
      alert("Open pine/Asian-FVG-Heater-Rotator.pine directly to copy when running from file://.");
    }
  });

  function parseCsvRows(text) {
    const rows = [];
    let row = [], cell = "", inQuotes = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inQuotes) {
        if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
        else if (ch === '"') inQuotes = false;
        else cell += ch;
      } else {
        if (ch === '"') inQuotes = true;
        else if (ch === ",") { row.push(cell.trim()); cell = ""; }
        else if (ch === "\n" || ch === "\r") {
          if (ch === "\r" && text[i + 1] === "\n") i++;
          row.push(cell.trim());
          if (row.some((c) => c !== "")) rows.push(row);
          row = []; cell = "";
        } else cell += ch;
      }
    }
    row.push(cell.trim());
    if (row.some((c) => c !== "")) rows.push(row);
    return rows;
  }

  function normBreakoutSym(raw) {
    return String(raw || "").toUpperCase().replace(/^HIP3XYZ:|^XYZ:|^BYBIT:|^BINANCE:/, "").replace(/USDC\.P$|USDT\.P$|USD$|USDC$|USDT$/, "").replace(/-PERP$|-USD$/, "").trim();
  }

  $("importBreakoutCsv")?.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const rows = parseCsvRows(String(reader.result || ""));
        if (rows.length < 2) throw new Error("Empty CSV file");
        const hdr = rows[0].map((h) => h.toLowerCase());
        const col = (...names) => hdr.findIndex((h) => names.some((n) => h.includes(n)));
        const iMkt = col("market", "symbol");
        const iSide = col("side");
        const iPx = col("price");
        const iTime = col("date", "time");
        const iPnl = col("settled p&l", "realized", "pnl");
        const iFee = col("fee");
        const iTid = col("trade id", "id");
        if (iMkt < 0 || iPnl < 0) throw new Error("Not a Breakout trades.csv file");

        const seenIds = new Set(state.importedTradeIds || []);
        const grouped = new Map();
        let newFills = 0;

        for (let r = 1; r < rows.length; r++) {
          const cols = rows[r];
          const tid = iTid >= 0 ? cols[iTid] : `${r}_${cols[iTime]}_${cols[iMkt]}`;
          if (tid && seenIds.has(tid)) continue;
          const mkt = normBreakoutSym(cols[iMkt]);
          const tsMs = iTime >= 0 ? Date.parse(cols[iTime]) : Date.now();
          const vp = Engine.vancouverParts(Number.isFinite(tsMs) ? tsMs : Date.now());
          const pnl = Number(String(cols[iPnl] || "0").replace(/[$,\s]/g, "")) || 0;
          const fee = Math.abs(Number(String(iFee >= 0 ? cols[iFee] : "0").replace(/[$,\s]/g, "")) || 0);
          const px = iPx >= 0 ? Number(String(cols[iPx] || "0").replace(/[$,\s]/g, "")) : 0;
          const side = iSide >= 0 ? String(cols[iSide] || "").toUpperCase() : "";
          const gKey = `${mkt}_${vp.dateKey}`;
          if (!grouped.has(gKey)) grouped.set(gKey, { mkt, vp, pnl: 0, fee: 0, px, side, tsMs: Number.isFinite(tsMs) ? tsMs : Date.now() });
          const g = grouped.get(gKey);
          g.pnl += pnl;
          g.fee += fee;
          if (px > 0) g.px = px;
          if (tid) seenIds.add(tid);
          newFills++;
        }

        let syncedTrades = 0;
        for (const g of grouped.values()) {
          if (Math.abs(g.pnl) < 1e-6 && g.fee === 0) continue;
          const netAfterFees = Number((g.pnl - g.fee).toFixed(2));
          const feeRounded = Number(g.fee.toFixed(2));
          const autoMatch = state.trades.find((t) => t.id === `auto_${g.mkt}_${g.vp.dateKey}`);
          if (autoMatch) {
            autoMatch.decision = "ENTERED";
            autoMatch.mode = "LIVE";
            autoMatch.actualNetDollars = netAfterFees;
            autoMatch.actualFeeDollars = feeRounded;
            autoMatch.outcome = netAfterFees >= 0 ? "WIN" : "LOSS";
            autoMatch.userLockedOutcome = true;
            autoMatch.closedTs = g.tsMs;
          } else {
            state.trades.unshift({
              id: `bo_${g.mkt}_${g.vp.dateKey}_${Date.now()}`,
              auto: false,
              decision: "ENTERED",
              mode: "LIVE",
              market: g.mkt,
              direction: g.side.includes("SELL") || g.side.includes("SHORT") ? "SHORT" : "LONG",
              timePt: g.vp.label,
              dateKey: g.vp.dateKey,
              closedTs: g.tsMs,
              entry: g.px || 0,
              fill: g.px || 0,
              stop: 0,
              target: 0,
              emaAgree: 0,
              outcome: netAfterFees >= 0 ? "WIN" : "LOSS",
              actualNetDollars: netAfterFees,
              actualFeeDollars: feeRounded,
              notes: "Imported from Breakout trades.csv",
            });
          }
          syncedTrades++;
        }

        state.importedTradeIds = [...seenIds];
        saveState();
        renderAll();
        if ($("autoSyncStatus")) {
          $("autoSyncStatus").textContent = `Breakout CSV imported: ${newFills} fills -> ${syncedTrades} trade(s) synced`;
        }
      } catch (err) {
        alert(`Breakout CSV import failed: ${err.message}`);
      }
      e.target.value = "";
    };
    reader.readAsText(file);
  });

  $("boPlan")?.addEventListener("change", () => {
    state.boPlan = $("boPlan").value;
    delete state.boStaticFloorOverride;
    delete state.boDailyFloorOverride;
    delete state.boTargetOverride;
    delete state.boFloorWindowStart;
    saveState();
    renderAll();
  });
  $("boExactBal")?.addEventListener("change", () => {
    const raw = $("boExactBal").value.trim();
    if (!raw) {
      state.boBalanceOffset = 0;
      delete state.userManualBalOffset;
    } else {
      const targetBal = Number(raw);
      if (Number.isFinite(targetBal)) {
        const cur = computeBreakoutStatus();
        state.boBalanceOffset = Number((targetBal - cur.startAcct - cur.totalEnteredPnl).toFixed(2));
        state.userManualBalOffset = true;
      }
    }
    saveState();
    renderAll();
  });

  $("acctSize").addEventListener("input", () => {
    const v = Number($("acctSize").value);
    if (Number.isFinite(v) && v >= 100) {
      state.acctSize = v;
      delete state.boStaticFloorOverride;
      delete state.boDailyFloorOverride;
      delete state.boTargetOverride;
      delete state.boFloorWindowStart;
      saveState();
    }
    updateSizeCalc();
    renderBreakoutGuard();
    renderTradeTable();
  });
  $("riskPct").addEventListener("input", () => { updateSizeCalc(); renderBreakoutGuard(); renderTradeTable(); });
  $("feePct").addEventListener("input", () => { updateSizeCalc(); renderBreakoutGuard(); renderTradeTable(); });

  $("calPrevBtn")?.addEventListener("click", () => {
    calMonth--;
    if (calMonth < 0) { calMonth = 11; calYear--; }
    renderAll();
  });
  $("calNextBtn")?.addEventListener("click", () => {
    calMonth++;
    if (calMonth > 11) { calMonth = 0; calYear++; }
    renderAll();
  });
  $("calTodayBtn")?.addEventListener("click", () => {
    const vp = Engine.vancouverParts(Date.now());
    calYear = vp.year;
    calMonth = vp.month - 1;
    selectedCalDate = null;
    renderAll();
  });
  $("pnlCalendar")?.addEventListener("click", (e) => {
    const cell = e.target.closest(".cal-day[data-date]");
    if (!cell) return;
    selectedCalDate = selectedCalDate === cell.dataset.date ? null : cell.dataset.date;
    renderAll();
  });
  $("calFilterBar")?.addEventListener("click", (e) => {
    if (e.target.closest("#clearCalFilterBtn")) {
      selectedCalDate = null;
      renderAll();
    }
  });

  function computeSnapBaselinePnl(snap) {
    const snapTs = Date.parse(snap?.syncedAt || "") || 0;
    let sum = 0;
    for (const t of state.trades) {
      const dec = t.decision || (t.outcome === "SKIPPED" ? "SKIPPED" : "ENTERED");
      if (dec !== "ENTERED" || t.mode !== "LIVE") continue;
      const inSnap = Boolean(t.boMergedId) || String(t.id || "").startsWith("bo_live_") || (snapTs > 0 && getTradeTimestampMs(t) > 0 && getTradeTimestampMs(t) <= snapTs);
      if (!inSnap) continue;
      const res = computeTradeResult(t);
      if (!res.isActualUsd || res.netDollars == null || !Number.isFinite(res.netDollars)) continue;
      sum += res.netDollars;
    }
    return sum;
  }

  function applyBreakoutLiveSnapshot(forceRestore = false) {
    const snap = window.BREAKOUT_LIVE_ACCOUNT;
    if (!snap || !snap.syncedAt) return;
    const snapEpoch = Number(snap.accountEpoch || 0);
    if (snapEpoch > 0 && Number(state.accountEpoch || 0) < snapEpoch) {
      state.accountEpoch = snapEpoch;
      state.freshStartDateKey = Number(snap.freshStartDateKey) > 0 ? Number(snap.freshStartDateKey) : 20261226;
      if (typeof snap.holidayPause === "boolean") state.holidayPause = snap.holidayPause;
      if (typeof snap.weekendSignals === "boolean") state.weekendSignals = snap.weekendSignals;
      if (snap.accountId) state.boAccountId = String(snap.accountId);
      state.mode = "LIVE";
      state.boPlan = (snap.plan && BREAKOUT_PLANS[snap.plan]) ? snap.plan : "classic1";
      state.acctSize = (snap.startAcct && Number(snap.startAcct) > 0) ? Number(snap.startAcct) : 10000;
      state.boBalanceOffset = 0;
      delete state.userManualBalOffset;
      delete state.boDailyFloorOverride;
      delete state.boStaticFloorOverride;
      delete state.boTargetOverride;
      delete state.boFloorWindowStart;
      state.importedTradeIds = [];
      state.trades = [];
      state.lastBreakoutAccountSync = "";
      state.updatedAt = Math.max(Date.now(), Date.parse(snap.syncedAt) || 0);
    }
    if (snap.accountId && state.boAccountId !== String(snap.accountId)) {
      state.boAccountId = String(snap.accountId);
      if (Number(snap.freshStartDateKey) > 0) {
        state.freshStartDateKey = Number(snap.freshStartDateKey);
      }
      if (typeof snap.holidayPause === "boolean") {
        state.holidayPause = snap.holidayPause;
      }
      if (typeof snap.weekendSignals === "boolean") {
        state.weekendSignals = snap.weekendSignals;
      }
      if (!state.holidayPause) {
        const minDk = Number(state.freshStartDateKey || 20261226);
        state.trades.forEach((tr) => {
          if (tr.auto && Number(tr.dateKey) >= minDk && (String(tr.notes || "").startsWith("Holiday Pause") || tr.decision === "SKIPPED")) {
            tr.decision = "PENDING";
            if (tr.outcome === "SKIPPED") tr.outcome = "OPEN";
            tr.rowUpdatedAt = Date.now();
          }
        });
      }
      state.updatedAt = Math.max(Date.now(), Number(state.updatedAt || 0) + 1);
      saveState();
    }
    const snapCfgVer = Number(snap.configVersion || 0);
    if (snapCfgVer > 0 && Number(state.boConfigVersion || 0) < snapCfgVer) {
      state.boConfigVersion = snapCfgVer;
      if (typeof snap.weekendSignals === "boolean") state.weekendSignals = snap.weekendSignals;
      if (typeof snap.rule4OppDir === "boolean") state.rule4OppDir = snap.rule4OppDir;
      if (typeof snap.warmStart050 === "boolean") state.warmStart050 = snap.warmStart050;
      if (Number(snap.liveLaunchDateKey) > 0) state.liveLaunchDateKey = Number(snap.liveLaunchDateKey);
      if (state.warmStart050 && Number(state.riskPct) === 0.75) state.riskPct = 0.50;
      state.updatedAt = Math.max(Date.now(), Number(state.updatedAt || 0) + 1);
      saveState();
    }
    if (!forceRestore && snap.syncedAt === state.lastBreakoutAccountSync) return;
    if (snap.plan && BREAKOUT_PLANS[snap.plan]) state.boPlan = snap.plan;
    if (snap.startAcct && Number(snap.startAcct) > 0) state.acctSize = Number(snap.startAcct);

    const snapTs = Date.parse(snap.syncedAt) || Date.now();
    if (Array.isArray(snap.trades)) {
      const validBoIds = new Set(snap.trades.map((st) => `bo_live_${st.id}`));
      state.trades = state.trades.filter((t) => !t.id.startsWith("bo_live_") || validBoIds.has(t.id));

      for (const st of snap.trades) {
        const mkt = normBreakoutSym(st.market);
        const dk = Number(st.dateKey);
        const netUsd = Number(st.actualNetDollars);
        const feeUsd = st.actualFeeDollars != null ? Math.abs(Number(st.actualFeeDollars)) : null;
        const bid = `bo_live_${st.id}`;
        const stDir = st.direction || "LONG";
        const autoMatch = dk >= AUTO_ACTIVE_START_DATEKEY
          ? state.trades.find((t) => t.id === `auto_${mkt}_${dk}` && t.direction === stDir && !isSkippedTrade(t) && (!t.boMergedId || t.boMergedId === st.id))
          : null;
        if (autoMatch) {
          autoMatch.decision = "ENTERED";
          autoMatch.mode = "LIVE";
          autoMatch.boMergedId = st.id;
          autoMatch.closedTs = st.closedTs || autoMatch.closedTs;
          autoMatch.rowUpdatedAt = Math.max(Number(autoMatch.rowUpdatedAt || 0), snapTs);
          if (st.timePt) autoMatch.timePt = st.timePt;
          if (Number(st.qty) > 0) autoMatch.boQty = Number(st.qty);
          if (!autoMatch.userEditedPrices && Number(st.entry) > 0) {
            autoMatch.entry = Number(st.entry);
            autoMatch.fill = Number(st.entry);
          }
          if (!autoMatch.userEditedPrices && Number(st.stop) > 0) autoMatch.stop = Number(st.stop);
          if (!autoMatch.userEditedPrices && Number(st.target) > 0) autoMatch.target = Number(st.target);
          if (!autoMatch.userEditedPnl && Number.isFinite(netUsd)) {
            autoMatch.actualNetDollars = netUsd;
            autoMatch.outcome = netUsd >= 0 ? "WIN" : "LOSS";
            autoMatch.userLockedOutcome = true;
          }
          if (!autoMatch.userEditedFee && feeUsd != null && Number.isFinite(feeUsd)) {
            autoMatch.actualFeeDollars = feeUsd;
          }
          state.trades = state.trades.filter((t) => t.id !== bid);
          continue;
        }
        const existingBo = state.trades.find((t) => t.id === bid);
        if (existingBo) {
          existingBo.decision = "ENTERED";
          existingBo.mode = "LIVE";
          existingBo.market = mkt;
          existingBo.direction = stDir;
          existingBo.timePt = st.timePt || existingBo.timePt;
          existingBo.dateKey = dk;
          existingBo.closedTs = st.closedTs || existingBo.closedTs;
          existingBo.rowUpdatedAt = Math.max(Number(existingBo.rowUpdatedAt || 0), snapTs);
          if (!existingBo.userCustomQty && Number(st.qty) > 0) existingBo.boQty = Number(st.qty);
          if (!existingBo.userEditedPrices && Number(st.entry) > 0) {
            existingBo.entry = Number(st.entry);
            existingBo.fill = Number(st.entry);
          }
          if (!existingBo.userEditedPrices && !existingBo.stop && Number(st.stop) > 0) existingBo.stop = Number(st.stop);
          if (!existingBo.userEditedPrices && !existingBo.target && Number(st.target) > 0) existingBo.target = Number(st.target);
          if (!existingBo.userEditedPnl && Number.isFinite(netUsd)) {
            existingBo.actualNetDollars = netUsd;
            existingBo.outcome = netUsd >= 0 ? "WIN" : "LOSS";
            existingBo.userLockedOutcome = true;
          }
          if (!existingBo.userEditedFee && feeUsd != null && Number.isFinite(feeUsd)) existingBo.actualFeeDollars = feeUsd;
        } else {
          state.trades.unshift({
            id: bid,
            auto: false,
            decision: "ENTERED",
            mode: "LIVE",
            market: mkt,
            direction: stDir,
            timePt: st.timePt || Engine.vancouverParts(st.closedTs || Date.now()).label,
            dateKey: dk,
            closedTs: st.closedTs || Date.now(),
            rowUpdatedAt: snapTs,
            entry: Number(st.entry || 0),
            fill: Number(st.entry || 0),
            stop: Number(st.stop || 0),
            target: Number(st.target || 0),
            boQty: Number(st.qty || 0) || null,
            emaAgree: 0,
            outcome: Number.isFinite(netUsd) ? (netUsd >= 0 ? "WIN" : "LOSS") : "OPEN",
            actualNetDollars: Number.isFinite(netUsd) ? netUsd : null,
            actualFeeDollars: feeUsd,
            notes: "Synced from Breakout account",
          });
        }
      }
      state.trades.sort((a, b) => String(b.timePt || "").localeCompare(String(a.timePt || "")));
    }

    if (Array.isArray(snap.openPositions)) {
      for (const op of snap.openPositions) {
        const mkt = normBreakoutSym(op.market);
        const dk = Number(op.dateKey || Engine.vancouverParts(Date.now()).dateKey);
        const match = state.trades.find((t) => t.id === `auto_${mkt}_${dk}`) || state.trades.find((t) => t.id === `bo_open_${mkt}_${dk}`);
        if (match) {
          match.decision = "ENTERED";
          match.mode = "LIVE";
          match.outcome = "OPEN";
          match.userLockedOutcome = true;
          if (op.entry > 0) match.fill = Number(op.entry);
          if (op.stop > 0) match.stop = Number(op.stop);
          if (op.target > 0) match.target = Number(op.target);
          if (op.qty > 0) match.lockedQty = formatBreakoutQty(mkt, Number(op.qty));
          if (op.entry > 0 && op.stop > 0 && op.qty > 0) {
            match.lockedRiskUsd = Number((Math.abs(op.entry - op.stop) * op.qty).toFixed(2));
            match.customRiskDollars = match.lockedRiskUsd;
            match.lockedAtEnter = true;
          } else {
            freezeTradeOnEnter(match);
          }
        }
      }
    }

    if (!state.userManualBalOffset && snap.liveBalance != null && Number.isFinite(Number(snap.liveBalance))) {
      const startAcct = Number(state.acctSize || 10000);
      state.boBalanceOffset = Number((Number(snap.liveBalance) - startAcct - computeSnapBaselinePnl(snap)).toFixed(2));
    }
    if (snap.profitTarget != null && Number.isFinite(Number(snap.profitTarget))) {
      state.boTargetOverride = Number(snap.profitTarget);
    }
    if (snap.dailyFloor != null && Number.isFinite(Number(snap.dailyFloor))) {
      state.boFloorWindowStart = getBreakoutWindowInfo(Date.parse(snap.syncedAt) || Date.now()).winStart;
      state.boDailyFloorOverride = Number(snap.dailyFloor);
    }
    if (snap.staticFloor != null && Number.isFinite(Number(snap.staticFloor))) {
      state.boStaticFloorOverride = Number(snap.staticFloor);
    }
    state.lastBreakoutAccountSync = snap.syncedAt;
    saveState();
  }

  function sweepOutOfRosterAutoPendingRows(markDirty = false) {
    if (!Array.isArray(liveRadarCache) || !liveRadarCache.length) return false;
    const rosterKeys = getActiveRosterKeys();
    const todayDk = Engine.vancouverParts(Date.now()).dateKey;
    let swept = false;
    for (const t of state.trades) {
      if (!t || !t.auto || t.practiceDrill || t.boMergedId) continue;
      if ((t.decision || "PENDING") !== "PENDING") continue;
      if (Number(t.dateKey) !== todayDk && t.outcome !== "OPEN") continue;
      if (rosterKeys.includes(t.market)) continue;
      t.decision = "SKIPPED";
      t.outcome = "SKIPPED";
      t.autoSkipped3Plus1 = true;
      t.notes = `${t.market} is outside Tonight's Top-4 (${rosterKeys.join(", ")}) — benched/cooling`;
      t.rowUpdatedAt = Date.now();
      swept = true;
    }
    if (swept) saveState(markDirty);
    return swept;
  }

  function reconcileBreakoutAutoDuplicates() {
    let changed = false;
    const snap = window.BREAKOUT_LIVE_ACCOUNT;
    const snapTradeById = new Map(Array.isArray(snap?.trades) ? snap.trades.map((st) => [st.id, st]) : []);

    for (const t of state.trades) {
      if (!t.userCustomRisk && t.customRiskDollars != null) {
        t.customRiskDollars = null;
        changed = true;
      }
      if (!t.userCustomRisk && t.lockedRiskUsd === 36.55) {
        delete t.lockedAtEnter;
        delete t.lockedRiskUsd;
        changed = true;
      }
      const boId = t.boMergedId || (t.id.startsWith("bo_live_") ? t.id.replace("bo_live_", "") : null);
      if (boId && snapTradeById.has(boId)) {
        const st = snapTradeById.get(boId);
        if (!t.userCustomQty && Number(st.qty) > 0 && t.boQty !== Number(st.qty)) { t.boQty = Number(st.qty); changed = true; }
        if (!t.userEditedPrices && Number(st.entry) > 0 && t.entry !== Number(st.entry)) { t.entry = Number(st.entry); t.fill = Number(st.entry); changed = true; }
        if (!t.userEditedPrices && Number(st.stop) > 0 && t.stop !== Number(st.stop)) { t.stop = Number(st.stop); changed = true; }
        if (!t.userEditedPrices && Number(st.target) > 0 && t.target !== Number(st.target)) { t.target = Number(st.target); changed = true; }
        if (st.timePt && t.timePt !== st.timePt) { t.timePt = st.timePt; changed = true; }
      }
    }

    const boRows = state.trades.filter((t) => t.id.startsWith("bo_live_") && Number(t.dateKey) >= AUTO_ACTIVE_START_DATEKEY);
    for (const bo of boRows) {
      const autoRow = state.trades.find((t) =>
        t.id === `auto_${bo.market}_${bo.dateKey}` &&
        t.direction === bo.direction &&
        !isSkippedTrade(t) &&
        (!t.boMergedId || t.boMergedId === bo.id.replace("bo_live_", ""))
      );
      if (!autoRow) continue;
      autoRow.decision = "ENTERED";
      autoRow.mode = "LIVE";
      autoRow.boMergedId = bo.id.replace("bo_live_", "");
      autoRow.closedTs = bo.closedTs || autoRow.closedTs;
      if (bo.boQty > 0) autoRow.boQty = bo.boQty;
      if (bo.timePt) autoRow.timePt = bo.timePt;
      if (bo.userEditedPrices) {
        if (bo.entry > 0) { autoRow.entry = bo.entry; autoRow.fill = bo.fill || bo.entry; }
        if (bo.stop > 0) autoRow.stop = bo.stop;
        if (bo.target > 0) autoRow.target = bo.target;
        autoRow.userEditedPrices = true;
      } else if (!autoRow.userEditedPrices && bo.entry > 0) {
        autoRow.entry = bo.entry;
        autoRow.fill = bo.entry;
      }
      if (!autoRow.userEditedPnl && bo.actualNetDollars != null) {
        autoRow.actualNetDollars = bo.actualNetDollars;
        autoRow.outcome = bo.actualNetDollars >= 0 ? "WIN" : "LOSS";
        autoRow.userLockedOutcome = true;
      }
      if (!autoRow.userEditedFee && bo.actualFeeDollars != null) {
        autoRow.actualFeeDollars = bo.actualFeeDollars;
      }
      state.trades = state.trades.filter((t) => t.id !== bo.id);
      changed = true;
    }

    // Recompute live balance offset cleanly from snapshot baseline (never erase post-snapshot LIVE P&L)
    if (!state.userManualBalOffset && snap && snap.liveBalance != null && Number.isFinite(Number(snap.liveBalance))) {
      const startAcct = Number(state.acctSize || 10000);
      const nextOffset = Number((Number(snap.liveBalance) - startAcct - computeSnapBaselinePnl(snap)).toFixed(2));
      if (state.boBalanceOffset !== nextOffset) {
        state.boBalanceOffset = nextOffset;
        changed = true;
      }
    }

    if (state.trades.some((t) => EXCLUDED_BREAKOUT_MARKETS.has(t.market) && t.id.startsWith("auto_") && (t.decision || "PENDING") !== "ENTERED" && !t.boMergedId)) {
      state.trades = state.trades.filter((t) => !(EXCLUDED_BREAKOUT_MARKETS.has(t.market) && t.id.startsWith("auto_") && (t.decision || "PENDING") !== "ENTERED" && !t.boMergedId));
      changed = true;
    }

    if (state.trades.some((t) => t.id.startsWith("auto_") && (t.decision || "PENDING") !== "ENTERED" && !t.boMergedId && isWeekendDateKey(t.dateKey) && (!MARKET_LIMITS[t.market]?.isCrypto || state.weekendSignals === false))) {
      state.trades = state.trades.filter((t) => !(t.id.startsWith("auto_") && (t.decision || "PENDING") !== "ENTERED" && !t.boMergedId && isWeekendDateKey(t.dateKey) && (!MARKET_LIMITS[t.market]?.isCrypto || state.weekendSignals === false)));
      changed = true;
    }

    for (const t of state.trades) {
      if (t.id.startsWith("auto_") && (t.decision || "PENDING") !== "ENTERED" && !t.boMergedId && !t.userToggledMode && isHolidayPaperRepDate(t.dateKey)) {
        if (t.mode !== "PAPER" || !t.holidayPaperRep) {
          t.mode = "PAPER";
          t.holidayPaperRep = true;
          changed = true;
        }
      }
    }

    const cleanBoStatus = computeBreakoutStatus();
    for (const t of state.trades) {
      if ((t.decision || "ENTERED") === "ENTERED") {
        if (Number(t.boQty) > 0 && !t.userCustomRisk) {
          if (recalcActualRiskFromBoQty(t)) changed = true;
        } else if (!t.lockedAtEnter) {
          freezeTradeOnEnter(t, cleanBoStatus);
          changed = true;
        }
      }
    }
    if (sweepOutOfRosterAutoPendingRows(true)) changed = true;
    if (enforceLiveLaunchCutover(Date.now(), false)) changed = true;
    if (changed) saveState(false);
  }

  // -------------------- Zero-Key Supabase Cloud Sync --------------------
  let cloudPushTimer = null;
  let cloudHasRemote = null;

  function getCloudConfig() {
    try {
      const saved = JSON.parse(localStorage.getItem(CLOUD_CFG_STORAGE_KEY) || "null");
      if (saved?.url && saved?.pubKey) return saved;
    } catch (_) {}
    if (window.JOURNAL_CLOUD_BOOTSTRAP?.url && window.JOURNAL_CLOUD_BOOTSTRAP?.pubKey) {
      const cfg = { url: String(window.JOURNAL_CLOUD_BOOTSTRAP.url).replace(/\/+$/, ""), pubKey: String(window.JOURNAL_CLOUD_BOOTSTRAP.pubKey) };
      try { localStorage.setItem(CLOUD_CFG_STORAGE_KEY, JSON.stringify(cfg)); } catch (_) {}
      return cfg;
    }
    return null;
  }

  function getCloudSession() {
    try { return JSON.parse(localStorage.getItem(CLOUD_SESS_STORAGE_KEY) || "null"); } catch (_) { return null; }
  }

  function setCloudSession(sess) {
    if (sess) localStorage.setItem(CLOUD_SESS_STORAGE_KEY, JSON.stringify(sess));
    else localStorage.removeItem(CLOUD_SESS_STORAGE_KEY);
    updateCloudUi();
  }

  function consumePairingHash() {
    try {
      const h = window.location?.hash || "";
      const m = h.match(/cloud=([A-Za-z0-9\-_]+)/);
      if (!m) return false;
      const b64 = m[1].replace(/-/g, "+").replace(/_/g, "/");
      const jsonStr = decodeURIComponent(escape(atob(b64)));
      const obj = JSON.parse(jsonStr);
      if (obj?.url && obj?.pubKey) {
        localStorage.setItem(CLOUD_CFG_STORAGE_KEY, JSON.stringify({ url: String(obj.url).replace(/\/+$/, ""), pubKey: String(obj.pubKey) }));
        if (window.history?.replaceState) {
          window.history.replaceState(null, "", window.location.pathname + window.location.search);
        }
        return true;
      }
    } catch (_) {}
    return false;
  }

  function updateCloudUi(statusText = null) {
    const sess = getCloudSession();
    const cfg = getCloudConfig();
    const btn = $("cloudSyncBtn");
    const banner = $("cloudStatusBanner");
    if (btn) {
      btn.classList.toggle("connected", Boolean(sess?.access_token));
      btn.textContent = sess?.access_token ? "☁ Synced" : "☁ Phone Sync";
    }
    if (banner) {
      if (statusText) banner.textContent = statusText;
      else if (sess?.user?.email) banner.textContent = `Signed in as ${sess.user.email} · Private RLS sync active`;
      else if (cfg?.url) banner.textContent = `Connected to ${cfg.url.replace(/^https?:\/\//, "")} · Sign in to sync across PC & Phone`;
      else banner.textContent = "Local storage only · Open Settings below to link Supabase";
    }
    if ($("cloudPullNowBtn")) $("cloudPullNowBtn").hidden = !sess?.access_token;
    if ($("cloudSignOutBtn")) $("cloudSignOutBtn").hidden = !sess?.access_token;
    if ($("cloudUrlInput") && cfg?.url && !$("cloudUrlInput").value) $("cloudUrlInput").value = cfg.url;
    if ($("cloudPubKeyInput") && cfg?.pubKey && !$("cloudPubKeyInput").value) $("cloudPubKeyInput").value = cfg.pubKey;
  }

  function mergeRemoteState(remoteState) {
    if (!remoteState || !Array.isArray(remoteState.trades)) return false;
    const rEpoch = Number(remoteState.accountEpoch || 0);
    const lEpoch = Number(state.accountEpoch || 0);
    if (rEpoch < lEpoch) return false;
    let changed = false;
    if (rEpoch > lEpoch) {
      state.accountEpoch = rEpoch;
      state.freshStartDateKey = Number(remoteState.freshStartDateKey || 0);
      state.importedTradeIds = Array.isArray(remoteState.importedTradeIds) ? [...remoteState.importedTradeIds] : [];
      state.trades = [];
      delete state.boDailyFloorOverride;
      delete state.boStaticFloorOverride;
      delete state.boTargetOverride;
      delete state.boFloorWindowStart;
      changed = true;
    }
    const byId = new Map(state.trades.map((t) => [t.id, t]));
    const scoreTrade = (t) => (t.decision === "ENTERED" ? 100 : t.decision === "SKIPPED" ? 20 : 1) + (t.actualNetDollars != null ? 50 : 0) + (t.userEditedPrices ? 15 : 0) + (t.userCustomQty ? 15 : 0) + (t.userCustomRisk ? 10 : 0);
    for (const rt of remoteState.trades) {
      if (!rt?.id) continue;
      if (!remoteState.migratedMetalsUsClock_v39 && Number(remoteState.boConfigVersion || 0) >= 38 && rt.auto && !rt.boMergedId && (rt.market === "GOLD" || rt.market === "SILVER") && Number(rt.dateKey) >= 20261226 && Number(rt.dateKey) <= 20261228 && (rt.decision || "PENDING") !== "ENTERED") {
        continue;
      }
      if (Engine.vancouverParts(Date.now()).dateKey >= getLiveLaunchDateKey() && (rt.practiceDrill || rt.id === "practice_drill_card") && Number(rt.dateKey || 0) < getLiveLaunchDateKey()) {
        continue;
      }
      const lt = byId.get(rt.id);
      if (!lt) {
        byId.set(rt.id, rt);
        changed = true;
      } else {
        const rTs = Number(rt.rowUpdatedAt || 0);
        const lTs = Number(lt.rowUpdatedAt || 0);
        if (rTs > lTs || (rTs === lTs && scoreTrade(rt) > scoreTrade(lt))) {
          byId.set(rt.id, rt);
          changed = true;
        }
      }
    }
    const rCal = remoteState.cloudEarningsCalendar;
    const rCalTs = (rCal && Array.isArray(rCal.events)) ? (Date.parse(rCal.updatedAt || "") || 0) : 0;
    const lCalTs = (state.cloudEarningsCalendar && Array.isArray(state.cloudEarningsCalendar.events)) ? (Date.parse(state.cloudEarningsCalendar.updatedAt || "") || 0) : 0;
    if (rCalTs > lCalTs) {
      state.cloudEarningsCalendar = rCal;
      changed = true;
    }
    const rUpd = Number(remoteState.updatedAt || 0);
    const lUpd = Number(state.updatedAt || 0);
    const snapAcctId = window.BREAKOUT_LIVE_ACCOUNT?.accountId ? String(window.BREAKOUT_LIVE_ACCOUNT.accountId) : "";
    const keepBoundAccountUnlock = Boolean(snapAcctId && !remoteState.boAccountId && state.boAccountId === snapAcctId);
    const keepConfigUpgrade = Number(state.boConfigVersion || 0) > Number(remoteState.boConfigVersion || 0);
    const keepJan3LiveCutover = Boolean(state.migratedJan3LiveLaunch_v40 && !remoteState.migratedJan3LiveLaunch_v40);
    if (rUpd > lUpd || (!lUpd && rUpd > 0)) {
      for (const k of ["mode", "boPlan", "boBalanceOffset", "userManualBalOffset", "boAccountId", "boConfigVersion", "accountEpoch", "freshStartDateKey", "liveLaunchDateKey", "migratedJan3LiveLaunch_v40", "acctSize", "riskPct", "feePct", "boTargetOverride", "boDailyFloorOverride", "boStaticFloorOverride", "boFloorWindowStart", "useGradedRisk", "metalSweepBoost", "skipPlainC", "autoTierScale", "warmStart050", "dailyShield", "floorRecovery", "nightlyScaleDown", "silverCaution65", "holidayPause", "weekendSignals", "earningsGuard", "rule4OppDir", "soundChime"]) {
        if (keepBoundAccountUnlock && (k === "boAccountId" || k === "holidayPause" || k === "weekendSignals" || k === "freshStartDateKey")) continue;
        if (keepConfigUpgrade && (k === "boConfigVersion" || k === "weekendSignals" || k === "rule4OppDir" || k === "warmStart050" || k === "liveLaunchDateKey" || k === "riskPct")) continue;
        if (keepJan3LiveCutover && (k === "mode" || k === "migratedJan3LiveLaunch_v40")) continue;
        if (remoteState[k] !== undefined && state[k] !== remoteState[k]) {
          state[k] = remoteState[k];
          changed = true;
        }
      }
      if (!keepBoundAccountUnlock && !keepConfigUpgrade && !keepJan3LiveCutover) state.updatedAt = rUpd;
      else state.updatedAt = Math.max(Number(state.updatedAt || 0), rUpd + 1);
    }
    if (changed) {
      state.trades = [...byId.values()].sort((a, b) => String(b.timePt || "").localeCompare(String(a.timePt || "")));
      if (Number(window.BREAKOUT_LIVE_ACCOUNT?.accountEpoch || 0) >= Number(state.accountEpoch || 0)) {
        applyBreakoutLiveSnapshot(true);
      }
      reconcileBreakoutAutoDuplicates();
      enforceLiveLaunchCutover(Date.now(), false);
      saveState(false);
      syncModeUI();
      if ($("boPlan")) $("boPlan").value = state.boPlan || "classic1";
      if ($("acctSize")) $("acctSize").value = state.acctSize;
      if ($("riskPct")) $("riskPct").value = state.riskPct;
      if ($("feePct")) $("feePct").value = state.feePct;
      if ($("useGradedRiskChk")) $("useGradedRiskChk").checked = state.useGradedRisk !== false;
      if ($("metalSweepChk")) $("metalSweepChk").checked = state.metalSweepBoost !== false;
      if ($("skipPlainCChk")) $("skipPlainCChk").checked = state.skipPlainC !== false;
      if ($("autoTierRiskChk")) $("autoTierRiskChk").checked = state.autoTierScale !== false;
      if ($("warmStartChk")) $("warmStartChk").checked = state.warmStart050 !== false;
      if ($("dailyShieldChk")) $("dailyShieldChk").checked = state.dailyShield !== false;
      if ($("silverCautionChk")) $("silverCautionChk").checked = Boolean(state.silverCaution65);
      if ($("holidayPauseChk")) $("holidayPauseChk").checked = state.holidayPause !== false;
      if ($("weekendSignalsChk")) $("weekendSignalsChk").checked = state.weekendSignals !== false;
      if ($("earningsGuardChk")) $("earningsGuardChk").checked = state.earningsGuard !== false;
      if ($("rule4OppDirChk")) $("rule4OppDirChk").checked = Boolean(state.rule4OppDir);
      updateSoundBtnUi();
      renderAll();
    }
    return changed;
  }

  async function ensureFreshCloudSession() {
    const cfg = getCloudConfig();
    const sess = getCloudSession();
    if (!cfg || !sess?.access_token) return null;
    const exp = Number(sess.expires_at || 0);
    if (exp && Date.now() / 1000 < exp - 60) return { cfg, sess };
    if (!sess.refresh_token) return { cfg, sess };
    try {
      const res = await fetch(`${cfg.url}/auth/v1/token?grant_type=refresh_token`, {
        method: "POST",
        headers: { apikey: cfg.pubKey, "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: sess.refresh_token }),
      });
      if (!res.ok) return { cfg, sess };
      const fresh = await res.json();
      if (fresh?.access_token) {
        setCloudSession(fresh);
        return { cfg, sess: fresh };
      }
    } catch (_) {}
    return { cfg, sess };
  }

  async function pullCloudState() {
    const auth = await ensureFreshCloudSession();
    if (!auth) return false;
    const { cfg, sess } = auth;
    try {
      const res = await fetch(`${cfg.url}/rest/v1/journal_state?select=state_json,updated_at&limit=1`, {
        headers: { apikey: cfg.pubKey, Authorization: `Bearer ${sess.access_token}` },
      });
      if (!res.ok) return false;
      const rows = await res.json();
      if (!Array.isArray(rows) || !rows.length || !rows[0]?.state_json) {
        cloudHasRemote = false;
        await pushCloudState();
        return true;
      }
      cloudHasRemote = true;
      const rJson = rows[0].state_json;
      const merged = mergeRemoteState(rJson);
      const localCalTs = Date.parse(getActiveEarningsCalendar()?.updatedAt || "") || 0;
      const remoteCalTs = Date.parse(rJson.cloudEarningsCalendar?.updatedAt || "") || 0;
      if (Number(state.accountEpoch || 0) > Number(rJson.accountEpoch || 0) || Number(state.updatedAt || 0) > Number(rJson.updatedAt || 0) || localCalTs > remoteCalTs) {
        await pushCloudState();
      }
      updateCloudUi(`Synced ✓ (${Engine.vancouverParts(Date.now()).label} PT)${merged ? " · Updated from cloud" : ""}`);
      return true;
    } catch (err) {
      updateCloudUi(`Cloud pull paused: ${err.message}`);
      return false;
    }
  }

  async function pushCloudState() {
    const auth = await ensureFreshCloudSession();
    if (!auth) return false;
    const { cfg, sess } = auth;
    if (!sess.user?.id) return false;
    try {
      if (!state.updatedAt) state.updatedAt = Date.now();
      const activeCal = getActiveEarningsCalendar();
      const activeCalTs = Date.parse(activeCal?.updatedAt || "") || 0;
      const storedCalTs = Date.parse(state.cloudEarningsCalendar?.updatedAt || "") || 0;
      if (activeCal && Array.isArray(activeCal.events) && activeCalTs > storedCalTs) {
        state.cloudEarningsCalendar = {
          updatedAt: activeCal.updatedAt,
          source: activeCal.source || "api.nasdaq.com",
          events: activeCal.events,
        };
      }
      const res = await fetch(`${cfg.url}/rest/v1/journal_state?on_conflict=user_id`, {
        method: "POST",
        headers: {
          apikey: cfg.pubKey,
          Authorization: `Bearer ${sess.access_token}`,
          "Content-Type": "application/json",
          Prefer: "resolution=merge-duplicates,return=minimal",
        },
        body: JSON.stringify({ user_id: sess.user.id, state_json: { ...state, trades: state.trades.filter((t) => !t.practiceDrill) }, updated_at: new Date().toISOString() }),
      });
      if (res.ok) {
        cloudHasRemote = true;
        updateCloudUi(`Synced ✓ (${Engine.vancouverParts(Date.now()).label} PT)`);
        return true;
      }
    } catch (_) {}
    return false;
  }

  function scheduleCloudPush() {
    if (!getCloudSession()?.access_token) return;
    if (cloudPushTimer) clearTimeout(cloudPushTimer);
    cloudPushTimer = setTimeout(() => { pushCloudState(); }, 800);
  }

  function bindCloudModal() {
    const modal = $("cloudSyncModal");
    $("cloudSyncBtn")?.addEventListener("click", () => { if (modal) { modal.hidden = false; updateCloudUi(); } });
    $("cloudCloseBtn")?.addEventListener("click", () => { if (modal) modal.hidden = true; });
    modal?.addEventListener("click", (e) => { if (e.target === modal) modal.hidden = true; });
    $("cloudSaveCfgBtn")?.addEventListener("click", () => {
      const url = ($("cloudUrlInput")?.value || "").trim().replace(/\/+$/, "");
      const pubKey = ($("cloudPubKeyInput")?.value || "").trim();
      if (!url || !pubKey) return updateCloudUi("Enter both Project URL and Publishable Key.");
      localStorage.setItem(CLOUD_CFG_STORAGE_KEY, JSON.stringify({ url, pubKey }));
      updateCloudUi("Connection saved locally. Now sign in or create login.");
    });
    const doAuth = async (isSignUp) => {
      const cfg = getCloudConfig();
      if (!cfg) return updateCloudUi("Save Supabase Project URL & Publishable Key first.");
      const email = ($("cloudEmail")?.value || "").trim();
      const password = $("cloudPassword")?.value || "";
      if (!email || password.length < 6) return updateCloudUi("Enter your email and a 6+ character password.");
      updateCloudUi(isSignUp ? "Creating login…" : "Signing in…");
      try {
        const endpoint = isSignUp ? `${cfg.url}/auth/v1/signup` : `${cfg.url}/auth/v1/token?grant_type=password`;
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { apikey: cfg.pubKey, "Content-Type": "application/json" },
          body: JSON.stringify({ email, password }),
        });
        const data = await res.json();
        if (!res.ok) return updateCloudUi(`Auth error: ${data.msg || data.error_description || res.status}`);
        if (data?.access_token) {
          setCloudSession(data);
          await pullCloudState();
        } else {
          updateCloudUi("Account created! Check your email to confirm, then click Sign In.");
        }
      } catch (err) {
        updateCloudUi(`Network error: ${err.message}`);
      }
    };
    $("cloudSignInBtn")?.addEventListener("click", () => doAuth(false));
    $("cloudSignUpBtn")?.addEventListener("click", () => doAuth(true));
    $("cloudPullNowBtn")?.addEventListener("click", pullCloudState);
    $("cloudSignOutBtn")?.addEventListener("click", () => setCloudSession(null));
    $("copyPhoneLinkBtn")?.addEventListener("click", () => {
      const cfg = getCloudConfig();
      if (!cfg) return ($("pairLinkStatus").textContent = "Connect Supabase first.");
      const payload = btoa(unescape(encodeURIComponent(JSON.stringify({ url: cfg.url, pubKey: cfg.pubKey })))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      const isWeb = typeof window.location?.protocol === "string" && window.location.protocol.startsWith("http");
      const base = isWeb ? `${window.location.origin}${window.location.pathname}` : (PUBLIC_PAGES_URL || `${window.location.origin}${window.location.pathname}`);
      const link = `${base}#cloud=${payload}`;
      copyTextReliable(link).then((ok) => {
        $("pairLinkStatus").textContent = ok ? "Copied! Send this link to your phone." : link;
      });
    });
  }

  function populateMarketSelects() {
    const keys = Object.keys(MARKET_LIMITS);
    for (const id of ["filterMarket", "historyFilterMarket", "skippedFilterMarket"]) {
      const el = $(id);
      if (!el) continue;
      const prev = el.value || "ALL";
      el.innerHTML = `<option value="ALL">All Markets</option>` + keys.map((k) => `<option value="${k}">${k}</option>`).join("");
      el.value = keys.includes(prev) ? prev : "ALL";
    }
    const fm = $("fMarket");
    if (fm) {
      const prev = fm.value || "INTC";
      fm.innerHTML = keys.map((k) => {
        const lim = MARKET_LIMITS[k];
        return `<option value="${k}">${k} (${lim.maxLev}x / $${Math.round(lim.maxNotional / 1000)}k max)</option>`;
      }).join("");
      fm.value = keys.includes(prev) ? prev : "INTC";
    }
  }

  // Init
  const pairedFromUrl = consumePairingHash();
  try {
    const cachedRadar = JSON.parse(localStorage.getItem(LIVE_RADAR_STORAGE_KEY) || "null");
    const ageMs = cachedRadar ? (Date.now() - Number(cachedRadar.updatedAt || 0)) : Infinity;
    if (cachedRadar && Array.isArray(cachedRadar.markets) && cachedRadar.markets.length && ageMs < 7 * 86400_000) {
      liveRadarCache = cachedRadar.markets;
      liveRadarFresh = ageMs < 15 * 60_000;
    }
  } catch (_) {}
  initialRadarReady = liveRadarFresh;
  populateMarketSelects();
  applyBreakoutLiveSnapshot();
  seedFromEmbeddedAudit();
  reconcileBreakoutAutoDuplicates();
  enforceLiveLaunchCutover(Date.now(), true);
  syncModeUI();
  state.trades.forEach((t) => chimedConfirmedIds.add(t.id));
  chimeBootstrapped = true;
  updateSoundBtnUi();
  if ($("boPlan")) $("boPlan").value = state.boPlan || "classic1";
  $("acctSize").value = state.acctSize;
  $("riskPct").value = state.riskPct;
  $("feePct").value = state.feePct;
  if ($("useGradedRiskChk")) $("useGradedRiskChk").checked = state.useGradedRisk !== false;
  if ($("metalSweepChk")) $("metalSweepChk").checked = state.metalSweepBoost !== false;
  if ($("skipPlainCChk")) $("skipPlainCChk").checked = state.skipPlainC !== false;
  if ($("autoTierRiskChk")) $("autoTierRiskChk").checked = state.autoTierScale !== false;
  if ($("warmStartChk")) $("warmStartChk").checked = state.warmStart050 !== false;
  if ($("dailyShieldChk")) $("dailyShieldChk").checked = state.dailyShield !== false;
  if ($("silverCautionChk")) $("silverCautionChk").checked = Boolean(state.silverCaution65);
  if ($("holidayPauseChk")) $("holidayPauseChk").checked = state.holidayPause !== false;
  if ($("weekendSignalsChk")) $("weekendSignalsChk").checked = state.weekendSignals !== false;
  if ($("earningsGuardChk")) $("earningsGuardChk").checked = state.earningsGuard !== false;
  if ($("rule4OppDirChk")) $("rule4OppDirChk").checked = Boolean(state.rule4OppDir);
  updateClock();
  setInterval(updateClock, 1000);
  updateSizeCalc();
  renderAll();
  renderAudit();
  bindCloudModal();
  updateCloudUi();
  if (pairedFromUrl && !getCloudSession()?.access_token && $("cloudSyncModal")) {
    $("cloudSyncModal").hidden = false;
  }
  pullCloudState();
  if (liveRadarFresh) {
    autoSyncLive();
    refreshHeaterRadarLive();
  } else {
    const statusEl = $("autoSyncStatus");
    if (statusEl) statusEl.textContent = "Refreshing Tonight's Top-4 Radar before trade sync…";
    refreshHeaterRadarLive({ forceAutoSync: true });
  }
  setInterval(autoSyncLive, 60_000);
  setInterval(() => {
    if (Engine.isInAsianSession(Date.now(), state.weekendSignals !== false)) autoSyncLive();
  }, 15_000);
  setInterval(refreshHeaterRadarLive, 5 * 60_000);
  setInterval(pullCloudState, 30_000);
  if (typeof document.addEventListener === "function") {
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        updateClock();
        pullCloudState();
        autoSyncLive();
      }
    });
  }
})();
