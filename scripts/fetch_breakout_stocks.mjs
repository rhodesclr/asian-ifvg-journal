import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_PATH = path.resolve(__dirname, "..", "data", "xyz_stocks_15m.json");
const API_URL = "https://api.hyperliquid.xyz/info";

async function hlPost(body, attempt = 0) {
  const res = await fetch(API_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (res.status === 429 && attempt < 5) {
    await new Promise((r) => setTimeout(r, 3500 * (attempt + 1)));
    return hlPost(body, attempt + 1);
  }
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${JSON.stringify(body)}`);
  }
  return res.json();
}

async function fetch15mCandles(coin) {
  const endTime = Date.now();
  const startTime = endTime - 55 * 24 * 60 * 60_000;
  const candles = await hlPost({
    type: "candleSnapshot",
    req: { coin, interval: "15m", startTime, endTime },
  });
  if (!Array.isArray(candles)) return [];
  const byTime = new Map();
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
    }
  }
  return Array.from(byTime.values()).sort((a, b) => a.t - b.t);
}

async function main() {
  const existingByCoin = new Map();
  if (fs.existsSync(OUT_PATH)) {
    try {
      const prev = JSON.parse(fs.readFileSync(OUT_PATH, "utf8"));
      for (const item of prev.universe || []) {
        if (item.candles15m && item.candles15m.length > 0) existingByCoin.set(item.coin, item.candles15m);
      }
    } catch (_) {}
  }

  console.log("Fetching xyz HIP-3 universe metadata from Hyperliquid...");
  const [meta, ctxs] = await hlPost({ type: "metaAndAssetCtxs", dex: "xyz" });
  const universe = [];
  for (let i = 0; i < (meta?.universe || []).length; i++) {
    const u = meta.universe[i];
    if (u.isDelisted) continue;
    const c = ctxs[i] || {};
    universe.push({
      coin: u.name,
      maxLeverage: Number(u.maxLeverage || 0),
      dayNtlVlm: Number(c.dayNtlVlm || 0),
      markPx: Number(c.markPx || 0),
      candles15m: existingByCoin.get(u.name) || [],
    });
  }
  const missing = universe.filter((u) => u.candles15m.length === 0);
  console.log(`Found ${universe.length} active xyz markets (${missing.length} missing candles). Fetching 15m candles...`);

  for (let i = 0; i < missing.length; i++) {
    const item = missing[i];
    try {
      item.candles15m = await fetch15mCandles(item.coin);
    } catch (err) {
      console.error(`Failed ${item.coin}: ${err.message}`);
      item.candles15m = [];
    }
    if ((i + 1) % 10 === 0 || i + 1 === missing.length) {
      console.log(`  Progress: ${i + 1}/${missing.length}`);
    }
    await new Promise((r) => setTimeout(r, 650));
  }

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify({ fetchedAt: new Date().toISOString(), universe }));
  console.log(`Saved ${universe.length} xyz markets to ${OUT_PATH}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
