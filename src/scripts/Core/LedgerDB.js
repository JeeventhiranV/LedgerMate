/**
 * LedgerMate – Core IndexedDB Storage Engine (LedgerDB.js)
 * ─────────────────────────────────────────────────────────────────────────────
 * Provides enterprise-grade IndexedDB access, automatic schema versioning,
 * store creation, indexes, and async transaction wrappers.
 *
 * Exposes:
 *  - window.LM_LedgerDB
 *  - window.openDB, window.getAll, window.put, window.del, window.tx, window.LM_resetDB, window.db
 * ─────────────────────────────────────────────────────────────────────────────
 */

(function (global) {
  'use strict';

  var DB_NAME = 'ledgermate_db';
  var DB_VERSION = 21;
  var db = null;

  var ALL_STORES = [
    { name: 'transactions', options: { keyPath: 'id', autoIncrement: true }, indexes: ['date', 'profile'] },
    { name: 'budgets', options: { keyPath: 'id', autoIncrement: true }, indexes: ['profile'] },
    { name: 'loans', options: { keyPath: 'id', autoIncrement: true }, indexes: ['profile', 'dueDate'] },
    { name: 'reminders', options: { keyPath: 'id', autoIncrement: true }, indexes: ['profile', 'date'] },
    { name: 'dropdowns', options: { keyPath: 'id', autoIncrement: true } },
    { name: 'settings', options: { keyPath: 'key' } },
    { name: 'users', options: { keyPath: 'id', autoIncrement: true } },
    { name: 'savings', options: { keyPath: 'id', autoIncrement: true }, indexes: ['profile'] },
    { name: 'investments', options: { keyPath: 'id', autoIncrement: true }, indexes: ['profile'] },
    { name: 'recurringTransactions', options: { keyPath: 'id', autoIncrement: true }, indexes: ['profile'] },
    { name: 'auditLog', options: { keyPath: 'id', autoIncrement: true }, indexes: ['profile', 'timestamp'] },
    { name: 'trips', options: { keyPath: 'id', autoIncrement: true } },
    { name: 'trip_routes', options: { keyPath: 'id', autoIncrement: true }, indexes: ['tripId'] },
    { name: 'credentials', options: { keyPath: 'id', autoIncrement: true } },
    { name: 'audit_logs', options: { keyPath: 'id', autoIncrement: true }, indexes: ['profile', 'timestamp'] },
    { name: 'notes', options: { keyPath: 'id', autoIncrement: true }, indexes: ['title', 'folderId', 'pinned', 'modified'] },
    { name: 'note_versions', options: { keyPath: 'id', autoIncrement: true }, indexes: ['noteId', 'timestamp'] },
    { name: 'note_attachments', options: { keyPath: 'id', autoIncrement: true }, indexes: ['noteId'] },
    { name: 'note_folders', options: { keyPath: 'id', autoIncrement: true }, indexes: ['parentId'] },
    { name: 'emi_loans', options: { keyPath: 'id', autoIncrement: true } },
    { name: 'net_worth_snapshots', options: { keyPath: 'id', autoIncrement: true }, indexes: ['date'] },
    { name: 'allocation_targets', options: { keyPath: 'id' } },
    { name: 'sip_plan', options: { keyPath: 'id', autoIncrement: true } },
    { name: 'essentials_settings', options: { keyPath: 'id', autoIncrement: true }, indexes: ['key', 'profile'] },
    { name: 'savings_goals', options: { keyPath: 'id', autoIncrement: true }, indexes: ['profile', 'targetDate'] },
    { name: 'subscriptions', options: { keyPath: 'id', autoIncrement: true }, indexes: ['profile'] },
    { name: 'fd_rd', options: { keyPath: 'id', autoIncrement: true }, indexes: ['profile'] },
    { name: 'tx_templates', options: { keyPath: 'id', autoIncrement: true }, indexes: ['profile'] },
    { name: 'dashboard_config', options: { keyPath: 'id' } },
    { name: 'credit_cards', options: { keyPath: 'id' }, indexes: ['profile', 'statement_day', 'due_day'] },
    { name: 'vehicles', options: { keyPath: 'id' }, indexes: ['profile', 'regNumber', 'type'] },
    { name: 'receipt_attachments', options: { keyPath: 'id' }, indexes: ['userId', 'transactionId', 'profile'] },
    { name: 'businesses', options: { keyPath: 'id' }, indexes: ['profile', 'name', 'category'] },
    { name: 'business_transactions', options: { keyPath: 'id' }, indexes: ['profile', 'businessId', 'type', 'date', 'partyName', 'paymentStatus'] },
    { name: 'stock_holdings', options: { keyPath: 'id' }, indexes: ['profile'] },
    { name: 'category_rules_store', options: { keyPath: 'id' }, indexes: ['profile'] },
    { name: 'bill_splits_store', options: { keyPath: 'id' }, indexes: ['profile'] }
  ];

  var _openPromise = null;

  function _clearDbRefs() {
    db = null;
    global.db = null;
    global.LM_DB_READY = false;
    _openPromise = null;
  }

  function openDB() {
    if (db) return Promise.resolve(db);
    if (global.db) {
      db = global.db;
      return Promise.resolve(db);
    }
    if (_openPromise) return _openPromise;

    _openPromise = new Promise(function (resolve, reject) {
      if (typeof indexedDB === 'undefined') {
        _openPromise = null;
        resolve(null);
        return;
      }

      var settled = false;
      var openTimer = setTimeout(function () {
        if (settled) return;
        settled = true;
        _openPromise = null;
        console.error('[LedgerDB] IndexedDB open timed out (blocked or storage stall).');
        reject(new Error('[LM] IndexedDB open timeout'));
      }, 4500);

      var req = indexedDB.open(DB_NAME, DB_VERSION);

      req.onerror = function (e) {
        if (settled) return;
        settled = true;
        clearTimeout(openTimer);
        _openPromise = null;
        console.error('❌ IndexedDB error:', e.target.error);
        if (typeof global.showToast === 'function') {
          global.showToast('❌ DB error: ' + (e.target.error ? e.target.error.message : e.target.error), 'error');
        }
        reject(e.target.error);
      };

      req.onblocked = function () {
        console.warn('[LedgerDB] Database upgrade blocked by another open tab/connection.');
        try { if (db) db.close(); } catch (_) {}
        _clearDbRefs();
      };

      req.onsuccess = function (e) {
        if (settled) {
          try { if (e.target.result) e.target.result.close(); } catch (_) {}
          return;
        }
        settled = true;
        clearTimeout(openTimer);
        db = e.target.result;
        global.db = db;
        global.LM_DB_READY = true;
        _openPromise = null;
        db.onversionchange = function () {
          try { if (db) db.close(); } catch (_) {}
          _clearDbRefs();
        };
        db.onclose = function () {
          _clearDbRefs();
        };
        db.onerror = function (err) {
          console.error('DB runtime error:', err.target ? err.target.error : err);
        };
        resolve(db);
      };

      req.onupgradeneeded = function (e) {
        var d = e.target.result;
        console.log('⚙️ Upgrading DB schema to v' + DB_VERSION + '...');
        if (typeof global.showToast === 'function') {
          global.showToast('⚙️ Upgrading database schema...', 'info');
        }

        var ensureStore = function (name, options, indexes) {
          var store;
          if (!d.objectStoreNames.contains(name)) {
            store = d.createObjectStore(name, options);
            console.log('🆕 Created store: ' + name);
          } else {
            store = e.currentTarget.transaction.objectStore(name);
          }
          if (indexes && Array.isArray(indexes)) {
            indexes.forEach(function (idx) {
              if (!store.indexNames.contains(idx)) {
                store.createIndex(idx, idx);
                console.log("📌 Added index '" + idx + "' in " + name);
              }
            });
          }
          return store;
        };

        ALL_STORES.forEach(function (def) {
          ensureStore(def.name, def.options, def.indexes || []);
        });

        console.log('✅ DB schema upgrade complete');
      };
    });
    return _openPromise;
  }

  function LM_resetDB() {
    try {
      if (db) { db.close(); }
    } catch (e) {}
    _clearDbRefs();
  }

  function _ensureDB() {
    var targetDb = db || global.db;
    if (targetDb) return Promise.resolve(targetDb);
    if (typeof indexedDB === 'undefined') {
      return Promise.reject(new Error('[LM] IndexedDB not ready'));
    }
    return openDB().then(function (opened) {
      var ready = opened || db || global.db;
      if (!ready) throw new Error('[LM] IndexedDB not ready');
      return ready;
    });
  }

  function tx(store, mode) {
    mode = mode || 'readonly';
    var targetDb = db || global.db;
    if (!targetDb) throw new Error('[LM] IndexedDB not ready – openDB() not yet called');
    return targetDb.transaction(store, mode).objectStore(store);
  }

  function get(storeName, key) {
    if (key === undefined || key === null) return Promise.resolve(null);
    return _ensureDB().then(function (targetDb) {
      return new Promise(function (res, rej) {
        try {
          var store = targetDb.transaction(storeName, 'readonly').objectStore(storeName);
          var req = store.get(key);
          req.onsuccess = function () { res(req.result || null); };
          req.onerror = function () { rej(req.error); };
        } catch (e) { rej(e); }
      });
    }).catch(function () { return null; });
  }

  function getAll(storeName) {
    return _ensureDB().then(function (targetDb) {
      return new Promise(function (res, rej) {
        try {
          var store = targetDb.transaction(storeName, 'readonly').objectStore(storeName);
          var req = store.getAll();
          req.onsuccess = function () { res(req.result || []); };
          req.onerror = function () { rej(req.error); };
        } catch (e) { rej(e); }
      });
    }).catch(function () { return []; });
  }

  function put(storeName, obj) {
    return _ensureDB().then(function (targetDb) {
      return new Promise(function (res, rej) {
        try {
          var t = targetDb.transaction(storeName, 'readwrite');
          var s = t.objectStore(storeName);
          var req = s.put(obj);
          var resultVal;
          req.onsuccess = function () { resultVal = req.result; };
          req.onerror = function () { rej(req.error); };
          t.oncomplete = function () { res(resultVal); };
          t.onerror = function () { rej(t.error); };
          t.onabort = function () { rej(t.error || new Error('[LM] IndexedDB transaction aborted')); };
        } catch (e) { rej(e); }
      });
    });
  }

  function del(storeName, key) {
    return _ensureDB().then(function (targetDb) {
      return new Promise(function (res, rej) {
        try {
          var t = targetDb.transaction(storeName, 'readwrite');
          var s = t.objectStore(storeName);
          var req = s.delete(key);
          req.onerror = function () { rej(req.error); };
          t.oncomplete = function () { res(); };
          t.onerror = function () { rej(t.error); };
          t.onabort = function () { rej(t.error || new Error('[LM] IndexedDB transaction aborted')); };
        } catch (e) { rej(e); }
      });
    });
  }

  function clearStore(storeName) {
    return _ensureDB().then(function (targetDb) {
      return new Promise(function (res, rej) {
        try {
          var t = targetDb.transaction(storeName, 'readwrite');
          var s = t.objectStore(storeName);
          var req = s.clear();
          req.onerror = function () { rej(req.error); };
          t.oncomplete = function () { res(); };
          t.onerror = function () { rej(t.error); };
          t.onabort = function () { rej(t.error || new Error('[LM] IndexedDB transaction aborted')); };
        } catch (e) { rej(e); }
      });
    });
  }

  function putBatch(storeName, items) {
    if (!Array.isArray(items) || items.length === 0) return Promise.resolve(0);
    return _ensureDB().then(function (targetDb) {
      return new Promise(function (res, rej) {
        try {
          var t = targetDb.transaction(storeName, 'readwrite');
          var s = t.objectStore(storeName);
          for (var i = 0; i < items.length; i++) {
            s.put(items[i]);
          }
          t.oncomplete = function () { res(items.length); };
          t.onerror = function () { rej(t.error); };
          t.onabort = function () { rej(t.error || new Error('[LM] IndexedDB batch put aborted')); };
        } catch (e) { rej(e); }
      });
    });
  }

  function delBatch(storeName, keys) {
    if (!Array.isArray(keys) || keys.length === 0) return Promise.resolve(0);
    return _ensureDB().then(function (targetDb) {
      return new Promise(function (res, rej) {
        try {
          var t = targetDb.transaction(storeName, 'readwrite');
          var s = t.objectStore(storeName);
          for (var i = 0; i < keys.length; i++) {
            s.delete(keys[i]);
          }
          t.oncomplete = function () { res(keys.length); };
          t.onerror = function () { rej(t.error); };
          t.onabort = function () { rej(t.error || new Error('[LM] IndexedDB batch del aborted')); };
        } catch (e) { rej(e); }
      });
    });
  }

  var LedgerDB = {
    openDB: openDB,
    resetDB: LM_resetDB,
    tx: tx,
    get: get,
    getAll: getAll,
    put: put,
    putBatch: putBatch,
    del: del,
    delBatch: delBatch,
    clearStore: clearStore,
    ALL_STORES: ALL_STORES
  };

  // Expose on global window object
  global.LM_LedgerDB = LedgerDB;
  global.openDB = openDB;
  global.LM_resetDB = LM_resetDB;
  global.tx = tx;
  global.get = get;
  global.getAll = getAll;
  global.put = put;
  global.putBatch = putBatch;
  global.del = del;
  global.delBatch = delBatch;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
