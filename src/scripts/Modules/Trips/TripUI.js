/**
 * LedgerMate – TripUI.js
 * ──────────────────────────────────────────────────────────────────
 * User Interface & Controller for Enhanced Trip Planner:
 * - Executive Travel Dashboard & Trip Directory
 * - Full Trip Workspace with Day-by-Day Itineraries
 * - "Seen & Wishlist Places" Discovery Collector (Instagram / Maps / Blog spots)
 * - Granular Per-Plan Expense Tracking & Variance Math
 * - Central Bank & Credit Card Interlinking
 * - Minimum-Cash-Flow Group Split & Settlement
 *
 * Exposes: window.LM_TripUI
 * ──────────────────────────────────────────────────────────────────
 */

(function () {
  'use strict';

  function _fmtINR(num) {
    if (typeof fmtINR === 'function') return fmtINR(num);
    const n = Number(num) || 0;
    return '₹' + Math.round(n).toLocaleString('en-IN');
  }

  function _esc(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function _tpNotify(msg, type = 'error') {
    if (typeof showToast === 'function') showToast(msg, type);
    else if (typeof window !== 'undefined' && window.LM_Dialog?.alert) window.LM_Dialog.alert(msg);
    else if (typeof alert === 'function') alert(msg);
  }

  async function _tpConfirm(message, title = 'Confirm Action', danger = true) {
    try { if (typeof window !== 'undefined' && window.LM_Haptic?.warning && danger) window.LM_Haptic.warning(); } catch (_) {}
    if (typeof window !== 'undefined' && window.LM_Dialog && typeof window.LM_Dialog.confirm === 'function') {
      return Boolean(await window.LM_Dialog.confirm(message, { title, confirmText: danger ? 'Confirm' : 'Continue', danger }));
    }
    return typeof confirm === 'function' ? Boolean(confirm(message)) : true;
  }

  function _todayLocalISO() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function _nowTimeHHMM() {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function _formatDateTimeStamp(dateStr, timeStr, createdAtIso) {
    let dPart = dateStr || '';
    let tPart = timeStr || '';
    if ((!dPart || !tPart) && createdAtIso) {
      const d = new Date(createdAtIso);
      if (!isNaN(d.getTime())) {
        if (!dPart) dPart = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        if (!tPart) tPart = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      }
    }
    if (dPart && tPart) return `${dPart} · ${tPart}`;
    return dPart || tPart || '—';
  }

  function _getDefaultPayerId(trip, existingExp = null) {
    if (existingExp && existingExp.paidBy) return existingExp.paidBy;
    const persons = trip?.persons || [];
    const me = persons.find(p => p.isMainUser || p.id === 'p_me' || p.id === 'user_self');
    return me ? me.id : (persons[0]?.id || '');
  }

  const TripUI = {
    activeTripId: null,
    activeTab: 'itinerary', // 'itinerary' | 'stays' | 'wishlist' | 'packing' | 'analytics' | 'split'
    activeDayFilter: 'all', // 'all' | 1 | 2 | 3...
    activeCategoryFilter: 'all',
    searchQuery: '',
    splitLogFilter: 'all', // 'all' | 'general' | 'plan' | 'accommodation'
    wishlistFilter: 'all', // 'all' | 'idea' | 'scheduled'
    wishlistPriorityFilter: 'all', // 'all' | 'must_do' | 'recommended' | 'backup'
    wishlistCategoryFilter: 'all',
    wishlistSort: 'default', // 'default' | 'priority' | 'cost_asc' | 'cost_desc'
    wishlistSearch: '',

    init: function (containerId = 'tripPlannerApp') {
      const container = document.getElementById(containerId);
      if (!container) return;

      // Remember active trip
      const savedTripId = localStorage.getItem('lm_active_trip_id');
      if (savedTripId && window.LM_TripService?.getTrip(savedTripId)) {
        this.activeTripId = savedTripId;
        this.renderTripWorkspace(savedTripId, container);
      } else {
        this.activeTripId = null;
        this.renderDirectory(container);
      }
    },

    render: function (containerId) {
      return this.init(containerId);
    },

    renderSelectedTrip: function (tripId, container) {
      return this.renderTripWorkspace(tripId, container);
    },

    getContainer: function () {
      return document.getElementById('tripPlannerApp') || document.getElementById('page-trips');
    },

    // ─────────────────────────────────────────────────────────────
    // 1. TRIPS DIRECTORY VIEW
    // ─────────────────────────────────────────────────────────────
    renderDirectory: function (container) {
      if (!container) container = this.getContainer();
      if (!container) return;

      this.activeTripId = null;
      localStorage.removeItem('lm_active_trip_id');

      const trips = window.LM_TripService?.getTrips() || [];
      const totalTrips = trips.length;
      let totalBudget = 0;
      let totalActualSpent = 0;
      let totalPlanned = 0;

      trips.forEach(t => {
        const fin = window.LM_TripService.getTripFinancials(t.id);
        totalBudget += fin.budgetCap;
        totalActualSpent += fin.totalActualExpenses;
        totalPlanned += fin.totalPlannedCost;
      });

      // Filter trips
      let filtered = trips.slice();
      if (this.searchQuery) {
        const q = this.searchQuery.toLowerCase();
        filtered = filtered.filter(t =>
          (t.name || '').toLowerCase().includes(q) ||
          (t.destination || '').toLowerCase().includes(q) ||
          (t.persons || []).some(p => (p.name || '').toLowerCase().includes(q))
        );
      }

      if (this.activeCategoryFilter === 'active') {
        filtered = filtered.filter(t => t.status === 'ongoing' || t.status === 'booked');
      } else if (this.activeCategoryFilter === 'planning') {
        filtered = filtered.filter(t => t.status === 'planning' || t.status === 'wishlist');
      } else if (this.activeCategoryFilter === 'completed') {
        filtered = filtered.filter(t => t.completed || t.status === 'completed');
      }

      if (window._currentActivePage === 'trips' && typeof window.LM_setMobileTopbarContext === 'function') {
        window.LM_setMobileTopbarContext({
          expectedPage: 'trips',
          title: 'Trips & Splits',
          sub: totalTrips > 0 ? totalTrips + (totalTrips === 1 ? ' trip' : ' trips') : '',
          subpage: true
        });
      }

      window.LM_resetScrollToTop?.();
      container.innerHTML = `
        <div class="tp-page-container fade-up fade-up-1">
          <!-- HERO OVERVIEW BANNER -->
          <div class="tp-hero-banner">
            <div class="tp-hero-top">
              <div class="tp-hero-title-wrap lm-dup-page-title">
                <div class="tp-hero-icon">✈️</div>
                <div>
                  <h1 class="tp-hero-title">Trip <em>Planner</em> &amp; Financials</h1>
                  <p class="tp-hero-subtitle">Plan destinations, collect discovered spots, and track expenses against every plan.</p>
                </div>
              </div>
              <div style="display:flex; gap:8px; flex-wrap:wrap;">
                <button class="tp-btn-secondary" onclick="window.showPage?.('bill-splitter')" title="Quick group bill split &amp; UPI settle">
                  <span>👥</span> Bill Splitter
                </button>
                <button class="tp-btn-secondary" onclick="window.LM_TripUI.openImportTripModal()" title="Import portable .lm_trip package">
                  <span>📥</span> Import Trip
                </button>
                <button class="tp-btn-primary" onclick="window.LM_TripUI.openAddTripModal()">
                  <span>＋</span> Add New Trip
                </button>
              </div>
            </div>

            <!-- MACRO KPIS -->
            <div class="tp-kpi-grid">
              <div class="tp-kpi-card">
                <span class="tp-kpi-label">Total Trips</span>
                <span class="tp-kpi-value">${totalTrips}</span>
                <span class="tp-kpi-sub">${trips.filter(t => !t.completed).length} Upcoming / Active</span>
              </div>
              <div class="tp-kpi-card">
                <span class="tp-kpi-label">Total Budget</span>
                <span class="tp-kpi-value" style="color:var(--teal);">${_fmtINR(totalBudget)}</span>
                <span class="tp-kpi-sub">Target across trips</span>
              </div>
              <div class="tp-kpi-card">
                <span class="tp-kpi-label">Total Spent</span>
                <span class="tp-kpi-value" style="color:var(--emerald);">${_fmtINR(totalActualSpent)}</span>
                <span class="tp-kpi-sub">${totalBudget > 0 ? Math.round((totalActualSpent / totalBudget) * 100) : 0}% of budget used</span>
              </div>
              <div class="tp-kpi-card">
                <span class="tp-kpi-label">Planned Cost</span>
                <span class="tp-kpi-value" style="color:var(--gold);">${_fmtINR(totalPlanned)}</span>
                <span class="tp-kpi-sub">Estimated in plans</span>
              </div>
            </div>
          </div>

          <!-- CONTROLS: FILTER CHIPS & SEARCH -->
          <div class="tp-controls-bar">
            <div class="tp-filter-chips">
              <button class="tp-filter-chip ${this.activeCategoryFilter === 'all' ? 'active' : ''}" onclick="window.LM_TripUI.setFilter('all')">All Trips (${totalTrips})</button>
              <button class="tp-filter-chip ${this.activeCategoryFilter === 'active' ? 'active' : ''}" onclick="window.LM_TripUI.setFilter('active')">Active &amp; Booked</button>
              <button class="tp-filter-chip ${this.activeCategoryFilter === 'planning' ? 'active' : ''}" onclick="window.LM_TripUI.setFilter('planning')">Planning / Wishlist</button>
              <button class="tp-filter-chip ${this.activeCategoryFilter === 'completed' ? 'active' : ''}" onclick="window.LM_TripUI.setFilter('completed')">Completed</button>
            </div>
            <input type="text" class="tp-search-input" placeholder="🔍 Search trips or places..." value="${_esc(this.searchQuery)}" oninput="window.LM_TripUI.handleSearch(this.value)" />
          </div>

          <!-- TRIPS DIRECTORY GRID -->
          ${filtered.length === 0 ? `
            <div style="text-align:center; padding:48px 16px; background:var(--surface-card); border:1px dashed var(--border); border-radius:16px;">
              <div style="font-size:36px; margin-bottom:12px;">🗺️</div>
              <h3 style="font-size:16px; font-weight:700; color:var(--text); margin-bottom:6px;">No trips found</h3>
              <p style="font-size:13px; color:var(--text-3); max-width:360px; margin:0 auto 16px;">Ready to explore somewhere new? Create your first trip to start collecting spots and planning expenses.</p>
              <button class="tp-btn-primary" onclick="window.LM_TripUI.openAddTripModal()">+ Plan a Trip</button>
            </div>
          ` : `
            <div class="tp-trips-grid">
              ${filtered.map(t => this._renderTripCard(t)).join('')}
            </div>
          `}
        </div>
      `;
    },

    _renderTripCard: function (trip) {
      const fin = window.LM_TripService.getTripFinancials(trip.id);
      const days = window.LM_TripService.calculateTripDays(trip.startDate, trip.endDate);
      const targetBudget = fin.budgetCap > 0 ? fin.budgetCap : fin.totalPlannedCost;
      const pct = targetBudget > 0 ? Math.min(100, Math.round((fin.totalActualExpenses / targetBudget) * 100)) : 0;
      const barColor = pct >= 100 ? 'var(--rose)' : pct >= 80 ? 'var(--gold)' : 'var(--teal)';

      let statusCls = 'tp-status-planning';
      let statusLabel = 'Planning';
      if (trip.status === 'booked') { statusCls = 'tp-status-booked'; statusLabel = 'Booked'; }
      else if (trip.status === 'ongoing') { statusCls = 'tp-status-ongoing'; statusLabel = 'Ongoing'; }
      else if (trip.status === 'completed' || trip.completed) { statusCls = 'tp-status-completed'; statusLabel = 'Completed'; }
      else if (trip.status === 'wishlist') { statusCls = 'tp-status-wishlist'; statusLabel = 'Wishlist'; }

      const modeIcons = { car: '🚗', bike: '🏍️', flight: '✈️', train: '🚆', bus: '🚌', mixed: '🗺️' };
      const modeIcon = modeIcons[trip.travelMode] || '✈️';

      return `
        <div class="tp-trip-card" onclick="window.LM_TripUI.openTrip('${trip.id}')">
          <div class="tp-trip-card-top">
            <div class="tp-trip-card-identity">
              <div class="tp-trip-card-emoji">${trip.coverEmoji || '🏖️'}</div>
              <div class="tp-trip-card-info">
                <div class="tp-trip-card-name">${_esc(trip.name)}</div>
                <div class="tp-trip-card-dest">📍 ${_esc(trip.destination || 'Unspecified')}</div>
              </div>
            </div>
            <span class="tp-status-pill ${statusCls}">${statusLabel}</span>
          </div>

          <div class="tp-trip-card-meta">
            <span class="tp-trip-meta-item">📅 ${trip.startDate || '?'} → ${trip.endDate || '?'}</span>
            <span>·</span>
            <span class="tp-trip-meta-item">⏱️ ${days} Days</span>
            <span>·</span>
            <span class="tp-trip-meta-item">${modeIcon} ${_esc(trip.travelMode || 'Trip')}</span>
            <span>·</span>
            <span class="tp-trip-meta-item">👥 ${(trip.persons || []).length} Traveler(s)</span>
          </div>

          <div class="tp-budget-progress-wrap">
            <div class="tp-budget-labels">
              <span style="color:var(--text-3);">Spent: <strong style="color:var(--text);">${_fmtINR(fin.totalActualExpenses)}</strong></span>
              <span style="color:var(--text-3);">Budget: <strong style="color:var(--teal);">${_fmtINR(targetBudget)}</strong></span>
            </div>
            <div class="tp-progress-bar-bg">
              <div class="tp-progress-bar-fill" style="width:${pct}%; background:${barColor};"></div>
            </div>
          </div>
        </div>
      `;
    },

    setFilter: function (filter) {
      this.activeCategoryFilter = filter;
      this.renderDirectory();
    },

    handleSearch: function (q) {
      this.searchQuery = (q || '').trim();
      var self = this;
      clearTimeout(self._searchTimer);
      self._searchTimer = setTimeout(function () {
        var activeEl = document.activeElement;
        var wasSearch = !!(activeEl && activeEl.classList && activeEl.classList.contains('tp-search-input'));
        var s = wasSearch ? activeEl.selectionStart : null;
        var e = wasSearch ? activeEl.selectionEnd : null;
        self.renderDirectory();
        if (wasSearch) {
          var nextInp = document.querySelector('.tp-search-input');
          if (nextInp) {
            nextInp.focus();
            try { if (s !== null) nextInp.setSelectionRange(s, e); } catch (_) {}
          }
        }
      }, 150);
    },

    // ─────────────────────────────────────────────────────────────
    // 2. SELECTED TRIP WORKSPACE
    // ─────────────────────────────────────────────────────────────
    openTrip: function (tripId) {
      this.activeTripId = tripId;
      localStorage.setItem('lm_active_trip_id', tripId);
      this.renderTripWorkspace(tripId);
    },

    renderTripWorkspace: function (tripId, container) {
      if (!container) container = this.getContainer();
      if (!container) return;

      const trip = window.LM_TripService.getTrip(tripId);
      if (!trip) {
        this.renderDirectory(container);
        return;
      }

      const fin = window.LM_TripService.getTripFinancials(tripId);
      const days = window.LM_TripService.calculateTripDays(trip.startDate, trip.endDate);
      const targetBudget = fin.budgetCap > 0 ? fin.budgetCap : fin.totalPlannedCost;
      const pct = targetBudget > 0 ? Math.min(100, Math.round((fin.totalActualExpenses / targetBudget) * 100)) : 0;
      const barColor = pct >= 100 ? 'var(--rose)' : pct >= 80 ? 'var(--gold)' : 'var(--emerald)';
      const pendingSettlementCount = (window.LM_TripService.calculateSettlements(tripId) || []).filter(s => s.status !== 'settled').length;
      const allExpensesCount = (window.LM_TripService._collectTripExpenses(trip) || []).length;
      const isFreshTrip = (trip.plans || []).length === 0 && (trip.accommodations || []).length === 0 && allExpensesCount === 0;
      let guideDismissed = false;
      try { guideDismissed = localStorage.getItem('lm_trip_guide_dismissed_' + trip.id) === '1'; } catch (_) {}

      if (window._currentActivePage === 'trips' && typeof window.LM_setMobileTopbarContext === 'function') {
        window.LM_setMobileTopbarContext({
          expectedPage: 'trips',
          title: trip.name || 'Trip Details',
          sub: (trip.destination ? trip.destination + ' · ' : '') + days + 'd',
          subpage: true
        });
      }

      window.LM_resetScrollToTop?.();
      container.innerHTML = `
        <div class="tp-page-container fade-up fade-up-1">
          <!-- WORKSPACE HEADER -->
          <div class="tp-workspace-header">
            <div class="tp-workspace-top">
              <button class="tp-back-btn lm-desktop-only-back" onclick="window.LM_TripUI.renderDirectory()">
                <span>←</span> All Trips
              </button>
              <div class="tp-workspace-actions">
                <button class="tp-btn-primary tp-action-compact" onclick="window.LM_TripUI.openGeneralExpenseModal('${trip.id}')" title="Add a trip or split expense">
                  <span>＋</span> Expense
                </button>
                <button class="tp-btn-secondary tp-action-compact" onclick="window.LM_TripUI.shareTrip('${trip.id}')" title="Share via WhatsApp or Text">
                  💬 Share
                </button>
                <button class="tp-btn-secondary tp-action-compact" onclick="window.LM_TripUI.printTripItinerary('${trip.id}')" title="Download or Print PDF Statement">
                  📄 PDF
                </button>
                <div class="tp-more-menu-wrap">
                  <button type="button" class="tp-btn-secondary tp-action-compact" id="tp_more_menu_btn" onclick="window.LM_TripUI._toggleWorkspaceMenu(event)" title="More trip actions">
                    ⋯ More
                  </button>
                  <div class="tp-more-dropdown" id="tp_more_dropdown">
                    <button type="button" onclick="window.LM_TripUI._closeWorkspaceMenu(); window.LM_TripUI.openAddTripModal('${trip.id}')">✏️ Edit Trip Details</button>
                    <button type="button" onclick="window.LM_TripUI._closeWorkspaceMenu(); window.LM_TripUI.openRouteMapModal('${trip.id}')">🗺️ Route Map</button>
                    <button type="button" onclick="window.LM_TripUI._closeWorkspaceMenu(); window.LM_TripUI.startVoiceLog('${trip.id}')">🎙️ Voice Expense</button>
                    <button type="button" onclick="window.LM_TripUI._closeWorkspaceMenu(); window.LM_TripUI.downloadICalendar('${trip.id}')">📅 Sync Calendar (.ics)</button>
                    <button type="button" onclick="window.LM_TripUI._closeWorkspaceMenu(); window.LM_TripUI.exportTripModal('${trip.id}')">📦 Export / Backup</button>
                    <button type="button" onclick="window.LM_TripUI._closeWorkspaceMenu(); window.LM_TripUI.cloneTripModal('${trip.id}')">📑 Clone Trip</button>
                    <div class="tp-more-divider"></div>
                    <button type="button" style="color:var(--rose);" onclick="window.LM_TripUI._closeWorkspaceMenu(); window.LM_TripUI.deleteTrip('${trip.id}')">🗑️ Delete Trip</button>
                  </div>
                </div>
              </div>
            </div>

            <div class="tp-workspace-identity">
              <div class="tp-hero-icon tp-workspace-emoji">${trip.coverEmoji || '🏖️'}</div>
              <div style="flex:1; min-width:200px;">
                <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                  <h1 class="tp-hero-title lm-dup-page-title" style="font-size:clamp(18px, 3vw, 22px); margin:0;">${_esc(trip.name)}</h1>
                  <span class="tp-status-pill tp-status-${trip.status || 'planning'}">${_esc(trip.status || 'planning')}</span>
                  ${trip.currency && trip.currency !== 'INR' ? `<span class="tp-currency-pill" style="background:rgba(0,240,255,0.12); color:var(--teal); font-size:11px; padding:2px 8px; border-radius:12px; font-weight:600; display:inline-flex; align-items:center; gap:4px;">💱 ${trip.currency} (1 = ₹${trip.exchangeRate || 1}) <button type="button" onclick="window.LM_TripUI.refreshLiveFX('${trip.id}')" style="background:none; border:none; color:var(--teal); cursor:pointer; padding:0 2px; font-size:11px;" title="Refresh live market FX rate">🔄</button></span>` : ''}
                </div>
                <div class="tp-trip-card-meta" style="margin-top:4px; margin-bottom:0;">
                  <span>📍 ${_esc(trip.destination || 'Unspecified')}</span>
                  <span>·</span>
                  <span>📅 ${trip.startDate || '?'} → ${trip.endDate || '?'} (${days} Days)</span>
                  <span>·</span>
                  <span>👥 ${(trip.persons || []).map(p => _esc(p.name)).join(', ')}</span>
                  ${trip.vehicleId ? `<span>·</span><span>🚗 Vehicle</span>` : ''}
                </div>
              </div>
            </div>

            <!-- FINANCIAL PROGRESS BAR & ROLLUP -->
            <div class="tp-kpi-grid tp-workspace-kpis">
              <div class="tp-kpi-card">
                <span class="tp-kpi-label">Budget</span>
                <span class="tp-kpi-value" style="color:var(--teal);">${_fmtINR(targetBudget)}</span>
              </div>
              <div class="tp-kpi-card">
                <span class="tp-kpi-label">Planned</span>
                <span class="tp-kpi-value" style="color:var(--gold);">${_fmtINR(fin.totalPlannedCost)}</span>
              </div>
              <div class="tp-kpi-card">
                <span class="tp-kpi-label">Spent</span>
                <span class="tp-kpi-value" style="color:var(--emerald);">${_fmtINR(fin.totalActualExpenses)}</span>
              </div>
              <div class="tp-kpi-card">
                <span class="tp-kpi-label">Budget Left</span>
                <span class="tp-kpi-value" style="color:${fin.remainingBudget < 0 ? 'var(--rose)' : 'var(--text)'};">
                  ${_fmtINR(fin.remainingBudget)}
                </span>
              </div>
            </div>

            <div class="tp-progress-bar-bg" style="height:7px;">
              <div class="tp-progress-bar-fill" style="width:${pct}%; background:${barColor};"></div>
            </div>
          </div>

          ${(isFreshTrip && !guideDismissed) ? `
            <div class="tp-quick-guide-card" id="tp_quick_guide_${trip.id}">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:8px;">
                <strong style="font-size:13px; color:var(--text);">👋 Quick Start — 3 Easy Steps</strong>
                <button type="button" class="tp-icon-btn" style="width:24px; height:24px;" title="Dismiss guide" onclick="window.LM_TripUI._dismissQuickGuide('${trip.id}')">×</button>
              </div>
              <div class="tp-quick-guide-steps">
                <button type="button" class="tp-quick-step-btn" onclick="window.LM_TripUI.openAddFriendModal('${trip.id}')">
                  <span class="tp-quick-step-num">1</span>
                  <span><strong>Add Friends</strong><small>For easy bill splitting</small></span>
                </button>
                <button type="button" class="tp-quick-step-btn" onclick="window.LM_TripUI.openAddPlanModal('${trip.id}', null, 1)">
                  <span class="tp-quick-step-num">2</span>
                  <span><strong>Add Plans / Stays</strong><small>Build your day schedule</small></span>
                </button>
                <button type="button" class="tp-quick-step-btn" onclick="window.LM_TripUI.openGeneralExpenseModal('${trip.id}')">
                  <span class="tp-quick-step-num">3</span>
                  <span><strong>Log &amp; Split Bills</strong><small>Auto-calculates who owes</small></span>
                </button>
              </div>
            </div>
          ` : ''}

          <!-- SUB-TABS NAVIGATION -->
          <div class="tp-tabs-nav">
            <button class="tp-tab-btn ${this.activeTab === 'itinerary' ? 'active' : ''}" onclick="window.LM_TripUI.switchTab('itinerary')">
              ${window.LM_Icons?.badge ? window.LM_Icons.badge('map', { size: 13, badgeClass: 'lm-ico-sm tp-tab-ico' }) : '<span>🗺️</span>'} Plans
              <span class="tp-tab-badge">${(trip.plans || []).length}</span>
            </button>
            <button class="tp-tab-btn ${this.activeTab === 'stays' ? 'active' : ''}" onclick="window.LM_TripUI.switchTab('stays')">
              ${window.LM_Icons?.badge ? window.LM_Icons.badge('hotel', { size: 13, badgeClass: 'lm-ico-sm tp-tab-ico' }) : '<span>🏨</span>'} Stays
              <span class="tp-tab-badge">${(trip.accommodations || []).length}</span>
            </button>
            <button class="tp-tab-btn ${this.activeTab === 'wishlist' ? 'active' : ''}" onclick="window.LM_TripUI.switchTab('wishlist')">
              ${window.LM_Icons?.badge ? window.LM_Icons.badge('lightbulb', { size: 13, badgeClass: 'lm-ico-sm tp-tab-ico' }) : '<span>💡</span>'} Places
              <span class="tp-tab-badge">${(trip.wishlist || []).length}</span>
            </button>
            <button class="tp-tab-btn ${this.activeTab === 'packing' ? 'active' : ''}" onclick="window.LM_TripUI.switchTab('packing')">
              ${window.LM_Icons?.badge ? window.LM_Icons.badge('luggage', { size: 13, badgeClass: 'lm-ico-sm tp-tab-ico' }) : '<span>🎒</span>'} Packing &amp; Docs
              <span class="tp-tab-badge">${fin.packingStats?.packed || 0}/${fin.packingStats?.total || 0}</span>
            </button>
            <button class="tp-tab-btn ${this.activeTab === 'analytics' ? 'active' : ''}" onclick="window.LM_TripUI.switchTab('analytics')">
              ${window.LM_Icons?.badge ? window.LM_Icons.badge('analytics', { size: 13, badgeClass: 'lm-ico-sm tp-tab-ico' }) : '<span>📊</span>'} Charts
            </button>
            <button class="tp-tab-btn ${this.activeTab === 'split' ? 'active' : ''}" onclick="window.LM_TripUI.switchTab('split')">
              ${window.LM_Icons?.badge ? window.LM_Icons.badge('users', { size: 13, badgeClass: 'lm-ico-sm tp-tab-ico' }) : '<span>👥</span>'} Split
              ${pendingSettlementCount > 0 ? `<span class="tp-tab-badge">${pendingSettlementCount} due</span>` : ''}
            </button>
          </div>

          <!-- TAB CONTENT CONTAINER -->
          <div id="tp_tab_content"></div>
        </div>
      `;

      this.renderTabContent(trip);
    },

    _toggleWorkspaceMenu: function (evt) {
      if (evt) evt.stopPropagation();
      const menu = document.getElementById('tp_more_dropdown');
      if (!menu) return;
      const isOpen = menu.classList.contains('open');
      this._closeWorkspaceMenu();
      if (!isOpen) {
        menu.classList.add('open');
        setTimeout(() => {
          document.addEventListener('click', this._onDocClickCloseMenu, { once: true });
        }, 0);
      }
    },

    _onDocClickCloseMenu: function () {
      window.LM_TripUI._closeWorkspaceMenu();
    },

    _closeWorkspaceMenu: function () {
      const menu = document.getElementById('tp_more_dropdown');
      if (menu) menu.classList.remove('open');
    },

    _dismissQuickGuide: function (tripId) {
      try { localStorage.setItem('lm_trip_guide_dismissed_' + tripId, '1'); } catch (_) {}
      document.getElementById('tp_quick_guide_' + tripId)?.remove();
    },

    _movePlanStep: async function (tripId, planId, direction) {
      if (!window.LM_TripService?.movePlanOrder) return;
      const moved = await window.LM_TripService.movePlanOrder(tripId, planId, direction);
      if (moved) this.renderTripWorkspace(tripId);
    },

    switchTab: function (tab) {
      this.activeTab = tab;
      const trip = window.LM_TripService.getTrip(this.activeTripId);
      if (trip) {
        document.querySelectorAll('.tp-tab-btn').forEach(b => b.classList.remove('active'));
        this.renderTripWorkspace(this.activeTripId);
      }
    },

    renderTabContent: function (trip) {
      const container = document.getElementById('tp_tab_content');
      if (!container) return;

      if (this.activeTab === 'itinerary') {
        this.renderItineraryTab(trip, container);
      } else if (this.activeTab === 'stays') {
        this.renderStaysTab(trip, container);
      } else if (this.activeTab === 'wishlist') {
        this.renderWishlistTab(trip, container);
      } else if (this.activeTab === 'packing') {
        this.renderPackingAndDocsTab(trip, container);
      } else if (this.activeTab === 'analytics') {
        this.renderAnalyticsTab(trip, container);
      } else if (this.activeTab === 'split') {
        this.renderSplitTab(trip, container);
      }
    },

    // ─────────────────────────────────────────────────────────────
    // 3. TAB 1: ITINERARY & DAY-BY-DAY PLANS
    // ─────────────────────────────────────────────────────────────
    renderItineraryTab: function (trip, container) {
      const plans = Array.isArray(trip.plans) ? trip.plans : [];
      const days = window.LM_TripService.calculateTripDays(trip.startDate, trip.endDate);
      this.itineraryFilter = this.itineraryFilter || 'all'; // 'all' | 'pending' | 'visited'
      const itinStats = window.LM_TripService.getItineraryStats(trip.id);

      // Collect all days present
      const dayNumbers = [];
      for (let i = 1; i <= days; i++) dayNumbers.push(i);

      let filteredPlans = plans;
      if (this.activeDayFilter !== 'all') {
        filteredPlans = filteredPlans.filter(p => p.dayNumber === Number(this.activeDayFilter));
      }
      if (this.itineraryFilter === 'pending') {
        filteredPlans = filteredPlans.filter(p => (p.status || 'planned') !== 'completed');
      } else if (this.itineraryFilter === 'visited') {
        filteredPlans = filteredPlans.filter(p => p.status === 'completed');
      }

      // Group plans by Day
      const plansByDay = {};
      dayNumbers.forEach(d => plansByDay[d] = []);
      filteredPlans.forEach(p => {
        const d = p.dayNumber || 1;
        if (!plansByDay[d]) plansByDay[d] = [];
        plansByDay[d].push(p);
      });

      const catIcons = {
        Stay: '🏨', Food: '🍽️', Activity: '🪂', Sightseeing: '🏛️',
        Transit: '🚗', Shopping: '🛍️', Other: '📌'
      };

      container.innerHTML = `
        <div class="tp-itinerary-header">
          <!-- Day Filter Selector Strip -->
          <div class="tp-day-selector-strip">
            <button class="tp-day-pill ${this.activeDayFilter === 'all' ? 'active' : ''}" onclick="window.LM_TripUI.setDayFilter('all')">
              All Days (${plans.length})
            </button>
            ${dayNumbers.map(d => `
              <button class="tp-day-pill ${this.activeDayFilter === d ? 'active' : ''}" onclick="window.LM_TripUI.setDayFilter(${d})">
                Day ${d} (${(plans.filter(p => p.dayNumber === d)).length})
              </button>
            `).join('')}
          </div>

          <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
            <button class="tp-btn-secondary" style="color:var(--teal);" onclick="window.LM_TripUI.openRouteMapModal('${trip.id}')" title="View route map for all stops">
              🗺️ Route Map
            </button>
            <button class="tp-btn-primary" onclick="window.LM_TripUI.openAddPlanModal('${trip.id}', null, ${this.activeDayFilter === 'all' ? 1 : this.activeDayFilter})">
              <span>＋</span> Add Plan
            </button>
          </div>
        </div>

        <!-- Itinerary View Status Filter Strip -->
        <div class="tp-itinerary-filter-bar">
          <div class="tp-filter-pills-group">
            <button class="tp-filter-pill ${this.itineraryFilter === 'all' ? 'active' : ''}" onclick="window.LM_TripUI.setItineraryFilter('all')">
              All Spots (${itinStats.total})
            </button>
            <button class="tp-filter-pill ${this.itineraryFilter === 'pending' ? 'active' : ''}" onclick="window.LM_TripUI.setItineraryFilter('pending')" title="Show only pending spots to visit">
              ⏳ Pending Only (${itinStats.pending})
            </button>
            <button class="tp-filter-pill ${this.itineraryFilter === 'visited' ? 'active' : ''}" onclick="window.LM_TripUI.setItineraryFilter('visited')" title="Show completed spots">
              ✅ Visited (${itinStats.visited})
            </button>
          </div>
          <div class="tp-itinerary-progress-pill" title="${itinStats.visited} of ${itinStats.total} spots visited (${itinStats.percent}%)">
            <div class="tp-progress-bar-inline"><div style="width:${itinStats.percent}%;"></div></div>
            <span>${itinStats.percent}% Visited (${itinStats.visited}/${itinStats.total})</span>
          </div>
        </div>

        ${plans.length === 0 ? `
          ${(Array.isArray(trip.accommodations) && trip.accommodations.length > 0) ? `
            <div style="margin-bottom:12px;">
              ${trip.accommodations.filter(a => a.status !== 'cancelled').map(st => {
                const stMap = window.LM_TripService.getMapsUrl({ mapUrl: st.mapUrl, location: st.address, title: st.name, lat: st.lat, lng: st.lng });
                return `
                  <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; background:rgba(56,189,248,0.08); border:1px solid rgba(56,189,248,0.25); border-radius:8px; padding:8px 12px; margin-bottom:6px; font-size:12px;">
                    <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                      <span style="font-weight:700; color:var(--teal);">🏨 Stay: ${_esc(st.name)}</span>
                      <span style="color:var(--text-3);">📅 ${_esc(st.checkInDate || '?')} → ${_esc(st.checkOutDate || '?')} (In ${_esc(st.checkInTime || '14:00')} · Out ${_esc(st.checkOutTime || '11:00')})</span>
                      ${st.phone ? `<a href="tel:${_esc(st.phone)}" style="color:var(--text-2); text-decoration:none;">📞 ${_esc(st.phone)}</a>` : ''}
                    </div>
                    <div style="display:flex; gap:6px; align-items:center;">
                      ${stMap ? `<a href="${_esc(stMap)}" target="_blank" rel="noopener noreferrer" onclick="window.LM_TripUI.openMapsUrl(this.href); return false;" style="color:var(--teal); font-weight:600; text-decoration:none;">📍 Maps ↗</a>` : ''}
                      <button type="button" class="tp-btn-secondary" style="font-size:11px; padding:2px 8px;" onclick="window.LM_TripUI.switchTab('stays')">Manage Stays</button>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          ` : ''}
          <div style="text-align:center; padding:48px 16px; background:var(--surface-card); border:1px dashed var(--border); border-radius:16px;">
            <div style="font-size:36px; margin-bottom:12px;">🗺️</div>
            <h3 style="font-size:16px; font-weight:700; color:var(--text); margin-bottom:6px;">No itinerary plans yet</h3>
            <p style="font-size:13px; color:var(--text-3); max-width:380px; margin:0 auto 16px;">
              Add activities, resort stays, dining spots, or promote ideas from your Seen &amp; Wishlist tab!
            </p>
            <div style="display:flex; justify-content:center; gap:8px;">
              <button class="tp-btn-primary" onclick="window.LM_TripUI.openAddPlanModal('${trip.id}', null, 1)">+ Add First Plan</button>
              <button class="tp-btn-secondary" onclick="window.LM_TripUI.switchTab('wishlist')">💡 View Seen Places</button>
            </div>
          </div>
        ` : `
          <div>
            ${dayNumbers.filter(d => this.activeDayFilter === 'all' || this.activeDayFilter === d).map(d => {
              const dayPlans = plansByDay[d] || [];
              if (this.activeDayFilter === 'all' && dayPlans.length === 0 && this.itineraryFilter === 'all') return '';

              // Calculate Day's planned vs actual
              const dayPlanned = dayPlans.reduce((s, p) => s + (p.estimatedCost || 0), 0);
              const dayActual = dayPlans.reduce((s, p) => s + (p.expenses || []).reduce((es, e) => es + e.amount, 0), 0);
              const dayStats = itinStats.byDay[d] || { total: 0, visited: 0, pending: 0 };
              const dayProgressStr = dayStats.total > 0 ? ` · <span style="color:var(--emerald); font-weight:600;">${dayStats.visited}/${dayStats.total} visited</span>` : '';
              const dayRouteUrl = window.LM_TripService.buildMultiStopRouteUrl(dayPlans);
              const routeBtn = (dayPlans.length > 1 && dayRouteUrl)
                ? `<a href="${dayRouteUrl}" target="_blank" rel="noopener noreferrer" onclick="window.LM_TripUI.openMapsUrl(this.href); return false;" class="tp-route-link" style="color:var(--teal); font-size:11px; text-decoration:none; display:inline-flex; align-items:center; gap:3px; background:rgba(0,240,255,0.08); padding:2px 8px; border-radius:12px;" title="Open cross-platform directions in Google Maps">🗺️ Day Route (${dayPlans.length} stops) ↗</a>`
                : '';

              const dayDateStr = window.LM_TripService.computeDayDate
                ? (window.LM_TripService.computeDayDate(trip.startDate || new Date().toISOString().split('T')[0], d))
                : '';

              const dayConflicts = window.LM_TripService.detectDayScheduleConflicts
                ? window.LM_TripService.detectDayScheduleConflicts(trip.id, d)
                : [];
              const conflictPlanIds = new Set();
              dayConflicts.forEach(c => {
                conflictPlanIds.add(String(c.planAId));
                conflictPlanIds.add(String(c.planBId));
              });

              let weatherChip = '';
              const destKey = (trip.destination || '').trim().toLowerCase();
              const wMap = destKey ? window.LM_TripService?._weatherCache?.[destKey]?.data : null;
              const dayW = wMap ? wMap[dayDateStr] : null;
              if (dayW) {
                weatherChip = `<span class="tp-weather-chip" title="Forecast for ${dayDateStr}: ${dayW.desc}">${dayW.emoji} ${dayW.tempMax}° / ${dayW.tempMin}°C · 💧 ${dayW.rainProb}%</span>`;
                if (dayW.rainProb >= 50) {
                  weatherChip += ` <span class="tp-weather-alert-chip" title="Rain probability is ${dayW.rainProb}%">🌧️ Rain Alert (${dayW.rainProb}%)</span>`;
                }
              }

              return `
                <div class="tp-day-group">
                  <div class="tp-day-title-strip">
                    <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                      <div class="tp-day-title-text">📅 DAY ${d}${dayDateStr ? ` <span style="font-weight:500; opacity:0.75; font-size:11.5px;">· ${dayDateStr}</span>` : ''}</div>
                      ${weatherChip}
                      ${routeBtn}
                      ${dayPlans.length > 1 ? `
                        <button type="button" class="tp-btn-secondary tp-btn-auto-align" onclick="window.LM_TripUI.openRouteOptimizerModal('${trip.id}', ${d})" title="Reorder stops by nearest distance">
                          ⚡ Optimize Order
                        </button>
                      ` : ''}
                    </div>
                    <div class="tp-day-title-meta">
                      Est: ${_fmtINR(dayPlanned)} · Spent: ${_fmtINR(dayActual)}${dayProgressStr}
                    </div>
                  </div>
                  ${dayConflicts.length > 0 ? `
                    <div style="background:rgba(245,158,11,0.1); border:1px solid rgba(245,158,11,0.3); border-radius:8px; padding:8px 12px; margin-bottom:8px; font-size:12px; color:var(--amber, #f59e0b);">
                      <strong>⚠️ Schedule Timing Alert (${dayConflicts.length}):</strong>
                      ${dayConflicts.map(c => `<div style="margin-top:2px;">• ${_esc(c.message)}</div>`).join('')}
                    </div>
                  ` : ''}
                  ${(() => {
                    const dayStays = window.LM_TripService.getAccommodationForDay ? window.LM_TripService.getAccommodationForDay(trip.id, d) : [];
                    if (!dayStays.length) return '';
                    return dayStays.map(st => {
                      const stMap = window.LM_TripService.getMapsUrl({ mapUrl: st.mapUrl, location: st.address, title: st.name, lat: st.lat, lng: st.lng });
                      const isCheckIn = dayDateStr && st.checkInDate === dayDateStr;
                      const isCheckOut = dayDateStr && st.checkOutDate === dayDateStr;
                      const tag = isCheckIn ? '🔑 Check-In' : (isCheckOut ? '🧳 Check-Out' : '🏨 Stay');
                      return `
                        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; background:rgba(56,189,248,0.08); border:1px solid rgba(56,189,248,0.25); border-radius:8px; padding:7px 12px; margin-bottom:8px; font-size:12px;">
                          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                            <span style="font-weight:700; color:var(--teal);">${tag}: ${_esc(st.name)}</span>
                            <span style="color:var(--text-3);">⏰ ${isCheckOut ? `Out ${_esc(st.checkOutTime || '11:00')}` : `In ${_esc(st.checkInTime || '14:00')}`}</span>
                            ${st.phone ? `<a href="tel:${_esc(st.phone)}" style="color:var(--text-2); text-decoration:none;">📞 ${_esc(st.phone)}</a>` : ''}
                            ${st.bookingRef ? `<span style="font-family:var(--font-m); color:var(--teal);">Ref: ${_esc(st.bookingRef)}</span>` : ''}
                          </div>
                          <div style="display:flex; gap:6px; align-items:center;">
                            ${stMap ? `<a href="${_esc(stMap)}" target="_blank" rel="noopener noreferrer" onclick="window.LM_TripUI.openMapsUrl(this.href); return false;" style="color:var(--teal); font-weight:600; text-decoration:none;">📍 Maps ↗</a>` : ''}
                            <button type="button" class="tp-btn-secondary" style="font-size:11px; padding:2px 8px;" onclick="window.LM_TripUI.switchTab('stays')">Details</button>
                          </div>
                        </div>
                      `;
                    }).join('');
                  })()}

                  ${dayPlans.length === 0 ? `
                    <div class="tp-day-plans-dropzone" data-day="${d}" ondragover="window.LM_TripUI._onDragOver(event)" ondragleave="window.LM_TripUI._onDragLeave(event)" ondrop="window.LM_TripUI._onDrop(event, '${trip.id}', ${d})">
                      <div style="padding:14px; font-size:12.5px; color:var(--text-3); background:rgba(255,255,255,0.02); border-radius:8px; border:1px dashed var(--border); text-align:center;">
                        ${this.itineraryFilter === 'pending'
                          ? `🎉 All scheduled spots for Day ${d} visited! <a href="javascript:void(0)" onclick="window.LM_TripUI.setItineraryFilter('all')" style="color:var(--teal); font-weight:600;">Show All Spots</a>`
                          : (this.itineraryFilter === 'visited'
                            ? `No spots marked visited yet for Day ${d}.`
                            : `No plans scheduled for Day ${d}. Drag spots here or <a href="javascript:void(0)" onclick="window.LM_TripUI.openAddPlanModal('${trip.id}', null, ${d})" style="color:var(--teal); font-weight:600;">+ Add Plan</a>`)
                        }
                      </div>
                    </div>
                  ` : `
                    <div class="space-y-2 tp-day-plans-dropzone" data-day="${d}" ondragover="window.LM_TripUI._onDragOver(event)" ondragleave="window.LM_TripUI._onDragLeave(event)" ondrop="window.LM_TripUI._onDrop(event, '${trip.id}', ${d})">
                      ${dayPlans.map(plan => {
                        const pf = window.LM_TripService.getPlanFinancials(plan);
                        const isVisited = plan.status === 'completed';
                        const icon = catIcons[plan.category] || '📌';
                        const mapUrl = window.LM_TripService.getMapsUrl(plan);
                        const locLabel = (plan.location && !/^https?:\/\//i.test(plan.location)) ? plan.location : (plan.title || 'Maps');

                        let varBadge = '';
                        if (pf.actualTotal === 0 && pf.estimatedCost > 0) {
                          varBadge = `<span class="tp-variance-chip tp-var-pending">🟡 Pending Payment</span>`;
                        } else if (pf.isUnderBudget) {
                          varBadge = `<span class="tp-variance-chip tp-var-under">🟢 -${_fmtINR(pf.variance)} (Within Budget)</span>`;
                        } else if (pf.isOverBudget) {
                          varBadge = `<span class="tp-variance-chip tp-var-over">🔴 +${_fmtINR(Math.abs(pf.variance))} (Over Budget)</span>`;
                        } else if (pf.actualTotal > 0) {
                          varBadge = `<span class="tp-variance-chip tp-var-under">✅ On Budget</span>`;
                        }

                        return `
                          <div class="tp-plan-card ${isVisited ? 'tp-plan-visited-card' : ''}" id="tp_plan_${plan.id}" draggable="true" data-plan-id="${plan.id}" data-day="${d}" ondragstart="window.LM_TripUI._onDragStart(event, '${plan.id}', ${d})" ondragend="window.LM_TripUI._onDragEnd(event)">
                            <div class="tp-plan-top">
                              <div class="tp-plan-main">
                                <div class="tp-drag-handle" title="Drag to reorder or move between days">⋮⋮</div>
                                <div class="tp-plan-cat-icon">${isVisited ? '✅' : icon}</div>
                                <div class="tp-plan-content">
                                  <div class="tp-plan-title ${isVisited ? 'tp-title-visited' : ''}">
                                    ${_esc(plan.title)}
                                    ${isVisited ? `<span class="tp-visited-badge">✓ Visited</span>` : ''}
                                    ${conflictPlanIds.has(String(plan.id)) ? `<span style="font-size:10px; background:rgba(245,158,11,0.16); color:var(--amber,#f59e0b); padding:1px 6px; border-radius:6px; margin-left:4px; font-weight:700;">⚠️ Tight/Overlap</span>` : ''}
                                  </div>
                                  <div class="tp-plan-meta">
                                    <span class="tp-meta-tag tp-meta-cat">${_esc(plan.category || 'Spot')}</span>
                                    ${plan.time ? `<span class="tp-meta-tag tp-meta-time">⏰ ${_esc(plan.time)}</span>` : ''}
                                    ${mapUrl 
                                      ? `<a href="${mapUrl}" target="_blank" rel="noopener noreferrer" onclick="window.LM_TripUI.openMapsUrl(this.href); return false;" class="tp-meta-tag tp-meta-loc" title="Open in Google Maps">📍 ${_esc(locLabel)} ↗</a>` 
                                      : (plan.location ? `<span class="tp-meta-tag tp-meta-loc">📍 ${_esc(plan.location)}</span>` : '')
                                    }
                                    ${plan.bookingRef ? `<span class="tp-meta-tag tp-meta-ref">Ref: ${_esc(plan.bookingRef)}</span>` : ''}
                                  </div>
                                  ${plan.notes ? `<div class="tp-plan-notes">${_esc(plan.notes)}</div>` : ''}
                                </div>
                              </div>
                              <div class="tp-plan-actions">
                                <button class="tp-plan-status-pill ${isVisited ? 'visited' : 'pending'}" title="${isVisited ? 'Click to mark as Pending' : 'Click to mark as Visited'}" onclick="window.LM_TripUI.togglePlanStatus('${trip.id}', '${plan.id}')">
                                  ${isVisited ? '✅ Visited' : '⏳ Mark Visited'}
                                </button>
                                <div class="tp-plan-action-icons">
                                  ${dayPlans.length > 1 ? `
                                    <button type="button" class="tp-icon-btn tp-reorder-btn" title="Move Up" onclick="window.LM_TripUI._movePlanStep('${trip.id}', '${plan.id}', 'up')">▲</button>
                                    <button type="button" class="tp-icon-btn tp-reorder-btn" title="Move Down" onclick="window.LM_TripUI._movePlanStep('${trip.id}', '${plan.id}', 'down')">▼</button>
                                  ` : ''}
                                  ${mapUrl ? `<a class="tp-icon-btn" href="${mapUrl}" target="_blank" rel="noopener noreferrer" onclick="window.LM_TripUI.openMapsUrl(this.href); return false;" title="Open in Google Maps">🧭</a>` : ''}
                                  <button class="tp-icon-btn" title="Save back to Places & Ideas" onclick="window.LM_TripUI.movePlanToWishlist('${trip.id}', '${plan.id}')">💡</button>
                                  <button class="tp-icon-btn" title="Edit Plan" onclick="window.LM_TripUI.openAddPlanModal('${trip.id}', '${plan.id}')">✏️</button>
                                  <button class="tp-icon-btn" title="Delete Plan" onclick="window.LM_TripUI.deletePlan('${trip.id}', '${plan.id}')">🗑️</button>
                                </div>
                              </div>
                            </div>

                            <!-- GRANULAR PROPER EXPENSES STRIP -->
                            <div class="tp-plan-financials-strip">
                              <div class="tp-plan-fin-data">
                                <div class="tp-plan-fin-item">
                                  <span class="tp-plan-fin-label">Estimated:</span>
                                  <span class="tp-plan-fin-val" style="color:var(--text);">${_fmtINR(pf.estimatedCost)}</span>
                                </div>
                                <div class="tp-plan-fin-item">
                                  <span class="tp-plan-fin-label">Actual:</span>
                                  <span class="tp-plan-fin-val" style="color:var(--emerald);">${_fmtINR(pf.actualTotal)}</span>
                                </div>
                                ${varBadge}
                              </div>
                              <button class="tp-btn-log-exp" onclick="window.LM_TripUI.openPlanExpenseModal('${trip.id}', '${plan.id}')">
                                <span>⚡</span> Log Expense
                              </button>
                            </div>

                            <!-- ITEMIZED MICRO EXPENSES UNDER PLAN -->
                            ${(plan.expenses && plan.expenses.length > 0) ? `
                              <div class="tp-micro-expenses-list">
                                ${plan.expenses.map(e => {
                                  const payerName = window.LM_TripService._resolvePersonName(trip, e.paidBy);
                                  const splitSummary = window.LM_TripService._formatSplitSummary(trip, e);
                                  const dtStamp = _formatDateTimeStamp(e.date, e.time, e.createdAt);
                                  return `
                                  <div class="tp-micro-exp-item">
                                    <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap; min-width:0;">
                                      <span>• <strong>${_esc(e.title)}</strong> (${_esc(dtStamp)} · ${_esc(e.paymentMethod || 'Cash')} · Paid by <strong>${_esc(payerName)}</strong> · ${_esc(splitSummary)}${e.linkedTxId ? ' · 🔗' : ''})</span>
                                      ${(e.currency && e.currency !== 'INR' && e.localAmount) ? `<span style="background:rgba(0,240,255,0.1); color:var(--teal); font-size:10px; padding:1px 5px; border-radius:4px; font-weight:600;">${window.LM_TripService.fmtCurrency(e.localAmount, e.currency)}</span>` : ''}
                                      ${(e.receiptUrl || e.receiptId) ? `<button type="button" class="tp-receipt-pill" style="border:none; background:rgba(168,85,247,0.18); color:var(--violet); font-size:10px; padding:1px 6px; border-radius:4px; cursor:pointer;" onclick="window.LM_TripUI.openExpenseReceipt('${trip.id}', '${e.id}')" title="View attached bill">📎 Bill</button>` : ''}
                                    </div>
                                    <div style="display:flex; align-items:center; gap:8px; flex-shrink:0;">
                                      <strong style="color:var(--text); font-family:var(--font-m);">${_fmtINR(e.amount)}</strong>
                                      <button class="tp-icon-btn" style="padding:1px 4px;" title="Edit Expense" onclick="window.LM_TripUI.openPlanExpenseModal('${trip.id}', '${plan.id}', '${e.id}')">✏️</button>
                                      <button class="tp-icon-btn" style="color:var(--rose); padding:1px 4px;" title="Delete Expense" onclick="window.LM_TripUI.deletePlanExpense('${trip.id}', '${plan.id}', '${e.id}')">×</button>
                                    </div>
                                  </div>
                                `;
                                }).join('')}
                              </div>
                            ` : ''}
                          </div>
                        `;
                      }).join('')}
                    </div>
                  `}
                </div>
              `;
            }).join('')}
          </div>
        `}
      `;

      // Background weather hydration if destination provided
      if (trip.destination && typeof window !== 'undefined' && window.LM_TripService) {
        const dKey = trip.destination.trim().toLowerCase();
        if (!window.LM_TripService._weatherCache?.[dKey]) {
          window.LM_TripService.fetchWeatherForecast(trip.destination).then(res => {
            if (res && this.activeTab === 'itinerary' && this.activeTripId === trip.id) {
              const cont = document.getElementById('tp_tab_content');
              if (cont) this.renderItineraryTab(trip, cont);
            }
          });
        }
      }
    },

    setDayFilter: function (day) {
      this.activeDayFilter = day;
      const trip = window.LM_TripService.getTrip(this.activeTripId);
      if (trip) this.renderItineraryTab(trip, document.getElementById('tp_tab_content'));
    },

    setItineraryFilter: function (filter) {
      this.itineraryFilter = filter;
      const trip = window.LM_TripService.getTrip(this.activeTripId);
      if (trip) this.renderItineraryTab(trip, document.getElementById('tp_tab_content'));
    },

    togglePlanStatus: async function (tripId, planId) {
      const updated = await window.LM_TripService.togglePlanStatus(tripId, planId);
      if (updated) {
        const label = updated.status === 'completed' ? 'Marked as Visited! 🎉' : 'Marked as Pending/Planned';
        if (typeof showToast === 'function') showToast(label, 'success');
        this.renderTripWorkspace(tripId);
      }
    },

    movePlanToWishlist: async function (tripId, planId) {
      if (!(await _tpConfirm('Move this item back to your Seen & Wishlist places?', 'Move to Wishlist', false))) return;
      const res = await window.LM_TripService.convertPlanToWishlist(tripId, planId);
      if (res) {
        if (typeof showToast === 'function') showToast('Moved to Seen & Wishlist spots! 💡', 'success');
        this.renderTripWorkspace(tripId);
      }
    },

    // ─────────────────────────────────────────────────────────────
    // 4. TAB 2: SEEN & WISHLIST PLACES ("What I Saw & Plan To Visit")
    // ─────────────────────────────────────────────────────────────
    renderWishlistTab: function (trip, container) {
      const wishlist = Array.isArray(trip.wishlist) ? trip.wishlist : [];
      const prioRank = { must_do: 0, recommended: 1, backup: 2 };

      let filteredWish = wishlist.slice();
      if (this.wishlistFilter === 'idea') {
        filteredWish = filteredWish.filter(w => w.status !== 'scheduled');
      } else if (this.wishlistFilter === 'scheduled') {
        filteredWish = filteredWish.filter(w => w.status === 'scheduled');
      }
      if (this.wishlistPriorityFilter !== 'all') {
        filteredWish = filteredWish.filter(w => (w.priority || 'recommended') === this.wishlistPriorityFilter);
      }
      if (this.wishlistCategoryFilter !== 'all') {
        filteredWish = filteredWish.filter(w => (w.category || 'Sightseeing') === this.wishlistCategoryFilter);
      }
      if (this.wishlistSearch) {
        const q = this.wishlistSearch.toLowerCase();
        filteredWish = filteredWish.filter(w =>
          (w.title || '').toLowerCase().includes(q) ||
          (w.location || '').toLowerCase().includes(q) ||
          (w.notes || '').toLowerCase().includes(q)
        );
      }
      if (this.wishlistSort === 'priority') {
        filteredWish.sort((a, b) => (prioRank[a.priority] ?? 1) - (prioRank[b.priority] ?? 1));
      } else if (this.wishlistSort === 'cost_asc') {
        filteredWish.sort((a, b) => (Number(a.estimatedCost) || 0) - (Number(b.estimatedCost) || 0));
      } else if (this.wishlistSort === 'cost_desc') {
        filteredWish.sort((a, b) => (Number(b.estimatedCost) || 0) - (Number(a.estimatedCost) || 0));
      }

      const uniqueCats = Array.from(new Set(wishlist.map(w => w.category || 'Sightseeing')));

      container.innerHTML = `
        <div class="tp-wishlist-header">
          <div>
            <h3 style="font-size:16px; font-weight:700; color:var(--text); margin-bottom:2px;">
              💡 Places &amp; Ideas
            </h3>
            <p style="font-size:12.5px; color:var(--text-3); margin:0;">
              Save cafes, spots, or reels you want to visit, then add them to your day schedule in 1 tap.
            </p>
          </div>
          <button class="tp-btn-primary" onclick="window.LM_TripUI.openAddWishlistModal('${trip.id}')">
            <span>＋</span> Add Place / Idea
          </button>
        </div>

        ${wishlist.length > 0 ? `
          <div class="tp-wishlist-filter-bar">
            <div class="tp-filter-pills-group">
              <button class="tp-filter-pill ${this.wishlistFilter === 'all' ? 'active' : ''}" onclick="window.LM_TripUI.setWishlistFilter('all')">All (${wishlist.length})</button>
              <button class="tp-filter-pill ${this.wishlistFilter === 'idea' ? 'active' : ''}" onclick="window.LM_TripUI.setWishlistFilter('idea')">💡 Ideas (${wishlist.filter(w => w.status !== 'scheduled').length})</button>
              <button class="tp-filter-pill ${this.wishlistFilter === 'scheduled' ? 'active' : ''}" onclick="window.LM_TripUI.setWishlistFilter('scheduled')">✓ Scheduled (${wishlist.filter(w => w.status === 'scheduled').length})</button>
            </div>
            <div class="tp-wishlist-filter-controls">
              <select class="form-input" style="padding:5px 8px; font-size:12px;" onchange="window.LM_TripUI.setWishlistPriorityFilter(this.value)">
                <option value="all" ${this.wishlistPriorityFilter === 'all' ? 'selected' : ''}>All Priorities</option>
                <option value="must_do" ${this.wishlistPriorityFilter === 'must_do' ? 'selected' : ''}>🔥 Must Do</option>
                <option value="recommended" ${this.wishlistPriorityFilter === 'recommended' ? 'selected' : ''}>✨ Recommended</option>
                <option value="backup" ${this.wishlistPriorityFilter === 'backup' ? 'selected' : ''}>📌 Backup</option>
              </select>
              <select class="form-input" style="padding:5px 8px; font-size:12px;" onchange="window.LM_TripUI.setWishlistCategoryFilter(this.value)">
                <option value="all" ${this.wishlistCategoryFilter === 'all' ? 'selected' : ''}>All Categories</option>
                ${uniqueCats.map(c => `<option value="${_esc(c)}" ${this.wishlistCategoryFilter === c ? 'selected' : ''}>${_esc(c)}</option>`).join('')}
              </select>
              <select class="form-input" style="padding:5px 8px; font-size:12px;" onchange="window.LM_TripUI.setWishlistSort(this.value)">
                <option value="default" ${this.wishlistSort === 'default' ? 'selected' : ''}>Sort: Added</option>
                <option value="priority" ${this.wishlistSort === 'priority' ? 'selected' : ''}>Sort: Priority</option>
                <option value="cost_asc" ${this.wishlistSort === 'cost_asc' ? 'selected' : ''}>Cost: Low → High</option>
                <option value="cost_desc" ${this.wishlistSort === 'cost_desc' ? 'selected' : ''}>Cost: High → Low</option>
              </select>
              <input type="text" id="tp_wish_search_input" class="form-input" placeholder="🔍 Search places..." value="${_esc(this.wishlistSearch)}" oninput="window.LM_TripUI.setWishlistSearch(this.value)" style="padding:5px 10px; font-size:12px; min-width:130px; flex:1;" />
            </div>
          </div>
        ` : ''}

        ${wishlist.length === 0 ? `
          <div style="text-align:center; padding:48px 16px; background:var(--surface-card); border:1px dashed var(--border); border-radius:16px;">
            <div style="font-size:36px; margin-bottom:12px;">📌</div>
            <h3 style="font-size:16px; font-weight:700; color:var(--text); margin-bottom:6px;">No spots collected yet</h3>
            <p style="font-size:13px; color:var(--text-3); max-width:380px; margin:0 auto 16px;">
              Capture rooftop cafes, beaches, diving spots, or hidden gems you want to do on this trip!
            </p>
            <button class="tp-btn-primary" onclick="window.LM_TripUI.openAddWishlistModal('${trip.id}')">+ Add First Spot</button>
          </div>
        ` : filteredWish.length === 0 ? `
          <div style="text-align:center; padding:32px 16px; background:var(--surface-card); border:1px dashed var(--border); border-radius:12px; color:var(--text-3); font-size:13px;">
            No wishlist spots match your current filters. <a href="javascript:void(0)" onclick="window.LM_TripUI.resetWishlistFilters()" style="color:var(--teal); font-weight:600;">Reset filters</a>
          </div>
        ` : `
          <div class="tp-wishlist-grid">
            ${filteredWish.map(w => {
              let prioBadge = `<span class="tp-priority-badge tp-prio-recom">Recommended</span>`;
              if (w.priority === 'must_do') prioBadge = `<span class="tp-priority-badge tp-prio-must">Must Do 🔥</span>`;
              else if (w.priority === 'backup') prioBadge = `<span class="tp-priority-badge tp-prio-back">Backup</span>`;

              const wishMapUrl = window.LM_TripService.getMapsUrl(w);
              const locLabel = (w.location && !/^https?:\/\//i.test(w.location)) ? w.location : (w.title || 'Maps');
              const wishLocStr = wishMapUrl
                ? `<span>· <a href="${wishMapUrl}" target="_blank" rel="noopener noreferrer" class="tp-map-pill" style="color:var(--teal);" title="Open in Google Maps">📍 ${_esc(locLabel)} ↗</a></span>`
                : (w.location ? `<span>· 📍 ${_esc(w.location)}</span>` : '');

              return `
                <div class="tp-wish-card">
                  <div class="tp-wish-top">
                    <div>
                      <div class="tp-wish-title">${_esc(w.title)}</div>
                      <div class="tp-wish-meta" style="margin-top:4px;">
                        ${prioBadge}
                        <span style="color:var(--teal); font-weight:600;">${_esc(w.category)}</span>
                        ${wishLocStr}
                      </div>
                    </div>
                    <div style="display:flex; gap:4px;">
                      ${wishMapUrl ? `<a class="tp-icon-btn" href="${wishMapUrl}" target="_blank" rel="noopener noreferrer" title="Open in Google Maps">🧭</a>` : ''}
                      <button class="tp-icon-btn" title="Edit" onclick="window.LM_TripUI.openAddWishlistModal('${trip.id}', '${w.id}')">✏️</button>
                      <button class="tp-icon-btn" title="Delete" onclick="window.LM_TripUI.deleteWish('${trip.id}', '${w.id}')">🗑️</button>
                    </div>
                  </div>

                  ${w.notes ? `<div class="tp-wish-notes">${_esc(w.notes)}</div>` : ''}

                  <div style="display:flex; flex-direction:column; gap:4px; margin: 6px 0;">
                    ${wishMapUrl ? `
                      <a href="${_esc(wishMapUrl)}" target="_blank" rel="noopener noreferrer" class="tp-map-link-btn" title="Open in Google Maps">
                        <span>📍</span> Open in Google Maps ↗
                      </a>
                    ` : ''}
                    ${(w.sourceUrl && w.sourceUrl !== wishMapUrl) ? `
                      <a href="${_esc(w.sourceUrl)}" target="_blank" rel="noopener noreferrer" class="tp-wish-url-link">
                        <span>🔗</span> View Inspiration / Reel ↗
                      </a>
                    ` : ''}
                  </div>

                  <div class="tp-wish-bottom">
                    <div>
                      <span style="font-size:10.5px; color:var(--text-3); display:block;">Est. Cost</span>
                      <span class="tp-wish-est-price">${_fmtINR(w.estimatedCost)}</span>
                    </div>

                    ${w.status === 'scheduled' ? `
                      <span style="font-size:11px; font-weight:700; color:var(--emerald); background:rgba(16,185,129,0.1); padding:4px 8px; border-radius:6px;">
                        ✓ In Itinerary
                      </span>
                    ` : `
                      <button class="tp-btn-schedule" onclick="window.LM_TripUI.openScheduleWishlistModal('${trip.id}', '${w.id}')">
                        📅 Schedule to Plan
                      </button>
                    `}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        `}
      `;
    },

    setWishlistFilter: function (f) { this.wishlistFilter = f; this.renderTabContent(window.LM_TripService.getTrip(this.activeTripId)); },
    setWishlistPriorityFilter: function (p) { this.wishlistPriorityFilter = p; this.renderTabContent(window.LM_TripService.getTrip(this.activeTripId)); },
    setWishlistCategoryFilter: function (c) { this.wishlistCategoryFilter = c; this.renderTabContent(window.LM_TripService.getTrip(this.activeTripId)); },
    setWishlistSort: function (s) { this.wishlistSort = s; this.renderTabContent(window.LM_TripService.getTrip(this.activeTripId)); },
    setWishlistSearch: function (q) {
      this.wishlistSearch = (q || '').trim();
      const self = this;
      clearTimeout(self._wishSearchTimer);
      self._wishSearchTimer = setTimeout(() => {
        const activeEl = document.activeElement;
        const wasSearch = Boolean(activeEl && activeEl.id === 'tp_wish_search_input');
        const s = wasSearch ? activeEl.selectionStart : null;
        const e = wasSearch ? activeEl.selectionEnd : null;
        self.renderTabContent(window.LM_TripService.getTrip(self.activeTripId));
        if (wasSearch) {
          const nextInp = document.getElementById('tp_wish_search_input');
          if (nextInp) {
            nextInp.focus();
            try { if (s !== null) nextInp.setSelectionRange(s, e); } catch (_) {}
          }
        }
      }, 150);
    },
    resetWishlistFilters: function () {
      this.wishlistFilter = 'all';
      this.wishlistPriorityFilter = 'all';
      this.wishlistCategoryFilter = 'all';
      this.wishlistSort = 'default';
      this.wishlistSearch = '';
      this.renderTabContent(window.LM_TripService.getTrip(this.activeTripId));
    },

    // ─────────────────────────────────────────────────────────────
    // 5. TAB 3: SMART PACKING CHECKLIST & DIGITAL DOCUMENT LOCKER
    // ─────────────────────────────────────────────────────────────
    renderPackingAndDocsTab: function (trip, container) {
      const stats = window.LM_TripService.getPackingStats(trip.id);
      const packingList = Array.isArray(trip.packingList) ? trip.packingList : [];
      const documents = Array.isArray(trip.documents) ? trip.documents : [];

      const categories = [
        { key: 'clothing', label: '👕 Clothing & Apparel' },
        { key: 'toiletries', label: '🧴 Toiletries & Grooming' },
        { key: 'electronics', label: '🔌 Electronics & Cables' },
        { key: 'documents', label: '🛂 IDs & Travel Documents' },
        { key: 'medical', label: '💊 Health & First Aid' },
        { key: 'gear', label: '🎒 Travel Gear & Utilities' },
        { key: 'general', label: '📌 Miscellaneous Items' }
      ];

      const docIcons = {
        flight: '✈️', hotel: '🏨', visa: '🛂', insurance: '🛡️',
        contact: '📞', ticket: '🎟️', rental: '🚗', other: '📄'
      };

      container.innerHTML = `
        <div class="tp-packing-container">
          <!-- PACKING PROGRESS SUMMARY & PRESETS -->
          <div class="tp-packing-hero-card" style="background:var(--surface-card); border:1px solid var(--border); border-radius:14px; padding:16px; margin-bottom:16px;">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:12px; margin-bottom:12px;">
              <div>
                <h3 style="font-size:16px; font-weight:700; color:var(--text); margin:0;">🎒 Smart Packing Checklist</h3>
                <p style="font-size:12px; color:var(--text-3); margin:2px 0 0;">Never forget essentials with 1-click curated travel presets</p>
              </div>
              <div style="display:flex; align-items:center; gap:8px;">
                <span style="font-size:13px; font-weight:700; color:var(--teal); font-family:var(--font-m);">
                  ${stats.packed} of ${stats.total} Packed (${stats.percent}%)
                </span>
              </div>
            </div>

            <!-- Progress Bar -->
            <div class="tp-progress-bar-bg" style="height:8px; margin-bottom:14px; background:rgba(255,255,255,0.08); border-radius:4px; overflow:hidden;">
              <div class="tp-progress-bar-fill" style="width:${stats.percent}%; height:100%; background:linear-gradient(90deg, var(--teal), var(--emerald)); transition:width 0.3s ease;"></div>
            </div>

            <!-- Presets Bar -->
            <div class="tp-preset-strip" style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <span style="font-size:11px; font-weight:700; color:var(--text-3); text-transform:uppercase; letter-spacing:0.04em;">Auto-Populate:</span>
              <button type="button" class="tp-btn-secondary" style="font-size:11.5px; padding:4px 10px;" onclick="window.LM_TripUI.applyPackingPreset('${trip.id}', 'general')">🎒 General</button>
              <button type="button" class="tp-btn-secondary" style="font-size:11.5px; padding:4px 10px;" onclick="window.LM_TripUI.applyPackingPreset('${trip.id}', 'beach')">🏖️ Beach</button>
              <button type="button" class="tp-btn-secondary" style="font-size:11.5px; padding:4px 10px;" onclick="window.LM_TripUI.applyPackingPreset('${trip.id}', 'trek')">🥾 Trek / Hike</button>
              <button type="button" class="tp-btn-secondary" style="font-size:11.5px; padding:4px 10px;" onclick="window.LM_TripUI.applyPackingPreset('${trip.id}', 'international')">✈️ International</button>
              <button type="button" class="tp-btn-secondary" style="font-size:11.5px; padding:4px 10px;" onclick="window.LM_TripUI.applyPackingPreset('${trip.id}', 'roadtrip')">🚗 Road Trip</button>
            </div>
          </div>

          <!-- ADD PACKING ITEM INLINE -->
          <div class="tp-pack-add-bar" style="display:flex; gap:8px; margin-bottom:16px; flex-wrap:wrap;">
            <input type="text" id="tp_new_pack_item" placeholder="Add custom item, e.g. Extra camera battery..." class="form-input" style="flex:1; min-width:180px;" onkeydown="if(event.key==='Enter') window.LM_TripUI.addCustomPackItem('${trip.id}')" />
            <select id="tp_new_pack_cat" class="form-input" style="width:auto; min-width:140px;">
              <option value="clothing">👕 Clothing</option>
              <option value="toiletries">🧴 Toiletries</option>
              <option value="electronics">🔌 Electronics</option>
              <option value="documents">🛂 Documents</option>
              <option value="medical">💊 Medical</option>
              <option value="gear">🎒 Gear</option>
              <option value="general" selected>📌 General</option>
            </select>
            <button type="button" class="tp-btn-primary" onclick="window.LM_TripUI.addCustomPackItem('${trip.id}')">
              ＋ Add
            </button>
          </div>

          <!-- CATEGORIZED PACKING CHECKLIST -->
          <div class="tp-packing-grid" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(280px, 1fr)); gap:12px; margin-bottom:24px;">
            ${packingList.length === 0 ? `
              <div style="grid-column:1/-1; text-align:center; padding:32px 16px; background:var(--surface-card); border-radius:12px; border:1px dashed var(--border);">
                <div style="font-size:28px; margin-bottom:8px;">🎒</div>
                <div style="font-size:14px; font-weight:600; color:var(--text); margin-bottom:4px;">Checklist is empty</div>
                <p style="font-size:12px; color:var(--text-3); max-width:320px; margin:0 auto 12px;">Choose a preset above or add custom packing items to get started.</p>
              </div>
            ` : categories.map(cat => {
              const items = packingList.filter(i => (i.category || 'general').toLowerCase() === cat.key);
              if (items.length === 0) return '';
              const catPacked = items.filter(i => i.packed).length;

              return `
                <div class="tp-pack-category-card" style="background:var(--surface-card); border:1px solid var(--border); border-radius:12px; padding:12px 14px;">
                  <div class="tp-pack-cat-header" style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; border-bottom:1px solid rgba(255,255,255,0.06); padding-bottom:6px;">
                    <span style="font-weight:700; font-size:13px; color:var(--text);">${cat.label}</span>
                    <span style="font-size:11px; color:var(--text-3); font-family:var(--font-m);">${catPacked}/${items.length}</span>
                  </div>
                  <div class="tp-pack-items-list space-y-1">
                    ${items.map(item => `
                      <div class="tp-pack-item ${item.packed ? 'packed' : ''}" style="display:flex; align-items:center; justify-content:space-between; padding:4px 6px; border-radius:6px; background:rgba(255,255,255,0.02);">
                        <label style="display:flex; align-items:center; gap:8px; cursor:pointer; flex:1; overflow:hidden;">
                          <input type="checkbox" ${item.packed ? 'checked' : ''} onchange="window.LM_TripUI.togglePackItem('${trip.id}', '${item.id}')" />
                          <span style="font-size:12.5px; ${item.packed ? 'text-decoration:line-through; color:var(--text-3);' : 'color:var(--text);'} overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${_esc(item.item)}</span>
                        </label>
                        <button type="button" class="tp-icon-btn" style="color:var(--text-3); padding:2px;" title="Delete item" onclick="window.LM_TripUI.deletePackItem('${trip.id}', '${item.id}')">✕</button>
                      </div>
                    `).join('')}
                  </div>
                </div>
              `;
            }).join('')}
          </div>

          <!-- DIGITAL DOCUMENT LOCKER SECTION -->
          <div class="tp-docs-section" style="background:var(--surface-card); border:1px solid var(--border); border-radius:14px; padding:16px;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px; flex-wrap:wrap; gap:8px;">
              <div>
                <h3 style="font-size:16px; font-weight:700; color:var(--text); margin:0;">🔒 Digital Document Locker</h3>
                <p style="font-size:12px; color:var(--text-3); margin:2px 0 0;">Offline PNRs, booking codes, policies &amp; emergency contacts</p>
              </div>
              <button class="tp-btn-primary" onclick="window.LM_TripUI.openAddDocModal('${trip.id}')">
                <span>＋</span> Add Document
              </button>
            </div>

            <div class="tp-docs-grid" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:12px;">
              ${documents.length === 0 ? `
                <div style="grid-column:1/-1; text-align:center; padding:32px 16px; background:rgba(255,255,255,0.02); border-radius:12px; border:1px dashed var(--border);">
                  <div style="font-size:28px; margin-bottom:8px;">📂</div>
                  <div style="font-size:14px; font-weight:600; color:var(--text); margin-bottom:4px;">No documents in locker</div>
                  <p style="font-size:12px; color:var(--text-3); max-width:320px; margin:0 auto 12px;">Save flight PNRs, hotel voucher codes, visa numbers or emergency contacts here.</p>
                  <button class="tp-btn-secondary" onclick="window.LM_TripUI.openAddDocModal('${trip.id}')">+ Add First Document</button>
                </div>
              ` : documents.map(doc => {
                const icon = docIcons[doc.type] || '📄';
                return `
                  <div class="tp-doc-card" style="background:rgba(255,255,255,0.03); border:1px solid rgba(255,255,255,0.08); border-radius:12px; padding:12px 14px;">
                    <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:8px;">
                      <div style="display:flex; align-items:center; gap:8px;">
                        <span style="font-size:20px;">${icon}</span>
                        <div>
                          <div style="font-size:13.5px; font-weight:700; color:var(--text);">${_esc(doc.title)}</div>
                          <span style="font-size:10px; color:var(--teal); font-weight:600; text-transform:uppercase;">${_esc(doc.type)}</span>
                        </div>
                      </div>
                      <div style="display:flex; gap:4px;">
                        <button class="tp-icon-btn" title="Edit" onclick="window.LM_TripUI.openAddDocModal('${trip.id}', '${doc.id}')">✏️</button>
                        <button class="tp-icon-btn" style="color:var(--rose);" title="Delete" onclick="window.LM_TripUI.deleteDoc('${trip.id}', '${doc.id}')">🗑️</button>
                      </div>
                    </div>

                    ${doc.refCode ? `
                      <div style="display:flex; align-items:center; justify-content:space-between; background:rgba(0,240,255,0.06); border:1px dashed rgba(0,240,255,0.25); border-radius:6px; padding:6px 10px; margin-bottom:8px;">
                        <span style="font-family:var(--font-m); font-size:12px; font-weight:700; color:var(--teal); letter-spacing:0.04em;">${_esc(doc.refCode)}</span>
                        <button type="button" class="tp-icon-btn" style="font-size:11px; padding:2px 6px; color:var(--teal);" onclick="window.LM_TripUI.copyToClipboard('${_esc(doc.refCode)}')" title="Copy Code">
                          📋 Copy
                        </button>
                      </div>
                    ` : ''}

                    ${doc.eventDate ? `<div style="font-size:11px; color:var(--teal); margin-bottom:4px;">📅 ${_esc(doc.eventDate)}${doc.eventTime ? ` · ⏰ ${_esc(doc.eventTime)}` : ''}</div>` : ''}
                    ${doc.linkedPlanId ? (() => {
                      const lp = (trip.plans || []).find(p => String(p.id) === String(doc.linkedPlanId));
                      return lp ? `<div style="font-size:11px; color:var(--text-3); margin-bottom:4px;">🗺️ Linked: ${_esc(lp.title)} (Day ${lp.dayNumber || 1})</div>` : '';
                    })() : ''}
                    ${doc.notes ? `<div style="font-size:12px; color:var(--text-2); margin-bottom:6px;">${_esc(doc.notes)}</div>` : ''}

                    ${doc.attachmentUrl ? `
                      <button type="button" onclick="window.LM_TripUI.openDocAttachment('${trip.id}', '${doc.id}')" style="background:none; border:none; padding:0; cursor:pointer; display:inline-flex; align-items:center; gap:4px; font-size:11.5px; color:var(--teal); text-decoration:none;">
                        📎 View Attached File ↗
                      </button>
                    ` : ''}
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        </div>
      `;
    },

    // ─────────────────────────────────────────────────────────────
    // 6. TAB 4: PLAN-BY-PLAN EXPENSES, BURNING VELOCITY & CHARTS
    // ─────────────────────────────────────────────────────────────
    renderAnalyticsTab: function (trip, container) {
      const fin = window.LM_TripService.getTripFinancials(trip.id);
      const plans = Array.isArray(trip.plans) ? trip.plans : [];
      const generalExpenses = Array.isArray(trip.expenses) ? trip.expenses : [];

      // 1. Burn Pacing Banner
      let pacingBanner = '';
      if (fin.pacingStatus === 'over_pacing') {
        pacingBanner = `
          <div style="background:rgba(244,63,94,0.12); border:1px solid rgba(244,63,94,0.3); border-radius:12px; padding:12px 16px; margin-bottom:16px; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px;">
            <div style="display:flex; align-items:center; gap:10px;">
              <span style="font-size:22px;">⚠️</span>
              <div>
                <strong style="color:var(--rose); font-size:13.5px; display:block;">Spending Pacing Warning</strong>
                <span style="font-size:12px; color:var(--text-2);">Burning ${_fmtINR(fin.avgDailySpend)}/day vs target cap of ${_fmtINR(fin.dailyBudgetCap)}/day (${fin.daysElapsed} of ${fin.tripDays} days elapsed).</span>
              </div>
            </div>
            <div style="text-align:right;">
              <span style="font-size:11px; color:var(--text-3); display:block;">Projected Total</span>
              <strong style="font-size:14px; color:var(--rose); font-family:var(--font-m);">${_fmtINR(fin.projectedTotal)}</strong>
            </div>
          </div>
        `;
      } else if (fin.daysElapsed > 0) {
        pacingBanner = `
          <div style="background:rgba(16,185,129,0.1); border:1px solid rgba(16,185,129,0.25); border-radius:12px; padding:12px 16px; margin-bottom:16px; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px;">
            <div style="display:flex; align-items:center; gap:10px;">
              <span style="font-size:22px;">✅</span>
              <div>
                <strong style="color:var(--emerald); font-size:13.5px; display:block;">Pacing Is On Track</strong>
                <span style="font-size:12px; color:var(--text-2);">Burning ${_fmtINR(fin.avgDailySpend)}/day safely within daily target cap of ${_fmtINR(fin.dailyBudgetCap)}/day.</span>
              </div>
            </div>
            <div style="text-align:right;">
              <span style="font-size:11px; color:var(--text-3); display:block;">Projected Total</span>
              <strong style="font-size:14px; color:var(--emerald); font-family:var(--font-m);">${_fmtINR(fin.projectedTotal)}</strong>
            </div>
          </div>
        `;
      }

      // 2. Daily Burn Pacing Bar Chart Data
      const tripDays = fin.tripDays || 1;
      const dayData = [];
      let maxDayVal = fin.dailyBudgetCap || 1000;
      for (let d = 1; d <= tripDays; d++) {
        const dPlans = plans.filter(p => (p.dayNumber || 1) === d);
        const planned = dPlans.reduce((s, p) => s + (p.estimatedCost || 0), 0);
        const actual = dPlans.reduce((s, p) => s + (p.expenses || []).reduce((es, e) => es + e.amount, 0), 0);
        if (planned > maxDayVal) maxDayVal = planned;
        if (actual > maxDayVal) maxDayVal = actual;
        dayData.push({ day: d, planned, actual });
      }
      maxDayVal = Math.ceil(maxDayVal * 1.15) || 1000;

      const chartTop = 30;
      const chartBottom = 160;
      const chartHeight = chartBottom - chartTop;
      const chartLeft = 55;
      const chartRight = 585;
      const chartWidth = chartRight - chartLeft;
      const barSlotWidth = chartWidth / tripDays;
      const barWidth = Math.min(18, Math.max(8, barSlotWidth * 0.35));
      const yMid = chartTop + chartHeight / 2;
      const midVal = Math.round(maxDayVal / 2);
      const capY = fin.dailyBudgetCap > 0 ? (chartBottom - (fin.dailyBudgetCap / maxDayVal) * chartHeight) : 0;
      const _tpChartIsLight = document.documentElement.getAttribute('data-theme') === 'light';
      const _tpTickColor = _tpChartIsLight ? '#475569' : '#94a3b8';
      const _tpGridColor = _tpChartIsLight ? 'rgba(15,23,42,0.10)' : 'rgba(255,255,255,0.06)';
      const _tpAxisColor = _tpChartIsLight ? 'rgba(15,23,42,0.18)' : 'rgba(255,255,255,0.12)';
      const _tpCapColor  = _tpChartIsLight ? '#0284c7' : '#00f0ff';

      const barsSvg = dayData.map((dd, idx) => {
        const cx = chartLeft + (idx + 0.5) * barSlotWidth;
        const pHeight = Math.max(2, (dd.planned / maxDayVal) * chartHeight);
        const aHeight = dd.actual > 0 ? Math.max(2, (dd.actual / maxDayVal) * chartHeight) : 0;
        const pY = chartBottom - pHeight;
        const aY = chartBottom - aHeight;
        const isOver = dd.actual > dd.planned && dd.actual > 0;

        return `
          <g class="tp-chart-bar-group">
            <rect x="${cx - barWidth - 1}" y="${pY}" width="${barWidth}" height="${pHeight}" fill="rgba(234, 179, 8, 0.45)" rx="2">
              <title>Day ${dd.day} Planned: ${_fmtINR(dd.planned)}</title>
            </rect>
            ${aHeight > 0 ? `
              <rect x="${cx + 1}" y="${aY}" width="${barWidth}" height="${aHeight}" fill="${isOver ? '#f43f5e' : '#10b981'}" rx="2">
                <title>Day ${dd.day} Actual: ${_fmtINR(dd.actual)}</title>
              </rect>
            ` : ''}
            <text x="${cx}" y="${chartBottom + 16}" font-size="10" text-anchor="middle" fill="${_tpTickColor}">D${dd.day}</text>
          </g>
        `;
      }).join('');

      const capLineSvg = (capY >= chartTop && capY <= chartBottom) ? `
        <line x1="${chartLeft}" y1="${capY}" x2="${chartRight}" y2="${capY}" stroke="${_tpCapColor}" stroke-dasharray="4 3" stroke-width="1.5" opacity="0.85" />
        <text x="${chartRight - 4}" y="${capY - 4}" font-size="9" text-anchor="end" fill="${_tpCapColor}" font-weight="600">Daily Cap: ${_fmtINR(fin.dailyBudgetCap)}</text>
      ` : '';

      // 3. Category Donut Slices Data
      const catColors = {
        Stay: '#38bdf8', Food: '#f59e0b', Activity: '#a855f7', Sightseeing: '#10b981',
        Transit: '#f43f5e', Shopping: '#ec4899', General: '#22d3ee', Fuel: '#fb923c', Other: '#94a3b8'
      };
      const catEntries = Object.entries(fin.categoryBreakdown).filter(([_, d]) => d.actual > 0);
      const totalActual = fin.totalActualExpenses || 0;
      const R = 38;
      const C = 2 * Math.PI * R; // ~238.76

      let accumulatedOffset = 0;
      const donutSlices = catEntries.map(([cat, d]) => {
        const ratio = totalActual > 0 ? (d.actual / totalActual) : 0;
        const dash = ratio * C;
        const gap = C - dash;
        const offset = -accumulatedOffset;
        accumulatedOffset += dash;
        const color = catColors[cat] || '#94a3b8';
        return `<circle cx="60" cy="60" r="${R}" fill="none" stroke="${color}" stroke-width="16" stroke-dasharray="${dash} ${gap}" stroke-dashoffset="${offset}"><title>${cat}: ${_fmtINR(d.actual)} (${Math.round(ratio*100)}%)</title></circle>`;
      }).join('');

      container.innerHTML = `
        <div style="margin-bottom:20px;">
          ${pacingBanner}

          <!-- FINANCIAL SCORECARD -->
          <div class="tp-kpi-grid" style="margin-bottom:18px;">
            <div class="tp-kpi-card">
              <span class="tp-kpi-label">Target Budget</span>
              <span class="tp-kpi-value" style="color:var(--teal);">${_fmtINR(fin.budgetCap || fin.totalPlannedCost)}</span>
            </div>
            <div class="tp-kpi-card">
              <span class="tp-kpi-label">Plan Estimated Costs</span>
              <span class="tp-kpi-value" style="color:var(--gold);">${_fmtINR(fin.totalPlannedCost)}</span>
            </div>
            <div class="tp-kpi-card">
              <span class="tp-kpi-label">Plan Actual Expenses</span>
              <span class="tp-kpi-value" style="color:var(--emerald);">${_fmtINR(fin.totalPlanExpenses)}</span>
            </div>
            <div class="tp-kpi-card">
              <span class="tp-kpi-label">General Expenses</span>
              <span class="tp-kpi-value" style="color:var(--text);">${_fmtINR(fin.totalGeneralExpenses)}</span>
            </div>
          </div>

          <!-- CHARTS GRID: SVG BURN PACING + SVG DONUT -->
          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(min(300px, 100%), 1fr)); gap:14px; margin-bottom:20px;">
            <!-- DAILY SPEND VS BUDGET BAR CHART -->
            <div style="background:var(--surface-card); border:1px solid var(--border); border-radius:14px; padding:16px;">
              <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                <h4 style="font-size:14px; font-weight:700; color:var(--text); margin:0;">📈 Daily Spend vs Budget</h4>
                <div style="display:flex; align-items:center; gap:8px; font-size:11px;">
                  <span style="display:inline-flex; align-items:center; gap:3px;"><span style="display:inline-block; width:8px; height:8px; background:rgba(234,179,8,0.7); border-radius:2px;"></span> Est</span>
                  <span style="display:inline-flex; align-items:center; gap:3px;"><span style="display:inline-block; width:8px; height:8px; background:#10b981; border-radius:2px;"></span> Actual</span>
                </div>
              </div>
              <svg viewBox="0 0 600 190" style="width:100%; height:auto; display:block; overflow:visible;">
                <!-- Grid Lines -->
                <line x1="${chartLeft}" y1="${chartTop}" x2="${chartRight}" y2="${chartTop}" stroke="${_tpGridColor}" />
                <text x="${chartLeft - 6}" y="${chartTop + 4}" font-size="9" text-anchor="end" fill="${_tpTickColor}">${_fmtINR(maxDayVal)}</text>
                <line x1="${chartLeft}" y1="${yMid}" x2="${chartRight}" y2="${yMid}" stroke="${_tpGridColor}" />
                <text x="${chartLeft - 6}" y="${yMid + 4}" font-size="9" text-anchor="end" fill="${_tpTickColor}">${_fmtINR(midVal)}</text>
                <line x1="${chartLeft}" y1="${chartBottom}" x2="${chartRight}" y2="${chartBottom}" stroke="${_tpAxisColor}" />
                <text x="${chartLeft - 6}" y="${chartBottom + 4}" font-size="9" text-anchor="end" fill="${_tpTickColor}">₹0</text>
                <!-- Daily Cap Dotted Line -->
                ${capLineSvg}
                <!-- Day Bars -->
                ${barsSvg}
              </svg>
            </div>

            <!-- CATEGORY SPENDING DONUT & LEGEND -->
            <div style="background:var(--surface-card); border:1px solid var(--border); border-radius:14px; padding:16px;">
              <h4 style="font-size:14px; font-weight:700; color:var(--text); margin-bottom:12px;">🍩 Spending by Category</h4>
              ${totalActual === 0 ? `
                <div style="text-align:center; padding:36px 12px; color:var(--text-3); font-size:12.5px;">No expenses logged yet to render breakdown.</div>
              ` : `
                <div style="display:flex; align-items:center; gap:18px; flex-wrap:wrap;">
                  <div style="position:relative; width:120px; height:120px; flex-shrink:0;">
                    <svg viewBox="0 0 120 120" style="width:100%; height:100%; transform:rotate(-90deg);">
                      ${donutSlices}
                    </svg>
                    <div style="position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; pointer-events:none;">
                      <span style="font-size:10px; color:var(--text-3); text-transform:uppercase;">Total</span>
                      <strong style="font-size:11.5px; color:var(--text); font-family:var(--font-m);">${_fmtINR(totalActual)}</strong>
                    </div>
                  </div>

                  <div style="flex:1; min-width:160px;" class="space-y-1">
                    ${catEntries.map(([cat, d]) => {
                      const color = catColors[cat] || '#94a3b8';
                      const pct = Math.round((d.actual / totalActual) * 100);
                      return `
                        <div style="display:flex; justify-content:space-between; align-items:center; font-size:12px;">
                          <div style="display:flex; align-items:center; gap:6px;">
                            <span style="display:inline-block; width:8px; height:8px; border-radius:50%; background:${color};"></span>
                            <span style="color:var(--text);">${cat}</span>
                          </div>
                          <span style="font-family:var(--font-m); font-weight:600; color:var(--teal);">${_fmtINR(d.actual)} (${pct}%)</span>
                        </div>
                      `;
                    }).join('')}
                  </div>
                </div>
              `}
            </div>
          </div>

          <!-- FULL PLAN-BY-PLAN EXPENSES & COST BREAKDOWN -->
          <div class="tp-variance-table-wrap">
            <h4 style="font-size:14px; font-weight:700; color:var(--text); margin-bottom:12px;">
              📋 Plan Cost Breakdown
            </h4>
            <table class="tp-table tp-desktop-only-table">
              <thead>
                <tr>
                  <th>Plan Item</th>
                  <th>Day</th>
                  <th>Category</th>
                  <th>Planned Cost</th>
                  <th>Actual Spent</th>
                  <th>Difference</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                ${plans.length === 0 ? `
                  <tr><td colspan="7" style="text-align:center; color:var(--text-3); padding:16px;">No itinerary plan items created yet.</td></tr>
                ` : plans.map(plan => {
                  const pf = window.LM_TripService.getPlanFinancials(plan);
                  let varBadge = '—';
                  if (pf.actualTotal === 0 && pf.estimatedCost > 0) {
                    varBadge = `<span class="tp-variance-chip tp-var-pending">Pending</span>`;
                  } else if (pf.isUnderBudget) {
                    varBadge = `<span class="tp-variance-chip tp-var-under">- ${_fmtINR(pf.variance)}</span>`;
                  } else if (pf.isOverBudget) {
                    varBadge = `<span class="tp-variance-chip tp-var-over">+ ${_fmtINR(Math.abs(pf.variance))}</span>`;
                  } else if (pf.actualTotal > 0) {
                    varBadge = `<span class="tp-variance-chip tp-var-under">Exact</span>`;
                  }

                  return `
                    <tr>
                      <td style="font-weight:600;">${_esc(plan.title)}</td>
                      <td>Day ${plan.dayNumber}</td>
                      <td style="color:var(--teal);">${_esc(plan.category)}</td>
                      <td style="font-family:var(--font-m);">${_fmtINR(pf.estimatedCost)}</td>
                      <td style="font-family:var(--font-m); font-weight:700; color:var(--emerald);">${_fmtINR(pf.actualTotal)}</td>
                      <td>${varBadge}</td>
                      <td><span class="tp-status-pill tp-status-${plan.status || 'planned'}">${_esc(plan.status || 'planned')}</span></td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>

            <div class="tp-mobile-variance-cards">
              ${plans.length === 0 ? `
                <div style="text-align:center; color:var(--text-3); padding:16px; font-size:12.5px;">No itinerary plan items created yet.</div>
              ` : plans.map(plan => {
                const pf = window.LM_TripService.getPlanFinancials(plan);
                let varBadge = '';
                if (pf.actualTotal === 0 && pf.estimatedCost > 0) {
                  varBadge = `<span class="tp-variance-chip tp-var-pending">Pending</span>`;
                } else if (pf.isUnderBudget) {
                  varBadge = `<span class="tp-variance-chip tp-var-under">Saved ${_fmtINR(pf.variance)}</span>`;
                } else if (pf.isOverBudget) {
                  varBadge = `<span class="tp-variance-chip tp-var-over">+${_fmtINR(Math.abs(pf.variance))} over</span>`;
                } else if (pf.actualTotal > 0) {
                  varBadge = `<span class="tp-variance-chip tp-var-under">On Budget</span>`;
                }
                return `
                  <div class="tp-mobile-var-card">
                    <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
                      <div>
                        <div style="font-weight:700; font-size:13.5px; color:var(--text);">${_esc(plan.title)}</div>
                        <div style="font-size:11px; color:var(--text-3); margin-top:2px;">Day ${plan.dayNumber} · ${_esc(plan.category || 'Spot')}</div>
                      </div>
                      <span class="tp-status-pill tp-status-${plan.status || 'planned'}">${_esc(plan.status || 'planned')}</span>
                    </div>
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-top:8px; padding-top:8px; border-top:1px dashed rgba(255,255,255,0.08); font-size:12px;">
                      <span>Est: <strong>${_fmtINR(pf.estimatedCost)}</strong> · Spent: <strong style="color:var(--emerald);">${_fmtINR(pf.actualTotal)}</strong></span>
                      ${varBadge}
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          <!-- GENERAL TRIP EXPENSES -->
          <div style="background:var(--surface-card); border:1px solid var(--border); border-radius:14px; padding:16px; margin-top:20px;">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:12px;">
              <div>
                <h4 style="font-size:14px; font-weight:700; color:var(--text); margin:0;">
                  ⛽ Other Trip Expenses
                </h4>
                <p style="font-size:11.5px; color:var(--text-3); margin:0;">Tolls, snacks, tips, fuel, or general shared costs</p>
              </div>
              <button class="tp-btn-secondary" onclick="window.LM_TripUI.openGeneralExpenseModal('${trip.id}')">
                ＋ Add Expense
              </button>
            </div>

            ${generalExpenses.length === 0 ? `
              <div style="text-align:center; padding:16px; font-size:12px; color:var(--text-3);">No general expenses logged.</div>
            ` : `
              <div class="space-y-1">
                ${generalExpenses.map(e => {
                  const payerName = window.LM_TripService._resolvePersonName(trip, e.paidBy);
                  const splitInfo = window.LM_TripService._formatSplitSummary(trip, e);
                  const dtStamp = _formatDateTimeStamp(e.date, e.time, e.createdAt);
                  return `
                  <div class="tp-expense-log-row">
                    <div class="tp-expense-log-main">
                      <div style="font-size:13px; font-weight:600; color:var(--text); display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                        <span>${_esc(e.title)}</span>
                        ${(e.currency && e.currency !== 'INR' && e.localAmount) ? `<span style="background:rgba(0,240,255,0.1); color:var(--teal); font-size:10px; padding:1px 5px; border-radius:4px; font-weight:600;">${window.LM_TripService.fmtCurrency(e.localAmount, e.currency)}</span>` : ''}
                        ${(e.receiptUrl || e.receiptId) ? `<button type="button" class="tp-receipt-pill" style="border:none; background:rgba(168,85,247,0.18); color:var(--violet); font-size:10px; padding:1px 6px; border-radius:4px; cursor:pointer;" onclick="window.LM_TripUI.openExpenseReceipt('${trip.id}', '${e.id}')">📎 Bill</button>` : ''}
                      </div>
                      <div style="font-size:11px; color:var(--text-3); margin-top:2px;">${_esc(e.category || 'General')} · 📅 ${_esc(dtStamp)} · ${_esc(e.paymentMethod || 'Cash')} · Paid by <strong>${_esc(payerName)}</strong> · ${_esc(splitInfo)}${e.linkedTxId ? ' · 🔗 Linked' : ''}</div>
                    </div>
                    <div class="tp-expense-log-actions">
                      <span style="font-family:var(--font-m); font-weight:700; color:var(--emerald);">${_fmtINR(e.amount)}</span>
                      <button class="tp-icon-btn" title="Edit Expense" onclick="window.LM_TripUI.openGeneralExpenseModal('${trip.id}', '${e.id}')">✏️</button>
                      <button class="tp-icon-btn" style="color:var(--rose);" title="Delete Expense" onclick="window.LM_TripUI.deleteGeneralExpense('${trip.id}', '${e.id}')">🗑️</button>
                    </div>
                  </div>
                `;
                }).join('')}
              </div>
            `}
          </div>
        </div>
      `;
    },

    // ─────────────────────────────────────────────────────────────
    // 7. TAB 5: GROUP BILL SPLIT, COMPANIONS & SETTLEMENTS
    // ─────────────────────────────────────────────────────────────
    setSplitLogFilter: function (filter) {
      this.splitLogFilter = filter || 'all';
      if (this.activeTripId) this.renderTripWorkspace(this.activeTripId);
    },

    setSplitPersonFilter: function (personId) {
      this.splitPersonFilter = (String(this.splitPersonFilter || '') === String(personId || '')) ? null : (personId || null);
      if (this.activeTripId) this.renderTripWorkspace(this.activeTripId);
    },

    resetSettlement: async function (tripId, fromId, toId) {
      if (!(await _tpConfirm('Reset this settlement back to Pending? If it was linked to your central ledger, that transaction will also be reverted.', 'Reset Settlement'))) return;
      await window.LM_TripService.resetSettlementPayment(tripId, fromId, toId);
      if (typeof showToast === 'function') showToast('Settlement reset to pending.', 'info');
      this.renderTripWorkspace(tripId);
    },

    resetAllSettlements: async function (tripId) {
      if (!(await _tpConfirm('Undo all settlements for this trip back to Pending? Any linked ledger entries will be reverted.', 'Undo All Settlements'))) return;
      await window.LM_TripService.resetAllSettlements(tripId);
      if (typeof showToast === 'function') showToast('All settlements reset to pending.', 'info');
      this.renderTripWorkspace(tripId);
    },

    openSplitExpenseModal: function (tripId, existingExpId = null) {
      return this.openGeneralExpenseModal(tripId, existingExpId, { mode: 'split' });
    },

    renderSplitTab: function (trip, container) {
      const persons = trip.persons || [];
      const payments = window.LM_TripService.calculateSettlements(trip.id);
      const allExpenses = window.LM_TripService._collectTripExpenses(trip);
      const personFinMap = {};
      let sumPaid = 0;
      let sumShares = 0;
      persons.forEach(p => {
        const pf = window.LM_TripService.getPersonFinancials(trip.id, p.id);
        personFinMap[p.id] = pf;
        sumPaid += pf.paidTotal;
        sumShares += pf.shareTotal;
      });
      const totalSpend = allExpenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
      const isBalanced = Math.abs(sumPaid - sumShares) <= 0.05 && Math.abs(totalSpend - sumPaid) <= 0.05;
      const pendingTransfers = payments.filter(p => p.status !== 'settled');
      const pendingTotal = pendingTransfers.reduce((s, p) => s + (Number(p.remainingAmount ?? p.amount) || 0), 0);
      const settledTotal = payments.reduce((s, p) => s + (Number(p.settledAmount) || (p.status === 'settled' ? (Number(p.amount) || 0) : 0)), 0);

      const logFilter = this.splitLogFilter || 'all';
      const personFilterId = this.splitPersonFilter && persons.some(p => String(p.id) === String(this.splitPersonFilter))
        ? String(this.splitPersonFilter)
        : null;
      const filterPersonObj = personFilterId ? persons.find(p => String(p.id) === personFilterId) : null;
      const filteredExpenses = allExpenses
        .filter(e => {
          if (logFilter !== 'all' && e.source !== logFilter) return false;
          if (!personFilterId) return true;
          const payerMatch = String(e.paidBy) === personFilterId ||
            (filterPersonObj && String(e.paidBy || '').toLowerCase() === filterPersonObj.name.toLowerCase());
          const sharedMatch = (e.sharedWithIds || []).some(id => String(id) === personFilterId) ||
            (e.splitAmounts && Number(e.splitAmounts[personFilterId] || 0) > 0);
          return payerMatch || sharedMatch;
        })
        .slice()
        .reverse(); // Newest first

      const sourceMeta = {
        general: { label: 'Split / General', cls: 'tp-src-general' },
        plan: { label: 'Plan', cls: 'tp-src-plan' },
        accommodation: { label: 'Stay', cls: 'tp-src-stay' }
      };

      container.innerHTML = `
        <div style="margin-bottom:24px;">
          <!-- HEADER & ACTIONS BAR -->
          <div class="tp-split-header-bar">
            <div>
              <h3 style="font-size:17px; font-weight:700; color:var(--text); margin:0; display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                <span>👥</span> Travel Companions &amp; Bill Splitting
                <span style="font-size:12px; font-weight:600; background:rgba(0,240,255,0.1); color:var(--teal); padding:2px 8px; border-radius:12px;">${persons.length} Travelers</span>
              </h3>
              <p style="font-size:12.5px; color:var(--text-3); margin:3px 0 0;">
                Add split expenses for selected travelers, inspect timestamps &amp; per-person shares, and settle debts with 1-tap UPI
              </p>
            </div>
            <div class="tp-split-header-actions">
              <button class="tp-btn-primary" onclick="window.LM_TripUI.openSplitExpenseModal('${trip.id}')" title="Add a new split expense and select persons to split with">
                <span>＋</span> Add Split Expense
              </button>
              <button class="tp-btn-secondary" onclick="window.LM_TripUI.openAddFriendModal('${trip.id}')" title="Add a new friend or companion to this trip">
                <span>＋</span> Add Friend
              </button>
              <button class="tp-btn-secondary" onclick="window.LM_TripUI.openWhatsAppShareModal('${trip.id}', { mode: 'settlement_only' })" title="Share split details & who needs to pay via WhatsApp or Link">
                <span>💬</span> Share Split
              </button>
              <button class="tp-btn-secondary" onclick="window.LM_TripUI.openPrintableStatementModal('${trip.id}', { focus: 'splits' })" title="View, print or download Split & Debt Settlement PDF">
                <span>📄</span> Split PDF
              </button>
              ${pendingTransfers.length === 0 && payments.length > 0 ? `
                <button class="tp-btn-secondary" onclick="window.LM_TripUI.resetAllSettlements('${trip.id}')" title="Undo all settled transfers back to pending">
                  <span>↩</span> Undo All Settled
                </button>
              ` : `
                <button class="tp-btn-secondary" onclick="window.LM_TripUI.markAllSettled('${trip.id}')" title="Mark all debts settled">
                  <span>✅</span> Mark All Settled
                </button>
              `}
            </div>
          </div>

          <!-- GROUP SPLIT RECONCILIATION STRIP -->
          <div class="tp-kpi-grid" style="grid-template-columns:repeat(auto-fit, minmax(min(155px, 100%), 1fr)); margin-bottom:20px;">
            <div class="tp-kpi-card">
              <span class="tp-kpi-label">Logged Spend</span>
              <span class="tp-kpi-value" style="color:var(--teal); font-size:16px;">${_fmtINR(totalSpend)}</span>
              <span class="tp-kpi-sub">${allExpenses.length} expense(s) logged</span>
            </div>
            <div class="tp-kpi-card">
              <span class="tp-kpi-label">Total Paid Sum</span>
              <span class="tp-kpi-value" style="color:var(--emerald); font-size:16px;">${_fmtINR(sumPaid)}</span>
              <span class="tp-kpi-sub">Sum across travelers</span>
            </div>
            <div class="tp-kpi-card">
              <span class="tp-kpi-label">Split Shares Sum</span>
              <span class="tp-kpi-value" style="color:var(--text); font-size:16px;">${_fmtINR(sumShares)}</span>
              <span class="tp-kpi-sub" style="color:${isBalanced ? 'var(--emerald)' : 'var(--amber)'};">${isBalanced ? '✅ Math balanced' : '⚠️ Check unassigned payer'}</span>
            </div>
            <div class="tp-kpi-card">
              <span class="tp-kpi-label">Pending to Settle</span>
              <span class="tp-kpi-value" style="color:${pendingTotal > 0 ? 'var(--amber, #f59e0b)' : 'var(--emerald)'}; font-size:16px;">${_fmtINR(pendingTotal)}</span>
              <span class="tp-kpi-sub">${pendingTransfers.length} pending${settledTotal > 0.01 ? ` · ${_fmtINR(settledTotal)} settled` : ''}</span>
            </div>
          </div>

          <!-- COMPANIONS DIRECTORY GRID -->
          <div style="margin-bottom:28px;">
            <div style="font-size:13px; font-weight:700; color:var(--text-2); margin-bottom:10px; text-transform:uppercase; letter-spacing:0.5px;">
              Traveler Directory &amp; Personal Balances
            </div>

            ${persons.length === 0 ? `
              <div style="text-align:center; padding:32px; background:var(--surface-card); border:1px dashed var(--border); border-radius:12px;">
                <div style="font-size:32px; margin-bottom:8px;">👥</div>
                <div style="font-size:14px; font-weight:600; color:var(--text);">No companions added yet</div>
                <div style="font-size:12px; color:var(--text-3); margin-top:4px;">Add your travel buddies with their WhatsApp phone &amp; UPI ID for 1-click settlement reminders.</div>
                <button class="tp-btn-primary" style="margin-top:12px;" onclick="window.LM_TripUI.openAddFriendModal('${trip.id}')">＋ Add First Friend</button>
              </div>
            ` : `
              <div class="tp-friends-grid">
                ${persons.map(p => {
                  const pf = personFinMap[p.id] || window.LM_TripService.getPersonFinancials(trip.id, p.id);
                  const isMainUser = p.isMainUser || p.id === 'p_me' || p.id === 'user_self';
                  
                  let balanceBadge = '';
                  if (pf.isOwed) {
                    balanceBadge = `<span class="tp-balance-pill gets-back" title="Gets back from group">+${_fmtINR(pf.netBalance)} (Gets back)</span>`;
                  } else if (pf.owes) {
                    balanceBadge = `<span class="tp-balance-pill owes-group" title="Owes the group">-${_fmtINR(Math.abs(pf.netBalance))} (Owes group)</span>`;
                  } else {
                    balanceBadge = `<span class="tp-balance-pill settled" title="Even / Settled">₹0 (Settled)</span>`;
                  }
                  const settledParts = [
                    pf.settledPaid > 0.01 ? `Settled paid ${_fmtINR(pf.settledPaid)}` : '',
                    pf.settledReceived > 0.01 ? `Collected ${_fmtINR(pf.settledReceived)}` : ''
                  ].filter(Boolean).join(' · ');

                  const isFilterActive = personFilterId === String(p.id);

                  return `
                    <div class="tp-friend-card ${isFilterActive ? 'active-filter' : ''}" onclick="window.LM_TripUI.setSplitPersonFilter('${_esc(p.id)}')" title="Tap to filter expenses for ${_esc(p.name)}">
                      <div class="tp-friend-top">
                        <div class="tp-friend-info">
                          <div class="tp-friend-avatar">${_esc(p.avatarEmoji || '👤')}</div>
                          <div style="min-width:0;">
                            <div class="tp-friend-name">
                              <span style="overflow:hidden; text-overflow:ellipsis;">${_esc(p.name)}</span>
                              ${isMainUser ? `<span class="tp-me-tag">You</span>` : ''}
                            </div>
                            <div class="tp-friend-contact-row">
                              ${p.phone ? `<span class="tp-contact-chip">📱 ${_esc(p.phone)}</span>` : ''}
                              ${p.upiId ? `<span class="tp-contact-chip tp-upi-chip">⚡ ${_esc(p.upiId)}</span>` : ''}
                              ${(p.defaultShare && p.defaultShare !== 1) ? `<span class="tp-contact-chip">⚖️ ${p.defaultShare}x share</span>` : ''}
                            </div>
                          </div>
                        </div>
                        <div class="tp-friend-card-actions" onclick="event.stopPropagation()">
                          <button class="tp-icon-btn" title="Edit companion info" onclick="window.LM_TripUI.openAddFriendModal('${trip.id}', '${p.id}')">✏️</button>
                          ${!isMainUser ? `
                            <button class="tp-icon-btn" title="Remove companion" onclick="window.LM_TripUI.deleteFriend('${trip.id}', '${p.id}')" style="color:var(--rose);">🗑️</button>
                          ` : ''}
                        </div>
                      </div>

                      <div class="tp-friend-financials">
                        <div class="tp-friend-fin-col">
                          <span class="tp-fin-label">Paid</span>
                          <span class="tp-fin-val" style="color:var(--emerald);">${_fmtINR(pf.paidTotal)}</span>
                        </div>
                        <div class="tp-friend-fin-col">
                          <span class="tp-fin-label">Share</span>
                          <span class="tp-fin-val" style="color:var(--text);">${_fmtINR(pf.shareTotal)}</span>
                        </div>
                        <div class="tp-friend-fin-col tp-friend-net-col">
                          <span class="tp-fin-label">Net Balance</span>
                          ${balanceBadge}
                        </div>
                        ${settledParts ? `<div class="tp-friend-settled-note">✓ ${_esc(settledParts)}</div>` : ''}
                      </div>

                      <div class="tp-friend-footer" onclick="event.stopPropagation()">
                        <button class="tp-btn-wa-remind" onclick="window.LM_TripUI.sendFriendSettlementWhatsApp('${trip.id}', '${p.id}')" title="Send personalized WhatsApp balance summary & UPI link">
                          <span>💬</span> WhatsApp Reminder
                        </button>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            `}
          </div>

          <!-- OPTIMIZED DEBT SETTLEMENTS (MINIMUM CASH FLOW) -->
          <div style="margin-bottom:28px;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; flex-wrap:wrap; gap:8px;">
              <div>
                <h4 style="font-size:14px; font-weight:700; color:var(--text); margin:0;">⚡ Who Needs to Pay Whom (Debt Settlements)</h4>
                <p style="font-size:11.5px; color:var(--text-3); margin:2px 0 0;">Minimum cash-flow transfers showing exact payer, payee, UPI details &amp; remaining balances</p>
              </div>
              ${payments.length > 0 ? `
                <div class="tp-settlement-summary-strip">
                  <span style="color:${pendingTransfers.length > 0 ? 'var(--amber, #f59e0b)' : 'var(--emerald)'}; font-weight:700;">
                    ${pendingTransfers.length > 0 ? `⏳ ${pendingTransfers.length} Pending (${_fmtINR(pendingTotal)})` : '✅ All Settled'}
                  </span>
                  ${payments.filter(x => x.status === 'settled').length > 0 ? `
                    <span style="color:var(--text-3);">·</span>
                    <span style="color:var(--emerald); font-weight:600;">✅ ${payments.filter(x => x.status === 'settled').length} Confirmed</span>
                  ` : ''}
                </div>
              ` : ''}
            </div>

            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(min(300px, 100%), 1fr)); gap:12px;">
              ${payments.length === 0 ? `
                <div style="grid-column:1/-1; text-align:center; padding:32px; background:var(--surface-card); border-radius:12px; color:var(--text-3); font-size:13px;">
                  🎉 All balances are settled or no shared expenses logged yet!
                </div>
              ` : payments.map(p => {
                const isSettled = p.status === 'settled';
                const isPartial = p.status === 'partial';
                const payAmt = isPartial ? p.remainingAmount : p.amount;
                const fromKey = p.fromId || p.from;
                const toKey = p.toId || p.to;
                const fromPersonObj = (trip.persons || []).find(x => String(x.id) === String(fromKey) || x.name === fromKey);
                const toPersonObj = (trip.persons || []).find(x => String(x.id) === String(toKey) || x.name === toKey);
                const isMainReceiver = Boolean(toPersonObj?.isMainUser || toKey === 'p_me' || toKey === 'user_self');
                const isMainPayer = Boolean(fromPersonObj?.isMainUser || fromKey === 'p_me' || fromKey === 'user_self');
                const upiUrl = window.LM_TripService.getUpiIntentUrl(trip.id, toKey, payAmt, trip.name, p.fromName);
                const statusPillCls = isSettled ? 'settled' : (isPartial ? 'partial' : 'pending');
                const statusPillLabel = isSettled
                  ? 'SETTLED'
                  : (isPartial
                    ? (isMainReceiver ? 'PARTIAL COLLECTED' : 'PARTIAL PAID')
                    : (isMainReceiver ? 'TO COLLECT' : (isMainPayer ? 'YOU OWE' : 'NEEDS TO PAY')));
                const settledPct = p.amount > 0 ? Math.min(100, Math.round((Number(p.settledAmount || 0) / p.amount) * 100)) : 0;
                const instList = Array.isArray(p.payments) ? p.payments : [];
                const instHtml = instList.length > 0 ? `
                  <div class="tp-settlement-installments">
                    ${instList.map(inst => `
                      <span class="tp-settle-inst-chip">
                        <span>✓ ${_fmtINR(inst.amount)} · ${_esc(inst.mode || 'UPI')}${inst.date ? ` · ${_esc(inst.date)}` : ''}</span>
                        <button type="button" onclick="window.LM_TripUI.deleteSettlementInstallment('${trip.id}', '${_esc(fromKey)}', '${_esc(toKey)}', '${_esc(inst.id)}')" title="Undo this entry">×</button>
                      </span>
                    `).join('')}
                  </div>
                ` : '';

                const partialBtnLabel = isMainReceiver ? '🪙 Part Collect' : '🪙 Part Pay';
                const fullBtnLabel = isPartial
                  ? (isMainReceiver ? `✅ Collect Bal (${_fmtINR(payAmt)})` : `✅ Pay Bal (${_fmtINR(payAmt)})`)
                  : (isMainReceiver ? '✅ Collect Full' : '✅ Mark Full Paid');

                return `
                  <div class="tp-settlement-card ${statusPillCls}">
                    <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:6px; gap:8px;">
                      <div style="min-width:0;">
                        <span class="tp-settlement-status-pill ${statusPillCls}">${statusPillLabel}</span>
                        <div style="font-size:13.5px; font-weight:700; color:var(--text); margin-top:5px;">
                          ${_esc(p.fromName)} <span style="color:var(--text-3); font-weight:500;">${isSettled ? 'paid' : (isMainReceiver ? 'owes' : 'needs to pay')}</span> <span style="color:var(--teal);">${_esc(p.toName)}</span>
                        </div>
                        ${(p.toUpiId || p.toPhone) && !isSettled ? `
                          <div style="font-size:11px; color:var(--text-3); margin-top:3px; display:flex; gap:8px; flex-wrap:wrap;">
                            ${p.toUpiId ? `<span>⚡ ${_esc(p.toUpiId)}</span>` : ''}
                            ${p.toPhone ? `<span>📱 ${_esc(p.toPhone)}</span>` : ''}
                          </div>
                        ` : ''}
                      </div>
                      <div style="text-align:right; flex-shrink:0;">
                        <div style="font-family:var(--font-m); font-size:16px; font-weight:800; color:${isSettled ? 'var(--emerald)' : 'var(--teal)'};">
                          ${isSettled ? _fmtINR(p.amount) : _fmtINR(payAmt)}
                        </div>
                        ${isPartial ? `<div style="font-size:10.5px; color:var(--text-3);">left of ${_fmtINR(p.amount)} · ${_fmtINR(p.settledAmount)} done</div>` : (isSettled ? `<div style="font-size:10.5px; color:var(--emerald);">Full settled</div>` : '')}
                      </div>
                    </div>

                    ${isPartial ? `
                      <div class="tp-settlement-prog-wrap">
                        <div class="tp-settlement-prog">
                          <div class="tp-settlement-prog-fill" style="width:${settledPct}%;"></div>
                        </div>
                        <span class="tp-settlement-prog-txt">${settledPct}% ${isMainReceiver ? 'collected' : 'paid'}</span>
                      </div>
                    ` : ''}

                    ${instHtml}

                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-top:10px; padding-top:8px; border-top:1px dashed rgba(255,255,255,0.08);">
                      ${isSettled ? `
                        <span style="font-size:11.5px; font-weight:700; color:var(--emerald);">
                          ✅ Confirmed Settled${p.settledAt ? ` · ${_esc(_formatDateTimeStamp('', '', p.settledAt))}` : ''}
                        </span>
                        <button type="button" class="tp-btn-secondary" style="padding:3px 8px; font-size:10.5px;" onclick="window.LM_TripUI.resetSettlement('${trip.id}', '${_esc(fromKey)}', '${_esc(toKey)}')">
                          ↩ Undo
                        </button>
                      ` : `
                        <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
                          ${upiUrl ? `
                            <a href="${upiUrl}" class="tp-btn-primary" style="padding:5px 10px; font-size:11px; text-decoration:none; display:inline-flex; align-items:center; gap:4px;">
                              ⚡ Pay UPI
                            </a>
                          ` : `
                            <button type="button" class="tp-btn-secondary" style="padding:5px 10px; font-size:11px; color:var(--teal);" onclick="window.LM_TripUI.openAddFriendModal('${trip.id}', '${_esc(toKey)}')" title="Add ${_esc(p.toName)}'s UPI ID to enable 1-tap payments">
                              ＋ Add UPI ID
                            </button>
                          `}
                          <button type="button" class="tp-btn-secondary" style="padding:5px 8px; font-size:11px;" onclick="window.LM_TripUI.openUpiQrModal('${_esc(p.fromName)}', '${_esc(p.toName)}', ${payAmt}, '${_esc(trip.name)}', '${trip.id}', '${_esc(toKey)}')">
                            📱 QR
                          </button>
                          <button type="button" class="tp-btn-secondary" style="padding:5px 8px; font-size:11px;" onclick="window.LM_TripUI.sendFriendSettlementWhatsApp('${trip.id}', '${_esc(fromKey)}')" title="Send reminder to ${_esc(p.fromName)}">
                            💬 Remind
                          </button>
                        </div>
                        <div class="tp-settlement-actions-col">
                          <button type="button" class="tp-btn-partial" onclick="window.LM_TripUI.openPartialSettlementModal('${trip.id}', '${_esc(fromKey)}', '${_esc(toKey)}')" title="Record a partial payment or collection">
                            ${partialBtnLabel}
                          </button>
                          <button type="button" class="tp-btn-secondary" style="padding:5px 10px; font-size:11px; font-weight:700;" onclick="window.LM_TripUI.openPartialSettlementModal('${trip.id}', '${_esc(fromKey)}', '${_esc(toKey)}', { fullMode: true })">
                            ${fullBtnLabel}
                          </button>
                          ${isPartial ? `
                            <button type="button" class="tp-btn-secondary" style="padding:5px 8px; font-size:10.5px;" onclick="window.LM_TripUI.resetSettlement('${trip.id}', '${_esc(fromKey)}', '${_esc(toKey)}')" title="Reset all partial entries">
                              ↩
                            </button>
                          ` : ''}
                        </div>
                      `}
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          <!-- LOGGED PAYMENTS & SPLIT HISTORY -->
          <div class="tp-split-log-wrap">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:12px;">
              <div>
                <h4 style="font-size:14px; font-weight:700; color:var(--text); margin:0;">🧾 Logged Payments &amp; Split Breakdown (${allExpenses.length})</h4>
                <p style="font-size:11.5px; color:var(--text-3); margin:2px 0 0;">Every logged expense with date, timestamp, payer &amp; individual split shares</p>
              </div>
              <button class="tp-btn-secondary" onclick="window.LM_TripUI.openSplitExpenseModal('${trip.id}')">
                ＋ Add Split Expense
              </button>
            </div>

            ${allExpenses.length > 0 ? `
              <div class="tp-filter-pills-group" style="margin-bottom:12px;">
                <button type="button" class="tp-filter-pill ${logFilter === 'all' ? 'active' : ''}" onclick="window.LM_TripUI.setSplitLogFilter('all')">All (${allExpenses.length})</button>
                <button type="button" class="tp-filter-pill ${logFilter === 'general' ? 'active' : ''}" onclick="window.LM_TripUI.setSplitLogFilter('general')">Split / General (${allExpenses.filter(e => e.source === 'general').length})</button>
                <button type="button" class="tp-filter-pill ${logFilter === 'plan' ? 'active' : ''}" onclick="window.LM_TripUI.setSplitLogFilter('plan')">Plans (${allExpenses.filter(e => e.source === 'plan').length})</button>
                <button type="button" class="tp-filter-pill ${logFilter === 'accommodation' ? 'active' : ''}" onclick="window.LM_TripUI.setSplitLogFilter('accommodation')">Stays (${allExpenses.filter(e => e.source === 'accommodation').length})</button>
              </div>
            ` : ''}

            ${filterPersonObj ? `
              <div class="tp-person-filter-banner">
                <span>👤 Filtered by ${_esc(filterPersonObj.name)}</span>
                <button type="button" onclick="window.LM_TripUI.setSplitPersonFilter('${_esc(filterPersonObj.id)}')" title="Clear person filter">×</button>
              </div>
            ` : ''}

            ${filteredExpenses.length === 0 ? `
              <div style="text-align:center; padding:28px 16px; border:1px dashed var(--border); border-radius:12px; color:var(--text-3); font-size:12.5px;">
                <div style="margin-bottom:10px;">No split expenses logged in this view yet.</div>
                <button class="tp-btn-primary" onclick="window.LM_TripUI.openSplitExpenseModal('${trip.id}')">＋ Add First Split Expense</button>
              </div>
            ` : `
              <div class="space-y-2">
                ${filteredExpenses.map(e => {
                  const dtStamp = _formatDateTimeStamp(e.date, e.time, e.createdAt);
                  const src = sourceMeta[e.source] || sourceMeta.general;
                  const splitChips = Object.entries(e.splitAmounts || {})
                    .filter(([, val]) => Number(val) > 0)
                    .map(([pid, val]) => `<span class="tp-split-person-chip">${_esc(window.LM_TripService._resolvePersonName(trip, pid))}: ${_fmtINR(val)}</span>`)
                    .join('');
                  const editCall = e.source === 'plan'
                    ? `window.LM_TripUI.openPlanExpenseModal('${trip.id}', '${e.sourceId}', '${e.id}')`
                    : (e.source === 'accommodation'
                      ? `window.LM_TripUI.openStayExpenseModal('${trip.id}', '${e.sourceId}', '${e.id}')`
                      : `window.LM_TripUI.openSplitExpenseModal('${trip.id}', '${e.id}')`);
                  const delCall = e.source === 'plan'
                    ? `window.LM_TripUI.deletePlanExpense('${trip.id}', '${e.sourceId}', '${e.id}')`
                    : (e.source === 'accommodation'
                      ? `window.LM_TripUI.deleteStayExpense('${trip.id}', '${e.sourceId}', '${e.id}')`
                      : `window.LM_TripUI.deleteGeneralExpense('${trip.id}', '${e.id}')`);

                  return `
                    <div class="tp-expense-log-row">
                      <div class="tp-expense-log-main">
                        <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                          <span style="font-size:13.5px; font-weight:700; color:var(--text);">${_esc(e.title)}</span>
                          <span class="tp-source-pill ${src.cls}">${src.label}</span>
                          <span class="tp-meta-tag" style="font-size:10px; padding:1px 6px;">${_esc(e.category)}</span>
                          ${(e.currency && e.currency !== 'INR' && e.localAmount) ? `<span style="background:rgba(0,240,255,0.1); color:var(--teal); font-size:10px; padding:1px 5px; border-radius:4px; font-weight:600;">${window.LM_TripService.fmtCurrency(e.localAmount, e.currency)}</span>` : ''}
                          ${e.hasReceipt ? `<button type="button" class="tp-receipt-pill" style="border:none; background:rgba(168,85,247,0.18); color:var(--violet); font-size:10px; padding:1px 6px; border-radius:4px; cursor:pointer;" onclick="window.LM_TripUI.openExpenseReceipt('${trip.id}', '${e.id}')">📎 Bill</button>` : ''}
                        </div>
                        <div style="font-size:11.5px; color:var(--text-3); margin-top:4px; display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                          <span>📅 ${_esc(dtStamp)}</span>
                          <span>·</span>
                          <span>💳 ${_esc(e.paymentMethod)}</span>
                          <span>·</span>
                          <span>Paid by <strong style="color:var(--text-2);">${_esc(e.paidByName)}</strong></span>
                          ${e.linkedTxId ? '<span>· 🔗 Linked</span>' : ''}
                        </div>
                        <div style="margin-top:6px; display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
                          <span style="font-size:10.5px; color:var(--text-3); text-transform:uppercase; font-weight:700;">${_esc(e.splitType || 'equal')}:</span>
                          ${splitChips || `<span style="font-size:11px; color:var(--text-3);">${_esc(e.splitSummary)}</span>`}
                        </div>
                      </div>
                      <div class="tp-expense-log-actions">
                        <span style="font-family:var(--font-m); font-size:14.5px; font-weight:700; color:var(--emerald);">${_fmtINR(e.amount)}</span>
                        <button class="tp-icon-btn" title="Edit Expense" onclick="${editCall}">✏️</button>
                        <button class="tp-icon-btn" style="color:var(--rose);" title="Delete Expense" onclick="${delCall}">🗑️</button>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            `}
          </div>
        </div>
      `;
    },

    // ─────────────────────────────────────────────────────────────
    // 7.1 TRAVEL COMPANION (FRIEND) MANAGEMENT
    // ─────────────────────────────────────────────────────────────
    openAddFriendModal: function (tripId, existingPersonId = null, refreshExpensePrefix = null) {
      const trip = window.LM_TripService.getTrip(tripId);
      if (!trip) return;

      const existing = existingPersonId ? (trip.persons || []).find(p => p.id === existingPersonId) : null;
      const modal = document.createElement('div');
      modal.className = 'modal-overlay';
      modal.id = 'tp_friendModalOverlay';
      modal.style.zIndex = '100000';

      modal.innerHTML = `
        <div class="modal tp-modal-box" style="max-width:440px; width:92vw; max-height:90vh; display:flex; flex-direction:column;">
          <div class="modal-header">
            <h3 class="modal-title font-bold text-lg">${existing ? '✏️ Edit Travel Companion' : '👥 Add Travel Companion'}</h3>
            <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">×</button>
          </div>
          <div class="modal-body space-y-3 tp-modal-scroll-body" style="padding:16px;">
            <div class="tp-modal-grid-avatar">
              <div>
                <label class="text-xs font-semibold text-muted">Friend Name *</label>
                <input id="tp_friend_name" placeholder="e.g. Rahul Sharma" value="${_esc(existing?.name || '')}" class="form-input w-full" autofocus />
              </div>
              <div>
                <label class="text-xs font-semibold text-muted">Avatar</label>
                <input id="tp_friend_emoji" placeholder="👤" value="${_esc(existing?.avatarEmoji || '👤')}" class="form-input w-full text-center" />
              </div>
            </div>

            <div>
              <label class="text-xs font-semibold text-muted">WhatsApp Phone Number</label>
              <input id="tp_friend_phone" placeholder="e.g. +91 98765 43210" value="${_esc(existing?.phone || '')}" class="form-input w-full" />
              <div style="font-size:11px; color:var(--text-3); margin-top:2px;">Used for 1-click WhatsApp balance reminders</div>
            </div>

            <div>
              <label class="text-xs font-semibold text-muted">UPI ID / VPA (Optional)</label>
              <input id="tp_friend_upi" placeholder="e.g. rahul@oksbi" value="${_esc(existing?.upiId || '')}" class="form-input w-full" />
              <div style="font-size:11px; color:var(--text-3); margin-top:2px;">Enables 1-tap "Pay UPI" direct payment deep-links</div>
            </div>

            <div>
              <label class="text-xs font-semibold text-muted">Default Share Weight (Ratio)</label>
              <input type="number" step="0.1" id="tp_friend_share" placeholder="1.0" value="${existing?.defaultShare || 1}" class="form-input w-full" />
              <div style="font-size:11px; color:var(--text-3); margin-top:2px;">e.g. 1.0 for normal share, 0.5 for child or half share</div>
            </div>

            <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:16px;">
              <button type="button" class="tp-btn-secondary" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
              <button type="button" class="tp-btn-primary" onclick="window.LM_TripUI.saveFriend('${trip.id}', ${existingPersonId ? `'${existingPersonId}'` : 'null'}, ${refreshExpensePrefix ? `'${refreshExpensePrefix}'` : 'null'})">
                ${existing ? 'Save Changes' : 'Add Companion'}
              </button>
            </div>
          </div>
        </div>
      `;

      document.body.appendChild(modal);
      setTimeout(() => modal.classList.add('show'), 10);
    },

    saveFriend: async function (tripId, existingPersonId = null, refreshExpensePrefix = null) {
      const name = (document.getElementById('tp_friend_name')?.value || '').trim();
      const avatarEmoji = (document.getElementById('tp_friend_emoji')?.value || '👤').trim();
      const phone = (document.getElementById('tp_friend_phone')?.value || '').trim();
      const upiId = (document.getElementById('tp_friend_upi')?.value || '').trim();
      const defaultShare = Number(document.getElementById('tp_friend_share')?.value) || 1;

      if (!name) {
        if (typeof showToast === 'function') showToast('Please enter a friend name', 'error');
        const inp = document.getElementById('tp_friend_name');
        if (inp) inp.focus();
        return;
      }

      if (existingPersonId) {
        await window.LM_TripService.updatePerson(tripId, existingPersonId, {
          name, avatarEmoji, phone, upiId, defaultShare
        });
        if (typeof showToast === 'function') showToast(`Updated ${name}!`, 'success');
      } else {
        await window.LM_TripService.addPerson(tripId, {
          name, avatarEmoji, phone, upiId, defaultShare
        });
        if (typeof showToast === 'function') showToast(`Added ${name} to travelers! 🎉`, 'success');
      }

      document.getElementById('tp_friendModalOverlay')?.remove();

      if (refreshExpensePrefix) {
        this._refreshExpenseModalMembers(tripId, refreshExpensePrefix);
      } else {
        this.renderTripWorkspace(tripId);
      }
    },

    deleteFriend: async function (tripId, personId) {
      const trip = window.LM_TripService.getTrip(tripId);
      const person = (trip?.persons || []).find(p => p.id === personId);
      if (!(await _tpConfirm(`Remove "${person?.name || 'companion'}" from this trip?`, 'Remove Traveler'))) return;

      try {
        await window.LM_TripService.deletePerson(tripId, personId);
        if (typeof showToast === 'function') showToast('Companion removed.', 'info');
        this.renderTripWorkspace(tripId);
      } catch (err) {
        if (typeof showToast === 'function') showToast(err.message || 'Could not delete companion.', 'error');
      }
    },

    _buildWhatsAppUrl: function (phone, msg) {
      let cleanPhone = (phone || '').replace(/[^0-9]/g, '');
      if (cleanPhone.length === 10) cleanPhone = '91' + cleanPhone;
      const base = cleanPhone ? `https://wa.me/${cleanPhone}?text=` : 'https://wa.me/?text=';
      return `${base}${encodeURIComponent(String(msg || '').substring(0, 12000))}`;
    },

    sendFriendSettlementWhatsApp: function (tripId, personId) {
      const msg = window.LM_TripService.generatePersonSettlementWhatsAppMessage(tripId, personId);
      if (!msg) {
        _tpNotify('Could not generate settlement reminder.');
        return;
      }
      const trip = window.LM_TripService.getTrip(tripId);
      const person = (trip?.persons || []).find(p => String(p.id) === String(personId));
      const waUrl = this._buildWhatsAppUrl(person?.phone || '', msg);
      window.open(waUrl, '_blank', 'noopener,noreferrer');
    },

    _refreshExpenseModalMembers: function (tripId, prefix) {
      const trip = window.LM_TripService.getTrip(tripId);
      if (!trip) return;

      // Refresh "Paid By" select dropdown
      const paidBySelect = document.getElementById(`${prefix}_paidby`);
      if (paidBySelect) {
        const curVal = paidBySelect.value;
        paidBySelect.innerHTML = (trip.persons || []).map(p => `
          <option value="${p.id}" ${p.id === curVal ? 'selected' : ''}>${_esc(p.name)}</option>
        `).join('');
      }

      // Refresh split members checkboxes container
      const container = document.getElementById(`${prefix}_split_members_container`);
      if (container) {
        // preserve checked states of existing members
        const checkedMap = {};
        container.querySelectorAll('.tp-split-member-check').forEach(chk => {
          checkedMap[chk.value] = chk.checked;
        });
        const customValues = {};
        container.querySelectorAll('.tp-split-custom-input').forEach(inp => {
          customValues[inp.dataset.person] = inp.value;
        });

        const mode = document.getElementById(`${prefix}_split_mode`)?.value || 'equal';

        container.innerHTML = (trip.persons || []).map(p => {
          const isChecked = checkedMap[p.id] !== undefined ? checkedMap[p.id] : true;
          const customVal = customValues[p.id] || '';
          const isMain = p.isMainUser || p.id === 'p_me' || p.id === 'user_self';
          return `
            <div class="tp-split-member-row">
              <label class="tp-split-member-label">
                <input type="checkbox" class="tp-split-member-check" value="${p.id}" ${isChecked ? 'checked' : ''} onchange="window.LM_TripUI._updateSplitBreakdown('${prefix}')" />
                <span class="tp-split-member-name">${_esc(p.name)}${isMain ? ' <em style="font-style:normal; font-size:10px; color:var(--teal);">(You)</em>' : ''}</span>
              </label>
              <div class="tp-split-right-group">
                <div class="tp-split-input-wrap" style="display:${(mode === 'exact' || mode === 'shares') ? 'block' : 'none'};">
                  <input type="number" step="0.01" min="0" class="tp-split-custom-input form-input" data-person="${p.id}" data-default-share="${p.defaultShare || 1}" value="${customVal}" placeholder="${mode === 'exact' ? '₹ amt' : 'shares'}" ${!isChecked ? 'disabled' : ''} oninput="window.LM_TripUI._updateSplitBreakdown('${prefix}')" />
                </div>
                <span class="tp-split-computed-val text-xs text-muted font-mono">₹0</span>
              </div>
            </div>
          `;
        }).join('');

        this._updateSplitBreakdown(prefix);
      }
    },

    // ─────────────────────────────────────────────────────────────
    // 8. INTERACTIVE MODALS & CRUD FORMS
    // ─────────────────────────────────────────────────────────────
    openAddTripModal: function (existingTripId = null) {
      const existing = existingTripId ? window.LM_TripService.getTrip(existingTripId) : null;
      const vehicles = (window.LM_VehicleService && typeof window.LM_VehicleService.getVehicles === 'function') ? (window.LM_VehicleService.getVehicles() || []) : [];
      const currencies = window.LM_TripService.SUPPORTED_CURRENCIES || ['INR', 'USD', 'EUR', 'GBP', 'AED', 'THB', 'SGD', 'JPY', 'IDR', 'CAD', 'AUD', 'CHF'];

      const modal = document.createElement('div');
      modal.className = 'modal-overlay';
      modal.id = 'tp_tripModalOverlay';
      modal.style.zIndex = '99999';

      const hasAdvancedTripOpts = Boolean(
        (existing?.currency && existing.currency !== 'INR') ||
        existing?.vehicleId ||
        existing?.startOdometer !== null && existing?.startOdometer !== undefined ||
        existing?.endOdometer !== null && existing?.endOdometer !== undefined ||
        (existing?.status && existing.status !== 'planning') ||
        existing?.notes
      );

      modal.innerHTML = `
        <div class="modal tp-modal-box" style="max-width:540px; width:94vw; max-height:90vh; display:flex; flex-direction:column;">
          <div class="modal-header">
            <h3 class="modal-title font-bold text-lg">${existing ? '✏️ Edit Trip' : '✈️ Plan New Trip'}</h3>
            <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">×</button>
          </div>
          <div class="modal-body space-y-3 tp-modal-scroll-body" style="padding:16px;">
            <div>
              <label class="text-xs font-semibold text-muted">Trip Name *</label>
              <input id="tp_form_name" placeholder="e.g. Goa Monsoon Getaway" value="${_esc(existing?.name || '')}" class="form-input w-full" />
            </div>

            <div class="tp-modal-grid-2-wide">
              <div>
                <label class="text-xs font-semibold text-muted">Destination</label>
                <input id="tp_form_dest" placeholder="e.g. North Goa, India" value="${_esc(existing?.destination || '')}" class="form-input w-full" />
              </div>
              <div>
                <label class="text-xs font-semibold text-muted">Cover Icon</label>
                <input id="tp_form_emoji" placeholder="🏖️" value="${_esc(existing?.coverEmoji || '✈️')}" class="form-input w-full text-center" />
              </div>
            </div>

            <div class="tp-modal-grid-2">
              <div>
                <label class="text-xs font-semibold text-muted">Start Date</label>
                <input type="date" id="tp_form_start" value="${existing?.startDate || ''}" class="form-input w-full" />
              </div>
              <div>
                <label class="text-xs font-semibold text-muted">End Date</label>
                <input type="date" id="tp_form_end" value="${existing?.endDate || ''}" class="form-input w-full" />
              </div>
            </div>

            <div class="tp-modal-grid-2">
              <div>
                <label class="text-xs font-semibold text-muted">Travel Mode</label>
                <select id="tp_form_mode" class="form-input w-full">
                  <option value="car" ${existing?.travelMode === 'car' ? 'selected' : ''}>🚗 Car / Roadtrip</option>
                  <option value="bike" ${existing?.travelMode === 'bike' ? 'selected' : ''}>🏍️ Motorcycle</option>
                  <option value="flight" ${existing?.travelMode === 'flight' ? 'selected' : ''}>✈️ Flight</option>
                  <option value="train" ${existing?.travelMode === 'train' ? 'selected' : ''}>🚆 Train</option>
                  <option value="bus" ${existing?.travelMode === 'bus' ? 'selected' : ''}>🚌 Bus</option>
                  <option value="mixed" ${existing?.travelMode === 'mixed' ? 'selected' : ''}>🗺️ Mixed Mode</option>
                </select>
              </div>
              <div>
                <label class="text-xs font-semibold text-muted">Total Budget (₹)</label>
                <input type="number" id="tp_form_budget" placeholder="e.g. 40000" value="${existing?.budgetCap || ''}" class="form-input w-full" />
              </div>
            </div>

            <div>
              <label class="text-xs font-semibold text-muted">Travelers (for bill splitting)</label>
              <div id="tp_form_persons" class="space-y-2 mb-2"></div>
              <button type="button" class="tp-btn-secondary" style="font-size:11.5px; padding:4px 10px;" onclick="window.LM_TripUI._addPersonRow()">+ Add Traveler</button>
            </div>

            <details class="tp-optional-details" ${hasAdvancedTripOpts ? 'open' : ''}>
              <summary class="tp-optional-summary">⚙️ More Options (Currency, Status, Vehicle, Notes)</summary>
              <div class="space-y-3" style="margin-top:10px;">
                <div class="tp-modal-grid-2">
                  <div>
                    <label class="text-xs font-semibold text-muted">Trip Status</label>
                    <select id="tp_form_status" class="form-input w-full">
                      <option value="planning" ${existing?.status === 'planning' ? 'selected' : ''}>Planning</option>
                      <option value="booked" ${existing?.status === 'booked' ? 'selected' : ''}>Booked / Ready</option>
                      <option value="ongoing" ${existing?.status === 'ongoing' ? 'selected' : ''}>Ongoing</option>
                      <option value="completed" ${existing?.status === 'completed' ? 'selected' : ''}>Completed</option>
                      <option value="wishlist" ${existing?.status === 'wishlist' ? 'selected' : ''}>Dream / Wishlist</option>
                    </select>
                  </div>
                  <div>
                    <label class="text-xs font-semibold text-muted">Trip Currency</label>
                    <select id="tp_form_currency" class="form-input w-full" onchange="window.LM_TripUI._onCurrencyChange()">
                      ${currencies.map(c => `
                        <option value="${c}" ${(existing?.currency || 'INR') === c ? 'selected' : ''}>
                          ${c} (${window.LM_TripService.CURRENCY_SYMBOLS[c] || ''})
                        </option>
                      `).join('')}
                    </select>
                  </div>
                </div>

                <div id="tp_form_fx_wrap" style="${(existing?.currency && existing.currency !== 'INR') ? '' : 'display:none;'}">
                  <label class="text-xs font-semibold text-muted">FX Rate (₹ per 1 unit)</label>
                  <input type="number" step="0.01" id="tp_form_fx" value="${existing?.exchangeRate || 1}" class="form-input w-full" />
                </div>

                <div class="tp-modal-grid-2">
                  <div>
                    <label class="text-xs font-semibold text-muted">Linked Vehicle (Optional)</label>
                    <select id="tp_form_vehicle" class="form-input w-full">
                      <option value="">None / Public Transport</option>
                      ${vehicles.map(v => `<option value="${v.id}" ${existing?.vehicleId === v.id ? 'selected' : ''}>${_esc(v.name || 'Vehicle')} (${_esc(v.regNumber || '')})</option>`).join('')}
                    </select>
                  </div>
                  <div class="tp-modal-grid-2" style="gap:8px;">
                    <div>
                      <label class="text-xs font-semibold text-muted">Start Odo (km)</label>
                      <input type="number" id="tp_form_odo" placeholder="45200" value="${existing?.startOdometer ?? ''}" class="form-input w-full" />
                    </div>
                    <div>
                      <label class="text-xs font-semibold text-muted">End Odo (km)</label>
                      <input type="number" id="tp_form_end_odo" placeholder="45850" value="${existing?.endOdometer ?? ''}" class="form-input w-full" />
                    </div>
                  </div>
                </div>

                <div>
                  <label class="text-xs font-semibold text-muted">Notes / Packing / Tips</label>
                  <textarea id="tp_form_notes" rows="2" placeholder="Sunscreen, trekking shoes, hotel check-in info..." class="form-input w-full">${_esc(existing?.notes || '')}</textarea>
                </div>
              </div>
            </details>

            <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:16px;">
              <button type="button" class="tp-btn-secondary" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
              <button type="button" class="tp-btn-primary" onclick="window.LM_TripUI._saveTripModal('${existing?.id || ''}')">Save Trip</button>
            </div>
          </div>
        </div>
      `;

      document.body.appendChild(modal);
      setTimeout(() => modal.classList.add('show'), 10);

      // Render persons
      const pContainer = modal.querySelector('#tp_form_persons');
      const persons = (existing?.persons && existing.persons.length) ? existing.persons : [{ id: 'p1', name: 'You' }];
      persons.forEach(p => this._addPersonRow(p.name, p.id));
    },

    _onCurrencyChange: function () {
      const curr = document.getElementById('tp_form_currency')?.value || 'INR';
      const wrap = document.getElementById('tp_form_fx_wrap');
      const fxInp = document.getElementById('tp_form_fx');
      if (wrap) {
        wrap.style.display = (curr !== 'INR') ? 'block' : 'none';
      }
      if (fxInp && curr !== 'INR' && window.LM_TripService.DEFAULT_FX_RATES) {
        fxInp.value = window.LM_TripService.DEFAULT_FX_RATES[curr] || 1;
      }
    },

    _addPersonRow: function (name = '', id = '') {
      const container = document.getElementById('tp_form_persons');
      if (!container) return;
      const div = document.createElement('div');
      div.className = 'flex gap-2 items-center';
      div.innerHTML = `
        <input type="text" placeholder="Traveler Name" value="${_esc(name)}" class="form-input flex-1 tp-person-input" data-id="${id || ''}" />
        <button type="button" class="tp-icon-btn" style="color:var(--rose);" onclick="this.parentElement.remove()">✕</button>
      `;
      container.appendChild(div);
    },

    _saveTripModal: async function (existingId) {
      const name = document.getElementById('tp_form_name')?.value.trim();
      if (!name) {
        _tpNotify('Please enter a trip name');
        return;
      }

      const dest = document.getElementById('tp_form_dest')?.value.trim();
      const emoji = document.getElementById('tp_form_emoji')?.value.trim() || '🏖️';
      const start = document.getElementById('tp_form_start')?.value;
      const end = document.getElementById('tp_form_end')?.value || start;
      const mode = document.getElementById('tp_form_mode')?.value || 'car';
      const status = document.getElementById('tp_form_status')?.value || 'planning';
      const budget = Number(document.getElementById('tp_form_budget')?.value) || 0;
      const notes = document.getElementById('tp_form_notes')?.value.trim() || '';

      const currency = document.getElementById('tp_form_currency')?.value || 'INR';
      const exchangeRate = Number(document.getElementById('tp_form_fx')?.value) || 1;
      const vehicleId = document.getElementById('tp_form_vehicle')?.value || null;
      const startOdoRaw = document.getElementById('tp_form_odo')?.value;
      const endOdoRaw = document.getElementById('tp_form_end_odo')?.value;
      const startOdometer = startOdoRaw !== '' && startOdoRaw !== undefined ? Number(startOdoRaw) : null;
      const endOdometer = endOdoRaw !== '' && endOdoRaw !== undefined ? Number(endOdoRaw) : null;

      const personInputs = Array.from(document.querySelectorAll('.tp-person-input'));
      const usedIds = new Set(personInputs.map(inp => inp.dataset.id).filter(Boolean));
      const persons = personInputs
        .map((inp, idx) => {
          let pid = inp.dataset.id;
          if (!pid) {
            pid = `p_${Date.now()}_${idx}`;
            while (usedIds.has(pid)) pid += '_x';
            usedIds.add(pid);
          }
          return { id: pid, name: inp.value.trim() };
        })
        .filter(p => p.name);

      if (!persons.length) persons.push({ id: 'p1', name: 'You' });

      try {
        if (existingId) {
          await window.LM_TripService.updateTrip(existingId, {
            name, destination: dest, coverEmoji: emoji, startDate: start, endDate: end,
            travelMode: mode, status, budgetCap: budget, notes, persons,
            currency, exchangeRate, vehicleId, startOdometer, endOdometer
          });
          this.openTrip(existingId);
        } else {
          const newTrip = await window.LM_TripService.createTrip({
            name, destination: dest, coverEmoji: emoji, startDate: start, endDate: end,
            travelMode: mode, status, budgetCap: budget, notes, persons,
            currency, exchangeRate, vehicleId, startOdometer, endOdometer
          });
          this.openTrip(newTrip.id);
        }

        document.getElementById('tp_tripModalOverlay')?.remove();
      } catch (err) {
        _tpNotify('Error saving trip: ' + err.message);
      }
    },

    deleteTrip: async function (tripId) {
      if (!(await _tpConfirm('Are you sure you want to delete this trip and all its plans?', 'Delete Trip'))) return;
      await window.LM_TripService.deleteTripFromDB(tripId);
      this.renderDirectory();
    },

    // ─────────────────────────────────────────────────────────────
    // 8. WISHLIST / SEEN PLACES MODAL
    // ─────────────────────────────────────────────────────────────
    openAddWishlistModal: function (tripId, wishId = null) {
      const trip = window.LM_TripService.getTrip(tripId);
      if (!trip) return;
      const existing = wishId ? (trip.wishlist || []).find(w => w.id === wishId) : null;

      const modal = document.createElement('div');
      modal.className = 'modal-overlay';
      modal.id = 'tp_wishModalOverlay';
      modal.style.zIndex = '99999';

      modal.innerHTML = `
        <div class="modal tp-modal-box" style="max-width:480px; width:94vw; max-height:90vh; display:flex; flex-direction:column;">
          <div class="modal-header">
            <h3 class="modal-title font-bold text-lg">${existing ? '✏️ Edit Place / Idea' : '💡 Add Place or Idea'}</h3>
            <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">×</button>
          </div>
          <div class="modal-body space-y-3 tp-modal-scroll-body" style="padding:16px;">
            <div>
              <label class="text-xs font-semibold text-muted">Spot / Activity Name *</label>
              <input id="tp_wish_title" placeholder="e.g. Cliff Sunset Cafe at Anjuna" value="${_esc(existing?.title || '')}" class="form-input w-full" />
            </div>

            <div class="tp-modal-grid-2">
              <div>
                <label class="text-xs font-semibold text-muted">Category</label>
                <select id="tp_wish_cat" class="form-input w-full">
                  <option value="Sightseeing" ${existing?.category === 'Sightseeing' ? 'selected' : ''}>🏛️ Sightseeing</option>
                  <option value="Food" ${existing?.category === 'Food' ? 'selected' : ''}>🍽️ Food &amp; Dining</option>
                  <option value="Activity" ${existing?.category === 'Activity' ? 'selected' : ''}>🪂 Activity / Adventure</option>
                  <option value="Stay" ${existing?.category === 'Stay' ? 'selected' : ''}>🏨 Stay / Hotel</option>
                  <option value="Transit" ${existing?.category === 'Transit' ? 'selected' : ''}>🚗 Travel / Transit</option>
                  <option value="Shopping" ${existing?.category === 'Shopping' ? 'selected' : ''}>🛍️ Shopping</option>
                  <option value="Other" ${existing?.category === 'Other' ? 'selected' : ''}>📌 Other</option>
                </select>
              </div>
              <div>
                <label class="text-xs font-semibold text-muted">Priority</label>
                <select id="tp_wish_prio" class="form-input w-full">
                  <option value="must_do" ${existing?.priority === 'must_do' ? 'selected' : ''}>Must Do 🔥</option>
                  <option value="recommended" ${existing?.priority === 'recommended' || !existing ? 'selected' : ''}>Recommended ✨</option>
                  <option value="backup" ${existing?.priority === 'backup' ? 'selected' : ''}>Backup Option 📌</option>
                </select>
              </div>
            </div>

            <div>
              <label class="text-xs font-semibold text-muted">Location / Area</label>
              <input id="tp_wish_loc" placeholder="e.g. Anjuna Beach, North Goa" value="${_esc(existing?.location || '')}" class="form-input w-full" />
            </div>

            <div>
              <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
                <label class="text-xs font-semibold text-muted">Google Maps Link (Optional)</label>
                <button type="button" class="tp-btn-secondary" style="font-size:10.5px; padding:2px 8px; color:var(--teal);" onclick="window.LM_TripUI.searchMapsHelper('tp_wish_loc', 'tp_wish_title')" title="Search place on Google Maps">🔍 Find on Maps ↗</button>
              </div>
              <input id="tp_wish_map_url" placeholder="https://maps.app.goo.gl/... or paste Maps pin URL" value="${_esc(existing?.mapUrl || '')}" class="form-input w-full" />
              <div style="font-size:10.5px; color:var(--text-3); margin-top:2px;">Allows 1-click pin navigation to this spot</div>
            </div>

            <div>
              <label class="text-xs font-semibold text-muted">Inspiration Link (Reel / YouTube / Blog)</label>
              <input id="tp_wish_url" placeholder="https://instagram.com/reel/..." value="${_esc(existing?.sourceUrl || '')}" class="form-input w-full" />
            </div>

            <div>
              <label class="text-xs font-semibold text-muted">Estimated Cost (₹)</label>
              <input type="number" id="tp_wish_cost" placeholder="e.g. 1500" value="${existing?.estimatedCost || ''}" class="form-input w-full" />
            </div>

            <div>
              <label class="text-xs font-semibold text-muted">Notes / What you saw</label>
              <textarea id="tp_wish_notes" rows="2" placeholder="Rooftop cliff table, live music on Friday, best sunset view..." class="form-input w-full">${_esc(existing?.notes || '')}</textarea>
            </div>

            <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:16px;">
              <button type="button" class="tp-btn-secondary" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
              <button type="button" class="tp-btn-primary" onclick="window.LM_TripUI._saveWishModal('${trip.id}', '${existing?.id || ''}')">Save Spot</button>
            </div>
          </div>
        </div>
      `;

      document.body.appendChild(modal);
      setTimeout(() => modal.classList.add('show'), 10);
    },

    _saveWishModal: async function (tripId, wishId) {
      const title = document.getElementById('tp_wish_title')?.value.trim();
      if (!title) { _tpNotify('Please enter a spot name'); return; }

      const category = document.getElementById('tp_wish_cat')?.value || 'Sightseeing';
      const priority = document.getElementById('tp_wish_prio')?.value || 'recommended';
      let location = document.getElementById('tp_wish_loc')?.value.trim() || '';
      let mapUrl = document.getElementById('tp_wish_map_url')?.value.trim() || '';
      let sourceUrl = document.getElementById('tp_wish_url')?.value.trim() || '';
      const estimatedCost = Number(document.getElementById('tp_wish_cost')?.value) || 0;
      const notes = document.getElementById('tp_wish_notes')?.value.trim() || '';

      // Auto-detect if user pasted Maps URL into location
      if (/^https?:\/\//i.test(location) && !mapUrl) {
        mapUrl = location;
        location = title;
      }
      // If sourceUrl is a Google Maps link and mapUrl is empty, also set mapUrl
      if (!mapUrl && sourceUrl && (sourceUrl.includes('google.com/maps') || sourceUrl.includes('maps.app.goo.gl') || sourceUrl.includes('goo.gl/maps'))) {
        mapUrl = sourceUrl;
      }

      if (wishId) {
        await window.LM_TripService.updateWishlistItem(tripId, wishId, {
          title, category, priority, location, mapUrl, sourceUrl, estimatedCost, notes
        });
      } else {
        await window.LM_TripService.addWishlistItem(tripId, {
          title, category, priority, location, mapUrl, sourceUrl, estimatedCost, notes
        });
      }

      document.getElementById('tp_wishModalOverlay')?.remove();
      this.renderTripWorkspace(tripId);
    },

    deleteWish: async function (tripId, wishId) {
      if (!(await _tpConfirm('Remove this spot from your wishlist?', 'Remove Wishlist Spot'))) return;
      await window.LM_TripService.deleteWishlistItem(tripId, wishId);
      this.renderTripWorkspace(tripId);
    },

    openScheduleWishlistModal: function (tripId, wishId) {
      const trip = window.LM_TripService.getTrip(tripId);
      const wish = (trip?.wishlist || []).find(w => w.id === wishId);
      if (!wish) return;

      const days = window.LM_TripService.calculateTripDays(trip.startDate, trip.endDate);
      const dayOptions = [];
      for (let i = 1; i <= days; i++) {
        dayOptions.push(`<option value="${i}">Day ${i}</option>`);
      }

      const modal = document.createElement('div');
      modal.className = 'modal-overlay';
      modal.id = 'tp_scheduleModalOverlay';
      modal.style.zIndex = '99999';

      modal.innerHTML = `
        <div class="modal tp-modal-box" style="max-width:440px; width:94vw; max-height:90vh; display:flex; flex-direction:column;">
          <div class="modal-header">
            <h3 class="modal-title font-bold text-lg">📅 Schedule to Itinerary</h3>
            <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">×</button>
          </div>
          <div class="modal-body space-y-3 tp-modal-scroll-body" style="padding:16px;">
            <p style="font-size:13px; color:var(--text-2); margin-bottom:10px;">
              Scheduling: <strong style="color:var(--text);">${_esc(wish.title)}</strong>
            </p>

            <div class="tp-modal-grid-2">
              <div>
                <label class="text-xs font-semibold text-muted">Assign to Day</label>
                <select id="tp_sch_day" class="form-input w-full">${dayOptions.join('')}</select>
              </div>
              <div>
                <label class="text-xs font-semibold text-muted">Time Slot</label>
                <select id="tp_sch_slot" class="form-input w-full">
                  <option value="morning">Morning</option>
                  <option value="afternoon">Afternoon</option>
                  <option value="evening">Evening</option>
                  <option value="night">Night</option>
                  <option value="all_day">All Day</option>
                </select>
              </div>
            </div>

            <div>
              <label class="text-xs font-semibold text-muted">Target Time (Optional)</label>
              <input type="time" id="tp_sch_time" value="10:00" class="form-input w-full" />
            </div>

            <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:16px;">
              <button type="button" class="tp-btn-secondary" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
              <button type="button" class="tp-btn-primary" onclick="window.LM_TripUI._confirmScheduleWish('${trip.id}', '${wish.id}')">Confirm Schedule</button>
            </div>
          </div>
        </div>
      `;

      document.body.appendChild(modal);
      setTimeout(() => modal.classList.add('show'), 10);
    },

    _confirmScheduleWish: async function (tripId, wishId) {
      const dayNumber = Number(document.getElementById('tp_sch_day')?.value) || 1;
      const timeSlot = document.getElementById('tp_sch_slot')?.value || 'morning';
      const time = document.getElementById('tp_sch_time')?.value || '';

      await window.LM_TripService.convertWishlistToPlan(tripId, wishId, { dayNumber, timeSlot, time });
      document.getElementById('tp_scheduleModalOverlay')?.remove();
      this.activeTab = 'itinerary';
      this.renderTripWorkspace(tripId);
    },

    // ─────────────────────────────────────────────────────────────
    // 9. PLAN ITEM MODAL (ADD / EDIT)
    // ─────────────────────────────────────────────────────────────
    openAddPlanModal: function (tripId, planId = null, defaultDay = 1) {
      const trip = window.LM_TripService.getTrip(tripId);
      if (!trip) return;
      const existing = planId ? (trip.plans || []).find(p => p.id === planId) : null;
      const days = window.LM_TripService.calculateTripDays(trip.startDate, trip.endDate);

      const dayOptions = [];
      for (let i = 1; i <= Math.max(days, existing?.dayNumber || 1); i++) {
        const isSel = (existing ? existing.dayNumber === i : defaultDay === i);
        dayOptions.push(`<option value="${i}" ${isSel ? 'selected' : ''}>Day ${i}</option>`);
      }

      const modal = document.createElement('div');
      modal.className = 'modal-overlay';
      modal.id = 'tp_planModalOverlay';
      modal.style.zIndex = '99999';

      modal.innerHTML = `
        <div class="modal tp-modal-box" style="max-width:480px; width:94vw; max-height:90vh; display:flex; flex-direction:column;">
          <div class="modal-header">
            <h3 class="modal-title font-bold text-lg">${existing ? '✏️ Edit Plan Item' : '📋 Add Plan Item'}</h3>
            <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">×</button>
          </div>
          <div class="modal-body space-y-3 tp-modal-scroll-body" style="padding:16px;">
            <div>
              <label class="text-xs font-semibold text-muted">Plan Title *</label>
              <input id="tp_plan_title" placeholder="e.g. Scuba Diving at Grande Island" value="${_esc(existing?.title || '')}" class="form-input w-full" />
            </div>

            <div class="tp-modal-grid-2">
              <div>
                <label class="text-xs font-semibold text-muted">Day</label>
                <select id="tp_plan_day" class="form-input w-full" onchange="const sd='${_esc(trip.startDate || '')}'; if(sd && window.LM_TripService.computeDayDate){ document.getElementById('tp_plan_date').value = window.LM_TripService.computeDayDate(sd, this.value); }">${dayOptions.join('')}</select>
              </div>
              <div>
                <label class="text-xs font-semibold text-muted">Calendar Date</label>
                <input type="date" id="tp_plan_date" value="${_esc(existing?.date || (trip.startDate && window.LM_TripService.computeDayDate ? window.LM_TripService.computeDayDate(trip.startDate, existing?.dayNumber || defaultDay) : ''))}" class="form-input w-full" />
              </div>
            </div>

            <div class="tp-modal-grid-2">
              <div>
                <label class="text-xs font-semibold text-muted">Time Slot</label>
                <select id="tp_plan_slot" class="form-input w-full">
                  <option value="morning" ${existing?.timeSlot === 'morning' ? 'selected' : ''}>Morning</option>
                  <option value="afternoon" ${existing?.timeSlot === 'afternoon' ? 'selected' : ''}>Afternoon</option>
                  <option value="evening" ${existing?.timeSlot === 'evening' ? 'selected' : ''}>Evening</option>
                  <option value="night" ${existing?.timeSlot === 'night' ? 'selected' : ''}>Night</option>
                  <option value="all_day" ${existing?.timeSlot === 'all_day' ? 'selected' : ''}>All Day</option>
                </select>
              </div>
              <div>
                <label class="text-xs font-semibold text-muted">Target Time</label>
                <input type="time" id="tp_plan_time" value="${existing?.time || ''}" class="form-input w-full" />
              </div>
            </div>

            <div class="tp-modal-grid-2">
              <div>
                <label class="text-xs font-semibold text-muted">Category</label>
                <select id="tp_plan_cat" class="form-input w-full">
                  <option value="Activity" ${existing?.category === 'Activity' ? 'selected' : ''}>🪂 Activity / Adventure</option>
                  <option value="Stay" ${existing?.category === 'Stay' ? 'selected' : ''}>🏨 Stay / Hotel</option>
                  <option value="Food" ${existing?.category === 'Food' ? 'selected' : ''}>🍽️ Food &amp; Dining</option>
                  <option value="Sightseeing" ${existing?.category === 'Sightseeing' ? 'selected' : ''}>🏛️ Sightseeing</option>
                  <option value="Transit" ${existing?.category === 'Transit' ? 'selected' : ''}>🚗 Travel / Transit</option>
                  <option value="Shopping" ${existing?.category === 'Shopping' ? 'selected' : ''}>🛍️ Shopping</option>
                  <option value="Other" ${existing?.category === 'Other' ? 'selected' : ''}>📌 Other</option>
                </select>
              </div>
              <div>
                <label class="text-xs font-semibold text-muted">Status</label>
                <select id="tp_plan_status" class="form-input w-full">
                  <option value="planned" ${existing?.status === 'planned' ? 'selected' : ''}>Planned</option>
                  <option value="booked" ${existing?.status === 'booked' ? 'selected' : ''}>Booked / Confirmed</option>
                  <option value="completed" ${existing?.status === 'completed' ? 'selected' : ''}>Completed</option>
                </select>
              </div>
            </div>

            <div>
              <label class="text-xs font-semibold text-muted">Estimated Cost (₹)</label>
              <input type="number" id="tp_plan_cost" placeholder="e.g. 3500" value="${existing?.estimatedCost || ''}" class="form-input w-full" />
            </div>

            <div>
              <label class="text-xs font-semibold text-muted">Location / Meeting Point</label>
              <input id="tp_plan_loc" placeholder="e.g. Calangute Jetty" value="${_esc(existing?.location || '')}" class="form-input w-full" />
            </div>

            <div>
              <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
                <label class="text-xs font-semibold text-muted">Google Maps Link / URL (Optional)</label>
                <button type="button" class="tp-btn-secondary" style="font-size:10.5px; padding:2px 8px; color:var(--teal);" onclick="window.LM_TripUI.searchMapsHelper('tp_plan_loc', 'tp_plan_title')" title="Search place on Google Maps">🔍 Find on Maps ↗</button>
              </div>
              <input id="tp_plan_map_url" placeholder="https://maps.app.goo.gl/... or paste Maps URL" value="${_esc(existing?.mapUrl || '')}" class="form-input w-full" />
              <div style="font-size:10.5px; color:var(--text-3); margin-top:2px;">Paste Maps link for 1-click pin navigation</div>
            </div>

            <div>
              <label class="text-xs font-semibold text-muted">Booking Reference / PNR (Optional)</label>
              <input id="tp_plan_ref" placeholder="e.g. PNR-1092, Booking #44" value="${_esc(existing?.bookingRef || '')}" class="form-input w-full" />
            </div>

            <div>
              <label class="text-xs font-semibold text-muted">Notes / Packing Info</label>
              <textarea id="tp_plan_notes" rows="2" placeholder="Carry swim gear, arrive 15 min early..." class="form-input w-full">${_esc(existing?.notes || '')}</textarea>
            </div>

            <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:16px;">
              <button type="button" class="tp-btn-secondary" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
              <button type="button" class="tp-btn-primary" onclick="window.LM_TripUI._savePlanModal('${trip.id}', '${existing?.id || ''}')">Save Plan Item</button>
            </div>
          </div>
        </div>
      `;

      document.body.appendChild(modal);
      setTimeout(() => modal.classList.add('show'), 10);
    },

    _savePlanModal: async function (tripId, planId) {
      const title = document.getElementById('tp_plan_title')?.value.trim();
      if (!title) { _tpNotify('Please enter a plan title'); return; }

      const dayNumber = Number(document.getElementById('tp_plan_day')?.value) || 1;
      const date = document.getElementById('tp_plan_date')?.value || '';
      const timeSlot = document.getElementById('tp_plan_slot')?.value || 'morning';
      const category = document.getElementById('tp_plan_cat')?.value || 'Activity';
      const status = document.getElementById('tp_plan_status')?.value || 'planned';
      const time = document.getElementById('tp_plan_time')?.value || '';
      const estimatedCost = Number(document.getElementById('tp_plan_cost')?.value) || 0;
      let location = document.getElementById('tp_plan_loc')?.value.trim() || '';
      let mapUrl = document.getElementById('tp_plan_map_url')?.value.trim() || '';
      const bookingRef = document.getElementById('tp_plan_ref')?.value.trim() || '';
      const notes = document.getElementById('tp_plan_notes')?.value.trim() || '';

      // Auto-detect if user accidentally pasted URL into location input
      if (/^https?:\/\//i.test(location) && !mapUrl) {
        mapUrl = location;
        location = title;
      }

      if (planId) {
        await window.LM_TripService.updatePlanItem(tripId, planId, {
          title, dayNumber, date, timeSlot, category, status, time, estimatedCost, location, mapUrl, bookingRef, notes
        });
      } else {
        await window.LM_TripService.addPlanItem(tripId, {
          title, dayNumber, date, timeSlot, category, status, time, estimatedCost, location, mapUrl, bookingRef, notes
        });
      }

      document.getElementById('tp_planModalOverlay')?.remove();
      this.renderTripWorkspace(tripId);
    },

    deletePlan: async function (tripId, planId) {
      if (!(await _tpConfirm('Delete this itinerary plan?', 'Delete Plan'))) return;
      await window.LM_TripService.deletePlanItem(tripId, planId, true);
      this.renderTripWorkspace(tripId);
    },

    // ─────────────────────────────────────────────────────────────
    // 10. PLAN & GENERAL EXPENSE MODALS (CREATE + EDIT + SPLIT HELPERS)
    // ─────────────────────────────────────────────────────────────
    _renderSplitSectionHtml: function (trip, prefix, existingExp = null) {
      const splitMode = existingExp?.splitType || 'equal';
      const persons = trip.persons || [];
      let initialSharedIds;
      if (existingExp) {
        if (Array.isArray(existingExp.sharedWith) && existingExp.sharedWith.length > 0) {
          initialSharedIds = existingExp.sharedWith;
        } else if ((splitMode === 'exact' || splitMode === 'shares') && existingExp.splitDetails && typeof existingExp.splitDetails === 'object') {
          initialSharedIds = Object.keys(existingExp.splitDetails).filter(k => Number(existingExp.splitDetails[k]) > 0);
        } else {
          initialSharedIds = persons.map(p => p.id);
        }
      } else {
        // Default: ALL persons selected for a new expense
        initialSharedIds = persons.map(p => p.id);
      }
      const sharedSet = new Set(initialSharedIds.map(String));
      const details = existingExp?.splitDetails || {};
      const selectedCount = persons.filter(p => sharedSet.has(String(p.id))).length;

      return `
        <div class="tp-split-section">
          <div class="tp-split-header">
            <div class="tp-split-title-row">
              <label class="text-xs font-semibold text-muted" style="margin:0;">Split Between Travelers</label>
              <span id="${prefix}_split_count" class="tp-split-count-badge">${selectedCount}/${persons.length} selected</span>
              <button type="button" class="tp-split-inline-link" onclick="window.LM_TripUI._toggleAllSplitMembers('${prefix}', true)">All</button>
              <button type="button" class="tp-split-inline-link" onclick="window.LM_TripUI._toggleAllSplitMembers('${prefix}', false)">None</button>
              <button type="button" class="tp-split-inline-link" onclick="window.LM_TripUI.openAddFriendModal('${trip.id}', null, '${prefix}')">＋ Add Friend</button>
            </div>
            <div class="tp-split-mode-pills">
              <button type="button" class="tp-split-mode-btn ${splitMode === 'equal' ? 'active' : ''}" data-mode="equal" onclick="window.LM_TripUI._setSplitMode(this, 'equal', '${prefix}')">Equal</button>
              <button type="button" class="tp-split-mode-btn ${splitMode === 'exact' ? 'active' : ''}" data-mode="exact" onclick="window.LM_TripUI._setSplitMode(this, 'exact', '${prefix}')">Exact (₹)</button>
              <button type="button" class="tp-split-mode-btn ${splitMode === 'shares' ? 'active' : ''}" data-mode="shares" onclick="window.LM_TripUI._setSplitMode(this, 'shares', '${prefix}')">Shares</button>
            </div>
          </div>
          <input type="hidden" id="${prefix}_split_mode" value="${splitMode}" />
          <div id="${prefix}_split_members_container" class="tp-split-members-list space-y-2">
            ${persons.map(p => {
              const isChecked = sharedSet.has(String(p.id));
              const customVal = (splitMode === 'exact' || splitMode === 'shares') && details[p.id] !== undefined ? details[p.id] : '';
              const isMain = p.isMainUser || p.id === 'p_me' || p.id === 'user_self';
              return `
                <div class="tp-split-member-row ${isChecked ? '' : 'is-excluded'}">
                  <label class="tp-split-member-label">
                    <input type="checkbox" class="tp-split-member-check" value="${p.id}" ${isChecked ? 'checked' : ''} onchange="window.LM_TripUI._updateSplitBreakdown('${prefix}')" />
                    <span class="tp-split-member-name">${_esc(p.name)}${isMain ? ' <em style="font-style:normal; font-size:10px; color:var(--teal);">(You)</em>' : ''}</span>
                  </label>
                  <div class="tp-split-right-group">
                    <div class="tp-split-input-wrap" style="display:${(splitMode === 'exact' || splitMode === 'shares') ? 'block' : 'none'};">
                      <input type="number" step="0.01" min="0" class="tp-split-custom-input form-input" data-person="${p.id}" data-default-share="${p.defaultShare || 1}" value="${customVal}" placeholder="${splitMode === 'exact' ? '₹ amt' : 'shares'}" ${!isChecked ? 'disabled' : ''} oninput="window.LM_TripUI._updateSplitBreakdown('${prefix}')" />
                    </div>
                    <span class="tp-split-computed-val text-xs text-muted font-mono">₹0</span>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
          <div id="${prefix}_split_status" class="tp-split-status-bar" style="display:none;"></div>
        </div>
      `;
    },

    _toggleAllSplitMembers: function (prefix, selectAll = true) {
      const container = document.getElementById(`${prefix}_split_members_container`);
      if (!container) return;
      container.querySelectorAll('.tp-split-member-check').forEach(chk => {
        chk.checked = Boolean(selectAll);
      });
      this._updateSplitBreakdown(prefix);
    },

    _distributeRemainingExact: function (prefix) {
      const amtInput = document.getElementById(`${prefix}_amount`);
      const totalAmt = Number(amtInput?.value) || 0;
      const container = document.getElementById(`${prefix}_split_members_container`);
      if (!container || totalAmt <= 0) return;

      const checkedRows = Array.from(container.querySelectorAll('.tp-split-member-row'))
        .filter(r => r.querySelector('.tp-split-member-check')?.checked);
      if (!checkedRows.length) return;

      let filledSum = 0;
      const emptyInputs = [];
      checkedRows.forEach(r => {
        const inp = r.querySelector('.tp-split-custom-input');
        if (!inp) return;
        const val = Number(inp.value);
        if (inp.value !== '' && !isNaN(val) && val > 0) {
          filledSum += val;
        } else {
          emptyInputs.push(inp);
        }
      });

      const targets = emptyInputs.length > 0 ? emptyInputs : checkedRows.map(r => r.querySelector('.tp-split-custom-input')).filter(Boolean);
      const amtToDistribute = emptyInputs.length > 0 ? Math.max(0, totalAmt - filledSum) : totalAmt;
      const totalPaise = Math.round(amtToDistribute * 100);
      const base = Math.floor(totalPaise / targets.length);
      const rem = totalPaise - base * targets.length;
      targets.forEach((inp, idx) => {
        inp.value = ((base + (idx < rem ? 1 : 0)) / 100).toFixed(2).replace(/\.00$/, '');
      });

      this._updateSplitBreakdown(prefix);
    },

    _collectSplitFromModal: function (trip, prefix, amount) {
      const splitType = document.getElementById(`${prefix}_split_mode`)?.value || 'equal';
      const checkedChecks = Array.from(document.querySelectorAll(`#${prefix}_split_members_container .tp-split-member-check:checked`));
      const checkedIds = checkedChecks.map(chk => chk.value);

      if (!checkedIds.length) {
        _tpNotify('Please select at least one traveler to split this expense with.');
        return null;
      }

      const checkedSet = new Set(checkedIds.map(String));
      let sharedWith = [];
      let splitDetails = null;

      if (splitType === 'exact') {
        splitDetails = {};
        let sumExact = 0;
        document.querySelectorAll(`#${prefix}_split_members_container .tp-split-custom-input`).forEach(inp => {
          const pid = inp.dataset.person;
          if (!checkedSet.has(String(pid))) return;
          const val = Math.round((Math.max(0, Number(inp.value) || 0)) * 100) / 100;
          if (val > 0) {
            splitDetails[pid] = val;
            sharedWith.push(pid);
            sumExact += val;
          }
        });
        sumExact = Math.round(sumExact * 100) / 100;
        if (Math.abs(sumExact - amount) > 0.01) {
          _tpNotify(`The sum of exact shares (₹${sumExact}) must match total amount (₹${amount})!`);
          return null;
        }
        if (!sharedWith.length) {
          _tpNotify('Please enter a positive exact amount for at least one selected traveler.');
          return null;
        }
      } else if (splitType === 'shares') {
        splitDetails = {};
        document.querySelectorAll(`#${prefix}_split_members_container .tp-split-custom-input`).forEach(inp => {
          const pid = inp.dataset.person;
          if (!checkedSet.has(String(pid))) return;
          const s = Math.max(0, Number(inp.value) || 0);
          if (s > 0) {
            splitDetails[pid] = s;
            sharedWith.push(pid);
          }
        });
        if (!sharedWith.length) {
          _tpNotify('Please allocate positive shares to at least one selected traveler.');
          return null;
        }
      } else {
        sharedWith = checkedIds;
      }

      return { splitType, sharedWith, splitDetails };
    },

    openPlanExpenseModal: function (tripId, planId, existingExpId = null) {
      const trip = window.LM_TripService.getTrip(tripId);
      const plan = (trip?.plans || []).find(p => p.id === planId);
      if (!trip || !plan) return;

      const existing = existingExpId ? (plan.expenses || []).find(e => String(e.id) === String(existingExpId)) : null;
      const pf = window.LM_TripService.getPlanFinancials(plan);
      const defaultAmount = existing ? existing.amount : (pf.actualTotal === 0 && pf.estimatedCost > 0 ? pf.estimatedCost : '');
      const isForeign = trip.currency && trip.currency !== 'INR';
      const fxRate = existing?.exchangeRate || trip.exchangeRate || 1;
      const defaultLocal = existing && isForeign ? (existing.localAmount || '') : '';
      const defaultDate = existing?.date || _todayLocalISO();
      const defaultTime = existing?.time || _nowTimeHHMM();
      const defaultPayer = _getDefaultPayerId(trip, existing);

      const modal = document.createElement('div');
      modal.className = 'modal-overlay';
      modal.id = 'tp_planExpModalOverlay';
      modal.style.zIndex = '99999';

      modal.innerHTML = `
        <div class="modal tp-modal-box" style="max-width:500px; width:94vw; max-height:90vh; display:flex; flex-direction:column;">
          <div class="modal-header">
            <h3 class="modal-title font-bold text-lg">${existing ? '✏️ Edit Plan Expense' : '⚡ Log Expense for Plan'}</h3>
            <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">×</button>
          </div>
          <div class="modal-body space-y-3 tp-modal-scroll-body" style="padding:16px;">
            <p style="font-size:12.5px; color:var(--text-2); margin-bottom:10px;">
              Plan: <strong style="color:var(--text);">${_esc(plan.title)}</strong> (Estimated: ${_fmtINR(pf.estimatedCost)})
            </p>

            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
              <label class="text-xs font-semibold text-muted">Expense Description *</label>
              <button type="button" class="tp-btn-secondary" style="font-size:11px; padding:2px 8px; color:var(--teal);" onclick="window.LM_TripUI.triggerReceiptScan('tp_pexp_title', 'tp_pexp_amount', 'tp_pexp_receipt_preview', 'tp_pexp_receipt_url')">
                📷 Scan Bill / Receipt
              </button>
            </div>
            <input id="tp_pexp_title" placeholder="e.g. Scuba Advance Deposit" value="${_esc(existing ? existing.title : plan.title)}" class="form-input w-full" />
            <input type="file" id="tp_receipt_hidden_file" accept="image/*" style="display:none;" onchange="window.LM_TripUI._handleReceiptFile(event, 'tp_pexp_title', 'tp_pexp_amount', 'tp_pexp_receipt_preview', 'tp_pexp_receipt_url')" />
            <input type="hidden" id="tp_pexp_receipt_url" value="${_esc(existing?.receiptUrl || '')}" />
            <div id="tp_pexp_receipt_preview" style="display:${existing?.receiptUrl ? 'block' : 'none'};">
              ${existing?.receiptUrl ? `<span style="font-size:11px; color:var(--emerald);">📎 Bill attached</span>` : ''}
            </div>

            ${isForeign ? `
              <div class="tp-modal-grid-2">
                <div>
                  <label class="text-xs font-semibold text-muted">Amount in ${trip.currency} (${window.LM_TripService.CURRENCY_SYMBOLS[trip.currency] || ''})</label>
                  <input type="number" step="0.01" id="tp_pexp_local_amt" placeholder="e.g. 50" value="${defaultLocal}" class="form-input w-full" oninput="document.getElementById('tp_pexp_amount').value = Math.round(Number(this.value) * ${fxRate}); window.LM_TripUI._updateSplitBreakdown('tp_pexp')" />
                </div>
                <div>
                  <label class="text-xs font-semibold text-muted">Amount in INR (₹) *</label>
                  <input type="number" id="tp_pexp_amount" placeholder="e.g. 4300" value="${defaultAmount}" class="form-input w-full" oninput="window.LM_TripUI._updateSplitBreakdown('tp_pexp')" />
                </div>
              </div>
              <div class="tp-modal-grid-2">
                <div>
                  <label class="text-xs font-semibold text-muted">Date</label>
                  <input type="date" id="tp_pexp_date" value="${_esc(defaultDate)}" class="form-input w-full" />
                </div>
                <div>
                  <label class="text-xs font-semibold text-muted">Time</label>
                  <input type="time" id="tp_pexp_time" value="${_esc(defaultTime)}" class="form-input w-full" />
                </div>
              </div>
            ` : `
              <div class="tp-modal-grid-3">
                <div>
                  <label class="text-xs font-semibold text-muted">Amount (₹) *</label>
                  <input type="number" id="tp_pexp_amount" placeholder="e.g. 3500" value="${defaultAmount}" class="form-input w-full" oninput="window.LM_TripUI._updateSplitBreakdown('tp_pexp')" />
                </div>
                <div>
                  <label class="text-xs font-semibold text-muted">Date</label>
                  <input type="date" id="tp_pexp_date" value="${_esc(defaultDate)}" class="form-input w-full" />
                </div>
                <div>
                  <label class="text-xs font-semibold text-muted">Time</label>
                  <input type="time" id="tp_pexp_time" value="${_esc(defaultTime)}" class="form-input w-full" />
                </div>
              </div>
            `}

            <div class="tp-modal-grid-2">
              <div>
                <div style="display:flex; justify-content:space-between; align-items:center;">
                  <label class="text-xs font-semibold text-muted">Paid By</label>
                  <button type="button" style="font-size:10.5px; color:var(--teal); background:none; border:none; cursor:pointer; padding:0;" onclick="window.LM_TripUI.openAddFriendModal('${trip.id}', null, 'tp_pexp')">＋ Add Friend</button>
                </div>
                <select id="tp_pexp_paidby" class="form-input w-full">
                  ${(trip.persons || []).map(p => `<option value="${p.id}" ${String(defaultPayer) === String(p.id) ? 'selected' : ''}>${_esc(p.name)}</option>`).join('')}
                </select>
              </div>
              <div>
                <label class="text-xs font-semibold text-muted">Payment Method</label>
                <select id="tp_pexp_method" class="form-input w-full">
                  <option value="UPI" ${existing?.paymentMethod === 'UPI' ? 'selected' : ''}>UPI / GPay / PhonePe</option>
                  <option value="Credit Card" ${existing?.paymentMethod === 'Credit Card' ? 'selected' : ''}>Credit Card</option>
                  <option value="Debit Card" ${existing?.paymentMethod === 'Debit Card' ? 'selected' : ''}>Debit Card</option>
                  <option value="Cash" ${existing?.paymentMethod === 'Cash' ? 'selected' : ''}>Cash</option>
                  <option value="NetBanking" ${existing?.paymentMethod === 'NetBanking' ? 'selected' : ''}>Net Banking</option>
                </select>
              </div>
            </div>

            ${this._renderSplitSectionHtml(trip, 'tp_pexp', existing)}

            ${!existing ? `
              <div style="background:rgba(0, 240, 255, 0.05); border:1px solid rgba(0, 240, 255, 0.2); border-radius:10px; padding:10px 12px; margin-top:8px;">
                <label style="display:flex; align-items:center; gap:8px; cursor:pointer; font-size:12.5px; font-weight:600; color:var(--text);">
                  <input type="checkbox" id="tp_pexp_link" checked />
                  <span>Record to LedgerMate Central Bank Account</span>
                </label>
                <div style="font-size:11px; color:var(--text-3); margin-top:4px;">
                  Automatically records an interlinked expense in your main transactions ledger and deducts your bank balance.
                </div>
              </div>
              ${trip.vehicleId ? `
                <div style="background:rgba(234, 179, 8, 0.08); border:1px solid rgba(234, 179, 8, 0.2); border-radius:10px; padding:10px 12px;">
                  <label style="display:flex; align-items:center; gap:8px; cursor:pointer; font-size:12.5px; font-weight:600; color:var(--text);">
                    <input type="checkbox" id="tp_pexp_sync_fuel" ${plan.category === 'Transit' ? 'checked' : ''} />
                    <span>🚗 Auto-Sync to Linked Vehicle Fuel Log</span>
                  </label>
                </div>
              ` : ''}
            ` : ''}

            <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:16px;">
              <button type="button" class="tp-btn-secondary" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
              <button type="button" class="tp-btn-primary" onclick="window.LM_TripUI._savePlanExpense('${trip.id}', '${plan.id}', '${existing?.id || ''}')">${existing ? 'Update Expense' : 'Save Expense'}</button>
            </div>
          </div>
        </div>
      `;

      document.body.appendChild(modal);
      setTimeout(() => {
        modal.classList.add('show');
        this._updateSplitBreakdown('tp_pexp');
      }, 10);
    },

    _savePlanExpense: async function (tripId, planId, existingExpId = '') {
      const title = document.getElementById('tp_pexp_title')?.value.trim();
      const amount = Number(document.getElementById('tp_pexp_amount')?.value);
      if (!title || !amount || amount <= 0) {
        _tpNotify('Please enter a valid description and positive amount');
        return;
      }

      const trip = window.LM_TripService.getTrip(tripId);
      const splitData = this._collectSplitFromModal(trip, 'tp_pexp', amount);
      if (!splitData) return;

      const date = document.getElementById('tp_pexp_date')?.value || _todayLocalISO();
      const time = document.getElementById('tp_pexp_time')?.value || _nowTimeHHMM();
      const paidBy = document.getElementById('tp_pexp_paidby')?.value;
      const paymentMethod = document.getElementById('tp_pexp_method')?.value;
      const linkToCentralLedger = Boolean(document.getElementById('tp_pexp_link')?.checked);
      const syncFuel = Boolean(document.getElementById('tp_pexp_sync_fuel')?.checked);
      const receiptUrl = document.getElementById('tp_pexp_receipt_url')?.value || null;
      const localAmount = Number(document.getElementById('tp_pexp_local_amt')?.value) || amount;

      const payload = {
        title,
        amount,
        date,
        time,
        paidBy,
        paymentMethod,
        currency: trip?.currency || 'INR',
        localAmount,
        exchangeRate: trip?.exchangeRate || 1,
        receiptUrl,
        sharedWith: splitData.sharedWith,
        splitType: splitData.splitType,
        splitDetails: splitData.splitDetails
      };

      if (existingExpId) {
        await window.LM_TripService.updatePlanExpense(tripId, planId, existingExpId, payload);
      } else {
        await window.LM_TripService.addPlanExpense(tripId, planId, payload, { linkToCentralLedger, syncFuelToVehicle: syncFuel });
      }

      document.getElementById('tp_planExpModalOverlay')?.remove();
      this.renderTripWorkspace(tripId);
    },

    deletePlanExpense: async function (tripId, planId, expId) {
      if (!(await _tpConfirm('Delete this plan expense?', 'Delete Expense'))) return;
      await window.LM_TripService.deletePlanExpense(tripId, planId, expId, true);
      this.renderTripWorkspace(tripId);
    },

    // ─────────────────────────────────────────────────────────────
    // 11. GENERAL & SPLIT EXPENSE MODAL (CREATE + EDIT + TIMESTAMP + RECEIPT)
    // ─────────────────────────────────────────────────────────────
    openGeneralExpenseModal: function (tripId, existingExpId = null, options = {}) {
      const trip = window.LM_TripService.getTrip(tripId);
      if (!trip) return;

      const isSplitMode = options && options.mode === 'split';
      const existing = existingExpId ? (trip.expenses || []).find(e => String(e.id) === String(existingExpId)) : null;
      const isForeign = trip.currency && trip.currency !== 'INR';
      const fxRate = existing?.exchangeRate || trip.exchangeRate || 1;
      const defaultDate = existing?.date || _todayLocalISO();
      const defaultTime = existing?.time || _nowTimeHHMM();
      const defaultPayer = _getDefaultPayerId(trip, existing);

      const existingOverlay = document.getElementById('tp_genExpModalOverlay');
      if (existingOverlay) existingOverlay.remove();

      const modal = document.createElement('div');
      modal.className = 'modal-overlay';
      modal.id = 'tp_genExpModalOverlay';
      modal.style.zIndex = '99999';

      const modalTitle = existing
        ? (isSplitMode ? '✏️ Edit Split Expense' : '✏️ Edit General Expense')
        : (isSplitMode ? '⚡ Add Split Expense' : '＋ Add General Trip Expense');

      modal.innerHTML = `
        <div class="modal tp-modal-box" style="max-width:500px; width:94vw; max-height:90vh; display:flex; flex-direction:column;">
          <div class="modal-header">
            <h3 class="modal-title font-bold text-lg">${modalTitle}</h3>
            <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">×</button>
          </div>
          <div class="modal-body space-y-3 tp-modal-scroll-body" style="padding:16px;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
              <label class="text-xs font-semibold text-muted">Description *</label>
              <button type="button" class="tp-btn-secondary" style="font-size:11px; padding:2px 8px; color:var(--teal);" onclick="window.LM_TripUI.triggerReceiptScan('tp_gexp_title', 'tp_gexp_amount', 'tp_gexp_receipt_preview', 'tp_gexp_receipt_url')">
                📷 Scan Bill / Receipt
              </button>
            </div>
            <input id="tp_gexp_title" placeholder="e.g. Dinner / Cab / Highway Toll / Snacks" value="${_esc(existing?.title || '')}" class="form-input w-full" autofocus />
            <input type="file" id="tp_receipt_hidden_file" accept="image/*" style="display:none;" onchange="window.LM_TripUI._handleReceiptFile(event, 'tp_gexp_title', 'tp_gexp_amount', 'tp_gexp_receipt_preview', 'tp_gexp_receipt_url')" />
            <input type="hidden" id="tp_gexp_receipt_url" value="${_esc(existing?.receiptUrl || '')}" />
            <div id="tp_gexp_receipt_preview" style="display:${existing?.receiptUrl ? 'block' : 'none'};">
              ${existing?.receiptUrl ? `<span style="font-size:11px; color:var(--emerald);">📎 Bill attached</span>` : ''}
            </div>

            ${isForeign ? `
              <div class="tp-modal-grid-2">
                <div>
                  <label class="text-xs font-semibold text-muted">Amount in ${trip.currency} (${window.LM_TripService.CURRENCY_SYMBOLS[trip.currency] || ''})</label>
                  <input type="number" step="0.01" id="tp_gexp_local_amt" placeholder="e.g. 20" value="${existing?.localAmount || ''}" class="form-input w-full" oninput="document.getElementById('tp_gexp_amount').value = Math.round(Number(this.value) * ${fxRate}); window.LM_TripUI._updateSplitBreakdown('tp_gexp')" />
                </div>
                <div>
                  <label class="text-xs font-semibold text-muted">Amount in INR (₹) *</label>
                  <input type="number" id="tp_gexp_amount" placeholder="e.g. 1720" value="${existing?.amount || ''}" class="form-input w-full" oninput="window.LM_TripUI._updateSplitBreakdown('tp_gexp')" />
                </div>
              </div>
            ` : `
              <div>
                <label class="text-xs font-semibold text-muted">Amount (₹) *</label>
                <input type="number" id="tp_gexp_amount" placeholder="e.g. 500" value="${existing?.amount || ''}" class="form-input w-full" oninput="window.LM_TripUI._updateSplitBreakdown('tp_gexp')" />
              </div>
            `}

            <div class="tp-modal-grid-3">
              <div>
                <label class="text-xs font-semibold text-muted">Date</label>
                <input type="date" id="tp_gexp_date" value="${_esc(defaultDate)}" class="form-input w-full" />
              </div>
              <div>
                <label class="text-xs font-semibold text-muted">Time</label>
                <input type="time" id="tp_gexp_time" value="${_esc(defaultTime)}" class="form-input w-full" />
              </div>
              <div>
                <label class="text-xs font-semibold text-muted">Category</label>
                <select id="tp_gexp_cat" class="form-input w-full">
                  <option value="Food" ${existing?.category === 'Food' ? 'selected' : ''}>🍽️ Food &amp; Snacks</option>
                  <option value="Transit" ${existing?.category === 'Transit' ? 'selected' : ''}>🚗 Toll / Fuel / Transit</option>
                  <option value="Stay" ${existing?.category === 'Stay' ? 'selected' : ''}>🏨 Stay / Room</option>
                  <option value="Activity" ${existing?.category === 'Activity' ? 'selected' : ''}>🪂 Activity / Tickets</option>
                  <option value="Shopping" ${existing?.category === 'Shopping' ? 'selected' : ''}>🛍️ Shopping</option>
                  <option value="General" ${(!existing || existing?.category === 'General') ? 'selected' : ''}>📌 General / Misc</option>
                </select>
              </div>
            </div>

            <div class="tp-modal-grid-2">
              <div>
                <div style="display:flex; justify-content:space-between; align-items:center;">
                  <label class="text-xs font-semibold text-muted">Paid By</label>
                  <button type="button" style="font-size:10.5px; color:var(--teal); background:none; border:none; cursor:pointer; padding:0;" onclick="window.LM_TripUI.openAddFriendModal('${trip.id}', null, 'tp_gexp')">＋ Add Friend</button>
                </div>
                <select id="tp_gexp_paidby" class="form-input w-full">
                  ${(trip.persons || []).map(p => `<option value="${p.id}" ${String(defaultPayer) === String(p.id) ? 'selected' : ''}>${_esc(p.name)}</option>`).join('')}
                </select>
              </div>
              <div>
                <label class="text-xs font-semibold text-muted">Payment Method</label>
                <select id="tp_gexp_method" class="form-input w-full">
                  <option value="UPI" ${(!existing || existing?.paymentMethod === 'UPI') ? 'selected' : ''}>UPI / GPay / PhonePe</option>
                  <option value="Cash" ${existing?.paymentMethod === 'Cash' ? 'selected' : ''}>Cash</option>
                  <option value="Credit Card" ${existing?.paymentMethod === 'Credit Card' ? 'selected' : ''}>Credit Card</option>
                  <option value="Debit Card" ${existing?.paymentMethod === 'Debit Card' ? 'selected' : ''}>Debit Card</option>
                  <option value="NetBanking" ${existing?.paymentMethod === 'NetBanking' ? 'selected' : ''}>Net Banking</option>
                </select>
              </div>
            </div>

            ${this._renderSplitSectionHtml(trip, 'tp_gexp', existing)}

            ${!existing ? `
              <div style="background:rgba(0, 240, 255, 0.05); border:1px solid rgba(0, 240, 255, 0.2); border-radius:10px; padding:10px 12px;">
                <label style="display:flex; align-items:center; gap:8px; cursor:pointer; font-size:12.5px; font-weight:600; color:var(--text);">
                  <input type="checkbox" id="tp_gexp_link" checked />
                  <span>Record to LedgerMate Central Bank Account</span>
                </label>
              </div>
              ${trip.vehicleId ? `
                <div style="background:rgba(234, 179, 8, 0.08); border:1px solid rgba(234, 179, 8, 0.2); border-radius:10px; padding:10px 12px;">
                  <label style="display:flex; align-items:center; gap:8px; cursor:pointer; font-size:12.5px; font-weight:600; color:var(--text);">
                    <input type="checkbox" id="tp_gexp_sync_fuel" />
                    <span>🚗 Auto-Sync to Linked Vehicle Fuel Log</span>
                  </label>
                </div>
              ` : ''}
            ` : ''}

            <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:16px;">
              <button type="button" class="tp-btn-secondary" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
              <button type="button" class="tp-btn-primary" onclick="window.LM_TripUI._saveGeneralExpense('${trip.id}', '${existing?.id || ''}')">${existing ? 'Update Expense' : 'Save Expense'}</button>
            </div>
          </div>
        </div>
      `;

      document.body.appendChild(modal);
      setTimeout(() => {
        modal.classList.add('show');
        this._updateSplitBreakdown('tp_gexp');
      }, 10);
    },

    _saveGeneralExpense: async function (tripId, existingExpId = '') {
      const title = document.getElementById('tp_gexp_title')?.value.trim();
      const amount = Number(document.getElementById('tp_gexp_amount')?.value);
      if (!title || !amount || amount <= 0) {
        _tpNotify('Please enter a description and amount');
        return;
      }

      const trip = window.LM_TripService.getTrip(tripId);
      const splitData = this._collectSplitFromModal(trip, 'tp_gexp', amount);
      if (!splitData) return;

      const date = document.getElementById('tp_gexp_date')?.value || _todayLocalISO();
      const time = document.getElementById('tp_gexp_time')?.value || _nowTimeHHMM();
      const category = document.getElementById('tp_gexp_cat')?.value || 'General';
      const paidBy = document.getElementById('tp_gexp_paidby')?.value;
      const paymentMethod = document.getElementById('tp_gexp_method')?.value;
      const linkToCentralLedger = Boolean(document.getElementById('tp_gexp_link')?.checked);
      const syncFuel = Boolean(document.getElementById('tp_gexp_sync_fuel')?.checked);
      const receiptUrl = document.getElementById('tp_gexp_receipt_url')?.value || null;
      const localAmount = Number(document.getElementById('tp_gexp_local_amt')?.value) || amount;

      const payload = {
        title,
        amount,
        date,
        time,
        category,
        paidBy,
        paymentMethod,
        currency: trip?.currency || 'INR',
        localAmount,
        exchangeRate: trip?.exchangeRate || 1,
        receiptUrl,
        sharedWith: splitData.sharedWith,
        splitType: splitData.splitType,
        splitDetails: splitData.splitDetails
      };

      if (existingExpId) {
        await window.LM_TripService.updateGeneralExpense(tripId, existingExpId, payload);
      } else {
        await window.LM_TripService.addGeneralExpense(tripId, payload, { linkToCentralLedger, syncFuelToVehicle: syncFuel });
      }

      document.getElementById('tp_genExpModalOverlay')?.remove();
      if (typeof showToast === 'function') {
        showToast(existingExpId ? 'Expense updated!' : 'Expense logged & split updated!', 'success');
      }
      this.renderTripWorkspace(tripId);
    },

    openExpenseReceipt: async function (tripId, expId) {
      await window.LM_TripService.resolveTripReceipts(tripId);
      const trip = window.LM_TripService.getTrip(tripId);
      if (!trip) return;
      let target = (trip.expenses || []).find(e => String(e.id) === String(expId));
      if (!target) {
        (trip.plans || []).forEach(p => {
          const found = (p.expenses || []).find(e => String(e.id) === String(expId));
          if (found) target = found;
        });
      }
      if (!target) {
        (trip.accommodations || []).forEach(a => {
          const found = (a.expenses || []).find(e => String(e.id) === String(expId));
          if (found) target = found;
        });
      }
      if (target && (target.receiptUrl || target.receiptId)) {
        this.viewReceipt(target.receiptUrl || target.receiptId);
      }
    },

    deleteGeneralExpense: async function (tripId, expId) {
      if (!(await _tpConfirm('Delete this expense and revert linked ledger entry?', 'Delete Expense'))) return;
      await window.LM_TripService.deleteGeneralExpense(tripId, expId, true);
      this.renderTripWorkspace(tripId);
    },

    // ─────────────────────────────────────────────────────────────
    // 12. PACKING CHECKLIST HANDLERS
    // ─────────────────────────────────────────────────────────────
    applyPackingPreset: async function (tripId, presetKey) {
      try {
        const res = await window.LM_TripService.populatePackingPreset(tripId, presetKey);
        if (typeof showToast === 'function') {
          showToast(`🎒 Added ${res.addedCount} items to packing list!`, 'success');
        }
        this.renderTripWorkspace(tripId);
      } catch (err) {
        _tpNotify('Error applying preset: ' + err.message);
      }
    },

    addCustomPackItem: async function (tripId) {
      const itemInput = document.getElementById('tp_new_pack_item');
      const catInput = document.getElementById('tp_new_pack_cat');
      const item = itemInput?.value.trim();
      if (!item) return;
      const category = catInput?.value || 'general';
      await window.LM_TripService.addPackingItem(tripId, { item, category });
      if (itemInput) itemInput.value = '';
      this.renderTripWorkspace(tripId);
    },

    togglePackItem: async function (tripId, itemId) {
      await window.LM_TripService.togglePackingItem(tripId, itemId);
      this.renderTripWorkspace(tripId);
    },

    deletePackItem: async function (tripId, itemId) {
      await window.LM_TripService.deletePackingItem(tripId, itemId);
      this.renderTripWorkspace(tripId);
    },

    // ─────────────────────────────────────────────────────────────
    // 13. DIGITAL DOCUMENT LOCKER HANDLERS
    // ─────────────────────────────────────────────────────────────
    openAddDocModal: function (tripId, docId = null) {
      const trip = window.LM_TripService.getTrip(tripId);
      if (!trip) return;
      const existing = docId ? (trip.documents || []).find(d => d.id === docId) : null;

      const modal = document.createElement('div');
      modal.className = 'modal-overlay';
      modal.id = 'tp_docModalOverlay';
      modal.style.zIndex = '99999';

      modal.innerHTML = `
        <div class="modal tp-modal-box" style="max-width:460px; width:94vw; max-height:90vh; display:flex; flex-direction:column;">
          <div class="modal-header">
            <h3 class="modal-title font-bold text-lg">${existing ? '✏️ Edit Travel Document' : '🔒 Add Travel Document'}</h3>
            <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">×</button>
          </div>
          <div class="modal-body space-y-3 tp-modal-scroll-body" style="padding:16px;">
            <div>
              <label class="text-xs font-semibold text-muted">Document / Booking Title *</label>
              <input id="tp_doc_title" placeholder="e.g. Flight to Goa (Air India) / Taj Hotel Voucher" value="${_esc(existing?.title || '')}" class="form-input w-full" />
            </div>

            <div class="tp-modal-grid-2">
              <div>
                <label class="text-xs font-semibold text-muted">Type</label>
                <select id="tp_doc_type" class="form-input w-full">
                  <option value="flight" ${existing?.type === 'flight' ? 'selected' : ''}>✈️ Flight Ticket / Boarding</option>
                  <option value="hotel" ${existing?.type === 'hotel' ? 'selected' : ''}>🏨 Hotel / Resort Voucher</option>
                  <option value="ticket" ${existing?.type === 'ticket' ? 'selected' : ''}>🎟️ Activity / Entry Pass</option>
                  <option value="visa" ${existing?.type === 'visa' ? 'selected' : ''}>🛂 Visa / Entry Permit</option>
                  <option value="insurance" ${existing?.type === 'insurance' ? 'selected' : ''}>🛡️ Travel Insurance</option>
                  <option value="rental" ${existing?.type === 'rental' ? 'selected' : ''}>🚗 Car / Scooter Rental</option>
                  <option value="contact" ${existing?.type === 'contact' ? 'selected' : ''}>📞 Emergency Contact</option>
                  <option value="other" ${existing?.type === 'other' || !existing ? 'selected' : ''}>📄 Other Document</option>
                </select>
              </div>
              <div>
                <label class="text-xs font-semibold text-muted">PNR / Ref / Policy Code</label>
                <input id="tp_doc_code" placeholder="e.g. AI-9821, BKG-883" value="${_esc(existing?.refCode || '')}" class="form-input w-full" />
              </div>
            </div>

            <div class="tp-modal-grid-2">
              <div>
                <label class="text-xs font-semibold text-muted">Event Date (Optional)</label>
                <input type="date" id="tp_doc_date" value="${_esc(existing?.eventDate || '')}" class="form-input w-full" />
              </div>
              <div>
                <label class="text-xs font-semibold text-muted">Event Time (Optional)</label>
                <input type="time" id="tp_doc_time" value="${_esc(existing?.eventTime || '')}" class="form-input w-full" />
              </div>
            </div>

            <div>
              <label class="text-xs font-semibold text-muted">Link to Itinerary Plan (Optional)</label>
              <select id="tp_doc_plan" class="form-input w-full">
                <option value="">None</option>
                ${(trip.plans || []).map(p => `<option value="${p.id}" ${String(existing?.linkedPlanId || '') === String(p.id) ? 'selected' : ''}>Day ${p.dayNumber || 1}: ${_esc(p.title)}</option>`).join('')}
              </select>
            </div>

            <div>
              <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
                <label class="text-xs font-semibold text-muted">Attachment (File or Web Link)</label>
                <button type="button" class="tp-btn-secondary" style="padding:2px 8px; font-size:11px;" onclick="document.getElementById('tp_doc_file_input').click()">
                  📎 Upload Ticket / Pass
                </button>
              </div>
              <input type="file" id="tp_doc_file_input" accept="image/*,application/pdf" style="display:none;" onchange="window.LM_TripUI._handleDocFile(event)" />
              <input id="tp_doc_url" placeholder="https://drive.google.com/... or reservation link" value="${_esc(existing?.attachmentUrl || '')}" class="form-input w-full" />
              <div id="tp_doc_preview_chip" style="margin-top:4px; font-size:11px; color:var(--emerald); display:${existing?.attachmentUrl ? 'block' : 'none'};">
                ${existing?.attachmentUrl ? '✓ Current attachment stored' : ''}
              </div>
            </div>

            <div>
              <label class="text-xs font-semibold text-muted">Notes (Seat #, terminal, baggage allowance, emergency numbers)</label>
              <textarea id="tp_doc_notes" rows="2" placeholder="Terminal 2, Seat 14B, 15kg check-in..." class="form-input w-full">${_esc(existing?.notes || '')}</textarea>
            </div>

            <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:16px;">
              <button type="button" class="tp-btn-secondary" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
              <button type="button" class="tp-btn-primary" onclick="window.LM_TripUI._saveDocModal('${trip.id}', '${existing?.id || ''}')">Save Document</button>
            </div>
          </div>
        </div>
      `;

      document.body.appendChild(modal);
      setTimeout(() => modal.classList.add('show'), 10);
    },

    _saveDocModal: async function (tripId, docId) {
      const title = document.getElementById('tp_doc_title')?.value.trim();
      if (!title) { _tpNotify('Please enter a document title'); return; }

      const type = document.getElementById('tp_doc_type')?.value || 'other';
      const refCode = document.getElementById('tp_doc_code')?.value.trim() || '';
      const eventDate = document.getElementById('tp_doc_date')?.value || '';
      const eventTime = document.getElementById('tp_doc_time')?.value || '';
      const linkedPlanId = document.getElementById('tp_doc_plan')?.value || null;
      const attachmentUrl = document.getElementById('tp_doc_url')?.value.trim() || null;
      const notes = document.getElementById('tp_doc_notes')?.value.trim() || '';

      if (docId) {
        await window.LM_TripService.updateDocument(tripId, docId, { title, type, refCode, eventDate, eventTime, linkedPlanId, attachmentUrl, notes });
      } else {
        await window.LM_TripService.addDocument(tripId, { title, type, refCode, eventDate, eventTime, linkedPlanId, attachmentUrl, notes });
      }

      document.getElementById('tp_docModalOverlay')?.remove();
      this.renderTripWorkspace(tripId);
    },

    deleteDoc: async function (tripId, docId) {
      if (!(await _tpConfirm('Remove this document from locker?', 'Delete Document'))) return;
      await window.LM_TripService.deleteDocument(tripId, docId);
      this.renderTripWorkspace(tripId);
    },

    openDocAttachment: function (tripId, docId) {
      const trip = window.LM_TripService.getTrip(tripId);
      const doc = (trip?.documents || []).find(d => String(d.id) === String(docId));
      if (!doc || !doc.attachmentUrl) return;
      const url = String(doc.attachmentUrl).trim();
      if (url.startsWith('data:image/')) {
        this.viewReceipt(url);
        return;
      }
      if (url.startsWith('data:')) {
        try {
          const parts = url.split(',');
          const mime = (parts[0].match(/:(.*?);/) || [])[1] || 'application/octet-stream';
          const bin = atob(parts[1] || '');
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          const blobUrl = URL.createObjectURL(new Blob([bytes], { type: mime }));
          window.open(blobUrl, '_blank', 'noopener,noreferrer');
          setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
          return;
        } catch (e) {}
      }
      window.open(url, '_blank', 'noopener,noreferrer');
    },

    // ─────────────────────────────────────────────────────────────
    // 13B. ACCOMMODATIONS & HOTEL STAYS TAB + MODALS
    // ─────────────────────────────────────────────────────────────
    renderStaysTab: function (trip, container) {
      const stays = Array.isArray(trip.accommodations) ? trip.accommodations : [];
      const fin = window.LM_TripService.getTripFinancials(trip.id);
      const aStats = fin.accommodationStats || { count: 0, totalNights: 0, totalCost: 0, paidTotal: 0, balanceDue: 0 };
      const typeIcons = { hotel: '🏨', resort: '🏝️', homestay: '🏡', villa: '🏘️', hostel: '🛏️', other: '🏠' };
      const mealLabels = {
        room_only: 'Room Only', breakfast: 'Breakfast Included', half_board: 'Half Board (B+D)',
        full_board: 'Full Board', all_inclusive: 'All Inclusive'
      };

      container.innerHTML = `
        <div class="tp-wishlist-header">
          <div>
            <h3 style="font-size:16px; font-weight:700; color:var(--text); margin-bottom:2px;">
              🏨 Accommodations, Hotels &amp; Stays
            </h3>
            <p style="font-size:12.5px; color:var(--text-3); margin:0;">
              Track hotel bookings, check-in/out dates &amp; times, contact numbers, Google Maps pins, and split stay payments.
            </p>
          </div>
          <button class="tp-btn-primary" onclick="window.LM_TripUI.openAddStayModal('${trip.id}')">
            <span>＋</span> Add Hotel / Stay
          </button>
        </div>

        <div class="tp-kpi-grid" style="grid-template-columns:repeat(auto-fit, minmax(140px, 1fr)); margin-bottom:16px;">
          <div class="tp-kpi-card">
            <span class="tp-kpi-label">Total Stays</span>
            <span class="tp-kpi-value">${aStats.count}</span>
            <span class="tp-kpi-sub">${aStats.totalNights} Total Nights</span>
          </div>
          <div class="tp-kpi-card">
            <span class="tp-kpi-label">Stay Total Cost</span>
            <span class="tp-kpi-value" style="color:var(--teal);">${_fmtINR(aStats.totalCost)}</span>
            <span class="tp-kpi-sub">Booked commitments</span>
          </div>
          <div class="tp-kpi-card">
            <span class="tp-kpi-label">Paid So Far</span>
            <span class="tp-kpi-value" style="color:var(--emerald);">${_fmtINR(aStats.paidTotal)}</span>
            <span class="tp-kpi-sub">Logged &amp; split</span>
          </div>
          <div class="tp-kpi-card">
            <span class="tp-kpi-label">Balance Due</span>
            <span class="tp-kpi-value" style="color:${aStats.balanceDue > 0 ? 'var(--amber, #f59e0b)' : 'var(--emerald)'};">${_fmtINR(aStats.balanceDue)}</span>
            <span class="tp-kpi-sub">${aStats.balanceDue > 0 ? 'Pay at hotel / later' : 'Fully paid'}</span>
          </div>
        </div>

        ${stays.length === 0 ? `
          <div style="text-align:center; padding:48px 16px; background:var(--surface-card); border:1px dashed var(--border); border-radius:16px;">
            <div style="font-size:36px; margin-bottom:12px;">🏨</div>
            <h3 style="font-size:16px; font-weight:700; color:var(--text); margin-bottom:6px;">No accommodations added yet</h3>
            <p style="font-size:13px; color:var(--text-3); max-width:400px; margin:0 auto 16px;">
              Add your hotel, resort, or homestay with check-in/out dates, mobile number, Google Maps pin, and total amount so everything stays synced across PDF, WhatsApp, and Calendar.
            </p>
            <button class="tp-btn-primary" onclick="window.LM_TripUI.openAddStayModal('${trip.id}')">＋ Add First Stay</button>
          </div>
        ` : `
          <div class="space-y-3">
            ${stays.map(stay => {
              const af = window.LM_TripService.getAccommodationFinancials(stay);
              const stayMap = window.LM_TripService.getMapsUrl({ mapUrl: stay.mapUrl, location: stay.address, title: stay.name, lat: stay.lat, lng: stay.lng });
              const payPct = af.totalAmount > 0 ? Math.min(100, Math.round((af.paidTotal / af.totalAmount) * 100)) : 0;
              const statusColor = af.paymentStatus === 'paid' ? 'var(--emerald)' : (af.paymentStatus === 'partial' ? 'var(--amber, #f59e0b)' : 'var(--rose)');
              const fxLabel = (stay.currency && stay.currency !== 'INR' && stay.localAmount)
                ? ` (${window.LM_TripService.fmtCurrency(stay.localAmount, stay.currency)})`
                : '';

              return `
                <div class="tp-plan-card" style="padding:16px;">
                  <div class="tp-plan-top">
                    <div class="tp-plan-main">
                      <div class="tp-plan-cat-icon">${typeIcons[stay.propertyType] || '🏨'}</div>
                      <div class="tp-plan-content">
                        <div class="tp-plan-title">
                          ${_esc(stay.name)}
                          <span class="tp-status-pill tp-status-${stay.status === 'cancelled' ? 'wishlist' : (stay.status === 'checked_out' ? 'completed' : 'booked')}" style="margin-left:6px; font-size:10.5px;">${_esc((stay.status || 'booked').replace('_', ' '))}</span>
                        </div>
                        <div class="tp-plan-meta" style="margin-top:4px;">
                          <span class="tp-meta-tag">📅 ${_esc(stay.checkInDate || '?')} → ${_esc(stay.checkOutDate || '?')} (${af.nights} ${af.nights === 1 ? 'Night' : 'Nights'})</span>
                          <span class="tp-meta-tag tp-meta-time">⏰ In: ${_esc(stay.checkInTime || '14:00')} · Out: ${_esc(stay.checkOutTime || '11:00')}</span>
                          ${stay.phone ? `<a href="tel:${_esc(stay.phone)}" class="tp-meta-tag" style="color:var(--teal); text-decoration:none;">📞 ${_esc(stay.phone)}</a>` : ''}
                          ${stay.bookingRef ? `<span class="tp-meta-tag tp-meta-ref" style="cursor:pointer;" onclick="window.LM_TripUI.copyToClipboard('${_esc(stay.bookingRef)}')" title="Copy Booking Ref">🎫 ${_esc(stay.bookingRef)} 📋</span>` : ''}
                        </div>
                        <div class="tp-plan-meta" style="margin-top:4px;">
                          ${stayMap ? `<a href="${_esc(stayMap)}" target="_blank" rel="noopener noreferrer" onclick="window.LM_TripUI.openMapsUrl(this.href); return false;" class="tp-meta-tag tp-meta-loc">📍 ${_esc(stay.address || 'Open on Google Maps')} ↗</a>` : (stay.address ? `<span class="tp-meta-tag">📍 ${_esc(stay.address)}</span>` : '')}
                          ${stay.roomDetails ? `<span class="tp-meta-tag">🛏️ ${_esc(stay.roomDetails)}</span>` : ''}
                          ${stay.mealPlan ? `<span class="tp-meta-tag">🍽️ ${_esc(mealLabels[stay.mealPlan] || stay.mealPlan)}</span>` : ''}
                          ${stay.contactName ? `<span class="tp-meta-tag">👤 ${_esc(stay.contactName)}</span>` : ''}
                        </div>
                        ${stay.notes ? `<div class="tp-plan-notes" style="margin-top:6px;">${_esc(stay.notes)}</div>` : ''}
                        ${stay.attachmentUrl ? `
                          <div style="margin-top:6px;">
                            <button type="button" onclick="window.LM_TripUI.openStayAttachment('${trip.id}', '${stay.id}')" style="background:none; border:none; padding:0; cursor:pointer; font-size:11.5px; color:var(--teal);">
                              📎 View Booking Voucher / Receipt ↗
                            </button>
                          </div>
                        ` : ''}
                      </div>
                    </div>
                    <div class="tp-plan-actions">
                      <div class="tp-plan-action-icons">
                        ${stayMap ? `<a class="tp-icon-btn" href="${_esc(stayMap)}" target="_blank" rel="noopener noreferrer" onclick="window.LM_TripUI.openMapsUrl(this.href); return false;" title="Navigate on Google Maps">🧭</a>` : ''}
                        ${stay.phone ? `<a class="tp-icon-btn" href="tel:${_esc(stay.phone)}" title="Call Hotel">📞</a>` : ''}
                        <button class="tp-icon-btn" title="Edit Hotel / Stay" onclick="window.LM_TripUI.openAddStayModal('${trip.id}', '${stay.id}')">✏️</button>
                        <button class="tp-icon-btn" style="color:var(--rose);" title="Delete Stay" onclick="window.LM_TripUI.deleteStay('${trip.id}', '${stay.id}')">🗑️</button>
                      </div>
                    </div>
                  </div>

                  <div class="tp-plan-financials-strip" style="margin-top:10px;">
                    <div class="tp-plan-fin-data">
                      <div class="tp-plan-fin-item">
                        <span class="tp-plan-fin-label">Total:</span>
                        <span class="tp-plan-fin-val" style="color:var(--text);">${_fmtINR(af.totalAmount)}${_esc(fxLabel)}</span>
                      </div>
                      <div class="tp-plan-fin-item">
                        <span class="tp-plan-fin-label">Paid:</span>
                        <span class="tp-plan-fin-val" style="color:var(--emerald);">${_fmtINR(af.paidTotal)}</span>
                      </div>
                      <div class="tp-plan-fin-item">
                        <span class="tp-plan-fin-label">Due:</span>
                        <span class="tp-plan-fin-val" style="color:${statusColor};">${_fmtINR(af.balanceDue)} (${payPct}%)</span>
                      </div>
                      ${af.perNight > 0 ? `<span class="tp-meta-tag">${_fmtINR(af.perNight)}/night</span>` : ''}
                    </div>
                    <button class="tp-btn-log-exp" onclick="window.LM_TripUI.openStayExpenseModal('${trip.id}', '${stay.id}')">
                      <span>⚡</span> Log Stay Payment
                    </button>
                  </div>

                  ${(stay.expenses && stay.expenses.length > 0) ? `
                    <div class="tp-micro-expenses-list">
                      ${stay.expenses.map(e => {
                        const payerName = window.LM_TripService._resolvePersonName(trip, e.paidBy);
                        const splitSummary = window.LM_TripService._formatSplitSummary(trip, e);
                        const dtStamp = _formatDateTimeStamp(e.date, e.time, e.createdAt);
                        return `
                          <div class="tp-micro-exp-item">
                            <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap; min-width:0;">
                              <span>• <strong>${_esc(e.title)}</strong> (${_esc(dtStamp)} · ${_esc(e.paymentMethod || 'UPI')} · Paid by <strong>${_esc(payerName)}</strong> · ${_esc(splitSummary)}${e.linkedTxId ? ' · 🔗' : ''})</span>
                              ${(e.currency && e.currency !== 'INR' && e.localAmount) ? `<span style="background:rgba(0,240,255,0.1); color:var(--teal); font-size:10px; padding:1px 5px; border-radius:4px; font-weight:600;">${window.LM_TripService.fmtCurrency(e.localAmount, e.currency)}</span>` : ''}
                              ${(e.receiptUrl || e.receiptId) ? `<button type="button" class="tp-receipt-pill" style="border:none; background:rgba(168,85,247,0.18); color:var(--violet); font-size:10px; padding:1px 6px; border-radius:4px; cursor:pointer;" onclick="window.LM_TripUI.openExpenseReceipt('${trip.id}', '${e.id}')">📎 Bill</button>` : ''}
                            </div>
                            <div style="display:flex; align-items:center; gap:8px; flex-shrink:0;">
                              <strong style="color:var(--text); font-family:var(--font-m);">${_fmtINR(e.amount)}</strong>
                              <button class="tp-icon-btn" style="padding:1px 4px;" title="Edit Payment" onclick="window.LM_TripUI.openStayExpenseModal('${trip.id}', '${stay.id}', '${e.id}')">✏️</button>
                              <button class="tp-icon-btn" style="color:var(--rose); padding:1px 4px;" title="Delete Payment" onclick="window.LM_TripUI.deleteStayExpense('${trip.id}', '${stay.id}', '${e.id}')">×</button>
                            </div>
                          </div>
                        `;
                      }).join('')}
                    </div>
                  ` : ''}
                </div>
              `;
            }).join('')}
          </div>
        `}
      `;
    },

    openAddStayModal: function (tripId, stayId = null) {
      const trip = window.LM_TripService.getTrip(tripId);
      if (!trip) return;
      const existing = stayId ? (trip.accommodations || []).find(a => String(a.id) === String(stayId)) : null;
      const isForeign = trip.currency && trip.currency !== 'INR';
      const fxRate = existing?.exchangeRate || trip.exchangeRate || 1;
      const defFrom = existing?.checkInDate || trip.startDate || new Date().toISOString().split('T')[0];
      const defTo = existing?.checkOutDate || trip.endDate || defFrom;
      const defNights = window.LM_TripService.calculateNights(defFrom, defTo);

      const modal = document.createElement('div');
      modal.className = 'modal-overlay';
      modal.id = 'tp_stayModalOverlay';
      modal.style.zIndex = '99999';

      modal.innerHTML = `
        <div class="modal" style="max-width:560px; width:94vw; max-height:92vh; display:flex; flex-direction:column;">
          <div class="modal-header">
            <h3 class="modal-title font-bold text-lg">${existing ? '✏️ Edit Hotel / Accommodation' : '🏨 Add Hotel / Accommodation'}</h3>
            <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">×</button>
          </div>
          <div class="modal-body space-y-3" style="padding:16px; overflow-y:auto; flex:1;">
            <div class="tp-modal-grid-2-wide">
              <div>
                <label class="text-xs font-semibold text-muted">Hotel / Stay Name *</label>
                <input id="tp_stay_name" placeholder="e.g. Taj Fort Aguada Resort" value="${_esc(existing?.name || '')}" class="form-input w-full" autofocus />
              </div>
              <div>
                <label class="text-xs font-semibold text-muted">Property Type</label>
                <select id="tp_stay_type" class="form-input w-full">
                  <option value="hotel" ${(!existing || existing?.propertyType === 'hotel') ? 'selected' : ''}>🏨 Hotel</option>
                  <option value="resort" ${existing?.propertyType === 'resort' ? 'selected' : ''}>🏝️ Resort</option>
                  <option value="homestay" ${existing?.propertyType === 'homestay' ? 'selected' : ''}>🏡 Homestay</option>
                  <option value="villa" ${existing?.propertyType === 'villa' ? 'selected' : ''}>🏘️ Villa / Airbnb</option>
                  <option value="hostel" ${existing?.propertyType === 'hostel' ? 'selected' : ''}>🛏️ Hostel</option>
                  <option value="other" ${existing?.propertyType === 'other' ? 'selected' : ''}>🏠 Other</option>
                </select>
              </div>
            </div>

            <div class="tp-modal-grid-3">
              <div>
                <label class="text-xs font-semibold text-muted">From Date (Check-In)</label>
                <input type="date" id="tp_stay_from" value="${_esc(defFrom)}" class="form-input w-full" onchange="window.LM_TripUI._syncStayNights()" />
              </div>
              <div>
                <label class="text-xs font-semibold text-muted">To Date (Check-Out)</label>
                <input type="date" id="tp_stay_to" value="${_esc(defTo)}" class="form-input w-full" onchange="window.LM_TripUI._syncStayNights()" />
              </div>
              <div>
                <label class="text-xs font-semibold text-muted">Nights</label>
                <input type="number" id="tp_stay_nights" value="${defNights}" readonly class="form-input w-full" style="opacity:0.8;" />
              </div>
            </div>

            <div class="tp-modal-grid-3">
              <div>
                <label class="text-xs font-semibold text-muted">Check-In Time</label>
                <input type="time" id="tp_stay_cin_time" value="${_esc(existing?.checkInTime || '14:00')}" class="form-input w-full" />
              </div>
              <div>
                <label class="text-xs font-semibold text-muted">Check-Out Time</label>
                <input type="time" id="tp_stay_cout_time" value="${_esc(existing?.checkOutTime || '11:00')}" class="form-input w-full" />
              </div>
              <div>
                <label class="text-xs font-semibold text-muted">Status</label>
                <select id="tp_stay_status" class="form-input w-full">
                  <option value="booked" ${(!existing || existing?.status === 'booked') ? 'selected' : ''}>Booked</option>
                  <option value="shortlisted" ${existing?.status === 'shortlisted' ? 'selected' : ''}>Shortlisted</option>
                  <option value="checked_in" ${existing?.status === 'checked_in' ? 'selected' : ''}>Checked In</option>
                  <option value="checked_out" ${existing?.status === 'checked_out' ? 'selected' : ''}>Checked Out</option>
                  <option value="cancelled" ${existing?.status === 'cancelled' ? 'selected' : ''}>Cancelled</option>
                </select>
              </div>
            </div>

            <div class="tp-modal-grid-3">
              <div>
                <label class="text-xs font-semibold text-muted">Hotel Mobile No</label>
                <input type="tel" id="tp_stay_phone" placeholder="+91 98765 43210" value="${_esc(existing?.phone || '')}" class="form-input w-full" />
              </div>
              <div>
                <label class="text-xs font-semibold text-muted">Alternate Phone</label>
                <input type="tel" id="tp_stay_alt_phone" placeholder="Landline / Host" value="${_esc(existing?.alternatePhone || '')}" class="form-input w-full" />
              </div>
              <div>
                <label class="text-xs font-semibold text-muted">Host / Front Desk</label>
                <input id="tp_stay_contact" placeholder="Manager / Host" value="${_esc(existing?.contactName || '')}" class="form-input w-full" />
              </div>
            </div>

            <div>
              <label class="text-xs font-semibold text-muted">Hotel Address / Location</label>
              <input id="tp_stay_address" placeholder="e.g. Sinquerim Beach Road, Candolim, Goa" value="${_esc(existing?.address || '')}" class="form-input w-full" />
            </div>

            <div>
              <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
                <label class="text-xs font-semibold text-muted">Google Maps Link</label>
                <button type="button" class="tp-btn-secondary" style="font-size:10.5px; padding:2px 8px; color:var(--teal);" onclick="window.LM_TripUI.searchMapsHelper('tp_stay_address', 'tp_stay_name')">🔍 Find on Maps ↗</button>
              </div>
              <input id="tp_stay_map" placeholder="https://maps.app.goo.gl/... or paste Maps pin URL" value="${_esc(existing?.mapUrl || '')}" class="form-input w-full" />
            </div>

            <div class="tp-modal-grid-3">
              <div>
                <label class="text-xs font-semibold text-muted">Booking Ref / PNR</label>
                <input id="tp_stay_ref" placeholder="e.g. HTL-88912" value="${_esc(existing?.bookingRef || '')}" class="form-input w-full" />
              </div>
              <div>
                <label class="text-xs font-semibold text-muted">Rooms &amp; Guests</label>
                <input id="tp_stay_room" placeholder="2 Deluxe · 4 Guests" value="${_esc(existing?.roomDetails || '')}" class="form-input w-full" />
              </div>
              <div>
                <label class="text-xs font-semibold text-muted">Meal Plan</label>
                <select id="tp_stay_meal" class="form-input w-full">
                  <option value="room_only" ${(!existing || existing?.mealPlan === 'room_only') ? 'selected' : ''}>Room Only</option>
                  <option value="breakfast" ${existing?.mealPlan === 'breakfast' ? 'selected' : ''}>Breakfast Included</option>
                  <option value="half_board" ${existing?.mealPlan === 'half_board' ? 'selected' : ''}>Half Board (B+D)</option>
                  <option value="full_board" ${existing?.mealPlan === 'full_board' ? 'selected' : ''}>Full Board</option>
                  <option value="all_inclusive" ${existing?.mealPlan === 'all_inclusive' ? 'selected' : ''}>All Inclusive</option>
                </select>
              </div>
            </div>

            <div class="${isForeign ? 'tp-modal-grid-3' : 'tp-modal-grid-2'}">
              ${isForeign ? `
                <div>
                  <label class="text-xs font-semibold text-muted">Total (${trip.currency})</label>
                  <input type="number" step="0.01" id="tp_stay_local_amt" value="${existing?.localAmount || ''}" class="form-input w-full" oninput="const t = Math.round(Number(this.value) * ${fxRate}); document.getElementById('tp_stay_total').value = t; window.LM_TripUI._syncStayPerNight();" />
                </div>
              ` : ''}
              <div>
                <label class="text-xs font-semibold text-muted">Total Amount (₹) *</label>
                <input type="number" id="tp_stay_total" placeholder="e.g. 15000" value="${existing?.totalAmount || ''}" class="form-input w-full" oninput="window.LM_TripUI._syncStayPerNight(); const ip=document.getElementById('tp_stay_init_paid'); if(ip && !ip.value) { ip.value=this.value; window.LM_TripUI._updateSplitBreakdown('tp_stay_init'); }" />
              </div>
              <div>
                <label class="text-xs font-semibold text-muted">Per Night (₹)</label>
                <input type="number" id="tp_stay_per_night" placeholder="e.g. 5000" value="${existing?.pricePerNight || ''}" class="form-input w-full" oninput="const n = Number(document.getElementById('tp_stay_nights')?.value) || 1; document.getElementById('tp_stay_total').value = Math.round((Number(this.value) || 0) * n);" />
              </div>
            </div>

            ${!existing ? `
              <div style="background:rgba(0,240,255,0.05); border:1px solid rgba(0,240,255,0.2); border-radius:10px; padding:10px 12px;">
                <label style="display:flex; align-items:center; gap:8px; cursor:pointer; font-size:12.5px; font-weight:600; color:var(--text);">
                  <input type="checkbox" id="tp_stay_log_now" onchange="const w=document.getElementById('tp_stay_init_pay_wrap'); if(w){ w.style.display=this.checked?'block':'none'; if(this.checked){ const p=document.getElementById('tp_stay_init_paid'); const t=document.getElementById('tp_stay_total'); if(p && t && !p.value) p.value=t.value; window.LM_TripUI._updateSplitBreakdown('tp_stay_init'); } }" />
                  <span>💳 Record Advance / Full Payment Now</span>
                </label>
                <div id="tp_stay_init_pay_wrap" style="display:none; margin-top:10px;" class="space-y-2">
                  <div class="tp-modal-grid-2">
                    <div>
                      <label class="text-xs font-semibold text-muted">Paid Amount (₹)</label>
                      <input type="number" id="tp_stay_init_paid" placeholder="Same as Total or Advance" class="form-input w-full" oninput="document.getElementById('tp_stay_init_amount').value = this.value; window.LM_TripUI._updateSplitBreakdown('tp_stay_init')" />
                      <input type="hidden" id="tp_stay_init_amount" value="0" />
                    </div>
                    <div>
                      <label class="text-xs font-semibold text-muted">Paid By</label>
                      <select id="tp_stay_init_paidby" class="form-input w-full">
                        ${(trip.persons || []).map(p => `<option value="${p.id}" ${String(_getDefaultPayerId(trip)) === String(p.id) ? 'selected' : ''}>${_esc(p.name)}</option>`).join('')}
                      </select>
                    </div>
                  </div>
                  ${this._renderSplitSectionHtml(trip, 'tp_stay_init', null)}
                </div>
              </div>
            ` : ''}

            <div>
              <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
                <label class="text-xs font-semibold text-muted">Booking Voucher / Confirmation File or Link</label>
                <button type="button" class="tp-btn-secondary" style="padding:2px 8px; font-size:11px;" onclick="document.getElementById('tp_stay_file_input').click()">📎 Upload Voucher</button>
              </div>
              <input type="file" id="tp_stay_file_input" accept="image/*,application/pdf" style="display:none;" onchange="window.LM_TripUI._handleStayVoucherFile(event)" />
              <input id="tp_stay_url" placeholder="https://... or uploaded file" value="${_esc(existing?.attachmentUrl || '')}" class="form-input w-full" />
              <div id="tp_stay_preview_chip" style="margin-top:4px; font-size:11px; color:var(--emerald); display:${existing?.attachmentUrl ? 'block' : 'none'};">
                ${existing?.attachmentUrl ? '✓ Current voucher stored' : ''}
              </div>
            </div>

            <div>
              <label class="text-xs font-semibold text-muted">Notes (Cancellation policy, Wi-Fi, Parking, Early check-in)</label>
              <textarea id="tp_stay_notes" rows="2" placeholder="Free cancellation till Dec 18, free breakfast & parking..." class="form-input w-full">${_esc(existing?.notes || '')}</textarea>
            </div>

            <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:14px;">
              <button type="button" class="tp-btn-secondary" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
              <button type="button" class="tp-btn-primary" onclick="window.LM_TripUI._saveStayModal('${trip.id}', '${existing?.id || ''}')">${existing ? 'Save Changes' : 'Save Hotel / Stay'}</button>
            </div>
          </div>
        </div>
      `;

      document.body.appendChild(modal);
      setTimeout(() => modal.classList.add('show'), 10);
    },

    _syncStayNights: function () {
      const from = document.getElementById('tp_stay_from')?.value;
      const to = document.getElementById('tp_stay_to')?.value;
      const nightsEl = document.getElementById('tp_stay_nights');
      if (nightsEl && from && to) {
        nightsEl.value = window.LM_TripService.calculateNights(from, to);
        this._syncStayPerNight();
      }
    },

    _syncStayPerNight: function () {
      const nights = Number(document.getElementById('tp_stay_nights')?.value) || 1;
      const total = Number(document.getElementById('tp_stay_total')?.value) || 0;
      const pnEl = document.getElementById('tp_stay_per_night');
      if (pnEl && total > 0) {
        pnEl.value = Math.round(total / nights);
      }
    },

    _handleStayVoucherFile: async function (event) {
      const file = event.target.files && event.target.files[0];
      if (!file) return;
      const res = await this._compressImageFile(file, 1280, 0.75);
      if (!res || !res.dataUrl) return;
      const urlEl = document.getElementById('tp_stay_url');
      const prevEl = document.getElementById('tp_stay_preview_chip');
      if (urlEl) urlEl.value = res.dataUrl;
      if (prevEl) {
        prevEl.style.display = 'block';
        prevEl.textContent = `✓ Attached ${file.name} (${Math.round((res.compressedSize || file.size) / 1024)} KB)`;
      }
    },

    openStayAttachment: function (tripId, stayId) {
      const trip = window.LM_TripService.getTrip(tripId);
      const stay = (trip?.accommodations || []).find(a => String(a.id) === String(stayId));
      if (!stay || !stay.attachmentUrl) return;
      const url = String(stay.attachmentUrl).trim();
      if (url.startsWith('data:image/')) {
        this.viewReceipt(url);
        return;
      }
      if (url.startsWith('data:')) {
        try {
          const parts = url.split(',');
          const mime = (parts[0].match(/:(.*?);/) || [])[1] || 'application/octet-stream';
          const bin = atob(parts[1] || '');
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          const blobUrl = URL.createObjectURL(new Blob([bytes], { type: mime }));
          window.open(blobUrl, '_blank', 'noopener,noreferrer');
          setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
          return;
        } catch (e) {}
      }
      window.open(url, '_blank', 'noopener,noreferrer');
    },

    _saveStayModal: async function (tripId, stayId) {
      const name = document.getElementById('tp_stay_name')?.value.trim();
      if (!name) { _tpNotify('Please enter a hotel or accommodation name'); return; }

      const checkInDate = document.getElementById('tp_stay_from')?.value || '';
      const checkOutDate = document.getElementById('tp_stay_to')?.value || checkInDate;
      if (checkInDate && checkOutDate && checkOutDate < checkInDate) {
        _tpNotify('Check-out date cannot be before check-in date');
        return;
      }

      const trip = window.LM_TripService.getTrip(tripId);
      const totalAmount = Number(document.getElementById('tp_stay_total')?.value) || 0;
      const localAmtInp = document.getElementById('tp_stay_local_amt');
      const localAmount = localAmtInp ? (Number(localAmtInp.value) || 0) : totalAmount;

      const payload = {
        name,
        propertyType: document.getElementById('tp_stay_type')?.value || 'hotel',
        checkInDate,
        checkOutDate,
        checkInTime: document.getElementById('tp_stay_cin_time')?.value || '14:00',
        checkOutTime: document.getElementById('tp_stay_cout_time')?.value || '11:00',
        status: document.getElementById('tp_stay_status')?.value || 'booked',
        phone: document.getElementById('tp_stay_phone')?.value.trim() || '',
        alternatePhone: document.getElementById('tp_stay_alt_phone')?.value.trim() || '',
        contactName: document.getElementById('tp_stay_contact')?.value.trim() || '',
        address: document.getElementById('tp_stay_address')?.value.trim() || '',
        mapUrl: document.getElementById('tp_stay_map')?.value.trim() || '',
        bookingRef: document.getElementById('tp_stay_ref')?.value.trim() || '',
        roomDetails: document.getElementById('tp_stay_room')?.value.trim() || '',
        mealPlan: document.getElementById('tp_stay_meal')?.value || 'room_only',
        currency: trip?.currency || 'INR',
        exchangeRate: trip?.exchangeRate || 1,
        localAmount,
        totalAmount,
        pricePerNight: Number(document.getElementById('tp_stay_per_night')?.value) || 0,
        attachmentUrl: document.getElementById('tp_stay_url')?.value.trim() || null,
        notes: document.getElementById('tp_stay_notes')?.value.trim() || ''
      };

      try {
        if (stayId) {
          await window.LM_TripService.updateAccommodation(tripId, stayId, payload);
        } else {
          const created = await window.LM_TripService.addAccommodation(tripId, payload);
          const logNow = Boolean(document.getElementById('tp_stay_log_now')?.checked);
          const initPaid = Number(document.getElementById('tp_stay_init_paid')?.value) || totalAmount;
          const initPaidBy = document.getElementById('tp_stay_init_paidby')?.value;
          if (logNow && initPaid > 0) {
            const initAmtHidden = document.getElementById('tp_stay_init_amount');
            if (initAmtHidden) initAmtHidden.value = initPaid;
            const splitData = this._collectSplitFromModal(trip, 'tp_stay_init', initPaid);
            if (!splitData) return;
            await window.LM_TripService.addAccommodationExpense(tripId, created.id, {
              title: `${created.name} Booking Payment`,
              amount: initPaid,
              currency: 'INR',
              localAmount: initPaid,
              date: checkInDate || _todayLocalISO(),
              time: _nowTimeHHMM(),
              paidBy: initPaidBy,
              paymentMethod: 'UPI',
              sharedWith: splitData.sharedWith,
              splitType: splitData.splitType,
              splitDetails: splitData.splitDetails
            });
          }
        }
        document.getElementById('tp_stayModalOverlay')?.remove();
        this.activeTab = 'stays';
        this.renderTripWorkspace(tripId);
      } catch (err) {
        _tpNotify(err.message || 'Failed to save accommodation');
      }
    },

    deleteStay: async function (tripId, stayId) {
      if (!(await _tpConfirm('Delete this hotel stay and its logged payments?', 'Delete Stay'))) return;
      await window.LM_TripService.deleteAccommodation(tripId, stayId, true);
      this.renderTripWorkspace(tripId);
    },

    openStayExpenseModal: function (tripId, stayId, existingExpId = null) {
      const trip = window.LM_TripService.getTrip(tripId);
      const stay = (trip?.accommodations || []).find(a => String(a.id) === String(stayId));
      if (!trip || !stay) return;

      const existing = existingExpId ? (stay.expenses || []).find(e => String(e.id) === String(existingExpId)) : null;
      const af = window.LM_TripService.getAccommodationFinancials(stay);
      const defaultAmount = existing ? existing.amount : (af.balanceDue > 0 ? af.balanceDue : (af.totalAmount || ''));
      const isForeign = trip.currency && trip.currency !== 'INR';
      const fxRate = existing?.exchangeRate || trip.exchangeRate || 1;
      const defaultDate = existing?.date || stay.checkInDate || _todayLocalISO();
      const defaultTime = existing?.time || _nowTimeHHMM();
      const defaultPayer = _getDefaultPayerId(trip, existing);

      const modal = document.createElement('div');
      modal.className = 'modal-overlay';
      modal.id = 'tp_stayExpModalOverlay';
      modal.style.zIndex = '99999';

      modal.innerHTML = `
        <div class="modal tp-modal-box" style="max-width:500px; width:94vw; max-height:90vh; display:flex; flex-direction:column;">
          <div class="modal-header">
            <h3 class="modal-title font-bold text-lg">${existing ? '✏️ Edit Stay Payment' : '💳 Log Stay Payment'}</h3>
            <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">×</button>
          </div>
          <div class="modal-body space-y-3 tp-modal-scroll-body" style="padding:16px;">
            <p style="font-size:12.5px; color:var(--text-2); margin-bottom:10px;">
              Stay: <strong style="color:var(--text);">${_esc(stay.name)}</strong> (Total: ${_fmtINR(af.totalAmount)} · Due: ${_fmtINR(af.balanceDue)})
            </p>

            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
              <label class="text-xs font-semibold text-muted">Payment Description *</label>
              <button type="button" class="tp-btn-secondary" style="font-size:11px; padding:2px 8px; color:var(--teal);" onclick="window.LM_TripUI.triggerReceiptScan('tp_sexp_title', 'tp_sexp_amount', 'tp_sexp_receipt_preview', 'tp_sexp_receipt_url')">
                📷 Scan Bill / Receipt
              </button>
            </div>
            <input id="tp_sexp_title" placeholder="e.g. Hotel Advance / Check-in Balance" value="${_esc(existing ? existing.title : `${stay.name} Stay Payment`)}" class="form-input w-full" />
            <input type="file" id="tp_receipt_hidden_file" accept="image/*" style="display:none;" onchange="window.LM_TripUI._handleReceiptFile(event, 'tp_sexp_title', 'tp_sexp_amount', 'tp_sexp_receipt_preview', 'tp_sexp_receipt_url')" />
            <input type="hidden" id="tp_sexp_receipt_url" value="${_esc(existing?.receiptUrl || '')}" />
            <div id="tp_sexp_receipt_preview" style="display:${existing?.receiptUrl ? 'block' : 'none'};">
              ${existing?.receiptUrl ? `<span style="font-size:11px; color:var(--emerald);">📎 Bill attached</span>` : ''}
            </div>

            ${isForeign ? `
              <div class="tp-modal-grid-2">
                <div>
                  <label class="text-xs font-semibold text-muted">Amount in ${trip.currency}</label>
                  <input type="number" step="0.01" id="tp_sexp_local_amt" value="${existing?.localAmount || ''}" class="form-input w-full" oninput="document.getElementById('tp_sexp_amount').value = Math.round(Number(this.value) * ${fxRate}); window.LM_TripUI._updateSplitBreakdown('tp_sexp')" />
                </div>
                <div>
                  <label class="text-xs font-semibold text-muted">Amount in INR (₹) *</label>
                  <input type="number" id="tp_sexp_amount" value="${defaultAmount}" class="form-input w-full" oninput="window.LM_TripUI._updateSplitBreakdown('tp_sexp')" />
                </div>
              </div>
              <div class="tp-modal-grid-2">
                <div>
                  <label class="text-xs font-semibold text-muted">Date</label>
                  <input type="date" id="tp_sexp_date" value="${_esc(defaultDate)}" class="form-input w-full" />
                </div>
                <div>
                  <label class="text-xs font-semibold text-muted">Time</label>
                  <input type="time" id="tp_sexp_time" value="${_esc(defaultTime)}" class="form-input w-full" />
                </div>
              </div>
            ` : `
              <div class="tp-modal-grid-3">
                <div>
                  <label class="text-xs font-semibold text-muted">Amount (₹) *</label>
                  <input type="number" id="tp_sexp_amount" value="${defaultAmount}" class="form-input w-full" oninput="window.LM_TripUI._updateSplitBreakdown('tp_sexp')" />
                </div>
                <div>
                  <label class="text-xs font-semibold text-muted">Date</label>
                  <input type="date" id="tp_sexp_date" value="${_esc(defaultDate)}" class="form-input w-full" />
                </div>
                <div>
                  <label class="text-xs font-semibold text-muted">Time</label>
                  <input type="time" id="tp_sexp_time" value="${_esc(defaultTime)}" class="form-input w-full" />
                </div>
              </div>
            `}

            <div class="tp-modal-grid-2">
              <div>
                <div style="display:flex; justify-content:space-between; align-items:center;">
                  <label class="text-xs font-semibold text-muted">Paid By</label>
                  <button type="button" style="font-size:10.5px; color:var(--teal); background:none; border:none; cursor:pointer; padding:0;" onclick="window.LM_TripUI.openAddFriendModal('${trip.id}', null, 'tp_sexp')">＋ Add Friend</button>
                </div>
                <select id="tp_sexp_paidby" class="form-input w-full">
                  ${(trip.persons || []).map(p => `<option value="${p.id}" ${String(defaultPayer) === String(p.id) ? 'selected' : ''}>${_esc(p.name)}</option>`).join('')}
                </select>
              </div>
              <div>
                <label class="text-xs font-semibold text-muted">Payment Method</label>
                <select id="tp_sexp_method" class="form-input w-full">
                  <option value="UPI" ${(!existing || existing?.paymentMethod === 'UPI') ? 'selected' : ''}>UPI / GPay / PhonePe</option>
                  <option value="Credit Card" ${existing?.paymentMethod === 'Credit Card' ? 'selected' : ''}>Credit Card</option>
                  <option value="Debit Card" ${existing?.paymentMethod === 'Debit Card' ? 'selected' : ''}>Debit Card</option>
                  <option value="Cash" ${existing?.paymentMethod === 'Cash' ? 'selected' : ''}>Cash</option>
                  <option value="NetBanking" ${existing?.paymentMethod === 'NetBanking' ? 'selected' : ''}>Net Banking</option>
                </select>
              </div>
            </div>

            ${this._renderSplitSectionHtml(trip, 'tp_sexp', existing)}

            ${!existing ? `
              <div style="background:rgba(0, 240, 255, 0.05); border:1px solid rgba(0, 240, 255, 0.2); border-radius:10px; padding:10px 12px;">
                <label style="display:flex; align-items:center; gap:8px; cursor:pointer; font-size:12.5px; font-weight:600; color:var(--text);">
                  <input type="checkbox" id="tp_sexp_link" checked />
                  <span>Record to LedgerMate Central Bank Account</span>
                </label>
              </div>
            ` : ''}

            <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:16px;">
              <button type="button" class="tp-btn-secondary" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
              <button type="button" class="tp-btn-primary" onclick="window.LM_TripUI._saveStayExpense('${trip.id}', '${stay.id}', '${existing?.id || ''}')">${existing ? 'Update Payment' : 'Save Payment'}</button>
            </div>
          </div>
        </div>
      `;

      document.body.appendChild(modal);
      setTimeout(() => {
        modal.classList.add('show');
        this._updateSplitBreakdown('tp_sexp');
      }, 10);
    },

    _saveStayExpense: async function (tripId, stayId, existingExpId = '') {
      const title = document.getElementById('tp_sexp_title')?.value.trim();
      const amount = Number(document.getElementById('tp_sexp_amount')?.value);
      if (!title || !amount || amount <= 0) {
        _tpNotify('Please enter a valid description and positive amount');
        return;
      }

      const trip = window.LM_TripService.getTrip(tripId);
      const splitData = this._collectSplitFromModal(trip, 'tp_sexp', amount);
      if (!splitData) return;

      const payload = {
        title,
        amount,
        date: document.getElementById('tp_sexp_date')?.value || _todayLocalISO(),
        time: document.getElementById('tp_sexp_time')?.value || _nowTimeHHMM(),
        paidBy: document.getElementById('tp_sexp_paidby')?.value,
        paymentMethod: document.getElementById('tp_sexp_method')?.value,
        currency: trip?.currency || 'INR',
        localAmount: Number(document.getElementById('tp_sexp_local_amt')?.value) || amount,
        exchangeRate: trip?.exchangeRate || 1,
        receiptUrl: document.getElementById('tp_sexp_receipt_url')?.value || null,
        sharedWith: splitData.sharedWith,
        splitType: splitData.splitType,
        splitDetails: splitData.splitDetails
      };

      if (existingExpId) {
        await window.LM_TripService.updateAccommodationExpense(tripId, stayId, existingExpId, payload);
      } else {
        const linkToCentralLedger = Boolean(document.getElementById('tp_sexp_link')?.checked);
        await window.LM_TripService.addAccommodationExpense(tripId, stayId, payload, { linkToCentralLedger });
      }

      document.getElementById('tp_stayExpModalOverlay')?.remove();
      this.renderTripWorkspace(tripId);
    },

    deleteStayExpense: async function (tripId, stayId, expId) {
      if (!(await _tpConfirm('Delete this stay payment?', 'Delete Payment'))) return;
      await window.LM_TripService.deleteAccommodationExpense(tripId, stayId, expId, true);
      this.renderTripWorkspace(tripId);
    },

    copyToClipboard: function (text) {
      if (!text) return;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(() => {
          if (typeof showToast === 'function') showToast('📋 Copied to clipboard!', 'info');
        }).catch(() => {
          prompt('Copy reference code:', text);
        });
      } else {
        prompt('Copy reference code:', text);
      }
    },

    // ─────────────────────────────────────────────────────────────
    // 14. UPI QR & RECEIPT LIGHTBOX MODALS
    // ─────────────────────────────────────────────────────────────
    openUpiQrModal: function (fromName, toName, amount, tripName, tripId = null, toId = null) {
      amount = Math.round((Number(amount) || 0) * 100) / 100;
      let vpa = '';
      let payeeId = toId;
      if (tripId && window.LM_TripService) {
        const trip = window.LM_TripService.getTrip(tripId);
        if (trip) {
          const payee = (trip.persons || []).find(p => p.id === toId || p.name === toName);
          if (payee) {
            payeeId = payee.id;
            if (payee.upiId && payee.upiId.trim()) vpa = payee.upiId.trim();
          }
        }
      }
      if (!vpa && typeof toName === 'string' && toName.includes('@')) {
        vpa = toName;
      }

      const modal = document.createElement('div');
      modal.className = 'modal-overlay';
      modal.id = 'tp_upiQrModalOverlay';
      modal.style.zIndex = '99999';

      if (!vpa) {
        modal.innerHTML = `
          <div class="modal tp-modal-box" style="max-width:360px; width:92vw; text-align:center;">
            <div class="modal-header">
              <h3 class="modal-title font-bold text-base">📱 UPI ID Needed</h3>
              <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">×</button>
            </div>
            <div class="modal-body" style="padding:20px 16px;">
              <div style="font-size:32px; margin-bottom:8px;">⚡</div>
              <div style="font-size:14px; font-weight:700; color:var(--text); margin-bottom:6px;">
                ${_esc(toName)} has no UPI ID saved
              </div>
              <p style="font-size:12.5px; color:var(--text-3); margin-bottom:16px;">
                Add ${_esc(toName)}'s UPI ID to generate a 1-tap payment QR for <strong>${_fmtINR(amount)}</strong>.
              </p>
              <div style="display:flex; justify-content:center; gap:8px;">
                <button type="button" class="tp-btn-secondary" onclick="this.closest('.modal-overlay').remove()">Close</button>
                ${tripId && payeeId ? `
                  <button type="button" class="tp-btn-primary" onclick="this.closest('.modal-overlay').remove(); window.LM_TripUI.openAddFriendModal('${tripId}', '${payeeId}')">＋ Add UPI ID</button>
                ` : ''}
              </div>
            </div>
          </div>
        `;
        document.body.appendChild(modal);
        setTimeout(() => modal.classList.add('show'), 10);
        return;
      }

      const note = encodeURIComponent(`${tripName || 'Trip'} split - ${fromName} to ${toName}`);
      const cleanPayee = encodeURIComponent(toName || 'Trip Partner');
      const upiUrl = `upi://pay?pa=${vpa}&pn=${cleanPayee}&am=${amount}&tn=${note}&cu=INR`;

      let qrSvg = '';
      if (typeof window !== 'undefined' && window.LM_QRCode && typeof window.LM_QRCode.generateSvg === 'function') {
        qrSvg = window.LM_QRCode.generateSvg(upiUrl, { size: 210, margin: 2 });
      } else {
        qrSvg = `<div style="padding:24px; color:#333; font-size:12px; font-family:var(--font-m);">UPI Pay: ${upiUrl}</div>`;
      }

      modal.innerHTML = `
        <div class="modal tp-modal-box" style="max-width:360px; width:92vw; text-align:center;">
          <div class="modal-header">
            <h3 class="modal-title font-bold text-base">📱 UPI Settlement QR</h3>
            <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">×</button>
          </div>
          <div class="modal-body" style="padding:20px 16px;">
            <div style="font-size:14px; font-weight:700; color:var(--text); margin-bottom:2px;">
              ${_esc(fromName)} ➔ ${_esc(toName)}
            </div>
            <div style="font-size:24px; font-weight:800; color:var(--teal); font-family:var(--font-m); margin-bottom:8px;">
              ${_fmtINR(amount)}
            </div>
            <div style="font-size:12px; color:var(--text-2); margin-bottom:12px;">⚡ Payee VPA: <strong>${_esc(vpa)}</strong></div>

            <div style="background:#ffffff; padding:12px; border-radius:12px; display:inline-block; margin-bottom:14px; box-shadow:0 4px 16px rgba(0,0,0,0.2);">
              ${qrSvg}
            </div>

            <p style="font-size:12px; color:var(--text-3); margin-bottom:14px;">
              Scan using any UPI App (GPay, PhonePe, Paytm, BHIM) · 100% Offline
            </p>

            <div style="display:flex; justify-content:center; gap:8px;">
              <a href="${upiUrl}" class="tp-btn-primary" style="text-decoration:none; padding:8px 14px; font-size:12px;">⚡ Open UPI App</a>
              <button type="button" class="tp-btn-secondary" style="font-size:12px; padding:8px 12px;" onclick="window.LM_TripUI.copyToClipboard('${upiUrl}')">📋 Copy Link</button>
            </div>
          </div>
        </div>
      `;

      document.body.appendChild(modal);
      setTimeout(() => modal.classList.add('show'), 10);
    },

    triggerReceiptScan: function (titleInputId, amountInputId, previewId, receiptUrlInputId) {
      if (window.LM_ReceiptOCR && typeof window.LM_ReceiptOCR.openReceiptScannerModal === 'function') {
        window.LM_ReceiptOCR.openReceiptScannerModal((data) => {
          const titleEl = document.getElementById(titleInputId);
          const amtEl = document.getElementById(amountInputId);
          const previewEl = document.getElementById(previewId);
          const urlInpEl = document.getElementById(receiptUrlInputId);

          if (titleEl && data.merchant) titleEl.value = data.merchant;
          if (amtEl && data.amount > 0) amtEl.value = data.amount;
          if (data.receiptUrl || data.receiptId) {
            if (urlInpEl) urlInpEl.value = data.receiptUrl || data.receiptId;
            if (previewEl) {
              previewEl.style.display = 'block';
              previewEl.innerHTML = `<span style="font-size:11px; color:var(--emerald);">📎 Bill attached (${data.merchant || 'Receipt'})</span>`;
            }
          }
          if (typeof showToast === 'function') showToast('📷 Receipt scanned & applied!', 'success');
        });
      } else {
        const fileInput = document.getElementById('tp_receipt_hidden_file');
        if (fileInput) fileInput.click();
      }
    },

    _compressImageFile: function (file, maxDimension = 1280, quality = 0.75) {
      return new Promise((resolve) => {
        if (!file) return resolve(null);
        if (!file.type || !file.type.startsWith('image/')) {
          const reader = new FileReader();
          reader.onload = (e) => resolve({ dataUrl: e.target.result, fileName: file.name, isPdf: file.type === 'application/pdf', compressedSize: file.size });
          reader.onerror = () => resolve(null);
          reader.readAsDataURL(file);
          return;
        }

        const reader = new FileReader();
        reader.onload = (e) => {
          const img = new Image();
          img.onload = () => {
            let width = img.naturalWidth || img.width;
            let height = img.naturalHeight || img.height;

            if (width > maxDimension || height > maxDimension) {
              if (width > height) {
                height = Math.round((height * maxDimension) / width);
                width = maxDimension;
              } else {
                width = Math.round((width * maxDimension) / height);
                height = maxDimension;
              }
            }

            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, width, height);

            const compressedDataUrl = canvas.toDataURL('image/jpeg', quality);
            resolve({
              dataUrl: compressedDataUrl,
              fileName: file.name,
              isPdf: false,
              originalSize: file.size,
              compressedSize: Math.round(compressedDataUrl.length * 0.75)
            });
          };
          img.onerror = () => resolve({ dataUrl: e.target.result, fileName: file.name, compressedSize: file.size });
          img.src = e.target.result;
        };
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(file);
      });
    },

    _handleReceiptFile: async function (event, titleInputId, amountInputId, previewId, receiptUrlInputId) {
      const file = event.target.files && event.target.files[0];
      if (!file) return;

      const res = await this._compressImageFile(file, 1280, 0.75);
      if (!res || !res.dataUrl) return;

      const urlInpEl = document.getElementById(receiptUrlInputId);
      const previewEl = document.getElementById(previewId);
      if (urlInpEl) urlInpEl.value = res.dataUrl;
      if (previewEl) {
        previewEl.style.display = 'block';
        previewEl.innerHTML = `
          <div style="display:flex; align-items:center; gap:8px; margin-top:4px;">
            <img src="${res.dataUrl}" style="width:40px; height:40px; object-fit:cover; border-radius:6px; border:1px solid var(--border);" />
            <span style="font-size:11px; color:var(--emerald);">📎 Bill attached (${file.name} · ${Math.round((res.compressedSize || file.size)/1024)} KB)</span>
          </div>
        `;
      }
      if (typeof showToast === 'function') showToast('📷 Bill image compressed & attached!', 'success');
    },

    _handleDocFile: async function (event) {
      const file = event.target.files && event.target.files[0];
      if (!file) return;

      const res = await this._compressImageFile(file, 1280, 0.75);
      if (!res || !res.dataUrl) return;

      const urlEl = document.getElementById('tp_doc_url');
      const prevEl = document.getElementById('tp_doc_preview_chip');
      if (urlEl) urlEl.value = res.dataUrl;
      if (prevEl) {
        prevEl.style.display = 'block';
        prevEl.textContent = `✓ Attached ${file.name} (${Math.round((res.compressedSize || file.size) / 1024)} KB)`;
      }
      if (typeof showToast === 'function') showToast('📎 File attached to document locker!', 'success');
    },

    viewReceipt: function (urlOrId) {
      if (!urlOrId) return;
      const modal = document.createElement('div');
      modal.className = 'modal-overlay';
      modal.id = 'tp_receiptLightbox';
      modal.style.zIndex = '99999';

      modal.innerHTML = `
        <div class="modal" style="max-width:540px; width:94vw; padding:0; overflow:hidden;">
          <div class="modal-header" style="padding:12px 16px;">
            <h3 class="modal-title font-bold text-sm">📎 Attached Bill / Receipt</h3>
            <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">×</button>
          </div>
          <div style="padding:16px; text-align:center; background:#0b1120; max-height:75vh; overflow-y:auto;">
            <img src="${_esc(urlOrId)}" alt="Receipt" style="max-width:100%; height:auto; border-radius:8px; display:inline-block;" onerror="this.alt='Unable to preview image file.'" />
          </div>
          <div style="padding:10px 16px; display:flex; justify-content:flex-end;">
            <button type="button" class="tp-btn-secondary" onclick="this.closest('.modal-overlay').remove()">Close</button>
          </div>
        </div>
      `;

      document.body.appendChild(modal);
      setTimeout(() => modal.classList.add('show'), 10);
    },

    // ─────────────────────────────────────────────────────────────
    // 15. VOICE LOGGING & OFFLINE PRINT / PDF
    // ─────────────────────────────────────────────────────────────
    startVoiceLog: function (tripId) {
      const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SpeechRecognition) {
        const text = prompt('🎙️ Voice input not supported in this browser. Enter quick expense description & amount:\n(e.g. "Beach cafe snacks 450")');
        if (text) this._parseAndOpenQuickExpense(tripId, text);
        return;
      }

      const recognition = new SpeechRecognition();
      recognition.lang = 'en-IN';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;

      if (typeof showToast === 'function') {
        showToast('🎙️ Listening... Say your expense (e.g. "Dinner at cafe 850")', 'info');
      }

      recognition.onresult = (event) => {
        const transcript = event.results[0][0].transcript;
        if (typeof showToast === 'function') showToast(`🎙️ Heard: "${transcript}"`, 'info');
        this._parseAndOpenQuickExpense(tripId, transcript);
      };

      recognition.onerror = (e) => {
        console.warn('[TripUI] Speech recognition error:', e);
        if (typeof showToast === 'function') showToast('Voice recognition ended. Opening expense form.', 'info');
        this.openGeneralExpenseModal(tripId);
      };

      try {
        recognition.start();
      } catch (e) {
        this.openGeneralExpenseModal(tripId);
      }
    },

    _parseAndOpenQuickExpense: function (tripId, transcript) {
      const match = transcript.match(/\d+(\.\d+)?/);
      const amount = match ? Number(match[0]) : '';
      let title = transcript.replace(/\d+(\.\d+)?/g, '').replace(/\b(spent|for|rupees|rs|inr|paid)\b/gi, '').trim();
      if (!title) title = 'Trip Expense';

      this.openGeneralExpenseModal(tripId);
      setTimeout(() => {
        const tInp = document.getElementById('tp_gexp_title');
        const aInp = document.getElementById('tp_gexp_amount');
        if (tInp && title) tInp.value = title.charAt(0).toUpperCase() + title.slice(1);
        if (aInp && amount) {
          aInp.value = amount;
          this._updateSplitBreakdown('tp_gexp');
        }
      }, 150);
    },

    printTripItinerary: function (tripId) {
      this.openPrintableStatementModal(tripId);
    },

    confirmSettlement: async function (tripId, fromId, toId, amount, isIncremental = false, opts = {}) {
      if (!opts.skipModal && typeof document !== 'undefined' && document.body) {
        this.openPartialSettlementModal(tripId, fromId, toId, { fullMode: true, prefillAmount: amount });
        return;
      }
      await window.LM_TripService.updateSettlementPayment(tripId, fromId, toId, amount, {
        linkToCentralLedger: Boolean(opts.linkToCentralLedger),
        account: opts.account || 'Bank',
        incremental: Boolean(isIncremental)
      });
      if (typeof showToast === 'function') {
        showToast(opts.linkToCentralLedger ? '✅ Settlement confirmed & recorded in Ledger!' : '✅ Settlement marked paid!', 'success');
      }
      this.renderTripWorkspace(tripId);
    },

    deleteSettlementInstallment: async function (tripId, fromId, toId, entryId) {
      await window.LM_TripService.deleteSettlementInstallment(tripId, fromId, toId, entryId);
      if (typeof showToast === 'function') {
        showToast('↩ Partial entry undone & balance updated', 'info');
      }
      this.renderTripWorkspace(tripId);
    },

    openPartialSettlementModal: function (tripId, fromId, toId, options = {}) {
      const trip = window.LM_TripService.getTrip(tripId);
      if (!trip) return;
      const payments = window.LM_TripService.calculateSettlements(tripId);
      const settlement = payments.find(p =>
        (String(p.fromId || p.from) === String(fromId) && String(p.toId || p.to) === String(toId)) ||
        (p.from === fromId && p.to === toId)
      );
      if (!settlement) {
        if (typeof showToast === 'function') showToast('Settlement balance not found', 'error');
        return;
      }

      const fullMode = Boolean(options && options.fullMode);
      const fromP = (trip.persons || []).find(p => String(p.id) === String(fromId) || p.name === fromId);
      const toP = (trip.persons || []).find(p => String(p.id) === String(toId) || p.name === toId);
      const isMainPayer = Boolean(fromP?.isMainUser || fromId === 'p_me' || fromId === 'user_self');
      const isMainReceiver = Boolean(toP?.isMainUser || toId === 'p_me' || toId === 'user_self');

      const totalDue = Number(settlement.amount) || 0;
      const paidSoFar = Number(settlement.settledAmount) || 0;
      const remainingDue = settlement.status === 'partial' ? Number(settlement.remainingAmount || 0) : totalDue;
      const accounts = (typeof window !== 'undefined' && window.state?.dropdowns?.accounts?.length)
        ? window.state.dropdowns.accounts
        : ['Bank', 'Cash'];
      const todayStr = new Date().toISOString().slice(0, 10);

      const q25 = Math.max(1, Math.round(remainingDue * 0.25));
      const q50 = Math.max(1, Math.round(remainingDue * 0.5));
      const defaultAmt = fullMode
        ? remainingDue
        : (options.prefillAmount != null ? Number(options.prefillAmount) : (remainingDue > 1 ? Math.round(remainingDue * 0.5) : remainingDue));
      const modalTitleText = fullMode
        ? `✅ ${isMainReceiver ? 'Full Collection' : 'Full Settlement'}`
        : `🪙 ${isMainReceiver ? 'Partial Collection' : 'Partial Payment'}`;

      const existing = document.getElementById('tp_partialSettleOverlay');
      if (existing) existing.remove();

      const modal = document.createElement('div');
      modal.className = 'modal-overlay show';
      modal.id = 'tp_partialSettleOverlay';
      modal.innerHTML = `
        <div class="modal tp-modal-box" style="max-width:460px;">
          <div class="modal-header">
            <h3 class="modal-title font-bold text-sm">
              ${modalTitleText} — ${_esc(settlement.fromName)} → ${_esc(settlement.toName)}
            </h3>
            <button type="button" class="modal-close" onclick="this.closest('.modal-overlay').remove()">×</button>
          </div>
          <div class="modal-body tp-modal-scroll-body">
            <div class="tp-partial-summary-grid">
              <div>
                <div class="tp-ps-lbl">Total Split</div>
                <div class="tp-ps-val">${_fmtINR(totalDue)}</div>
              </div>
              <div>
                <div class="tp-ps-lbl">${isMainReceiver ? 'Collected' : 'Paid'} So Far</div>
                <div class="tp-ps-val" style="color:var(--emerald);">${_fmtINR(paidSoFar)}</div>
              </div>
              <div>
                <div class="tp-ps-lbl">Remaining</div>
                <div class="tp-ps-val" style="color:var(--teal);">${_fmtINR(remainingDue)}</div>
              </div>
            </div>

            <form id="tp_partialSettleForm" class="space-y-4">
              <div>
                <label class="form-label">Amount ${isMainReceiver ? 'Collected' : 'Paid'} Now (₹) *</label>
                <input id="tp_ps_amt" type="number" step="0.01" min="0.01" max="${remainingDue}" class="form-input" value="${defaultAmt}" required />
                <div class="tp-ps-chips">
                  <button type="button" class="tp-btn-secondary tp-ps-chip" data-ps-amt="${q25}">25% (${_fmtINR(q25)})</button>
                  <button type="button" class="tp-btn-secondary tp-ps-chip" data-ps-amt="${q50}">50% (${_fmtINR(q50)})</button>
                  <button type="button" class="tp-btn-secondary tp-ps-chip" data-ps-amt="${remainingDue}">Full (${_fmtINR(remainingDue)})</button>
                </div>
              </div>

              <div class="grid-2">
                <div>
                  <label class="form-label">Date</label>
                  <input id="tp_ps_date" type="date" class="form-input" value="${todayStr}" />
                </div>
                <div>
                  <label class="form-label">Mode</label>
                  <select id="tp_ps_mode" class="form-input">
                    <option value="UPI">UPI / GPay / PhonePe</option>
                    <option value="Cash">Cash</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                  </select>
                </div>
              </div>

              <div>
                <label class="form-label">Note (Optional)</label>
                <input id="tp_ps_note" class="form-input" placeholder="e.g. Sent half via GPay, rest tomorrow" />
              </div>

              ${(isMainPayer || isMainReceiver) ? `
                <div class="tp-ps-ledger-box">
                  <label style="display:flex; align-items:center; gap:8px; cursor:pointer; font-size:12.5px; font-weight:600; color:var(--text);">
                    <input type="checkbox" id="tp_ps_link_tx" checked />
                    <span>💰 Record in Central Transactions Ledger</span>
                  </label>
                  <div id="tp_ps_acct_wrap" style="margin-top:8px;">
                    <label class="form-label" style="font-size:11px;">Account</label>
                    <select id="tp_ps_acct" class="form-input">
                      ${accounts.map(a => `<option value="${_esc(a)}">${_esc(a)}</option>`).join('')}
                    </select>
                  </div>
                </div>
              ` : ''}

              <div style="display:flex; gap:8px; justify-content:flex-end; margin-top:14px;">
                <button type="button" class="tp-btn-secondary" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
                <button type="submit" class="tp-btn-primary">✅ Save ${isMainReceiver ? 'Collection' : 'Payment'}</button>
              </div>
            </form>
          </div>
        </div>
      `;

      document.body.appendChild(modal);

      modal.querySelectorAll('[data-ps-amt]')?.forEach?.(btn => {
        btn.onclick = () => {
          const inp = document.getElementById('tp_ps_amt');
          if (inp) inp.value = btn.getAttribute('data-ps-amt');
        };
      });
      const linkCb = document.getElementById('tp_ps_link_tx');
      const acctWrap = document.getElementById('tp_ps_acct_wrap');
      if (linkCb && acctWrap) {
        linkCb.onchange = () => { acctWrap.style.display = linkCb.checked ? 'block' : 'none'; };
      }

      const formEl = document.getElementById('tp_partialSettleForm');
      if (formEl) {
        formEl.onsubmit = async (e) => {
          e.preventDefault();
          const rawAmt = parseFloat(document.getElementById('tp_ps_amt')?.value || '0');
          if (!rawAmt || rawAmt <= 0 || rawAmt > remainingDue + 0.01) {
            if (typeof showToast === 'function') showToast(`Enter an amount between ₹1 and ${_fmtINR(remainingDue)}`, 'error');
            return;
          }
          const amt = Math.min(remainingDue, Number(rawAmt.toFixed(2)));
          const dateVal = document.getElementById('tp_ps_date')?.value || todayStr;
          const modeVal = document.getElementById('tp_ps_mode')?.value || 'UPI';
          const noteVal = document.getElementById('tp_ps_note')?.value || '';
          const linkTx = Boolean(document.getElementById('tp_ps_link_tx')?.checked);
          const acctVal = document.getElementById('tp_ps_acct')?.value || 'Bank';

          await window.LM_TripService.updateSettlementPayment(tripId, fromId, toId, amt, {
            incremental: true,
            totalExpected: totalDue,
            date: dateVal,
            paymentMode: modeVal,
            note: noteVal,
            linkToCentralLedger: linkTx,
            account: acctVal
          });

          const left = Math.max(0, Number((remainingDue - amt).toFixed(2)));
          if (typeof showToast === 'function') {
            showToast(left <= 0.01
              ? '✅ Full balance settled!'
              : `🪙 Recorded ${_fmtINR(amt)} (${_fmtINR(left)} remaining)`, 'success');
          }
          modal.remove();
          this.renderTripWorkspace(tripId);
        };
      }
    },

    // ─────────────────────────────────────────────────────────────
    // 16. ITINERARY DRAG-AND-DROP REORDERING & DAY MOVEMENTS
    // ─────────────────────────────────────────────────────────────
    _draggedPlanId: null,
    _draggedFromDay: null,

    _onDragStart: function (e, planId, fromDay) {
      this._draggedPlanId = planId;
      this._draggedFromDay = fromDay;
      if (e.dataTransfer) {
        try {
          e.dataTransfer.setData('text/plain', JSON.stringify({ planId, fromDay }));
          e.dataTransfer.effectAllowed = 'move';
        } catch (err) {}
      }
      const card = e.currentTarget || e.target;
      if (card && card.classList) {
        setTimeout(() => card.classList.add('tp-card-dragging'), 0);
      }
    },

    _onDragOver: function (e) {
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      const dropzone = e.currentTarget;
      if (dropzone && dropzone.classList) {
        dropzone.classList.add('tp-dropzone-active');
      }
    },

    _onDragLeave: function (e) {
      const dropzone = e.currentTarget;
      if (dropzone && dropzone.classList) {
        dropzone.classList.remove('tp-dropzone-active');
      }
    },

    _onDragEnd: function (e) {
      const card = e.currentTarget || e.target;
      if (card && card.classList) {
        card.classList.remove('tp-card-dragging');
      }
      if (typeof document !== 'undefined') {
        document.querySelectorAll('.tp-dropzone-active').forEach(el => el.classList.remove('tp-dropzone-active'));
      }
      this._draggedPlanId = null;
      this._draggedFromDay = null;
    },

    _onDrop: async function (e, tripId, targetDay) {
      e.preventDefault();
      const dropzone = e.currentTarget;
      if (dropzone && dropzone.classList) {
        dropzone.classList.remove('tp-dropzone-active');
      }
      if (typeof document !== 'undefined') {
        document.querySelectorAll('.tp-card-dragging').forEach(el => el.classList.remove('tp-card-dragging'));
      }

      let planId = this._draggedPlanId;
      try {
        const raw = e.dataTransfer ? e.dataTransfer.getData('text/plain') : null;
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.planId) planId = parsed.planId;
        }
      } catch (err) {}

      if (!planId) return;
      await this.movePlanToDay(tripId, planId, targetDay);
    },

    movePlanToDay: async function (tripId, planId, targetDay) {
      const trip = window.LM_TripService.getTrip(tripId);
      if (!trip || !Array.isArray(trip.plans)) return;

      const plan = trip.plans.find(p => String(p.id) === String(planId));
      if (!plan) return;

      const oldDay = Number(plan.dayNumber || 1);
      const newDay = Number(targetDay);

      plan.dayNumber = newDay;
      trip.updatedAt = new Date().toISOString();

      await window.LM_TripService.saveTripToDB(trip);

      if (typeof showToast === 'function') {
        showToast(oldDay !== newDay ? `📍 Moved "${plan.title}" to Day ${newDay}` : `📍 Updated spot sequence`, 'info');
      }
      this.renderTripWorkspace(tripId);
    },

    markAllSettled: async function (tripId) {
      if (!(await _tpConfirm('Mark all group debts as settled?', 'Settle All Debts', false))) return;
      await window.LM_TripService.markAllSettled(tripId);
      this.renderTripWorkspace(tripId);
    },

    shareTrip: function (tripId) {
      const trip = window.LM_TripService.getTrip(tripId);
      const hasExpenses = trip && window.LM_TripService._collectTripExpenses(trip).length > 0;
      const hasCompanions = trip && Array.isArray(trip.persons) && trip.persons.length > 1;
      this.openWhatsAppShareModal(tripId, { mode: (hasExpenses && hasCompanions) ? 'settlement_only' : 'full' });
    },

    // ─────────────────────────────────────────────────────────────
    // 15.1 ENTERPRISE WHATSAPP AUDIT & SHARE MODAL
    // ─────────────────────────────────────────────────────────────
    openWhatsAppShareModal: function (tripId, options = {}) {
      const trip = window.LM_TripService.getTrip(tripId);
      if (!trip) return;

      document.getElementById('tp_waShareModalOverlay')?.remove();
      const initialMode = (options && options.mode) || 'full';
      const initialPersonId = (options && options.personId) || '';
      const initialCompact = Boolean(options && options.compact);
      const persons = Array.isArray(trip.persons) ? trip.persons : [];
      this._waShareState = { tripId: trip.id, mode: initialMode, personId: initialPersonId, compact: initialCompact };

      const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
      const modal = document.createElement('div');
      modal.className = 'modal-overlay';
      modal.id = 'tp_waShareModalOverlay';
      modal.style.zIndex = '99999';

      modal.innerHTML = `
        <div class="modal" style="max-width:650px; width:94vw; max-height:90vh; display:flex; flex-direction:column;">
          <div class="modal-header">
            <h3 class="modal-title font-bold text-lg">💬 Share Trip &amp; Split</h3>
            <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">×</button>
          </div>
          <div class="modal-body space-y-3" style="padding:16px; overflow-y:auto; flex:1;">
            <p style="font-size:12.5px; color:var(--text-2); margin-bottom:8px;">
              Pick what to share — clean, easy-to-read format for WhatsApp or text:
            </p>

            <div class="tp-wa-mode-strip" style="display:flex; gap:6px; margin-bottom:10px; flex-wrap:wrap;">
              <button type="button" class="tp-tab-btn" id="tp_wamode_settle" onclick="window.LM_TripUI._switchWhatsAppMode('${trip.id}', 'settlement_only')">
                💸 Who Pays Whom
              </button>
              <button type="button" class="tp-tab-btn" id="tp_wamode_full" onclick="window.LM_TripUI._switchWhatsAppMode('${trip.id}', 'full')">
                📋 Full Summary
              </button>
              <button type="button" class="tp-tab-btn" id="tp_wamode_itin" onclick="window.LM_TripUI._switchWhatsAppMode('${trip.id}', 'itinerary_only')">
                📅 Plan &amp; Hotels
              </button>
              <button type="button" class="tp-tab-btn" id="tp_wamode_pack" onclick="window.LM_TripUI._switchWhatsAppMode('${trip.id}', 'packing_docs')">
                🎒 Packing &amp; Docs
              </button>
            </div>

            ${persons.length > 0 ? `
              <div style="margin-bottom:10px;">
                <div style="font-size:11px; font-weight:700; color:var(--text-3); text-transform:uppercase; margin-bottom:5px;">Send To (Group or 1-on-1 Message)</div>
                <div class="tp-wa-person-strip" style="display:flex; gap:6px; flex-wrap:wrap;">
                  <button type="button" class="tp-filter-pill ${!initialPersonId ? 'active' : ''}" data-person-id="" onclick="window.LM_TripUI._switchWhatsAppPerson('${trip.id}', '')">
                    👥 Whole Group
                  </button>
                  ${persons.map(p => `
                    <button type="button" class="tp-filter-pill ${String(initialPersonId) === String(p.id) ? 'active' : ''}" data-person-id="${_esc(p.id)}" onclick="window.LM_TripUI._switchWhatsAppPerson('${trip.id}', '${_esc(p.id)}')">
                      ${_esc(p.avatarEmoji || '👤')} ${_esc(p.name)}
                    </button>
                  `).join('')}
                </div>
              </div>
            ` : ''}

            <div>
              <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:6px;">
                <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
                  <button type="button" class="tp-filter-pill active" id="tp_wa_view_rendered_btn" onclick="window.LM_TripUI._toggleSharePreviewMode('rendered')">
                    👁️ Preview
                  </button>
                  <button type="button" class="tp-filter-pill" id="tp_wa_view_raw_btn" onclick="window.LM_TripUI._toggleSharePreviewMode('raw')">
                    ✏️ Edit Text
                  </button>
                  <button type="button" class="tp-filter-pill ${initialCompact ? 'active' : ''}" id="tp_wa_compact_btn" onclick="window.LM_TripUI._toggleCompactShare('${trip.id}')" title="Hide long links and itemized expense list for a shorter message">
                    ✨ Short &amp; Neat
                  </button>
                </div>
                <span id="tp_wa_char_count" style="font-size:11px; color:var(--text-3);">0 chars</span>
              </div>
              <div id="tp_wa_rendered_preview" class="tp-wa-rendered-preview"></div>
              <textarea id="tp_wa_preview_box" class="form-input w-full" rows="12" style="display:none; font-family:var(--font-m); font-size:11.5px; line-height:1.45; white-space:pre-wrap; background:rgba(0,0,0,0.25);" oninput="window.LM_TripUI._syncRawSharePreview()"></textarea>
              <div id="tp_wa_length_hint" style="display:none; font-size:11px; color:var(--amber, #f59e0b); margin-top:4px;">
                ⚠️ Long message: Tap <strong>Short &amp; Neat</strong> above, or use <strong>Copy</strong> / <strong>Split PDF</strong> so nothing gets cut off.
              </div>
            </div>

            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-top:16px;">
              <div style="display:flex; gap:6px; flex-wrap:wrap;">
                <button type="button" class="tp-btn-secondary" onclick="window.LM_TripUI._copyWhatsAppText()">
                  📋 Copy
                </button>
                <button type="button" class="tp-btn-secondary" onclick="window.LM_TripUI._downloadShareText('${trip.id}')">
                  ⬇️ .txt
                </button>
                <button type="button" class="tp-btn-secondary" style="color:var(--teal);" onclick="document.getElementById('tp_waShareModalOverlay')?.remove(); window.LM_TripUI.openPrintableStatementModal('${trip.id}', { focus: 'splits' })">
                  📄 Split PDF
                </button>
                ${canNativeShare ? `
                  <button type="button" class="tp-btn-secondary" style="color:var(--teal);" onclick="window.LM_TripUI._nativeShareText('${trip.id}')">
                    📤 Share App
                  </button>
                ` : ''}
              </div>
              <div style="display:flex; gap:8px;">
                <button type="button" class="tp-btn-secondary" onclick="this.closest('.modal-overlay').remove()">Close</button>
                <button type="button" class="tp-btn-primary" style="background:#25D366; color:#000; font-weight:700;" onclick="window.LM_TripUI._sendWhatsAppNow()">
                  💬 Open in WhatsApp
                </button>
              </div>
            </div>
          </div>
        </div>
      `;

      document.body.appendChild(modal);
      setTimeout(() => {
        modal.classList.add('show');
        this._refreshWhatsAppSharePreview();
      }, 10);
    },

    _formatSharePreviewHtml: function (rawText) {
      if (!rawText) return '';
      const links = [];
      const tokenized = String(rawText).replace(/(https?:\/\/[^\s<>"'`]+|upi:\/\/[^\s<>"'`]+)/gi, (match) => {
        const idx = links.length;
        links.push(match);
        return `@@LMLINK_${idx}@@`;
      });
      let html = _esc(tokenized)
        .replace(/\*([^*\n]+)\*/g, '<strong>$1</strong>')
        .replace(/(^|[\s(])_([^_\n]+)_(?=[\s).,!?:;]|$)/g, '$1<em>$2</em>')
        .replace(/\n/g, '<br/>');

      html = html.replace(/@@LMLINK_(\d+)@@/g, (_, i) => {
        const url = links[Number(i)] || '';
        const isUpi = /^upi:\/\//i.test(url);
        const safeUrl = _esc(url);
        return `<a href="${safeUrl}" ${isUpi ? '' : 'target="_blank" rel="noopener noreferrer" '}class="tp-share-clickable-link">${safeUrl} ↗</a>`;
      });
      return html;
    },

    _toggleSharePreviewMode: function (viewMode) {
      const renderedEl = document.getElementById('tp_wa_rendered_preview');
      const rawEl = document.getElementById('tp_wa_preview_box');
      const btnRendered = document.getElementById('tp_wa_view_rendered_btn');
      const btnRaw = document.getElementById('tp_wa_view_raw_btn');
      const showRaw = viewMode === 'raw';
      if (renderedEl) {
        if (!showRaw && rawEl) renderedEl.innerHTML = this._formatSharePreviewHtml(rawEl.value);
        renderedEl.style.display = showRaw ? 'none' : 'block';
      }
      if (rawEl) rawEl.style.display = showRaw ? 'block' : 'none';
      btnRendered?.classList.toggle('active', !showRaw);
      btnRaw?.classList.toggle('active', showRaw);
    },

    _syncRawSharePreview: function () {
      const rawEl = document.getElementById('tp_wa_preview_box');
      const renderedEl = document.getElementById('tp_wa_rendered_preview');
      if (!rawEl) return;
      const text = rawEl.value || '';
      if (renderedEl) renderedEl.innerHTML = this._formatSharePreviewHtml(text);
      const cnt = document.getElementById('tp_wa_char_count');
      if (cnt) cnt.textContent = `${text.length} characters`;
      const hint = document.getElementById('tp_wa_length_hint');
      if (hint) hint.style.display = text.length > 3800 ? 'block' : 'none';
    },

    _refreshWhatsAppSharePreview: function () {
      const st = this._waShareState || {};
      const tripId = st.tripId;
      if (!tripId) return;
      const mode = st.mode || 'full';
      const personId = st.personId || '';
      const compact = Boolean(st.compact);

      document.querySelectorAll('.tp-wa-mode-strip .tp-tab-btn').forEach(b => b.classList.remove('active'));
      if (!personId) {
        if (mode === 'full') document.getElementById('tp_wamode_full')?.classList.add('active');
        else if (mode === 'settlement_only') document.getElementById('tp_wamode_settle')?.classList.add('active');
        else if (mode === 'itinerary_only') document.getElementById('tp_wamode_itin')?.classList.add('active');
        else if (mode === 'packing_docs') document.getElementById('tp_wamode_pack')?.classList.add('active');
      }

      document.querySelectorAll('.tp-wa-person-strip .tp-filter-pill').forEach(btn => {
        btn.classList.toggle('active', String(btn.getAttribute('data-person-id') || '') === String(personId));
      });
      document.getElementById('tp_wa_compact_btn')?.classList.toggle('active', compact);

      const opts = personId ? { personId, compact } : { mode, compact };
      const text = window.LM_TripService.generateWhatsAppText(tripId, opts) || '';
      const txtBox = document.getElementById('tp_wa_preview_box');
      const renderedEl = document.getElementById('tp_wa_rendered_preview');
      if (txtBox) txtBox.value = text;
      if (renderedEl) renderedEl.innerHTML = this._formatSharePreviewHtml(text);
      const cnt = document.getElementById('tp_wa_char_count');
      if (cnt) cnt.textContent = `${text.length} characters`;
      const hint = document.getElementById('tp_wa_length_hint');
      if (hint) hint.style.display = text.length > 3500 ? 'block' : 'none';
    },

    _toggleCompactShare: function (tripId) {
      const cur = this._waShareState || { tripId, mode: 'settlement_only', personId: '', compact: false };
      this._waShareState = { ...cur, tripId: tripId || cur.tripId, compact: !cur.compact };
      this._refreshWhatsAppSharePreview();
    },

    _switchWhatsAppMode: function (tripId, mode) {
      const curCompact = Boolean(this._waShareState && this._waShareState.compact);
      this._waShareState = { tripId, mode, personId: '', compact: curCompact };
      this._refreshWhatsAppSharePreview();
    },

    _switchWhatsAppPerson: function (tripId, personId) {
      const curMode = (this._waShareState && this._waShareState.mode) || 'settlement_only';
      const curCompact = Boolean(this._waShareState && this._waShareState.compact);
      this._waShareState = { tripId, mode: curMode, personId: personId || '', compact: curCompact };
      this._refreshWhatsAppSharePreview();
    },

    _downloadShareText: function (tripId) {
      const trip = window.LM_TripService.getTrip(tripId);
      const txt = document.getElementById('tp_wa_preview_box')?.value || window.LM_TripService.generateWhatsAppText(tripId, { mode: 'full' });
      if (!txt) return;
      const fileBase = (trip?.name || 'Trip').replace(/[^a-z0-9]/gi, '_');
      this._triggerTextDownload(txt, `${fileBase}_summary.txt`, 'text/plain;charset=utf-8');
      if (typeof showToast === 'function') showToast('📄 Complete trip summary downloaded!', 'success');
    },

    _nativeShareText: async function (tripId) {
      const trip = window.LM_TripService.getTrip(tripId);
      const txt = document.getElementById('tp_wa_preview_box')?.value || window.LM_TripService.generateWhatsAppText(tripId, { mode: 'full' });
      if (!txt || typeof navigator === 'undefined' || typeof navigator.share !== 'function') return;
      try {
        await navigator.share({
          title: `${trip?.name || 'Trip'} · LedgerMate Summary`,
          text: txt
        });
      } catch (e) {
        if (e && e.name !== 'AbortError') {
          this._copyWhatsAppText();
        }
      }
    },

    _triggerTextDownload: function (content, filename, mimeType = 'text/plain;charset=utf-8') {
      if (typeof window !== 'undefined' && window.AndroidBridge && typeof window.AndroidBridge.saveExportFile === 'function') {
        try {
          const bytes = typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(String(content)) : null;
          let b64 = '';
          if (bytes) {
            let bin = '';
            for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
            b64 = btoa(bin);
          } else {
            b64 = btoa(unescape(encodeURIComponent(String(content))));
          }
          const cbId = 'lmExp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
          window[cbId] = function () { try { delete window[cbId]; } catch (_) {} };
          window.AndroidBridge.saveExportFile(b64, filename, mimeType.split(';')[0], false, cbId);
          return;
        } catch (e) {}
      }
      const blob = new Blob([content], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => { try { URL.revokeObjectURL(url); } catch (_) {} }, 4000);
    },

    _copyWhatsAppText: function () {
      const txt = document.getElementById('tp_wa_preview_box')?.value || '';
      if (!txt) return;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(() => {
          if (typeof showToast === 'function') showToast('📋 WhatsApp message copied to clipboard!', 'success');
        }).catch(() => {
          const txtBox = document.getElementById('tp_wa_preview_box');
          txtBox?.select();
          document.execCommand('copy');
          if (typeof showToast === 'function') showToast('📋 Copied!', 'success');
        });
      } else {
        const txtBox = document.getElementById('tp_wa_preview_box');
        txtBox?.select();
        document.execCommand('copy');
        if (typeof showToast === 'function') showToast('📋 Copied!', 'success');
      }
    },

    _sendWhatsAppNow: function () {
      const txt = document.getElementById('tp_wa_preview_box')?.value || '';
      if (!txt) return;
      const st = this._waShareState || {};
      let phone = '';
      if (st.tripId && st.personId) {
        const trip = window.LM_TripService.getTrip(st.tripId);
        const person = (trip?.persons || []).find(p => String(p.id) === String(st.personId));
        if (person && person.phone) phone = person.phone;
      }
      window.open(this._buildWhatsAppUrl(phone, txt), '_blank', 'noopener,noreferrer');
    },

    // ─────────────────────────────────────────────────────────────
    // 15.2 PRINTABLE EXECUTIVE FINANCIAL STATEMENT & AUDIT (PDF)
    // ─────────────────────────────────────────────────────────────
    openPrintableStatementModal: function (tripId, options = {}) {
      const trip = window.LM_TripService.getTrip(tripId);
      if (!trip) return;

      document.getElementById('tp_statementModalOverlay')?.remove();
      const focus = (options && options.focus) === 'splits' ? 'splits' : 'full';
      this._activeStatementFocus = focus;

      const fin = window.LM_TripService.getTripFinancials(trip.id);
      const settlements = window.LM_TripService.calculateSettlements(trip.id);
      const itinStats = window.LM_TripService.getItineraryStats(trip.id);
      const packStats = window.LM_TripService.getPackingStats(trip.id);
      const plans = Array.isArray(trip.plans) ? trip.plans : [];
      const wishlist = Array.isArray(trip.wishlist) ? trip.wishlist : [];
      const packingList = Array.isArray(trip.packingList) ? trip.packingList : [];
      const documents = Array.isArray(trip.documents) ? trip.documents : [];
      const persons = Array.isArray(trip.persons) ? trip.persons : [];
      const ledger = window.LM_TripService._collectTripExpenses(trip);
      const vehicleInfo = window.LM_TripService._getVehicleDisplayInfo(trip);
      const fullRouteMapUrl = plans.length > 0 && typeof window.LM_TripService.buildMultiStopRouteUrl === 'function'
        ? window.LM_TripService.buildMultiStopRouteUrl(plans)
        : '';
      const targetBudget = fin.budgetCap > 0 ? fin.budgetCap : fin.totalPlannedCost;

      const pendingSettlements = settlements.filter(s => s.status !== 'settled');
      const settledSettlements = settlements.filter(s => s.status === 'settled');
      const pendingSettlementTotal = pendingSettlements.reduce((sum, s) => sum + (Number(s.remainingAmount ?? s.amount) || 0), 0);
      const settledSettlementTotal = settlements.reduce((sum, s) => sum + (Number(s.settledAmount) || (s.status === 'settled' ? (Number(s.amount) || 0) : 0)), 0);

      let sumPersonPaid = 0;
      let sumPersonShare = 0;
      const personFinRows = persons.map(p => {
        const pf = window.LM_TripService.getPersonFinancials(trip.id, p.id);
        sumPersonPaid += Number(pf.paidTotal) || 0;
        sumPersonShare += Number(pf.shareTotal) || 0;
        return { person: p, pf };
      });

      const modal = document.createElement('div');
      modal.className = 'modal-overlay';
      modal.id = 'tp_statementModalOverlay';
      modal.style.zIndex = '99999';

      modal.innerHTML = `
        <div class="modal tp-statement-modal" style="max-width:920px; width:95vw; max-height:92vh; display:flex; flex-direction:column; background:var(--bg-main, #0f172a); color:var(--text, #f8fafc);">
          <div class="modal-header tp-stmt-modal-header" style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid var(--border); padding:12px 16px; flex-wrap:wrap; gap:8px;">
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <span style="font-size:20px;">📄</span>
              <h3 class="modal-title font-bold text-lg" style="margin:0;">${focus === 'splits' ? 'Split &amp; Debt Settlement Statement' : 'Executive Trip &amp; Financial Statement'}</h3>
              <div class="tp-stmt-mode-strip">
                <button type="button" class="tp-filter-pill ${focus === 'full' ? 'active' : ''}" onclick="window.LM_TripUI.openPrintableStatementModal('${trip.id}', { focus: 'full' })">
                  📊 Full Audit
                </button>
                <button type="button" class="tp-filter-pill ${focus === 'splits' ? 'active' : ''}" onclick="window.LM_TripUI.openPrintableStatementModal('${trip.id}', { focus: 'splits' })">
                  ⚖️ Split &amp; Settlements
                </button>
              </div>
            </div>
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <button type="button" class="tp-btn-primary" onclick="window.LM_TripUI._downloadStatementPDF('${trip.id}', '${focus}')" style="display:inline-flex; align-items:center; gap:6px;">
                <span>⬇️</span> Download PDF
              </button>
              <button type="button" class="tp-btn-secondary" onclick="window.LM_TripUI._shareStatementPDF('${trip.id}', '${focus}')" style="display:inline-flex; align-items:center; gap:6px; color:var(--teal);">
                <span>📤</span> Share PDF
              </button>
              <button type="button" class="tp-btn-secondary" onclick="window.LM_TripUI._printStatementNow()" style="display:inline-flex; align-items:center; gap:6px;">
                <span>🖨️</span> Print
              </button>
              <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">×</button>
            </div>
          </div>
          <div class="modal-body tp-statement-body" id="tp_printable_statement_content" style="padding:24px; overflow-y:auto; flex:1;">
            
            <!-- STATEMENT HEADER -->
            <div class="tp-stmt-header" style="border-bottom:2px solid var(--border); padding-bottom:16px; margin-bottom:20px;">
              <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:12px;">
                <div>
                  <h1 style="font-size:24px; font-weight:800; margin:0 0 6px; color:var(--text);">
                    ${_esc(trip.coverEmoji || '✈️')} ${_esc(trip.name)}
                  </h1>
                  <div style="font-size:13px; color:var(--text-2); line-height:1.5;">
                    📍 ${_esc(trip.destination || 'Not Specified')} &nbsp;·&nbsp;
                    📅 ${_esc(trip.startDate || '')} to ${_esc(trip.endDate || '')} (${window.LM_TripService.calculateTripDays(trip.startDate, trip.endDate)} Days)<br/>
                    🏷️ Status: <strong>${_esc((trip.status || 'planning').toUpperCase())}</strong> &nbsp;·&nbsp;
                    🚦 Mode: <strong>${_esc(trip.travelMode || 'car')}</strong>
                    ${trip.currency && trip.currency !== 'INR' ? ` &nbsp;·&nbsp; 💱 Currency: <strong>${_esc(trip.currency)}</strong> (1 = ₹${trip.exchangeRate || 1})` : ''}
                  </div>
                  ${vehicleInfo ? `
                    <div style="font-size:12px; color:var(--text-2); margin-top:4px;">
                      🚗 Vehicle: <strong>${_esc(vehicleInfo.name)}</strong>${vehicleInfo.regNumber ? ` (${_esc(vehicleInfo.regNumber)})` : ''}
                      ${(vehicleInfo.startOdometer !== null || vehicleInfo.endOdometer !== null)
                        ? ` · Odometer: ${vehicleInfo.startOdometer ?? '?'} → ${vehicleInfo.endOdometer ?? '?'} km${vehicleInfo.distanceKm !== null ? ` (${vehicleInfo.distanceKm} km driven)` : ''}`
                        : ''}
                    </div>
                  ` : ''}
                  ${trip.notes ? `
                    <div style="font-size:12px; color:var(--text-2); margin-top:6px; padding:6px 10px; background:rgba(255,255,255,0.03); border-left:3px solid var(--teal); border-radius:4px;">
                      📝 <strong>Trip Notes:</strong> ${_esc(trip.notes)}
                    </div>
                  ` : ''}
                  ${(focus !== 'splits' && fullRouteMapUrl) ? `
                    <div style="font-size:12px; margin-top:6px;">
                      <a href="${_esc(fullRouteMapUrl)}" target="_blank" rel="noopener noreferrer" style="color:var(--teal); font-weight:600; text-decoration:underline;">🧭 Open Full Trip Route on Google Maps ↗</a>
                    </div>
                  ` : ''}
                </div>
                <div style="text-align:right;">
                  <div style="font-size:11px; text-transform:uppercase; color:var(--text-3); font-weight:700; letter-spacing:0.5px;">${focus === 'splits' ? 'LEDGERMATE SPLIT & DEBT STATEMENT' : 'LEDGERMATE AUDIT STATEMENT'}</div>
                  <div style="font-size:12px; color:var(--teal); font-weight:600; margin-top:2px;">Generated on ${new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</div>
                  <div style="font-size:11px; color:var(--text-3);">${persons.length} Travel Companions · ${ledger.length} Expense(s)</div>
                </div>
              </div>
            </div>

            <!-- KPI SUMMARY STRIP -->
            <div class="tp-stmt-kpi-grid" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(130px, 1fr)); gap:12px; margin-bottom:24px;">
              ${focus === 'splits' ? `
                <div class="tp-stmt-kpi-card" style="background:rgba(255,255,255,0.03); border:1px solid var(--border); border-radius:10px; padding:12px;">
                  <div style="font-size:11px; color:var(--text-3); text-transform:uppercase; font-weight:600;">Total Group Spend</div>
                  <div style="font-size:18px; font-weight:800; color:var(--emerald); font-family:var(--font-m); margin-top:4px;">${_fmtINR(fin.totalActualExpenses)}</div>
                  <div style="font-size:10.5px; color:var(--text-3); margin-top:2px;">${ledger.length} logged expense(s)</div>
                </div>
                <div class="tp-stmt-kpi-card" style="background:rgba(255,255,255,0.03); border:1px solid var(--border); border-radius:10px; padding:12px;">
                  <div style="font-size:11px; color:var(--text-3); text-transform:uppercase; font-weight:600;">Travelers &amp; Shares</div>
                  <div style="font-size:18px; font-weight:800; color:var(--text); font-family:var(--font-m); margin-top:4px;">${_fmtINR(sumPersonShare)}</div>
                  <div style="font-size:10.5px; color:var(--text-3); margin-top:2px;">Split across ${persons.length} people</div>
                </div>
                <div class="tp-stmt-kpi-card" style="background:rgba(255,255,255,0.03); border:1px solid var(--border); border-radius:10px; padding:12px;">
                  <div style="font-size:11px; color:var(--text-3); text-transform:uppercase; font-weight:600;">Pending to Settle</div>
                  <div style="font-size:18px; font-weight:800; color:${pendingSettlementTotal > 0 ? 'var(--amber, #f59e0b)' : 'var(--emerald)'}; font-family:var(--font-m); margin-top:4px;">${_fmtINR(pendingSettlementTotal)}</div>
                  <div style="font-size:10.5px; color:var(--text-3); margin-top:2px;">${pendingSettlements.length} pending transfer(s)</div>
                </div>
                <div class="tp-stmt-kpi-card" style="background:rgba(255,255,255,0.03); border:1px solid var(--border); border-radius:10px; padding:12px;">
                  <div style="font-size:11px; color:var(--text-3); text-transform:uppercase; font-weight:600;">Confirmed Settled</div>
                  <div style="font-size:18px; font-weight:800; color:var(--teal); font-family:var(--font-m); margin-top:4px;">${_fmtINR(settledSettlementTotal)}</div>
                  <div style="font-size:10.5px; color:var(--text-3); margin-top:2px;">${settledSettlements.length} settled transfer(s)</div>
                </div>
              ` : `
                <div class="tp-stmt-kpi-card" style="background:rgba(255,255,255,0.03); border:1px solid var(--border); border-radius:10px; padding:12px;">
                  <div style="font-size:11px; color:var(--text-3); text-transform:uppercase; font-weight:600;">Target Budget</div>
                  <div style="font-size:18px; font-weight:800; color:var(--text); font-family:var(--font-m); margin-top:4px;">${_fmtINR(targetBudget)}</div>
                  <div style="font-size:10.5px; color:var(--text-3); margin-top:2px;">Planned Est: ${_fmtINR(fin.totalPlannedCost)}</div>
                </div>
                <div class="tp-stmt-kpi-card" style="background:rgba(255,255,255,0.03); border:1px solid var(--border); border-radius:10px; padding:12px;">
                  <div style="font-size:11px; color:var(--text-3); text-transform:uppercase; font-weight:600;">Total Spent</div>
                  <div style="font-size:18px; font-weight:800; color:var(--emerald); font-family:var(--font-m); margin-top:4px;">${_fmtINR(fin.totalActualExpenses)}</div>
                  <div style="font-size:10.5px; color:var(--text-3); margin-top:2px;">${fin.budgetUsagePercent || 0}% utilized</div>
                </div>
                <div class="tp-stmt-kpi-card" style="background:rgba(255,255,255,0.03); border:1px solid var(--border); border-radius:10px; padding:12px;">
                  <div style="font-size:11px; color:var(--text-3); text-transform:uppercase; font-weight:600;">Budget Balance</div>
                  <div style="font-size:18px; font-weight:800; color:${fin.remainingBudget >= 0 ? 'var(--emerald)' : 'var(--rose)'}; font-family:var(--font-m); margin-top:4px;">
                    ${fin.remainingBudget >= 0 ? `+${_fmtINR(fin.remainingBudget)}` : `-${_fmtINR(Math.abs(fin.remainingBudget))}`}
                  </div>
                  <div style="font-size:10.5px; color:var(--text-3); margin-top:2px;">Avg: ${_fmtINR(fin.avgDailySpend || 0)}/day</div>
                </div>
                <div class="tp-stmt-kpi-card" style="background:rgba(255,255,255,0.03); border:1px solid var(--border); border-radius:10px; padding:12px;">
                  <div style="font-size:11px; color:var(--text-3); text-transform:uppercase; font-weight:600;">Pending Settlements</div>
                  <div style="font-size:18px; font-weight:800; color:${pendingSettlementTotal > 0 ? 'var(--amber, #f59e0b)' : 'var(--emerald)'}; font-family:var(--font-m); margin-top:4px;">
                    ${_fmtINR(pendingSettlementTotal)}
                  </div>
                  <div style="font-size:10.5px; color:var(--text-3); margin-top:2px;">${pendingSettlements.length} pending · Itin ${itinStats.visited}/${itinStats.total}</div>
                </div>
              `}
            </div>

            <!-- WHO NEEDS TO PAY WHOM (DEBT SETTLEMENTS MATRIX) -->
            <div style="margin-bottom:24px;">
              <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
                <h3 style="font-size:14px; font-weight:700; color:var(--text); margin:0; text-transform:uppercase; letter-spacing:0.5px;">
                  ⚡ Who Needs to Pay Whom (Debt Settlements)
                </h3>
                <div style="font-size:11.5px; font-weight:600; color:${pendingSettlements.length > 0 ? 'var(--amber, #f59e0b)' : 'var(--emerald)'};">
                  ${pendingSettlements.length > 0
                    ? `${pendingSettlements.length} Pending Transfer(s) · Remaining Due: ${_fmtINR(pendingSettlementTotal)}`
                    : '✅ All Group Balances Settled (₹0 Pending)'}
                </div>
              </div>
              ${settlements.length === 0 ? `
                <div style="padding:14px; font-size:12.5px; color:var(--emerald); border:1px dashed rgba(16,185,129,0.4); border-radius:8px; text-align:center; background:rgba(16,185,129,0.06);">
                  🎉 Every traveler's paid total matches their split share — no pending transfers!
                </div>
              ` : `
                <div style="overflow-x:auto; -webkit-overflow-scrolling:touch;">
                <table style="width:100%; border-collapse:collapse; font-size:12.5px; border:1px solid var(--border);">
                  <thead>
                    <tr style="background:rgba(255,255,255,0.05); text-align:left;">
                      <th style="padding:8px 12px; border:1px solid var(--border);">Who Needs to Pay</th>
                      <th style="padding:8px 12px; border:1px solid var(--border);">Pay To (Creditor &amp; UPI)</th>
                      <th style="padding:8px 12px; border:1px solid var(--border); text-align:right;">Total Debt</th>
                      <th style="padding:8px 12px; border:1px solid var(--border); text-align:right;">Balance Due</th>
                      <th style="padding:8px 12px; border:1px solid var(--border);">Instruction &amp; Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${settlements.map(s => {
                      const isSettled = s.status === 'settled';
                      const isPartial = s.status === 'partial';
                      const remAmt = isSettled ? 0 : (Number(s.remainingAmount ?? s.amount) || 0);
                      const creditorContact = [s.toUpiId ? `⚡ ${s.toUpiId}` : '', s.toPhone ? `📱 ${s.toPhone}` : ''].filter(Boolean).join(' · ');
                      const statusText = isSettled
                        ? `✅ Settled${s.settledAt ? ` (${_formatDateTimeStamp('', '', s.settledAt)})` : ''}`
                        : (isPartial
                          ? `🔄 Partial: ${_fmtINR(s.settledAmount)} paid · Pay ${_fmtINR(remAmt)} to ${s.toName}`
                          : `👉 ${s.fromName} needs to pay ${_fmtINR(remAmt)} to ${s.toName}`);
                      const sharePayUrl = !isSettled && typeof window.LM_TripService.getShareablePayUrl === 'function'
                        ? window.LM_TripService.getShareablePayUrl(trip.id, s.toId || s.to, remAmt > 0 ? remAmt : s.amount, trip.name, s.fromName)
                        : '';
                      return `
                        <tr>
                          <td style="padding:8px 12px; border:1px solid var(--border); font-weight:700;">
                            ${_esc(s.fromName)}
                            ${s.fromPhone ? `<div style="font-size:10.5px; font-weight:400; color:var(--text-3);">📱 ${_esc(s.fromPhone)}</div>` : ''}
                          </td>
                          <td style="padding:8px 12px; border:1px solid var(--border); font-weight:700; color:var(--teal);">
                            ${_esc(s.toName)}
                            ${creditorContact ? `<div style="font-size:10.5px; font-weight:400; color:var(--text-2); font-family:var(--font-m);">${_esc(creditorContact)}</div>` : ''}
                          </td>
                          <td style="padding:8px 12px; border:1px solid var(--border); text-align:right; font-family:var(--font-m);">${_fmtINR(s.amount)}</td>
                          <td style="padding:8px 12px; border:1px solid var(--border); text-align:right; font-weight:800; font-family:var(--font-m); color:${isSettled ? 'var(--emerald)' : 'var(--amber, #f59e0b)'};">${_fmtINR(remAmt)}</td>
                          <td style="padding:8px 12px; border:1px solid var(--border); color:${isSettled ? 'var(--emerald)' : (isPartial ? '#38bdf8' : 'var(--amber, #f59e0b)')}; font-weight:600;">
                            <div>${_esc(statusText)}</div>
                            ${sharePayUrl ? `<a href="${_esc(sharePayUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block; margin-top:3px; font-size:11px; color:var(--teal); text-decoration:underline;">💳 1-Tap Pay ${_fmtINR(remAmt)} ↗</a>` : ''}
                          </td>
                        </tr>
                      `;
                    }).join('')}
                  </tbody>
                </table>
                </div>
              `}
            </div>

            <!-- COMPANIONS & NET SPLIT BALANCES TABLE -->
            <div style="margin-bottom:24px;">
              <h3 style="font-size:14px; font-weight:700; color:var(--text); margin:0 0 10px; text-transform:uppercase; letter-spacing:0.5px;">
                👥 Travelers &amp; Net Balances Ledger
              </h3>
              <div style="overflow-x:auto; -webkit-overflow-scrolling:touch;">
              <table style="width:100%; border-collapse:collapse; font-size:12.5px; border:1px solid var(--border);">
                <thead>
                  <tr style="background:rgba(255,255,255,0.05); text-align:left;">
                    <th style="padding:8px 12px; border:1px solid var(--border);">Traveler</th>
                    <th style="padding:8px 12px; border:1px solid var(--border);">UPI / Phone</th>
                    <th style="padding:8px 12px; border:1px solid var(--border); text-align:right;">Total Paid</th>
                    <th style="padding:8px 12px; border:1px solid var(--border); text-align:right;">Their Share</th>
                    <th style="padding:8px 12px; border:1px solid var(--border); text-align:right;">Net Balance</th>
                    <th style="padding:8px 12px; border:1px solid var(--border);">Action / Status</th>
                  </tr>
                </thead>
                <tbody>
                  ${personFinRows.map(({ person: p, pf }) => {
                    const contactText = [p.upiId, p.phone].filter(Boolean).join(' · ') || '—';
                    const settledNote = [
                      pf.settledPaid > 0.01 ? `Paid ${_fmtINR(pf.settledPaid)}` : '',
                      pf.settledReceived > 0.01 ? `Collected ${_fmtINR(pf.settledReceived)}` : ''
                    ].filter(Boolean).join(', ');
                    const actionLabel = pf.isOwed
                      ? `🟢 Gets Back ${_fmtINR(pf.netBalance)}`
                      : (pf.owes ? `🔴 Needs to Pay ${_fmtINR(Math.abs(pf.netBalance))}` : '✅ Even / Settled');
                    return `
                      <tr>
                        <td style="padding:8px 12px; border:1px solid var(--border); font-weight:600;">
                          ${_esc(p.avatarEmoji || '👤')} ${_esc(p.name)}
                        </td>
                        <td style="padding:8px 12px; border:1px solid var(--border); color:var(--text-2); font-family:var(--font-m); font-size:11.5px;">
                          ${_esc(contactText)}
                        </td>
                        <td style="padding:8px 12px; border:1px solid var(--border); text-align:right; color:var(--emerald); font-family:var(--font-m);">
                          ${_fmtINR(pf.paidTotal)}
                        </td>
                        <td style="padding:8px 12px; border:1px solid var(--border); text-align:right; font-family:var(--font-m);">
                          ${_fmtINR(pf.shareTotal)}
                        </td>
                        <td style="padding:8px 12px; border:1px solid var(--border); text-align:right; font-family:var(--font-m); font-weight:700; color:${pf.isOwed ? 'var(--emerald)' : (pf.owes ? 'var(--rose)' : 'var(--text-3)')};">
                          ${pf.isOwed ? `+${_fmtINR(pf.netBalance)}` : (pf.owes ? `-${_fmtINR(Math.abs(pf.netBalance))}` : '₹0')}
                        </td>
                        <td style="padding:8px 12px; border:1px solid var(--border); font-size:11.5px; font-weight:600; color:${pf.isOwed ? 'var(--emerald)' : (pf.owes ? 'var(--rose)' : 'var(--text-3)')};">
                          ${actionLabel}${settledNote ? `<div style="font-size:10.5px; font-weight:500; color:var(--text-3);">${_esc(settledNote)}</div>` : ''}
                        </td>
                      </tr>
                    `;
                  }).join('')}
                  <tr style="background:rgba(255,255,255,0.05); font-weight:700;">
                    <td colspan="2" style="padding:8px 12px; border:1px solid var(--border); text-align:right;">GROUP TOTALS:</td>
                    <td style="padding:8px 12px; border:1px solid var(--border); text-align:right; font-family:var(--font-m); color:var(--emerald);">${_fmtINR(sumPersonPaid)}</td>
                    <td style="padding:8px 12px; border:1px solid var(--border); text-align:right; font-family:var(--font-m);">${_fmtINR(sumPersonShare)}</td>
                    <td style="padding:8px 12px; border:1px solid var(--border); text-align:right; font-family:var(--font-m);">₹0</td>
                    <td style="padding:8px 12px; border:1px solid var(--border); font-size:11.5px; color:${Math.abs(sumPersonPaid - sumPersonShare) <= 0.05 ? 'var(--emerald)' : 'var(--amber)'};">
                      ${Math.abs(sumPersonPaid - sumPersonShare) <= 0.05 ? '✅ Math Balanced' : '⚠️ Review Splits'}
                    </td>
                  </tr>
                </tbody>
              </table>
              </div>
            </div>

            <!-- COMPLETE ITEMIZED LEDGER -->
            <div style="margin-bottom:24px;">
              <h3 style="font-size:14px; font-weight:700; color:var(--text); margin:0 0 10px; text-transform:uppercase; letter-spacing:0.5px;">
                🧾 Complete Itemized Expense Ledger (${ledger.length} Transactions)
              </h3>
              ${ledger.length === 0 ? `
                <div style="padding:16px; font-size:12px; color:var(--text-3); font-style:italic; border:1px dashed var(--border); border-radius:8px; text-align:center;">No expenses recorded yet</div>
              ` : `
                <div style="overflow-x:auto; -webkit-overflow-scrolling:touch;">
                <table style="width:100%; border-collapse:collapse; font-size:12px; border:1px solid var(--border);">
                  <thead>
                    <tr style="background:rgba(255,255,255,0.05); text-align:left;">
                      <th style="padding:6px 10px; border:1px solid var(--border);">Date &amp; Time</th>
                      <th style="padding:6px 10px; border:1px solid var(--border);">Description</th>
                      <th style="padding:6px 10px; border:1px solid var(--border);">Category</th>
                      <th style="padding:6px 10px; border:1px solid var(--border);">Paid By &amp; Split</th>
                      <th style="padding:6px 10px; border:1px solid var(--border);">Method</th>
                      <th style="padding:6px 10px; border:1px solid var(--border); text-align:right;">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${ledger.map(row => {
                      const fxStr = (row.currency && row.currency !== 'INR' && row.localAmount)
                        ? `<div style="font-size:10.5px; color:var(--text-3);">${_esc(window.LM_TripService.fmtCurrency(row.localAmount, row.currency))}</div>`
                        : '';
                      const dtStamp = _formatDateTimeStamp(row.date, row.time, row.createdAt);
                      const perPersonSplit = Object.entries(row.splitAmounts || {})
                        .filter(([, val]) => Number(val) > 0)
                        .map(([pid, val]) => `${window.LM_TripService._resolvePersonName(trip, pid)}: ${_fmtINR(val)}`)
                        .join(' · ');
                      return `
                        <tr>
                          <td style="padding:6px 10px; border:1px solid var(--border); white-space:nowrap; font-family:var(--font-m);">${_esc(dtStamp)}</td>
                          <td style="padding:6px 10px; border:1px solid var(--border);">
                            ${_esc(row.title)}${row.hasReceipt ? ' 📎' : ''}
                          </td>
                          <td style="padding:6px 10px; border:1px solid var(--border); color:var(--teal);">${_esc(row.category)}</td>
                          <td style="padding:6px 10px; border:1px solid var(--border);">
                            <strong>${_esc(row.paidByName)}</strong> <span style="font-size:10.5px; color:var(--text-3);">(${_esc(row.splitType || 'equal')})</span>
                            <div style="font-size:10.5px; color:var(--text-3);">${_esc(perPersonSplit || row.splitSummary)}</div>
                          </td>
                          <td style="padding:6px 10px; border:1px solid var(--border);">${_esc(row.paymentMethod)}</td>
                          <td style="padding:6px 10px; border:1px solid var(--border); text-align:right; font-family:var(--font-m); font-weight:700;">
                            ${_fmtINR(row.amount)}${fxStr}
                          </td>
                        </tr>
                      `;
                    }).join('')}
                    <tr style="background:rgba(255,255,255,0.05); font-weight:700;">
                      <td colspan="5" style="padding:8px 10px; border:1px solid var(--border); text-align:right;">TOTAL EXPENDITURE:</td>
                      <td style="padding:8px 10px; border:1px solid var(--border); text-align:right; font-family:var(--font-m); color:var(--emerald);">${_fmtINR(fin.totalActualExpenses)}</td>
                    </tr>
                  </tbody>
                </table>
                </div>
              `}
            </div>

            <!-- ACCOMMODATIONS & HOTEL BOOKINGS -->
            ${(focus !== 'splits' && Array.isArray(trip.accommodations) && trip.accommodations.length > 0) ? `
              <div style="margin-bottom:24px;">
                <h3 style="font-size:14px; font-weight:700; color:var(--text); margin:0 0 10px; text-transform:uppercase; letter-spacing:0.5px;">
                  🏨 Accommodations &amp; Hotel Bookings (${trip.accommodations.length})
                </h3>
                <table style="width:100%; border-collapse:collapse; font-size:12px; border:1px solid var(--border);">
                  <thead>
                    <tr style="background:rgba(255,255,255,0.05); text-align:left;">
                      <th style="padding:6px 10px; border:1px solid var(--border);">Hotel / Stay</th>
                      <th style="padding:6px 10px; border:1px solid var(--border);">From → To &amp; Times</th>
                      <th style="padding:6px 10px; border:1px solid var(--border);">Contact &amp; Address</th>
                      <th style="padding:6px 10px; border:1px solid var(--border);">Ref &amp; Room</th>
                      <th style="padding:6px 10px; border:1px solid var(--border); text-align:right;">Total / Paid / Due</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${trip.accommodations.map(acc => {
                      const af = window.LM_TripService.getAccommodationFinancials(acc);
                      const accMap = window.LM_TripService.getMapsUrl({ mapUrl: acc.mapUrl, location: acc.address, title: acc.name, lat: acc.lat, lng: acc.lng });
                      return `
                        <tr>
                          <td style="padding:6px 10px; border:1px solid var(--border);">
                            <div style="font-weight:700;">${_esc(acc.name)}</div>
                            <div style="font-size:10.5px; color:var(--teal); text-transform:uppercase;">${_esc(acc.propertyType || 'hotel')} · ${_esc(acc.status || 'booked')}</div>
                            ${acc.notes ? `<div style="font-size:10.5px; color:var(--text-3); margin-top:2px;">${_esc(acc.notes)}</div>` : ''}
                          </td>
                          <td style="padding:6px 10px; border:1px solid var(--border); white-space:nowrap;">
                            <div style="font-weight:600;">${_esc(acc.checkInDate || '?')} → ${_esc(acc.checkOutDate || '?')} (${af.nights}N)</div>
                            <div style="font-size:10.5px; color:var(--text-3);">In: ${_esc(acc.checkInTime || '14:00')} · Out: ${_esc(acc.checkOutTime || '11:00')}</div>
                          </td>
                          <td style="padding:6px 10px; border:1px solid var(--border);">
                            ${acc.phone ? `<div>📞 ${_esc(acc.phone)}${acc.alternatePhone ? ` / ${_esc(acc.alternatePhone)}` : ''}</div>` : ''}
                            ${acc.address ? `<div style="font-size:11px; color:var(--text-2);">${_esc(acc.address)}</div>` : ''}
                            ${accMap ? `<a href="${_esc(accMap)}" target="_blank" rel="noopener noreferrer" style="font-size:10.5px; color:var(--teal);">📍 Google Maps ↗</a>` : ''}
                          </td>
                          <td style="padding:6px 10px; border:1px solid var(--border);">
                            ${acc.bookingRef ? `<div style="font-family:var(--font-m); font-weight:700; color:var(--teal);">${_esc(acc.bookingRef)}</div>` : '<div>—</div>'}
                            ${acc.roomDetails ? `<div style="font-size:10.5px; color:var(--text-3);">${_esc(acc.roomDetails)}</div>` : ''}
                            ${acc.mealPlan ? `<div style="font-size:10.5px; color:var(--text-3);">${_esc(acc.mealPlan.replace('_', ' '))}</div>` : ''}
                          </td>
                          <td style="padding:6px 10px; border:1px solid var(--border); text-align:right; font-family:var(--font-m); white-space:nowrap;">
                            <div style="font-weight:700;">${_fmtINR(af.totalAmount)}</div>
                            <div style="font-size:10.5px; color:var(--emerald);">Paid: ${_fmtINR(af.paidTotal)}</div>
                            <div style="font-size:10.5px; color:${af.balanceDue > 0 ? 'var(--amber, #f59e0b)' : 'var(--emerald)'};">Due: ${_fmtINR(af.balanceDue)}</div>
                          </td>
                        </tr>
                      `;
                    }).join('')}
                  </tbody>
                </table>
              </div>
            ` : ''}

            <!-- ITINERARY SCHEDULE OVERVIEW -->
            ${focus !== 'splits' ? `
            <div style="margin-bottom:24px;">
              <h3 style="font-size:14px; font-weight:700; color:var(--text); margin:0 0 10px; text-transform:uppercase; letter-spacing:0.5px;">
                🗺️ Itinerary Schedule &amp; Completion Status (${plans.length} Plans)
              </h3>
              ${plans.length === 0 ? `
                <div style="padding:16px; font-size:12px; color:var(--text-3); font-style:italic; border:1px dashed var(--border); border-radius:8px; text-align:center;">No itinerary items scheduled</div>
              ` : `
                <table style="width:100%; border-collapse:collapse; font-size:12px; border:1px solid var(--border);">
                  <thead>
                    <tr style="background:rgba(255,255,255,0.05); text-align:left;">
                      <th style="padding:6px 10px; border:1px solid var(--border);">Day &amp; Date</th>
                      <th style="padding:6px 10px; border:1px solid var(--border);">Time</th>
                      <th style="padding:6px 10px; border:1px solid var(--border);">Spot / Activity &amp; Notes</th>
                      <th style="padding:6px 10px; border:1px solid var(--border);">Location &amp; Ref</th>
                      <th style="padding:6px 10px; border:1px solid var(--border); text-align:right;">Est / Actual</th>
                      <th style="padding:6px 10px; border:1px solid var(--border); text-align:center;">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${plans.map(p => {
                      const pf = window.LM_TripService.getPlanFinancials(p);
                      const dDate = p.date || window.LM_TripService.computeDayDate(trip.startDate, p.dayNumber || 1);
                      const mapUrl = window.LM_TripService.getMapsUrl(p);
                      const statusLabel = p.status === 'completed' ? '✅ Visited' : (p.status === 'booked' ? '🎫 Booked' : '⏳ Pending');
                      const statusColor = p.status === 'completed' ? 'var(--emerald)' : (p.status === 'booked' ? 'var(--teal)' : 'var(--amber)');
                      return `
                        <tr>
                          <td style="padding:6px 10px; border:1px solid var(--border); font-weight:600; white-space:nowrap;">
                            Day ${p.dayNumber || 1}
                            ${dDate ? `<div style="font-size:10.5px; color:var(--text-3); font-weight:400;">${_esc(dDate)}</div>` : ''}
                          </td>
                          <td style="padding:6px 10px; border:1px solid var(--border); font-family:var(--font-m);">
                            ${_esc(p.time || '—')}
                            ${p.timeSlot ? `<div style="font-size:10px; color:var(--text-3);">${_esc(p.timeSlot)}</div>` : ''}
                          </td>
                          <td style="padding:6px 10px; border:1px solid var(--border);">
                            <div style="font-weight:600;">${_esc(p.title)} <span style="font-size:10.5px; color:var(--teal); font-weight:500;">[${_esc(p.category || 'Spot')}]</span></div>
                            ${p.notes ? `<div style="font-size:11px; color:var(--text-3); margin-top:2px;">${_esc(p.notes)}</div>` : ''}
                          </td>
                          <td style="padding:6px 10px; border:1px solid var(--border);">
                            <div>${_esc(p.location || '—')}</div>
                            ${p.bookingRef ? `<div style="font-size:10.5px; color:var(--teal); font-family:var(--font-m);">Ref: ${_esc(p.bookingRef)}</div>` : ''}
                            ${mapUrl ? `<a href="${_esc(mapUrl)}" target="_blank" rel="noopener noreferrer" style="font-size:10.5px; color:var(--teal);">📍 Maps ↗</a>` : ''}
                          </td>
                          <td style="padding:6px 10px; border:1px solid var(--border); text-align:right; font-family:var(--font-m); white-space:nowrap;">
                            <div>${_fmtINR(pf.estimatedCost)}</div>
                            <div style="font-size:10.5px; color:var(--emerald);">${_fmtINR(pf.actualTotal)}</div>
                          </td>
                          <td style="padding:6px 10px; border:1px solid var(--border); text-align:center; font-weight:600; color:${statusColor};">
                            ${statusLabel}
                          </td>
                        </tr>
                      `;
                    }).join('')}
                  </tbody>
                </table>
              `}
            </div>
            ` : ''}

            <!-- SEEN & WISHLIST PLACES -->
            ${(focus !== 'splits' && wishlist.length > 0) ? `
              <div style="margin-bottom:24px;">
                <h3 style="font-size:14px; font-weight:700; color:var(--text); margin:0 0 10px; text-transform:uppercase; letter-spacing:0.5px;">
                  💡 Seen &amp; Wishlist Places (${wishlist.length})
                </h3>
                <table style="width:100%; border-collapse:collapse; font-size:12px; border:1px solid var(--border);">
                  <thead>
                    <tr style="background:rgba(255,255,255,0.05); text-align:left;">
                      <th style="padding:6px 10px; border:1px solid var(--border);">Spot / Activity</th>
                      <th style="padding:6px 10px; border:1px solid var(--border);">Priority &amp; Status</th>
                      <th style="padding:6px 10px; border:1px solid var(--border);">Location &amp; Links</th>
                      <th style="padding:6px 10px; border:1px solid var(--border); text-align:right;">Est. Cost</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${wishlist.map(w => {
                      const wMap = window.LM_TripService.getMapsUrl(w);
                      return `
                        <tr>
                          <td style="padding:6px 10px; border:1px solid var(--border);">
                            <div style="font-weight:600;">${_esc(w.title)} <span style="font-size:10.5px; color:var(--teal);">[${_esc(w.category || 'Spot')}]</span></div>
                            ${w.notes ? `<div style="font-size:11px; color:var(--text-3);">${_esc(w.notes)}</div>` : ''}
                          </td>
                          <td style="padding:6px 10px; border:1px solid var(--border);">
                            ${_esc(w.priority || 'recommended')} · ${_esc(w.status === 'scheduled' ? 'In Itinerary' : 'Idea')}
                          </td>
                          <td style="padding:6px 10px; border:1px solid var(--border);">
                            <div>${_esc(w.location || '—')}</div>
                            ${wMap ? `<a href="${_esc(wMap)}" target="_blank" rel="noopener noreferrer" style="font-size:10.5px; color:var(--teal); margin-right:8px;">📍 Maps ↗</a>` : ''}
                            ${w.sourceUrl && w.sourceUrl !== wMap ? `<a href="${_esc(w.sourceUrl)}" target="_blank" rel="noopener noreferrer" style="font-size:10.5px; color:var(--teal);">🔗 Inspiration ↗</a>` : ''}
                          </td>
                          <td style="padding:6px 10px; border:1px solid var(--border); text-align:right; font-family:var(--font-m);">
                            ${_fmtINR(w.estimatedCost || 0)}
                          </td>
                        </tr>
                      `;
                    }).join('')}
                  </tbody>
                </table>
              </div>
            ` : ''}

            <!-- PACKING CHECKLIST -->
            ${(focus !== 'splits' && packingList.length > 0) ? `
              <div style="margin-bottom:24px;">
                <h3 style="font-size:14px; font-weight:700; color:var(--text); margin:0 0 10px; text-transform:uppercase; letter-spacing:0.5px;">
                  🎒 Packing Checklist (${packStats.packed}/${packStats.total} Packed · ${packStats.percent}%)
                </h3>
                <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:8px;">
                  ${packingList.map(item => `
                    <div style="padding:6px 10px; border:1px solid var(--border); border-radius:6px; font-size:12px; display:flex; justify-content:space-between; gap:8px;">
                      <span>${item.packed ? '✅' : '⬜'} ${_esc(item.item)}</span>
                      <span style="font-size:10.5px; color:var(--text-3);">${_esc(item.category || 'general')}</span>
                    </div>
                  `).join('')}
                </div>
              </div>
            ` : ''}

            <!-- DIGITAL DOCUMENT LOCKER -->
            ${(focus !== 'splits' && documents.length > 0) ? `
              <div>
                <h3 style="font-size:14px; font-weight:700; color:var(--text); margin:0 0 10px; text-transform:uppercase; letter-spacing:0.5px;">
                  🔒 Digital Document Locker (${documents.length})
                </h3>
                <table style="width:100%; border-collapse:collapse; font-size:12px; border:1px solid var(--border);">
                  <thead>
                    <tr style="background:rgba(255,255,255,0.05); text-align:left;">
                      <th style="padding:6px 10px; border:1px solid var(--border);">Document / Booking</th>
                      <th style="padding:6px 10px; border:1px solid var(--border);">Type</th>
                      <th style="padding:6px 10px; border:1px solid var(--border);">PNR / Ref Code</th>
                      <th style="padding:6px 10px; border:1px solid var(--border);">Notes &amp; Attachment</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${documents.map(doc => {
                      const linkedPlan = doc.linkedPlanId ? plans.find(p => String(p.id) === String(doc.linkedPlanId)) : null;
                      return `
                      <tr>
                        <td style="padding:6px 10px; border:1px solid var(--border); font-weight:600;">
                          <div>${_esc(doc.title)}</div>
                          ${doc.eventDate ? `<div style="font-size:10.5px; color:var(--teal); font-weight:400;">📅 ${_esc(doc.eventDate)}${doc.eventTime ? ` · ${_esc(doc.eventTime)}` : ''}</div>` : ''}
                          ${linkedPlan ? `<div style="font-size:10.5px; color:var(--text-3); font-weight:400;">🗺️ ${_esc(linkedPlan.title)}</div>` : ''}
                        </td>
                        <td style="padding:6px 10px; border:1px solid var(--border); color:var(--teal); text-transform:uppercase;">${_esc(doc.type || 'other')}</td>
                        <td style="padding:6px 10px; border:1px solid var(--border); font-family:var(--font-m); font-weight:700;">${_esc(doc.refCode || '—')}</td>
                        <td style="padding:6px 10px; border:1px solid var(--border);">
                          ${doc.notes ? `<div>${_esc(doc.notes)}</div>` : ''}
                          ${doc.attachmentUrl ? (() => {
                            const attDisp = window.LM_TripService._formatAttachmentDisplay(doc.attachmentUrl);
                            return /^https?:\/\//i.test(attDisp)
                              ? `<a href="${_esc(attDisp)}" target="_blank" rel="noopener noreferrer" style="font-size:11px; color:var(--teal); text-decoration:underline;">📎 Open Attachment ↗</a>`
                              : `<div style="font-size:10.5px; color:var(--text-3);">${_esc(attDisp)}</div>`;
                          })() : ''}
                        </td>
                      </tr>
                    `;
                    }).join('')}
                  </tbody>
                </table>
              </div>
            ` : ''}

          </div>
        </div>
      `;

      document.body.appendChild(modal);
      setTimeout(() => modal.classList.add('show'), 10);
    },

    _printStatementNow: function () {
      if (typeof window !== 'undefined' && window.AndroidBridge && typeof window.AndroidBridge.printCurrentPage === 'function') {
        try {
          window.AndroidBridge.printCurrentPage('LedgerMate Trip Statement');
          return;
        } catch (e) {}
      }
      document.body.classList.add('lm-printing-trip');
      const cleanup = () => document.body.classList.remove('lm-printing-trip');
      window.addEventListener('afterprint', cleanup, { once: true });
      try { window.print(); } catch (e) {}
      setTimeout(cleanup, 1200);
    },

    _pdfSafeText: function (val) {
      if (val === null || val === undefined) return '';
      return String(val)
        .replace(/₹\s*/g, 'Rs. ')
        .replace(/[→➔]/g, '->')
        .replace(/·/g, '|')
        .replace(/[—–]/g, '-')
        .replace(/[‘’]/g, "'")
        .replace(/[“”]/g, '"')
        .replace(/✅/g, '[OK]')
        .replace(/⬜/g, '[ ]')
        .replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, '')
        .replace(/[\u2600-\u27BF\uFE00-\uFE0F\u200D]/g, '')
        .replace(/\s{2,}/g, ' ')
        .trim();
    },

    _pdfINR: function (amount) {
      return this._pdfSafeText(_fmtINR(amount));
    },

    _ensureJsPdfCtor: async function () {
      if (window.jspdf && typeof window.jspdf.jsPDF === 'function') {
        return window.jspdf.jsPDF;
      }
      if (window.LM_Assets && typeof window.LM_Assets.loadScript === 'function') {
        try {
          await window.LM_Assets.loadScript('./assets/vendor/jspdf.umd.min.js');
        } catch (e) {}
      }
      if ((!window.jspdf || typeof window.jspdf.jsPDF !== 'function') && window.LM_Assets && typeof window.LM_Assets.ensurePdfExportLibs === 'function') {
        try {
          await window.LM_Assets.ensurePdfExportLibs();
        } catch (e) {}
      }
      return (window.jspdf && typeof window.jspdf.jsPDF === 'function') ? window.jspdf.jsPDF : null;
    },

    _buildTripPdfDoc: function (tripId, focusMode) {
      const jsPdfCtor = window.jspdf && window.jspdf.jsPDF;
      const trip = window.LM_TripService.getTrip(tripId);
      if (!trip || typeof jsPdfCtor !== 'function') return null;

      const focus = (focusMode === 'splits' || (!focusMode && this._activeStatementFocus === 'splits')) ? 'splits' : 'full';
      const fin = window.LM_TripService.getTripFinancials(trip.id);
      const settlements = window.LM_TripService.calculateSettlements(trip.id);
      const itinStats = window.LM_TripService.getItineraryStats(trip.id);
      const packStats = window.LM_TripService.getPackingStats(trip.id);
      const plans = Array.isArray(trip.plans) ? trip.plans : [];
      const accommodations = Array.isArray(trip.accommodations) ? trip.accommodations : [];
      const wishlist = Array.isArray(trip.wishlist) ? trip.wishlist : [];
      const packingList = Array.isArray(trip.packingList) ? trip.packingList : [];
      const documents = Array.isArray(trip.documents) ? trip.documents : [];
      const persons = Array.isArray(trip.persons) ? trip.persons : [];
      const ledger = window.LM_TripService._collectTripExpenses(trip);
      const vehicleInfo = window.LM_TripService._getVehicleDisplayInfo(trip);
      const days = window.LM_TripService.calculateTripDays(trip.startDate, trip.endDate);

      const doc = new jsPdfCtor({ orientation: 'p', unit: 'mm', format: 'a4' });
      const pageW = doc.internal.pageSize.getWidth();
      const pageH = doc.internal.pageSize.getHeight();
      const margin = 12;
      const contentW = pageW - margin * 2;
      const bottomY = pageH - 16;
      let y = 12;

      const safe = (v) => this._pdfSafeText(v);
      const fmtRs = (n) => this._pdfINR(n);

      const ensureSpace = (needed, onNewPage) => {
        if (y + needed <= bottomY) return false;
        doc.addPage();
        y = 14;
        if (typeof onNewPage === 'function') onNewPage();
        return true;
      };

      const drawSectionTitle = (title, rightHint) => {
        ensureSpace(14);
        y += 2;
        doc.setFillColor(241, 245, 249);
        doc.rect(margin, y, contentW, 7.5, 'F');
        doc.setFillColor(20, 184, 166);
        doc.rect(margin, y, 2.2, 7.5, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        doc.setTextColor(15, 23, 42);
        doc.text(safe(title), margin + 5, y + 5.2);
        if (rightHint) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8.5);
          doc.setTextColor(71, 85, 105);
          doc.text(safe(rightHint), pageW - margin - 2, y + 5.2, { align: 'right' });
        }
        y += 10;
      };

      const drawTable = (cols, rows, footerRow) => {
        const lineH = 4.1;
        const drawHeader = () => {
          doc.setFillColor(30, 41, 59);
          doc.rect(margin, y, contentW, 7, 'F');
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(8);
          doc.setTextColor(255, 255, 255);
          let cx = margin;
          cols.forEach(c => {
            const tx = c.align === 'right' ? (cx + c.w - 2) : (cx + 2);
            doc.text(safe(c.label), tx, y + 4.8, c.align === 'right' ? { align: 'right' } : undefined);
            cx += c.w;
          });
          y += 7;
        };

        ensureSpace(14);
        drawHeader();

        rows.forEach((row, rIdx) => {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8);
          const wrappedCells = cols.map((c, cIdx) => {
            const cellVal = safe(row[cIdx] !== undefined ? row[cIdx] : '');
            return doc.splitTextToSize(cellVal || '-', Math.max(8, c.w - 4));
          });
          const maxLines = Math.max(1, ...wrappedCells.map(lines => lines.length));
          const rowH = Math.max(6.5, maxLines * lineH + 2.6);

          ensureSpace(rowH, drawHeader);

          if (rIdx % 2 === 1) {
            doc.setFillColor(248, 250, 252);
            doc.rect(margin, y, contentW, rowH, 'F');
          }
          doc.setDrawColor(226, 232, 240);
          doc.line(margin, y + rowH, margin + contentW, y + rowH);

          let cx = margin;
          cols.forEach((c, cIdx) => {
            const color = (row._colors && row._colors[cIdx]) || [30, 41, 59];
            doc.setTextColor(color[0], color[1], color[2]);
            doc.setFont('helvetica', c.bold ? 'bold' : 'normal');
            const lines = wrappedCells[cIdx];
            lines.forEach((ln, li) => {
              const tx = c.align === 'right' ? (cx + c.w - 2) : (cx + 2);
              doc.text(ln, tx, y + 4.2 + li * lineH, c.align === 'right' ? { align: 'right' } : undefined);
            });
            cx += c.w;
          });
          y += rowH;
        });

        if (footerRow) {
          ensureSpace(8, drawHeader);
          doc.setFillColor(241, 245, 249);
          doc.rect(margin, y, contentW, 7, 'F');
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(8.5);
          doc.setTextColor(15, 23, 42);
          let cx = margin;
          cols.forEach((c, cIdx) => {
            const tx = c.align === 'right' ? (cx + c.w - 2) : (cx + 2);
            const val = safe(footerRow[cIdx] || '');
            if (val) doc.text(val, tx, y + 4.8, c.align === 'right' ? { align: 'right' } : undefined);
            cx += c.w;
          });
          y += 7;
        }
        y += 4;
      };

      // 1. Header Banner
      doc.setFillColor(15, 23, 42);
      doc.rect(0, 0, pageW, 34, 'F');
      doc.setFillColor(20, 184, 166);
      doc.rect(0, 34, pageW, 1.5, 'F');

      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(16);
      doc.text(safe(trip.name || 'Trip Statement'), margin, 13);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(45, 212, 191);
      doc.text(focus === 'splits' ? 'SPLIT & SETTLEMENT STATEMENT' : 'COMPLETE TRIP & EXPENSE STATEMENT', margin, 19.5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(203, 213, 225);
      const subMeta = [
        trip.destination ? `Destination: ${trip.destination}` : '',
        `${trip.startDate || '?'} to ${trip.endDate || '?'} (${days} ${days === 1 ? 'Day' : 'Days'})`,
        `${persons.length} Travelers | ${ledger.length} Expenses`
      ].filter(Boolean).join('  |  ');
      doc.text(safe(subMeta), margin, 26);
      doc.text(safe(`Generated: ${new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`), pageW - margin, 13, { align: 'right' });

      y = 41;

      // 2. KPI Summary Cards
      const pendingSettlements = settlements.filter(s => s.status !== 'settled');
      const settledSettlements = settlements.filter(s => s.status === 'settled');
      const pendingTotal = pendingSettlements.reduce((sum, s) => sum + (Number(s.remainingAmount ?? s.amount) || 0), 0);
      const settledTotal = settlements.reduce((sum, s) => sum + (Number(s.settledAmount) || (s.status === 'settled' ? (Number(s.amount) || 0) : 0)), 0);
      let sumPersonPaid = 0;
      let sumPersonShare = 0;
      const personFinRows = persons.map(p => {
        const pf = window.LM_TripService.getPersonFinancials(trip.id, p.id);
        sumPersonPaid += Number(pf.paidTotal) || 0;
        sumPersonShare += Number(pf.shareTotal) || 0;
        return { person: p, pf };
      });
      const targetBudget = fin.budgetCap > 0 ? fin.budgetCap : fin.totalPlannedCost;

      const cards = focus === 'splits'
        ? [
            { label: 'TOTAL GROUP SPEND', val: fmtRs(fin.totalActualExpenses), sub: `${ledger.length} expenses`, color: [16, 185, 129] },
            { label: 'TOTAL SPLIT SHARES', val: fmtRs(sumPersonShare), sub: `${persons.length} travelers`, color: [15, 23, 42] },
            { label: 'PENDING TO SETTLE', val: fmtRs(pendingTotal), sub: `${pendingSettlements.length} pending`, color: pendingTotal > 0 ? [217, 119, 6] : [16, 185, 129] },
            { label: 'CONFIRMED SETTLED', val: fmtRs(settledTotal), sub: `${settledSettlements.length} settled`, color: [13, 148, 136] }
          ]
        : [
            { label: 'TARGET BUDGET', val: fmtRs(targetBudget), sub: `Planned: ${fmtRs(fin.totalPlannedCost)}`, color: [15, 23, 42] },
            { label: 'TOTAL SPENT', val: fmtRs(fin.totalActualExpenses), sub: `${fin.budgetUsagePercent || 0}% utilized`, color: [16, 185, 129] },
            { label: 'BUDGET BALANCE', val: fin.remainingBudget >= 0 ? `+${fmtRs(fin.remainingBudget)}` : `-${fmtRs(Math.abs(fin.remainingBudget))}`, sub: `Avg: ${fmtRs(fin.avgDailySpend || 0)}/day`, color: fin.remainingBudget >= 0 ? [16, 185, 129] : [225, 29, 72] },
            { label: 'PENDING TO SETTLE', val: fmtRs(pendingTotal), sub: `${pendingSettlements.length} pending`, color: pendingTotal > 0 ? [217, 119, 6] : [16, 185, 129] }
          ];

      const cardGap = 3.5;
      const cardW = (contentW - cardGap * 3) / 4;
      cards.forEach((c, idx) => {
        const cx = margin + idx * (cardW + cardGap);
        doc.setDrawColor(203, 213, 225);
        doc.setFillColor(248, 250, 252);
        doc.roundedRect(cx, y, cardW, 19, 2, 2, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7);
        doc.setTextColor(100, 116, 139);
        doc.text(safe(c.label), cx + 3, y + 5.5);
        doc.setFontSize(11);
        doc.setTextColor(c.color[0], c.color[1], c.color[2]);
        doc.text(safe(c.val), cx + 3, y + 12.2);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(100, 116, 139);
        doc.text(safe(c.sub), cx + 3, y + 16.5);
      });
      y += 23;

      if (vehicleInfo || trip.notes || (trip.currency && trip.currency !== 'INR')) {
        const metaLines = [];
        if (trip.currency && trip.currency !== 'INR') {
          metaLines.push(`Currency: ${trip.currency} (1 ${trip.currency} = Rs. ${trip.exchangeRate || 1})`);
        }
        if (vehicleInfo) {
          let v = `Vehicle: ${vehicleInfo.name}${vehicleInfo.regNumber ? ` (${vehicleInfo.regNumber})` : ''}`;
          if (vehicleInfo.startOdometer !== null || vehicleInfo.endOdometer !== null) {
            v += ` | Odo: ${vehicleInfo.startOdometer ?? '?'} -> ${vehicleInfo.endOdometer ?? '?'} km`;
            if (vehicleInfo.distanceKm !== null) v += ` (${vehicleInfo.distanceKm} km)`;
          }
          metaLines.push(v);
        }
        if (trip.notes) metaLines.push(`Notes: ${trip.notes}`);
        const wrappedMeta = doc.splitTextToSize(safe(metaLines.join('  |  ')), contentW - 6);
        const boxH = wrappedMeta.length * 4.2 + 4;
        ensureSpace(boxH + 2);
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(226, 232, 240);
        doc.roundedRect(margin, y, contentW, boxH, 1.5, 1.5, 'FD');
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(51, 65, 85);
        wrappedMeta.forEach((ln, idx) => doc.text(ln, margin + 3, y + 4.5 + idx * 4.2));
        y += boxH + 4;
      }

      // 3. Who Needs to Pay Whom
      drawSectionTitle('WHO NEEDS TO PAY WHOM', pendingSettlements.length > 0 ? `${pendingSettlements.length} Pending (${fmtRs(pendingTotal)})` : 'All Settled');
      if (settlements.length === 0) {
        ensureSpace(12);
        doc.setFillColor(236, 253, 245);
        doc.setDrawColor(167, 243, 208);
        doc.roundedRect(margin, y, contentW, 10, 1.5, 1.5, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(5, 150, 105);
        doc.text('All group balances are even - no pending payments!', margin + 4, y + 6.3);
        y += 14;
      } else {
        const settleRows = settlements.map(s => {
          const isSettled = s.status === 'settled';
          const isPartial = s.status === 'partial';
          const remAmt = isSettled ? 0 : (Number(s.remainingAmount ?? s.amount) || 0);
          const toInfo = [s.toName, s.toUpiId ? `UPI: ${s.toUpiId}` : '', s.toPhone ? `Ph: ${s.toPhone}` : ''].filter(Boolean).join('\n');
          const statusStr = isSettled
            ? 'Settled'
            : (isPartial ? `Partial (${fmtRs(s.settledAmount)} paid)` : `Pending: ${s.fromName} -> ${s.toName}`);
          const row = [
            s.fromName + (s.fromPhone ? `\n${s.fromPhone}` : ''),
            toInfo,
            fmtRs(s.amount),
            fmtRs(remAmt),
            statusStr
          ];
          row._colors = {
            3: isSettled ? [5, 150, 105] : [217, 119, 6],
            4: isSettled ? [5, 150, 105] : (isPartial ? [2, 132, 199] : [180, 83, 9])
          };
          return row;
        });
        drawTable([
          { label: 'Payer', w: 34, bold: true },
          { label: 'Pay To (UPI / Phone)', w: 52, bold: true },
          { label: 'Total', w: 24, align: 'right' },
          { label: 'Due', w: 24, align: 'right', bold: true },
          { label: 'Status', w: 48 }
        ], settleRows);
      }

      // 4. Traveler Balances
      drawSectionTitle('TRAVELER BALANCES', `${persons.length} Travelers`);
      const personTableRows = personFinRows.map(({ person: p, pf }) => {
        const contact = [p.upiId, p.phone].filter(Boolean).join(' | ') || '-';
        const settledSuffix = pf.settledPaid > 0.01
          ? ` (Paid ${fmtRs(pf.settledPaid)})`
          : (pf.settledReceived > 0.01 ? ` (Coll. ${fmtRs(pf.settledReceived)})` : '');
        const netStr = pf.isOwed ? `+${fmtRs(pf.netBalance)}` : (pf.owes ? `-${fmtRs(Math.abs(pf.netBalance))}` : 'Rs. 0');
        const statusStr = (pf.isOwed ? `Gets back ${fmtRs(pf.netBalance)}` : (pf.owes ? `Needs to pay ${fmtRs(Math.abs(pf.netBalance))}` : 'Settled')) + settledSuffix;
        const row = [p.name, contact, fmtRs(pf.paidTotal), fmtRs(pf.shareTotal), netStr, statusStr];
        row._colors = {
          2: [5, 150, 105],
          4: pf.isOwed ? [5, 150, 105] : (pf.owes ? [225, 29, 72] : [100, 116, 139]),
          5: pf.isOwed ? [5, 150, 105] : (pf.owes ? [225, 29, 72] : [100, 116, 139])
        };
        return row;
      });
      drawTable([
        { label: 'Traveler', w: 32, bold: true },
        { label: 'UPI / Phone', w: 42 },
        { label: 'Paid', w: 24, align: 'right' },
        { label: 'Share', w: 24, align: 'right' },
        { label: 'Net', w: 24, align: 'right', bold: true },
        { label: 'Status', w: 36, bold: true }
      ], personTableRows, [
        'GROUP TOTALS:', '', fmtRs(sumPersonPaid), fmtRs(sumPersonShare), 'Rs. 0',
        Math.abs(sumPersonPaid - sumPersonShare) <= 0.05 ? 'Balanced' : 'Review Splits'
      ]);

      // 5. Itemized Expenses
      drawSectionTitle(`EXPENSE LEDGER (${ledger.length})`, `Total: ${fmtRs(fin.totalActualExpenses)}`);
      if (ledger.length === 0) {
        ensureSpace(10);
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(8.5);
        doc.setTextColor(100, 116, 139);
        doc.text('No expenses recorded yet.', margin + 2, y + 4);
        y += 10;
      } else {
        const expRows = ledger.map(row => {
          const dtStamp = _formatDateTimeStamp(row.date, row.time, row.createdAt);
          const fxNote = (row.currency && row.currency !== 'INR' && row.localAmount)
            ? `\n(${window.LM_TripService.fmtCurrency(row.localAmount, row.currency)})` : '';
          return [
            dtStamp,
            row.title + (row.hasReceipt ? ' [Bill]' : ''),
            row.category,
            `${row.paidByName} (${row.paymentMethod})\n${row.splitSummary}`,
            fmtRs(row.amount) + fxNote
          ];
        });
        drawTable([
          { label: 'Date & Time', w: 28 },
          { label: 'Description', w: 44, bold: true },
          { label: 'Category', w: 24 },
          { label: 'Paid By & Split', w: 60 },
          { label: 'Amount', w: 26, align: 'right', bold: true }
        ], expRows, ['', '', '', 'TOTAL EXPENDITURE:', fmtRs(fin.totalActualExpenses)]);
      }

      if (focus !== 'splits') {
        if (accommodations.length > 0) {
          drawSectionTitle(`HOTELS & STAYS (${accommodations.length})`);
          const stayRows = accommodations.map(acc => {
            const af = window.LM_TripService.getAccommodationFinancials(acc);
            return [
              `${acc.name}\n${(acc.propertyType || 'hotel').toUpperCase()} | ${(acc.status || 'booked').toUpperCase()}`,
              `${acc.checkInDate || '?'} -> ${acc.checkOutDate || '?'} (${af.nights}N)\nIn ${acc.checkInTime || '14:00'} | Out ${acc.checkOutTime || '11:00'}`,
              [acc.phone, acc.address].filter(Boolean).join('\n') || '-',
              [acc.bookingRef ? `Ref: ${acc.bookingRef}` : '', acc.roomDetails].filter(Boolean).join('\n') || '-',
              `Total: ${fmtRs(af.totalAmount)}\nPaid: ${fmtRs(af.paidTotal)}\nDue: ${fmtRs(af.balanceDue)}`
            ];
          });
          drawTable([
            { label: 'Hotel / Stay', w: 38, bold: true },
            { label: 'Check-In / Out', w: 38 },
            { label: 'Phone & Address', w: 42 },
            { label: 'Booking Ref', w: 32 },
            { label: 'Amounts', w: 32, align: 'right' }
          ], stayRows);
        }

        if (plans.length > 0) {
          drawSectionTitle(`ITINERARY PLAN (${plans.length})`, `${itinStats.visited}/${itinStats.total} Visited`);
          const planRows = plans.map(p => {
            const pf = window.LM_TripService.getPlanFinancials(p);
            const dDate = p.date || window.LM_TripService.computeDayDate(trip.startDate, p.dayNumber || 1);
            const statusStr = p.status === 'completed' ? 'Visited' : (p.status === 'booked' ? 'Booked' : 'Planned');
            return [
              `Day ${p.dayNumber || 1}${dDate ? `\n${dDate}` : ''}`,
              p.time || p.timeSlot || '-',
              `${p.title} [${p.category || 'Spot'}]${p.notes ? `\n${p.notes}` : ''}`,
              [p.location, p.bookingRef ? `Ref: ${p.bookingRef}` : ''].filter(Boolean).join('\n') || '-',
              `Est: ${fmtRs(pf.estimatedCost)}\nAct: ${fmtRs(pf.actualTotal)}`,
              statusStr
            ];
          });
          drawTable([
            { label: 'Day', w: 24, bold: true },
            { label: 'Time', w: 18 },
            { label: 'Activity', w: 54, bold: true },
            { label: 'Location / Ref', w: 40 },
            { label: 'Cost', w: 26, align: 'right' },
            { label: 'Status', w: 20 }
          ], planRows);
        }

        if (wishlist.length > 0) {
          drawSectionTitle(`WISHLIST & PLACES (${wishlist.length})`);
          const wishRows = wishlist.map(w => [
            w.title + (w.notes ? `\n${w.notes}` : ''),
            `${w.priority || 'recommended'} | ${w.status === 'scheduled' ? 'In Plan' : 'Idea'}`,
            w.location || '-',
            fmtRs(w.estimatedCost || 0)
          ]);
          drawTable([
            { label: 'Spot / Place', w: 66, bold: true },
            { label: 'Priority', w: 40 },
            { label: 'Location', w: 50 },
            { label: 'Est. Cost', w: 26, align: 'right' }
          ], wishRows);
        }

        if (packingList.length > 0) {
          drawSectionTitle(`PACKING CHECKLIST (${packStats.packed}/${packStats.total})`, `${packStats.percent}%`);
          const packRows = packingList.map(item => [
            item.packed ? '[OK] Packed' : '[ ] Pending',
            item.item,
            item.category || 'general'
          ]);
          drawTable([
            { label: 'Status', w: 30, bold: true },
            { label: 'Item', w: 110 },
            { label: 'Category', w: 42 }
          ], packRows);
        }

        if (documents.length > 0) {
          drawSectionTitle(`BOOKING DOCUMENTS (${documents.length})`);
          const docRows = documents.map(d => {
            const linked = d.linkedPlanId ? plans.find(p => String(p.id) === String(d.linkedPlanId)) : null;
            return [
              d.title + (d.eventDate ? `\n${d.eventDate}${d.eventTime ? ` ${d.eventTime}` : ''}` : '') + (linked ? `\nPlan: ${linked.title}` : ''),
              (d.type || 'other').toUpperCase(),
              d.refCode || '-',
              d.notes || '-'
            ];
          });
          drawTable([
            { label: 'Document', w: 58, bold: true },
            { label: 'Type', w: 26 },
            { label: 'PNR / Ref', w: 38, bold: true },
            { label: 'Notes', w: 60 }
          ], docRows);
        }
      }

      // Page footers
      const totalPages = typeof doc.internal.getNumberOfPages === 'function' ? doc.internal.getNumberOfPages() : 1;
      for (let i = 1; i <= totalPages; i++) {
        doc.setPage(i);
        doc.setDrawColor(226, 232, 240);
        doc.line(margin, pageH - 11, pageW - margin, pageH - 11);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(100, 116, 139);
        doc.text(safe(`LedgerMate Trip Statement | ${trip.name || 'Trip'}`), margin, pageH - 6.5);
        doc.text(`Page ${i} of ${totalPages}`, pageW - margin, pageH - 6.5, { align: 'right' });
      }

      return doc;
    },

    _deliverPdfDoc: async function (doc, fileName, action = 'download') {
      if (!doc) return false;

      if (typeof doc.output !== 'function') {
        if (typeof doc.save === 'function') doc.save(fileName);
        return true;
      }

      const dataUri = doc.output('datauristring');
      const base64Data = (typeof dataUri === 'string' && dataUri.includes(',')) ? dataUri.split(',')[1] : '';

      if (typeof window !== 'undefined' && window.AndroidBridge && typeof window.AndroidBridge.saveExportFile === 'function' && base64Data) {
        return await new Promise((resolve) => {
          const cbId = 'lmPdf_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
          window[cbId] = function (respJson) {
            try { delete window[cbId]; } catch (_) {}
            try {
              const resp = JSON.parse(respJson || '{}');
              if (resp.status === 'success') {
                if (typeof showToast === 'function') {
                  showToast(action === 'share' ? '📤 Opening share sheet...' : `✅ PDF saved: ${resp.fileName || fileName}`, 'success');
                }
                resolve(true);
                return;
              }
            } catch (_) {}
            resolve(false);
          };
          try {
            window.AndroidBridge.saveExportFile(base64Data, fileName, 'application/pdf', action === 'share', cbId);
          } catch (e) {
            try { delete window[cbId]; } catch (_) {}
            resolve(false);
          }
        });
      }

      const pdfBlob = doc.output('blob');

      if (action === 'share' && typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof File !== 'undefined') {
        try {
          const file = new File([pdfBlob], fileName, { type: 'application/pdf' });
          if (!navigator.canShare || navigator.canShare({ files: [file] })) {
            await navigator.share({ title: fileName, files: [file] });
            return true;
          }
        } catch (err) {
          if (err && err.name === 'AbortError') return true;
        }
      }

      // If running inside an older Android WebView APK without saveExportFile, try native share before blob download
      const isLegacyAndroidWebView = typeof window !== 'undefined' && Boolean(window.AndroidBridge) && typeof window.AndroidBridge.saveExportFile !== 'function';
      if (isLegacyAndroidWebView && typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof File !== 'undefined') {
        try {
          const file = new File([pdfBlob], fileName, { type: 'application/pdf' });
          if (!navigator.canShare || navigator.canShare({ files: [file] })) {
            await navigator.share({ title: fileName, files: [file] });
            return true;
          }
        } catch (err) {
          if (err && err.name === 'AbortError') return true;
        }
      }

      if (typeof document !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
        const blobUrl = URL.createObjectURL(pdfBlob);
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = fileName;
        a.rel = 'noopener';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => { try { URL.revokeObjectURL(blobUrl); } catch (_) {} }, 5000);
        if (typeof showToast === 'function') showToast(`✅ PDF downloaded: ${fileName}`, 'success');
        return true;
      }

      if (typeof doc.save === 'function') {
        doc.save(fileName);
        if (typeof showToast === 'function') showToast('✅ PDF downloaded!', 'success');
        return true;
      }
      return false;
    },

    _downloadStatementPDF: async function (tripId, focusMode, action = 'download') {
      const trip = window.LM_TripService.getTrip(tripId);
      if (!trip) return;

      if (!window.jspdf || typeof window.jspdf.jsPDF !== 'function') {
        if (typeof showToast === 'function') showToast('⏳ Preparing PDF exporter...', 'info');
        await this._ensureJsPdfCtor();
      }

      const fileBase = (trip.name || 'Trip').replace(/[^a-z0-9]/gi, '_').replace(/_+/g, '_').replace(/^_|_$/g, '') || 'Trip';
      const suffix = (focusMode === 'splits' || this._activeStatementFocus === 'splits') ? 'split_settlements' : 'statement';
      const fileName = `${fileBase}_${suffix}.pdf`;

      if (window.jspdf && typeof window.jspdf.jsPDF === 'function') {
        try {
          const doc = this._buildTripPdfDoc(tripId, focusMode);
          if (doc) {
            const ok = await this._deliverPdfDoc(doc, fileName, action);
            if (ok) return;
          }
        } catch (e) {
          console.warn('[TripUI] Direct vector PDF generation failed, falling back to print:', e);
        }
      } else {
        if (typeof showToast === 'function') showToast('⚠️ PDF engine unavailable offline — opening Print view', 'warning');
      }

      this._printStatementNow();
    },

    _shareStatementPDF: async function (tripId, focusMode) {
      return this._downloadStatementPDF(tripId, focusMode, 'share');
    },

    // ─────────────────────────────────────────────────────────────
    // 15.3 TRIP CLONING / DUPLICATION MODAL
    // ─────────────────────────────────────────────────────────────
    cloneTripModal: function (tripId) {
      const trip = window.LM_TripService.getTrip(tripId);
      if (!trip) return;

      const modal = document.createElement('div');
      modal.className = 'modal-overlay';
      modal.id = 'tp_cloneModalOverlay';
      modal.style.zIndex = '99999';

      modal.innerHTML = `
        <div class="modal" style="max-width:440px; width:92vw;">
          <div class="modal-header">
            <h3 class="modal-title font-bold text-lg">📑 Clone Trip as Template</h3>
            <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">×</button>
          </div>
          <div class="modal-body space-y-3" style="padding:16px;">
            <p style="font-size:12.5px; color:var(--text-2); margin-bottom:10px;">
              Create a duplicate of <strong>${_esc(trip.name)}</strong> to plan another edition or reuse your itinerary structure.
            </p>

            <div>
              <label class="text-xs font-semibold text-muted">Cloned Trip Name *</label>
              <input id="tp_clone_name" value="${_esc(trip.name)} (Copy)" class="form-input w-full" autofocus />
            </div>

            <div class="grid-2" style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
              <div>
                <label class="text-xs font-semibold text-muted">New Start Date</label>
                <input type="date" id="tp_clone_start" value="${trip.startDate || new Date().toISOString().split('T')[0]}" class="form-input w-full" />
              </div>
              <div>
                <label class="text-xs font-semibold text-muted">New End Date</label>
                <input type="date" id="tp_clone_end" value="${trip.endDate || new Date().toISOString().split('T')[0]}" class="form-input w-full" />
              </div>
            </div>

            <div style="background:rgba(255,255,255,0.03); border:1px solid var(--border); border-radius:8px; padding:10px; margin-top:8px;">
              <label style="display:flex; align-items:center; gap:8px; font-size:12.5px; cursor:pointer;">
                <input type="checkbox" id="tp_clone_reset_exp" checked />
                <span>Reset all logged expenses &amp; settlements to ₹0</span>
              </label>
              <div style="font-size:11px; color:var(--text-3); margin-left:22px;">Keeps itinerary plans, packing items &amp; wishlist places without previous costs.</div>

              <label style="display:flex; align-items:center; gap:8px; font-size:12.5px; cursor:pointer; margin-top:8px;">
                <input type="checkbox" id="tp_clone_reset_vis" checked />
                <span>Reset visit status (mark all spots as Pending)</span>
              </label>
            </div>

            <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:16px;">
              <button type="button" class="tp-btn-secondary" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
              <button type="button" class="tp-btn-primary" onclick="window.LM_TripUI._confirmCloneTrip('${trip.id}')">
                Clone Trip
              </button>
            </div>
          </div>
        </div>
      `;

      document.body.appendChild(modal);
      setTimeout(() => modal.classList.add('show'), 10);
    },

    _confirmCloneTrip: async function (tripId) {
      const name = (document.getElementById('tp_clone_name')?.value || '').trim();
      const startDate = document.getElementById('tp_clone_start')?.value || '';
      const endDate = document.getElementById('tp_clone_end')?.value || '';
      const resetExpenses = document.getElementById('tp_clone_reset_exp')?.checked ?? true;
      const resetVisitStatus = document.getElementById('tp_clone_reset_vis')?.checked ?? true;

      if (!name) {
        _tpNotify('Please enter a name for the cloned trip.');
        return;
      }

      const cloned = await window.LM_TripService.duplicateTrip(tripId, {
        newName: name,
        startDate,
        endDate,
        resetExpenses,
        resetVisitStatus
      });

      document.getElementById('tp_cloneModalOverlay')?.remove();
      if (cloned) {
        if (typeof showToast === 'function') showToast(`🎉 Trip cloned successfully as "${cloned.name}"!`, 'success');
        this.activeTripId = cloned.id;
        this.renderTripWorkspace(cloned.id);
      }
    },

    // ─────────────────────────────────────────────────────────────
    // 15.4 INTERACTIVE MULTI-STOP ROUTE MAP MODAL
    // ─────────────────────────────────────────────────────────────
    openRouteMapModal: function (tripId) {
      const trip = window.LM_TripService.getTrip(tripId);
      if (!trip) return;

      const plans = trip.plans || [];
      const days = window.LM_TripService.calculateTripDays(trip.startDate, trip.endDate);

      // Collect stops for all plans
      const allStops = plans.map(p => ({
        day: p.dayNumber || 1,
        title: p.title,
        location: (p.location && !/^https?:\/\//i.test(p.location)) ? p.location : p.title,
        category: p.category,
        time: p.time,
        status: p.status,
        mapsUrl: window.LM_TripService.getMapsUrl(p)
      })).filter(s => s.location);

      const dayNumbers = [];
      for (let i = 1; i <= days; i++) dayNumbers.push(i);

      const modal = document.createElement('div');
      modal.className = 'modal-overlay';
      modal.id = 'tp_routeMapModalOverlay';
      modal.style.zIndex = '99999';

      modal.innerHTML = `
        <div class="modal" style="max-width:640px; width:94vw; max-height:90vh; display:flex; flex-direction:column;">
          <div class="modal-header">
            <h3 class="modal-title font-bold text-lg">🗺️ Interactive Route Map Navigator</h3>
            <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">×</button>
          </div>
          <div class="modal-body space-y-3" style="padding:16px; overflow-y:auto; flex:1;">
            <p style="font-size:12.5px; color:var(--text-2); margin-bottom:12px;">
              Select a day or view all stops across <strong>${_esc(trip.name)}</strong> with 1-tap Google Maps multi-stop navigation:
            </p>

            <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:12px;">
              <button type="button" class="tp-day-pill active" id="tp_routemap_pill_all" onclick="window.LM_TripUI._filterRouteMapStops('${trip.id}', 'all')">
                All Stops (${allStops.length})
              </button>
              ${dayNumbers.map(d => {
                const dayCount = allStops.filter(s => s.day === d).length;
                return `
                  <button type="button" class="tp-day-pill" id="tp_routemap_pill_${d}" onclick="window.LM_TripUI._filterRouteMapStops('${trip.id}', ${d})">
                    Day ${d} (${dayCount})
                  </button>
                `;
              }).join('')}
            </div>

            <!-- ROUTE ACTION BAR -->
            <div id="tp_route_action_container" style="margin-bottom:16px;"></div>

            <!-- STOPS TIMELINE -->
            <div id="tp_route_stops_list" class="space-y-2"></div>

            <div style="display:flex; justify-content:flex-end; margin-top:16px;">
              <button type="button" class="tp-btn-secondary" onclick="this.closest('.modal-overlay').remove()">Close</button>
            </div>
          </div>
        </div>
      `;

      document.body.appendChild(modal);
      setTimeout(() => {
        modal.classList.add('show');
        this._filterRouteMapStops(trip.id, 'all');
      }, 10);
    },

    _filterRouteMapStops: function (tripId, selectedDay) {
      const trip = window.LM_TripService.getTrip(tripId);
      if (!trip) return;

      document.querySelectorAll('#tp_routeMapModalOverlay .tp-day-pill').forEach(b => b.classList.remove('active'));
      const activePill = document.getElementById(selectedDay === 'all' ? 'tp_routemap_pill_all' : `tp_routemap_pill_${selectedDay}`);
      if (activePill) activePill.classList.add('active');

      const plans = trip.plans || [];
      let stops = plans.map(p => ({
        day: p.dayNumber || 1,
        title: p.title,
        location: (p.location && !/^https?:\/\//i.test(p.location)) ? p.location : p.title,
        category: p.category,
        time: p.time,
        status: p.status,
        mapsUrl: window.LM_TripService.getMapsUrl(p)
      })).filter(s => s.location);

      if (selectedDay !== 'all') {
        stops = stops.filter(s => s.day === Number(selectedDay));
      }

      const actCont = document.getElementById('tp_route_action_container');
      const listCont = document.getElementById('tp_route_stops_list');
      if (!actCont || !listCont) return;

      const multiRouteUrl = window.LM_TripService.buildMultiStopRouteUrl(stops);
      if (stops.length > 1 && multiRouteUrl) {
        actCont.innerHTML = `
          <a href="${multiRouteUrl}" target="_blank" rel="noopener noreferrer" onclick="window.LM_TripUI.openMapsUrl(this.href); return false;" class="tp-btn-primary" style="display:flex; align-items:center; justify-content:center; gap:8px; text-decoration:none; padding:10px 16px; font-weight:700;">
            <span>🧭</span> Open Full Multi-Stop Route in Google Maps (${stops.length} stops) ↗
          </a>
          ${selectedDay !== 'all' ? `
            <button type="button" class="tp-btn-secondary" style="margin-top:8px; width:100%; color:var(--teal); font-weight:600; display:flex; align-items:center; justify-content:center; gap:6px; padding:8px 12px;" onclick="window.LM_TripUI.openRouteOptimizerModal('${trip.id}', ${selectedDay})">
              ⚡ Auto-Align Day ${selectedDay} Nearest Route Order
            </button>
          ` : ''}
        `;
      } else if (stops.length === 1 && stops[0].mapsUrl) {
        actCont.innerHTML = `
          <a href="${stops[0].mapsUrl}" target="_blank" rel="noopener noreferrer" onclick="window.LM_TripUI.openMapsUrl(this.href); return false;" class="tp-btn-primary" style="display:flex; align-items:center; justify-content:center; gap:8px; text-decoration:none; padding:10px 16px; font-weight:700;">
            <span>📍</span> Navigate to ${_esc(stops[0].title)} on Google Maps ↗
          </a>
        `;
      } else {
        actCont.innerHTML = '';
      }

      if (stops.length === 0) {
        listCont.innerHTML = `
          <div style="text-align:center; padding:24px; color:var(--text-3); font-size:13px; background:rgba(255,255,255,0.02); border-radius:10px;">
            No destination stops found for this selection. Add plans with locations or titles to plot your route!
          </div>
        `;
        return;
      }

      listCont.innerHTML = stops.map((s, idx) => `
        <div style="display:flex; align-items:center; justify-content:space-between; background:var(--surface-card); border:1px solid var(--border); border-radius:10px; padding:10px 14px;">
          <div style="display:flex; align-items:center; gap:10px;">
            <div style="width:26px; height:26px; border-radius:50%; background:rgba(0,240,255,0.15); color:var(--teal); display:flex; align-items:center; justify-content:center; font-weight:700; font-size:12px;">
              ${idx + 1}
            </div>
            <div>
              <div style="font-size:13.5px; font-weight:700; color:var(--text);">
                ${_esc(s.title)}
                ${s.status === 'completed' ? `<span style="font-size:11px; color:var(--emerald); margin-left:6px;">✓ Visited</span>` : ''}
              </div>
              <div style="font-size:11.5px; color:var(--text-3);">
                Day ${s.day} ${s.time ? `· ⏰ ${s.time}` : ''} · 📍 ${_esc(s.location)}
              </div>
            </div>
          </div>
          <div>
            ${s.mapsUrl ? `
              <a href="${s.mapsUrl}" target="_blank" rel="noopener noreferrer" class="tp-icon-btn" title="Open in Google Maps">🧭</a>
            ` : ''}
          </div>
        </div>
      `).join('');
    },

    searchMapsHelper: function (locInputId, titleInputId) {
      const loc = (document.getElementById(locInputId)?.value || '').trim();
      const title = (document.getElementById(titleInputId)?.value || '').trim();
      const query = loc || title;
      if (!query) {
        _tpNotify('Please enter a location or spot title first to find it on Google Maps.', 'info');
        return;
      }
      const url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
      window.open(url, '_blank', 'noopener,noreferrer');
    },

    // ─────────────────────────────────────────────────────────────
    // 16. CALENDAR SYNC (.ICS) DOWNLOAD
    // ─────────────────────────────────────────────────────────────
    downloadICalendar: function (tripId) {
      const trip = window.LM_TripService.getTrip(tripId);
      if (!trip) return;
      const ics = window.LM_TripService.generateICalendar(tripId);
      if (!ics) {
        if (typeof showToast === 'function') showToast('No itinerary items to sync', 'info');
        return;
      }
      const filename = `${(trip.name || 'Trip').replace(/[^a-z0-9]/gi, '_')}_itinerary.ics`;
      this._triggerTextDownload(ics, filename, 'text/calendar;charset=utf-8');
      if (typeof showToast === 'function') showToast('📅 Calendar .ics downloaded! Tap to sync with Google/Apple Calendar', 'success');
    },

    // ─────────────────────────────────────────────────────────────
    // 17. TRIP PACKAGE & MULTI-FORMAT EXPORT / SHARE HUB
    // ─────────────────────────────────────────────────────────────
    exportTripModal: function (tripId) {
      const trip = window.LM_TripService.getTrip(tripId);
      if (!trip) return;

      const existing = document.getElementById('tp_exportModalOverlay');
      if (existing) existing.remove();

      const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
      const modal = document.createElement('div');
      modal.className = 'modal-overlay';
      modal.id = 'tp_exportModalOverlay';
      modal.style.zIndex = '99999';

      modal.innerHTML = `
        <div class="modal tp-modal-box" style="max-width:500px; width:94vw; max-height:90vh; display:flex; flex-direction:column;">
          <div class="modal-header">
            <h3 class="modal-title font-bold text-lg">📦 Export &amp; Share Trip</h3>
            <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">×</button>
          </div>
          <div class="modal-body space-y-3 tp-modal-scroll-body" style="padding:16px;">
            <p style="font-size:12.5px; color:var(--text-2); margin:0 0 8px;">
              Export <strong>${_esc(trip.name)}</strong> with all itinerary plans, places, packing list, documents, vehicle odometer, expenses &amp; settlements:
            </p>

            <div style="display:grid; gap:8px;">
              <button type="button" class="tp-btn-primary" style="justify-content:space-between; padding:10px 14px; text-align:left;" onclick="window.LM_TripUI._downloadTripPackage('${trip.id}')">
                <span>📦 <strong>Trip Backup File (.lm_trip)</strong><br/><span style="font-size:11px; opacity:0.85; font-weight:400;">Full backup file companions can import into LedgerMate</span></span>
                <span>⬇️</span>
              </button>

              <button type="button" class="tp-btn-secondary" style="justify-content:space-between; padding:10px 14px; text-align:left;" onclick="window.LM_TripUI._downloadExpensesCSV('${trip.id}')">
                <span>📊 <strong>Expense Ledger (.csv)</strong><br/><span style="font-size:11px; color:var(--text-3); font-weight:400;">Itemized expenses, FX amounts, payment methods &amp; split breakdowns</span></span>
                <span>⬇️</span>
              </button>

              <button type="button" class="tp-btn-secondary" style="justify-content:space-between; padding:10px 14px; text-align:left;" onclick="window.LM_TripUI._downloadFullMarkdownReport('${trip.id}')">
                <span>📝 <strong>Complete Trip Report (.txt)</strong><br/><span style="font-size:11px; color:var(--text-3); font-weight:400;">All itinerary, wishlist, packing, documents, expenses &amp; UPI links</span></span>
                <span>⬇️</span>
              </button>

              <button type="button" class="tp-btn-secondary" style="justify-content:space-between; padding:10px 14px; text-align:left;" onclick="window.LM_TripUI.downloadICalendar('${trip.id}')">
                <span>📅 <strong>Calendar Events (.ics)</strong><br/><span style="font-size:11px; color:var(--text-3); font-weight:400;">Sync trip dates, itinerary stops &amp; booking documents to Calendar</span></span>
                <span>⬇️</span>
              </button>

              <div class="grid-2" style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-top:4px;">
                <button type="button" class="tp-btn-secondary" onclick="document.getElementById('tp_exportModalOverlay')?.remove(); window.LM_TripUI.openPrintableStatementModal('${trip.id}', { focus: 'splits' })">
                  ⚖️ Split &amp; Debt PDF
                </button>
                <button type="button" class="tp-btn-secondary" onclick="document.getElementById('tp_exportModalOverlay')?.remove(); window.LM_TripUI.openPrintableStatementModal('${trip.id}', { focus: 'full' })">
                  📄 Full Audit PDF
                </button>
              </div>
              <button type="button" class="tp-btn-secondary" style="justify-content:center;" onclick="document.getElementById('tp_exportModalOverlay')?.remove(); window.LM_TripUI.openWhatsAppShareModal('${trip.id}', { mode: 'settlement_only' })">
                💬 Share Split &amp; Trip Details (WhatsApp / Copy / App)
              </button>

              ${canNativeShare ? `
                <button type="button" class="tp-btn-secondary" style="color:var(--teal);" onclick="window.LM_TripUI._nativeShareTripPackage('${trip.id}')">
                  📤 Share via Device Apps (Android / Browser Share)
                </button>
              ` : ''}
            </div>

            <div style="display:flex; justify-content:flex-end; margin-top:12px;">
              <button type="button" class="tp-btn-secondary" onclick="this.closest('.modal-overlay').remove()">Close</button>
            </div>
          </div>
        </div>
      `;

      document.body.appendChild(modal);
      setTimeout(() => modal.classList.add('show'), 10);
    },

    _downloadTripPackage: async function (tripId) {
      const trip = window.LM_TripService.getTrip(tripId);
      if (!trip) return;
      const jsonStr = window.LM_TripService.exportTripPackageAsync
        ? await window.LM_TripService.exportTripPackageAsync(tripId, { includeLedgerLinks: false })
        : window.LM_TripService.exportTripPackage(tripId, { includeLedgerLinks: false });
      const fileBase = (trip.name || 'Trip').replace(/[^a-z0-9]/gi, '_');
      this._triggerTextDownload(jsonStr, `${fileBase}.lm_trip`, 'application/json;charset=utf-8');
      if (typeof showToast === 'function') showToast('📦 Trip package exported! Ready to share with companions.', 'success');
    },

    _downloadExpensesCSV: function (tripId) {
      const trip = window.LM_TripService.getTrip(tripId);
      if (!trip) return;
      const csv = window.LM_TripService.generateExpensesCSV(tripId);
      const fileBase = (trip.name || 'Trip').replace(/[^a-z0-9]/gi, '_');
      this._triggerTextDownload(csv, `${fileBase}_expenses.csv`, 'text/csv;charset=utf-8');
      if (typeof showToast === 'function') showToast('📊 Expense CSV exported!', 'success');
    },

    _downloadFullMarkdownReport: function (tripId) {
      const trip = window.LM_TripService.getTrip(tripId);
      if (!trip) return;
      const txt = window.LM_TripService.generateWhatsAppText(tripId, { mode: 'full' });
      const fileBase = (trip.name || 'Trip').replace(/[^a-z0-9]/gi, '_');
      this._triggerTextDownload(txt, `${fileBase}_full_report.txt`, 'text/plain;charset=utf-8');
      if (typeof showToast === 'function') showToast('📝 Complete trip report downloaded!', 'success');
    },

    _nativeShareTripPackage: async function (tripId) {
      const trip = window.LM_TripService.getTrip(tripId);
      if (!trip || typeof navigator === 'undefined' || typeof navigator.share !== 'function') return;
      const txt = window.LM_TripService.generateWhatsAppText(tripId, { mode: 'full' });
      try {
        const fileBase = (trip.name || 'Trip').replace(/[^a-z0-9]/gi, '_');
        const jsonStr = window.LM_TripService.exportTripPackage(tripId, { includeLedgerLinks: false });
        const file = typeof File !== 'undefined' ? new File([jsonStr], `${fileBase}.lm_trip`, { type: 'application/json' }) : null;
        if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: `${trip.name} · LedgerMate Trip Package`,
            text: txt.slice(0, 1000),
            files: [file]
          });
          return;
        }
        await navigator.share({
          title: `${trip.name} · LedgerMate Summary`,
          text: txt
        });
      } catch (e) {
        if (e && e.name !== 'AbortError') {
          this.copyToClipboard(txt);
        }
      }
    },

    openImportTripModal: function () {
      const trips = window.LM_TripService.getTrips() || [];
      const modal = document.createElement('div');
      modal.className = 'modal-overlay';
      modal.id = 'tp_importModalOverlay';
      modal.style.zIndex = '99999';

      modal.innerHTML = `
        <div class="modal tp-modal-box" style="max-width:460px; width:94vw; max-height:90vh; display:flex; flex-direction:column;">
          <div class="modal-header">
            <h3 class="modal-title font-bold text-lg">📥 Import Trip Package</h3>
            <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">×</button>
          </div>
          <div class="modal-body space-y-4 tp-modal-scroll-body" style="padding:16px;">
            <p style="font-size:12.5px; color:var(--text-2); margin-bottom:10px;">
              Select a <strong>.lm_trip</strong> or JSON file exported by a travel companion to import or merge their itinerary, packing list, documents, and expenses.
            </p>

            <div>
              <label class="text-xs font-semibold text-muted">Import Mode</label>
              <select id="tp_import_mode" class="form-input w-full" onchange="const w = document.getElementById('tp_import_merge_wrap'); if(w) w.style.display = this.value === 'merge' ? 'block' : 'none';">
                <option value="new">✨ Create as New Trip</option>
                ${trips.length > 0 ? `<option value="merge">🔄 Merge into Existing Trip</option>` : ''}
              </select>
            </div>

            ${trips.length > 0 ? `
              <div id="tp_import_merge_wrap" style="display:none;">
                <label class="text-xs font-semibold text-muted">Target Trip to Merge Into</label>
                <select id="tp_import_target_trip" class="form-input w-full">
                  ${trips.map(t => `<option value="${t.id}" ${String(t.id) === String(this.activeTripId) ? 'selected' : ''}>${_esc(t.name)} (${_esc(t.startDate || '')})</option>`).join('')}
                </select>
              </div>
            ` : ''}

            <div style="border:2px dashed rgba(255,255,255,0.15); border-radius:10px; padding:24px; text-align:center; background:rgba(255,255,255,0.02);">
              <input type="file" id="tp_import_file_input" accept=".lm_trip,.json" style="display:none;" onchange="window.LM_TripUI._handleImportFile(this.files[0])" />
              <button type="button" class="tp-btn-primary" onclick="document.getElementById('tp_import_file_input').click()">
                📂 Select Trip File
              </button>
              <div style="font-size:11px; color:var(--text-3); margin-top:8px;">Supports .lm_trip and .json files</div>
            </div>
            <div style="display:flex; justify-content:flex-end; margin-top:16px;">
              <button type="button" class="tp-btn-secondary" onclick="this.closest('.modal-overlay').remove()">Close</button>
            </div>
          </div>
        </div>
      `;

      document.body.appendChild(modal);
      setTimeout(() => modal.classList.add('show'), 10);
    },

    _handleImportFile: async function (file) {
      if (!file) return;
      const mode = document.getElementById('tp_import_mode')?.value || 'new';
      const targetTripId = document.getElementById('tp_import_target_trip')?.value || null;
      const reader = new FileReader();
      reader.onload = async (e) => {
        try {
          const content = e.target.result;
          const imported = await window.LM_TripService.importTripPackage(content, { mode, targetTripId });
          document.getElementById('tp_importModalOverlay')?.remove();
          if (typeof showToast === 'function') {
            showToast(mode === 'merge' ? `🔄 Merged updates into "${imported.name}"!` : `🎉 Trip "${imported.name}" imported successfully!`, 'success');
          }
          this.activeTripId = imported.id;
          this.renderTripWorkspace(imported.id);
        } catch (err) {
          _tpNotify('Failed to import trip: ' + err.message);
        }
      };
      reader.readAsText(file);
    },

    refreshLiveFX: async function (tripId) {
      if (typeof showToast === 'function') showToast('🔄 Refreshing live FX rates from market...', 'info');
      const res = await window.LM_TripService.fetchLiveFXRates();
      if (res && res.success) {
        if (typeof showToast === 'function') showToast(`💱 Live FX rates updated as of ${res.date || 'today'}!`, 'success');
        if (tripId) this.renderTripWorkspace(tripId);
      } else {
        if (typeof showToast === 'function') showToast('Could not reach FX service, using cached rates.', 'info');
      }
    },

    _setSplitMode: function (btn, mode, prefix = 'tp_pexp') {
      const parent = btn.closest('.tp-split-mode-pills');
      if (parent) {
        parent.querySelectorAll('.tp-split-mode-btn').forEach(b => b.classList.remove('active'));
      }
      btn.classList.add('active');
      const hiddenInp = document.getElementById(`${prefix}_split_mode`);
      if (hiddenInp) hiddenInp.value = mode;

      const container = document.getElementById(`${prefix}_split_members_container`);
      if (!container) return;

      const rows = container.querySelectorAll('.tp-split-member-row');
      rows.forEach(r => {
        const chk = r.querySelector('.tp-split-member-check');
        const w = r.querySelector('.tp-split-input-wrap');
        const inp = r.querySelector('.tp-split-custom-input');
        if (w) w.style.display = (mode === 'exact' || mode === 'shares') ? 'block' : 'none';
        if (inp) {
          inp.placeholder = mode === 'exact' ? '₹ amt' : 'shares';
          inp.disabled = !(chk && chk.checked);
          if (mode === 'shares' && chk && chk.checked && (inp.value === '' || inp.value === null || inp.value === undefined)) {
            inp.value = inp.dataset.defaultShare || '1';
          }
        }
      });

      this._updateSplitBreakdown(prefix);
    },

    _updateSplitBreakdown: function (prefix = 'tp_pexp') {
      const mode = document.getElementById(`${prefix}_split_mode`)?.value || 'equal';
      const amtInput = document.getElementById(`${prefix}_amount`);
      const totalAmt = Number(amtInput?.value) || 0;
      const container = document.getElementById(`${prefix}_split_members_container`);
      if (!container) return;

      const rows = Array.from(container.querySelectorAll('.tp-split-member-row'));
      const checkedRows = rows.filter(r => r.querySelector('.tp-split-member-check')?.checked);
      const countEl = document.getElementById(`${prefix}_split_count`);
      if (countEl) countEl.textContent = `${checkedRows.length}/${rows.length} selected`;

      const statusEl = document.getElementById(`${prefix}_split_status`);
      const fmtShare = (paise) => {
        const val = paise / 100;
        return Number.isInteger(val) ? `₹${val}` : `₹${val.toFixed(2)}`;
      };

      if (mode === 'equal') {
        if (statusEl) statusEl.style.display = 'none';
        const totalPaise = Math.round(totalAmt * 100);
        const count = checkedRows.length;
        const base = count > 0 ? Math.floor(totalPaise / count) : 0;
        const rem = count > 0 ? (totalPaise - base * count) : 0;
        let checkedIdx = 0;

        rows.forEach(r => {
          const chk = r.querySelector('.tp-split-member-check');
          const inp = r.querySelector('.tp-split-custom-input');
          const valEl = r.querySelector('.tp-split-computed-val');
          const isOn = Boolean(chk && chk.checked);
          r.classList.toggle('is-excluded', !isOn);
          if (inp) inp.disabled = !isOn;
          if (isOn) {
            const pAmt = base + (checkedIdx < rem ? 1 : 0);
            checkedIdx++;
            if (valEl) valEl.textContent = fmtShare(pAmt);
          } else {
            if (valEl) valEl.textContent = '₹0 (excluded)';
          }
        });
      } else if (mode === 'exact') {
        let sumExact = 0;
        rows.forEach(r => {
          const chk = r.querySelector('.tp-split-member-check');
          const inp = r.querySelector('.tp-split-custom-input');
          const valEl = r.querySelector('.tp-split-computed-val');
          const isOn = Boolean(chk && chk.checked);
          r.classList.toggle('is-excluded', !isOn);
          if (inp) inp.disabled = !isOn;
          if (isOn) {
            const exactVal = Math.round((Math.max(0, Number(inp?.value) || 0)) * 100) / 100;
            sumExact = Math.round((sumExact + exactVal) * 100) / 100;
            if (valEl) valEl.textContent = `₹${exactVal}`;
          } else {
            if (valEl) valEl.textContent = '₹0 (excluded)';
          }
        });

        if (statusEl) {
          statusEl.style.display = 'flex';
          const diff = Math.round((totalAmt - sumExact) * 100) / 100;
          if (totalAmt <= 0) {
            statusEl.innerHTML = `<span style="color:var(--text-3);">Enter total amount above</span>`;
          } else if (Math.abs(diff) <= 0.01) {
            statusEl.innerHTML = `<span style="color:var(--emerald); font-weight:700;">✅ Exact split balanced (₹${sumExact})</span>`;
          } else if (diff > 0) {
            statusEl.innerHTML = `
              <span style="color:var(--amber, #f59e0b);">Allocated: ₹${sumExact} · Remaining: <strong>₹${diff}</strong></span>
              <button type="button" class="tp-split-inline-link" onclick="window.LM_TripUI._distributeRemainingExact('${prefix}')">⚡ Split Remaining</button>
            `;
          } else {
            statusEl.innerHTML = `<span style="color:var(--rose);">Allocated: ₹${sumExact} · Over by <strong>₹${Math.abs(diff)}</strong></span>`;
          }
        }
      } else if (mode === 'shares') {
        if (statusEl) statusEl.style.display = 'none';
        let totalShares = 0;
        const checkedEntries = [];
        rows.forEach(r => {
          const chk = r.querySelector('.tp-split-member-check');
          const inp = r.querySelector('.tp-split-custom-input');
          const valEl = r.querySelector('.tp-split-computed-val');
          const isOn = Boolean(chk && chk.checked);
          r.classList.toggle('is-excluded', !isOn);
          if (inp) {
            inp.disabled = !isOn;
            if (isOn && (inp.value === '' || inp.value === null || inp.value === undefined)) {
              inp.value = inp.dataset.defaultShare || '1';
            }
          }
          if (isOn) {
            const s = Math.max(0, Number(inp?.value) || 0);
            totalShares += s;
            checkedEntries.push({ valEl, s });
          } else {
            if (valEl) valEl.textContent = '₹0 (excluded)';
          }
        });

        if (totalShares > 0) {
          const totalPaise = Math.round(totalAmt * 100);
          const alloc = checkedEntries.map(entry => {
            const exact = (totalPaise * entry.s) / totalShares;
            const floored = Math.floor(exact);
            return { entry, floored, rem: exact - floored };
          });
          let assigned = alloc.reduce((acc, x) => acc + x.floored, 0);
          let diff = totalPaise - assigned;
          if (diff > 0) {
            alloc.slice().sort((a, b) => b.rem - a.rem).slice(0, diff).forEach(x => { x.floored += 1; });
          }
          alloc.forEach(x => {
            if (x.entry.valEl) x.entry.valEl.textContent = `${fmtShare(x.floored)} (${x.entry.s} sh)`;
          });
        } else {
          checkedEntries.forEach(entry => {
            if (entry.valEl) entry.valEl.textContent = '0 sh';
          });
        }
      }
    },

    // ─────────────────────────────────────────────────────────────
    // 16. NEAREST NEIGHBOR ROUTE ALIGNMENT & OPTIMIZER MODAL
    // ─────────────────────────────────────────────────────────────
    openRouteOptimizerModal: async function (tripId, dayNumber, selectedStartPlanId = null) {
      const trip = window.LM_TripService.getTrip(tripId);
      if (!trip) return;

      const dNum = Number(dayNumber);
      const existingModal = document.getElementById('tp_routeOptimizerModalOverlay');
      if (existingModal) existingModal.remove();

      const modal = document.createElement('div');
      modal.className = 'modal-overlay';
      modal.id = 'tp_routeOptimizerModalOverlay';
      modal.style.zIndex = '99999';

      modal.innerHTML = `
        <div class="modal tp-optimizer-modal" style="max-width:760px; width:95vw; max-height:92vh; display:flex; flex-direction:column;">
          <div class="modal-header" style="border-bottom:1px solid var(--border);">
            <div style="display:flex; align-items:center; gap:8px;">
              <span style="font-size:20px;">⚡</span>
              <div>
                <h3 class="modal-title font-bold text-lg" style="margin:0;">Auto-Align Day ${dNum} Route (Nearest Distance)</h3>
                <div style="font-size:12px; color:var(--text-3);">${_esc(trip.name)} · Sequencing stops to eliminate zigzagging</div>
              </div>
            </div>
            <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">×</button>
          </div>
          <div class="modal-body" id="tp_optimizer_modal_body" style="padding:18px; overflow-y:auto; flex:1;">
            <div style="text-align:center; padding:40px 16px;">
              <div style="font-size:32px; animation:spin 1.5s linear infinite; display:inline-block; margin-bottom:12px;">🧭</div>
              <div style="font-size:15px; font-weight:700; color:var(--text); margin-bottom:6px;">Analyzing Day ${dNum} Locations & Maps Links...</div>
              <div style="font-size:12.5px; color:var(--text-3);">Fetching coordinates and running Nearest-Neighbor + 2-Opt solver</div>
            </div>
          </div>
        </div>
      `;

      document.body.appendChild(modal);
      setTimeout(() => modal.classList.add('show'), 10);

      await this._renderRouteOptimizationContent(tripId, dNum, selectedStartPlanId);
    },

    _renderRouteOptimizationContent: async function (tripId, dayNumber, selectedStartPlanId = null) {
      const bodyEl = document.getElementById('tp_optimizer_modal_body');
      if (!bodyEl) return;

      const trip = window.LM_TripService.getTrip(tripId);
      if (!trip) return;

      let result;
      try {
        result = await window.LM_TripService.optimizeDayItineraryRoute(tripId, dayNumber, {
          startPlanId: selectedStartPlanId
        });
      } catch (err) {
        bodyEl.innerHTML = `
          <div style="text-align:center; padding:32px 16px; color:var(--rose);">
            <div style="font-size:32px; margin-bottom:10px;">⚠️</div>
            <div style="font-weight:700; font-size:15px; margin-bottom:6px;">Failed to calculate route</div>
            <div style="font-size:12.5px; color:var(--text-3);">${_esc(err.message || 'Unknown error')}</div>
          </div>
        `;
        return;
      }

      if (!result.canOptimize) {
        bodyEl.innerHTML = `
          <div style="text-align:center; padding:36px 16px; background:rgba(255,255,255,0.02); border-radius:12px; border:1px dashed var(--border);">
            <div style="font-size:36px; margin-bottom:12px;">📍</div>
            <h4 style="font-size:16px; font-weight:700; color:var(--text); margin-bottom:8px;">Insufficient Coordinates Found</h4>
            <p style="font-size:13px; color:var(--text-3); max-width:440px; margin:0 auto 16px;">
              ${_esc(result.reason || 'At least 2 plans need valid Google Maps links or locations to optimize.')}
            </p>
            <div style="background:rgba(0,240,255,0.05); border:1px solid rgba(0,240,255,0.15); border-radius:8px; padding:12px; max-width:460px; margin:0 auto; font-size:12px; text-align:left; color:var(--text-2);">
              <div style="font-weight:700; color:var(--teal); margin-bottom:4px;">💡 Quick Tip to Enable Nearest Route:</div>
              <div>• Edit each stop and paste its <strong>Google Maps link</strong> (e.g. <code>maps.app.goo.gl/...</code> or <code>@15.54,73.75</code>), OR</div>
              <div>• Enter recognizable place names (e.g. <em>"Baga Beach, Goa"</em> or <em>"Colva Beach"</em>).</div>
            </div>
            <div style="margin-top:20px;">
              <button class="tp-btn-secondary" onclick="this.closest('.modal-overlay').remove()">Close</button>
            </div>
          </div>
        `;
        return;
      }

      const originalPlans = result.originalPlans || [];
      const optimizedPlans = result.optimizedPlans || [];
      const distBefore = result.distanceBefore;
      const distAfter = result.distanceAfter;
      const distSaved = result.distanceSaved;
      const timeSaved = result.timeSavedMinutes;
      const percentSaved = distBefore > 0 ? Math.round((distSaved / distBefore) * 100) : 0;

      // Prepare start selector options
      const startOptions = originalPlans.map((p, idx) => {
        const isCurrentStart = selectedStartPlanId ? String(p.id) === String(selectedStartPlanId) : (idx === 0);
        return `<option value="${p.id}" ${isCurrentStart ? 'selected' : ''}>Stop ${idx + 1}: ${_esc(p.title)} (${p.category || 'Spot'})</option>`;
      }).join('');

      bodyEl.innerHTML = `
        <div class="space-y-4">
          <!-- METRICS KPI STRIP -->
          <div class="tp-optimizer-kpi-bar">
            <div class="tp-opt-kpi-card">
              <div class="tp-opt-kpi-label">Current Route</div>
              <div class="tp-opt-kpi-val" style="color:var(--text-2);">${distBefore} <span style="font-size:12px;">km</span></div>
              <div class="tp-opt-kpi-sub">Original sequence</div>
            </div>
            <div class="tp-opt-kpi-card highlight">
              <div class="tp-opt-kpi-label">Optimized Route</div>
              <div class="tp-opt-kpi-val" style="color:var(--teal);">${distAfter} <span style="font-size:12px;">km</span></div>
              <div class="tp-opt-kpi-sub">Shortest distance</div>
            </div>
            <div class="tp-opt-kpi-card success">
              <div class="tp-opt-kpi-label">Distance Saved</div>
              <div class="tp-opt-kpi-val" style="color:var(--emerald);">${distSaved > 0 ? '−' + distSaved : '0'} <span style="font-size:12px;">km</span></div>
              <div class="tp-opt-kpi-sub">${percentSaved > 0 ? `${percentSaved}% less driving` : 'Already optimal'}</div>
            </div>
            <div class="tp-opt-kpi-card">
              <div class="tp-opt-kpi-label">Time Saved</div>
              <div class="tp-opt-kpi-val" style="color:var(--amber);">${timeSaved > 0 ? '~' + timeSaved : '0'} <span style="font-size:12px;">mins</span></div>
              <div class="tp-opt-kpi-sub">Less road transit</div>
            </div>
          </div>

          <!-- DEPARTURE SPOT SELECTOR & CONTROLS -->
          <div style="background:var(--surface-card); border:1px solid var(--border); border-radius:10px; padding:12px 14px; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px;">
            <div style="display:flex; align-items:center; gap:8px; flex:1; min-width:240px;">
              <span style="font-size:16px;">🏨</span>
              <label for="tp_opt_start_select" style="font-size:12.5px; font-weight:700; color:var(--text); white-space:nowrap;">Start Day Route From:</label>
              <select id="tp_opt_start_select" class="form-input" style="padding:4px 8px; font-size:12px; flex:1; max-width:320px;" onchange="window.LM_TripUI._renderRouteOptimizationContent('${tripId}', ${dayNumber}, this.value)">
                ${startOptions}
              </select>
            </div>
            <div style="font-size:11.5px; color:var(--text-3); font-family:var(--font-m);">
              ${result.geocodedCount} of ${result.stopsCount} stops mapped
            </div>
          </div>

          <!-- COMPARISON TIMELINE (BEFORE vs AFTER) -->
          <div class="tp-route-comparison-grid">
            <!-- LEFT: ORIGINAL ORDER -->
            <div class="tp-opt-col">
              <div class="tp-opt-col-header" style="color:var(--text-2);">
                <span>Current Order (${originalPlans.length} stops)</span>
                <span>${distBefore} km</span>
              </div>
              <div class="tp-opt-stops-list">
                ${originalPlans.map((p, idx) => {
                  const leg = (result.legsBefore || []).find(l => l.fromIndex === idx);
                  const mapUrl = window.LM_TripService.getMapsUrl(p);
                  return `
                    <div class="tp-route-step-card current">
                      <div class="tp-step-num-pill">${idx + 1}</div>
                      <div class="tp-step-info">
                        <div class="tp-step-title">${_esc(p.title)}</div>
                        <div class="tp-step-meta">
                          <span>${p.category || 'Spot'}</span>
                          ${p.time ? `<span>· ⏰ ${p.time}</span>` : ''}
                          ${mapUrl ? `<a href="${mapUrl}" target="_blank" rel="noopener noreferrer" class="tp-map-pill">📍 Maps ↗</a>` : ''}
                        </div>
                      </div>
                    </div>
                    ${leg ? `
                      <div class="tp-transit-badge">
                        <span>🚗 ${leg.distanceKm} km (~${leg.estMinutes} mins)</span>
                      </div>
                    ` : ''}
                  `;
                }).join('')}
              </div>
            </div>

            <!-- RIGHT: OPTIMIZED ORDER -->
            <div class="tp-opt-col">
              <div class="tp-opt-col-header" style="color:var(--teal);">
                <span>⚡ Proposed Nearest Sequence (${optimizedPlans.length} stops)</span>
                <span>${distAfter} km</span>
              </div>
              <div class="tp-opt-stops-list">
                ${optimizedPlans.map((p, idx) => {
                  const leg = (result.legsAfter || []).find(l => l.fromIndex === idx);
                  const mapUrl = window.LM_TripService.getMapsUrl(p);
                  return `
                    <div class="tp-route-step-card proposed">
                      <div class="tp-step-num-pill active">${idx + 1}</div>
                      <div class="tp-step-info">
                        <div class="tp-step-title" style="color:var(--teal);">${_esc(p.title)}</div>
                        <div class="tp-step-meta">
                          <span>${p.category || 'Spot'}</span>
                          ${p.time ? `<span>· ⏰ ${p.time}</span>` : ''}
                          ${mapUrl ? `<a href="${mapUrl}" target="_blank" rel="noopener noreferrer" class="tp-map-pill">📍 Maps ↗</a>` : ''}
                        </div>
                      </div>
                    </div>
                    ${leg ? `
                      <div class="tp-transit-badge proposed">
                        <span>🚗 ${leg.distanceKm} km (~${leg.estMinutes} mins)</span>
                      </div>
                    ` : ''}
                  `;
                }).join('')}
              </div>
            </div>
          </div>

          <!-- ACTIONS FOOTER -->
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-top:16px; border-top:1px solid var(--border); padding-top:14px;">
            <div style="display:flex; gap:8px; align-items:center;">
              ${result.googleMapsDirUrl ? `
                <a href="${result.googleMapsDirUrl}" target="_blank" rel="noopener noreferrer" onclick="window.LM_TripUI.openMapsUrl(this.href); return false;" class="tp-btn-secondary" style="font-size:12px; color:var(--teal); text-decoration:none; display:inline-flex; align-items:center; gap:4px;">
                  <span>🧭</span> Preview Full Directions in Google Maps ↗
                </a>
              ` : ''}
              ${trip._itineraryBackup && trip._itineraryBackup.dayNumber === dayNumber ? `
                <button type="button" class="tp-btn-secondary" style="font-size:12px; color:var(--rose);" onclick="window.LM_TripUI._revertDayRoute('${tripId}', ${dayNumber})">
                  ↩ Undo to Previous Order
                </button>
              ` : ''}
            </div>

            <div style="display:flex; gap:8px;">
              <button type="button" class="tp-btn-secondary" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
              <button type="button" class="tp-btn-primary" style="display:inline-flex; align-items:center; gap:6px; font-weight:700;" onclick="window.LM_TripUI._confirmApplyOptimizedRoute('${tripId}', ${dayNumber}, ${JSON.stringify(optimizedPlans.map(p => p.id)).replace(/"/g, '&quot;')})">
                <span>✅</span> Apply Nearest Sequence to Day ${dayNumber}
              </button>
            </div>
          </div>
        </div>
      `;
    },

    _confirmApplyOptimizedRoute: async function (tripId, dayNumber, orderedPlanIds) {
      try {
        await window.LM_TripService.applyOptimizedDayRoute(tripId, dayNumber, orderedPlanIds, {
          rescheduleTimes: true
        });

        const modal = document.getElementById('tp_routeOptimizerModalOverlay');
        if (modal) modal.remove();

        if (window.LM_Toast) {
          window.LM_Toast.success(`Day ${dayNumber} route aligned! Sequential schedule updated.`);
        }

        this.activeTab = 'itinerary';
        this.renderTripWorkspace(tripId);
      } catch (err) {
        if (window.LM_Toast) {
          window.LM_Toast.error(err.message || 'Failed to apply route order');
        } else {
          _tpNotify('Failed to apply route order: ' + err.message);
        }
      }
    },

    _revertDayRoute: async function (tripId, dayNumber) {
      try {
        const res = await window.LM_TripService.revertOptimizedDayRoute(tripId);
        if (res.success) {
          const modal = document.getElementById('tp_routeOptimizerModalOverlay');
          if (modal) modal.remove();

          if (window.LM_Toast) {
            window.LM_Toast.success(`Day ${dayNumber} route reverted to previous order.`);
          }
          this.activeTab = 'itinerary';
          this.renderTripWorkspace(tripId);
        } else {
          if (window.LM_Toast) {
            window.LM_Toast.warning(res.reason || 'Could not revert order');
          }
        }
      } catch (err) {
        _tpNotify('Error reverting route: ' + err.message);
      }
    },

    openMapsUrl: function (url) {
      if (!url) return;
      try {
        const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(navigator.userAgent || '');
        if (isMobile) {
          // On mobile, direct assignment invokes the native Android/iOS Maps app handler or opens mobile web cleanly
          window.location.href = url;
          return;
        }
        const win = window.open(url, '_blank', 'noopener,noreferrer');
        if (!win || win.closed || typeof win.closed === 'undefined') {
          window.location.href = url;
        }
      } catch (e) {
        window.location.href = url;
      }
    }
  };

  window.LM_TripUI = TripUI;
})();
