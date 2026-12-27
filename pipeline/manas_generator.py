"""
Generator for comprehensive 1000-stock universe and exact data.json structure
matching markets.manasarora.com specifications.
"""
from datetime import datetime, timezone
import json
from pathlib import Path
from typing import Dict, List, Any
import numpy as np
import pandas as pd

from pipeline.config import (
    PROCESSED_DIR, PUBLIC_DATA_DIR, METADATA_DIR, RAW_INDICES_DIR, PARQUET_NIFTY_HISTORY,
    WINDOW_1M, WINDOW_3M, WINDOW_6M, WINDOW_52W
)

LOOKBACKS = [5, 10, 20, 30, 60, 90, 125, 180, 250]
THRESHOLDS = [10, 15, 20, 25, 30, 40, 50, 75, 100]

def compute_official_indices_payload(latest_date: str) -> Dict[str, Any]:
    """
    Extracts authentic official NSE index changes and computes NIFTY 50 technical positioning.
    Primary source: data/raw/indices/{year}/ind_close_all_{ddmmyyyy}.csv
    Secondary source: calculation from historical Nifty parquet and constituents
    """
    dt_obj = datetime.strptime(latest_date, "%Y-%m-%d").date()
    d_str = dt_obj.strftime("%d%m%Y")
    year_str = str(dt_obj.year)

    idx_file = RAW_INDICES_DIR / year_str / f"ind_close_all_{d_str}.csv"
    
    # Attempt download if not locally available
    if not idx_file.exists():
        try:
            from pipeline.ingest import IngestionManager
            IngestionManager().ingest_index_closes(dt_obj)
        except Exception:
            pass

    nifty_chg = 0.0
    midcap_chg = 0.0
    smallcap_chg = 0.0
    vix_chg = 0.0
    nifty_close = None

    if idx_file.exists():
        try:
            idf = pd.read_csv(idx_file)
            idf.columns = [c.strip() for c in idf.columns]
            idf["Index Name"] = idf["Index Name"].astype(str).str.strip()

            def get_idx_stat(name):
                row = idf[idf["Index Name"].str.lower() == name.lower()]
                if not row.empty:
                    c_val = row.iloc[0].get("Change(%)", 0.0)
                    cls_val = row.iloc[0].get("Closing Index Value", None)
                    try:
                        c_num = float(c_val)
                    except:
                        c_num = 0.0
                    try:
                        cls_num = float(cls_val) if cls_val is not None else None
                    except:
                        cls_num = None
                    return c_num, cls_num
                return 0.0, None

            nifty_chg, nifty_close = get_idx_stat("Nifty 50")
            midcap_chg, _ = get_idx_stat("NIFTY Midcap 100")
            if midcap_chg == 0.0:
                midcap_chg, _ = get_idx_stat("Nifty Midcap 150")
            smallcap_chg, _ = get_idx_stat("NIFTY Smallcap 100")
            if smallcap_chg == 0.0:
                smallcap_chg, _ = get_idx_stat("Nifty Smallcap 250")
            vix_chg, _ = get_idx_stat("India VIX")
        except Exception as e:
            print(f"Warning: Error parsing index file {idx_file}: {e}")

    # Compute Nifty 50 vs50 and fromHigh using Nifty historical parquet
    vs50 = 0.0
    from_high = 0.0
    try:
        if PARQUET_NIFTY_HISTORY.exists():
            nh_df = pd.read_parquet(PARQUET_NIFTY_HISTORY)
            if nifty_close and (latest_date not in nh_df["date"].values):
                nh_df = pd.concat([nh_df, pd.DataFrame([{"date": latest_date, "close": nifty_close}])], ignore_index=True)
                nh_df.to_parquet(PARQUET_NIFTY_HISTORY, index=False)
            nh_df = nh_df.sort_values("date").reset_index(drop=True)
            nh_df["sma50"] = nh_df["close"].rolling(50, min_periods=20).mean()
            nh_df["high52w"] = nh_df["close"].rolling(252, min_periods=50).max()
            
            sub = nh_df[nh_df["date"] <= latest_date]
            if not sub.empty:
                last_r = sub.iloc[-1]
                c_val = float(last_r["close"])
                s50 = float(last_r["sma50"])
                h52 = float(last_r["high52w"])
                vs50 = round(((c_val - s50) / s50) * 100, 1) if s50 > 0 else 0.0
                from_high = round(((c_val - h52) / h52) * 100, 1) if h52 > 0 else 0.0
                if nifty_chg == 0.0 and len(sub) > 1:
                    prev_c = float(sub.iloc[-2]["close"])
                    nifty_chg = round(((c_val - prev_c) / prev_c) * 100, 2)
    except Exception as e:
        print(f"Warning: Error computing Nifty historical metrics: {e}")

    return {
        "nifty": {
            "chg": nifty_chg,
            "vs50": vs50,
            "fromHigh": from_high
        },
        "indexChg": {
            "nifty": nifty_chg,
            "midcap": midcap_chg,
            "smallcap": smallcap_chg,
            "vix": vix_chg
        }
    }

def _load_recent_ipos(latest_date: str, years: int = 3) -> List[Dict[str, str]]:
    """
    Loads NSE-listed equities with DATE OF LISTING within the last `years` years.
    Uses NSE's official EQUITY_L.csv and caches to data/metadata/nse_ipo_list.json.
    """
    import csv
    import io
    import urllib.request
    from datetime import timedelta

    cache_path = METADATA_DIR / "nse_ipo_list.json"
    cutoff_dt = (datetime.strptime(latest_date, "%Y-%m-%d") - timedelta(days=years * 365)).strftime("%Y-%m-%d")
    all_entries: List[Dict[str, str]] = []

    try:
        import requests
        resp = requests.get(
            "https://nsearchives.nseindia.com/content/equities/EQUITY_L.csv",
            headers={"User-Agent": "Mozilla/5.0"},
            timeout=15,
        )
        resp.raise_for_status()
        text = resp.text
        reader = csv.DictReader(io.StringIO(text))
        for row in reader:
            r = {k.strip(): (v or "").strip() for k, v in row.items() if k}
            sym = r.get("SYMBOL", "")
            series = r.get("SERIES", "")
            dt_raw = r.get("DATE OF LISTING", "")
            name = r.get("NAME OF COMPANY", sym)
            if not sym or series not in ("EQ", "BE", "SM", "ST"):
                continue
            try:
                dt_iso = datetime.strptime(dt_raw, "%d-%b-%Y").strftime("%Y-%m-%d")
            except Exception:
                continue
            all_entries.append({
                "symbol": sym,
                "name": name,
                "series": series,
                "listing_date": dt_iso,
            })
        if all_entries:
            cache_path.parent.mkdir(parents=True, exist_ok=True)
            with open(cache_path, "w") as f:
                json.dump(all_entries, f)
    except Exception as e:
        print(f"Warning: EQUITY_L.csv fetch failed ({e}); checking cache {cache_path}")
        if cache_path.exists():
            with open(cache_path) as f:
                all_entries = json.load(f)

    return [e for e in all_entries if e.get("listing_date", "") >= cutoff_dt]


