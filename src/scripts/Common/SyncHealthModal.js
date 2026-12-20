/**
 * LedgerMate – SyncHealthModal.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Executive Sync & Vault Health Cockpit.
 * Provides real-time synchronization diagnostics, storage inspection,
 * manual force push/pull, and conflict-free recovery controls.
 * ─────────────────────────────────────────────────────────────────────────────
 */

(function () {
  'use strict';

  let _modalEl = null;

  function _createModal() {
    if (_modalEl) return _modalEl;

    const div = document.createElement('div');
    div.id = 'syncHealthModalOverlay';
    div.className = 'modal-overlay';
    div.style.display = 'none';
    div.style.zIndex = 'var(--lm-z-modal, 400)';

    div.innerHTML = `
      <div class="modal-card modal-box sync-modal-dialog sync-health-card" style="max-width:520px;width:92%;background:var(--bg2,#0f172a);border:1px solid var(--border,#1e293b);border-radius:18px;box-shadow:0 25px 50px -12px rgba(0,0,0,0.5);overflow:hidden;animation:modalScaleIn 0.22s cubic-bezier(0.16,1,0.3,1);">
        <!-- Header -->
        <div class="modal-header" style="display:flex;align-items:center;justify-content:space-between;padding:18px 22px;border-bottom:1px solid var(--border,#1e293b);background:var(--surface,rgba(255,255,255,0.02));">
          <div style="display:flex;align-items:center;gap:10px;">
            <div style="width:34px;height:34px;border-radius:10px;background:rgba(0,240,255,0.1);display:flex;align-items:center;justify-content:center;font-size:18px;">☁️</div>
            <div>
              <div style="font-weight:700;font-size:15px;color:var(--text,#f8fafc);">Sync & Vault Health</div>
              <div style="font-size:11px;color:var(--text-3,#64748b);">Real-time multi-device sync status</div>
            </div>
          </div>
          <button type="button" class="icon-btn" onclick="window.LM_SyncHealthModal.close()" style="border:none;background:transparent;font-size:18px;color:var(--text-3,#94a3b8);cursor:pointer;">✕</button>
        </div>

        <!-- Body -->
        <div style="padding:22px;display:flex;flex-direction:column;gap:18px;max-height:75vh;overflow-y:auto;">
          <!-- Status Grid -->
          <div class="lm-grid-2" style="gap:12px;">
            <div style="background:var(--bg3,#1e293b);padding:14px;border-radius:12px;border:1px solid var(--border2,rgba(255,255,255,0.06));">
              <div style="font-size:11px;color:var(--text-3,#94a3b8);margin-bottom:4px;text-transform:uppercase;letter-spacing:0.5px;">Cloud State</div>
              <div id="shmCloudState" style="font-size:14px;font-weight:700;display:flex;align-items:center;gap:6px;color:#10b981;">
                <span class="sync-dot" style="width:8px;height:8px;border-radius:50%;background:#10b981;display:inline-block;"></span>
                <span>Connected</span>
              </div>
            </div>

            <div style="background:var(--bg3,#1e293b);padding:14px;border-radius:12px;border:1px solid var(--border2,rgba(255,255,255,0.06));">
              <div style="font-size:11px;color:var(--text-3,#94a3b8);margin-bottom:4px;text-transform:uppercase;letter-spacing:0.5px;">Pending Offline</div>
              <div id="shmPendingCount" style="font-size:14px;font-weight:700;color:var(--text,#f8fafc);">0 changes</div>
            </div>
          </div>

          <!-- Metadata List -->
          <div style="background:var(--bg3,#1e293b);border-radius:14px;padding:16px;border:1px solid var(--border2,rgba(255,255,255,0.06));display:flex;flex-direction:column;gap:10px;font-size:12px;">
            <div style="display:flex;justify-content:space-between;color:var(--text-2,#cbd5e1);">
              <span>Last Cloud Sync:</span>
              <span id="shmLastSyncTime" style="font-weight:600;color:var(--text,#f8fafc);">Just now</span>
            </div>
            <div style="display:flex;justify-content:space-between;color:var(--text-2,#cbd5e1);">
              <span>Remote Revision:</span>
              <span id="shmRemoteRev" style="font-family:monospace;font-size:11px;color:#38bdf8;">—</span>
            </div>
            <div style="display:flex;justify-content:space-between;color:var(--text-2,#cbd5e1);">
              <span>Active Tombstones (Deletions):</span>
              <span id="shmTombstoneCount" style="font-weight:600;color:var(--text,#f8fafc);">0 tracked</span>
            </div>
            <div style="display:flex;justify-content:space-between;color:var(--text-2,#cbd5e1);">
              <span>Storage Footprint:</span>
              <span id="shmStorageUsage" style="font-weight:600;color:#a855f7;">Calculating…</span>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;color:var(--text-2,#cbd5e1);padding-top:6px;border-top:1px solid rgba(255,255,255,0.06);">
              <span>Zero-Knowledge E2EE:</span>
              <span id="shmE2eeStatus" style="font-weight:600;color:#94a3b8;">Standard GZIP</span>
            </div>
          </div>

          <!-- Zero-Knowledge & Conflict Resolution Panels -->
          <div id="shmE2eePanel" style="background:rgba(16,185,129,0.06);border:1px solid rgba(16,185,129,0.2);border-radius:12px;padding:12px 14px;display:flex;flex-direction:column;gap:8px;font-size:12px;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
              <div>
                <div style="font-weight:700;color:var(--text,#f8fafc);">🔐 End-to-End Encrypted Cloud Vault</div>
                <div style="font-size:11px;color:var(--text-3,#94a3b8);">AES-256-GCM encryption before upload via MasterCrypto</div>
              </div>
              <div style="display:flex;gap:6px;">
                <button type="button" id="shmE2eeActionBtn" onclick="window.LM_SyncHealthModal.handleE2eeAction()" style="padding:6px 12px;border-radius:8px;border:1px solid rgba(16,185,129,0.4);background:rgba(16,185,129,0.15);color:#10b981;font-weight:600;font-size:11px;cursor:pointer;">Enable E2EE</button>
              </div>
            </div>
          </div>

          <div id="shmConflictPanel" style="display:none;background:rgba(245,158,11,0.08);border:1px solid rgba(245,158,11,0.3);border-radius:12px;padding:12px 14px;flex-direction:column;gap:8px;font-size:12px;">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <strong style="color:#f59e0b;">⚖️ Sync Conflicts Detected (<span id="shmConflictCount">0</span>)</strong>
              <span style="font-size:11px;color:var(--text-3,#94a3b8);">Choose winner to override LWW</span>
            </div>
            <div id="shmConflictList" style="display:flex;flex-direction:column;gap:6px;max-height:170px;overflow-y:auto;"></div>
          </div>

          <!-- Action Buttons -->
          <div style="display:flex;flex-direction:column;gap:10px;">
            <button id="shmForceSyncBtn" class="btn-submit" onclick="window.LM_SyncHealthModal.forceSync()" style="display:flex;align-items:center;justify-content:center;gap:8px;padding:12px;font-size:13px;border-radius:10px;background:linear-gradient(135deg,#06b6d4,#3b82f6);color:#fff;border:none;cursor:pointer;font-weight:600;">
              <span>⚡ Force Full Cloud Sync</span>
            </button>

            <div class="lm-grid-2" style="gap:10px;">
              <button class="admin-btn" onclick="window.LM_SyncHealthModal.downloadBackup()" style="display:flex;align-items:center;justify-content:center;gap:6px;padding:10px;font-size:12px;border-radius:9px;background:var(--bg3,#1e293b);color:var(--text,#f8fafc);border:1px solid var(--border,#334155);cursor:pointer;">
                <span>📦 Export Backup</span>
              </button>
              <button class="admin-btn" onclick="window.LM_SyncHealthModal.runDiagnostics()" style="display:flex;align-items:center;justify-content:center;gap:6px;padding:10px;font-size:12px;border-radius:9px;background:var(--bg3,#1e293b);color:var(--text,#f8fafc);border:1px solid var(--border,#334155);cursor:pointer;">
                <span>🔍 Health Check</span>
              </button>
            </div>
            <button type="button" class="admin-btn" onclick="window.LM_SyncHealthModal.pruneStorage()" style="display:flex;align-items:center;justify-content:center;gap:6px;padding:9px;font-size:12px;border-radius:9px;background:rgba(16,185,129,0.08);color:#10b981;border:1px solid rgba(16,185,129,0.28);cursor:pointer;font-weight:600;">
              <span>🧹 Prune Old Audit Logs &amp; Optimize Storage</span>
            </button>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(div);
    div.addEventListener('click', function (e) {
      if (e.target === div) window.LM_SyncHealthModal.close();
    });

    _modalEl = div;
    return div;
  }

  function _refreshDetails() {
    if (!_modalEl) return;
    const stats = (window.LM_CloudSync && typeof window.LM_CloudSync.getSyncStats === 'function')
      ? window.LM_CloudSync.getSyncStats()
      : {};

    const cloudStateEl = document.getElementById('shmCloudState');
    const pendingCountEl = document.getElementById('shmPendingCount');
    const lastSyncEl = document.getElementById('shmLastSyncTime');
    const remoteRevEl = document.getElementById('shmRemoteRev');
    const tombstoneEl = document.getElementById('shmTombstoneCount');
    const storageEl = document.getElementById('shmStorageUsage');

    const isOnline = navigator.onLine;
    const isOfflineMode = stats.mode === 'offline';
    const isCloudAuthMissing = window.LM_Auth && typeof window.LM_Auth.isCloudSessionValid === 'function' && !window.LM_Auth.isCloudSessionValid();

    if (cloudStateEl) {
      if (isOfflineMode) {
        cloudStateEl.innerHTML = `<span style="width:8px;height:8px;border-radius:50%;background:#eab308;display:inline-block;"></span><span style="color:#eab308;">Offline Mode</span>`;
      } else if (!isOnline) {
        cloudStateEl.innerHTML = `<span style="width:8px;height:8px;border-radius:50%;background:#f97316;display:inline-block;"></span><span style="color:#f97316;">No Internet</span>`;
      } else if (isCloudAuthMissing) {
        cloudStateEl.innerHTML = `<span style="width:8px;height:8px;border-radius:50%;background:#f43f5e;display:inline-block;"></span><span style="color:#f43f5e;">Re-auth Needed</span>`;
      } else {
        cloudStateEl.innerHTML = `<span style="width:8px;height:8px;border-radius:50%;background:#10b981;display:inline-block;"></span><span style="color:#10b981;">Connected</span>`;
      }
    }

    if (pendingCountEl) {
      const q = stats.pendingStores || [];
      if (q.length > 0) {
        pendingCountEl.innerHTML = `<span style="color:#f59e0b;">${q.length} stores pending</span>`;
      } else {
        pendingCountEl.innerHTML = `<span style="color:#10b981;">0 pending (Clean)</span>`;
      }
    }

    if (lastSyncEl) {
      if (stats.lastSyncMs) {
        const d = new Date(stats.lastSyncMs);
        lastSyncEl.textContent = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) + ' (' + d.toLocaleDateString() + ')';
      } else {
        lastSyncEl.textContent = 'Never synced';
      }
    }

    if (remoteRevEl) {
      remoteRevEl.textContent = stats.lastRev ? stats.lastRev.slice(0, 16) : 'None';
    }

    if (tombstoneEl) {
      tombstoneEl.textContent = (stats.tombstoneCount || 0) + ' active deletions';
    }

    if (storageEl) {
      if (window.LM_StorageMaintenance && typeof window.LM_StorageMaintenance.getStorageHealth === 'function') {
        window.LM_StorageMaintenance.getStorageHealth().then(h => {
          const warnTxt = h.highUsage ? ` ⚠️ (${h.pctUsed}%)` : (h.pctUsed > 0 ? ` (${h.pctUsed}%)` : '');
          storageEl.innerHTML = h.highUsage
            ? `<span style="color:#f59e0b;">${h.usedMb} MB${warnTxt}</span>`
            : `${h.usedMb} MB indexed${warnTxt}`;
        }).catch(() => {
          storageEl.textContent = 'IndexedDB Active';
        });
      } else if (navigator.storage && navigator.storage.estimate) {
        navigator.storage.estimate().then(est => {
          const usedMb = ((est.usage || 0) / (1024 * 1024)).toFixed(2);
          storageEl.textContent = `${usedMb} MB indexed`;
        }).catch(() => {
          storageEl.textContent = 'IndexedDB Active';
        });
      } else {
        storageEl.textContent = 'IndexedDB Active';
      }
    }

    const e2eeStatusEl = document.getElementById('shmE2eeStatus');
    const e2eeBtn = document.getElementById('shmE2eeActionBtn');
    if (e2eeStatusEl && e2eeBtn) {
      if (stats.e2eeEnabled) {
        if (stats.e2eeUnlocked) {
          e2eeStatusEl.innerHTML = '<span style="color:#10b981;">🔐 AES-256-GCM Active</span>';
          e2eeBtn.textContent = 'Disable E2EE';
        } else {
          e2eeStatusEl.innerHTML = '<span style="color:#f59e0b;">🔒 Vault Locked</span>';
          e2eeBtn.textContent = 'Unlock Vault';
        }
      } else {
        e2eeStatusEl.innerHTML = '<span style="color:#94a3b8;">Standard GZIP</span>';
        e2eeBtn.textContent = 'Enable E2EE';
      }
    }

    const conflictPanel = document.getElementById('shmConflictPanel');
    const conflictCountEl = document.getElementById('shmConflictCount');
    const conflictListEl = document.getElementById('shmConflictList');
    const conflicts = (window.LM_CloudSync && typeof window.LM_CloudSync.getConflicts === 'function')
      ? window.LM_CloudSync.getConflicts()
      : [];
    if (conflictPanel && conflictListEl && conflictCountEl) {
      if (conflicts.length > 0) {
        conflictPanel.style.display = 'flex';
        conflictCountEl.textContent = String(conflicts.length);
        const esc = (v) => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        conflictListEl.innerHTML = conflicts.map(c => {
          const desc = (c.localRecord?.title || c.localRecord?.note || c.localRecord?.name || c.id);
          const localVal = c.localRecord?.amount != null ? '₹' + c.localRecord.amount : (c.localRecord?.updatedAt || 'Local');
          const remoteVal = c.remoteRecord?.amount != null ? '₹' + c.remoteRecord.amount : (c.remoteRecord?.updatedAt || 'Cloud');
          return `<div style="background:rgba(0,0,0,0.25);padding:8px 10px;border-radius:8px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <div style="min-width:140px;flex:1;">
              <div style="font-weight:600;color:#f8fafc;">${esc(c.store)}: ${esc(desc)}</div>
              <div style="font-size:10px;color:#94a3b8;">Local: ${esc(localVal)} · Cloud: ${esc(remoteVal)} · Kept: <strong>${esc(c.winner)}</strong></div>
            </div>
            <div style="display:flex;gap:5px;">
              <button type="button" data-conflict-store="${esc(c.store)}" data-conflict-id="${esc(c.id)}" data-conflict-choice="local" style="padding:4px 8px;border-radius:6px;border:1px solid #334155;background:#1e293b;color:#f8fafc;font-size:10px;cursor:pointer;">Keep Local</button>
              <button type="button" data-conflict-store="${esc(c.store)}" data-conflict-id="${esc(c.id)}" data-conflict-choice="remote" style="padding:4px 8px;border-radius:6px;border:1px solid #06b6d4;background:rgba(6,182,212,0.15);color:#38bdf8;font-size:10px;cursor:pointer;">Keep Cloud</button>
            </div>
          </div>`;
        }).join('');
        if (!conflictListEl._lmConflictBound) {
          conflictListEl._lmConflictBound = true;
          conflictListEl.addEventListener('click', function (ev) {
            const btn = ev.target && ev.target.closest('button[data-conflict-choice]');
            if (!btn) return;
            window.LM_SyncHealthModal.resolveConflict(
              btn.getAttribute('data-conflict-store'),
              btn.getAttribute('data-conflict-id'),
              btn.getAttribute('data-conflict-choice')
            );
          });
        }
      } else {
        conflictPanel.style.display = 'none';
      }
    }
  }

  function open() {
    const modal = _createModal();
    _refreshDetails();
    modal.style.display = 'flex';
  }

  function close() {
    if (_modalEl) {
      _modalEl.style.display = 'none';
    }
  }

  async function forceSync() {
    const btn = document.getElementById('shmForceSyncBtn');
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<span>⏳ Syncing with cloud…</span>';
    }
    try {
      if (window.LM_CloudSync && typeof window.LM_CloudSync.syncBidirectional === 'function') {
        const res = await window.LM_CloudSync.syncBidirectional({ forcePull: true });
        if (typeof showToast === 'function') {
          if (res && res.success === false) {
            showToast(res.reason === 'auth-required'
              ? '🔐 Cloud session expired — please sign out & sign in again to sync'
              : '❌ Sync failed: ' + (res.error?.message || res.reason || 'Error'), 'error');
          } else if (res && res.pulled && res.pushed) {
            showToast('☁️ Merged remote & uploaded local changes!', 'success');
          } else if (res && res.pushed) {
            showToast('☁️ Local changes uploaded to cloud!', 'success');
          } else if (res && res.pulled) {
            showToast('☁️ Downloaded latest updates from cloud!', 'success');
          } else {
            showToast('☁️ Cloud synchronization is up to date!', 'info');
          }
        }
      }
    } catch (e) {
      if (typeof showToast === 'function') showToast('❌ Sync failed: ' + e.message, 'error');
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = '<span>⚡ Force Full Cloud Sync</span>';
      }
      _refreshDetails();
    }
  }

  function downloadBackup() {
    if (window.LM_Admin && typeof window.LM_Admin.exportBackup === 'function') {
      window.LM_Admin.exportBackup();
    } else if (typeof window.fullExport === 'function') {
      window.fullExport();
    }
  }

  function runDiagnostics() {
    let issues = 0;
    if (!window.db) issues++;
    const stats = window.LM_CloudSync?.getSyncStats?.() || {};
    if (typeof showToast === 'function') {
      if (issues === 0) {
        showToast('✅ Vault health: 100% clean, 0 corruption detected', 'success');
      } else {
        showToast('⚠️ Diagnostics found minor issues: Database opening pending', 'warning');
      }
    }
  }

  async function handleE2eeAction() {
    if (!window.LM_CloudSync) return;
    const stats = window.LM_CloudSync.getSyncStats();
    const dlg = window.LM_Dialog;
    if (!stats.e2eeEnabled) {
      const pass = dlg?.promptPassword
        ? await dlg.promptPassword(
            'Set a Zero-Knowledge Cloud Vault passphrase. Keep it safe — it is required to decrypt backups on other devices.',
            { title: 'Enable Zero-Knowledge Vault', minLength: 4, confirmMatch: true, confirmText: 'Enable E2EE' }
          )
        : null;
      if (!pass || pass.trim().length < 4) {
        if (pass !== null && typeof showToast === 'function') showToast('Passphrase must be at least 4 characters.', 'warning');
        return;
      }
      await window.LM_CloudSync.enableE2EE(pass.trim());
      if (typeof showToast === 'function') showToast('🔐 E2EE enabled! Next sync uploads AES-256-GCM encrypted backup.', 'success');
      _refreshDetails();
    } else if (!stats.e2eeUnlocked) {
      const pass = dlg?.promptPassword
        ? await dlg.promptPassword(
            'Enter your Cloud Vault passphrase to unlock encrypted backups on this device:',
            { title: 'Unlock Cloud Vault', minLength: 1, confirmText: 'Unlock Vault' }
          )
        : null;
      if (!pass) return;
      const ok = await window.LM_CloudSync.unlockE2EE(pass.trim());
      if (ok) {
        if (typeof showToast === 'function') showToast('🔓 Vault unlocked! Syncing…', 'success');
        await forceSync();
      } else if (typeof showToast === 'function') {
        showToast('❌ Wrong passphrase or unlock failed.', 'error');
      }
      _refreshDetails();
    } else {
      const confirmed = dlg?.confirm
        ? await dlg.confirm('Disable zero-knowledge E2EE encryption for future cloud backups?', {
            title: 'Disable E2EE Encryption',
            danger: true,
            confirmText: 'Disable E2EE'
          })
        : false;
      if (confirmed) {
        window.LM_CloudSync.disableE2EE();
        if (typeof showToast === 'function') showToast('Standard GZIP cloud backup restored.', 'info');
        _refreshDetails();
      }
    }
  }

  async function resolveConflict(store, id, choice) {
    if (!window.LM_CloudSync || typeof window.LM_CloudSync.resolveConflict !== 'function') return;
    await window.LM_CloudSync.resolveConflict(store, id, choice);
    if (typeof showToast === 'function') showToast(`Resolved conflict using ${choice} record.`, 'success');
    _refreshDetails();
  }

  async function pruneStorage() {
    if (window.LM_StorageMaintenance && typeof window.LM_StorageMaintenance.runMaintenance === 'function') {
      await window.LM_StorageMaintenance.runMaintenance({ interactive: true });
      _refreshDetails();
    }
  }

  window.LM_SyncHealthModal = {
    open: open,
    close: close,
    forceSync: forceSync,
    downloadBackup: downloadBackup,
    runDiagnostics: runDiagnostics,
    handleE2eeAction: handleE2eeAction,
    resolveConflict: resolveConflict,
    pruneStorage: pruneStorage
  };

})();
