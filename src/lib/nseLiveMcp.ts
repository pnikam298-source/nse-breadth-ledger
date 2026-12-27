import type { RootData } from '@/types/data';

const CM_MCP_URL = 'https://cool-snow-6652.pnikam298.workers.dev';

export interface McpEquityStock {
  symbol: string;
  openPrice: number;
  highPrice: number;
  lowPrice: number;
  preClosePrice: number;
  lastTradedPrice: number;
  change: number;
  perChange: number;
  volume: number;
  value: number;
  fiftyTwoWeekHigh?: number;
  latestTimestamp?: string;
}

export interface McpIndexQuote {
  indexName: string;
  last: number;
  previousClose: number;
  change: number;
  percChange: number;
  open: number;
  high: number;
  low: number;
  timeVal?: string;
}

export interface LiveBarSnapshot {
  date: string; // YYYY-MM-DD
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

// Shared in-memory live bar cache consumed by nseChartFeed.ts
const liveBarMap = new Map<string, LiveBarSnapshot>();

export function getLiveBar(symbol: string): LiveBarSnapshot | undefined {
  return liveBarMap.get(symbol.trim().toUpperCase());
}

async function callCmMcpTool<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const res = await fetch(CM_MCP_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name, arguments: args },
    }),
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(`MCP HTTP ${res.status}`);
  const raw = await res.text();
  let payloadStr = raw;
  for (const line of raw.split('\n')) {
    if (line.startsWith('data:')) {
      payloadStr = line.slice(5).trim();
      break;
    }
  }
  const rpc = JSON.parse(payloadStr);
  const content = rpc?.result?.content;
  if (!Array.isArray(content)) throw new Error('Invalid MCP response');
  const txt = content
    .filter((c: { type?: string }) => c.type === 'text')
    .map((c: { text?: string }) => c.text || '')
    .join('\n');
  return JSON.parse(txt) as T;
}

const MONTHS: Record<string, string> = {
  Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06',
  Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12',
};

