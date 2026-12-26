import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Engine from "../engine.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const radarRaw = fs.readFileSync(path.join(ROOT, "data", "heater_radar.js"), "utf8");
const radarObj = JSON.parse(radarRaw.replace(/^window\.HEATER_RADAR_DATA\s*=\s*/, "").replace(/;\s*$/, ""));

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

function loadMarketBarsMap(relFile) {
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
  const isG = sym === "GOLD", isS = sym === "SILVER";
  const isCr = CRYPTO_SET.has(sym);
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

function buildSignalsForUniverse(barsMap, universe, { metalSweepBoost = true, bMult = 0.75 } = {}) {
  const sigsBySym = new Map();
  for (const sym of universe) {
    const b15 = barsMap.get(sym);
    if (!b15?.length) { sigsBySym.set(sym, []); continue; }
    const cfg = getDefaultRuleCfg(sym);
    const isCr = CRYPTO_SET.has(sym);
    const cat = METAL_SYMS.has(sym) ? "metal" : (isCr ? "crypto" : "stock");
    const sideFee = isCr ? 0.0004 : 0.0002;
    const h1 = aggHtf(b15, 60), h4 = aggHtf(b15, 240);
    const sim = Engine.runAsianFvgSimulation(b15, h1, h4, {
      marketKey: sym, isCrypto: isCr, tpR: 2.0, minGapAtr: 0.30, maxStopAtr: 4.0,
      minStopAtr: cfg.minStopAtr, waitCandles: cfg.waitCandles, stopCandle: cfg.stopCandle,
      stopBufferAtr: cfg.stopBufferAtr, round2Decimals: true, useTightStretch: cfg.useStretch,
      morningCutoffHour: cfg.cut, feeRatePerSide: sideFee, swapRatePer4h: 0.000055,
      metalSweepBoost,
    });
    const hsp = HALF_SPREAD[sym] ?? (isCr ? 0.00010 : 0.00015);
    const arr = [];
    for (const s of sim.signals) {
      const dir = s.direction === "LONG" ? 1 : -1;
      if (!b15[s.barIdx + 1]) continue;
      const ent = s.entry, sl = s.stop, tp = s.target, risk = dir * (ent - sl);
      if (!(risk > 0)) continue;
      const openTs = b15[s.barIdx].t + 15 * 60_000;
      const ev = evalOutcome(b15, s.barIdx, s.dateKey, dir, ent, sl, tp, cfg.cut, hsp, sideFee);
      if (!ev) continue;
      const gInfo = Engine.gradeAsianFvgSignal(s.timePt, null, s.emaAgree, isCr ? "CRYPTO" : sym, Boolean(metalSweepBoost && s.swept24h));
      const mult = gInfo.grade === "B" ? bMult : gInfo.riskMult;
      arr.push({
        sym, cat, isCrypto: isCr, dateKey: s.dateKey, t: openTs, exitTs: ev.exitTs,
        holdMs: Math.max(15 * 60_000, ev.exitTs - openTs), status: ev.status, dir, ent, sl, tp, risk,
        hsp, sideFee, emaAgree: s.emaAgree, grade: gInfo.grade, baseGrade: s.baseGrade,
        swept24h: Boolean(s.swept24h), sweepPromoted: Boolean(s.sweepPromoted),
        gradeMult: mult, riskPctPx: risk / ent, feeR: ev.feeR, netR: ev.netR,
      });
    }
    sigsBySym.set(sym, arr);
  }
  return sigsBySym;
}

function buildRotatedStream(sigsBySym, universe, {
  skipPlainC = true, c1BackupMult = null, minDateKey = 20260101, maxDateKey = 20991231,
} = {}) {
  const all = universe.flatMap((s) => sigsBySym.get(s) || []).sort((a, b) => a.t - b.t);
  const closed = new Map(universe.map((s) => [s, []]));
  const pend = [], openLive = [], taken = [], skippedPlainC = [], byNight = new Map();

  for (const sig of all) {
    for (let k = pend.length - 1; k >= 0; k--) {
      if (pend[k].exitTs <= sig.t) { closed.get(pend[k].sym).push(pend[k]); pend.splice(k, 1); }
    }
    for (let k = openLive.length - 1; k >= 0; k--) {
      if (openLive[k].exitTs <= sig.t) openLive.splice(k, 1);
    }
    pend.push(sig); // Background Heater history records all FVG signals (matches Pine & app.js)
    if (sig.dateKey < minDateKey || sig.dateKey > maxDateKey) continue;
    const md = sig.dateKey % 10000;
    if (md >= 1224 || md <= 102) continue;

    const metals = [], stocks = [], cryptos = [];
    let cDir = 0;
    for (const sym of universe) {
      const h = closed.get(sym) || [];
      if (!h.length) continue;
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
        const isCoM = CORE_METALS.has(sym);
        if (healthy && (isCoM || l10 >= 4)) metals.push({ sym, score: l10, hScore: l10, isHeater: l10 >= 4 });
      } else {
        const isCoS = CORE_STOCKS.has(sym);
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

    if (active.indexOf(sig.sym) < 0) continue;
    if (sig.isCrypto && !(sig.dir === cDir && sig.emaAgree === 3)) continue;
    if (openLive.some((p) => p.sym === sig.sym)) continue;

    // v37 Plain C Filter (before consuming a 3+1 / Wildcard nightly slot!)
    let effSig = sig;
    if (sig.grade === "C") {
      if (c1BackupMult != null && sig.cat === "stock") {
        effSig = { ...sig, grade: "C1", gradeMult: c1BackupMult };
      } else if (skipPlainC) {
        skippedPlainC.push(sig);
        continue;
      }
    }

    if (!byNight.has(effSig.dateKey)) byNight.set(effSig.dateKey, { metal: 0, stock: 0, crypto: 0, wild: false, cnt: 0 });
    const st = byNight.get(effSig.dateKey);
    if (st.cnt >= 4) continue;
    if (st[effSig.cat] === 0) st[effSig.cat]++;
    else if (!st.wild) { st.wild = true; st[effSig.cat]++; }
    else continue;
    st.cnt++; openLive.push(effSig); taken.push({ ...effSig, nightSlot: st.cnt });
  }
  return { taken, skippedPlainC };
}

function summarize(arr) {
  let rawR = 0, wtdR = 0, pk = 0, dd = 0, w = 0;
  for (const t of arr) {
    rawR += t.netR;
    wtdR += t.netR * t.gradeMult;
    if (t.netR > 0) w++;
    if (rawR > pk) pk = rawR;
    if (rawR - pk < dd) dd = rawR - pk;
  }
  return {
    trades: arr.length,
    winPct: Number((100 * w / Math.max(1, arr.length)).toFixed(1)),
    rawR: Number(rawR.toFixed(1)),
    wtdR: Number(wtdR.toFixed(1)),
    avgRawR: Number((rawR / Math.max(1, arr.length)).toFixed(3)),
    maxDD: Number(dd.toFixed(1)),
  };
}

function calcV33Budget(bal, acctSize, dRoom, sRoom, openPos, gMult) {
  const scale = acctSize / 10000;
  if (sRoom <= (50 / 600) * acctSize * 0.06) return 0;
  const openNom = openPos.reduce((a, p) => a + p.bud, 0);
  const comm = openPos.reduce((a, p) => a + p.bud * 1.16, 0);
  const guardCapUsd = Math.max(0, Math.min(Math.max(0, dRoom * 0.86 - comm) * 0.44, Math.max(0, sRoom - openNom) / 4));
  if (sRoom <= 0.25 * acctSize * 0.06) {
    return Math.min(10 * scale, Math.max(0, Math.min(guardCapUsd, sRoom - openNom - 20 * scale)));
  }
  const slotRef = Math.min(calcAutoTierBaseRisk(bal, acctSize), guardCapUsd);
  return Math.min(guardCapUsd, slotRef * gMult);
}

function runTrueUtcMc(taken, { acctSize = 10000, trials = 5000, maxDays = 180, winDecay = 0, startIso = "2026-01-15", endIso = "2026-12-23" } = {}) {
  const minT = Date.parse(`${startIso}T00:00:00Z`), maxT = Date.parse(`${endIso}T23:59:59Z`);
  const WEEK_MS = 7 * 86400_000;
  const weeks = [];
  for (let ws = minT; ws <= maxT; ws += WEEK_MS) {
    weeks.push(taken.filter((t) => t.t >= ws && t.t < ws + WEEK_MS).map((t) => ({ ...t, relOpenMs: t.t - ws })));
  }
  let rng = 246813579;
  const rand = () => { rng = (rng * 1664525 + 1013904223) >>> 0; return rng / 4294967296; };
  const winId = (ts) => Math.floor((ts - 30 * 60_000) / 86400_000);
  let pass = 0, blownD = 0, blownS = 0, stalled = 0;
  const pDays = [];
  const scale = acctSize / 10000, sFloor = acctSize * 0.94, tgt = acctSize * 1.10, wildThresh = Math.min(150, acctSize * 0.03);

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
        if (bal >= tgt) { pass++; pDays.push(Math.max(1, Math.round((evTs - baseStart) / 86400_000))); done = true; break; }
      } else {
        const op = rawOpens[oi++], tr = op.tr;
        const nightId = Math.floor((op.ts - 12 * 3600_000) / 86400_000);
        if (!nightState.has(nightId)) nightState.set(nightId, { metal: 0, stock: 0, crypto: 0, wild: false, cnt: 0 });
        const ns = nightState.get(nightId);
        const sRoom = Math.max(0, bal - sFloor), dRoom = Math.max(0, bal - dFloor);
        if (ns.cnt >= 4) continue;
        if (ns[tr.cat] === 0) {} else if (sRoom >= wildThresh && !ns.wild) {} else continue;

        let bud = calcV33Budget(bal, acctSize, dRoom, sRoom, openPos, tr.gradeMult);
        const maxNot = Math.min(bal * (MAX_LEV[tr.sym] || 5), MAX_NOTIONAL[tr.sym] || (tr.isCrypto ? 250000 : 100000));
        const reqNot = bud / Math.max(0.0005, tr.riskPctPx);
        if (reqNot > maxNot) bud *= (maxNot / reqNot);
        if (bud < 5 * scale) continue;

        ns.cnt++;
        if (ns[tr.cat] === 0) ns[tr.cat]++; else { ns.wild = true; ns[tr.cat]++; }
        let effR = tr.netR > 0 ? tr.netR * (1 - winDecay) : tr.netR;
        if (tr.status === "LOSS" && rand() < 0.30) effR -= rand() * 0.16;
        const pos = { bud };
        openPos.push(pos);
        exits.push({ ts: op.ts + tr.holdMs, pnl: bud * effR, pos });
      }
    }
    if (!done) stalled++;
  }
  pDays.sort((a, b) => a - b);
  return {
    passPct: (100 * pass / trials).toFixed(2),
    dailyBlownPct: (100 * blownD / trials).toFixed(2),
    staticBlownPct: (100 * blownS / trials).toFixed(2),
    stalledPct: (100 * stalled / trials).toFixed(2),
    medDays: pDays[Math.floor(pDays.length * 0.5)] || 0,
  };
}

