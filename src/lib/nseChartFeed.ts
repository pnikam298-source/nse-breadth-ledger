import type { Bar, BarsRequest, DataFeed, SymbolMatch, SymbolSearchRequest } from 'openalgo-charts';
import { getLiveBar } from '@/lib/nseLiveMcp';

export type RawChartBar = [string, number, number, number, number, number];

const chunkCache = new Map<string, Record<string, RawChartBar[]>>();
const inflightChunks = new Map<string, Promise<Record<string, RawChartBar[]>>>();

function parseDateToUtcSec(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 1000);
}

async function fetchSymbolRawBars(symbol: string): Promise<RawChartBar[]> {
  const clean = symbol.trim().toUpperCase();
  if (!clean) return [];
  const bucket = /^[A-Z]/.test(clean[0]) ? clean[0] : '_';

  let chunk = chunkCache.get(bucket);
  if (!chunk) {
    let pending = inflightChunks.get(bucket);
    if (!pending) {
      pending = fetch(`./data/charts/${bucket}.json`)
        .then(async (res) => {
          if (!res.ok) {
            throw new Error(`Failed to load chart data (${res.status})`);
          }
          return (await res.json()) as Record<string, RawChartBar[]>;
        })
        .finally(() => {
          inflightChunks.delete(bucket);
        });
      inflightChunks.set(bucket, pending);
    }
    chunk = await pending;
    chunkCache.set(bucket, chunk);
  }
  return chunk[clean] ?? [];
}

function toDailyBars(raw: RawChartBar[]): Bar[] {
  return raw.map(([dateStr, open, high, low, close, volume]) => ({
    time: parseDateToUtcSec(dateStr) as Bar['time'],
    open,
    high,
    low,
    close,
    volume,
  }));
}

function aggregateWeekly(daily: Bar[]): Bar[] {
  const out: Bar[] = [];
  let curWeekKey = '';
  let curBar: Bar | null = null;

  for (const b of daily) {
    const d = new Date((b.time as number) * 1000);
    const day = d.getUTCDay();
    const diff = day === 0 ? -6 : 1 - day;
    const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + diff));
    const weekKey = monday.toISOString().slice(0, 10);

    if (weekKey !== curWeekKey) {
      if (curBar) out.push(curBar);
      curWeekKey = weekKey;
      curBar = {
        time: Math.floor(monday.getTime() / 1000) as Bar['time'],
        open: b.open,
        high: b.high,
        low: b.low,
        close: b.close,
        volume: b.volume ?? 0,
      };
    } else if (curBar) {
      curBar.high = Math.max(curBar.high, b.high);
      curBar.low = Math.min(curBar.low, b.low);
      curBar.close = b.close;
      curBar.volume = (curBar.volume ?? 0) + (b.volume ?? 0);
    }
  }
  if (curBar) out.push(curBar);
  return out;
}

function aggregateMonthly(daily: Bar[]): Bar[] {
  const out: Bar[] = [];
  let curMonthKey = '';
  let curBar: Bar | null = null;

  for (const b of daily) {
    const d = new Date((b.time as number) * 1000);
    const monthStart = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
    const monthKey = `${d.getUTCFullYear()}-${d.getUTCMonth()}`;

    if (monthKey !== curMonthKey) {
      if (curBar) out.push(curBar);
      curMonthKey = monthKey;
      curBar = {
        time: Math.floor(monthStart / 1000) as Bar['time'],
        open: b.open,
        high: b.high,
        low: b.low,
        close: b.close,
        volume: b.volume ?? 0,
      };
    } else if (curBar) {
      curBar.high = Math.max(curBar.high, b.high);
      curBar.low = Math.min(curBar.low, b.low);
      curBar.close = b.close;
      curBar.volume = (curBar.volume ?? 0) + (b.volume ?? 0);
    }
  }
  if (curBar) out.push(curBar);
  return out;
}

export class NseChartDataFeed implements DataFeed {
  private symbols: string[] = [];

  constructor(symbols: string[] = []) {
    this.symbols = symbols;
  }

  setSymbols(symbols: string[]) {
    this.symbols = symbols;
  }

  async getBars(req: BarsRequest): Promise<Bar[]> {
    const raw = await fetchSymbolRawBars(req.symbol);
    const daily = raw.length ? toDailyBars(raw) : [];
    const live = getLiveBar(req.symbol);
    if (live) {
      const liveTime = parseDateToUtcSec(live.date) as Bar['time'];
      const last = daily[daily.length - 1];
      if (!last || (liveTime as number) > (last.time as number)) {
        daily.push({
          time: liveTime,
          open: live.open,
          high: live.high,
          low: live.low,
          close: live.close,
          volume: live.volume,
        });
      } else if ((liveTime as number) === (last.time as number)) {
        daily[daily.length - 1] = {
          time: liveTime,
          open: live.open,
          high: live.high,
          low: live.low,
          close: live.close,
          volume: live.volume,
        };
      }
    }
    if (!daily.length) return [];
    const iv = (req.interval || 'D').trim();

    let bars: Bar[];
    if (iv === 'W' || iv === '1W' || iv === '1w') {
      bars = aggregateWeekly(daily);
    } else if (iv === 'M' || iv === '1M') {
      bars = aggregateMonthly(daily);
    } else {
      bars = daily;
    }

    if (req.from !== undefined || req.to !== undefined) {
      const from = req.from ?? 0;
      const to = req.to ?? Number.MAX_SAFE_INTEGER;
      bars = bars.filter((b) => (b.time as number) >= from && (b.time as number) <= to);
    }

    if (req.countBack !== undefined && req.countBack > 0 && bars.length > req.countBack) {
      bars = bars.slice(-req.countBack);
    }

    return bars;
  }

  async searchSymbols(request: SymbolSearchRequest): Promise<SymbolMatch[]> {
    if (request.signal?.aborted) return [];
    const q = request.query.trim().toUpperCase();
    const list = q
      ? this.symbols.filter((s) => s.includes(q))
      : this.symbols;

    return list.slice(0, 40).map((sym) => ({
      symbol: sym,
      exchange: 'NSE',
      name: `${sym} · NSE Equity`,
      assetClass: 'Equity',
    }));
  }
}
