/* ATLAS Console V4 — live binding runtime (CSP-safe, zero mock payloads).
   All dynamic styling goes through element.style / style.setProperty (CSSOM),
   never through inline style attributes or inline event handlers. */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var CLAMP = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  var esc = function (v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  // Live payloads carry decimal strings ("139.62", "0.72"); coerce before use.
  var nv = function (v) {
    if (typeof v === 'number') return isFinite(v) ? v : null;
    if (typeof v === 'string' && v.trim() !== '') { var x = Number(v); return isFinite(x) ? x : null; }
    return null;
  };
  var isNum = function (v) { return nv(v) != null; };
  var fmt = function (v, d) {
    var x = nv(v);
    if (x == null) return '—';
    return Math.abs(x) >= 1000 ? x.toFixed(0) : x.toFixed(d == null ? 2 : d);
  };
  var money = function (v) {
    var x = nv(v);
    if (x == null) return '—';
    return x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };
  var pct = function (v, d) { var x = nv(v); return x == null ? '—' : (x > 0 ? '+' : '') + x.toFixed(d == null ? 2 : d) + '%'; };
  var cleanLabel = function (t) {
    if (!t) return '';
    var label = String(t.state_label || '');
    if (label && label.indexOf('�') < 0) return label;
    return String(t.state || '');
  };
  var dateOf = function (s) { var t = Date.parse(s || ''); return isFinite(t) ? new Date(t) : null; };
  var pad2 = function (n) { return (n < 10 ? '0' : '') + n; };
  var bjTime = function (d) {
    if (!d) return '—';
    var t = new Date(d.getTime() + 8 * 3600 * 1000);
    return t.getUTCMonth() + 1 + '/' + t.getUTCDate() + ' ' + pad2(t.getUTCHours()) + ':' + pad2(t.getUTCMinutes());
  };
  var rel = function (s) {
    var d = dateOf(s); if (!d) return '—';
    var m = Math.round((Date.now() - d.getTime()) / 60000);
    if (m < 1) return '刚刚';
    if (m < 60) return m + ' 分钟前';
    var h = Math.round(m / 60);
    if (h < 24) return h + ' 小时前';
    return Math.round(h / 24) + ' 天前';
  };
  var daysTo = function (s) {
    var d = dateOf(s); if (!d) return null;
    return Math.round((d.getTime() - Date.now()) / 86400000);
  };

  var ST = { F: 'STANDBY', L: 'WATCH_LONG', S: 'WATCH_SHORT', B: 'EMA200_BLOCKED', H: 'HOLDING', C: 'COOLDOWN' };

  var S = {
    status: null, news: null, ws: {}, barsCache: {},
    selected: null, filter: 'all', tf: '15m', showBand: true, showEma: true,
    bench: 'QQQ', newsScope: 'all', intelTab: 'trail', showResolved: false, sub: 'main',
    latency: [], hover: null, errors: [], clockTimer: null, portalTimer: null,
    pm: null, contracts: [], pendingCand: [], loadedAt: 0,
    kZoom: 80, kOffset: 0, idxZoom: 75, idxOffset: 0, wsReq: null, loopers: {},
    mcTrades: [], mcBusy: false, mcSelected: null, branch: null
  };

  /* ---------------- data access helpers ---------------- */
  function delay(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function api(url, ms) {
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, ms || 20000);
    var opt = { cache: 'no-store', headers: { Accept: 'application/json' } };
    if (ctrl) opt.signal = ctrl.signal;
    return fetch(url, opt).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + url);
      return r.json();
    }).finally(function () { clearTimeout(timer); });
  }

  function rowByPair(list, pair) {
    if (!Array.isArray(list)) return null;
    for (var i = 0; i < list.length; i++) if (list[i] && list[i].pair === pair) return list[i];
    return null;
  }
  function srcRow(name, pair) {
    var sh = S.status && S.status.source_health;
    var rows = (sh && sh.rows) || [];
    var cand = rows.filter(function (r) { return r.observer_source === name; });
    var exact = cand.filter(function (r) { return !r.pair && !pair; });
    if (exact.length) return exact[0];
    var hit = cand.filter(function (r) { return r.pair === pair; });
    if (hit.length) return hit[0];
    return cand[0] || null;
  }
  function healthOf(r) {
    if (!r) return 'UNKNOWN';
    var txt = [r.state, r.status, r.decision, r.reason].join(' ') || '';
    if (/FAIL|ERROR|BLOCK|VETO|DEGRAD|CRIT/i.test(txt)) return 'BAD';
    if (/WARN|DEGRAD|PENDING|WAIT/i.test(txt)) return 'WARN';
    if (/OK|FRESH|PASS|HEALTHY|SUCCESS|VALID/i.test(txt)) return 'OK';
    return 'UNKNOWN';
  }

  function routeCtx(a) {
    var sc = a && a.strategy_context;
    var routes = (sc && sc.active_routes) || {};
    return {
      routes: routes,
      stage: routes.primary_stage || '',
      direction: routes.primary_direction || '',
      route: routes.active_primary_route || '',
      dc: routes.donchian_4h || null,
      r: routes.donchian_4h || null,
      stress: routes.us_stress_gate || null,
      short: routes.equity_short_setup || null,
      capit: routes.capitulation_observation || null
    };
  }

  function stageOf(a, m, liveHolding, pend) {
    if (liveHolding) return ST.H;
    var ctx = routeCtx(a);
    var dc = ctx.dc;
    var ps = String(ctx.stage || (dc && dc.stage) || '').toUpperCase();
    if (/SHORT/.test(ps)) return ST.S;
    if (/LONG/.test(ps)) return ST.L;
    if (/BLOCK|REJECT|VETO/.test(ps)) return ST.B;
    if (/COOL|PAUSE/.test(ps)) return ST.C;
    if (!ps && dc && dc.ema200_regime) {
      if (dc.ema200_regime === 'BELOW_EMA200') {
        return String(dc.short_policy || '') === 'LONG_ONLY' ? ST.B : ST.S;
      }
      if (dc.ema200_regime === 'ABOVE_EMA200') return ST.L;
    }
    if (/STAND|IDLE|WAIT/.test(ps)) return benchOnly(a) ? ST.F : ST.C;
    var stress = ctx.stress;
    if (stress && /BLOCK|SHORT/i.test(String(stress.status || stress.decision || ''))) return ST.S;
    var es = ctx.short;
    if (es && /WATCH|ARM|READY/i.test(String(es.status || ''))) return ST.S;
    if (es && /BLOCK/i.test(String(es.status || ''))) return ST.B;
    if (pend.length) return ST.L;
    return benchOnly(a) ? ST.F : ST.C;
  }

  /* 恐慌待命只属于纳指/标普基准合约；其余无信号合约是冷却观察 */
  function benchOnly(a) {
    var sym = String((a && (a.pair || a.symbol)) || '').toUpperCase();
    return /^(QQQ|SPY)[\/-]?/.test(sym);
  }

  /* ---------------- contracts model ---------------- */
  function loadWorkspace(pair, soft) {
    if (!pair) return Promise.resolve(null);
    if (S.ws[pair]) return Promise.resolve(S.ws[pair]);
    /* one in-flight request at a time: a new contract choice cancels the old one,
       but background charts (benchmark) must not cancel the user's selection. */
    if (!soft && S.wsReq && S.wsReq.abort) { try { S.wsReq.abort(); } catch (e) {} }
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var ticket = { pair: pair, abort: ctrl ? function () { ctrl.abort(); } : null };
    if (!soft) S.wsReq = ticket;
    var opt = { cache: 'no-store', headers: { Accept: 'application/json' } };
    if (ctrl) opt.signal = ctrl.signal;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 60000);
    return fetch('/api/status?view=workspace&pair=' + encodeURIComponent(pair), opt)
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (j) {
        var list = (j && j.market_series && j.market_series.rows) || [];
        var row = null;
        for (var i = 0; i < list.length; i++) {
          if (list[i] && (list[i].pair === pair || list[i].history_loaded)) { row = list[i]; break; }
        }
        if (!row) row = list[0] || null;
        S.ws[pair] = row || null;
        return row;
      })
      .catch(function (err) {
        var msg = String((err && err.message) || '');
        /* 服务刚重启时快照预热会短暂 503：快速重试一次，避免首屏 K 线空白 */
        if (/503|502|504/.test(msg) && (loadWorkspace.retry = (loadWorkspace.retry || 0) + 1) <= 2) {
          return delay(1200).then(function () { return loadWorkspace(pair, soft); });
        }
        if (!(err && err.name === 'AbortError')) S.ws[pair] = S.ws[pair] || null;
        return null;
      })
      .then(function (row) {
        clearTimeout(timer);
        if (S.wsReq === ticket) S.wsReq = null;
        if (row && S.selected === pair && S.status) {
          var sel = S.selected; buildModel(); S.selected = sel;
          if (S.sub === 'main') renderAll();
          var bp = (BENCH[S.bench] || BENCH.QQQ).pair;
          if (!S.ws[bp]) loadWorkspace(bp, true).then(function () { drawIdx(); });
        } else if (row) {
          drawIdxIfBench(pair);
        }
        return row;
      });
  }
  function drawIdxIfBench(pair) {
    var b = BENCH[S.bench] || BENCH.QQQ;
    if (pair === b.pair) drawIdx();
  }
  function firstRow(j) {
    if (!j || typeof j !== 'object') return null;
    var r = j.rows || (j.market_series && j.market_series.rows);
    if (Array.isArray(r) && r.length) return r[0];
    return null;
  }
  function frameBars(pair, tf) {
    var key = pair + '|' + tf;
    if (S.barsCache[key]) return S.barsCache[key];
    var w = S.ws[pair];
    var fr = null;
    if (w && w.frames) fr = w.frames[tf];
    if (!fr) return null;
    var pts = fr.points || [];
    if (!pts.length) return null;
    var bars = pts.map(function (b) {
      if (Array.isArray(b)) {
        return { t: b[0], o: +b[1], h: +b[2], l: +b[3], c: +b[4], v: +b[5] || 0 };
      }
      return { t: b.close_at, o: +b.open, h: +b.high, l: +b.low, c: +b.close, v: +b.volume || 0, e20: +b.ema20, e60: +b.ema60 };
    }).filter(function (b) { return isNum(b.o) && isNum(b.c); });
    if (bars.length < 12) return null;
    S.barsCache[key] = bars;
    return bars;
  }
  function atr14(bars) {
    if (!bars || bars.length < 15) return null;
    var s = 0, n = 14;
    for (var i = bars.length - n; i < bars.length; i++) {
      var p = bars[i - 1], b = bars[i];
      s += Math.max(b.h - b.l, Math.abs(b.h - p.c), Math.abs(b.l - p.c));
    }
    return s / n;
  }
  function isShortContext(dc, fallbackDir) {
    if (typeof fallbackDir === 'number' && fallbackDir !== 0) return fallbackDir < 0;
    var tag = String((dc && (dc.stage || dc.direction || dc.status)) || fallbackDir || '');
    if (/SHORT/i.test(tag)) return true;
    if (/LONG|EMA200_BLOCKED/i.test(tag)) return false;
    if (dc && dc.ema200_regime === 'BELOW_EMA200' && String(dc.short_policy || '') !== 'LONG_ONLY') return true;
    return false;
  }
  function donchian(bars4h, dc, hintShort) {
    if (!bars4h || bars4h.length < 8) return null;
    var entryBars = (dc && (dc.entry_bars || (dc.parameters && dc.parameters.entry_bars))) || 40;
    var lb = Math.max(2, Math.min(entryBars, bars4h.length - 1));
    var seq = bars4h.slice(-lb - 1, -1);
    var hi = -Infinity, lo = Infinity;
    seq.forEach(function (b) { hi = Math.max(hi, b.h); lo = Math.min(lo, b.l); });
    var atr = atr14(bars4h);
    if (!isNum(hi) || !isNum(lo) || !atr) return null;
    var bufCoef = nv(dc && dc.buffer_atr);
    var buf = (isNum(bufCoef) ? bufCoef : 0.05) * atr;
    var last = bars4h[bars4h.length - 1].c;
    var isShort = typeof hintShort === 'boolean' ? hintShort : isShortContext(dc, null);
    var trig = isShort ? lo - buf : hi + buf;
    var stop = isShort ? trig + 3 * atr : trig - 3 * atr;
    return { hi: hi, lo: lo, trig: trig, stop: stop, atr: atr, short: isShort, price: last,
      gap: isNum(last) && trig ? (isNum(trig) ? (isShort ? (last - trig) / last : (trig - last) / last) * 100 : null) : null };
  }

  function buildModel() {
    var st = S.status || {};
    var ms = st.market_series || {};
    var an = st.analysis || {};
    var msRows = ms.rows || [];
    var anRows = an.rows || [];
    var pos = (st.operator_summary && st.operator_summary.position_exposure) || {};
    var posRows = pos.rows || [];
    var openTrades = (st.engine && st.engine.open_trades) || [];
    var trail = (st.engine && st.engine.recent_decision_trail && st.engine.recent_decision_trail.rows) || [];
    var exposureComplete = String(pos.status || '').toUpperCase() === 'COMPLETE';
    var holdingPairs = {};
    var heldDir = {};
    var ledgerDir = {};
    var unreconciled = [];
    openTrades.forEach(function (t) {
      if (t && t.pair && nv(t.count) > 0) {
        ledgerDir[t.pair] = String(t.side || '').toUpperCase().indexOf('SHORT') === 0 ? -1 : 1;
      }
    });
    if (exposureComplete) {
      /* 交易所账本完整：真实风险敞口即权威持仓集，未核销原账单列为待核销 */
      posRows.forEach(function (r) {
        if (!r || !r.pair || nv(r.signed_quantity) === 0) return;
        holdingPairs[r.pair] = true;
        var sq = nv(r.signed_quantity);
        var dirStr = String(r.direction || '').toUpperCase();
        heldDir[r.pair] = (dirStr.indexOf('SHORT') === 0 || (sq != null && sq < 0)) ? -1 : 1;
      });
      openTrades.forEach(function (t) {
        if (t && t.pair && nv(t.count) > 0 && !holdingPairs[t.pair]) {
          unreconciled.push({
            pair: t.pair,
            symbol: String(t.pair).split('/')[0],
            direction: ledgerDir[t.pair] < 0 ? 'SHORT' : 'LONG',
            count: nv(t.count)
          });
        }
      });
    } else {
      openTrades.forEach(function (t) {
        if (t && t.pair && nv(t.count) > 0) {
          holdingPairs[t.pair] = true;
          heldDir[t.pair] = ledgerDir[t.pair] || 1;
        }
      });
    }
    S.heldDir = heldDir;
    S.ledgerDir = ledgerDir;
    S.unreconciledTrades = unreconciled;
    var pairs = [];
    var seen = {};
    msRows.concat(anRows).forEach(function (r) { if (r && r.pair && !seen[r.pair]) { seen[r.pair] = 1; pairs.push(r.pair); } });
    Object.keys(holdingPairs).forEach(function (p) { if (!seen[p]) { seen[p] = 1; pairs.push(p); } });
    var newsCalendar = (S.news && S.news.calendar) || [];
    var earnNext = {};
    newsCalendar.forEach(function (c) {
      if (!c || !c.symbol) return;
      /* V4.6.6：不再按 '.' 是否出现做过滤（美股代码无后缀时会整表被丢弃），统一归一化 */
      var sym = String(c.symbol).split('.')[0].replace(/USDT$/i, '').toUpperCase();
      var ev = String(c.event_type || '');
      if (!/earnings/i.test(ev) && ev !== 'issuer_earnings_event') return;
      var d = dateOf(c.scheduled_at || c.event_date || c.start_date);
      if (!d || d.getTime() < Date.now() - 86400000) return;
      if (!earnNext[sym] || d < earnNext[sym]) earnNext[sym] = d;
    });
    S.contracts = pairs.map(function (pair) {
      var m = rowByPair(msRows, pair) || {};
      var a = rowByPair(anRows, pair) || {};
      var frames = m.frames || {};
      var f15 = frames['15m'] || {};
      var f4 = frames['4h'] || {};
      var pt15 = f15.latest_point || {};
      var pt4 = f4.latest_point || {};
      var price = isNum(pt15.close) ? pt15.close : (isNum(pt4.close) ? pt4.close : null);
      var dc = routeCtx(a);
      var dcRoute = dc.dc;
      var pending = (a.entry_candidates && Array.isArray(a.entry_candidates.pending)) ? a.entry_candidates.pending.filter(function (p) {
        var t = dateOf(p.expires_at); return !t || t.getTime() > Date.now();
      }) : [];
      var stage = stageOf(a, m, !!holdingPairs[pair], pending);
      if (dc.short && stage !== ST.H) {
        var esh = dc.short;
        if ((esh.stage || esh.status) && /WATCH|ARM|READY/i.test(String(esh.stage || esh.status))) stage = ST.S;
      }
      var pairDirHint = stage === ST.H ? (heldDir[pair] || ledgerDir[pair] || 1)
        : (stage === ST.S ? -1 : ((stage === ST.L || stage === ST.B || stage === ST.F) ? 1
          : (isShortContext(dcRoute, dc.direction || a.direction || ledgerDir[pair]) ? -1 : 1)));
      var bars4 = frameBars(pair, '4h');
      var geo = donchian(bars4, dcRoute, pairDirHint < 0);
      var cand = a.candidate || {};
      var tlV = nv(dcRoute && dcRoute.trigger_long), tsV = nv(dcRoute && dcRoute.trigger_short);
      var atrV = nv(a.strategy_context && a.strategy_context.model_context && a.strategy_context.model_context.atr14);
      if (!geo && dcRoute) {
        var tl = tlV, ts = tsV;
        var c4 = nv(dcRoute.close_4h);
        if (!isNum(c4)) c4 = price;
        var atr4 = atrV;
        var isShortRoute = pairDirHint < 0 || isShortContext(dcRoute, dc.direction || a.direction);
        var trigRoute = isShortRoute ? ts : tl;
        if (!isNum(trigRoute) && isNum(tl)) { trigRoute = tl; isShortRoute = false; }
        if (!isNum(trigRoute) && isNum(ts)) { trigRoute = ts; isShortRoute = true; }
        if (isNum(trigRoute)) {
          var stopRoute = isNum(atr4) ? (isShortRoute ? trigRoute + 3 * atr4 : trigRoute - 3 * atr4)
            : (isNum(c4) ? trigRoute * (isShortRoute ? 1.02 : 0.98) : null);
          geo = {
            hi: nv(dcRoute.hi), lo: nv(dcRoute.lo), trig: trigRoute, stop: stopRoute, atr: atr4,
            short: isShortRoute, price: c4,
            gap: isNum(c4) && trigRoute ? (isShortRoute ? (c4 - trigRoute) / c4 : (trigRoute - c4) / c4) * 100 : null
          };
        }
      }
      if (!geo && isNum(cand.entry_price) && isNum(cand.stop_price)) {
        geo = { trig: cand.entry_price, stop: cand.stop_price, price: price,
          gap: price ? (isNum(cand.entry_price) ? (pairDirHint < 0 ? (price - cand.entry_price) / price : (cand.entry_price - price) / price) * 100 : null) : null };
      }
      /* 距触发按方向取正确触发轨：持空/盯空/下行冷却均使用空头触发轨与空头止损 */
      var price4 = isNum(geo && geo.price) ? geo.price : price;
      var wantShort = pairDirHint < 0;
      if (geo && isNum(price4)) {
        var trigBySide = wantShort ? tsV : tlV;
        if (!isNum(trigBySide) && isNum(geo.trig)) trigBySide = geo.trig;
        if (isNum(trigBySide)) {
          geo.trig = trigBySide;
          geo.short = wantShort;
          if (isNum(atrV)) geo.stop = wantShort ? trigBySide + 3 * atrV : trigBySide - 3 * atrV;
          geo.gap = (wantShort ? (price4 - trigBySide) : (trigBySide - price4)) / price4 * 100;
        }
      }
      var ema200 = null;
      if (Array.isArray(a.levels)) {
        a.levels.forEach(function (lv) { if (lv && /ema200/i.test(String(lv.label || '')) && isNum(lv.price)) ema200 = lv.price; });
      }
      if (!isNum(ema200) && isNum(dcRoute && dcRoute.ema200)) ema200 = nv(dcRoute.ema200);
      if (!isNum(ema200) && isNum(pt4.ema60)) ema200 = pt4.ema60;
      var sym = pair.split('/')[0].split('-')[0];
      var fam = /^(XAU|XAG)$/i.test(sym) ? 'gold' : (/^(BZ|CL|NATGAS)$/i.test(sym) ? 'oil' : (/^(BTC|ETH|SOL)$/i.test(sym) ? 'crypto' : 'equity'));
      var cap = fam === 'gold' ? 8 : (fam === 'oil' ? 6 : (fam === 'crypto' ? 6 : 10));
      var volRatio = 1, chg24 = null;
      if (Array.isArray(bars4) && bars4.length >= 6) {
        var lb = bars4[bars4.length - 1];
        var lClose = nv(lb && lb.c);
        var lRng = (lb && isNum(nv(lb.h)) && isNum(nv(lb.l)) && lClose > 0) ? (nv(lb.h) - nv(lb.l)) / lClose * 100 : 0;
        var prevB = bars4.slice(Math.max(0, bars4.length - 15), bars4.length - 1);
        var sumR = 0, cntR = 0;
        prevB.forEach(function (b) {
          var bc = nv(b && b.c);
          if (bc > 0 && isNum(nv(b.h)) && isNum(nv(b.l))) { sumR += (nv(b.h) - nv(b.l)) / bc * 100; cntR++; }
        });
        var avgR = cntR ? (sumR / cntR) : 0;
        if (avgR > 0 && lRng > 0) volRatio = lRng / avgR;
        if (bars4.length >= 7 && lClose > 0) {
          var c24 = nv(bars4[bars4.length - 7] && bars4[bars4.length - 7].c);
          if (c24 > 0) chg24 = (lClose / c24 - 1) * 100;
        }
      }
      var gapVal = geo && isNum(geo.gap) ? geo.gap : null;
      var isHot = (stage === ST.L || stage === ST.S) && gapVal != null && Math.abs(gapVal) <= 1.8;
      var isAnomaly = (volRatio >= 1.85) || (chg24 != null && Math.abs(chg24) >= 4.5);
      var anomScore = Math.max(volRatio, chg24 != null ? Math.abs(chg24) / 2.2 : 0);
      return {
        pair: pair, sym: sym, fam: fam,
        price: price, trigger: geo ? geo.trig : null, stop: geo ? geo.stop : null,
        gap: gapVal,
        stopPct: geo && isNum(geo.trig) && isNum(geo.stop) ? Math.abs(geo.stop - geo.trig) / geo.trig * 100 : null,
        ema200: ema200, hi: geo ? geo.hi : null, lo: geo ? geo.lo : null,
        stage: stage, cap: cap, pending: pending,
        earnDate: earnNext[sym] || null,
        newsState: (m.news && m.news.state) || null,
        dir: pairDirHint,
        bars4: bars4,
        volRatio: volRatio, chg24: chg24, isHot: isHot, isAnomaly: isAnomaly, anomScore: anomScore
      };
    });
    S.pendingCand = [];
    S.contracts.forEach(function (c) { c.pending.forEach(function (p) { S.pendingCand.push(p); }); });
    var keys = Object.keys(holdingPairs);
    if (!S.selected || S.contracts.every(function (c) { return c.pair !== S.selected; })) {
      S.selected = (keys.length ? keys[0] : (S.contracts[0] && S.contracts[0].pair)) || null;
    }
    var q = new URLSearchParams(location.search).get('pair');
    if (q) {
      var hit = S.contracts.filter(function (c) { return c.pair === q || c.sym === q; })[0];
      if (hit) S.selected = hit.pair;
    }
    S.posRows = posRows; S.trail = trail; S.posTotals = pos.totals_by_settlement || null;
    S.holdingPairs = holdingPairs;
  }

  /* ---------------- KPIs / header ---------------- */
  function svc() { return (S.status && S.status.service) || {}; }
  function engine() { return (S.status && S.status.engine) || {}; }
  function alerts() { return (S.status && S.status.health_alerts) || {}; }
  function hostMetrics() { return (S.status && S.status.host_metrics) || {}; }
  function releaseLabel() {
    var rel = (S.status && S.status.release) || {};
    return rel.release && rel.release !== 'unknown' ? String(rel.release) : '—';
  }
  function alertEvents() { return alerts().events || []; }
  function activeAlerts() {
    return alertEvents().filter(function (e) { return String(e.current_state || '').toUpperCase() !== 'RESOLVED'; });
  }
  function resolved24h() {
    var cut = Date.now() - 86400000;
    return alertEvents().filter(function (e) {
      if (String(e.current_state || '').toUpperCase() !== 'RESOLVED') return false;
      var d = dateOf(e.resolved_at || e.last_seen_at); return d && d.getTime() > cut;
    });
  }
  function equity() {
    var ob = (S.status && S.status.operator_summary && S.status.operator_summary.account_balance) || {};
    var assets = ob.assets || [];
    var u = assets.filter(function (a) { return String(a.asset).toUpperCase() === 'USDT'; })[0] || assets[0] || {};
    var v = [u.walletBalance, u.marginBalance, u.availableBalance].map(nv).filter(function (x) { return x != null; })[0];
    if (v == null) v = nv(engine().allocation_cycle && engine().allocation_cycle.fixed_opening_basis);
    if (v == null) v = nv(engine().account_observation && engine().account_observation.total_wallet_balance);
    return isNum(v) ? v : null;
  }
  function positions() {
    var pos = (S.status && S.status.operator_summary && S.status.operator_summary.position_exposure) || {};
    var rows = pos.rows || [];
    /* 仅当交易所账本未完整返回时才用引擎在仓 + 决策轨迹回填 */
    var complete = String(pos.status || '').toUpperCase() === 'COMPLETE';
    if (!rows.length && !complete) {
      var trades = (S.status && S.status.engine && S.status.engine.open_trades) || [];
      rows = trades.filter(function (t) { return t && nv(t.count) > 0; }).map(function (t) {
        var adv = adoptedFor(t.pair);
        var c = (S.contracts || []).filter(function (x) { return x.pair === t.pair; })[0];
        return {
          pair: t.pair, symbol: String(t.pair).split('/')[0], direction: String(t.side || '').toUpperCase(),
          signed_quantity: nv(t.count), mark_price: c ? c.price : (adv ? adv.price : null),
          net_notional: null, quote_currency: 'USDT', settlement_currency: 'USDT',
          exchange_stop_price: adv ? adv.stop : null
        };
      });
    }
    return rows.map(function (p) {
      var q = nv(p.signed_quantity);
      return {
        pair: p.pair, symbol: p.symbol, direction: p.direction,
        quantity: q, mark: nv(p.mark_price), notional: nv(p.net_notional),
        settlement: p.settlement_currency || p.quote_currency,
        exchange_stop_price: nv(p.exchange_stop_price) != null ? nv(p.exchange_stop_price) : stopFor(p.pair)
      };
    });
  }
  function entryFor(pair) {
    var ops = (S.analytics && S.analytics.open_positions) || [];
    for (var j = 0; j < ops.length; j++) {
      if (ops[j] && ops[j].pair === pair && isNum(nv(ops[j].open_rate))) return nv(ops[j].open_rate);
    }
    var rows = (engine().recent_decision_trail && engine().recent_decision_trail.rows) || [];
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].pair === pair && nv(rows[i].price) != null && rows[i].state === 'ADOPTED') return nv(rows[i].price);
    }
    return null;
  }
  function adoptedFor(pair) {
    var e = entryFor(pair), s = stopFor(pair);
    if (e != null || s != null) return { price: e, stop: s };
    var rows = (engine().recent_decision_trail && engine().recent_decision_trail.rows) || [];
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].pair === pair && rows[i].state === 'ADOPTED') {
        return { price: nv(rows[i].price), stop: nv(rows[i].stop) };
      }
    }
    return null;
  }
  function stopFor(pair) {
    var po = (alerts().protection_observation && alerts().protection_observation.rows) || [];
    for (var k = 0; k < po.length; k++) {
      var hp = po[k] && po[k].hard_parent;
      if (po[k] && po[k].pair === pair && hp && isNum(nv(hp.trigger_price))) return nv(hp.trigger_price);
    }
    var ops = (S.analytics && S.analytics.open_positions) || [];
    for (var j = 0; j < ops.length; j++) {
      if (ops[j] && ops[j].pair === pair && isNum(nv(ops[j].stop_loss))) return nv(ops[j].stop_loss);
    }
    var rows = (engine().recent_decision_trail && engine().recent_decision_trail.rows) || [];
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].pair === pair && nv(rows[i].stop) != null && rows[i].state === 'ADOPTED') return nv(rows[i].stop);
    }
    return null;
  }
  function stopsCovered() {
    return positions().filter(function (p) { return p.exchange_stop_price || p.stop_price; }).length;
  }

  var HELD_SLOTS = 5;
  function qfmt(v) {
    var x = nv(v);
    if (x == null) return '—';
    var ax = Math.abs(x);
    if (ax >= 100) return x.toFixed(2);
    if (ax >= 1) return Number(x.toFixed(3)).toString();
    return Number(x.toFixed(6)).toString();
  }
  /* 右栏顶部固定列出全部实盘在仓（最多 5 槽）及外部平仓待核销原账单 */
  function renderHeldBar() {
    var host = document.querySelector('.right-panel');
    if (!host) return;
    var rows = positions().filter(function (p) { return nv(p.quantity) !== 0; });
    var unrec = S.unreconciledTrades || [];
    var bar = document.getElementById('held-bar');
    if (!rows.length && !unrec.length) { if (bar) bar.hidden = true; return; }
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'held-bar';
      bar.className = 'held-bar';
      var head = host.firstElementChild;
      if (head && head.nextSibling) host.insertBefore(bar, head.nextSibling);
      else host.insertBefore(bar, host.firstChild);
    }
    bar.hidden = false;
    var slots = rows.slice(0, HELD_SLOTS);
    var headExtra = unrec.length ? (' · 待核销 <b>' + unrec.length + '</b>') : '';
    var liveHtml = slots.map(function (p) {
      var sq = nv(p.quantity);
      var isLong = String(p.direction || '').toUpperCase().indexOf('SHORT') < 0 && !(sq != null && sq < 0);
      var sym = String(p.pair).split('/')[0];
      var ent = nv(entryFor(p.pair)), mk = nv(p.mark), stp = nv(p.exchange_stop_price);
      var pnl = (ent && mk) ? ((isLong ? (mk - ent) : (ent - mk)) / ent * 100) : null;
      return '<button type="button" class="held-row' + (p.pair === S.selected ? ' active' : '') + '" data-on="pickSym|' + esc(sym) + '">' +
        '<div class="hr-top">' +
          '<span class="hr-sym">' + esc(sym) + '</span>' +
          '<span class="hr-side ' + (isLong ? 'long' : 'short') + '">' + (isLong ? '多' : '空') + ' ' + esc(qfmt(Math.abs(sq || 0))) + '</span>' +
          '<span class="hr-pnl ' + (pnl == null ? '' : (pnl >= 0 ? 'up' : 'dn')) + '">' + (pnl == null ? '—' : pct(pnl)) + '</span>' +
        '</div>' +
        '<div class="hr-meta">' +
          '<span>入 ' + (ent != null ? fmt(ent, 2) : '—') + '</span>' +
          '<span>现 ' + (mk != null ? fmt(mk, 2) : '—') + '</span>' +
          '<span>止 ' + (stp != null ? fmt(stp, 2) : '—') + '</span>' +
        '</div></button>';
    }).join('');
    var unrecHtml = unrec.slice(0, HELD_SLOTS).map(function (u) {
      var isLong = u.direction !== 'SHORT';
      var ent = nv(entryFor(u.pair));
      return '<button type="button" class="held-row diverged' + (u.pair === S.selected ? ' active' : '') + '" data-on="pickSym|' + esc(u.symbol) + '">' +
        '<div class="hr-top">' +
          '<span class="hr-sym">' + esc(u.symbol) + '</span>' +
          '<span class="hr-side ' + (isLong ? 'long' : 'short') + '">' + (isLong ? '多' : '空') + ' · 已平待核销</span>' +
          '<span class="hr-pnl warn">点此核销</span>' +
        '</div>' +
        '<div class="hr-meta">' +
          '<span>原入 ' + (ent != null ? fmt(ent, 2) : '—') + '</span>' +
          '<span>交易所 0 仓位</span>' +
        '</div></button>';
    }).join('');
    bar.innerHTML =
      '<div class="hb-head"><span class="hb-title">实盘在仓 <b>' + rows.length + ' / ' + HELD_SLOTS + '</b>' + headExtra + '</span>' +
      '<span class="hb-hint">点击切主图</span></div>' +
      '<div class="hb-list">' + liveHtml + unrecHtml + '</div>';
  }
  function renderHeader() {
    var s = svc();
    var pid = s.MainPID || '—';
    var nr = isNum(s.NRestarts) ? s.NRestarts : '—';
    var st = String(s.ActiveState || 'UNKNOWN');
    var errs = activeAlerts().length;
    var rel = releaseLabel();
    $('brand-sub').textContent = '全景观测台 · ' + rel + ' · ' + (errs ? errs + ' 活跃告警' : '0 ERROR');
    var pill = $('top-health-pill'), dot = $('top-health-dot'), txt = $('top-health-txt');
    pill.className = 'status-tag';
    dot.className = 'pulse-dot long';
    if (errs > 0) { pill.classList.add('coral'); dot.className = 'pulse-dot short'; txt.textContent = errs + ' 活跃告警'; }
    else if (resolved24h().length) { pill.classList.add('teal'); txt.textContent = '已自愈 · 0 活跃告警'; }
    else { pill.classList.add('teal'); txt.textContent = 'LIVE · 0 ERROR'; }
    var holding = positions();
    $('live-clock-sub').textContent = 'MainPID ' + pid + ' · ' + holding.length + ' 持仓 · ' + (engine().stored_unresolved_submission_count || 0) + ' 未决';
    var clock = $('live-clock');
    clock.title = 'PID ' + pid + ' / NRestarts ' + nr;
    var now = new Date();
    var stamp = pad2(now.getHours()) + ':' + pad2(now.getMinutes()) + ':' + pad2(now.getSeconds());
    if (!clock.dataset.stamp || clock.dataset.stamp !== stamp) {
      clock.dataset.stamp = stamp;
    }
    $('portal-version').textContent = rel + ' · ' + errs + ' 活跃告警';
    renderPortalLabels();
  }
  function renderPortalLabels() {
    var counts = stageCounts();
    var total = (S.contracts || []).length;
    var hm = hostMetrics();
    var fresh = newsFreshnessInfo();
    var near = nextEarnings(1)[0];
    var eq = equity(), pos = positions();
    var sets = [
      ['jl-0', '合约星图 · ' + (S.status ? total : '—'), S.status ? ('多 ' + counts.L + ' · 空 ' + counts.S + ' · 持 ' + counts.H) : '读取中'],
      ['jl-1', '新闻 & 催化', S.status ? (fresh.staleHours >= 6 ? ('源滞后 ' + Math.round(fresh.staleHours) + 'h') : ('观察 ' + newsStats().watch + ' · PASS')) : '读取中'],
      ['jl-2', '运行态 & 4核', S.status ? ('主核 ' + (isNum(hm.owner_cpu_pct) ? Math.round(hm.owner_cpu_pct) + '%' : '—') + ' · 内存 ' + (isNum(hm.mem_used_pct) ? Math.round(hm.mem_used_pct) + '%' : '—')) : '读取中'],
      ['jl-3', '财报 & 日程', S.status ? (near ? (near.sym + ' T-' + Math.max(0, daysTo(near.d) || 0) + 'd') : '宏观日程就绪') : '读取中'],
      ['jl-4', (eq == null ? '—' : '$' + money(eq)) + ' USDT', S.status ? (pos.length ? (pos.length + ' 笔实盘在仓') : '空仓待命') : '读取中']
    ];
    sets.forEach(function (it) {
      var strong = $(it[0] + '-t'), sub = $(it[0] + '-s');
      if (strong) strong.textContent = it[1];
      if (sub) sub.textContent = it[2];
    });
  }

  function renderProxStrip() {
    /* 只收真正的待触发合约（盯多/盯空）；冷却、恐慌、逆滤一律不进顶栏胶囊 */
    var top = S.contracts.filter(function (c) {
      return c.gap != null && (c.stage === ST.L || c.stage === ST.S);
    }).sort(function (a, b) { return Math.abs(a.gap) - Math.abs(b.gap); }).slice(0, 4);
    var box = $('prox-strip');
    if (!top.length) { box.innerHTML = '<span class="px-pill muted">近触发距离 · 暂无待触发</span>'; return; }
    box.innerHTML = top.map(function (c) {
      var long = c.stage === ST.L;
      var hot = Math.abs(c.gap) <= 1.0 ? (long ? ' hot-long' : ' hot-short') : '';
      return '<button class="px-pill' + hot + '" data-on="pickSym|' + esc(c.sym) + '"><b>' + esc(c.sym) + '</b>' +
        '<span class="' + (long ? 'cyan' : 'coral') + '">' + pct(c.gap) + '</span></button>';
    }).join('');
  }

  function cardFoot(lid, rid, ltxt, rtxt) { var l = $(lid), r = $(rid); if (l) l.textContent = ltxt; if (r) r.textContent = rtxt; }

  function renderKPIs() {
    var s = svc(), en = engine(), al = alerts();
    var errs = activeAlerts().length;
    var pid = s.MainPID || '—';
    var badge = $('kpi-alert-badge');
    badge.className = 'badge ' + (errs ? 'coral' : 'teal');
    badge.textContent = errs ? '⚠ 需关注' : '自愈正常';
    $('kpi-alert-val').textContent = errs ? (errs + ' 活跃告警') : (resolved24h().length + ' 起已自愈');
    cardFoot('kpi-alert-foot-l', 'kpi-alert-foot-r', 'MainPID ' + pid, '未决提交 ' + (en.stored_unresolved_submission_count || 0));

    var eq = equity(), pos = positions();
    var ab = $('kpi-acct-badge');
    ab.className = 'badge ' + (pos.length ? 'gold' : 'ice');
    ab.textContent = pos.length ? pos.length + ' 实盘持仓' : '空仓待命';
    $('kpi-acct-val').textContent = eq != null ? ('$' + money(eq) + ' USDT') : '— USDT';
    var slots = { 0: 0, 1: 0 };
    S.contracts.forEach(function (c) { if (c.stage === ST.H) slots[c.dir < 0 ? 1 : 0]++; });
    cardFoot('kpi-acct-foot-l', 'kpi-acct-foot-r', '多 ' + slots[0] + '/' + HELD_SLOTS + ' · 空 ' + slots[1] + '/' + HELD_SLOTS, '止损覆盖 ' + stopsCovered() + '/' + pos.length);

    var counts = stageCounts();
    $('kpi-stage-badge').textContent = (counts.H || 0) + ' 持仓 · ' + (counts.L + counts.S) + ' 待触发';
    $('kpi-stage-val').innerHTML = '多 <b class="cyan">' + (counts.L || 0) + '</b> · 空 <b class="coral">' + (counts.S || 0) + '</b> · 逆滤 <b class="gold">' + (counts.B || 0) + '</b> · 恐慌 <b class="ice">' + (counts.F || 0) + '</b>';
    $('kpi-stage-foot-l').textContent = '4h EMA200 顺势门禁 · ' + S.contracts.length + ' 合约';

    var nb = $('kpi-news-badge');
    var confirm = newsStats();
    var fresh = newsFreshnessInfo();
    if (confirm.veto) {
      nb.className = 'badge coral';
      nb.textContent = 'VETO ' + confirm.veto;
    } else if (fresh.staleHours >= 6) {
      nb.className = 'badge gold';
      nb.textContent = '源滞后 ' + Math.round(fresh.staleHours) + 'h';
    } else {
      nb.className = 'badge teal';
      nb.textContent = 'PASS';
    }
    $('kpi-news-val').textContent = '观察 ' + confirm.watch + ' · 通过 ' + confirm.pass;
    $('kpi-news-foot-l').textContent = fresh.staleHours >= 6
      ? ('最新新闻 ' + Math.round(fresh.staleHours) + 'h 前 · ' + fresh.reason)
      : ('已核实 ' + confirm.confirmed + ' 条 · 待复核 ' + confirm.partial);

    var near = nextEarnings(2);
    var eb = $('kpi-earn-badge');
    eb.className = 'badge ice';
    var nearest = near[0];
    if (nearest) {
      var d = daysTo(nearest.d);
      eb.textContent = (d != null && d >= 0 ? 'T-' + d + 'd' : '进行中');
      eb.textContent = (d != null && d >= 0) ? 'T-' + d + 'd' : '进行中';
      $('kpi-earn-val').textContent = nearest.sym + ' · ' + (SYM_CN[nearest.sym] || '美股') + ' · ' +
        (d != null && d >= 0 ? 'T-' + d + 'd 倒计时' : '窗口进行中');
      $('kpi-earn-foot-l').textContent = '最近窗口 ' + bjTime(nearest.d);
    } else {
      eb.textContent = '±24h';
      var coveredEq = (S.contracts || []).filter(function (x) { return x.fam === 'equity'; }).length;
      $('kpi-earn-val').textContent = '已覆盖 ' + coveredEq + ' 只美股 · 暂无 ±24h 窗口';
      $('kpi-earn-foot-l').textContent = '财报日程已同步';
    }
    var sc = (S.status && S.status.strategy_catalog) || {};
    var scTxt = String(sc.status || '');
    $('kpi-earn-foot-r').textContent = /UNKNOWN|DRIFT/i.test(scTxt) ? '目录漂移 · 已回退缓存' : '目录 ' + (scTxt || '—');
  }

  var STAGE_KEY = { HOLDING: 'H', WATCH_LONG: 'L', WATCH_SHORT: 'S', EMA200_BLOCKED: 'B', STANDBY: 'F' };
  function stageCounts() {
    var c = { H: 0, L: 0, S: 0, B: 0, F: 0 };
    S.contracts.forEach(function (x) { var k = STAGE_KEY[x.stage]; if (k) c[k]++; });
    return c;
  }
  function nextEarnings(n) {
    var list = [];
    S.contracts.forEach(function (c) {
      if (c.earnDate) list.push({ sym: c.sym, d: c.earnDate });
    });
    list.sort(function (a, b) { return a.d - b.d; });
    var seen = {}, out = [];
    list.forEach(function (x) { if (out.length < (n || 1) && !seen[x.sym]) { seen[x.sym] = 1; out.push(x); } });
    return out;
  }

  function newsFreshnessInfo() {
    var evs = (S.news && S.news.events) || [];
    var latest = 0;
    evs.forEach(function (g) {
      ((g && g.records) || []).forEach(function (r) {
        var d = dateOf(r && (r.published_at || r.available_at || r.received_at));
        if (d && d.getTime() > latest) latest = d.getTime();
      });
    });
    var sh = (S.status && S.status.source_health && S.status.source_health.rows) || [];
    var limited = sh.some(function (r) { return r && /RATE_LIMITED/i.test(String(r.status || '') + ' ' + JSON.stringify(r.reasons || [])); });
    var staleHours = latest ? Math.max(0, (Date.now() - latest) / 3600000) : 0;
    var reason = limited ? 'GDELT 限频' : '上游静默';
    return { latest: latest, staleHours: staleHours, reason: reason };
  }

  function newsStats() {
    var n = S.news || {};
    if (n.counts) {
      var cc = n.counts;
      return {
        pass: nv(cc.pass_) || nv(cc.pass) || 0, watch: nv(cc.watch) || 0, veto: nv(cc.veto) || 0,
        confirmed: nv(cc.confirmed) || 0, partial: nv(cc.partial) || 0
      };
    }
    var ev = n.events || [];
    var pass = 0, watch = 0, veto = 0, confirmed = 0, partial = 0;
    ev.forEach(function (g) {
      var recs = g.records || [];
      recs.forEach(function (r) {
        if (r.status === 'confirmed') confirmed++;
        if (r.status === 'partial') partial++;
      });
      var impacts = g.mappings || [];
      var hasCur = /CURRENT_RESEARCH_CANDIDATE/.test(String(g.use_state || ''));
      if (!hasCur) return;
      var dirs = impacts.map(function (m) { return String((m && m.direction) || ''); }).join(' ');
      if (/VETO|NEGATIVE/i.test(dirs)) veto++;
      else if (impacts.length) watch++;
      else pass++;
    });
    return { pass: pass, watch: watch, veto: veto, confirmed: confirmed, partial: partial };
  }

  /* ---------------- sidebar ---------------- */
  function famLabel(fam) {
    return fam === 'gold' ? '贵金属' : (fam === 'oil' ? '原油' : (fam === 'crypto' ? '加密' : '股票'));
  }
  function gapText(gap) {
    if (gap == null) return '—';
    return '距 ' + Math.abs(gap).toFixed(2) + '%';
  }
  function ensureHoldingPill() {
    var box = $('sb-pills');
    if (!box || box.querySelector('[data-flt="HOLDING"]')) return;
    var btn = document.createElement('button');
    btn.className = 'sb-pill';
    btn.setAttribute('data-flt', 'HOLDING');
    btn.textContent = '持仓 0';
    var all = box.querySelector('[data-flt="all"]');
    if (all && all.nextSibling) box.insertBefore(btn, all.nextSibling); else box.appendChild(btn);
  }
  function ensureRadarBar() {
    var pillsEl = $('sb-pills');
    if (!pillsEl || $('sb-radar-bar')) return;
    var bar = document.createElement('div');
    bar.id = 'sb-radar-bar';
    bar.className = 'sb-radar-bar';
    bar.innerHTML =
      '<button type="button" class="sbr-btn active" data-sbsort="value" title="按持仓与临近触发机会排序（快捷键 ↑/↓ 切换合约）">🎯 操作价值</button>' +
      '<button type="button" class="sbr-btn" data-sbsort="anomaly" title="按 4h 振幅倍数与 24h 涨跌幅揪出异常波动合约">⚡ 异常波动 <em id="sbr-anom-cnt">0</em></button>';
    pillsEl.parentNode.insertBefore(bar, pillsEl.nextSibling);
    if (!$('sb-kbd-hint')) {
      var kh = document.createElement('div');
      kh.id = 'sb-kbd-hint';
      kh.className = 'sb-kbd-hint';
      kh.innerHTML = '<kbd>↑↓</kbd>切合约 <kbd>1-4</kbd>周期 <kbd>M</kbd>暗黑 <kbd>Esc</kbd>返回';
      pillsEl.parentNode.appendChild(kh);
    }
  }
  function renderSidebar() {
    ensureHoldingPill();
    ensureRadarBar();
    var pills = { all: S.contracts.length, WATCH_LONG: 0, WATCH_SHORT: 0, EMA200_BLOCKED: 0, STANDBY: 0, HOLDING: 0 };
    var anomCnt = 0;
    S.contracts.forEach(function (c) {
      pills[c.stage] = (pills[c.stage] || 0) + 1;
      if (c.isAnomaly) anomCnt++;
    });
    var acEl = $('sbr-anom-cnt'); if (acEl) acEl.textContent = String(anomCnt);
    var sortMode = S.sbSort || 'value';
    $$('#sb-radar-bar .sbr-btn').forEach(function (b) { b.classList.toggle('active', b.dataset.sbsort === sortMode); });
    $$('#sb-pills .sb-pill').forEach(function (b) {
      var f = b.dataset.flt;
      b.classList.toggle('active', f === S.filter);
      b.textContent = ({ all: '全部', WATCH_LONG: '盯多', WATCH_SHORT: '盯空', EMA200_BLOCKED: '逆滤', STANDBY: '恐慌', HOLDING: '持仓' }[f] || f) + ' ' + (pills[f] || 0);
    });
    $('sb-count').textContent = (pills.HOLDING || 0) + ' 持仓 / ' + S.contracts.length;
    var rows = S.contracts.slice().sort(function (a, b) {
      if (sortMode === 'anomaly') {
        var aa = a.isAnomaly ? 0 : 1, ba = b.isAnomaly ? 0 : 1;
        if (aa !== ba) return aa - ba;
        return (b.anomScore || 0) - (a.anomScore || 0);
      }
      var ah = a.stage === ST.H ? 0 : 1, bh = b.stage === ST.H ? 0 : 1;
      if (ah !== bh) return ah - bh;
      var ahot = a.isHot ? 0 : 1, bhot = b.isHot ? 0 : 1;
      if (ahot !== bhot) return ahot - bhot;
      return Math.abs(a.gap == null ? 999 : a.gap) - Math.abs(b.gap == null ? 999 : b.gap);
    });
    if (S.filter !== 'all') rows = rows.filter(function (c) { return c.stage === S.filter; });
    S.visibleSyms = rows.map(function (c) { return c.sym; });
    var box = $('sb-list');
    if (!rows.length) { box.innerHTML = '<div class="sb-empty">该过滤器下无合约</div>'; return; }
    box.innerHTML = rows.map(function (c) {
      var st = stageTag(c.stage);
      var er = c.earnDate ? daysTo(c.earnDate) : null;
      var mark = er != null && er >= 0 && er <= 30 ? '<i class="earn-mark" title="财报临近 ±24h 保护">●</i>' : '';
      var badges = '';
      if (c.isHot) badges += '<i class="sb-hot-ic" title="距触发轨 ≤ 1.8%，高操作价值">🎯</i>';
      if (c.isAnomaly) {
        var anomTxt = c.chg24 != null && Math.abs(c.chg24) >= 4.5 ? ((c.chg24 > 0 ? '+' : '') + c.chg24.toFixed(1) + '%') : (c.volRatio.toFixed(1) + '×');
        badges += '<i class="sb-anom-ic" title="异常波动雷达：最新 4h 振幅 ' + c.volRatio.toFixed(1) + '× / 24h ' + (c.chg24 != null ? pct(c.chg24) : '—') + '">⚡' + esc(anomTxt) + '</i>';
      }
      var subVal = sortMode === 'anomaly'
        ? (c.chg24 != null ? ('24h ' + (c.chg24 > 0 ? '+' : '') + c.chg24.toFixed(1) + '%') : (c.volRatio.toFixed(1) + '×波'))
        : gapText(c.gap);
      var rowCls = 'sb-item' + (c.pair === S.selected ? ' active' : '') + (c.isHot ? ' is-hot' : '') + (c.isAnomaly ? ' is-anom' : '');
      return '<div class="' + rowCls + '" data-on="pickSym|' + esc(c.sym) + '" role="button" tabindex="0">' +
        '<div class="sb-left"><b>' + esc(c.sym) + badges + '</b><span class="sb-name">' + esc(famLabel(c.fam)) + mark + '</span></div>' +
        '<div class="sb-right"><span class="sb-tag ' + st.cls + '">' + st.short + '</span><small class="sb-gap ' + (c.isAnomaly && sortMode === 'anomaly' ? 'coral' : (c.gap == null ? 'muted' : (Math.abs(c.gap) < 1.8 ? 'gold' : ''))) + '">' + esc(subVal) + '</small></div></div>';
    }).join('');
    var cur = S.contracts.filter(function (c) { return c.pair === S.selected; })[0];
    if (cur) highlightSidebar(cur);
  }
  function highlightSidebar(cur) {
    $$('#sb-list .sb-item').forEach(function (el) { el.classList.toggle('active', el.dataset.on === 'pickSym|' + cur.sym); });
  }

  function stageTag(stage) {
    var map = {
      HOLDING: { txt: '持仓中', short: '持仓', cls: 'st-holding' },
      WATCH_LONG: { txt: '盯多 · 待越带', short: '盯多', cls: 'st-long' },
      WATCH_SHORT: { txt: '盯空 · 待破带', short: '盯空', cls: 'st-short' },
      EMA200_BLOCKED: { txt: '逆势过滤 · 拦截', short: '逆滤', cls: 'st-block' },
      STANDBY: { txt: '恐慌待命', short: '恐慌', cls: 'st-standby' },
      COOLDOWN: { txt: '冷却 · 观察', short: '冷却', cls: 'st-cool' }
    };
    return map[stage] || map.STANDBY;
  }

  /* ---------------- chart card + right panel ---------------- */
  function cur() { return S.contracts.filter(function (c) { return c.pair === S.selected; })[0] || null; }

  function renderChartCard() {
    var c = cur();
    if (!c) return;
    $('c-title').textContent = c.pair;
    var tag = $('c-stage-badge');
    var st = stageTag(c.stage);
    tag.className = 'stage-tag ' + st.cls;
    tag.textContent = st.txt;
    $('c-subtitle').textContent = '15m K 线 · 触发轨 ' + fmt(c.trigger, 2) + ' · 结构止损 ' + fmt(c.stop, 2) +
      (c.stopPct != null ? '（' + c.stopPct.toFixed(2) + '%）' : ' · 止损未观测') + ' · 4h EMA200 ' + fmt(c.ema200, 2);
    $('btn-band').classList.toggle('active', S.showBand);
    $('btn-ema200').classList.toggle('active', S.showEma);
    drawKline();
  }

  function klineView(bars) {
    var total = bars.length;
    var zoom = CLAMP(Math.round(S.kZoom) || 80, 24, 260);
    zoom = Math.min(zoom, total);
    var maxOff = Math.max(0, total - zoom);
    S.kOffset = CLAMP(Math.round(S.kOffset) || 0, 0, maxOff);
    var end = total - S.kOffset;
    var start = Math.max(0, end - zoom);
    return { view: bars.slice(start, end), start: start, end: end, total: total, zoom: zoom, maxOff: maxOff };
  }
  function drawKline() {
    var cv = $('kline-canvas'); if (!cv) return;
    var c = cur(); if (!c) return;
    var bars = frameBars(c.pair, S.tf) || frameBars(c.pair, '4h');
    var empty = $('kline-empty');
    if (!bars && S.status && !S.wsLoading) {
      S.wsLoading = c.pair;
      loadWorkspace(c.pair).then(function () { S.wsLoading = null; });
    }
    if (!bars) { cv.getContext('2d') && clearCanvas(cv); empty.hidden = false; empty.textContent = S.wsLoading ? '正在加载 ' + c.sym + ' 实时序列…' : '暂无可用 K 线 · 实时序列未观测'; return; }
    empty.hidden = true;
    var kvw = klineView(bars);
    var ema = S.showEma ? (c.ema200 || sma(kvw.view, 40)) : null;
    plotCandles(cv, kvw.view, {
      ema: ema, trig: c.trigger, stop: c.stop, hi: c.hi, lo: c.lo,
      band: S.showBand, dir: c.dir, hover: S.hover
    });
  }
  function sma(bars, n) { var s = 0, k = 0; for (var i = Math.max(0, bars.length - n); i < bars.length; i++) { s += bars[i].c; k++; } return k ? s / k : null; }

  var EXIT_POLICY_TEXT = {
    'native-quote-target-v1': '动态目标止盈',
    'net-postfill-structure-v1': '成交后净结构跟踪止损',
    'full-formation-initial-stop-v1': '完整形态结构止损'
  };
  function exitPolicyText(pair) {
    var map = (S.status && S.status.holding_exit_policies) || {};
    var id = map[pair];
    if (!id) return '标准结构止损 + 定时复核';
    return EXIT_POLICY_TEXT[id] || String(id);
  }
  function renderRightPanel() {
    var c = cur();
    if (!c) return;
    var pos = positions().filter(function (p) { return p.pair === c.pair; })[0];
    var badge = $('p-risk-badge');
    badge.textContent = (c.stage === ST.H ? '实盘持仓' : '风险池 ' + c.cap + '%') ;
    badge.className = 'badge ' + (c.stage === ST.H ? 'teal' : 'gold');
    var banner = $('ema-banner');
    var closeBtn = $('btn-close-pos');
    banner.className = 'ema-banner';
    var openLedger = ((S.status && S.status.engine && S.status.engine.open_trades) || []).some(function (t) { return (t && (t.count || 0) > 0); });
    var ledgerDiverged = activeAlerts().some(function (a) { return a && a.code === 'POSITION_LEDGER_DIVERGENCE'; });
    var needsManualConfirm = c.stage === ST.H || openLedger || ledgerDiverged;
    if (c.stage === ST.H) {
      banner.classList.add('holding');
      var hDirLabel = (pos && pos.direction) ? pos.direction : (c.dir < 0 ? 'SHORT' : 'LONG');
      $('ema-banner-title').textContent = '实盘持仓中 · ' + hDirLabel + ' ' + (pos && pos.quantity != null ? qfmt(Math.abs(pos.quantity)) : '—');
      var markTxt = fmt(pos && pos.mark != null ? pos.mark : c.price, 2);
      $('ema-banner-sub').textContent = '入场 ' + fmt(entryFor(c.pair), 2) + ' · 标记 ' + markTxt +
        ' · 交易所止损 ' + fmt(pos && pos.exchange_stop_price, 2);
    } else if (isNum(c.ema200) && isNum(c.price)) {
      var dist = (c.price - c.ema200) / c.ema200 * 100;
      var pass = (c.dir > 0 && c.price > c.ema200) || (c.dir < 0 && c.price < c.ema200);
      banner.classList.add(pass ? 'pass' : 'block');
      $('ema-banner-title').textContent = pass ? '顺势放行 · 当前方向符合 4h EMA200' : '逆势过滤 · 当前方向偏离 4h EMA200';
      $('ema-banner-sub').textContent = '现价 ' + fmt(c.price, 2) + ' · EMA200 ' + fmt(c.ema200, 2) + ' · 偏离 ' + pct(dist);
    } else {
      $('ema-banner-title').textContent = 'EMA200 未观测';
      $('ema-banner-sub').textContent = '实时序列未返回 4h 指标';
    }
    if (closeBtn) {
      closeBtn.hidden = !needsManualConfirm;
      closeBtn.disabled = !needsManualConfirm;
      closeBtn.textContent = c.stage === ST.H ? '手动平仓' : '核销已平仓';
    }
    var kv = [
      ['实时价格', fmt(c.price, 2), ''],
      ['4h 箱体触发轨', fmt(c.trigger, 2), ''],
      ['距触发 %', pct(c.gap), Math.abs(c.gap || 99) < 1.5 ? 'gold' : ''],
      ['结构止损 3×4h ATR', fmt(c.stop, 2), ''],
      ['止损宽 / 风险池', (c.stopPct != null ? c.stopPct.toFixed(2) + '%' : '—') + ' · ' + c.cap + '%', ''],
      ['100U 预估亏损 / 上限', (c.stopPct != null ? c.stopPct.toFixed(2) + 'U / ' + c.cap.toFixed(2) + 'U' : '—'), ''],
      ['执行方式 / 冷却', '限价 · 冷却 ' + (c.pending.length ? c.pending.length + ' 待成交' : '未观测'), ''],
      ['4h EMA200', fmt(c.ema200, 2), ''],
      ['出场/止盈机制', exitPolicyText(c.pair), 'gold']
    ];
    $('p-kv-list').innerHTML = kv.map(function (r) {
      return '<div class="kv-row"><span>' + esc(r[0]) + '</span><b class="' + r[2] + '">' + esc(r[1]) + '</b></div>';
    }).join('');

    var gates = [];
    var ctx = routeCtx((S.status.analysis.rows || []).filter(function (x) { return x.pair === c.pair; })[0] || {});
    var gr = ctx.stress || {};
    gates.push({ t: '4h 箱体越带', ok: c.trigger != null && c.gap != null });
    gates.push({ t: '4h EMA200 顺势', ok: isNum(c.ema200) && isNum(c.price) ? ((c.dir > 0 && c.price > c.ema200) || (c.dir < 0 && c.price < c.ema200)) : false });
    /* V4.6.6：非美股不再显示“未观测”，新闻门禁给出明确放行文案 */
    var usGate = gr.us_stress_gate ? String(gr.us_stress_gate.status || gr.us_stress_gate.decision || '已评估') : '已评估';
    if (c.fam !== 'equity') usGate = '非美股 · 免检';
    gates.push({ t: 'US 交易时段风控门', ok: c.fam === 'equity' ? null : true, note: usGate });
    var newsPass = c.newsState ? /CLEAR|PASS|OK/i.test(String(c.newsState)) : null;
    var newsNote;
    if (newsPass === false) newsNote = String(c.newsState);
    else {
      var newsSeen = (S.news && Array.isArray(S.news.items)) ? S.news.items.length : 0;
      newsNote = newsSeen ? '已观测 ' + newsSeen + ' 条 · 放行' : '无催化 · 放行';
      if (newsPass !== true) newsPass = true;
    }
    gates.push({ t: '新闻催化复核', ok: newsPass, note: newsNote });
    $('p-gates').innerHTML = gates.map(function (g) {
      var cls = g.ok === true ? 'ok' : (g.ok === false ? 'no' : 'unk');
      return '<div class="gate-row"><span class="gate-dot ' + cls + '"></span><span class="gate-txt">' + esc(g.t) + '</span><b class="' + cls + '">' + (g.ok === true ? '通过' : (g.ok === false ? '拦截' : esc(g.note || '待核'))) + '</b></div>';
    }).join('');

    var intel = [];
    var nextE = c.earnDate ? bjTime(c.earnDate) : '';
    if (nextE) intel.push('<div class="ci-row"><span>财报窗口</span><b>' + nextE + ' · ±24h</b></div>');
    if (c.newsState) intel.push('<div class="ci-row"><span>新闻状态</span><b>' + esc(c.newsState) + '</b></div>');
    intel.push('<div class="ci-row"><span>持仓 / 挂单</span><b>' + (c.stage === ST.H ? '持仓 1' : '无持仓') + ' · ' + (engine().open_orders || []).filter(function (o) { return o.pair === c.pair && o.count > 0; }).length + ' 挂单</b></div>');
    $('contract-intel').innerHTML = '<div class="ci-title">当前合约情报</div>' + intel.join('');
  }

  function renderMomentum() {
    var box = $('mom-grid'); if (!box) return;
    var c = cur(); if (!c) return;
    var rows = (S.status.market_series && S.status.market_series.rows) || [];
    var row = rows.filter(function (r) { return r.pair === c.pair; })[0];
    var io = (row && row.indicator_observation) || null;
    var frames = (io && io.frames) || {};
    var ORDER = ['5m', '15m', '1h', '4h'];
    var any = false;
    var body = ORDER.map(function (tf) {
      var f = frames[tf] || {};
      var v = f.values || {};
      var mb = v.momentum_bias || {};
      var tp = v.two_pole || {};
      var observed = f.status === 'OBSERVED' || mb.status === 'OBSERVED';
      var dir = String(mb.dominant || '').toUpperCase();
      var dirTxt = observed ? ({ UP: '上行', DOWN: '下行', FLAT: '震荡' }[dir] || (dir || '—')) : '未观测';
      var dirCls = observed ? (dir === 'UP' ? 'teal' : (dir === 'DOWN' ? 'coral' : 'muted')) : 'muted';
      var osc = nv(tp.oscillator);
      var oscTxt = isNum(osc) ? osc.toFixed(2) : '—';
      var oscCls = !isNum(osc) ? 'muted' : (osc >= 0.6 ? 'teal' : (osc <= 0.4 ? 'coral' : 'gold'));
      if (observed) any = true;
      return '<div class="mom-row"><span class="mom-tf">' + tf + '</span>' +
        '<span class="mom-dir ' + dirCls + '">' + esc(dirTxt) + '</span>' +
        '<span class="mom-osc ' + oscCls + '">' + esc(oscTxt) + '</span></div>';
    }).join('');
    box.innerHTML = '<div class="mom-col-head"><span>周期</span><span>MBI 方向</span><span>Two-Pole</span></div>' + body;
    var lbl = $('mom-lbl');
    if (lbl) lbl.textContent = any ? rel(io && io.as_of) : '未观测';
  }

  function pressureTone(pct, warn, crit) {
    if (!isNum(pct)) return 'muted';
    if (pct >= crit) return 'coral';
    if (pct >= warn) return 'amber';
    return 'teal';
  }
  /* V4.7.3 · 严格 CSP (style-src 'self') 兼容：通过 CSSOM 设置宽度与点色，绝不写内联 style 属性 */
  function applyDataStyles(root) {
    if (!root) return;
    Array.prototype.forEach.call(root.querySelectorAll('[data-w]'), function (el) {
      el.style.width = el.dataset.w + '%';
    });
    Array.prototype.forEach.call(root.querySelectorAll('[data-dot]'), function (el) {
      el.style.background = el.dataset.dot;
      el.style.boxShadow = '0 0 8px ' + el.dataset.dot;
    });
  }

  function loadCommissionCoverage() {
    fetch('/api/commission-coverage', {cache: 'no-store'})
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (d && d.commission_coverage) { S.commission = d.commission_coverage; renderHostMetrics(); }
      })
      .catch(function () {});
  }

  function renderHostMetrics() {
    var hm = hostMetrics();
    var owner = $('hm-owner');
    if (!owner) return;
    var opct = hm.owner_cpu_pct;
    owner.textContent = isNum(opct) ? opct.toFixed(1) + '%' : '—';
    owner.className = 'host-v ' + pressureTone(opct, 70, 85);
    var ownerCell = owner.closest('.host-cell');
    var ownerTip = hm.owner_pid ? ('PID ' + hm.owner_pid + ' · RSS ' + fmt(hm.owner_rss_mb, 1) + 'M') : '未关联引擎进程';
    if ($('hm-owner-sub')) $('hm-owner-sub').textContent = ownerTip;
    if (ownerCell) ownerCell.title = ownerTip;
    var wpct = hm.worker_cpu_pct;
    var worker = $('hm-worker');
    worker.textContent = hm.worker_pid ? (isNum(wpct) ? wpct.toFixed(1) + '%' : '运行中') : '空闲';
    worker.className = 'host-v ' + (hm.worker_pid ? pressureTone(wpct, 80, 95) : 'muted');
    var workerCell = worker.closest('.host-cell');
    var workerTip = hm.worker_pid ? ('PID ' + hm.worker_pid + ' · RSS ' + fmt(hm.worker_rss_mb, 1) + 'M') : '无 spawn 子进程';
    if ($('hm-worker-sub')) $('hm-worker-sub').textContent = workerTip;
    if (workerCell) workerCell.title = workerTip;
    var mem = $('hm-mem');
    mem.textContent = isNum(hm.mem_used_pct) ? Math.round(hm.mem_used_pct) + '%' : '—';
    mem.className = 'host-v ' + pressureTone(hm.mem_used_pct, 80, 92);
    var memCell = mem.closest('.host-cell');
    var memTip = (isNum(hm.mem_used_gb) ? hm.mem_used_gb.toFixed(1) : '—') + ' / ' + (isNum(hm.mem_total_gb) ? hm.mem_total_gb.toFixed(1) : '—') + ' GB · load ' + (isNum(hm.load_1m) ? hm.load_1m.toFixed(2) : '—');
    if ($('hm-mem-sub')) $('hm-mem-sub').textContent = memTip;
    if (memCell) memCell.title = memTip;
    var per = hm.cpu_per_core_pct || [];
    var totalEl = $('hm-total');
    if (totalEl) {
      totalEl.textContent = isNum(hm.cpu_total_pct) ? Math.round(hm.cpu_total_pct) + '%' : '—';
      totalEl.className = pressureTone(hm.cpu_total_pct, 70, 85);
    }
    var cells = per.map(function (v, i) {
      var w = isNum(v) ? CLAMP(v, 0, 100) : 0;
      var tone = CLAMP(v || 0, 0, 100) >= 85 ? 'coral' : (CLAMP(v || 0, 0, 100) >= 70 ? 'amber' : '');
      return '<span class="core-mini" title="C' + i + ' ' + (isNum(v) ? Math.round(v) + '%' : '—') + '">' +
        '<i>C' + i + '</i><span class="core-mb ' + tone + '"><b data-w="' + Math.round(w) + '"></b></span>' +
        '<em>' + (isNum(v) ? Math.round(v) + '%' : '—') + '</em></span>';
    });
    var box = $('hm-cores');
    if (box) { box.innerHTML = cells.length ? cells.join('') : '<span class="core-empty">采集中…</span>'; applyDataStyles(box); }
  }

    var cov = (S.status && S.status.commission_coverage) || S.commission;
    var cc = $('hm-comm');
    if (cc) {
      if (cov && isNum(cov.covered) && isNum(cov.requested)) {
        cc.textContent = '手续费 ' + cov.covered + '/' + cov.requested;
        cc.className = 'badge ' + (cov.complete ? 'teal' : 'gold');
        cc.title = '手续费/符号配置覆盖 ' + cov.covered + '/' + cov.requested +
          (cov.refresh_failed ? ' · 刷新失败 ' + cov.refresh_failed : '') +
          (cov.completed_at ? ' · ' + cov.completed_at.slice(11, 16) + 'Z' : '');
      } else {
        cc.textContent = '手续费 —';
        cc.className = 'badge gold';
      }
    }
  function renderRuntime() {
    var counts = stageCounts();
    var total = S.contracts.length;
    var pending = S.pendingCand.length;
    var funnel = [
      { t: total + ' 合约逐帧扫描', v: total, p: 100, cls: '' },
      { t: '形态/价位合格候选', v: S.contracts.filter(function (c) { return c.gap != null; }).length, p: 0, cls: 'cyan' },
      { t: '待小仓触发（挂单）', v: pending, p: 0, cls: 'gold' },
      { t: '实盘在仓 / 5 槽上限', v: (counts.H || 0) + ' / 5', p: (counts.H || 0) / 5 * 100, cls: 'teal' }
    ];
    funnel[1].p = CLAMP(Math.round(funnel[1].v / (total || 1) * 100), 0, 100);
    funnel[2].p = CLAMP(Math.round(funnel[2].v / (total || 1) * 100), 0, 100);
    $('funnel-list').innerHTML = funnel.map(function (f) {
      return '<div class="funnel-row"><div class="funnel-label">' + esc(f.t) + '</div>' +
        '<progress class="funnel-bar ' + f.cls + '" max="100" value="' + Math.round(f.p) + '" aria-label="' + esc(f.t) + '"></progress>' +
        '<b class="funnel-num">' + esc(String(f.v)) + '</b></div>';
    }).join('');
    var act = activeAlerts();
    var rb = $('rt-health-badge');
    rb.className = 'badge ' + (act.length ? 'coral' : 'teal');
    rb.textContent = act.length ? act.length + ' 活跃' : '心跳正常';
    var ct = (S.status && S.status.collection_timing) || {};
    $('rt-latency').textContent = (isNum(ct.total_ms) ? (ct.total_ms / 1000).toFixed(2) + 's' : '—');
    renderHostMetrics();
    drawHeartbeat();
    var proxAll = S.contracts.filter(function (c) { return c.gap != null && (c.stage === ST.L || c.stage === ST.S); });
    var prox = proxAll.slice().sort(function (a, b) { return Math.abs(a.gap) - Math.abs(b.gap); }).slice(0, 6);
    /* V4.6.8：越接近触发条越满，用 0~3.2%（或 worst*1.15）清晰阶梯拉开差距 */
    var scale = 3.2;
    if (prox.length) {
      var worstGap = Math.abs(prox[prox.length - 1].gap || 0);
      scale = CLAMP(Math.max(worstGap * 1.15, 2.2), 2.2, 8);
    }
    $('prox-bars').innerHTML = prox.length ? prox.map(function (c) {
      var g = Math.abs(c.gap == null ? scale : c.gap);
      var w = CLAMP(Math.round((1 - g / scale) * 100), 10, 98);
      var tone = c.stage === ST.S ? 'coral' : 'cyan';
      return '<div class="pxb-row" data-on="pickSym|' + esc(c.sym) + '"><span class="pxb-sym">' + esc(c.sym) + '</span>' +
        '<div class="pxb-track" role="img" aria-label="' + esc(c.sym) + ' 距触发 ' + esc(String(c.gap == null ? 0 : c.gap.toFixed(2))) + '%">' +
        '<span class="pxb-fill ' + tone + '" data-w="' + w + '"></span></div>' +
        '<b class="pxb-gap ' + tone + '">' + pct(c.gap) + '</b></div>';
    }).join('') : '<div class="pxb-empty muted">暂无可比对的盯多 / 盯空合约</div>';
    applyDataStyles($('prox-bars'));
    var CIRC = 2 * Math.PI * 38;
    var order = [['H', '#ebd197'], ['L', '#9ad0dc'], ['S', '#e87967'], ['B', '#c9a45c'], ['F', '#7fb3c4']];
    var svg = $('donut-svg');
    var html = '<circle cx="50" cy="50" r="38" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="10"/>';
    var off = 0;
    order.forEach(function (o) {
      var v = counts[o[0]] || 0;
      if (!v) return;
      var len = v / (total || 1) * CIRC;
      html += '<circle cx="50" cy="50" r="38" fill="none" stroke="' + o[1] + '" stroke-width="10" stroke-linecap="butt" stroke-dasharray="' + (len - 1.5) + ' ' + (CIRC - len + 1.5) + '" stroke-dashoffset="' + (-off) + '" transform="rotate(-90 50 50)"/>';
      off += len;
    });
    svg.innerHTML = html;
    $('donut-total').textContent = String(total);
    $('donut-foot').textContent = '持仓 ' + (counts.H || 0) + ' · 待触发 ' + ((counts.L || 0) + (counts.S || 0)) + ' · 逆滤 ' + (counts.B || 0) + ' · 恐慌 ' + (counts.F || 0);
  }

  /* ---------------- news ---------------- */
  var NON_NEWS_SOURCES = /^(jin10_cross_market|asian_cross_market_context|jin10_macro_calendar|issuer_earnings_calendar|browser_issuer_earnings_coverage|binance_usdm_|coingecko|alternative_me|fred|us_treasury)/i;
  function newsEventsFor(scope, pair) {
    var ev = (S.news && S.news.events) || [];
    var out = [];
    ev.forEach(function (g) {
      var ok = g.records && g.records.length;
      if (!ok) return;
      var src0 = String((g.records[0] && g.records[0].source) || '');
      if (NON_NEWS_SOURCES.test(src0)) return;
      if (scope === 'sym') {
        var mp = (g.mappings || []).filter(function (m) { return m && (m.pair === pair || m.symbol === pair.split('/')[0]); });
        if (!mp.length) return;
      }
      if (!/CURRENT_RESEARCH_CANDIDATE/.test(String(g.use_state || '')) && scope !== 'sym') {
        /* 放行最新金十快讯/要闻，过滤无标题背景杂项 */
        if (!/^(jin10_flash|jin10_news|yahoo_finance_ticker_rss|nvidia_official_news|us_fed_official_news)$/i.test(src0)) return;
      }
      out.push(g);
    });
    out.sort(function (a, b) {
      var ra = (a.records || [])[0] || {}, rb = (b.records || [])[0] || {};
      var da = dateOf(ra.published_at || ra.available_at || ra.received_at);
      var db = dateOf(rb.published_at || rb.available_at || rb.received_at);
      return (db ? db.getTime() : 0) - (da ? da.getTime() : 0);
    });
    return out;
  }

  /* 重点新闻打分器：过滤合集/整理/速递贴，仅按标题精准匹配高影响突发与核心标的催化 */
  var DIGEST_NOISE_RE = /(整理|速递|汇总|盘点|综述|早报|晚报|日报|周报|一览|合集|市场要闻|每日全球|roundup|recap|digest|wrap-up)/i;
  var PRIORITY_NEWS_RE = /(subpoena|doj|sec|antitrust|fed|fomc|powell|tariff|sanction|opec|earnings|guidance|recall|lawsuit|indictment|downgrade|cpi|payroll|war|strike|突发|重大|紧急|传唤|调查|制裁|关税|降息|加息|央行|美联储|非农|通胀|财报|业绩|暴雷|停牌|召回|欧佩克|战争|突袭|走私)/i;
  function activeCatalystHeadlines() {
    var cv = (S.status && S.status.catalyst_veto) || null;
    if (!cv || !cv.active || typeof cv.active !== 'object') return [];
    var now = Date.now(), out = [];
    Object.keys(cv.active).forEach(function (pair) {
      var row = cv.active[pair];
      if (!row || typeof row !== 'object') return;
      var until = dateOf(row.until);
      if (until && until.getTime() <= now) return;
      out.push({ pair: pair, sym: String(pair).split('/')[0], row: row, until: until });
    });
    return out;
  }
  function pickPriorityHeadline(groups) {
    if (!groups || !groups.length) return null;
    var heldSet = {};
    positions().forEach(function (p) { if (p && p.pair) heldSet[String(p.pair).split('/')[0]] = 1; });
    var best = null, bestScore = -1;
    groups.forEach(function (g, idx) {
      var rec = (g.records || [])[0] || {};
      var title = recordText(rec);
      if (!title.trim()) return;
      if (DIGEST_NOISE_RE.test(title)) return; /* 屏蔽每日整理/速递/汇总类合集贴 */
      var sc = 0;
      if (/VETO/i.test(JSON.stringify(g.mappings || []))) sc += 120;
      if (PRIORITY_NEWS_RE.test(title)) sc += 65;
      if ((g.mappings || []).some(function (m) { return m && heldSet[String(m.symbol || m.pair || '').replace(/USDT$/i, '').split('/')[0]]; })) sc += 40;
      if ((g.mappings || []).length > 0) sc += 18;
      if (/CURRENT_RESEARCH_CANDIDATE/.test(String(g.use_state || ''))) sc += 15;
      if (rec.status === 'confirmed') sc += 10;
      if (sc < 18) return; /* 无重点特征不进大标题栏 */
      sc += Math.max(0, 12 - idx);
      if (sc > bestScore) { bestScore = sc; best = g; }
    });
    return best;
  }

  function recordText(r) {
    var t = String(r.title || '').trim();
    if (t) return t;
    var ex = String(r.excerpt || '').trim();
    if (ex && !/[\uFFFD]|锟不/.test(ex)) return ex.length > 140 ? ex.slice(0, 140) + '…' : ex;
    return '';
  }

  function renderNews() {
    var c = cur();
    var pair = c ? c.pair : '';
    var groups = newsEventsFor(S.newsScope, pair);
    $$('#news-scope-tabs .mini-tab').forEach(function (b) { b.classList.toggle('active', b.dataset.ns === S.newsScope); });
    var stats = newsStats();
    var fresh = newsFreshnessInfo();
    var tagEl = $('news-sync-tag');
    if (tagEl) {
      if (fresh.staleHours >= 6) {
        tagEl.className = 'badge gold';
        tagEl.textContent = '最新 ' + Math.round(fresh.staleHours) + 'h 前 · ' + fresh.reason;
      } else {
        tagEl.className = 'badge';
        tagEl.textContent = '已核实 ' + stats.confirmed + ' · 待复核 ' + stats.partial;
      }
    }
    var activeVetos = activeCatalystHeadlines();
    var head = activeVetos.length ? null : pickPriorityHeadline(groups);
    var headHtml = '';
    if (activeVetos.length) {
      var v0 = activeVetos[0], r0 = v0.row;
      var isBear = /BEARISH/i.test(String(r0.verdict || ''));
      var title0 = (r0.summary_zh ? (r0.summary_zh + ' · ') : '') + (r0.headline || (v0.sym + ' 重大催化'));
      headHtml = '<div class="nh-title" data-on="pickSym|' + esc(v0.sym) + '">【' + esc(v0.sym) + ' 催化否决】' + esc(title0) + '</div>' +
        '<div class="nh-chips"><span class="chip coral">' + (isBear ? '重大利空 · VETO' : '重大利多 · VETO') + '</span>' +
        '<span class="chip gold">有效至 ' + esc(v0.until ? bjTime(v0.until) : '—') + '</span></div>';
    } else if (head) {
      var rec0 = (head.records || [])[0] || {};
      var t0 = recordText(rec0) || '实时新闻标题缺失，见来源记录';
      var vetoed = /VETO/i.test(JSON.stringify(head.mappings || []));
      headHtml = '<div class="nh-title">' + esc(t0) + '</div>' +
        '<div class="nh-chips"><span class="chip ice">重点 · ' + esc(rec0.source || 'news') + '</span>' +
        '<span class="chip ' + (vetoed ? 'coral' : 'teal') + '">催化门禁 · ' + (vetoed ? 'VETO' : 'PASS') + '</span></div>';
    } else {
      headHtml = '<div class="nh-title">当前暂无重大催化突发 · 常规快讯见下方列表</div>' +
        '<div class="nh-chips"><span class="chip teal">催化门禁 · CLEAN</span></div>';
    }
    $('news-headline-span').innerHTML = headHtml;
    var cut72 = Date.now() - 72 * 3600000;
    groups = groups.filter(function (g) {
      var rec = (g.records || [])[0] || {};
      var d = dateOf(rec.published_at || rec.available_at);
      return !d || d.getTime() >= cut72;
    }).sort(function (a, b) {
      var ra = (a.records || [])[0] || {}, rb = (b.records || [])[0] || {};
      var da = dateOf(ra.published_at || ra.available_at), db = dateOf(rb.published_at || rb.available_at);
      return (db ? db.getTime() : 0) - (da ? da.getTime() : 0);
    });
    var list = $('merged-news-list');
    if (!groups.length) { list.innerHTML = '<div class="intel-empty">近 72h 暂无新快讯（周末/休市低频期，已自动隐藏过期旧闻）</div>'; return; }
    list.innerHTML = groups.slice(0, 9).map(function (g) {
      var rec = (g.records || [])[0] || {};
      var txt = recordText(rec) || '标题缺失（来源 ' + esc(rec.source || '未知') + '）';
      var when = rel(rec.published_at || rec.available_at);
      var maps = (g.mappings || []).map(function (m) { return m && (m.symbol || m.pair); }).filter(Boolean).slice(0, 3);
      return '<div class="news-item"><div class="ni-top"><span class="ni-src">' + esc(rec.source || 'unknown') + '</span><span class="ni-time">' + esc(when) + '</span></div>' +
        '<div class="ni-title">' + esc(txt) + '</div>' +
        '<div class="ni-foot">' + maps.map(function (m) { return '<span class="mini-chip" data-on="pickSym|' + esc(String(m).split('/')[0]) + '">' + esc(m) + '</span>'; }).join('') +
        '<span class="ni-state ' + (rec.status === 'confirmed' ? 'ok' : 'warn') + '">' + esc(rec.status || 'unconfirmed') + '</span></div></div>';
    }).join('');
  }

  function renderIntel() {
    $$('#earn-trail-tabs .mini-tab').forEach(function (b) { b.classList.toggle('active', b.dataset.et === S.intelTab); });
    var box = $('merged-earn-list');
    var c = cur();
    var toggleBtn = $('alert-resolved-toggle');
    if (toggleBtn && S.intelTab !== 'alerts') toggleBtn.hidden = true;
    if (S.intelTab === 'alerts') {
      $('right-intel-title').textContent = '系统告警与自愈轨迹';
      var evs = alertEvents().slice().sort(function (a, b) {
        var aa = String(a.current_state || '').toUpperCase() === 'RESOLVED' ? 1 : 0;
        var bb = String(b.current_state || '').toUpperCase() === 'RESOLVED' ? 1 : 0;
        if (aa !== bb) return aa - bb;
        return (Date.parse(b.last_seen_at || 0) || 0) - (Date.parse(a.last_seen_at || 0) || 0);
      });
      var resolved = evs.filter(function (e) { return String(e.current_state || '').toUpperCase() === 'RESOLVED'; });
      var active = evs.filter(function (e) { return String(e.current_state || '').toUpperCase() !== 'RESOLVED'; });
      var toggle = $('alert-resolved-toggle');
      if (toggle) {
        toggle.hidden = resolved.length === 0;
        toggle.textContent = (S.showResolved ? '收起已恢复' : '显示已恢复') + ' (' + resolved.length + ')';
        toggle.classList.toggle('active', !!S.showResolved);
      }
      var rows = S.showResolved ? active.concat(resolved).slice(0, 24) : active.slice(0, 18);
      var list = rows.map(function (e) {
        var live = String(e.current_state || '').toUpperCase() !== 'RESOLVED';
        var dur = '';
        var a = dateOf(e.first_seen_at), b = dateOf(e.resolved_at);
        if (a && b) dur = Math.max(1, Math.round((b - a) / 60000)) + 'min';
        else if (a && live) dur = Math.max(1, Math.round((Date.now() - a) / 60000)) + 'min 持续';
        return '<div class="alert-item ' + (live ? 'alarm' : 'healed') + '"><div class="ai-top"><b>' + esc(e.code || e.check_id || 'ALERT') + '</b><span>' + (live ? 'ACTIVE' : 'RESOLVED') + '</span></div>' +
          '<div class="ai-label">' + esc(e.label || e.check_id || '') + '</div>' +
          '<div class="ai-foot"><span>' + esc(bjTime(a)) + ' → ' + (live ? '至今' : esc(bjTime(b))) + '</span><span>' + esc(dur) + '</span></div></div>';
      }).join('');
      if (!evs.length) { box.innerHTML = '<div class="intel-empty">暂无告警事件记录</div>'; return; }
      if (!active.length) {
        box.innerHTML = '<div class="intel-empty">当前 0 活跃告警' + (resolved.length ? ' · 历史记录已全部自愈' : '') + '</div>' + list;
        return;
      }
      box.innerHTML = list;
      return;
    }
    if (S.intelTab === 'earnings') {
      $('right-intel-title').textContent = '财报日历与时间窗保护';
      var rows = [];
      S.contracts.forEach(function (x) { if (x.earnDate) rows.push(x); });
      rows.sort(function (a, b) { return a.earnDate - b.earnDate; });
      if (!rows.length) { box.innerHTML = '<div class="intel-empty">暂未观测到财报日程</div>'; return; }
      box.innerHTML = rows.slice(0, 10).map(function (x) {
        var d = daysTo(x.earnDate);
        var inWindow = d != null && Math.abs(d) <= 1;
        return '<div class="earn-item' + (x.pair === (c && c.pair) ? ' focus' : '') + '"><span class="earn-sym">' + esc(x.sym) + '</span>' +
          '<span class="earn-date">' + esc(bjTime(x.earnDate)) + '</span>' +
          '<b class="earn-cd ' + (inWindow ? 'coral' : '') + '">' + (d == null ? '—' : (d > 1 ? 'T-' + d + 'd' : (d >= -1 ? '进行中' : '已过'))) + '</b></div>';
      }).join('');
      return;
    }
    if (S.intelTab === 'trail') {
      $('right-intel-title').textContent = '决策轨迹（北京时间）';
      var tr = (engine().recent_decision_trail && engine().recent_decision_trail.rows) || [];
      if (!tr.length) { box.innerHTML = '<div class="intel-empty">暂无决策轨迹</div>'; return; }
      box.innerHTML = tr.slice(0, 14).map(function (t) {
        var cls = /ADOPTED/i.test(String(t.state)) ? 'ok' : (/ABORT|BLOCK|SIZING/i.test(String(t.state)) ? 'warn' : 'muted');
        return '<div class="trail-item"><div class="ti-top"><b>' + esc(t.pair || '') + '</b><span class="' + cls + '">' + esc(cleanLabel(t) || '') + '</span></div>' +
          '<div class="ti-mid">' + esc(bjTime(dateOf(t.at))) + ' · ' + esc(String(t.reason || t.raw_reason || '').slice(0, 90)) + '</div></div>';
      }).join('');
      return;
    }
    $('right-intel-title').textContent = '实盘盈亏（北京时间）';
    var pnl = (engine().trade_result_evidence) || {};
    var rows2 = pnl.rows || [];
    if (!rows2.length) { box.innerHTML = '<div class="intel-empty">暂无结算记录</div>'; return; }
    box.innerHTML = rows2.slice(0, 10).map(function (r) {
      var net = nv(r.net_by_currency && r.net_by_currency.USDT);
      if (net == null) net = nv(r.net_pnl != null ? r.net_pnl : r.net);
      var gross = nv(r.realized_gross_by_currency && r.realized_gross_by_currency.USDT);
      var fee = nv(r.commissions_by_currency && r.commissions_by_currency.USDT);
      if (fee == null) fee = nv(r.fee);
      var dt = dateOf(r.closed_at || r.settled_at || r.as_of || r.native_observed_at);
      var orig = r.is_open ? '实盘持仓中' : (r.exit_origin === 'manual_external_close' ? '手动平仓' : (r.strategy_automatic_exit ? '策略自动平仓' : '已核销'));
      var valTxt = r.is_open ? '持仓中' : (net != null ? ((net > 0 ? '+' : '') + fmt(net, 2) + ' USDT') : (gross != null ? ((gross > 0 ? '+' : '') + fmt(gross, 2) + ' USDT') : '待结算核销'));
      var cls = r.is_open ? 'muted' : (net != null ? (net >= 0 ? 'ok' : 'warn') : 'muted');
      return '<div class="pnl-item"><div class="pi-top"><b>#' + esc(String(r.trade_id || '—')) + ' ' + esc(String(r.pair || '').split('/')[0]) + '</b><span class="' + cls + '">' + esc(valTxt) + '</span></div>' +
        '<div class="pi-foot"><span>' + esc(bjTime(dt)) + ' · ' + esc(orig) + '</span><span>手续费 ' + (fee != null ? fmt(fee, 3) + 'U' : '—') + '</span></div></div>';
    }).join('');
  }

  function renderSchedule() {
    var box = $('sched-list');
    var now = Date.now();
    var items = [{ title: '04:45 收盘清算 / 开盘窗口', date: null, tag: '每交易日', cls: 'teal' }];
    var cal = (S.news && S.news.calendar) || [];
    var macro = [];
    cal.forEach(function (c) {
      if (!c || c.symbol || c.event_type) return;
      var d = dateOf(c.pub_time || c.scheduled_at);
      if (!d || d.getTime() < now - 3600000) return;
      var star = isNum(c.star) ? '★' + c.star : '宏观';
      var realTitle = String(c.title || '').replace(/^【[^】]*】/, '').trim();
      var name = realTitle && realTitle.indexOf('\ufffd') < 0 ? realTitle : '';
      macro.push({ title: name ? name.slice(0, 22) : '宏观数据发布 · ' + star, date: d, tag: '宏观 ' + star, cls: 'ice', star: nv(c.star) || 0 });
    });
    macro.sort(function (a, b) { return a.date - b.date; });
    var earn = [];
    cal.forEach(function (c) {
      if (!c || c.event_type !== 'earnings_release_schedule' || !c.symbol) return;
      var d = dateOf(c.start_date || c.event_date);
      if (!d || d.getTime() < now - 86400000) return;
      earn.push({ sym: String(c.symbol).replace(/USDT$/, ''), date: d });
    });
    var seenE = {};
    earn = earn.filter(function (e) { if (seenE[e.sym]) return false; seenE[e.sym] = 1; return true; })
      .sort(function (a, b) { return a.date - b.date; }).slice(0, 4);
    earn.forEach(function (e) { items.push({ title: e.sym + ' 财报窗口 ±24h', date: e.date, tag: '财报', cls: 'gold' }); });
    items = items.concat(macro.slice(0, 4));
    box.innerHTML = items.slice(0, 9).map(function (it) {
      var when = it.date ? bjTime(it.date) : '';
      var cd = it.date ? (it.date - now > 0 ? 'T-' + Math.max(0, Math.round((it.date - now) / 3600000)) + 'h' : '进行中') : '';
      return '<div class="sched-item"><i class="sched-bar ' + it.cls + '"></i>' +
        '<div class="sched-main"><b class="sched-title">' + esc(it.title) + '</b>' +
        '<span class="sched-meta">' + esc(when || it.tag) + (cd ? ' · ' + cd : '') + '</span></div>' +
        '<span class="sched-tag">' + esc(it.tag) + '</span></div>';
    }).join('') || '<div class="intel-empty">暂未观测到临近日程</div>';
  }

  /* ---------------- benchmark chart ---------------- */
  var BENCH = { QQQ: { name: '纳指 100', pair: 'QQQ/USDT:USDT' }, SPY: { name: '标普 500', pair: 'SPY/USDT:USDT' }, BTC: { name: 'BTC 基准', pair: 'BTC/USDT:USDT' } };
  function renderIdx() {
    $$('#idx-tabs .tf-btn').forEach(function (b) { b.classList.toggle('active', b.dataset.idx === S.bench); });
    var b = BENCH[S.bench] || BENCH.QQQ;
    $('idx-title').textContent = b.name + ' · 基准契约';
    if (!S.ws[b.pair] && S.status) {
      if (S.ws[S.selected] || !S.selected) loadWorkspace(b.pair, true).then(function () { drawIdx(); });
    }
    drawIdx();
  }
  function idxSeries() {
    var b = BENCH[S.bench] || BENCH.QQQ;
    return frameBars(b.pair, '15m') || frameBars(b.pair, '4h');
  }
  function idxView(bars) {
    var total = bars.length;
    var zoom = Math.min(CLAMP(Math.round(S.idxZoom) || 75, 24, 260), total);
    var maxOff = Math.max(0, total - zoom);
    S.idxOffset = CLAMP(Math.round(S.idxOffset) || 0, 0, maxOff);
    var end = total - S.idxOffset;
    var start = Math.max(0, end - zoom);
    return { view: bars.slice(start, end), start: start, end: end, total: total, zoom: zoom, maxOff: maxOff };
  }
  function drawIdx() {
    var cv = $('idx-canvas'); if (!cv) return;
    var bars = idxSeries();
    var empty = $('idx-empty');
    if (!bars || !bars.length) { clearCanvas(cv); empty.hidden = false; $('idx-chg').textContent = '未观测'; return; }
    empty.hidden = true;
    var iv = idxView(bars);
    if (!iv.view.length) { clearCanvas(cv); empty.hidden = false; return; }
    var first = iv.view[0], last = iv.view[iv.view.length - 1];
    var chg = first ? (last.c - first.c) / first.c * 100 : null;
    var badge = $('idx-chg');
    badge.textContent = chg == null ? '—' : pct(chg);
    badge.className = 'badge ' + (chg == null ? 'ice' : (chg >= 0 ? 'teal' : 'coral'));
    $('idx-ohlc').textContent = '最新 ' + fmt(last.c, 2) + ' · 区间 ' + pct(chg) + ' · 视窗 ' + iv.view.length + ' / ' + iv.total + ' 根' +
      (S.idxOffset ? ' · 偏移 ' + S.idxOffset : '');
    plotCandles(cv, iv.view, { ema: isNum(last.ema) ? last.ema : null });
  }

  /* ---------------- heartbeat ---------------- */
  function drawHeartbeat() {
    var cv = $('heartbeat-canvas'); if (!cv) return;
    var ct = (S.status && S.status.collection_timing) || {};
    /* V4.6.6：首屏直接用引擎最近 24 轮真实 total_ms 灌满曲线 */
    var hist = Array.isArray(ct.recent_loop_ms) ? ct.recent_loop_ms.filter(function (v) { return isNum(v) && v >= 0; }) : [];
    if (!S.latency.length && hist.length) S.latency = hist.slice(-24);
    var t = isNum(ct.total_ms) ? ct.total_ms : null;
    if (t != null) {
      var last = S.latency[S.latency.length - 1];
      if (last !== t) S.latency.push(t);
    }
    if (S.latency.length > 24) S.latency = S.latency.slice(-24);
    var p = prep(cv), ctx = p.ctx, w = p.w, h = p.h;
    var padL = 34, padR = 34, padT = 14, padB = 16;
    var vals = S.latency;
    var maxV = Math.max(11000, (vals.length ? Math.max.apply(null, vals) : 0) * 1.12);
    var X = function (i) { return vals.length <= 1 ? w - padR : padL + i / (vals.length - 1) * (w - padL - padR); };
    var Y = function (v) { return h - padB - CLAMP(v / maxV, 0, 1) * (h - padT - padB); };
    ctx.font = '9px ui-monospace, monospace';
    ctx.textAlign = 'left';
    [5000, 10000].forEach(function (rv) {
      if (rv > maxV) return;
      var ry = Y(rv);
      ctx.strokeStyle = rv === 5000 ? 'rgba(124,208,220,.36)' : 'rgba(201,164,92,.40)';
      ctx.setLineDash([4, 4]); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(padL, ry); ctx.lineTo(w - padR, ry); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = rv === 5000 ? 'rgba(154,208,220,.85)' : 'rgba(201,164,92,.9)';
      ctx.fillText((rv / 1000) + 's', 2, ry + 3);
    });
    ctx.strokeStyle = 'rgba(255,255,255,.10)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(padL, h - padB); ctx.lineTo(w - padR, h - padB); ctx.stroke();
    ctx.fillStyle = 'rgba(178,192,210,.62)';
    ctx.fillText('0s', 2, h - padB + 3);
    if (!vals.length) {
      ctx.fillText('等待首轮扫描样本', padL + 2, h / 2 + 3);
      return;
    }
    var pts = vals.map(function (v, i) { return { x: X(i), y: Y(v) }; });
    function path() {
      ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
      for (var i = 1; i < pts.length; i++) {
        var x0 = pts[i - 1].x, y0 = pts[i - 1].y, x1 = pts[i].x, y1 = pts[i].y, mx = (x0 + x1) / 2;
        ctx.bezierCurveTo(mx, y0, mx, y1, x1, y1);
      }
    }
    var grad = ctx.createLinearGradient(0, padT, 0, h - padB);
    grad.addColorStop(0, 'rgba(124,208,220,.42)');
    grad.addColorStop(1, 'rgba(124,208,220,0)');
    path();
    ctx.lineTo(pts[pts.length - 1].x, h - padB);
    ctx.lineTo(pts[0].x, h - padB);
    ctx.closePath();
    ctx.fillStyle = grad; ctx.fill();
    path();
    ctx.strokeStyle = 'rgba(154,222,236,.92)'; ctx.lineWidth = 1.5; ctx.stroke();
    var lastP = pts[pts.length - 1];
    ctx.beginPath(); ctx.arc(lastP.x, lastP.y, 3.1, 0, Math.PI * 2);
    ctx.fillStyle = '#9ad0dc';
    ctx.shadowColor = 'rgba(154,208,220,.9)'; ctx.shadowBlur = 9; ctx.fill(); ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(232,240,250,.94)';
    ctx.fillText((vals[vals.length - 1] / 1000).toFixed(1) + 's', Math.min(lastP.x + 5, w - 24), Math.max(lastP.y - 5, padT + 6));
    var avg = vals.reduce(function (a, b) { return a + b; }, 0) / vals.length;
    ctx.fillStyle = 'rgba(178,192,210,.82)';
    ctx.fillText('max ' + (Math.max.apply(null, vals) / 1000).toFixed(1) + 's · avg ' + (avg / 1000).toFixed(1) + 's', padL, h - 4);
    ctx.fillStyle = 'rgba(178,192,210,.55)';
    ctx.textAlign = 'right';
    ctx.fillText('近 ' + vals.length + ' 轮', w - padR, padT - 4);
    ctx.textAlign = 'left';
  }

  function prep(cv) {
    var dpr = window.devicePixelRatio || 1;
    var w = cv.clientWidth || 300, h = cv.clientHeight || 120;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    }
    var ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { ctx: ctx, w: w, h: h };
  }
  function clearCanvas(cv) { var p = prep(cv); p.ctx.clearRect(0, 0, p.w, p.h); }
  function plotLine(cv, data, opt) {
    var p = prep(cv), ctx = p.ctx, w = p.w, h = p.h;
    var vals = data.map(function (d) { return +d.c; }).filter(isNum);
    if (vals.length < 2) return;
    var pad = 6, min = Math.min.apply(null, vals), max = Math.max.apply(null, vals);
    if (opt && opt.minZero) min = 0;
    if (max === min) { max = min + 1; }
    var X = function (i) { return pad + i / (vals.length - 1) * (w - pad * 2); };
    var Y = function (v) { return h - pad - (v - min) / (max - min) * (h - pad * 2); };
    if (opt && opt.area) {
      ctx.globalAlpha = 0.16; ctx.fillStyle = (opt.color || '#9ad0dc');
      ctx.beginPath(); ctx.moveTo(X(0), h);
      vals.forEach(function (v, i) { ctx.lineTo(X(i), Y(v)); });
      ctx.lineTo(X(vals.length - 1), h); ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1;
    }
    ctx.strokeStyle = opt.color || '#9ad0dc';
    ctx.lineWidth = 1.4; ctx.beginPath();
    vals.forEach(function (v, i) { if (i === 0) ctx.moveTo(X(i), Y(v)); else ctx.lineTo(X(i), Y(v)); });
    ctx.stroke();
    var lx = X(vals.length - 1), ly = Y(vals[vals.length - 1]);
    ctx.fillStyle = opt.color || '#9ad0dc';
    ctx.beginPath(); ctx.arc(lx, ly, 2.6, 0, Math.PI * 2); ctx.fill();
  }
  function plotCandles(cv, bars, opt) {
    var p = prep(cv), ctx = p.ctx, W = p.w, H = p.h;
    var vals = [];
    bars.forEach(function (b) { vals.push(b.l, b.h); });
    var bMin = Math.min.apply(null, vals), bMax = Math.max.apply(null, vals);
    var bSpan = Math.max(bMax - bMin, Math.abs(bMax) * 0.002, 1e-6);
    /* 参考线只在贴近 K 线区间时参与纵轴缩放，避免 EMA200 等远端价位把实体压成一条线 */
    function near(v) { return isNum(v) && v > bMin - bSpan * 0.55 && v < bMax + bSpan * 0.55; }
    if (near(opt.trig)) vals.push(opt.trig);
    if (near(opt.stop)) vals.push(opt.stop);
    if (near(opt.ema)) vals.push(opt.ema);
    var min = Math.min.apply(null, vals), max = Math.max.apply(null, vals);
    if (!(max > min)) return;
    var padT = 12, padB = 18, padL = 4, padR = 52;
    var plotW = W - padL - padR, plotH = H - padT - padB;
    var Y = function (v) { return padT + (max - v) / (max - min) * plotH; };
    var clampY = function (y) { return Math.max(padT + 0.5, Math.min(padT + plotH - 0.5, y)); };
    var bw = plotW / bars.length;
    var cw = Math.max(1, bw * 0.62);
    ctx.font = '9px ui-monospace, monospace';
    for (var gi = 0; gi < 5; gi++) {
      var gv = min + (max - min) * gi / 4;
      ctx.strokeStyle = 'rgba(255,255,255,.06)'; ctx.beginPath();
      ctx.moveTo(padL, Y(gv)); ctx.lineTo(padL + plotW, Y(gv)); ctx.stroke();
      ctx.fillStyle = 'rgba(178,192,210,.55)'; ctx.fillText(fmt(gv, 2), padL + plotW + 6, Y(gv) + 3);
    }
    /* V4.6.8 · 底部 X 轴北京时间刻度（约 5 组均匀锚点） */
    var xCount = Math.min(5, Math.max(2, Math.floor(plotW / 86)));
    var spanMs = 0;
    var dFirst = dateOf(bars[0] && (bars[0].t || bars[0].ts || bars[0].time || bars[0].at || bars[0].date || bars[0].close_at));
    var dLast = dateOf(bars[bars.length - 1] && (bars[bars.length - 1].t || bars[bars.length - 1].ts || bars[bars.length - 1].time || bars[bars.length - 1].at || bars[bars.length - 1].date || bars[bars.length - 1].close_at));
    if (dFirst && dLast) spanMs = Math.abs(dLast.getTime() - dFirst.getTime());
    ctx.fillStyle = 'rgba(178,192,210,.62)';
    for (var xi = 0; xi < xCount; xi++) {
      var idx = Math.round(xi * (bars.length - 1) / (xCount - 1));
      var xb = bars[idx];
      var xd = dateOf(xb && (xb.t || xb.ts || xb.time || xb.at || xb.date || xb.close_at));
      if (!xd) continue;
      var xx = padL + idx * bw + bw / 2;
      ctx.strokeStyle = 'rgba(255,255,255,.045)';
      ctx.beginPath(); ctx.moveTo(xx, padT); ctx.lineTo(xx, padT + plotH); ctx.stroke();
      var bj = new Date(xd.getTime() + 8 * 3600000);
      var mm = bj.getUTCMonth() + 1, dd = bj.getUTCDate();
      var hh = String(bj.getUTCHours()).padStart(2, '0'), mi = String(bj.getUTCMinutes()).padStart(2, '0');
      var lbl = spanMs > 36 * 3600000 ? (mm + '/' + dd + ' ' + hh + ':' + mi) : (hh + ':' + mi);
      ctx.textAlign = xi === 0 ? 'left' : (xi === xCount - 1 ? 'right' : 'center');
      ctx.fillText(lbl, xi === 0 ? padL + 2 : (xi === xCount - 1 ? padL + plotW - 2 : xx), H - 4);
    }
    ctx.textAlign = 'left';
    if (opt.band && isNum(opt.hi) && isNum(opt.lo)) {
      ctx.fillStyle = 'rgba(120,180,200,.08)';
      ctx.fillRect(padL, Y(opt.hi), plotW, Y(opt.lo) - Y(opt.hi));
    }
    if (opt.band && isNum(opt.trig)) {
      var yTrig = clampY(Y(opt.trig));
      ctx.strokeStyle = '#ebd197'; ctx.setLineDash([4, 3]); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(padL, yTrig); ctx.lineTo(padL + plotW, yTrig); ctx.stroke();
      ctx.setLineDash([]);
    }
    if (isNum(opt.stop)) {
      var yStop = clampY(Y(opt.stop));
      ctx.strokeStyle = 'rgba(232,121,103,.85)'; ctx.setLineDash([2, 3]); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(padL, yStop); ctx.lineTo(padL + plotW, yStop); ctx.stroke();
      ctx.setLineDash([]);
    }
    if (isNum(opt.ema)) {
      var yEma = clampY(Y(opt.ema));
      ctx.strokeStyle = 'rgba(235,209,151,.9)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(padL, yEma); ctx.lineTo(padL + plotW, yEma); ctx.stroke();
    }
    bars.forEach(function (b, i) {
      var up = b.c >= b.o;
      var x = padL + i * bw + (bw - cw) / 2;
      ctx.strokeStyle = up ? 'rgba(141,201,186,.9)' : 'rgba(232,121,103,.9)';
      ctx.fillStyle = up ? 'rgba(141,201,186,.55)' : 'rgba(232,121,103,.55)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x + cw / 2, Y(b.h)); ctx.lineTo(x + cw / 2, Y(b.l)); ctx.stroke();
      var y1 = Y(Math.max(b.o, b.c)), y2 = Y(Math.min(b.o, b.c));
      ctx.fillRect(x, y1, cw, Math.max(1, y2 - y1));
    });
    if (S.hover != null && bars[S.hover]) {
      var b2 = bars[S.hover];
      var hx = padL + S.hover * bw;
      ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.setLineDash([2, 2]);
      ctx.beginPath(); ctx.moveTo(hx, padT); ctx.lineTo(hx, H - padB); ctx.stroke(); ctx.setLineDash([]);
    }
  }

  /* ---------------- portal physics ---------------- */
  var JELLY_CFG = [
    { id: 0, x: 0.20, y: 0.52, z: 1.26, a: 0.44, b: 0.31, c: 0.21, d: 0.35, ph: 0.0, amp: 44, clam: 28, base: 160, rate: 0.76, off: 0.00, flip: 1 },
    { id: 1, x: 0.73, y: 0.38, z: 0.98, a: 0.35, b: 0.49, c: 0.25, d: 0.29, ph: 1.7, amp: 48, clam: 32, base: 150, rate: 0.96, off: 0.21, flip: -1 },
    { id: 2, x: 0.52, y: 0.72, z: 0.74, a: 0.29, b: 0.39, c: 0.33, d: 0.23, ph: 3.1, amp: 34, clam: 22, base: 138, rate: 1.16, off: 0.43, flip: 1 },
    { id: 3, x: 0.84, y: 0.66, z: 1.14, a: 0.51, b: 0.27, c: 0.19, d: 0.41, ph: 4.6, amp: 46, clam: 30, base: 146, rate: 0.82, off: 0.64, flip: -1 },
    { id: 4, x: 0.31, y: 0.22, z: 0.68, a: 0.37, b: 0.45, c: 0.31, d: 0.21, ph: 5.9, amp: 32, clam: 22, base: 132, rate: 1.08, off: 0.85, flip: 1 }
  ];
  /* V4.7.10：桌面端引导页水母组 —— 错峰独立游动 + Z 轴景深 + 鼠标 3D 视差 + 星轨虚线 */
  var PORTAL_PTR = { tx: 0, ty: 0, x: 0, y: 0 };
  function bindPortalParallax() {
    var pv = $('view-portal');
    if (!pv || pv.dataset.pxBound) return;
    pv.dataset.pxBound = '1';
    pv.addEventListener('pointermove', function (e) {
      var W = window.innerWidth || 1, H = window.innerHeight || 1;
      PORTAL_PTR.tx = (e.clientX / W - 0.5) * 2;
      PORTAL_PTR.ty = (e.clientY / H - 0.5) * 2;
    }, { passive: true });
    pv.addEventListener('pointerleave', function () { PORTAL_PTR.tx = 0; PORTAL_PTR.ty = 0; });
  }
  function desyncJellies() {
    JELLY_CFG.forEach(function (j) {
      var el = $('jn-' + j.id);
      if (!el) return;
      var v = el.querySelector('video');
      if (!v) return;
      v.playbackRate = j.rate;
      var applyOffset = function () {
        if (v.duration && isFinite(v.duration) && v.duration > 0.5) {
          try { v.currentTime = (v.duration * j.off) % v.duration; } catch (e) {}
        }
        v.playbackRate = j.rate;
      };
      if (v.readyState >= 1) applyOffset();
      else v.addEventListener('loadedmetadata', applyOffset, { once: true });
    });
  }
  var MOTES = [];
  for (var mi = 0; mi < 34; mi++) {
    MOTES.push({ x: (mi * 0.618033) % 1, y: (mi * 0.371) % 1, r: 0.7 + (mi % 5) * 0.42, sp: 0.0007 + (mi % 7) * 0.00021 });
  }

  var JELLY_SIZE = 0;
  function sizeJellies() {
    var jl = window.innerWidth <= 620 ? 92 : 160;
    if (jl === JELLY_SIZE) return jl;
    JELLY_SIZE = jl;
    for (var i = 0; i < JELLY_CFG.length; i++) {
      var el = $('jn-' + i);
      if (el) { el.style.width = jl + 'px'; el.style.height = jl + 'px'; }
    }
    return jl;
  }

  function portalTick(t) {
    var pv = $('view-portal');
    if (!pv || !pv.classList.contains('active')) return;
    var W = window.innerWidth, H = window.innerHeight;
    if (!JELLY_SIZE) sizeJellies();
    if (PAR && (PAR.x || PAR.y)) { PORTAL_PTR.tx = PAR.x; PORTAL_PTR.ty = PAR.y; }
    PORTAL_PTR.x += (PORTAL_PTR.tx - PORTAL_PTR.x) * 0.10;
    PORTAL_PTR.y += (PORTAL_PTR.ty - PORTAL_PTR.y) * 0.10;
    var ppx = PORTAL_PTR.x, ppy = PORTAL_PTR.y;
    /* 1. 背景壁纸反向微移 + 放大 1.06，形成真实 3D 镜头景深 */
    var bgTf = 'translate3d(' + (-ppx * 18).toFixed(1) + 'px,' + (-ppy * 12).toFixed(1) + 'px,0) scale(1.06)';
    var wpA = $('wp-vid-a'), wpB = $('wp-vid-b');
    if (wpA) wpA.style.transform = bgTf;
    if (wpB) wpB.style.transform = bgTf;
    /* 2. 中央 ATLAS 火核中景立体跟随 */
    var ox = ppx * 22, oy = ppy * 16;
    var orbTf = 'translate3d(calc(-50% + ' + ox.toFixed(1) + 'px),calc(-50% + ' + oy.toFixed(1) + 'px),0)';
    var oc = $('orb-core'), ofi = $('orb-fire'), ocap = $('orb-caption');
    if (oc) oc.style.transform = orbTf;
    if (ofi) ofi.style.transform = orbTf;
    if (ocap) ocap.style.transform = 'translate3d(calc(-50% + ' + ox.toFixed(1) + 'px),' + (102 + oy).toFixed(1) + 'px,0)';
    var sg = $('portal-svg');
    var jl = JELLY_SIZE || 160;
    var FOCUS = S.fan ? (BRANCH_META[S.fan] ? BRANCH_META[S.fan].idx : 0) : -1;
    var jPos = [];
    JELLY_CFG.forEach(function (j, i) {
      var px = ppx * 46 * j.z * j.z;
      var py = ppy * 32 * j.z * j.z;
      var x = (j.x + Math.sin(t * j.a + j.ph) * (j.amp / W) + Math.sin(t * j.c + j.ph * 1.7) * (j.amp / W) * 0.55) * W + px;
      var y = (j.y + Math.cos(t * j.b + j.ph * 1.3) * (j.clam / H) + Math.sin(t * j.d + j.ph * 0.8) * (j.clam / H) * 0.45) * H + py;
      var zBreath = 1 + Math.sin(t * j.c * 1.5 + j.ph) * 0.11;
      var sc = j.z * zBreath;
      var rot = Math.sin(t * j.b * 0.9 + j.ph * 1.1) * 9.0;
      if (S.fan && i === FOCUS) {
        x = W * 0.245 + Math.sin(t * 0.55) * 4;
        y = H * 0.50 + Math.cos(t * 0.48) * 5;
        sc *= 1.18;
        rot = 0;
      }
      jPos.push({ x: x, y: y, z: j.z });
      var el = $('jn-' + i);
      if (el) {
        el.classList.toggle('focus', !!(S.fan && i === FOCUS));
        el.classList.toggle('dimmed', !!(S.fan && i !== FOCUS));
        el.style.transform = 'translate3d(' + (x - jl / 2).toFixed(1) + 'px,' + (y - jl / 2).toFixed(1) + 'px,0) rotate(' + rot.toFixed(2) + 'deg) scale(' + (sc * j.flip).toFixed(3) + ',' + sc.toFixed(3) + ')';
        el.style.opacity = S.fan ? '' : Math.min(1, 0.52 + j.z * 0.42).toFixed(2);
      }
      var lbl = $('jl-' + i);
      if (lbl) {
        lbl.classList.toggle('dimmed', !!S.fan);
        lbl.style.transform = 'translate3d(' + (x - 62).toFixed(1) + 'px,' + (y + (jl * sc) / 2 + 6).toFixed(1) + 'px,0)';
      }
    });
    if (!sg) return;
    var ns = 'http://www.w3.org/2000/svg';
    if (!sg.dataset.ready) {
      sg.setAttribute('width', W); sg.setAttribute('height', H);
      sg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
      var frag = document.createDocumentFragment();
      var links = document.createElementNS(ns, 'g');
      links.setAttribute('class', 'portal-links');
      JELLY_CFG.forEach(function (j) {
        var ln = document.createElementNS(ns, 'line');
        ln.setAttribute('stroke', 'rgba(215,235,255,' + (0.14 + j.z * 0.14).toFixed(2) + ')');
        ln.setAttribute('stroke-width', (0.8 + j.z * 0.45).toFixed(2));
        ln.setAttribute('stroke-dasharray', '3 5');
        links.appendChild(ln);
      });
      frag.appendChild(links);
      var stars = document.createElementNS(ns, 'g');
      MOTES.forEach(function (m) {
        var c = document.createElementNS(ns, 'circle');
        c.setAttribute('r', m.r); c.setAttribute('fill', 'rgba(230,240,255,.72)');
        c.dataset.mx = m.x; c.dataset.my = m.y; c.dataset.sp = m.sp;
        stars.appendChild(c);
      });
      frag.appendChild(stars);
      sg.appendChild(frag);
      sg.dataset.ready = '1';
    }
    var linksEl = sg.querySelector('.portal-links');
    var lines = sg.querySelectorAll('.portal-links line');
    var cx = W * 0.5 + ox, cy = H * 0.5 + oy;
    if (linksEl) linksEl.style.opacity = S.fan ? '0' : '1';
    for (var li = 0; li < lines.length && li < jPos.length; li++) {
      lines[li].setAttribute('x1', cx.toFixed(1));
      lines[li].setAttribute('y1', cy.toFixed(1));
      lines[li].setAttribute('x2', jPos[li].x.toFixed(1));
      lines[li].setAttribute('y2', jPos[li].y.toFixed(1));
    }
    var circles = sg.querySelectorAll('circle');
    for (var k = 0; k < circles.length && k < MOTES.length; k++) {
      var m2 = MOTES[k];
      var yy = (m2.y - (t * m2.sp) % 1 + 1) % 1;
      var mDepth = 0.45 + (k % 5) * 0.35;
      circles[k].setAttribute('cx', (m2.x * W + ppx * 28 * mDepth).toFixed(1));
      circles[k].setAttribute('cy', (yy * H + ppy * 20 * mDepth).toFixed(1));
    }
  }

  /* ---------------- seamless wallpaper loopers ---------------- */
  function makeLooper(idA, idB, rate, guard) {
    var A = $(idA), B = $(idB);
    if (!A || !B) return null;
    var st = { a: A, b: B, cur: A, rate: rate, fade: 1.8, t0: 0, timer: null, switching: false };
    function swap() {
      if (!st.a.duration || !st.b.duration) return;
      var cur = st.cur, nxt = st.cur === st.a ? st.b : st.a;
      st.switching = true;
      cur.style.transition = 'opacity ' + st.fade + 's ease-in-out';
      nxt.style.transition = 'opacity ' + st.fade + 's ease-in-out';
      nxt.currentTime = 0;
      var p = nxt.play(); if (p && p.catch) p.catch(function () {});
      nxt.style.opacity = '1'; cur.style.opacity = '0';
      st.cur = nxt;
      setTimeout(function () { cur.pause(); st.switching = false; }, st.fade * 1000 + 120);
    }
    st.sync = function () {
      if (guard && !guard()) { try { st.a.pause(); st.b.pause(); } catch (e) {} return; }
      if (st.cur.paused) { var p = st.cur.play(); if (p && p.catch) p.catch(function () {}); }
    };
    function start() {
      st.b.pause(); st.b.style.opacity = '0';
      st.sync();
      st.timer = setInterval(function () {
        if (guard && !guard()) return;
        if (st.cur.paused) { st.cur.play().catch(function () {}); }
        if (!st.a.duration || st.a.duration < 2) return;
        var rem = st.cur.duration - st.cur.currentTime;
        if (rem <= st.fade + 0.35 && !st.switching) swap();
      }, 180);
    }
    start();
    return st;
  }

  function isMobileDevice() {
    try {
      return !!(window.matchMedia && window.matchMedia('(max-width: 900px), (pointer: coarse)').matches);
    } catch (e) { return false; }
  }
  function startWallpapers() {
    if (startWallpapers.done) return;
    startWallpapers.done = true;
    if (isMobileDevice()) {
      /* V4.8.0: 移动端禁用双视频交叉淡入淡出与 180ms 强制 play 轮询，彻底消除壁纸反复切换闪烁 */
      ['wp-vid-b', 'main-vid-b'].forEach(function (id) {
        var v = $(id); if (v) { try { v.pause(); } catch (e) {} v.hidden = true; v.style.opacity = '0'; }
      });
      ['wp-vid-a', 'main-vid-a'].forEach(function (id) {
        var v = $(id); if (v) { v.loop = true; v.style.transition = 'none'; v.style.opacity = '1'; try { v.pause(); } catch (e) {} }
      });
      return;
    }
    S.loopers.portal = makeLooper('wp-vid-a', 'wp-vid-b', 0.45, function () { return !$('view-app').classList.contains('active'); });
    S.loopers.main = makeLooper('main-vid-a', 'main-vid-b', 0.65, function () { return $('view-app').classList.contains('active'); });
    syncVideoFocus();
  }

  function syncVideoFocus() {
    Object.keys(S.loopers).forEach(function (k) { var l = S.loopers[k]; if (l && l.sync) l.sync(); });
    /* V4.6.3：切回引导页时强制续播水母/火核源视频，避免停在纯黑帧后被 mix-blend-mode:screen 融成透明 */
    var pv = $('view-portal');
    if (pv && pv.classList.contains('active')) {
      $$('#view-portal .jelly-actor video, #view-portal .orb-mesh-actor video, #view-portal .orb-fire-actor video').forEach(function (v) {
        try { var p = v.play && v.play(); if (p && p.catch) p.catch(function () {}); } catch (err) {}
      });
      portalTick(Date.now() / 1000);
    }
  }

  /* ---------------- events / actions ---------------- */
  function setSub(sub) {
    S.sub = sub;
    $('view-portal').classList.toggle('view-portal-active', false);
    $('view-app').classList.add('active');
    $$('.subpage').forEach(function (p) { p.classList.toggle('active', p.id === 'sub-' + sub); });
    $$('#nav-tabs .nav-tab[data-sub]').forEach(function (b) { b.classList.toggle('active', b.dataset.sub === sub); });
    if (sub === 'main') { drawKline(); drawIdx(); drawHeartbeat(); renderAnalyticsTier(); }
    if (sub === 'settings') { loadSettingsSuite(); }
    syncVideoFocus();
  }
  function enterConsole(sub, opts) {
    var app = $('view-app'), veil = $('warp-veil');
    if (app.classList.contains('active')) { setSub(sub || 'main'); return; }
    /* 带控制台 hash 首屏直出：boot 脚本已把 view-portal 隐藏，这里不播放转场，直接落位 */
    if (document.documentElement.classList.contains('boot-console')) {
      document.documentElement.classList.remove('boot-console');
      $('view-portal').classList.remove('active', 'view-portal-active', 'exiting-portal');
      app.classList.add('active');
      app.style.transition = ''; app.style.opacity = ''; app.style.transform = ''; app.style.filter = '';
      setSub(sub || 'main');
      syncVideoFocus();
      if (opts && opts.sym) pickSym(opts.sym);
      return;
    }
    veil.classList.add('flash');
    var portal = $('view-portal');
    portal.classList.add('exiting-portal');
    setTimeout(function () { portal.classList.remove('active', 'exiting-portal'); }, 520);
    app.classList.add('active');
    app.style.transform = 'scale(1.08)';
    app.style.filter = 'blur(12px)';
    app.style.opacity = '0';
    setTimeout(function () {
      app.style.transition = 'transform .62s cubic-bezier(.22,.8,.24,1), filter .62s ease, opacity .5s ease';
      app.style.transform = 'scale(1)';
      app.style.filter = 'blur(0)';
      app.style.opacity = '1';
      veil.classList.remove('flash');
    }, 30);
    setTimeout(function () { app.style.transition = ''; }, 900);
    setSub(sub || 'main');
    setTimeout(syncVideoFocus, 560);
    if (opts && opts.sym) pickSym(opts.sym);
  }
  function backToPortal() {
    var app = $('view-app');
    app.style.transition = 'opacity .45s ease, transform .45s ease';
    app.style.opacity = '0'; app.style.transform = 'scale(1.04)';
    setTimeout(function () {
      app.classList.remove('active');
      app.style.transition = ''; app.style.opacity = ''; app.style.transform = '';
      $('view-portal').classList.add('active', 'view-portal-active');
      syncVideoFocus();
      portalTick(Date.now() / 1000);
    }, 430);
  }
  function pickSym(sym) {
    var c = S.contracts.filter(function (x) { return x.sym === sym || x.pair === sym || x.pair.split('/')[0] === sym; })[0];
    if (!c) return;
    if (S.selected !== c.pair) { S.kOffset = 0; S.hover = null; }
    S.selected = c.pair;
    renderAll();
    if (S.sub === 'main') setSub('main');
    if (!S.ws[c.pair]) loadWorkspace(c.pair);
  }
  function jumpFilter(f) {
    S.filter = f;
    enterConsole('main');
    renderAll();
  }

  /* ---------------- portal jelly branches (V4.6.3) ---------------- */
  var ST_TXT = { STANDBY: '恐慌', WATCH_LONG: '盯多', WATCH_SHORT: '盯空', EMA200_BLOCKED: '逆滤', HOLDING: '持仓', COOLDOWN: '冷却' };
  /* V4.6.6：引导页与主控台共用的中文名表 */
  var SYM_CN = {
    BZ: '布伦特原油', CL: 'WTI 原油', NATGAS: '天然气', XAU: '黄金', XAG: '白银',
    BTC: '比特币', ETH: '以太坊', SOL: 'Solana',
    TSLA: '特斯拉', NVDA: '英伟达', GOOGL: '谷歌', AAPL: '苹果', PLTR: 'Palantir', MU: '美光',
    AMD: '超微', MRVL: '迈威尔', INTC: '英特尔', MSTR: '微策略', AMZN: '亚马逊', META: 'Meta',
    SKHY: 'SK 海力士', HYUNDAI: '现代汽车', TENCENT: '腾讯', MEITUAN: '美团', NAVER: 'Naver', TEM: 'Tempus AI',
    MAVER: 'Maverick', SNDK: '闪迪', SPCX: 'SpaceX 概念', QQQ: '纳指 100', SPY: '标普 500', RIOT: 'Riot'
  };
  function cnOf(sym) { return SYM_CN[String(sym || '').toUpperCase()] || (String(sym || '').toUpperCase() + ' 合约'); }
  function famOf(c) {
    if (!c) return 'equity';
    if (c.fam) return c.fam;
    var s = String(c.sym || c.pair || '').toUpperCase();
    if (s === 'XAU' || s === 'XAG') return 'gold';
    if (s === 'BZ' || s === 'CL' || s === 'NATGAS') return 'oil';
    if (/^(BTC|ETH|SOL)/.test(s)) return 'crypto';
    return 'equity';
  }
  var BRANCH_META = {
    CONTRACTS: { idx: 0, title: '合约星图', sub: '全盘合约全息神经弧阵', cls: 'cyan', stage: null },
    ALL: { idx: 0, title: '合约星图', sub: '全盘合约全息神经弧阵', cls: 'cyan', stage: null },
    HOLDING: { idx: 0, title: '实盘在仓', sub: '当前实盘持仓合约', cls: 'gold', stage: ST.H },
    WATCH_LONG: { idx: 0, title: '盯多通道', sub: '4h EMA200 顺势多头', cls: 'cyan', stage: ST.L },
    WATCH_SHORT: { idx: 0, title: '盯空通道', sub: '4h EMA200 顺势空头', cls: 'coral', stage: ST.S },
    EMA200_BLOCKED: { idx: 0, title: '逆势过滤', sub: '4h 均线压制拦截', cls: 'gold', stage: ST.B },
    STANDBY: { idx: 0, title: '恐慌基准', sub: '大盘风向对照基准', cls: 'ice', stage: ST.F },
    NEWS: { idx: 1, title: '新闻与催化', sub: '实时快讯与催化门禁', cls: 'ice', stage: null },
    RUNTIME: { idx: 2, title: '运行态与算力', sub: '4核负载 · 心跳 · 数据源', cls: 'teal', stage: null },
    SCHEDULE: { idx: 3, title: '财报与日程', sub: '美股 ±24h 保护与宏观', cls: 'gold', stage: null },
    ACCOUNT: { idx: 4, title: '账户与在仓', sub: '净值 · 持仓槽 · 战绩', cls: 'gold', stage: null }
  };
  function gapOf(c) { var g = nv(c && c.gap); return g == null ? null : g; }
  function stageRows(stage, cls) {
    var list = (S.contracts || []).filter(function (c) { return c.stage === stage; });
    list.sort(function (a, b) { var ga = gapOf(a), gb = gapOf(b); return Math.abs(ga == null ? 99 : ga) - Math.abs(gb == null ? 99 : gb); });
    if (!list.length) return '<div class="jb-empty">当前没有该分组的合约</div>';
    return list.map(function (c) {
      var g = gapOf(c);
      return '<button class="jb-row" data-on="pickBranch|' + esc(c.pair) + '">' +
        '<b>' + esc(c.sym) + '</b><em>' + esc(ST_TXT[stage] || '') + '</em>' +
        '<span class="' + cls + '">' + (g == null ? '—' : pct(g)) + '</span></button>';
    }).join('');
  }
  function benchRows() {
    return ['QQQ', 'SPY'].map(function (k) {
      var b = BENCH[k];
      var c = (S.contracts || []).filter(function (x) { return x.pair === b.pair; })[0] || {};
      var g = gapOf(c);
      return '<button class="jb-row" data-on="pickBranch|' + esc(b.pair) + '">' +
        '<b>' + esc(b.name) + '</b><em>' + esc(ST_TXT[c.stage] || '基准') + '</em>' +
        '<span class="ice">' + (c.price == null ? '—' : fmt(c.price, 2)) + (g == null ? '' : ' · ' + pct(g)) + '</span></button>';
    }).join('');
  }
  function accountRows() {
    var eq = equity(), pos = positions(), al = activeAlerts();
    var out = '<div class="jb-kv"><span>账户净值</span><strong>' + (eq == null ? '—' : '$' + money(eq) + ' USDT') + '</strong></div>';
    out += '<div class="jb-kv"><span>实盘持仓</span><strong>' + pos.length + ' 笔</strong></div>';
    if (pos.length) {
      pos.forEach(function (p) {
        var entry = entryFor(p.pair);
        var stop = p.exchange_stop_price != null ? p.exchange_stop_price : stopFor(p.pair);
        out += '<div class="jb-pos"><b>' + esc(p.symbol) + '</b><em class="' + (p.direction === 'SHORT' ? 'coral' : 'cyan') + '">' +
          esc(p.direction === 'SHORT' ? '空' : '多') + ' ' + qfmt(Math.abs(nv(p.quantity) || 0)) + '</em>' +
          '<span>入场 ' + (entry == null ? '—' : fmt(entry, 2)) + ' · 止损 ' + (stop == null ? '—' : fmt(stop, 2)) + '</span></div>';
      });
    } else {
      out += '<div class="jb-empty">当前空仓待命</div>';
    }
    out += '<div class="jb-kv"><span>活跃告警</span><strong>' + (al.length ? al.length + ' 条' : '0') + '</strong></div>';
    al.slice(0, 3).forEach(function (e) {
      out += '<div class="jb-alert">' + esc(e.code || '') + ' · ' + esc(String(e.current_state || '').toUpperCase()) + '</div>';
    });
    return out;
  }
  function renderJellyBranch() {
    var box = $('jelly-branch'), card = $('jb-card'), body = $('jb-body'), foot = $('jb-foot'), title = $('jb-title');
    if (!box || !card) return;
    var kind = S.branch;
    if (!kind) { box.hidden = true; box.classList.remove('on'); return; }
    var meta = BRANCH_META[kind] || BRANCH_META.ACCOUNT;
    if (title) title.textContent = meta.title;
    if (kind === 'ACCOUNT') {
      body.innerHTML = accountRows();
      foot.innerHTML = '<button class="jb-enter" data-on="enterConsoleBranch">进入主控制台 →</button>';
    } else if (kind === 'STANDBY') {
      body.innerHTML = benchRows();
      foot.innerHTML = '<span class="jb-hint">点击基准合约进入主控制台并选中</span>';
    } else {
      body.innerHTML = stageRows(meta.stage, meta.cls);
      foot.innerHTML = '<span class="jb-hint">点击合约进入主控制台并选中该 K 线</span>';
    }
    box.hidden = false;
    var act = $('jn-' + meta.idx);
    var r = act ? act.getBoundingClientRect() : null;
    var vw = window.innerWidth, vh = window.innerHeight;
    var cw = card.offsetWidth || 300, ch = card.offsetHeight || 240;
    var cx = r ? r.left + r.width / 2 : vw * 0.5;
    var cy = r ? r.top + r.height / 2 : vh * 0.5;
    var dist = (r ? r.width : 160) / 2 + 46;
    var right = cx + dist + cw < vw - 16;
    var leftPx = right ? cx + dist : cx - dist - cw;
    leftPx = CLAMP(leftPx, 16, Math.max(16, vw - cw - 16));
    var topPx = CLAMP(cy - ch / 2, 72, Math.max(72, vh - ch - 96));
    card.style.left = Math.round(leftPx) + 'px';
    card.style.top = Math.round(topPx) + 'px';
    var link = $('jb-connector');
    if (link) {
      var toX = right ? leftPx : leftPx + cw;
      var toY = topPx + Math.min(ch / 2, Math.max(20, cy - topPx));
      var dx = toX - cx, dy = toY - cy;
      var len = Math.max(14, Math.sqrt(dx * dx + dy * dy) - 12);
      var ang = Math.atan2(dy, dx) * 180 / Math.PI;
      link.style.left = Math.round(cx) + 'px';
      link.style.top = Math.round(cy) + 'px';
      link.style.width = Math.round(len) + 'px';
      link.style.transform = 'rotate(' + ang.toFixed(1) + 'deg)';
      link.style.opacity = '1';
    }
    void card.offsetWidth;
    box.classList.add('on');
  }
  function _fanDebounced() {
    var now = Date.now();
    if (S.fanLockUntil && now < S.fanLockUntil) return true;
    S.fanLockUntil = now + 320;
    return false;
  }
  function toggleJellyBranch(kind) {
    /* V4.8.8：320ms 移动端触控防抖，杜绝轻点双触发导致详情卡闪退 */
    if (!kind || _fanDebounced()) return;
    if (S.fan === kind) { closeFan(); return; }
    openFan(kind);
  }
  function closeJellyBranch() {
    if (closeFan()) return;
    if (!S.branch) return;
    S.branch = null;
    renderJellyBranch();
  }
  function pickBranch(pair) {
    var c = (S.contracts || []).filter(function (x) { return x.pair === pair; })[0];
    var sym = c ? (c.sym || String(pair).split('/')[0]) : String(pair).split('/')[0];
    S.branch = null;
    renderJellyBranch();
    enterConsole('main', { sym: sym });
  }


  /* ---------------- V4.7.2 5 维全息弧形星图（月光银白零割裂 · 宽舒大弧） ---------------- */
  var FAN_PALETTE = { cyan: '#dde8f4', coral: '#e4beb8', gold: '#eae0c8', ice: '#e6ebf4', teal: '#cfe2dc' };
  function fanIsContractMode(kind) {
    return kind === 'CONTRACTS' || kind === 'ALL' || kind === 'HOLDING' ||
      kind === 'WATCH_LONG' || kind === 'WATCH_SHORT' || kind === 'EMA200_BLOCKED' || kind === 'STANDBY';
  }
  function exitPolicyLabel(pair) {
    var polMap = (S.status && S.status.holding_exit_policies) || {};
    var rawPol = polMap[pair] || '';
    if (rawPol === 'native-quote-target-v1') return '动态目标止盈';
    if (rawPol === 'net-postfill-structure-v1') return '成交后净结构止损';
    if (rawPol === 'full-formation-initial-stop-v1') return '完整形态结构止损';
    return '标准结构止损 + 定时复核';
  }
  function fanRows(kind) {
    if (fanIsContractMode(kind)) {
      var list = (S.contracts || []).slice();
      if (kind !== 'CONTRACTS' && kind !== 'ALL') {
        var meta = BRANCH_META[kind];
        if (meta && meta.stage) list = list.filter(function (c) { return c.stage === meta.stage; });
      }
      list.sort(function (a, b) {
        if (a.stage === ST.H && b.stage !== ST.H) return -1;
        if (b.stage === ST.H && a.stage !== ST.H) return 1;
        return Math.abs(gapOf(a) == null ? 99 : gapOf(a)) - Math.abs(gapOf(b) == null ? 99 : gapOf(b));
      });
      return list.slice(0, 30).map(function (c) {
        var cls = c.stage === ST.H ? 'gold' : (c.stage === ST.S ? 'coral' : (c.stage === ST.B ? 'gold' : (c.stage === ST.F ? 'ice' : 'cyan')));
        return {
          mode: 'contract', id: c.pair, pair: c.pair, sym: c.sym, name: cnOf(c.sym),
          title: c.sym + ' · ' + cnOf(c.sym),
          sub: (isNum(c.price) ? fmt(c.price, 2) + ' U' : '—') + ' · ' + (c.stage === ST.H ? '实盘在仓' : ('距触发 ' + (c.gap == null ? '—' : pct(c.gap)))),
          price: c.price, gap: gapOf(c), cls: cls, raw: c
        };
      });
    }
    if (kind === 'NEWS') {
      var groups = newsEventsFor('all', '');
      if (!groups.length) groups = ((S.news && S.news.events) || []).slice(0, 8);
      return groups.slice(0, 8).map(function (g, i) {
        var rec = (g.records || [])[0] || {};
        var txt = recordText(rec) || '实时新闻记录';
        var vetoed = /VETO/i.test(JSON.stringify(g.mappings || []));
        var when = rel(rec.published_at || rec.available_at || rec.received_at);
        var maps = (g.mappings || []).map(function (m) { return m && (m.symbol || m.pair); }).filter(Boolean);
        return {
          mode: 'news', id: 'news-' + i, cls: vetoed ? 'coral' : 'ice',
          title: txt.length > 34 ? txt.slice(0, 34) + '…' : txt,
          sub: (rec.source || 'news') + ' · ' + (when || '最近') + (vetoed ? ' · VETO' : ' · PASS'),
          fullTitle: txt, excerpt: rec.excerpt || '', source: rec.source || 'unknown',
          when: when || '—', status: rec.status || 'observed', vetoed: vetoed, maps: maps
        };
      });
    }
    if (kind === 'RUNTIME') {
      var hm = hostMetrics(), s = svc(), ct = (S.status && S.status.collection_timing) || {};
      var shRows = (S.status && S.status.source_health && S.status.source_health.rows) || [];
      var badSrc = shRows.filter(function (r) { return r && !/SUCCESS/i.test(String(r.state || '')); }).length;
      var al = activeAlerts();
      var vals = S.latency.length ? S.latency : (Array.isArray(ct.recent_loop_ms) ? ct.recent_loop_ms : []);
      var avgMs = vals.length ? vals.reduce(function (a, b) { return a + b; }, 0) / vals.length : ct.total_ms;
      return [
        { mode: 'runtime', id: 'rt-owner', cls: (hm.owner_cpu_pct || 0) >= 85 ? 'coral' : ((hm.owner_cpu_pct || 0) >= 70 ? 'gold' : 'teal'),
          title: '交易主进程 CPU', sub: (isNum(hm.owner_cpu_pct) ? hm.owner_cpu_pct.toFixed(1) + '%' : '—') + ' · PID ' + (hm.owner_pid || s.MainPID || '—'), metric: 'owner' },
        { mode: 'runtime', id: 'rt-worker', cls: hm.worker_pid ? 'cyan' : 'ice',
          title: '研究 spawn 子进程', sub: hm.worker_pid ? ((isNum(hm.worker_cpu_pct) ? hm.worker_cpu_pct.toFixed(1) + '%' : '运行中') + ' · PID ' + hm.worker_pid) : '独立核待命', metric: 'worker' },
        { mode: 'runtime', id: 'rt-cores', cls: (hm.cpu_total_pct || 0) >= 80 ? 'coral' : 'teal',
          title: '服务器 4 核负载', sub: '总占用 ' + (isNum(hm.cpu_total_pct) ? Math.round(hm.cpu_total_pct) + '%' : '—') + ' · 4 核并行', metric: 'cores' },
        { mode: 'runtime', id: 'rt-loop', cls: (avgMs || 0) > 8000 ? 'gold' : 'cyan',
          title: '决策循环心跳耗时', sub: '最新 ' + (isNum(ct.total_ms) ? (ct.total_ms / 1000).toFixed(2) + 's' : '—') + ' · 均值 ' + (isNum(avgMs) ? (avgMs / 1000).toFixed(1) + 's' : '—'), metric: 'loop' },
        { mode: 'runtime', id: 'rt-mem', cls: (hm.mem_used_pct || 0) >= 85 ? 'coral' : 'ice',
          title: '服务器内存与负载', sub: (isNum(hm.mem_used_pct) ? Math.round(hm.mem_used_pct) + '%' : '—') + ' · load ' + (isNum(hm.load_1m) ? hm.load_1m.toFixed(2) : '—'), metric: 'mem' },
        { mode: 'runtime', id: 'rt-sources', cls: badSrc ? 'gold' : 'teal',
          title: '10 大数据源健康', sub: (shRows.length - badSrc) + '/' + shRows.length + ' 正常' + (badSrc ? ' · ' + badSrc + ' 项降级/限频' : ''), metric: 'sources' },
        { mode: 'runtime', id: 'rt-alerts', cls: al.length ? 'coral' : 'teal',
          title: '系统告警与自愈', sub: al.length ? (al.length + ' 条活跃告警') : ('0 活跃 · ' + resolved24h().length + ' 起已自愈'), metric: 'alerts' }
      ];
    }
    if (kind === 'SCHEDULE') {
      var now = Date.now(), out = [];
      var cal = (S.news && S.news.calendar) || [];
      var seenE = {};
      cal.forEach(function (c) {
        if (!c || c.event_type !== 'earnings_release_schedule' || !c.symbol) return;
        var d = dateOf(c.start_date || c.event_date);
        if (!d || d.getTime() < now - 86400000) return;
        var sym = String(c.symbol).replace(/USDT$/i, '');
        if (seenE[sym]) return; seenE[sym] = 1;
        var dd = Math.max(0, Math.round((d - now) / 86400000));
        out.push({ mode: 'schedule', id: 'earn-' + sym, cls: dd <= 2 ? 'coral' : 'gold', sym: sym,
          title: sym + ' · ' + cnOf(sym) + ' 财报', sub: bjTime(d) + ' · T-' + dd + 'd (±24h)',
          tag: '美股财报保护', date: d, desc: '财报发布前后 ±24 小时自动开启美股入场保护窗口，防范跳空缺口风险。' });
      });
      out.sort(function (a, b) { return a.date - b.date; });
      var macro = [];
      cal.forEach(function (c) {
        if (!c || c.symbol || c.event_type) return;
        var d = dateOf(c.pub_time || c.scheduled_at);
        if (!d || d.getTime() < now - 3600000) return;
        var t = String(c.title || '').replace(/^【[^】]*】/, '').trim();
        macro.push({ mode: 'schedule', id: 'mac-' + macro.length, cls: 'ice',
          title: (t ? t.slice(0, 22) : '宏观数据发布'), sub: bjTime(d) + (isNum(c.star) ? ' · ★' + c.star : ''),
          tag: '宏观事件', date: d, desc: t || '宏观经济日历事件观测。' });
      });
      macro.sort(function (a, b) { return a.date - b.date; });
      return out.slice(0, 5).concat(macro.slice(0, 4));
    }
    if (kind === 'ACCOUNT') {
      var eq = equity(), pos = positions(), rows = [];
      rows.push({ mode: 'account', id: 'acct-summary', cls: 'gold', kind: 'summary',
        title: '账户净值 $' + (eq == null ? '—' : money(eq)),
        sub: pos.length + ' / 5 实盘在仓 · 止损覆盖 ' + stopsCovered() + '/' + pos.length });
      pos.forEach(function (p) {
        var isLong = String(p.direction || '').toUpperCase().indexOf('SHORT') < 0;
        var sym = String(p.pair).split('/')[0];
        var ent = nv(entryFor(p.pair)), mk = nv(p.mark);
        var pnl = (ent && mk) ? ((isLong ? (mk - ent) : (ent - mk)) / ent * 100) : null;
        rows.push({ mode: 'account', id: 'pos-' + p.pair, cls: isLong ? 'teal' : 'coral', kind: 'pos',
          pair: p.pair, sym: sym, pos: p, pnl: pnl, isLong: isLong,
          title: sym + ' · ' + (isLong ? '多单 ' : '空单 ') + qfmt(Math.abs(nv(p.quantity) || 0)),
          sub: '入 ' + (ent != null ? fmt(ent, 2) : '—') + ' · 现 ' + (mk != null ? fmt(mk, 2) : '—') + (pnl != null ? ' · ' + pct(pnl) : '') });
      });
      var closed = ((engine().trade_result_evidence && engine().trade_result_evidence.rows) || []).slice(0, 4);
      closed.forEach(function (tr) {
        if (tr.is_open) return;
        var sym = String(tr.pair || '').split('/')[0];
        var net = nv(tr.net_by_currency && tr.net_by_currency.USDT);
        var cls = net != null ? (net >= 0 ? 'teal' : 'coral') : 'ice';
        rows.push({ mode: 'account', id: 'tr-' + tr.trade_id, cls: cls, kind: 'closed', trade: tr, sym: sym,
          title: '#' + tr.trade_id + ' ' + sym + (net != null ? (' ' + (net >= 0 ? '+' : '') + fmt(net, 2) + 'U') : ' 已结仓'),
          sub: (tr.exit_origin === 'manual_external_close' ? '手动平仓' : '已核销') + ' · ' + bjTime(dateOf(tr.as_of)) });
      });
      return rows;
    }
    return [];
  }
  function fanAnchor(kind) {
    var pfc = $('portal-focus-card');
    if (pfc && !pfc.hidden) {
      var pr = pfc.getBoundingClientRect();
      if (pr.width > 10) return { x: pr.right + 2, y: pr.top + pr.height / 2 };
    }
    var meta = BRANCH_META[kind] || BRANCH_META.CONTRACTS;
    var el = $('jn-' + meta.idx);
    var r = el ? el.getBoundingClientRect() : null;
    return r ? { x: r.left + r.width * 0.88, y: r.top + r.height / 2 } : { x: window.innerWidth * 0.36, y: window.innerHeight * 0.5 };
  }
  function positionArcNodes() {
    var nodes = $$('#portal-fan-host .fan-node');
    var n = nodes.length;
    if (!n) return;
    var W = window.innerWidth, H = window.innerHeight;
    var isDual = n > 12;
    if (!isDual) {
      /* V4.7.2：宽舒大弧扇面——充分铺展纵向 80% 视口并拉大弧度，彻底消除拥挤 */
      var spanDeg = Math.min(68, Math.max(46, 36 + n * 4.2));
      var baseX = W * 0.415;
      var bulgeX = W * 0.095;
      var ry = Math.min(H * 0.415, Math.max(H * 0.34, n * 52));
      Array.prototype.forEach.call(nodes, function (el, i) {
        var frac = n === 1 ? 0.5 : i / (n - 1);
        var ang = (-spanDeg + frac * spanDeg * 2) * Math.PI / 180;
        var x = baseX + Math.cos(ang) * bulgeX;
        var y = H * 0.50 + Math.sin(ang) * ry;
        el.style.left = Math.round(x) + 'px';
        el.style.top = Math.round(y) + 'px';
      });
    } else {
      /* 双同心宽弧扇面（13~22 合约） */
      var innerN = Math.ceil(n / 2);
      var outerN = n - innerN;
      Array.prototype.forEach.call(nodes, function (el, i) {
        var isInner = i < innerN;
        var idx = isInner ? i : (i - innerN);
        var cnt = isInner ? innerN : outerN;
        var frac = cnt === 1 ? 0.5 : idx / (cnt - 1);
        var maxDeg = isInner ? 62 : 66;
        var ang = (-maxDeg + frac * maxDeg * 2) * Math.PI / 180;
        var x = (isInner ? W * 0.395 : W * 0.545) + Math.cos(ang) * (isInner ? W * 0.055 : W * 0.058);
        var y = H * 0.50 + Math.sin(ang) * (isInner ? H * 0.40 : H * 0.42);
        el.style.left = Math.round(x) + 'px';
        el.style.top = Math.round(y) + 'px';
      });
    }
  }
  var FAN_LIVE = [];
  function drawFanThreads() {
    var svg = $('portal-fan-svg');
    if (!svg) return;
    var W = window.innerWidth, H = window.innerHeight;
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    svg.setAttribute('width', W); svg.setAttribute('height', H);
    svg.innerHTML = '';
    FAN_LIVE = [];
    var ns = 'http://www.w3.org/2000/svg';
    var orb = $('orb-core');
    var focusIdx = BRANCH_META[S.fan] ? BRANCH_META[S.fan].idx : 0;
    var focusJelly = $('jn-' + focusIdx);
    if (orb && focusJelly) {
      var jlSize = JELLY_SIZE || 160;
      var ox = W * 0.135 + Math.min(58, W * 0.036);
      var oy = H * 0.50;
      var jx = W * 0.245 - jlSize * 0.36;
      var jy = H * 0.50;
      if (jx > ox + 12) {
        var corePath = 'M' + ox.toFixed(1) + ',' + oy.toFixed(1) + ' L' + jx.toFixed(1) + ',' + jy.toFixed(1);
        var cl = document.createElementNS(ns, 'path');
        cl.setAttribute('d', corePath); cl.setAttribute('class', 'fan-core-line');
        svg.appendChild(cl);
        var cdot = document.createElementNS(ns, 'circle');
        cdot.setAttribute('r', '2.8'); cdot.setAttribute('class', 'fan-core-dot');
        var cmv = document.createElementNS(ns, 'animateMotion');
        cmv.setAttribute('dur', '2.2s'); cmv.setAttribute('repeatCount', 'indefinite'); cmv.setAttribute('path', corePath);
        cdot.appendChild(cmv); svg.appendChild(cdot);
      }
    }
    var a = fanAnchor(S.fan);
    var nodes = $$('#portal-fan-host .fan-node');
    var hot = S.fanPick;
    Array.prototype.forEach.call(nodes, function (n, idx) {
      n.style.transform = 'translateY(-50%)';
      var r = n.getBoundingClientRect();
      if (!r.width) return;
      var tx = r.left + 6, ty = r.top + r.height / 2;
      var spanX = tx - a.x;
      var c1x = a.x + spanX * 0.42, c2x = a.x + spanX * 0.68;
      var d = 'M' + a.x.toFixed(1) + ',' + a.y.toFixed(1) +
        ' C' + c1x.toFixed(1) + ',' + a.y.toFixed(1) + ' ' + c2x.toFixed(1) + ',' + ty.toFixed(1) + ' ' + tx.toFixed(1) + ',' + ty.toFixed(1);
      var cls = n.dataset.cls || 'cyan';
      var isHot = n.dataset.id === hot;
      var stroke = FAN_PALETTE[cls] || FAN_PALETTE.cyan;
      var path = document.createElementNS(ns, 'path');
      path.setAttribute('d', d); path.setAttribute('class', 'fan-thread' + (isHot ? ' hot' : ''));
      path.style.stroke = stroke; svg.appendChild(path);
      var flow = document.createElementNS(ns, 'path');
      flow.setAttribute('d', d); flow.setAttribute('class', 'fan-flow' + (isHot ? ' hot' : ''));
      flow.style.stroke = stroke;
      flow.style.animationDuration = (isHot ? '1.6s' : (2.4 + (idx % 5) * 0.35).toFixed(2) + 's');
      flow.style.animationDelay = (-idx * 0.22).toFixed(2) + 's';
      svg.appendChild(flow);
      var dot = document.createElementNS(ns, 'circle');
      dot.setAttribute('r', isHot ? '2.6' : '1.7'); dot.setAttribute('class', 'fan-dot'); dot.style.fill = stroke;
      var mv = document.createElementNS(ns, 'animateMotion');
      mv.setAttribute('dur', (isHot ? '2.0s' : (2.8 + (idx % 6) * 0.4).toFixed(2) + 's'));
      mv.setAttribute('begin', (-idx * 0.32).toFixed(2) + 's'); mv.setAttribute('repeatCount', 'indefinite'); mv.setAttribute('path', d);
      dot.appendChild(mv); svg.appendChild(dot);
      FAN_LIVE.push({
        el: n, path: path, flow: flow, ax: a.x, ay: a.y, bx: tx, by: ty, cx: r.left + r.width * 0.5, cy: ty,
        px: (idx * 1.73) % (Math.PI * 2), py: (idx * 2.41 + 1.1) % (Math.PI * 2),
        fx: 0.58 + (idx % 7) * 0.09, fy: 0.50 + (idx % 5) * 0.11,
        ampx: 2.8 + (idx % 4) * 0.9, ampy: 2.5 + (idx % 3) * 1.0,
        depth: 0.45 + ((idx * 5) % 9) * 0.16,
        ease: 0.055 + ((idx * 3) % 7) * 0.014,
        dx: 0, dy: 0
      });
    });
  }
  function renderFanCard(row) {
    var card = $('portal-detail');
    if (!card) return;
    if (!row) { card.classList.remove('on'); card.hidden = true; return; }
    var btn = $('pd-enter');
    if (row.mode === 'contract') {
      var c = row.raw || {};
      var fam = famOf(c);
      var gate = fam === 'equity' ? 'US 时段 · 美股交易窗' : '非美股 · 免检';
      var newsOk = !/BLOCK|VETO|STALE/i.test(String(c.newsState || ''));
      var price = isNum(row.price) ? fmt(row.price, 2) : '—';
      var trig = isNum(c.trigger) ? fmt(c.trigger, 2) : '—';
      var stop = isNum(c.stop) ? fmt(c.stop, 2) : '—';
      var stopW = isNum(c.stopPct) ? c.stopPct.toFixed(2) + '%' : '—';
      var ema = isNum(c.ema200) ? fmt(c.ema200, 2) : '—';
      var trend = c.stage === ST.H ? '实盘持仓中' : (c.stage === ST.S ? '盯空 · 4h 下行' : (c.stage === ST.B ? '4h EMA200 压制' : (c.stage === ST.F ? '基准观测' : '盯多 · 4h 上行')));
      $('pd-sym').textContent = row.sym;
      $('pd-name').textContent = row.name;
      $('pd-body').innerHTML =
        '<div class="pd-hero"><div><span class="pd-h-lbl">实时价格</span><b class="pd-h-val">' + price + ' <small>USDT</small></b></div>' +
        '<div class="pd-h-right"><span class="pd-pill ' + row.cls + '">' + esc(trend) + '</span>' +
        '<em class="pd-h-gap ' + (row.gap != null && row.gap < 0 ? 'coral' : 'cyan') + '">距触发 ' + (row.gap == null ? '—' : pct(row.gap)) + '</em></div></div>' +
        '<div class="pd-grid2">' +
          '<div class="pd-kv"><span>4h 触发轨</span><b>' + trig + '</b></div>' +
          '<div class="pd-kv"><span>结构止损</span><b>' + stop + '</b></div>' +
          '<div class="pd-kv"><span>止损宽度</span><b>' + stopW + '</b></div>' +
          '<div class="pd-kv"><span>4h EMA200</span><b>' + ema + '</b></div>' +
        '</div>' +
        '<div class="pd-row pd-gate"><span>出场 / 止盈机制</span><b class="gold">' + exitPolicyLabel(row.pair) + '</b></div>' +
        '<div class="pd-row"><span>财报窗口门禁</span><b>' + (c.earnDate ? 'T-' + Math.max(0, Math.round((c.earnDate - Date.now()) / 86400000)) + 'd · ' + bjTime(c.earnDate) : '无近期财报') + '</b></div>' +
        '<div class="pd-row"><span>新闻催化门禁</span><b class="' + (newsOk ? 'teal' : 'coral') + '">' + (newsOk ? '已观测 · 放行' : '催化阻断') + '</b></div>' +
        '<div class="pd-row"><span>交易时段风控</span><b>' + gate + '</b></div>';
      if (btn) { btn.textContent = '进入主控制台查看 ' + row.sym + ' K 线 →'; btn.dataset.on = 'fanEnter|' + row.sym; }
    } else if (row.mode === 'news') {
      $('pd-sym').textContent = row.vetoed ? '催化拦截 · VETO' : '新闻观测 · PASS';
      $('pd-name').textContent = row.source + ' · ' + row.when;
      var chips = (row.maps || []).slice(0, 6).map(function (m) {
        var sym = String(m).replace(/USDT$/i, '').split('/')[0];
        return '<button type="button" class="pd-chip" data-on="fanEnter|' + esc(sym) + '">' + esc(sym) + '</button>';
      }).join('');
      $('pd-body').innerHTML =
        '<div class="pd-news-title">' + esc(row.fullTitle) + '</div>' +
        (row.excerpt ? '<p class="pd-news-excerpt">' + esc(String(row.excerpt).slice(0, 260)) + '</p>' : '') +
        '<div class="pd-row pd-gate"><span>来源渠道</span><b>' + esc(row.source) + '</b></div>' +
        '<div class="pd-row"><span>观测时间</span><b>' + esc(row.when) + '</b></div>' +
        '<div class="pd-row"><span>核验状态</span><b>' + esc(row.status) + '</b></div>' +
        (chips ? '<div class="pd-chips-row"><span>关联标的</span><div class="pd-chips">' + chips + '</div></div>' : '');
      if (btn) {
        var firstSym = row.maps && row.maps[0] ? String(row.maps[0]).replace(/USDT$/i, '').split('/')[0] : '';
        btn.textContent = firstSym ? ('查看关联标的 ' + firstSym + ' →') : '进入主控制台查看完整新闻 →';
        btn.dataset.on = firstSym ? ('fanEnter|' + firstSym) : 'enterConsole|main';
      }
    } else if (row.mode === 'runtime') {
      var hm = hostMetrics(), ct = (S.status && S.status.collection_timing) || {};
      var shRows = (S.status && S.status.source_health && S.status.source_health.rows) || [];
      $('pd-sym').textContent = row.title;
      $('pd-name').textContent = '4 核实时运行态遥测';
      var bodyHtml = '';
      if (row.metric === 'cores' || row.metric === 'owner' || row.metric === 'worker') {
        var per = hm.cpu_per_core_pct || [];
        bodyHtml =
          '<div class="pd-hero"><div><span class="pd-h-lbl">交易主进程 CPU</span><b class="pd-h-val">' + (isNum(hm.owner_cpu_pct) ? hm.owner_cpu_pct.toFixed(1) + '%' : '—') + '</b></div>' +
          '<div class="pd-h-right"><span class="pd-pill teal">总负载 ' + (isNum(hm.cpu_total_pct) ? Math.round(hm.cpu_total_pct) + '%' : '—') + '</span>' +
          '<em class="pd-h-gap cyan">子进程 ' + (hm.worker_pid ? (isNum(hm.worker_cpu_pct) ? hm.worker_cpu_pct.toFixed(1) + '%' : '运行中') : '空闲') + '</em></div></div>' +
          '<div class="pd-cores">' + per.map(function (v, i) {
            var w = CLAMP(Math.round(v || 0), 0, 100);
            var tone = w >= 85 ? 'coral' : (w >= 70 ? 'amber' : '');
            return '<div class="pd-core-row"><span>Core ' + i + '</span><div class="pd-core-track"><b class="' + tone + '" data-w="' + w + '"></b></div><em>' + w + '%</em></div>';
          }).join('') + '</div>' +
          '<div class="pd-row pd-gate"><span>主进程 PID / 内存</span><b>PID ' + (hm.owner_pid || '—') + ' · ' + fmt(hm.owner_rss_mb, 0) + ' MB</b></div>' +
          '<div class="pd-row"><span>研究子进程 PID / 内存</span><b>' + (hm.worker_pid ? ('PID ' + hm.worker_pid + ' · ' + fmt(hm.worker_rss_mb, 0) + ' MB') : '空闲待命') + '</b></div>';
      } else if (row.metric === 'sources') {
        bodyHtml = '<div class="pd-src-list">' + shRows.map(function (r) {
          var ok = /SUCCESS/i.test(String(r.state || ''));
          return '<div class="pd-src-row"><b>' + esc(r.observer_source || r.source) + '</b><span class="' + (ok ? 'teal' : 'coral') + '">' + esc(r.status || r.state || '—') + '</span><em>' + esc(bjTime(dateOf(r.completed_at))) + '</em></div>';
        }).join('') + '</div>';
      } else {
        var vals = S.latency.length ? S.latency : (Array.isArray(ct.recent_loop_ms) ? ct.recent_loop_ms : []);
        var avg = vals.length ? vals.reduce(function (a, b) { return a + b; }, 0) / vals.length : ct.total_ms;
        var mx = vals.length ? Math.max.apply(null, vals) : ct.total_ms;
        bodyHtml =
          '<div class="pd-grid2">' +
            '<div class="pd-kv"><span>最新扫描耗时</span><b>' + (isNum(ct.total_ms) ? (ct.total_ms / 1000).toFixed(2) + 's' : '—') + '</b></div>' +
            '<div class="pd-kv"><span>24 轮均值 / 峰值</span><b>' + (isNum(avg) ? (avg / 1000).toFixed(1) + 's' : '—') + ' / ' + (isNum(mx) ? (mx / 1000).toFixed(1) + 's' : '—') + '</b></div>' +
            '<div class="pd-kv"><span>服务器内存</span><b>' + (isNum(hm.mem_used_pct) ? Math.round(hm.mem_used_pct) + '%' : '—') + ' (' + fmt(hm.mem_used_gb, 1) + '/' + fmt(hm.mem_total_gb, 1) + 'G)</b></div>' +
            '<div class="pd-kv"><span>活跃告警 / 自愈</span><b>' + activeAlerts().length + ' 活跃 · ' + resolved24h().length + ' 已自愈</b></div>' +
          '</div>';
      }
      $('pd-body').innerHTML = bodyHtml;
      if (btn) { btn.textContent = '进入主控制台查看运行态 →'; btn.dataset.on = 'enterConsole|main'; }
    } else if (row.mode === 'schedule') {
      $('pd-sym').textContent = row.title;
      $('pd-name').textContent = row.tag;
      $('pd-body').innerHTML =
        '<div class="pd-hero"><div><span class="pd-h-lbl">计划时间（北京时间）</span><b class="pd-h-val">' + esc(bjTime(row.date)) + '</b></div>' +
        '<div class="pd-h-right"><span class="pd-pill ' + row.cls + '">' + esc(row.tag) + '</span></div></div>' +
        '<p class="pd-news-excerpt">' + esc(row.desc || '') + '</p>';
      if (btn) {
        btn.textContent = row.sym ? ('查看 ' + row.sym + ' 合约 K 线 →') : '进入主控制台 →';
        btn.dataset.on = row.sym ? ('fanEnter|' + row.sym) : 'enterConsole|main';
      }
    } else if (row.mode === 'account') {
      var eq = equity(), pos = positions();
      $('pd-sym').textContent = row.title;
      $('pd-name').textContent = row.kind === 'pos' ? '实盘持仓风控详情' : '账户与实盘状态';
      if (row.kind === 'pos' && row.pos) {
        var p = row.pos, ent = nv(entryFor(p.pair)), mk = nv(p.mark), stp = nv(p.exchange_stop_price);
        var stpDist = (mk && stp) ? Math.abs(mk - stp) / mk * 100 : null;
        $('pd-body').innerHTML =
          '<div class="pd-hero"><div><span class="pd-h-lbl">实时浮盈</span><b class="pd-h-val ' + (row.pnl != null && row.pnl >= 0 ? 'teal' : 'coral') + '">' + (row.pnl == null ? '—' : pct(row.pnl)) + '</b></div>' +
          '<div class="pd-h-right"><span class="pd-pill ' + (row.isLong ? 'teal' : 'coral') + '">' + (row.isLong ? '多单 LONG' : '空单 SHORT') + '</span>' +
          '<em class="pd-h-gap">数量 ' + qfmt(Math.abs(nv(p.quantity) || 0)) + '</em></div></div>' +
          '<div class="pd-grid2">' +
            '<div class="pd-kv"><span>入场均价</span><b>' + (ent != null ? fmt(ent, 2) : '—') + '</b></div>' +
            '<div class="pd-kv"><span>当前标记价</span><b>' + (mk != null ? fmt(mk, 2) : '—') + '</b></div>' +
            '<div class="pd-kv"><span>交易所止损价</span><b class="coral">' + (stp != null ? fmt(stp, 2) : '—') + '</b></div>' +
            '<div class="pd-kv"><span>止损距现价</span><b>' + (stpDist != null ? stpDist.toFixed(2) + '%' : '—') + '</b></div>' +
          '</div>' +
          '<div class="pd-row pd-gate"><span>出场 / 止盈机制</span><b class="gold">' + exitPolicyLabel(p.pair) + '</b></div>';
        if (btn) { btn.textContent = '进入主控制台管理 ' + row.sym + ' 仓位 →'; btn.dataset.on = 'fanEnter|' + row.sym; }
      } else {
        $('pd-body').innerHTML =
          '<div class="pd-hero"><div><span class="pd-h-lbl">账户总净值</span><b class="pd-h-val">$' + (eq == null ? '—' : money(eq)) + ' <small>USDT</small></b></div>' +
          '<div class="pd-h-right"><span class="pd-pill gold">' + pos.length + ' / 5 实盘在仓</span></div></div>' +
          '<div class="pd-row pd-gate"><span>交易所止损覆盖</span><b class="teal">' + stopsCovered() + ' / ' + pos.length + '</b></div>' +
          '<div class="pd-row"><span>未决提交订单</span><b>' + (engine().stored_unresolved_submission_count || 0) + '</b></div>' +
          '<div class="pd-row"><span>活跃风控告警</span><b>' + activeAlerts().length + '</b></div>';
        if (btn) { btn.textContent = '进入主控制台 →'; btn.dataset.on = 'enterConsole|main'; }
      }
    }
    applyDataStyles($('pd-body'));
    card.hidden = false;
    void card.offsetWidth;
    card.classList.add('on');
  }
  function renderFanBar() {
    var bar = $('portal-fan-bar');
    if (!bar) return;
    if (!S.fan) { bar.hidden = true; return; }
    var counts = stageCounts(), total = (S.contracts || []).length;
    var tabs = fanIsContractMode(S.fan) ? [
      { k: 'CONTRACTS', t: '全部 ' + total },
      { k: 'HOLDING', t: '在仓 ' + (counts.H || 0) },
      { k: 'WATCH_LONG', t: '盯多 ' + (counts.L || 0) },
      { k: 'WATCH_SHORT', t: '盯空 ' + (counts.S || 0) },
      { k: 'EMA200_BLOCKED', t: '逆滤 ' + (counts.B || 0) },
      { k: 'STANDBY', t: '恐慌 ' + (counts.F || 0) }
    ] : [
      { k: 'CONTRACTS', t: '合约星图' },
      { k: 'ACCOUNT', t: '实盘账户' },
      { k: 'NEWS', t: '新闻催化' },
      { k: 'RUNTIME', t: '运行态 4核' },
      { k: 'SCHEDULE', t: '财报日程' }
    ];
    bar.innerHTML = tabs.map(function (tb) {
      var active = S.fan === tb.k || (tb.k === 'CONTRACTS' && S.fan === 'ALL');
      return '<button type="button" class="pfb-pill' + (active ? ' on' : '') + '" data-on="fanSwitch|' + tb.k + '">' + esc(tb.t) + '</button>';
    }).join('');
    bar.hidden = false;
  }
  function triggerFanTransition(pv) {
    if (!pv) return;
    pv.classList.add('fan-transitioning');
    if (S.fanTransTimer) clearTimeout(S.fanTransTimer);
    S.fanTransTimer = setTimeout(function () { pv.classList.remove('fan-transitioning'); }, 560);
  }
  function renderFan() {
    var pv = $('view-portal'), host = $('portal-fan-host'), card = $('portal-detail'), pfc = $('portal-focus-card');
    if (!pv || !host) return;
    triggerFanTransition(pv);
    if (!S.fan) {
      pv.classList.remove('fan-open');
      host.innerHTML = '';
      if (card) { card.classList.remove('on'); card.hidden = true; }
      if (pfc) pfc.hidden = true;
      var bar0 = $('portal-fan-bar'); if (bar0) bar0.hidden = true;
      var svg0 = $('portal-fan-svg'); if (svg0) svg0.innerHTML = '';
      Array.prototype.forEach.call($$('#view-portal .jelly-actor'), function (el) { el.classList.remove('focus', 'dimmed'); });
      Array.prototype.forEach.call($$('#view-portal .jelly-label'), function (el) { el.classList.remove('dimmed'); });
      portalTick(Date.now() / 1000);
      return;
    }
    var rows = fanRows(S.fan);
    var meta = BRANCH_META[S.fan] || BRANCH_META.CONTRACTS;
    var focusId = 'jn-' + meta.idx;
    Array.prototype.forEach.call($$('#view-portal .jelly-actor'), function (el) {
      var isFocus = el.id === focusId;
      el.classList.toggle('focus', isFocus);
      el.classList.toggle('dimmed', !isFocus);
      el.style.opacity = '';
    });
    Array.prototype.forEach.call($$('#view-portal .jelly-label'), function (el) {
      el.classList.add('dimmed');
    });
    if (pfc) {
      $('pfc-title').textContent = meta.title;
      $('pfc-sub').textContent = '✦ ' + rows.length + (fanIsContractMode(S.fan) ? ' 合约' : ' 节点');
      $('pfc-meta').textContent = meta.sub || '';
      pfc.hidden = true;
      void pfc.offsetWidth;
      pfc.hidden = false;
    }
    renderFanBar();
    var sel = rows.filter(function (r) { return r.id === S.fanPick; })[0] || rows[0];
    if (sel && !S.fanPick) S.fanPick = sel.id;
    host.className = 'portal-fan-host arc-mode' + (rows.length > 12 ? ' dual-arc' : ' single-arc');
    host.innerHTML = rows.length ? rows.map(function (r) {
      var dotColor = FAN_PALETTE[r.cls] || FAN_PALETTE.cyan;
      return '<button type="button" class="fan-node mode-' + r.mode + ' ' + (r.cls || '') + (r.id === S.fanPick ? ' on' : '') + '" data-on="fanPick|' + esc(r.id) + '" data-id="' + esc(r.id) + '" data-cls="' + esc(r.cls || 'cyan') + '">' +
        '<i class="fn-dot" data-dot="' + dotColor + '"></i>' +
        '<span class="fn-main"><b>' + esc(r.title) + '</b><small>' + esc(r.sub) + '</small></span></button>';
    }).join('') : '<div class="jb-empty">当前分组暂无节点</div>';
    applyDataStyles(host);
    pv.classList.add('fan-open');
    portalTick(Date.now() / 1000);
    positionArcNodes();
    renderFanCard(rows.filter(function (r) { return r.id === S.fanPick; })[0] || null);
    requestAnimationFrame(drawFanThreads);
  }
  function openFan(kind) {
    S.fan = kind;
    S.branch = null;
    renderJellyBranch();
    S.fanPick = null;
    renderFan();
  }
  function fanSwitch(kind) {
    if (!kind || S.fan === kind || _fanDebounced()) return;
    S.fan = kind;
    S.fanPick = null;
    renderFan();
  }
  function closeFan() {
    if (!S.fan) return false;
    S.fan = null; S.fanPick = null;
    renderFan();
    return true;
  }
  function fanPick(pair) {
    if (!pair || S.fanPick === pair || _fanDebounced()) return;
    S.fanPick = pair;
    var host = $('portal-fan-host');
    if (host) {
      Array.prototype.forEach.call(host.querySelectorAll('.fan-node'), function (el) {
        el.classList.toggle('on', el.dataset.id === pair);
      });
    }
    var card = $('portal-detail');
    if (card) { card.classList.remove('on'); void card.offsetWidth; }
    var rows = fanRows(S.fan);
    var sel = rows.filter(function (r) { return r.id === pair; })[0] || rows[0] || null;
    renderFanCard(sel);
  }
  function fanEnter(sym) {
    var pick = sym;
    closeFan();
    enterConsole('main', { sym: pick });
  }

  /* ---- V4.7.9 · 3D 空间纵深视差 + 每个合约节点独立深度/独立弹簧/独立呼吸晃动 ---- */
  var PAR = { x: 0, y: 0, tx: 0, ty: 0, tick: 0 };
  var PFLOAT = { mx: -9999, my: -9999, active: false, raf: 0, last: 0 };
  function pfloatStep(ts) {
    PFLOAT.raf = requestAnimationFrame(pfloatStep);
    if (ts - PFLOAT.last < 26) return; /* ~38fps, silky smooth */
    PFLOAT.last = ts;
    var vp = $('view-portal');
    if (!vp || !vp.classList.contains('active')) return;
    /* 1. 恢复整体 3D 空间纵深感（背景视频 / 星空 / 核心球 / 右侧3D详情卡） */
    PAR.x += (PAR.tx - PAR.x) * 0.10;
    PAR.y += (PAR.ty - PAR.y) * 0.10;
    var st = $('portal-stage');
    if (st) {
      st.style.setProperty('--pfx', PAR.x.toFixed(3));
      st.style.setProperty('--pfy', PAR.y.toFixed(3));
    }
    if (!vp.classList.contains('fan-open') || !FAN_LIVE.length) return;
    /* 2. 每个节点拥有独立的 3D 景深系数 + 独立滞后弹性 + 独立呼吸波 + 近场微拨动 */
    var t = ts * 0.001;
    var mx = PFLOAT.mx, my = PFLOAT.my, hasMouse = PFLOAT.active;
    var anc = fanAnchor(S.fan);
    for (var i = 0; i < FAN_LIVE.length; i++) {
      var it = FAN_LIVE[i];
      if (!it.el || !it.el.isConnected) continue;
      var ox = PAR.x * 13 * it.depth + Math.sin(t * it.fx + it.px) * it.ampx;
      var oy = PAR.y * 9 * it.depth + Math.cos(t * it.fy + it.py) * it.ampy;
      if (hasMouse) {
        var vx = it.cx - mx, vy = it.cy - my;
        var dist = Math.sqrt(vx * vx + vy * vy);
        if (dist < 170 && dist > 1) {
          var k = (1 - dist / 170);
          k = k * k * 6.0;
          ox += (vx / dist) * k;
          oy += (vy / dist) * k;
        }
      }
      if (it.el.classList.contains('on')) ox += 5;
      it.dx += (ox - it.dx) * it.ease;
      it.dy += (oy - it.dy) * it.ease;
      it.el.style.transform = 'translate3d(' + it.dx.toFixed(2) + 'px, calc(-50% + ' + it.dy.toFixed(2) + 'px), 0)';
      var tx = it.bx + it.dx, ty = it.by + it.dy;
      var spanX = tx - anc.x;
      var c1x = anc.x + spanX * 0.42, c2x = anc.x + spanX * 0.68;
      var d = 'M' + anc.x.toFixed(1) + ',' + anc.y.toFixed(1) +
        ' C' + c1x.toFixed(1) + ',' + anc.y.toFixed(1) + ' ' + c2x.toFixed(1) + ',' + ty.toFixed(1) + ' ' + tx.toFixed(1) + ',' + ty.toFixed(1);
      it.path.setAttribute('d', d);
      it.flow.setAttribute('d', d);
    }
  }
  function bindParallax() {
    window.addEventListener('mousemove', function (e) {
      PFLOAT.mx = e.clientX;
      PFLOAT.my = e.clientY;
      PFLOAT.active = true;
      PAR.tx = CLAMP((e.clientX / window.innerWidth - 0.5) * 2, -1, 1);
      PAR.ty = CLAMP((e.clientY / window.innerHeight - 0.5) * 2, -1, 1);
    }, { passive: true });
    window.addEventListener('mouseleave', function () {
      PFLOAT.active = false;
      PAR.tx = 0; PAR.ty = 0;
    }, { passive: true });
    window.addEventListener('deviceorientation', function (e) {
      if (e.gamma == null && e.beta == null) return;
      PAR.tx = CLAMP((e.gamma || 0) / 32, -1, 1);
      PAR.ty = CLAMP(((e.beta || 35) - 35) / 32, -1, 1);
    }, { passive: true });
    if (!PFLOAT.raf) PFLOAT.raf = requestAnimationFrame(pfloatStep);
  }

  function openAlertsTab() {
    S.intelTab = 'alerts';
    enterConsole('main');
    renderIntel();
  }
  function handleAction(cmd) {
    var parts = String(cmd || '').split('|');
    var fn = parts[0];
    if (fn === 'enterConsole') enterConsole(parts[1], {});
    else if (fn === 'backToPortal') backToPortal();
    else if (fn === 'pickSym') pickSym(parts[1]);
    else if (fn === 'jumpFilter') jumpFilter(parts[1]);
    else if (fn === 'toggleBranch') toggleJellyBranch(parts[1]);
    else if (fn === 'pickBranch') pickBranch(parts[1]);
    else if (fn === 'closeBranch') closeJellyBranch();
    else if (fn === 'orbClick') { closeJellyBranch(); }
    else if (fn === 'fanSwitch') fanSwitch(parts[1]);
    else if (fn === 'fanPick') fanPick(parts[1]);
    else if (fn === 'fanEnter') fanEnter(parts[1]);
    else if (fn === 'enterConsoleBranch') { S.branch = null; renderJellyBranch(); enterConsole('main'); }
    else if (fn === 'openAlertsTab') openAlertsTab();
    else if (fn === 'toggleResolved') { S.showResolved = !S.showResolved; renderIntel(); }
    else if (fn === 'openCloseModal') openCloseModal();
    else if (fn === 'closeCloseModal') closeCloseModal();
    else if (fn === 'submitClose') submitClose();
  }

  /* ---------------- manual close (authenticated mailbox) ---------------- */
  function closeStatus(msg, cls) {
    var el = $('mc-status'); if (!el) return;
    el.textContent = msg || '';
    el.className = 'mc-status' + (cls ? ' ' + cls : '');
  }

  var MC_STATE_CN = {
    COMPLETED: '已核销',
    BLOCKED: '已拦截',
    UNKNOWN: '需复核',
    WAIT_HISTORY: '拉取历史单…',
    READ_HISTORY: '核对历史单…',
    WAIT_FILLS: '拉取成交明细…',
    READ_FILLS: '核对成交手续费…',
    WAIT_FLAT: '等待空仓确认…'
  };
  function renderMcReceipts(receipts) {
    var list = Array.isArray(receipts) ? receipts.slice(-5).reverse() : [];
    if (!list.length) return '';
    return '<div class="mc-receipts"><div class="mc-rcp-head">最近核销回执</div>' + list.map(function (r) {
      var st = String(r.status || 'UNKNOWN').toUpperCase();
      var cls = st === 'COMPLETED' ? 'ok' : (st === 'BLOCKED' || st === 'UNKNOWN' ? 'warn' : 'ice');
      var label = MC_STATE_CN[st] || st;
      var detail = r.reason ? (' · ' + r.reason) : '';
      return '<div class="mc-rcp-row"><span>#' + esc(String(r.trade_id || '—')) + '</span>' +
        '<b class="' + cls + '">' + esc(label + detail) + '</b></div>';
    }).join('') + '</div>';
  }
  function refreshCloseMailbox(preserveMessage) {
    var mask = $('mc-mask');
    if (!mask || mask.hidden) return Promise.resolve();
    return fetch('/api/manual-close-confirmation', { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j || j.status !== 'READY') {
          if (!preserveMessage) closeStatus('确认信箱未就绪：' + ((j && j.status) || 'UNAVAILABLE'), 'warn');
          return;
        }
        var allTrades = (j.trades || []).filter(function (t) { return !!t; });
        var readyTrades = allTrades.filter(function (t) { return t.csrf_token && !t.pending; });
        S.mcTrades = readyTrades;
        var rcpHtml = renderMcReceipts(j.receipts);
        if (!allTrades.length) {
          $('mc-list').innerHTML = rcpHtml;
          $('mc-confirm').disabled = true;
          if (!preserveMessage) closeStatus('原持仓账已全部结清，当前无可核销记录。', 'ok');
          return;
        }
        S.mcSelected = readyTrades[0] || null;
        var rowsHtml = allTrades.map(function (t) {
          var idx = readyTrades.indexOf(t);
          var selectable = idx >= 0;
          var checked = selectable && idx === 0;
          return '<label class="mc-row' + (checked ? ' active' : '') + (selectable ? '' : ' pending') + '"' +
            (selectable ? (' data-mc="' + idx + '"') : '') + '>' +
            '<input type="radio" name="mc-trade" value="' + idx + '"' + (checked ? ' checked' : '') + (selectable ? '' : ' disabled') + '>' +
            '<span class="mc-pair">' + esc(t.pair || '—') + '</span>' +
            '<span class="mc-side ' + (/short/i.test(t.direction || '') ? 'coral' : 'teal') + '">' + esc(String(t.direction || '').toUpperCase()) + '</span>' +
            '<span class="mc-qty">' + esc(qfmt(t.quantity)) + '</span>' +
            '<span class="mc-id">#' + esc(String(t.trade_id || '')) + (t.pending ? ' 核销中' : '') + '</span></label>';
        }).join('');
        $('mc-list').innerHTML = rowsHtml + rcpHtml;
        $('mc-list').querySelectorAll('[data-mc]').forEach(function (row) {
          row.addEventListener('click', function () {
            var idx = Number(row.dataset.mc);
            S.mcSelected = S.mcTrades[idx] || null;
            $('mc-list').querySelectorAll('[data-mc]').forEach(function (x) { x.classList.remove('active'); });
            row.classList.add('active');
            $('mc-confirm').disabled = !S.mcSelected;
          });
        });
        $('mc-confirm').disabled = !S.mcSelected;
        if (!preserveMessage) {
          if (S.mcSelected) {
            closeStatus('仅核销您已在交易所平掉的对应单品种仓位（不会向交易所下单，不影响其余在仓）。', 'ok');
          } else {
            closeStatus('存在正在核对中的请求，请等待当前单笔回执完成后继续。', 'warn');
          }
        }
      })
      .catch(function () { if (!preserveMessage) closeStatus('确认信箱读取失败，请稍后重试。', 'warn'); });
  }

  function openCloseModal() {
    var mask = $('mc-mask'); if (!mask) return;
    mask.hidden = false;
    S.mcSelected = null;
    $('mc-confirm').disabled = true;
    closeStatus('读取确认信箱…');
    $('mc-list').innerHTML = '';
    refreshCloseMailbox(false);
  }

  function closeCloseModal() {
    var mask = $('mc-mask'); if (mask) mask.hidden = true;
  }

  function submitClose() {
    var t = S.mcSelected;
    if (!t || S.mcBusy) return;
    S.mcBusy = true;
    $('mc-confirm').disabled = true;
    closeStatus('提交中…');
    fetch('/api/manual-close-confirmation', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-Atlas-CSRF': t.csrf_token },
      body: '{}'
    }).then(function (r) { return r.json().then(function (j) { return { code: r.status, body: j }; }); })
      .then(function (res) {
        var j = res.body || {};
        if (res.code === 202 && j.status === 'REQUESTED') {
          closeStatus('已提交 #' + String(j.request_id || '').slice(0, 8) + (j.duplicate ? '（重复请求已合并）' : '') + '，正在自动拉取宿主回执…', 'ok');
          setTimeout(function () { refreshCloseMailbox(true); loadStatus(); }, 2500);
          setTimeout(function () { refreshCloseMailbox(false); loadStatus(); }, 6500);
        } else if (res.code === 409) {
          closeStatus('状态已变化，未提交：' + (j.reason || 'REFRESH_AND_CHECK_RECEIPT'), 'warn');
          setTimeout(function () { refreshCloseMailbox(true); }, 800);
        } else if (res.code === 403) {
          closeStatus('认证或同源校验失败：' + (j.reason || 'FORBIDDEN'), 'warn');
        } else {
          closeStatus('未提交：' + (j.reason || j.status || res.code), 'warn');
        }
      })
      .catch(function () { closeStatus('提交失败，请刷新后重试。', 'warn'); })
      .then(function () {
        S.mcBusy = false;
        setTimeout(function () { loadStatus(); }, 1200);
      });
  }

  function bindEvents() {
    document.addEventListener('click', function (e) {
      if (S.branch) {
        var pv = $('view-portal');
        var inside = e.target.closest ? e.target.closest('.jelly-branch, .jelly-actor, .jelly-label, .portal-enter, .portal-top-brand, .orb-mesh-actor') : null;
        if (pv && pv.classList.contains('active') && !inside) closeJellyBranch();
      }
      var t = e.target.closest ? e.target.closest('[data-on]') : null;
      if (t) { handleAction(t.dataset.on); return; }
      var b = e.target.closest('[data-flt],[data-sbsort],[data-ns],[data-et],[data-tf],[data-idx],[data-sub]');
      if (b) {
        if (b.dataset.flt) { S.filter = b.dataset.flt; renderAll(); }
        else if (b.dataset.sbsort) { S.sbSort = b.dataset.sbsort; renderSidebar(); }
        else if (b.dataset.ns) { S.newsScope = b.dataset.ns; renderNews(); }
        else if (b.dataset.et) { S.intelTab = b.dataset.et; renderIntel(); }
        else if (b.dataset.tf) { S.tf = b.dataset.tf; S.kOffset = 0; S.hover = null; $$('.tf-btn[data-tf]').forEach(function (x) { x.classList.toggle('active', x.dataset.tf === S.tf); }); drawKline(); drawIdx(); }
        else if (b.dataset.idx) { S.bench = b.dataset.idx; renderIdx(); }
        else if (b.dataset.sub) setSub(b.dataset.sub);
      }
    });
    document.addEventListener('keydown', function (ev) {
      var tag = ev.target && ev.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      var k = ev.key;
      if (k === 'Escape') {
        if (S.fan || S.branch) { closeJellyBranch(); return; }
        var mm = $('mc-mask'); if (mm && !mm.hidden) { mm.hidden = true; return; }
        return;
      }
      if (k === 'm' || k === 'M') {
        var bm = $('btn-minimal-mode'); if (bm) bm.click();
        return;
      }
      var appOn = $('view-app') && $('view-app').classList.contains('active');
      if (!appOn) return;
      var tfMap = { '1': '5m', '2': '15m', '3': '1h', '4': '4h' };
      if (tfMap[k]) {
        S.tf = tfMap[k]; S.kOffset = 0; S.hover = null;
        $$('.tf-btn[data-tf]').forEach(function (x) { x.classList.toggle('active', x.dataset.tf === S.tf); });
        drawKline(); drawIdx();
        return;
      }
      if ((k === 'ArrowDown' || k === 'ArrowUp') && S.visibleSyms && S.visibleSyms.length) {
        ev.preventDefault();
        var curSym = S.selected ? S.selected.split('/')[0] : S.visibleSyms[0];
        var idx = S.visibleSyms.indexOf(curSym);
        var nxt = idx < 0 ? 0 : (idx + (k === 'ArrowDown' ? 1 : -1) + S.visibleSyms.length) % S.visibleSyms.length;
        pickSym(S.visibleSyms[nxt]);
        var activeEl = document.querySelector('#sb-list .sb-item.active');
        if (activeEl && activeEl.scrollIntoView) activeEl.scrollIntoView({ block: 'nearest' });
      }
    });
    $('btn-band').addEventListener('click', function () { S.showBand = !S.showBand; renderChartCard(); });
    $('btn-ema200').addEventListener('click', function () { S.showEma = !S.showEma; renderChartCard(); });
    var kc = $('kline-canvas');
    function chartGeom() {
      var r = kc.getBoundingClientRect();
      return { r: r, padL: 4, plotW: Math.max(40, r.width - 4 - 52) };
    }
    function chartBars() {
      var c = cur(); if (!c) return null;
      return { c: c, bars: frameBars(c.pair, S.tf) || frameBars(c.pair, '4h') };
    }
    function hoverAt(clientX) {
      var ctx = chartBars(); if (!ctx || !ctx.bars) return;
      var g = chartGeom(), kvw = klineView(ctx.bars);
      var frac = (clientX - g.r.left - g.padL) / g.plotW;
      var idx = CLAMP(Math.floor(frac * kvw.view.length), 0, kvw.view.length - 1);
      if (S.hover === idx) return;
      S.hover = idx;
      var bar = kvw.view[idx];
      $('ohlc-readout').textContent = bjTime(dateOf(bar.t)) + '  开 ' + fmt(bar.o, 2) + '  高 ' + fmt(bar.h, 2) +
        '  低 ' + fmt(bar.l, 2) + '  收 ' + fmt(bar.c, 2) + '  ·  ' + kvw.view.length + ' 根 / 偏移 ' + S.kOffset;
      drawKline();
    }
    var drag = null;
    kc.addEventListener('pointerdown', function (ev) {
      if (ev.button != null && ev.button !== 0) return;
      drag = { x: ev.clientX, off: S.kOffset };
      kc.classList.add('dragging');
      if (kc.setPointerCapture) { try { kc.setPointerCapture(ev.pointerId); } catch (e) {} }
    });
    kc.addEventListener('pointermove', function (ev) {
      if (!drag) { hoverAt(ev.clientX); return; }
      var ctx = chartBars(); if (!ctx || !ctx.bars) return;
      var g = chartGeom(), kvw = klineView(ctx.bars);
      var perPx = kvw.view.length / g.plotW;
      var deltaBars = Math.round((ev.clientX - drag.x) * perPx);
      S.kOffset = CLAMP(drag.off + deltaBars, 0, kvw.maxOff);
      S.hover = null;
      drawKline();
    });
    function endDrag() { drag = null; kc.classList.remove('dragging'); }
    kc.addEventListener('pointerup', endDrag);
    kc.addEventListener('pointercancel', endDrag);
    kc.addEventListener('pointerleave', function () {
      endDrag(); S.hover = null;
      $('ohlc-readout').textContent = '拖动平移 · 滚轮缩放 · 双击回到最新';
      drawKline();
    });
    kc.addEventListener('wheel', function (ev) {
      var ctx = chartBars(); if (!ctx || !ctx.bars) return;
      ev.preventDefault();
      var g = chartGeom(), kvw = klineView(ctx.bars);
      var frac = CLAMP((ev.clientX - g.r.left - g.padL) / g.plotW, 0, 1);
      var anchor = kvw.start + frac * kvw.view.length;
      var limit = Math.min(260, kvw.total);
      var nextZoom = CLAMP(Math.round(kvw.zoom * (ev.deltaY > 0 ? 1 / 1.12 : 1.12)), 24, limit);
      var newEnd = Math.round(anchor - frac * nextZoom + nextZoom);
      S.kZoom = nextZoom;
      S.kOffset = CLAMP(kvw.total - newEnd, 0, Math.max(0, kvw.total - nextZoom));
      S.hover = null;
      drawKline();
    }, { passive: false });
    kc.addEventListener('dblclick', function () {
      S.kZoom = 80; S.kOffset = 0; S.hover = null;
      $('ohlc-readout').textContent = '已回到最新 80 根 K 线';
      drawKline();
    });
    /* 纳指基准 K 线：与主图一致的手势（拖动平移 / 滚轮缩放 / 双击回到最新 75 根） */
    var ic = $('idx-canvas');
    if (ic) {
      var idrag = null;
      function idxGeom() {
        var r = ic.getBoundingClientRect();
        return { r: r, padL: 4, plotW: Math.max(40, r.width - 4 - 52) };
      }
      ic.addEventListener('pointerdown', function (ev) {
        if (ev.button != null && ev.button !== 0) return;
        idrag = { x: ev.clientX, off: S.idxOffset };
        ic.classList.add('dragging');
        if (ic.setPointerCapture) { try { ic.setPointerCapture(ev.pointerId); } catch (e) {} }
      });
      ic.addEventListener('pointermove', function (ev) {
        if (!idrag) return;
        var bars = idxSeries(); if (!bars) return;
        var g = idxGeom(), iv = idxView(bars);
        var perPx = iv.view.length / g.plotW;
        S.idxOffset = CLAMP(idrag.off + Math.round((ev.clientX - idrag.x) * perPx), 0, iv.maxOff);
        drawIdx();
      });
      function idxEndDrag() { idrag = null; ic.classList.remove('dragging'); }
      ic.addEventListener('pointerup', idxEndDrag);
      ic.addEventListener('pointercancel', idxEndDrag);
      ic.addEventListener('pointerleave', idxEndDrag);
      ic.addEventListener('wheel', function (ev) {
        var bars = idxSeries(); if (!bars) return;
        ev.preventDefault();
        var g = idxGeom(), iv = idxView(bars);
        var frac = CLAMP((ev.clientX - g.r.left - g.padL) / g.plotW, 0, 1);
        var anchor = iv.start + frac * iv.view.length;
        var limit = Math.min(260, iv.total);
        var nextZoom = CLAMP(Math.round(iv.zoom * (ev.deltaY > 0 ? 1 / 1.12 : 1.12)), 24, limit);
        var newEnd = Math.round(anchor - frac * nextZoom + nextZoom);
        S.idxZoom = nextZoom;
        S.idxOffset = CLAMP(iv.total - newEnd, 0, Math.max(0, iv.total - nextZoom));
        drawIdx();
      }, { passive: false });
      ic.addEventListener('dblclick', function () {
        S.idxZoom = 75; S.idxOffset = 0;
        $('idx-ohlc').textContent = '已回到最新 75 根基准 K 线';
        drawIdx();
      });
    }
    window.addEventListener('resize', function () { drawKline(); drawIdx(); drawHeartbeat(); });
    document.addEventListener('mousemove', function (e) {
      document.documentElement.style.setProperty('--mx', (e.clientX / window.innerWidth - 0.5).toFixed(3));
      document.documentElement.style.setProperty('--my', (e.clientY / window.innerHeight - 0.5).toFixed(3));
    });
    document.addEventListener('mousemove', function (e) {
      var tilt = e.target.closest ? e.target.closest('.tilt') : null;
      if (!tilt) return;
      var r = tilt.getBoundingClientRect();
      tilt.style.setProperty('--tx', ((e.clientX - r.left) / r.width - 0.5) * 7.6 + 'deg');
      tilt.style.setProperty('--ty', ((e.clientY - r.top) / r.height - 0.5) * -7.6 + 'deg');
    });
    document.addEventListener('mouseout', function (e) {
      var tilt = e.target.closest ? e.target.closest('.tilt') : null;
      if (tilt) { tilt.style.setProperty('--tx', '0deg'); tilt.style.setProperty('--ty', '0deg'); }
    });
  }

  /* ---------------- render orchestration ---------------- */
  function renderAll() {
    if (!S.status) return;
    buildModel();
    renderHeader();
    renderHeldBar();
    renderProxStrip();
    renderKPIs();
    renderSidebar();
    renderChartCard();
    renderRightPanel();
    renderRuntime();
    renderNews();
    renderIntel();
    renderSchedule();
    renderAnalyticsTier();
    applyBranding();
    renderVault();
    renderIdx();
    renderPortalLabels();
  }

  function redrawCharts() {
    drawEquityCurve(); drawPnlReviewBars();
    if (!S.status) return;
    renderChartCard();
    renderIdx();
    renderRuntime();
  }

  /* ---------------- loaders ---------------- */

  /* ---------------- V4.8.0 Market Regime, Strategy Hard Metrics, % Equity Curve & PnL Review ---------------- */

  /* ---------------- Commercial Edition: Dynamic Branding, Demo Mode & Legal Disclaimer ---------------- */
  S.branding = {
    brand_name: 'ATLAS TERMINAL',
    brand_badge: 'DEMO',
    subtitle: 'Multi-Asset Intelligence & Risk Terminal',
    demo_mode: true,
    allow_live_controls: false,
    footer_disclaimer: "This tool is for informational and data visualization purposes only. It does not constitute financial advice. All trades are executed by the user's own API. Trade at your own risk."
  };

  function applyBranding() {
    var b = S.branding || {};
    if (b.page_title) document.title = b.page_title;
    if ($('brand-name') && b.brand_name) $('brand-name').textContent = b.brand_name;
    if ($('brand-badge') && b.brand_badge) $('brand-badge').textContent = b.brand_badge;
    if ($('legal-disclaimer-text') && b.footer_disclaimer) $('legal-disclaimer-text').textContent = b.footer_disclaimer;
    if ($('ack-body') && b.footer_disclaimer) $('ack-body').textContent = b.footer_disclaimer;
    if (b.demo_mode && $('kpi-acct-val')) {
      $('kpi-acct-val').textContent = 'DEMO ACCOUNT';
      if ($('kpi-acct-badge')) $('kpi-acct-badge').textContent = '演示模式';
    }
    if (b.demo_mode && $('live-clock-sub')) {
      $('live-clock-sub').textContent = 'SELF-HOSTED · DEMO · ' + positions().length + ' 模拟持仓';
    }
    if (!b.allow_live_controls && $('btn-close-pos')) {
      $('btn-close-pos').hidden = true;
      $('btn-close-pos').disabled = true;
    }
  }


  /* ---------------- Phase 2: License, Risk Controls & Encrypted API Vault ---------------- */
  S.license = null;
  S.vault = null;
  S.risk = null;
  S.demoBalanceMask = true;

  function apiPost(url, payload) {
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {})
    }).then(function (r) {
      return r.json().then(function (j) {
        if (!r.ok) throw new Error((j && j.error) || ('HTTP ' + r.status));
        return j;
      });
    });
  }

  function renderLicense() {
    var l = S.license; if (!l) return;
    if ($('lic-tier-badge')) {
      $('lic-tier-badge').textContent = l.tier || 'DEMO';
      $('lic-tier-badge').className = 'badge ' + (l.activated ? 'teal' : 'gold');
    }
    if ($('brand-badge') && l.tier) $('brand-badge').textContent = l.tier;
    if ($('lic-machine-id')) $('lic-machine-id').textContent = l.machine_id || '—';
    if ($('lic-status-txt')) {
      $('lic-status-txt').textContent = l.activated
        ? ('已激活 ' + (l.license_mask || '') + ' · 离线宽限 ' + l.grace_days_left + ' 天')
        : '未激活（免费 DEMO 模式）';
    }
    if ($('lic-msg')) $('lic-msg').textContent = l.message || '';
  }

  function renderVault() {
    var v = S.vault && S.vault.services; if (!v) return;
    ['binance', 'ai', 'news', 'notify'].forEach(function (svc) {
      var s = v[svc] || {};
      var b = $('vb-st-' + svc), m = $('vb-msg-' + svc);
      if (b) {
        b.textContent = s.status === 'connected' ? '正常运行' : (s.configured ? '已加密保存' : '未配置');
        b.className = 'badge ' + (s.status === 'connected' ? 'teal' : (s.configured ? 'gold' : ''));
      }
      if (m) {
        var tail = (s.fields && (s.fields.api_key || s.fields.tg_bot_token || s.fields.endpoint)) || '';
        m.textContent = (s.message || '未配置') + (tail ? (' · ' + tail) : '');
      }
    });
    var bin = v.binance || {};
    if ($('kpi-acct-val')) {
      if (bin.status === 'connected' && isNum(nv(bin.balance_usdt)) && !S.demoBalanceMask) {
        $('kpi-acct-val').textContent = '$' + fmt(bin.balance_usdt, 2) + ' USDT';
        if ($('kpi-acct-badge')) $('kpi-acct-badge').textContent = 'API 已连通';
      } else {
        $('kpi-acct-val').textContent = 'DEMO ACCOUNT';
        if ($('kpi-acct-badge')) $('kpi-acct-badge').textContent = bin.status === 'connected' ? '已连通 · 隐私遮罩' : '演示模式';
      }
    }
  }

  function renderRiskForm() {
    var r = S.risk; if (!r) return;
    if ($('rf-max-loss')) $('rf-max-loss').value = r.max_loss_per_trade_pct;
    if ($('rf-max-lev')) $('rf-max-lev').value = r.max_total_leverage;
    if ($('rf-max-pos')) $('rf-max-pos').value = r.max_open_positions;
    if ($('rf-max-sec')) $('rf-max-sec').value = r.max_sector_positions;
    if ($('rf-fomc-h')) $('rf-fomc-h').value = r.fomc_blackout_hours;
    if ($('rf-news-veto')) $('rf-news-veto').checked = !!r.news_veto_enabled;
    if ($('rf-fomc-on')) $('rf-fomc-on').checked = !!r.fomc_blackout_enabled;
    if ($('rf-earn-on')) $('rf-earn-on').checked = !!r.earnings_guard_enabled;
    if ($('rf-demo-mask')) $('rf-demo-mask').checked = !!S.demoBalanceMask;
  }

  function loadSettingsSuite() {
    api('/api/license/status', 8000).then(function (j) { S.license = j; renderLicense(); }).catch(function () {});
    api('/api/settings/vault', 8000).then(function (j) { S.vault = j; renderVault(); }).catch(function () {});
    api('/api/settings/risk', 8000).then(function (j) { S.risk = j; renderRiskForm(); }).catch(function () {});
  }

  function bindSettingsActions() {
    var actBtn = $('btn-lic-activate'), deactBtn = $('btn-lic-deactivate');
    if (actBtn) actBtn.addEventListener('click', function () {
      var k = ($('lic-key-input') && $('lic-key-input').value) || '';
      if ($('lic-msg')) $('lic-msg').textContent = '正在校验机器码与授权…';
      apiPost('/api/license/activate', { license_key: k }).then(function (j) {
        S.license = j; renderLicense();
        if ($('lic-key-input')) $('lic-key-input').value = '';
      }).catch(function (e) { if ($('lic-msg')) $('lic-msg').textContent = '激活失败：' + e.message; });
    });
    if (deactBtn) deactBtn.addEventListener('click', function () {
      var k = ($('lic-key-input') && $('lic-key-input').value) || '';
      apiPost('/api/license/deactivate', { license_key: k }).then(function (j) {
        S.license = j; renderLicense();
      }).catch(function (e) { if ($('lic-msg')) $('lic-msg').textContent = '解绑失败：' + e.message; });
    });

    var riskBtn = $('btn-risk-save');
    if (riskBtn) riskBtn.addEventListener('click', function () {
      S.demoBalanceMask = !!($('rf-demo-mask') && $('rf-demo-mask').checked);
      var body = {
        max_loss_per_trade_pct: Number($('rf-max-loss').value),
        max_total_leverage: Number($('rf-max-lev').value),
        max_open_positions: Number($('rf-max-pos').value),
        max_sector_positions: Number($('rf-max-sec').value),
        fomc_blackout_hours: Number($('rf-fomc-h').value),
        news_veto_enabled: !!$('rf-news-veto').checked,
        fomc_blackout_enabled: !!$('rf-fomc-on').checked,
        earnings_guard_enabled: !!$('rf-earn-on').checked
      };
      apiPost('/api/settings/risk', body).then(function (j) {
        S.risk = j; renderRiskForm(); renderVault();
        if ($('risk-msg')) $('risk-msg').textContent = '风控参数已保存并实时生效';
      }).catch(function (e) { if ($('risk-msg')) $('risk-msg').textContent = '保存失败：' + e.message; });
    });
    if ($('rf-demo-mask')) $('rf-demo-mask').addEventListener('change', function () {
      S.demoBalanceMask = !!$('rf-demo-mask').checked;
      renderVault();
    });

    $$('[data-vsave]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var svc = btn.dataset.vsave, payload = {};
        if (svc === 'binance') payload = { api_key: $('v-binance-key').value, api_secret: $('v-binance-secret').value };
        else if (svc === 'ai') payload = { base_url: $('v-ai-url').value, api_key: $('v-ai-key').value };
        else if (svc === 'news') payload = { endpoint: $('v-news-ep').value, api_key: $('v-news-key').value };
        else if (svc === 'notify') payload = { tg_bot_token: $('v-notify-tg').value, smtp_host: $('v-notify-smtp').value };
        apiPost('/api/settings/vault', { service: svc, payload: payload }).then(function (j) {
          S.vault = j; renderVault();
          ['v-binance-key','v-binance-secret','v-ai-key','v-news-key','v-notify-tg'].forEach(function (id) { if ($(id)) $(id).value = ''; });
        }).catch(function (e) { if ($('vb-msg-' + svc)) $('vb-msg-' + svc).textContent = '保存失败：' + e.message; });
      });
    });
    $$('[data-vtest]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var svc = btn.dataset.vtest;
        if ($('vb-msg-' + svc)) $('vb-msg-' + svc).textContent = '正在探针检测连通性…';
        apiPost('/api/settings/vault/test', { service: svc }).then(function (j) {
          S.vault = j; renderVault();
        }).catch(function (e) { if ($('vb-msg-' + svc)) $('vb-msg-' + svc).textContent = '检测失败：' + e.message; });
      });
    });
  }

  function loadBranding() {
    return api('/api/branding', 8000).then(function (j) {
      if (j && j.schema === 'atlas_terminal_branding_v1') {
        S.branding = j;
        applyBranding();
      }
    }).catch(function () { applyBranding(); });
  }

  function initComplianceModal() {
    var mask = $('ack-mask'), cb = $('ack-checkbox'), btn = $('ack-confirm');
    if (!mask || !cb || !btn) return;
    try {
      if (location.search.indexOf('shot=1') >= 0) return;
      if (localStorage.getItem('atlas_terminal_disclaimer_ack_v1') === '1') return;
    } catch (e) {}
    mask.hidden = false;
    cb.addEventListener('change', function () { btn.disabled = !cb.checked; });
    btn.addEventListener('click', function () {
      if (!cb.checked) return;
      try { localStorage.setItem('atlas_terminal_disclaimer_ack_v1', '1'); } catch (e) {}
      mask.hidden = true;
    });
  }

  S.analytics = null;
  S.pnlFilter = 'all';

  function loadAnalytics() {
    return api('/api/analytics', 15000).then(function (j) {
      if (j && j.schema === 'atlas_console_analytics_v1') {
        S.analytics = j;
        renderHeldBar();
        renderRightPanel();
        renderAnalyticsTier();
      }
    }).catch(function () {});
  }

  function renderMarketRegime() {
    var badge = $('regime-mode-badge'), txt = $('regime-summary-text'), chips = $('regime-entangled-chips');
    if (!badge || !txt || !chips) return;
    var list = S.contracts || [];
    if (!list.length) return;
    var entangled = [];
    var filtered = 0;
    list.forEach(function (c) {
      var nearEma = isNum(c.price) && isNum(c.ema200) && c.ema200 > 0 && Math.abs(c.price - c.ema200) / c.ema200 <= 0.025;
      if (nearEma || c.stage === ST.B || c.stage === ST.C) {
        entangled.push({ sym: c.sym, near: nearEma, stage: c.stage });
      }
      if (c.stage === ST.B || c.stage === ST.C) filtered += 1;
    });
    var trailBlocked = ((engine().recent_decision_trail && engine().recent_decision_trail.rows) || []).filter(function (r) {
      return r && /BLOCK|ABORT|SKIP|COOL|REJECT|VETO/i.test(String(r.state || '') + ' ' + String(r.reason || ''));
    }).length;
    var totalFiltered = filtered + trailBlocked;
    var sleepMode = entangled.length >= Math.ceil(list.length * 0.45);
    badge.className = 'regime-badge' + (sleepMode ? ' sleep' : '');
    badge.textContent = sleepMode ? '休眠保护模式 · 横盘缩量震荡' : '趋势捕捉模式 · 方向分化';
    txt.textContent = '当前 ' + list.length + ' 个标的中 ' + entangled.length + ' 个处于 4h EMA200 纠缠/冷却震荡区，系统' +
      (sleepMode ? '已进入休眠保护模式' : '保持顺势筛选') + '，已为你过滤掉 ' + totalFiltered + ' 次无效/逆势突破。';
    chips.innerHTML = entangled.slice(0, 14).map(function (e) {
      return '<button type="button" class="regime-chip" data-on="pickSym|' + esc(e.sym) + '">' + esc(e.sym) + (e.near ? ' · 贴EMA200' : '') + '</button>';
    }).join('') + (entangled.length > 14 ? '<span class="regime-chip">+' + (entangled.length - 14) + ' 项</span>' : '');
  }

  function renderAnalyticsTier() {
    renderMarketRegime();
    var an = S.analytics;
    if (!an || !an.metrics) return;
    var m = an.metrics;
    var setKpi = function (id, val, cls) {
      var el = $(id); if (!el) return;
      el.textContent = val;
      el.className = cls || '';
    };
    setKpi('sk-cum', (m.cum_return_pct >= 0 ? '+' : '') + Number(m.cum_return_pct).toFixed(2) + '%', m.cum_return_pct >= 0 ? 'up' : 'dn');
    setKpi('sk-dd', Number(m.max_drawdown_pct).toFixed(2) + '%', 'dn');
    setKpi('sk-wr', Number(m.win_rate_pct).toFixed(1) + '%', m.win_rate_pct >= 45 ? 'up' : 'gold');
    setKpi('sk-rr', Number(m.payoff_ratio).toFixed(2) + ' : 1', m.payoff_ratio >= 1.5 ? 'up' : 'gold');
    setKpi('sk-fee', Number(m.fee_cost_pct).toFixed(2) + '%', 'gold');
    setKpi('sk-exp', m.trend_captured_count + ' 捕获 / ' + m.trial_cost_count + ' 试错', 'up');
    if ($('sk-wr-sub')) $('sk-wr-sub').textContent = '共复盘 ' + m.total_closed + ' 笔已平仓';
    if ($('sk-pf-sub')) $('sk-pf-sub').textContent = '盈利因子 PF ' + Number(m.profit_factor).toFixed(2);
    if ($('strat-summary-badge')) $('strat-summary-badge').textContent = '已平仓 ' + m.total_closed + ' 笔 · 捕获 ' + m.trend_captured_count + ' 波段 · 止损/试错 ' + m.trial_cost_count + ' 次';
    drawEquityCurve();
    drawPnlReviewBars();
    renderPnlReviewList();
  }

  function drawEquityCurve() {
    var cv = $('equity-curve-canvas'), empty = $('eq-empty');
    if (!cv) return;
    var pts = (S.analytics && S.analytics.equity_curve) || [];
    var closedRev = ((S.analytics && S.analytics.closed_trades) || []).slice().reverse();
    if (pts.length < 2) { if (empty) empty.hidden = false; return; }
    if (empty) empty.hidden = true;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = cv.clientWidth || 540, h = cv.clientHeight || 228;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    var ctx = cv.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    var padL = 44, padR = 12, padT = 12, padB = 18;
    var splitY = Math.round(h * 0.64);
    var eqH = splitY - padT - 6;
    var barTop = splitY + 8;
    var barH = h - padB - barTop;
    var pw = w - padL - padR;

    var vals = pts.map(function (p) { return Number(p.pct) || 0; });
    var minV = Math.min(0, Math.min.apply(null, vals)), maxV = Math.max(0, Math.max.apply(null, vals));
    var span = Math.max(2, maxV - minV);
    minV -= span * 0.14; maxV += span * 0.14;
    var xAt = function (i) { return padL + (i / Math.max(1, pts.length - 1)) * pw; };
    var yAt = function (v) { return padT + (1 - (v - minV) / (maxV - minV)) * eqH; };

    /* Subtle horizontal grid + Y ticks for top equity pane */
    ctx.font = '10px ui-monospace, SFMono-Regular, monospace';
    [maxV, (maxV + minV) / 2, 0, minV].forEach(function (tv, idx) {
      var gy = yAt(tv);
      ctx.strokeStyle = tv === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.06)';
      ctx.setLineDash(tv === 0 ? [4, 4] : []);
      ctx.beginPath(); ctx.moveTo(padL, gy); ctx.lineTo(w - padR, gy); ctx.stroke();
      ctx.setLineDash([]);
      if (idx !== 1) {
        ctx.fillStyle = tv === 0 ? 'rgba(255,255,255,0.75)' : 'rgba(255,255,255,0.48)';
        ctx.fillText((tv >= 0 ? '+' : '') + tv.toFixed(1) + '%', 3, gy + 3);
      }
    });

    /* Area gradient fill under curve */
    var lastVal = vals[vals.length - 1];
    var strokeCol = lastVal >= 0 ? '#7ce0c3' : '#ff8484';
    var y0 = yAt(0);
    var grad = ctx.createLinearGradient(0, padT, 0, splitY);
    grad.addColorStop(0, lastVal >= 0 ? 'rgba(124,224,195,0.32)' : 'rgba(255,132,132,0.30)');
    grad.addColorStop(1, 'rgba(124,224,195,0.01)');
    ctx.beginPath();
    ctx.moveTo(xAt(0), y0);
    pts.forEach(function (p, i) { ctx.lineTo(xAt(i), yAt(Number(p.pct) || 0)); });
    ctx.lineTo(xAt(pts.length - 1), y0);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    /* Main equity % line + trade nodes */
    ctx.beginPath();
    pts.forEach(function (p, i) {
      var x = xAt(i), y = yAt(Number(p.pct) || 0);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = 2;
    ctx.stroke();

    /* Peak & current callout dots */
    var peakIdx = 0;
    vals.forEach(function (v, i) { if (v > vals[peakIdx]) peakIdx = i; });
    [[peakIdx, '#f6c872', '峰 '], [pts.length - 1, strokeCol, '现 ']].forEach(function (item) {
      var idx = item[0], col = item[1], pre = item[2];
      var px = xAt(idx), py = yAt(vals[idx]);
      ctx.beginPath(); ctx.arc(px, py, 3.2, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill();
      ctx.fillStyle = col;
      var lbl = pre + (vals[idx] >= 0 ? '+' : '') + vals[idx].toFixed(1) + '%';
      ctx.fillText(lbl, Math.min(w - padR - 54, Math.max(padL + 4, px - 18)), Math.max(padT + 10, py - 7));
    });

    /* Divider line between Equity Curve & Synchronized Per-Trade PnL % Histogram */
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath(); ctx.moveTo(padL, splitY); ctx.lineTo(w - padR, splitY); ctx.stroke();

    /* Bottom Pane: Per-trade % PnL bars synchronized along same X axis */
    if (closedRev.length) {
      var bVals = closedRev.map(function (r) { return Number(r.acct_pct) || 0; });
      var maxAbs = Math.max(1.5, Math.max.apply(null, bVals.map(Math.abs)));
      var midY = barTop + barH / 2;
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.beginPath(); ctx.moveTo(padL, midY); ctx.lineTo(w - padR, midY); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.fillText('单笔%', 4, midY + 3);
      var slotW = pw / Math.max(1, closedRev.length);
      var bw = Math.max(3, Math.min(18, slotW * 0.68));
      closedRev.forEach(function (r, i) {
        var v = Number(r.acct_pct) || 0;
        var cx = padL + (i + 0.5) * slotW;
        var bh = Math.max(2, (Math.abs(v) / maxAbs) * (barH / 2 - 3));
        var by = v >= 0 ? midY - bh : midY;
        ctx.fillStyle = r.expectation_tag === 'TREND_CAPTURED' ? '#7ce0c3' : (v > 0 ? '#7ab8ff' : '#ff8484');
        ctx.fillRect(cx - bw / 2, by, bw, bh);
      });
    }

    if ($('eq-curve-badge')) {
      $('eq-curve-badge').textContent = '累计 ' + (lastVal >= 0 ? '+' : '') + lastVal.toFixed(2) + '% · 仅比例';
    }
  }

  function filteredClosedTrades() {
    var rows = (S.analytics && S.analytics.closed_trades) || [];
    if (S.pnlFilter === 'all') return rows;
    return rows.filter(function (r) { return r.expectation_tag === S.pnlFilter; });
  }

  function drawPnlReviewBars() {
    var cv = $('pnl-review-canvas'), empty = $('pnl-empty');
    if (!cv) return;
    var rows = filteredClosedTrades().slice(0, 36).reverse();
    if (!rows.length) { if (empty) empty.hidden = false; return; }
    if (empty) empty.hidden = true;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = cv.clientWidth || 460, h = cv.clientHeight || 126;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    var ctx = cv.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);
    var vals = rows.map(function (r) { return Number(r.acct_pct) || 0; });
    var maxAbs = Math.max(1.5, Math.max.apply(null, vals.map(Math.abs)));
    var padL = 38, padR = 10, padT = 10, padB = 14;
    var pw = w - padL - padR, ph = h - padT - padB;
    var midY = padT + ph / 2;
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.beginPath(); ctx.moveTo(padL, midY); ctx.lineTo(w - padR, midY); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.font = '10px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText('+' + maxAbs.toFixed(1) + '%', 2, padT + 8);
    ctx.fillText('0%', 14, midY + 3);
    ctx.fillText('-' + maxAbs.toFixed(1) + '%', 2, h - padB);
    var bw = Math.max(3, (pw / rows.length) - 3);
    rows.forEach(function (r, i) {
      var v = Number(r.acct_pct) || 0;
      var x = padL + i * (pw / rows.length) + 1.5;
      var bh = Math.max(2, (Math.abs(v) / maxAbs) * (ph / 2 - 4));
      var y = v >= 0 ? midY - bh : midY;
      ctx.fillStyle = r.expectation_tag === 'TREND_CAPTURED' ? '#7ce0c3' : (v > 0 ? '#7ab8ff' : '#ff8484');
      ctx.fillRect(x, y, bw, bh);
    });
  }

  function renderPnlReviewList() {
    var box = $('pnl-review-list');
    if (!box) return;
    var rows = filteredClosedTrades();
    if (!rows.length) { box.innerHTML = '<div class="intel-empty">当前筛选下暂无平仓复盘记录</div>'; return; }
    box.innerHTML = rows.slice(0, 40).map(function (r) {
      var tagCls = r.expectation_tag === 'TREND_CAPTURED' ? 'trend' : (r.expectation_tag === 'SMALL_WIN' ? 'small' : 'trial');
      var pctCls = r.acct_pct >= 0 ? 'up' : 'dn';
      var pctTxt = (r.acct_pct >= 0 ? '+' : '') + Number(r.acct_pct).toFixed(2) + '%';
      var moveTxt = '标的 ' + (r.price_pct >= 0 ? '+' : '') + Number(r.price_pct).toFixed(2) + '%';
      var dt = bjTime(dateOf(r.close_date || r.open_date));
      var newsHtml = r.news_hint ? '<div class="pr-news">新闻催化：' + esc(r.news_hint) + '</div>' : '';
      return '<div class="pr-row">' +
        '<div class="pr-top"><div class="pr-left"><b>#' + esc(String(r.id)) + ' ' + esc(r.sym) + '</b>' +
        '<span class="hr-side ' + (r.side === 'SHORT' ? 'short' : 'long') + '">' + (r.side === 'SHORT' ? '空' : '多') + '</span>' +
        '<span class="pr-tag ' + tagCls + '">' + esc(r.expectation_label) + '</span></div>' +
        '<span class="pr-pct ' + pctCls + '">' + esc(pctTxt) + '</span></div>' +
        '<div class="pr-meta"><span>' + esc(dt) + ' · ' + esc(r.exit_label) + (r.hold_hours != null ? ' · 持仓 ' + r.hold_hours + 'h' : '') + '</span><span>' + esc(moveTxt) + '</span></div>' +
        newsHtml + '</div>';
    }).join('');
  }

  function loadStatus(attempt) {
    attempt = attempt || 1;
    return api('/api/status?view=overview', 30000).then(function (j) {
      if (!j || !j.schema) throw new Error('snapshot warming up');
      S.status = j; S.loadedAt = Date.now();
      S.errors = [];
      renderAll();
      if (!startWallpapers.done) startWallpapers();
    }).catch(function (err) {
      S.errors.push('status: ' + err.message);
      if (!S.status) $('top-health-txt').textContent = attempt < 12 ? '快照预热中 · 正在重试' : '实时数据读取失败';
      /* 服务刚重启时 /api/status 会先返回 503，进行快速退避重试，而不是等 60s 轮询 */
      if (attempt < 12 && /50\d|warming|HTTP 5/i.test(String(err && err.message) + ' HTTP ' + '')) {
        return delay(1200).then(function () { return loadStatus(attempt + 1); });
      }
      if (attempt < 12 && /HTTP 503|warming|HTTP 502|HTTP 504/.test(String(err && err.message))) {
        return delay(1200).then(function () { return loadStatus(attempt + 1); });
      }
    });
  }
  function loadNews(attempt) {
    attempt = attempt || 1;
    return api('/api/news-workbench?limit=40', 30000).then(function (j) {
      if (!j || !j.schema) throw new Error('news warming up');
      S.news = j; renderAll();
    }).catch(function (err) {
      /* 服务重启后的 503/超时不要写死空集，退避重试，避免首屏新闻与日程整块空白 */
      if (attempt < 4) return delay(1500 * attempt).then(function () { return loadNews(attempt + 1); });
      if (!S.news) { S.news = { events: [], calendar: [] }; renderAll(); }
      S.errors.push('news: ' + (err && err.message));
    });
  }
  function boot() {
    bindEvents();
    bindParallax();
    bindPortalParallax();
    desyncJellies();
    window.ATLAS_V4 = {
      state: function () { return { zoom: S.kZoom, offset: S.kOffset, idxZoom: S.idxZoom, idxOffset: S.idxOffset, statusAt: S.loadedAt, sub: S.sub, selected: S.selected, title: ($('c-title') || {}).textContent, wsPairs: Object.keys(S.ws) }; },
      backToPortal: function () { backToPortal(); },
      enterConsole: function (sub) { enterConsole(sub || 'main'); },
      pickSym: function (sym) { pickSym(sym); }
    };
    /* 壁纸视频会在 350KB/s 链路上持续抢占带宽：首屏接口一落盘就启动（loadStatus 成功回调），不再人为延迟 */
    setTimeout(startWallpapers, 4000); /* 兜底：接口连续失败时也不至于永远停在封面 */
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    /* V4.6.3：先定义 portalVisible 再起 RAF —— 旧顺序下首帧读取未定义函数会抛 TypeError，水母永不落位 */
    function portalVisible() {
      var pv = $('view-portal');
      return !!(pv && pv.classList.contains('active'));
    }
    S.portalVisible = portalVisible;
    sizeJellies();
    /* 无论 reduced-motion 与否都同步落位一次，引导页开局即 5 只水母在场 */
    portalTick(Date.now() / 1000);
    var lastTick = 0;
    var portalFrame = function (now) {
      S.portalRAF = requestAnimationFrame(portalFrame);
      if (!portalVisible()) { lastTick = 0; return; }
      if (now - lastTick < 40) return;
      lastTick = now;
      portalTick(now / 1000);
    };
    S.portalRAF = requestAnimationFrame(portalFrame);
    window.addEventListener('resize', function () { sizeJellies(); renderHeader(); if (S.branch) renderJellyBranch(); });
    loadBranding();
    initComplianceModal();
    bindSettingsActions();
    loadSettingsSuite();
    loadCommissionCoverage();
    loadAnalytics();
    var pfTabs = $('pnl-filter-tabs');
    if (pfTabs) pfTabs.addEventListener('click', function (ev) {
      var b = ev.target && ev.target.closest && ev.target.closest('.mini-tab[data-pf]');
      if (!b) return;
      S.pnlFilter = b.dataset.pf || 'all';
      $$('#pnl-filter-tabs .mini-tab').forEach(function (x) { x.classList.toggle('active', x === b); });
      drawPnlReviewBars();
      renderPnlReviewList();
    });
    Promise.all([loadStatus(), loadNews()]).then(function () {
      if (!S.status) return;
      var bp = BENCH[S.bench];
      var jobs = [];
      if (S.selected && !S.ws[S.selected]) jobs.push(loadWorkspace(S.selected));
      if (bp && !S.ws[bp.pair]) jobs.push(loadWorkspace(bp.pair, true));
      if (jobs.length) {
        Promise.all(jobs).then(function () { renderAll(); }).catch(function () {});
      }
    });
    setInterval(function () { loadStatus(); }, 60000);
    setInterval(loadCommissionCoverage, 60000);
    setInterval(loadAnalytics, 60000);
    setInterval(function () { loadNews(); }, 300000);
    setInterval(function () { renderHeader(); }, 4000);
    [320, 1400, 3200].forEach(function (ms) {
      setTimeout(function () { renderAll(); }, ms);
    });
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () { renderAll(); });
    }
    if (window.ResizeObserver) {
      var shell = document.querySelector('.app-shell');
      if (shell) new ResizeObserver(function () { redrawCharts(); }).observe(shell);
    }
    var consoleHash = /^#console$/;
    if (consoleHash.test(location.hash)) enterConsole('main');
    window.addEventListener('hashchange', function () {
      if (consoleHash.test(location.hash)) enterConsole('main');
      else if (location.hash === '') backToPortal();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
