import test from "node:test";
import assert from "node:assert/strict";
import {
  vancouverParts,
  laParts,
  isMarketInAsianSession,
  isInAsianSession,
  computeEmaSeries,
  computeAtrSeries,
  mapHtfEmaTo15m,
  runAsianIfvgSimulation,
  runAsianFvgSimulation,
  gradeAsianFvgSignal,
  parseTradingViewAlert,
} from "../engine.mjs";

const MIN15 = 15 * 60_000;

function makeBar(t, o, h, l, c) {
  return { t, o, h, l, c, v: 100 };
}

test("Session and DST boundaries in America/Vancouver (Sun-Thu 17:00-21:00)", () => {
  // Dec 20, 2026 is Sunday (America/Vancouver = UTC-7)
  const sun1645 = Date.parse("2026-12-20T23:45:00Z"); // Sun 16:45 BC (15:45 LA)
  const sun1700 = Date.parse("2026-12-21T00:00:00Z"); // Sun 17:00 BC (16:00 LA -> Stocks/Crypto ON, Metals OFF)
  const sun2045 = Date.parse("2026-12-21T03:45:00Z"); // Sun 20:45 BC (19:45 LA -> both ON)
  const sun2100 = Date.parse("2026-12-21T04:00:00Z"); // Sun 21:00 BC (20:00 LA -> Stocks/Crypto OFF, Metals ON)
  const sun2200 = Date.parse("2026-12-21T05:00:00Z"); // Sun 22:00 BC (21:00 LA -> both OFF)
  const thu2045 = Date.parse("2026-12-25T03:45:00Z"); // Thu 20:45 BC
  const fri1700 = Date.parse("2026-12-26T00:00:00Z"); // Fri 17:00 BC
  const sat1800 = Date.parse("2026-12-27T01:00:00Z"); // Sat 18:00 BC

  assert.equal(isInAsianSession(sun1645), false);
  assert.equal(isInAsianSession(sun1700), true);
  assert.equal(isInAsianSession(sun2045), true);
  assert.equal(isMarketInAsianSession(sun2100, "INTC"), false);
  assert.equal(isMarketInAsianSession(sun2100, "GOLD"), true);
  assert.equal(isInAsianSession(sun2200), false);
  assert.equal(isInAsianSession(thu2045), true);
  assert.equal(isInAsianSession(fri1700), false);
  assert.equal(isInAsianSession(sat1800), false);

  // Jul 19, 2026 is Sunday (PDT = UTC-7)
  const julSun1645 = Date.parse("2026-07-19T23:45:00Z"); // Sun 16:45 PDT
  const julSun1700 = Date.parse("2026-07-20T00:00:00Z"); // Sun 17:00 PDT
  const julSun2045 = Date.parse("2026-07-20T03:45:00Z"); // Sun 20:45 PDT
  const julSun2100 = Date.parse("2026-07-20T04:00:00Z"); // Sun 21:00 PDT
  assert.equal(isInAsianSession(julSun1645), false);
  assert.equal(isInAsianSession(julSun1700), true);
  assert.equal(isInAsianSession(julSun2045), true);
  assert.equal(isInAsianSession(julSun2100), false);
});

test("Gap non-mitigation, full swing wick stop, and 2R target", () => {
  // Start Sunday 16:30 PST (Dec 20, 2026 -> 2026-12-21T00:30:00Z)
  const t0 = Date.parse("2026-12-21T00:30:00Z");
  const bars = [
    // Bearish FVG formed on bar 2: bar0.l = 105, bar2.h = 100 -> gap [100, 105], swingH = 110
    makeBar(t0 + 0 * MIN15, 108, 110, 105, 106), // 16:30 (out)
    makeBar(t0 + 1 * MIN15, 106, 107, 99, 100),  // 16:45 (out)
    makeBar(t0 + 2 * MIN15, 100, 100, 96, 98),   // 17:00 (in) -> forms bearish FVG [100, 105], swingL = 96
    // Bar 3: trades INTO gap (high 104, close 103) — MUST NOT mitigate/remove gap! Also pushes low to 94
    makeBar(t0 + 3 * MIN15, 98, 104, 94, 103),   // 17:15 (in)
    // Bar 4: closes ABOVE gap high 105 (close 107) -> inverts bearish FVG to LONG!
    makeBar(t0 + 4 * MIN15, 103, 108, 102, 107), // 17:30 (in)
    // Bar 5: hits 2R target
    makeBar(t0 + 5 * MIN15, 107, 135, 106, 134), // 17:45 (in)
  ];

  const res = runAsianIfvgSimulation(bars, [], [], { atrPeriod: 2 });
  assert.equal(res.signals.length, 1);
  const sig = res.signals[0];
  assert.equal(sig.direction, "LONG");
  assert.equal(sig.entry, 107);
  // Stop must be 94 (swing low from bar 1..4 including bar 3's wick, NOT bar 2's 96)
  assert.equal(sig.stop, 94);
  assert.equal(sig.risk, 13);
  assert.equal(sig.target, 107 + 2 * 13); // 133
  assert.equal(sig.beyondPts, 2); // 107 - 105
  assert.ok(sig.beyondAtr > 0);
  assert.equal(sig.status, "WIN");
  assert.equal(sig.rawR, 2);
});

