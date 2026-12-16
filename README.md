# Atlas Risk Cockpit — 7×24 Unattended Multi-Asset Quant Risk Ops & Guardrails

<p align="center">
  <a href="https://github.com/cezzv0816-max/atlas-risk-cockpit/actions/workflows/ci.yml"><img src="https://github.com/cezzv0816-max/atlas-risk-cockpit/actions/workflows/ci.yml/badge.svg" alt="CI Status" /></a>
  <a href="https://cezzv0816-max.github.io/atlas-risk-cockpit/"><img src="https://img.shields.io/badge/Live%20Website-Open-2dd4bf?style=for-the-badge" alt="Live Website" /></a>
  <a href="https://cezzv0816-max.github.io/atlas-risk-cockpit/demo/"><img src="https://img.shields.io/badge/Interactive%20Demo-Try%20Now-f59e0b?style=for-the-badge" alt="Interactive Demo" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-38bdf8?style=for-the-badge" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/Python-3.10%2B%20Stdlib-a78bfa?style=for-the-badge" alt="Python 3.10+" />
  <img src="https://img.shields.io/badge/Self--Hosted-Zero%20Cloud%20Custody-10b981?style=for-the-badge" alt="Self-Hosted" />
</p>

> **Built from real 24/7 live trading failures — not a mockup.**  
> 专为 **7×24 无人值守多资产实盘** 打造的私有化风控驾驶舱与自动化护栏（开源 UI + 标准 JSON 适配器 + 实盘无人值守运维架构；覆盖加密 / 美股 / 黄金 / 原油，零云端托管，兼容 Freqtrade / Binance Futures / CCXT / 自定义 Python 策略）。

