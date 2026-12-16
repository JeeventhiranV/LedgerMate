/**
 * LedgerMate – Storage Maintenance, Audit Retention & Quota Guardrails
 * ─────────────────────────────────────────────────────────────────────────────
 * Prevents IndexedDB and CloudSync payload bloat over multi-year usage by:
 *  1) Pruning old audit_logs / auditLog entries beyond retention cap (500 latest)
 *  2) Deduplicating redundant same-day net_worth_snapshots
 *  3) Monitoring StorageManager quota and surfacing actionable health metrics
 *
 * Exposes: window.LM_StorageMaintenance
 * ─────────────────────────────────────────────────────────────────────────────
 */
(function (global) {
  'use strict';

  var AUDIT_RETENTION_LIMIT = 500;

  async function pruneAuditLogs(limit) {
    var cap = Number(limit) > 0 ? Number(limit) : AUDIT_RETENTION_LIMIT;
    if (typeof global.getAll !== 'function') return { removed: 0 };
    var removed = 0;

    for (var sIdx = 0; sIdx < 2; sIdx++) {
      var storeName = sIdx === 0 ? 'audit_logs' : 'auditLog';
      if (global.db && global.db.objectStoreNames && !global.db.objectStoreNames.contains(storeName)) continue;
      try {
        var rows = await global.getAll(storeName);
        if (!Array.isArray(rows) || rows.length <= cap) continue;

        rows.sort(function (a, b) {
          var ta = Date.parse(a && (a.timestamp || a.updatedAt || a.createdAt || '')) || 0;
          var tb = Date.parse(b && (b.timestamp || b.updatedAt || b.createdAt || '')) || 0;
          return tb - ta;
        });

        var dropKeys = [];
        for (var i = cap; i < rows.length; i++) {
          if (rows[i] && rows[i].id != null) dropKeys.push(rows[i].id);
        }
        if (dropKeys.length > 0) {
          if (global.LM_LedgerDB && typeof global.LM_LedgerDB.delBatch === 'function') {
            await global.LM_LedgerDB.delBatch(storeName, dropKeys);
          } else if (typeof global.del === 'function') {
            for (var k = 0; k < dropKeys.length; k++) await global.del(storeName, dropKeys[k]);
          }
          if (global.LM_CloudSync && typeof global.LM_CloudSync.addTombstone === 'function') {
            for (var t = 0; t < dropKeys.length; t++) {
              global.LM_CloudSync.addTombstone(storeName, dropKeys[t]);
            }
          }
          removed += dropKeys.length;
        }
      } catch (e) {
        console.warn('[StorageMaintenance] pruneAuditLogs notice:', e && e.message);
      }
    }

    if (removed > 0 && global.state && Array.isArray(global.state.audit_logs)) {
      global.state.audit_logs = global.state.audit_logs.slice(-cap);
    }
    return { removed: removed };
  }

  async function pruneNetWorthSnapshots() {
    if (typeof global.getAll !== 'function') return { removed: 0 };
    if (global.db && global.db.objectStoreNames && !global.db.objectStoreNames.contains('net_worth_snapshots')) {
      return { removed: 0 };
    }
    try {
      var snaps = await global.getAll('net_worth_snapshots');
      if (!Array.isArray(snaps) || snaps.length <= 1) return { removed: 0 };

      var byDate = new Map();
      var duplicates = [];
      for (var i = 0; i < snaps.length; i++) {
        var s = snaps[i];
        if (!s || s.id == null) continue;
        var day = String(s.date || '').slice(0, 10);
        if (!day) continue;
        var prev = byDate.get(day);
        if (!prev) {
          byDate.set(day, s);
        } else {
          var tsPrev = Date.parse(prev.updatedAt || prev.createdAt || '') || 0;
          var tsCur = Date.parse(s.updatedAt || s.createdAt || '') || 0;
          if (tsCur >= tsPrev) {
            duplicates.push(prev.id);
            byDate.set(day, s);
          } else {
            duplicates.push(s.id);
          }
        }
      }

      if (duplicates.length > 0) {
        if (global.LM_LedgerDB && typeof global.LM_LedgerDB.delBatch === 'function') {
          await global.LM_LedgerDB.delBatch('net_worth_snapshots', duplicates);
        } else if (typeof global.del === 'function') {
          for (var j = 0; j < duplicates.length; j++) await global.del('net_worth_snapshots', duplicates[j]);
        }
        if (global.LM_CloudSync && typeof global.LM_CloudSync.addTombstone === 'function') {
          for (var d = 0; d < duplicates.length; d++) {
            global.LM_CloudSync.addTombstone('net_worth_snapshots', duplicates[d]);
          }
        }
        if (global.state && Array.isArray(global.state.net_worth_snapshots)) {
          var dropSet = new Set(duplicates.map(String));
          global.state.net_worth_snapshots = global.state.net_worth_snapshots.filter(function (x) {
            return x && !dropSet.has(String(x.id));
          });
        }
      }
      return { removed: duplicates.length };
    } catch (e) {
      return { removed: 0 };
    }
  }

  async function getStorageHealth() {
    var result = {
      usedBytes: 0,
      quotaBytes: 0,
      usedMb: '0.00',
      pctUsed: 0,
      highUsage: false,
      counts: {}
    };
    try {
      if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.estimate) {
        var est = await navigator.storage.estimate();
        result.usedBytes = Number(est.usage || 0);
        result.quotaBytes = Number(est.quota || 0);
        result.usedMb = (result.usedBytes / (1024 * 1024)).toFixed(2);
        result.pctUsed = result.quotaBytes > 0 ? Math.min(100, Math.round((result.usedBytes / result.quotaBytes) * 1000) / 10) : 0;
        result.highUsage = result.pctUsed >= 75 || result.usedBytes > 80 * 1024 * 1024;
      }
      if (global.state) {
        result.counts = {
          transactions: Array.isArray(global.state.transactions) ? global.state.transactions.length : 0,
          notes: Array.isArray(global.state.notes) ? global.state.notes.length : 0,
          receipts: Array.isArray(global.state.receipt_attachments) ? global.state.receipt_attachments.length : 0,
          auditLogs: Array.isArray(global.state.audit_logs) ? global.state.audit_logs.length : 0
        };
      }
    } catch (e) {}
    return result;
  }

  async function runMaintenance(opts) {
    var resAudit = await pruneAuditLogs((opts && opts.auditLimit) || AUDIT_RETENTION_LIMIT);
    var resSnaps = await pruneNetWorthSnapshots();
    var totalRemoved = (resAudit.removed || 0) + (resSnaps.removed || 0);
    if (opts && opts.interactive && typeof global.showToast === 'function') {
      global.showToast(
        totalRemoved > 0
          ? '🧹 Reclaimed space: pruned ' + totalRemoved + ' legacy log/snapshot entries.'
          : '✅ Storage is already clean & optimized.',
        totalRemoved > 0 ? 'success' : 'info'
      );
    }
    return { auditPruned: resAudit.removed || 0, snapshotsPruned: resSnaps.removed || 0, totalRemoved: totalRemoved };
  }

  global.LM_StorageMaintenance = {
    pruneAuditLogs: pruneAuditLogs,
    pruneNetWorthSnapshots: pruneNetWorthSnapshots,
    getStorageHealth: getStorageHealth,
    runMaintenance: runMaintenance,
    AUDIT_RETENTION_LIMIT: AUDIT_RETENTION_LIMIT
  };

  if (typeof global !== 'undefined' && global.LM_Bus && typeof global.LM_Bus.on === 'function') {
    global.LM_Bus.on('lm:app:ready', function () {
      setTimeout(function () {
        runMaintenance({ interactive: false }).catch(function () {});
      }, 5000);
    });
  }
})(typeof window !== 'undefined' ? window : globalThis);
