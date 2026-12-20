import fs from "node:fs";
import path from "node:path";
import tls from "node:tls";
import crypto from "node:crypto";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCAN_PATH = path.resolve(__dirname, "..", "data", "breakout_stocks_scan.json");
const RAW_XYZ_PATH = path.resolve(__dirname, "..", "data", "xyz_stocks_15m.json");
const OUT_PATH = path.resolve(__dirname, "..", "data", "year_15m_cache.json");

const MONTHS = [
  "2025-12", "2026-01", "2026-02", "2026-03", "2026-04", "2026-05",
  "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11",
];

const RWA_LIST = [
  "GOLD", "SILVER", "PLATINUM", "PALLADIUM", "COPPER",
  "CL", "BRENTOIL", "NATGAS", "HO", "URNM",
  "XYZ100", "SP500", "JP225", "KR200", "NIFTY",
  "EWJ", "EWY", "EWT", "EWZ",
  "EUR", "GBP", "JPY", "TLT",
];

const BINANCE_PROXIES = {
  GOLD: ["PAXGUSDT", "XAUUSDT"],
  SILVER: ["XAGUSDT"],
  PLATINUM: ["XPTUSDT"],
  PALLADIUM: ["XPDUSDT"],
  COPPER: ["COPPERUSDT"],
  CL: ["CLUSDT"],
  BRENTOIL: ["BZUSDT"],
  NATGAS: ["NATGASUSDT"],
  XYZ100: ["QQQUSDT"],
  SP500: ["SPYUSDT"],
  SKHX: ["SKHYUSDT"],
};

const TV_RWA_PROXIES = {
  GOLD: "OANDA:XAUUSD",
  SILVER: "OANDA:XAGUSD",
  PLATINUM: "OANDA:XPTUSD",
  PALLADIUM: "OANDA:XPDUSD",
  COPPER: "OANDA:XCUUSD",
  CL: "OANDA:WTICOUSD",
  BRENTOIL: "OANDA:BCOUSD",
  NATGAS: "OANDA:NATGASUSD",
  XYZ100: "OANDA:NAS100USD",
  SP500: "OANDA:SPX500USD",
  JP225: "OANDA:JP225USD",
  EUR: "OANDA:EURUSD",
  GBP: "OANDA:GBPUSD",
  JPY: "OANDA:USDJPY",
};

function unzipSingleCsv(buf) {
  // Locate End of Central Directory (0x06054b50)
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65558); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("EOCD not found");
  const cdOffset = buf.readUInt32LE(eocd + 16);
  if (buf.readUInt32LE(cdOffset) !== 0x02014b50) throw new Error("CD header not found");
  const compMethod = buf.readUInt16LE(cdOffset + 10);
  const compSize = buf.readUInt32LE(cdOffset + 20);
  const localOffset = buf.readUInt32LE(cdOffset + 42);
  if (buf.readUInt32LE(localOffset) !== 0x04034b50) throw new Error("Local header not found");
  const fnLen = buf.readUInt16LE(localOffset + 26);
  const exLen = buf.readUInt16LE(localOffset + 28);
  const dataStart = localOffset + 30 + fnLen + exLen;
  const compressed = buf.subarray(dataStart, dataStart + compSize);
  const raw = compMethod === 0 ? compressed : zlib.inflateRawSync(compressed);
  return raw.toString("utf8");
}

function parseBinanceCsv(csvText) {
  const out = [];
  const lines = csvText.split(/\r?\n/);
  for (const line of lines) {
    if (!line) continue;
    const cols = line.split(",");
    let t = Number(cols[0]);
    if (!Number.isFinite(t) || t <= 0) continue;
    if (t > 1e14) t = Math.floor(t / 1000); // microseconds -> ms
    const o = Number(cols[1]);
    const h = Number(cols[2]);
    const l = Number(cols[3]);
    const c = Number(cols[4]);
    const v = Number(cols[5] || 0);
    if (Number.isFinite(o) && Number.isFinite(h) && Number.isFinite(l) && Number.isFinite(c)) {
      out.push({ t, o, h, l, c, v });
    }
  }
  return out;
}