test("Widest gap wins on same candle, and only first signal per session counts", () => {
  const t0 = Date.parse("2026-12-21T00:00:00Z"); // Sun 16:00 PST
  const bars = [
    // Narrow bearish FVG: [100, 102] (width 2)
    makeBar(t0 + 0 * MIN15, 104, 105, 102, 103),
    makeBar(t0 + 1 * MIN15, 103, 103, 99, 100),
    makeBar(t0 + 2 * MIN15, 100, 100, 98, 99),
    // Wide bearish FVG: [90, 96] (width 6)
    makeBar(t0 + 3 * MIN15, 99, 99, 96, 97),
    makeBar(t0 + 4 * MIN15, 97, 97, 89, 90),     // 17:00
    makeBar(t0 + 5 * MIN15, 90, 90, 88, 89),     // 17:15 -> bearish FVG [90, 96]
    // Bar 6 (17:30): closes at 105 -> inverts BOTH gaps; widest (width 6) must win!
    makeBar(t0 + 6 * MIN15, 89, 106, 89, 105),
    // Bar 7 (17:45): forms a new bullish FVG [106, 110] and bar 9 inverts it -> must be ignored (onlyFirst)
    makeBar(t0 + 7 * MIN15, 105, 112, 105, 111),
    makeBar(t0 + 8 * MIN15, 111, 115, 110, 114),
    makeBar(t0 + 9 * MIN15, 114, 114, 104, 104),
  ];

  const res = runAsianIfvgSimulation(bars);
  assert.equal(res.signals.length, 1);
  assert.equal(res.signals[0].gapWidth, 6);
  assert.equal(res.signals[0].direction, "LONG");
});

test("Gap expires after 192 bars (48h) and does not invert on bar 193", () => {
  const t0 = Date.parse("2026-12-19T00:00:00Z");
  const bars = [
    makeBar(t0 + 0 * MIN15, 105, 106, 104, 104),
    makeBar(t0 + 1 * MIN15, 104, 104, 99, 100),
    makeBar(t0 + 2 * MIN15, 100, 100, 98, 99), // formBar = 2, bearish FVG [100, 104]
  ];
  for (let i = 3; i <= 194; i++) {
    bars.push(makeBar(t0 + i * MIN15, 99, 101, 98, 99));
  }
  // Bar index 195: bar_index - formBar = 193 > 192 -> expired even if in session and closes above 104
  const sun1700 = Date.parse("2026-12-21T01:00:00Z");
  bars.push(makeBar(sun1700, 99, 106, 99, 106));

  const res = runAsianIfvgSimulation(bars);
  assert.equal(res.signals.length, 0);
});

test("HTF EMA50 mapping has zero lookahead", () => {
  const t0 = Date.parse("2026-12-21T00:00:00Z"); // 00:00Z
  const bars1h = [];
  for (let h = 0; h < 55; h++) {
    bars1h.push(makeBar(t0 + h * 60 * 60_000, 100 + h, 101 + h, 99 + h, 100 + h));
  }
  // 15m bar at 51h + 15m closes at 51h + 30m -> must NOT see bar1h[51] (which closes at 52h)
  const bars15m = [
    makeBar(t0 + 51 * 60 * 60_000 + 15 * 60_000, 150, 151, 149, 150),
    makeBar(t0 + 51 * 60 * 60_000 + 45 * 60_000, 151, 152, 150, 151), // closes at 52h -> sees bar1h[51]
  ];
  const mapped = mapHtfEmaTo15m(bars15m, bars1h, 60, 50);
  const ema1hRaw = computeEmaSeries(bars1h.map((b) => b.c), 50);
  assert.equal(mapped[0], ema1hRaw[50]);
  assert.equal(mapped[1], ema1hRaw[51]);
});

test("parseTradingViewAlert parses CONFIRMED and UNCONFIRMED alerts", () => {
  const confirmed = `CONFIRMED Asian IFVG LONG HIP3XYZ:INTCUSDC.P
Entry 24.50  Stop 24.10  Target 25.30 (2R)
Risk 0.40 pts (1.63%)  EMA agree 2/3  Beyond gap 0.42 ATR
2026-12-20 18:15 America/Vancouver - market entry now, keep stop/target at signal levels`;
  const p1 = parseTradingViewAlert(confirmed);
  assert.equal(p1.stage, "CONFIRMED");
  assert.equal(p1.direction, "LONG");
  assert.equal(p1.market, "INTC");
  assert.equal(p1.entry, 24.5);
  assert.equal(p1.stop, 24.1);
  assert.equal(p1.target, 25.3);
  assert.equal(p1.emaAgree, 2);
  assert.equal(p1.beyondAtr, 0.42);
  assert.equal(p1.signalTime, "2026-12-20 18:15");

  const early = `EARLY WARNING (UNCONFIRMED) Asian IFVG potential SHORT HIP3XYZ:GOLDUSDC.P
Price crossed gap edge, candle not closed yet - may fail if it closes back inside. Open Breakout and wait for CONFIRMED alert.
Est. entry 2650.5  Est. stop 2662.0  Est. target 2627.5 (2R)
Est. risk 11.5 pts (0.43%)  EMA agree 1/3  Beyond gap 0.15 ATR`;
  const p2 = parseTradingViewAlert(early);
  assert.equal(p2.stage, "UNCONFIRMED");
  assert.equal(p2.direction, "SHORT");
  assert.equal(p2.market, "GOLD");
  assert.equal(p2.entry, 2650.5);
  assert.equal(p2.stop, 2662.0);
  assert.equal(p2.target, 2627.5);
  assert.equal(p2.emaAgree, 1);
  assert.equal(p2.beyondAtr, 0.15);
});

