"""
NSE Official Indices Engine:
- Categorizes all 153+ official Nifty indices (Broad Market, Sectoral, Thematic, Strategy)
- Backfills 5 years of historical index closes into indices_history.parquet
- Appends daily ind_close_all CSVs and computes 1D, 1W, 1M, 1Y, 5Y returns & 52W High distance
"""
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import date, datetime, timedelta
import io
import logging
from pathlib import Path
from typing import Dict, List, Any, Optional
import pandas as pd
import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

from pipeline.config import PARQUET_INDICES_HISTORY, RAW_INDICES_DIR, BROWSER_HEADERS

logger = logging.getLogger("NSE_Breadth_Ledger")

BROAD_EXACT = {
    "nifty 50", "nifty next 50", "nifty 100", "nifty 200", "nifty 500",
    "nifty midcap 50", "nifty midcap 100", "nifty midcap 150", "nifty midcap select",
    "nifty smallcap 50", "nifty smallcap 100", "nifty smallcap 250", "nifty smallcap 500",
    "nifty largemidcap 250", "nifty midsmallcap 400", "nifty microcap 250",
    "nifty total market", "nifty 1000", "nifty next 100", "india vix", "nifty sme emerge",
}

SECTORAL_KEYWORDS = [
    "nifty auto", "nifty bank", "nifty financial services", "nifty fmcg", "nifty it",
    "nifty media", "nifty metal", "nifty pharma", "nifty healthcare", "nifty psu bank",
    "nifty private bank", "nifty realty", "nifty oil & gas", "nifty consumer durables",
    "nifty chemicals", "nifty cement", "nifty construction", "nifty power",
    "nifty insurance", "nifty nbfc", "nifty capital markets", "nifty retail",
    "nifty telecommunications", "nifty hospitals", "nifty housing finance",
    "nifty consumer services", "nifty capital goods", "nifty small finance banks",
    "nifty midsmall financial", "nifty midsmall healthcare", "nifty midsmall it",
    "nifty500 healthcare", "nifty reits & realty",
]

STRATEGY_KEYWORDS = [
    "quality", "momentum", "alpha", "low volatility", "low-volatility", "value",
    "high beta", "equal weight", "equal-cap", "dividend", "shariah", "esg",
    "ahimsa", "liquid 15", "inverse", "leverage", "multifactor", "mqvlv",
    "top 10", "top 15", "top 20", "growth 50", "growth sectors", "fpi 150",
    "corporate group", "select 5", "50:25:25", "50:30:20", "50:50", "90:10",
]


def categorize_index(name: str) -> str:
    """Classifies an official NSE index name into Broad Market, Sectoral, Thematic, or Strategy."""
    low = name.strip().lower()
    if low in BROAD_EXACT:
        return "Broad Market"
    if any(k in low for k in STRATEGY_KEYWORDS):
        return "Strategy"
    if any(k in low for k in SECTORAL_KEYWORDS):
        return "Sectoral"
    return "Thematic"


def parse_ind_close_bytes(raw_bytes: bytes, fallback_date: Optional[str] = None) -> pd.DataFrame:
    """Parses a single NSE ind_close_all_*.csv file into a normalized DataFrame."""
    df = pd.read_csv(io.BytesIO(raw_bytes))
    df.columns = [c.strip() for c in df.columns]
    if "Index Name" not in df.columns or "Closing Index Value" not in df.columns:
        return pd.DataFrame()

    df["index_name"] = df["Index Name"].astype(str).str.strip()
    if "Index Date" in df.columns:
        parsed_dt = pd.to_datetime(df["Index Date"], format="%d-%m-%Y", errors="coerce")
        df["date"] = parsed_dt.dt.strftime("%Y-%m-%d")
        if fallback_date:
            df["date"] = df["date"].fillna(fallback_date)
    else:
        df["date"] = fallback_date

    df["close"] = pd.to_numeric(df["Closing Index Value"], errors="coerce")
    df["chg_1d"] = pd.to_numeric(df.get("Change(%)", 0.0), errors="coerce").fillna(0.0)
    df["pe"] = pd.to_numeric(df.get("P/E", None), errors="coerce")
    df["pb"] = pd.to_numeric(df.get("P/B", None), errors="coerce")

    out = df[["date", "index_name", "close", "chg_1d", "pe", "pb"]].dropna(subset=["date", "index_name", "close"])
    return out


