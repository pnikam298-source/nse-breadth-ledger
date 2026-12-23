"""
One-time 5-Year Historical OHLCV Backfill (2021-12-23 to 2025-03-03)
via NSE's official `nse-bhavcopy` MCP server (`get_stock_history`).

Saves to `data/processed/historical_ohlc_2021_2024.parquet` so that
`pipeline/manas_generator.py` merges it seamlessly with `daily_ohlc.parquet`
without slowing down the daily Bhavcopy pipeline.

Usage:
    python3 -m pipeline.backfill_charts_mcp
"""
from concurrent.futures import ThreadPoolExecutor, as_completed
import json
import logging
import threading
import time
import pandas as pd
import requests

from pipeline.config import METADATA_DIR, PARQUET_ALL_OHLC

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("NSE_5Y_Backfill")

BHAV_MCP_URL = "https://mcp.nseindia.in/bhavcopy/cm/mcp"
OUT_PARQUET = PARQUET_ALL_OHLC.parent / "historical_ohlc_2021_2024.parquet"
START_BOUND = "2021-12-23"
END_BOUND = "2025-03-03"

_thread_local = threading.local()


def _get_session() -> requests.Session:
    if not hasattr(_thread_local, "session"):
        s = requests.Session()
        s.headers.update(
            {
                "Content-Type": "application/json",
                "Accept": "application/json, text/event-stream",
                "User-Agent": "NSE-Breadth-Ledger/1.0",
            }
        )
        _thread_local.session = s
    return _thread_local.session


def fetch_symbol_history(sym: str) -> list:
    sess = _get_session()
    rows = []
    end_date = END_BOUND
    seen_ends = set()

    while end_date and end_date >= START_BOUND and end_date not in seen_ends:
        seen_ends.add(end_date)
        payload = {
            "jsonrpc": "2.0",
            "id": 1,
            "method": "tools/call",
            "params": {
                "name": "get_stock_history",
                "arguments": {"symbol": sym, "months": 3, "endDate": end_date},
            },
        }
        data = None
        for attempt in range(4):
            try:
                r = sess.post(BHAV_MCP_URL, json=payload, timeout=15)
                if r.status_code == 200:
                    raw = r.text
                    for line in raw.splitlines():
                        if line.startswith("data:"):
                            raw = line[5:].strip()
                            break
                    rpc = json.loads(raw)
                    content = rpc.get("result", {}).get("content", [])
                    txt = "\n".join(c.get("text", "") for c in content if c.get("type") == "text")
                    if txt.startswith("{"):
                        data = json.loads(txt)
                    break
                time.sleep(0.8 * (2 ** attempt))
            except Exception:
                time.sleep(0.8 * (2 ** attempt))

        if not data or not data.get("data"):
            break

        for bar in data["data"]:
            d_str = str(bar.get("date") or "")
            if not d_str or d_str < START_BOUND or d_str > END_BOUND:
                continue
            close_v = float(bar.get("close") or 0)
            if close_v <= 0:
                continue
            rows.append(
                {
                    "date": d_str,
                    "symbol": sym,
                    "series": str(bar.get("series") or "EQ"),
                    "open": float(bar.get("open") or close_v),
                    "high": float(bar.get("high") or close_v),
                    "low": float(bar.get("low") or close_v),
                    "close": close_v,
                    "prev_close": float(bar.get("prevClose") or close_v),
                    "volume": int(bar.get("volume") or 0),
                    "value": float(bar.get("totalTradedValue") or 0),
                    "isin": "",
                }
            )

        next_end = data.get("next_end_date")
        if not next_end or next_end >= end_date:
            break
        end_date = next_end

    return rows


def run_backfill(limit: int = 0):
    sub_ind_file = METADATA_DIR / "sub_industries.json"
    with open(sub_ind_file) as f:
        symbols = sorted(json.load(f).keys())

    existing_df = None
    already_done = set()
    if OUT_PARQUET.exists():
        existing_df = pd.read_parquet(OUT_PARQUET)
        counts = existing_df.groupby("symbol")["date"].count()
        already_done = set(counts[counts >= 200].index)

    pending = [s for s in symbols if s not in already_done]
    if limit and limit > 0:
        pending = pending[:limit]
    if not pending:
        logger.info("All symbols already have 5-year history cached!")
        return
    logger.info(
        f"Starting 5-year MCP backfill ({START_BOUND}..{END_BOUND}) for {len(pending)} pending symbols "
        f"(already cached: {len(already_done)})..."
    )
    t0 = time.time()
    all_rows = []
    done = 0

    with ThreadPoolExecutor(max_workers=4) as pool:
        futures = {pool.submit(fetch_symbol_history, sym): sym for sym in pending}
        for fut in as_completed(futures):
            done += 1
            try:
                rows = fut.result()
                all_rows.extend(rows)
            except Exception as e:
                logger.warning(f"Failed {futures[fut]}: {e}")
            if done % 100 == 0 or done == len(pending):
                logger.info(f"Progress: {done}/{len(pending)} symbols ({len(all_rows):,} new rows, {time.time()-t0:.1f}s)")

    if not all_rows and existing_df is None:
        raise RuntimeError("No historical rows fetched from nse-bhavcopy MCP")

    new_df = pd.DataFrame(all_rows) if all_rows else pd.DataFrame()
    df = pd.concat([existing_df, new_df], ignore_index=True) if existing_df is not None else new_df
    df = df.drop_duplicates(subset=["symbol", "date", "series"]).sort_values(["symbol", "date"]).reset_index(drop=True)
    OUT_PARQUET.parent.mkdir(parents=True, exist_ok=True)
    df.to_parquet(OUT_PARQUET, index=False)
    logger.info(
        f"Saved {OUT_PARQUET.name}: {len(df):,} rows, {df['symbol'].nunique()} symbols, "
        f"{df['date'].min()}..{df['date'].max()} in {time.time()-t0:.1f}s"
    )


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description="5-Year Chart History MCP Backfill")
    parser.add_argument("--limit", type=int, default=0, help="Max pending symbols to backfill in this run (0 = all)")
    args = parser.parse_args()
    run_backfill(limit=args.limit)
