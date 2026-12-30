/**
 * LedgerMate – ModalController.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Accessible Modal Controller with WCAG 2.1 Focus Trap & Keyboard Navigation.
 * Encapsulates:
 *  • Standardized Modal Lifecycle (open, close, closeAll)
 *  • Focus Trapping & Restoration on Dismissal
 *  • Global Escape Key & Backdrop Click Handling
 *  • Modular Open/Close Hook Registry
 * ─────────────────────────────────────────────────────────────────────────────
 */
(function () {
  'use strict';

  const _hooks = Object.create(null);
  const _openStack = [];
  let _lastFocusedElement = null;

  const FOCUSABLE_SELECTOR = 'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

  const ModalController = {

    /* ── Hook Registration ── */
    registerHook(modalId, callbacks = {}) {
      _hooks[modalId] = callbacks;
    },

    /* ── Open Modal ── */
    open(id) {
      if (!id || typeof document === 'undefined') return;
      const el = document.getElementById(id);
      if (!el) {
        console.warn(`[LM_ModalController] Modal with id "${id}" not found`);
        return;
      }

      // Save previous focus
      if (document.activeElement && document.activeElement !== document.body) {
        _lastFocusedElement = document.activeElement;
      }

      // Add show class
      el.classList.add('show');
      el.classList.add('open');
      el.setAttribute('aria-hidden', 'false');

      // Track open stack
      const idx = _openStack.indexOf(id);
      if (idx !== -1) _openStack.splice(idx, 1);
      _openStack.push(id);

      // Focus first focusable element inside modal
      const focusables = el.querySelectorAll(FOCUSABLE_SELECTOR);
      if (focusables.length > 0) {
        try { focusables[0].focus(); } catch (e) {}
      }

      // Invoke registered open hook
      if (_hooks[id] && typeof _hooks[id].onOpen === 'function') {
        try { _hooks[id].onOpen(el); } catch (e) { console.error('[LM_ModalController]', e); }
      }

      // Fallback: Populate legacy built-in modal lists if functions exist
      try {
        if (id === 'budgetModal' && typeof window.renderBudgetModalList === 'function') {
          window.renderBudgetModalList();
        } else if (id === 'loanModal' && typeof window.renderLoanList === 'function') {
          window.renderLoanList();
        } else if (id === 'goalModal' && typeof window.renderGoalList === 'function') {
          window.renderGoalList();
        } else if (id === 'investModal' && typeof window.renderInvestList === 'function') {
          window.renderInvestList();
        }
      } catch (err) {
        console.error('[LM_ModalController] Legacy hook error:', err);
      }
    },

    /* ── Close Modal ── */
    close(id) {
      if (typeof document === 'undefined') return;

      if (!id) {
        this.closeAll();
        return;
      }

      const el = document.getElementById(id);
      if (el) {
        el.setAttribute('aria-hidden', 'true');
        clearTimeout(el._lmCloseTimer);
        const token = (el._lmCloseToken = (el._lmCloseToken || 0) + 1);
        const reducedMotion = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const canAnimateExit = !reducedMotion
          && typeof requestAnimationFrame === 'function'
          && el.classList.contains('modal-overlay')
          && (el.classList.contains('show') || el.classList.contains('open'));

        if (canAnimateExit) {
          el.classList.add('modal-closing');
          el._lmCloseTimer = setTimeout(() => {
            if (el._lmCloseToken !== token) return;
            el.classList.remove('show', 'open', 'modal-closing');
          }, 160);
        } else {
          el.classList.remove('show', 'open', 'modal-closing');
        }
      }

      // Remove from open stack
      const idx = _openStack.indexOf(id);
      if (idx !== -1) _openStack.splice(idx, 1);

      // Invoke registered close hook
      if (_hooks[id] && typeof _hooks[id].onClose === 'function') {
        try { _hooks[id].onClose(el); } catch (e) { console.error('[LM_ModalController]', e); }
      }

      // Restore previous focus if no other modal is open
      if (_openStack.length === 0 && _lastFocusedElement && typeof _lastFocusedElement.focus === 'function') {
        try { _lastFocusedElement.focus(); } catch (e) {}
        _lastFocusedElement = null;
      }
    },

    /* ── Close All Modals ── */
    closeAll() {
      if (typeof document === 'undefined') return;
      const openModals = document.querySelectorAll('.modal-overlay.show, .stock-modal-backdrop.open, [data-modal].show');
      openModals.forEach(m => {
        m.classList.remove('show', 'open');
        m.setAttribute('aria-hidden', 'true');
      });
      _openStack.length = 0;

      if (_lastFocusedElement && typeof _lastFocusedElement.focus === 'function') {
        try { _lastFocusedElement.focus(); } catch (e) {}
        _lastFocusedElement = null;
      }
    },

    /* ── Focus Trap & Keydown Handler ── */
    handleKeyDown(e) {
      if (_openStack.length === 0) return;
      const topModalId = _openStack[_openStack.length - 1];
      const modalEl = document.getElementById(topModalId);
      if (!modalEl) return;

      // Handle Escape Key
      if (e.key === 'Escape' || e.keyCode === 27) {
        e.preventDefault();
        ModalController.close(topModalId);
        return;
      }

      // Handle Tab Key for Focus Trap
      if (e.key === 'Tab' || e.keyCode === 9) {
        const focusables = Array.from(modalEl.querySelectorAll(FOCUSABLE_SELECTOR));
        if (focusables.length === 0) {
          e.preventDefault();
          return;
        }

        const first = focusables[0];
        const last = focusables[focusables.length - 1];

        if (e.shiftKey) {
          if (document.activeElement === first) {
            e.preventDefault();
            last.focus();
          }
        } else {
          if (document.activeElement === last) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    },

    /* ── Attach Backdrop Click Listeners ── */
    attachBackdropListeners() {
      if (typeof document === 'undefined') return;
      document.querySelectorAll('.modal-overlay, .stock-modal-backdrop').forEach(el => {
        el.addEventListener('click', e => {
          if (e.target === el) {
            const id = el.id || el.getAttribute('data-modal-id');
            if (id) ModalController.close(id);
            else el.classList.remove('show', 'open');
          }
        });
      });
    }
  };

  // Ensure opening a modal cancels any in-flight exit animation timer cleanly
  const _origModalOpen = ModalController.open;
  ModalController.open = function(id) {
    if (typeof document !== 'undefined' && id) {
      const el = document.getElementById(id);
      if (el) {
        clearTimeout(el._lmCloseTimer);
        el._lmCloseToken = (el._lmCloseToken || 0) + 1;
        el.classList.remove('modal-closing');
      }
    }
    try { if (typeof window !== 'undefined' && window.LM_Haptic?.selection) window.LM_Haptic.selection(); } catch (_) {}
    return _origModalOpen.call(this, id);
  };

  /* ── Native Bottom Sheet Swipe-Down-to-Dismiss Gestures (Mobile) ── */
  function setupNativeSheetGestures() {
    if (typeof document === 'undefined' || !document.addEventListener) return;
    let activeCard = null;
    let activeOverlay = null;
    let startY = 0;
    let deltaY = 0;
    let dragging = false;

    const CLOSE_DRAG_THRESHOLD = 88;
    const HEADER_SEL = '.modal-header, .loan-modal-header, .lm-dialog-card, .bnav-more-header, .bp-header';
    const CARD_SEL = '.modal, .modal-box, .loan-modal-box, .tp-modal-box, .lm-dialog-card';
    const OVERLAY_SEL = '.modal-overlay, .lm-dialog-overlay';

    document.addEventListener('touchstart', (e) => {
      if (!e.touches || e.touches.length !== 1) return;
      const target = e.target;
      const header = target && target.closest ? target.closest(HEADER_SEL) : null;
      if (!header) return;
      if (target.closest('button, a, input, select, textarea')) return;
      const card = header.closest(CARD_SEL);
      const overlay = header.closest(OVERLAY_SEL);
      if (!card || !overlay) return;
      const body = card.querySelector('.modal-body, .loan-modal-body, .tp-modal-scroll-body');
      if (body && body.scrollTop > 2) return;
      activeCard = card;
      activeOverlay = overlay;
      startY = e.touches[0].clientY;
      deltaY = 0;
      dragging = false;
    }, { passive: true });

    document.addEventListener('touchmove', (e) => {
      if (!activeCard || !e.touches || e.touches.length !== 1) return;
      const diff = e.touches[0].clientY - startY;
      if (diff > 6) {
        dragging = true;
        deltaY = Math.min(diff, 360);
        activeCard.style.transition = 'none';
        activeCard.style.transform = `translate3d(0, ${deltaY}px, 0)`;
      }
    }, { passive: true });

    const finishDrag = () => {
      if (!activeCard) return;
      const card = activeCard;
      const overlay = activeOverlay;
      activeCard = null;
      activeOverlay = null;
      if (!dragging) return;
      dragging = false;

      if (deltaY > CLOSE_DRAG_THRESHOLD) {
        card.style.transition = 'transform 0.18s cubic-bezier(0.4, 0, 1, 1)';
        card.style.transform = 'translate3d(0, 100%, 0)';
        try { if (typeof window !== 'undefined' && window.LM_Haptic?.light) window.LM_Haptic.light(); } catch (_) {}
        setTimeout(() => {
          card.style.transition = '';
          card.style.transform = '';
          if (overlay && overlay.id) {
            const closeBtn = overlay.querySelector('.modal-close, .loan-modal-close-btn, #lmDlgCancel, [aria-label="Close"]');
            if (closeBtn) closeBtn.click();
            else if (window.LM_ModalController) window.LM_ModalController.close(overlay.id);
            else overlay.classList.remove('show', 'open');
          } else if (overlay) {
            overlay.classList.remove('show', 'open');
          }
        }, 165);
      } else {
        card.style.transition = 'transform 0.22s cubic-bezier(0.16, 1, 0.3, 1)';
        card.style.transform = 'translate3d(0, 0, 0)';
        setTimeout(() => {
          card.style.transition = '';
          card.style.transform = '';
        }, 230);
      }
    };

    document.addEventListener('touchend', finishDrag, { passive: true });
    document.addEventListener('touchcancel', finishDrag, { passive: true });
  }

  // Attach global keyboard and backdrop listeners in browser
  if (typeof window !== 'undefined' && typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('keydown', e => ModalController.handleKeyDown(e));
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => {
        ModalController.attachBackdropListeners();
        setupNativeSheetGestures();
      });
    } else {
      ModalController.attachBackdropListeners();
      setupNativeSheetGestures();
    }
    window.LM_ModalController = ModalController;
  }

  // Node export
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ModalController;
  }
})();
