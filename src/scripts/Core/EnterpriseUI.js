/**
 * LedgerMate – Enterprise Android UI Primitives (EnterpriseUI.js)
 * ──────────────────────────────────────────────────────────────────────────────
 * Shared Material Design 3 mobile components matching Zerodha, Groww, Flipkart,
 * Amazon, and Udemy interaction standards:
 *   1. M3 Floating Snackbar with optional UNDO action
 *   2. Drag-to-Dismiss Bottom Sheets with sticky footer & scroll/pull-refresh lock
 *   3. Action Overflow Sheet (`⋮` More Actions) replacing cramped button rows
 *   4. Amazon/Flipkart Filter Bottom Sheet for Chip Rails
 *   5. Shimmer Skeleton Loaders & Branded Empty States
 *
 * Exposes: window.LM_EnterpriseUI
 */
(function () {
  'use strict';

  var _activeSheet = null;
  var _snackbarTimer = null;

  function _esc(v) {
    if (v == null) return '';
    return String(v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function _lockPullRefresh(locked) {
    try {
      if (window.AndroidBridge && typeof window.AndroidBridge.setPullRefreshLocked === 'function') {
        window.AndroidBridge.setPullRefreshLocked(!!locked);
      }
    } catch (_) {}
  }

  function _ensureSnackbarHost() {
    var host = document.getElementById('lmSnackbarHost');
    if (!host && document.body) {
      host = document.createElement('div');
      host.id = 'lmSnackbarHost';
      host.className = 'lm-snackbar-host';
      host.setAttribute('aria-live', 'polite');
      document.body.appendChild(host);
    }
    return host;
  }

  /**
   * Show Material 3 Snackbar above bottom navigation with optional UNDO CTA.
   */
  function snackbar(message, opts) {
    opts = opts || {};
    var host = _ensureSnackbarHost();
    if (!host) return;
    if (_snackbarTimer) {
      clearTimeout(_snackbarTimer);
      _snackbarTimer = null;
    }

    host.innerHTML = '';
    var bar = document.createElement('div');
    bar.className = 'lm-snackbar' + (opts.tone ? ' is-' + _esc(opts.tone) : '');

    var msgEl = document.createElement('span');
    msgEl.className = 'lm-snackbar-msg';
    msgEl.textContent = String(message || '');
    bar.appendChild(msgEl);

    if (opts.actionLabel && typeof opts.onAction === 'function') {
      var actBtn = document.createElement('button');
      actBtn.type = 'button';
      actBtn.className = 'lm-snackbar-action';
      actBtn.textContent = String(opts.actionLabel);
      actBtn.addEventListener('click', function () {
        dismissSnackbar();
        try { opts.onAction(); } catch (e) { console.warn('[LM_EnterpriseUI] snackbar action error:', e); }
      });
      bar.appendChild(actBtn);
    }

    host.appendChild(bar);
    requestAnimationFrame(function () {
      bar.classList.add('is-visible');
    });

    var duration = Number(opts.duration) > 0 ? Number(opts.duration) : (opts.actionLabel ? 4600 : 2800);
    _snackbarTimer = setTimeout(dismissSnackbar, duration);
  }

  function dismissSnackbar() {
    var host = document.getElementById('lmSnackbarHost');
    if (!host) return;
    var bar = host.querySelector('.lm-snackbar');
    if (bar) {
      bar.classList.remove('is-visible');
      setTimeout(function () {
        if (host && bar.parentNode === host) host.innerHTML = '';
      }, 220);
    }
  }

  function closeBottomSheet() {
    if (!_activeSheet) return;
    var overlay = _activeSheet.overlay;
    var onClose = _activeSheet.onClose;
    _activeSheet = null;
    _lockPullRefresh(false);
    document.body.classList.remove('lm-sheet-open');
    if (overlay) {
      overlay.classList.remove('is-open');
      setTimeout(function () {
        if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      }, 240);
    }
    if (typeof onClose === 'function') {
      try { onClose(); } catch (_) {}
    }
  }

  /**
   * Open an M3 Drag-to-Dismiss Bottom Sheet with sticky CTA footer.
   */
  function openBottomSheet(cfg) {
    cfg = cfg || {};
    closeBottomSheet();
    if (!document.body) return null;

    var overlay = document.createElement('div');
    overlay.className = 'lm-m3-sheet-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    if (cfg.id) overlay.id = cfg.id;

    var sheet = document.createElement('div');
    sheet.className = 'lm-m3-sheet';

    var handle = document.createElement('div');
    handle.className = 'lm-m3-sheet-handle';
    handle.innerHTML = '<span></span>';
    sheet.appendChild(handle);

    if (cfg.title || cfg.subtitle) {
      var head = document.createElement('div');
      head.className = 'lm-m3-sheet-head';
      head.innerHTML =
        '<div class="lm-m3-sheet-titles">' +
          (cfg.title ? '<div class="lm-m3-sheet-title">' + _esc(cfg.title) + '</div>' : '') +
          (cfg.subtitle ? '<div class="lm-m3-sheet-sub">' + _esc(cfg.subtitle) + '</div>' : '') +
        '</div>' +
        '<button type="button" class="lm-m3-sheet-close" aria-label="Close">✕</button>';
      head.querySelector('.lm-m3-sheet-close').addEventListener('click', closeBottomSheet);
      sheet.appendChild(head);
    }

    var body = document.createElement('div');
    body.className = 'lm-m3-sheet-body';
    if (typeof cfg.bodyHtml === 'string') {
      body.innerHTML = cfg.bodyHtml;
    } else if (cfg.bodyEl) {
      body.appendChild(cfg.bodyEl);
    }
    sheet.appendChild(body);

    if (cfg.footerHtml) {
      var footer = document.createElement('div');
      footer.className = 'lm-m3-sheet-footer';
      footer.innerHTML = cfg.footerHtml;
      sheet.appendChild(footer);
    }

    overlay.appendChild(sheet);
    document.body.appendChild(overlay);
    document.body.classList.add('lm-sheet-open');
    _lockPullRefresh(true);

    overlay.addEventListener('click', function (e) {
      if (e.target === overlay) closeBottomSheet();
    });

    // Swipe down handle to dismiss cleanly
    var startY = 0;
    var deltaY = 0;
    var dragging = false;
    handle.addEventListener('touchstart', function (e) {
      if (!e.touches || !e.touches[0]) return;
      startY = e.touches[0].clientY;
      deltaY = 0;
      dragging = true;
      sheet.style.transition = 'none';
    }, { passive: true });
    handle.addEventListener('touchmove', function (e) {
      if (!dragging || !e.touches || !e.touches[0]) return;
      deltaY = Math.max(0, e.touches[0].clientY - startY);
      sheet.style.transform = 'translateY(' + deltaY + 'px)';
    }, { passive: true });
    handle.addEventListener('touchend', function () {
      if (!dragging) return;
      dragging = false;
      sheet.style.transition = '';
      if (deltaY > 90) {
        closeBottomSheet();
      } else {
        sheet.style.transform = '';
      }
    });

    _activeSheet = { overlay: overlay, sheet: sheet, body: body, onClose: cfg.onClose };

    requestAnimationFrame(function () {
      overlay.classList.add('is-open');
      if (typeof window.LM_IconSystem !== 'undefined' && window.LM_IconSystem.hydrateAll) {
        try { window.LM_IconSystem.hydrateAll(sheet); } catch (_) {}
      }
    });

    if (typeof cfg.onMount === 'function') {
      try { cfg.onMount(sheet, body, closeBottomSheet); } catch (e) { console.warn('[LM_EnterpriseUI] sheet onMount error:', e); }
    }
    return { overlay: overlay, sheet: sheet, body: body, close: closeBottomSheet };
  }

  /**
   * Flipkart/Groww Overflow Action Sheet (`⋮` More Actions).
   */
  function openMoreActionsSheet(title, subtitle, actions) {
    var list = (actions || []).map(function (act, idx) {
      var toneCls = act.tone === 'danger' ? ' is-danger' : '';
      return '<button type="button" class="lm-action-sheet-item lm-pressable' + toneCls + '" data-act-idx="' + idx + '">' +
        '<span class="lm-action-sheet-ico">' + (act.iconHtml || _esc(act.emoji || '•')) + '</span>' +
        '<span class="lm-action-sheet-txt">' +
          '<strong>' + _esc(act.label) + '</strong>' +
          (act.desc ? '<small>' + _esc(act.desc) + '</small>' : '') +
        '</span>' +
        '<span class="lm-action-sheet-arrow">›</span>' +
      '</button>';
    }).join('');

    openBottomSheet({
      title: title || 'Actions',
      subtitle: subtitle || '',
      bodyHtml: '<div class="lm-action-sheet-list">' + list + '</div>',
      onMount: function (sheet) {
        sheet.querySelectorAll('.lm-action-sheet-item').forEach(function (btn) {
          btn.addEventListener('click', function () {
            var idx = Number(btn.dataset.actIdx);
            var act = actions[idx];
            closeBottomSheet();
            if (act && typeof act.onClick === 'function') {
              setTimeout(function () { act.onClick(); }, 60);
            }
          });
        });
      }
    });
  }

  /**
   * Flipkart/Amazon Single/Multi Select Filter Sheet.
   */
  function openFilterSheet(opts) {
    opts = opts || {};
    var options = Array.isArray(opts.options) ? opts.options : [];
    var currentVal = opts.value != null ? String(opts.value) : 'all';

    var listHtml = options.map(function (o, idx) {
      var val = String(o.value != null ? o.value : o);
      var lbl = String(o.label != null ? o.label : o);
      var active = val === currentVal;
      return '<button type="button" class="lm-filter-option-row lm-pressable' + (active ? ' active' : '') + '" data-opt-val="' + _esc(val) + '" data-opt-idx="' + idx + '">' +
        '<span class="lm-filter-option-lbl">' + _esc(lbl) + '</span>' +
        '<span class="lm-filter-option-check">' + (active ? '✓' : '') + '</span>' +
      '</button>';
    }).join('');

    openBottomSheet({
      title: opts.title || 'Filter Options',
      subtitle: opts.subtitle || 'Tap an option to apply immediately',
      bodyHtml: '<div class="lm-filter-option-list">' + listHtml + '</div>',
      onMount: function (sheet) {
        sheet.querySelectorAll('.lm-filter-option-row').forEach(function (row) {
          row.addEventListener('click', function () {
            var val = row.dataset.optVal;
            var labelEl = row.querySelector('.lm-filter-option-lbl');
            var label = labelEl ? labelEl.textContent : val;
            closeBottomSheet();
            if (typeof opts.onSelect === 'function') {
              opts.onSelect(val, label);
            }
          });
        });
      }
    });
  }

  /**
   * Reusable Shimmer Skeleton HTML.
   */
  function renderSkeletonCards(count, variant) {
    var n = Math.max(1, Math.min(8, Number(count) || 3));
    var cls = variant === 'row' ? 'lm-skel-row' : 'lm-skel-block';
    var out = '<div class="lm-skel-stack" aria-hidden="true">';
    for (var i = 0; i < n; i++) {
      out += '<div class="lm-shimmer ' + cls + '"></div>';
    }
    return out + '</div>';
  }

  /**
   * Reusable Enterprise Empty State HTML.
   */
  function renderEmptyState(cfg) {
    cfg = cfg || {};
    var ctaAttr = cfg.onclick ? ' onclick="' + cfg.onclick + '"' : '';
    return '<div class="lm-m3-empty">' +
      '<div class="lm-m3-empty-ico">' + _esc(cfg.emoji || '✨') + '</div>' +
      '<div class="lm-m3-empty-title">' + _esc(cfg.title || 'Nothing here yet') + '</div>' +
      (cfg.subtitle ? '<div class="lm-m3-empty-sub">' + _esc(cfg.subtitle) + '</div>' : '') +
      (cfg.ctaLabel ? '<button type="button" class="lm-m3-empty-cta lm-pressable"' + ctaAttr + '>' + _esc(cfg.ctaLabel) + '</button>' : '') +
    '</div>';
  }

  /**
   * Flipkart/Amazon Mobile Filter Chip Rail synchronized with native <select> filters.
   */
  function syncTxFilterChipLabels() {
    var rail = document.getElementById('lmTxFilterChipRail');
    if (!rail) return;
    var configs = [
      { chipId: 'chipTxPeriod', selectId: 'txPeriodFilter', def: 'all', fallback: 'Period' },
      { chipId: 'chipTxAccount', selectId: 'accountFilter', def: 'all', fallback: 'Account' },
      { chipId: 'chipTxCat', selectId: 'txCatFilter', def: 'all', fallback: 'Category' },
      { chipId: 'chipTxSort', selectId: 'txSortSelect', def: 'newest', fallback: 'Sort' }
    ];
    configs.forEach(function (cfg) {
      var chip = document.getElementById(cfg.chipId);
      var sel = document.getElementById(cfg.selectId);
      if (!chip || !sel) return;
      var opt = sel.options && sel.selectedIndex >= 0 ? sel.options[sel.selectedIndex] : null;
      var txt = (opt ? opt.textContent : cfg.fallback).replace(/^[📅↓↑₹🏷️]+\s*/u, '').trim();
      var span = chip.querySelector('span');
      if (span) span.textContent = txt || cfg.fallback;
      chip.classList.toggle('active', String(sel.value) !== cfg.def);
    });
  }

  function initTxFilterChipRail() {
    var rail = document.getElementById('lmTxFilterChipRail');
    if (!rail || rail.dataset.lmBound) return;
    rail.dataset.lmBound = '1';

    var meta = {
      txPeriodFilter: { title: 'Time Period', sub: 'Filter ledger entries by date window' },
      accountFilter:  { title: 'Filter by Account', sub: 'Choose a bank, wallet, or all accounts' },
      txCatFilter:    { title: 'Filter by Category', sub: 'Focus on a specific spending category' },
      txSortSelect:   { title: 'Sort Ledger', sub: 'Order transactions in the list' }
    };

    Object.keys(meta).forEach(function (selId) {
      var sel = document.getElementById(selId);
      if (sel) sel.addEventListener('change', syncTxFilterChipLabels);
    });

    rail.querySelectorAll('.lm-filter-chip[data-filter-select]').forEach(function (chip) {
      chip.addEventListener('click', function () {
        var selId = chip.dataset.filterSelect;
        var sel = document.getElementById(selId);
        if (!sel) return;
        var opts = Array.prototype.map.call(sel.options || [], function (o) {
          return { value: o.value, label: o.textContent.trim() };
        });
        openFilterSheet({
          title: meta[selId]?.title || 'Filter',
          subtitle: meta[selId]?.sub || '',
          options: opts,
          value: sel.value,
          onSelect: function (val) {
            sel.value = val;
            sel.dispatchEvent(new Event('change', { bubbles: true }));
            syncTxFilterChipLabels();
          }
        });
      });
    });

    var chipBulk = document.getElementById('chipTxBulk');
    var realBulk = document.getElementById('txBulkToggleBtn');
    if (chipBulk && realBulk) {
      chipBulk.addEventListener('click', function () {
        realBulk.click();
        setTimeout(function () {
          chipBulk.classList.toggle('active', realBulk.classList.contains('active'));
        }, 40);
      });
    }

    setTimeout(syncTxFilterChipLabels, 120);
  }

  /**
   * Delegated Swipe-to-Edit / Swipe-to-Delete on Transactions Stream (#recentList).
   */
  function initTxSwipeGestures() {
    var listEl = document.getElementById('recentList');
    if (!listEl || listEl.dataset.lmSwipeBound) return;
    listEl.dataset.lmSwipeBound = '1';

    var activeRow = null;
    var startX = 0;
    var startY = 0;
    var dx = 0;
    var lockedAxis = null;

    listEl.addEventListener('touchstart', function (e) {
      if (!e.touches || e.touches.length !== 1) return;
      var row = e.target.closest('.tx-item[data-id]');
      if (!row || e.target.closest('button, input, a, select')) return;
      activeRow = row;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      dx = 0;
      lockedAxis = null;
      row.style.transition = 'none';
    }, { passive: true });

    listEl.addEventListener('touchmove', function (e) {
      if (!activeRow || !e.touches || !e.touches[0]) return;
      var curX = e.touches[0].clientX - startX;
      var curY = e.touches[0].clientY - startY;

      if (!lockedAxis) {
        if (Math.abs(curX) < 10 && Math.abs(curY) < 10) return;
        if (Math.abs(curX) > Math.abs(curY) * 1.45) {
          lockedAxis = 'x';
          try { if (window.AndroidBridge?.setTouchInScrollableContainer) window.AndroidBridge.setTouchInScrollableContainer(true); } catch (_) {}
        } else {
          lockedAxis = 'y';
          activeRow = null;
          return;
        }
      }
      if (lockedAxis === 'x') {
        dx = Math.max(-110, Math.min(110, curX));
        activeRow.style.transform = 'translate3d(' + dx + 'px, 0, 0)';
        activeRow.classList.toggle('lm-swipe-right-hint', dx > 52);
        activeRow.classList.toggle('lm-swipe-left-hint', dx < -56);
      }
    }, { passive: true });

    function _finishSwipe() {
      if (!activeRow) return;
      var row = activeRow;
      var finalDx = dx;
      var txId = row.getAttribute('data-id');
      activeRow = null;
      lockedAxis = null;
      dx = 0;
      try { if (window.AndroidBridge?.setTouchInScrollableContainer) window.AndroidBridge.setTouchInScrollableContainer(false); } catch (_) {}

      row.style.transition = 'transform 0.2s cubic-bezier(0.22, 1, 0.36, 1)';
      row.style.transform = '';
      row.classList.remove('lm-swipe-right-hint', 'lm-swipe-left-hint');

      if (!txId) return;
      if (finalDx > 78 && typeof window.openEditTransactionModal === 'function') {
        window.openEditTransactionModal(txId);
      } else if (finalDx < -84 && typeof window.deleteTransaction === 'function') {
        window.deleteTransaction(txId);
      }
    }

    listEl.addEventListener('touchend', _finishSwipe);
    listEl.addEventListener('touchcancel', _finishSwipe);
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () {
        initTxFilterChipRail();
        initTxSwipeGestures();
      });
    } else {
      initTxFilterChipRail();
      initTxSwipeGestures();
    }
  }

  var EnterpriseUI = {
    snackbar: snackbar,
    dismissSnackbar: dismissSnackbar,
    openBottomSheet: openBottomSheet,
    closeBottomSheet: closeBottomSheet,
    openMoreActionsSheet: openMoreActionsSheet,
    openFilterSheet: openFilterSheet,
    syncTxFilterChipLabels: syncTxFilterChipLabels,
    renderSkeletonCards: renderSkeletonCards,
    renderEmptyState: renderEmptyState,
    hasActiveSheet: function () { return !!_activeSheet; }
  };

  if (typeof window !== 'undefined') {
    window.LM_EnterpriseUI = EnterpriseUI;
    window.LM_openWealthMoreSheet = function () {
      openMoreActionsSheet('Wealth Portfolio Tools', 'NAV updates, exports & balance privacy', [
        {
          emoji: '⚡',
          label: 'Refresh AMFI Mutual Fund NAVs',
          desc: 'Fetch latest NAV updates for your mutual fund holdings',
          onClick: function () { window.LM_AMFINavService?.refreshAllMutualFunds?.(); }
        },
        {
          emoji: '📤',
          label: 'Export Wealth Snapshot',
          desc: 'Download net worth & asset breakdown JSON',
          onClick: function () { window.exportWealthJSON?.(); }
        },
        {
          emoji: '👁',
          label: 'Toggle Balance Privacy',
          desc: 'Hide or reveal net worth numbers on screen',
          onClick: function () { window.LM_togglePrivacyMode?.(); }
        }
      ]);
    };
    window.LM_openCardsMoreSheet = function () {
      openMoreActionsSheet('Credit Card Tools', 'Simulate spend or view payment reminders', [
        {
          emoji: '⚡',
          label: 'Spend Impact Simulator',
          desc: 'Simulate utilization & credit score impact before buying',
          onClick: function () { window.LM_CreditCardsUI?.showSpendSimulator?.(); }
        },
        {
          emoji: '👁',
          label: 'Toggle Balance Privacy',
          desc: 'Mask or reveal card dues & limits',
          onClick: function () { window.LM_togglePrivacyMode?.(); }
        }
      ]);
    };
    window.LM_openVehicleMoreSheet = function (vehId) {
      openMoreActionsSheet('Vehicle Actions', 'Oil tracking, specifications & maintenance', [
        {
          emoji: '🛢️',
          label: 'Log Oil Change',
          desc: 'Reset engine oil life countdown',
          onClick: function () { window.LM_VehicleUI?.openLogServiceModal?.(vehId, 'oil_change'); }
        },
        {
          emoji: '✏️',
          label: 'Edit Vehicle Details',
          desc: 'Update registration number, intervals & specs',
          onClick: function () { window.LM_VehicleUI?.openAddEditVehicleModal?.(vehId); }
        },
        {
          emoji: '🗑️',
          label: 'Delete Vehicle',
          desc: 'Remove vehicle from garage',
          tone: 'danger',
          onClick: function () { window.LM_VehicleUI?.openDeleteConfirmModal?.(vehId); }
        }
      ]);
    };
    window.LM_openBusinessSwitcherSheet = function () {
      var sel = document.getElementById('bizSelectDropdown');
      if (!sel) return;
      var opts = Array.prototype.map.call(sel.options || [], function (o) {
        return { value: o.value, label: o.textContent.trim() };
      });
      openFilterSheet({
        title: 'Switch Business Profile',
        subtitle: 'Select an entity or consolidated view',
        options: opts,
        value: sel.value,
        onSelect: function (val) {
          sel.value = val;
          window.LM_BusinessUI?.setActiveBusiness?.(val);
        }
      });
    };
    window.LM_openBusinessMoreSheet = function () {
      openMoreActionsSheet('Business Hub Tools', 'Fees, charges & business profiles', [
        {
          emoji: '⚡',
          label: 'Log Charge / Fee / Tax',
          desc: 'Record payment gateway fees, GST or bank charges',
          onClick: function () { window.LM_BusinessUI?.openTxModal?.(null, 'charge'); }
        },
        {
          emoji: '🏢',
          label: 'New Business Profile',
          desc: 'Add another company, shop or freelance entity',
          onClick: function () { window.LM_BusinessUI?.openBusinessModal?.(); }
        }
      ]);
    };
    window.LM_openStocksMoreSheet = function () {
      openMoreActionsSheet('Stock Portfolio Tools', 'Import broker statements, export trades, or analyze tax', [
        {
          emoji: '📥',
          label: 'Import Broker CAS / 26AS',
          desc: 'Zerodha/Groww Tradebook, CDSL/CAMS CAS or Form 26AS CSV',
          onClick: function () { window.LM_BrokerCASImporter?.showImportModal?.(); }
        },
        {
          emoji: '📊',
          label: 'Export Trades CSV',
          desc: 'Download complete stock buy/sell history',
          onClick: function () { window.LM_StockPortfolioUI?.exportTransactionsCSV?.(); }
        },
        {
          emoji: '🌾',
          label: 'Tax & Capital Gains Harvester',
          desc: 'Inspect STCG / LTCG exposure & harvesting opportunities',
          onClick: function () { if (typeof window.showPage === 'function') window.showPage('tax-planner'); }
        }
      ]);
    };
    window.LM_openTxMoreSheet = function () {
      openMoreActionsSheet('Ledger Tools', 'Import, reconcile, automate or export', [
        {
          emoji: '📄',
          label: 'Import Bank Statement',
          desc: 'Parse PDF, Word, Excel or CSV statements automatically',
          onClick: function () { window.LM_StatementParser?.openFilePicker?.(); }
        },
        {
          emoji: '⚖️',
          label: 'Reconcile Account Balance',
          desc: 'Compare Ledger balance against actual bank closing balance',
          onClick: function () { window.openBalanceReconcileModal?.(); }
        },
        {
          emoji: '🏷️',
          label: 'Auto-Categorization Rules',
          desc: 'Manage merchant keywords & automated category matching',
          onClick: function () { window.LM_CategoryRules?.showRulesModal?.(); }
        },
        {
          emoji: '📥',
          label: 'Export Filtered CSV',
          desc: 'Download matching ledger entries as a spreadsheet',
          onClick: function () { window.exportTransactionsCSV?.(); }
        }
      ]);
    };

    window.LM_openHomePeriodSheet = function () {
      var cur = String((typeof state !== 'undefined' && state.settings && state.settings.range) || 30);
      openFilterSheet({
        title: 'Overview Period',
        subtitle: 'Select timeframe for balance pulse and cashflow',
        options: [
          { value: '7', label: 'Last 7 Days' },
          { value: '30', label: 'This Month (30d)' },
          { value: '90', label: 'Last Quarter (90d)' },
          { value: '365', label: 'This Year (1y)' }
        ],
        value: cur,
        onSelect: function (val) {
          var days = Number(val) || 30;
          if (typeof window.setRange === 'function') window.setRange(days);
          var lblMap = { 7: 'Last 7 Days', 30: 'This Month', 90: 'Quarter (90d)', 365: 'This Year' };
          var lblEl = document.getElementById('lmHomePeriodLabel');
          if (lblEl) lblEl.textContent = lblMap[days] || (days + ' Days');
        }
      });
    };

    window.LM_openMoreBottomSheet = function () {
      var isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      openMoreActionsSheet('More in LedgerMate', 'Quick navigation, reports & app preferences', [
        { emoji: '📊', label: 'Reports & Analytics', desc: 'Category spend ring & monthly bar comparisons', onClick: function () { window.showPage?.('analytics'); } },
        { emoji: '📈', label: 'Investments & Stocks', desc: 'Portfolio value, Mutual Funds, FDs & stocks', onClick: function () { window.showPage?.('investments'); } },
        { emoji: '💳', label: 'Credit Cards', desc: 'Statements, utilization & bill due dates', onClick: function () { window.showPage?.('credit-cards'); } },
        { emoji: '✈️', label: 'Trip Planner & Splits', desc: 'Group expenses, balances & PDF settlement reports', onClick: function () { window.showPage?.('trips'); } },
        { emoji: '🧩', label: 'All Modules Hub', desc: 'Vehicles, Business, Tax, Goals & Study Hub', onClick: function () { window.showPage?.('modules'); } },
        { emoji: '⚙️', label: 'Settings', desc: 'Account security, theme, notifications & backups', onClick: function () { window.showPage?.('settings'); } },
        { emoji: isDark ? '☀️' : '🌙', label: isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode', desc: 'Toggle app appearance theme', onClick: function () { window.toggleTheme?.(); } }
      ]);
    };

    window.LM_renderSettingsPage = function () {
      var container = document.getElementById('settingsPageContent');
      if (!container) return;
      var user = null;
      try {
        user = window.LM_Auth?.getCurrentUser?.() || JSON.parse(localStorage.getItem('lm_session') || 'null');
      } catch (_) {}
      var dispName = (user && (user.displayName || user.name)) || (typeof state !== 'undefined' && state.settings && state.settings.userName) || 'LedgerMate User';
      var email = (user && user.email) || (typeof state !== 'undefined' && state.settings && state.settings.email) || 'Local encrypted vault';
      var initials = String(dispName || 'L').trim().charAt(0).toUpperCase() || 'L';
      var curTheme = document.documentElement.getAttribute('data-theme') || 'light';
      var themeLabel = curTheme === 'dark' ? 'Dark' : 'Light';
      var icoArrow = '<span data-lm-icon="chevron-right" data-size="16" style="color:var(--text-3);"></span>';

      container.innerHTML =
        '<div class="lm-settings-profile-card" onclick="window.LM_ProfileModal ? window.LM_ProfileModal.open() : null" role="button" tabindex="0">' +
          '<div class="lm-settings-avatar">' + _esc(initials) + '</div>' +
          '<div style="flex:1;min-width:0;">' +
            '<div style="font-size:16px;font-weight:800;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + _esc(dispName) + '</div>' +
            '<div style="font-size:12.5px;color:var(--text-3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px;">' + _esc(email) + '</div>' +
          '</div>' +
          icoArrow +
        '</div>' +
        '<div class="lm-settings-group">' +
          '<button type="button" class="lm-settings-row" onclick="window.LM_ProfileModal ? window.LM_ProfileModal.open() : null">' +
            '<span class="lm-settings-row-ico" style="background:#dbeafe;color:#0f5ce8;" data-lm-icon="shield-check" data-size="18"></span>' +
            '<span class="lm-settings-row-txt">Account &amp; Security</span>' +
            icoArrow +
          '</button>' +
          '<button type="button" class="lm-settings-row" onclick="document.getElementById(\'notifBell\')?.click()">' +
            '<span class="lm-settings-row-ico" style="background:#fee2e2;color:#e11d48;" data-lm-icon="bell" data-size="18"></span>' +
            '<span class="lm-settings-row-txt">Notifications</span>' +
            icoArrow +
          '</button>' +
          '<button type="button" class="lm-settings-row" onclick="window.toggleTheme?.();setTimeout(function(){window.LM_renderSettingsPage?.();},40);">' +
            '<span class="lm-settings-row-ico" style="background:#fef3c7;color:#d97706;" data-lm-icon="sun-moon" data-size="18"></span>' +
            '<span class="lm-settings-row-txt">Appearance</span>' +
            '<span class="lm-settings-row-val" id="lmSettingsAppearanceVal">' + _esc(themeLabel) + '</span>' +
            icoArrow +
          '</button>' +
          '<button type="button" class="lm-settings-row" onclick="window.LM_SyncHealthModal ? window.LM_SyncHealthModal.open() : window.LM_LocalBackup?.openSettingsModal?.()">' +
            '<span class="lm-settings-row-ico" style="background:#dcfce7;color:#15803d;" data-lm-icon="cloud" data-size="18"></span>' +
            '<span class="lm-settings-row-txt">Data Backup</span>' +
            icoArrow +
          '</button>' +
        '</div>' +
        '<div class="lm-settings-group" style="margin-top:14px;">' +
          '<button type="button" class="lm-settings-row" onclick="window.openAppInfoModal ? window.openAppInfoModal() : window.LM_AppUpdate?.checkForUpdates?.(true)">' +
            '<span class="lm-settings-row-ico" style="background:#e0e7ff;color:#4338ca;" data-lm-icon="info" data-size="18"></span>' +
            '<span class="lm-settings-row-txt">About LedgerMate</span>' +
            icoArrow +
          '</button>' +
          '<button type="button" class="lm-settings-row" onclick="window.LM_HelpFeedback?.open?.()">' +
            '<span class="lm-settings-row-ico" style="background:#ccfbf1;color:#0f766e;" data-lm-icon="help-circle" data-size="18"></span>' +
            '<span class="lm-settings-row-txt">Help &amp; Support</span>' +
            icoArrow +
          '</button>' +
        '</div>' +
        '<button type="button" class="lm-settings-logout-btn lm-pressable" onclick="if(window.LM_Auth && typeof window.LM_Auth.logout===\'function\'){window.LM_Auth.logout();}else{window.LM_ProfileModal?.open?.();}">' +
          '<span data-lm-icon="log-out" data-size="18"></span>' +
          '<span>Log Out</span>' +
        '</button>';

      if (window.LM_IconSystem && typeof window.LM_IconSystem.hydrateAll === 'function') {
        try { window.LM_IconSystem.hydrateAll(container); } catch (_) {}
      }
    };
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = EnterpriseUI;
  }
})();