async function fetchBinanceYear(proxy) {
  const all = [];
  for (const ym of MONTHS) {
    const url = `https://data.binance.vision/data/futures/um/monthly/klines/${proxy}/15m/${proxy}-15m-${ym}.zip`;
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

class TvWsClient {
  constructor() {
    this.sock = null;
    this.buf = Buffer.alloc(0);
    this.listeners = [];
  }

  connect() {
    return new Promise((resolve, reject) => {
      const key = crypto.randomBytes(16).toString("base64");
      const sock = tls.connect(443, "data.tradingview.com", { servername: "data.tradingview.com" }, () => {
        const req = [
          "GET /socket.io/websocket?from=chart%2F HTTP/1.1",
          "Host: data.tradingview.com",
          "Origin: https://www.tradingview.com",
          "Upgrade: websocket",
          "Connection: Upgrade",
          `Sec-WebSocket-Key: ${key}`,
          "Sec-WebSocket-Version: 13",
          "User-Agent: Mozilla/5.0",
          "",
          "",
        ].join("\r\n");
        sock.write(req);
      });
      this.sock = sock;
      let upgraded = false;
      sock.on("data", (chunk) => {
        this.buf = Buffer.concat([this.buf, chunk]);
        if (!upgraded) {
          const idx = this.buf.indexOf("\r\n\r\n");
          if (idx >= 0) {
            const hdr = this.buf.subarray(0, idx).toString("utf8");
            this.buf = this.buf.subarray(idx + 4);
            if (!hdr.includes("101")) {
              reject(new Error("WS upgrade failed: " + hdr.split("\r\n")[0]));
              return;
            }
            upgraded = true;
            resolve();
            this._drainFrames();
          }
        } else {
          this._drainFrames();
        }
      });
      sock.on("error", reject);
    });
  }

  _drainFrames() {
    while (this.buf.length >= 2) {
      const b0 = this.buf[0];
      const b1 = this.buf[1];
      const opcode = b0 & 0x0f;
      let len = b1 & 0x7f;
      let off = 2;
      if (len === 126) {
        if (this.buf.length < 4) return;
        len = this.buf.readUInt16BE(2);
        off = 4;
      } else if (len === 127) {
        if (this.buf.length < 10) return;
        len = Number(this.buf.readBigUInt64BE(2));
        off = 10;
      }
      if (this.buf.length < off + len) return;
      const payload = this.buf.subarray(off, off + len);
      this.buf = this.buf.subarray(off + len);
      if (opcode === 0x8) {
        this.close();
        return;
      }
      if (opcode === 0x9) {
        this._sendRawFrame(0x0a, payload);
        continue;
      }
      if (opcode === 0x1 || opcode === 0x0) {
        const text = payload.toString("utf8");
        this._onMessage(text);
      }
    }
  }

  _sendRawFrame(opcode, payloadBuf) {
    const mask = crypto.randomBytes(4);
    const len = payloadBuf.length;
    let hdr;
    if (len < 126) {
      hdr = Buffer.alloc(6);
      hdr[0] = 0x80 | opcode;
      hdr[1] = 0x80 | len;
      mask.copy(hdr, 2);
    } else if (len < 65536) {
      hdr = Buffer.alloc(8);
      hdr[0] = 0x80 | opcode;
      hdr[1] = 0x80 | 126;
      hdr.writeUInt16BE(len, 2);
      mask.copy(hdr, 4);
    } else {
      hdr = Buffer.alloc(14);
      hdr[0] = 0x80 | opcode;
      hdr[1] = 0x80 | 127;
      hdr.writeBigUInt64BE(BigInt(len), 2);
      mask.copy(hdr, 10);
    }
    const masked = Buffer.allocUnsafe(len);
    for (let i = 0; i < len; i++) masked[i] = payloadBuf[i] ^ mask[i & 3];
    this.sock.write(Buffer.concat([hdr, masked]));
  }

  sendPacket(obj) {
    const json = JSON.stringify(obj);
    const frame = `~m~${json.length}~m~${json}`;
    this._sendRawFrame(0x01, Buffer.from(frame, "utf8"));
  }

  _onMessage(text) {
    let i = 0;
    while (i < text.length) {
      if (text.startsWith("~m~", i)) {
        const endLen = text.indexOf("~m~", i + 3);
        if (endLen < 0) break;
        const len = Number(text.slice(i + 3, endLen));
        const start = endLen + 3;
        const body = text.slice(start, start + len);
        i = start + len;
        if (body.startsWith("~h~")) {
          const ping = `~m~${body.length}~m~${body}`;
          this._sendRawFrame(0x01, Buffer.from(ping, "utf8"));
        } else if (body.startsWith("{")) {
          try {
            const parsed = JSON.parse(body);
            for (const fn of this.listeners) fn(parsed);
          } catch (_) {}
        }
      } else {
        i++;
      }
    }
  }

  close() {
    try {
      this.sock?.end();
    } catch (_) {}
  }
}

async function fetchTv15m(tvSymbol, maxBars = 36000) {
  const client = new TvWsClient();
  const byTime = new Map();
  let timer;
  try {
    await Promise.race([
      client.connect(),
      new Promise((_, rej) => (timer = setTimeout(() => rej(new Error("connect timeout")), 8000))),
    ]);
    clearTimeout(timer);

    const session = "cs_" + crypto.randomBytes(6).toString("hex");
    let prevCount = -1;
    let doneResolve;
    let completed = false;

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
      } else if (msg.m === "series_completed") {
        if (doneResolve) doneResolve("completed");
      } else if (msg.m === "symbol_error" || msg.m === "series_error") {
        completed = true;
        if (doneResolve) doneResolve("error");
      }
    });

    client.sendPacket({ m: "set_auth_token", p: ["unauthorized_user_token"] });
    client.sendPacket({ m: "chart_create_session", p: [session, ""] });
    client.sendPacket({ m: "resolve_symbol", p: [session, "sym_1", `={"symbol":"${tvSymbol}","adjustment":"splits"}`] });
    client.sendPacket({ m: "create_series", p: [session, "s1", "s1", "sym_1", "15", 10000, ""] });

    for (let page = 0; page < 6; page++) {
      const status = await new Promise((res) => {
        doneResolve = res;
        setTimeout(() => res("timeout"), 5500);
      });
      if (completed || status === "error" || status === "timeout") break;
      if (byTime.size === prevCount || byTime.size >= maxBars) break;
      prevCount = byTime.size;
      client.sendPacket({ m: "request_more_data", p: [session, "s1", 5000] });
    }
  } catch (_) {
  } finally {
    clearTimeout(timer);
    client.close();
  }
  return Array.from(byTime.values()).sort((a, b) => a.t - b.t);
}

