import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Engine from "../engine.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const radarRaw = fs.readFileSync(path.join(ROOT, "data", "heater_radar.js"), "utf8");
const radarObj = JSON.parse(radarRaw.replace(/^window\.HEATER_RADAR_DATA\s*=\s*/, "").replace(/;\s*$/, ""));

const EXCLUDED_CORRUPT = new Set(["SKHY", "SNDK"]);
const ALL_45 = radarObj.markets.map((m) => m.sym).filter((s) => !EXCLUDED_CORRUPT.has(s));
const CRYPTO_SET = new Set(radarObj.markets.filter((m) => m.group === "crypto").map((m) => m.sym));
const KEPT_34 = ["SILVER", "GOLD", "INTC", "CRWV", "NBIS", "GOOGL", "MU", "TSLA", "NVDA", ...CRYPTO_SET];
const CORE_METALS = new Set(["SILVER", "GOLD"]);
const CORE_STOCKS = new Set(["INTC"]);
const METAL_SYMS = new Set(["SILVER", "GOLD", "COPPER", "CL", "PLATINUM", "BRENTOIL", "NATGAS"]);
const MAX_NOTIONAL = { SILVER: 200000, GOLD: 500000, ETH: 500000, BTC: 500000 };
const MAX_LEV = { INTC: 10, GOOGL: 10, TSLA: 10, NVDA: 10, ETH: 20, BTC: 20, SOL: 20 };
const HALF_SPREAD = {
  SILVER: 0.00003, GOLD: 0.00002, INTC: 0.00009, NVDA: 0.00005, GOOGL: 0.00008,
  TSLA: 0.00008, MU: 0.00010, CRWV: 0.00024, NBIS: 0.00020,
};

function loadMarketBarsMap(relFile = "audit_47mkt_15m_candles.json") {
  const full = path.join(ROOT, "data", relFile);
  if (!fs.existsSync(full)) return null;
  const cObj = JSON.parse(fs.readFileSync(full, "utf8"));
  const map = new Map();
  for (const [sym, m] of Object.entries(cObj.markets || {})) {
    const rawArr = Array.isArray(m) ? m : (m.bars15m || []);
    map.set(sym, rawArr.map(Engine.normalizeCandle).filter(Boolean).sort((a, b) => a.t - b.t));
  }
  return map;
}

function aggHtf(bars15, mins) {
  const bm = mins * 60_000, map = new Map();
  for (const b of bars15) {
    const k = Math.floor(b.t / bm) * bm, c = map.get(k);
    if (!c) map.set(k, { t: k, o: b.o, h: b.h, l: b.l, c: b.c, v: 0 });
    else { c.h = Math.max(c.h, b.h); c.l = Math.min(c.l, b.l); c.c = b.c; }
  }
  return [...map.values()].sort((a, b) => a.t - b.t);
}

function evalOutcome(b15, barIdx, dateKey, dir, ent, sl, tp, cut, hsp, sideFee) {
  const risk = dir * (ent - sl);
  if (!(risk > 0)) return null;
  const openTs = b15[barIdx].t + 15 * 60_000;
  for (let j = barIdx + 1; j < Math.min(b15.length, barIdx + 193); j++) {
    const fb = b15[j], hspPts = fb.c * hsp, closeTs = fb.t + 15 * 60_000;
    const swapPts = ent * 0.000055 * Math.floor(Math.max(0, closeTs - openTs) / (4 * 3600_000));
    if (dir > 0 ? (fb.l - hspPts) <= sl : (fb.h + hspPts) >= sl) {
      const feePts = (ent + sl) * sideFee + swapPts;
      return { status: "LOSS", exitTs: closeTs, feeR: feePts / risk, netR: ((dir * (sl - ent)) - feePts) / risk };
    }
    if (dir > 0 ? (fb.h - hspPts) >= tp : (fb.l + hspPts) <= tp) {
      const feePts = (ent + tp) * sideFee + swapPts;
      return { status: "WIN", exitTs: closeTs, feeR: feePts / risk, netR: ((dir * (tp - ent)) - feePts) / risk };
    }
    if (cut != null) {
      const cvp = Engine.vancouverParts(closeTs);
      if ((cvp.dateKey > dateKey && cvp.hour >= cut) || (fb.t - b15[barIdx].t >= 86400_000)) {
        const feePts = (ent + fb.c) * sideFee + swapPts;
        return { status: "TIME_11AM", exitTs: closeTs, feeR: feePts / risk, netR: ((dir * (fb.c - ent)) - feePts) / risk };
      }
    }
  }
  const lastIdx = Math.min(b15.length - 1, barIdx + 192);
  if (lastIdx > barIdx) {
    const fb = b15[lastIdx], closeTs = fb.t + 15 * 60_000;
    const swapPts = ent * 0.000055 * Math.floor(Math.max(0, closeTs - openTs) / (4 * 3600_000));
    const feePts = (ent + fb.c) * sideFee + swapPts;
    return { status: "TIME_48H", exitTs: closeTs, feeR: feePts / risk, netR: ((dir * (fb.c - ent)) - feePts) / risk };
  }
  return null;
}

function getDefaultRuleCfg(sym) {
  const isCr = CRYPTO_SET.has(sym), isG = sym === "GOLD", isS = sym === "SILVER";
  const cat = METAL_SYMS.has(sym) ? "metal" : (isCr ? "crypto" : "stock");
  return {
    minStopAtr: (isS || isG) ? 1.2 : 0.0,
    waitCandles: (isS || isG) ? 1 : 0,
    stopCandle: isG ? "further_1715_c1" : (isS ? "closer_1700_c1" : (sym === "INTC" ? "1700_c1_min06" : "closer_1700_c1_min06")),
    stopBufferAtr: (cat === "stock" && sym !== "INTC") ? 0.05 : 0.0,
    useStretch: sym !== "CRWV",
    cut: (sym === "INTC" || isG) ? null : 11,
  };
}

