# Atlas Risk Cockpit — Self-Hosted Multi-Asset Trading & Risk Intelligence UI

<p align="center">
  <a href="https://github.com/cezzv0816-max/atlas-risk-cockpit/actions/workflows/ci.yml"><img src="https://github.com/cezzv0816-max/atlas-risk-cockpit/actions/workflows/ci.yml/badge.svg" alt="CI Status" /></a>
  <a href="https://cezzv0816-max.github.io/atlas-risk-cockpit/"><img src="https://img.shields.io/badge/Live%20Website-Open-2dd4bf?style=for-the-badge" alt="Live Website" /></a>
  <a href="https://cezzv0816-max.github.io/atlas-risk-cockpit/demo/"><img src="https://img.shields.io/badge/Interactive%20Demo-Try%20Now-f59e0b?style=for-the-badge" alt="Interactive Demo" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-38bdf8?style=for-the-badge" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/Python-3.10%2B%20Stdlib-a78bfa?style=for-the-badge" alt="Python 3.10+" />
  <img src="https://img.shields.io/badge/Self--Hosted-Zero%20Cloud%20Custody-10b981?style=for-the-badge" alt="Self-Hosted" />
</p>

> **Self-Hosted Quantitative Trading Dashboard · Zero Cloud Custody · Expandable Multi-Asset Watchlist (Crypto / US Equities / Gold / Oil) · Swappable Wallpapers**  
> 私有化自托管多资产量化风控观测台（开源前端 UI + 标准 JSON 适配器 + 基础情报脚本，兼容 Freqtrade / Binance Futures / 自定义 Python 策略）

<p align="center">
  <img src="web/media/preview-console.png" alt="Atlas Quant Multi-Asset Risk Intelligence Console" width="100%" />
</p>

<p align="center">
  <img src="web/media/preview-portal.png" alt="Atlas Spatial Command Portal" width="100%" />
</p>

