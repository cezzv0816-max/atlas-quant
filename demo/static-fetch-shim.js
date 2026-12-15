/* Static GitHub Pages evergreen fetch adapter: maps /api/* to ./api/*.json and rebases timestamps to Date.now() */
(function () {
  var origFetch = window.fetch.bind(window);
  var MAP = {
    '/api/branding': './api/branding.json',
    '/api/status': './api/status.json',
    '/api/analytics': './api/analytics.json',
    '/api/news-workbench': './api/news.json',
    '/api/commission-coverage': './api/commission.json',
    '/api/health': './api/health.json',
    '/api/license/status': './api/license.json',
    '/api/settings/vault': './api/vault.json',
    '/api/settings/risk': './api/risk.json'
  };
  function isoOffset(msDelta) {
    return new Date(Date.now() + msDelta).toISOString();
  }
  function jsonResponse(obj) {
    return new Response(JSON.stringify(obj), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  }
  function buildEvergreenNews() {
    var H = 3600000, M = 60000, D = 86400000;
    return {
      schema: 'atlas_news_workbench_v1',
      status: 'AVAILABLE',
      checked_at: isoOffset(0),
      display_only: true,
      counts: { pass_: 18, watch: 3, veto: 1, confirmed: 16, partial: 2 },
      events: [
        {
          event_id: 'demo-fomc-1',
          use_state: 'CURRENT_RESEARCH_CANDIDATE',
          title: '[Macro Gate] FOMC Rate Decision approaching — Pre-meeting entry blackout armed',
          records: [{ source: 'us_fed_official_news', title: '【宏观风控预警】FOMC 利率决议临近，系统已启动会前新开仓黑窗保护', published_at: isoOffset(-12 * M), status: 'confirmed' }],
          mappings: [{ symbol: 'SPY', pair: 'SPY/USDT:USDT' }, { symbol: 'QQQ', pair: 'QQQ/USDT:USDT' }, { symbol: 'BTC', pair: 'BTC/USDT:USDT' }]
        },
        {
          event_id: 'demo-earn-2',
          use_state: 'CURRENT_RESEARCH_CANDIDATE',
          title: '[Earnings Gate] Major Semiconductor Earnings Window ±24h Active',
          records: [{ source: 'yahoo_finance_ticker_rss', title: '【财报门禁预警】半导体龙头 MU 财报窗口 ±24h 生效，相关标的自动暂停新开仓', published_at: isoOffset(-38 * M), status: 'confirmed' }],
          mappings: [{ symbol: 'MU', pair: 'MU/USDT:USDT' }, { symbol: 'NVDA', pair: 'NVDA/USDT:USDT' }, { symbol: 'AMD', pair: 'AMD/USDT:USDT' }]
        },
        {
          event_id: 'demo-gold-3',
          use_state: 'CURRENT_RESEARCH_CANDIDATE',
          title: 'Spot Gold holds above 4h EMA200 support amid Treasury yield pullback',
          records: [{ source: 'jin10_flash', title: '现货黄金守稳 4h EMA200 顺势区间，美债收益率小幅回落提振避险买盘', published_at: isoOffset(-1.4 * H), status: 'confirmed' }],
          mappings: [{ symbol: 'XAU', pair: 'XAU/USDT:USDT' }, { symbol: 'XAG', pair: 'XAG/USDT:USDT' }]
        },
        {
          event_id: 'demo-ai-4',
          use_state: 'CURRENT_RESEARCH_CANDIDATE',
          title: 'Hyperscaler AI Infrastructure Capex Guidance Lifts ASIC & Memory Suppliers',
          records: [{ source: 'yahoo_finance_ticker_rss', title: '云厂商上调 AI 算力资本开支指引，ASIC 与高端存储板块维持相对强势', published_at: isoOffset(-2.8 * H), status: 'confirmed' }],
          mappings: [{ symbol: 'NVDA', pair: 'NVDA/USDT:USDT' }, { symbol: 'MRVL', pair: 'MRVL/USDT:USDT' }, { symbol: 'META', pair: 'META/USDT:USDT' }]
        },
        {
          event_id: 'demo-btc-5',
          use_state: 'CURRENT_RESEARCH_CANDIDATE',
          title: 'BTC Futures Funding Normalizes After Leverage Flush Across Major Venues',
          records: [{ source: 'jin10_news', title: '加密永续合约资金费率回归中性，大额清算后短期波动率进入收敛观察区', published_at: isoOffset(-4.5 * H), status: 'partial' }],
          mappings: [{ symbol: 'BTC', pair: 'BTC/USDT:USDT' }, { symbol: 'ETH', pair: 'ETH/USDT:USDT' }, { symbol: 'SOL', pair: 'SOL/USDT:USDT' }]
        },
        {
          event_id: 'demo-oil-6',
          use_state: 'CATALYST_VETO_ACTIVE',
          title: '[VETO] Unexpected Crude Oil Supply Headline — Temporary Volatility Veto Triggered',
          records: [{ source: 'jin10_flash', title: '【催化拦截 · VETO】原油产区突发供应消息引发短线异动，能源标的触发临时风控拦截', published_at: isoOffset(-6.2 * H), status: 'confirmed' }],
          mappings: [{ symbol: 'BZ', pair: 'BZ/USDT:USDT' }, { symbol: 'CL', pair: 'CL/USDT:USDT' }]
        }
      ],
      calendar: [
        { event_type: 'earnings_release_schedule', symbol: 'MUUSDT', start_date: isoOffset(1 * D + 4 * H) },
        { event_type: 'earnings_release_schedule', symbol: 'NVDAUSDT', start_date: isoOffset(5 * D + 6 * H) },
        { event_type: 'earnings_release_schedule', symbol: 'TSLAUSDT', start_date: isoOffset(9 * D + 6 * H) },
        { event_type: 'earnings_release_schedule', symbol: 'AAPLUSDT', start_date: isoOffset(14 * D + 6 * H) },
        { title: '美联储 FOMC 利率决议公布', pub_time: isoOffset(6 * H), star: 5 },
        { title: '美国当周初请失业金人数 (万人)', pub_time: isoOffset(18 * H), star: 4 },
        { title: '美国核心 CPI 月率终值', pub_time: isoOffset(2 * D + 3 * H), star: 5 },
        { title: '美国当周 EIA 原油库存变动 (万桶)', pub_time: isoOffset(3 * D + 5 * H), star: 3 }
      ]
    };
  }
  function enrichEvergreenStatus(data) {
    if (!data || typeof data !== 'object') return data;
    var H = 3600000, M = 60000;
    data.captured_at = isoOffset(0);
    if (data.engine && typeof data.engine === 'object') {
      data.engine.recent_decision_trail = {
        rows: [
          { pair: 'NVDA/USDT:USDT', state: 'BLOCKED', reason: 'ANTI_CHASE_EMA50_EXTENSION_GUARD', at: isoOffset(-14 * M) },
          { pair: 'ETH/USDT:USDT', state: 'BLOCKED', reason: 'ENTRY_STOP_TOO_WIDE_CHASE_GUARD', at: isoOffset(-42 * M) },
          { pair: 'MU/USDT:USDT', state: 'BLOCKED', reason: 'EARNINGS_WINDOW_24H_PROTECTION', at: isoOffset(-1.6 * H) },
          { pair: 'SOL/USDT:USDT', state: 'SKIPPED', reason: 'EMA200_ENTANGLED_COOLDOWN', at: isoOffset(-3.1 * H) },
          { pair: 'MRVL/USDT:USDT', state: 'ADOPTED', price: 118.20, stop: 114.80, at: isoOffset(-4.8 * H) },
          { pair: 'BZ/USDT:USDT', state: 'SKIPPED', reason: 'CATALYST_VETO_VOLATILITY_HOLD', at: isoOffset(-6.3 * H) },
          { pair: 'XAU/USDT:USDT', state: 'ADOPTED', price: 2710.0, stop: 2665.0, at: isoOffset(-9.5 * H) }
        ]
      };
    }
    return data;
  }
  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    var method = (init && init.method || 'GET').toUpperCase();
    var path = url.split('?')[0];
    if (method !== 'GET' && path.indexOf('/api/') === 0) {
      return Promise.resolve(new Response(JSON.stringify({
        error: 'Public static demo is read-only. Self-host Atlas Quant Console to activate licenses & API vault.'
      }), { status: 400, headers: { 'Content-Type': 'application/json' } }));
    }
    if (path === '/api/news-workbench') {
      return Promise.resolve(jsonResponse(buildEvergreenNews()));
    }
    if (path === '/api/status') {
      return origFetch(MAP[path], { cache: 'no-store' })
        .then(function (r) { return r.json(); })
        .then(function (d) { return jsonResponse(enrichEvergreenStatus(d)); });
    }
    if (MAP[path]) {
      return origFetch(MAP[path], { cache: 'no-store' });
    }
    return origFetch(input, init);
  };
})();
