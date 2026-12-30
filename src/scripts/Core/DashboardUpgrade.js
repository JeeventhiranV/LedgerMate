/**
 * LedgerMate – Executive Dashboard 2.0 Upgrade Engine
 * ──────────────────────────────────────────────────────────────────
 * Provides:
 * 1. Smart Focus Dock (Segmented view switching: Executive, Daily, Wealth, Analytics, All)
 * 2. Smart Daily Financial Briefing (Morning Digest, Safe Daily Allowance, 48h-7d Dues)
 * 3. Daily Pulse Recent Activity Stream
 * 4. Interactive Telemetry & Drilldowns (Click-to-filter / Click-to-pay)
 * 5. Full Balance Privacy & Customizer Integration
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

  function _round2(num) {
    return Math.round((Number(num) || 0) * 100) / 100;
  }

  var DashboardUpgrade = {
    activeView: 'executive',

    VIEW_MAPPINGS: {
      executive: [
        'dashDailyBriefing',
        'dashActiveTripSection',
        'dashHeroCard',
        'dashQuickActionsWrap',
        'cardOptimizerWidgetWrap',
        'dashCcUrgentBanner',
        'dashPeriodBar',
        'kpiCards',
        'dashChartsSection',
        'healthScoreWidget',
        'dashInterlinkSection'
      ],
      daily: [
        'dashDailyBriefing',
        'dashActiveTripSection',
        'dashQuickActionsWrap',
        'dashAccountSummariesSection',
        'dashRecentActivitySection',
        'dashCcRemindersSection',
        'dashVehicleWidget',
        'dashBudgetOverviewSection'
      ],
      wealth: [
        'dashHeroCard',
        'dashInterlinkSection',
        'dashWealthWidgetSection',
        'dashNwSparklineSection'
      ],
      analytics: [
        'dashPeriodBar',
        'healthScoreWidget',
        'dashChartsSection',
        'dashTopCategoriesForecastSection',
        'dashHeatmapSection',
        'dashMomSection'
      ],
      all: null
    },

    ALL_DASHBOARD_SECTIONS: [
      'dashDailyBriefing',
      'dashActiveTripSection',
      'dashHeroCard',
      'dashQuickActionsWrap',
      'cardOptimizerWidgetWrap',
      'dashCcUrgentBanner',
      'dashPeriodBar',
      'kpiCards',
      'healthScoreWidget',
      'dashInterlinkSection',
      'dashCcRemindersSection',
      'dashVehicleWidget',
      'dashAccountSummariesSection',
      'dashRecentActivitySection',
      'dashChartsSection',
      'dashTopCategoriesForecastSection',
      'dashHeatmapSection',
      'dashWealthWidgetSection',
      'dashNwSparklineSection',
      'dashMomSection',
      'dashBudgetOverviewSection'
    ],

    init: function () {
      var saved = localStorage.getItem('lm_dash_focus_view');
      if (saved && (saved in this.VIEW_MAPPINGS)) {
        this.activeView = saved;
      } else {
        this.activeView = 'executive';
      }

      this.updateDockButtons(false);
      this.renderDailyBriefing();
      this.renderActiveTripWidget();
      this.renderDailyRecentActivity();
      this.applyViewFilter();
      this.initInteractiveDrilldowns();
      this.initMobileHelpers();
    },

    refresh: function () {
      this.renderDailyBriefing();
      this.renderActiveTripWidget();
      this.renderDailyRecentActivity();
      this.applyViewFilter();
      this.initMobileHelpers();
    },

    setViewMode: function (mode) {
      if (!mode || !(mode in this.VIEW_MAPPINGS)) mode = 'executive';
      this.activeView = mode;
      try {
        localStorage.setItem('lm_dash_focus_view', mode);
      } catch (e) {}

      this.updateDockButtons(true);
      this.applyViewFilter();

      // Trigger responsive chart re-renders when switching into analytics, wealth, or all
      if (mode === 'analytics' || mode === 'all') {
        if (typeof renderCharts === 'function') setTimeout(renderCharts, 40);
      } else if (mode === 'wealth') {
        if (typeof renderDashboardWealthWidget === 'function') setTimeout(renderDashboardWealthWidget, 40);
      }

      try {
        if (window.LM_Haptic) window.LM_Haptic.light();
      } catch (err) {}
    },

    updateDockButtons: function (shouldScroll) {
      var pills = document.querySelectorAll('.dash-focus-pill');
      var cur = this.activeView;
      pills.forEach(function (pill) {
        var view = pill.dataset.view;
        var isActive = view === cur;
        pill.classList.toggle('active', isActive);
        pill.setAttribute('aria-selected', isActive ? 'true' : 'false');
        if (shouldScroll && isActive && typeof pill.scrollIntoView === 'function') {
          try {
            pill.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
          } catch (e) {}
        }
      });
    },

    applyViewFilter: function () {
      var active = this.activeView;
      var allowed = this.VIEW_MAPPINGS[active];
      var cfg = (typeof state === 'object' && state.dashboard_config && state.dashboard_config.widgets)
        ? state.dashboard_config.widgets
        : {};

      this.ALL_DASHBOARD_SECTIONS.forEach(function (secId) {
        var el = document.getElementById(secId);
        if (!el) return;

        // Check if explicitly hidden by user in customizer
        if (cfg[secId] === false) {
          el.style.display = 'none';
          return;
        }

        // Active Trip check: only show if an active or upcoming trip exists
        if (secId === 'dashActiveTripSection') {
          if (!window.LM_TripService || typeof window.LM_TripService.getActiveOrUpcomingTrip !== 'function' || !window.LM_TripService.getActiveOrUpcomingTrip()) {
            el.style.display = 'none';
            return;
          }
        }

        // Focus mode filter
        if (active === 'all' || !allowed) {
          el.style.display = '';
        } else {
          var shouldShow = allowed.indexOf(secId) !== -1;
          el.style.display = shouldShow ? '' : 'none';
        }
      });
    },

    // ─────────────────────────────────────────────────────────────
    // 🌅 SMART DAILY FINANCIAL BRIEFING STRIP
    // ─────────────────────────────────────────────────────────────
    renderDailyBriefing: function () {
      var container = document.getElementById('dashDailyBriefing');
      if (!container) return;

      var now = new Date();
      var hours = now.getHours();
      var timeGreeting = hours < 12 ? 'Morning' : (hours < 17 ? 'Afternoon' : 'Evening');
      var dateStr = now.toLocaleDateString('en-IN', { weekday: 'short', month: 'short', day: 'numeric' });

      // 1. Safe Daily Spend Runway
      var safeDailyStr = '₹0/day';
      var safeStatusColor = 'var(--emerald)';
      var safeStatusText = 'Healthy';
      var liquidTotal = 0;

      if (window.LM_InterlinkEngine && typeof window.LM_InterlinkEngine.getUpcomingObligations === 'function') {
        var runway = window.LM_InterlinkEngine.getUpcomingObligations(30);
        var lastDayOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
        var daysLeft = Math.max(1, lastDayOfMonth - now.getDate() + 1);
        var safeTotal = runway.safeToSpend;
        liquidTotal = runway.liquidCash;
        var safePerDay = Math.max(0, Math.round(safeTotal / daysLeft));
        safeDailyStr = _fmtINR(safePerDay) + '/day';

        if (runway.status === 'moderate') {
          safeStatusColor = 'var(--gold)';
          safeStatusText = 'Tight Buffer';
        } else if (runway.status === 'critical') {
          safeStatusColor = 'var(--rose)';
          safeStatusText = 'Deficit Warning';
        }
      }

      // 2. Upcoming Commitments (Next 7 Days)
      var duesCount = 0;
      var dueMsg = 'All commitments clear this week! 🎉';
      var dueBadge = '✅ Clear';
      var dueBadgeColor = 'var(--emerald)';
      var hasUrgentDue = false;
      var firstDue = null;

      if (window.LM_InterlinkEngine && typeof window.LM_InterlinkEngine.getUpcomingObligations === 'function') {
        var weekRunway = window.LM_InterlinkEngine.getUpcomingObligations(7);
        if (weekRunway && Array.isArray(weekRunway.obligations) && weekRunway.obligations.length > 0) {
          duesCount = weekRunway.obligations.length;
          firstDue = weekRunway.obligations[0];
          hasUrgentDue = true;
          dueBadgeColor = firstDue.isOverdue ? 'var(--rose)' : 'var(--gold)';
          dueBadge = firstDue.isOverdue ? '⚠️ Overdue' : ('In ' + firstDue.daysUntilDue + 'd');
          dueMsg = firstDue.title + ' (' + _fmtINR(firstDue.amount) + ')';
        }
      }

      // 3. Active Budget & Spending Pace
      var budgetMsg = 'Budgets on track 👍';
      var budgetBadgeColor = 'var(--teal)';
      var budgetBadgeText = 'Optimal';

      if (typeof state === 'object' && Array.isArray(state.budgets) && state.budgets.length > 0 && Array.isArray(state.transactions)) {
        var txs = state.transactions;
        var curMonth = now.getMonth();
        var curYear = now.getFullYear();
        var curYM = curYear + '-' + String(curMonth + 1).padStart(2, '0');
        var worstPct = 0;
        var worstCat = '';

        state.budgets.forEach(function (b) {
          if (b.month && String(b.month).slice(0, 7) !== curYM) return;
          var bAmt = Number(b.limit ?? b.baseLimit ?? b.amount) || 0;
          if (bAmt <= 0) return;
          var spent = txs.reduce(function (sum, t) {
            if (t.type !== 'out' && t.type !== 'expense') return sum;
            var d = new Date(t.date || t.createdAt);
            if (d.getMonth() === curMonth && d.getFullYear() === curYear && (t.category || '').toLowerCase() === (b.category || '').toLowerCase()) {
              return sum + (Number(t.amount) || 0);
            }
            return sum;
          }, 0);
          var pct = Math.round((spent / bAmt) * 100);
          if (pct > worstPct) {
            worstPct = pct;
            worstCat = b.category;
          }
        });

        if (worstPct >= 100) {
          budgetMsg = worstCat + ' exceeded budget (' + worstPct + '%)';
          budgetBadgeColor = 'var(--rose)';
          budgetBadgeText = 'Overspent';
        } else if (worstPct >= 80) {
          budgetMsg = worstCat + ' reached ' + worstPct + '% of budget';
          budgetBadgeColor = 'var(--gold)';
          budgetBadgeText = 'Warning';
        } else if (worstPct > 0) {
          budgetMsg = worstCat + ' highest at ' + worstPct + '% used';
          budgetBadgeColor = 'var(--teal)';
          budgetBadgeText = 'Tracked';
        }
      }

      // 4. Cross-Module 1-Tap Inline Action Chips (zero extra navigation hops)
      var inlineActions = [];
      if (hasUrgentDue && firstDue) {
        var safeTitle = String(firstDue.title || 'Due').replace(/'/g, "\\'");
        inlineActions.push('<button type="button" onclick="window.LM_InterlinkEngine?.handleQuickPayObligation(\'' + firstDue.type + '\', \'' + safeTitle + '\', ' + Number(firstDue.amount || 0) + ')" style="padding:5px 10px;border-radius:8px;border:1px solid rgba(244,63,94,0.35);background:rgba(244,63,94,0.12);color:#fb7185;font-size:11px;font-weight:700;cursor:pointer;">⚡ Pay ' + _fmtINR(firstDue.amount) + ' Now</button>');
      }
      var recQueue = Array.isArray(window._lmPendingRecurringQueue) ? window._lmPendingRecurringQueue : [];
      if (recQueue.length > 0) {
        inlineActions.push('<button type="button" onclick="showPage(\'transactions\')" style="padding:5px 10px;border-radius:8px;border:1px solid rgba(56,189,248,0.35);background:rgba(56,189,248,0.12);color:#38bdf8;font-size:11px;font-weight:700;cursor:pointer;">🔁 Confirm ' + recQueue.length + ' Due Recurring</button>');
      }
      var syncStats = (window.LM_CloudSync && typeof window.LM_CloudSync.getSyncStats === 'function') ? window.LM_CloudSync.getSyncStats() : {};
      if (syncStats.pendingStores && syncStats.pendingStores.length > 0 && navigator.onLine) {
        inlineActions.push('<button type="button" onclick="window.LM_handleTopbarSyncClick?.()" style="padding:5px 10px;border-radius:8px;border:1px solid rgba(245,158,11,0.35);background:rgba(245,158,11,0.12);color:#fbbf24;font-size:11px;font-weight:700;cursor:pointer;">☁️ Sync ' + syncStats.pendingStores.length + ' Pending</button>');
      }
      var inlineActionBar = inlineActions.length > 0
        ? `<div class="dash-briefing-actions" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:10px;padding-top:10px;border-top:1px solid var(--border,rgba(255,255,255,0.08));"><span style="font-size:11px;color:var(--text-3);font-weight:600;">1-Tap Actions:</span>${inlineActions.join('')}</div>`
        : '';

      var safeBadgeEl = document.getElementById('dashHeroSafeSpendPill');
      if (safeBadgeEl) {
        safeBadgeEl.innerHTML = `<span style="opacity:0.85;">Safe to spend:</span> <strong style="color:${safeStatusColor};">${safeDailyStr}</strong>` + (duesCount > 0 ? ` · <span style="color:${dueBadgeColor};">${duesCount} due</span>` : ' · <span style="color:var(--emerald);">All clear</span>');
      }

      var html = `
        <div class="dash-briefing-card card">
          <div class="dash-briefing-header">
            <div class="dash-briefing-title-wrap">
              <span class="live-radar-dot"></span>
              <span class="dash-briefing-head-title">Today's Financial Check</span>
            </div>
            <div class="dash-briefing-meta">
              <span class="dash-briefing-tag" style="background:rgba(0, 240, 255, 0.08); color:var(--teal); border:1px solid rgba(0, 240, 255, 0.2);">
                ${dateStr}
              </span>
            </div>
          </div>

          <div class="dash-briefing-grid">
            <!-- PILL 1: SAFE SPEND RUNWAY -->
            <div class="dash-briefing-item" onclick="window.LM_DashboardUpgrade?.setViewMode('executive')">
              <div class="dash-briefing-icon-wrap" style="background:rgba(16, 185, 129, 0.1); color:var(--emerald);">🛡️</div>
              <div class="dash-briefing-data">
                <span class="dash-briefing-label">Safe Daily Spend</span>
                <span class="dash-briefing-val acc-bal" style="color:${safeStatusColor}; font-weight:700;">${safeDailyStr}</span>
                <span class="dash-briefing-sub">${safeStatusText} buffer remaining</span>
              </div>
            </div>

            <!-- PILL 2: COMMITMENTS COUNTDOWN -->
            <div class="dash-briefing-item ${hasUrgentDue ? 'urgent' : ''}" onclick="${firstDue ? `window.LM_InterlinkEngine?.handleQuickPayObligation('${firstDue.type}', '${firstDue.title.replace(/'/g, "\\'")}', ${firstDue.amount})` : `window.LM_DashboardUpgrade?.setViewMode('daily')`}">
              <div class="dash-briefing-icon-wrap" style="background:rgba(244, 63, 94, 0.12); background:color-mix(in srgb, ${dueBadgeColor} 14%, transparent); color:${dueBadgeColor};">🚨</div>
              <div class="dash-briefing-data">
                <div style="display:flex; justify-content:space-between; align-items:center;">
                  <span class="dash-briefing-label">7-Day Dues</span>
                  <span class="dash-briefing-mini-badge" style="color:${dueBadgeColor};">${dueBadge}</span>
                </div>
                <span class="dash-briefing-val" title="${dueMsg}" style="font-size:12px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${dueMsg}</span>
                <span class="dash-briefing-sub" style="color:var(--teal);">${hasUrgentDue ? '⚡ Tap to Pay / Settle' : 'Zero pending dues'}</span>
              </div>
            </div>

            <!-- PILL 3: BUDGET INTELLIGENCE -->
            <div class="dash-briefing-item" onclick="if(typeof showBudgetsModal==='function')showBudgetsModal();">
              <div class="dash-briefing-icon-wrap" style="background:rgba(139, 92, 246, 0.1); color:var(--violet);">🎯</div>
              <div class="dash-briefing-data">
                <div style="display:flex; justify-content:space-between; align-items:center;">
                  <span class="dash-briefing-label">Budget Pulse</span>
                  <span class="dash-briefing-mini-badge" style="color:${budgetBadgeColor};">${budgetBadgeText}</span>
                </div>
                <span class="dash-briefing-val" title="${budgetMsg}" style="font-size:12px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${budgetMsg}</span>
                <span class="dash-briefing-sub">Tap to inspect limits →</span>
              </div>
            </div>
          </div>
          ${inlineActionBar}
        </div>
      `;

      container.innerHTML = html;
      if (window.LM_OnboardingWizard && typeof window.LM_OnboardingWizard.render === 'function') {
        try { window.LM_OnboardingWizard.render(); } catch (e) {}
      }
    },

    // ─────────────────────────────────────────────────────────────
    // 🌴 ACTIVE TRAVEL COMPANION WIDGET
    // ─────────────────────────────────────────────────────────────
    renderActiveTripWidget: function () {
      var container = document.getElementById('dashActiveTripSection');
      if (!container) return;

      if (!window.LM_TripService || typeof window.LM_TripService.getActiveOrUpcomingTrip !== 'function') {
        container.style.display = 'none';
        container.innerHTML = '';
        return;
      }

      var tripData = window.LM_TripService.getActiveOrUpcomingTrip();
      if (!tripData || !tripData.trip) {
        container.style.display = 'none';
        container.innerHTML = '';
        return;
      }

      var trip = tripData.trip;
      var status = tripData.status; // 'active' or 'upcoming'
      var currentDay = tripData.currentDay;
      var daysUntil = tripData.daysUntil;
      var totalDays = window.LM_TripService.calculateTripDays ? window.LM_TripService.calculateTripDays(trip.startDate, trip.endDate) : 1;

      var rawFin = window.LM_TripService.getTripFinancials
        ? window.LM_TripService.getTripFinancials(trip.id)
        : (window.LM_TripService.calculateFinancials ? window.LM_TripService.calculateFinancials(trip) : null);
      var fin = rawFin
        ? {
            budgetCap: rawFin.budgetCap || rawFin.totalPlannedCost || 0,
            spentTotal: rawFin.totalActualExpenses !== undefined ? rawFin.totalActualExpenses : (rawFin.spentTotal || 0),
            balance: rawFin.remainingBudget !== undefined ? rawFin.remainingBudget : (rawFin.balance || 0)
          }
        : { budgetCap: 0, spentTotal: 0, balance: 0 };

      var badgeText = status === 'active' 
        ? `🌴 ONGOING TRIP · Day ${currentDay} of ${totalDays}` 
        : `✈️ UPCOMING TRIP · Starts in ${daysUntil} ${daysUntil === 1 ? 'day' : 'days'}`;
      var badgeColor = status === 'active' ? 'var(--emerald)' : 'var(--teal)';

      var dailyBudget = totalDays > 0 && fin.budgetCap > 0 ? Math.round(fin.budgetCap / totalDays) : 0;

      // Credit card optimization tip if available
      var cardTip = '';
      var availCards = (window.LM_CreditCardsService && typeof window.LM_CreditCardsService.getAllCards === 'function')
        ? window.LM_CreditCardsService.getAllCards()
        : ((typeof state === 'object' && Array.isArray(state.credit_cards)) ? state.credit_cards : (state.creditCards || []));
      if (availCards.length > 0) {
        var travelCards = availCards.filter(function (c) {
          var name = (c.card_name || c.name || '').toLowerCase();
          var network = (c.network || c.bank_name || '').toLowerCase();
          return name.includes('travel') || name.includes('forex') || name.includes('miles') || name.includes('regalia') || name.includes('infinia') || name.includes('magnus') || name.includes('atlas') || network.includes('amex');
        });
        var recommendedCard = travelCards.length > 0 ? travelCards[0] : availCards[0];
        if (recommendedCard) {
          var recCardLabel = ((recommendedCard.bank_name ? recommendedCard.bank_name + ' ' : '') + (recommendedCard.card_name || recommendedCard.name || 'Card')).trim();
          cardTip = `<div class="dash-trip-card-tip">💳 Recommended Card: <strong>${recCardLabel}</strong> for ${trip.currency !== 'INR' ? 'lowest forex markup' : 'travel rewards'}</div>`;
        }
      }

      // Next itinerary activity for current or start day
      var nextPlanHtml = '';
      var targetDay = status === 'active' ? currentDay : 1;
      var targetPlans = (trip.plans || []).filter(function (p) { return Number(p.dayNumber || p.day || 1) === Number(targetDay); });
      if (targetPlans.length > 0) {
        var nextPlan = targetPlans[0];
        var mapsBtn = '';
        var directMapUrl = (window.LM_TripService.getMapsUrl && window.LM_TripService.getMapsUrl(nextPlan)) || nextPlan.mapUrl || nextPlan.mapsLink || '';
        if (directMapUrl) {
          mapsBtn = `<a href="${directMapUrl}" target="_blank" rel="noopener noreferrer" class="dash-trip-maps-link" title="Open in Google Maps">📍 Open Map</a>`;
        } else if (nextPlan.location || trip.destination) {
          var query = encodeURIComponent((nextPlan.location || trip.destination) + ' ' + (nextPlan.title || ''));
          mapsBtn = `<a href="https://www.google.com/maps/search/?api=1&query=${query}" target="_blank" rel="noopener noreferrer" class="dash-trip-maps-link" title="Search in Google Maps">📍 Map</a>`;
        }
        nextPlanHtml = `
          <div class="dash-trip-plan-highlight">
            <div style="font-size:11px; color:var(--text-3); text-transform:uppercase; letter-spacing:0.5px; font-weight:700;">
              ${status === 'active' ? "Today's Agenda" : "Day 1 Highlight"}
            </div>
            <div style="display:flex; justify-content:space-between; align-items:center; margin-top:3px; gap:8px;">
              <span style="font-size:13px; font-weight:600; color:var(--text); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                ${nextPlan.time ? '⏰ ' + nextPlan.time + ' · ' : ''}${nextPlan.title || 'Sightseeing'}
              </span>
              ${mapsBtn}
            </div>
          </div>
        `;
      }

      var activeStayHtml = '';
      if (window.LM_TripService.getAccommodationForDay) {
        var staysForDay = window.LM_TripService.getAccommodationForDay(trip.id, targetDay);
        if (staysForDay.length > 0) {
          var activeStay = staysForDay[0];
          var stayMap = window.LM_TripService.getMapsUrl ? window.LM_TripService.getMapsUrl({ mapUrl: activeStay.mapUrl, location: activeStay.address, title: activeStay.name, lat: activeStay.lat, lng: activeStay.lng }) : '';
          activeStayHtml = `
            <div class="dash-trip-plan-highlight" style="margin-top:6px;">
              <div style="font-size:11px; color:var(--text-3); text-transform:uppercase; letter-spacing:0.5px; font-weight:700;">
                🏨 Accommodation (${activeStay.checkInDate || ''} → ${activeStay.checkOutDate || ''})
              </div>
              <div style="display:flex; justify-content:space-between; align-items:center; margin-top:3px; gap:8px; flex-wrap:wrap;">
                <span style="font-size:13px; font-weight:600; color:var(--text);">
                  ${activeStay.name}${activeStay.phone ? ' · 📞 ' + activeStay.phone : ''}${activeStay.bookingRef ? ' · Ref: ' + activeStay.bookingRef : ''}
                </span>
                ${stayMap ? `<a href="${stayMap}" target="_blank" rel="noopener noreferrer" class="dash-trip-maps-link">📍 Hotel Map</a>` : ''}
              </div>
            </div>
          `;
        }
      }

      var html = `
        <div class="dash-active-trip-card">
          <div class="dash-active-trip-header">
            <div class="dash-trip-status-pill" style="color:${badgeColor};">
              <span class="live-radar-dot" style="background:${badgeColor}; box-shadow:0 0 8px ${badgeColor};"></span>
              <span>${badgeText}</span>
            </div>
            <div class="dash-trip-actions">
              <button type="button" class="dash-trip-btn-sec" onclick="if(window.LM_TripUI)LM_TripUI.openGeneralExpenseModal('${trip.id}')" title="Log Trip Expense">
                ⚡ + Expense
              </button>
              <button type="button" class="dash-trip-btn-primary" onclick="if(typeof showPage==='function')showPage('trips'); if(window.LM_TripUI)(window.LM_TripUI.openTrip ? LM_TripUI.openTrip('${trip.id}') : LM_TripUI.renderTripWorkspace('${trip.id}'));" title="Open Full Trip Workspace">
                Trip Hub →
              </button>
            </div>
          </div>

          <div class="dash-active-trip-body">
            <div class="dash-trip-main-info">
              <div class="dash-trip-name">${trip.name}</div>
              <div class="dash-trip-dest">📍 ${trip.destination || 'Unspecified'} · 🗓️ ${trip.startDate || ''} to ${trip.endDate || ''} · 💱 ${trip.currency || 'INR'}</div>
            </div>

            <div class="dash-trip-pacing-grid">
              <div class="dash-trip-pacing-stat">
                <span class="dash-trip-pacing-label">Spent / Budget</span>
                <span class="dash-trip-pacing-val font-bold">${_fmtINR(fin.spentTotal)} <span style="font-size:11px; font-weight:400; color:var(--text-3);">/ ${_fmtINR(fin.budgetCap)}</span></span>
              </div>
              <div class="dash-trip-pacing-stat">
                <span class="dash-trip-pacing-label">Remaining Safe Budget</span>
                <span class="dash-trip-pacing-val font-bold" style="color:${fin.balance >= 0 ? 'var(--emerald)' : 'var(--rose)'};">${_fmtINR(fin.balance)}</span>
              </div>
              ${dailyBudget > 0 ? `
              <div class="dash-trip-pacing-stat">
                <span class="dash-trip-pacing-label">Daily Target Pacing</span>
                <span class="dash-trip-pacing-val font-bold" style="color:var(--teal);">${_fmtINR(dailyBudget)}/day</span>
              </div>` : ''}
            </div>

            ${nextPlanHtml}
            ${activeStayHtml}
            ${cardTip}
          </div>
        </div>
      `;

      container.innerHTML = html;
      container.style.display = '';
    },

    // ─────────────────────────────────────────────────────────────
    // 📝 DAILY PULSE RECENT ACTIVITY FEED
    // ─────────────────────────────────────────────────────────────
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
        container.innerHTML = '<div style="text-align:center; padding:16px; color:var(--text-3); font-size:12px;">No transactions logged yet. Tap + Expense to get started!</div>';
        return;
      }

      var esc = function (s) {
        return typeof window !== 'undefined' && typeof window.escapeHtml === 'function'
          ? window.escapeHtml(s)
          : String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      };

      var html = recent.map(function (t) {
        var isIncome = t.type === 'in';
        var typeCls = isIncome ? 'income' : 'expense';
        var sign = isIncome ? '+' : '−';
        var note = esc(t.note || t.category || 'Transaction');

        var interlinkTag = '';
        if (t.interlink && t.interlink.sourceModule) {
          var modEsc = esc(t.interlink.sourceModule);
          interlinkTag = `<span class="tx-badge-interlink" style="font-size:9px; padding:1px 5px;" title="Linked to ${modEsc}">🔗 ${modEsc}</span>`;
        }

        return `
          <div class="tx-row" style="padding:8px 0; border-bottom:1px solid var(--border-subtle, rgba(255,255,255,0.04));">
            <div class="tx-left" style="display:flex; align-items:center; gap:8px; min-width:0;">
              <div class="tx-text" style="min-width:0;">
                <div class="tx-title font-bold" style="font-size:13px; color:var(--text);">${note}</div>
                <div class="tx-meta" style="font-size:11px; color:var(--text-2); display:flex; flex-wrap:wrap; gap:4px 6px; align-items:center;">
                  <span>${esc(t.category || 'General')}</span>
                  <span>·</span>
                  <span>${esc(t.account || 'Bank')}</span>
                  <span>·</span>
                  <span>${esc(t.date || '')}</span>
                  ${interlinkTag}
                </div>
              </div>
            </div>
            <div class="tx-right" style="text-align:right;">
              <div class="tx-amount ${typeCls} font-bold" style="font-size:13px; font-family:var(--font-m);">${sign}${_fmtINR(t.amount)}</div>
            </div>
          </div>
        `;
      }).join('');

      container.innerHTML = html;
    },

    // ─────────────────────────────────────────────────────────────
    // 🎯 INTERACTIVE DRILLDOWNS
    // ─────────────────────────────────────────────────────────────
    initInteractiveDrilldowns: function () {
      // Telemetry strip items navigate directly via semantic handlers in index.html
      // (Liquid Cash -> Transactions, Stocks -> Stocks, Assets -> Wealth, Liabilities -> Loans).
    },

    // ─────────────────────────────────────────────────────────────
    // 📱 MOBILE DASHBOARD DE-CONGESTION HELPERS
    // ─────────────────────────────────────────────────────────────
    activeMobileChartTab: 'cashflow',

    switchMobileChartTab: function (tab) {
      if (tab !== 'cashflow' && tab !== 'category') tab = 'cashflow';
      this.activeMobileChartTab = tab;
      try { localStorage.setItem('lm_mobile_chart_tab', tab); } catch (e) {}

      var btnCf = document.getElementById('tabChartCashflow');
      var btnCat = document.getElementById('tabChartCategory');
      var cardCf = document.getElementById('cardNetCashflowChart');
      var cardCat = document.getElementById('cardCategoryDoughnutChart');

      if (btnCf) btnCf.classList.toggle('active', tab === 'cashflow');
      if (btnCat) btnCat.classList.toggle('active', tab === 'category');

      if (typeof window !== 'undefined' && window.innerWidth <= 640) {
        if (cardCf) cardCf.style.display = (tab === 'cashflow') ? 'block' : 'none';
        if (cardCat) cardCat.style.display = (tab === 'category') ? 'block' : 'none';
        if (tab === 'cashflow' && typeof cashflowChart !== 'undefined' && cashflowChart && typeof cashflowChart.resize === 'function') {
          cashflowChart.resize();
        } else if (tab === 'category' && typeof doughnutChart !== 'undefined' && doughnutChart && typeof doughnutChart.resize === 'function') {
          doughnutChart.resize();
        }
      } else {
        if (cardCf) cardCf.style.display = '';
        if (cardCat) cardCat.style.display = '';
      }

      try {
        if (window.LM_Haptic) window.LM_Haptic.light();
      } catch (err) {}
    },

    toggleMobileDeepAnalytics: function () {
      var body = document.getElementById('dashAnalyticsCollapsibleBody');
      var chevron = document.getElementById('dashAnalyticsChevron');
      var header = document.getElementById('dashAnalyticsAccordionHeader');
      if (!body) return;

      var isCollapsed = body.classList.contains('collapsed');
      if (isCollapsed) {
        body.classList.remove('collapsed');
        if (chevron) chevron.textContent = '▲';
        if (header) {
          header.setAttribute('aria-expanded', 'true');
          header.classList.add('expanded');
        }
        try { localStorage.setItem('lm_dash_analytics_collapsed', 'false'); } catch (e) {}
      } else {
        body.classList.add('collapsed');
        if (chevron) chevron.textContent = '▼';
        if (header) {
          header.setAttribute('aria-expanded', 'false');
          header.classList.remove('expanded');
        }
        try { localStorage.setItem('lm_dash_analytics_collapsed', 'true'); } catch (e) {}
      }

      try {
        if (window.LM_Haptic) window.LM_Haptic.selection();
      } catch (err) {}
    },

    initMobileHelpers: function () {
      var savedTab = null;
      try { savedTab = localStorage.getItem('lm_mobile_chart_tab'); } catch (e) {}
      if (savedTab) this.activeMobileChartTab = savedTab;
      this.switchMobileChartTab(this.activeMobileChartTab);

      var body = document.getElementById('dashAnalyticsCollapsibleBody');
      var chevron = document.getElementById('dashAnalyticsChevron');
      var header = document.getElementById('dashAnalyticsAccordionHeader');
      if (body) {
        var isCollapsed = true;
        try {
          var savedCollapsed = localStorage.getItem('lm_dash_analytics_collapsed');
          if (savedCollapsed === 'false') isCollapsed = false;
        } catch (e) {}

        if (typeof window !== 'undefined' && window.innerWidth <= 640 && isCollapsed) {
          body.classList.add('collapsed');
          if (chevron) chevron.textContent = '▼';
          if (header) {
            header.setAttribute('aria-expanded', 'false');
            header.classList.remove('expanded');
          }
        } else {
          body.classList.remove('collapsed');
          if (chevron) chevron.textContent = '▲';
          if (header) {
            header.setAttribute('aria-expanded', 'true');
            header.classList.add('expanded');
          }
        }
      }
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('resize', function () {
      if (window.LM_DashboardUpgrade && typeof window.LM_DashboardUpgrade.switchMobileChartTab === 'function') {
        window.LM_DashboardUpgrade.switchMobileChartTab(window.LM_DashboardUpgrade.activeMobileChartTab);
      }
    });
  }

  window.LM_DashboardUpgrade = DashboardUpgrade;

})();