function stitchSeries(baseBars, xyzBars) {
  if (!baseBars || baseBars.length === 0) return { bars: xyzBars || [], stitched: false, scaleFactor: 1 };
  if (!xyzBars || xyzBars.length === 0) return { bars: baseBars, stitched: false, scaleFactor: 1 };

  const xyzMap = new Map(xyzBars.map((b) => [b.t, b]));
  const overlapRatios = [];
  for (const b of baseBars) {
    const xb = xyzMap.get(b.t);
    if (xb && b.c > 0 && xb.c > 0) overlapRatios.push(xb.c / b.c);
  }

  let scale = 1;
  if (overlapRatios.length >= 10) {
    overlapRatios.sort((a, b) => a - b);
    const med = overlapRatios[Math.floor(overlapRatios.length / 2)];
    if (Math.abs(med - 1) > 0.02) scale = med;
  } else {
    // Check nearest boundary bar
    const firstXyz = xyzBars[0];
    const lastBaseBefore = [...baseBars].reverse().find((b) => b.t <= firstXyz.t);
    if (lastBaseBefore && lastBaseBefore.c > 0) {
      const r = firstXyz.o / lastBaseBefore.c;
      if (Math.abs(r - 1) > 0.02) scale = r;
    }
  }

  const merged = new Map();
  const minXyzT = xyzBars[0].t;
  for (const b of baseBars) {
    if (b.t < minXyzT) {
      merged.set(b.t, scale === 1 ? b : {
        t: b.t,
        o: b.o * scale,
        h: b.h * scale,
        l: b.l * scale,
        c: b.c * scale,
        v: b.v,
      });
    }
  }
  for (const b of xyzBars) merged.set(b.t, b);
  return {
    bars: Array.from(merged.values()).sort((a, b) => a.t - b.t),
    stitched: true,
    scaleFactor: scale,
  };
}