function main() {
  const bars2026 = loadMarketBarsMap("audit_47mkt_15m_candles.json");
  if (!bars2026) {
    console.error("Missing data/audit_47mkt_15m_candles.json");
    process.exit(1);
  }
  const sV35 = buildRotatedStream(buildSignalsForUniverse(bars2026, KEPT_34, { metalSweepBoost: false, bMult: 0.80 }), KEPT_34, { skipPlainC: false });
  const sV36 = buildRotatedStream(buildSignalsForUniverse(bars2026, KEPT_34, { metalSweepBoost: true,  bMult: 0.80 }), KEPT_34, { skipPlainC: false });
  const sV37 = buildRotatedStream(buildSignalsForUniverse(bars2026, KEPT_34, { metalSweepBoost: true,  bMult: 0.75 }), KEPT_34, { skipPlainC: true });
  const sV37C1 = buildRotatedStream(buildSignalsForUniverse(bars2026, KEPT_34, { metalSweepBoost: true, bMult: 0.75 }), KEPT_34, { skipPlainC: true, c1BackupMult: 0.25 });

  console.log("=== v37 PRE-DEPLOY AUDIT: Plain C OFF + B=0.75x ON TOP OF MORNING v36 (24h Metal Sweep C->A+ 1.50x) ===");
  const configs = [
    ["v35.1 (No Sweep, B=0.80, C=0.50)", sV35],
    ["v36 Morning (24h Sweep, B=0.80, C=0.50)", sV36],
    ["v37 Option 1 (24h Sweep, B=0.75, Plain C=OFF)", sV37],
    ["v37 + C1 0.25x Backup (rejected)", sV37C1],
  ];
  for (const [label, res] of configs) {
    const st = summarize(res.taken);
    const mc0 = runTrueUtcMc(res.taken, { winDecay: 0 });
    const mc20 = runTrueUtcMc(res.taken, { winDecay: 0.20 });
    console.log(`\n[${label}]`);
    console.log("  Stream:", JSON.stringify({ ...st, skippedPlainC: res.skippedPlainC.length }));
    console.log("  MC 0% Decay ($10k 1-Step 5k trials):", JSON.stringify(mc0));
    console.log("  MC -20% Winner Decay (Stress Test):", JSON.stringify(mc20));
  }

  // Breakdown of v36 vs v37 rescued sweeps & skipped Plain C
  const promotedSweeps = sV36.taken.filter((x) => x.sweepPromoted && x.baseGrade === "C");
  const allSweeps = sV36.taken.filter((x) => x.sweepPromoted);
  console.log("\n=== WHY v36 SWEEP + v37 SKIP PLAIN C FIT TOGETHER (2026) ===");
  console.log("  All v36 Metals 24h Sweeps (C/B/A -> A+ 1.50x):", JSON.stringify(summarize(allSweeps)));
  console.log("  Post-7pm GOLD/SILVER Rescued C->A+ 1.50x:", JSON.stringify(summarize(promotedSweeps)));
  console.log("  Remaining Unswept Plain C >7pm Skipped by v37:", JSON.stringify(summarize(sV37.skippedPlainC)));

  const bars3yr = loadMarketBarsMap("audit_36mkt_3yr_15m_candles.json");
  if (bars3yr) {
    const yV36 = buildRotatedStream(buildSignalsForUniverse(bars3yr, KEPT_34, { metalSweepBoost: true, bMult: 0.80 }), KEPT_34, { skipPlainC: false, minDateKey: 20240101 });
    const yV37 = buildRotatedStream(buildSignalsForUniverse(bars3yr, KEPT_34, { metalSweepBoost: true, bMult: 0.75 }), KEPT_34, { skipPlainC: true,  minDateKey: 20240101 });
    console.log("\n=== 3-YEAR CHECK (2024-2026): v36 vs v37 ===");
    console.log("  v36 3yr:", JSON.stringify(summarize(yV36.taken)));
    console.log("  v37 3yr:", JSON.stringify({ ...summarize(yV37.taken), skippedPlainC: yV37.skippedPlainC.length }));
    console.log("  Skipped Plain C (2024-2026):", JSON.stringify(summarize(yV37.skippedPlainC)));
  }
}

main();