def build_data_json():
    print("Loading OHLC and sub-industry mappings...")
    ohlc_path = PROCESSED_DIR / "daily_ohlc.parquet"
    if not ohlc_path.exists():
        raise FileNotFoundError(f"{ohlc_path} not found")

    df = pd.read_parquet(ohlc_path)
    hist_5y_path = PROCESSED_DIR / "historical_ohlc_2021_2024.parquet"
    if hist_5y_path.exists():
        hist_df = pd.read_parquet(hist_5y_path)
        df = pd.concat([hist_df, df], ignore_index=True)
        df = df.drop_duplicates(subset=["symbol", "date", "series"], keep="last")
    # Include both EQ and BE (Trade-for-Trade surveillance) series
    eq = df[df["series"].isin(["EQ", "BE"])].copy()
    eq = eq.sort_values(["symbol", "date", "series"]).drop_duplicates(subset=["symbol", "date"], keep="first")

    # Load sub-industry map
    sub_ind_file = METADATA_DIR / "sub_industries.json"
    if sub_ind_file.exists():
        with open(sub_ind_file) as f:
            sub_ind_map = json.load(f)
    else:
        sub_ind_map = {}

    # Universe: symbols present in sub_ind_map or top active equities
    universe_syms = set(sub_ind_map.keys())
    if not universe_syms:
        universe_syms = set(eq["symbol"].unique())

    eq_universe = eq[eq["symbol"].isin(universe_syms)].copy()
    eq_universe = eq_universe.sort_values(["symbol", "date"]).reset_index(drop=True)

    print(f"Tracking {eq_universe['symbol'].nunique()} stocks across {eq_universe['date'].nunique()} sessions...")

    # Calculate rolling metrics per symbol
    all_symbols = []
    symbol_series = {}

    for sym, group in eq_universe.groupby("symbol", sort=False):
        g = group.sort_values("date").reset_index(drop=True)
        n_rows = len(g)
        if n_rows < 10:
            continue

        # Backward adjustment factors from PrevClose / Close
        factors = np.ones(n_rows, dtype=float)
        for i in range(1, n_rows):
            pc_rep = g.at[i, "prev_close"]
            c_prev = g.at[i - 1, "close"]
            if pc_rep > 0 and c_prev > 0:
                ratio = pc_rep / c_prev
                if abs(ratio - 1.0) > 0.01 and abs(ratio - 1.0) <= 0.50:
                    factors[i] = ratio

        cum = np.ones(n_rows, dtype=float)
        run = 1.0
        for i in range(n_rows - 1, 0, -1):
            run *= factors[i]
            cum[i - 1] = run

        g["adj_open"] = (g["open"] * cum).round(2)
        g["adj_close"] = (g["close"] * cum).round(2)
        g["adj_high"] = (g["high"] * cum).round(2)
        g["adj_low"] = (g["low"] * cum).round(2)

        # Rolling max highs and min lows
        g["h_1m"] = g["adj_high"].shift(1).rolling(WINDOW_1M, min_periods=min(WINDOW_1M, n_rows)).max()
        g["h_3m"] = g["adj_high"].shift(1).rolling(WINDOW_3M, min_periods=min(WINDOW_3M, n_rows)).max()
        g["h_6m"] = g["adj_high"].shift(1).rolling(WINDOW_6M, min_periods=min(WINDOW_6M, n_rows)).max()
        g["h_52w"] = g["adj_high"].shift(1).rolling(WINDOW_52W, min_periods=min(WINDOW_52W, n_rows)).max()

        g["l_1m"] = g["adj_low"].shift(1).rolling(WINDOW_1M, min_periods=min(WINDOW_1M, n_rows)).min()
        g["l_3m"] = g["adj_low"].shift(1).rolling(WINDOW_3M, min_periods=min(WINDOW_3M, n_rows)).min()
        g["l_6m"] = g["adj_low"].shift(1).rolling(WINDOW_6M, min_periods=min(WINDOW_6M, n_rows)).min()
        g["l_52w"] = g["adj_low"].shift(1).rolling(WINDOW_52W, min_periods=min(WINDOW_52W, n_rows)).min()

        g["is_h1"] = g["adj_high"] >= g["h_1m"]
        g["is_h3"] = g["adj_high"] >= g["h_3m"]
        g["is_h6"] = g["adj_high"] >= g["h_6m"]
        g["is_h52"] = g["adj_high"] >= g["h_52w"]

        g["is_l1"] = g["adj_low"] <= g["l_1m"]
        g["is_l3"] = g["adj_low"] <= g["l_3m"]
        g["is_l6"] = g["adj_low"] <= g["l_6m"]
        g["is_l52"] = g["adj_low"] <= g["l_52w"]

        # 52w peak reference & 26w (6M) peak reference
        g["peak_52w"] = g["adj_high"].rolling(WINDOW_52W, min_periods=1).max()
        g["pct_from_52w"] = ((g["adj_close"] - g["peak_52w"]) / g["peak_52w"] * 100.0).round(1)
        g["peak_26w"] = g["adj_high"].rolling(WINDOW_6M, min_periods=1).max()
        g["near_26w"] = ((g["adj_close"] - g["peak_26w"]) / g["peak_26w"] * 100.0) >= -10.0

        # 15-day base tightness (3-week price consolidation range)
        g["high_15d"] = g["adj_high"].rolling(15, min_periods=5).max()
        g["low_15d"] = g["adj_low"].rolling(15, min_periods=5).min()
        g["tightness_15d"] = ((g["high_15d"] - g["low_15d"]) / g["high_15d"] * 100.0).round(1)

        # 60-day base structure (Minervini VCP / Deep Base Analysis)
        g["high_60d"] = g["adj_high"].rolling(60, min_periods=10).max()
        g["low_60d"] = g["adj_low"].rolling(60, min_periods=10).min()
        g["base_depth"] = ((g["high_60d"] - g["low_60d"]) / g["high_60d"] * 100.0).round(1)
        g["pullback_high"] = ((g["high_60d"] - g["adj_close"]) / g["high_60d"] * 100.0).round(1)
        base_span = (g["high_60d"] - g["low_60d"]).clip(lower=1e-6)
        g["right_side_pct"] = (((g["adj_close"] - g["low_60d"]) / base_span) * 100.0).clip(0.0, 100.0).round(1)
        g["dist_from_floor"] = (((g["adj_close"] - g["low_15d"]) / g["low_15d"].clip(lower=1e-6)) * 100.0).round(1)

        # 50 DMA, 50 EMA and 20 DMA
        g["sma_50"] = g["adj_close"].rolling(50, min_periods=10).mean()
        g["above_50"] = g["adj_close"] > g["sma_50"]
        g["ema_50"] = g["adj_close"].ewm(span=50, adjust=False).mean()
        g["pct_ema50"] = ((g["adj_close"] - g["ema_50"]) / g["ema_50"] * 100.0).round(1)
        g["sma_5"] = g["adj_close"].rolling(5, min_periods=3).mean()
        g["above_5"] = g["adj_close"] > g["sma_5"]

        # 30-Day & 5-Day Average Volume
        g["vol_30d"] = g["volume"].rolling(30, min_periods=5).mean().fillna(0.0)
        g["vol_5d"] = g["volume"].rolling(5, min_periods=3).mean().fillna(0.0)

        # Returns for thrust
        g["gain_20"] = (g["adj_close"] / g["adj_close"].shift(20) - 1.0).fillna(0.0)

        # Returns for lookbacks [5, 10, 20, 30, 60, 90, 125, 180, 250]
        for lb in LOOKBACKS:
            g[f"gain_{lb}"] = (g["adj_close"] / g["adj_close"].shift(lb) - 1.0) * 100.0

        all_symbols.append(g)
        symbol_series[sym] = g

    combined = pd.concat(all_symbols, ignore_index=True)
    dates = sorted(combined["date"].unique())
    latest_date = dates[-1]
    latest_df = combined[combined["date"] == latest_date].copy()
    latest_df = latest_df.set_index("symbol")

    print(f"Latest session: {latest_date}, active symbols: {len(latest_df)}")

    # 1. Build today's breadth counts
    up_n = int((latest_df["close"] > latest_df["prev_close"]).sum())
    dn_n = int((latest_df["close"] < latest_df["prev_close"]).sum())
    h52_n = int(latest_df["is_h52"].sum())
    l52_n = int(latest_df["is_l52"].sum())
    h1_n = int(latest_df["is_h1"].sum())
    l1_n = int(latest_df["is_l1"].sum())
    h3_n = int(latest_df["is_h3"].sum())
    l3_n = int(latest_df["is_l3"].sum())
    h6_n = int(latest_df["is_h6"].sum())
    l6_n = int(latest_df["is_l6"].sum())
    g25_n = int((latest_df["gain_20"] >= 0.25).sum())
    l25_n = int((latest_df["gain_20"] <= -0.25).sum())
    m50_pct = round(float((latest_df["above_50"].sum() / len(latest_df)) * 100.0), 1)
    m5_pct = round(float((latest_df["above_5"].sum() / len(latest_df)) * 100.0), 1)

    today_obj = {
        "upN": up_n,
        "dnN": dn_n,
        "hiN": h52_n,
        "loN": l52_n,
        "h1m": h1_n,
        "l1m": l1_n,
        "h3m": h3_n,
        "l3m": l3_n,
        "h6m": h6_n,
        "l6m": l6_n,
        "g25": g25_n,
        "l25": l25_n,
        "g50": int((latest_df["gain_20"] >= 0.50).sum()),
        "l50": int((latest_df["gain_20"] <= -0.50).sum()),
        "u4": int((latest_df["close"] >= latest_df["prev_close"] * 1.04).sum()),
        "d4": int((latest_df["close"] <= latest_df["prev_close"] * 0.96).sum()),
        "n": len(latest_df),
        "m50": m50_pct,
        "m5": m5_pct,
    }

    # 2. Build clusters
    # Map stocks into industries
    ind_groups = {}
    for sym, row in latest_df.iterrows():
        ind = sub_ind_map.get(sym, "Diversified")
        ind_groups.setdefault(ind, []).append((sym, row))

    clusters = []
    for ind, members in ind_groups.items():
        if len(members) < 3:
            continue

        c_h1 = sum(1 for _, r in members if r["is_h1"])
        c_h3 = sum(1 for _, r in members if r["is_h3"])
        c_h6 = sum(1 for _, r in members if r["is_h6"])
        names_3m = [sym for sym, r in members if r["is_h3"]]

        all_pills = []
        for sym, r in members:
            # Level: 3 = 6M high, 2 = 3M high, 1 = 1M high, 0 = no fresh high
            lvl = 3 if r["is_h6"] else (2 if r["is_h3"] else (1 if r["is_h1"] else 0))
            all_pills.append([sym, lvl])

        all_pills.sort(key=lambda x: (x[1], x[0]), reverse=True)

        clusters.append({
            "industry": ind,
            "n": len(members),
            "h1": c_h1,
            "h3": c_h3,
            "h6": c_h6,
            "names": names_3m,
            "all": all_pills
        })

    # Sort descending by 3M share, then 1M share
    clusters.sort(key=lambda x: (x["h3"] / x["n"], x["h1"] / x["n"], x["n"]), reverse=True)

    # 3. Build near list [symbol, pct_from_52w, level, industry]
    near_list = []
    for sym, row in latest_df.iterrows():
        ind = sub_ind_map.get(sym, "")
        dist = float(row["pct_from_52w"])
        lvl = 3 if row["is_h52"] else (2 if row["is_h6"] else (1 if row["is_h1"] else 0))
        near_list.append([sym, dist, lvl, ind])

    # Sort closest to 52W high first (e.g. 0.0, -0.5, -1.0)
    near_list.sort(key=lambda x: (x[2], x[1]), reverse=True)

    # 4. Build momo groups
    momo_groups = []
    for ind, members in ind_groups.items():
        if len(members) < 3:
            continue

        stocks_momo = []
        for sym, r in members:
            # Encode 9 lookbacks into 9 characters and exact percentage gains
            score_digits = []
            exact_pcts = []
            for lb in LOOKBACKS:
                val = r[f"gain_{lb}"]
                if pd.isna(val):
                    score_digits.append("-")
                    exact_pcts.append(None)
                else:
                    exact_pcts.append(round(float(val), 1))
                    # check threshold index
                    digit = 0
                    for idx, th in enumerate(THRESHOLDS):
                        if val >= th:
                            digit = idx + 1
                    score_digits.append(str(digit))

            stocks_momo.append([sym, "".join(score_digits), exact_pcts])

        momo_groups.append({
            "industry": ind,
            "stocks": stocks_momo
        })

    momo_groups.sort(key=lambda x: x["industry"])

    # 5. Build RS ratings (William O'Neil / IBD / MarketSmith 1-99 Relative Strength)
    rs_scores = []
    tot_by_ind = {}
    for sym, g in symbol_series.items():
        ind = sub_ind_map.get(sym, "Diversified")
        tot_by_ind[ind] = tot_by_ind.get(ind, 0) + 1
        if len(g) < 250:
            continue
        c = g["adj_close"].values
        p0 = c[-1]
        p63 = c[-63]
        p126 = c[-126]
        p189 = c[-189]
        p250 = c[-250]
        if p63 <= 0 or p126 <= 0 or p189 <= 0 or p250 <= 0:
            continue
        score = 2.0 * (p0 / p63 - 1.0) + (p0 / p126 - 1.0) + (p0 / p189 - 1.0) + (p0 / p250 - 1.0)
        rs_scores.append((sym, score, ind))

    rs_scores.sort(key=lambda x: x[1])
    n_rated = len(rs_scores)
    rs_rows = []
    for rank, (sym, score, ind) in enumerate(rs_scores):
        rating = int(np.clip(np.floor((rank / n_rated) * 99) + 1, 1, 99))
        rs_rows.append([sym, rating, ind])

    rs_rows.sort(key=lambda x: (-x[1], x[0]))

    rs_payload = {
        "asOf": latest_date.replace("-", ""),
        "n": n_rated,
        "tot": tot_by_ind,
        "rows": rs_rows
    }

    # Build RS dictionary for fast lookup
    rs_dict = {r[0]: r[1] for r in rs_rows}

    # Build RS dictionary 5 sessions ago for Strong Themes 5-session comparison
    rs_scores_prev5 = []
    for sym, g in symbol_series.items():
        if len(g) < 255:
            continue
        c = g["adj_close"].values[:-5]
        p0, p63, p126, p189, p250 = c[-1], c[-63], c[-126], c[-189], c[-250]
        if p63 <= 0 or p126 <= 0 or p189 <= 0 or p250 <= 0:
            continue
        score = 2.0 * (p0 / p63 - 1.0) + (p0 / p126 - 1.0) + (p0 / p189 - 1.0) + (p0 / p250 - 1.0)
        rs_scores_prev5.append((sym, score))

    rs_scores_prev5.sort(key=lambda x: x[1])
    n_rated_prev5 = len(rs_scores_prev5)
    rs_dict_prev5 = {}
    if n_rated_prev5 > 0:
        for rank, (sym, score) in enumerate(rs_scores_prev5):
            rs_dict_prev5[sym] = int(np.clip(np.floor((rank / n_rated_prev5) * 99) + 1, 1, 99))

    # 6. Build Institutional Volume Surge & RVOL Expansion Scanner
    # Criteria: NSE Price >= 30, 1D Gain > 3%, 30D Avg Vol > 200K, RVOL 1D > 3.0
    volume_surge_list = []
    for sym, row in latest_df.iterrows():
        close_p = round(float(row["close"]), 2)
        prev_close_p = round(float(row["prev_close"]), 2) if row["prev_close"] > 0 else close_p
        pct_chg = round(((close_p - prev_close_p) / prev_close_p) * 100.0, 2)
        vol = int(row["volume"]) if pd.notna(row["volume"]) else 0
        vol_30d = int(round(float(row["vol_30d"]))) if ("vol_30d" in row and pd.notna(row["vol_30d"])) else 0
        rvol = round(float(vol / (vol_30d if vol_30d > 0 else 1)), 2)
        val_cr = round(float(row["value"] / 1e7), 2) if ("value" in row and pd.notna(row["value"])) else round(float(close_p * vol / 1e7), 2)
        rs_val = rs_dict.get(sym, 50)
        ind = sub_ind_map.get(sym, "Diversified")

        # Candidate pool: Price >= 20, RVOL >= 1.5, 1D Gain >= 1.0%, 30D Vol >= 50,000
        if close_p >= 20.0 and rvol >= 1.5 and pct_chg >= 1.0 and vol_30d >= 50000:
            volume_surge_list.append({
                "symbol": sym,
                "close": close_p,
                "prev_close": prev_close_p,
                "pct_chg_1d": pct_chg,
                "volume": vol,
                "vol_30d": vol_30d,
                "rvol_1d": rvol,
                "value_cr": val_cr,
                "rs": rs_val,
                "industry": ind,
            })

    volume_surge_list.sort(key=lambda x: -x["rvol_1d"])

    # Compute official index metrics (Nifty 50, Midcap, Smallcap, India VIX)
    idx_payload = compute_official_indices_payload(latest_date)

    # Compute multi-timeframe performance across all 150+ official NSE indices
    try:
        from pipeline.indices import build_indices_payload
        indices_list = build_indices_payload(latest_date)
    except Exception as e:
        print(f"Warning: Error building indices payload: {e}")
        indices_list = []

    indices_by_name = {i["name"].strip().lower(): i for i in indices_list}

    SUB_INDUSTRY_TO_NIFTY = {
        "hotels": "Nifty India Tourism",
        "pharmaceuticals": "Nifty Pharma",
        "medical-diversified": "Nifty Healthcare Index",
        "healthcare": "Nifty Healthcare Index",
        "hospitals": "Nifty Hospitals",
        "chemicals-plastics": "Nifty Chemicals",
        "chemicals specialty": "Nifty Chemicals",
        "chemicals": "Nifty Chemicals",
        "agro chemicals": "Nifty Chemicals",
        "fertilizers": "Nifty Chemicals",
        "aerospace & defense": "Nifty India Defence",
        "services": "Nifty Services Sector",
        "diversified commercial services": "Nifty Services Sector",
        "financial services-specialty": "Nifty Financial Services",
        "financial services": "Nifty Financial Services",
        "psu banks": "Nifty PSU Bank",
        "private banks": "Nifty Private Bank",
        "auto ancilaries": "Nifty Auto",
        "automobile and auto components": "Nifty Auto",
        "auto manufacturers": "Nifty Auto",
        "tyres & rubber products": "Nifty Auto",
        "real estate": "Nifty Realty",
        "realty": "Nifty Realty",
        "media entertainment & publication": "Nifty Media",
        "investment banking & broking": "Nifty Capital Markets",
        "asset management": "Nifty Capital Markets",
        "industrial products & manufacturing": "Nifty Capital Goods",
        "capital goods": "Nifty Capital Goods",
        "electrical - power equipment": "Nifty Capital Goods",
        "cables - electricals": "Nifty Capital Goods",
        "iron & steel": "Nifty Metal",
        "metals & mining": "Nifty Metal",
        "mining_minerals": "Nifty Metal",
        "e- commerce": "Nifty India Internet",
        "oil gas & consumable fuels": "Nifty Oil & Gas",
        "software products": "Nifty IT",
        "software services": "Nifty IT",
        "information technology": "Nifty IT",
        "consumer services": "Nifty Consumer Services",
        "telecommunication": "Nifty Telecommunications",
        "nbfc": "Nifty NBFC",
        "finance & investment": "Nifty NBFC",
        "housing finance": "Nifty Housing Finance",
        "diversified retail": "Nifty Retail",
        "cement": "Nifty Cement",
        "power generation & distribution": "Nifty Power",
        "utilities": "Nifty Power",
        "fast moving consumer goods": "Nifty FMCG",
        "food products": "Nifty FMCG",
        "personal care": "Nifty FMCG",
        "breweries & distilleries": "Nifty FMCG",
        "consumer durables": "Nifty Consumer Durables",
        "household appliances": "Nifty Consumer Durables",
        "civil construction": "Nifty Construction",
        "construction": "Nifty Construction",
        "construction products miscallaneous": "Nifty Construction",
        "logistics": "Nifty Transportation & Logistics",
    }

    # 7. Build Sector Rotation Model (Median Returns + Breadth + Official Nifty Sector Index)
    rotation_sectors = []
    for ind, members in ind_groups.items():
        if len(members) < 3:
            continue
        mem_rs = [rs_dict.get(sym, 50) for sym, _ in members]
        mem_g5 = [float(r["gain_5"]) for sym, r in members if pd.notna(r["gain_5"])]
        mem_g20 = [float(r["gain_20"]) for sym, r in members if pd.notna(r["gain_20"])]
        mem_g60 = [float(r["gain_60"]) for sym, r in members if pd.notna(r["gain_60"])]
        c_h3 = sum(1 for _, r in members if r["is_h3"])
        c_above50 = sum(1 for _, r in members if bool(r["above_50"]))

        avg_rs = round(float(np.mean(mem_rs)), 1) if mem_rs else 50.0
        med_g5 = round(float(np.median(mem_g5)), 1) if mem_g5 else 0.0
        med_g20 = round(float(np.median(mem_g20)), 1) if mem_g20 else 0.0
        med_g60 = round(float(np.median(mem_g60)), 1) if mem_g60 else 0.0
        h3_share = round(float((c_h3 / len(members)) * 100.0), 1)
        above_50_pct = round(float((c_above50 / len(members)) * 100.0), 1)

        # Quadrant classification
        if avg_rs >= 50.0 and med_g20 >= 0.0:
            quadrant = "Leading"
        elif avg_rs >= 50.0 and med_g20 < 0.0:
            quadrant = "Weakening"
        elif avg_rs < 50.0 and med_g20 < 0.0:
            quadrant = "Lagging"
        else:
            quadrant = "Improving"

        leaders = sorted(members, key=lambda x: -rs_dict.get(x[0], 0))[:4]

        mapped_name = SUB_INDUSTRY_TO_NIFTY.get(ind.strip().lower())
        nifty_idx_obj = None
        if mapped_name:
            idx_data = indices_by_name.get(mapped_name.lower())
            if idx_data:
                nifty_idx_obj = {
                    "name": idx_data["name"],
                    "chg_1d": idx_data["chg_1d"],
                    "chg_1w": idx_data["chg_1w"],
                    "chg_1m": idx_data["chg_1m"],
                }

        rotation_sectors.append({
            "industry": ind,
            "n": len(members),
            "avg_rs": avg_rs,
            "quadrant": quadrant,
            "g5": med_g5,
            "g20": med_g20,
            "g60": med_g60,
            "h3_share": h3_share,
            "above_50_pct": above_50_pct,
            "nifty_index": nifty_idx_obj,
            "leaders": [s[0] for s in leaders]
        })

    rotation_sectors.sort(key=lambda x: -x["avg_rs"])

    # 7b. Build per-Nifty-Index stock performance drill-down (1D, 1W, 1M, 1Y, vs 52W High, RS)
    sector_stocks_map: Dict[str, List[Dict[str, Any]]] = {}
    for sym, row in latest_df.iterrows():
        ind = sub_ind_map.get(sym, "Diversified")
        mapped_idx = SUB_INDUSTRY_TO_NIFTY.get(ind.strip().lower())
        if not mapped_idx:
            continue
        close_p = round(float(row["close"]), 2)
        prev_p = float(row["prev_close"]) if row["prev_close"] > 0 else close_p
        chg_1d = round(((close_p - prev_p) / prev_p) * 100.0, 2) if prev_p > 0 else 0.0
        chg_1w = round(float(row["gain_5"]), 2) if pd.notna(row.get("gain_5")) else None
        chg_1m = round(float(row["gain_20"]), 2) if pd.notna(row.get("gain_20")) else None
        chg_1y = round(float(row["gain_250"]), 2) if pd.notna(row.get("gain_250")) else None
        from_52w = round(float(row["pct_from_52w"]), 2) if pd.notna(row.get("pct_from_52w")) else 0.0

        sector_stocks_map.setdefault(mapped_idx, []).append({
            "symbol": sym,
            "close": close_p,
            "chg_1d": chg_1d,
            "chg_1w": chg_1w,
            "chg_1m": chg_1m,
            "chg_1y": chg_1y,
            "from_52w_high": from_52w,
            "rs": rs_dict.get(sym, 50),
            "industry": ind,
        })

    for idx_name, lst in sector_stocks_map.items():
        lst.sort(key=lambda x: -x["chg_1d"])

    # 7c. Build Standalone Basing Leaders Pool (Prior Uptrend + Forming a Tight Base)
    basing_leaders_list = []
    for sym, row in latest_df.iterrows():
        close_p = round(float(row["close"]), 2)
        vol_30d = int(round(float(row["vol_30d"]))) if pd.notna(row.get("vol_30d")) else 0
        vol_5d = float(row["vol_5d"]) if pd.notna(row.get("vol_5d")) else 0.0
        rs_val = rs_dict.get(sym, 50)
        from_52w = round(float(row["pct_from_52w"]), 2) if pd.notna(row.get("pct_from_52w")) else -99.9
        tightness = round(float(row["tightness_15d"]), 1) if pd.notna(row.get("tightness_15d")) else 99.9
        pct_ema50 = round(float(row["pct_ema50"]), 1) if pd.notna(row.get("pct_ema50")) else -99.9

        if (
            close_p >= 30.0
            and vol_30d >= 100000
            and rs_val >= 65
            and -30.0 <= from_52w <= 0.0
            and tightness <= 20.0
            and pct_ema50 >= -5.0
        ):
            prev_p = float(row["prev_close"]) if row["prev_close"] > 0 else close_p
            pct_chg_1d = round(((close_p - prev_p) / prev_p) * 100.0, 2) if prev_p > 0 else 0.0
            vol_dryup = round(vol_5d / vol_30d, 2) if vol_30d > 0 else 1.0
            basing_leaders_list.append({
                "symbol": sym,
                "close": close_p,
                "pct_chg_1d": pct_chg_1d,
                "chg_1w": round(float(row["gain_5"]), 2) if pd.notna(row.get("gain_5")) else None,
                "chg_1m": round(float(row["gain_20"]), 2) if pd.notna(row.get("gain_20")) else None,
                "chg_3m": round(float(row["gain_60"]), 2) if pd.notna(row.get("gain_60")) else None,
                "chg_1y": round(float(row["gain_250"]), 2) if pd.notna(row.get("gain_250")) else None,
                "rs": rs_val,
                "from_52w_high": from_52w,
                "tightness_15d": tightness,
                "pct_ema50": pct_ema50,
                "vol_30d": vol_30d,
                "vol_dryup": vol_dryup,
                "industry": sub_ind_map.get(sym, "Diversified"),
            })

    basing_leaders_list.sort(key=lambda x: (-x["rs"], x["tightness_15d"]))

    # 7d. Build Strong Themes (All 66 industry groups ranked now vs 5 sessions ago)
    prev5_date = dates[-6] if len(dates) >= 6 else dates[0]
    prev5_df = combined[combined["date"] == prev5_date].set_index("symbol")

    theme_raw = []
    for ind, members in ind_groups.items():
        if len(members) < 3:
            continue
        n_mem = len(members)
        med_rs = int(round(float(np.median([rs_dict.get(sym, 50) for sym, _ in members]))))
        above_50_pct = int(round(sum(1 for _, r in members if bool(r["above_50"])) / n_mem * 100.0))
        near_26w_pct = int(round(sum(1 for _, r in members if bool(r["near_26w"])) / n_mem * 100.0))
        score_now = med_rs * 0.5 + above_50_pct * 0.3 + near_26w_pct * 0.2

        # 5 sessions ago metrics for the same group
        prev_mems = [(sym, prev5_df.loc[sym]) for sym, _ in members if sym in prev5_df.index]
        if prev_mems:
            n_p = len(prev_mems)
            med_rs_p5 = int(round(float(np.median([rs_dict_prev5.get(sym, rs_dict.get(sym, 50)) for sym, _ in prev_mems]))))
            above_50_p5 = int(round(sum(1 for _, r in prev_mems if bool(r["above_50"])) / n_p * 100.0))
            near_26w_p5 = int(round(sum(1 for _, r in prev_mems if bool(r["near_26w"])) / n_p * 100.0))
        else:
            med_rs_p5, above_50_p5, near_26w_p5 = med_rs, above_50_pct, near_26w_pct

        score_p5 = med_rs_p5 * 0.5 + above_50_p5 * 0.3 + near_26w_p5 * 0.2
        sorted_members = sorted(members, key=lambda x: -rs_dict.get(x[0], 0))
        leaders = [s[0] for s in sorted_members[:3]]
        group_stocks = []
        for sym, r in sorted_members:
            c_p = round(float(r["close"]), 2)
            p_p = float(r["prev_close"]) if r["prev_close"] > 0 else c_p
            d1 = round(((c_p - p_p) / p_p) * 100.0, 2) if p_p > 0 else 0.0
            pk26 = float(r["peak_26w"]) if pd.notna(r.get("peak_26w")) else c_p
            from_26w = round(((float(r["adj_close"]) - pk26) / pk26 * 100.0), 1) if pk26 > 0 else 0.0
            group_stocks.append({
                "symbol": sym,
                "close": c_p,
                "chg_1d": d1,
                "chg_1w": round(float(r["gain_5"]), 2) if pd.notna(r.get("gain_5")) else None,
                "chg_1m": round(float(r["gain_20"]), 2) if pd.notna(r.get("gain_20")) else None,
                "from_26w_high": from_26w,
                "above_50": bool(r["above_50"]),
                "rs": rs_dict.get(sym, 50),
            })

        theme_raw.append({
            "group": ind,
            "n": n_mem,
            "median_rs": med_rs,
            "above_50_pct": above_50_pct,
            "above_50_pts": above_50_pct - above_50_p5,
            "near_26w_pct": near_26w_pct,
            "near_26w_pts": near_26w_pct - near_26w_p5,
            "score_now": score_now,
            "score_p5": score_p5,
            "leaders": leaders,
            "stocks": group_stocks,
        })

    # Assign 5-sessions-ago ranks
    theme_raw.sort(key=lambda x: (-x["score_p5"], -x["median_rs"], -x["above_50_pct"]))
    for i, item in enumerate(theme_raw, start=1):
        item["rank_prev5"] = i

    # Assign current ranks
    theme_raw.sort(key=lambda x: (-x["score_now"], -x["median_rs"], -x["above_50_pct"]))
    total_themes = len(theme_raw)
    strong_themes_list = []
    for i, item in enumerate(theme_raw, start=1):
        rank_now = i
        rank_prev5 = item["rank_prev5"]
        rank_delta = rank_prev5 - rank_now
        a_pts = item["above_50_pts"]
        n_pts = item["near_26w_pts"]
        a_pct = item["above_50_pct"]

        if rank_delta >= 3 and (a_pts > 0 or n_pts > 0):
            verdict = "Improving"
        elif rank_now <= 15 and a_pts >= 0 and n_pts >= 0 and a_pct >= 60:
            verdict = "Strong"
        elif rank_delta <= -3 and (a_pts < 0 or n_pts < 0):
            verdict = "Weakening"
        elif rank_now > int(total_themes * 0.7) and a_pct < 40 and a_pts <= 0:
            verdict = "Lagging"
        else:
            verdict = "Mixed"

        if a_pts >= 3 and n_pts >= 2:
            steam_check = "Building"
        elif a_pts >= -3 and n_pts >= -3:
            steam_check = "Holding"
        else:
            steam_check = "Fading"

        strong_themes_list.append({
            "group": item["group"],
            "n": item["n"],
            "total_groups": total_themes,
            "verdict": verdict,
            "rank_prev5": rank_prev5,
            "rank_now": rank_now,
            "above_50_pct": a_pct,
            "above_50_pts": a_pts,
            "near_26w_pct": item["near_26w_pct"],
            "near_26w_pts": n_pts,
            "median_rs": item["median_rs"],
            "steam_check": steam_check,
            "leaders": item["leaders"],
            "stocks": item["stocks"],
        })

    # 8. Build series (last 420 sessions)
    series_list = []
    for d in dates:
        d_df = combined[combined["date"] == d]
        if d_df.empty:
            continue
        u_size = len(d_df)
        d_str = d.replace("-", "")

        series_list.append({
            "d": d_str,
            "n": u_size,
            "m50": round(float((d_df["above_50"].sum() / u_size) * 100.0), 1),
            "h1m": int(d_df["is_h1"].sum()),
            "l1m": int(d_df["is_l1"].sum()),
            "h3m": int(d_df["is_h3"].sum()),
            "l3m": int(d_df["is_l3"].sum()),
            "h6m": int(d_df["is_h6"].sum()),
            "l6m": int(d_df["is_l6"].sum()),
            "g25": int((d_df["gain_20"] >= 0.25).sum()),
            "l25": int((d_df["gain_20"] <= -0.25).sum()),
        })

    # Add 'live' / latest entry
    live_series = dict(series_list[-1])
    live_series["d"] = "live"
    series_list.append(live_series)

    # Build recentDays (last 10 days objects with date, upN, dnN, hiN, loN, etc.)
    recent_days_objs = []
    for d in dates[-10:]:
        d_df = combined[combined["date"] == d]
        u_size = len(d_df)
        recent_days_objs.append({
            "date": d.replace("-", ""),
            "upN": int((d_df["close"] > d_df["prev_close"]).sum()),
            "dnN": int((d_df["close"] < d_df["prev_close"]).sum()),
            "hiN": int(d_df["is_h52"].sum()),
            "loN": int(d_df["is_l52"].sum()),
            "h1m": int(d_df["is_h1"].sum()),
            "l1m": int(d_df["is_l1"].sum()),
            "h3m": int(d_df["is_h3"].sum()),
            "l3m": int(d_df["is_l3"].sum()),
            "h6m": int(d_df["is_h6"].sum()),
            "l6m": int(d_df["is_l6"].sum()),
            "g25": int((d_df["gain_20"] >= 0.25).sum()),
            "l25": int((d_df["gain_20"] <= -0.25).sum()),
            "g50": int((d_df["gain_20"] >= 0.50).sum()),
            "l50": int((d_df["gain_20"] <= -0.50).sum()),
            "u4": int((d_df["close"] >= d_df["prev_close"] * 1.04).sum()),
            "d4": int((d_df["close"] <= d_df["prev_close"] * 0.96).sum()),
            "n": u_size,
            "m50": round(float((d_df["above_50"].sum() / u_size) * 100.0), 1),
            "m5": round(float((d_df["above_5"].sum() / u_size) * 100.0), 1),
        })

    # In markets.manasarora.com, recentDays is [live/today, yesterday, day_before, ...]
    live_day = dict(recent_days_objs[-1])
    live_day["date"] = "live"
    recent_days_final = [live_day] + list(reversed(recent_days_objs[:-1]))

    # 10. Build final payload matching exact JSON spec
    utc_now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    # Fetch live Market Mood & Closing Bell from NSE MCP (non-fatal if offline/tests)
    market_mood = None
    closing_bell = None
    try:
        import requests as _req

        def _mcp_tool(url: str, tool_name: str):
            resp = _req.post(
                url,
                json={"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": tool_name, "arguments": {}}},
                headers={"Content-Type": "application/json", "Accept": "application/json, text/event-stream"},
                timeout=8,
            )
            if resp.status_code != 200:
                return None
            raw_txt = resp.text
            for line in raw_txt.splitlines():
                if line.startswith("data:"):
                    raw_txt = line[5:].strip()
                    break
            res = json.loads(raw_txt).get("result", {})
            txt = "\n".join(c.get("text", "") for c in res.get("content", []) if c.get("type") == "text")
            return json.loads(txt) if txt.startswith("{") else None

        mm = _mcp_tool("https://mcp.nseindia.in/bhavcopy/cm/mcp", "get_market_mood")
        if mm and "india_vix" in mm:
            market_mood = {
                "date": mm.get("date"),
                "index_breadth": mm.get("index_breadth"),
                "stock_breadth": mm.get("stock_breadth"),
                "india_vix": mm.get("india_vix"),
            }
        cb = _mcp_tool("https://mcp.nseindia.in/cmmkt/mcp", "cm_get_closing_bell")
        if cb and "hook" in cb:
            closing_bell = {
                "date": cb.get("date"),
                "time": cb.get("spokenTime") or cb.get("time"),
                "hook": cb.get("hook"),
                "scoreboard": (cb.get("scoreboard") or [])[:4],
            }
    except Exception:
        pass

    # 9b. Build Recent IPOs (Companies listed over the last 3 years)
    ipo_meta = _load_recent_ipos(latest_date, years=3)
    recent_ipos_list: List[Dict[str, Any]] = []
    if ipo_meta:
        ipo_syms = {e["symbol"] for e in ipo_meta}
        ipo_ohlc_df = df[df["symbol"].isin(ipo_syms) & df["series"].isin(["EQ", "BE", "SM", "ST"])].copy()
        ipo_ohlc_df = ipo_ohlc_df.sort_values(["symbol", "date", "series"]).drop_duplicates(
            subset=["symbol", "date"], keep="first"
        )
        ipo_groups = {sym: g.reset_index(drop=True) for sym, g in ipo_ohlc_df.groupby("symbol")}

        for meta in ipo_meta:
            sym = meta["symbol"]
            g = ipo_groups.get(sym)
            if g is None or g.empty:
                continue

            # Ensure chart data exists for this IPO symbol too
            if sym not in symbol_series:
                g_chart = g.copy()
                for raw_c, adj_c in [("open", "adj_open"), ("high", "adj_high"), ("low", "adj_low"), ("close", "adj_close")]:
                    if adj_c not in g_chart.columns and raw_c in g_chart.columns:
                        g_chart[adj_c] = g_chart[raw_c]
                symbol_series[sym] = g_chart

            closes = g["close"].astype(float).to_numpy()
            highs = g["high"].astype(float).to_numpy()
            vols = g["volume"].astype(float).to_numpy()
            close_p = round(float(closes[-1]), 2)
            first_close = float(closes[0]) if closes[0] > 0 else close_p
            from_listing = round(((close_p - first_close) / first_close) * 100.0, 2) if first_close > 0 else None

            if sym in latest_df.index:
                r = latest_df.loc[sym]
                prev_p = float(r["prev_close"]) if r["prev_close"] > 0 else close_p
                chg_1d = round(((close_p - prev_p) / prev_p) * 100.0, 2) if prev_p > 0 else 0.0
                chg_1w = round(float(r["gain_5"]), 2) if pd.notna(r.get("gain_5")) else None
                chg_1m = round(float(r["gain_20"]), 2) if pd.notna(r.get("gain_20")) else None
                chg_3m = round(float(r["gain_60"]), 2) if pd.notna(r.get("gain_60")) else None
                chg_1y = round(float(r["gain_250"]), 2) if pd.notna(r.get("gain_250")) else None
                from_52w = round(float(r["pct_from_52w"]), 2) if pd.notna(r.get("pct_from_52w")) else None
                above_50 = bool(r["above_50"]) if pd.notna(r.get("above_50")) else None
                pct_ema50 = round(float(r["pct_ema50"]), 1) if pd.notna(r.get("pct_ema50")) else None
                vol_30d = int(round(float(r["vol_30d"]))) if pd.notna(r.get("vol_30d")) else 0
                rs_val = rs_dict.get(sym, None)
            else:
                def _ret(lb: int) -> Any:
                    if len(closes) > lb and closes[-1 - lb] > 0:
                        return round(((close_p - closes[-1 - lb]) / closes[-1 - lb]) * 100.0, 2)
                    return None
                prev_p = float(g["prev_close"].iloc[-1]) if pd.notna(g["prev_close"].iloc[-1]) and float(g["prev_close"].iloc[-1]) > 0 else (closes[-2] if len(closes) >= 2 else close_p)
                chg_1d = round(((close_p - prev_p) / prev_p) * 100.0, 2) if prev_p > 0 else 0.0
                chg_1w = _ret(5)
                chg_1m = _ret(20)
                chg_3m = _ret(60)
                chg_1y = _ret(250)
                hi_52w = float(np.max(highs[-252:])) if len(highs) > 0 else close_p
                from_52w = round(((close_p - hi_52w) / hi_52w) * 100.0, 2) if hi_52w > 0 else None
                if len(closes) >= 50:
                    ema50_val = float(pd.Series(closes).ewm(span=50, adjust=False).mean().iloc[-1])
                    above_50 = close_p > ema50_val
                    pct_ema50 = round(((close_p - ema50_val) / ema50_val) * 100.0, 1) if ema50_val > 0 else None
                else:
                    above_50 = None
                    pct_ema50 = None
                vol_30d = int(round(float(np.mean(vols[-30:])))) if len(vols) > 0 else 0
                rs_val = rs_dict.get(sym, None)

            recent_ipos_list.append({
                "symbol": sym,
                "name": meta["name"],
                "listing_date": meta["listing_date"],
                "series": meta["series"],
                "close": close_p,
                "chg_1d": chg_1d,
                "chg_1w": chg_1w,
                "chg_1m": chg_1m,
                "chg_3m": chg_3m,
                "chg_1y": chg_1y,
                "from_listing_pct": from_listing,
                "from_52w_high": from_52w,
                "rs": rs_val,
                "above_50_dma": above_50,
                "pct_ema50": pct_ema50,
                "vol_30d": vol_30d,
                "industry": sub_ind_map.get(sym, "Recent IPO"),
            })

        recent_ipos_list.sort(key=lambda x: (x["listing_date"], x["rs"] if x["rs"] is not None else -1), reverse=True)
    print(f"Built {len(recent_ipos_list)} Recent IPOs (last 3 years)")

    final_payload = {
        "asOf": utc_now_iso,
        "final": True,
        "shut": False,
        "delayed": False,
        "lastStored": latest_date.replace("-", ""),
        "universe": len(latest_df),
        "today": today_obj,
        "nifty": idx_payload["nifty"],
        "indexChg": idx_payload["indexChg"],
        "recentDays": recent_days_final,
        "series": series_list,
        "momo": {
            "lb": LOOKBACKS,
            "th": THRESHOLDS,
            "groups": momo_groups
        },
        "near": near_list,
        "clusters": clusters,
        "rs": rs_payload,
        "rotation": rotation_sectors,
        "volume_surge": volume_surge_list,
        "indices": indices_list,
        "sector_stocks": sector_stocks_map,
        "basing_leaders": basing_leaders_list,
        "strong_themes": strong_themes_list,
        "recent_ipos": recent_ipos_list,
        "market_mood": market_mood,
        "closing_bell": closing_bell,
    }

    out_file = PUBLIC_DATA_DIR / "data.json"
    with open(out_file, "w") as f:
        json.dump(final_payload, f)
    # Also write to public/data.json for convenience
    root_public_json = PUBLIC_DATA_DIR.parent / "data.json"
    with open(root_public_json, "w") as f:
        json.dump(final_payload, f)
    print(f"Generated {out_file} and {root_public_json} successfully! Size: {out_file.stat().st_size / 1024:.1f} KB")

    # 11. Export chunked OHLCV chart JSONs (public/data/charts/{LETTER}.json) for lazy-loading in Lightweight Charts
    charts_dir = PUBLIC_DATA_DIR / "charts"
    charts_dir.mkdir(parents=True, exist_ok=True)
    chart_buckets: Dict[str, Dict[str, list]] = {}
    for sym, g in symbol_series.items():
        if g.empty:
            continue
        bucket = sym[0].upper() if sym and sym[0].isalpha() else "_"
        bars = [
            [
                str(r["date"]),
                round(float(r["adj_open"]), 2),
                round(float(r["adj_high"]), 2),
                round(float(r["adj_low"]), 2),
                round(float(r["adj_close"]), 2),
                int(r["volume"]) if pd.notna(r["volume"]) else 0,
            ]
            for _, r in g.iterrows()
        ]
        chart_buckets.setdefault(bucket, {})[sym] = bars

    for bucket, payload in chart_buckets.items():
        with open(charts_dir / f"{bucket}.json", "w") as cf:
            json.dump(payload, cf, separators=(",", ":"))
    print(f"Generated {len(chart_buckets)} chart chunks in {charts_dir} ({len(symbol_series)} symbols)")

    return final_payload

if __name__ == "__main__":
    build_data_json()
