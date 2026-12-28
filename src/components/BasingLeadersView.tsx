import React, { useMemo, useState } from 'react';
import { BasingLeaderItem } from '@/types/data';
import {
  Crosshair,
  Search,
  Copy,
  Check,
  Download,
  ExternalLink,
  ArrowUpDown,
  RotateCcw,
  BarChart2,
} from 'lucide-react';
import { openStockChart } from '@/lib/chartEvents';
import { AddToWatchlistButton } from '@/components/AddToWatchlistButton';

interface BasingLeadersViewProps {
  items?: BasingLeaderItem[];
}

type SortField = 'rs' | 'tightness_15d' | 'vol_dryup' | 'from_52w_high' | 'chg_1y' | 'chg_3m' | 'pct_ema50' | 'symbol';

export const BasingLeadersView: React.FC<BasingLeadersViewProps> = ({ items = [] }) => {
  // Clean 4-rule defaults for Stage 2 Uptrend + Forming a Base
  const [minRs, setMinRs] = useState<number>(75);
  const [maxDepth, setMaxDepth] = useState<number>(22); // e.g. up to -22% from 52W High
  const [minDepth, setMinDepth] = useState<number>(3);  // at least -3% pullback (not extended)
  const [maxTightness, setMaxTightness] = useState<number>(12); // <= 12% 15D range
  const [maxVolDryup, setMaxVolDryup] = useState<number>(1.0); // 5D vol / 30D vol <= 1.0x
  const [minEma50, setMinEma50] = useState<number>(-2.0); // >= -2% from 50 EMA
  const [minVolK, setMinVolK] = useState<number>(200);
  const [search, setSearch] = useState<string>('');
  const [sortField, setSortField] = useState<SortField>('rs');
  const [sortDesc, setSortDesc] = useState<boolean>(true);
  const [copied, setCopied] = useState<boolean>(false);

  const resetDefaults = () => {
    setMinRs(75);
    setMinDepth(3);
    setMaxDepth(22);
    setMaxTightness(12);
    setMaxVolDryup(1.0);
    setMinEma50(-2.0);
    setMinVolK(200);
    setSearch('');
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items
      .filter((st) => {
        if (st.rs < minRs) return false;
        if (st.from_52w_high > -minDepth || st.from_52w_high < -maxDepth) return false;
        if (st.tightness_15d > maxTightness) return false;
        if (st.vol_dryup > maxVolDryup) return false;
        if (st.pct_ema50 < minEma50) return false;
        if (st.vol_30d < minVolK * 1000) return false;
        if (q && !st.symbol.toLowerCase().includes(q) && !st.industry.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortField === 'symbol') {
          return sortDesc ? b.symbol.localeCompare(a.symbol) : a.symbol.localeCompare(b.symbol);
        }
        const av = (a[sortField] ?? -999999) as number;
        const bv = (b[sortField] ?? -999999) as number;
        return sortDesc ? bv - av : av - bv;
      });
  }, [items, minRs, minDepth, maxDepth, maxTightness, maxVolDryup, minEma50, minVolK, search, sortField, sortDesc]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDesc(!sortDesc);
    } else {
      setSortField(field);
      setSortDesc(field !== 'symbol' && field !== 'tightness_15d' && field !== 'vol_dryup');
    }
  };

  const handleCopyTv = () => {
    const text = filtered.map((s) => `NSE:${s.symbol}`).join(',');
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const handleExportCsv = () => {
    const header = 'Symbol,Close,1D %,1W %,1M %,3M %,1Y %,RS,vs 52W High %,15D Range %,vs 50EMA %,Vol DryUp (5D/30D),30D Avg Vol,Industry\n';
    const rows = filtered
      .map((s) =>
        [
          s.symbol,
          s.close,
          s.pct_chg_1d,
          s.chg_1w ?? '',
          s.chg_1m ?? '',
          s.chg_3m ?? '',
          s.chg_1y ?? '',
          s.rs,
          s.from_52w_high,
          s.tightness_15d,
          s.pct_ema50,
          s.vol_dryup,
          s.vol_30d,
          `"${s.industry}"`,
        ].join(',')
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `basing_leaders_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderPct = (val: number | null) => {
    if (val === null || val === undefined) return <span className="text-zinc-400 font-mono text-xs">—</span>;
    return (
      <span className={`font-mono text-xs font-semibold tabular-nums ${val >= 0 ? 'text-teal-600 dark:text-teal-400' : 'text-clay-500'}`}>
        {val > 0 ? '+' : ''}{val.toFixed(1)}%
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header & Filter Panel */}
      <div className="p-6 rounded-2xl bg-white dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 shadow-sm space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Crosshair className="w-5 h-5 text-teal-500" />
              <h2 className="text-lg font-bold text-zinc-900 dark:text-white">
                Basing Leaders (Stage 2 Watchlist)
              </h2>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-teal-500/15 text-teal-600 dark:text-teal-400">
                {filtered.length} matches
              </span>
            </div>
            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400 max-w-3xl">
              Stocks in a confirmed prior uptrend (high RS &amp; holding near 50 EMA) that are currently resting in a tight, quiet-volume base before a potential breakout.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={resetDefaults}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
            <button
              onClick={handleCopyTv}
              disabled={filtered.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-teal-600 hover:bg-teal-700 disabled:opacity-40 text-white transition-colors"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied!' : 'Copy TradingView List'}
            </button>
            <button
              onClick={handleExportCsv}
              disabled={filtered.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700 disabled:opacity-40 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
          </div>
        </div>

        {/* 4 Transparent Filter Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-3 border-t border-zinc-100 dark:border-zinc-800">
          <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950/50 border border-zinc-200/60 dark:border-zinc-800">
            <div className="flex justify-between text-xs mb-1.5">
              <span className="font-medium text-zinc-600 dark:text-zinc-400">Min RS Rating</span>
              <span className="font-mono font-bold text-teal-600 dark:text-teal-400">&ge; {minRs}</span>
            </div>
            <input
              type="range"
              min={65}
              max={95}
              step={5}
              value={minRs}
              onChange={(e) => setMinRs(Number(e.target.value))}
              className="w-full accent-teal-600 cursor-pointer"
            />
          </div>

          <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950/50 border border-zinc-200/60 dark:border-zinc-800">
            <div className="flex justify-between text-xs mb-1.5">
              <span className="font-medium text-zinc-600 dark:text-zinc-400">Pullback from 52W High</span>
              <span className="font-mono font-bold text-teal-600 dark:text-teal-400">-{minDepth}% to -{maxDepth}%</span>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="range"
                min={0}
                max={15}
                step={1}
                value={minDepth}
                onChange={(e) => setMinDepth(Math.min(Number(e.target.value), maxDepth - 2))}
                className="w-1/2 accent-teal-600 cursor-pointer"
                title="Minimum pullback %"
              />
              <input
                type="range"
                min={10}
                max={30}
                step={2}
                value={maxDepth}
                onChange={(e) => setMaxDepth(Math.max(Number(e.target.value), minDepth + 2))}
                className="w-1/2 accent-teal-600 cursor-pointer"
                title="Maximum pullback %"
              />
            </div>
          </div>

          <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950/50 border border-zinc-200/60 dark:border-zinc-800">
            <div className="flex justify-between text-xs mb-1.5">
              <span className="font-medium text-zinc-600 dark:text-zinc-400">Max 15D Range (Tightness)</span>
              <span className="font-mono font-bold text-teal-600 dark:text-teal-400">&le; {maxTightness}%</span>
            </div>
            <input
              type="range"
              min={5}
              max={20}
              step={1}
              value={maxTightness}
              onChange={(e) => setMaxTightness(Number(e.target.value))}
              className="w-full accent-teal-600 cursor-pointer"
            />
          </div>

          <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950/50 border border-zinc-200/60 dark:border-zinc-800">
            <div className="flex justify-between text-xs mb-1.5">
              <span className="font-medium text-zinc-600 dark:text-zinc-400">Max Vol Dry-Up (5D / 30D)</span>
              <span className="font-mono font-bold text-teal-600 dark:text-teal-400">&le; {maxVolDryup.toFixed(2)}x</span>
            </div>
            <input
              type="range"
              min={0.5}
              max={1.5}
              step={0.05}
              value={maxVolDryup}
              onChange={(e) => setMaxVolDryup(Number(e.target.value))}
              className="w-full accent-teal-600 cursor-pointer"
            />
          </div>

          <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950/50 border border-zinc-200/60 dark:border-zinc-800">
            <div className="flex justify-between text-xs mb-1.5">
              <span className="font-medium text-zinc-600 dark:text-zinc-400">Min Distance vs 50 EMA</span>
              <span className="font-mono font-bold text-teal-600 dark:text-teal-400">&ge; {minEma50}%</span>
            </div>
            <input
              type="range"
              min={-5}
              max={5}
              step={0.5}
              value={minEma50}
              onChange={(e) => setMinEma50(Number(e.target.value))}
              className="w-full accent-teal-600 cursor-pointer"
            />
          </div>

          <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950/50 border border-zinc-200/60 dark:border-zinc-800 flex flex-col justify-between">
            <div className="flex justify-between text-xs mb-1.5">
              <span className="font-medium text-zinc-600 dark:text-zinc-400">Min 30D Avg Volume</span>
              <span className="font-mono font-bold text-teal-600 dark:text-teal-400">&ge; {minVolK}K</span>
            </div>
            <input
              type="range"
              min={100}
              max={1000}
              step={50}
              value={minVolK}
              onChange={(e) => setMinVolK(Number(e.target.value))}
              className="w-full accent-teal-600 cursor-pointer"
            />
          </div>
        </div>

        {/* Search */}
        <div className="relative max-w-xs">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search symbol or sector..."
            className="w-full pl-9 pr-3 py-1.5 rounded-xl text-xs bg-zinc-100 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700/50 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
          />
        </div>
      </div>

      {/* Results Table with Sticky Header */}
      <div className="rounded-2xl bg-white dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 shadow-sm overflow-hidden">
        <div className="overflow-auto max-h-[70vh] relative">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10 shadow-sm">
              <tr className="bg-zinc-50 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                <th onClick={() => handleSort('symbol')} className="py-3 px-4 cursor-pointer hover:text-zinc-900 dark:hover:text-white select-none">
                  <span className="inline-flex items-center gap-1">Symbol <ArrowUpDown className="w-3 h-3 opacity-60" /></span>
                </th>
                <th className="py-3 px-3 text-right">Close (₹)</th>
                <th onClick={() => handleSort('rs')} className="py-3 px-3 text-right cursor-pointer hover:text-zinc-900 dark:hover:text-white select-none">
                  <span className="inline-flex items-center justify-end gap-1">RS <ArrowUpDown className="w-3 h-3 opacity-60" /></span>
                </th>
                <th onClick={() => handleSort('tightness_15d')} className="py-3 px-3 text-right cursor-pointer hover:text-zinc-900 dark:hover:text-white select-none">
                  <span className="inline-flex items-center justify-end gap-1">15D Range <ArrowUpDown className="w-3 h-3 opacity-60" /></span>
                </th>
                <th onClick={() => handleSort('vol_dryup')} className="py-3 px-3 text-right cursor-pointer hover:text-zinc-900 dark:hover:text-white select-none">
                  <span className="inline-flex items-center justify-end gap-1">Vol Dry-Up <ArrowUpDown className="w-3 h-3 opacity-60" /></span>
                </th>
                <th onClick={() => handleSort('from_52w_high')} className="py-3 px-3 text-right cursor-pointer hover:text-zinc-900 dark:hover:text-white select-none">
                  <span className="inline-flex items-center justify-end gap-1">vs 52W <ArrowUpDown className="w-3 h-3 opacity-60" /></span>
                </th>
                <th onClick={() => handleSort('pct_ema50')} className="py-3 px-3 text-right cursor-pointer hover:text-zinc-900 dark:hover:text-white select-none">
                  <span className="inline-flex items-center justify-end gap-1">vs 50EMA <ArrowUpDown className="w-3 h-3 opacity-60" /></span>
                </th>
                <th onClick={() => handleSort('chg_3m')} className="py-3 px-3 text-right cursor-pointer hover:text-zinc-900 dark:hover:text-white select-none">
                  <span className="inline-flex items-center justify-end gap-1">3M <ArrowUpDown className="w-3 h-3 opacity-60" /></span>
                </th>
                <th onClick={() => handleSort('chg_1y')} className="py-3 px-3 text-right cursor-pointer hover:text-zinc-900 dark:hover:text-white select-none">
                  <span className="inline-flex items-center justify-end gap-1">1Y <ArrowUpDown className="w-3 h-3 opacity-60" /></span>
                </th>
                <th className="py-3 px-4">Sub-Industry</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/60 text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-xs text-zinc-500">
                    No stocks match these thresholds. Try loosening Max 15D Range or Pullback depth.
                  </td>
                </tr>
              ) : (
                filtered.map((st) => (
                  <tr key={st.symbol} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors">
                    <td className="py-2.5 px-4">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openStockChart(st.symbol, { title: 'Basing Leaders', symbols: filtered.map((f) => f.symbol) })}
                          title="Open interactive chart"
                          className="font-mono font-bold text-zinc-900 dark:text-zinc-100 hover:text-teal-600 dark:hover:text-teal-400 inline-flex items-center gap-1 cursor-pointer"
                        >
                          {st.symbol}
                          <BarChart2 className="w-3 h-3 text-teal-500/80" />
                        </button>
                        <AddToWatchlistButton symbol={st.symbol} compact />
                        <a
                          href={`https://in.tradingview.com/chart/?symbol=NSE:${encodeURIComponent(st.symbol)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Open in TradingView"
                          className="text-zinc-400 hover:text-teal-500 transition-colors"
                        >
                          <ExternalLink className="w-3 h-3 opacity-60" />
                        </a>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs text-zinc-700 dark:text-zinc-300 tabular-nums">
                      ₹{st.close.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <span className="px-2 py-0.5 rounded font-mono text-xs font-bold bg-teal-500/15 text-teal-600 dark:text-teal-400">
                        {st.rs}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs font-semibold text-zinc-800 dark:text-zinc-200 tabular-nums">
                      {st.tightness_15d.toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums">
                      <span className={st.vol_dryup <= 0.75 ? 'text-teal-600 dark:text-teal-400 font-bold' : 'text-zinc-600 dark:text-zinc-400'}>
                        {st.vol_dryup.toFixed(2)}x
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs text-zinc-600 dark:text-zinc-400 tabular-nums">
                      {st.from_52w_high.toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums">
                      <span className={st.pct_ema50 >= 0 ? 'text-teal-600 dark:text-teal-400' : 'text-amber-500'}>
                        {st.pct_ema50 >= 0 ? '+' : ''}{st.pct_ema50.toFixed(1)}%
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right">{renderPct(st.chg_3m)}</td>
                    <td className="py-2.5 px-3 text-right">{renderPct(st.chg_1y)}</td>
                    <td className="py-2.5 px-4 text-xs text-zinc-500 dark:text-zinc-400 truncate max-w-[180px]">
                      {st.industry}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
