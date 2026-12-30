/**
 * LedgerMate – Clean-Slate 5-Block Home Dashboard Controller
 * ──────────────────────────────────────────────────────────────────
 * Renders focused, low-cognitive-load Home blocks from real data:
 * 1. Balance Hero Safe-Spend Status (#dashHeroSafeSpendPill)
 * 2. Needs Attention Action Carousel (#dashAttentionWrap) — empty/calm when clear
 * 3. Recent Activity Stream (#dashRecentActivityList) — max 5 clean rows, XSS-safe
 * 4. Portfolio & Debt Compact Snapshot (#dashWealthLoanSnapshot)
 *
 * Exposes: window.LM_DashboardUpgrade
 * ──────────────────────────────────────────────────────────────────
 */
(function () {
  'use strict';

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

    init: function () {
      this.refresh();
    },

    refresh: function () {
      this.renderSafeSpendPill();
      this.renderAttentionRail();
      this.renderDailyRecentActivity();
      this.renderWealthLoanSnapshot();
      if (window.LM_OnboardingWizard && typeof window.LM_OnboardingWizard.render === 'function') {
        try { window.LM_OnboardingWizard.render(); } catch (_) {}
      }
    },

    // Compatibility no-ops for legacy callers
    setViewMode: function () { this.refresh(); },
    applyViewFilter: function () {},
    switchMobileChartTab: function () {},
    toggleMobileDeepAnalytics: function () {},
    renderDailyBriefing: function () {
      this.renderSafeSpendPill();
      this.renderAttentionRail();
    },
    renderActiveTripWidget: function () {
      this.renderAttentionRail();
    },

    // 1. Calm 1-Line Safe Daily Allowance Inside Balance Card
    renderSafeSpendPill: function () {
      var pillEl = document.getElementById('dashHeroSafeSpendPill');
      if (!pillEl) return;

      var safeDailyStr = '';
      var dueText = 'No urgent dues';
      var dueColor = 'var(--emerald)';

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
            dueColor = week.obligations[0].isOverdue ? 'var(--rose)' : 'var(--gold)';
          }
        }
      } catch (_) {}

      if (!safeDailyStr) {
        pillEl.style.display = 'none';
        return;
      }

      pillEl.style.display = '';
      pillEl.innerHTML =
        '<span>Safe spend: <strong>' + _esc(safeDailyStr) + '</strong></span>' +
        '<span class="lm-safe-dot">·</span>' +
        '<span style="color:' + dueColor + ';">' + _esc(dueText) + '</span>';
    },

    // 2. Unified "Needs Attention" Action Carousel (Zero Noise When Clear)
    renderAttentionRail: function () {
      var wrap = document.getElementById('dashAttentionWrap');
      if (!wrap) return;

      var items = [];
      var now = new Date();

      // A. Upcoming Credit Cards, EMIs, Loans & Bills (next 7d or overdue)
      try {
        if (window.LM_InterlinkEngine && typeof window.LM_InterlinkEngine.getUpcomingObligations === 'function') {
          var week = window.LM_InterlinkEngine.getUpcomingObligations(7);
          if (week && Array.isArray(week.obligations)) {
            week.obligations.slice(0, 3).forEach(function (ob) {
              var badge = ob.isOverdue ? 'Overdue' : (ob.daysUntilDue === 0 ? 'Due today' : 'Due in ' + ob.daysUntilDue + 'd');
              var tone = ob.isOverdue ? 'danger' : 'warn';
              var safeTitle = String(ob.title || 'Due').replace(/'/g, "\\'");
              items.push({
                tone: tone,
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

      // B. Active or Upcoming Trip
      try {
        if (window.LM_TripService && typeof window.LM_TripService.getActiveOrUpcomingTrip === 'function') {
          var td = window.LM_TripService.getActiveOrUpcomingTrip();
          if (td && td.trip) {
            var trip = td.trip;
            var fin = window.LM_TripService.getTripFinancials ? window.LM_TripService.getTripFinancials(trip.id) : null;
            var leftAmt = fin ? (fin.remainingBudget !== undefined ? fin.remainingBudget : 0) : 0;
            items.push({
              tone: 'info',
              badge: td.status === 'active' ? ('Ongoing · Day ' + td.currentDay) : ('Starts in ' + td.daysUntil + 'd'),
              title: trip.name || 'Upcoming Trip',
              sub: (trip.destination ? trip.destination + ' · ' : '') + _fmtINR(leftAmt) + ' left',
              cta: 'Open',
              onclick: "showPage('trips'); if(window.LM_TripUI){window.LM_TripUI.openTrip ? LM_TripUI.openTrip('" + _esc(trip.id) + "') : LM_TripUI.renderTripWorkspace('" + _esc(trip.id) + "');}"
            });
          }
        }
      } catch (_) {}

      // C. Recurring Transactions Pending Confirmation
      var recQueue = Array.isArray(window._lmPendingRecurringQueue) ? window._lmPendingRecurringQueue : [];
      if (recQueue.length > 0) {
        items.push({
          tone: 'info',
          badge: 'Recurring',
          title: recQueue.length + ' due recurring ' + (recQueue.length === 1 ? 'entry' : 'entries'),
          sub: 'Tap to review & post',
          cta: 'Review',
          onclick: "showPage('transactions')"
        });
      }

      // D. Budget Warnings (>= 80% used this month)
      try {
        if (typeof state === 'object' && Array.isArray(state.budgets) && Array.isArray(state.transactions)) {
          var curM = now.getMonth();
          var curY = now.getFullYear();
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

      // E. Vehicle Maintenance / PUC / Insurance Urgent Alerts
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
            '<span>All bills settled &amp; budgets healthy this week</span>' +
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

    // 3. Clean 5-Row Recent Activity List (Strict HTML Escaping)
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
          '<div class="lm-act-row" onclick="' + editAction + '">' +
            '<div class="lm-act-ico">' + ico + '</div>' +
            '<div class="lm-act-body">' +
              '<div class="lm-act-title">' + _esc(title) + '</div>' +
              '<div class="lm-act-meta">' + _esc(cat) + ' · ' + _esc(t.account || 'Account') + ' · ' + _esc(t.date || '') + '</div>' +
            '</div>' +
            '<div class="lm-act-amt tx-amount ' + cls + ' tabular-nums">' + sign + _fmtINR(t.amount) + '</div>' +
          '</div>'
        );
      }).join('');
    },

    // 4. Compact Wealth & Debt Snapshot Card
    renderWealthLoanSnapshot: function () {
      var el = document.getElementById('dashWealthLoanSnapshot');
      if (!el) return;

      var stocksTotal = 0;
      try {
        if (window.LM_StockPortfolioService && typeof window.LM_StockPortfolioService.getPortfolioSummary === 'function') {
          stocksTotal = Number(window.LM_StockPortfolioService.getPortfolioSummary()?.totalCurrentValue) || 0;
        }
      } catch (_) {}

      var wealthAssets = ((typeof state === 'object' && Array.isArray(state.investments)) ? state.investments : []).reduce(function (s, a) {
        if (typeof window.LM_isClosedOrMatured === 'function' && window.LM_isClosedOrMatured(a)) return s;
        var qty = parseFloat(a.qty || a.stockQty || 0) || 0;
        var curP = parseFloat(a.currentPrice || a.ltp || a.buyPrice || a.avgCost || 0) || 0;
        var t = (a.type || '').toUpperCase();
        if (['GOLD', 'SILVER', 'PHYSICAL', 'COMMODITY', 'STOCK'].indexOf(t) !== -1 && qty > 0) {
          return s + qty * curP;
        }
        return s + (parseFloat(a.principal || a.currentValue || a.amount || 0) || 0);
      }, 0);

      var totalPortfolio = stocksTotal + wealthAssets;
      var emiLoans = (typeof state === 'object' && Array.isArray(state.emi_loans)) ? state.emi_loans : [];
      var totalDebt = emiLoans.reduce(function (s, l) { return s + (parseFloat(l.outstanding) || 0); }, 0);
      var personalLoans = (typeof state === 'object' && Array.isArray(state.loans)) ? state.loans.filter(function (l) { return l.status !== 'settled'; }).length : 0;
      var totalLoanItems = emiLoans.filter(function (l) { return (parseFloat(l.outstanding) || 0) > 0; }).length + personalLoans;

      el.innerHTML =
        '<div class="lm-home-sec-head">' +
          '<h2 class="lm-home-sec-title">Wealth &amp; Loans</h2>' +
        '</div>' +
        '<div class="lm-snap-grid">' +
          '<div class="lm-snap-tile" onclick="showPage(\'wealth\')">' +
            '<span class="lm-snap-lbl">Investments &amp; Stocks</span>' +
            '<strong class="lm-snap-val tabular-nums" style="color:var(--teal);">' + _fmtINR(totalPortfolio) + '</strong>' +
            '<span class="lm-snap-sub">Manage portfolio →</span>' +
          '</div>' +
          '<div class="lm-snap-tile" onclick="showPage(\'loans\')">' +
            '<span class="lm-snap-lbl">Loans &amp; EMIs</span>' +
            '<strong class="lm-snap-val tabular-nums" style="color:' + (totalDebt > 0 ? 'var(--rose)' : 'var(--emerald)') + ';">' + _fmtINR(totalDebt) + '</strong>' +
            '<span class="lm-snap-sub">' + totalLoanItems + ' active · View →</span>' +
          '</div>' +
        '</div>';
    }
  };

  window.LM_DashboardUpgrade = DashboardUpgrade;
})();
