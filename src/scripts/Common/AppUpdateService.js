/**
 * LedgerMate – AppUpdateService.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Automatic In-App APK Version Upgrade & Update Prompt Service.
 * - Detects Android Native Bridge
 * - Compares installed APK versionCode with latest GitHub release in version.json
 * - Displays in-app update banner/modal with download progress and one-tap install.
 * ─────────────────────────────────────────────────────────────────────────────
 */

(function () {
  'use strict';

  let _checking = false;
  let _activeModal = null;
  let _lastCheckedTime = 0;
  const DISMISS_COOLDOWN_MS = 4 * 60 * 60 * 1000; // 4 hours snooze on 'Remind Later'
  const BG_CHECK_COOLDOWN_MS = 15 * 60 * 1000; // 15 minutes between automatic background checks

  function isNativeAndroid() {
    if (typeof window === 'undefined' || !window.AndroidBridge) return false;
    try {
      if (typeof window.AndroidBridge.isNativeApp === 'function') {
        return Boolean(window.AndroidBridge.isNativeApp());
      }
      if (typeof window.AndroidBridge.getAppVersion === 'function') {
        return true;
      }
    } catch (e) {
      return false;
    }
    return false;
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
        return { versionCode: code, versionName: name, packageName: parsed.packageName || 'com.jeeva.ledgermate', isWeb: false };
      }
    } catch (e) {}
    return { versionCode: 1, versionName: '1.0.0', isWeb: false };
  }

  function updateSidebarVersionBadge(hasUpdate) {
    try {
      const badge = document.getElementById('sidebarAppVersion');
      if (!badge) return;
      const ver = getInstalledVersion();
      let verStr = (ver && ver.versionName) ? ver.versionName : '1.0.0';
      if (!verStr.startsWith('v')) verStr = 'v' + verStr;

      if (!isNativeAndroid()) {
        badge.textContent = verStr;
        badge.title = `LedgerMate Web (${verStr})`;
        badge.style.borderColor = '';
        badge.style.color = '';
        return;
      }

      if (hasUpdate) {
        badge.innerHTML = `${verStr} <span style="display:inline-block;width:6px;height:6px;border-radius:50%;background:#ef4444;box-shadow:0 0 6px #ef4444;margin-left:2px;animation:pulse 1.5s infinite;"></span>`;
        badge.title = `Update Available! Tap to install`;
        badge.style.borderColor = 'rgba(239, 68, 68, 0.5)';
        badge.style.color = '#f87171';
      } else {
        badge.textContent = verStr;
        badge.title = `App Version ${verStr} · Tap to check for updates`;
        badge.style.borderColor = '';
        badge.style.color = '';
      }
    } catch (e) {}
  }

  function showNotificationToast(msg, type) {
    type = type || 'info';
    if (typeof window.showToast === 'function') {
      window.showToast(msg, type);
      return;
    }
    if (window.LMToast && typeof window.LMToast.show === 'function') {
      window.LMToast.show(msg, type);
      return;
    }
    // Universal HUD fallback toast
    let t = document.getElementById('lmUpdateToastHUD');
    if (!t) {
      t = document.createElement('div');
      t.id = 'lmUpdateToastHUD';
      t.style.cssText = 'position:fixed;bottom:24px;left:50%;transform:translateX(-50%) translateY(20px);background:rgba(15,23,42,0.92);color:#f8fafc;padding:12px 20px;border-radius:14px;border:1px solid rgba(255,255,255,0.15);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;font-size:13px;font-weight:600;z-index:2147483647;box-shadow:0 10px 30px rgba(0,0,0,0.5);opacity:0;transition:all 0.3s cubic-bezier(0.16,1,0.3,1);display:flex;align-items:center;gap:8px;pointer-events:none;backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);max-width:90vw;text-align:center;';
      document.body.appendChild(t);
    }
    const icon = type === 'success' ? '✅' : (type === 'error' ? '❌' : (type === 'warning' ? '⚠️' : 'ℹ️'));
    t.innerHTML = `<span>${icon}</span> <span>${msg}</span>`;
    t.style.opacity = '1';
    t.style.transform = 'translateX(-50%) translateY(0)';
    
    clearTimeout(t._timer);
    t._timer = setTimeout(() => {
      t.style.opacity = '0';
      t.style.transform = 'translateX(-50%) translateY(20px)';
    }, 3500);
  }

  function isSemanticNewer(remoteVerStr, currentVerStr) {
    try {
      const cleanR = String(remoteVerStr || '').replace(/^lm-v|^v/, '').trim();
      const cleanC = String(currentVerStr || '').replace(/^lm-v|^v/, '').trim();
      if (!cleanR || !cleanC || cleanR === cleanC) return false;
      const rParts = cleanR.split('.').map(x => parseInt(x, 10) || 0);
      const cParts = cleanC.split('.').map(x => parseInt(x, 10) || 0);
      for (let i = 0; i < Math.max(rParts.length, cParts.length); i++) {
        const r = rParts[i] || 0;
        const c = cParts[i] || 0;
        if (r > c) return true;
        if (r < c) return false;
      }
    } catch (e) {}
    return false;
  }

  async function fetchLatestVersionMeta() {
    var primaryUrl = 'version.json';
    try {
      var p = (typeof window !== 'undefined' && window.location && window.location.pathname) ? window.location.pathname.toLowerCase() : '';
      if (p.indexOf('/prep/') !== -1) {
        primaryUrl = '../../version.json';
      } else if (p.indexOf('/study') !== -1 || p.indexOf('/src/') !== -1) {
        primaryUrl = '../version.json';
      }
    } catch(e){}

    const candidateUrls = [
      primaryUrl,
      'https://jeeventhiranv.github.io/LedgerMate/version.json',
      'https://github.com/JeeventhiranV/LedgerMate/releases/download/latest/version.json'
    ];

    const uniqueUrls = Array.from(new Set(candidateUrls));
    const results = [];
    const cacheBuster = `_t=${Date.now()}&_r=${Math.random().toString(36).slice(2, 8)}`;

    async function _timedFetch(targetUrl, fetchOpts, timeoutMs) {
      const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
      const tid = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch (_) {} }, timeoutMs || 4500) : null;
      try {
        return await fetch(targetUrl, ctrl ? Object.assign({}, fetchOpts, { signal: ctrl.signal }) : fetchOpts);
      } finally {
        if (tid) clearTimeout(tid);
      }
    }

    // 1. Concurrently fetch compact version.json endpoints (timeout-bounded)
    const versionJsonPromises = uniqueUrls.map(async (u) => {
      try {
        const sep = u.includes('?') ? '&' : '?';
        const res = await _timedFetch(`${u}${sep}${cacheBuster}`, {
          cache: 'no-store',
          headers: {
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            'Pragma': 'no-cache'
          }
        }, 4500);
        if (res.ok) {
          const data = await res.json();
          if (data && (typeof data.apkVersionCode !== 'undefined' || typeof data.version !== 'undefined' || typeof data.versionCode !== 'undefined')) {
            const code = Number(data.apkVersionCode || data.versionCode || (data.apkVersionName && data.apkVersionName.split('.').pop()) || 0);
            return {
              ...data,
              apkVersionCode: code,
              apkVersionName: data.apkVersionName || (code > 0 ? `1.0.${code}` : (data.version || '1.0.0')),
              apkDownloadUrl: data.apkDownloadUrl || 'https://github.com/JeeventhiranV/LedgerMate/releases/download/latest/app-release.apk',
              sourceUrl: u
            };
          }
        }
      } catch (e) {}
      return null;
    });

    // 2. Concurrently fetch GitHub Releases API (timeout-bounded)
    const ghReleasePromise = (async () => {
      try {
        const ghUrl = `https://api.github.com/repos/JeeventhiranV/LedgerMate/releases/latest?${cacheBuster}`;
        const res = await _timedFetch(ghUrl, {
          cache: 'no-store',
          headers: {
            'Accept': 'application/vnd.github.v3+json',
            'Cache-Control': 'no-cache, no-store, must-revalidate'
          }
        }, 4500);
        if (res.ok) {
          const release = await res.json();
          if (release) {
            let apkCode = 0;
            let apkName = '';
            // Parse from release name (e.g. "LedgerMate Android App v1.0.335") or tag_name
            const combinedText = `${release.name || ''} ${release.tag_name || ''}`;
            const match = combinedText.match(/(?:v|1\.0\.)(\d{2,})/);
            if (match && match[1]) {
              apkCode = parseInt(match[1], 10);
              apkName = `1.0.${apkCode}`;
            }

            // Find APK asset URL
            let downloadUrl = 'https://github.com/JeeventhiranV/LedgerMate/releases/download/latest/app-release.apk';
            if (Array.isArray(release.assets)) {
              const apkAsset = release.assets.find(a => a.name && a.name.endsWith('.apk') && !a.name.includes('debug'));
              if (apkAsset && apkAsset.browser_download_url) {
                downloadUrl = apkAsset.browser_download_url;
                if (!apkCode) {
                  const assetMatch = apkAsset.name.match(/(?:v|1\.0\.)(\d{2,})/);
                  if (assetMatch && assetMatch[1]) {
                    apkCode = parseInt(assetMatch[1], 10);
                    apkName = `1.0.${apkCode}`;
                  }
                }
              }
            }

            if (apkCode > 0) {
              return {
                version: release.tag_name || apkName,
                commit: release.target_commitish || '',
                apkVersionCode: apkCode,
                apkVersionName: apkName || `1.0.${apkCode}`,
                apkDownloadUrl: downloadUrl,
                releaseNotes: release.body || 'Feature updates, performance enhancements, UI improvements, and bug fixes.',
                sourceUrl: 'github-api'
              };
            }
          }
        }
      } catch (e) {}
      return null;
    })();

    // 3. Non-blocking Android Native Bridge fetch (never invoke blocking sync fetchLatestReleaseMeta on JS thread)
    const nativeBridgePromise = new Promise((resolve) => {
      try {
        if (isNativeAndroid() && typeof window.AndroidBridge.fetchLatestReleaseMetaAsync === 'function') {
          const cbId = 'cb_meta_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
          window.LM_NativeBridgeCallbacks = window.LM_NativeBridgeCallbacks || {};
          const tid = setTimeout(() => {
            delete window.LM_NativeBridgeCallbacks[cbId];
            resolve(null);
          }, 5000);
          window.LM_NativeBridgeCallbacks[cbId] = function (data) {
            clearTimeout(tid);
            delete window.LM_NativeBridgeCallbacks[cbId];
            try {
              const parsed = (typeof data === 'string') ? JSON.parse(data) : data;
              if (parsed && parsed.status !== 'error' && (typeof parsed.apkVersionCode !== 'undefined' || typeof parsed.versionCode !== 'undefined')) {
                const code = Number(parsed.apkVersionCode || parsed.versionCode || (parsed.apkVersionName && parsed.apkVersionName.split('.').pop()) || 0);
                resolve({
                  ...parsed,
                  apkVersionCode: code,
                  apkVersionName: parsed.apkVersionName || (code > 0 ? `1.0.${code}` : (parsed.version || '1.0.0')),
                  apkDownloadUrl: parsed.apkDownloadUrl || 'https://github.com/JeeventhiranV/LedgerMate/releases/download/latest/app-release.apk',
                  sourceUrl: 'android-native-bridge'
                });
                return;
              }
            } catch (e) {}
            resolve(null);
          };
          window.AndroidBridge.fetchLatestReleaseMetaAsync(cbId);
          return;
        }
      } catch (e) {}
      resolve(null);
    });

    const allSettled = await Promise.allSettled([...versionJsonPromises, ghReleasePromise, nativeBridgePromise]);
    for (const settled of allSettled) {
      if (settled.status === 'fulfilled' && settled.value) {
        results.push(settled.value);
      }
    }

    if (results.length === 0) return null;

    // For Native Android APK updates, the ground truth is GitHub Releases.
    // If a GitHub Release asset or API response exists, any candidate claiming a higher
    // versionCode than what is published in GitHub Releases is phantom (e.g. from an unbuilt web commit).
    let eligibleCandidates = results;
    if (isNativeAndroid()) {
      const releaseCandidate = results.find(r => r.sourceUrl === 'android-native-bridge' || r.sourceUrl === 'github-api' || (typeof r.sourceUrl === 'string' && r.sourceUrl.includes('/releases/download/latest/version.json')));
      if (releaseCandidate && Number(releaseCandidate.apkVersionCode || 0) > 0) {
        const maxReleaseCode = Number(releaseCandidate.apkVersionCode);
        // Discard any phantom candidate claiming a versionCode higher than what exists in GitHub Releases
        eligibleCandidates = results.filter(r => Number(r.apkVersionCode || 0) <= maxReleaseCode);
        if (eligibleCandidates.length === 0) {
          eligibleCandidates = [releaseCandidate];
        }
      }
    }

    // Pick candidate with the highest validated apkVersionCode
    eligibleCandidates.sort((a, b) => {
      const codeA = Number(a.apkVersionCode || 0);
      const codeB = Number(b.apkVersionCode || 0);
      if (codeB !== codeA) return codeB - codeA;
      const tsA = Number(a.timestamp || 0);
      const tsB = Number(b.timestamp || 0);
      return tsB - tsA;
    });

    console.log('[AppUpdate] Evaluated version candidates:', eligibleCandidates);
    return eligibleCandidates[0];
  }

  function injectModalStyles() {
    if (document.getElementById('lm-update-service-inline-css')) return;
    const style = document.createElement('style');
    style.id = 'lm-update-service-inline-css';
    style.textContent = `
      .lm-update-overlay {
        position: fixed !important;
        top: 0 !important;
        left: 0 !important;
        right: 0 !important;
        bottom: 0 !important;
        width: 100vw !important;
        height: 100vh !important;
        z-index: 2147483647 !important;
        display: flex !important;
        align-items: center !important;
        justify-content: center !important;
        padding: 20px !important;
        box-sizing: border-box !important;
        background: rgba(4, 8, 18, 0.85) !important;
        backdrop-filter: blur(12px) !important;
        -webkit-backdrop-filter: blur(12px) !important;
        animation: lmUpdateFadeIn 0.25s cubic-bezier(0.16, 1, 0.3, 1) forwards !important;
        pointer-events: auto !important;
        touch-action: auto !important;
      }
      [data-theme="light"] .lm-update-overlay {
        background: rgba(15, 23, 42, 0.6) !important;
      }
      .lm-update-card {
        position: relative !important;
        width: 100% !important;
        max-width: 420px !important;
        box-sizing: border-box !important;
        background: #121827 !important;
        background: linear-gradient(175deg, #182238 0%, #0f1523 100%) !important;
        border: 1px solid rgba(255, 255, 255, 0.15) !important;
        border-radius: 24px !important;
        padding: 24px !important;
        box-shadow: 0 25px 60px -10px rgba(0, 0, 0, 0.8), 0 0 0 1px rgba(255, 255, 255, 0.08), 0 0 40px rgba(0, 212, 180, 0.15) !important;
        color: #f1f5f9 !important;
        font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif !important;
        animation: lmUpdateSlideUp 0.3s cubic-bezier(0.16, 1, 0.3, 1) forwards !important;
        pointer-events: auto !important;
      }
      [data-theme="light"] .lm-update-card {
        background: #ffffff !important;
        background: linear-gradient(175deg, #ffffff 0%, #f8fafc 100%) !important;
        border: 1px solid rgba(0, 0, 0, 0.12) !important;
        box-shadow: 0 25px 60px -10px rgba(15, 23, 42, 0.25), 0 0 0 1px rgba(0, 0, 0, 0.06), 0 0 30px rgba(0, 212, 180, 0.12) !important;
        color: #0f172a !important;
      }
      .lm-update-close-btn {
        position: absolute !important;
        top: 16px !important;
        right: 16px !important;
        width: 32px !important;
        height: 32px !important;
        border-radius: 50% !important;
        background: rgba(255, 255, 255, 0.08) !important;
        border: 1px solid rgba(255, 255, 255, 0.12) !important;
        color: #94a3b8 !important;
        font-size: 14px !important;
        font-weight: 700 !important;
        display: flex !important;
        align-items: center !important;
        justify-content: center !important;
        cursor: pointer !important;
        transition: all 0.2s ease !important;
        z-index: 10 !important;
      }
      .lm-update-close-btn:hover,
      .lm-update-close-btn:active {
        background: rgba(255, 255, 255, 0.2) !important;
        color: #ffffff !important;
        transform: scale(1.08) !important;
      }
      [data-theme="light"] .lm-update-close-btn {
        background: rgba(0, 0, 0, 0.06) !important;
        border: 1px solid rgba(0, 0, 0, 0.1) !important;
        color: #64748b !important;
      }
      [data-theme="light"] .lm-update-close-btn:hover,
      [data-theme="light"] .lm-update-close-btn:active {
        background: rgba(0, 0, 0, 0.12) !important;
        color: #0f172a !important;
      }
      .lm-update-header {
        display: flex !important;
        align-items: center !important;
        gap: 14px !important;
        margin-bottom: 18px !important;
        padding-right: 28px !important;
      }
      .lm-update-icon-wrap {
        width: 48px !important;
        height: 48px !important;
        min-width: 48px !important;
        border-radius: 16px !important;
        background: linear-gradient(135deg, #00d4b4 0%, #3b82f6 100%) !important;
        display: flex !important;
        align-items: center !important;
        justify-content: center !important;
        font-size: 24px !important;
        box-shadow: 0 8px 20px rgba(0, 212, 180, 0.3) !important;
      }
      .lm-update-title-wrap {
        flex: 1 !important;
        min-width: 0 !important;
      }
      .lm-update-title-row {
        display: flex !important;
        align-items: center !important;
        gap: 8px !important;
        flex-wrap: wrap !important;
        margin-bottom: 4px !important;
      }
      .lm-update-title {
        margin: 0 !important;
        font-size: 17px !important;
        font-weight: 700 !important;
        letter-spacing: -0.3px !important;
        color: #ffffff !important;
      }
      [data-theme="light"] .lm-update-title {
        color: #0f172a !important;
      }
      .lm-update-badge {
        display: inline-flex !important;
        align-items: center !important;
        padding: 2px 8px !important;
        border-radius: 99px !important;
        font-size: 11px !important;
        font-weight: 700 !important;
        letter-spacing: 0.2px !important;
        background: rgba(0, 212, 180, 0.2) !important;
        color: #00d4b4 !important;
        border: 1px solid rgba(0, 212, 180, 0.4) !important;
      }
      [data-theme="light"] .lm-update-badge {
        background: rgba(13, 148, 136, 0.12) !important;
        color: #0d9488 !important;
        border-color: rgba(13, 148, 136, 0.3) !important;
      }
      .lm-update-subtitle {
        margin: 0 !important;
        font-size: 12px !important;
        font-weight: 500 !important;
        color: #94a3b8 !important;
      }
      [data-theme="light"] .lm-update-subtitle {
        color: #64748b !important;
      }
      .lm-update-notes-box {
        background: rgba(255, 255, 255, 0.05) !important;
        border: 1px solid rgba(255, 255, 255, 0.09) !important;
        border-radius: 14px !important;
        padding: 14px !important;
        margin-bottom: 20px !important;
        font-size: 12.5px !important;
        line-height: 1.5 !important;
        box-sizing: border-box !important;
      }
      [data-theme="light"] .lm-update-notes-box {
        background: #f1f5f9 !important;
        border: 1px solid #e2e8f0 !important;
      }
      .lm-update-notes-heading {
        font-weight: 700 !important;
        color: #e2e8f0 !important;
        margin-bottom: 6px !important;
        display: flex !important;
        align-items: center !important;
        gap: 6px !important;
        font-size: 12px !important;
      }
      [data-theme="light"] .lm-update-notes-heading {
        color: #334155 !important;
      }
      .lm-update-notes-content {
        color: #cbd5e1 !important;
        word-break: break-word !important;
      }
      [data-theme="light"] .lm-update-notes-content {
        color: #475569 !important;
      }
      .lm-update-progress-wrap {
        margin-bottom: 20px !important;
        box-sizing: border-box !important;
      }
      .lm-update-progress-info {
        display: flex !important;
        justify-content: space-between !important;
        align-items: center !important;
        font-size: 12px !important;
        font-weight: 600 !important;
        color: #cbd5e1 !important;
        margin-bottom: 8px !important;
      }
      [data-theme="light"] .lm-update-progress-info {
        color: #334155 !important;
      }
      .lm-update-progress-track {
        width: 100% !important;
        height: 10px !important;
        background: rgba(255, 255, 255, 0.1) !important;
        border: 1px solid rgba(255, 255, 255, 0.1) !important;
        border-radius: 99px !important;
        overflow: hidden !important;
        box-sizing: border-box !important;
        position: relative !important;
      }
      [data-theme="light"] .lm-update-progress-track {
        background: #e2e8f0 !important;
        border: 1px solid #cbd5e1 !important;
      }
      .lm-update-progress-fill {
        height: 100% !important;
        border-radius: 99px !important;
        background: linear-gradient(90deg, #00d4b4 0%, #3b82f6 100%) !important;
        box-shadow: 0 0 12px rgba(0, 212, 180, 0.5) !important;
        transition: width 0.2s cubic-bezier(0.4, 0, 0.2, 1) !important;
      }
      .lm-update-actions {
        display: flex !important;
        gap: 12px !important;
        box-sizing: border-box !important;
      }
      .lm-update-btn-dismiss {
        flex: 1 !important;
        min-height: 44px !important;
        padding: 10px 16px !important;
        border-radius: 12px !important;
        background: rgba(255, 255, 255, 0.06) !important;
        border: 1px solid rgba(255, 255, 255, 0.14) !important;
        color: #94a3b8 !important;
        font-size: 13px !important;
        font-weight: 600 !important;
        cursor: pointer !important;
        transition: all 0.2s ease !important;
        display: inline-flex !important;
        align-items: center !important;
        justify-content: center !important;
        text-decoration: none !important;
        box-shadow: none !important;
      }
      .lm-update-btn-dismiss:hover,
      .lm-update-btn-dismiss:active {
        background: rgba(255, 255, 255, 0.14) !important;
        color: #ffffff !important;
        transform: translateY(-1px) !important;
      }
      [data-theme="light"] .lm-update-btn-dismiss {
        background: #f1f5f9 !important;
        border: 1px solid #cbd5e1 !important;
        color: #475569 !important;
      }
      [data-theme="light"] .lm-update-btn-dismiss:hover,
      [data-theme="light"] .lm-update-btn-dismiss:active {
        background: #e2e8f0 !important;
        color: #0f172a !important;
      }
      .lm-update-btn-install {
        flex: 1.3 !important;
        min-height: 44px !important;
        padding: 10px 16px !important;
        border-radius: 12px !important;
        background: linear-gradient(135deg, #00d4b4 0%, #10b981 100%) !important;
        border: none !important;
        color: #042f2c !important;
        font-size: 13px !important;
        font-weight: 700 !important;
        cursor: pointer !important;
        box-shadow: 0 6px 18px rgba(0, 212, 180, 0.35) !important;
        transition: all 0.2s ease !important;
        display: inline-flex !important;
        align-items: center !important;
        justify-content: center !important;
        gap: 6px !important;
        text-decoration: none !important;
      }
      .lm-update-btn-install:hover {
        filter: brightness(1.08) !important;
        transform: translateY(-1px) !important;
        box-shadow: 0 8px 22px rgba(0, 212, 180, 0.45) !important;
      }
      .lm-update-btn-install:active {
        transform: scale(0.98) !important;
      }
      .lm-update-btn-install:disabled {
        opacity: 0.65 !important;
        cursor: not-allowed !important;
        transform: none !important;
      }
      @keyframes lmUpdateFadeIn {
        0% { opacity: 0; }
        100% { opacity: 1; }
      }
      @keyframes lmUpdateSlideUp {
        0% { opacity: 0; transform: translateY(16px) scale(0.96); }
        100% { opacity: 1; transform: translateY(0) scale(1); }
      }
    `;
    document.head.appendChild(style);
  }

  function renderUpdateUI(currentVer, remoteMeta) {
    if (_activeModal) {
      try { _activeModal.remove(); } catch(e) {}
      _activeModal = null;
    }

    injectModalStyles();

    const currentCode = Number(currentVer.versionCode) || 1;
    const remoteCode  = Number(remoteMeta.apkVersionCode) || 1;
    const currentName = currentVer.versionName || '1.0.0';
    const remoteName  = remoteMeta.apkVersionName || `1.0.${remoteCode}`;
    const notes       = remoteMeta.releaseNotes || 'Feature updates, performance enhancements, UI improvements, and bug fixes.';
    const apkUrl      = remoteMeta.apkDownloadUrl || 'https://github.com/JeeventhiranV/LedgerMate/releases/download/latest/app-release.apk';

    const overlay = document.createElement('div');
    overlay.id = 'lmAppUpdateModal';
    overlay.className = 'lm-update-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');

    overlay.innerHTML = `
      <div class="lm-update-card" id="lmUpdateCard">
        <button class="lm-update-close-btn" id="lmUpdateCloseBtn" title="Dismiss" aria-label="Close">✕</button>

        <div class="lm-update-header">
          <div class="lm-update-icon-wrap">
            🚀
          </div>
          <div class="lm-update-title-wrap">
            <div class="lm-update-title-row">
              <h3 class="lm-update-title">New Update Available!</h3>
              <span class="lm-update-badge">v${remoteName}</span>
            </div>
            <p class="lm-update-subtitle">Installed: v${currentName}</p>
          </div>
        </div>

        <div class="lm-update-notes-box">
          <div class="lm-update-notes-heading">
            <span>✨ What's New:</span>
          </div>
          <div class="lm-update-notes-content">${notes}</div>
        </div>

        <div id="lmUpdateProgressContainer" class="lm-update-progress-wrap" style="display:none;">
          <div class="lm-update-progress-info">
            <span id="lmUpdateStatusText">Downloading package...</span>
            <span id="lmUpdatePercentText">0%</span>
          </div>
          <div class="lm-update-progress-track">
            <div id="lmUpdateProgressBar" class="lm-update-progress-fill" style="width: 0%;"></div>
          </div>
        </div>

        <div id="lmUpdateActionButtons" class="lm-update-actions">
          <button id="lmUpdateDismissBtn" class="lm-update-btn-dismiss" type="button">
            Remind Later
          </button>
          <button id="lmUpdateNowBtn" class="lm-update-btn-install" type="button">
            <span>⬇️ Install Update</span>
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);
    _activeModal = overlay;

    let isDownloading = false;

    function closeModal(saveCooldown = true) {
      if (isDownloading) return; // do not close during active download
      if (saveCooldown) {
        try {
          localStorage.setItem('lm_update_snooze_code', String(remoteCode));
          localStorage.setItem('lm_update_snooze_time', String(Date.now()));
        } catch (e) {}
      }
      if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
      _activeModal = null;
    }

    const card = overlay.querySelector('#lmUpdateCard');
    const closeBtn = overlay.querySelector('#lmUpdateCloseBtn');
    const dismissBtn = overlay.querySelector('#lmUpdateDismissBtn');
    const updateBtn  = overlay.querySelector('#lmUpdateNowBtn');
    const progressWrap = overlay.querySelector('#lmUpdateProgressContainer');
    const statusText   = overlay.querySelector('#lmUpdateStatusText');
    const percentText  = overlay.querySelector('#lmUpdatePercentText');
    const progressBar  = overlay.querySelector('#lmUpdateProgressBar');

    // Prevent clicks on the card from propagating to the overlay or dashboard
    card.addEventListener('click', (e) => e.stopPropagation());

    // Dismiss events
    closeBtn.addEventListener('click', () => closeModal(true));
    dismissBtn.addEventListener('click', () => closeModal(true));
    overlay.addEventListener('click', () => closeModal(true));

    // Install Action
    updateBtn.addEventListener('click', () => {
      // If permission is already needed or we have a downloaded package ready
      if (window.AndroidBridge && typeof window.AndroidBridge.canInstallApk === 'function') {
        const hasPermission = window.AndroidBridge.canInstallApk();
        let hasDownloaded = false;
        if (typeof window.AndroidBridge.hasDownloadedUpdateForVersion === 'function') {
          hasDownloaded = window.AndroidBridge.hasDownloadedUpdateForVersion(remoteCode);
        } else if (typeof window.AndroidBridge.hasDownloadedUpdate === 'function') {
          hasDownloaded = window.AndroidBridge.hasDownloadedUpdate();
        }

        if (!hasPermission) {
          statusText.textContent = '⚠️ Enable "Allow from this source" in Android Settings, then return to LedgerMate.';
          updateBtn.innerHTML = '<span>⚙️ Open Settings</span>';
          if (typeof window.AndroidBridge.requestInstallPermission === 'function') {
            window.AndroidBridge.requestInstallPermission();
          }
          return;
        }

        if (hasDownloaded) {
          isDownloading = false;
          progressWrap.style.display = 'block';
          progressBar.style.width = '100%';
          percentText.textContent = '100%';
          statusText.textContent = '🚀 Launching Package Installer...';
          updateBtn.disabled = true;
          updateBtn.innerHTML = '<span>🚀 Launching Installer...</span>';
          const callbackId = 'cb_update_' + Date.now();
          window.LM_NativeBridgeCallbacks = window.LM_NativeBridgeCallbacks || {};
          window.LM_NativeBridgeCallbacks[callbackId] = handleNativeCallback;
          window.AndroidBridge.installPendingUpdate(callbackId);
          return;
        }
      }

      startApkDownload();
    });

    function handleNativeCallback(data) {
      if (!data) return;

      if (data.status === 'downloading') {
        const p = Math.max(0, Math.min(100, data.progress || 0));
        progressBar.style.width = p + '%';
        percentText.textContent = p + '%';
        statusText.textContent = data.message || `Downloading update (${p}%)...`;
        updateBtn.innerHTML = `<span>⬇️ Downloading ${p}%</span>`;
      } else if (data.status === 'installing' || data.status === 'complete') {
        isDownloading = false;
        try {
          localStorage.setItem('lm_update_snooze_code', String(remoteCode));
          localStorage.setItem('lm_update_snooze_time', String(Date.now()));
        } catch (e) {}
        progressBar.style.width = '100%';
        percentText.textContent = '100%';
        statusText.textContent = '✅ Installer Launched! Follow the system prompt to finish installation.';
        updateBtn.disabled = false;
        updateBtn.innerHTML = '<span>🚀 Re-Launch Installer</span>';
        updateBtn.onclick = function () {
          if (window.AndroidBridge && typeof window.AndroidBridge.installPendingUpdate === 'function') {
            const cbId = 'cb_relaunch_' + Date.now();
            window.LM_NativeBridgeCallbacks = window.LM_NativeBridgeCallbacks || {};
            window.LM_NativeBridgeCallbacks[cbId] = handleNativeCallback;
            window.AndroidBridge.installPendingUpdate(cbId);
          }
        };
        closeBtn.style.display = 'flex';
        dismissBtn.style.display = 'inline-flex';
        dismissBtn.textContent = '✕ Dismiss';
      } else if (data.status === 'permission_required') {
        isDownloading = false;
        statusText.textContent = '⚠️ Enable "Allow from this source" in Settings, then return here.';
        updateBtn.disabled = false;
        dismissBtn.style.display = 'inline-flex';
        closeBtn.style.display = 'flex';
        updateBtn.innerHTML = '<span>⚙️ Grant Permission & Install</span>';
      } else if (data.status === 'error') {
        isDownloading = false;
        statusText.textContent = '❌ ' + (data.error || 'Download failed');
        updateBtn.disabled = false;
        closeBtn.style.display = 'flex';
        dismissBtn.style.display = 'inline-flex';
        updateBtn.innerHTML = '<span>🔄 Retry Download</span>';
        updateBtn.onclick = startApkDownload;
      }
    }

    function startApkDownload() {
      isDownloading = true;
      updateBtn.disabled = true;
      closeBtn.style.display = 'none';
      dismissBtn.style.display = 'none';
      progressWrap.style.display = 'block';
      progressBar.style.width = '5%';
      percentText.textContent = '0%';
      statusText.textContent = 'Connecting to server...';
      updateBtn.innerHTML = '<span>⏳ Preparing Download...</span>';

      const callbackId = 'cb_update_' + Date.now();
      window.LM_NativeBridgeCallbacks = window.LM_NativeBridgeCallbacks || {};
      window.LM_NativeBridgeCallbacks[callbackId] = handleNativeCallback;

      let finalApkUrl = apkUrl;
      if (finalApkUrl) {
        const sep = finalApkUrl.includes('?') ? '&' : '?';
        finalApkUrl = `${finalApkUrl}${sep}_cb=${Date.now()}`;
      }

      try {
        window.AndroidBridge.downloadAndInstallApk(finalApkUrl, callbackId);
      } catch (err) {
        isDownloading = false;
        statusText.textContent = '❌ Native error: ' + err.message;
        updateBtn.disabled = false;
        closeBtn.style.display = 'flex';
        dismissBtn.style.display = 'inline-flex';
        updateBtn.innerHTML = '<span>🔄 Retry</span>';
        updateBtn.onclick = startApkDownload;
      }
    }

    // Auto-resume check when user returns from Android Settings or Package Installer
    function onAppResume() {
      const liveVer = getInstalledVersion();
      const liveCode = Number(liveVer.versionCode) || 1;
      if (liveCode >= remoteCode) {
        // Upgrade complete!
        try {
          localStorage.removeItem('lm_update_snooze_code');
          localStorage.removeItem('lm_update_snooze_time');
        } catch (e) {}
        updateSidebarVersionBadge(false);
        if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
        _activeModal = null;
        showNotificationToast(`🎉 Successfully upgraded to v${liveVer.versionName}!`, 'success');
        return;
      }

      if (!overlay || !overlay.parentNode) return;
      if (window.AndroidBridge && typeof window.AndroidBridge.canInstallApk === 'function') {
        let hasDownloaded = false;
        if (typeof window.AndroidBridge.hasDownloadedUpdateForVersion === 'function') {
          hasDownloaded = window.AndroidBridge.hasDownloadedUpdateForVersion(remoteCode);
        } else if (typeof window.AndroidBridge.hasDownloadedUpdate === 'function') {
          hasDownloaded = window.AndroidBridge.hasDownloadedUpdate();
        }

        if (window.AndroidBridge.canInstallApk() && hasDownloaded) {
          statusText.textContent = '🚀 Ready to install! Tap below to launch installer.';
          updateBtn.disabled = false;
          updateBtn.innerHTML = '<span>🚀 Launch Installer</span>';
          updateBtn.onclick = function () {
            const callbackId = 'cb_resume_' + Date.now();
            window.LM_NativeBridgeCallbacks = window.LM_NativeBridgeCallbacks || {};
            window.LM_NativeBridgeCallbacks[callbackId] = handleNativeCallback;
            window.AndroidBridge.installPendingUpdate(callbackId);
          };
          closeBtn.style.display = 'flex';
          dismissBtn.style.display = 'inline-flex';
        }
      }
    }

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') onAppResume();
    });
    window.addEventListener('focus', onAppResume);
  }

  async function checkForUpdates(manual = false) {
    if (!isNativeAndroid()) {
      // App update check is only required on the mobile app; disabled on web.
      if (manual) {
        showNotificationToast('App update is only available on the Android mobile app.', 'info');
      }
      return;
    }

    if (_checking) return;
    const now = Date.now();
    if (!manual && now - _lastCheckedTime < BG_CHECK_COOLDOWN_MS) return; // rate limit background checks to 15 min

    _checking = true;
    _lastCheckedTime = now;

    // Sidebar button feedback if manually triggered
    const sidebarBtn = document.getElementById('sidebarCheckUpdateBtn');
    const updateIcon = document.getElementById('sidebarUpdateIcon');
    const updateLabel = document.getElementById('sidebarUpdateLabel');
    if (manual && sidebarBtn) {
      if (updateIcon) updateIcon.style.animation = 'lmSpin 0.8s linear infinite';
      if (updateLabel) updateLabel.textContent = 'Checking...';
    }

    if (manual) {
      showNotificationToast('Checking for latest updates...', 'info');
    }

    function resetSidebarBtn() {
      if (sidebarBtn) {
        if (updateIcon) updateIcon.style.animation = '';
        if (updateLabel) updateLabel.textContent = 'Check for Updates';
      }
    }

    try {
      const remoteMeta = await fetchLatestVersionMeta();
      const currentVer = getInstalledVersion();
      const currentCode = Number(currentVer.versionCode) || 1;
      const remoteCode  = Number(remoteMeta && (remoteMeta.apkVersionCode || remoteMeta.versionCode)) || currentCode;
      const currentName = String(currentVer.versionName || '1.0.0');
      const remoteName  = String((remoteMeta && (remoteMeta.apkVersionName || remoteMeta.version)) || currentName);

      // Native Android APK mode
      if (!remoteMeta) {
        if (manual) {
          showNotificationToast('⚠️ Could not connect to update server. Please check your connection.', 'warning');
        }
        return;
      }

      // Notify user subtly when a newer web shell release is active without requiring APK rebuild
      if (remoteMeta && remoteMeta.commit) {
        try {
          const prevWebCommit = localStorage.getItem('lm_last_seen_web_commit');
          if (prevWebCommit && prevWebCommit !== remoteMeta.commit) {
            showNotificationToast('✨ LedgerMate updated to latest web release (' + (remoteMeta.version || remoteMeta.commit.slice(0, 7)) + ')', 'info');
          }
          localStorage.setItem('lm_last_seen_web_commit', remoteMeta.commit);
        } catch (e) {}
      }

      console.log(`[AppUpdate] Installed: v${currentName} (code ${currentCode}), Remote Highest: v${remoteName} (code ${remoteCode})`);

      const hasUpdate = (remoteCode > currentCode) || (remoteCode === currentCode && isSemanticNewer(remoteName, currentName));

      if (hasUpdate) {
        updateSidebarVersionBadge(true);
        if (!manual) {
          // Check snooze cooldown
          const snoozeCode = localStorage.getItem('lm_update_snooze_code');
          const snoozeTime = Number(localStorage.getItem('lm_update_snooze_time') || 0);
          if (snoozeCode === String(remoteCode) && (now - snoozeTime < DISMISS_COOLDOWN_MS)) {
            console.log('[AppUpdate] Update snoozed until cooldown expires.');
            return;
          }
        }
        renderUpdateUI(currentVer, remoteMeta);
      } else {
        updateSidebarVersionBadge(false);
        if (manual) {
          showNotificationToast(`You're on the latest version (v${currentName})`, 'success');
        }
      }
    } catch (e) {
      console.warn('[AppUpdate] Check failed:', e);
      if (manual) {
        showNotificationToast('Check for updates completed.', 'info');
      }
    } finally {
      _checking = false;
      resetSidebarBtn();
    }
  }

  // Expose Globally & Centralize across all modules
  const AppUpdateAPI = {
    checkForUpdates: checkForUpdates,
    getInstalledVersion: getInstalledVersion,
    isNativeAndroid: isNativeAndroid,
    updateSidebarVersionBadge: updateSidebarVersionBadge,
    fetchLatestVersionMeta: fetchLatestVersionMeta,
    showToast: showNotificationToast
  };

  window.LM_AppUpdateService = AppUpdateAPI;
  window.AppUpdateService = AppUpdateAPI;

  function triggerBackgroundUpdateCheck() {
    if (!isNativeAndroid()) return;
    updateSidebarVersionBadge(false);
    checkForUpdates(false);
  }

  function _scheduleIdleUpdateCheck(delayMs) {
    if (!isNativeAndroid()) return;
    setTimeout(() => {
      if (typeof requestIdleCallback === 'function') {
        requestIdleCallback(() => triggerBackgroundUpdateCheck(), { timeout: 3000 });
      } else {
        triggerBackgroundUpdateCheck();
      }
    }, delayMs);
  }

  // Initial badge setup & deferred single mobile update check after interactive paint
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      updateSidebarVersionBadge(false);
      _scheduleIdleUpdateCheck(8000);
    });
  } else {
    updateSidebarVersionBadge(false);
    _scheduleIdleUpdateCheck(8000);
  }

  // Check on app foreground/visibility change (mobile only; cooldown prevents churn)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && isNativeAndroid()) {
      _scheduleIdleUpdateCheck(3000);
    }
  });

})();
