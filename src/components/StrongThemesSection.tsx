import React, { useMemo, useState } from 'react';
import { StrongThemeItem } from '@/types/data';
import { ArrowUpDown, Flame, Search, Star, ExternalLink } from 'lucide-react';
import { formatSessionDate } from '@/lib/utils';

interface StrongThemesSectionProps {
  themes?: StrongThemeItem[];
  lastStored?: string;
  asOf?: string;
}

type VerdictFilter = 'All' | 'Strong' | 'Improving' | 'Mixed' | 'Weakening' | 'Lagging' | 'Watched';
type SortField = 'rank_now' | 'rank_delta' | 'above_50_pct' | 'near_26w_pct' | 'median_rs' | 'group';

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
  const [watched, setWatched] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('bl-watched-themes');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const toggleWatch = (group: string) => {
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

  // Dynamic narrative picks: #1 ranked group + fastest-rising middle-ranked Improving group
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
        if (q && !t.group.toLowerCase().includes(q) && !t.leaders.some((l) => l.toLowerCase().includes(q))) {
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
            All {totalGroups} industry groups: where each ranks and whether it has strengthened or weakened over the last five sessions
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
            onClick={() => setVerdictFilter(vf)}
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

      {/* All 66 Groups Table with Sticky Header */}
      <div className="overflow-auto max-h-[65vh] rounded-xl border border-zinc-200 dark:border-zinc-800 relative">
        <table className="w-full text-left border-collapse">
          <thead className="sticky top-0 z-10 shadow-sm">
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

              return (
                <tr key={item.group} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors">
                  <td className="py-2.5 px-4">
                    <div className="flex items-start gap-2">
                      <button
                        onClick={() => toggleWatch(item.group)}
                        className={`mt-0.5 transition-colors ${isWatched ? 'text-amber-400' : 'text-zinc-300 dark:text-zinc-700 hover:text-amber-400'}`}
                        title={isWatched ? 'Remove from Watched' : 'Pin to Watched'}
                      >
                        <Star className={`w-3.5 h-3.5 ${isWatched ? 'fill-amber-400' : ''}`} />
                      </button>
                      <div>
                        <div className="font-medium text-zinc-900 dark:text-zinc-100">
                          {item.group}
                          <span className="ml-1.5 text-[10px] font-mono text-zinc-400">({item.n})</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5 mt-0.5">
                          {item.leaders.map((sym) => (
                            <a
                              key={sym}
                              href={`https://in.tradingview.com/chart/?symbol=NSE:${encodeURIComponent(sym)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[10px] font-mono text-zinc-400 hover:text-teal-500 inline-flex items-center gap-0.5"
                            >
                              {sym}
                              <ExternalLink className="w-2.5 h-2.5 opacity-50" />
                            </a>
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
