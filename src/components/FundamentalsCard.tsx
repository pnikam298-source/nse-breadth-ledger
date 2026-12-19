import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, ExternalLink, TrendingUp } from 'lucide-react';

export interface StockFundamental {
  name: string;
  mode: 'consolidated' | 'standalone';
  updatedAt: string;
  ratios: {
    mktCap?: string;
    pe?: string;
    roce?: string;
    roe?: string;
    bookValue?: string;
    divYield?: string;
  };
  quarters: {
    periods: string[];
    sales: string[];
    opm: string[];
    netProfit: string[];
    eps: string[];
    salesYoY?: number | null;
    profitYoY?: number | null;
    epsYoY?: number | null;
  };
  shareholding?: {
    period: string;
    promoters?: string;
    fii?: string;
    dii?: string;
    public?: string;
  };
}

interface FundamentalsPayload {
  updatedAt: string;
  symbols: Record<string, StockFundamental>;
}

let cachedPayload: FundamentalsPayload | null = null;
let inflightPromise: Promise<FundamentalsPayload | null> | null = null;

async function loadFundamentals(): Promise<FundamentalsPayload | null> {
  if (cachedPayload) return cachedPayload;
  if (inflightPromise) return inflightPromise;
  inflightPromise = fetch('./data/fundamentals.json')
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      if (d && d.symbols) cachedPayload = d as FundamentalsPayload;
      return cachedPayload;
    })
    .catch(() => null);
  return inflightPromise;
}

function renderYoYBadge(label: string, val?: number | null) {
  if (val == null) return null;
  const pos = val >= 0;
  return (
    <span
      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-mono text-[10px] font-bold ${
        pos
          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
          : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
      }`}
    >
      {label} {pos ? '+' : ''}
      {val.toFixed(1)}% YoY
    </span>
  );
}

interface FundamentalsCardProps {
  symbol: string;
}

export const FundamentalsCard: React.FC<FundamentalsCardProps> = ({ symbol }) => {
  const [data, setData] = useState<FundamentalsPayload | null>(cachedPayload);
  const [expanded, setExpanded] = useState<boolean>(false);

  useEffect(() => {
    let alive = true;
    loadFundamentals().then((res) => {
      if (alive && res) setData(res);
    });
    return () => {
      alive = false;
    };
  }, []);

  const item = data?.symbols?.[symbol.toUpperCase()];
  const screenerUrl = `https://www.screener.in/company/${encodeURIComponent(symbol)}/consolidated/`;

  if (!item) {
    return (
      <div className="px-3 py-1.5 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/80 flex items-center justify-between text-[11px] text-zinc-500 shrink-0">
        <span>Fundamentals not yet cached for {symbol}</span>
        <a
          href={screenerUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-teal-600 dark:text-teal-400 hover:underline font-medium"
        >
          <span>View on Screener.in</span>
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>
    );
  }

  const { ratios, quarters, shareholding } = item;

  return (
    <div className="border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/95 shrink-0">
      {/* Compact Summary Strip */}
      <div className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
          <span className="inline-flex items-center gap-1 font-semibold text-zinc-700 dark:text-zinc-200">
            <TrendingUp className="w-3.5 h-3.5 text-teal-500" />
            <span className="truncate max-w-[160px]">{item.name}</span>
          </span>
          {ratios.mktCap && (
            <span className="text-zinc-500 dark:text-zinc-400 font-mono">
              MCap <strong className="text-zinc-800 dark:text-zinc-200">{ratios.mktCap}</strong>
            </span>
          )}
          {ratios.pe && (
            <span className="text-zinc-500 dark:text-zinc-400 font-mono">
              P/E <strong className="text-zinc-800 dark:text-zinc-200">{ratios.pe}</strong>
            </span>
          )}
          {ratios.roe && (
            <span className="text-zinc-500 dark:text-zinc-400 font-mono">
              ROE <strong className="text-zinc-800 dark:text-zinc-200">{ratios.roe}</strong>
            </span>
          )}
          {ratios.roce && (
            <span className="text-zinc-500 dark:text-zinc-400 font-mono">
              ROCE <strong className="text-zinc-800 dark:text-zinc-200">{ratios.roce}</strong>
            </span>
          )}
          {renderYoYBadge('Sales', quarters.salesYoY)}
          {renderYoYBadge('Profit', quarters.profitYoY)}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <a
            href={screenerUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] text-zinc-500 hover:text-teal-500 transition-colors"
            title="Open full page on Screener.in"
          >
            <span>Screener</span>
            <ExternalLink className="w-3 h-3" />
          </a>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-teal-500/10 text-teal-600 dark:text-teal-400 hover:bg-teal-500/20 transition-colors cursor-pointer"
          >
            <span>Quarterly Results ({quarters.periods.length}Q)</span>
            {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Expandable Quarterly Results + Shareholding Drawer */}
      {expanded && (
        <div className="px-3 pb-3 pt-1 border-t border-zinc-200/70 dark:border-zinc-800/80 space-y-2.5 max-h-[260px] overflow-y-auto">
          {quarters.periods.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-[11px] font-mono">
                <thead>
                  <tr className="text-zinc-500 border-b border-zinc-200 dark:border-zinc-800">
                    <th className="py-1 pr-3 text-left font-sans font-semibold">Quarter (₹ Cr)</th>
                    {quarters.periods.map((p) => (
                      <th key={p} className="py-1 px-2 text-right whitespace-nowrap">
                        {p}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/60 text-zinc-700 dark:text-zinc-300">
                  <tr>
                    <td className="py-1 pr-3 font-sans font-medium text-zinc-500">Sales</td>
                    {quarters.sales.map((v, i) => (
                      <td key={i} className="py-1 px-2 text-right tabular-nums">
                        {v || '—'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-1 pr-3 font-sans font-medium text-zinc-500">OPM %</td>
                    {quarters.opm.map((v, i) => (
                      <td key={i} className="py-1 px-2 text-right tabular-nums">
                        {v || '—'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-1 pr-3 font-sans font-medium text-zinc-500">Net Profit</td>
                    {quarters.netProfit.map((v, i) => (
                      <td key={i} className="py-1 px-2 text-right tabular-nums font-semibold text-zinc-900 dark:text-white">
                        {v || '—'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-1 pr-3 font-sans font-medium text-zinc-500">EPS (₹)</td>
                    {quarters.eps.map((v, i) => (
                      <td key={i} className="py-1 px-2 text-right tabular-nums">
                        {v || '—'}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          {/* Shareholding & Extra Ratios Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500 pt-1">
            {shareholding && (
              <div className="flex flex-wrap items-center gap-3 font-mono">
                <span className="font-sans font-semibold text-zinc-400">
                  Shareholding ({shareholding.period}):
                </span>
                {shareholding.promoters && <span>Promoters <strong className="text-zinc-700 dark:text-zinc-200">{shareholding.promoters}</strong></span>}
                {shareholding.fii && <span>FII <strong className="text-zinc-700 dark:text-zinc-200">{shareholding.fii}</strong></span>}
                {shareholding.dii && <span>DII <strong className="text-zinc-700 dark:text-zinc-200">{shareholding.dii}</strong></span>}
                {shareholding.public && <span>Public <strong className="text-zinc-700 dark:text-zinc-200">{shareholding.public}</strong></span>}
              </div>
            )}
            <span className="text-[10px] text-zinc-400 font-mono">
              Source: Screener.in ({item.mode}) · Updated {item.updatedAt}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
