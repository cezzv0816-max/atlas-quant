#!/usr/bin/env python3
"""Zero-API-Key Binance Futures public market-data feed -> Atlas Risk Cockpit snapshot.

100% Python 3.10+ standard library (zero pip install, no API key required).
Fetches live public 4h & 15m klines from Binance USDT-M Futures, computes
4h EMA200 regime + 20-bar Donchian trigger rails, and writes a live JSON
snapshot compatible with Atlas Risk Cockpit's adapter/SCHEMA.md.

Usage:
    python examples/binance_public_feed.py
    python examples/binance_public_feed.py --symbols BTCUSDT,ETHUSDT,SOLUSDT,BNBUSDT
"""
from datetime import datetime, timezone
import argparse
import json
import urllib.request

FAPI_BASE = "https://fapi.binance.com"


def _get_json(path: str):
    req = urllib.request.Request(
        f"{FAPI_BASE}{path}",
        headers={"User-Agent": "atlas-risk-cockpit-open-feed/1.0"},
    )
    with urllib.request.urlopen(req, timeout=8) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _ema(values, period: int):
    if not values:
        return None
    k = 2.0 / (period + 1.0)
    val = float(values[0])
    for v in values[1:]:
        val = float(v) * k + val * (1.0 - k)
    return val


def fetch_symbol_context(sym: str):
    k4 = _get_json(f"/fapi/v1/klines?symbol={sym}&interval=4h&limit=210")
    closes = [float(x[4]) for x in k4]
    highs = [float(x[2]) for x in k4]
    lows = [float(x[3]) for x in k4]
    last_close = closes[-1]
    ema50 = _ema(closes, 50)
    ema200 = _ema(closes, 200)
    ch_hi = max(highs[-21:-1])
    ch_lo = min(lows[-21:-1])
    above = last_close > ema200
    pair = f"{sym[:-4]}/USDT:USDT" if sym.endswith("USDT") else sym
    return {
        "pair": pair,
        "symbol": sym,
        "price": round(last_close, 4),
        "ema50_4h": round(ema50, 4),
        "ema200_4h": round(ema200, 4),
        "regime": "ABOVE_EMA200" if above else "BELOW_EMA200",
        "donchian_20_high": round(ch_hi, 4),
        "donchian_20_low": round(ch_lo, 4),
        "watch_side": "WATCH_LONG" if above else "WATCH_SHORT",
    }


def main():
    ap = argparse.ArgumentParser(description="Live public Binance Futures feed for Atlas Risk Cockpit")
    ap.add_argument("--symbols", default="BTCUSDT,ETHUSDT,SOLUSDT", help="Comma-separated Binance Futures symbols")
    ap.add_argument("--out", default="atlas_public_market.json", help="Output JSON snapshot path")
    args = ap.parse_args()

    symbols = [s.strip().upper() for s in args.symbols.split(",") if s.strip()]
    rows = [fetch_symbol_context(s) for s in symbols]
    payload = {
        "schema": "atlas_public_market_v1",
        "captured_at": datetime.now(timezone.utc).isoformat(),
        "source": "binance_usdm_public_klines",
        "api_key_required": False,
        "rows": rows,
    }
    with open(args.out, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False, indent=2)
    print(f"Captured {len(rows)} live symbols -> {args.out}")
    for r in rows:
        print(f"  {r['pair']:14s} px={r['price']:<10} ema200={r['ema200_4h']:<10} {r['watch_side']}")


if __name__ == "__main__":
    main()
