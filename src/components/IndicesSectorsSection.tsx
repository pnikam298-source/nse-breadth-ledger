import React, { useMemo, useState } from 'react';
import { IndexPerformanceItem, StockPerfItem } from '@/types/data';
import {
  ArrowUpDown,
  Search,
  TrendingUp,
  Layers,
  ChevronRight,
  ChevronDown,
  ExternalLink,
  Copy,
  Check,
  BarChart2,
} from 'lucide-react';
import { openStockChart } from '@/lib/chartEvents';
import { AddToWatchlistButton } from '@/components/AddToWatchlistButton';

interface IndicesSectorsSectionProps {
  indices?: IndexPerformanceItem[];
  sectorStocks?: Record<string, StockPerfItem[]>;
}

type CategoryFilter = 'Sectoral' | 'Broad Market' | 'Thematic' | 'Strategy' | 'All';
type SortField = 'name' | 'chg_1d' | 'chg_1w' | 'chg_1m' | 'chg_1y' | 'chg_5y' | 'from_52w_high';
type StockSortField = 'symbol' | 'chg_1d' | 'chg_1w' | 'chg_1m' | 'chg_1y' | 'from_52w_high' | 'rs';

const CATEGORIES: CategoryFilter[] = ['Sectoral', 'Broad Market', 'Thematic', 'Strategy', 'All'];

