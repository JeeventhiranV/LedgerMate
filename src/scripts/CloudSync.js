/**
 * LedgerMate – CloudSync.js
 * ─────────────────────────────────────────────────────────────
 * Supabase cloud backup + restore.
 * Depends on: _supabase (auth/supabase-config.js, loaded first)
 * Requires:   window.FinalJson, window.fullImportJSONText (Common.js)
 * Exposes:    window.LM_CloudSync
 * ─────────────────────────────────────────────────────────────
 * Save strategy:
 *   • lm:data:changed AppBus event → debounced 4 s save
 *   • Periodic fallback every 60 s while app running
 *   • saveOnLogout() called before state is wiped
 *   • beforeunload → best-effort fire-and-forget
 * ─────────────────────────────────────────────────────────────
 */
(function () {
  'use strict';

  var TABLE = 'ledger_data';
  var _saveTimer = null;
  var _saving    = false;
  var _inFlightSavePromise = null;
  var _inFlightLoadPromise = null;
  var _dirty     = false;
  var _isImporting = false;
  var _needsPushBack = false;
  var _autoSaveStarted = false;
  var _lastAuthToastMs = 0;

  function _activeUidSync() {
    try {
      var uid = (typeof window !== 'undefined' && window.LM_Auth && typeof window.LM_Auth.getCurrentUserId === 'function')
        ? window.LM_Auth.getCurrentUserId()
        : '';
      return (uid && uid !== 'default' && uid !== 'guest') ? String(uid) : '';
    } catch (e) { return ''; }
  }

  function _scopedKey(baseKey) {
    var uid = _activeUidSync();
    return uid ? ('lm_u_' + uid + '_' + baseKey) : baseKey;
  }

  function _notifyAuthRequired(silent) {
    if (typeof window !== 'undefined' && window.LM_Bus) {
      LM_Bus.emit('lm:cloud:failed', {
        reason: 'auth-required',
        message: 'Cloud session expired — please sign in again to sync'
      });
      LM_Bus.emit('lm:sync:error', { reason: 'auth-required' });
    }
    var now = Date.now();
    if (!silent && typeof showToast === 'function' && (now - _lastAuthToastMs > 60000)) {
      _lastAuthToastMs = now;
      showToast('🔐 Cloud Sync paused — please sign in again to sync across devices', 'warning');
    }
  }

  // ── Client Session Identifier (prevents realtime echo loops) ──
  var _clientSessionId = (function () {
    try {
      var sid = sessionStorage.getItem('lm_client_session_id');
      if (!sid) {
        sid = 'client_' + Date.now() + '_' + Math.random().toString(36).substring(2, 9);
        sessionStorage.setItem('lm_client_session_id', sid);
      }
      return sid;
    } catch (e) {
      return 'client_' + Date.now();
    }
  })();

  // ── Persistent Offline Mutation Queue ────────────────────────
  var SYNC_QUEUE_KEY = 'lm_sync_pending_stores';
  function getPendingQueue() {
    try {
      var scoped = localStorage.getItem(_scopedKey(SYNC_QUEUE_KEY));
      var raw = scoped !== null ? scoped : localStorage.getItem(SYNC_QUEUE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (e) { return []; }
  }

  function markStorePending(storeName) {
    try {
      var q = getPendingQueue();
      if (storeName && !q.includes(storeName)) {
        q.push(storeName);
        var json = JSON.stringify(q);
        localStorage.setItem(_scopedKey(SYNC_QUEUE_KEY), json);
        localStorage.setItem(SYNC_QUEUE_KEY, json);
      }
    } catch (e) {}
  }

  function clearPendingQueue() {
    try {
      localStorage.removeItem(_scopedKey(SYNC_QUEUE_KEY));
      localStorage.removeItem(SYNC_QUEUE_KEY);
    } catch (e) {}
  }

  // ── Deletion Tombstone Registry ──────────────────────────────
  var TOMBSTONES_KEY = 'lm_deleted_tombstones_v1';
  function getTombstones() {
    try {
      var scoped = localStorage.getItem(_scopedKey(TOMBSTONES_KEY));
      var raw = scoped !== null ? scoped : localStorage.getItem(TOMBSTONES_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      return [];
    }
  }

  function _saveTombstones(list) {
    var json = JSON.stringify(list);
    localStorage.setItem(_scopedKey(TOMBSTONES_KEY), json);
    localStorage.setItem(TOMBSTONES_KEY, json);
  }

  function addTombstone(store, id) {
    if (!store || id == null) return;
    try {
      var list = getTombstones();
      list = list.filter(function (t) { return !(t.store === store && String(t.id) === String(id)); });
      list.push({
        store: store,
        id: String(id),
        deletedAt: new Date().toISOString()
      });
      // Keep up to 30 days of tombstones or max 2500 records
      var cutoff = Date.now() - (30 * 24 * 60 * 60 * 1000);
      list = list.filter(function (t) {
        return new Date(t.deletedAt).getTime() > cutoff;
      }).slice(-2500);
      _saveTombstones(list);
      markStorePending(store);
      console.log('[CloudSync] 🪦 Added tombstone for ' + store + ':' + id);
    } catch (e) {
      console.warn('[CloudSync] Failed to add tombstone:', e);
    }
  }

  function removeTombstone(store, id) {
    if (!store || id == null) return;
    try {
      var list = getTombstones();
      var next = list.filter(function (t) { return !(t.store === store && String(t.id) === String(id)); });
      if (next.length !== list.length) {
        _saveTombstones(next);
      }
    } catch (e) {}
  }

  function mergeTombstones(remoteTombstones) {
    if (!Array.isArray(remoteTombstones) || !remoteTombstones.length) return;
    try {
      var local = getTombstones();
      var map = new Map();
      local.forEach(function (t) { map.set(t.store + ':::' + t.id, t); });
      remoteTombstones.forEach(function (rt) {
        if (!rt || !rt.store || rt.id == null) return;
        var k = rt.store + ':::' + rt.id;
        var existing = map.get(k);
        if (!existing || new Date(rt.deletedAt) > new Date(existing.deletedAt)) {
          map.set(k, rt);
        }
      });
      var cutoff = Date.now() - (30 * 24 * 60 * 60 * 1000);
      var merged = Array.from(map.values()).filter(function (t) {
        return new Date(t.deletedAt).getTime() > cutoff;
      }).slice(-2500);
      _saveTombstones(merged);
    } catch (e) {}
  }

  // ── Sync Mode (Cloud vs Offline) ───────────────────────────
  function getSyncMode() {
    try {
      var scoped = localStorage.getItem(_scopedKey('sync_mode'));
      if (scoped === 'offline' || scoped === 'cloud') return scoped;
      var saved = localStorage.getItem('lm_sync_mode');
      if (saved === 'offline' || saved === 'cloud') return saved;
      if (window.state && window.state.settings && window.state.settings.syncMode) {
        return window.state.settings.syncMode;
      }
    } catch (e) {}
    return 'cloud';
  }

  function setSyncMode(mode) {
    var validMode = (mode === 'offline') ? 'offline' : 'cloud';
    try {
      localStorage.setItem(_scopedKey('sync_mode'), validMode);
      localStorage.setItem('lm_sync_mode', validMode);
      if (window.state && window.state.settings) {
        window.state.settings.syncMode = validMode;
      }
    } catch (e) {}

    console.log('[CloudSync] Sync mode changed to:', validMode);
    if (validMode === 'cloud') {
      if (!_autoSaveStarted) startAutoSave(60000);
      // Mark local data pending so local changes created while offline are never skipped
      _dirty = true;
    }

    if (window.LM_Bus) {
      window.LM_Bus.emit('lm:sync:mode-changed', { mode: validMode });
    }

    if (validMode === 'cloud' && _isNetworkOnline() && window.LM_DB_READY) {
      syncBidirectional({ forcePull: false });
    }
    return validMode;
  }

  function isOfflineMode() {
    return getSyncMode() === 'offline';
  }

  function _isNetworkOnline() {
    return typeof navigator === 'undefined' || navigator.onLine !== false;
  }

  // ── Supabase user ID (expiry-aware + shared mutex refresh) ──
  function _uid() {
    if (isOfflineMode()) return Promise.resolve(null);
    if (typeof _supabase === 'undefined' || !_supabase || !_supabase.auth) {
      return Promise.resolve(null);
    }
    if (typeof window !== 'undefined' && window.LM_Auth && typeof window.LM_Auth.ensureValidCloudSession === 'function') {
      return window.LM_Auth.ensureValidCloudSession(false).then(function (res) {
        return (res && res.valid && res.userId) ? res.userId : null;
      }).catch(function () { return null; });
    }
    return _supabase.auth.getSession().then(function (r) {
      var session = (r.data && r.data.session) ? r.data.session : null;
      var user = (session && session.user) ? session.user : null;
      var nowSec = Math.floor(Date.now() / 1000);
      var exp = Number((session && session.expires_at) || 0);
      if (user && user.id && (exp === 0 || exp > nowSec + 60)) return user.id;
      if (typeof _supabase.auth.refreshSession === 'function') {
        return _supabase.auth.refreshSession().then(function (rr) {
          return (rr.data && rr.data.session && rr.data.session.user) ? rr.data.session.user.id : null;
        }).catch(function () { return null; });
      }
      return (user && user.id) ? user.id : null;
    }).catch(function () { return null; });
  }

  var _lastPayloadStats = { rawBytes: 0, strippedAttachmentBytes: 0, updatedAt: 0 };

  // ── Capture state snapshot (sync-safe async, strips cloud-backed receipt blobs) ──
  function _snapshot() {
    if (!window.FinalJson) return Promise.resolve(null);
    return Promise.resolve().then(function () {
      return window.FinalJson();
    }).then(function (jsonStr) {
      if (!jsonStr || typeof jsonStr !== 'string') return jsonStr;
      try {
        var strippedBytes = 0;
        var parsed = JSON.parse(jsonStr);
        if (parsed && Array.isArray(parsed.receipt_attachments) && parsed.receipt_attachments.length > 0) {
          parsed.receipt_attachments = parsed.receipt_attachments.map(function (r) {
            if (r && r.dataUrl && (r.cloudSynced || r.fileUrl || r.storagePath)) {
              strippedBytes += String(r.dataUrl).length;
              var copy = Object.assign({}, r);
              delete copy.dataUrl;
              return copy;
            }
            return r;
          });
          jsonStr = JSON.stringify(parsed);
        }
        _lastPayloadStats = {
          rawBytes: jsonStr.length,
          strippedAttachmentBytes: strippedBytes,
          updatedAt: Date.now()
        };
      } catch (e) {}
      return jsonStr;
    });
  }

  // ── Native Gzip Compression Helper ──────────────────────────
  function isE2EEEnabled() {
    try { return localStorage.getItem(_scopedKey('cloud_e2ee_enabled')) === '1'; } catch (e) { return false; }
  }

  function isE2EEUnlocked() {
    return !!(typeof window !== 'undefined' && window.LM_MasterCrypto && typeof window.LM_MasterCrypto.isUnlocked === 'function' && window.LM_MasterCrypto.isUnlocked());
  }

  async function enableE2EE(passphrase) {
    if (!passphrase || !window.LM_MasterCrypto || typeof window.LM_MasterCrypto.initMasterKey !== 'function') {
      throw new Error('MasterCrypto engine unavailable or passphrase empty');
    }
    var res = await window.LM_MasterCrypto.initMasterKey(passphrase);
    if (!res || !res.success) throw new Error('Failed to initialize encryption key');
    try {
      localStorage.setItem(_scopedKey('cloud_e2ee_enabled'), '1');
      if (res.salt) localStorage.setItem(_scopedKey('cloud_e2ee_salt'), res.salt);
      if (typeof window.LM_MasterCrypto.encryptText === 'function') {
        var verifierPkg = await window.LM_MasterCrypto.encryptText('LM_E2EE_VERIFIER_V1');
        localStorage.setItem(_scopedKey('cloud_e2ee_verifier'), JSON.stringify(verifierPkg));
      }
    } catch (e) {}
    _dirty = true;
    return res;
  }

  async function unlockE2EE(passphrase, explicitSalt) {
    if (!passphrase || !window.LM_MasterCrypto || typeof window.LM_MasterCrypto.initMasterKey !== 'function') {
      return false;
    }
    var salt = explicitSalt || '';
    try { if (!salt) salt = localStorage.getItem(_scopedKey('cloud_e2ee_salt')) || ''; } catch (e) {}
    var res = await window.LM_MasterCrypto.initMasterKey(passphrase, salt || undefined);
    if (!res || !res.success) return false;
    try {
      var verifierRaw = localStorage.getItem(_scopedKey('cloud_e2ee_verifier'));
      if (verifierRaw && typeof window.LM_MasterCrypto.decryptText === 'function') {
        var verifierPkg = JSON.parse(verifierRaw);
        if (!verifierPkg.salt || !salt || verifierPkg.salt === salt) {
          var check = await window.LM_MasterCrypto.decryptText(verifierPkg);
          if (check !== 'LM_E2EE_VERIFIER_V1') {
            window.LM_MasterCrypto.lockVault?.(true);
            return false;
          }
        }
      }
    } catch (e) {
      window.LM_MasterCrypto.lockVault?.(true);
      return false;
    }
    return true;
  }

  async function rotateE2EEPassphrase(oldPassphrase, newPassphrase) {
    if (!newPassphrase || String(newPassphrase).length < 6) {
      throw new Error('New E2EE passphrase must be at least 6 characters.');
    }
    if (isE2EEEnabled() && !isE2EEUnlocked()) {
      var ok = await unlockE2EE(oldPassphrase);
      if (!ok) throw new Error('Current E2EE passphrase is incorrect.');
    }
    var res = await enableE2EE(newPassphrase);
    if (typeof save === 'function') {
      try { await save(); } catch (e) {}
    }
    return res;
  }

  function disableE2EE() {
    try {
      localStorage.removeItem(_scopedKey('cloud_e2ee_enabled'));
    } catch (e) {}
    if (window.LM_MasterCrypto && typeof window.LM_MasterCrypto.lockVault === 'function') {
      window.LM_MasterCrypto.lockVault();
    }
    _dirty = true;
  }

  var _recentConflicts = [];
  function recordConflicts(list) {
    if (!Array.isArray(list) || !list.length) return;
    var map = new Map();
    _recentConflicts.forEach(function (c) { map.set(c.store + '::' + c.id, c); });
    list.forEach(function (c) { map.set(c.store + '::' + c.id, c); });
    _recentConflicts = Array.from(map.values()).slice(0, 50);
    if (window.LM_Bus) window.LM_Bus.emit('lm:sync:conflicts', { count: _recentConflicts.length });
  }

  function getConflicts() {
    return _recentConflicts.slice();
  }

  async function resolveConflict(store, id, choice) {
    var idx = _recentConflicts.findIndex(function (c) { return c.store === store && String(c.id) === String(id); });
    if (idx === -1) return false;
    var c = _recentConflicts[idx];
    var chosen = choice === 'local' ? Object.assign({}, c.localRecord) : Object.assign({}, c.remoteRecord);
    chosen.updatedAt = new Date().toISOString();
    if (typeof window.put === 'function') {
      await window.put(store, chosen);
    }
    _recentConflicts.splice(idx, 1);
    markStorePending(store);
    _dirty = true;
    queueSave(800, store);
    if (typeof window.loadAllFromDB === 'function') {
      try { await window.loadAllFromDB(); } catch (e) {}
    }
    if (typeof window.renderAll === 'function') {
      try { window.renderAll(); } catch (e) {}
    }
    if (window.LM_Bus) window.LM_Bus.emit('lm:sync:conflicts', { count: _recentConflicts.length });
    return true;
  }

  async function compressPayload(jsonStr) {
    // Fail-closed: NEVER downgrade E2EE to plaintext after auto-lock or missing crypto engine
    if (isE2EEEnabled() && (!isE2EEUnlocked() || !window.LM_MasterCrypto || typeof window.LM_MasterCrypto.encryptText !== 'function')) {
      var salt = '';
      try { salt = localStorage.getItem(_scopedKey('cloud_e2ee_salt')) || ''; } catch (e) {}
      if (window.LM_Bus) window.LM_Bus.emit('lm:sync:e2ee-locked', { salt: salt, reason: 'upload-blocked' });
      var lockErr = new Error('Cloud E2EE vault is locked. Unlock your passphrase to sync encrypted data.');
      lockErr.code = 'E2EE_LOCKED';
      throw lockErr;
    }

    if (typeof CompressionStream === 'undefined') {
      if (isE2EEEnabled()) {
        var rawEnc = await window.LM_MasterCrypto.encryptText(String(jsonStr || '{}'));
        return {
          _compressed: false,
          _e2ee: true,
          _format: 'raw-aes-gcm-v1',
          _v: 3,
          salt: rawEnc.salt,
          iv: rawEnc.iv,
          data: rawEnc.data,
          _clientId: _clientSessionId,
          _tombstones: getTombstones()
        };
      }
      try {
        var obj = JSON.parse(jsonStr);
        if (obj && typeof obj === 'object') {
          obj._clientId = _clientSessionId;
          obj._tombstones = getTombstones();
        }
        return obj;
      } catch { return jsonStr; }
    }
    try {
      const stream = new Blob([jsonStr]).stream().pipeThrough(new CompressionStream('gzip'));
      const buffer = await new Response(stream).arrayBuffer();
      const bytes = new Uint8Array(buffer);
      let binary = '';
      for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      var b64 = btoa(binary);

      // Zero-Knowledge AES-256-GCM encryption via MasterCrypto (mandatory when enabled)
      if (isE2EEEnabled()) {
        var encPkg = await window.LM_MasterCrypto.encryptText(b64);
        return {
          _compressed: true,
          _e2ee: true,
          _format: 'gzip-aes-gcm-v1',
          _v: 3,
          salt: encPkg.salt,
          iv: encPkg.iv,
          data: encPkg.data,
          _clientId: _clientSessionId,
          _tombstones: getTombstones()
        };
      }

      return {
        _compressed: true,
        _format: 'gzip-b64',
        _v: 2,
        _clientId: _clientSessionId,
        _tombstones: getTombstones(),
        payload: b64
      };
    } catch (e) {
      if (e && e.code === 'E2EE_LOCKED') throw e;
      if (isE2EEEnabled()) {
        var encErr = new Error('E2EE encryption failed — plaintext fallback blocked.');
        encErr.code = 'E2EE_LOCKED';
        throw encErr;
      }
      console.warn('[CloudSync] Gzip compression fallback to raw json:', e);
      try { return JSON.parse(jsonStr); } catch { return jsonStr; }
    }
  }

  async function decompressPayload(remoteData) {
    if (!remoteData) return null;
    if (typeof remoteData === 'object' && remoteData._e2ee && remoteData.data && remoteData.iv) {
      if (!window.LM_MasterCrypto || !window.LM_MasterCrypto.isUnlocked || !window.LM_MasterCrypto.isUnlocked()) {
        if (remoteData.salt) {
          try { localStorage.setItem(_scopedKey('cloud_e2ee_salt'), remoteData.salt); } catch (e) {}
        }
        if (window.LM_Bus) window.LM_Bus.emit('lm:sync:e2ee-locked', { salt: remoteData.salt || '' });
        return { _e2eeLocked: true, salt: remoteData.salt || '' };
      }
      var decryptedText = await window.LM_MasterCrypto.decryptText(remoteData);
      if (!decryptedText || decryptedText === '[Locked Vault Record]' || decryptedText === '[Decryption Error]') {
        return { _e2eeLocked: true, salt: remoteData.salt || '', error: decryptedText };
      }
      if (remoteData._compressed === false || remoteData._format === 'raw-aes-gcm-v1') {
        try { return JSON.parse(decryptedText); } catch { return null; }
      }
      remoteData = {
        _compressed: true,
        _format: 'gzip-b64',
        _clientId: remoteData._clientId,
        _tombstones: remoteData._tombstones,
        payload: decryptedText
      };
    }
    if (typeof remoteData === 'object' && remoteData._compressed && remoteData.payload) {
      if (typeof DecompressionStream === 'undefined') {
        console.warn('[CloudSync] DecompressionStream unavailable in this browser');
        return null;
      }
      try {
        const binary = atob(remoteData.payload);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
          bytes[i] = binary.charCodeAt(i);
        }
        const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
        const text = await new Response(stream).text();
        const parsed = JSON.parse(text);
        if (parsed && typeof parsed === 'object') {
          if (remoteData._clientId && !parsed._clientId) parsed._clientId = remoteData._clientId;
          if (remoteData._tombstones && !parsed._tombstones) parsed._tombstones = remoteData._tombstones;
        }
        return parsed;
      } catch (e) {
        console.error('[CloudSync] Decompression failed:', e);
        return null;
      }
    }
    // Raw uncompressed object (backward compatibility with v1)
    return remoteData;
  }

  function _readSyncMeta() {
    try {
      var uid = _activeUidSync();
      var scopedMs = localStorage.getItem(_scopedKey('last_cloud_sync_time'));
      var scopedIso = localStorage.getItem(_scopedKey('last_synced_remote_updated_at'));
      var scopedRev = localStorage.getItem(_scopedKey('last_synced_rev'));
      var legacyUid = localStorage.getItem('lm_last_synced_uid') || '';
      var canUseLegacy = !uid || !legacyUid || legacyUid === uid;
      var lastMs = Number((scopedMs !== null ? scopedMs : (canUseLegacy ? localStorage.getItem('lm_last_cloud_sync_time') : 0)) || 0);
      var lastIso = (scopedIso !== null ? scopedIso : (canUseLegacy ? localStorage.getItem('lm_last_synced_remote_updated_at') : '')) || '';
      var lastRev = (scopedRev !== null ? scopedRev : (canUseLegacy ? localStorage.getItem('lm_last_synced_rev') : '')) || null;
      return { lastMs: lastMs, lastIso: lastIso, lastRev: lastRev };
    } catch (e) {
      return { lastMs: 0, lastIso: '', lastRev: null };
    }
  }

  function _writeSyncMeta(uid, actualMs, actualIso, rev) {
    try {
      if (uid) localStorage.setItem('lm_last_synced_uid', uid);
      if (actualMs != null) {
        localStorage.setItem(_scopedKey('last_cloud_sync_time'), String(actualMs));
        localStorage.setItem('lm_last_cloud_sync_time', String(actualMs));
      }
      if (actualIso != null) {
        localStorage.setItem(_scopedKey('last_synced_remote_updated_at'), actualIso);
        localStorage.setItem('lm_last_synced_remote_updated_at', actualIso);
      }
      if (rev) {
        localStorage.setItem(_scopedKey('last_synced_rev'), rev);
        localStorage.setItem('lm_last_synced_rev', rev);
      }
    } catch (e) {}
  }

  // ── Delta Store Digests (FNV-1a checksum across all records & timestamps) ──
  function _computeStoreDigest(arr) {
    if (!Array.isArray(arr) || arr.length === 0) return '0';
    var len = arr.length;
    var hash = 0x811c9dc5;
    var maxTs = '';
    for (var i = 0; i < len; i++) {
      var it = arr[i];
      if (!it) continue;
      var ts = String(it.updatedAt || it.modifiedAt || it.createdAt || '');
      if (ts > maxTs) maxTs = ts;
      var token = (it.id != null ? String(it.id) : String(i)) + ':' + ts + ':' + (it.amount != null ? it.amount : '') + '|';
      for (var c = 0; c < token.length; c++) {
        hash ^= token.charCodeAt(c);
        hash = Math.imul(hash, 0x01000193);
      }
    }
    return len + '|' + maxTs + '|' + (hash >>> 0).toString(16);
  }

  function _computePayloadDigests(payloadObj) {
    if (!payloadObj || typeof payloadObj !== 'object') return {};
    var digests = {};
    var stores = [
      'transactions', 'budgets', 'loans', 'reminders', 'savings', 'investments',
      'trips', 'routes', 'notes', 'note_folders', 'note_versions', 'note_attachments',
      'emi_loans', 'net_worth_snapshots', 'allocation_targets', 'sip_plan',
      'savings_goals', 'subscriptions', 'fd_rd', 'tx_templates', 'credit_cards',
      'vehicles', 'businesses', 'business_transactions', 'receipt_attachments',
      'audit_logs', 'recurringTransactions', 'category_rules_store', 'bill_splits_store',
      'stock_portfolios', 'stock_holdings', 'stock_transactions', 'credentials'
    ];
    for (var i = 0; i < stores.length; i++) {
      var st = stores[i];
      if (Array.isArray(payloadObj[st])) {
        digests[st] = _computeStoreDigest(payloadObj[st]);
      }
    }
    return digests;
  }

  function _saveLocalDigests(digests) {
    try {
      if (digests && typeof digests === 'object') {
        localStorage.setItem(_scopedKey('lm_sync_store_digests'), JSON.stringify(digests));
      }
    } catch (e) {}
  }

  function _readLocalDigests() {
    try {
      var raw = localStorage.getItem(_scopedKey('lm_sync_store_digests'));
      return raw ? JSON.parse(raw) : {};
    } catch (e) { return {}; }
  }

  // ── Push a JSON string to Supabase ──────────────────────────
  function _push(jsonStr) {
    if (isOfflineMode() || !_isNetworkOnline()) {
      var offErr = new Error('Device is offline');
      offErr.code = 'OFFLINE';
      return Promise.reject(offErr);
    }
    if (window.LM_Bus) LM_Bus.emit('lm:sync:in-progress');
    return _uid().then(function (uid) {
      if (!uid) {
        var authErr = new Error('Cloud session expired or not signed in to Supabase');
        authErr.code = 'AUTH_REQUIRED';
        throw authErr;
      }
      var rev = 'rev_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
      var computedDigests = {};
      try {
        var parsedForDigest = typeof jsonStr === 'string' ? JSON.parse(jsonStr) : jsonStr;
        computedDigests = _computePayloadDigests(parsedForDigest);
      } catch (e) {}
      return compressPayload(jsonStr).then(function (dataToSave) {
        if (dataToSave && typeof dataToSave === 'object') {
          dataToSave._rev = rev;
          dataToSave._clientId = _clientSessionId;
          dataToSave._tombstones = getTombstones();
          dataToSave._storeDigests = computedDigests;
        }
        var nowIso = new Date().toISOString();
        return _supabase
          .from(TABLE)
          .upsert(
            { user_id: uid, data: dataToSave, updated_at: nowIso },
            { onConflict: 'user_id' }
          )
          .select('updated_at')
          .single()
          .then(function (r) {
            if (r.error) {
              console.warn('[CloudSync] save error:', r.error.message);
              if (typeof showToast === 'function') showToast('☁️ Cloud sync failed — will retry', 'error');
              if (window.LM_Bus) {
                LM_Bus.emit('lm:cloud:failed', { reason: 'upload-failed', message: r.error.message || 'Cloud sync failed — check connection' });
                LM_Bus.emit('lm:sync:error', { error: r.error });
              }
              throw r.error;
            } else {
              console.log('[CloudSync] ✅ saved to cloud (Gzip compressed)');
              var actualIso = (r.data && r.data.updated_at) ? String(r.data.updated_at) : nowIso;
              var actualMs = new Date(actualIso).getTime();
              _writeSyncMeta(uid, actualMs, actualIso, rev);
              _saveLocalDigests(computedDigests);
              clearPendingQueue();
              _dirty = false;
              _needsPushBack = false;
              if (window.LM_Bus) {
                LM_Bus.emit('lm:cloud:saved', { updatedAt: actualIso, rev: rev });
                LM_Bus.emit('lm:sync:success', { updatedAt: actualIso, rev: rev });
              }
              return { success: true, updatedAt: actualIso, rev: rev };
            }
          });
      });
    });
  }

  // ── Public: save current state now ──────────────────────────
  function save() {
    if (isOfflineMode()) {
      return Promise.resolve({ success: false, reason: 'offline' });
    }
    if (!_isNetworkOnline()) {
      _dirty = true;
      return Promise.resolve({ success: false, reason: 'network-offline' });
    }
    if (_saving && _inFlightSavePromise) {
      _dirty = true;
      return _inFlightSavePromise.then(function () {
        if (_dirty && !isOfflineMode() && _isNetworkOnline()) {
          return save();
        }
        return { success: true };
      });
    }
    if (!window.LM_DB_READY) {
      return Promise.resolve({ success: false, reason: 'db-not-ready' });
    }

    _saving = true;
    var retryOnFail = true;

    _inFlightSavePromise = _snapshot()
      .then(function (jsonStr) {
        if (!jsonStr) return { success: false, reason: 'empty-snapshot' };
        return _push(jsonStr);
      })
      .catch(function (e) {
        _dirty = true;
        if (e && e.code === 'AUTH_REQUIRED') {
          retryOnFail = false;
          _notifyAuthRequired(false);
          return { success: false, reason: 'auth-required', error: e };
        }
        console.warn('[CloudSync] save exception:', e && e.message || e);
        if (e && e.code !== 'OFFLINE' && typeof showToast === 'function') {
          showToast('☁️ Cloud sync error — will retry', 'error');
        }
        if (window.LM_Bus) {
          LM_Bus.emit('lm:sync:error', { error: e });
        }
        return { success: false, reason: (e && e.code === 'OFFLINE') ? 'network-offline' : 'upload-failed', error: e };
      })
      .then(function (res) {
        _saving = false;
        _inFlightSavePromise = null;
        if (retryOnFail && _dirty && !isOfflineMode() && _isNetworkOnline()) {
          queueSave(5000);
        }
        return res;
      });
    return _inFlightSavePromise;
  }

  // ── Public: debounced save (call after any mutation) ────────
  function queueSave(ms, storeName) {
    _dirty = true;
    if (storeName) markStorePending(storeName);
    if (window.LM_Bus) LM_Bus.emit('lm:sync:pending', { dirtyCount: getPendingQueue().length });
    clearTimeout(_saveTimer);
    _saveTimer = setTimeout(save, ms != null ? ms : 4000);
  }

  // ── Public: save immediately (used on logout, before wipe) ──
  // Returns a Promise so callers can await it.
  function saveOnLogout() {
    clearTimeout(_saveTimer);
    return save();
  }

  // ── Data stores to wipe before a fresh cloud load ───────────
  var DATA_STORES = [
    'transactions','budgets','loans','reminders','investments','savings',
    'trips','trip_routes','credentials','notes','note_folders',
    'note_attachments','note_versions','audit_logs','emi_loans',
    'net_worth_snapshots','allocation_targets','sip_plan',
    'essentials_settings','savings_goals','subscriptions',
    'fd_rd','tx_templates','users','dropdowns',
    'credit_cards','dashboard_config','recurringTransactions',
    'vehicles','receipt_attachments','businesses','business_transactions',
    'stock_holdings','category_rules_store','bill_splits_store'
  ];

  // Clear all user-data stores so cloud import is always a full replace
  function _clearDataStores() {
    return new Promise(function (resolve) {
      if (!window.db) { resolve(); return; }
      var present = DATA_STORES.filter(function (s) {
        return window.db.objectStoreNames.contains(s);
      });
      if (!present.length) { resolve(); return; }
      try {
        var tx = window.db.transaction(present, 'readwrite');
        present.forEach(function (s) { tx.objectStore(s).clear(); });
        tx.oncomplete = function () { resolve(); };
        tx.onerror    = function () { resolve(); };
      } catch (e) {
        console.warn('[CloudSync] clearDataStores failed:', e && e.message || e);
        resolve();
      }
    });
  }

  // ── SWR (Stale-While-Revalidate) Background Check ────────────
  // Checks remote updated_at column to detect whether cloud state was changed by another session.
  function checkAndSyncBackground(options) {
    if (isOfflineMode() || !_isNetworkOnline()) {
      return Promise.resolve({ synced: false, reason: 'offline' });
    }
    var force = !!(options && options.force);
    return _uid().then(function (uid) {
      if (!uid) {
        _notifyAuthRequired(true);
        return { synced: false, reason: 'no-uid' };
      }
      return _supabase
        .from(TABLE)
        .select('updated_at')
        .eq('user_id', uid)
        .single()
        .then(async function (r) {
          if (r.error) {
            // PGRST116 = 0 rows (new user with no cloud row yet); all other errors are real failures
            if (r.error.code === 'PGRST116') {
              return { synced: false, reason: 'no-remote-data' };
            }
            console.warn('[CloudSync] Remote timestamp check error:', r.error.message || r.error);
            return { synced: false, reason: 'error', error: r.error };
          }
          if (!r.data || !r.data.updated_at) {
            return { synced: false, reason: 'no-remote-data' };
          }
          var remoteUpdatedAtStr = String(r.data.updated_at);
          var remoteMs = new Date(remoteUpdatedAtStr).getTime();
          var meta = _readSyncMeta();
          var lastSyncedMs = meta.lastMs || 0;
          var lastSyncedRemote = meta.lastIso || '';
          if (isNaN(lastSyncedMs) || lastSyncedMs === 0) {
            if (lastSyncedRemote) lastSyncedMs = new Date(lastSyncedRemote).getTime();
          }

          // Timestamps match if parsed milliseconds are equal within 1000ms
          var isSameTimestamp = !isNaN(remoteMs) && !isNaN(lastSyncedMs) && Math.abs(remoteMs - lastSyncedMs) < 1000;
          var hasNewRemoteData = force || (!isSameTimestamp && remoteMs > lastSyncedMs) || (!lastSyncedRemote && !lastSyncedMs);

          if (hasNewRemoteData) {
            console.log('[CloudSync] ☁️ Newer remote cloud state detected (' + remoteUpdatedAtStr + '). Performing sync...');
            var loaded = await load();
            if (loaded) {
              if (typeof window.LM_refreshAllUIAfterSync === 'function') {
                try { await window.LM_refreshAllUIAfterSync({ skipDbReload: true }); } catch (e) {}
              } else {
                if (typeof window.loadAllFromDB === 'function') {
                  try { await window.loadAllFromDB(); } catch(e){}
                }
                if (typeof window.renderAll === 'function') {
                  try { window.renderAll(); } catch(e){}
                }
                if (window.LM_BusinessUI && typeof window.LM_BusinessUI.render === 'function') {
                  try { window.LM_BusinessUI.render(); } catch(e){}
                }
              }
              if (window.LM_Bus) LM_Bus.emit('lm:cloud:synced', { remoteUpdatedAt: remoteUpdatedAtStr });
            }
            return { synced: loaded, reason: 'remote-newer' };
          } else {
            console.log('[CloudSync] ⚡ Local vault is up-to-date with cloud (0 bytes downloaded).');
            return { synced: false, reason: 'already-up-to-date' };
          }
        });
    }).catch(function (e) {
      console.warn('[CloudSync] Background sync check error (using local state):', e && e.message || e);
      return { synced: false, reason: 'error', error: e };
    });
  }

  // ── Public: fetch cloud data and import into IndexedDB ──────
  // Uses non-destructive merge when local un-synced changes exist.
  function load(options) {
    if (isOfflineMode() || !_isNetworkOnline()) {
      console.log('[CloudSync] Offline mode or no internet — skipping cloud load and using local data');
      return Promise.resolve(false);
    }
    if (_inFlightLoadPromise && !(options && options.forceWipe)) {
      return _inFlightLoadPromise;
    }
    if (window.LM_Bus) LM_Bus.emit('lm:sync:in-progress');
    var p = _uid().then(function (uid) {
      if (!uid) {
        _notifyAuthRequired(true);
        return false;
      }
      return _supabase
        .from(TABLE)
        .select('data, updated_at')
        .eq('user_id', uid)
        .single()
        .then(function (r) {
          if (r.error || !r.data || !r.data.data) {
            console.log('[CloudSync] No cloud data — starting fresh');
            return false;
          }
          var ts = r.data.updated_at
            ? new Date(r.data.updated_at).toLocaleString()
            : 'unknown time';
          console.log('[CloudSync] 📥 loading from cloud (saved ' + ts + ')');

          var remoteIso = r.data.updated_at || '';
          var remoteMs = remoteIso ? new Date(remoteIso).getTime() : Date.now();

          return decompressPayload(r.data.data).then(function (payload) {
            if (!payload) {
              console.warn('[CloudSync] Failed to decompress payload, keeping local state');
              return false;
            }
            if (payload._e2eeLocked) {
              console.warn('[CloudSync] Remote cloud backup is E2EE encrypted — awaiting vault passphrase');
              if (window.LM_Bus) LM_Bus.emit('lm:sync:e2ee-locked', { salt: payload.salt || '' });
              return false;
            }

            // Merge remote tombstones so deletions propagate across devices
            if (payload._tombstones) {
              mergeTombstones(payload._tombstones);
            }

            var jsonStr = typeof payload === 'string' ? payload : JSON.stringify(payload);

            _isImporting = true;
            clearTimeout(_saveTimer);

            var hasLocalUnsaved = _dirty || getPendingQueue().length > 0;
            var forceWipe = !!(options && options.forceWipe);
            var preservedLocal = false;

            var executeImport = function () {
              if (forceWipe) {
                return _clearDataStores().then(function () {
                  if (typeof window.fullImportJSONText === 'function') {
                    return window.fullImportJSONText(jsonStr, 'CloudSync');
                  }
                  return window.mergeRestore ? window.mergeRestore(payload) : false;
                });
              } else if (typeof window.mergeRestore === 'function') {
                return window.mergeRestore(payload).then(function (res) {
                  if (res && res.preservedLocalCount > 0) {
                    preservedLocal = true;
                    if (Array.isArray(res.preservedStores)) {
                      res.preservedStores.forEach(function (st) { markStorePending(st); });
                    }
                  }
                  return true;
                });
              } else if (typeof window.fullImportJSONText === 'function') {
                return _clearDataStores().then(function () {
                  return window.fullImportJSONText(jsonStr, 'CloudSync');
                });
              }
              return Promise.resolve(false);
            };

            return Promise.resolve(executeImport()).then(function () {
              _isImporting = false;
              // Record sync metadata ONLY after import finishes successfully
              _writeSyncMeta(uid, remoteMs, remoteIso, payload._rev || null);
              _saveLocalDigests(_computePayloadDigests(payload));
              if (hasLocalUnsaved || preservedLocal) {
                _dirty = true;
                _needsPushBack = true;
                queueSave(2500);
              } else {
                _dirty = false;
                _needsPushBack = false;
                clearPendingQueue();
              }
              if (window.LM_Bus) LM_Bus.emit('lm:sync:success', { updatedAt: remoteIso });
              return true;
            }).catch(function (err) {
              _isImporting = false;
              if (window.LM_Bus) LM_Bus.emit('lm:sync:error', { error: err });
              throw err;
            });
          });
        });
    }).catch(function (e) {
      _isImporting = false;
      console.warn('[CloudSync] load exception (retaining local data):', e && e.message || e);
      if (window.LM_Bus) LM_Bus.emit('lm:sync:error', { error: e });
      return false;
    }).finally(function () {
      if (_inFlightLoadPromise === p) _inFlightLoadPromise = null;
    });
    _inFlightLoadPromise = p;
    return p;
  }

  // ── Safe single-flight mutex for bidirectional sync ──
  var _inFlightBidirectionalPromise = null;

  // ── Public: Safe two-way sync for manual & boot triggers ─
  async function syncBidirectional(options) {
    if (isOfflineMode()) {
      return { success: false, reason: 'offline' };
    }
    if (!_isNetworkOnline()) {
      return { success: false, reason: 'network-offline' };
    }
    if (_inFlightBidirectionalPromise && !(options && options.forcePull)) {
      return _inFlightBidirectionalPromise;
    }
    var runPromise = (async function () {
      var uid = await _uid();
      if (!uid) {
        _notifyAuthRequired(false);
        return { success: false, reason: 'auth-required' };
      }
      var forcePull = !!(options && options.forcePull);
      var hadDirtyBeforePull = _dirty || getPendingQueue().length > 0;
      _needsPushBack = false;

      try {
        // Step 1: Check and non-destructively pull/merge remote updates first
        var checkRes = await checkAndSyncBackground({ force: forcePull });
        var pulled = !!(checkRes && checkRes.synced);
        var shouldPush = hadDirtyBeforePull || _dirty || _needsPushBack || getPendingQueue().length > 0 || (checkRes && checkRes.reason === 'no-remote-data');

        // Step 2: Push merged/local changes whenever local is dirty, had pending stores, preserved newer records, or remote had no row yet
        if (shouldPush) {
          var pushRes = await save();
          if (!pushRes || pushRes.success === false) {
            return {
              success: false,
              pulled: pulled,
              pushed: false,
              reason: (pushRes && pushRes.reason) || 'push-failed',
              error: pushRes && pushRes.error
            };
          }
          return { success: true, pulled: pulled, pushed: true };
        }

        if (pulled) {
          return { success: true, pulled: true, pushed: false };
        }
        return { success: true, pulled: false, pushed: false, message: 'Already up to date' };
      } catch (e) {
        console.warn('[CloudSync] syncBidirectional error:', e);
        return { success: false, reason: 'error', error: e };
      }
    })();

    _inFlightBidirectionalPromise = runPromise;
    try {
      return await runPromise;
    } finally {
      if (_inFlightBidirectionalPromise === runPromise) {
        _inFlightBidirectionalPromise = null;
      }
    }
  }

  // ── Public: start AppBus hook + periodic + beforeunload ─────
  function startAutoSave(intervalMs) {
    if (_autoSaveStarted) return;
    _autoSaveStarted = true;

    // React to every data-changed event (1.5 s debounce) and persist store name even offline
    if (window.LM_Bus) {
      LM_Bus.on('lm:data:changed', function (ev) {
        if (_isImporting) return;
        var storeName = ev && (ev.store || ev.source) ? String(ev.store || ev.source) : null;
        if (storeName) markStorePending(storeName);
        _dirty = true;
        if (!isOfflineMode()) queueSave(1500, storeName);
      });
      LM_Bus.on('lm:sync:mode-changed', function (ev) {
        if (ev && ev.mode === 'cloud') {
          _initRealtime();
        } else if (_realtimeChannel && typeof _supabase !== 'undefined' && _supabase) {
          try { _supabase.removeChannel(_realtimeChannel); _realtimeChannel = null; } catch (e) {}
        }
      });
      LM_Bus.on('lm:auth:cloud-status', function (ev) {
        if (ev && ev.valid && !isOfflineMode() && window.LM_DB_READY && (_dirty || getPendingQueue().length > 0)) {
          if (_isNetworkOnline()) {
            syncBidirectional({ forcePull: false });
          }
        }
      });
    }

    // Periodic fallback (saves local changes if dirty)
    setInterval(function () {
      if (window.LM_DB_READY && _dirty && !_isImporting && !isOfflineMode() && _isNetworkOnline()) save();
    }, intervalMs || 60000);

    // Periodic remote check (checks if another device logged an entry) every 30s
    setInterval(function () {
      if (window.LM_DB_READY && !isOfflineMode() && _isNetworkOnline() && typeof document !== 'undefined' && document.visibilityState === 'visible') {
        checkAndSyncBackground();
      }
    }, 30000);

    // Save when tab becomes hidden (switch tabs, reload, close).
    // Auto-check remote when tab becomes visible (user unlocks phone / returns to tab)
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'hidden' && window.LM_DB_READY && _dirty && !_isImporting && !isOfflineMode() && _isNetworkOnline()) {
          save();
        } else if (document.visibilityState === 'visible' && window.LM_DB_READY && !isOfflineMode() && _isNetworkOnline()) {
          checkAndSyncBackground();
          _initRealtime();
        }
      });
    }

    // Check remote when window gains focus
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', function () {
        if (window.LM_DB_READY && !isOfflineMode() && _isNetworkOnline()) {
          checkAndSyncBackground();
        }
      });

      // React to online recovery
      window.addEventListener('online', function() {
        console.log('[CloudSync] 🌐 Connection restored (online)');
        if (!isOfflineMode() && window.LM_DB_READY) {
          checkAndSyncBackground();
          _initRealtime();
          if (_dirty && !_isImporting) save();
        }
      });

      // Best-effort flush on tab close / pagehide
      var _flushBeforeUnload = function () {
        if (window.LM_DB_READY && (_dirty || getPendingQueue().length > 0) && !_isImporting && !isOfflineMode() && _isNetworkOnline()) {
          save();
        }
      };
      window.addEventListener('pagehide', _flushBeforeUnload);
      window.addEventListener('beforeunload', _flushBeforeUnload);
    }

    // ── Supabase Realtime Channel Subscription ───────────────
    var _realtimeChannel = null;
    function _initRealtime() {
      if (isOfflineMode() || typeof _supabase === 'undefined' || !_supabase || typeof _supabase.channel !== 'function') return;
      _uid().then(function (uid) {
        if (!uid || isOfflineMode()) return;
        try {
          if (_realtimeChannel) _supabase.removeChannel(_realtimeChannel);
          _realtimeChannel = _supabase
            .channel('ledger_data_changes_' + uid)
            .on(
              'postgres_changes',
              { event: '*', schema: 'public', table: TABLE, filter: 'user_id=eq.' + uid },
              function (payload) {
                if (_saving || _isImporting || isOfflineMode()) return;
                // Fast check: if payload has _clientId matching our current tab session, ignore self-echo
                if (payload && payload.new && payload.new.data) {
                  var remoteRaw = payload.new.data;
                  if (remoteRaw._clientId && remoteRaw._clientId === _clientSessionId) {
                    return;
                  }
                }
                var evIso = payload && payload.new && payload.new.updated_at ? String(payload.new.updated_at) : '';
                var evMs = evIso ? new Date(evIso).getTime() : 0;
                var lastSyncedMs = _readSyncMeta().lastMs || 0;
                if (evMs && lastSyncedMs && Math.abs(evMs - lastSyncedMs) < 1000) {
                  // Echo of this client's own save — ignore silently
                  return;
                }
                console.log('[CloudSync] ⚡ Realtime update received from cloud:', payload);
                if (window.LM_Bus) {
                  LM_Bus.emit('lm:cloud:remote-update', payload);
                }
                if (typeof showToast === 'function') {
                  showToast('☁️ Synced updates from another device', 'info');
                }
                load().then(async function(ok) {
                  if (ok) {
                    if (typeof window.LM_refreshAllUIAfterSync === 'function') {
                      try { await window.LM_refreshAllUIAfterSync(); } catch (e) {}
                    } else {
                      if (typeof window.loadAllFromDB === 'function') {
                        try { await window.loadAllFromDB(); } catch(e){}
                      }
                      if (typeof window.renderAll === 'function') {
                        try { window.renderAll(); } catch(e){}
                      }
                      if (window.LM_BusinessUI && typeof window.LM_BusinessUI.render === 'function') {
                        try { window.LM_BusinessUI.render(); } catch(e){}
                      }
                    }
                    if (window.LM_Bus) LM_Bus.emit('lm:cloud:synced');
                  }
                });
              }
            )
            .subscribe(function (status) {
              if (status === 'SUBSCRIBED') {
                console.log('[CloudSync] ⚡ Supabase Realtime live sync connected');
              }
            });
        } catch (err) {
          console.warn('[CloudSync] Realtime subscribe error:', err);
        }
      });
    }

    if (!isOfflineMode()) {
      _initRealtime();
    }

    // Flush any pending offline queue on boot
    if (getPendingQueue().length > 0 && _isNetworkOnline() && !isOfflineMode()) {
      console.log('[CloudSync] 🔄 Uncommitted mutations found in offline queue (' + getPendingQueue().length + ' stores) — scheduling sync');
      _dirty = true;
      setTimeout(function () {
        if (!isOfflineMode() && _isNetworkOnline()) {
          syncBidirectional({ forcePull: false });
        }
      }, 1500);
    }

    console.log('[CloudSync] 🔄 auto-save & realtime sync initialized (Mode: ' + getSyncMode() + ')');
  }

  // ── Expose ───────────────────────────────────────────────────
  window.LM_CloudSync = {
    save                   : save,
    load                   : load,
    checkAndSyncBackground : checkAndSyncBackground,
    syncBidirectional      : syncBidirectional,
    isImporting            : function () { return _isImporting; },
    isDirty                : function () { return _dirty || getPendingQueue().length > 0; },
    queueSave              : queueSave,
    saveOnLogout           : saveOnLogout,
    startAutoSave          : startAutoSave,
    getSyncMode            : getSyncMode,
    setSyncMode            : setSyncMode,
    isOfflineMode          : isOfflineMode,
    addTombstone           : addTombstone,
    removeTombstone        : removeTombstone,
    getTombstones          : getTombstones,
    mergeTombstones        : mergeTombstones,
    markStorePending       : markStorePending,
    clearPendingQueue      : clearPendingQueue,
    getPendingQueue        : getPendingQueue,
    isE2EEEnabled          : isE2EEEnabled,
    isE2EEUnlocked         : isE2EEUnlocked,
    enableE2EE             : enableE2EE,
    unlockE2EE             : unlockE2EE,
    rotateE2EEPassphrase   : rotateE2EEPassphrase,
    disableE2EE            : disableE2EE,
    getConflicts           : getConflicts,
    recordConflicts        : recordConflicts,
    resolveConflict        : resolveConflict,
    getStoreDigests        : _readLocalDigests,
    computePayloadDigests  : _computePayloadDigests,
    compressPayload        : compressPayload,
    decompressPayload      : decompressPayload,
    getLastPayloadStats    : function () { return Object.assign({}, _lastPayloadStats); },
    getClientSessionId     : function () { return _clientSessionId; },
    getSyncStats           : function () {
      var meta = _readSyncMeta();
      return {
        mode: getSyncMode(),
        isDirty: _dirty || getPendingQueue().length > 0,
        pendingStores: getPendingQueue(),
        lastSyncMs: meta.lastMs || 0,
        lastRemoteIso: meta.lastIso || null,
        lastRev: meta.lastRev || null,
        tombstoneCount: getTombstones().length,
        e2eeEnabled: isE2EEEnabled(),
        e2eeUnlocked: isE2EEUnlocked(),
        conflictCount: _recentConflicts.length,
        sessionId: _clientSessionId
      };
    }
  };

}());
