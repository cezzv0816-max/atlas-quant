"""Atlas Terminal — Standalone Demo & Adapter v1 Reference Server (Zero Live Dependencies).

Run locally:
    python E:\\AtlasProduct\\adapter\\demo_server.py
Open:
    http://127.0.0.1:8899/          (Galaxy Portal)
    http://127.0.0.1:8899/#console  (Main Terminal Console)
"""
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit
import copy
import json
import mimetypes
import pathlib
import random

ROOT = pathlib.Path(__file__).resolve().parent.parent
WEB_DIR = ROOT / 'web'
BRANDING_PATH = ROOT / 'config' / 'branding.json'

DEMO_PAIRS = [
    ('BTC/USDT:USDT', 94200.0, 91800.0, 'WATCH_LONG'),
    ('ETH/USDT:USDT', 3240.0, 3310.0, 'WATCH_SHORT'),
    ('SOL/USDT:USDT', 198.5, 196.2, 'COOLING'),
    ('XAU/USDT:USDT', 2745.0, 2690.0, 'HOLDING'),
    ('XAG/USDT:USDT', 31.8, 31.5, 'COOLING'),
    ('CL/USDT:USDT', 71.2, 72.1, 'EMA200_BLOCKED'),
    ('BZ/USDT:USDT', 74.8, 75.4, 'EMA200_BLOCKED'),
    ('NATGAS/USDT:USDT', 3.42, 3.38, 'COOLING'),
    ('NVDA/USDT:USDT', 142.6, 138.4, 'WATCH_LONG'),
    ('AMD/USDT:USDT', 146.2, 148.0, 'COOLING'),
    ('MU/USDT:USDT', 108.4, 111.2, 'WATCH_SHORT'),
    ('SKHY/USDT:USDT', 136.0, 134.5, 'COOLING'),
    ('SNDK/USDT:USDT', 88.5, 96.0, 'WATCH_SHORT'),
    ('INTC/USDT:USDT', 24.8, 25.1, 'COOLING'),
    ('MRVL/USDT:USDT', 112.4, 109.8, 'HOLDING'),
    ('AAPL/USDT:USDT', 238.5, 232.0, 'WATCH_LONG'),
    ('GOOGL/USDT:USDT', 184.2, 181.5, 'COOLING'),
    ('AMZN/USDT:USDT', 224.8, 226.0, 'HOLDING'),
    ('META/USDT:USDT', 612.0, 598.0, 'WATCH_LONG'),
    ('TSLA/USDT:USDT', 392.0, 368.0, 'WATCH_LONG'),
    ('PLTR/USDT:USDT', 74.2, 68.5, 'WATCH_LONG'),
    ('TEM/USDT:USDT', 54.6, 55.2, 'COOLING'),
    ('MSTR/USDT:USDT', 385.0, 390.0, 'COOLING'),
    ('TENCENT/USDT:USDT', 54.2, 53.8, 'COOLING'),
    ('QQQ/USDT:USDT', 524.0, 521.0, 'STANDBY'),
    ('SPY/USDT:USDT', 606.0, 602.0, 'STANDBY'),
]


def _make_bars(base_price: float, n: int = 96, step_min: int = 15, seed: int = 42) -> list[list[float]]:
    rng = random.Random(seed)
    now = datetime.now(timezone.utc).replace(second=0, microsecond=0)
    out = []
    px = base_price * 0.985
    for i in range(n):
        ts = int((now - timedelta(minutes=(n - i) * step_min)).timestamp() * 1000)
        drift = (base_price - px) * 0.045
        vol = base_price * 0.0042
        o = px
        c = max(0.01, o + drift + rng.uniform(-vol, vol))
        h = max(o, c) + rng.uniform(0, vol * 0.65)
        l = max(0.01, min(o, c) - rng.uniform(0, vol * 0.65))
        out.append([ts, round(o, 4), round(h, 4), round(l, 4), round(c, 4), round(rng.uniform(120, 950), 2)])
        px = c
    if out:
        last = out[-1]
        last[4] = round(base_price, 4)
        last[2] = round(max(last[2], base_price), 4)
        last[3] = round(min(last[3], base_price), 4)
    return out