function genSignalsForSym(sym, b15, cfg, { tuned = true, entryMode = "close", jRand = null, withEmaMeta = false } = {}) {
  if (!b15?.length) return [];
  const isCr = CRYPTO_SET.has(sym);
  const cat = METAL_SYMS.has(sym) ? "metal" : (isCr ? "crypto" : "stock");
  const sideFee = isCr ? 0.0004 : 0.0002;
  const cut = tuned ? cfg.cut : 6;
  const h1 = aggHtf(b15, 60), h4 = aggHtf(b15, 240);
  const e15 = withEmaMeta ? Engine.computeEmaSeries(b15.map((b) => b.c), 50) : null;
  const e1h = withEmaMeta ? Engine.mapHtfEmaTo15m(b15, h1, 60, 50) : null;
  const e4h = withEmaMeta ? Engine.mapHtfEmaTo15m(b15, h4, 240, 50) : null;

  const sim = Engine.runAsianFvgSimulation(b15, h1, h4, tuned ? {
    marketKey: sym, isCrypto: isCr, tpR: 2.0, minGapAtr: 0.30, maxStopAtr: 4.0,
    minStopAtr: cfg.minStopAtr, waitCandles: cfg.waitCandles, stopCandle: cfg.stopCandle,
    stopBufferAtr: cfg.stopBufferAtr, round2Decimals: true, useTightStretch: cfg.useStretch,
    morningCutoffHour: cut, feeRatePerSide: sideFee, swapRatePer4h: 0.000055,
  } : {
    marketKey: sym, isCrypto: isCr, tpR: 2.0, minGapAtr: 0.30, maxStopAtr: 4.0,
    minStopAtr: 0.0, waitCandles: 0, stopCandle: "1700", stopBufferAtr: 0.0,
    round2Decimals: true, useTightStretch: false, morningCutoffHour: 6, feeRatePerSide: sideFee, swapRatePer4h: 0.000055,
  });

  const hsp = HALF_SPREAD[sym] ?? (isCr ? 0.00010 : 0.00015);
  const arr = [];
  for (const s of sim.signals) {
    const dir = s.direction === "LONG" ? 1 : -1;
    const nb = b15[s.barIdx + 1];
    if (!nb) continue;
    let ent = s.entry;
    const sl = s.stop, tp = s.target, origRisk = dir * (ent - sl);
    if (!(origRisk > 0)) continue;
    if (entryMode === "delay1bar") {
      ent = nb.o + dir * (nb.o * hsp * 2 + 0.08 * origRisk);
    } else if (entryMode === "humanJitter" && jRand) {
      let rawFill = ent + dir * ((jRand() * 0.40 - 0.20) * origRisk);
      rawFill = Math.max(nb.l, Math.min(nb.h, rawFill));
      ent = rawFill + dir * (rawFill * hsp);
    }
    const risk = dir * (ent - sl);
    if (!(risk > 0)) continue;
    const openTs = b15[s.barIdx].t + 15 * 60_000;
    const ev = evalOutcome(b15, s.barIdx, s.dateKey, dir, ent, sl, tp, cut, hsp, sideFee);
    if (!ev) continue;

    let unalignedTf = null, unalignedPrice = null, unalignedDistR = null;
    if (withEmaMeta && s.emaAgree === 2) {
      const uList = [
        { tf: "15m", val: e15[s.barIdx] },
        { tf: "1h", val: e1h[s.barIdx] },
        { tf: "4h", val: e4h[s.barIdx] },
      ].filter((x) => Number.isFinite(x.val) && !(dir > 0 ? ent > x.val : ent < x.val));
      if (uList.length === 1) {
        unalignedTf = uList[0].tf;
        unalignedPrice = uList[0].val;
        unalignedDistR = (dir * (unalignedPrice - ent)) / risk;
      }
    }

    let worstMaeR = 0;
    for (let j = s.barIdx + 1; j < b15.length && (b15[j].t + 15 * 60_000) <= ev.exitTs; j++) {
      const adv = dir > 0 ? (ent - b15[j].l) / risk : (b15[j].h - ent) / risk;
      if (adv > worstMaeR) worstMaeR = Math.min(1.05, adv);
    }

    const gInfo = Engine.gradeAsianFvgSignal(s.timePt, null, s.emaAgree, isCr ? "CRYPTO" : sym);
    arr.push({
      sym, cat, isCrypto: isCr, dateKey: s.dateKey, barIdx: s.barIdx, t: openTs, exitTs: ev.exitTs,
      holdMs: Math.max(15 * 60_000, ev.exitTs - openTs), status: ev.status, dir, ent, sl, tp, risk,
      tpR: (dir * (tp - ent)) / risk, cut, hsp, sideFee, emaAgree: s.emaAgree,
      gradeMult: tuned ? gInfo.riskMult : 1.0, riskPctPx: risk / ent, feeR: ev.feeR, netR: ev.netR,
      worstMaeR, unalignedTf, unalignedPrice, unalignedDistR,
    });
  }
  return arr;
}

function buildSignals(barsMap, universe, opts = {}) {
  let jRng = opts.jitterSeed ?? 9876543;
  const jRand = () => { jRng = (jRng * 1664525 + 1013904223) >>> 0; return jRng / 4294967296; };
  const sigsBySym = new Map();
  for (const sym of universe) {
    sigsBySym.set(sym, genSignalsForSym(sym, barsMap.get(sym), getDefaultRuleCfg(sym), { ...opts, jRand }));
  }
  return sigsBySym;
}

