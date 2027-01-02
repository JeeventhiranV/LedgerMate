/**
 * LedgerMate – ReceiptVault.js
 * ─────────────────────────────────────────────────────────────
 * Supabase Storage Private Signed-URL Receipt & Bill Attachment Vault.
 * Performs client-side WebP downsampling (< 80KB per receipt),
 * offline IndexedDB caching, expiring Signed URLs (no public URL exposure),
 * transaction attachment linking, and vault management.
 * Exposes: window.LM_ReceiptVault
 * ─────────────────────────────────────────────────────────────
 */
(function () {
  'use strict';

  var BUCKET_NAME = 'receipts_vault';
  var DB_STORE_NAME = 'receipt_attachments';
  var SIGNED_TTL_SEC = 60 * 60 * 24 * 7; // 7 days

  function _escVault(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function compressImageToWebP(fileOrBlob, maxWidth = 1200, quality = 0.72) {
    return new Promise((resolve, reject) => {
      var reader = new FileReader();
      reader.onload = (e) => {
        var img = new Image();
        img.onload = () => {
          var w = img.width;
          var h = img.height;
          if (w > maxWidth) {
            h = Math.round((h * maxWidth) / w);
            w = maxWidth;
          }
          var canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          var ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);

          canvas.toBlob(
            (blob) => {
              if (blob) resolve(blob);
              else reject(new Error('Canvas WebP blob conversion failed'));
            },
            'image/webp',
            quality
          );
        };
        img.onerror = () => reject(new Error('Failed to load image for compression'));
        img.src = e.target.result;
      };
      reader.onerror = () => reject(new Error('Failed to read file for compression'));
      reader.readAsDataURL(fileOrBlob);
    });
  }

  async function resolveReceiptUrl(record) {
    if (!record) return '';
    if (record.dataUrl) return record.dataUrl;
    var path = record.storagePath || record.storage_path || '';
    var now = Date.now();
    if (record.signedUrl && record.signedExpiresAt && now < record.signedExpiresAt - 60000) {
      return record.signedUrl;
    }
    if (path && typeof _supabase !== 'undefined' && _supabase?.storage && navigator.onLine) {
      try {
        var signedRes = await _supabase.storage.from(BUCKET_NAME).createSignedUrl(path, SIGNED_TTL_SEC);
        if (signedRes?.data?.signedUrl) {
          record.signedUrl = signedRes.data.signedUrl;
          record.signedExpiresAt = now + SIGNED_TTL_SEC * 1000;
          return record.signedUrl;
        }
      } catch (e) {}
    }
    return record.fileUrl || record.file_url || '';
  }

  async function uploadReceipt(fileOrBlob, metadata = {}) {
    var uid = window.LM_Auth?.getCurrentUserId?.() || 'default';
    var isLocalOnly = (uid === 'guest' || uid === 'default');

    var webpBlob = await compressImageToWebP(fileOrBlob);
    var receiptId = 'rcpt_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
    var storagePath = `${uid}/${receiptId}.webp`;

    var localDataUrl = await new Promise((res) => {
      try {
        var r = new FileReader();
        r.onload = () => res(r.result || '');
        r.onerror = () => res('');
        r.readAsDataURL(webpBlob);
      } catch (e) { res(''); }
    });

    var record = {
      id: receiptId,
      userId: uid,
      transactionId: metadata.transactionId || null,
      fileName: metadata.fileName || 'receipt.webp',
      fileSize: webpBlob.size,
      mimeType: 'image/webp',
      merchant: metadata.merchant || 'Receipt',
      amount: Number(metadata.amount || 0),
      receiptDate: metadata.date || new Date().toISOString().slice(0, 10),
      storagePath: storagePath,
      isPrivate: true,
      dataUrl: localDataUrl,
      createdAt: new Date().toISOString()
    };

    if (typeof window.put === 'function' && window.db && window.db.objectStoreNames.contains(DB_STORE_NAME)) {
      try { await window.put(DB_STORE_NAME, record); } catch (e) {
        console.warn('[ReceiptVault] Local cache save failed:', e);
      }
    }

    var e2eeActive = !!(window.LM_CloudSync?.isE2EEEnabled?.() && window.LM_CloudSync?.isE2EEUnlocked?.() && window.LM_MasterCrypto?.encryptText);
    var uploadBlob = webpBlob;
    var uploadMime = 'image/webp';
    var uploadPath = storagePath;
    if (e2eeActive && localDataUrl) {
      try {
        var encPayload = await window.LM_MasterCrypto.encryptText(localDataUrl);
        uploadBlob = new Blob([JSON.stringify(encPayload)], { type: 'application/json' });
        uploadMime = 'application/json';
        uploadPath = `${uid}/${receiptId}.e2ee.json`;
        storagePath = uploadPath;
        record.storagePath = uploadPath;
        record.isE2EE = true;
      } catch (e) {}
    }

    if (!isLocalOnly && typeof _supabase !== 'undefined' && _supabase?.storage && navigator.onLine) {
      try {
        var { error } = await _supabase.storage
          .from(BUCKET_NAME)
          .upload(uploadPath, uploadBlob, { contentType: uploadMime, upsert: true });
        if (error) throw error;

        var signed = await _supabase.storage.from(BUCKET_NAME).createSignedUrl(uploadPath, SIGNED_TTL_SEC);
        if (signed?.data?.signedUrl) {
          record.signedUrl = signed.data.signedUrl;
          record.signedExpiresAt = Date.now() + SIGNED_TTL_SEC * 1000;
          record.cloudSynced = true;
        }
        if (typeof window.put === 'function' && window.db && window.db.objectStoreNames.contains(DB_STORE_NAME)) {
          try { await window.put(DB_STORE_NAME, record); } catch (e) {}
        }

        await _supabase.from('receipts_vault').insert({
          user_id: uid,
          transaction_id: record.transactionId,
          file_name: e2eeActive ? 'encrypted_receipt.e2ee.json' : record.fileName,
          file_url: record.signedUrl ? 'signed://' + uploadPath : '',
          storage_path: uploadPath,
          file_size: uploadBlob.size,
          mime_type: uploadMime,
          merchant: e2eeActive ? '[Encrypted]' : record.merchant,
          amount: record.amount,
          receipt_date: record.receiptDate,
          metadata: Object.assign({}, e2eeActive ? {} : metadata, { privateSigned: true, isE2EE: e2eeActive })
        });
      } catch (uploadErr) {
        console.warn('[ReceiptVault] Storage upload failed (cached locally offline):', uploadErr.message);
      }
    }

    if (typeof window !== 'undefined' && window.state && Array.isArray(window.state.receipt_attachments)) {
      window.state.receipt_attachments.unshift(record);
    }

    return record;
  }

  async function linkReceiptToTransaction(receiptId, txId) {
    if (!receiptId || !txId) return false;
    var list = await getReceipts();
    var target = list.find(r => String(r.id) === String(receiptId));
    if (target) {
      target.transactionId = txId;
      if (typeof window.put === 'function' && window.db && window.db.objectStoreNames.contains(DB_STORE_NAME)) {
        await window.put(DB_STORE_NAME, target);
      }
    }
    return true;
  }

  async function getReceiptsForTransaction(txId) {
    if (!txId) return [];
    var all = await getReceipts();
    return all.filter(r => String(r.transactionId || r.transaction_id || '') === String(txId));
  }

  async function getReceipts() {
    var localList = [];
    if (typeof window.getAll === 'function' && window.db && window.db.objectStoreNames.contains(DB_STORE_NAME)) {
      try { localList = await window.getAll(DB_STORE_NAME) || []; } catch (e) {}
    } else if (typeof window !== 'undefined' && window.state && Array.isArray(window.state.receipt_attachments)) {
      localList = window.state.receipt_attachments;
    }

    var uid = window.LM_Auth?.getCurrentUserId?.();
    if (uid && uid !== 'guest' && uid !== 'default' && typeof _supabase !== 'undefined' && _supabase?.from && navigator.onLine) {
      try {
        var { data, error } = await _supabase
          .from('receipts_vault')
          .select('*')
          .eq('user_id', uid)
          .order('created_at', { ascending: false });

        if (!error && Array.isArray(data)) {
          var byPath = new Map();
          localList.forEach(r => byPath.set(r.storagePath || r.id, r));
          for (var i = 0; i < data.length; i++) {
            var row = data[i];
            var key = row.storage_path || row.id;
            if (!byPath.has(key)) {
              byPath.set(key, {
                id: row.id,
                transactionId: row.transaction_id,
                fileName: row.file_name,
                fileSize: row.file_size,
                mimeType: row.mime_type,
                merchant: row.merchant,
                amount: row.amount,
                receiptDate: row.receipt_date,
                storagePath: row.storage_path,
                fileUrl: (row.file_url && !String(row.file_url).startsWith('signed://')) ? row.file_url : '',
                createdAt: row.created_at
              });
            }
          }
          var merged = Array.from(byPath.values());
          for (var k = 0; k < Math.min(merged.length, 30); k++) {
            if (!merged[k].dataUrl && !merged[k].fileUrl && merged[k].storagePath) {
              merged[k].signedUrl = await resolveReceiptUrl(merged[k]);
            }
          }
          return merged;
        }
      } catch (e) {}
    }
    return localList;
  }

  async function deleteReceipt(receiptId) {
    if (!receiptId) return false;
    var all = await getReceipts();
    var target = all.find(r => String(r.id) === String(receiptId));
    if (typeof window.del === 'function' && window.db && window.db.objectStoreNames.contains(DB_STORE_NAME)) {
      try { await window.del(DB_STORE_NAME, receiptId); } catch (e) {}
    }
    if (typeof window !== 'undefined' && window.state && Array.isArray(window.state.receipt_attachments)) {
      window.state.receipt_attachments = window.state.receipt_attachments.filter(r => String(r.id) !== String(receiptId));
    }
    if (target && target.storagePath && typeof _supabase !== 'undefined' && _supabase?.storage && navigator.onLine) {
      try { await _supabase.storage.from(BUCKET_NAME).remove([target.storagePath]); } catch (e) {}
      try { await _supabase.from('receipts_vault').delete().eq('storage_path', target.storagePath); } catch (e) {}
    }
    return true;
  }

  async function openReceiptVaultModal() {
    if (typeof document === 'undefined') return;
    var existing = document.getElementById('lm-receipt-vault-modal');
    if (existing) existing.remove();
    var receipts = await getReceipts();

    var pageHost = document.getElementById('receiptVaultPageContent');
    var isPageMode = !!(pageHost && typeof window.LM_mountToolPage === 'function');
    var modal = isPageMode ? pageHost : document.createElement('div');
    if (!isPageMode) {
      modal.id = 'lm-receipt-vault-modal';
      modal.className = 'modal-overlay show';
      modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.78);backdrop-filter:blur(6px);z-index:9999;display:flex;align-items:center;justify-content:center;padding:14px;';
    }

    var innerHtml = `
      <div class="${isPageMode ? 'lm-tool-page-wrap' : ''}" style="${isPageMode ? '' : 'background:var(--lm-m3-surface);border:1px solid var(--lm-m3-divider);border-radius:16px;max-width:740px;width:100%;max-height:86vh;display:flex;flex-direction:column;overflow:hidden;'}">
        <div class="${isPageMode ? 'lm-tool-top-head' : ''}" style="${isPageMode ? '' : 'padding:14px 20px;border-bottom:1px solid var(--lm-m3-divider);display:flex;justify-content:space-between;align-items:center;'}">
          <div>
            <h3 class="lm-tool-title">🧾 Private Receipt Vault (${receipts.length})</h3>
            <p class="lm-tool-sub">Compressed WebP bills &amp; private attachment storage</p>
          </div>
          <div style="display:flex;gap:8px;align-items:center;">
            ${window.LM_ReceiptOCR ? `<button id="lm-rv-scan-btn" class="lm-tool-btn-primary">+ Scan Receipt</button>` : ''}
            ${isPageMode ? '' : '<button id="lm-rv-close" style="background:none;border:none;color:var(--text-3);font-size:22px;cursor:pointer;">×</button>'}
          </div>
        </div>
        <div class="${isPageMode ? 'lm-tool-card' : ''}" style="${isPageMode ? '' : 'flex:1;overflow-y:auto;padding:16px 20px;'}">
          ${receipts.length ? `
            <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(195px,1fr));gap:12px;">
              ${receipts.map(r => {
                var imgSrc = r.dataUrl || r.signedUrl || r.fileUrl || r.file_url || '';
                var mName = _escVault(r.merchant || 'Receipt');
                var rDate = _escVault(r.receiptDate || r.receipt_date || '');
                var rAmt = Number(r.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 });
                return `
                  <div class="lm-tool-card-muted" style="padding:0;overflow:hidden;display:flex;flex-direction:column;">
                    ${imgSrc ? `<img src="${_escVault(imgSrc)}" alt="${mName}" style="width:100%;height:120px;object-fit:cover;cursor:pointer;" onclick="window.open('${_escVault(imgSrc)}','_blank','noopener')" />` : `<div style="height:120px;display:flex;align-items:center;justify-content:center;font-size:28px;">🧾</div>`}
                    <div style="padding:10px;font-size:12px;display:flex;justify-content:space-between;align-items:flex-end;gap:6px;">
                      <div style="min-width:0;">
                        <div style="font-weight:700;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${mName}</div>
                        <div style="color:#059669;font-weight:700;margin-top:2px;">₹${rAmt}</div>
                        <div style="color:var(--text-3);font-size:10.5px;margin-top:2px;">${rDate}</div>
                      </div>
                      <button type="button" class="lm-rv-del-btn" data-id="${_escVault(String(r.id))}" title="Delete receipt" style="background:rgba(244,63,94,0.12);border:1px solid rgba(244,63,94,0.3);color:#e11d48;border-radius:6px;padding:3px 7px;cursor:pointer;font-size:11px;">🗑️</button>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          ` : `<div style="text-align:center;padding:32px;color:var(--text-3);font-size:13px;">No stored receipts yet. Scan or attach a receipt to store private WebP copies securely.</div>`}
        </div>
      </div>
    `;

    if (isPageMode) {
      window.LM_mountToolPage('receipt-vault', modal, innerHtml, {
        title: 'Receipt Vault',
        sub: receipts.length + ' stored receipts',
        subpage: true
      });
    } else {
      modal.innerHTML = innerHtml;
      document.body.appendChild(modal);
    }
    var closeBtn = document.getElementById('lm-rv-close');
    if (closeBtn) closeBtn.onclick = () => modal.remove();
    modal.querySelectorAll('.lm-rv-del-btn').forEach(btn => {
      btn.onclick = async () => {
        var ok = window.LM_Dialog?.confirm ? await window.LM_Dialog.confirm('Delete this receipt attachment?', { danger: true }) : true;
        if (!ok) return;
        await deleteReceipt(btn.dataset.id);
        openReceiptVaultModal();
      };
    });
    var scanBtn = document.getElementById('lm-rv-scan-btn');
    if (scanBtn) {
      scanBtn.onclick = () => {
        if (!isPageMode) modal.remove();
        if (window.showPage && document.getElementById('page-receipt-ocr')) window.showPage('receipt-ocr');
        else window.LM_ReceiptOCR.openReceiptScannerModal();
      };
    }
  }

  window.LM_ReceiptVault = {
    compressImageToWebP,
    uploadReceipt,
    resolveReceiptUrl,
    linkReceiptToTransaction,
    getReceiptsForTransaction,
    getReceipts,
    deleteReceipt,
    open: openReceiptVaultModal,
    openReceiptVaultModal: openReceiptVaultModal
  };

  console.log('[LM] ReceiptVault initialized (WebP compression & Private Signed Storage ready).');
})();
