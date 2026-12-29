export interface TodayBreadth {
  upN: number;
  dnN: number;
  hiN: number;
  loN: number;
  h1m: number;
  l1m: number;
  h3m: number;
  l3m: number;
  h6m: number;
  l6m: number;
  g25: number;
  l25: number;
  g50: number;
  l50: number;
  u4?: number;
  d4?: number;
  n: number;
  m50: number;
  m5: number;
}

export interface NiftyStats {
  chg: number;
  vs50: number;
  fromHigh: number;
}

export interface IndexChanges {
  nifty?: number;
  midcap?: number;
  smallcap?: number;
  vix?: number;
}

export interface ClusterItem {
  industry: string;
  n: number;
  h1: number;
  h3: number;
  h6: number;
  names: string[];
  all: [string, number][];
}

export interface MomoGroup {
  industry: string;
  stocks: [string, string, (number | null)[]][];
}

export interface MomoData {
  lb: number[];
  th: number[];
  groups: MomoGroup[];
}

export interface SeriesPoint {
  d: string;
  n: number;
  m50: number;
  h1m: number;
  l1m: number;
  h3m: number;
  l3m: number;
  h6m: number;
  l6m: number;
  g25: number;
  l25: number;
}

export interface RsData {
  asOf: string;
  n: number;
  tot: Record<string, number>;
  rows: [string, number, string][];
}

export interface RotationSector {
  industry: string;
  n: number;
  avg_rs: number;
  quadrant: 'Leading' | 'Weakening' | 'Lagging' | 'Improving';
  g5: number;
  g20: number;
  g60: number;
  h3_share: number;
  above_50_pct?: number;
  nifty_index?: {
    name: string;
    chg_1d: number;
    chg_1w: number | null;
    chg_1m: number | null;
  } | null;
  leaders: string[];
}

export interface VolumeSurgeItem {
  symbol: string;
  close: number;
  prev_close: number;
  pct_chg_1d: number;
  volume: number;
  vol_30d: number;
  rvol_1d: number;
  value_cr: number;
  rs: number;
  industry: string;
}

export interface IndexPerformanceItem {
  name: string;
  category: 'Broad Market' | 'Sectoral' | 'Thematic' | 'Strategy';
  close: number;
  chg_1d: number;
  chg_1w: number | null;
  chg_1m: number | null;
  chg_3m?: number | null;
  chg_6m?: number | null;
  chg_1y: number | null;
  chg_5y: number | null;
  from_52w_high: number;
  pe: number | null;
  pb: number | null;
  rotation?: 'Leading' | 'Emerging' | 'Cooling' | 'Lagging';
}

export interface StockPerfItem {
  symbol: string;
  close: number;
  chg_1d: number;
  chg_1w: number | null;
  chg_1m: number | null;
  chg_1y: number | null;
  from_52w_high: number;
  rs: number;
  industry: string;
}

export interface BasingLeaderItem {
  symbol: string;
  close: number;
  pct_chg_1d: number;
  chg_1w: number | null;
  chg_1m: number | null;
  chg_3m: number | null;
  chg_1y: number | null;
  rs: number;
  from_52w_high: number;
  tightness_15d: number;
  pct_ema50: number;
  vol_30d: number;
  vol_dryup: number;
  industry: string;
}

export interface StrongThemeStock {
  symbol: string;
  close: number;
  chg_1d: number;
  chg_1w: number | null;
  chg_1m: number | null;
  from_26w_high: number;
  above_50: boolean;
  rs: number;
}

export interface StrongThemeItem {
  group: string;
  n: number;
  total_groups: number;
  verdict: 'Strong' | 'Improving' | 'Mixed' | 'Weakening' | 'Lagging';
  rank_prev5: number;
  rank_now: number;
  above_50_pct: number;
  above_50_pts: number;
  near_26w_pct: number;
  near_26w_pts: number;
  median_rs: number;
  steam_check: 'Building' | 'Holding' | 'Fading';
  leaders: string[];
  stocks?: StrongThemeStock[];
}

export interface MarketMoodData {
  date?: string;
  index_breadth?: {
    up: number;
    down: number;
    unchanged?: number;
    up_pct: number;
    reading: string;
    equity_indices: number;
  };
  stock_breadth?: {
    up: number;
    down: number;
    unchanged?: number;
    up_pct: number;
    reading: string;
    stocks: number;
  };
  india_vix?: {
    level: number;
    change_1d_pct: number;
    vs_1w_ago?: {
      change_pct: number;
      direction: string;
    };
  };
}

export interface ClosingBellData {
  date?: string;
  time?: string;
  hook?: {
    name: string;
    last: number;
    change: number;
    percChange: number;
    dayRange?: number;
    closedNear?: string;
    turn?: {
      direction: string;
      turnPoints?: number;
    };
  };
  scoreboard?: Array<{
    name: string;
    last: number;
    change: number;
    percChange: number;
  }>;
}

export interface RecentIpoItem {
  symbol: string;
  name: string;
  listing_date: string;
  series: string;
  close: number;
  chg_1d: number | null;
  chg_1w: number | null;
  chg_1m: number | null;
  chg_3m: number | null;
  chg_1y: number | null;
  from_listing_pct: number | null;
  from_52w_high: number | null;
  rs: number | null;
  above_50_dma: boolean | null;
  pct_ema50: number | null;
  vol_30d: number;
  industry: string;
}

export interface RootData {
  asOf: string;
  final: boolean;
  shut: boolean;
  delayed?: boolean;
  lastStored: string;
  universe: number;
  today: TodayBreadth;
  nifty: NiftyStats;
  indexChg: IndexChanges;
  recentDays: Array<TodayBreadth & { date: string }>;
  series: SeriesPoint[];
  momo: MomoData;
  near: [string, number, number, string][];
  clusters: ClusterItem[];
  rs?: RsData;
  rotation?: RotationSector[];
  volume_surge?: VolumeSurgeItem[];
  indices?: IndexPerformanceItem[];
  sector_stocks?: Record<string, StockPerfItem[]>;
  basing_leaders?: BasingLeaderItem[];
  strong_themes?: StrongThemeItem[];
  recent_ipos?: RecentIpoItem[];
  market_mood?: MarketMoodData | null;
  closing_bell?: ClosingBellData | null;
}
