import React, { useMemo, useState } from 'react';
import { RecentIpoItem } from '@/types/data';
import {
  Sparkles,
  Search,
  Copy,
  Check,
  Download,
  ExternalLink,
  Calendar,
  ArrowUpDown,
  RotateCcw,
} from 'lucide-react';
import { openStockChart } from '@/lib/chartEvents';
import { AddToWatchlistButton } from '@/components/AddToWatchlistButton';

interface RecentIposViewProps {
  items?: RecentIpoItem[];
}

type SortKey =
  | 'listing_date'
  | 'close'
  | 'chg_1d'
  | 'chg_1w'
  | 'chg_1m'
  | 'chg_3m'
  | 'from_listing_pct'
  | 'from_52w_high'
  | 'rs';

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split('-');
  const idx = Number(m) - 1;
  return idx >= 0 && idx < 12 ? `${MONTH_NAMES[idx]} ${y}` : ym;
}

export const RecentIposView: React.FC<RecentIposViewProps> = ({ items = [] }) => {
  const [selectedYear, setSelectedYear] = useState<string>('ALL');
  const [selectedMonth, setSelectedMonth] = useState<string>('ALL');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [seriesFilter, setSeriesFilter] = useState<'ALL' | 'MAINBOARD' | 'SME'>('ALL');
  const [minRs, setMinRs] = useState<number>(0);
  const [onlyAbove50, setOnlyAbove50] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortKey, setSortKey] = useState<SortKey>('listing_date');
  const [sortDesc, setSortDesc] = useState<boolean>(true);
  const [copied, setCopied] = useState<boolean>(false);

  const years = useMemo(() => {
    const s = new Set<string>();
    items.forEach((it) => {
      if (it.listing_date && it.listing_date.length >= 4) {
        s.add(it.listing_date.slice(0, 4));
      }
    });
    return Array.from(s).sort((a, b) => b.localeCompare(a));
  }, [items]);

  const months = useMemo(() => {
    const s = new Set<string>();
    items.forEach((it) => {
      if (it.listing_date && it.listing_date.length >= 7) {
        const yr = it.listing_date.slice(0, 4);
        if (selectedYear === 'ALL' || yr === selectedYear) {
          s.add(it.listing_date.slice(0, 7));
        }
      }
    });
    return Array.from(s).sort((a, b) => b.localeCompare(a));
  }, [items, selectedYear]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = items.filter((it) => {
      if (selectedYear !== 'ALL' && !it.listing_date.startsWith(selectedYear)) return false;
      if (selectedMonth !== 'ALL' && !it.listing_date.startsWith(selectedMonth)) return false;
      if (fromDate && it.listing_date < fromDate) return false;
      if (toDate && it.listing_date > toDate) return false;
      if (seriesFilter === 'MAINBOARD' && it.series !== 'EQ' && it.series !== 'BE') return false;
      if (seriesFilter === 'SME' && it.series !== 'SM' && it.series !== 'ST') return false;
      if (minRs > 0 && (it.rs ?? -1) < minRs) return false;
      if (onlyAbove50 && it.above_50_dma !== true) return false;
      if (q) {
        const match =
          it.symbol.toLowerCase().includes(q) ||
          it.name.toLowerCase().includes(q) ||
          it.industry.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortKey === 'listing_date') {
        const cmp = a.listing_date.localeCompare(b.listing_date);
        return sortDesc ? -cmp : cmp;
      }
      const va = a[sortKey] ?? -999999;
      const vb = b[sortKey] ?? -999999;
      return sortDesc ? vb - va : va - vb;
    });
  }, [
    items,
    selectedYear,
    selectedMonth,
    fromDate,
    toDate,
    seriesFilter,
    minRs,
    onlyAbove50,
    searchQuery,
    sortKey,
    sortDesc,
  ]);

  const stats = useMemo(() => {
    const with50 = filtered.filter((x) => x.above_50_dma !== null);
    const above50Count = with50.filter((x) => x.above_50_dma === true).length;
    const above50Pct = with50.length > 0 ? Math.round((above50Count / with50.length) * 100) : 0;

    const withRs = filtered.filter((x) => x.rs !== null);
    const avgRs = withRs.length > 0 ? Math.round(withRs.reduce((acc, c) => acc + (c.rs ?? 0), 0) / withRs.length) : 0;

    const topRs = [...withRs].sort((a, b) => (b.rs ?? 0) - (a.rs ?? 0))[0] || null;
    const newest = [...filtered].sort((a, b) => b.listing_date.localeCompare(a.listing_date))[0] || null;
    return { above50Pct, avgRs, topRs, newest };
  }, [filtered]);

  const chartContext = useMemo(
    () => ({
      title: `Recent IPOs (${filtered.length})`,
      symbols: filtered.map((s) => s.symbol),
    }),
    [filtered]
  );

  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortDesc(!sortDesc);
    else {
      setSortKey(key);
      setSortDesc(true);
    }
  };

  const handleReset = () => {
    setSelectedYear('ALL');
    setSelectedMonth('ALL');
    setFromDate('');
    setToDate('');
    setSeriesFilter('ALL');
    setMinRs(0);
    setOnlyAbove50(false);
    setSearchQuery('');
  };

  const handleCopyTv = () => {
    const txt = filtered.map((s) => `NSE:${s.symbol}`).join(',');
    navigator.clipboard.writeText(txt);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadTv = () => {
    const txt = filtered.map((s) => `NSE:${s.symbol}`).join('\n');
    const blob = new Blob([txt], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'recent_ipos_tradingview.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  const fmtPct = (v: number | null) => {
    if (v === null || Number.isNaN(v)) return <span className="text-zinc-500">—</span>;
    const cls = v > 0 ? 'text-teal-500' : v < 0 ? 'text-clay-500' : 'text-zinc-400';
    return (
      <span className={`font-mono font-semibold ${cls}`}>
        {v > 0 ? `+${v.toFixed(1)}%` : `${v.toFixed(1)}%`}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header & Summary Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 p-6 rounded-2xl bg-gradient-to-br from-teal-500/10 via-white to-white dark:from-teal-950/30 dark:via-zinc-900/60 dark:to-zinc-950 border border-teal-500/20 dark:border-teal-800/30 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 text-teal-600 dark:text-teal-400 font-bold text-sm">
              <Sparkles className="w-4 h-4" />
              <span>Recent IPOs (Last 3 Years)</span>
            </div>
            <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Official NSE listings over the past 3 years with RS Rating, 50-DMA trend health, multi-timeframe returns,
              and post-listing performance. Filter by listing month, custom date range, or RS strength.
            </p>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              onClick={handleCopyTv}
              disabled={filtered.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-teal-600 hover:bg-teal-700 disabled:opacity-40 text-white transition-colors cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? `Copied ${filtered.length}` : 'Copy for TradingView'}</span>
            </button>
            <button
              onClick={handleDownloadTv}
              disabled={filtered.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 disabled:opacity-40 text-zinc-700 dark:text-zinc-200 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>.txt</span>
            </button>
          </div>
        </div>

        <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-4 rounded-2xl bg-white dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 shadow-sm flex flex-col justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">IPOs Shown</span>
            <span className="text-2xl font-bold font-mono text-zinc-900 dark:text-white mt-1">{filtered.length}</span>
            <span className="text-[11px] text-zinc-400">of {items.length} (3Y total)</span>
          </div>
          <div className="p-4 rounded-2xl bg-white dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 shadow-sm flex flex-col justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Above 50-DMA</span>
            <span className="text-2xl font-bold font-mono text-teal-600 dark:text-teal-400 mt-1">{stats.above50Pct}%</span>
            <span className="text-[11px] text-zinc-400">Avg RS: {stats.avgRs || '—'}</span>
          </div>
          <div className="p-4 rounded-2xl bg-white dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 shadow-sm flex flex-col justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Top RS IPO</span>
            <button
              onClick={() => stats.topRs && openStockChart(stats.topRs.symbol, chartContext)}
              className="text-left text-lg font-bold font-mono text-teal-600 dark:text-teal-400 hover:underline truncate mt-1 cursor-pointer"
            >
              {stats.topRs ? stats.topRs.symbol : '—'}
            </button>
            <span className="text-[11px] text-zinc-400">
              {stats.topRs ? `RS ${stats.topRs.rs} · ${stats.topRs.listing_date}` : 'No RS data'}
            </span>
          </div>
          <div className="p-4 rounded-2xl bg-white dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 shadow-sm flex flex-col justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Newest Listing</span>
            <button
              onClick={() => stats.newest && openStockChart(stats.newest.symbol, chartContext)}
              className="text-left text-lg font-bold font-mono text-zinc-900 dark:text-white hover:text-teal-500 truncate mt-1 cursor-pointer"
            >
              {stats.newest ? stats.newest.symbol : '—'}
            </button>
            <span className="text-[11px] text-zinc-400">{stats.newest ? stats.newest.listing_date : '—'}</span>
          </div>
        </div>
      </div>

      {/* Filters Panel */}
      <div className="p-4 rounded-2xl bg-white dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Year Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold text-zinc-500 mr-1 inline-flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5" /> Listing Year:
            </span>
            <button
              onClick={() => {
                setSelectedYear('ALL');
                setSelectedMonth('ALL');
              }}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                selectedYear === 'ALL'
                  ? 'bg-teal-600 text-white'
                  : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700'
              }`}
            >
              All (3Y)
            </button>
            {years.map((yr) => (
              <button
                key={yr}
                onClick={() => {
                  setSelectedYear(yr);
                  setSelectedMonth('ALL');
                }}
                className={`px-3 py-1 rounded-lg text-xs font-semibold font-mono transition-colors cursor-pointer ${
                  selectedYear === yr
                    ? 'bg-teal-600 text-white'
                    : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                }`}
              >
                {yr}
              </button>
            ))}
          </div>

          <button
            onClick={handleReset}
            className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-teal-500 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Filters</span>
          </button>
        </div>

        {/* Month, Custom Date Range, Series, Min RS, Search */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          {/* Month Dropdown */}
          <div>
            <label className="block text-[11px] font-semibold text-zinc-500 mb-1">Listing Month</label>
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-xl text-xs bg-zinc-50 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100"
            >
              <option value="ALL">All Months ({months.length})</option>
              {months.map((m) => (
                <option key={m} value={m}>
                  {formatMonthLabel(m)}
                </option>
              ))}
            </select>
          </div>

          {/* From Date */}
          <div>
            <label className="block text-[11px] font-semibold text-zinc-500 mb-1">Listed From</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-xl text-xs font-mono bg-zinc-50 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100"
            />
          </div>

          {/* To Date */}
          <div>
            <label className="block text-[11px] font-semibold text-zinc-500 mb-1">Listed To</label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-xl text-xs font-mono bg-zinc-50 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100"
            />
          </div>

          {/* Board / Series */}
          <div>
            <label className="block text-[11px] font-semibold text-zinc-500 mb-1">Board / Series</label>
            <select
              value={seriesFilter}
              onChange={(e) => setSeriesFilter(e.target.value as 'ALL' | 'MAINBOARD' | 'SME')}
              className="w-full px-2.5 py-1.5 rounded-xl text-xs bg-zinc-50 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100"
            >
              <option value="ALL">All Boards (EQ + SME)</option>
              <option value="MAINBOARD">Mainboard (EQ / BE)</option>
              <option value="SME">SME (SM / ST)</option>
            </select>
          </div>

          {/* Min RS + 50-DMA */}
          <div>
            <label className="block text-[11px] font-semibold text-zinc-500 mb-1">Min RS &amp; Trend</label>
            <div className="flex items-center gap-2">
              <select
                value={minRs}
                onChange={(e) => setMinRs(Number(e.target.value))}
                className="flex-1 px-2 py-1.5 rounded-xl text-xs bg-zinc-50 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100"
              >
                <option value={0}>Any RS</option>
                <option value={50}>RS ≥ 50</option>
                <option value={70}>RS ≥ 70</option>
                <option value={80}>RS ≥ 80</option>
                <option value={90}>RS ≥ 90</option>
              </select>
              <button
                onClick={() => setOnlyAbove50(!onlyAbove50)}
                className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                  onlyAbove50
                    ? 'bg-teal-600 text-white border-teal-600'
                    : 'bg-zinc-50 dark:bg-zinc-800/80 border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300'
                }`}
                title="Only stocks trading above 50-DMA"
              >
                &gt;50D
              </button>
            </div>
          </div>

          {/* Search */}
          <div>
            <label className="block text-[11px] font-semibold text-zinc-500 mb-1">Search</label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Symbol, name, sector..."
                className="w-full pl-8 pr-2.5 py-1.5 rounded-xl text-xs bg-zinc-50 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Results Table */}
      <div className="rounded-2xl bg-white dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-zinc-800 text-[11px] uppercase tracking-wider text-zinc-500 bg-zinc-50/70 dark:bg-zinc-900/80">
                <th className="py-3 px-4 font-semibold">Symbol / Company</th>
                <th
                  onClick={() => handleSort('listing_date')}
                  className="py-3 px-3 font-semibold cursor-pointer hover:text-teal-500 whitespace-nowrap"
                >
                  <span className="inline-flex items-center gap-1">
                    Listed <ArrowUpDown className="w-3 h-3" />
                  </span>
                </th>
                <th
                  onClick={() => handleSort('close')}
                  className="py-3 px-3 font-semibold text-right cursor-pointer hover:text-teal-500"
                >
                  Close (₹)
                </th>
                <th
                  onClick={() => handleSort('chg_1d')}
                  className="py-3 px-3 font-semibold text-right cursor-pointer hover:text-teal-500"
                >
                  1D %
                </th>
                <th
                  onClick={() => handleSort('chg_1w')}
                  className="py-3 px-3 font-semibold text-right cursor-pointer hover:text-teal-500"
                >
                  1W %
                </th>
                <th
                  onClick={() => handleSort('chg_1m')}
                  className="py-3 px-3 font-semibold text-right cursor-pointer hover:text-teal-500"
                >
                  1M %
                </th>
                <th
                  onClick={() => handleSort('chg_3m')}
                  className="py-3 px-3 font-semibold text-right cursor-pointer hover:text-teal-500"
                >
                  3M %
                </th>
                <th
                  onClick={() => handleSort('from_listing_pct')}
                  className="py-3 px-3 font-semibold text-right cursor-pointer hover:text-teal-500 whitespace-nowrap"
                >
                  Since IPO
                </th>
                <th
                  onClick={() => handleSort('from_52w_high')}
                  className="py-3 px-3 font-semibold text-right cursor-pointer hover:text-teal-500 whitespace-nowrap"
                >
                  vs 52W
                </th>
                <th
                  onClick={() => handleSort('rs')}
                  className="py-3 px-3 font-semibold text-right cursor-pointer hover:text-teal-500"
                >
                  RS
                </th>
                <th className="py-3 px-3 font-semibold text-center">50-DMA</th>
                <th className="py-3 px-3 font-semibold">Industry</th>
                <th className="py-3 px-3 font-semibold text-right">TV</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={13} className="py-12 text-center text-zinc-500">
                    No IPOs match the selected filters.
                  </td>
                </tr>
              ) : (
                filtered.map((item) => (
                  <tr
                    key={item.symbol}
                    onClick={() => openStockChart(item.symbol, chartContext)}
                    className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors cursor-pointer"
                  >
                    <td className="py-2.5 px-4">
                      <div className="flex items-center gap-2">
                        <span className="font-bold font-mono text-zinc-900 dark:text-white hover:text-teal-500">
                          {item.symbol}
                        </span>
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-zinc-100 dark:bg-zinc-800 text-zinc-500">
                          {item.series}
                        </span>
                      </div>
                      <div className="text-[11px] text-zinc-400 truncate max-w-[200px]" title={item.name}>
                        {item.name}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-zinc-600 dark:text-zinc-300 whitespace-nowrap">
                      {item.listing_date}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                      ₹{item.close.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                    </td>
                    <td className="py-2.5 px-3 text-right">{fmtPct(item.chg_1d)}</td>
                    <td className="py-2.5 px-3 text-right">{fmtPct(item.chg_1w)}</td>
                    <td className="py-2.5 px-3 text-right">{fmtPct(item.chg_1m)}</td>
                    <td className="py-2.5 px-3 text-right">{fmtPct(item.chg_3m)}</td>
                    <td className="py-2.5 px-3 text-right">{fmtPct(item.from_listing_pct)}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-zinc-500">
                      {item.from_52w_high !== null ? `${item.from_52w_high.toFixed(1)}%` : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      {item.rs !== null ? (
                        <span
                          className={`px-2 py-0.5 rounded-md font-mono font-bold text-[11px] ${
                            item.rs >= 80
                              ? 'bg-teal-500/15 text-teal-600 dark:text-teal-400'
                              : item.rs >= 60
                              ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                              : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-500'
                          }`}
                        >
                          {item.rs}
                        </span>
                      ) : (
                        <span className="text-zinc-500">—</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono">
                      {item.above_50_dma === null ? (
                        <span className="text-zinc-500">—</span>
                      ) : item.above_50_dma ? (
                        <span className="text-teal-500 font-semibold">
                          Above {item.pct_ema50 !== null ? `(+${item.pct_ema50.toFixed(0)}%)` : ''}
                        </span>
                      ) : (
                        <span className="text-clay-500">
                          Below {item.pct_ema50 !== null ? `(${item.pct_ema50.toFixed(0)}%)` : ''}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-zinc-500 dark:text-zinc-400 truncate max-w-[140px]">
                      {item.industry}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <div className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                        <AddToWatchlistButton symbol={item.symbol} compact />
                        <a
                          href={`https://in.tradingview.com/chart/?symbol=NSE:${encodeURIComponent(item.symbol)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center justify-center p-1.5 rounded-lg text-zinc-400 hover:text-teal-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                          title="Open in TradingView"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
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
