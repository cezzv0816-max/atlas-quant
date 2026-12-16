#!/usr/bin/env python3
"""Minimal read-only Freqtrade REST -> Atlas Risk Cockpit JSON Adapter bridge.

Zero third-party dependencies (Python 3.10+ stdlib only).
Connects to a local Freqtrade API (read-only endpoints /status and /balance)
and emits an Atlas Risk Cockpit status snapshot compatible with adapter/SCHEMA.md.

Usage:
    FREQTRADE_URL=http://127.0.0.1:8080 FREQTRADE_USER=ft FREQTRADE_PASS=secret \
      python examples/freqtrade_bridge.py
"""
from datetime import datetime, timezone
import base64
import json
import os
import urllib.request

FT_URL = os.environ.get("FREQTRADE_URL", "http://127.0.0.1:8080").rstrip("/")
FT_USER = os.environ.get("FREQTRADE_USER", "")
FT_PASS = os.environ.get("FREQTRADE_PASS", "")
OUT_PATH = os.environ.get("ATLAS_SNAPSHOT_OUT", "atlas_live_snapshot.json")


def _ft_get(path: str):
    req = urllib.request.Request(f"{FT_URL}{path}")
    if FT_USER and FT_PASS:
        token = base64.b64encode(f"{FT_USER}:{FT_PASS}".encode()).decode("ascii")
        req.add_header("Authorization", f"Basic {token}")
    with urllib.request.urlopen(req, timeout=5) as resp:
        return json.loads(resp.read().decode("utf-8"))


def build_snapshot():
    open_trades = _ft_get("/api/v1/status")
    balance = _ft_get("/api/v1/balance")
    positions = []
    for t in open_trades if isinstance(open_trades, list) else []:
        pair = t.get("pair", "")
        is_short = bool(t.get("is_short"))
        qty = float(t.get("amount") or 0.0)
        mark = float(t.get("current_rate") or t.get("open_rate") or 0.0)
        signed_qty = -abs(qty) if is_short else abs(qty)
        positions.append({
            "pair": pair,
            "symbol": pair.split("/")[0] if "/" in pair else pair,
            "direction": "SHORT" if is_short else "LONG",
            "signed_quantity": str(signed_qty),
            "mark_price": str(mark),
            "net_notional": str(round(signed_qty * mark, 4)),
            "exchange_stop_price": t.get("stop_loss_abs"),
            "quote_currency": "USDT",
            "settlement_currency": "USDT",
        })
    return {
        "schema": "atlas_console_snapshot_v1",
        "captured_at": datetime.now(timezone.utc).isoformat(),
        "mode": "READ_ONLY_BRIDGE",
        "operator_summary": {
            "account_balance": {
                "total_wallet_balance": balance.get("total"),
                "currency": balance.get("stake", "USDT"),
            },
            "position_exposure": {
                "status": "COMPLETE",
                "position_count": len(positions),
                "rows": positions,
            },
        },
        "engine": {
            "open_trades": [
                {"pair": p["pair"], "side": p["direction"].lower(), "count": 1}
                for p in positions
            ]
        },
    }


if __name__ == "__main__":
    snap = build_snapshot()
    with open(OUT_PATH, "w", encoding="utf-8") as fh:
        json.dump(snap, fh, ensure_ascii=False, indent=2)
    print(f"Wrote {len(snap['engine']['open_trades'])} open positions to {OUT_PATH}")
