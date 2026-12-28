import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createWidget, type Widget } from 'openalgo-charts/widget';
import 'openalgo-charts/indicators';
import 'openalgo-charts/draw';
import 'openalgo-charts/transform';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Search,
  X,
} from 'lucide-react';
import { RootData } from '@/types/data';
import { NseChartDataFeed } from '@/lib/nseChartFeed';
import { ResearchDeck, loadFundamentals, type FundamentalsPayload } from '@/components/ResearchDeck';
import { AddToWatchlistButton } from '@/components/AddToWatchlistButton';
import { useWatchlists } from '@/lib/watchlists';

interface SectionOption {
  id: string;
  label: string;
  symbols: string[];
}

interface StockChartPanelProps {
  symbol: string | null;
  theme: 'dark' | 'light';
  data: RootData | null;
  listTitle?: string;
  listSymbols?: string[];
  onSelectSymbol: (sym: string) => void;
  onClose: () => void;
}

export const StockChartPanel: React.FC<StockChartPanelProps> = ({
  symbol,
  theme,
  data,
  listTitle,
  listSymbols,
  onSelectSymbol,
  onClose,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetRef = useRef<Widget | null>(null);
  const feedRef = useRef<NseChartDataFeed | null>(null);
  const activeRowRef = useRef<HTMLButtonElement | null>(null);

  const [railSearch, setRailSearch] = useState('');
  const [showResearch, setShowResearch] = useState(true);
  const [fundData, setFundData] = useState<FundamentalsPayload | null>(null);
  const [selectedSectionId, setSelectedSectionId] = useState<string>('__context');
  const watchlists = useWatchlists();

  // Reset to clicked context whenever caller passes a new listTitle/listSymbols
  useEffect(() => {
    setSelectedSectionId(listSymbols && listSymbols.length > 0 ? '__context' : 'all');
  }, [listTitle, listSymbols]);

  // Lookup maps + all available sections for the Left Watchlist Rail switcher
  const { rsMap, nearMap, allUniverseSymbols, sections } = useMemo(() => {
    const rMap = new Map<string, number>();
    const nMap = new Map<string, { dist52: number; ind: string }>();
    const allSyms: string[] = [];
    const seen = new Set<string>();

    (data?.rs?.rows || []).forEach(([sym, rating]) => {
      rMap.set(sym, rating);
    });
    (data?.near || []).forEach(([sym, , dist, ind]) => {
      nMap.set(sym, { dist52: dist, ind });
      if (!seen.has(sym)) {
        seen.add(sym);
        allSyms.push(sym);
      }
    });
    (data?.rs?.rows || []).forEach(([sym]) => {
      if (!seen.has(sym)) {
        seen.add(sym);
        allSyms.push(sym);
      }
    });
    allSyms.sort((a, b) => (rMap.get(b) ?? 0) - (rMap.get(a) ?? 0));

    const opts: SectionOption[] = [];
    if (listSymbols && listSymbols.length > 0) {
      opts.push({
        id: '__context',
        label: `${listTitle || 'Selected List'} (${listSymbols.length})`,
        symbols: listSymbols,
      });
    }

    opts.push({
      id: 'all',
      label: `All NSE Equities (${allSyms.length})`,
      symbols: allSyms,
    });

    if (data?.volume_surge?.length) {
      opts.push({
        id: 'volume_surge',
        label: `Volume Surge (${data.volume_surge.length})`,
        symbols: data.volume_surge.map((x) => x.symbol),
      });
    }
    if (data?.basing_leaders?.length) {
      opts.push({
        id: 'basing_leaders',
        label: `Basing Leaders (${data.basing_leaders.length})`,
        symbols: data.basing_leaders.map((x) => x.symbol),
      });
    }

    const rs80 = allSyms.filter((s) => (rMap.get(s) ?? 0) >= 80);
    if (rs80.length) {
      opts.push({ id: 'rs_80', label: `RS ≥ 80 Leaders (${rs80.length})`, symbols: rs80 });
    }

    const near52 = (data?.near || []).filter((r) => r[2] >= -5).map((r) => r[0]);
    if (near52.length) {
      opts.push({ id: 'near_52w', label: `Within 5% of 52W High (${near52.length})`, symbols: near52 });
    }

    // Custom Watchlists
    watchlists.forEach((wl) => {
      if (wl.symbols.length > 0) {
        opts.push({
          id: `watchlist:${wl.id}`,
          label: `Watchlist: ${wl.name} (${wl.symbols.length})`,
          symbols: wl.symbols,
        });
      }
    });

    // Strong Themes
    (data?.strong_themes || []).forEach((t) => {
      const syms = t.stocks?.length ? t.stocks.map((s) => s.symbol) : t.leaders || [];
      if (syms.length) {
        opts.push({ id: `theme:${t.group}`, label: `Theme: ${t.group} (${syms.length})`, symbols: syms });
      }
    });

    // Indices & Sectors
    if (data?.sector_stocks) {
      Object.entries(data.sector_stocks).forEach(([idxName, stList]) => {
        if (stList?.length) {
          opts.push({
            id: `index:${idxName}`,
            label: `Index: ${idxName} (${stList.length})`,
            symbols: stList.map((s) => s.symbol),
          });
        }
      });
    }

    // Clusters / Sub-industries
    (data?.clusters || []).forEach((c) => {
      if (c.all?.length) {
        opts.push({
          id: `cluster:${c.industry}`,
          label: `Industry: ${c.industry} (${c.all.length})`,
          symbols: c.all.map(([s]) => s),
        });
      }
    });

    return { rsMap: rMap, nearMap: nMap, allUniverseSymbols: allSyms, sections: opts };
  }, [data, listTitle, listSymbols, watchlists]);

  const activeSection = useMemo(() => {
    return sections.find((s) => s.id === selectedSectionId) || sections[0];
  }, [sections, selectedSectionId]);

  const effectiveSymbols = useMemo(() => {
    const base = activeSection?.symbols || allUniverseSymbols;
    if (symbol && selectedSectionId === '__context' && !base.includes(symbol)) {
      return [symbol, ...base];
    }
    return base;
  }, [activeSection, allUniverseSymbols, symbol, selectedSectionId]);

  const filteredRailSymbols = useMemo(() => {
    const q = railSearch.trim().toUpperCase();
    if (!q) return effectiveSymbols;
    return effectiveSymbols.filter((s) => s.includes(q));
  }, [effectiveSymbols, railSearch]);

  const activeIdx = symbol ? filteredRailSymbols.indexOf(symbol) : -1;

  if (!feedRef.current) {
    feedRef.current = new NseChartDataFeed(allUniverseSymbols);
  }

  useEffect(() => {
    feedRef.current?.setSymbols(allUniverseSymbols);
  }, [allUniverseSymbols]);

  useEffect(() => {
    loadFundamentals().then((res) => {
      if (res) setFundData(res);
    });
  }, []);

  // Mount OpenAlgo Charts widget when panel opens; destroy when closed
  useEffect(() => {
    if (!symbol || !containerRef.current || !feedRef.current) return;

    const el = containerRef.current;
    el.innerHTML = '';

    const widget = createWidget(el, {
      feed: feedRef.current,
      symbol,
      exchange: 'NSE',
      interval: 'D',
      intervals: ['D', 'W', 'M'],
      theme: theme === 'dark' ? 'dark' : 'light',
      timezone: 'Asia/Kolkata',
      persist: false,
      drawingScope: 'instrument',
      fullscreen: true,
      branding: false,
      mobile: 'auto',
    });

    const LAYOUT_STORAGE_KEY = 'nse-bl-chart-layout-v1';
    try {
      const rawSaved = localStorage.getItem(LAYOUT_STORAGE_KEY);
      if (rawSaved) {
        const parsed = JSON.parse(rawSaved);
        if (parsed && typeof parsed === 'object') {
          widget.restoreState({
            ...parsed,
            symbol,
            exchange: 'NSE',
            theme: theme === 'dark' ? 'dark' : 'light',
          });
        }
      }
    } catch {
      // Ignore malformed saved layout
    }

    const saveLayout = () => {
      try {
        localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(widget.getState()));
      } catch {
        // Ignore storage quota errors
      }
    };
    const offLayout = widget.on('layout', saveLayout);

    widgetRef.current = widget;

    return () => {
      saveLayout();
      offLayout();
      widget.destroy();
      widgetRef.current = null;
      el.innerHTML = '';
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(symbol)]);

  // Update symbol without tearing down widget
  useEffect(() => {
    if (!symbol || !widgetRef.current) return;
    if (widgetRef.current.symbol() !== symbol) {
      widgetRef.current.setSymbol(symbol, 'NSE');
    }
    activeRowRef.current?.scrollIntoView({ block: 'nearest' });
  }, [symbol]);

  // Sync dark/light theme
  useEffect(() => {
    if (!widgetRef.current) return;
    widgetRef.current.setTheme(theme === 'dark' ? 'dark' : 'light');
  }, [theme]);

  // Keyboard navigation: Up/Down arrows cycle watchlist; Escape closes
  useEffect(() => {
    if (!symbol) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
        if (e.key === 'Escape') (e.target as HTMLElement).blur();
        return;
      }
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowDown' && filteredRailSymbols.length > 0) {
        e.preventDefault();
        const nextIdx = activeIdx >= 0 ? (activeIdx + 1) % filteredRailSymbols.length : 0;
        onSelectSymbol(filteredRailSymbols[nextIdx]);
      } else if (e.key === 'ArrowUp' && filteredRailSymbols.length > 0) {
        e.preventDefault();
        const prevIdx =
          activeIdx > 0 ? activeIdx - 1 : filteredRailSymbols.length - 1;
        onSelectSymbol(filteredRailSymbols[prevIdx]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [symbol, activeIdx, filteredRailSymbols, onSelectSymbol, onClose]);

  if (!symbol) return null;

  const stepSymbol = (delta: number) => {
    if (filteredRailSymbols.length === 0) return;
    const next =
      activeIdx >= 0
        ? (activeIdx + delta + filteredRailSymbols.length) % filteredRailSymbols.length
        : 0;
    onSelectSymbol(filteredRailSymbols[next]);
  };

  const handleSectionChange = (newId: string) => {
    setSelectedSectionId(newId);
    setRailSearch('');
    const nextOpt = sections.find((s) => s.id === newId);
    if (nextOpt && nextOpt.symbols.length > 0 && !nextOpt.symbols.includes(symbol)) {
      onSelectSymbol(nextOpt.symbols[0]);
    }
  };

  const rsRating = rsMap.get(symbol);
  const nearInfo = nearMap.get(symbol);
  const fItem = fundData?.symbols?.[symbol.toUpperCase()];

  return (
    <div className="w-full h-[calc(100vh-4rem)] flex flex-col lg:flex-row bg-white dark:bg-zinc-950 overflow-hidden">
      {/* Left Watchlist Rail (~22% on desktop, zero horizontal scroll) */}
      <aside className="hidden lg:flex lg:w-[22%] lg:min-w-[245px] lg:max-w-[310px] h-full flex-col border-r border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950 shrink-0">
        {/* Rail Header + Section Switcher */}
        <div className="p-2.5 border-b border-zinc-200 dark:border-zinc-800 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-600 dark:text-zinc-300 hover:text-teal-500 transition-colors cursor-pointer"
              title="Back to full dashboard (Esc)"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Full View</span>
            </button>
            <span className="text-[10px] font-mono text-zinc-400">
              {filteredRailSymbols.length} stocks
            </span>
          </div>

          {/* Section / Scanner Switcher */}
          <select
            value={selectedSectionId}
            onChange={(e) => handleSectionChange(e.target.value)}
            aria-label="Select watchlist section"
            className="w-full px-2 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-teal-700 dark:text-teal-300 focus:outline-none focus:ring-1 focus:ring-teal-500 cursor-pointer"
          >
            {sections.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={railSearch}
              onChange={(e) => setRailSearch(e.target.value)}
              placeholder="Filter symbol..."
              className="w-full pl-8 pr-2.5 py-1.5 rounded-lg text-xs bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-teal-500"
            />
          </div>
        </div>

        {/* Column Header */}
        <div className="px-3 py-1.5 border-b border-zinc-200/70 dark:border-zinc-800/70 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
          <span>Symbol</span>
          <div className="flex items-center gap-3">
            <span>RS</span>
            <span className="w-12 text-right">52W%</span>
          </div>
        </div>

        {/* Scrollable Stock Rows */}
        <div className="flex-1 overflow-y-auto divide-y divide-zinc-100 dark:divide-zinc-900">
          {filteredRailSymbols.map((sym) => {
            const isActive = sym === symbol;
            const rs = rsMap.get(sym);
            const dist = nearMap.get(sym)?.dist52;
            return (
              <div
                key={sym}
                ref={isActive ? (activeRowRef as React.RefObject<HTMLDivElement>) : null}
                onClick={() => onSelectSymbol(sym)}
                className={`w-full px-3 py-2 flex items-center justify-between text-xs transition-colors cursor-pointer text-left ${
                  isActive
                    ? 'bg-teal-500/15 dark:bg-teal-500/20 border-l-2 border-teal-500'
                    : 'hover:bg-zinc-100 dark:hover:bg-zinc-900/70 border-l-2 border-transparent'
                }`}
              >
                <span
                  className={`font-mono font-bold truncate ${
                    isActive
                      ? 'text-teal-700 dark:text-teal-300'
                      : 'text-zinc-800 dark:text-zinc-200'
                  }`}
                >
                  {sym}
                </span>

                <div className="flex items-center gap-2 shrink-0 font-mono text-[11px]">
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                      rs != null && rs >= 80
                        ? 'bg-teal-500/15 text-teal-600 dark:text-teal-400'
                        : 'text-zinc-500'
                    }`}
                  >
                    {rs ?? '—'}
                  </span>
                  <span
                    className={`w-11 text-right tabular-nums ${
                      dist != null && dist >= -5
                        ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                        : 'text-zinc-500'
                    }`}
                  >
                    {dist != null ? `${dist.toFixed(1)}%` : '—'}
                  </span>
                  <AddToWatchlistButton symbol={sym} compact />
                </div>
              </div>
            );
          })}
        </div>

        <div className="px-3 py-1.5 border-t border-zinc-200 dark:border-zinc-800 text-[10px] font-mono text-zinc-400 flex items-center justify-between">
          <span>↑ / ↓ Next Stock</span>
          <span>Esc Close</span>
        </div>
      </aside>

      {/* Right Main Chart + Research Workspace (~78% on desktop) */}
      <section className="flex-1 flex flex-col min-w-0 h-full">
        {/* Compact Terminal Header Bar */}
        <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/90 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="px-2 py-0.5 rounded bg-teal-500/15 text-teal-600 dark:text-teal-400 font-mono font-bold text-xs shrink-0">
              {symbol}
            </span>
            {fItem?.name && (
              <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-200 truncate hidden sm:inline">
                {fItem.name}
              </span>
            )}
            {nearInfo?.ind && (
              <span className="text-[11px] text-zinc-400 truncate hidden md:inline">
                · {nearInfo.ind}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <AddToWatchlistButton symbol={symbol} compact={false} />
            {filteredRailSymbols.length > 1 && (
              <div className="inline-flex items-center gap-0.5 mr-1 text-[11px] font-mono text-zinc-500">
                <span className="hidden sm:inline mr-1">
                  {activeIdx >= 0 ? activeIdx + 1 : 1}/{filteredRailSymbols.length}
                </span>
                <button
                  type="button"
                  onClick={() => stepSymbol(-1)}
                  title="Previous stock (↑)"
                  className="p-1 rounded hover:bg-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => stepSymbol(1)}
                  title="Next stock (↓)"
                  className="p-1 rounded hover:bg-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <a
              href={`https://in.tradingview.com/chart/?symbol=NSE:${encodeURIComponent(symbol)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:text-teal-500 transition-colors"
              title="Open in TradingView"
            >
              <span className="hidden sm:inline">TradingView</span>
              <span className="sm:hidden">TV</span>
              <ExternalLink className="w-3 h-3" />
            </a>

            <a
              href={`https://gocharting.com/terminal?ticker=NSE:${encodeURIComponent(symbol)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:text-teal-500 transition-colors"
              title="Open in GoCharting"
            >
              <span className="hidden sm:inline">GoCharting</span>
              <span className="sm:hidden">GC</span>
              <ExternalLink className="w-3 h-3" />
            </a>

            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-zinc-200/80 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-rose-500/15 hover:text-rose-500 transition-colors cursor-pointer"
              title="Close chart terminal (Esc)"
            >
              <X className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Close</span>
            </button>
          </div>
        </div>

        {/* OpenAlgo Charts Widget Container (auto-expands when Fundamentals minimized) */}
        <div ref={containerRef} className="flex-1 w-full min-h-[260px] relative overflow-hidden" />

        {/* Compact Technical + Valuation Strip with Minimize/Expand Fundamentals Control */}
        <div className="px-3 py-1.5 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/90 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono shrink-0">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5">
            {rsRating != null && (
              <span>
                <span className="text-zinc-400">RS </span>
                <strong className={rsRating >= 80 ? 'text-teal-600 dark:text-teal-400' : 'text-zinc-700 dark:text-zinc-200'}>
                  {rsRating}
                </strong>
              </span>
            )}
            {nearInfo && (
              <span>
                <span className="text-zinc-400">Off 52W High </span>
                <strong className="text-zinc-700 dark:text-zinc-200">{nearInfo.dist52.toFixed(1)}%</strong>
              </span>
            )}
            {fItem?.ratios?.mktCap && (
              <span>
                <span className="text-zinc-400">MCap </span>
                <strong className="text-zinc-700 dark:text-zinc-200">{fItem.ratios.mktCap}</strong>
              </span>
            )}
            {fItem?.ratios?.pe && (
              <span>
                <span className="text-zinc-400">P/E </span>
                <strong className="text-zinc-700 dark:text-zinc-200">{fItem.ratios.pe}</strong>
              </span>
            )}
            {fItem?.ratios?.roe && (
              <span>
                <span className="text-zinc-400">ROE </span>
                <strong className="text-zinc-700 dark:text-zinc-200">{fItem.ratios.roe}</strong>
              </span>
            )}
            {fItem?.ratios?.roce && (
              <span>
                <span className="text-zinc-400">ROCE </span>
                <strong className="text-zinc-700 dark:text-zinc-200">{fItem.ratios.roce}</strong>
              </span>
            )}
            {fItem?.quarters?.salesYoY != null && (
              <span>
                <span className="text-zinc-400">Sales YoY </span>
                <strong className={fItem.quarters.salesYoY >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}>
                  {fItem.quarters.salesYoY >= 0 ? '+' : ''}
                  {fItem.quarters.salesYoY.toFixed(1)}%
                </strong>
              </span>
            )}
            {fItem?.quarters?.profitYoY != null && (
              <span>
                <span className="text-zinc-400">Profit YoY </span>
                <strong className={fItem.quarters.profitYoY >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}>
                  {fItem.quarters.profitYoY >= 0 ? '+' : ''}
                  {fItem.quarters.profitYoY.toFixed(1)}%
                </strong>
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowResearch((v) => !v)}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-sans text-[11px] font-semibold bg-teal-500/10 text-teal-600 dark:text-teal-400 hover:bg-teal-500/20 transition-colors cursor-pointer shrink-0"
            title={showResearch ? 'Minimize Fundamentals so Chart expands' : 'Expand Fundamentals & Quarterly Results'}
          >
            <span>{showResearch ? 'Minimize Fundamentals' : 'Expand Fundamentals'}</span>
            {showResearch ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          </button>
        </div>

        {/* Bottom 3-Column Research Deck */}
        {showResearch && <ResearchDeck symbol={symbol} />}
      </section>
    </div>
  );
};
