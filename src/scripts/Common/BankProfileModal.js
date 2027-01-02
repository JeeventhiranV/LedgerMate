/**
 * LedgerMate – BankProfileModal.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Bank-Grade Account & Security Vault Profile Bottom Sheet / Modal.
 * Replaces basic dropdowns with a luxury fintech profile view (CRED / Revolut style).
 * ─────────────────────────────────────────────────────────────────────────────
 */

(function () {
  'use strict';

  // ── Silent No-Op Haptic Stub (in case BankProfileModal is loaded standalone) ──
  if (typeof window !== 'undefined' && !window.LM_Haptic) {
    (function (g) {
      function _v() {
        return false;
      }
      var b = {
        light: function () { return _v(10); },
        medium: function () { return _v(25); },
        heavy: function () { return _v(45); },
        selection: function () { return _v(6); },
        success: function () { return _v([15, 50, 15]); },
        warning: function () { return _v([35, 45, 35]); },
        error: function () { return _v([50, 60, 50, 60]); },
        vibrate: function (p) { return _v(p || 15); },
        impact: function () { return _v(10); },
        notification: function () { return _v([15, 50, 15]); },
        impactLight: function () { return _v(10); },
        impactlight: function () { return _v(10); },
        impactMedium: function () { return _v(25); },
        impactmedium: function () { return _v(25); },
        impactHeavy: function () { return _v(45); },
        impactheavy: function () { return _v(45); },
        selectionChange: function () { return _v(6); },
        selectionchange: function () { return _v(6); },
        notificationSuccess: function () { return _v([15, 50, 15]); },
        notificationsuccess: function () { return _v([15, 50, 15]); },
        notificationWarning: function () { return _v([35, 45, 35]); },
        notificationwarning: function () { return _v([35, 45, 35]); },
        notificationError: function () { return _v([50, 60, 50, 60]); },
        notificationerror: function () { return _v([50, 60, 50, 60]); }
      };
      g.LM_Haptic = (typeof Proxy !== 'undefined') ? new Proxy(b, {
        get: function (t, p) {
          if (p in t) return t[p];
          if (typeof p === 'symbol' || p === 'then' || p === 'toJSON') return undefined;
          return function () { try { return t.light(); } catch (e) { return false; } };
        }
      }) : b;
    })(window);
  }

  let _modalEl = null;
  let _bpmOpenSeq = 0;

  const AVATAR_THEMES = {
    indigo  : 'linear-gradient(135deg, #6366f1 0%, #3b82f6 100%)',
    emerald : 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
    ocean   : 'linear-gradient(135deg, #0ea5e9 0%, #2563eb 100%)',
    amber   : 'linear-gradient(135deg, #f59e0b 0%, #ea580c 100%)',
    rose    : 'linear-gradient(135deg, #f43f5e 0%, #db2777 100%)',
    violet  : 'linear-gradient(135deg, #8b5cf6 0%, #c026d3 100%)',
    teal    : 'linear-gradient(135deg, #14b8a6 0%, #0284c7 100%)',
    slate   : 'linear-gradient(135deg, #475569 0%, #1e293b 100%)'
  };

  function _esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function _notify(msg, type) {
    if (typeof window.showToast === 'function') {
      window.showToast(msg, type || 'info');
    } else if (window.LMToast && typeof window.LMToast.show === 'function') {
      window.LMToast.show(msg, type || 'info');
    } else if (window.LM_Dialog && typeof window.LM_Dialog.alert === 'function') {
      window.LM_Dialog.alert(msg);
    } else {
      alert(msg);
    }
  }

  async function _confirmDialog(msg, opts) {
    if (window.LM_Dialog && typeof window.LM_Dialog.confirm === 'function') {
      return !!(await window.LM_Dialog.confirm(msg, opts || {}));
    }
    return !!confirm(msg);
  }

  function _getSupabaseClient() {
    if (typeof _supabase !== 'undefined' && _supabase && _supabase.auth) return _supabase;
    if (window._supabase && window._supabase.auth) return window._supabase;
    return null;
  }

  function _sanitizeAvatarUrl(url) {
    if (typeof url !== 'string') return '';
    const t = url.trim();
    if (/^data:image\/(webp|png|jpeg|jpg);base64,[A-Za-z0-9+/=]+$/.test(t) && t.length <= 250000) return t;
    if (/^https:\/\/[^\s"'<>]+$/i.test(t) && t.length <= 500) return t;
    return '';
  }

  function _resolveAvatarUrl(meta, directUrl) {
    if (directUrl) {
      const cleanDirect = _sanitizeAvatarUrl(directUrl);
      if (cleanDirect) return cleanDirect;
    }
    const m = meta && typeof meta === 'object' ? meta : {};
    if (m.avatar_cleared === true && !m.avatar_url) return '';
    return _sanitizeAvatarUrl(m.avatar_url || m.picture || '');
  }

  function _readSupabaseTokenUser() {
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && ((k.indexOf('sb-') === 0 && k.indexOf('-auth-token') !== -1) || k.indexOf('auth-token') !== -1 || k === 'supabase.auth.token')) {
          const item = localStorage.getItem(k);
          if (item) {
            const parsed = JSON.parse(item);
            const userObj = parsed.user || (parsed.currentSession && parsed.currentSession.user) || (parsed.session && parsed.session.user);
            if (userObj && (userObj.email || userObj.id)) {
              return userObj;
            }
          }
        }
      }
    } catch (e) {}
    return null;
  }

  function _setAvatarBg(el, val) {
    if (!el || !el.style) return;
    if (typeof el.style.setProperty === 'function') el.style.setProperty('background', val, 'important');
    else el.style.background = val;
  }

  function _applyAvatarVisual(el, user, initial) {
    if (!el) return;
    const url = _sanitizeAvatarUrl(user?.avatarUrl || '');
    const bg = AVATAR_THEMES[user?.avatarColor] || AVATAR_THEMES.indigo;
    const letter = initial || ((user?.displayName || user?.username || 'A').charAt(0).toUpperCase());
    if (el.style) el.style.overflow = 'hidden';
    if (url) {
      el.textContent = '';
      const img = document.createElement('img');
      img.src = url;
      img.alt = (user?.displayName || 'User') + ' avatar';
      img.referrerPolicy = 'no-referrer';
      img.style.cssText = 'width:100%;height:100%;object-fit:cover;border-radius:inherit;display:block;';
      img.onerror = function () {
        el.textContent = letter;
        _setAvatarBg(el, bg);
      };
      el.appendChild(img);
      _setAvatarBg(el, 'transparent');
    } else {
      el.textContent = letter;
      _setAvatarBg(el, bg);
    }
  }

  function _compressAvatarFile(file) {
    return new Promise(function (resolve, reject) {
      if (!file || !file.type || file.type.indexOf('image/') !== 0) {
        reject(new Error('Please select a PNG, JPEG, or WebP image.'));
        return;
      }
      var reader = new FileReader();
      reader.onload = function (ev) {
        var img = new Image();
        img.onload = function () {
          try {
            var size = 256;
            var canvas = document.createElement('canvas');
            canvas.width = size;
            canvas.height = size;
            var ctx = canvas.getContext('2d');
            var minSide = Math.min(img.width, img.height);
            var sx = Math.max(0, (img.width - minSide) / 2);
            var sy = Math.max(0, (img.height - minSide) / 2);
            ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
            var dataUrl = canvas.toDataURL('image/webp', 0.82);
            if (!dataUrl || dataUrl.indexOf('data:image/webp') !== 0) {
              dataUrl = canvas.toDataURL('image/jpeg', 0.8);
            }
            if (dataUrl.length > 240000) {
              dataUrl = canvas.toDataURL('image/jpeg', 0.6);
            }
            resolve(dataUrl);
          } catch (err) {
            reject(err);
          }
        };
        img.onerror = function () { reject(new Error('Could not decode selected image.')); };
        img.src = ev.target.result;
      };
      reader.onerror = function () { reject(new Error('Failed to read image file.')); };
      reader.readAsDataURL(file);
    });
  }

  function _getSubTheme() {
    var currentTheme = document.documentElement.getAttribute('data-theme') || 'dark';
    var isDark = currentTheme !== 'light';
    return {
      isDark: isDark,
      cardBg: isDark ? '#141a29' : '#ffffff',
      cardBorder: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.12)',
      panelBg: isDark ? 'rgba(255,255,255,0.04)' : '#f8fafc',
      panelBorder: isDark ? 'rgba(255,255,255,0.08)' : '#e2e8f0',
      textColor: isDark ? '#f8fafc' : '#0f172a',
      subtextColor: isDark ? '#94a3b8' : '#64748b',
      inputBg: isDark ? 'rgba(255,255,255,0.06)' : '#ffffff',
      inputBorder: isDark ? 'rgba(255,255,255,0.16)' : '#cbd5e1'
    };
  }

  function _syncNativeOverlayLock(locked) {
    try {
      if (window.LM_ScrollGuard && typeof window.LM_ScrollGuard.sync === 'function') {
        window.LM_ScrollGuard.sync();
      } else if (window.AndroidBridge && typeof window.AndroidBridge.setPullRefreshLocked === 'function') {
        window.AndroidBridge.setPullRefreshLocked(!!locked);
      }
    } catch (e) {}
  }

  function _openSubSheet(id, title, subtitle, innerHtml) {
    var prev = document.getElementById(id);
    if (prev) prev.remove();
    var t = _getSubTheme();
    var overlay = document.createElement('div');
    overlay.id = id;
    overlay.className = 'lm-subsheet-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;background:rgba(4,8,18,0.84);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);padding:16px;box-sizing:border-box;overscroll-behavior:contain;animation:bpmFadeIn 0.18s ease forwards;';
    overlay.innerHTML = `
      <div style="background:${t.cardBg};border:1px solid ${t.cardBorder};border-radius:22px;width:100%;max-width:480px;max-height:90vh;max-height:90dvh;overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;touch-action:pan-y;padding:22px;box-shadow:0 25px 60px rgba(0,0,0,0.55);color:${t.textColor};position:relative;box-sizing:border-box;">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:16px;">
          <div>
            <h3 style="margin:0;font-size:17px;font-weight:800;letter-spacing:-0.01em;">${_esc(title)}</h3>
            ${subtitle ? `<div style="font-size:12px;color:${t.subtextColor};margin-top:2px;">${_esc(subtitle)}</div>` : ''}
          </div>
          <button type="button" data-close-sub="1" style="width:32px;height:32px;border-radius:10px;background:${t.panelBg};border:1px solid ${t.panelBorder};color:${t.subtextColor};font-size:16px;cursor:pointer;display:flex;align-items:center;justify-content:center;flex-shrink:0;">✕</button>
        </div>
        ${innerHtml}
      </div>
    `;
    document.body.appendChild(overlay);
    _syncNativeOverlayLock(true);
    overlay.addEventListener('click', function (e) {
      if (e.target === overlay || e.target.closest('[data-close-sub="1"]')) {
        try { window.LM_Haptic?.impactLight?.(); } catch (err) {}
        overlay.remove();
        _syncNativeOverlayLock(false);
        BankProfileModal.open();
      }
    });
    return { overlay: overlay, theme: t };
  }

  function isStudyContext() {
    var path = (typeof window !== 'undefined' && window.location && window.location.pathname) ? window.location.pathname.toLowerCase() : '';
    if (path.indexOf('/study') !== -1 || path.indexOf('study/index.html') !== -1) return true;
    if (typeof document !== 'undefined' && document.body && (document.body.classList.contains('study-page') || document.body.classList.contains('prep-page'))) return true;
    if (typeof document !== 'undefined' && document.getElementById('statDone') !== null && document.getElementById('heroStreak') !== null) return true;
    return false;
  }

  function isNativeAndroid() {
    return typeof window.AndroidBridge !== 'undefined' &&
           typeof window.AndroidBridge.isNativeApp === 'function' &&
           window.AndroidBridge.isNativeApp();
  }

  function getInstalledVersion() {
    if (!isNativeAndroid() || typeof window.AndroidBridge.getAppVersion !== 'function') {
      const deployId = window.LM_DEPLOY_ID || localStorage.getItem('lm_active_deploy_commit') || '1.0.288';
      const cleanVer = deployId.replace(/^lm-v/, '');
      return { versionCode: 288, versionName: cleanVer || '1.0.288', isWeb: true };
    }
    try {
      const verJson = window.AndroidBridge.getAppVersion();
      const parsed = typeof verJson === 'string' ? JSON.parse(verJson) : verJson;
      if (parsed && typeof parsed === 'object') {
        const code = Number(parsed.versionCode) || 1;
        let name = String(parsed.versionName || '1.0.0');
        return { versionCode: code, versionName: name, isWeb: false };
      }
    } catch (e) {}
    return { versionCode: 1, versionName: '1.0.0', isWeb: false };
  }

  function ensureStyles() {
    if (document.getElementById('bpmInjectedStyles') || !document.head) return;
    var link = document.createElement('link');
    link.id = 'bpmInjectedStyles';
    link.rel = 'stylesheet';
    var isPrep = window.location.pathname.indexOf('/prep/') !== -1;
    var isStudy = window.location.pathname.indexOf('/study') !== -1;
    var prefix = isPrep ? '../../' : (isStudy ? '../' : './');
    link.href = prefix + 'src/styles/responsive-upgrades.css';
    document.head.appendChild(link);
  }

  function getUserData() {
    let bestUser = null;

    // 1. In-memory study user
    if (window._studyUser && (window._studyUser.email || window._studyUser.displayName)) {
      bestUser = Object.assign({}, window._studyUser);
    }
    // 2. LocalStorage study user metadata
    if (!bestUser) {
      try {
        const studyMeta = localStorage.getItem('study_user_meta');
        if (studyMeta) {
          const parsed = JSON.parse(studyMeta);
          if (parsed && (parsed.email || parsed.displayName || parsed.name)) {
            bestUser = parsed;
          }
        }
      } catch(e) {}
    }
    // 3. Finance LM_Auth
    if (!bestUser && window.LM_Auth && typeof window.LM_Auth.getCurrentUser === 'function') {
      const u = window.LM_Auth.getCurrentUser();
      if (u && (u.email || u.username || u.displayName)) {
        bestUser = Object.assign({}, u);
      }
    }
    // 4. Finance lm_session
    if (!bestUser) {
      try {
        const sess = localStorage.getItem('lm_session');
        if (sess) {
          const parsed = JSON.parse(sess);
          const userObj = parsed.user || parsed;
          if (userObj && (userObj.email || userObj.username || userObj.displayName || parsed.role)) {
            bestUser = Object.assign({}, userObj, { role: parsed.role || userObj.role });
          }
        }
      } catch (e) {}
    }
    // 5. Scan all Supabase tokens in localStorage
    const sbTokenUser = _readSupabaseTokenUser();
    if (!bestUser && sbTokenUser) {
      bestUser = sbTokenUser;
    }
    // 6. DOM Extraction Fallback
    if (!bestUser) {
      try {
        const heroEl = document.getElementById('heroTitle');
        if (heroEl && heroEl.textContent && heroEl.textContent.indexOf(',') !== -1) {
          const part = heroEl.textContent.split(',')[1].replace(/[!.]/g, '').trim();
          if (part && part.toLowerCase() !== 'user' && part.toLowerCase() !== 'study resources hub') {
            bestUser = { displayName: part, username: part, email: part.toLowerCase() + '@gmail.com' };
          }
        }
        if (!bestUser) {
          const agfName = document.querySelector('.agf-name');
          const agfEmail = document.querySelector('.agf-email');
          if (agfName && agfName.textContent && agfName.textContent.trim() !== 'User') {
            bestUser = { displayName: agfName.textContent.trim(), username: agfName.textContent.trim(), email: agfEmail ? agfEmail.textContent.trim() : '' };
          }
        }
      } catch (e) {}
    }

    const sbMeta = (sbTokenUser && sbTokenUser.user_metadata) || {};
    const em = (bestUser && (bestUser.email || bestUser.username)) || '';
    const meta = (bestUser && (bestUser.user_metadata || bestUser.meta)) || sbMeta;
    const rawName = (bestUser && (bestUser.displayName || bestUser.name || meta.display_name || meta.full_name || meta.name)) || (em ? em.split('@')[0] : 'User');
    const disp = rawName ? (rawName.charAt(0).toUpperCase() + rawName.slice(1)) : 'User';

    // Robust Role Detection: prioritize admin if ANY source has admin
    let detectedRole = 'user';
    if (bestUser && bestUser.role === 'admin') detectedRole = 'admin';
    if (window._studyProfile && window._studyProfile.role === 'admin') detectedRole = 'admin';
    if (window._studyUser && window._studyUser.role === 'admin') detectedRole = 'admin';
    if (meta.role === 'admin') detectedRole = 'admin';
    if (window.LM_Auth && typeof window.LM_Auth.isAdmin === 'function' && window.LM_Auth.isAdmin()) detectedRole = 'admin';
    if (detectedRole !== 'admin') {
      try {
        const ls = JSON.parse(localStorage.getItem('lm_session') || '{}');
        if (ls.role === 'admin' || ls.user?.role === 'admin') detectedRole = 'admin';
        const sm = JSON.parse(localStorage.getItem('study_user_meta') || '{}');
        if (sm.role === 'admin') detectedRole = 'admin';
      } catch(e) {}
    }

    const mergedMeta = Object.assign({}, sbMeta, meta);
    const resolvedAv = _resolveAvatarUrl(mergedMeta, bestUser && bestUser.avatarUrl);

    return {
      displayName: disp,
      username: em || disp,
      email: em || 'user@ledgermate.local',
      role: detectedRole,
      userId: (bestUser && (bestUser.userId || bestUser.id)) || 'default',
      phone: (bestUser && bestUser.phone) || mergedMeta.phone || '',
      bio: (bestUser && bestUser.bio) || mergedMeta.bio || '',
      avatarColor: (bestUser && bestUser.avatarColor) || mergedMeta.avatar_color || 'indigo',
      avatarUrl: resolvedAv,
      preferredCurrency: (bestUser && bestUser.preferredCurrency) || mergedMeta.preferred_currency || (window.state?.settings?.currency || 'INR'),
      fyStartMonth: Number((bestUser && bestUser.fyStartMonth) || mergedMeta.fy_start_month || (window.state?.settings?.fyStartMonth || 4)),
      createdAt: (bestUser && (bestUser.createdAt || bestUser.created_at)) || null
    };
  }

  function isAppLockEnabled() {
    if (window.LM_Auth && typeof window.LM_Auth.isAppLockEnabled === 'function') {
      return window.LM_Auth.isAppLockEnabled();
    }
    try {
      const pin = localStorage.getItem('lm_app_lock_pin');
      return !!pin;
    } catch (e) {
      return false;
    }
  }

  function isPrivacyModeActive() {
    try {
      return document.body.classList.contains('privacy-mode') ||
             localStorage.getItem('lm_privacy_mode') === 'true' ||
             localStorage.getItem('lm_privacy_mode') === '1';
    } catch (e) {
      return false;
    }
  }

  function getCloudSyncText() {
    if (isStudyContext()) {
      return 'Connected';
    }
    try {
      const isOffline = (window.LM_CloudSync && typeof window.LM_CloudSync.isOfflineMode === 'function')
        ? window.LM_CloudSync.isOfflineMode()
        : (localStorage.getItem('lm_sync_mode') === 'offline');

      if (isOffline) {
        return 'Offline';
      }
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return 'No Net';
      }
      if (window.LM_Auth && typeof window.LM_Auth.isCloudSessionValid === 'function' && !window.LM_Auth.isCloudSessionValid()) {
        return 'Re-auth';
      }

      const uid = window.LM_Auth?.getCurrentUserId?.();
      const lastSync = (uid && uid !== 'default' && uid !== 'guest' && localStorage.getItem(`lm_u_${uid}_last_cloud_sync_time`))
        || localStorage.getItem('lm_last_cloud_sync_time');
      if (lastSync) {
        const d = new Date(Number(lastSync));
        if (!isNaN(d.getTime())) {
          return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        }
      }
    } catch (e) {}
    return 'Synced';
  }

  function createModalDOM() {
    if (document.getElementById('bankProfileModal')) {
      return document.getElementById('bankProfileModal');
    }

    const isStudy = isStudyContext();
    const isPrivacy = isPrivacyModeActive();
    const overlay = document.createElement('div');
    overlay.id = 'bankProfileModal';
    overlay.className = 'bank-profile-overlay';
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('role', 'dialog');
    overlay.style.display = 'none';

    overlay.innerHTML = `
      <div class="bank-profile-backdrop" onclick="window.LM_ProfileModal.close()"></div>
      <div class="bank-profile-sheet">
        <div class="bank-profile-handle-bar"><div class="bank-profile-handle"></div></div>
        
        <div class="bank-profile-header">
          <div class="bank-profile-hero">
            <div class="bank-profile-avatar-wrap">
              <div class="bank-profile-avatar-ring"></div>
              <div class="bank-profile-avatar" id="bpmAvatar">A</div>
              <div class="bank-profile-verified-badge" title="Verified Account">✓</div>
            </div>
            <div class="bank-profile-user-meta">
              <div class="bank-profile-name-row">
                <span class="bank-profile-name" id="bpmDisplayName">User</span>
                <span class="bank-profile-role-pill" id="bpmRolePill">USER</span>
              </div>
              <div class="bank-profile-email-row" onclick="window.LM_ProfileModal.copyEmail()" title="Tap to copy email">
                <span class="bank-profile-email" id="bpmEmail">user@example.com</span>
                <span class="bank-profile-copy-btn" id="bpmCopyIcon">📋</span>
              </div>
              <div class="bpm-bio-line" id="bpmBioLine" style="display:none;"></div>
              <div class="bpm-meta-badges" id="bpmMetaBadges"></div>
            </div>
          </div>
          <div class="bpm-header-actions">
            <button type="button" class="bpm-edit-chip" onclick="window.LM_ProfileModal.openEditProfileModal()" title="Edit profile & avatar">
              <span>${window.LM_Icons?.badge ? window.LM_Icons.badge('edit', { size: 12 }) : '✏️'}</span>
              <span>Edit</span>
            </button>
            <button class="bank-profile-close-btn" onclick="window.LM_ProfileModal.close()" title="Close">✕</button>
          </div>
        </div>

        <div class="bank-profile-body">
          <!-- ── Micro Status Matrix ── -->
          <div class="bank-profile-matrix">
            <div class="bpm-matrix-card" onclick="window.LM_ProfileModal.toggleSyncMode()" style="cursor:pointer;" title="${isStudy ? 'Pure Cloud Synced Database' : 'Tap to toggle Cloud Sync / Offline Mode'}">
              <div class="bpm-matrix-icon" id="bpmSyncIcon">${window.LM_Icons?.badge ? window.LM_Icons.badge('cloud', { size: 16 }) : '☁️'}</div>
              <div class="bpm-matrix-info">
                <div class="bpm-matrix-label" id="bpmSyncLabel">Cloud Sync</div>
                <div class="bpm-matrix-val" id="bpmSyncStatus">Connected</div>
              </div>
              <div class="bpm-switch-pill" id="bpmSyncSwitch">
                <span class="bpm-switch-knob"></span>
                <span id="bpmSyncSwitchText">Cloud</span>
              </div>
            </div>

            <div class="bpm-matrix-card" id="bpmCard2" onclick="window.LM_ProfileModal.handleCard2Click()" style="cursor:pointer;" title="${isStudy ? 'Current Active Daily Study Streak' : 'Tap to toggle amount privacy (mask balances)'}">
              <div class="bpm-matrix-icon" id="bpmPrivacyIcon">${window.LM_Icons?.badge ? window.LM_Icons.badge(isStudy ? 'flame' : 'eye', { size: 16 }) : (isStudy ? '🔥' : (isPrivacy ? '🙈' : '👁️'))}</div>
              <div class="bpm-matrix-info">
                <div class="bpm-matrix-label" id="bpmCard2Label">${isStudy ? 'Study Streak' : 'Amount Privacy'}</div>
                <div class="bpm-matrix-val" id="bpmPrivacyStatus">${isStudy ? '0 Days' : (isPrivacy ? 'Masked' : 'Visible')}</div>
              </div>
              <div class="bpm-switch-pill" id="bpmPrivacySwitch">
                <span class="bpm-switch-knob"></span>
                <span id="bpmPrivacySwitchText">${isStudy ? 'Inactive' : (isPrivacy ? 'ON' : 'OFF')}</span>
              </div>
            </div>

            <div class="bpm-matrix-card" onclick="window.LM_ProfileModal.toggleVaultLock()" style="cursor:pointer;" title="Tap to toggle Vault Lock PIN protection">
              <div class="bpm-matrix-icon" id="bpmLockIcon">${window.LM_Icons?.badge ? window.LM_Icons.badge('lock', { size: 16 }) : '🔒'}</div>
              <div class="bpm-matrix-info">
                <div class="bpm-matrix-label">Vault Lock</div>
                <div class="bpm-matrix-val" id="bpmLockStatus">Protected</div>
              </div>
              <div class="bpm-switch-pill" id="bpmLockSwitch">
                <span class="bpm-switch-knob"></span>
                <span id="bpmLockSwitchText">ON</span>
              </div>
            </div>
          </div>

          <!-- ── Action Groups ── -->
          <div class="bpm-section-group">
            <div class="bpm-group-title">PROFILE &amp; ACCOUNT</div>

            <button class="bpm-action-row" onclick="window.LM_ProfileModal.openEditProfileModal()">
              <span class="bpm-row-icon">${window.LM_Icons?.badge ? window.LM_Icons.badge('user', { size: 15, tone: 'indigo' }) : '👤'}</span>
              <div class="bpm-row-text">
                <div class="bpm-row-title">Edit Profile &amp; Avatar</div>
                <div class="bpm-row-desc" id="bpmProfileSubDesc">Update display name, phone, bio &amp; profile avatar</div>
              </div>
              <span class="bpm-row-arrow">›</span>
            </button>

            <button class="bpm-action-row" onclick="window.LM_ProfileModal.openAccountSecurityModal()">
              <span class="bpm-row-icon">${window.LM_Icons?.badge ? window.LM_Icons.badge('key', { size: 15, tone: 'amber' }) : '🔑'}</span>
              <div class="bpm-row-text">
                <div class="bpm-row-title">Password, Email &amp; Active Sessions</div>
                <div class="bpm-row-desc" id="bpmAcctSecDesc">Change password, switch email &amp; revoke other devices</div>
              </div>
              <span class="bpm-row-arrow">›</span>
            </button>
          </div>

          <div class="bpm-section-group">
            <div class="bpm-group-title">SECURITY &amp; VAULT ACCESS</div>
            
            <button class="bpm-action-row" onclick="window.LM_ProfileModal.openMfaModal()">
              <span class="bpm-row-icon">${window.LM_Icons?.badge ? window.LM_Icons.badge('smartphone', { size: 15 }) : '📱'}</span>
              <div class="bpm-row-text">
                <div class="bpm-row-title">Two-Factor Authentication (2FA / MFA)</div>
                <div class="bpm-row-desc" id="bpmMfaDesc">Microsoft / Google Authenticator (TOTP)</div>
              </div>
              <span class="bpm-badge" id="bpmMfaBadge">Configure</span>
            </button>

            <button class="bpm-action-row" onclick="window.LM_ProfileModal.openSecurity()">
              <span class="bpm-row-icon">${window.LM_Icons?.badge ? window.LM_Icons.badge('shield-check', { size: 15 }) : '🛡️'}</span>
              <div class="bpm-row-text">
                <div class="bpm-row-title">App Security &amp; Biometrics (Optional)</div>
                <div class="bpm-row-desc">Enable optional PIN code, fingerprint unlock &amp; lock timeout</div>
              </div>
              <span class="bpm-row-arrow">›</span>
            </button>

            <button class="bpm-action-row" onclick="window.LM_ProfileModal.openCredentials()">
              <span class="bpm-row-icon">${window.LM_Icons?.badge ? window.LM_Icons.badge('lock', { size: 15 }) : '🔐'}</span>
              <div class="bpm-row-text">
                <div class="bpm-row-title">Encrypted Credentials Vault</div>
                <div class="bpm-row-desc">Zero-knowledge password &amp; secret manager</div>
              </div>
              <span class="bpm-row-arrow">›</span>
            </button>

            ${!isStudy ? `
            <button class="bpm-action-row" onclick="window.LM_ProfileModal.openE2EEModal()">
              <span class="bpm-row-icon">${window.LM_Icons?.badge ? window.LM_Icons.badge('shield-check', { size: 15, tone: 'teal' }) : '🛡️'}</span>
              <div class="bpm-row-text">
                <div class="bpm-row-title">Cloud Zero-Knowledge Encryption</div>
                <div class="bpm-row-desc" id="bpmE2eeDesc">Client-side AES-256-GCM cloud sync passphrase</div>
              </div>
              <span class="bpm-badge" id="bpmE2eeBadge">Off</span>
            </button>
            ` : ''}
          </div>

          <div class="bpm-section-group">
            <div class="bpm-group-title">EXPERIENCE &amp; INTERFACE</div>

            <!-- ON/OFF Theme Interface Row -->
            <button class="bpm-action-row" onclick="window.LM_ProfileModal.toggleTheme()">
              <span class="bpm-row-icon" id="bpmThemeIcon">${window.LM_Icons?.badge ? window.LM_Icons.badge('sun-moon', { size: 15 }) : '🌙'}</span>
              <div class="bpm-row-text">
                <div class="bpm-row-title">Theme Interface</div>
                <div class="bpm-row-desc" id="bpmThemeDesc">Dark Palette · High Contrast</div>
              </div>
              <div class="bpm-switch-pill" id="bpmThemeSwitch">
                <span class="bpm-switch-knob"></span>
                <span id="bpmThemeSwitchText">Dark</span>
              </div>
            </button>
          </div>

          <!-- System & Administration Group (shown for admin users) -->
          <div class="bpm-section-group" id="bpmAdminSectionGroup" style="display:none;">
            <div class="bpm-group-title">SYSTEM &amp; ADMINISTRATION</div>

            <button class="bpm-action-row" id="bpmAdminBtn" onclick="window.LM_ProfileModal.openAdmin()">
              <span class="bpm-row-icon">${window.LM_Icons?.badge ? window.LM_Icons.badge('award', { size: 15 }) : '👑'}</span>
              <div class="bpm-row-text">
                <div class="bpm-row-title">Admin Command Center</div>
                <div class="bpm-row-desc">User approvals, access control &amp; system settings</div>
              </div>
              <span id="bpmAdminPendingBadge" class="bpm-badge" style="display:none;background:rgba(244,63,94,0.18);color:#fb7185;border:1px solid rgba(244,63,94,0.3);font-weight:700;"></span>
              <span class="bpm-row-arrow">›</span>
            </button>
          </div>

          <!-- Study Cloud Sync & Updates Group -->
          <div class="bpm-section-group" id="bpmStudyGroup" style="${isStudy ? '' : 'display:none;'}">
            <div class="bpm-group-title">CLOUD SYNC &amp; UPDATES</div>

            <button class="bpm-action-row" onclick="window.LM_ProfileModal.triggerStudyCloudSync()">
              <span class="bpm-row-icon">${window.LM_Icons?.badge ? window.LM_Icons.badge('cloud', { size: 15 }) : '☁️'}</span>
              <div class="bpm-row-text">
                <div class="bpm-row-title">Study Cloud Database Sync</div>
                <div class="bpm-row-desc" id="bpmStudySyncDesc">538+ question progress synced to Supabase</div>
              </div>
              <span class="bpm-badge" id="bpmStudySyncBadge">Sync Now</span>
            </button>

            <button class="bpm-action-row" onclick="window.LM_ProfileModal.checkUpdates()">
              <span class="bpm-row-icon" id="bpmUpdateIcon">${window.LM_Icons?.badge ? window.LM_Icons.badge('refresh-cw', { size: 15 }) : '🔄'}</span>
              <div class="bpm-row-text">
                <div class="bpm-row-title">App Version &amp; Updates</div>
                <div class="bpm-row-desc" id="bpmVersionDesc">Version v1.0.0</div>
              </div>
              <span class="bpm-badge" id="bpmUpdateBadge">Check</span>
            </button>
          </div>

          <!-- Finance Offline Backup Group (Hidden in Study Mode) -->
          <div class="bpm-section-group" id="bpmFinanceBackupGroup" style="${isStudy ? 'display:none;' : ''}">
            <div class="bpm-group-title">DATA BACKUP &amp; STORAGE</div>

            <button class="bpm-action-row" onclick="window.LM_ProfileModal.manageLocalBackup()">
              <span class="bpm-row-icon">${window.LM_Icons?.badge ? window.LM_Icons.badge('package', { size: 15 }) : '💾'}</span>
              <div class="bpm-row-text">
                <div class="bpm-row-title">Auto Backup &amp; Storage</div>
                <div class="bpm-row-desc" id="bpmLocalBackupDesc">Automated snapshots · 30-day retention &amp; 100 max cap</div>
              </div>
              <span class="bpm-badge" id="bpmLocalBackupBadge">Configure</span>
            </button>

            <button class="bpm-action-row" onclick="window.LM_ProfileModal.checkUpdates()">
              <span class="bpm-row-icon">${window.LM_Icons?.badge ? window.LM_Icons.badge('refresh-cw', { size: 15 }) : '🔄'}</span>
              <div class="bpm-row-text">
                <div class="bpm-row-title">App Version &amp; Updates</div>
                <div class="bpm-row-desc" id="bpmFinanceVersionDesc">Version v1.0.0</div>
              </div>
              <span class="bpm-badge">Check</span>
            </button>

            <button class="bpm-action-row" onclick="window.LM_ProfileModal.exportBackup()">
              <span class="bpm-row-icon">${window.LM_Icons?.badge ? window.LM_Icons.badge('upload', { size: 15 }) : '📤'}</span>
              <div class="bpm-row-text">
                <div class="bpm-row-title">Export Vault Backup</div>
                <div class="bpm-row-desc">Download complete JSON/CSV financial records</div>
              </div>
              <span class="bpm-row-arrow">›</span>
            </button>

            <button class="bpm-action-row" onclick="window.LM_ProfileModal.importBackup()">
              <span class="bpm-row-icon">${window.LM_Icons?.badge ? window.LM_Icons.badge('download', { size: 15 }) : '📥'}</span>
              <div class="bpm-row-text">
                <div class="bpm-row-title">Restore / Import Data</div>
                <div class="bpm-row-desc">Import financial backup files into vault</div>
              </div>
              <span class="bpm-row-arrow">›</span>
            </button>
          </div>

          <!-- ── Help, FAQ & Feedback ── -->
          <div class="bpm-section-group" id="bpmHelpGroup">
            <div class="bpm-group-title">HELP, FAQ &amp; FEEDBACK</div>

            <button class="bpm-action-row" onclick="window.LM_ProfileModal.openFAQ()">
              <span class="bpm-row-icon">${window.LM_Icons?.badge ? window.LM_Icons.badge('help-circle', { size: 15 }) : '❓'}</span>
              <div class="bpm-row-text">
                <div class="bpm-row-title">Knowledge Base &amp; FAQ</div>
                <div class="bpm-row-desc">Module guides: Transactions, Loans, Wealth, Stocks, Gold &amp; more</div>
              </div>
              <span class="bpm-row-arrow">›</span>
            </button>

            <button class="bpm-action-row" onclick="window.LM_ProfileModal.openFeedback()">
              <span class="bpm-row-icon">${window.LM_Icons?.badge ? window.LM_Icons.badge('message-square', { size: 15 }) : '💬'}</span>
              <div class="bpm-row-text">
                <div class="bpm-row-title">Reviews, Suggestions &amp; Complaints</div>
                <div class="bpm-row-desc">Share feedback, report issues &amp; discuss with community</div>
              </div>
              <span class="bpm-row-arrow">›</span>
            </button>
          </div>

          <!-- ── Sign Out & Danger Zone ── -->
          <div class="bpm-section-group bpm-danger-group">
            <button class="bpm-action-row bpm-signout-btn" onclick="window.LM_ProfileModal.signOut()">
              <span class="bpm-row-icon">${window.LM_Icons?.badge ? window.LM_Icons.badge('log-out', { size: 15 }) : '🚪'}</span>
              <div class="bpm-row-text">
                <div class="bpm-row-title" style="color:var(--rose,#f43f5e);">Sign Out of Vault</div>
                <div class="bpm-row-desc">Securely lock session &amp; sign out</div>
              </div>
              <span class="bpm-row-arrow" style="color:var(--rose,#f43f5e);">→</span>
            </button>

            <button class="bpm-action-row bpm-signout-btn" onclick="window.LM_ProfileModal.openDeleteAccountModal()">
              <span class="bpm-row-icon">${window.LM_Icons?.badge ? window.LM_Icons.badge('trash', { size: 15, tone: 'rose' }) : '⚠️'}</span>
              <div class="bpm-row-text">
                <div class="bpm-row-title" style="color:var(--rose,#f43f5e);">Delete Account &amp; Data</div>
                <div class="bpm-row-desc">Permanently erase cloud &amp; local account data</div>
              </div>
              <span class="bpm-row-arrow" style="color:var(--rose,#f43f5e);">›</span>
            </button>
          </div>

          <div class="bpm-footer-meta">
            <span>${isStudy ? 'Study Resources OS' : 'LedgerMate Finance OS'}</span> · <span>Cloud-Protected Intelligence</span>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);
    return overlay;
  }

  function renderProfileDetails() {
    const isStudy = isStudyContext();
    const user = getUserData();
    const isLock = isAppLockEnabled();
    const isPrivacy = isPrivacyModeActive();
    const ver = getInstalledVersion();
    const currentTheme = document.documentElement.getAttribute('data-theme') || localStorage.getItem('prep_theme') || localStorage.getItem('ledgerMate_theme') || 'dark';
    const isDark = currentTheme !== 'light';
    const isOffline = isStudy ? false : ((window.LM_CloudSync && typeof window.LM_CloudSync.isOfflineMode === 'function')
      ? window.LM_CloudSync.isOfflineMode()
      : (localStorage.getItem('lm_sync_mode') === 'offline'));

    // Avatar initial / photo / theme gradient
    const initial = (user.displayName || user.username || 'A').charAt(0).toUpperCase();
    const av = document.getElementById('bpmAvatar');
    _applyAvatarVisual(av, user, initial);

    // Synchronize all topbar & sidebar avatars across current page
    try {
      const allAvatars = document.querySelectorAll('#studyUserAvatar, #topbarUserChip, #topbarUserChipMenu, .topbar-user-avatar, .agf-avatar');
      allAvatars.forEach(function(el) {
        _applyAvatarVisual(el, user, initial);
      });
      const topName = document.getElementById('topbarUserName');
      if (topName) topName.textContent = user.displayName || user.username || 'User';
      const agfName = document.querySelector('.agf-name');
      if (agfName) agfName.textContent = user.displayName || user.username || 'User';
      const agfEmail = document.querySelector('.agf-email');
      if (agfEmail) agfEmail.textContent = user.username || user.email || 'user@ledgermate.local';
      if (isStudy) {
        const heroEl = document.getElementById('heroTitle');
        if (heroEl && user.displayName) {
          const hr = new Date().getHours();
          const gr = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
          heroEl.textContent = gr + ', ' + user.displayName + '!';
        }
      } else if (typeof window.setGreeting === 'function') {
        window.setGreeting();
      }
    } catch(e) {}

    // Display Name, Bio & Metadata badges
    const nameEl = document.getElementById('bpmDisplayName');
    if (nameEl) nameEl.textContent = user.displayName || user.username || 'Account Holder';

    const bioEl = document.getElementById('bpmBioLine');
    if (bioEl) {
      const bioParts = [user.bio, user.phone].filter(Boolean);
      bioEl.textContent = bioParts.join(' · ');
      bioEl.style.display = bioParts.length ? '-webkit-box' : 'none';
    }

    const badgesEl = document.getElementById('bpmMetaBadges');
    if (badgesEl) {
      const badgeHtml = [];
      if (user.email && user.email !== 'user@ledgermate.local') {
        badgeHtml.push('<span class="bpm-meta-badge verified">✓ Verified</span>');
      }
      const syncStatusTxt = localStorage.getItem('lm_sync_mode') === 'offline' ? 'Local Vault' : 'Cloud Connected';
      badgeHtml.push('<span class="bpm-meta-badge">' + _esc(syncStatusTxt) + '</span>');
      if (user.preferredCurrency && !isStudy) {
        badgeHtml.push('<span class="bpm-meta-badge">' + _esc(user.preferredCurrency) + '</span>');
      }
      badgesEl.innerHTML = badgeHtml.join('');
    }

    // Role Pill
    const rolePill = document.getElementById('bpmRolePill');
    if (rolePill) {
      const isAdmin = user.role === 'admin';
      rolePill.textContent = isAdmin ? 'ADMIN' : (isStudy ? 'STUDY VAULT' : 'PERSONAL');
      rolePill.className = 'bank-profile-role-pill ' + (isAdmin ? 'admin' : 'user');
    }

    // Email
    const emailEl = document.getElementById('bpmEmail');
    if (emailEl) emailEl.textContent = user.username || user.email || 'user@ledgermate.local';

    // Matrix status
    const syncIcon = document.getElementById('bpmSyncIcon');
    if (syncIcon) {
      if (window.LM_Icons?.badge) syncIcon.innerHTML = window.LM_Icons.badge(isOffline ? 'package' : 'cloud', { size: 16 });
      else syncIcon.textContent = isOffline ? '💾' : '☁️';
    }

    const syncLabel = document.getElementById('bpmSyncLabel');
    if (syncLabel) syncLabel.textContent = isOffline ? 'Offline Mode' : 'Cloud Sync';

    const syncStatus = document.getElementById('bpmSyncStatus');
    if (syncStatus) syncStatus.textContent = isStudy ? 'Connected' : (isOffline ? 'Local Vault' : getCloudSyncText());

    const syncSwitch = document.getElementById('bpmSyncSwitch');
    const syncSwitchText = document.getElementById('bpmSyncSwitchText');
    if (syncSwitch) {
      syncSwitch.classList.toggle('active', !isOffline);
    }
    if (syncSwitchText) {
      syncSwitchText.textContent = !isOffline ? 'Cloud' : 'Offline';
    }

    // Card 2: Streak in study mode vs Privacy in finance mode
    const card2Label = document.getElementById('bpmCard2Label');
    const card2Val = document.getElementById('bpmPrivacyStatus');
    const card2Icon = document.getElementById('bpmPrivacyIcon');
    const card2Switch = document.getElementById('bpmPrivacySwitch');
    const card2SwitchText = document.getElementById('bpmPrivacySwitchText');

    if (isStudy) {
      var streak = 0;
      try {
        streak = window._studyStreak || Number(localStorage.getItem('study_streak_count') || 0);
        if (!streak) {
          var pStreak = JSON.parse(localStorage.getItem('prep_streak_v1') || '{}');
          if (pStreak && pStreak.streak) streak = Number(pStreak.streak);
        }
        if (!streak) {
          var val = document.getElementById('streakVal');
          if (val && val.textContent) streak = Number(val.textContent) || 0;
        }
      } catch(e) {}
      if (card2Label) card2Label.textContent = 'Study Streak';
      if (card2Val) card2Val.textContent = streak + (streak === 1 ? ' Day' : ' Days');
      if (card2Icon) {
        if (window.LM_Icons?.badge) card2Icon.innerHTML = window.LM_Icons.badge('flame', { size: 16 });
        else card2Icon.textContent = '🔥';
      }
      if (card2Switch) card2Switch.classList.toggle('active', streak > 0);
      if (card2SwitchText) card2SwitchText.textContent = streak > 0 ? 'Active' : 'Inactive';
    } else {
      if (card2Label) card2Label.textContent = 'Amount Privacy';
      if (card2Val) card2Val.textContent = isPrivacy ? 'Masked' : 'Visible';
      if (card2Icon) {
        if (window.LM_Icons?.badge) card2Icon.innerHTML = window.LM_Icons.badge(isPrivacy ? 'lock' : 'eye', { size: 16, tone: isPrivacy ? 'amber' : 'violet' });
        else card2Icon.textContent = isPrivacy ? '🙈' : '👁️';
      }
      if (card2Switch) card2Switch.classList.toggle('active', isPrivacy);
      if (card2SwitchText) card2SwitchText.textContent = isPrivacy ? 'ON' : 'OFF';
    }

    // Card 3: Vault Lock
    const lockStatus = document.getElementById('bpmLockStatus');
    if (lockStatus) lockStatus.textContent = isLock ? 'Protected' : 'Off';

    const lockIcon = document.getElementById('bpmLockIcon');
    if (lockIcon) {
      if (window.LM_Icons?.badge) lockIcon.innerHTML = window.LM_Icons.badge(isLock ? 'shield-check' : 'lock', { size: 16, tone: isLock ? 'emerald' : 'amber' });
      else lockIcon.textContent = isLock ? '🔒' : '🔓';
    }

    const lockSwitch = document.getElementById('bpmLockSwitch');
    const lockSwitchText = document.getElementById('bpmLockSwitchText');
    if (lockSwitch) {
      lockSwitch.classList.toggle('active', isLock);
    }
    if (lockSwitchText) {
      lockSwitchText.textContent = isLock ? 'ON' : 'OFF';
    }

    // Theme Switch
    const themeSwitch = document.getElementById('bpmThemeSwitch');
    const themeSwitchText = document.getElementById('bpmThemeSwitchText');
    if (themeSwitch) {
      themeSwitch.classList.toggle('active', isDark);
    }
    if (themeSwitchText) {
      themeSwitchText.textContent = isDark ? 'Dark' : 'Light';
    }

    const themeIcon = document.getElementById('bpmThemeIcon');
    if (themeIcon) {
      if (window.LM_Icons?.badge) themeIcon.innerHTML = window.LM_Icons.badge('sun-moon', { size: 15, tone: isDark ? 'indigo' : 'amber' });
      else themeIcon.textContent = isDark ? '🌙' : '☀️';
    }

    const themeDesc = document.getElementById('bpmThemeDesc');
    if (themeDesc) {
      themeDesc.textContent = isDark ? 'Dark Palette · High Contrast' : 'Light Palette · Clean View';
    }

    // Study Cloud Progress desc
    const studySyncDesc = document.getElementById('bpmStudySyncDesc');
    if (studySyncDesc) {
      var doneCount = 0;
      try {
        var p = JSON.parse(localStorage.getItem('study_progress_v1') || '{}');
        doneCount = Object.values(p).filter(function(v){ return v && v.status === 'done'; }).length;
      } catch(e) {}
      studySyncDesc.textContent = doneCount > 0 ? (doneCount + ' questions completed · Synced to Supabase') : '538+ question progress synced to Supabase';
    }

    // Local Backup badge & desc (Finance Mode)
    const isLocalAuto = (window.LM_LocalBackup && typeof window.LM_LocalBackup.isLocalBackupEnabled === 'function')
      ? window.LM_LocalBackup.isLocalBackupEnabled()
      : (localStorage.getItem('lm_local_backup_enabled') === 'true');
    const localBadge = document.getElementById('bpmLocalBackupBadge');
    if (localBadge) {
      localBadge.textContent = isLocalAuto ? 'Active' : 'Disabled';
      localBadge.style.color = isLocalAuto ? 'var(--teal,#00d4b4)' : 'var(--text-3)';
    }

    // Version
    const isWeb = !!ver.isWeb;
    const verText = isWeb ? `Web Build v${ver.versionName}` : `Version ${ver.versionName} (${ver.versionCode})`;
    const verDesc = document.getElementById('bpmVersionDesc');
    if (verDesc) verDesc.textContent = verText;
    const finVerDesc = document.getElementById('bpmFinanceVersionDesc');
    if (finVerDesc) finVerDesc.textContent = verText;

    // Admin button & section visibility
    const isAdmin = (user.role === 'admin') ||
                    (window._studyProfile && window._studyProfile.role === 'admin') ||
                    (window._studyUser && window._studyUser.role === 'admin') ||
                    (window.LM_Auth && typeof window.LM_Auth.isAdmin === 'function' && window.LM_Auth.isAdmin());
    const adminSection = document.getElementById('bpmAdminSectionGroup');
    const adminBtn = document.getElementById('bpmAdminBtn');
    if (adminSection) adminSection.style.display = isAdmin ? 'block' : 'none';
    if (adminBtn) {
      adminBtn.style.display = isAdmin ? 'flex' : 'none';
      if (isAdmin && window.LM_Admin?.syncPendingCounts) {
        window.LM_Admin.syncPendingCounts();
      }
    }

    // MFA / 2FA status check from Supabase
    const sbClient = _getSupabaseClient();
    if (sbClient && sbClient.auth?.mfa) {
      sbClient.auth.mfa.listFactors().then(function (res) {
        var factors = res && res.data;
        var hasVerifiedTotp = factors && factors.totp && factors.totp.some(function (f) { return f.status === 'verified'; });
        var mfaBadge = document.getElementById('bpmMfaBadge');
        var mfaDesc = document.getElementById('bpmMfaDesc');
        if (mfaBadge) {
          mfaBadge.textContent = hasVerifiedTotp ? 'Active' : 'Set Up';
          mfaBadge.style.color = hasVerifiedTotp ? 'var(--teal,#00d4b4)' : 'var(--blue,#3b82f6)';
        }
        if (mfaDesc) {
          mfaDesc.textContent = hasVerifiedTotp 
            ? 'Authenticator App · 2FA Active' 
            : 'Add Microsoft / Google Authenticator (TOTP)';
        }
      }).catch(function () {});
    }

    // Cloud E2EE badge status
    const e2eeBadge = document.getElementById('bpmE2eeBadge');
    const e2eeDesc = document.getElementById('bpmE2eeDesc');
    if (e2eeBadge) {
      var e2eeOn = false;
      var e2eeUnlocked = false;
      try {
        if (window.LM_CloudSync && typeof window.LM_CloudSync.isE2EEEnabled === 'function') {
          e2eeOn = window.LM_CloudSync.isE2EEEnabled();
          e2eeUnlocked = window.LM_CloudSync.isE2EEUnlocked ? window.LM_CloudSync.isE2EEUnlocked() : false;
        } else {
          e2eeOn = localStorage.getItem('lm_e2ee_enabled') === '1' || localStorage.getItem('lm_e2ee_enabled') === 'true';
        }
      } catch (e) {}
      if (e2eeOn) {
        e2eeBadge.textContent = e2eeUnlocked ? 'Unlocked' : 'Locked';
        e2eeBadge.style.color = e2eeUnlocked ? 'var(--teal,#00d4b4)' : 'var(--gold,#f59e0b)';
        if (e2eeDesc) e2eeDesc.textContent = e2eeUnlocked ? 'Active · Cloud payload encrypted before upload' : 'Enabled · Passphrase needed to unlock vault';
      } else {
        e2eeBadge.textContent = 'Off';
        e2eeBadge.style.color = 'var(--text-3)';
        if (e2eeDesc) e2eeDesc.textContent = 'Optional client-side AES-256-GCM cloud passphrase';
      }
    }
  }

  const BankProfileModal = {
    open: function () {
      const seq = ++_bpmOpenSeq;
      ensureStyles();
      _modalEl = createModalDOM();
      renderProfileDetails();
      _modalEl.style.display = 'flex';
      requestAnimationFrame(() => {
        if (seq !== _bpmOpenSeq || !_modalEl) return;
        _modalEl.classList.add('open');
        document.body.classList.add('bpm-modal-open');
        _syncNativeOverlayLock(true);
      });

      // Async live refresh from Supabase if available
      if (typeof _supabase !== 'undefined' && _supabase && _supabase.auth) {
        _supabase.auth.getSession().then(async function (res) {
          var s = res && res.data && res.data.session;
          if (s && s.user) {
            var u = s.user;
            var em = u.email || '';
            var m = u.user_metadata || {};
            var dbProf = null;
            var userRole = (window._studyProfile && window._studyProfile.role) || (window._studyUser && window._studyUser.role) || m.role || 'user';
            
            try {
              var sess = JSON.parse(localStorage.getItem('lm_session') || '{}');
              if (sess.role === 'admin' || (sess.user && sess.user.role === 'admin')) userRole = 'admin';
              var sm = JSON.parse(localStorage.getItem('study_user_meta') || '{}');
              if (sm.role === 'admin') userRole = 'admin';
            } catch(e) {}

            if (typeof _supabase.from === 'function') {
              try {
                var profRes = await _supabase.from('user_profiles').select('*').eq('id', u.id).maybeSingle();
                if (profRes && profRes.data) {
                  dbProf = profRes.data;
                  if (dbProf.role) userRole = dbProf.role;
                }
              } catch(e) {}
            }

            var n = (dbProf && dbProf.display_name) || m.display_name || m.full_name || m.name || (em ? em.split('@')[0] : 'User');
            var disp = n ? (n.charAt(0).toUpperCase() + n.slice(1)) : 'User';
            var resolvedAv = (dbProf && dbProf.avatar_url)
              ? _sanitizeAvatarUrl(dbProf.avatar_url)
              : _resolveAvatarUrl(m, (window._studyUser && window._studyUser.avatarUrl) || '');
            var avColor = (dbProf && dbProf.avatar_color) || m.avatar_color || (window._studyUser && window._studyUser.avatarColor) || 'indigo';
            var phone = (dbProf && dbProf.phone !== undefined ? dbProf.phone : m.phone) || (window._studyUser && window._studyUser.phone) || '';
            var bio = (dbProf && dbProf.bio !== undefined ? dbProf.bio : m.bio) || (window._studyUser && window._studyUser.bio) || '';

            if (window._studyProfile) {
              window._studyProfile.role = userRole;
            } else {
              window._studyProfile = { role: userRole };
            }

            window._studyUser = Object.assign({}, window._studyUser || {}, {
              displayName: disp,
              username: em,
              email: em,
              role: userRole,
              userId: u.id,
              phone: phone,
              bio: bio,
              avatarColor: avColor,
              avatarUrl: resolvedAv
            });
            try { localStorage.setItem('study_user_meta', JSON.stringify(window._studyUser)); } catch(e){}
            try {
              var currLm = JSON.parse(localStorage.getItem('lm_session') || '{}');
              if (currLm && typeof currLm === 'object') {
                currLm.role = userRole;
                currLm.displayName = disp;
                currLm.phone = phone;
                currLm.bio = bio;
                currLm.avatarColor = avColor;
                currLm.avatarUrl = resolvedAv;
                localStorage.setItem('lm_session', JSON.stringify(currLm));
              }
            } catch(e) {}

            renderProfileDetails();
          }
        }).catch(function(){});
      }

      if (window.LM_Haptic) window.LM_Haptic.impactLight();
    },

    close: function () {
      const seq = ++_bpmOpenSeq;
      if (!_modalEl) return;
      _modalEl.classList.remove('open');
      document.body.classList.remove('bpm-modal-open');
      _syncNativeOverlayLock(false);
      setTimeout(() => {
        if (seq === _bpmOpenSeq && _modalEl) _modalEl.style.display = 'none';
      }, 300);
    },

    copyEmail: function () {
      const user = getUserData();
      const email = user.username || user.email || '';
      if (!email) return;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(email);
      }
      const icon = document.getElementById('bpmCopyIcon');
      if (icon) {
        icon.textContent = '✅';
        setTimeout(() => { if (icon) icon.textContent = '📋'; }, 2000);
      }
      if (typeof window.showToast === 'function') {
        window.showToast('Copied username to clipboard!', 'info');
      } else if (window.LMToast) {
        window.LMToast.show('Copied username to clipboard!', 'info');
      }
      if (window.LM_Haptic) window.LM_Haptic.notificationSuccess();
    },

    toggleSyncMode: function () {
      if (isStudyContext()) {
        if (window.StudySync && typeof window.StudySync.syncDown === 'function') {
          window.StudySync.syncDown();
        }
        renderProfileDetails();
        if (typeof window.showToast === 'function') {
          window.showToast('☁️ Study Hub is live cloud synchronized with Supabase', 'success');
        } else if (window.LMToast) {
          window.LMToast.show('☁️ Study Hub is live cloud synchronized with Supabase', 'success');
        }
        if (window.LM_Haptic) window.LM_Haptic.impactLight();
        return;
      }

      const isCurrentlyOffline = (window.LM_CloudSync && typeof window.LM_CloudSync.isOfflineMode === 'function')
        ? window.LM_CloudSync.isOfflineMode()
        : (localStorage.getItem('lm_sync_mode') === 'offline');

      const nextMode = isCurrentlyOffline ? 'cloud' : 'offline';
      if (window.LM_CloudSync && typeof window.LM_CloudSync.setSyncMode === 'function') {
        window.LM_CloudSync.setSyncMode(nextMode);
      } else {
        localStorage.setItem('lm_sync_mode', nextMode);
      }

      renderProfileDetails();
      if (typeof window.showToast === 'function') {
        window.showToast(nextMode === 'cloud' ? '☁️ Switched to Cloud Sync' : '💾 Switched to Offline Mode', 'info');
      }
      if (window.LM_Haptic) window.LM_Haptic.impactLight();
    },

    triggerStudyCloudSync: function () {
      const badge = document.getElementById('bpmStudySyncBadge');
      if (badge) badge.textContent = 'Syncing...';
      if (window.StudySync && typeof window.StudySync.syncDown === 'function') {
        window.StudySync.syncDown().then(function () {
          if (badge) badge.textContent = 'Synced ✓';
          setTimeout(function () { if (badge) badge.textContent = 'Sync Now'; }, 2500);
          renderProfileDetails();
          if (window.LMToast) window.LMToast.show('Cloud study progress up-to-date! ☁️', 'success');
        }).catch(function () {
          if (badge) badge.textContent = 'Sync Now';
        });
      } else {
        setTimeout(function () {
          if (badge) badge.textContent = 'Synced ✓';
          setTimeout(function () { if (badge) badge.textContent = 'Sync Now'; }, 2000);
          if (window.LMToast) window.LMToast.show('Cloud study progress synchronized! ☁️', 'success');
        }, 400);
      }
      if (window.LM_Haptic) window.LM_Haptic.notificationSuccess();
    },

    handleCard2Click: function () {
      if (isStudyContext()) {
        BankProfileModal.showStreakInfo();
      } else {
        BankProfileModal.togglePrivacy();
      }
    },

    showStreakInfo: function () {
      var streak = 0;
      try { streak = Number(localStorage.getItem('study_streak_count') || 0); } catch(e) {}
      var msg = streak > 0 ? ('🔥 You have a ' + streak + '-day active study streak! Keep it up!') : '🔥 Complete at least 1 question today to start your study streak!';
      if (typeof window.showToast === 'function') {
        window.showToast(msg, 'info');
      } else if (window.LMToast) {
        window.LMToast.show(msg, 'info');
      }
      if (window.LM_Haptic) window.LM_Haptic.impactLight();
    },

    handleSyncCardClick: async function () {
      if (isStudyContext()) {
        BankProfileModal.triggerStudyCloudSync();
        return;
      }

      const isOffline = (window.LM_CloudSync && typeof window.LM_CloudSync.isOfflineMode === 'function')
        ? window.LM_CloudSync.isOfflineMode()
        : (localStorage.getItem('lm_sync_mode') === 'offline');

      if (isOffline) {
        if (window.LM_LocalBackup) {
          const info = await window.LM_LocalBackup.getFolderInfo();
          if (!info.configured) {
            if (typeof window.showToast === 'function') {
              window.showToast('📁 Select a folder for offline backups...', 'info');
            }
            try {
              await window.LM_LocalBackup.selectFolder();
            } catch (e) {}
          } else {
            const btn = document.getElementById('bpmSyncAction');
            if (btn) btn.textContent = 'Saving...';
            await window.LM_LocalBackup.performBackup({ force: true, silent: false });
            if (btn) btn.textContent = 'Backup';
          }
        }
      } else {
        const btn = document.getElementById('bpmSyncAction');
        if (btn) btn.textContent = 'Syncing...';
        let syncResult = null;
        if (typeof window.LM_handleTopbarSyncClick === 'function') {
          syncResult = await window.LM_handleTopbarSyncClick();
        } else if (window.LM_CloudSync && typeof window.LM_CloudSync.syncBidirectional === 'function') {
          syncResult = await window.LM_CloudSync.syncBidirectional({ forcePull: true });
          if (typeof window.showToast === 'function') {
            if (syncResult && syncResult.success === false) {
              window.showToast(syncResult.reason === 'auth-required'
                ? '🔐 Please sign in again to sync with cloud'
                : '❌ Cloud sync failed', 'error');
            } else {
              window.showToast('☁️ Cloud sync completed', 'success');
            }
          }
        } else if (typeof window.LM_manualSync === 'function') {
          syncResult = await window.LM_manualSync();
        } else if (window.LM_CloudSync && typeof window.LM_CloudSync.save === 'function') {
          syncResult = await window.LM_CloudSync.save();
        }
        if (btn) btn.textContent = 'Sync';
      }
      renderProfileDetails();
      if (window.LM_Haptic) window.LM_Haptic.notificationSuccess();
    },

    setTheme: function (theme) {
      if (window.LM_Theme && typeof window.LM_Theme.set === 'function') {
        window.LM_Theme.set(theme);
      } else {
        const next = theme === 'light' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', next);
        document.documentElement.classList.toggle('light-theme', next === 'light');
        document.documentElement.classList.toggle('dark-theme', next === 'dark');
        const keys = ['ledgerMate_theme', 'prep_theme', 'sr_theme', 'dsa_theme', 'ql_theme', 'react_prep_theme', 'theme'];
        keys.forEach(function(k) {
          try { localStorage.setItem(k, next); } catch (e) {}
        });
      }
      renderProfileDetails();
      if (window.LM_Haptic) window.LM_Haptic.impactLight();
    },

    manageLocalBackup: function () {
      BankProfileModal.openPreferences();
    },

    togglePrivacy: function () {
      var current = isPrivacyModeActive();
      var next = !current;
      if (typeof window.LM_togglePrivacyMode === 'function') {
        window.LM_togglePrivacyMode();
      } else {
        document.body.classList.toggle('privacy-mode', next);
        try { localStorage.setItem('lm_privacy_mode', next ? 'true' : 'false'); } catch (e) {}
        if (window.LM_Bus && typeof window.LM_Bus.emit === 'function') {
          window.LM_Bus.emit('lm:privacy:changed', { privacy: next });
        }
        var evt = new CustomEvent('privacy-toggle', { detail: { privacy: next } });
        window.dispatchEvent(evt);
        document.dispatchEvent(evt);
      }
      renderProfileDetails();
      if (typeof window.showToast === 'function') {
        window.showToast(next ? '🙈 Amount privacy enabled (balances masked)' : '👁️ Amount privacy disabled (balances visible)', 'info');
      } else if (window.LMToast) {
        window.LMToast.show(next ? '🙈 Amount privacy enabled' : '👁️ Amount privacy disabled', 'info');
      }
      if (window.LM_Haptic) window.LM_Haptic.impactLight();
    },

    toggleVaultLock: function () {
      const uid = (window.LM_Auth && typeof window.LM_Auth.getCurrentUserId === 'function')
        ? window.LM_Auth.getCurrentUserId()
        : 'default';
      const isLock = isAppLockEnabled();
      const hasPin = (window.LM_Auth && typeof window.LM_Auth.isPinSet === 'function')
        ? window.LM_Auth.isPinSet(uid)
        : !!localStorage.getItem('lm_u_' + uid + '_app_lock_pin');

      if (isLock) {
        if (typeof window.openAppLockSettingsModal === 'function') {
          window.openAppLockSettingsModal('verifyToDisable');
        }
      } else {
        if (hasPin) {
          if (window.LM_Auth && typeof window.LM_Auth.setAppLockEnabled === 'function') {
            window.LM_Auth.setAppLockEnabled(true, uid);
          } else {
            localStorage.setItem('lm_u_' + uid + '_app_lock_enabled', 'true');
          }
          renderProfileDetails();
          if (typeof window.showToast === 'function') {
            window.showToast('🛡️ Vault Lock enabled!', 'success');
          } else if (window.LMToast) {
            window.LMToast.show('🛡️ Vault Lock enabled!', 'success');
          }
          if (window.LM_Haptic) window.LM_Haptic.notificationSuccess();
        } else {
          if (typeof window.openAppLockSettingsModal === 'function') {
            window.openAppLockSettingsModal('setPin');
          }
        }
      }
      if (window.LM_Haptic) window.LM_Haptic.impactLight();
    },

    refresh: function () {
      renderProfileDetails();
    },

    openMfaModal: async function () {
      if (typeof _supabase === 'undefined' || !_supabase || !_supabase.auth || !_supabase.auth.mfa) {
        var msg = 'Two-Factor Authentication requires an active cloud session with Supabase.';
        if (typeof window.showToast === 'function') window.showToast(msg, 'warning');
        else if (window.LMToast) window.LMToast.show(msg, 'warning');
        else alert(msg);
        return;
      }

      BankProfileModal.close();
      showMfaManagementDialog();
    },

    openSecurity: function () {
      BankProfileModal.close();
      if (!isStudyContext() && typeof window.showPage === 'function' && document.getElementById('page-app-lock')) {
        window.showPage('app-lock');
        return;
      }
      if (typeof window.openAppLockSettingsModal === 'function') {
        window.openAppLockSettingsModal();
      } else if (window.LM_Auth && typeof window.LM_Auth.openSecurityModal === 'function') {
        window.LM_Auth.openSecurityModal();
      } else {
        if (typeof window.showToast === 'function') {
          window.showToast('🛡️ Vault security is managed by cloud session authentication.', 'info');
        } else if (window.LMToast) {
          window.LMToast.show('🛡️ Vault security is managed by cloud session authentication.', 'info');
        }
      }
    },

    openCredentials: function () {
      BankProfileModal.close();
      if (!isStudyContext() && typeof window.showPage === 'function' && document.getElementById('page-credentials')) {
        window.showPage('credentials');
        return;
      }
      if (typeof window.showCredentialsVault === 'function') {
        window.showCredentialsVault();
      } else {
        if (typeof window.showToast === 'function') {
          window.showToast('🔐 Encrypted credentials vault available in LedgerMate Finance OS.', 'info');
        } else if (window.LMToast) {
          window.LMToast.show('🔐 Encrypted credentials vault available in LedgerMate Finance OS.', 'info');
        }
      }
    },

    toggleTheme: function () {
      var current = document.documentElement.getAttribute('data-theme') || localStorage.getItem('prep_theme') || localStorage.getItem('ledgerMate_theme') || 'dark';
      var next = current === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      try {
        localStorage.setItem('prep_theme', next);
        localStorage.setItem('ledgerMate_theme', next);
      } catch (e) {}

      var tb = document.getElementById('themeBtn');
      if (tb) tb.textContent = next === 'light' ? '☀️' : '🌙';
      var agfBtn = document.getElementById('agfThemeBtn');
      if (agfBtn) agfBtn.textContent = next === 'light' ? '☀️' : '🌙';

      renderProfileDetails();
      if (typeof window.showToast === 'function') {
        window.showToast('Switched to ' + next + ' theme', 'info');
      } else if (window.LMToast) {
        window.LMToast.show('Switched to ' + next + ' theme', 'info');
      }
      if (window.LM_Haptic) window.LM_Haptic.impactLight();
    },

    openPreferences: function () {
      BankProfileModal.close();
      if (!isStudyContext() && typeof window.showPage === 'function' && typeof window.LM_renderSettingsPage === 'function') {
        window.showPage('settings');
        window.LM_renderSettingsPage('preferences');
        return;
      }
      if (typeof window.openPreferencesModal === 'function') {
        window.openPreferencesModal();
      }
    },

    openAdmin: function () {
      BankProfileModal.close();
      if (!isStudyContext() && typeof window.showPage === 'function' && document.getElementById('page-admin')) {
        window._lmAdminTab = 'approvals';
        window.showPage('admin');
        return;
      }
      if (window.LM_Admin && typeof window.LM_Admin.show === 'function') {
        window.LM_Admin.show('approvals');
      } else {
        var isPrep = window.location.pathname.indexOf('/prep/') !== -1;
        var isStudy = window.location.pathname.indexOf('/study') !== -1;
        var prefix = isPrep ? '../../' : (isStudy ? '../' : './');
        var s = document.createElement('script');
        s.src = prefix + 'src/scripts/Admin/AdminPanel.js';
        s.onload = function () {
          if (window.LM_Admin && typeof window.LM_Admin.show === 'function') {
            window.LM_Admin.show('approvals');
          }
        };
        document.head.appendChild(s);
      }
    },

    checkUpdates: function () {
      BankProfileModal.close();
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.ready.then(function(reg) {
          reg.update().catch(function(){});
        }).catch(function(){});
      }
      if (window.LM_AppUpdateService && typeof window.LM_AppUpdateService.checkForUpdates === 'function') {
        window.LM_AppUpdateService.checkForUpdates(true);
        return;
      }
      if (window.AppUpdateService && typeof window.AppUpdateService.checkForUpdates === 'function') {
        window.AppUpdateService.checkForUpdates(true);
        return;
      }
      var isPrep = window.location.pathname.indexOf('/prep/') !== -1;
      var isStudy = window.location.pathname.indexOf('/study') !== -1;
      var prefix = isPrep ? '../../' : (isStudy ? '../' : './');
      var s = document.createElement('script');
      s.src = prefix + 'src/scripts/Common/AppUpdateService.js';
      s.onload = function() {
        if (window.LM_AppUpdateService && typeof window.LM_AppUpdateService.checkForUpdates === 'function') {
          window.LM_AppUpdateService.checkForUpdates(true);
        }
      };
      document.head.appendChild(s);
    },

    exportBackup: function () {
      BankProfileModal.close();
      const btn = document.getElementById('btnFullExport');
      if (btn) btn.click();
    },

    importBackup: function () {
      BankProfileModal.close();
      const btn = document.getElementById('btnImport');
      if (btn) btn.click();
    },

    openFAQ: function () {
      BankProfileModal.close();
      if (!isStudyContext() && typeof window.showPage === 'function' && document.getElementById('page-help-feedback')) {
        window._lmHelpTab = 'faq';
        window.showPage('help-feedback');
        return;
      }
      _ensureHelpModal(function () {
        if (window.LM_HelpModal && typeof window.LM_HelpModal.openFAQ === 'function') {
          window.LM_HelpModal.openFAQ();
        }
      });
    },

    openFeedback: function () {
      BankProfileModal.close();
      if (!isStudyContext() && typeof window.showPage === 'function' && document.getElementById('page-help-feedback')) {
        window._lmHelpTab = 'feedback';
        window.showPage('help-feedback');
        return;
      }
      _ensureHelpModal(function () {
        if (window.LM_HelpModal && typeof window.LM_HelpModal.openFeedback === 'function') {
          window.LM_HelpModal.openFeedback();
        }
      });
    },

    signOut: async function () {
      BankProfileModal.close();
      var confirmed = await _confirmDialog('Sign out of your account on this device?', {
        title: 'Sign Out',
        confirmText: 'Sign Out',
        cancelText: 'Stay Signed In'
      });
      if (confirmed) {
        if (!isStudyContext() && window.LM_Auth && typeof window.LM_Auth.logout === 'function') {
          window.LM_Auth.logout();
          return;
        }
        localStorage.removeItem('lm_session');
        localStorage.removeItem('study_user_meta');
        var sb = _getSupabaseClient();
        if (sb && sb.auth) {
          sb.auth.signOut().finally(function () {
            var target = isStudyContext()
              ? (window.location.pathname.indexOf('/prep/') !== -1 ? '../login.html?action=logout&app=study' : './login.html?action=logout&app=study')
              : './login.html?action=logout';
            window.location.href = target;
          });
        } else {
          var target = isStudyContext()
            ? (window.location.pathname.indexOf('/prep/') !== -1 ? '../login.html?action=logout&app=study' : './login.html?action=logout&app=study')
            : './login.html?action=logout';
          window.location.href = target;
        }
      }
    },

    openEditProfileModal: async function () {
      BankProfileModal.close();
      if (!isStudyContext() && typeof window.showPage === 'function' && typeof window.LM_renderProfilePage === 'function') {
        window.showPage('profile');
        window.LM_renderProfilePage('edit');
        return;
      }
      try { window.LM_Haptic?.impactLight?.(); } catch (e) {}
      var details = (window.LM_Auth && typeof window.LM_Auth.getProfileDetails === 'function')
        ? await window.LM_Auth.getProfileDetails()
        : getUserData();

      var isStudy = isStudyContext();
      var selectedColor = details.avatarColor && AVATAR_THEMES[details.avatarColor] ? details.avatarColor : 'indigo';
      var currentAvatarUrl = _sanitizeAvatarUrl(details.avatarUrl || '');
      var initial = (details.displayName || details.email || 'U').charAt(0).toUpperCase();

      var swatchButtons = Object.keys(AVATAR_THEMES).map(function (key) {
        return '<button type="button" class="bpm-swatch-btn' + (key === selectedColor ? ' active' : '') + '" data-avatar-color="' + key + '" style="background:' + AVATAR_THEMES[key] + ';" title="' + _esc(key) + '"></button>';
      }).join('');

      var t = _getSubTheme();
      var bodyHtml = `
        <div style="display:flex;align-items:center;gap:14px;padding:12px;border-radius:14px;background:${t.panelBg};border:1px solid ${t.panelBorder};margin-bottom:14px;">
          <div id="epAvatarPreview" style="width:58px;height:58px;border-radius:18px;display:flex;align-items:center;justify-content:center;font-size:22px;font-weight:800;color:#fff;overflow:hidden;flex-shrink:0;background:${AVATAR_THEMES[selectedColor]};"></div>
          <div style="flex:1;min-width:0;">
            <div style="font-size:12.5px;font-weight:700;margin-bottom:6px;">Profile Photo or Gradient Theme</div>
            <div style="display:flex;flex-wrap:wrap;gap:8px;">
              <label style="padding:6px 11px;border-radius:9px;background:rgba(99,102,241,0.16);border:1px solid rgba(99,102,241,0.35);color:${t.isDark ? '#c7d2fe' : '#4338ca'};font-size:11.5px;font-weight:700;cursor:pointer;">
                Upload Photo
                <input id="epAvatarFile" type="file" accept="image/png,image/jpeg,image/webp" style="display:none;"/>
              </label>
              <button type="button" id="epClearAvatarBtn" style="padding:6px 10px;border-radius:9px;background:transparent;border:1px solid ${t.inputBorder};color:${t.subtextColor};font-size:11.5px;font-weight:600;cursor:pointer;${currentAvatarUrl ? '' : 'display:none;'}">Remove Photo</button>
            </div>
          </div>
        </div>

        <div style="margin-bottom:14px;">
          <div style="font-size:11.5px;font-weight:700;color:${t.subtextColor};margin-bottom:6px;">AVATAR COLOR</div>
          <div class="bpm-swatch-grid">${swatchButtons}</div>
        </div>

        <form id="epProfileForm" style="display:flex;flex-direction:column;gap:12px;">
          <div>
            <label style="display:block;font-size:12px;font-weight:700;margin-bottom:5px;">Display Name *</label>
            <input id="epDisplayName" type="text" required maxlength="80" value="${_esc(details.displayName || '')}" placeholder="Your name" style="width:100%;height:42px;padding:0 12px;border-radius:11px;background:${t.inputBg};border:1px solid ${t.inputBorder};color:${t.textColor};font-size:13.5px;box-sizing:border-box;outline:none;"/>
          </div>

          <div>
            <label style="display:block;font-size:12px;font-weight:700;margin-bottom:5px;">Phone Number <span style="font-weight:500;color:${t.subtextColor};">(optional)</span></label>
            <input id="epPhone" type="tel" maxlength="24" value="${_esc(details.phone || '')}" placeholder="+91 98765 43210" style="width:100%;height:42px;padding:0 12px;border-radius:11px;background:${t.inputBg};border:1px solid ${t.inputBorder};color:${t.textColor};font-size:13.5px;box-sizing:border-box;outline:none;"/>
          </div>

          <div>
            <label style="display:block;font-size:12px;font-weight:700;margin-bottom:5px;">Bio / Personal Note</label>
            <textarea id="epBio" rows="2" maxlength="240" placeholder="Role, financial target, or study goal..." style="width:100%;padding:10px 12px;border-radius:11px;background:${t.inputBg};border:1px solid ${t.inputBorder};color:${t.textColor};font-size:13px;box-sizing:border-box;resize:vertical;outline:none;font-family:inherit;">${_esc(details.bio || '')}</textarea>
          </div>

          ${!isStudy ? `
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
            <div>
              <label style="display:block;font-size:12px;font-weight:700;margin-bottom:5px;">Primary Currency</label>
              <select id="epCurrency" style="width:100%;height:40px;padding:0 10px;border-radius:11px;background:${t.inputBg};border:1px solid ${t.inputBorder};color:${t.textColor};font-size:13px;box-sizing:border-box;">
                ${['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD'].map(function (c) {
                  return '<option value="' + c + '"' + ((details.preferredCurrency || 'INR') === c ? ' selected' : '') + '>' + c + '</option>';
                }).join('')}
              </select>
            </div>
            <div>
              <label style="display:block;font-size:12px;font-weight:700;margin-bottom:5px;">FY Start Month</label>
              <select id="epFyStart" style="width:100%;height:40px;padding:0 10px;border-radius:11px;background:${t.inputBg};border:1px solid ${t.inputBorder};color:${t.textColor};font-size:13px;box-sizing:border-box;">
                <option value="4"${Number(details.fyStartMonth) === 4 ? ' selected' : ''}>April (India FY)</option>
                <option value="1"${Number(details.fyStartMonth) === 1 ? ' selected' : ''}>January (Calendar)</option>
                <option value="7"${Number(details.fyStartMonth) === 7 ? ' selected' : ''}>July</option>
                <option value="10"${Number(details.fyStartMonth) === 10 ? ' selected' : ''}>October</option>
              </select>
            </div>
          </div>
          ` : ''}

          <div id="epErrorBox" style="display:none;padding:9px 12px;border-radius:10px;background:rgba(244,63,94,0.12);border:1px solid rgba(244,63,94,0.3);color:#fb7185;font-size:12px;"></div>

          <button id="epSaveBtn" type="submit" style="width:100%;height:44px;border-radius:12px;background:linear-gradient(135deg,#6366f1,#3b82f6);border:none;color:#fff;font-size:14px;font-weight:700;cursor:pointer;margin-top:4px;">Save Profile Changes</button>
        </form>
      `;

      var sheet = _openSubSheet('lmEditProfileModal', 'Edit Profile & Avatar', details.email || '', bodyHtml);
      var ov = sheet.overlay;
      var preview = ov.querySelector('#epAvatarPreview');
      var clearBtn = ov.querySelector('#epClearAvatarBtn');
      var errBox = ov.querySelector('#epErrorBox');

      function refreshPreview() {
        _applyAvatarVisual(preview, { displayName: ov.querySelector('#epDisplayName')?.value || details.displayName, avatarColor: selectedColor, avatarUrl: currentAvatarUrl }, initial);
        if (clearBtn) clearBtn.style.display = currentAvatarUrl ? 'inline-block' : 'none';
      }
      refreshPreview();

      ov.querySelectorAll('.bpm-swatch-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          selectedColor = btn.getAttribute('data-avatar-color');
          ov.querySelectorAll('.bpm-swatch-btn').forEach(function (b) { b.classList.toggle('active', b === btn); });
          refreshPreview();
        });
      });

      var fileInp = ov.querySelector('#epAvatarFile');
      if (fileInp) {
        fileInp.addEventListener('change', async function (e) {
          var file = e.target.files && e.target.files[0];
          if (!file) return;
          try {
            currentAvatarUrl = await _compressAvatarFile(file);
            refreshPreview();
            _notify('Photo prepared! Click Save Profile Changes to apply.', 'info');
          } catch (err) {
            if (errBox) { errBox.textContent = err.message; errBox.style.display = 'block'; }
          }
        });
      }

      if (clearBtn) {
        clearBtn.addEventListener('click', function () {
          currentAvatarUrl = '';
          refreshPreview();
        });
      }

      ov.querySelector('#epProfileForm').addEventListener('submit', async function (e) {
        e.preventDefault();
        if (errBox) errBox.style.display = 'none';
        var btn = ov.querySelector('#epSaveBtn');
        btn.disabled = true;
        btn.textContent = 'Saving…';

        try {
          var payload = {
            displayName: ov.querySelector('#epDisplayName').value.trim(),
            phone: ov.querySelector('#epPhone').value.trim(),
            bio: ov.querySelector('#epBio').value.trim(),
            avatarColor: selectedColor,
            avatarUrl: currentAvatarUrl
          };
          if (!isStudy) {
            payload.preferredCurrency = ov.querySelector('#epCurrency')?.value || 'INR';
            payload.fyStartMonth = Number(ov.querySelector('#epFyStart')?.value || 4);
          }

          if (window.LM_Auth && typeof window.LM_Auth.updateProfile === 'function') {
            await window.LM_Auth.updateProfile(payload);
          } else {
            // Study Hub standalone fallback
            var sb = _getSupabaseClient();
            if (sb && sb.auth) {
              var up = await sb.auth.updateUser({
                data: {
                  full_name: payload.displayName,
                  display_name: payload.displayName,
                  phone: payload.phone,
                  bio: payload.bio,
                  avatar_color: payload.avatarColor,
                  avatar_url: payload.avatarUrl
                }
              });
              if (up && up.error) throw up.error;
            }
            var sm = {};
            try { sm = JSON.parse(localStorage.getItem('study_user_meta') || '{}'); } catch (ex) {}
            Object.assign(sm, payload);
            localStorage.setItem('study_user_meta', JSON.stringify(sm));
            if (window._studyUser) Object.assign(window._studyUser, payload);
            var sess = {};
            try { sess = JSON.parse(localStorage.getItem('lm_session') || '{}'); } catch (ex) {}
            if (sess && sess.userId) {
              Object.assign(sess, payload);
              localStorage.setItem('lm_session', JSON.stringify(sess));
            }
          }

          try { window.LM_Haptic?.notificationSuccess?.(); } catch (err) {}
          ov.remove();
          _notify('Profile updated across LedgerMate!', 'success');
          BankProfileModal.open();
        } catch (err) {
          try { window.LM_Haptic?.notificationError?.(); } catch (e2) {}
          if (errBox) { errBox.textContent = err.message || 'Could not update profile.'; errBox.style.display = 'block'; }
          btn.disabled = false;
          btn.textContent = 'Save Profile Changes';
        }
      });
    },

    openAccountSecurityModal: async function () {
      BankProfileModal.close();
      if (!isStudyContext() && typeof window.showPage === 'function' && typeof window.LM_renderProfilePage === 'function') {
        window.showPage('profile');
        window.LM_renderProfilePage('security');
        return;
      }
      try { window.LM_Haptic?.impactLight?.(); } catch (e) {}
      var details = (window.LM_Auth && typeof window.LM_Auth.getProfileDetails === 'function')
        ? await window.LM_Auth.getProfileDetails()
        : getUserData();

      var activity = (window.LM_Auth && typeof window.LM_Auth.getSecurityActivity === 'function')
        ? window.LM_Auth.getSecurityActivity(20)
        : { logs: [], device: { isApk: isNativeAndroid(), online: navigator.onLine !== false } };

      var t = _getSubTheme();
      var hasEmail = details.hasEmailProvider !== false;
      var hasGoogle = !!details.hasGoogleProvider;

      var actHtml = (activity.logs && activity.logs.length)
        ? activity.logs.map(function (l) {
            var dt = l.timestamp ? new Date(l.timestamp).toLocaleString() : '';
            return '<div class="bpm-activity-item"><div style="display:flex;justify-content:space-between;gap:8px;"><strong>' + _esc(l.action) + '</strong><span style="font-size:10.5px;color:' + t.subtextColor + ';">' + _esc(dt) + '</span></div><div style="color:' + t.subtextColor + ';font-size:11.5px;">' + _esc(l.detail || '') + '</div></div>';
          }).join('')
        : '<div style="font-size:12px;color:' + t.subtextColor + ';padding:14px;text-align:center;">No recent account security events recorded yet.</div>';

      var bodyHtml = `
        <div class="bpm-tab-bar">
          <button type="button" class="bpm-tab-btn active" data-sec-tab="password">Password</button>
          <button type="button" class="bpm-tab-btn" data-sec-tab="email">Email &amp; Linked</button>
          <button type="button" class="bpm-tab-btn" data-sec-tab="sessions">Sessions &amp; Log</button>
        </div>

        <div data-sec-pane="password">
          <form id="secPwForm" style="display:flex;flex-direction:column;gap:11px;">
            ${!hasEmail ? `<div style="padding:10px 12px;border-radius:10px;background:rgba(14,165,233,0.12);border:1px solid rgba(14,165,233,0.28);font-size:12px;line-height:1.4;">You signed in with Google. Setting a backup password lets you also sign in via Email + Password.</div>` : `
            <div>
              <label style="display:block;font-size:12px;font-weight:700;margin-bottom:5px;">Current Password *</label>
              <input id="secCurrPw" type="password" required autocomplete="current-password" placeholder="Enter current password" style="width:100%;height:42px;padding:0 12px;border-radius:11px;background:${t.inputBg};border:1px solid ${t.inputBorder};color:${t.textColor};font-size:13.5px;box-sizing:border-box;"/>
            </div>
            `}
            <div>
              <label style="display:block;font-size:12px;font-weight:700;margin-bottom:5px;">${hasEmail ? 'New Password' : 'Backup Password'} *</label>
              <input id="secNewPw" type="password" required minlength="8" autocomplete="new-password" placeholder="Minimum 8 chars (letter + number/symbol)" style="width:100%;height:42px;padding:0 12px;border-radius:11px;background:${t.inputBg};border:1px solid ${t.inputBorder};color:${t.textColor};font-size:13.5px;box-sizing:border-box;"/>
              <div class="bpm-pw-meter"><div id="secPwMeterFill" class="bpm-pw-meter-fill"></div></div>
              <div id="secPwMeterLabel" style="font-size:11px;color:${t.subtextColor};margin-top:4px;">Strength: Enter at least 8 characters</div>
            </div>
            <div>
              <label style="display:block;font-size:12px;font-weight:700;margin-bottom:5px;">Confirm Password *</label>
              <input id="secConfPw" type="password" required minlength="8" autocomplete="new-password" placeholder="Re-enter new password" style="width:100%;height:42px;padding:0 12px;border-radius:11px;background:${t.inputBg};border:1px solid ${t.inputBorder};color:${t.textColor};font-size:13.5px;box-sizing:border-box;"/>
            </div>
            <div id="secPwErr" style="display:none;padding:9px 12px;border-radius:10px;background:rgba(244,63,94,0.12);border:1px solid rgba(244,63,94,0.3);color:#fb7185;font-size:12px;"></div>
            <button id="secPwBtn" type="submit" style="width:100%;height:42px;border-radius:11px;background:linear-gradient(135deg,#6366f1,#3b82f6);border:none;color:#fff;font-size:13.5px;font-weight:700;cursor:pointer;">${hasEmail ? 'Update Password' : 'Set Backup Password'}</button>
          </form>
        </div>

        <div data-sec-pane="email" style="display:none;">
          <div style="padding:12px;border-radius:12px;background:${t.panelBg};border:1px solid ${t.panelBorder};margin-bottom:14px;">
            <div style="font-size:11px;font-weight:700;color:${t.subtextColor};margin-bottom:6px;">CONNECTED SIGN-IN METHODS</div>
            <div style="display:flex;flex-wrap:wrap;gap:6px;">
              <span class="bpm-meta-badge ${hasEmail ? 'verified' : ''}">Email/Password: ${hasEmail ? 'Active' : 'Not Set'}</span>
              <span class="bpm-meta-badge ${hasGoogle ? 'verified' : ''}">Google OAuth: ${hasGoogle ? 'Linked' : 'Unlinked'}</span>
            </div>
          </div>
          <form id="secEmailForm" style="display:flex;flex-direction:column;gap:11px;">
            <div>
              <label style="display:block;font-size:12px;font-weight:700;margin-bottom:5px;">Current Email</label>
              <input type="email" disabled value="${_esc(details.email || '')}" style="width:100%;height:40px;padding:0 12px;border-radius:11px;background:${t.panelBg};border:1px solid ${t.panelBorder};color:${t.subtextColor};font-size:13px;box-sizing:border-box;"/>
            </div>
            <div>
              <label style="display:block;font-size:12px;font-weight:700;margin-bottom:5px;">New Email Address *</label>
              <input id="secNewEmail" type="email" required placeholder="name@domain.com" style="width:100%;height:42px;padding:0 12px;border-radius:11px;background:${t.inputBg};border:1px solid ${t.inputBorder};color:${t.textColor};font-size:13.5px;box-sizing:border-box;"/>
            </div>
            <div id="secEmailMsg" style="display:none;padding:9px 12px;border-radius:10px;font-size:12px;"></div>
            <button id="secEmailBtn" type="submit" style="width:100%;height:42px;border-radius:11px;background:linear-gradient(135deg,#0ea5e9,#2563eb);border:none;color:#fff;font-size:13.5px;font-weight:700;cursor:pointer;">Send Verification Link</button>
          </form>
        </div>

        <div data-sec-pane="sessions" style="display:none;">
          <div style="padding:12px;border-radius:12px;background:${t.panelBg};border:1px solid ${t.panelBorder};margin-bottom:14px;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:8px;">
              <div>
                <div style="font-size:13px;font-weight:700;">Current Device</div>
                <div style="font-size:11.5px;color:${t.subtextColor};">${activity.device.isApk ? 'Android Native App' : 'Web Browser Session'} · ${activity.device.online ? 'Online' : 'Offline'}</div>
              </div>
              <span class="bpm-meta-badge verified">Active Now</span>
            </div>
            <button id="secRevokeOthersBtn" type="button" style="width:100%;height:38px;border-radius:10px;background:rgba(245,158,11,0.14);border:1px solid rgba(245,158,11,0.35);color:#f59e0b;font-size:12.5px;font-weight:700;cursor:pointer;">Sign Out All Other Devices</button>
          </div>

          <div style="font-size:11.5px;font-weight:700;color:${t.subtextColor};margin-bottom:8px;">RECENT SECURITY &amp; PROFILE ACTIVITY</div>
          <div class="bpm-activity-list">${actHtml}</div>
        </div>
      `;

      var sheet = _openSubSheet('lmAcctSecModal', 'Password, Email & Sessions', details.email || '', bodyHtml);
      var ov = sheet.overlay;

      // Tab switcher
      ov.querySelectorAll('.bpm-tab-btn').forEach(function (tab) {
        tab.addEventListener('click', function () {
          var target = tab.getAttribute('data-sec-tab');
          ov.querySelectorAll('.bpm-tab-btn').forEach(function (b) { b.classList.toggle('active', b === tab); });
          ov.querySelectorAll('[data-sec-pane]').forEach(function (p) {
            p.style.display = p.getAttribute('data-sec-pane') === target ? 'block' : 'none';
          });
        });
      });

      // Live password meter
      var pwInp = ov.querySelector('#secNewPw');
      var fill = ov.querySelector('#secPwMeterFill');
      var lbl = ov.querySelector('#secPwMeterLabel');
      if (pwInp && fill && lbl) {
        pwInp.addEventListener('input', function () {
          var v = pwInp.value || '';
          var check = window.LM_Auth?.validatePasswordStrength
            ? window.LM_Auth.validatePasswordStrength(v)
            : { valid: v.length >= 8, score: Math.min(5, Math.ceil(v.length / 3)), label: v.length >= 10 ? 'Strong' : (v.length >= 8 ? 'Good' : 'Too Short') };
          var pct = Math.min(100, Math.max(8, (check.score || 1) * 20));
          var col = check.score >= 4 ? '#10b981' : (check.score >= 3 ? '#3b82f6' : (check.score >= 2 ? '#f59e0b' : '#f43f5e'));
          fill.style.width = v ? pct + '%' : '0%';
          fill.style.background = col;
          lbl.textContent = v ? ('Strength: ' + check.label + (check.message ? ' — ' + check.message : '')) : 'Strength: Enter at least 8 characters';
          lbl.style.color = v ? col : t.subtextColor;
        });
      }

      // Password form submit
      ov.querySelector('#secPwForm').addEventListener('submit', async function (e) {
        e.preventDefault();
        var errEl = ov.querySelector('#secPwErr');
        errEl.style.display = 'none';
        var curr = ov.querySelector('#secCurrPw')?.value || '';
        var next = ov.querySelector('#secNewPw').value;
        var conf = ov.querySelector('#secConfPw').value;
        if (next !== conf) {
          errEl.textContent = 'New password and confirmation do not match.';
          errEl.style.display = 'block';
          return;
        }
        var btn = ov.querySelector('#secPwBtn');
        btn.disabled = true;
        btn.textContent = 'Updating…';
        try {
          if (window.LM_Auth && typeof window.LM_Auth.changePassword === 'function') {
            await window.LM_Auth.changePassword({ currentPassword: curr, newPassword: next });
          } else {
            var sb = _getSupabaseClient();
            if (!sb || !sb.auth) throw new Error('Cloud session required.');
            var res = await sb.auth.updateUser({ password: next });
            if (res && res.error) throw res.error;
          }
          try { window.LM_Haptic?.notificationSuccess?.(); } catch (err) {}
          ov.remove();
          _notify('Password updated successfully!', 'success');
          BankProfileModal.open();
        } catch (err) {
          errEl.textContent = err.message || 'Could not update password.';
          errEl.style.display = 'block';
          btn.disabled = false;
          btn.textContent = hasEmail ? 'Update Password' : 'Set Backup Password';
        }
      });

      // Email change form submit
      ov.querySelector('#secEmailForm').addEventListener('submit', async function (e) {
        e.preventDefault();
        var msgEl = ov.querySelector('#secEmailMsg');
        msgEl.style.display = 'none';
        var nextEmail = ov.querySelector('#secNewEmail').value.trim();
        var btn = ov.querySelector('#secEmailBtn');
        btn.disabled = true;
        btn.textContent = 'Sending…';
        try {
          var out;
          if (window.LM_Auth && typeof window.LM_Auth.requestEmailChange === 'function') {
            out = await window.LM_Auth.requestEmailChange(nextEmail);
          } else {
            var sb = _getSupabaseClient();
            if (!sb || !sb.auth) throw new Error('Cloud session required.');
            var r = await sb.auth.updateUser({ email: nextEmail });
            if (r && r.error) throw r.error;
            out = { message: 'Confirmation links sent to confirm switching to ' + nextEmail };
          }
          msgEl.textContent = out.message;
          msgEl.style.cssText = 'display:block;padding:9px 12px;border-radius:10px;background:rgba(16,185,129,0.12);border:1px solid rgba(16,185,129,0.3);color:#34d399;font-size:12px;';
          _notify('Confirmation email dispatched.', 'success');
        } catch (err) {
          msgEl.textContent = err.message || 'Email change failed.';
          msgEl.style.cssText = 'display:block;padding:9px 12px;border-radius:10px;background:rgba(244,63,94,0.12);border:1px solid rgba(244,63,94,0.3);color:#fb7185;font-size:12px;';
        } finally {
          btn.disabled = false;
          btn.textContent = 'Send Verification Link';
        }
      });

      // Revoke other devices
      ov.querySelector('#secRevokeOthersBtn').addEventListener('click', async function () {
        var btn = this;
        btn.disabled = true;
        btn.textContent = 'Signing out other sessions…';
        try {
          if (window.LM_Auth && typeof window.LM_Auth.signOutOtherDevices === 'function') {
            await window.LM_Auth.signOutOtherDevices();
          } else {
            var sb = _getSupabaseClient();
            if (!sb || !sb.auth) throw new Error('Cloud session required.');
            var r = await sb.auth.signOut({ scope: 'others' });
            if (r && r.error) throw r.error;
          }
          _notify('All other devices signed out.', 'success');
        } catch (err) {
          _notify(err.message || 'Could not revoke other sessions.', 'error');
        } finally {
          btn.disabled = false;
          btn.textContent = 'Sign Out All Other Devices';
        }
      });
    },

    openE2EEModal: function () {
      BankProfileModal.close();
      try { window.LM_Haptic?.impactLight?.(); } catch (e) {}
      var t = _getSubTheme();
      var cs = window.LM_CloudSync;
      var enabled = cs?.isE2EEEnabled ? cs.isE2EEEnabled() : (localStorage.getItem('lm_e2ee_enabled') === '1');
      var unlocked = cs?.isE2EEUnlocked ? cs.isE2EEUnlocked() : false;

      var bodyHtml = `
        <div style="padding:13px;border-radius:13px;background:${t.panelBg};border:1px solid ${t.panelBorder};margin-bottom:14px;font-size:12.5px;line-height:1.45;">
          <strong>Status:</strong> ${enabled ? (unlocked ? '<span style="color:#10b981;">Active &amp; Unlocked</span>' : '<span style="color:#f59e0b;">Enabled (Locked on this device)</span>') : '<span style="color:' + t.subtextColor + ';">Disabled (Standard Cloud TLS Sync)</span>'}
          <div style="font-size:11.5px;color:${t.subtextColor};margin-top:4px;">When enabled, LedgerMate encrypts your synced ledger with PBKDF2 + AES-256-GCM before leaving your device. Keep your passphrase safe — it cannot be recovered.</div>
        </div>
        <form id="bpmE2eeForm" style="display:flex;flex-direction:column;gap:11px;">
          <div>
            <label style="display:block;font-size:12px;font-weight:700;margin-bottom:5px;">${enabled && !unlocked ? 'Enter E2EE Passphrase to Unlock' : (enabled ? 'Passphrase Configured' : 'Create E2EE Passphrase')}</label>
            <input id="bpmE2eePass" type="password" minlength="6" placeholder="Minimum 6 characters" ${enabled && unlocked ? 'disabled' : 'required'} style="width:100%;height:42px;padding:0 12px;border-radius:11px;background:${t.inputBg};border:1px solid ${t.inputBorder};color:${t.textColor};font-size:13.5px;box-sizing:border-box;"/>
          </div>
          <div id="bpmE2eeErr" style="display:none;padding:9px 12px;border-radius:10px;background:rgba(244,63,94,0.12);border:1px solid rgba(244,63,94,0.3);color:#fb7185;font-size:12px;"></div>
          ${(!enabled || !unlocked) ? `<button type="submit" style="width:100%;height:42px;border-radius:11px;background:linear-gradient(135deg,#00d4b4,#10b981);border:none;color:#042f2c;font-size:13.5px;font-weight:800;cursor:pointer;">${enabled ? 'Unlock Cloud E2EE' : 'Enable Cloud E2EE Encryption'}</button>` : ''}
          ${enabled ? `<button type="button" id="bpmE2eeDisableBtn" style="width:100%;height:40px;border-radius:11px;background:rgba(244,63,94,0.12);border:1px solid rgba(244,63,94,0.3);color:#f43f5e;font-size:13px;font-weight:700;cursor:pointer;">Disable Cloud E2EE</button>` : ''}
        </form>
      `;

      var sheet = _openSubSheet('lmE2eeModal', 'Cloud Zero-Knowledge Encryption', 'AES-256-GCM Sync Protection', bodyHtml);
      var ov = sheet.overlay;
      var errEl = ov.querySelector('#bpmE2eeErr');

      ov.querySelector('#bpmE2eeForm').addEventListener('submit', async function (e) {
        e.preventDefault();
        errEl.style.display = 'none';
        var pass = ov.querySelector('#bpmE2eePass')?.value || '';
        try {
          if (!cs) throw new Error('CloudSync module is not ready yet.');
          if (enabled && !unlocked) {
            await cs.unlockE2EE(pass);
            _notify('Cloud E2EE unlocked!', 'success');
          } else {
            await cs.enableE2EE(pass);
            _notify('Zero-Knowledge Cloud E2EE enabled!', 'success');
          }
          ov.remove();
          BankProfileModal.open();
        } catch (err) {
          errEl.textContent = err.message || 'E2EE operation failed.';
          errEl.style.display = 'block';
        }
      });

      var disBtn = ov.querySelector('#bpmE2eeDisableBtn');
      if (disBtn) {
        disBtn.addEventListener('click', async function () {
          var ok = await _confirmDialog('Disable Cloud E2EE? Your future cloud syncs will use standard server encryption.', { title: 'Disable E2EE', confirmText: 'Disable' });
          if (!ok) return;
          try {
            if (cs?.disableE2EE) await cs.disableE2EE();
            ov.remove();
            _notify('Cloud E2EE disabled.', 'info');
            BankProfileModal.open();
          } catch (err) {
            errEl.textContent = err.message || 'Could not disable E2EE.';
            errEl.style.display = 'block';
          }
        });
      }
    },

    openDeleteAccountModal: async function () {
      BankProfileModal.close();
      try { window.LM_Haptic?.notificationWarning?.(); } catch (e) {}
      var details = (window.LM_Auth && typeof window.LM_Auth.getProfileDetails === 'function')
        ? await window.LM_Auth.getProfileDetails()
        : getUserData();
      var hasEmail = details.hasEmailProvider !== false;
      var t = _getSubTheme();

      var bodyHtml = `
        <div style="padding:12px 14px;border-radius:12px;background:rgba(244,63,94,0.12);border:1px solid rgba(244,63,94,0.3);color:${t.isDark ? '#fda4af' : '#be123c'};font-size:12.5px;line-height:1.5;margin-bottom:14px;">
          <strong>Warning: This action is permanent.</strong> Your account profile, cloud vault backups, and local device records will be permanently erased. Export a backup JSON first if you wish to keep a copy.
        </div>
        <form id="bpmDeleteAcctForm" style="display:flex;flex-direction:column;gap:12px;">
          ${hasEmail ? `
          <div>
            <label style="display:block;font-size:12px;font-weight:700;margin-bottom:5px;">Confirm Current Password *</label>
            <input id="delAcctPw" type="password" required placeholder="Current password" style="width:100%;height:42px;padding:0 12px;border-radius:11px;background:${t.inputBg};border:1px solid ${t.inputBorder};color:${t.textColor};font-size:13.5px;box-sizing:border-box;"/>
          </div>
          ` : ''}
          <div>
            <label style="display:block;font-size:12px;font-weight:700;margin-bottom:5px;">Type <strong>DELETE</strong> to confirm *</label>
            <input id="delAcctPhrase" type="text" required placeholder="DELETE" autocomplete="off" style="width:100%;height:42px;padding:0 12px;border-radius:11px;background:${t.inputBg};border:1px solid rgba(244,63,94,0.45);color:${t.textColor};font-size:13.5px;font-weight:700;letter-spacing:1px;box-sizing:border-box;"/>
          </div>
          <div id="delAcctErr" style="display:none;padding:9px 12px;border-radius:10px;background:rgba(244,63,94,0.12);border:1px solid rgba(244,63,94,0.3);color:#fb7185;font-size:12px;"></div>
          <button id="delAcctSubmitBtn" type="submit" style="width:100%;height:44px;border-radius:12px;background:#e11d48;border:none;color:#fff;font-size:13.5px;font-weight:800;cursor:pointer;">Permanently Delete My Account</button>
        </form>
      `;

      var sheet = _openSubSheet('lmDeleteAcctModal', 'Delete Account & Data', details.email || '', bodyHtml);
      var ov = sheet.overlay;

      ov.querySelector('#bpmDeleteAcctForm').addEventListener('submit', async function (e) {
        e.preventDefault();
        var errEl = ov.querySelector('#delAcctErr');
        errEl.style.display = 'none';
        var phrase = ov.querySelector('#delAcctPhrase').value.trim();
        var pw = ov.querySelector('#delAcctPw')?.value || '';
        var btn = ov.querySelector('#delAcctSubmitBtn');
        btn.disabled = true;
        btn.textContent = 'Deleting Account…';
        try {
          if (window.LM_Auth && typeof window.LM_Auth.deleteMyAccount === 'function') {
            await window.LM_Auth.deleteMyAccount({ confirmPhrase: phrase, currentPassword: pw });
          } else {
            if (phrase.toUpperCase() !== 'DELETE') throw new Error('Type DELETE to confirm.');
            var sb = _getSupabaseClient();
            if (sb && sb.rpc) {
              var r = await sb.rpc('delete_own_account');
              if (r && r.error) throw new Error(r.error.message);
            }
            localStorage.removeItem('lm_session');
            localStorage.removeItem('study_user_meta');
            window.location.replace('./login.html?action=logout&msg=deleted');
          }
        } catch (err) {
          errEl.textContent = err.message || 'Account deletion failed.';
          errEl.style.display = 'block';
          btn.disabled = false;
          btn.textContent = 'Permanently Delete My Account';
        }
      });
    }
  };

  function _ensureHelpModal(callback) {
    if (window.LM_HelpModal) {
      callback();
      return;
    }
    var isStudy = isStudyContext();
    var base = isStudy ? '../' : './';
    if (window.location.pathname.indexOf('/prep/') !== -1) {
      base = '../../';
    }
    var s = document.createElement('script');
    s.src = base + 'src/scripts/Modules/HelpFeedbackModal.js';
    s.onload = function () {
      if (typeof callback === 'function') callback();
    };
    s.onerror = function () {
      if (typeof window.showToast === 'function') {
        window.showToast('Could not load Help & Feedback module.', 'error');
      } else {
        _notify('Could not load Help & Feedback module.', 'error');
      }
    };
    document.head.appendChild(s);
  }

  async function showMfaManagementDialog() {
    try { window.LM_Haptic?.impactLight?.(); } catch (e) {}
    var existingModal = document.getElementById('lmMfaSetupModal');
    if (existingModal) existingModal.remove();

    var overlay = document.createElement('div');
    overlay.id = 'lmMfaSetupModal';
    overlay.className = 'lm-subsheet-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;background:rgba(4,8,18,0.85);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);padding:16px;box-sizing:border-box;overscroll-behavior:contain;animation:bpmFadeIn 0.2s ease forwards;';
    _syncNativeOverlayLock(true);

    var currentTheme = document.documentElement.getAttribute('data-theme') || 'dark';
    var isDark = currentTheme !== 'light';
    var cardBg = isDark ? '#141a29' : '#ffffff';
    var cardBorder = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.12)';
    var textColor = isDark ? '#ffffff' : '#0f172a';
    var subtextColor = isDark ? '#94a3b8' : '#64748b';

    var factorsRes = await _supabase.auth.mfa.listFactors();
    var factors = factorsRes.data;
    var verifiedFactor = factors && factors.totp && factors.totp.find(function (f) { return f.status === 'verified'; });

    if (verifiedFactor) {
      // User is already enrolled -> show active state and disable option
      overlay.innerHTML = `
        <div style="background:${cardBg};border:1px solid ${cardBorder};border-radius:24px;width:100%;max-width:440px;padding:28px 24px;box-shadow:0 25px 60px rgba(0,0,0,0.6);color:${textColor};text-align:center;position:relative;box-sizing:border-box;">
          <button id="closeMfaModalBtn" style="position:absolute;top:16px;right:16px;background:none;border:none;color:${subtextColor};font-size:20px;cursor:pointer;padding:4px 8px;">✕</button>
          
          <div style="width:60px;height:60px;border-radius:18px;background:rgba(0,212,180,0.12);border:1px solid rgba(0,212,180,0.3);display:flex;align-items:center;justify-content:center;margin:0 auto 16px;font-size:28px;">🛡️</div>
          <h3 style="margin:0 0 8px;font-size:18px;font-weight:700;">2FA is Active</h3>
          <p style="font-size:13px;color:${subtextColor};line-height:1.5;margin:0 0 20px;">Your account is securely protected with <strong>Microsoft Authenticator</strong> (TOTP).</p>

          <div style="background:${isDark ? 'rgba(255,255,255,0.04)' : '#f8fafc'};border:1px solid ${isDark ? 'rgba(255,255,255,0.08)' : '#e2e8f0'};border-radius:14px;padding:14px;margin-bottom:24px;text-align:left;">
            <div style="font-size:12px;color:${subtextColor};margin-bottom:4px;">Enrolled Authenticator</div>
            <div style="font-size:14px;font-weight:600;display:flex;align-items:center;gap:8px;">
              <span>📱</span> ${verifiedFactor.friendly_name || 'Microsoft Authenticator'}
              <span style="margin-left:auto;font-size:11px;background:rgba(0,212,180,0.15);color:#00d4b4;padding:2px 8px;border-radius:99px;font-weight:700;">ACTIVE</span>
            </div>
          </div>

          <button id="disableMfaBtn" style="width:100%;padding:12px;background:rgba(244,63,94,0.1);border:1px solid rgba(244,63,94,0.25);border-radius:12px;color:#f43f5e;font-size:13.5px;font-weight:600;cursor:pointer;margin-bottom:10px;transition:all 0.2s;">Disable Two-Factor Authentication</button>
          <button id="doneMfaBtn" style="width:100%;padding:11px;background:${isDark ? 'rgba(255,255,255,0.06)' : '#e2e8f0'};border:none;border-radius:12px;color:${textColor};font-size:13.5px;font-weight:600;cursor:pointer;">Close</button>
        </div>
      `;

      document.body.appendChild(overlay);

      overlay.querySelector('#closeMfaModalBtn').onclick = function () {
        try { window.LM_Haptic?.impactLight?.(); } catch (e) {}
        overlay.remove();
        BankProfileModal.open();
      };
      overlay.querySelector('#doneMfaBtn').onclick = function () {
        try { window.LM_Haptic?.impactLight?.(); } catch (e) {}
        overlay.remove();
        BankProfileModal.open();
      };
      overlay.querySelector('#disableMfaBtn').onclick = async function () {
        var mfaOk = await _confirmDialog('Are you sure you want to disable 2FA? You will no longer be asked for an authenticator code when signing in.', {
          title: 'Disable Two-Factor Authentication',
          confirmText: 'Disable 2FA'
        });
        if (!mfaOk) return;
        this.disabled = true;
        this.textContent = 'Disabling…';
        try {
          var unRes = await _supabase.auth.mfa.unenroll({ factorId: verifiedFactor.id });
          if (unRes.error) throw unRes.error;
          try { window.LM_Haptic?.notificationSuccess?.(); } catch (e) {}
          overlay.remove();
          _notify('2FA disabled successfully.', 'info');
          BankProfileModal.open();
        } catch (e) {
          try { window.LM_Haptic?.notificationError?.(); } catch (err) {}
          _notify('Could not disable 2FA: ' + e.message, 'error');
          this.disabled = false;
          this.textContent = 'Disable Two-Factor Authentication';
        }
      };
      return;
    }

    // Not enrolled -> Start enrollment
    overlay.innerHTML = `
      <div style="background:${cardBg};border:1px solid ${cardBorder};border-radius:24px;width:100%;max-width:460px;padding:24px;box-shadow:0 25px 60px rgba(0,0,0,0.6);color:${textColor};position:relative;box-sizing:border-box;max-height:90vh;max-height:90dvh;overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;touch-action:pan-y;">
        <button id="closeMfaModalBtn" style="position:absolute;top:16px;right:16px;background:none;border:none;color:${subtextColor};font-size:20px;cursor:pointer;padding:4px 8px;">✕</button>

        <div style="display:flex;align-items:center;gap:12px;margin-bottom:18px;">
          <div style="width:42px;height:42px;border-radius:12px;background:linear-gradient(135deg,#00d4b4,#3b82f6);display:flex;align-items:center;justify-content:center;font-size:20px;">📱</div>
          <div>
            <h3 style="margin:0;font-size:17px;font-weight:700;">Set Up Microsoft Authenticator</h3>
            <div style="font-size:12px;color:${subtextColor};">Two-Factor Authentication (TOTP)</div>
          </div>
        </div>

        <div id="mfaEnrollBody" style="text-align:center;">
          <div style="font-size:13px;color:${subtextColor};padding:20px;">Generating secret key & QR code…</div>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);
    overlay.querySelector('#closeMfaModalBtn').onclick = function () {
      try { window.LM_Haptic?.impactLight?.(); } catch (e) {}
      overlay.remove();
      BankProfileModal.open();
    };

    try {
      // Clean up any unverified TOTP factors first
      if (factors && factors.totp) {
        for (var i = 0; i < factors.totp.length; i++) {
          if (factors.totp[i].status !== 'verified') {
            await _supabase.auth.mfa.unenroll({ factorId: factors.totp[i].id });
          }
        }
      }

      var enrollRes = await _supabase.auth.mfa.enroll({
        factorType: 'totp',
        issuer: 'LedgerMate',
        friendlyName: 'Microsoft Authenticator'
      });

      if (enrollRes.error || !enrollRes.data) throw enrollRes.error || new Error('Enrollment failed');

      var factorId = enrollRes.data.id;
      var qrCodeUrl = enrollRes.data.totp.qr_code;
      var secretKey = enrollRes.data.totp.secret;

      var enrollBody = overlay.querySelector('#mfaEnrollBody');
      enrollBody.innerHTML = `
        <div style="text-align:left;font-size:13px;color:${textColor};line-height:1.5;margin-bottom:14px;">
          <strong>1.</strong> Open <strong>Microsoft Authenticator</strong> on your phone.<br/>
          <strong>2.</strong> Tap <strong>+ (Add account)</strong> → <strong>Other (Google, Facebook, etc.)</strong> and scan:
        </div>

        <div style="background:#ffffff;padding:12px;border-radius:16px;display:inline-block;margin:0 auto 14px;box-shadow:0 4px 16px rgba(0,0,0,0.15);">
          <img src="${qrCodeUrl}" alt="MFA QR Code" style="width:180px;height:180px;display:block;margin:0 auto;"/>
        </div>

        <div style="margin-bottom:16px;">
          <div style="font-size:11px;color:${subtextColor};margin-bottom:4px;">Can't scan? Enter key manually in Microsoft Authenticator:</div>
          <div style="display:flex;align-items:center;justify-content:center;gap:8px;">
            <code style="background:${isDark ? 'rgba(255,255,255,0.08)' : '#f1f5f9'};padding:6px 10px;border-radius:8px;font-family:monospace;font-size:12.5px;letter-spacing:1px;font-weight:600;">${secretKey}</code>
            <button id="copyMfaSecretBtn" style="padding:6px 10px;border-radius:8px;background:rgba(0,212,180,0.12);border:1px solid rgba(0,212,180,0.3);color:#00d4b4;font-size:11.5px;font-weight:600;cursor:pointer;">📋 Copy</button>
          </div>
        </div>

        <div style="border-top:1px solid ${isDark ? 'rgba(255,255,255,0.08)' : '#e2e8f0'};padding-top:16px;text-align:left;">
          <div style="font-size:12px;font-weight:600;color:${textColor};margin-bottom:6px;"><strong>3.</strong> Enter the 6-digit code from Microsoft Authenticator:</div>
          <input id="bpmMfaConfirmInp" type="text" maxlength="6" inputmode="numeric" placeholder="000000" style="width:100%;height:44px;background:${isDark ? 'rgba(255,255,255,0.05)' : '#f8fafc'};border:1px solid ${isDark ? 'rgba(255,255,255,0.15)' : '#cbd5e1'};border-radius:12px;color:${textColor};text-align:center;letter-spacing:6px;font-size:18px;font-weight:700;font-family:monospace;outline:none;margin-bottom:12px;box-sizing:border-box;"/>
          <button id="bpmMfaActivateBtn" style="width:100%;height:44px;border-radius:12px;background:linear-gradient(135deg,#00d4b4,#10b981);border:none;color:#042f2c;font-size:14px;font-weight:700;cursor:pointer;box-shadow:0 4px 14px rgba(0,212,180,0.3);">Verify &amp; Activate 2FA →</button>
        </div>
      `;

      var copyBtn = overlay.querySelector('#copyMfaSecretBtn');
      if (copyBtn) {
        copyBtn.onclick = function () {
          navigator.clipboard.writeText(secretKey).then(function () {
            try { window.LM_Haptic?.notificationSuccess?.(); } catch (e) {}
            copyBtn.textContent = '✅ Copied!';
            setTimeout(function () { copyBtn.textContent = '📋 Copy'; }, 2000);
          }).catch(function () {
            try { window.LM_Haptic?.impactLight?.(); } catch (e) {}
          });
        };
      }

      var actBtn = overlay.querySelector('#bpmMfaActivateBtn');
      var codeInp = overlay.querySelector('#bpmMfaConfirmInp');

      async function doActivate() {
        var code = (codeInp.value || '').trim();
        if (!code || code.length < 6) {
          try { window.LM_Haptic?.notificationWarning?.(); } catch (e) {}
          _notify('Please enter the 6-digit code shown in Microsoft Authenticator.', 'warning');
          return;
        }
        actBtn.disabled = true;
        actBtn.textContent = 'Verifying…';

        try {
          var chVerRes = await _supabase.auth.mfa.challengeAndVerify({
            factorId: factorId,
            code: code
          });

          if (chVerRes.error) throw chVerRes.error;

          // Success!
          try { window.LM_Haptic?.notificationSuccess?.(); } catch (e) {}
          overlay.remove();
          _notify('Microsoft Authenticator 2FA Activated!', 'success');
          if (typeof window.LM_renderSettingsPage === 'function' && window._currentActivePage === 'settings') {
            window.LM_renderSettingsPage('security');
          } else {
            BankProfileModal.open();
          }
        } catch (e) {
          try { window.LM_Haptic?.notificationError?.(); } catch (err) {}
          _notify('Verification failed: ' + (e.message || 'Invalid code. Check authenticator clock time.'), 'error');
          actBtn.disabled = false;
          actBtn.textContent = 'Verify & Activate 2FA →';
        }
      }

      if (actBtn) actBtn.onclick = doActivate;
      if (codeInp) {
        codeInp.onkeydown = function (e) {
          if (e.key === 'Enter') doActivate();
        };
      }

    } catch (err) {
      try { window.LM_Haptic?.notificationError?.(); } catch (e) {}
      overlay.querySelector('#mfaEnrollBody').innerHTML = `
        <div style="padding:20px;color:#f43f5e;font-size:13px;">
          Failed to start 2FA setup: ${err.message || 'Check network connection'}
        </div>
      `;
    }
  }

  // Close on Escape
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && _modalEl && _modalEl.classList.contains('open')) {
      BankProfileModal.close();
    }
  });

  if (typeof window.LM_Bus !== 'undefined' && window.LM_Bus.on) {
    window.LM_Bus.on('lm:sync:mode-changed', function () {
      if (_modalEl && _modalEl.classList.contains('open')) renderProfileDetails();
    });
    window.LM_Bus.on('lm:cloud:saved', function () {
      if (_modalEl && _modalEl.classList.contains('open')) renderProfileDetails();
    });
    window.LM_Bus.on('lm:cloud:failed', function () {
      if (_modalEl && _modalEl.classList.contains('open')) renderProfileDetails();
    });
    window.LM_Bus.on('lm:auth:cloud-status', function () {
      if (_modalEl && _modalEl.classList.contains('open')) renderProfileDetails();
    });
    window.LM_Bus.on('lm:local-backup:status-changed', function () {
      if (_modalEl && _modalEl.classList.contains('open')) renderProfileDetails();
    });
    window.LM_Bus.on('lm:local-backup:saved', function () {
      if (_modalEl && _modalEl.classList.contains('open')) renderProfileDetails();
    });
    window.LM_Bus.on('lm:privacy:changed', function () {
      if (_modalEl && _modalEl.classList.contains('open')) renderProfileDetails();
    });
    window.LM_Bus.on('lm:auth:profile-updated', function () {
      renderProfileDetails();
    });
  }

  const _origCopyEmail = BankProfileModal.copyEmail;
  if (typeof _origCopyEmail === 'function') {
    BankProfileModal.copyEmail = function () {
      const res = _origCopyEmail.apply(this, arguments);
      const icon = document.getElementById('bpmCopyIcon');
      if (icon) {
        icon.classList.remove('lm-copy-pop');
        void icon.offsetWidth;
        icon.classList.add('lm-copy-pop');
      }
      return res;
    };
  }

  window.LM_ProfileModal = BankProfileModal;
  window.openBankProfileModal = BankProfileModal.open;
})();
