import fs from "node:fs";
import path from "node:path";
import tls from "node:tls";
import crypto from "node:crypto";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { runAsianFvgSimulation } from "../engine.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const YEAR_CACHE_PATH = path.resolve(ROOT, "data", "year_15m_cache.json");
const XYZ_CACHE_PATH = path.resolve(ROOT, "data", "xyz_stocks_15m.json");
const STRICT_CACHE_PATH = path.resolve(ROOT, "data", "breakout_strict1700_cache.json");
const AUDIT_OUT_PATH = path.resolve(ROOT, "data", "breakout_strict1700_audit.json");

const MONTHS = [
  "2025-12", "2026-01", "2026-02", "2026-03", "2026-04", "2026-05",
  "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11",
];

// Exact non-meme markets confirmed on Breakout (https://trade.breakoutprop.com, 87 total; meme coins excluded)
const BREAKOUT_STOCKS = [
  "INTC", "CRWV", "AAPL", "AMD", "AMZN", "CRCL", "GOOGL", "META",
  "MSFT", "MU", "NBIS", "NVDA", "SKHY", "SNDK", "SPCX", "TSLA",
];

const BREAKOUT_RWAS = ["SILVER", "GOLD", "COPPER", "CL", "SP500", "XYZ100"];

const BREAKOUT_MAJOR_CRYPTO = [
  "BTC", "ETH", "SOL", "XRP", "BNB", "ADA", "AVAX", "LINK", "SUI", "LTC",
  "DOT", "NEAR", "APT", "ARB", "OP", "AAVE", "UNI", "TRX", "HYPE", "BCH",
  "XLM", "ATOM", "INJ", "RENDER", "TAO",
];

const TV_STOCK_FALLBACKS = {
  AAPL: "NASDAQ:AAPL", AMD: "NASDAQ:AMD", AMZN: "NASDAQ:AMZN", CRCL: "NYSE:CRCL",
  CRWV: "NASDAQ:CRWV", GOOGL: "NASDAQ:GOOGL", INTC: "NASDAQ:INTC", META: "NASDAQ:META",
  MSFT: "NASDAQ:MSFT", MU: "NASDAQ:MU", NBIS: "NASDAQ:NBIS", NVDA: "NASDAQ:NVDA",
  SNDK: "NASDAQ:SNDK", TSLA: "NASDAQ:TSLA",
};

function unzipSingleCsv(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65558); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("EOCD not found");
  const cdOffset = buf.readUInt32LE(eocd + 16);
  const compMethod = buf.readUInt16LE(cdOffset + 10);
  const compSize = buf.readUInt32LE(cdOffset + 20);
  const localOffset = buf.readUInt32LE(cdOffset + 42);
  const fnLen = buf.readUInt16LE(localOffset + 26);
  const exLen = buf.readUInt16LE(localOffset + 28);
  const dataStart = localOffset + 30 + fnLen + exLen;
  const compressed = buf.subarray(dataStart, dataStart + compSize);
  const raw = compMethod === 0 ? compressed : zlib.inflateRawSync(compressed);
  return raw.toString("utf8");
}

function parseBinanceCsv(csvText) {
  const out = [];
  for (const line of csvText.split(/\r?\n/)) {
    if (!line) continue;
    const cols = line.split(",");
    let t = Number(cols[0]);
    if (!Number.isFinite(t) || t <= 0) continue;
    if (t > 1e14) t = Math.floor(t / 1000);
    const o = Number(cols[1]), h = Number(cols[2]), l = Number(cols[3]), c = Number(cols[4]), v = Number(cols[5] || 0);
    if (Number.isFinite(o) && Number.isFinite(h) && Number.isFinite(l) && Number.isFinite(c)) {
      out.push({ t, o, h, l, c, v });
    }
  }
  return out;
}

async function fetchBinanceYear(pair) {
  const all = [];
  for (const ym of MONTHS) {
    const url = `https://data.binance.vision/data/futures/um/monthly/klines/${pair}/15m/${pair}-15m-${ym}.zip`;
    try {
      const res = await fetch(url);
      if (!res.ok) continue;
      const ab = await res.arrayBuffer();
      const csv = unzipSingleCsv(Buffer.from(ab));
      all.push(...parseBinanceCsv(csv));
    } catch (_) {}
  }
  return all;
}

