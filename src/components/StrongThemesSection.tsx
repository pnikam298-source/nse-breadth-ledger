import React, { useMemo, useState } from 'react';
import { StrongThemeItem, StrongThemeStock } from '@/types/data';
import { ArrowUpDown, Flame, Search, Star, ExternalLink, ChevronRight, ChevronDown, Copy, Check, BarChart2 } from 'lucide-react';
import { formatSessionDate } from '@/lib/utils';
import { openStockChart } from '@/lib/chartEvents';
import { AddToWatchlistButton } from '@/components/AddToWatchlistButton';

interface StrongThemesSectionProps {
  themes?: StrongThemeItem[];
  lastStored?: string;
  asOf?: string;
}

type VerdictFilter = 'All' | 'Strong' | 'Improving' | 'Mixed' | 'Weakening' | 'Lagging' | 'Watched';
type SortField = 'rank_now' | 'rank_delta' | 'above_50_pct' | 'near_26w_pct' | 'median_rs' | 'group';
type StockSortField = 'symbol' | 'chg_1d' | 'chg_1w' | 'chg_1m' | 'from_26w_high' | 'rs';

const VERDICT_FILTERS: VerdictFilter[] = ['All', 'Improving', 'Strong', 'Mixed', 'Weakening', 'Lagging', 'Watched'];

