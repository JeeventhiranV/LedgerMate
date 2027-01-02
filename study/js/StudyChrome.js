/**
 * StudyChrome.js — Shared Navigation, Search, Timer & Recall Chrome
 * ──────────────────────────────────────────────────────────────────────────────
 * Provides unified Study Hub chrome across topic.html and all study/prep/*.html:
 * - Floating expandable Study Command Pill (Hub link, Ctrl+K Spotlight, Timer,
 *   Combined SRS + Mistake Vault badge, Mistake Sprint, Playlists, Zen Mode)
 * - Dynamic lazy-loading for missing study modules on lightweight prep pages
 *   (e.g. Daily-Learning-Tracker, Interview-Tracker, Quick-Links-Manager, etc.)
 * - Lightweight LMToast fallback if lm-toast.js is not loaded
 * - Global keyboard shortcuts: Ctrl/Cmd+K (Spotlight), Alt+Z (Zen Mode)
 *
 * Exposes: window.StudyChrome
 */
(function () {
  'use strict';

  var _loadedScripts = {};
  var _loadingPromises = {};
  var _tickInterval = null;
  var _isOpen = false;

  function _inPrep() {
    try {
      return typeof location !== 'undefined' && location.pathname.indexOf('/study/prep/') !== -1;
    } catch (e) {
      return false;
    }
  }

  function _isStudyRoot() {
    try {
      if (typeof location === 'undefined') return false;
      var p = location.pathname;
      return p.endsWith('/study/') || p.endsWith('/study/index.html') || p.endsWith('study/index.html');
    } catch (e) {
      return false;
    }
  }

  function _base() {
    return _inPrep() ? '../' : '';
  }

  function _ensureToastFallback() {
    if (typeof window === 'undefined' || typeof document === 'undefined' || !document.body) return;
    if (window.LMToast && typeof window.LMToast.show === 'function') return;

    function _show(msg, type) {
      var box = document.getElementById('lm-chrome-toast-wrap');
      if (!box) {
        box = document.createElement('div');
        box.id = 'lm-chrome-toast-wrap';
        box.style.cssText = 'position:fixed;bottom:76px;right:18px;z-index:100000;display:flex;flex-direction:column;gap:8px;pointer-events:none;';
        document.body.appendChild(box);
      }
      var el = document.createElement('div');
      var bg = type === 'error' ? 'rgba(244,63,94,0.95)' : 'rgba(15,23,42,0.96)';
      var bd = type === 'error' ? '#f43f5e' : 'rgba(6,214,160,0.45)';
      el.style.cssText = 'background:' + bg + ';color:#f8fafc;border:1px solid ' + bd + ';border-radius:10px;padding:9px 14px;font-size:12.5px;font-weight:600;box-shadow:0 12px 30px rgba(0,0,0,0.45);font-family:Inter,-apple-system,sans-serif;pointer-events:auto;max-width:320px;';
      el.textContent = String(msg || '');
      box.appendChild(el);
      setTimeout(function () { if (el.parentNode) el.remove(); }, 3200);
    }

    window.LMToast = {
      show: function (m, t) { _show(m, t); },
      ok: function (m) { _show(m, 'ok'); },
      err: function (m) { _show(m, 'error'); }
    };
  }

  function _loadScript(relPath) {
    if (typeof document === 'undefined') return Promise.resolve();
    var src = _base() + relPath;
    if (_loadedScripts[src]) return Promise.resolve();
    if (_loadingPromises[src]) return _loadingPromises[src];

    // Check if already included in DOM
    var existing = document.querySelectorAll('script[src]');
    for (var i = 0; i < existing.length; i++) {
      var sAttr = existing[i].getAttribute('src') || '';
      if (sAttr.indexOf(relPath.split('/').pop()) !== -1) {
        _loadedScripts[src] = true;
        return Promise.resolve();
      }
    }

    _loadingPromises[src] = new Promise(function (resolve) {
      var s = document.createElement('script');
      s.src = src;
      s.async = false;
      s.onload = function () { _loadedScripts[src] = true; resolve(); };
      s.onerror = function () { resolve(); };
      document.head.appendChild(s);
    });
    return _loadingPromises[src];
  }

  function ensureModule(name) {
    var chain = Promise.resolve();
    if (!window.StudySync) chain = chain.then(function () { return _loadScript('js/StudySync.js'); });
    if (name === 'spotlight') {
      return chain
        .then(function () { return window.StudySearchIndex ? null : _loadScript('js/StudySearchIndex.js'); })
        .then(function () { return window.StudySpotlight ? null : _loadScript('js/StudySpotlight.js'); });
    }
    if (name === 'srs') {
      return chain
        .then(function () { return window.StudyMistakeVault ? null : _loadScript('js/StudyMistakeVault.js'); })
        .then(function () { return window.StudySRS ? null : _loadScript('js/StudySRS.js'); });
    }
    if (name === 'mistakes') {
      return chain
        .then(function () { return window.StudySRS ? null : _loadScript('js/StudySRS.js'); })
        .then(function () { return window.StudyMistakeVault ? null : _loadScript('js/StudyMistakeVault.js'); });
    }
    if (name === 'playlists') {
      return chain.then(function () { return window.StudyPlaylists ? null : _loadScript('js/StudyPlaylists.js'); });
    }
    if (name === 'zen') {
      return chain.then(function () { return window.StudyZenMode ? null : _loadScript('js/StudyZenMode.js'); });
    }
    if (name === 'timer') {
      return chain.then(function () { return window.StudyTimer ? null : _loadScript('js/StudyTimer.js'); });
    }
    return chain;
  }

  function _getCombinedDueCount() {
    if (window.StudySRS && typeof window.StudySRS.getCombinedDueCount === 'function') {
      return window.StudySRS.getCombinedDueCount().totalDue || 0;
    }
    try {
      var today = new Date().toISOString().split('T')[0];
      var srs = JSON.parse(localStorage.getItem('study_srs_cards_v1') || '[]') || [];
      var mv = JSON.parse(localStorage.getItem('study_mistake_vault_v1') || '[]') || [];
      var sDue = srs.filter(function (c) { return !c.dueDate || c.dueDate <= today; }).length;
      var mDue = mv.filter(function (m) { return !m.isMastered && (!m.dueDate || m.dueDate <= today); }).length;
      return sDue + mDue;
    } catch (e) {
      return 0;
    }
  }

  function _formatShortSecs(secs) {
    var s = Math.max(0, Math.floor(Number(secs) || 0));
    var h = Math.floor(s / 3600);
    var m = Math.floor((s % 3600) / 60);
    var rem = s % 60;
    if (h > 0) return h + ':' + String(m).padStart(2, '0') + ':' + String(rem).padStart(2, '0');
    return String(m).padStart(2, '0') + ':' + String(rem).padStart(2, '0');
  }

  function updateBadges() {
    if (typeof document === 'undefined') return;
    var dueTotal = _getCombinedDueCount();
    var fabBadge = document.getElementById('scFabDueBadge');
    var srsBtnBadge = document.getElementById('scSrsDueBadge');
    [fabBadge, srsBtnBadge].forEach(function (el) {
      if (!el) return;
      if (dueTotal > 0) {
        el.textContent = dueTotal;
        el.style.display = 'inline-flex';
      } else {
        el.style.display = 'none';
      }
    });

    var timerTxt = document.getElementById('scTimerTxt');
    var fabTimer = document.getElementById('scFabTimerBadge');
    if (window.StudyTimer && typeof window.StudyTimer.getState === 'function') {
      var st = window.StudyTimer.getState();
      if (st && st.running) {
        var disp = _formatShortSecs(st.elapsed);
        if (timerTxt) timerTxt.textContent = disp;
        if (fabTimer) {
          fabTimer.textContent = disp;
          fabTimer.style.display = 'inline-flex';
        }
      } else {
        var todaySecs = typeof window.StudyTimer.getTodaySeconds === 'function'
          ? window.StudyTimer.getTodaySeconds() : 0;
        if (timerTxt) timerTxt.textContent = todaySecs > 0 ? ('Today ' + _formatShortSecs(todaySecs)) : 'Timer';
        if (fabTimer) fabTimer.style.display = 'none';
      }
    }
  }

  function openSpotlight() {
    ensureModule('spotlight').then(function () {
      if (window.StudySpotlight && typeof window.StudySpotlight.open === 'function') {
        window.StudySpotlight.open();
      }
    });
  }

  function openSRS() {
    ensureModule('srs').then(function () {
      if (window.StudySRS && typeof window.StudySRS.showModal === 'function') {
        window.StudySRS.showModal();
      }
    });
  }

  function openMistakes() {
    ensureModule('mistakes').then(function () {
      if (window.StudyMistakeVault && typeof window.StudyMistakeVault.showSprintModal === 'function') {
        window.StudyMistakeVault.showSprintModal();
      }
    });
  }

  function openPlaylists() {
    ensureModule('playlists').then(function () {
      if (window.StudyPlaylists && typeof window.StudyPlaylists.showPlaylistManagerModal === 'function') {
        window.StudyPlaylists.showPlaylistManagerModal();
      }
    });
  }

  function openZen() {
    ensureModule('zen').then(function () {
      if (window.StudyZenMode && typeof window.StudyZenMode.open === 'function') {
        window.StudyZenMode.open();
      }
    });
  }

  function openTimer() {
    ensureModule('timer').then(function () {
      if (window.StudyTimer) {
        if (window.StudyTimer.getState().running) {
          window.StudyTimer.openPanel();
        } else {
          window.StudyTimer.toggle();
        }
        updateBadges();
      }
    });
  }

  function _getActiveTheme() {
    try {
      if (typeof document !== 'undefined') {
        var cur = document.documentElement.getAttribute('data-theme');
        if (cur === 'dark' || cur === 'light') return cur;
      }
      if (typeof localStorage !== 'undefined') {
        try {
          var sessRaw = localStorage.getItem('lm_session');
          if (sessRaw) {
            var uid = JSON.parse(sessRaw).userId;
            var uSet = uid ? localStorage.getItem('lm_u_' + uid + '_appSettings') : null;
            if (uSet) {
              var ut = JSON.parse(uSet).theme;
              if (ut === 'dark' || ut === 'light') return ut;
            }
          }
        } catch (_) {}
        try {
          var sh = localStorage.getItem('appSettings');
          if (sh) {
            var st = JSON.parse(sh).theme;
            if (st === 'dark' || st === 'light') return st;
          }
        } catch (_) {}
        var keys = ['ledgerMate_theme', 'prep_theme', 'sr_theme', 'dsa_theme', 'ql_theme', 'react_prep_theme', 'theme', 'lm_theme'];
        for (var i = 0; i < keys.length; i++) {
          var v = localStorage.getItem(keys[i]);
          if (v === 'dark' || v === 'light') return v;
        }
      }
    } catch (_) {}
    return 'light';
  }

  function applyTheme(theme) {
    var next = theme === 'dark' ? 'dark' : 'light';
    try {
      if (typeof document !== 'undefined' && document.documentElement) {
        document.documentElement.setAttribute('data-theme', next);
        if (document.body) document.body.setAttribute('data-theme', next);
        var btns = document.querySelectorAll('#studyThemeBtn, #themeBtn, .lm-study-theme-toggle');
        btns.forEach(function (b) {
          b.setAttribute('aria-label', next === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode');
          b.title = next === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode';
          if (window.LM_Icons && typeof window.LM_Icons.svg === 'function') {
            b.innerHTML = window.LM_Icons.svg('sun-moon', { size: 16 });
          } else {
            b.textContent = next === 'dark' ? '☀️' : '🌙';
          }
        });
        var drawerSw = document.getElementById('hubDrawerDarkSwitch');
        if (drawerSw) drawerSw.classList.toggle('active', next === 'dark');
      }
      if (typeof localStorage !== 'undefined') {
        ['ledgerMate_theme', 'prep_theme', 'sr_theme', 'dsa_theme', 'ql_theme', 'react_prep_theme', 'theme', 'lm_theme'].forEach(function (k) {
          try { localStorage.setItem(k, next); } catch (_) {}
        });
        try {
          var sObj = JSON.parse(localStorage.getItem('appSettings') || '{}') || {};
          sObj.theme = next;
          localStorage.setItem('appSettings', JSON.stringify(sObj));
        } catch (_) {}
        try {
          var sessRaw = localStorage.getItem('lm_session');
          if (sessRaw) {
            var uid = JSON.parse(sessRaw).userId;
            if (uid) {
              var uKey = 'lm_u_' + uid + '_appSettings';
              var uObj = JSON.parse(localStorage.getItem(uKey) || '{}') || {};
              uObj.theme = next;
              localStorage.setItem(uKey, JSON.stringify(uObj));
            }
          }
        } catch (_) {}
      }
      try {
        if (typeof window !== 'undefined' && window.AndroidBridge && typeof window.AndroidBridge.setSystemBarTheme === 'function') {
          window.AndroidBridge.setSystemBarTheme(next === 'dark');
        }
      } catch (_) {}
    } catch (_) {}
    return next;
  }

  function toggleTheme() {
    var next = _getActiveTheme() === 'dark' ? 'light' : 'dark';
    return applyTheme(next);
  }

  function _injectStyles() {
    if (typeof document === 'undefined' || !document.head) return;
    if (!document.getElementById('lm-study-chrome-css')) {
      var s = document.createElement('style');
      s.id = 'lm-study-chrome-css';
      s.textContent = [
        '#scDockWrap{position:fixed;bottom:76px;right:16px;z-index:9400;font-family:"Plus Jakarta Sans",Inter,-apple-system,sans-serif;display:flex;flex-direction:column;align-items:flex-end;gap:8px}',
        '@media (min-width:769px){#scDockWrap{bottom:20px;right:20px}}',
        '#scMenu{display:none;flex-direction:column;gap:5px;background:var(--lm-m3-surface,#ffffff);border:1px solid var(--lm-m3-divider,rgba(15,23,42,0.14));border-radius:18px;padding:8px;box-shadow:0 16px 38px rgba(8,25,65,0.22);min-width:214px;color:var(--text,#0f172a)}',
        '[data-theme="dark"] #scMenu{background:#151f32;border-color:rgba(148,163,184,0.2);box-shadow:0 18px 42px rgba(0,0,0,0.65);color:#f1f5f9}',
        '#scMenu.open{display:flex}',
        '.sc-item{display:flex;align-items:center;gap:9px;width:100%;background:var(--lm-m3-surface-high,#f1f5f9);border:1px solid transparent;color:var(--text,#0f172a);border-radius:12px;padding:9px 11px;font-size:12.5px;font-weight:700;cursor:pointer;text-decoration:none;transition:background .15s,border-color .15s;box-sizing:border-box}',
        '[data-theme="dark"] .sc-item{background:rgba(255,255,255,0.05);color:#e2e8f0}',
        '.sc-item:hover{background:var(--lm-cobalt-soft,rgba(15,92,232,0.12));border-color:var(--lm-cobalt,#0f5ce8);color:var(--lm-cobalt,#0f5ce8)}',
        '[data-theme="dark"] .sc-item:hover{background:rgba(59,130,246,0.18);border-color:#3b82f6;color:#93c5fd}',
        '.sc-ico{font-size:14px;line-height:1;flex-shrink:0;display:inline-flex;align-items:center}',
        '.sc-lbl{flex:1;text-align:left}',
        '.sc-kbd{font-size:9.5px;font-family:"JetBrains Mono",monospace;color:var(--text3,#64748b);background:rgba(15,23,42,0.06);padding:2px 6px;border-radius:6px}',
        '[data-theme="dark"] .sc-kbd{background:rgba(255,255,255,0.08);color:#94a3b8}',
        '.sc-badge{display:none;align-items:center;justify-content:center;background:#e11d48;color:#fff;font-size:10px;font-weight:800;padding:1px 6px;border-radius:999px;line-height:1.2}',
        '#scFabBtn{display:inline-flex;align-items:center;gap:7px;background:linear-gradient(135deg,#0f5ce8 0%,#0b3b8c 100%);border:none;color:#ffffff;border-radius:999px;padding:10px 15px;font-size:12.5px;font-weight:800;cursor:pointer;box-shadow:0 8px 22px rgba(15,92,232,0.36);transition:transform .16s,box-shadow .16s;min-height:42px}',
        '#scFabBtn:hover{transform:translateY(-2px);box-shadow:0 12px 26px rgba(15,92,232,0.46)}',
        '#scFabTimerBadge{display:none;font-family:"JetBrains Mono",monospace;font-size:10.5px;color:#ffffff;background:rgba(255,255,255,0.18);border:1px solid rgba(255,255,255,0.28);border-radius:999px;padding:1px 7px}',
        '@media (max-width:640px){#scDockWrap{bottom:16px;right:12px}}'
      ].join('');
      document.head.appendChild(s);
    }

    if (!document.getElementById('lm-study-finance-ui-css')) {
      var fs = document.createElement('style');
      fs.id = 'lm-study-finance-ui-css';
      fs.textContent = [
        ':root,[data-theme="light"]{--lm-navy:#0b3b8c;--lm-navy-card:#1152c4;--lm-cobalt:#0f5ce8;--lm-cobalt-soft:rgba(15,92,232,0.12);--lm-m3-canvas:#f4f7fc;--lm-m3-chrome:#ffffff;--lm-m3-surface:#ffffff;--lm-m3-surface-high:#e9eff8;--lm-m3-divider:rgba(15,23,42,0.11);}',
        '[data-theme="dark"]{--lm-navy:#0b2254;--lm-navy-card:#1644a3;--lm-cobalt:#3b82f6;--lm-cobalt-soft:rgba(59,130,246,0.22);--lm-m3-canvas:#0a101d;--lm-m3-chrome:#0f172a;--lm-m3-surface:#151f32;--lm-m3-surface-high:#1e293b;--lm-m3-divider:rgba(148,163,184,0.16);}',
        'html[data-theme="light"],html[data-theme="light"] body{--bg:#f4f7fc;--bg2:#ffffff;--bg3:#eef3fb;--bg4:#e5edf8;--surface:#ffffff;--surface2:#e9eff8;--card:#ffffff;--card-bg:#ffffff;--border:rgba(15,23,42,0.12);--border2:#cbd5e1;--text:#0f172a;--text1:#0f172a;--text2:#334155;--text3:#475569;--muted:#475569;--blue:#0f5ce8;--accent:#0f5ce8;--accent2:#1152c4;--teal:#059669;--accent3:#059669;--glass:rgba(255,255,255,0.96);background:#f4f7fc !important;color:#0f172a;}',
        'html[data-theme="dark"],html[data-theme="dark"] body{--bg:#0a101d;--bg2:#111a2e;--bg3:#151f32;--bg4:#1e293b;--surface:#151f32;--surface2:#1e293b;--card:#151f32;--card-bg:#151f32;--border:rgba(148,163,184,0.16);--border2:rgba(148,163,184,0.28);--text:#f1f5f9;--text1:#f1f5f9;--text2:#cbd5e1;--text3:#94a3b8;--muted:#94a3b8;--blue:#3b82f6;--accent:#3b82f6;--accent2:#60a5fa;--teal:#10b981;--accent3:#10b981;--glass:rgba(15,23,42,0.94);background:#0a101d !important;color:#f1f5f9;}',
        /* Signature Royal Navy TopAppBar across Study Hub + all Prep pages */
        'body header.topbar,body .topbar,html[data-theme="light"] body .topbar,html[data-theme="dark"] body .topbar{background:var(--lm-navy) !important;color:#ffffff !important;border-bottom:none !important;box-shadow:0 2px 12px rgba(4,21,58,0.24) !important;backdrop-filter:none !important;-webkit-backdrop-filter:none !important;}',
        'body .topbar .topbar-brand,body .topbar .topbar-brand-text,body .topbar .topbar-title,body .topbar h1,body .topbar .crumb,body .topbar .crumb a,body .topbar .stats,body .topbar .stats span{color:#ffffff !important;-webkit-text-fill-color:#ffffff !important;background:none !important;}',
        'body .topbar .topbar-divider{background:rgba(255,255,255,0.24) !important;}',
        'body .topbar .topbar-icon{background:rgba(255,255,255,0.16) !important;color:#ffffff !important;border:1px solid rgba(255,255,255,0.22) !important;}',
        'body .topbar .topbar-menu-toggle,body .topbar .menu-btn,body .topbar .hdr-burger,body .topbar .nav-toggle,body .topbar .btn-back,body .topbar .back-btn,body .topbar .hdr-back,body .topbar .theme-btn,body .topbar .btn-theme,body .topbar #themeBtn,body .topbar .btn-icon,body .topbar .btn-push-bell,body .topbar .topbar-switch-btn,body .topbar .topbar-custom-btn,body .topbar .st-chip,body .topbar .topbar-prog,body .topbar .hdr-progress,body .topbar .progress-chip{background:rgba(255,255,255,0.13) !important;border:1px solid rgba(255,255,255,0.22) !important;color:#ffffff !important;-webkit-text-fill-color:#ffffff !important;}',
        'body .topbar .topbar-page-badge{background:rgba(255,255,255,0.16) !important;border-color:rgba(255,255,255,0.24) !important;color:#e0f2fe !important;}',
        'body .topbar .st-chip.running{border-color:#34d399 !important;color:#ffffff !important;}',
        'body .topbar .st-chip.running .st-chip-time{color:#6ee7b7 !important;}',
        /* Prep page clean Finance-style Hero & Cards */
        '.hero .hero-glow,.hero .hero-glow-1,.hero .hero-glow-2,.hero .hero-orb-1,.hero .hero-orb-2{opacity:0.28 !important;}',
        '.hero h1{background:none !important;-webkit-background-clip:border-box !important;-webkit-text-fill-color:currentColor !important;color:var(--text) !important;}',
        '.study-hero-royal .hero h1{color:#ffffff !important;-webkit-text-fill-color:#ffffff !important;}',
        '.tab-nav .tab-btn.active,.filter-bar .chip.active,.category-tabs .cat-tab.active{background:var(--lm-cobalt) !important;border-color:var(--lm-cobalt) !important;color:#ffffff !important;}',
        '.btn-action.primary,.stat-num{--lm-pri:var(--lm-cobalt);}',
        '.btn-action.primary{background:var(--lm-cobalt) !important;color:#ffffff !important;border-color:var(--lm-cobalt) !important;}',
        '.stat-pill{border-radius:16px !important;background:var(--lm-m3-surface) !important;border:1px solid var(--lm-m3-divider) !important;}',
        '.stat-num{background:none !important;-webkit-background-clip:border-box !important;-webkit-text-fill-color:currentColor !important;color:var(--lm-cobalt) !important;}'
      ].join('');
      document.head.appendChild(fs);
    }
  }

  function _mountDock() {
    if (typeof document === 'undefined' || !document.body || !document.head || _isStudyRoot()) return;
    if (document.getElementById('scDockWrap')) return;
    _injectStyles();

    var wrap = document.createElement('div');
    wrap.id = 'scDockWrap';

    var menu = document.createElement('div');
    menu.id = 'scMenu';

    function makeBtn(ico, text, rightBadgeEl, kbdText, onClick) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'sc-item';
      var iSpan = document.createElement('span');
      iSpan.className = 'sc-ico';
      iSpan.textContent = ico;
      var lSpan = document.createElement('span');
      lSpan.className = 'sc-lbl';
      lSpan.textContent = text;
      b.appendChild(iSpan);
      b.appendChild(lSpan);
      if (rightBadgeEl) b.appendChild(rightBadgeEl);
      if (kbdText) {
        var kSpan = document.createElement('span');
        kSpan.className = 'sc-kbd';
        kSpan.textContent = kbdText;
        b.appendChild(kSpan);
      }
      b.addEventListener('click', function () {
        _setOpen(false);
        onClick();
      });
      return b;
    }

    var finLink = document.createElement('a');
    finLink.className = 'sc-item';
    finLink.href = _base() + '../index.html';
    finLink.onclick = function () { try { localStorage.setItem('lm_last_page', 'main'); } catch (_) {} };
    finLink.innerHTML = '<span class="sc-ico">💼</span><span class="sc-lbl">LedgerMate Finance</span><span class="sc-kbd">↗</span>';
    menu.appendChild(finLink);

    var hubLink = document.createElement('a');
    hubLink.className = 'sc-item';
    hubLink.href = _base() + 'index.html';
    hubLink.innerHTML = '<span class="sc-ico">📚</span><span class="sc-lbl">Study Hub Home</span><span class="sc-kbd">↗</span>';
    menu.appendChild(hubLink);

    menu.appendChild(makeBtn('🔍', 'Quick Search', null, 'Ctrl+K', openSpotlight));

    var timerLblBtn = makeBtn('⏱️', 'Timer', null, '', openTimer);
    var lblNode = timerLblBtn.querySelector('.sc-lbl');
    if (lblNode) lblNode.id = 'scTimerTxt';
    menu.appendChild(timerLblBtn);

    var srsDueEl = document.createElement('span');
    srsDueEl.id = 'scSrsDueBadge';
    srsDueEl.className = 'sc-badge';
    menu.appendChild(makeBtn('🧠', 'SRS Flashcards', srsDueEl, '', openSRS));

    menu.appendChild(makeBtn('🔥', 'Mistake Vault', null, '', openMistakes));
    menu.appendChild(makeBtn('📑', 'Playlists & PDFs', null, '', openPlaylists));
    menu.appendChild(makeBtn('🎤', 'AI Interview Coach', null, '', function () {
      _loadScript('js/AIInterviewHelper.js').then(function () {
        if (window.AIInterviewHelper && typeof window.AIInterviewHelper.showModal === 'function') {
          window.AIInterviewHelper.showModal();
        }
      });
    }));
    menu.appendChild(makeBtn('🧘', 'Zen Focus Mode', null, 'Alt+Z', openZen));
    menu.appendChild(makeBtn('🌓', 'Toggle Light / Dark', null, '', toggleTheme));

    var fab = document.createElement('button');
    fab.type = 'button';
    fab.id = 'scFabBtn';
    fab.title = 'Study Hub Quick Dock (Search, Timer, Flashcards, Zen)';

    var fabIco = document.createElement('span');
    fabIco.textContent = '⚡';
    var fabTxt = document.createElement('span');
    fabTxt.textContent = 'Study Tools';
    var fabTimer = document.createElement('span');
    fabTimer.id = 'scFabTimerBadge';
    var fabDue = document.createElement('span');
    fabDue.id = 'scFabDueBadge';
    fabDue.className = 'sc-badge';

    fab.appendChild(fabIco);
    fab.appendChild(fabTxt);
    fab.appendChild(fabTimer);
    fab.appendChild(fabDue);

    function _setOpen(next) {
      _isOpen = !!next;
      menu.classList.toggle('open', _isOpen);
    }

    fab.addEventListener('click', function (e) {
      e.stopPropagation();
      _setOpen(!_isOpen);
    });
    document.addEventListener('click', function (e) {
      if (_isOpen && !wrap.contains(e.target)) _setOpen(false);
    });

    wrap.appendChild(menu);
    wrap.appendChild(fab);
    document.body.appendChild(wrap);
  }

  function _bindShortcuts() {
    if (typeof document === 'undefined') return;
    document.addEventListener('keydown', function (e) {
      var tag = (e.target && e.target.tagName) || '';
      var typing = /^(INPUT|TEXTAREA|SELECT)$/.test(tag) || (e.target && e.target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key && e.key.toLowerCase() === 'k') {
        if (!window.StudySpotlight) {
          e.preventDefault();
          openSpotlight();
        }
        return;
      }

      if (!typing && e.altKey && e.key && e.key.toLowerCase() === 'z') {
        if (!window.StudyZenMode) {
          e.preventDefault();
          openZen();
        }
      }
    });
  }

  function init() {
    _ensureToastFallback();
    _injectStyles();
    applyTheme(_getActiveTheme());
    _loadScript('../src/scripts/Core/IconSystem.js');
    _loadScript('../src/scripts/Common/ModalScrollGuard.js');
    _mountDock();
    updateBadges();
    if (!_tickInterval) {
      _tickInterval = setInterval(updateBadges, 5000);
    }
    if (window.StudySync && typeof window.StudySync.syncCloudState === 'function') {
      setTimeout(function () { window.StudySync.syncCloudState(); }, 600);
    }
  }

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    ['lm_srs_updated', 'lm_mistake_vault_updated', 'lm_study_cloud_synced', 'lm_study_session_logged'].forEach(function (evt) {
      window.addEventListener(evt, updateBadges);
    });
    _bindShortcuts();
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }
  }

  window.StudyChrome = {
    init: init,
    ensureModule: ensureModule,
    updateBadges: updateBadges,
    applyTheme: applyTheme,
    toggleTheme: toggleTheme,
    openSpotlight: openSpotlight,
    openSRS: openSRS,
    openMistakes: openMistakes,
    openPlaylists: openPlaylists,
    openZen: openZen,
    openTimer: openTimer
  };
})();
