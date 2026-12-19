import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  createChart,
  CandlestickSeries,
  HistogramSeries,
  LineSeries,
  ColorType,
  IChartApi,
} from 'lightweight-charts';
import { X, ExternalLink, Search, TrendingUp, BarChart2 } from 'lucide-react';

export type OhlcvTuple = [string, number, number, number, number, number]; // [date, o, h, l, c, vol]

interface StockChartModalProps {
  symbol: string | null;
  theme: 'dark' | 'light';
  allSymbols?: string[];
  onSelectSymbol: (sym: string) => void;
  onClose: () => void;
}

// In-memory cache per letter chunk so re-opening stocks is instant
const chunkCache: Record<string, Record<string, OhlcvTuple[]>> = {};

function calcEMA(data: { time: string; close: number }[], period: number) {
  const k = 2 / (period + 1);
  const res: { time: string; value: number }[] = [];
  let ema: number | null = null;
  for (let i = 0; i < data.length; i++) {
    const c = data[i].close;
    if (ema === null) {
      if (i + 1 >= period) {
        const sum = data.slice(i + 1 - period, i + 1).reduce((a, b) => a + b.close, 0);
        ema = sum / period;
        res.push({ time: data[i].time, value: Number(ema.toFixed(2)) });
      }
    } else {
      ema = c * k + ema * (1 - k);
      res.push({ time: data[i].time, value: Number(ema.toFixed(2)) });
    }
  }
  return res;
}

function calcSMA(data: { time: string; close: number }[], period: number) {
  const res: { time: string; value: number }[] = [];
  let sum = 0;
  for (let i = 0; i < data.length; i++) {
    sum += data[i].close;
    if (i >= period) sum -= data[i - period].close;
    if (i + 1 >= period) {
      res.push({ time: data[i].time, value: Number((sum / period).toFixed(2)) });
    }
  }
  return res;
}

function aggregateWeekly(bars: OhlcvTuple[]): OhlcvTuple[] {
  const weeks: Record<string, OhlcvTuple> = {};
  const order: string[] = [];
  for (const [dt, o, h, l, c, v] of bars) {
    const d = new Date(dt + 'T00:00:00Z');
    const day = d.getUTCDay(); // 0=Sun..6=Sat
    const diffToMon = (day + 6) % 7;
    const mon = new Date(d.getTime() - diffToMon * 86400000);
    const wkKey = mon.toISOString().slice(0, 10);
    if (!weeks[wkKey]) {
      weeks[wkKey] = [dt, o, h, l, c, v];
      order.push(wkKey);
    } else {
      const cur = weeks[wkKey];
      cur[0] = dt; // latest date in that week
      cur[2] = Math.max(cur[2], h);
      cur[3] = Math.min(cur[3], l);
      cur[4] = c;
      cur[5] += v;
    }
  }
  return order.map((k) => weeks[k]);
}