export const IndicesSectorsSection: React.FC<IndicesSectorsSectionProps> = ({
  indices = [],
  sectorStocks = {},
}) => {
  const [category, setCategory] = useState<CategoryFilter>('Sectoral');
  const [relativeMode, setRelativeMode] = useState<boolean>(false);
  const [search, setSearch] = useState<string>('');
  const [sortField, setSortField] = useState<SortField>('chg_1d');
  const [sortDesc, setSortDesc] = useState<boolean>(true);
  const [expandedIndex, setExpandedIndex] = useState<string | null>(null);
  const [stockSortField, setStockSortField] = useState<StockSortField>('chg_1d');
  const [stockSortDesc, setStockSortDesc] = useState<boolean>(true);
  const [copiedSector, setCopiedSector] = useState<string | null>(null);

  const nifty50 = useMemo(
    () => indices.find((i) => i.name.trim().toLowerCase() === 'nifty 50'),
    [indices]
  );

  const getVal = (
    item: IndexPerformanceItem,
    field: keyof Pick<IndexPerformanceItem, 'chg_1d' | 'chg_1w' | 'chg_1m' | 'chg_1y' | 'chg_5y'>
  ): number | null => {
    const raw = item[field];
    if (raw === null || raw === undefined) return null;
    if (!relativeMode || !nifty50 || item.name.trim().toLowerCase() === 'nifty 50') {
      return raw;
    }
    const base = nifty50[field];
    if (base === null || base === undefined) return raw;
    return Number((raw - base).toFixed(2));
  };

  const getStockVal = (
    stock: StockPerfItem,
    field: keyof Pick<StockPerfItem, 'chg_1d' | 'chg_1w' | 'chg_1m' | 'chg_1y'>
  ): number | null => {
    const raw = stock[field];
    if (raw === null || raw === undefined) return null;
    if (!relativeMode || !nifty50) return raw;
    const base = nifty50[field];
    if (base === null || base === undefined) return raw;
    return Number((raw - base).toFixed(2));
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return indices
      .filter((item) => {
        if (category !== 'All' && item.category !== category) return false;
        if (q) {
          const matchIndex = item.name.toLowerCase().includes(q);
          const stocks = sectorStocks[item.name] || [];
          const matchStock = stocks.some((s) => s.symbol.toLowerCase().includes(q));
          if (!matchIndex && !matchStock) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortField === 'name') {
          return sortDesc ? b.name.localeCompare(a.name) : a.name.localeCompare(b.name);
        }
        const av = sortField === 'from_52w_high' ? a.from_52w_high : getVal(a, sortField);
        const bv = sortField === 'from_52w_high' ? b.from_52w_high : getVal(b, sortField);
        const aNum = av ?? -999999;
        const bNum = bv ?? -999999;
        return sortDesc ? bNum - aNum : aNum - bNum;
      });
  }, [indices, category, search, sortField, sortDesc, relativeMode, nifty50, sectorStocks]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDesc(!sortDesc);
    } else {
      setSortField(field);
      setSortDesc(field !== 'name');
    }
  };

  const handleStockSort = (field: StockSortField) => {
    if (stockSortField === field) {
      setStockSortDesc(!stockSortDesc);
    } else {
      setStockSortField(field);
      setStockSortDesc(field !== 'symbol');
    }
  };

  const getSortedStocks = (indexName: string): StockPerfItem[] => {
    const list = sectorStocks[indexName] || [];
    return [...list].sort((a, b) => {
      if (stockSortField === 'symbol') {
        return stockSortDesc ? b.symbol.localeCompare(a.symbol) : a.symbol.localeCompare(b.symbol);
      }
      let av: number | null;
      let bv: number | null;
      if (stockSortField === 'from_52w_high') {
        av = a.from_52w_high;
        bv = b.from_52w_high;
      } else if (stockSortField === 'rs') {
        av = a.rs;
        bv = b.rs;
      } else {
        av = getStockVal(a, stockSortField);
        bv = getStockVal(b, stockSortField);
      }
      return stockSortDesc ? (bv ?? -999999) - (av ?? -999999) : (av ?? -999999) - (bv ?? -999999);
    });
  };

  const handleCopyWatchlist = (e: React.MouseEvent, indexName: string, stocks: StockPerfItem[]) => {
    e.stopPropagation();
    const text = stocks.map((s) => `NSE:${s.symbol}`).join(',');
    navigator.clipboard.writeText(text).then(() => {
      setCopiedSector(indexName);
      setTimeout(() => setCopiedSector(null), 2000);
    });
  };

  const renderPctCell = (val: number | null) => {
    if (val === null || val === undefined) {
      return <span className="text-zinc-400 dark:text-zinc-600 font-mono text-xs">—</span>;
    }
    const abs = Math.abs(val);
    let badgeClass = 'text-zinc-600 dark:text-zinc-400 bg-zinc-100/70 dark:bg-zinc-800/40';
    if (val > 0.05) {
      badgeClass =
        abs >= 3
          ? 'text-teal-700 dark:text-teal-300 bg-teal-500/20 font-bold'
          : 'text-teal-600 dark:text-teal-400 bg-teal-500/10 font-semibold';
    } else if (val < -0.05) {
      badgeClass =
        abs >= 3
          ? 'text-clay-600 dark:text-clay-300 bg-clay-500/20 font-bold'
          : 'text-clay-500 bg-clay-500/10 font-semibold';
    }
    return (
      <span className={`inline-block px-2 py-0.5 rounded-md font-mono text-xs tabular-nums ${badgeClass}`}>
        {val > 0 ? '+' : ''}
        {val.toFixed(2)}%
      </span>
    );
  };

  const categoryCounts = useMemo(() => {
    const counts: Record<CategoryFilter, number> = {
      Sectoral: 0,
      'Broad Market': 0,
      Thematic: 0,
      Strategy: 0,
      All: indices.length,
    };
    indices.forEach((i) => {
      if (counts[i.category] !== undefined) counts[i.category]++;
    });
    return counts;
  }, [indices]);

  if (!indices || indices.length === 0) {
    return (
      <div className="p-6 rounded-2xl bg-white dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 text-center text-sm text-zinc-500">
        Loading official NSE indices performance...
      </div>
    );
  }

  return (
    <div className="p-6 rounded-2xl bg-white dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 shadow-sm space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h3 className="font-semibold text-base text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <Layers className="w-4 h-4 text-teal-500" />
            Nifty Indices & Sectoral Performance
            <span className="text-xs font-mono font-normal text-zinc-500 dark:text-zinc-400">
              ({filtered.length} shown)
            </span>
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Official NSE multi-timeframe returns. Click any sector row with a stock badge to drill down into its constituent stocks.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Absolute vs Relative to Nifty 50 Toggle */}
          <div className="flex items-center p-1 rounded-xl bg-zinc-100 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700/50 text-xs">
            <button
              onClick={() => setRelativeMode(false)}
              className={`px-3 py-1 rounded-lg font-medium transition-all ${
                !relativeMode
                  ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-xs font-semibold'
                  : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              Absolute %
            </button>
            <button
              onClick={() => setRelativeMode(true)}
              className={`px-3 py-1 rounded-lg font-medium transition-all flex items-center gap-1 ${
                relativeMode
                  ? 'bg-teal-600 text-white shadow-xs font-semibold'
                  : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-white'
              }`}
              title="Show outperformance / underperformance relative to Nifty 50"
            >
              <TrendingUp className="w-3 h-3" />
              vs Nifty 50
            </button>
          </div>

          {/* Search */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter sector or symbol..."
              className="pl-8 pr-3 py-1.5 rounded-xl text-xs bg-zinc-100 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700/50 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-teal-500/40 w-48"
            />
          </div>
        </div>
      </div>

      {/* Category Pills */}
      <div className="flex flex-wrap items-center gap-1.5">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            onClick={() => {
              setCategory(cat);
              setExpandedIndex(null);
            }}
            className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-all flex items-center gap-1.5 border ${
              category === cat
                ? 'bg-teal-500/10 text-teal-600 dark:text-teal-400 border-teal-500/30 font-semibold'
                : 'bg-zinc-50 dark:bg-zinc-800/40 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800 hover:text-zinc-900 dark:hover:text-white'
            }`}
          >
            <span>{cat}</span>
            <span className="text-[10px] font-mono opacity-75">({categoryCounts[cat]})</span>
          </button>
        ))}
      </div>

      {/* Multi-timeframe Table (Sticky Header on Scroll) */}
      <div className="overflow-auto max-h-[72vh] rounded-xl border border-zinc-200 dark:border-zinc-800 relative">
        <table className="w-full text-left border-collapse">
          <thead className="sticky top-0 z-20 shadow-sm">
            <tr className="bg-zinc-50 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              <th
                onClick={() => handleSort('name')}
                className="py-3 px-4 cursor-pointer hover:text-zinc-900 dark:hover:text-white select-none"
              >
                <span className="inline-flex items-center gap-1">
                  Index Name <ArrowUpDown className="w-3 h-3 opacity-60" />
                </span>
              </th>
              <th className="py-3 px-3 text-right">Close</th>
              {(
                [
                  { key: 'chg_1d', label: 'Daily (1D)' },
                  { key: 'chg_1w', label: 'Weekly (1W)' },
                  { key: 'chg_1m', label: 'Monthly (1M)' },
                  { key: 'chg_1y', label: '1 Year' },
                  { key: 'chg_5y', label: '5 Year' },
                  { key: 'from_52w_high', label: 'vs 52W High' },
                ] as { key: SortField; label: string }[]
              ).map((col) => (
                <th
                  key={col.key}
                  onClick={() => handleSort(col.key)}
                  className={`py-3 px-3 text-right cursor-pointer hover:text-zinc-900 dark:hover:text-white select-none whitespace-nowrap ${
                    sortField === col.key ? 'text-teal-600 dark:text-teal-400' : ''
                  }`}
                >
                  <span className="inline-flex items-center justify-end gap-1">
                    {col.label}
                    <ArrowUpDown className="w-3 h-3 opacity-60" />
                  </span>
                </th>
              ))}
              <th className="py-3 px-3 text-right">P/E</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/60 text-sm">
            {filtered.map((item) => {
              const isNifty = item.name.trim().toLowerCase() === 'nifty 50';
              const rawStocks = sectorStocks[item.name] || [];
              const hasStocks = rawStocks.length > 0;
              const isExpanded = expandedIndex === item.name;
              const sortedStocks = isExpanded ? getSortedStocks(item.name) : [];

              return (
                <React.Fragment key={item.name}>
                  <tr
                    onClick={() => {
                      if (hasStocks) {
                        setExpandedIndex(isExpanded ? null : item.name);
                      }
                    }}
                    className={`transition-colors ${
                      hasStocks ? 'cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800/50' : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/30'
                    } ${isNifty ? 'bg-teal-500/5' : ''} ${isExpanded ? 'bg-teal-500/5 dark:bg-teal-500/10' : ''}`}
                  >
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                        {hasStocks ? (
                          isExpanded ? (
                            <ChevronDown className="w-4 h-4 text-teal-500 shrink-0" />
                          ) : (
                            <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
                          )
                        ) : (
                          <span className="w-4 shrink-0" />
                        )}
                        <span>{item.name}</span>
                        {hasStocks && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-teal-500/10 text-teal-600 dark:text-teal-400 font-mono font-semibold">
                            {rawStocks.length} stocks
                          </span>
                        )}
                        {category === 'All' && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-500 font-mono">
                            {item.category}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs text-zinc-600 dark:text-zinc-300 tabular-nums">
                      {item.close.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                    </td>
                    <td className="py-2.5 px-3 text-right">{renderPctCell(getVal(item, 'chg_1d'))}</td>
                    <td className="py-2.5 px-3 text-right">{renderPctCell(getVal(item, 'chg_1w'))}</td>
                    <td className="py-2.5 px-3 text-right">{renderPctCell(getVal(item, 'chg_1m'))}</td>
                    <td className="py-2.5 px-3 text-right">{renderPctCell(getVal(item, 'chg_1y'))}</td>
                    <td className="py-2.5 px-3 text-right">{renderPctCell(getVal(item, 'chg_5y'))}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-zinc-600 dark:text-zinc-400">
                      {item.from_52w_high.toFixed(2)}%
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs text-zinc-500 tabular-nums">
                      {item.pe !== null && item.pe !== undefined ? item.pe.toFixed(1) : '—'}
                    </td>
                  </tr>

                  {/* Expandable Constituent Stocks Drawer */}
                  {isExpanded && hasStocks && (
                    <tr>
                      <td colSpan={9} className="p-0 bg-zinc-50/80 dark:bg-zinc-950/70 border-b border-teal-500/20">
                        <div className="p-4 pl-8 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 flex items-center gap-2">
                              <span>{item.name} — Constituent Stocks ({sortedStocks.length})</span>
                              {relativeMode && (
                                <span className="text-[10px] px-2 py-0.5 rounded bg-teal-500/15 text-teal-600 dark:text-teal-400 font-mono">
                                  Relative to Nifty 50
                                </span>
                              )}
                            </div>
                            <button
                              onClick={(e) => handleCopyWatchlist(e, item.name, sortedStocks)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:border-teal-500/50 transition-colors"
                            >
                              {copiedSector === item.name ? (
                                <>
                                  <Check className="w-3 h-3 text-teal-500" />
                                  Copied TradingView List
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" />
                                  Copy TradingView Watchlist
                                </>
                              )}
                            </button>
                          </div>

                          <div className="overflow-auto max-h-[420px] rounded-lg border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 relative">
                            <table className="w-full text-left border-collapse">
                              <thead className="sticky top-0 z-10 shadow-xs">
                                <tr className="bg-zinc-100 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                                  <th
                                    onClick={() => handleStockSort('symbol')}
                                    className="py-2 px-3 cursor-pointer hover:text-zinc-900 dark:hover:text-white select-none"
                                  >
                                    <span className="inline-flex items-center gap-1">
                                      Symbol <ArrowUpDown className="w-2.5 h-2.5 opacity-60" />
                                    </span>
                                  </th>
                                  <th className="py-2 px-3 text-right">Close (₹)</th>
                                  {(
                                    [
                                      { key: 'chg_1d', label: '1D' },
                                      { key: 'chg_1w', label: '1W' },
                                      { key: 'chg_1m', label: '1M' },
                                      { key: 'chg_1y', label: '1Y' },
                                    ] as { key: StockSortField; label: string }[]
                                  ).map((col) => (
                                    <th
                                      key={col.key}
                                      onClick={() => handleStockSort(col.key)}
                                      className={`py-2 px-3 text-right cursor-pointer hover:text-zinc-900 dark:hover:text-white select-none ${
                                        stockSortField === col.key ? 'text-teal-600 dark:text-teal-400' : ''
                                      }`}
                                    >
                                      <span className="inline-flex items-center justify-end gap-1">
                                        {col.label}
                                        <ArrowUpDown className="w-2.5 h-2.5 opacity-60" />
                                      </span>
                                    </th>
                                  ))}
                                  <th className="py-2 px-3 text-right text-zinc-400">5Y</th>
                                  <th
                                    onClick={() => handleStockSort('from_52w_high')}
                                    className={`py-2 px-3 text-right cursor-pointer hover:text-zinc-900 dark:hover:text-white select-none ${
                                      stockSortField === 'from_52w_high' ? 'text-teal-600 dark:text-teal-400' : ''
                                    }`}
                                  >
                                    <span className="inline-flex items-center justify-end gap-1">
                                      vs 52W <ArrowUpDown className="w-2.5 h-2.5 opacity-60" />
                                    </span>
                                  </th>
                                  <th
                                    onClick={() => handleStockSort('rs')}
                                    className={`py-2 px-3 text-right cursor-pointer hover:text-zinc-900 dark:hover:text-white select-none ${
                                      stockSortField === 'rs' ? 'text-teal-600 dark:text-teal-400' : ''
                                    }`}
                                  >
                                    <span className="inline-flex items-center justify-end gap-1">
                                      RS <ArrowUpDown className="w-2.5 h-2.5 opacity-60" />
                                    </span>
                                  </th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/50 text-xs">
                                {sortedStocks.map((st) => (
                                  <tr
                                    key={st.symbol}
                                    className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors"
                                  >
                                    <td className="py-2 px-3">
                                      <div className="flex items-center gap-2">
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            openStockChart(st.symbol, {
                                              title: `Index: ${item.name}`,
                                              symbols: sortedStocks.map((s) => s.symbol),
                                            });
                                          }}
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
                                          onClick={(e) => e.stopPropagation()}
                                          title="Open in TradingView"
                                          className="text-zinc-400 hover:text-teal-500 transition-colors"
                                        >
                                          <ExternalLink className="w-2.5 h-2.5 opacity-60" />
                                        </a>
                                        <span className="text-[10px] text-zinc-400 hidden sm:inline truncate max-w-[160px]">
                                          {st.industry}
                                        </span>
                                      </div>
                                    </td>
                                    <td className="py-2 px-3 text-right font-mono text-zinc-700 dark:text-zinc-300 tabular-nums">
                                      ₹{st.close.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                                    </td>
                                    <td className="py-2 px-3 text-right">{renderPctCell(getStockVal(st, 'chg_1d'))}</td>
                                    <td className="py-2 px-3 text-right">{renderPctCell(getStockVal(st, 'chg_1w'))}</td>
                                    <td className="py-2 px-3 text-right">{renderPctCell(getStockVal(st, 'chg_1m'))}</td>
                                    <td className="py-2 px-3 text-right">{renderPctCell(getStockVal(st, 'chg_1y'))}</td>
                                    <td className="py-2 px-3 text-right font-mono text-zinc-400 dark:text-zinc-600">—</td>
                                    <td className="py-2 px-3 text-right font-mono text-zinc-600 dark:text-zinc-400 tabular-nums">
                                      {st.from_52w_high.toFixed(1)}%
                                    </td>
                                    <td className="py-2 px-3 text-right">
                                      <span
                                        className={`font-mono font-bold px-1.5 py-0.5 rounded ${
                                          st.rs >= 80
                                            ? 'bg-teal-500/15 text-teal-600 dark:text-teal-400'
                                            : st.rs >= 50
                                            ? 'text-zinc-700 dark:text-zinc-300'
                                            : 'text-clay-500'
                                        }`}
                                      >
                                        {st.rs}
                                      </span>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
