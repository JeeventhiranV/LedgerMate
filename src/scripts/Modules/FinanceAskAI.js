/**
 * LedgerMate – FinanceAskAI.js
 * ─────────────────────────────────────────────────────────────────────────────
 * 100% On-Device Deterministic Financial Copilot ("Ask LedgerMate").
 * Parses plain-English spend, comparison, best-card, due-bill, & cashflow
 * queries locally over IndexedDB state—zero data sent to external servers.
 * Exposes: window.LM_FinanceAskAI (and CommonJS module.exports)
 * ─────────────────────────────────────────────────────────────────────────────
 */
(function () {
  'use strict';

  var MONTH_NAMES = {
    jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2,
    apr: 3, april: 3, may: 4, jun: 5, june: 5, jul: 6, july: 6,
    aug: 7, august: 7, sep: 8, sept: 8, september: 8, oct: 9, october: 9,
    nov: 10, november: 10, dec: 11, december: 11
  };

  var CATEGORY_SYNONYMS = {
    dining: 'food', restaurant: 'food', restaurants: 'food', swiggy: 'food', zomato: 'food',
    groceries: 'grocer', grocery: 'grocer', blinkit: 'grocer', zepto: 'grocer', bigbasket: 'grocer',
    flight: 'travel', flights: 'travel', hotel: 'travel', uber: 'transport', ola: 'transport', fuel: 'fuel',
    bills: 'utilit', electricity: 'utilit', recharge: 'recharge', shopping: 'shop', amazon: 'shop', flipkart: 'shop',
    ott: 'subscrip', netflix: 'subscrip', spotify: 'subscrip', health: 'medical', pharmacy: 'medical'
  };

  function _fmtINR(n) {
    var num = Math.round((Number(n) || 0) * 100) / 100;
    return '₹' + num.toLocaleString('en-IN', { maximumFractionDigits: 0 });
  }

  function _toLocalYMD(dt) {
    var y = dt.getFullYear();
    var m = String(dt.getMonth() + 1).padStart(2, '0');
    var d = String(dt.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + d;
  }

  function _monthBounds(monthIdx, refDate) {
    var base = refDate ? new Date(refDate) : new Date();
    var year = base.getFullYear();
    if (monthIdx > base.getMonth() + 2) year -= 1; // likely previous year (e.g., Dec while in Feb)
    var start = new Date(year, monthIdx, 1);
    var end = new Date(year, monthIdx + 1, 0);
    return {
      start: _toLocalYMD(start),
      end: _toLocalYMD(end),
      label: start.toLocaleString('en-US', { month: 'short', year: 'numeric' })
    };
  }

  function _parseDateWindow(ql, nowDate) {
    var now = nowDate ? new Date(nowDate) : new Date();
    if (/\btoday\b/.test(ql)) {
      var d = _toLocalYMD(now);
      return { start: d, end: d, label: 'Today' };
    }
    var lastDays = ql.match(/\blast\s+(\d{1,3})\s+days?\b/);
    if (lastDays) {
      var days = Math.min(365, Math.max(1, parseInt(lastDays[1], 10)));
      var s = new Date(now.getTime() - days * 86400000);
      return { start: _toLocalYMD(s), end: _toLocalYMD(now), label: 'Last ' + days + ' days' };
    }
    var lastMonths = ql.match(/\blast\s+(\d{1,2})\s+months?\b/);
    if (lastMonths) {
      var mos = Math.min(36, Math.max(1, parseInt(lastMonths[1], 10)));
      var sm = new Date(now.getFullYear(), now.getMonth() - (mos - 1), 1);
      return { start: _toLocalYMD(sm), end: _toLocalYMD(now), label: 'Last ' + mos + ' month(s)' };
    }
    if (/\blast month\b/.test(ql)) {
      var lmStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      var lmEnd = new Date(now.getFullYear(), now.getMonth(), 0);
      return { start: _toLocalYMD(lmStart), end: _toLocalYMD(lmEnd), label: 'Last month' };
    }
    if (/\bthis month\b/.test(ql)) {
      var tmStart = new Date(now.getFullYear(), now.getMonth(), 1);
      return { start: _toLocalYMD(tmStart), end: _toLocalYMD(now), label: 'This month' };
    }
    if (/\bthis year\b|\bytd\b/.test(ql)) {
      var tyStart = new Date(now.getFullYear(), 0, 1);
      return { start: _toLocalYMD(tyStart), end: _toLocalYMD(now), label: String(now.getFullYear()) };
    }
    return { start: '0000-01-01', end: '9999-12-31', label: 'All recorded history' };
  }

  function _extractTopicTerm(ql) {
    var m = ql.match(/\b(?:on|at|for|from|in)\s+([a-z0-9 &._-]{2,32}?)(?:\s+(?:last|this|today|ytd|between|vs|in|\d+\s+months?|\d+\s+days?)|\?|$)/i);
    if (m && m[1]) {
      var candidate = m[1].trim().toLowerCase();
      if (!/^(my|the|a|an|all|months?|days?|year|today|me|i|best|card|cards)$/.test(candidate)) {
        return candidate;
      }
    }
    // Check known category/merchant words anywhere in query
    var tokens = ql.replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/);
    for (var i = 0; i < tokens.length; i++) {
      var t = tokens[i];
      if (CATEGORY_SYNONYMS[t]) return t;
    }
    return '';
  }

  function _matchesTerm(tx, term) {
    if (!term) return true;
    var hay = ((tx.note || '') + ' ' + (tx.name || '') + ' ' + (tx.category || '') + ' ' + (tx.account || '')).toLowerCase();
    if (hay.indexOf(term) !== -1) return true;
    var syn = CATEGORY_SYNONYMS[term];
    return syn ? hay.indexOf(syn) !== -1 : false;
  }

  function _getActiveTxs(stateObj) {
    var list = Array.isArray(stateObj && stateObj.transactions) ? stateObj.transactions : [];
    return list.filter(function (t) { return t && !t.deleted; });
  }

  /**
   * Deterministic answer engine. Returns null if query is not an analytical question.
   */
  function answer(rawQuery, stateOverride, nowOverride) {
    var q = String(rawQuery || '').trim();
    if (q.length < 4) return null;
    var ql = q.toLowerCase();

    var isQuestion = /\?$/.test(q) ||
      /^(how much|what|compare|which|when|show|total|did i|spend|spent|earned|income|bills?|dues?|net worth|runway|subscriptions?|card)/i.test(ql) ||
      /\b(compare|how much|total spend|which card|best card)\b/i.test(ql);
    if (!isQuestion) return null;

    var st = stateOverride || (typeof window !== 'undefined' && window.state ? window.state : {});
    var txs = _getActiveTxs(st);
    var now = nowOverride ? new Date(nowOverride) : new Date();

    // 1. Month-vs-Month Comparison ("compare feb vs mar groceries")
    var cmp = ql.match(/\bcompare\s+([a-z]+)\s+(?:vs\.?|and|to|with)\s+([a-z]+)(?:\s+(?:on|for)?\s*(.+))?/i);
    if (cmp && MONTH_NAMES.hasOwnProperty(cmp[1].toLowerCase()) && MONTH_NAMES.hasOwnProperty(cmp[2].toLowerCase())) {
      var m1 = _monthBounds(MONTH_NAMES[cmp[1].toLowerCase()], now);
      var m2 = _monthBounds(MONTH_NAMES[cmp[2].toLowerCase()], now);
      var cmpTerm = cmp[3] ? cmp[3].replace(/[^a-z0-9 ]+/gi, '').trim().toLowerCase() : '';
      var sumRange = function (b) {
        var total = 0;
        var cnt = 0;
        txs.forEach(function (t) {
          var isOut = t.type === 'out' || t.type === 'expense';
          var d = String(t.date || '').slice(0, 10);
          if (isOut && d >= b.start && d <= b.end && _matchesTerm(t, cmpTerm)) {
            total += Number(t.amount || 0);
            cnt++;
          }
        });
        return { total: Math.round(total * 100) / 100, count: cnt };
      };
      var r1 = sumRange(m1);
      var r2 = sumRange(m2);
      var delta = r2.total - r1.total;
      var pct = r1.total > 0 ? Math.round((delta / r1.total) * 100) : (r2.total > 0 ? 100 : 0);
      var topicLabel = cmpTerm ? ' on "' + cmpTerm + '"' : '';
      return {
        intent: 'compare_months',
        title: m1.label + ' (' + _fmtINR(r1.total) + ') vs ' + m2.label + ' (' + _fmtINR(r2.total) + ')' + topicLabel,
        summary: (delta >= 0 ? 'Up +' : 'Down −') + _fmtINR(Math.abs(delta)) + ' (' + (delta >= 0 ? '+' : '') + pct + '%) · ' + r1.count + ' vs ' + r2.count + ' txns',
        metrics: { monthA: m1.label, totalA: r1.total, monthB: m2.label, totalB: r2.total, delta: delta, deltaPct: pct },
        route: 'transactions'
      };
    }

    // 2. Best Card recommendation ("which card saves most on 45000 flight")
    if (/\b(which|best)\s+card\b/i.test(ql)) {
      var amtMatch = ql.match(/(?:₹|rs\.?|inr)?\s*(\d[\d,]*)/i);
      var spendAmt = amtMatch ? parseFloat(amtMatch[1].replace(/,/g, '')) : 5000;
      var cat = 'General';
      if (/flight|travel|hotel|makemytrip|indigo/i.test(ql)) cat = 'Travel';
      else if (/food|dining|swiggy|zomato|restaurant/i.test(ql)) cat = 'Dining';
      else if (/grocer|blinkit|zepto|bigbasket/i.test(ql)) cat = 'Groceries';
      else if (/fuel|petrol|diesel|hpcl|iocl/i.test(ql)) cat = 'Fuel';
      else if (/utility|bill|electricity|recharge/i.test(ql)) cat = 'Utilities';
      else if (/amazon|flipkart|online|shopping/i.test(ql)) cat = 'Online Shopping';

      var rec = (typeof window !== 'undefined' && window.LM_BestCardEngine && typeof window.LM_BestCardEngine.recommend === 'function')
        ? window.LM_BestCardEngine.recommend(cat, spendAmt)
        : null;
      if (rec && rec.bestCard) {
        return {
          intent: 'best_card',
          title: 'Best Card for ' + _fmtINR(spendAmt) + ' ' + cat + ': ' + rec.bestCard.name,
          summary: 'Est. reward ' + _fmtINR(rec.estimatedReward || 0) + ' · ' + (rec.reason || 'Optimal reward rate + grace window'),
          metrics: rec,
          route: 'credit-cards'
        };
      }
      var cards = Array.isArray(st.credit_cards) ? st.credit_cards : [];
      return {
        intent: 'best_card',
        title: cards.length ? ('Top Card Option (' + cat + '): ' + (cards[0].card_name || cards[0].name || 'Credit Card')) : 'Add a credit card to unlock reward arbitrage',
        summary: cards.length ? ('Spend ' + _fmtINR(spendAmt) + ' evaluated across ' + cards.length + ' saved card(s)') : 'Open Credit Cards Hub to configure reward rules',
        metrics: { category: cat, amount: spendAmt, cardCount: cards.length },
        route: 'credit-cards'
      };
    }

    // 3. Pending bills & upcoming dues
    if (/\b(due|dues|pending bills?|upcoming bills?)\b/i.test(ql)) {
      var pendingRems = (Array.isArray(st.reminders) ? st.reminders : []).filter(function (r) { return r && !r.deleted && !r.completed && !r.paid; });
      var cardsDue = (Array.isArray(st.credit_cards) ? st.credit_cards : []).filter(function (c) { return c && !c.deleted && Number(c.current_due || c.statement_due || 0) > 0; });
      var totalDue = pendingRems.reduce(function (s, r) { return s + Number(r.amount || 0); }, 0) +
        cardsDue.reduce(function (s, c) { return s + Number(c.current_due || c.statement_due || 0); }, 0);
      return {
        intent: 'dues_summary',
        title: pendingRems.length + ' Reminder(s) & ' + cardsDue.length + ' Card Bill(s) Due (' + _fmtINR(totalDue) + ')',
        summary: 'Tap to inspect Notifications & Credit Card payment schedule',
        metrics: { reminderCount: pendingRems.length, cardCount: cardsDue.length, totalDue: totalDue },
        route: cardsDue.length > 0 ? 'credit-cards' : 'notifications'
      };
    }

    // 4. Spend / Income total ("how much did I spend on Swiggy last 3 months")
    if (/\b(spend|spent|expense|expenses|income|earned|received|paid|total)\b/i.test(ql)) {
      var isIncome = /\b(income|earned|received|salary)\b/i.test(ql) && !/\b(spend|spent|expense)\b/i.test(ql);
      var win = _parseDateWindow(ql, now);
      var term = _extractTopicTerm(ql);
      var matched = [];
      var sum = 0;

      txs.forEach(function (t) {
        var isIn = t.type === 'in' || t.type === 'income';
        var isOut = t.type === 'out' || t.type === 'expense';
        if (isIncome ? !isIn : !isOut) return;
        var d = String(t.date || '').slice(0, 10);
        if (d < win.start || d > win.end) return;
        if (!_matchesTerm(t, term)) return;
        matched.push(t);
        sum += Number(t.amount || 0);
      });

      var avg = matched.length ? sum / matched.length : 0;
      var termStr = term ? (' on "' + term + '"') : '';
      return {
        intent: isIncome ? 'income_query' : 'spend_query',
        title: (isIncome ? 'Earned ' : 'Spent ') + _fmtINR(sum) + termStr + ' (' + win.label + ')',
        summary: matched.length + ' matching transaction(s) · Avg ' + _fmtINR(avg) + ' per entry',
        metrics: { total: Math.round(sum * 100) / 100, count: matched.length, avg: Math.round(avg * 100) / 100, term: term, window: win.label },
        route: 'transactions',
        filterTerm: term
      };
    }

    return null;
  }

  var api = {
    answer: answer,
    _parseDateWindow: _parseDateWindow
  };

  if (typeof window !== 'undefined') window.LM_FinanceAskAI = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  console.log('[LM] FinanceAskAI on-device query copilot ready.');
})();