test("runAsianFvgSimulation enters on Candle 3 close with 17:00 open stop and 2R target", () => {
  const t0 = Date.parse("2026-12-21T00:00:00Z"); // Sun 17:00 PT
  const bars = [
    makeBar(t0 + 0 * MIN15, 100, 103, 98, 101),  // 17:00 open candle (low=98)
    makeBar(t0 + 1 * MIN15, 101, 110, 101, 109), // 17:15 displacement
    makeBar(t0 + 2 * MIN15, 109, 112, 106, 111), // 17:30 Candle 3 confirms bullish FVG [103..106]
    makeBar(t0 + 3 * MIN15, 111, 138, 110, 137), // 17:45 hits 2R target (111 + 2*(111-98) = 137)
  ];
  const res = runAsianFvgSimulation(bars, [], [], { atrPeriod: 2, minGapAtr: 0.3 });
  assert.equal(res.signals.length, 1);
  assert.equal(res.signals[0].direction, "LONG");
  assert.equal(res.signals[0].entry, 111);
  assert.equal(res.signals[0].stop, 98);
  assert.equal(res.signals[0].target, 137);
  assert.equal(res.signals[0].status, "WIN");

  const pFvg = parseTradingViewAlert(`CONFIRMED Asian FVG LONG HIP3XYZ:GOLDUSDC.P
Entry 3681.60  Stop 3658.00  Target 3728.80 (2R)
Risk 23.60 pts (0.64%)  EMA agree 2/3  Gap size 1.30 ATR
2026-12-16 19:15 America/Vancouver - enter now on next candle open`);
  assert.equal(pFvg.stage, "CONFIRMED");
  assert.equal(pFvg.market, "GOLD");
  assert.equal(pFvg.entry, 3681.6);
  assert.equal(pFvg.beyondAtr, 1.3);
});

test("runAsianFvgSimulation blocks stops wider than maxStopAtr and closes open trades at 6:00 a.m. PT", () => {
  const t0 = Date.parse("2026-12-21T00:00:00Z"); // Sun 17:00 PT
  // 1) Wide stop (> 4.0 x ATR) must be skipped and consume the session when onlyFirst=true
  const wideBars = [
    makeBar(t0 + 0 * MIN15, 100, 101, 80, 99),   // 17:00 open candle (low=80)
    makeBar(t0 + 1 * MIN15, 99, 102, 99, 101),   // 17:15
    makeBar(t0 + 2 * MIN15, 101, 105, 103, 104), // 17:30 bullish FVG [101..103], risk = 104-80 = 24 (> 4x ATR)
    makeBar(t0 + 3 * MIN15, 104, 108, 106, 107), // 17:45 second FVG should also be skipped
  ];
  const resWide = runAsianFvgSimulation(wideBars, [], [], { atrPeriod: 2, minGapAtr: 0.1, maxStopAtr: 2.0, morningCutoffHour: 6 });
  assert.equal(resWide.signals.length, 0);

  // 2) Overnight trade that hits neither SL nor 2R TP closes at 06:00 PT (close of 05:45 bar)
  const bars = [
    makeBar(t0 + 0 * MIN15, 100, 102, 98, 101),  // 17:00 open candle (low=98)
    makeBar(t0 + 1 * MIN15, 101, 104, 101, 103), // 17:15
    makeBar(t0 + 2 * MIN15, 103, 106, 103, 105), // 17:30 bullish FVG [102..103], entry=105, stop=98, risk=7, target=119
  ];
  // Fill bars from 17:45 PT (bar 3) through 05:45 PT (bar 51, which closes at 06:00 PT)
  for (let k = 3; k <= 51; k++) {
    const closeVal = k === 51 ? 112 : 106; // +1R at 06:00 PT
    bars.push(makeBar(t0 + k * MIN15, 106, 113, 104, closeVal));
  }
  const res6am = runAsianFvgSimulation(bars, [], [], { atrPeriod: 2, minGapAtr: 0.1, maxStopAtr: 4.0, morningCutoffHour: 6, feeRatePerSide: 0 });
  assert.equal(res6am.signals.length, 1);
  assert.equal(res6am.signals[0].status, "TIME_6AM");
  assert.equal(res6am.signals[0].exitPrice, 112);
  assert.equal(res6am.signals[0].rawR, 1.0);
  assert.ok(res6am.signals[0].exitTimePt.endsWith("06:00"));
});

