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

  // Compute live Advancers / Decliners across our tracked universe
  let adv = 0;
  let dec = 0;
  for (const row of baseData.near || []) {
    const q = stockMap.get(String(row[0]).toUpperCase());
    if (!q) continue;
    if (q.perChange > 0) adv++;
    else if (q.perChange < 0) dec++;
  }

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
          close: niftyQ.last,
          chg: Number(niftyQ.percChange.toFixed(2)),
        }
      : baseData.nifty,
    latest:
      adv + dec > 0
        ? {
            ...baseData.latest,
            date: parsedTs.dateStr,
            adv,
            dec,
          }
        : baseData.latest,
    indices: updatedIndices,
    sector_stocks: updatedSectorStocks,
  };

  return { merged, isLiveMcp: true, mcpDate: parsedTs.dateStr };
}
