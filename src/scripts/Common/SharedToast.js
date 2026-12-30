/**
 * LedgerMate Unified Toast System (SharedToast.js)
 * ─────────────────────────────────────────────────────────────
 * Cross-platform modern toast notification system for LedgerMate & Study Hub.
 * Exposes: window.showToast, window.LMToast
 * ─────────────────────────────────────────────────────────────
 */
(function () {
  'use strict';

  var ICONS = {
    success: '✅',
    ok:      '✅',
    error:   '❌',
    err:     '❌',
    warning: '⚠️',
    warn:    '⚠️',
    info:    'ℹ️',
    cloud:   '☁️'
  };

  function _injectStyles() {
    if (document.getElementById('lm-shared-toast-style')) return;
    var style = document.createElement('style');
    style.id = 'lm-shared-toast-style';
    style.textContent = `
      #lm-toast-container {
        position: fixed;
        top: calc(58px + env(safe-area-inset-top, 0px));
        right: 12px;
        left: auto;
        bottom: auto;
        transform: none;
        z-index: 999999;
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: 6px;
        pointer-events: none;
        max-width: 280px;
        width: auto;
      }
      @media (max-width: 480px) {
        #lm-toast-container {
          top: calc(56px + env(safe-area-inset-top, 0px));
          right: 10px;
          max-width: 260px;
        }
      }
      .lm-toast-item {
        background: rgba(18, 22, 34, 0.95);
        backdrop-filter: blur(16px);
        border: 1px solid rgba(255, 255, 255, 0.12);
        color: #f1f5f9;
        border-radius: 12px;
        padding: 8px 12px;
        font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
        font-size: 12px;
        font-weight: 500;
        line-height: 1.35;
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
        display: flex;
        align-items: center;
        gap: 8px;
        pointer-events: auto;
        opacity: 0;
        transform: translateX(30px) scale(0.96);
        transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1);
        min-width: 180px;
        max-width: 270px;
        width: auto;
        box-sizing: border-box;
      }
      .lm-toast-item.lm-toast-show {
        opacity: 1;
        transform: translateX(0) scale(1);
      }
      .lm-toast-item.lm-toast-hide {
        opacity: 0;
        transform: translateX(30px) scale(0.94);
      }
      .lm-toast-success { border-left: 4px solid #10b981; }
      .lm-toast-error   { border-left: 4px solid #f43f5e; }
      .lm-toast-warning { border-left: 4px solid #f59e0b; }
      .lm-toast-info    { border-left: 4px solid #3b82f6; }
      .lm-toast-cloud   { border-left: 4px solid #06b6d4; }
      .lm-toast-icon    { font-size: 16px; flex-shrink: 0; }
      .lm-toast-msg     { flex: 1; word-break: break-word; }
      .lm-toast-close   {
        background: transparent;
        border: none;
        color: #94a3b8;
        font-size: 16px;
        cursor: pointer;
        padding: 0 4px;
        line-height: 1;
        transition: color 0.15s;
      }
      .lm-toast-close:hover { color: #f1f5f9; }

      /* Light Theme Toast */
      [data-theme="light"] .lm-toast-item {
        background: rgba(255, 255, 255, 0.98);
        border-color: rgba(15, 23, 42, 0.12);
        color: #0f172a;
        box-shadow: 0 8px 28px rgba(15, 23, 42, 0.12);
      }
      [data-theme="light"] .lm-toast-close {
        color: #64748b;
      }
      [data-theme="light"] .lm-toast-close:hover {
        color: #0f172a;
      }

      /* Interactive Toast Action (Undo) */
      .lm-toast-action-btn {
        background: rgba(0, 240, 255, 0.16);
        color: #00f0ff;
        border: 1px solid rgba(0, 240, 255, 0.35);
        border-radius: 6px;
        padding: 3px 9px;
        font-family: inherit;
        font-size: 11px;
        font-weight: 700;
        cursor: pointer;
        white-space: nowrap;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        margin-left: 6px;
        transition: all 0.15s ease;
        flex-shrink: 0;
      }
      .lm-toast-action-btn:hover {
        background: rgba(0, 240, 255, 0.28);
        transform: scale(1.04);
      }
      [data-theme="light"] .lm-toast-action-btn {
        background: rgba(2, 132, 199, 0.12);
        color: #0284c7;
        border-color: rgba(2, 132, 199, 0.35);
      }
      [data-theme="light"] .lm-toast-action-btn:hover {
        background: rgba(2, 132, 199, 0.22);
      }
      .lm-toast-undo-progress {
        position: absolute;
        bottom: 0;
        left: 0;
        height: 2.5px;
        background: #00f0ff;
        width: 100%;
        border-radius: 0 0 12px 12px;
        transition: width linear;
      }
      [data-theme="light"] .lm-toast-undo-progress {
        background: #0284c7;
      }
    `;
    document.head.appendChild(style);
  }

  function _getContainer() {
    _injectStyles();
    var c = document.getElementById('lm-toast-container');
    if (!c) {
      c = document.createElement('div');
      c.id = 'lm-toast-container';
      c.setAttribute('role', 'status');
      c.setAttribute('aria-live', 'polite');
      document.body.appendChild(c);
    }
    return c;
  }

  function show(message, type, duration) {
    if (!message) return;
    type = (type || 'info').toLowerCase();
    duration = duration || (type === 'error' || type === 'err' ? 4500 : 3200);

    var container = _getContainer();
    var toast = document.createElement('div');
    var normalizedType = (type === 'ok' || type === 'success') ? 'success' :
                         (type === 'err' || type === 'error') ? 'error' :
                         (type === 'warn' || type === 'warning') ? 'warning' :
                         (type === 'cloud') ? 'cloud' : 'info';

    toast.className = 'lm-toast-item lm-toast-' + normalizedType;
    var icon = ICONS[type] || ICONS[normalizedType] || '💡';

    // Normalize message & strip leading emoji to prevent duplicate icons (e.g. ✅ ✅)
    var cleanMsg = String(message).trim();
    var leadingEmojiMatch = cleanMsg.match(/^([\u2300-\u23FF\u2600-\u27BF\uFE00-\uFE0F\uD83C-\uDBFF\uDC00-\uDFFF\u200D]+)\s*/);
    if (leadingEmojiMatch) {
      icon = leadingEmojiMatch[1];
      cleanMsg = cleanMsg.slice(leadingEmojiMatch[0].length);
    }

    var escMsg = function (s) {
      return String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    };
    toast.innerHTML = `
      <span class="lm-toast-icon">${icon}</span>
      <span class="lm-toast-msg">${escMsg(cleanMsg)}</span>
      <button class="lm-toast-close" aria-label="Dismiss">&times;</button>
    `;

    toast.querySelector('.lm-toast-close').onclick = function () {
      _dismiss(toast);
    };

    container.appendChild(toast);
    requestAnimationFrame(function () {
      toast.classList.add('lm-toast-show');
    });

    var timer = setTimeout(function () {
      _dismiss(toast);
    }, duration);

    toast.addEventListener('mouseenter', function () { clearTimeout(timer); });
    toast.addEventListener('mouseleave', function () {
      timer = setTimeout(function () { _dismiss(toast); }, 1500);
    });
  }

  function showWithAction(message, actionLabel, actionCallback, duration) {
    if (!message) return;
    duration = duration || 6000;
    actionLabel = actionLabel || '↩️ Undo';

    var container = _getContainer();
    var toast = document.createElement('div');
    toast.className = 'lm-toast-item lm-toast-info';
    toast.style.position = 'relative';
    toast.style.overflow = 'hidden';

    var cleanMsg = String(message).trim();
    var icon = '🗑️';
    var leadingEmojiMatch = cleanMsg.match(/^([\u2300-\u23FF\u2600-\u27BF\uFE00-\uFE0F\uD83C-\uDBFF\uDC00-\uDFFF\u200D]+)\s*/);
    if (leadingEmojiMatch) {
      icon = leadingEmojiMatch[1];
      cleanMsg = cleanMsg.slice(leadingEmojiMatch[0].length);
    }

    var escMsg = function (s) {
      return String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    };
    toast.innerHTML = `
      <span class="lm-toast-icon">${icon}</span>
      <span class="lm-toast-msg">${escMsg(cleanMsg)}</span>
      <button class="lm-toast-action-btn" type="button">${escMsg(actionLabel)}</button>
      <button class="lm-toast-close" aria-label="Dismiss">&times;</button>
      <div class="lm-toast-undo-progress" style="width: 100%;"></div>
    `;

    var actionBtn = toast.querySelector('.lm-toast-action-btn');
    var closeBtn = toast.querySelector('.lm-toast-close');
    var progressBar = toast.querySelector('.lm-toast-undo-progress');

    var executed = false;
    actionBtn.onclick = function (e) {
      e.stopPropagation();
      if (executed) return;
      executed = true;
      _dismiss(toast);
      try {
        if (typeof actionCallback === 'function') actionCallback();
      } catch (err) {
        console.error('[LMToast] Undo callback failed:', err);
      }
    };

    closeBtn.onclick = function () {
      _dismiss(toast);
    };

    container.appendChild(toast);
    requestAnimationFrame(function () {
      toast.classList.add('lm-toast-show');
      if (progressBar) {
        progressBar.style.transitionDuration = duration + 'ms';
        progressBar.style.width = '0%';
      }
    });

    var timer = setTimeout(function () {
      _dismiss(toast);
    }, duration);

    toast.addEventListener('mouseenter', function () {
      clearTimeout(timer);
      if (progressBar) progressBar.style.transitionPlayState = 'paused';
    });
    toast.addEventListener('mouseleave', function () {
      timer = setTimeout(function () { _dismiss(toast); }, 2000);
    });
  }

  function _dismiss(toast) {
    if (!toast || !toast.parentElement) return;
    toast.classList.remove('lm-toast-show');
    toast.classList.add('lm-toast-hide');
    setTimeout(function () {
      if (toast.parentElement) toast.parentElement.removeChild(toast);
    }, 250);
  }

  // Global exports for backward compatibility
  window.showToast = function (msg, type, ms) { show(msg, type, ms); };
  window.showUndoToast = function (msg, onUndo, ms) { showWithAction(msg, '↩️ Undo', onUndo, ms || 6000); };
  window.LMToast = {
    show: show,
    showWithAction: showWithAction,
    undo: function (msg, onUndo, ms) { showWithAction(msg, '↩️ Undo', onUndo, ms || 6000); },
    ok:   function (m, ms) { show(m, 'success', ms); },
    err:  function (m, ms) { show(m, 'error', ms); },
    warn: function (m, ms) { show(m, 'warning', ms); },
    info: function (m, ms) { show(m, 'info', ms); }
  };

  /* ── Branded Non-Blocking Confirm & Alert Dialogs (LM_Dialog) ── */
  function _escDialog(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function _openDialog(opts) {
    return new Promise(function (resolve) {
      var fallbackDefault = opts.isPrompt ? null : (opts.isConfirm ? true : undefined);
      if (typeof document === 'undefined') { resolve(fallbackDefault); return; }
      var prevFocus = document.activeElement;
      var old = document.getElementById('lmDialogOverlay');
      if (old) old.remove();

      var ov = document.createElement('div');
      ov.id = 'lmDialogOverlay';
      ov.className = 'lm-dialog-overlay';
      ov.setAttribute('role', 'dialog');
      ov.setAttribute('aria-modal', 'true');
      ov.style.cssText = 'position:fixed;inset:0;background:rgba(4,7,18,0.72);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);z-index:1000000;display:flex;align-items:center;justify-content:center;padding:16px;';
      try { if (typeof window !== 'undefined' && window.LM_Haptic?.selection) window.LM_Haptic.selection(); } catch (_) {}

      var isDanger = Boolean(opts.danger);
      var isPrompt = Boolean(opts.isPrompt);
      var isPassword = isPrompt && opts.inputType === 'password';
      var title = _escDialog(opts.title || (isPrompt ? 'Secure Input' : (opts.isConfirm ? 'Confirm Action' : 'Notice')));
      var msgHtml = _escDialog(opts.message || '').replace(/\n/g, '<br>');
      var confirmText = _escDialog(opts.confirmText || (isPrompt ? 'Submit' : (opts.isConfirm ? 'Confirm' : 'OK')));
      var cancelText = _escDialog(opts.cancelText || 'Cancel');
      var placeholder = _escDialog(opts.placeholder || (isPassword ? 'Enter passphrase…' : 'Enter value…'));
      var defaultValue = _escDialog(opts.defaultValue || '');

      var inputBlock = !isPrompt ? '' : `
        <div style="margin-bottom:14px;">
          <div style="position:relative;display:flex;align-items:center;">
            <input id="lmDlgInput" type="${isPassword ? 'password' : 'text'}" value="${defaultValue}" placeholder="${placeholder}"
              autocomplete="${isPassword ? 'new-password' : 'off'}"
              style="width:100%;padding:10px ${isPassword ? '40px' : '12px'} 10px 12px;border-radius:10px;border:1px solid var(--border,rgba(255,255,255,0.16));background:var(--bg2,#0b0f1f);color:var(--text,#f1f5f9);font-size:13.5px;outline:none;box-sizing:border-box;" />
            ${isPassword ? '<button type="button" id="lmDlgEye" aria-label="Show passphrase" style="position:absolute;right:8px;background:none;border:none;color:var(--text-3,#94a3b8);cursor:pointer;font-size:14px;padding:4px;">👁️</button>' : ''}
          </div>
          ${opts.confirmMatch ? `
            <input id="lmDlgInputConfirm" type="${isPassword ? 'password' : 'text'}" placeholder="Confirm passphrase…" autocomplete="new-password"
              style="width:100%;margin-top:8px;padding:10px 12px;border-radius:10px;border:1px solid var(--border,rgba(255,255,255,0.16));background:var(--bg2,#0b0f1f);color:var(--text,#f1f5f9);font-size:13.5px;outline:none;box-sizing:border-box;" />
          ` : ''}
          <div id="lmDlgErr" style="display:none;margin-top:6px;font-size:11.5px;color:#fb7185;font-weight:600;"></div>
        </div>
      `;

      ov.innerHTML = `
        <div class="lm-dialog-card" style="background:var(--surface-card,#11162b);color:var(--text,#f1f5f9);border:1px solid var(--border-h,rgba(255,255,255,0.14));border-radius:16px;max-width:420px;width:100%;padding:18px 20px;box-shadow:0 24px 64px rgba(0,0,0,0.55);font-family:var(--font-b,Inter,sans-serif);">
          <div style="display:flex;align-items:center;gap:10px;margin-bottom:10px;">
            <span style="font-size:20px;">${isPassword ? '🔐' : (isDanger ? '⚠️' : (opts.isConfirm ? '❓' : 'ℹ️'))}</span>
            <h3 style="margin:0;font-size:15.5px;font-weight:700;">${title}</h3>
          </div>
          <div style="font-size:13px;line-height:1.5;color:var(--text-2,#cbd5e1);margin-bottom:${isPrompt ? '12px' : '16px'};word-break:break-word;">${msgHtml}</div>
          ${inputBlock}
          <div style="display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;">
            ${(opts.isConfirm || isPrompt) ? `<button type="button" id="lmDlgCancel" style="padding:8px 14px;border-radius:10px;border:1px solid var(--border,rgba(255,255,255,0.14));background:var(--bg3,rgba(255,255,255,0.05));color:var(--text,#e2e8f0);font-size:12.5px;font-weight:600;cursor:pointer;">${cancelText}</button>` : ''}
            <button type="button" id="lmDlgOk" style="padding:8px 16px;border-radius:10px;border:none;background:${isDanger ? 'var(--rose,#ef4444)' : 'var(--teal,#00d4b4)'};color:${isDanger ? '#fff' : '#04120e'};font-size:12.5px;font-weight:700;cursor:pointer;">${confirmText}</button>
          </div>
        </div>
      `;

      var settled = false;
      function done(val) {
        if (settled) return;
        settled = true;
        document.removeEventListener('keydown', onKey);
        ov.remove();
        try { if (prevFocus && typeof prevFocus.focus === 'function') prevFocus.focus(); } catch (e) {}
        resolve(val);
      }

      function trySubmit() {
        if (!isPrompt) {
          done(opts.isConfirm ? true : undefined);
          return;
        }
        var inp = document.getElementById('lmDlgInput');
        var errEl = document.getElementById('lmDlgErr');
        var val = inp ? inp.value : '';
        var minLen = Number(opts.minLength || 0);
        if (minLen > 0 && val.trim().length < minLen) {
          if (errEl) { errEl.textContent = 'Minimum ' + minLen + ' characters required.'; errEl.style.display = 'block'; }
          if (inp) inp.focus();
          return;
        }
        if (opts.confirmMatch) {
          var inp2 = document.getElementById('lmDlgInputConfirm');
          if (!inp2 || inp2.value !== val) {
            if (errEl) { errEl.textContent = 'Entries do not match. Please re-type.'; errEl.style.display = 'block'; }
            if (inp2) inp2.focus();
            return;
          }
        }
        done(val);
      }

      function onKey(e) {
        if (e.key === 'Escape') done(isPrompt ? null : (opts.isConfirm ? false : undefined));
        else if (e.key === 'Enter') { e.preventDefault(); trySubmit(); }
      }
      document.addEventListener('keydown', onKey);
      ov.onclick = function (e) { if (e.target === ov) done(isPrompt ? null : (opts.isConfirm ? false : undefined)); };

      document.body.appendChild(ov);
      var okBtn = document.getElementById('lmDlgOk');
      var cancelBtn = document.getElementById('lmDlgCancel');
      var inputEl = document.getElementById('lmDlgInput');
      var eyeBtn = document.getElementById('lmDlgEye');
      if (eyeBtn && inputEl) {
        eyeBtn.onclick = function () {
          var nextType = inputEl.type === 'password' ? 'text' : 'password';
          inputEl.type = nextType;
          var cEl = document.getElementById('lmDlgInputConfirm');
          if (cEl) cEl.type = nextType;
          eyeBtn.textContent = nextType === 'text' ? '🙈' : '👁️';
        };
      }
      if (okBtn) {
        okBtn.onclick = trySubmit;
        if (!inputEl) okBtn.focus();
      }
      if (inputEl) {
        inputEl.focus();
        try { if (inputEl.type === 'text') inputEl.select(); } catch (_) {}
      }
      if (cancelBtn) cancelBtn.onclick = function () { done(isPrompt ? null : false); };
    });
  }

  window.LM_Dialog = {
    confirm: function (message, options) {
      return _openDialog(Object.assign({}, options || {}, { message: message, isConfirm: true }));
    },
    alert: function (message, options) {
      return _openDialog(Object.assign({}, options || {}, { message: message, isConfirm: false }));
    },
    prompt: function (message, options) {
      return _openDialog(Object.assign({}, options || {}, { message: message, isPrompt: true, inputType: (options && options.inputType) || 'text' }));
    },
    promptPassword: function (message, options) {
      return _openDialog(Object.assign({}, options || {}, { message: message, isPrompt: true, inputType: 'password' }));
    }
  };

  function _ensureCelebrateStyles() {
    if (typeof document === 'undefined' || document.getElementById('lm-celebrate-styles')) return;
    var st = document.createElement('style');
    st.id = 'lm-celebrate-styles';
    st.textContent =
      '@keyframes lmConfettiPop {' +
      '  0% { transform: translate3d(0, 0, 0) scale(0.55) rotate(0deg); opacity: 1; }' +
      '  45% { transform: translate3d(var(--dx, 24px), var(--dy, -46px), 0) scale(1.08) rotate(170deg); opacity: 0.95; }' +
      '  100% { transform: translate3d(calc(var(--dx, 24px) * 1.4), 76px, 0) scale(0.75) rotate(340deg); opacity: 0; }' +
      '}' +
      '.lm-confetti-layer { position: fixed; inset: 0; pointer-events: none; z-index: 2147483645; overflow: hidden; }' +
      '.lm-confetti-piece { position: absolute; width: 8px; height: 11px; border-radius: 3px; will-change: transform, opacity; animation: lmConfettiPop 1.05s cubic-bezier(0.22, 1, 0.36, 1) forwards; }' +
      '@media (prefers-reduced-motion: reduce) { .lm-confetti-layer { display: none !important; } }';
    document.head.appendChild(st);
  }

  window.LM_Celebrate = {
    burst: function (originEl, opts) {
      try {
        if (typeof document === 'undefined') return false;
        if (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
        _ensureCelebrateStyles();
        var count = (opts && opts.count) || 28;
        var colors = ['#10b981', '#14b8a6', '#38bdf8', '#f59e0b', '#a855f7', '#fb7185'];
        var cx = typeof window !== 'undefined' ? (window.innerWidth || 360) * 0.5 : 180;
        var cy = typeof window !== 'undefined' ? (window.innerHeight || 640) * 0.28 : 180;
        if (originEl && typeof originEl.getBoundingClientRect === 'function') {
          var rect = originEl.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            cx = rect.left + rect.width * 0.5;
            cy = rect.top + Math.min(rect.height * 0.4, 80);
          }
        }
        var layer = document.createElement('div');
        layer.className = 'lm-confetti-layer';
        for (var i = 0; i < count; i++) {
          var p = document.createElement('div');
          p.className = 'lm-confetti-piece';
          var angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
          var dist = 36 + Math.random() * 84;
          p.style.left = Math.round(cx + (Math.random() - 0.5) * 28) + 'px';
          p.style.top = Math.round(cy + (Math.random() - 0.5) * 18) + 'px';
          p.style.setProperty('--dx', Math.round(Math.cos(angle) * dist) + 'px');
          p.style.setProperty('--dy', Math.round(Math.sin(angle) * dist - 42) + 'px');
          p.style.backgroundColor = colors[i % colors.length];
          p.style.animationDelay = (Math.random() * 0.18).toFixed(2) + 's';
          layer.appendChild(p);
        }
        document.body.appendChild(layer);
        setTimeout(function () {
          try { layer.remove(); } catch (e) {}
        }, 1450);
        return true;
      } catch (e) {
        return false;
      }
    }
  };

  /* ── In-App Mobile-Friendly Print / Share / Save-HTML Report Viewer ── */
  window.LM_PrintReport = {
    open: function (opts) {
      if (typeof document === 'undefined') return false;
      var cfg = opts || {};
      var title = String(cfg.title || 'LedgerMate Report');
      var fileName = String(cfg.fileName || (title.replace(/[^a-z0-9_-]+/gi, '_') + '_' + new Date().toISOString().slice(0, 10) + '.html'));
      var bodyHtml = String(cfg.bodyHtml || '');
      var fullHtml = String(cfg.fullHtml || (
        '<!DOCTYPE html><html><head><meta charset="utf-8"><title>' + _escDialog(title) + '</title>' +
        '<style>body{font-family:system-ui,-apple-system,sans-serif;padding:28px;color:#0f172a;max-width:860px;margin:auto}table{width:100%;border-collapse:collapse}th,td{padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:left}</style>' +
        '</head><body>' + bodyHtml + '</body></html>'
      ));

      var old = document.getElementById('lmPrintPreviewOverlay');
      if (old) old.remove();

      var ov = document.createElement('div');
      ov.id = 'lmPrintPreviewOverlay';
      ov.setAttribute('role', 'dialog');
      ov.setAttribute('aria-modal', 'true');
      ov.style.cssText = 'position:fixed;inset:0;background:rgba(4,7,18,0.86);backdrop-filter:blur(8px);z-index:1000010;display:flex;flex-direction:column;align-items:center;padding:14px;overflow-y:auto;';

      ov.innerHTML = `
        <div id="lmPrintToolbar" style="max-width:860px;width:100%;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:10px 14px;margin-bottom:12px;border-radius:14px;background:var(--bg2,#0f172a);border:1px solid rgba(255,255,255,0.14);color:var(--text,#f8fafc);">
          <div style="font-size:13.5px;font-weight:800;display:flex;align-items:center;gap:8px;">📄 <span>${_escDialog(title)}</span></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" id="lmPrtDownloadBtn" style="padding:6px 12px;border-radius:8px;border:1px solid rgba(255,255,255,0.18);background:rgba(255,255,255,0.06);color:#f8fafc;font-size:12px;font-weight:600;cursor:pointer;">⬇️ Save HTML</button>
            <button type="button" id="lmPrtShareBtn" style="padding:6px 12px;border-radius:8px;border:1px solid rgba(56,189,248,0.35);background:rgba(56,189,248,0.14);color:#38bdf8;font-size:12px;font-weight:600;cursor:pointer;">📤 Share</button>
            <button type="button" id="lmPrtPrintBtn" style="padding:6px 14px;border-radius:8px;border:none;background:#14b8a6;color:#04120e;font-size:12px;font-weight:800;cursor:pointer;">🖨️ Print / PDF</button>
            <button type="button" id="lmPrtCloseBtn" style="padding:6px 10px;border-radius:8px;border:1px solid rgba(255,255,255,0.16);background:transparent;color:#cbd5e1;font-size:12px;cursor:pointer;">✕</button>
          </div>
        </div>
        <div id="lmPrintSheet" style="max-width:860px;width:100%;background:#ffffff;color:#0f172a;border-radius:14px;padding:26px 28px;box-shadow:0 24px 64px rgba(0,0,0,0.55);box-sizing:border-box;">
          ${bodyHtml}
        </div>
      `;

      document.body.appendChild(ov);

      function cleanup() {
        var iso = document.getElementById('lmPrintIsolateStyle');
        if (iso) iso.remove();
        ov.remove();
      }
      document.getElementById('lmPrtCloseBtn').onclick = cleanup;
      ov.onclick = function (e) { if (e.target === ov) cleanup(); };

      document.getElementById('lmPrtDownloadBtn').onclick = function () {
        try {
          var blob = new Blob([fullHtml], { type: 'text/html;charset=utf-8' });
          var a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = fileName;
          document.body.appendChild(a);
          a.click();
          a.remove();
          show('📥 Report saved (' + fileName + ')', 'success');
        } catch (err) {
          show('Download failed: ' + err.message, 'error');
        }
      };

      document.getElementById('lmPrtShareBtn').onclick = async function () {
        try {
          if (typeof navigator !== 'undefined' && navigator.share) {
            var file = new File([fullHtml], fileName, { type: 'text/html' });
            if (navigator.canShare && navigator.canShare({ files: [file] })) {
              await navigator.share({ title: title, files: [file] });
            } else {
              await navigator.share({ title: title, text: title + ' — generated in LedgerMate' });
            }
          } else {
            document.getElementById('lmPrtDownloadBtn').click();
          }
        } catch (err) {}
      };

      document.getElementById('lmPrtPrintBtn').onclick = function () {
        var st = document.getElementById('lmPrintIsolateStyle');
        if (st) st.remove();
        st = document.createElement('style');
        st.id = 'lmPrintIsolateStyle';
        st.textContent =
          '@media print {' +
          '  body > *:not(#lmPrintPreviewOverlay) { display: none !important; }' +
          '  #lmPrintPreviewOverlay { position: static !important; background: #fff !important; padding: 0 !important; overflow: visible !important; display: block !important; }' +
          '  #lmPrintToolbar { display: none !important; }' +
          '  #lmPrintSheet { box-shadow: none !important; border-radius: 0 !important; max-width: none !important; padding: 0 !important; }' +
          '}';
        document.head.appendChild(st);
        try { window.print(); } catch (e) {}
        setTimeout(function () { var s = document.getElementById('lmPrintIsolateStyle'); if (s) s.remove(); }, 1000);
      };
      return true;
    }
  };
})();