export const StrongThemesSection: React.FC<StrongThemesSectionProps> = ({
  themes = [],
  lastStored,
  asOf,
}) => {
  const [verdictFilter, setVerdictFilter] = useState<VerdictFilter>('All');
  const [search, setSearch] = useState<string>('');
  const [sortField, setSortField] = useState<SortField>('rank_now');
  const [sortAsc, setSortAsc] = useState<boolean>(true);
  const [expandedGroup, setExpandedGroup] = useState<string | null>(null);
  const [stockSortField, setStockSortField] = useState<StockSortField>('rs');
  const [stockSortDesc, setStockSortDesc] = useState<boolean>(true);
  const [copiedGroup, setCopiedGroup] = useState<string | null>(null);
  const [watched, setWatched] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('bl-watched-themes');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const toggleWatch = (e: React.MouseEvent, group: string) => {
    e.stopPropagation();
    setWatched((prev) => {
      const next = prev.includes(group) ? prev.filter((g) => g !== group) : [...prev, group];
      try {
        localStorage.setItem('bl-watched-themes', JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const sessionDateLabel = useMemo(() => {
    if (!lastStored) return 'latest';
    const iso = `${lastStored.slice(0, 4)}-${lastStored.slice(4, 6)}-${lastStored.slice(6, 8)}`;
    return formatSessionDate(iso, asOf).formatted;
  }, [lastStored, asOf]);

  const { topGroup, risingMiddleGroup } = useMemo(() => {
    if (themes.length === 0) return { topGroup: null, risingMiddleGroup: null };
    const top = themes.find((t) => t.rank_now === 1) || themes[0];
    const middleCandidates = themes
      .filter((t) => t.rank_now >= 6 && t.rank_now <= Math.max(35, Math.floor(themes.length * 0.65)))
      .filter((t) => t.verdict === 'Improving' || t.rank_prev5 - t.rank_now >= 3)
      .sort((a, b) => (b.rank_prev5 - b.rank_now) - (a.rank_prev5 - a.rank_now));
    const rising =
      middleCandidates[0] ||
      [...themes]
        .filter((t) => t.group !== top.group)
        .sort((a, b) => (b.rank_prev5 - b.rank_now) - (a.rank_prev5 - a.rank_now))[0] ||
      null;
    return { topGroup: top, risingMiddleGroup: rising };
  }, [themes]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return themes
      .filter((t) => {
        if (verdictFilter === 'Watched') {
          if (!watched.includes(t.group)) return false;
        } else if (verdictFilter !== 'All' && t.verdict !== verdictFilter) {
          return false;
        }
        if (
          q &&
          !t.group.toLowerCase().includes(q) &&
          !t.leaders.some((l) => l.toLowerCase().includes(q)) &&
          !(t.stocks || []).some((s) => s.symbol.toLowerCase().includes(q))
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        let cmp = 0;
        if (sortField === 'group') {
          cmp = a.group.localeCompare(b.group);
        } else if (sortField === 'rank_delta') {
          cmp = (a.rank_prev5 - a.rank_now) - (b.rank_prev5 - b.rank_now);
        } else {
          cmp = (a[sortField] as number) - (b[sortField] as number);
        }
        return sortAsc ? cmp : -cmp;
      });
  }, [themes, verdictFilter, search, sortField, sortAsc, watched]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortAsc(!sortAsc);
    } else {
      setSortField(field);
      setSortAsc(field === 'rank_now' || field === 'group');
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

  const getSortedStocks = (stocks: StrongThemeStock[]): StrongThemeStock[] => {
    return [...stocks].sort((a, b) => {
      if (stockSortField === 'symbol') {
        return stockSortDesc ? b.symbol.localeCompare(a.symbol) : a.symbol.localeCompare(b.symbol);
      }
      const av = (a[stockSortField] ?? -999999) as number;
      const bv = (b[stockSortField] ?? -999999) as number;
      return stockSortDesc ? bv - av : av - bv;
    });
  };

  const handleCopyWatchlist = (e: React.MouseEvent, groupName: string, stocks: StrongThemeStock[]) => {
    e.stopPropagation();
    const text = stocks.map((s) => `NSE:${s.symbol}`).join(',');
    navigator.clipboard.writeText(text).then(() => {
      setCopiedGroup(groupName);
      setTimeout(() => setCopiedGroup(null), 2000);
    });
  };

  const verdictColor = (v: StrongThemeItem['verdict']) => {
    switch (v) {
      case 'Strong':
        return 'text-emerald-600 dark:text-emerald-400 font-semibold';
      case 'Improving':
        return 'text-teal-600 dark:text-teal-400 font-semibold';
      case 'Weakening':
        return 'text-amber-600 dark:text-amber-400 font-semibold';
      case 'Lagging':
        return 'text-clay-500 font-semibold';
      default:
        return 'text-zinc-600 dark:text-zinc-300 font-medium';
    }
  };

  const steamColor = (s: StrongThemeItem['steam_check']) => {
    if (s === 'Building') return 'text-emerald-600 dark:text-emerald-400 font-semibold';
    if (s === 'Holding') return 'text-teal-600 dark:text-teal-400 font-semibold';
    return 'text-clay-500 font-semibold';
  };

  const formatPts = (pts: number) => {
    const sign = pts >= 0 ? '+' : '';
    const cls =
      pts > 0
        ? 'text-teal-600 dark:text-teal-400'
        : pts < 0
        ? 'text-clay-500'
        : 'text-zinc-400 dark:text-zinc-500';
    return <span className={`font-mono text-xs ${cls}`}>{sign}{pts}</span>;
  };

  const renderPct = (val: number | null) => {
    if (val === null || val === undefined) {
      return <span className="text-zinc-400 dark:text-zinc-600 font-mono text-xs">—</span>;
    }
    return (
      <span className={`font-mono text-xs font-semibold tabular-nums ${val >= 0 ? 'text-teal-600 dark:text-teal-400' : 'text-clay-500'}`}>
        {val > 0 ? '+' : ''}{val.toFixed(2)}%
      </span>
    );
  };

  if (!themes || themes.length === 0) {
    return null;
  }

  const totalGroups = themes[0]?.total_groups ?? themes.length;

  return (
    <div className="p-6 rounded-2xl bg-white dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 shadow-sm space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h3 className="font-semibold text-base text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <Flame className="w-4 h-4 text-teal-500" />
            Strong themes
            <span className="text-xs font-mono font-normal text-zinc-500 dark:text-zinc-400">
              ({filtered.length} of {totalGroups} groups)
            </span>
          </h3>
          <p className="text-xs font-mono text-zinc-500 dark:text-zinc-400 mt-0.5">
            All {totalGroups} industry groups: click any group row to expand and inspect its constituent stocks
          </p>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter group or stock..."
            className="pl-8 pr-3 py-1.5 rounded-xl text-xs bg-zinc-100 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700/50 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-teal-500/40 w-52"
          />
        </div>
      </div>

      {/* Dynamic Narrative Summary */}
      {topGroup && (
        <div className="space-y-2.5 text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed bg-zinc-50/80 dark:bg-zinc-950/50 p-4 rounded-xl border border-zinc-200/70 dark:border-zinc-800/80">
          <p>
            <strong className="text-zinc-900 dark:text-white">{topGroup.group}</strong> ranks{' '}
            <strong className="text-zinc-900 dark:text-white">1 of {totalGroups}</strong> industry groups at the {sessionDateLabel} close,{' '}
            {topGroup.rank_prev5 === topGroup.rank_now
              ? 'unchanged from five sessions ago'
              : `up ${topGroup.rank_prev5 - topGroup.rank_now} places from ${topGroup.rank_prev5}`}
            , and its verdict is <strong className={verdictColor(topGroup.verdict)}>{topGroup.verdict}</strong>.{' '}
            {topGroup.above_50_pct}% of its stocks are above their 50-DMA (
            {topGroup.above_50_pts === 0
              ? 'no change'
              : `${topGroup.above_50_pts > 0 ? 'up' : 'down'} ${Math.abs(topGroup.above_50_pts)} points`}
            ) and {topGroup.near_26w_pct}% are near a 26-week high (
            {topGroup.near_26w_pts === 0
              ? 'no change'
              : `${topGroup.near_26w_pts > 0 ? 'up' : 'down'} ${Math.abs(topGroup.near_26w_pts)} points`}
            ), with a median RS of <strong className="text-zinc-900 dark:text-white">{topGroup.median_rs}</strong>.
          </p>

          {risingMiddleGroup && (
            <p>
              <strong className="text-zinc-900 dark:text-white">{risingMiddleGroup.group}</strong> is{' '}
              <strong className={verdictColor(risingMiddleGroup.verdict)}>{risingMiddleGroup.verdict}</strong>{' '}
              from the middle of the pack: <strong className="text-zinc-900 dark:text-white">{risingMiddleGroup.rank_now} of {totalGroups}</strong>,{' '}
              {risingMiddleGroup.rank_prev5 > risingMiddleGroup.rank_now
                ? `up ${risingMiddleGroup.rank_prev5 - risingMiddleGroup.rank_now} places from ${risingMiddleGroup.rank_prev5}`
                : `from ${risingMiddleGroup.rank_prev5} five sessions ago`}
              , with {risingMiddleGroup.above_50_pct}% of its stocks above the 50-DMA (
              {risingMiddleGroup.above_50_pts >= 0 ? 'up' : 'down'} {Math.abs(risingMiddleGroup.above_50_pts)} points),{' '}
              {risingMiddleGroup.near_26w_pct}% near a 26-week high (
              {risingMiddleGroup.near_26w_pts >= 0 ? 'up' : 'down'} {Math.abs(risingMiddleGroup.near_26w_pts)} points) and a median RS of{' '}
              <strong className="text-zinc-900 dark:text-white">{risingMiddleGroup.median_rs}</strong>. Steam check:{' '}
              <strong className={steamColor(risingMiddleGroup.steam_check)}>{risingMiddleGroup.steam_check}</strong>.
            </p>
          )}
        </div>
      )}

      {/* Verdict Filter Pills */}
      <div className="flex flex-wrap items-center gap-1.5">
        {VERDICT_FILTERS.map((vf) => (
          <button
            key={vf}
            onClick={() => {
              setVerdictFilter(vf);
              setExpandedGroup(null);
            }}
            className={`px-3 py-1 rounded-xl text-xs font-medium transition-all border ${
              verdictFilter === vf
                ? 'bg-teal-500/10 text-teal-600 dark:text-teal-400 border-teal-500/30 font-semibold'
                : 'bg-zinc-50 dark:bg-zinc-800/40 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800 hover:text-zinc-900 dark:hover:text-white'
            }`}
          >
            {vf}
            {vf === 'Watched' && watched.length > 0 ? ` (${watched.length})` : ''}
          </button>
        ))}
      </div>

      {/* All 66 Groups Table with Sticky Header & Expandable Stocks */}
      <div className="overflow-auto max-h-[65vh] rounded-xl border border-zinc-200 dark:border-zinc-800 relative">
        <table className="w-full text-left border-collapse">
          <thead className="sticky top-0 z-20 shadow-sm">
            <tr className="bg-zinc-50 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              <th onClick={() => handleSort('group')} className="py-3 px-4 cursor-pointer hover:text-zinc-900 dark:hover:text-white select-none">
                <span className="inline-flex items-center gap-1">
                  Group <ArrowUpDown className="w-3 h-3 opacity-60" />
                </span>
              </th>
              <th className="py-3 px-3">Verdict</th>
              <th onClick={() => handleSort('rank_now')} className="py-3 px-3 text-right cursor-pointer hover:text-zinc-900 dark:hover:text-white select-none whitespace-nowrap">
                <span className="inline-flex items-center justify-end gap-1">
                  Rank of {totalGroups}, 5d Ago → Now <ArrowUpDown className="w-3 h-3 opacity-60" />
                </span>
              </th>
              <th onClick={() => handleSort('above_50_pct')} className="py-3 px-3 text-right cursor-pointer hover:text-zinc-900 dark:hover:text-white select-none whitespace-nowrap">
                <span className="inline-flex items-center justify-end gap-1">
                  Above 50-DMA (Pts) <ArrowUpDown className="w-3 h-3 opacity-60" />
                </span>
              </th>
              <th onClick={() => handleSort('near_26w_pct')} className="py-3 px-3 text-right cursor-pointer hover:text-zinc-900 dark:hover:text-white select-none whitespace-nowrap">
                <span className="inline-flex items-center justify-end gap-1">
                  Near 26W High (Pts) <ArrowUpDown className="w-3 h-3 opacity-60" />
                </span>
              </th>
              <th onClick={() => handleSort('median_rs')} className="py-3 px-3 text-right cursor-pointer hover:text-zinc-900 dark:hover:text-white select-none whitespace-nowrap">
                <span className="inline-flex items-center justify-end gap-1">
                  Median RS <ArrowUpDown className="w-3 h-3 opacity-60" />
                </span>
              </th>
              <th className="py-3 px-3 text-right whitespace-nowrap">Steam Check</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/60 text-sm">
            {filtered.map((item) => {
              const rankDelta = item.rank_prev5 - item.rank_now;
              const rankCls =
                rankDelta > 0
                  ? 'text-teal-600 dark:text-teal-400 font-semibold'
                  : rankDelta < 0
                  ? 'text-clay-500 font-semibold'
                  : 'text-zinc-700 dark:text-zinc-300';
              const isWatched = watched.includes(item.group);
              const stocks = item.stocks || [];
              const hasStocks = stocks.length > 0;
              const isExpanded = expandedGroup === item.group;
              const sortedStocks = isExpanded ? getSortedStocks(stocks) : [];

              return (
                <React.Fragment key={item.group}>
                  <tr
                    onClick={() => {
                      if (hasStocks) {
                        setExpandedGroup(isExpanded ? null : item.group);
                      }
                    }}
                    className={`transition-colors ${
                      hasStocks ? 'cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800/50' : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/30'
                    } ${isExpanded ? 'bg-teal-500/5 dark:bg-teal-500/10' : ''}`}
                  >
                    <td className="py-2.5 px-4">
                      <div className="flex items-center gap-2">
                        {hasStocks ? (
                          isExpanded ? (
                            <ChevronDown className="w-4 h-4 text-teal-500 shrink-0" />
                          ) : (
                            <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
                          )
                        ) : (
                          <span className="w-4 shrink-0" />
                        )}
                        <button
                          onClick={(e) => toggleWatch(e, item.group)}
                          className={`transition-colors shrink-0 ${isWatched ? 'text-amber-400' : 'text-zinc-300 dark:text-zinc-700 hover:text-amber-400'}`}
                          title={isWatched ? 'Remove from Watched' : 'Pin to Watched'}
                        >
                          <Star className={`w-3.5 h-3.5 ${isWatched ? 'fill-amber-400' : ''}`} />
                        </button>
                        <div>
                          <div className="font-medium text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                            <span>{item.group}</span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-teal-500/10 text-teal-600 dark:text-teal-400 font-mono font-semibold">
                              {item.n} stocks
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1.5 mt-0.5">
                            {item.leaders.map((sym) => (
                              <button
                                key={sym}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openStockChart(sym, {
                                    title: `Theme: ${item.group}`,
                                    symbols: stocks.length ? stocks.map((s) => s.symbol) : item.leaders,
                                  });
                                }}
                                title={`View ${sym} chart`}
                                className="text-[10px] font-mono text-zinc-400 hover:text-teal-500 inline-flex items-center gap-0.5 cursor-pointer"
                              >
                                {sym}
                                <BarChart2 className="w-2.5 h-2.5 opacity-60" />
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className={`py-2.5 px-3 text-xs ${verdictColor(item.verdict)}`}>{item.verdict}</td>
                    <td className={`py-2.5 px-3 text-right font-mono text-xs tabular-nums ${rankCls}`}>
                      {item.rank_prev5} &rarr; {item.rank_now}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums">
                      <span className="text-zinc-800 dark:text-zinc-200 font-semibold">{item.above_50_pct}%</span>{' '}
                      {formatPts(item.above_50_pts)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums">
                      <span className="text-zinc-800 dark:text-zinc-200 font-semibold">{item.near_26w_pct}%</span>{' '}
                      {formatPts(item.near_26w_pts)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs font-bold text-zinc-900 dark:text-white tabular-nums">
                      {item.median_rs}
                    </td>
                    <td className={`py-2.5 px-3 text-right text-xs ${steamColor(item.steam_check)}`}>
                      {item.steam_check}
                    </td>
                  </tr>

                  {/* Expandable Constituent Stocks Drawer */}
                  {isExpanded && hasStocks && (
                    <tr>
                      <td colSpan={7} className="p-0 bg-zinc-50/80 dark:bg-zinc-950/70 border-b border-teal-500/20">
                        <div className="p-4 pl-8 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                              {item.group} — Constituent Stocks ({sortedStocks.length})
                            </span>
                            <button
                              onClick={(e) => handleCopyWatchlist(e, item.group, sortedStocks)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:border-teal-500/50 transition-colors"
                            >
                              {copiedGroup === item.group ? (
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

                          <div className="overflow-auto max-h-[380px] rounded-lg border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 relative">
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
                                      { key: 'from_26w_high', label: 'vs 26W High' },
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
                                  <th className="py-2 px-3 text-center">50-DMA</th>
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
                                  <tr key={st.symbol} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors">
                                    <td className="py-2 px-3">
                                      <div className="inline-flex items-center gap-1.5">
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            openStockChart(st.symbol, {
                                              title: `Theme: ${item.group}`,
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
                                      </div>
                                    </td>
                                    <td className="py-2 px-3 text-right font-mono text-zinc-700 dark:text-zinc-300 tabular-nums">
                                      ₹{st.close.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                                    </td>
                                    <td className="py-2 px-3 text-right">{renderPct(st.chg_1d)}</td>
                                    <td className="py-2 px-3 text-right">{renderPct(st.chg_1w)}</td>
                                    <td className="py-2 px-3 text-right">{renderPct(st.chg_1m)}</td>
                                    <td className="py-2 px-3 text-right font-mono tabular-nums">
                                      <span className={st.from_26w_high >= -10 ? 'text-teal-600 dark:text-teal-400 font-semibold' : 'text-zinc-500'}>
                                        {st.from_26w_high.toFixed(1)}%
                                      </span>
                                    </td>
                                    <td className="py-2 px-3 text-center">
                                      <span
                                        className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold ${
                                          st.above_50
                                            ? 'bg-teal-500/15 text-teal-600 dark:text-teal-400'
                                            : 'bg-clay-500/15 text-clay-500'
                                        }`}
                                      >
                                        {st.above_50 ? 'Above' : 'Below'}
                                      </span>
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

      {/* Bottom Insight Note */}
      <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed pt-1">
        <strong className="text-zinc-700 dark:text-zinc-300">Theme Rotation View:</strong> The largest sustained moves often come when a theme from the middle of the ranking crosses upward into the top tier with expanding 50-DMA &amp; 26-week high participation—rather than chasing groups already sitting at #1.
      </p>
    </div>
  );
};