test("runAsianFvgSimulation supports Tight-Stop Stretch and minStopAtr filter", () => {
  const t0 = Date.parse("2026-12-21T00:00:00Z"); // Sun 17:00 PT
  const bars = [
    makeBar(t0 + 0 * MIN15, 100, 102, 99, 101),  // 17:00 open candle (TR=3, low=99)
    makeBar(t0 + 1 * MIN15, 101, 105, 101, 104), // 17:15 TR=4, ATR2=3.5
    makeBar(t0 + 2 * MIN15, 104, 107, 103, 105), // 17:30 bullish FVG [102..103], ATR2=(3.5+4)/2=3.75, entry=105, stop=99, risk=6, sAtr=1.6
    makeBar(t0 + 3 * MIN15, 105, 125, 105, 124), // 17:45 hits stretched target (2.0 + 0.5*(3.0-1.6) = 2.7R -> 105 + 2.7*6 = 121.2)
  ];
  const resStretch = runAsianFvgSimulation(bars, [], [], {
    atrPeriod: 2,
    minGapAtr: 0.1,
    useTightStretch: true,
    stretchStartAtr: 3.0,
    stretchSlopeR: 0.5,
    stretchMaxR: 3.5,
    feeRatePerSide: 0,
  });
  assert.equal(resStretch.signals.length, 1);
  assert.ok(Math.abs(resStretch.signals[0].tpR - 2.7) < 1e-6);
  assert.equal(resStretch.signals[0].status, "WIN");
  assert.ok(Math.abs(resStretch.signals[0].rawR - 2.7) < 1e-6);

  const resMinStop = runAsianFvgSimulation(bars, [], [], {
    atrPeriod: 2,
    minGapAtr: 0.1,
    minStopAtr: 2.0, // sAtr=1.6 < 2.0 -> must be skipped
  });
  assert.equal(resMinStop.signals.length, 0);
});

test("runAsianFvgSimulation waitCandles=1 skips 17:30 fakeout and stopCandle=1715 anchors SL to 17:15 bar", () => {
  const t0 = Date.parse("2026-12-21T00:00:00Z"); // Sun 17:00 PT
  const bars = [
    makeBar(t0 + 0 * MIN15, 100, 101, 99, 100),  // 17:00 open candle (low=99)
    makeBar(t0 + 1 * MIN15, 100, 103, 97, 102),  // 17:15 second candle (low=97)
    makeBar(t0 + 2 * MIN15, 102, 106, 102, 105), // 17:30 immediate [17:00,17:15,17:30] bullish FVG -> skipped by waitCandles=1
    makeBar(t0 + 3 * MIN15, 105, 109, 104, 108), // 17:45 [17:15,17:30,17:45] bullish FVG (104 > 103) -> taken!
  ];
  const res = runAsianFvgSimulation(bars, [], [], {
    atrPeriod: 2,
    minGapAtr: 0.1,
    maxStopAtr: 4.0,
    waitCandles: 1,
    stopCandle: "1715",
    feeRatePerSide: 0,
  });
  assert.equal(res.signals.length, 1);
  assert.equal(res.signals[0].entry, 108);
  assert.equal(res.signals[0].stop, 97); // 17:15 low, not 17:00 low (99)
  assert.equal(res.signals[0].target, 130);
});

test("runAsianFvgSimulation supports closer_1700_c1 and further_1715_c1 rotating stops", () => {
  const t0 = Date.parse("2026-12-21T00:00:00Z"); // Sun 17:00 PT
  const bars = [
    makeBar(t0 + 0 * MIN15, 100, 101, 95, 100),  // 17:00 open candle (low=95)
    makeBar(t0 + 1 * MIN15, 100, 103, 98, 102),  // 17:15 second candle (low=98, FVG C1 low=98)
    makeBar(t0 + 2 * MIN15, 102, 105, 101, 104), // 17:30 skipped by waitCandles=1
    makeBar(t0 + 3 * MIN15, 104, 109, 104, 108), // 17:45 [17:15,17:30,17:45] bullish FVG (104 > 103), C1=98, 1700=95
  ];
  const resCloser = runAsianFvgSimulation(bars, [], [], {
    atrPeriod: 2,
    minGapAtr: 0.1,
    maxStopAtr: 10.0,
    waitCandles: 1,
    stopCandle: "closer_1700_c1",
    feeRatePerSide: 0,
  });
  assert.equal(resCloser.signals.length, 1);
  assert.equal(resCloser.signals[0].stop, 98); // closer of (95 vs 98) = 98

  const resFurther = runAsianFvgSimulation(bars, [], [], {
    atrPeriod: 2,
    minGapAtr: 0.1,
    maxStopAtr: 10.0,
    waitCandles: 1,
    stopCandle: "further_1715_c1",
    feeRatePerSide: 0,
  });
  assert.equal(resFurther.signals.length, 1);
  assert.equal(resFurther.signals[0].stop, 98);

  // Check further_1715_c1 when 17:15 low (96) is further than C1 low (99)
  const bars2 = [
    makeBar(t0 + 0 * MIN15, 100, 101, 99, 100),  // 17:00
    makeBar(t0 + 1 * MIN15, 100, 102, 96, 101),  // 17:15 (low=96)
    makeBar(t0 + 2 * MIN15, 101, 103, 99, 102),  // 17:30 C1 for 18:00 FVG (low=99)
    makeBar(t0 + 3 * MIN15, 102, 104, 101, 103), // 17:45
    makeBar(t0 + 4 * MIN15, 103, 108, 104, 107), // 18:00 bullish FVG (104 > 103), C1=99, 1715=96
  ];
  const resFurther2 = runAsianFvgSimulation(bars2, [], [], {
    atrPeriod: 2,
    minGapAtr: 0.1,
    maxStopAtr: 10.0,
    waitCandles: 1,
    stopCandle: "further_1715_c1",
    feeRatePerSide: 0,
  });
  assert.equal(resFurther2.signals.length, 1);
  assert.equal(resFurther2.signals[0].stop, 96); // further of (96 vs 99) = 96
});