def _download_one_day(session: requests.Session, dt: date) -> Optional[pd.DataFrame]:
    d_str = dt.strftime("%d%m%Y")
    local_path = RAW_INDICES_DIR / str(dt.year) / f"ind_close_all_{d_str}.csv"
    if local_path.exists():
        try:
            return parse_ind_close_bytes(local_path.read_bytes(), dt.strftime("%Y-%m-%d"))
        except Exception:
            pass

    url = f"https://nsearchives.nseindia.com/content/indices/ind_close_all_{d_str}.csv"
    try:
        r = session.get(url, timeout=12)
        if r.status_code == 200 and len(r.content) > 500:
            return parse_ind_close_bytes(r.content, dt.strftime("%Y-%m-%d"))
    except Exception:
        pass
    return None


def backfill_indices_history(years: int = 5, end_date: Optional[date] = None) -> pd.DataFrame:
    """
    Backfills ~5 years of official NSE daily index closes into PARQUET_INDICES_HISTORY.
    Uses concurrent HTTP requests to fetch ~1,250 trading days in ~30 seconds.
    """
    target_end = end_date or date.today()
    start_dt = target_end - timedelta(days=years * 365 + 20)

    weekdays = []
    curr = start_dt
    while curr <= target_end:
        if curr.weekday() < 5:
            weekdays.append(curr)
        curr += timedelta(days=1)

    existing_dates = set()
    existing_df = pd.DataFrame()
    if PARQUET_INDICES_HISTORY.exists():
        existing_df = pd.read_parquet(PARQUET_INDICES_HISTORY)
        existing_dates = set(existing_df["date"].unique())

    missing_days = [d for d in weekdays if d.strftime("%Y-%m-%d") not in existing_dates]
    logger.info(f"Indices backfill: {len(missing_days)} weekdays to check ({len(existing_dates)} already cached)...")

    if missing_days:
        s = requests.Session()
        retries = Retry(total=2, backoff_factor=0.5, status_forcelist=[429, 500, 502, 503, 504])
        s.mount("https://", HTTPAdapter(max_retries=retries, pool_connections=16, pool_maxsize=16))
        s.headers.update(BROWSER_HEADERS)

        dfs = [existing_df] if not existing_df.empty else []
        done = 0
        with ThreadPoolExecutor(max_workers=4) as pool:
            futures = {pool.submit(_download_one_day, s, d): d for d in missing_days}
            for fut in as_completed(futures):
                done += 1
                res = fut.result()
                if res is not None and not res.empty:
                    dfs.append(res)
                if done % 200 == 0:
                    logger.info(f"Indices backfill progress: {done}/{len(missing_days)} weekdays checked...")

        combined = pd.concat(dfs, ignore_index=True) if dfs else pd.DataFrame()
    else:
        combined = existing_df

    if not combined.empty:
        combined = (
            combined.sort_values(["date", "index_name"])
            .drop_duplicates(subset=["date", "index_name"], keep="last")
            .reset_index(drop=True)
        )
        PARQUET_INDICES_HISTORY.parent.mkdir(parents=True, exist_ok=True)
        combined.to_parquet(PARQUET_INDICES_HISTORY, index=False)
        logger.info(
            f"Saved indices_history.parquet: {len(combined)} rows across {combined['date'].nunique()} sessions."
        )
    return combined


def update_indices_history(dt_str: str, csv_path: Optional[Path] = None) -> None:
    """Appends a single session's ind_close_all CSV into PARQUET_INDICES_HISTORY."""
    dt_obj = datetime.strptime(dt_str, "%Y-%m-%d").date()
    if csv_path is None:
        d_str = dt_obj.strftime("%d%m%Y")
        csv_path = RAW_INDICES_DIR / str(dt_obj.year) / f"ind_close_all_{d_str}.csv"

    if not csv_path.exists():
        return

    day_df = parse_ind_close_bytes(csv_path.read_bytes(), dt_str)
    if day_df.empty:
        return

    if PARQUET_INDICES_HISTORY.exists():
        hist = pd.read_parquet(PARQUET_INDICES_HISTORY)
        hist = pd.concat([hist, day_df], ignore_index=True)
    else:
        hist = day_df

    hist = (
        hist.sort_values(["date", "index_name"])
        .drop_duplicates(subset=["date", "index_name"], keep="last")
        .reset_index(drop=True)
    )
    PARQUET_INDICES_HISTORY.parent.mkdir(parents=True, exist_ok=True)
    hist.to_parquet(PARQUET_INDICES_HISTORY, index=False)


