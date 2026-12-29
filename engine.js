(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.IFVGEngine = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const VANCOUVER_FMT = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Vancouver",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hourCycle: "h23",
  });

  const LA_FMT = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hourCycle: "h23",
  });

  const SESSION_DAYS = new Set(["Sun", "Mon", "Tue", "Wed", "Thu"]);
  const METAL_US_CLOCK_KEYS = new Set(["GOLD", "SILVER", "XAUUSD", "XAGUSD"]);

  function formatPartsWith(fmt, tsMs) {
    const parts = fmt.formatToParts(new Date(tsMs));
    const map = {};
    for (const p of parts) {
      if (p.type !== "literal") map[p.type] = p.value;
    }
    const year = Number(map.year);
    const month = Number(map.month);
    const day = Number(map.day);
    const hour = Number(map.hour);
    const minute = Number(map.minute);
    const weekday = map.weekday;
    const dateKey = year * 10000 + month * 100 + day;
    const label = `${map.year}-${map.month}-${map.day} ${map.hour}:${map.minute}`;
    return { year, month, day, hour, minute, weekday, dateKey, label };
  }

  function vancouverParts(tsMs) {
    return formatPartsWith(VANCOUVER_FMT, tsMs);
  }

  function laParts(tsMs) {
    return formatPartsWith(LA_FMT, tsMs);
  }

  function isMetalMarketKey(marketKey = "") {
    return METAL_US_CLOCK_KEYS.has(String(marketKey || "").trim().toUpperCase());
  }

  function marketParts(tsMs, marketKey = "", sessionTz = null) {
    if (sessionTz === "America/Los_Angeles" || (!sessionTz && isMetalMarketKey(marketKey))) {
      return laParts(tsMs);
    }
    return vancouverParts(tsMs);
  }

  function parseBcLabelToMs(labelStr) {
    const m = String(labelStr || "").trim().match(/^(\d{4}-\d{2}-\d{2})[T\s](\d{1,2}):(\d{2})/);
    if (!m) return 0;
    const hh = String(Number(m[2])).padStart(2, "0");
    const isoBase = `${m[1]}T${hh}:${m[3]}:00`;
    const reqHr = Number(m[2]);
    const ms7 = Date.parse(`${isoBase}-07:00`);
    if (!Number.isFinite(ms7)) return 0;
    if (vancouverParts(ms7).hour === reqHr) return ms7;
    const ms8 = Date.parse(`${isoBase}-08:00`);
    return Number.isFinite(ms8) && vancouverParts(ms8).hour === reqHr ? ms8 : ms7;
  }

  function isMarketInAsianSession(tsMs, marketKey = "", includeWeekends = false, sessionTz = null) {
    const isMetal = isMetalMarketKey(marketKey);
    const p = marketParts(tsMs, marketKey, sessionTz);
    const dayOk = (Boolean(includeWeekends) && !isMetal) || SESSION_DAYS.has(p.weekday);
    return dayOk && p.hour >= 17 && p.hour < 21;
  }

  function isInAsianSession(tsMs, includeWeekends = false, marketKey = "") {
    if (marketKey) return isMarketInAsianSession(tsMs, marketKey, includeWeekends);
    return isMarketInAsianSession(tsMs, "CRYPTO", includeWeekends) || isMarketInAsianSession(tsMs, "GOLD", false);
  }

  function normalizeCandle(raw) {
    if (!raw) return null;
    if (Array.isArray(raw)) {
      return {
        t: Number(raw[0]),
        T: Number(raw[0]),
        o: Number(raw[1]),
        h: Number(raw[2]),
        l: Number(raw[3]),
        c: Number(raw[4]),
        v: raw[5] != null ? Number(raw[5]) : 0,
      };
    }
    return {
      t: Number(raw.t),
      T: raw.T != null ? Number(raw.T) : Number(raw.t),
      o: Number(raw.o),
      h: Number(raw.h),
      l: Number(raw.l),
      c: Number(raw.c),
      v: raw.v != null ? Number(raw.v) : 0,
    };
  }

  function computeEmaSeries(closes, period = 50) {
    const out = new Array(closes.length).fill(NaN);
    if (closes.length < period) return out;
    let sum = 0;
    for (let i = 0; i < period; i++) {
      sum += closes[i];
    }
    let ema = sum / period;
    out[period - 1] = ema;
    const alpha = 2 / (period + 1);
    for (let i = period; i < closes.length; i++) {
      ema = alpha * closes[i] + (1 - alpha) * ema;
      out[i] = ema;
    }
    return out;
  }

  function computeAtrSeries(bars, period = 14) {
    const out = new Array(bars.length).fill(NaN);
    if (bars.length === 0) return out;
    const tr = new Array(bars.length);
    tr[0] = bars[0].h - bars[0].l;
    for (let i = 1; i < bars.length; i++) {
      const prevC = bars[i - 1].c;
      const hl = bars[i].h - bars[i].l;
      const hc = Math.abs(bars[i].h - prevC);
      const lc = Math.abs(bars[i].l - prevC);
      tr[i] = Math.max(hl, hc, lc);
    }
    if (bars.length < period) return out;
    let sum = 0;
    for (let i = 0; i < period; i++) sum += tr[i];
    let rma = sum / period;
    out[period - 1] = rma;
    for (let i = period; i < bars.length; i++) {
      rma = (rma * (period - 1) + tr[i]) / period;
      out[i] = rma;
    }
    return out;
  }

  /**
   * Maps completed higher-timeframe EMA50 values onto each 15m bar with zero lookahead.
   * For a 15m bar closing at tClose = bar15.t + 15*60_000, uses the latest HTF bar
   * whose close time (barHtf.t + htfMs) <= tClose.
   */
  function mapHtfEmaTo15m(bars15m, barsHtf, htfMinutes, period = 50) {
    const out = new Array(bars15m.length).fill(NaN);
    if (!barsHtf || barsHtf.length === 0 || bars15m.length === 0) return out;
    const htfEma = computeEmaSeries(barsHtf.map((b) => b.c), period);
    const htfMs = htfMinutes * 60_000;
    const m15Ms = 15 * 60_000;
    let j = 0;
    for (let i = 0; i < bars15m.length; i++) {
      const tClose15 = bars15m[i].t + m15Ms;
      while (j + 1 < barsHtf.length && barsHtf[j + 1].t + htfMs <= tClose15) {
        j++;
      }
      if (barsHtf[j].t + htfMs <= tClose15) {
        out[i] = htfEma[j];
      }
    }
    return out;
  }

  function evaluateForwardTrade(bars, entryIdx, dir, entry, stop, target, risk, maxHoldBars, feeRatePerSide, useNextBarOpen, morningCutoffHour = null, swapRatePer4h = 0, cutoffPartsFn = vancouverParts) {
    let actualEntry = entry;
    let startIdx = entryIdx + 1;
    let entryStatus = "OK";
    const openDateKey = cutoffPartsFn(bars[entryIdx].t).dateKey;
    const openSignalTs = bars[entryIdx].t + 15 * 60_000;
    const calcSwapPts = (closeTs) => {
      if (!(swapRatePer4h > 0)) return 0;
      const intervals = Math.floor(Math.max(0, closeTs - openSignalTs) / (4 * 3600_000));
      return actualEntry * swapRatePer4h * intervals;
    };

    if (useNextBarOpen) {
      if (entryIdx + 1 >= bars.length) {
        return { status: "OPEN", exitIdx: null, exitPrice: null, rawR: null, netR: null, ambiguousSameBar: false, entryStatus: "NO_NEXT_BAR" };
      }
      actualEntry = bars[entryIdx + 1].o;
      if ((dir > 0 && actualEntry <= stop) || (dir < 0 && actualEntry >= stop)) {
        const rawR = -1.0;
        const feePts = (actualEntry + stop) * feeRatePerSide;
        return { status: "LOSS", exitIdx: entryIdx + 1, exitPrice: stop, rawR, netR: rawR - feePts / risk, ambiguousSameBar: false, entryStatus: "GAPPED_STOP" };
      }
      if ((dir > 0 && actualEntry >= target) || (dir < 0 && actualEntry <= target)) {
        const rawR = (dir * (actualEntry - entry)) / risk;
        const feePts = (actualEntry + actualEntry) * feeRatePerSide;
        return { status: "WIN", exitIdx: entryIdx + 1, exitPrice: actualEntry, rawR, netR: rawR - feePts / risk, ambiguousSameBar: false, entryStatus: "GAPPED_TARGET" };
      }
    }

    const endLimit = maxHoldBars == null ? bars.length - 1 : Math.min(bars.length - 1, entryIdx + maxHoldBars);
    let ambiguousSameBar = false;

    for (let j = startIdx; j <= endLimit; j++) {
      const b = bars[j];
      const closeTs = b.t + 15 * 60_000;
      const hitStop = dir > 0 ? b.l <= stop : b.h >= stop;
      const hitTarget = dir > 0 ? b.h >= target : b.l <= target;
      if (hitStop && hitTarget) {
        ambiguousSameBar = true;
        const exitPrice = stop;
        const rawR = (dir * (exitPrice - actualEntry)) / risk;
        const feePts = (actualEntry + exitPrice) * feeRatePerSide + calcSwapPts(closeTs);
        return {
          status: "LOSS",
          exitIdx: j,
          exitPrice,
          rawR,
          netR: rawR - feePts / risk,
          ambiguousSameBar: true,
          entryStatus,
        };
      }
      if (hitStop) {
        const exitPrice = stop;
        const rawR = (dir * (exitPrice - actualEntry)) / risk;
        const feePts = (actualEntry + exitPrice) * feeRatePerSide + calcSwapPts(closeTs);
        return { status: "LOSS", exitIdx: j, exitPrice, rawR, netR: rawR - feePts / risk, ambiguousSameBar: false, entryStatus };
      }
      if (hitTarget) {
        const exitPrice = target;
        const rawR = (dir * (exitPrice - actualEntry)) / risk;
        const feePts = (actualEntry + exitPrice) * feeRatePerSide + calcSwapPts(closeTs);
        return { status: "WIN", exitIdx: j, exitPrice, rawR, netR: rawR - feePts / risk, ambiguousSameBar: false, entryStatus };
      }
      if (morningCutoffHour != null) {
        const vpClose = cutoffPartsFn(closeTs);
        if ((vpClose.dateKey > openDateKey && vpClose.hour >= morningCutoffHour) || closeTs - openSignalTs >= 24 * 3600_000) {
          const exitPrice = b.c;
          const rawR = (dir * (exitPrice - actualEntry)) / risk;
          const feePts = (actualEntry + exitPrice) * feeRatePerSide + calcSwapPts(closeTs);
          return { status: "TIME_6AM", exitIdx: j, exitPrice, rawR, netR: rawR - feePts / risk, ambiguousSameBar, entryStatus };
        }
      }
    }

    if (maxHoldBars != null && entryIdx + maxHoldBars < bars.length) {
      const exitIdx = entryIdx + maxHoldBars;
      const exitPrice = bars[exitIdx].c;
      const rawR = (dir * (exitPrice - actualEntry)) / risk;
      const feePts = (actualEntry + exitPrice) * feeRatePerSide + calcSwapPts(bars[exitIdx].t + 15 * 60_000);
      return { status: "TIME_48H", exitIdx, exitPrice, rawR, netR: rawR - feePts / risk, ambiguousSameBar, entryStatus };
    }

    return { status: "OPEN", exitIdx: null, exitPrice: null, rawR: null, netR: null, ambiguousSameBar, entryStatus };
  }

  function runAsianIfvgSimulation(bars15mRaw, bars1hRaw = [], bars4hRaw = [], opts = {}) {
    const tpR = opts.tpR ?? 2.0;
    const stopMode = opts.stopMode ?? "full_swing";
    const stopBuffer = opts.stopBuffer ?? 0.0;
    const minGapWidth = opts.minGapWidth ?? 0.0;
    const maxGapAge = opts.maxGapAge ?? 192;
    const onlyFirst = opts.onlyFirst ?? true;
    const maxHoldBars = opts.maxHoldBars ?? 192;
    const waitCandles = Number(opts.waitCandles ?? 0);
    const stopCandle = opts.stopCandle || "1700";
    const feeRatePerSide = opts.feeRatePerSide ?? 0.0002;
    const swapRatePer4h = opts.swapRatePer4h ?? 0;
    const atrPeriod = opts.atrPeriod ?? 14;
    const emaPeriod = opts.emaPeriod ?? 50;
    const includeWeekends = Boolean(opts.includeWeekends);
    const mktKey = opts.marketKey || (opts.isCrypto ? "CRYPTO" : "");
    const sessPartsFn = (ts) => marketParts(ts, mktKey, opts.sessionTz || null);
    const inMktSess = (ts) => isMarketInAsianSession(ts, mktKey, includeWeekends, opts.sessionTz || null);

    const bars15m = bars15mRaw.map(normalizeCandle).filter(Boolean).sort((a, b) => a.t - b.t);
    const bars1h = bars1hRaw.map(normalizeCandle).filter(Boolean).sort((a, b) => a.t - b.t);
    const bars4h = bars4hRaw.map(normalizeCandle).filter(Boolean).sort((a, b) => a.t - b.t);

    const ema15 = computeEmaSeries(bars15m.map((b) => b.c), emaPeriod);
    const ema1h = mapHtfEmaTo15m(bars15m, bars1h, 60, emaPeriod);
    const ema4h = mapHtfEmaTo15m(bars15m, bars4h, 240, emaPeriod);
    const atr14 = computeAtrSeries(bars15m, atrPeriod);

    const gaps = [];
    const signals = [];
    let lastSignalDate = null;
    let curSessDate = null;
    let sessOpenLow = NaN;
    let sessOpenHigh = NaN;
    let sessSwingLow = NaN;
    let sessSwingHigh = NaN;

    for (let barIdx = 0; barIdx < bars15m.length; barIdx++) {
      const bar = bars15m[barIdx];
      const vpPre = vancouverParts(bar.t);
      if (SESSION_DAYS.has(vpPre.weekday) && vpPre.hour >= 17 && vpPre.hour < 21) {
        if (curSessDate !== vpPre.dateKey) {
          curSessDate = vpPre.dateKey;
          sessOpenLow = bar.l;
          sessOpenHigh = bar.h;
          sessSwingLow = bar.l;
          sessSwingHigh = bar.h;
        } else {
          sessSwingLow = Math.min(sessSwingLow, bar.l);
          sessSwingHigh = Math.max(sessSwingHigh, bar.h);
        }
      }

      // 1) Check existing gaps for inversion by this candle's close
      let candDir = 0;
      let candGl = NaN;
      let candGh = NaN;
      let candForm = -1;
      let candSwing = NaN;
      let candWidth = -1.0;

      for (let i = gaps.length - 1; i >= 0; i--) {
        const g = gaps[i];
        g.swingHigh = Math.max(g.swingHigh, bar.h);
        g.swingLow = Math.min(g.swingLow, bar.l);
        const expired = barIdx - g.formBar > maxGapAge;
        const inverted = (g.typ === 1 && bar.c < g.gl) || (g.typ === -1 && bar.c > g.gh);
        if (expired || inverted) {
          if (inverted && !expired) {
            const w = g.gh - g.gl;
            if (w >= minGapWidth && w > candWidth) {
              candWidth = w;
              candDir = -g.typ;
              candGl = g.gl;
              candGh = g.gh;
              candForm = g.formBar;
              candSwing = candDir > 0 ? g.swingLow : g.swingHigh;
            }
          }
          gaps.splice(i, 1);
        }
      }

      // 2) Add new FVG formed by this candle (after inversion check)
      if (barIdx >= 2) {
        const b1 = bars15m[barIdx - 1];
        const b2 = bars15m[barIdx - 2];
        const swingH = Math.max(bar.h, b1.h, b2.h);
        const swingL = Math.min(bar.l, b1.l, b2.l);
        if (bar.l > b2.h) {
          gaps.push({ formBar: barIdx, typ: 1, gl: b2.h, gh: bar.l, swingHigh: swingH, swingLow: swingL });
        }
        if (bar.h < b2.l) {
          gaps.push({ formBar: barIdx, typ: -1, gl: bar.h, gh: b2.l, swingHigh: swingH, swingLow: swingL });
        }
      }

      // 3) Signal: first inversion inside the session
      const vp = vancouverParts(bar.t);
      const inSess = SESSION_DAYS.has(vp.weekday) && vp.hour >= 17 && vp.hour < 21;
      const alreadyToday = onlyFirst && lastSignalDate !== null && lastSignalDate === vp.dateKey;

      if (candDir !== 0 && inSess && !alreadyToday) {
        lastSignalDate = vp.dateKey;
        const entry = bar.c;
        let stopBase = candSwing;
        if (stopMode === "session_open") {
          if (candDir > 0) {
            stopBase = Number.isFinite(sessOpenLow) && entry > sessOpenLow ? sessOpenLow : (Number.isFinite(sessSwingLow) && entry > sessSwingLow ? sessSwingLow : candSwing);
          } else {
            stopBase = Number.isFinite(sessOpenHigh) && entry < sessOpenHigh ? sessOpenHigh : (Number.isFinite(sessSwingHigh) && entry < sessSwingHigh ? sessSwingHigh : candSwing);
          }
        }
        const stop = candDir > 0 ? stopBase - stopBuffer : stopBase + stopBuffer;
        const risk = candDir * (entry - stop);

        if (risk > 0) {
          const target = entry + candDir * tpR * risk;
          const riskPct = (100.0 * risk) / entry;
          const beyondPts = candDir > 0 ? entry - candGh : candGl - entry;
          const atrVal = atr14[barIdx];
          const beyondAtr = Number.isFinite(atrVal) && atrVal > 0 ? beyondPts / atrVal : null;

          let agree = 0;
          let agreeKnown = 0;
          if (Number.isFinite(ema15[barIdx])) {
            agreeKnown++;
            if (candDir > 0 ? bar.c > ema15[barIdx] : bar.c < ema15[barIdx]) agree++;
          }
          if (Number.isFinite(ema1h[barIdx])) {
            agreeKnown++;
            if (candDir > 0 ? bar.c > ema1h[barIdx] : bar.c < ema1h[barIdx]) agree++;
          }
          if (Number.isFinite(ema4h[barIdx])) {
            agreeKnown++;
            if (candDir > 0 ? bar.c > ema4h[barIdx] : bar.c < ema4h[barIdx]) agree++;
          }

          const primary = evaluateForwardTrade(bars15m, barIdx, candDir, entry, stop, target, risk, maxHoldBars, feeRatePerSide, false);
          const nextBarOpen = evaluateForwardTrade(bars15m, barIdx, candDir, entry, stop, target, risk, maxHoldBars, feeRatePerSide, true);
          const uncapped = evaluateForwardTrade(bars15m, barIdx, candDir, entry, stop, target, risk, null, feeRatePerSide, false);

          signals.push({
            barIdx,
            t: bar.t,
            timePt: vp.label,
            dateKey: vp.dateKey,
            direction: candDir > 0 ? "LONG" : "SHORT",
            dir: candDir,
            entry,
            stop,
            target,
            risk,
            riskPct,
            gapLow: candGl,
            gapHigh: candGh,
            gapWidth: candWidth,
            gapFormBar: candForm,
            gapAge: barIdx - candForm,
            beyondPts,
            beyondAtr,
            atr14: Number.isFinite(atrVal) ? atrVal : null,
            emaAgree: agree,
            emaKnown: agreeKnown,
            status: primary.status,
            exitTimePt: primary.exitIdx != null ? vancouverParts(bars15m[primary.exitIdx].t).label : null,
            exitPrice: primary.exitPrice,
            rawR: primary.rawR,
            netR: primary.netR,
            ambiguousSameBar: primary.ambiguousSameBar,
            delayRawR: nextBarOpen.rawR,
            delayNetR: nextBarOpen.netR,
            delayStatus: nextBarOpen.status,
            uncappedRawR: uncapped.rawR,
            uncappedStatus: uncapped.status,
          });
        }
      }
    }

    const lastIdx = bars15m.length - 1;
    const lastBar = lastIdx >= 0 ? bars15m[lastIdx] : null;
    const activeGaps = gaps.map((g) => ({
      formBar: g.formBar,
      ageBars: lastIdx - g.formBar,
      typ: g.typ,
      invertTo: g.typ === 1 ? "SHORT" : "LONG",
      gl: g.gl,
      gh: g.gh,
      farEdge: g.typ === 1 ? g.gl : g.gh,
      width: g.gh - g.gl,
      swingHigh: g.swingHigh,
      swingLow: g.swingLow,
    }));

    return {
      signals,
      activeGaps,
      latest: lastBar
        ? {
            t: lastBar.t,
            timePt: vancouverParts(lastBar.t).label,
            close: lastBar.c,
            atr14: Number.isFinite(atr14[lastIdx]) ? atr14[lastIdx] : null,
            ema15: Number.isFinite(ema15[lastIdx]) ? ema15[lastIdx] : null,
            ema1h: Number.isFinite(ema1h[lastIdx]) ? ema1h[lastIdx] : null,
            ema4h: Number.isFinite(ema4h[lastIdx]) ? ema4h[lastIdx] : null,
            inSession: isInAsianSession(lastBar.t),
          }
        : null,
    };
  }

  function roundDirectionalPrice(px, dir = 0) {
    const num = Number(px);
    if (!Number.isFinite(num)) return px;
    const ax = Math.abs(num);
    const f = ax >= 1.0 || ax === 0 ? 100 : (ax >= 0.1 ? 10000 : 100000);
    if (dir > 0) return Math.floor(num * f + 1e-7) / f;
    if (dir < 0) return Math.ceil(num * f - 1e-7) / f;
    return Math.round(num * f) / f;
  }

  function runAsianFvgSimulation(bars15mRaw, bars1hRaw = [], bars4hRaw = [], opts = {}) {
    const tpR = opts.tpR ?? 2.0;
    const useTightStretch = opts.useTightStretch ?? false;
    const stretchStartAtr = opts.stretchStartAtr ?? 3.0;
    const stretchSlopeR = opts.stretchSlopeR ?? 0.5;
    const stretchMaxR = opts.stretchMaxR ?? 3.5;
    const stopBuffer = opts.stopBuffer ?? 0.0;
    const stopBufferAtr = Number(opts.stopBufferAtr ?? 0.0);
    const keepOrigTarget = opts.keepOrigTarget !== undefined ? Boolean(opts.keepOrigTarget) : stopBufferAtr > 0;
    const round2Decimals = Boolean(opts.round2Decimals);
    const minGapAtr = opts.minGapAtr ?? 0.30;
    const minGapWidth = opts.minGapWidth ?? 0.0;
    const minStopAtr = opts.minStopAtr ?? 0.0;
    const maxStopAtr = opts.maxStopAtr ?? 4.0;
    const maxStopPts = opts.maxStopPts ?? 0.0;
    const morningCutoffHour = opts.morningCutoffHour !== undefined ? opts.morningCutoffHour : 6;
    const onlyFirst = opts.onlyFirst ?? true;
    const maxHoldBars = opts.maxHoldBars ?? 192;
    const waitCandles = Number(opts.waitCandles ?? 0);
    const stopCandle = opts.stopCandle || "1700";
    const feeRatePerSide = opts.feeRatePerSide ?? 0.0002;
    const swapRatePer4h = opts.swapRatePer4h ?? 0;
    const atrPeriod = opts.atrPeriod ?? 14;
    const emaPeriod = opts.emaPeriod ?? 50;
    const includeWeekends = Boolean(opts.includeWeekends);
    const mktKey = opts.marketKey || (opts.isCrypto ? "CRYPTO" : "");
    const sessPartsFn = (ts) => marketParts(ts, mktKey, opts.sessionTz || null);
    const inMktSess = (ts) => isMarketInAsianSession(ts, mktKey, includeWeekends, opts.sessionTz || null);

    const bars15m = bars15mRaw.map(normalizeCandle).filter(Boolean).sort((a, b) => a.t - b.t);
    const bars1h = bars1hRaw.map(normalizeCandle).filter(Boolean).sort((a, b) => a.t - b.t);
    const bars4h = bars4hRaw.map(normalizeCandle).filter(Boolean).sort((a, b) => a.t - b.t);

    const ema15 = computeEmaSeries(bars15m.map((b) => b.c), emaPeriod);
    const ema1h = mapHtfEmaTo15m(bars15m, bars1h, 60, emaPeriod);
    const ema4h = mapHtfEmaTo15m(bars15m, bars4h, 240, emaPeriod);
    const atr14 = computeAtrSeries(bars15m, atrPeriod);

    const signals = [];
    let lastSignalDate = null;
    let curSessDate = null;
    let sessBarCount = 0;
    let sessStartIdx = -1;
    let prior24hLow = NaN;
    let prior24hHigh = NaN;
    let prior24hKnown = false;
    let sessOpenLow = NaN;
    let sessOpenHigh = NaN;
    let sess1715Low = NaN;
    let sess1715High = NaN;
    let sessSwingLow = NaN;
    let sessSwingHigh = NaN;

    for (let barIdx = 0; barIdx < bars15m.length; barIdx++) {
      const bar = bars15m[barIdx];
      const mp = sessPartsFn(bar.t);
      const vpDisp = vancouverParts(bar.t);
      const inSess = inMktSess(bar.t);

      if (inSess) {
        if (curSessDate !== mp.dateKey) {
          curSessDate = mp.dateKey;
          sessStartIdx = barIdx;
          if (sessStartIdx >= 40) {
            const pStart = Math.max(0, sessStartIdx - 96);
            let pLo = Infinity;
            let pHi = -Infinity;
            for (let k = pStart; k < sessStartIdx; k++) {
              if (bars15m[k].l < pLo) pLo = bars15m[k].l;
              if (bars15m[k].h > pHi) pHi = bars15m[k].h;
            }
            prior24hLow = pLo;
            prior24hHigh = pHi;
            prior24hKnown = Number.isFinite(pLo) && Number.isFinite(pHi);
          } else {
            prior24hLow = NaN;
            prior24hHigh = NaN;
            prior24hKnown = false;
          }
          sessBarCount = 0;
          sessOpenLow = bar.l;
          sessOpenHigh = bar.h;
          sess1715Low = NaN;
          sess1715High = NaN;
          sessSwingLow = bar.l;
          sessSwingHigh = bar.h;
        } else {
          sessBarCount += 1;
          if (sessBarCount === 1) {
            sess1715Low = bar.l;
            sess1715High = bar.h;
          }
          sessSwingLow = Math.min(sessSwingLow, bar.l);
          sessSwingHigh = Math.max(sessSwingHigh, bar.h);
        }
      }

      const alreadyToday = onlyFirst && lastSignalDate !== null && lastSignalDate === mp.dateKey;
      const c1Mp = barIdx >= 2 ? sessPartsFn(bars15m[barIdx - 2].t) : null;
      const c1MinsFromOpen = c1Mp ? (c1Mp.hour - 17) * 60 + c1Mp.minute : -1;
      if (barIdx >= 2 && inSess && inMktSess(bars15m[barIdx - 1].t) && inMktSess(bars15m[barIdx - 2].t) && c1MinsFromOpen >= waitCandles * 15 && sessBarCount >= 2 + waitCandles && !alreadyToday) {
        const b2 = bars15m[barIdx - 2];
        const atrVal = atr14[barIdx];
        const minReq = Math.max(minGapWidth, minGapAtr * (Number.isFinite(atrVal) ? atrVal : 0));

        let candDir = 0;
        let candGl = NaN;
        let candGh = NaN;
        let candC1Wick = NaN;
        if (bar.l > b2.h && bar.l - b2.h >= minReq) {
          candDir = 1;
          candGl = b2.h;
          candGh = bar.l;
          candC1Wick = b2.l;
        } else if (bar.h < b2.l && b2.l - bar.h >= minReq) {
          candDir = -1;
          candGl = bar.h;
          candGh = b2.l;
          candC1Wick = b2.h;
        }

        if (candDir !== 0) {
          const entry = bar.c;
          const p1700 = candDir > 0 ? sessOpenLow : sessOpenHigh;
          const has1715 = Number.isFinite(sess1715Low) && Number.isFinite(sess1715High);
          const p1715 = has1715 ? (candDir > 0 ? sess1715Low : sess1715High) : p1700;
          const v1700 = Number.isFinite(p1700) && candDir * (entry - p1700) > 0;
          const v1715 = Number.isFinite(p1715) && candDir * (entry - p1715) > 0;
          let stopBase = p1700;
          if (stopCandle === "1715") {
            stopBase = p1715;
          } else if (stopCandle === "c1") {
            stopBase = candC1Wick;
          } else if (stopCandle === "closer_1700_c1") {
            stopBase = v1700 ? (candDir > 0 ? Math.max(p1700, candC1Wick) : Math.min(p1700, candC1Wick)) : candC1Wick;
          } else if (stopCandle === "further_1700_c1") {
            stopBase = v1700 ? (candDir > 0 ? Math.min(p1700, candC1Wick) : Math.max(p1700, candC1Wick)) : candC1Wick;
          } else if (stopCandle === "closer_1715_c1") {
            stopBase = v1715 ? (candDir > 0 ? Math.max(p1715, candC1Wick) : Math.min(p1715, candC1Wick)) : candC1Wick;
          } else if (stopCandle === "further_1715_c1") {
            stopBase = v1715 ? (candDir > 0 ? Math.min(p1715, candC1Wick) : Math.max(p1715, candC1Wick)) : candC1Wick;
          } else if (stopCandle === "1700_c1_min06") {
            const base17 = v1700 ? p1700 : candC1Wick;
            stopBase = (v1700 && Number.isFinite(atrVal) && atrVal > 0 && candDir * (entry - base17) < 0.6 * atrVal)
              ? (candDir > 0 ? Math.min(p1700, candC1Wick) : Math.max(p1700, candC1Wick))
              : base17;
          } else if (stopCandle === "closer_1700_c1_min06") {
            const closer17 = v1700 ? (candDir > 0 ? Math.max(p1700, candC1Wick) : Math.min(p1700, candC1Wick)) : candC1Wick;
            stopBase = (v1700 && Number.isFinite(atrVal) && atrVal > 0 && candDir * (entry - closer17) < 0.6 * atrVal)
              ? (candDir > 0 ? Math.min(p1700, candC1Wick) : Math.max(p1700, candC1Wick))
              : closer17;
          }
          const rawStopNoAtrBuf = candDir > 0 ? stopBase - stopBuffer : stopBase + stopBuffer;
          const rawRisk = candDir * (entry - rawStopNoAtrBuf);
          const atrBufPts = stopBufferAtr > 0 && Number.isFinite(atrVal) && atrVal > 0 ? stopBufferAtr * atrVal : 0;
          let stop = candDir > 0 ? rawStopNoAtrBuf - atrBufPts : rawStopNoAtrBuf + atrBufPts;
          if (round2Decimals) stop = roundDirectionalPrice(stop, candDir);
          const risk = candDir * (entry - stop);
          const stopTooWide = (maxStopAtr > 0 && Number.isFinite(atrVal) && atrVal > 0 && risk > maxStopAtr * atrVal)
            || (maxStopPts > 0 && risk > maxStopPts);
          const stopTooTight = minStopAtr > 0 && Number.isFinite(atrVal) && atrVal > 0 && risk < minStopAtr * atrVal;

          if (Number.isFinite(risk) && risk > 0) {
            if (stopTooWide || stopTooTight) {
              if (onlyFirst) lastSignalDate = mp.dateKey;
            } else {
              lastSignalDate = mp.dateKey;
              const refRisk = keepOrigTarget && rawRisk > 0 ? rawRisk : risk;
              let baseTpR = tpR;
              if (useTightStretch && Number.isFinite(atrVal) && atrVal > 0) {
                const sAtr = refRisk / atrVal;
                if (sAtr < stretchStartAtr) {
                  baseTpR = Math.min(stretchMaxR, tpR + stretchSlopeR * (stretchStartAtr - sAtr));
                }
              }
              let target = entry + candDir * baseTpR * refRisk;
              if (round2Decimals) target = roundDirectionalPrice(target, candDir);
              const effTpR = risk > 0 ? (candDir * (target - entry)) / risk : baseTpR;
              const riskPct = (100.0 * risk) / entry;
              const gapWidth = candGh - candGl;
              const gapAtr = Number.isFinite(atrVal) && atrVal > 0 ? gapWidth / atrVal : null;

              let agree = 0;
              let agreeKnown = 0;
              if (Number.isFinite(ema15[barIdx])) {
                agreeKnown++;
                if (candDir > 0 ? bar.c > ema15[barIdx] : bar.c < ema15[barIdx]) agree++;
              }
              if (Number.isFinite(ema1h[barIdx])) {
                agreeKnown++;
                if (candDir > 0 ? bar.c > ema1h[barIdx] : bar.c < ema1h[barIdx]) agree++;
              }
              if (Number.isFinite(ema4h[barIdx])) {
                agreeKnown++;
                if (candDir > 0 ? bar.c > ema4h[barIdx] : bar.c < ema4h[barIdx]) agree++;
              }

              const primary = evaluateForwardTrade(bars15m, barIdx, candDir, entry, stop, target, risk, maxHoldBars, feeRatePerSide, false, morningCutoffHour, swapRatePer4h, sessPartsFn);
              const nextBarOpen = evaluateForwardTrade(bars15m, barIdx, candDir, entry, stop, target, risk, maxHoldBars, feeRatePerSide, true, morningCutoffHour, swapRatePer4h, sessPartsFn);
              const cap48h = evaluateForwardTrade(bars15m, barIdx, candDir, entry, stop, target, risk, maxHoldBars, feeRatePerSide, false, null, swapRatePer4h);
              const uncapped = evaluateForwardTrade(bars15m, barIdx, candDir, entry, stop, target, risk, null, feeRatePerSide, false, null, swapRatePer4h);

              const exitTimePt = primary.exitIdx != null
                ? vancouverParts(bars15m[primary.exitIdx].t + (primary.status === "TIME_6AM" ? 15 * 60_000 : 0)).label
                : null;
              const swept24h = Boolean(prior24hKnown && (candDir > 0 ? sessSwingLow < prior24hLow : sessSwingHigh > prior24hHigh));
              const baseGradeInfo = gradeAsianFvgSignal(mp.hour, mp.minute, agree, mktKey, false);
              const useMetalSweep = opts.metalSweepBoost !== false;
              const gradeInfo = gradeAsianFvgSignal(mp.hour, mp.minute, agree, mktKey, useMetalSweep && swept24h);
              const sweepPromoted = Boolean(useMetalSweep && swept24h && gradeInfo.riskMult > baseGradeInfo.riskMult + 1e-6);

              signals.push({
                barIdx,
                t: bar.t,
                timePt: vpDisp.label,
                sessionTime: mp.label,
                dateKey: mp.dateKey,
                direction: candDir > 0 ? "LONG" : "SHORT",
                dir: candDir,
                entry,
                stop,
                target,
                tpR: effTpR,
                grade: gradeInfo.grade,
                gradeMult: gradeInfo.riskMult,
                baseGrade: baseGradeInfo.grade,
                baseGradeMult: baseGradeInfo.riskMult,
                swept24h,
                sweepPromoted,
                risk,
                riskPct,
                gapLow: candGl,
                gapHigh: candGh,
                gapWidth,
                gapFormBar: barIdx,
                gapAge: 0,
                beyondPts: gapWidth,
                beyondAtr: gapAtr,
                gapAtr,
                atr14: Number.isFinite(atrVal) ? atrVal : null,
                emaAgree: agree,
                emaKnown: agreeKnown,
                status: primary.status,
                exitTimePt,
                exitPrice: primary.exitPrice,
                rawR: primary.rawR,
                netR: primary.netR,
                ambiguousSameBar: primary.ambiguousSameBar,
                delayRawR: nextBarOpen.rawR,
                delayNetR: nextBarOpen.netR,
                delayStatus: nextBarOpen.status,
                hold48hNetR: cap48h.netR,
                hold48hStatus: cap48h.status,
                uncappedRawR: uncapped.rawR,
                uncappedStatus: uncapped.status,
              });
            }
          }
        }
      }
    }

    const lastIdx = bars15m.length - 1;
    const lastBar = lastIdx >= 0 ? bars15m[lastIdx] : null;
    return {
      signals,
      activeGaps: [],
      latest: lastBar
        ? {
            t: lastBar.t,
            timePt: vancouverParts(lastBar.t).label,
            close: lastBar.c,
            atr14: Number.isFinite(atr14[lastIdx]) ? atr14[lastIdx] : null,
            ema15: Number.isFinite(ema15[lastIdx]) ? ema15[lastIdx] : null,
            ema1h: Number.isFinite(ema1h[lastIdx]) ? ema1h[lastIdx] : null,
            ema4h: Number.isFinite(ema4h[lastIdx]) ? ema4h[lastIdx] : null,
            inSession: inMktSess(lastBar.t),
          }
        : null,
    };
  }

  function gradeAsianFvgSignal(hourOrTimePt, minute = null, emaAgree = 0, marketKey = "", swept24h = false) {
    const mkt = String(marketKey || "").toUpperCase();
    let hr = 18;
    let mn = 0;
    if (typeof hourOrTimePt === "string") {
      const trimmed = hourOrTimePt.trim();
      if (isMetalMarketKey(mkt) && /^\d{4}-\d{2}-\d{2}[T\s]\d{1,2}:\d{2}/.test(trimmed)) {
        const ms = parseBcLabelToMs(trimmed);
        if (ms > 0) {
          const lp = laParts(ms);
          hr = lp.hour;
          mn = lp.minute;
        }
      } else {
        const mt = trimmed.match(/(\d{1,2}):(\d{2})/);
        if (mt) {
          hr = Number(mt[1]);
          mn = Number(mt[2]);
        }
      }
    } else if (Number.isFinite(Number(hourOrTimePt))) {
      hr = Number(hourOrTimePt);
      mn = Number.isFinite(Number(minute)) ? Number(minute) : 0;
    }
    const agree = Number(emaAgree || 0);
    let out;
    if (mkt === "CRYPTO") {
      out = { grade: "A", riskMult: 1.0 };
    } else if (mkt === "INTC") {
      if (agree >= 3) out = { grade: "A+", riskMult: 1.35 };
      else if (agree === 2 || agree === 0) out = { grade: "A", riskMult: 1.0 };
      else out = { grade: "B", riskMult: 0.75 };
    } else {
      const isPrime = hr * 60 + mn <= 19 * 60;
      if (!isPrime) out = { grade: "C", riskMult: 0.5 };
      else if (agree >= 3) out = { grade: "A+", riskMult: 1.5 };
      else if (agree === 2 || agree === 0) out = { grade: "A", riskMult: 1.0 };
      else out = { grade: "B", riskMult: 0.75 };
    }
    if (Boolean(swept24h) && METAL_US_CLOCK_KEYS.has(mkt)) {
      return { grade: "A+", riskMult: 1.5 };
    }
    return out;
  }

  const ALERT_POOL_SYMS = [
    "GOLD", "SILVER", "INTC", "CRWV", "NBIS", "GOOGL", "MU", "TSLA", "NVDA",
    "ETH", "BTC", "SOL", "XRP", "BNB", "ADA", "AVAX", "LINK", "SUI", "LTC",
    "DOT", "NEAR", "APT", "ARB", "OP", "AAVE", "UNI", "TRX", "HYPE", "BCH",
    "XLM", "ATOM", "INJ", "RENDER", "TAO",
  ];
  const ALERT_SYM_ALIASES = { XAUUSD: "GOLD", XAGUSD: "SILVER" };
  const ALERT_SYM_SET = new Set(ALERT_POOL_SYMS);

  function normAlertSym(rawSym) {
    const clean = String(rawSym || "").trim().toUpperCase()
      .replace(/^(?:HIP3XYZ|BYBIT):/, "")
      .replace(/(?:USDC\.P|USDT\.P)$/, "");
    const mapped = ALERT_SYM_ALIASES[clean] || clean;
    return ALERT_SYM_SET.has(mapped) ? mapped : null;
  }

  function parseTradingViewAlert(rawText) {
    if (!rawText || typeof rawText !== "string") return null;
    const text = rawText.trim();
    if (!text) return null;

    const stage = /TIME EXIT/i.test(text)
      ? "TIME_EXIT"
      : /EARLY WARNING|UNCONFIRMED/i.test(text)
        ? "UNCONFIRMED"
        : /CONFIRMED/i.test(text)
          ? "CONFIRMED"
          : "UNKNOWN";
    const dirMatch = text.match(/\b(LONG|SHORT)\b/i);
    const direction = dirMatch ? dirMatch[1].toUpperCase() : null;

    let market = null;
    for (const bm of text.matchAll(/\[\s*([A-Za-z0-9:.]+?)\s*\]/g)) {
      const m = normAlertSym(bm[1]);
      if (m) {
        market = m;
        break;
      }
    }
    if (!market) {
      const pat = new RegExp(`(?:HIP3XYZ:|BYBIT:)?\\b(${ALERT_POOL_SYMS.join("|")}|XAUUSD|XAGUSD)(?:USDC\\.P|USDT\\.P)?\\b`, "i");
      const m = text.match(pat);
      if (m) market = normAlertSym(m[1]);
    }

    const num = (re) => {
      const m = text.match(re);
      return m ? Number(m[1]) : null;
    };

    const entry = num(/(?:Orig\s+|Est\.\s*)?Entry\s+([0-9]+(?:\.[0-9]+)?)/i);
    const stop = num(/(?:Est\.\s*)?Stop\s+([0-9]+(?:\.[0-9]+)?)/i);
    const target = num(/(?:Est\.\s*)?Target\s+([0-9]+(?:\.[0-9]+)?)/i);
    const exitPrice = num(/close trade now at\s+([0-9]+(?:\.[0-9]+)?)/i);
    const riskPts = num(/(?:Est\.\s*)?Risk\s+([0-9]+(?:\.[0-9]+)?)\s*pts/i);
    const riskPct = num(/Risk\s+[0-9.]+\s*pts\s*\(([0-9]+(?:\.[0-9]+)?)%\)/i);
    const emaAgree = num(/EMA\s*agree\s+([0-3])\/3/i);
    const gradeMatch = text.match(/\[Grade\s+(?:(A|B|C)\s*(?:->|→)\s*)?(A\+|A|B|C)(?:\s*\|\s*([\d.]+)x)?[^\]]*\]/i);
    const beyondAtr = num(/(?:Beyond\s*gap|Gap\s*size)\s+(-?[0-9]+(?:\.[0-9]+)?)\s*ATR/i);
    const timeMatch = text.match(/(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2})/);

    return {
      stage,
      direction,
      market,
      entry,
      stop,
      target,
      exitPrice,
      riskPts,
      riskPct,
      emaAgree,
      grade: gradeMatch ? gradeMatch[2].toUpperCase() : null,
      baseGrade: gradeMatch && gradeMatch[1] ? gradeMatch[1].toUpperCase() : null,
      gradeMult: gradeMatch && gradeMatch[3] ? Number(gradeMatch[3]) : null,
      swept24h: Boolean((gradeMatch && gradeMatch[1]) || /\b24h\s*sweep\b/i.test(text)),
      beyondAtr,
      signalTime: timeMatch ? timeMatch[1] : null,
    };
  }

  return {
    vancouverParts,
    laParts,
    marketParts,
    isMetalMarketKey,
    isMarketInAsianSession,
    isInAsianSession,
    normalizeCandle,
    computeEmaSeries,
    computeAtrSeries,
    mapHtfEmaTo15m,
    runAsianIfvgSimulation,
    runAsianFvgSimulation,
    roundDirectionalPrice,
    gradeAsianFvgSignal,
    parseTradingViewAlert,
  };
});
