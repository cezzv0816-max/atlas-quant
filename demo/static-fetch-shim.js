/* Static GitHub Pages fetch adapter: maps /api/* to ./api/*.json */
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
  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    var method = (init && init.method || 'GET').toUpperCase();
    var path = url.split('?')[0];
    if (method !== 'GET' && path.indexOf('/api/') === 0) {
      return Promise.resolve(new Response(JSON.stringify({
        error: 'Public static demo is read-only. Self-host Atlas Quant Console to activate licenses & API vault.'
      }), { status: 400, headers: { 'Content-Type': 'application/json' } }));
    }
    if (MAP[path]) {
      return origFetch(MAP[path], { cache: 'no-store' });
    }
    return origFetch(input, init);
  };
})();