def build_indices_payload(latest_date: str) -> List[Dict[str, Any]]:
    """
    Computes Daily (1D), Weekly (1W), Monthly (1M), 1Y, and 5Y returns plus 52W High
    distance for all official NSE indices present on latest_date.
    """
    if not PARQUET_INDICES_HISTORY.exists():
        return []

    df = pd.read_parquet(PARQUET_INDICES_HISTORY)
    df = df[df["date"] <= latest_date].copy()
    if df.empty:
        return []

    # Ensure latest_date is in the history; if not, fall back to latest date available in indices
    all_dates = sorted(df["date"].unique())
    target_date = latest_date if latest_date in all_dates else all_dates[-1]
    target_dt = datetime.strptime(target_date, "%Y-%m-%d").date()

    # Find anchor dates <= target - delta (closest prior trading session)
    def find_anchor(days_back: int) -> Optional[str]:
        cutoff = (target_dt - timedelta(days=days_back)).strftime("%Y-%m-%d")
        prior = [d for d in all_dates if d <= cutoff]
        return prior[-1] if prior else None

    d_1w = find_anchor(7)
    d_1m = find_anchor(30)
    d_3m = find_anchor(90)
    d_6m = find_anchor(180)
    d_1y = find_anchor(365)
    d_5y = find_anchor(5 * 365)

    # 52-week window for 52W High
    cutoff_52w = (target_dt - timedelta(days=365)).strftime("%Y-%m-%d")
    highs_52w = (
        df[df["date"] >= cutoff_52w]
        .groupby("index_name")["close"]
        .max()
        .to_dict()
    )

    # Pivot close prices by anchor dates for O(1) lookup
    anchor_dates = [d for d in [d_1w, d_1m, d_3m, d_6m, d_1y, d_5y] if d is not None]
    anchor_df = df[df["date"].isin(anchor_dates)]
    close_map: Dict[str, Dict[str, float]] = {}
    for _, r in anchor_df.iterrows():
        close_map.setdefault(r["date"], {})[r["index_name"]] = float(r["close"])

    latest_rows = df[df["date"] == target_date].copy()

    def pct_ret(curr: float, anchor_d: Optional[str], idx_name: str) -> Optional[float]:
        if not anchor_d:
            return None
        prev = close_map.get(anchor_d, {}).get(idx_name)
        if prev and prev > 0:
            return round(((curr - prev) / prev) * 100.0, 2)
        return None

    # Benchmark Nifty 50 1M / 3M returns for RRG Rotation classification
    n50_row = latest_rows[latest_rows["index_name"].str.strip().str.upper() == "NIFTY 50"]
    n50_close = float(n50_row["close"].iloc[0]) if not n50_row.empty else None
    n50_1m = pct_ret(n50_close, d_1m, str(n50_row["index_name"].iloc[0])) if n50_close else None
    n50_3m = pct_ret(n50_close, d_3m, str(n50_row["index_name"].iloc[0])) if n50_close else None

    results: List[Dict[str, Any]] = []
    for _, r in latest_rows.iterrows():
        name = str(r["index_name"])
        # Skip inverse/leveraged/dividend-point synthetic series
        low = name.lower()
        if "inverse" in low or "leverage" in low or "dividend points" in low:
            continue

        close_val = round(float(r["close"]), 2)
        h52 = highs_52w.get(name, close_val)
        from_high = round(((close_val - h52) / h52) * 100.0, 2) if h52 > 0 else 0.0
        c1m = pct_ret(close_val, d_1m, name)
        c3m = pct_ret(close_val, d_3m, name)
        c6m = pct_ret(close_val, d_6m, name)

        # 4-quadrant Rotation vs Nifty 50 (fallback to absolute 3M/1M)
        rel_3m = (c3m - n50_3m) if (c3m is not None and n50_3m is not None) else (c3m if c3m is not None else 0.0)
        rel_1m = (c1m - n50_1m) if (c1m is not None and n50_1m is not None) else (c1m if c1m is not None else 0.0)
        if rel_3m >= 0 and rel_1m >= 0:
            rot = "Leading"
        elif rel_3m < 0 and rel_1m >= 0:
            rot = "Emerging"
        elif rel_3m >= 0 and rel_1m < 0:
            rot = "Cooling"
        else:
            rot = "Lagging"

        results.append({
            "name": name,
            "category": categorize_index(name),
            "close": close_val,
            "chg_1d": round(float(r["chg_1d"]), 2),
            "chg_1w": pct_ret(close_val, d_1w, name),
            "chg_1m": c1m,
            "chg_3m": c3m,
            "chg_6m": c6m,
            "chg_1y": pct_ret(close_val, d_1y, name),
            "chg_5y": pct_ret(close_val, d_5y, name),
            "from_52w_high": from_high,
            "pe": round(float(r["pe"]), 2) if pd.notna(r["pe"]) else None,
            "pb": round(float(r["pb"]), 2) if pd.notna(r["pb"]) else None,
            "rotation": rot,
        })

    results.sort(key=lambda x: x["chg_1d"], reverse=True)
    return results
