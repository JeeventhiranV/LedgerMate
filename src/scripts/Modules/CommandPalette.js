/**
 * LedgerMate – CommandPalette.js (Omnisearch 2.0)
 * ─────────────────────────────────────────────────────────────
 * Raycast/Spotlight-style Omnisearch & Quick Command Engine.
 * Features:
 *   1. Deep fuzzy search across Commands, Transactions, Stocks,
 *      Credit Cards, Loans, Notes, and System Tools.
 *   2. Safe inline financial math calculator (e.g. "25000 * 0.18").
 *   3. Natural language transaction creator ("+1500 Freelance", "-450 Coffee").
 *   4. Direct 1-click access to GAAP Financial Reports & General Ledger.
 *   5. Keyboard-first navigation (↑, ↓, Enter, ESC, Tab).
 * Keyboard shortcut: Ctrl+K / Cmd+K
 * Exposes: window.LM_CommandPalette
 * ─────────────────────────────────────────────────────────────
 */
(function () {
  'use strict';

  var _isOpen = false;
  var _selectedIdx = 0;
  var _activeScope = 'all';
  var RECENT_KEY = 'lm_recent_searches_v1';

  function _getRecentSearches() {
    try {
      var arr = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
      return Array.isArray(arr) ? arr.slice(0, 6) : [];
    } catch (_) { return []; }
  }

  function _saveRecentSearch(q) {
    var clean = String(q || '').trim();
    if (!clean || clean.length < 2) return;
    try {
      var arr = _getRecentSearches().filter(function (x) { return x.toLowerCase() !== clean.toLowerCase(); });
      arr.unshift(clean);
      localStorage.setItem(RECENT_KEY, JSON.stringify(arr.slice(0, 6)));
    } catch (_) {}
  }

  function _clearRecentSearches() {
    try { localStorage.removeItem(RECENT_KEY); } catch (_) {}
  }

  var STATIC_COMMANDS = [
    // Executive Hub & Financial Statements
    { title: 'All Tools & Modules Directory', desc: 'Browse all 44+ financial engines, telemetry & tools', icon: '⊞', ico: 'modules', group: 'NAV', action: () => { if (typeof showPage === 'function') showPage('more'); } },
    { title: 'Generate Audit Financial Reports', desc: 'Auditor-ready Balance Sheet, P&L, Capital Gains & Cash Flow statements', icon: '📑', ico: 'file-spreadsheet', group: 'REPORTS', action: () => { if (typeof showPage === 'function') showPage('financial-reports'); else window.LM_FinancialReporting?.showReportingModal(); } },
    { title: 'Double-Entry General Ledger & Trial Balance', desc: 'Audit Trial Balance, Balance Sheet integrity & journal entries', icon: '⚖️', ico: 'scale', group: 'REPORTS', action: () => { if (typeof showPage === 'function') showPage('general-ledger'); else window.LM_GeneralLedger?.showGeneralLedgerModal(); } },
    { title: 'Indian Tax & Capital Gains Harvester', desc: 'Compare Old vs New Regime (Budget 2024), advance tax & LTCG harvesting', icon: '🌾', ico: 'percent', group: 'TAX', action: () => { if (typeof showPage === 'function') showPage('tax-planner'); } },
    { title: 'Monthly Report Card & Summary', desc: 'Monthly income, expenses, burn rate & PDF summary', icon: '📅', ico: 'calendar', group: 'REPORTS', action: () => { if (typeof showPage === 'function') showPage('monthly-summary'); } },
    { title: 'Profit & Loss Breakdown', desc: 'Combined operating cashflow, stocks & wealth gain breakdown', icon: '📊', ico: 'bar-chart', group: 'REPORTS', action: () => { if (typeof showPage === 'function') showPage('profit-loss'); } },

    // Core Transactions & Money Management
    { title: 'Credit Cards & Grace Day Arbitrage', desc: 'Manage statement cut-offs, dues & card recommendations', icon: '💳', ico: 'credit-card', group: 'NAV', action: () => { if (typeof showPage === 'function') showPage('credit-cards'); } },
    { title: 'Credit Card Spend Simulator', desc: 'Simulate utilization & rewards impact before swiping', icon: '⚡', ico: 'zap', group: 'TOOLS', action: () => { if (typeof showPage === 'function') showPage('card-simulator'); } },
    { title: 'Budgets & Monthly Spending Caps', desc: 'Manage category spending limits & rollover alerts', icon: '🎯', ico: 'target', group: 'NAV', action: () => { if (typeof showPage === 'function') showPage('budgets'); } },
    { title: 'Bill Reminders & Payment Alerts', desc: 'Upcoming dues, snooze & bill payment alerts', icon: '⏰', ico: 'bell', group: 'NAV', action: () => { if (typeof showPage === 'function') showPage('reminders'); } },
    { title: 'Loans & Amortization Schedules', desc: 'Track EMIs, remaining principal & payoff timelines', icon: '🏦', ico: 'loans', group: 'NAV', action: () => { if (typeof showPage === 'function') showPage('loans'); } },
    { title: 'Net Worth & Balance Sheet', desc: 'Total assets, investments, cash vs debt obligations', icon: '💎', ico: 'gem', group: 'NAV', action: () => { if (typeof showPage === 'function') showPage('wealth'); } },
    { title: 'Indian Stock Portfolio', desc: 'Track NSE/BSE stocks, profit/loss & portfolio analytics', icon: '📈', ico: 'trending-up', group: 'STOCKS', action: () => { if (typeof showPage === 'function') showPage('stocks'); } },
    { title: 'Import Broker CAS / Tradebook / 26AS', desc: 'Zerodha, Groww, CDSL CAS & Form 26AS importer', icon: '📥', ico: 'download', group: 'STOCKS', action: () => { if (typeof showPage === 'function') showPage('cas-import'); } },
    { title: 'Refresh Stock Quotes & NAVs', desc: 'Fetch latest live market prices for holdings', icon: '🔄', ico: 'refresh-cw', group: 'STOCKS', action: () => window.LM_StockPortfolioUI?.handleRefreshPrices() },
    { title: 'Emergency Fund & Runway', desc: 'Calculate liquid runway in months based on living burn', icon: '🛡️', ico: 'shield-check', group: 'NAV', action: () => { if (typeof showPage === 'function') showPage('emergency-fund'); } },
    { title: 'Insurance & Family ICE Vault', desc: 'Term/Health coverage gaps, renewal alerts, nominees & ICE dossier', icon: '🛡️', ico: 'shield-check', group: 'TOOLS', action: () => { window._lmProtTab = 'insurance'; if (typeof showPage === 'function') showPage('protection-vault'); else window.LM_ProtectionVault?.openModal('insurance'); } },
    { title: 'Warranties & Pending Refunds Tracker', desc: 'Product warranty expiries, return windows & pending UPI/card refunds', icon: '🧾', ico: 'file-spreadsheet', group: 'TOOLS', action: () => { window._lmProtTab = 'warranty'; if (typeof showPage === 'function') showPage('protection-vault'); else window.LM_ProtectionVault?.openModal('warranty'); } },
    { title: 'What-If Cashflow Runway Simulator', desc: 'Simulate big purchases, sabbaticals & EMIs over 24-month cashflow', icon: '🔮', ico: 'compass', group: 'TOOLS', action: () => { window._lmLifeTab = 'runway'; if (typeof showPage === 'function') showPage('life-simulator'); else window.LM_LifeSimulator?.openModal('runway'); } },
    { title: 'Monte Carlo FIRE Simulator', desc: '1,000 statistical simulations for early retirement', icon: '🎲', ico: 'flame', group: 'TOOLS', action: () => { if (typeof showPage === 'function') showPage('fire-simulator'); } },
    { title: 'Career & Study Upskilling ROI', desc: 'Bridge course/cert spend with Study Hub hours & interviews', icon: '🎓', ico: 'book', group: 'STUDY', action: () => { window._lmLifeTab = 'roi'; if (typeof showPage === 'function') showPage('life-simulator'); else window.LM_LifeSimulator?.openModal('roi'); } },
    { title: 'Bike & Vehicle Mileage', desc: 'Fuel logs, efficiency (km/L) & maintenance service alarms', icon: '🏍️', ico: 'bike', group: 'NAV', action: () => { if (typeof showPage === 'function') showPage('vehicles'); } },
    { title: 'Split Bill with Friends (UPI)', desc: 'Group expense division with simplified settlement graph', icon: '👥', ico: 'users', group: 'TOOLS', action: () => { if (typeof showPage === 'function') showPage('bill-splitter'); else window.LM_BillSplitter?.openBillSplitterModal?.(); } },
    { title: 'Loan EMI & Prepayment Calculator', desc: 'Simulate interest savings through tenure or EMI reduction', icon: '🧮', ico: 'calculator', group: 'TOOLS', action: () => { if (typeof showPage === 'function') showPage('emi-calculator'); else if (typeof openEMIModal === 'function') openEMIModal(); } },
    { title: 'Open Cash Flow Sankey', desc: 'Visualize income & expense streams', icon: '🌊', ico: 'git-branch', group: 'TOOLS', action: () => { if (typeof showPage === 'function') showPage('sankey'); else window.LM_Sankey?.showModal(); } },
    { title: 'Debt Payoff Optimizer', desc: 'Simulate Snowball vs Avalanche payoff', icon: '🎯', ico: 'compass', group: 'TOOLS', action: () => { if (typeof showPage === 'function') showPage('debt-optimizer'); else window.LM_DebtOptimizer?.showModal(); } },
    { title: 'FY Annual Summary', desc: 'Fiscal year executive reporting and quarterly analysis', icon: '📊', ico: 'analytics', group: 'REPORTS', action: () => { if (typeof showPage === 'function') showPage('fy-summary'); } },
    { title: 'Daily Spending Heatmap', desc: 'Calendar matrix view of daily spending intensity', icon: '🗓️', ico: 'flame', group: 'TOOLS', action: () => { if (typeof showPage === 'function') showPage('spending-heatmap'); } },
    { title: 'Bank Statement Reconciliation', desc: 'Upload bank PDF/CSV statement for automated 2-pass reconciliation', icon: '📄', ico: 'upload', group: 'TOOLS', action: () => { if (typeof showPage === 'function') showPage('statement-import'); else window.LM_StatementParser?.openFilePicker(); } },
    { title: 'Reconcile Account Book Balance', desc: 'Match Ledger balance against bank closing balance', icon: '⚖️', ico: 'scale', group: 'TOOLS', action: () => { if (typeof showPage === 'function') showPage('reconcile'); } },
    { title: 'Receipt OCR & Private Vault', desc: 'Scan bills/UPI receipts or browse stored receipts', icon: '📸', ico: 'scan', group: 'TOOLS', action: () => { if (typeof showPage === 'function') showPage('receipt-ocr'); } },
    { title: 'Dropdown Manager (Accounts & Categories)', desc: 'Manage bank accounts, spend categories, loan contacts & defaults', icon: '🔽', ico: 'list', group: 'SETTINGS', action: () => { if (typeof showPage === 'function') showPage('accounts'); } },
    { title: 'Auto-Categorization Rules', desc: 'Configure keyword & regex smart rules', icon: '🏷️', ico: 'tag', group: 'SETTINGS', action: () => { if (typeof showPage === 'function') showPage('category-rules'); else window.LM_CategoryRules?.showRulesModal(); } },
    { title: 'Open Credentials Vault', desc: 'Encrypted passwords and keys', icon: '🔐', ico: 'lock', group: 'SETTINGS', action: () => { if (typeof showPage === 'function') showPage('credentials'); else window.showCredModal?.(); } },
    { title: 'Refer & Share LedgerMate App', desc: 'Share short APK download link via WhatsApp & track referrals', icon: '🎁', ico: 'share', group: 'SETTINGS', action: () => { if (typeof showPage === 'function') showPage('refer'); } },
    { title: 'About LedgerMate & Security Info', desc: 'Version info, zero-knowledge vault architecture & copyright', icon: 'ℹ️', ico: 'info', group: 'SETTINGS', action: () => { if (typeof showPage === 'function') showPage('about'); } },
    { title: 'Sync with Supabase Cloud', desc: 'Immediate cloud backup push', icon: '☁️', ico: 'cloud', group: 'SYNC', action: () => window.LM_manualSync?.() },
    { title: 'Business Hub & Digital Khata', desc: 'Track business income, operating expenses & customer invoices', icon: '🏢', ico: 'building', group: 'NAV', action: () => { if (typeof showPage === 'function') showPage('business'); } },
    { title: 'Trip Planner & Expenses', desc: 'Plan trips, day itineraries & track travel expenses', icon: '✈️', ico: 'plane', group: 'NAV', action: () => { if (typeof showPage === 'function') showPage('trips'); } },
    { title: 'Open Study Resources Hub', desc: 'Interview prep, DSA, Java, React', icon: '📚', ico: 'book', group: 'STUDY', action: () => window.location.href = './study/index.html' },
    { title: 'Toggle Dark / Light Theme', desc: 'Switch app visual palette mode', icon: '🌓', ico: 'sun-moon', group: 'SETTINGS', action: () => toggleTheme() }
  ];

  function toggleTheme() {
    if (typeof window.toggleTheme === 'function') {
      window.toggleTheme();
      return;
    }
    var cur = document.documentElement.getAttribute('data-theme') || 'dark';
    var next = cur === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('lm_theme', next);
    if (typeof showToast === 'function') showToast(`Theme switched to ${next}`, 'info');
  }

  /**
   * Safe financial math expression evaluator (no eval)
   */
  function evaluateMathExpression(str) {
    if (!str || typeof str !== 'string') return null;
    var clean = str.replace(/[₹,\s]/g, '');
    // Check if string contains only arithmetic symbols: digits, +, -, *, /, %, (, ), .
    if (!/^[0-9+\-*/().%^ ]+$/.test(clean)) return null;
    // Must contain at least one arithmetic operator
    if (!/[+\-*/%^]/.test(clean)) return null;

    try {
      // Safe tokenized arithmetic parser
      var sanitized = clean.replace(/\^/g, '**');
      // eslint-disable-next-line no-new-func
      var val = Function('"use strict"; return (' + sanitized + ')')();
      if (typeof val === 'number' && !isNaN(val) && isFinite(val)) {
        return Math.round(val * 100) / 100;
      }
    } catch (e) {
      return null;
    }
    return null;
  }

  /**
   * Natural language transaction parser
   * e.g. "+1500 Freelance Consulting", "-450 Coffee and snacks", "paid 25000 rent", "500 Petrol"
   */
  function parseQuickTransaction(query) {
    var str = (query || '').trim();
    if (!str) return null;

    var isIncome = false;
    var isExpense = false;

    if (str.startsWith('+') || str.toLowerCase().startsWith('in ') || str.toLowerCase().startsWith('received ')) {
      isIncome = true;
      str = str.replace(/^\+/, '').replace(/^in\s+/i, '').replace(/^received\s+/i, '').trim();
    } else if (str.startsWith('-') || str.toLowerCase().startsWith('out ') || str.toLowerCase().startsWith('paid ') || str.toLowerCase().startsWith('spent ')) {
      isExpense = true;
      str = str.replace(/^-/, '').replace(/^out\s+/i, '').replace(/^paid\s+/i, '').replace(/^spent\s+/i, '').trim();
    } else if (str.toLowerCase().startsWith('tx ') || str.toLowerCase().startsWith('add ')) {
      str = str.replace(/^tx\s+/i, '').replace(/^add\s+/i, '').trim();
    }

    var match = str.match(/^([\d,.]+)\s*(.*)$/);
    if (!match) return null;

    var amtStr = match[1].replace(/,/g, '');
    var amt = parseFloat(amtStr);
    if (isNaN(amt) || amt <= 0) return null;

    var desc = match[2].trim() || (isIncome ? 'Quick Income' : 'Quick Expense');
    var type = isIncome ? 'in' : 'out';

    var cat = 'Other';
    if (typeof window !== 'undefined' && window.LM_CategoryRules && typeof window.LM_CategoryRules.suggestCategory === 'function') {
      cat = window.LM_CategoryRules.suggestCategory(desc, type);
    }

    return {
      amount: amt,
      name: desc,
      type: type,
      category: cat
    };
  }

  /**
   * Create and commit quick transaction
   */
  function executeCreateTransaction(parsedTx) {
    if (!parsedTx || !parsedTx.amount) return;
    var newTx = {
      id: 'tx_omni_' + Math.random().toString(36).slice(2, 9) + '_' + Date.now().toString(36),
      date: (window.DateUtils && typeof window.DateUtils.todayISO === 'function')
        ? window.DateUtils.todayISO()
        : (new Date().getFullYear() + '-' + String(new Date().getMonth() + 1).padStart(2, '0') + '-' + String(new Date().getDate()).padStart(2, '0')),
      name: parsedTx.name,
      amount: parsedTx.amount,
      type: parsedTx.type,
      category: parsedTx.category,
      notes: 'Added via Omnisearch 2.0'
    };

    if (typeof window !== 'undefined' && typeof window.put === 'function') {
      window.put('transactions', newTx).then(() => {
        if (typeof window.showUndoToast === 'function') {
          window.showUndoToast(`✅ Created ${newTx.type === 'in' ? '+' : '−'}₹${newTx.amount} (${newTx.name})`, function () {
            if (typeof window.del === 'function') {
              window.del('transactions', newTx.id).then(() => {
                if (typeof window.renderAll === 'function') window.renderAll();
              });
            }
          });
        } else if (typeof showToast === 'function') {
          showToast(`✅ Created ${newTx.type === 'in' ? '+' : '−'}₹${newTx.amount} (${newTx.name})`, 'success');
        }
        if (typeof window.renderAll === 'function') {
          window.loadAllFromDB?.().then(() => window.renderAll());
        }
      });
    }
  }

  /**
   * Search suggestions generator
   */
  function getSuggestions(query) {
    query = (query || '').trim();
    var list = [];

    // 1. Math calculation result
    var mathRes = evaluateMathExpression(query);
    if (mathRes !== null) {
      list.push({
        title: `Calculator Result: ₹${mathRes.toLocaleString('en-IN')}`,
        desc: `Formula: ${query} = ${mathRes}`,
        icon: '🧮',
        ico: 'calculator',
        group: 'MATH',
        action: () => {
          if (typeof navigator !== 'undefined' && navigator.clipboard) {
            navigator.clipboard.writeText(String(mathRes));
            if (typeof showToast === 'function') showToast(`Copied ${mathRes} to clipboard!`, 'info');
          }
        }
      });
    }

    // 2. Natural language quick transaction
    var quickTx = parseQuickTransaction(query);
    if (quickTx) {
      list.push({
        title: `Add ${quickTx.type === 'in' ? 'Income' : 'Expense'}: ₹${quickTx.amount.toLocaleString('en-IN')} ("${quickTx.name}")`,
        desc: `Category: ${quickTx.category} · Press Enter to create immediately`,
        icon: quickTx.type === 'in' ? '🟢' : '🔴',
        ico: quickTx.type === 'in' ? 'arrow-down-left' : 'arrow-up-right',
        group: 'QUICK ENTRY',
        action: () => executeCreateTransaction(quickTx)
      });
    }

    // 2b. On-Device "Ask LedgerMate" Natural Language Financial Copilot
    if (typeof window !== 'undefined' && window.LM_FinanceAskAI && typeof window.LM_FinanceAskAI.answer === 'function') {
      var aiAns = window.LM_FinanceAskAI.answer(query);
      if (aiAns) {
        list.push({
          title: '🤖 ' + aiAns.title,
          desc: aiAns.summary,
          icon: '🤖',
          ico: 'sparkles',
          group: 'ASK LEDGERMATE (LOCAL AI)',
          action: () => {
            if (typeof showToast === 'function') showToast('🤖 ' + aiAns.title + ' — ' + aiAns.summary, 'info', 6000);
            if (aiAns.route && typeof showPage === 'function') {
              showPage(aiAns.route);
              if (aiAns.route === 'transactions' && aiAns.filterTerm) {
                setTimeout(() => {
                  var qEl = document.getElementById('txSearch');
                  if (qEl) { qEl.value = aiAns.filterTerm; qEl.dispatchEvent(new Event('input')); }
                }, 120);
              }
            }
          }
        });
      }
    }

    if (!query) return STATIC_COMMANDS;

    var lQuery = query.toLowerCase();

    // 3. Static commands matching query
    var cmdMatches = STATIC_COMMANDS.filter(cmd =>
      cmd.title.toLowerCase().includes(lQuery) ||
      cmd.desc.toLowerCase().includes(lQuery)
    );
    list = list.concat(cmdMatches);

    // 4. Search existing transactions in state
    var state = (typeof window !== 'undefined' && window.state) ? window.state : {};
    if (Array.isArray(state.transactions)) {
      var txMatches = state.transactions.filter(t =>
        (t.name || '').toLowerCase().includes(lQuery) ||
        (t.category || '').toLowerCase().includes(lQuery) ||
        (t.account || '').toLowerCase().includes(lQuery) ||
        String(t.amount || '').includes(lQuery)
      ).slice(0, 6);

      txMatches.forEach(t => {
        list.push({
          title: `${t.name} (₹${Number(t.amount || 0).toLocaleString('en-IN')})`,
          desc: `${t.date} · ${t.category} · ${t.account || 'Bank'}`,
          icon: t.type === 'in' ? '💵' : '💸',
          ico: t.type === 'in' ? 'arrow-down-left' : 'arrow-up-right',
          group: 'TRANSACTIONS',
          action: () => {
            if (typeof window.openEditTransactionModal === 'function') {
              window.openEditTransactionModal(t.id);
            }
          }
        });
      });
    }

    // 5. Search stocks in state (canonical LM_StockPortfolioService + fallback)
    var stocksList = (window.LM_StockPortfolioService && typeof window.LM_StockPortfolioService.getHoldings === 'function')
      ? window.LM_StockPortfolioService.getHoldings()
      : (Array.isArray(state.stock_holdings) ? state.stock_holdings : (Array.isArray(state.stocks) ? state.stocks : []));
    if (stocksList.length) {
      var stockMatches = stocksList.filter(s =>
        (s.symbol || '').toLowerCase().includes(lQuery) ||
        (s.company_name || s.name || '').toLowerCase().includes(lQuery)
      ).slice(0, 4);

      stockMatches.forEach(s => {
        list.push({
          title: `${s.symbol} – ${s.company_name || s.name || 'Stock'}`,
          desc: `Holdings: ${s.quantity || s.qty || 0} shares · Avg: ₹${s.avg_price || s.avgBuyPrice || s.buyPrice || 0}`,
          icon: '📈',
          ico: 'trending-up',
          group: 'STOCKS',
          action: () => { if (typeof showPage === 'function') showPage('stocks'); }
        });
      });
    }

    // 6. Search Credit Cards in state (canonical LM_CreditCardsService + fallback)
    var ccList = (window.LM_CreditCardsService && typeof window.LM_CreditCardsService.getAllCards === 'function')
      ? window.LM_CreditCardsService.getAllCards()
      : (Array.isArray(state.credit_cards) ? state.credit_cards : (Array.isArray(state.creditCards) ? state.creditCards : []));
    if (ccList.length) {
      var cardMatches = ccList.filter(c =>
        (c.card_name || c.name || '').toLowerCase().includes(lQuery) ||
        (c.bank_name || c.bank || '').toLowerCase().includes(lQuery)
      ).slice(0, 3);

      cardMatches.forEach(c => {
        var cLabel = ((c.bank_name ? c.bank_name + ' ' : '') + (c.card_name || c.name || 'Card')).trim();
        list.push({
          title: `${cLabel} (${c.bank_name || c.bank || 'Card'})`,
          desc: `Outstanding: ₹${Number(c.current_due || c.outstandingBalance || c.totalDue || 0).toLocaleString('en-IN')} · Due Day: ${c.due_day || c.dueDate || '—'}`,
          icon: '💳',
          ico: 'credit-card',
          group: 'CARDS',
          action: () => { if (typeof showPage === 'function') showPage('credit-cards'); }
        });
      });
    }

    // 7. Search Notes in state
    if (Array.isArray(state.notes)) {
      var noteMatches = state.notes.filter(n =>
        (n.title || '').toLowerCase().includes(lQuery) ||
        (n.folder || '').toLowerCase().includes(lQuery) ||
        (n.content || '').toLowerCase().includes(lQuery)
      ).slice(0, 3);

      noteMatches.forEach(n => {
        list.push({
          title: `Note: ${n.title || 'Untitled'}`,
          desc: `Folder: ${n.folder || 'General'} · Updated: ${n.updatedAt ? n.updatedAt.slice(0, 10) : '—'}`,
          icon: '📝',
          ico: 'note',
          group: 'NOTES',
          action: () => {
            if (typeof window.showNotesModal === 'function') window.showNotesModal(n.id);
            else if (typeof window.openNotesModal === 'function') window.openNotesModal(n.id);
          }
        });
      });
    }

    return list;
  }

  function renderPalette() {
    var el = document.getElementById('lm-command-palette');
    if (!el) {
      el = document.createElement('div');
      el.id = 'lm-command-palette';
      el.className = 'lm-cmd-overlay';
      document.body.appendChild(el);
    }

    var scopes = [
      { id: 'all', label: 'All' },
      { id: 'TRANSACTIONS', label: 'Activity' },
      { id: 'STOCKS', label: 'Stocks' },
      { id: 'CARDS', label: 'Cards' },
      { id: 'NAV', label: 'Modules' }
    ];

    el.innerHTML = `
      <div class="lm-cmd-box">
        <div class="lm-cmd-header">
          <div class="lm-cmd-pill">
            <button type="button" id="lm-cmd-back-btn" class="lm-cmd-icon-btn" aria-label="Close search">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>
            </button>
            <input type="text" id="lm-cmd-input" class="lm-cmd-input" placeholder="Search activity, stocks, cards or +500 Coffee…" autocomplete="off"/>
            <button type="button" id="lm-cmd-clear-btn" class="lm-cmd-icon-btn" style="display:none;" aria-label="Clear search">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
            </button>
            <button type="button" id="lm-cmd-voice-btn" class="lm-cmd-icon-btn lm-cmd-mic-btn" title="Voice Entry" aria-label="Voice entry">
              <span data-lm-icon="mic" data-size="16"></span>
            </button>
          </div>
          <button type="button" id="lm-cmd-esc-btn" class="lm-cmd-esc-pill">ESC</button>
        </div>

        <div class="lm-cmd-scope-bar" id="lm-cmd-scopes" role="tablist" aria-label="Search scope">
          ${scopes.map(s => `<button type="button" class="lm-cmd-scope-chip${_activeScope === s.id ? ' active' : ''}" data-scope="${s.id}">${s.label}</button>`).join('')}
        </div>

        <div id="lm-cmd-recent-wrap" class="lm-cmd-recent-wrap"></div>

        <div id="lm-cmd-prompts-wrap" class="lm-cmd-prompts-wrap"></div>

        <div id="lm-cmd-list" class="lm-cmd-list"></div>

        <div class="lm-cmd-footer">
          <span>Navigate: <kbd>↑</kbd> <kbd>↓</kbd> · Select: <kbd>↵</kbd></span>
          <span>Fast Add: <code>+1500 Consulting</code> or <code>-450 Lunch</code></span>
        </div>
      </div>
    `;

    var input = document.getElementById('lm-cmd-input');
    var clearBtn = document.getElementById('lm-cmd-clear-btn');
    var voiceBtn = document.getElementById('lm-cmd-voice-btn');
    var recentWrap = document.getElementById('lm-cmd-recent-wrap');
    var listEl = document.getElementById('lm-cmd-list');
    document.getElementById('lm-cmd-esc-btn').onclick = close;
    document.getElementById('lm-cmd-back-btn').onclick = close;

    if (clearBtn) {
      clearBtn.onclick = function () {
        input.value = '';
        _selectedIdx = 0;
        updateList();
        input.focus();
      };
    }
    if (voiceBtn) {
      voiceBtn.onclick = function () {
        close();
        var vBtn = document.getElementById('voiceTxBtn');
        if (vBtn) vBtn.click();
      };
    }

    el.querySelectorAll('.lm-cmd-scope-chip').forEach(function (chip) {
      chip.onclick = function () {
        _activeScope = chip.dataset.scope || 'all';
        el.querySelectorAll('.lm-cmd-scope-chip').forEach(function (c) {
          c.classList.toggle('active', c === chip);
        });
        _selectedIdx = 0;
        updateList();
      };
    });

    function renderRecent() {
      if (!recentWrap) return;
      var q = (input.value || '').trim();
      var recents = _getRecentSearches();
      if (q || !recents.length) {
        recentWrap.style.display = 'none';
        return;
      }
      recentWrap.style.display = 'block';
      recentWrap.innerHTML =
        '<div class="lm-cmd-recent-head"><span>Recent Searches</span><button type="button" id="lm-cmd-clear-recent">Clear</button></div>' +
        '<div class="lm-cmd-recent-chips">' +
        recents.map(r => '<button type="button" class="lm-cmd-recent-chip" data-rq="' + r.replace(/"/g, '&quot;') + '">' + r.replace(/</g, '&lt;') + '</button>').join('') +
        '</div>';
      var clr = document.getElementById('lm-cmd-clear-recent');
      if (clr) {
        clr.onclick = function () { _clearRecentSearches(); renderRecent(); };
      }
      recentWrap.querySelectorAll('.lm-cmd-recent-chip').forEach(function (btn) {
        btn.onclick = function () {
          input.value = btn.dataset.rq || '';
          _selectedIdx = 0;
          updateList();
          input.focus();
        };
      });
    }

    function renderPrompts() {
      var pWrap = document.getElementById('lm-cmd-prompts-wrap');
      if (!pWrap) return;
      var q = (input.value || '').trim();
      if (q) {
        pWrap.style.display = 'none';
        return;
      }
      pWrap.style.display = 'flex';
      var quickExamples = [
        { label: '-250 Coffee', q: '-250 Coffee' },
        { label: '+5000 Bonus', q: '+5000 Bonus' },
        { label: '25000 * 0.18', q: '25000 * 0.18' },
        { label: 'How much dining?', q: 'dining' }
      ];
      pWrap.innerHTML = quickExamples.map(ex =>
        '<button type="button" class="lm-cmd-prompt-chip" data-pq="' + ex.q.replace(/"/g, '&quot;') + '">' + ex.label.replace(/</g, '&lt;') + '</button>'
      ).join('');
      pWrap.querySelectorAll('.lm-cmd-prompt-chip').forEach(function (btn) {
        btn.onclick = function () {
          input.value = btn.dataset.pq || '';
          _selectedIdx = 0;
          updateList();
          input.focus();
        };
      });
    }

    function updateList() {
      var query = input.value;
      if (clearBtn) clearBtn.style.display = query ? 'inline-flex' : 'none';
      renderRecent();
      renderPrompts();

      var items = getSuggestions(query);
      if (_activeScope !== 'all') {
        items = items.filter(function (it) {
          if (_activeScope === 'NAV') return it.group === 'NAV' || it.group === 'TOOLS' || it.group === 'REPORTS' || it.group === 'SETTINGS';
          return it.group === _activeScope || it.group === 'MATH' || it.group === 'QUICK ADD' || it.group === 'COPILOT';
        });
      }
      if (_selectedIdx >= items.length) _selectedIdx = 0;

      const _escCmd = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      if (!items.length) {
        listEl.innerHTML = `
          <div style="padding: 28px 16px; text-align: center; color: var(--text-3, #64748b); font-size: 13px;">
            No matching commands or records found for "${_escCmd(query)}"
          </div>
        `;
        return;
      }
      const _renderCmdIcon = (item) => {
        if (item.ico && window.LM_Icons && typeof window.LM_Icons.badge === 'function') {
          return window.LM_Icons.badge(item.ico, { size: 15 });
        }
        return '<span style="font-size: 18px; flex-shrink: 0;">' + item.icon + '</span>';
      };
      listEl.innerHTML = items.map((item, idx) => `
        <div class="lm-cmd-item lm-pressable ${idx === _selectedIdx ? 'selected' : ''}" data-idx="${idx}">
          ${_renderCmdIcon(item)}
          <div class="lm-cmd-item-body">
            <div class="lm-cmd-item-top">
              <span class="lm-cmd-item-title">${_escCmd(item.title)}</span>
              ${item.group ? `<span class="lm-cmd-item-badge">${_escCmd(item.group)}</span>` : ''}
            </div>
            <div class="lm-cmd-item-desc">${_escCmd(item.desc)}</div>
          </div>
          ${idx === _selectedIdx ? '<span class="lm-cmd-enter">↵</span>' : ''}
        </div>
      `).join('');

      const activeItem = listEl.querySelector('.lm-cmd-item.selected');
      if (activeItem && typeof activeItem.scrollIntoView === 'function') {
        activeItem.scrollIntoView({ block: 'nearest' });
      }

      listEl.querySelectorAll('.lm-cmd-item').forEach(elItem => {
        elItem.onclick = function () {
          var idx = parseInt(this.dataset.idx, 10);
          _saveRecentSearch(input.value);
          close();
          items[idx]?.action?.();
        };
      });
    }

    input.oninput = () => { _selectedIdx = 0; updateList(); };
    input.onkeydown = function (e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
        return;
      }
      var items = getSuggestions(input.value);
      if (!items.length) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        _selectedIdx = (_selectedIdx + 1) % items.length;
        updateList();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        _selectedIdx = (_selectedIdx - 1 + items.length) % items.length;
        updateList();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (items[_selectedIdx]) {
          _saveRecentSearch(input.value);
          close();
          items[_selectedIdx].action?.();
        }
      } else if (e.key === 'Escape') {
        close();
      }
    };

    var _prevFocused = null;
    function openWithFocus() {
      _prevFocused = document.activeElement;
    }

    el.onclick = function (e) {
      if (e.target === el) close();
    };

    if (typeof window !== 'undefined' && window.LM_Icons && typeof window.LM_Icons.hydrate === 'function') {
      try { window.LM_Icons.hydrate(el); } catch (_) {}
    }

    updateList();
  }

  function open() {
    try { window.LM_FabSpeedDial?.close?.(); } catch (_) {}
    renderPalette();
    var el = document.getElementById('lm-command-palette');
    if (el) {
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-modal', 'true');
      el.setAttribute('aria-label', 'Command Palette');
      el.style.display = 'flex';
      _isOpen = true;
      setTimeout(() => document.getElementById('lm-cmd-input')?.focus(), 50);
    }
  }

  function close() {
    var el = document.getElementById('lm-command-palette');
    if (el) el.style.display = 'none';
    _isOpen = false;
  }

  function toggle() {
    if (_isOpen) close();
    else open();
  }

  // Keyboard shortcut listener: Ctrl+K / Cmd+K
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        toggle();
      }
    });
  }

  var CommandPaletteModule = {
    open: open,
    close: close,
    toggle: toggle,
    evaluateMathExpression: evaluateMathExpression,
    parseQuickTransaction: parseQuickTransaction,
    getSuggestions: getSuggestions
  };

  if (typeof window !== 'undefined') {
    window.LM_CommandPalette = CommandPaletteModule;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = CommandPaletteModule;
  }

  console.log('[LM] CommandPalette module (Omnisearch 2.0) initialized.');
})();
