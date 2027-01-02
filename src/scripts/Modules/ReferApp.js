/**
 * LedgerMate – ReferApp.js
 * ──────────────────────────────────────────────────────────────────────────────
 * Full-page Native Android M3 "Refer & Share App" Module:
 *  - Per-user referral code synced with Supabase `user_profiles.referral_code`
 *  - Shortened APK download link generator (TinyURL/is.gd via native APK/fetch + /r/?c=CODE branded short route)
 *  - One-tap WhatsApp share, Android native Sharesheet (ACTION_SEND), Web Share API, and Clipboard copy
 *  - Live Referred Users ledger (`app_referrals` / `get_my_referrals` RPC)
 *  - Optional 1-time referral prompt for brand-new users on first login
 *
 * Exposes: window.LM_ReferApp
 */
(function () {
  'use strict';

  var PAGES_BASE = (function () {
    try {
      if (typeof location !== 'undefined' && location.protocol === 'https:' && location.hostname.endsWith('.github.io')) {
        return location.origin + '/LedgerMate/';
      }
    } catch (_) {}
    return 'https://jeeventhiranv.github.io/LedgerMate/';
  })();

  var CANONICAL_APK_URL = 'https://github.com/JeeventhiranV/LedgerMate/releases/download/latest/app-release.apk';
  var PENDING_REF_KEY = 'lm_pending_referral_code';

  function _esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function _notify(msg, type) {
    if (typeof window.showToast === 'function') window.showToast(msg, type || 'info');
    else if (window.LMToast && typeof window.LMToast.show === 'function') window.LMToast.show(msg, type || 'info');
  }

  function _getSessionUser() {
    try {
      var raw = localStorage.getItem('lm_session');
      if (raw) return JSON.parse(raw);
    } catch (_) {}
    try {
      var meta = localStorage.getItem('study_user_meta');
      if (meta) return JSON.parse(meta);
    } catch (_) {}
    return null;
  }

  function _getUid() {
    var u = _getSessionUser();
    return (u && u.userId) ? String(u.userId) : 'guest';
  }

  function _getSb() {
    return (typeof window._supabase !== 'undefined' && window._supabase) ? window._supabase : null;
  }

  function _cleanCode(raw) {
    return String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  }

  function _deterministicLocalCode(uid) {
    var src = String(uid || 'guest');
    var h = 2166136261;
    for (var i = 0; i < src.length; i++) {
      h ^= src.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    var hex = (h >>> 0).toString(36).toUpperCase().padStart(6, '0').slice(0, 6);
    return 'LM' + hex;
  }

  function _userCacheKey(suffix) {
    return 'lm_u_' + _getUid() + '_' + suffix;
  }

  function getCachedReferralCode() {
    var uid = _getUid();
    try {
      var c = localStorage.getItem(_userCacheKey('referral_code')) || localStorage.getItem('lm_my_referral_code');
      if (c && c.length >= 4) return _cleanCode(c);
    } catch (_) {}
    return _deterministicLocalCode(uid);
  }

  async function ensureMyReferralCode() {
    var cached = getCachedReferralCode();
    var sb = _getSb();
    var uid = _getUid();
    if (!sb || uid === 'guest') return cached;

    try {
      var r = await sb.rpc('get_or_create_my_referral_code');
      if (r && r.data && r.data.referral_code) {
        var code = _cleanCode(r.data.referral_code);
        try {
          localStorage.setItem(_userCacheKey('referral_code'), code);
          localStorage.setItem('lm_my_referral_code', code);
        } catch (_) {}
        return code;
      }
    } catch (_) {}

    try {
      var p = await sb.from('user_profiles').select('referral_code').eq('id', uid).maybeSingle();
      if (p && p.data && p.data.referral_code) {
        var pc = _cleanCode(p.data.referral_code);
        try {
          localStorage.setItem(_userCacheKey('referral_code'), pc);
          localStorage.setItem('lm_my_referral_code', pc);
        } catch (_) {}
        return pc;
      }
    } catch (_) {}

    return cached;
  }

  function getBrandedInviteUrl(code) {
    var clean = _cleanCode(code || getCachedReferralCode());
    return PAGES_BASE + 'r/?c=' + encodeURIComponent(clean);
  }

  function getTargetApkUrl() {
    try {
      var meta = JSON.parse(localStorage.getItem('lm_latest_release_meta') || 'null');
      if (meta && meta.apkDownloadUrl) return String(meta.apkDownloadUrl);
    } catch (_) {}
    return CANONICAL_APK_URL;
  }

  function getCachedShortApkUrl(targetUrl) {
    try {
      var cache = JSON.parse(localStorage.getItem(_userCacheKey('short_links_v1')) || '{}') || {};
      return cache[targetUrl] || '';
    } catch (_) {
      return '';
    }
  }

  function _saveCachedShortApkUrl(targetUrl, shortUrl) {
    if (!shortUrl || !/^https?:\/\//i.test(shortUrl)) return;
    try {
      var cache = JSON.parse(localStorage.getItem(_userCacheKey('short_links_v1')) || '{}') || {};
      cache[targetUrl] = shortUrl;
      localStorage.setItem(_userCacheKey('short_links_v1'), JSON.stringify(cache));
    } catch (_) {}
  }

  /**
   * Shortens an APK download URL using native Android bridge (no CORS limits) or browser fetch,
   * with resilient fallback to LedgerMate's branded compact URL.
   */
  async function generateShortApkUrl(forceRefresh, targetOverride) {
    var code = getCachedReferralCode();
    var targetUrl = targetOverride || getTargetApkUrl();
    if (!forceRefresh) {
      var existing = getCachedShortApkUrl(targetUrl);
      if (existing) return { shortUrl: existing, isExternalShort: true, targetUrl: targetUrl, inviteUrl: getBrandedInviteUrl(code) };
    }

    // 1. Native Android Bridge (CORS-free Ok/HttpURLConnection in background thread)
    if (typeof window !== 'undefined' && window.AndroidBridge && typeof window.AndroidBridge.shortenUrlAsync === 'function') {
      var bridgeShort = await new Promise(function (resolve) {
        var cbId = 'cb_short_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
        window.LM_NativeBridgeCallbacks = window.LM_NativeBridgeCallbacks || {};
        var tid = setTimeout(function () {
          delete window.LM_NativeBridgeCallbacks[cbId];
          resolve('');
        }, 6000);
        window.LM_NativeBridgeCallbacks[cbId] = function (raw) {
          clearTimeout(tid);
          delete window.LM_NativeBridgeCallbacks[cbId];
          try {
            var parsed = (typeof raw === 'string') ? JSON.parse(raw) : raw;
            if (parsed && parsed.shortUrl && /^https?:\/\//i.test(parsed.shortUrl)) {
              resolve(parsed.shortUrl);
              return;
            }
          } catch (_) {}
          resolve('');
        };
        try {
          window.AndroidBridge.shortenUrlAsync(targetUrl, cbId);
        } catch (_) {
          clearTimeout(tid);
          resolve('');
        }
      });
      if (bridgeShort) {
        _saveCachedShortApkUrl(targetUrl, bridgeShort);
        return { shortUrl: bridgeShort, isExternalShort: true, targetUrl: targetUrl, inviteUrl: getBrandedInviteUrl(code) };
      }
    }

    // 2. Web / PWA fetch attempt (TinyURL / is.gd with short timeout)
    if (typeof fetch === 'function') {
      var endpoints = [
        'https://tinyurl.com/api-create.php?url=' + encodeURIComponent(targetUrl),
        'https://is.gd/create.php?format=simple&url=' + encodeURIComponent(targetUrl)
      ];
      for (var i = 0; i < endpoints.length; i++) {
        try {
          var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
          var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 4000) : null;
          var resp = await fetch(endpoints[i], ctrl ? { signal: ctrl.signal } : undefined);
          if (timer) clearTimeout(timer);
          if (resp && resp.ok) {
            var txt = (await resp.text() || '').trim();
            if (/^https?:\/\/\S+$/i.test(txt) && txt.length < targetUrl.length) {
              _saveCachedShortApkUrl(targetUrl, txt);
              return { shortUrl: txt, isExternalShort: true, targetUrl: targetUrl, inviteUrl: getBrandedInviteUrl(code) };
            }
          }
        } catch (_) {}
      }
    }

    // 3. Offline / CORS fallback: branded ultra-compact GitHub Pages link (works everywhere & preserves code)
    var fallbackUrl = getBrandedInviteUrl(code);
    return { shortUrl: fallbackUrl, isExternalShort: false, targetUrl: targetUrl, inviteUrl: fallbackUrl };
  }

  function buildShareMessage(code, shortApkUrl, inviteUrl) {
    var clean = _cleanCode(code || getCachedReferralCode());
    var apkLink = shortApkUrl || getCachedShortApkUrl(getTargetApkUrl()) || getBrandedInviteUrl(clean);
    var webLink = inviteUrl || getBrandedInviteUrl(clean);
    var lines = [
      'Track expenses, loans, stocks, trips & study prep in one app with LedgerMate!',
      '',
      'Use my Referral Code: ' + clean,
      '',
      'Download Android APK (Short Link):',
      apkLink
    ];
    if (webLink && webLink !== apkLink) {
      lines.push('', 'Or join with Invite Link:', webLink);
    }
    return lines.join('\n');
  }

  async function copyToClipboard(text, successMsg) {
    var val = String(text || '');
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(val);
        _notify(successMsg || 'Copied to clipboard!', 'success');
        return true;
      }
    } catch (_) {}
    try {
      var ta = document.createElement('textarea');
      ta.value = val;
      ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none;';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      _notify(successMsg || 'Copied to clipboard!', 'success');
      return true;
    } catch (_) {}
    _notify('Copy failed — please copy manually.', 'warning');
    return false;
  }

  async function shareViaWhatsApp(shortUrlOverride) {
    var code = await ensureMyReferralCode();
    var shortRes = shortUrlOverride ? { shortUrl: shortUrlOverride, inviteUrl: getBrandedInviteUrl(code) } : await generateShortApkUrl(false);
    var msg = buildShareMessage(code, shortRes.shortUrl, shortRes.inviteUrl);
    var waUrl = 'https://wa.me/?text=' + encodeURIComponent(msg);
    if (window.AndroidBridge && typeof window.AndroidBridge.openExternalUrl === 'function') {
      window.AndroidBridge.openExternalUrl(waUrl);
    } else if (typeof window.open === 'function') {
      window.open(waUrl, '_blank', 'noopener');
    } else {
      window.location.href = waUrl;
    }
  }

  async function shareViaSystemApps(shortUrlOverride) {
    var code = await ensureMyReferralCode();
    var shortRes = shortUrlOverride ? { shortUrl: shortUrlOverride, inviteUrl: getBrandedInviteUrl(code) } : await generateShortApkUrl(false);
    var msg = buildShareMessage(code, shortRes.shortUrl, shortRes.inviteUrl);

    if (window.AndroidBridge && typeof window.AndroidBridge.shareText === 'function') {
      window.AndroidBridge.shareText('Invite to LedgerMate App', msg);
      return;
    }
    if (navigator && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Join LedgerMate App',
          text: msg,
          url: shortRes.shortUrl
        });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    await copyToClipboard(msg, 'Invite message copied — paste in any app!');
  }

  async function fetchMyReferrals() {
    var cacheKey = _userCacheKey('referrals_list_v1');
    var cached = [];
    try {
      var raw = localStorage.getItem(cacheKey);
      if (raw) cached = JSON.parse(raw) || [];
    } catch (_) {}

    var sb = _getSb();
    var uid = _getUid();
    if (!sb || uid === 'guest') return cached;

    try {
      var res = await sb.rpc('get_my_referrals');
      if (res && !res.error && Array.isArray(res.data)) {
        try { localStorage.setItem(cacheKey, JSON.stringify(res.data)); } catch (_) {}
        return res.data;
      }
    } catch (_) {}

    try {
      var direct = await sb
        .from('app_referrals')
        .select('id,referred_name,referred_email,referral_code,channel,status,created_at')
        .eq('referrer_user_id', uid)
        .order('created_at', { ascending: false });
      if (direct && !direct.error && Array.isArray(direct.data)) {
        var norm = direct.data.map(function (r) {
          var em = String(r.referred_email || '');
          var masked = '';
          if (em.includes('@')) {
            var parts = em.split('@');
            masked = parts[0].slice(0, 2) + '***@' + parts[1];
          }
          return {
            id: r.id,
            name: r.referred_name || (em ? em.split('@')[0] : 'Invited User'),
            masked_email: masked,
            referral_code: r.referral_code,
            channel: r.channel,
            status: r.status,
            created_at: r.created_at
          };
        });
        try { localStorage.setItem(cacheKey, JSON.stringify(norm)); } catch (_) {}
        return norm;
      }
    } catch (_) {}

    return cached;
  }

  function captureUrlReferralCode() {
    try {
      var params = new URLSearchParams(window.location.search || '');
      var raw = params.get('ref') || params.get('c');
      var clean = _cleanCode(raw);
      if (clean.length >= 4) {
        localStorage.setItem(PENDING_REF_KEY, clean);
        return clean;
      }
    } catch (_) {}
    return '';
  }

  function _svg(name, size) {
    if (window.LM_Icons && typeof window.LM_Icons.svg === 'function') {
      return window.LM_Icons.svg(name, { size: size || 18 });
    }
    return '';
  }

  function _renderReferralRows(list) {
    if (!Array.isArray(list) || list.length === 0) {
      return '<div class="lm-ref-empty">' +
        '<div style="font-size:28px;margin-bottom:6px;">🤝</div>' +
        '<div style="font-size:14px;font-weight:800;color:var(--text);">No referrals yet</div>' +
        '<div style="font-size:12.5px;color:var(--text-3);margin-top:3px;">Share your referral code or short APK link via WhatsApp to see friends who join here.</div>' +
      '</div>';
    }
    var statusLabels = { requested: 'Requested', joined: 'Joined', approved: 'Approved' };
    var channelLabels = { whatsapp: 'WhatsApp', request_access: 'Invite Request', login_prompt: 'App Login', signup_meta: 'Sign Up', link: 'Invite Link' };
    return list.map(function (r) {
      var st = String(r.status || 'joined').toLowerCase();
      var badgeCls = st === 'approved' ? 'is-approved' : (st === 'requested' ? 'is-pending' : 'is-joined');
      var dt = r.created_at ? new Date(r.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Recent';
      var ini = String(r.name || 'U').charAt(0).toUpperCase();
      return '<div class="lm-ref-row">' +
        '<div class="lm-ref-avatar">' + _esc(ini) + '</div>' +
        '<div style="flex:1;min-width:0;">' +
          '<div style="font-size:13.5px;font-weight:700;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + _esc(r.name || 'Friend') + '</div>' +
          '<div style="font-size:11.5px;color:var(--text-3);">' +
            (r.masked_email ? _esc(r.masked_email) + ' · ' : '') +
            _esc(channelLabels[r.channel] || r.channel || 'Referral') + ' · ' + _esc(dt) +
          '</div>' +
        '</div>' +
        '<span class="lm-ref-status ' + badgeCls + '">' + _esc(statusLabels[st] || st) + '</span>' +
      '</div>';
    }).join('');
  }

  function _injectStyles() {
    if (typeof document === 'undefined' || !document.head || document.getElementById('lm-refer-app-css')) return;
    var s = document.createElement('style');
    s.id = 'lm-refer-app-css';
    s.textContent = [
      '.lm-ref-hero{background:linear-gradient(145deg,var(--lm-navy,#0b3b8c) 0%,var(--lm-navy-card,#1152c4) 100%);color:#fff;border-radius:20px;padding:20px 18px;box-shadow:0 10px 26px rgba(11,59,140,.22)}',
      '.lm-ref-eyebrow{display:inline-flex;align-items:center;gap:6px;background:rgba(255,255,255,.16);border:1px solid rgba(255,255,255,.22);border-radius:999px;padding:4px 10px;font-size:11px;font-weight:700;color:#e0f2fe;margin-bottom:8px}',
      '.lm-ref-code-box{margin-top:14px;background:rgba(8,25,65,.38);border:1px dashed rgba(255,255,255,.42);border-radius:16px;padding:12px 14px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}',
      '.lm-ref-code-val{font-family:var(--lm-font-mono,monospace);font-size:20px;font-weight:800;letter-spacing:.1em;color:#fff}',
      '.lm-ref-copy-pill{background:#fff;color:var(--lm-navy,#0b3b8c);border:none;border-radius:12px;padding:8px 14px;font-size:12.5px;font-weight:800;cursor:pointer;min-height:38px}',
      '.lm-ref-link-row{display:flex;align-items:center;gap:8px;background:var(--lm-m3-surface-high,#e9eff8);border:1px solid var(--lm-m3-divider,rgba(15,23,42,.12));border-radius:14px;padding:10px 12px}',
      '.lm-ref-link-txt{flex:1;min-width:0;font-family:var(--lm-font-mono,monospace);font-size:12.5px;font-weight:600;color:var(--text,#0f172a);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.lm-ref-share-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:12px}',
      '@media(max-width:520px){.lm-ref-share-grid{grid-template-columns:1fr}}',
      '.lm-ref-share-wa{min-height:46px;border-radius:14px;border:none;background:#16a34a;color:#fff;font-size:13.5px;font-weight:800;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:8px;box-shadow:0 4px 14px rgba(22,163,74,.26)}',
      '.lm-ref-share-sys{min-height:46px;border-radius:14px;border:none;background:linear-gradient(135deg,var(--lm-cobalt,#0f5ce8),var(--lm-navy,#0b3b8c));color:#fff;font-size:13.5px;font-weight:800;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:8px;box-shadow:0 4px 14px rgba(15,92,232,.25)}',
      '.lm-ref-btn-sec{min-height:40px;border-radius:12px;border:1px solid var(--lm-m3-divider,rgba(15,23,42,.14));background:var(--lm-m3-surface,#fff);color:var(--text,#0f172a);font-size:12.5px;font-weight:700;padding:0 12px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px}',
      '.lm-ref-kpis{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-bottom:12px}',
      '.lm-ref-kpi{background:var(--lm-m3-surface-high,#e9eff8);border-radius:14px;padding:10px 8px;text-align:center}',
      '.lm-ref-kpi-v{font-size:19px;font-weight:800;color:var(--lm-cobalt,#0f5ce8);font-family:var(--lm-font-mono,monospace)}',
      '.lm-ref-kpi-l{font-size:11px;font-weight:700;color:var(--text-3,#475569);margin-top:2px}',
      '.lm-ref-row{display:flex;align-items:center;gap:11px;padding:11px 0;border-bottom:1px solid var(--lm-m3-divider,rgba(15,23,42,.08))}',
      '.lm-ref-row:last-child{border-bottom:none}',
      '.lm-ref-avatar{width:34px;height:34px;border-radius:50%;background:linear-gradient(135deg,var(--lm-cobalt,#0f5ce8),var(--lm-navy,#0b3b8c));color:#fff;font-size:13px;font-weight:800;display:flex;align-items:center;justify-content:center;flex-shrink:0}',
      '.lm-ref-status{font-size:11px;font-weight:800;padding:3px 9px;border-radius:999px;white-space:nowrap}',
      '.lm-ref-status.is-approved{background:rgba(5,150,105,.14);color:#059669}',
      '.lm-ref-status.is-joined{background:rgba(15,92,232,.14);color:#0f5ce8}',
      '.lm-ref-status.is-pending{background:rgba(217,119,6,.14);color:#d97706}',
      '.lm-ref-empty{text-align:center;padding:24px 12px}',
      '.lm-opt-ref-ov{position:fixed;inset:0;z-index:9950;background:rgba(8,20,48,.68);backdrop-filter:blur(8px);display:flex;align-items:flex-end;justify-content:center;padding:16px}',
      '@media(min-width:640px){.lm-opt-ref-ov{align-items:center}}',
      '.lm-opt-ref-card{width:100%;max-width:440px;background:var(--lm-m3-surface,#fff);color:var(--text,#0f172a);border:1px solid var(--lm-m3-divider,rgba(15,23,42,.12));border-radius:22px;padding:20px;box-shadow:0 24px 54px rgba(8,20,48,.35)}'
    ].join('');
    document.head.appendChild(s);
  }

  async function renderReferPage() {
    var host = document.getElementById('referPageContent');
    if (!host) return;
    _injectStyles();

    var code = getCachedReferralCode();
    var targetApk = getTargetApkUrl();
    var cachedShort = getCachedShortApkUrl(targetApk) || getBrandedInviteUrl(code);
    var inviteUrl = getBrandedInviteUrl(code);

    var markup = '<div class="lm-tool-page-wrap">' +
      '<div class="lm-ref-hero">' +
        '<div class="lm-ref-eyebrow">' + _svg('share', 13) + '<span>Invite &amp; Share LedgerMate</span></div>' +
        '<h2 style="margin:0;font-size:20px;font-weight:800;color:#fff;">Share LedgerMate App</h2>' +
        '<p style="margin:5px 0 0;font-size:12.5px;color:rgba(224,242,254,.9);line-height:1.45;">Send a short APK download link to friends on WhatsApp or any app. Friends who join with your code are tracked below.</p>' +
        '<div class="lm-ref-code-box">' +
          '<div>' +
            '<div style="font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:#bae6fd;">Your Referral Code</div>' +
            '<div class="lm-ref-code-val" id="lmMyRefCodeVal">' + _esc(code) + '</div>' +
          '</div>' +
          '<button type="button" class="lm-ref-copy-pill lm-pressable" id="lmCopyRefCodeBtn">Copy Code</button>' +
        '</div>' +
      '</div>' +

      '<div class="lm-tool-card">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;flex-wrap:wrap;">' +
          '<div>' +
            '<h3 class="lm-tool-title" style="font-size:15px;">Short APK Download Link</h3>' +
            '<p class="lm-tool-sub">Compact link for Android APK download + referral code attribution</p>' +
          '</div>' +
          '<button type="button" class="lm-ref-btn-sec lm-pressable" id="lmGenShortApkBtn">Generate Short Link</button>' +
        '</div>' +

        '<div class="lm-ref-link-row">' +
          '<span class="lm-ref-link-txt" id="lmShortApkUrlTxt">' + _esc(cachedShort) + '</span>' +
          '<button type="button" class="lm-ref-btn-sec" id="lmCopyShortApkBtn" style="min-height:34px;padding:0 10px;">Copy</button>' +
        '</div>' +

        '<div style="margin-top:10px;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">' +
          '<span style="font-size:11.5px;color:var(--text-3);" id="lmShortApkHint">Invite Landing Link: <code style="font-family:var(--lm-font-mono);">' + _esc(inviteUrl) + '</code></span>' +
          '<button type="button" class="lm-ref-btn-sec" id="lmCopyInviteMsgBtn" style="min-height:34px;padding:0 10px;">Copy Full Message</button>' +
        '</div>' +

        '<div class="lm-ref-share-grid">' +
          '<button type="button" class="lm-ref-share-wa lm-pressable" id="lmShareWhatsappBtn">' +
            '<span>💬</span><span>Share on WhatsApp</span>' +
          '</button>' +
          '<button type="button" class="lm-ref-share-sys lm-pressable" id="lmShareAppsBtn">' +
            _svg('share', 16) + '<span>Share via Any App</span>' +
          '</button>' +
        '</div>' +
      '</div>' +

      '<div class="lm-tool-card">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:12px;">' +
          '<div>' +
            '<h3 class="lm-tool-title" style="font-size:15px;">Friends Joined via Your Code</h3>' +
            '<p class="lm-tool-sub">Synced live when referred users request access or join LedgerMate</p>' +
          '</div>' +
          '<button type="button" class="lm-ref-btn-sec" id="lmRefreshRefsBtn" style="min-height:34px;">↻ Refresh</button>' +
        '</div>' +

        '<div class="lm-ref-kpis">' +
          '<div class="lm-ref-kpi"><div class="lm-ref-kpi-v" id="lmRefKpiTotal">0</div><div class="lm-ref-kpi-l">Total</div></div>' +
          '<div class="lm-ref-kpi"><div class="lm-ref-kpi-v" id="lmRefKpiApproved" style="color:var(--emerald,#059669);">0</div><div class="lm-ref-kpi-l">Approved</div></div>' +
          '<div class="lm-ref-kpi"><div class="lm-ref-kpi-v" id="lmRefKpiPending" style="color:var(--gold,#d97706);">0</div><div class="lm-ref-kpi-l">Pending</div></div>' +
        '</div>' +

        '<div id="lmReferralsListHost">' + _renderReferralRows([]) + '</div>' +
      '</div>' +
    '</div>';

    if (typeof window.LM_mountToolPage === 'function') {
      window.LM_mountToolPage('refer', host, markup, {
        title: 'Refer & Share App',
        sub: 'APK short link & referrals',
        subpage: true
      });
    } else {
      host.innerHTML = markup;
    }

    var currentShortUrl = cachedShort;
    var activeCode = code;

    function _syncReferralsUI(rows) {
      var listEl = host.querySelector('#lmReferralsListHost');
      var totEl = host.querySelector('#lmRefKpiTotal');
      var appEl = host.querySelector('#lmRefKpiApproved');
      var penEl = host.querySelector('#lmRefKpiPending');
      if (!Array.isArray(rows)) rows = [];
      if (totEl) totEl.textContent = String(rows.length);
      if (appEl) appEl.textContent = String(rows.filter(function (x) { return x.status === 'approved'; }).length);
      if (penEl) penEl.textContent = String(rows.filter(function (x) { return x.status !== 'approved'; }).length);
      if (listEl) listEl.innerHTML = _renderReferralRows(rows);
    }

    host.querySelector('#lmCopyRefCodeBtn')?.addEventListener('click', function () {
      copyToClipboard(activeCode, 'Referral code copied: ' + activeCode);
    });
    host.querySelector('#lmCopyShortApkBtn')?.addEventListener('click', function () {
      copyToClipboard(currentShortUrl, 'Short APK link copied!');
    });
    host.querySelector('#lmCopyInviteMsgBtn')?.addEventListener('click', function () {
      copyToClipboard(buildShareMessage(activeCode, currentShortUrl, getBrandedInviteUrl(activeCode)), 'Invite message copied!');
    });
    host.querySelector('#lmGenShortApkBtn')?.addEventListener('click', async function () {
      var btn = this;
      btn.disabled = true;
      var orig = btn.textContent;
      btn.textContent = 'Shortening…';
      try {
        var res = await generateShortApkUrl(true);
        currentShortUrl = res.shortUrl;
        var txtEl = host.querySelector('#lmShortApkUrlTxt');
        if (txtEl) txtEl.textContent = currentShortUrl;
        _notify(res.isExternalShort ? 'Shortened APK link ready!' : 'Using compact branded APK link!', 'success');
      } finally {
        btn.disabled = false;
        btn.textContent = orig;
      }
    });
    host.querySelector('#lmShareWhatsappBtn')?.addEventListener('click', function () {
      shareViaWhatsApp(currentShortUrl);
    });
    host.querySelector('#lmShareAppsBtn')?.addEventListener('click', function () {
      shareViaSystemApps(currentShortUrl);
    });
    host.querySelector('#lmRefreshRefsBtn')?.addEventListener('click', async function () {
      var rows = await fetchMyReferrals();
      _syncReferralsUI(rows);
      _notify('Referral list updated', 'info');
    });

    ensureMyReferralCode().then(function (resolvedCode) {
      if (resolvedCode && resolvedCode !== activeCode) {
        activeCode = resolvedCode;
        var codeEl = host.querySelector('#lmMyRefCodeVal');
        if (codeEl) codeEl.textContent = resolvedCode;
        var hintEl = host.querySelector('#lmShortApkHint');
        if (hintEl) hintEl.innerHTML = 'Invite Landing Link: <code style="font-family:var(--lm-font-mono);">' + _esc(getBrandedInviteUrl(resolvedCode)) + '</code>';
      }
      if (!getCachedShortApkUrl(targetApk)) {
        generateShortApkUrl(false).then(function (res) {
          if (res && res.shortUrl) {
            currentShortUrl = res.shortUrl;
            var txtEl = host.querySelector('#lmShortApkUrlTxt');
            if (txtEl) txtEl.textContent = currentShortUrl;
          }
        });
      }
    });

    fetchMyReferrals().then(_syncReferralsUI);
  }

  /**
   * For new users on first login: automatically applies pending `?ref=` code or shows
   * an optional 1-time prompt ("Have a referral code? Skip / Apply").
   */
  async function checkAndPromptOptionalReferral() {
    var sb = _getSb();
    var uid = _getUid();
    if (!sb || uid === 'guest') return;

    var promptedKey = _userCacheKey('referral_prompted_v1');
    var pending = '';
    try { pending = _cleanCode(localStorage.getItem(PENDING_REF_KEY)); } catch (_) {}

    if (pending.length >= 4) {
      try {
        await sb.rpc('claim_referral_code', {
          p_code: pending,
          p_channel: 'login_prompt',
          p_short_apk_url: null
        });
        localStorage.removeItem(PENDING_REF_KEY);
        localStorage.setItem(promptedKey, 'true');
        return;
      } catch (_) {}
    }

    try {
      if (localStorage.getItem(promptedKey) === 'true') return;
      var profRes = await sb.from('user_profiles').select('referred_by,referral_prompted').eq('id', uid).maybeSingle();
      var prof = profRes && profRes.data;
      if (!prof || prof.referral_prompted === true || prof.referred_by) {
        localStorage.setItem(promptedKey, 'true');
        return;
      }
    } catch (_) {
      return;
    }

    if (document.getElementById('lmOptRefOverlay')) return;
    _injectStyles();

    var ov = document.createElement('div');
    ov.id = 'lmOptRefOverlay';
    ov.className = 'lm-opt-ref-ov';
    ov.innerHTML =
      '<div class="lm-opt-ref-card" role="dialog" aria-modal="true" aria-labelledby="lmOptRefTitle">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">' +
          '<h3 id="lmOptRefTitle" style="margin:0;font-size:17px;font-weight:800;">Welcome to LedgerMate!</h3>' +
          '<span style="font-size:11px;font-weight:700;padding:3px 9px;border-radius:999px;background:var(--lm-cobalt-soft);color:var(--lm-cobalt);">Optional</span>' +
        '</div>' +
        '<p style="margin:0 0 14px;font-size:13px;color:var(--text-2);line-height:1.5;">Did a friend invite you? Enter their referral code below, or skip to continue straight to your dashboard.</p>' +
        '<input type="text" id="lmOptRefInput" class="form-input" placeholder="e.g. LM4A9B2C (optional)" maxlength="24" style="text-transform:uppercase;margin-bottom:8px;"/>' +
        '<div id="lmOptRefMsg" style="font-size:12px;min-height:18px;margin-bottom:12px;"></div>' +
        '<div style="display:flex;gap:10px;justify-content:flex-end;">' +
          '<button type="button" class="lm-ref-btn-sec" id="lmOptRefSkipBtn" style="flex:1;">Skip</button>' +
          '<button type="button" class="lm-ref-share-sys" id="lmOptRefApplyBtn" style="flex:1.3;min-height:42px;border-radius:12px;">Apply &amp; Continue</button>' +
        '</div>' +
      '</div>';

    document.body.appendChild(ov);

    async function closeAndRememberSkip() {
      try { localStorage.setItem(promptedKey, 'true'); } catch (_) {}
      ov.remove();
      try { await sb.rpc('mark_referral_prompt_skipped'); } catch (_) {}
    }

    ov.querySelector('#lmOptRefSkipBtn')?.addEventListener('click', closeAndRememberSkip);
    ov.querySelector('#lmOptRefApplyBtn')?.addEventListener('click', async function () {
      var inp = ov.querySelector('#lmOptRefInput');
      var msgEl = ov.querySelector('#lmOptRefMsg');
      var rawVal = _cleanCode(inp ? inp.value : '');
      if (!rawVal) {
        await closeAndRememberSkip();
        return;
      }
      var btn = this;
      btn.disabled = true;
      btn.textContent = 'Checking…';
      try {
        var claim = await sb.rpc('claim_referral_code', {
          p_code: rawVal,
          p_channel: 'login_prompt',
          p_short_apk_url: null
        });
        var d = claim && claim.data;
        if (d && d.ok) {
          try { localStorage.setItem(promptedKey, 'true'); } catch (_) {}
          ov.remove();
          _notify(d.referrer_name ? ('Linked invite from ' + d.referrer_name + '!') : 'Referral code applied!', 'success');
          return;
        }
        if (msgEl) {
          msgEl.style.color = '#e11d48';
          msgEl.textContent = (d && d.reason) || (claim && claim.error && claim.error.message) || 'Could not apply code. Check and retry or Skip.';
        }
      } catch (err) {
        if (msgEl) {
          msgEl.style.color = '#e11d48';
          msgEl.textContent = 'Network issue — you can Skip for now.';
        }
      } finally {
        btn.disabled = false;
        btn.textContent = 'Apply & Continue';
      }
    });
  }

  captureUrlReferralCode();

  window.LM_ReferApp = {
    CANONICAL_APK_URL: CANONICAL_APK_URL,
    renderReferPage: renderReferPage,
    ensureMyReferralCode: ensureMyReferralCode,
    getCachedReferralCode: getCachedReferralCode,
    getBrandedInviteUrl: getBrandedInviteUrl,
    generateShortApkUrl: generateShortApkUrl,
    buildShareMessage: buildShareMessage,
    shareViaWhatsApp: shareViaWhatsApp,
    shareViaSystemApps: shareViaSystemApps,
    fetchMyReferrals: fetchMyReferrals,
    captureUrlReferralCode: captureUrlReferralCode,
    checkAndPromptOptionalReferral: checkAndPromptOptionalReferral
  };
})();
