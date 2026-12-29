import React, { useMemo, useState } from 'react';
import { IndexPerformanceItem, StockPerfItem } from '@/types/data';
import {
  ArrowUpDown,
  Search,
  ChevronRight,
  ChevronDown,
  ExternalLink,
  Copy,
  Check,
  BarChart2,
  Download,
  Flame,
} from 'lucide-react';
import { openStockChart } from '@/lib/chartEvents';
import { AddToWatchlistButton } from '@/components/AddToWatchlistButton';

interface IndicesSectorsSectionProps {
  indices?: IndexPerformanceItem[];
  sectorStocks?: Record<string, StockPerfItem[]>;
}

type CategoryFilter = 'Sectoral' | 'Broad Market' | 'Thematic' | 'Strategy' | 'All';
type SortField =
  | 'name'
  | 'close'
  | 'chg_1d'
  | 'chg_1w'
  | 'chg_1m'
  | 'chg_3m'
  | 'chg_6m'
  | 'chg_1y'
  | 'pe'
  | 'pb'
  | 'from_52w_high'
  | 'rotation';
type StockSortField = 'symbol' | 'chg_1d' | 'chg_1w' | 'chg_1m' | 'chg_1y' | 'from_52w_high' | 'rs';

const CATEGORIES: CategoryFilter[] = ['Sectoral', 'Broad Market', 'Thematic', 'Strategy', 'All'];

const ROTATION_BADGE: Record<string, string> = {
  Leading:
    'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30',
  Emerging:
    'bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30',
  Cooling:
    'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30',
  Lagging:
    'bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30',
};

const ROTATION_ORDER: Record<string, number> = {
  Leading: 4,
  Emerging: 3,
  Cooling: 2,
  Lagging: 1,
};

/**
 * Computes a smooth heatmap background tint + text color scaled to return magnitude.
 */
function getHeatmapStyle(val: number | null | undefined, scaleMax: number): React.CSSProperties {
  if (val === null || val === undefined || Number.isNaN(val)) return {};
  const abs = Math.abs(val);
  if (abs < 0.01) return {};
  const norm = Math.min(1, abs / scaleMax);
  // Alpha ranges from 0.08 (tiny move) to 0.36 (strong move)
  const alpha = (0.07 + norm * 0.29).toFixed(3);
  if (val > 0) {
    return { backgroundColor: `rgba(16, 185, 129, ${alpha})` };
  }
  return { backgroundColor: `rgba(244, 63, 94, ${alpha})` };
}

