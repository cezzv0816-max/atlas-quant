"""Atlas Intel Bot — Macro Catalyst, FOMC & Earnings Gate Alert Pusher (Telegram & Discord).

Pushes high-signal risk intelligence (never golden-cross spam) from any Atlas Adapter v1
endpoint or local JSON feed. Designed as both an open-source GitHub lead-magnet and a
self-hosted private bot for Macro Intelligence tier users.

Usage:
    python bot.py --dry-run
    ATLAS_API_BASE=http://127.0.0.1:8899 TG_BOT_TOKEN=... TG_CHAT_ID=... python bot.py
"""
from datetime import datetime, timezone
import argparse
import hashlib
import json
import os
import pathlib
import time
import urllib.request

CACHE_PATH = pathlib.Path(os.environ.get('ATLAS_BOT_CACHE', str(pathlib.Path(__file__).with_name('sent_cache.json'))))
API_BASE = os.environ.get('ATLAS_API_BASE', 'http://127.0.0.1:8899').rstrip('/')
LANDING_URL = os.environ.get('ATLAS_LANDING_URL', 'https://terminal.example.com')


def _get_json(url: str) -> dict:
    with urllib.request.urlopen(url, timeout=10) as resp:
        return json.loads(resp.read().decode('utf-8'))


def _load_cache() -> set:
    if not CACHE_PATH.exists():
        return set()
    try:
        return set(json.loads(CACHE_PATH.read_text(encoding='utf-8')))
    except Exception:
        return set()


def _save_cache(items: set) -> None:
    CACHE_PATH.write_text(json.dumps(sorted(items)[-500:], indent=2), encoding='utf-8')


def collect_alerts(api_base: str) -> list[tuple[str, str]]:
    """Build intelligence alerts for upcoming FOMC/macro events, ±24h earnings, and regime shifts."""
    alerts = []
    now = datetime.now(timezone.utc)
    news = _get_json(f'{api_base}/api/news-workbench?limit=20')
    status = _get_json(f'{api_base}/api/status?view=overview')

    # 1. Macro & Earnings Calendar Gates
    for row in (news.get('calendar') or []):
        title = str(row.get('title') or '').strip()
        sym = str(row.get('symbol') or '').replace('USDT', '').strip()
        ts_raw = row.get('pub_time') or row.get('start_date') or row.get('scheduled_at')
        if not ts_raw:
            continue
        try:
            dt = datetime.fromisoformat(str(ts_raw).replace('Z', '+00:00'))
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
        except Exception:
            continue
        hours = (dt - now).total_seconds() / 3600.0
        if sym and -1 <= hours <= 24:
            aid = hashlib.sha256(f'earn:{sym}:{dt.date()}'.encode()).hexdigest()[:16]
            msg = (
                f'⚠️ 【财报门禁预警】{sym} 财报窗口已进入 {max(0, round(hours, 1))}h 倒计时\n'
                f'当前波动率预期显著放大，Atlas 终端已自动触发 ±24h 新开仓锁仓避险保护。\n'
                f'🔗 Self-Hosted Terminal Demo: {LANDING_URL}'
            )
            alerts.append((aid, msg))
        elif title and any(k in title.upper() for k in ('FOMC', 'CPI', 'NONFARM', 'NFP', 'FED', 'BOJ')) and -0.5 <= hours <= 24:
            aid = hashlib.sha256(f'macro:{title}:{dt.date()}'.encode()).hexdigest()[:16]
            msg = (
                f'🏛️ 【宏观风控预警】{title} 将在约 {max(0, round(hours, 1))} 小时后公布\n'
                f'系统已开启会前黑窗防滑点保护，等待 4h EMA200 趋势结构重新确认。\n'
                f'🔗 Self-Hosted Terminal Demo: {LANDING_URL}'
            )
            alerts.append((aid, msg))

    # 2. High-Signal Catalyst Flashes
    for ev in (news.get('events') or [])[:5]:
        rec = (ev.get('records') or [{}])[0]
        headline = str(rec.get('title') or ev.get('title') or '').strip()
        if not headline:
            continue
        aid = hashlib.sha256(f'cat:{ev.get("event_id") or headline}'.encode()).hexdigest()[:16]
        syms = [m.get('symbol') for m in (ev.get('mappings') or []) if m.get('symbol')]
        tag = f'（关联：{", ".join(syms[:4])}）' if syms else ''
        msg = (
            f'📡 【宏观与新闻催化】{headline}{tag}\n'
            f'来源：{rec.get("source", "intel")} · 终端催化门禁已同步评估。\n'
            f'🔗 Self-Hosted Terminal Demo: {LANDING_URL}'
        )
        alerts.append((aid, msg))

    # 3. Market Regime Entanglement Summary (when >= 45% pairs entangled)
    an_rows = (status.get('analysis') or {}).get('rows') or []
    entangled = []
    for r in an_rows:
        st = (((r.get('strategy_context') or {}).get('active_routes') or {}).get('donchian_4h') or {}).get('stage')
        if st in ('COOLING', 'EMA200_BLOCKED'):
            entangled.append(str(r.get('pair', '')).split('/')[0])
    if an_rows and len(entangled) >= max(4, int(len(an_rows) * 0.45)):
        aid = hashlib.sha256(f'regime:{now.strftime("%Y-%m-%d")}:{len(entangled)}'.encode()).hexdigest()[:16]
        msg = (
            f'🛡️ 【市场态势 · 休眠保护模式】\n'
            f'当前 {len(an_rows)} 个多资产标的中 {len(entangled)} 个处于 4h EMA200 纠缠/冷却震荡区'
            f'（{", ".join(entangled[:8])}…），终端已自动过滤无效突破，降低横盘试错成本。\n'
            f'🔗 Self-Hosted Terminal Demo: {LANDING_URL}'
        )
        alerts.append((aid, msg))

    return alerts