async function fetchHlRecent(coin, daysBack = 55) {
  const endTime = Date.now();
  const startTime = endTime - daysBack * 86400_000;
  try {
    const res = await fetch("https://api.hyperliquid.xyz/info", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "candleSnapshot", req: { coin, interval: "15m", startTime, endTime } }),
    });
    if (!res.ok) return [];
    const raw = await res.json();
    if (!Array.isArray(raw)) return [];
    return raw.map((c) => ({
      t: Number(c.t), o: Number(c.o), h: Number(c.h), l: Number(c.l), c: Number(c.c), v: Number(c.v || 0),
    })).filter((b) => Number.isFinite(b.t) && Number.isFinite(b.c));
  } catch (_) {
    return [];
  }
}

class TvWsClient {
  constructor() { this.sock = null; this.buf = Buffer.alloc(0); this.listeners = []; }
  connect() {
    return new Promise((resolve, reject) => {
      const key = crypto.randomBytes(16).toString("base64");
      const sock = tls.connect(443, "data.tradingview.com", { servername: "data.tradingview.com" }, () => {
        sock.write([
          "GET /socket.io/websocket?from=chart%2F HTTP/1.1",
          "Host: data.tradingview.com",
          "Origin: https://www.tradingview.com",
          "Upgrade: websocket",
          "Connection: Upgrade",
          `Sec-WebSocket-Key: ${key}`,
          "Sec-WebSocket-Version: 13",
          "User-Agent: Mozilla/5.0",
          "", "",
        ].join("\r\n"));
      });
      this.sock = sock;
      let upgraded = false;
      sock.on("data", (chunk) => {
        this.buf = Buffer.concat([this.buf, chunk]);
        if (!upgraded) {
          const idx = this.buf.indexOf("\r\n\r\n");
          if (idx >= 0) {
            upgraded = true;
            this.buf = this.buf.subarray(idx + 4);
            resolve();
          } else return;
        }
        this.drainFrames();
      });
      sock.on("error", reject);
    });
  }
  sendPacket(obj) {
    const str = JSON.stringify(obj);
    const payload = Buffer.from(`~m~${str.length}~m~${str}`, "utf8");
    const len = payload.length;
    const mask = crypto.randomBytes(4);
    let hdr;
    if (len < 126) hdr = Buffer.from([0x81, 0x80 | len]);
    else if (len < 65536) { hdr = Buffer.alloc(4); hdr[0] = 0x81; hdr[1] = 0xfe; hdr.writeUInt16BE(len, 2); }
    else { hdr = Buffer.alloc(10); hdr[0] = 0x81; hdr[1] = 0xff; hdr.writeBigUInt64BE(BigInt(len), 2); }
    const masked = Buffer.alloc(len);
    for (let i = 0; i < len; i++) masked[i] = payload[i] ^ mask[i % 4];
    this.sock.write(Buffer.concat([hdr, mask, masked]));
  }
  drainFrames() {
    while (this.buf.length >= 2) {
      const b1 = this.buf[1] & 0x7f;
      let off = 2, len = b1;
      if (b1 === 126) { if (this.buf.length < 4) return; len = this.buf.readUInt16BE(2); off = 4; }
      else if (b1 === 127) { if (this.buf.length < 10) return; len = Number(this.buf.readBigUInt64BE(2)); off = 10; }
      if (this.buf.length < off + len) return;
      const body = this.buf.subarray(off, off + len).toString("utf8");
      this.buf = this.buf.subarray(off + len);
      let i = 0;
      while (i < body.length) {
        if (body.startsWith("~m~", i)) {
          const end = body.indexOf("~m~", i + 3);
          if (end < 0) break;
          const mLen = Number(body.slice(i + 3, end));
          const msgStr = body.slice(end + 3, end + 3 + mLen);
          i = end + 3 + mLen;
          if (msgStr.startsWith("~h~")) { this.sendPacket(msgStr); continue; }
          try { const p = JSON.parse(msgStr); for (const fn of this.listeners) fn(p); } catch (_) {}
        } else i++;
      }
    }
  }
  close() { try { this.sock?.end(); } catch (_) {} }
}

