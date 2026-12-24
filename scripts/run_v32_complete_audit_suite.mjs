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

// v32 Auto Balance-Tier Base Risk (normalized by startAcct; mirrors app.js calcAutoTierBaseRisk)
function calcAutoTierBaseRisk(liveBalance, startAcct = 10000) {
  const s = Math.max(100, Number(startAcct || 10000));
  const bal = Math.max(0, Number(liveBalance || s));
  const ratio = bal / s;
  if (ratio <= 0.95) return bal * 0.005;
  if (ratio < 0.975) return bal * 0.006;
  if (ratio < 1.025) return bal * 0.0075;
  if (ratio < 1.25) return s * 0.010;
  if (ratio < 1.50) return s * 0.0125;
  if (ratio < 1.75) return s * 0.015;
  if (ratio < 2.00) return s * 0.0175;
  return bal * 0.010;
}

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

function genSignalsForSym(sym, b15, cfg, { tuned = true, entryMode = "close", jRand = null } = {}) {
  if (!b15?.length) return [];
  const isCr = CRYPTO_SET.has(sym);
  const cat = METAL_SYMS.has(sym) ? "metal" : (isCr ? "crypto" : "stock");
  const sideFee = isCr ? 0.0004 : 0.0002;
  const cut = tuned ? cfg.cut : 6;
  const h1 = aggHtf(b15, 60), h4 = aggHtf(b15, 240);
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
    const vp = Engine.vancouverParts(b15[s.barIdx].t);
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
      isPrime: (vp.hour * 60 + vp.minute) <= 19 * 60,
      gradeMult: tuned ? gInfo.riskMult : 1.0, riskPctPx: risk / ent, feeR: ev.feeR, netR: ev.netR,
      worstMaeR,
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
        if (dd !== 0 && dr <= 8.5 && healthy) cryptos.push({ sym, score: dr, hScore: dr, isHeater: true });
      } else if (METAL_SYMS.has(sym)) {
        const isCoM = coreMetals.has(sym);
        if (healthy && (isCoM || l10 >= 4)) metals.push({ sym, score: l10, hScore: l10, isHeater: l10 >= 4 });
      } else {
        const isCoS = coreStocks.has(sym);
        if (healthy && (isCoS || l10 >= 4)) stocks.push({ sym, score: l10 + (isCoS ? 1.5 : 0), hScore: l10, isHeater: l10 >= 4 });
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
    st.cnt++; openLive.push(sig); taken.push({ ...sig, nightSlot: st.cnt });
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

// v32 Flat Slot Weights + Auto Tier + Daily Shield (0.86 / 1.16x / 44%)
function calcV32TradeBudget(bal, acctSize, dRoom, sRoom, openPos, gMult) {
  const comm = openPos.reduce((a, p) => a + p.bud * 1.16, 0);
  const safeDaily = Math.max(0, dRoom * 0.86 - comm);
  const openNom = openPos.reduce((a, p) => a + p.bud, 0);
  const maxSafe = Math.min(safeDaily * 0.44, Math.max(0, sRoom - openNom) / 4);
  const slotRef = Math.min(calcAutoTierBaseRisk(bal, acctSize), maxSafe);
  return Math.min(maxSafe, slotRef * gMult);
}

function printSlotAttribution(stream, label) {
  const byN = new Map();
  for (const t of stream) {
    if (!byN.has(t.dateKey)) byN.set(t.dateKey, []);
    byN.get(t.dateKey).push(t);
  }
  const busySet = new Set([...byN.entries()].filter(([, arr]) => arr.length >= 2).map(([dk]) => dk));
  console.log(`  ${label} (${stream.length} trades, ${byN.size} active nights, ${busySet.size} busy 2+ nights):`);
  for (const s of [1, 2, 3, 4]) {
    const allS = stream.filter((t) => t.nightSlot === s);
    const busyS = allS.filter((t) => busySet.has(t.dateKey));
    const avgAll = allS.length ? (allS.reduce((a, x) => a + x.netR, 0) / allS.length).toFixed(3) : "n/a";
    const avgBusy = busyS.length ? (busyS.reduce((a, x) => a + x.netR, 0) / busyS.length).toFixed(3) : "n/a";
    const sumAll = allS.reduce((a, x) => a + x.netR, 0).toFixed(1);
    console.log(`    Slot #${s}: All n=${String(allS.length).padStart(3)} sum=${String(sumAll).padStart(6)}R avg=${avgAll}R | Busy(2+) n=${String(busyS.length).padStart(3)} avg=${avgBusy}R`);
  }
}

// Section 2: Staggered In-Sample Replay (w/ v32 Flat + Daily Shield OR Fixed Risk %)
function runStaggeredInSampleReplay(taken, { useV32 = true, fixedPct = 0.0075 } = {}) {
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
        if (!nightState.has(tr.dateKey)) nightState.set(tr.dateKey, { metal: 0, stock: 0, crypto: 0, wild: false, cnt: 0 });
        const ns = nightState.get(tr.dateKey);
        if (ns.cnt >= 4) continue;
        if (ns[tr.cat] === 0) ns[tr.cat]++;
        else if ((bal - 9400) >= 150 && !ns.wild) { ns.wild = true; ns[tr.cat]++; }
        else continue;
        ns.cnt++;
        const dRoom = Math.max(0, bal - dFloor), sRoom = Math.max(0, bal - 9400);
        let bud;
        if (useV32) {
          bud = calcV32TradeBudget(bal, 10000, dRoom, sRoom, openPos, tr.gradeMult);
        } else {
          const comm = openPos.reduce((a, p) => a + p.bud, 0);
          const maxSafe = Math.min(Math.max(0, dRoom - comm) / 2, Math.max(0, sRoom - comm) / 4);
          bud = Math.min(bal * fixedPct * tr.gradeMult, maxSafe);
        }
        if (bud < 5) continue;
        const pos = { bud, maeR: tr.worstMaeR ?? 1.0 };
        openPos.push(pos);
        queue.push({ ts: tr.exitTs, kind: "EXIT", pos, pnl: bud * tr.netR });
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

// True-UTC Weekly Block Bootstrap (exits at true timestamps + 48h runner overlap + 00:30 UTC daily reset + stop slippage shock)
function runTrueUtcMc(taken, {
  acctSize = 10000, trials = 5000, mode = "eval", maxDays = 180, winDecay = 0, wrDropPts = 0,
  useV32 = true, fixedPct = 0.0075, forceUniformGrade = false, startIso = "2026-01-15", endIso = "2026-12-23",
} = {}) {
  const curWr = taken.filter((x) => x.netR > 0).length / Math.max(1, taken.length);
  const targetWr = Math.max(0.10, curWr - wrDropPts / 100);
  const flipProb = wrDropPts > 0 ? Math.max(0, (curWr - targetWr) / curWr) : 0;

  const minT = Date.parse(`${startIso}T00:00:00Z`), maxT = Date.parse(`${endIso}T23:59:59Z`);
  const WEEK_MS = 7 * 86400_000;
  const weeks = [];
  for (let ws = minT; ws <= maxT; ws += WEEK_MS) {
    weeks.push(taken.filter((t) => t.t >= ws && t.t < ws + WEEK_MS).map((t) => ({ ...t, relOpenMs: t.t - ws })));
  }

  let rng = 246813579;
  const rand = () => { rng = (rng * 1664525 + 1013904223) >>> 0; return rng / 4294967296; };
  const winId = (ts) => Math.floor((ts - 30 * 60_000) / 86400_000);
  let pass = 0, blownD = 0, blownS = 0, stalled = 0, clipCnt = 0, totTr = 0;
  const pDays = [], endBals = [];
  const sFloor = acctSize * 0.94, tgt = acctSize * 1.10, wildThresh = Math.min(150, acctSize * 0.03);

  for (let t = 0; t < trials; t++) {
    let bal = acctSize, dFloor = acctSize * 0.97, done = false;
    const baseStart = Date.parse("2027-01-04T00:00:00Z");
    let curWin = winId(baseStart);
    const nWeeks = Math.ceil(maxDays / 7) + 1;
    const rawOpens = [];
    for (let w = 0; w < nWeeks; w++) {
      const blk = weeks[Math.floor(rand() * weeks.length)];
      const wStart = baseStart + w * WEEK_MS;
      for (const tr of blk) {
        const ts = wStart + tr.relOpenMs;
        if (ts <= baseStart + maxDays * 86400_000) rawOpens.push({ ts, tr });
      }
    }
    rawOpens.sort((a, b) => a.ts - b.ts);
    const exits = [], openPos = [], nightState = new Map();
    let oi = 0;

    while ((oi < rawOpens.length || exits.length > 0) && !done) {
      const nextOpen = oi < rawOpens.length ? rawOpens[oi].ts : Infinity;
      let nextExIdx = -1, nextExTs = Infinity;
      for (let k = 0; k < exits.length; k++) if (exits[k].ts <= nextExTs) { nextExTs = exits[k].ts; nextExIdx = k; }
      const evTs = Math.min(nextOpen, nextExTs);
      const w = winId(evTs);
      if (w > curWin) { curWin = w; dFloor = bal * 0.97; }

      if (nextExTs <= nextOpen) {
        const ex = exits.splice(nextExIdx, 1)[0];
        const idx = openPos.indexOf(ex.pos);
        if (idx >= 0) openPos.splice(idx, 1);
        bal += ex.pnl;
        if (bal <= dFloor) { blownD++; done = true; break; }
        if (bal <= sFloor) { blownS++; done = true; break; }
        if (mode === "eval" && bal >= tgt) { pass++; pDays.push(Math.max(1, Math.round((evTs - baseStart) / 86400_000))); done = true; break; }
      } else {
        const op = rawOpens[oi++], tr = op.tr;
        const nightId = Math.floor((op.ts - 12 * 3600_000) / 86400_000);
        if (!nightState.has(nightId)) nightState.set(nightId, { metal: 0, stock: 0, crypto: 0, wild: false, cnt: 0 });
        const ns = nightState.get(nightId);
        const sRoom = Math.max(0, bal - sFloor), dRoom = Math.max(0, bal - dFloor);
        if (ns.cnt >= 4) continue;
        if (ns[tr.cat] === 0) {} else if (sRoom >= wildThresh && !ns.wild) {} else continue;

        const gMult = forceUniformGrade ? 1.0 : tr.gradeMult;
        let bud;
        if (useV32) {
          bud = calcV32TradeBudget(bal, acctSize, dRoom, sRoom, openPos, gMult);
        } else {
          const comm = openPos.reduce((a, p) => a + p.bud, 0);
          const maxSafe = Math.min(Math.max(0, dRoom - comm) / 2, Math.max(0, sRoom - comm) / 4);
          bud = Math.min(bal * fixedPct * gMult, maxSafe);
        }
        const maxNot = Math.min(bal * (MAX_LEV[tr.sym] || 5), MAX_NOTIONAL[tr.sym] || (tr.isCrypto ? 250000 : 100000));
        const reqNot = bud / Math.max(0.0005, tr.riskPctPx);
        if (reqNot > maxNot) { bud *= (maxNot / reqNot); clipCnt++; }
        if (bud < 5 * (acctSize / 10000)) continue;

        ns.cnt++;
        if (ns[tr.cat] === 0) ns[tr.cat]++; else { ns.wild = true; ns[tr.cat]++; }
        totTr++;
        const flipped = tr.netR > 0 && flipProb > 0 && rand() < flipProb;
        let effR = flipped ? -1.044 : (tr.netR > 0 ? tr.netR * (1 - winDecay) : tr.netR);
        if (tr.status === "LOSS" && rand() < 0.30) effR -= rand() * 0.16;
        const pos = { bud };
        openPos.push(pos);
        exits.push({ ts: op.ts + tr.holdMs, pnl: bud * effR, pos });
      }
    }
    if (!done) stalled++;
    endBals.push(bal);
  }
  pDays.sort((a, b) => a - b);
  endBals.sort((a, b) => a - b);
  return {
    trades: taken.length,
    effWrPct: (100 * targetWr).toFixed(1),
    passPct: (100 * pass / trials).toFixed(2),
    nonPassPct: (100 * (trials - pass) / trials).toFixed(2),
    dailyBlownPct: (100 * blownD / trials).toFixed(2),
    staticBlownPct: (100 * blownS / trials).toFixed(2),
    stalledPct: (100 * stalled / trials).toFixed(2),
    medDays: pDays[Math.floor(pDays.length * 0.5)] || 0,
    notionalClipPct: (100 * clipCnt / Math.max(1, totTr)).toFixed(2),
    p25Bal: Math.round(endBals[Math.floor(endBals.length * 0.25)]),
    medBal: Math.round(endBals[Math.floor(endBals.length * 0.50)]),
    p75Bal: Math.round(endBals[Math.floor(endBals.length * 0.75)]),
  };
}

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
  const oosTaken = buildRotatedStream(oosSigs, pool, { coreMetals, coreStocks, blockSameSym: true, minDateKey: testStartDk, maxDateKey: testEndDk });
  return { trainScores, coreMetals: [...coreMetals], coreStocks: [...coreStocks], taken: oosTaken };
}

function main() {
  const bars2026 = loadMarketBarsMap("audit_47mkt_15m_candles.json");
  const sigs34 = buildSignals(bars2026, KEPT_34, { tuned: true, entryMode: "close" });
  const v32Stream = buildRotatedStream(sigs34, KEPT_34, { blockSameSym: true });

  console.log("=== SECTION 0: v32 SMART GRADING & SLOT ATTRIBUTION (FLAT WEIGHTS + SHIELD) ===");
  console.log("v32 Full 2026 Pool Summary:", JSON.stringify(summarizeStream(v32Stream)));
  for (const ag of [3, 2, 1, 0]) {
    const sub = v32Stream.filter((t) => !t.isCrypto && t.isPrime && t.emaAgree === ag);
    console.log(`  Taken Non-Crypto Prime <=19:00 EMA ${ag}/3:`, JSON.stringify(summarizeStream(sub)));
  }
  console.log("  Taken Non-Crypto Late INTC:             ", JSON.stringify(summarizeStream(v32Stream.filter((t) => t.sym === "INTC" && !t.isPrime))));
  console.log("  Taken Non-Crypto Late Metals/Other Stk: ", JSON.stringify(summarizeStream(v32Stream.filter((t) => !t.isCrypto && t.sym !== "INTC" && !t.isPrime))));
  console.log("  Taken Crypto (3/3 EMA50):               ", JSON.stringify(summarizeStream(v32Stream.filter((t) => t.isCrypto))));
  printSlotAttribution(v32Stream, "2026 Slot #1..#4 Breakdown");

  console.log("\n=== SECTION 1: BLIND OOS & NEUTRAL OOS (Jun-Dec & Aug-Dec 2026) ===");
  const PRESETS = [
    { id: "std_stock", minStopAtr: 0.0, waitCandles: 0, stopCandle: "closer_1700_c1_min06", stopBufferAtr: 0.05, useStretch: true, cut: 11 },
    { id: "runner_1700", minStopAtr: 0.0, waitCandles: 0, stopCandle: "1700_c1_min06", stopBufferAtr: 0.0, useStretch: true, cut: null },
    { id: "metal_11am", minStopAtr: 1.2, waitCandles: 1, stopCandle: "closer_1700_c1", stopBufferAtr: 0.0, useStretch: true, cut: 11 },
    { id: "metal_48h", minStopAtr: 1.2, waitCandles: 1, stopCandle: "further_1715_c1", stopBufferAtr: 0.0, useStretch: true, cut: null },
  ];
  const NEUTRAL_MENU = [{ id: "neutral_1700", minStopAtr: 0.0, waitCandles: 0, stopCandle: "1700", stopBufferAtr: 0.0, useStretch: false, cut: 11 }];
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
  const preBySym = buildPreMap(PRESETS), preNeutral = buildPreMap(NEUTRAL_MENU);
  const splitOos = fitAndRunBlindOosWindow(bars2026, preBySym, 20260731, 20260801, 20261223);
  const rollWindows = [[20260531,20260601,20260630],[20260630,20260701,20260731],[20260731,20260801,20260831],[20260831,20260901,20260930],[20260930,20261001,20261031],[20261031,20261101,20261130],[20261130,20261201,20261223]];
  const rollMonthlyTaken = [], rollNeutralTaken = [];
  for (const [trEnd, mStart, mEnd] of rollWindows) {
    rollMonthlyTaken.push(...fitAndRunBlindOosWindow(bars2026, preBySym, trEnd, mStart, mEnd).taken);
    rollNeutralTaken.push(...fitAndRunBlindOosWindow(bars2026, preNeutral, trEnd, mStart, mEnd).taken);
  }
  const splitNeutralOos = fitAndRunBlindOosWindow(bars2026, preNeutral, 20260731, 20260801, 20261223);
  console.log("1A. Split OOS Blind (Aug-Dec):   ", JSON.stringify(summarizeStream(splitOos.taken)));
  console.log("1B. Rolling Blind (Jun-Dec):     ", JSON.stringify(summarizeStream(rollMonthlyTaken)));
  console.log("1C. Neutral Split (Aug-Dec):     ", JSON.stringify(summarizeStream(splitNeutralOos.taken)));
  console.log("1C. Neutral Rolling (Jun-Dec):   ", JSON.stringify(summarizeStream(rollNeutralTaken)));

  console.log("\n=== SECTION 2: STAGGERED IN-SAMPLE REPLAY (92 OVERLAPPING STARTS, FLOATING-DD CHECKED) ===");
  console.log("Conservative 0.45% Flat Replay:  ", JSON.stringify(runStaggeredInSampleReplay(v32Stream, { useV32: false, fixedPct: 0.0045 })));
  console.log("v32 Flat+Shield (AutoTier+44%):  ", JSON.stringify(runStaggeredInSampleReplay(v32Stream, { useV32: true })));

  console.log("\n=== SECTION 3 & 4A/4B: TRUE-UTC 5,000-TRIAL MONTE CARLO ($10k -> $11k, 48h OVERLAP + STOP SLIPPAGE) ===");
  const trials = 5000;
  console.log("0.45% Conservative (0% / -20%):  ", JSON.stringify(runTrueUtcMc(v32Stream, { trials, useV32: false, fixedPct: 0.0045, winDecay: 0 })), "|", JSON.stringify(runTrueUtcMc(v32Stream, { trials, useV32: false, fixedPct: 0.0045, winDecay: 0.20 })));
  console.log("v30 0.75% Flat     (0% / -20%):  ", JSON.stringify(runTrueUtcMc(v32Stream, { trials, useV32: false, fixedPct: 0.0075, winDecay: 0 })), "|", JSON.stringify(runTrueUtcMc(v32Stream, { trials, useV32: false, fixedPct: 0.0075, winDecay: 0.20 })));
  const b32 = runTrueUtcMc(v32Stream, { trials, useV32: true, winDecay: 0 });
  const d20 = runTrueUtcMc(v32Stream, { trials, useV32: true, winDecay: 0.20 });
  const d30 = runTrueUtcMc(v32Stream, { trials, useV32: true, winDecay: 0.30 });
  const wr4 = runTrueUtcMc(v32Stream, { trials, useV32: true, wrDropPts: 4 });
  const k100 = runTrueUtcMc(v32Stream, { trials, acctSize: 100000, useV32: true });
  const oos1b = runTrueUtcMc(rollMonthlyTaken, { trials, useV32: true, startIso: "2026-06-01", endIso: "2026-12-23" });
  const oos1b20 = runTrueUtcMc(rollMonthlyTaken, { trials, useV32: true, winDecay: 0.20, startIso: "2026-06-01", endIso: "2026-12-23" });
  const oos1cS = runTrueUtcMc(splitNeutralOos.taken, { trials, useV32: true, startIso: "2026-08-01", endIso: "2026-12-23" });
  console.log("v32 Flat+Shield Baseline (0%):   ", JSON.stringify(b32));
  console.log("v32 Flat+Shield (-20% Winners):  ", JSON.stringify(d20));
  console.log("v32 Flat+Shield (-30% Winners):  ", JSON.stringify(d30));
  console.log(`v32 Flat+Shield (-4pt WR->${wr4.effWrPct}%): `, JSON.stringify(wr4));
  console.log("v32 Flat+Shield $100k Classic:   ", JSON.stringify(k100));
  console.log("v32 Strict OOS 1B Rolling (0%):  ", JSON.stringify(oos1b));
  console.log("v32 Strict OOS 1B Roll (-20%):   ", JSON.stringify(oos1b20));
  console.log("v32 Strict OOS 1C Neutral Split: ", JSON.stringify(oos1cS));

  console.log("\n=== SECTION 4C: 6-MONTH FUNDED COMPOUNDING (5,000 TRIALS, 180 DAYS, $10k START) & 0-FOR-4 DAILY SHIELD ===");
  const f045 = runTrueUtcMc(v32Stream, { trials, mode: "funded", maxDays: 180, useV32: false, fixedPct: 0.0045 });
  const f32_0 = runTrueUtcMc(v32Stream, { trials, mode: "funded", maxDays: 180, useV32: true, winDecay: 0 });
  const f32_20 = runTrueUtcMc(v32Stream, { trials, mode: "funded", maxDays: 180, useV32: true, winDecay: 0.20 });
  console.log("0.45% Conservative 6-Mo Funded:  ", JSON.stringify({ dailyBlownPct: f045.dailyBlownPct, staticBlownPct: f045.staticBlownPct, p25Bal: f045.p25Bal, medBal: f045.medBal, p75Bal: f045.p75Bal }));
  console.log("v32 Flat+Shield 6-Mo Funded (0%):", JSON.stringify({ dailyBlownPct: f32_0.dailyBlownPct, staticBlownPct: f32_0.staticBlownPct, p25Bal: f32_0.p25Bal, medBal: f32_0.medBal, p75Bal: f32_0.p75Bal }));
  console.log("v32 Flat+Shield 6-Mo (-20%):     ", JSON.stringify({ dailyBlownPct: f32_20.dailyBlownPct, staticBlownPct: f32_20.staticBlownPct, p25Bal: f32_20.p25Bal, medBal: f32_20.medBal, p75Bal: f32_20.p75Bal }));

  console.log("\nExact Worst-Case 0-for-4 All-A+ (1.50x) Nightly Loss w/ Flat Slot Weights + Shield ($10k Start Account):");
  for (const bal of [9500, 9800, 10000, 10250, 12500, 15000, 17500, 20000, 25000]) {
    const dailyLim = bal * 0.03, base = calcAutoTierBaseRisk(bal, 10000);
    const openPos = [], slots = [];
    for (let k = 0; k < 4; k++) {
      const r = Number(calcV32TradeBudget(bal, 10000, dailyLim, Math.max(0, bal - 9400), openPos, 1.5).toFixed(2));
      slots.push(r);
      openPos.push({ bud: r });
    }
    const tot = slots.reduce((a, b) => a + b, 0);
    const totShock = tot * 1.16;
    console.log(`  Bal $${String(bal).padStart(6)} | Base $${base.toFixed(0).padStart(3)} | 3% Daily $${dailyLim.toFixed(0).padStart(3)} | 4xA+: [${slots.map((x) => "$" + x.toFixed(2)).join(", ")}] = $${tot.toFixed(2)} (${(100 * tot / dailyLim).toFixed(1)}% nom | w/16% shock $${totShock.toFixed(2)} = ${(100 * totShock / dailyLim).toFixed(1)}%)`);
  }

  console.log("\nMixed-Grade 0-for-4 Nights at $10,000 ($300 Daily Limit, Flat Slot Weights + Daily Shield):");
  for (const [seqLbl, mults] of [
    ["4 x A+ [1.5, 1.5, 1.5, 1.5]", [1.5, 1.5, 1.5, 1.5]],
    ["4 x A  [1.0, 1.0, 1.0, 1.0]", [1.0, 1.0, 1.0, 1.0]],
    ["C -> A+ -> A -> B [0.5, 1.5, 1.0, 0.8]", [0.5, 1.5, 1.0, 0.8]],
    ["B -> A+ -> A+ -> A [0.8, 1.5, 1.5, 1.0]", [0.8, 1.5, 1.5, 1.0]],
  ]) {
    const openPos = [], slots = [];
    for (let k = 0; k < 4; k++) {
      const r = Number(calcV32TradeBudget(10000, 10000, 300, 600, openPos, mults[k]).toFixed(2));
      slots.push(r);
      openPos.push({ bud: r });
    }
    const tot = slots.reduce((a, b) => a + b, 0);
    console.log(`  ${seqLbl.padEnd(40)} | [${slots.map((x) => "$" + x.toFixed(2)).join(", ")}] = $${tot.toFixed(2)} (w/16% shock: $${(tot * 1.16).toFixed(2)} vs $300)`);
  }

  const bars3yr = loadMarketBarsMap("audit_36mkt_3yr_15m_candles.json");
  if (bars3yr) {
    console.log("\n=== SECTION 5: FULL 3-YEAR (2024-2026) AUDIT STREAM & SLOT ATTRIBUTION ===");
    const sigs3yr = buildSignals(bars3yr, KEPT_34, { tuned: true, entryMode: "close" });
    const stream3yr = buildRotatedStream(sigs3yr, KEPT_34, { blockSameSym: true, minDateKey: 20240101 });
    for (const yr of [2024, 2025, 2026, "ALL_3YR"]) {
      const sub = yr === "ALL_3YR" ? stream3yr : stream3yr.filter((x) => Math.floor(x.dateKey / 10000) === yr);
      console.log(`  Year ${String(yr).padEnd(8)}:`, JSON.stringify(summarizeStream(sub)));
    }
    printSlotAttribution(stream3yr.filter((x) => x.dateKey < 20260101), "2024-2025 Slot #1..#4 Breakdown");
  }
}

main();
