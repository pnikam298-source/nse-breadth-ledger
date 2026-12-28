import React, { useMemo, useState } from 'react';
import { RootData } from '@/types/data';
import {
  Bookmark,
  Check,
  Copy,
  Download,
  ExternalLink,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  addSymbolsToWatchlist,
  createWatchlist,
  deleteWatchlist,
  removeSymbolFromWatchlist,
  renameWatchlist,
  useWatchlists,
} from '@/lib/watchlists';
import { openStockChart } from '@/lib/chartEvents';

interface WatchlistViewProps {
  data: RootData;
}

interface StockLookup {
  close?: number;
  chg1d?: number | null;
  dist52?: number | null;
  rs?: number | null;
  industry?: string;
}

export const WatchlistView: React.FC<WatchlistViewProps> = ({ data }) => {
  const watchlists = useWatchlists();
  const [activeId, setActiveId] = useState<string>(() => watchlists[0]?.id || 'default-swing');
  const [newListName, setNewListName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [addSymbolInput, setAddSymbolInput] = useState('');
  const [copiedMode, setCopiedMode] = useState<'tv' | 'plain' | null>(null);

  const activeList = useMemo(
    () => watchlists.find((w) => w.id === activeId) || watchlists[0],
    [watchlists, activeId]
  );

  // Build unified lookup across all RootData collections
  const { lookupMap, allKnownSymbols } = useMemo(() => {
    const map = new Map<string, StockLookup>();
    const upsert = (sym: string, patch: StockLookup) => {
      const k = sym.toUpperCase();
      const prev = map.get(k) || {};
      map.set(k, {
        close: patch.close ?? prev.close,
        chg1d: patch.chg1d !== undefined ? patch.chg1d : prev.chg1d,
        dist52: patch.dist52 !== undefined ? patch.dist52 : prev.dist52,
        rs: patch.rs !== undefined ? patch.rs : prev.rs,
        industry: patch.industry || prev.industry,
      });
    };

    (data.rs?.rows || []).forEach(([sym, rs, ind]) => {
      upsert(sym, { rs, industry: ind });
    });
    (data.near || []).forEach(([sym, , dist52, ind]) => {
      upsert(sym, { dist52, industry: ind });
    });
    (data.volume_surge || []).forEach((s) => {
      upsert(s.symbol, { close: s.close, chg1d: s.pct_chg_1d, rs: s.rs, industry: s.industry });
    });
    (data.basing_leaders || []).forEach((s) => {
      upsert(s.symbol, {
        close: s.close,
        chg1d: s.pct_chg_1d,
        dist52: s.from_52w_high,
        rs: s.rs,
        industry: s.industry,
      });
    });
    Object.values(data.sector_stocks || {}).forEach((arr) => {
      arr.forEach((s) => {
        upsert(s.symbol, {
          close: s.close,
          chg1d: s.chg_1d,
          dist52: s.from_52w_high,
          rs: s.rs,
          industry: s.industry,
        });
      });
    });
    (data.recent_ipos || []).forEach((s) => {
      upsert(s.symbol, {
        close: s.close,
        chg1d: s.chg_1d,
        dist52: s.from_52w_high,
        rs: s.rs,
        industry: s.industry,
      });
    });

    return {
      lookupMap: map,
      allKnownSymbols: Array.from(map.keys()).sort(),
    };
  }, [data]);

  const suggestions = useMemo(() => {
    const q = addSymbolInput.trim().toUpperCase();
    if (!q) return [];
    return allKnownSymbols.filter((s) => s.includes(q)).slice(0, 8);
  }, [addSymbolInput, allKnownSymbols]);

  const rows = useMemo(() => {
    if (!activeList) return [];
    return activeList.symbols.map((sym) => ({
      symbol: sym,
      ...(lookupMap.get(sym) || {}),
    }));
  }, [activeList, lookupMap]);

  const chartContext = useMemo(
    () => ({
      title: activeList ? `${activeList.name} (${rows.length})` : 'Watchlist',
      symbols: rows.map((r) => r.symbol),
    }),
    [activeList, rows]
  );

  const handleCreateList = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newListName.trim()) return;
    const created = createWatchlist(newListName);
    setActiveId(created.id);
    setNewListName('');
  };

  const handleAddSymbols = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeList || !addSymbolInput.trim()) return;
    const parts = addSymbolInput
      .split(/[\s,;]+/)
      .map((s) => s.replace(/^NSE:/i, '').trim().toUpperCase())
      .filter(Boolean);
    if (parts.length) {
      addSymbolsToWatchlist(activeList.id, parts);
    }
    setAddSymbolInput('');
  };

  const handleCopy = (mode: 'tv' | 'plain') => {
    if (!rows.length) return;
    const txt =
      mode === 'tv'
        ? rows.map((r) => `NSE:${r.symbol}`).join(',')
        : rows.map((r) => r.symbol).join(',');
    navigator.clipboard.writeText(txt);
    setCopiedMode(mode);
    setTimeout(() => setCopiedMode(null), 2000);
  };

  const handleDownload = () => {
    if (!rows.length || !activeList) return;
    const txt = rows.map((r) => `NSE:${r.symbol}`).join('\n');
    const blob = new Blob([txt], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeList.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_watchlist.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Watchlist Selector & Manager */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 p-6 rounded-2xl bg-gradient-to-br from-teal-500/10 via-white to-white dark:from-teal-950/30 dark:via-zinc-900/60 dark:to-zinc-950 border border-teal-500/20 dark:border-teal-800/30 shadow-sm space-y-4">
          <div>
            <div className="flex items-center gap-2 text-teal-600 dark:text-teal-400 font-bold text-sm">
              <Bookmark className="w-4 h-4 fill-current" />
              <span>Custom Watchlists</span>
            </div>
            <p className="mt-1.5 text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Collect stocks from any scanner tab or chart rail into separate watchlists, then copy in one click for
              TradingView or your broker.
            </p>
          </div>

          <form onSubmit={handleCreateList} className="flex gap-2">
            <input
              type="text"
              value={newListName}
              onChange={(e) => setNewListName(e.target.value)}
              placeholder="New watchlist name (e.g. VCP Breakouts)..."
              className="flex-1 px-3 py-1.5 rounded-xl text-xs bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-teal-500"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold bg-teal-600 hover:bg-teal-700 text-white transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create</span>
            </button>
          </form>
        </div>

        {/* Watchlist Pills & Export Actions */}
        <div className="lg:col-span-7 p-5 rounded-2xl bg-white dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 shadow-sm flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            {watchlists.map((wl) => {
              const isActive = wl.id === activeList?.id;
              return (
                <div
                  key={wl.id}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                    isActive
                      ? 'bg-teal-600 text-white border-teal-600'
                      : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 border-zinc-200 dark:border-zinc-700 hover:border-teal-500/40'
                  }`}
                >
                  {renamingId === wl.id ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        renameWatchlist(wl.id, renameText);
                        setRenamingId(null);
                      }}
                      className="flex items-center gap-1"
                    >
                      <input
                        autoFocus
                        type="text"
                        value={renameText}
                        onChange={(e) => setRenameText(e.target.value)}
                        onBlur={() => {
                          renameWatchlist(wl.id, renameText);
                          setRenamingId(null);
                        }}
                        className="w-28 px-1.5 py-0.5 rounded bg-white text-zinc-900 text-xs"
                      />
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setActiveId(wl.id)}
                      className="inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>{wl.name}</span>
                      <span
                        className={`px-1.5 py-0.2 rounded-md text-[10px] font-mono ${
                          isActive ? 'bg-white/20 text-white' : 'bg-zinc-200 dark:bg-zinc-700 text-zinc-500 dark:text-zinc-300'
                        }`}
                      >
                        {wl.symbols.length}
                      </span>
                    </button>
                  )}

                  {isActive && renamingId !== wl.id && (
                    <span className="inline-flex items-center gap-0.5 ml-1">
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingId(wl.id);
                          setRenameText(wl.name);
                        }}
                        title="Rename watchlist"
                        className="p-0.5 rounded hover:bg-white/20 cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      {watchlists.length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            deleteWatchlist(wl.id);
                            const remaining = watchlists.filter((w) => w.id !== wl.id);
                            if (remaining[0]) setActiveId(remaining[0].id);
                          }}
                          title="Delete watchlist"
                          className="p-0.5 rounded hover:bg-rose-500/40 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-zinc-100 dark:border-zinc-800">
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => handleCopy('tv')}
                disabled={rows.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-teal-600 hover:bg-teal-700 disabled:opacity-40 text-white transition-colors cursor-pointer"
              >
                {copiedMode === 'tv' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedMode === 'tv' ? `Copied ${rows.length} (NSE:)` : 'Copy for TradingView'}</span>
              </button>
              <button
                onClick={() => handleCopy('plain')}
                disabled={rows.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 disabled:opacity-40 text-zinc-700 dark:text-zinc-200 transition-colors cursor-pointer"
              >
                {copiedMode === 'plain' ? <Check className="w-3.5 h-3.5 text-teal-500" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedMode === 'plain' ? 'Copied Symbols' : 'Copy Symbols Only'}</span>
              </button>
              <button
                onClick={handleDownload}
                disabled={rows.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 disabled:opacity-40 text-zinc-700 dark:text-zinc-200 transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>.txt</span>
              </button>
            </div>

            {/* Quick Add Symbol Input */}
            <form onSubmit={handleAddSymbols} className="relative flex items-center gap-1.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-2" />
                <input
                  type="text"
                  value={addSymbolInput}
                  onChange={(e) => setAddSymbolInput(e.target.value)}
                  placeholder="Quick add symbol (e.g. BEL)..."
                  className="w-52 pl-8 pr-2.5 py-1.5 rounded-xl text-xs bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-teal-500"
                />
                {suggestions.length > 0 && (
                  <div className="absolute left-0 right-0 mt-1 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 shadow-lg z-30 py-1 max-h-44 overflow-y-auto">
                    {suggestions.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => {
                          if (activeList) addSymbolsToWatchlist(activeList.id, [s]);
                          setAddSymbolInput('');
                        }}
                        className="w-full px-3 py-1.5 text-left text-xs font-mono hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-between cursor-pointer"
                      >
                        <span className="font-bold">{s}</span>
                        <span className="text-[10px] text-teal-500">+ Add</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <button
                type="submit"
                className="px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 cursor-pointer"
              >
                Add
              </button>
            </form>
          </div>
        </div>
      </div>

      {/* Watchlist Table */}
      <div className="rounded-2xl bg-white dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-zinc-800 text-[11px] uppercase tracking-wider text-zinc-500 bg-zinc-50/70 dark:bg-zinc-900/80">
                <th className="py-3 px-4 font-semibold">Symbol</th>
                <th className="py-3 px-3 font-semibold text-right">Close (₹)</th>
                <th className="py-3 px-3 font-semibold text-right">1D %</th>
                <th className="py-3 px-3 font-semibold text-right">vs 52W High</th>
                <th className="py-3 px-3 font-semibold text-right">RS</th>
                <th className="py-3 px-3 font-semibold">Industry</th>
                <th className="py-3 px-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70 text-xs">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-zinc-500">
                    This watchlist is empty. Click the bookmark icon on any stock in any tab or inside Charts to add
                    stocks here.
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr
                    key={r.symbol}
                    onClick={() => openStockChart(r.symbol, chartContext)}
                    className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors cursor-pointer"
                  >
                    <td className="py-2.5 px-4 font-mono font-bold text-zinc-900 dark:text-white hover:text-teal-500">
                      {r.symbol}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                      {r.close != null ? `₹${r.close.toLocaleString('en-IN', { maximumFractionDigits: 2 })}` : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold">
                      {r.chg1d != null ? (
                        <span className={r.chg1d >= 0 ? 'text-teal-500' : 'text-clay-500'}>
                          {r.chg1d >= 0 ? `+${r.chg1d.toFixed(2)}%` : `${r.chg1d.toFixed(2)}%`}
                        </span>
                      ) : (
                        <span className="text-zinc-500">—</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-zinc-500">
                      {r.dist52 != null ? `${r.dist52.toFixed(1)}%` : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      {r.rs != null ? (
                        <span
                          className={`px-2 py-0.5 rounded-md font-mono font-bold text-[11px] ${
                            r.rs >= 80
                              ? 'bg-teal-500/15 text-teal-600 dark:text-teal-400'
                              : r.rs >= 60
                              ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                              : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-500'
                          }`}
                        >
                          {r.rs}
                        </span>
                      ) : (
                        <span className="text-zinc-500">—</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-zinc-500 dark:text-zinc-400 truncate max-w-[180px]">
                      {r.industry || '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <div className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                        <a
                          href={`https://in.tradingview.com/chart/?symbol=NSE:${encodeURIComponent(r.symbol)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-teal-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                          title="Open in TradingView"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => activeList && removeSymbolFromWatchlist(activeList.id, r.symbol)}
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                          title={`Remove ${r.symbol}`}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