async function fetchTv15m(tvSymbol, maxBars = 36000) {
  const client = new TvWsClient();
  const byTime = new Map();
  let timer;
  try {
    await Promise.race([client.connect(), new Promise((_, rej) => (timer = setTimeout(() => rej(new Error("timeout")), 8000)))]);
    clearTimeout(timer);
    const session = "cs_" + crypto.randomBytes(6).toString("hex");
    let prevCount = -1, doneResolve, completed = false;
    client.listeners.push((msg) => {
      if (msg.m === "timescale_update" || msg.m === "du") {
        const s1 = msg.p?.[1]?.s1?.s;
        if (Array.isArray(s1)) {
          for (const pt of s1) {
            const v = pt.v;
            if (Array.isArray(v) && v.length >= 5) {
              const t = Math.round(Number(v[0]) * 1000);
              byTime.set(t, { t, o: Number(v[1]), h: Number(v[2]), l: Number(v[3]), c: Number(v[4]), v: Number(v[5] || 0) });
            }
          }
        }
      } else if (msg.m === "series_completed") doneResolve?.("completed");
      else if (msg.m === "symbol_error" || msg.m === "series_error") { completed = true; doneResolve?.("error"); }
    });
    client.sendPacket({ m: "set_auth_token", p: ["unauthorized_user_token"] });
    client.sendPacket({ m: "chart_create_session", p: [session, ""] });
    client.sendPacket({ m: "resolve_symbol", p: [session, "sym_1", `={"symbol":"${tvSymbol}","adjustment":"splits"}`] });
    client.sendPacket({ m: "create_series", p: [session, "s1", "s1", "sym_1", "15", 10000, ""] });
    for (let page = 0; page < 6; page++) {
      const status = await new Promise((res) => { doneResolve = res; setTimeout(() => res("timeout"), 5000); });
      if (completed || status === "error" || status === "timeout") break;
      if (byTime.size === prevCount || byTime.size >= maxBars) break;
      prevCount = byTime.size;
      client.sendPacket({ m: "request_more_data", p: [session, "s1", 5000] });
    }
  } catch (_) {} finally { clearTimeout(timer); client.close(); }
  return Array.from(byTime.values()).sort((a, b) => a.t - b.t);
}

function stitchBars(baseBars, recentBars) {
  if (!baseBars?.length) return recentBars || [];
  if (!recentBars?.length) return baseBars;
  const merged = new Map();
  for (const b of baseBars) merged.set(b.t, b);
  for (const b of recentBars) merged.set(b.t, b);
  return Array.from(merged.values()).sort((a, b) => a.t - b.t);
}

const spanDays = (bars) => (bars?.length >= 2 ? (bars[bars.length - 1].t - bars[0].t) / 86400_000 : 0);

