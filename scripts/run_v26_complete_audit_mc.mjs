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
const KEPT_36 = new Set(["SILVER", "GOLD", "INTC", "CRWV", "NBIS", "GOOGL", "SNDK", "MU", "SKHY", "TSLA", "NVDA", ...CRYPTO_SET]);
const MAX_NOTIONAL = { SILVER: 200000, GOLD: 500000, ETH: 500000, BTC: 500000 };
const MAX_LEV = { INTC: 10, GOOGL: 10, TSLA: 10, NVDA: 10, ETH: 20, BTC: 20, SOL: 20 };
const HALF_SPREAD = {
  SILVER: 0.00003, GOLD: 0.00002, INTC: 0.00009, NVDA: 0.00005, GOOGL: 0.00008,
  TSLA: 0.00008, MU: 0.00010, SNDK: 0.00018, SKHY: 0.00018, CRWV: 0.00024, NBIS: 0.00020,
};

function loadMarketBarsMap() {
  const compactPath = path.join(ROOT, "data", "audit_47mkt_15m_candles.json");
  if (fs.existsSync(compactPath)) {
    const cObj = JSON.parse(fs.readFileSync(compactPath, "utf8"));
    const map = new Map();
    for (const [sym, m] of Object.entries(cObj.markets || {})) {
      map.set(sym, (m.bars15m || []).map(Engine.normalizeCandle).filter(Boolean).sort((a, b) => a.t - b.t));
    }
    return map;
  }
  const yc = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "year_15m_cache.json"), "utf8"));
  const sc = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "breakout_strict1700_cache.json"), "utf8"));
  const map = new Map();
  for (const sym of ALL_47) {
    const obj = ((sym === "SILVER" || sym === "GOLD" || sym === "INTC" || sym === "CRWV") && yc.markets[sym]?.bars15m)
      ? yc.markets[sym]
      : (sc.markets[sym] || yc.markets[sym]);
    if (obj?.bars15m) {
      map.set(sym, obj.bars15m.map(Engine.normalizeCandle).filter(Boolean).sort((a, b) => a.t - b.t));
    }
  }
  return map;
}

function aggHtf(bars15, mins) {
  const bm = mins * 60_000;
  const map = new Map();
  for (const b of bars15) {
    const k = Math.floor(b.t / bm) * bm;
    const c = map.get(k);
    if (!c) map.set(k, { t: k, o: b.o, h: b.h, l: b.l, c: b.c, v: 0 });
    else { c.h = Math.max(c.h, b.h); c.l = Math.min(c.l, b.l); c.c = b.c; }
  }
  return [...map.values()].sort((a, b) => a.t - b.t);
}

