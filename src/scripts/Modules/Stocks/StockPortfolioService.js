/**
 * LedgerMate – StockPortfolioService.js
 * ─────────────────────────────────────────────────────────────
 * State Management, CRUD Operations, Validation, and Dual-Layer
 * Supabase & LocalStorage Sync for Indian Stock Portfolios.
 * Exposes: window.LM_StockPortfolioService
 * ─────────────────────────────────────────────────────────────
 */
(function () {
  'use strict';

  var _userId = null;
  var _portfolios = [];
  var _activePortfolioId = null;
  var _holdings = [];         // [{ id, portfolio_id, symbol, company_name, exchange, sector, notes }]
  var _transactions = [];     // [{ id, holding_id, portfolio_id, transaction_type, quantity, price, brokerage, taxes, transaction_date, notes }]
  var _initialized = false;
  var _isSyncing = false;
  var _initPromise = null;
  var _initUid = null;

  function _withTimeout(promise, ms) {
    var timer = null;
    var tp = new Promise(function (resolve) {
      timer = setTimeout(function () { resolve({ __timedOut: true }); }, ms);
    });
    return Promise.race([Promise.resolve(promise), tp]).finally(function () {
      if (timer) clearTimeout(timer);
    });
  }

  function getStorageKey(uid) {
    return 'lm_u_' + (uid || 'guest') + '_stock_portfolio_data';
  }

  function _round2(n) {
    return Math.round((Number(n) || 0) * 100) / 100;
  }

  function generateUUID() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      return crypto.randomUUID();
    }
    return 'stk_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
  }

  /**
   * Load local backup data from IndexedDB or localStorage
   */
  async function loadData(uid) {
    var idbRecord = null;
    try {
      if (typeof window.getAll === 'function' && window.db && window.db.objectStoreNames.contains('stock_holdings')) {
        var records = await window.getAll('stock_holdings');
        idbRecord = (records || []).find(function (r) {
          return r && (r.id === 'stk_' + uid || r.profile === uid || r.user_id === uid);
        }) || null;
      }
    } catch (idbErr) {
      console.warn('[StockPortfolioService] IndexedDB read fallback:', idbErr);
    }

    var lsRecord = null;
    try {
      var raw = localStorage.getItem(getStorageKey(uid));
      if (raw) lsRecord = JSON.parse(raw);
    } catch (e) {}

    var idbHasHoldings = Boolean(idbRecord && ((idbRecord.holdings && idbRecord.holdings.length > 0) || (idbRecord.transactions && idbRecord.transactions.length > 0)));
    var lsHasHoldings = Boolean(lsRecord && ((lsRecord.holdings && lsRecord.holdings.length > 0) || (lsRecord.transactions && lsRecord.transactions.length > 0)));

    var chosen = null;
    if (idbHasHoldings && !lsHasHoldings) {
      chosen = idbRecord;
    } else if (lsHasHoldings && !idbHasHoldings) {
      chosen = lsRecord;
    } else if (idbHasHoldings && lsHasHoldings) {
      var idbTs = Date.parse(idbRecord.updated_at || 0) || 0;
      var lsTs = Date.parse(lsRecord.updated_at || 0) || 0;
      chosen = lsTs > idbTs ? lsRecord : idbRecord;
    } else {
      chosen = idbRecord || lsRecord;
    }

    if (chosen && (chosen.portfolios || chosen.holdings)) {
      _portfolios = chosen.portfolios || [];
      _activePortfolioId = chosen.activePortfolioId || (_portfolios[0] ? _portfolios[0].id : null);
      _holdings = chosen.holdings || [];
      _transactions = chosen.transactions || [];
      return true;
    }
    return loadLocalData(uid);
  }

  function loadLocalData(uid) {
    try {
      var raw = localStorage.getItem(getStorageKey(uid));
      if (raw) {
        var parsed = JSON.parse(raw);
        _portfolios = parsed.portfolios || [];
        _activePortfolioId = parsed.activePortfolioId || (_portfolios[0] ? _portfolios[0].id : null);
        _holdings = parsed.holdings || [];
        _transactions = parsed.transactions || [];
        return true;
      }
    } catch (e) {
      console.warn('[StockPortfolioService] Failed to load local data:', e);
    }
    return false;
  }

  /**
   * Save current state to IndexedDB and mirror to localStorage
   */
  function saveLocalData() {
    try {
      var payload = {
        id: 'stk_' + _userId,
        profile: _userId,
        user_id: _userId,
        portfolios: _portfolios,
        activePortfolioId: _activePortfolioId,
        holdings: _holdings,
        transactions: _transactions,
        updated_at: new Date().toISOString()
      };
      // 1. IndexedDB persistence (Quota-free)
      if (typeof window.put === 'function' && window.db && window.db.objectStoreNames.contains('stock_holdings')) {
        window.put('stock_holdings', payload).catch(function (e) {
          console.warn('[StockPortfolioService] IDB put failed:', e);
        });
      }
      // 2. localStorage mirror
      try {
        localStorage.setItem(getStorageKey(_userId), JSON.stringify(payload));
      } catch (lsErr) {
        console.warn('[StockPortfolioService] localStorage mirror full, backed by IndexedDB:', lsErr);
      }
    } catch (e) {
      console.error('[StockPortfolioService] Save local data error:', e);
    }
  }

  /**
   * Ensure default portfolio exists
   */
  function ensureDefaultPortfolio() {
    if (!_portfolios || _portfolios.length === 0) {
      var defaultPort = {
        id: generateUUID(),
        user_id: _userId,
        name: 'Main Portfolio',
        currency: 'INR',
        is_default: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };
      _portfolios = [defaultPort];
      _activePortfolioId = defaultPort.id;
      saveLocalData();
    } else if (!_activePortfolioId || !_portfolios.some(p => p.id === _activePortfolioId)) {
      _activePortfolioId = _portfolios[0].id;
    }
  }

  /**
   * Helper to get initialized Supabase client instance
   */
  function getSupabaseClient() {
    if (typeof _supabase !== 'undefined' && _supabase && typeof _supabase.from === 'function') {
      return _supabase;
    }
    if (typeof window !== 'undefined' && window._supabase && typeof window._supabase.from === 'function') {
      return window._supabase;
    }
    if (typeof window !== 'undefined' && window.supabase && typeof window.supabase.from === 'function') {
      return window.supabase;
    }
    return null;
  }

  /**
   * Sync from Supabase if connected
   */
  async function syncFromSupabase() {
    var sb = getSupabaseClient();
    if (!sb || !_userId || _userId === 'guest' || _isSyncing) return;

    try {
      _isSyncing = true;

      // 1. Fetch portfolios (bounded timeout so slow cellular never blocks dashboard post-login flow)
      var portRes = await _withTimeout(
        sb.from('stock_portfolios').select('*').order('created_at', { ascending: true }),
        4500
      );
      if (!portRes || portRes.__timedOut) return;

      if (portRes.data && portRes.data.length > 0) {
        _portfolios = portRes.data;
        if (!_activePortfolioId || !_portfolios.some(p => p.id === _activePortfolioId)) {
          var def = _portfolios.find(p => p.is_default) || _portfolios[0];
          _activePortfolioId = def.id;
        }
      } else {
        if (_portfolios && _portfolios.length > 0) {
          await _withTimeout(sb.from('stock_portfolios').upsert(_portfolios.map(p => ({ ...p, user_id: _userId }))), 4000);
        } else {
          var newPort = {
            id: generateUUID(),
            user_id: _userId,
            name: 'Main Portfolio',
            currency: 'INR',
            is_default: true
          };
          await _withTimeout(sb.from('stock_portfolios').insert(newPort), 3000);
          _portfolios = [newPort];
          _activePortfolioId = newPort.id;
        }
      }

      // 2. Fetch holdings & transactions in parallel (2x faster + timeout bounded)
      var [holdRes, txRes] = await Promise.all([
        _withTimeout(sb.from('stock_holdings').select('*').order('symbol', { ascending: true }), 4500),
        _withTimeout(sb.from('stock_transactions').select('*').order('transaction_date', { ascending: true }), 4500)
      ]);

      if (holdRes && !holdRes.__timedOut && holdRes.data && holdRes.data.length > 0) {
        _holdings = holdRes.data;
      } else if (_holdings && _holdings.length > 0) {
        await _withTimeout(sb.from('stock_holdings').upsert(_holdings.map(h => ({ ...h, user_id: _userId })), { onConflict: 'portfolio_id,symbol,exchange' }), 4000);
      }

      if (txRes && !txRes.__timedOut && txRes.data && txRes.data.length > 0) {
        _transactions = txRes.data;
      } else if (_transactions && _transactions.length > 0) {
        await _withTimeout(sb.from('stock_transactions').upsert(_transactions.map(tx => ({ ...tx, user_id: _userId }))), 4000);
      }

      saveLocalData();
      if (window.LM_Bus) window.LM_Bus.emit('lm:stocks:changed');
    } catch (err) {
      console.warn('[StockPortfolioService] Supabase sync fallback to local:', err);
    } finally {
      _isSyncing = false;
    }
  }

  /**
   * Push change to Supabase in background
   */
  async function pushToSupabase(table, action, record, matchKey) {
    var sb = getSupabaseClient();
    if (!sb || !_userId || _userId === 'guest') return;
    try {
      if (action === 'insert' || action === 'upsert') {
        if (table === 'stock_holdings') {
          await sb.from(table).upsert(record, { onConflict: 'portfolio_id,symbol,exchange' });
        } else {
          await sb.from(table).upsert(record);
        }
      } else if (action === 'update') {
        var key = matchKey || 'id';
        await sb.from(table).update(record).eq(key, record[key]);
      } else if (action === 'delete') {
        var dKey = matchKey || 'id';
        var val = typeof record === 'object' && record !== null ? (record[dKey] || record.id) : record;
        await sb.from(table).delete().eq(dKey, val);
      }
    } catch (e) {
      console.warn('[StockPortfolioService] Supabase push error for ' + table + ':', e);
    }
  }

  function ensureLocalHydratedSync(userId) {
    if (_initialized || _holdings.length > 0 || _portfolios.length > 0) return true;
    var uid = userId || _userId || (typeof window !== 'undefined' && window.LM_Auth && window.LM_Auth.getCurrentUserId ? window.LM_Auth.getCurrentUserId() : null) || 'guest';
    _userId = uid;
    return loadLocalData(uid);
  }

  var LM_StockPortfolioService = {
    /**
     * Fast local-only hydration (sync localStorage mirror + IDB read) so initial
     * dashboard Net Worth paints accurately before cloud sync completes.
     */
    hydrateLocal: async function (userId) {
      var targetUid = userId || (window.LM_Auth?.getCurrentUserId?.()) || 'guest';
      ensureLocalHydratedSync(targetUid);
      try {
        await loadData(targetUid);
        ensureDefaultPortfolio();
      } catch (e) {}
      return _holdings.length > 0;
    },

    /**
     * Initialize service and hydrate data
     */
    init: async function (userId) {
      var targetUid = userId || (window.LM_Auth?.getCurrentUserId()) || 'guest';
      if (_initPromise && _initUid === targetUid) return _initPromise;
      _initUid = targetUid;
      _initPromise = (async function () {
        _userId = targetUid;
        await loadData(_userId);
        ensureDefaultPortfolio();
        _initialized = true;

        // Hydrate from Supabase in bounded async flow
        await syncFromSupabase();

        // Defer live quote polling so initial dashboard interaction stays instantaneous
        setTimeout(function () {
          try { LM_StockPortfolioService.refreshMarketQuotes(false); } catch (e) {}
        }, 600);

        if (window.LM_Bus) {
          window.LM_Bus.emit('lm:stocks:ready', { userId: _userId });
        }

        return true;
      })();
      try { return await _initPromise; } finally { _initPromise = null; }
    },

    /**
     * Get active portfolio
     */
    getActivePortfolio: function () {
      ensureLocalHydratedSync();
      ensureDefaultPortfolio();
      return _portfolios.find(p => p.id === _activePortfolioId) || _portfolios[0];
    },

    /**
     * Switch active portfolio
     */
    setActivePortfolio: function (portfolioId) {
      if (_portfolios.some(p => p.id === portfolioId)) {
        _activePortfolioId = portfolioId;
        saveLocalData();
        if (window.LM_Bus) window.LM_Bus.emit('lm:stocks:changed');
        return true;
      }
      return false;
    },

    /**
     * Get all portfolios
     */
    getPortfolios: function () {
      ensureLocalHydratedSync();
      ensureDefaultPortfolio();
      return _portfolios.slice();
    },

    /**
     * Create new portfolio
     */
    createPortfolio: async function (name) {
      var trimmed = (name || '').trim();
      if (!trimmed) throw new Error('Portfolio name cannot be empty');

      var newP = {
        id: generateUUID(),
        user_id: _userId,
        name: trimmed,
        currency: 'INR',
        is_default: _portfolios.length === 0,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };

      _portfolios.push(newP);
      _activePortfolioId = newP.id;
      saveLocalData();
      pushToSupabase('stock_portfolios', 'insert', newP);

      if (window.LM_Bus) window.LM_Bus.emit('lm:stocks:changed');
      return newP;
    },

    /**
     * Get all holdings for active portfolio with financial metrics
     */
    getHoldingsWithMetrics: function () {
      ensureLocalHydratedSync();
      var port = this.getActivePortfolio();
      if (!port) return [];

      var portHoldings = _holdings.filter(h => h.portfolio_id === port.id);
      var result = [];

      portHoldings.forEach(function (h) {
        var txs = _transactions.filter(t => t.holding_id === h.id);
        var quote = window.LM_MarketDataService
          ? window.LM_MarketDataService.getCachedQuote(h.symbol, h.exchange)
          : null;

        var metrics = window.LM_StockCalculations.calculateHoldingMetrics(txs, quote);

        result.push({
          id: h.id,
          portfolio_id: h.portfolio_id,
          symbol: h.symbol,
          company_name: h.company_name,
          exchange: h.exchange || 'NSE',
          sector: h.sector || 'General',
          notes: h.notes || '',
          metrics: metrics,
          transactions: txs
        });
      });

      return result;
    },

    /**
     * Get single holding with metrics by ID
     */
    getHoldingById: function (holdingId) {
      var h = _holdings.find(item => item.id === holdingId);
      if (!h) return null;

      var txs = _transactions.filter(t => t.holding_id === h.id);
      var quote = window.LM_MarketDataService
        ? window.LM_MarketDataService.getCachedQuote(h.symbol, h.exchange)
        : null;

      var metrics = window.LM_StockCalculations.calculateHoldingMetrics(txs, quote);

      return {
        id: h.id,
        portfolio_id: h.portfolio_id,
        symbol: h.symbol,
        company_name: h.company_name,
        exchange: h.exchange || 'NSE',
        sector: h.sector || 'General',
        notes: h.notes || '',
        metrics: metrics,
        transactions: txs
      };
    },

    /**
     * Record a new BUY or SELL transaction
     */
    addTransaction: async function (data) {
      if (!data) throw new Error('Transaction data required');

      var port = this.getActivePortfolio();
      if (!port) throw new Error('No active portfolio selected');

      var symbol = (data.symbol || '').trim().toUpperCase();
      if (!symbol) throw new Error('Stock symbol is required');

      var companyName = (data.company_name || data.name || symbol).trim();
      var exchange = (data.exchange || 'NSE').trim().toUpperCase();
      var sector = (data.sector || 'General').trim();
      var txType = (data.transaction_type || data.type || 'BUY').trim().toUpperCase();
      if (txType !== 'BUY' && txType !== 'SELL') throw new Error('Transaction type must be BUY or SELL');

      var qty = Number(data.quantity);
      if (!Number.isFinite(qty) || qty <= 0) throw new Error('Quantity must be greater than 0');

      var price = Number(data.price);
      if (!Number.isFinite(price) || price <= 0) throw new Error('Price per share must be greater than 0');

      var brokerage = Math.max(0, Number(data.brokerage) || 0);
      var taxes = Math.max(0, Number(data.taxes) || 0);
      var txDate = data.transaction_date || new Date().toISOString().split('T')[0];
      var notes = (data.notes || '').trim();

      // Find or create holding
      var holding = _holdings.find(h =>
        h.portfolio_id === port.id &&
        h.symbol.toUpperCase() === symbol &&
        h.exchange.toUpperCase() === exchange
      );

      var isNewHolding = false;
      if (!holding) {
        if (txType === 'SELL') {
          throw new Error('Cannot SELL a stock that does not exist in your portfolio');
        }

        holding = {
          id: generateUUID(),
          portfolio_id: port.id,
          user_id: _userId,
          symbol: symbol,
          company_name: companyName,
          exchange: exchange,
          sector: sector,
          notes: '',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        };
        _holdings.push(holding);
        isNewHolding = true;
      } else {
        // Update sector or company name if empty
        if ((!holding.sector || holding.sector === 'General') && sector !== 'General') {
          holding.sector = sector;
        }
        if (holding.company_name === holding.symbol && companyName !== symbol) {
          holding.company_name = companyName;
        }
      }

      // Check overselling validation for SELL orders
      if (txType === 'SELL') {
        var existingTxs = _transactions.filter(t => t.holding_id === holding.id);
        var curMetrics = window.LM_StockCalculations.calculateHoldingMetrics(existingTxs, null);
        if (qty > curMetrics.quantity) {
          throw new Error(
            'Cannot sell ' + qty + ' shares. You currently own only ' +
            curMetrics.quantity + ' shares of ' + symbol + '.'
          );
        }
      }

      var newTx = {
        id: generateUUID(),
        holding_id: holding.id,
        portfolio_id: port.id,
        user_id: _userId,
        transaction_type: txType,
        quantity: qty,
        price: price,
        brokerage: brokerage,
        taxes: taxes,
        transaction_date: txDate,
        notes: notes,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };

      _transactions.push(newTx);
      saveLocalData();

      // Interlink with LedgerMate Bank Account Transactions
      if (data.linkToBank !== false && window.LM_InterlinkEngine) {
        try {
          var tradeTotal = _round2(qty * price);
          var totalImpact = txType === 'BUY' ? _round2(tradeTotal + brokerage + taxes) : _round2(tradeTotal - brokerage - taxes);
          var acc = data.account || (state?.dropdowns?.accounts?.[0] || 'Bank');
          await window.LM_InterlinkEngine.recordInterlinkedTx({
            sourceModule: window.LM_InterlinkEngine.MODULES.STOCKS,
            sourceId: newTx.id,
            refType: txType === 'BUY' ? window.LM_InterlinkEngine.REF_TYPES.STOCK_BUY : window.LM_InterlinkEngine.REF_TYPES.STOCK_SELL,
            entityName: symbol + ' (' + companyName + ')',
            date: txDate,
            type: txType === 'BUY' ? 'out' : 'in',
            amount: totalImpact,
            category: txType === 'BUY' ? 'Investment' : 'Stock Realization',
            account: acc,
            note: (txType === 'BUY' ? 'Bought ' : 'Sold ') + qty + ' shares of ' + symbol + ' @ ₹' + price + ' (' + exchange + ')',
            extraData: { symbol: symbol, quantity: qty, price: price, brokerage: brokerage, taxes: taxes }
          });
        } catch (ilErr) {
          console.warn('[StockPortfolioService] Failed to record interlinked tx:', ilErr);
        }
      }

      // Register in StockRegistry if new
      if (window.LM_StockRegistry) {
        window.LM_StockRegistry.registerStock({
          symbol: symbol,
          name: companyName,
          exchange: exchange,
          sector: sector
        });
      }

      // Background push to Supabase
      if (isNewHolding) {
        pushToSupabase('stock_holdings', 'insert', holding);
      } else {
        pushToSupabase('stock_holdings', 'update', holding);
      }
      pushToSupabase('stock_transactions', 'insert', newTx);

      // Trigger market price fetch for this symbol
      if (window.LM_MarketDataService) {
        window.LM_MarketDataService.fetchQuote(symbol, exchange, true);
      }

      if (window.LM_Bus) {
        window.LM_Bus.emit('lm:stocks:changed');
        window.LM_Bus.emit('lm:data:changed');
      }

      return { holding: holding, transaction: newTx };
    },

    /**
     * Update an existing transaction
     */
    updateTransaction: async function (txId, data) {
      var txIndex = _transactions.findIndex(t => t.id === txId);
      if (txIndex === -1) throw new Error('Transaction not found');

      var tx = _transactions[txIndex];
      var qty = Number(data.quantity);
      if (!Number.isFinite(qty) || qty <= 0) throw new Error('Quantity must be greater than 0');

      var price = Number(data.price);
      if (!Number.isFinite(price) || price <= 0) throw new Error('Price per share must be greater than 0');

      var brokerage = Math.max(0, Number(data.brokerage) || 0);
      var taxes = Math.max(0, Number(data.taxes) || 0);
      var txDate = data.transaction_date || tx.transaction_date;
      var notes = typeof data.notes === 'string' ? data.notes.trim() : tx.notes;
      var txType = (data.transaction_type || tx.transaction_type || 'BUY').toUpperCase();

      // Temporarily mock updated list to validate total quantity >= 0
      var testList = _transactions.slice();
      testList[txIndex] = Object.assign({}, tx, {
        transaction_type: txType,
        quantity: qty,
        price: price,
        brokerage: brokerage,
        taxes: taxes,
        transaction_date: txDate
      });

      var holdingTxs = testList.filter(t => t.holding_id === tx.holding_id);
      var testMetrics = window.LM_StockCalculations.calculateHoldingMetrics(holdingTxs, null);
      if (testMetrics.quantity < 0) {
        throw new Error('This edit would result in negative stock quantity (' + testMetrics.quantity + ').');
      }

      // Apply update
      tx.transaction_type = txType;
      tx.quantity = qty;
      tx.price = price;
      tx.brokerage = brokerage;
      tx.taxes = taxes;
      tx.transaction_date = txDate;
      tx.notes = notes;
      tx.updated_at = new Date().toISOString();

      saveLocalData();
      pushToSupabase('stock_transactions', 'update', tx);

      if (window.LM_Bus) {
        window.LM_Bus.emit('lm:stocks:changed');
        window.LM_Bus.emit('lm:data:changed');
      }

      return tx;
    },

    /**
     * Delete a single transaction
     */
    deleteTransaction: async function (txId) {
      var txIndex = _transactions.findIndex(t => t.id === txId);
      if (txIndex === -1) throw new Error('Transaction not found');

      var tx = _transactions[txIndex];
      var holdingId = tx.holding_id;

      // Verify that removing this transaction doesn't produce negative quantity for subsequent sells
      var remainingTxs = _transactions.filter(t => t.id !== txId && t.holding_id === holdingId);
      var metrics = window.LM_StockCalculations.calculateHoldingMetrics(remainingTxs, null);
      if (metrics.quantity < 0) {
        throw new Error('Cannot delete this BUY transaction as subsequent SELL orders depend on these shares.');
      }

      _transactions.splice(txIndex, 1);

      // If holding has 0 transactions left, optionally remove the holding record
      if (remainingTxs.length === 0) {
        var hIdx = _holdings.findIndex(h => h.id === holdingId);
        if (hIdx !== -1) {
          var removedH = _holdings.splice(hIdx, 1)[0];
          pushToSupabase('stock_holdings', 'delete', removedH);
        }
      }

      saveLocalData();
      pushToSupabase('stock_transactions', 'delete', { id: txId });

      if (window.LM_Bus) {
        window.LM_Bus.emit('lm:stocks:changed');
        window.LM_Bus.emit('lm:data:changed');
      }

      return true;
    },

    /**
     * Update stock holding details (Company Name, Exchange, Sector, Notes)
     */
    updateHolding: async function (holdingId, updates) {
      var holding = _holdings.find(h => h.id === holdingId);
      if (!holding) throw new Error('Holding not found');

      if (updates.company_name) holding.company_name = updates.company_name.trim();
      if (updates.sector) holding.sector = updates.sector.trim();
      if (updates.exchange) holding.exchange = updates.exchange.toUpperCase().trim();
      if (typeof updates.notes === 'string') holding.notes = updates.notes.trim();
      holding.updated_at = new Date().toISOString();

      saveLocalData();
      pushToSupabase('stock_holdings', 'update', holding);

      // Also register updated info in StockRegistry
      if (window.LM_StockRegistry) {
        window.LM_StockRegistry.registerStock({
          symbol: holding.symbol,
          name: holding.company_name,
          exchange: holding.exchange,
          sector: holding.sector
        });
      }

      if (window.LM_Bus) {
        window.LM_Bus.emit('lm:stocks:changed');
        window.LM_Bus.emit('lm:data:changed');
      }

      return holding;
    },

    /**
     * Delete an entire holding and all its transactions
     */
    deleteHolding: async function (holdingId) {
      var hIdx = _holdings.findIndex(h => h.id === holdingId);
      if (hIdx === -1) throw new Error('Holding not found');

      var holding = _holdings[hIdx];
      _holdings.splice(hIdx, 1);
      _transactions = _transactions.filter(t => t.holding_id !== holdingId);

      saveLocalData();
      pushToSupabase('stock_holdings', 'delete', holding);

      if (window.LM_Bus) {
        window.LM_Bus.emit('lm:stocks:changed');
        window.LM_Bus.emit('lm:data:changed');
      }

      return true;
    },

    /**
     * Get all transactions with stock metadata
     */
    getAllTransactions: function () {
      ensureLocalHydratedSync();
      var port = this.getActivePortfolio();
      if (!port) return [];

      var portTxs = _transactions.filter(t => t.portfolio_id === port.id);
      var holdingMap = {};
      _holdings.forEach(h => { holdingMap[h.id] = h; });

      return portTxs.map(function (tx) {
        var h = holdingMap[tx.holding_id] || {};
        var gross = (Number(tx.quantity) || 0) * (Number(tx.price) || 0);
        var charges = (Number(tx.brokerage) || 0) + (Number(tx.taxes) || 0);
        var net = tx.transaction_type === 'BUY' ? (gross + charges) : (gross - charges);

        return {
          id: tx.id,
          holding_id: tx.holding_id,
          portfolio_id: tx.portfolio_id,
          symbol: h.symbol || 'UNKNOWN',
          company_name: h.company_name || h.symbol || 'Unknown Stock',
          exchange: h.exchange || 'NSE',
          sector: h.sector || 'General',
          transaction_type: tx.transaction_type,
          quantity: Number(tx.quantity),
          price: Number(tx.price),
          brokerage: Number(tx.brokerage || 0),
          taxes: Number(tx.taxes || 0),
          gross_amount: Math.round(gross * 100) / 100,
          net_amount: Math.round(net * 100) / 100,
          transaction_date: tx.transaction_date,
          notes: tx.notes || '',
          created_at: tx.created_at
        };
      }).sort(function (a, b) {
        return new Date(b.transaction_date).getTime() - new Date(a.transaction_date).getTime();
      });
    },

    /**
     * Get transactions for a specific holding
     */
    getTransactionsForHolding: function (holdingId) {
      if (!holdingId) return [];
      var all = this.getAllTransactions();
      return all.filter(t => t.holding_id === holdingId);
    },

    /**
     * Get flattened holdings list with quantity, avgBuyPrice, currentPrice, holdingPeriodDays, buyDate, realizedPnL
     * Used by FinancialReportingEngine, TaxIntelligence, CommandPalette, and ModuleHubUI.
     */
    getHoldings: function () {
      var list = this.getHoldingsWithMetrics() || [];
      return list.map(function (h) {
        var m = h.metrics || {};
        var txs = Array.isArray(h.transactions) ? h.transactions : [];
        var firstBuy = txs
          .filter(function (t) { return (t.transaction_type || t.type || '').toUpperCase() === 'BUY' && t.transaction_date; })
          .sort(function (a, b) { return String(a.transaction_date).localeCompare(String(b.transaction_date)); })[0];
        var buyDate = firstBuy ? firstBuy.transaction_date : (h.created_at ? String(h.created_at).slice(0, 10) : '');
        var holdingDays = buyDate ? Math.max(0, Math.floor((Date.now() - new Date(buyDate).getTime()) / 86400000)) : 0;
        return {
          id: h.id,
          symbol: h.symbol,
          name: h.company_name || h.symbol,
          company_name: h.company_name || h.symbol,
          exchange: h.exchange,
          sector: h.sector,
          quantity: m.quantity || 0,
          qty: m.quantity || 0,
          avgBuyPrice: m.averageBuyPrice || 0,
          avg_price: m.averageBuyPrice || 0,
          buyPrice: m.averageBuyPrice || 0,
          currentPrice: m.currentPrice || m.averageBuyPrice || 0,
          ltp: m.currentPrice || 0,
          currentValue: m.currentValue || 0,
          investedAmount: m.investedAmount || 0,
          unrealizedPnL: m.unrealizedPL || 0,
          realizedPnL: m.realizedPL || 0,
          holdingPeriodDays: holdingDays,
          buyDate: buyDate,
          isOpen: !!m.isOpen
        };
      });
    },

    /**
     * Get portfolio summary metrics
     */
    getPortfolioSummary: function () {
      var holdingsWithMetrics = this.getHoldingsWithMetrics();
      return window.LM_StockCalculations.calculatePortfolioSummary(holdingsWithMetrics);
    },

    /**
     * Refresh market quotes for all active holdings
     */
    refreshMarketQuotes: async function (force) {
      if (!window.LM_MarketDataService) return {};
      var portHoldings = this.getHoldingsWithMetrics();
      if (!portHoldings || portHoldings.length === 0) return {};

      var items = portHoldings.map(h => ({ symbol: h.symbol, exchange: h.exchange }));
      var quotes = await window.LM_MarketDataService.fetchBatchQuotes(items, force);

      if (window.LM_Bus) {
        window.LM_Bus.emit('lm:stocks:quotes_updated', quotes);
      }

      return quotes;
    },

    /**
     * Export all stock portfolio data for backups
     */
    exportData: function () {
      return {
        portfolios: _portfolios || [],
        activePortfolioId: _activePortfolioId,
        holdings: _holdings || [],
        transactions: _transactions || []
      };
    },

    /**
     * Import stock portfolio data from backup
     */
    importData: async function (data) {
      if (!data || typeof data !== 'object') return false;
      if (Array.isArray(data.portfolios)) _portfolios = data.portfolios;
      if (data.activePortfolioId) _activePortfolioId = data.activePortfolioId;
      if (Array.isArray(data.holdings)) _holdings = data.holdings;
      if (Array.isArray(data.transactions)) _transactions = data.transactions;
      saveLocalData();
      if (window.LM_Bus) {
        window.LM_Bus.emit('lm:stocks:changed');
        if (!window.LM_CloudSync || !window.LM_CloudSync.isImporting || !window.LM_CloudSync.isImporting()) {
          window.LM_Bus.emit('lm:data:changed');
        }
      }
      return true;
    }
  };

  if (typeof window !== 'undefined') {
    if (window.LM_Bus) {
      window.LM_Bus.on('lm:auth:login', function (ev) {
        var uid = ev?.user?.id || (window.LM_Auth && window.LM_Auth.getCurrentUserId ? window.LM_Auth.getCurrentUserId() : null) || 'guest';
        LM_StockPortfolioService.init(uid);
      });
      window.LM_Bus.on('lm:auth:logout', function () {
        _userId = 'guest';
        _portfolios = [];
        _holdings = [];
        _transactions = [];
        _activePortfolioId = null;
        _initialized = false;
        _initPromise = null;
        _initUid = null;
      });
    }
  }

  window.LM_StockPortfolioService = LM_StockPortfolioService;
})();