def build_indicator_observation(frames: dict, now_iso: str) -> dict:
    obs_frames = {}
    for tf in ('5m', '15m', '1h', '4h'):
        pts = ((frames.get(tf) or {}).get('points')) or []
        if len(pts) < 14:
            continue
        window = pts[-14:]
        hi = max(b[2] for b in window)
        lo = min(b[3] for b in window)
        c_now = window[-1][4]
        c_prev = window[0][4]
        span = max(1e-9, hi - lo)
        osc = max(0.05, min(0.95, (c_now - lo) / span))
        chg_pct = (c_now - c_prev) / max(1e-9, c_prev) * 100.0
        dom = 'UP' if chg_pct > 0.22 else ('DOWN' if chg_pct < -0.22 else 'FLAT')
        obs_frames[tf] = {
            'status': 'OBSERVED',
            'values': {
                'momentum_bias': {'status': 'OBSERVED', 'dominant': dom},
                'two_pole': {'status': 'OBSERVED', 'oscillator': round(osc, 3)},
            },
        }
    return {'as_of': now_iso, 'frames': obs_frames}


def filter_workspace_status(st: dict, pair: str | None) -> dict:
    if not pair:
        return st
    rows = (st.get('market_series') or {}).get('rows') or []
    matched = [r for r in rows if r.get('pair') == pair]
    if not matched:
        return st
    out = dict(st)
    row_copy = copy.copy(matched[0])
    row_copy['history_loaded'] = True
    out['market_series'] = {'rows': [row_copy]}
    return out