async function main() {
  const scan = JSON.parse(fs.readFileSync(SCAN_PATH, "utf8"));
  const rawXyz = JSON.parse(fs.readFileSync(RAW_XYZ_PATH, "utf8"));
  const xyzMap = new Map(rawXyz.universe.map((u) => [u.coin.replace(/^xyz:/i, "").toUpperCase(), u]));

  const qualStocks = scan.stocks
    .filter((s) => s.cutoff6am.mean >= 0.215 || s.hold48h.mean >= 0.425)
    .map((s) => s.symbol.toUpperCase());

  const targets = [
    ...qualStocks.map((sym) => ({ sym, group: "stock" })),
    ...RWA_LIST.map((sym) => ({ sym, group: "rwa" })),
  ];

  console.log(`Fetching 1-year 15m history for ${qualStocks.length} qualifying stocks + ${RWA_LIST.length} RWAs...`);
  const markets = {};

  for (const { sym, group } of targets) {
    const xyzItem = xyzMap.get(sym);
    const xyzBars = xyzItem?.candles15m || [];
    let bestBars = xyzBars;
    let source = xyzBars.length ? `HIP3XYZ(${xyzBars.length})` : "none";

    // 1) Try Binance Vision monthly archives
    const bProxies = BINANCE_PROXIES[sym] || [`${sym}USDT`];
    for (const bp of bProxies) {
      const bBars = await fetchBinanceYear(bp);
      if (bBars.length > 0) {
        const res = stitchSeries(bBars, xyzBars);
        if (res.bars.length > bestBars.length) {
          bestBars = res.bars;
          source = `Binance:${bp}+HIP3XYZ`;
        }
        break;
      }
    }

    // 2) If < 200 days (~19,200 15m bars), try TradingView public WS (HIP3XYZ full history + OANDA RWA)
    const spanDays = (bars) => (bars.length >= 2 ? (bars[bars.length - 1].t - bars[0].t) / 86400_000 : 0);
    if (spanDays(bestBars) < 200) {
      const tvSym = sym === "SKHX" ? "HIP3XYZ:SKHYNIXUSDC.P" : `HIP3XYZ:${sym}USDC.P`;
      const tvXyz = await fetchTv15m(tvSym);
      if (tvXyz.length > bestBars.length) {
        const res = stitchSeries(tvXyz, xyzBars);
        bestBars = res.bars;
        source = `TV:${tvSym}`;
      }
      if (spanDays(bestBars) < 200 && TV_RWA_PROXIES[sym]) {
        const tvRwa = await fetchTv15m(TV_RWA_PROXIES[sym]);
        if (spanDays(tvRwa) > spanDays(bestBars)) {
          const res = stitchSeries(tvRwa, xyzBars);
          bestBars = res.bars;
          source = `${TV_RWA_PROXIES[sym]}+HIP3XYZ`;
        }
      }
    }

    const d0 = bestBars.length ? new Date(bestBars[0].t).toISOString().slice(0, 10) : "-";
    const d1 = bestBars.length ? new Date(bestBars[bestBars.length - 1].t).toISOString().slice(0, 10) : "-";
    console.log(
      `  ${group.padEnd(5)} ${sym.padEnd(10)} | bars=${String(bestBars.length).padStart(5)} | ${d0}..${d1} (${spanDays(bestBars).toFixed(0)}d) | ${source}`
    );

    markets[sym] = {
      symbol: sym,
      group,
      source,
      dayNtlVlm: xyzItem?.dayNtlVlm || 0,
      bars15m: bestBars,
    };
  }

  fs.writeFileSync(OUT_PATH, JSON.stringify({ fetchedAt: new Date().toISOString(), markets }));
  console.log(`Saved 1-year cache to ${OUT_PATH}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
