# Atlas Quant Console — Open-Source Multi-Asset Risk & Intelligence UI

> **Self-Hosted · Zero Cloud Custody · Expandable Watchlist · Swappable Wallpapers**  
> 私有化自托管多资产量化风控观测台（开源前端 UI + 标准 JSON 适配器 + 基础情报脚本）

<p align="center">
  <img src="web/media/preview-console.png" alt="Atlas Quant Risk Console" width="100%" />
</p>

<p align="center">
  <img src="web/media/preview-portal.png" alt="Atlas Spatial Command Portal" width="100%" />
</p>


> **Live Website & Interactive Demo | 在线官网与实时互动演示**：  
> https://cezzv0816-max.github.io/atlas-quant/  
> Interactive Console Demo：https://cezzv0816-max.github.io/atlas-quant/demo/#console

---

## Highlights | 核心亮点

- **Multi-Timeframe Risk Cockpit**：Interactive `5m / 15m / 1h / 4h` candlestick canvas with 4h EMA200 regime filter, Donchian trigger rails, benchmark comparison (`QQQ / SPY / BTC`), and MBI / Two-Pole momentum matrix.
- **Open JSON Adapter v1**：Connect your own Python strategy or market feed in minutes via `adapter/SCHEMA.md` (zero third-party backend dependencies).
- **Custom Wallpapers & Themes**：Replace `web/media/portal-poster.jpg` or `web/media/console-poster.jpg` with any custom photo, video, or minimal obsidian background.
- **Bilingual Showcase Landing Page**：Includes `landing/index.html` with instant `中文 / EN` toggle and click-to-zoom preview lightbox.

---

## Quick Start (30 Seconds) | 30 秒本地体验

Requires **Python 3.10+** (100% Python standard library, zero `pip install` needed):

```bash
python adapter/demo_server.py
```

Then open in your browser:
- Spatial Command Portal：`http://127.0.0.1:8899/`
- Multi-Asset Risk Console：`http://127.0.0.1:8899/#console`

---

## Edition Comparison (Included vs. Not Included) | 版本功能差异对比

This repository contains the **Open-Source Edition (\$0)** (UI + Demo JSON Adapter + basic alert script).  
Self-hosted commercial editions add the live read-only Binance collector, hardware-encrypted API vault, macro/FOMC/earnings gates, and 1-click deployment bundles:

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

Don't want the default wallpaper? Simply replace either file in `web/media/` and refresh (`Ctrl + F5`):
- Portal background：`web/media/portal-poster.jpg`
- Console background：`web/media/console-poster.jpg`

---

## Disclaimer | 免责声明

This software is provided for **informational and data visualization purposes only**. It does not constitute financial or investment advice. All trading decisions and executions are performed solely by the user on their own accounts at their own risk.

Licensed under the [MIT License](LICENSE).
