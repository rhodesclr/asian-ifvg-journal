import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const YEAR_CACHE_PATH = path.resolve(ROOT, "data", "year_15m_cache.json");
const STRICT_CACHE_PATH = path.resolve(ROOT, "data", "breakout_strict1700_cache.json");
const HL_API_URL = "https://api.hyperliquid.xyz/info";
const BYBIT_KLINE_URL = "https://api.bybit.com/v5/market/kline";

const YEAR_COINS = {
  INTC: "xyz:INTC",
  CRWV: "xyz:CRWV",
  SILVER: "xyz:SILVER",
  GOLD: "xyz:GOLD",
};

function normBar(c) {
  if (!c) return null;
  const t = Number(c.t);
  const o = Number(c.o);
  const h = Number(c.h);
  const l = Number(c.l);
  const cl = Number(c.c);
  const v = Number(c.v || 0);
  if (![t, o, h, l, cl].every(Number.isFinite)) return null;
  return { t, o, h, l, c: cl, v };
}

async function fetchHl15m(coin, startTime, endTime) {
  const res = await fetch(HL_API_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "candleSnapshot", req: { coin, interval: "15m", startTime, endTime } }),
  });
  if (!res.ok) throw new Error(`HL HTTP ${res.status} for ${coin}`);
  return res.json();
}

async function fetchBybit15m(sym, nowMs, totalBars = 4800) {
  const symbol = `${sym}USDT`;
  const byT = new Map();
  let cursorEnd = nowMs;
  const maxPages = Math.ceil(totalBars / 1000);
  for (let page = 0; page < maxPages; page++) {
    const url = `${BYBIT_KLINE_URL}?category=linear&symbol=${encodeURIComponent(symbol)}&interval=15&limit=1000&end=${cursorEnd}`;
    let data = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      const res = await fetch(url);
      if (!res.ok) {
        if (attempt === 2) throw new Error(`Bybit HTTP ${res.status} for ${symbol}`);
        await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
        continue;
      }
      data = await res.json();
      if (Number(data?.retCode) === 0 && Array.isArray(data?.result?.list)) break;
      if (attempt === 2) {
        throw new Error(`Bybit retCode ${data?.retCode} for ${symbol}: ${data?.retMsg || "unknown"}`);
      }
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
    }
    const list = data.result.list;
    if (!list.length) break;
    let oldestT = Infinity;
    for (const row of list) {
      const nb = normBar({ t: row[0], o: row[1], h: row[2], l: row[3], c: row[4], v: row[5] });
      if (!nb) continue;
      if (nb.t < oldestT) oldestT = nb.t;
      if (nb.t + 15 * 60_000 <= nowMs) {
        byT.set(nb.t, nb);
      }
    }
    if (!Number.isFinite(oldestT) || list.length < 1000) break;
    cursorEnd = oldestT - 1;
    await new Promise((r) => setTimeout(r, 100));
  }
  return [...byT.values()].sort((a, b) => a.t - b.t);
}

function mergeBars(existingBars, fetchedRaw, nowMs, replaceFromMinFetched = false) {
  let minFetchedTs = Infinity;
  const fetchedClosed = [];
  for (const c of fetchedRaw || []) {
    const nb = normBar(c);
    if (!nb || nb.t + 15 * 60_000 > nowMs) continue;
    fetchedClosed.push(nb);
    if (nb.t < minFetchedTs) minFetchedTs = nb.t;
  }
  const byT = new Map();
  for (const b of existingBars || []) {
    const nb = normBar(b);
    if (!nb || nb.t + 15 * 60_000 > nowMs) continue;
    if (replaceFromMinFetched && Number.isFinite(minFetchedTs) && nb.t >= minFetchedTs) continue;
    byT.set(nb.t, nb);
  }
  let addedOrUpdated = 0;
  for (const nb of fetchedClosed) {
    if (!byT.has(nb.t)) addedOrUpdated++;
    byT.set(nb.t, nb);
  }
  const merged = [...byT.values()].sort((a, b) => a.t - b.t);
  return { merged, addedOrUpdated };
}

async function main() {
  const nowMs = Date.now();
  const yearCache = JSON.parse(fs.readFileSync(YEAR_CACHE_PATH, "utf8"));
  const strictCache = JSON.parse(fs.readFileSync(STRICT_CACHE_PATH, "utf8"));

  const jobs = [];
  for (const [sym, coin] of Object.entries(YEAR_COINS)) {
    const entry = yearCache.markets?.[sym];
    if (entry && Array.isArray(entry.bars15m) && entry.bars15m.length) {
      jobs.push({ cache: "year", sym, coin, group: "core", entry });
    }
  }
  for (const [sym, entry] of Object.entries(strictCache.markets || {})) {
    if (!entry || !Array.isArray(entry.bars15m) || !entry.bars15m.length) continue;
    const coin = entry.coin || (entry.group === "crypto" ? sym : `xyz:${sym}`);
    jobs.push({ cache: "strict", sym, coin, group: entry.group || "stock", entry });
  }

  let okCount = 0;
  let bybitOk = 0;
  let bybitFallback = 0;
  let totalAdded = 0;
  for (let i = 0; i < jobs.length; i += 3) {
    const batch = jobs.slice(i, i + 3);
    await Promise.all(
      batch.map(async (job) => {
        const bars = job.entry.bars15m;
        const lastBarTs = bars[bars.length - 1].t;
        let fetched = null;
        let usedBybit = false;
        if (job.group === "crypto") {
          try {
            fetched = await fetchBybit15m(job.sym, nowMs, 4800);
            if (Array.isArray(fetched) && fetched.length >= 200) {
              usedBybit = true;
              bybitOk++;
              job.entry.feedSource = "bybit_linear";
            }
          } catch (err) {
            console.warn(`Bybit fallback to HL for ${job.sym}: ${err.message}`);
          }
        }
        if (!usedBybit) {
          if (job.group === "crypto") bybitFallback++;
          const startTime = lastBarTs - 5 * 86400_000;
          fetched = await fetchHl15m(job.coin, startTime, nowMs);
        }
        const { merged, addedOrUpdated } = mergeBars(bars, fetched, nowMs, usedBybit);
        job.entry.bars15m = merged;
        if (job.entry.barCount != null) job.entry.barCount = merged.length;
        if (job.entry.lastBarTs != null) job.entry.lastBarTs = merged[merged.length - 1].t;
        okCount++;
        totalAdded += addedOrUpdated;
      })
    );
  }

  if (okCount === 0) throw new Error("Failed to fetch any live candles");

  const isoNow = new Date(nowMs).toISOString();
  yearCache.fetchedAt = isoNow;
  strictCache.fetchedAt = isoNow;
  fs.writeFileSync(YEAR_CACHE_PATH, JSON.stringify(yearCache));
  fs.writeFileSync(STRICT_CACHE_PATH, JSON.stringify(strictCache));
  console.log(`Synced ${okCount}/${jobs.length} feeds (Bybit crypto=${bybitOk}, HL fallback=${bybitFallback}, +${totalAdded} bars) through ${isoNow}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
