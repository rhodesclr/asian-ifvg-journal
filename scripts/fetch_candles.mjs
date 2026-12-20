import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_PATH = path.resolve(__dirname, "..", "data", "candles_cache.json");
const API_URL = "https://api.hyperliquid.xyz/info";

async function hlPost(body) {
  const res = await fetch(API_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${JSON.stringify(body)}`);
  }
  return res.json();
}

async function fetchAllCandles(coin, interval, stepMs, maxMonths = 14) {
  const now = Date.now();
  const minTime = now - maxMonths * 31 * 24 * 60 * 60_000;
  const windowMs = 4800 * stepMs;
  const byTime = new Map();
  let endTime = now;

  while (endTime > minTime) {
    const startTime = Math.max(minTime, endTime - windowMs);
    const candles = await hlPost({
      type: "candleSnapshot",
      req: { coin, interval, startTime, endTime },
    });
    if (!Array.isArray(candles) || candles.length === 0) {
      break;
    }
    let earliest = Infinity;
    let added = 0;
    for (const c of candles) {
      const t = Number(c.t);
      if (!byTime.has(t)) {
        byTime.set(t, {
          t,
          o: Number(c.o),
          h: Number(c.h),
          l: Number(c.l),
          c: Number(c.c),
          v: Number(c.v),
        });
        added++;
      }
      if (t < earliest) earliest = t;
    }
    if (added === 0 || earliest >= endTime) {
      break;
    }
    // Step back before earliest candle
    endTime = earliest - 1;
    // If API returned fewer than 200 candles in a full 4800-bar window, we hit inception
    if (candles.length < 200) {
      break;
    }
    await new Promise((r) => setTimeout(r, 120));
  }

  return Array.from(byTime.values()).sort((a, b) => a.t - b.t);
}

async function main() {
  console.log("Checking xyz HIP-3 universe on Hyperliquid...");
  const meta = await hlPost({ type: "meta", dex: "xyz" });
  const universeNames = new Set((meta?.universe || []).map((u) => u.name));
  console.log("Found", universeNames.size, "xyz coins. Checking targets...");

  const candidates = [
    { key: "INTC", coin: "xyz:INTC", role: "primary" },
    { key: "SILVER", coin: "xyz:SILVER", role: "primary" },
    { key: "GOLD", coin: "xyz:GOLD", role: "primary" },
    { key: "XYZ100", coin: "xyz:XYZ100", role: "control" },
    { key: "COPPER", coin: "xyz:COPPER", role: "control" },
    { key: "BTC", coin: "BTC", role: "control" },
  ];

  const active = candidates.filter((c) => c.coin === "BTC" || universeNames.has(c.coin));
  console.log("Active markets to fetch:", active.map((a) => a.coin).join(", "));

  const result = {
    fetchedAt: new Date().toISOString(),
    source: API_URL,
    markets: {},
  };

  for (const m of active) {
    console.log(`Fetching ${m.coin}...`);
    const [c15m, c1h, c4h] = await Promise.all([
      fetchAllCandles(m.coin, "15m", 15 * 60_000, 14),
      fetchAllCandles(m.coin, "1h", 60 * 60_000, 14),
      fetchAllCandles(m.coin, "4h", 4 * 60 * 60_000, 14),
    ]);
    console.log(
      `  ${m.coin}: 15m=${c15m.length}, 1h=${c1h.length}, 4h=${c4h.length}` +
        (c15m.length ? ` (${new Date(c15m[0].t).toISOString().slice(0, 10)} .. ${new Date(c15m[c15m.length - 1].t).toISOString().slice(0, 10)})` : "")
    );
    result.markets[m.key] = {
      key: m.key,
      coin: m.coin,
      role: m.role,
      candles15m: c15m,
      candles1h: c1h,
      candles4h: c4h,
    };
  }

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify(result));
  console.log("Saved candle cache to", OUT_PATH);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