def send_telegram(token: str, chat_id: str, text: str) -> None:
    payload = json.dumps({'chat_id': chat_id, 'text': text, 'disable_web_page_preview': True}).encode('utf-8')
    req = urllib.request.Request(
        f'https://api.telegram.org/bot{token}/sendMessage',
        data=payload, headers={'Content-Type': 'application/json'}, method='POST',
    )
    with urllib.request.urlopen(req, timeout=10) as resp:
        resp.read()


def send_discord(webhook_url: str, text: str) -> None:
    payload = json.dumps({'content': text}).encode('utf-8')
    req = urllib.request.Request(
        webhook_url, data=payload,
        headers={'Content-Type': 'application/json', 'User-Agent': 'AtlasIntelBot/1.0'}, method='POST',
    )
    with urllib.request.urlopen(req, timeout=10) as resp:
        resp.read()


def run_once(dry_run: bool = False) -> int:
    seen = _load_cache()
    alerts = collect_alerts(API_BASE)
    tg_token = os.environ.get('TG_BOT_TOKEN', '').strip()
    tg_chat = os.environ.get('TG_CHAT_ID', '').strip()
    dc_hook = os.environ.get('DISCORD_WEBHOOK_URL', '').strip()
    # Automatically read from local encrypted SecretVault when bundled inside Atlas Terminal
    if not (tg_token or dc_hook):
        try:
            import sys
            root_dir = pathlib.Path(__file__).resolve().parent.parent
            if (root_dir / 'core' / 'vault.py').exists():
                sys.path.insert(0, str(root_dir))
                from core.vault import SecretVault
                ncfg = SecretVault(root_dir / 'data').get_credentials('notify')
                raw_target = ncfg.get('tg_bot_token', '').strip()
                if raw_target.startswith('https://discord.com/api/webhooks/'):
                    dc_hook = raw_target
                else:
                    tg_token = raw_target
                    tg_chat = ncfg.get('smtp_host', '').strip()
        except Exception:
            pass
    sent = 0
    for aid, msg in alerts:
        if aid in seen and not dry_run:
            continue
        if dry_run:
            print(f'--- [DRY-RUN {aid}] ---\n{msg}\n')
        else:
            if tg_token and tg_chat:
                send_telegram(tg_token, tg_chat, msg)
            if dc_hook:
                send_discord(dc_hook, msg)
            seen.add(aid)
        sent += 1
    if not dry_run and sent:
        _save_cache(seen)
    return sent


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description='Atlas Macro & Earnings Intelligence Bot')
    ap.add_argument('--dry-run', action='store_true', help='Print formatted alerts without sending')
    ap.add_argument('--loop', type=int, default=0, help='Poll interval in seconds (0 = run once)')
    args = ap.parse_args()
    if args.loop > 0:
        while True:
            run_once(dry_run=args.dry_run)
            time.sleep(args.loop)
    else:
        n = run_once(dry_run=args.dry_run)
        print(f'Processed {n} intelligence alert(s).')
