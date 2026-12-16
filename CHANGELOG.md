# Changelog | 版本更新日志

All notable changes to **Atlas Risk Cockpit** are documented here.

## [1.1.0] - 2026-12-16

### Added
- **One-Click Minimal Obsidian Dark Mode (`◐ 极简暗黑` / `✦ 空间壁纸`)**：Instant distraction-free trading mode persisted in `localStorage` with zero wallpaper/blur overhead.
- **3-Second Opportunity & Anomaly Radar**：Sort 30+ contracts in one click by **Actionable Value (`🎯`)** or **Abnormal Volatility (`⚡`)** (live 15m range-to-average spike detection).
- **Trader Keyboard Flow & Footer Hint Bar**：Navigate contracts and timeframes without touching the mouse (`↑`/`↓` switch contract, `1`–`4` switch `5m/15m/1h/4h`, `M` toggle Minimal Dark, `Esc` dismiss).
- **Working Live Data Bridges (`examples/`)**：
  - `examples/binance_public_feed.py` — zero-API-key live Binance Futures 4h EMA200 & Donchian feed (Python stdlib only).
  - `examples/freqtrade_bridge.py` — read-only Freqtrade REST API bridge.
- **Automated CI & Security Governance**：Added GitHub Actions CI (`py_compile`, `node --check`, adapter HTTP smoke test), `SECURITY.md` (48h response SLA), and `CHANGELOG.md`.

### Fixed
- Evergreen interactive demo timestamps (`demo/static-fetch-shim.js`) dynamically rebased to `Date.now()` so news, decisions, and upcoming earnings never appear blank.
- Spatial Portal-first navigation on `/demo/` with 3-step onboarding pill, 2-layer frosted depth veil, and mobile touch debounce.
- Explicit USD / RMB one-time pricing documentation across `README.md`, website, and `llms.txt`.

## [1.0.0] - 2026-12-15

### Added
- Initial MIT open-source release of **Atlas Risk Cockpit** (Spatial Command Portal + Multi-Asset Risk Console UI + Open JSON Adapter v1).
- Multi-timeframe interactive canvas (`5m / 15m / 1h / 4h`) with 4h EMA200 regime filter, Donchian trigger rails, benchmark overlay (`QQQ / SPY / BTC`), and MBI / Two-Pole momentum matrix.
- Bilingual (`中文 / EN`) landing site, interactive no-install demo, and `adapter/SCHEMA.md` specification.
