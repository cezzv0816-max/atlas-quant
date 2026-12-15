# Atlas Quant Console — Self-Hosted Multi-Asset Trading & Risk Intelligence UI

<p align="center">
  <a href="https://cezzv0816-max.github.io/atlas-risk-cockpit/"><img src="https://img.shields.io/badge/Live%20Website-Open-2dd4bf?style=for-the-badge" alt="Live Website" /></a>
  <a href="https://cezzv0816-max.github.io/atlas-risk-cockpit/demo/#console"><img src="https://img.shields.io/badge/Interactive%20Demo-Try%20Now-f59e0b?style=for-the-badge" alt="Interactive Demo" /></a>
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
> - Interactive Risk Console / 实机互动演示：[https://cezzv0816-max.github.io/atlas-risk-cockpit/demo/#console](https://cezzv0816-max.github.io/atlas-risk-cockpit/demo/#console)

---

## Why Atlas Quant Console? | 为什么选择 Atlas？

Most algorithmic trading dashboards are either rigid tables or cloud SaaS tools that ask for your exchange API keys. **Atlas Quant Console** runs 100% locally with **zero cloud custody**, combining institutional-grade risk telemetry with a cinema-grade spatial UI:

- **Multi-Timeframe Algorithmic Risk Cockpit**：Interactive `5m / 15m / 1h / 4h` candlestick canvas with **4h EMA200 regime filter**, **Donchian breakout trigger rails**, **pullback-rejection risk context**, benchmark overlay (`QQQ / SPY / BTC`), and MBI / Two-Pole momentum matrix.
- **Open JSON Adapter v1 (Strategy-Agnostic)**：Plug in your own **Python**, **Freqtrade**, **Binance Futures**, **CCXT**, or **TradingView** feed in minutes via [`adapter/SCHEMA.md`](adapter/SCHEMA.md) — zero third-party backend dependencies.
- **Expandable Multi-Asset Watchlist**：Monitor Crypto (`BTC/ETH/SOL`), US Equities & AI Semiconductors (`NVDA/TSLA/AAPL/AVGO/MU/AMD`), Gold/Silver (`XAU/XAG`), and Crude Oil/Gas (`BZ/CL/NATGAS`) in one unified cockpit.
- **Custom Wallpapers & Minimal Obsidian Mode**：Replace `web/media/portal-poster.jpg` or `web/media/console-poster.jpg` with any custom image, MP4 video loop, or pure dark minimalist theme.
- **Bilingual Showcase & Docs**：Built-in `中文 / EN` toggle across the landing page and documentation.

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

## Edition Comparison (Included vs. Not Included) | 版本功能差异对比

This repository contains the **Open-Source Edition (\$0)** (UI + Demo JSON Adapter + basic alert script).  
Self-hosted commercial editions add the live read-only Binance Futures collector, hardware-encrypted API vault, FOMC/earnings blackout gates, and 1-click deployment bundles:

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
- **Official Domains Only**：The **only** official channels for this project are `https://github.com/cezzv0816-max/atlas-risk-cockpit` and `https://cezzv0816-max.github.io/atlas-risk-cockpit/`. This project is **not affiliated** with `atlas-quant-signals.com / atlasquantltd.com` or any third-party signal-selling website.

---

## Disclaimer | 免责声明

This software is provided for **informational and data visualization purposes only**. It does not constitute financial or investment advice. All trading decisions and executions are performed solely by the user on their own accounts at their own risk.

Licensed under the [MIT License](LICENSE).
