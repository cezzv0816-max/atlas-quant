# Atlas Intel Bot (Open-Source Macro & Earnings Gate Pusher)

Stop pushing noisy moving-average crosses. Push **actionable market risk intelligence** to Telegram & Discord:
- **Earnings Gate Alerts (±24h)**: Automatic countdown warnings before major earnings volatility.
- **Macro & FOMC Blackout Warnings**: Pre-decision risk alerts (FOMC, CPI, NFP, BOJ).
- **Market Regime Protection**: Notifies your channel when multi-asset pairs enter 4h EMA200 sideways entanglement.

## Quickstart (Zero Dependencies — Python 3.10+)

```bash
# 1. Dry-run preview against local Atlas Terminal Demo
python bot.py --dry-run

# 2. Live push to Telegram or Discord (polls every 5 minutes)
export ATLAS_API_BASE="http://127.0.0.1:8899"
export TG_BOT_TOKEN="your-telegram-bot-token"
export TG_CHAT_ID="your-chat-id"
# or: export DISCORD_WEBHOOK_URL="https://discord.com/api/webhooks/..."
python bot.py --loop 300
```

---
*Disclaimer: This tool is for informational and data visualization purposes only. It does not constitute financial advice. Trade at your own risk.*
