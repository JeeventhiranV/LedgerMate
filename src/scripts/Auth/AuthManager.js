/**
 * LedgerMate – AuthManager.js
 * ─────────────────────────────────────────────────────────────
 * Offline-first authentication layer.
 * Handles: session persistence, login, logout, UI gating,
 *          module access control, per-user key namespacing.
 * Loads BEFORE Common.js so LM_Auth is available globally.
 * ─────────────────────────────────────────────────────────────
 */
(function () {
  'use strict';

  /* ── Storage keys ─────────────────────────────────────── */
  const SESSION_KEY   = 'lm_session';
  const LAST_PAGE_KEY = 'lm_lastPage';
  const PROFILE_AVATAR_GRADIENTS = {
    indigo  : 'linear-gradient(135deg, #6366f1 0%, #3b82f6 100%)',
    emerald : 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
    ocean   : 'linear-gradient(135deg, #0ea5e9 0%, #2563eb 100%)',
    amber   : 'linear-gradient(135deg, #f59e0b 0%, #ea580c 100%)',
    rose    : 'linear-gradient(135deg, #f43f5e 0%, #db2777 100%)',
    violet  : 'linear-gradient(135deg, #8b5cf6 0%, #c026d3 100%)',
    teal    : 'linear-gradient(135deg, #14b8a6 0%, #0284c7 100%)',
    slate   : 'linear-gradient(135deg, #475569 0%, #1e293b 100%)'
  };
  let _cloudSessionValid = null; /* null = unchecked, true = verified, false = expired/missing */
  let _isLoggingOut = false;
  let _refreshSessionPromise = null;

  function _isMobileOrApk() {
    try {
      if (typeof window !== 'undefined' && window.AndroidBridge &&
          typeof window.AndroidBridge.isNativeApp === 'function' &&
          window.AndroidBridge.isNativeApp()) {
        return true;
      }
      if (typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '')) {
        return true;
      }
      if (typeof window !== 'undefined' && window.matchMedia &&
          window.matchMedia('(max-width: 900px) and (pointer: coarse)').matches) {
        return true;
      }
    } catch (e) {}
    return false;
  }

  function _purgeSupabaseStorage() {
    try {
      [window.localStorage, window.sessionStorage].forEach(store => {
        if (!store || typeof store.length !== 'number') return;
        const keysToRemove = [];
        for (let i = 0; i < store.length; i++) {
          const k = store.key(i);
          if (!k) continue;
          if (/^(sb-.*-auth-token|supabase\.auth\.|lm_session$|study_user_meta$)/.test(k) ||
              (k.startsWith('sb-') && k.includes('auth'))) {
            keysToRemove.push(k);
          }
        }
        keysToRemove.forEach(k => { try { store.removeItem(k); } catch (e) {} });
      });
    } catch (e) {}
  }

  function _withTimeout(promise, ms) {
    let t = null;
    const timeoutP = new Promise(resolve => { t = setTimeout(() => resolve({ __timedOut: true }), ms); });
    return Promise.race([Promise.resolve(promise), timeoutP]).finally(() => { if (t) clearTimeout(t); });
  }

  function _getSupabase() {
    if (typeof _supabase !== 'undefined' && _supabase && _supabase.auth) return _supabase;
    if (typeof window !== 'undefined' && window._supabase && window._supabase.auth) return window._supabase;
    const url = (typeof window !== 'undefined' && window.SUPABASE_URL) || (typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : '');
    const anon = (typeof window !== 'undefined' && window.SUPABASE_ANON) || (typeof SUPABASE_ANON !== 'undefined' ? SUPABASE_ANON : '');
    if (typeof window !== 'undefined' && window.supabase && typeof window.supabase.createClient === 'function' &&
        typeof url === 'string' && url.startsWith('https://') && typeof anon === 'string' && anon.length >= 20) {
      try {
        window._supabase = window.supabase.createClient(url, anon, {
          auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
        });
        return window._supabase;
      } catch (e) {}
    }
    return null;
  }

  /* Single shared mutex preventing concurrent refreshSession() token rotation collisions */
  async function ensureValidCloudSession(forceRefresh) {
    const sb = _getSupabase();
    if (!sb) {
      return { valid: false, reason: 'no-supabase', session: null, userId: null };
    }
    if (_refreshSessionPromise) return _refreshSessionPromise;

    _refreshSessionPromise = (async () => {
      try {
        const res = await sb.auth.getSession();
        let sbSession = (res && res.data && res.data.session) ? res.data.session : null;
        const nowSec = Math.floor(Date.now() / 1000);
        const expiresAt = Number((sbSession && sbSession.expires_at) || 0);
        const needsRefresh = !!forceRefresh || !sbSession || (expiresAt > 0 && expiresAt < nowSec + 60);

        if (needsRefresh && typeof sb.auth.refreshSession === 'function') {
          try {
            const ref = await _withTimeout(sb.auth.refreshSession(), 5000);
            if (ref && !ref.__timedOut && ref.data && ref.data.session) {
              sbSession = ref.data.session;
            } else if (ref && ref.error && !sbSession) {
              _setCloudSessionValid(false, { reason: 'auth-required' });
              return { valid: false, reason: 'auth-required', session: null, userId: null };
            }
          } catch (e) {
            if (!sbSession) {
              return { valid: false, reason: 'network-or-expired', session: null, userId: null };
            }
          }
        }

        if (sbSession && sbSession.user && sbSession.user.id) {
          const freshExp = Number(sbSession.expires_at || 0);
          if (freshExp > 0 && freshExp <= nowSec - 10) {
            _setCloudSessionValid(false, { reason: 'auth-required' });
            return { valid: false, reason: 'auth-required', session: null, userId: null };
          }
          _setCloudSessionValid(true, { userId: sbSession.user.id });
          return { valid: true, session: sbSession, userId: sbSession.user.id };
        }

        _setCloudSessionValid(false, { reason: 'auth-required' });
        return { valid: false, reason: 'auth-required', session: null, userId: null };
      } finally {
        _refreshSessionPromise = null;
      }
    })();

    return _refreshSessionPromise;
  }

  function _setCloudSessionValid(valid, meta) {
    _cloudSessionValid = !!valid;
    try {
      if (window.LM_Bus) {
        window.LM_Bus.emit('lm:auth:cloud-status', Object.assign({ valid: _cloudSessionValid }, meta || {}));
      }
    } catch (e) {}
  }

  function isCloudSessionValid() {
    return _cloudSessionValid !== false;
  }

  /* ── Per-user localStorage key helper ─────────────────── */
  function userKey(userId, key) {
    return `lm_u_${userId}_${key}`;
  }

  /* ══════════════════════════════════════════════════════
     PASSWORD CRYPTO  (Web Crypto API – PBKDF2 / SHA-256)
  ══════════════════════════════════════════════════════ */
  async function hashPassword(password, salt) {
    const enc = new TextEncoder();
    if (!salt) {
      const saltBytes = crypto.getRandomValues(new Uint8Array(16));
      salt = Array.from(saltBytes).map(b => b.toString(16).padStart(2, '0')).join('');
    }
    const keyMat = await crypto.subtle.importKey(
      'raw', enc.encode(password), { name: 'PBKDF2' }, false, ['deriveBits']
    );
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt: enc.encode(salt), iterations: 100000, hash: 'SHA-256' },
      keyMat, 256
    );
    const hash = Array.from(new Uint8Array(bits))
      .map(b => b.toString(16).padStart(2, '0')).join('');
    return { hash, salt };
  }

  async function verifyPassword(password, storedHash, storedSalt) {
    const { hash } = await hashPassword(password, storedSalt);
    return hash === storedHash;
  }

  /* ══════════════════════════════════════════════════════
     SESSION  (localStorage – survives refresh)
  ══════════════════════════════════════════════════════ */
  function _hydrateAvatarFromSbToken(sess) {
    if (!sess || sess.avatarUrl) return sess;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && ((k.indexOf('sb-') === 0 && k.indexOf('-auth-token') !== -1) || k === 'supabase.auth.token')) {
          const parsed = JSON.parse(localStorage.getItem(k) || 'null');
          const u = parsed && (parsed.user || parsed.currentSession?.user || parsed.session?.user);
          if (u && (!sess.userId || !u.id || u.id === sess.userId)) {
            const url = _resolveCloudAvatarUrl(u.user_metadata || {}, null, '');
            if (url) sess.avatarUrl = url;
            if (!sess.avatarColor && u.user_metadata?.avatar_color) sess.avatarColor = u.user_metadata.avatar_color;
            break;
          }
        }
      }
    } catch (e) {}
    return sess;
  }

  function getSession() {
    try {
      const sess = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
      return _hydrateAvatarFromSbToken(sess);
    } catch { return null; }
  }

  function _sanitizeAvatarUrl(url) {
    if (typeof url !== 'string') return '';
    const trimmed = url.trim();
    if (!trimmed) return '';
    if (/^data:image\/(webp|png|jpeg|jpg);base64,[A-Za-z0-9+/=]+$/.test(trimmed) && trimmed.length <= 250000) {
      return trimmed;
    }
    if (/^https:\/\/[^\s"'<>]+$/i.test(trimmed) && trimmed.length <= 500) {
      return trimmed;
    }
    return '';
  }

  function getAvatarGradient(colorKey) {
    return PROFILE_AVATAR_GRADIENTS[colorKey] || PROFILE_AVATAR_GRADIENTS.indigo;
  }

  function _resolveCloudAvatarUrl(meta, dbProf, fallbackUrl) {
    const dbUrl = _sanitizeAvatarUrl(dbProf && dbProf.avatar_url ? dbProf.avatar_url : '');
    if (dbUrl) return dbUrl;
    if (meta && meta.avatar_cleared === true && !meta.avatar_url) return '';
    const metaUrl = _sanitizeAvatarUrl((meta && (meta.avatar_url || meta.picture)) || '');
    if (metaUrl) return metaUrl;
    return _sanitizeAvatarUrl(fallbackUrl || '');
  }

  function _setAvatarBg(el, val) {
    if (!el || !el.style) return;
    if (typeof el.style.setProperty === 'function') el.style.setProperty('background', val, 'important');
    else el.style.background = val;
  }

  function _applyAvatarToEl(el, user, initial) {
    if (!el) return;
    const safeUrl = _sanitizeAvatarUrl(user?.avatarUrl || '');
    const bg = getAvatarGradient(user?.avatarColor);
    const letter = initial || ((user?.displayName || user?.username || 'U').charAt(0).toUpperCase());
    if (el.style) el.style.overflow = 'hidden';
    if (safeUrl) {
      el.textContent = '';
      const img = document.createElement('img');
      img.src = safeUrl;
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

  function setSession(user) {
    const prev = getSession() || {};
    const session = {
      userId            : user.id || user.userId || prev.userId,
      username          : user.username || prev.username,
      displayName       : user.displayName || user.username || prev.displayName || 'User',
      role              : user.role || prev.role || 'user',
      allowedModules    : user.allowedModules || prev.allowedModules || [],
      phone             : user.phone !== undefined ? String(user.phone || '').slice(0, 24) : (prev.phone || ''),
      bio               : user.bio !== undefined ? String(user.bio || '').slice(0, 240) : (prev.bio || ''),
      avatarColor       : PROFILE_AVATAR_GRADIENTS[user.avatarColor] ? user.avatarColor : (prev.avatarColor && PROFILE_AVATAR_GRADIENTS[prev.avatarColor] ? prev.avatarColor : 'indigo'),
      avatarUrl         : user.avatarUrl !== undefined ? _sanitizeAvatarUrl(user.avatarUrl) : _sanitizeAvatarUrl(prev.avatarUrl || ''),
      preferredCurrency : user.preferredCurrency !== undefined ? String(user.preferredCurrency || '') : (prev.preferredCurrency || ''),
      fyStartMonth      : user.fyStartMonth !== undefined ? Number(user.fyStartMonth) || null : (prev.fyStartMonth || null),
      loginAt           : user.loginAt || prev.loginAt || Date.now()
    };
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    try {
      const studyMetaRaw = localStorage.getItem('study_user_meta');
      if (studyMetaRaw) {
        const studyMeta = JSON.parse(studyMetaRaw);
        if (studyMeta && typeof studyMeta === 'object') {
          studyMeta.displayName = session.displayName;
          studyMeta.avatarColor = session.avatarColor;
          studyMeta.avatarUrl = session.avatarUrl;
          studyMeta.phone = session.phone;
          studyMeta.bio = session.bio;
          localStorage.setItem('study_user_meta', JSON.stringify(studyMeta));
        }
      }
    } catch (e) {}
    try { localStorage.setItem('lm_keep_signed_in', '1'); } catch (e) {}
    try { window.AndroidBridge?.flushCookies?.(); } catch (e) {}
    return session;
  }

  function clearSession() {
    localStorage.removeItem(SESSION_KEY);
  }

  function isLoggedIn() {
    const s = getSession();
    return !!(s && s.userId);
  }

  function getCurrentUser() { return getSession(); }

  function getCurrentUserId() {
    return getSession()?.userId || 'default';
  }

  function isAdmin() {
    return getSession()?.role === 'admin';
  }

  /* ══════════════════════════════════════════════════════
     UI GATING
  ══════════════════════════════════════════════════════ */
  function _resolveAppPageUrl(relPath) {
    try {
      var origin = window.location.origin || '';
      var pathname = window.location.pathname || '/';
      if (/\.html?$/i.test(pathname)) {
        pathname = pathname.slice(0, pathname.lastIndexOf('/') + 1);
      } else if (!pathname.endsWith('/')) {
        pathname = pathname + '/';
      }
      return origin + pathname + String(relPath || '').replace(/^\.?\//, '');
    } catch (e) {
      var base = window.location.href.split('?')[0].split('#')[0].split('/').slice(0, -1).join('/');
      return base + '/' + String(relPath || '').replace(/^\.?\//, '');
    }
  }

  function showLoginScreen() {
    window.LM_DB_READY = false;
    /* Redirect to the unified login page cleanly (query/hash-safe) */
    window.location.replace(_resolveAppPageUrl('login.html?action=logout'));
  }

  function hideLoginScreen() {
    const ls = document.getElementById('loginScreen');
    const ap = document.getElementById('app');
    if (ls) { ls.style.display = 'none'; ls.classList.remove('show'); }
    if (ap) ap.style.display = 'flex';
  }

  /* ══════════════════════════════════════════════════════
     LOGIN / LOGOUT
  ══════════════════════════════════════════════════════ */
  async function login(email, password) {
    if (typeof _supabase !== 'undefined' && _supabase?.auth) {
      /* ── Supabase authentication ─────────────────────────── */
      const { data, error } = await _supabase.auth.signInWithPassword({ email, password });
      if (error) throw new Error(error.message);

      const sbUser = data.user;

      /* ── Enforce MFA (AAL2) if user has verified 2FA enrolled ── */
      if (_supabase.auth.mfa && typeof _supabase.auth.mfa.getAuthenticatorAssuranceLevel === 'function') {
        try {
          const aalRes = await _supabase.auth.mfa.getAuthenticatorAssuranceLevel();
          if (aalRes?.data && aalRes.data.nextLevel === 'aal2' && aalRes.data.currentLevel !== 'aal2') {
            try { await _supabase.auth.signOut({ scope: 'local' }); } catch (e) {}
            throw new Error('Two-factor authentication (2FA) is enabled on this account. Please use the login screen to complete 2FA verification.');
          }
        } catch (aalErr) {
          if (aalErr && /Two-factor/i.test(aalErr.message || '')) throw aalErr;
        }
      }

      /* ── Fetch actual profile (role + active status) ─────── */
      const { data: profile, error: profErr } = await _supabase
        .from('user_profiles')
        .select('role, active, display_name, allowed_modules')
        .eq('id', sbUser.id)
        .single();

      if (profErr || !profile) {
        try { await _supabase.auth.signOut(); } catch (e) {}
        throw new Error('Account profile not found. Contact your administrator.');
      }

      if (!profile.active) {
        try { await _supabase.auth.signOut(); } catch (e) {}
        throw new Error('Your account is pending approval by an administrator.');
      }

      const sbMeta = sbUser.user_metadata || {};
      const user = {
        id                : sbUser.id,
        username          : sbUser.email,
        displayName       : profile.display_name || sbMeta.display_name || sbMeta.full_name || sbMeta.name || sbUser.email.split('@')[0],
        role              : profile.role || 'user',
        email             : sbUser.email,
        active            : profile.active,
        allowedModules    : profile.allowed_modules || [],
        phone             : sbMeta.phone || '',
        bio               : sbMeta.bio || '',
        avatarColor       : sbMeta.avatar_color || 'indigo',
        avatarUrl         : _resolveCloudAvatarUrl(sbMeta, profile, ''),
        preferredCurrency : sbMeta.preferred_currency || '',
        fyStartMonth      : sbMeta.fy_start_month || null
      };

      const session = setSession(user);
      _setCloudSessionValid(true, { userId: user.id });
      hideLoginScreen();
      updateUIForUser(session);
      startInactivityWatcher();

      if (typeof window.LM_StartApp === 'function') {
        await window.LM_StartApp();
      }
      if (typeof window.LM_claimUnassignedRecords === 'function') {
        window.LM_claimUnassignedRecords(user.id, { force: true }).catch(() => {});
      }

      return session;
    } else {
      /* ── Offline / Local fallback authentication (verified against LM_UserStore) ────────── */
      const users = (window.LM_UserStore && typeof window.LM_UserStore.getUsers === 'function')
        ? window.LM_UserStore.getUsers()
        : [];
      const targetEmail = String(email || '').trim().toLowerCase();
      const matched = users.find(u =>
        (u.email && u.email.toLowerCase() === targetEmail) ||
        (u.username && u.username.toLowerCase() === targetEmail)
      );

      if (matched) {
        if (matched.active === false) {
          throw new Error('Account is inactive.');
        }
        if (matched.passwordHash && matched.passwordSalt) {
          const ok = await verifyPassword(password || '', matched.passwordHash, matched.passwordSalt);
          if (!ok) throw new Error('Invalid email or password.');
        } else {
          throw new Error('Password verification unavailable offline for this cloud account.');
        }
      } else if (users.length > 0) {
        throw new Error('Invalid email or password.');
      }

      const displayName = (matched && matched.displayName) || email.split('@')[0] || 'User';
      const user = matched ? Object.assign({}, matched) : {
        id             : 'u_' + Math.random().toString(36).substring(2, 9),
        username       : email,
        displayName    : displayName.charAt(0).toUpperCase() + displayName.slice(1),
        role           : 'user',
        email          : email,
        active         : true,
        allowedModules : []
      };

      const session = setSession(user);
      _setCloudSessionValid(false, { reason: 'local-fallback' });
      hideLoginScreen();
      updateUIForUser(session);
      startInactivityWatcher();

      if (typeof window.LM_StartApp === 'function') {
        await window.LM_StartApp();
      }
      if (typeof window.LM_claimUnassignedRecords === 'function') {
        window.LM_claimUnassignedRecords(user.id, { force: true }).catch(() => {});
      }

      return session;
    }
  }

  async function logout() {
    if (_isLoggingOut) return;
    _isLoggingOut = true;
    stopInactivityWatcher();

    /* ── Save to cloud BEFORE wiping state (bounded timeout so hung network never traps logout) ── */
    if (window.LM_CloudSync && typeof window.LM_CloudSync.saveOnLogout === 'function') {
      try { await _withTimeout(window.LM_CloudSync.saveOnLogout(), 2200); } catch (e) {}
    }

    /* ── Supabase local+remote sign out with explicit timeout guard ── */
    if (typeof _supabase !== 'undefined' && _supabase?.auth) {
      try { await _withTimeout(_supabase.auth.signOut({ scope: 'local' }), 1500); } catch (e) {}
      try { _supabase.auth.signOut().catch?.(() => {}); } catch (e) {}
    }

    const session = getSession();
    if (session) {
      try { window.LM_UserStore.logActivity(session.userId, 'logout', 'Logged out'); } catch {}
    }

    /* Emit logout event before wiping state */
    if (window.LM_Bus) LM_Bus.emit('lm:auth:logout', { userId: session?.userId });

    /* Wipe sensitive in-memory state across ALL 30+ stores */
    if (window.state) {
      ['transactions','budgets','loans','reminders','savings','investments',
       'credentials','notes','note_folders','note_attachments','note_versions',
       'trips','routes','emi_loans','net_worth_snapshots','allocation_targets',
       'sip_plan','audit_logs','auditLog','savings_goals','subscriptions',
       'credit_cards','vehicles','receipt_attachments','businesses','business_transactions',
       'stock_holdings','stock_portfolios','stock_transactions','category_rules_store',
       'bill_splits_store','fd_rd','tx_templates','dashboard_config','recurringTransactions',
       'study_notes','study_streak','study_progress','study_goals','study_reviews'].forEach(k => {
        if (Array.isArray(window.state[k])) window.state[k] = [];
      });
      window.state.essentials_settings = {};
      window.state.settings = {};
    }

    /* Reset DB – use the exposed reset function from Common.js which also resets the module-level `let db` */
    if (typeof window.LM_resetDB === 'function') {
      window.LM_resetDB();
    } else {
      try { if (window.db) { window.db.close(); } } catch {}
      window.db = null;
      window.LM_DB_READY = false;
    }

    /* Unconditionally purge localStorage Supabase + session tokens so re-login always starts fresh */
    try { window.LM_MasterCrypto?.lockVault?.(true); } catch {}
    try { window.LM_lockCredVault?.(); } catch {}
    try {
      sessionStorage.removeItem('gemini_api_key');
      localStorage.removeItem('gemini_api_key');
    } catch {}
    clearSession();
    _purgeSupabaseStorage();
    _cloudSessionValid = null;
    showLoginScreen();
    _renderLoginError('');
  }

  /* ══════════════════════════════════════════════════════
     SIDEBAR / UI PERSONALISATION
  ══════════════════════════════════════════════════════ */
  function updateUIForUser(user) {
    /* Logo subtitle */
    const sub = document.querySelector('.sidebar-logo-sub');
    if (sub) sub.textContent = user.displayName || user.username;

    /* Topbar user chip */
    const initial = (user.displayName || user.username || 'U').charAt(0).toUpperCase();
    const chip = document.getElementById('topbarUserChip');
    _applyAvatarToEl(chip, user, initial);
    const chipMenu = document.getElementById('topbarUserChipMenu');
    _applyAvatarToEl(chipMenu, user, initial);
    const name = document.getElementById('topbarUserName');
    if (name) name.textContent = user.displayName || user.username;
    const roleTag = document.getElementById('topbarUserRole');
    if (roleTag) {
      roleTag.textContent = user.role === 'admin' ? '⭐ Admin' : '👤 User';
      roleTag.style.color  = user.role === 'admin' ? 'var(--gold)' : 'var(--text-3)';
    }

    /* Refresh Dashboard personalized greeting cleanly */
    try {
      if (typeof window.setGreeting === 'function') window.setGreeting();
    } catch (e) {}

    /* Admin section visibility */
    const adminSec = document.getElementById('adminSidebarSection');
    if (adminSec) adminSec.style.display = user.role === 'admin' ? 'block' : 'none';

    /* Module access */
    _applyModuleAccess(user);
  }

  function _applyModuleAccess(user) {
    const ALL_MODULES = [
      'transactions','analytics','gold','wealth','essentials','loans','investments',
      'budgets','trips','notes','credentials',
      'subscriptions','savings-goals','emergency-fund','debt-payoff','wealth-goals',
      'tax-planner','fy-summary','month-comparison','spending-heatmap',
      'cash-flow-calendar','templates','dashboard-config'
    ];

    if (user.role === 'admin') {
      document.querySelectorAll('.sidebar-nav-item[data-module]').forEach(el => { el.style.display = ''; });
      return;
    }

    /* allowedModules comes from session (set during login from user_profiles) */
    const allowed = user.allowedModules || getSession()?.allowedModules || [];
    if (!allowed || allowed.length === 0) return; /* empty = all modules allowed */

    ALL_MODULES.forEach(mod => {
      const el = document.querySelector(`.sidebar-nav-item[data-module="${mod}"]`);
      if (!el) return;
      el.style.display = allowed.includes(mod) ? '' : 'none';
    });
  }

  /* ══════════════════════════════════════════════════════
     LOGIN SCREEN RENDERING
  ══════════════════════════════════════════════════════ */
  function _renderLoginError(msg) {
    const el = document.getElementById('loginError');
    if (!el) return;
    el.textContent = msg;
    el.style.display = msg ? 'block' : 'none';
  }

  function _bindLoginForm() {
    const form     = document.getElementById('loginForm');
    const btnLogin = document.getElementById('btnLogin');
    const pwInput  = document.getElementById('loginPassword');
    const togglePw = document.getElementById('toggleLoginPw');

    if (togglePw && pwInput) {
      togglePw.addEventListener('click', () => {
        const isText = pwInput.type === 'text';
        pwInput.type = isText ? 'password' : 'text';
        togglePw.textContent = isText ? '👁' : '🙈';
      });
    }

    async function doLogin(e) {
      if (e) e.preventDefault();
      const username = document.getElementById('loginUsername')?.value.trim() || '';
      const password = document.getElementById('loginPassword')?.value || '';

      if (!username || !password) {
        _renderLoginError('Please enter both username and password.');
        return;
      }

      btnLogin && (btnLogin.disabled = true);
      btnLogin && (btnLogin.textContent = 'Signing in…');
      _renderLoginError('');

      try {
        await login(username, password);
      } catch (err) {
        _renderLoginError(err.message || 'Login failed.');
        btnLogin && (btnLogin.disabled = false);
        btnLogin && (btnLogin.textContent = 'Sign In');
      }
    }

    if (form)     form.addEventListener('submit', doLogin);
    if (btnLogin) btnLogin.addEventListener('click', doLogin);

    /* Press Enter in any field */
    document.querySelectorAll('#loginUsername,#loginPassword').forEach(el => {
      el.addEventListener('keydown', e => { if (e.key === 'Enter') doLogin(e); });
    });
  }

  /* ══════════════════════════════════════════════════════
     PIN / BIOMETRIC APP LOCK
  ══════════════════════════════════════════════════════ */
  function getPinKey(userId) { return userKey(userId || getCurrentUserId(), 'pin_hash'); }
  function getAppLockKey(userId) { return userKey(userId || getCurrentUserId(), 'app_lock_enabled'); }
  function getBiometricKey(userId) { return userKey(userId || getCurrentUserId(), 'biometric_enabled'); }
  function getLockTimeoutKey(userId) { return userKey(userId || getCurrentUserId(), 'lock_timeout'); }

  function _legacyHashPin(pin) {
    let h = 0;
    for (let i = 0; i < pin.length; i++) {
      h = (Math.imul(31, h) + pin.charCodeAt(i)) | 0;
    }
    return 'pin_' + Math.abs(h).toString(36) + '_' + pin.split('').reduce((a,c)=>a+c.charCodeAt(0),0);
  }

  function _syncSha256(str) {
    const K = [
      0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
      0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
      0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
      0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
      0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
      0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
      0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
      0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
    ];
    const bytes = Array.from(new TextEncoder().encode(String(str)));
    const bitLen = bytes.length * 8;
    bytes.push(0x80);
    while ((bytes.length % 64) !== 56) bytes.push(0);
    const hi = Math.floor(bitLen / 0x100000000);
    const lo = bitLen >>> 0;
    bytes.push((hi>>>24)&255,(hi>>>16)&255,(hi>>>8)&255,hi&255,(lo>>>24)&255,(lo>>>16)&255,(lo>>>8)&255,lo&255);
    const H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
    const rotr = (x, n) => (x >>> n) | (x << (32 - n));
    const w = new Array(64);
    for (let off = 0; off < bytes.length; off += 64) {
      for (let i = 0; i < 16; i++) {
        w[i] = (bytes[off+i*4]<<24)|(bytes[off+i*4+1]<<16)|(bytes[off+i*4+2]<<8)|bytes[off+i*4+3];
      }
      for (let i = 16; i < 64; i++) {
        const s0 = rotr(w[i-15],7) ^ rotr(w[i-15],18) ^ (w[i-15]>>>3);
        const s1 = rotr(w[i-2],17) ^ rotr(w[i-2],19) ^ (w[i-2]>>>10);
        w[i] = (w[i-16] + s0 + w[i-7] + s1) | 0;
      }
      let [a,b,c,d,e,f,g,h] = H;
      for (let i = 0; i < 64; i++) {
        const S1 = rotr(e,6) ^ rotr(e,11) ^ rotr(e,25);
        const ch = (e & f) ^ (~e & g);
        const t1 = (h + S1 + ch + K[i] + w[i]) | 0;
        const S0 = rotr(a,2) ^ rotr(a,13) ^ rotr(a,22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + maj) | 0;
        h=g; g=f; f=e; e=(d+t1)|0; d=c; c=b; b=a; a=(t1+t2)|0;
      }
      H[0]=(H[0]+a)|0; H[1]=(H[1]+b)|0; H[2]=(H[2]+c)|0; H[3]=(H[3]+d)|0;
      H[4]=(H[4]+e)|0; H[5]=(H[5]+f)|0; H[6]=(H[6]+g)|0; H[7]=(H[7]+h)|0;
    }
    return H.map(v => (v >>> 0).toString(16).padStart(8, '0')).join('');
  }

  function _saltedPinDigest(pin, salt, iterations) {
    const rounds = iterations || 256;
    let cur = salt + ':' + String(pin);
    for (let i = 0; i < rounds; i++) {
      cur = _syncSha256(cur + ':' + i);
    }
    return rounds >= 4096 ? `pin_v2s$${salt}$${cur}` : `pin_v2$${salt}$${cur}`;
  }

  function hashPin(pin, existingSalt) {
    let salt = existingSalt;
    if (!salt) {
      const arr = new Uint8Array(12);
      if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
        crypto.getRandomValues(arr);
      } else {
        throw new Error('Secure random number generator unavailable for PIN hashing.');
      }
      salt = Array.from(arr, b => b.toString(16).padStart(2, '0')).join('');
    }
    return _saltedPinDigest(pin, salt, 4096);
  }

  function isPinSet(userId) {
    return !!localStorage.getItem(getPinKey(userId || getCurrentUserId()));
  }

  async function _derivePinPbkdf2(pin, salt, iterations) {
    if (!(typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined')) {
      return _saltedPinDigest(pin, salt, 4096);
    }
    const enc = new TextEncoder();
    const keyMat = await crypto.subtle.importKey(
      'raw',
      enc.encode(String(pin)),
      'PBKDF2',
      false,
      ['deriveBits']
    );
    const bits = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: enc.encode('lm_pin_v3:' + String(salt)),
        iterations: iterations || 120000,
        hash: 'SHA-256'
      },
      keyMat,
      256
    );
    const bytes = new Uint8Array(bits);
    let hex = '';
    for (let i = 0; i < bytes.length; i++) {
      hex += bytes[i].toString(16).padStart(2, '0');
    }
    return `pin_v3$${salt}$${hex}`;
  }

  function _constantTimeEqual(a, b) {
    const sa = String(a || '');
    const sb = String(b || '');
    if (sa.length !== sb.length) return false;
    let diff = 0;
    for (let i = 0; i < sa.length; i++) {
      diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
    }
    return diff === 0;
  }

  async function setPinAsync(pin, userId) {
    if (!pin) return;
    const uid = userId || getCurrentUserId();
    const arr = new Uint8Array(16);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      crypto.getRandomValues(arr);
    } else {
      throw new Error('Secure random number generator unavailable for PIN hashing.');
    }
    const salt = Array.from(arr, b => b.toString(16).padStart(2, '0')).join('');
    const digest = await _derivePinPbkdf2(pin, salt, 120000);
    localStorage.setItem(getPinKey(uid), digest);
    try {
      localStorage.removeItem(userKey(uid, 'pin_fails'));
      localStorage.removeItem(userKey(uid, 'pin_locked_until'));
    } catch (e) {}
  }

  async function verifyPinAsync(pin, userId) {
    const uid = userId || getCurrentUserId();
    if (getPinLockoutRemainingMs(uid) > 0) return false;
    const stored = localStorage.getItem(getPinKey(uid));
    if (!stored) return false;
    let matched = false;
    let needsUpgrade = false;
    if (stored.startsWith('pin_v3$')) {
      const parts = stored.split('$');
      if (parts.length !== 3) return false;
      const expected = await _derivePinPbkdf2(pin, parts[1], 120000);
      matched = _constantTimeEqual(stored, expected);
    } else if (stored.startsWith('pin_v2s$')) {
      const parts = stored.split('$');
      if (parts.length !== 3) return false;
      matched = _constantTimeEqual(stored, _saltedPinDigest(pin, parts[1], 4096));
      needsUpgrade = matched;
    } else if (stored.startsWith('pin_v2$')) {
      const parts = stored.split('$');
      if (parts.length !== 3) return false;
      matched = _constantTimeEqual(stored, _saltedPinDigest(pin, parts[1], 256));
      needsUpgrade = matched;
    } else if (stored === _legacyHashPin(pin)) {
      matched = true;
      needsUpgrade = true;
    }

    if (matched) {
      if (needsUpgrade) {
        try { await setPinAsync(pin, uid); } catch (e) {}
      }
      try {
        localStorage.removeItem(userKey(uid, 'pin_fails'));
        localStorage.removeItem(userKey(uid, 'pin_locked_until'));
      } catch (e) {}
      return true;
    }

    try {
      const fails = Number(localStorage.getItem(userKey(uid, 'pin_fails')) || 0) + 1;
      localStorage.setItem(userKey(uid, 'pin_fails'), String(fails));
      if (fails >= 5) {
        const lockMs = fails >= 8 ? (5 * 60 * 1000) : (30 * 1000);
        localStorage.setItem(userKey(uid, 'pin_locked_until'), String(Date.now() + lockMs));
      }
    } catch (e) {}
    return false;
  }

  function setPin(pin, userId) {
    const uid = userId || getCurrentUserId();
    localStorage.setItem(getPinKey(uid), hashPin(pin));
    try {
      localStorage.removeItem(userKey(uid, 'pin_fails'));
      localStorage.removeItem(userKey(uid, 'pin_locked_until'));
    } catch (e) {}
  }

  function removePin(userId) {
    const uid = userId || getCurrentUserId();
    localStorage.removeItem(getPinKey(uid));
    try {
      localStorage.removeItem(userKey(uid, 'pin_fails'));
      localStorage.removeItem(userKey(uid, 'pin_locked_until'));
    } catch (e) {}
  }

  function getPinLockoutRemainingMs(userId) {
    const uid = userId || getCurrentUserId();
    const until = Number(localStorage.getItem(userKey(uid, 'pin_locked_until')) || 0);
    return until > Date.now() ? (until - Date.now()) : 0;
  }

  function verifyPin(pin, userId) {
    const uid = userId || getCurrentUserId();
    if (getPinLockoutRemainingMs(uid) > 0) return false;
    const stored = localStorage.getItem(getPinKey(uid));
    if (!stored) return false;
    let matched = false;
    if (stored.startsWith('pin_v2s$') || stored.startsWith('pin_v2$')) {
      const parts = stored.split('$');
      if (parts.length !== 3) return false;
      const rounds = stored.startsWith('pin_v2s$') ? 4096 : 256;
      const expected = _saltedPinDigest(pin, parts[1], rounds);
      let diff = stored.length ^ expected.length;
      for (let i = 0; i < Math.min(stored.length, expected.length); i++) {
        diff |= stored.charCodeAt(i) ^ expected.charCodeAt(i);
      }
      matched = (diff === 0);
      if (matched && rounds < 4096) setPin(pin, uid);
    } else if (stored === _legacyHashPin(pin)) {
      // Transparent migration for legacy pin_ hashes
      setPin(pin, uid);
      matched = true;
    }

    if (matched) {
      try {
        localStorage.removeItem(userKey(uid, 'pin_fails'));
        localStorage.removeItem(userKey(uid, 'pin_locked_until'));
      } catch (e) {}
      return true;
    }

    try {
      const fails = Number(localStorage.getItem(userKey(uid, 'pin_fails')) || 0) + 1;
      localStorage.setItem(userKey(uid, 'pin_fails'), String(fails));
      if (fails >= 5) {
        const lockMs = fails >= 8 ? (5 * 60 * 1000) : (30 * 1000);
        localStorage.setItem(userKey(uid, 'pin_locked_until'), String(Date.now() + lockMs));
      }
    } catch (e) {}
    return false;
  }

  function _syncNativeScreenSecurity() {
    try {
      if (window.AndroidBridge && typeof window.AndroidBridge.setScreenSecurityEnabled === 'function') {
        const uid = getCurrentUserId();
        const appLock = isAppLockEnabled(uid);
        const privacy = localStorage.getItem('lm_privacy_mode') === '1';
        window.AndroidBridge.setScreenSecurityEnabled(appLock || privacy);
      }
    } catch (e) {
      console.warn('[Auth] Error syncing screen security:', e);
    }
  }

  function isAppLockEnabled(userId) {
    const uid = userId || getCurrentUserId();
    return localStorage.getItem(getAppLockKey(uid)) === 'true' && isPinSet(uid);
  }

  function setAppLockEnabled(enabled, userId) {
    const uid = userId || getCurrentUserId();
    localStorage.setItem(getAppLockKey(uid), enabled ? 'true' : 'false');
    localStorage.setItem('lm_app_lock_enabled', enabled ? 'true' : 'false');
    _syncNativeScreenSecurity();
    try {
      if (window.LM_ProfileModal && typeof window.LM_ProfileModal.refresh === 'function') {
        window.LM_ProfileModal.refresh();
      }
    } catch (e) {}
  }

  function isBiometricEnabled(userId) {
    const uid = userId || getCurrentUserId();
    return localStorage.getItem(getBiometricKey(uid)) === 'true';
  }

  function setBiometricEnabled(enabled, userId) {
    const uid = userId || getCurrentUserId();
    localStorage.setItem(getBiometricKey(uid), enabled ? 'true' : 'false');
    localStorage.setItem('lm_biometric_enabled', enabled ? 'true' : 'false');
  }

  function getLockTimeout(userId) {
    const uid = userId || getCurrentUserId();
    const val = localStorage.getItem(getLockTimeoutKey(uid));
    return val !== null ? parseInt(val, 10) : 60000; // default 1 min
  }

  function setLockTimeout(ms, userId) {
    const uid = userId || getCurrentUserId();
    localStorage.setItem(getLockTimeoutKey(uid), String(ms));
  }

  let _isAppLockScreenActive = false;

  /* ── Modern Glassmorphism App Lock Screen ── */
  /* ── Modern Glassmorphism App Lock Screen ── */
  function showAppLockScreen(onSuccess) {
    if (_isAppLockScreenActive) return;
    const existing = document.getElementById('pinLockScreen');
    if (existing) existing.remove();

    _isAppLockScreenActive = true;
    const uid = getCurrentUserId();
    const userObj = getCurrentUser();
    const displayName = userObj?.displayName || userObj?.username || 'LedgerMate User';
    const biometricActive = isBiometricEnabled(uid) && typeof window.LM_Biometrics !== 'undefined';

    let entered = '';
    const el = document.createElement('div');
    el.id = 'pinLockScreen';
    el.className = 'lm-lock-screen-overlay';

    el.innerHTML = `
      <div class="lm-lock-card">
        <div class="lm-lock-logo">
          <div class="lm-lock-avatar">${displayName.charAt(0).toUpperCase()}</div>
        </div>
        <div class="lm-lock-title">Welcome Back</div>
        <div class="lm-lock-sub">${displayName}</div>
        <div class="lm-lock-instruction">${biometricActive ? 'Use Fingerprint / Face ID or enter 4-digit PIN' : 'Enter 4-digit security PIN to unlock'}</div>
        
        <div class="lm-lock-error" id="lockScreenErr" style="display:none;"></div>

        <!-- 4 Dots Indicator -->
        <div class="lm-lock-dots" id="lockScreenDots">
          ${[0, 1, 2, 3].map(() => `<div class="lm-lock-dot"></div>`).join('')}
        </div>

        <!-- Touch Numpad -->
        <div class="lm-lock-numpad">
          ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(num => `
            <button type="button" class="lm-numpad-btn" data-key="${num}">${num}</button>
          `).join('')}
          <!-- Bottom row: Biometrics button, 0, Backspace -->
          <button type="button" class="lm-numpad-btn lm-numpad-bio ${biometricActive ? 'active' : 'disabled'}" data-key="bio" title="Scan Biometrics">
            <span style="font-size:22px;line-height:1;">👆</span>
          </button>
          <button type="button" class="lm-numpad-btn" data-key="0">0</button>
          <button type="button" class="lm-numpad-btn lm-numpad-back" data-key="del" title="Delete">
            <span style="font-size:20px;line-height:1;">⌫</span>
          </button>
        </div>

        <!-- Bottom Safe Option -->
        <div class="lm-lock-footer">
          <button type="button" class="lm-lock-pw-btn" id="lockUsePwBtn">🚪 Sign out / Use Password</button>
        </div>
      </div>
    `;

    function updateLockUI(err, isSuccess) {
      const errEl = el.querySelector('#lockScreenErr');
      if (errEl) {
        if (err) {
          errEl.textContent = err;
          errEl.style.display = 'block';
        } else {
          errEl.textContent = '';
          errEl.style.display = 'none';
        }
      }

      const dotsWrap = el.querySelector('#lockScreenDots');
      if (dotsWrap) {
        if (err) {
          dotsWrap.classList.add('shake');
          setTimeout(() => dotsWrap.classList.remove('shake'), 500);
        }
        const dots = dotsWrap.querySelectorAll('.lm-lock-dot');
        dots.forEach((dot, i) => {
          dot.classList.toggle('filled', i < entered.length);
          dot.classList.toggle('success', !!isSuccess);
        });
      }
    }

    el.querySelectorAll('.lm-numpad-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const k = btn.getAttribute('data-key');
        if (k === 'bio') {
          triggerBiometricUnlock();
        } else if (k === 'del') {
          handlePinKey('⌫');
        } else if (k !== null) {
          handlePinKey(k);
        }
      });
    });

    const pwBtn = el.querySelector('#lockUsePwBtn');
    if (pwBtn) {
      pwBtn.addEventListener('click', () => {
        unlockCleanup();
        logout();
      });
    }

    function unlockCleanup() {
      _isAppLockScreenActive = false;
      document.removeEventListener('keydown', keyHandler);
      if (el.parentNode) el.remove();
    }

    function grantUnlock() {
      updateLockUI(null, true);
      try { navigator.vibrate?.(40); } catch (e) {}
      setTimeout(() => {
        unlockCleanup();
        if (typeof onSuccess === 'function') onSuccess();
      }, 250);
    }

    async function handlePinKey(k) {
      if (k === '⌫') {
        if (entered.length > 0) {
          entered = entered.slice(0, -1);
          updateLockUI();
        }
        return;
      }
      if (entered.length >= 4) return;
      entered += k;
      updateLockUI();

      if (entered.length === 4) {
        if (await verifyPinAsync(entered, uid)) {
          grantUnlock();
        } else {
          try { navigator.vibrate?.([50, 50, 50]); } catch (e) {}
          entered = '';
          updateLockUI('Incorrect PIN. Please try again.');
        }
      }
    }

    async function triggerBiometricUnlock() {
      if (!window.LM_Biometrics) return;
      try {
        const ok = await window.LM_Biometrics.verify();
        if (ok) {
          grantUnlock();
        }
      } catch (e) {
        console.warn('[LockScreen] Biometric verification error:', e);
      }
    }

    const keyHandler = (e) => {
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        handlePinKey(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handlePinKey('⌫');
      }
    };

    updateLockUI();
    document.body.appendChild(el);
    document.addEventListener('keydown', keyHandler);

    // Auto-trigger biometric verification if active
    if (biometricActive) {
      setTimeout(() => {
        triggerBiometricUnlock();
      }, 350);
    }
  }

  /* ── Background / Inactive App Lock Watcher ── */
  let _lastHiddenTime = 0;
  function _setupAppLockResumeWatcher() {
    function onVisibilityChange() {
      if (document.visibilityState === 'hidden') {
        _lastHiddenTime = Date.now();
      } else if (document.visibilityState === 'visible') {
        if (!_isAppLockScreenActive && isLoggedIn()) {
          const uid = getCurrentUserId();
          if (isAppLockEnabled(uid)) {
            const timeout = getLockTimeout(uid);
            if (_lastHiddenTime > 0 && (Date.now() - _lastHiddenTime >= timeout)) {
              showAppLockScreen();
            }
          }
        }
      }
    }

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pageshow', (e) => {
      if (e.persisted && !_isAppLockScreenActive && isLoggedIn()) {
        const uid = getCurrentUserId();
        if (isAppLockEnabled(uid)) {
          showAppLockScreen();
        }
      }
    });
    window.addEventListener('lm:native:lifecycle', (e) => {
      const st = String(e?.detail?.state || '').toLowerCase();
      if (st === 'paused' || st === 'stopped' || st === 'background') {
        _lastHiddenTime = Date.now();
      } else if (st === 'resumed' || st === 'foreground') {
        if (!_isAppLockScreenActive && isLoggedIn()) {
          const uid = getCurrentUserId();
          if (isAppLockEnabled(uid)) {
            const timeout = getLockTimeout(uid);
            if (_lastHiddenTime > 0 && (Date.now() - _lastHiddenTime >= timeout)) {
              showAppLockScreen();
            }
          }
        }
      }
    });
  }
  _setupAppLockResumeWatcher();

  /* ── Modern App Security (PIN & Biometrics) Settings Page ── */
  async function openAppLockSettingsModal(initialView) {
    const uid = getCurrentUserId();
    let lockEnabled = isAppLockEnabled(uid);
    let bioEnabled = isBiometricEnabled(uid);
    let currentTimeout = getLockTimeout(uid);
    let hasPin = isPinSet(uid);

    let bioSupported = false;
    if (window.LM_Biometrics && typeof window.LM_Biometrics.isAvailable === 'function') {
      try { bioSupported = await window.LM_Biometrics.isAvailable(); } catch (e) { bioSupported = false; }
    }

    const pageHost = (!initialView) ? document.getElementById('appLockPageContent') : null;
    const isPageMode = !!(pageHost && typeof window.LM_mountToolPage === 'function');
    const modal = isPageMode ? pageHost : document.createElement('div');
    if (!isPageMode) {
      modal.className = 'modal-overlay';
      modal.id = 'appLockSettingsModal';
      modal.style.display = 'flex';
      modal.style.zIndex = '10005';
    }

    function renderModal(view, viewData) {
      if (view === 'setPin' || view === 'changePin' || view === 'verifyToDisable') {
        renderPinFlow(view, viewData);
        return;
      }

      lockEnabled = isAppLockEnabled(uid);
      bioEnabled = isBiometricEnabled(uid);
      hasPin = isPinSet(uid);

      const contentMarkup = `
        <div class="${isPageMode ? 'lm-tool-page-wrap' : 'modal'}" style="${isPageMode ? '' : 'max-width:440px;width:92%;background:var(--bg2);border:1px solid var(--border);border-radius:20px;padding:0;overflow:hidden;box-shadow:var(--shadow), 0 10px 40px rgba(0,0,0,0.5);'}">
          <div class="${isPageMode ? 'lm-tool-top-head' : 'modal-header'}" style="${isPageMode ? '' : 'padding:18px 22px;border-bottom:1px solid var(--border);background:linear-gradient(135deg,rgba(0,212,180,0.08),rgba(167,139,250,0.05));display:flex;align-items:center;justify-content:space-between;'}">
            <div style="display:flex;align-items:center;gap:10px;">
              <span style="font-size:22px;">🛡️</span>
              <div>
                <h2 class="lm-tool-title" style="font-size:16px;font-weight:800;margin:0;color:var(--text);">App Security &amp; Lock</h2>
                <div class="lm-tool-sub" style="font-size:12px;color:var(--text-3);">Protect LedgerMate with Biometrics &amp; PIN</div>
              </div>
            </div>
            ${isPageMode ? '' : '<button type="button" class="modal-close" id="closeSecurityModalBtn" style="background:none;border:none;color:var(--text-3);font-size:20px;cursor:pointer;">&times;</button>'}
          </div>

          <div class="${isPageMode ? 'lm-tool-card' : 'modal-body'}" style="${isPageMode ? 'display:flex;flex-direction:column;gap:14px;' : 'padding:22px;display:flex;flex-direction:column;gap:16px;max-height:75vh;overflow-y:auto;'}">
            <!-- Master Lock Toggle Card -->
            <div style="background:var(--surface);border:1px solid ${lockEnabled ? 'rgba(0,212,180,0.3)' : 'var(--border)'};border-radius:14px;padding:16px;display:flex;align-items:center;justify-content:space-between;transition:all 0.2s;">
              <div style="max-width:75%;">
                <div style="font-size:14px;font-weight:700;color:var(--text);display:flex;align-items:center;gap:6px;">
                  <span>🔒 App Lock</span>
                  <span style="font-size:10px;padding:2px 8px;border-radius:99px;font-weight:700;${lockEnabled ? 'background:rgba(52,211,153,0.15);color:var(--emerald);border:1px solid rgba(52,211,153,0.3);' : 'background:rgba(255,255,255,0.06);color:var(--text-3);'}">${lockEnabled ? 'ENABLED' : 'DISABLED'}</span>
                </div>
                <div style="font-size:12px;color:var(--text-3);margin-top:4px;">Require authentication when opening or resuming LedgerMate</div>
              </div>
              <label class="lm-toggle-switch">
                <input type="checkbox" id="appLockToggle" ${lockEnabled ? 'checked' : ''}>
                <span class="lm-toggle-slider"></span>
              </label>
            </div>

            <!-- Biometrics Card -->
            <div style="background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:16px;opacity:${lockEnabled ? '1' : '0.5'};pointer-events:${lockEnabled ? 'auto' : 'none'};transition:all 0.2s;">
              <div style="display:flex;align-items:center;justify-content:space-between;">
                <div style="max-width:75%;">
                  <div style="font-size:14px;font-weight:700;color:var(--text);display:flex;align-items:center;gap:6px;">
                    <span>👆 Biometric Unlock</span>
                    <span style="font-size:10px;padding:2px 8px;border-radius:99px;font-weight:700;${bioSupported ? (bioEnabled ? 'background:rgba(52,211,153,0.15);color:var(--emerald);border:1px solid rgba(52,211,153,0.3);' : 'background:rgba(0,212,180,0.1);color:var(--teal);') : 'background:rgba(251,113,133,0.1);color:var(--rose);'}">
                      ${bioSupported ? (bioEnabled ? 'ACTIVE' : 'READY') : 'NOT SUPPORTED'}
                    </span>
                  </div>
                  <div style="font-size:12px;color:var(--text-3);margin-top:4px;">
                    ${bioSupported ? 'Unlock with Fingerprint / Touch ID / Face ID' : 'Hardware platform authenticator not available on this device'}
                  </div>
                </div>
                <label class="lm-toggle-switch">
                  <input type="checkbox" id="bioLockToggle" ${bioEnabled && bioSupported ? 'checked' : ''} ${!bioSupported ? 'disabled' : ''}>
                  <span class="lm-toggle-slider"></span>
                </label>
              </div>
            </div>

            <!-- PIN Management Card -->
            <div style="background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:16px;opacity:${lockEnabled ? '1' : '0.5'};pointer-events:${lockEnabled ? 'auto' : 'none'};">
              <div style="display:flex;align-items:center;justify-content:space-between;">
                <div>
                  <div style="font-size:14px;font-weight:700;color:var(--text);">🔢 4-Digit Security PIN</div>
                  <div style="font-size:12px;color:var(--text-3);margin-top:4px;">${hasPin ? 'PIN is set and active as primary/fallback' : 'No PIN configured yet'}</div>
                </div>
                <button type="button" id="changePinBtn" class="btn btn-secondary btn-sm" style="font-size:12px;padding:6px 14px;">
                  ${hasPin ? 'Change PIN' : 'Set PIN'}
                </button>
              </div>
            </div>

            <!-- Auto-Lock Timeout Selector -->
            <div style="background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:16px;opacity:${lockEnabled ? '1' : '0.5'};pointer-events:${lockEnabled ? 'auto' : 'none'};">
              <div style="font-size:14px;font-weight:700;color:var(--text);margin-bottom:8px;">⏱️ Auto-Lock Delay</div>
              <div style="font-size:12px;color:var(--text-3);margin-bottom:12px;">Lock LedgerMate after being in the background for:</div>
              <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;">
                ${[
                  { label: 'Immediate', ms: 0 },
                  { label: '1 Minute', ms: 60000 },
                  { label: '5 Minutes', ms: 300000 }
                ].map(opt => `
                  <button type="button" class="lm-timeout-pill ${currentTimeout === opt.ms ? 'active' : ''}" data-timeout="${opt.ms}">
                    ${opt.label}
                  </button>
                `).join('')}
              </div>
            </div>

            <!-- Android Screenshot Protection & Screen Privacy -->
            <div style="background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:16px;">
              <div style="display:flex;align-items:center;justify-content:space-between;">
                <div style="max-width:82%;">
                  <div style="font-size:14px;font-weight:700;color:var(--text);display:flex;align-items:center;gap:6px;">
                    <span>🛡️ Screenshot &amp; App Switcher Protection</span>
                    <span style="font-size:10px;padding:2px 8px;border-radius:99px;font-weight:700;${lockEnabled || (localStorage.getItem('lm_privacy_mode') === '1') ? 'background:rgba(52,211,153,0.15);color:var(--emerald);' : 'background:rgba(255,255,255,0.06);color:var(--text-3);'}">
                      ${lockEnabled || (localStorage.getItem('lm_privacy_mode') === '1') ? 'ACTIVE (FLAG_SECURE)' : 'STANDBY'}
                    </span>
                  </div>
                  <div style="font-size:12px;color:var(--text-3);margin-top:4px;">
                    Prevents Android screen captures and masks recents preview switcher when App Lock or Stealth Mode is engaged.
                  </div>
                </div>
              </div>
            </div>

            <!-- Lock Now Quick Test -->
            ${lockEnabled ? `
              <div style="text-align:center;margin-top:4px;">
                <button type="button" id="lockNowTestBtn" class="btn btn-ghost" style="font-size:12px;color:var(--teal);border:1px dashed rgba(0,212,180,0.3);width:100%;padding:10px;">
                  🔒 Lock LedgerMate Now (Test Screen)
                </button>
              </div>
            ` : ''}

            <!-- Panic Emergency Reset -->
            <div style="background:rgba(239,68,68,0.04);border:1px dashed rgba(239,68,68,0.25);border-radius:14px;padding:14px;margin-top:4px;">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
                <div>
                  <div style="font-size:13px;font-weight:700;color:var(--rose);">⚠️ Emergency Local Data Wipe</div>
                  <div style="font-size:11px;color:var(--text-3);margin-top:2px;">Purge all local session data, cached balances &amp; offline storage on this device</div>
                </div>
                <button type="button" id="panicWipeBtn" class="btn btn-danger btn-sm" style="font-size:11px;padding:6px 12px;white-space:nowrap;background:rgba(239,68,68,0.2);color:var(--rose);border:1px solid rgba(239,68,68,0.4);">
                  Wipe Data
                </button>
              </div>
            </div>
          </div>
        </div>
      `;

      if (isPageMode) {
        window.LM_mountToolPage('app-lock', modal, contentMarkup, {
          title: 'App Security & PIN',
          sub: 'Biometrics & vault lock',
          subpage: true
        });
      } else {
        modal.innerHTML = contentMarkup;
      }

      // Event Bindings
      modal.querySelector('#closeSecurityModalBtn')?.addEventListener('click', () => { if (!isPageMode) modal.remove(); });

      // Master App Lock Toggle
      const appLockToggle = modal.querySelector('#appLockToggle');
      if (appLockToggle) {
        appLockToggle.addEventListener('change', async (e) => {
          const checked = e.target.checked;
          if (checked) {
            if (!isPinSet(uid)) {
              renderModal('setPin', {
                onComplete: () => {
                  setAppLockEnabled(true, uid);
                  renderModal();
                  if (typeof showToast === 'function') showToast('🛡️ App Lock enabled successfully!', 'success');
                },
                onCancel: () => {
                  renderModal();
                }
              });
            } else {
              setAppLockEnabled(true, uid);
              renderModal();
              if (typeof showToast === 'function') showToast('🛡️ App Lock enabled!', 'success');
            }
          } else {
            // Confirm with PIN before disabling
            if (isPinSet(uid)) {
              renderModal('verifyToDisable', {
                onComplete: () => {
                  setAppLockEnabled(false, uid);
                  renderModal();
                  if (typeof showToast === 'function') showToast('App Lock disabled.', 'info');
                },
                onCancel: () => {
                  renderModal();
                }
              });
            } else {
              setAppLockEnabled(false, uid);
              renderModal();
            }
          }
        });
      }

      // Biometrics Toggle
      const bioToggle = modal.querySelector('#bioLockToggle');
      if (bioToggle) {
        bioToggle.addEventListener('change', async (e) => {
          const checked = e.target.checked;
          if (checked) {
            if (window.LM_Biometrics) {
              const enrolled = await window.LM_Biometrics.register();
              if (enrolled) {
                setBiometricEnabled(true, uid);
                renderModal();
              } else {
                bioToggle.checked = false;
              }
            }
          } else {
            setBiometricEnabled(false, uid);
            renderModal();
            if (typeof showToast === 'function') showToast('Biometric unlock disabled.', 'info');
          }
        });
      }

      // Change / Set PIN button
      modal.querySelector('#changePinBtn')?.addEventListener('click', () => {
        if (isPinSet(uid)) {
          renderModal('changePin', {
            onComplete: () => {
              renderModal();
              if (typeof showToast === 'function') showToast('✅ PIN updated successfully!', 'success');
            },
            onCancel: () => renderModal()
          });
        } else {
          renderModal('setPin', {
            onComplete: () => {
              renderModal();
              if (typeof showToast === 'function') showToast('PIN configured successfully!', 'success');
            },
            onCancel: () => renderModal()
          });
        }
      });

      // Timeout pills
      modal.querySelectorAll('.lm-timeout-pill').forEach(pill => {
        pill.addEventListener('click', () => {
          const ms = parseInt(pill.getAttribute('data-timeout'), 10);
          setLockTimeout(ms, uid);
          currentTimeout = ms;
          renderModal();
          if (typeof showToast === 'function') showToast('Auto-lock delay updated.', 'success');
        });
      });

      // Lock Now test button
      modal.querySelector('#lockNowTestBtn')?.addEventListener('click', () => {
        if (!isPageMode) modal.remove();
        showAppLockScreen();
      });

      // Panic Local Data Wipe
      modal.querySelector('#panicWipeBtn')?.addEventListener('click', async () => {
        const confirmed = confirm('⚠️ DANGER: Are you sure you want to completely wipe all local data and sign out from this device?\n\nThis cannot be undone.');
        if (!confirmed) return;
        const doubleConfirmed = prompt('Type WIPE to confirm immediate data purge:');
        if (doubleConfirmed !== 'WIPE') {
          if (typeof showToast === 'function') showToast('Data wipe cancelled.', 'info');
          return;
        }

        modal.remove();
        if (typeof showToast === 'function') showToast('Purging local data...', 'warning');

        try {
          if (window.indexedDB && window.indexedDB.databases) {
            const dbs = await window.indexedDB.databases();
            dbs.forEach(db => { if (db.name) window.indexedDB.deleteDatabase(db.name); });
          }
        } catch (e) {}

        try { localStorage.clear(); } catch (e) {}
        try { sessionStorage.clear(); } catch (e) {}

        if (typeof _supabase !== 'undefined' && _supabase?.auth) {
          try { await _supabase.auth.signOut(); } catch (e) {}
        }

        window.location.replace(window.location.pathname + '?action=logout');
      });
    }

    function renderPinFlow(mode, flowData) {
      let step = (mode === 'changePin' ? 'verifyCurrent' : (mode === 'verifyToDisable' ? 'verifyToDisable' : 'enterNew'));
      let firstPin = '';
      let entered = '';

      function getStepInfo() {
        if (mode === 'verifyToDisable' || step === 'verifyToDisable') {
          return { title: 'Turn Off App Lock', sub: 'Enter your 4-digit PIN to disable App Lock' };
        }
        if (step === 'verifyCurrent') {
          return { title: 'Verify Current PIN', sub: 'Enter your current PIN to continue' };
        }
        if (step === 'confirmNew') {
          return { title: 'Confirm PIN', sub: 'Re-enter your 4-digit PIN to confirm' };
        }
        return { title: mode === 'changePin' ? 'Create New PIN' : 'Create 4-Digit PIN', sub: 'Enter a 4-digit PIN for App Lock' };
      }

      function updateUI(errorText) {
        const info = getStepInfo();
        const titleEl = modal.querySelector('#pinFlowTitle');
        const subEl = modal.querySelector('#pinFlowSub');
        const errEl = modal.querySelector('#pinFlowError');
        const dotsWrap = modal.querySelector('#pinFlowDots');

        if (titleEl) titleEl.textContent = info.title;
        if (subEl) subEl.textContent = info.sub;

        if (errEl) {
          if (errorText) {
            errEl.textContent = errorText;
            errEl.style.display = 'block';
          } else {
            errEl.textContent = '';
            errEl.style.display = 'none';
          }
        }

        if (dotsWrap) {
          if (errorText) {
            dotsWrap.classList.add('shake');
            setTimeout(() => dotsWrap.classList.remove('shake'), 500);
          }
          const dots = dotsWrap.querySelectorAll('.lm-lock-dot');
          dots.forEach((dot, i) => {
            dot.classList.toggle('filled', i < entered.length);
          });
        }
      }

      function setupDOM() {
        const info = getStepInfo();
        modal.innerHTML = `
          <div class="${isPageMode ? 'lm-tool-page-wrap' : 'modal'}" style="${isPageMode ? 'max-width:380px;margin:12px auto;' : 'max-width:340px;width:90%;background:var(--bg2);border:1px solid var(--border);border-radius:20px;padding:24px;'}text-align:center;padding:24px;">
            <div style="font-size:32px;margin-bottom:8px;">🔐</div>
            <div id="pinFlowTitle" style="font-size:16px;font-weight:700;color:var(--text);margin-bottom:4px;">${info.title}</div>
            <div id="pinFlowSub" style="font-size:12px;color:var(--text-3);margin-bottom:16px;">${info.sub}</div>

            <div id="pinFlowError" style="display:none;font-size:12px;color:var(--rose);margin-bottom:12px;background:rgba(251,113,133,0.1);padding:6px 10px;border-radius:8px;"></div>

            <!-- 4 Dots -->
            <div id="pinFlowDots" class="lm-lock-dots" style="margin:16px auto 20px;">
              ${[0, 1, 2, 3].map(() => `<div class="lm-lock-dot"></div>`).join('')}
            </div>

            <!-- Mini Numpad -->
            <div class="lm-lock-numpad" style="max-width:240px;margin:0 auto 16px;">
              ${[1, 2, 3, 4, 5, 6, 7, 8, 9, '', 0, '⌫'].map(k => `
                <button type="button" class="lm-numpad-btn" data-key="${k}" style="${k === '' ? 'opacity:0;pointer-events:none;' : ''}">
                  ${k}
                </button>
              `).join('')}
            </div>

            <div style="display:flex;gap:8px;justify-content:center;">
              <button type="button" id="pinFlowCancelBtn" class="btn btn-secondary btn-sm" style="padding:8px 18px;">Cancel</button>
            </div>
          </div>
        `;

        modal.querySelectorAll('.lm-numpad-btn').forEach(btn => {
          btn.addEventListener('click', (e) => {
            e.preventDefault();
            const k = btn.getAttribute('data-key');
            if (k === '⌫') {
              if (entered.length > 0) {
                entered = entered.slice(0, -1);
                updateUI();
              }
            } else if (k !== '' && k !== null && entered.length < 4) {
              entered += k;
              updateUI();
              if (entered.length === 4) {
                setTimeout(() => processPinStep(entered), 50);
              }
            }
          });
        });

        modal.querySelector('#pinFlowCancelBtn')?.addEventListener('click', () => {
          if (flowData?.onCancel) flowData.onCancel();
          else renderModal();
        });
      }

      async function processPinStep(pinVal) {
        if (mode === 'verifyToDisable' || step === 'verifyToDisable') {
          if (await verifyPinAsync(pinVal, uid)) {
            if (flowData?.onComplete) {
              flowData.onComplete();
            } else {
              setAppLockEnabled(false, uid);
              renderModal();
              if (typeof showToast === 'function') showToast('App Lock disabled.', 'info');
            }
          } else {
            try { navigator.vibrate?.([50, 50, 50]); } catch (e) {}
            entered = '';
            updateUI('Incorrect PIN. Try again.');
          }
          return;
        }

        if (step === 'verifyCurrent') {
          if (await verifyPinAsync(pinVal, uid)) {
            step = 'enterNew';
            entered = '';
            updateUI();
          } else {
            try { navigator.vibrate?.([50, 50, 50]); } catch (e) {}
            entered = '';
            updateUI('Incorrect PIN. Try again.');
          }
        } else if (step === 'enterNew') {
          firstPin = pinVal;
          step = 'confirmNew';
          entered = '';
          updateUI();
        } else if (step === 'confirmNew') {
          if (pinVal === firstPin) {
            await setPinAsync(pinVal, uid);
            if (flowData?.onComplete) flowData.onComplete();
            else {
              renderModal();
              if (typeof showToast === 'function') showToast('✅ PIN updated successfully!', 'success');
            }
          } else {
            try { navigator.vibrate?.([50, 50, 50]); } catch (e) {}
            step = 'enterNew';
            firstPin = '';
            entered = '';
            updateUI('PINs did not match. Please try again.');
          }
        }
      }

      setupDOM();
    }

    if (initialView === 'verifyToDisable') {
      renderModal('verifyToDisable', {
        onComplete: () => {
          setAppLockEnabled(false, uid);
          modal.remove();
          if (typeof showToast === 'function') showToast('Vault Lock disabled.', 'info');
        },
        onCancel: () => {
          modal.remove();
        }
      });
    } else if (initialView === 'setPin') {
      renderModal('setPin', {
        onComplete: () => {
          setAppLockEnabled(true, uid);
          modal.remove();
          if (typeof showToast === 'function') showToast('🛡️ Vault Lock configured and enabled!', 'success');
        },
        onCancel: () => {
          modal.remove();
        }
      });
    } else if (initialView === 'changePin') {
      renderModal('changePin', {
        onComplete: () => {
          modal.remove();
          if (typeof showToast === 'function') showToast('✅ PIN updated successfully!', 'success');
        },
        onCancel: () => {
          modal.remove();
        }
      });
    } else {
      renderModal();
    }
    if (!isPageMode) {
      document.body.appendChild(modal);
    }
  }

  /* ══════════════════════════════════════════════════════
     SESSION INACTIVITY TIMEOUT (Disabled on Mobile / APK; opt-in on Desktop)
  ══════════════════════════════════════════════════════ */
  const INACTIVITY_MS_DEFAULT = null; // Never auto-logout unexpectedly unless explicitly configured
  let _inactivityTimer = null;

  function getInactivityMs() {
    // Persistent session guarantee on Mobile & Android APK: never auto-logout
    if (_isMobileOrApk()) return null;
    if (window._LM_InactivityOverride === null) return null;
    if (window._LM_InactivityOverride > 0) return window._LM_InactivityOverride;
    const mins = window.state?.settings?.sessionTimeoutMins;
    if (mins === 0 || mins === null || mins === undefined) return INACTIVITY_MS_DEFAULT;
    return (mins > 0 ? mins * 60 * 1000 : INACTIVITY_MS_DEFAULT);
  }

  function resetInactivityTimer() {
    if (!isLoggedIn()) return;
    clearTimeout(_inactivityTimer);
    const ms = getInactivityMs();
    if (!ms) return; // timeout disabled
    _inactivityTimer = setTimeout(() => {
      if (isLoggedIn() && !_isMobileOrApk()) {
        if (window.LM_Dialog?.confirm) {
          window.LM_Dialog.confirm('Your desktop session timed out due to inactivity. Lock app instead or sign out?', {
            title: 'Session Idle',
            confirmText: 'Stay Signed In',
            cancelText: 'Sign Out'
          }).then((stay) => {
            if (stay) resetInactivityTimer();
            else logout();
          });
        } else {
          logout();
        }
      }
    }, ms);
  }

  function startInactivityWatcher() {
    ['mousemove', 'keydown', 'click', 'touchstart', 'scroll'].forEach(evt =>
      document.addEventListener(evt, resetInactivityTimer, { passive: true })
    );
    resetInactivityTimer();
  }

  function stopInactivityWatcher() {
    clearTimeout(_inactivityTimer);
    _inactivityTimer = null;
  }

  /* ══════════════════════════════════════════════════════
     BOOTSTRAP
  /* ══════════════════════════════════════════════════════
     BOOTSTRAP (Optimistic Instant Auth & Background Validation)
  ══════════════════════════════════════════════════════ */
  async function init() {
    /* ── Check Commit Deployment ID (Preserve user session) ── */
    const currentDeploy = window.LM_DEPLOY_ID || null;
    if (currentDeploy) {
      localStorage.setItem('lm_active_deploy_commit', currentDeploy);
    }

    const cachedSession = getSession();

    /* Rescue users previously trapped on the legacy fake Google demo session */
    if (cachedSession && (cachedSession.userId === 'u_google_demo' || cachedSession.username === 'google_user@ledgermate.app')) {
      clearSession();
      _purgeSupabaseStorage();
      showLoginScreen();
      return;
    }

    // ── Optimistic Path: Local session exists → Unhide & Hydrate Instantly (< 5ms) ──
    if (cachedSession && cachedSession.userId) {
      hideLoginScreen();
      updateUIForUser(cachedSession);
      startInactivityWatcher();
      _syncNativeScreenSecurity();

      // App Lock is strictly optional: only trigger if enabled in profile security,
      // and skip on fresh logins (within 60s of loginAt) so standard password sign-in is seamless.
      const isFreshLogin = cachedSession.loginAt && (Date.now() - cachedSession.loginAt < 60000);
      if (isAppLockEnabled(cachedSession.userId) && !isFreshLogin) {
        showAppLockScreen(async () => {
          if (typeof window.LM_StartApp === 'function') {
            await window.LM_StartApp();
          }
        });
      } else {
        if (typeof window.LM_StartApp === 'function') {
          await window.LM_StartApp();
        }
      }

      // Background Validation: Verify Supabase session via shared mutexed refresh
      if (typeof _supabase !== 'undefined' && _supabase?.auth) {
        setTimeout(async () => {
          try {
            const authCheck = await ensureValidCloudSession(false);
            const sbSession = authCheck && authCheck.valid ? authCheck.session : null;

            if (sbSession) {
              const sbBg = _getSupabase();
              const profRes = await _withTimeout(
                sbBg
                  .from('user_profiles')
                  .select('role, active, display_name, allowed_modules')
                  .eq('id', sbSession.user.id)
                  .single(),
                4500
              );
              if (profRes && !profRes.__timedOut) {
                const profile = profRes.data;
                const profErr = profRes.error;
                if (profErr && profErr.code !== 'PGRST116' && !profile) {
                  console.warn('[Auth] Background profile validation transient error (keeping session):', profErr.message || profErr);
                } else if (profile && profile.active === false) {
                  try { await _withTimeout(sbBg.auth.signOut({ scope: 'local' }), 1500); } catch (e) {}
                  clearSession();
                  _purgeSupabaseStorage();
                  window.location.replace(_resolveAppPageUrl('login.html?action=logout&msg=pending'));
                  return;
                } else if (profile && profile.active) {
                  const meta = sbSession.user.user_metadata || {};
                  const resolvedAvatar = _resolveCloudAvatarUrl(meta, profile, cachedSession.avatarUrl);
                  const refreshedUser = {
                    id                : sbSession.user.id,
                    username          : sbSession.user.email,
                    displayName       : profile.display_name || meta.display_name || meta.full_name || meta.name || sbSession.user.email.split('@')[0],
                    role              : profile.role || 'user',
                    email             : sbSession.user.email,
                    active            : profile.active,
                    allowedModules    : profile.allowed_modules || [],
                    phone             : meta.phone !== undefined ? meta.phone : undefined,
                    bio               : meta.bio !== undefined ? meta.bio : undefined,
                    avatarColor       : meta.avatar_color || undefined,
                    avatarUrl         : resolvedAvatar,
                    preferredCurrency : meta.preferred_currency || undefined,
                    fyStartMonth      : meta.fy_start_month || undefined
                  };
                  const newSess = setSession(refreshedUser);
                  updateUIForUser(newSess);
                }
              }
            } else if (authCheck && authCheck.reason === 'auth-required') {
              _setCloudSessionValid(false, { reason: 'auth-required' });
              console.warn('[Auth] Supabase cloud session missing or expired — local vault intact, re-auth needed for Cloud Sync.');
            }
          } catch (err) {
            console.warn('[Auth] Background session revalidation skipped (offline / transient error):', err.message);
          }
        }, 500);
      } else {
        _setCloudSessionValid(false, { reason: 'no-supabase' });
      }
    } else {
      // ── Cold Path: No local session → Check Supabase (bounded timeout so boot never hangs) ──
      let sbSession = null;
      const sbCold = _getSupabase();
      if (sbCold && sbCold.auth) {
        try {
          const sesRes = await _withTimeout(sbCold.auth.getSession(), 3500);
          if (sesRes && !sesRes.__timedOut) {
            const { data } = sesRes;
            sbSession = data && data.session ? data.session : null;
          }
        } catch (e) {
          console.warn('[Auth] Supabase session check failed:', e.message);
        }
      }

      if (sbSession) {
        const sbUser = sbSession.user;
        let profile = null;
        let profTimedOutOrErr = false;
        try {
          const profRes = await _withTimeout(
            sbCold
              .from('user_profiles')
              .select('role, active, display_name, allowed_modules')
              .eq('id', sbUser.id)
              .single(),
            4000
          );
          if (profRes && profRes.__timedOut) {
            profTimedOutOrErr = true;
          } else if (profRes) {
            if (profRes.error && profRes.error.code !== 'PGRST116' && !profRes.data) profTimedOutOrErr = true;
            profile = profRes.data;
          }
        } catch {
          profTimedOutOrErr = true;
        }

        if (profile && profile.active === false) {
          if (sbCold && sbCold.auth) {
            try { await _withTimeout(sbCold.auth.signOut({ scope: 'local' }), 1500); } catch (e) {}
          }
          clearSession();
          window.location.replace(_resolveAppPageUrl('login.html?action=logout&msg=pending'));
          _bindLoginForm();
        } else if (!profile && !profTimedOutOrErr) {
          if (sbCold && sbCold.auth) {
            try { await _withTimeout(sbCold.auth.signOut({ scope: 'local' }), 1500); } catch (e) {}
          }
          clearSession();
          window.location.replace(_resolveAppPageUrl('login.html?action=logout&msg=noprofile'));
          _bindLoginForm();
        } else {
          const meta = sbUser.user_metadata || {};
          const fallbackName = meta.display_name || meta.full_name || meta.name || (sbUser.email ? sbUser.email.split('@')[0] : 'User');
          const user = {
            id                : sbUser.id,
            username          : sbUser.email,
            displayName       : (profile && profile.display_name) || fallbackName,
            role              : (profile && profile.role) || 'user',
            email             : sbUser.email,
            active            : profile ? profile.active : true,
            allowedModules    : (profile && profile.allowed_modules) || [],
            phone             : meta.phone || '',
            bio               : meta.bio || '',
            avatarColor       : meta.avatar_color || 'indigo',
            avatarUrl         : _resolveCloudAvatarUrl(meta, profile, ''),
            preferredCurrency : meta.preferred_currency || '',
            fyStartMonth      : meta.fy_start_month || null
          };
          const session = setSession(user);
          _setCloudSessionValid(true, { userId: user.id });
          hideLoginScreen();
          updateUIForUser(session);
          startInactivityWatcher();
          _syncNativeScreenSecurity();

          const isFreshLogin = session.loginAt && (Date.now() - session.loginAt < 60000);
          if (isAppLockEnabled(user.id) && !isFreshLogin) {
            showAppLockScreen(async () => {
              if (typeof window.LM_StartApp === 'function') {
                await window.LM_StartApp();
              }
            });
          } else {
            if (typeof window.LM_StartApp === 'function') {
              await window.LM_StartApp();
            }
          }
        }
      } else {
        clearSession();
        showLoginScreen();
        _bindLoginForm();
      }
    }

    /* ── Cross-tab sign-out & token sync (never auto-logout local session on transient token drop) ── */
    if (typeof _supabase !== 'undefined' && _supabase?.auth) {
      _supabase.auth.onAuthStateChange(function (event, sess) {
        if ((event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') && sess && sess.user) {
          _setCloudSessionValid(true, { userId: sess.user.id });
          try { window.AndroidBridge?.flushCookies?.(); } catch (e) {}
        }
        if (event === 'SIGNED_OUT') {
          _setCloudSessionValid(false, { reason: 'auth-required' });
          // Only perform full wipe/redirect if the user explicitly initiated Sign Out
          if (_isLoggingOut && isLoggedIn()) logout();
        }
      });
    }

    /* ── Silent Cloud Token Recovery on Mobile Resume / Reconnect ── */
    if (!window._lmCloudResumeRecoveryBound) {
      window._lmCloudResumeRecoveryBound = true;
      const _attemptSilentCloudRecovery = () => {
        if (_isLoggingOut || !isLoggedIn() || _cloudSessionValid !== false) return;
        if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
        ensureValidCloudSession(false).catch(() => {});
      };
      window.addEventListener('online', _attemptSilentCloudRecovery);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') _attemptSilentCloudRecovery();
      });
    }
  }

  /* ══════════════════════════════════════════════════════
     SELF-SERVICE PROFILE & ACCOUNT SECURITY APIS
  ══════════════════════════════════════════════════════ */
  async function getProfileDetails() {
    const sess = getSession() || {};
    const uid = sess.userId || getCurrentUserId();
    const localUser = window.LM_UserStore?.getUser?.(uid) || null;
    const sb = _getSupabase();
    let sbUser = null;
    let dbProf = null;

    if (sb && sb.auth) {
      try {
        const res = await _withTimeout(sb.auth.getUser(), 3500);
        if (res && !res.__timedOut && res.data && res.data.user) {
          sbUser = res.data.user;
        }
      } catch (e) {}

      if (sbUser && sbUser.id) {
        try {
          const baseRes = await _withTimeout(
            sb.from('user_profiles').select('*').eq('id', sbUser.id).single(),
            3500
          );
          if (baseRes && !baseRes.__timedOut && baseRes.data) {
            dbProf = baseRes.data;
          }
        } catch (e) {}
      }
    }

    const meta = (sbUser && sbUser.user_metadata) || {};
    const providers = Array.isArray(sbUser?.app_metadata?.providers)
      ? sbUser.app_metadata.providers
      : (Array.isArray(sbUser?.identities) ? sbUser.identities.map(i => i.provider).filter(Boolean) : []);
    const hasEmailProvider = providers.includes('email') || (!!localUser && !sbUser);
    const hasGoogleProvider = providers.includes('google');

    const details = {
      userId            : sbUser?.id || uid,
      email             : sbUser?.email || sess.username || localUser?.email || '',
      displayName       : dbProf?.display_name || meta.display_name || meta.full_name || meta.name || sess.displayName || localUser?.displayName || 'User',
      role              : dbProf?.role || sess.role || localUser?.role || 'user',
      phone             : dbProf?.phone ?? meta.phone ?? sess.phone ?? '',
      bio               : dbProf?.bio ?? meta.bio ?? sess.bio ?? '',
      avatarColor       : dbProf?.avatar_color || meta.avatar_color || sess.avatarColor || 'indigo',
      avatarUrl         : _resolveCloudAvatarUrl(meta, dbProf, sess.avatarUrl),
      preferredCurrency : dbProf?.preferred_currency || meta.preferred_currency || sess.preferredCurrency || window.state?.settings?.currency || 'INR',
      fyStartMonth      : Number(dbProf?.fy_start_month || meta.fy_start_month || sess.fyStartMonth || window.state?.settings?.fyStartMonth || 4),
      providers,
      hasEmailProvider,
      hasGoogleProvider,
      emailConfirmedAt  : sbUser?.email_confirmed_at || null,
      createdAt         : sbUser?.created_at || dbProf?.created_at || localUser?.createdAt || null,
      lastSignInAt      : sbUser?.last_sign_in_at || (sess.loginAt ? new Date(sess.loginAt).toISOString() : null),
      cloudConnected    : !!(sbUser && sbUser.id)
    };

    if (sess.userId) {
      setSession(Object.assign({}, sess, {
        id: sess.userId,
        displayName: details.displayName,
        phone: details.phone,
        bio: details.bio,
        avatarColor: details.avatarColor,
        avatarUrl: details.avatarUrl,
        preferredCurrency: details.preferredCurrency,
        fyStartMonth: details.fyStartMonth
      }));
    }

    return details;
  }

  async function updateProfile(patch) {
    const data = patch && typeof patch === 'object' ? patch : {};
    const displayName = String(data.displayName || '').trim().slice(0, 80);
    if (!displayName) {
      throw new Error('Display name cannot be empty.');
    }
    const phone = String(data.phone || '').trim().slice(0, 24);
    const bio = String(data.bio || '').trim().slice(0, 240);
    const avatarColor = PROFILE_AVATAR_GRADIENTS[data.avatarColor] ? data.avatarColor : 'indigo';
    const rawAvatarUrl = data.avatarUrl !== undefined ? String(data.avatarUrl || '') : undefined;
    const avatarUrl = rawAvatarUrl !== undefined ? _sanitizeAvatarUrl(rawAvatarUrl) : undefined;
    if (rawAvatarUrl && rawAvatarUrl.trim() && !avatarUrl) {
      throw new Error('Avatar image must be a valid HTTPS link or compressed image under 180 KB.');
    }

    const preferredCurrency = data.preferredCurrency ? String(data.preferredCurrency).trim().slice(0, 8) : undefined;
    const fyStartMonth = data.fyStartMonth !== undefined ? Number(data.fyStartMonth) : undefined;
    if (fyStartMonth !== undefined && (!Number.isInteger(fyStartMonth) || fyStartMonth < 1 || fyStartMonth > 12)) {
      throw new Error('Financial year start month must be between 1 and 12.');
    }

    const sess = getSession() || {};
    const uid = sess.userId || getCurrentUserId();
    const nextAvatarUrl = avatarUrl !== undefined ? avatarUrl : _sanitizeAvatarUrl(sess.avatarUrl || '');
    const sb = _getSupabase();
    let cloudSaved = false;

    if (sb && sb.auth) {
      const authMeta = {
        full_name: displayName,
        display_name: displayName,
        phone,
        bio,
        avatar_color: avatarColor,
        avatar_url: nextAvatarUrl,
        avatar_cleared: nextAvatarUrl === ''
      };
      if (preferredCurrency) authMeta.preferred_currency = preferredCurrency;
      if (fyStartMonth) authMeta.fy_start_month = fyStartMonth;

      const sbSessRes = await ensureValidCloudSession(false).catch(() => ({ valid: false }));
      if (sbSessRes && sbSessRes.valid && sbSessRes.userId) {
        const upAuth = await _withTimeout(sb.auth.updateUser({ data: authMeta }), 6000);
        if (upAuth && upAuth.__timedOut) {
          throw new Error('Request timed out while saving profile to cloud.');
        }
        if (upAuth && upAuth.error) {
          throw new Error(upAuth.error.message || 'Failed to update cloud profile.');
        }

        const profPayload = {
          display_name: displayName,
          phone,
          bio,
          avatar_color: avatarColor,
          avatar_url: nextAvatarUrl,
          updated_at: new Date().toISOString()
        };
        if (preferredCurrency) profPayload.preferred_currency = preferredCurrency;
        if (fyStartMonth) profPayload.fy_start_month = fyStartMonth;

        try {
          const profUp = await _withTimeout(
            sb.from('user_profiles').update(profPayload).eq('id', sbSessRes.userId),
            5000
          );
          // Graceful fallback when SQL migration columns haven't been run in Supabase yet
          if (profUp && profUp.error && /column|schema cache/i.test(profUp.error.message || '')) {
            await _withTimeout(
              sb.from('user_profiles').update({
                display_name: displayName,
                updated_at: new Date().toISOString()
              }).eq('id', sbSessRes.userId),
              4000
            );
          }
          cloudSaved = true;
        } catch (e) {}
      }
    }

    if (window.LM_UserStore?.getUser?.(uid)) {
      window.LM_UserStore.updateUser(uid, {
        displayName,
        phone,
        bio,
        avatarColor,
        avatarUrl: nextAvatarUrl
      });
    }

    // Sync regional preferences cleanly if ledger state is loaded
    if ((preferredCurrency || fyStartMonth) && window.state && window.state.settings) {
      if (preferredCurrency) window.state.settings.currency = preferredCurrency;
      if (fyStartMonth) window.state.settings.fyStartMonth = fyStartMonth;
      try {
        if (typeof window.put === 'function') {
          await window.put('settings', Object.assign({ id: 'main' }, window.state.settings));
        }
      } catch (e) {}
    }

    const updatedSession = setSession(Object.assign({}, sess, {
      id: uid,
      displayName,
      phone,
      bio,
      avatarColor,
      avatarUrl: nextAvatarUrl,
      preferredCurrency: preferredCurrency || sess.preferredCurrency,
      fyStartMonth: fyStartMonth || sess.fyStartMonth
    }));

    updateUIForUser(updatedSession);
    window.LM_UserStore?.logActivity?.(uid, 'profile_updated', `Updated profile (${displayName})`);
    try { window.LM_Bus?.emit?.('lm:auth:profile-updated', updatedSession); } catch (e) {}

    return Object.assign({ ok: true, cloudSaved }, updatedSession);
  }

  function _validatePasswordStrength(password) {
    const pw = String(password || '');
    if (pw.length < 8) {
      return { valid: false, score: 1, label: 'Too Short', message: 'Password must be at least 8 characters long.' };
    }
    let score = 1;
    if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
    if (/\d/.test(pw)) score++;
    if (/[^A-Za-z0-9]/.test(pw)) score++;
    if (pw.length >= 12) score++;
    if (!/[A-Za-z]/.test(pw) || (!/\d/.test(pw) && !/[^A-Za-z0-9]/.test(pw))) {
      return {
        valid: false,
        score,
        label: 'Weak',
        message: 'Include at least 1 letter and 1 number or symbol.'
      };
    }
    const label = score >= 4 ? 'Strong' : (score >= 3 ? 'Good' : 'Fair');
    return { valid: true, score, label, message: '' };
  }

  async function changePassword({ currentPassword, newPassword }) {
    const check = _validatePasswordStrength(newPassword);
    if (!check.valid) throw new Error(check.message);

    const details = await getProfileDetails();
    const uid = details.userId;
    const sb = _getSupabase();

    if (sb && sb.auth && details.cloudConnected) {
      if (details.hasEmailProvider) {
        if (!currentPassword) {
          throw new Error('Please enter your current password to verify your identity.');
        }
        const verifyRes = await _withTimeout(
          sb.auth.signInWithPassword({ email: details.email, password: currentPassword }),
          6000
        );
        if (verifyRes && verifyRes.__timedOut) {
          throw new Error('Verification timed out. Check your connection and try again.');
        }
        if (verifyRes && verifyRes.error) {
          throw new Error('Current password is incorrect.');
        }
      }
      if (currentPassword && currentPassword === newPassword) {
        throw new Error('New password must be different from your current password.');
      }

      const upRes = await _withTimeout(sb.auth.updateUser({ password: newPassword }), 6000);
      if (upRes && upRes.__timedOut) {
        throw new Error('Password update timed out. Please retry.');
      }
      if (upRes && upRes.error) {
        throw new Error(upRes.error.message || 'Could not update password.');
      }
    } else {
      const localUser = window.LM_UserStore?.getUser?.(uid);
      if (!localUser) {
        throw new Error('Cloud session required to change password. Please connect online or re-sign in.');
      }
      if (localUser.passwordHash && localUser.passwordSalt) {
        if (!currentPassword) throw new Error('Please enter your current password.');
        const ok = await verifyPassword(currentPassword, localUser.passwordHash, localUser.passwordSalt);
        if (!ok) throw new Error('Current password is incorrect.');
      }
    }

    // Keep local offline user store hash in sync when present
    if (window.LM_UserStore?.getUser?.(uid)) {
      await window.LM_UserStore.resetPassword(uid, newPassword);
    }

    window.LM_UserStore?.logActivity?.(uid, 'password_changed', 'Account password updated');
    try { window.LM_Bus?.emit?.('lm:auth:password-changed', { userId: uid }); } catch (e) {}
    return { ok: true };
  }

  async function requestEmailChange(newEmail) {
    const email = String(newEmail || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error('Please enter a valid email address.');
    }
    const sb = _getSupabase();
    const sessCheck = await ensureValidCloudSession(false).catch(() => ({ valid: false }));
    if (!sb || !sessCheck || !sessCheck.valid) {
      throw new Error('An active cloud login is required to change your email address.');
    }

    const res = await _withTimeout(sb.auth.updateUser({ email }), 6000);
    if (res && res.__timedOut) {
      throw new Error('Email change request timed out.');
    }
    if (res && res.error) {
      throw new Error(res.error.message || 'Could not initiate email change.');
    }

    window.LM_UserStore?.logActivity?.(sessCheck.userId, 'email_change_requested', `Confirmation sent to ${email}`);
    return {
      ok: true,
      message: `Verification links sent. Confirm via email to complete switching to ${email}.`
    };
  }

  async function signOutOtherDevices() {
    const sb = _getSupabase();
    const uid = getCurrentUserId();
    if (!sb || !sb.auth) {
      throw new Error('Cloud session is not connected on this device.');
    }
    const res = await _withTimeout(sb.auth.signOut({ scope: 'others' }), 5000);
    if (res && res.__timedOut) {
      throw new Error('Request timed out while revoking other sessions.');
    }
    if (res && res.error) {
      throw new Error(res.error.message || 'Failed to sign out other devices.');
    }
    window.LM_UserStore?.logActivity?.(uid, 'signout_other_devices', 'Signed out all other active sessions');
    return { ok: true };
  }

  function getSecurityActivity(limit) {
    const uid = getCurrentUserId();
    const logs = (window.LM_UserStore?.getActivityLogs?.(uid) || []).slice(0, limit || 25);
    return {
      logs,
      device: {
        isApk: _isMobileOrApk(),
        platform: (typeof navigator !== 'undefined' && (navigator.platform || navigator.userAgent)) || 'Unknown',
        online: typeof navigator === 'undefined' ? true : navigator.onLine !== false
      }
    };
  }

  async function deleteMyAccount({ confirmPhrase, currentPassword }) {
    if (String(confirmPhrase || '').trim().toUpperCase() !== 'DELETE') {
      throw new Error('Please type DELETE to confirm permanent account deletion.');
    }
    const details = await getProfileDetails();
    const uid = details.userId;
    const sb = _getSupabase();

    if (sb && sb.auth && details.cloudConnected) {
      if (details.hasEmailProvider) {
        if (!currentPassword) {
          throw new Error('Please enter your current password to authorize account deletion.');
        }
        const ver = await _withTimeout(
          sb.auth.signInWithPassword({ email: details.email, password: currentPassword }),
          6000
        );
        if (!ver || ver.__timedOut || ver.error) {
          throw new Error('Password verification failed. Account was not deleted.');
        }
      }

      const rpcRes = await _withTimeout(sb.rpc('delete_own_account'), 8000);
      if (rpcRes && rpcRes.__timedOut) {
        throw new Error('Account deletion timed out.');
      }
      if (rpcRes && rpcRes.error) {
        if (/does not exist|function|not found/i.test(rpcRes.error.message || '')) {
          throw new Error('Database delete_own_account() RPC is not installed yet. Run supabase/migrations/20261217_user_profile_self_service.sql in Supabase SQL Editor first.');
        }
        throw new Error(rpcRes.error.message || 'Failed to delete cloud account.');
      }
    }

    // Wipe local IndexedDB databases & scoped user keys cleanly
    try {
      if (window.indexedDB && typeof window.indexedDB.databases === 'function') {
        const dbs = await window.indexedDB.databases();
        dbs.forEach(db => { if (db && db.name) window.indexedDB.deleteDatabase(db.name); });
      } else {
        window.indexedDB?.deleteDatabase?.('ledgermate_db');
        window.indexedDB?.deleteDatabase?.('ledgermate_db_' + uid);
        window.indexedDB?.deleteDatabase?.('LedgerMateDB');
      }
    } catch (e) {}

    try {
      const prefix = `lm_u_${uid}_`;
      Object.keys(localStorage).forEach(k => {
        if (k.startsWith(prefix)) localStorage.removeItem(k);
      });
      if (window.LM_UserStore?.getUser?.(uid) && window.LM_UserStore?.saveUsers) {
        const remaining = (window.LM_UserStore.getUsers() || []).filter(u => u.id !== uid);
        window.LM_UserStore.saveUsers(remaining);
      }
    } catch (e) {}

    clearSession();
    _purgeSupabaseStorage();
    window.location.replace(_resolveAppPageUrl('login.html?action=logout&msg=deleted'));
    return { ok: true };
  }

  /* ══════════════════════════════════════════════════════
     PUBLIC API
  ══════════════════════════════════════════════════════ */
  window.LM_Auth = {
    init,
    login,
    logout,
    isLoggedIn,
    isMobileOrApk: _isMobileOrApk,
    isCloudSessionValid,
    ensureValidCloudSession,
    purgeSupabaseStorage: _purgeSupabaseStorage,
    getCurrentUser,
    getCurrentUserId,
    isAdmin,
    showLoginScreen,
    hideLoginScreen,
    updateUIForUser,
    PROFILE_AVATAR_GRADIENTS,
    getAvatarGradient,
    getProfileDetails,
    updateProfile,
    validatePasswordStrength: _validatePasswordStrength,
    changePassword,
    requestEmailChange,
    signOutOtherDevices,
    getSecurityActivity,
    deleteMyAccount,
    hashPassword,
    verifyPassword,
    userKey,
    bindLoginForm: _bindLoginForm,
    resetInactivityTimer,
    startInactivityWatcher,
    stopInactivityWatcher,
    // App Lock & PIN / Biometrics
    isPinSet,
    setPin,
    setPinAsync,
    removePin,
    verifyPin,
    verifyPinAsync,
    getPinLockoutRemainingMs,
    isAppLockEnabled,
    setAppLockEnabled,
    isBiometricEnabled,
    setBiometricEnabled,
    getLockTimeout,
    setLockTimeout,
    showAppLockScreen,
    showPinScreen: showAppLockScreen,
    openAppLockSettingsModal,
    openPinSetupModal: openAppLockSettingsModal
  };

  // Global shortcuts
  window.openAppLockSettingsModal = openAppLockSettingsModal;
  window.openPinSetupModal = openAppLockSettingsModal;

})();
