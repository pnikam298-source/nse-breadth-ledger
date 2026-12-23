import React from 'react';
import { RootData } from '@/types/data';
import { IndicesSectorsSection } from '@/components/IndicesSectorsSection';
import { StrongThemesSection } from '@/components/StrongThemesSection';
import { Activity, Bell, Gauge } from 'lucide-react';

interface OverviewViewProps {
  data: RootData;
}

export const OverviewView: React.FC<OverviewViewProps> = ({ data }) => {
  const t = data.today;
  const n = data.nifty;

  // The Market Read
  const m50 = t.m50;
  const net1 = t.h1m - t.l1m;
  const net6 = t.h6m - t.l6m;
  const score = ((m50 - 50) / 50) * 0.4 + Math.max(-1, Math.min(1, net1 / (0.08 * t.n))) * 0.3 + Math.max(-1, Math.min(1, net6 / (0.04 * t.n))) * 0.3;
  const verdict = score > 0.45 ? 'Broad strength' : score > 0.15 ? 'Healthy, improving' : score > -0.15 ? 'Mixed' : score > -0.45 ? 'Soft' : 'Broad weakness';
  const verdictColor = score > 0.15 ? 'text-teal-500' : score < -0.15 ? 'text-clay-500' : 'text-amber-500';

  // Butterfly Ladder calculations
  const ladderRows = [
    { label: '1M', h: t.h1m, l: t.l1m, prevH: data.recentDays[1]?.h1m ?? 0, prevL: data.recentDays[1]?.l1m ?? 0 },
    { label: '6M', h: t.h6m, l: t.l6m, prevH: data.recentDays[1]?.h6m ?? 0, prevL: data.recentDays[1]?.l6m ?? 0 },
    { label: '52W', h: t.hiN, l: t.loN, prevH: data.recentDays[1]?.hiN ?? 0, prevL: data.recentDays[1]?.loN ?? 0 },
  ];
  const maxVal = Math.max(...ladderRows.flatMap((r) => [r.h, r.l]), 1);

  return (
    <div className="space-y-6">
      {/* Top Read Card */}
      <div className="p-6 rounded-2xl bg-gradient-to-b from-zinc-50 to-white dark:from-zinc-900/60 dark:to-zinc-950 border border-zinc-200 dark:border-zinc-800 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-zinc-200 dark:border-zinc-800">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold tracking-wider uppercase text-zinc-500 dark:text-zinc-400">
                Daily Market Verdict
              </span>
              <span className={`text-lg font-bold ${verdictColor}`}>{verdict}</span>
            </div>
            <p className="mt-1 text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed max-w-4xl">
              <strong className="text-zinc-900 dark:text-white">{t.m50.toFixed(1)}%</strong> of liquid stocks sit above their 50-day moving average.
              {' '}<strong className="text-teal-600 dark:text-teal-400">{t.h1m} stocks</strong> hit a 1-month high against <strong className="text-clay-500">{t.l1m}</strong> lows,
              while <strong className="text-teal-600 dark:text-teal-400">{t.h6m}</strong> reached 6-month highs against <strong className="text-clay-500">{t.l6m}</strong> lows.
              {n && ` Nifty 50 is ${Math.abs(n.vs50).toFixed(1)}% ${n.vs50 >= 0 ? 'above' : 'below'} its 50 DMA and ${Math.abs(n.fromHigh).toFixed(1)}% below its 52W high.`}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="px-3.5 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700/50 text-center">
              <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">Above 50d</div>
              <div className={`text-lg font-bold font-mono ${t.m50 >= 50 ? 'text-teal-600 dark:text-teal-400' : 'text-clay-500'}`}>
                {t.m50.toFixed(1)}%
              </div>
            </div>
            <div className="px-3.5 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700/50 text-center">
              <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">Net 1M</div>
              <div className={`text-lg font-bold font-mono ${net1 >= 0 ? 'text-teal-600 dark:text-teal-400' : 'text-clay-500'}`}>
                {net1 >= 0 ? `+${net1}` : net1}
              </div>
            </div>
            <div className="px-3.5 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700/50 text-center">
              <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">Net 6M</div>
              <div className={`text-lg font-bold font-mono ${net6 >= 0 ? 'text-teal-600 dark:text-teal-400' : 'text-clay-500'}`}>
                {net6 >= 0 ? `+${net6}` : net6}
              </div>
            </div>
          </div>
        </div>

        {/* Butterfly Ladder */}
        <div className="pt-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-semibold text-sm text-zinc-900 dark:text-zinc-100">Fresh Highs vs Fresh Lows</h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Number of stocks trading beyond their highest (right) or lowest (left) price in intraday trading.
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs font-mono">
              <span className="flex items-center gap-1.5 text-clay-500">
                <span className="w-2.5 h-2.5 rounded-sm bg-clay-500" /> New Lows
              </span>
              <span className="flex items-center gap-1.5 text-teal-600 dark:text-teal-400">
                <span className="w-2.5 h-2.5 rounded-sm bg-teal-500" /> New Highs
              </span>
            </div>
          </div>

          <div className="space-y-3">
            {ladderRows.map((row) => {
              const net = row.h - row.l;
              const prevNet = row.prevH - row.prevL;
              const lowPct = (row.l / maxVal) * 100;
              const highPct = (row.h / maxVal) * 100;

              return (
                <div key={row.label} className="grid grid-cols-[50px_1fr_90px_1fr_90px] items-center gap-3 text-xs">
                  <span className="font-bold text-zinc-700 dark:text-zinc-300 font-mono">{row.label}</span>
                  {/* Left Lane: Lows */}
                  <div className="flex items-center justify-end gap-2 h-7 bg-zinc-100 dark:bg-zinc-800/40 rounded-lg px-2 overflow-hidden">
                    <span className="font-mono text-zinc-500">{row.l}</span>
                    <div
                      className="h-4 bg-clay-500 rounded-sm transition-all duration-500"
                      style={{ width: `${Math.max(lowPct * 0.8, 3)}%` }}
                    />
                  </div>
                  {/* Center: Net */}
                  <div className={`text-center font-bold font-mono text-sm py-1 rounded-md ${net >= 0 ? 'bg-teal-500/10 text-teal-600 dark:text-teal-400' : 'bg-clay-500/10 text-clay-500'}`}>
                    {net >= 0 ? `+${net}` : net}
                  </div>
                  {/* Right Lane: Highs */}
                  <div className="flex items-center justify-start gap-2 h-7 bg-zinc-100 dark:bg-zinc-800/40 rounded-lg px-2 overflow-hidden">
                    <div
                      className="h-4 bg-teal-500 rounded-sm transition-all duration-500"
                      style={{ width: `${Math.max(highPct * 0.8, 3)}%` }}
                    />
                    <span className="font-mono text-zinc-500">{row.h}</span>
                  </div>
                  {/* Yesterday Net */}
                  <div className="text-right text-zinc-400 dark:text-zinc-500 font-mono text-[11px]">
                    Prev: {prevNet >= 0 ? `+${prevNet}` : prevNet}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* NSE Market Mood & Closing Bell Summary Card */}
      {(data.closing_bell?.hook || data.market_mood) && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Closing Bell */}
          {data.closing_bell?.hook && (
            <div className="p-4 rounded-2xl bg-white dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 shadow-sm space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider inline-flex items-center gap-1.5">
                  <Bell className="w-3.5 h-3.5 text-teal-500" />
                  Closing Bell
                </span>
                <span className="font-mono text-[11px] text-zinc-400">
                  {data.closing_bell.time || ''}
                </span>
              </div>
              <div className="flex items-baseline justify-between">
                <span className="font-bold text-sm text-zinc-900 dark:text-white">
                  {data.closing_bell.hook.name}: {data.closing_bell.hook.last.toLocaleString('en-IN')}
                </span>
                <span
                  className={`font-mono text-xs font-bold ${
                    data.closing_bell.hook.percChange >= 0 ? 'text-teal-500' : 'text-clay-500'
                  }`}
                >
                  {data.closing_bell.hook.percChange >= 0 ? '+' : ''}
                  {data.closing_bell.hook.percChange.toFixed(2)}% ({data.closing_bell.hook.change >= 0 ? '+' : ''}
                  {data.closing_bell.hook.change.toFixed(1)})
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5 text-[11px]">
                {data.closing_bell.hook.closedNear && (
                  <span className="px-2 py-0.5 rounded-md bg-teal-500/10 text-teal-600 dark:text-teal-400 font-medium">
                    Closed near {data.closing_bell.hook.closedNear}
                  </span>
                )}
                {data.closing_bell.hook.turn?.direction && (
                  <span className="px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 font-mono">
                    Turn: {data.closing_bell.hook.turn.direction}
                  </span>
                )}
                {data.closing_bell.hook.dayRange != null && (
                  <span className="px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-500 font-mono">
                    Range: {data.closing_bell.hook.dayRange.toFixed(1)} pts
                  </span>
                )}
              </div>
            </div>
          )}

          {/* India VIX & Volatility Mood */}
          {data.market_mood?.india_vix && (
            <div className="p-4 rounded-2xl bg-white dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 shadow-sm space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider inline-flex items-center gap-1.5">
                  <Gauge className="w-3.5 h-3.5 text-amber-500" />
                  India VIX &amp; Mood
                </span>
                <span className="font-mono text-[11px] text-zinc-400">
                  {data.market_mood.date || ''}
                </span>
              </div>
              <div className="flex items-baseline justify-between">
                <span className="font-bold text-lg font-mono text-zinc-900 dark:text-white">
                  {data.market_mood.india_vix.level.toFixed(2)}
                </span>
                <span
                  className={`font-mono text-xs font-bold ${
                    data.market_mood.india_vix.change_1d_pct <= 0 ? 'text-teal-500' : 'text-clay-500'
                  }`}
                >
                  1D: {data.market_mood.india_vix.change_1d_pct >= 0 ? '+' : ''}
                  {data.market_mood.india_vix.change_1d_pct.toFixed(2)}%
                </span>
              </div>
              {data.market_mood.india_vix.vs_1w_ago && (
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-mono">
                  1W VIX: {data.market_mood.india_vix.vs_1w_ago.change_pct >= 0 ? '+' : ''}
                  {data.market_mood.india_vix.vs_1w_ago.change_pct.toFixed(2)}% ({data.market_mood.india_vix.vs_1w_ago.direction})
                </div>
              )}
            </div>
          )}

          {/* Exchange-Wide NSE Breadth */}
          {data.market_mood?.stock_breadth && (
            <div className="p-4 rounded-2xl bg-white dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 shadow-sm space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider inline-flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5 text-teal-500" />
                  All-NSE Breadth
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
                  {data.market_mood.stock_breadth.reading}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs font-mono">
                <span>
                  <strong className="text-teal-500">{data.market_mood.stock_breadth.up}</strong> Up
                  {' / '}
                  <strong className="text-clay-500">{data.market_mood.stock_breadth.down}</strong> Down
                </span>
                <span className="font-bold text-zinc-700 dark:text-zinc-200">
                  {data.market_mood.stock_breadth.up_pct.toFixed(1)}% Up
                </span>
              </div>
              {data.market_mood.index_breadth && (
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-mono">
                  Indices ({data.market_mood.index_breadth.equity_indices}):{' '}
                  <span className="text-teal-500 font-semibold">{data.market_mood.index_breadth.up} Up</span> /{' '}
                  <span className="text-clay-500 font-semibold">{data.market_mood.index_breadth.down} Down</span>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Nifty Indices & Sectoral Multi-Timeframe Performance */}
      <IndicesSectorsSection indices={data.indices} sectorStocks={data.sector_stocks} />

      {/* Strong Themes (All 66 Industry Groups Ranked 5d Ago -> Now) */}
      <StrongThemesSection themes={data.strong_themes} lastStored={data.lastStored} asOf={data.asOf} />
    </div>
  );
};
