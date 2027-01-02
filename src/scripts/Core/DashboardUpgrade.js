/**
 * LedgerMate – Flagship Android Home Dashboard & Interactive Charts Controller
 * ───────────────────────────────────────────────────────────────────────────
 * Drives:
 * 1. Safe Daily Spend & Card Utilization / Best Card Pulse
 * 2. Needs Attention Action Carousel (Bills, Trips, Budgets, Vehicle, Recurring)
 * 3. Interactive Multi-Tab Chart Hub (Cashflow, Spending Ring, 6-Month Trend)
 * 4. Financial Health + Tabbed Budgets & Savings Goals Trackers
 * 5. Visual Stacked Asset Mix & Loans Progress Snapshot
 * 6. Clean 5-Row Recent Activity List (XSS-safe)
 *
 * Exposes: window.LM_DashboardUpgrade
 * ───────────────────────────────────────────────────────────────────────────
 */
(function () {
  'use strict';

  var _homeTrendChart = null;

  function _fmtINR(num) {
    if (typeof fmtINR === 'function') return fmtINR(num);
    var n = Number(num) || 0;
    return '₹' + Math.round(n).toLocaleString('en-IN');
  }

  function _esc(s) {
    if (typeof window !== 'undefined' && typeof window.escapeHtml === 'function') {
      return window.escapeHtml(s);
    }
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  var DashboardUpgrade = {
    activeView: 'overview',
    activeChartTab: 'cashflow',
    activeTrackerTab: 'budgets',

    init: function () {
      try {
        var savedChart = localStorage.getItem('lm_home_chart_tab');
        if (savedChart && ['cashflow', 'ring', 'trend'].indexOf(savedChart) !== -1) {
          this.activeChartTab = savedChart;
        }
        var savedTracker = localStorage.getItem('lm_home_tracker_tab');
        if (savedTracker && ['budgets', 'goals'].indexOf(savedTracker) !== -1) {
          this.activeTrackerTab = savedTracker;
        }
      } catch (_) {}
      this.refresh();
      this.switchDashChartTab(this.activeChartTab, true);
      this.switchHealthGoalTab(this.activeTrackerTab, true);
    },

    refresh: function () {
      this.renderDailyQuote();
      this.renderSafeSpendPill();
      this.renderAttentionRail();
      this.renderCardPulse();
      this.renderHomeTrendChart();
      this.renderSavingsGoalsWidget();
      this.renderDailyRecentActivity();
      this.renderWealthLoanSnapshot();
      if (window.LM_OnboardingWizard && typeof window.LM_OnboardingWizard.render === 'function') {
        try { window.LM_OnboardingWizard.render(); } catch (_) {}
      }
    },

    renderDailyQuote: function (forceNext) {
      var wrap = document.getElementById('dashDailyQuoteWrap');
      if (!wrap || !window.LM_FinancialQuotes) return;
      var item = forceNext ? window.LM_FinancialQuotes.nextRandomQuote() : window.LM_FinancialQuotes.getDailyQuote();
      if (!item) return;
      var refreshIco = window.LM_Icons?.svg ? window.LM_Icons.svg('refresh-cw', { size: 14 }) : '↻';
      var sparkIco = window.LM_Icons?.svg ? window.LM_Icons.svg('sparkles', { size: 15 }) : '💡';
      wrap.innerHTML =
        '<div class="lm-quote-card" role="region" aria-label="Daily Financial Quote">' +
          '<div class="lm-quote-ico" aria-hidden="true">' + sparkIco + '</div>' +
          '<div class="lm-quote-body">' +
            '<div class="lm-quote-top">' +
              '<span class="lm-quote-badge">Daily Wisdom · ' + _esc(item.tag || 'Finance') + '</span>' +
              '<span class="lm-quote-counter">#' + (item.index + 1) + '/' + item.total + '</span>' +
            '</div>' +
            '<blockquote class="lm-quote-text">“' + _esc(item.q) + '”</blockquote>' +
            '<div class="lm-quote-author">— ' + _esc(item.a) + '</div>' +
          '</div>' +
          '<button type="button" id="lmDashQuoteNextBtn" class="lm-quote-next-btn lm-pressable" title="Show another financial quote" aria-label="Next financial quote">' + refreshIco + '</button>' +
        '</div>';
      var btn = document.getElementById('lmDashQuoteNextBtn');
      if (btn) {
        btn.onclick = function () {
          window.LM_DashboardUpgrade?.renderDailyQuote(true);
        };
      }
    },

    setViewMode: function () { this.refresh(); },
    applyViewFilter: function () {},
    switchMobileChartTab: function (tab) {
      this.switchDashChartTab(tab === 'category' ? 'ring' : 'cashflow');
    },
    toggleMobileDeepAnalytics: function () {},
    renderDailyBriefing: function () {
      this.renderSafeSpendPill();
      this.renderAttentionRail();
    },
    renderActiveTripWidget: function () {
      this.renderAttentionRail();
    },

    // Segmented Chart Hub Switcher (Cashflow | Spending Ring | 6-Mo Trend)
    switchDashChartTab: function (tab, skipPersist) {
      if (['cashflow', 'ring', 'trend'].indexOf(tab) === -1) tab = 'cashflow';
      this.activeChartTab = tab;
      if (!skipPersist) {
        try { localStorage.setItem('lm_home_chart_tab', tab); } catch (_) {}
      }

      document.querySelectorAll('.lm-chart-tab-btn').forEach(function (btn) {
        var on = btn.dataset.chartTab === tab;
        btn.classList.toggle('active', on);
        btn.setAttribute('aria-selected', on ? 'true' : 'false');
      });

      var pCf = document.getElementById('dashChartPanelCashflow');
      var pRing = document.getElementById('dashChartPanelRing');
      var pTrend = document.getElementById('dashChartPanelTrend');

      if (pCf) pCf.style.display = tab === 'cashflow' ? '' : 'none';
      if (pRing) pRing.style.display = tab === 'ring' ? '' : 'none';
      if (pTrend) pTrend.style.display = tab === 'trend' ? '' : 'none';

      if (tab === 'cashflow') {
        try {
          if (typeof renderCashflow === 'function') renderCashflow();
          if (typeof cashflowChart !== 'undefined' && cashflowChart && cashflowChart.resize) {
            requestAnimationFrame(function () { try { cashflowChart.resize(); } catch (_) {} });
          }
        } catch (_) {}
      } else if (tab === 'ring') {
        try {
          if (typeof renderDoughnut === 'function') renderDoughnut();
          if (typeof doughnutChart !== 'undefined' && doughnutChart && doughnutChart.resize) {
            requestAnimationFrame(function () { try { doughnutChart.resize(); } catch (_) {} });
          }
        } catch (_) {}
      } else if (tab === 'trend') {
        var self = this;
        requestAnimationFrame(function () { self.renderHomeTrendChart(); });
      }
    },

    // Tabbed Trackers Switcher (Budgets | Savings Goals)
    switchHealthGoalTab: function (tab, skipPersist) {
      if (tab !== 'budgets' && tab !== 'goals') tab = 'budgets';
      this.activeTrackerTab = tab;
      if (!skipPersist) {
        try { localStorage.setItem('lm_home_tracker_tab', tab); } catch (_) {}
      }

      document.querySelectorAll('.lm-tracker-tab-btn').forEach(function (btn) {
        var on = btn.dataset.trackerTab === tab;
        btn.classList.toggle('active', on);
        btn.setAttribute('aria-selected', on ? 'true' : 'false');
      });

      var bPanel = document.getElementById('dashTrackerPanelBudgets');
      var gPanel = document.getElementById('dashTrackerPanelGoals');
      if (bPanel) bPanel.style.display = tab === 'budgets' ? '' : 'none';
      if (gPanel) gPanel.style.display = tab === 'goals' ? '' : 'none';
    },

    // 6-Month Income vs Expense Interactive Chart inside Charts Hub
    renderHomeTrendChart: function () {
      if (typeof Chart === 'undefined') return;
      var canvas = document.getElementById('dashMonthlyTrendChart');
      if (!canvas) return;
      var ctx = canvas.getContext('2d');

      if (_homeTrendChart instanceof Chart) {
        _homeTrendChart.destroy();
        _homeTrendChart = null;
      }

      var months = [];
      var now = new Date();
      for (var i = 5; i >= 0; i--) {
        var d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        months.push(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'));
      }

      var txs = (typeof state === 'object' && Array.isArray(state.transactions)) ? state.transactions : [];
      var incomeData = [];
      var expenseData = [];

      months.forEach(function (ym) {
        var inc = 0, exp = 0;
        txs.forEach(function (t) {
          if (!t || !t.date || String(t.date).slice(0, 7) !== ym) return;
          var amt = Number(t.amount) || 0;
          if (t.type === 'in' || t.type === 'income') inc += amt;
          else if (t.type === 'out' || t.type === 'expense') exp += amt;
        });
        incomeData.push(inc);
        expenseData.push(exp);
      });

      var labels = months.map(function (ym) {
        var parts = ym.split('-');
        var dt = new Date(Number(parts[0]), Number(parts[1]) - 1, 1);
        return dt.toLocaleDateString('en-IN', { month: 'short' });
      });

      var isLight = document.documentElement.getAttribute('data-theme') === 'light';
      var tickColor = isLight ? '#475569' : 'rgba(226, 232, 240, 0.72)';
      var gridColor = isLight ? 'rgba(15, 23, 42, 0.06)' : 'rgba(255, 255, 255, 0.06)';

      _homeTrendChart = new Chart(ctx, {
        type: 'bar',
        data: {
          labels: labels,
          datasets: [
            {
              label: 'Earned',
              data: incomeData,
              backgroundColor: 'rgba(16, 185, 129, 0.85)',
              borderRadius: 6,
              maxBarThickness: 18
            },
            {
              label: 'Spent',
              data: expenseData,
              backgroundColor: 'rgba(244, 63, 94, 0.82)',
              borderRadius: 6,
              maxBarThickness: 18
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              position: 'top',
              align: 'end',
              labels: { boxWidth: 9, color: tickColor, font: { size: 11 } }
            },
            tooltip: {
              callbacks: {
                label: function (c) {
                  return ' ' + c.dataset.label + ': ' + _fmtINR(c.raw || 0);
                }
              }
            }
          },
          scales: {
            x: { grid: { display: false }, ticks: { color: tickColor, font: { size: 11 } } },
            y: {
              grid: { color: gridColor },
              ticks: {
                color: tickColor,
                font: { size: 10 },
                callback: function (v) { return _fmtINR(v); }
              }
            }
          }
        }
      });
    },

    renderSafeSpendPill: function () {
      var pillEl = document.getElementById('dashHeroSafeSpendPill');
      if (!pillEl) return;

      var safeDailyStr = '';
      var dueText = 'No urgent dues';
      var dueColor = '#86efac';

      try {
        if (window.LM_InterlinkEngine && typeof window.LM_InterlinkEngine.getUpcomingObligations === 'function') {
          var runway = window.LM_InterlinkEngine.getUpcomingObligations(30);
          var now = new Date();
          var lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
          var daysLeft = Math.max(1, lastDay - now.getDate() + 1);
          var safePerDay = Math.max(0, Math.round((runway.safeToSpend || 0) / daysLeft));
          safeDailyStr = _fmtINR(safePerDay) + '/day';

          var week = window.LM_InterlinkEngine.getUpcomingObligations(7);
          var count = (week && Array.isArray(week.obligations)) ? week.obligations.length : 0;
          if (count > 0) {
            dueText = count + (count === 1 ? ' bill due this week' : ' bills due this week');
            dueColor = week.obligations[0].isOverdue ? '#fca5a5' : '#fde047';
          }
        }
      } catch (_) {}

      if (!safeDailyStr) {
        pillEl.style.display = 'none';
        return;
      }

      pillEl.style.display = '';
      pillEl.innerHTML =
        '<span>Safe spend: <strong data-amount="1">' + _esc(safeDailyStr) + '</strong></span>' +
        '<span class="lm-safe-dot">·</span>' +
        '<span style="color:' + dueColor + ';">' + _esc(dueText) + '</span>';
    },

    renderCardPulse: function () {
      var pulseEl = document.getElementById('dashCardPulseWrap');
      if (!pulseEl) return;
      var cards = [];
      try {
        cards = (window.LM_CreditCardsService && typeof window.LM_CreditCardsService.getAllCards === 'function')
          ? window.LM_CreditCardsService.getAllCards()
          : ((typeof state === 'object' && Array.isArray(state.credit_cards)) ? state.credit_cards : []);
      } catch (_) {}

      if (!cards || cards.length === 0) {
        pulseEl.style.display = 'none';
        pulseEl.innerHTML = '';
        return;
      }

      var totalLimit = 0;
      var totalUsed = 0;
      cards.forEach(function (c) {
        totalLimit += Number(c.credit_limit || c.limit || 0);
        totalUsed += Number(c.current_due || c.balance || 0) + Number(c.unbilled_spend || 0);
      });
      var utilPct = totalLimit > 0 ? Math.min(100, Math.round((totalUsed / totalLimit) * 100)) : 0;
      var utilColor = utilPct >= 60 ? 'var(--rose)' : (utilPct >= 30 ? 'var(--gold)' : 'var(--emerald)');

      var graceText = cards.length + (cards.length === 1 ? ' card' : ' cards');
      try {
        if (window.LM_CardOptimizer && typeof window.LM_CardOptimizer.getGraceDays === 'function') {
          var best = cards.slice().sort(function (a, b) {
            return (window.LM_CardOptimizer.getGraceDays(b) || 0) - (window.LM_CardOptimizer.getGraceDays(a) || 0);
          })[0];
          if (best) {
            var gd = window.LM_CardOptimizer.getGraceDays(best);
            if (gd > 0) graceText = (best.card_name || best.name || 'Best card') + ' · ' + gd + 'd grace';
          }
        }
      } catch (_) {}

      pulseEl.style.display = '';
      pulseEl.innerHTML =
        '<div class="lm-card-pulse-bar" onclick="showPage(\'credit-cards\')">' +
          '<div class="lm-cp-left">' +
            '<span class="lm-cp-title">Credit Utilization · <strong class="tabular-nums" style="color:' + utilColor + ';">' + utilPct + '%</strong></span>' +
            '<span class="lm-cp-sub">' + _esc(graceText) + '</span>' +
          '</div>' +
          '<div class="lm-cp-track"><div class="lm-cp-fill" style="width:' + utilPct + '%;background:' + utilColor + ';"></div></div>' +
        '</div>';
    },

    renderAttentionRail: function () {
      var wrap = document.getElementById('dashAttentionWrap');
      if (!wrap) return;

      var items = [];
      var now = new Date();

      try {
        if (window.LM_InterlinkEngine && typeof window.LM_InterlinkEngine.getUpcomingObligations === 'function') {
          var week = window.LM_InterlinkEngine.getUpcomingObligations(7);
          if (week && Array.isArray(week.obligations)) {
            week.obligations.slice(0, 3).forEach(function (ob) {
              var badge = ob.isOverdue ? 'Overdue' : (ob.daysUntilDue === 0 ? 'Due today' : 'Due in ' + ob.daysUntilDue + 'd');
              var safeTitle = String(ob.title || 'Due').replace(/'/g, "\\'");
              items.push({
                tone: ob.isOverdue ? 'danger' : 'warn',
                badge: badge,
                title: ob.title || 'Upcoming Bill',
                sub: _fmtINR(ob.amount || 0),
                cta: 'Pay',
                onclick: "window.LM_InterlinkEngine?.handleQuickPayObligation('" + _esc(ob.type || 'bill') + "', '" + safeTitle + "', " + (Number(ob.amount) || 0) + ")"
              });
            });
          }
        }
      } catch (_) {}

      try {
        if (window.LM_TripService && typeof window.LM_TripService.getActiveOrUpcomingTrip === 'function') {
          var td = window.LM_TripService.getActiveOrUpcomingTrip();
          if (td && td.trip) {
            var trip = td.trip;
            var fin = window.LM_TripService.getTripFinancials ? window.LM_TripService.getTripFinancials(trip.id) : null;
            var leftAmt = fin ? (fin.remainingBudget !== undefined ? fin.remainingBudget : 0) : 0;
            items.push({
              tone: 'info',
              badge: td.status === 'active' ? ('Trip · Day ' + td.currentDay) : ('Trip in ' + td.daysUntil + 'd'),
              title: trip.name || 'Upcoming Trip',
              sub: (trip.destination ? trip.destination + ' · ' : '') + _fmtINR(leftAmt) + ' left',
              cta: 'Open',
              onclick: "showPage('trips'); if(window.LM_TripUI){window.LM_TripUI.openTrip ? LM_TripUI.openTrip('" + _esc(trip.id) + "') : LM_TripUI.renderTripWorkspace('" + _esc(trip.id) + "');}"
            });
          }
        }
      } catch (_) {}

      var recQueue = Array.isArray(window._lmPendingRecurringQueue) ? window._lmPendingRecurringQueue : [];
      if (recQueue.length > 0) {
        items.push({
          tone: 'info',
          badge: 'Recurring',
          title: recQueue.length + ' due recurring ' + (recQueue.length === 1 ? 'entry' : 'entries'),
          sub: 'Tap to confirm',
          cta: 'Review',
          onclick: "showPage('transactions')"
        });
      }

      try {
        if (typeof state === 'object' && Array.isArray(state.budgets) && Array.isArray(state.transactions)) {
          var curM = now.getMonth(), curY = now.getFullYear();
          var curYM = curY + '-' + String(curM + 1).padStart(2, '0');
          state.budgets.forEach(function (b) {
            if (b.month && String(b.month).slice(0, 7) !== curYM) return;
            var limit = Number(b.limit ?? b.baseLimit ?? b.amount) || 0;
            if (limit <= 0) return;
            var spent = state.transactions.reduce(function (s, t) {
              if (t.type !== 'out' && t.type !== 'expense') return s;
              var d = new Date(t.date || t.createdAt);
              if (d.getMonth() === curM && d.getFullYear() === curY && (t.category || '').toLowerCase() === (b.category || '').toLowerCase()) {
                return s + (Number(t.amount) || 0);
              }
              return s;
            }, 0);
            var pct = Math.round((spent / limit) * 100);
            if (pct >= 80) {
              items.push({
                tone: pct >= 100 ? 'danger' : 'warn',
                badge: pct >= 100 ? 'Over budget' : (pct + '% used'),
                title: (b.category || 'Budget') + ' Limit',
                sub: _fmtINR(spent) + ' of ' + _fmtINR(limit),
                cta: 'Check',
                onclick: "if(typeof showBudgetsModal==='function') showBudgetsModal();"
              });
            }
          });
        }
      } catch (_) {}

      try {
        if (window.LM_VehicleService && typeof window.LM_VehicleService.getAllVehicles === 'function') {
          var vehs = window.LM_VehicleService.getAllVehicles() || [];
          vehs.forEach(function (v) {
            var puc = window.LM_VehicleService.calculatePucStatus ? window.LM_VehicleService.calculatePucStatus(v) : null;
            if (puc && (puc.status === 'expired' || puc.status === 'warning')) {
              items.push({
                tone: puc.status === 'expired' ? 'danger' : 'warn',
                badge: puc.status === 'expired' ? 'PUC expired' : 'PUC soon',
                title: v.name || 'Vehicle',
                sub: puc.label || 'Check vehicle docs',
                cta: 'View',
                onclick: "showPage('vehicles')"
              });
            }
          });
        }
      } catch (_) {}

      if (items.length === 0) {
        wrap.innerHTML =
          '<div class="lm-attention-clear">' +
            '<span class="lm-clear-check">✓</span>' +
            '<span>All bills settled &amp; alerts clear this week</span>' +
          '</div>';
        return;
      }

      wrap.innerHTML =
        '<div class="lm-home-sec-head">' +
          '<h2 class="lm-home-sec-title">Needs Attention</h2>' +
          '<span class="lm-attention-count">' + items.length + '</span>' +
        '</div>' +
        '<div class="lm-attention-rail">' +
          items.slice(0, 5).map(function (item) {
            return (
              '<div class="lm-att-card is-' + _esc(item.tone) + '" onclick="' + item.onclick + '">' +
                '<div class="lm-att-badge">' + _esc(item.badge) + '</div>' +
                '<div class="lm-att-title">' + _esc(item.title) + '</div>' +
                '<div class="lm-att-bottom">' +
                  '<span class="lm-att-sub tabular-nums">' + _esc(item.sub) + '</span>' +
                  '<span class="lm-att-cta">' + _esc(item.cta) + '</span>' +
                '</div>' +
              '</div>'
            );
          }).join('') +
        '</div>';
    },

    renderSavingsGoalsWidget: function () {
      var listEl = document.getElementById('dashSavingsGoalsList');
      if (!listEl) return;
      var goals = (typeof window.LM_getUnifiedGoals === 'function')
        ? window.LM_getUnifiedGoals()
        : ((typeof state === 'object' && Array.isArray(state.savings)) ? state.savings : []);
      if (!goals.length) {
        listEl.innerHTML =
          '<div class="lm-home-empty-note">' +
            'No savings goals yet. <button type="button" class="lm-home-text-btn" onclick="typeof openSavingsGoalModal===\'function\'?openSavingsGoalModal():showPage(\'savings-goals\')">+ Create Goal →</button>' +
          '</div>';
        return;
      }

      listEl.innerHTML = goals.slice(0, 4).map(function (g) {
        var saved = Number(g.current ?? g.amount ?? g.saved ?? g.balance ?? 0) || 0;
        var target = Number(g.target ?? g.goalAmount ?? 0) || 0;
        var pct = target > 0 ? Math.min(100, Math.round((saved / target) * 100)) : 0;
        return (
          '<div class="budget-item lm-pressable" role="button" tabindex="0" onclick="showPage(\'savings-goals\')" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();showPage(\'savings-goals\');}" style="cursor:pointer;">' +
            '<div class="budget-item-header">' +
              '<span class="budget-item-name">🎯 ' + _esc(g.name || g.title || 'Savings Goal') + '</span>' +
              '<span class="budget-item-amounts tabular-nums">' + _fmtINR(saved) + (target > 0 ? (' / ' + _fmtINR(target) + ' · ' + pct + '%') : '') + '</span>' +
            '</div>' +
            '<div class="budget-bar-bg"><div class="budget-bar-fill safe" style="width:' + pct + '%;"></div></div>' +
          '</div>'
        );
      }).join('');
    },

    renderDailyRecentActivity: function () {
      var container = document.getElementById('dashRecentActivityList');
      if (!container) return;

      var txs = (typeof state === 'object' && Array.isArray(state.transactions)) ? state.transactions : [];
      var recent = (window.LM_TransactionService && typeof window.LM_TransactionService.queryTransactions === 'function')
        ? window.LM_TransactionService.queryTransactions(txs, { limit: 5 }).items
        : txs.slice().sort(function (a, b) {
            return (Date.parse(b.createdAt || b.date) || 0) - (Date.parse(a.createdAt || a.date) || 0);
          }).slice(0, 5);

      if (recent.length === 0) {
        container.innerHTML = '<div class="lm-home-empty-note">No activity yet — tap Expense or Income above to add your first entry.</div>';
        return;
      }

      container.innerHTML = recent.map(function (t) {
        var isIncome = t.type === 'in' || t.type === 'income';
        var isTransfer = t.type === 'transfer';
        var sign = isIncome ? '+' : (isTransfer ? '⇄ ' : '−');
        var cls = isIncome ? 'income' : (isTransfer ? 'transfer' : 'expense');
        var cat = t.category || 'General';
        var title = t.note || cat || 'Transaction';
        var ico = typeof getCatIcon === 'function' ? getCatIcon(cat) : (isIncome ? '↓' : '↑');
        var editAction = t.id ? "if(typeof openEditTransactionModal==='function'){openEditTransactionModal('" + _esc(String(t.id)) + "');}else{showPage('transactions');}" : "showPage('transactions')";

        return (
          '<div class="lm-act-row lm-pressable" role="button" tabindex="0" onclick="' + editAction + '" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();' + editAction + '}">' +
            '<div class="lm-act-ico">' + ico + '</div>' +
            '<div class="lm-act-body">' +
              '<div class="lm-act-title">' + _esc(title) + '</div>' +
              '<div class="lm-act-meta">' + _esc(cat) + ' · ' + _esc(t.account || 'Account') + ' · ' + _esc(t.date || '') + '</div>' +
            '</div>' +
            '<div class="lm-act-amt tx-amount ' + cls + ' tabular-nums" data-amount="' + _esc(Number(t.amount) || 0) + '">' + sign + _fmtINR(t.amount) + '</div>' +
          '</div>'
        );
      }).join('');
    },

    renderWealthLoanSnapshot: function () {
      var el = document.getElementById('dashWealthLoanSnapshot');
      if (!el) return;

      var bd = (typeof window.LM_computeWealthBreakdown === 'function')
        ? window.LM_computeWealthBreakdown()
        : null;

      var liquidTotal = 0;
      try {
        if (typeof getAccountSummaries === 'function') {
          var sums = getAccountSummaries();
          Object.keys(sums).forEach(function (k) {
            liquidTotal += Math.max(0, Number(sums[k].balance || 0));
          });
        }
      } catch (_) {}

      var stocksTotal = bd ? (Number(bd.stockAssets) || 0) : 0;
      if (!bd) {
        try {
          if (window.LM_StockPortfolioService && typeof window.LM_StockPortfolioService.getPortfolioSummary === 'function') {
            stocksTotal = Number(window.LM_StockPortfolioService.getPortfolioSummary()?.totalCurrentValue) || 0;
          }
        } catch (_) {}
      }

      var fdMfTotal = bd ? (Number(bd.fdMfTotal) || 0) : 0;
      var goldOtherTotal = bd ? (Number(bd.goldOtherTotal) || 0) : 0;
      if (!bd) {
        ((typeof state === 'object' && Array.isArray(state.investments)) ? state.investments : []).forEach(function (a) {
          if (typeof window.LM_isClosedOrMatured === 'function' && window.LM_isClosedOrMatured(a)) return;
          var t = (a.type || '').toUpperCase();
          if (t === 'STOCK' && stocksTotal > 0) return;
          var val = 0;
          if (typeof window.getAssetCurrentValue === 'function') {
            val = Number(window.getAssetCurrentValue(a)) || 0;
          } else {
            var qty = parseFloat(a.qty || a.stockQty || a.goldGrams || 0) || 0;
            var curP = parseFloat(a.currentPrice || a.ltp || a.stockCurrentPrice || a.nav || a.buyPrice || a.avgCost || 0) || 0;
            val = (qty > 0 && curP > 0) ? (qty * curP) : (parseFloat(a.currentValue || a.principal || a.amount || 0) || 0);
          }
          if (t === 'GOLD' || t === 'SILVER' || t === 'PHYSICAL' || t === 'SGB') goldOtherTotal += val;
          else fdMfTotal += val;
        });
        ((typeof state === 'object' && Array.isArray(state.fd_rd)) ? state.fd_rd : []).forEach(function (item) {
          if (item) fdMfTotal += (parseFloat(item.currentValue || item.amount || item.principal || 0) || 0);
        });
      }

      var totalAssets = liquidTotal + stocksTotal + fdMfTotal + goldOtherTotal;
      var cashPct = totalAssets > 0 ? Math.round((liquidTotal / totalAssets) * 100) : 25;
      var stkPct = totalAssets > 0 ? Math.round((stocksTotal / totalAssets) * 100) : 25;
      var invPct = totalAssets > 0 ? Math.round((fdMfTotal / totalAssets) * 100) : 25;
      var gldPct = Math.max(0, 100 - cashPct - stkPct - invPct);

      var emiLoans = (typeof state === 'object' && Array.isArray(state.emi_loans)) ? state.emi_loans : [];
      var emiDebt = emiLoans.reduce(function (s, l) { return s + (parseFloat(l.outstanding ?? l.remainingAmount) || 0); }, 0);
      var personalTakenDebt = 0;
      var personalLoanItems = 0;
      ((typeof state === 'object' && Array.isArray(state.loans)) ? state.loans : []).forEach(function (l) {
        if (!l || l.collected || l.status === 'settled') return;
        personalLoanItems++;
        if (l.type === 'taken' || !l.type) {
          if (typeof window.getLoanFinancialDetails === 'function') {
            personalTakenDebt += (Number(window.getLoanFinancialDetails(l).totalBalance) || 0);
          } else {
            personalTakenDebt += (parseFloat(l.pendingAmount ?? l.remainingAmount ?? l.amount) || 0);
          }
        }
      });
      var totalDebt = bd ? (Number(bd.emiLiabs || 0) + Number(bd.takenLoans || 0)) : (emiDebt + personalTakenDebt);
      var totalOriginal = emiLoans.reduce(function (s, l) { return s + Math.max(parseFloat(l.principal) || 0, parseFloat(l.outstanding) || 0); }, 0);
      var paidOffPct = totalOriginal > 0 ? Math.max(0, Math.min(100, Math.round(((totalOriginal - emiDebt) / totalOriginal) * 100))) : 100;
      var totalLoanItems = emiLoans.filter(function (l) { return (parseFloat(l.outstanding ?? l.remainingAmount) || 0) > 0; }).length + personalLoanItems;

      el.innerHTML =
        '<div class="lm-home-sec-head">' +
          '<h2 class="lm-home-sec-title">Portfolio Mix &amp; Loans</h2>' +
        '</div>' +
        '<div class="lm-home-card lm-mix-card">' +
          '<div class="lm-mix-head">' +
            '<span>Asset Allocation</span>' +
            '<strong class="tabular-nums" data-amount="' + Math.round(totalAssets) + '">' + _fmtINR(totalAssets) + '</strong>' +
          '</div>' +
          '<div class="lm-mix-bar">' +
            '<span style="width:' + cashPct + '%;background:#38bdf8;" title="Cash & Bank"></span>' +
            '<span style="width:' + stkPct + '%;background:#10b981;" title="Stocks"></span>' +
            '<span style="width:' + invPct + '%;background:#8b5cf6;" title="Funds & FDs"></span>' +
            '<span style="width:' + gldPct + '%;background:#f59e0b;" title="Gold & Physical"></span>' +
          '</div>' +
          '<div class="lm-mix-legend">' +
            '<span><i style="background:#38bdf8;"></i>Cash ' + cashPct + '%</span>' +
            '<span><i style="background:#10b981;"></i>Stocks ' + stkPct + '%</span>' +
            '<span><i style="background:#8b5cf6;"></i>FDs/MF ' + invPct + '%</span>' +
            '<span><i style="background:#f59e0b;"></i>Gold ' + gldPct + '%</span>' +
          '</div>' +
          '<div class="lm-snap-grid" style="margin-top:12px;">' +
            '<div class="lm-snap-tile lm-pressable" role="button" tabindex="0" onclick="showPage(\'wealth\')">' +
              '<span class="lm-snap-lbl">Investments</span>' +
              '<strong class="lm-snap-val tabular-nums" data-amount="' + Math.round(stocksTotal + fdMfTotal + goldOtherTotal) + '" style="color:var(--teal);">' + _fmtINR(stocksTotal + fdMfTotal + goldOtherTotal) + '</strong>' +
              '<span class="lm-snap-sub">Wealth Hub →</span>' +
            '</div>' +
            '<div class="lm-snap-tile lm-pressable" role="button" tabindex="0" onclick="showPage(\'loans\')">' +
              '<span class="lm-snap-lbl">Loans &amp; EMIs</span>' +
              '<strong class="lm-snap-val tabular-nums" data-amount="' + Math.round(totalDebt) + '" style="color:' + (totalDebt > 0 ? 'var(--rose)' : 'var(--emerald)') + ';">' + _fmtINR(totalDebt) + '</strong>' +
              '<span class="lm-snap-sub">' + (totalOriginal > 0 ? (paidOffPct + '% paid · ') : '') + totalLoanItems + ' active →</span>' +
            '</div>' +
          '</div>' +
        '</div>';
    }
  };

  window.LM_DashboardUpgrade = DashboardUpgrade;
})();