async function doFetch() {
  const yearCache = JSON.parse(fs.readFileSync(YEAR_CACHE_PATH, "utf8"));
  const xyzCache = JSON.parse(fs.readFileSync(XYZ_CACHE_PATH, "utf8"));
  const xyzMap = new Map(xyzCache.universe.map((u) => [u.coin.replace(/^xyz:/i, "").toUpperCase(), u.candles15m || []]));
  const strictCache = fs.existsSync(STRICT_CACHE_PATH) ? JSON.parse(fs.readFileSync(STRICT_CACHE_PATH, "utf8")) : { markets: {} };

  // 1) Refresh INTC, CRWV, SILVER, GOLD in year_15m_cache.json through now
  for (const sym of ["INTC", "CRWV", "SILVER", "GOLD"]) {
    const fresh = await fetchHlRecent(`xyz:${sym}`, 10);
    if (fresh.length && yearCache.markets[sym]) {
      yearCache.markets[sym].bars15m = stitchBars(yearCache.markets[sym].bars15m, fresh);
      console.log(`Refreshed ${sym}: ${yearCache.markets[sym].bars15m.length} bars (last=${new Date(yearCache.markets[sym].bars15m.at(-1).t).toISOString()})`);
    }
  }
  yearCache.fetchedAt = new Date().toISOString();
  fs.writeFileSync(YEAR_CACHE_PATH, JSON.stringify(yearCache));

  const targets = [
    ...BREAKOUT_STOCKS.map((s) => ({ sym: s, group: "stock" })),
    ...BREAKOUT_RWAS.map((s) => ({ sym: s, group: "rwa" })),
    ...BREAKOUT_MAJOR_CRYPTO.map((s) => ({ sym: s, group: "crypto" })),
  ];

  for (const { sym, group } of targets) {
    if (yearCache.markets[sym]?.bars15m?.length > 1000) {
      strictCache.markets[sym] = { symbol: sym, group, source: yearCache.markets[sym].source, bars15m: yearCache.markets[sym].bars15m };
      console.log(`Cached ${group.padEnd(6)} ${sym.padEnd(8)} (${strictCache.markets[sym].bars15m.length} bars, ${spanDays(strictCache.markets[sym].bars15m).toFixed(0)}d)`);
      continue;
    }

    let bars = xyzMap.get(sym) || (sym === "SKHY" ? xyzMap.get("SKHX") : []) || [];
    let source = bars.length ? `HIP3XYZ(${bars.length})` : "none";

    if (group === "stock") {
      const fresh = await fetchHlRecent(`xyz:${sym === "SKHY" ? "SKHX" : sym}`, 55);
      if (fresh.length) bars = stitchBars(bars, fresh);
      if (spanDays(bars) < 200) {
        const tvXyz = await fetchTv15m(`HIP3XYZ:${sym === "SKHY" ? "SKHYNIX" : sym}USDC.P`);
        if (spanDays(tvXyz) > spanDays(bars)) { bars = stitchBars(tvXyz, bars); source = `TV:HIP3XYZ:${sym}`; }
      }
      if (spanDays(bars) < 200 && TV_STOCK_FALLBACKS[sym]) {
        const tvEq = await fetchTv15m(TV_STOCK_FALLBACKS[sym]);
        if (spanDays(tvEq) > spanDays(bars)) { bars = stitchBars(tvEq, bars); source = `${TV_STOCK_FALLBACKS[sym]}+HIP3XYZ`; }
      }
    } else if (group === "crypto") {
      const hl = await fetchHlRecent(sym, 55);
      const bn = await fetchBinanceYear(`${sym}USDT`);
      if (bn.length) { bars = stitchBars(bn, hl); source = `Binance:${sym}USDT+HL`; }
      else if (hl.length) { bars = hl; source = `HL:${sym}`; }
      if (spanDays(bars) < 200) {
        const tvC = await fetchTv15m(`BINANCE:${sym}USDT.P`);
        if (spanDays(tvC) > spanDays(bars)) { bars = stitchBars(tvC, bars); source = `TV:BINANCE:${sym}USDT.P`; }
      }
    }
    strictCache.markets[sym] = { symbol: sym, group, source, bars15m: bars };
    console.log(`Fetched ${group.padEnd(6)} ${sym.padEnd(8)} (${bars.length} bars, ${spanDays(bars).toFixed(0)}d, ${source})`);
  }

  strictCache.fetchedAt = new Date().toISOString();
  fs.writeFileSync(STRICT_CACHE_PATH, JSON.stringify(strictCache));
  console.log("Saved strict1700 cache:", STRICT_CACHE_PATH);
}

function summarize(signals, useHold) {
  const vals = [];
  let wins = 0;
  for (const s of signals) {
    const status = useHold ? s.hold48hStatus : s.status;
    const netR = useHold ? s.hold48hNetR : s.netR;
    if (status === "OPEN" || netR == null || !Number.isFinite(netR)) continue;
    vals.push(netR);
    if (netR > 0) wins++;
  }
  if (!vals.length) return { n: 0, wr: 0, avgR: 0, totR: 0, h1R: 0, h2R: 0, bothPos: false, ddR: 0 };
  const mid = Math.floor(vals.length / 2);
  const h1 = vals.slice(0, mid), h2 = vals.slice(mid);
  const totR = vals.reduce((a, b) => a + b, 0);
  const avgR = totR / vals.length;
  const h1R = h1.length ? h1.reduce((a, b) => a + b, 0) / h1.length : 0;
  const h2R = h2.length ? h2.reduce((a, b) => a + b, 0) / h2.length : 0;
  let eq = 0, pk = 0, ddR = 0;
  for (const r of vals) { eq += r; if (eq > pk) pk = eq; if (pk - eq > ddR) ddR = pk - eq; }
  return { n: vals.length, wr: (100 * wins) / vals.length, avgR, totR, h1R, h2R, bothPos: h1R > 0 && h2R > 0, ddR };
}