def _build_status(pair_filter: str | None = None):
    now = datetime.now(timezone.utc)
    now_iso = now.isoformat()
    ms_rows, an_rows = [], []
    for idx, (pair, px, ema200, stg) in enumerate(DEMO_PAIRS):
        bars5m = _make_bars(px, 96, 5, seed=50 + idx)
        bars15 = _make_bars(px, 96, 15, seed=100 + idx)
        bars1h = _make_bars(px, 96, 60, seed=150 + idx)
        bars4h = _make_bars(px, 80, 240, seed=200 + idx)
        atr = round(px * 0.014, 4)
        trig_l = round(px * 1.018, 4)
        trig_s = round(px * 0.982, 4)
        frames = {
            '5m': {'latest_point': {'close': px, 'ts': bars5m[-1][0]}, 'points': bars5m, 'bars': bars5m},
            '15m': {'latest_point': {'close': px, 'ts': bars15[-1][0]}, 'points': bars15, 'bars': bars15},
            '1h': {'latest_point': {'close': px, 'ts': bars1h[-1][0]}, 'points': bars1h, 'bars': bars1h},
            '4h': {'latest_point': {'close': px, 'ts': bars4h[-1][0], 'ema60': ema200}, 'points': bars4h, 'bars': bars4h},
        }
        ms_rows.append(dict(
            pair=pair,
            frames=frames,
            indicator_observation=build_indicator_observation(frames, now_iso),
            news={'state': 'PASS'},
        ))
        an_rows.append(dict(
            pair=pair,
            status='OBSERVED',
            direction='long' if px >= ema200 else 'short',
            reason_code='MODEL_HOLD_NO_PYRAMIDING' if stg == 'HOLDING' else 'NO_NEW_PERSISTED_EVENT',
            levels=[
                {'kind': 'TREND', 'label': 'ema50', 'timeframe': '4h', 'price': str(round((px + ema200) / 2, 4))},
                {'kind': 'TREND', 'label': 'ema200', 'timeframe': '4h', 'price': str(ema200)},
            ],
            strategy_context={
                'model_context': {'atr14': str(atr), 'trend_direction': 'long' if px >= ema200 else 'short'},
                'active_routes': {
                    'donchian_4h': {
                        'stage': stg, 'close_4h': str(px), 'ema200': str(ema200),
                        'trigger_long': str(trig_l), 'trigger_short': str(trig_s),
                        'hi': str(round(px * 1.015, 4)), 'lo': str(round(px * 0.985, 4)),
                        'buffer_atr': '0.08',
                    }
                },
            },
        ))

    total_n = len(DEMO_PAIRS)
    payload = dict(
        schema='atlas_next_console_v1',
        captured_at=now_iso,
        mode='DEMO',
        display_only=True,
        release={'release': 'atlas-terminal-demo', 'release_tag': 'v1.0-demo'},
        service={'ActiveState': 'active', 'SubState': 'running', 'MainPID': 'DEMO', 'NRestarts': 0},
        collection_timing={
            'total_ms': 420.0,
            'recent_loop_ms': [410, 435, 398, 420, 445, 412, 405, 430, 418, 422, 409, 420],
        },
        commission_coverage={
            'status': 'COMPLETE', 'complete': True,
            'covered': total_n, 'requested': total_n, 'total': total_n,
            'completed_at': now_iso,
        },
        engine={
            'open_trades': [
                {'pair': 'XAU/USDT:USDT', 'side': 'long', 'count': 1},
                {'pair': 'MRVL/USDT:USDT', 'side': 'long', 'count': 1},
                {'pair': 'AMZN/USDT:USDT', 'side': 'short', 'count': 1},
            ],
            'open_orders': [],
            'stored_unresolved_submission_count': 0,
            'recent_decision_trail': {
                'rows': [
                    {'pair': 'ETH/USDT:USDT', 'state': 'BLOCKED', 'reason': 'ENTRY_STOP_TOO_WIDE_CHASE_GUARD', 'at': (now - timedelta(hours=1)).isoformat()},
                    {'pair': 'SOL/USDT:USDT', 'state': 'SKIPPED', 'reason': 'EMA200_ENTANGLED_COOLDOWN', 'at': (now - timedelta(hours=2)).isoformat()},
                    {'pair': 'XAU/USDT:USDT', 'state': 'ADOPTED', 'price': 2710.0, 'stop': 2665.0, 'at': (now - timedelta(hours=6)).isoformat()},
                ]
            },
        },
        operator_summary={
            'position_exposure': {
                'status': 'COMPLETE', 'position_count': 3, 'flat': False,
                'rows': [
                    {'pair': 'XAU/USDT:USDT', 'symbol': 'XAUUSDT', 'direction': 'LONG', 'signed_quantity': '0.05', 'mark_price': '2745.0', 'exchange_stop_price': '2665.0'},
                    {'pair': 'MRVL/USDT:USDT', 'symbol': 'MRVLUSDT', 'direction': 'LONG', 'signed_quantity': '1.0', 'mark_price': '112.4', 'exchange_stop_price': '106.8'},
                    {'pair': 'AMZN/USDT:USDT', 'symbol': 'AMZNUSDT', 'direction': 'SHORT', 'signed_quantity': '-0.5', 'mark_price': '224.8', 'exchange_stop_price': '232.0'},
                ],
            },
            'account_balance': {'assets': [{'asset': 'USDT', 'walletBalance': '10000.00', 'availableBalance': '8450.00', 'marginBalance': '10120.00'}]},
        },
        health_alerts={
            'checks': [{'id': 'market', 'state': 'normal', 'code': 'HEALTHY', 'checked_at': now_iso}],
            'events': [],
            'protection_observation': {
                'rows': [
                    {'pair': 'XAU/USDT:USDT', 'hard_parent': {'trigger_price': '2665.0', 'status': 'VERIFIED'}},
                    {'pair': 'MRVL/USDT:USDT', 'hard_parent': {'trigger_price': '106.8', 'status': 'VERIFIED'}},
                    {'pair': 'AMZN/USDT:USDT', 'hard_parent': {'trigger_price': '232.0', 'status': 'VERIFIED'}},
                ]
            },
        },
        host_metrics={'cpu_cores': 4, 'cpu_total_pct': 24.5, 'cpu_per_core_pct': [22, 28, 21, 27], 'owner_cpu_pct': 14.2, 'worker_cpu_pct': 4.1, 'mem_used_gb': 1.4, 'mem_total_gb': 8.0, 'mem_used_pct': 17.5},
        market_series={'rows': ms_rows},
        analysis={'rows': an_rows},
        holding_exit_policies={'XAU/USDT:USDT': 'net-postfill-structure-v1', 'BTC/USDT:USDT': 'native-quote-target-v1'},
    )
    return filter_workspace_status(payload, pair_filter)


