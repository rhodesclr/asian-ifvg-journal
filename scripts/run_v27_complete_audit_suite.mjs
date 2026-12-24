import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Engine from "../engine.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const radarRaw = fs.readFileSync(path.join(ROOT, "data", "heater_radar.js"), "utf8");
const radarObj = JSON.parse(radarRaw.replace(/^window\.HEATER_RADAR_DATA\s*=\s*/, "").replace(/;\s*$/, ""));

const ALL_47 = radarObj.markets.map((m) => m.sym);
const CRYPTO_SET = new Set(radarObj.markets.filter((m) => m.group === "crypto").map((m) => m.sym));
const KEPT_36 = ["SILVER", "GOLD", "INTC", "CRWV", "NBIS", "GOOGL", "SNDK", "MU", "SKHY", "TSLA", "NVDA", ...CRYPTO_SET];
const CORE_SET = new Set(["SILVER", "INTC", "CRWV"]);
const MAX_NOTIONAL = { SILVER: 200000, GOLD: 500000, ETH: 500000, BTC: 500000 };
const MAX_LEV = { INTC: 10, GOOGL: 10, TSLA: 10, NVDA: 10, ETH: 20, BTC: 20, SOL: 20 };
const HALF_SPREAD = {
  SILVER: 0.00003, GOLD: 0.00002, INTC: 0.00009, NVDA: 0.00005, GOOGL: 0.00008,
  TSLA: 0.00008, MU: 0.00010, SNDK: 0.00018, SKHY: 0.00018, CRWV: 0.00024, NBIS: 0.00020,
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

function buildSignals(barsMap, universe, { tuned = true, entryMode = "close", jitterSeed = 9876543, withEmaMeta = false } = {}) {
  let jRng = jitterSeed;
  const jRand = () => { jRng = (jRng * 1664525 + 1013904223) >>> 0; return jRng / 4294967296; };
  const sigsBySym = new Map();

  for (const sym of universe) {
    const b15 = barsMap.get(sym);
    if (!b15?.length) { sigsBySym.set(sym, []); continue; }
    const isCr = CRYPTO_SET.has(sym), isG = sym === "GOLD", isS = sym === "SILVER";
    const cat = (isS || isG || sym === "COPPER" || sym === "CL" || sym === "PLATINUM" || sym === "BRENTOIL" || sym === "NATGAS")
      ? (sym === "GOLD" || sym === "SILVER" ? "metal" : "metal")
      : (isCr ? "crypto" : "stock");
    const cut = tuned ? ((sym === "INTC" || isG) ? null : 11) : 6;
    const sideFee = isCr ? 0.0004 : 0.0002;
    const h1 = aggHtf(b15, 60), h4 = aggHtf(b15, 240);
    const e15 = withEmaMeta ? Engine.computeEmaSeries(b15.map((b) => b.c), 50) : null;
    const e1h = withEmaMeta ? Engine.mapHtfEmaTo15m(b15, h1, 60, 50) : null;
    const e4h = withEmaMeta ? Engine.mapHtfEmaTo15m(b15, h4, 240, 50) : null;

    const sim = Engine.runAsianFvgSimulation(b15, h1, h4, tuned ? {
      marketKey: sym, isCrypto: isCr, tpR: 2.0, minGapAtr: 0.30, maxStopAtr: 4.0,
      minStopAtr: (isS || isG) ? 1.2 : 0.0, waitCandles: (isS || isG) ? 1 : 0,
      stopCandle: isG ? "further_1715_c1" : (isS ? "closer_1700_c1" : (sym === "INTC" ? "1700_c1_min06" : "closer_1700_c1_min06")),
      stopBufferAtr: (cat === "stock" && sym !== "INTC") ? 0.05 : 0.0, round2Decimals: true,
      useTightStretch: sym !== "CRWV", morningCutoffHour: cut, feeRatePerSide: sideFee, swapRatePer4h: 0.000055,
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
      } else if (entryMode === "humanJitter") {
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

      const gInfo = Engine.gradeAsianFvgSignal(s.timePt, null, s.emaAgree, isCr ? "CRYPTO" : sym);
      arr.push({
        sym, cat, isCrypto: isCr, dateKey: s.dateKey, barIdx: s.barIdx, t: openTs, exitTs: ev.exitTs,
        holdMs: Math.max(15 * 60_000, ev.exitTs - openTs), status: ev.status, dir, ent, sl, tp, risk,
        tpR: (dir * (tp - ent)) / risk, cut, hsp, sideFee, emaAgree: s.emaAgree,
        gradeMult: tuned ? gInfo.riskMult : 1.0, riskPctPx: risk / ent, feeR: ev.feeR, netR: ev.netR,
        unalignedTf, unalignedPrice, unalignedDistR,
      });
    }
    sigsBySym.set(sym, arr);
  }
  return sigsBySym;
}

function buildRotatedStream(sigsBySym, universe, {
  gateMode = "v27", singleMetal = true, requireRollingPositive = false, minDateKey = 20260101,
} = {}) {
  const all = universe.flatMap((s) => sigsBySym.get(s) || []).sort((a, b) => a.t - b.t);
  const closed = new Map(universe.map((s) => [s, []]));
  const pend = [], openMetals = [], taken = [], byNight = new Map();

  for (const sig of all) {
    for (let k = pend.length - 1; k >= 0; k--) {
      if (pend[k].exitTs <= sig.t) { closed.get(pend[k].sym).push(pend[k]); pend.splice(k, 1); }
    }
    for (let k = openMetals.length - 1; k >= 0; k--) {
      if (openMetals[k].exitTs <= sig.t) openMetals.splice(k, 1);
    }
    pend.push(sig);
    if (sig.dateKey < minDateKey) continue;
    const md = sig.dateKey % 10000;
    if (md >= 1224 || md <= 102) continue;

    let ch = 0;
    for (const cs of CORE_SET) {
      const h = closed.get(cs) || [];
      if (!h.length) continue;
      const l10 = h.slice(-10).reduce((a, x) => a + x.netR, 0), l5 = h.slice(-5).reduce((a, x) => a + x.netR, 0);
      let ls = 0;
      for (let z = h.length - 1; z >= 0; z--) { if (h[z].netR <= 0) ls++; else break; }
      if (l10 >= 0 && l5 > -2.5 && ls < 4) ch++;
    }

    const ranked = [];
    let cDir = 0;
    for (const sym of universe) {
      const h = closed.get(sym) || [];
      if (!h.length) continue;
      if (requireRollingPositive && !CRYPTO_SET.has(sym) && !CORE_SET.has(sym)) {
        const pastAvg = h.reduce((a, x) => a + x.netR, 0) / h.length;
        if (h.length < 15 || pastAvg < 0.05) continue;
      }
      const l10 = h.slice(-10).reduce((a, x) => a + x.netR, 0);
      const l5 = h.slice(-5).reduce((a, x) => a + x.netR, 0);
      let ls = 0;
      for (let z = h.length - 1; z >= 0; z--) { if (h[z].netR <= 0) ls++; else break; }
      if (CRYPTO_SET.has(sym)) {
        const lg = h.slice(-10).filter((x) => x.dir > 0).reduce((a, x) => a + x.netR, 0);
        const sh = h.slice(-10).filter((x) => x.dir < 0).reduce((a, x) => a + x.netR, 0);
        const dd = (h.length >= 10 && lg >= 5 && lg >= sh) ? 1 : ((h.length >= 10 && sh >= 5) ? -1 : 0);
        const dr = dd === 1 ? lg : (dd === -1 ? sh : 0);
        if (sym === sig.sym) cDir = dd;
        if (dd !== 0 && dr <= 8.5 && l10 >= 0 && l5 > -2.5 && ls < 3) ranked.push({ sym, score: dr });
      } else {
        const isCo = CORE_SET.has(sym);
        const cold = l10 <= -4 || ls >= 5;
        const cool = !cold && (l5 <= -2.5 || l10 < 0 || ls >= 3);
        const heat = !cold && !cool && l10 >= 4;
        const backupOk = gateMode === "ch_lt_4" ? (ch < 4) : (gateMode === "ch_lt_3" ? (ch < 3) : false);
        if (!cold && !cool && (isCo || heat || backupOk)) ranked.push({ sym, score: l10 + (isCo ? 1.5 : 0) });
      }
    }
    ranked.sort((a, b) => b.score - a.score);
    const rk = ranked.slice(0, 4).findIndex((x) => x.sym === sig.sym);
    if (rk < 0) continue;
    if (sig.isCrypto && !(sig.dir === cDir && sig.emaAgree === 3)) continue;

    if (!byNight.has(sig.dateKey)) byNight.set(sig.dateKey, { metal: 0, stock: 0, crypto: 0, wild: false, cnt: 0 });
    const st = byNight.get(sig.dateKey);
    if (st.cnt >= 4) continue;
    if (singleMetal && sig.cat === "metal" && (st.metal >= 1 || openMetals.some((m) => m.sym !== sig.sym))) continue;
    if (st[sig.cat] === 0) st[sig.cat]++;
    else if (!st.wild && (!singleMetal || sig.cat !== "metal")) { st.wild = true; st[sig.cat]++; }
    else continue;
    st.cnt++;
    if (sig.cat === "metal") openMetals.push(sig);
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

function runChronologicalWalk(taken, baseRiskPct, enforceWildcardCushion = true) {
  const winId = (ts) => Math.floor((ts - 30 * 60_000) / 86400_000);
  const starts = [];
  for (let ts = Date.parse("2026-01-15T00:00:00Z"); ts <= Date.parse("2026-10-15T00:00:00Z"); ts += 3 * 86400_000) starts.push(ts);
  let pass = 0, blownD = 0, blownS = 0, openEnd = 0;
  const daysToPass = [];

  for (const sTs of starts) {
    let bal = 10000, curWin = winId(sTs), dFloor = 9700, done = false;
    const openPos = [], nightState = new Map();
    const queue = taken.filter((tr) => tr.t >= sTs).map((tr) => ({ ts: tr.t, kind: "OPEN", tr })).sort((a, b) => a.ts - b.ts);
    while (queue.length && !done) {
      queue.sort((a, b) => a.ts - b.ts);
      const ev = queue.shift();
      const w = winId(ev.ts);
      if (w > curWin) { curWin = w; dFloor = bal * 0.97; }
      if (ev.kind === "EXIT") {
        const idx = openPos.indexOf(ev.pos);
        if (idx >= 0) openPos.splice(idx, 1);
        bal += ev.pnl;
        if (bal <= dFloor) { blownD++; done = true; break; }
        if (bal <= 9400) { blownS++; done = true; break; }
        if (bal >= 11000) { pass++; daysToPass.push(Math.round((ev.ts - sTs) / 86400_000)); done = true; break; }
      } else {
        const tr = ev.tr;
        if (enforceWildcardCushion) {
          if (!nightState.has(tr.dateKey)) nightState.set(tr.dateKey, { metal: 0, stock: 0, crypto: 0, wild: false });
          const ns = nightState.get(tr.dateKey);
          if (ns[tr.cat] === 0) ns[tr.cat]++;
          else if ((bal - 9400) >= 150 && !ns.wild && tr.cat !== "metal") { ns.wild = true; ns[tr.cat]++; }
          else continue;
        }
        const comm = openPos.reduce((a, p) => a + p.bud, 0);
        const maxSafe = Math.min(Math.max(0, (bal - dFloor) - comm) / 2, Math.max(0, (bal - 9400) - comm) / 4);
        const bud = Math.min(bal * baseRiskPct * tr.gradeMult, maxSafe);
        if (bud < 5) continue;
        const priceRisk = bud / (1 + Math.max(0.02, tr.feeR));
        const pos = { bud };
        openPos.push(pos);
        queue.push({ ts: tr.exitTs, kind: "EXIT", pos, pnl: priceRisk * tr.netR });
      }
    }
    if (!done) openEnd++;
  }
  daysToPass.sort((a, b) => a - b);
  return {
    ...summarizeStream(taken),
    starts: starts.length, pass, blownD, blownS, openEnd,
    medDays: daysToPass[Math.floor(daysToPass.length * 0.5)] || 0,
  };
}

function runBootstrapMc(taken, acctSize = 10000, baseRiskPct = 0.0075, winHaircut = 1.0) {
  const byIso = new Map();
  for (const tr of taken) {
    const s = String(tr.dateKey), iso = `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
    if (!byIso.has(iso)) byIso.set(iso, []);
    byIso.get(iso).push(tr);
  }
  const days = [];
  for (let ts = Date.parse("2026-01-15T00:00:00Z"); ts <= Date.parse("2026-12-23T00:00:00Z"); ts += 86400_000) {
    days.push(byIso.get(new Date(ts).toISOString().slice(0, 10)) || []);
  }
  const weeks = [];
  for (let i = 0; i + 7 <= days.length; i += 7) weeks.push(days.slice(i, i + 7));

  let rng = 24681357;
  const rand = () => { rng = (rng * 1664525 + 1013904223) >>> 0; return rng / 4294967296; };
  let pass = 0, blown = 0, dailyBlown = 0, alive = 0, notionalClip = 0, totalTrades = 0;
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
          if (tr.cat === "metal" && cnt.metal >= 1) continue;
          if (cnt[tr.cat] === 0) {} else if (sRoom >= wildThresh && !wild && tr.cat !== "metal") wild = true; else continue;
          const maxSafe = Math.min(Math.max(0, dRoom - comm) / 2, Math.max(0, sRoom - comm) / 4);
          let bud = Math.min(bal * baseRiskPct * tr.gradeMult, maxSafe);
          const maxNot = Math.min(bal * (MAX_LEV[tr.sym] || 5), MAX_NOTIONAL[tr.sym] || (tr.isCrypto ? 250000 : 100000));
          const maxRiskByNot = maxNot * (tr.riskPctPx + tr.riskPctPx * Math.max(0.02, tr.feeR));
          if (bud > maxRiskByNot) { bud = maxRiskByNot; notionalClip++; }
          if (bud < 5 * (acctSize / 10000)) continue;
          cnt[tr.cat]++;
          totalTrades++;
          comm += bud;
          const slip = tr.netR < 0 ? -(rand() * 0.18) : 0;
          const adjR = tr.netR > 0 ? tr.netR * winHaircut : tr.netR;
          bal += (bud / (1 + Math.max(0.02, tr.feeR))) * (adjR + slip);
          if (bal <= dFloor) { blown++; dailyBlown++; done = true; break; }
          if (bal <= sFloor) { blown++; done = true; break; }
          if (bal >= tgt) { pass++; pDays.push(cal); done = true; break; }
        }
      }
    }
    if (!done) alive++;
  }
  pDays.sort((a, b) => a - b);
  return {
    passPct: (100 * pass / 10000).toFixed(2),
    blownPct: (100 * blown / 10000).toFixed(2),
    dailyPct: (100 * dailyBlown / 10000).toFixed(2),
    alivePct: (100 * alive / 10000).toFixed(2),
    medDays: pDays[Math.floor(pDays.length * 0.5)] || 0,
    notionalClipPct: (100 * notionalClip / Math.max(1, totalTrades)).toFixed(2),
  };
}

// Section 3: Dynamic-Heater + True 00:30 UTC Exit-Offset Bootstrap
function runDynamicExitOffsetBootstrap(sigsBySym, baseRiskPct = 0.0075, winHaircut = 1.0, nTrials = 5000) {
  const symIdxMap = new Map(KEPT_36.map((s, idx) => [s, idx]));
  const isCryptoArr = KEPT_36.map((s) => CRYPTO_SET.has(s));
  const isCoreArr = KEPT_36.map((s) => CORE_SET.has(s));
  const catCodeArr = KEPT_36.map((s) => (s === "SILVER" || s === "GOLD") ? 0 : (CRYPTO_SET.has(s) ? 1 : 2));

  // Pre-seed initial Heater ring history from signals closing strictly before 2026-01-15T00:00:00Z
  const seedCutoff = Date.parse("2026-01-15T00:00:00Z");
  const initHist = KEPT_36.map(() => []);
  const byIso = new Map();
  for (const sym of KEPT_36) {
    for (const s of (sigsBySym.get(sym) || [])) {
      const mIdx = symIdxMap.get(sym);
      const vpOpen = Engine.vancouverParts(s.t - 15 * 60_000);
      const relOpenMs = ((vpOpen.hour * 60 + vpOpen.minute) + 15) * 60_000;
      const rec = {
        mIdx, cat: catCodeArr[mIdx], isCr: isCryptoArr[mIdx], sym, dir: s.dir, emaAgree: s.emaAgree,
        gradeMult: s.gradeMult, feeR: s.feeR, netR: s.netR, relOpenMs, holdMs: s.holdMs,
      };
      if (s.exitTs <= seedCutoff) {
        initHist[mIdx].push(rec);
      } else if (s.t >= seedCutoff) {
        const dk = String(s.dateKey), iso = `${dk.slice(0, 4)}-${dk.slice(4, 6)}-${dk.slice(6, 8)}`;
        const md = s.dateKey % 10000;
        if (md < 1224 && md > 102) {
          if (!byIso.has(iso)) byIso.set(iso, []);
          byIso.get(iso).push(rec);
        }
      }
    }
  }
  const days = [];
  for (let ts = seedCutoff; ts <= Date.parse("2026-12-23T00:00:00Z"); ts += 86400_000) {
    const arr = (byIso.get(new Date(ts).toISOString().slice(0, 10)) || []).sort((a, b) => a.relOpenMs - b.relOpenMs);
    days.push(arr);
  }
  const weeks = [];
  for (let i = 0; i + 7 <= days.length; i += 7) weeks.push(days.slice(i, i + 7));

  let rng = 13572468;
  const rand = () => { rng = (rng * 1664525 + 1013904223) >>> 0; return rng / 4294967296; };
  const winId = (ts) => Math.floor((ts - 30 * 60_000) / 86400_000);

  let pass = 0, blownD = 0, blownS = 0, alive = 0;
  const pDays = [];

  for (let t = 0; t < nTrials; t++) {
    // Clone pre-Jan-15 closed heater ring buffer (last 20 closed signals per market)
    const hist = initHist.map((h) => h.slice(-20).map((x) => ({ netR: x.netR, dir: x.dir })));
    const bgPend = []; // background signals settling into Heater history at real exitTs
    const openPos = []; // live positions settling equity at real exitTs
    let bal = 10000, dFloor = 9700, curWin = 0, done = false;
    const baseEpoch = Date.UTC(2026, 0, 15, 0, 0, 0); // 2026-01-15 00:00 UTC (date-only base; Vancouver 17:00 = +1d 00:00 or +1d 01:00 UTC)
    let cal = 0;

    while (cal < 365 && !done) {
      const w = weeks[Math.floor(rand() * weeks.length)];
      for (const dSigs of w) {
        if (cal >= 365 || done) break;
        const dayMidnightUtc = baseEpoch + cal * 86400_000;
        cal++;
        const dayNightCheck = dayMidnightUtc + 20 * 3600_000;
        // Advance equity exits up to day start
        const cnt = [0, 0, 0];
        let wild = false;
        const openMetals = [];
        for (let k = openPos.length - 1; k >= 0; k--) {
          if (openPos[k].cat === 0 && openPos[k].exitTs > dayMidnightUtc) openMetals.push(openPos[k].mIdx);
        }

        // Process today's raw signals in exact intra-session sequence
        for (let si = 0; si < dSigs.length; si++) {
          const sig = dSigs[si];
          const sigTs = dayMidnightUtc + sig.relOpenMs;

          // Flush equity exits due before sigTs in chronological order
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

          // Flush background heater signals closed <= sigTs
          for (let k = bgPend.length - 1; k >= 0; k--) {
            if (bgPend[k].exitTs <= sigTs) {
              const bp = bgPend.splice(k, 1)[0];
              const arr = hist[bp.mIdx];
              arr.push({ netR: bp.netR, dir: bp.dir });
              if (arr.length > 20) arr.shift();
            }
          }
          bgPend.push({ mIdx: sig.mIdx, exitTs: sigTs + sig.holdMs, netR: sig.netR, dir: sig.dir });

          // Dynamically score all 36 markets from live resampled hist[m]!
          const ranked = [];
          let sigCryptoDir = 0;
          for (let m = 0; m < 36; m++) {
            const h = hist[m];
            const n = h.length;
            if (!n) continue;
            let l10 = 0, l5 = 0, ls = 0, lg = 0, sh = 0;
            const s10 = Math.max(0, n - 10), s5 = Math.max(0, n - 5);
            for (let z = s10; z < n; z++) {
              const r = h[z].netR;
              l10 += r;
              if (h[z].dir > 0) lg += r; else sh += r;
            }
            for (let z = s5; z < n; z++) l5 += h[z].netR;
            for (let z = n - 1; z >= 0; z--) { if (h[z].netR <= 0) ls++; else break; }

            if (isCryptoArr[m]) {
              const dd = (n >= 10 && lg >= 5 && lg >= sh) ? 1 : ((n >= 10 && sh >= 5) ? -1 : 0);
              const dr = dd === 1 ? lg : (dd === -1 ? sh : 0);
              if (m === sig.mIdx) sigCryptoDir = dd;
              if (dd !== 0 && dr <= 8.5 && l10 >= 0 && l5 > -2.5 && ls < 3) ranked.push({ m, score: dr });
            } else {
              const isCo = isCoreArr[m];
              const cold = l10 <= -4 || ls >= 5;
              const cool = !cold && (l5 <= -2.5 || l10 < 0 || ls >= 3);
              const heat = !cold && !cool && l10 >= 4;
              if (!cold && !cool && (isCo || heat)) ranked.push({ m, score: l10 + (isCo ? 1.5 : 0) });
            }
          }
          ranked.sort((a, b) => b.score - a.score);
          let inTop4 = false;
          for (let r = 0; r < Math.min(4, ranked.length); r++) {
            if (ranked[r].m === sig.mIdx) { inTop4 = true; break; }
          }
          if (!inTop4) continue;
          if (sig.isCr && !(sig.dir === sigCryptoDir && sig.emaAgree === 3)) continue;

          // 3+1 + Single-Metal Nightly Gate + Dynamic $150 DD-Cushion
          if (cnt[0] + cnt[1] + cnt[2] >= 4) continue;
          if (sig.cat === 0 && (cnt[0] >= 1 || openPos.some((p) => p.cat === 0 && p.mIdx !== sig.mIdx))) continue;
          const sRoom = bal - 9400;
          if (cnt[sig.cat] === 0) cnt[sig.cat]++;
          else if (sRoom >= 150 && !wild && sig.cat !== 0) { wild = true; cnt[sig.cat]++; }
          else continue;

          const comm = openPos.reduce((a, p) => a + p.bud, 0);
          const dRoom = bal - dFloor;
          const maxSafe = Math.min(Math.max(0, dRoom - comm) / 2, Math.max(0, sRoom - comm) / 4);
          const bud = Math.min(bal * baseRiskPct * sig.gradeMult, maxSafe);
          if (bud < 5) continue;

          const slip = sig.netR < 0 ? -(rand() * 0.18) : 0;
          const adjR = sig.netR > 0 ? sig.netR * winHaircut : sig.netR;
          const pnl = (bud / (1 + Math.max(0.02, sig.feeR))) * (adjR + slip);
          openPos.push({ mIdx: sig.mIdx, cat: sig.cat, bud, pnl, exitTs: sigTs + sig.holdMs });
        }

        // Flush exits before dayNightCheck -> next day
        openPos.sort((a, b) => a.exitTs - b.exitTs);
        while (!done && openPos.length && openPos[0].exitTs <= dayNightCheck) {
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
    blownPct: (100 * (blownD + blownS) / nTrials).toFixed(2),
    dailyBlownPct: (100 * blownD / nTrials).toFixed(2),
    staticBlownPct: (100 * blownS / nTrials).toFixed(2),
    alivePct: (100 * alive / nTrials).toFixed(2),
    medDays: pDays[Math.floor(pDays.length * 0.5)] || 0,
  };
}

function runUnalignedEmaTpSection(barsMap, sigsWithMeta) {
  console.log("\n=== SECTION 6: UNALIGNED-EMA TAKE-PROFIT CAP TEST (2/3 EMA50 SETUPS) ===");
  for (const [label, list] of [
    ["GOLD ONLY (2026)", sigsWithMeta.get("GOLD") || []],
    ["ALL 11 NON-CRYPTO KEPT MARKETS (2026)", ["SILVER", "GOLD", "INTC", "CRWV", "NBIS", "GOOGL", "SNDK", "MU", "SKHY", "TSLA", "NVDA"].flatMap((s) => sigsWithMeta.get(s) || [])],
  ]) {
    const two3 = list.filter((x) => x.emaAgree === 2 && x.unalignedDistR != null);
    const inPath = two3.filter((x) => x.unalignedDistR > 0.02 && x.unalignedDistR < x.tpR);
    let baseSum = 0, capAllSum = 0, cap05Sum = 0, cap10Sum = 0, cap4hSum = 0, skipUnder1Sum = 0, skipUnder1N = 0;
    let ipBase = 0, ipCap = 0, ipBaseW = 0, ipCapW = 0;

    for (const s of two3) {
      const b15 = barsMap.get(s.sym);
      baseSum += s.netR;
      const isBet = s.unalignedDistR > 0.02 && s.unalignedDistR < s.tpR;
      const capEv = isBet ? evalOutcome(b15, s.barIdx, s.dateKey, s.dir, s.ent, s.sl, s.unalignedPrice, s.cut, s.hsp, s.sideFee) : null;
      const capR = capEv ? capEv.netR : s.netR;
      if (isBet) { ipBase += s.netR; ipCap += capR; if (s.netR > 0) ipBaseW++; if (capR > 0) ipCapW++; }
      capAllSum += capR;
      cap05Sum += (isBet && s.unalignedDistR >= 0.5) ? capR : s.netR;
      cap10Sum += (isBet && s.unalignedDistR >= 1.0) ? capR : s.netR;
      cap4hSum += (isBet && s.unalignedTf === "4h") ? capR : s.netR;
      if (!(isBet && s.unalignedDistR < 1.0)) {
        skipUnder1N++;
        skipUnder1Sum += (isBet && s.unalignedDistR >= 1.0) ? capR : s.netR;
      }
    }
    console.log(`${label}: 2/3-EMA total=${two3.length} | Unaligned-EMA-in-path=${inPath.length}`);
    console.log(`  In-Path ONLY (${inPath.length}): Normal TP=${ipBase.toFixed(2)}R (${(100 * ipBaseW / Math.max(1, inPath.length)).toFixed(1)}% WR, ${(ipBase / Math.max(1, inPath.length)).toFixed(3)}R/tr) vs Cap at EMA=${ipCap.toFixed(2)}R (${(100 * ipCapW / Math.max(1, inPath.length)).toFixed(1)}% WR, ${(ipCap / Math.max(1, inPath.length)).toFixed(3)}R/tr)`);
    console.log(`  All 2/3 (${two3.length}): Normal=${baseSum.toFixed(2)}R (${(baseSum / two3.length).toFixed(3)}R) | AlwaysCap=${capAllSum.toFixed(2)}R | Cap>=0.5R=${cap05Sum.toFixed(2)}R | Cap>=1.0R=${cap10Sum.toFixed(2)}R | Cap4hOnly=${cap4hSum.toFixed(2)}R | Cap>=1R&Skip<1R=${skipUnder1Sum.toFixed(2)}R (n=${skipUnder1N})`);
    for (const [lo, hi, bLbl] of [[0, 0.5, "<0.5R"], [0.5, 1.0, "0.5-1.0R"], [1.0, 1.5, "1.0-1.5R"], [1.5, 4.0, "1.5R-TP"]]) {
      const sub = inPath.filter((x) => x.unalignedDistR >= lo && x.unalignedDistR < hi);
      if (!sub.length) continue;
      let bS = 0, cS = 0;
      for (const s of sub) {
        bS += s.netR;
        const ev = evalOutcome(barsMap.get(s.sym), s.barIdx, s.dateKey, s.dir, s.ent, s.sl, s.unalignedPrice, s.cut, s.hsp, s.sideFee);
        cS += ev ? ev.netR : s.netR;
      }
      console.log(`    Bucket ${bLbl} (n=${sub.length}): Normal=${bS.toFixed(2)}R (${(bS / sub.length).toFixed(3)}R) vs Cap=${cS.toFixed(2)}R (${(cS / sub.length).toFixed(3)}R)`);
    }
  }
}

function main() {
  const bars2026 = loadMarketBarsMap("audit_47mkt_15m_candles.json");
  const sigs36 = buildSignals(bars2026, KEPT_36, { tuned: true, entryMode: "close", withEmaMeta: true });
  const sigs47 = buildSignals(bars2026, ALL_47, { tuned: true, entryMode: "close" });
  const sigsJitter = buildSignals(bars2026, KEPT_36, { tuned: true, entryMode: "humanJitter", jitterSeed: 9876543 });
  const sigsDelay = buildSignals(bars2026, KEPT_36, { tuned: true, entryMode: "delay1bar" });
  const sigsUntuned = buildSignals(bars2026, KEPT_36, { tuned: false, entryMode: "close" });

  const v27Stream = buildRotatedStream(sigs36, KEPT_36, { gateMode: "v27", singleMetal: true });
  const v27NoSkhy = buildRotatedStream(sigs36, KEPT_36.filter((s) => s !== "SKHY"), { gateMode: "v27", singleMetal: true });
  const v26Stream = buildRotatedStream(sigs36, KEPT_36, { gateMode: "ch_lt_4", singleMetal: false });
  const ch3Stream = buildRotatedStream(sigs36, KEPT_36, { gateMode: "ch_lt_3", singleMetal: false });
  const s47 = buildRotatedStream(sigs47, ALL_47, { gateMode: "v27", singleMetal: true });
  const s47Roll = buildRotatedStream(sigs47, ALL_47, { gateMode: "v27", singleMetal: true, requireRollingPositive: true });
  const sJitter = buildRotatedStream(sigsJitter, KEPT_36, { gateMode: "v27", singleMetal: true });
  const sDelay = buildRotatedStream(sigsDelay, KEPT_36, { gateMode: "v27", singleMetal: true });
  const sUntuned = buildRotatedStream(sigsUntuned, KEPT_36, { gateMode: "v27", singleMetal: true });

  // SKHY split jumps inspection
  const skhyBars = bars2026.get("SKHY") || [];
  const skhyJumps = [];
  for (let i = 1; i < skhyBars.length; i++) {
    const r = skhyBars[i].c / skhyBars[i - 1].c;
    if (r < 0.5 || r > 2.0) skhyJumps.push(`${new Date(skhyBars[i].t).toISOString().slice(0, 16)} (${skhyBars[i - 1].c}->${skhyBars[i].c})`);
  }
  const skhyTaken = v27Stream.filter((x) => x.sym === "SKHY");

  console.log("=== SECTION 1: v27 CHRONOLOGICAL 00:30 UTC WALK-FORWARD (92 STARTS, DYNAMIC $150 WILDCARD CUSHION) ===");
  console.log("v27 36-Mkt (0.45%):            ", JSON.stringify(runChronologicalWalk(v27Stream, 0.0045, true)));
  console.log("v27 36-Mkt (0.75%):            ", JSON.stringify(runChronologicalWalk(v27Stream, 0.0075, true)));
  console.log("v27 Excl-SKHY (0.45%):         ", JSON.stringify(runChronologicalWalk(v27NoSkhy, 0.0045, true)));
  console.log("v27 Excl-SKHY (0.75%):         ", JSON.stringify(runChronologicalWalk(v27NoSkhy, 0.0075, true)));
  console.log("v27 47-Mkt Unfiltered (0.45%): ", JSON.stringify(runChronologicalWalk(s47, 0.0045, true)));
  console.log("v27 47-Mkt Unfiltered (0.75%): ", JSON.stringify(runChronologicalWalk(s47, 0.0075, true)));
  console.log("v27 47-Mkt Rolling-Past(0.45%):", JSON.stringify(runChronologicalWalk(s47Roll, 0.0045, true)));
  console.log("v27 Delay+Slip (0.45%):        ", JSON.stringify(runChronologicalWalk(sDelay, 0.0045, true)));
  console.log("v27 Delay+Slip (0.75%):        ", JSON.stringify(runChronologicalWalk(sDelay, 0.0075, true)));
  console.log("SKHY price discontinuities:", skhyJumps.join(" | "), `| SKHY taken in v27: ${skhyTaken.length} trades, net ${skhyTaken.reduce((a, x) => a + x.netR, 0).toFixed(2)}R`);

  console.log("\n=== SECTION 2: v27 10,000-TRIAL BLOCK BOOTSTRAP (NO $12 FLOOR OVERRIDE · EXACT FEES/SWAP/SPREAD) ===");
  console.log("v27 $10k 0.45% (0% decay):   ", JSON.stringify(runBootstrapMc(v27Stream, 10000, 0.0045, 1.00)));
  console.log("v27 $10k 0.45% (-20% decay): ", JSON.stringify(runBootstrapMc(v27Stream, 10000, 0.0045, 0.80)));
  console.log("v27 $10k 0.75% (0% decay):   ", JSON.stringify(runBootstrapMc(v27Stream, 10000, 0.0075, 1.00)));
  console.log("v27 $10k 0.75% (-20% decay): ", JSON.stringify(runBootstrapMc(v27Stream, 10000, 0.0075, 0.80)));
  console.log("v27 $10k 0.75% (-30% decay): ", JSON.stringify(runBootstrapMc(v27Stream, 10000, 0.0075, 0.70)));
  console.log("v27 $10k 1.00% (0% decay):   ", JSON.stringify(runBootstrapMc(v27Stream, 10000, 0.0100, 1.00)));
  console.log("v27 $100k 0.75% (Notional):  ", JSON.stringify(runBootstrapMc(v27Stream, 100000, 0.0075, 1.00)));
  console.log("v27 Untuned Uniform (0.75%): ", JSON.stringify(runBootstrapMc(sUntuned, 10000, 0.0075, 1.00)));

  console.log("\n=== SECTION 3: DYNAMIC-HEATER + TRUE 00:30 UTC EXIT-OFFSET BOOTSTRAP (5,000 TRIALS · ZERO FROZEN ELIGIBILITY) ===");
  console.log("Dynamic 0.45% (0% decay):    ", JSON.stringify(runDynamicExitOffsetBootstrap(sigs36, 0.0045, 1.00, 5000)));
  console.log("Dynamic 0.45% (-20% decay):  ", JSON.stringify(runDynamicExitOffsetBootstrap(sigs36, 0.0045, 0.80, 5000)));
  console.log("Dynamic 0.75% (0% decay):    ", JSON.stringify(runDynamicExitOffsetBootstrap(sigs36, 0.0075, 1.00, 5000)));
  console.log("Dynamic 0.75% (-20% decay):  ", JSON.stringify(runDynamicExitOffsetBootstrap(sigs36, 0.0075, 0.80, 5000)));

  console.log("\n=== SECTION 4: v26 -> v27 ROSTER & SINGLE-METAL ABLATION ===");
  for (const [lbl, strm] of [
    ["A. v26 (ch<4 loophole + 2 metals allowed)", v26Stream],
    ["B. Pure ch<3 Bug Fix (2 metals allowed)",   ch3Stream],
    ["C. v27 Final (unforced <4 + 1 metal max)",  v27Stream],
  ]) {
    const sm = summarizeStream(strm);
    const mc75 = runBootstrapMc(strm, 10000, 0.0075, 1.0);
    const mc75d = runBootstrapMc(strm, 10000, 0.0075, 0.8);
    const mc45d = runBootstrapMc(strm, 10000, 0.0045, 0.8);
    console.log(lbl, JSON.stringify({ ...sm, mc075: mc75.passPct, mc075_d20: mc75d.passPct, blown075_d20: mc75d.blownPct, mc045_d20: mc45d.passPct, blown045_d20: mc45d.blownPct }));
  }

  console.log("\n=== SECTION 5: ENTRY-TIMING / DELAY SPECTRUM ON v27 ===");
  console.log("Exact Candle-3 Close (+spread):      ", JSON.stringify(summarizeStream(v27Stream)));
  console.log("Symmetric Human Jitter (+/-0.20R):   ", JSON.stringify(summarizeStream(sJitter)));
  console.log("100%-Adverse 1-Bar Chase (+0.08R):   ", JSON.stringify(summarizeStream(sDelay)));

  runUnalignedEmaTpSection(bars2026, sigs36);

  // Section 7: Full 3-Year Offline Cache Summary & 3-Random-Month Check
  const bars3yr = loadMarketBarsMap("audit_36mkt_3yr_15m_candles.json");
  if (bars3yr) {
    console.log("\n=== SECTION 7: FULL 3-YEAR (2024-2026) & 3 RANDOM MONTHS (SEED=20261223) ===");
    const sigs3yr = buildSignals(bars3yr, KEPT_36, { tuned: true, entryMode: "close" });
    const stream3yr = buildRotatedStream(sigs3yr, KEPT_36, { gateMode: "v27", singleMetal: true, minDateKey: 20240101 });
    for (const yr of [2024, 2025, 2026, "ALL_3YR"]) {
      const sub = yr === "ALL_3YR" ? stream3yr : stream3yr.filter((x) => Math.floor(x.dateKey / 10000) === yr);
      console.log(`  Year ${String(yr).padEnd(8)}:`, JSON.stringify(summarizeStream(sub)));
    }
    let rng = 20261223;
    const randInt = (n) => { rng = (rng * 1664525 + 1013904223) >>> 0; return rng % n; };
    const m24 = ["2024-02", "2024-03", "2024-04", "2024-05", "2024-06", "2024-07", "2024-08", "2024-09", "2024-10", "2024-11"];
    const m25 = ["2025-01", "2025-02", "2025-03", "2025-04", "2025-05", "2025-06", "2025-07", "2025-08", "2025-09", "2025-10", "2025-11"];
    const m26 = ["2026-03", "2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"];
    for (const ym of [m24[randInt(m24.length)], m25[randInt(m25.length)], m26[randInt(m26.length)]]) {
      const sub = stream3yr.filter((x) => Math.floor(x.dateKey / 100) === Number(ym.replace("-", "")));
      console.log(`  Sampled ${ym}:`, JSON.stringify(summarizeStream(sub)));
    }
  }
}

main();