function buildSignals(barsMap, universe, tuned = true, delayOneBar = false) {
  const sigsBySym = new Map();
  for (const sym of universe) {
    const b15 = barsMap.get(sym);
    if (!b15?.length) { sigsBySym.set(sym, []); continue; }
    const isCr = CRYPTO_SET.has(sym);
    const isG = sym === "GOLD";
    const isS = sym === "SILVER";
    const cat = (isS || isG || sym === "COPPER" || sym === "CL") ? "metal" : (isCr ? "crypto" : "stock");
    const cut = tuned ? ((sym === "INTC" || isG) ? null : 11) : 6;
    const sideFee = isCr ? 0.0004 : 0.0002;
    const sim = Engine.runAsianFvgSimulation(b15, aggHtf(b15, 60), aggHtf(b15, 240), tuned ? {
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
      const nextBar = b15[s.barIdx + 1];
      if (!nextBar) continue;
      const ent = delayOneBar ? (nextBar.o + dir * (nextBar.o * hsp * 2 + 0.08 * Math.abs(s.entry - s.stop))) : s.entry;
      const sl = s.stop;
      const tp = s.target;
      const risk = dir * (ent - sl);
      if (!(risk > 0)) continue;
      const openTs = b15[s.barIdx].t + 15 * 60_000;
      let ev = null;
      for (let j = s.barIdx + 1; j < Math.min(b15.length, s.barIdx + 193); j++) {
        const fb = b15[j];
        const hspPts = fb.c * hsp;
        const closeTs = fb.t + 15 * 60_000;
        const swapIntervals = Math.floor(Math.max(0, closeTs - openTs) / (4 * 3600_000));
        const swapPts = ent * 0.000055 * swapIntervals;
        if (dir > 0 ? (fb.l - hspPts) <= sl : (fb.h + hspPts) >= sl) {
          const feePts = (ent + sl) * sideFee + swapPts;
          ev = { exitTs: closeTs, feeR: feePts / risk, netR: ((dir * (sl - ent)) - feePts) / risk };
          break;
        }
        if (dir > 0 ? (fb.h - hspPts) >= tp : (fb.l + hspPts) <= tp) {
          const feePts = (ent + tp) * sideFee + swapPts;
          ev = { exitTs: closeTs, feeR: feePts / risk, netR: ((dir * (tp - ent)) - feePts) / risk };
          break;
        }
        if (cut != null) {
          const cvp = Engine.vancouverParts(closeTs);
          if ((cvp.dateKey > s.dateKey && cvp.hour >= cut) || (fb.t - b15[s.barIdx].t >= 86400_000)) {
            const feePts = (ent + fb.c) * sideFee + swapPts;
            ev = { exitTs: closeTs, feeR: feePts / risk, netR: ((dir * (fb.c - ent)) - feePts) / risk };
            break;
          }
        }
      }
      if (ev) {
        const gInfo = Engine.gradeAsianFvgSignal(s.timePt, null, s.emaAgree, isCr ? "CRYPTO" : sym);
        arr.push({
          sym, cat, isCrypto: isCr, dateKey: s.dateKey, t: openTs, exitTs: ev.exitTs, dir,
          emaAgree: s.emaAgree, gradeMult: tuned ? gInfo.riskMult : 1.0, riskPctPx: risk / ent, feeR: ev.feeR, netR: ev.netR,
        });
      }
    }
    sigsBySym.set(sym, arr);
  }
  return sigsBySym;
}

function buildRotatedStream(sigsBySym, universe, requireRollingPositive = false) {
  const all = universe.flatMap((s) => sigsBySym.get(s) || []).sort((a, b) => a.t - b.t);
  const closed = new Map(universe.map((s) => [s, []]));
  const pend = [];
  const taken = [];
  const byNight = new Map();

  for (const sig of all) {
    for (let k = pend.length - 1; k >= 0; k--) {
      if (pend[k].exitTs <= sig.t) {
        closed.get(pend[k].sym).push(pend[k]);
        pend.splice(k, 1);
      }
    }
    pend.push(sig);
    const md = sig.dateKey % 10000;
    if (md >= 1224 || md <= 102) continue;

    let ch = 0;
    for (const cs of ["SILVER", "INTC", "CRWV"]) {
      const h = closed.get(cs) || [];
      if (!h.length) continue;
      const l10 = h.slice(-10).reduce((a, x) => a + x.netR, 0);
      const l5 = h.slice(-5).reduce((a, x) => a + x.netR, 0);
      let ls = 0;
      for (let z = h.length - 1; z >= 0; z--) { if (h[z].netR <= 0) ls++; else break; }
      if (l10 >= 0 && l5 > -2.5 && ls < 4) ch++;
    }

    const ranked = [];
    let cDir = 0;
    for (const sym of universe) {
      const h = closed.get(sym) || [];
      if (!h.length) continue;
      if (requireRollingPositive && !CRYPTO_SET.has(sym) && !["SILVER", "INTC", "CRWV"].includes(sym)) {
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
        const isCo = ["SILVER", "INTC", "CRWV"].includes(sym);
        const cold = l10 <= -4 || ls >= 5;
        const cool = !cold && (l5 <= -2.5 || l10 < 0 || ls >= 3);
        const heat = !cold && !cool && l10 >= 4;
        if (!cold && !cool && (isCo || heat || ch < 4)) ranked.push({ sym, score: l10 + (isCo ? 1.5 : 0) });
      }
    }
    ranked.sort((a, b) => b.score - a.score);
    const rk = ranked.slice(0, 4).findIndex((x) => x.sym === sig.sym);
    if (rk < 0) continue;
    if (sig.isCrypto && !(sig.dir === cDir && sig.emaAgree === 3)) continue;

    if (!byNight.has(sig.dateKey)) byNight.set(sig.dateKey, { metal: 0, stock: 0, crypto: 0, wild: false, cnt: 0 });
    const st = byNight.get(sig.dateKey);
    if (st.cnt >= 4) continue;
    if (st[sig.cat] === 0) st[sig.cat]++;
    else if (!st.wild) { st.wild = true; st[sig.cat]++; }
    else continue;
    st.cnt++;
    taken.push({ ...sig, rk: rk + 1 });
  }
  return taken;
}

function runChronologicalWalk(taken, baseRiskPct) {
  const winId = (ts) => Math.floor((ts - 30 * 60_000) / 86400_000);
  const starts = [];
  for (let ts = Date.parse("2026-01-15T00:00:00Z"); ts <= Date.parse("2026-10-15T00:00:00Z"); ts += 3 * 86400_000) starts.push(ts);
  let pass = 0, blownD = 0, blownS = 0, openEnd = 0;
  const daysToPass = [];
  for (const sTs of starts) {
    let bal = 10000, curWin = winId(sTs), dFloor = 9700, done = false;
    const openPos = [];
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
        if (bal <= 9400)   { blownS++; done = true; break; }
        if (bal >= 11000)  { pass++; daysToPass.push(Math.round((ev.ts - sTs) / 86400_000)); done = true; break; }
      } else {
        const tr = ev.tr;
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
    trades: taken.length,
    avgR: Number((taken.reduce((a, x) => a + x.netR, 0) / Math.max(1, taken.length)).toFixed(3)),
    starts: starts.length,
    pass, blownD, blownS, openEnd,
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
  const pDays = [];
  const sFloor = acctSize * 0.94, tgt = acctSize * 1.10, wildThresh = acctSize * 0.015;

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
          cnt[tr.cat]++;
          totalTrades++;
          const maxSafe = Math.min(Math.max(0, dRoom - comm) / 2, Math.max(0, sRoom - comm) / 4);
          let bud = Math.max(12 * (acctSize / 10000), Math.min(bal * baseRiskPct * tr.gradeMult, maxSafe));
          const maxNot = Math.min(bal * (MAX_LEV[tr.sym] || 5), MAX_NOTIONAL[tr.sym] || (tr.isCrypto ? 250000 : 100000));
          const maxRiskByNot = maxNot * (tr.riskPctPx + tr.riskPctPx * Math.max(0.02, tr.feeR));
          if (bud > maxRiskByNot) { bud = maxRiskByNot; notionalClip++; }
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

function main() {
  const barsMap = loadMarketBarsMap();
  const s36 = buildRotatedStream(buildSignals(barsMap, [...KEPT_36], true, false), [...KEPT_36], false);
  const s36Delay = buildRotatedStream(buildSignals(barsMap, [...KEPT_36], true, true), [...KEPT_36], false);
  const s47 = buildRotatedStream(buildSignals(barsMap, ALL_47, true, false), ALL_47, false);
  const s47Roll = buildRotatedStream(buildSignals(barsMap, ALL_47, true, false), ALL_47, true);
  const sUntuned = buildRotatedStream(buildSignals(barsMap, [...KEPT_36], false, false), [...KEPT_36], false);

  console.log("=== 1. TRUE 00:30 UTC CHRONOLOGICAL WALK-FORWARD (92 ROLLING STARTS) ===");
  console.log("36-Mkt (0.45%):            ", JSON.stringify(runChronologicalWalk(s36, 0.0045)));
  console.log("36-Mkt (0.75%):            ", JSON.stringify(runChronologicalWalk(s36, 0.0075)));
  console.log("36-Mkt Delay+Slip (0.45%): ", JSON.stringify(runChronologicalWalk(s36Delay, 0.0045)));
  console.log("36-Mkt Delay+Slip (0.75%): ", JSON.stringify(runChronologicalWalk(s36Delay, 0.0075)));
  console.log("47-Mkt Unfiltered (0.45%): ", JSON.stringify(runChronologicalWalk(s47, 0.0045)));
  console.log("47-Mkt Rolling-Past(0.45%):", JSON.stringify(runChronologicalWalk(s47Roll, 0.0045)));
  console.log("47-Mkt Unfiltered (0.75%): ", JSON.stringify(runChronologicalWalk(s47, 0.0075)));

  console.log("\n=== 2. 10,000-TRIAL BLOCK BOOTSTRAP (NO 1L BRAKE · EXACT BREAKOUT FEES + 4H SWAP) ===");
  console.log("$10k 0.45% (0% decay):  ", JSON.stringify(runBootstrapMc(s36, 10000, 0.0045, 1.00)));
  console.log("$10k 0.45% (-20% decay):", JSON.stringify(runBootstrapMc(s36, 10000, 0.0045, 0.80)));
  console.log("$10k 0.75% (0% decay):  ", JSON.stringify(runBootstrapMc(s36, 10000, 0.0075, 1.00)));
  console.log("$10k 0.75% (-20% decay):", JSON.stringify(runBootstrapMc(s36, 10000, 0.0075, 0.80)));
  console.log("$10k 0.75% (-30% decay):", JSON.stringify(runBootstrapMc(s36, 10000, 0.0075, 0.70)));
  console.log("$10k 1.00% (0% decay):  ", JSON.stringify(runBootstrapMc(s36, 10000, 0.0100, 1.00)));
  console.log("$100k 0.75% (Notional): ", JSON.stringify(runBootstrapMc(s36, 100000, 0.0075, 1.00)));
  console.log("Untuned Uniform (0.75%):", JSON.stringify(runBootstrapMc(sUntuned, 10000, 0.0075, 1.00)));
}

main();