def _build_analytics():
    now = datetime.now(timezone.utc)
    samples = [
        (101, 'BTC/USDT:USDT', 'LONG', -0.85, -1.70, '交易所硬止损', 'TRIAL_COST', '试错成本 (Trial Cost)', 'BTC tests 4h breakout into macro resistance'),
        (102, 'NVDA/USDT:USDT', 'LONG', -0.92, -1.85, '假破位提前离场', 'TRIAL_COST', '试错成本 (Trial Cost)', None),
        (103, 'TSLA/USDT:USDT', 'LONG', +6.40, +11.20, '移动止盈', 'TREND_CAPTURED', '单边捕获 (Trend Captured)', 'Tesla FSD rollout accelerates institutional flow'),
        (104, 'XAU/USDT:USDT', 'LONG', +3.85, +6.40, '移动止盈', 'TREND_CAPTURED', '单边捕获 (Trend Captured)', 'Gold breaks 40-bar channel ahead of CPI print'),
        (105, 'ETH/USDT:USDT', 'SHORT', -1.10, -2.10, '假破位提前离场', 'TRIAL_COST', '试错成本 (Trial Cost)', None),
        (106, 'PLTR/USDT:USDT', 'LONG', +5.20, +9.10, '移动止盈', 'TREND_CAPTURED', '单边捕获 (Trend Captured)', 'Enterprise AI contract expansion boosts momentum'),
        (107, 'CL/USDT:USDT', 'LONG', +1.15, +2.05, '策略自动离场', 'SMALL_WIN', '波段小盈 (Small Gain)', None),
        (108, 'META/USDT:USDT', 'LONG', -0.78, -1.55, '交易所硬止损', 'TRIAL_COST', '试错成本 (Trial Cost)', None),
        (109, 'BTC/USDT:USDT', 'LONG', +7.10, +12.80, '移动止盈', 'TREND_CAPTURED', '单边捕获 (Trend Captured)', 'BTC reclaims prior breakout level on high volume'),
    ]
    curve = [{'t': (now - timedelta(days=18)).isoformat(), 'pct': 0.0, 'dd_pct': 0.0, 'trade_id': 0, 'sym': 'INIT'}]
    cum = 0.0
    peak = 0.0
    max_dd = 0.0
    closed_out = []
    for idx, (tid, pair, side, acct_pct, price_pct, ex_lbl, tag, elbl, news) in enumerate(samples):
        cum = round(cum + acct_pct, 2)
        if cum > peak:
            peak = cum
        dd = round(peak - cum, 2)
        if dd > max_dd:
            max_dd = dd
        dt = now - timedelta(days=(len(samples) - idx) * 2)
        sym = pair.split('/')[0]
        curve.append({'t': dt.isoformat(), 'pct': cum, 'dd_pct': -dd, 'trade_id': tid, 'sym': sym})
        closed_out.append(dict(
            id=tid, pair=pair, sym=sym, side=side,
            open_date=(dt - timedelta(hours=18)).isoformat(), close_date=dt.isoformat(), hold_hours=18.0,
            price_pct=price_pct, acct_pct=acct_pct, exit_reason='demo', exit_label=ex_lbl,
            expectation_tag=tag, expectation_label=elbl, news_hint=news,
        ))
    return dict(
        schema='atlas_console_analytics_v1',
        checked_at=now.isoformat(),
        display_only=True,
        metrics=dict(
            cum_return_pct=cum, max_drawdown_pct=-max_dd, win_rate_pct=55.6,
            payoff_ratio=5.19, profit_factor=6.49, fee_cost_pct=0.82,
            total_closed=len(samples), trend_captured_count=4, small_win_count=1, trial_cost_count=4,
        ),
        equity_curve=curve,
        closed_trades=list(reversed(closed_out)),
        open_positions=[
            {'id': 110, 'pair': 'XAU/USDT:USDT', 'sym': 'XAU', 'side': 'LONG', 'amount': 0.05, 'open_rate': 2710.0, 'stop_loss': 2665.0},
            {'id': 111, 'pair': 'MRVL/USDT:USDT', 'sym': 'MRVL', 'side': 'LONG', 'amount': 1.0, 'open_rate': 110.2, 'stop_loss': 106.8},
            {'id': 112, 'pair': 'AMZN/USDT:USDT', 'sym': 'AMZN', 'side': 'SHORT', 'amount': 0.5, 'open_rate': 227.4, 'stop_loss': 232.0},
        ],
    )


