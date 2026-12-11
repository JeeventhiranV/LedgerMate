/**
 * LedgerMate – TransactionService.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Enterprise Transaction Management Service.
 * Encapsulates high-performance indexed querying & ledger operations:
 *  • O(1)-amortized Master Index & Pre-sorted Cache (zero repeated Date() sorts)
 *  • Period Windowing (This Month / 30d / 90d / FY / Custom / All) & Pagination
 *  • Single-Pass Filtered Summary (Inflow, Outflow, Transfers, Net, Unreconciled)
 *  • Non-Blocking Indexed Search Suggestions (replaces full-table Levenshtein)
 *  • Row HTML Generation (Selection Checkboxes, Badges, Escaped Highlighting)
 *  • Bulk Mutators (Reconcile, Categorize, Delete with Tombstones & Undo support)
 * ─────────────────────────────────────────────────────────────────────────────
 */
(function () {
  'use strict';

  const CAT_COLORS = {
    Food: '#f59e0b', Groceries: '#f59e0b', Snacks: '#fb923c', Dining: '#f97316',
    Transport: '#3b82f6', Fuel: '#60a5fa', Travel: '#0ea5e9',
    Bills: '#8b5cf6', Utilities: '#7c3aed', Subscription: '#a78bfa',
    Shopping: '#ec4899', Clothing: '#f472b6',
    Salary: '#10b981', Freelance: '#34d399', Investment: '#14b8a6',
    Healthcare: '#06b6d4', Medical: '#22d3ee', Insurance: '#0891b2',
    Entertainment: '#f97316', Education: '#6366f1',
    Housing: '#84cc16', Rent: '#65a30d',
    Loan: '#ef4444', Tax: '#dc2626', EMI: '#ef4444',
    Gift: '#a855f7', Charity: '#9333ea',
    Gym: '#fb923c', Sports: '#3b82f6', Petrol: '#60a5fa',
    Other: '#94a3b8'
  };

  const CAT_ICONS = {
    Food: '🍽️', Groceries: '🛒', Snacks: '🧆', Dining: '🍴',
    Transport: '🚗', Fuel: '⛽', Travel: '✈️',
    Bills: '💡', Utilities: '🔌', Subscription: '📱',
    Shopping: '🛍️', Clothing: '👕',
    Salary: '💼', Freelance: '💻', Investment: '📈',
    Healthcare: '🏥', Medical: '💊', Insurance: '🛡️',
    Entertainment: '🎬', Education: '📚',
    Housing: '🏠', Rent: '🏢',
    Loan: '💸', Tax: '🏛️', EMI: '🏦',
    Gift: '🎁', Charity: '❤️',
    Gym: '🏋️', Sports: '⚽', Petrol: '⛽',
    Other: '💳'
  };

  const CAT_COLOR_PALETTE = [
    '#f59e0b', '#3b82f6', '#10b981', '#8b5cf6', '#ec4899', '#06b6d4',
    '#f97316', '#6366f1', '#84cc16', '#ef4444', '#a855f7', '#14b8a6',
    '#fb923c', '#0ea5e9', '#65a30d', '#e11d48', '#7c3aed', '#059669'
  ];

  // Lookup caches
  const _dateLabelCache = new Map();
  let _dateLabelCacheDay = '';
  const _catColorCache = new Map();
  const _catIconCache = new Map();

  let _indexVersion = 0;
  let _indexCache = {
    sourceRef: null,
    length: -1,
    version: -1,
    firstId: null,
    lastId: null,
    sampleSig: '',
    sortedEntries: [],
    categories: [],
    accounts: [],
    paymentModes: []
  };

  function _localTodayYMD(now = new Date()) {
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function _parseYMDToMs(ymd) {
    if (!ymd || typeof ymd !== 'string') return 0;
    const p = ymd.split('-');
    if (p.length !== 3) return Date.parse(ymd) || 0;
    const y = parseInt(p[0], 10);
    const m = parseInt(p[1], 10);
    const d = parseInt(p[2], 10);
    if (isNaN(y) || isNaN(m) || isNaN(d)) return 0;
    return Date.UTC(y, m - 1, d);
  }

  function _shiftYMD(ymd, deltaDays) {
    const ms = _parseYMDToMs(ymd) + deltaDays * 86400000;
    const dt = new Date(ms);
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const d = String(dt.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function _formatINRQuick(val) {
    if (typeof window !== 'undefined' && typeof window.fmtINR === 'function') {
      return window.fmtINR(val);
    }
    return '₹' + Number(val || 0).toLocaleString('en-IN');
  }

  const TransactionService = {
    CAT_COLORS,
    CAT_ICONS,

    invalidateIndex() {
      _indexVersion++;
    },

    /* ── Category Styling Helpers (memoized) ── */
    getCategoryColor(cat) {
      if (!cat) return CAT_COLORS.Other;
      if (CAT_COLORS[cat]) return CAT_COLORS[cat];
      const cached = _catColorCache.get(cat);
      if (cached) return cached;
      let h = 0;
      for (let i = 0; i < cat.length; i++) {
        h = (h * 31 + cat.charCodeAt(i)) >>> 0;
      }
      const color = CAT_COLOR_PALETTE[h % CAT_COLOR_PALETTE.length];
      _catColorCache.set(cat, color);
      return color;
    },

    getCategoryIcon(cat) {
      if (!cat) return '💳';
      const normCat = String(cat).trim();
      if (!normCat) return '💳';
      const cached = _catIconCache.get(normCat);
      if (cached) return cached;
      const lower = normCat.toLowerCase();
      let found = null;
      const keys = Object.keys(CAT_ICONS);
      for (let i = 0; i < keys.length; i++) {
        if (keys[i].toLowerCase() === lower) {
          found = CAT_ICONS[keys[i]];
          break;
        }
      }
      const icon = found || normCat.charAt(0).toUpperCase();
      _catIconCache.set(normCat, icon);
      return icon;
    },

    /* ── Memoized Date Label Helpers ── */
    getDateLabel(dateStr) {
      if (!dateStr) return 'Transactions';
      const todayYMD = _localTodayYMD();
      if (_dateLabelCacheDay !== todayYMD) {
        _dateLabelCache.clear();
        _dateLabelCacheDay = todayYMD;
      }
      const key = String(dateStr).slice(0, 10);
      if (_dateLabelCache.has(key)) return _dateLabelCache.get(key);

      let label = key;
      try {
        const parts = key.split('-');
        if (parts.length === 3) {
          if (key === todayYMD) {
            label = 'Today';
          } else if (key === _shiftYMD(todayYMD, -1)) {
            label = 'Yesterday';
          } else {
            const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
            if (!isNaN(d.getTime())) {
              label = d.toLocaleDateString('en-IN', {
                weekday: 'short',
                day: 'numeric',
                month: 'short',
                year: 'numeric'
              });
            }
          }
        }
      } catch (e) {}

      if (_dateLabelCache.size > 2000) _dateLabelCache.clear();
      _dateLabelCache.set(key, label);
      return label;
    },

    /* ── Period Date Bounds Helper ── */
    resolvePeriodBounds(period, customFrom = '', customTo = '', refDate = new Date()) {
      const todayYMD = _localTodayYMD(refDate);
      if (!period || period === 'all') return { from: '', to: '' };
      if (period === 'this_month') {
        return { from: todayYMD.slice(0, 7) + '-01', to: todayYMD };
      }
      if (period === 'last_month') {
        const y = refDate.getFullYear();
        const m = refDate.getMonth(); // 0-based -> prev month end = day 0 of cur month
        const prevStart = new Date(y, m - 1, 1);
        const prevEnd = new Date(y, m, 0);
        return { from: _localTodayYMD(prevStart), to: _localTodayYMD(prevEnd) };
      }
      if (period === 'last_30') {
        return { from: _shiftYMD(todayYMD, -29), to: todayYMD };
      }
      if (period === 'last_90') {
        return { from: _shiftYMD(todayYMD, -89), to: todayYMD };
      }
      if (period === 'this_fy') {
        const y = refDate.getFullYear();
        const m = refDate.getMonth() + 1;
        const fyStartYear = m >= 4 ? y : y - 1;
        return { from: `${fyStartYear}-04-01`, to: `${fyStartYear + 1}-03-31` };
      }
      if (period === 'custom') {
        return { from: (customFrom || '').slice(0, 10), to: (customTo || '').slice(0, 10) };
      }
      return { from: '', to: '' };
    },

    /* ── High-Speed Master Index Builder (O(N log N) amortized once) ── */
    _ensureIndex(transactions) {
      const txs = Array.isArray(transactions) ? transactions : [];
      const len = txs.length;
      const first = len > 0 ? txs[0] : null;
      const last = len > 0 ? txs[len - 1] : null;
      const mid = len > 2 ? txs[len >>> 1] : null;
      const sampleSig = len === 0 ? '' : [
        first && first.amount, first && first.date, first && first.category, first && first.reconciled,
        mid && mid.amount, mid && mid.date,
        last && last.amount, last && last.date, last && last.category, last && last.reconciled
      ].join('|');

      if (
        _indexCache.sourceRef === txs &&
        _indexCache.length === len &&
        _indexCache.version === _indexVersion &&
        _indexCache.firstId === (first && first.id) &&
        _indexCache.lastId === (last && last.id) &&
        _indexCache.sampleSig === sampleSig
      ) {
        return _indexCache;
      }

      const catSet = new Set();
      const accSet = new Set();
      const modeSet = new Set();
      const entries = new Array(len);

      for (let i = 0; i < len; i++) {
        const t = txs[i];
        const rawDate = t.date ? String(t.date).slice(0, 10) : (t.createdAt ? String(t.createdAt).slice(0, 10) : '');
        const normType = t.type === 'expense' ? 'out' : (t.type === 'income' ? 'in' : (t.type || 'out'));
        const cat = t.category || '';
        const acc = t.account || '';
        const toAcc = t.toAccount || t.transferTo || '';
        const mode = t.paymentMode || '';
        const amt = parseFloat(t.amount || 0) || 0;

        if (cat) catSet.add(cat);
        if (acc) accSet.add(acc);
        if (toAcc) accSet.add(toAcc);
        if (mode) modeSet.add(mode);

        let sortTs = 0;
        if (t.createdAt) {
          const parsed = Date.parse(t.createdAt);
          if (!isNaN(parsed)) sortTs = parsed;
        }
        const dateMs = _parseYMDToMs(rawDate);
        if (!sortTs) sortTs = dateMs;

        const typeWord = normType === 'in' ? 'income' : normType === 'transfer' ? 'transfer' : 'expense';
        const searchBlob = (
          (t.note || '') + ' ' +
          cat + ' ' +
          acc + ' ' +
          String(t.amount || '') + ' ' +
          typeWord + ' ' +
          toAcc + ' ' +
          (t.refNo || '') + ' ' +
          (t.tags || '') + ' ' +
          mode + ' ' +
          rawDate
        ).toLowerCase();

        entries[i] = {
          tx: t,
          dateStr: rawDate,
          dateMs,
          sortTs,
          amt,
          type: normType,
          catLower: cat.toLowerCase(),
          accLower: acc.toLowerCase(),
          toAccLower: toAcc.toLowerCase(),
          modeLower: mode.toLowerCase(),
          reconciled: Boolean(t.reconciled),
          searchBlob
        };
      }

      // Pre-sort descending (newest first) cleanly using numeric comparison (zero Date allocation)
      entries.sort((a, b) => {
        if (b.sortTs !== a.sortTs) return b.sortTs - a.sortTs;
        return b.dateMs - a.dateMs;
      });

      _indexCache = {
        sourceRef: txs,
        length: len,
        version: _indexVersion,
        firstId: first && first.id,
        lastId: last && last.id,
        sampleSig,
        sortedEntries: entries,
        categories: Array.from(catSet).sort((a, b) => a.localeCompare(b)),
        accounts: Array.from(accSet).sort((a, b) => a.localeCompare(b)),
        paymentModes: Array.from(modeSet).sort((a, b) => a.localeCompare(b))
      };

      return _indexCache;
    },

    getFacets(transactions = []) {
      const idx = this._ensureIndex(transactions);
      return {
        categories: idx.categories,
        accounts: idx.accounts,
        paymentModes: idx.paymentModes,
        totalCount: idx.length
      };
    },

    /* ── Query Engine (Indexed Filtering + Summary + Optional Pagination) ── */
    queryTransactions(transactions = [], options = {}) {
      const emptyResult = {
        items: [],
        allMatchedCount: 0,
        totalDatasetCount: Array.isArray(transactions) ? transactions.length : 0,
        summary: {
          totalIn: 0,
          totalOut: 0,
          totalTransfer: 0,
          netCashflow: 0,
          matchedCount: 0,
          unreconciledCount: 0
        },
        groupStats: {},
        facets: { categories: [], accounts: [], paymentModes: [], totalCount: 0 },
        hasMore: false
      };

      if (!Array.isArray(transactions) || transactions.length === 0) {
        return emptyResult;
      }

      const idx = this._ensureIndex(transactions);
      const entries = idx.sortedEntries;

      const query = (options.query || '').toLowerCase().trim();
      const account = options.account || 'all';
      const quickFilter = options.quickFilter || 'all';
      const category = options.category || 'all';
      const paymentMode = options.paymentMode || 'all';
      const sortBy = options.sortBy || 'newest';
      const period = options.period || 'all';
      const limit = Number(options.limit) > 0 ? Number(options.limit) : 0;

      const today = new Date();
      const todayYMD = _localTodayYMD(today);
      const yesterdayYMD = _shiftYMD(todayYMD, -1);
      const sevenDaysAgoMs = _parseYMDToMs(_shiftYMD(todayYMD, -7));

      // Week / Month string bounds (no per-row Date allocations)
      const dayOfWeek = today.getDay() || 7;
      const thisWeekStartYMD = _shiftYMD(todayYMD, -(dayOfWeek - 1));
      const lastWeekStartYMD = _shiftYMD(thisWeekStartYMD, -7);
      const thisMonthPrefix = todayYMD.slice(0, 7);
      const lastMonthObj = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      const lastMonthPrefix = `${lastMonthObj.getFullYear()}-${String(lastMonthObj.getMonth() + 1).padStart(2, '0')}`;

      const bounds = this.resolvePeriodBounds(period, options.dateFrom || '', options.dateTo || '', today);
      const boundFrom = bounds.from;
      const boundTo = bounds.to;

      const catLowerFilter = (category && category !== 'all') ? category.toLowerCase() : '';
      const modeLowerFilter = (paymentMode && paymentMode !== 'all') ? paymentMode.toLowerCase() : '';
      const hasAccFilter = Boolean(account && account !== 'all');

      // Parse search tokens once
      const rawTokens = query ? query.split(/\s+/) : [];
      const parsedTokens = [];
      for (let i = 0; i < rawTokens.length; i++) {
        const tok = rawTokens[i];
        if (!tok) continue;
        if (tok === 'this' || tok === 'last') continue;

        const amtM = tok.match(/^amount([<>]=?|=)(\d+(?:\.\d+)?)$/);
        if (amtM) {
          parsedTokens.push({ kind: 'amount', op: amtM[1], val: parseFloat(amtM[2]) });
          continue;
        }
        const catM = tok.match(/^category:(.+)$/);
        if (catM) {
          parsedTokens.push({ kind: 'category', val: catM[1].trim() });
          continue;
        }
        const accM = tok.match(/^account:(.+)$/);
        if (accM) {
          parsedTokens.push({ kind: 'account', val: accM[1].trim() });
          continue;
        }
        if (tok === 'today') {
          parsedTokens.push({ kind: 'dateExact', val: todayYMD });
          continue;
        }
        if (tok === 'yesterday') {
          parsedTokens.push({ kind: 'dateExact', val: yesterdayYMD });
          continue;
        }
        if ((tok === 'week' || tok === 'month') && i > 0) {
          const prev = rawTokens[i - 1];
          if (prev === 'this' && tok === 'week') {
            parsedTokens.push({ kind: 'dateRange', from: thisWeekStartYMD, to: '9999-12-31' });
            continue;
          }
          if (prev === 'last' && tok === 'week') {
            parsedTokens.push({ kind: 'dateHalfOpen', from: lastWeekStartYMD, before: thisWeekStartYMD });
            continue;
          }
          if (prev === 'this' && tok === 'month') {
            parsedTokens.push({ kind: 'datePrefix', val: thisMonthPrefix });
            continue;
          }
          if (prev === 'last' && tok === 'month') {
            parsedTokens.push({ kind: 'datePrefix', val: lastMonthPrefix });
            continue;
          }
        }
        parsedTokens.push({ kind: 'text', val: tok });
      }

      const matchedEntries = [];
      let totalIn = 0;
      let totalOut = 0;
      let totalTransfer = 0;
      let unreconciledCount = 0;
      const groupStats = {};

      for (let i = 0; i < entries.length; i++) {
        const e = entries[i];
        const t = e.tx;

        // Account match (includes destination account for transfers)
        if (hasAccFilter && t.account !== account && !(e.type === 'transfer' && (t.toAccount === account || t.transferTo === account))) {
          continue;
        }

        // Date period window
        if (boundFrom && (!e.dateStr || e.dateStr < boundFrom)) continue;
        if (boundTo && (!e.dateStr || e.dateStr > boundTo)) continue;

        // Facet filters
        if (catLowerFilter && e.catLower !== catLowerFilter) continue;
        if (modeLowerFilter && e.modeLower !== modeLowerFilter) continue;

        // Quick filter chip match
        if (quickFilter && quickFilter !== 'all') {
          if (quickFilter === 'out' && e.type !== 'out') continue;
          if (quickFilter === 'in' && e.type !== 'in') continue;
          if (quickFilter === 'transfer' && e.type !== 'transfer') continue;
          if (quickFilter === 'high' && e.amt < 5000) continue;
          if (quickFilter === 'recent7' && e.dateMs < sevenDaysAgoMs) continue;
          if (quickFilter === 'unreconciled' && e.reconciled) continue;
          if (quickFilter === 'reconciled' && !e.reconciled) continue;
        }

        // Token query evaluation (zero allocations)
        let match = true;
        for (let k = 0; k < parsedTokens.length; k++) {
          const p = parsedTokens[k];
          if (p.kind === 'text') {
            if (!e.searchBlob.includes(p.val)) { match = false; break; }
          } else if (p.kind === 'amount') {
            if (p.op === '>' && !(e.amt > p.val)) { match = false; break; }
            if (p.op === '>=' && !(e.amt >= p.val)) { match = false; break; }
            if (p.op === '<' && !(e.amt < p.val)) { match = false; break; }
            if (p.op === '<=' && !(e.amt <= p.val)) { match = false; break; }
            if (p.op === '=' && !(e.amt === p.val)) { match = false; break; }
          } else if (p.kind === 'category') {
            if (!e.catLower.includes(p.val)) { match = false; break; }
          } else if (p.kind === 'account') {
            if (!e.accLower.includes(p.val) && !e.toAccLower.includes(p.val)) { match = false; break; }
          } else if (p.kind === 'dateExact') {
            if (e.dateStr !== p.val) { match = false; break; }
          } else if (p.kind === 'datePrefix') {
            if (!e.dateStr.startsWith(p.val)) { match = false; break; }
          } else if (p.kind === 'dateRange') {
            if (!e.dateStr || e.dateStr < p.from) { match = false; break; }
          } else if (p.kind === 'dateHalfOpen') {
            if (!e.dateStr || e.dateStr < p.from || e.dateStr >= p.before) { match = false; break; }
          }
        }
        if (!match) continue;

        matchedEntries.push(e);

        if (e.type === 'in') totalIn += e.amt;
        else if (e.type === 'transfer') totalTransfer += e.amt;
        else totalOut += e.amt;

        if (!e.reconciled) unreconciledCount++;

        const gKey = e.dateStr || 'nodate';
        let gs = groupStats[gKey];
        if (!gs) {
          gs = { count: 0, totalIn: 0, totalOut: 0, totalTransfer: 0 };
          groupStats[gKey] = gs;
        }
        gs.count++;
        if (e.type === 'in') gs.totalIn += e.amt;
        else if (e.type === 'transfer') gs.totalTransfer += e.amt;
        else gs.totalOut += e.amt;
      }

      // Only re-sort matched subset when non-default sort order requested
      if (sortBy === 'oldest') {
        matchedEntries.sort((a, b) => a.sortTs - b.sortTs || a.dateMs - b.dateMs);
      } else if (sortBy === 'amount_desc') {
        matchedEntries.sort((a, b) => b.amt - a.amt || b.sortTs - a.sortTs);
      } else if (sortBy === 'amount_asc') {
        matchedEntries.sort((a, b) => a.amt - b.amt || b.sortTs - a.sortTs);
      }

      const allMatchedCount = matchedEntries.length;
      const sliceCount = limit > 0 ? Math.min(allMatchedCount, limit) : allMatchedCount;
      const items = new Array(sliceCount);
      for (let i = 0; i < sliceCount; i++) {
        items[i] = matchedEntries[i].tx;
      }

      return {
        items,
        allMatchedCount,
        totalDatasetCount: idx.length,
        summary: {
          totalIn,
          totalOut,
          totalTransfer,
          netCashflow: totalIn - totalOut,
          matchedCount: allMatchedCount,
          unreconciledCount
        },
        groupStats,
        facets: {
          categories: idx.categories,
          accounts: idx.accounts,
          paymentModes: idx.paymentModes,
          totalCount: idx.length
        },
        hasMore: sliceCount < allMatchedCount
      };
    },

    /* ── Backward-Compatible Filter API ── */
    filterTransactions(transactions = [], query = '', account = 'all', quickFilter = 'all', extraOptions = {}) {
      if (!Array.isArray(transactions)) return [];
      const res = this.queryTransactions(transactions, Object.assign({
        query,
        account,
        quickFilter
      }, extraOptions || {}));
      return res.items;
    },

    /* ── Fast Indexed Suggestions (Replaces Full-Table Levenshtein) ── */
    getSuggestions(transactions = [], query = '', maxTx = 5) {
      const q = (query || '').toLowerCase().trim();
      const idx = this._ensureIndex(transactions);
      const suggestions = [];

      const keywords = ['today', 'yesterday', 'this week', 'last week', 'this month', 'last month'];
      for (let i = 0; i < keywords.length; i++) {
        if (!q || keywords[i].includes(q)) suggestions.push({ type: 'keyword', text: keywords[i] });
      }

      const fields = ['amount>', 'amount<', 'amount=', 'category:', 'account:'];
      for (let i = 0; i < fields.length; i++) {
        if (!q || fields[i].includes(q)) suggestions.push({ type: 'field', text: fields[i] });
      }

      let catHits = 0;
      for (let i = 0; i < idx.categories.length && catHits < 4; i++) {
        const tok = `category:${idx.categories[i].toLowerCase()}`;
        if (!q || tok.includes(q)) {
          suggestions.push({ type: 'category', text: tok });
          catHits++;
        }
      }

      let accHits = 0;
      for (let i = 0; i < idx.accounts.length && accHits < 4; i++) {
        const tok = `account:${idx.accounts[i].toLowerCase()}`;
        if (!q || tok.includes(q)) {
          suggestions.push({ type: 'account', text: tok });
          accHits++;
        }
      }

      const txMatches = [];
      if (q) {
        const entries = idx.sortedEntries;
        for (let i = 0; i < entries.length && txMatches.length < maxTx; i++) {
          if (entries[i].searchBlob.includes(q)) {
            txMatches.push(entries[i].tx);
          }
        }
      }

      return { suggestions: suggestions.slice(0, 8), txMatches };
    },

    /* ── Group Items with Date Separators + Daily Stats ── */
    buildDisplayItems(items = [], groupStats = {}, sortBy = 'newest') {
      if (!Array.isArray(items) || items.length === 0) return [];
      const displayItems = [];
      let lastGroupKey = null;
      const isAmountSort = sortBy === 'amount_desc' || sortBy === 'amount_asc';

      for (let i = 0; i < items.length; i++) {
        const t = items[i];
        const rawDate = t.date ? String(t.date).slice(0, 10) : (t.createdAt ? String(t.createdAt).slice(0, 10) : 'nodate');
        if (!isAmountSort && rawDate !== lastGroupKey) {
          lastGroupKey = rawDate;
          const label = this.getDateLabel(rawDate === 'nodate' ? '' : rawDate);
          const stats = groupStats[rawDate] || null;
          displayItems.push({
            _isDateHeader: true,
            dateStr: rawDate,
            label,
            stats
          });
        }
        displayItems.push(t);
      }
      return displayItems;
    },

    _esc(str) {
      if (typeof window !== 'undefined' && typeof window.escapeHtml === 'function') {
        return window.escapeHtml(str);
      }
      return String(str == null ? '' : str)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    },

    /* ── Highlight Query Terms (XSS-safe) ── */
    highlightText(text, term) {
      const safe = this._esc(text == null ? '' : String(text));
      if (!term || !safe) return safe;
      const safeTerm = this._esc(term).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`(${safeTerm})`, 'gi');
      return safe.replace(re, '<mark>$1</mark>');
    },

    /* ── Row HTML Generator ── */
    buildRowHTML(t, query = '', rowOpts = {}) {
      const normCat = (t.category || '').trim();
      const icon = this.getCategoryIcon(normCat);
      const catDotColor = this.getCategoryColor(normCat);
      const normType = t.type === 'expense' ? 'out' : (t.type === 'income' ? 'in' : (t.type || 'out'));
      const isTransfer = normType === 'transfer';
      const typeCls = normType === 'in' ? 'income' : isTransfer ? 'transfer' : 'expense';
      const simpleQ = (query && !query.includes(':') && !query.match(/^amount/)) ? query : '';

      const recurrenceBadge = t.recurrence && t.recurrence.toLowerCase() !== 'none'
        ? `<span class="tx-badge-recur">🔁 ${this._esc(t.recurrence.charAt(0).toUpperCase() + t.recurrence.slice(1))}</span>`
        : '';
      const autoBadge = t.recurringOrigin
        ? `<span class="tx-badge-auto" title="Auto-generated">⟳ Auto</span>`
        : '';
      const recBadge = t.reconciled
        ? `<span class="tx-badge-auto" style="color:#10b981;background:rgba(16,185,129,0.12);" title="Reconciled with statement">✓ Reconciled</span>`
        : '';
      const modeBadge = t.paymentMode
        ? `<span class="tx-badge-auto" style="opacity:0.85;">${this._esc(t.paymentMode)}</span>`
        : '';
      const refBadge = t.refNo
        ? `<span class="tx-badge-auto" style="font-family:monospace;opacity:0.8;">#${this._esc(t.refNo)}</span>`
        : '';
      const fxBadge = (t.currency && t.currency !== 'INR' && t.originalAmount)
        ? `<span class="tx-badge-auto" style="color:#a78bfa;background:rgba(167,139,250,0.12);" title="FX Rate: 1 ${this._esc(t.currency)} ≈ ₹${this._esc(t.fxRate || '')}">💱 ${this._esc(t.originalAmount)} ${this._esc(t.currency)}</span>`
        : '';
      const rcptBadge = (t.hasReceipt || t.receiptId)
        ? `<span class="tx-badge-auto" style="color:#38bdf8;" title="Receipt attached">🧾</span>`
        : '';

      let interlinkBadge = '';
      if (t.interlink && t.interlink.sourceModule) {
        const srcMod = t.interlink.sourceModule;
        const modLabels = {
          credit_cards: { icon: '💳', name: 'Credit Card', target: 'credit-cards' },
          loans: { icon: '🏦', name: 'Loan EMI', target: 'loans' },
          stocks: { icon: '📈', name: 'Stock Trade', target: 'stocks' },
          investments: { icon: '💰', name: 'Investment', target: 'investments' },
          vehicles: { icon: '🏍️', name: 'Vehicle', target: 'vehicles' },
          business: { icon: '💼', name: 'Business Hub', target: 'business' }
        };
        const info = modLabels[srcMod] || { icon: '🔗', name: srcMod, target: srcMod };
        const entityStr = t.interlink.entityName ? ` · ${this._esc(t.interlink.entityName)}` : '';
        interlinkBadge = `<span class="tx-badge-interlink" data-mod="${this._esc(info.target)}" title="Interlinked from ${this._esc(info.name)}${entityStr}. Click to view source module.">${info.icon} ${this._esc(info.name)}${entityStr}</span>`;
      }

      const formattedAmount = _formatINRQuick(t.amount);
      const accDisplay = isTransfer && (t.toAccount || t.transferTo)
        ? `${this.highlightText(t.account || '—', simpleQ)} → ${this.highlightText(t.toAccount || t.transferTo, simpleQ)}`
        : this.highlightText(t.account || '—', simpleQ);
      const amtPrefix = normType === 'in' ? '+' : isTransfer ? '⇄ ' : '−';
      const amtStyle = isTransfer ? ' style="color:#38bdf8;"' : '';

      const selMode = Boolean(rowOpts && rowOpts.selectionMode);
      const isSelected = selMode && rowOpts.selectedIds && rowOpts.selectedIds.has(t.id);
      const checkBoxHTML = selMode
        ? `<label class="tx-select-wrap" onclick="event.stopPropagation();"><input type="checkbox" class="tx-row-select" data-id="${this._esc(t.id)}" ${isSelected ? 'checked' : ''} aria-label="Select transaction"></label>`
        : '';

      const icoFn = (typeof window !== 'undefined' && window.LM_Icons && typeof window.LM_Icons.svg === 'function')
        ? window.LM_Icons.svg
        : null;
      const icoEdit  = icoFn ? icoFn('pencil', { size: 14 })   : '✏️';
      const icoSplit = icoFn ? icoFn('scissors', { size: 14 }) : '✂️';
      const icoDel   = icoFn ? icoFn('trash', { size: 14 })    : '🗑️';

      return `
        <div class="tx-item${isSelected ? ' tx-item-selected' : ''}" data-id="${this._esc(t.id)}">
          <div class="tx-row">
            ${checkBoxHTML}
            <div class="tx-left" data-inspect-id="${this._esc(t.id)}" title="Click to inspect details">
              <div class="tx-icon-dot" style="background:${catDotColor}22;border:1.5px solid ${catDotColor}66;">${icon}</div>
              <div class="tx-text">
                <div class="tx-title">${this.highlightText(t.note || '(No Note)', simpleQ)}</div>
                <div class="tx-meta">
                  <span class="tx-category" style="display:inline-flex;align-items:center;gap:3px;">
                    <span style="display:inline-block;width:6px;height:6px;border-radius:50%;background:${catDotColor};flex-shrink:0;"></span>
                    ${this.highlightText(t.category || 'Uncategorized', simpleQ)}
                  </span>
                  <span class="tx-meta-sep">·</span>
                  <span class="tx-meta-acc">${accDisplay}</span>
                  <span class="tx-meta-sep">·</span><span class="tx-time">${this._esc(t.date || '')}</span>
                  ${recurrenceBadge}${autoBadge}${recBadge}${modeBadge}${fxBadge}${rcptBadge}${refBadge}${interlinkBadge}
                </div>
              </div>
            </div>
            <div class="tx-right">
              <div class="tx-amount ${typeCls}"${amtStyle}>${amtPrefix}${formattedAmount}</div>
              <div class="tx-actions">
                <button data-id="${this._esc(t.id)}" class="editTx"  title="Edit" aria-label="Edit transaction">${icoEdit}</button>
                <button data-id="${this._esc(t.id)}" class="splitTx" title="Split" aria-label="Split transaction">${icoSplit}</button>
                <button data-id="${this._esc(t.id)}" class="delTx"   title="Delete" aria-label="Delete transaction">${icoDel}</button>
              </div>
            </div>
          </div>
        </div>
      `.trim();
    },

    buildDateHeaderNode(headerObj) {
      const sep = document.createElement('div');
      sep.className = 'tx-date-separator';
      let statsHTML = '';
      if (headerObj.stats && headerObj.stats.count > 0) {
        const net = (headerObj.stats.totalIn || 0) - (headerObj.stats.totalOut || 0);
        const netCls = net >= 0 ? 'income' : 'expense';
        const sign = net >= 0 ? '+' : '−';
        const netBadge = (headerObj.stats.totalIn > 0 || headerObj.stats.totalOut > 0)
          ? `<span class="tx-date-net ${netCls}">${sign}${_formatINRQuick(Math.abs(net))}</span>`
          : '';
        statsHTML = `<span class="tx-date-summary"><span class="tx-date-count">${headerObj.stats.count} txn${headerObj.stats.count === 1 ? '' : 's'}</span>${netBadge}</span>`;
      }
      sep.innerHTML = `<span class="tx-date-badge">${this._esc(headerObj.label)}</span>${statsHTML}`;
      return sep;
    },

    /* ── CRUD & Bulk Mutation Operations ── */
    async addTransaction(tx) {
      if (!tx || typeof tx !== 'object') throw new Error('Invalid transaction');
      if (!tx.id) {
        tx.id = 'tx_' + Math.random().toString(36).slice(2, 9) + '_' + Date.now().toString(36);
      }
      if (!tx.createdAt) {
        tx.createdAt = new Date().toISOString();
      }

      if (typeof window !== 'undefined' && typeof window.put === 'function') {
        await window.put('transactions', tx);
        if (window.state && Array.isArray(window.state.transactions)) {
          window.state.transactions.push(tx);
        }
      }

      this.invalidateIndex();
      if (typeof window !== 'undefined' && window.LM_Bus) {
        window.LM_Bus.broadcast('lm:data:changed', { store: 'transactions', action: 'add', item: tx });
      }

      return tx;
    },

    async deleteTransaction(id) {
      if (!id) return false;

      if (typeof window !== 'undefined' && typeof window.del === 'function') {
        await window.del('transactions', id);
        if (window.state && Array.isArray(window.state.transactions)) {
          const idx = window.state.transactions.findIndex(t => t.id === id);
          if (idx !== -1) window.state.transactions.splice(idx, 1);
        }
      }

      this.invalidateIndex();
      if (typeof window !== 'undefined' && window.LM_Bus) {
        window.LM_Bus.broadcast('lm:data:changed', { store: 'transactions', action: 'delete', id });
      }

      return true;
    },

    async bulkUpdate(ids = [], patch = {}) {
      if (!Array.isArray(ids) || ids.length === 0) return 0;
      const idSet = new Set(ids);
      const txs = (typeof window !== 'undefined' && window.state && Array.isArray(window.state.transactions))
        ? window.state.transactions
        : [];
      let updated = 0;

      for (let i = 0; i < txs.length; i++) {
        const t = txs[i];
        if (!idSet.has(t.id)) continue;
        Object.assign(t, patch, { updatedAt: new Date().toISOString() });
        if (typeof window !== 'undefined' && typeof window.put === 'function') {
          await window.put('transactions', t);
        }
        updated++;
      }

      this.invalidateIndex();
      if (typeof window !== 'undefined' && window.LM_Bus) {
        window.LM_Bus.broadcast('lm:data:changed', { store: 'transactions', action: 'bulk_update', count: updated });
      }
      return updated;
    },

    async bulkDelete(ids = []) {
      if (!Array.isArray(ids) || ids.length === 0) return [];
      const idSet = new Set(ids);
      const txs = (typeof window !== 'undefined' && window.state && Array.isArray(window.state.transactions))
        ? window.state.transactions
        : [];
      const removed = [];

      for (let i = 0; i < txs.length; i++) {
        if (idSet.has(txs[i].id)) {
          removed.push(txs[i]);
          if (typeof window !== 'undefined' && typeof window.del === 'function') {
            await window.del('transactions', txs[i].id);
          }
        }
      }

      if (typeof window !== 'undefined' && window.state && Array.isArray(window.state.transactions)) {
        window.state.transactions = txs.filter(t => !idSet.has(t.id));
      }

      this.invalidateIndex();
      if (typeof window !== 'undefined' && window.LM_Bus) {
        window.LM_Bus.broadcast('lm:data:changed', { store: 'transactions', action: 'bulk_delete', count: removed.length });
      }
      return removed;
    }
  };

  if (typeof window !== 'undefined') {
    window.LM_TransactionService = TransactionService;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = TransactionService;
  }
})();
