/**
 * LedgerMate – StockPortfolioUI.js
 * ─────────────────────────────────────────────────────────────
 * Complete UI Controller & Renderer for Indian Stock Portfolio.
 * Manages Dashboard KPIs, Holdings Views, Add/Edit Modals,
 * Transaction Ledgers, Detail Views, and Chart Visualizations.
 * Exposes: window.LM_StockPortfolioUI
 * ─────────────────────────────────────────────────────────────
 */
(function () {
  'use strict';

  var _activeTab = 'holdings'; // 'holdings', 'all-stocks', 'transactions', 'analytics'
  var _searchQuery = '';
  var _sectorFilter = 'ALL';
  var _sortField = 'value'; // 'value', 'pl', 'name', 'day_change', 'qty'
  var _sortOrder = 'desc';
  var _txTypeFilter = 'ALL';
  var _txExchangeFilter = 'ALL';
  var _expandedStockIds = new Set();

  function _escapeHtml(str) {
    if (str == null) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function toggleStockExpand(holdingId) {
    if (!holdingId) return;
    if (_expandedStockIds.has(holdingId)) {
      _expandedStockIds.delete(holdingId);
    } else {
      _expandedStockIds.add(holdingId);
    }
    render();
  }

  var _allocationChartInstance = null;
  var _plChartInstance = null;
  var _marqueeIndices = null;

  function getMarqueeTrackHTML() {
    var list = _marqueeIndices || [
      { symbol: 'NIFTY 50', price: '24,850.30', change: 160.2, change_percent: 0.65, isUp: true },
      { symbol: 'SENSEX', price: '81,920.40', change: 472.1, change_percent: 0.58, isUp: true },
      { symbol: 'BANK NIFTY', price: '52,180.15', change: -115.4, change_percent: -0.22, isUp: false },
      { symbol: 'NIFTY IT', price: '36,420.80', change: 403.5, change_percent: 1.12, isUp: true },
      { symbol: 'RELIANCE', price: '₹2,985.40', change: 24.3, change_percent: 0.82, isUp: true },
      { symbol: 'TATA MOTORS', price: '₹980.50', change: 20.6, change_percent: 2.15, isUp: true },
      { symbol: 'HDFC BANK', price: '₹1,642.00', change: -6.5, change_percent: -0.40, isUp: false },
      { symbol: 'INFOSYS', price: '₹1,780.25', change: 25.4, change_percent: 1.45, isUp: true },
      { symbol: 'TCS', price: '₹4,120.00', change: 36.8, change_percent: 0.90, isUp: true },
      { symbol: 'ICICI BANK', price: '₹1,215.30', change: 9.1, change_percent: 0.75, isUp: true }
    ];

    var itemsHtml = list.map(function (idx) {
      var badgeCls = idx.isUp ? 'up' : 'down';
      var sign = idx.isUp ? '▲ +' : '▼ ';
      var pct = typeof idx.change_percent === 'number' ? Math.abs(idx.change_percent).toFixed(2) + '%' : '';
      return '<div class="ticker-item">' +
        '<span class="ticker-symbol">' + idx.symbol + '</span>' +
        '<span class="ticker-price">' + idx.price + '</span>' +
        '<span class="ticker-badge ' + badgeCls + '">' + sign + pct + '</span>' +
      '</div>';
    }).join('');

    // Double for continuous looping
    return itemsHtml + itemsHtml;
  }

  async function updateMarqueeTicker() {
    if (window.LM_MarketDataService && typeof window.LM_MarketDataService.fetchMarketIndices === 'function') {
      try {
        var data = await window.LM_MarketDataService.fetchMarketIndices();
        if (data && data.length > 0) {
          _marqueeIndices = data;
          var track = document.querySelector('.market-marquee-track');
          if (track) {
            track.innerHTML = getMarqueeTrackHTML();
          }
        }
      } catch (e) {}
    }
  }

  function getCalculations() {
    return window.LM_StockCalculations || {
      formatINR: function(v) { return '₹' + Number(v || 0).toFixed(2); },
      formatPercent: function(v) { return Number(v || 0).toFixed(2) + '%'; },
      formatQty: function(v) { return Number(v || 0).toString(); }
    };
  }

  function getService() {
    return window.LM_StockPortfolioService;
  }

  function toast(msg, type) {
    if (window.LMToast && typeof window.LMToast[type || 'info'] === 'function') {
      window.LMToast[type || 'info'](msg);
    } else if (typeof showToast === 'function') {
      showToast(msg, type || 'info');
    } else {
      console.log('[StockUI]', msg);
    }
  }

  /**
   * Main render function for the entire Stocks page
   */
  function render() {
    var container = document.getElementById('page-stocks');
    if (!container) return;

    var service = getService();
    if (!service) {
      container.innerHTML = '<div class="stocks-container"><div class="stocks-empty-state"><p>Loading Stock Portfolio...</p></div></div>';
      return;
    }

    var calc = getCalculations();
    var portfolio = service.getActivePortfolio();
    var allHoldings = service.getHoldingsWithMetrics();
    var summary = service.getPortfolioSummary();
    var marketStatus = window.LM_MarketDataService ? window.LM_MarketDataService.getMarketStatus() : { status: 'CLOSED', isOpen: false };
    var lastUpdated = window.LM_MarketDataService ? window.LM_MarketDataService.getLastUpdated() : null;

    var updatedText = 'Market data offline';
    if (lastUpdated) {
      var diffMins = Math.floor((Date.now() - lastUpdated) / 60000);
      updatedText = diffMins === 0 ? 'Updated just now' : 'Updated ' + diffMins + 'm ago';
    }

    var isTotalPlPositive = summary.totalPortfolioPL >= 0;
    var isDayChangePositive = summary.todayChangeAmount >= 0;

    if (window._currentActivePage === 'stocks' && typeof window.LM_setMobileTopbarContext === 'function') {
      window.LM_setMobileTopbarContext({
        expectedPage: 'stocks',
        title: (portfolio && portfolio.name) ? portfolio.name : 'Stock Portfolio',
        sub: marketStatus && marketStatus.status ? 'NSE ' + marketStatus.status : '',
        subpage: true
      });
    }

    var html = `
      <div class="stocks-container fade-in">
        <!-- ── Header Banner ── -->
        <div class="stocks-header">
          <div class="stocks-header-title-group lm-dup-page-title">
            <h1>
              <span>📈 Indian Stock Portfolio</span>
              <span class="market-badge ${marketStatus.isOpen ? 'live' : 'closed'}">
                ● ${marketStatus.status}
              </span>
            </h1>
            <p class="stocks-header-sub">
              ${portfolio ? portfolio.name : 'Main Portfolio'} · NSE / BSE Equities · ${updatedText}
            </p>
          </div>

          <div class="stocks-header-actions">
            <button class="overview-tool-btn privacy-toggle-btn" style="background:var(--bg2,#11151f);border:1px solid var(--border,#1e2436);border-radius:10px;padding:7px 12px;" title="Toggle Balance Privacy (Stealth Mode)" onclick="window.LM_togglePrivacyMode()" aria-label="Privacy Mode">
              <span class="privacy-btn-icon">${document.body.classList.contains('privacy-mode') ? '🙈' : '👁️'}</span>
              <span class="overview-tool-label">Privacy</span>
              <div class="bpm-switch-pill ${document.body.classList.contains('privacy-mode') ? 'active' : ''}">
                <span class="bpm-switch-knob"></span>
                <span class="bpm-switch-label">${document.body.classList.contains('privacy-mode') ? 'ON' : 'OFF'}</span>
              </div>
            </button>
            <button class="btn-stock-secondary lm-pressable" id="btnRefreshPrices" onclick="window.LM_StockPortfolioUI.handleRefreshPrices()">
              <span class="spin-icon">🔄</span> Refresh Prices
            </button>
            <button class="btn-stock-secondary lm-desktop-only-action" id="btnImportCas" onclick="window.showPage ? window.showPage('cas-import') : window.LM_BrokerCASImporter?.showImportModal()" title="Import Zerodha/Groww Tradebook, CDSL/CAMS CAS or Form 26AS CSV">
              <span>📥</span> Import CAS / 26AS
            </button>
            <button class="btn-stock-primary lm-pressable" onclick="window.LM_StockPortfolioUI.openAddTransactionModal()">
              <span>+</span> Add Stock / Tx
            </button>
            <button type="button" class="btn-stock-secondary lm-mobile-only-more lm-pressable" onclick="window.LM_openStocksMoreSheet && window.LM_openStocksMoreSheet()" aria-label="More Stock Tools">⋮</button>
          </div>
        </div>

        <!-- ── Real-Time Animated Market Marquee Ticker Tape ── -->
        <div class="market-marquee-container" id="stocksMarqueeTicker">
          <div class="market-marquee-track">
            ${getMarqueeTrackHTML()}
          </div>
        </div>

        <!-- ── Professional Trading App Portfolio Ribbon ── -->
        <div class="stocks-trading-ribbon">
          <div class="trading-ribbon-main">
            <!-- Left: Current Portfolio Value & Invested -->
            <div class="trading-val-block">
              <div class="trading-val-label">
                <span>Portfolio Value</span>
                <span class="trading-live-tag">● LIVE</span>
              </div>
              <div class="trading-val-amount">${calc.formatINR(summary.currentPortfolioValue)}</div>
              <div class="trading-val-meta">
                <span>Invested: <strong>${calc.formatINR(summary.totalInvested)}</strong></span>
                <span>·</span>
                <span class="${isTotalPlPositive ? 'stock-pill-gain' : 'stock-pill-loss'}">
                  ${calc.formatPercent(summary.totalReturnPct)}
                </span>
              </div>
            </div>

            <!-- Right: Total P&L and 1D Day Change -->
            <div class="trading-pl-grid">
              <!-- Total P&L Box -->
              <div class="trading-metric-box ${isTotalPlPositive ? 'box-gain' : 'box-loss'}">
                <div class="trading-box-label">Total P&L</div>
                <div class="trading-box-value ${isTotalPlPositive ? 'stock-pill-gain' : 'stock-pill-loss'}">
                  ${calc.formatINR(summary.totalPortfolioPL, { showSign: true })}
                </div>
                <div class="trading-box-sub ${isTotalPlPositive ? 'stock-pill-gain' : 'stock-pill-loss'}">
                  ${calc.formatPercent(summary.totalReturnPct)}
                </div>
              </div>

              <!-- Today's Change Box -->
              <div class="trading-metric-box ${isDayChangePositive ? 'box-gain' : 'box-loss'}">
                <div class="trading-box-label">1D / Today's P&L</div>
                <div class="trading-box-value ${isDayChangePositive ? 'stock-pill-gain' : 'stock-pill-loss'}">
                  ${calc.formatINR(summary.todayChangeAmount, { showSign: true })}
                </div>
                <div class="trading-box-sub ${isDayChangePositive ? 'stock-pill-gain' : 'stock-pill-loss'}">
                  ${calc.formatPercent(summary.todayChangePct)}
                </div>
              </div>
            </div>
          </div>

          <!-- Bottom Micro-Chips Strip (Holdings count, Realized P&L, Top Movers) -->
          <div class="trading-ribbon-sub">
            <div class="trading-chip">
              <span>💼</span>
              <strong>${summary.totalHoldingsCount}</strong>
              <span style="color:var(--text3,#9ca3af);">Holdings</span>
              ${summary.totalHoldingsCount > 0 ? `
                <span style="color:var(--stock-green);font-size:10.5px;font-weight:700;">(${summary.profitableCount}🟢 ${summary.lossCount}🔴)</span>
              ` : ''}
            </div>

            ${summary.totalRealizedPL !== 0 ? `
              <div class="trading-chip">
                <span>💰</span>
                <span style="color:var(--text3,#9ca3af);">Realized:</span>
                <strong class="${summary.totalRealizedPL >= 0 ? 'stock-pill-gain' : 'stock-pill-loss'}">
                  ${calc.formatINR(summary.totalRealizedPL, { showSign: true })}
                </strong>
              </div>
            ` : ''}

            ${summary.bestPerformer ? (() => {
              var bestM = summary.bestPerformer.metrics || {};
              var isBestPos = (bestM.unrealizedPL || 0) >= 0;
              return `
                <div class="trading-chip">
                  <span>🚀</span>
                  <span style="color:var(--text3,#9ca3af);">Top:</span>
                  <strong>${summary.bestPerformer.symbol}</strong>
                  <span class="${isBestPos ? 'stock-pill-gain' : 'stock-pill-loss'}" style="font-size:11px;">
                    ${calc.formatPercent(bestM.unrealizedPLPct)}
                  </span>
                </div>
              `;
            })() : ''}

            ${summary.worstPerformer && summary.totalHoldingsCount > 1 ? (() => {
              var worstM = summary.worstPerformer.metrics || {};
              var isWorstLoss = (worstM.unrealizedPL || 0) < 0;
              return `
                <div class="trading-chip">
                  <span>📉</span>
                  <span style="color:var(--text3,#9ca3af);">Drag:</span>
                  <strong>${summary.worstPerformer.symbol}</strong>
                  <span class="${isWorstLoss ? 'stock-pill-loss' : 'stock-pill-gain'}" style="font-size:11px;">
                    ${calc.formatPercent(worstM.unrealizedPLPct)}
                  </span>
                </div>
              `;
            })() : ''}

            ${summary.highestAllocation ? `
              <div class="trading-chip">
                <span>💎</span>
                <span style="color:var(--text3,#9ca3af);">Max Alloc:</span>
                <strong>${summary.highestAllocation.symbol}</strong>
                <span style="font-size:11px;color:var(--stock-blue,#3b82f6);font-family:'JetBrains Mono',monospace;">
                  (${calc.formatINR(summary.highestAllocation.metrics.currentValue)})
                </span>
              </div>
            ` : ''}
          </div>
        </div>

        <!-- ── Navigation Tabs ── -->
        <div class="stocks-tabs">
          <button class="stock-tab-btn ${_activeTab === 'holdings' ? 'active' : ''}" onclick="window.LM_StockPortfolioUI.switchTab('holdings')">
            ${window.LM_Icons?.svg ? window.LM_Icons.svg('briefcase', { size: 14 }) : '💼'} Open Holdings (${summary.totalHoldingsCount})
          </button>
          <button class="stock-tab-btn ${_activeTab === 'transactions' ? 'active' : ''}" onclick="window.LM_StockPortfolioUI.switchTab('transactions')">
            ${window.LM_Icons?.svg ? window.LM_Icons.svg('transactions', { size: 14 }) : '📜'} Transaction History (${service.getAllTransactions().length})
          </button>
          <button class="stock-tab-btn ${_activeTab === 'analytics' ? 'active' : ''}" onclick="window.LM_StockPortfolioUI.switchTab('analytics')">
            ${window.LM_Icons?.svg ? window.LM_Icons.svg('pie-chart', { size: 14 }) : '📊'} Allocation &amp; Analytics
          </button>
        </div>

        <!-- ── Tab Body Content ── -->
        <div id="stocksTabContent">
          ${renderTabContent(allHoldings, summary)}
        </div>
      </div>
    `;

    container.innerHTML = html;

    if (_activeTab === 'analytics') {
      setTimeout(renderAnalyticsCharts, 50);
    }
  }

  /**
   * Render the active tab content
   */
  function renderTabContent(allHoldings, summary) {
    if (_activeTab === 'holdings') {
      return renderHoldingsTab(allHoldings);
    } else if (_activeTab === 'transactions') {
      return renderTransactionsTab();
    } else if (_activeTab === 'analytics') {
      return renderAnalyticsTab(allHoldings, summary);
    }
    return '';
  }

  /**
   * Render Holdings View with Modern Groww-Style Expandable Rows
   */
  function renderHoldingsTab(allHoldings) {
    var calc = getCalculations();
    var service = getService();
    var openHoldings = allHoldings.filter(h => h.metrics.isOpen);

    if (openHoldings.length === 0) {
      return `
        <div class="stocks-empty-state">
          <div class="stocks-empty-icon">📈</div>
          <div class="stocks-empty-title">No stocks in your portfolio yet</div>
          <div class="stocks-empty-sub">
            Track your investments in Reliance, TCS, HDFC Bank, Infosys, and 120+ NSE/BSE equities with real-time profit & loss.
          </div>
          <button class="btn-stock-primary" onclick="window.LM_StockPortfolioUI.openAddTransactionModal()">
            + Add Your First Stock
          </button>
        </div>
      `;
    }

    // Filter by sector & search
    var filtered = openHoldings.filter(function (h) {
      var matchSearch = true;
      if (_searchQuery) {
        var q = _searchQuery.toUpperCase();
        matchSearch = h.symbol.toUpperCase().includes(q) || h.company_name.toUpperCase().includes(q);
      }
      var matchSector = (_sectorFilter === 'ALL' || h.sector === _sectorFilter);
      return matchSearch && matchSector;
    });

    // Sort
    filtered.sort(function (a, b) {
      var mul = _sortOrder === 'desc' ? -1 : 1;
      if (_sortField === 'value') {
        return (a.metrics.currentValue - b.metrics.currentValue) * mul;
      } else if (_sortField === 'pl') {
        return (a.metrics.unrealizedPL - b.metrics.unrealizedPL) * mul;
      } else if (_sortField === 'name') {
        return a.symbol.localeCompare(b.symbol) * (mul * -1);
      } else if (_sortField === 'day_change') {
        return (a.metrics.dayChangePct - b.metrics.dayChangePct) * mul;
      } else if (_sortField === 'qty') {
        return (a.metrics.quantity - b.metrics.quantity) * mul;
      }
      return 0;
    });

    // Extract available sectors
    var sectors = window.LM_StockRegistry ? window.LM_StockRegistry.getSectors() : [];

    return `
      <!-- ── Search & Filter Toolbar ── -->
      <div class="stocks-toolbar">
        <div class="stocks-search-wrap">
          <span class="stocks-search-icon">🔍</span>
          <input id="stocksSearchInput" type="text" placeholder="Search holdings by name or symbol…" value="${_escHtml(_searchQuery)}" oninput="window.LM_StockPortfolioUI.handleSearch(this.value)">
        </div>

        <div class="stocks-filters-wrap">
          <select class="stock-select" onchange="window.LM_StockPortfolioUI.handleSectorFilter(this.value)">
            <option value="ALL" ${_sectorFilter === 'ALL' ? 'selected' : ''}>All Sectors</option>
            ${sectors.map(s => `<option value="${s}" ${_sectorFilter === s ? 'selected' : ''}>${s}</option>`).join('')}
          </select>

          <select class="stock-select" onchange="window.LM_StockPortfolioUI.handleSort(this.value)">
            <option value="value_desc" ${_sortField === 'value' && _sortOrder === 'desc' ? 'selected' : ''}>Value: High to Low</option>
            <option value="value_asc" ${_sortField === 'value' && _sortOrder === 'asc' ? 'selected' : ''}>Value: Low to High</option>
            <option value="pl_desc" ${_sortField === 'pl' && _sortOrder === 'desc' ? 'selected' : ''}>P&L: Highest Gain</option>
            <option value="pl_asc" ${_sortField === 'pl' && _sortOrder === 'asc' ? 'selected' : ''}>P&L: Highest Loss</option>
            <option value="name_asc" ${_sortField === 'name' && _sortOrder === 'asc' ? 'selected' : ''}>Stock Name (A-Z)</option>
            <option value="day_change_desc" ${_sortField === 'day_change' && _sortOrder === 'desc' ? 'selected' : ''}>Day Change (%)</option>
          </select>
        </div>
      </div>

      <!-- ── Groww-Style Stock Listings ── -->
      <div class="groww-stocks-list">
        ${filtered.length === 0 ? `
          <div class="stocks-empty-state" style="padding:36px 20px;">
            <div style="font-size:32px;margin-bottom:8px;">🔍</div>
            <div class="stocks-empty-title">No Matching Holdings</div>
            <div class="stocks-empty-sub">No stocks matched your search or sector filter.</div>
            <button class="btn-stock-secondary" onclick="window.LM_StockPortfolioUI.handleSearch('');window.LM_StockPortfolioUI.handleSectorFilter('ALL');">Reset Filters</button>
          </div>
        ` : filtered.map(function (h) {
          var m = h.metrics;
          var isPlPos = m.unrealizedPL >= 0;
          var isDayPos = m.dayChange >= 0;
          var isExpanded = _expandedStockIds.has(h.id);
          var txs = (service && typeof service.getTransactionsForHolding === 'function') 
            ? service.getTransactionsForHolding(h.id) 
            : (h.transactions || []);

          return `
            <div class="groww-stock-card ${isExpanded ? 'expanded' : ''}" id="groww_stock_${h.id}">
              <!-- Collapsed / Header Row -->
              <div class="groww-stock-head" onclick="window.LM_StockPortfolioUI.toggleStockExpand('${h.id}')">
                <div class="groww-stock-left">
                  <div class="groww-sym-row">
                    <span class="groww-stock-symbol">${h.symbol}</span>
                    <span class="stock-badge-${(h.exchange || 'NSE').toLowerCase()}">${h.exchange || 'NSE'}</span>
                    ${h.sector && h.sector !== 'General' ? `<span class="groww-stock-sector-pill">${h.sector}</span>` : ''}
                  </div>
                  <div class="groww-stock-sub" title="${h.company_name}">
                    <span>${calc.formatQty(m.quantity)} shares</span>
                    <span>·</span>
                    <span>Avg ${calc.formatINR(m.averageBuyPrice)}</span>
                    <span>·</span>
                    <span style="opacity:0.85;max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${h.company_name}</span>
                  </div>
                </div>

                <div class="groww-stock-right">
                  <div class="groww-price-row">
                    <span class="groww-stock-ltp">${calc.formatINR(m.currentPrice || m.averageBuyPrice)}</span>
                    ${m.hasLivePrice ? `
                      <span class="groww-day-badge ${isDayPos ? 'gain' : 'loss'}">
                        ${isDayPos ? '▲ +' : '▼ '}${Math.abs(m.dayChangePct || 0).toFixed(2)}%
                      </span>
                    ` : `
                      <span style="font-size:9px;padding:1px 4px;border-radius:3px;font-weight:700;background:rgba(245,158,11,0.15);color:#f59e0b;">LAST BUY</span>
                    `}
                  </div>
                  <div class="groww-val-sub">
                    <span style="color:var(--text2,#cbd5e1);font-weight:600;">Val: ${calc.formatINR(m.currentValue)}</span>
                    <span>·</span>
                    <span class="${isPlPos ? 'stock-pill-gain' : 'stock-pill-loss'}" style="font-weight:700;">
                      ${calc.formatINR(m.unrealizedPL, { showSign: true })} (${calc.formatPercent(m.unrealizedPLPct)})
                    </span>
                  </div>
                </div>

                <span class="groww-chevron ${isExpanded ? 'expanded' : ''}">❯</span>
              </div>

              <!-- Inline Expanded Details Drawer -->
              ${isExpanded ? `
                <div class="groww-stock-drawer">
                  <!-- 6-Metric Financials Grid -->
                  <div class="groww-stats-grid">
                    <div class="groww-stat-box">
                      <span class="groww-stat-lbl">Invested Value</span>
                      <span class="groww-stat-val">${calc.formatINR(m.investedAmount)}</span>
                    </div>
                    <div class="groww-stat-box">
                      <span class="groww-stat-lbl">Current Value</span>
                      <span class="groww-stat-val">${calc.formatINR(m.currentValue)}</span>
                    </div>
                    <div class="groww-stat-box">
                      <span class="groww-stat-lbl">Total Returns (P&L)</span>
                      <span class="groww-stat-val ${isPlPos ? 'stock-pill-gain' : 'stock-pill-loss'}">
                        ${calc.formatINR(m.unrealizedPL, { showSign: true })} (${calc.formatPercent(m.unrealizedPLPct)})
                      </span>
                    </div>
                    <div class="groww-stat-box">
                      <span class="groww-stat-lbl">1-Day Return</span>
                      <span class="groww-stat-val ${m.hasLivePrice ? (isDayPos ? 'stock-pill-gain' : 'stock-pill-loss') : ''}">
                        ${m.hasLivePrice ? `${calc.formatINR(m.dayChange, { showSign: true })} (${calc.formatPercent(m.dayChangePct)})` : '—'}
                      </span>
                    </div>
                    <div class="groww-stat-box">
                      <span class="groww-stat-lbl">Avg Buy Price</span>
                      <span class="groww-stat-val">${calc.formatINR(m.averageBuyPrice)}</span>
                    </div>
                    <div class="groww-stat-box">
                      <span class="groww-stat-lbl">CMP / Market Price</span>
                      <span class="groww-stat-val" style="display:flex;align-items:center;gap:6px;">
                        ${calc.formatINR(m.currentPrice || m.averageBuyPrice)}
                        <span style="font-size:9px;padding:1px 4px;border-radius:3px;font-weight:700;${m.isLive ? 'background:rgba(16,185,129,0.15);color:#10b981;' : 'background:rgba(245,158,11,0.15);color:#f59e0b;'}">
                          ${m.isLive ? 'LIVE' : 'LAST BUY'}
                        </span>
                      </span>
                    </div>
                  </div>

                  <!-- Transaction Ledger for this holding -->
                  <div class="groww-tx-section">
                    <div class="groww-tx-header">
                      <span>📜 Trade History (${txs.length})</span>
                      <button class="btn-stock-mini" onclick="window.LM_StockPortfolioUI.openAddTransactionModal({ symbol: '${h.symbol}', exchange: '${h.exchange}', company_name: '${h.company_name.replace(/'/g, "\\'")}', sector: '${h.sector}' })">
                        + New Order
                      </button>
                    </div>
                    <div class="groww-tx-mobile-list">
                      ${txs.length > 0 ? txs.slice().reverse().map(function (tx) {
                        var gross = tx.quantity * tx.price;
                        var charges = (Number(tx.brokerage) || 0) + (Number(tx.taxes) || 0);
                        var net = tx.transaction_type === 'BUY' ? (gross + charges) : (gross - charges);
                        var isBuy = tx.transaction_type === 'BUY';
                        return `
                          <div class="lm-stock-mobile-row lm-pressable">
                            <div class="lm-smr-left">
                              <div class="lm-smr-top">
                                <span class="tx-badge-${_escapeHtml((tx.transaction_type || 'buy').toLowerCase())}">${_escapeHtml(tx.transaction_type)}</span>
                                <span class="lm-smr-qty tabular-nums">${calc.formatQty(tx.quantity)} @ ${calc.formatINR(tx.price)}</span>
                              </div>
                              <div class="lm-smr-sub">${_escapeHtml(tx.transaction_date)}${charges > 0 ? ' · Charges ' + calc.formatINR(charges) : ''}</div>
                            </div>
                            <div class="lm-smr-right">
                              <strong class="tabular-nums" style="color:${isBuy ? 'var(--text,#f8fafc)' : '#10b981'};">${calc.formatINR(net)}</strong>
                              <div class="lm-smr-actions">
                                <button type="button" class="btn-stock-mini" title="Edit transaction" onclick="window.LM_StockPortfolioUI.openEditTransactionModal('${tx.id}')">✏️</button>
                                <button type="button" class="btn-stock-mini danger" title="Delete transaction" onclick="window.LM_StockPortfolioUI.confirmDeleteTransaction('${tx.id}')">✕</button>
                              </div>
                            </div>
                          </div>
                        `;
                      }).join('') : `<div class="lm-home-empty-note">No transactions found</div>`}
                    </div>
                    <div class="groww-tx-table-wrap" style="overflow-x:auto;-webkit-overflow-scrolling:touch;">
                      <table class="groww-tx-table">
                        <thead>
                          <tr>
                            <th>Date</th>
                            <th>Type</th>
                            <th>Qty</th>
                            <th>Price</th>
                            <th>Net Amount</th>
                            <th style="text-align:right;">Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          ${txs.length > 0 ? txs.slice().reverse().map(function (tx) {
                            var gross = tx.quantity * tx.price;
                            var charges = (Number(tx.brokerage) || 0) + (Number(tx.taxes) || 0);
                            var net = tx.transaction_type === 'BUY' ? (gross + charges) : (gross - charges);

                            return `
                              <tr>
                                <td>${tx.transaction_date}</td>
                                <td><span class="tx-badge-${(tx.transaction_type || 'buy').toLowerCase()}">${tx.transaction_type}</span></td>
                                <td>${calc.formatQty(tx.quantity)}</td>
                                <td>${calc.formatINR(tx.price)}</td>
                                <td><strong>${calc.formatINR(net)}</strong></td>
                                <td style="text-align:right;">
                                  <div class="stock-row-actions" style="justify-content:flex-end;">
                                    <button class="btn-stock-mini" title="Edit transaction" onclick="window.LM_StockPortfolioUI.openEditTransactionModal('${tx.id}')">✏️</button>
                                    <button class="btn-stock-mini danger" title="Delete transaction" onclick="window.LM_StockPortfolioUI.confirmDeleteTransaction('${tx.id}')">✕</button>
                                  </div>
                                </td>
                              </tr>
                            `;
                          }).join('') : `
                            <tr><td colspan="6" style="text-align:center;padding:12px;color:var(--text3,#9ca3af);">No transactions found</td></tr>
                          `}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <!-- Quick Action Buttons Toolbar -->
                  <div class="groww-drawer-actions">
                    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                      <button class="btn-stock-primary" style="padding:6px 14px;font-size:12px;" onclick="window.LM_StockPortfolioUI.openAddTransactionModal({ symbol: '${h.symbol}', exchange: '${h.exchange}', company_name: '${h.company_name.replace(/'/g, "\\'")}', sector: '${h.sector}', tx_type: 'BUY' })">
                        🟢 + Buy More
                      </button>
                      <button class="btn-stock-secondary" style="padding:6px 14px;font-size:12px;color:var(--stock-red,#ef4444);border-color:rgba(239,68,68,0.3);" onclick="window.LM_StockPortfolioUI.openAddTransactionModal({ symbol: '${h.symbol}', exchange: '${h.exchange}', company_name: '${h.company_name.replace(/'/g, "\\'")}', sector: '${h.sector}', tx_type: 'SELL' })">
                        🔴 - Sell
                      </button>
                      <button class="btn-stock-secondary" style="padding:6px 14px;font-size:12px;" onclick="window.LM_StockPortfolioUI.openEditHoldingModal('${h.id}')">
                        ✏️ Edit Stock
                      </button>
                      <button class="btn-stock-secondary" style="padding:6px 14px;font-size:12px;" onclick="window.LM_StockPortfolioUI.openStockDetailModal('${h.id}')">
                        🔍 Analytics
                      </button>
                    </div>
                    <button class="btn-stock-mini danger" style="padding:6px 10px;font-size:12px;" title="Delete entire holding" onclick="window.LM_StockPortfolioUI.confirmDeleteHolding('${h.id}')">
                      🗑️ Delete Holding
                    </button>
                  </div>
                </div>
              ` : ''}
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  /**
   * Render All Transactions History Ledger
   */
  function renderTransactionsTab() {
    var service = getService();
    var calc = getCalculations();
    var allTxs = service ? service.getAllTransactions() : [];

    if (allTxs.length === 0) {
      return `
        <div class="stocks-empty-state">
          <div class="stocks-empty-icon">📜</div>
          <div class="stocks-empty-title">No transactions recorded yet</div>
          <div class="stocks-empty-sub">
            Add your first stock purchase or sale to start tracking your trading history.
          </div>
          <button class="btn-stock-primary" onclick="window.LM_StockPortfolioUI.openAddTransactionModal()">
            + Record Transaction
          </button>
        </div>
      `;
    }

    var filtered = allTxs.filter(function (t) {
      var matchType = (_txTypeFilter === 'ALL' || t.transaction_type === _txTypeFilter);
      var matchEx = (_txExchangeFilter === 'ALL' || t.exchange === _txExchangeFilter);
      return matchType && matchEx;
    });

    return `
      <!-- Toolbar -->
      <div class="stocks-toolbar">
        <div class="stocks-filters-wrap">
          <select class="stock-select" onchange="window.LM_StockPortfolioUI.handleTxTypeFilter(this.value)">
            <option value="ALL" ${_txTypeFilter === 'ALL' ? 'selected' : ''}>All Types (BUY & SELL)</option>
            <option value="BUY" ${_txTypeFilter === 'BUY' ? 'selected' : ''}>BUY Orders Only</option>
            <option value="SELL" ${_txTypeFilter === 'SELL' ? 'selected' : ''}>SELL Orders Only</option>
          </select>

          <select class="stock-select" onchange="window.LM_StockPortfolioUI.handleTxExchangeFilter(this.value)">
            <option value="ALL" ${_txExchangeFilter === 'ALL' ? 'selected' : ''}>All Exchanges</option>
            <option value="NSE" ${_txExchangeFilter === 'NSE' ? 'selected' : ''}>NSE</option>
            <option value="BSE" ${_txExchangeFilter === 'BSE' ? 'selected' : ''}>BSE</option>
          </select>
        </div>

        <button class="btn-stock-secondary" onclick="window.LM_StockPortfolioUI.exportTransactionsCSV()">
          📥 Export CSV
        </button>
      </div>

      <!-- Mobile Zero-Table Kite/Groww Scannable Trade Cards -->
      <div class="lm-stock-mobile-cards">
        ${filtered.length > 0 ? filtered.map(function (tx) {
          var isBuy = tx.transaction_type === 'BUY';
          return `
            <div class="lm-stock-mobile-row lm-pressable">
              <div class="lm-smr-left">
                <div class="lm-smr-top">
                  <strong>${_escapeHtml(tx.symbol)}</strong>
                  <span class="stock-badge-${_escapeHtml(String(tx.exchange || '').toLowerCase())}">${_escapeHtml(tx.exchange)}</span>
                  <span class="tx-badge-${_escapeHtml(String(tx.transaction_type || '').toLowerCase())}">${_escapeHtml(tx.transaction_type)}</span>
                </div>
                <div class="lm-smr-sub">${_escapeHtml(tx.transaction_date)} · ${calc.formatQty(tx.quantity)} qty @ ${calc.formatINR(tx.price)}</div>
              </div>
              <div class="lm-smr-right">
                <strong class="tabular-nums" style="color:${isBuy ? 'var(--text,#f8fafc)' : '#10b981'};">${calc.formatINR(tx.net_amount)}</strong>
                <div class="lm-smr-actions">
                  <button type="button" class="btn-stock-mini" title="Edit transaction" onclick="window.LM_StockPortfolioUI.openEditTransactionModal('${tx.id}')">✏️</button>
                  <button type="button" class="btn-stock-mini danger" title="Delete transaction" onclick="window.LM_StockPortfolioUI.confirmDeleteTransaction('${tx.id}')">✕</button>
                </div>
              </div>
            </div>
          `;
        }).join('') : `<div class="lm-home-empty-note">No matching trades</div>`}
      </div>

      <!-- Transaction Table (Desktop) -->
      <div class="stocks-table-container">
        <table class="stocks-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Stock / Symbol</th>
              <th>Exchange</th>
              <th>Type</th>
              <th>Quantity</th>
              <th>Price</th>
              <th>Gross Amount</th>
              <th>Charges (Tax+Brok)</th>
              <th>Net Amount</th>
              <th style="text-align:right;">Actions</th>
            </tr>
          </thead>
          <tbody>
            ${filtered.map(function (tx) {
              return `
                <tr>
                  <td style="font-family:'JetBrains Mono',monospace;white-space:nowrap;">${tx.transaction_date}</td>
                  <td>
                    <strong>${_escapeHtml(tx.symbol)}</strong>
                    <div style="font-size:11px;color:var(--text3,#9ca3af);">${_escapeHtml(tx.company_name)}</div>
                  </td>
                  <td><span class="stock-badge-${tx.exchange.toLowerCase()}">${tx.exchange}</span></td>
                  <td><span class="tx-badge-${tx.transaction_type.toLowerCase()}">${tx.transaction_type}</span></td>
                  <td style="font-family:'JetBrains Mono',monospace;">${calc.formatQty(tx.quantity)}</td>
                  <td style="font-family:'JetBrains Mono',monospace;">${calc.formatINR(tx.price)}</td>
                  <td style="font-family:'JetBrains Mono',monospace;">${calc.formatINR(tx.gross_amount)}</td>
                  <td style="font-family:'JetBrains Mono',monospace;color:var(--text3,#9ca3af);">${calc.formatINR(tx.brokerage + tx.taxes)}</td>
                  <td><strong style="font-family:'JetBrains Mono',monospace;">${calc.formatINR(tx.net_amount)}</strong></td>
                  <td>
                    <div class="stock-row-actions">
                      <button class="btn-stock-mini" title="Edit transaction" onclick="window.LM_StockPortfolioUI.openEditTransactionModal('${tx.id}')">
                        ✏️ Edit
                      </button>
                      <button class="btn-stock-mini danger" title="Delete transaction" onclick="window.LM_StockPortfolioUI.confirmDeleteTransaction('${tx.id}')">
                        ✕
                      </button>
                    </div>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  /**
   * Render Analytics & Visualizations Tab
   */
  function renderAnalyticsTab(allHoldings, summary) {
    var openHoldings = allHoldings.filter(h => h.metrics.isOpen);

    if (openHoldings.length === 0) {
      return `
        <div class="stocks-empty-state">
          <div class="stocks-empty-icon">📊</div>
          <div class="stocks-empty-title">No portfolio analytics yet</div>
          <div class="stocks-empty-sub">Add stocks to your portfolio to view sector diversification and performance charts.</div>
        </div>
      `;
    }

    return `
      <div class="stocks-analytics-grid">
        <!-- Chart 1: Sector Diversification -->
        <div class="stocks-chart-card">
          <div class="stocks-chart-head">
            <div class="stocks-chart-title">🏷️ Sector Allocation</div>
          </div>
          <div class="stocks-chart-wrap">
            <canvas id="stockSectorChart"></canvas>
          </div>
        </div>

        <!-- Chart 2: Holding Distribution -->
        <div class="stocks-chart-card">
          <div class="stocks-chart-head">
            <div class="stocks-chart-title">💼 Stock Allocation (% of Portfolio)</div>
          </div>
          <div class="stocks-chart-wrap">
            <canvas id="stockHoldingChart"></canvas>
          </div>
        </div>

        <!-- Chart 3: Stock-wise Profit / Loss -->
        <div class="stocks-chart-card" style="grid-column:1 / -1;">
          <div class="stocks-chart-head">
            <div class="stocks-chart-title">📊 Stock-Wise Profit & Loss (₹)</div>
          </div>
          <div class="stocks-chart-wrap" style="height:280px;">
            <canvas id="stockPLBarChart"></canvas>
          </div>
        </div>
      </div>
    `;
  }

  /**
   * Render Chart.js charts on analytics tab
   */
  function renderAnalyticsCharts() {
    if (typeof Chart === 'undefined') return;

    var service = getService();
    if (!service) return;

    var holdings = service.getHoldingsWithMetrics().filter(h => h.metrics.isOpen);
    if (holdings.length === 0) return;

    var summary = service.getPortfolioSummary();

    // 1. Sector Allocation Donut Chart
    var sectorCanvas = document.getElementById('stockSectorChart');
    if (sectorCanvas) {
      if (_allocationChartInstance) _allocationChartInstance.destroy();

      var sectorLabels = summary.sectorAllocation.map(s => s.sector);
      var sectorValues = summary.sectorAllocation.map(s => s.value);
      var colors = ['#10b981', '#3b82f6', '#8b5cf6', '#f59e0b', '#ec4899', '#06b6d4', '#84cc16', '#64748b'];

      var isLight = document.documentElement.getAttribute('data-theme') === 'light';
      var chartBorder = isLight ? '#ffffff' : '#11151f';
      var chartText = isLight ? '#334155' : '#94a3b8';
      var chartGrid = isLight ? 'rgba(15,23,42,0.08)' : 'rgba(255,255,255,0.08)';

      _allocationChartInstance = new Chart(sectorCanvas, {
        type: 'doughnut',
        data: {
          labels: sectorLabels,
          datasets: [{
            data: sectorValues,
            backgroundColor: colors.slice(0, sectorLabels.length),
            borderWidth: 2,
            borderColor: chartBorder
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { position: 'bottom', labels: { boxWidth: 12, color: chartText, font: { size: 11 } } }
          }
        }
      });
    }

    // 2. Stock Allocation Donut Chart
    var holdingCanvas = document.getElementById('stockHoldingChart');
    if (holdingCanvas && typeof Chart !== 'undefined') {
      if (typeof Chart.getChart === 'function') {
        var existingHolding = Chart.getChart(holdingCanvas);
        if (existingHolding) { try { existingHolding.destroy(); } catch(e){} }
      }
      var isLightH = document.documentElement.getAttribute('data-theme') === 'light';
      var chartBorderH = isLightH ? '#ffffff' : '#11151f';
      var chartTextH = isLightH ? '#334155' : '#94a3b8';
      var holdingLabels = holdings.map(h => h.symbol);
      var holdingValues = holdings.map(h => h.metrics.currentValue);
      var hColors = ['#3b82f6', '#10b981', '#8b5cf6', '#f59e0b', '#06b6d4', '#ec4899', '#14b8a6', '#6366f1', '#f97316'];

      new Chart(holdingCanvas, {
        type: 'doughnut',
        data: {
          labels: holdingLabels,
          datasets: [{
            data: holdingValues,
            backgroundColor: hColors.slice(0, holdingLabels.length),
            borderWidth: 2,
            borderColor: chartBorderH
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { position: 'bottom', labels: { boxWidth: 12, color: chartTextH, font: { size: 11 } } }
          }
        }
      });
    }

    // 3. Stock-Wise P/L Bar Chart
    var plCanvas = document.getElementById('stockPLBarChart');
    if (plCanvas) {
      if (_plChartInstance) _plChartInstance.destroy();
      var isLightPL = document.documentElement.getAttribute('data-theme') === 'light';
      var chartTextPL = isLightPL ? '#334155' : '#94a3b8';
      var chartGridPL = isLightPL ? 'rgba(15,23,42,0.08)' : 'rgba(255,255,255,0.08)';

      var plLabels = holdings.map(h => h.symbol);
      var plValues = holdings.map(h => h.metrics.unrealizedPL);
      var bgColors = plValues.map(v => v >= 0 ? 'rgba(16, 185, 129, 0.75)' : 'rgba(239, 68, 68, 0.75)');

      _plChartInstance = new Chart(plCanvas, {
        type: 'bar',
        data: {
          labels: plLabels,
          datasets: [{
            label: 'Unrealized P&L (₹)',
            data: plValues,
            backgroundColor: bgColors,
            borderRadius: 6
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false }
          },
          scales: {
            x: { grid: { color: chartGridPL }, ticks: { color: chartTextPL } },
            y: { grid: { color: chartGridPL }, ticks: { color: chartTextPL } }
          }
        }
      });
    }
  }

  /**
   * Helper to ensure the modal container exists directly on document.body for true viewport centering
   */
  function ensureModalContainer() {
    var el = document.getElementById('stockModalContainer');
    if (!el) {
      el = document.createElement('div');
      el.id = 'stockModalContainer';
      document.body.appendChild(el);
    } else if (el.parentElement !== document.body) {
      document.body.appendChild(el);
    }
    return el;
  }

  /**
   * Open Modal to Add Stock / Transaction
   */
  function openAddTransactionModal(preset) {
    var modalContainer = ensureModalContainer();
    var p = preset || {};
    var defaultDate = new Date().toISOString().split('T')[0];

    modalContainer.innerHTML = `
      <div class="stock-modal-backdrop open" id="addTxBackdrop" onclick="if(event.target===this) window.LM_StockPortfolioUI.closeModal()">
        <div class="stock-modal">
          <div class="stock-modal-head">
            <div class="stock-modal-title">Record Stock Transaction</div>
            <button class="stock-modal-close" onclick="window.LM_StockPortfolioUI.closeModal()">✕</button>
          </div>

          <form id="stockTxForm" onsubmit="window.LM_StockPortfolioUI.submitAddTransaction(event)">
            <!-- Transaction Type Switcher -->
            <div style="display:flex;gap:10px;margin-bottom:16px;">
              <label style="flex:1;padding:10px;background:var(--bg2,#11151f);border:1px solid var(--border,#1e2436);border-radius:10px;text-align:center;cursor:pointer;">
                <input type="radio" name="txType" value="BUY" ${(p.type === 'SELL' || p.tx_type === 'SELL') ? '' : 'checked'} onchange="window.LM_StockPortfolioUI.updateFormPreview()">
                <strong style="color:var(--stock-green,#10b981);margin-left:6px;">BUY (Purchase)</strong>
              </label>
              <label style="flex:1;padding:10px;background:var(--bg2,#11151f);border:1px solid var(--border,#1e2436);border-radius:10px;text-align:center;cursor:pointer;">
                <input type="radio" name="txType" value="SELL" ${(p.type === 'SELL' || p.tx_type === 'SELL') ? 'checked' : ''} onchange="window.LM_StockPortfolioUI.updateFormPreview()">
                <strong style="color:var(--stock-red,#ef4444);margin-left:6px;">SELL (Book Profit)</strong>
              </label>
            </div>

            <!-- Stock Symbol Search with Autocomplete -->
            <div class="stock-form-field stock-form-full" style="margin-bottom:14px;">
              <label>Indian Stock Symbol / Company Name *</label>
              <div class="stock-autocomplete-box">
                <input type="text" id="stkSymInput" placeholder="e.g. RELIANCE, TCS, HDFCBANK, Tata Motors" value="${p.symbol || ''}" autocomplete="off" required oninput="window.LM_StockPortfolioUI.handleSymbolSearch(this.value)" onblur="window.LM_StockPortfolioUI.autofetchStockPrice(this.value)">
                <div class="stock-suggestions-list" id="stkSuggestions"></div>
              </div>
            </div>

            <div class="stock-form-grid">
              <div class="stock-form-field">
                <label>Company Name</label>
                <input type="text" id="stkNameInput" placeholder="Company Full Name" value="${p.company_name || ''}">
              </div>

              <div class="stock-form-field">
                <label>Exchange</label>
                <select id="stkExInput" class="stock-select" onchange="window.LM_StockPortfolioUI.autofetchStockPrice(document.getElementById('stkSymInput')?.value)">
                  <option value="NSE" ${(!p.exchange || p.exchange === 'NSE') ? 'selected' : ''}>NSE (National Stock Exchange)</option>
                  <option value="BSE" ${p.exchange === 'BSE' ? 'selected' : ''}>BSE (Bombay Stock Exchange)</option>
                </select>
              </div>

              <div class="stock-form-field">
                <label>Sector / Category</label>
                <input type="text" id="stkSectorInput" placeholder="e.g. IT, Banking, FMCG" value="${p.sector || 'General'}">
              </div>

              <div class="stock-form-field">
                <label>Transaction Date *</label>
                <input type="date" id="stkDateInput" value="${p.date || defaultDate}" required>
              </div>

              <div class="stock-form-field">
                <label>Quantity (Shares) *</label>
                <input type="number" id="stkQtyInput" step="any" min="0.0001" placeholder="e.g. 10" required oninput="window.LM_StockPortfolioUI.updateFormPreview()">
              </div>

              <div class="stock-form-field">
                <label>Price per Share (₹) *</label>
                <input type="number" id="stkPriceInput" step="0.01" min="0.01" placeholder="e.g. 2500.00" required oninput="window.LM_StockPortfolioUI.updateFormPreview()">
              </div>

              <div class="stock-form-field">
                <label>Brokerage (₹)</label>
                <input type="number" id="stkBrokInput" step="0.01" min="0" value="0.00" oninput="window.LM_StockPortfolioUI.updateFormPreview()">
              </div>

              <div class="stock-form-field">
                <label>Taxes & Charges (₹ STT/GST)</label>
                <input type="number" id="stkTaxInput" step="0.01" min="0" value="0.00" oninput="window.LM_StockPortfolioUI.updateFormPreview()">
              </div>

              <div class="stock-form-field stock-form-full">
                <label>Notes (Optional)</label>
                <textarea id="stkNotesInput" rows="2" placeholder="e.g. Long-term SIP, Swing trade on breakout..."></textarea>
              </div>
            </div>

            <!-- Real-time Cost Calculation Preview Box -->
            <div class="stock-calc-preview" id="stkCalcPreview">
              <div class="stock-calc-row">
                <span>Gross Amount (Qty × Price):</span>
                <span id="prevGross">₹0.00</span>
              </div>
              <div class="stock-calc-row">
                <span>Total Charges (Brokerage + Tax):</span>
                <span id="prevCharges">₹0.00</span>
              </div>
              <div class="stock-calc-row total">
                <span id="prevTotalLabel">Net Outflow / Cost:</span>
                <span id="prevNet">₹0.00</span>
              </div>
            </div>

            <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:20px;">
              <button type="button" class="btn-stock-secondary" onclick="window.LM_StockPortfolioUI.closeModal()">Cancel</button>
              <button type="submit" class="btn-stock-primary" id="btnSubmitTx">💾 Save Transaction</button>
            </div>
          </form>
        </div>
      </div>
    `;

    setTimeout(function () {
      var symInput = document.getElementById('stkSymInput');
      if (symInput && !p.symbol) {
        symInput.focus();
      } else if (p.symbol) {
        autofetchStockPrice(p.symbol);
      }
    }, 100);
  }

  /**
   * Handle dynamic autocomplete for stock symbol
   */
  function handleSymbolSearch(val) {
    var listEl = document.getElementById('stkSuggestions');
    if (!listEl) return;

    if (!val || val.trim().length === 0) {
      listEl.classList.remove('open');
      listEl.innerHTML = '';
      return;
    }

    var results = window.LM_StockRegistry ? window.LM_StockRegistry.search(val, 8) : [];
    if (results.length === 0) {
      listEl.classList.remove('open');
      listEl.innerHTML = '';
      return;
    }

    listEl.innerHTML = results.map(function (s) {
      return `
        <div class="stock-suggestion-item" onclick="window.LM_StockPortfolioUI.selectStockSuggestion('${s.symbol}', '${(s.name || '').replace(/'/g, "\\'")}', '${s.exchange || 'NSE'}', '${s.sector || 'General'}')">
          <div class="stock-sug-left">
            <span class="stock-sug-sym">${s.symbol}</span>
            <span class="stock-sug-name">${s.name}</span>
          </div>
          <div class="stock-sug-right">
            <span class="stock-badge-${(s.exchange || 'NSE').toLowerCase()}">${s.exchange || 'NSE'}</span>
            <span style="font-size:10px;color:var(--text3,#9ca3af);">${s.sector || 'General'}</span>
          </div>
        </div>
      `;
    }).join('');

    listEl.classList.add('open');
  }

  function selectStockSuggestion(symbol, name, exchange, sector) {
    var symInput = document.getElementById('stkSymInput');
    var nameInput = document.getElementById('stkNameInput');
    var exInput = document.getElementById('stkExInput');
    var sectorInput = document.getElementById('stkSectorInput');
    var listEl = document.getElementById('stkSuggestions');

    if (symInput) symInput.value = symbol;
    if (nameInput) nameInput.value = name;
    if (exInput) exInput.value = exchange;
    if (sectorInput) sectorInput.value = sector;
    if (listEl) {
      listEl.classList.remove('open');
      listEl.innerHTML = '';
    }

    autofetchStockPrice(symbol);
  }

  /**
   * Automatically fetch and prefill live/reference stock price for any stock name or symbol
   */
  async function autofetchStockPrice(symbol) {
    if (!symbol) return;
    var sym = symbol.trim().toUpperCase();
    var exInput = document.getElementById('stkExInput');
    var exchange = exInput ? exInput.value : 'NSE';
    var nameInput = document.getElementById('stkNameInput');
    var priceInput = document.getElementById('stkPriceInput');
    var sectorInput = document.getElementById('stkSectorInput');

    // If company name empty, auto-fill from registry
    if (window.LM_StockRegistry && nameInput && (!nameInput.value || nameInput.value === sym)) {
      var match = window.LM_StockRegistry.getBySymbol(sym, exchange);
      if (match && match.name && match.name !== sym) {
        nameInput.value = match.name;
        if (sectorInput && (!sectorInput.value || sectorInput.value === 'General')) {
          sectorInput.value = match.sector || 'General';
        }
      }
    }

    if (window.LM_MarketDataService) {
      var quote = window.LM_MarketDataService.getCachedQuote(sym, exchange);
      if (quote && quote.price && priceInput && !priceInput.value) {
        priceInput.value = quote.price;
        updateFormPreview();
      }

      window.LM_MarketDataService.fetchQuote(sym, exchange, true).then(function (fresh) {
        if (fresh && fresh.price && priceInput && (!priceInput.value || priceInput.dataset.autofilled === 'true')) {
          priceInput.value = fresh.price;
          priceInput.dataset.autofilled = 'true';
          updateFormPreview();
        }
      }).catch(function () {});
    }
  }

  /**
   * Update real-time calculation preview in modal
   */
  function updateFormPreview() {
    var calc = getCalculations();
    var qty = Number(document.getElementById('stkQtyInput')?.value) || 0;
    var price = Number(document.getElementById('stkPriceInput')?.value) || 0;
    var brok = Number(document.getElementById('stkBrokInput')?.value) || 0;
    var tax = Number(document.getElementById('stkTaxInput')?.value) || 0;

    var txTypeRadio = document.querySelector('input[name="txType"]:checked');
    var isBuy = !txTypeRadio || txTypeRadio.value === 'BUY';

    var gross = qty * price;
    var charges = brok + tax;
    var net = isBuy ? (gross + charges) : (gross - charges);

    var prevGross = document.getElementById('prevGross');
    var prevCharges = document.getElementById('prevCharges');
    var prevNet = document.getElementById('prevNet');
    var prevTotalLabel = document.getElementById('prevTotalLabel');

    if (prevGross) prevGross.textContent = calc.formatINR(gross);
    if (prevCharges) prevCharges.textContent = calc.formatINR(charges);
    if (prevNet) prevNet.textContent = calc.formatINR(net);
    if (prevTotalLabel) prevTotalLabel.textContent = isBuy ? 'Net Outflow / Total Cost:' : 'Net Inflow / Realized Revenue:';
  }

  /**
   * Submit Add Transaction Form
   */
  async function submitAddTransaction(e) {
    e.preventDefault();
    var btn = document.getElementById('btnSubmitTx');
    if (btn) btn.disabled = true;

    try {
      var symbol = document.getElementById('stkSymInput')?.value;
      var name = document.getElementById('stkNameInput')?.value;
      var exchange = document.getElementById('stkExInput')?.value;
      var sector = document.getElementById('stkSectorInput')?.value;
      var txDate = document.getElementById('stkDateInput')?.value;
      var qty = document.getElementById('stkQtyInput')?.value;
      var price = document.getElementById('stkPriceInput')?.value;
      var brok = document.getElementById('stkBrokInput')?.value;
      var tax = document.getElementById('stkTaxInput')?.value;
      var notes = document.getElementById('stkNotesInput')?.value || '';

      var txTypeRadio = document.querySelector('input[name="txType"]:checked');
      var txType = txTypeRadio ? txTypeRadio.value : 'BUY';

      var service = getService();
      if (!service) throw new Error('Stock service unavailable');

      await service.addTransaction({
        symbol: symbol,
        company_name: name,
        exchange: exchange,
        sector: sector,
        transaction_type: txType,
        quantity: qty,
        price: price,
        brokerage: brok,
        taxes: tax,
        transaction_date: txDate,
        notes: notes
      });

      var scrollPos = window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0;
      closeModal();
      toast('✅ Transaction for ' + symbol.toUpperCase() + ' saved successfully!', 'success');
      render();

      if (scrollPos > 0) {
        requestAnimationFrame(function () { window.scrollTo({ top: scrollPos, behavior: 'instant' }); });
        setTimeout(function () { window.scrollTo({ top: scrollPos, behavior: 'instant' }); }, 50);
        setTimeout(function () { window.scrollTo({ top: scrollPos, behavior: 'instant' }); }, 150);
      }

      if (window.LM_MarketDataService) {
        window.LM_MarketDataService.fetchQuote(symbol, exchange, true).catch(function () {});
      }
    } catch (err) {
      toast('❌ Error: ' + err.message, 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  /**
   * Open Modal to Edit Stock Holding Info (Company Name, Exchange, Sector, Notes)
   */
  function openEditHoldingModal(holdingId) {
    var service = getService();
    if (!service) return;
    var holding = service.getHoldingById(holdingId);
    if (!holding) {
      toast('Stock holding not found', 'warning');
      return;
    }

    var modalContainer = ensureModalContainer();
    modalContainer.innerHTML = `
      <div class="stock-modal-backdrop open" onclick="if(event.target===this) window.LM_StockPortfolioUI.closeModal()">
        <div class="stock-modal">
          <div class="stock-modal-head">
            <div class="stock-modal-title">✏️ Edit Stock: ${holding.symbol}</div>
            <button class="stock-modal-close" onclick="window.LM_StockPortfolioUI.closeModal()">✕</button>
          </div>

          <form id="stockEditHoldingForm" onsubmit="window.LM_StockPortfolioUI.submitEditHolding(event, '${holding.id}')">
            <div class="stock-form-grid">
              <div class="stock-form-field">
                <label>Stock Symbol</label>
                <input type="text" value="${holding.symbol}" disabled style="opacity:0.7;cursor:not-allowed;background:rgba(255,255,255,0.05);">
              </div>

              <div class="stock-form-field">
                <label>Exchange *</label>
                <select id="editHoldExInput" class="stock-select">
                  <option value="NSE" ${holding.exchange === 'NSE' ? 'selected' : ''}>NSE (National Stock Exchange)</option>
                  <option value="BSE" ${holding.exchange === 'BSE' ? 'selected' : ''}>BSE (Bombay Stock Exchange)</option>
                </select>
              </div>

              <div class="stock-form-field stock-form-full">
                <label>Company / Stock Name *</label>
                <input type="text" id="editHoldNameInput" value="${(holding.company_name || '').replace(/"/g, '&quot;')}" placeholder="e.g. Reliance Industries Ltd" required>
              </div>

              <div class="stock-form-field stock-form-full">
                <label>Sector / Category</label>
                <input type="text" id="editHoldSectorInput" value="${(holding.sector || 'General').replace(/"/g, '&quot;')}" placeholder="e.g. IT, Banking, Energy">
              </div>

              <div class="stock-form-field stock-form-full">
                <label>Holding Notes</label>
                <textarea id="editHoldNotesInput" rows="2" placeholder="e.g. Core long-term holding, target price 3500">${(holding.notes || '').replace(/</g, '&lt;')}</textarea>
              </div>
            </div>

            <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:20px;">
              <button type="button" class="btn-stock-secondary" onclick="window.LM_StockPortfolioUI.closeModal()">Cancel</button>
              <button type="submit" class="btn-stock-primary" id="btnSubmitEditHold">💾 Update Holding</button>
            </div>
          </form>
        </div>
      </div>
    `;
  }

  async function submitEditHolding(e, holdingId) {
    e.preventDefault();
    var btn = document.getElementById('btnSubmitEditHold');
    if (btn) btn.disabled = true;

    try {
      var service = getService();
      if (!service) throw new Error('Stock service unavailable');

      var name = document.getElementById('editHoldNameInput')?.value;
      var exchange = document.getElementById('editHoldExInput')?.value;
      var sector = document.getElementById('editHoldSectorInput')?.value;
      var notes = document.getElementById('editHoldNotesInput')?.value || '';

      await service.updateHolding(holdingId, {
        company_name: name,
        exchange: exchange,
        sector: sector,
        notes: notes
      });

      var scrollPos = window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0;
      closeModal();
      toast('✅ Stock holding updated successfully', 'success');
      render();

      if (scrollPos > 0) {
        requestAnimationFrame(function () { window.scrollTo({ top: scrollPos, behavior: 'instant' }); });
        setTimeout(function () { window.scrollTo({ top: scrollPos, behavior: 'instant' }); }, 50);
        setTimeout(function () { window.scrollTo({ top: scrollPos, behavior: 'instant' }); }, 150);
      }
    } catch (err) {
      toast('❌ Error: ' + err.message, 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  /**
   * Open Modal to Edit an Existing Transaction
   */
  function openEditTransactionModal(txId) {
    var service = getService();
    if (!service) return;
    var allTxs = service.getAllTransactions();
    var tx = allTxs.find(t => t.id === txId);
    if (!tx) {
      toast('Transaction not found', 'warning');
      return;
    }

    var defaultDate = tx.transaction_date || new Date().toISOString().split('T')[0];
    var modalContainer = ensureModalContainer();

    modalContainer.innerHTML = `
      <div class="stock-modal-backdrop open" onclick="if(event.target===this) window.LM_StockPortfolioUI.closeModal()">
        <div class="stock-modal">
          <div class="stock-modal-head">
            <div class="stock-modal-title">✏️ Edit Transaction: ${tx.symbol}</div>
            <button class="stock-modal-close" onclick="window.LM_StockPortfolioUI.closeModal()">✕</button>
          </div>

          <form id="stockEditTxForm" onsubmit="window.LM_StockPortfolioUI.submitEditTransaction(event, '${tx.id}')">
            <!-- Transaction Type Switcher -->
            <div style="display:flex;gap:10px;margin-bottom:16px;">
              <label style="flex:1;padding:10px;background:var(--bg2,#11151f);border:1px solid var(--border,#1e2436);border-radius:10px;text-align:center;cursor:pointer;">
                <input type="radio" name="editTxType" value="BUY" ${tx.transaction_type === 'BUY' ? 'checked' : ''} onchange="window.LM_StockPortfolioUI.updateEditFormPreview()">
                <strong style="color:var(--stock-green,#10b981);margin-left:6px;">BUY (Purchase)</strong>
              </label>
              <label style="flex:1;padding:10px;background:var(--bg2,#11151f);border:1px solid var(--border,#1e2436);border-radius:10px;text-align:center;cursor:pointer;">
                <input type="radio" name="editTxType" value="SELL" ${tx.transaction_type === 'SELL' ? 'checked' : ''} onchange="window.LM_StockPortfolioUI.updateEditFormPreview()">
                <strong style="color:var(--stock-red,#ef4444);margin-left:6px;">SELL (Book Profit)</strong>
              </label>
            </div>

            <div class="stock-form-grid">
              <div class="stock-form-field">
                <label>Stock Symbol</label>
                <input type="text" value="${tx.symbol} (${tx.exchange})" disabled style="opacity:0.7;cursor:not-allowed;background:rgba(255,255,255,0.05);">
              </div>

              <div class="stock-form-field">
                <label>Transaction Date *</label>
                <input type="date" id="editTxDateInput" value="${defaultDate}" required>
              </div>

              <div class="stock-form-field">
                <label>Quantity (Shares) *</label>
                <input type="number" id="editTxQtyInput" step="any" min="0.0001" value="${tx.quantity}" required oninput="window.LM_StockPortfolioUI.updateEditFormPreview()">
              </div>

              <div class="stock-form-field">
                <label>Price per Share (₹) *</label>
                <input type="number" id="editTxPriceInput" step="0.01" min="0.01" value="${tx.price}" required oninput="window.LM_StockPortfolioUI.updateEditFormPreview()">
              </div>

              <div class="stock-form-field">
                <label>Brokerage (₹)</label>
                <input type="number" id="editTxBrokInput" step="0.01" min="0" value="${tx.brokerage || 0}" oninput="window.LM_StockPortfolioUI.updateEditFormPreview()">
              </div>

              <div class="stock-form-field">
                <label>Taxes & Charges (₹ STT/GST)</label>
                <input type="number" id="editTxTaxInput" step="0.01" min="0" value="${tx.taxes || 0}" oninput="window.LM_StockPortfolioUI.updateEditFormPreview()">
              </div>

              <div class="stock-form-field stock-form-full">
                <label>Notes (Optional)</label>
                <textarea id="editTxNotesInput" rows="2" placeholder="e.g. Dividend reinvestment, Profit booked">${(tx.notes || '').replace(/</g, '&lt;')}</textarea>
              </div>
            </div>

            <!-- Real-time Cost Calculation Preview Box -->
            <div class="stock-calc-preview" id="editTxCalcPreview">
              <div class="stock-calc-row">
                <span>Gross Amount (Qty × Price):</span>
                <span id="prevEditGross">₹0.00</span>
              </div>
              <div class="stock-calc-row">
                <span>Total Charges (Brokerage + Tax):</span>
                <span id="prevEditCharges">₹0.00</span>
              </div>
              <div class="stock-calc-row total">
                <span id="prevEditTotalLabel">Net Outflow / Cost:</span>
                <span id="prevEditNet">₹0.00</span>
              </div>
            </div>

            <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:20px;">
              <button type="button" class="btn-stock-secondary" onclick="window.LM_StockPortfolioUI.closeModal()">Cancel</button>
              <button type="submit" class="btn-stock-primary" id="btnSubmitEditTx">💾 Update Transaction</button>
            </div>
          </form>
        </div>
      </div>
    `;

    setTimeout(updateEditFormPreview, 50);
  }

  function updateEditFormPreview() {
    var calc = getCalculations();
    var qty = Number(document.getElementById('editTxQtyInput')?.value) || 0;
    var price = Number(document.getElementById('editTxPriceInput')?.value) || 0;
    var brok = Number(document.getElementById('editTxBrokInput')?.value) || 0;
    var tax = Number(document.getElementById('editTxTaxInput')?.value) || 0;

    var txTypeRadio = document.querySelector('input[name="editTxType"]:checked');
    var isBuy = !txTypeRadio || txTypeRadio.value === 'BUY';

    var gross = qty * price;
    var charges = brok + tax;
    var net = isBuy ? (gross + charges) : (gross - charges);

    var prevGross = document.getElementById('prevEditGross');
    var prevCharges = document.getElementById('prevEditCharges');
    var prevNet = document.getElementById('prevEditNet');
    var prevTotalLabel = document.getElementById('prevEditTotalLabel');

    if (prevGross) prevGross.textContent = calc.formatINR(gross);
    if (prevCharges) prevCharges.textContent = calc.formatINR(charges);
    if (prevNet) prevNet.textContent = calc.formatINR(net);
    if (prevTotalLabel) prevTotalLabel.textContent = isBuy ? 'Net Outflow / Total Cost:' : 'Net Inflow / Realized Revenue:';
  }

  async function submitEditTransaction(e, txId) {
    e.preventDefault();
    var btn = document.getElementById('btnSubmitEditTx');
    if (btn) btn.disabled = true;

    try {
      var service = getService();
      if (!service) throw new Error('Stock service unavailable');

      var txTypeRadio = document.querySelector('input[name="editTxType"]:checked');
      var txType = txTypeRadio ? txTypeRadio.value : 'BUY';
      var txDate = document.getElementById('editTxDateInput')?.value;
      var qty = document.getElementById('editTxQtyInput')?.value;
      var price = document.getElementById('editTxPriceInput')?.value;
      var brok = document.getElementById('editTxBrokInput')?.value;
      var tax = document.getElementById('editTxTaxInput')?.value;
      var notes = document.getElementById('editTxNotesInput')?.value || '';

      await service.updateTransaction(txId, {
        transaction_type: txType,
        quantity: qty,
        price: price,
        brokerage: brok,
        taxes: tax,
        transaction_date: txDate,
        notes: notes
      });

      var scrollPos = window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0;
      closeModal();
      toast('✅ Transaction updated successfully', 'success');
      render();

      if (scrollPos > 0) {
        requestAnimationFrame(function () { window.scrollTo({ top: scrollPos, behavior: 'instant' }); });
        setTimeout(function () { window.scrollTo({ top: scrollPos, behavior: 'instant' }); }, 50);
        setTimeout(function () { window.scrollTo({ top: scrollPos, behavior: 'instant' }); }, 150);
      }
    } catch (err) {
      toast('❌ Error: ' + err.message, 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  /**
   * Open Stock Detail Modal (Holdings, Metrics & Transactions Timeline)
   */
  function openStockDetailModal(holdingId) {
    var service = getService();
    if (!service) return;

    var holding = service.getHoldingById(holdingId);
    if (!holding) return;

    var calc = getCalculations();
    var m = holding.metrics;
    var isPlPos = m.unrealizedPL >= 0;
    var modalContainer = ensureModalContainer();

    modalContainer.innerHTML = `
      <div class="stock-modal-backdrop open" onclick="if(event.target===this) window.LM_StockPortfolioUI.closeModal()">
        <div class="stock-modal" style="max-width:680px;">
          <div class="stock-modal-head">
            <div>
              <div style="display:flex;align-items:center;gap:8px;">
                <span class="stock-modal-title">${holding.symbol}</span>
                <span class="stock-badge-${holding.exchange.toLowerCase()}">${holding.exchange}</span>
                <span style="font-size:12px;color:var(--text3,#9ca3af);">· ${holding.sector}</span>
              </div>
              <div style="font-size:12px;color:var(--text3,#9ca3af);margin-top:2px;">${holding.company_name}</div>
            </div>
            <div style="display:flex;align-items:center;gap:8px;">
              <button class="btn-stock-secondary" style="padding:4px 10px;font-size:12px;" onclick="window.LM_StockPortfolioUI.openEditHoldingModal('${holding.id}')">
                ✏️ Edit Stock
              </button>
              <button class="stock-modal-close" onclick="window.LM_StockPortfolioUI.closeModal()">✕</button>
            </div>
          </div>

          <!-- Performance Metrics Card -->
          <div style="background:var(--bg2,#11151f);border:1px solid var(--border,#1e2436);border-radius:14px;padding:16px;margin-bottom:20px;">
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:12px;">
              <div>
                <div style="font-size:11px;color:var(--text3,#9ca3af);">Current Holding</div>
                <div style="font-size:16px;font-weight:700;font-family:'JetBrains Mono',monospace;">${calc.formatQty(m.quantity)} shares</div>
              </div>
              <div>
                <div style="font-size:11px;color:var(--text3,#9ca3af);">Avg Buy Price</div>
                <div style="font-size:16px;font-weight:700;font-family:'JetBrains Mono',monospace;">${calc.formatINR(m.averageBuyPrice)}</div>
              </div>
              <div>
                <div style="font-size:11px;color:var(--text3,#9ca3af);">Invested Value</div>
                <div style="font-size:16px;font-weight:700;font-family:'JetBrains Mono',monospace;">${calc.formatINR(m.investedAmount)}</div>
              </div>
              <div>
                <div style="font-size:11px;color:var(--text3,#9ca3af);">Current Value</div>
                <div style="font-size:16px;font-weight:700;font-family:'JetBrains Mono',monospace;">${calc.formatINR(m.currentValue)}</div>
              </div>
              <div>
                <div style="font-size:11px;color:var(--text3,#9ca3af);">Unrealized P&L</div>
                <div class="${isPlPos ? 'stock-pill-gain' : 'stock-pill-loss'}" style="font-size:16px;">
                  ${calc.formatINR(m.unrealizedPL, { showSign: true })} (${calc.formatPercent(m.unrealizedPLPct)})
                </div>
              </div>
              <div>
                <div style="font-size:11px;color:var(--text3,#9ca3af);">Realized P&L</div>
                <div class="${m.realizedPL >= 0 ? 'stock-pill-gain' : 'stock-pill-loss'}" style="font-size:16px;">
                  ${calc.formatINR(m.realizedPL, { showSign: true })}
                </div>
              </div>
            </div>
          </div>

          <!-- Transactions Timeline -->
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;">
            <strong style="font-size:14px;color:var(--text1,#e6eaf3);">Transaction History (${holding.transactions.length})</strong>
            <button class="btn-stock-primary" style="padding:5px 12px;font-size:12px;" onclick="window.LM_StockPortfolioUI.openAddTransactionModal({ symbol: '${holding.symbol}', exchange: '${holding.exchange}', company_name: '${holding.company_name.replace(/'/g, "\\'")}', sector: '${holding.sector}' })">
              + Add Transaction
            </button>
          </div>

          <div style="max-height:260px;overflow:auto;-webkit-overflow-scrolling:touch;border:1px solid var(--border,#1e2436);border-radius:10px;background:var(--bg2,#11151f);">
            <table class="stocks-table" style="font-size:12px;">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Type</th>
                  <th>Quantity</th>
                  <th>Price</th>
                  <th>Net Amount</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                ${holding.transactions.slice().reverse().map(function (tx) {
                  var gross = tx.quantity * tx.price;
                  var charges = (Number(tx.brokerage) || 0) + (Number(tx.taxes) || 0);
                  var net = tx.transaction_type === 'BUY' ? (gross + charges) : (gross - charges);

                  return `
                    <tr>
                      <td style="font-family:'JetBrains Mono',monospace;">${tx.transaction_date}</td>
                      <td><span class="tx-badge-${tx.transaction_type.toLowerCase()}">${tx.transaction_type}</span></td>
                      <td style="font-family:'JetBrains Mono',monospace;">${calc.formatQty(tx.quantity)}</td>
                      <td style="font-family:'JetBrains Mono',monospace;">${calc.formatINR(tx.price)}</td>
                      <td style="font-family:'JetBrains Mono',monospace;"><strong>${calc.formatINR(net)}</strong></td>
                      <td>
                        <div class="stock-row-actions">
                          <button class="btn-stock-mini" title="Edit transaction" onclick="window.LM_StockPortfolioUI.openEditTransactionModal('${tx.id}')">
                            ✏️ Edit
                          </button>
                          <button class="btn-stock-mini danger" title="Delete transaction" onclick="window.LM_StockPortfolioUI.confirmDeleteTransaction('${tx.id}')">
                            ✕
                          </button>
                        </div>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  }

  /**
   * Confirmation dialog before deleting a transaction
   */
  async function confirmDeleteTransaction(txId) {
    const ok = window.LM_Dialog?.confirm
      ? await window.LM_Dialog.confirm('Delete this stock trade? Your average price and P&L will be recalculated.', { title: 'Delete Stock Trade', confirmText: 'Delete', danger: true })
      : confirm('Are you sure you want to delete this transaction?\n\nDeleting this record will recalculate your stock holdings, average price, and portfolio P&L.');
    if (!ok) {
      return;
    }

    var service = getService();
    if (!service) return;

    service.deleteTransaction(txId)
      .then(function () {
        toast('🗑️ Transaction deleted and portfolio recalculated', 'info');
        closeModal();
        render();
      })
      .catch(function (err) {
        toast('❌ Error: ' + err.message, 'error');
      });
  }

  /**
   * Confirmation dialog before deleting an entire holding
   */
  async function confirmDeleteHolding(holdingId) {
    const ok = window.LM_Dialog?.confirm
      ? await window.LM_Dialog.confirm('Delete this stock holding and all associated buy/sell records?', { title: 'Delete Stock Holding', confirmText: 'Delete Holding', danger: true })
      : confirm('Are you sure you want to delete this stock holding and all associated buy/sell records?');
    if (!ok) {
      return;
    }

    var service = getService();
    if (!service) return;

    service.deleteHolding(holdingId)
      .then(function () {
        toast('🗑️ Holding deleted from portfolio', 'info');
        render();
      })
      .catch(function (err) {
        toast('❌ Error: ' + err.message, 'error');
      });
  }

  /**
   * Export transactions to CSV
   */
  function exportTransactionsCSV() {
    var service = getService();
    var txs = service ? service.getAllTransactions() : [];
    if (txs.length === 0) {
      toast('No transactions to export', 'warning');
      return;
    }

    var headers = ['Date', 'Symbol', 'Company', 'Exchange', 'Sector', 'Type', 'Quantity', 'Price (INR)', 'Gross Amount', 'Brokerage', 'Taxes', 'Net Amount', 'Notes'];
    var rows = txs.map(t => [
      t.transaction_date,
      t.symbol,
      `"${(t.company_name || '').replace(/"/g, '""')}"`,
      t.exchange,
      t.sector,
      t.transaction_type,
      t.quantity,
      t.price,
      t.gross_amount,
      t.brokerage,
      t.taxes,
      t.net_amount,
      `"${(t.notes || '').replace(/"/g, '""')}"`
    ]);

    var csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(',')].concat(rows.map(r => r.join(','))).join('\n');
    var encodedUri = encodeURI(csvContent);
    var link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', 'LedgerMate_Stock_Transactions_' + new Date().toISOString().split('T')[0] + '.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast('📥 Transactions exported to CSV', 'success');
  }

  /**
   * Refresh Live Market Quotes handler
   */
  async function handleRefreshPrices() {
    var btn = document.getElementById('btnRefreshPrices');
    if (btn) {
      btn.classList.add('loading');
      btn.disabled = true;
    }

    try {
      var service = getService();
      if (service) {
        await Promise.all([
          service.refreshMarketQuotes(true),
          updateMarqueeTicker()
        ]);
        toast('🔄 Live Indian stock prices & indices updated', 'success');
      }
    } catch (e) {
      toast('Market price refresh notice: using latest cached data', 'info');
    } finally {
      if (btn) {
        btn.classList.remove('loading');
        btn.disabled = false;
      }
      render();
    }
  }

  function closeModal() {
    var modalContainer = ensureModalContainer();
    if (modalContainer) modalContainer.innerHTML = '';
  }

  var LM_StockPortfolioUI = {
    init: function () {
      var service = getService();
      if (service) {
        service.init().then(function () {
          render();
          service.refreshMarketQuotes(true);
          updateMarqueeTicker();
        });
      }

      if (window.LM_Bus) {
        window.LM_Bus.on('lm:stocks:changed', render);
        window.LM_Bus.on('lm:stocks:quotes_updated', render);
      }
    },

    render: render,
    switchTab: function (tab) {
      _activeTab = tab;
      render();
    },
    handleSearch: function (val) {
      _searchQuery = val || '';
      clearTimeout(window._lmStockSearchTimer);
      window._lmStockSearchTimer = setTimeout(function () {
        var activeEl = document.activeElement;
        var wasSearch = !!(activeEl && activeEl.id === 'stocksSearchInput');
        var s = wasSearch ? activeEl.selectionStart : null;
        var e = wasSearch ? activeEl.selectionEnd : null;
        render();
        if (wasSearch) {
          var el = document.getElementById('stocksSearchInput');
          if (el) {
            el.focus();
            try { if (s !== null) el.setSelectionRange(s, e); } catch (_) {}
          }
        }
      }, 150);
    },
    handleSectorFilter: function (sector) {
      _sectorFilter = sector || 'ALL';
      render();
    },
    handleSort: function (val) {
      var parts = (val || 'value_desc').split('_');
      _sortField = parts[0];
      _sortOrder = parts[1] || 'desc';
      render();
    },
    handleTxTypeFilter: function (type) {
      _txTypeFilter = type || 'ALL';
      render();
    },
    handleTxExchangeFilter: function (ex) {
      _txExchangeFilter = ex || 'ALL';
      render();
    },
    toggleStockExpand: toggleStockExpand,
    openAddTransactionModal: openAddTransactionModal,
    openEditHoldingModal: openEditHoldingModal,
    submitEditHolding: submitEditHolding,
    openEditTransactionModal: openEditTransactionModal,
    updateEditFormPreview: updateEditFormPreview,
    submitEditTransaction: submitEditTransaction,
    autofetchStockPrice: autofetchStockPrice,
    openStockDetailModal: openStockDetailModal,
    handleSymbolSearch: handleSymbolSearch,
    selectStockSuggestion: selectStockSuggestion,
    updateFormPreview: updateFormPreview,
    submitAddTransaction: submitAddTransaction,
    confirmDeleteTransaction: confirmDeleteTransaction,
    confirmDeleteHolding: confirmDeleteHolding,
    exportTransactionsCSV: exportTransactionsCSV,
    handleRefreshPrices: handleRefreshPrices,
    closeModal: closeModal
  };

  // Keyboard Escape and Outside Click helpers
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      var modalContainer = document.getElementById('stockModalContainer');
      if (modalContainer && modalContainer.children.length > 0) {
        closeModal();
      }
    }
  });

  document.addEventListener('click', function (e) {
    var listEl = document.getElementById('stkSuggestions');
    var symInput = document.getElementById('stkSymInput');
    if (listEl && listEl.classList.contains('open')) {
      if (!listEl.contains(e.target) && e.target !== symInput) {
        listEl.classList.remove('open');
      }
    }
  });

  window.LM_StockPortfolioUI = LM_StockPortfolioUI;
})();