def _build_news():
    now = datetime.now(timezone.utc)
    return dict(
        schema='atlas_news_workbench_v1',
        status='AVAILABLE',
        checked_at=now.isoformat(),
        display_only=True,
        counts={'pass_': 12, 'watch': 2, 'veto': 1, 'confirmed': 10, 'partial': 2},
        events=[
            {
                'event_id': 'demo-fomc-1',
                'use_state': 'CURRENT_RESEARCH_CANDIDATE',
                'title': '[Macro Gate] FOMC Rate Decision in 24h — Pre-meeting entry blackout armed',
                'records': [{'source': 'us_fed_official_news', 'title': '【宏观风控预警】FOMC 利率决议临近，系统已启动会前新开仓黑窗保护', 'published_at': (now - timedelta(minutes=25)).isoformat(), 'status': 'confirmed'}],
                'mappings': [{'symbol': 'SPY', 'pair': 'SPY/USDT:USDT'}, {'symbol': 'BTC', 'pair': 'BTC/USDT:USDT'}],
            },
            {
                'event_id': 'demo-earn-2',
                'use_state': 'CURRENT_RESEARCH_CANDIDATE',
                'title': '[Earnings Gate] Major Semiconductor Earnings Window ±24h Active',
                'records': [{'source': 'yahoo_finance_ticker_rss', 'title': '【财报门禁预警】半导体龙头财报窗口 ±24h 生效，相关标的自动暂停新开仓', 'published_at': (now - timedelta(hours=2)).isoformat(), 'status': 'confirmed'}],
                'mappings': [{'symbol': 'MU', 'pair': 'MU/USDT:USDT'}, {'symbol': 'NVDA', 'pair': 'NVDA/USDT:USDT'}],
            },
        ],
        calendar=[
            {'title': 'FOMC Interest Rate Decision', 'pub_time': (now + timedelta(hours=24)).isoformat(), 'star': 5},
            {'event_type': 'earnings_release_schedule', 'symbol': 'MUUSDT', 'start_date': (now + timedelta(days=9)).isoformat()},
        ],
    )


class DemoHandler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        pass

    def _send_json(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        sp = urlsplit(self.path)
        path = sp.path
        qs = parse_qs(sp.query)
        if path == '/api/branding':
            return self._send_json(json.loads(BRANDING_PATH.read_text(encoding='utf-8')))
        if path == '/api/status':
            pair_q = (qs.get('pair') or [None])[0] if (qs.get('view') or [''])[0] == 'workspace' else None
            return self._send_json(_build_status(pair_q))
        if path == '/api/analytics':
            return self._send_json(_build_analytics())
        if path == '/api/news-workbench':
            return self._send_json(_build_news())
        if path == '/api/commission-coverage':
            n = len(DEMO_PAIRS)
            return self._send_json({'commission_coverage': {'status': 'COMPLETE', 'complete': True, 'covered': n, 'requested': n, 'total': n, 'completed_at': datetime.now(timezone.utc).isoformat()}})
        if path == '/api/health':
            return self._send_json({'status': 'READY', 'mode': 'DEMO', 'display_only': True})

        rel = 'index.html' if path == '/' else path.lstrip('/')
        target = (WEB_DIR / rel).resolve()
        if not str(target).startswith(str(WEB_DIR.resolve())) or not target.is_file():
            self.send_error(404)
            return
        data = target.read_bytes()
        ctype, _ = mimetypes.guess_type(str(target))
        self.send_response(200)
        self.send_header('Content-Type', ctype or 'application/octet-stream')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)


if __name__ == '__main__':
    import os
    host = os.environ.get('ATLAS_HOST', '127.0.0.1')
    port = int(os.environ.get('ATLAS_PORT', '8899'))
    srv = ThreadingHTTPServer((host, port), DemoHandler)
    print(f'Atlas Risk Cockpit running at http://{host}:{port}/ (#console for main view)')
    srv.serve_forever()