export const IndicesSectorsSection: React.FC<IndicesSectorsSectionProps> = ({
  indices = [],
  sectorStocks = {},
}) => {
  const [category, setCategory] = useState<CategoryFilter>('Sectoral');
  const [relativeMode, setRelativeMode] = useState<boolean>(false);
  const [search, setSearch] = useState<string>('');
  const [sortField, setSortField] = useState<SortField>('chg_3m');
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
    field: 'chg_1d' | 'chg_1w' | 'chg_1m' | 'chg_3m' | 'chg_6m' | 'chg_1y'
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
        if (sortField === 'rotation') {
          const av = ROTATION_ORDER[a.rotation || ''] || 0;
          const bv = ROTATION_ORDER[b.rotation || ''] || 0;
          return sortDesc ? bv - av : av - bv;
        }
        let av: number | null = null;
        let bv: number | null = null;
        if (sortField === 'close' || sortField === 'pe' || sortField === 'pb' || sortField === 'from_52w_high') {
          av = a[sortField] ?? null;
          bv = b[sortField] ?? null;
        } else {
          av = getVal(a, sortField);
          bv = getVal(b, sortField);
        }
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
      if (stockSortField === 'rs' || stockSortField === 'from_52w_high') {
        const av = a[stockSortField] ?? -999999;
        const bv = b[stockSortField] ?? -999999;
        return stockSortDesc ? bv - av : av - bv;
      }
      const av = getStockVal(a, stockSortField) ?? -999999;
      const bv = getStockVal(b, stockSortField) ?? -999999;
      return stockSortDesc ? bv - av : av - bv;
    });
  };

  const handleCopySector = (indexName: string, stocks: StockPerfItem[], e: React.MouseEvent) => {
    e.stopPropagation();
    const text = stocks.map((s) => `NSE:${s.symbol}`).join(',');
    navigator.clipboard?.writeText(text);
    setCopiedSector(indexName);
    setTimeout(() => setCopiedSector(null), 2000);
  };

  const handleExportCsv = () => {
    const headers = ['Index', 'Category', 'Level', '1D%', '1W%', '1M%', '3M%', '6M%', '1Y%', 'PE', 'PB', 'vs52W%', 'Rotation'];
    const lines = [headers.join(',')];
    for (const item of filtered) {
      const row = [
        `"${item.name.replace(/"/g, '""')}"`,
        item.category,
        item.close.toFixed(2),
        getVal(item, 'chg_1d') ?? '',
        getVal(item, 'chg_1w') ?? '',
        getVal(item, 'chg_1m') ?? '',
        getVal(item, 'chg_3m') ?? '',
        getVal(item, 'chg_6m') ?? '',
        getVal(item, 'chg_1y') ?? '',
        item.pe ?? '',
        item.pb ?? '',
        item.from_52w_high.toFixed(2),
        item.rotation || '',
      ];
      lines.push(row.join(','));
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sector_heatmap_${category.toLowerCase().replace(/\s+/g, '_')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderHeatCell = (val: number | null | undefined, scaleMax: number, isBold = false) => {
    if (val === null || val === undefined) {
      return <td className="py-2.5 px-3 text-right font-mono text-xs text-zinc-400">—</td>;
    }
    const style = getHeatmapStyle(val, scaleMax);
    const textCls =
      val > 0
        ? 'text-emerald-700 dark:text-emerald-300'
        : val < 0
        ? 'text-rose-700 dark:text-rose-300'
        : 'text-zinc-500';
    return (
      <td
        style={style}
        className={`py-2.5 px-3 text-right font-mono text-xs tabular-nums ${
          isBold ? 'font-bold' : 'font-semibold'
        } ${textCls}`}
      >
        {val > 0 ? `+${val.toFixed(2)}` : val.toFixed(2)}
      </td>
    );
  };

  const renderPctText = (val: number | null | undefined, bold = false) => {
    if (val === null || val === undefined) {
      return <span className="text-zinc-400 font-mono text-xs">—</span>;
    }
    const color =
      val > 0 ? 'text-teal-600 dark:text-teal-400' : val < 0 ? 'text-clay-500' : 'text-zinc-500';
    return (
      <span className={`font-mono text-xs ${bold ? 'font-bold' : 'font-semibold'} ${color}`}>
        {val > 0 ? `+${val.toFixed(2)}%` : `${val.toFixed(2)}%`}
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
      if (i.category in counts) counts[i.category as CategoryFilter]++;
    });
    return counts;
  }, [indices]);

  if (!indices || indices.length === 0) return null;

  const sortArrow = (field: SortField) =>
    sortField === field ? (
      <span className="text-teal-500 ml-0.5">{sortDesc ? '▼' : '▲'}</span>
    ) : (
      <ArrowUpDown className="w-3 h-3 opacity-35 inline ml-0.5" />
    );

  return (
    <div className="p-6 rounded-2xl bg-white dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 shadow-sm space-y-4">
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h3 className="font-semibold text-sm text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <Flame className="w-4 h-4 text-teal-500" />
            <span>Sector Heatmap</span>
            <span className="text-xs font-mono font-normal text-zinc-400">
              ({filtered.length} indices · Price returns %)
            </span>
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Select any column to sort. Click any sector row to expand constituent stocks.
          </p>
        </div>

        {/* Right Controls: Returns / vs Nifty 50 Toggle, Search, Export CSV */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-zinc-100 dark:bg-zinc-800/80 p-1 border border-zinc-200 dark:border-zinc-700/60">
            <button
              type="button"
              onClick={() => setRelativeMode(false)}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                !relativeMode
                  ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-xs'
                  : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
              }`}
            >
              Returns
            </button>
            <button
              type="button"
              onClick={() => setRelativeMode(true)}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                relativeMode
                  ? 'bg-teal-600 text-white shadow-xs'
                  : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
              }`}
            >
              vs Nifty 50
            </button>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Find a sector or stock..."
              className="pl-8 pr-3 py-1.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs focus:outline-none focus:ring-2 focus:ring-teal-500/40 w-48"
            />
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Category Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        {CATEGORIES.map((cat) => {
          const active = category === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer border ${
                active
                  ? 'bg-teal-500/15 text-teal-600 dark:text-teal-400 border-teal-500/40 shadow-xs'
                  : 'bg-zinc-50 dark:bg-zinc-900/50 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800'
              }`}
            >
              {cat}{' '}
              <span className="opacity-60 font-mono text-[11px] ml-0.5">
                ({categoryCounts[cat]})
              </span>
            </button>
          );
        })}
      </div>

      {/* Heatmap Table */}
      <div className="overflow-auto max-h-[580px] rounded-xl border border-zinc-200 dark:border-zinc-800">
        <table className="w-full text-left border-collapse min-w-[1000px]">
          <thead className="sticky top-0 z-20 bg-zinc-50 dark:bg-zinc-900 shadow-[0_1px_0_0_rgba(0,0,0,0.08)] dark:shadow-[0_1px_0_0_rgba(255,255,255,0.08)]">
            <tr className="text-[11px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400 font-semibold border-b border-zinc-200 dark:border-zinc-800">
              <th className="py-2.5 px-4 cursor-pointer select-none" onClick={() => handleSort('name')}>
                Index {sortArrow('name')}
              </th>
              <th className="py-2.5 px-3 text-right cursor-pointer select-none" onClick={() => handleSort('close')}>
                Level {sortArrow('close')}
              </th>
              <th className="py-2.5 px-3 text-right cursor-pointer select-none" onClick={() => handleSort('chg_1d')}>
                1D {sortArrow('chg_1d')}
              </th>
              <th className="py-2.5 px-3 text-right cursor-pointer select-none" onClick={() => handleSort('chg_1w')}>
                1W {sortArrow('chg_1w')}
              </th>
              <th className="py-2.5 px-3 text-right cursor-pointer select-none" onClick={() => handleSort('chg_1m')}>
                1M {sortArrow('chg_1m')}
              </th>
              <th className="py-2.5 px-3 text-right cursor-pointer select-none" onClick={() => handleSort('chg_3m')}>
                3M {sortArrow('chg_3m')}
              </th>
              <th className="py-2.5 px-3 text-right cursor-pointer select-none" onClick={() => handleSort('chg_6m')}>
                6M {sortArrow('chg_6m')}
              </th>
              <th className="py-2.5 px-3 text-right cursor-pointer select-none" onClick={() => handleSort('chg_1y')}>
                1Y {sortArrow('chg_1y')}
              </th>
              <th className="py-2.5 px-3 text-right cursor-pointer select-none" onClick={() => handleSort('pe')}>
                P/E {sortArrow('pe')}
              </th>
              <th className="py-2.5 px-3 text-right cursor-pointer select-none" onClick={() => handleSort('pb')}>
                P/B {sortArrow('pb')}
              </th>
              <th
                className="py-2.5 px-3 text-right cursor-pointer select-none"
                onClick={() => handleSort('from_52w_high')}
              >
                vs 52W {sortArrow('from_52w_high')}
              </th>
              <th
                className="py-2.5 px-4 text-center cursor-pointer select-none"
                onClick={() => handleSort('rotation')}
              >
                Rotation {sortArrow('rotation')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/60 text-sm">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={12} className="py-8 text-center text-xs text-zinc-500">
                  No indices match your current filter.
                </td>
              </tr>
            ) : (
              filtered.map((item) => {
                const isNifty50 = item.name.trim().toLowerCase() === 'nifty 50';
                const stocks = sectorStocks[item.name] || [];
                const hasStocks = stocks.length > 0;
                const isExpanded = expandedIndex === item.name;
                const sortedStocks = isExpanded ? getSortedStocks(item.name) : [];

                return (
                  <React.Fragment key={item.name}>
                    <tr
                      onClick={() => hasStocks && setExpandedIndex(isExpanded ? null : item.name)}
                      className={`transition-colors ${
                        hasStocks ? 'cursor-pointer' : ''
                      } ${
                        isExpanded
                          ? 'bg-teal-500/5 dark:bg-teal-500/10'
                          : isNifty50
                          ? 'bg-teal-500/[0.04] hover:bg-teal-500/10'
                          : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/40'
                      }`}
                    >
                      <td className="py-2.5 px-4 font-medium text-zinc-900 dark:text-zinc-100 text-xs">
                        <div className="flex items-center gap-2">
                          {hasStocks ? (
                            isExpanded ? (
                              <ChevronDown className="w-3.5 h-3.5 text-teal-500 shrink-0" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                            )
                          ) : (
                            <span className="w-3.5 shrink-0" />
                          )}
                          <span className="font-semibold">{item.name}</span>
                          {hasStocks && (
                            <span className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-[10px] font-mono text-zinc-500 dark:text-zinc-400">
                              {stocks.length}
                            </span>
                          )}
                          {category === 'All' && (
                            <span className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-[10px] text-zinc-500 font-normal">
                              {item.category}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs text-zinc-700 dark:text-zinc-300 tabular-nums">
                        {item.close.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                      </td>
                      {renderHeatCell(getVal(item, 'chg_1d'), 3.0)}
                      {renderHeatCell(getVal(item, 'chg_1w'), 6.0)}
                      {renderHeatCell(getVal(item, 'chg_1m'), 12.0)}
                      {renderHeatCell(getVal(item, 'chg_3m'), 20.0, true)}
                      {renderHeatCell(getVal(item, 'chg_6m'), 25.0)}
                      {renderHeatCell(getVal(item, 'chg_1y'), 35.0)}
                      <td className="py-2.5 px-3 text-right font-mono text-xs text-zinc-600 dark:text-zinc-400 tabular-nums">
                        {item.pe ? item.pe.toFixed(2) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs text-zinc-600 dark:text-zinc-400 tabular-nums">
                        {item.pb ? item.pb.toFixed(2) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs text-zinc-600 dark:text-zinc-400 tabular-nums">
                        {item.from_52w_high.toFixed(2)}%
                      </td>
                      <td className="py-2.5 px-4 text-center">
                        {item.rotation ? (
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded-md text-[11px] font-semibold ${
                              ROTATION_BADGE[item.rotation] || ''
                            }`}
                          >
                            {item.rotation}
                          </span>
                        ) : (
                          <span className="text-zinc-400 text-xs">—</span>
                        )}
                      </td>
                    </tr>

                    {/* Expandable Constituent Stocks Sub-Table */}
                    {isExpanded && hasStocks && (
                      <tr>
                        <td
                          colSpan={12}
                          className="p-3 bg-zinc-50/80 dark:bg-zinc-950/60 border-b border-zinc-200 dark:border-zinc-800"
                        >
                          <div className="rounded-xl border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900/90 overflow-hidden">
                            <div className="px-4 py-2.5 border-b border-zinc-100 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 bg-zinc-50/60 dark:bg-zinc-900">
                              <div className="text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                                {item.name} Constituents{' '}
                                <span className="text-zinc-400 font-mono">({sortedStocks.length} stocks)</span>
                              </div>
                              <button
                                type="button"
                                onClick={(e) => handleCopySector(item.name, sortedStocks, e)}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 transition-colors cursor-pointer"
                              >
                                {copiedSector === item.name ? (
                                  <>
                                    <Check className="w-3.5 h-3.5 text-teal-500" />
                                    <span className="text-teal-600 dark:text-teal-400">
                                      Copied TradingView List
                                    </span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3.5 h-3.5" />
                                    <span>Copy TradingView Watchlist</span>
                                  </>
                                )}
                              </button>
                            </div>

                            <div className="overflow-x-auto max-h-[340px]">
                              <table className="w-full text-left border-collapse">
                                <thead className="sticky top-0 z-10 bg-zinc-50 dark:bg-zinc-900 shadow-[0_1px_0_0_rgba(0,0,0,0.06)] dark:shadow-[0_1px_0_0_rgba(255,255,255,0.06)]">
                                  <tr className="text-[10px] uppercase tracking-wider text-zinc-500 border-b border-zinc-100 dark:border-zinc-800">
                                    <th
                                      className="py-2 px-4 cursor-pointer"
                                      onClick={() => handleStockSort('symbol')}
                                    >
                                      Stock <ArrowUpDown className="w-2.5 h-2.5 inline opacity-40" />
                                    </th>
                                    <th className="py-2 px-3 text-right">Close (₹)</th>
                                    <th
                                      className="py-2 px-3 text-right cursor-pointer"
                                      onClick={() => handleStockSort('chg_1d')}
                                    >
                                      1D % <ArrowUpDown className="w-2.5 h-2.5 inline opacity-40" />
                                    </th>
                                    <th
                                      className="py-2 px-3 text-right cursor-pointer"
                                      onClick={() => handleStockSort('chg_1w')}
                                    >
                                      1W % <ArrowUpDown className="w-2.5 h-2.5 inline opacity-40" />
                                    </th>
                                    <th
                                      className="py-2 px-3 text-right cursor-pointer"
                                      onClick={() => handleStockSort('chg_1m')}
                                    >
                                      1M % <ArrowUpDown className="w-2.5 h-2.5 inline opacity-40" />
                                    </th>
                                    <th
                                      className="py-2 px-3 text-right cursor-pointer"
                                      onClick={() => handleStockSort('chg_1y')}
                                    >
                                      1Y % <ArrowUpDown className="w-2.5 h-2.5 inline opacity-40" />
                                    </th>
                                    <th
                                      className="py-2 px-3 text-right cursor-pointer"
                                      onClick={() => handleStockSort('from_52w_high')}
                                    >
                                      vs 52W <ArrowUpDown className="w-2.5 h-2.5 inline opacity-40" />
                                    </th>
                                    <th
                                      className="py-2 px-4 text-right cursor-pointer"
                                      onClick={() => handleStockSort('rs')}
                                    >
                                      RS <ArrowUpDown className="w-2.5 h-2.5 inline opacity-40" />
                                    </th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/40 text-xs">
                                  {sortedStocks.map((st) => (
                                    <tr
                                      key={st.symbol}
                                      className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors"
                                    >
                                      <td className="py-2 px-4">
                                        <div className="flex items-center gap-2">
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              openStockChart(st.symbol, {
                                                title: `Index: ${item.name}`,
                                                symbols: sortedStocks.map((x) => x.symbol),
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
                                            href={`https://in.tradingview.com/chart/?symbol=NSE:${encodeURIComponent(
                                              st.symbol
                                            )}`}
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
                                      <td className="py-2 px-3 text-right">{renderPctText(getStockVal(st, 'chg_1d'), true)}</td>
                                      <td className="py-2 px-3 text-right">{renderPctText(getStockVal(st, 'chg_1w'))}</td>
                                      <td className="py-2 px-3 text-right">{renderPctText(getStockVal(st, 'chg_1m'))}</td>
                                      <td className="py-2 px-3 text-right">{renderPctText(getStockVal(st, 'chg_1y'))}</td>
                                      <td className="py-2 px-3 text-right font-mono text-zinc-500 tabular-nums">
                                        {st.from_52w_high.toFixed(1)}%
                                      </td>
                                      <td className="py-2 px-4 text-right">
                                        <span
                                          className={`px-1.5 py-0.5 rounded font-mono font-bold text-[11px] ${
                                            st.rs >= 80
                                              ? 'bg-teal-500/15 text-teal-600 dark:text-teal-400'
                                              : st.rs >= 60
                                              ? 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                                              : 'text-zinc-400'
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
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
