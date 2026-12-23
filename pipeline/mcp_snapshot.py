"""
3:40 PM / Mid-Day NSE cm-market MCP Snapshot Updater.

Fetches near-live equity quotes & index snapshots from NSE's official
`https://mcp.nseindia.in/cmmkt/mcp` server, merges today's session into
the processed parquet files (only if today's official Bhavcopy is not yet
present in `data/raw/bhavcopy/`), and regenerates `public/data/data.json`
and `public/data/charts/{LETTER}.json`.

Usage:
    python3 -m pipeline.mcp_snapshot
"""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
import json
import logging
from pathlib import Path
import re
import pandas as pd
import requests

from pipeline.config import (
    RAW_BHAVCOPY_DIR,
    PARQUET_ALL_OHLC,
)
from pipeline.manas_generator import build_data_json

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("NSE_MCP_Snapshot")

CM_MCP_URL = "https://mcp.nseindia.in/cmmkt/mcp"
PARQUET_INDICES = PARQUET_ALL_OHLC.parent / "indices_history.parquet"
PARQUET_NIFTY50 = PARQUET_ALL_OHLC.parent / "nifty50_history.parquet"


def call_cm_mcp(tool_name: str, arguments: dict) -> dict:
    resp = requests.post(
        CM_MCP_URL,
        json={
            "jsonrpc": "2.0",
            "id": 1,
            "method": "tools/call",
            "params": {"name": tool_name, "arguments": arguments},
        },
        headers={
            "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream",
            "User-Agent": "NSE-Breadth-Ledger/1.0",
        },
        timeout=20,
    )
    resp.raise_for_status()
    raw = resp.text
    for line in raw.splitlines():
        if line.startswith("data:"):
            raw = line[5:].strip()
            break
    rpc = json.loads(raw)
    content = rpc.get("result", {}).get("content", [])
    txt = "\n".join(c.get("text", "") for c in content if c.get("type") == "text")
    return json.loads(txt)


def parse_nse_date(ts: str) -> str:
    m = re.match(r"^\s*(\d{2}-[A-Za-z]{3}-\d{4})", ts or "")
    if not m:
        raise ValueError(f"Unrecognized nseTimestamp: {ts}")
    return datetime.strptime(m.group(1), "%d-%b-%Y").strftime("%Y-%m-%d")


def fetch_letter_stocks(letter: str) -> list:
    data = call_cm_mcp("cm_get_equity_stocks", {"limit": 500, "symbolFilter": letter})
    return data.get("stocks", [])


