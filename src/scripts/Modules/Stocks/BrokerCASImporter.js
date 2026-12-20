/**
 * LedgerMate – BrokerCASImporter.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Parses & imports Indian Broker Tradebooks (Zerodha Console, Groww, Upstox,
 * AngelOne), CDSL/NSDL/CAMS CAS equity & MF statements, and Form 26AS / AIS
 * TDS & Dividend records cleanly with duplicate suppression and preview approval.
 * Exposes: window.LM_BrokerCASImporter (and CommonJS module.exports)
 * ─────────────────────────────────────────────────────────────────────────────
 */
(function () {
  'use strict';

  function _esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function _normalizeDate(raw) {
    var s = String(raw || '').trim();
    if (!s) return '';
    // YYYY-MM-DD (optionally with timestamp)
    var iso = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
    if (iso) {
      return iso[1] + '-' + String(iso[2]).padStart(2, '0') + '-' + String(iso[3]).padStart(2, '0');
    }
    // DD/MM/YYYY or DD-MM-YYYY
    var dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
    if (dmy) {
      var yr = dmy[3].length === 2 ? ('20' + dmy[3]) : dmy[3];
      return yr + '-' + String(dmy[2]).padStart(2, '0') + '-' + String(dmy[1]).padStart(2, '0');
    }
    // DD-Mon-YYYY
    var monMap = { jan:'01', feb:'02', mar:'03', apr:'04', may:'05', jun:'06', jul:'07', aug:'08', sep:'09', oct:'10', nov:'11', dec:'12' };
    var dmon = s.match(/^(\d{1,2})[\-\s]([A-Za-z]{3})[\-\s](\d{2,4})/);
    if (dmon && monMap[dmon[2].toLowerCase()]) {
      var y2 = dmon[3].length === 2 ? ('20' + dmon[3]) : dmon[3];
      return y2 + '-' + monMap[dmon[2].toLowerCase()] + '-' + String(dmon[1]).padStart(2, '0');
    }
    return '';
  }

  function _parseNum(v) {
    if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
    var cleaned = String(v || '').replace(/[₹$,\s]/g, '').replace(/\(([^)]+)\)/, '-$1');
    var n = parseFloat(cleaned);
    return Number.isFinite(n) ? n : 0;
  }

  function _parseCsvLine(line, delimiter) {
    var out = [];
    var cur = '';
    var inQuotes = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  }

  /**
   * Parse Zerodha/Groww/CDSL/CAMS/26AS CSV or delimited text into normalized rows.
   * Returns { format, records: [...], stats: { trades, dividends, tds } }
   */
  function parseText(rawText, fileName) {
    var text = String(rawText || '').replace(/^\uFEFF/, '');
    var lines = text.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    var records = [];
    var detectedFormat = 'GENERIC_EQUITY';
    if (!lines.length) {
      return { format: detectedFormat, fileName: fileName || 'Statement', records: [], stats: { trades: 0, dividends: 0, tds: 0 } };
    }

    var delimiter = lines[0].indexOf('\t') !== -1 ? '\t' : ',';
    // Find header row in first 8 lines (brokers often include metadata banners at top)
    var headerIdx = -1;
    var headers = [];
    for (var i = 0; i < Math.min(lines.length, 10); i++) {
      var cols = _parseCsvLine(lines[i], delimiter).map(function (c) { return c.toLowerCase().replace(/[^a-z0-9_]+/g, '_'); });
      var joined = cols.join('|');
      if (
        (joined.includes('symbol') || joined.includes('stock') || joined.includes('isin') || joined.includes('scheme') || joined.includes('deductor')) &&
        (joined.includes('price') || joined.includes('nav') || joined.includes('tds') || joined.includes('quantity') || joined.includes('units') || joined.includes('amount'))
      ) {
        headerIdx = i;
        headers = cols;
        break;
      }
    }

    if (headerIdx !== -1) {
      var hStr = headers.join('|');
      if (hStr.includes('trade_type') && hStr.includes('isin')) detectedFormat = 'ZERODHA_TRADEBOOK';
      else if (hStr.includes('tds') || hStr.includes('deductor') || hStr.includes('26as') || hStr.includes('ais')) detectedFormat = 'FORM_26AS_AIS';
      else if (hStr.includes('nav') || hStr.includes('folio') || hStr.includes('scheme')) detectedFormat = 'CAMS_CAS';
      else if (hStr.includes('isin')) detectedFormat = 'CDSL_CAS';
      else detectedFormat = 'BROKER_CSV';

      var idx = function () {
        for (var k = 0; k < arguments.length; k++) {
          var key = arguments[k];
          var found = headers.findIndex(function (h) { return h === key || h.indexOf(key) !== -1; });
          if (found !== -1) return found;
        }
        return -1;
      };

      var iSym = idx('symbol', 'trading_symbol', 'stock_name', 'scheme_name', 'security', 'company', 'deductor');
      var iType = idx('trade_type', 'transaction_type', 'order_type', 'type', 'section');
      var iDate = idx('trade_date', 'execution_date', 'transaction_date', 'order_execution_time', 'date', 'posting_date');
      var iQty = idx('quantity', 'qty', 'units', 'shares');
      var iPrice = idx('price', 'trade_price', 'avg_price', 'average_price', 'nav', 'rate');
      var iAmt = idx('amount', 'gross_amount', 'total_value', 'value', 'paid_amount');
      var iTds = idx('tds', 'tax_deducted', 'tds_deposited');
      var iExch = idx('exchange');
      var iBrok = idx('brokerage', 'charges', 'fees');

      for (var r = headerIdx + 1; r < lines.length; r++) {
        var row = _parseCsvLine(lines[r], delimiter);
        if (row.length < 2) continue;

        var rawSym = iSym !== -1 ? row[iSym] : '';
        var rawType = iType !== -1 ? row[iType] : '';
        var rawDate = iDate !== -1 ? row[iDate] : '';
        var date = _normalizeDate(rawDate) || new Date().toISOString().slice(0, 10);

        // Form 26AS / AIS TDS & Dividend branch
        if (detectedFormat === 'FORM_26AS_AIS' || /194|tds|dividend|interest/i.test(rawType + ' ' + rawSym)) {
          var gross = _parseNum(iAmt !== -1 ? row[iAmt] : 0);
          var tdsAmt = Math.abs(_parseNum(iTds !== -1 ? row[iTds] : 0));
          if (gross <= 0 && tdsAmt <= 0) continue;
          records.push({
            kind: 'TAX_CREDIT_26AS',
            symbol: (rawSym || rawType || 'Form 26AS Entry').trim().slice(0, 48),
            section: rawType ? rawType.trim().toUpperCase() : 'TDS',
            date: date,
            grossAmount: Math.round((gross || tdsAmt * 10) * 100) / 100,
            tdsAmount: Math.round(tdsAmt * 100) / 100,
            notes: 'Imported from ' + detectedFormat + (rawType ? ' · Sec ' + rawType.trim() : '')
          });
          continue;
        }

        // Equity / MF trade row
        var symClean = String(rawSym || '')
          .replace(/-(EQ|BE|BZ|SM)$/i, '')
          .replace(/\s+/g, ' ')
          .trim()
          .toUpperCase();
        if (!symClean || symClean === 'TOTAL') continue;

        var qty = Math.abs(_parseNum(iQty !== -1 ? row[iQty] : 0));
        var price = Math.abs(_parseNum(iPrice !== -1 ? row[iPrice] : 0));
        var amt = Math.abs(_parseNum(iAmt !== -1 ? row[iAmt] : 0));
        if (!price && qty > 0 && amt > 0) price = amt / qty;
        if (!qty && price > 0 && amt > 0) qty = amt / price;
        if (qty <= 0 || price <= 0) continue;

        var normTxType = /sell|redeem|switch\s*out|\bS\b/i.test(rawType) ? 'SELL' : 'BUY';
        var exch = (iExch !== -1 && /BSE/i.test(row[iExch])) ? 'BSE' : 'NSE';
        var brokerage = iBrok !== -1 ? Math.abs(_parseNum(row[iBrok])) : 0;

        records.push({
          kind: 'EQUITY_TRADE',
          symbol: symClean.slice(0, 24),
          company_name: String(rawSym || symClean).trim(),
          exchange: exch,
          transaction_type: normTxType,
          quantity: Math.round(qty * 10000) / 10000,
          price: Math.round(price * 100) / 100,
          brokerage: Math.round(brokerage * 100) / 100,
          transaction_date: date,
          notes: 'Imported (' + detectedFormat + ')'
        });
      }
    }

    // Build chronological sort so BUYs precede SELLs on same date during import
    records.sort(function (a, b) {
      var da = a.transaction_date || a.date || '';
      var db = b.transaction_date || b.date || '';
      if (da !== db) return da < db ? -1 : 1;
      if (a.transaction_type === 'BUY' && b.transaction_type === 'SELL') return -1;
      if (a.transaction_type === 'SELL' && b.transaction_type === 'BUY') return 1;
      return 0;
    });

    var stats = {
      trades: records.filter(function (r) { return r.kind === 'EQUITY_TRADE'; }).length,
      tds: records.filter(function (r) { return r.kind === 'TAX_CREDIT_26AS'; }).length
    };
    return {
      format: detectedFormat,
      fileName: fileName || 'CAS / Broker Statement',
      records: records,
      stats: stats
    };
  }

  function _txSignature(rec) {
    if (rec.kind === 'TAX_CREDIT_26AS') {
      return ['26AS', String(rec.symbol || '').toUpperCase(), rec.date, rec.grossAmount, rec.tdsAmount].join('|');
    }
    return [
      String(rec.symbol || '').toUpperCase(),
      String(rec.transaction_type || '').toUpperCase(),
      rec.transaction_date,
      Number(rec.quantity || 0).toFixed(4),
      Number(rec.price || 0).toFixed(2)
    ].join('|');
  }

  /**
   * Commit selected parsed records into StockPortfolioService & Ledger transactions (for 26AS/AIS TDS).
   */
  async function commitRecords(records) {
    var result = { importedTrades: 0, importedTaxCredits: 0, skippedDuplicates: 0, errors: [] };
    if (!Array.isArray(records) || !records.length) return result;

    var stockSvc = typeof window !== 'undefined' ? window.LM_StockPortfolioService : null;
    var existingSigs = new Set();

    if (stockSvc && typeof stockSvc.getHoldings === 'function') {
      try {
        var holdings = stockSvc.getHoldings() || [];
        var byHoldingId = {};
        holdings.forEach(function (h) { byHoldingId[h.id] = h; });
        var txs = typeof stockSvc.getTransactions === 'function' ? (stockSvc.getTransactions() || []) : [];
        txs.forEach(function (tx) {
          var h = byHoldingId[tx.holding_id];
          if (!h) return;
          existingSigs.add([
            String(h.symbol || '').toUpperCase(),
            String(tx.transaction_type || '').toUpperCase(),
            tx.transaction_date,
            Number(tx.quantity || 0).toFixed(4),
            Number(tx.price || 0).toFixed(2)
          ].join('|'));
        });
      } catch (e) {}
    }

    var stateTxs = (typeof window !== 'undefined' && window.state && Array.isArray(window.state.transactions))
      ? window.state.transactions
      : [];
    stateTxs.forEach(function (t) {
      if (t && t.meta && t.meta.casSig) existingSigs.add(t.meta.casSig);
    });

    for (var i = 0; i < records.length; i++) {
      var rec = records[i];
      var sig = _txSignature(rec);
      if (existingSigs.has(sig)) {
        result.skippedDuplicates++;
        continue;
      }

      if (rec.kind === 'EQUITY_TRADE') {
        if (!stockSvc || typeof stockSvc.addTransaction !== 'function') {
          result.errors.push('StockPortfolioService unavailable for ' + rec.symbol);
          continue;
        }
        try {
          await stockSvc.addTransaction({
            symbol: rec.symbol,
            company_name: rec.company_name,
            exchange: rec.exchange || 'NSE',
            transaction_type: rec.transaction_type,
            quantity: rec.quantity,
            price: rec.price,
            brokerage: rec.brokerage || 0,
            transaction_date: rec.transaction_date,
            notes: rec.notes || ''
          });
          existingSigs.add(sig);
          result.importedTrades++;
        } catch (err) {
          result.errors.push(rec.symbol + ' (' + rec.transaction_date + '): ' + (err && err.message ? err.message : 'Failed'));
        }
      } else if (rec.kind === 'TAX_CREDIT_26AS') {
        try {
          var isDivOrInt = /194\b|194A|DIVIDEND|INTEREST/i.test(rec.section + ' ' + rec.symbol);
          var txObj = {
            id: 'cas_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
            type: isDivOrInt ? 'in' : 'out',
            amount: isDivOrInt ? Number(rec.grossAmount || 0) : Number(rec.tdsAmount || rec.grossAmount || 0),
            account: 'Bank',
            category: isDivOrInt ? 'Investments' : 'Taxes',
            date: rec.date,
            note: (isDivOrInt ? 'Dividend/Interest · ' : 'Form 26AS TDS · ') + rec.symbol + (rec.tdsAmount ? ' (TDS ₹' + rec.tdsAmount + ')' : ''),
            meta: { casSig: sig, tdsAmount: rec.tdsAmount, grossAmount: rec.grossAmount, section: rec.section },
            updatedAt: new Date().toISOString()
          };
          if (typeof window !== 'undefined' && typeof window.put === 'function' && window.state && Array.isArray(window.state.transactions)) {
            await window.put('transactions', txObj);
            window.state.transactions.push(txObj);
          }
          existingSigs.add(sig);
          result.importedTaxCredits++;
        } catch (err2) {
          result.errors.push(rec.symbol + ': ' + (err2 && err2.message ? err2.message : 'Failed'));
        }
      }
    }

    if (result.importedTaxCredits > 0 && typeof window !== 'undefined' && typeof window.renderAll === 'function') {
      try { window.renderAll(); } catch (e) {}
    }
    return result;
  }

  function showImportModal() {
    if (typeof document === 'undefined') return;
    var old = document.getElementById('lm-cas-importer-modal');
    if (old) old.remove();

    var overlay = document.createElement('div');
    overlay.id = 'lm-cas-importer-modal';
    overlay.className = 'modal-overlay show';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(4,7,18,0.82);backdrop-filter:blur(8px);z-index:10050;display:flex;align-items:center;justify-content:center;padding:14px;';

    var parsedState = null;

    overlay.innerHTML = `
      <div class="modal" style="max-width:780px;width:100%;max-height:90vh;display:flex;flex-direction:column;background:var(--bg2,#0f172a);border:1px solid var(--border,rgba(255,255,255,0.12));border-radius:18px;overflow:hidden;">
        <div style="padding:16px 20px;border-bottom:1px solid var(--border,rgba(255,255,255,0.1));display:flex;justify-content:space-between;align-items:center;gap:12px;">
          <div>
            <h3 style="margin:0;font-size:16px;font-weight:800;color:var(--text,#f8fafc);">📥 Import Broker Tradebook, CAS &amp; Form 26AS</h3>
            <div style="font-size:11.5px;color:var(--text-3,#94a3b8);margin-top:2px;">100% client-side CSV/TSV/CAS parser · Zerodha, Groww, CDSL/CAMS &amp; Form 26AS TDS · Automatic deduplication</div>
          </div>
          <button type="button" id="lmCasCloseBtn" style="background:none;border:none;color:var(--text-3,#94a3b8);font-size:22px;cursor:pointer;" aria-label="Close">&times;</button>
        </div>

        <div style="padding:16px 20px;overflow-y:auto;flex:1;display:flex;flex-direction:column;gap:12px;">
          <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
            <label style="display:inline-flex;align-items:center;gap:8px;padding:9px 14px;border-radius:10px;background:rgba(20,184,166,0.15);border:1px solid rgba(20,184,166,0.38);color:#14b8a6;font-size:12.5px;font-weight:700;cursor:pointer;">
              <span>📂 Choose CSV / TSV File</span>
              <input type="file" id="lmCasFileInput" accept=".csv,.tsv,.txt" style="display:none;" />
            </label>
            <button type="button" id="lmCasParseBtn" style="padding:9px 14px;border-radius:10px;border:1px solid var(--border,rgba(255,255,255,0.16));background:var(--bg3,#1e293b);color:var(--text,#f8fafc);font-size:12.5px;font-weight:600;cursor:pointer;">🔍 Parse Text Below</button>
            <span id="lmCasFormatBadge" style="font-size:11px;color:var(--text-3,#94a3b8);"></span>
          </div>

          <textarea id="lmCasPasteInput" rows="4" placeholder="Or paste Zerodha/Groww tradebook CSV or Form 26AS/AIS CSV lines here (headers like symbol,trade_date,trade_type,quantity,price)…"
            style="width:100%;padding:10px 12px;border-radius:10px;border:1px solid var(--border,rgba(255,255,255,0.14));background:var(--bg1,#090d16);color:var(--text,#f8fafc);font-family:var(--font-mono,monospace);font-size:11.5px;resize:vertical;box-sizing:border-box;"></textarea>

          <div id="lmCasPreviewWrap" style="display:none;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:8px;">
              <div id="lmCasSummaryText" style="font-size:12px;font-weight:700;color:var(--teal,#14b8a6);"></div>
              <label style="font-size:11.5px;color:var(--text-2,#cbd5e1);display:inline-flex;align-items:center;gap:6px;cursor:pointer;">
                <input type="checkbox" id="lmCasSelectAll" checked /> Select All
              </label>
            </div>
            <div id="lmCasTableHost" style="max-height:260px;overflow-y:auto;border:1px solid var(--border,rgba(255,255,255,0.1));border-radius:10px;"></div>
          </div>
        </div>

        <div style="padding:12px 20px;border-top:1px solid var(--border,rgba(255,255,255,0.1));display:flex;justify-content:flex-end;gap:10px;">
          <button type="button" id="lmCasCancelBtn" style="padding:8px 14px;border-radius:10px;border:1px solid var(--border,rgba(255,255,255,0.14));background:transparent;color:var(--text-2,#cbd5e1);font-size:12.5px;font-weight:600;cursor:pointer;">Cancel</button>
          <button type="button" id="lmCasCommitBtn" disabled style="padding:8px 16px;border-radius:10px;border:none;background:var(--teal,#14b8a6);color:#04120e;font-size:12.5px;font-weight:800;cursor:pointer;opacity:0.5;">✅ Import Selected</button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);
    var close = function () { overlay.remove(); };
    document.getElementById('lmCasCloseBtn').onclick = close;
    document.getElementById('lmCasCancelBtn').onclick = close;
    overlay.onclick = function (e) { if (e.target === overlay) close(); };

    function renderPreview(parsed) {
      parsedState = parsed;
      var wrap = document.getElementById('lmCasPreviewWrap');
      var badge = document.getElementById('lmCasFormatBadge');
      var summary = document.getElementById('lmCasSummaryText');
      var host = document.getElementById('lmCasTableHost');
      var commitBtn = document.getElementById('lmCasCommitBtn');

      badge.textContent = 'Format: ' + parsed.format;
      if (!parsed.records.length) {
        wrap.style.display = 'block';
        summary.textContent = 'No valid stock, CAS, or 26AS rows detected.';
        host.innerHTML = '';
        commitBtn.disabled = true;
        commitBtn.style.opacity = '0.5';
        return;
      }

      wrap.style.display = 'block';
      summary.textContent = parsed.records.length + ' rows detected (' + parsed.stats.trades + ' Trades · ' + parsed.stats.tds + ' 26AS/AIS)';
      commitBtn.disabled = false;
      commitBtn.style.opacity = '1';

      host.innerHTML = '<table style="width:100%;border-collapse:collapse;font-size:11.5px;">' +
        '<thead><tr style="background:rgba(255,255,255,0.04);text-align:left;color:var(--text-3,#94a3b8);">' +
        '<th style="padding:7px 8px;">Pick</th><th style="padding:7px 8px;">Date</th><th style="padding:7px 8px;">Type</th><th style="padding:7px 8px;">Symbol / Deductor</th><th style="padding:7px 8px;text-align:right;">Qty / Gross</th><th style="padding:7px 8px;text-align:right;">Price / TDS</th>' +
        '</tr></thead><tbody>' +
        parsed.records.map(function (r, idx) {
          var isTax = r.kind === 'TAX_CREDIT_26AS';
          return '<tr style="border-top:1px solid rgba(255,255,255,0.06);">' +
            '<td style="padding:6px 8px;"><input type="checkbox" class="lm-cas-row-cb" data-idx="' + idx + '" checked /></td>' +
            '<td style="padding:6px 8px;">' + _esc(isTax ? r.date : r.transaction_date) + '</td>' +
            '<td style="padding:6px 8px;">' + _esc(isTax ? r.section : r.transaction_type) + '</td>' +
            '<td style="padding:6px 8px;font-weight:700;">' + _esc(r.symbol) + '</td>' +
            '<td style="padding:6px 8px;text-align:right;">' + _esc(isTax ? r.grossAmount : r.quantity) + '</td>' +
            '<td style="padding:6px 8px;text-align:right;">' + _esc(isTax ? r.tdsAmount : r.price) + '</td>' +
            '</tr>';
        }).join('') +
        '</tbody></table>';
    }

    document.getElementById('lmCasFileInput').onchange = function (e) {
      var f = e.target.files && e.target.files[0];
      if (!f) return;
      var reader = new FileReader();
      reader.onload = function (ev) {
        var txt = String(ev.target.result || '');
        document.getElementById('lmCasPasteInput').value = txt.slice(0, 12000);
        renderPreview(parseText(txt, f.name));
      };
      reader.readAsText(f);
    };

    document.getElementById('lmCasParseBtn').onclick = function () {
      var txt = document.getElementById('lmCasPasteInput').value || '';
      renderPreview(parseText(txt, 'Pasted CSV'));
    };

    document.getElementById('lmCasSelectAll').onchange = function (e) {
      overlay.querySelectorAll('.lm-cas-row-cb').forEach(function (cb) { cb.checked = e.target.checked; });
    };

    document.getElementById('lmCasCommitBtn').onclick = async function () {
      if (!parsedState || !parsedState.records.length) return;
      var picked = [];
      overlay.querySelectorAll('.lm-cas-row-cb').forEach(function (cb) {
        if (cb.checked) picked.push(parsedState.records[Number(cb.dataset.idx)]);
      });
      if (!picked.length) return;
      this.disabled = true;
      this.textContent = 'Importing…';
      var res = await commitRecords(picked);
      if (typeof window.showToast === 'function') {
        window.showToast(
          '✅ Imported ' + res.importedTrades + ' trades, ' + res.importedTaxCredits + ' 26AS entries' + (res.skippedDuplicates ? ' (' + res.skippedDuplicates + ' duplicates skipped)' : ''),
          res.errors.length ? 'warning' : 'success'
        );
      }
      if (window.LM_StockPortfolioUI && typeof window.LM_StockPortfolioUI.render === 'function') {
        try { window.LM_StockPortfolioUI.render(); } catch (e) {}
      }
      close();
    };
  }

  var api = {
    parseText: parseText,
    commitRecords: commitRecords,
    showImportModal: showImportModal
  };

  if (typeof window !== 'undefined') window.LM_BrokerCASImporter = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  console.log('[LM] BrokerCASImporter initialized (Zerodha/Groww/CAS/Form 26AS).');
})();
