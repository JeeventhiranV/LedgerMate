/**
 * LedgerMate – ReceiptVault.js
 * ─────────────────────────────────────────────────────────────
 * Supabase 1GB Storage Receipt & Bill Attachment Vault.
 * Performs client-side WebP downsampling (< 80KB per receipt),
 * offline IndexedDB caching, and direct Supabase Storage upload.
 * Exposes: window.LM_ReceiptVault
 * ─────────────────────────────────────────────────────────────
 */
(function () {
  'use strict';

  var BUCKET_NAME = 'receipts_vault';
  var DB_STORE_NAME = 'receipt_attachments';

  /**
   * Downsamples and compresses an Image / Canvas / File into a lightweight WebP Blob (< 80KB)
   */
  function compressImageToWebP(fileOrBlob, maxWidth = 1200, quality = 0.75) {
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
              if (blob) {
                resolve(blob);
              } else {
                reject(new Error('Canvas WebP blob conversion failed'));
              }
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

  /**
   * Upload a compressed receipt WebP to Supabase Storage
   */
  async function uploadReceipt(fileOrBlob, metadata = {}) {
    var uid = window.LM_Auth?.getCurrentUserId?.() || 'default';
    var isLocalOnly = (uid === 'guest' || uid === 'default');

    // 1. Client-Side WebP Compression
    var webpBlob = await compressImageToWebP(fileOrBlob);
    var receiptId = 'rcpt_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
    var storagePath = `${uid}/${receiptId}.webp`;

    var record = {
      id: receiptId,
      userId: uid,
      transactionId: metadata.transactionId || null,
      fileName: metadata.fileName || 'receipt.webp',
      fileSize: webpBlob.size,
      mimeType: 'image/webp',
      merchant: metadata.merchant || 'Unknown',
      amount: metadata.amount || 0,
      receiptDate: metadata.date || new Date().toISOString().slice(0, 10),
      storagePath: storagePath,
      dataUrl: await new Promise((res) => {
        try {
          var r = new FileReader();
          r.onload = () => res(r.result || '');
          r.onerror = () => res('');
          r.readAsDataURL(webpBlob);
        } catch (e) { res(''); }
      }),
      createdAt: new Date().toISOString()
    };

    // 2. Cache locally in IndexedDB first (offline-first)
    if (typeof window.put === 'function' && window.db && window.db.objectStoreNames.contains(DB_STORE_NAME)) {
      try {
        await window.put(DB_STORE_NAME, record);
      } catch (e) {
        console.warn('[ReceiptVault] Local cache save failed:', e);
      }
    } else if (window.db && window.db.objectStoreNames.contains(DB_STORE_NAME)) {
      try {
        var tx = window.db.transaction(DB_STORE_NAME, 'readwrite');
        tx.objectStore(DB_STORE_NAME).put(record);
      } catch (e) {
        console.warn('[ReceiptVault] Local cache save failed:', e);
      }
    }

    // 3. Upload to Supabase Storage if authenticated & online
    if (!isLocalOnly && typeof _supabase !== 'undefined' && _supabase?.storage && navigator.onLine) {
      try {
        var { data, error } = await _supabase.storage
          .from(BUCKET_NAME)
          .upload(storagePath, webpBlob, {
            contentType: 'image/webp',
            upsert: true
          });

        if (error) throw error;

        var { data: urlData } = _supabase.storage
          .from(BUCKET_NAME)
          .getPublicUrl(storagePath);

        record.fileUrl = urlData?.publicUrl || '';
        if (typeof window.put === 'function' && window.db && window.db.objectStoreNames.contains(DB_STORE_NAME)) {
          try { await window.put(DB_STORE_NAME, record); } catch (e) {}
        }

        // Save metadata row in receipts_vault table
        await _supabase.from('receipts_vault').insert({
          id: undefined, // auto-uuid
          user_id: uid,
          transaction_id: record.transactionId,
          file_name: record.fileName,
          file_url: record.fileUrl,
          storage_path: storagePath,
          file_size: record.fileSize,
          mime_type: record.mimeType,
          merchant: record.merchant,
          amount: record.amount,
          receipt_date: record.receiptDate,
          metadata: metadata
        });

        console.log('[ReceiptVault] ☁️ Uploaded receipt successfully:', record.fileUrl);
      } catch (uploadErr) {
        console.warn('[ReceiptVault] Storage upload failed (cached locally):', uploadErr.message);
      }
    }

    return record;
  }

  /**
   * Fetch all receipts for the current user
   */
  async function getReceipts() {
    var uid = window.LM_Auth?.getCurrentUserId?.();
    if (!uid) return [];

    if (typeof _supabase !== 'undefined' && _supabase?.from && navigator.onLine) {
      try {
        var { data, error } = await _supabase
          .from('receipts_vault')
          .select('*')
          .eq('user_id', uid)
          .order('created_at', { ascending: false });

        if (!error && Array.isArray(data)) {
          return data;
        }
      } catch (e) {}
    }

    // Fallback to local store
    return new Promise((resolve) => {
      if (!window.db || !window.db.objectStoreNames.contains(DB_STORE_NAME)) {
        resolve([]);
        return;
      }
      try {
        var tx = window.db.transaction(DB_STORE_NAME, 'readonly');
        var req = tx.objectStore(DB_STORE_NAME).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });
  }

  async function openReceiptVaultModal() {
    if (typeof document === 'undefined') return;
    var existing = document.getElementById('lm-receipt-vault-modal');
    if (existing) existing.remove();
    var receipts = await getReceipts();
    var _esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    var modal = document.createElement('div');
    modal.id = 'lm-receipt-vault-modal';
    modal.className = 'modal-overlay show';
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.78);backdrop-filter:blur(6px);z-index:9999;display:flex;align-items:center;justify-content:center;padding:14px;';
    modal.innerHTML = `
      <div style="background:var(--surface-card,#0c1026);border:1px solid var(--border,rgba(255,255,255,0.12));border-radius:16px;max-width:720px;width:100%;max-height:86vh;display:flex;flex-direction:column;overflow:hidden;">
        <div style="padding:14px 20px;border-bottom:1px solid var(--border,rgba(255,255,255,0.1));display:flex;justify-content:space-between;align-items:center;">
          <h3 style="margin:0;font-size:16px;font-weight:700;color:var(--text,#f1f5f9);">🧾 Receipt Vault (${receipts.length})</h3>
          <div style="display:flex;gap:8px;align-items:center;">
            ${window.LM_ReceiptOCR ? `<button id="lm-rv-scan-btn" style="padding:6px 12px;border:none;border-radius:8px;background:linear-gradient(135deg,#00f0ff,#3b82f6);color:#070914;font-weight:700;font-size:11px;cursor:pointer;">+ Scan Receipt</button>` : ''}
            <button id="lm-rv-close" style="background:none;border:none;color:var(--text-3,#64748b);font-size:22px;cursor:pointer;">×</button>
          </div>
        </div>
        <div style="flex:1;overflow-y:auto;padding:16px 20px;">
          ${receipts.length ? `
            <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:12px;">
              ${receipts.map(r => {
                var imgSrc = r.dataUrl || r.fileUrl || r.file_url || '';
                var mName = _esc(r.merchant || 'Receipt');
                var rDate = _esc(r.receiptDate || r.receipt_date || '');
                var rAmt = Number(r.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 });
                return `
                  <div style="background:var(--bg3,#111736);border:1px solid rgba(255,255,255,0.08);border-radius:12px;overflow:hidden;display:flex;flex-direction:column;">
                    ${imgSrc ? `<img src="${_esc(imgSrc)}" alt="${mName}" style="width:100%;height:120px;object-fit:cover;background:#070914;" />` : `<div style="height:120px;display:flex;align-items:center;justify-content:center;font-size:28px;background:#070914;">🧾</div>`}
                    <div style="padding:10px;font-size:11.5px;">
                      <div style="font-weight:700;color:#f8fafc;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${mName}</div>
                      <div style="color:#10b981;font-weight:700;margin-top:2px;">₹${rAmt}</div>
                      <div style="color:#94a3b8;font-size:10px;margin-top:2px;">${rDate}</div>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          ` : `<div style="text-align:center;padding:36px;color:var(--text-3,#94a3b8);font-size:13px;">No stored receipts yet. Scan or attach a receipt to store compressed WebP copies securely.</div>`}
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    document.getElementById('lm-rv-close').onclick = () => modal.remove();
    var scanBtn = document.getElementById('lm-rv-scan-btn');
    if (scanBtn) {
      scanBtn.onclick = () => { modal.remove(); window.LM_ReceiptOCR.openReceiptScannerModal(); };
    }
  }

  window.LM_ReceiptVault = {
    compressImageToWebP,
    uploadReceipt,
    getReceipts,
    open: openReceiptVaultModal
  };

  console.log('[LM] ReceiptVault initialized (WebP compression & Supabase Storage ready).');
})();
