import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const OUT_PATH = path.join(ROOT, "data", "earnings_calendar.js");
const STOCKS = ["INTC", "CRWV", "NBIS", "GOOGL", "MU", "TSLA", "NVDA"];

const DEFAULT_TIMING = {
  INTC: "AMC",
  TSLA: "AMC",
  GOOGL: "AMC",
  MU: "AMC",
  NVDA: "AMC",
  CRWV: "AMC",
  NBIS: "BMO",
};

const SEED_ESTIMATED = [
  { sym: "NVDA", startDk: 20270224, endDk: 20270226, timing: "AMC", timingConfirmed: false, estimatedWindow: true, source: "estimated_q1_2027", note: "Estimated late-Feb Q4 window until Nasdaq publishes exact date" },
  { sym: "CRWV", startDk: 20270225, endDk: 20270304, timing: "AMC", timingConfirmed: false, estimatedWindow: true, source: "estimated_q1_2027", note: "Estimated late-Feb/early-Mar Q4 window until Nasdaq publishes exact date" },
  { sym: "MU", startDk: 20270317, endDk: 20270324, timing: "AMC", timingConfirmed: false, estimatedWindow: true, source: "estimated_q1_2027", note: "Estimated mid-Mar Q2 window until Nasdaq publishes exact date" },
];

function dkToUtcMs(dk) {
  const y = Math.floor(dk / 10000);
  const m = Math.floor((dk % 10000) / 100) - 1;
  const d = dk % 100;
  return Date.UTC(y, m, d);
}

function vancouverDk(tsMs = Date.now()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Vancouver",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(tsMs));
  const m = {};
  for (const p of parts) if (p.type !== "literal") m[p.type] = p.value;
  return Number(`${m.year}${m.month}${m.day}`);
}

function loadExisting() {
  try {
    const raw = fs.readFileSync(OUT_PATH, "utf8");
    const m = raw.match(/const cal = (\{[\s\S]*?\n  \});/);
    if (m) return JSON.parse(m[1]);
  } catch (_) {}
  return { events: [] };
}

async function fetchDay(dateStr) {
  const res = await fetch(`https://api.nasdaq.com/api/calendar/earnings?date=${dateStr}`, {
    headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" },
  });
  if (!res.ok) return [];
  const j = await res.json();
  const rows = j?.data?.rows || [];
  return rows.filter((x) => STOCKS.includes(x.symbol));
}

function mapNasdaqTiming(row) {
  const raw = String(row.time || "time-not-supplied");
  if (raw === "time-after-hours") return { timing: "AMC", timingConfirmed: true };
  if (raw === "time-pre-market") return { timing: "BMO", timingConfirmed: true };
  return { timing: DEFAULT_TIMING[row.symbol] || "BMO", timingConfirmed: false };
}

async function main() {
  const existing = loadExisting();
  const todayDk = vancouverDk(Date.now());
  const weekdays = [];
  let cursorMs = Date.now();
  while (weekdays.length < 60) {
    const d = new Date(cursorMs);
    const dow = d.getUTCDay();
    if (dow !== 0 && dow !== 6) {
      weekdays.push(d.toISOString().slice(0, 10));
    }
    cursorMs += 86400_000;
  }

  const confirmedEvents = [];
  for (let i = 0; i < weekdays.length; i += 6) {
    const chunk = weekdays.slice(i, i + 6);
    const results = await Promise.all(
      chunk.map(async (ds) => {
        try {
          const hits = await fetchDay(ds);
          const dk = Number(ds.replace(/-/g, ""));
          return hits.map((h) => {
            const tm = mapNasdaqTiming(h);
            return {
              sym: h.symbol,
              startDk: dk,
              endDk: dk,
              timing: tm.timing,
              timingConfirmed: tm.timingConfirmed,
              estimatedWindow: false,
              rawTime: h.time || "time-not-supplied",
              source: "api.nasdaq.com",
              note: tm.timingConfirmed
                ? `Nasdaq confirmed ${tm.timing}`
                : "Nasdaq time-not-supplied: guarded T-1 evening until time confirmed",
            };
          });
        } catch (_) {
          return [];
        }
      })
    );
    for (const arr of results) confirmedEvents.push(...arr);
  }

  const prevConfirmed = (existing.events || []).filter((e) => !e.estimatedWindow && e.endDk >= todayDk);
  const byKey = new Map();
  for (const e of prevConfirmed) byKey.set(`${e.sym}_${e.startDk}`, e);
  for (const e of confirmedEvents) byKey.set(`${e.sym}_${e.startDk}`, e);
  const mergedConfirmed = [...byKey.values()];

  const estPool = (existing.events || []).filter((e) => e.estimatedWindow && e.endDk >= todayDk);
  const baseEstimates = estPool.length ? estPool : SEED_ESTIMATED;
  const keptEstimates = baseEstimates.filter((est) => {
    const estMid = (dkToUtcMs(est.startDk) + dkToUtcMs(est.endDk)) / 2;
    return !mergedConfirmed.some((c) => c.sym === est.sym && Math.abs(dkToUtcMs(c.startDk) - estMid) <= 25 * 86400_000);
  });

  const events = [...mergedConfirmed, ...keptEstimates]
    .filter((e) => e.endDk >= todayDk)
    .sort((a, b) => a.startDk - b.startDk || a.sym.localeCompare(b.sym));

  const payload = {
    updatedAt: new Date().toISOString(),
    source: "api.nasdaq.com",
    events,
  };

  const fileTxt = `(function (root) {\n  const cal = ${JSON.stringify(payload, null, 2).replace(/\n/g, "\n  ")};\n  if (root && typeof root === "object") {\n    root.STOCK_EARNINGS_CALENDAR = cal;\n  }\n  if (typeof module === "object" && module.exports) {\n    module.exports = cal;\n  }\n})(typeof window !== "undefined" ? window : globalThis);\n`;
  fs.writeFileSync(OUT_PATH, fileTxt, "utf8");

  const sevenDaysMs = 7 * 86400_000;
  const todayMs = dkToUtcMs(todayDk);
  const upcoming7d = events.filter((e) => dkToUtcMs(e.startDk) - todayMs <= sevenDaysMs);
  console.log(JSON.stringify({
    todayDk,
    totalEvents: events.length,
    upcoming7d,
    next3: events.slice(0, 3),
  }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