> **Live Website & Interactive Demo | 在线官网与免安装互动演示**：  
> - Official Site / 官网：[https://cezzv0816-max.github.io/atlas-risk-cockpit/](https://cezzv0816-max.github.io/atlas-risk-cockpit/)  
> - Interactive Risk Console / 实机互动演示：[https://cezzv0816-max.github.io/atlas-risk-cockpit/demo/](https://cezzv0816-max.github.io/atlas-risk-cockpit/demo/)

---

## Why Atlas Risk Cockpit? | 为什么选择 Atlas？

Most algorithmic trading dashboards are either rigid tables or cloud SaaS tools that ask for your exchange API keys. **Atlas Risk Cockpit** runs 100% locally with **zero cloud custody**, combining institutional-grade risk telemetry with a cinema-grade spatial UI:

- **Multi-Timeframe Algorithmic Risk Cockpit**：Interactive `5m / 15m / 1h / 4h` candlestick canvas with **4h EMA200 regime filter**, **Donchian breakout trigger rails**, **pullback-rejection risk context**, benchmark overlay (`QQQ / SPY / BTC`), and MBI / Two-Pole momentum matrix.
- **Open JSON Adapter v1 (Strategy-Agnostic)**：Plug in your own **Python**, **Freqtrade**, **Binance Futures**, **CCXT**, or **TradingView** feed in minutes via [`adapter/SCHEMA.md`](adapter/SCHEMA.md) — zero third-party backend dependencies.
- **Expandable Multi-Asset Watchlist**：Monitor Crypto (`BTC/ETH/SOL`), US Equities & AI Semiconductors (`NVDA/TSLA/AAPL/AVGO/MU/AMD`), Gold/Silver (`XAU/XAG`), and Crude Oil/Gas (`BZ/CL/NATGAS`) in one unified cockpit.
- **One-Click Minimal Obsidian Dark Mode & Swappable Wallpapers**：Switch instantly between **Minimal Obsidian Dark Pro Mode** (zero wallpaper/blur distraction for fast trading decisions) and **Spatial Wallpaper Mode** right from the top toolbar (`◐ 极简暗黑` / `✦ 空间壁纸`), or drop any custom image/MP4 into `web/media/`.
- **3-Second Opportunity / Anomaly Radar & Trader Keyboard Flow**：Sort 30+ contracts by **Actionable Value (`🎯`)** or **Abnormal Volatility (`⚡`)** in 1 click, and navigate without touching the mouse (`↑`/`↓` switch contract, `1`–`4` switch `5m`/`15m`/`1h`/`4h`, `M` toggle Minimal Dark, `Esc` dismiss).
- **Ready-to-Run Live Bridges Included (`examples/`)**：
  - [`examples/binance_public_feed.py`](examples/binance_public_feed.py)：Zero-API-Key live Binance Futures public 4h EMA200 & Donchian feed (Python stdlib only).
  - [`examples/freqtrade_bridge.py`](examples/freqtrade_bridge.py)：Read-only Freqtrade REST API → Atlas Risk Cockpit snapshot bridge.
- **Bilingual Showcase & Docs**：Built-in `中文 / EN` toggle across the landing page and documentation.

---

## Production-Tested Engineering | 生产级工程验证

Atlas Risk Cockpit is **not a static concept mockup** — its architecture is extracted from a live 24/7 production multi-asset trading & telemetry stack running continuously on Linux:

- **24/7 Unattended Stability**：Designed for systemd-supervised Linux VPS deployment, handling 30+ cross-asset pairs (Crypto, US Equities, Gold, Oil) in `< 4s` decision/telemetry cycles with zero third-party UI backend dependencies.
- **Exchange-Native Risk Discipline**：Built around exchange-side stop-loss coverage verification, 4h EMA200 regime alignment, FOMC / ±24h earnings blackout windows, and 24h freshness-filtered catalyst alerts.
- **Zero-Telemetry Security**：100% local execution. Open-source code contains zero tracking, zero analytics beacons, and zero outbound calls unless you explicitly run one of the `examples/` connectors.

---

## Quick Start (30 Seconds) | 30 秒本地启动体验

Requires **Python 3.10+** (100% Python standard library — **zero `pip install`** needed):

```bash
git clone https://github.com/cezzv0816-max/atlas-risk-cockpit.git
cd atlas-risk-cockpit
python adapter/demo_server.py
```

Then open in your browser:
- Spatial Command Portal：`http://127.0.0.1:8899/`
- Multi-Asset Risk Console：`http://127.0.0.1:8899/#console`

---

## Pricing & Edition Comparison | 透明买断定价与版本差异

**Atlas Risk Cockpit** uses **one-time self-hosted licensing** (no mandatory monthly SaaS subscription).  
All commercial tiers include **12 months of free feature & security updates, 48-hour email support SLA, bilingual PDF setup guide, Docker + Windows/macOS 1-click launcher, and 2-device RSA-2048 license** — you are **not** buying a frozen, unmaintained snapshot.

> **Why Commercial instead of writing DIY scripts?**  
> Start with the **free MIT Open-Source Edition** (`examples/binance_public_feed.py` + `examples/freqtrade_bridge.py`) first. Upgrade only if you want to save 100+ hours of production edge-case debugging: exchange-side stop-loss coverage verification, hardware-encrypted API vault, 24h stale-news replay guard, bearish-headline catalyst veto protection, FOMC & ±24h earnings blackout calendars, and 7×24 systemd/Docker self-healing deployment bundles.

- **Open-Source Edition — \$0 (MIT License)**：Full Spatial Portal + Risk Console UI + Open JSON Adapter v1 + `examples/freqtrade_bridge.py` + basic alert script.
- **Pro Terminal — \$199 USD one-time (~¥1,400 RMB)**：Adds live read-only Binance Futures collector, hardware-encrypted local API vault, strategy hard metrics & % equity curve, and 1-click deployment bundles.
- **Macro Intelligence — \$349 USD one-time (~¥2,500 RMB)**：Everything in Pro + News Catalyst Veto Gate, FOMC blackout & ±24h US earnings engine, private self-hosted Telegram/Discord intel bot, and 4h EMA200 entanglement engine.
- **White-Label Edition — \$999 USD one-time (~¥7,200 RMB)**：Everything in Macro + custom brand name/logo/footer + 1-on-1 guided setup session.

| Capability / 功能模块 | Open-Source (\$0) | Pro (\$199) | Macro (\$349) | White-Label (\$999) |
|---|:---:|:---:|:---:|:---:|
| Spatial Portal + Risk Console UI & JSON Adapter v1 | ✓ | ✓ | ✓ | ✓ |
| Custom Photo / Video / Minimal Dark Wallpapers | ✓ | ✓ | ✓ | ✓ |
| Live Read-Only Binance Futures Collector (Positions & Stops) | ✕ | ✓ | ✓ | ✓ |
| Hardware-Encrypted API Vault & Risk Parameter Panel | ✕ | ✓ | ✓ | ✓ |
| Expandable Watchlist + Strategy Hard Metrics + % Equity Curve | ✕ | ✓ | ✓ | ✓ |
| Docker + Windows / macOS 1-Click Launcher + Bilingual PDF Guide | ✕ | ✓ | ✓ | ✓ |
| News Catalyst Veto Gate + FOMC Blackout & ±24h Earnings Engine | ✕ | ✕ | ✓ | ✓ |
| Private Self-Hosted TG / Discord Real-Time Intel Bot | Basic script | ✕ | ✓ | ✓ |
| 4h EMA200 Entanglement Engine & Multi-Account Read-Only View | ✕ | ✕ | ✓ | ✓ |
| White-Label Rebranding (Logo/Name/Footer) & 1-on-1 Setup | ✕ | ✕ | ✕ | ✓ |

---

## Customizing Wallpapers | 自由更换壁纸

Prefer a minimal dark background or your own photo/video? Simply replace either file in `web/media/` and refresh (`Ctrl + F5`):
- Portal background：`web/media/portal-poster.jpg`
- Console background：`web/media/console-poster.jpg`

---

## Security, Auditability & Official Domains | 安全审计与官方唯一地址

- **100% Inspectable Local Code**：The open-source edition runs purely on Python 3.10+ standard library (`zero pip install`, zero telemetry, zero outbound network calls). Clone and audit every line locally before connecting any live feed.
- **Active Maintenance & Security SLA**：Verified by automated [GitHub Actions CI](.github/workflows/ci.yml) on every push, tracked in [`CHANGELOG.md`](CHANGELOG.md), and backed by a **48-hour vulnerability response SLA** documented in [`SECURITY.md`](SECURITY.md).
- **Official Domains Only**：The **only** official channels for this project are `https://github.com/cezzv0816-max/atlas-risk-cockpit` and `https://cezzv0816-max.github.io/atlas-risk-cockpit/`. This project is **not affiliated** with `atlas-quant-signals.com / atlasquantltd.com` or any third-party signal-selling website.

---

## Disclaimer | 免责声明

This software is provided for **informational and data visualization purposes only**. It does not constitute financial or investment advice. All trading decisions and executions are performed solely by the user on their own accounts at their own risk.

Licensed under the [MIT License](LICENSE).
