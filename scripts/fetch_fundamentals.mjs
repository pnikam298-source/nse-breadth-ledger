#!/usr/bin/env node
/**
 * Fetches Indian stock fundamentals & quarterly results from Screener.in
 * using `screener-india`, and merges them into `public/data/fundamentals.json`.
 *
 * Usage:
 *   node scripts/fetch_fundamentals.mjs --limit 100
 *   node scripts/fetch_fundamentals.mjs --symbols RELIANCE,TCS,TRENT
 */
import fs from 'node:fs';
import path from 'node:path';
import { ScreenerClient } from 'screener-india';

const ROOT = process.cwd();
const DATA_JSON = path.join(ROOT, 'public', 'data', 'data.json');
const OUT_JSON = path.join(ROOT, 'public', 'data', 'fundamentals.json');

function cleanText(val) {
  if (val == null) return '';
  return String(val).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}

function parseNum(val) {
  if (val == null) return null;
  const cleaned = cleanText(val).replace(/,/g, '').replace(/%/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function calcYoY(values, periods) {
  if (!periods || periods.length < 5) return null;
  const latestIdx = periods.length - 1;
  const latestLabel = periods[latestIdx]; // e.g. "Sep 2026"
  const [m, y] = latestLabel.split(' ');
  const prevYearLabel = `${m} ${Number(y) - 1}`;
  const prevIdx = periods.indexOf(prevYearLabel);
  if (prevIdx === -1) return null;

  const cur = parseNum(values[latestIdx]);
  const prev = parseNum(values[prevIdx]);
  if (cur === null || prev === null || prev === 0) return null;
  if (prev < 0 && cur > 0) return null; // turnaround: % misleading
  return Math.round(((cur - prev) / Math.abs(prev)) * 1000) / 10;
}

function findRow(rows, prefix) {
  if (!Array.isArray(rows)) return null;
  const target = prefix.toLowerCase();
  return rows.find((r) => {
    const label = cleanText(r[''] ?? Object.values(r)[0]).toLowerCase();
    return label.startsWith(target);
  }) || null;
}

function extractCompany(data) {
  const ratioMap = {};
  for (const r of data.topRatios || []) {
    const k = cleanText(r.name).toLowerCase();
    const v = cleanText(r.value);
    if (k.includes('market cap')) ratioMap.mktCap = v;
    else if (k.includes('stock p/e')) ratioMap.pe = v;
    else if (k.includes('roce')) ratioMap.roce = v;
    else if (k.includes('roe')) ratioMap.roe = v;
    else if (k.includes('book value')) ratioMap.bookValue = v;
    else if (k.includes('dividend yield')) ratioMap.divYield = v;
  }

  const allHeaders = (data.quarters?.headers || []).slice(1).map(cleanText).filter(Boolean);
  const last6 = allHeaders.slice(-6);
  const qRows = data.quarters?.rows || [];

  const salesRow = findRow(qRows, 'sales');
  const opmRow = findRow(qRows, 'opm');
  const netProfitRow = findRow(qRows, 'net profit');
  const epsRow = findRow(qRows, 'eps');

  const pickSeries = (row, hdrs) => hdrs.map((h) => (row ? cleanText(row[h]) : ''));

  const salesAll = pickSeries(salesRow, allHeaders);
  const profitAll = pickSeries(netProfitRow, allHeaders);
  const epsAll = pickSeries(epsRow, allHeaders);

  const shHeaders = (data.shareholding?.headers || []).slice(1).map(cleanText).filter(Boolean);
  const latestSh = shHeaders[shHeaders.length - 1] || '';
  const shRows = data.shareholding?.rows || [];
  const promRow = findRow(shRows, 'promoters');
  const fiiRow = findRow(shRows, 'fii');
  const diiRow = findRow(shRows, 'dii');
  const pubRow = findRow(shRows, 'public');

  const shareholding = latestSh
    ? {
        period: latestSh,
        promoters: promRow ? cleanText(promRow[latestSh]) : undefined,
        fii: fiiRow ? cleanText(fiiRow[latestSh]) : undefined,
        dii: diiRow ? cleanText(diiRow[latestSh]) : undefined,
        public: pubRow ? cleanText(pubRow[latestSh]) : undefined,
      }
    : undefined;

  return {
    name: cleanText(data.name).replace(/\s+share price$/i, ''),
    mode: data.mode,
    updatedAt: new Date().toISOString().slice(0, 10),
    ratios: ratioMap,
    quarters: {
      periods: last6,
      sales: pickSeries(salesRow, last6),
      opm: pickSeries(opmRow, last6),
      netProfit: pickSeries(netProfitRow, last6),
      eps: pickSeries(epsRow, last6),
      salesYoY: calcYoY(salesAll, allHeaders),
      profitYoY: calcYoY(profitAll, allHeaders),
      epsYoY: calcYoY(epsAll, allHeaders),
    },
    shareholding,
  };
}

function collectPrioritySymbols() {
  const ordered = [];
  const seen = new Set();
  const push = (s) => {
    if (!s || typeof s !== 'string') return;
    const sym = s.trim().toUpperCase();
    if (sym && !seen.has(sym)) {
      seen.add(sym);
      ordered.push(sym);
    }
  };

  // Seed popular bellwethers first
  ['RELIANCE', 'TCS', 'HDFCBANK', 'ICICIBANK', 'INFY', 'SBIN', 'TRENT', 'BEL'].forEach(push);

  if (fs.existsSync(DATA_JSON)) {
    const d = JSON.parse(fs.readFileSync(DATA_JSON, 'utf8'));
    (d.volume_surge || []).forEach((x) => push(x.symbol));
    (d.basing_leaders || []).forEach((x) => push(x.symbol));
    (d.strong_themes || []).forEach((t) => (t.leaders || []).forEach(push));
    (d.rotation || []).forEach((r) => (r.leaders || []).forEach(push));
    (d.rs?.rows || []).forEach((r) => push(r[0]));
    (d.near || []).forEach((r) => push(r[0]));
  }
  return ordered;
}

async function main() {
  const args = process.argv.slice(2);
  let limit = 60;
  let force = false;
  let explicitSymbols = null;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--limit' && args[i + 1]) {
      limit = Number(args[++i]) || 60;
    } else if (args[i] === '--symbols' && args[i + 1]) {
      explicitSymbols = args[++i].split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
    } else if (args[i] === '--force') {
      force = true;
    }
  }

  let existing = { updatedAt: '', symbols: {} };
  if (fs.existsSync(OUT_JSON)) {
    try {
      existing = JSON.parse(fs.readFileSync(OUT_JSON, 'utf8'));
      if (!existing.symbols) existing.symbols = {};
    } catch {
      existing = { updatedAt: '', symbols: {} };
    }
  }

  const nowMs = Date.now();
  const sevenDaysMs = 7 * 86400 * 1000;
  const candidates = explicitSymbols || collectPrioritySymbols();

  const toFetch = candidates.filter((sym) => {
    if (force) return true;
    const prev = existing.symbols[sym];
    if (!prev || !prev.updatedAt) return true;
    return nowMs - Date.parse(prev.updatedAt) > sevenDaysMs;
  }).slice(0, limit);

  console.log(`Fetching fundamentals for ${toFetch.length} symbols (cached: ${Object.keys(existing.symbols).length})...`);

  const client = new ScreenerClient({ minIntervalMs: 1100, maxRetries: 2, timeoutMs: 15000 });
  let okCount = 0;
  let failCount = 0;

  for (const sym of toFetch) {
    try {
      let res = await client.getCompany(sym, 'consolidated');
      let parsed = extractCompany(res.data);
      if (!parsed.quarters.periods.length || !parsed.ratios.mktCap) {
        const standalone = await client.getCompany(sym, 'standalone');
        const parsedStandalone = extractCompany(standalone.data);
        if (parsedStandalone.quarters.periods.length > parsed.quarters.periods.length || !parsed.ratios.mktCap) {
          parsed = parsedStandalone;
        }
      }
      if (parsed.name) {
        existing.symbols[sym] = parsed;
        okCount++;
        console.log(`[${okCount + failCount}/${toFetch.length}] ${sym}: ${parsed.name} (${parsed.quarters.periods.length}Q)`);
      } else {
        failCount++;
        console.warn(`[${okCount + failCount}/${toFetch.length}] ${sym}: empty parse`);
      }
    } catch (err) {
      failCount++;
      console.warn(`[${okCount + failCount}/${toFetch.length}] ${sym}: failed (${err.message})`);
    }
  }

  existing.updatedAt = new Date().toISOString();
  fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true });
  fs.writeFileSync(OUT_JSON, JSON.stringify(existing));
  console.log(`Saved ${OUT_JSON} (${Object.keys(existing.symbols).length} total symbols, ${okCount} updated, ${failCount} failed).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
