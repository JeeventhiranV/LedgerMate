/**
 * LedgerMate – ReceiptOCR.js
 * ─────────────────────────────────────────────────────────────
 * Client-Side AI Receipt & Invoice OCR Parser & Transaction Auto-Filler.
 * Uses smart pattern recognition heuristics for Indian merchants, UPI screenshots,
 * POS receipts, and invoice breakdowns without requiring server costs.
 * Exposes: window.LM_ReceiptOCR
 * ─────────────────────────────────────────────────────────────
 */
(function () {
  'use strict';

  // Recognized Indian & Global Merchants with default categories
  const MERCHANT_PATTERNS = [
    { regex: /swiggy/i, name: 'Swiggy', category: 'Food & Dining' },
    { regex: /zomato/i, name: 'Zomato', category: 'Food & Dining' },
    { regex: /blinkit|zepto|instamart|bigbasket|dunzo/i, name: 'Quick Commerce / Grocery', category: 'Groceries' },
    { regex: /amazon|amzn/i, name: 'Amazon', category: 'Shopping' },
    { regex: /flipkart/i, name: 'Flipkart', category: 'Shopping' },
    { regex: /myntra|ajio|zara|h&m/i, name: 'Apparel & Fashion', category: 'Shopping' },
    { regex: /uber|ola|rapido|namma yatri/i, name: 'Ride Hailing', category: 'Transportation' },
    { regex: /shell|hpcl|bpcl|ioc|petrol|fuel/i, name: 'Fuel Station', category: 'Fuel' },
    { regex: /dmart|spencer|more retail|reliance fresh|smart point/i, name: 'Supermarket / DMart', category: 'Groceries' },
    { regex: /bookmyshow|pvr|inox|cinemas/i, name: 'Entertainment / Movies', category: 'Entertainment' },
    { regex: /netflix|spotify|hotstar|youtube|prime video|apple\.com/i, name: 'Subscription', category: 'Subscriptions' },
    { regex: /apollo|pharmeasy|netmeds|medplus|hospital|clinic/i, name: 'Healthcare / Pharmacy', category: 'Health' },
    { regex: /bescom|tneb|electricity|airtel|jio|vodafone|wifi|broadband/i, name: 'Utility Bill', category: 'Bills' },
    { regex: /irctc|makemytrip|goibibo|indigo|air india|booking\.com/i, name: 'Travel & Bookings', category: 'Travel' }
  ];

  /**
   * Parse extracted raw text or OCR string to structured transaction data
   */
  function parseReceiptText(text) {
    if (!text || typeof text !== 'string') {
      return { amount: 0, merchant: '', date: '', category: 'General', confidence: 0 };
    }

    const cleanText = text.replace(/,/g, '');
    let matchedMerchant = 'Store / Merchant';
    let matchedCategory = 'Shopping';
    let maxAmount = 0;
    let detectedDate = '';

    // 1. Detect Merchant & Category
    for (const m of MERCHANT_PATTERNS) {
      if (m.regex.test(cleanText)) {
        matchedMerchant = m.name;
        matchedCategory = m.category;
        break;
      }
    }

    // 2. Extract Final Payable Total (rank Grand/Net/Total above Subtotal/Discount/Savings)
    const labeledMatch = cleanText.match(/(?:grand\s*total|net\s*(?:amount|payable)|amount\s*paid|paid\s*amount|final\s*total|invoice\s*total)[\s:=₹rs\.]*([\d,]+(?:\.[\d]{1,2})?)/i);
    if (labeledMatch && labeledMatch[1]) {
      const val = parseFloat(labeledMatch[1].replace(/,/g, ''));
      if (val > 0 && val < 500000) maxAmount = val;
    }

    if (!maxAmount) {
      const totalLines = cleanText.split(/\r?\n/).filter(l => /\btotal\b/i.test(l) && !/\b(?:sub[\s\-]*total|discount|save|tax)\b/i.test(l));
      for (const tl of totalLines.reverse()) {
        const tm = tl.match(/([\d,]+(?:\.[\d]{1,2})?)\s*$/);
        if (tm && tm[1]) {
          const val = parseFloat(tm[1].replace(/,/g, ''));
          if (val > 0 && val < 500000) { maxAmount = val; break; }
        }
      }
    }

    if (!maxAmount) {
      const currencyRegex = /(?:₹|rs\.?|inr|debited|paid|transfer(?:red)?(?:\s+of)?)\s*[:=]?\s*([\d,]+(?:\.[\d]{1,2})?)/gi;
      const candidates = [];
      let m;
      while ((m = currencyRegex.exec(cleanText)) !== null) {
        const prefix = cleanText.slice(Math.max(0, m.index - 18), m.index).toLowerCase();
        if (/(?:save|discount|cashback|off|gst|cgst|sgst|subtotal)\s*:?\s*$/.test(prefix)) continue;
        const val = parseFloat(m[1].replace(/,/g, ''));
        if (val > 0 && val < 500000) candidates.push(val);
      }
      if (candidates.length > 0) maxAmount = candidates[candidates.length - 1];
    }

    // Fallback: search for numbers with decimals
    if (!maxAmount) {
      const allNumbers = cleanText.match(/\b\d{2,6}\.\d{2}\b/g);
      if (allNumbers && allNumbers.length > 0) {
        const numericValues = allNumbers.map(n => parseFloat(n)).filter(n => n > 10 && n < 500000);
        if (numericValues.length > 0) {
          maxAmount = Math.max(...numericValues);
        }
      }
    }

    // 3. Extract Date (DD/MM/YYYY, YYYY-MM-DD, DD-Mon-YYYY)
    const dateMatch = cleanText.match(/(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2,4})/) ||
                      cleanText.match(/(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
    if (dateMatch) {
      try {
        let yr, mo, da;
        if (dateMatch[1].length === 4) {
          yr = dateMatch[1];
          mo = dateMatch[2].padStart(2, '0');
          da = dateMatch[3].padStart(2, '0');
        } else {
          da = dateMatch[1].padStart(2, '0');
          mo = dateMatch[2].padStart(2, '0');
          yr = dateMatch[3].length === 2 ? '20' + dateMatch[3] : dateMatch[3];
        }
        detectedDate = `${yr}-${mo}-${da}`;
      } catch (e) {}
    }

    if (!detectedDate) {
      detectedDate = new Date().toISOString().slice(0, 10);
    }

    return {
      amount: maxAmount || 0,
      merchant: matchedMerchant,
      category: matchedCategory,
      date: detectedDate,
      paymentMode: /upi|gpay|phonepe|paytm/i.test(cleanText) ? 'UPI' : /card|visa|mastercard|rupay/i.test(cleanText) ? 'Credit Card' : 'Cash',
      rawText: text.slice(0, 500),
      confidence: (maxAmount > 0 ? 0.6 : 0.2) + (matchedMerchant !== 'Store / Merchant' ? 0.3 : 0)
    };
  }

  /**
   * UI Modal for Scanning Receipts with Live Preview & Auto-fill
   */
  function openReceiptScannerModal(onFillCallback) {
    const existing = document.getElementById('lm-receipt-ocr-modal');
    if (existing) existing.remove();

    const modal = document.createElement('div');
    modal.id = 'lm-receipt-ocr-modal';
    modal.className = 'modal-overlay show';
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.85);z-index:999999;display:flex;align-items:center;justify-content:center;padding:16px;backdrop-filter:blur(8px);';

    modal.innerHTML = `
      <div style="background:var(--card-bg, #111420);border:1px solid var(--border, #262f45);border-radius:20px;max-width:540px;width:100%;box-shadow:0 24px 60px rgba(0,0,0,0.8);overflow:hidden;color:var(--text, #f1f4fd);font-family:Inter,-apple-system,sans-serif;">
        <!-- Header -->
        <div style="padding:16px 20px;border-bottom:1px solid var(--border, #262f45);display:flex;justify-content:space-between;align-items:center;background:rgba(255,255,255,0.02);">
          <div style="display:flex;align-items:center;gap:10px;">
            <span style="font-size:20px;">📸</span>
            <div>
              <div style="font-size:15px;font-weight:700;">AI Smart Receipt & Bill Scanner</div>
              <div style="font-size:11px;color:var(--text-3, #7b88aa);">Instant OCR & Auto-Categorization</div>
            </div>
          </div>
          <button id="ocrCloseBtn" style="background:none;border:none;color:var(--text-3,#8896b8);font-size:22px;cursor:pointer;">&times;</button>
        </div>

        <!-- Body -->
        <div style="padding:20px;display:flex;flex-direction:column;gap:16px;">
          <div id="ocrDropZone" style="border:2px dashed var(--border, #3a4563);border-radius:14px;padding:28px 16px;text-align:center;cursor:pointer;transition:all .2s ease;background:rgba(255,255,255,0.01);">
            <div style="font-size:36px;margin-bottom:8px;">🧾</div>
            <div style="font-size:13px;font-weight:600;">Upload Receipt, Bill or UPI Screenshot</div>
            <div style="font-size:11px;color:var(--text-3, #7b88aa);margin-top:4px;">Supports JPG, PNG, WebP · Drag & Drop or Click</div>
            <input type="file" id="ocrFileInput" accept="image/*" style="display:none;" />
          </div>

          <!-- Preview & Editable Extracted Fields -->
          <div id="ocrResultsWrap" style="display:none;background:rgba(16,185,129,0.05);border:1px solid rgba(16,185,129,0.3);border-radius:12px;padding:14px;">
            <div style="font-size:12px;font-weight:700;color:#10b981;margin-bottom:8px;display:flex;align-items:center;justify-content:space-between;gap:6px;">
              <span>✅ Extracted Receipt Details (Editable)</span>
              <span id="ocrEngineBadge" style="font-size:10px;color:var(--text-3,#94a3b8);font-weight:500;"></span>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;font-size:12px;">
              <div>
                <label style="color:var(--text-3, #8896b8);font-size:10px;display:block;margin-bottom:2px;">Merchant / Note</label>
                <input id="ocrResMerchant" type="text" class="form-input" style="padding:6px 8px;font-size:12.5px;width:100%;" />
              </div>
              <div>
                <label style="color:var(--text-3, #8896b8);font-size:10px;display:block;margin-bottom:2px;">Total Amount (₹)</label>
                <input id="ocrResAmount" type="number" step="0.01" min="0" class="form-input" style="padding:6px 8px;font-size:12.5px;width:100%;font-weight:700;color:#10b981;" />
              </div>
              <div>
                <label style="color:var(--text-3, #8896b8);font-size:10px;display:block;margin-bottom:2px;">Category</label>
                <input id="ocrResCategory" type="text" class="form-input" style="padding:6px 8px;font-size:12.5px;width:100%;" />
              </div>
              <div>
                <label style="color:var(--text-3, #8896b8);font-size:10px;display:block;margin-bottom:2px;">Date</label>
                <input id="ocrResDate" type="date" class="form-input" style="padding:6px 8px;font-size:12.5px;width:100%;" />
              </div>
            </div>
          </div>

          <!-- Manual text paste fallback -->
          <div>
            <details style="font-size:11px;color:var(--text-3,#8896b8);">
              <summary style="cursor:pointer;margin-bottom:6px;">Or paste SMS / receipt text manually</summary>
              <textarea id="ocrTextManual" placeholder="Paste SMS e.g. 'Rs. 450.00 spent on Swiggy on 02-Oct-2026 via UPI'" style="width:100%;height:60px;background:var(--bg,#0a0f1a);border:1px solid var(--border,#262f45);border-radius:8px;padding:8px;color:#fff;font-size:11px;resize:vertical;"></textarea>
              <button id="ocrParseTextBtn" style="margin-top:6px;padding:5px 12px;background:var(--surface,#1a2234);border:1px solid var(--border,#262f45);border-radius:6px;color:#fff;font-size:11px;cursor:pointer;">Parse Text</button>
            </details>
          </div>
        </div>

        <!-- Footer -->
        <div style="padding:14px 20px;border-top:1px solid var(--border,#262f45);display:flex;justify-content:flex-end;gap:10px;background:rgba(255,255,255,0.02);">
          <button id="ocrCancelBtn" style="padding:8px 16px;background:transparent;border:1px solid var(--border,#262f45);border-radius:8px;color:var(--text,#e8eaf6);font-size:12px;cursor:pointer;">Cancel</button>
          <button id="ocrApplyBtn" disabled style="padding:8px 18px;background:linear-gradient(135deg,#10b981,#059669);border:none;border-radius:8px;color:#fff;font-weight:700;font-size:12px;cursor:pointer;opacity:0.5;">Auto-Fill Transaction</button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    const closeBtn = document.getElementById('ocrCloseBtn');
    const cancelBtn = document.getElementById('ocrCancelBtn');
    const dropZone = document.getElementById('ocrDropZone');
    const fileInput = document.getElementById('ocrFileInput');
    const resultsWrap = document.getElementById('ocrResultsWrap');
    const applyBtn = document.getElementById('ocrApplyBtn');
    const parseTextBtn = document.getElementById('ocrParseTextBtn');
    const textManual = document.getElementById('ocrTextManual');

    let currentParsedData = null;
    let selectedFile = null;

    const closeModal = () => modal.remove();
    closeBtn.onclick = closeModal;
    cancelBtn.onclick = closeModal;

    dropZone.onclick = () => fileInput.click();

    async function handleFile(file) {
      if (!file || !file.type.startsWith('image/')) {
        if (typeof showToast === 'function') showToast('Please select a valid image file', 'warning');
        return;
      }
      selectedFile = file;
      const escName = String(file.name || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      dropZone.innerHTML = `
        <div style="font-size:24px;">🔄</div>
        <div style="font-size:12px;font-weight:600;margin-top:6px;">Running on-device text scan...</div>
      `;

      let detectedText = '';
      let engineMode = 'Editable Manual + Filename';

      // Attempt native browser on-device OCR (TextDetector API on Chrome / Android WebView)
      if (typeof window !== 'undefined' && typeof window.TextDetector === 'function' && typeof createImageBitmap === 'function') {
        try {
          const bmp = await createImageBitmap(file);
          const detector = new window.TextDetector();
          const blocks = await detector.detect(bmp);
          if (bmp && typeof bmp.close === 'function') bmp.close();
          if (Array.isArray(blocks) && blocks.length > 0) {
            detectedText = blocks.map(b => b.rawValue || '').filter(Boolean).join('\n');
            if (detectedText.trim()) engineMode = 'On-Device TextDetector OCR';
          }
        } catch (ocrErr) {}
      }

      const sourceText = detectedText.trim() ? detectedText : file.name;
      const parsed = parseReceiptText(sourceText);
      if (!detectedText.trim() && parsed.amount === 0) {
        engineMode = 'Image Ready — Review / Enter Amount';
      }

      currentParsedData = parsed;
      dropZone.innerHTML = `
        <div style="font-size:24px;">🖼️</div>
        <div style="font-size:12px;font-weight:600;color:#10b981;">${escName}</div>
        <div style="font-size:10px;color:var(--text-3,#8896b8);">${(file.size / 1024).toFixed(1)} KB (WebP Private Vault Ready)</div>
      `;

      document.getElementById('ocrResMerchant').value = parsed.merchant || '';
      document.getElementById('ocrResAmount').value = parsed.amount > 0 ? parsed.amount.toFixed(2) : '';
      document.getElementById('ocrResCategory').value = parsed.category || 'Shopping';
      document.getElementById('ocrResDate').value = parsed.date || new Date().toISOString().slice(0, 10);
      const badgeEl = document.getElementById('ocrEngineBadge');
      if (badgeEl) badgeEl.textContent = engineMode;

      resultsWrap.style.display = 'block';
      applyBtn.disabled = false;
      applyBtn.style.opacity = '1';
    }

    fileInput.onchange = (e) => {
      if (e.target.files && e.target.files[0]) handleFile(e.target.files[0]);
    };

    parseTextBtn.onclick = () => {
      const text = textManual.value.trim();
      if (!text) return;
      const parsed = parseReceiptText(text);
      currentParsedData = parsed;

      document.getElementById('ocrResMerchant').value = parsed.merchant || '';
      document.getElementById('ocrResAmount').value = parsed.amount > 0 ? parsed.amount.toFixed(2) : '';
      document.getElementById('ocrResCategory').value = parsed.category || 'Shopping';
      document.getElementById('ocrResDate').value = parsed.date || new Date().toISOString().slice(0, 10);
      const badgeEl = document.getElementById('ocrEngineBadge');
      if (badgeEl) badgeEl.textContent = 'SMS / Text Parser';

      resultsWrap.style.display = 'block';
      applyBtn.disabled = false;
      applyBtn.style.opacity = '1';
    };

    applyBtn.onclick = async () => {
      const finalData = Object.assign({}, currentParsedData || {}, {
        merchant: document.getElementById('ocrResMerchant')?.value?.trim() || 'Receipt Expense',
        amount: parseFloat(document.getElementById('ocrResAmount')?.value || 0) || 0,
        category: document.getElementById('ocrResCategory')?.value?.trim() || 'Other',
        date: document.getElementById('ocrResDate')?.value || new Date().toISOString().slice(0, 10)
      });

      let uploadedRecord = null;
      if (selectedFile && window.LM_ReceiptVault) {
        try {
          uploadedRecord = await window.LM_ReceiptVault.uploadReceipt(selectedFile, {
            merchant: finalData.merchant,
            amount: finalData.amount,
            date: finalData.date,
            fileName: selectedFile.name
          });
        } catch (e) {
          console.warn('[ReceiptOCR] Receipt vault upload error:', e);
        }
      }
      if (uploadedRecord && uploadedRecord.id) {
        finalData.receiptId = uploadedRecord.id;
      }

      if (typeof onFillCallback === 'function') {
        onFillCallback(finalData);
      } else {
        const descEl = document.getElementById('tx_note') || document.getElementById('desc') || document.getElementById('txDescription');
        const amtEl = document.getElementById('tx_amount') || document.getElementById('amount') || document.getElementById('txAmount');
        const catEl = document.getElementById('tx_category') || document.getElementById('category') || document.getElementById('txCategory');
        const dateEl = document.getElementById('tx_date') || document.getElementById('date') || document.getElementById('txDate');

        if (amtEl || descEl) {
          if (descEl) descEl.value = finalData.merchant;
          if (amtEl && finalData.amount > 0) amtEl.value = finalData.amount;
          if (catEl && finalData.category) catEl.value = finalData.category;
          if (dateEl && finalData.date) dateEl.value = finalData.date;
        } else if (typeof window.openAddTransactionModal === 'function') {
          window.openAddTransactionModal({
            type: 'out',
            amount: finalData.amount > 0 ? finalData.amount : '',
            category: finalData.category || 'Other',
            note: finalData.merchant || '',
            date: finalData.date,
            receiptId: finalData.receiptId || ''
          });
        }

        if (typeof showToast === 'function') {
          showToast(`✅ Auto-filled: ${finalData.merchant} (₹${finalData.amount})`, 'success');
        }
      }

      closeModal();
    };
  }

  window.LM_ReceiptOCR = {
    parseReceiptText,
    openReceiptScannerModal
  };

  console.log('[LM] ReceiptOCR AI scanner ready.');
})();
