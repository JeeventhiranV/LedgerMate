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

  function _localDateISO(d) {
    var dt = d instanceof Date ? d : new Date();
    var pad = function (n) { return String(n).padStart(2, '0'); };
    return dt.getFullYear() + '-' + pad(dt.getMonth() + 1) + '-' + pad(dt.getDate());
  }

  // Supported Date Formats normalizer (local calendar dates, zero UTC shift)
  function parseFlexibleDate(str) {
    if (!str) return _localDateISO();
    str = String(str).trim();

    // Already YYYY-MM-DD
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;

    // DD/MM/YYYY or DD-MM-YYYY (with auto-swap if MM > 12)
    var dmy = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
    if (dmy) {
      var p1 = Number(dmy[1]);
      var p2 = Number(dmy[2]);
      var y = dmy[3].length === 2 ? '20' + dmy[3] : dmy[3];
      var dNum = p2 > 12 && p1 <= 12 ? p2 : p1;
      var mNum = p2 > 12 && p1 <= 12 ? p1 : p2;
      return `${y}-${String(mNum).padStart(2, '0')}-${String(dNum).padStart(2, '0')}`;
    }

    // DD-Mon-YYYY (e.g., 15-Aug-2024 or 15 Aug 2024)
    var months = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };
    var ddmon = str.match(/^(\d{1,2})[\s\-]([A-Za-z]{3})[\s\-](\d{2,4})/);
    if (ddmon) {
      var day = ddmon[1].padStart(2, '0');
      var mon = months[ddmon[2].toLowerCase()] || '01';
      var yr = ddmon[3].length === 2 ? '20' + ddmon[3] : ddmon[3];
      return `${yr}-${mon}-${day}`;
    }

    // Fallback native Date parse (local components)
    var parsed = new Date(str);
    if (!isNaN(parsed.getTime())) {
      return _localDateISO(parsed);
    }

    return _localDateISO();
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

  // Detect column mapping based on header names (including Ref/Cheque/UTR column)
  function detectColumns(headers) {
    var map = { date: -1, desc: -1, debit: -1, credit: -1, amount: -1, type: -1, balance: -1, ref: -1 };
    headers.forEach(function (h, idx) {
      var low = String(h || '').toLowerCase().trim().replace(/[^a-z0-9]/g, '');
      if (map.date === -1 && (low.includes('date') || low.includes('txn') || low.includes('value')) && !low.includes('txnid') && !low.includes('txntype')) {
        map.date = idx;
      } else if (map.ref === -1 && (low.includes('utr') || low.includes('rrn') || low.includes('cheque') || low.includes('chq') || low.includes('refno') || low.includes('reference') || low.includes('txnid') || low.includes('instrument') || low === 'ref')) {
        map.ref = idx;
      } else if (map.desc === -1 && (low.includes('desc') || low.includes('narration') || low.includes('particular') || low.includes('payee') || low.includes('detail') || low.includes('remark') || low.includes('merchant'))) {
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

  // Dual-seed FNV-1a deterministic 64-bit-equivalent string hash (zero external dependencies)
  function fnv1aHash(input) {
    var s = String(input || '');
    var h1 = 0x811c9dc5;
    var h2 = 0x811c9dc5 ^ 0x9e3779b9;
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      h1 ^= c;
      h1 = Math.imul(h1, 0x01000193);
      h2 ^= (c + i);
      h2 = Math.imul(h2, 0x85ebca6b);
    }
    return (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36);
  }

  // Deterministic file buffer checksum (detects accidental re-upload of identical statement file)
  function computeFileChecksum(arrayBuffer) {
    try {
      var bytes = arrayBuffer instanceof Uint8Array ? arrayBuffer : new Uint8Array(arrayBuffer || 0);
      var h1 = 0x811c9dc5 ^ bytes.length;
      var h2 = 0x01000193 ^ bytes.length;
      var step = Math.max(1, Math.floor(bytes.length / 8192));
      for (var i = 0; i < bytes.length; i += step) {
        h1 ^= bytes[i];
        h1 = Math.imul(h1, 0x01000193);
        h2 ^= bytes[bytes.length - 1 - i];
        h2 = Math.imul(h2, 0x85ebca6b);
      }
      return 'f_' + bytes.length + '_' + (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36);
    } catch (e) {
      return '';
    }
  }

  function _normalizeNarration(str) {
    return String(str || '')
      .toLowerCase()
      .replace(/\b(?:upi|imps|neft|rtgs|pos|atm|chq|ref|txn|utr|rrn)\b/g, ' ')
      .replace(/\d{6,}/g, ' ')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function _tokenOverlap(a, b) {
    var sa = new Set(_normalizeNarration(a).split(' ').filter(function (w) { return w.length > 2; }));
    var sb = new Set(_normalizeNarration(b).split(' ').filter(function (w) { return w.length > 2; }));
    if (!sa.size || !sb.size) return 0;
    var hits = 0;
    sa.forEach(function (w) { if (sb.has(w)) hits++; });
    return (2 * hits) / (sa.size + sb.size);
  }

  function _daysBetweenISO(d1, d2) {
    try {
      var t1 = Date.parse(d1);
      var t2 = Date.parse(d2);
      if (isNaN(t1) || isNaN(t2)) return 999;
      return Math.round(Math.abs(t1 - t2) / 86400000);
    } catch (e) { return 999; }
  }

  function _userScopedKey(suffix) {
    var uid = '';
    try {
      if (typeof window !== 'undefined' && window.LM_Auth && typeof window.LM_Auth.getCurrentUserId === 'function') {
        uid = window.LM_Auth.getCurrentUserId() || '';
      }
    } catch (e) {}
    return uid ? ('lm_u_' + uid + '_' + suffix) : ('lm_' + suffix);
  }

  function _historyStorageKey() {
    return _userScopedKey('stmt_import_batches_v1');
  }

  // #2 Remember last-used Account/Card & Payment Mode per bank profile
  var _sessionPdfPasswords = Object.create(null);

  function _getAllBankPrefs() {
    try {
      var raw = typeof localStorage !== 'undefined' ? localStorage.getItem(_userScopedKey('stmt_bank_prefs_v1')) : '';
      return raw ? JSON.parse(raw) : {};
    } catch (e) { return {}; }
  }

  function getBankAccountPref(bank) {
    var key = String(bank || 'GENERIC').trim().toUpperCase();
    var all = _getAllBankPrefs();
    return all[key] || null;
  }

  function saveBankAccountPref(bank, pref) {
    var key = String(bank || 'GENERIC').trim().toUpperCase();
    if (!key || !pref) return;
    try {
      var all = _getAllBankPrefs();
      all[key] = {
        targetAccount: pref.targetAccount || '',
        targetCardId: pref.targetCardId || '',
        defaultMode: pref.defaultMode || 'auto',
        updatedAt: new Date().toISOString()
      };
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(_userScopedKey('stmt_bank_prefs_v1'), JSON.stringify(all));
      }
    } catch (e) {}
  }

  // #5 Custom column mapping template store (keyed by normalized header signature)
  function _getSavedColumnMappings() {
    try {
      var raw = typeof localStorage !== 'undefined' ? localStorage.getItem(_userScopedKey('stmt_col_mappings_v1')) : '';
      return raw ? JSON.parse(raw) : {};
    } catch (e) { return {}; }
  }

  function _headerSignature(row) {
    return (Array.isArray(row) ? row : []).map(function (c) {
      return String(c || '').toLowerCase().trim().replace(/[^a-z0-9]/g, '');
    }).filter(Boolean).join('|');
  }

  function _saveColumnMapping(headers, map, headerIdx) {
    var sig = _headerSignature(headers);
    if (!sig) return;
    try {
      var all = _getSavedColumnMappings();
      all[sig] = { headerIdx: headerIdx || 0, map: map, savedAt: new Date().toISOString() };
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(_userScopedKey('stmt_col_mappings_v1'), JSON.stringify(all));
      }
    } catch (e) {}
  }

  // #8 Persist statement closing balance snapshot per account
  function _saveAccountBalanceSnapshot(accountName, closingBalance, asOfDate) {
    if (!accountName || !Number.isFinite(Number(closingBalance))) return;
    try {
      var k = _userScopedKey('account_balances_v1');
      var all = JSON.parse((typeof localStorage !== 'undefined' ? localStorage.getItem(k) : '') || '{}');
      all[String(accountName).trim()] = {
        closingBalance: Number(Number(closingBalance).toFixed(2)),
        asOfDate: asOfDate || new Date().toISOString().slice(0, 10),
        updatedAt: new Date().toISOString()
      };
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(k, JSON.stringify(all));
      }
    } catch (e) {}
  }

  function getAccountBalanceSnapshots() {
    try {
      var k = _userScopedKey('account_balances_v1');
      return JSON.parse((typeof localStorage !== 'undefined' ? localStorage.getItem(k) : '') || '{}');
    } catch (e) { return {}; }
  }

  // #7 Cross-account Credit Card bill payment & self-transfer pairing engine
  function pairCrossAccountTransfers(txs, existingTxs) {
    if (!Array.isArray(txs) || !txs.length) return txs || [];
    var TRANSFER_HINT_RE = /\b(?:cc\s*payment|credit\s*card|card\s*payment|payment\s*received|cred\s*pay|cred|billdesk|bbps|self\s*transfer|own\s*account|imps|neft|rtgs)\b/i;
    var paired = txs.map(function (t) { return Object.assign({}, t); });
    var matchedIdx = new Set();

    // Pass 1: Intra-batch pairing across uploaded files or distinct accounts
    for (var i = 0; i < paired.length; i++) {
      if (matchedIdx.has(i)) continue;
      var a = paired[i];
      var aPaise = Math.round(Math.abs(Number(a.amount || 0)) * 100);
      if (!aPaise) continue;

      for (var j = i + 1; j < paired.length; j++) {
        if (matchedIdx.has(j)) continue;
        var b = paired[j];
        var bPaise = Math.round(Math.abs(Number(b.amount || 0)) * 100);
        if (aPaise !== bPaise) continue;
        if (_daysBetweenISO(a.date, b.date) > 3) continue;

        var oppositeDirs = ((a.type === 'out' || a.type === 'transfer') && b.type === 'in') ||
                           ((b.type === 'out' || b.type === 'transfer') && a.type === 'in');
        if (!oppositeDirs) continue;

        var diffSource = (a.sourceFile && b.sourceFile && a.sourceFile !== b.sourceFile) ||
                         (a.sourceAccount && b.sourceAccount && a.sourceAccount !== b.sourceAccount);
        var hasHint = TRANSFER_HINT_RE.test((a.rawDescription || a.name || '') + ' ' + (b.rawDescription || b.name || ''));
        if (!diffSource && !hasHint) continue;

        var outTx = (a.type === 'in') ? b : a;
        var inTx = (a.type === 'in') ? a : b;
        var outIdx = (a.type === 'in') ? j : i;
        var inIdx = (a.type === 'in') ? i : j;

        outTx.type = 'transfer';
        outTx.category = 'Transfer';
        outTx.pairedWithRef = inTx.sourceFile || inTx.sourceAccount || inTx.name;
        if (!outTx.extraNote) {
          outTx.extraNote = 'Paired with ' + String(inTx.name || '').slice(0, 40);
        }

        inTx.isDuplicate = true;
        inTx.dupStatus = 'paired_transfer';
        inTx.dupReason = 'Paired CC / Self-Transfer Receipt';
        inTx.selected = false;
        inTx.type = 'transfer';
        inTx.category = 'Transfer';
        matchedIdx.add(outIdx);
        matchedIdx.add(inIdx);
        break;
      }
    }

    // Pass 2: Pair incoming batch credit receipt against already-saved outgoing payment in ledger (e.g. CC payment already imported from Savings statement)
    var ledger = Array.isArray(existingTxs) ? existingTxs : (typeof window !== 'undefined' && window.state && Array.isArray(window.state.transactions) ? window.state.transactions : []);
    if (ledger.length) {
      for (var k = 0; k < paired.length; k++) {
        if (matchedIdx.has(k)) continue;
        var cand = paired[k];
        if (cand.type !== 'in' || cand.isDuplicate) continue;
        var cPaise = Math.round(Math.abs(Number(cand.amount || 0)) * 100);
        var cDesc = cand.rawDescription || cand.name || '';
        if (!TRANSFER_HINT_RE.test(cDesc) && !cand.isCreditCardRow) continue;

        var matchEx = ledger.find(function (ex) {
          if (!ex || (ex.type !== 'out' && ex.type !== 'transfer')) return false;
          var exPaise = Math.round(Math.abs(Number(ex.amount || 0)) * 100);
          if (exPaise !== cPaise) return false;
          if (_daysBetweenISO(ex.date, cand.date) > 3) return false;
          return TRANSFER_HINT_RE.test(String(ex.note || '') + ' ' + String(ex.category || ''));
        });
        if (matchEx) {
          cand.isDuplicate = true;
          cand.dupStatus = 'paired_transfer';
          cand.dupReason = 'Paired w/ Ledger ' + String(matchEx.account || 'Transfer');
          cand.selected = false;
          cand.type = 'transfer';
          cand.category = 'Transfer';
        }
      }
    }
    return paired;
  }

  // #9 Split 1 statement transaction into multiple category/amount rows while preserving deterministic anti-duplicate IDs
  function splitStatementRow(txs, idx, splits) {
    if (!Array.isArray(txs) || !txs[idx] || !Array.isArray(splits) || splits.length < 2) return txs;
    var parent = txs[idx];
    var totalPaise = Math.round(Number(parent.amount || 0) * 100);
    if (totalPaise <= 1) return txs;

    var cleanSplits = splits.map(function (s, sIdx) {
      return {
        amount: Math.max(0.01, Number(Number(s.amount || 0).toFixed(2))),
        category: String(s.category || parent.category || 'Other').trim() || 'Other',
        name: String(s.name || parent.name || 'Split Item').trim(),
        extraNote: s.extraNote != null ? String(s.extraNote).trim() : (parent.extraNote || ''),
        splitIdx: sIdx + 1
      };
    });

    // Normalize sum so rounding differences adjust onto final part cleanly
    var sumExceptLast = cleanSplits.slice(0, -1).reduce(function (s, item) { return s + Math.round(item.amount * 100); }, 0);
    var lastPaise = totalPaise - sumExceptLast;
    if (lastPaise <= 0) {
      return txs;
    }
    cleanSplits[cleanSplits.length - 1].amount = Number((lastPaise / 100).toFixed(2));

    var baseHash = parent.importHash || fnv1aHash((parent.date || '') + '|' + totalPaise + '|' + (parent.name || ''));
    var children = cleanSplits.map(function (sp, sIdx) {
      var childHash = fnv1aHash(baseHash + '|split|' + (sIdx + 1));
      return Object.assign({}, parent, {
        name: sp.name + ' (Split ' + (sIdx + 1) + '/' + cleanSplits.length + ')',
        category: sp.category,
        amount: sp.amount,
        extraNote: sp.extraNote,
        importHash: childHash,
        id: 'tx_stmt_' + childHash,
        seqIndex: sIdx + 1,
        isSplitChild: true,
        _categoryEdited: true,
        selected: true
      });
    });

    var next = txs.slice(0, idx).concat(children).concat(txs.slice(idx + 1));
    return next;
  }

  function getImportHistory() {
    try {
      var raw = localStorage.getItem(_historyStorageKey());
      var parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) { return []; }
  }

  function _saveImportHistory(list) {
    try {
      localStorage.setItem(_historyStorageKey(), JSON.stringify((list || []).slice(0, 30)));
    } catch (e) {}
  }

  function _recordImportBatch(batch) {
    var list = getImportHistory();
    list.unshift(batch);
    _saveImportHistory(list);
  }

  async function rollbackImportBatch(batchId) {
    if (!batchId) return 0;
    var list = getImportHistory();
    var batch = list.find(function (b) { return b.batchId === batchId; });
    var idsToDelete = new Set(batch && Array.isArray(batch.importedIds) ? batch.importedIds : []);

    if (typeof window !== 'undefined' && window.state && Array.isArray(window.state.transactions)) {
      window.state.transactions.forEach(function (tx) {
        if (tx && tx.importBatchId === batchId && tx.id != null) {
          idsToDelete.add(tx.id);
        }
      });
    }

    var deletedCount = 0;
    if (typeof window !== 'undefined' && typeof window.del === 'function' && idsToDelete.size > 0) {
      var delResults = await Promise.allSettled(Array.from(idsToDelete).map(function (id) {
        return window.del('transactions', id);
      }));
      deletedCount = delResults.filter(function (r) { return r.status === 'fulfilled'; }).length;
    }

    if (typeof window !== 'undefined' && window.state && Array.isArray(window.state.transactions)) {
      window.state.transactions = window.state.transactions.filter(function (tx) {
        return !idsToDelete.has(tx.id) && tx.importBatchId !== batchId;
      });
    }

    _saveImportHistory(list.filter(function (b) { return b.batchId !== batchId; }));

    if (typeof window !== 'undefined' && typeof window.autoBackup === 'function') {
      try { window.autoBackup(); } catch (e) {}
    }
    if (typeof window !== 'undefined' && window.LM_Bus) {
      window.LM_Bus.emit('lm:tx:deleted', { batchId: batchId, count: deletedCount });
      window.LM_Bus.broadcast('lm:data:changed', { store: 'transactions', action: 'rollback', count: deletedCount });
    }
    if (typeof window !== 'undefined' && typeof window.renderAll === 'function') window.renderAll();
    if (typeof window !== 'undefined' && typeof window.refreshRecentList === 'function') window.refreshRecentList();
    return deletedCount;
  }

  /**
   * 5-Tier 1-to-1 Duplicate-Proof Fingerprinting & Multiplicity-Preserving Matcher:
   * Preserves legitimate identical-amount purchases on the same day (e.g. 2 separate ₹250 coffees)
   * while rejecting 100% of re-uploads, intra-file duplicate UTR rows, and existing manual entries.
   */
  function markDuplicates(transactions, options) {
    var opts = options || {};
    var accountScope = String(opts.account || '').trim().toLowerCase();
    var existingTxs = (typeof window !== 'undefined' && window.state && Array.isArray(window.state.transactions))
      ? window.state.transactions
      : [];

    // Pre-index existing ledger entries once O(M)
    var existingIndexed = existingTxs.map(function (ex, idx) {
      return {
        idx: idx,
        id: String(ex.id || ''),
        importHash: String(ex.importHash || ''),
        refNo: String(ex.refNo || '').trim().toLowerCase(),
        date: String(ex.date || '').slice(0, 10),
        paise: Math.round(Math.abs(Number(ex.amount || 0)) * 100),
        type: ex.type || 'out',
        account: String(ex.account || '').trim().toLowerCase(),
        note: String(ex.note || ex.category || '')
      };
    });

    var consumedLedgerIdx = new Set();
    var intraRefSeen = new Set();
    var intraSeqMap = Object.create(null);

    return (transactions || []).map(function (t) {
      var date = String(t.date || '').slice(0, 10);
      var paise = Math.round(Math.abs(Number(t.amount || 0)) * 100);
      var type = t.type || 'out';
      var ref = String(t.refNo || '').trim().toLowerCase();
      var normDesc = _normalizeNarration(t.name || '');

      // Track multiplicity inside the current file (#1, #2, ...)
      var baseKey = date + '|' + paise + '|' + type + '|' + normDesc.slice(0, 48);
      var seqIndex = (intraSeqMap[baseKey] || 0) + 1;
      intraSeqMap[baseKey] = seqIndex;

      var hashSeed = (ref && ref.length >= 6)
        ? ('utr|' + accountScope + '|' + ref + '|' + date + '|' + paise + '|' + type)
        : ('row|' + accountScope + '|' + baseKey + '|#' + seqIndex);
      var importHash = fnv1aHash(hashSeed);
      var deterministicId = 'tx_stmt_' + importHash;

      var dupStatus = 'new';
      var dupReason = '';
      var isDup = false;
      var matchedLedgerIdx = -1;

      // Tier 1: Intra-file exact reference duplicate (bank PDF/CSV emitted identical UTR twice in same export)
      var intraRefKey = ref && ref.length >= 6 ? (ref + '|' + date + '|' + paise) : '';
      if (intraRefKey && intraRefSeen.has(intraRefKey)) {
        isDup = true;
        dupStatus = 'intra_duplicate';
        dupReason = 'Duplicate ref inside file';
      } else {
        if (intraRefKey) intraRefSeen.add(intraRefKey);

        // Tier 2: Exact ID / ImportHash match (re-uploading same file or overlapping date window)
        var tier2 = existingIndexed.find(function (ex) {
          return !consumedLedgerIdx.has(ex.idx) && (ex.id === deterministicId || (ex.importHash && ex.importHash === importHash));
        });
        if (tier2) {
          matchedLedgerIdx = tier2.idx;
          isDup = true;
          dupStatus = 'exact_hash';
          dupReason = 'Already imported (' + (tier2.date || 'ledger') + ')';
        }

        // Tier 3: Unique Reference / 12-digit UTR match against ledger (even across edits or ±2 days)
        if (!isDup && ref && ref.length >= 6) {
          var tier3 = existingIndexed.find(function (ex) {
            return !consumedLedgerIdx.has(ex.idx) && ex.refNo === ref && ex.paise === paise && _daysBetweenISO(ex.date, date) <= 2;
          });
          if (tier3) {
            matchedLedgerIdx = tier3.idx;
            isDup = true;
            dupStatus = 'utr_match';
            dupReason = 'Matched UTR (' + (tier3.note || tier3.date || '').slice(0, 18) + ')';
          }
        }

        // Tier 4: Strict 1-to-1 Manual Entry Match (same date + exact paise + compatible type)
        if (!isDup) {
          // Prefer candidates with matching account or highest description similarity
          var bestTier4 = null;
          var bestScore = -1;
          for (var j = 0; j < existingIndexed.length; j++) {
            var cand = existingIndexed[j];
            if (consumedLedgerIdx.has(cand.idx)) continue;
            var compatibleType = (cand.type === type) || (type === 'transfer' && cand.type === 'out');
            if (cand.date === date && Math.abs(cand.paise - paise) <= 1 && compatibleType) {
              var score = _tokenOverlap(cand.note, t.name);
              if (accountScope && cand.account && cand.account === accountScope) score += 0.25;
              if (score > bestScore) {
                bestScore = score;
                bestTier4 = cand;
              }
            }
          }
          if (bestTier4) {
            matchedLedgerIdx = bestTier4.idx;
            isDup = true;
            dupStatus = 'manual_match';
            dupReason = 'In ledger: ' + (bestTier4.note || bestTier4.account || 'Existing').slice(0, 22);
          }
        }

        // Tier 5: Near-date settlement match (±1 day, same exact paise & type, similar merchant) -> warn without dropping
        if (!isDup) {
          var tier5 = existingIndexed.find(function (ex) {
            return !consumedLedgerIdx.has(ex.idx)
              && Math.abs(ex.paise - paise) <= 1
              && ex.type === type
              && _daysBetweenISO(ex.date, date) === 1
              && _tokenOverlap(ex.note, t.name) >= 0.35;
          });
          if (tier5) {
            dupStatus = 'near_match';
            dupReason = '±1d match: ' + (tier5.note || tier5.date || '').slice(0, 20);
          }
        }
      }

      if (matchedLedgerIdx !== -1) {
        consumedLedgerIdx.add(matchedLedgerIdx);
      }

      var smartCat = t.category;
      if ((!smartCat || smartCat === 'Other') && typeof window !== 'undefined' && window.LM_CategoryRules?.suggestCategory) {
        smartCat = window.LM_CategoryRules.suggestCategory(t.name, type);
      }
      if ((!smartCat || smartCat === 'Other') && typeof window !== 'undefined' && window.LM_PDFStatementParser?.guessCategory) {
        smartCat = type === 'transfer' ? 'Transfer' : window.LM_PDFStatementParser.guessCategory(t.name);
      }

      return Object.assign({}, t, {
        id: deterministicId,
        importHash: importHash,
        seqIndex: seqIndex,
        category: smartCat || 'Other',
        _initialCategory: smartCat || 'Other',
        isDuplicate: isDup,
        dupStatus: dupStatus,
        dupReason: dupReason,
        selected: !isDup
      });
    });
  }

  // Core parser given an explicit headerIdx & colMap (reused by both auto-detect & Custom Column Mapper)
  function parseStructuredRowsWithMap(rows, headerIdx, colMap, meta) {
    var rawTxs = [];
    var fullText = rows.slice(0, 15).map(function (r) { return (Array.isArray(r) ? r.join(' ') : ''); }).join(' ');
    var bank = (meta && meta.bank) || (typeof window !== 'undefined' && window.LM_PDFStatementParser?.detectBankProfile?.(fullText)) || 'GENERIC';
    var isCC = !!(meta && meta.isCreditCard) || !!(typeof window !== 'undefined' && window.LM_PDFStatementParser?.isCreditCardStatement?.(fullText));

    for (var i = headerIdx + 1; i < rows.length; i++) {
      var row = rows[i];
      if (!row || row.length <= 1 || !row[colMap.date]) continue;
      var rawDate = String(row[colMap.date] || '').trim();
      if (!rawDate || /opening|closing|total|balance|statement/i.test(rawDate)) continue;

      var date = parseFlexibleDate(rawDate);
      var rawDesc = colMap.desc !== -1 ? (String(row[colMap.desc] || 'Bank Transaction')).trim() : 'Bank Transaction';

      var amount = 0;
      var type = 'out';
      var balance = colMap.balance !== -1 ? cleanAmount(row[colMap.balance]) : 0;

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
        if (/\bcr\b|\(cr\)/i.test(rawAmtStr) || rawAmtStr.startsWith('+')) type = 'in';
        if (colMap.type !== -1) {
          var tStr = String(row[colMap.type] || '').trim().toLowerCase();
          if (tStr === 'c' || tStr === '+' || tStr.includes('cr') || tStr.includes('credit') || tStr.includes('deposit') || tStr.includes('in')) {
            type = 'in';
          }
        }
      }

      if (amount <= 0) continue;

      if (typeof window !== 'undefined' && window.LM_PDFStatementParser?.isInternalTransfer?.(rawDesc)) {
        type = 'transfer';
      }

      // #4 Prioritize dedicated Ref/Cheque/UTR column before text extraction
      var refNo = '';
      if (colMap.ref !== undefined && colMap.ref !== -1 && row[colMap.ref] != null) {
        refNo = String(row[colMap.ref]).trim().replace(/^0+(?=\d{6,})/, '').replace(/\s+/g, '');
      }
      if (!refNo && typeof window !== 'undefined' && window.LM_PDFStatementParser?.extractReferenceNumber) {
        refNo = window.LM_PDFStatementParser.extractReferenceNumber(rawDesc);
      }
      if (!refNo) {
        var refMatch = rawDesc.match(/(?:UPI|IMPS|NEFT|CHQ|REF|TXN)[-\/\s:]?([A-Za-z0-9]{6,})/i);
        refNo = refMatch ? refMatch[0].replace(/\s+/g, '') : '';
      }

      // Run CategoryRules on full raw bank narration BEFORE merchant formatting
      var category = 'Other';
      if (typeof window !== 'undefined' && window.LM_CategoryRules?.suggestCategory) {
        category = window.LM_CategoryRules.suggestCategory(rawDesc, type);
      }
      if ((!category || category === 'Other') && typeof window !== 'undefined' && window.LM_PDFStatementParser?.guessCategory) {
        category = type === 'transfer' ? 'Transfer' : window.LM_PDFStatementParser.guessCategory(rawDesc);
      }

      // #3 Human-readable merchant title while preserving full raw bank narration
      var cleanName = (typeof window !== 'undefined' && window.LM_PDFStatementParser?.cleanMerchantName)
        ? window.LM_PDFStatementParser.cleanMerchantName(rawDesc)
        : rawDesc;

      rawTxs.push({
        date: date,
        name: cleanName || rawDesc,
        rawDescription: rawDesc,
        amount: amount,
        type: type,
        balance: balance,
        category: category,
        refNo: refNo,
        sourceFile: (meta && meta.fileName) || '',
        sourceAccount: (meta && meta.account) || bank,
        isCreditCardRow: isCC,
        notes: 'Imported via Monthly Statement',
        tags: 'Statement Import'
      });
    }

    if (!rawTxs.length) {
      return { error: 'No valid transaction rows found in statement.' };
    }

    var balanceAudit = null;
    if (typeof window !== 'undefined' && window.LM_PDFStatementParser?.verifyAndRefineWithBalance) {
      balanceAudit = window.LM_PDFStatementParser.verifyAndRefineWithBalance(rawTxs);
    }

    var transactions = markDuplicates(rawTxs, { account: (meta && meta.account) || bank });

    return {
      bank: bank,
      isCreditCard: isCC,
      fileName: (meta && meta.fileName) || '',
      fileHash: (meta && meta.fileHash) || '',
      balanceAudit: balanceAudit,
      totalRows: rows.length,
      parsedTransactions: transactions.length,
      duplicates: transactions.filter(function (t) { return t.isDuplicate; }).length,
      transactions: transactions
    };
  }

  // Parse structured 2D rows (from CSV, XLSX, DOCX tables, or HTML-XLS exports)
  function parseStructuredRows(rows, meta) {
    if (!rows || rows.length < 2) {
      return { error: 'Document contains insufficient table rows to import.' };
    }

    var savedMappings = _getSavedColumnMappings();
    var headerIdx = -1;
    var colMap = null;
    for (var r = 0; r < Math.min(rows.length, 25); r++) {
      var strCells = rows[r].map(function (c) { return String(c || ''); });
      var sig = _headerSignature(strCells);
      if (sig && savedMappings[sig] && savedMappings[sig].map) {
        headerIdx = r;
        colMap = savedMappings[sig].map;
        break;
      }
      var map = detectColumns(strCells);
      if (map.date !== -1 && (map.amount !== -1 || (map.debit !== -1 && map.credit !== -1) || map.debit !== -1 || map.desc !== -1)) {
        headerIdx = r;
        colMap = map;
        break;
      }
    }

    if (headerIdx === -1 || !colMap) {
      return {
        error: 'Could not identify Date & Amount columns in table.',
        needsColumnMapping: true,
        rawRows: rows,
        meta: meta || {}
      };
    }

    return parseStructuredRowsWithMap(rows, headerIdx, colMap, meta);
  }

  // #5 Interactive Custom Column Mapper Modal for unknown bank/wallet CSV/Excel layouts
  function showColumnMapperModal(rawRows, meta, onMapped) {
    if (typeof document === 'undefined' || !Array.isArray(rawRows) || rawRows.length < 2) return;
    var existing = document.getElementById('lm-stmt-mapper-modal');
    if (existing) existing.remove();

    var maxCols = 0;
    rawRows.slice(0, 12).forEach(function (r) { if (Array.isArray(r) && r.length > maxCols) maxCols = r.length; });
    var sampleRows = rawRows.slice(0, 8);

    var modal = document.createElement('div');
    modal.className = 'modal-overlay show';
    modal.id = 'lm-stmt-mapper-modal';
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.8);backdrop-filter:blur(6px);z-index:99999;display:flex;align-items:center;justify-content:center;padding:14px;';

    function buildColOptions(selectedIdx) {
      var opts = ['<option value="-1">(Not Present)</option>'];
      var hdrRow = rawRows[0] || [];
      for (var c = 0; c < maxCols; c++) {
        var sampleVal = String(hdrRow[c] || 'Col ' + (c + 1)).slice(0, 26);
        opts.push(`<option value="${c}" ${selectedIdx === c ? 'selected' : ''}>Col ${c + 1}: ${_esc(sampleVal)}</option>`);
      }
      return opts.join('');
    }

    modal.innerHTML = `
      <div style="background:var(--surface-card,#0c1026);border:1px solid var(--border,rgba(255,255,255,0.12));border-radius:16px;max-width:860px;width:100%;max-height:90vh;display:flex;flex-direction:column;overflow:hidden;">
        <div style="padding:14px 20px;border-bottom:1px solid var(--border,rgba(255,255,255,0.1));display:flex;justify-content:space-between;align-items:center;">
          <div>
            <h3 style="margin:0;font-size:16px;font-weight:700;color:#f1f5f9;">🧩 Map Statement Columns — ${_esc((meta && meta.fileName) || 'Custom Statement')}</h3>
            <div style="font-size:11px;color:#94a3b8;margin-top:2px;">Unrecognized column headers detected. Pick which columns correspond to Date, Narration &amp; Amounts.</div>
          </div>
          <button id="lm-map-close" style="background:none;border:none;color:#64748b;font-size:22px;cursor:pointer;">×</button>
        </div>

        <div style="padding:12px 20px;overflow-x:auto;border-bottom:1px solid rgba(255,255,255,0.06);">
          <div style="font-size:11px;color:#94a3b8;margin-bottom:6px;">First ${sampleRows.length} rows preview:</div>
          <table style="width:100%;border-collapse:collapse;font-size:11px;color:#cbd5e1;">
            <thead>
              <tr style="border-bottom:1px solid rgba(255,255,255,0.12);color:#00f0ff;">
                <th style="padding:4px 6px;">Row</th>
                ${Array.from({ length: maxCols }, function (_, i) { return `<th style="padding:4px 6px;">Col ${i + 1}</th>`; }).join('')}
              </tr>
            </thead>
            <tbody>
              ${sampleRows.map(function (r, rIdx) {
                return `<tr style="border-bottom:1px solid rgba(255,255,255,0.04);"><td style="padding:4px 6px;color:#64748b;">#${rIdx + 1}</td>${Array.from({ length: maxCols }, function (_, c) { return `<td style="padding:4px 6px;max-width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${_esc(String((r && r[c]) || ''))}</td>`; }).join('')}</tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>

        <div style="padding:14px 20px;display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:10px;font-size:12px;overflow-y:auto;">
          <label style="display:flex;flex-direction:column;gap:4px;color:#94a3b8;">
            Header Row #:
            <select id="lm-map-hdr" style="background:#111736;border:1px solid rgba(255,255,255,0.12);border-radius:6px;color:#fff;padding:6px;">
              ${sampleRows.map(function (_, i) { return `<option value="${i}">Row #${i + 1}</option>`; }).join('')}
            </select>
          </label>
          <label style="display:flex;flex-direction:column;gap:4px;color:#94a3b8;">Date *:<select id="lm-map-date" style="background:#111736;border:1px solid rgba(255,255,255,0.12);border-radius:6px;color:#fff;padding:6px;">${buildColOptions(0)}</select></label>
          <label style="display:flex;flex-direction:column;gap:4px;color:#94a3b8;">Description / Payee *:<select id="lm-map-desc" style="background:#111736;border:1px solid rgba(255,255,255,0.12);border-radius:6px;color:#fff;padding:6px;">${buildColOptions(maxCols > 1 ? 1 : -1)}</select></label>
          <label style="display:flex;flex-direction:column;gap:4px;color:#94a3b8;">Single Amount Col:<select id="lm-map-amount" style="background:#111736;border:1px solid rgba(255,255,255,0.12);border-radius:6px;color:#fff;padding:6px;">${buildColOptions(-1)}</select></label>
          <label style="display:flex;flex-direction:column;gap:4px;color:#94a3b8;">Debit / Withdrawal:<select id="lm-map-debit" style="background:#111736;border:1px solid rgba(255,255,255,0.12);border-radius:6px;color:#fff;padding:6px;">${buildColOptions(maxCols > 2 ? 2 : -1)}</select></label>
          <label style="display:flex;flex-direction:column;gap:4px;color:#94a3b8;">Credit / Deposit:<select id="lm-map-credit" style="background:#111736;border:1px solid rgba(255,255,255,0.12);border-radius:6px;color:#fff;padding:6px;">${buildColOptions(maxCols > 3 ? 3 : -1)}</select></label>
          <label style="display:flex;flex-direction:column;gap:4px;color:#94a3b8;">Type (Dr/Cr):<select id="lm-map-type" style="background:#111736;border:1px solid rgba(255,255,255,0.12);border-radius:6px;color:#fff;padding:6px;">${buildColOptions(-1)}</select></label>
          <label style="display:flex;flex-direction:column;gap:4px;color:#94a3b8;">Ref / UTR / Cheque:<select id="lm-map-ref" style="background:#111736;border:1px solid rgba(255,255,255,0.12);border-radius:6px;color:#fff;padding:6px;">${buildColOptions(-1)}</select></label>
          <label style="display:flex;flex-direction:column;gap:4px;color:#94a3b8;">Closing Balance:<select id="lm-map-bal" style="background:#111736;border:1px solid rgba(255,255,255,0.12);border-radius:6px;color:#fff;padding:6px;">${buildColOptions(-1)}</select></label>
          <label style="display:flex;align-items:center;gap:6px;color:#cbd5e1;padding-top:16px;grid-column:span 2;cursor:pointer;">
            <input type="checkbox" id="lm-map-remember" checked /> Save template for this CSV/Excel header layout
          </label>
        </div>

        <div style="padding:12px 20px;border-top:1px solid rgba(255,255,255,0.1);display:flex;justify-content:flex-end;gap:10px;">
          <button id="lm-map-cancel" style="padding:8px 16px;background:transparent;border:1px solid rgba(255,255,255,0.15);border-radius:8px;color:#94a3b8;cursor:pointer;">Cancel</button>
          <button id="lm-map-apply" style="padding:8px 20px;background:linear-gradient(135deg,#00f0ff,#3b82f6);border:none;border-radius:8px;color:#070914;font-weight:700;cursor:pointer;">Apply Mapping &amp; Parse →</button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);
    function close(res) { modal.remove(); if (typeof onMapped === 'function') onMapped(res || null); }
    document.getElementById('lm-map-close').onclick = function () { close(null); };
    document.getElementById('lm-map-cancel').onclick = function () { close(null); };
    document.getElementById('lm-map-apply').onclick = function () {
      var hIdx = parseInt(document.getElementById('lm-map-hdr').value, 10) || 0;
      var cMap = {
        date: parseInt(document.getElementById('lm-map-date').value, 10),
        desc: parseInt(document.getElementById('lm-map-desc').value, 10),
        amount: parseInt(document.getElementById('lm-map-amount').value, 10),
        debit: parseInt(document.getElementById('lm-map-debit').value, 10),
        credit: parseInt(document.getElementById('lm-map-credit').value, 10),
        type: parseInt(document.getElementById('lm-map-type').value, 10),
        ref: parseInt(document.getElementById('lm-map-ref').value, 10),
        balance: parseInt(document.getElementById('lm-map-bal').value, 10)
      };
      if (cMap.date < 0 || (cMap.amount < 0 && cMap.debit < 0 && cMap.credit < 0)) {
        if (typeof showToast === 'function') showToast('Please map Date and at least one Amount/Debit/Credit column.', 'warning');
        return;
      }
      if (document.getElementById('lm-map-remember').checked && rawRows[hIdx]) {
        _saveColumnMapping(rawRows[hIdx], cMap, hIdx);
      }
      var res = parseStructuredRowsWithMap(rawRows, hIdx, cMap, meta);
      close(res);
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
    var safeBuffer = (arrayBuffer instanceof ArrayBuffer)
      ? arrayBuffer.slice(0)
      : (ArrayBuffer.isView(arrayBuffer)
        ? arrayBuffer.buffer.slice(arrayBuffer.byteOffset, arrayBuffer.byteOffset + arrayBuffer.byteLength)
        : arrayBuffer);
    var nameLower = String(fileName || '').toLowerCase();
    var fileHash = computeFileChecksum(safeBuffer);

    if (nameLower.endsWith('.pdf')) {
      if (!window.LM_PDFStatementParser) throw new Error('PDF parser engine not loaded');
      var pdfRes = await window.LM_PDFStatementParser.parsePDFBuffer(safeBuffer, password || '');
      if (pdfRes && pdfRes.requiresPassword) return pdfRes;
      if (pdfRes && Array.isArray(pdfRes.transactions)) {
        pdfRes.transactions = markDuplicates(pdfRes.transactions, { account: pdfRes.bank || '' });
        pdfRes.duplicates = pdfRes.transactions.filter(function (t) { return t.isDuplicate; }).length;
        pdfRes.fileName = fileName;
        pdfRes.fileHash = fileHash;
      }
      return pdfRes;
    }

    if (nameLower.endsWith('.docx')) {
      if (!window.LM_DocumentZipReader) throw new Error('DOCX reader module not loaded');
      var docx = await window.LM_DocumentZipReader.extractDocxRows(safeBuffer);
      if (docx.rows && docx.rows.length >= 2) {
        var tableRes = parseStructuredRows(docx.rows, { fileName: fileName, fileHash: fileHash });
        if (!tableRes.error) return tableRes;
      }
      if (window.LM_PDFStatementParser && docx.lines && docx.lines.length) {
        var bankD = window.LM_PDFStatementParser.detectBankProfile(docx.fullText);
        var lineD = window.LM_PDFStatementParser.parseTextLines(docx.lines, bankD);
        if (lineD.length) {
          var dedupD = markDuplicates(lineD, { account: bankD });
          return {
            bank: bankD,
            isCreditCard: window.LM_PDFStatementParser.isCreditCardStatement?.(docx.fullText) || false,
            fileName: fileName,
            fileHash: fileHash,
            balanceAudit: window.LM_PDFStatementParser.verifyAndRefineWithBalance?.(dedupD) || null,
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
      var xlsx = await window.LM_DocumentZipReader.extractXlsxRows(safeBuffer);
      return parseStructuredRows(xlsx.rows, { fileName: fileName, fileHash: fileHash });
    }

    if (nameLower.endsWith('.xls')) {
      var rawHtml = new TextDecoder('utf-8', { fatal: false }).decode(new Uint8Array(safeBuffer));
      if (/<table|<tr/i.test(rawHtml) && window.LM_DocumentZipReader) {
        var htmlRes = window.LM_DocumentZipReader.extractHtmlTableRows(rawHtml);
        return parseStructuredRows(htmlRes.rows, { fileName: fileName, fileHash: fileHash });
      }
      if (/[,;\t]/.test(rawHtml) && !rawHtml.slice(0, 8).includes('\ufffd')) {
        return parseStatement(rawHtml, { fileName: fileName, fileHash: fileHash });
      }
      return { error: 'Legacy binary .xls (Excel 97–2003) detected. Please save/export as .xlsx, .csv, or .pdf from your bank or spreadsheet app.' };
    }

    var textContent = new TextDecoder('utf-8').decode(new Uint8Array(safeBuffer));
    return parseStatement(textContent, { fileName: fileName, fileHash: fileHash });
  }

  // Show Password Prompt for Encrypted PDFs (with #2 Bank Format Hints & Session Cache option)
  function showPasswordModal(onUnlock, opts) {
    var options = opts || {};
    var fileLabel = options.fileName ? _esc(options.fileName) : 'PDF Statement';
    var cachedHint = options.cachedHint ? _esc(options.cachedHint) : '';
    var modal = document.createElement('div');
    modal.className = 'modal-overlay show';
    modal.id = 'lm-stmt-password-modal';
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.75);backdrop-filter:blur(6px);z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px;';

    modal.innerHTML = `
      <div style="background:var(--surface-card,#0c1026);border:1px solid var(--border,rgba(255,255,255,0.1));border-radius:18px;max-width:450px;width:100%;padding:24px;box-shadow:0 16px 40px rgba(0,0,0,0.6);">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <h3 style="margin:0;font-size:17px;font-weight:700;color:var(--text,#f1f5f9);display:flex;align-items:center;gap:8px;">
            <span>🔒</span> Password-Protected Statement
          </h3>
          <button id="lm-pwd-close" style="background:none;border:none;color:var(--text-3,#64748b);font-size:20px;cursor:pointer;">×</button>
        </div>
        <div style="font-size:12px;color:#00f0ff;font-weight:600;margin-bottom:10px;">📄 ${fileLabel}</div>
        <p style="font-size:13px;color:var(--text-2,#94a3b8);line-height:1.5;margin-bottom:14px;">
          This PDF statement is encrypted by your bank. Your password stays 100% local in memory and is never synced or uploaded.
        </p>
        <div style="background:rgba(0,240,255,0.06);border:1px solid rgba(0,240,255,0.2);border-radius:10px;padding:12px;margin-bottom:14px;font-size:11.5px;color:var(--teal,#00f0ff);line-height:1.45;">
          <strong>💡 Common Indian Bank PDF Password Formats:</strong><br>
          • <strong>HDFC / ICICI / Axis Bank:</strong> First 4 letters (or PAN) + DOB (DDMM / DDMMYYYY)<br>
          • <strong>SBI:</strong> Last 5 digits of Account / Registered Mobile + DOB (DDMMYY/DDMMYYYY)<br>
          • <strong>HDFC / SBI Credit Card:</strong> First 4 letters of Name (CAPS/lower) + DOB (DDMM)<br>
          • <strong>Kotak:</strong> CRN number or First 4 letters + DDMM
        </div>
        <div style="margin-bottom:12px;">
          <label style="display:block;font-size:12px;font-weight:600;color:var(--text-2,#94a3b8);margin-bottom:6px;">Statement Password</label>
          <div style="display:flex;gap:6px;">
            <input type="password" id="lm-pwd-input" value="${cachedHint}" placeholder="Enter bank PDF password" style="flex:1;box-sizing:border-box;padding:10px 14px;background:var(--bg3,#111736);border:1px solid var(--border,rgba(255,255,255,0.12));border-radius:8px;color:#fff;font-size:14px;outline:none;" />
            <button type="button" id="lm-pwd-eye" title="Show/Hide Password" style="padding:0 12px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.12);border-radius:8px;color:#cbd5e1;cursor:pointer;">👁️</button>
          </div>
        </div>
        <label style="display:flex;align-items:center;gap:8px;font-size:12px;color:#cbd5e1;margin-bottom:18px;cursor:pointer;">
          <input type="checkbox" id="lm-pwd-remember" checked />
          Auto-try this password for other PDFs in this session
        </label>
        <div style="display:flex;justify-content:flex-end;gap:10px;">
          <button id="lm-pwd-cancel" style="padding:8px 16px;background:transparent;border:1px solid var(--border,rgba(255,255,255,0.12));border-radius:8px;color:var(--text-2,#94a3b8);cursor:pointer;">Cancel</button>
          <button id="lm-pwd-submit" style="padding:8px 20px;background:linear-gradient(135deg,#00f0ff,#38bdf8);border:none;border-radius:8px;color:#070914;font-weight:700;cursor:pointer;">Unlock &amp; Parse</button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    const input = document.getElementById('lm-pwd-input');
    input.focus();

    function close() { modal.remove(); }
    document.getElementById('lm-pwd-close').onclick = function () { close(); if (typeof onUnlock === 'function') onUnlock(null); };
    document.getElementById('lm-pwd-cancel').onclick = function () { close(); if (typeof onUnlock === 'function') onUnlock(null); };
    document.getElementById('lm-pwd-eye').onclick = function () {
      input.type = input.type === 'password' ? 'text' : 'password';
    };

    document.getElementById('lm-pwd-submit').onclick = function () {
      const pwd = input.value.trim();
      if (!pwd) {
        if (typeof showToast === 'function') showToast('Please enter password', 'warning');
        return;
      }
      if (document.getElementById('lm-pwd-remember')?.checked) {
        var bKey = String(options.bank || 'GENERIC').toUpperCase();
        _sessionPdfPasswords[bKey] = pwd;
        if (!_sessionPdfPasswords.__recent) _sessionPdfPasswords.__recent = [];
        if (_sessionPdfPasswords.__recent.indexOf(pwd) === -1) _sessionPdfPasswords.__recent.unshift(pwd);
      }
      close();
      if (typeof onUnlock === 'function') onUnlock(pwd);
    };

    input.onkeydown = function(e) {
      if (e.key === 'Enter') document.getElementById('lm-pwd-submit').click();
    };
  }

  function detectPaymentMode(narration, isCreditCard) {
    if (isCreditCard) return 'Credit Card';
    var s = String(narration || '').toUpperCase();
    if (/\bUPI\b|@/.test(s)) return 'UPI';
    if (/\b(?:NEFT|IMPS|RTGS|NACH|ACH)\b/.test(s)) return 'Bank Transfer';
    if (/\b(?:POS|DEBIT\s*CARD|VISA|MASTERCARD|RUPAY)\b/.test(s)) return 'Debit Card';
    if (/\bATM\b|CASH/.test(s)) return 'Cash';
    return 'Bank Transfer';
  }

  /**
   * Resolves final preview records BEFORE any IndexedDB write happens.
   * Used both to render the Stage 2 Approval screen and to commit approved rows.
   */
  function buildPreparedTransactions(txs, defaults) {
    var d = defaults || {};
    var defAccount = d.targetAccount || 'Bank Account';
    var defCardId = d.targetCardId || '';
    var defMode = d.defaultMode || 'auto';
    var defTags = d.defaultTags != null ? String(d.defaultTags).trim() : 'Statement Import';
    var defRecurrence = d.defaultRecurrence || 'none';
    var markReconciled = !!d.markReconciled;
    var isCreditCard = !!d.isCreditCard;

    return (Array.isArray(txs) ? txs : []).map(function (t) {
      var mode = (t.paymentMode && t.paymentMode !== 'auto')
        ? t.paymentMode
        : (defMode !== 'auto' ? defMode : detectPaymentMode(t.name, isCreditCard));
      var account = (t.accountOverride && t.accountOverride.trim()) ? t.accountOverride.trim() : defAccount;
      var cardId = (t.cardIdOverride != null && t.cardIdOverride !== '')
        ? t.cardIdOverride
        : ((t.accountOverride && t.accountOverride.trim() && t.accountOverride.trim() !== defAccount) ? '' : defCardId);
      var noteText = String(t.name || 'Bank Transaction').trim();
      if (t.extraNote && String(t.extraNote).trim()) {
        noteText += ' — ' + String(t.extraNote).trim();
      }
      return Object.assign({}, t, {
        resolvedAccount: account,
        resolvedCardId: cardId,
        resolvedMode: mode,
        resolvedTags: t.tags != null && t.tags !== '' ? String(t.tags).trim() : defTags,
        resolvedRecurrence: t.recurrence || defRecurrence || 'none',
        resolvedReconciled: t.reconciled !== undefined ? !!t.reconciled : markReconciled,
        resolvedNote: noteText
      });
    });
  }

  function _dueMatchTokens(str) {
    return String(str || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .split(/\s+/)
      .filter(function (w) { return w.length >= 3 && !/^(upi|imps|neft|rtgs|ach|bill|pay|paid|auto|mandate|ltd|pvt|inc)$/.test(w); });
  }

  function findScheduledDueMatches(txs, stateOverride) {
    var st = stateOverride || (typeof window !== 'undefined' && window.state ? window.state : {});
    var txsList = Array.isArray(txs) ? txs : [];
    var rems = (Array.isArray(st.reminders) ? st.reminders : []).filter(function (r) {
      return r && !r.deleted && !r.completed && !r.paid && Number(r.amount || 0) >= 10;
    });
    var subs = (Array.isArray(st.subscriptions) ? st.subscriptions : []).filter(function (s) {
      return s && !s.deleted && s.active !== false && Number(s.amount || 0) >= 10;
    });

    var usedRem = new Set();
    var usedSub = new Set();
    var matches = [];

    txsList.forEach(function (t) {
      if (!t || !t.selected || (t.type !== 'out' && t.type !== 'expense')) return;
      var amt = Math.abs(Number(t.amount || 0));
      if (amt < 10) return;
      var txTokens = _dueMatchTokens((t.resolvedNote || t.name || '') + ' ' + (t.category || ''));

      var bestRem = rems.find(function (r) {
        if (usedRem.has(String(r.id))) return false;
        var rAmt = Math.abs(Number(r.amount || 0));
        var relDiff = rAmt > 0 ? Math.abs(amt - rAmt) / rAmt : 1;
        if (relDiff > 0.05) return false;
        var rTokens = _dueMatchTokens((r.title || '') + ' ' + (r.category || ''));
        var tokenHit = rTokens.some(function (rt) { return txTokens.indexOf(rt) !== -1; });
        return tokenHit || (rAmt >= 100 && Math.abs(amt - rAmt) <= 1);
      });
      if (bestRem) {
        usedRem.add(String(bestRem.id));
        matches.push({ tx: t, targetType: 'reminder', targetId: bestRem.id, targetTitle: bestRem.title || 'Reminder', targetAmount: Number(bestRem.amount || 0) });
        return;
      }

      var bestSub = subs.find(function (s) {
        if (usedSub.has(String(s.id))) return false;
        var sAmt = Math.abs(Number(s.amount || 0));
        var relDiff = sAmt > 0 ? Math.abs(amt - sAmt) / sAmt : 1;
        if (relDiff > 0.05) return false;
        var sTokens = _dueMatchTokens((s.name || '') + ' ' + (s.category || ''));
        return sTokens.some(function (stTok) { return txTokens.indexOf(stTok) !== -1; });
      });
      if (bestSub) {
        usedSub.add(String(bestSub.id));
        matches.push({ tx: t, targetType: 'subscription', targetId: bestSub.id, targetTitle: bestSub.name || 'Subscription', targetAmount: Number(bestSub.amount || 0) });
      }
    });

    return matches;
  }

  async function commitParsedTransactions(txs, options) {
    var opts = options || {};
    var preparedAll = buildPreparedTransactions(txs, opts);
    var targetAccount = opts.targetAccount || 'Bank Account';
    var fileName = opts.fileName || opts.bank || 'Statement';
    var fileHash = opts.fileHash || '';

    var toImport = preparedAll.filter(function (t) { return t && t.selected; });
    if (!toImport.length) return { count: 0, batchId: '', importedIds: [] };

    var batchId = 'stmt_batch_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
    var existingById = new Set();
    var existingHashes = new Set();
    var existingUtrPaise = new Set();
    if (typeof window !== 'undefined' && window.state && Array.isArray(window.state.transactions)) {
      window.state.transactions.forEach(function (ex) {
        if (!ex) return;
        if (ex.id != null) existingById.add(String(ex.id));
        if (ex.importHash) existingHashes.add(String(ex.importHash));
        if (ex.refNo && String(ex.refNo).trim().length >= 6) {
          existingUtrPaise.add(String(ex.refNo).trim().toLowerCase() + '|' + Math.round(Math.abs(Number(ex.amount || 0)) * 100));
        }
      });
    }

    var count = 0;
    var importedIds = [];
    var totalOut = 0;
    var totalIn = 0;
    var nowIso = new Date().toISOString();

    for (var i = 0; i < toImport.length; i++) {
      var t = toImport[i];
      if (t.isDuplicate && !t._userForceSelected) continue; // Hard duplicate protection unless user explicitly checks row in modal
      var canonicalId = t.importHash ? ('tx_stmt_' + t.importHash) : (t.id || ('tx_' + Math.random().toString(36).slice(2, 9) + '_' + Date.now().toString(36)));
      var utrKey = (t.refNo && String(t.refNo).trim().length >= 6)
        ? (String(t.refNo).trim().toLowerCase() + '|' + Math.round(Math.abs(Number(t.amount || 0)) * 100))
        : '';
      if (existingById.has(canonicalId) || (t.importHash && existingHashes.has(String(t.importHash))) || (utrKey && existingUtrPaise.has(utrKey))) {
        continue; // Hard cryptographic idempotency guard
      }

      var newTx = {
        id: canonicalId,
        importHash: t.importHash || '',
        importBatchId: batchId,
        date: t.date,
        amount: Number(t.amount || 0),
        type: t.type || 'out',
        category: t.category || 'Other',
        account: t.resolvedAccount || targetAccount,
        paymentMode: t.resolvedMode || 'Bank Transfer',
        note: t.resolvedNote || t.name,
        refNo: t.refNo || '',
        tags: t.resolvedTags || '',
        recurrence: t.resolvedRecurrence || 'none',
        reconciled: !!t.resolvedReconciled,
        reconciledAt: t.resolvedReconciled ? nowIso : undefined,
        cardId: t.resolvedCardId || undefined,
        importedFrom: fileName,
        balanceVerified: !!t.balanceVerified,
        createdAt: nowIso
      };

      if (t._categoryEdited && typeof window !== 'undefined' && window.LM_CategoryRules && typeof window.LM_CategoryRules.learnFromTransaction === 'function') {
        try { window.LM_CategoryRules.learnFromTransaction(t.name, t.category, t.type); } catch (e) {}
      }

      if (typeof window !== 'undefined' && typeof window.put === 'function') {
        await window.put('transactions', newTx);
        if (newTx.recurrence && newTx.recurrence !== 'none') {
          try {
            await window.put('recurringTransactions', Object.assign({}, newTx, { id: 'rec_' + canonicalId, originalTxId: canonicalId }));
          } catch (recErr) {}
        }
        if (window.state && Array.isArray(window.state.transactions)) {
          window.state.transactions.push(newTx);
        }
        existingById.add(canonicalId);
        if (newTx.importHash) existingHashes.add(String(newTx.importHash));
        if (utrKey) existingUtrPaise.add(utrKey);
        importedIds.push(canonicalId);
        if (newTx.type === 'out') totalOut += newTx.amount;
        else if (newTx.type === 'in') totalIn += newTx.amount;
        count++;
        if (typeof opts.onProgress === 'function') opts.onProgress(i + 1, toImport.length);
      }
    }

    if (count > 0) {
      _recordImportBatch({
        batchId: batchId,
        fileName: fileName,
        fileHash: fileHash,
        targetAccount: targetAccount,
        importedCount: count,
        importedIds: importedIds,
        totalOut: totalOut,
        totalIn: totalIn,
        importedAt: new Date().toISOString()
      });

      // #2 Remember preferred account/card/mode for this bank profile
      if (opts.bank) {
        saveBankAccountPref(opts.bank, {
          targetAccount: targetAccount,
          targetCardId: opts.targetCardId || '',
          defaultMode: opts.defaultMode || 'auto'
        });
      }

      // #8 Optional Credit Card due / Bank Closing Balance auto-sync
      var balanceSynced = false;
      if (opts.syncBalance) {
        var syncCardAmt = opts.statementTotalDue != null ? Number(opts.statementTotalDue) : null;
        if (opts.targetCardId && typeof window !== 'undefined' && window.LM_CreditCardsService?.updateCard) {
          var newDue = syncCardAmt != null ? syncCardAmt : Number(Math.max(0, totalOut - totalIn).toFixed(2));
          try {
            await window.LM_CreditCardsService.updateCard(opts.targetCardId, { current_due: newDue });
            balanceSynced = true;
          } catch (cardErr) {}
        }
        if (opts.closingBalance != null) {
          _saveAccountBalanceSnapshot(targetAccount, opts.closingBalance, toImport[toImport.length - 1]?.date || '');
          balanceSynced = true;
        }
      }

      // #3 Optional Auto-Reconcile matching Reminders & Subscriptions when debits appear in statement
      var settledDuesCount = 0;
      if (opts.autoSettleDues !== false && typeof window !== 'undefined' && window.state) {
        var dueMatches = findScheduledDueMatches(toImport, window.state);
        for (var dmIdx = 0; dmIdx < dueMatches.length; dmIdx++) {
          var dm = dueMatches[dmIdx];
          if (dm.targetType === 'reminder' && Array.isArray(window.state.reminders)) {
            var remObj = window.state.reminders.find(function (r) { return r && String(r.id) === String(dm.targetId); });
            if (remObj) {
              remObj.completed = true;
              remObj.paid = true;
              remObj.completedAt = nowIso;
              remObj.completedCycleDate = dm.tx.date || nowIso.slice(0, 10);
              try { if (typeof window.put === 'function') await window.put('reminders', remObj); } catch (e) {}
              settledDuesCount++;
            }
          } else if (dm.targetType === 'subscription' && Array.isArray(window.state.subscriptions)) {
            var subObj = window.state.subscriptions.find(function (s) { return s && String(s.id) === String(dm.targetId); });
            if (subObj) {
              subObj.lastPaidDate = dm.tx.date || nowIso.slice(0, 10);
              try { if (typeof window.put === 'function') await window.put('subscriptions', subObj); } catch (e) {}
              settledDuesCount++;
            }
          }
        }
      }

      if (typeof window !== 'undefined' && typeof window.autoBackup === 'function') {
        try { window.autoBackup(); } catch (e) {}
      }
      if (typeof window !== 'undefined' && window.LM_Bus) {
        window.LM_Bus.emit('lm:tx:added', { count: count, source: 'statement_import', batchId: batchId, balanceSynced: balanceSynced });
        window.LM_Bus.broadcast('lm:data:changed', { store: 'transactions', action: 'import', count: count });
      }
      if (typeof window !== 'undefined' && typeof window.renderAll === 'function') window.renderAll();
      if (typeof window !== 'undefined' && typeof window.refreshRecentList === 'function') window.refreshRecentList();
    }

    return { count: count, batchId: batchId, importedIds: importedIds, totalOut: totalOut, totalIn: totalIn, settledDuesCount: settledDuesCount || 0 };
  }

  function showImportHistoryModal() {
    var existing = document.getElementById('lm-stmt-history-modal');
    if (existing) existing.remove();
    var batches = getImportHistory();

    var modal = document.createElement('div');
    modal.className = 'modal-overlay show';
    modal.id = 'lm-stmt-history-modal';
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.76);backdrop-filter:blur(5px);z-index:10000;display:flex;align-items:center;justify-content:center;padding:12px;';

    modal.innerHTML = `
      <div style="background:var(--surface-card,#0c1026);border:1px solid var(--border,rgba(255,255,255,0.1));border-radius:16px;max-width:640px;width:100%;max-height:86vh;display:flex;flex-direction:column;overflow:hidden;">
        <div style="padding:14px 20px;border-bottom:1px solid var(--border,rgba(255,255,255,0.1));display:flex;justify-content:space-between;align-items:center;">
          <div>
            <h3 style="margin:0;font-size:16px;font-weight:700;color:var(--text,#f1f5f9);">📜 Recent Statement Imports &amp; Rollback</h3>
            <div style="font-size:11px;color:var(--text-3,#94a3b8);margin-top:2px;">Undo any import batch cleanly in 1 click if wrong account or file was chosen</div>
          </div>
          <button id="lm-hist-close" style="background:none;border:none;color:var(--text-3,#64748b);font-size:22px;cursor:pointer;">×</button>
        </div>
        <div id="lm-hist-body" style="flex:1;overflow-y:auto;padding:14px 20px;display:flex;flex-direction:column;gap:8px;">
          ${batches.length ? batches.map(b => `
            <div style="background:rgba(255,255,255,0.03);border:1px solid var(--border,rgba(255,255,255,0.08));border-radius:10px;padding:10px 14px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
              <div>
                <div style="font-weight:700;font-size:13px;color:var(--text,#f1f5f9);">${_esc(b.fileName || 'Statement')} · <span style="color:#00f0ff;">${_esc(b.targetAccount)}</span></div>
                <div style="font-size:11px;color:var(--text-2,#94a3b8);margin-top:2px;">${b.importedCount} txns · Out: ₹${Number(b.totalOut || 0).toLocaleString('en-IN')} · In: ₹${Number(b.totalIn || 0).toLocaleString('en-IN')} · ${new Date(b.importedAt).toLocaleString()}</div>
              </div>
              <button class="lm-hist-undo-btn" data-batch-id="${_esc(b.batchId)}" style="padding:6px 12px;border-radius:8px;border:1px solid rgba(244,63,94,0.4);background:rgba(244,63,94,0.12);color:#f43f5e;font-size:11px;font-weight:600;cursor:pointer;">↩️ Undo Batch</button>
            </div>
          `).join('') : '<div style="text-align:center;color:var(--text-3,#94a3b8);padding:28px;font-size:13px;">No statement import batches recorded yet.</div>'}
        </div>
      </div>
    `;

    document.body.appendChild(modal);
    document.getElementById('lm-hist-close').onclick = () => modal.remove();
    modal.querySelectorAll('.lm-hist-undo-btn').forEach(btn => {
      btn.onclick = async function () {
        var bId = this.dataset.batchId;
        var ok = (typeof window !== 'undefined' && window.LM_Dialog && typeof window.LM_Dialog.confirm === 'function')
          ? await window.LM_Dialog.confirm('Remove all transactions from this statement import batch?', {
              title: 'Undo Statement Batch',
              danger: true,
              confirmText: 'Remove Batch'
            })
          : false;
        if (!ok) return;
        this.disabled = true;
        this.textContent = 'Rolling back…';
        var deleted = await rollbackImportBatch(bId);
        if (typeof showToast === 'function') showToast(`↩️ Rolled back ${deleted} imported transactions.`, 'info');
        modal.remove();
      };
    });
  }

  // Show 2-Stage Import Workbench Modal (Stage 1: Edit, Select/Unselect, Provide Details -> Stage 2: Preview Populated Data & Explicit Approval)
  function showImportModal(parsedResult) {
    var existingModal = document.getElementById('lm-stmt-modal');
    if (existingModal) existingModal.remove();

    var txs = Array.isArray(parsedResult.transactions) ? parsedResult.transactions : [];
    var bankBadge = (parsedResult.bank && parsedResult.bank !== 'GENERIC') ? parsedResult.bank : '';
    var fileLabel = parsedResult.fileName ? _esc(parsedResult.fileName) : 'Monthly Statement';
    var balAudit = parsedResult.balanceAudit || null;
    var history = getImportHistory();
    var priorBatch = parsedResult.fileHash
      ? history.find(function (b) { return b.fileHash === parsedResult.fileHash; })
      : null;

    var cards = (typeof window !== 'undefined' && window.state && Array.isArray(window.state.credit_cards))
      ? window.state.credit_cards
      : [];
    var dropdownAccs = (typeof window !== 'undefined' && window.state && window.state.dropdowns && Array.isArray(window.state.dropdowns.accounts))
      ? window.state.dropdowns.accounts
      : [];
    var existingAccs = new Set(['Bank Account', 'Savings Account', 'UPI', 'Cash'].concat(dropdownAccs));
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

    var dropdownCats = (typeof window !== 'undefined' && window.state && window.state.dropdowns && Array.isArray(window.state.dropdowns.categories))
      ? window.state.dropdowns.categories
      : [];
    var categoryList = Array.from(new Set([
      'Food & Dining', 'Groceries', 'Transport & Fuel', 'Shopping', 'Bills & Utilities',
      'Salary', 'Investment', 'Healthcare', 'Entertainment', 'Subscriptions',
      'Loan / EMI', 'Rent', 'Transfer', 'Other'
    ].concat(dropdownCats)));

    var rememberedPref = getBankAccountPref(parsedResult.bank || 'GENERIC');
    var defaultTarget = null;
    if (parsedResult._overrideTargetAccount) {
      defaultTarget = accountOptions.find(function (opt) { return opt.value === parsedResult._overrideTargetAccount; });
    }
    if (!defaultTarget && rememberedPref && rememberedPref.targetAccount) {
      defaultTarget = accountOptions.find(function (opt) { return opt.value === rememberedPref.targetAccount; });
    }
    if (!defaultTarget) {
      defaultTarget = accountOptions.find(function (opt) {
        if (parsedResult.isCreditCard && opt.cardId && bankBadge) {
          return opt.value.toUpperCase().includes(bankBadge);
        }
        return bankBadge && opt.value.toUpperCase().includes(bankBadge);
      }) || accountOptions[0];
    }
    var initialDefaultMode = parsedResult._overrideDefaultMode || (rememberedPref && rememberedPref.defaultMode) || 'auto';

    var newCount = txs.filter(t => !t.isDuplicate).length;
    var dupCount = txs.filter(t => t.isDuplicate).length;
    var expCount = txs.filter(t => t.type === 'out').length;
    var incCount = txs.filter(t => t.type === 'in').length;
    var trfCount = txs.filter(t => t.type === 'transfer').length;
    var reviewCount = txs.filter(t => t.dupStatus === 'near_match' || t.category === 'Other').length;

    var modal = document.createElement('div');
    modal.className = 'modal-overlay show';
    modal.id = 'lm-stmt-modal';
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.8);backdrop-filter:blur(6px);z-index:9999;display:flex;align-items:center;justify-content:center;padding:6px;';

    modal.innerHTML = `
      <style>
        #lm-stmt-modal .lm-stmt-shell {
          background: var(--surface-card,#0c1026);
          border: 1px solid var(--border,rgba(255,255,255,0.12));
          border-radius: 14px;
          max-width: 1120px;
          width: 100%;
          height: 96vh;
          max-height: 96vh;
          display: flex;
          flex-direction: column;
          box-shadow: 0 20px 56px rgba(0,0,0,0.7);
          overflow: hidden;
        }
        #lm-stmt-modal .lm-stmt-table-scroll {
          flex: 1 1 auto;
          min-height: 280px;
          overflow-y: auto;
          padding: 4px 14px 10px;
          -webkit-overflow-scrolling: touch;
        }
        #lm-stmt-modal thead th {
          position: sticky;
          top: 0;
          z-index: 4;
          background: var(--surface-card,#0c1026);
          border-bottom: 1px solid rgba(255,255,255,0.12);
        }
        #lm-stmt-modal .lm-pill-scroll {
          display: flex;
          gap: 5px;
          overflow-x: auto;
          flex-wrap: nowrap;
          scrollbar-width: none;
          -webkit-overflow-scrolling: touch;
        }
        #lm-stmt-modal .lm-pill-scroll::-webkit-scrollbar { display: none; }
        @media (max-width: 720px) {
          #lm-stmt-modal { padding: 0 !important; }
          #lm-stmt-modal .lm-stmt-shell { height: 100vh; max-height: 100vh; border-radius: 0; border: none; }
          #lm-stmt-modal .lm-stmt-table-scroll { padding: 4px 10px 8px; }
          #lm-stmt-modal table, #lm-stmt-modal tbody { display: block; width: 100%; }
          #lm-stmt-modal thead { display: none; }
          #lm-stmt-modal tr.lm-stmt-row {
            display: grid;
            grid-template-columns: 24px 1fr auto;
            grid-template-areas:
              "cb desc amt"
              "meta meta meta";
            gap: 5px 8px;
            align-items: center;
            padding: 8px 6px;
            border-bottom: 1px solid rgba(255,255,255,0.07) !important;
          }
          #lm-stmt-modal tr.lm-stmt-row td { display: block; padding: 0 !important; border: none; width: auto !important; min-width: 0 !important; }
          #lm-stmt-modal tr.lm-stmt-row td:nth-child(1) { grid-area: cb; }
          #lm-stmt-modal tr.lm-stmt-row td:nth-child(3) { grid-area: desc; }
          #lm-stmt-modal tr.lm-stmt-row td:nth-child(5) { grid-area: amt; }
          #lm-stmt-modal tr.lm-stmt-row td:nth-child(2),
          #lm-stmt-modal tr.lm-stmt-row td:nth-child(4),
          #lm-stmt-modal tr.lm-stmt-row td:nth-child(6),
          #lm-stmt-modal tr.lm-stmt-row td:nth-child(7) {
            grid-row: 2;
          }
          #lm-stmt-modal tr.lm-stmt-row {
            grid-template-columns: 24px minmax(0,1fr) auto;
          }
          #lm-stmt-modal tr.lm-stmt-detail-row { display: block; }
          #lm-stmt-modal tr.lm-stmt-detail-row > td { display: block; width: 100%; box-sizing: border-box; }
          #lm-stmt-modal .lm-mob-subrow { display: flex !important; flex-wrap: wrap; gap: 6px; align-items: center; grid-column: 1 / -1; }
        }
      </style>
      <datalist id="lm-stmt-cat-datalist">
        ${categoryList.map(c => `<option value="${_esc(c)}"></option>`).join('')}
      </datalist>
      <div class="lm-stmt-shell">

        <!-- Compact Header & Stepper -->
        <div style="padding:8px 14px;border-bottom:1px solid var(--border,rgba(255,255,255,0.1));display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;flex-shrink:0;">
          <div style="min-width:0;flex:1;">
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
              <h3 style="margin:0;font-size:14px;font-weight:700;color:var(--text,#f1f5f9);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:340px;">📄 ${fileLabel}</h3>
              ${bankBadge ? `<span style="font-size:10px;padding:1px 7px;border-radius:999px;background:rgba(0,240,255,0.15);color:#00f0ff;font-weight:700;">${_esc(bankBadge)}</span>` : ''}
              ${parsedResult.isCreditCard ? `<span style="font-size:10px;padding:1px 7px;border-radius:999px;background:rgba(168,85,247,0.15);color:#c084fc;font-weight:700;">Card</span>` : ''}
              ${balAudit && balAudit.verifiedCount > 0 ? `<span style="font-size:10px;padding:1px 7px;border-radius:999px;background:rgba(16,185,129,0.15);color:#10b981;font-weight:700;">✓ Bal Proof ${balAudit.verifiedCount}/${balAudit.totalWithBalance}</span>` : ''}
            </div>
            <div style="display:flex;align-items:center;gap:6px;font-size:10.5px;margin-top:2px;flex-wrap:wrap;">
              <span id="lm-step-pill-1" style="padding:1px 6px;border-radius:5px;background:rgba(0,240,255,0.16);color:#00f0ff;font-weight:700;">1. Review &amp; Edit</span>
              <span style="color:#64748b;">→</span>
              <span id="lm-step-pill-2" style="padding:1px 6px;border-radius:5px;color:#94a3b8;font-weight:600;">2. Approve (${txs.length})</span>
              <span style="color:#64748b;">·</span>
              <span style="color:#94a3b8;"><strong style="color:#10b981;">${newCount} new</strong>${dupCount ? ` · <strong style="color:#f59e0b;">${dupCount} dup</strong>` : ''}</span>
            </div>
          </div>
          <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
            <button type="button" id="lm-stmt-history-btn" style="padding:5px 9px;background:rgba(255,255,255,0.05);border:1px solid var(--border,rgba(255,255,255,0.12));border-radius:7px;color:var(--text-2,#cbd5e1);font-size:11px;cursor:pointer;">📜 (${history.length})</button>
            <button id="lm-stmt-close" style="background:none;border:none;color:var(--text-3,#64748b);font-size:22px;cursor:pointer;line-height:1;">×</button>
          </div>
        </div>

        ${priorBatch ? `
          <div style="padding:5px 14px;background:rgba(245,158,11,0.14);border-bottom:1px solid rgba(245,158,11,0.3);color:#fbbf24;font-size:11px;flex-shrink:0;">
            ⚠️ Previously imported into <strong>${_esc(priorBatch.targetAccount)}</strong> (${new Date(priorBatch.importedAt).toLocaleDateString()}). Duplicates remain unchecked.
          </div>
        ` : ''}

        <!-- ==================== STAGE 1: EDIT, MULTI-SELECT & DETAILS ==================== -->
        <div id="lm-stmt-stage-1" style="flex:1;display:flex;flex-direction:column;min-height:0;overflow:hidden;">

          <!-- Ultra-Slim Single Sticky Control Bar (Keeps ~78% screen height for transactions!) -->
          <div style="padding:6px 14px;border-bottom:1px solid var(--border,rgba(255,255,255,0.08));background:rgba(0,0,0,0.28);display:flex;flex-direction:column;gap:6px;flex-shrink:0;">
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
              <button type="button" id="lm-toggle-defaults-btn" style="padding:4px 9px;border-radius:7px;border:1px solid rgba(0,240,255,0.3);background:rgba(0,240,255,0.08);color:#00f0ff;font-size:11px;font-weight:600;cursor:pointer;white-space:nowrap;">🏦 <span id="lm-acc-chip-label">${_esc(defaultTarget ? defaultTarget.value : 'Bank Account')}</span> ▾</button>
              <button type="button" id="lm-toggle-bulk-btn" style="padding:4px 9px;border-radius:7px;border:1px solid rgba(129,140,248,0.35);background:rgba(99,102,241,0.12);color:#a5b4fc;font-size:11px;font-weight:600;cursor:pointer;white-space:nowrap;">🛠️ Select &amp; Bulk ▾</button>
              <input type="text" id="lm-stmt-search-input" placeholder="🔍 Search narration, ref, ₹…" style="flex:1;min-width:135px;background:var(--bg3,#111736);border:1px solid var(--border,rgba(255,255,255,0.12));border-radius:7px;color:#fff;padding:4px 9px;font-size:11px;" />
            </div>
            <div class="lm-pill-scroll" style="font-size:10.5px;">
              <button type="button" class="lm-stmt-filter-btn active" data-filter="all" style="padding:3px 9px;border-radius:999px;border:1px solid rgba(0,240,255,0.4);background:rgba(0,240,255,0.15);color:#00f0ff;font-weight:600;cursor:pointer;white-space:nowrap;">All (${txs.length})</button>
              <button type="button" class="lm-stmt-filter-btn" data-filter="new" style="padding:3px 9px;border-radius:999px;border:1px solid var(--border,rgba(255,255,255,0.1));background:transparent;color:var(--text-2,#94a3b8);font-weight:600;cursor:pointer;white-space:nowrap;">✅ New (${newCount})</button>
              <button type="button" class="lm-stmt-filter-btn" data-filter="out" style="padding:3px 9px;border-radius:999px;border:1px solid var(--border,rgba(255,255,255,0.1));background:transparent;color:#fda4af;font-weight:600;cursor:pointer;white-space:nowrap;">💸 Exp (${expCount})</button>
              <button type="button" class="lm-stmt-filter-btn" data-filter="in" style="padding:3px 9px;border-radius:999px;border:1px solid var(--border,rgba(255,255,255,0.1));background:transparent;color:#6ee7b7;font-weight:600;cursor:pointer;white-space:nowrap;">💰 Cr (${incCount})</button>
              <button type="button" class="lm-stmt-filter-btn" data-filter="transfer" style="padding:3px 9px;border-radius:999px;border:1px solid var(--border,rgba(255,255,255,0.1));background:transparent;color:#7dd3fc;font-weight:600;cursor:pointer;white-space:nowrap;">⇄ Trf (${trfCount})</button>
              <button type="button" class="lm-stmt-filter-btn" data-filter="duplicates" style="padding:3px 9px;border-radius:999px;border:1px solid var(--border,rgba(255,255,255,0.1));background:transparent;color:#fbbf24;font-weight:600;cursor:pointer;white-space:nowrap;">⚠️ Dups (${dupCount})</button>
              <button type="button" class="lm-stmt-filter-btn" data-filter="review" style="padding:3px 9px;border-radius:999px;border:1px solid var(--border,rgba(255,255,255,0.1));background:transparent;color:var(--text-2,#94a3b8);font-weight:600;cursor:pointer;white-space:nowrap;">🔍 Review (${reviewCount})</button>
            </div>
          </div>

          <!-- Collapsible Global Defaults Drawer (Hidden by default -> saves ~180px on mobile!) -->
          <div id="lm-defaults-drawer" style="display:none;padding:10px 14px;background:rgba(15,23,42,0.92);grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;font-size:11px;border-bottom:1px solid rgba(0,240,255,0.2);flex-shrink:0;">
            <label style="display:flex;flex-direction:column;gap:3px;color:var(--text-2,#94a3b8);">
              Target Account / Card:
              <select id="lm-stmt-target-account" style="background:var(--bg3,#111736);border:1px solid var(--border,rgba(255,255,255,0.12));border-radius:6px;color:#fff;padding:5px 8px;font-size:11px;">
                ${accountOptions.map(opt => `<option value="${_esc(opt.value)}" data-card-id="${_esc(opt.cardId)}" ${defaultTarget && defaultTarget.value === opt.value ? 'selected' : ''}>${_esc(opt.label)}</option>`).join('')}
              </select>
            </label>
            <label style="display:flex;flex-direction:column;gap:3px;color:var(--text-2,#94a3b8);">
              Default Payment Mode:
              <select id="lm-stmt-default-mode" style="background:var(--bg3,#111736);border:1px solid var(--border,rgba(255,255,255,0.12));border-radius:6px;color:#fff;padding:5px 8px;font-size:11px;">
                <option value="auto" ${initialDefaultMode === 'auto' ? 'selected' : ''}>Auto-Detect (UPI/Card/NEFT)</option>
                <option value="UPI" ${initialDefaultMode === 'UPI' ? 'selected' : ''}>UPI</option>
                <option value="Bank Transfer" ${initialDefaultMode === 'Bank Transfer' ? 'selected' : ''}>Bank Transfer</option>
                <option value="Debit Card" ${initialDefaultMode === 'Debit Card' ? 'selected' : ''}>Debit Card</option>
                <option value="Credit Card" ${initialDefaultMode === 'Credit Card' ? 'selected' : ''}>Credit Card</option>
                <option value="Cash" ${initialDefaultMode === 'Cash' ? 'selected' : ''}>Cash</option>
              </select>
            </label>
            <label style="display:flex;flex-direction:column;gap:3px;color:var(--text-2,#94a3b8);">
              Default Recurrence:
              <select id="lm-stmt-default-recurrence" style="background:var(--bg3,#111736);border:1px solid var(--border,rgba(255,255,255,0.12));border-radius:6px;color:#fff;padding:5px 8px;font-size:11px;">
                <option value="none" selected>None (One-Time)</option>
                <option value="monthly">Monthly</option>
                <option value="weekly">Weekly</option>
                <option value="yearly">Yearly</option>
                <option value="daily">Daily</option>
              </select>
            </label>
            <label style="display:flex;flex-direction:column;gap:3px;color:var(--text-2,#94a3b8);">
              Default Tags:
              <input type="text" id="lm-stmt-default-tags" value="Statement Import" placeholder="e.g. Monthly Statement" style="background:var(--bg3,#111736);border:1px solid var(--border,rgba(255,255,255,0.12));border-radius:6px;color:#fff;padding:5px 8px;font-size:11px;" />
            </label>
            <label style="display:flex;align-items:center;gap:6px;color:var(--text-2,#cbd5e1);padding-top:14px;cursor:pointer;">
              <input type="checkbox" id="lm-stmt-mark-reconciled" checked style="cursor:pointer;" /> Mark Bank Reconciled ✓
            </label>
          </div>

          <!-- Collapsible Select & Bulk Update Drawer (Hidden by default -> saves ~140px!) -->
          <div id="lm-bulk-drawer" style="display:none;padding:8px 14px;flex-direction:column;gap:7px;border-bottom:1px solid rgba(129,140,248,0.25);background:rgba(15,23,42,0.92);flex-shrink:0;">
            <div style="display:flex;gap:5px;flex-wrap:wrap;font-size:11px;">
              <button type="button" id="lm-sel-new" style="padding:4px 8px;border-radius:6px;border:1px solid rgba(16,185,129,0.4);background:rgba(16,185,129,0.12);color:#10b981;font-weight:600;cursor:pointer;">☑ Select New</button>
              <button type="button" id="lm-sel-visible" style="padding:4px 8px;border-radius:6px;border:1px solid rgba(56,189,248,0.4);background:rgba(56,189,248,0.12);color:#38bdf8;font-weight:600;cursor:pointer;">☑ Select Visible</button>
              <button type="button" id="lm-unsel-visible" style="padding:4px 8px;border-radius:6px;border:1px solid var(--border,rgba(255,255,255,0.12));background:transparent;color:var(--text-2,#cbd5e1);font-weight:600;cursor:pointer;">☐ Unselect Visible</button>
              <button type="button" id="lm-unsel-all" style="padding:4px 8px;border-radius:6px;border:1px solid var(--border,rgba(255,255,255,0.12));background:transparent;color:#f43f5e;font-weight:600;cursor:pointer;">☐ Clear All</button>
              <button type="button" id="lm-sel-invert" style="padding:4px 8px;border-radius:6px;border:1px solid var(--border,rgba(255,255,255,0.12));background:transparent;color:var(--text-2,#94a3b8);font-weight:600;cursor:pointer;">⇄ Invert</button>
            </div>
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:11px;">
              <span style="color:#94a3b8;font-weight:600;">Bulk:</span>
              <input type="text" id="lm-bulk-cat" list="lm-stmt-cat-datalist" placeholder="Set Category…" style="background:var(--bg3,#111736);border:1px solid var(--border,rgba(255,255,255,0.1));border-radius:6px;color:#fff;padding:3px 7px;font-size:11px;width:110px;" />
              <select id="lm-bulk-type" style="background:var(--bg3,#111736);border:1px solid var(--border,rgba(255,255,255,0.1));border-radius:6px;color:#fff;padding:3px 6px;font-size:11px;">
                <option value="">Type (Keep)</option>
                <option value="out">EXPENSE</option>
                <option value="in">INCOME</option>
                <option value="transfer">TRANSFER</option>
              </select>
              <select id="lm-bulk-mode" style="background:var(--bg3,#111736);border:1px solid var(--border,rgba(255,255,255,0.1));border-radius:6px;color:#fff;padding:3px 6px;font-size:11px;">
                <option value="">Mode (Keep)</option>
                <option value="UPI">UPI</option>
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Debit Card">Debit Card</option>
                <option value="Credit Card">Credit Card</option>
                <option value="Cash">Cash</option>
              </select>
              <input type="text" id="lm-bulk-tags" placeholder="Set Tags…" style="background:var(--bg3,#111736);border:1px solid var(--border,rgba(255,255,255,0.1));border-radius:6px;color:#fff;padding:3px 7px;font-size:11px;width:95px;" />
              <button type="button" id="lm-bulk-apply-btn" style="padding:4px 10px;border-radius:6px;border:none;background:rgba(99,102,241,0.28);color:#a5b4fc;font-weight:700;cursor:pointer;">Apply Checked</button>
              <button type="button" id="lm-bulk-flip-drcr-btn" style="padding:4px 10px;border-radius:6px;border:1px solid rgba(56,189,248,0.35);background:rgba(56,189,248,0.12);color:#38bdf8;font-weight:700;cursor:pointer;" title="Flip Expense ↔ Income on checked rows">⇄ Flip Dr/Cr</button>
            </div>
          </div>

          <!-- Transaction Edit Table (Primary Workspace — Full Height!) -->
          <div class="lm-stmt-table-scroll">
            <table style="width:100%;border-collapse:collapse;font-size:12px;color:var(--text,#f1f5f9);">
              <thead>
                <tr style="text-align:left;color:var(--text-3,#64748b);">
                  <th style="padding:7px 4px;width:28px;"><input type="checkbox" id="lm-master-vis-cb" title="Select/Unselect all visible rows" ${newCount > 0 ? 'checked' : ''} style="cursor:pointer;" /></th>
                  <th style="padding:7px 4px;">Date</th>
                  <th style="padding:7px 6px;">Description &amp; Status</th>
                  <th style="padding:7px 6px;">Category</th>
                  <th style="padding:7px 6px;text-align:right;">Amount (₹)</th>
                  <th style="padding:7px 6px;text-align:center;">Type</th>
                  <th style="padding:7px 4px;text-align:center;">Details</th>
                </tr>
              </thead>
              <tbody>
                ${txs.map((t, idx) => {
                  var statusBadge = '';
                  if (t.isDuplicate) {
                    statusBadge = `<span style="font-size:10px;color:#fbbf24;background:rgba(245,158,11,0.14);padding:1px 6px;border-radius:4px;font-weight:600;">⚠️ ${_esc(t.dupReason || 'Duplicate')}</span>`;
                  } else if (t.dupStatus === 'near_match') {
                    statusBadge = `<span style="font-size:10px;color:#38bdf8;background:rgba(56,189,248,0.14);padding:1px 6px;border-radius:4px;font-weight:600;">🔍 ${_esc(t.dupReason)}</span>`;
                  } else if (t.seqIndex > 1) {
                    statusBadge = `<span style="font-size:10px;color:#10b981;background:rgba(16,185,129,0.14);padding:1px 6px;border-radius:4px;font-weight:600;">✓ Valid Repeat #${t.seqIndex}</span>`;
                  }
                  return `
                  <tr class="lm-stmt-row" data-idx="${idx}" data-type="${_esc(t.type || 'out')}" data-dup="${t.isDuplicate ? '1' : '0'}" data-review="${(t.dupStatus === 'near_match' || t.category === 'Other') ? '1' : '0'}" style="border-bottom:1px solid rgba(255,255,255,0.04);${t.isDuplicate ? 'opacity:0.5;background:rgba(245,158,11,0.04);' : ''}">
                    <td style="padding:6px 4px;">
                      <input type="checkbox" class="lm-stmt-row-cb" data-idx="${idx}" ${t.selected ? 'checked' : ''} style="cursor:pointer;" />
                    </td>
                    <td style="padding:6px 4px;white-space:nowrap;">
                      <input type="date" class="lm-stmt-date-input" data-idx="${idx}" value="${_esc(t.date)}" style="background:var(--bg3,#111736);border:1px solid rgba(255,255,255,0.08);border-radius:4px;color:#cbd5e1;font-size:11px;padding:2px 4px;font-family:var(--font-m,monospace);" />
                    </td>
                    <td style="padding:6px 6px;min-width:165px;">
                      <input type="text" class="lm-stmt-name-input" data-idx="${idx}" value="${_esc(t.name)}" style="width:100%;background:rgba(255,255,255,0.02);border:1px solid rgba(255,255,255,0.06);border-radius:4px;color:inherit;padding:3px 6px;font-size:12px;" />
                      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:2px;align-items:center;">
                        ${statusBadge}
                        ${t.refNo ? `<span style="font-size:10px;color:#64748b;font-family:monospace;">Ref: ${_esc(t.refNo)}</span>` : ''}
                        ${t.sourceFile && Array.isArray(parsedResult.sourceFiles) && parsedResult.sourceFiles.length > 1 ? `<span style="font-size:10px;color:#818cf8;background:rgba(99,102,241,0.12);padding:1px 5px;border-radius:4px;">📄 ${_esc(t.sourceFile)}</span>` : ''}
                        ${t.balanceVerified ? `<span style="font-size:10px;color:#10b981;">✓Bal</span>` : ''}
                      </div>
                    </td>
                    <td style="padding:6px 6px;">
                      <input type="text" class="lm-stmt-cat-input" list="lm-stmt-cat-datalist" data-idx="${idx}" value="${_esc(t.category)}" style="background:var(--bg3,#111736);border:1px solid var(--border,rgba(255,255,255,0.08));border-radius:4px;color:#fff;padding:3px 6px;font-size:11px;width:108px;" />
                    </td>
                    <td style="padding:6px 6px;text-align:right;white-space:nowrap;">
                      <input type="number" step="0.01" min="0.01" class="lm-stmt-amt-input" data-idx="${idx}" value="${Number(t.amount || 0).toFixed(2)}" style="width:88px;text-align:right;background:var(--bg3,#111736);border:1px solid rgba(255,255,255,0.08);border-radius:4px;padding:3px 6px;font-weight:700;font-family:var(--font-m,monospace);color:${t.type === 'in' ? '#10b981' : t.type === 'transfer' ? '#38bdf8' : '#f43f5e'};font-size:11px;" />
                    </td>
                    <td style="padding:6px 6px;text-align:center;">
                      <select class="lm-stmt-type-select" data-idx="${idx}" style="background:var(--bg3,#111736);border:1px solid var(--border,rgba(255,255,255,0.1));border-radius:6px;color:#fff;font-size:10px;padding:3px 5px;font-weight:600;">
                        <option value="out" ${t.type === 'out' ? 'selected' : ''}>EXPENSE</option>
                        <option value="in" ${t.type === 'in' ? 'selected' : ''}>INCOME</option>
                        <option value="transfer" ${t.type === 'transfer' ? 'selected' : ''}>TRANSFER</option>
                      </select>
                    </td>
                    <td style="padding:6px 4px;text-align:center;">
                      <button type="button" class="lm-stmt-details-toggle" data-idx="${idx}" style="padding:3px 8px;border-radius:6px;border:1px solid var(--border,rgba(255,255,255,0.12));background:rgba(255,255,255,0.04);color:#cbd5e1;font-size:10px;cursor:pointer;">⚙️ Edit</button>
                    </td>
                  </tr>
                  <tr class="lm-stmt-detail-row" id="lm-stmt-detail-${idx}" style="display:none;background:rgba(15,23,42,0.75);border-bottom:1px solid rgba(0,240,255,0.15);">
                    <td colspan="7" style="padding:10px 14px;">
                      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:8px;font-size:11px;">
                        <label style="display:flex;flex-direction:column;gap:3px;color:#94a3b8;">
                          Account Override:
                          <select class="lm-det-account" data-idx="${idx}" style="background:#0b1024;border:1px solid rgba(255,255,255,0.12);border-radius:5px;color:#fff;padding:4px 6px;font-size:11px;">
                            <option value="">(Use Target Account)</option>
                            ${accountOptions.map(opt => `<option value="${_esc(opt.value)}" ${t.accountOverride === opt.value ? 'selected' : ''}>${_esc(opt.label)}</option>`).join('')}
                          </select>
                        </label>
                        <label style="display:flex;flex-direction:column;gap:3px;color:#94a3b8;">
                          Payment Mode:
                          <select class="lm-det-mode" data-idx="${idx}" style="background:#0b1024;border:1px solid rgba(255,255,255,0.12);border-radius:5px;color:#fff;padding:4px 6px;font-size:11px;">
                            <option value="auto" ${!t.paymentMode || t.paymentMode==='auto'?'selected':''}>Default / Auto</option>
                            <option value="UPI" ${t.paymentMode==='UPI'?'selected':''}>UPI</option>
                            <option value="Bank Transfer" ${t.paymentMode==='Bank Transfer'?'selected':''}>Bank Transfer</option>
                            <option value="Debit Card" ${t.paymentMode==='Debit Card'?'selected':''}>Debit Card</option>
                            <option value="Credit Card" ${t.paymentMode==='Credit Card'?'selected':''}>Credit Card</option>
                            <option value="Cash" ${t.paymentMode==='Cash'?'selected':''}>Cash</option>
                          </select>
                        </label>
                        <label style="display:flex;flex-direction:column;gap:3px;color:#94a3b8;">
                          Ref / UTR Number:
                          <input type="text" class="lm-det-ref" data-idx="${idx}" value="${_esc(t.refNo || '')}" placeholder="UTR / Ref No." style="background:#0b1024;border:1px solid rgba(255,255,255,0.12);border-radius:5px;color:#fff;padding:4px 6px;font-size:11px;" />
                        </label>
                        <label style="display:flex;flex-direction:column;gap:3px;color:#94a3b8;">
                          Tags:
                          <input type="text" class="lm-det-tags" data-idx="${idx}" value="${_esc(t.tags || '')}" placeholder="e.g. Reimbursement, Tax" style="background:#0b1024;border:1px solid rgba(255,255,255,0.12);border-radius:5px;color:#fff;padding:4px 6px;font-size:11px;" />
                        </label>
                        <label style="display:flex;flex-direction:column;gap:3px;color:#94a3b8;">
                          Recurrence:
                          <select class="lm-det-recur" data-idx="${idx}" style="background:#0b1024;border:1px solid rgba(255,255,255,0.12);border-radius:5px;color:#fff;padding:4px 6px;font-size:11px;">
                            <option value="" ${!t.recurrence?'selected':''}>Default</option>
                            <option value="none" ${t.recurrence==='none'?'selected':''}>None</option>
                            <option value="monthly" ${t.recurrence==='monthly'?'selected':''}>Monthly</option>
                            <option value="weekly" ${t.recurrence==='weekly'?'selected':''}>Weekly</option>
                            <option value="yearly" ${t.recurrence==='yearly'?'selected':''}>Yearly</option>
                            <option value="daily" ${t.recurrence==='daily'?'selected':''}>Daily</option>
                          </select>
                        </label>
                        <label style="display:flex;flex-direction:column;gap:3px;color:#94a3b8;grid-column:span 2;">
                          Additional Note / Memo:
                          <input type="text" class="lm-det-extranote" data-idx="${idx}" value="${_esc(t.extraNote || '')}" placeholder="Add custom memo (appended to note)…" style="background:#0b1024;border:1px solid rgba(255,255,255,0.12);border-radius:5px;color:#fff;padding:4px 6px;font-size:11px;" />
                        </label>
                      </div>
                      ${t.rawDescription && t.rawDescription !== t.name ? `<div style="margin-top:6px;font-size:10.5px;color:#64748b;font-family:monospace;word-break:break-word;">Raw Bank Text: ${_esc(t.rawDescription)}</div>` : ''}
                      <div style="margin-top:8px;padding-top:8px;border-top:1px dashed rgba(255,255,255,0.08);display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:11px;">
                        <button type="button" class="lm-split-toggle" data-idx="${idx}" style="padding:4px 10px;border-radius:6px;border:1px solid rgba(168,85,247,0.4);background:rgba(168,85,247,0.12);color:#c084fc;font-weight:600;cursor:pointer;">✂️ Split Transaction</button>
                        <div class="lm-split-box" id="lm-split-box-${idx}" style="display:none;align-items:center;gap:6px;flex-wrap:wrap;">
                          <span style="color:#94a3b8;">Part 1 ₹:</span>
                          <input type="number" step="0.01" min="0.01" class="lm-split-amt1" data-idx="${idx}" value="${(Number(t.amount || 0) / 2).toFixed(2)}" style="width:76px;background:#0b1024;border:1px solid rgba(255,255,255,0.14);border-radius:5px;color:#fff;padding:3px 6px;font-size:11px;" />
                          <input type="text" list="lm-stmt-cat-datalist" class="lm-split-cat1" data-idx="${idx}" value="${_esc(t.category)}" placeholder="Part 1 Category" style="width:105px;background:#0b1024;border:1px solid rgba(255,255,255,0.14);border-radius:5px;color:#fff;padding:3px 6px;font-size:11px;" />
                          <span style="color:#94a3b8;">Part 2 Cat:</span>
                          <input type="text" list="lm-stmt-cat-datalist" class="lm-split-cat2" data-idx="${idx}" value="Other" placeholder="Part 2 Category" style="width:105px;background:#0b1024;border:1px solid rgba(255,255,255,0.14);border-radius:5px;color:#fff;padding:3px 6px;font-size:11px;" />
                          <button type="button" class="lm-split-apply" data-idx="${idx}" style="padding:4px 10px;border-radius:6px;border:none;background:#a855f7;color:#fff;font-weight:700;cursor:pointer;">Apply Split</button>
                        </div>
                      </div>
                    </td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>

          <div style="padding:8px 14px;border-top:1px solid var(--border,rgba(255,255,255,0.1));display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;flex-shrink:0;background:rgba(0,0,0,0.22);">
            <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
              <button id="lm-stmt-cancel" style="padding:7px 12px;background:transparent;border:1px solid var(--border,rgba(255,255,255,0.12));border-radius:8px;color:var(--text-2,#94a3b8);font-size:12px;cursor:pointer;">Cancel</button>
              <div id="lm-stmt-selected-summary" style="font-size:11.5px;color:var(--teal,#00f0ff);font-weight:700;">—</div>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button id="lm-stmt-reconcile-btn" style="padding:8px 12px;background:rgba(0,240,255,0.1);border:1px solid rgba(0,240,255,0.35);border-radius:8px;color:var(--teal,#00f0ff);font-size:12px;font-weight:600;cursor:pointer;">⚖️ Reconcile</button>
              <button id="lm-stmt-next-approve" style="padding:8px 18px;background:linear-gradient(135deg,#06b6d4,#3b82f6);border:none;border-radius:8px;color:#fff;font-size:12.5px;font-weight:700;cursor:pointer;box-shadow:0 4px 14px rgba(6,182,212,0.3);">
                Next: Approve →
              </button>
            </div>
          </div>
        </div>

        <!-- ==================== STAGE 2: PRE-POPULATION PREVIEW & FINAL APPROVAL ==================== -->
        <div id="lm-stmt-stage-2" style="display:none;flex:1;flex-direction:column;min-height:0;overflow:hidden;">
          <div id="lm-approval-kpis" style="padding:12px 18px;background:rgba(0,0,0,0.25);display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:10px;border-bottom:1px solid var(--border,rgba(255,255,255,0.08));"></div>
          <div style="padding:8px 18px;background:rgba(16,185,129,0.08);border-bottom:1px solid rgba(16,185,129,0.2);font-size:12px;color:#34d399;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <span>👁️ <strong>Exact Preview of Populated Data:</strong> Review every transaction row below (you can still uncheck/recheck any item) before approving.</span>
            <label id="lm-sync-balance-wrap" style="display:none;align-items:center;gap:6px;color:#00f0ff;font-size:11.5px;font-weight:600;cursor:pointer;">
              <input type="checkbox" id="lm-stmt-sync-balance" checked />
              <span id="lm-stmt-sync-balance-label">Sync Closing Balance</span>
            </label>
            <label id="lm-auto-settle-wrap" style="display:none;align-items:center;gap:6px;color:#fbbf24;font-size:11.5px;font-weight:600;cursor:pointer;">
              <input type="checkbox" id="lm-stmt-auto-settle" checked />
              <span id="lm-stmt-auto-settle-label">Mark matched dues paid</span>
            </label>
          </div>
          <div id="lm-approval-table-wrap" style="flex:1;overflow-y:auto;padding:10px 18px;-webkit-overflow-scrolling:touch;"></div>
          <div style="padding:12px 18px;border-top:1px solid var(--border,rgba(255,255,255,0.1));display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
            <button type="button" id="lm-stmt-back-edit" style="padding:9px 18px;background:transparent;border:1px solid var(--border,rgba(255,255,255,0.18));border-radius:8px;color:var(--text,#f1f5f9);font-weight:600;cursor:pointer;">← Back &amp; Edit Fields</button>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" id="lm-stmt-commit" style="padding:10px 24px;background:linear-gradient(135deg,#10b981,#059669);border:none;border-radius:8px;color:#fff;font-weight:700;cursor:pointer;box-shadow:0 4px 16px rgba(16,185,129,0.35);">
                ✅ Approve &amp; Populate Ledger
              </button>
            </div>
          </div>
        </div>

      </div>
    `;

    document.body.appendChild(modal);

    var activeFilter = 'all';
    var lastClickedIdx = -1;

    function getCurrentDefaults() {
      var accSelect = document.getElementById('lm-stmt-target-account');
      var targetAccount = (accSelect && accSelect.value) ? accSelect.value : 'Bank Account';
      var selectedOpt = accSelect && accSelect.options ? accSelect.options[accSelect.selectedIndex] : null;
      var targetCardId = (selectedOpt && selectedOpt.dataset && selectedOpt.dataset.cardId) ? selectedOpt.dataset.cardId : '';
      return {
        targetAccount: targetAccount,
        targetCardId: targetCardId,
        defaultMode: document.getElementById('lm-stmt-default-mode')?.value || 'auto',
        defaultTags: document.getElementById('lm-stmt-default-tags')?.value || 'Statement Import',
        defaultRecurrence: document.getElementById('lm-stmt-default-recurrence')?.value || 'none',
        markReconciled: !!document.getElementById('lm-stmt-mark-reconciled')?.checked,
        isCreditCard: !!parsedResult.isCreditCard || !!targetCardId
      };
    }

    function updateSelectedSummary() {
      var chosen = txs.filter(t => t.selected);
      var outSum = chosen.filter(t => t.type === 'out').reduce((s, t) => s + Number(t.amount || 0), 0);
      var inSum = chosen.filter(t => t.type === 'in').reduce((s, t) => s + Number(t.amount || 0), 0);
      var trSum = chosen.filter(t => t.type === 'transfer').reduce((s, t) => s + Number(t.amount || 0), 0);
      var sumEl = document.getElementById('lm-stmt-selected-summary');
      if (sumEl) {
        sumEl.textContent = `Selected: ${chosen.length}/${txs.length} · Out: ₹${outSum.toLocaleString('en-IN')} · In: ₹${inSum.toLocaleString('en-IN')}` + (trSum > 0 ? ` · Trf: ₹${trSum.toLocaleString('en-IN')}` : '');
      }
      var nextBtn = document.getElementById('lm-stmt-next-approve');
      if (nextBtn) nextBtn.textContent = `Next: Review & Approve (${chosen.length}) →`;
      var commitBtn = document.getElementById('lm-stmt-commit');
      if (commitBtn) commitBtn.textContent = `✅ Approve & Populate Ledger (${chosen.length})`;
    }

    function applyVisibilityFilters() {
      var query = String(document.getElementById('lm-stmt-search-input')?.value || '').trim().toLowerCase();
      modal.querySelectorAll('.lm-stmt-row').forEach(row => {
        var idx = parseInt(row.dataset.idx, 10);
        var t = txs[idx];
        var isD = row.dataset.dup === '1';
        var isR = row.dataset.review === '1';
        var rType = t.type || row.dataset.type || 'out';
        var tabMatch = activeFilter === 'all'
          || (activeFilter === 'new' && !isD)
          || (activeFilter === 'duplicates' && isD)
          || (activeFilter === 'review' && isR)
          || (activeFilter === 'out' && rType === 'out')
          || (activeFilter === 'in' && rType === 'in')
          || (activeFilter === 'transfer' && rType === 'transfer');
        var qMatch = !query || (
          String(t.name || '').toLowerCase().includes(query) ||
          String(t.rawDescription || '').toLowerCase().includes(query) ||
          String(t.category || '').toLowerCase().includes(query) ||
          String(t.refNo || '').toLowerCase().includes(query) ||
          String(t.date || '').includes(query) ||
          String(t.amount || '').includes(query)
        );
        var show = tabMatch && qMatch;
        row.style.display = show ? '' : 'none';
        var detRow = document.getElementById('lm-stmt-detail-' + idx);
        if (detRow && !show) detRow.style.display = 'none';
      });
    }

    function setRowSelection(idx, val) {
      if (!txs[idx]) return;
      txs[idx].selected = !!val;
      txs[idx]._userForceSelected = !!(val && txs[idx].isDuplicate);
      var cb = modal.querySelector(`.lm-stmt-row-cb[data-idx="${idx}"]`);
      if (cb) cb.checked = !!val;
    }

    function renderApprovalScreen() {
      var defaults = getCurrentDefaults();
      var prepared = buildPreparedTransactions(txs, defaults);
      var chosen = prepared.filter(t => t.selected);

      var outSum = chosen.filter(t => t.type === 'out').reduce((s, t) => s + Number(t.amount || 0), 0);
      var inSum = chosen.filter(t => t.type === 'in').reduce((s, t) => s + Number(t.amount || 0), 0);
      var trSum = chosen.filter(t => t.type === 'transfer').reduce((s, t) => s + Number(t.amount || 0), 0);

      // #8 Configure Credit Card due / Closing Balance sync toggle
      var syncWrap = document.getElementById('lm-sync-balance-wrap');
      var syncLabel = document.getElementById('lm-stmt-sync-balance-label');
      var detectedDue = parsedResult.statementTotalDue != null ? Number(parsedResult.statementTotalDue) : null;
      var detectedClose = (balAudit && balAudit.closingBalance != null) ? Number(balAudit.closingBalance) : null;
      if (syncWrap && syncLabel) {
        if (defaults.targetCardId) {
          var cardAmt = detectedDue != null ? detectedDue : Math.max(0, outSum - inSum);
          syncWrap.style.display = 'flex';
          syncLabel.textContent = 'Sync Card Due: ₹' + cardAmt.toLocaleString('en-IN', { minimumFractionDigits: 2 });
        } else if (detectedClose != null) {
          syncWrap.style.display = 'flex';
          syncLabel.textContent = 'Update Account Closing Balance: ₹' + detectedClose.toLocaleString('en-IN', { minimumFractionDigits: 2 });
        } else {
          syncWrap.style.display = 'none';
        }
      }
      var settleWrap = document.getElementById('lm-auto-settle-wrap');
      var settleLbl = document.getElementById('lm-stmt-auto-settle-label');
      if (settleWrap && settleLbl) {
        var matchedDues = findScheduledDueMatches(chosen);
        if (matchedDues.length > 0) {
          settleWrap.style.display = 'inline-flex';
          settleLbl.textContent = `Auto-settle ${matchedDues.length} matched Reminder/Subscription due(s)`;
        } else {
          settleWrap.style.display = 'none';
        }
      }

      var kpiEl = document.getElementById('lm-approval-kpis');
      kpiEl.innerHTML = `
        <div style="background:var(--bg3,#111736);padding:10px 12px;border-radius:10px;border:1px solid rgba(255,255,255,0.06);">
          <div style="font-size:10px;color:#94a3b8;text-transform:uppercase;">Ready to Populate</div>
          <div style="font-size:16px;font-weight:800;color:#00f0ff;margin-top:2px;">${chosen.length} Entries</div>
          <div style="font-size:10px;color:#64748b;">Target: ${_esc(defaults.targetAccount)}</div>
        </div>
        <div style="background:var(--bg3,#111736);padding:10px 12px;border-radius:10px;border:1px solid rgba(255,255,255,0.06);">
          <div style="font-size:10px;color:#94a3b8;text-transform:uppercase;">Total Expenses</div>
          <div style="font-size:16px;font-weight:800;color:#f43f5e;margin-top:2px;">−₹${outSum.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
          <div style="font-size:10px;color:#64748b;">${chosen.filter(t => t.type === 'out').length} debits</div>
        </div>
        <div style="background:var(--bg3,#111736);padding:10px 12px;border-radius:10px;border:1px solid rgba(255,255,255,0.06);">
          <div style="font-size:10px;color:#94a3b8;text-transform:uppercase;">Total Income</div>
          <div style="font-size:16px;font-weight:800;color:#10b981;margin-top:2px;">+₹${inSum.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
          <div style="font-size:10px;color:#64748b;">${chosen.filter(t => t.type === 'in').length} credits</div>
        </div>
        <div style="background:var(--bg3,#111736);padding:10px 12px;border-radius:10px;border:1px solid rgba(255,255,255,0.06);">
          <div style="font-size:10px;color:#94a3b8;text-transform:uppercase;">Transfers &amp; Status</div>
          <div style="font-size:16px;font-weight:800;color:#38bdf8;margin-top:2px;">⇄ ₹${trSum.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
          <div style="font-size:10px;color:#10b981;">${defaults.markReconciled ? '✓ Reconciled Stamp' : 'Pending Reconciliation'}</div>
        </div>
      `;

      var wrap = document.getElementById('lm-approval-table-wrap');
      if (!chosen.length) {
        wrap.innerHTML = `<div style="text-align:center;padding:36px;color:#94a3b8;">No transactions selected to populate. Click <strong>← Back &amp; Edit Fields</strong> to select entries.</div>`;
      } else {
        wrap.innerHTML = `
          <table style="width:100%;border-collapse:collapse;font-size:12px;color:#f1f5f9;">
            <thead>
              <tr style="border-bottom:1px solid rgba(255,255,255,0.1);text-align:left;color:#64748b;">
                <th style="padding:7px 4px;width:28px;">Keep</th>
                <th style="padding:7px 6px;">Date</th>
                <th style="padding:7px 6px;">Note &amp; Metadata</th>
                <th style="padding:7px 6px;">Account &amp; Mode</th>
                <th style="padding:7px 6px;">Category</th>
                <th style="padding:7px 6px;text-align:right;">Amount</th>
              </tr>
            </thead>
            <tbody>
              ${prepared.map((t, idx) => {
                if (!t.selected) return '';
                return `
                  <tr style="border-bottom:1px solid rgba(255,255,255,0.05);">
                    <td style="padding:7px 4px;">
                      <input type="checkbox" class="lm-appr-cb" data-idx="${idx}" checked style="cursor:pointer;" />
                    </td>
                    <td style="padding:7px 6px;white-space:nowrap;font-family:var(--font-m,monospace);">${_esc(t.date)}</td>
                    <td style="padding:7px 6px;">
                      <div style="font-weight:600;color:#f8fafc;">${_esc(t.resolvedNote)}</div>
                      <div style="font-size:10px;color:#94a3b8;display:flex;gap:8px;flex-wrap:wrap;margin-top:2px;">
                        ${t.resolvedTags ? `<span>🏷️ ${_esc(t.resolvedTags)}</span>` : ''}
                        ${t.refNo ? `<span>🔗 ${_esc(t.refNo)}</span>` : ''}
                        ${t.resolvedRecurrence && t.resolvedRecurrence !== 'none' ? `<span>🔁 ${_esc(t.resolvedRecurrence)}</span>` : ''}
                      </div>
                    </td>
                    <td style="padding:7px 6px;font-size:11px;">
                      <div>${_esc(t.resolvedAccount)}</div>
                      <div style="color:#94a3b8;font-size:10px;">${_esc(t.resolvedMode)}${t.resolvedReconciled ? ' · ✓ Reconciled' : ''}</div>
                    </td>
                    <td style="padding:7px 6px;"><span style="background:rgba(255,255,255,0.06);padding:2px 8px;border-radius:6px;font-size:11px;">${_esc(t.category)}</span></td>
                    <td style="padding:7px 6px;text-align:right;font-weight:700;white-space:nowrap;font-family:var(--font-m,monospace);color:${t.type === 'in' ? '#10b981' : t.type === 'transfer' ? '#38bdf8' : '#f43f5e'};">
                      ${t.type === 'in' ? '+' : t.type === 'transfer' ? '⇄ ' : '−'}₹${Number(t.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </td>
                  </tr>`;
              }).join('')}
            </tbody>
          </table>
        `;
        wrap.querySelectorAll('.lm-appr-cb').forEach(cb => {
          cb.onchange = function () {
            var rIdx = parseInt(this.dataset.idx, 10);
            setRowSelection(rIdx, this.checked);
            updateSelectedSummary();
            renderApprovalScreen();
          };
        });
      }
      updateSelectedSummary();
    }

    function switchStage(stageNum) {
      var s1 = document.getElementById('lm-stmt-stage-1');
      var s2 = document.getElementById('lm-stmt-stage-2');
      var p1 = document.getElementById('lm-step-pill-1');
      var p2 = document.getElementById('lm-step-pill-2');
      if (stageNum === 2) {
        renderApprovalScreen();
        s1.style.display = 'none';
        s2.style.display = 'flex';
        p1.style.background = 'rgba(16,185,129,0.15)';
        p1.style.color = '#10b981';
        p2.style.background = 'rgba(0,240,255,0.16)';
        p2.style.color = '#00f0ff';
      } else {
        s2.style.display = 'none';
        s1.style.display = 'flex';
        p1.style.background = 'rgba(0,240,255,0.16)';
        p1.style.color = '#00f0ff';
        p2.style.background = 'transparent';
        p2.style.color = '#94a3b8';
      }
    }

    updateSelectedSummary();

    document.getElementById('lm-stmt-close').onclick = () => modal.remove();
    document.getElementById('lm-stmt-cancel').onclick = () => modal.remove();
    document.getElementById('lm-stmt-history-btn').onclick = () => showImportHistoryModal();
    document.getElementById('lm-stmt-next-approve').onclick = () => {
      if (!txs.some(t => t.selected)) {
        if (typeof showToast === 'function') showToast('Select at least one transaction to review & approve.', 'warning');
        return;
      }
      switchStage(2);
    };
    document.getElementById('lm-stmt-back-edit').onclick = () => switchStage(1);

    // Filter tabs & search
    modal.querySelectorAll('.lm-stmt-filter-btn').forEach(btn => {
      btn.onclick = function () {
        modal.querySelectorAll('.lm-stmt-filter-btn').forEach(b => {
          b.style.background = 'transparent';
          b.style.color = 'var(--text-2,#94a3b8)';
          b.style.borderColor = 'var(--border,rgba(255,255,255,0.1))';
        });
        this.style.background = 'rgba(0,240,255,0.15)';
        this.style.color = '#00f0ff';
        this.style.borderColor = 'rgba(0,240,255,0.4)';
        activeFilter = this.dataset.filter;
        applyVisibilityFilters();
      };
    });
    document.getElementById('lm-stmt-search-input').oninput = applyVisibilityFilters;

    // Collapsible Defaults & Bulk Toolbars + Master Visible Checkbox
    var defBtn = document.getElementById('lm-toggle-defaults-btn');
    var defDrawer = document.getElementById('lm-defaults-drawer');
    if (defBtn && defDrawer) {
      defBtn.onclick = function () {
        var open = defDrawer.style.display === 'none' || !defDrawer.style.display;
        defDrawer.style.display = open ? 'grid' : 'none';
      };
    }
    var bulkBtn = document.getElementById('lm-toggle-bulk-btn');
    var bulkDrawer = document.getElementById('lm-bulk-drawer');
    if (bulkBtn && bulkDrawer) {
      bulkBtn.onclick = function () {
        var open = bulkDrawer.style.display === 'none' || !bulkDrawer.style.display;
        bulkDrawer.style.display = open ? 'flex' : 'none';
      };
    }
    var masterVisCb = document.getElementById('lm-master-vis-cb');
    if (masterVisCb) {
      masterVisCb.onchange = function () {
        var check = !!this.checked;
        modal.querySelectorAll('.lm-stmt-row').forEach(row => {
          if (row.style.display !== 'none') setRowSelection(parseInt(row.dataset.idx, 10), check);
        });
        updateSelectedSummary();
      };
    }

    // Multi-Select / Unselect toolbar handlers
    document.getElementById('lm-sel-new').onclick = function () {
      txs.forEach(function (t, idx) { setRowSelection(idx, !t.isDuplicate); });
      updateSelectedSummary();
    };
    document.getElementById('lm-sel-visible').onclick = function () {
      modal.querySelectorAll('.lm-stmt-row').forEach(row => {
        if (row.style.display !== 'none') setRowSelection(parseInt(row.dataset.idx, 10), true);
      });
      updateSelectedSummary();
    };
    document.getElementById('lm-unsel-visible').onclick = function () {
      modal.querySelectorAll('.lm-stmt-row').forEach(row => {
        if (row.style.display !== 'none') setRowSelection(parseInt(row.dataset.idx, 10), false);
      });
      updateSelectedSummary();
    };
    document.getElementById('lm-unsel-all').onclick = function () {
      txs.forEach(function (_, idx) { setRowSelection(idx, false); });
      updateSelectedSummary();
    };
    document.getElementById('lm-sel-invert').onclick = function () {
      modal.querySelectorAll('.lm-stmt-row').forEach(row => {
        if (row.style.display !== 'none') {
          var idx = parseInt(row.dataset.idx, 10);
          setRowSelection(idx, !txs[idx].selected);
        }
      });
      updateSelectedSummary();
    };

    // Bulk Apply to checked rows
    document.getElementById('lm-bulk-apply-btn').onclick = function () {
      var bCat = document.getElementById('lm-bulk-cat').value.trim();
      var bType = document.getElementById('lm-bulk-type').value;
      var bMode = document.getElementById('lm-bulk-mode').value;
      var bTags = document.getElementById('lm-bulk-tags').value.trim();
      var touched = 0;
      txs.forEach(function (t, idx) {
        if (!t.selected) return;
        touched++;
        if (bCat) {
          t.category = bCat;
          t._categoryEdited = true;
          var ci = modal.querySelector(`.lm-stmt-cat-input[data-idx="${idx}"]`);
          if (ci) ci.value = bCat;
        }
        if (bType) {
          t.type = bType;
          var ts = modal.querySelector(`.lm-stmt-type-select[data-idx="${idx}"]`);
          if (ts) ts.value = bType;
        }
        if (bMode) {
          t.paymentMode = bMode;
          var dm = modal.querySelector(`.lm-det-mode[data-idx="${idx}"]`);
          if (dm) dm.value = bMode;
        }
        if (bTags) {
          t.tags = bTags;
          var dt = modal.querySelector(`.lm-det-tags[data-idx="${idx}"]`);
          if (dt) dt.value = bTags;
        }
      });
      updateSelectedSummary();
      if (typeof showToast === 'function') showToast(`Updated ${touched} selected row(s).`, 'success');
    };

    // Flip Debit <-> Credit on checked rows in 1 click
    var flipDrCrBtn = document.getElementById('lm-bulk-flip-drcr-btn');
    if (flipDrCrBtn) {
      flipDrCrBtn.onclick = function () {
        var flipped = 0;
        txs.forEach(function (t, idx) {
          if (!t.selected) return;
          if (t.type === 'out') t.type = 'in';
          else if (t.type === 'in') t.type = 'out';
          else return;
          flipped++;
          var ts = modal.querySelector(`.lm-stmt-type-select[data-idx="${idx}"]`);
          if (ts) ts.value = t.type;
          var amtEl = modal.querySelector(`.lm-stmt-amt-input[data-idx="${idx}"]`);
          if (amtEl) amtEl.style.color = t.type === 'in' ? '#10b981' : '#f43f5e';
        });
        updateSelectedSummary();
        if (typeof showToast === 'function') showToast(`Flipped Debit/Credit on ${flipped} row(s).`, 'info');
      };
    }

    // Re-evaluate hash & duplicate matches dynamically when user changes Target Account
    document.getElementById('lm-stmt-target-account').onchange = function () {
      var updated = markDuplicates(txs, { account: this.value });
      for (var i = 0; i < updated.length; i++) txs[i] = updated[i];
      showImportModal(Object.assign({}, parsedResult, {
        _overrideTargetAccount: this.value,
        _overrideDefaultMode: document.getElementById('lm-stmt-default-mode')?.value || 'auto',
        transactions: txs,
        duplicates: txs.filter(t => t.isDuplicate).length
      }));
    };

    // Row Checkbox with Shift-Click Range Select support
    modal.querySelectorAll('.lm-stmt-row-cb').forEach(cb => {
      cb.onclick = function (ev) {
        var idx = parseInt(this.dataset.idx, 10);
        if (ev && ev.shiftKey && lastClickedIdx >= 0 && lastClickedIdx !== idx) {
          var start = Math.min(lastClickedIdx, idx);
          var end = Math.max(lastClickedIdx, idx);
          var targetState = this.checked;
          for (var r = start; r <= end; r++) {
            var rowEl = modal.querySelector(`.lm-stmt-row[data-idx="${r}"]`);
            if (rowEl && rowEl.style.display !== 'none') {
              setRowSelection(r, targetState);
            }
          }
        } else {
          setRowSelection(idx, this.checked);
        }
        lastClickedIdx = idx;
        updateSelectedSummary();
      };
    });

    // Inline row field editors
    modal.querySelectorAll('.lm-stmt-date-input').forEach(inp => {
      inp.onchange = function () {
        var idx = parseInt(this.dataset.idx, 10);
        if (this.value) txs[idx].date = this.value;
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
        var newCat = this.value.trim() || 'Other';
        txs[idx].category = newCat;
        txs[idx]._categoryEdited = true;
        var merchantSig = _normalizeNarration(txs[idx].name);
        if (merchantSig.length >= 4) {
          modal.querySelectorAll('.lm-stmt-cat-input').forEach(otherInp => {
            var oIdx = parseInt(otherInp.dataset.idx, 10);
            if (oIdx !== idx && !txs[oIdx]._categoryEdited && _normalizeNarration(txs[oIdx].name) === merchantSig) {
              txs[oIdx].category = newCat;
              otherInp.value = newCat;
            }
          });
        }
      };
    });
    modal.querySelectorAll('.lm-stmt-amt-input').forEach(inp => {
      inp.onchange = function () {
        var idx = parseInt(this.dataset.idx, 10);
        var val = parseFloat(this.value);
        if (Number.isFinite(val) && val > 0) {
          txs[idx].amount = Number(val.toFixed(2));
          updateSelectedSummary();
        }
      };
    });
    modal.querySelectorAll('.lm-stmt-type-select').forEach(sel => {
      sel.onchange = function () {
        var idx = parseInt(this.dataset.idx, 10);
        txs[idx].type = this.value;
        var amtEl = modal.querySelector(`.lm-stmt-amt-input[data-idx="${idx}"]`);
        if (amtEl) amtEl.style.color = this.value === 'in' ? '#10b981' : this.value === 'transfer' ? '#38bdf8' : '#f43f5e';
        updateSelectedSummary();
      };
    });

    // Expandable Per-Row Details Panel
    modal.querySelectorAll('.lm-stmt-details-toggle').forEach(btn => {
      btn.onclick = function () {
        var idx = this.dataset.idx;
        var detRow = document.getElementById('lm-stmt-detail-' + idx);
        if (!detRow) return;
        var open = detRow.style.display === 'none' || !detRow.style.display;
        detRow.style.display = open ? 'table-row' : 'none';
        this.style.borderColor = open ? '#00f0ff' : 'var(--border,rgba(255,255,255,0.12))';
        this.style.color = open ? '#00f0ff' : '#cbd5e1';
      };
    });
    modal.querySelectorAll('.lm-det-account').forEach(el => {
      el.onchange = function () {
        var idx = parseInt(this.dataset.idx, 10);
        txs[idx].accountOverride = this.value;
        var matchCard = cards.find(c => (((c.bank_name ? c.bank_name + ' ' : '') + (c.card_name || c.name || 'Credit Card')).trim()) === this.value);
        txs[idx].cardIdOverride = matchCard ? matchCard.id : '';
      };
    });
    modal.querySelectorAll('.lm-det-mode').forEach(el => {
      el.onchange = function () { txs[parseInt(this.dataset.idx, 10)].paymentMode = this.value; };
    });
    modal.querySelectorAll('.lm-det-ref').forEach(el => {
      el.onchange = function () { txs[parseInt(this.dataset.idx, 10)].refNo = this.value.trim(); };
    });
    modal.querySelectorAll('.lm-det-tags').forEach(el => {
      el.onchange = function () { txs[parseInt(this.dataset.idx, 10)].tags = this.value.trim(); };
    });
    modal.querySelectorAll('.lm-det-recur').forEach(el => {
      el.onchange = function () { txs[parseInt(this.dataset.idx, 10)].recurrence = this.value; };
    });
    modal.querySelectorAll('.lm-det-extranote').forEach(el => {
      el.onchange = function () { txs[parseInt(this.dataset.idx, 10)].extraNote = this.value.trim(); };
    });

    // #9 Inline Split Transaction handler inside Settings/Edit drawer
    modal.querySelectorAll('.lm-split-toggle').forEach(btn => {
      btn.onclick = function () {
        var box = document.getElementById('lm-split-box-' + this.dataset.idx);
        if (box) box.style.display = box.style.display === 'none' ? 'flex' : 'none';
      };
    });
    modal.querySelectorAll('.lm-split-apply').forEach(btn => {
      btn.onclick = function () {
        var idx = parseInt(this.dataset.idx, 10);
        var rowTx = txs[idx];
        if (!rowTx) return;
        var a1 = parseFloat(modal.querySelector(`.lm-split-amt1[data-idx="${idx}"]`)?.value || 0);
        var c1 = modal.querySelector(`.lm-split-cat1[data-idx="${idx}"]`)?.value?.trim() || rowTx.category;
        var c2 = modal.querySelector(`.lm-split-cat2[data-idx="${idx}"]`)?.value?.trim() || 'Other';
        if (!(a1 > 0 && a1 < Number(rowTx.amount))) {
          if (typeof showToast === 'function') showToast('Part 1 amount must be greater than 0 and less than total amount.', 'warning');
          return;
        }
        var a2 = Number((Number(rowTx.amount) - a1).toFixed(2));
        var nextTxs = splitStatementRow(txs, idx, [
          { amount: a1, category: c1, name: rowTx.name },
          { amount: a2, category: c2, name: rowTx.name }
        ]);
        var defaults = getCurrentDefaults();
        showImportModal(Object.assign({}, parsedResult, {
          _overrideTargetAccount: defaults.targetAccount,
          _overrideDefaultMode: defaults.defaultMode,
          transactions: nextTxs,
          duplicates: nextTxs.filter(t => t.isDuplicate).length
        }));
        if (typeof showToast === 'function') showToast('✂️ Transaction split cleanly into 2 entries.', 'info');
      };
    });

    document.getElementById('lm-stmt-reconcile-btn').onclick = function () {
      modal.remove();
      showReconciliationModal(parsedResult);
    };

    // Final Explicit Approval Commit on Stage 2
    document.getElementById('lm-stmt-commit').onclick = async function () {
      var chosen = txs.filter(t => t.selected);
      if (!chosen.length) {
        if (typeof showToast === 'function') showToast('No transactions selected to populate.', 'warning');
        return;
      }

      var defaults = getCurrentDefaults();
      var btn = this;
      btn.disabled = true;
      btn.textContent = 'Populating Ledger…';

      try {
        var syncCb = document.getElementById('lm-stmt-sync-balance');
        var settleCb = document.getElementById('lm-stmt-auto-settle');
        var result = await commitParsedTransactions(txs, Object.assign({}, defaults, {
          bank: parsedResult.bank || 'GENERIC',
          fileName: parsedResult.fileName || parsedResult.bank || 'Statement',
          fileHash: parsedResult.fileHash || '',
          syncBalance: !!(syncCb && syncCb.checked),
          autoSettleDues: !(settleCb && !settleCb.checked),
          statementTotalDue: parsedResult.statementTotalDue != null ? parsedResult.statementTotalDue : null,
          closingBalance: (balAudit && balAudit.closingBalance != null) ? balAudit.closingBalance : null,
          onProgress: function (done, total) {
            if (done % 15 === 0 || done === total) {
              btn.textContent = `Populating ${done}/${total}…`;
            }
          }
        }));

        if (typeof showToast === 'function') {
          var settledTxt = result.settledDuesCount > 0 ? ` · ${result.settledDuesCount} due(s) marked paid` : '';
          showToast(`✅ Approved & populated ${result.count} transactions into ${defaults.targetAccount}${settledTxt}!`, 'success');
        }
        modal.remove();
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

  // Helper: Parse a single File asynchronously handling session PDF passwords, scanned PDF notice & custom column mapping
  function _readFileAsArrayBuffer(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function (evt) { resolve(evt.target.result); };
      reader.onerror = function () { reject(new Error('Failed to read ' + file.name)); };
      reader.readAsArrayBuffer(file);
    });
  }

  function _promptPasswordAsync(fileName, cachedHint, bank) {
    return new Promise(function (resolve) {
      showPasswordModal(function (pwd) { resolve(pwd); }, { fileName: fileName, cachedHint: cachedHint, bank: bank });
    });
  }

  function _promptColumnMapperAsync(rawRows, meta) {
    return new Promise(function (resolve) {
      showColumnMapperModal(rawRows, meta, function (res) { resolve(res); });
    });
  }

  async function processSingleStatementFile(file) {
    // Keep an untouched master byte copy so password retries never touch a detached buffer
    var masterBytes = new Uint8Array(await _readFileAsArrayBuffer(file));
    var res = await parseFileBuffer(masterBytes.slice().buffer, file.name);

    // #2 Try session-cached PDF passwords before interrupting user
    if (res && res.requiresPassword) {
      var bankHint = res.bank || 'GENERIC';
      var candidates = [];
      if (_sessionPdfPasswords[bankHint]) candidates.push(_sessionPdfPasswords[bankHint]);
      if (Array.isArray(_sessionPdfPasswords.__recent)) {
        _sessionPdfPasswords.__recent.forEach(function (p) { if (candidates.indexOf(p) === -1) candidates.push(p); });
      }
      for (var c = 0; c < candidates.length; c++) {
        var attempt = await parseFileBuffer(masterBytes.slice().buffer, file.name, candidates[c]);
        if (attempt && !attempt.requiresPassword) {
          res = attempt;
          break;
        }
      }
      var maxPwdTries = 3;
      var tries = 0;
      while (res && res.requiresPassword && tries < maxPwdTries) {
        tries++;
        var pwd = await _promptPasswordAsync(file.name, tries === 1 ? (candidates[0] || '') : '', bankHint);
        if (!pwd) return null;
        res = await parseFileBuffer(masterBytes.slice().buffer, file.name, pwd);
        if (res && res.requiresPassword) {
          if (typeof showToast === 'function') showToast('Incorrect password for ' + file.name + (tries < maxPwdTries ? ' — please try again' : ''), 'error');
        }
      }
      if (res && res.requiresPassword) return null;
    }

    // #5 Unrecognized CSV/XLSX table layout -> Interactive Column Mapper
    if (res && res.needsColumnMapping && res.rawRows) {
      res = await _promptColumnMapperAsync(res.rawRows, res.meta);
      if (!res) return null;
    }

    // #6 Scanned / Image-Only PDF alert
    if (res && res.isScannedPdf) {
      if (typeof showToast === 'function') showToast(res.error || 'Scanned PDF detected without text layer.', 'warning');
      return null;
    }

    if (res && res.error) {
      if (typeof showToast === 'function') showToast(file.name + ': ' + res.error, 'error');
      return null;
    }

    if (!res || !Array.isArray(res.transactions) || !res.transactions.length) {
      if (typeof showToast === 'function') showToast('No transactions found in ' + file.name, 'warning');
      return null;
    }

    res.transactions.forEach(function (t) {
      t.sourceFile = res.fileName || file.name;
      t.sourceAccount = res.bank || '';
    });
    return res;
  }

  async function processStatementFilesQueue(fileList, onProgress) {
    var files = Array.from(fileList || []).filter(Boolean);
    if (!files.length) return null;
    var results = [];
    for (var i = 0; i < files.length; i++) {
      if (typeof onProgress === 'function') onProgress(i + 1, files.length, files[i].name);
      var parsed = await processSingleStatementFile(files[i]);
      if (parsed) results.push(parsed);
    }
    if (!results.length) return null;

    var combinedTxs = [];
    results.forEach(function (r) { combinedTxs = combinedTxs.concat(r.transactions || []); });

    // #7 Pair CC bill payments & self-transfers across combined batch / existing ledger
    combinedTxs = pairCrossAccountTransfers(combinedTxs);
    combinedTxs = markDuplicates(combinedTxs, { account: results.length === 1 ? results[0].bank : '' });
    // Restore paired transfer duplicate markings after hash recompute
    combinedTxs = pairCrossAccountTransfers(combinedTxs);

    var first = results[0];
    return {
      bank: results.every(r => r.bank === first.bank) ? first.bank : 'MULTI',
      isCreditCard: results.every(r => r.isCreditCard),
      fileName: results.length === 1 ? first.fileName : (results.length + ' Statements (' + results.map(r => r.fileName).join(', ') + ')'),
      sourceFiles: results.map(r => r.fileName),
      fileHash: results.length === 1 ? first.fileHash : '',
      statementTotalDue: results.length === 1 ? first.statementTotalDue : null,
      balanceAudit: results.length === 1 ? first.balanceAudit : null,
      parsedTransactions: combinedTxs.length,
      duplicates: combinedTxs.filter(t => t.isDuplicate).length,
      transactions: combinedTxs
    };
  }

  // #1 Enterprise Multi-File Statement Upload & Queue Center (Native Page / Overlay)
  function openStatementFilePicker(opts) {
    if (typeof document === 'undefined') return;
    opts = opts && typeof opts === 'object' ? opts : {};
    var existing = document.getElementById('lm-stmt-upload-modal');
    if (existing) existing.remove();

    var pageHost = document.getElementById('statementImportPageContent');
    var isPageMode = !!(pageHost && typeof window.LM_mountToolPage === 'function');

    var cardMarkup = `
      <div class="${isPageMode ? 'lm-tool-card' : ''}" style="${isPageMode ? 'margin-bottom:14px;' : 'background:var(--lm-m3-surface);border:1px solid var(--lm-m3-divider);border-radius:18px;max-width:560px;width:100%;padding:24px;'}">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
          <div>
            <h3 class="lm-tool-title" style="margin:0;font-size:17px;">📥 ${opts.cardLabel ? _esc(opts.cardLabel) + ' Statement Importer' : 'Smart Bank &amp; Card Statement Importer'}</h3>
            <div class="lm-tool-sub" style="margin-top:2px;">Upload one or multiple PDF, Word, Excel, or CSV statements at once</div>
          </div>
          ${isPageMode ? '' : '<button id="lm-up-close" style="background:none;border:none;color:var(--text-3);font-size:22px;cursor:pointer;">×</button>'}
        </div>

        <div id="lm-up-dropzone" style="border:2px dashed rgba(15,92,232,0.35);background:var(--lm-cobalt-soft,rgba(15,92,232,0.05));border-radius:14px;padding:28px 18px;text-align:center;cursor:pointer;transition:all 0.2s ease;">
          <div style="font-size:32px;margin-bottom:8px;">📂</div>
          <div style="font-size:14px;font-weight:700;color:var(--text);">Drag &amp; drop statements here, or tap to browse</div>
          <div style="font-size:12px;color:var(--text-3);margin-top:6px;">
            Supports multi-file queue: <strong>.pdf</strong> (password-protected OK), <strong>.xlsx, .xls, .csv, .docx, .tsv</strong>
          </div>
          <button type="button" id="lm-up-browse-btn" class="lm-tool-btn-primary" style="margin-top:14px;">Browse Files</button>
          <input type="file" id="lm-up-file-input" multiple accept=".pdf,.docx,.xlsx,.xls,.csv,.txt,.tsv" style="display:none;" />
        </div>

        <div id="lm-up-status" style="display:none;margin-top:14px;padding:10px 14px;background:rgba(15,92,232,0.08);border:1px solid rgba(15,92,232,0.25);border-radius:10px;font-size:12px;color:var(--lm-cobalt,#0f5ce8);"></div>

        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:16px;font-size:12px;color:var(--text-3);flex-wrap:wrap;gap:8px;">
          <span>🔒 5-tier duplicate guard · Transfers paired automatically</span>
          <button type="button" id="lm-up-history-btn" class="lm-tool-btn-ghost">📜 History / Undo Batch</button>
        </div>
      </div>
    `;

    var modal = null;
    if (isPageMode) {
      var upHost = document.getElementById('lmStmtUploadHost');
      if (!upHost) {
        upHost = document.createElement('div');
        upHost.id = 'lmStmtUploadHost';
        pageHost.insertBefore(upHost, pageHost.firstChild);
      }
      upHost.innerHTML = cardMarkup;
      window.LM_mountToolPage('statement-import', pageHost, null, {
        title: opts.cardLabel ? opts.cardLabel + ' Import' : 'Statement Importer',
        sub: 'PDF, Word, Excel & CSV',
        subpage: true
      });
      modal = upHost;
    } else {
      modal = document.createElement('div');
      modal.className = 'modal-overlay show';
      modal.id = 'lm-stmt-upload-modal';
      modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.78);backdrop-filter:blur(6px);z-index:9998;display:flex;align-items:center;justify-content:center;padding:14px;';
      modal.innerHTML = cardMarkup;
      document.body.appendChild(modal);
    }

    var dropzone = document.getElementById('lm-up-dropzone');
    var fileInput = document.getElementById('lm-up-file-input');
    var statusEl = document.getElementById('lm-up-status');

    async function handleFiles(fileList) {
      if (!fileList || !fileList.length) return;
      statusEl.style.display = 'block';
      statusEl.textContent = 'Starting queue…';
      try {
        var combined = await processStatementFilesQueue(fileList, function (cur, total, name) {
          statusEl.textContent = `Parsing file ${cur} of ${total}: ${name}…`;
        });
        if (!isPageMode) modal.remove();
        else statusEl.style.display = 'none';
        if (combined && combined.transactions && combined.transactions.length) {
          if (opts.targetAccount) combined._overrideTargetAccount = opts.targetAccount;
          if (opts.defaultMode) combined._overrideDefaultMode = opts.defaultMode;
          if (opts.isCreditCard) combined.isCreditCard = true;
          showImportModal(combined);
        }
      } catch (err) {
        statusEl.style.color = '#e11d48';
        statusEl.textContent = 'Failed to parse statement: ' + err.message;
      }
    }

    var upClose = document.getElementById('lm-up-close');
    if (upClose) upClose.onclick = function () { modal.remove(); };
    document.getElementById('lm-up-history-btn').onclick = function () { showImportHistoryModal(); };
    document.getElementById('lm-up-browse-btn').onclick = function (e) { e.stopPropagation(); fileInput.click(); };
    dropzone.onclick = function () { fileInput.click(); };
    fileInput.onchange = function (e) { handleFiles(e.target.files); };

    dropzone.ondragover = function (e) {
      e.preventDefault();
      dropzone.style.borderColor = '#00f0ff';
      dropzone.style.background = 'rgba(0,240,255,0.1)';
    };
    dropzone.ondragleave = function () {
      dropzone.style.borderColor = 'rgba(0,240,255,0.35)';
      dropzone.style.background = 'rgba(0,240,255,0.04)';
    };
    dropzone.ondrop = function (e) {
      e.preventDefault();
      dropzone.style.borderColor = 'rgba(0,240,255,0.35)';
      dropzone.style.background = 'rgba(0,240,255,0.04)';
      if (e.dataTransfer && e.dataTransfer.files) handleFiles(e.dataTransfer.files);
    };
  }

  const StatementParser = {
    cleanAmount: cleanAmount,
    parseFlexibleDate: parseFlexibleDate,
    parseCSV: parseCSV,
    parseStructuredRows: parseStructuredRows,
    parseStructuredRowsWithMap: parseStructuredRowsWithMap,
    parseStatement: parseStatement,
    parseFileBuffer: parseFileBuffer,
    markDuplicates: markDuplicates,
    pairCrossAccountTransfers: pairCrossAccountTransfers,
    splitStatementRow: splitStatementRow,
    getBankAccountPref: getBankAccountPref,
    saveBankAccountPref: saveBankAccountPref,
    getAccountBalanceSnapshots: getAccountBalanceSnapshots,
    buildPreparedTransactions: buildPreparedTransactions,
    commitParsedTransactions: commitParsedTransactions,
    findScheduledDueMatches: findScheduledDueMatches,
    getImportHistory: getImportHistory,
    rollbackImportBatch: rollbackImportBatch,
    computeFileChecksum: computeFileChecksum,
    showColumnMapperModal: showColumnMapperModal,
    showImportModal: showImportModal,
    showImportHistoryModal: showImportHistoryModal,
    showReconciliationModal: showReconciliationModal,
    showPasswordModal: showPasswordModal,
    openFilePicker: openStatementFilePicker
  };

  if (typeof window !== 'undefined') {
    window.LM_StatementParser = StatementParser;
    window.LM_handleSharedStatementFile = async function (payload) {
      if (!payload || !payload.base64) return false;
      try {
        var bin = atob(payload.base64);
        var bytes = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        var fileName = String(payload.name || 'shared_statement.pdf');
        var mime = String(payload.mimeType || 'application/pdf');
        if (mime.includes('json') || /\.json$/i.test(fileName)) {
          if (typeof showToast === 'function') showToast('Shared JSON received — open Profile > Restore to import backup.', 'info');
          return true;
        }
        var res = await parseFileBuffer(bytes.buffer, fileName);
        if (res && !res.error && typeof showImportModal === 'function') {
          showImportModal(res, fileName);
          return true;
        }
      } catch (e) {
        if (typeof showToast === 'function') showToast('Could not open shared file: ' + (e.message || e), 'error');
      }
      return false;
    };
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = StatementParser;
  }

  console.log('[LM] StatementParser module initialized with PDF & Reconciliation Engine.');
})();