function parseNseDateTime(ts?: string): { dateStr: string; iso: string } | null {
  if (!ts) return null;
  // e.g. "23-Dec-2026 15:40:00" or "23-Dec-2026 15:50"
  const m = ts.trim().match(/^(\d{2})-([A-Za-z]{3})-(\d{4})\s+(\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  const mon = MONTHS[m[2]];
  if (!mon) return null;
  const dateStr = `${m[3]}-${mon}-${m[1]}`;
  const sec = m[6] || '00';
  const iso = `${dateStr}T${m[4]}:${m[5]}:${sec}+05:30`;
  return { dateStr, iso };
}

export interface LiveMcpResult {
  merged: RootData;
  isLiveMcp: boolean;
  mcpDate: string;
}

/**
 * Automatically checks NSE's cm-market MCP server on page load / refresh.
 * If NSE has a newer trading session than `data.json` (e.g. during market hours or at 3:40 PM IST),
 * overlays live index changes, constituent stock quotes, breadth, and today's chart bars.
 */
export async function syncLiveMcpIntoData(baseData: RootData): Promise<LiveMcpResult> {
  const idxRes = await callCmMcpTool<{
    nseTimestamp?: string;
    updatedAt?: string;
    indices?: Record<string, McpIndexQuote[]>;
  }>('cm_get_live_indices', { group: 'all', nameFilter: '' });

  const parsedTs = parseNseDateTime(idxRes.nseTimestamp);
  if (!parsedTs) {
    return { merged: baseData, isLiveMcp: false, mcpDate: baseData.lastStored };
  }

  // If data.json already has this date (or newer), keep official settled EOD data
  const storedNorm = (baseData.lastStored || '').replace(/-/g, '');
  const mcpNorm = parsedTs.dateStr.replace(/-/g, '');
  if (storedNorm && mcpNorm <= storedNorm) {
    return { merged: baseData, isLiveMcp: false, mcpDate: baseData.lastStored };
  }

  // Fetch all NSE EQ stocks across A-Z in batches of 6 (~1.2s total)
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
  const stockMap = new Map<string, McpEquityStock>();

  for (let i = 0; i < letters.length; i += 6) {
    const batch = letters.slice(i, i + 6);
    const results = await Promise.all(
      batch.map((ch) =>
        callCmMcpTool<{ stocks?: McpEquityStock[] }>('cm_get_equity_stocks', {
          limit: 500,
          symbolFilter: ch,
        }).catch(() => ({ stocks: [] }))
      )
    );
    for (const r of results) {
      for (const s of r.stocks || []) {
        if (s.symbol && s.lastTradedPrice > 0) {
          stockMap.set(s.symbol.toUpperCase(), s);
        }
      }
    }
  }

  // Populate live bars for openalgo-charts
  liveBarMap.clear();
  for (const [sym, s] of stockMap.entries()) {
    liveBarMap.set(sym, {
      date: parsedTs.dateStr,
      open: s.openPrice || s.lastTradedPrice,
      high: s.highPrice || s.lastTradedPrice,
      low: s.lowPrice || s.lastTradedPrice,
      close: s.lastTradedPrice,
      volume: s.volume || 0,
    });
  }

  // Build index lookup map
  const idxMap = new Map<string, McpIndexQuote>();
  for (const arr of Object.values(idxRes.indices || {})) {
    for (const item of arr || []) {
      if (item.indexName) {
        idxMap.set(item.indexName.trim().toUpperCase(), item);
      }
    }
  }

  const niftyQ = idxMap.get('NIFTY 50');
  const midcapQ = idxMap.get('NIFTY MIDCAP 150') || idxMap.get('NIFTY MIDCAP 100') || idxMap.get('NIFTY MIDCAP 50');
  const smallcapQ = idxMap.get('NIFTY SMALLCAP 250') || idxMap.get('NIFTY SMALLCAP 100') || idxMap.get('NIFTY SMLCAP 100');
  const vixQ = idxMap.get('INDIA VIX');

  const updatedIndices = (baseData.indices || []).map((idx) => {
    const q = idxMap.get(idx.name.trim().toUpperCase());
    if (!q) return idx;
    return {
      ...idx,
      close: q.last,
      chg_1d: Number(q.percChange.toFixed(2)),
    };
  });

  const updatedSectorStocks: typeof baseData.sector_stocks = baseData.sector_stocks
    ? { ...baseData.sector_stocks }
    : undefined;
  if (updatedSectorStocks) {
    for (const key of Object.keys(updatedSectorStocks)) {
      updatedSectorStocks[key] = updatedSectorStocks[key].map((st) => {
        const q = stockMap.get(st.symbol.toUpperCase());
        if (!q) return st;
        const hi52 = q.fiftyTwoWeekHigh && q.fiftyTwoWeekHigh > 0 ? q.fiftyTwoWeekHigh : null;
        return {
          ...st,
          close: q.lastTradedPrice,
          chg_1d: Number(q.perChange.toFixed(2)),
          from_52w_high: hi52 ? Number((((q.lastTradedPrice - hi52) / hi52) * 100).toFixed(1)) : st.from_52w_high,
        };
      });
    }
  }

  // Compute live Breadth across our tracked universe (baseData.near)
  let upN = 0;
  let dnN = 0;
  let u4 = 0;
  let d4 = 0;
  let hiN = 0;
  const at52WSet = new Set<string>();

  const updatedNear: [string, number, number, string][] = (baseData.near || []).map((row) => {
    const [sym, dist, lvl, ind] = row;
    const q = stockMap.get(String(sym).toUpperCase());
    if (!q) return row;

    if (q.perChange > 0) upN++;
    else if (q.perChange < 0) dnN++;
    if (q.perChange >= 4) u4++;
    else if (q.perChange <= -4) d4++;

    const hi52 = q.fiftyTwoWeekHigh && q.fiftyTwoWeekHigh > 0 ? q.fiftyTwoWeekHigh : null;
    let newDist = dist;
    let newLvl = lvl;
    if (hi52) {
      newDist = Number((((q.lastTradedPrice - hi52) / hi52) * 100).toFixed(2));
      if (q.lastTradedPrice >= hi52 * 0.995) {
        newLvl = 3;
        hiN++;
        at52WSet.add(String(sym).toUpperCase());
      } else if (newLvl === 3 && newDist < -1.0) {
        newLvl = 2;
      }
    }
    return [sym, newDist, newLvl, ind];
  });

  // Update Volume Surge tab items & promote any basing leaders surging today
  const seenSurge = new Set<string>();
  const updatedVolumeSurge = (baseData.volume_surge || []).map((item) => {
    seenSurge.add(item.symbol.toUpperCase());
    const q = stockMap.get(item.symbol.toUpperCase());
    if (!q) return item;
    const rvol = item.vol_30d > 0 ? Number((q.volume / item.vol_30d).toFixed(2)) : item.rvol_1d;
    const valueCr = q.value > 0
      ? Number((q.value / 1e7).toFixed(2))
      : Number(((q.lastTradedPrice * q.volume) / 1e7).toFixed(2));
    return {
      ...item,
      close: q.lastTradedPrice,
      prev_close: q.preClosePrice || item.prev_close,
      pct_chg_1d: Number(q.perChange.toFixed(2)),
      volume: q.volume,
      rvol_1d: rvol,
      value_cr: valueCr,
    };
  });

  // Update Basing Leaders tab items (and promote any surging ones into Volume Surge)
  const updatedBasingLeaders = (baseData.basing_leaders || []).map((item) => {
    const q = stockMap.get(item.symbol.toUpperCase());
    if (!q) return item;
    const hi52 = q.fiftyTwoWeekHigh && q.fiftyTwoWeekHigh > 0 ? q.fiftyTwoWeekHigh : null;
    if (!seenSurge.has(item.symbol.toUpperCase()) && item.vol_30d > 0) {
      const rvol = Number((q.volume / item.vol_30d).toFixed(2));
      if (rvol >= 2.0 && q.perChange >= 2.0) {
        seenSurge.add(item.symbol.toUpperCase());
        updatedVolumeSurge.push({
          symbol: item.symbol,
          close: q.lastTradedPrice,
          prev_close: q.preClosePrice || item.close,
          pct_chg_1d: Number(q.perChange.toFixed(2)),
          volume: q.volume,
          vol_30d: item.vol_30d,
          rvol_1d: rvol,
          value_cr: q.value > 0
            ? Number((q.value / 1e7).toFixed(2))
            : Number(((q.lastTradedPrice * q.volume) / 1e7).toFixed(2)),
          rs: item.rs,
          industry: item.industry,
        });
      }
    }
    return {
      ...item,
      close: q.lastTradedPrice,
      pct_chg_1d: Number(q.perChange.toFixed(2)),
      from_52w_high: hi52 ? Number((((q.lastTradedPrice - hi52) / hi52) * 100).toFixed(1)) : item.from_52w_high,
    };
  });
  updatedVolumeSurge.sort((a, b) => b.rvol_1d - a.rvol_1d);

  // Update Strong Themes stock-level prices & 1D %
  const updatedStrongThemes = (baseData.strong_themes || []).map((theme) => {
    if (!theme.stocks) return theme;
    return {
      ...theme,
      stocks: theme.stocks.map((st) => {
        const q = stockMap.get(st.symbol.toUpperCase());
        if (!q) return st;
        return {
          ...st,
          close: q.lastTradedPrice,
          chg_1d: Number(q.perChange.toFixed(2)),
        };
      }),
    };
  });

  // Update Recent IPOs live prices, 1D % & vs 52W High
  const updatedRecentIpos = (baseData.recent_ipos || []).map((ipo) => {
    const q = stockMap.get(ipo.symbol.toUpperCase());
    if (!q) return ipo;
    const hi52 = q.fiftyTwoWeekHigh && q.fiftyTwoWeekHigh > 0 ? q.fiftyTwoWeekHigh : null;
    return {
      ...ipo,
      close: q.lastTradedPrice,
      chg_1d: Number(q.perChange.toFixed(2)),
      from_52w_high: hi52
        ? Number((((q.lastTradedPrice - hi52) / hi52) * 100).toFixed(2))
        : ipo.from_52w_high,
    };
  });

  // Update Sector Rotation Nifty index 1D %
  const updatedRotation = (baseData.rotation || []).map((sec) => {
    if (!sec.nifty_index?.name) return sec;
    const q = idxMap.get(sec.nifty_index.name.trim().toUpperCase());
    if (!q) return sec;
    return {
      ...sec,
      nifty_index: {
        ...sec.nifty_index,
        chg_1d: Number(q.percChange.toFixed(2)),
      },
    };
  });

  // Update Clusters 52W/high flags when a stock hits a 52W high live
  const updatedClusters = (baseData.clusters || []).map((cl) => {
    if (at52WSet.size === 0) return cl;
    let changed = false;
    const newAll = cl.all.map(([sym, lvl]): [string, number] => {
      if (at52WSet.has(sym.toUpperCase()) && lvl < 3) {
        changed = true;
        return [sym, 3];
      }
      return [sym, lvl];
    });
    if (!changed) return cl;
    const h6 = newAll.filter(([, l]) => l >= 2).length;
    const h1 = newAll.filter(([, l]) => l >= 1).length;
    return { ...cl, all: newAll, h1, h6 };
  });

  // Compute live TodayBreadth & prepend to recentDays for Audit Log
  const updatedToday =
    upN + dnN > 0
      ? {
          ...baseData.today,
          upN,
          dnN,
          u4,
          d4,
          hiN: hiN > 0 ? hiN : baseData.today.hiN,
        }
      : baseData.today;

  const existingRecent = baseData.recentDays || [];
  const topDate = existingRecent[0]?.date;
  const updatedRecentDays =
    upN + dnN > 0 && topDate !== parsedTs.dateStr && topDate !== 'live'
      ? [{ ...updatedToday, date: parsedTs.dateStr }, ...existingRecent.slice(0, 9)]
      : existingRecent;

  // Compute live Market Mood (all-NSE index & stock breadth + VIX)
  let idxUp = 0;
  let idxDown = 0;
  let idxUnch = 0;
  for (const q of idxMap.values()) {
    if (q.percChange > 0) idxUp++;
    else if (q.percChange < 0) idxDown++;
    else idxUnch++;
  }
  const idxTotal = idxUp + idxDown + idxUnch;
  const idxUpPct = idxTotal > 0 ? Number(((idxUp / idxTotal) * 100).toFixed(1)) : 50;

  let allUp = 0;
  let allDown = 0;
  let allUnch = 0;
  for (const q of stockMap.values()) {
    if (q.perChange > 0) allUp++;
    else if (q.perChange < 0) allDown++;
    else allUnch++;
  }
  const allTotal = allUp + allDown + allUnch;
  const allUpPct = allTotal > 0 ? Number(((allUp / allTotal) * 100).toFixed(1)) : 50;

  const moodReading = (pct: number) =>
    pct >= 65 ? 'strong bullish' : pct >= 52 ? 'mildly bullish' : pct >= 42 ? 'mixed' : pct >= 30 ? 'soft' : 'bearish';

  const updatedMarketMood = baseData.market_mood
    ? {
        ...baseData.market_mood,
        date: parsedTs.dateStr,
        index_breadth:
          idxTotal > 0
            ? {
                up: idxUp,
                down: idxDown,
                unchanged: idxUnch,
                up_pct: idxUpPct,
                reading: moodReading(idxUpPct),
                equity_indices: idxTotal,
              }
            : baseData.market_mood.index_breadth,
        stock_breadth:
          allTotal > 0
            ? {
                up: allUp,
                down: allDown,
                unchanged: allUnch,
                up_pct: allUpPct,
                reading: moodReading(allUpPct),
                stocks: allTotal,
              }
            : baseData.market_mood.stock_breadth,
        india_vix: vixQ
          ? {
              ...baseData.market_mood.india_vix,
              level: vixQ.last,
              change_1d_pct: Number(vixQ.percChange.toFixed(2)),
            }
          : baseData.market_mood.india_vix,
      }
    : baseData.market_mood;

  // Update Closing Bell card
  const tsTimeMatch = idxRes.nseTimestamp?.match(/\s(\d{2}:\d{2})/);
  const updatedClosingBell = baseData.closing_bell
    ? {
        ...baseData.closing_bell,
        date: parsedTs.dateStr,
        time: tsTimeMatch ? tsTimeMatch[1] : baseData.closing_bell.time,
        hook: niftyQ
          ? {
              ...baseData.closing_bell.hook,
              name: 'NIFTY 50',
              last: niftyQ.last,
              change: Number(niftyQ.change.toFixed(2)),
              percChange: Number(niftyQ.percChange.toFixed(2)),
              dayRange: Number((niftyQ.high - niftyQ.low).toFixed(1)),
            }
          : baseData.closing_bell.hook,
        scoreboard: (baseData.closing_bell.scoreboard || []).map((sb) => {
          const q = idxMap.get(sb.name.trim().toUpperCase());
          if (!q) return sb;
          return {
            name: sb.name,
            last: q.last,
            change: Number(q.change.toFixed(2)),
            percChange: Number(q.percChange.toFixed(2)),
          };
        }),
      }
    : baseData.closing_bell;

  const merged: RootData = {
    ...baseData,
    asOf: parsedTs.iso,
    lastStored: parsedTs.dateStr,
    indexChg: {
      nifty: niftyQ ? Number(niftyQ.percChange.toFixed(2)) : baseData.indexChg?.nifty ?? 0,
      midcap: midcapQ ? Number(midcapQ.percChange.toFixed(2)) : baseData.indexChg?.midcap ?? 0,
      smallcap: smallcapQ ? Number(smallcapQ.percChange.toFixed(2)) : baseData.indexChg?.smallcap ?? 0,
      vix: vixQ ? Number(vixQ.percChange.toFixed(2)) : baseData.indexChg?.vix ?? 0,
    },
    nifty: niftyQ
      ? {
          ...baseData.nifty,
          chg: Number(niftyQ.percChange.toFixed(2)),
        }
      : baseData.nifty,
    today: updatedToday,
    recentDays: updatedRecentDays,
    near: updatedNear,
    clusters: updatedClusters,
    rotation: updatedRotation,
    volume_surge: updatedVolumeSurge,
    basing_leaders: updatedBasingLeaders,
    strong_themes: updatedStrongThemes,
    recent_ipos: updatedRecentIpos,
    indices: updatedIndices,
    sector_stocks: updatedSectorStocks,
    market_mood: updatedMarketMood,
    closing_bell: updatedClosingBell,
  };

  return { merged, isLiveMcp: true, mcpDate: parsedTs.dateStr };
}
