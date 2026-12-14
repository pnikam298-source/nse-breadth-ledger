import React from 'react';
import { RootData } from '@/types/data';
import { IndicesSectorsSection } from '@/components/IndicesSectorsSection';
import { StrongThemesSection } from '@/components/StrongThemesSection';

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

      {/* Nifty Indices & Sectoral Multi-Timeframe Performance */}
      <IndicesSectorsSection indices={data.indices} sectorStocks={data.sector_stocks} />

      {/* Strong Themes (All 66 Industry Groups Ranked 5d Ago -> Now) */}
      <StrongThemesSection themes={data.strong_themes} lastStored={data.lastStored} asOf={data.asOf} />
    </div>
  );
};
