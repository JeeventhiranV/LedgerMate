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
      if (typeof window.LM_Icons !== 'undefined' && typeof window.LM_Icons.hydrate === 'function') {
        try { window.LM_Icons.hydrate(sheet); } catch (_) {}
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
      openMoreActionsSheet('Wealth Portfolio Tools', 'NAV updates, breakdowns & balance privacy', [
        {
          emoji: '⚡',
          label: 'Refresh AMFI Mutual Fund NAVs',
          desc: 'Fetch latest NAV updates for your mutual fund holdings',
          onClick: function () { window.LM_AMFINavService?.refreshAllMutualFunds?.(); }
        },
        {
          emoji: '📊',
          label: 'Profit & Loss Breakdown',
          desc: 'Detailed realized & unrealized gains across assets',
          onClick: function () { window.showPage?.('profit-loss'); }
        },
        {
          emoji: '🏛️',
          label: 'CA Audit Pack & Financial Statements',
          desc: 'Balance Sheet, Income Statement & Schedules',
          onClick: function () { window.showPage?.('financial-reports'); }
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
      openMoreActionsSheet('Credit Card Tools', 'Simulate spend, audit bills & manage reminders', [
        {
          emoji: '⚡',
          label: 'Spend Impact Simulator',
          desc: 'Simulate utilization & credit score impact before buying',
          onClick: function () { window.showPage?.('card-simulator'); }
        },
        {
          emoji: '🧾',
          label: 'Card History & Audits',
          desc: 'Review full card bill, utilization & payment timeline',
          onClick: function () { window.showPage?.('card-history'); }
        },
        {
          emoji: '🔔',
          label: 'Due Date Reminders',
          desc: 'Manage credit card bill & payment alerts',
          onClick: function () { window.showPage?.('reminders'); }
        },
        {
          emoji: '👁',
          label: 'Toggle Balance Privacy',
          desc: 'Mask or reveal card dues & limits',
          onClick: function () { window.LM_togglePrivacyMode?.(); }
        }
      ]);
    };
    window.LM_openLoansMoreSheet = function () {
      openMoreActionsSheet('Loan & Debt Tools', 'Calculators, payoff planner & balance optimization', [
        {
          emoji: '🧭',
          label: 'Debt Optimizer Engine',
          desc: 'Compare Snowball vs Avalanche payoff savings',
          onClick: function () { window.showPage?.('debt-optimizer'); }
        },
        {
          emoji: '⚡',
          label: 'Debt Payoff Schedule',
          desc: 'Full amortization timeline & extra-payment plan',
          onClick: function () { window.showPage?.('debt-payoff'); }
        },
        {
          emoji: '🧮',
          label: 'EMI & Affordability Calculator',
          desc: 'Compute monthly EMI, total interest & stress ratio',
          onClick: function () { window.showPage?.('emi-calculator'); }
        },
        {
          emoji: '👁',
          label: 'Toggle Balance Privacy',
          desc: 'Hide or reveal loan balances on screen',
          onClick: function () { window.LM_togglePrivacyMode?.(); }
        }
      ]);
    };
    window.LM_openInvestmentsMoreSheet = function () {
      openMoreActionsSheet('Investment Tools', 'Performance reports, simulations & privacy', [
        {
          emoji: '📊',
          label: 'Profit & Loss Breakdown',
          desc: 'Realized vs unrealized returns across portfolios',
          onClick: function () { window.showPage?.('profit-loss'); }
        },
        {
          emoji: '📅',
          label: 'Monthly Performance Summary',
          desc: 'Month-by-month savings, cashflow & growth',
          onClick: function () { window.showPage?.('monthly-summary'); }
        },
        {
          emoji: '🔥',
          label: 'Monte Carlo FIRE Simulator',
          desc: 'Stress-test retirement & financial independence odds',
          onClick: function () { window.showPage?.('fire-simulator'); }
        },
        {
          emoji: '📥',
          label: 'Import Broker CAS / 26AS',
          desc: 'Sync Zerodha, Groww, CDSL/CAMS statements',
          onClick: function () { window.showPage?.('cas-import'); }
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
      openMoreActionsSheet('Business Hub Tools', 'Fees, ledgers, profiles & audit reports', [
        {
          emoji: '⚡',
          label: 'Log Charge / Fee / Tax',
          desc: 'Record payment gateway fees, GST or bank charges',
          onClick: function () { window.LM_BusinessUI?.openTxModal?.(null, 'charge'); }
        },
        {
          emoji: '⚖️',
          label: 'General Ledger & Trial Balance',
          desc: 'Audit double-entry accounts, debits & credits',
          onClick: function () { window.showPage?.('general-ledger'); }
        },
        {
          emoji: '📑',
          label: 'CA Audit Pack & P&L',
          desc: 'Balance Sheet, Income Statement & GST summary',
          onClick: function () { window.showPage?.('financial-reports'); }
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
          onClick: function () { window.showPage?.('cas-import'); }
        },
        {
          emoji: '📈',
          label: 'P&L & Realized Gains Breakdown',
          desc: 'Inspect portfolio profit, unrealized & realized returns',
          onClick: function () { window.showPage?.('profit-loss'); }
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
      openMoreActionsSheet('Ledger Tools', 'Import, reconcile, receipts & automation', [
        {
          emoji: '📄',
          label: 'Import Bank Statement',
          desc: 'Parse PDF, Word, Excel or CSV statements automatically',
          onClick: function () { window.showPage?.('statement-import'); }
        },
        {
          emoji: '⚖️',
          label: 'Reconcile Account Balance',
          desc: 'Compare Ledger balance against actual bank closing balance',
          onClick: function () { window.showPage?.('reconcile'); }
        },
        {
          emoji: '🧾',
          label: 'Receipts & OCR Scanner',
          desc: 'Scan bills with OCR or browse saved receipts',
          onClick: function () { window.showPage?.('receipt-vault'); }
        },
        {
          emoji: '🏷️',
          label: 'Auto-Categorization Rules',
          desc: 'Manage merchant keywords & automated category matching',
          onClick: function () { window.showPage?.('category-rules'); }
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
      if (typeof window.showPage === 'function') {
        window.showPage('more');
      }
    };

    /* ── Instant Synchronous Profile Context (+ Quiet Cloud Refresh) ─ */
    var _lmAvatarThemes = {
      indigo:  'linear-gradient(135deg, #6366f1 0%, #3b82f6 100%)',
      emerald: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
      ocean:   'linear-gradient(135deg, #0ea5e9 0%, #2563eb 100%)',
      amber:   'linear-gradient(135deg, #f59e0b 0%, #ea580c 100%)',
      rose:    'linear-gradient(135deg, #f43f5e 0%, #db2777 100%)',
      violet:  'linear-gradient(135deg, #8b5cf6 0%, #c026d3 100%)',
      teal:    'linear-gradient(135deg, #14b8a6 0%, #0284c7 100%)',
      slate:   'linear-gradient(135deg, #475569 0%, #1e293b 100%)'
    };
    var _lmCachedCloudProf = null;
    var _lmCloudProfFetching = false;

    function _lmBuildCtx(userOverride) {
      var user = userOverride || _lmCachedCloudProf || {};
      if (!user || (!user.displayName && !user.email && !user.username)) {
        try {
          user = window.LM_Auth?.getCurrentUser?.() || JSON.parse(localStorage.getItem('lm_session') || '{}') || {};
        } catch (_) { user = {}; }
      }
      var dispName = user.displayName || user.name || (typeof state !== 'undefined' && state.settings && state.settings.userName) || 'LedgerMate User';
      var email = user.email || user.username || (typeof state !== 'undefined' && state.settings && state.settings.email) || 'Local encrypted vault';
      var initials = String(dispName || 'L').trim().charAt(0).toUpperCase() || 'L';
      var avatarColor = _lmAvatarThemes[user.avatarColor] ? user.avatarColor : 'indigo';
      var avatarUrl = (typeof user.avatarUrl === 'string' && /^(https:\/\/|data:image\/)/.test(user.avatarUrl)) ? user.avatarUrl : '';
      var isAdmin = (user.role === 'admin') || !!(window.LM_Auth?.isAdmin?.());
      var isDark = (document.documentElement.getAttribute('data-theme') || 'light') === 'dark';
      var isPrivacy = document.body.classList.contains('privacy-mode') || localStorage.getItem('lm_privacy_mode') === 'true' || localStorage.getItem('lm_privacy_mode') === '1';
      var isOffline = (window.LM_CloudSync?.isOfflineMode?.()) || (localStorage.getItem('lm_sync_mode') === 'offline');
      var uid = (window.LM_Auth?.getCurrentUserId?.()) || user.userId || 'default';
      var isLockOn = (window.LM_Auth?.isAppLockEnabled?.(uid)) || (localStorage.getItem('lm_u_' + uid + '_app_lock_enabled') === 'true');
      var cs = window.LM_CloudSync;
      var e2eeOn = !!(cs?.isE2EEEnabled ? cs.isE2EEEnabled() : localStorage.getItem('lm_e2ee_enabled') === '1');
      var e2eeUnlocked = !!(cs?.isE2EEUnlocked && cs.isE2EEUnlocked());
      var verObj = (window.LM_AppUpdateService?.getVersionInfo?.() || window.AppUpdateService?.getVersionInfo?.() || { versionName: '2.64', versionCode: 'Android' });
      var verLabel = 'v' + (verObj.versionName || '2.64');
      function avatarMarkup(cls, styleExtra) {
        if (avatarUrl) {
          return '<div class="' + cls + '" style="' + (styleExtra || '') + 'background:transparent;"><img src="' + _esc(avatarUrl) + '" alt="Avatar" style="width:100%;height:100%;object-fit:cover;border-radius:inherit;"/></div>';
        }
        return '<div class="' + cls + '" style="' + (styleExtra || '') + 'background:' + _lmAvatarThemes[avatarColor] + ';color:#ffffff;">' + _esc(initials) + '</div>';
      }
      function notify(msg, tone) {
        if (typeof window.showToast === 'function') window.showToast(msg, tone || 'info');
        else toast(msg, tone || 'info');
      }
      return {
        avatarThemes: _lmAvatarThemes,
        user: user,
        dispName: dispName,
        email: email,
        initials: initials,
        avatarColor: avatarColor,
        avatarUrl: avatarUrl,
        isAdmin: isAdmin,
        isDark: isDark,
        isPrivacy: isPrivacy,
        isOffline: isOffline,
        uid: uid,
        isLockOn: isLockOn,
        cs: cs,
        e2eeOn: e2eeOn,
        e2eeUnlocked: e2eeUnlocked,
        verLabel: verLabel,
        avatarMarkup: avatarMarkup,
        notify: notify
      };
    }

    function _lmRefreshCloudProfBg(onUpdated) {
      if (_lmCloudProfFetching || !window.LM_Auth || typeof window.LM_Auth.getProfileDetails !== 'function') return;
      _lmCloudProfFetching = true;
      window.LM_Auth.getProfileDetails()
        .then(function (fresh) {
          _lmCloudProfFetching = false;
          if (!fresh || (!fresh.displayName && !fresh.email)) return;
          var prevSig = JSON.stringify(_lmCachedCloudProf || {});
          _lmCachedCloudProf = fresh;
          if (JSON.stringify(fresh) !== prevSig && typeof onUpdated === 'function') {
            try { onUpdated(fresh); } catch (_) {}
          }
        })
        .catch(function () { _lmCloudProfFetching = false; });
    }

    /* ── Expandable 5-Action Speed-Dial FAB (+) ─────────────────────── */
    var _fabOpen = false;
    function _setFabOpen(open) {
      var menu = document.getElementById('lmFabMenu');
      var scrim = document.getElementById('lmFabScrim');
      var btn = document.getElementById('fabAddTx');
      _fabOpen = !!open;
      if (document.body) {
        document.body.classList.toggle('lm-fab-open', _fabOpen);
      }
      if (menu) {
        menu.classList.toggle('open', _fabOpen);
        menu.setAttribute('aria-hidden', _fabOpen ? 'false' : 'true');
      }
      if (scrim) {
        scrim.classList.toggle('open', _fabOpen);
        scrim.setAttribute('aria-hidden', _fabOpen ? 'false' : 'true');
      }
      if (btn) {
        btn.classList.toggle('is-fab-open', _fabOpen);
        btn.setAttribute('aria-expanded', _fabOpen ? 'true' : 'false');
        btn.setAttribute('aria-label', _fabOpen ? 'Close Quick Create Menu' : 'Quick Create Menu');
      }
    }

    function _execFabAction(actionName) {
      _setFabOpen(false);
      if (actionName === 'transaction') {
        if (typeof window.openAddTransactionModal === 'function') window.openAddTransactionModal();
        return;
      }
      if (actionName === 'loan') {
        if (typeof window.openAddLoanModal === 'function' && typeof window.openAddLiabilityModal === 'function') {
          openMoreActionsSheet('Add Loan', 'Choose which loan record you want to create', [
            {
              emoji: '🤝',
              label: 'Friend / Personal Loan',
              desc: 'Money lent to or borrowed from friends & contacts',
              onClick: function () { window.openAddLoanModal?.(); }
            },
            {
              emoji: '🏦',
              label: 'Bank EMI / Car / Home Loan',
              desc: 'Track monthly EMI schedule, interest & prepayments',
              onClick: function () { window.openAddLiabilityModal?.(); }
            }
          ]);
        } else {
          window.openAddLoanModal?.();
        }
        return;
      }
      if (actionName === 'trip') {
        if (window.LM_TripUI && typeof window.LM_TripUI.openAddTripModal === 'function') {
          window.LM_TripUI.openAddTripModal();
        } else if (typeof window.showPage === 'function') {
          window.showPage('trips');
        }
        return;
      }
      if (actionName === 'investment') {
        if (window.LM_InvestmentsUI && typeof window.LM_InvestmentsUI.showAddEditModal === 'function') {
          window.LM_InvestmentsUI.showAddEditModal();
        } else if (typeof window.showPage === 'function') {
          window.showPage('investments');
        }
        return;
      }
      if (actionName === 'reminder') {
        if (typeof window.showRemindersModal === 'function') {
          window.showRemindersModal();
        } else if (typeof window.showPage === 'function') {
          window.showPage('reminders');
        }
      }
    }

    function _initFabSpeedDial() {
      var menu = document.getElementById('lmFabMenu');
      var scrim = document.getElementById('lmFabScrim');
      if (menu && !menu.dataset.lmBound) {
        menu.dataset.lmBound = '1';
        menu.querySelectorAll('.lm-fab-action[data-fab-action]').forEach(function (item) {
          item.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            _execFabAction(item.getAttribute('data-fab-action'));
          });
        });
        if (window.LM_Icons && typeof window.LM_Icons.hydrate === 'function') {
          try { window.LM_Icons.hydrate(menu); } catch (_) {}
        }
      }
      if (scrim && !scrim.dataset.lmBound) {
        scrim.dataset.lmBound = '1';
        scrim.addEventListener('click', function () { _setFabOpen(false); });
      }
      if (!document.documentElement.dataset.lmFabDelegated) {
        document.documentElement.dataset.lmFabDelegated = '1';
        document.addEventListener('click', function (e) {
          var clickedFab = e.target && e.target.closest ? e.target.closest('#fabAddTx') : null;
          if (clickedFab) {
            e.preventDefault();
            e.stopPropagation();
            _initFabSpeedDial();
            _setFabOpen(!_fabOpen);
            return;
          }
          if (_fabOpen) {
            var insideMenu = e.target && e.target.closest ? e.target.closest('#lmFabMenu') : null;
            if (!insideMenu) _setFabOpen(false);
          }
        });
      }
      if (document.body && !document.body.dataset.lmFabKeyBound) {
        document.body.dataset.lmFabKeyBound = '1';
        document.addEventListener('keydown', function (e) {
          if (e.key === 'Escape' && _fabOpen) {
            e.preventDefault();
            _setFabOpen(false);
          }
        });
      }
      if (!document.documentElement.dataset.lmBnavDelegated) {
        document.documentElement.dataset.lmBnavDelegated = '1';
        document.addEventListener('click', function (e) {
          var bnavBtn = e.target && e.target.closest ? e.target.closest('#bottomNav .bnav-item') : null;
          if (!bnavBtn) return;
          var page = bnavBtn.id ? bnavBtn.id.replace('bnav-', '') : '';
          if (!page) return;
          document.querySelectorAll('#bottomNav .bnav-item').forEach(function (b) { b.classList.remove('active'); });
          bnavBtn.classList.add('active');
          if (typeof window.showPage === 'function') {
            window.showPage(page);
          } else if (page === 'more' && typeof window.LM_renderMorePage === 'function') {
            window.LM_renderMorePage();
          }
          if (page === 'more') {
            var mh = document.getElementById('moreHubContent');
            if (mh && !mh.children.length && typeof window.LM_renderMorePage === 'function') {
              window.LM_renderMorePage();
            }
          }
        });
      }
    }

    window.LM_FabSpeedDial = {
      isDelegated: true,
      isOpen: function () { return _fabOpen; },
      open: function () { _initFabSpeedDial(); _setFabOpen(true); },
      close: function () { _setFabOpen(false); },
      toggle: function () { _initFabOpen(); _setFabOpen(!_fabOpen); },
      execute: _execFabAction,
      init: _initFabSpeedDial
    };
    window.LM_BnavDelegated = true;
    function _initFabOpen() { _initFabSpeedDial(); }

    function _ensureInitialSubpages() {
      _initFabSpeedDial();
      var moreEl = document.getElementById('page-more');
      var moreHost = document.getElementById('moreHubContent');
      if (moreEl && moreHost && moreEl.classList.contains('active-page') && !moreHost.children.length && typeof window.LM_renderMorePage === 'function') {
        window.LM_renderMorePage();
      }
    }
    _ensureInitialSubpages();
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', _ensureInitialSubpages);
    }

    /* ── Shared Native Tool-Page Mounter & Page Router ──────────────── */
    window.LM_mountToolPage = function (pageId, hostId, html, opts) {
      var host = typeof hostId === 'string' ? document.getElementById(hostId) : hostId;
      if (!host) return null;
      if (html !== undefined && html !== null) {
        host.innerHTML = html;
      }
      if (opts && opts.title && typeof window.LM_setMobileTopbarContext === 'function') {
        window.LM_setMobileTopbarContext({
          expectedPage: pageId,
          title: opts.title,
          sub: opts.sub || '',
          subpage: opts.subpage !== false
        });
      }
      if (window.LM_Icons && typeof window.LM_Icons.hydrate === 'function') {
        try { window.LM_Icons.hydrate(host); } catch (_) {}
      }
      if (!(opts && opts.skipNav) && typeof window.showPage === 'function' && window._currentActivePage !== pageId && window._lmRenderingPage !== pageId) {
        window._lmJustMountedPage = pageId;
        window.showPage(pageId);
      }
      return host;
    };

    window.LM_renderToolPageById = function (page) {
      if (!page) return;
      if (window._lmJustMountedPage === page) {
        window._lmJustMountedPage = null;
        return;
      }
      if (window._lmRenderingPage === page) return;
      window._lmRenderingPage = page;
      try {
        switch (page) {
          case 'refer': window.LM_ReferApp?.renderReferPage?.(); break;
          case 'about': window.LM_renderAboutPage?.(); break;
          case 'budgets': window.showBudgetsModal?.(); break;
          case 'reminders': window.showRemindersModal?.(); break;
          case 'protection-vault': window.LM_ProtectionVault?.openModal?.(window._lmProtTab || 'warranty'); break;
          case 'life-simulator': window.LM_LifeSimulator?.openModal?.(window._lmLifeTab || 'runway'); break;
          case 'fire-simulator': window.LM_MonteCarloFIRE?.open?.(); break;
          case 'debt-optimizer': window.LM_DebtOptimizer?.showModal?.(); break;
          case 'sankey': (window.LM_Sankey?.showModal ? window.LM_Sankey.showModal() : window.openSankeyModal?.()); break;
          case 'financial-reports': window.LM_FinancialReporting?.showReportingModal?.(); break;
          case 'general-ledger': window.LM_GeneralLedger?.showLedgerModal?.(); break;
          case 'bill-splitter': (window.LM_BillSplitter?.openBillSplitterModal ? window.LM_BillSplitter.openBillSplitterModal() : window.LM_BillSplitter?.open?.()); break;
          case 'receipt-vault': (window.LM_ReceiptVault?.openReceiptVaultModal ? window.LM_ReceiptVault.openReceiptVaultModal() : window.LM_ReceiptVault?.open?.()); break;
          case 'receipt-ocr': window.LM_ReceiptOCR?.openReceiptScannerModal?.(); break;
          case 'category-rules': window.LM_CategoryRules?.showRulesModal?.(); break;
          case 'notes': window.showNotesModal?.(); break;
          case 'credentials': (typeof window.showCredentialsVault === 'function' ? window.showCredentialsVault() : window.LM_ProfileModal?.openCredentials?.()); break;
          case 'accounts': (typeof window.renderDropdownManagerPage === 'function' ? window.renderDropdownManagerPage() : document.getElementById('openDropdownManagerBtn')?.click()); break;
          case 'emi-calculator': window.openEMIModal?.(); break;
          case 'what-if': window.openWhatIfModal?.(); break;
          case 'monthly-summary': (window.LM_MonthlySummary?.open ? window.LM_MonthlySummary.open() : window.openMonthlySummaryModal?.()); break;
          case 'cas-import': window.LM_BrokerCASImporter?.showImportModal?.(); break;
          case 'profit-loss': window.openProfitLossBreakdownModal?.(); break;
          case 'sync-health': window.LM_SyncHealth?.open?.(); break;
          case 'help-feedback': (window._lmHelpTab === 'feedback' ? window.LM_HelpModal?.openFeedback?.() : window.LM_HelpModal?.openFAQ?.()); window._lmHelpTab = null; break;
          case 'customize-dashboard': window.openDashboardCustomizer?.(); break;
          case 'app-lock': window.openAppLockSettingsModal?.(); break;
          case 'admin': window.LM_Admin?.show?.(window._lmAdminTab || 'approvals'); break;
          case 'reconcile': window.openBalanceReconcileModal?.(); break;
          case 'statement-import': window.LM_StatementParser?.openFilePicker?.(); break;
          case 'card-simulator': window.LM_CreditCardsUI?.showSpendSimulator?.(); break;
          case 'card-history': window.LM_CreditCardsUI?.showHistoryModal?.(); break;
        }
      } finally {
        window._lmRenderingPage = null;
      }
    };

    window.LM_buildAboutMarkup = function (verLabel, backHeaderHtml) {
      var curYear = new Date().getFullYear();
      var copyrightYear = curYear > 2025 ? ('2025–' + curYear) : '2025';
      var vLabel = verLabel || 'v2.64';
      var icoArrow = '<span class="lm-settings-chevron" data-lm-icon="chevron-right" data-size="16" style="color:var(--text-3);"></span>';
      return '<div class="lm-settings-wrap">' +
        (backHeaderHtml || '') +
        '<div class="lm-about-hero-card">' +
          '<div class="lm-about-emblem" data-lm-icon="brand" data-size="40"></div>' +
          '<div class="lm-about-title">LedgerMate</div>' +
          '<div class="lm-about-tagline">Track · Plan · Grow</div>' +
          '<div class="lm-about-badges">' +
            '<span class="lm-about-pill">' + _esc(vLabel) + ' Enterprise</span>' +
            '<span class="lm-about-pill">Android &amp; PWA</span>' +
            '<span class="lm-about-pill">Zero-Knowledge AES-256</span>' +
          '</div>' +
          '<p class="lm-about-desc">Your private, offline-first Personal Finance, Wealth Management, Loans, Trips &amp; Business Operating System.</p>' +
        '</div>' +

        '<div class="lm-settings-section-label">Security &amp; Platform Architecture</div>' +
        '<div class="lm-settings-group">' +
          '<div class="lm-settings-row" style="cursor:default;">' +
            '<span class="lm-settings-row-ico" style="background:#dcfce7;color:#15803d;" data-lm-icon="shield-check" data-size="18"></span>' +
            '<span class="lm-settings-row-body"><span class="lm-settings-row-txt">End-to-End Client Encryption</span><span class="lm-settings-row-sub">AES-256-GCM zero-knowledge vault keeps financial secrets on your device</span></span>' +
          '</div>' +
          '<div class="lm-settings-row" style="cursor:default;">' +
            '<span class="lm-settings-row-ico" style="background:#dbeafe;color:#0f5ce8;" data-lm-icon="cloud" data-size="18"></span>' +
            '<span class="lm-settings-row-body"><span class="lm-settings-row-txt">Offline-First Storage &amp; Sync</span><span class="lm-settings-row-sub">IndexedDB local ledger with encrypted cloud backup &amp; tombstone sync</span></span>' +
          '</div>' +
          '<div class="lm-settings-row" style="cursor:default;">' +
            '<span class="lm-settings-row-ico" style="background:#fef3c7;color:#b45309;" data-lm-icon="award" data-size="18"></span>' +
            '<span class="lm-settings-row-body"><span class="lm-settings-row-txt">Enterprise Financial Suite</span><span class="lm-settings-row-sub">Cashflow, Credit Cards, Investments, EMIs, GST Business &amp; Trip Splits</span></span>' +
          '</div>' +
          '<button type="button" class="lm-settings-row" onclick="if(window.LM_AppUpdateService){window.LM_AppUpdateService.checkForUpdates(true);}else{window.LM_ProfileModal?.checkUpdates?.();}">' +
            '<span class="lm-settings-row-ico" style="background:#e0e7ff;color:#4338ca;" data-lm-icon="refresh-cw" data-size="18"></span>' +
            '<span class="lm-settings-row-body"><span class="lm-settings-row-txt">Software Updates &amp; Diagnostics</span><span class="lm-settings-row-sub">Check for latest build (' + _esc(vLabel) + ')</span></span>' +
            '<span class="lm-settings-row-val">Check</span>' +
            icoArrow +
          '</button>' +
        '</div>' +

        '<div class="lm-settings-section-label">Support &amp; Learning</div>' +
        '<div class="lm-settings-group">' +
          '<button type="button" class="lm-settings-row" onclick="window._lmHelpTab=\'faq\';window.showPage?.(\'help-feedback\')">' +
            '<span class="lm-settings-row-ico" style="background:#ccfbf1;color:#0f766e;" data-lm-icon="help-circle" data-size="18"></span>' +
            '<span class="lm-settings-row-body"><span class="lm-settings-row-txt">Knowledge Base &amp; User Guides</span><span class="lm-settings-row-sub">Module walkthroughs &amp; shortcuts</span></span>' +
            icoArrow +
          '</button>' +
          '<button type="button" class="lm-settings-row" onclick="window._lmHelpTab=\'feedback\';window.showPage?.(\'help-feedback\')">' +
            '<span class="lm-settings-row-ico" style="background:#dcfce7;color:#15803d;" data-lm-icon="message-square" data-size="18"></span>' +
            '<span class="lm-settings-row-body"><span class="lm-settings-row-txt">Feedback &amp; Feature Requests</span><span class="lm-settings-row-sub">Share suggestions or report an issue</span></span>' +
            icoArrow +
          '</button>' +
          '<button type="button" class="lm-settings-row" onclick="window.open(\'./study/index.html\',\'_self\')">' +
            '<span class="lm-settings-row-ico" style="background:#f3e8ff;color:#7e22ce;" data-lm-icon="book" data-size="18"></span>' +
            '<span class="lm-settings-row-body"><span class="lm-settings-row-txt">LedgerMate Study Hub</span><span class="lm-settings-row-sub">538+ engineering &amp; interview prep modules</span></span>' +
            icoArrow +
          '</button>' +
        '</div>' +

        '<div class="lm-about-legal-card">' +
          '<div class="lm-about-copy">© ' + copyrightYear + ' LedgerMate. All Rights Reserved.</div>' +
          '<div class="lm-about-author">Designed &amp; Engineered by <strong>Jeeventhiran V</strong></div>' +
          '<div class="lm-about-legal-note">All ledger records, budgets, cards, investments, and encrypted notes remain under your sole ownership. Client-side encryption guarantees your secrets stay private.</div>' +
        '</div>' +
      '</div>';
    };

    window.LM_renderAboutPage = function () {
      var ctx = _lmBuildCtx();
      return window.LM_mountToolPage('about', 'aboutPageContent', window.LM_buildAboutMarkup(ctx.verLabel, ''), {
        title: 'About LedgerMate',
        sub: 'Enterprise Edition ' + ctx.verLabel,
        subpage: true
      });
    };

    /* ── Categorized Native Android "More" Hub Page (#page-more) ───── */
    var _moreActiveCat = 'all';
    window.LM_renderMorePage = function (preserveFilter) {
      var container = document.getElementById('moreHubContent');
      if (!container) return;
      var prevFilterInput = container.querySelector('#lmMoreFilterInput');
      var activeQuery = (preserveFilter && prevFilterInput) ? prevFilterInput.value : '';
      var ctx = _lmBuildCtx();
      var groups = [
        {
          id: 'banking',
          title: 'Banking, Cards & Debt',
          chip: 'Banking & Debt',
          items: [
            { id: 'credit-cards', title: 'Credit Cards', sub: 'Bills, limits & rewards', icon: 'credit-card', bg: '#e0e7ff', fg: '#4338ca', page: 'credit-cards' },
            { id: 'budgets', title: 'Budgets & Limits', sub: 'Monthly caps & alerts', icon: 'target', bg: '#fef3c7', fg: '#b45309', page: 'budgets' },
            { id: 'reminders', title: 'Bill Reminders', sub: 'Upcoming dues & alerts', icon: 'bell', bg: '#fee2e2', fg: '#e11d48', page: 'reminders' },
            { id: 'subscriptions', title: 'Subscriptions', sub: 'Recurring auto-debits', icon: 'repeat', bg: '#fce7f3', fg: '#be185d', page: 'subscriptions' },
            { id: 'templates', title: 'Tx Templates', sub: '1-tap preset stamps', icon: 'template', bg: '#ccfbf1', fg: '#0f766e', page: 'templates' },
            { id: 'accounts', title: 'Dropdown Manager', sub: 'Accounts, categories, contacts & defaults', icon: 'list', bg: '#dbeafe', fg: '#0f5ce8', page: 'accounts' },
            { id: 'warranty-refunds', title: 'Warranties & Refunds', sub: 'Return windows & claims', icon: 'file-spreadsheet', bg: '#f3e8ff', fg: '#7e22ce', action: 'warranty' },
            { id: 'debt-payoff', title: 'Debt Payoff Engine', sub: 'Snowball vs Avalanche', icon: 'zap', bg: '#fef3c7', fg: '#d97706', page: 'debt-payoff' },
            { id: 'debt-optimizer', title: 'Debt Optimizer', sub: 'Interest savings engine', icon: 'compass', bg: '#dcfce7', fg: '#15803d', page: 'debt-optimizer' },
            { id: 'emi-calc', title: 'EMI Calculator', sub: 'Monthly EMI & prepay math', icon: 'calculator', bg: '#dbeafe', fg: '#0f5ce8', page: 'emi-calculator' }
          ]
        },
        {
          id: 'wealth',
          title: 'Wealth, Goals & Protection',
          chip: 'Wealth',
          items: [
            { id: 'stocks', title: 'Stock Portfolio', sub: 'Holdings, P&L & sectors', icon: 'trending-up', bg: '#dbeafe', fg: '#1d4ed8', page: 'stocks' },
            { id: 'cas-import', title: 'Broker CAS / 26AS Import', sub: 'Zerodha, Groww, CDSL statements', icon: 'download', bg: '#e0f2fe', fg: '#0284c7', page: 'cas-import' },
            { id: 'profit-loss', title: 'Portfolio P&L Breakdown', sub: 'Realized & unrealized returns', icon: 'bar-chart', bg: '#dcfce7', fg: '#15803d', page: 'profit-loss' },
            { id: 'wealth', title: 'Net Worth', sub: 'Assets vs liabilities', icon: 'gem', bg: '#f3e8ff', fg: '#7e22ce', page: 'wealth' },
            { id: 'gold', title: 'Gold & Silver Rates', sub: 'Bullion rates & holdings', icon: 'coins', bg: '#fef3c7', fg: '#b45309', page: 'gold' },
            { id: 'savings-goals', title: 'Savings Goals', sub: 'Track target milestones', icon: 'trophy', bg: '#ccfbf1', fg: '#0f766e', page: 'savings-goals' },
            { id: 'wealth-goals', title: 'Financial Milestones', sub: 'Long-term wealth ladder', icon: 'award', bg: '#e0e7ff', fg: '#4338ca', page: 'wealth-goals' },
            { id: 'emergency-fund', title: 'Emergency Runway', sub: 'Liquid survival buffer', icon: 'shield-check', bg: '#dcfce7', fg: '#15803d', page: 'emergency-fund' },
            { id: 'essentials', title: 'Essentials Basket', sub: '50-30-20 spend audit', icon: 'pie-chart', bg: '#e0f2fe', fg: '#0284c7', page: 'essentials' },
            { id: 'protection-vault', title: 'Insurance & ICE Vault', sub: 'Coverage gaps & nominees', icon: 'shield', bg: '#fce7f3', fg: '#be185d', action: 'insurance' },
            { id: 'life-simulator', title: 'Runway Simulator', sub: '24-mo cashflow scenarios', icon: 'compass', bg: '#dbeafe', fg: '#0f5ce8', action: 'runway' }
          ]
        },
        {
          id: 'business',
          title: 'Business & Tax',
          chip: 'Business',
          items: [
            { id: 'business', title: 'Business Hub', sub: 'Revenue, P&L & ledger', icon: 'building', bg: '#fef3c7', fg: '#b45309', page: 'business' },
            { id: 'khata', title: 'Party Book (Khata)', sub: 'Customer dues & UPI alerts', icon: 'handshake', bg: '#dcfce7', fg: '#15803d', action: 'khata' },
            { id: 'invoicing', title: 'Invoices & Billing', sub: 'GST receipts & PDF bills', icon: 'receipt', bg: '#dbeafe', fg: '#0f5ce8', action: 'invoicing' },
            { id: 'tax-planner', title: 'Tax Planner (FY)', sub: '80C, STCG & tax regimes', icon: 'percent', bg: '#f3e8ff', fg: '#7e22ce', page: 'tax-planner' },
            { id: 'general-ledger', title: 'General Ledger & Trial', sub: 'Double-entry journals & TB', icon: 'book-open', bg: '#e0e7ff', fg: '#4338ca', page: 'general-ledger' }
          ]
        },
        {
          id: 'reports',
          title: 'Reports & Intelligence',
          chip: 'Reports',
          items: [
            { id: 'analytics', title: 'Reports & Charts', sub: 'Cashflow, trends & CSV', icon: 'analytics', bg: '#e0e7ff', fg: '#4338ca', page: 'analytics' },
            { id: 'monthly-summary', title: 'Monthly Report Card', sub: 'Month income, burn & score', icon: 'calendar', bg: '#ccfbf1', fg: '#0f766e', page: 'monthly-summary' },
            { id: 'financial-reports', title: 'CA Audit Pack', sub: 'Balance Sheet & P&L PDF', icon: 'scale', bg: '#fef3c7', fg: '#b45309', page: 'financial-reports' },
            { id: 'sankey', title: 'Cashflow Sankey', sub: 'Income-to-savings flow', icon: 'git-branch', bg: '#ccfbf1', fg: '#0f766e', page: 'sankey' },
            { id: 'spending-heatmap', title: 'Daily Spend Heatmap', sub: 'Year calendar intensity', icon: 'flame', bg: '#fee2e2', fg: '#e11d48', page: 'spending-heatmap' },
            { id: 'cash-flow-calendar', title: 'Cash Flow Calendar', sub: 'Paydays, bills & forecast', icon: 'calendar-clock', bg: '#dbeafe', fg: '#0f5ce8', page: 'cash-flow-calendar' },
            { id: 'fy-summary', title: 'FY Annual Summary', sub: 'Fiscal Q1–Q4 performance', icon: 'file-spreadsheet', bg: '#dcfce7', fg: '#15803d', page: 'fy-summary' },
            { id: 'month-comparison', title: 'Month vs Month', sub: 'Variance & spend delta', icon: 'scale', bg: '#f3e8ff', fg: '#7e22ce', page: 'month-comparison' },
            { id: 'what-if', title: 'What-If Simulator', sub: 'Income & purchase model', icon: 'sparkles', bg: '#e0e7ff', fg: '#4338ca', page: 'what-if' },
            { id: 'fire-sim', title: 'FIRE Simulator', sub: 'Monte Carlo retirement', icon: 'flame', bg: '#fef3c7', fg: '#d97706', page: 'fire-simulator' }
          ]
        },
        {
          id: 'lifestyle',
          title: 'Travel, Tools & Import',
          chip: 'Tools',
          items: [
            { id: 'trips', title: 'Trip Planner', sub: 'Group splits & settlement', icon: 'plane', bg: '#e0f2fe', fg: '#0284c7', page: 'trips' },
            { id: 'bill-splitter', title: 'Bill Splitter', sub: 'Group splits & UPI share', icon: 'users', bg: '#dbeafe', fg: '#0f5ce8', page: 'bill-splitter' },
            { id: 'vehicles', title: 'Vehicle Garage', sub: 'Fuel logs, service & RC', icon: 'bike', bg: '#dcfce7', fg: '#15803d', page: 'vehicles' },
            { id: 'notes', title: 'Quick Notes', sub: 'Encrypted scratchpad', icon: 'note', bg: '#fef3c7', fg: '#b45309', page: 'notes' },
            { id: 'media-compressor', title: 'Media Compressor', sub: 'Compress bills & photos', icon: 'minimize', bg: '#f3e8ff', fg: '#7e22ce', page: 'media-compressor' },
            { id: 'receipt-vault', title: 'Receipts Vault', sub: 'Browse stored bill photos', icon: 'scan', bg: '#ccfbf1', fg: '#0f766e', page: 'receipt-vault' },
            { id: 'receipt-ocr', title: 'Receipt OCR Scanner', sub: 'Extract amounts from bills', icon: 'camera', bg: '#e0e7ff', fg: '#4338ca', page: 'receipt-ocr' },
            { id: 'statement-parser', title: 'CSV / Bank Import', sub: 'Normalize bank statements', icon: 'upload', bg: '#e0f2fe', fg: '#0284c7', page: 'statement-import' },
            { id: 'category-rules', title: 'Auto-Tag Rules', sub: 'Smart merchant tagging', icon: 'tag', bg: '#fef3c7', fg: '#d97706', page: 'category-rules' },
            { id: 'widget', title: 'PWA Home Widget', sub: 'Minimal balance widget', icon: 'smartphone', bg: '#e0e7ff', fg: '#4338ca', action: 'widget' }
          ]
        }
      ];
      if (_moreActiveCat !== 'all' && _moreActiveCat !== 'pinned' && !groups.some(function (g) { return g.id === _moreActiveCat; })) {
        _moreActiveCat = 'all';
      }

      function _getPinnedSet() {
        try {
          var arr = window.LM_ModuleHubUI?.getPinned?.() || [];
          return new Set(Array.isArray(arr) ? arr : []);
        } catch (_) { return new Set(); }
      }

      function renderCards(filterQ) {
        var q = String(filterQ || '').trim().toLowerCase();
        var pinnedSet = _getPinnedSet();
        var displayGroups = groups;
        if (!q && _moreActiveCat === 'pinned') {
          var pinnedItems = [];
          groups.forEach(function (g) {
            g.items.forEach(function (it) { if (pinnedSet.has(it.id)) pinnedItems.push(it); });
          });
          displayGroups = [{ id: 'pinned', title: 'Pinned Favorites', items: pinnedItems }];
        } else if (!q && _moreActiveCat !== 'all') {
          displayGroups = groups.filter(function (g) { return g.id === _moreActiveCat; });
        }

        var html = '';
        if (!q && _moreActiveCat === 'all' && pinnedSet.size > 0) {
          var favs = [];
          groups.forEach(function (g) {
            g.items.forEach(function (it) { if (pinnedSet.has(it.id)) favs.push(it); });
          });
          if (favs.length) {
            displayGroups = [{ id: 'pinned', title: 'Pinned Favorites', items: favs }].concat(groups);
          }
        }

        html = displayGroups.map(function (grp) {
          var matched = grp.items.filter(function (it) {
            if (!q) return true;
            return (it.title + ' ' + it.sub + ' ' + it.id).toLowerCase().indexOf(q) !== -1;
          });
          if (!matched.length) return '';
          return '<div class="lm-settings-section-label">' + _esc(grp.title) + ' <span style="opacity:0.65;font-weight:700;">(' + matched.length + ')</span></div>' +
            '<div class="lm-more-grid">' +
              matched.map(function (it) {
                var isPin = pinnedSet.has(it.id);
                return '<div class="lm-more-card-item lm-pressable" role="button" tabindex="0" data-more-id="' + _esc(it.id) + '" data-more-page="' + _esc(it.page || '') + '" data-more-href="' + _esc(it.href || '') + '" data-more-act="' + _esc(it.action || '') + '">' +
                  '<span class="lm-more-item-ico" style="background:' + it.bg + ';color:' + it.fg + ';" data-lm-icon="' + _esc(it.icon) + '" data-size="18"></span>' +
                  '<span style="min-width:0;flex:1;">' +
                    '<div class="lm-more-item-title">' + _esc(it.title) + '</div>' +
                    '<div class="lm-more-item-sub">' + _esc(it.sub) + '</div>' +
                  '</span>' +
                  '<button type="button" class="lm-more-pin-btn' + (isPin ? ' is-pinned' : '') + '" data-pin-id="' + _esc(it.id) + '" aria-label="' + (isPin ? 'Unpin ' : 'Pin ') + _esc(it.title) + '" title="' + (isPin ? 'Unpin favorite' : 'Pin to favorites') + '">' + (isPin ? '★' : '☆') + '</button>' +
                '</div>';
              }).join('') +
            '</div>';
        }).join('');

        return html || '<div class="lm-settings-form-card" style="text-align:center;color:var(--text-3);">' + (_moreActiveCat === 'pinned' ? 'Tap ☆ on any module to pin it here.' : 'No matching modules found.') + '</div>';
      }

      var pinnedCount = _getPinnedSet().size;
      var filterChipsHtml =
        '<button type="button" class="lm-more-cat-chip' + (_moreActiveCat === 'all' ? ' active' : '') + '" data-cat="all">All</button>' +
        (pinnedCount > 0 ? '<button type="button" class="lm-more-cat-chip' + (_moreActiveCat === 'pinned' ? ' active' : '') + '" data-cat="pinned">★ Pinned (' + pinnedCount + ')</button>' : '') +
        groups.map(function (g) {
          return '<button type="button" class="lm-more-cat-chip' + (_moreActiveCat === g.id ? ' active' : '') + '" data-cat="' + _esc(g.id) + '">' + _esc(g.chip) + '</button>';
        }).join('');

      container.innerHTML =
        '<div class="lm-more-wrap">' +
          '<div class="lm-more-hero-card">' +
            ctx.avatarMarkup('lm-settings-avatar', 'width:48px;height:48px;font-size:19px;') +
            '<div style="flex:1;min-width:0;cursor:pointer;" onclick="window.showPage?.(\'profile\')">' +
              '<div style="font-size:15.5px;font-weight:800;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + _esc(ctx.dispName) + '</div>' +
              '<div style="font-size:12px;color:var(--text-3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + _esc(ctx.email) + ' · View Profile ›</div>' +
            '</div>' +
            '<button type="button" class="lm-settings-back-btn lm-pressable" onclick="window.showPage?.(\'settings\')" aria-label="Open App Settings" style="padding:8px 12px;">' +
              '<span data-lm-icon="settings" data-size="16"></span><span>Settings</span>' +
            '</button>' +
          '</div>' +

          '<div class="lm-more-search-box">' +
            '<span class="lm-more-search-ico" data-lm-icon="search" data-size="16"></span>' +
            '<input id="lmMoreFilterInput" type="search" class="lm-more-search-input" value="' + _esc(activeQuery) + '" placeholder="Find module, report, tax, vault or settings..." autocomplete="off"/>' +
          '</div>' +

          '<div class="lm-more-cat-rail" id="lmMoreCatRail" role="tablist" aria-label="Module Categories">' +
            filterChipsHtml +
          '</div>' +

          '<div id="lmMoreGroupsHost">' + renderCards(activeQuery) + '</div>' +
        '</div>';

      function bindCards() {
        var host = container.querySelector('#lmMoreGroupsHost');
        if (!host) return;
        host.querySelectorAll('.lm-more-pin-btn').forEach(function (pinBtn) {
          pinBtn.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            var pid = pinBtn.getAttribute('data-pin-id');
            if (pid && window.LM_ModuleHubUI?.togglePin) {
              window.LM_ModuleHubUI.togglePin(pid);
              window.LM_renderMorePage(true);
            }
          });
        });
        host.querySelectorAll('.lm-more-card-item').forEach(function (card) {
          var activate = function () {
            var p = card.getAttribute('data-more-page');
            var h = card.getAttribute('data-more-href');
            var a = card.getAttribute('data-more-act');
            if (p && typeof window.showPage === 'function') window.showPage(p);
            else if (h) window.location.href = h;
            else if (a === 'reminder') window.showPage?.('reminders');
            else if (a === 'accounts') window.showPage?.('accounts');
            else if (a === 'budgets') window.showPage?.('budgets');
            else if (a === 'vault') window.showPage?.('credentials');
            else if (a === 'warranty') { window._lmProtTab = 'warranty'; window.showPage ? window.showPage('protection-vault') : window.LM_ProtectionVault?.openModal?.('warranty'); }
            else if (a === 'insurance') { window._lmProtTab = 'insurance'; window.showPage ? window.showPage('protection-vault') : window.LM_ProtectionVault?.openModal?.('insurance'); }
            else if (a === 'runway') { window._lmLifeTab = 'runway'; window.showPage ? window.showPage('life-simulator') : window.LM_LifeSimulator?.openModal?.('runway'); }
            else if (a === 'debt-optimizer') window.showPage?.('debt-optimizer');
            else if (a === 'emi-calc') window.showPage?.('emi-calculator');
            else if (a === 'khata') { window.showPage?.('business'); setTimeout(function () { window.LM_BusinessUI?.setTab?.('ledger'); }, 80); }
            else if (a === 'invoicing') { window.showPage?.('business'); setTimeout(function () { window.LM_BusinessUI?.setTab?.('invoices'); }, 80); }
            else if (a === 'category-rules') window.showPage?.('category-rules');
            else if (a === 'financial-reports') window.showPage?.('financial-reports');
            else if (a === 'sankey') window.showPage?.('sankey');
            else if (a === 'what-if') window.showPage?.('what-if');
            else if (a === 'fire-sim') window.showPage?.('fire-simulator');
            else if (a === 'bill-splitter') window.showPage?.('bill-splitter');
            else if (a === 'notes') window.showPage?.('notes');
            else if (a === 'widget') window.openWidgetPage?.();
            else if (a === 'app-lock') window.showPage?.('app-lock');
            else if (a === 'receipt-vault') window.showPage?.('receipt-vault');
            else if (a === 'statement-parser') window.showPage?.('statement-import');
            else if (a === 'dashboard-customizer') window.showPage?.('customize-dashboard');
            else if (a === 'command-palette') window.LM_CommandPalette?.open?.();
            else if (a === 'admin-center') { window._lmAdminTab = 'approvals'; window.showPage ? window.showPage('admin') : window.LM_Admin?.show?.('approvals'); }
          };
          card.addEventListener('click', function (e) {
            if (e.target && e.target.closest && e.target.closest('.lm-more-pin-btn')) return;
            activate();
          });
          card.addEventListener('keydown', function (e) {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(); }
          });
        });
        if (window.LM_Icons && typeof window.LM_Icons.hydrate === 'function') {
          try { window.LM_Icons.hydrate(host); } catch (_) {}
        }
      }
      bindCards();

      container.querySelector('#lmMoreCatRail')?.querySelectorAll('.lm-more-cat-chip').forEach(function (chip) {
        chip.addEventListener('click', function () {
          _moreActiveCat = chip.getAttribute('data-cat') || 'all';
          container.querySelectorAll('#lmMoreCatRail .lm-more-cat-chip').forEach(function (c) {
            c.classList.toggle('active', c === chip);
          });
          var host = container.querySelector('#lmMoreGroupsHost');
          var inp = container.querySelector('#lmMoreFilterInput');
          if (host) {
            host.innerHTML = renderCards(inp ? inp.value : '');
            bindCards();
          }
        });
      });

      container.querySelector('#lmMoreFilterInput')?.addEventListener('input', function (e) {
        var host = container.querySelector('#lmMoreGroupsHost');
        if (!host) return;
        host.innerHTML = renderCards(e.target.value);
        bindCards();
      });
      if (window.LM_Icons && typeof window.LM_Icons.hydrate === 'function') {
        try { window.LM_Icons.hydrate(container); } catch (_) {}
      }
      _lmRefreshCloudProfBg(function () {
        if (window._currentActivePage === 'more' && (!container.querySelector('#lmMoreFilterInput') || !container.querySelector('#lmMoreFilterInput').value)) {
          window.LM_renderMorePage();
        }
      });
    };

    /* ── Dedicated Focused Profile Page (#page-profile) ─────────────── */
    window.LM_renderProfilePage = function (subView) {
      var container = document.getElementById('profilePageContent');
      if (!container) return;
      var view = subView || 'view';
      var _prevProfView = window._lmProfileView;
      window._lmProfileView = view;
      if (_prevProfView !== view) window.LM_resetScrollToTop?.();

      var subTitles = {
        'view': 'My Profile',
        'edit': 'Edit Profile & Photo',
        'security': 'Password & Devices'
      };
      if (typeof window.LM_setMobileTopbarContext === 'function' && window._currentActivePage === 'profile') {
        window.LM_setMobileTopbarContext({
          expectedPage: 'profile',
          title: subTitles[view] || 'My Profile',
          sub: '',
          subpage: true
        });
      }

      var ctx = _lmBuildCtx();
      _lmRefreshCloudProfBg(function () {
        if (window._currentActivePage === 'profile' && window._lmProfileView === 'view') {
          window.LM_renderProfilePage('view');
        }
      });
      var user = ctx.user;
      var icoArrow = '<span class="lm-settings-chevron" data-lm-icon="chevron-right" data-size="16" style="color:var(--text-3);"></span>';

      function profSubBar(title) {
        return '<div class="lm-settings-subbar">' +
          '<button type="button" class="lm-settings-back-btn lm-pressable" onclick="window.LM_renderProfilePage(\'view\')">‹ Profile</button>' +
          '<div class="lm-settings-sub-heading">' + _esc(title) + '</div>' +
        '</div>';
      }

      if (view === 'view') {
        var curCurr = user.preferredCurrency || (typeof state !== 'undefined' && state.settings && state.settings.currency) || 'INR';
        container.innerHTML =
          '<div class="lm-prof-wrap">' +
            '<div class="lm-prof-hero">' +
              '<button type="button" class="lm-prof-settings-ico-btn lm-pressable" id="lmProfTopSettingsBtn" onclick="window.showPage?.(\'settings\')" aria-label="App Settings" title="App Settings">' +
                '<span data-lm-icon="settings" data-size="18"></span>' +
              '</button>' +
              ctx.avatarMarkup('lm-settings-avatar', 'width:76px;height:76px;font-size:30px;border:3px solid rgba(255,255,255,0.28);') +
              '<div style="font-size:19px;font-weight:800;letter-spacing:-0.01em;">' + _esc(ctx.dispName) + '</div>' +
              '<div style="font-size:13px;color:rgba(255,255,255,0.82);">' + _esc(ctx.email) + '</div>' +
              '<div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;margin-top:4px;">' +
                '<span class="lm-settings-badge-pill" style="background:rgba(255,255,255,0.16);color:#ffffff;">' + (ctx.isAdmin ? 'ADMIN' : 'PERSONAL VAULT') + '</span>' +
                '<span class="lm-settings-badge-pill" style="background:rgba(255,255,255,0.16);color:#ffffff;">' + (ctx.isOffline ? 'Local Offline' : 'Cloud Connected') + '</span>' +
              '</div>' +
            '</div>' +

            '<div class="lm-prof-info-grid">' +
              '<div class="lm-prof-stat-card">' +
                '<div class="lm-prof-stat-lbl">Phone</div>' +
                '<div class="lm-prof-stat-val">' + _esc(user.phone || 'Not linked') + '</div>' +
              '</div>' +
              '<div class="lm-prof-stat-card">' +
                '<div class="lm-prof-stat-lbl">Primary Currency</div>' +
                '<div class="lm-prof-stat-val">' + _esc(curCurr) + '</div>' +
              '</div>' +
            '</div>' +

            (user.bio ? '<div class="lm-prof-stat-card"><div class="lm-prof-stat-lbl">Personal Note</div><div class="lm-prof-stat-val" style="font-weight:600;">' + _esc(user.bio) + '</div></div>' : '') +

            '<div class="lm-settings-section-label">Identity &amp; Account Credentials</div>' +
            '<div class="lm-settings-group">' +
              '<button type="button" class="lm-settings-row" onclick="window.LM_renderProfilePage(\'edit\')">' +
                '<span class="lm-settings-row-ico" style="background:#dbeafe;color:#0f5ce8;" data-lm-icon="user" data-size="18"></span>' +
                '<span class="lm-settings-row-body"><span class="lm-settings-row-txt">Edit Profile &amp; Photo</span><span class="lm-settings-row-sub">Display name, avatar, phone &amp; personal bio</span></span>' +
                icoArrow +
              '</button>' +
              '<button type="button" class="lm-settings-row" onclick="window.LM_renderProfilePage(\'security\')">' +
                '<span class="lm-settings-row-ico" style="background:#fef3c7;color:#b45309;" data-lm-icon="key" data-size="18"></span>' +
                '<span class="lm-settings-row-body"><span class="lm-settings-row-txt">Password, Email &amp; Signed-In Devices</span><span class="lm-settings-row-sub">Update credentials &amp; sign out other devices</span></span>' +
                icoArrow +
              '</button>' +
            '</div>' +

            '<button type="button" class="lm-settings-logout-btn lm-pressable" id="lmProfLogoutBtn">' +
              '<span data-lm-icon="log-out" data-size="18"></span>' +
              '<span>Log Out of LedgerMate</span>' +
            '</button>' +
          '</div>';

        container.querySelector('#lmProfLogoutBtn')?.addEventListener('click', async function () {
          var ok = window.LM_Dialog?.confirm ? await window.LM_Dialog.confirm('Sign out of LedgerMate on this device?', { title: 'Sign Out', confirmText: 'Sign Out' }) : true;
          if (!ok) return;
          if (window.LM_Auth?.logout) window.LM_Auth.logout();
          else window.LM_ProfileModal?.signOut?.();
        });
      }

      else if (view === 'edit') {
        var pendingAvatarUrl = ctx.avatarUrl;
        var selColor = ctx.avatarColor;
        var swatches = Object.keys(ctx.avatarThemes).map(function (k) {
          return '<button type="button" class="lm-settings-swatch' + (k === selColor ? ' active' : '') + '" data-av-col="' + k + '" style="width:30px;height:30px;border-radius:50%;border:' + (k === selColor ? '3px solid var(--lm-cobalt)' : '2px solid transparent') + ';background:' + ctx.avatarThemes[k] + ';cursor:pointer;" title="' + k + '"></button>';
        }).join('');

        container.innerHTML =
          '<div class="lm-prof-wrap">' +
            profSubBar('Edit Profile & Photo') +
            '<div class="lm-settings-form-card">' +
              '<div style="display:flex;align-items:center;gap:14px;margin-bottom:14px;">' +
                '<div id="lmProfAvPreview" class="lm-settings-avatar" style="width:62px;height:62px;font-size:24px;"></div>' +
                '<div style="flex:1;">' +
                  '<div style="font-size:13px;font-weight:700;color:var(--text);margin-bottom:8px;">Profile Photo &amp; Color</div>' +
                  '<div style="display:flex;flex-wrap:wrap;gap:8px;">' +
                    '<label style="padding:7px 12px;border-radius:999px;background:var(--lm-cobalt-soft);color:var(--lm-cobalt);font-size:12px;font-weight:700;cursor:pointer;">Upload Photo<input id="lmProfAvFile" type="file" accept="image/png,image/jpeg,image/webp" style="display:none;"/></label>' +
                    '<button type="button" id="lmProfAvClear" style="padding:7px 12px;border-radius:999px;border:1px solid var(--border);background:transparent;color:var(--text-2);font-size:12px;font-weight:600;cursor:pointer;' + (pendingAvatarUrl ? '' : 'display:none;') + '">Remove Photo</button>' +
                  '</div>' +
                '</div>' +
              '</div>' +
              '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px;" id="lmProfSwatchRow">' + swatches + '</div>' +
              '<form id="lmProfEditForm">' +
                '<div class="lm-settings-field"><label>Display Name *</label><input id="lmProfName" type="text" class="form-input" required maxlength="80" value="' + _esc(ctx.dispName) + '" placeholder="Your name"/></div>' +
                '<div class="lm-settings-field"><label>Phone Number (optional)</label><input id="lmProfPhone" type="tel" class="form-input" maxlength="24" value="' + _esc(user.phone || '') + '" placeholder="+91 98765 43210"/></div>' +
                '<div class="lm-settings-field"><label>Bio / Personal Note</label><textarea id="lmProfBio" rows="2" class="form-input" maxlength="240" placeholder="Savings goal or note...">' + _esc(user.bio || '') + '</textarea></div>' +
                '<div id="lmProfErr" style="display:none;margin-bottom:10px;padding:10px;border-radius:10px;background:rgba(244,63,94,0.12);color:#e11d48;font-size:12.5px;"></div>' +
                '<button type="submit" id="lmProfSaveBtn" class="lm-settings-save-btn lm-pressable">Save Profile Changes</button>' +
              '</form>' +
            '</div>' +
          '</div>';

        var prevEl = container.querySelector('#lmProfAvPreview');
        var clearAvBtn = container.querySelector('#lmProfAvClear');
        function drawPrev() {
          if (!prevEl) return;
          if (pendingAvatarUrl) {
            prevEl.innerHTML = '<img src="' + _esc(pendingAvatarUrl) + '" alt="Avatar" style="width:100%;height:100%;object-fit:cover;border-radius:inherit;"/>';
            prevEl.style.background = 'transparent';
          } else {
            prevEl.textContent = (container.querySelector('#lmProfName')?.value || ctx.dispName || 'U').trim().charAt(0).toUpperCase();
            prevEl.style.background = ctx.avatarThemes[selColor];
          }
          if (clearAvBtn) clearAvBtn.style.display = pendingAvatarUrl ? 'inline-block' : 'none';
        }
        drawPrev();

        container.querySelectorAll('#lmProfSwatchRow .lm-settings-swatch').forEach(function (sw) {
          sw.addEventListener('click', function () {
            selColor = sw.dataset.avCol;
            container.querySelectorAll('#lmProfSwatchRow .lm-settings-swatch').forEach(function (b) {
              b.style.border = b === sw ? '3px solid var(--lm-cobalt)' : '2px solid transparent';
            });
            drawPrev();
          });
        });
        container.querySelector('#lmProfAvFile')?.addEventListener('change', function (e) {
          var f = e.target.files && e.target.files[0];
          if (!f) return;
          var r = new FileReader();
          r.onload = function () {
            var img = new Image();
            img.onload = function () {
              var max = 160;
              var sc = Math.min(1, max / Math.max(img.width, img.height));
              var c = document.createElement('canvas');
              c.width = Math.max(1, Math.round(img.width * sc));
              c.height = Math.max(1, Math.round(img.height * sc));
              c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
              pendingAvatarUrl = c.toDataURL('image/webp', 0.85);
              drawPrev();
              ctx.notify('Photo ready! Tap Save Profile Changes.', 'info');
            };
            img.src = r.result;
          };
          r.readAsDataURL(f);
        });
        clearAvBtn?.addEventListener('click', function () {
          pendingAvatarUrl = '';
          drawPrev();
        });
        container.querySelector('#lmProfEditForm')?.addEventListener('submit', async function (e) {
          e.preventDefault();
          var errBox = container.querySelector('#lmProfErr');
          var saveBtn = container.querySelector('#lmProfSaveBtn');
          if (errBox) errBox.style.display = 'none';
          saveBtn.disabled = true; saveBtn.textContent = 'Saving…';
          try {
            var payload = {
              displayName: container.querySelector('#lmProfName').value.trim(),
              phone: container.querySelector('#lmProfPhone').value.trim(),
              bio: container.querySelector('#lmProfBio').value.trim(),
              avatarColor: selColor,
              avatarUrl: pendingAvatarUrl
            };
            if (window.LM_Auth?.updateProfile) {
              await window.LM_Auth.updateProfile(payload);
            } else {
              var sess = JSON.parse(localStorage.getItem('lm_session') || '{}');
              Object.assign(sess, payload);
              localStorage.setItem('lm_session', JSON.stringify(sess));
            }
            if (typeof window.setGreeting === 'function') window.setGreeting();
            if (typeof window.renderHeroCard === 'function') window.renderHeroCard();
            ctx.notify('Profile updated!', 'success');
            window.LM_renderProfilePage('view');
          } catch (err) {
            if (errBox) { errBox.textContent = err.message || 'Could not update profile.'; errBox.style.display = 'block'; }
            saveBtn.disabled = false; saveBtn.textContent = 'Save Profile Changes';
          }
        });
      }

      else if (view === 'security') {
        var hasEmail = user.hasEmailProvider !== false;
        container.innerHTML =
          '<div class="lm-prof-wrap">' +
            profSubBar('Password, Email & Devices') +
            '<div class="lm-settings-form-card">' +
              '<div style="font-size:14.5px;font-weight:800;margin-bottom:10px;">Change Account Password</div>' +
              '<form id="lmProfPwForm">' +
                (hasEmail ? '<div class="lm-settings-field"><label>Current Password</label><input id="lmProfCurrPw" type="password" class="form-input" required placeholder="Current password"/></div>' : '') +
                '<div class="lm-settings-field"><label>New Password (min 8 chars)</label><input id="lmProfNewPw" type="password" class="form-input" minlength="8" required placeholder="New strong password"/></div>' +
                '<div class="lm-settings-field"><label>Confirm New Password</label><input id="lmProfConfPw" type="password" class="form-input" minlength="8" required placeholder="Re-enter new password"/></div>' +
                '<div id="lmProfPwErr" style="display:none;margin-bottom:10px;padding:9px;border-radius:10px;background:rgba(244,63,94,0.12);color:#e11d48;font-size:12px;"></div>' +
                '<button type="submit" id="lmProfPwBtn" class="lm-settings-save-btn lm-pressable">Update Password</button>' +
              '</form>' +
            '</div>' +
            '<div class="lm-settings-form-card">' +
              '<div style="font-size:14.5px;font-weight:800;margin-bottom:4px;">Account Email</div>' +
              '<div style="font-size:12px;color:var(--text-3);margin-bottom:10px;">Current: <strong>' + _esc(ctx.email) + '</strong></div>' +
              '<form id="lmProfEmailForm">' +
                '<div class="lm-settings-field"><label>New Email Address</label><input id="lmProfNewEmail" type="email" class="form-input" required placeholder="name@example.com"/></div>' +
                '<div id="lmProfEmailMsg" style="display:none;margin-bottom:10px;font-size:12px;"></div>' +
                '<button type="submit" id="lmProfEmailBtn" class="lm-settings-save-btn lm-pressable">Send Verification Link</button>' +
              '</form>' +
            '</div>' +
            '<div class="lm-settings-form-card">' +
              '<div style="font-size:14.5px;font-weight:800;margin-bottom:6px;">Active Sessions</div>' +
              '<div style="font-size:12.5px;color:var(--text-3);margin-bottom:12px;">Revoke access on all other phones or browsers signed into your account.</div>' +
              '<button type="button" id="lmProfRevokeBtn" class="lm-settings-logout-btn" style="margin-top:0;">Sign Out All Other Devices</button>' +
            '</div>' +
          '</div>';

        container.querySelector('#lmProfPwForm')?.addEventListener('submit', async function (e) {
          e.preventDefault();
          var err = container.querySelector('#lmProfPwErr');
          var btn = container.querySelector('#lmProfPwBtn');
          err.style.display = 'none';
          var p1 = container.querySelector('#lmProfNewPw').value;
          var p2 = container.querySelector('#lmProfConfPw').value;
          if (p1 !== p2) { err.textContent = 'Passwords do not match.'; err.style.display = 'block'; return; }
          btn.disabled = true; btn.textContent = 'Updating…';
          try {
            if (window.LM_Auth?.changePassword) await window.LM_Auth.changePassword({ currentPassword: container.querySelector('#lmProfCurrPw')?.value || '', newPassword: p1 });
            else throw new Error('Cloud session required.');
            ctx.notify('Password updated successfully!', 'success');
            window.LM_renderProfilePage('view');
          } catch (ex) {
            err.textContent = ex.message || 'Password update failed.'; err.style.display = 'block';
            btn.disabled = false; btn.textContent = 'Update Password';
          }
        });
        container.querySelector('#lmProfEmailForm')?.addEventListener('submit', async function (e) {
          e.preventDefault();
          var msg = container.querySelector('#lmProfEmailMsg');
          var btn = container.querySelector('#lmProfEmailBtn');
          btn.disabled = true; btn.textContent = 'Sending…';
          try {
            var res = window.LM_Auth?.requestEmailChange ? await window.LM_Auth.requestEmailChange(container.querySelector('#lmProfNewEmail').value.trim()) : { message: 'Cloud session required.' };
            msg.textContent = res.message || 'Verification link sent.'; msg.style.cssText = 'display:block;color:#059669;margin-bottom:10px;font-size:12px;';
          } catch (ex) {
            msg.textContent = ex.message || 'Failed to update email.'; msg.style.cssText = 'display:block;color:#e11d48;margin-bottom:10px;font-size:12px;';
          } finally { btn.disabled = false; btn.textContent = 'Send Verification Link'; }
        });
        container.querySelector('#lmProfRevokeBtn')?.addEventListener('click', async function () {
          try {
            if (window.LM_Auth?.signOutOtherDevices) {
              await window.LM_Auth.signOutOtherDevices();
              ctx.notify('All other devices signed out.', 'success');
            } else ctx.notify('Cloud session required to manage remote devices.', 'warning');
          } catch (ex) { ctx.notify(ex.message || 'Failed to revoke devices.', 'error'); }
        });
      }

      if (window.LM_Icons && typeof window.LM_Icons.hydrate === 'function') {
        try { window.LM_Icons.hydrate(container); } catch (_) {}
      }
    };

    /* ── Dedicated App Configuration Settings Page (#page-settings) ── */
    window.LM_renderSettingsPage = function (subView) {
      var container = document.getElementById('settingsPageContent');
      if (!container) return;
      var view = subView || 'main';

      // Clean Separation Guard: redirect legacy profile subviews to focused #page-profile
      if (view === 'profile' || view === 'account-security') {
        if (typeof window.showPage === 'function') {
          window.showPage('profile');
          window.LM_renderProfilePage(view === 'account-security' ? 'security' : 'edit');
        }
        return;
      }

      var _prevSettingsView = window._lmSettingsView;
      window._lmSettingsView = view;
      if (_prevSettingsView !== view) window.LM_resetScrollToTop?.();

      var subTitles = {
        'main': 'Settings',
        'security': 'Security, PIN & E2EE',
        'notifications': 'Notifications & Alerts',
        'preferences': 'Preferences & Rules',
        'backup': 'Sync & Local Backup',
        'about': 'About LedgerMate',
        'danger': 'Reset & Delete Account'
      };
      if (typeof window.LM_setMobileTopbarContext === 'function' && window._currentActivePage === 'settings') {
        window.LM_setMobileTopbarContext({
          expectedPage: 'settings',
          title: subTitles[view] || 'Settings',
          sub: '',
          subpage: true
        });
      }

      var ctx = _lmBuildCtx();
      _lmRefreshCloudProfBg(function () {
        if (window._currentActivePage === 'settings' && window._lmSettingsView === 'main') {
          window.LM_renderSettingsPage('main');
        }
      });
      var user = ctx.user;
      var dispName = ctx.dispName;
      var email = ctx.email;
      var isAdmin = ctx.isAdmin;
      var isDark = ctx.isDark;
      var isOffline = ctx.isOffline;
      var isLockOn = ctx.isLockOn;
      var cs = ctx.cs;
      var e2eeOn = ctx.e2eeOn;
      var e2eeUnlocked = ctx.e2eeUnlocked;
      var verLabel = ctx.verLabel;
      var avatarMarkup = ctx.avatarMarkup;
      var notify = ctx.notify;
      var icoArrow = '<span class="lm-settings-chevron" data-lm-icon="chevron-right" data-size="16" style="color:var(--text-3);"></span>';

      function subBar(title) {
        return '<div class="lm-settings-subbar">' +
          '<button type="button" class="lm-settings-back-btn lm-pressable" onclick="window.LM_renderSettingsPage(\'main\')">‹ Settings</button>' +
          '<div class="lm-settings-sub-heading">' + _esc(title) + '</div>' +
        '</div>';
      }

      if (view === 'main') {
        var e2eeBadgeTxt = e2eeOn ? (e2eeUnlocked ? 'Unlocked' : 'Locked') : 'Off';
        var lockBadgeTxt = isLockOn ? 'Protected' : 'Off';
        container.innerHTML =
          '<div class="lm-settings-wrap">' +
            '<div class="lm-settings-profile-card" onclick="window.showPage?.(\'profile\')" role="button" tabindex="0">' +
              avatarMarkup('lm-settings-avatar', '') +
              '<div style="flex:1;min-width:0;">' +
                '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
                  '<span style="font-size:15.5px;font-weight:800;color:var(--text);">' + _esc(dispName) + '</span>' +
                  '<span class="lm-settings-badge-pill">PROFILE</span>' +
                '</div>' +
                '<div style="font-size:12px;color:var(--text-3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px;">' + _esc(email) + ' · Edit Profile &amp; Password</div>' +
              '</div>' +
              icoArrow +
            '</div>' +

            '<div class="lm-settings-matrix">' +
              '<button type="button" class="lm-settings-tile lm-pressable" id="lmSetTileSync">' +
                '<div class="lm-settings-tile-top"><span class="lm-settings-row-ico" style="width:30px;height:30px;border-radius:10px;background:#dbeafe;color:#0f5ce8;" data-lm-icon="' + (isOffline ? 'package' : 'cloud') + '" data-size="15"></span><span class="lm-settings-tile-val">' + (isOffline ? 'Offline' : 'Cloud') + '</span></div>' +
                '<div class="lm-settings-tile-lbl">Sync Mode · Tap switch</div>' +
              '</button>' +
              '<button type="button" class="lm-settings-tile lm-pressable" onclick="window.LM_renderSettingsPage(\'security\')">' +
                '<div class="lm-settings-tile-top"><span class="lm-settings-row-ico" style="width:30px;height:30px;border-radius:10px;background:' + (isLockOn ? '#dcfce7;color:#15803d;' : '#fef3c7;color:#b45309;') + '" data-lm-icon="' + (isLockOn ? 'shield-check' : 'lock') + '" data-size="15"></span><span class="lm-settings-tile-val">' + lockBadgeTxt + '</span></div>' +
                '<div class="lm-settings-tile-lbl">Vault Lock · Configure</div>' +
              '</button>' +
            '</div>' +

            '<div class="lm-settings-section-label">Appearance &amp; Notifications</div>' +
            '<div class="lm-settings-group">' +
              '<div class="lm-settings-row" role="button" tabindex="0" onclick="window.toggleTheme?.();setTimeout(function(){window.LM_renderSettingsPage(\'main\');},40);">' +
                '<span class="lm-settings-row-ico" style="background:#fef3c7;color:#d97706;" data-lm-icon="sun-moon" data-size="18"></span>' +
                '<span class="lm-settings-row-body"><span class="lm-settings-row-txt">Dark Mode</span><span class="lm-settings-row-sub">' + (isDark ? 'Dark palette active' : 'Crisp Royal Navy Light active') + '</span></span>' +
                '<span class="lm-settings-row-val" id="lmSettingsAppearanceVal">' + (isDark ? 'Dark' : 'Light') + '</span>' +
                '<div class="lm-m3-switch' + (isDark ? ' active' : '') + '" aria-hidden="true"></div>' +
              '</div>' +
              '<button type="button" class="lm-settings-row" onclick="window.LM_renderSettingsPage(\'notifications\')">' +
                '<span class="lm-settings-row-ico" style="background:#fee2e2;color:#e11d48;" data-lm-icon="bell" data-size="18"></span>' +
                '<span class="lm-settings-row-body"><span class="lm-settings-row-txt">Notifications &amp; Quiet Hours</span><span class="lm-settings-row-sub">Bill alerts, EMI reminders, lead time &amp; channels</span></span>' +
                icoArrow +
              '</button>' +
            '</div>' +

            '<div class="lm-settings-section-label">Security, Preferences &amp; Backups</div>' +
            '<div class="lm-settings-group">' +
              '<button type="button" class="lm-settings-row" onclick="window.LM_renderSettingsPage(\'security\')">' +
                '<span class="lm-settings-row-ico" style="background:#dbeafe;color:#0f5ce8;" data-lm-icon="shield-check" data-size="18"></span>' +
                '<span class="lm-settings-row-body"><span class="lm-settings-row-txt">PIN Lock, Biometrics &amp; Zero-Knowledge E2EE</span><span class="lm-settings-row-sub">App Lock: ' + lockBadgeTxt + ' · Cloud E2EE: ' + e2eeBadgeTxt + '</span></span>' +
                '<span class="lm-settings-row-val">' + _esc(e2eeOn ? 'E2EE ' + e2eeBadgeTxt : lockBadgeTxt) + '</span>' +
                icoArrow +
              '</button>' +
              '<button type="button" class="lm-settings-row" onclick="window.showPage?.(\'credentials\')">' +
                '<span class="lm-settings-row-ico" style="background:#ccfbf1;color:#0f766e;" data-lm-icon="lock" data-size="18"></span>' +
                '<span class="lm-settings-row-body"><span class="lm-settings-row-txt">Encrypted Credentials Vault</span><span class="lm-settings-row-sub">Manage saved bank, card &amp; login secrets</span></span>' +
                icoArrow +
              '</button>' +
              '<button type="button" class="lm-settings-row" onclick="window.LM_renderSettingsPage(\'preferences\')">' +
                '<span class="lm-settings-row-ico" style="background:#dcfce7;color:#15803d;" data-lm-icon="sliders" data-size="18"></span>' +
                '<span class="lm-settings-row-body"><span class="lm-settings-row-txt">Ledger Preferences, Currency &amp; Rules</span><span class="lm-settings-row-sub">Currency, FY month, thresholds, categories &amp; layout</span></span>' +
                icoArrow +
              '</button>' +
              '<button type="button" class="lm-settings-row" onclick="window.LM_renderSettingsPage(\'backup\')">' +
                '<span class="lm-settings-row-ico" style="background:#dcfce7;color:#15803d;" data-lm-icon="cloud" data-size="18"></span>' +
                '<span class="lm-settings-row-body"><span class="lm-settings-row-txt">Cloud Sync &amp; Local Auto-Backup</span><span class="lm-settings-row-sub">Manual cloud sync, backup folder, JSON/CSV export &amp; restore</span></span>' +
                '<span class="lm-settings-row-val">' + (isOffline ? 'Local' : 'Cloud') + '</span>' +
                icoArrow +
              '</button>' +
              '<button type="button" class="lm-settings-row" onclick="window.showPage?.(\'sync-health\')">' +
                '<span class="lm-settings-row-ico" style="background:#e0f2fe;color:#0284c7;" data-lm-icon="activity" data-size="18"></span>' +
                '<span class="lm-settings-row-body"><span class="lm-settings-row-txt">Sync Health &amp; Queue Diagnostics</span><span class="lm-settings-row-sub">Inspect IndexedDB outbox, pending items &amp; conflict state</span></span>' +
                icoArrow +
              '</button>' +
            '</div>' +

            '<div class="lm-settings-section-label">System &amp; Support</div>' +
            '<div class="lm-settings-group">' +
              (isAdmin ? (
              '<button type="button" class="lm-settings-row" onclick="window._lmAdminTab=\'approvals\';window.showPage?.(\'admin\')">' +
                '<span class="lm-settings-row-ico" style="background:#fef3c7;color:#b45309;" data-lm-icon="award" data-size="18"></span>' +
                '<span class="lm-settings-row-body"><span class="lm-settings-row-txt">Admin Command Center</span><span class="lm-settings-row-sub">User approvals, access control &amp; system overview</span></span>' +
                icoArrow +
              '</button>') : '') +
              '<button type="button" class="lm-settings-row" onclick="if(window.LM_AppUpdateService){window.LM_AppUpdateService.checkForUpdates(true);}else{window.LM_ProfileModal?.checkUpdates?.();}">' +
                '<span class="lm-settings-row-ico" style="background:#dbeafe;color:#0f5ce8;" data-lm-icon="refresh-cw" data-size="18"></span>' +
                '<span class="lm-settings-row-body"><span class="lm-settings-row-txt">App Version &amp; Updates</span><span class="lm-settings-row-sub">Current build ' + _esc(verLabel) + '</span></span>' +
                '<span class="lm-settings-row-val">Check</span>' +
                icoArrow +
              '</button>' +
              '<button type="button" class="lm-settings-row" onclick="window.showPage?.(\'refer\')">' +
                '<span class="lm-settings-row-ico" style="background:#dbeafe;color:#0f5ce8;" data-lm-icon="share" data-size="18"></span>' +
                '<span class="lm-settings-row-body"><span class="lm-settings-row-txt">Refer &amp; Share App</span><span class="lm-settings-row-sub">Short APK download link, WhatsApp invite &amp; referral tracker</span></span>' +
                '<span class="lm-settings-row-val">' + _esc(window.LM_ReferApp?.getCachedReferralCode?.() || 'Invite') + '</span>' +
                icoArrow +
              '</button>' +
              '<button type="button" class="lm-settings-row" onclick="window.showPage?.(\'about\')">' +
                '<span class="lm-settings-row-ico" style="background:#e0e7ff;color:#4338ca;" data-lm-icon="info" data-size="18"></span>' +
                '<span class="lm-settings-row-body"><span class="lm-settings-row-txt">About LedgerMate</span><span class="lm-settings-row-sub">Release ' + _esc(verLabel) + ', architecture, security &amp; copyright</span></span>' +
                icoArrow +
              '</button>' +
              '<button type="button" class="lm-settings-row" onclick="window._lmHelpTab=\'faq\';window.showPage?.(\'help-feedback\')">' +
                '<span class="lm-settings-row-ico" style="background:#ccfbf1;color:#0f766e;" data-lm-icon="help-circle" data-size="18"></span>' +
                '<span class="lm-settings-row-body"><span class="lm-settings-row-txt">Knowledge Base &amp; FAQ</span><span class="lm-settings-row-sub">Module guides &amp; troubleshooting</span></span>' +
                icoArrow +
              '</button>' +
              '<button type="button" class="lm-settings-row" onclick="window._lmHelpTab=\'feedback\';window.showPage?.(\'help-feedback\')">' +
                '<span class="lm-settings-row-ico" style="background:#dcfce7;color:#15803d;" data-lm-icon="message-square" data-size="18"></span>' +
                '<span class="lm-settings-row-body"><span class="lm-settings-row-txt">Feedback &amp; Reviews</span><span class="lm-settings-row-sub">Share suggestions or report issues</span></span>' +
                icoArrow +
              '</button>' +
              '<button type="button" class="lm-settings-row" onclick="window.LM_renderSettingsPage(\'danger\')">' +
                '<span class="lm-settings-row-ico" style="background:#fee2e2;color:#e11d48;" data-lm-icon="trash" data-size="18"></span>' +
                '<span class="lm-settings-row-body"><span class="lm-settings-row-txt" style="color:var(--rose);">Reset Data &amp; Account Deletion</span><span class="lm-settings-row-sub">Clear local data or permanently delete cloud account</span></span>' +
                icoArrow +
              '</button>' +
            '</div>' +
          '</div>';

        container.querySelector('#lmSetTileSync')?.addEventListener('click', function () {
          var next = isOffline ? 'cloud' : 'offline';
          if (window.LM_CloudSync?.setSyncMode) window.LM_CloudSync.setSyncMode(next);
          else localStorage.setItem('lm_sync_mode', next);
          notify(next === 'cloud' ? 'Switched to Cloud Sync' : 'Switched to Offline Local Vault', 'success');
          window.LM_renderSettingsPage('main');
        });
      }

      else if (view === 'security') {
        container.innerHTML =
          '<div class="lm-settings-wrap">' +
            subBar('Security, PIN & Zero-Knowledge E2EE') +
            '<div class="lm-settings-form-card">' +
              '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:8px;">' +
                '<div><div style="font-size:15px;font-weight:800;">App Lock (PIN &amp; Biometrics)</div><div style="font-size:12px;color:var(--text-3);">Status: ' + (isLockOn ? 'Protected' : 'Disabled') + '</div></div>' +
                '<button type="button" class="lm-settings-back-btn" onclick="window.showPage?.(\'app-lock\')">Configure PIN</button>' +
              '</div>' +
              '<div style="font-size:12px;color:var(--text-3);">Requires a local 4-6 digit PIN or fingerprint/biometric unlock when opening LedgerMate.</div>' +
            '</div>' +
            '<div class="lm-settings-form-card">' +
              '<div style="font-size:15px;font-weight:800;margin-bottom:4px;">Zero-Knowledge Cloud Encryption (E2EE)</div>' +
              '<div style="font-size:12px;color:var(--text-3);margin-bottom:12px;">Status: <strong>' + (e2eeOn ? (e2eeUnlocked ? 'Active & Unlocked' : 'Locked (Enter Passphrase)') : 'Disabled') + '</strong> · Encrypts your ledger with AES-256-GCM before upload.</div>' +
              '<form id="lmSetE2eeForm">' +
                ((!e2eeOn || !e2eeUnlocked) ? '<div class="lm-settings-field"><label>' + (e2eeOn ? 'Unlock Passphrase' : 'Create E2EE Passphrase (min 6 chars)') + '</label><input id="lmSetE2eePass" type="password" class="form-input" minlength="6" required placeholder="Enter passphrase"/></div><button type="submit" class="lm-settings-save-btn lm-pressable">' + (e2eeOn ? 'Unlock Cloud E2EE' : 'Enable Cloud E2EE') + '</button>' : '<div style="font-size:12.5px;color:#059669;font-weight:700;margin-bottom:10px;">Cloud payloads are end-to-end encrypted on this device.</div>') +
                (e2eeOn ? '<button type="button" id="lmSetE2eeDisable" class="lm-settings-logout-btn" style="margin-top:10px;">Disable Cloud E2EE</button>' : '') +
              '</form>' +
            '</div>' +
            '<div class="lm-settings-form-card">' +
              '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">' +
                '<div><div style="font-size:15px;font-weight:800;">Two-Factor Authentication (2FA)</div><div style="font-size:12px;color:var(--text-3);">Authenticator App (TOTP) for cloud account login</div></div>' +
                '<button type="button" class="lm-settings-back-btn" onclick="window.LM_ProfileModal?.openMfaModal?.()">Manage 2FA</button>' +
              '</div>' +
            '</div>' +
          '</div>';

        container.querySelector('#lmSetE2eeForm')?.addEventListener('submit', async function (e) {
          e.preventDefault();
          var pass = container.querySelector('#lmSetE2eePass')?.value || '';
          try {
            if (!cs) throw new Error('CloudSync not ready.');
            if (e2eeOn && !e2eeUnlocked) await cs.unlockE2EE(pass);
            else await cs.enableE2EE(pass);
            notify('Zero-Knowledge E2EE updated!', 'success');
            window.LM_renderSettingsPage('security');
          } catch (ex) { notify(ex.message || 'E2EE failed.', 'error'); }
        });
        container.querySelector('#lmSetE2eeDisable')?.addEventListener('click', async function () {
          var ok = window.LM_Dialog?.confirm ? await window.LM_Dialog.confirm('Disable Cloud E2EE?', { title: 'Disable E2EE', confirmText: 'Disable' }) : true;
          if (!ok) return;
          try { await cs?.disableE2EE?.(); notify('Cloud E2EE disabled.', 'info'); window.LM_renderSettingsPage('security'); } catch (ex) { notify(ex.message || 'Failed.', 'error'); }
        });
      }

      else if (view === 'notifications') {
        var np = window.LM_Notifications?.getNotifPrefs ? window.LM_Notifications.getNotifPrefs() : { quietStart: 22, quietEnd: 7, urgentBypassQuiet: true, defaultLeadMinutes: 15, categories: {} };
        var cats = np.categories || {};
        var catItems = [
          ['creditCard', 'Credit Card Bills & Statements'],
          ['loan', 'Loans & EMI Due Dates'],
          ['budget', 'Budget Limit Thresholds'],
          ['reminder', 'Custom Payment Reminders'],
          ['subscription', 'Recurring Subscriptions'],
          ['vehicle', 'Vehicle Service & Insurance'],
          ['business', 'Business Khata Dues']
        ];
        container.innerHTML =
          '<div class="lm-settings-wrap">' +
            subBar('Notifications & Quiet Hours') +
            '<div class="lm-settings-form-card">' +
              '<form id="lmSetNotifForm">' +
                '<div style="font-size:14px;font-weight:800;margin-bottom:10px;">Alert Categories</div>' +
                catItems.map(function (it) {
                  var chk = cats[it[0]] !== false;
                  return '<label style="display:flex;align-items:center;justify-content:space-between;padding:10px 0;border-bottom:1px solid var(--lm-m3-divider);cursor:pointer;">' +
                    '<span style="font-size:13.5px;font-weight:600;">' + _esc(it[1]) + '</span>' +
                    '<input type="checkbox" class="lmSetNotifCat" data-cat="' + it[0] + '"' + (chk ? ' checked' : '') + ' style="width:18px;height:18px;accent-color:var(--lm-cobalt);"/>' +
                  '</label>';
                }).join('') +
                '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:14px 0;">' +
                  '<div class="lm-settings-field" style="margin:0;"><label>Reminder Lead Time</label><select id="lmSetLeadMin" class="form-input">' +
                    '<option value="0"' + (Number(np.defaultLeadMinutes) === 0 ? ' selected' : '') + '>At exact due time</option>' +
                    '<option value="15"' + (Number(np.defaultLeadMinutes) === 15 ? ' selected' : '') + '>15 minutes before</option>' +
                    '<option value="60"' + (Number(np.defaultLeadMinutes) === 60 ? ' selected' : '') + '>1 hour before</option>' +
                    '<option value="1440"' + (Number(np.defaultLeadMinutes) === 1440 ? ' selected' : '') + '>1 day before</option>' +
                  '</select></div>' +
                  '<div class="lm-settings-field" style="margin:0;"><label>Quiet Hours</label><div style="padding:10px;border-radius:10px;background:var(--lm-m3-surface-high);font-size:12.5px;font-weight:700;">' + (np.quietStart || 22) + ':00 – ' + (np.quietEnd || 7) + ':00</div></div>' +
                '</div>' +
                '<label style="display:flex;align-items:center;gap:8px;margin-bottom:14px;cursor:pointer;"><input type="checkbox" id="lmSetUrgentBypass"' + (np.urgentBypassQuiet !== false ? ' checked' : '') + ' style="width:17px;height:17px;accent-color:var(--lm-cobalt);"/><span style="font-size:13px;">Allow urgent overdue bill alerts during quiet hours</span></label>' +
                '<button type="submit" class="lm-settings-save-btn lm-pressable">Save Notification Settings</button>' +
              '</form>' +
              '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:12px;">' +
                '<button type="button" class="lm-settings-back-btn" style="justify-content:center;" onclick="window.LM_Notifications?.triggerSelfTestNotification?.()">Send Test Alert</button>' +
                '<button type="button" class="lm-settings-back-btn" style="justify-content:center;" onclick="document.getElementById(\'notifBell\')?.click()">Open Alert Inbox</button>' +
              '</div>' +
            '</div>' +
          '</div>';

        container.querySelector('#lmSetNotifForm')?.addEventListener('submit', async function (e) {
          e.preventDefault();
          var nextCats = {};
          container.querySelectorAll('.lmSetNotifCat').forEach(function (el) { nextCats[el.dataset.cat] = !!el.checked; });
          await window.LM_Notifications?.saveNotifPrefs?.({
            categories: nextCats,
            defaultLeadMinutes: Number(container.querySelector('#lmSetLeadMin')?.value || 15),
            urgentBypassQuiet: !!container.querySelector('#lmSetUrgentBypass')?.checked
          });
          notify('Notification preferences saved!', 'success');
        });
      }

      else if (view === 'preferences') {
        var st = (typeof state !== 'undefined' && state.settings) || {};
        var lowThresh = st.lowBalanceThreshold || 0;
        var anomalyOn = st.anomalyAlertsEnabled !== false;
        var tOut = [30, 60, 120, 0].includes(Number(st.sessionTimeoutMins)) ? Number(st.sessionTimeoutMins) : 30;
        var curCurr = user.preferredCurrency || st.currency || 'INR';
        var curFy = Number(user.fyStartMonth || st.fyStartMonth || 4);
        container.innerHTML =
          '<div class="lm-settings-wrap">' +
            subBar('Preferences, Currency & Rules') +
            '<div class="lm-settings-form-card">' +
              '<form id="lmSetPrefForm">' +
                '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:14px;">' +
                  '<div class="lm-settings-field" style="margin:0;"><label>Primary Currency</label><select id="lmSetCurr" class="form-input">' +
                    ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD'].map(function (c) { return '<option value="' + c + '"' + (c === curCurr ? ' selected' : '') + '>' + c + '</option>'; }).join('') +
                  '</select></div>' +
                  '<div class="lm-settings-field" style="margin:0;"><label>FY Start Month</label><select id="lmSetFy" class="form-input">' +
                    '<option value="4"' + (curFy === 4 ? ' selected' : '') + '>April (India FY)</option>' +
                    '<option value="1"' + (curFy === 1 ? ' selected' : '') + '>January (Calendar)</option>' +
                    '<option value="7"' + (curFy === 7 ? ' selected' : '') + '>July</option>' +
                    '<option value="10"' + (curFy === 10 ? ' selected' : '') + '>October</option>' +
                  '</select></div>' +
                '</div>' +
                '<div class="lm-settings-field"><label>Low Balance Alert Threshold (₹)</label><input id="lmSetLowBal" type="number" min="0" step="100" class="form-input" value="' + _esc(lowThresh) + '"/></div>' +
                '<div class="lm-settings-field"><label>Session Timeout</label><select id="lmSetTimeout" class="form-input">' +
                  '<option value="30"' + (tOut === 30 ? ' selected' : '') + '>30 minutes (Default)</option>' +
                  '<option value="60"' + (tOut === 60 ? ' selected' : '') + '>1 hour</option>' +
                  '<option value="120"' + (tOut === 120 ? ' selected' : '') + '>2 hours</option>' +
                  '<option value="0"' + (tOut === 0 ? ' selected' : '') + '>Never</option>' +
                '</select></div>' +
                '<label style="display:flex;align-items:center;gap:8px;margin-bottom:14px;cursor:pointer;"><input type="checkbox" id="lmSetAnomaly"' + (anomalyOn ? ' checked' : '') + ' style="width:17px;height:17px;accent-color:var(--lm-cobalt);"/><span style="font-size:13px;">Warn when category spending spikes 80%+ above average</span></label>' +
                '<button type="submit" class="lm-settings-save-btn lm-pressable">Save Ledger Preferences</button>' +
              '</form>' +
            '</div>' +
            '<div class="lm-settings-section-label">Customization &amp; Automation Tools</div>' +
            '<div class="lm-settings-group">' +
              '<button type="button" class="lm-settings-row" onclick="window.showPage?.(\'customize-dashboard\')"><span class="lm-settings-row-ico" style="background:#dbeafe;color:#0f5ce8;" data-lm-icon="sliders" data-size="18"></span><span class="lm-settings-row-body"><span class="lm-settings-row-txt">Customize Dashboard Cards</span><span class="lm-settings-row-sub">Show, hide or reorder home summary sections</span></span>' + icoArrow + '</button>' +
              '<button type="button" class="lm-settings-row" onclick="window.showPage?.(\'category-rules\')"><span class="lm-settings-row-ico" style="background:#fef3c7;color:#d97706;" data-lm-icon="tag" data-size="18"></span><span class="lm-settings-row-body"><span class="lm-settings-row-txt">Auto-Categorization Rules</span><span class="lm-settings-row-sub">Manage merchant keywords &amp; category rules</span></span>' + icoArrow + '</button>' +
              '<button type="button" class="lm-settings-row" onclick="window.showPage?.(\'accounts\')"><span class="lm-settings-row-ico" style="background:#dbeafe;color:#0f5ce8;" data-lm-icon="list" data-size="18"></span><span class="lm-settings-row-body"><span class="lm-settings-row-txt">Dropdown Manager</span><span class="lm-settings-row-sub">Manage bank accounts, categories, loan contacts &amp; defaults</span></span>' + icoArrow + '</button>' +
            '</div>' +
          '</div>';

        container.querySelector('#lmSetPrefForm')?.addEventListener('submit', async function (e) {
          e.preventDefault();
          var low = parseFloat(container.querySelector('#lmSetLowBal')?.value || '0') || 0;
          var anom = !!container.querySelector('#lmSetAnomaly')?.checked;
          var mins = parseInt(container.querySelector('#lmSetTimeout')?.value || '30', 10);
          var prefCurr = container.querySelector('#lmSetCurr')?.value || 'INR';
          var fyMo = parseInt(container.querySelector('#lmSetFy')?.value || '4', 10);
          if (typeof state === 'object') {
            state.settings = Object.assign({}, state.settings || {}, { lowBalanceThreshold: low, anomalyAlertsEnabled: anom, sessionTimeoutMins: mins, currency: prefCurr, fyStartMonth: fyMo });
            if (typeof settings === 'object') Object.assign(settings, state.settings);
            if (typeof window.saveSettingsToStore === 'function') await window.saveSettingsToStore();
          }
          if (window.LM_Auth?.updateProfile) {
            try { await window.LM_Auth.updateProfile({ preferredCurrency: prefCurr, fyStartMonth: fyMo }); } catch (_) {}
          }
          notify('Ledger preferences saved!', 'success');
        });
      }

      else if (view === 'backup') {
        var autoLocal = !!(window.LM_LocalBackup?.isLocalBackupEnabled?.());
        var folderText = 'Checking…';
        container.innerHTML =
          '<div class="lm-settings-wrap">' +
            subBar('Cloud Sync & Data Backup') +
            '<div class="lm-settings-form-card">' +
              '<div style="font-size:15px;font-weight:800;margin-bottom:4px;">Cloud Synchronization</div>' +
              '<div style="font-size:12.5px;color:var(--text-3);margin-bottom:12px;">Mode: <strong>' + (isOffline ? 'Offline Local Vault' : 'Cloud Synced') + '</strong> · E2EE: <strong>' + (e2eeOn ? 'Enabled' : 'Standard TLS') + '</strong></div>' +
              '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">' +
                '<button type="button" id="lmSetCloudNow" class="lm-settings-save-btn lm-pressable">Sync Cloud Now</button>' +
                '<button type="button" id="lmSetSyncSwitch" class="lm-settings-back-btn" style="justify-content:center;">Switch to ' + (isOffline ? 'Cloud' : 'Offline') + '</button>' +
              '</div>' +
            '</div>' +
            '<div class="lm-settings-form-card">' +
              '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">' +
                '<div><div style="font-size:15px;font-weight:800;">Automated Local Device Backup</div><div style="font-size:12px;color:var(--text-3);">Folder: <span id="lmSetBackupFolderText">' + _esc(folderText) + '</span></div></div>' +
                '<input type="checkbox" id="lmSetAutoLocal"' + (autoLocal ? ' checked' : '') + ' style="width:19px;height:19px;accent-color:var(--lm-cobalt);"/>' +
              '</div>' +
              '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px;">' +
                '<button type="button" class="lm-settings-back-btn" style="justify-content:center;" onclick="window.LM_LocalBackup?.selectFolder?.()">Choose Folder</button>' +
                '<button type="button" class="lm-settings-back-btn" style="justify-content:center;" onclick="window.LM_LocalBackup?.performBackup?.({force:true,silent:false})">Backup Now</button>' +
              '</div>' +
            '</div>' +
            '<div class="lm-settings-group">' +
              '<button type="button" class="lm-settings-row" onclick="document.getElementById(\'btnFullExport\')?.click()"><span class="lm-settings-row-ico" style="background:#dcfce7;color:#15803d;" data-lm-icon="upload" data-size="18"></span><span class="lm-settings-row-body"><span class="lm-settings-row-txt">Export Complete JSON Vault</span><span class="lm-settings-row-sub">Download full encrypted-ready snapshot</span></span>' + icoArrow + '</button>' +
              '<button type="button" class="lm-settings-row" onclick="window.exportTransactionsCSV?.()"><span class="lm-settings-row-ico" style="background:#dbeafe;color:#0f5ce8;" data-lm-icon="file-spreadsheet" data-size="18"></span><span class="lm-settings-row-body"><span class="lm-settings-row-txt">Export Transactions CSV</span><span class="lm-settings-row-sub">Spreadsheet-compatible ledger export</span></span>' + icoArrow + '</button>' +
              '<button type="button" class="lm-settings-row" onclick="document.getElementById(\'btnImport\')?.click()"><span class="lm-settings-row-ico" style="background:#e0e7ff;color:#4338ca;" data-lm-icon="download" data-size="18"></span><span class="lm-settings-row-body"><span class="lm-settings-row-txt">Import / Restore Data</span><span class="lm-settings-row-sub">Restore JSON, GZIP or CSV bank statements</span></span>' + icoArrow + '</button>' +
            '</div>' +
          '</div>';

        container.querySelector('#lmSetCloudNow')?.addEventListener('click', async function () {
          var b = this; b.disabled = true; b.textContent = 'Syncing…';
          try {
            if (window.LM_CloudSync?.syncBidirectional) await window.LM_CloudSync.syncBidirectional({ forcePull: true });
            notify('Cloud sync completed!', 'success');
          } catch (ex) { notify('Sync failed.', 'error'); }
          finally { b.disabled = false; b.textContent = 'Sync Cloud Now'; }
        });
        container.querySelector('#lmSetSyncSwitch')?.addEventListener('click', function () {
          var next = isOffline ? 'cloud' : 'offline';
          window.LM_CloudSync?.setSyncMode?.(next);
          notify('Switched to ' + next + ' mode', 'info');
          window.LM_renderSettingsPage('backup');
        });
        container.querySelector('#lmSetAutoLocal')?.addEventListener('change', function () {
          window.LM_LocalBackup?.setLocalBackupEnabled?.(!!this.checked);
          notify(this.checked ? 'Auto local backup enabled' : 'Auto local backup disabled', 'info');
        });
        if (window.LM_LocalBackup?.getFolderInfo) {
          Promise.resolve(window.LM_LocalBackup.getFolderInfo()).then(function (fi) {
            var ft = container.querySelector('#lmSetBackupFolderText');
            if (ft) ft.textContent = (fi && fi.configured && fi.folderName) ? fi.folderName : 'Not configured';
          }).catch(function () {
            var ft = container.querySelector('#lmSetBackupFolderText');
            if (ft) ft.textContent = 'Not configured';
          });
        } else {
          var ft0 = container.querySelector('#lmSetBackupFolderText');
          if (ft0) ft0.textContent = 'Not configured';
        }
      }

      else if (view === 'about') {
        container.innerHTML = window.LM_buildAboutMarkup(verLabel, subBar('About LedgerMate'));
      }

      else if (view === 'danger') {
        container.innerHTML =
          '<div class="lm-settings-wrap">' +
            subBar('Reset Data & Delete Account') +
            '<div class="lm-settings-form-card">' +
              '<div style="font-size:15px;font-weight:800;margin-bottom:6px;">Clear Local Device Ledger Data</div>' +
              '<div style="font-size:12.5px;color:var(--text-3);margin-bottom:12px;">Wipes local IndexedDB records on this device. Export a JSON backup first.</div>' +
              '<button type="button" class="lm-settings-logout-btn" style="margin-top:0;" onclick="document.getElementById(\'clearData\')?.click()">Clear Local Ledger Data</button>' +
            '</div>' +
            '<div class="lm-settings-form-card" style="border-color:rgba(244,63,94,0.3);">' +
              '<div style="font-size:15px;font-weight:800;color:var(--rose);margin-bottom:6px;">Permanently Delete Account</div>' +
              '<div style="font-size:12.5px;color:var(--text-3);margin-bottom:12px;">Erases your cloud account, encrypted vault backups and local device state permanently.</div>' +
              '<form id="lmSetDelAcctForm">' +
                (user.hasEmailProvider !== false ? '<div class="lm-settings-field"><label>Confirm Current Password *</label><input id="lmSetDelPw" type="password" class="form-input" required placeholder="Current password"/></div>' : '') +
                '<div class="lm-settings-field"><label>Type <strong>DELETE</strong> to confirm *</label><input id="lmSetDelPhrase" type="text" class="form-input" required placeholder="DELETE"/></div>' +
                '<div id="lmSetDelErr" style="display:none;margin-bottom:10px;color:#e11d48;font-size:12px;"></div>' +
                '<button type="submit" id="lmSetDelBtn" class="lm-settings-save-btn" style="background:#e11d48;">Permanently Delete My Account</button>' +
              '</form>' +
            '</div>' +
          '</div>';

        container.querySelector('#lmSetDelAcctForm')?.addEventListener('submit', async function (e) {
          e.preventDefault();
          var err = container.querySelector('#lmSetDelErr');
          var btn = container.querySelector('#lmSetDelBtn');
          err.style.display = 'none';
          btn.disabled = true; btn.textContent = 'Deleting Account…';
          try {
            var phrase = container.querySelector('#lmSetDelPhrase').value.trim();
            var pw = container.querySelector('#lmSetDelPw')?.value || '';
            if (window.LM_Auth?.deleteMyAccount) await window.LM_Auth.deleteMyAccount({ confirmPhrase: phrase, currentPassword: pw });
            else throw new Error('Cloud session required.');
          } catch (ex) {
            err.textContent = ex.message || 'Account deletion failed.'; err.style.display = 'block';
            btn.disabled = false; btn.textContent = 'Permanently Delete My Account';
          }
        });
      }

      if (window.LM_Icons && typeof window.LM_Icons.hydrate === 'function') {
        try { window.LM_Icons.hydrate(container); } catch (_) {}
      }
    };
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = EnterpriseUI;
  }
})();
