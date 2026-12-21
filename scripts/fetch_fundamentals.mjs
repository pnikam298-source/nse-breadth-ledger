#!/usr/bin/env node
/**
 * Smart Daily + Rolling Fundamentals Fetcher (Screener.in via `screener-india`).
 *
 * Priority order per run:
 *   1. Same-day earnings filers (NSE corporate announcements + Screener latest-quarter screen) -> force refresh
 *   2. Today's active scanner stocks (Volume Surge, Basing Leaders, Strong Themes) not yet cached
 *   3. Rolling batch of uncached or oldest-cached stocks from the 1,014-stock universe
 *
 * Usage:
 *   node scripts/fetch_fundamentals.mjs --limit 60
 *   node scripts/fetch_fundamentals.mjs --symbols RELIANCE,TCS,TRENT --force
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
  const latestLabel = periods[latestIdx];
  const [m, y] = latestLabel.split(' ');
  const prevYearLabel = `${m} ${Number(y) - 1}`;
  const prevIdx = periods.indexOf(prevYearLabel);
  if (prevIdx === -1) return null;

  const cur = parseNum(values[latestIdx]);
  const prev = parseNum(values[prevIdx]);
  if (cur === null || prev === null || prev === 0) return null;
  if (prev < 0 && cur > 0) return null;
  return Math.round(((cur - prev) / Math.abs(prev)) * 1000) / 10;
}

function findRow(rows, prefix) {
  if (!Array.isArray(rows)) return null;
  const target = prefix.toLowerCase();
  return (
    rows.find((r) => {
      const label = cleanText(r[''] ?? Object.values(r)[0]).toLowerCase();
      return label.startsWith(target);
    }) || null
  );
}

function stripTags(html) {
  return cleanText(
    String(html || '')
      .replace(/<sup[^>]*>[\s\S]*?<\/sup>/gi, '')
      .replace(/<br\s*\/?>/gi, ' · ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&nbsp;/g, ' ')
  );
}

function extractAboutAndKeyPoints(html) {
  let about = '';
  const aboutMatch = html.match(/<div[^>]*class="[^"]*\babout\b[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
  if (aboutMatch) {
    about = stripTags(aboutMatch[1]);
  }

  const keyPoints = [];
  const commMatch =
    html.match(/<div[^>]*class="[^"]*\bcommentary\b[^"]*"[^>]*>([\s\S]*?)<div class="show-more-button"/i) ||
    html.match(/<div[^>]*class="[^"]*\bcommentary\b[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
  if (commMatch) {
    const pMatches = commMatch[1].matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi);
    for (const pm of pMatches) {
      const txt = stripTags(pm[1]);
      if (txt && txt.length > 12) {
        keyPoints.push(txt);
      }
    }
  }

  const commentaryPathMatch = html.match(/data-url="(\/wiki\/company\/\d+\/commentary\/v2\/)"/i);
  return { about, keyPoints, commentaryPath: commentaryPathMatch ? commentaryPathMatch[1] : null };
}

async function fetchFullCommentary(commentaryPath) {
  const rawCookies = (process.env.SCREENER_COOKIES || '').trim();
  if (!rawCookies || !commentaryPath) return null;
  const cookieHeader = rawCookies.includes('=') ? rawCookies : `sessionid=${rawCookies}`;
  try {
    const res = await fetch(`https://www.screener.in${commentaryPath}`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
        Cookie: cookieHeader,
        'X-Requested-With': 'XMLHttpRequest',
        Referer: 'https://www.screener.in/',
      },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return null;
    const html = await res.text();
    if (
      html.includes('<title>Register - Screener</title>') ||
      html.includes('/login') ||
      /upgrade to premium|20 free key-insights/i.test(html)
    ) {
      return null;
    }
    const sections = [];
    const pMatches = html.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi);
    for (const pm of pMatches) {
      const txt = stripTags(pm[1]);
      if (txt && txt.length > 12) sections.push(txt);
    }
    return sections.length ? sections : null;
  } catch {
    return null;
  }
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
  const last10 = allHeaders.slice(-10);
  const qRows = data.quarters?.rows || [];

  const salesRow = findRow(qRows, 'sales');
  const opProfitRow = findRow(qRows, 'operating profit');
  const opmRow = findRow(qRows, 'opm');
  const netProfitRow = findRow(qRows, 'net profit');
  const epsRow = findRow(qRows, 'eps');

  const pickSeries = (row, hdrs) => hdrs.map((h) => (row ? cleanText(row[h]) : ''));

  const salesAll = pickSeries(salesRow, allHeaders);
  const opProfitAll = pickSeries(opProfitRow, allHeaders);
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

  const rawDocs = (data.documents || [])
    .map((d) => ({
      title: cleanText(d.title).slice(0, 140),
      url: d.url,
    }))
    .filter((d) => d.title && d.url && d.title.toLowerCase() !== 'all');

  const priorityDocs = rawDocs.filter((d) => /concall|transcript|ppt|presentation|notes|annual report/i.test(d.title));
  const otherDocs = rawDocs.filter((d) => !/concall|transcript|ppt|presentation|notes|annual report/i.test(d.title));
  const docs = [...priorityDocs.slice(0, 5), ...otherDocs.slice(0, 4)].slice(0, 7);

  return {
    name: cleanText(data.name).replace(/\s+share price$/i, ''),
    mode: data.mode,
    updatedAt: new Date().toISOString().slice(0, 10),
    ratios: ratioMap,
    quarters: {
      periods: last10,
      sales: pickSeries(salesRow, last10),
      opProfit: pickSeries(opProfitRow, last10),
      opm: pickSeries(opmRow, last10),
      netProfit: pickSeries(netProfitRow, last10),
      eps: pickSeries(epsRow, last10),
      salesYoY: calcYoY(salesAll, allHeaders),
      opProfitYoY: calcYoY(opProfitAll, allHeaders),
      profitYoY: calcYoY(profitAll, allHeaders),
      epsYoY: calcYoY(epsAll, allHeaders),
    },
    shareholding,
    pros: (data.analysis?.pros || []).map(cleanText).filter(Boolean).slice(0, 4),
    cons: (data.analysis?.cons || []).map(cleanText).filter(Boolean).slice(0, 4),
    docs,
  };
}

function loadUniverseAndScanners() {
  const universe = new Set();
  const scannerPriority = [];
  const seenScanner = new Set();

  const pushScanner = (s) => {
    if (!s || typeof s !== 'string') return;
    const sym = s.trim().toUpperCase();
    if (sym && !seenScanner.has(sym)) {
      seenScanner.add(sym);
      scannerPriority.push(sym);
    }
  };

  ['RELIANCE', 'TCS', 'HDFCBANK', 'ICICIBANK', 'INFY', 'SBIN', 'TRENT', 'BEL', 'HAL', 'DIVISLAB', 'BLS', 'AXISCADES'].forEach(pushScanner);

  if (fs.existsSync(DATA_JSON)) {
    const d = JSON.parse(fs.readFileSync(DATA_JSON, 'utf8'));
    (d.near || []).forEach((r) => universe.add(String(r[0]).trim().toUpperCase()));
    (d.rs?.rows || []).forEach((r) => universe.add(String(r[0]).trim().toUpperCase()));
    (d.volume_surge || []).forEach((x) => pushScanner(x.symbol));
    (d.basing_leaders || []).forEach((x) => pushScanner(x.symbol));
    (d.strong_themes || []).forEach((t) => (t.leaders || []).forEach(pushScanner));
    (d.rotation || []).forEach((r) => (r.leaders || []).forEach(pushScanner));
    (d.rs?.rows || []).forEach((r) => pushScanner(r[0]));
  }

  for (const s of scannerPriority) universe.add(s);
  return { universe, scannerPriority };
}

async function detectNseEarningsToday(universe) {
  const hits = new Set();
  try {
    const headers = {
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
      Accept: 'application/json',
    };
    const homeRes = await fetch('https://www.nseindia.com', { headers, signal: AbortSignal.timeout(8000) });
    const cookies = homeRes.headers.getSetCookie ? homeRes.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ') : '';
    const annRes = await fetch('https://www.nseindia.com/api/corporate-announcements?index=equities', {
      headers: { ...headers, ...(cookies ? { Cookie: cookies } : {}) },
      signal: AbortSignal.timeout(8000),
    });
    if (!annRes.ok) return hits;
    const rows = await annRes.json();
    if (Array.isArray(rows)) {
      for (const row of rows) {
        const text = `${row.desc || ''} ${row.attchmntText || ''}`.toLowerCase();
        const sym = String(row.symbol || '').trim().toUpperCase();
        if (sym && universe.has(sym) && (text.includes('financial result') || text.includes('unaudited') || text.includes('audited'))) {
          hits.add(sym);
        }
      }
    }
  } catch {
    // Non-fatal: NSE often rate-limits cloud IPs
  }
  return hits;
}

async function detectScreenerLatestQuarter(universe) {
  const hits = new Set();
  try {
    for (const page of [1, 2]) {
      const res = await fetch(`https://www.screener.in/screens/50359/best-of-latest-quarter/?page=${page}`, {
        headers: { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36' },
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) break;
      const html = await res.text();
      const matches = html.matchAll(/\/company\/([A-Z0-9_-]+)\//g);
      for (const m of matches) {
        const sym = m[1].toUpperCase();
        if (universe.has(sym)) hits.add(sym);
      }
    }
  } catch {
    // Non-fatal fallback
  }
  return hits;
}

async function main() {
  const args = process.argv.slice(2);
  let limit = 60;
  let force = false;
  let refreshCached = false;
  let explicitSymbols = null;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--limit' && args[i + 1]) {
      limit = Number(args[++i]) || 60;
    } else if (args[i] === '--symbols' && args[i + 1]) {
      explicitSymbols = args[++i].split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
    } else if (args[i] === '--force') {
      force = true;
    } else if (args[i] === '--refresh-cached') {
      refreshCached = true;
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

  const todayStr = new Date().toISOString().slice(0, 10);
  const { universe, scannerPriority } = loadUniverseAndScanners();

  let toFetch = [];
  if (explicitSymbols) {
    toFetch = force
      ? explicitSymbols
      : explicitSymbols.filter((s) => !existing.symbols[s] || existing.symbols[s].updatedAt !== todayStr);
  } else if (refreshCached) {
    const hasCookies = Boolean(process.env.SCREENER_COOKIES);
    const stale = Object.keys(existing.symbols).filter(
      (s) =>
        !existing.symbols[s]?.quarters?.opProfit ||
        !existing.symbols[s]?.docs ||
        existing.symbols[s]?.about === undefined ||
        (existing.symbols[s]?.keyPoints || []).some((k) => /upgrade to premium|20 free key-insights/i.test(k)) ||
        (hasCookies && !existing.symbols[s]?.fullCommentary)
    );
    toFetch = stale.slice(0, limit);
  } else {
    const queue = [];
    const queued = new Set();
    const enqueue = (sym) => {
      if (sym && !queued.has(sym)) {
        queued.add(sym);
        queue.push(sym);
      }
    };

    // Tier 1: Same-day NSE earnings filers (always refresh unless already updated today)
    const [nseHits, screenerHits] = await Promise.all([
      detectNseEarningsToday(universe),
      detectScreenerLatestQuarter(universe),
    ]);
    console.log(`Detected earnings candidates: NSE today=${nseHits.size}, Screener latestQ=${screenerHits.size}`);

    for (const sym of nseHits) {
      if (existing.symbols[sym]?.updatedAt !== todayStr) enqueue(sym);
    }

    // Tier 2: Screener latest-quarter stocks not updated in last 2 days
    const twoDaysAgoMs = Date.now() - 2 * 86400 * 1000;
    for (const sym of screenerHits) {
      const prev = existing.symbols[sym];
      if (!prev || !prev.updatedAt || Date.parse(prev.updatedAt) < twoDaysAgoMs) {
        enqueue(sym);
      }
    }

    // Tier 3: Active scanner stocks not yet cached (or missing fullCommentary when cookies are set)
    const hasCookies = Boolean(process.env.SCREENER_COOKIES);
    for (const sym of scannerPriority) {
      const prev = existing.symbols[sym];
      if (!prev || (hasCookies && !prev.fullCommentary)) enqueue(sym);
    }

    // Tier 4: Rolling refresh of remaining universe (uncached first, then oldest updatedAt)
    const remaining = Array.from(universe).filter((s) => !queued.has(s));
    remaining.sort((a, b) => {
      const ua = existing.symbols[a]?.updatedAt || '0000-00-00';
      const ub = existing.symbols[b]?.updatedAt || '0000-00-00';
      return ua.localeCompare(ub);
    });
    for (const sym of remaining) {
      const prev = existing.symbols[sym];
      if (!prev || prev.updatedAt !== todayStr) enqueue(sym);
    }

    toFetch = queue.slice(0, limit);
  }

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
        try {
          const rawRes = await client.getCompanyRaw(sym, parsed.mode);
          const { about, keyPoints, commentaryPath } = extractAboutAndKeyPoints(rawRes.data?.html || '');
          const fullSections = await fetchFullCommentary(commentaryPath);
          parsed.about = about;
          parsed.keyPoints = fullSections || keyPoints;
          parsed.fullCommentary = Boolean(fullSections);
        } catch {
          parsed.about = '';
          parsed.keyPoints = [];
        }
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