// v29 Category 3+1 Rotator:
//   #1 Best healthy Metal (SILVER/GOLD equal race by L10R)
//   #2 Best eligible Stock (INTC healthy +1.5R tiebreaker, or backup stock >= +4R)
//   #3 Best One-Way Crypto Heater (+5.0..+8.5R + 3/3 EMA50)
//   #4 Hottest remaining Heater across ANY category (including 2nd Metal!)
function buildRotatedStream(sigsBySym, universe, {
  coreMetals = CORE_METALS, coreStocks = CORE_STOCKS, blockSameSym = true, requireRollingPositive = false,
  minDateKey = 20260101, maxDateKey = 20991231,
} = {}) {
  const all = universe.flatMap((s) => sigsBySym.get(s) || []).sort((a, b) => a.t - b.t);
  const closed = new Map(universe.map((s) => [s, []]));
  const pend = [], openLive = [], taken = [], byNight = new Map();

  for (const sig of all) {
    for (let k = pend.length - 1; k >= 0; k--) {
      if (pend[k].exitTs <= sig.t) { closed.get(pend[k].sym).push(pend[k]); pend.splice(k, 1); }
    }
    for (let k = openLive.length - 1; k >= 0; k--) {
      if (openLive[k].exitTs <= sig.t) openLive.splice(k, 1);
    }
    pend.push(sig);
    if (sig.dateKey < minDateKey || sig.dateKey > maxDateKey) continue;
    const md = sig.dateKey % 10000;
    if (md >= 1224 || md <= 102) continue;

    const metals = [], stocks = [], cryptos = [];
    let cDir = 0;
    for (const sym of universe) {
      const h = closed.get(sym) || [];
      if (!h.length) continue;
      if (requireRollingPositive && !CRYPTO_SET.has(sym) && !coreMetals.has(sym) && !coreStocks.has(sym)) {
        const pastAvg = h.reduce((a, x) => a + x.netR, 0) / h.length;
        if (h.length < 15 || pastAvg < 0.05) continue;
      }
      const l10 = h.slice(-10).reduce((a, x) => a + x.netR, 0);
      const l5 = h.slice(-5).reduce((a, x) => a + x.netR, 0);
      let ls = 0;
      for (let z = h.length - 1; z >= 0; z--) { if (h[z].netR <= 0) ls++; else break; }
      const healthy = l10 >= 0 && l5 > -2.5 && ls < 3;

      if (CRYPTO_SET.has(sym)) {
        const lg = h.slice(-10).filter((x) => x.dir > 0).reduce((a, x) => a + x.netR, 0);
        const sh = h.slice(-10).filter((x) => x.dir < 0).reduce((a, x) => a + x.netR, 0);
        const dd = (h.length >= 10 && lg >= 5 && lg >= sh) ? 1 : ((h.length >= 10 && sh >= 5) ? -1 : 0);
        const dr = dd === 1 ? lg : (dd === -1 ? sh : 0);
        if (sym === sig.sym) cDir = dd;
        if (dd !== 0 && dr <= 8.5 && healthy) {
          cryptos.push({ sym, score: dr, hScore: dr, isHeater: true });
        }
      } else if (METAL_SYMS.has(sym)) {
        const isCoM = coreMetals.has(sym);
        if (healthy && (isCoM || l10 >= 4)) {
          metals.push({ sym, score: l10, hScore: l10, isHeater: l10 >= 4 });
        }
      } else {
        const isCoS = coreStocks.has(sym);
        if (healthy && (isCoS || l10 >= 4)) {
          stocks.push({ sym, score: l10 + (isCoS ? 1.5 : 0), hScore: l10, isHeater: l10 >= 4 });
        }
      }
    }
    metals.sort((a, b) => b.score - a.score);
    stocks.sort((a, b) => b.score - a.score);
    cryptos.sort((a, b) => b.score - a.score);

    const active = [];
    if (metals[0]) active.push(metals[0].sym);
    if (stocks[0]) active.push(stocks[0].sym);
    if (cryptos[0]) active.push(cryptos[0].sym);
    const wild = [
      ...metals.slice(1).filter((x) => x.isHeater),
      ...stocks.slice(1).filter((x) => x.isHeater),
      ...cryptos.slice(1).filter((x) => x.isHeater),
    ].sort((a, b) => b.hScore - a.hScore);
    if (wild[0]) active.push(wild[0].sym);

    const rk = active.indexOf(sig.sym);
    if (rk < 0) continue;
    if (sig.isCrypto && !(sig.dir === cDir && sig.emaAgree === 3)) continue;
    if (blockSameSym && openLive.some((p) => p.sym === sig.sym)) continue;

    if (!byNight.has(sig.dateKey)) byNight.set(sig.dateKey, { metal: 0, stock: 0, crypto: 0, wild: false, cnt: 0 });
    const st = byNight.get(sig.dateKey);
    if (st.cnt >= 4) continue;
    if (st[sig.cat] === 0) st[sig.cat]++;
    else if (!st.wild) { st.wild = true; st[sig.cat]++; }
    else continue;
    st.cnt++;
    openLive.push(sig);
    taken.push({ ...sig, rk: rk + 1 });
  }
  return taken;
}

function summarizeStream(taken) {
  let cum = 0, pk = 0, dd = 0, w = 0;
  for (const t of taken) {
    cum += t.netR;
    if (t.netR > 0) w++;
    if (cum > pk) pk = cum;
    if (cum - pk < dd) dd = cum - pk;
  }
  return {
    trades: taken.length,
    winPct: Number((100 * w / Math.max(1, taken.length)).toFixed(1)),
    netR: Number(cum.toFixed(1)),
    avgR: Number((cum / Math.max(1, taken.length)).toFixed(3)),
    maxDD: Number(dd.toFixed(1)),
  };
}

// Section 2: Staggered-Start In-Sample Replay (explicitly descriptive, not OOS probability)
function runStaggeredInSampleReplay(taken, baseRiskPct) {
  const winId = (ts) => Math.floor((ts - 30 * 60_000) / 86400_000);
  const starts = [];
  for (let ts = Date.parse("2026-01-15T00:00:00Z"); ts <= Date.parse("2026-10-15T00:00:00Z"); ts += 3 * 86400_000) starts.push(ts);
  let pass = 0, blownD = 0, blownS = 0, openEnd = 0, floatDailyTouch = 0;
  const daysToPass = [];

  for (const sTs of starts) {
    let bal = 10000, curWin = winId(sTs), dFloor = 9700, done = false, startFloatTouch = false;
    const openPos = [], nightState = new Map();
    const queue = taken.filter((tr) => tr.t >= sTs).map((tr) => ({ ts: tr.t, kind: "OPEN", tr })).sort((a, b) => a.ts - b.ts);
    while (queue.length && !done) {
      queue.sort((a, b) => a.ts - b.ts);
      const ev = queue.shift();
      const w = winId(ev.ts);
      if (w > curWin) { curWin = w; dFloor = bal * 0.97; }
      if (ev.kind === "EXIT") {
        const floatAdverse = openPos.reduce((a, p) => a + p.bud * p.maeR, 0);
        if ((bal - floatAdverse) <= dFloor) startFloatTouch = true;
        const idx = openPos.indexOf(ev.pos);
        if (idx >= 0) openPos.splice(idx, 1);
        bal += ev.pnl;
        if (bal <= dFloor) { blownD++; done = true; break; }
        if (bal <= 9400) { blownS++; done = true; break; }
        if (bal >= 11000) { pass++; daysToPass.push(Math.round((ev.ts - sTs) / 86400_000)); done = true; break; }
      } else {
        const tr = ev.tr;
        if (!nightState.has(tr.dateKey)) nightState.set(tr.dateKey, { metal: 0, stock: 0, crypto: 0, wild: false });
        const ns = nightState.get(tr.dateKey);
        if (ns[tr.cat] === 0) ns[tr.cat]++;
        else if ((bal - 9400) >= 150 && !ns.wild) { ns.wild = true; ns[tr.cat]++; }
        else continue;
        const comm = openPos.reduce((a, p) => a + p.bud, 0);
        const maxSafe = Math.min(Math.max(0, (bal - dFloor) - comm) / 2, Math.max(0, (bal - 9400) - comm) / 4);
        const bud = Math.min(bal * baseRiskPct * tr.gradeMult, maxSafe);
        if (bud < 5) continue;
        const priceRisk = bud / (1 + Math.max(0.02, tr.feeR));
        const pos = { bud, maeR: tr.worstMaeR ?? 1.0 };
        openPos.push(pos);
        queue.push({ ts: tr.exitTs, kind: "EXIT", pos, pnl: priceRisk * tr.netR });
      }
    }
    if (!done) openEnd++;
    if (startFloatTouch) floatDailyTouch++;
  }
  daysToPass.sort((a, b) => a - b);
  return {
    ...summarizeStream(taken),
    starts: starts.length, pass, blownD, blownS, openEnd, floatDailyTouch,
    medDays: daysToPass[Math.floor(daysToPass.length * 0.5)] || 0,
  };
}

