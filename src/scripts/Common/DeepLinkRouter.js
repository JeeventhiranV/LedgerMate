/**
 * LedgerMate – DeepLinkRouter.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Canonical notification, shortcut & Android Intent deep-link router.
 * Supports:
 *   - Cold-start routes (?route=credit-cards&id=...&act=pay, #page-credit-cards)
 *   - Warm-start routes (onNewIntent from AndroidBridge / hashchange / SW msg)
 *   - Entity-level focus, highlighting & modal actions across modules
 * Exposes: window.LM_DeepLink
 * ─────────────────────────────────────────────────────────────────────────────
 */
(function () {
  'use strict';

  var _pendingRoute = null;
  var _appReady = false;

  var VALID_PAGES = new Set([
    'dashboard', 'transactions', 'analytics', 'modules', 'more', 'profile', 'settings', 'notifications',
    'about', 'budgets', 'reminders', 'protection-vault', 'life-simulator', 'fire-simulator',
    'debt-optimizer', 'sankey', 'financial-reports', 'general-ledger', 'bill-splitter',
    'receipt-vault', 'receipt-ocr', 'category-rules', 'notes', 'credentials', 'accounts',
    'emi-calculator', 'what-if', 'monthly-summary', 'cas-import', 'profit-loss', 'sync-health',
    'help-feedback', 'customize-dashboard', 'app-lock', 'admin', 'reconcile', 'statement-import',
    'card-simulator', 'card-history',
    'credit-cards', 'loans', 'wealth', 'wealth-goals', 'savings-goals',
    'emergency-fund', 'essentials', 'gold', 'stocks', 'investments',
    'vehicles', 'business', 'tax-planner', 'subscriptions', 'templates',
    'trips', 'media-compressor', 'fy-summary', 'month-comparison',
    'spending-heatmap', 'cash-flow-calendar', 'debt-payoff', 'views-browser'
  ]);

  function _normalizePageName(raw) {
    if (!raw) return '';
    var p = String(raw).trim().toLowerCase();
    if (p.startsWith('#')) p = p.slice(1);
    if (p.startsWith('page-')) p = p.slice(5);
    if (p === 'cards') return 'credit-cards';
    if (p === 'khata') return 'business';
    if (p === 'debt') return 'debt-payoff';
    return p;
  }

  function parseRouteInput(input) {
    if (!input) return null;
    if (typeof input === 'object' && input.page) {
      return {
        page: _normalizePageName(input.page),
        id: input.id || '',
        tab: input.tab || '',
        act: input.act || input.action || '',
        category: input.category || ''
      };
    }

    var str = String(input).trim();
    if (!str) return null;

    var routeObj = { page: '', id: '', tab: '', act: '', category: '' };
    try {
      var url = new URL(str, window.location.origin);
      var qp = url.searchParams;
      var qRoute = qp.get('route') || qp.get('page') || '';
      var qAction = qp.get('action') || '';
      routeObj.id = qp.get('id') || '';
      routeObj.tab = qp.get('tab') || '';
      routeObj.act = qp.get('act') || '';
      routeObj.category = qp.get('category') || '';

      if (qRoute) {
        routeObj.page = _normalizePageName(qRoute);
      } else if (url.hash) {
        var h = url.hash.replace(/^#/, '');
        var qIdx = h.indexOf('?');
        if (qIdx >= 0) {
          var hParams = new URLSearchParams(h.slice(qIdx + 1));
          if (!routeObj.id) routeObj.id = hParams.get('id') || '';
          if (!routeObj.tab) routeObj.tab = hParams.get('tab') || '';
          if (!routeObj.act) routeObj.act = hParams.get('act') || '';
          if (!routeObj.category) routeObj.category = hParams.get('category') || '';
          h = h.slice(0, qIdx);
        }
        routeObj.page = _normalizePageName(h);
      } else if (qAction) {
        routeObj.act = qAction;
        if (qAction === 'credit-cards' || qAction === 'modules') {
          routeObj.page = qAction;
        } else {
          routeObj.page = 'dashboard';
        }
      }
    } catch (e) {
      var hashPart = str.includes('#') ? str.split('#')[1] : str;
      routeObj.page = _normalizePageName(hashPart.split('?')[0]);
    }

    if (!routeObj.page && !routeObj.act) return null;
    if (!routeObj.page) routeObj.page = 'dashboard';
    return routeObj;
  }

  function _flashElement(selector) {
    if (!selector) return;
    setTimeout(function () {
      try {
        var el = document.querySelector(selector);
        if (!el) return;
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        var prevTransition = el.style.transition;
        var prevShadow = el.style.boxShadow;
        el.style.transition = 'box-shadow 0.35s ease, outline 0.35s ease';
        el.style.boxShadow = '0 0 0 3px rgba(0, 212, 180, 0.85), 0 12px 28px rgba(0, 212, 180, 0.25)';
        setTimeout(function () {
          el.style.boxShadow = prevShadow || '';
          el.style.transition = prevTransition || '';
        }, 2600);
      } catch (e) {}
    }, 280);
  }

  function executeRoute(routeObj) {
    if (!routeObj) return false;
    var page = _normalizePageName(routeObj.page);
    var act = routeObj.act || '';
    var id = routeObj.id || '';
    var tab = routeObj.tab || '';

    // Close any open drawers/panels before navigating
    if (typeof window.closeNotifPanel === 'function' && page !== 'notifications') {
      try { window.closeNotifPanel(); } catch (e) {}
    }

    // Special modal/screen routes
    if (page === 'budgets' || page === 'budget') {
      if (typeof document !== 'undefined' && document.getElementById('page-budgets') && typeof window.showPage === 'function') {
        window.showPage('budgets');
      } else if (typeof window.showBudgetsModal === 'function') {
        if (typeof window.showPage === 'function') window.showPage('budgets');
        window.showBudgetsModal();
      } else {
        document.getElementById('openBudgets')?.click();
      }
      return true;
    }

    if (page === 'reminders' || (page === 'notifications' && act === 'manage')) {
      if (typeof document !== 'undefined' && document.getElementById('page-reminders') && typeof window.showPage === 'function') {
        window.showPage('reminders');
      } else if (typeof window.showRemindersModal === 'function') {
        if (typeof window.showPage === 'function') window.showPage('reminders');
        window.showRemindersModal();
      }
      return true;
    }

    if (page === 'notifications') {
      if (typeof window.showPage === 'function') {
        window.showPage('notifications');
      } else if (typeof window.toggleNotifPanel === 'function') {
        window.toggleNotifPanel();
      } else if (typeof window.showRemindersModal === 'function') {
        window.showRemindersModal();
      }
      if (id) {
        setTimeout(function () {
          var escId = (typeof CSS !== 'undefined' && CSS.escape) ? CSS.escape(id) : String(id).replace(/"/g, '\\"');
          _flashElement('.nr-btn[data-id="' + escId + '"]');
        }, 180);
      }
      return true;
    }

    // Standard SPA pages
    var targetPage = VALID_PAGES.has(page) ? page : 'dashboard';
    if (typeof window.showPage === 'function') {
      window.showPage(targetPage);
    }

    // Entity / action sub-routing
    setTimeout(function () {
      try {
        if (targetPage === 'credit-cards') {
          if (id && act === 'pay' && window.LM_CreditCardsUI && typeof window.LM_CreditCardsUI.openPayModal === 'function') {
            window.LM_CreditCardsUI.openPayModal(id);
          } else if (id && act === 'stmt' && window.LM_CreditCardsUI && typeof window.LM_CreditCardsUI.openCloseStatementModal === 'function') {
            window.LM_CreditCardsUI.openCloseStatementModal(id);
          } else if (id) {
            var escCard = (typeof CSS !== 'undefined' && CSS.escape) ? CSS.escape(id) : String(id).replace(/"/g, '\\"');
            _flashElement('#ccFlipper_' + escCard + ', [data-card-id="' + escCard + '"]');
          }
        } else if (targetPage === 'vehicles' && id && window.LM_VehicleUI) {
          if (typeof window.LM_VehicleUI.setActiveVehicle === 'function') {
            window.LM_VehicleUI.setActiveVehicle(id);
          }
        } else if (targetPage === 'trips' && id && window.LM_TripUI && typeof window.LM_TripUI.openTrip === 'function') {
          window.LM_TripUI.openTrip(id);
        } else if (targetPage === 'loans' && tab === 'emi') {
          _flashElement('#emiLoansSection, #emiLoansList');
        } else if (targetPage === 'loans' && id) {
          var escLoan = (typeof CSS !== 'undefined' && CSS.escape) ? CSS.escape(id) : String(id).replace(/"/g, '\\"');
          _flashElement('[data-loan-id="' + escLoan + '"], #loanCard_' + escLoan);
        } else if (targetPage === 'subscriptions' && id) {
          var escSub = (typeof CSS !== 'undefined' && CSS.escape) ? CSS.escape(id) : String(id).replace(/"/g, '\\"');
          _flashElement('[data-sub-id="' + escSub + '"], #sub_' + escSub);
        } else if (targetPage === 'business' && tab && window.LM_BusinessUI && typeof window.LM_BusinessUI.switchTab === 'function') {
          window.LM_BusinessUI.switchTab(tab);
        } else if (act === 'quick-add' && typeof window.openAddTransactionModal === 'function') {
          window.openAddTransactionModal({ type: 'out' });
        } else if (act === 'scan-receipt') {
          if (typeof window.showPage === 'function' && document.getElementById('page-receipt-ocr')) window.showPage('receipt-ocr');
          else window.LM_ReceiptOCR?.openReceiptScannerModal?.();
        } else if (act === 'bill-split') {
          if (typeof window.showPage === 'function' && document.getElementById('page-bill-splitter')) window.showPage('bill-splitter');
          else window.LM_BillSplitter?.openBillSplitterModal?.();
        }
      } catch (e) {
        console.warn('[DeepLinkRouter] Sub-route execution warning:', e);
      }
    }, 220);

    return true;
  }

  function navigate(input) {
    var parsed = parseRouteInput(input);
    if (!parsed) return false;

    if (!_appReady || typeof window.showPage !== 'function') {
      _pendingRoute = parsed;
      return true;
    }

    _pendingRoute = null;
    return executeRoute(parsed);
  }

  function consumePending() {
    if (!_pendingRoute) return false;
    var r = _pendingRoute;
    _pendingRoute = null;
    _appReady = true;
    return executeRoute(r);
  }

  function hasPending() {
    return !!_pendingRoute;
  }

  // Capture initial URL route on script load (before _LM_restoreLastPage runs)
  try {
    var initHref = (typeof window !== 'undefined' && window.location) ? window.location.href : '';
    var initial = parseRouteInput(initHref);
    if (initial && (initial.page !== 'dashboard' || initial.act || initial.id || initHref.includes('#page-') || initHref.includes('route='))) {
      _pendingRoute = initial;
    }
  } catch (e) {}

  // Listen for hash changes and SW navigation messages while app is open
  if (typeof window !== 'undefined') {
    window.addEventListener('hashchange', function () {
      if (window.location.hash) {
        navigate(window.location.href);
      }
    });

    if (typeof navigator !== 'undefined' && navigator.serviceWorker && typeof navigator.serviceWorker.addEventListener === 'function') {
      navigator.serviceWorker.addEventListener('message', function (ev) {
        if (ev && ev.data && ev.data.type === 'LM_NOTIFICATION_NAVIGATE' && ev.data.url) {
          navigate(ev.data.url);
        }
      });
    }
  }

  if (typeof window !== 'undefined' && window.LM_Bus) {
    window.LM_Bus.on('lm:app:ready', function () {
      _appReady = true;
      if (_pendingRoute) {
        setTimeout(consumePending, 80);
      }
    });
  }

  window.LM_DeepLink = {
    navigate: navigate,
    parseRouteInput: parseRouteInput,
    consumePending: consumePending,
    hasPending: hasPending,
    markReady: function () { _appReady = true; }
  };
})();
