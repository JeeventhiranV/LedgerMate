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

  function _injectStyles() {
    if (typeof document === 'undefined' || !document.head || document.getElementById('lm-study-chrome-css')) return;
    var s = document.createElement('style');
    s.id = 'lm-study-chrome-css';
    s.textContent = [
      '#scDockWrap{position:fixed;bottom:16px;right:16px;z-index:9400;font-family:"Plus Jakarta Sans",Inter,-apple-system,sans-serif;display:flex;flex-direction:column;align-items:flex-end;gap:8px}',
      '#scMenu{display:none;flex-direction:column;gap:5px;background:rgba(13,17,27,0.96);border:1px solid rgba(79,142,247,0.28);border-radius:14px;padding:8px;box-shadow:0 18px 42px rgba(0,0,0,0.65);backdrop-filter:blur(12px);min-width:196px}',
      '#scMenu.open{display:flex}',
      '.sc-item{display:flex;align-items:center;gap:9px;width:100%;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.06);color:#e2e8f0;border-radius:9px;padding:7px 10px;font-size:12px;font-weight:600;cursor:pointer;text-decoration:none;transition:background .15s,border-color .15s;box-sizing:border-box}',
      '.sc-item:hover{background:rgba(79,142,247,0.14);border-color:rgba(79,142,247,0.35);color:#fff}',
      '.sc-ico{font-size:14px;line-height:1;flex-shrink:0}',
      '.sc-lbl{flex:1;text-align:left}',
      '.sc-kbd{font-size:9.5px;font-family:"JetBrains Mono",monospace;color:#94a3b8;background:rgba(255,255,255,0.07);padding:1px 5px;border-radius:4px}',
      '.sc-badge{display:none;align-items:center;justify-content:center;background:#f43f5e;color:#fff;font-size:10px;font-weight:800;padding:1px 6px;border-radius:999px;line-height:1.2}',
      '#scFabBtn{display:inline-flex;align-items:center;gap:7px;background:linear-gradient(135deg,#0f172a,#1e293b);border:1px solid rgba(6,214,160,0.38);color:#e2e8f0;border-radius:999px;padding:8px 13px;font-size:12px;font-weight:700;cursor:pointer;box-shadow:0 10px 28px rgba(0,0,0,0.55);transition:transform .15s,border-color .15s}',
      '#scFabBtn:hover{transform:translateY(-1px);border-color:#06d6a0}',
      '#scFabTimerBadge{display:none;font-family:"JetBrains Mono",monospace;font-size:10.5px;color:#06d6a0;background:rgba(6,214,160,0.12);border:1px solid rgba(6,214,160,0.3);border-radius:6px;padding:1px 6px}',
      '@media (max-width:640px){#scDockWrap{bottom:12px;right:12px}}'
    ].join('');
    document.head.appendChild(s);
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
    openSpotlight: openSpotlight,
    openSRS: openSRS,
    openMistakes: openMistakes,
    openPlaylists: openPlaylists,
    openZen: openZen,
    openTimer: openTimer
  };
})();
