/**
 * LedgerMate – StorePatch.js
 * ─────────────────────────────────────────────────────────────
 * Monkey-patches Common.js's `put` and `getAll` functions to
 * automatically scope every record to the current user's profile.
 *
 * Load order: Auth/*.js  →  Common.js  →  StorePatch.js  →  rest
 *
 * STRATEGY
 *  • getAll(store)  → filters results where record.profile matches
 *                     current user ID (or record has no profile field
 *                     yet, i.e. pre-migration legacy data).
 *  • put(store,obj) → auto-injects profile = currentUserId before save.
 *  • Admin users    → bypass filter to see ALL records.
 *  • Shared stores  → excluded from isolation (dropdowns only).
 * ─────────────────────────────────────────────────────────────
 */
(function () {
  'use strict';

  /* Stores that get profile-scoped */
  const USER_DATA_STORES = new Set([
    'transactions', 'budgets', 'loans', 'reminders',
    'savings', 'investments', 'recurringTransactions',
    'audit_logs', 'auditLog',
    'trips', 'trip_routes', 'credentials',
    'notes', 'note_versions', 'note_attachments', 'note_folders',
    'emi_loans', 'net_worth_snapshots', 'allocation_targets', 'sip_plan',
    'essentials_settings', 'savings_goals',   /* user-specific config & goals */
    'subscriptions',                           /* subscription tracker */
    'fd_rd', 'tx_templates', 'credit_cards',   /* FD/RD + transaction templates + credit cards */
    'vehicles',                                /* Bike & vehicle tracking */
    'receipt_attachments',                     /* Offline receipts vault cache */
    'businesses',                              /* Business Hub profiles */
    'business_transactions',                   /* Business Hub ledger */
    'stock_holdings',                          /* Indian Stock Portfolios */
    'category_rules_store',                    /* Auto categorization rules */
    'bill_splits_store'                        /* Group bill splits */
  ]);

  /* Stores shared between all users (categories, etc.) */
  const SHARED_STORES = new Set(['dropdowns', 'settings', 'users']);

  function getCurrentProfile() {
    return window.LM_Auth?.getCurrentUserId() || 'default';
  }

  function isAdminSession() {
    return window.LM_Auth?.isAdmin?.() === true;
  }

  /* ── Patch installer ────────────────────────────────── */
  function applyPatches() {
    if (typeof window.getAll !== 'function' || typeof window.put !== 'function') {
      setTimeout(applyPatches, 50);
      return;
    }

    /* Avoid double-patching */
    if (window._LM_StorePatchActive) return;

    const _origGetAll = window.getAll;
    const _origPut    = window.put;

    /* ─── Patched getAll ─────────────────────────────── */
    window.getAll = async function patchedGetAll(storeName) {
      /* If DB not ready, return empty array – same as getAll's own null guard */
      if (!window.db) return [];

      let all;
      try {
        all = await _origGetAll(storeName);
      } catch (e) {
        /* DB access failed (e.g. store doesn't exist yet) – degrade gracefully */
        if (e && e.message && e.message.includes('not ready')) return [];
        throw e;
      }

      /* Shared stores pass through untouched */
      if (SHARED_STORES.has(storeName)) return all;
      /* Non-user stores pass through untouched */
      if (!USER_DATA_STORES.has(storeName)) return all;

      const profileId = getCurrentProfile();
      const currentUser = window.LM_Auth?.getCurrentUser?.();
      const username = currentUser?.username;
      const email = currentUser?.email;

      /* Admins see all records */
      if (isAdminSession()) return all;

      /* Guest or default profiles see all records (offline-first backward compatibility) */
      if (!profileId || profileId === 'default' || profileId === 'guest') return all;

      /* Users see their own records + legacy/default/guest records + matching username/email */
      return all.filter(r => {
        if (!r) return false;
        if (!r.profile || r.profile === 'default' || r.profile === 'guest') return true;
        if (r.profile === profileId) return true;
        if (username && r.profile === username) return true;
        if (email && r.profile === email) return true;
        return false;
      });
    };

    /* ─── Patched put ────────────────────────────────── */
    window.put = async function patchedPut(storeName, obj) {
      const isImp = (window.LM_CloudSync && typeof window.LM_CloudSync.isImporting === 'function')
        ? window.LM_CloudSync.isImporting()
        : false;

      if (USER_DATA_STORES.has(storeName) && obj && typeof obj === 'object') {
        const curProfile = getCurrentProfile();
        if (!obj.profile || obj.profile === 'default' || obj.profile === 'guest') {
          if (curProfile && curProfile !== 'default') {
            obj = { ...obj, profile: curProfile };
          } else if (!obj.profile) {
            obj = { ...obj, profile: 'default' };
          }
        }
        if (!isImp) {
          obj = { ...obj, updatedAt: new Date().toISOString() };
        } else if (!obj.updatedAt) {
          obj = { ...obj, updatedAt: new Date().toISOString() };
        }
      }
      const result = await _origPut(storeName, obj);
      if (USER_DATA_STORES.has(storeName) && !isImp) {
        if (obj && obj.id != null && window.LM_CloudSync && typeof window.LM_CloudSync.removeTombstone === 'function') {
          window.LM_CloudSync.removeTombstone(storeName, obj.id);
        }
        /* Persist store dirtiness even while offline so pending edits sync once online/enabled */
        if (window.LM_CloudSync && typeof window.LM_CloudSync.markStorePending === 'function') {
          window.LM_CloudSync.markStorePending(storeName);
        }
        if (window.LM_Bus) {
          LM_Bus.emit('lm:data:changed', { store: storeName });
        }
      }
      return result;
    };

    /* ─── Patched del ────────────────────────────────── */
    const _origDel = window.del;
    if (typeof _origDel === 'function') {
      window.del = async function patchedDel(storeName, key) {
        if (USER_DATA_STORES.has(storeName) && window.LM_CloudSync && typeof window.LM_CloudSync.addTombstone === 'function') {
          window.LM_CloudSync.addTombstone(storeName, key);
        }
        const result = await _origDel(storeName, key);
        if (USER_DATA_STORES.has(storeName) && window.LM_Bus) {
          const isImp = (window.LM_CloudSync && typeof window.LM_CloudSync.isImporting === 'function')
            ? window.LM_CloudSync.isImporting()
            : false;
          if (!isImp) {
            LM_Bus.emit('lm:data:changed', { store: storeName, action: 'delete', key: key });
          }
        }
        return result;
      };
    }

    /* ─── Admin-side selective deletion by profile ──── */
    window.LM_delByProfile = async function(storeName, userId) {
      if (!window.db || !userId) return;
      const targets = (storeName === 'all')
        ? Array.from(window.db.objectStoreNames)
        : [storeName];

      for (const sName of targets) {
        if (!window.db.objectStoreNames.contains(sName)) continue;
        await new Promise((res, rej) => {
          const t   = window.db.transaction(sName, 'readwrite');
          const s   = t.objectStore(sName);
          const req = s.openCursor();
          let deleted = false;
          req.onsuccess = (e) => {
            const cursor = e.target.result;
            if (cursor) {
              if (cursor.value && cursor.value.profile === userId) {
                cursor.delete();
                deleted = true;
              }
              cursor.continue();
            }
          };
          req.onerror = () => rej(req.error);
          t.oncomplete = () => {
            if (deleted && USER_DATA_STORES.has(sName) && window.LM_Bus) {
              LM_Bus.emit('lm:data:changed', { store: sName, action: 'delete_profile', userId: userId });
            }
            res();
          };
          t.onerror = () => rej(t.error);
          t.onabort = () => rej(t.error || new Error('Transaction aborted'));
        });
      }
    };

    console.log('[LM] StorePatch applied – multi-user isolation active with deletion sync.');
    window._LM_StorePatchActive = true;
  }

  /* ── User-scoped localStorage helpers ──────────────── */
  function lsGet(key, fallback = null) {
    const uid   = window.LM_Auth?.getCurrentUserId() || 'default';
    const uKey  = `lm_u_${uid}_${key}`;
    const raw   = localStorage.getItem(uKey) ?? localStorage.getItem(key);
    if (raw === null) return fallback;
    try { return JSON.parse(raw); } catch { return raw; }
  }

  function lsSet(key, value) {
    const uid  = window.LM_Auth?.getCurrentUserId() || 'default';
    const uKey = `lm_u_${uid}_${key}`;
    try { localStorage.setItem(uKey, JSON.stringify(value)); } catch {}
  }

  function lsRemove(key) {
    const uid  = window.LM_Auth?.getCurrentUserId() || 'default';
    localStorage.removeItem(`lm_u_${uid}_${key}`);
    localStorage.removeItem(key); /* also clear legacy key */
  }

  /* Expose scoped LS helpers globally */
  window.LM_lsGet    = lsGet;
  window.LM_lsSet    = lsSet;
  window.LM_lsRemove = lsRemove;

  /* ── Claim unassigned or guest records into an authenticated profile (parallel batched per store) ── */
  window.LM_claimUnassignedRecords = async function claimUnassigned(targetProfile, options) {
    if (!targetProfile || targetProfile === 'default' || targetProfile === 'guest') return 0;
    if (!window.db) return 0;
    const claimMarkerKey = `lm_u_${targetProfile}_claimed_v1`;
    const forceScan = !!(options && options.force);
    try {
      if (!forceScan && localStorage.getItem(claimMarkerKey) === '1') {
        return 0;
      }
    } catch (e) {}

    let claimed = 0;
    const nowIso = new Date().toISOString();
    const activeStores = USER_DATA_STORES.filter(store => window.db.objectStoreNames.contains(store));

    await Promise.all(activeStores.map(async (store) => {
      try {
        const records = await _origGetAll(store);
        const toUpdate = [];
        for (const r of (records || [])) {
          if (r && (!r.profile || r.profile === 'default' || r.profile === 'guest')) {
            toUpdate.push({ ...r, profile: targetProfile, updatedAt: nowIso });
          }
        }
        if (toUpdate.length > 0) {
          if (window.LM_LedgerDB && typeof window.LM_LedgerDB.putBatch === 'function') {
            await window.LM_LedgerDB.putBatch(store, toUpdate);
          } else {
            for (const u of toUpdate) await _origPut(store, u);
          }
          claimed += toUpdate.length;
        }
      } catch (e) {
        console.warn('[StorePatch] Error claiming records in ' + store + ':', e);
      }
    }));

    try { localStorage.setItem(claimMarkerKey, '1'); } catch (e) {}
    return claimed;
  };

  /* ── Kick off once DOM is ready ─────────────────────── */
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', applyPatches);
    } else {
      applyPatches();
    }
  }

  /* Also export for manual call if needed */
  window.LM_applyStorePatch = applyPatches;

})();
