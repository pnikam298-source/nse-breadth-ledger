import React, { useEffect, useRef } from 'react';
import { createWidget, type Widget } from 'openalgo-charts/widget';
import 'openalgo-charts/indicators';
import 'openalgo-charts/draw';
import 'openalgo-charts/transform';
import { ExternalLink, X } from 'lucide-react';
import { NseChartDataFeed } from '@/lib/nseChartFeed';
import { FundamentalsCard } from '@/components/FundamentalsCard';

interface StockChartPanelProps {
  symbol: string | null;
  theme: 'dark' | 'light';
  allSymbols: string[];
  onClose: () => void;
}

export const StockChartPanel: React.FC<StockChartPanelProps> = ({
  symbol,
  theme,
  allSymbols,
  onClose,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetRef = useRef<Widget | null>(null);
  const feedRef = useRef<NseChartDataFeed | null>(null);

  if (!feedRef.current) {
    feedRef.current = new NseChartDataFeed(allSymbols);
  }

  // Keep symbol search list up to date
  useEffect(() => {
    feedRef.current?.setSymbols(allSymbols);
  }, [allSymbols]);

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
    // Intentionally only mount/destroy on open/close (boolean !!symbol)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(symbol)]);

  // Update symbol without tearing down widget
  useEffect(() => {
    if (!symbol || !widgetRef.current) return;
    if (widgetRef.current.symbol() !== symbol) {
      widgetRef.current.setSymbol(symbol, 'NSE');
    }
  }, [symbol]);

  // Sync dark/light theme
  useEffect(() => {
    if (!widgetRef.current) return;
    widgetRef.current.setTheme(theme === 'dark' ? 'dark' : 'light');
  }, [theme]);

  // Escape key closes side panel (unless user is typing in an input)
  useEffect(() => {
    if (!symbol) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [symbol, onClose]);

  if (!symbol) return null;

  return (
    <aside
      aria-label="Interactive Stock Chart Panel"
      className="fixed inset-0 z-50 lg:static lg:z-auto lg:w-[70%] w-full h-full flex flex-col bg-white dark:bg-zinc-950 border-l border-zinc-200 dark:border-zinc-800 shadow-2xl lg:shadow-none"
    >
      {/* Compact Host Header Bar */}
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/90 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="px-2 py-0.5 rounded-md bg-teal-500/15 text-teal-600 dark:text-teal-400 font-mono font-bold text-xs">
            NSE: {symbol}
          </span>
          <span className="text-[11px] text-zinc-500 dark:text-zinc-400 hidden sm:inline truncate">
            Split &amp; Bonus Adjusted · 113 Indicators · 90 Drawing Tools
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <a
            href={`https://in.tradingview.com/chart/?symbol=NSE:${encodeURIComponent(symbol)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:text-teal-500 transition-colors"
            title="Open in TradingView"
          >
            <span>TradingView</span>
            <ExternalLink className="w-3 h-3" />
          </a>

          <a
            href={`https://gocharting.com/terminal?ticker=NSE:${encodeURIComponent(symbol)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:text-teal-500 transition-colors"
            title="Open in GoCharting"
          >
            <span>GoCharting</span>
            <ExternalLink className="w-3 h-3" />
          </a>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-zinc-200/80 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-rose-500/15 hover:text-rose-500 transition-colors cursor-pointer"
            title="Close chart panel (Esc)"
          >
            <X className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Close</span>
          </button>
        </div>
      </div>

      {/* OpenAlgo Charts Widget Container */}
      <div ref={containerRef} className="flex-1 w-full min-h-0 relative overflow-hidden" />

      {/* Screener.in Fundamentals & Quarterly Results Card */}
      <FundamentalsCard symbol={symbol} />
    </aside>
  );
};
