import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bookmark, Check, Plus } from 'lucide-react';
import {
  createWatchlist,
  toggleSymbolInWatchlist,
  useWatchlists,
} from '@/lib/watchlists';

interface AddToWatchlistButtonProps {
  symbol: string;
  compact?: boolean;
  label?: string;
}

export const AddToWatchlistButton: React.FC<AddToWatchlistButtonProps> = ({
  symbol,
  compact = true,
  label,
}) => {
  const watchlists = useWatchlists();
  const [open, setOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const sym = symbol.trim().toUpperCase();

  const inAny = watchlists.some((w) => w.symbols.includes(sym));

  const updatePosition = () => {
    if (!btnRef.current) return;
    const rect = btnRef.current.getBoundingClientRect();
    const menuWidth = 224;
    const menuHeight = 250;
    const left = Math.max(8, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8));
    const spaceBelow = window.innerHeight - rect.bottom;
    const top =
      spaceBelow >= menuHeight || rect.top < menuHeight
        ? Math.min(rect.bottom + 6, window.innerHeight - 60)
        : Math.max(8, rect.top - menuHeight - 6);
    setCoords({ top, left });
  };

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        btnRef.current &&
        !btnRef.current.contains(target) &&
        menuRef.current &&
        !menuRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };
    const onScrollOrResize = () => setOpen(false);
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('scroll', onScrollOrResize, true);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('scroll', onScrollOrResize, true);
    };
  }, [open]);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const trimmed = newName.trim();
    if (!trimmed) return;
    const created = createWatchlist(trimmed);
    toggleSymbolInWatchlist(created.id, sym);
    setNewName('');
  };

  return (
    <div className="relative inline-block" onClick={(e) => e.stopPropagation()}>
      <button
        ref={btnRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          if (!open) updatePosition();
          setOpen((v) => !v);
        }}
        title={inAny ? `${sym} in watchlist (manage)` : `Add ${sym} to watchlist`}
        className={
          compact
            ? `inline-flex items-center justify-center p-1 rounded-md transition-colors cursor-pointer ${
                inAny
                  ? 'text-teal-500 bg-teal-500/15 hover:bg-teal-500/25'
                  : 'text-zinc-400 hover:text-teal-500 hover:bg-zinc-100 dark:hover:bg-zinc-800'
              }`
            : `inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                inAny
                  ? 'bg-teal-500/15 text-teal-600 dark:text-teal-400 border-teal-500/30 hover:bg-teal-500/25'
                  : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 border-zinc-200 dark:border-zinc-700 hover:border-teal-500/40'
              }`
        }
      >
        <Bookmark className={`w-3.5 h-3.5 ${inAny ? 'fill-current' : ''}`} />
        {!compact && <span>{label || (inAny ? 'Watchlisted' : 'Watchlist')}</span>}
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            style={{ top: coords.top, left: coords.left }}
            className="fixed w-56 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 shadow-xl z-[9999] p-2 space-y-1.5 text-left"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-zinc-400 flex items-center justify-between">
              <span>Add {sym} to</span>
            </div>

            <div className="max-h-44 overflow-y-auto space-y-0.5">
              {watchlists.map((wl) => {
                const checked = wl.symbols.includes(sym);
                return (
                  <button
                    key={wl.id}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleSymbolInWatchlist(wl.id, sym);
                    }}
                    className={`w-full px-2 py-1.5 rounded-lg text-xs flex items-center justify-between transition-colors cursor-pointer ${
                      checked
                        ? 'bg-teal-500/15 text-teal-600 dark:text-teal-300 font-semibold'
                        : 'text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                    }`}
                  >
                    <span className="truncate">{wl.name}</span>
                    <span className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[10px] font-mono text-zinc-400">{wl.symbols.length}</span>
                      {checked && <Check className="w-3.5 h-3.5 text-teal-500" />}
                    </span>
                  </button>
                );
              })}
            </div>

            <form
              onSubmit={handleCreate}
              className="pt-1.5 border-t border-zinc-200 dark:border-zinc-800 flex gap-1"
            >
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="New watchlist..."
                className="flex-1 min-w-0 px-2 py-1 rounded-lg text-xs bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-teal-500"
              />
              <button
                type="submit"
                className="px-2 py-1 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold inline-flex items-center cursor-pointer"
                title="Create watchlist and add stock"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>,
          document.body
        )}
    </div>
  );
};