function doAnalyze() {
  const strictCache = JSON.parse(fs.readFileSync(STRICT_CACHE_PATH, "utf8"));
  const rows = [];
  for (const [sym, item] of Object.entries(strictCache.markets)) {
    const bars = item.bars15m || [];
    if (bars.length < 500) continue;
    const simFlat = runAsianFvgSimulation(bars, [], [], { tpR: 2.0, minGapAtr: 0.30, maxStopAtr: 4.0, useTightStretch: false, morningCutoffHour: 6, feeRatePerSide: 0.0002 });
    const simStr = runAsianFvgSimulation(bars, [], [], { tpR: 2.0, minGapAtr: 0.30, maxStopAtr: 4.0, useTightStretch: true, morningCutoffHour: 6, feeRatePerSide: 0.0002 });
    const simStrMin = runAsianFvgSimulation(bars, [], [], { tpR: 2.0, minGapAtr: 0.30, maxStopAtr: 4.0, minStopAtr: 1.2, useTightStretch: true, morningCutoffHour: 6, feeRatePerSide: 0.0002 });

    const variants = {
      flat6am: summarize(simFlat.signals, false),
      flatHold: summarize(simFlat.signals, true),
      str6am: summarize(simStr.signals, false),
      strHold: summarize(simStr.signals, true),
      strMin12Hold: summarize(simStrMin.signals, true),
    };
    const best = Object.entries(variants).sort((a, b) => b[1].avgR - a[1].avgR)[0];
    rows.push({
      symbol: sym,
      group: item.group,
      months: Number((spanDays(bars) / 30.44).toFixed(1)),
      bestVariant: best[0],
      bestAvgR: best[1].avgR,
      bestTotR: best[1].totR,
      bestBothPos: best[1].bothPos,
      variants,
    });
  }

  for (const grp of ["stock", "rwa", "crypto"]) {
    const list = rows.filter((r) => r.group === grp).sort((a, b) => b.bestAvgR - a.bestAvgR);
    console.log(`\n=== BREAKOUT ${grp.toUpperCase()} (STRICT 17:00 STOP) ===`);
    console.log("Symbol   | Mo   | n   | Flat6am  | FlatHold | Str6am   | StrHold  | Best Variant  | BothHalves+ | DD");
    for (const r of list) {
      const f = (v) => `${v >= 0 ? "+" : ""}${v.toFixed(2)}R`;
      const bv = r.variants[r.bestVariant];
      console.log(
        `${r.symbol.padEnd(8)} | ${String(r.months).padStart(4)} | ${String(bv.n).padStart(3)} | ` +
        `${f(r.variants.flat6am.avgR).padStart(8)} | ${f(r.variants.flatHold.avgR).padStart(8)} | ` +
        `${f(r.variants.str6am.avgR).padStart(8)} | ${f(r.variants.strHold.avgR).padStart(8)} | ` +
        `${r.bestVariant.padEnd(13)} | ${r.bestBothPos ? "YES" : "no "} (${f(bv.h1R)}/${f(bv.h2R)}) | ${bv.ddR.toFixed(1)}R`
      );
    }
  }
  fs.writeFileSync(AUDIT_OUT_PATH, JSON.stringify({ generatedAt: new Date().toISOString(), rows }, null, 2));
  console.log("\nSaved audit summary:", AUDIT_OUT_PATH);
}

const mode = process.argv[2] || "all";
if (mode === "--fetch") await doFetch();
else if (mode === "--analyze") doAnalyze();
else { await doFetch(); doAnalyze(); }
