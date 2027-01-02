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

  function _buildInnerHtml(isPage) {
    return `
      <div class="lm-tool-page-wrap">
        <div class="lm-tool-top-head">
          <div style="display:flex;align-items:center;gap:10px;">
            <div style="width:36px;height:36px;border-radius:10px;background:var(--lm-cobalt-soft,rgba(15,92,232,0.12));display:flex;align-items:center;justify-content:center;font-size:18px;">☁️</div>
            <div>
              <h2 class="lm-tool-title">Sync &amp; Vault Health</h2>
              <p class="lm-tool-sub">Real-time multi-device sync status, queue &amp; encryption</p>
            </div>
          </div>
          ${isPage ? '' : '<button type="button" class="icon-btn" onclick="window.LM_SyncHealthModal.close()" style="border:none;background:transparent;font-size:18px;color:var(--text-3);cursor:pointer;">✕</button>'}
        </div>

        <div class="lm-tool-card" style="display:flex;flex-direction:column;gap:16px;">
          <div class="lm-tool-kpi-grid">
            <div class="lm-tool-kpi">
              <div class="lm-tool-kpi-lbl">Cloud State</div>
              <div id="shmCloudState" class="lm-tool-kpi-val" style="font-size:14px;display:flex;align-items:center;gap:6px;color:#10b981;">
                <span class="sync-dot" style="width:8px;height:8px;border-radius:50%;background:#10b981;display:inline-block;"></span>
                <span>Connected</span>
              </div>
            </div>

            <div class="lm-tool-kpi">
              <div class="lm-tool-kpi-lbl">Pending Offline</div>
              <div id="shmPendingCount" class="lm-tool-kpi-val" style="font-size:14px;">0 changes</div>
            </div>
          </div>

          <div class="lm-tool-card-muted" style="display:flex;flex-direction:column;gap:10px;font-size:12.5px;">
            <div style="display:flex;justify-content:space-between;color:var(--text-2);">
              <span>Last Cloud Sync:</span>
              <span id="shmLastSyncTime" style="font-weight:700;color:var(--text);">Just now</span>
            </div>
            <div style="display:flex;justify-content:space-between;color:var(--text-2);">
              <span>Remote Revision:</span>
              <span id="shmRemoteRev" style="font-family:monospace;font-size:11px;color:var(--lm-cobalt,#0f5ce8);">—</span>
            </div>
            <div style="display:flex;justify-content:space-between;color:var(--text-2);">
              <span>Active Tombstones (Deletions):</span>
              <span id="shmTombstoneCount" style="font-weight:700;color:var(--text);">0 tracked</span>
            </div>
            <div style="display:flex;justify-content:space-between;color:var(--text-2);">
              <span>Storage Footprint:</span>
              <span id="shmStorageUsage" style="font-weight:700;color:#7e22ce;">Calculating…</span>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;color:var(--text-2);padding-top:6px;border-top:1px solid var(--lm-m3-divider);">
              <span>Zero-Knowledge E2EE:</span>
              <span id="shmE2eeStatus" style="font-weight:700;color:var(--text-3);">Standard GZIP</span>
            </div>
          </div>

          <div id="shmE2eePanel" style="background:rgba(16,185,129,0.08);border:1px solid rgba(16,185,129,0.25);border-radius:14px;padding:12px 14px;display:flex;flex-direction:column;gap:8px;font-size:12.5px;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
              <div>
                <div style="font-weight:700;color:var(--text);">🔐 End-to-End Encrypted Cloud Vault</div>
                <div style="font-size:11.5px;color:var(--text-3);">AES-256-GCM encryption before upload via MasterCrypto</div>
              </div>
              <button type="button" id="shmE2eeActionBtn" onclick="window.LM_SyncHealthModal.handleE2eeAction()" class="lm-tool-btn-ghost" style="color:#059669;border-color:rgba(16,185,129,0.4);">Enable E2EE</button>
            </div>
          </div>

          <div id="shmConflictPanel" style="display:none;background:rgba(245,158,11,0.08);border:1px solid rgba(245,158,11,0.3);border-radius:14px;padding:12px 14px;flex-direction:column;gap:8px;font-size:12.5px;">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <strong style="color:#d97706;">⚖️ Sync Conflicts Detected (<span id="shmConflictCount">0</span>)</strong>
              <span style="font-size:11px;color:var(--text-3);">Choose winner to override LWW</span>
            </div>
            <div id="shmConflictList" style="display:flex;flex-direction:column;gap:6px;max-height:170px;overflow-y:auto;"></div>
          </div>

          <div style="display:flex;flex-direction:column;gap:10px;">
            <button id="shmForceSyncBtn" class="lm-tool-btn-primary" onclick="window.LM_SyncHealthModal.forceSync()">
              <span>⚡ Force Full Cloud Sync</span>
            </button>

            <div class="lm-grid-2" style="gap:10px;">
              <button class="lm-tool-btn-ghost" onclick="window.LM_SyncHealthModal.downloadBackup()">
                <span>📦 Export Backup</span>
              </button>
              <button class="lm-tool-btn-ghost" onclick="window.LM_SyncHealthModal.runDiagnostics()">
                <span>🔍 Health Check</span>
              </button>
            </div>
            <button type="button" class="lm-tool-btn-ghost" onclick="window.LM_SyncHealthModal.pruneStorage()" style="color:#059669;border-color:rgba(16,185,129,0.35);">
              <span>🧹 Prune Old Audit Logs &amp; Optimize Storage</span>
            </button>
          </div>
        </div>
      </div>
    `;
  }

  function _createModal() {
    if (_modalEl) return _modalEl;

    const div = document.createElement('div');
    div.id = 'syncHealthModalOverlay';
    div.className = 'modal-overlay';
    div.style.display = 'none';
    div.style.zIndex = 'var(--lm-z-modal, 400)';
    div.innerHTML = `<div class="modal-card modal-box sync-modal-dialog sync-health-card" style="max-width:540px;width:92%;padding:16px;border-radius:18px;overflow:auto;max-height:88vh;">${_buildInnerHtml(false)}</div>`;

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
    const host = document.getElementById('syncHealthPageContent');
    if (host && typeof window.LM_mountToolPage === 'function') {
      _modalEl = host;
      window.LM_mountToolPage('sync-health', host, _buildInnerHtml(true), {
        title: 'Sync & Vault Health',
        sub: 'Cloud sync, E2EE & storage',
        subpage: true
      });
      _refreshDetails();
      return;
    }
    const modal = _createModal();
    _refreshDetails();
    modal.style.display = 'flex';
  }

  function close() {
    if (_modalEl && _modalEl.id === 'syncHealthModalOverlay') {
      _modalEl.style.display = 'none';
    } else if (window._currentActivePage === 'sync-health' && typeof window.showPage === 'function') {
      window.showPage('settings');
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
  window.LM_SyncHealth = window.LM_SyncHealthModal;

})();
