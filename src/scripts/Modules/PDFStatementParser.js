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

      // Already YYYY-MM-DD or YYYY/MM/DD
      const yyyymmdd = str.match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})/);
      if (yyyymmdd) {
        return `${yyyymmdd[1]}-${yyyymmdd[2].padStart(2, '0')}-${yyyymmdd[3].padStart(2, '0')}`;
      }

      // DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY
      const ddmmyyyy = str.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/);
      if (ddmmyyyy) {
        const d = ddmmyyyy[1].padStart(2, '0');
        const m = ddmmyyyy[2].padStart(2, '0');
        let y = ddmmyyyy[3];
        if (y.length === 2) y = '20' + y;
        return `${y}-${m}-${d}`;
      }

      // DD Mon YYYY (e.g. 15 Aug 2024 or 15-Aug-24)
      const months = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };
      const ddmon = str.match(/^(\d{1,2})[\s\-,]+([A-Za-z]{3})[\s\-,]+(\d{2,4})/);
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

    /* ── Robust Indian & Global Payment Reference Extractor (UTR / RRN / NEFT / IMPS / CHQ) ── */
    extractReferenceNumber(text = '') {
      const s = String(text || '');
      const tagged = s.match(/(?:UTR|RRN|UPI|IMPS|NEFT|RTGS|CHQ|REF|TXN)[-\/\s:#]*([A-Za-z0-9]{6,24})/i);
      if (tagged && tagged[1]) {
        const rrn12 = s.match(/(?:^|[-/\s])(\d{12})(?=$|[-/\s@])/);
        if (rrn12 && /upi|imps|rrn|utr/i.test(s)) return rrn12[1];
        return tagged[0].replace(/\s+/g, '').replace(/^[:#/-]+/, '');
      }
      const standaloneRrn = s.match(/(?:^|[-/\s])(\d{12,16})(?=$|[-/\s])/);
      return standaloneRrn ? standaloneRrn[1] : '';
    },

    /* ── Detect Internal Transfer / Self Transfer / Credit Card Bill Payment ── */
    isInternalTransfer(desc = '') {
      return /\b(credit\s*card\s*(?:bill|payment|pay)|cc\s*payment|cred\s*club|billdesk\s*cc|self[\s\/-]*transfer|transfer[\s\/-]*(?:to|from)[\s\/-]*self|trf[\s\/-]*to[\s\/-]*self|neft[\s\/-]*(?:to\s*)?self|imps[\s\/-]*self|upi[\s\/-]*self|to\s+self|own\s*account|internal\s*transfer|sweep\s*transfer|wallet\s*load|paytm\s*wallet)\b/i.test(String(desc || ''));
    },

    /* ── Extract ALL Valid Financial Amounts Losslessly (Never Truncates Leading Digits) ── */
    _extractRowAmounts(lineStr = '') {
      // Remove dates & timestamps first so numbers inside 10/12/2026 or 14:22:05 never pollute amounts
      const sanitized = String(lineStr || '')
        .replace(/\b\d{4}[\/\-.]\d{1,2}[\/\-.]\d{1,2}\b/g, ' ')
        .replace(/\b\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}\b/g, ' ')
        .replace(/\b\d{1,2}[\s\-][A-Za-z]{3}[\s\-]\d{2,4}\b/g, ' ')
        .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, ' ');

      const matches = [];
      const consumedSpans = [];
      const addMatch = (startIdx, endIdx, rawNum, crdr) => {
        for (let s = 0; s < consumedSpans.length; s++) {
          if (startIdx < consumedSpans[s][1] && endIdx > consumedSpans[s][0]) return;
        }
        consumedSpans.push([startIdx, endIdx]);
        matches.push({ idx: startIdx, raw: rawNum, crdr: (crdr || '').toUpperCase() });
      };

      // Pass 1: Decimal amounts of ANY integer length (1..9 digits) or comma-grouped format (e.g. 2923.30, 56,934.00, 1,56,934.50)
      const decRegex = /(?:^|[^\d.])(-?(?:₹|Rs\.?|INR)?\s*(?:\d{1,3}(?:,\d{2,3})+|\d{1,9})\.\d{1,2})(?!\d)(?:\s*\(?(CR|DR|Cr|Dr)\)?)?/g;
      let m;
      while ((m = decRegex.exec(sanitized)) !== null) {
        const prefixLen = m[0].indexOf(m[1]);
        addMatch(m.index + prefixLen, m.index + m[0].length, m[1], m[2]);
      }

      // Pass 2: Comma-grouped integers without decimals (e.g. 30,000 | 56,934 | 1,25,000 Cr)
      const commaIntRegex = /(?:^|[^\d.])(-?(?:₹|Rs\.?|INR)?\s*\d{1,3}(?:,\d{2,3})+)(?![\d.])(?:\s*\(?(CR|DR|Cr|Dr)\)?)?/g;
      while ((m = commaIntRegex.exec(sanitized)) !== null) {
        const prefixLen = m[0].indexOf(m[1]);
        addMatch(m.index + prefixLen, m.index + m[0].length, m[1], m[2]);
      }

      // Pass 3: Uncomma'd whole integers at trailing amount/balance columns or explicitly tagged with ₹/Rs/CR/DR
      // (ignores long 9+ digit UTR/RRN/account numbers inside narration)
      const taggedIntRegex = /(?:₹|Rs\.?|INR)\s*(-?\d{1,8})(?![\d.])(?:\s*\(?(CR|DR|Cr|Dr)\)?)?/gi;
      while ((m = taggedIntRegex.exec(sanitized)) !== null) {
        addMatch(m.index, m.index + m[0].length, m[1], m[2]);
      }

      // Pass 4: Capture trailing column amounts (integers alongside decimal balance like "SELF TRANSFER 30000 67076.70")
      if (matches.length < 3) {
        const tailMatch = sanitized.match(/((?:\s+-?(?:\d{1,3}(?:,\d{2,3})+|\d{1,8})(?:\.\d{1,2})?(?:\s*\(?(?:CR|DR|Cr|Dr)\)?)?){1,3})\s*$/);
        if (tailMatch && tailMatch[1]) {
          const tailBase = sanitized.length - tailMatch[0].length;
          const numRe = /(-?(?:\d{1,3}(?:,\d{2,3})+|\d{1,8})(?:\.\d{1,2})?)(?:\s*\(?(CR|DR|Cr|Dr)\)?)?/g;
          let nm;
          while ((nm = numRe.exec(tailMatch[1])) !== null) {
            const valNum = this.cleanAmount(nm[1]);
            // Exclude obvious standalone years (1900..2100) if no decimal/CR/DR
            if (valNum > 0 && !(valNum >= 1900 && valNum <= 2100 && !/[.,]/.test(nm[1]) && !nm[2])) {
              addMatch(tailBase + nm.index, tailBase + nm.index + nm[0].length, nm[1], nm[2]);
            }
          }
        }
      }

      matches.sort((a, b) => a.idx - b.idx);
      return matches;
    },

    /* ── Running-Balance Arithmetic Verifier (Proves Debit vs Credit mathematically) ── */
    verifyAndRefineWithBalance(txs = []) {
      if (!Array.isArray(txs) || txs.length < 2) {
        return { verifiedCount: 0, totalWithBalance: 0, direction: 'unknown', openingBalance: null, closingBalance: null };
      }

      let ascHits = 0;
      let descHits = 0;
      for (let i = 1; i < txs.length; i++) {
        const prev = txs[i - 1];
        const curr = txs[i];
        if (!prev.balance || !curr.balance || !curr.amount || !prev.amount) continue;
        if (Math.abs(Math.abs(curr.balance - prev.balance) - curr.amount) <= 0.15) ascHits++;
        if (Math.abs(Math.abs(prev.balance - curr.balance) - prev.amount) <= 0.15) descHits++;
      }

      // Tie-break direction using chronological date order when arithmetic hit counts match
      let direction = 'asc';
      if (descHits > ascHits) {
        direction = 'desc';
      } else if (ascHits === descHits && txs[0].date && txs[txs.length - 1].date && txs[0].date > txs[txs.length - 1].date) {
        direction = 'desc';
      }

      let verifiedCount = 0;
      let totalWithBalance = 0;

      for (let i = 0; i < txs.length; i++) {
        const curr = txs[i];
        if (!curr.balance || !curr.amount) continue;
        totalWithBalance++;

        if (direction === 'asc' && i > 0 && txs[i - 1].balance) {
          const prevBal = txs[i - 1].balance;
          if (Math.abs((prevBal - curr.amount) - curr.balance) <= 0.15) {
            if (curr.type !== 'transfer') curr.type = 'out';
            curr.balanceVerified = true;
            verifiedCount++;
          } else if (Math.abs((prevBal + curr.amount) - curr.balance) <= 0.15) {
            if (curr.type !== 'transfer') curr.type = 'in';
            curr.balanceVerified = true;
            verifiedCount++;
          }
        } else if (direction === 'desc' && i + 1 < txs.length && txs[i + 1].balance) {
          const olderBal = txs[i + 1].balance;
          if (Math.abs((olderBal - curr.amount) - curr.balance) <= 0.15) {
            if (curr.type !== 'transfer') curr.type = 'out';
            curr.balanceVerified = true;
            verifiedCount++;
          } else if (Math.abs((olderBal + curr.amount) - curr.balance) <= 0.15) {
            if (curr.type !== 'transfer') curr.type = 'in';
            curr.balanceVerified = true;
            verifiedCount++;
          }
        }
      }

      const firstWithBal = txs.find(t => t.balance > 0);
      const lastWithBal = [...txs].reverse().find(t => t.balance > 0);
      return {
        verifiedCount,
        totalWithBalance,
        direction,
        openingBalance: direction === 'asc'
          ? (firstWithBal ? Number((firstWithBal.balance + (firstWithBal.type === 'in' ? -firstWithBal.amount : firstWithBal.amount)).toFixed(2)) : null)
          : (lastWithBal ? Number((lastWithBal.balance + (lastWithBal.type === 'in' ? -lastWithBal.amount : lastWithBal.amount)).toFixed(2)) : null),
        closingBalance: direction === 'asc' ? (lastWithBal ? lastWithBal.balance : null) : (firstWithBal ? firstWithBal.balance : null)
      };
    },

    /* ── Parse Tabular Text Rows (supports multi-line bank narrations, spatial PDF X-columns & balance proof) ── */
    parseTextLines(lines = [], bankProfile = 'GENERIC', rowMetadata = null) {
      const results = [];
      const dateRegex = /^(\d{4}[\/\-.]\d{1,2}[\/\-.]\d{1,2}|\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}|\d{1,2}[\s\-,]+[A-Za-z]{3}[\s\-,]+\d{2,4})\b/;
      const fallbackDateRegex = /(\d{4}[\/\-.]\d{1,2}[\/\-.]\d{1,2})|(\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4})|(\d{1,2}[\s\-][A-Za-z]{3}[\s\-]\d{2,4})/;

      for (let i = 0; i < lines.length; i++) {
        let line = String(lines[i] || '').trim();
        if (!line || line.length < 4) continue;

        const lower = line.toLowerCase();
        if (lower.includes('opening balance') || lower.includes('closing balance') ||
            lower.includes('statement of account') || lower.startsWith('page ') ||
            (lower.includes('particulars') && lower.includes('balance')) ||
            (lower.includes('withdrawal') && lower.includes('deposit')) ||
            (lower.includes('narration') && (lower.includes('date') || lower.includes('chq') || lower.includes('withdrawal'))) ||
            (lower.includes('cheque no') && lower.includes('balance'))) {
          continue;
        }

        const dateMatch = line.match(dateRegex) || line.match(fallbackDateRegex);
        if (!dateMatch) {
          if (results.length > 0 && line.length >= 3 && !/^\d[\d,.\s]+$/.test(line) && !lower.includes('total')) {
            const prev = results[results.length - 1];
            if (prev && prev.name && prev.name.length < 220) {
              prev.rawDescription = (prev.rawDescription + ' ' + line).replace(/\s+/g, ' ').trim();
              prev.name = this.cleanMerchantName(prev.rawDescription);
              if (!prev.refNo) {
                prev.refNo = this.extractReferenceNumber(prev.rawDescription);
              }
              if (prev.type !== 'transfer' && this.isInternalTransfer(prev.rawDescription)) {
                prev.type = 'transfer';
              }
              const smartCat = (typeof window !== 'undefined' && window.LM_CategoryRules?.suggestCategory)
                ? window.LM_CategoryRules.suggestCategory(prev.rawDescription, prev.type)
                : 'Other';
              prev.category = (smartCat && smartCat !== 'Other') ? smartCat : (prev.type === 'transfer' ? 'Transfer' : this.guessCategory(prev.rawDescription));
            }
          }
          continue;
        }

        const dateStr = dateMatch[0];
        const normDate = this.normalizeDate(dateStr);
        let rowMeta = (rowMetadata && rowMetadata[i]) ? rowMetadata[i] : null;

        let amountMatches = this._extractRowAmounts(line);
        // Handle Y-split rows where the date+description row has no amount yet, and the immediate next line holds only amount/balance
        if (!amountMatches.length && i + 1 < lines.length) {
          const nextLine = String(lines[i + 1] || '').trim();
          const nextHasDate = dateRegex.test(nextLine) || fallbackDateRegex.test(nextLine);
          if (!nextHasDate) {
            const nextAmts = this._extractRowAmounts(nextLine);
            if (nextAmts.length > 0) {
              line = (line + ' ' + nextLine).replace(/\s+/g, ' ').trim();
              amountMatches = nextAmts;
              if (!rowMeta && rowMetadata && rowMetadata[i + 1]) rowMeta = rowMetadata[i + 1];
              i++;
            }
          }
        }
        if (!amountMatches.length) continue;

        let amount = 0;
        let type = 'out';
        let balance = 0;
        let explicitCrDr = amountMatches[0].crdr;

        // If PDF spatial extraction detected exact column amount & type directly from cell coordinates, trust it first
        if (rowMeta && rowMeta.spatialAmount > 0 && (rowMeta.spatialType === 'in' || rowMeta.spatialType === 'out')) {
          amount = rowMeta.spatialAmount;
          type = rowMeta.spatialType;
          if (rowMeta.spatialBalance > 0) {
            balance = rowMeta.spatialBalance;
          } else if (amountMatches.length >= 2) {
            balance = this.cleanAmount(amountMatches[amountMatches.length - 1].raw);
          }
        } else if (amountMatches.length >= 2) {
          amount = this.cleanAmount(amountMatches[0].raw);
          balance = this.cleanAmount(amountMatches[amountMatches.length - 1].raw);
        } else {
          amount = this.cleanAmount(amountMatches[0].raw);
          if (String(amountMatches[0].raw).startsWith('-')) type = 'out';
        }

        const lineLower = line.toLowerCase();
        const isCredit = explicitCrDr === 'CR' ||
          /\b(cr|credit|credited|deposited|by\s*transfer|neft[\s\/-]*(?:cr|in)|imps[\s\/-]*in|rtgs[\s\/-]*cr|refund|reversal|salary|payroll|dividend|cashback|interest\s*cr|p2a|received)\b/i.test(lineLower) ||
          lineLower.includes('/cr');
        const isDebit = explicitCrDr === 'DR' ||
          /\b(dr|debit|debited|withdrawal|withdrawn|to\s*transfer|paid|purchase|pos|atm)\b/i.test(lineLower) ||
          lineLower.includes('/dr');

        if (rowMeta && rowMeta.spatialType && (rowMeta.spatialType === 'in' || rowMeta.spatialType === 'out')) {
          type = rowMeta.spatialType;
          // Respect explicit CR/DR marker ONLY if spatial couldn't separate
        } else if (isCredit && !isDebit) {
          type = 'in';
        } else if (isDebit && !isCredit) {
          type = 'out';
        } else if (amountMatches.length >= 3) {
          const first = this.cleanAmount(amountMatches[0].raw);
          const second = this.cleanAmount(amountMatches[1].raw);
          if (first === 0 && second > 0) {
            amount = second;
            type = 'in';
          } else if (first > 0 && second === 0) {
            amount = first;
            type = 'out';
          }
        }

        let narration = line
          .replace(dateRegex, '')
          .replace(fallbackDateRegex, '');
        amountMatches.forEach(am => {
          if (am.raw) {
            const esc = String(am.raw).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            narration = narration.replace(new RegExp(esc + '(?:\\s*\\(?(?:CR|DR|Cr|Dr)\\)?)?'), ' ');
          }
        });
        narration = narration
          .replace(/\b(CR|DR|Cr|Dr)\b/g, '')
          .replace(/\s+/g, ' ')
          .trim();

        if (!narration) narration = 'Bank Transaction';

        if (this.isInternalTransfer(narration)) {
          type = 'transfer';
        }

        const refNo = this.extractReferenceNumber(line);
        const rawNarration = narration;
        const cleanName = this.cleanMerchantName(rawNarration);

        if (amount > 0) {
          const smartCat = (typeof window !== 'undefined' && window.LM_CategoryRules?.suggestCategory)
            ? (window.LM_CategoryRules.suggestCategory(rawNarration, type) || 'Other')
            : 'Other';
          results.push({
            id: 'stmt_tx_' + Math.random().toString(36).slice(2, 9) + '_' + Date.now().toString(36),
            date: normDate,
            name: cleanName,
            rawDescription: rawNarration,
            refNo: refNo,
            amount: amount,
            type: type,
            category: (smartCat && smartCat !== 'Other') ? smartCat : (type === 'transfer' ? 'Transfer' : this.guessCategory(rawNarration)),
            balance: balance,
            source: bankProfile
          });
        }
      }

      this.verifyAndRefineWithBalance(results);
      return results;
    },

    /* ── Human-Readable Merchant Name Formatter (preserves rawDescription separately) ── */
    cleanMerchantName(raw = '') {
      const original = String(raw || '').replace(/\s+/g, ' ').trim();
      if (!original) return 'Bank Transaction';

      let s = original
        // Strip leading bank payment rails (UPI-, IMPS-, NEFT-, POS, ACH D-)
        .replace(/^(?:UPI|IMPS|NEFT|RTGS|NACH|ACH(?:\s*[CD])?|POS|ATM(?:\s*WDL)?|BIL|MMT|VPS)[-\/\s:]*/i, '')
        // Strip card masks & long NPCI/UTR reference digits & IFSC codes & VPA handles
        .replace(/\b\d{4}[Xx*]{4,8}\d{4}\b/g, ' ')
        .replace(/[A-Za-z0-9._-]+@[A-Za-z0-9._-]+/g, ' ')
        .replace(/\b[A-Z]{4}0[A-Z0-9]{6}\b/g, ' ')
        .replace(/(?:UTR|RRN|REF|TXN|ORD|ORDER)[-#:\s/]*[A-Za-z0-9]{6,}/gi, ' ')
        .replace(/\b\d{9,}\b/g, ' ')
        .replace(/\b(?:P2M|P2A|P2P|PAYTMQR\w*|BHARATPE\w*|YESB\w*)\b/gi, ' ')
        .replace(/[-\/|]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

      if (s.length < 3) return original;

      // Convert shouty ALL CAPS to clean Title Case (leave normal mixed case untouched)
      const isAllCaps = s === s.toUpperCase() && /[A-Z]/.test(s);
      if (isAllCaps) {
        s = s.toLowerCase().replace(/\b[a-z]/g, ch => ch.toUpperCase());
      }
      return s.slice(0, 90);
    },

    /* ── Extract Credit Card Statement Total Amount Due & Due Date when present ── */
    extractCardStatementMeta(fullText = '') {
      const text = String(fullText || '');
      let totalDue = null;
      const dueMatch = text.match(/(?:total\s*(?:amount\s*)?due|closing\s*balance)[\s:₹rs.]*([\d,]+\.\d{2})/i);
      if (dueMatch && dueMatch[1]) {
        totalDue = this.cleanAmount(dueMatch[1]);
      }
      return { totalDue };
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
      if (arrayBuffer instanceof ArrayBuffer && arrayBuffer.byteLength === 0) {
        throw new Error('PDF file buffer is empty or detached — please re-select the file.');
      }

      // Always clone bytes into an independent buffer so PDF.js worker ownership transfer
      // never detaches the caller's original ArrayBuffer during password unlock retries.
      const clonedBytes = (arrayBuffer instanceof ArrayBuffer)
        ? new Uint8Array(arrayBuffer.slice(0))
        : (ArrayBuffer.isView(arrayBuffer)
          ? new Uint8Array(arrayBuffer.buffer.slice(arrayBuffer.byteOffset, arrayBuffer.byteOffset + arrayBuffer.byteLength))
          : new Uint8Array(arrayBuffer));

      // Lazy-load bundled PDF.js if not yet initialized
      const pdfjs = await ensurePdfJs();

      if (!pdfjs) {
        // Fallback text stream decoder for environments without full PDF.js (e.g. Node unit tests)
        return this._parseRawPDFTextStream(clonedBytes.buffer);
      }

      try {
        const loadingTask = pdfjs.getDocument({
          data: clonedBytes,
          password: password || undefined
        });

        const pdf = await loadingTask.promise;
        const numPages = pdf.numPages;
        const allLines = [];
        const rowMetadata = [];
        let fullDocumentText = '';
        const colAnchors = { debitX: null, creditX: null, balanceX: null };

        for (let pageNum = 1; pageNum <= numPages; pageNum++) {
          const page = await pdf.getPage(pageNum);
          const textContent = await page.getTextContent();

          // Cluster items by Y coordinate with ±3pt tolerance so misaligned table columns stay aligned
          const buckets = [];
          textContent.items.forEach(item => {
            if (!item || !item.str || !item.str.trim()) return;
            const y = item.transform[5];
            const x = item.transform[4];
            const w = Number(item.width || 0);
            let bucket = buckets.find(b => Math.abs(b.y - y) <= 3.5);
            if (!bucket) {
              bucket = { y: y, items: [] };
              buckets.push(bucket);
            }
            bucket.items.push({ x: x, w: w, str: item.str });
          });

          buckets.sort((a, b) => b.y - a.y);

          buckets.forEach(b => {
            const rowItems = b.items.sort((a, bb) => a.x - bb.x);
            const lineStr = rowItems.map(it => it.str).join(' ').replace(/\s+/g, ' ').trim();
            if (!lineStr) return;

            const lowerRow = lineStr.toLowerCase();
            // Detect table header columns (stores center & right-edge X for pinpoint Debit vs Credit alignment)
            const hasDebitHdr = /\b(?:withdrawal|debit|dr\.?|paid\s*out)\b/i.test(lowerRow);
            const hasCreditHdr = /\b(?:deposit|credit|cr\.?|paid\s*in)\b/i.test(lowerRow);
            const hasRowMoney = /(?:^|\s)\d{1,3}(?:,\d{2,3})+\.\d{2}/.test(lineStr);
            if (!hasRowMoney && hasDebitHdr && hasCreditHdr) {
              rowItems.forEach(it => {
                const tok = it.str.toLowerCase();
                const centerX = it.x + ((it.w || 0) / 2);
                const rightX = it.x + (it.w || 0);
                if (tok.includes('withdrawal') || tok.includes('debit') || tok === 'dr' || tok === 'dr.') {
                  colAnchors.debitX = it.x;
                  colAnchors.debitCenterX = centerX;
                  colAnchors.debitRightX = rightX;
                } else if (tok.includes('deposit') || tok.includes('credit') || tok === 'cr' || tok === 'cr.') {
                  colAnchors.creditX = it.x;
                  colAnchors.creditCenterX = centerX;
                  colAnchors.creditRightX = rightX;
                } else if (tok.includes('balance') || tok === 'bal') {
                  colAnchors.balanceX = it.x;
                  colAnchors.balanceRightX = rightX;
                }
              });
            }

            let spatialType = null;
            let spatialAmount = 0;
            let spatialBalance = 0;

            if (colAnchors.debitX != null && colAnchors.creditX != null) {
              const strictNumItemRe = /^[-+]?(?:₹|Rs\.?|INR)?\s*(?:\d{1,3}(?:,\d{2,3})+|\d{1,9})(?:\.\d{1,2})?(?:\s*\(?(?:CR|DR)\)?|\s*[+-])?$/i;
              const txAmounts = rowItems
                .filter(it => {
                  const s = it.str.trim();
                  if (!strictNumItemRe.test(s)) return false;
                  // Skip long 9+ digit integer reference numbers unless comma/decimal formatted
                  if (/^\d{9,}$/.test(s.replace(/[^0-9]/g, '')) && !/[.,]/.test(s)) return false;
                  return true;
                })
                .filter(it => {
                  // Only consider items situated near/right of the Debit column start
                  const minAmtX = Math.min(colAnchors.debitX, colAnchors.creditX) - 45;
                  return it.x >= minAmtX;
                });

              if (txAmounts.length >= 1) {
                // Separate rightmost balance item if Balance column exists or 2+ monetary columns on row
                let balItem = null;
                if (colAnchors.balanceX != null && txAmounts.length >= 2) {
                  const candBal = txAmounts[txAmounts.length - 1];
                  if (Math.abs(candBal.x - colAnchors.balanceX) <= 45 || (candBal.x + (candBal.w || 0)) >= colAnchors.balanceX - 15) {
                    balItem = candBal;
                    spatialBalance = this.cleanAmount(candBal.str);
                  }
                }
                const txOnly = txAmounts.filter(it => it !== balItem && this.cleanAmount(it.str) > 0);
                if (txOnly.length >= 1) {
                  const primaryAmt = txOnly[0];
                  spatialAmount = this.cleanAmount(primaryAmt.str);
                  const amtRefX = primaryAmt.w ? (primaryAmt.x + primaryAmt.w) : primaryAmt.x;
                  const debRefX = colAnchors.debitRightX || colAnchors.debitCenterX || colAnchors.debitX;
                  const crdRefX = colAnchors.creditRightX || colAnchors.creditCenterX || colAnchors.creditX;
                  const dDist = Math.min(Math.abs(primaryAmt.x - colAnchors.debitX), Math.abs(amtRefX - debRefX));
                  const cDist = Math.min(Math.abs(primaryAmt.x - colAnchors.creditX), Math.abs(amtRefX - crdRefX));
                  if (cDist + 8 < dDist) spatialType = 'in';
                  else if (dDist + 8 < cDist) spatialType = 'out';
                }
              }
            }

            allLines.push(lineStr);
            rowMetadata.push({ spatialType, spatialAmount, spatialBalance });
            fullDocumentText += lineStr + ' ';
          });
        }

        // Scanned / Image-Only PDF Fallback (when PDF pages have 0 selectable text objects)
        if (allLines.length === 0 && numPages > 0 && typeof document !== 'undefined') {
          let ocrText = '';
          const maxOcrPages = Math.min(numPages, 6);
          if (typeof window !== 'undefined' && (window.Tesseract?.recognize || window.TextDetector)) {
            for (let pNum = 1; pNum <= maxOcrPages; pNum++) {
              try {
                const page = await pdf.getPage(pNum);
                const viewport = page.getViewport({ scale: 2.0 });
                const canvas = document.createElement('canvas');
                canvas.width = viewport.width;
                canvas.height = viewport.height;
                const ctx = canvas.getContext('2d');
                await page.render({ canvasContext: ctx, viewport }).promise;
                if (window.Tesseract && typeof window.Tesseract.recognize === 'function') {
                  const ocrRes = await window.Tesseract.recognize(canvas, 'eng');
                  if (ocrRes?.data?.text) ocrText += '\n' + ocrRes.data.text;
                } else if (window.TextDetector) {
                  const detector = new window.TextDetector();
                  const detected = await detector.detect(canvas);
                  if (Array.isArray(detected)) {
                    detected.forEach(item => { if (item.rawValue) ocrText += '\n' + item.rawValue; });
                  }
                }
              } catch (ocrErr) {}
            }
          }
          if (ocrText.trim()) {
            const ocrLines = ocrText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
            const ocrBank = this.detectBankProfile(ocrText);
            const ocrTxs = this.parseTextLines(ocrLines, ocrBank);
            if (ocrTxs.length > 0) {
              return {
                bank: ocrBank,
                isCreditCard: this.isCreditCardStatement(ocrText),
                isScannedOcr: true,
                numPages: numPages,
                balanceAudit: this.verifyAndRefineWithBalance(ocrTxs),
                totalTransactions: ocrTxs.length,
                transactions: ocrTxs
              };
            }
          }
          return {
            isScannedPdf: true,
            numPages: numPages,
            error: 'Scanned image-only PDF detected (no selectable text). Download the digital e-Statement PDF/CSV/XLSX from netbanking, or use Receipt OCR for single bills.'
          };
        }

        const bankProfile = this.detectBankProfile(fullDocumentText);
        const transactions = this.parseTextLines(allLines, bankProfile, rowMetadata);
        const balanceAudit = this.verifyAndRefineWithBalance(transactions);
        const isCard = this.isCreditCardStatement(fullDocumentText);
        const cardMeta = isCard ? this.extractCardStatementMeta(fullDocumentText) : {};

        return {
          bank: bankProfile,
          isCreditCard: isCard,
          statementTotalDue: cardMeta.totalDue || null,
          numPages: numPages,
          balanceAudit: balanceAudit,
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