test("1700_c1_min06 and closer_1700_c1_min06 fall back to wider wick when stop is < 0.6 ATR", () => {
  const t0 = Date.UTC(2026, 2, 16, 0, 0, 0); // 17:00 PT (UTC-7)
  const MIN15 = 15 * 60 * 1000;
  // Bars with ATR ~ 2.0, 17:00 low = 104.5 (0.25 ATR below entry 105.0 -> < 0.6 ATR), C1 low = 102.0 (1.5 ATR below)
  const bars = [
    makeBar(t0 + 0 * MIN15, 105, 106.5, 104.5, 105.2), // 17:00 C1 (low=104.5)
    makeBar(t0 + 1 * MIN15, 105.2, 106.8, 102.0, 106.0), // 17:15
    makeBar(t0 + 2 * MIN15, 106.0, 107.0, 105.8, 106.5), // 17:30 -> Wait, C1 is 17:00 so 17:30 FVG needs low > 17:00 high (106.5)
  ];
  // Build clean scenario: 17:00 low=104.5, 17:15 low=102.0, 17:30 C1=102.0, 17:45 C2, 18:00 C3 entry=105.0
  const barsMin06 = [
    makeBar(t0 + 0 * MIN15, 105.0, 105.5, 104.6, 105.0), // 17:00 (low=104.6, range 0.9)
    makeBar(t0 + 1 * MIN15, 105.0, 105.5, 102.0, 103.0), // 17:15 (C1 low=102.0, range 3.5)
    makeBar(t0 + 2 * MIN15, 103.0, 105.0, 102.8, 104.2), // 17:30 (overlaps 17:00 low, no bearish FVG)
    makeBar(t0 + 3 * MIN15, 104.2, 106.5, 105.6, 105.7), // 17:45 (17:15 high=105.5 < 17:45 low=105.6 -> bullish FVG! entry=105.7 -> 1.1 < 0.6*ATR)
  ];
  const res1700Fallback = runAsianFvgSimulation(barsMin06, [], [], {
    atrPeriod: 2,
    minGapAtr: 0.01,
    maxStopAtr: 10.0,
    waitCandles: 0,
    stopCandle: "1700_c1_min06",
    feeRatePerSide: 0,
  });
  assert.equal(res1700Fallback.signals.length, 1);
  assert.equal(res1700Fallback.signals[0].stop, 102.0);

  const resCloserFallback = runAsianFvgSimulation(barsMin06, [], [], {
    atrPeriod: 2,
    minGapAtr: 0.01,
    maxStopAtr: 10.0,
    waitCandles: 0,
    stopCandle: "closer_1700_c1_min06",
    feeRatePerSide: 0,
  });
  assert.equal(resCloserFallback.signals.length, 1);
  assert.equal(resCloserFallback.signals[0].stop, 102.0);
});

test("gradeAsianFvgSignal applies asset-aware A+/A/B/C multipliers and parses [Grade ...] alerts", () => {
  assert.deepEqual(gradeAsianFvgSignal(18, 15, 3, "SILVER"), { grade: "A+", riskMult: 1.5 });
  assert.deepEqual(gradeAsianFvgSignal(19, 0, 2, "CRWV"), { grade: "A", riskMult: 1.0 });
  assert.deepEqual(gradeAsianFvgSignal(18, 15, 0, "GOLD"), { grade: "A", riskMult: 1.0 });
  assert.deepEqual(gradeAsianFvgSignal("2026-12-21 18:30", null, 1, "NBIS"), { grade: "B", riskMult: 0.75 });
  assert.deepEqual(gradeAsianFvgSignal(19, 15, 3, "SILVER"), { grade: "C", riskMult: 0.5 });

  // INTC exempt from 19:15+ late penalty
  assert.deepEqual(gradeAsianFvgSignal(19, 45, 3, "INTC"), { grade: "A+", riskMult: 1.35 });
  assert.deepEqual(gradeAsianFvgSignal(20, 15, 2, "INTC"), { grade: "A", riskMult: 1.0 });
  assert.deepEqual(gradeAsianFvgSignal(20, 30, 0, "INTC"), { grade: "A", riskMult: 1.0 });
  assert.deepEqual(gradeAsianFvgSignal(20, 30, 1, "INTC"), { grade: "B", riskMult: 0.75 });

  // Crypto One-Way Heaters already require 3/3 EMA50 -> steady 1.0x
  assert.deepEqual(gradeAsianFvgSignal(19, 45, 3, "CRYPTO"), { grade: "A", riskMult: 1.0 });

  const p = parseTradingViewAlert(`CONFIRMED Asian FVG SHORT HIP3XYZ:SILVERUSDC.P [Grade A+ | 1.5x]
Entry 42.131  Stop 42.300  Target 41.711 (2.49R)
Risk 0.169 pts (0.40%)  EMA agree 3/3  Gap size 0.65 ATR
2026-12-21 18:45 America/Vancouver - enter now on next candle open`);
  assert.equal(p.grade, "A+");
  assert.equal(p.gradeMult, 1.5);
});