export const StockChartModal: React.FC<StockChartModalProps> = ({
  symbol,
  theme,
  allSymbols = [],
  onSelectSymbol,
  onClose,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);

  const [bars, setBars] = useState<OhlcvTuple[] | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [err, setErr] = useState<string | null>(null);
  const [tf, setTf] = useState<'1D' | '1W'>('1D');
  const [showEma20, setShowEma20] = useState<boolean>(true);
  const [showEma50, setShowEma50] = useState<boolean>(true);
  const [showSma200, setShowSma200] = useState<boolean>(true);
  const [show52wHigh, setShow52wHigh] = useState<boolean>(true);
  const [hoverBar, setHoverBar] = useState<{
    time: string;
    o: number;
    h: number;
    l: number;
    c: number;
    v: number;
    chg: number;
  } | null>(null);

  const [symQuery, setSymQuery] = useState<string>('');
  const [showDropdown, setShowDropdown] = useState<boolean>(false);

  // Close on Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Lazy-load letter chunk JSON when symbol changes
  useEffect(() => {
    if (!symbol) return;
    let cancelled = false;
    setSymQuery('');
    setShowDropdown(false);

    const load = async () => {
      setLoading(true);
      setErr(null);
      try {
        const first = symbol[0]?.toUpperCase() || '_';
        const bucket = /^[A-Z]$/.test(first) ? first : '_';
        if (!chunkCache[bucket]) {
          const res = await fetch(`./data/charts/${bucket}.json`, { cache: 'no-store' });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          chunkCache[bucket] = await res.json();
        }
        if (!cancelled) {
          const found = chunkCache[bucket][symbol];
          if (!found || found.length === 0) {
            setErr(`No chart history found for ${symbol}`);
            setBars(null);
          } else {
            setBars(found);
          }
        }
      } catch (e: any) {
        if (!cancelled) {
          setErr(e?.message || 'Failed to load chart data');
          setBars(null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [symbol]);

  const activeBars = useMemo(() => {
    if (!bars) return [];
    return tf === '1W' ? aggregateWeekly(bars) : bars;
  }, [bars, tf]);

  const latestSummary = useMemo(() => {
    if (activeBars.length === 0) return null;
    const last = activeBars[activeBars.length - 1];
    const prev = activeBars.length > 1 ? activeBars[activeBars.length - 2] : last;
    const chg = prev[4] > 0 ? ((last[4] - prev[4]) / prev[4]) * 100 : 0;
    return {
      time: last[0],
      o: last[1],
      h: last[2],
      l: last[3],
      c: last[4],
      v: last[5],
      chg,
    };
  }, [activeBars]);

  // Render Lightweight Chart
  useEffect(() => {
    if (!containerRef.current || activeBars.length === 0) return;

    const isDark = theme === 'dark';
    const bg = isDark ? '#09090b' : '#ffffff';
    const textCol = isDark ? '#a1a1aa' : '#52525b';
    const gridCol = isDark ? 'rgba(63, 63, 70, 0.25)' : 'rgba(228, 228, 231, 0.7)';

    const chart = createChart(containerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: bg },
        textColor: textCol,
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
      },
      grid: {
        vertLines: { color: gridCol },
        horzLines: { color: gridCol },
      },
      crosshair: {
        mode: 0,
      },
      rightPriceScale: {
        borderColor: gridCol,
      },
      timeScale: {
        borderColor: gridCol,
        timeVisible: false,
      },
      width: containerRef.current.clientWidth,
      height: 440,
    });
    chartRef.current = chart;

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#14b8a6',
      downColor: '#e11d48',
      borderVisible: false,
      wickUpColor: '#14b8a6',
      wickDownColor: '#e11d48',
    });

    const candleData = activeBars.map(([time, open, high, low, close]) => ({
      time,
      open,
      high,
      low,
      close,
    }));
    candleSeries.setData(candleData);

    // 52W High price line
    if (show52wHigh && bars && bars.length > 0) {
      const lookback = bars.slice(-252);
      const high52w = Math.max(...lookback.map((b) => b[2]));
      candleSeries.createPriceLine({
        price: high52w,
        color: '#f59e0b',
        lineWidth: 1,
        lineStyle: 2,
        axisLabelVisible: true,
        title: '52W High',
      });
    }

    // Volume histogram on bottom 20%
    const volSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: 'volume' },
      priceScaleId: 'volume',
    });
    chart.priceScale('volume').applyOptions({
      scaleMargins: { top: 0.8, bottom: 0 },
    });
    volSeries.setData(
      activeBars.map(([time, , , , close], idx) => {
        const prevClose = idx > 0 ? activeBars[idx - 1][4] : activeBars[idx][1];
        const up = close >= prevClose;
        return {
          time,
          value: activeBars[idx][5],
          color: up ? 'rgba(20, 184, 166, 0.45)' : 'rgba(225, 29, 72, 0.45)',
        };
      })
    );

    const closeSeriesInput = activeBars.map(([time, , , , close]) => ({ time, close }));

    if (showEma20) {
      const s20 = chart.addSeries(LineSeries, { color: '#38bdf8', lineWidth: 1, priceLineVisible: false });
      s20.setData(calcEMA(closeSeriesInput, tf === '1W' ? 10 : 20));
    }
    if (showEma50) {
      const s50 = chart.addSeries(LineSeries, { color: '#a855f7', lineWidth: 2, priceLineVisible: false });
      s50.setData(calcEMA(closeSeriesInput, tf === '1W' ? 20 : 50));
    }
    if (showSma200) {
      const s200 = chart.addSeries(LineSeries, { color: '#f97316', lineWidth: 2, priceLineVisible: false });
      s200.setData(calcSMA(closeSeriesInput, tf === '1W' ? 40 : 200));
    }

    // Visible range: show last ~130 bars by default for crisp readability
    if (activeBars.length > 130) {
      chart.timeScale().setVisibleLogicalRange({
        from: activeBars.length - 130,
        to: activeBars.length + 3,
      });
    } else {
      chart.timeScale().fitContent();
    }

    // Crosshair hover readout
    const barMap = new Map<string, { idx: number; bar: OhlcvTuple }>();
    activeBars.forEach((b, idx) => barMap.set(b[0], { idx, bar: b }));

    chart.subscribeCrosshairMove((param) => {
      if (!param.time) {
        setHoverBar(null);
        return;
      }
      const key = String(param.time);
      const found = barMap.get(key);
      if (found) {
        const { idx, bar } = found;
        const prevC = idx > 0 ? activeBars[idx - 1][4] : bar[1];
        const chg = prevC > 0 ? ((bar[4] - prevC) / prevC) * 100 : 0;
        setHoverBar({
          time: bar[0],
          o: bar[1],
          h: bar[2],
          l: bar[3],
          c: bar[4],
          v: bar[5],
          chg,
        });
      }
    });

    const handleResize = () => {
      if (containerRef.current && chartRef.current) {
        chartRef.current.applyOptions({ width: containerRef.current.clientWidth });
      }
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      chart.remove();
      chartRef.current = null;
    };
  }, [activeBars, bars, theme, tf, showEma20, showEma50, showSma200, show52wHigh]);

  const matchingSymbols = useMemo(() => {
    const q = symQuery.trim().toUpperCase();
    if (!q) return [];
    return allSymbols.filter((s) => s.includes(q)).slice(0, 10);
  }, [symQuery, allSymbols]);

  if (!symbol) return null;

  const displayBar = hoverBar || latestSummary;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl rounded-2xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3 bg-zinc-50 dark:bg-zinc-900/70">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center">
              <BarChart2 className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono font-bold text-base text-zinc-900 dark:text-white">
                  NSE:{symbol}
                </span>
                {displayBar && (
                  <span
                    className={`font-mono text-xs font-bold px-2 py-0.5 rounded ${
                      displayBar.chg >= 0
                        ? 'bg-teal-500/15 text-teal-600 dark:text-teal-400'
                        : 'bg-rose-500/15 text-rose-500'
                    }`}
                  >
                    ₹{displayBar.c.toLocaleString('en-IN', { maximumFractionDigits: 2 })}{' '}
                    ({displayBar.chg >= 0 ? '+' : ''}
                    {displayBar.chg.toFixed(2)}%)
                  </span>
                )}
              </div>
              {displayBar && (
                <div className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 flex flex-wrap gap-3 mt-0.5">
                  <span>{displayBar.time}</span>
                  <span>O: {displayBar.o}</span>
                  <span>H: {displayBar.h}</span>
                  <span>L: {displayBar.l}</span>
                  <span>C: {displayBar.c}</span>
                  <span>Vol: {(displayBar.v / 1000).toFixed(0)}K</span>
                </div>
              )}
            </div>
          </div>

          {/* Symbol Quick Jump + TradingView + Close */}
          <div className="flex items-center gap-2">
            {allSymbols.length > 0 && (
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400" />
                <input
                  type="text"
                  value={symQuery}
                  onFocus={() => setShowDropdown(true)}
                  onChange={(e) => {
                    setSymQuery(e.target.value);
                    setShowDropdown(true);
                  }}
                  placeholder="Switch symbol..."
                  className="pl-8 pr-2.5 py-1.5 rounded-lg text-xs font-mono bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 w-36 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                />
                {showDropdown && matchingSymbols.length > 0 && (
                  <div className="absolute right-0 mt-1 w-44 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 shadow-xl z-50 max-h-56 overflow-y-auto py-1">
                    {matchingSymbols.map((s) => (
                      <button
                        key={s}
                        onClick={() => onSelectSymbol(s)}
                        className="w-full text-left px-3 py-1.5 text-xs font-mono hover:bg-teal-500/10 text-zinc-800 dark:text-zinc-200"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <a
              href={`https://in.tradingview.com/chart/?symbol=NSE:${encodeURIComponent(symbol)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:border-teal-500/50"
            >
              TradingView <ExternalLink className="w-3 h-3" />
            </a>

            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-zinc-800"
              aria-label="Close chart"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Toolbar: Timeframe & Overlays */}
        <div className="px-5 py-2.5 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
            {(['1D', '1W'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTf(t)}
                className={`px-3 py-1 rounded-md font-mono font-semibold transition-all ${
                  tf === t
                    ? 'bg-white dark:bg-zinc-800 text-teal-600 dark:text-teal-400 shadow-xs'
                    : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-white'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
            <button
              onClick={() => setShowEma20(!showEma20)}
              className={`px-2 py-1 rounded-md border transition-all ${
                showEma20
                  ? 'border-sky-500/40 bg-sky-500/10 text-sky-500 font-semibold'
                  : 'border-zinc-200 dark:border-zinc-800 text-zinc-400'
              }`}
            >
              {tf === '1W' ? '10W EMA' : '20 EMA'}
            </button>
            <button
              onClick={() => setShowEma50(!showEma50)}
              className={`px-2 py-1 rounded-md border transition-all ${
                showEma50
                  ? 'border-purple-500/40 bg-purple-500/10 text-purple-400 font-semibold'
                  : 'border-zinc-200 dark:border-zinc-800 text-zinc-400'
              }`}
            >
              {tf === '1W' ? '20W EMA' : '50 EMA'}
            </button>
            <button
              onClick={() => setShowSma200(!showSma200)}
              className={`px-2 py-1 rounded-md border transition-all ${
                showSma200
                  ? 'border-orange-500/40 bg-orange-500/10 text-orange-400 font-semibold'
                  : 'border-zinc-200 dark:border-zinc-800 text-zinc-400'
              }`}
            >
              {tf === '1W' ? '40W SMA' : '200 SMA'}
            </button>
            <button
              onClick={() => setShow52wHigh(!show52wHigh)}
              className={`px-2 py-1 rounded-md border transition-all flex items-center gap-1 ${
                show52wHigh
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-500 font-semibold'
                  : 'border-zinc-200 dark:border-zinc-800 text-zinc-400'
              }`}
            >
              <TrendingUp className="w-3 h-3" /> 52W High
            </button>
          </div>
        </div>

        {/* Chart Canvas */}
        <div className="p-3 bg-white dark:bg-zinc-950 min-h-[460px] flex items-center justify-center relative">
          {loading ? (
            <div className="text-xs font-mono text-zinc-500">Loading {symbol} chart...</div>
          ) : err ? (
            <div className="text-xs font-mono text-rose-500">{err}</div>
          ) : (
            <div ref={containerRef} className="w-full h-[440px]" />
          )}
        </div>
      </div>
    </div>
  );
};
