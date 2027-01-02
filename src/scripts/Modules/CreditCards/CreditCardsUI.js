/**
 * LedgerMate – CreditCardsUI.js
 * ─────────────────────────────────────────────────────────────
 * User Interface for Credit Cards Module.
 * Features 3D dual-sided flip cards, dynamic holographic glint,
 * real-time billing cycle progress timelines, credit utilization
 * speedometer gauge, smart arbitrage ("Which card to swipe today?"),
 * interactive spend simulator, airport lounge & milestone trackers,
 * celebratory bill payments, and payment history drawer.
 * Exposes: window.LM_CreditCardsUI
 * ─────────────────────────────────────────────────────────────
 */
(function () {
  'use strict';

  var _activeFilter = 'all';
  var _activeCategory = 'Dining';
  var _revealedCvv = {};

  function _fmtINR(num) {
    if (typeof fmtINR === 'function') return fmtINR(num);
    var n = Number(num) || 0;
    return '₹' + Math.round(n).toLocaleString('en-IN');
  }

  function _escape(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  var THEMES = [
    { id: 'theme-obsidian', name: 'Obsidian Titanium', color: '#090d16' },
    { id: 'theme-midnight', name: 'Midnight Classic', color: '#0f172a' },
    { id: 'theme-sapphire', name: 'Sapphire Cobalt', color: '#1e3a8a' },
    { id: 'theme-emerald',  name: 'Emerald Sovereign', color: '#064e3b' },
    { id: 'theme-ruby',     name: 'Imperial Ruby',    color: '#881337' },
    { id: 'theme-gold',     name: 'Gold & Amber',     color: '#b45309' },
    { id: 'theme-carbon',   name: 'Carbon Fiber',     color: '#1e293b' },
    { id: 'theme-cyberpunk',name: 'Cyberpunk Neon',   color: '#1a0b2e' },
    { id: 'theme-platinum', name: 'Platinum Steel',   color: '#374151' },
    { id: 'theme-amethyst', name: 'Amethyst Royal',   color: '#5b21b6' }
  ];

  var CreditCardsUI = {
    /**
     * Initialize UI and render page
     */
    init: async function () {
      if (window.LM_CreditCardsService) {
        await window.LM_CreditCardsService.init();
      }
      this.render();
    },

    /**
     * Set active card filter
     */
    setFilter: function (filter) {
      _activeFilter = filter;
      this.render();
    },

    /**
     * Set active category for "Which card to swipe today?" smart arbitrage bar
     */
    setSwipeCategory: function (cat) {
      _activeCategory = cat;
      var el = document.getElementById('ccSmartWinnerWrap');
      if (el) {
        el.innerHTML = this._renderSmartWinnerContent();
      } else {
        this.render();
      }
      if (window.LM_Haptic) window.LM_Haptic.light();
    },

    /**
     * Toggle 3D Card Flip (Front / Back)
     */
    toggleFlip: function (cardId) {
      var flipper = document.getElementById('ccFlipper_' + cardId);
      if (flipper) {
        flipper.classList.toggle('is-flipped');
        if (window.LM_Haptic) window.LM_Haptic.selection();
      }
    },

    /**
     * Toggle CVV stealth reveal (unmasks for 6 seconds)
     */
    toggleCvv: function (cardId) {
      var el = document.getElementById('ccCvv_' + cardId);
      var card = window.LM_CreditCardsService?.getCardById(cardId);
      if (!el || !card) return;

      if (_revealedCvv[cardId]) {
        delete _revealedCvv[cardId];
        el.textContent = '•••';
      } else {
        _revealedCvv[cardId] = true;
        el.textContent = card.cvv || 'N/A';
        setTimeout(function () {
          delete _revealedCvv[cardId];
          var curEl = document.getElementById('ccCvv_' + cardId);
          if (curEl) curEl.textContent = '•••';
        }, 6000);
      }
      if (window.LM_Haptic) window.LM_Haptic.light();
    },

    /**
     * Trigger festive confetti burst upon bill payment
     */
    _triggerConfetti: function () {
      try {
        if (window.LM_Celebrate && typeof window.LM_Celebrate.burst === 'function') {
          window.LM_Celebrate.burst(document.getElementById('page-credit-cards'), { count: 36 });
          return;
        }
      } catch (e) {}
    },

    /**
     * Main Render Method
     */
    render: function () {
      var container = document.getElementById('page-credit-cards');
      if (!container) return;

      var service = window.LM_CreditCardsService;
      if (!service) {
        container.innerHTML = '<div class="p-4 text-center">Credit cards service unavailable</div>';
        return;
      }

      var pendingSum = service.getPendingSummary();
      var summary = service.getSummary();
      var allCards = service.getAllCards();

      // Apply filter
      var filteredCards = allCards.filter(function (card) {
        var cd = service.getDueCountdown(card);
        var util = (Number(card.current_due || 0) / Math.max(1, Number(card.credit_limit || 1))) * 100;

        if (_activeFilter === 'due_soon') {
          return !cd.isPaid && (cd.isDueSoon || cd.isDueToday || cd.isOverdue);
        }
        if (_activeFilter === 'high_util') {
          return util > 30;
        }
        if (_activeFilter === 'cleared') {
          return cd.isPaid;
        }
        return true;
      });

      var utilColor = summary.utilizationPct > 50 ? 'var(--rose)' : summary.utilizationPct > 30 ? 'var(--gold)' : 'var(--emerald)';
      var dueSoonBadge = summary.overdueCount > 0
        ? '<span style="color:var(--rose); font-weight:700;">' + summary.overdueCount + ' OVERDUE</span>'
        : summary.dueSoonCount > 0
          ? '<span style="color:var(--gold); font-weight:700;">' + summary.dueSoonCount + ' Due Soon</span>'
          : (pendingSum.statementTodayCount > 0
            ? '<span style="color:#38bdf8; font-weight:700;">📄 ' + pendingSum.statementTodayCount + ' Stmt Today</span>'
            : '<span style="color:var(--emerald);">All Clear</span>');

      // Speedometer calculations (Circumference ~ 175.93 for R=28)
      var circ = 175.93;
      var gaugeOffset = circ * (1 - Math.min(100, summary.utilizationPct) / 100);
      var gaugeTier = summary.utilizationPct < 10 ? 'Excellent' : summary.utilizationPct <= 30 ? 'Optimal' : summary.utilizationPct <= 50 ? 'Caution' : 'Critical';

      var totalRewardPts = allCards.reduce(function (s, c) { return s + (parseInt(c.reward_points, 10) || 0); }, 0);

      var html = `
        <div class="cc-container">

          <!-- ─── Header ─── -->
          <div class="cc-header">
            <div class="cc-title-area lm-dup-page-title">
              <h1><span>💳</span> Credit Cards &amp; Dues</h1>
              <p>Real-time billing cycles, 50-day interest-free grace periods, smart perks &amp; reminders</p>
            </div>
            <div class="cc-header-actions" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <button class="overview-tool-btn lm-desktop-only-action" onclick="window.showPage ? window.showPage('card-simulator') : window.LM_CreditCardsUI.showSpendSimulator()" title="Simulate spend impact on credit score and utilization">
                <span>⚡</span> Spend Simulator
              </button>
              <button class="overview-tool-btn lm-desktop-only-action" onclick="window.showPage ? window.showPage('card-history') : window.LM_CreditCardsUI.showHistoryModal()" title="View bill payment history">
                <span>🧾</span> History
              </button>

              <button class="overview-tool-btn privacy-toggle-btn" title="Toggle Balance Privacy (Stealth Mode)" onclick="window.LM_togglePrivacyMode()" aria-label="Privacy Mode">
                <span class="privacy-btn-icon">${document.body.classList.contains('privacy-mode') ? '🙈' : '👁️'}</span>
                <span class="overview-tool-label">Privacy</span>
                <div class="bpm-switch-pill ${document.body.classList.contains('privacy-mode') ? 'active' : ''}">
                  <span class="bpm-switch-knob"></span>
                  <span class="bpm-switch-label">${document.body.classList.contains('privacy-mode') ? 'ON' : 'OFF'}</span>
                </div>
              </button>

              <button class="cc-add-btn lm-pressable" onclick="window.LM_CreditCardsUI.showAddEditModal()">
                <span>＋</span> Add Card
              </button>
              <button type="button" class="overview-tool-btn lm-mobile-only-more lm-pressable" onclick="window.LM_openCardsMoreSheet && window.LM_openCardsMoreSheet()" aria-label="More Card Tools">⋮</button>
            </div>
          </div>

          <!-- ─── KPI Summary Grid & Speedometer Gauge ─── -->
          <div class="cc-kpi-grid">
            <div class="cc-kpi-card" style="--kpi-accent: var(--teal);">
              <div class="cc-kpi-label">Total Credit Limit</div>
              <div class="cc-kpi-val blur-val">${_fmtINR(summary.totalLimit)}</div>
              <div class="cc-kpi-sub">Across ${summary.cardsCount} cards</div>
            </div>

            <div class="cc-kpi-card" style="--kpi-accent: ${summary.totalCurrentDue > 0 ? 'var(--rose)' : 'var(--emerald)'};">
              <div class="cc-kpi-label">Billed Due · Unbilled</div>
              <div class="cc-kpi-val blur-val" style="color: ${summary.totalCurrentDue > 0 ? 'var(--rose)' : 'var(--emerald)'};">
                ${_fmtINR(pendingSum.totalStatementDue)}
              </div>
              <div class="cc-kpi-sub">
                Unbilled: <strong class="blur-val">${_fmtINR(pendingSum.totalUnbilledSpend)}</strong> · Min: <span class="blur-val">${_fmtINR(summary.totalMinDue)}</span>
              </div>
            </div>

            <div class="cc-kpi-card" style="--kpi-accent: var(--emerald);">
              <div class="cc-kpi-label">Available Credit</div>
              <div class="cc-kpi-val blur-val" style="color: var(--emerald);">${_fmtINR(summary.totalAvailable)}</div>
              <div class="cc-kpi-sub">${totalRewardPts > 0 ? '🎁 ' + totalRewardPts.toLocaleString('en-IN') + ' Reward Pts' : 'Ready to swipe'}</div>
            </div>

            <!-- Credit Health Speedometer Gauge Card -->
            <div class="cc-speedometer-box">
              <div class="cc-gauge-svg-wrap">
                <svg class="cc-gauge-svg" viewBox="0 0 70 70">
                  <circle class="cc-gauge-bg-circle" cx="35" cy="35" r="28" />
                  <circle class="cc-gauge-val-circle" cx="35" cy="35" r="28"
                          stroke="${utilColor}"
                          stroke-dasharray="${circ}"
                          stroke-dashoffset="${gaugeOffset}" />
                </svg>
                <div class="cc-gauge-center-text">
                  <span>${summary.utilizationPct}%</span>
                </div>
              </div>
              <div>
                <div style="font-size: 11px; text-transform: uppercase; color: var(--text-3); font-weight: 700; letter-spacing: 0.05em;">Credit Health</div>
                <div style="font-size: 14px; font-weight: 800; color: ${utilColor}; margin: 1px 0;">${gaugeTier} Tier</div>
                <div style="font-size: 11px; color: var(--text-3);">${dueSoonBadge}</div>
              </div>
            </div>
          </div>

          <!-- ─── All-Cards Billing & Statement Calendar Strip ─── -->
          ${allCards.length > 0 ? this._renderBillingCalendarStrip(allCards, service) : ''}

          <!-- ─── "Which Card to Swipe Today?" Smart Grace Arbitrage Bar ─── -->
          ${allCards.length > 0 ? `
            <div class="cc-smart-swipe-container">
              <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 8px; flex-wrap:wrap; gap:6px;">
                <div style="display:flex; align-items:center; gap:6px; font-size:12.5px; font-weight:700; color:var(--text);">
                  <span>⚡</span> Which card to swipe today?
                  <span style="font-size:10px; background:rgba(6,182,212,0.2); color:#06b6d4; padding:2px 7px; border-radius:10px; font-weight:700;">Interest-Free Arbitrage</span>
                </div>
                <div class="cc-smart-chips-row">
                  ${['Dining', 'Shopping', 'Fuel', 'Travel', 'Groceries', 'Utilities'].map(cat => `
                    <button class="cc-smart-chip ${_activeCategory === cat ? 'active' : ''}" onclick="window.LM_CreditCardsUI.setSwipeCategory('${cat}')">
                      ${cat === 'Dining' ? '🍔' : cat === 'Shopping' ? '🛍️' : cat === 'Fuel' ? '⛽' : cat === 'Travel' ? '✈️' : cat === 'Groceries' ? '🛒' : '💡'} ${cat}
                    </button>
                  `).join('')}
                </div>
              </div>
              <div id="ccSmartWinnerWrap">
                ${this._renderSmartWinnerContent()}
              </div>
            </div>
          ` : ''}

          <!-- ─── Toolbar & Filters ─── -->
          <div class="cc-toolbar">
            <div class="cc-filters">
              <button class="cc-filter-pill ${_activeFilter === 'all' ? 'active' : ''}"
                      onclick="window.LM_CreditCardsUI.setFilter('all')">
                All Cards (${allCards.length})
              </button>
              <button class="cc-filter-pill ${_activeFilter === 'due_soon' ? 'active' : ''}"
                      onclick="window.LM_CreditCardsUI.setFilter('due_soon')">
                ⚠️ Due Soon / Overdue (${allCards.filter(c => { var d = service.getDueCountdown(c); return !d.isPaid && (d.isDueSoon || d.isDueToday || d.isOverdue); }).length})
              </button>
              <button class="cc-filter-pill ${_activeFilter === 'high_util' ? 'active' : ''}"
                      onclick="window.LM_CreditCardsUI.setFilter('high_util')">
                🔥 High Utilization (&gt;30%) (${allCards.filter(c => (Number(c.current_due || 0) / Math.max(1, Number(c.credit_limit || 1))) > 0.3).length})
              </button>
              <button class="cc-filter-pill ${_activeFilter === 'cleared' ? 'active' : ''}"
                      onclick="window.LM_CreditCardsUI.setFilter('cleared')">
                ✅ Cleared / Zero Due (${allCards.filter(c => Number(c.current_due || 0) <= 0).length})
              </button>
            </div>
          </div>

          <!-- ─── Cards Grid ─── -->
          ${filteredCards.length === 0 ? this._renderEmptyState() : `
            <div class="cc-grid">
              ${filteredCards.map(c => this._renderCardItem(c)).join('')}
            </div>
          `}

        </div>
      `;

      container.innerHTML = html;
      if (window.LM_attachCardPhysics) {
        setTimeout(window.LM_attachCardPhysics, 50);
      }
    },

    /**
     * Render chronological upcoming Statement Dates & Payment Due Dates across all cards
     */
    _renderBillingCalendarStrip: function (allCards, service) {
      var events = [];
      allCards.forEach(function (card) {
        if (!card || card.is_active === false) return;
        var brk = service.getDueBreakdown ? service.getDueBreakdown(card) : { payableDue: Number(card.current_due || 0), unbilledSpend: 0 };
        var dueInfo = service.getDueCountdown(card);
        var stmtInfo = service.getStatementCountdown(card);
        var title = (card.card_name || 'Card');

        if (stmtInfo.nextStatementDate && stmtInfo.nextStatementDate !== 'N/A') {
          events.push({
            sortDays: stmtInfo.daysUntilStatement != null ? stmtInfo.daysUntilStatement : 99,
            date: stmtInfo.nextStatementDate,
            days: stmtInfo.daysUntilStatement,
            kind: 'stmt',
            cls: 'is-stmt',
            icon: '📄',
            title: title + ' Statement',
            sub: stmtInfo.isStatementToday ? 'Closes TODAY' : (stmtInfo.daysUntilStatement === 1 ? 'Tomorrow' : 'In ' + stmtInfo.daysUntilStatement + 'd'),
            amount: brk.unbilledSpend > 0 ? 'Unbilled ' + _fmtINR(brk.unbilledSpend) : 'Cycle Close',
            action: "window.LM_CreditCardsUI.openCloseStatementModal('" + card.id + "')"
          });
        }

        var nextDue = brk.payableDue > 0 ? dueInfo.nextDueDate : dueInfo.upcomingDueDate;
        var dDays = brk.payableDue > 0 ? dueInfo.daysUntilDue : dueInfo.daysUntilUpcomingDue;
        if (nextDue && nextDue !== 'N/A' && nextDue !== 'Cleared') {
          var cls = brk.payableDue > 0
            ? (dueInfo.isOverdue ? 'is-overdue' : (dueInfo.isDueSoon || dueInfo.isDueToday) ? 'is-due-soon' : 'is-cleared')
            : 'is-cleared';
          events.push({
            sortDays: dDays != null ? dDays : 99,
            date: nextDue,
            days: dDays,
            kind: 'due',
            cls: cls,
            icon: brk.payableDue > 0 ? (dueInfo.isOverdue ? '🚨' : '💳') : '✅',
            title: title + ' Due' + (card.autopay_enabled ? ' ⚡' : ''),
            sub: brk.payableDue > 0 ? dueInfo.statusText : ('Cleared · Next ' + nextDue),
            amount: brk.payableDue > 0 ? _fmtINR(brk.payableDue) : '₹0 Due',
            action: brk.payableDue > 0
              ? "window.LM_CreditCardsUI.showPayBillModal('" + card.id + "')"
              : "window.LM_CreditCardsUI.openAlertSettingsModal('" + card.id + "')"
          });
        }
      });

      if (!events.length) return '';
      events.sort(function (a, b) { return a.sortDays - b.sortDays; });

      return `
        <div class="cc-calendar-strip">
          <div class="cc-calendar-strip-head">
            <div class="cc-calendar-strip-title">
              <span>🗓️</span> Billing &amp; Statement Schedule
              <span style="font-size:10.5px; color:var(--text-3); font-weight:500;">(Click any event to Confirm Statement or Pay Bill)</span>
            </div>
            <button type="button" class="cc-btn-edit" style="padding:4px 10px; font-size:11px;" onclick="window.LM_CreditCardsUI.importCardStatement()">
              📥 Import Card Statement
            </button>
          </div>
          <div class="cc-calendar-events">
            ${events.map(function (ev) {
              return `
                <div class="cc-cal-pill ${ev.cls}" onclick="${ev.action}">
                  <div>
                    <div style="font-size:11.5px; font-weight:700; color:var(--text);">${ev.icon} ${_escape(ev.title)}</div>
                    <div style="font-size:10.5px; color:var(--text-3); margin-top:2px;">${_escape(ev.date)} · ${_escape(ev.sub)}</div>
                  </div>
                  <div style="font-size:11.5px; font-weight:800; color:${ev.cls === 'is-overdue' ? 'var(--rose)' : ev.kind === 'stmt' ? '#38bdf8' : 'var(--emerald)'}; white-space:nowrap;">
                    ${ev.amount}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;
    },

    /**
     * Render smart winner content inside arbitrage box
     */
    _renderSmartWinnerContent: function () {
      var service = window.LM_CreditCardsService;
      var cards = service ? service.getAllCards() : [];
      if (!cards.length) return '';

      var best = null;
      if (window.LM_CardOptimizer) {
        best = window.LM_CardOptimizer.getBestCardForCategory(_activeCategory, cards);
      }

      if (!best || !best.card) {
        best = {
          card: cards[0],
          normalized: { cardName: cards[0].card_name, bankName: cards[0].bank_name },
          graceDays: 30,
          rewardMultiplier: 2.0,
          perkDesc: 'Standard Rewards'
        };
      }

      var card = best.card;
      return `
        <div class="cc-smart-winner-card">
          <div style="display:flex; align-items:center; gap:12px;">
            <div style="width:38px; height:26px; border-radius:5px; background:linear-gradient(135deg,#1e293b,#0f172a); border:1px solid rgba(255,255,255,0.2); display:flex; align-items:center; justify-content:center; font-size:12px;">
              💳
            </div>
            <div>
              <div style="font-size:11px; color:var(--text-3);">Recommended for ${_escape(_activeCategory)}:</div>
              <div style="font-size:13.5px; font-weight:800; color:#38bdf8;">
                ${_escape(card.card_name)} <span style="font-size:11px; opacity:0.8; font-weight:500;">(${_escape(card.bank_name || 'Bank')})</span>
              </div>
            </div>
          </div>

          <div style="display:flex; align-items:center; gap:14px;">
            <div style="text-align:right;">
              <span style="display:inline-block; font-size:11px; font-weight:700; color:#10b981; background:rgba(16,185,129,0.15); padding:2px 8px; border-radius:6px;">
                ✨ ${best.perkDesc || (best.rewardMultiplier + 'x Rewards')}
              </span>
              <div style="font-size:11px; color:#f59e0b; font-weight:600; margin-top:2px;">
                ⚡ ${best.graceDays} Days Interest-Free Active
              </div>
            </div>
            <button style="background:linear-gradient(135deg,var(--teal),#0d9488); border:none; color:#fff; border-radius:8px; padding:6px 12px; font-size:11px; font-weight:700; cursor:pointer;" onclick="window.LM_CreditCardsUI.showSpendSimulator('${card.id}')">
              Simulate Swipe →
            </button>
          </div>
        </div>
      `;
    },

    /**
     * Render empty state
     */
    _renderEmptyState: function () {
      return `
        <div class="cc-empty-state">
          <div class="cc-empty-icon">💳</div>
          <div class="cc-empty-title">No Credit Cards Found</div>
          <div class="cc-empty-desc">
            ${_activeFilter !== 'all' ? 'No cards match this filter. Try selecting "All Cards".' : 'Add your credit cards to effortlessly monitor billing cycles, due dates, limits, and timely payment reminders.'}
          </div>
          ${_activeFilter !== 'all' ? `
            <button class="cc-filter-pill active" onclick="window.LM_CreditCardsUI.setFilter('all')">View All Cards</button>
          ` : `
            <button class="cc-add-btn" onclick="window.LM_CreditCardsUI.showAddEditModal()">＋ Add Your First Card</button>
          `}
        </div>
      `;
    },

    /**
     * Render individual realistic credit card item with 3D Flip
     */
    _renderCardItem: function (card) {
      var service = window.LM_CreditCardsService;
      var dueInfo = service.getDueCountdown(card);
      var stmtInfo = service.getStatementCountdown(card);
      var brk = service.getDueBreakdown ? service.getDueBreakdown(card) : { totalDue: Number(card.current_due || 0), statementDue: Number(card.current_due || 0), unbilledSpend: 0, payableDue: Number(card.current_due || 0) };
      var cycleTimeline = service.getCycleTimeline ? service.getCycleTimeline(card) : null;

      var limit = Number(card.credit_limit || 0);
      var currentDue = brk.totalDue;
      var available = Number(card.available_limit !== undefined ? card.available_limit : Math.max(0, limit - currentDue));
      var minDue = Number(card.min_due || 0);

      var utilPct = limit > 0 ? Math.min(100, Math.round((currentDue / limit) * 1000) / 10) : 0;
      var utilCls = utilPct > 50 ? 'util-danger' : utilPct > 30 ? 'util-moderate' : 'util-safe';

      // Badge styling
      var badgeCls = dueInfo.isPaid ? 'cleared'
        : dueInfo.isOverdue ? 'overdue'
        : (dueInfo.isDueSoon || dueInfo.isDueToday) ? 'duesoon' : 'active-grace';

      var badgeIcon = dueInfo.isPaid ? '✅' : dueInfo.isOverdue ? '🚨' : dueInfo.isDueSoon ? '⏳' : '📅';

      var holderName = window.LM_Auth?.getCurrentUser?.()?.username || 'CARDMEMBER';
      var theme = card.color_theme || 'theme-midnight';

      // Billing Cycle Timeline Calculations
      var now = new Date();
      var curDay = now.getDate();
      var stmtDay = parseInt(card.statement_day, 10) || 15;
      var dueDay = parseInt(card.due_day, 10) || 5;

      var graceRemaining = 30;
      if (window.LM_CardOptimizer) {
        graceRemaining = window.LM_CardOptimizer.calculateRemainingGraceDays(stmtDay, dueDay);
      }

      // True billing cycle progress from lastStatementDate -> nextStatementDate
      var cycleProgressPct = cycleTimeline ? cycleTimeline.progressPct : Math.min(100, Math.max(5, Math.round((curDay / 30) * 100)));
      var dueMarkerPct = cycleTimeline ? cycleTimeline.dueMarkerPct : null;

      // Network badge styling
      var network = card.card_network || 'Visa';
      var networkSymbol = network === 'Mastercard' ? '🔴🟠' : network === 'RuPay' ? '🇮🇳' : network === 'Amex' ? '🟦' : '💳';

      // Perks & Lounge
      var perks = Array.isArray(card.perks) ? card.perks : (card.notes ? [card.notes] : []);
      var loungeTotal = parseInt(card.lounge_total, 10) || 0;
      var loungeUsed = parseInt(card.lounge_used, 10) || 0;
      var milestoneTarget = Number(card.milestone_target || 0);
      var milestoneSpent = Number(card.milestone_spent || 0);
      var milestonePct = milestoneTarget > 0 ? Math.min(100, Math.round((milestoneSpent / milestoneTarget) * 100)) : 0;
      var feeWaiverTarget = Number(card.fee_waiver_target || 0);
      var feeWaiverPct = feeWaiverTarget > 0 ? Math.min(100, Math.round((milestoneSpent / feeWaiverTarget) * 100)) : 0;
      var rewardPts = parseInt(card.reward_points, 10) || 0;

      return `
        <div class="cc-card-item">
          <!-- ─── 3D Dual-Sided Flip Container ─── -->
          <div class="cc-flip-container" id="ccFlipContainer_${card.id}">
            <div class="cc-flipper cc-flipper-target" id="ccFlipper_${card.id}">

              <!-- ─── FRONT FACE ─── -->
              <div class="cc-card-front cc-card-art ${theme}">
                <div class="cc-holographic-glare"></div>

                <!-- Top Row: Bank, Model, Live Badge & Flip Button -->
                <div class="cc-card-top">
                  <div>
                    <div class="cc-bank-name">${_escape(card.bank_name || 'BANK')}</div>
                    <div class="cc-card-model">${_escape(card.card_name || 'Credit Card')}</div>
                  </div>
                  <div style="display:flex; align-items:center; gap:8px;">
                    <div class="cc-card-live-badge ${badgeCls}">
                      <span>${badgeIcon}</span>
                      <span>${dueInfo.statusText}</span>
                    </div>
                    <button class="cc-flip-toggle-btn" onclick="event.stopPropagation(); window.LM_CreditCardsUI.toggleFlip('${card.id}')" title="Flip to see back details">
                      🔄 Flip
                    </button>
                  </div>
                </div>

                <!-- Middle: EMV Chip & NFC Contactless -->
                <div class="cc-chip-row">
                  <div class="cc-emv-chip"></div>
                  <div class="cc-nfc-icon">📶</div>
                  <div style="margin-left:auto; font-size:11px; font-weight:800; background:rgba(255,255,255,0.18); padding:3px 9px; border-radius:6px; letter-spacing:0.05em; text-transform:uppercase;">
                    ${networkSymbol} ${_escape(network)}
                  </div>
                </div>

                <!-- Masked Card Number -->
                <div class="cc-number">•••• •••• •••• ${_escape(card.last_4_digits || '0000')}</div>

                <!-- Bottom Row: Cardholder, Available, Due/Stmt -->
                <div class="cc-card-bottom">
                  <div>
                    <div class="cc-holder-label">CARDHOLDER</div>
                    <div class="cc-holder-name">${_escape(holderName)}</div>
                  </div>
                  <div style="text-align:center;">
                    <div class="cc-holder-label">AVAILABLE LIMIT</div>
                    <div class="cc-dates-val blur-val" style="color:#34d399;">${_fmtINR(available)}</div>
                  </div>
                  <div style="text-align:right;">
                    <div class="cc-dates-label">DUE / STMT</div>
                    <div class="cc-dates-val">${card.due_day || '05'}th · ${card.statement_day || '15'}th</div>
                  </div>
                </div>
              </div>

              <!-- ─── BACK FACE ─── -->
              <div class="cc-card-back cc-card-art ${theme}">
                <div class="cc-holographic-glare"></div>

                <!-- Magstripe -->
                <div class="cc-back-magstripe"></div>

                <!-- Signature panel & CVV box -->
                <div class="cc-back-signature-row">
                  <div class="cc-back-sig-panel">
                    <span>${_escape(holderName)}</span>
                  </div>
                  <div class="cc-back-cvv-box" onclick="event.stopPropagation(); window.LM_CreditCardsUI.toggleCvv('${card.id}')" title="Click to reveal/hide CVV">
                    <span style="font-size:10px; color:#64748b; font-weight:700;">CVV</span>
                    <span id="ccCvv_${card.id}">${card.cvv ? '•••' : 'Not Set'}</span>
                    <span style="font-size:11px;">👁️</span>
                  </div>
                </div>

                <!-- Perks Overview & Customer Care -->
                <div class="cc-back-perks-list">
                  <div style="font-weight:700; color:#38bdf8; display:flex; justify-content:space-between;">
                    <span>Security &amp; Benefits</span>
                    <span>${card.international_enabled ? '🌐 International' : '🇮🇳 Domestic Only'}</span>
                  </div>
                  <div>• Bank Helpline: <strong>${card.bank_helpline ? _escape(card.bank_helpline) : 'Not set (Edit card)'}</strong>${card.expiry_date ? ` · Exp: <strong>${_escape(card.expiry_date)}</strong>` : ''}</div>
                  <div>• Contactless Tap &amp; Pay: <strong>${card.contactless_enabled !== false ? 'Active' : 'Disabled'}</strong></div>
                  ${perks.length > 0 ? `<div>• Perks: <strong>${_escape(perks[0])}</strong></div>` : ''}
                </div>

                <div style="display:flex; justify-content:space-between; align-items:center; margin-top:8px;">
                  <span style="font-size:10px; opacity:0.75;">Authorized Signature Required</span>
                  <button class="cc-flip-toggle-btn" onclick="event.stopPropagation(); window.LM_CreditCardsUI.toggleFlip('${card.id}')">
                    🔄 Flip Back
                  </button>
                </div>
              </div>

            </div>
          </div>

          <!-- ─── Card Details & Interactive Controls Container ─── -->
          <div class="cc-details-card">

            <!-- Real-Time Billing Cycle Progress Timeline -->
            <div class="cc-cycle-timeline-wrap">
              <div class="cc-cycle-header">
                <span class="cc-cycle-title">
                  <span>📅</span> Billing Cycle Timeline
                </span>
                <span class="cc-cycle-countdown" style="background:${dueInfo.isOverdue ? 'rgba(251,113,133,0.2)' : stmtInfo.isStatementToday ? 'rgba(56,189,248,0.2)' : 'rgba(56,189,248,0.15)'}; color:${dueInfo.isOverdue ? '#fb7185' : '#38bdf8'};">
                  ${dueInfo.isOverdue ? dueInfo.statusText : (stmtInfo.isStatementToday ? '📄 Statement Generates Today!' : (graceRemaining + 'd 0% Interest Window'))}
                </span>
              </div>
              <div class="cc-cycle-track" style="position:relative;">
                <div class="cc-cycle-fill" style="width:${cycleProgressPct}%;"></div>
                ${dueMarkerPct !== null ? `<div class="cc-cycle-due-marker" style="left:${dueMarkerPct}%;" title="Payment Due (${dueInfo.upcomingDueDate})"></div>` : ''}
                <div class="cc-cycle-marker-dot" style="left:${cycleProgressPct}%;" title="Cycle progress: ${cycleProgressPct}%"></div>
              </div>
              <div class="cc-cycle-steps">
                <span>Next Stmt: <strong>${stmtInfo.nextStatementDate !== 'N/A' ? stmtInfo.nextStatementDate : (stmtDay + 'th')}</strong> (${stmtInfo.daysUntilStatement === 0 ? 'Today' : (stmtInfo.daysUntilStatement + 'd')})</span>
                <span>Next Due: <strong>${dueInfo.upcomingDueDate && dueInfo.upcomingDueDate !== 'N/A' ? dueInfo.upcomingDueDate : (dueDay + 'th')}</strong>${minDue > 0 ? ' · Min ' + _fmtINR(minDue) : ''}</span>
              </div>
            </div>

            <!-- Outstanding Due, Billed/Unbilled Split & Countdown Badge -->
            <div class="cc-dues-row" style="margin-top:4px;">
              <div class="cc-due-amount-wrap">
                <span class="cc-due-label">Current Outstanding ${card.autopay_enabled ? '<span style="color:#38bdf8; font-weight:700;">· ⚡ Auto-Pay</span>' : ''}</span>
                <span class="cc-due-val blur-val" style="color: ${currentDue > 0 ? 'var(--rose)' : 'var(--emerald)'};">
                  ${_fmtINR(currentDue)}
                </span>
                ${(brk.unbilledSpend > 0 || brk.statementDue !== currentDue) ? `
                  <div class="cc-split-pills">
                    <span class="cc-split-chip">📄 Billed: <strong class="blur-val">${_fmtINR(brk.statementDue)}</strong></span>
                    <span class="cc-split-chip">🧾 Unbilled: <strong class="blur-val">${_fmtINR(brk.unbilledSpend)}</strong></span>
                  </div>
                ` : ''}
              </div>
              <div class="cc-countdown-badge ${dueInfo.isPaid ? 'badge-paid' : dueInfo.isOverdue ? 'badge-overdue' : (dueInfo.isDueSoon || dueInfo.isDueToday) ? 'badge-duesoon' : 'badge-dueok'}">
                <span>${badgeIcon}</span>
                <span>${dueInfo.statusText}</span>
              </div>
            </div>

            ${(rewardPts > 0 || feeWaiverTarget > 0 || Number(card.annual_fee || 0) > 0) ? `
              <div class="cc-split-pills" style="margin-top:2px;">
                ${rewardPts > 0 ? `<span class="cc-split-chip">🎁 <strong>${rewardPts.toLocaleString('en-IN')}</strong> pts</span>` : ''}
                ${feeWaiverTarget > 0 ? `<span class="cc-split-chip">🛡️ Fee Waiver: <strong>${feeWaiverPct}%</strong> (<span class="blur-val">${_fmtINR(milestoneSpent)}</span>/${_fmtINR(feeWaiverTarget)})</span>` : (Number(card.annual_fee || 0) > 0 ? `<span class="cc-split-chip">Annual Fee: <span class="blur-val">${_fmtINR(card.annual_fee)}</span></span>` : '')}
              </div>
            ` : ''}

            <!-- Utilization Progress Bar -->
            <div class="cc-util-wrap">
              <div class="cc-util-header">
                <span>Credit Utilization: <strong>${utilPct}%</strong></span>
                <span>Avail: <strong class="blur-val">${_fmtINR(available)}</strong> / <span class="blur-val">${_fmtINR(limit)}</span></span>
              </div>
              <div class="cc-util-track">
                <div class="cc-util-fill ${utilCls}" style="width: ${utilPct}%;"></div>
              </div>
            </div>

            <!-- Airport Lounge & Milestone Trackers -->
            ${(loungeTotal > 0 || milestoneTarget > 0) ? `
              <div class="cc-perks-widget">
                ${loungeTotal > 0 ? `
                  <div class="cc-perk-box">
                    <div style="display:flex; justify-content:space-between; align-items:center;">
                      <span style="color:var(--text-3);">✈️ Lounge Visits</span>
                      <strong style="color:var(--teal);">${loungeUsed}/${loungeTotal} Used</strong>
                    </div>
                    <div class="cc-lounge-dots">
                      ${Array.from({ length: loungeTotal }).map((_, idx) => `
                        <div class="cc-lounge-dot ${idx < loungeUsed ? 'used' : ''}"></div>
                      `).join('')}
                    </div>
                    <div style="display:flex; gap:6px; margin-top:4px;">
                      <button style="flex:1; background:rgba(6,182,212,0.15); border:1px solid rgba(6,182,212,0.3); color:#06b6d4; border-radius:6px; padding:3px 6px; font-size:10px; font-weight:700; cursor:pointer;" onclick="window.LM_CreditCardsUI.logLoungeVisit('${card.id}')">
                        +1 Visit
                      </button>
                      <button style="background:rgba(255,255,255,0.06); border:1px solid var(--border); color:var(--text-3); border-radius:6px; padding:3px 6px; font-size:10px; cursor:pointer;" onclick="window.LM_CreditCardsUI.resetLoungeVisits('${card.id}')" title="Reset for new quarter">
                        🔄
                      </button>
                    </div>
                  </div>
                ` : ''}

                ${milestoneTarget > 0 ? `
                  <div class="cc-perk-box">
                    <div style="display:flex; justify-content:space-between; align-items:center;">
                      <span style="color:var(--text-3);">🎯 Milestone Target</span>
                      <strong style="color:#f59e0b;">${milestonePct}%</strong>
                    </div>
                    <div class="cc-util-track" style="height:5px; margin:4px 0;">
                      <div class="cc-util-fill util-safe" style="width:${milestonePct}%; background:#f59e0b;"></div>
                    </div>
                    <div style="font-size:10px; color:var(--text-3);">
                      <span class="blur-val">${_fmtINR(milestoneSpent)}</span> / <span class="blur-val">${_fmtINR(milestoneTarget)}</span>
                      ${card.milestone_reward ? `• 🎁 ${_escape(card.milestone_reward)}` : ''}
                    </div>
                  </div>
                ` : ''}
              </div>
            ` : ''}

            ${card.notes ? `
              <div style="font-size: 11px; color: var(--text-3); background: var(--bg); padding: 6px 10px; border-radius: 6px; font-style: italic; margin-top: 6px;">
                💡 ${_escape(card.notes)}
              </div>
            ` : ''}

            <!-- Card Actions Row -->
            <div class="cc-actions-row" style="flex-wrap:wrap;">
              <button class="cc-btn-pay" onclick="window.LM_CreditCardsUI.showPayBillModal('${card.id}')">
                💳 Pay Bill
              </button>
              <button class="cc-btn-edit" onclick="window.LM_CreditCardsUI.openCloseStatementModal('${card.id}')" title="Confirm Statement Bill / Close Billing Cycle">
                📄 Statement
              </button>
              <button class="cc-btn-edit" onclick="window.LM_CreditCardsUI.openAlertSettingsModal('${card.id}')" title="Statement, Due Date & CIBIL Alert Preferences">
                🔔 Alerts
              </button>
              <button class="cc-btn-edit" onclick="window.LM_CreditCardsUI.importCardStatement('${card.id}')" title="Import Card Statement PDF/CSV">
                📥 Import
              </button>
              <button class="cc-btn-edit" onclick="window.LM_CreditCardsUI.showSpendSimulator('${card.id}')" title="Simulate Spend on this Card">
                ⚡ Simulate
              </button>
              <button class="cc-btn-edit" onclick="window.LM_CreditCardsUI.showHistoryModal('${card.id}')" title="Payment History">
                📜 History
              </button>
              <button class="cc-btn-edit" onclick="window.LM_CreditCardsUI.showAddEditModal('${card.id}')" title="Edit Card">
                ✏️ Edit
              </button>
              <button class="cc-btn-delete" onclick="window.LM_CreditCardsUI.confirmDelete('${card.id}')" title="Delete Card">
                🗑️
              </button>
            </div>

          </div>
        </div>
      `;
    },

    /**
     * Log an airport lounge visit on card
     */
    logLoungeVisit: async function (cardId) {
      if (window.LM_CreditCardsService) {
        await window.LM_CreditCardsService.logLoungeVisit(cardId);
        this.render();
        if (window.LM_Haptic) window.LM_Haptic.success();
      }
    },

    /**
     * Reset lounge visits on card
     */
    resetLoungeVisits: async function (cardId) {
      var ok = window.LM_Dialog?.confirm
        ? await window.LM_Dialog.confirm('Reset lounge visits to 0 for a new quarter?', { title: 'Reset Lounge Visits', confirmText: 'Reset' })
        : confirm('Reset lounge visits to 0 for a new quarter?');
      if (ok && window.LM_CreditCardsService) {
        await window.LM_CreditCardsService.resetLoungeVisits(cardId);
        this.render();
      }
    },

    /**
     * Show Spend Simulator Modal
     */
    /**
     * Spend Impact Simulator Page (#page-card-simulator)
     */
    showSpendSimulator: function (preselectedCardId) {
      var service = window.LM_CreditCardsService;
      var cards = service ? (typeof service.getAllCards === 'function' ? service.getAllCards() : (service.getCards ? service.getCards() : [])) : [];
      var pageHost = document.getElementById('cardSimulatorPageContent');
      var isPageMode = !!(pageHost && typeof window.LM_mountToolPage === 'function');

      if (!cards.length) {
        if (isPageMode) {
          window.LM_mountToolPage('card-simulator', pageHost, `
            <div class="lm-tool-page-wrap">
              <div class="lm-tool-top-head">
                <div><h2 class="lm-tool-title">⚡ Credit Spend Simulator</h2><p class="lm-tool-sub">Add a credit card first to simulate spend utilization &amp; rewards.</p></div>
                <button type="button" class="lm-tool-btn-primary" onclick="window.showPage?.('credit-cards')">Go to Credit Cards</button>
              </div>
            </div>
          `, { title: 'Spend Simulator', subpage: true });
        } else if (typeof showToast === 'function') {
          showToast('Please add at least one credit card first', 'info');
        }
        return;
      }

      var activeId = preselectedCardId || cards[0].id;
      var card = service.getCardById(activeId) || cards[0];

      var simMarkup = `
        <div class="${isPageMode ? 'lm-tool-page-wrap' : 'modal-box glass'}" style="${isPageMode ? '' : 'max-width: 500px; width: 95%; padding: 24px; border-radius: 18px;'}">
          <div class="${isPageMode ? 'lm-tool-top-head' : ''}" style="${isPageMode ? '' : 'display:flex; justify-content:space-between; align-items:center; margin-bottom: 16px; border-bottom: 1px solid var(--lm-m3-divider); padding-bottom: 12px;'}">
            <div>
              <h2 class="lm-tool-title" style="margin:0;">⚡ Credit Spend Simulator</h2>
              <p class="lm-tool-sub" style="margin:2px 0 0;">Test prospective purchase impacts on utilization, credit score &amp; reward yields</p>
            </div>
            ${isPageMode ? '' : '<button type="button" onclick="window.LM_CreditCardsUI.closeModal(\'ccSimulatorModal\')" style="background:none; border:none; font-size:24px; color:var(--text-3); cursor:pointer;" aria-label="Close">&times;</button>'}
          </div>

          <div class="${isPageMode ? 'lm-tool-card' : ''}" style="display:flex;flex-direction:column;gap:14px;">
            <div>
              <label class="form-label" style="font-size: 12px; font-weight: 700;">Select Card to Test</label>
              <select id="simCardSelect" class="form-input" onchange="window.LM_CreditCardsUI.handleSpendSimulation()">
                ${cards.map(c => `
                  <option value="${c.id}" ${c.id === activeId ? 'selected' : ''}>
                    ${_escape(c.bank_name)} ${_escape(c.card_name)} (Avail: ${_fmtINR(c.available_limit || (c.credit_limit - c.current_due))})
                  </option>
                `).join('')}
              </select>
            </div>

            <div>
              <label class="form-label" style="font-size: 12px; font-weight: 700;">Simulated Spend Amount (₹)</label>
              <input type="number" id="simSpendAmount" class="form-input" min="100" step="500" value="15000" oninput="window.LM_CreditCardsUI.handleSpendSimulation()">
              <input type="range" id="simSpendSlider" min="500" max="100000" step="500" value="15000" style="width:100%; margin-top:8px; accent-color:var(--lm-cobalt,#0f5ce8);" oninput="document.getElementById('simSpendAmount').value = this.value; window.LM_CreditCardsUI.handleSpendSimulation();">
            </div>

            <div>
              <label class="form-label" style="font-size: 12px; font-weight: 700;">Spend Category</label>
              <select id="simCategorySelect" class="form-input" onchange="window.LM_CreditCardsUI.handleSpendSimulation()">
                <option value="Shopping">🛍️ Online Shopping</option>
                <option value="Dining">🍔 Food &amp; Dining</option>
                <option value="Fuel">⛽ Fuel &amp; Gas</option>
                <option value="Travel">✈️ Travel &amp; Flights</option>
                <option value="Groceries">🛒 Groceries &amp; Supermarket</option>
                <option value="Utilities">💡 Utilities &amp; Bills</option>
              </select>
            </div>

            <div id="simResultsBox"></div>

            <div style="display:flex; justify-content:flex-end; gap:10px; margin-top: 6px;">
              ${isPageMode ? '' : '<button type="button" class="lm-tool-btn-ghost" onclick="window.LM_CreditCardsUI.closeModal(\'ccSimulatorModal\')">Close</button>'}
              <button type="button" class="lm-tool-btn-primary" onclick="window.LM_CreditCardsUI.applySimulatedSpend()">
                📝 Record as Transaction
              </button>
            </div>
          </div>
        </div>
      `;

      if (isPageMode) {
        window.LM_mountToolPage('card-simulator', pageHost, simMarkup, {
          title: 'Spend Simulator',
          sub: _escape(card.bank_name + ' ' + card.card_name),
          subpage: true
        });
      } else {
        var modalContainer = document.getElementById('creditCardModals');
        if (!modalContainer) {
          modalContainer = document.createElement('div');
          modalContainer.id = 'creditCardModals';
          document.body.appendChild(modalContainer);
        }
        modalContainer.innerHTML = `<div class="modal-overlay show" id="ccSimulatorModal" style="display:flex;">${simMarkup}</div>`;
      }

      this.handleSpendSimulation();
    },

    /**
     * Compute and render spend simulation outcomes in real-time
     */
    handleSpendSimulation: function () {
      var cardId = document.getElementById('simCardSelect')?.value;
      var amt = parseFloat(document.getElementById('simSpendAmount')?.value) || 0;
      var cat = document.getElementById('simCategorySelect')?.value || 'Shopping';
      var box = document.getElementById('simResultsBox');
      if (!box || !cardId) return;

      var sim = window.LM_CreditCardsService?.simulateSpend(cardId, amt, cat);
      if (!sim) return;

      box.innerHTML = `
        <div style="background:var(--bg2,#11151f); border:1px solid var(--border); border-radius:12px; padding:14px; display:flex; flex-direction:column; gap:10px;">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <span style="font-size:12px; color:var(--text-3);">Card Utilization:</span>
            <span style="font-size:13px; font-weight:700;">
              ${sim.currentCardUtil}% → <strong style="color:${sim.newCardUtil > 50 ? 'var(--rose)' : sim.newCardUtil > 30 ? 'var(--gold)' : 'var(--emerald)'};">${sim.newCardUtil}%</strong>
            </span>
          </div>

          <div style="display:flex; justify-content:space-between; align-items:center;">
            <span style="font-size:12px; color:var(--text-3);">Portfolio Credit Health:</span>
            <span style="font-size:11px; font-weight:700; color:${sim.healthColor}; background:rgba(0,0,0,0.3); padding:3px 8px; border-radius:6px;">
              ${sim.healthStatus} (${sim.newPortfolioUtil}%)
            </span>
          </div>

          <div style="display:flex; justify-content:space-between; align-items:center;">
            <span style="font-size:12px; color:var(--text-3);">0% Interest Grace Window:</span>
            <span style="font-size:13px; font-weight:700; color:#38bdf8;">
              ⚡ ${sim.graceDays} Days before payment
            </span>
          </div>

          <div style="display:flex; justify-content:space-between; align-items:center; border-top:1px dashed var(--border); padding-top:8px;">
            <span style="font-size:12px; color:var(--text-3);">Projected Rewards:</span>
            <span style="font-size:13px; font-weight:800; color:#10b981;">
              ✨ ${_fmtINR(sim.projectedCashback)} (${sim.perkDesc})
            </span>
          </div>
          ${sim.isOverLimit ? `
            <div style="color:var(--rose); font-size:11px; font-weight:700; margin-top:4px;">
              ⚠️ Warning: This purchase exceeds the available credit limit on this card!
            </div>
          ` : ''}
        </div>
      `;
    },

    /**
     * Convert simulated spend into a real recorded transaction
     */
    applySimulatedSpend: async function () {
      var cardId = document.getElementById('simCardSelect')?.value;
      var amt = parseFloat(document.getElementById('simSpendAmount')?.value) || 0;
      var cat = document.getElementById('simCategorySelect')?.value || 'Shopping';
      var card = window.LM_CreditCardsService?.getCardById(cardId);
      if (!card || amt <= 0) return;

      var now = new Date();
      var todayYMD = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
      var cardTitle = ((card.bank_name ? card.bank_name + ' ' : '') + (card.card_name || 'Credit Card')).trim();

      if (typeof window.LM_CreditCardsService.recordCardSwipe === 'function') {
        await window.LM_CreditCardsService.recordCardSwipe(cardId, amt, { billed: false });
      } else {
        var newDue = Number(card.current_due || 0) + amt;
        var newAvail = Math.max(0, Number(card.credit_limit || 0) - newDue);
        await window.LM_CreditCardsService.updateCard(cardId, {
          current_due: newDue,
          available_limit: newAvail
        });
      }

      if (window.LM_InterlinkEngine && typeof window.LM_InterlinkEngine.recordInterlinkedTx === 'function') {
        await window.LM_InterlinkEngine.recordInterlinkedTx({
          sourceModule: window.LM_InterlinkEngine.MODULES.CREDIT_CARDS,
          sourceId: card.id,
          refType: window.LM_InterlinkEngine.REF_TYPES.CARD_SWIPE,
          entityName: cardTitle + ' (•••• ' + (card.last_4_digits || '0000') + ')',
          date: todayYMD,
          type: 'out',
          amount: amt,
          category: cat,
          account: cardTitle,
          note: 'Credit Card Swipe - ' + cardTitle + ' (•••• ' + (card.last_4_digits || '0000') + ')',
          extraData: { cardId: card.id, last4: card.last_4_digits }
        });
      } else {
        var tx = {
          id: typeof uid === 'function' ? uid('tx') : ('tx_' + Date.now()),
          date: todayYMD,
          type: 'out',
          amount: amt,
          category: cat,
          account: cardTitle,
          cardId: card.id,
          note: 'Credit Card Swipe - ' + cardTitle + ' (•••• ' + (card.last_4_digits || '0000') + ')',
          profile: window.LM_Auth?.getCurrentUserId?.() || 'default',
          createdAt: new Date().toISOString()
        };

        if (typeof window.put === 'function') {
          try { await window.put('transactions', tx); } catch (e) {}
        }
        if (typeof state === 'object' && Array.isArray(state.transactions)) {
          state.transactions.push(tx);
        }
        if (window.LM_Bus) {
          window.LM_Bus.emit('lm:data:changed', { store: 'transactions' });
        }
      }

      if (window.LM_Bus) {
        window.LM_Bus.emit('lm:card:updated', { cardId: card.id, action: 'swipe' });
      }
      this.closeModal('ccSimulatorModal');
      this.render();
      if (window._currentActivePage === 'card-simulator' && typeof window.showPage === 'function') {
        window.showPage('credit-cards');
      }
      if (typeof showToast === 'function') {
        showToast('✅ Recorded ₹' + amt.toLocaleString('en-IN') + ' swipe on ' + card.card_name + ' (Unbilled Cycle)', 'success');
      }
    },

    /**
     * Show Payment History Page (#page-card-history)
     */
    showHistoryModal: function (cardId) {
      var svc = window.LM_CreditCardsService;
      var cards = svc ? (typeof svc.getAllCards === 'function' ? svc.getAllCards() : (svc.getCards ? svc.getCards() : [])) : [];
      var pageHost = document.getElementById('cardHistoryPageContent');
      var isPageMode = !!(pageHost && typeof window.LM_mountToolPage === 'function');
      var targetId = cardId || (cards[0] && cards[0].id);
      var card = targetId ? svc?.getCardById(targetId) : null;

      if (!card) {
        if (isPageMode) {
          window.LM_mountToolPage('card-history', pageHost, `
            <div class="lm-tool-page-wrap">
              <div class="lm-tool-top-head">
                <div><h2 class="lm-tool-title">📜 Bill Payment History</h2><p class="lm-tool-sub">Add a credit card first to audit bill payment history.</p></div>
                <button type="button" class="lm-tool-btn-primary" onclick="window.showPage?.('credit-cards')">Go to Credit Cards</button>
              </div>
            </div>
          `, { title: 'Card History', subpage: true });
        }
        return;
      }

      var history = svc?.getCardPaymentHistory(card.id) || [];

      var historyMarkup = `
        <div class="${isPageMode ? 'lm-tool-page-wrap' : 'modal-box glass'}" style="${isPageMode ? '' : 'max-width: 480px; width: 95%; max-height: 85vh; overflow-y:auto; padding: 24px; border-radius: 18px;'}">
          <div class="${isPageMode ? 'lm-tool-top-head' : ''}" style="${isPageMode ? '' : 'display:flex; justify-content:space-between; align-items:center; margin-bottom: 16px; border-bottom: 1px solid var(--lm-m3-divider); padding-bottom: 12px;'}">
            <div>
              <h2 class="lm-tool-title" style="margin:0;">📜 Bill Payment History</h2>
              <p class="lm-tool-sub" style="margin:2px 0 0;">${_escape(card.bank_name)} ${_escape(card.card_name)} (•••• ${_escape(card.last_4_digits || '0000')})</p>
            </div>
            ${isPageMode ? '' : '<button type="button" onclick="window.LM_CreditCardsUI.closeModal(\'ccHistoryModal\')" style="background:none; border:none; font-size:24px; color:var(--text-3); cursor:pointer;" aria-label="Close">&times;</button>'}
          </div>

          ${cards.length > 1 ? `
            <div class="${isPageMode ? 'lm-tool-card' : ''}" style="${isPageMode ? 'padding:10px 14px;' : 'margin-bottom:12px;'}">
              <select class="form-input" onchange="window.LM_CreditCardsUI.showHistoryModal(this.value)" style="width:100%;font-size:13px;">
                ${cards.map(c => `<option value="${_escape(c.id)}" ${c.id === card.id ? 'selected' : ''}>${_escape(c.bank_name)} ${_escape(c.card_name)} (•••• ${_escape(c.last_4_digits || '0000')})</option>`).join('')}
              </select>
            </div>
          ` : ''}

          <div class="${isPageMode ? 'lm-tool-card' : ''}">
            ${history.length === 0 ? `
              <div style="text-align:center; padding:28px 10px; color:var(--text-3); font-size:13px;">
                No payments logged yet on this card. When you pay bills using the Pay Bill button, records will appear here.
              </div>
            ` : `
              <div style="display:flex;flex-direction:column;gap:8px;">
                ${history.map(item => `
                  <div class="lm-tool-card-muted" style="display:flex; justify-content:space-between; align-items:center;">
                    <div>
                      <div style="font-size:13.5px; font-weight:700; color:#059669;">${_fmtINR(item.amount)}</div>
                      <div style="font-size:11.5px; color:var(--text-3);">From: ${_escape(item.accountId || 'Bank')} · ${_escape(item.date)}</div>
                    </div>
                    <div style="text-align:right;">
                      <div style="font-size:10.5px; color:var(--text-3);">Remaining Due:</div>
                      <div style="font-size:12.5px; font-weight:700; color:var(--text);">${_fmtINR(item.remainingDue)}</div>
                    </div>
                  </div>
                `).join('')}
              </div>
            `}
          </div>
          ${isPageMode ? '' : '<div style="display:flex; justify-content:flex-end; margin-top:20px;"><button type="button" class="lm-tool-btn-ghost" onclick="window.LM_CreditCardsUI.closeModal(\'ccHistoryModal\')">Close</button></div>'}
        </div>
      `;

      if (isPageMode) {
        window.LM_mountToolPage('card-history', pageHost, historyMarkup, {
          title: 'Card History',
          sub: _escape(card.bank_name + ' ' + card.card_name),
          subpage: true
        });
      } else {
        var modalContainer = document.getElementById('creditCardModals');
        if (!modalContainer) {
          modalContainer = document.createElement('div');
          modalContainer.id = 'creditCardModals';
          document.body.appendChild(modalContainer);
        }
        modalContainer.innerHTML = `<div class="modal-overlay show" id="ccHistoryModal" style="display:flex;">${historyMarkup}</div>`;
      }
    },

    /**
     * Show Add / Edit Credit Card Modal
     */
    showAddEditModal: function (cardId) {
      var card = cardId ? window.LM_CreditCardsService?.getCardById(cardId) : null;
      var isEdit = !!card;

      var modalContainer = document.getElementById('creditCardModals');
      if (!modalContainer) {
        modalContainer = document.createElement('div');
        modalContainer.id = 'creditCardModals';
        document.body.appendChild(modalContainer);
      } else if (modalContainer.parentNode !== document.body) {
        document.body.appendChild(modalContainer);
      }

      var selectedTheme = card?.color_theme || 'theme-midnight';
      var perksStr = Array.isArray(card?.perks) ? card.perks.join(', ') : (card?.notes || '');

      modalContainer.innerHTML = `
        <div class="modal-overlay show" id="ccFormModal" style="display:flex;">
          <div class="modal-box glass" style="max-width: 540px; width: 95%; max-height: 90vh; overflow-y: auto; padding: 24px; border-radius: 18px;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 18px; border-bottom: 1px solid var(--border); padding-bottom: 12px;">
              <h2 style="font-size: 1.25rem; font-weight:700; color:var(--text); margin:0;">
                ${isEdit ? '✏️ Edit Credit Card' : '＋ Add New Credit Card'}
              </h2>
              <button type="button" onclick="window.LM_CreditCardsUI.closeModal('ccFormModal')" style="background:none; border:none; font-size:24px; color:var(--text-3); cursor:pointer; padding:4px 8px;" aria-label="Close">&times;</button>
            </div>

            <form id="ccCardForm" onsubmit="window.LM_CreditCardsUI.handleSaveCard(event, '${cardId || ''}')">
              <div class="cc-form-grid">

                <div class="cc-form-group">
                  <label for="ccBankName">Bank Name *</label>
                  <input type="text" id="ccBankName" class="cc-input" placeholder="e.g. HDFC Bank, SBI, ICICI" required value="${_escape(card?.bank_name || '')}">
                </div>

                <div class="cc-form-group">
                  <label for="ccCardName">Card Name / Variant *</label>
                  <input type="text" id="ccCardName" class="cc-input" placeholder="e.g. Millennia, Regalia, Amazon Pay" required value="${_escape(card?.card_name || '')}">
                </div>

                <div class="cc-form-group">
                  <label for="ccNetwork">Card Network *</label>
                  <select id="ccNetwork" class="cc-input">
                    <option value="Visa" ${card?.card_network === 'Visa' ? 'selected' : ''}>Visa</option>
                    <option value="Mastercard" ${card?.card_network === 'Mastercard' ? 'selected' : ''}>Mastercard</option>
                    <option value="RuPay" ${card?.card_network === 'RuPay' ? 'selected' : ''}>RuPay</option>
                    <option value="Amex" ${card?.card_network === 'Amex' ? 'selected' : ''}>American Express</option>
                    <option value="Diners" ${card?.card_network === 'Diners' ? 'selected' : ''}>Diners Club</option>
                  </select>
                </div>

                <div class="cc-form-group">
                  <label for="ccLast4">Last 4 Digits</label>
                  <input type="text" id="ccLast4" class="cc-input" maxlength="4" placeholder="e.g. 4829" value="${_escape(card?.last_4_digits || '')}">
                </div>

                <div class="cc-form-group">
                  <label for="ccLimit">Total Credit Limit (₹) *</label>
                  <input type="number" id="ccLimit" class="cc-input" step="1000" min="0" placeholder="e.g. 150000" required value="${card?.credit_limit || ''}">
                </div>

                <div class="cc-form-group">
                  <label for="ccStatementDue">Billed Statement Due (₹)</label>
                  <input type="number" id="ccStatementDue" class="cc-input" step="1" min="0" placeholder="Due on bill due date" value="${card ? (card.statement_due ?? card.current_due ?? 0) : 0}">
                </div>

                <div class="cc-form-group">
                  <label for="ccUnbilledSpend">Unbilled Current Cycle Spend (₹)</label>
                  <input type="number" id="ccUnbilledSpend" class="cc-input" step="1" min="0" placeholder="Post-statement swipes" value="${card?.unbilled_spend || 0}">
                </div>

                <div class="cc-form-group">
                  <label for="ccMinDue">Minimum Amount Due (₹)</label>
                  <input type="number" id="ccMinDue" class="cc-input" step="1" min="0" placeholder="Auto 5% if blank" value="${card?.min_due !== undefined ? card.min_due : ''}">
                </div>

                <div class="cc-form-group">
                  <label for="ccStmtDay">Statement Generation Day (1-31) *</label>
                  <input type="number" id="ccStmtDay" class="cc-input" min="1" max="31" placeholder="e.g. 15" required value="${card?.statement_day || 15}">
                </div>

                <div class="cc-form-group">
                  <label for="ccDueDay">Payment Due Day (1-31) *</label>
                  <input type="number" id="ccDueDay" class="cc-input" min="1" max="31" placeholder="e.g. 5" required value="${card?.due_day || 5}">
                </div>

                <div class="cc-form-group">
                  <label for="ccRewardPts">Reward Points Balance</label>
                  <input type="number" id="ccRewardPts" class="cc-input" min="0" placeholder="e.g. 4250" value="${card?.reward_points || 0}">
                </div>

                <div class="cc-form-group">
                  <label for="ccFeeWaiver">Annual Fee Waiver Target (₹)</label>
                  <input type="number" id="ccFeeWaiver" class="cc-input" step="5000" min="0" placeholder="e.g. 200000" value="${card?.fee_waiver_target || 0}">
                </div>

                <div class="cc-form-group">
                  <label for="ccAnnualFee">Annual Fee (₹)</label>
                  <input type="number" id="ccAnnualFee" class="cc-input" min="0" placeholder="e.g. 1000" value="${card?.annual_fee || 0}">
                </div>

                <div class="cc-form-group">
                  <label for="ccHelpline">Bank Card Helpline</label>
                  <input type="text" id="ccHelpline" class="cc-input" placeholder="e.g. 1800-202-6161" value="${_escape(card?.bank_helpline || '')}">
                </div>

                <div class="cc-form-group">
                  <label for="ccExpiryDate">Card Expiry (MM/YY)</label>
                  <input type="text" id="ccExpiryDate" class="cc-input" maxlength="7" placeholder="e.g. 08/29" value="${_escape(card?.expiry_date || '')}">
                </div>

                <div class="cc-form-group" style="display:flex; align-items:center; gap:8px; padding-top:18px;">
                  <input type="checkbox" id="ccAutopay" ${card?.autopay_enabled ? 'checked' : ''} style="accent-color:var(--teal); width:16px; height:16px;">
                  <label for="ccAutopay" style="margin:0; cursor:pointer; font-weight:600; font-size:12px;">⚡ Auto-Pay / NACH Enabled</label>
                </div>

                <!-- Luxury Perks & Lounge Fields -->
                <div class="cc-form-group">
                  <label for="ccLoungeTotal">Quarterly Lounge Visits</label>
                  <input type="number" id="ccLoungeTotal" class="cc-input" min="0" max="20" placeholder="e.g. 4" value="${card?.lounge_total || 0}">
                </div>

                <div class="cc-form-group">
                  <label for="ccMilestoneTarget">Milestone Spend Target (₹)</label>
                  <input type="number" id="ccMilestoneTarget" class="cc-input" step="5000" min="0" placeholder="e.g. 100000" value="${card?.milestone_target || 0}">
                </div>

                <div class="cc-form-group full-width">
                  <label for="ccMilestoneReward">Milestone Reward Note</label>
                  <input type="text" id="ccMilestoneReward" class="cc-input" placeholder="e.g. ₹1,500 Amazon Gift Voucher" value="${_escape(card?.milestone_reward || '')}">
                </div>

                <div class="cc-form-group full-width">
                  <label for="ccPerks">Key Perks &amp; Cashback (comma-separated)</label>
                  <input type="text" id="ccPerks" class="cc-input" placeholder="e.g. 5% on Amazon, 4% Swiggy, 1% Fuel Waiver" value="${_escape(perksStr)}">
                </div>

                <div class="cc-form-group full-width">
                  <label>Card Color Texture Theme</label>
                  <div class="cc-theme-picker" id="ccThemePicker" style="display:flex; gap:8px; flex-wrap:wrap;">
                    ${THEMES.map(t => `
                      <div class="cc-theme-opt ${t.id === selectedTheme ? 'selected' : ''}"
                           style="background:${t.color}; width:32px; height:32px; border-radius:8px; cursor:pointer; border:2px solid ${t.id === selectedTheme ? '#38bdf8' : 'rgba(255,255,255,0.2)'};"
                           data-theme-id="${t.id}"
                           title="${t.name}"
                           onclick="window.LM_CreditCardsUI.selectTheme('${t.id}')">
                      </div>
                    `).join('')}
                  </div>
                  <input type="hidden" id="ccSelectedTheme" value="${selectedTheme}">
                </div>

                <div class="cc-form-group">
                  <label for="ccCvv">Card CVV (Optional / Masked)</label>
                  <input type="password" id="ccCvv" class="cc-input" maxlength="4" placeholder="•••" value="${_escape(card?.cvv || '')}">
                </div>

                <div class="cc-form-group">
                  <label for="ccNotes">Notes (Optional)</label>
                  <input type="text" id="ccNotes" class="cc-input" placeholder="e.g. Primary salary card" value="${_escape(card?.notes || '')}">
                </div>

              </div>

              <div class="cc-modal-actions" style="display:flex; justify-content:flex-end; gap:10px; margin-top: 24px; padding-bottom: 8px;">
                <button type="button" class="cc-btn-edit" onclick="window.LM_CreditCardsUI.closeModal('ccFormModal')">Cancel</button>
                <button type="submit" class="cc-add-btn" id="btnSaveCreditCard">${isEdit ? 'Save Changes' : '＋ Add Card'}</button>
              </div>
            </form>
          </div>
        </div>
      `;
    },

    /**
     * Select theme in modal
     */
    selectTheme: function (themeId) {
      var input = document.getElementById('ccSelectedTheme');
      if (input) input.value = themeId;

      document.querySelectorAll('#ccThemePicker .cc-theme-opt').forEach(function (el) {
        var isMatch = el.getAttribute('data-theme-id') === themeId;
        el.classList.toggle('selected', isMatch);
        el.style.borderColor = isMatch ? '#38bdf8' : 'rgba(255,255,255,0.2)';
      });
    },

    /**
     * Handle Save Card submit
     */
    handleSaveCard: async function (e, cardId) {
      if (e && e.preventDefault) e.preventDefault();
      var bankName = document.getElementById('ccBankName')?.value?.trim();
      var cardName = document.getElementById('ccCardName')?.value?.trim();
      var network = document.getElementById('ccNetwork')?.value || 'Visa';
      var last4 = document.getElementById('ccLast4')?.value?.trim();
      var limit = parseFloat(document.getElementById('ccLimit')?.value) || 0;
      var statementDue = Math.max(0, parseFloat(document.getElementById('ccStatementDue')?.value) || 0);
      var unbilledSpend = Math.max(0, parseFloat(document.getElementById('ccUnbilledSpend')?.value) || 0);
      var currentDue = Math.round((statementDue + unbilledSpend) * 100) / 100;
      var minDueRaw = document.getElementById('ccMinDue')?.value;
      var minDue = (minDueRaw !== undefined && minDueRaw !== '' && !isNaN(Number(minDueRaw)))
        ? Math.max(0, parseFloat(minDueRaw))
        : Math.round(statementDue * 0.05);
      var stmtDay = Math.min(31, Math.max(1, parseInt(document.getElementById('ccStmtDay')?.value, 10) || 15));
      var dueDay = Math.min(31, Math.max(1, parseInt(document.getElementById('ccDueDay')?.value, 10) || 5));
      var rewardPoints = Math.max(0, parseInt(document.getElementById('ccRewardPts')?.value, 10) || 0);
      var feeWaiverTarget = Math.max(0, parseFloat(document.getElementById('ccFeeWaiver')?.value) || 0);
      var annualFee = Math.max(0, parseFloat(document.getElementById('ccAnnualFee')?.value) || 0);
      var bankHelpline = document.getElementById('ccHelpline')?.value?.trim() || '';
      var expiryDate = document.getElementById('ccExpiryDate')?.value?.trim() || '';
      var autopayEnabled = !!document.getElementById('ccAutopay')?.checked;
      var theme = document.getElementById('ccSelectedTheme')?.value || 'theme-midnight';
      var notes = document.getElementById('ccNotes')?.value?.trim();
      var cvv = document.getElementById('ccCvv')?.value?.trim();
      var loungeTotal = parseInt(document.getElementById('ccLoungeTotal')?.value, 10) || 0;
      var milestoneTarget = parseFloat(document.getElementById('ccMilestoneTarget')?.value) || 0;
      var milestoneReward = document.getElementById('ccMilestoneReward')?.value?.trim();
      var perksStr = document.getElementById('ccPerks')?.value?.trim();

      if (!bankName) {
        if (typeof showToast === 'function') showToast('❌ Please enter Bank Name', 'error');
        return;
      }
      if (!cardName) {
        if (typeof showToast === 'function') showToast('❌ Please enter Card Name / Variant', 'error');
        return;
      }
      if (!limit || limit <= 0) {
        if (typeof showToast === 'function') showToast('❌ Please enter a valid Credit Limit', 'error');
        return;
      }

      var cardData = {
        bank_name: bankName,
        card_name: cardName,
        card_network: network,
        last_4_digits: last4,
        credit_limit: limit,
        statement_due: statementDue,
        unbilled_spend: unbilledSpend,
        current_due: currentDue,
        min_due: minDue,
        statement_day: stmtDay,
        due_day: dueDay,
        autopay_enabled: autopayEnabled,
        reward_points: rewardPoints,
        annual_fee: annualFee,
        fee_waiver_target: feeWaiverTarget,
        bank_helpline: bankHelpline,
        expiry_date: expiryDate,
        color_theme: theme,
        notes: notes,
        cvv: cvv,
        lounge_total: loungeTotal,
        milestone_target: milestoneTarget,
        milestone_reward: milestoneReward,
        perks: perksStr
      };

      try {
        if (cardId) {
          await window.LM_CreditCardsService.updateCard(cardId, cardData);
          if (typeof showToast === 'function') showToast('✅ Card updated successfully', 'success');
        } else {
          await window.LM_CreditCardsService.addCard(cardData);
          if (typeof showToast === 'function') showToast('✅ Credit card added', 'success');
        }
        var scrollPos = window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0;
        var userId = window.LM_Auth?.getCurrentUserId() || 'default';
        var activePage = localStorage.getItem('lm_u_' + userId + '_lastPage') || localStorage.getItem('ledgerMate_lastPage') || 'credit-cards';

        this.closeModal('ccFormModal');
        this.render();
        if (activePage === 'dashboard' && typeof renderAll === 'function') renderAll();
        if (typeof window.renderDashboardCreditCardReminders === 'function') window.renderDashboardCreditCardReminders();

        if (scrollPos > 0) {
          requestAnimationFrame(function () { window.scrollTo({ top: scrollPos, behavior: 'instant' }); });
          setTimeout(function () { window.scrollTo({ top: scrollPos, behavior: 'instant' }); }, 50);
          setTimeout(function () { window.scrollTo({ top: scrollPos, behavior: 'instant' }); }, 150);
        }
      } catch (err) {
        console.error('[CreditCardsUI] save error:', err);
        if (typeof showToast === 'function') showToast('❌ Error saving card: ' + err.message, 'error');
      }
    },

    /**
     * Show Pay Bill Modal with Celebratory Potential
     */
    openPayModal: function (cardId) {
      return this.showPayBillModal(cardId);
    },

    showPayBillModal: function (cardId) {
      var svc = window.LM_CreditCardsService;
      var card = svc?.getCardById(cardId);
      if (!card) return;

      var brk = svc.getDueBreakdown ? svc.getDueBreakdown(card) : { totalDue: Number(card.current_due || 0), statementDue: Number(card.current_due || 0), unbilledSpend: 0, payableDue: Number(card.current_due || 0) };
      var currentDue = brk.totalDue;
      var defaultPay = brk.payableDue > 0 ? brk.payableDue : currentDue;
      var minDue = Number(card.min_due || Math.round(defaultPay * 0.05));
      var halfDue = Math.round(defaultPay / 2);

      var accounts = (typeof state === 'object' && state.dropdowns?.accounts) || ['Bank', 'Cash'];

      var modalContainer = document.getElementById('creditCardModals');
      if (!modalContainer) {
        modalContainer = document.createElement('div');
        modalContainer.id = 'creditCardModals';
        document.body.appendChild(modalContainer);
      } else if (modalContainer.parentNode !== document.body) {
        document.body.appendChild(modalContainer);
      }

      var nowDt = new Date();
      var todayISO = nowDt.getFullYear() + '-' + String(nowDt.getMonth() + 1).padStart(2, '0') + '-' + String(nowDt.getDate()).padStart(2, '0');

      modalContainer.innerHTML = `
        <div class="modal-overlay show" id="ccPayModal" style="display:flex;">
          <div class="modal-box glass" style="max-width: 480px; width: 95%; padding: 24px; border-radius: 18px;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 18px; border-bottom: 1px solid var(--border); padding-bottom: 12px;">
              <div>
                <h2 style="font-size: 1.25rem; font-weight:700; color:var(--text); margin:0;">
                  💳 Pay Credit Card Bill
                </h2>
                <div style="font-size: 12px; color:var(--text-3); margin-top:2px;">
                  ${_escape(card.bank_name)} ${_escape(card.card_name)} (•••• ${_escape(card.last_4_digits || '0000')})${card.autopay_enabled ? ' · ⚡ Auto-Pay' : ''}
                </div>
              </div>
              <button type="button" onclick="window.LM_CreditCardsUI.closeModal('ccPayModal')" style="background:none; border:none; font-size:24px; color:var(--text-3); cursor:pointer; padding:4px 8px;" aria-label="Close">&times;</button>
            </div>

            <!-- Dues Info Box -->
            <div style="background: var(--bg2); border: 1px solid var(--border); border-radius: 12px; padding: 14px; margin-bottom: 18px; display: flex; justify-content: space-between; align-items: center;">
              <div>
                <div style="font-size: 11px; color: var(--text-3);">${brk.unbilledSpend > 0 ? 'Billed Statement Due' : 'Total Outstanding'}</div>
                <div class="blur-val" style="font-size: 1.4rem; font-weight: 700; color: ${defaultPay > 0 ? 'var(--rose)' : 'var(--emerald)'}; font-family: var(--font-m);">
                  ${_fmtINR(defaultPay)}
                </div>
                ${brk.unbilledSpend > 0 ? `<div style="font-size:10.5px; color:var(--text-3);">+ Unbilled: <span class="blur-val">${_fmtINR(brk.unbilledSpend)}</span> (Total ${_fmtINR(currentDue)})</div>` : ''}
              </div>
              <div style="text-align:right;">
                <div style="font-size: 11px; color: var(--text-3);">Minimum Due</div>
                <div class="blur-val" style="font-size: 1.1rem; font-weight: 600; color: var(--text);">
                  ${_fmtINR(minDue)}
                </div>
              </div>
            </div>

            <form onsubmit="window.LM_CreditCardsUI.handlePaySubmit(event, '${card.id}')">
              <!-- Quick Amount Pills -->
              <div style="margin-bottom: 14px;">
                <label style="font-size: 12px; font-weight: 600; color: var(--text-2); margin-bottom: 6px; display:block;">Quick Select Presets</label>
                <div style="display:flex; gap: 8px; flex-wrap:wrap;">
                  <button type="button" class="cc-filter-pill active" onclick="document.getElementById('ccPayAmount').value = '${defaultPay}';">
                    ${brk.unbilledSpend > 0 ? 'Statement Due' : 'Full Due'} (${_fmtINR(defaultPay)})
                  </button>
                  ${brk.unbilledSpend > 0 && currentDue > defaultPay ? `
                    <button type="button" class="cc-filter-pill" onclick="document.getElementById('ccPayAmount').value = '${currentDue}';">
                      Total incl. Unbilled (${_fmtINR(currentDue)})
                    </button>
                  ` : ''}
                  ${minDue > 0 && minDue < defaultPay ? `
                    <button type="button" class="cc-filter-pill" onclick="document.getElementById('ccPayAmount').value = '${minDue}';">
                      Min Due (${_fmtINR(minDue)})
                    </button>
                  ` : ''}
                  ${halfDue > 0 && halfDue < defaultPay ? `
                    <button type="button" class="cc-filter-pill" onclick="document.getElementById('ccPayAmount').value = '${halfDue}';">
                      50% (${_fmtINR(halfDue)})
                    </button>
                  ` : ''}
                </div>
              </div>

              <div class="cc-form-group" style="margin-bottom: 14px;">
                <label for="ccPayAmount">Payment Amount (₹) *</label>
                <input type="number" id="ccPayAmount" class="cc-input" step="1" min="1" max="${Math.max(1, currentDue * 2)}" value="${defaultPay}" required>
              </div>

              <div class="cc-form-group" style="margin-bottom: 14px;">
                <label for="ccPayAccount">Pay From Account *</label>
                <select id="ccPayAccount" class="cc-input">
                  ${accounts.map(acc => `<option value="${_escape(acc)}">${_escape(acc)}</option>`).join('')}
                </select>
              </div>

              <div class="cc-form-group" style="margin-bottom: 14px;">
                <label for="ccPayDate">Payment Date *</label>
                <input type="date" id="ccPayDate" class="cc-input" value="${todayISO}" required>
              </div>

              <div style="margin-bottom: 20px; display: flex; align-items: center; gap: 8px;">
                <input type="checkbox" id="ccRecordTx" checked style="accent-color: var(--teal); width: 16px; height: 16px;">
                <label for="ccRecordTx" style="font-size: 12px; color: var(--text-2); cursor:pointer;">
                  Record as bill payment transaction in Expense history
                </label>
              </div>

              <div class="cc-modal-actions" style="display:flex; justify-content:flex-end; gap:10px; padding-bottom: 8px;">
                <button type="button" class="cc-btn-edit" onclick="window.LM_CreditCardsUI.closeModal('ccPayModal')">Cancel</button>
                <button type="submit" class="cc-btn-pay" style="padding: 8px 20px;">Confirm &amp; Pay Bill</button>
              </div>
            </form>
          </div>
        </div>
      `;
    },

    /**
     * Handle Pay Bill submit
     */
    handlePaySubmit: async function (e, cardId) {
      if (e && e.preventDefault) e.preventDefault();
      var amount = parseFloat(document.getElementById('ccPayAmount')?.value) || 0;
      var account = document.getElementById('ccPayAccount')?.value;
      var paymentDate = document.getElementById('ccPayDate')?.value;
      var recordTx = document.getElementById('ccRecordTx')?.checked !== false;

      if (amount <= 0) {
        if (typeof showToast === 'function') showToast('❌ Please enter a valid payment amount', 'error');
        return;
      }

      try {
        var res = await window.LM_CreditCardsService.payCardBill({
          cardId: cardId,
          amount: amount,
          paymentDate: paymentDate,
          accountId: account,
          recordAsTransaction: recordTx
        });

        this.closeModal('ccPayModal');

        // Check if bill has been cleared to 0 for celebration!
        if (res && res.remainingDue <= 0) {
          this._triggerConfetti();
          if (window.LM_Haptic) window.LM_Haptic.success();
          if (typeof showToast === 'function') {
            showToast('🎉 Outstanding balance cleared to ₹0! Congratulations!', 'success');
          }
        }

        var scrollPos = window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0;
        var userId = window.LM_Auth?.getCurrentUserId() || 'default';
        var activePage = localStorage.getItem('lm_u_' + userId + '_lastPage') || localStorage.getItem('ledgerMate_lastPage') || 'credit-cards';

        this.render();
        if (activePage === 'dashboard' && typeof renderAll === 'function') renderAll();
        if (typeof window.renderDashboardCreditCardReminders === 'function') window.renderDashboardCreditCardReminders();

        if (scrollPos > 0) {
          requestAnimationFrame(function () { window.scrollTo({ top: scrollPos, behavior: 'instant' }); });
          setTimeout(function () { window.scrollTo({ top: scrollPos, behavior: 'instant' }); }, 50);
          setTimeout(function () { window.scrollTo({ top: scrollPos, behavior: 'instant' }); }, 150);
        }
      } catch (err) {
        console.error('[CreditCardsUI] payment error:', err);
        if (typeof showToast === 'function') showToast('❌ Payment failed: ' + err.message, 'error');
      }
    },

    /**
     * Open or create reminder for specific credit card
     */
    openCardReminder: function (cardId) {
      var card = window.LM_CreditCardsService?.getCardById(cardId);
      if (!card) return;

      var dueInfo = window.LM_CreditCardsService?.getDueCountdown(card);
      var currentDue = Number(card.current_due || 0);
      var minDue = Number(card.min_due || Math.round(currentDue * 0.05));

      var existingRem = (state.reminders || []).find(function (r) {
        return String(r.id) === 'rem_cc_' + cardId || String(r.cardId) === String(cardId);
      });

      var prefill = existingRem || {
        id: 'rem_cc_' + card.id,
        cardId: card.id,
        title: 'Pay ' + (card.card_name || 'Card') + ' (' + (card.bank_name || 'Bank') + ') Bill',
        dueDate: (dueInfo && dueInfo.nextDueDate !== 'N/A' && dueInfo.nextDueDate !== 'Cleared') ? dueInfo.nextDueDate : new Date().toISOString().split('T')[0],
        time: '10:00',
        priority: (dueInfo && (dueInfo.isOverdue || dueInfo.isDueToday)) ? 'high' : (dueInfo && dueInfo.isDueSoon) ? 'medium' : 'low',
        tag: 'Credit Card',
        category: 'Bills',
        note: 'Outstanding Due: ' + _fmtINR(currentDue) + ' (Min Due: ' + _fmtINR(minDue) + ') • Card ending in •••• ' + (card.last_4_digits || '0000')
      };

      if (typeof window.showRemindersModal === 'function') {
        window.showRemindersModal(prefill);
      } else {
        if (typeof showToast === 'function') showToast('Reminder due date: ' + prefill.dueDate, 'info');
      }
    },

    /**
     * Launch Statement Parser pre-targeted to a specific credit card (or general card upload)
     */
    importCardStatement: function (cardId) {
      var card = cardId ? window.LM_CreditCardsService?.getCardById(cardId) : null;
      if (window.LM_StatementParser && typeof window.LM_StatementParser.openFilePicker === 'function') {
        var targetAcc = card ? ((card.bank_name ? card.bank_name + ' ' : '') + (card.card_name || 'Credit Card')).trim() : '';
        window.LM_StatementParser.openFilePicker({
          targetAccount: targetAcc || undefined,
          cardLabel: targetAcc || 'Credit Card',
          isCreditCard: true
        });
      } else if (typeof showToast === 'function') {
        showToast('Statement importer is still loading…', 'info');
      }
    },

    /**
     * Open Statement Generation / Close Cycle Modal so users confirm billed statement & roll unbilled spends
     */
    openCloseStatementModal: function (cardId) {
      var svc = window.LM_CreditCardsService;
      var card = svc?.getCardById(cardId);
      if (!card) return;
      var brk = svc.getDueBreakdown ? svc.getDueBreakdown(card) : { statementDue: Number(card.current_due || 0), unbilledSpend: 0, totalDue: Number(card.current_due || 0) };
      var stmtInfo = svc.getStatementCountdown(card);
      var dueInfo = svc.getDueCountdown(card);
      var suggestedBill = Math.round((brk.statementDue + brk.unbilledSpend) * 100) / 100;

      var modalContainer = document.getElementById('creditCardModals');
      if (!modalContainer) {
        modalContainer = document.createElement('div');
        modalContainer.id = 'creditCardModals';
        document.body.appendChild(modalContainer);
      } else if (modalContainer.parentNode !== document.body) {
        document.body.appendChild(modalContainer);
      }

      modalContainer.innerHTML = `
        <div class="modal-overlay show" id="ccCloseStmtModal" style="display:flex;">
          <div class="modal-box glass" style="max-width:480px; width:95%; padding:24px; border-radius:18px;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:16px; border-bottom:1px solid var(--border); padding-bottom:12px;">
              <div>
                <h2 style="font-size:1.2rem; font-weight:700; color:var(--text); margin:0;">📄 Confirm Statement Bill</h2>
                <div style="font-size:12px; color:var(--text-3); margin-top:2px;">
                  ${_escape(card.bank_name)} ${_escape(card.card_name)} · Stmt Day ${card.statement_day || 15} (Next: ${_escape(stmtInfo.nextStatementDate)})
                </div>
              </div>
              <button type="button" onclick="window.LM_CreditCardsUI.closeModal('ccCloseStmtModal')" style="background:none; border:none; font-size:24px; color:var(--text-3); cursor:pointer;">&times;</button>
            </div>

            <div style="background:var(--bg2); border:1px solid var(--border); border-radius:12px; padding:12px 14px; margin-bottom:14px; display:flex; justify-content:space-between; font-size:12px;">
              <div>
                <div style="color:var(--text-3);">Previous Billed</div>
                <strong class="blur-val">${_fmtINR(brk.statementDue)}</strong>
              </div>
              <div>
                <div style="color:var(--text-3);">Unbilled Cycle Swipes</div>
                <strong class="blur-val" style="color:#38bdf8;">${_fmtINR(brk.unbilledSpend)}</strong>
              </div>
              <div style="text-align:right;">
                <div style="color:var(--text-3);">Payment Due</div>
                <strong>${_escape(dueInfo.upcomingDueDate || 'Due day ' + (card.due_day || 5))}</strong>
              </div>
            </div>

            <form onsubmit="window.LM_CreditCardsUI.handleCloseStatementSubmit(event, '${card.id}')">
              <div class="cc-form-group" style="margin-bottom:12px;">
                <label for="ccCloseStmtAmt">Final Generated Statement Amount (₹) *</label>
                <input type="number" id="ccCloseStmtAmt" class="cc-input" step="1" min="0" value="${suggestedBill}" required>
              </div>
              <div class="cc-form-group" style="margin-bottom:16px;">
                <label for="ccCloseMinDue">Bank Minimum Amount Due (₹)</label>
                <input type="number" id="ccCloseMinDue" class="cc-input" step="1" min="0" value="${Math.round(suggestedBill * 0.05)}">
              </div>
              <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-top:16px;">
                <button type="button" class="cc-btn-edit" onclick="window.LM_CreditCardsUI.closeModal('ccCloseStmtModal'); window.LM_CreditCardsUI.importCardStatement('${card.id}')">
                  📥 Import PDF Instead
                </button>
                <div style="display:flex; gap:8px;">
                  <button type="button" class="cc-btn-edit" onclick="window.LM_CreditCardsUI.closeModal('ccCloseStmtModal')">Cancel</button>
                  <button type="submit" class="cc-add-btn">Confirm Statement</button>
                </div>
              </div>
            </form>
          </div>
        </div>
      `;
    },

    handleCloseStatementSubmit: async function (e, cardId) {
      if (e && e.preventDefault) e.preventDefault();
      var billAmt = parseFloat(document.getElementById('ccCloseStmtAmt')?.value) || 0;
      var minDueVal = document.getElementById('ccCloseMinDue')?.value;
      try {
        await window.LM_CreditCardsService.closeStatementCycle(cardId, billAmt, minDueVal);
        this.closeModal('ccCloseStmtModal');
        this.render();
        if (typeof window.renderDashboardCreditCardReminders === 'function') window.renderDashboardCreditCardReminders();
      } catch (err) {
        if (typeof showToast === 'function') showToast('❌ Could not confirm statement: ' + err.message, 'error');
      }
    },

    /**
     * Per-Card Notification, Statement Date & CIBIL Utilization Preferences Modal
     */
    openAlertSettingsModal: function (cardId) {
      var svc = window.LM_CreditCardsService;
      var card = svc?.getCardById(cardId);
      if (!card) return;
      var cfg = Object.assign({
        statementAlert: true,
        preStatementUtilAlert: true,
        utilThresholdPct: 30,
        dueLeadDays: [3, 1, 0],
        alertTime: '09:30'
      }, card.alert_settings || {});
      var leads = new Set(Array.isArray(cfg.dueLeadDays) ? cfg.dueLeadDays.map(Number) : [3, 1, 0]);

      var modalContainer = document.getElementById('creditCardModals');
      if (!modalContainer) {
        modalContainer = document.createElement('div');
        modalContainer.id = 'creditCardModals';
        document.body.appendChild(modalContainer);
      } else if (modalContainer.parentNode !== document.body) {
        document.body.appendChild(modalContainer);
      }

      modalContainer.innerHTML = `
        <div class="modal-overlay show" id="ccAlertSettingsModal" style="display:flex;">
          <div class="modal-box glass" style="max-width:480px; width:95%; padding:24px; border-radius:18px;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:16px; border-bottom:1px solid var(--border); padding-bottom:12px;">
              <div>
                <h2 style="font-size:1.2rem; font-weight:700; color:var(--text); margin:0;">🔔 Card Reminder &amp; Cycle Alerts</h2>
                <div style="font-size:12px; color:var(--text-3); margin-top:2px;">
                  ${_escape(card.bank_name)} ${_escape(card.card_name)} · Stmt ${card.statement_day || 15}th / Due ${card.due_day || 5}th
                </div>
              </div>
              <button type="button" onclick="window.LM_CreditCardsUI.closeModal('ccAlertSettingsModal')" style="background:none; border:none; font-size:24px; color:var(--text-3); cursor:pointer;">&times;</button>
            </div>

            <form onsubmit="window.LM_CreditCardsUI.handleAlertSettingsSubmit(event, '${card.id}')">
              <div style="display:flex; flex-direction:column; gap:12px; margin-bottom:16px;">
                <label style="display:flex; align-items:center; gap:10px; font-size:12.5px; cursor:pointer;">
                  <input type="checkbox" id="ccCfgStmtAlert" ${cfg.statementAlert !== false ? 'checked' : ''} style="accent-color:var(--teal); width:16px; height:16px;">
                  <span>📄 Notify on <strong>Statement Generation Date</strong> (day ${card.statement_day || 15})</span>
                </label>
                <label style="display:flex; align-items:center; gap:10px; font-size:12.5px; cursor:pointer;">
                  <input type="checkbox" id="ccCfgUtilAlert" ${cfg.preStatementUtilAlert !== false ? 'checked' : ''} style="accent-color:var(--teal); width:16px; height:16px;">
                  <span>⚠️ Warn 2 days before statement if utilization ≥</span>
                  <input type="number" id="ccCfgUtilPct" min="10" max="90" value="${cfg.utilThresholdPct || 30}" class="cc-input" style="width:66px; padding:4px 8px;"> %
                </label>
                <label style="display:flex; align-items:center; gap:10px; font-size:12.5px; cursor:pointer;">
                  <input type="checkbox" id="ccCfgAutopay" ${card.autopay_enabled ? 'checked' : ''} style="accent-color:var(--teal); width:16px; height:16px;">
                  <span>⚡ Auto-Pay enabled (keep bank-balance check reminder only)</span>
                </label>
              </div>

              <div class="cc-form-group" style="margin-bottom:14px;">
                <label>Payment Due Alert Schedule</label>
                <div style="display:flex; gap:12px; flex-wrap:wrap; margin-top:4px; font-size:12px;">
                  ${[7, 3, 1, 0].map(d => `
                    <label style="display:flex; align-items:center; gap:5px; cursor:pointer;">
                      <input type="checkbox" class="cc-cfg-lead-cb" value="${d}" ${leads.has(d) ? 'checked' : ''} style="accent-color:var(--teal);">
                      <span>${d === 0 ? 'On Due Day' : (d + 'd Before')}</span>
                    </label>
                  `).join('')}
                </div>
              </div>

              <div class="cc-form-group" style="margin-bottom:18px;">
                <label for="ccCfgTime">Preferred Alert Time</label>
                <input type="time" id="ccCfgTime" class="cc-input" value="${_escape(cfg.alertTime || '09:30')}">
              </div>

              <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                <button type="button" class="cc-btn-edit" onclick="window.LM_CreditCardsUI.closeModal('ccAlertSettingsModal'); window.LM_CreditCardsUI.openCardReminder('${card.id}')">
                  ⏰ Snooze / Custom Reminder
                </button>
                <div style="display:flex; gap:8px;">
                  <button type="button" class="cc-btn-edit" onclick="window.LM_CreditCardsUI.closeModal('ccAlertSettingsModal')">Cancel</button>
                  <button type="submit" class="cc-add-btn">Save Alert Rules</button>
                </div>
              </div>
            </form>
          </div>
        </div>
      `;
    },

    handleAlertSettingsSubmit: async function (e, cardId) {
      if (e && e.preventDefault) e.preventDefault();
      var stmtAlert = !!document.getElementById('ccCfgStmtAlert')?.checked;
      var utilAlert = !!document.getElementById('ccCfgUtilAlert')?.checked;
      var utilPct = Math.min(90, Math.max(10, parseInt(document.getElementById('ccCfgUtilPct')?.value, 10) || 30));
      var autopay = !!document.getElementById('ccCfgAutopay')?.checked;
      var alertTime = document.getElementById('ccCfgTime')?.value || '09:30';
      var dueLeads = Array.from(document.querySelectorAll('.cc-cfg-lead-cb:checked')).map(function (cb) { return parseInt(cb.value, 10); });
      if (!dueLeads.length) dueLeads = [0];

      try {
        await window.LM_CreditCardsService.updateCard(cardId, {
          autopay_enabled: autopay,
          alert_settings: {
            statementAlert: stmtAlert,
            preStatementUtilAlert: utilAlert,
            utilThresholdPct: utilPct,
            dueLeadDays: dueLeads,
            alertTime: alertTime
          }
        });
        if (typeof window.syncRemindersToNative === 'function') window.syncRemindersToNative();
        this.closeModal('ccAlertSettingsModal');
        this.render();
        if (typeof window.renderDashboardCreditCardReminders === 'function') window.renderDashboardCreditCardReminders();
        if (typeof showToast === 'function') showToast('🔔 Card reminder rules & Android alarms updated!', 'success');
      } catch (err) {
        if (typeof showToast === 'function') showToast('❌ Failed to save alert settings: ' + err.message, 'error');
      }
    },

    /**
     * Render Credit Card Bill Reminders & Pending Payments Widget on Dashboard
     */
    renderDashboardWidget: function (containerEl) {
      var container = containerEl || document.getElementById('dashCcRemindersWidget');
      if (!container) return;

      var service = window.LM_CreditCardsService;
      if (!service) {
        container.innerHTML = '';
        return;
      }

      var allCards = service.getAllCards();
      var pendingSummary = service.getPendingSummary();
      var pendingCards = pendingSummary.pendingCards;

      // Update section badge if element exists
      var badgeEl = document.getElementById('dashCcPendingBadge');
      if (badgeEl) {
        if (pendingSummary.overdueCount > 0) {
          badgeEl.className = 'dash-cc-header-badge overdue';
          badgeEl.textContent = pendingSummary.overdueCount + ' OVERDUE';
          badgeEl.style.display = 'inline-block';
        } else if (pendingSummary.dueSoonCount > 0) {
          badgeEl.className = 'dash-cc-header-badge duesoon';
          badgeEl.textContent = pendingSummary.dueSoonCount + ' Due Soon';
          badgeEl.style.display = 'inline-block';
        } else if (pendingSummary.pendingCount > 0) {
          badgeEl.className = 'dash-cc-header-badge pending';
          badgeEl.textContent = pendingSummary.pendingCount + ' Pending';
          badgeEl.style.display = 'inline-block';
        } else if (allCards.length > 0) {
          badgeEl.className = 'dash-cc-header-badge allclear';
          badgeEl.textContent = 'All Cleared';
          badgeEl.style.display = 'inline-block';
        } else {
          badgeEl.style.display = 'none';
        }
      }

      // 1. Pending Dues State
      if (pendingSummary.hasPendingDues) {
        var html = `
          <div class="dash-cc-container">
            <!-- Dues Summary Highlight Header -->
            <div class="dash-cc-summary-banner ${pendingSummary.overdueCount > 0 ? 'is-overdue' : pendingSummary.dueSoonCount > 0 ? 'is-duesoon' : ''}">
              <div class="dash-cc-sum-item">
                <div class="dash-cc-sum-label">${pendingSummary.totalUnbilledSpend > 0 ? 'Billed Statement Bills' : 'Total Pending Bills'}</div>
                <div class="dash-cc-sum-val blur-val" style="color:var(--rose);">${_fmtINR(pendingSummary.totalStatementDue)}</div>
              </div>
              <div class="dash-cc-sum-divider"></div>
              <div class="dash-cc-sum-item">
                <div class="dash-cc-sum-label">${pendingSummary.totalUnbilledSpend > 0 ? 'Unbilled Cycle' : 'Total Min Due'}</div>
                <div class="dash-cc-sum-val blur-val" style="color:${pendingSummary.totalUnbilledSpend > 0 ? '#38bdf8' : 'var(--gold)'};">${_fmtINR(pendingSummary.totalUnbilledSpend > 0 ? pendingSummary.totalUnbilledSpend : pendingSummary.totalMinDue)}</div>
              </div>
              <div class="dash-cc-sum-divider"></div>
              <div class="dash-cc-sum-item">
                <div class="dash-cc-sum-label">Urgent Status</div>
                <div class="dash-cc-sum-status">
                  ${pendingSummary.overdueCount > 0
                    ? `<span class="dash-cc-tag overdue">🚨 ${pendingSummary.overdueCount} Overdue Bill(s)</span>`
                    : pendingSummary.dueSoonCount > 0
                      ? `<span class="dash-cc-tag duesoon">⏳ ${pendingSummary.dueSoonCount} Due Soon</span>`
                      : pendingSummary.statementTodayCount > 0
                        ? `<span class="dash-cc-tag normal">📄 ${pendingSummary.statementTodayCount} Stmt Today</span>`
                        : `<span class="dash-cc-tag normal">📅 ${pendingSummary.pendingCount} Active Card(s)</span>`}
                </div>
              </div>
            </div>

            ${pendingSummary.statementCards && pendingSummary.statementCards.length > 0 ? `
              <div style="display:flex; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
                ${pendingSummary.statementCards.map(function (item) {
                  return `
                    <div style="flex:1 1 240px; display:flex; justify-content:space-between; align-items:center; gap:8px; padding:8px 12px; border-radius:10px; background:rgba(56,189,248,0.1); border:1px solid rgba(56,189,248,0.28); font-size:11.5px;">
                      <span>📄 <strong>${_escape(item.card.card_name)}</strong> statement ${item.statement.isStatementToday ? '<strong style="color:#38bdf8;">generates TODAY</strong>' : ('closes in ' + item.statement.daysUntilStatement + 'd (' + item.statement.nextStatementDate + ')')}</span>
                      <button type="button" onclick="window.LM_CreditCardsUI.openCloseStatementModal('${item.card.id}')" style="background:rgba(56,189,248,0.2); border:1px solid rgba(56,189,248,0.4); color:#38bdf8; border-radius:6px; padding:3px 8px; font-size:10.5px; font-weight:700; cursor:pointer; white-space:nowrap;">Confirm Bill</button>
                    </div>
                  `;
                }).join('')}
              </div>
            ` : ''}

            <!-- Pending Cards Grid -->
            <div class="dash-cc-grid">
              ${pendingCards.map(function (card) {
                var cd = service.getDueCountdown(card);
                var st = service.getStatementCountdown(card);
                var brk = service.getDueBreakdown ? service.getDueBreakdown(card) : { totalDue: Number(card.current_due || 0), statementDue: Number(card.current_due || 0), unbilledSpend: 0 };
                var curDue = brk.totalDue;
                var minDue = Number(card.min_due || Math.round((brk.statementDue || curDue) * 0.05));
                var limit = Number(card.credit_limit || 0);
                var utilPct = limit > 0 ? Math.min(100, Math.round((curDue / limit) * 100)) : 0;
                var badgeCls = cd.isOverdue ? 'overdue' : (cd.isDueSoon || cd.isDueToday) ? 'duesoon' : 'dueok';
                var badgeIcon = cd.isOverdue ? '🚨' : cd.isDueSoon ? '⏳' : cd.isDueToday ? '⚠️' : '📅';

                return `
                  <div class="dash-cc-card ${card.color_theme || 'theme-midnight'}">
                    <div class="dash-cc-card-header">
                      <div class="dash-cc-card-bank">
                        <div class="dash-cc-bank-title">${_escape(card.bank_name || 'Bank')}${card.autopay_enabled ? ' · ⚡ Auto-Pay' : ''}</div>
                        <div class="dash-cc-card-name">${_escape(card.card_name || 'Card')} <span class="dash-cc-last4">•••• ${_escape(card.last_4_digits || '0000')}</span></div>
                      </div>
                      <div class="dash-cc-badge ${badgeCls}">
                        <span>${badgeIcon}</span> <span>${cd.statusText}</span>
                      </div>
                    </div>

                    <div class="dash-cc-due-row">
                      <div>
                        <div class="dash-cc-due-lbl">${brk.unbilledSpend > 0 ? 'Billed / Total' : 'Amount Due'}</div>
                        <div class="dash-cc-due-amount blur-val">${_fmtINR(brk.statementDue > 0 ? brk.statementDue : curDue)}</div>
                        ${brk.unbilledSpend > 0 ? `<div style="font-size:10px; color:var(--text-3);">+ Unbilled ${_fmtINR(brk.unbilledSpend)}</div>` : ''}
                      </div>
                      <div style="text-align:right;">
                        <div class="dash-cc-due-lbl">Min Due</div>
                        <div class="dash-cc-min-amount blur-val">${_fmtINR(minDue)}</div>
                      </div>
                    </div>

                    <div class="dash-cc-meta-row">
                      <span>Due: <strong>${cd.upcomingDueDate && cd.upcomingDueDate !== 'N/A' ? cd.upcomingDueDate : cd.nextDueDate}</strong></span>
                      <span>Stmt: <strong>${st.nextStatementDate !== 'N/A' ? st.nextStatementDate : (card.statement_day ? card.statement_day + 'th' : 'N/A')}</strong></span>
                      <span>Util: <strong>${utilPct}%</strong></span>
                    </div>

                    <div class="dash-cc-util-track">
                      <div class="dash-cc-util-bar ${utilPct > 50 ? 'danger' : utilPct > 30 ? 'warning' : 'safe'}" style="width:${utilPct}%;"></div>
                    </div>

                      <div class="dash-cc-card-actions">
                      <button class="dash-cc-btn-pay" onclick="window.LM_CreditCardsUI.showPayBillModal('${card.id}')">
                        💳 Pay Bill
                      </button>
                      <button class="dash-cc-btn-remind" onclick="window.LM_CreditCardsUI.openAlertSettingsModal('${card.id}')" title="Configure Alerts or Snooze">
                        ⏰ Alerts
                      </button>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        `;
        container.innerHTML = html;
        return;
      }

      // 2. All Cards Cleared State
      if (allCards.length > 0) {
        var summary = service.getSummary();
        container.innerHTML = `
          <div class="dash-cc-all-clear">
            <div class="dash-cc-clear-icon">🎉</div>
            <div class="dash-cc-clear-content">
              <div class="dash-cc-clear-title">All Credit Card Bills Cleared!</div>
              <div class="dash-cc-clear-desc">
                You have zero pending credit card dues across <strong>${allCards.length}</strong> active cards. Total available credit: <strong class="blur-val">${_fmtINR(summary.totalAvailable)}</strong>.
              </div>
            </div>
            <button class="dash-cc-btn-manage" onclick="showPage('credit-cards')">
              View Cards →
            </button>
          </div>
        `;
        return;
      }

      // 3. Empty State (No cards registered)
      container.innerHTML = `
        <div class="dash-cc-empty">
          <div class="dash-cc-empty-icon">💳</div>
          <div class="dash-cc-empty-content">
            <div class="dash-cc-empty-title">Track Credit Cards &amp; Payment Deadlines</div>
            <div class="dash-cc-empty-desc">
              Add your credit cards to receive automated payment reminders, prevent late fees, and monitor bill statement dates.
            </div>
          </div>
          <button class="dash-cc-btn-pay" onclick="window.LM_CreditCardsUI.showAddEditModal()">
            ＋ Add Credit Card
          </button>
        </div>
      `;
    },

    /**
     * Render Top Urgent Reminder Banner on Dashboard (Overdue / Due within 5 days)
     */
    renderUrgentBanner: function (containerEl) {
      var container = containerEl || document.getElementById('dashCcUrgentBanner');
      if (!container) return;

      var service = window.LM_CreditCardsService;
      if (!service) {
        container.innerHTML = '';
        container.style.display = 'none';
        return;
      }

      var pendingSummary = service.getPendingSummary();
      if (!pendingSummary.hasUrgentDues) {
        container.innerHTML = '';
        container.style.display = 'none';
        return;
      }

      var isOverdue = pendingSummary.overdueCount > 0;
      var hasDueUrgency = isOverdue || pendingSummary.dueSoonCount > 0;
      var stmtOnly = !hasDueUrgency && pendingSummary.statementTodayCount > 0;
      var bannerCls = isOverdue ? 'banner-overdue' : 'banner-duesoon';
      var icon = isOverdue ? '🚨' : (stmtOnly ? '📄' : '⏳');
      var title = isOverdue
        ? `<strong>Urgent:</strong> You have ${pendingSummary.overdueCount} overdue credit card payment(s)`
        : hasDueUrgency
          ? `<strong>Payment Reminder:</strong> ${pendingSummary.dueSoonCount} credit card bill(s) due soon`
          : `<strong>Statement Day:</strong> ${pendingSummary.statementTodayCount} card statement(s) generating today`;

      var earliest = pendingSummary.earliestDueCard;
      var earliestInfo = pendingSummary.earliestDueInfo;
      var firstStmt = pendingSummary.statementCards && pendingSummary.statementCards[0];
      var subtitle = stmtOnly && firstStmt
        ? `Confirm bill amount or import statement for <strong>${_escape(firstStmt.card.card_name)}</strong>.`
        : earliest
          ? `Total Billed Due: <strong class="blur-val">${_fmtINR(pendingSummary.totalStatementDue)}</strong> · Next due: <strong>${_escape(earliest.card_name)}</strong> (${earliestInfo?.statusText || ''})${earliest.autopay_enabled ? ' ⚡Auto-Pay' : ''}`
          : `Total Pending: <strong class="blur-val">${_fmtINR(pendingSummary.totalPendingDue)}</strong>`;

      container.innerHTML = `
        <div class="dash-cc-urgent-alert ${bannerCls}">
          <div class="dash-cc-urgent-left">
            <span class="dash-cc-urgent-icon">${icon}</span>
            <div class="dash-cc-urgent-text">
              <div class="dash-cc-urgent-title">${title}</div>
              <div class="dash-cc-urgent-sub">${subtitle}</div>
            </div>
          </div>
          <div class="dash-cc-urgent-actions">
            ${stmtOnly && firstStmt ? `
              <button class="dash-cc-urgent-btn-pay" onclick="window.LM_CreditCardsUI.openCloseStatementModal('${firstStmt.card.id}')">
                📄 Confirm Bill
              </button>
            ` : (earliest ? `
              <button class="dash-cc-urgent-btn-pay" onclick="window.LM_CreditCardsUI.showPayBillModal('${earliest.id}')">
                💳 Pay Now
              </button>
            ` : '')}
            <button class="dash-cc-urgent-btn-view" onclick="showPage('credit-cards')">
              View All
            </button>
          </div>
        </div>
      `;
      container.style.display = 'block';
    },

    /**
     * Confirm and delete card
     */
    confirmDelete: async function (cardId) {
      var card = window.LM_CreditCardsService?.getCardById(cardId);
      if (!card) return;

      var msg = 'Are you sure you want to delete ' + card.card_name + ' (' + (card.bank_name || 'Card') + ')? This will remove it from your credit card tracker.';
      var confirmed = window.LM_Dialog?.confirm
        ? await window.LM_Dialog.confirm(msg, { title: 'Delete Credit Card', confirmText: 'Delete Card', danger: true })
        : confirm(msg);
      if (!confirmed) return;

      try {
        await window.LM_CreditCardsService.deleteCard(cardId);
        if (typeof showToast === 'function') showToast('Card deleted', 'info');
        var scrollPos = window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0;
        var userId = window.LM_Auth?.getCurrentUserId() || 'default';
        var activePage = localStorage.getItem('lm_u_' + userId + '_lastPage') || localStorage.getItem('ledgerMate_lastPage') || 'credit-cards';

        this.render();
        if (activePage === 'dashboard' && typeof renderAll === 'function') renderAll();
        if (typeof window.renderDashboardCreditCardReminders === 'function') window.renderDashboardCreditCardReminders();

        if (scrollPos > 0) {
          requestAnimationFrame(function () { window.scrollTo({ top: scrollPos, behavior: 'instant' }); });
          setTimeout(function () { window.scrollTo({ top: scrollPos, behavior: 'instant' }); }, 50);
          setTimeout(function () { window.scrollTo({ top: scrollPos, behavior: 'instant' }); }, 150);
        }
      } catch (err) {
        console.error('[CreditCardsUI] delete error:', err);
        if (typeof showToast === 'function') showToast('❌ Delete failed: ' + err.message, 'error');
      }
    },

    /**
     * Close modal by ID
     */
    closeModal: function (modalId) {
      var el = document.getElementById(modalId);
      if (el) {
        el.classList.remove('show');
        el.style.display = 'none';
        try { el.remove(); } catch(e) {}
      }
      var container = document.getElementById('creditCardModals');
      if (container) container.innerHTML = '';
      if (window.LM_syncModalState) {
        window.LM_syncModalState();
      }
    }
  };

  window.LM_CreditCardsUI = CreditCardsUI;
})();