test("Fix #2 adds +0.05 ATR cushion outward while keeping Target anchored and rounds 2 decimals directionally", () => {
  // NBIS-style SHORT: C1 high = 94.458, entry = 93.081, ATR ~ 0.65 -> +0.05 ATR ~= 0.0325 -> 94.4905 -> rounded UP = 94.50
  const t0 = Date.parse("2026-12-23T00:00:00Z"); // Tue 17:00 PT
  const bars = [
    makeBar(t0 + 0 * MIN15, 94.2, 94.589, 94.1, 94.3),   // 17:00 open (high=94.589)
    makeBar(t0 + 1 * MIN15, 94.2, 94.458, 93.8, 93.9),   // 17:15 C1 (high=94.458)
    makeBar(t0 + 2 * MIN15, 93.9, 93.95, 93.0, 93.15),   // 17:30 C2 displacement down
    makeBar(t0 + 3 * MIN15, 93.15, 93.3, 92.6, 93.081),  // 17:45 C3 closes bearish FVG (93.3 < 93.8)
  ];
  const sim = runAsianFvgSimulation(bars, [], [], {
    atrPeriod: 2,
    minGapAtr: 0.1,
    maxStopAtr: 10.0,
    stopCandle: "closer_1700_c1_min06",
    stopBufferAtr: 0.05,
    round2Decimals: true,
    useTightStretch: true,
    feeRatePerSide: 0,
  });
  assert.equal(sim.signals.length, 1);
  const sig = sim.signals[0];
  assert.equal(sig.direction, "SHORT");
  assert.ok(sig.stop >= 94.49, `Expected buffered short stop >= 94.49, got ${sig.stop}`);
  assert.equal(Number(sig.stop.toFixed(2)), sig.stop);
  assert.equal(Number(sig.target.toFixed(2)), sig.target);
  assert.ok(Math.abs(sig.stop * 100 - Math.round(sig.stop * 100)) < 1e-6);

  // Unbuffered SHORT reference to prove Target stayed anchored to unbuffered risk (rounded UP to 2 decimals)
  const simNoBuf = runAsianFvgSimulation(bars, [], [], {
    atrPeriod: 2,
    minGapAtr: 0.1,
    maxStopAtr: 10.0,
    stopCandle: "closer_1700_c1_min06",
    stopBufferAtr: 0.0,
    round2Decimals: true,
    useTightStretch: true,
    feeRatePerSide: 0,
  });
  assert.equal(sig.target, simNoBuf.signals[0].target);
  assert.ok(sig.stop > simNoBuf.signals[0].stop);

  // LONG rounds DOWN to 2 decimals for both Stop & Target
  const longBars = [
    makeBar(t0 + 0 * MIN15, 90.0, 90.3, 89.512, 90.1),   // 17:00 open (low=89.512)
    makeBar(t0 + 1 * MIN15, 90.1, 90.4, 89.919, 90.3),   // 17:15 C1 (low=89.919)
    makeBar(t0 + 2 * MIN15, 90.3, 91.2, 90.2, 91.1),     // 17:30 C2
    makeBar(t0 + 3 * MIN15, 91.1, 91.4, 90.7, 91.237),   // 17:45 C3 bullish FVG (90.7 > 90.4)
  ];
  const simLong = runAsianFvgSimulation(longBars, [], [], {
    atrPeriod: 2,
    minGapAtr: 0.1,
    maxStopAtr: 10.0,
    stopCandle: "closer_1700_c1_min06",
    stopBufferAtr: 0.05,
    round2Decimals: true,
    useTightStretch: false,
    feeRatePerSide: 0,
  });
  assert.equal(simLong.signals.length, 1);
  assert.equal(simLong.signals[0].direction, "LONG");
  assert.ok(simLong.signals[0].stop < 89.91);
  assert.equal(Number(simLong.signals[0].stop.toFixed(2)), simLong.signals[0].stop);
  assert.equal(Number(simLong.signals[0].target.toFixed(2)), simLong.signals[0].target);
});

