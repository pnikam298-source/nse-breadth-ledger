import React, { useEffect, useState } from 'react';
import {
  ExternalLink,
  FileText,
  TrendingUp,
  CheckCircle2,
  AlertTriangle,
  Info,
  Maximize2,
  X,
} from 'lucide-react';

export interface StockDocLink {
  title: string;
  url: string;
}

export interface StockFundamental {
  name: string;
  mode: 'consolidated' | 'standalone';
  updatedAt: string;
  about?: string;
  keyPoints?: string[];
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
    opProfit?: string[];
    opm: string[];
    netProfit: string[];
    eps: string[];
    salesYoY?: number | null;
    opProfitYoY?: number | null;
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
  pros?: string[];
  cons?: string[];
  docs?: StockDocLink[];
}

export interface FundamentalsPayload {
  updatedAt: string;
  symbols: Record<string, StockFundamental>;
}

let cachedPayload: FundamentalsPayload | null = null;
let inflightPromise: Promise<FundamentalsPayload | null> | null = null;

export async function loadFundamentals(): Promise<FundamentalsPayload | null> {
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

function parseNum(val?: string): number {
  if (!val) return 0;
  const n = Number(val.replace(/,/g, '').replace(/%/g, '').trim());
  return Number.isFinite(n) ? n : 0;
}

function splitKeyPoint(kp: string): { heading?: string; body: string } {
  const idx = kp.indexOf(' · ');
  if (idx > 0 && idx < 50) {
    return { heading: kp.slice(0, idx), body: kp.slice(idx + 3) };
  }
  return { body: kp };
}

interface MiniBarChartProps {
  title: string;
  periods: string[];
  values: string[];
  yoy?: number | null;
  prefix?: string;
  suffix?: string;
}

const MiniBarChart: React.FC<MiniBarChartProps> = ({
  title,
  periods,
  values,
  yoy,
  prefix = '',
  suffix = '',
}) => {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  useEffect(() => {
    setActiveIdx(null);
  }, [periods.join(','), values.join(',')]);

  const nums = values.map(parseNum);
  const maxAbs = Math.max(1, ...nums.map((n) => Math.abs(n)));
  const latestIdx = values.length - 1;
  const displayIdx = activeIdx !== null && activeIdx < values.length ? activeIdx : latestIdx;
  const displayPeriod = periods[displayIdx] || '';
  const displayVal = values[displayIdx] || '—';

  let displayYoY: number | null | undefined = displayIdx === latestIdx ? yoy : null;
  if (displayIdx !== latestIdx && displayIdx >= 4) {
    const cur = nums[displayIdx];
    const prev = nums[displayIdx - 4];
    if (prev !== 0 && !(prev < 0 && cur > 0)) {
      displayYoY = Math.round(((cur - prev) / Math.abs(prev)) * 1000) / 10;
    }
  }

  return (
    <div className="p-2 rounded-lg bg-zinc-50 dark:bg-zinc-900/80 border border-zinc-200/70 dark:border-zinc-800/80 flex flex-col justify-between">
      <div className="flex items-start justify-between gap-1 mb-1.5">
        <div className="text-[10px] font-semibold text-zinc-600 dark:text-zinc-300 leading-tight">
          {title}
        </div>
        <div className="text-right leading-tight">
          <div className="text-[10px] font-mono font-bold text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
            {displayPeriod ? `${displayPeriod}: ` : ''}
            {prefix}
            {displayVal}
            {suffix}
          </div>
          {displayYoY != null && (
            <div
              className={`text-[9px] font-mono font-bold ${
                displayYoY >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'
              }`}
            >
              {displayYoY >= 0 ? '+' : ''}
              {displayYoY.toFixed(1)}% YoY
            </div>
          )}
        </div>
      </div>

      {/* Interactive Bars */}
      <div className="h-11 flex items-end gap-1 pt-1">
        {nums.map((n, i) => {
          const pct = Math.max(8, Math.round((Math.abs(n) / maxAbs) * 100));
          const prevYear = i >= 4 ? nums[i - 4] : null;
          const isGrowing = n >= 0 && (prevYear === null || n >= prevYear);
          const colorCls =
            n < 0
              ? 'bg-rose-500/85'
              : isGrowing
              ? 'bg-emerald-500/85'
              : 'bg-amber-500/75';
          const isSelected = i === displayIdx;
          return (
            <button
              key={i}
              type="button"
              onClick={() => setActiveIdx(i)}
              onMouseEnter={() => setActiveIdx(i)}
              title={`${periods[i] || ''}: ${prefix}${values[i] || '—'}${suffix}`}
              className="flex-1 h-full flex items-end cursor-pointer focus:outline-none group"
            >
              <div
                style={{ height: `${pct}%` }}
                className={`w-full rounded-t-[2px] transition-all ${colorCls} ${
                  isSelected
                    ? 'ring-2 ring-teal-400 opacity-100'
                    : 'opacity-70 group-hover:opacity-100'
                }`}
              />
            </button>
          );
        })}
      </div>

      <div className="flex justify-between text-[8px] font-mono text-zinc-400 mt-0.5">
        <span>{periods[0] || ''}</span>
        <span className="text-[8px] text-zinc-400/80">click bar</span>
        <span>{periods[latestIdx] || ''}</span>
      </div>
    </div>
  );
};

interface ResearchDeckProps {
  symbol: string;
}

export const ResearchDeck: React.FC<ResearchDeckProps> = ({ symbol }) => {
  const [payload, setPayload] = useState<FundamentalsPayload | null>(cachedPayload);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    loadFundamentals().then((res) => {
      if (alive && res) setPayload(res);
    });
    return () => {
      alive = false;
    };
  }, []);

  // Close drawer with Escape without closing the Split Terminal underneath
  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [drawerOpen]);

  const item = payload?.symbols?.[symbol.toUpperCase()];
  const screenerUrl = `https://www.screener.in/company/${encodeURIComponent(symbol)}/consolidated/`;

  if (!item) {
    return (
      <div className="px-4 py-3 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/90 flex items-center justify-between text-xs text-zinc-500 shrink-0">
        <span>
          Fundamentals &amp; quarterly charts for <strong className="font-mono text-zinc-700 dark:text-zinc-200">{symbol}</strong> will populate in the next daily refresh.
        </span>
        <a
          href={screenerUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-teal-600 dark:text-teal-400 hover:underline font-semibold"
        >
          <span>Open on Screener.in</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>
    );
  }

  const { quarters, shareholding, pros = [], cons = [], docs = [], ratios, about, keyPoints = [] } = item;

  return (
    <>
      <div className="border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shrink-0 max-h-[265px] overflow-y-auto">
        <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-zinc-200 dark:divide-zinc-800">
          {/* Col 1: About, Key Points, Shareholding & Pros/Cons (4 cols) */}
          <div className="lg:col-span-4 p-3 space-y-2 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-zinc-800 dark:text-zinc-100 flex items-center gap-1.5 truncate">
                <TrendingUp className="w-3.5 h-3.5 text-teal-500 shrink-0" />
                <span className="truncate">About · {item.name}</span>
              </span>
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-teal-500/10 text-teal-600 dark:text-teal-400 hover:bg-teal-500/20 text-[10px] font-semibold transition-colors cursor-pointer shrink-0"
                title="Open full company profile drawer"
              >
                <Maximize2 className="w-2.5 h-2.5" />
                <span>Read Full Profile</span>
              </button>
            </div>

            {about && (
              <p className="text-[10.5px] text-zinc-600 dark:text-zinc-300 leading-relaxed line-clamp-3">
                {about}
              </p>
            )}

            {keyPoints.length > 0 && (
              <div className="space-y-1">
                {keyPoints.slice(0, 2).map((kp, idx) => (
                  <div key={`kp-${idx}`} className="flex items-start gap-1.5 text-[10px] text-zinc-600 dark:text-zinc-400 leading-snug">
                    <Info className="w-3 h-3 text-teal-500 shrink-0 mt-0.5" />
                    <span className="line-clamp-2">{kp}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Shareholding Strip */}
            {shareholding && (
              <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 text-[10px] font-mono text-zinc-500 dark:text-zinc-400 bg-zinc-50 dark:bg-zinc-900/70 px-2 py-1 rounded">
                <span className="font-sans font-semibold text-zinc-400">{shareholding.period}:</span>
                {shareholding.promoters && <span>Prom <strong className="text-zinc-800 dark:text-zinc-200">{shareholding.promoters}</strong></span>}
                {shareholding.fii && <span>FII <strong className="text-zinc-800 dark:text-zinc-200">{shareholding.fii}</strong></span>}
                {shareholding.dii && <span>DII <strong className="text-zinc-800 dark:text-zinc-200">{shareholding.dii}</strong></span>}
                {ratios.divYield && <span>Div <strong className="text-zinc-800 dark:text-zinc-200">{ratios.divYield}</strong></span>}
              </div>
            )}

            {/* Pros & Cons */}
            {(pros.length > 0 || cons.length > 0) && (
              <div className="space-y-1 pt-0.5">
                {pros.slice(0, 1).map((p, idx) => (
                  <div key={`p-${idx}`} className="flex items-start gap-1.5 text-[10px] text-emerald-700 dark:text-emerald-400 leading-snug">
                    <CheckCircle2 className="w-3 h-3 shrink-0 mt-0.5" />
                    <span className="line-clamp-2">{p}</span>
                  </div>
                ))}
                {cons.slice(0, 1).map((c, idx) => (
                  <div key={`c-${idx}`} className="flex items-start gap-1.5 text-[10px] text-amber-700 dark:text-amber-400 leading-snug">
                    <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                    <span className="line-clamp-2">{c}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Col 2: Results at a glance - 4 Interactive Mini Bar Charts (5 cols) */}
          <div className="lg:col-span-5 p-3">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-200">
                Results at a glance <span className="text-zinc-400 font-normal">· Quarterly ({quarters.periods.length}Q)</span>
              </span>
            </div>
            {quarters.periods.length > 0 ? (
              <div className="grid grid-cols-2 gap-2">
                <MiniBarChart
                  title="Revenue"
                  periods={quarters.periods}
                  values={quarters.sales}
                  yoy={quarters.salesYoY}
                  prefix="₹"
                  suffix=" Cr"
                />
                <MiniBarChart
                  title="Operating Profit"
                  periods={quarters.periods}
                  values={
                    quarters.opProfit ||
                    quarters.sales.map((s, i) => {
                      const opm = parseNum(quarters.opm?.[i]);
                      const rev = parseNum(s);
                      return rev && opm ? String(Math.round((rev * opm) / 100)) : '0';
                    })
                  }
                  yoy={quarters.opProfitYoY}
                  prefix="₹"
                  suffix=" Cr"
                />
                <MiniBarChart
                  title="Net Profit"
                  periods={quarters.periods}
                  values={quarters.netProfit}
                  yoy={quarters.profitYoY}
                  prefix="₹"
                  suffix=" Cr"
                />
                <MiniBarChart
                  title="EPS"
                  periods={quarters.periods}
                  values={quarters.eps}
                  yoy={quarters.epsYoY}
                  prefix="₹"
                />
              </div>
            ) : (
              <div className="text-xs text-zinc-400 py-6 text-center">Quarterly data unavailable</div>
            )}
          </div>

          {/* Col 3: Concalls & Filings (3 cols) */}
          <div className="lg:col-span-3 p-3 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-200 flex items-center gap-1">
                <FileText className="w-3.5 h-3.5 text-teal-500" />
                Concalls &amp; Filings
              </span>
              <span className="text-[9px] font-mono text-zinc-400">{item.updatedAt}</span>
            </div>

            {docs.length > 0 ? (
              <div className="space-y-1">
                {docs.slice(0, 5).map((doc, idx) => {
                  const isConcall = /concall|transcript|ppt|presentation|notes/i.test(doc.title);
                  const isAR = /annual report/i.test(doc.title);
                  return (
                    <a
                      key={idx}
                      href={doc.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-start gap-1.5 p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-900 transition-colors group"
                    >
                      <span
                        className={`px-1 py-0.5 rounded text-[8px] font-mono font-bold uppercase shrink-0 mt-0.5 ${
                          isConcall
                            ? 'bg-teal-500/15 text-teal-600 dark:text-teal-400'
                            : isAR
                            ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400'
                            : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-500'
                        }`}
                      >
                        {isConcall ? 'Call' : isAR ? 'AR' : 'News'}
                      </span>
                      <span className="text-[10px] text-zinc-600 dark:text-zinc-300 group-hover:text-teal-500 line-clamp-2 leading-snug">
                        {doc.title}
                      </span>
                    </a>
                  );
                })}
              </div>
            ) : (
              <div className="text-[10px] text-zinc-400 py-3">
                No recent concall/filing links cached.{' '}
                <a href={screenerUrl} target="_blank" rel="noopener noreferrer" className="text-teal-500 hover:underline">
                  Check Screener.in
                </a>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Full Profile Slide-Over Drawer (Screener.in style) */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-[1px]"
          onClick={() => setDrawerOpen(false)}
        >
          <aside
            aria-label={`${item.name} Full Profile`}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg h-full bg-white dark:bg-zinc-950 border-l border-zinc-200 dark:border-zinc-800 shadow-2xl flex flex-col overflow-hidden"
          >
            {/* Drawer Header */}
            <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-start justify-between gap-3 bg-zinc-50 dark:bg-zinc-900/90 shrink-0">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-bold text-zinc-900 dark:text-white truncate">
                    {item.name}
                  </h2>
                  <span className="px-1.5 py-0.5 rounded bg-teal-500/15 text-teal-600 dark:text-teal-400 font-mono text-[11px] font-bold">
                    {symbol}
                  </span>
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1 mt-1.5 text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                  {ratios.mktCap && <span>MCap <strong className="text-zinc-800 dark:text-zinc-200">{ratios.mktCap}</strong></span>}
                  {ratios.pe && <span>P/E <strong className="text-zinc-800 dark:text-zinc-200">{ratios.pe}</strong></span>}
                  {ratios.roe && <span>ROE <strong className="text-zinc-800 dark:text-zinc-200">{ratios.roe}</strong></span>}
                  {ratios.roce && <span>ROCE <strong className="text-zinc-800 dark:text-zinc-200">{ratios.roce}</strong></span>}
                  {ratios.bookValue && <span>BV <strong className="text-zinc-800 dark:text-zinc-200">{ratios.bookValue}</strong></span>}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={screenerUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:text-teal-500 transition-colors"
                >
                  <span>Screener.in</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="p-1.5 rounded-lg bg-zinc-200/80 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-rose-500/15 hover:text-rose-500 transition-colors cursor-pointer"
                  title="Close profile drawer (Esc)"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Drawer Scrollable Content */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
              {/* ABOUT */}
              <section className="space-y-1.5">
                <h3 className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  About
                </h3>
                <p className="text-zinc-700 dark:text-zinc-200 leading-relaxed text-[13px]">
                  {about || 'No company description available.'}
                </p>
              </section>

              {/* KEY POINTS */}
              {keyPoints.length > 0 && (
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                      Key Points
                    </h3>
                    <a
                      href={screenerUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] text-teal-600 dark:text-teal-400 hover:underline inline-flex items-center gap-1"
                    >
                      Read More on Screener <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                  <div className="space-y-3">
                    {keyPoints.map((kp, idx) => {
                      const { heading, body } = splitKeyPoint(kp);
                      return (
                        <div
                          key={idx}
                          className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200/70 dark:border-zinc-800/80 space-y-1"
                        >
                          {heading && (
                            <div className="font-bold text-zinc-900 dark:text-zinc-100 text-xs">
                              {heading}
                            </div>
                          )}
                          <p className="text-zinc-600 dark:text-zinc-300 leading-relaxed">
                            {body}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* SHAREHOLDING */}
              {shareholding && (
                <section className="space-y-1.5">
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Shareholding ({shareholding.period})
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono">
                    {shareholding.promoters && (
                      <div className="p-2 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200/60 dark:border-zinc-800">
                        <div className="text-[10px] text-zinc-400 font-sans">Promoters</div>
                        <div className="font-bold text-zinc-900 dark:text-white">{shareholding.promoters}</div>
                      </div>
                    )}
                    {shareholding.fii && (
                      <div className="p-2 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200/60 dark:border-zinc-800">
                        <div className="text-[10px] text-zinc-400 font-sans">FIIs</div>
                        <div className="font-bold text-zinc-900 dark:text-white">{shareholding.fii}</div>
                      </div>
                    )}
                    {shareholding.dii && (
                      <div className="p-2 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200/60 dark:border-zinc-800">
                        <div className="text-[10px] text-zinc-400 font-sans">DIIs</div>
                        <div className="font-bold text-zinc-900 dark:text-white">{shareholding.dii}</div>
                      </div>
                    )}
                    {shareholding.public && (
                      <div className="p-2 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200/60 dark:border-zinc-800">
                        <div className="text-[10px] text-zinc-400 font-sans">Public</div>
                        <div className="font-bold text-zinc-900 dark:text-white">{shareholding.public}</div>
                      </div>
                    )}
                  </div>
                </section>
              )}

              {/* PROS & CONS */}
              {(pros.length > 0 || cons.length > 0) && (
                <section className="space-y-2">
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Screener Highlights
                  </h3>
                  <div className="space-y-1.5">
                    {pros.map((p, idx) => (
                      <div key={`dp-${idx}`} className="flex items-start gap-2 text-emerald-700 dark:text-emerald-400 leading-relaxed">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{p}</span>
                      </div>
                    ))}
                    {cons.map((c, idx) => (
                      <div key={`dc-${idx}`} className="flex items-start gap-2 text-amber-700 dark:text-amber-400 leading-relaxed">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{c}</span>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* CONCALLS & FILINGS */}
              {docs.length > 0 && (
                <section className="space-y-2">
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Concalls, Annual Reports &amp; Filings
                  </h3>
                  <div className="space-y-1.5">
                    {docs.map((doc, idx) => (
                      <a
                        key={idx}
                        href={doc.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between gap-2 p-2 rounded-lg bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-zinc-200/60 dark:border-zinc-800 transition-colors"
                      >
                        <span className="text-zinc-700 dark:text-zinc-200 leading-snug">
                          {doc.title}
                        </span>
                        <ExternalLink className="w-3.5 h-3.5 text-teal-500 shrink-0" />
                      </a>
                    ))}
                  </div>
                </section>
              )}
            </div>
          </aside>
        </div>
      )}
    </>
  );
};
