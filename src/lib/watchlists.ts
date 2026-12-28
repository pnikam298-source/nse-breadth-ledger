import { useEffect, useState } from 'react';

export interface Watchlist {
  id: string;
  name: string;
  symbols: string[];
  createdAt: string;
}

const STORAGE_KEY = 'nse-bl-watchlists-v1';
const EVENT_NAME = 'nse-bl-watchlists-changed';

const DEFAULT_WATCHLISTS: Watchlist[] = [
  {
    id: 'default-swing',
    name: 'Swing Focus',
    symbols: [],
    createdAt: new Date().toISOString(),
  },
];

export function loadWatchlists(): Watchlist[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_WATCHLISTS;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
  } catch {
    // ignore malformed storage
  }
  return DEFAULT_WATCHLISTS;
}

function saveWatchlists(lists: Watchlist[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(lists));
  } catch {
    // ignore quota errors
  }
  window.dispatchEvent(new CustomEvent(EVENT_NAME));
}

export function createWatchlist(name: string): Watchlist {
  const clean = name.trim() || 'New Watchlist';
  const lists = loadWatchlists();
  const item: Watchlist = {
    id: `wl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: clean,
    symbols: [],
    createdAt: new Date().toISOString(),
  };
  saveWatchlists([...lists, item]);
  return item;
}

export function renameWatchlist(id: string, name: string): void {
  const clean = name.trim();
  if (!clean) return;
  const lists = loadWatchlists().map((w) => (w.id === id ? { ...w, name: clean } : w));
  saveWatchlists(lists);
}

export function deleteWatchlist(id: string): void {
  const lists = loadWatchlists().filter((w) => w.id !== id);
  saveWatchlists(lists.length > 0 ? lists : DEFAULT_WATCHLISTS);
}

export function toggleSymbolInWatchlist(watchlistId: string, symbol: string): boolean {
  const sym = symbol.trim().toUpperCase();
  if (!sym) return false;
  let added = false;
  const lists = loadWatchlists().map((w) => {
    if (w.id !== watchlistId) return w;
    const exists = w.symbols.includes(sym);
    if (exists) {
      added = false;
      return { ...w, symbols: w.symbols.filter((s) => s !== sym) };
    }
    added = true;
    return { ...w, symbols: [...w.symbols, sym] };
  });
  saveWatchlists(lists);
  return added;
}

export function removeSymbolFromWatchlist(watchlistId: string, symbol: string): void {
  const sym = symbol.trim().toUpperCase();
  const lists = loadWatchlists().map((w) =>
    w.id === watchlistId ? { ...w, symbols: w.symbols.filter((s) => s !== sym) } : w
  );
  saveWatchlists(lists);
}

export function addSymbolsToWatchlist(watchlistId: string, symbols: string[]): void {
  const clean = symbols.map((s) => s.trim().toUpperCase()).filter(Boolean);
  const lists = loadWatchlists().map((w) => {
    if (w.id !== watchlistId) return w;
    const merged = Array.from(new Set([...w.symbols, ...clean]));
    return { ...w, symbols: merged };
  });
  saveWatchlists(lists);
}

export function useWatchlists(): Watchlist[] {
  const [lists, setLists] = useState<Watchlist[]>(() => loadWatchlists());

  useEffect(() => {
    const sync = () => setLists(loadWatchlists());
    window.addEventListener(EVENT_NAME, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(EVENT_NAME, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  return lists;
}