test("v36 Metals 24h swing-sweep promotes GOLD/SILVER only (C/B/A -> A+ 1.50x), detects prior 96-bar sweep, and parses alert tags", () => {
  // 1) gradeAsianFvgSignal promotes GOLD & SILVER (and XAUUSD/XAGUSD) only when swept24h = true
  assert.deepEqual(gradeAsianFvgSignal(19, 30, 3, "GOLD", true), { grade: "A+", riskMult: 1.5 });
  assert.deepEqual(gradeAsianFvgSignal(19, 30, 3, "SILVER", true), { grade: "A+", riskMult: 1.5 });
  assert.deepEqual(gradeAsianFvgSignal(18, 30, 1, "GOLD", true), { grade: "A+", riskMult: 1.5 });
  assert.deepEqual(gradeAsianFvgSignal(18, 15, 2, "SILVER", true), { grade: "A+", riskMult: 1.5 });
  assert.deepEqual(gradeAsianFvgSignal(18, 15, 3, "XAUUSD", true), { grade: "A+", riskMult: 1.5 });
  assert.deepEqual(gradeAsianFvgSignal(19, 30, 3, "XAGUSD", true), { grade: "A+", riskMult: 1.5 });

  // Non-metals ignore swept24h completely
  assert.deepEqual(gradeAsianFvgSignal(19, 30, 3, "INTC", true), { grade: "A+", riskMult: 1.35 });
  assert.deepEqual(gradeAsianFvgSignal(19, 30, 3, "CRWV", true), { grade: "C", riskMult: 0.5 });
  assert.deepEqual(gradeAsianFvgSignal(18, 15, 1, "NBIS", true), { grade: "B", riskMult: 0.75 });
  assert.deepEqual(gradeAsianFvgSignal(18, 15, 3, "CRYPTO", true), { grade: "A", riskMult: 1.0 });

  // Unswept Metals keep normal grade
  assert.deepEqual(gradeAsianFvgSignal(19, 30, 3, "GOLD", false), { grade: "C", riskMult: 0.5 });
  assert.deepEqual(gradeAsianFvgSignal(18, 30, 1, "SILVER", false), { grade: "B", riskMult: 0.75 });

  // 2) runAsianFvgSimulation detects prior 96-bar low/high sweep (sessStartIdx >= 40)
  // Build 48 quiet prior bars between [99..101], then evening session starting 17:00 LA (18:00 BC) sweeps below 99 (low=98.2),
  // and fires a late bullish FVG at 19:15 LA (20:15 BC, normally Grade C 0.5x) -> promoted to A+ 1.5x for GOLD, NOT for CRWV (at 17:00-21:00 BC).
  const sessStartLa = Date.parse("2026-12-22T01:00:00Z"); // Mon 17:00 LA (18:00 BC winter)
  const buildSweepBars = (startMs) => {
    const out = [];
    for (let i = 48; i >= 1; i--) {
      out.push(makeBar(startMs - i * MIN15, 100, 101, 99, 100));
    }
    out.push(makeBar(startMs + 0 * MIN15, 100, 100.5, 98.2, 99.6)); // 17:00 sweeps prior 96-bar low 99.0
    for (let k = 1; k <= 6; k++) {
      out.push(makeBar(startMs + k * MIN15, 99.6, 100.2, 99.2, 99.7)); // 17:15..18:30 quiet
    }
    out.push(makeBar(startMs + 7 * MIN15, 99.7, 100.1, 99.3, 99.8)); // 18:45 C1
    out.push(makeBar(startMs + 8 * MIN15, 99.8, 102.0, 99.7, 101.8)); // 19:00 C2 displacement
    out.push(makeBar(startMs + 9 * MIN15, 101.8, 103.0, 101.0, 102.6)); // 19:15 C3 bullish FVG (101.0 > 100.1)
    return out;
  };
  const barsLongSweep = buildSweepBars(sessStartLa);
  const barsCrwvSweep = buildSweepBars(Date.parse("2026-12-22T00:00:00Z")); // Mon 17:00 BC

  const goldSim = runAsianFvgSimulation(barsLongSweep, [], [], {
    marketKey: "GOLD",
    atrPeriod: 2,
    minGapAtr: 0.2,
    maxStopAtr: 10.0,
    stopCandle: "1700",
    feeRatePerSide: 0,
    metalSweepBoost: true,
  });
  assert.equal(goldSim.signals.length, 1);
  assert.equal(goldSim.signals[0].direction, "LONG");
  assert.equal(goldSim.signals[0].swept24h, true);
  assert.equal(goldSim.signals[0].baseGrade, "C");
  assert.equal(goldSim.signals[0].grade, "A+");
  assert.equal(goldSim.signals[0].gradeMult, 1.5);
  assert.equal(goldSim.signals[0].sweepPromoted, true);

  // Same swept candles on GOLD with metalSweepBoost: false stay at base grade C
  const goldOffSim = runAsianFvgSimulation(barsLongSweep, [], [], {
    marketKey: "GOLD",
    atrPeriod: 2,
    minGapAtr: 0.2,
    maxStopAtr: 10.0,
    stopCandle: "1700",
    feeRatePerSide: 0,
    metalSweepBoost: false,
  });
  assert.equal(goldOffSim.signals[0].swept24h, true);
  assert.equal(goldOffSim.signals[0].sweepPromoted, false);
  assert.equal(goldOffSim.signals[0].grade, "C");
  assert.equal(goldOffSim.signals[0].gradeMult, 0.5);

  // Same swept candles on stock CRWV do NOT promote
  const crwvSim = runAsianFvgSimulation(barsCrwvSweep, [], [], {
    marketKey: "CRWV",
    atrPeriod: 2,
    minGapAtr: 0.2,
    maxStopAtr: 10.0,
    stopCandle: "1700",
    feeRatePerSide: 0,
    metalSweepBoost: true,
  });
  assert.equal(crwvSim.signals[0].swept24h, true);
  assert.equal(crwvSim.signals[0].sweepPromoted, false);
  assert.equal(crwvSim.signals[0].grade, "C");
  assert.equal(crwvSim.signals[0].gradeMult, 0.5);

  // Prior 96-bar high sweep on SHORT SILVER
  const barsShortSweep = [];
  for (let i = 48; i >= 1; i--) {
    barsShortSweep.push(makeBar(sessStartLa - i * MIN15, 50, 51, 49, 50));
  }
  barsShortSweep.push(makeBar(sessStartLa + 0 * MIN15, 50, 51.8, 49.6, 50.4)); // 17:00 LA sweeps prior high 51.0
  for (let k = 1; k <= 6; k++) {
    barsShortSweep.push(makeBar(sessStartLa + k * MIN15, 50.4, 50.8, 49.8, 50.3));
  }
  barsShortSweep.push(makeBar(sessStartLa + 7 * MIN15, 50.3, 50.6, 49.9, 50.2)); // 18:45 LA C1
  barsShortSweep.push(makeBar(sessStartLa + 8 * MIN15, 50.2, 50.3, 48.0, 48.2)); // 19:00 LA C2
  barsShortSweep.push(makeBar(sessStartLa + 9 * MIN15, 48.2, 49.0, 47.2, 47.6)); // 19:15 LA C3 bearish FVG (49.0 < 49.9)
  const silverSim = runAsianFvgSimulation(barsShortSweep, [], [], {
    marketKey: "SILVER",
    atrPeriod: 2,
    minGapAtr: 0.2,
    maxStopAtr: 10.0,
    stopCandle: "1700",
    feeRatePerSide: 0,
    metalSweepBoost: true,
  });
  assert.equal(silverSim.signals.length, 1);
  assert.equal(silverSim.signals[0].direction, "SHORT");
  assert.equal(silverSim.signals[0].swept24h, true);
  assert.equal(silverSim.signals[0].sweepPromoted, true);
  assert.equal(silverSim.signals[0].baseGrade, "C");
  assert.equal(silverSim.signals[0].grade, "A+");
  assert.equal(silverSim.signals[0].gradeMult, 1.5);

  // 3) parseTradingViewAlert parses promoted [Grade C->A+ | 1.5x] [24h SWEEP] tags
  const pSwp = parseTradingViewAlert(`CONFIRMED Top-1 LONG GOLD [Grade C->A+ | 1.5x] [24h SWEEP] (Roster #1 · Heater +4.2R)
Entry 4002.50  Stop 3985.00  Target 4037.50 (2R)
Gap 0.55 ATR - enter now on next candle open`);
  assert.equal(pSwp.stage, "CONFIRMED");
  assert.equal(pSwp.market, "GOLD");
  assert.equal(pSwp.baseGrade, "C");
  assert.equal(pSwp.grade, "A+");
  assert.equal(pSwp.gradeMult, 1.5);
  assert.equal(pSwp.swept24h, true);

  const pSwpArrow = parseTradingViewAlert(`EARLY WARNING (UNCONFIRMED) Asian FVG forming SHORT HIP3XYZ:SILVERUSDC.P [Grade B→A+ | 1.5x] [24h SWEEP]
Wait for 15m candle close to confirm gap stays open.
Est. entry 42.10  Est. stop 42.40  Est. target 41.50 (2R)
Est. risk 0.30 pts (0.71%)  EMA agree 1/3  Gap size 0.45 ATR`);
  assert.equal(pSwpArrow.baseGrade, "B");
  assert.equal(pSwpArrow.grade, "A+");
  assert.equal(pSwpArrow.gradeMult, 1.5);
  assert.equal(pSwpArrow.swept24h, true);
});

