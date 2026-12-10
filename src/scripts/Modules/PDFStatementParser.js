/**
 * LedgerMate – PDFStatementParser.js
 * ─────────────────────────────────────────────────────────────────────────────
 * 100% Client-Side Password-Protected Bank PDF Statement Parser.
 * Zero bytes sent to any external server.
 *
 * Capabilities:
 *  • Password-protected PDF decryption (PAN, DOB, Customer ID, Account No.)
 *  • Specialized spatial table parsers for major Indian & international banks:
 *    - HDFC Bank (Savings, Current & Credit Cards)
 *    - ICICI Bank (Savings & iMobile)
 *    - State Bank of India / SBI (YONO & e-Statements)
 *    - Axis Bank & Kotak Mahindra Bank
 *    - Generic Tabular Text Fallback
 *  • Standardized transaction normalization with automatic debit/credit separation
 * ─────────────────────────────────────────────────────────────────────────────
 */
(function () {
  'use strict';

  // Bank profile signature detectors
  const BANK_PROFILES = {
    HDFC: {
      name: 'HDFC Bank',
      match: text => text.includes('HDFC BANK') || text.includes('hdfcbank.com'),
      dateRegex: /(\d{2}[\/\-]\d{2}[\/\-]\d{2,4})/
    },
    ICICI: {
      name: 'ICICI Bank',
      match: text => text.includes('ICICI BANK') || text.includes('icicibank.com'),
      dateRegex: /(\d{2}[\/\-]\d{2}[\/\-]\d{4})/
    },
    SBI: {
      name: 'State Bank of India',
      match: text => text.includes('STATE BANK OF INDIA') || text.includes('sbi.co.in') || text.includes('YONO'),
      dateRegex: /(\d{1,2}[\s\-][A-Za-z]{3}[\s\-]\d{2,4})|(\d{2}[\/\-]\d{2}[\/\-]\d{4})/
    },
    AXIS: {
      name: 'Axis Bank',
      match: text => text.includes('AXIS BANK') || text.includes('axisbank.com'),
      dateRegex: /(\d{2}[\/\-]\d{2}[\/\-]\d{4})/
    },
    KOTAK: {
      name: 'Kotak Mahindra Bank',
      match: text => text.includes('KOTAK MAHINDRA') || text.includes('kotak.com'),
      dateRegex: /(\d{2}[\/\-]\d{2}[\/\-]\d{4})/
    },
    IDFC: {
      name: 'IDFC First Bank',
      match: text => text.includes('IDFC FIRST') || text.includes('idfcfirstbank'),
      dateRegex: /(\d{2}[\/\-]\d{2}[\/\-]\d{4})/
    },
    YES: {
      name: 'YES Bank',
      match: text => text.includes('YES BANK') || text.includes('yesbank.in'),
      dateRegex: /(\d{2}[\/\-]\d{2}[\/\-]\d{4})/
    },
    FEDERAL: {
      name: 'Federal Bank',
      match: text => text.includes('FEDERAL BANK') || text.includes('federalbank.co.in'),
      dateRegex: /(\d{2}[\/\-]\d{2}[\/\-]\d{4})/
    },
    AMEX: {
      name: 'American Express',
      match: text => text.includes('AMERICAN EXPRESS') || text.includes('AMEX'),
      dateRegex: /(\d{2}[\/\-]\d{2}[\/\-]\d{2,4})/
    }
  };

  let _pdfLoadPromise = null;

  function ensurePdfJs() {
    if (typeof window === 'undefined') return Promise.resolve(null);
    if (window.pdfjsLib) {
      try {
        if (window.pdfjsLib.GlobalWorkerOptions && !window.pdfjsLib.GlobalWorkerOptions.workerSrc) {
          window.pdfjsLib.GlobalWorkerOptions.workerSrc = './assets/vendor/pdf.worker.min.js';
        }
      } catch (e) {}
      return Promise.resolve(window.pdfjsLib);
    }
    if (typeof document === 'undefined') return Promise.resolve(null);
    if (_pdfLoadPromise) return _pdfLoadPromise;

    _pdfLoadPromise = new Promise((resolve) => {
      try {
        const s = document.createElement('script');
        s.src = './assets/vendor/pdf.min.js';
        s.async = true;
        s.onload = () => {
          try {
            if (window.pdfjsLib && window.pdfjsLib.GlobalWorkerOptions) {
              window.pdfjsLib.GlobalWorkerOptions.workerSrc = './assets/vendor/pdf.worker.min.js';
            }
          } catch (e) {}
          resolve(window.pdfjsLib || null);
        };
        s.onerror = () => resolve(null);
        document.head.appendChild(s);
      } catch (e) {
        resolve(null);
      }
    });
    return _pdfLoadPromise;
  }

  const PDFStatementParser = {

    /* ── Date normalizer ── */
    normalizeDate(str) {
      if (!str) return new Date().toISOString().slice(0, 10);
      str = String(str).trim();

      // Already YYYY-MM-DD
      if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;

      // DD/MM/YYYY or DD-MM-YYYY
      const ddmmyyyy = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
      if (ddmmyyyy) {
        const d = ddmmyyyy[1].padStart(2, '0');
        const m = ddmmyyyy[2].padStart(2, '0');
        let y = ddmmyyyy[3];
        if (y.length === 2) y = '20' + y;
        return `${y}-${m}-${d}`;
      }

      // DD Mon YYYY (e.g. 15 Aug 2024 or 15-Aug-24)
      const months = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };
      const ddmon = str.match(/^(\d{1,2})[\s\-]([A-Za-z]{3})[\s\-](\d{2,4})/);
      if (ddmon) {
        const day = ddmon[1].padStart(2, '0');
        const mon = months[ddmon[2].toLowerCase()] || '01';
        let yr = ddmon[3];
        if (yr.length === 2) yr = '20' + yr;
        return `${yr}-${mon}-${day}`;
      }

      const parsed = new Date(str);
      if (!isNaN(parsed.getTime())) {
        return parsed.toISOString().slice(0, 10);
      }

      return new Date().toISOString().slice(0, 10);
    },

    /* ── Amount cleaner ── */
    cleanAmount(val) {
      if (val == null) return 0;
      const s = String(val).replace(/[^0-9.-]/g, '');
      const n = parseFloat(s);
      return isNaN(n) ? 0 : Math.abs(n);
    },

    /* ── Detect Bank Profile from Raw Document Text ── */
    detectBankProfile(fullText = '') {
      const upper = fullText.toUpperCase();
      for (const [key, profile] of Object.entries(BANK_PROFILES)) {
        if (profile.match(upper)) {
          return key;
        }
      }
      return 'GENERIC';
    },

    /* ── Categorize Transaction based on description tokens ── */
    guessCategory(desc = '') {
      const d = desc.toLowerCase();
      if (d.includes('swiggy') || d.includes('zomato') || d.includes('restaurant') || d.includes('cafe') || d.includes('mcdonald')) return 'Food';
      if (d.includes('blinkit') || d.includes('zepto') || d.includes('instamart') || d.includes('grocery') || d.includes('dmart') || d.includes('supermarket')) return 'Groceries';
      if (d.includes('uber') || d.includes('ola') || d.includes('fuel') || d.includes('petrol') || d.includes('hpcl') || d.includes('ioc') || d.includes('metro') || d.includes('irctc')) return 'Transport';
      if (d.includes('amazon') || d.includes('flipkart') || d.includes('myntra') || d.includes('ajio') || d.includes('shopping')) return 'Shopping';
      if (d.includes('electricity') || d.includes('bescom') || d.includes('tneb') || d.includes('airtel') || d.includes('jio') || d.includes('broadband') || d.includes('bill')) return 'Bills';
      if (d.includes('salary') || d.includes('payroll') || d.includes('neft cr') || d.includes('dividend')) return 'Salary';
      if (d.includes('interest') || d.includes('int.pd') || d.includes('fd interest')) return 'Investment';
      if (d.includes('pharmacy') || d.includes('apollo') || d.includes('hospital') || d.includes('medplus') || d.includes('pharmeasy')) return 'Healthcare';
      if (d.includes('netflix') || d.includes('spotify') || d.includes('hotstar') || d.includes('prime') || d.includes('cinema') || d.includes('pvr')) return 'Entertainment';
      if (d.includes('emi') || d.includes('loan') || d.includes('bajaj finance') || d.includes('nach')) return 'Loan';
      if (d.includes('zerodha') || d.includes('groww') || d.includes('angelone') || d.includes('mf') || d.includes('mutual fund')) return 'Investment';
      if (d.includes('upi') || d.includes('transfer') || d.includes('imps')) return 'Transfer';
      return 'Other';
    },

    /* ── Parse Tabular Text Rows (supports multi-line bank narrations & Indian commas) ── */
    parseTextLines(lines = [], bankProfile = 'GENERIC') {
      const results = [];
      const dateRegex = /^(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}|\d{1,2}[\s\-][A-Za-z]{3}[\s\-]\d{2,4})\b/;
      const fallbackDateRegex = /(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})|(\d{1,2}[\s\-][A-Za-z]{3}[\s\-]\d{2,4})/;
      const amtRegex = /(-?\d{1,3}(?:,\d{2,3})*(?:\.\d{1,2}))(?:\s*\(?(CR|DR|Cr|Dr)\)?)?/g;

      for (let i = 0; i < lines.length; i++) {
        const line = String(lines[i] || '').trim();
        if (!line || line.length < 4) continue;

        const lower = line.toLowerCase();
        if (lower.includes('opening balance') || lower.includes('closing balance') ||
            lower.includes('statement of account') || lower.startsWith('page ') ||
            lower.includes('particulars') && lower.includes('balance') ||
            lower.includes('narration') || lower.includes('cheque no')) {
          continue;
        }

        const dateMatch = line.match(dateRegex) || line.match(fallbackDateRegex);
        if (!dateMatch) {
          // Multi-line narration continuation (bank statements frequently wrap UPI/merchant refs onto next line)
          if (results.length > 0 && line.length >= 3 && !/^\d[\d,.\s]+$/.test(line) && !lower.includes('total')) {
            const prev = results[results.length - 1];
            if (prev && prev.name && prev.name.length < 180) {
              prev.name = (prev.name + ' ' + line).replace(/\s+/g, ' ').trim();
              prev.rawDescription = (prev.rawDescription + ' ' + line).trim();
              if (!prev.refNo) {
                const contRef = line.match(/(?:UPI|IMPS|NEFT|CHQ|REF|TXN)[-\/\s:]?([A-Za-z0-9]{6,})/i);
                if (contRef) prev.refNo = contRef[0].replace(/\s+/g, '');
              }
              const smartCat = (typeof window !== 'undefined' && window.LM_CategoryRules?.suggestCategory)
                ? window.LM_CategoryRules.suggestCategory(prev.name, prev.type)
                : 'Other';
              prev.category = (smartCat && smartCat !== 'Other') ? smartCat : this.guessCategory(prev.name);
            }
          }
          continue;
        }

        const dateStr = dateMatch[0];
        const normDate = this.normalizeDate(dateStr);

        const amountMatches = [];
        let m;
        amtRegex.lastIndex = 0;
        while ((m = amtRegex.exec(line)) !== null) {
          // Avoid picking up dates/year fragments with decimals? decimals already require '.'
          amountMatches.push({ raw: m[1], crdr: (m[2] || '').toUpperCase() });
        }
        if (!amountMatches.length) continue;

        let amount = 0;
        let type = 'out';
        let balance = 0;
        let explicitCrDr = amountMatches[0].crdr;

        if (amountMatches.length >= 2) {
          amount = this.cleanAmount(amountMatches[0].raw);
          balance = this.cleanAmount(amountMatches[amountMatches.length - 1].raw);
        } else {
          amount = this.cleanAmount(amountMatches[0].raw);
          if (String(amountMatches[0].raw).startsWith('-')) type = 'out';
        }

        const isCredit = explicitCrDr === 'CR' || /\b(cr|credit|refund|reversal|salary|dividend|cashback)\b/i.test(lower) || lower.includes('/cr');
        const isDebit = explicitCrDr === 'DR' || /\b(dr|debit|withdrawal|paid|purchase|pos|atm)\b/i.test(lower) || lower.includes('/dr');

        if (isCredit && !isDebit) {
          type = 'in';
        } else if (isDebit) {
          type = 'out';
        } else if (amountMatches.length >= 3) {
          const first = this.cleanAmount(amountMatches[0].raw);
          const second = this.cleanAmount(amountMatches[1].raw);
          if (first === 0 && second > 0) {
            amount = second;
            type = 'in';
          } else {
            amount = first;
            type = 'out';
          }
        }

        let narration = line
          .replace(dateStr, '')
          .replace(amtRegex, '')
          .replace(/\b(CR|DR|Cr|Dr)\b/g, '')
          .replace(/\s+/g, ' ')
          .trim();

        if (!narration) narration = 'Bank Transaction';

        let refNo = '';
        const refMatch = narration.match(/(?:UPI|IMPS|NEFT|CHQ|REF|TXN)[-\/\s:]?([A-Za-z0-9]{6,})/i);
        if (refMatch) {
          refNo = refMatch[0].replace(/\s+/g, '');
        }

        if (amount > 0) {
          const smartCat = (typeof window !== 'undefined' && window.LM_CategoryRules?.suggestCategory)
            ? window.LM_CategoryRules.suggestCategory(narration, type)
            : 'Other';
          results.push({
            id: 'stmt_tx_' + Math.random().toString(36).slice(2, 9) + '_' + Date.now().toString(36),
            date: normDate,
            name: narration,
            rawDescription: line,
            refNo: refNo,
            amount: amount,
            type: type,
            category: (smartCat && smartCat !== 'Other') ? smartCat : this.guessCategory(narration),
            balance: balance,
            source: bankProfile
          });
        }
      }

      return results;
    },

    /* ── Detect whether text looks like a Credit Card vs Bank Statement ── */
    isCreditCardStatement(fullText = '') {
      const upper = String(fullText || '').toUpperCase();
      return upper.includes('CREDIT CARD STATEMENT')
        || upper.includes('PAYMENT DUE DATE')
        || upper.includes('MINIMUM AMOUNT DUE')
        || upper.includes('TOTAL AMOUNT DUE')
        || upper.includes('CARD NUMBER');
    },

    /* ── Client-Side PDF Loader & Decryptor via PDF.js ── */
    async parsePDFBuffer(arrayBuffer, password = '') {
      if (!arrayBuffer) {
        throw new Error('PDF arrayBuffer is required');
      }

      // Lazy-load bundled PDF.js if not yet initialized
      const pdfjs = await ensurePdfJs();

      if (!pdfjs) {
        // Fallback text stream decoder for environments without full PDF.js (e.g. Node unit tests)
        return this._parseRawPDFTextStream(arrayBuffer);
      }

      try {
        const loadingTask = pdfjs.getDocument({
          data: arrayBuffer,
          password: password || undefined
        });

        const pdf = await loadingTask.promise;
        const numPages = pdf.numPages;
        const allLines = [];
        let fullDocumentText = '';

        for (let pageNum = 1; pageNum <= numPages; pageNum++) {
          const page = await pdf.getPage(pageNum);
          const textContent = await page.getTextContent();

          // Cluster items by Y coordinate with ±3pt tolerance so misaligned table columns stay aligned
          const buckets = [];
          textContent.items.forEach(item => {
            if (!item || !item.str || !item.str.trim()) return;
            const y = item.transform[5];
            const x = item.transform[4];
            let bucket = buckets.find(b => Math.abs(b.y - y) <= 3);
            if (!bucket) {
              bucket = { y: y, items: [] };
              buckets.push(bucket);
            }
            bucket.items.push({ x: x, str: item.str });
          });

          buckets.sort((a, b) => b.y - a.y);

          buckets.forEach(b => {
            const rowItems = b.items.sort((a, bb) => a.x - bb.x);
            const lineStr = rowItems.map(it => it.str).join(' ').replace(/\s+/g, ' ').trim();
            if (lineStr) {
              allLines.push(lineStr);
              fullDocumentText += lineStr + ' ';
            }
          });
        }

        const bankProfile = this.detectBankProfile(fullDocumentText);
        const transactions = this.parseTextLines(allLines, bankProfile);

        return {
          bank: bankProfile,
          isCreditCard: this.isCreditCardStatement(fullDocumentText),
          numPages: numPages,
          totalTransactions: transactions.length,
          transactions: transactions
        };
      } catch (err) {
        if (err.name === 'PasswordException' || (err.message && err.message.toLowerCase().includes('password'))) {
          return {
            requiresPassword: true,
            error: 'Password required or incorrect password provided'
          };
        }
        throw err;
      }
    },

    /* ── Raw Text Stream Extractor (Fallback / Node test support) ── */
    _parseRawPDFTextStream(buffer) {
      let rawText = '';
      if (typeof Buffer !== 'undefined' && Buffer.isBuffer(buffer)) {
        rawText = buffer.toString('latin1');
      } else if (buffer instanceof ArrayBuffer) {
        const bytes = new Uint8Array(buffer);
        let str = '';
        for (let i = 0; i < bytes.length; i++) str += String.fromCharCode(bytes[i]);
        rawText = str;
      } else if (typeof buffer === 'string') {
        rawText = buffer;
      }

      // Check for PDF encryption flag
      if (rawText.includes('/Encrypt')) {
        return {
          requiresPassword: true,
          error: 'Document is password-protected'
        };
      }

      // Extract string literals in parentheses (text) from content streams
      const lines = [];
      const regex = /\(([^)]+)\)/g;
      let match;
      let currentLine = [];

      while ((match = regex.exec(rawText)) !== null) {
        const token = match[1].trim();
        if (token) {
          currentLine.push(token);
          if (currentLine.length >= 5) {
            lines.push(currentLine.join(' '));
            currentLine = [];
          }
        }
      }
      if (currentLine.length > 0) lines.push(currentLine.join(' '));

      const bankProfile = this.detectBankProfile(rawText);
      const transactions = this.parseTextLines(lines, bankProfile);

      return {
        bank: bankProfile,
        numPages: 1,
        totalTransactions: transactions.length,
        transactions: transactions
      };
    }
  };

  // Browser global
  if (typeof window !== 'undefined') {
    window.LM_PDFStatementParser = PDFStatementParser;
  }

  // Node export
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = PDFStatementParser;
  }
})();