def run_mcp_snapshot(force: bool = False) -> bool:
    logger.info("Fetching live indices from NSE cm-market MCP...")
    idx_payload = call_cm_mcp("cm_get_live_indices", {"group": "all", "nameFilter": ""})
    nse_ts = idx_payload.get("nseTimestamp", "")
    session_date = parse_nse_date(nse_ts)
    logger.info(f"NSE cm-market session date: {session_date} ({nse_ts})")

    # Never overwrite if official Bhavcopy CSV already exists for this date
    y, m, d = session_date.split("-")
    official_csv = RAW_BHAVCOPY_DIR / y / m / f"BhavCopy_NSE_CM_{y}{m}{d}.csv"
    if official_csv.exists() and not force:
        logger.info(f"Official Bhavcopy already exists for {session_date} ({official_csv.name}); skipping MCP snapshot.")
        return False

    logger.info("Fetching NSE equity stocks (A-Z) from cm-market MCP...")
    stock_map = {}
    with ThreadPoolExecutor(max_workers=6) as pool:
        for stocks in pool.map(fetch_letter_stocks, "ABCDEFGHIJKLMNOPQRSTUVWXYZ"):
            for s in stocks:
                sym = str(s.get("symbol") or "").strip().upper()
                ltp = float(s.get("lastTradedPrice") or 0)
                if sym and ltp > 0:
                    stock_map[sym] = s

    logger.info(f"Fetched {len(stock_map)} active EQ stocks from cm-market MCP.")
    if len(stock_map) < 500:
        raise RuntimeError(f"Too few stocks returned from cm-market MCP ({len(stock_map)})")

    # 1. Update daily_ohlc.parquet
    ohlc_df = pd.read_parquet(PARQUET_ALL_OHLC)
    isin_map = (
        ohlc_df.dropna(subset=["isin"])
        .drop_duplicates(subset=["symbol"], keep="last")
        .set_index("symbol")["isin"]
        .to_dict()
        if "isin" in ohlc_df.columns
        else {}
    )
    tracked_symbols = set(ohlc_df["symbol"].unique()) | set(stock_map.keys())

    new_rows = []
    for sym, s in stock_map.items():
        if sym not in tracked_symbols:
            continue
        ltp = float(s.get("lastTradedPrice") or 0)
        new_rows.append(
            {
                "date": session_date,
                "symbol": sym,
                "series": str(s.get("series") or "EQ"),
                "open": float(s.get("openPrice") or ltp),
                "high": float(s.get("highPrice") or ltp),
                "low": float(s.get("lowPrice") or ltp),
                "close": ltp,
                "prev_close": float(s.get("preClosePrice") or ltp),
                "volume": int(s.get("volume") or 0),
                # cm-market `value` is in INR Crores; daily_ohlc stores INR Rupees
                "value": float(s.get("value") or 0) * 1e7,
                "isin": isin_map.get(sym, ""),
            }
        )

    new_ohlc_df = pd.DataFrame(new_rows)
    ohlc_df = ohlc_df[ohlc_df["date"] != session_date]
    ohlc_df = pd.concat([ohlc_df, new_ohlc_df], ignore_index=True)
    ohlc_df = ohlc_df.sort_values(["symbol", "date"]).reset_index(drop=True)
    ohlc_df.to_parquet(PARQUET_ALL_OHLC, index=False)
    logger.info(f"Updated {PARQUET_ALL_OHLC.name} with {len(new_ohlc_df)} rows for {session_date}.")

    # 2. Update indices_history.parquet & nifty50_history.parquet
    flat_indices = {}
    for arr in (idx_payload.get("indices") or {}).values():
        for item in arr or []:
            name = str(item.get("indexName") or "").strip()
            if name and item.get("last") is not None:
                flat_indices[name] = item

    if PARQUET_INDICES.exists() and flat_indices:
        idx_df = pd.read_parquet(PARQUET_INDICES)
        idx_df = idx_df[idx_df["date"] != session_date]

        # Map uppercase cm-market index names back to canonical Title-Case names in indices_history.parquet
        upper_to_canonical = {
            str(n).strip().upper(): str(n).strip()
            for n in idx_df["index_name"].dropna().unique()
        }
        upper_to_canonical.setdefault("NIFTY HEALTHCARE", "Nifty Healthcare Index")

        # Carry forward latest P/E and P/B per index
        latest_pe_pb = (
            idx_df.sort_values("date")
            .drop_duplicates(subset=["index_name"], keep="last")
            .set_index("index_name")[["pe", "pb"]]
            .to_dict("index")
        )

        idx_rows = []
        for raw_name, item in flat_indices.items():
            canonical = upper_to_canonical.get(raw_name.strip().upper())
            if not canonical:
                continue
            prev_vals = latest_pe_pb.get(canonical, {})
            idx_rows.append(
                {
                    "date": session_date,
                    "index_name": canonical,
                    "close": float(item.get("last") or 0),
                    "chg_1d": round(float(item.get("percChange") or 0), 2),
                    "pe": prev_vals.get("pe"),
                    "pb": prev_vals.get("pb"),
                }
            )
        if idx_rows:
            idx_df = pd.concat([idx_df, pd.DataFrame(idx_rows)], ignore_index=True)
        idx_df.to_parquet(PARQUET_INDICES, index=False)
        logger.info(f"Updated {PARQUET_INDICES.name} with {len(idx_rows)} canonical indices for {session_date}.")

    if PARQUET_NIFTY50.exists() and "NIFTY 50" in flat_indices:
        n50_df = pd.read_parquet(PARQUET_NIFTY50)
        n50_close = float(flat_indices["NIFTY 50"]["last"])
        n50_df = n50_df[n50_df["date"] != session_date]
        n50_df = pd.concat(
            [n50_df, pd.DataFrame([{"date": session_date, "close": n50_close}])],
            ignore_index=True,
        )
        n50_df = n50_df.sort_values("date").reset_index(drop=True)
        n50_df.to_parquet(PARQUET_NIFTY50, index=False)
        logger.info(f"Updated {PARQUET_NIFTY50.name} (NIFTY 50 = {n50_close}) for {session_date}.")

    # 3. Regenerate data.json and public/data/charts/*.json
    build_data_json()
    logger.info("Regenerated dashboard data.json and chart chunks successfully.")
    return True


if __name__ == "__main__":
    import sys

    force_flag = "--force" in sys.argv
    run_mcp_snapshot(force=force_flag)