test("v37.1 Weekend Signals (includeWeekends=true) unlocks Fri & Sat 17:00-21:00 PT while keeping Sun-Thu default unchanged", () => {
  const fri1700 = Date.parse("2026-12-26T00:00:00Z"); // Fri 17:00 PT
  const sat1700 = Date.parse("2026-12-27T00:00:00Z"); // Sat 17:00 PT
  const sat1800 = Date.parse("2026-12-27T01:00:00Z"); // Sat 18:00 PT
  const sat2100 = Date.parse("2026-12-27T04:00:00Z"); // Sat 21:00 PT

  // Default Sun-Thu unchanged
  assert.equal(isInAsianSession(fri1700), false);
  assert.equal(isInAsianSession(sat1800), false);
  // Weekend mode enabled
  assert.equal(isInAsianSession(fri1700, true), true);
  assert.equal(isInAsianSession(sat1800, true), true);
  assert.equal(isInAsianSession(sat2100, true), false);

  // Build Saturday Dec 26 2026 17:00-18:00 PT bars with a valid bullish FVG
  const satBars = [];
  for (let i = 20; i >= 1; i--) {
    satBars.push(makeBar(sat1700 - i * MIN15, 42.0, 42.2, 41.8, 42.0));
  }
  satBars.push(makeBar(sat1700 + 0 * MIN15, 42.0, 42.2, 41.5, 42.1)); // Sat 17:00 PT
  satBars.push(makeBar(sat1700 + 1 * MIN15, 42.1, 42.3, 41.9, 42.2)); // Sat 17:15 PT C1 (high 42.3)
  satBars.push(makeBar(sat1700 + 2 * MIN15, 42.2, 42.9, 42.1, 42.8)); // Sat 17:30 PT C2
  satBars.push(makeBar(sat1700 + 3 * MIN15, 42.8, 43.2, 42.6, 43.1)); // Sat 17:45 PT C3 bullish FVG (low 42.6 > 42.3)

  const defaultOff = runAsianFvgSimulation(satBars, [], [], { marketKey: "BCH", isCrypto: true, atrPeriod: 2, minGapAtr: 0.2, maxStopAtr: 10, feeRatePerSide: 0 });
  assert.equal(defaultOff.signals.length, 0);

  const silverStillOff = runAsianFvgSimulation(satBars, [], [], { marketKey: "SILVER", atrPeriod: 2, minGapAtr: 0.2, maxStopAtr: 10, feeRatePerSide: 0, includeWeekends: true });
  assert.equal(silverStillOff.signals.length, 0);

  const weekendOn = runAsianFvgSimulation(satBars, [], [], { marketKey: "BCH", isCrypto: true, atrPeriod: 2, minGapAtr: 0.2, maxStopAtr: 10, feeRatePerSide: 0, includeWeekends: true });
  assert.equal(weekendOn.signals.length, 1);
  assert.equal(weekendOn.signals[0].dateKey, 20261226);
  assert.equal(weekendOn.signals[0].direction, "LONG");
});


