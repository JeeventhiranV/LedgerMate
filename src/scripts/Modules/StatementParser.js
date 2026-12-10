/**
 * LedgerMate – StatementParser.js
 * ─────────────────────────────────────────────────────────────
 * Smart Bank Statement (CSV & Password-Protected PDF) Importer
 * with Automated Bank Reconciliation & Discrepancy Detection.
 *
 * Exposes: window.LM_StatementParser
 * ─────────────────────────────────────────────────────────────
 */
(function () {
  'use strict';

  // Supported Date Formats normalizer
  function parseFlexibleDate(str) {
    if (!str) return new Date().toISOString().slice(0, 10);
    str = String(str).trim();

    // Already YYYY-MM-DD
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;

    // DD/MM/YYYY or DD-MM-YYYY
    var ddmmyyyy = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
    if (ddmmyyyy) {
      var d = ddmmyyyy[1].padStart(2, '0');
      var m = ddmmyyyy[2].padStart(2, '0');
      var y = ddmmyyyy[3];
      return `${y}-${m}-${d}`;
    }

    // MM/DD/YYYY
    var mmddyyyy = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
    // DD-Mon-YYYY (e.g., 15-Aug-2024 or 15 Aug 2024)
    var months = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };
    var ddmon = str.match(/^(\d{1,2})[\s\-]([A-Za-z]{3})[\s\-](\d{2,4})/);
    if (ddmon) {
      var day = ddmon[1].padStart(2, '0');
      var mon = months[ddmon[2].toLowerCase()] || '01';
      var yr = ddmon[3].length === 2 ? '20' + ddmon[3] : ddmon[3];
      return `${yr}-${mon}-${day}`;
    }

    // Fallback native Date parse
    var parsed = new Date(str);
    if (!isNaN(parsed.getTime())) {
      return parsed.toISOString().slice(0, 10);
    }

    return new Date().toISOString().slice(0, 10);
  }

  // Safe HTML escaper for statement narrations
  function _esc(str) {
    if (typeof window !== 'undefined' && typeof window.escapeHtml === 'function') {
      return window.escapeHtml(str);
    }
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // Delimiter auto-detection for CSV/TSV/pipe-separated text statements
  function detectDelimiter(sample) {
    var firstLines = String(sample || '').split(/\r?\n/).slice(0, 8).join('\n');
    var counts = { ',': 0, '\t': 0, ';': 0, '|': 0 };
    Object.keys(counts).forEach(function (d) {
      counts[d] = (firstLines.split(d).length - 1);
    });
    var best = ',', bestCount = counts[','];
    Object.keys(counts).forEach(function (d) {
      if (counts[d] > bestCount) { best = d; bestCount = counts[d]; }
    });
    return best;
  }

  // Robust Delimited Line Parser (CSV, TSV, Semicolon, Pipe)
  function parseCSV(text, delimiter) {
    var sep = delimiter || detectDelimiter(text);
    var lines = [];
    var row = [''];
    var inQuotes = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i], next = text[i + 1];
      if (c === '"') {
        if (inQuotes && next === '"') { row[row.length - 1] += '"'; i++; }
        else { inQuotes = !inQuotes; }
      } else if (c === sep && !inQuotes) {
        row.push('');
      } else if ((c === '\r' || c === '\n') && !inQuotes) {
        if (c === '\r' && next === '\n') { i++; }
        if (row.length > 1 || row[0] !== '') { lines.push(row); }
        row = [''];
      } else {
        row[row.length - 1] += c;
      }
    }
    if (row.length > 1 || row[0] !== '') lines.push(row);
    return lines;
  }

  // Clean currency strings: "₹ 1,250.00 Cr" -> 1250.00
  function cleanAmount(val) {
    if (val == null) return 0;
    var s = String(val).replace(/[^0-9.-]/g, '');
    var n = parseFloat(s);
    return isNaN(n) ? 0 : Math.abs(n);
  }

  // Detect column mapping based on header names
  function detectColumns(headers) {
    var map = { date: -1, desc: -1, debit: -1, credit: -1, amount: -1, type: -1, balance: -1 };
    headers.forEach(function (h, idx) {
      var low = h.toLowerCase().trim().replace(/[^a-z0-9]/g, '');
      if (map.date === -1 && (low.includes('date') || low.includes('txn') || low.includes('value'))) {
        map.date = idx;
      } else if (map.desc === -1 && (low.includes('desc') || low.includes('narration') || low.includes('particular') || low.includes('payee') || low.includes('detail') || low.includes('remark'))) {
        map.desc = idx;
      } else if (map.debit === -1 && (low.includes('debit') || low.includes('dr') || low.includes('withdrawal') || low.includes('spent') || low.includes('paidout'))) {
        map.debit = idx;
      } else if (map.credit === -1 && (low.includes('credit') || low.includes('cr') || low.includes('deposit') || low.includes('received') || low.includes('paidin'))) {
        map.credit = idx;
      } else if (map.amount === -1 && (low.includes('amount') || low.includes('sum') || low.includes('total'))) {
        map.amount = idx;
      } else if (map.type === -1 && (low.includes('type') || low.includes('crdr') || low.includes('drcr'))) {
        map.type = idx;
      } else if (map.balance === -1 && (low.includes('balance') || low.includes('bal'))) {
        map.balance = idx;
      }
    });
    return map;
  }

  // Mark duplicate transactions against existing ledger (refNo OR date + amount + type)
  function markDuplicates(transactions) {
    var existingTxs = (typeof window !== 'undefined' && window.state && Array.isArray(window.state.transactions))
      ? window.state.transactions
      : [];

    return (transactions || []).map(function (t) {
      var amt = Math.round(Number(t.amount || 0) * 100);
      var ref = String(t.refNo || '').trim().toLowerCase();
      var isDup = existingTxs.some(function (ex) {
        if (ref && ex.refNo && String(ex.refNo).trim().toLowerCase() === ref && ex.date === t.date) {
          return true;
        }
        return (
          ex.date === t.date &&
          Math.abs(Math.round(Number(ex.amount || 0) * 100) - amt) <= 1 &&
          (ex.type || 'out') === (t.type || 'out')
        );
      });
      var smartCat = t.category;
      if ((!smartCat || smartCat === 'Other') && typeof window !== 'undefined' && window.LM_CategoryRules?.suggestCategory) {
        smartCat = window.LM_CategoryRules.suggestCategory(t.name, t.type);
      }
      if ((!smartCat || smartCat === 'Other') && typeof window !== 'undefined' && window.LM_PDFStatementParser?.guessCategory) {
        smartCat = window.LM_PDFStatementParser.guessCategory(t.name);
      }
      return Object.assign({}, t, {
        category: smartCat || 'Other',
        _initialCategory: smartCat || 'Other',
        isDuplicate: isDup,
        selected: !isDup
      });
    });
  }

  // Parse structured 2D rows (from CSV, XLSX, DOCX tables, or HTML-XLS exports)
  function parseStructuredRows(rows, meta) {
    if (!rows || rows.length < 2) {
      return { error: 'Document contains insufficient table rows to import.' };
    }

    var headerIdx = -1;
    var colMap = null;
    for (var r = 0; r < Math.min(rows.length, 25); r++) {
      var map = detectColumns(rows[r].map(function (c) { return String(c || ''); }));
      if (map.date !== -1 && (map.amount !== -1 || (map.debit !== -1 && map.credit !== -1) || map.debit !== -1 || map.desc !== -1)) {
        headerIdx = r;
        colMap = map;
        break;
      }
    }

    if (headerIdx === -1 || !colMap) {
      return { error: 'Could not identify Date & Amount columns in table.' };
    }

    var rawTxs = [];
    for (var i = headerIdx + 1; i < rows.length; i++) {
      var row = rows[i];
      if (!row || row.length <= 1 || !row[colMap.date]) continue;
      var rawDate = String(row[colMap.date] || '').trim();
      if (!rawDate || /opening|closing|total|balance|statement/i.test(rawDate)) continue;

      var date = parseFlexibleDate(rawDate);
      var desc = colMap.desc !== -1 ? (String(row[colMap.desc] || 'Bank Transaction')).trim() : 'Bank Transaction';

      var amount = 0;
      var type = 'out';

      if (colMap.debit !== -1 || colMap.credit !== -1) {
        var deb = colMap.debit !== -1 ? cleanAmount(row[colMap.debit]) : 0;
        var cred = colMap.credit !== -1 ? cleanAmount(row[colMap.credit]) : 0;
        if (cred > 0 && deb === 0) {
          amount = cred;
          type = 'in';
        } else if (deb > 0) {
          amount = deb;
          type = 'out';
        }
      }
      if (amount === 0 && colMap.amount !== -1) {
        var rawAmtStr = String(row[colMap.amount] || '').trim();
        amount = cleanAmount(rawAmtStr);
        if (/cr\b/i.test(rawAmtStr) || rawAmtStr.startsWith('+')) type = 'in';
        if (colMap.type !== -1) {
          var tStr = String(row[colMap.type] || '').toLowerCase();
          if (tStr.includes('cr') || tStr.includes('credit') || tStr.includes('deposit') || tStr.includes('in')) {
            type = 'in';
          }
        }
      }

      if (amount <= 0) continue;

      var refMatch = desc.match(/(?:UPI|IMPS|NEFT|CHQ|REF|TXN)[-\/\s:]?([A-Za-z0-9]{6,})/i);
      var refNo = refMatch ? refMatch[0].replace(/\s+/g, '') : '';

      var category = 'Other';
      if (typeof window !== 'undefined' && window.LM_CategoryRules?.suggestCategory) {
        category = window.LM_CategoryRules.suggestCategory(desc, type);
      }
      if ((!category || category === 'Other') && typeof window !== 'undefined' && window.LM_PDFStatementParser?.guessCategory) {
        category = window.LM_PDFStatementParser.guessCategory(desc);
      }

      rawTxs.push({
        id: 'stmt_tx_' + Math.random().toString(36).slice(2, 9) + '_' + Date.now().toString(36),
        date: date,
        name: desc,
        amount: amount,
        type: type,
        category: category,
        refNo: refNo,
        notes: 'Imported via Monthly Statement',
        tags: 'Statement Import'
      });
    }

    if (!rawTxs.length) {
      return { error: 'No valid transaction rows found in statement.' };
    }

    var transactions = markDuplicates(rawTxs);
    var fullText = rows.slice(0, 15).map(function (r) { return r.join(' '); }).join(' ');
    var bank = (meta && meta.bank) || (typeof window !== 'undefined' && window.LM_PDFStatementParser?.detectBankProfile?.(fullText)) || 'GENERIC';

    return {
      bank: bank,
      isCreditCard: !!(meta && meta.isCreditCard) || (typeof window !== 'undefined' && window.LM_PDFStatementParser?.isCreditCardStatement?.(fullText)),
      fileName: (meta && meta.fileName) || '',
      totalRows: rows.length,
      parsedTransactions: transactions.length,
      duplicates: transactions.filter(function (t) { return t.isDuplicate; }).length,
      transactions: transactions
    };
  }

  // Main CSV Statement Parser
  function parseStatement(csvContent, meta) {
    var rows = parseCSV(csvContent);
    if (!rows || rows.length < 2) {
      // Fallback: unstructured TXT bank statement lines via PDFStatementParser.parseTextLines
      if (typeof window !== 'undefined' && window.LM_PDFStatementParser) {
        var textLines = String(csvContent || '').split(/\r?\n/);
        var bankProf = window.LM_PDFStatementParser.detectBankProfile(csvContent);
        var lineTxs = window.LM_PDFStatementParser.parseTextLines(textLines, bankProf);
        if (lineTxs.length > 0) {
          var finalTxs = markDuplicates(lineTxs);
          return {
            bank: bankProf,
            isCreditCard: window.LM_PDFStatementParser.isCreditCardStatement?.(csvContent) || false,
            fileName: (meta && meta.fileName) || '',
            parsedTransactions: finalTxs.length,
            duplicates: finalTxs.filter(function (t) { return t.isDuplicate; }).length,
            transactions: finalTxs
          };
        }
      }
      return { error: 'File is empty or contains insufficient statement data.' };
    }
    return parseStructuredRows(rows, meta);
  }

  // Unified File Buffer Parser (.pdf, .docx, .xlsx, .xls, .csv, .tsv, .txt)
  async function parseFileBuffer(arrayBuffer, fileName, password) {
    var nameLower = String(fileName || '').toLowerCase();

    if (nameLower.endsWith('.pdf')) {
      if (!window.LM_PDFStatementParser) throw new Error('PDF parser engine not loaded');
      var pdfRes = await window.LM_PDFStatementParser.parsePDFBuffer(arrayBuffer, password || '');
      if (pdfRes && pdfRes.requiresPassword) return pdfRes;
      if (pdfRes && Array.isArray(pdfRes.transactions)) {
        pdfRes.transactions = markDuplicates(pdfRes.transactions);
        pdfRes.duplicates = pdfRes.transactions.filter(function (t) { return t.isDuplicate; }).length;
        pdfRes.fileName = fileName;
      }
      return pdfRes;
    }

    if (nameLower.endsWith('.docx')) {
      if (!window.LM_DocumentZipReader) throw new Error('DOCX reader module not loaded');
      var docx = await window.LM_DocumentZipReader.extractDocxRows(arrayBuffer);
      if (docx.rows && docx.rows.length >= 2) {
        var tableRes = parseStructuredRows(docx.rows, { fileName: fileName });
        if (!tableRes.error) return tableRes;
      }
      if (window.LM_PDFStatementParser && docx.lines && docx.lines.length) {
        var bankD = window.LM_PDFStatementParser.detectBankProfile(docx.fullText);
        var lineD = window.LM_PDFStatementParser.parseTextLines(docx.lines, bankD);
        if (lineD.length) {
          var dedupD = markDuplicates(lineD);
          return {
            bank: bankD,
            isCreditCard: window.LM_PDFStatementParser.isCreditCardStatement?.(docx.fullText) || false,
            fileName: fileName,
            parsedTransactions: dedupD.length,
            duplicates: dedupD.filter(function (t) { return t.isDuplicate; }).length,
            transactions: dedupD
          };
        }
      }
      return { error: 'No recognizable bank statement table or transaction lines found in this .docx document.' };
    }

    if (nameLower.endsWith('.xlsx')) {
      if (!window.LM_DocumentZipReader) throw new Error('XLSX reader module not loaded');
      var xlsx = await window.LM_DocumentZipReader.extractXlsxRows(arrayBuffer);
      return parseStructuredRows(xlsx.rows, { fileName: fileName });
    }

    if (nameLower.endsWith('.xls')) {
      var rawHtml = new TextDecoder('utf-8', { fatal: false }).decode(new Uint8Array(arrayBuffer));
      if (/<table|<tr/i.test(rawHtml) && window.LM_DocumentZipReader) {
        var htmlRes = window.LM_DocumentZipReader.extractHtmlTableRows(rawHtml);
        return parseStructuredRows(htmlRes.rows, { fileName: fileName });
      }
      if (/[,;\t]/.test(rawHtml) && !rawHtml.slice(0, 8).includes('\ufffd')) {
        return parseStatement(rawHtml, { fileName: fileName });
      }
      return { error: 'Legacy binary .xls (Excel 97–2003) detected. Please save/export as .xlsx, .csv, or .pdf from your bank or spreadsheet app.' };
    }

    var textContent = new TextDecoder('utf-8').decode(new Uint8Array(arrayBuffer));
    return parseStatement(textContent, { fileName: fileName });
  }

  // Show Password Prompt for Encrypted PDFs
  function showPasswordModal(onUnlock) {
    var modal = document.createElement('div');
    modal.className = 'modal-overlay show';
    modal.id = 'lm-stmt-password-modal';
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.75);backdrop-filter:blur(6px);z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px;';

    modal.innerHTML = `
      <div style="background:var(--surface-card,#0c1026);border:1px solid var(--border,rgba(255,255,255,0.1));border-radius:18px;max-width:440px;width:100%;padding:24px;box-shadow:0 16px 40px rgba(0,0,0,0.6);">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
          <h3 style="margin:0;font-size:17px;font-weight:700;color:var(--text,#f1f5f9);display:flex;align-items:center;gap:8px;">
            <span>🔒</span> Password-Protected Statement
          </h3>
          <button id="lm-pwd-close" style="background:none;border:none;color:var(--text-3,#64748b);font-size:20px;cursor:pointer;">×</button>
        </div>
        <p style="font-size:13px;color:var(--text-2,#94a3b8);line-height:1.5;margin-bottom:16px;">
          This PDF statement is encrypted by your bank. Your password is processed 100% in your browser and never leaves your device.
        </p>
        <div style="background:rgba(0,240,255,0.06);border:1px solid rgba(0,240,255,0.2);border-radius:10px;padding:12px;margin-bottom:16px;font-size:12px;color:var(--teal,#00f0ff);line-height:1.4;">
          <strong>💡 Standard Bank Password Formats:</strong><br>
          • <strong>HDFC/ICICI:</strong> PAN in UPPERCASE + DOB (DDMMYYYY)<br>
          • <strong>SBI:</strong> Last 5 digits of Account + DOB (DDMMYYYY)<br>
          • <strong>Axis/Kotak:</strong> First 4 letters of name + DOB (DDMM)
        </div>
        <div style="margin-bottom:20px;">
          <label style="display:block;font-size:12px;font-weight:600;color:var(--text-2,#94a3b8);margin-bottom:6px;">Statement Password</label>
          <input type="password" id="lm-pwd-input" placeholder="Enter bank PDF password" style="width:100%;box-sizing:border-box;padding:10px 14px;background:var(--bg3,#111736);border:1px solid var(--border,rgba(255,255,255,0.12));border-radius:8px;color:#fff;font-size:14px;outline:none;" />
        </div>
        <div style="display:flex;justify-content:flex-end;gap:10px;">
          <button id="lm-pwd-cancel" style="padding:8px 16px;background:transparent;border:1px solid var(--border,rgba(255,255,255,0.12));border-radius:8px;color:var(--text-2,#94a3b8);cursor:pointer;">Cancel</button>
          <button id="lm-pwd-submit" style="padding:8px 20px;background:linear-gradient(135deg,#00f0ff,#38bdf8);border:none;border-radius:8px;color:#070914;font-weight:700;cursor:pointer;">Unlock & Parse</button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    const input = document.getElementById('lm-pwd-input');
    input.focus();

    function close() { modal.remove(); }
    document.getElementById('lm-pwd-close').onclick = close;
    document.getElementById('lm-pwd-cancel').onclick = close;

    document.getElementById('lm-pwd-submit').onclick = function () {
      const pwd = input.value.trim();
      if (!pwd) {
        if (typeof showToast === 'function') showToast('Please enter password', 'warning');
        return;
      }
      close();
      if (typeof onUnlock === 'function') onUnlock(pwd);
    };

    input.onkeydown = function(e) {
      if (e.key === 'Enter') document.getElementById('lm-pwd-submit').click();
    };
  }

  // Show Import Modal with Account Linking, Smart Categorization & Reconciliation Trigger
  function showImportModal(parsedResult) {
    var existingModal = document.getElementById('lm-stmt-modal');
    if (existingModal) existingModal.remove();

    var txs = Array.isArray(parsedResult.transactions) ? parsedResult.transactions : [];
    var bankBadge = (parsedResult.bank && parsedResult.bank !== 'GENERIC') ? parsedResult.bank : '';
    var fileLabel = parsedResult.fileName ? _esc(parsedResult.fileName) : 'Monthly Statement';

    // Build target accounts & credit cards options
    var cards = (typeof window !== 'undefined' && window.state && Array.isArray(window.state.credit_cards))
      ? window.state.credit_cards
      : [];
    var existingAccs = new Set(['Bank Account', 'Savings Account', 'UPI', 'Cash']);
    if (typeof window !== 'undefined' && window.state && Array.isArray(window.state.transactions)) {
      window.state.transactions.forEach(function (tx) {
        if (tx && tx.account) existingAccs.add(String(tx.account).trim());
      });
    }
    var accountOptions = Array.from(existingAccs).filter(Boolean).map(function (acc) {
      return { value: acc, label: '🏦 ' + acc, cardId: '' };
    });
    cards.forEach(function (c) {
      var labelName = ((c.bank_name ? c.bank_name + ' ' : '') + (c.card_name || c.name || 'Credit Card')).trim();
      accountOptions.unshift({ value: labelName, label: '💳 ' + labelName + ' (Credit Card)', cardId: c.id || '' });
    });

    // Auto-select matching bank or card if detected
    var defaultTarget = accountOptions.find(function (opt) {
      if (parsedResult.isCreditCard && opt.cardId && bankBadge) {
        return opt.value.toUpperCase().includes(bankBadge);
      }
      return bankBadge && opt.value.toUpperCase().includes(bankBadge);
    }) || accountOptions[0];

    var totExp = txs.filter(t => t.selected && t.type === 'out').reduce((s, t) => s + Number(t.amount || 0), 0);
    var totInc = txs.filter(t => t.selected && t.type === 'in').reduce((s, t) => s + Number(t.amount || 0), 0);

    var modal = document.createElement('div');
    modal.className = 'modal-overlay show';
    modal.id = 'lm-stmt-modal';
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.72);backdrop-filter:blur(5px);z-index:9999;display:flex;align-items:center;justify-content:center;padding:12px;';

    modal.innerHTML = `
      <div style="background:var(--surface-card,#0c1026);border:1px solid var(--border,rgba(255,255,255,0.1));border-radius:16px;max-width:940px;width:100%;max-height:92vh;display:flex;flex-direction:column;box-shadow:0 12px 36px rgba(0,0,0,0.55);overflow:hidden;">
        
        <div style="padding:14px 20px;border-bottom:1px solid var(--border,rgba(255,255,255,0.1));display:flex;justify-content:space-between;align-items:center;gap:12px;">
          <div>
            <h3 style="margin:0;font-size:17px;font-weight:700;color:var(--text,#f1f5f9);display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span>📄</span> ${fileLabel}
              ${bankBadge ? `<span style="font-size:11px;padding:2px 8px;border-radius:999px;background:rgba(0,240,255,0.15);color:#00f0ff;font-weight:700;">${_esc(bankBadge)}</span>` : ''}
              ${parsedResult.isCreditCard ? `<span style="font-size:11px;padding:2px 8px;border-radius:999px;background:rgba(168,85,247,0.15);color:#c084fc;font-weight:700;">Credit Card</span>` : ''}
            </h3>
            <div style="font-size:12px;color:var(--text-2,#94a3b8);margin-top:3px;">
              Parsed ${txs.length} transactions · ${parsedResult.duplicates || 0} duplicates skipped · Auto-categorized with CategoryRules
            </div>
          </div>
          <button id="lm-stmt-close" style="background:none;border:none;color:var(--text-3,#64748b);font-size:24px;cursor:pointer;">×</button>
        </div>

        <div style="padding:10px 20px;background:rgba(0,0,0,0.22);display:flex;flex-wrap:wrap;gap:10px;justify-content:space-between;align-items:center;font-size:12px;border-bottom:1px solid var(--border,rgba(255,255,255,0.06));">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <label style="display:flex;align-items:center;gap:6px;cursor:pointer;color:var(--text,#f1f5f9);font-weight:600;">
              <input type="checkbox" id="lm-stmt-select-all" checked style="cursor:pointer;" /> Select Non-Duplicates
            </label>
            <label style="display:flex;align-items:center;gap:6px;color:var(--text-2,#94a3b8);">
              Account:
              <select id="lm-stmt-target-account" style="background:var(--bg3,#111736);border:1px solid var(--border,rgba(255,255,255,0.12));border-radius:6px;color:#fff;padding:4px 8px;font-size:12px;">
                ${accountOptions.map(opt => `<option value="${_esc(opt.value)}" data-card-id="${_esc(opt.cardId)}" ${defaultTarget && defaultTarget.value === opt.value ? 'selected' : ''}>${_esc(opt.label)}</option>`).join('')}
              </select>
            </label>
          </div>
          <div id="lm-stmt-selected-summary" style="color:var(--teal,#00f0ff);font-weight:600;">
            Selected: ${txs.filter(t => t.selected).length}/${txs.length} · Out: ₹${totExp.toLocaleString('en-IN')} · In: ₹${totInc.toLocaleString('en-IN')}
          </div>
        </div>

        <div style="flex:1;overflow-y:auto;padding:10px 20px;-webkit-overflow-scrolling:touch;">
          <table style="width:100%;border-collapse:collapse;font-size:12px;color:var(--text,#f1f5f9);">
            <thead>
              <tr style="border-bottom:1px solid var(--border,rgba(255,255,255,0.1));text-align:left;color:var(--text-3,#64748b);">
                <th style="padding:8px 4px;width:28px;"></th>
                <th style="padding:8px 6px;">Date</th>
                <th style="padding:8px 6px;">Description / Merchant</th>
                <th style="padding:8px 6px;">Category</th>
                <th style="padding:8px 6px;text-align:right;">Amount</th>
                <th style="padding:8px 6px;text-align:center;">Type</th>
              </tr>
            </thead>
            <tbody>
              ${txs.map((t, idx) => `
                <tr style="border-bottom:1px solid rgba(255,255,255,0.04);${t.isDuplicate ? 'opacity:0.45;background:rgba(239,68,68,0.04);' : ''}">
                  <td style="padding:7px 4px;">
                    <input type="checkbox" class="lm-stmt-row-cb" data-idx="${idx}" ${t.selected ? 'checked' : ''} style="cursor:pointer;" />
                  </td>
                  <td style="padding:7px 6px;white-space:nowrap;font-family:var(--font-m,monospace);">${_esc(t.date)}</td>
                  <td style="padding:7px 6px;min-width:160px;">
                    <input type="text" class="lm-stmt-name-input" data-idx="${idx}" value="${_esc(t.name)}" style="width:100%;background:transparent;border:1px solid transparent;border-radius:4px;color:inherit;padding:2px 4px;font-size:12px;" />
                    ${t.isDuplicate ? '<span style="font-size:10px;color:var(--rose,#f43f5e);font-weight:600;">⚠️ Duplicate</span>' : ''}
                  </td>
                  <td style="padding:7px 6px;">
                    <input type="text" class="lm-stmt-cat-input" data-idx="${idx}" value="${_esc(t.category)}" style="background:var(--bg3,#111736);border:1px solid var(--border,rgba(255,255,255,0.08));border-radius:4px;color:#fff;padding:3px 6px;font-size:11px;width:98px;" />
                  </td>
                  <td style="padding:7px 6px;text-align:right;font-weight:600;white-space:nowrap;font-family:var(--font-m,monospace);color:${t.type === 'in' ? 'var(--emerald,#10b981)' : t.type === 'transfer' ? '#38bdf8' : 'var(--rose,#f43f5e)'};">
                    ${t.type === 'in' ? '+' : t.type === 'transfer' ? '⇄ ' : '−'}₹${Number(t.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </td>
                  <td style="padding:7px 6px;text-align:center;">
                    <select class="lm-stmt-type-select" data-idx="${idx}" style="background:var(--bg3,#111736);border:1px solid var(--border,rgba(255,255,255,0.1));border-radius:6px;color:#fff;font-size:10px;padding:3px 5px;font-weight:600;">
                      <option value="out" ${t.type === 'out' ? 'selected' : ''}>EXPENSE</option>
                      <option value="in" ${t.type === 'in' ? 'selected' : ''}>INCOME</option>
                      <option value="transfer" ${t.type === 'transfer' ? 'selected' : ''}>TRANSFER</option>
                    </select>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>

        <div style="padding:14px 20px;border-top:1px solid var(--border,rgba(255,255,255,0.1));display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
          <button id="lm-stmt-cancel" style="padding:8px 16px;background:transparent;border:1px solid var(--border,rgba(255,255,255,0.1));border-radius:8px;color:var(--text-2,#94a3b8);cursor:pointer;">Cancel</button>
          
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button id="lm-stmt-reconcile-btn" style="padding:9px 16px;background:rgba(0,240,255,0.1);border:1px solid rgba(0,240,255,0.35);border-radius:8px;color:var(--teal,#00f0ff);font-weight:600;cursor:pointer;display:flex;align-items:center;gap:6px;">
              <span>⚖️</span> Reconcile with Ledger
            </button>
            <button id="lm-stmt-commit" style="padding:9px 20px;background:linear-gradient(135deg,#10b981,#059669);border:none;border-radius:8px;color:#fff;font-weight:700;cursor:pointer;box-shadow:0 4px 14px rgba(16,185,129,0.3);">
              ✅ Populate Transactions (${txs.filter(t => t.selected).length})
            </button>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    function updateSelectedSummary() {
      var chosen = txs.filter(t => t.selected);
      var outSum = chosen.filter(t => t.type === 'out').reduce((s, t) => s + Number(t.amount || 0), 0);
      var inSum = chosen.filter(t => t.type === 'in').reduce((s, t) => s + Number(t.amount || 0), 0);
      document.getElementById('lm-stmt-selected-summary').textContent =
        `Selected: ${chosen.length}/${txs.length} · Out: ₹${outSum.toLocaleString('en-IN')} · In: ₹${inSum.toLocaleString('en-IN')}`;
      var commitBtn = document.getElementById('lm-stmt-commit');
      if (commitBtn) commitBtn.textContent = `✅ Populate Transactions (${chosen.length})`;
    }

    document.getElementById('lm-stmt-close').onclick = () => modal.remove();
    document.getElementById('lm-stmt-cancel').onclick = () => modal.remove();

    document.getElementById('lm-stmt-select-all').onchange = function (e) {
      var check = e.target.checked;
      txs.forEach(t => { if (!t.isDuplicate) t.selected = check; });
      modal.querySelectorAll('.lm-stmt-row-cb').forEach(cb => {
        var idx = parseInt(cb.dataset.idx, 10);
        if (!txs[idx].isDuplicate) cb.checked = check;
      });
      updateSelectedSummary();
    };

    modal.querySelectorAll('.lm-stmt-row-cb').forEach(cb => {
      cb.onchange = function () {
        var idx = parseInt(this.dataset.idx, 10);
        txs[idx].selected = this.checked;
        updateSelectedSummary();
      };
    });

    modal.querySelectorAll('.lm-stmt-name-input').forEach(inp => {
      inp.onchange = function () {
        var idx = parseInt(this.dataset.idx, 10);
        txs[idx].name = this.value.trim() || txs[idx].name;
      };
    });

    modal.querySelectorAll('.lm-stmt-cat-input').forEach(inp => {
      inp.onchange = function () {
        var idx = parseInt(this.dataset.idx, 10);
        txs[idx].category = this.value.trim() || 'Other';
        txs[idx]._categoryEdited = true;
      };
    });

    modal.querySelectorAll('.lm-stmt-type-select').forEach(sel => {
      sel.onchange = function () {
        var idx = parseInt(this.dataset.idx, 10);
        txs[idx].type = this.value;
        updateSelectedSummary();
      };
    });

    // Reconcile Button
    document.getElementById('lm-stmt-reconcile-btn').onclick = function () {
      modal.remove();
      showReconciliationModal(parsedResult);
    };

    // Commit batch import to IndexedDB + Category Learning + CloudSync
    document.getElementById('lm-stmt-commit').onclick = async function () {
      var toImport = txs.filter(t => t.selected);
      if (!toImport.length) {
        if (typeof showToast === 'function') showToast('No transactions selected for import.', 'warning');
        return;
      }

      var accSelect = document.getElementById('lm-stmt-target-account');
      var targetAccount = (accSelect && accSelect.value) ? accSelect.value : 'Bank Account';
      var selectedOption = accSelect && accSelect.options ? accSelect.options[accSelect.selectedIndex] : null;
      var targetCardId = (selectedOption && selectedOption.dataset && selectedOption.dataset.cardId) ? selectedOption.dataset.cardId : '';

      this.disabled = true;
      this.textContent = 'Populating Ledger...';

      try {
        var count = 0;
        for (var t of toImport) {
          var newTx = {
            id: t.id || ('tx_' + Math.random().toString(36).slice(2, 9) + '_' + Date.now().toString(36)),
            date: t.date,
            amount: t.amount,
            type: t.type,
            category: t.category || 'Other',
            account: targetAccount,
            note: t.name,
            refNo: t.refNo || '',
            cardId: targetCardId || undefined,
            importedFrom: parsedResult.fileName || parsedResult.bank || 'Statement',
            createdAt: new Date().toISOString()
          };
          if (t._categoryEdited && window.LM_CategoryRules && typeof window.LM_CategoryRules.learnFromTransaction === 'function') {
            try { window.LM_CategoryRules.learnFromTransaction(t.name, t.category, t.type); } catch (e) {}
          }
          if (typeof window.put === 'function') {
            await window.put('transactions', newTx);
            if (window.state && Array.isArray(window.state.transactions)) {
              window.state.transactions.push(newTx);
            }
            count++;
          }
        }

        if (typeof window.autoBackup === 'function') {
          try { window.autoBackup(); } catch (e) {}
        }

        if (typeof showToast === 'function') {
          showToast(`✅ Populated ${count} transactions into ${targetAccount}!`, 'success');
        }

        modal.remove();

        // Broadcast mutation across tabs & trigger notifications/sync
        if (typeof window !== 'undefined' && window.LM_Bus) {
          window.LM_Bus.emit('lm:tx:added', { count: count, source: 'statement_import' });
          window.LM_Bus.broadcast('lm:data:changed', { store: 'transactions', action: 'import', count: count });
        }

        if (typeof window.renderAll === 'function') window.renderAll();
        if (typeof window.refreshRecentList === 'function') window.refreshRecentList();
      } catch (err) {
        console.error('[StatementParser] Import failed:', err);
        if (typeof showToast === 'function') showToast('Import failed: ' + err.message, 'error');
        modal.remove();
      }
    };
  }

  // Show Automated Bank Reconciliation Modal
  function showReconciliationModal(parsedResult) {
    if (!window.LM_ReconciliationEngine) {
      if (typeof showToast === 'function') showToast('Reconciliation engine not loaded', 'error');
      return;
    }

    const ledgerTxs = (window.state && Array.isArray(window.state.transactions)) ? window.state.transactions : [];
    const report = window.LM_ReconciliationEngine.reconcile(parsedResult.transactions, ledgerTxs);
    const sum = report.summary;

    const modal = document.createElement('div');
    modal.className = 'modal-overlay show';
    modal.id = 'lm-reconciliation-modal';
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.78);backdrop-filter:blur(6px);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px;';

    const fmtMoney = num => '₹' + Math.abs(num || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 });

    modal.innerHTML = `
      <div style="background:var(--surface-card,#0c1026);border:1px solid var(--border,rgba(255,255,255,0.1));border-radius:18px;max-width:960px;width:100%;max-height:92vh;display:flex;flex-direction:column;box-shadow:0 16px 48px rgba(0,0,0,0.6);overflow:hidden;">
        
        <!-- Header -->
        <div style="padding:16px 24px;border-bottom:1px solid var(--border,rgba(255,255,255,0.1));display:flex;justify-content:space-between;align-items:center;">
          <div>
            <h3 style="margin:0;font-size:18px;font-weight:700;color:var(--text,#f1f5f9);display:flex;align-items:center;gap:8px;">
              <span>⚖️</span> Bank Statement Reconciliation Matrix
            </h3>
            <div style="font-size:12px;color:var(--text-2,#94a3b8);margin-top:3px;">
              Reconciled against ${ledgerTxs.length} ledger transactions · Settlement grace ±2 days
            </div>
          </div>
          <button id="lm-rec-close" style="background:none;border:none;color:var(--text-3,#64748b);font-size:24px;cursor:pointer;">×</button>
        </div>

        <!-- Telemetry & KPI Strip -->
        <div style="padding:14px 24px;background:rgba(0,0,0,0.25);display:grid;grid-template-columns:repeat(4,1fr);gap:12px;border-bottom:1px solid var(--border,rgba(255,255,255,0.08));">
          <div style="background:var(--bg3,#111736);padding:10px 14px;border-radius:10px;border:1px solid var(--border,rgba(255,255,255,0.06));">
            <div style="font-size:11px;color:var(--text-3,#64748b);text-transform:uppercase;font-weight:600;">Statement Net</div>
            <div style="font-size:15px;font-weight:700;color:${sum.statementNet >= 0 ? 'var(--emerald,#10b981)' : 'var(--rose,#f43f5e)'};font-family:var(--font-m,monospace);margin-top:2px;">
              ${sum.statementNet >= 0 ? '+' : '−'}${fmtMoney(sum.statementNet)}
            </div>
            <div style="font-size:10px;color:var(--text-3,#64748b);margin-top:2px;">${sum.totalStatementTransactions} items</div>
          </div>

          <div style="background:var(--bg3,#111736);padding:10px 14px;border-radius:10px;border:1px solid var(--border,rgba(255,255,255,0.06));">
            <div style="font-size:11px;color:var(--text-3,#64748b);text-transform:uppercase;font-weight:600;">Ledger Net</div>
            <div style="font-size:15px;font-weight:700;color:${sum.ledgerNet >= 0 ? 'var(--emerald,#10b981)' : 'var(--rose,#f43f5e)'};font-family:var(--font-m,monospace);margin-top:2px;">
              ${sum.ledgerNet >= 0 ? '+' : '−'}${fmtMoney(sum.ledgerNet)}
            </div>
            <div style="font-size:10px;color:var(--text-3,#64748b);margin-top:2px;">${ledgerTxs.length} items</div>
          </div>

          <div style="background:var(--bg3,#111736);padding:10px 14px;border-radius:10px;border:1px solid var(--border,rgba(255,255,255,0.06));">
            <div style="font-size:11px;color:var(--text-3,#64748b);text-transform:uppercase;font-weight:600;">Variance</div>
            <div style="font-size:15px;font-weight:700;color:${sum.variance === 0 ? 'var(--emerald,#10b981)' : 'var(--amber,#f59e0b)'};font-family:var(--font-m,monospace);margin-top:2px;">
              ${sum.variance === 0 ? 'Balanced (₹0)' : fmtMoney(sum.variance)}
            </div>
            <div style="font-size:10px;color:var(--text-3,#64748b);margin-top:2px;">Difference</div>
          </div>

          <div style="background:var(--bg3,#111736);padding:10px 14px;border-radius:10px;border:1px solid var(--border,rgba(255,255,255,0.06));">
            <div style="font-size:11px;color:var(--text-3,#64748b);text-transform:uppercase;font-weight:600;">Match Rate</div>
            <div style="font-size:15px;font-weight:700;color:var(--teal,#00f0ff);font-family:var(--font-m,monospace);margin-top:2px;">
              ${sum.reconciliationRate}%
            </div>
            <div style="font-size:10px;color:var(--text-3,#64748b);margin-top:2px;">${sum.matchedCount} of ${sum.totalStatementTransactions} matched</div>
          </div>
        </div>

        <!-- Filter Tabs -->
        <div style="padding:10px 24px;border-bottom:1px solid var(--border,rgba(255,255,255,0.06));display:flex;gap:8px;">
          <button class="lm-rec-tab active" data-tab="all" style="padding:5px 12px;background:rgba(0,240,255,0.15);color:var(--teal,#00f0ff);border:1px solid rgba(0,240,255,0.3);border-radius:6px;font-size:11px;font-weight:600;cursor:pointer;">
            All (${sum.totalStatementTransactions})
          </button>
          <button class="lm-rec-tab" data-tab="matched" style="padding:5px 12px;background:transparent;color:var(--text-2,#94a3b8);border:1px solid var(--border,rgba(255,255,255,0.08));border-radius:6px;font-size:11px;font-weight:600;cursor:pointer;">
            ✅ Matched (${sum.matchedCount})
          </button>
          <button class="lm-rec-tab" data-tab="missing_ledger" style="padding:5px 12px;background:transparent;color:var(--text-2,#94a3b8);border:1px solid var(--border,rgba(255,255,255,0.08));border-radius:6px;font-size:11px;font-weight:600;cursor:pointer;">
            ⚠️ Missing in Ledger (${sum.unmatchedStatementCount})
          </button>
          <button class="lm-rec-tab" data-tab="uncleared" style="padding:5px 12px;background:transparent;color:var(--text-2,#94a3b8);border:1px solid var(--border,rgba(255,255,255,0.08));border-radius:6px;font-size:11px;font-weight:600;cursor:pointer;">
            🕒 Uncleared in Stmt (${sum.unmatchedLedgerCount})
          </button>
          ${sum.discrepancyCount > 0 ? `
            <button class="lm-rec-tab" data-tab="discrepancies" style="padding:5px 12px;background:transparent;color:var(--rose,#f43f5e);border:1px solid rgba(244,63,94,0.3);border-radius:6px;font-size:11px;font-weight:600;cursor:pointer;">
              ⚡ Discrepancies (${sum.discrepancyCount})
            </button>
          ` : ''}
        </div>

        <!-- Table View Container -->
        <div id="lm-rec-table-wrap" style="flex:1;overflow-y:auto;padding:12px 24px;">
          <!-- Dynamically populated by renderTabContent -->
        </div>

        <!-- Footer Actions -->
        <div style="padding:14px 24px;border-top:1px solid var(--border,rgba(255,255,255,0.1));display:flex;justify-content:space-between;align-items:center;">
          <button id="lm-rec-cancel" style="padding:8px 16px;background:transparent;border:1px solid var(--border,rgba(255,255,255,0.12));border-radius:8px;color:var(--text-2,#94a3b8);cursor:pointer;">Close</button>
          
          <div style="display:flex;gap:10px;">
            ${sum.unmatchedStatementCount > 0 ? `
              <button id="lm-rec-import-missing" style="padding:8px 18px;background:rgba(245,158,11,0.15);border:1px solid rgba(245,158,11,0.4);border-radius:8px;color:var(--amber,#f59e0b);font-weight:600;cursor:pointer;">
                📥 Import ${sum.unmatchedStatementCount} Missing into Ledger
              </button>
            ` : ''}
            <button id="lm-rec-apply-matched" style="padding:9px 22px;background:linear-gradient(135deg,#00f0ff,#38bdf8);border:none;border-radius:8px;color:#070914;font-weight:700;cursor:pointer;box-shadow:0 4px 14px rgba(0,240,255,0.25);">
              ✅ Mark ${sum.matchedCount} as Reconciled
            </button>
          </div>
        </div>

      </div>
    `;

    document.body.appendChild(modal);

    function renderTabContent(tab) {
      const wrap = document.getElementById('lm-rec-table-wrap');
      if (!wrap) return;

      let html = `
        <table style="width:100%;border-collapse:collapse;font-size:12px;color:var(--text,#f1f5f9);">
          <thead>
            <tr style="border-bottom:1px solid var(--border,rgba(255,255,255,0.1));text-align:left;color:var(--text-3,#64748b);">
              <th style="padding:8px 6px;">Status</th>
              <th style="padding:8px 6px;">Date</th>
              <th style="padding:8px 6px;">Statement Narration</th>
              <th style="padding:8px 6px;">Ledger Note</th>
              <th style="padding:8px 6px;text-align:right;">Amount</th>
            </tr>
          </thead>
          <tbody>
      `;

      // 1. Matched rows
      if (tab === 'all' || tab === 'matched') {
        report.matched.forEach(p => {
          const s = p.statementTx;
          const l = p.ledgerTx;
          html += `
            <tr style="border-bottom:1px solid rgba(255,255,255,0.04);">
              <td style="padding:8px 6px;">
                <span style="background:rgba(16,185,129,0.15);color:#10b981;padding:2px 8px;border-radius:4px;font-size:10px;font-weight:600;">
                  ✅ Matched (${p.matchType === 'exact' ? 'Exact' : '±' + p.dateDiff + 'd'})
                </span>
              </td>
              <td style="padding:8px 6px;font-family:var(--font-m,monospace);">${s.date}</td>
              <td style="padding:8px 6px;max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${s.name}">${s.name}</td>
              <td style="padding:8px 6px;max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${l.note || l.category}">${l.note || l.category}</td>
              <td style="padding:8px 6px;text-align:right;font-family:var(--font-m,monospace);font-weight:600;color:${s.type === 'in' ? 'var(--emerald,#10b981)' : 'var(--rose,#f43f5e)'};">
                ${s.type === 'in' ? '+' : '−'}${fmtMoney(s.amount)}
              </td>
            </tr>
          `;
        });
      }

      // 2. Missing in Ledger rows
      if (tab === 'all' || tab === 'missing_ledger') {
        report.unmatchedStatement.forEach(s => {
          html += `
            <tr style="border-bottom:1px solid rgba(255,255,255,0.04);background:rgba(245,158,11,0.04);">
              <td style="padding:8px 6px;">
                <span style="background:rgba(245,158,11,0.15);color:#f59e0b;padding:2px 8px;border-radius:4px;font-size:10px;font-weight:600;">
                  ⚠️ Missing in Ledger
                </span>
              </td>
              <td style="padding:8px 6px;font-family:var(--font-m,monospace);">${s.date}</td>
              <td style="padding:8px 6px;max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${s.name}">${s.name}</td>
              <td style="padding:8px 6px;color:var(--text-3,#64748b);font-style:italic;">Not recorded</td>
              <td style="padding:8px 6px;text-align:right;font-family:var(--font-m,monospace);font-weight:600;color:${s.type === 'in' ? 'var(--emerald,#10b981)' : 'var(--rose,#f43f5e)'};">
                ${s.type === 'in' ? '+' : '−'}${fmtMoney(s.amount)}
              </td>
            </tr>
          `;
        });
      }

      // 3. Uncleared in Statement rows
      if (tab === 'all' || tab === 'uncleared') {
        report.unmatchedLedger.forEach(l => {
          html += `
            <tr style="border-bottom:1px solid rgba(255,255,255,0.04);background:rgba(148,163,184,0.04);">
              <td style="padding:8px 6px;">
                <span style="background:rgba(148,163,184,0.15);color:#94a3b8;padding:2px 8px;border-radius:4px;font-size:10px;font-weight:600;">
                  🕒 Uncleared
                </span>
              </td>
              <td style="padding:8px 6px;font-family:var(--font-m,monospace);">${l.date}</td>
              <td style="padding:8px 6px;color:var(--text-3,#64748b);font-style:italic;">Not cleared by bank</td>
              <td style="padding:8px 6px;max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${l.note || l.category}">${l.note || l.category}</td>
              <td style="padding:8px 6px;text-align:right;font-family:var(--font-m,monospace);font-weight:600;color:${l.type === 'in' ? 'var(--emerald,#10b981)' : 'var(--rose,#f43f5e)'};">
                ${l.type === 'in' ? '+' : '−'}${fmtMoney(l.amount)}
              </td>
            </tr>
          `;
        });
      }

      html += `</tbody></table>`;
      wrap.innerHTML = html;
    }

    renderTabContent('all');

    // Tab switcher events
    modal.querySelectorAll('.lm-rec-tab').forEach(btn => {
      btn.onclick = function() {
        modal.querySelectorAll('.lm-rec-tab').forEach(b => {
          b.style.background = 'transparent';
          b.style.color = 'var(--text-2,#94a3b8)';
          b.style.borderColor = 'var(--border,rgba(255,255,255,0.08))';
        });
        this.style.background = 'rgba(0,240,255,0.15)';
        this.style.color = 'var(--teal,#00f0ff)';
        this.style.borderColor = 'rgba(0,240,255,0.3)';
        renderTabContent(this.dataset.tab);
      };
    });

    // Close actions
    document.getElementById('lm-rec-close').onclick = () => modal.remove();
    document.getElementById('lm-rec-cancel').onclick = () => modal.remove();

    // Mark matched as reconciled action
    document.getElementById('lm-rec-apply-matched').onclick = async function () {
      this.disabled = true;
      this.textContent = 'Reconciling...';
      const count = await window.LM_ReconciliationEngine.applyReconciliation(report.matched);
      if (typeof showToast === 'function') {
        showToast(`✅ Successfully stamped ${count} transactions as Reconciled!`, 'success');
      }
      modal.remove();
      if (typeof window.renderAll === 'function') window.renderAll();
      if (typeof window.refreshRecentList === 'function') window.refreshRecentList();
    };

    // Import missing items action
    const importMissingBtn = document.getElementById('lm-rec-import-missing');
    if (importMissingBtn) {
      importMissingBtn.onclick = async function () {
        this.disabled = true;
        this.textContent = 'Importing...';
        const imported = await window.LM_ReconciliationEngine.importMissingToLedger(report.unmatchedStatement);
        if (typeof showToast === 'function') {
          showToast(`📥 Successfully imported ${imported.length} missing transactions!`, 'success');
        }
        modal.remove();
        if (typeof window.renderAll === 'function') window.renderAll();
        if (typeof window.refreshRecentList === 'function') window.refreshRecentList();
      };
    }
  }

  // Universal File Picker Handler (PDF, Word .docx, Excel .xlsx/.xls, CSV, TSV, TXT)
  function openStatementFilePicker() {
    var input = document.createElement('input');
    input.type = 'file';
    input.accept = '.pdf,.docx,.xlsx,.xls,.csv,.txt,.tsv';
    input.onchange = function (e) {
      var file = e.target.files[0];
      if (!file) return;

      var reader = new FileReader();
      reader.onload = async function (evt) {
        var arrayBuffer = evt.target.result;
        try {
          if (typeof showToast === 'function') showToast('Reading ' + file.name + '…', 'info');
          var res = await parseFileBuffer(arrayBuffer, file.name);
          if (res && res.requiresPassword) {
            showPasswordModal(async function (password) {
              try {
                var unlockedRes = await parseFileBuffer(arrayBuffer, file.name, password);
                if (unlockedRes && unlockedRes.requiresPassword) {
                  if (typeof showToast === 'function') showToast('Incorrect password for this statement', 'error');
                  return;
                }
                if (unlockedRes && unlockedRes.error) {
                  if (typeof showToast === 'function') showToast(unlockedRes.error, 'error');
                  return;
                }
                if (!unlockedRes || !unlockedRes.transactions || !unlockedRes.transactions.length) {
                  if (typeof showToast === 'function') showToast('No transactions found after unlocking PDF.', 'warning');
                  return;
                }
                showImportModal(unlockedRes);
              } catch (err) {
                if (typeof showToast === 'function') showToast('PDF Decryption Error: ' + err.message, 'error');
              }
            });
            return;
          }

          if (res && res.error) {
            if (typeof showToast === 'function') showToast(res.error, 'error');
            return;
          }

          if (!res || !res.transactions || res.transactions.length === 0) {
            if (typeof showToast === 'function') showToast('No transaction tables found in this statement.', 'warning');
            return;
          }

          showImportModal(res);
        } catch (err) {
          console.error('[StatementParser] Parse error:', err);
          if (typeof showToast === 'function') showToast('Failed to parse statement: ' + err.message, 'error');
        }
      };
      reader.readAsArrayBuffer(file);
    };
    input.click();
  }

  const StatementParser = {
    cleanAmount: cleanAmount,
    parseFlexibleDate: parseFlexibleDate,
    parseCSV: parseCSV,
    parseStructuredRows: parseStructuredRows,
    parseStatement: parseStatement,
    parseFileBuffer: parseFileBuffer,
    markDuplicates: markDuplicates,
    showImportModal: showImportModal,
    showReconciliationModal: showReconciliationModal,
    showPasswordModal: showPasswordModal,
    openFilePicker: openStatementFilePicker
  };

  if (typeof window !== 'undefined') {
    window.LM_StatementParser = StatementParser;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = StatementParser;
  }

  console.log('[LM] StatementParser module initialized with PDF & Reconciliation Engine.');
})();
