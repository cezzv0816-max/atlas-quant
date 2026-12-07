# Atlas Adapter Schema v1 (Open Frontend Integration Guide)

Any Python/Node/Go trading or market-monitoring script can plug directly into the **Atlas Terminal** Galaxy Portal & Console UI by serving 4 lightweight read-only JSON endpoints.

## Required Endpoints

| Endpoint | Purpose | Required Fields |
|---|---|---|
| `GET /api/branding` | White-label & Demo mode config | `schema: "atlas_terminal_branding_v1"`, `brand_name`, `brand_badge`, `demo_mode`, `footer_disclaimer` |
| `GET /api/status` | Live 26-pair board, 4h EMA200 regime & positions | `schema: "atlas_next_console_v1"`, `captured_at`, `market_series.rows`, `analysis.rows`, `operator_summary.position_exposure` |
| `GET /api/analytics` | Strategy hard metrics, `%` equity curve & PnL review | `schema: "atlas_console_analytics_v1"`, `metrics` (`cum_return_pct`, `max_drawdown_pct`, `win_rate_pct`, `payoff_ratio`, `profit_factor`, `fee_cost_pct`), `equity_curve` (`[{t, pct, dd_pct}]`), `closed_trades` (`[{id, pair, sym, side, acct_pct, price_pct, expectation_tag, expectation_label, news_hint}]`) |
| `GET /api/news-workbench` | Fresh 72h macro/earnings intelligence feed | `schema: "atlas_news_workbench_v1"`, `events`, `calendar`, `counts` |

## Quickstart (30 Seconds)

```bash
python E:\AtlasProduct\adapter\demo_server.py
# Open http://127.0.0.1:8899/        (Galaxy Portal)
# Open http://127.0.0.1:8899/#console (Main Console)
```

> **License Note**: The open frontend adapter connects your own read-only data sources. Pro / Macro Intelligence modules (encrypted API vault, macro catalyst classifier, FOMC/earnings risk gates, private TG/Discord bot, and Lemon Squeezy license binary) are distributed separately via commercial builds.
