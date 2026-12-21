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
  PanelBottomClose,
  PanelBottomOpen,
  Search,
  X,
} from 'lucide-react';
import { RootData } from '@/types/data';
import { NseChartDataFeed } from '@/lib/nseChartFeed';
import { ResearchDeck, loadFundamentals, type FundamentalsPayload } from '@/components/ResearchDeck';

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

  // Lookup maps from RootData for fast Watchlist Rail & Tech Strip metrics
  const { rsMap, nearMap, allUniverseSymbols } = useMemo(() => {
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
    // Sort default universe by RS descending so top leaders appear first
    allSyms.sort((a, b) => (rMap.get(b) ?? 0) - (rMap.get(a) ?? 0));

    return { rsMap: rMap, nearMap: nMap, allUniverseSymbols: allSyms };
  }, [data]);

  const effectiveSymbols = useMemo(() => {
    const base = listSymbols && listSymbols.length > 0 ? listSymbols : allUniverseSymbols;
    if (symbol && !base.includes(symbol)) {
      return [symbol, ...base];
    }
    return base;
  }, [listSymbols, allUniverseSymbols, symbol]);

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
      persist: 'nse-breadth-ledger-chart',
      drawingScope: 'instrument',
      fullscreen: true,
      branding: false,
      mobile: 'auto',
    });

    widgetRef.current = widget;

    return () => {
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
      if (tag === 'INPUT' || tag === 'TEXTAREA') {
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

  const rsRating = rsMap.get(symbol);
  const nearInfo = nearMap.get(symbol);
  const fItem = fundData?.symbols?.[symbol.toUpperCase()];

  return (
    <div className="w-full h-[calc(100vh-4rem)] flex flex-col lg:flex-row bg-white dark:bg-zinc-950 overflow-hidden">
      {/* Left Watchlist Rail (~22% on desktop, zero horizontal scroll) */}
      <aside className="hidden lg:flex lg:w-[22%] lg:min-w-[235px] lg:max-w-[300px] h-full flex-col border-r border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950 shrink-0">
        {/* Rail Header */}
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
            <span className="text-[11px] font-mono font-bold text-teal-600 dark:text-teal-400 truncate">
              {listTitle || 'NSE Equities'} ({filteredRailSymbols.length})
            </span>
          </div>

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
              <button
                key={sym}
                ref={isActive ? activeRowRef : null}
                type="button"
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

                <div className="flex items-center gap-3 shrink-0 font-mono text-[11px]">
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
                    className={`w-12 text-right tabular-nums ${
                      dist != null && dist >= -5
                        ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                        : 'text-zinc-500'
                    }`}
                  >
                    {dist != null ? `${dist.toFixed(1)}%` : '—'}
                  </span>
                </div>
              </button>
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
            {/* Step Prev / Next */}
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

            <button
              type="button"
              onClick={() => setShowResearch((v) => !v)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:text-teal-500 transition-colors cursor-pointer"
              title={showResearch ? 'Hide Research Deck (Max Chart)' : 'Show Research Deck'}
            >
              {showResearch ? (
                <PanelBottomClose className="w-3.5 h-3.5" />
              ) : (
                <PanelBottomOpen className="w-3.5 h-3.5" />
              )}
              <span className="hidden sm:inline">{showResearch ? 'Hide Stats' : 'Show Stats'}</span>
            </button>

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

        {/* OpenAlgo Charts Widget Container */}
        <div ref={containerRef} className="flex-1 w-full min-h-[260px] relative overflow-hidden" />

        {/* Compact Technical + Valuation Strip */}
        <div className="px-3 py-1 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/90 flex flex-wrap items-center gap-x-4 gap-y-0.5 text-[11px] font-mono shrink-0">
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

        {/* Bottom 3-Column Research Deck */}
        {showResearch && <ResearchDeck symbol={symbol} />}
      </section>
    </div>
  );
};