- **Official Website / 官网**：[https://cezzv0816-max.github.io/atlas-risk-cockpit/](https://cezzv0816-max.github.io/atlas-risk-cockpit/)
- **Interactive Demo / 免安装在线演示**：[https://cezzv0816-max.github.io/atlas-risk-cockpit/demo/](https://cezzv0816-max.github.io/atlas-risk-cockpit/demo/)

---

## Why This Exists: Real Live-Trading Failures → Automated Guardrails | 解决哪些真实实盘痛点？

If you run automated strategies across Crypto, US Equities, Gold, and Oil overnight, you don't need another pretty chart — you need **automated guardrails that keep the account alive while you sleep**. Every module in Atlas comes from a failure we hit in live trading:

| Real Live Failure / 实盘真实翻车场景 | Automated Guardrail in Atlas / Atlas 自动化护栏 |
|---|---|
| **Missing stop-loss or stale exchange data** — bot opens a position while exchange protection check is lagging | **Fail-Closed Risk Gate**: refuses new entries if stop-loss coverage or order-book cost snapshot is incomplete (`LIVE_PROTECTION_RISK_UNAVAILABLE`), and enforces hard max stop-width caps (6% equities / 8% crypto). |
| **Waking up to a `+5%` winner turned red** — overnight reversal gives back a full trend leg | **3-Stage Automated Profit Lock**: monitors closed 4h + 15m peaks; auto-moves stop to breakeven at `+4% / 2.5 ATR`, locks `55%` of peak profit at `+6%`, and `65%` at `+10%`. |
| **Shorting right into a surprise bullish headline** (or old re-posted news triggering false blocks) | **Catalyst Veto Gate**: blocks counter-news entries with a **24h freshness filter** (drops stale re-ingested articles) and a **bearish-headline guard** (prevents selloff headlines from being misclassified as bullish). |
| **After-hours / Asian thin-book wicks** stopping out US stock perps on low-volume noise | **Liquidity Session Guard & Sector Slot Caps**: restricts 15m US equity pullback setups to high-liquidity US hours (`13:00–21:00 UTC`), while Crypto/Gold/Oil run 24/7; caps correlated sector buckets (e.g., max 2 positions in megacap tech or AI software). |
| **Limit exit orders timing out in fast moves** — doubling losses or leaving ghost positions | **Market-Exit Discipline + 1-Click Flatten Reconciliation**: uses immediate market exits for risk closes and provides a one-click ledger reconciliation modal when you manually flatten on the exchange. |
| **VPS disk full, SQLite lock, or silent process crash** at 3 AM | **7×24 Linux `systemd` Self-Healing Watchdogs**: heartbeat & process monitor, automated disk/inode cleanup timers, SQLite WAL checkpointing, and real-time Telegram/Discord alerts. |

---

## Real Production Post-Mortems (Desensitized) | 真实实盘风控复盘

Three concrete cases pulled directly from our live Linux production logs (dollar sizes omitted; percentages and rule codes kept verbatim):

1. **2026-12-16 · `ETH` Pullback-Rejection Short vs. `AAPL` News Veto**
   - Under a 4h EMA200 downtrend, `ETH` bounced into 4h EMA20/EMA50 resistance and broke its 15m micro-platform, capturing a clean **`+5.41%`** directional move with a tight `[1.4–2.2]×ATR` structural stop.
   - In the same session, `AAPL` spiked **`2.5×`** normal 15m volatility just `0.66%` from its short trigger, but the **Catalyst Veto Gate** flagged the breaking Micron–Apple \$8.5B US manufacturing agreement (`MAJOR_CATALYST_BULLISH · VETO`) and automatically blocked counter-news shorting.
2. **2026-12-16 · `NBIS` Fail-Closed Wide-Stop Rejection (`8.22% > 6.0%`)**
   - High-beta AI equity `NBIS` triggered a 4h breakdown at `84.88` with a `3×4h ATR` stop at `91.86` (**`8.22%`** stop distance). The Fail-Closed risk gate logged `FINAL_STOP_DISTANCE_INVALID` and skipped the entry rather than accepting an oversized stop above the `6.0%` equity ceiling.
3. **2026-12-15/16 · Limit-Exit Timeout & Stale-News Replay Hardening**
   - Two real edge cases surfaced in unattended runs: (a) 10-minute limit-exit timeouts (`TERMINAL_REMAINDER_NO_REFILL`) on thin-book names — resolved by enforcing immediate `market` risk exits and pruning illiquid contracts; (b) re-ingested >24h news headlines and selloff headlines triggering false bullish tags — resolved via a hard **24h freshness filter** and **bearish-headline inversion guard**.

---

## 7×24 Unattended Architecture | 无人值守自动化架构

```text
  [Binance Futures / Freqtrade / CCXT / News & Macro Calendars]
                              │
                              ▼
  ┌───────────────────────────────────────────────────────────┐
  │  Automated Risk & Macro Guardrails (Fail-Closed)          │
  │  • 4h EMA200 Regime Filter & Sector Correlation Slot Caps │
  │  • FOMC Blackout + US Equities ±24h Earnings Protection   │
  │  • AI News Catalyst Veto (24h Freshness + Bearish Guard)  │
  │  • Max Stop-Width Gate & 3-Stage Overnight Profit Lock    │
  └───────────────────────────────────────────────────────────┘
                              │
                              ▼
  ┌───────────────────────────────────────────────────────────┐
  │  7×24 Linux systemd Watchdogs & Self-Healing Timers       │
  │  • Engine Heartbeat  • Disk / Inode Guard  • DB Checkpoint│
  │  • Read-Only Hardware-Encrypted API Vault (Zero Cloud)    │
  └───────────────────────────────────────────────────────────┘
                              │
                              ▼
  ┌───────────────────────────────────────────────────────────┐
  │  Local Risk Cockpit UI (Minimal Obsidian Dark / Spatial)  │
  │  • 3-Second Opportunity (🎯) & Volatility Anomaly (⚡) Sort│
  │  • Keyboard Flow (↑↓ / 1-4 / M / Esc) • 1-Click Reconcile │
  │  • Private Telegram / Discord Real-Time Alerts            │
  └───────────────────────────────────────────────────────────┘
```

<p align="center">
  <img src="web/media/preview-console.png" alt="Atlas Multi-Asset Risk Cockpit Console" width="100%" />
</p>

> **Prefer zero visual distraction?** Click **`◐ 极简暗黑` (Minimal Obsidian Dark)** in the top bar (or press **`M`**) to strip all wallpaper/blur effects for pure desk-style execution. Spatial wallpaper mode (`web/media/preview-portal.png`) is completely optional and swappable with any local image or MP4.

---

## Quick Start (Docker or 30-Second Local Run) | 快速部署（Docker 一键常驻 / 本地零依赖）

### Option A — Docker Compose (Recommended for 7×24 Self-Hosted Ops)
```bash
git clone https://github.com/cezzv0816-max/atlas-risk-cockpit.git
cd atlas-risk-cockpit
docker compose up -d
```
Runs as a non-root container with automatic restart (`restart: unless-stopped`), loopback-only port binding (`127.0.0.1:8899`), and built-in `/api/status` health checks.

### Option B — Local Python 3.10+ (Zero `pip install`)
```bash
git clone https://github.com/cezzv0816-max/atlas-risk-cockpit.git
cd atlas-risk-cockpit
python adapter/demo_server.py
```

Open in your browser:
- Risk Console: `http://127.0.0.1:8899/#console`
- Spatial Overview Portal: `http://127.0.0.1:8899/`

### Ready-to-Run Live Bridges Included (`examples/`)
- [`examples/binance_public_feed.py`](examples/binance_public_feed.py) — **Zero-API-Key** live Binance Futures 4h EMA200 & Donchian feed (Python stdlib only).
- [`examples/freqtrade_bridge.py`](examples/freqtrade_bridge.py) — Read-only Freqtrade REST API → Atlas Risk Cockpit live snapshot bridge.
- [`adapter/SCHEMA.md`](adapter/SCHEMA.md) — Open JSON Adapter v1 spec for any custom Python / CCXT bot.

---

## Editions & Transparent One-Time Pricing | 开源版 vs 无人值守商业套件

Start with the **free MIT Open-Source Edition** first. Upgrade only when you want the complete **7×24 unattended ops, automated risk guardrails, and self-healing deployment suite** without spending 100+ hours debugging edge cases yourself.

All commercial tiers are **one-time self-hosted licenses** (no mandatory monthly SaaS fee) and include **12 months of free feature & security updates, 48-hour email support SLA, bilingual PDF ops playbook, Docker + Windows/macOS/Linux `systemd` deployment bundles, and a 2-device RSA-2048 license**:

| Capability / 功能模块 | Open-Source (\$0, MIT) | Pro Ops (\$199) | Macro Unattended (\$349) | White-Label (\$999) |
|---|:---:|:---:|:---:|:---:|
| Risk Cockpit UI (Minimal Dark + Spatial) & Open JSON Adapter v1 | ✓ | ✓ | ✓ | ✓ |
| Zero-API-Key Binance Public Feed & Freqtrade Read-Only Bridge | ✓ | ✓ | ✓ | ✓ |
| Live Read-Only Binance Futures Collector (Positions, Margin & Stops) | ✕ | ✓ | ✓ | ✓ |
| Hardware-Encrypted Local API Vault & Risk Parameter Panel | ✕ | ✓ | ✓ | ✓ |
| Expandable 30+ Cross-Asset Watchlist + Hard Metrics + % Equity Curve | ✕ | ✓ | ✓ | ✓ |
| Docker + Windows / macOS / Linux `systemd` 7×24 Ops Bundle + PDF Guide | ✕ | ✓ | ✓ | ✓ |
| AI News Catalyst Veto (24h Freshness + Bearish Guard) & FOMC/Earnings Blackout | ✕ | ✕ | ✓ | ✓ |
| Private Self-Hosted Telegram / Discord Real-Time Alert Bot | Basic script | ✕ | ✓ | ✓ |
| 4h EMA200 Entanglement Engine & Multi-Account Read-Only View | ✕ | ✕ | ✓ | ✓ |
| White-Label Rebranding (Logo / Name / Footer) & 1-on-1 Remote Setup | ✕ | ✕ | ✕ | ✓ |

- **Pro Ops — \$199 USD one-time (~¥1,400 RMB)**
- **Macro Unattended — \$349 USD one-time (~¥2,500 RMB)**
- **White-Label — \$999 USD one-time (~¥7,200 RMB)**

---

## Security, Maintenance & Official Domains | 安全审计与维护承诺

- **100% Inspectable Local Code**: Open-source core uses Python 3.10+ stdlib only (`zero pip install`, zero telemetry, zero outbound calls unless you run an `examples/` connector).
- **Active Maintenance & CI**: Every push is checked by [GitHub Actions CI](.github/workflows/ci.yml), versioned in [`CHANGELOG.md`](CHANGELOG.md), and backed by a **48-hour security response SLA** in [`SECURITY.md`](SECURITY.md).
- **Official Domains Only**: `https://github.com/cezzv0816-max/atlas-risk-cockpit` and `https://cezzv0816-max.github.io/atlas-risk-cockpit/`. Not affiliated with `atlas-quant-signals.com`, `atlasquantltd.com`, or any third-party signal-selling site.

## Disclaimer | 免责声明

This software is provided for **informational, risk-monitoring, and data visualization purposes only**. It does not constitute financial or investment advice. All trading decisions and executions are performed solely by the user on their own accounts at their own risk.

Licensed under the [MIT License](LICENSE).
