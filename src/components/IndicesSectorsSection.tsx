import React, { useMemo, useState } from 'react';
import { IndexPerformanceItem } from '@/types/data';
import { ArrowUpDown, Search, TrendingUp, Layers } from 'lucide-react';

interface IndicesSectorsSectionProps {
  indices?: IndexPerformanceItem[];
}

type CategoryFilter = 'Sectoral' | 'Broad Market' | 'Thematic' | 'Strategy' | 'All';
type SortField = 'name' | 'chg_1d' | 'chg_1w' | 'chg_1m' | 'chg_1y' | 'chg_5y' | 'from_52w_high';

const CATEGORIES: CategoryFilter[] = ['Sectoral', 'Broad Market', 'Thematic', 'Strategy', 'All'];

export const IndicesSectorsSection: React.FC<IndicesSectorsSectionProps> = ({ indices = [] }) => {
  const [category, setCategory] = useState<CategoryFilter>('Sectoral');
  const [relativeMode, setRelativeMode] = useState<boolean>(false);
  const [search, setSearch] = useState<string>('');
  const [sortField, setSortField] = useState<SortField>('chg_1d');
  const [sortDesc, setSortDesc] = useState<boolean>(true);

  const nifty50 = useMemo(
    () => indices.find((i) => i.name.trim().toLowerCase() === 'nifty 50'),
    [indices]
  );

  const getVal = (item: IndexPerformanceItem, field: keyof Pick<IndexPerformanceItem, 'chg_1d' | 'chg_1w' | 'chg_1m' | 'chg_1y' | 'chg_5y'>): number | null => {
    const raw = item[field];
    if (raw === null || raw === undefined) return null;
    if (!relativeMode || !nifty50 || item.name.trim().toLowerCase() === 'nifty 50') {
      return raw;
    }
    const base = nifty50[field];
    if (base === null || base === undefined) return raw;
    return Number((raw - base).toFixed(2));
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return indices
      .filter((item) => {
        if (category !== 'All' && item.category !== category) return false;
        if (q && !item.name.toLowerCase().includes(q)) return false;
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
  }, [indices, category, search, sortField, sortDesc, relativeMode, nifty50]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDesc(!sortDesc);
    } else {
      setSortField(field);
      setSortDesc(field !== 'name');
    }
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
            Official NSE EOD multi-timeframe returns across Daily, Weekly, Monthly, 1Y, and 5Y horizons.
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
              placeholder="Filter sector or index..."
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
            onClick={() => setCategory(cat)}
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

      {/* Multi-timeframe Table */}
      <div className="overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-zinc-50 dark:bg-zinc-900/80 border-b border-zinc-200 dark:border-zinc-800 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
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
              return (
                <tr
                  key={item.name}
                  className={`hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors ${
                    isNifty ? 'bg-teal-500/5' : ''
                  }`}
                >
                  <td className="py-2.5 px-4">
                    <div className="font-medium text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                      <span>{item.name}</span>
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
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
