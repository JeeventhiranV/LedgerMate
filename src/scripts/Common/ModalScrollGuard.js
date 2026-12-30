/**
 * LedgerMate – ModalScrollGuard.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Universal scroll-chaining & pull-to-refresh guard for ALL modals, popups,
 * bottom sheets, drawers, and inner scrollable containers across Finance & Study Hub.
 *
 * Solves:
 *  - Android SwipeRefreshLayout intercepting upward scrolls inside modals,
 *    bottom sheets, drawers, and nested scroll lists when window.scrollY === 0.
 *  - Background page scrolling & pull-to-refresh bounce while overlays are open.
 * ─────────────────────────────────────────────────────────────────────────────
 */
(function (global) {
  'use strict';

  if (global.LM_ScrollGuard && global.LM_ScrollGuard.__initialized) return;

  var _lastOpen = null;
  var _manualLocks = 0;
  var _touchScrollActive = false;
  var _touchResetTimer = null;
  var _syncQueued = false;

  var OPEN_OVERLAY_SELECTORS = [
    '.bank-profile-overlay.open',
    '.lm-subsheet-overlay',
    '#lmMfaSetupModal',
    '#lmEditProfileModal',
    '#lmAcctSecModal',
    '#lmE2eeModal',
    '#lmDeleteAcctModal',
    '#appLockModal',
    '#lmConfirmDialog',
    '#lmAlertDialog',
    '.modal-overlay.show',
    '.modal-overlay.open',
    '.popup-overlay.show',
    '.popup-overlay.open',
    '.inv-modal-overlay.show',
    '.inv-modal-overlay.open',
    '.cd-modal-overlay.open',
    '.cd-modal-overlay.show',
    '#sidebar.open',
    '.hub-drawer.open',
    '.hub-drawer-overlay.open',
    '.study-admin-drawer.open',
    '.sad-mod-overlay',
    '.bnav-more-drawer.open',
    '#commandPaletteModal.open',
    '#commandPaletteModal.show',
    '.lm-dialog-overlay',
    '.loan-modal-overlay',
    '.atx-overlay.show',
    '.bp-overlay',
    '#helpFeedbackOverlay',
    '#syncHealthOverlay',
    '[data-lm-subsheet="1"]'
  ].join(', ');

  var INLINE_OVERLAY_SELECTORS = [
    '.modal-overlay',
    '.inv-modal-overlay',
    '.cd-modal-overlay',
    '.nsm-overlay',
    '.notes-backdrop',
    '[role="dialog"][aria-modal="true"]'
  ].join(', ');

  function _isVisibleEl(el) {
    if (!el || !el.isConnected) return false;
    try {
      var cs = global.getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return false;
      var rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    } catch (e) {
      return el.style && el.style.display !== 'none';
    }
  }

  function hasOpenOverlay() {
    if (_manualLocks > 0) return true;
    if (typeof document === 'undefined' || !document.body) return false;

    var bc = document.body.classList;
    if (bc.contains('bpm-modal-open') || bc.contains('sfv-modal-open') || bc.contains('sidebar-open') || bc.contains('modal-open')) {
      return true;
    }

    if (document.querySelector(OPEN_OVERLAY_SELECTORS)) {
      return true;
    }

    // Fallback check for inline display:flex / dynamic modals
    var candidates = document.querySelectorAll(INLINE_OVERLAY_SELECTORS);
    for (var i = 0; i < candidates.length; i++) {
      var el = candidates[i];
      if (el.getAttribute('aria-hidden') === 'true') continue;
      if (_isVisibleEl(el)) return true;
    }

    return false;
  }

  function sync() {
    if (typeof document === 'undefined' || !document.body) return false;
    var isOpen = hasOpenOverlay();
    if (isOpen === _lastOpen) return isOpen;
    _lastOpen = isOpen;

    try {
      document.body.classList.toggle('lm-modal-open', isOpen);
    } catch (e) {}

    try {
      if (global.AndroidBridge && typeof global.AndroidBridge.setPullRefreshLocked === 'function') {
        global.AndroidBridge.setPullRefreshLocked(isOpen);
      }
    } catch (e) {}

    return isOpen;
  }

  function _scheduleSync() {
    if (_syncQueued) return;
    _syncQueued = true;
    var run = function () {
      _syncQueued = false;
      sync();
    };
    if (typeof global.requestAnimationFrame === 'function') {
      global.requestAnimationFrame(run);
    } else {
      setTimeout(run, 16);
    }
  }

  function _isNestedScrollableTouch(target) {
    if (!target || target === document || target === document.documentElement || target === document.body) {
      return false;
    }
    if (hasOpenOverlay()) return true;

    try {
      var winY = global.scrollY || global.pageYOffset || document.documentElement.scrollTop || document.body.scrollTop || 0;
      if (winY > 2) return true;
      var pc = document.getElementById('pageContent');
      if (pc && pc.scrollTop > 2) return true;
    } catch (e) {}

    var el = target.nodeType === 1 ? target : target.parentElement;
    while (el && el !== document.body && el !== document.documentElement) {
      if (/^(INPUT|TEXTAREA|SELECT|OPTION)$/.test(el.tagName)) return true;

      if (el.scrollTop > 1 || el.scrollLeft > 1) return true;

      try {
        var cs = global.getComputedStyle(el);
        if (cs.position === 'fixed') return true;
        var canScrollY = (cs.overflowY === 'auto' || cs.overflowY === 'scroll') && (el.scrollHeight > el.clientHeight + 2);
        var canScrollX = (cs.overflowX === 'auto' || cs.overflowX === 'scroll') && (el.scrollWidth > el.clientWidth + 2);
        if (canScrollY || canScrollX) return true;
      } catch (e) {}

      el = el.parentElement;
    }
    return false;
  }

  function _setNativeTouchLock(locked) {
    if (_touchScrollActive === locked) return;
    _touchScrollActive = locked;
    try {
      if (global.AndroidBridge && typeof global.AndroidBridge.setTouchInScrollableContainer === 'function') {
        global.AndroidBridge.setTouchInScrollableContainer(locked);
      }
    } catch (e) {}
  }

  function _bindListeners() {
    if (typeof document === 'undefined' || !document.body) return;

    document.addEventListener('touchstart', function (e) {
      if (_touchResetTimer) {
        clearTimeout(_touchResetTimer);
        _touchResetTimer = null;
      }
      var inScrollable = _isNestedScrollableTouch(e.target);
      _setNativeTouchLock(inScrollable);
      _scheduleSync();
    }, { passive: true, capture: true });

    document.addEventListener('touchmove', function () {
      if (!_touchScrollActive && hasOpenOverlay()) {
        _setNativeTouchLock(true);
      }
    }, { passive: true, capture: true });

    var clearTouch = function () {
      if (_touchResetTimer) clearTimeout(_touchResetTimer);
      _touchResetTimer = setTimeout(function () {
        _setNativeTouchLock(hasOpenOverlay());
        _scheduleSync();
      }, 80);
    };
    document.addEventListener('touchend', clearTouch, { passive: true, capture: true });
    document.addEventListener('touchcancel', clearTouch, { passive: true, capture: true });

    if (typeof MutationObserver === 'function') {
      var obs = new MutationObserver(function (mutations) {
        for (var i = 0; i < mutations.length; i++) {
          var m = mutations[i];
          if (m.type === 'attributes' && m.target === document.body && m.attributeName === 'class') {
            var nextOpen = hasOpenOverlay();
            if (nextOpen !== _lastOpen) _scheduleSync();
          } else {
            _scheduleSync();
          }
          break;
        }
      });
      obs.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['class', 'style', 'aria-hidden']
      });
    }

    sync();
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', _bindListeners);
    } else {
      _bindListeners();
    }
  }

  global.LM_ScrollGuard = {
    __initialized: true,
    sync: sync,
    hasOpenOverlay: hasOpenOverlay,
    acquireLock: function () {
      _manualLocks++;
      sync();
    },
    releaseLock: function () {
      if (_manualLocks > 0) _manualLocks--;
      sync();
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