// Section 3: DST-safe Dynamic-Heater + True 00:30 UTC Exit-Offset Bootstrap (Category 3+1 live simulation)
function runDynamicTrueUtcBootstrap(sigsBySym, baseRiskPct = 0.0075, winHaircut = 1.0, nTrials = 5000) {
  const symIdxMap = new Map(KEPT_34.map((s, idx) => [s, idx]));
  const isCryptoArr = KEPT_34.map((s) => CRYPTO_SET.has(s));
  const isCoreMetalArr = KEPT_34.map((s) => CORE_METALS.has(s));
  const isCoreStockArr = KEPT_34.map((s) => CORE_STOCKS.has(s));
  const catCodeArr = KEPT_34.map((s) => METAL_SYMS.has(s) ? 0 : (CRYPTO_SET.has(s) ? 1 : 2));

  const seedCutoff = Date.parse("2026-01-15T00:00:00Z");
  const initHist = KEPT_34.map(() => []);
  const byIso = new Map();
  for (const sym of KEPT_34) {
    for (const s of (sigsBySym.get(sym) || [])) {
      const mIdx = symIdxMap.get(sym);
      const y = Math.floor(s.dateKey / 10000), m = Math.floor(s.dateKey / 100) % 100, d = s.dateKey % 100;
      const dateUtcMidnight = Date.UTC(y, m - 1, d);
      const trueRelMs = s.t - dateUtcMidnight;
      const rec = {
        mIdx, cat: catCodeArr[mIdx], isCr: isCryptoArr[mIdx], dir: s.dir, emaAgree: s.emaAgree,
        gradeMult: s.gradeMult, feeR: s.feeR, netR: s.netR, relOpenMs: trueRelMs, holdMs: s.holdMs,
      };
      if (s.exitTs <= seedCutoff) {
        initHist[mIdx].push(rec);
      } else if (s.t >= seedCutoff) {
        const md = s.dateKey % 10000;
        if (md < 1224 && md > 102) {
          const iso = `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
          if (!byIso.has(iso)) byIso.set(iso, []);
          byIso.get(iso).push(rec);
        }
      }
    }
  }
  const days = [];
  for (let ts = seedCutoff; ts <= Date.parse("2026-12-23T00:00:00Z"); ts += 86400_000) {
    days.push((byIso.get(new Date(ts).toISOString().slice(0, 10)) || []).sort((a, b) => a.relOpenMs - b.relOpenMs));
  }
  const weeks = [];
  for (let i = 0; i + 7 <= days.length; i += 7) weeks.push(days.slice(i, i + 7));

  let rng = 13572468;
  const rand = () => { rng = (rng * 1664525 + 1013904223) >>> 0; return rng / 4294967296; };
  const winId = (ts) => Math.floor((ts - 30 * 60_000) / 86400_000);

  let pass = 0, blownD = 0, blownS = 0, alive = 0;
  const pDays = [];

  for (let t = 0; t < nTrials; t++) {
    const hist = initHist.map((h) => h.slice(-20).map((x) => ({ netR: x.netR, dir: x.dir })));
    const bgPend = [], openPos = [];
    let bal = 10000, dFloor = 9700, curWin = 0, done = false, cal = 0;
    const baseEpoch = Date.UTC(2026, 0, 15, 0, 0, 0);

    while (cal < 365 && !done) {
      const w = weeks[Math.floor(rand() * weeks.length)];
      for (const dSigs of w) {
        if (cal >= 365 || done) break;
        const dayMidnightUtc = baseEpoch + cal * 86400_000;
        cal++;
        const dayFlushEnd = dayMidnightUtc + 30 * 3600_000;
        const cnt = [0, 0, 0];
        let wild = false;

        for (let si = 0; si < dSigs.length; si++) {
          const sig = dSigs[si];
          const sigTs = dayMidnightUtc + sig.relOpenMs;

          openPos.sort((a, b) => a.exitTs - b.exitTs);
          while (openPos.length && openPos[0].exitTs <= sigTs) {
            const ex = openPos.shift();
            const ew = winId(ex.exitTs);
            if (ew > curWin) { curWin = ew; dFloor = bal * 0.97; }
            bal += ex.pnl;
            if (bal <= dFloor) { blownD++; done = true; break; }
            if (bal <= 9400) { blownS++; done = true; break; }
            if (bal >= 11000) { pass++; pDays.push(cal); done = true; break; }
          }
          if (done) break;
          const sw = winId(sigTs);
          if (sw > curWin) { curWin = sw; dFloor = bal * 0.97; }

          for (let k = bgPend.length - 1; k >= 0; k--) {
            if (bgPend[k].exitTs <= sigTs) {
              const bp = bgPend.splice(k, 1)[0];
              hist[bp.mIdx].push({ netR: bp.netR, dir: bp.dir });
              if (hist[bp.mIdx].length > 20) hist[bp.mIdx].shift();
            }
          }
          bgPend.push({ mIdx: sig.mIdx, exitTs: sigTs + sig.holdMs, netR: sig.netR, dir: sig.dir });

          let bestM = -1, bestMSc = -999, bestS = -1, bestSSc = -999, bestC = -1, bestCSc = -999;
          let sigCryptoDir = 0;
          const heaters = [];

          for (let m = 0; m < 34; m++) {
            const h = hist[m], n = h.length;
            if (!n) continue;
            let l10 = 0, l5 = 0, ls = 0, lg = 0, sh = 0;
            for (let z = Math.max(0, n - 10); z < n; z++) { const r = h[z].netR; l10 += r; if (h[z].dir > 0) lg += r; else sh += r; }
            for (let z = Math.max(0, n - 5); z < n; z++) l5 += h[z].netR;
            for (let z = n - 1; z >= 0; z--) { if (h[z].netR <= 0) ls++; else break; }
            const healthy = l10 >= 0 && l5 > -2.5 && ls < 3;

            if (isCryptoArr[m]) {
              const dd = (n >= 10 && lg >= 5 && lg >= sh) ? 1 : ((n >= 10 && sh >= 5) ? -1 : 0);
              const dr = dd === 1 ? lg : (dd === -1 ? sh : 0);
              if (m === sig.mIdx) sigCryptoDir = dd;
              if (dd !== 0 && dr <= 8.5 && healthy) {
                if (dr > bestCSc) { bestC = m; bestCSc = dr; }
                heaters.push({ m, hSc: dr });
              }
            } else if (catCodeArr[m] === 0) {
              const isCoM = isCoreMetalArr[m];
              if (healthy && (isCoM || l10 >= 4)) {
                if (l10 > bestMSc) { bestM = m; bestMSc = l10; }
                if (l10 >= 4) heaters.push({ m, hSc: l10 });
              }
            } else {
              const isCoS = isCoreStockArr[m];
              if (healthy && (isCoS || l10 >= 4)) {
                const sc = l10 + (isCoS ? 1.5 : 0);
                if (sc > bestSSc) { bestS = m; bestSSc = sc; }
                if (l10 >= 4) heaters.push({ m, hSc: l10 });
              }
            }
          }

          let bestW = -1, bestWSc = -999;
          for (const hItem of heaters) {
            if (hItem.m !== bestM && hItem.m !== bestS && hItem.m !== bestC && hItem.hSc > bestWSc) {
              bestW = hItem.m;
              bestWSc = hItem.hSc;
            }
          }
          const inTop4 = sig.mIdx === bestM || sig.mIdx === bestS || sig.mIdx === bestC || sig.mIdx === bestW;
          if (!inTop4) continue;
          if (sig.isCr && !(sig.dir === sigCryptoDir && sig.emaAgree === 3)) continue;

          if (cnt[0] + cnt[1] + cnt[2] >= 4) continue;
          if (openPos.some((p) => p.mIdx === sig.mIdx)) continue;
          const sRoom = bal - 9400;
          if (cnt[sig.cat] === 0) cnt[sig.cat]++;
          else if (sRoom >= 150 && !wild) { wild = true; cnt[sig.cat]++; }
          else continue;

          const comm = openPos.reduce((a, p) => a + p.bud, 0);
          const maxSafe = Math.min(Math.max(0, (bal - dFloor) - comm) / 2, Math.max(0, sRoom - comm) / 4);
          const bud = Math.min(bal * baseRiskPct * sig.gradeMult, maxSafe);
          if (bud < 5) continue;

          const slip = sig.netR < 0 ? -(rand() * 0.18) : 0;
          const adjR = sig.netR > 0 ? sig.netR * winHaircut : sig.netR;
          const pnl = (bud / (1 + Math.max(0.02, sig.feeR))) * (adjR + slip);
          openPos.push({ mIdx: sig.mIdx, cat: sig.cat, bud, pnl, exitTs: sigTs + sig.holdMs });
        }

        openPos.sort((a, b) => a.exitTs - b.exitTs);
        while (!done && openPos.length && openPos[0].exitTs <= dayFlushEnd) {
          const ex = openPos.shift();
          const ew = winId(ex.exitTs);
          if (ew > curWin) { curWin = ew; dFloor = bal * 0.97; }
          bal += ex.pnl;
          if (bal <= dFloor) { blownD++; done = true; break; }
          if (bal <= 9400) { blownS++; done = true; break; }
          if (bal >= 11000) { pass++; pDays.push(cal); done = true; break; }
        }
      }
    }
    if (!done) alive++;
  }
  pDays.sort((a, b) => a - b);
  return {
    trials: nTrials,
    passPct: (100 * pass / nTrials).toFixed(2),
    nonPassPct: (100 * (nTrials - pass) / nTrials).toFixed(2),
    dailyBlownPct: (100 * blownD / nTrials).toFixed(2),
    staticBlownPct: (100 * blownS / nTrials).toFixed(2),
    stalledPct: (100 * alive / nTrials).toFixed(2),
    medDays: pDays[Math.floor(pDays.length * 0.5)] || 0,
  };
}

// Section 4A & 4B: Bootstrap stress matrix (both in-sample & OOS windows, Non-Pass = Blown + Stalled)
function runDecayStressMc(taken, acctSize = 10000, baseRiskPct = 0.0075, winHaircut = 1.0, wrDropPts = 0, {
  startIso = "2026-01-15", endIso = "2026-12-23",
} = {}) {
  const curWr = taken.filter((x) => x.netR > 0).length / Math.max(1, taken.length);
  const targetWr = Math.max(0.10, curWr - wrDropPts / 100);
  const flipProb = wrDropPts > 0 ? Math.max(0, (curWr - targetWr) / curWr) : 0;

  const byIso = new Map();
  for (const tr of taken) {
    const s = String(tr.dateKey), iso = `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
    if (!byIso.has(iso)) byIso.set(iso, []);
    byIso.get(iso).push(tr);
  }
  const days = [];
  for (let ts = Date.parse(`${startIso}T00:00:00Z`); ts <= Date.parse(`${endIso}T00:00:00Z`); ts += 86400_000) {
    days.push(byIso.get(new Date(ts).toISOString().slice(0, 10)) || []);
  }
  const weeks = [];
  for (let i = 0; i + 7 <= days.length; i += 7) weeks.push(days.slice(i, i + 7));

  let rng = 24681357;
  const rand = () => { rng = (rng * 1664525 + 1013904223) >>> 0; return rng / 4294967296; };
  let pass = 0, blown = 0, dailyBlown = 0, stalled = 0, notionalClip = 0, totalTrades = 0;
  const pDays = [], sFloor = acctSize * 0.94, tgt = acctSize * 1.10, wildThresh = Math.min(150, acctSize * 0.03);

  for (let t = 0; t < 10000; t++) {
    let bal = acctSize, cal = 0, done = false;
    while (cal < 365 && !done) {
      const w = weeks[Math.floor(rand() * weeks.length)];
      for (const dTrades of w) {
        cal++; if (cal > 365 || done) break;
        const dFloor = bal * 0.97, cnt = { metal: 0, stock: 0, crypto: 0 };
        let wild = false, comm = 0;
        for (const tr of dTrades) {
          const sRoom = bal - sFloor, dRoom = bal - dFloor;
          if (cnt.metal + cnt.stock + cnt.crypto >= 4) break;
          if (cnt[tr.cat] === 0) {} else if (sRoom >= wildThresh && !wild) wild = true; else continue;
          const maxSafe = Math.min(Math.max(0, dRoom - comm) / 2, Math.max(0, sRoom - comm) / 4);
          let bud = Math.min(bal * baseRiskPct * tr.gradeMult, maxSafe);
          const maxNot = Math.min(bal * (MAX_LEV[tr.sym] || 5), MAX_NOTIONAL[tr.sym] || (tr.isCrypto ? 250000 : 100000));
          const maxRiskByNot = maxNot * (tr.riskPctPx + tr.riskPctPx * Math.max(0.02, tr.feeR));
          if (bud > maxRiskByNot) { bud = maxRiskByNot; notionalClip++; }
          if (bud < 5 * (acctSize / 10000)) continue;
          cnt[tr.cat]++;
          totalTrades++;
          comm += bud;
          const flippedToLoss = tr.netR > 0 && flipProb > 0 && rand() < flipProb;
          const baseR = flippedToLoss ? -1.044 : (tr.netR > 0 ? tr.netR * winHaircut : tr.netR);
          const slip = baseR < 0 ? -(rand() * 0.18) : 0;
          bal += (bud / (1 + Math.max(0.02, tr.feeR))) * (baseR + slip);
          if (bal <= dFloor) { blown++; dailyBlown++; done = true; break; }
          if (bal <= sFloor) { blown++; done = true; break; }
          if (bal >= tgt) { pass++; pDays.push(cal); done = true; break; }
        }
      }
    }
    if (!done) stalled++;
  }
  pDays.sort((a, b) => a - b);
  return {
    trades: taken.length,
    effWrPct: (100 * targetWr).toFixed(1),
    passPct: (100 * pass / 10000).toFixed(2),
    nonPassPct: (100 * (10000 - pass) / 10000).toFixed(2),
    blownPct: (100 * blown / 10000).toFixed(2),
    stalledPct: (100 * stalled / 10000).toFixed(2),
    dailyPct: (100 * dailyBlown / 10000).toFixed(2),
    medDays: pDays[Math.floor(pDays.length * 0.5)] || 0,
    notionalClipPct: (100 * notionalClip / Math.max(1, totalTrades)).toFixed(2),
  };
}

// Section 1: OOS Walk-Forward (fit pool, Core Metal/Stock, and per-market preset strictly on closed prior data)
function fitAndRunBlindOosWindow(barsMap, precomputedPresetsBySym, trainEndDk, testStartDk, testEndDk) {
  const mScores = [], sScores = [], trainScores = [];
  const oosSigs = new Map();
  for (const sym of ALL_45) {
    if (CRYPTO_SET.has(sym)) {
      oosSigs.set(sym, precomputedPresetsBySym.get(sym).get("crypto"));
      continue;
    }
    const pMap = precomputedPresetsBySym.get(sym);
    let bestId = null, bestR = -Infinity, bestN = 0;
    for (const [pId, sArr] of pMap.entries()) {
      const trS = sArr.filter((x) => x.dateKey >= 20260101 && x.dateKey <= trainEndDk);
      const sumR = trS.reduce((a, x) => a + x.netR, 0);
      if (sumR > bestR) { bestR = sumR; bestId = pId; bestN = trS.length; }
    }
    if (bestId) oosSigs.set(sym, pMap.get(bestId));
    if (bestN >= 10 && bestR / bestN >= 0.10) {
      const rec = { sym, cfg: bestId, trainN: bestN, trainR: bestR };
      trainScores.push(rec);
      if (METAL_SYMS.has(sym)) mScores.push(rec); else sScores.push(rec);
    }
  }
  trainScores.sort((a, b) => b.trainR - a.trainR);
  mScores.sort((a, b) => b.trainR - a.trainR);
  sScores.sort((a, b) => b.trainR - a.trainR);

  const pool = [...trainScores.map((x) => x.sym), ...CRYPTO_SET];
  const coreMetals = new Set(mScores.slice(0, 2).map((x) => x.sym));
  const coreStocks = new Set(sScores.slice(0, 1).map((x) => x.sym));
  const oosTaken = buildRotatedStream(oosSigs, pool, {
    coreMetals, coreStocks, blockSameSym: true, minDateKey: testStartDk, maxDateKey: testEndDk,
  });
  return { trainScores, coreMetals: [...coreMetals], coreStocks: [...coreStocks], taken: oosTaken };
}

function main() {
  const bars2026 = loadMarketBarsMap("audit_47mkt_15m_candles.json");

  console.log("=== SECTION 0: CLEAN DATA HYGIENE & v29 PARITY CHECKS (KEPT_34, SKHY/SNDK EXCLUDED) ===");
  let badBars = 0, jumpsOver25 = 0;
  for (const sym of KEPT_34) {
    const b = bars2026.get(sym) || [];
    for (let i = 0; i < b.length; i++) {
      if (!(b[i].h >= Math.max(b[i].o, b[i].c) && b[i].l <= Math.min(b[i].o, b[i].c) && b[i].l > 0)) badBars++;
      if (i > 0) {
        const r = b[i].c / b[i - 1].c;
        if (r < 0.75 || r > 1.33) jumpsOver25++;
      }
    }
  }

  const sigs34 = buildSignals(bars2026, KEPT_34, { tuned: true, entryMode: "close", withEmaMeta: true });
  const v29Stream = buildRotatedStream(sigs34, KEPT_34, { blockSameSym: true });
  let sameOv = 0, oppOv = 0, twoMetalOv = 0, gapThru = 0, gapExtraR = 0;
  for (let i = 0; i < v29Stream.length; i++) {
    for (let j = 0; j < i; j++) {
      if (v29Stream[j].exitTs > v29Stream[i].t) {
        if (v29Stream[j].sym === v29Stream[i].sym) {
          sameOv++;
          if (v29Stream[j].dir !== v29Stream[i].dir) oppOv++;
        }
        if (v29Stream[j].cat === "metal" && v29Stream[i].cat === "metal") twoMetalOv++;
      }
    }
    if (v29Stream[i].status === "LOSS") {
      const b15 = bars2026.get(v29Stream[i].sym);
      for (let j = v29Stream[i].barIdx + 1; j < Math.min(b15.length, v29Stream[i].barIdx + 193); j++) {
        const fb = b15[j], hsp = fb.c * v29Stream[i].hsp;
        if (v29Stream[i].dir > 0 ? (fb.l - hsp) <= v29Stream[i].sl : (fb.h + hsp) >= v29Stream[i].sl) {
          const beyond = v29Stream[i].dir > 0 ? v29Stream[i].sl - fb.o : fb.o - v29Stream[i].sl;
          if (beyond > 0) { gapThru++; gapExtraR += beyond / v29Stream[i].risk; }
          break;
        }
      }
    }
  }
  console.log(`34-Mkt Hygiene: jumps>25%=${jumpsOver25}, badOHLC=${badBars} | Overlap check: sameSymbolStillOpen=${sameOv} (oppDir=${oppOv}), twoMetalConcurrent=${twoMetalOv} | GapThroughStop=${gapThru}/${v29Stream.filter((x) => x.status === "LOSS").length} (extra=${gapExtraR.toFixed(2)}R)`);
  console.log("v29 Full 2026 Pool Summary:", JSON.stringify(summarizeStream(v29Stream)));

  console.log("\n=== SECTION 1: BLIND OOS FOR MARKET, CORE & PRESET SELECTION (4-PRESET MENU & GLOBAL PARAMS FIXED ON 2026) ===");
  const PRESETS = [
    { id: "std_stock", minStopAtr: 0.0, waitCandles: 0, stopCandle: "closer_1700_c1_min06", stopBufferAtr: 0.05, useStretch: true, cut: 11 },
    { id: "runner_1700", minStopAtr: 0.0, waitCandles: 0, stopCandle: "1700_c1_min06", stopBufferAtr: 0.0, useStretch: true, cut: null },
    { id: "metal_11am", minStopAtr: 1.2, waitCandles: 1, stopCandle: "closer_1700_c1", stopBufferAtr: 0.0, useStretch: true, cut: 11 },
    { id: "metal_48h", minStopAtr: 1.2, waitCandles: 1, stopCandle: "further_1715_c1", stopBufferAtr: 0.0, useStretch: true, cut: null },
  ];
  const NEUTRAL_MENU = [
    { id: "neutral_1700", minStopAtr: 0.0, waitCandles: 0, stopCandle: "1700", stopBufferAtr: 0.0, useStretch: false, cut: 11 },
  ];
  const cryptoCfg = { minStopAtr: 0.0, waitCandles: 0, stopCandle: "closer_1700_c1_min06", stopBufferAtr: 0.0, useStretch: true, cut: 11 };
  const buildPreMap = (menu) => {
    const m = new Map();
    for (const sym of ALL_45) {
      const b15 = bars2026.get(sym), pm = new Map();
      if (CRYPTO_SET.has(sym)) pm.set("crypto", genSignalsForSym(sym, b15, cryptoCfg));
      else for (const p of menu) pm.set(p.id, genSignalsForSym(sym, b15, p));
      m.set(sym, pm);
    }
    return m;
  };
  const preBySym = buildPreMap(PRESETS);
  const preNeutral = buildPreMap(NEUTRAL_MENU);

  const splitOos = fitAndRunBlindOosWindow(bars2026, preBySym, 20260731, 20260801, 20261223);
  const v29AugDec = buildRotatedStream(sigs34, KEPT_34, { blockSameSym: true, minDateKey: 20260801, maxDateKey: 20261223 });
  console.log(`1A. Split OOS Fit <=Jul 31 Core: Metals=[${splitOos.coreMetals.join(",")}] Stock=[${splitOos.coreStocks.join(",")}] | Pool:`, splitOos.trainScores.map((x) => `${x.sym}(${x.cfg}:+${x.trainR.toFixed(1)}R)`).join(", "));
  console.log("1A. Split OOS Blind Test (Aug-Dec):          ", JSON.stringify(summarizeStream(splitOos.taken)));
  console.log("    Compare v29 Aug-Dec:                      ", JSON.stringify(summarizeStream(v29AugDec)));

  const rollWindows = [
    [20260531, 20260601, 20260630],
    [20260630, 20260701, 20260731],
    [20260731, 20260801, 20260831],
    [20260831, 20260901, 20260930],
    [20260930, 20261001, 20261031],
    [20261031, 20261101, 20261130],
    [20261130, 20261201, 20261223],
  ];
  const rollMonthlyTaken = [];
  const rollNeutralTaken = [];
  for (const [trEnd, mStart, mEnd] of rollWindows) {
    rollMonthlyTaken.push(...fitAndRunBlindOosWindow(bars2026, preBySym, trEnd, mStart, mEnd).taken);
    rollNeutralTaken.push(...fitAndRunBlindOosWindow(bars2026, preNeutral, trEnd, mStart, mEnd).taken);
  }
  const v29JunDec = buildRotatedStream(sigs34, KEPT_34, { blockSameSym: true, minDateKey: 20260601, maxDateKey: 20261223 });
  const splitNeutralOos = fitAndRunBlindOosWindow(bars2026, preNeutral, 20260731, 20260801, 20261223);
  console.log("1B. Rolling Monthly Blind OOS (Jun-Dec 2026): ", JSON.stringify(summarizeStream(rollMonthlyTaken)));
  console.log("    Compare v29 Jun-Dec:                      ", JSON.stringify(summarizeStream(v29JunDec)));
  console.log("1C. No-Hindsight Neutral Split (Aug-Dec):     ", JSON.stringify(summarizeStream(splitNeutralOos.taken)));
  console.log("1C. No-Hindsight Neutral Rolling (Jun-Dec):   ", JSON.stringify(summarizeStream(rollNeutralTaken)));

  console.log("\n=== SECTION 2: STAGGERED-START IN-SAMPLE REPLAY (92 OVERLAPPING STARTS — NOT AN OOS WALK-FORWARD) ===");
  const sigs45 = buildSignals(bars2026, ALL_45, { tuned: true, entryMode: "close" });
  const s45 = buildRotatedStream(sigs45, ALL_45, { blockSameSym: true });
  const s45Roll = buildRotatedStream(sigs45, ALL_45, { blockSameSym: true, requireRollingPositive: true });
  console.log("v29 34-Mkt Replay (0.45%):            ", JSON.stringify(runStaggeredInSampleReplay(v29Stream, 0.0045)));
  console.log("v29 34-Mkt Replay (0.75%):            ", JSON.stringify(runStaggeredInSampleReplay(v29Stream, 0.0075)));
  console.log("v29 45-Mkt Unfiltered (0.45%):        ", JSON.stringify(runStaggeredInSampleReplay(s45, 0.0045)));
  console.log("v29 45-Mkt Rolling-Past(0.45%):       ", JSON.stringify(runStaggeredInSampleReplay(s45Roll, 0.0045)));

  console.log("\n=== SECTION 3: DST-SAFE DYNAMIC-HEATER + TRUE 00:30 UTC EXIT BOOTSTRAP (5,000 TRIALS) ===");
  console.log("v29 Dynamic 0.45% (0% decay):         ", JSON.stringify(runDynamicTrueUtcBootstrap(sigs34, 0.0045, 1.00, 5000)));
  console.log("v29 Dynamic 0.45% (-20% decay):       ", JSON.stringify(runDynamicTrueUtcBootstrap(sigs34, 0.0045, 0.80, 5000)));
  console.log("v29 Dynamic 0.75% (0% decay):         ", JSON.stringify(runDynamicTrueUtcBootstrap(sigs34, 0.0075, 1.00, 5000)));
  console.log("v29 Dynamic 0.75% (-20% decay):       ", JSON.stringify(runDynamicTrueUtcBootstrap(sigs34, 0.0075, 0.80, 5000)));

  console.log("\n=== SECTION 4A: IN-SAMPLE 10,000-TRIAL WIN-RATE & WINNER-SIZE DECAY MATRIX (NON-PASS = BLOWN + STALLED) ===");
  const baseWr045 = runDecayStressMc(v29Stream, 10000, 0.0045, 1.00, 0);
  const dec20_045 = runDecayStressMc(v29Stream, 10000, 0.0045, 0.80, 0);
  const wr4_045   = runDecayStressMc(v29Stream, 10000, 0.0045, 1.00, 4);
  const wr6_045   = runDecayStressMc(v29Stream, 10000, 0.0045, 1.00, 6);
  const baseWr075 = runDecayStressMc(v29Stream, 10000, 0.0075, 1.00, 0);
  const dec20_075 = runDecayStressMc(v29Stream, 10000, 0.0075, 0.80, 0);
  const dec30_075 = runDecayStressMc(v29Stream, 10000, 0.0075, 0.70, 0);
  const wr4_075   = runDecayStressMc(v29Stream, 10000, 0.0075, 1.00, 4);
  const wr6_075   = runDecayStressMc(v29Stream, 10000, 0.0075, 1.00, 6);
  console.log("v29 0.45% Baseline (0% dec, 0pt WR):  ", JSON.stringify(baseWr045));
  console.log("v29 0.45% (-20% Winner Size):         ", JSON.stringify(dec20_045));
  console.log(`v29 0.45% (-4pt Win Rate -> ${wr4_045.effWrPct}%):   `, JSON.stringify(wr4_045));
  console.log(`v29 0.45% (-6pt Win Rate -> ${wr6_045.effWrPct}%):   `, JSON.stringify(wr6_045));
  console.log("v29 0.75% Baseline (0% dec, 0pt WR):  ", JSON.stringify(baseWr075));
  console.log("v29 0.75% (-20% Winner Size):         ", JSON.stringify(dec20_075));
  console.log("v29 0.75% (-30% Winner Size):         ", JSON.stringify(dec30_075));
  console.log(`v29 0.75% (-4pt Win Rate -> ${wr4_075.effWrPct}%):   `, JSON.stringify(wr4_075));
  console.log(`v29 0.75% (-6pt Win Rate -> ${wr6_075.effWrPct}%):   `, JSON.stringify(wr6_075));
  console.log("v29 $100k 0.75% (Notional Clipping):  ", JSON.stringify(runDecayStressMc(v29Stream, 100000, 0.0075, 1.00, 0)));
  const sUntuned = buildRotatedStream(buildSignals(bars2026, KEPT_34, { tuned: false }), KEPT_34, { blockSameSym: true });
  console.log("v29 Untuned Uniform (0.75%):          ", JSON.stringify(runDecayStressMc(sUntuned, 10000, 0.0075, 1.00, 0)));

  console.log("\n=== SECTION 4B: OUT-OF-SAMPLE MONTE CARLO PASS-RATE MATRIX (10,000 TRIALS ON STRICT OOS WEEKS) ===");
  console.log("OOS 1B Rolling (Jun-Dec) 0.45%:       ", JSON.stringify(runDecayStressMc(rollMonthlyTaken, 10000, 0.0045, 1.00, 0, { startIso: "2026-06-01", endIso: "2026-12-23" })));
  console.log("OOS 1B Rolling (Jun-Dec) 0.75%:       ", JSON.stringify(runDecayStressMc(rollMonthlyTaken, 10000, 0.0075, 1.00, 0, { startIso: "2026-06-01", endIso: "2026-12-23" })));
  console.log("OOS 1B Rolling 0.75% (-20% Winners):  ", JSON.stringify(runDecayStressMc(rollMonthlyTaken, 10000, 0.0075, 0.80, 0, { startIso: "2026-06-01", endIso: "2026-12-23" })));
  console.log("OOS 1C Neutral Split (Aug-Dec) 0.45%: ", JSON.stringify(runDecayStressMc(splitNeutralOos.taken, 10000, 0.0045, 1.00, 0, { startIso: "2026-08-01", endIso: "2026-12-23" })));
  console.log("OOS 1C Neutral Split (Aug-Dec) 0.75%: ", JSON.stringify(runDecayStressMc(splitNeutralOos.taken, 10000, 0.0075, 1.00, 0, { startIso: "2026-08-01", endIso: "2026-12-23" })));
  console.log("OOS 1C Neutral Roll (Jun-Dec) 0.45%:  ", JSON.stringify(runDecayStressMc(rollNeutralTaken, 10000, 0.0045, 1.00, 0, { startIso: "2026-06-01", endIso: "2026-12-23" })));
  console.log("OOS 1C Neutral Roll (Jun-Dec) 0.75%:  ", JSON.stringify(runDecayStressMc(rollNeutralTaken, 10000, 0.0075, 1.00, 0, { startIso: "2026-06-01", endIso: "2026-12-23" })));

  console.log("\n=== SECTION 5: EXECUTION TIMING SPECTRUM & 2/3-EMA TP CAP TEST ===");
  const sJitter = buildRotatedStream(buildSignals(bars2026, KEPT_34, { tuned: true, entryMode: "humanJitter" }), KEPT_34, { blockSameSym: true });
  const sDelay = buildRotatedStream(buildSignals(bars2026, KEPT_34, { tuned: true, entryMode: "delay1bar" }), KEPT_34, { blockSameSym: true });
  console.log("Exact Close (+half-spread):           ", JSON.stringify(summarizeStream(v29Stream)));
  console.log("Symmetric Human Jitter (upper bound): ", JSON.stringify(summarizeStream(sJitter)));
  console.log("100%-Adverse 1-Bar Chase (downside):  ", JSON.stringify(summarizeStream(sDelay)));
  const two3 = ["SILVER", "GOLD", "INTC", "CRWV", "NBIS", "GOOGL", "MU", "TSLA", "NVDA"].flatMap((s) => sigs34.get(s) || []).filter((x) => x.emaAgree === 2 && x.unalignedDistR != null);
  const inPath = two3.filter((x) => x.unalignedDistR > 0.02 && x.unalignedDistR < x.tpR);
  let ipBase = 0, ipCap = 0;
  for (const s of inPath) {
    ipBase += s.netR;
    const ev = evalOutcome(bars2026.get(s.sym), s.barIdx, s.dateKey, s.dir, s.ent, s.sl, s.unalignedPrice, s.cut, s.hsp, s.sideFee);
    ipCap += ev ? ev.netR : s.netR;
  }
  console.log(`2/3-EMA Unaligned TP Cap (9 clean non-crypto markets, ${inPath.length} in-path setups): Normal=${ipBase.toFixed(2)}R vs CapAtEMA=${ipCap.toFixed(2)}R (REJECTED)`);

  const bars3yr = loadMarketBarsMap("audit_36mkt_3yr_15m_candles.json");
  if (bars3yr) {
    console.log("\n=== SECTION 6: FULL 3-YEAR (2024-2026) AUDIT STREAM ===");
    const sigs3yr = buildSignals(bars3yr, KEPT_34, { tuned: true, entryMode: "close" });
    const stream3yr = buildRotatedStream(sigs3yr, KEPT_34, { blockSameSym: true, minDateKey: 20240101 });
    for (const yr of [2024, 2025, 2026, "ALL_3YR"]) {
      const sub = yr === "ALL_3YR" ? stream3yr : stream3yr.filter((x) => Math.floor(x.dateKey / 10000) === yr);
      console.log(`  Year ${String(yr).padEnd(8)}:`, JSON.stringify(summarizeStream(sub)));
    }
  }
}

main();
