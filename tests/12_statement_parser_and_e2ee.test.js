/**
 * Test Suite 12: Enterprise Statement Importer (.docx, .xlsx, .xls HTML, PDF lines),
 * CloudSync Zero-Knowledge E2EE, Study SRS Native Sync, Android Shortcuts/Widget & CI Gate.
 */
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const { webcrypto } = require('crypto');
const { TestSuite, setupMockBrowser, assert } = require('./test_helper');

const suite = new TestSuite('12: Statement Importer (PDF/DOCX/XLSX), E2EE Sync & Mobile Enterprise');
const ROOT = path.resolve(__dirname, '..');

setupMockBrowser();

if (!globalThis.crypto || !globalThis.crypto.subtle) {
  globalThis.crypto = webcrypto;
}
global.DateUtils = { todayISO: () => '2026-12-10' };
global.fmtINR = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');
global.showToast = () => {};
global.autoBackup = () => {};
global.getAll = async () => [];
global.put = async () => {};
global.del = async () => {};

global.window._supabase = {
  auth: { getSession: async () => ({ data: { session: null } }) },
  from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: null }) }) }) })
};

global.state = {
  transactions: [
    { id: 'ex1', date: '2026-12-01', amount: 450, type: 'out', category: 'Food', note: 'Swiggy Order', refNo: 'UPI123456' }
  ],
  credit_cards: [
    { id: 'cc1', bank_name: 'HDFC', card_name: 'Millennia', current_due: 5000 }
  ],
  loans: [],
  emi_loans: [],
  budgets: [],
  subscriptions: [],
  vehicles: [],
  trips: [],
  reminders: []
};

// Build a minimal real ZIP archive (Stored/Deflate entries) in pure JS for testing DOCX & XLSX parsers
function buildTestZip(entries) {
  const localParts = [];
  const cdParts = [];
  let offset = 0;

  entries.forEach((ent) => {
    const nameBuf = Buffer.from(ent.name, 'utf8');
    const rawBuf = Buffer.from(ent.content, 'utf8');
    const compressedBuf = ent.deflate ? zlib.deflateRawSync(rawBuf) : rawBuf;
    const method = ent.deflate ? 8 : 0;

    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(0, 6);
    lfh.writeUInt16LE(method, 8);
    lfh.writeUInt32LE(0, 14);
    lfh.writeUInt32LE(compressedBuf.length, 18);
    lfh.writeUInt32LE(rawBuf.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28);

    localParts.push(lfh, nameBuf, compressedBuf);

    const cdh = Buffer.alloc(46);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(20, 4);
    cdh.writeUInt16LE(20, 6);
    cdh.writeUInt16LE(0, 8);
    cdh.writeUInt16LE(method, 10);
    cdh.writeUInt32LE(0, 16);
    cdh.writeUInt32LE(compressedBuf.length, 20);
    cdh.writeUInt32LE(rawBuf.length, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt16LE(0, 30);
    cdh.writeUInt16LE(0, 32);
    cdh.writeUInt32LE(offset, 42);

    cdParts.push(cdh, nameBuf);
    offset += lfh.length + nameBuf.length + compressedBuf.length;
  });

  const cdBuf = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, cdBuf, eocd]);
}

require(path.resolve(ROOT, 'src/scripts/Core/AppBus.js'));
require(path.resolve(ROOT, 'src/scripts/Auth/MasterCrypto.js'));
require(path.resolve(ROOT, 'src/scripts/Modules/CategoryRules.js'));
require(path.resolve(ROOT, 'src/scripts/Modules/DocumentZipReader.js'));
require(path.resolve(ROOT, 'src/scripts/Modules/PDFStatementParser.js'));
require(path.resolve(ROOT, 'src/scripts/Modules/StatementParser.js'));
require(path.resolve(ROOT, 'src/scripts/CloudSync.js'));
require(path.resolve(ROOT, 'src/scripts/Common/Notifications.js'));

(async () => {
  await suite.it('PDFStatementParser: merges multi-line bank narrations & extracts UPI references', () => {
    const lines = [
      'HDFC BANK STATEMENT OF ACCOUNT',
      '05/12/2026 POS ZOMATO ORDER 640.00 18500.00',
      'UPI/7788990011/ZOMATO@HDFC',
      '06/12/2026 NEFT SALARY CREDIT 85,000.00 Cr 103,500.00'
    ];
    const bank = window.LM_PDFStatementParser.detectBankProfile(lines.join(' '));
    assert.strictEqual(bank, 'HDFC');

    const txs = window.LM_PDFStatementParser.parseTextLines(lines, bank);
    assert.strictEqual(txs.length, 2);
    assert((txs[0].rawDescription || txs[0].name).includes('UPI/7788990011/ZOMATO@HDFC'), 'Continuation line must attach to raw transaction narration');
    assert.strictEqual(txs[0].refNo, 'UPI/7788990011', 'Reference number extracted from continuation line');
    assert.strictEqual(txs[0].type, 'out');
    assert.strictEqual(txs[1].type, 'in');
    assert.strictEqual(txs[1].amount, 85000);
  });

  await suite.it('StatementParser + DocumentZipReader: parses Word (.docx) statement tables & detects duplicates', async () => {
    const docxXml = `<?xml version="1.0" encoding="UTF-8"?>
      <w:document><w:body><w:tbl>
        <w:tr><w:tc><w:p><w:r><w:t>Date</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Narration</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Debit</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Credit</w:t></w:r></w:p></w:tc></w:tr>
        <w:tr><w:tc><w:p><w:r><w:t>01/12/2026</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Swiggy UPI123456</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>450.00</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t></w:t></w:r></w:p></w:tc></w:tr>
        <w:tr><w:tc><w:p><w:r><w:t>08/12/2026</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Amazon Shopping</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>2199.00</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t></w:t></w:r></w:p></w:tc></w:tr>
      </w:tbl></w:body></w:document>`;
    const docxZip = buildTestZip([{ name: 'word/document.xml', content: docxXml, deflate: true }]);

    const res = await window.LM_StatementParser.parseFileBuffer(docxZip, 'december_statement.docx');
    assert(!res.error, 'DOCX parse should succeed: ' + (res && res.error));
    assert.strictEqual(res.transactions.length, 2);
    assert.strictEqual(res.duplicates, 1, 'Existing Swiggy entry must be flagged duplicate');
    assert.strictEqual(res.transactions[0].selected, false);
    assert.strictEqual(res.transactions[1].selected, true);
    assert.strictEqual(res.transactions[1].category, 'Shopping');
  });

  await suite.it('StatementParser + DocumentZipReader: parses Excel (.xlsx) & bank HTML (.xls) exports', async () => {
    const sharedStrings = `<sst><si><t>Date</t></si><si><t>Description</t></si><si><t>Amount</t></si><si><t>Type</t></si><si><t>Apollo Pharmacy</t></si><si><t>Dr</t></si></sst>`;
    // Serial 46367 = 2026-12-11
    const sheetXml = `<worksheet><sheetData>
      <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c></row>
      <row r="2"><c r="A2"><v>46367</v></c><c r="B2" t="s"><v>4</v></c><c r="C2"><v>780.50</v></c><c r="D2" t="s"><v>5</v></c></row>
    </sheetData></worksheet>`;
    const xlsxZip = buildTestZip([
      { name: 'xl/sharedStrings.xml', content: sharedStrings, deflate: true },
      { name: 'xl/worksheets/sheet1.xml', content: sheetXml, deflate: true }
    ]);

    const xlsxRes = await window.LM_StatementParser.parseFileBuffer(xlsxZip, 'bank_export.xlsx');
    assert(!xlsxRes.error, 'XLSX parse should succeed: ' + (xlsxRes && xlsxRes.error));
    assert.strictEqual(xlsxRes.transactions.length, 1);
    assert.strictEqual(xlsxRes.transactions[0].date, '2026-12-11');
    assert.strictEqual(xlsxRes.transactions[0].category, 'Healthcare');

    const htmlXls = `<html><body><table>
      <tr><th>Txn Date</th><th>Particulars</th><th>Debit</th><th>Credit</th></tr>
      <tr><td>09/12/2026</td><td>Uber Airport Ride</td><td>620.00</td><td>0</td></tr>
    </table></body></html>`;
    const xlsRes = await window.LM_StatementParser.parseFileBuffer(Buffer.from(htmlXls, 'utf8'), 'icici.xls');
    assert(!xlsRes.error, 'HTML-backed .xls parse should succeed');
    assert.strictEqual(xlsRes.transactions[0].category, 'Transport & Fuel');
  });

  await suite.it('StatementParser Balance Math & Transfer Classifier: proves In/Out via Closing Balance without CR/DR labels', () => {
    const csvNoLabels = [
      'Date,Description,Amount,Closing Balance',
      '01/12/2026,Opening Ref,1000.00,10000.00',
      '02/12/2026,NEFT ACME CORP,50000.00,60000.00',
      '03/12/2026,ELECTRICITY UTILITY,1500.00,58500.00',
      '04/12/2026,CRED CLUB CC PAYMENT HDFC,8500.00,50000.00'
    ].join('\n');

    const res = window.LM_StatementParser.parseStatement(csvNoLabels, { fileName: 'hdfc_balance_math.csv' });
    assert(!res.error, 'Statement parse should succeed');
    assert(res.balanceAudit && res.balanceAudit.verifiedCount >= 3, 'Closing balance math must verify consecutive rows');
    assert.strictEqual(res.transactions[1].type, 'in', 'Balance rose +50,000 -> proven IN without CR text');
    assert.strictEqual(res.transactions[2].type, 'out', 'Balance fell -1,500 -> proven OUT');
    assert.strictEqual(res.transactions[3].type, 'transfer', 'CC payment classified as internal transfer');
  });

  await suite.it('StatementParser 5-Tier Deduplicator: preserves 2nd identical purchase while blocking duplicates & re-uploads', async () => {
    // 1. Existing ledger already has ONE ₹250 Blue Tokai purchase on 2026-12-10
    global.state.transactions = [
      { id: 'manual_coffee_1', date: '2026-12-10', amount: 250, type: 'out', category: 'Food & Dining', note: 'Blue Tokai Coffee' }
    ];

    // 2. Bank CSV has TWO legitimate ₹250 Blue Tokai purchases on 2026-12-10 PLUS an intra-file duplicate UTR!
    const csvMulti = [
      'Date,Narration,Debit,Credit,Closing Balance',
      '10/12/2026,UPI-BLUE TOKAI COFFEE-434512345601,250.00,,19750.00',
      '10/12/2026,UPI-BLUE TOKAI COFFEE-434512345602,250.00,,19500.00',
      '10/12/2026,UPI-APOLLO PHARMACY-434512345699,499.00,,19001.00',
      '10/12/2026,UPI-APOLLO PHARMACY-434512345699,499.00,,19001.00'
    ].join('\n');

    const parsed1 = window.LM_StatementParser.parseStatement(csvMulti, { fileName: 'multi.csv', account: 'HDFC Savings' });
    assert.strictEqual(parsed1.transactions.length, 4);
    assert.strictEqual(parsed1.transactions[0].dupStatus, 'manual_match', 'First coffee must match the 1 existing manual entry');
    assert.strictEqual(parsed1.transactions[0].selected, false);
    assert.strictEqual(parsed1.transactions[1].dupStatus, 'new', 'Second legitimate ₹250 coffee MUST NOT be dropped');
    assert.strictEqual(parsed1.transactions[1].selected, true);
    assert.strictEqual(parsed1.transactions[2].selected, true, 'First Apollo row is new');
    assert.strictEqual(parsed1.transactions[3].dupStatus, 'intra_duplicate', 'Duplicate identical UTR in same file must be blocked');
    assert.strictEqual(parsed1.transactions[3].selected, false);

    // 3. Commit selected transactions (Coffee #2 + Apollo)
    const commit1 = await window.LM_StatementParser.commitParsedTransactions(parsed1.transactions, {
      targetAccount: 'HDFC Savings',
      fileName: 'multi.csv'
    });
    assert.strictEqual(commit1.count, 2, 'Should import exactly the 2 genuinely new entries');

    // 4. Re-upload the EXACT SAME CSV again -> 0 selected, hard idempotency blocks all 4!
    const parsed2 = window.LM_StatementParser.parseStatement(csvMulti, { fileName: 'multi.csv', account: 'HDFC Savings' });
    assert.strictEqual(parsed2.duplicates, 4, 'Re-importing same statement must catch 100% of rows as duplicates');
    assert.strictEqual(parsed2.transactions.filter(t => t.selected).length, 0);

    // 5. Force calling commitParsedTransactions again even if all marked selected -> hard ID guard skips duplicates!
    parsed2.transactions.forEach(t => { t.selected = true; });
    const commit2 = await window.LM_StatementParser.commitParsedTransactions(parsed2.transactions, {
      targetAccount: 'HDFC Savings',
      fileName: 'multi.csv'
    });
    assert.strictEqual(commit2.count, 0, 'Idempotent commit guard must reject duplicate canonical IDs');

    // 6. Test 1-click Rollback cleanly removes the 2 batch entries while preserving manual_coffee_1!
    const rolledBack = await window.LM_StatementParser.rollbackImportBatch(commit1.batchId);
    assert.strictEqual(rolledBack, 2);
    assert.strictEqual(global.state.transactions.length, 1);
    assert.strictEqual(global.state.transactions[0].id, 'manual_coffee_1');
  });

  await suite.it('StatementParser Approval Preview & Extra Fields: resolves all fields before committing', async () => {
    global.state.transactions = [];
    const putsCaptured = [];
    const origPut = global.put;
    global.put = async (store, obj) => { putsCaptured.push({ store, obj }); return obj.id; };

    const sampleCsv = 'Date,Narration,Debit,Credit\n12/12/2026,UPI-AIRTEL FIBER-434512349999,1179.00,\n12/12/2026,NEFT BONUS,10000.00 Cr,';
    const parsed = window.LM_StatementParser.parseStatement(sampleCsv, { fileName: 'fields.csv', account: 'Axis Savings' });
    parsed.transactions[0].accountOverride = 'HDFC Millennia';
    parsed.transactions[0].paymentMode = 'Credit Card';
    parsed.transactions[0].tags = 'Internet,WorkFromHome';
    parsed.transactions[0].recurrence = 'monthly';
    parsed.transactions[0].extraNote = 'Home WiFi Dec';
    parsed.transactions[1].selected = false; // Unselect second row before approval

    const preview = window.LM_StatementParser.buildPreparedTransactions(parsed.transactions, {
      targetAccount: 'Axis Savings',
      defaultMode: 'auto',
      defaultTags: 'Monthly',
      markReconciled: true
    });
    assert.strictEqual(preview[0].resolvedAccount, 'HDFC Millennia');
    assert.strictEqual(preview[0].resolvedMode, 'Credit Card');
    assert.strictEqual(preview[0].resolvedTags, 'Internet,WorkFromHome');
    assert.strictEqual(preview[0].resolvedRecurrence, 'monthly');
    assert(preview[0].resolvedNote.includes('Home WiFi Dec'), 'Extra note must appear in preview before commit');

    const res = await window.LM_StatementParser.commitParsedTransactions(parsed.transactions, {
      targetAccount: 'Axis Savings',
      defaultMode: 'auto',
      defaultTags: 'Monthly',
      markReconciled: true,
      fileName: 'fields.csv'
    });
    assert.strictEqual(res.count, 1, 'Only approved/selected row should populate');
    const savedTx = putsCaptured.find(p => p.store === 'transactions').obj;
    const savedRecur = putsCaptured.find(p => p.store === 'recurringTransactions');
    assert.strictEqual(savedTx.account, 'HDFC Millennia');
    assert.strictEqual(savedTx.paymentMode, 'Credit Card');
    assert.strictEqual(savedTx.tags, 'Internet,WorkFromHome');
    assert.strictEqual(savedTx.reconciled, true);
    assert(savedRecur, 'Monthly recurring entry must also be queued cleanly');
    global.put = origPut;
  });

  await suite.it('StatementParser Enterprise #2-#9: UTR column, Merchant formatting, Custom Map fallback, CC Transfer Pairing, Balance Sync & Split', async () => {
    global.state.transactions = [];

    // #3 + #4: Dedicated UTR/Ref column + Clean Merchant Name + preserved rawDescription
    const bankCsv = [
      'Txn Date,Narration,UTR / Ref No,Debit,Credit,Closing Balance',
      '10/12/2026,UPI/DR/434511223344/ZOMATO MEDIA/HDFC/zomato@okaxis,UTR99887766,450.00,,49550.00',
      '11/12/2026,NEFT CR ACME TECH SALARY,, ,85000.00,134550.00'
    ].join('\n');
    const parsedBank = window.LM_StatementParser.parseStatement(bankCsv, { fileName: 'hdfc.csv', account: 'HDFC Savings' });
    assert.strictEqual(parsedBank.transactions.length, 2);
    assert.strictEqual(parsedBank.transactions[0].refNo, 'UTR99887766', 'Dedicated UTR column must populate refNo');
    assert(parsedBank.transactions[0].rawDescription.includes('zomato@okaxis'), 'Raw narration must stay intact');
    assert(!parsedBank.transactions[0].name.includes('UPI/DR/'), 'Merchant name should be formatted cleanly');
    assert.strictEqual(parsedBank.transactions[0].category, 'Food & Dining', 'CategoryRules must match from raw narration');

    // #5: Unknown column layout triggers needsColumnMapping fallback, solved by parseStructuredRowsWithMap
    const customRows = [
      ['When', 'What', 'Spent'],
      ['14/12/2026', 'Apollo Pharmacy', '620.00']
    ];
    const unknownRes = window.LM_StatementParser.parseStructuredRows(customRows, { fileName: 'wallet.csv' });
    assert.strictEqual(unknownRes.needsColumnMapping, true, 'Unrecognized columns must flag needsColumnMapping');
    const mappedRes = window.LM_StatementParser.parseStructuredRowsWithMap(customRows, 0, { date: 0, desc: 1, debit: 2, credit: -1, amount: -1, type: -1, ref: -1, balance: -1 }, { fileName: 'wallet.csv' });
    assert.strictEqual(mappedRes.transactions.length, 1);
    assert.strictEqual(mappedRes.transactions[0].amount, 620);

    // #7: Cross-Account Credit Card Payment & Self-Transfer Pairing
    const multiBatchTxs = [
      { date: '2026-12-10', name: 'CRED CC Payment ICICI', rawDescription: 'UPI CRED CLUB CREDIT CARD PAYMENT', amount: 15000, type: 'out', sourceFile: 'hdfc_bank.csv', isDuplicate: false, selected: true },
      { date: '2026-12-11', name: 'BBPS Payment Received', rawDescription: 'PAYMENT RECEIVED THANK YOU', amount: 15000, type: 'in', sourceFile: 'icici_card.pdf', isDuplicate: false, selected: true }
    ];
    const paired = window.LM_StatementParser.pairCrossAccountTransfers(multiBatchTxs, []);
    assert.strictEqual(paired[0].type, 'transfer', 'Outgoing CC payment should normalize to transfer');
    assert.strictEqual(paired[1].isDuplicate, true, 'Matching credit receipt in CC statement should be flagged duplicate');
    assert.strictEqual(paired[1].dupStatus, 'paired_transfer');
    assert.strictEqual(paired[1].selected, false, 'Paired credit leg must be auto-deselected to avoid double-counting');

    // #9: Inline Split Row preserves exact total amount & unique hashes
    const splitInput = [{ date: '2026-12-12', name: 'Amazon Supermarket', amount: 1000, type: 'out', category: 'Shopping', importHash: 'abc123', selected: true }];
    const splitOut = window.LM_StatementParser.splitStatementRow(splitInput, 0, [
      { amount: 650, category: 'Groceries' },
      { amount: 350, category: 'Electronics' }
    ]);
    assert.strictEqual(splitOut.length, 2, 'Row should split into 2 distinct items');
    assert.strictEqual(Number((splitOut[0].amount + splitOut[1].amount).toFixed(2)), 1000, 'Split amounts must sum cleanly');
    assert.notStrictEqual(splitOut[0].importHash, splitOut[1].importHash, 'Each split part must receive unique deterministic hash');

    // #2 + #8: Bank pref persistence & Card Due / Closing Balance Auto-Sync on Commit
    let updatedCardPayload = null;
    window.LM_CreditCardsService = {
      updateCard: async (cardId, payload) => { updatedCardPayload = { cardId, payload }; }
    };
    const origPut2 = global.put;
    global.put = async () => 'ok';
    await window.LM_StatementParser.commitParsedTransactions(splitOut, {
      bank: 'ICICI',
      targetAccount: 'ICICI Sapphiro',
      targetCardId: 'card_icici_1',
      defaultMode: 'Credit Card',
      fileName: 'icici.pdf',
      syncBalance: true,
      statementTotalDue: 24500.75,
      closingBalance: 49550.00
    });
    global.put = origPut2;

    const savedPref = window.LM_StatementParser.getBankAccountPref('ICICI');
    assert(savedPref && savedPref.targetAccount === 'ICICI Sapphiro', 'Bank preference should persist per bank profile');
    assert(updatedCardPayload && updatedCardPayload.cardId === 'card_icici_1' && updatedCardPayload.payload.current_due === 24500.75, 'Credit card current_due should auto-sync when enabled');
    const snaps = window.LM_StatementParser.getAccountBalanceSnapshots();
    assert(snaps['ICICI Sapphiro'] && snaps['ICICI Sapphiro'].closingBalance === 49550, 'Account closing balance snapshot should save cleanly');
  });

  await suite.it('PDFStatementParser: never detaches caller ArrayBuffer across worker transfers & password retries', async () => {
    const origPdfJs = window.pdfjsLib;
    const rawPdf = new TextEncoder().encode('%PDF-1.4 dummy encrypted bytes').buffer;

    window.pdfjsLib = {
      GlobalWorkerOptions: {},
      getDocument(opts) {
        // Simulate real PDF.js worker transferring ownership (detaches opts.data.buffer!)
        const clone = structuredClone(opts.data, { transfer: [opts.data.buffer] });
        if (!opts.password) {
          const err = new Error('No password given');
          err.name = 'PasswordException';
          return { promise: Promise.reject(err) };
        }
        return {
          promise: Promise.resolve({
            numPages: 1,
            getPage: async () => ({
              getTextContent: async () => ({
                items: [
                  { str: '01/12/2026', transform: [1, 0, 0, 1, 10, 700] },
                  { str: 'UPI-SWIGGY-123456', transform: [1, 0, 0, 1, 90, 700] },
                  { str: '420.00', transform: [1, 0, 0, 1, 300, 700] }
                ]
              })
            })
          })
        };
      }
    };

    try {
      const attempt1 = await window.LM_StatementParser.parseFileBuffer(rawPdf, 'locked.pdf');
      assert.strictEqual(attempt1.requiresPassword, true, 'First attempt without password should prompt password');
      assert(rawPdf.byteLength > 0, 'Original caller ArrayBuffer must remain intact (not detached)');

      const attempt2 = await window.LM_StatementParser.parseFileBuffer(rawPdf, 'locked.pdf', 'SECRET1234');
      assert(!attempt2.error && !attempt2.requiresPassword, 'Retry on same ArrayBuffer after worker transfer must succeed');
      assert.strictEqual(attempt2.transactions.length, 1);
      assert.strictEqual(attempt2.transactions[0].amount, 420);
    } finally {
      window.pdfjsLib = origPdfJs;
    }
  });

  await suite.it('PDFStatementParser: lossless digit extraction (2923.30, integer 30000 self-transfer, spatial credit 56934)', async () => {
    // 1. Line-based uncomma'd decimal + integer whole amount + running balance credit proof
    const textLines = [
      '01/12/2026 OPENING BALANCE 100000.00',
      '02/12/2026 UPI-ZOMATO-112233445566 2923.30 97076.70',
      '03/12/2026 SELF TRANSFER TO SBI SAVINGS 30000 67076.70',
      '04/12/2026 NEFT ACME SALARY 56934 124010.70'
    ];
    const parsed = window.LM_PDFStatementParser.parseTextLines(textLines, 'HDFC');
    assert.strictEqual(parsed.length, 3, 'All 3 rows (including round integer 30000 self-transfer) must extract');
    assert.strictEqual(parsed[0].amount, 2923.30, '2923.30 must NOT truncate leading digit to 923.30');
    assert.strictEqual(parsed[0].type, 'out');
    assert.strictEqual(parsed[1].amount, 30000, 'Integer 30000 without decimals must extract cleanly');
    assert.strictEqual(parsed[1].type, 'transfer', 'Self transfer must classify as transfer');
    assert.strictEqual(parsed[2].amount, 56934, '56934 must NOT truncate to 934');
    assert.strictEqual(parsed[2].type, 'in', 'Balance increase (+56934) must classify as credit (in), not expense');

    // 2. Spatial X-column PDF layout (Credit column without balance column)
    const origPdfJs = window.pdfjsLib;
    const rawPdf = new TextEncoder().encode('%PDF-1.4 dummy spatial').buffer;
    window.pdfjsLib = {
      GlobalWorkerOptions: {},
      getDocument() {
        return {
          promise: Promise.resolve({
            numPages: 1,
            getPage: async () => ({
              getTextContent: async () => ({
                items: [
                  { str: 'Date', transform: [1, 0, 0, 1, 20, 760], width: 25 },
                  { str: 'Particulars', transform: [1, 0, 0, 1, 90, 760], width: 80 },
                  { str: 'Withdrawal', transform: [1, 0, 0, 1, 320, 760], width: 60 },
                  { str: 'Deposit', transform: [1, 0, 0, 1, 420, 760], width: 50 },
                  { str: 'Balance', transform: [1, 0, 0, 1, 510, 760], width: 50 },
                  { str: '05/12/2026', transform: [1, 0, 0, 1, 20, 730], width: 55 },
                  { str: 'NEFT CLIENT PAY', transform: [1, 0, 0, 1, 90, 730], width: 110 },
                  { str: '56934', transform: [1, 0, 0, 1, 435, 730], width: 35 },
                  { str: '180944.70', transform: [1, 0, 0, 1, 515, 730], width: 50 }
                ]
              })
            })
          })
        };
      }
    };
    try {
      const spRes = await window.LM_PDFStatementParser.parsePDFBuffer(rawPdf, '');
      assert.strictEqual(spRes.transactions.length, 1);
      assert.strictEqual(spRes.transactions[0].amount, 56934);
      assert.strictEqual(spRes.transactions[0].type, 'in', 'Deposit column X coordinate must classify 56934 as credit (in)');
    } finally {
      window.pdfjsLib = origPdfJs;
    }
  });

  await suite.it('CloudSync: MasterCrypto E2EE round-trip encrypts/decrypts payload when enabled', async () => {
    await window.LM_CloudSync.enableE2EE('StrongTestVault#2026');
    assert.strictEqual(window.LM_CloudSync.isE2EEEnabled(), true);
    assert.strictEqual(window.LM_CloudSync.isE2EEUnlocked(), true);

    const payloadJson = JSON.stringify({ transactions: [{ id: 'tx_secret', amount: 99999 }] });
    const encryptedPkg = await window.LM_CloudSync.compressPayload(payloadJson);
    assert.strictEqual(encryptedPkg._e2ee, true, 'Cloud package must be AES-GCM encrypted');
    assert(encryptedPkg.iv && encryptedPkg.data && encryptedPkg.salt, 'E2EE ciphertext package must contain salt, iv, data');

    // Simulate locked vault on fresh device
    window.LM_MasterCrypto.lockVault();
    const lockedRes = await window.LM_CloudSync.decompressPayload(encryptedPkg);
    assert.strictEqual(lockedRes._e2eeLocked, true, 'Locked vault must safely report _e2eeLocked');

    // Unlock and verify decryption succeeds
    await window.LM_CloudSync.unlockE2EE('StrongTestVault#2026', encryptedPkg.salt);
    const decrypted = await window.LM_CloudSync.decompressPayload(encryptedPkg);
    assert.strictEqual(decrypted.transactions[0].id, 'tx_secret');
  });

  await suite.it('Notifications + Enterprise Infra: Study SRS alarms, Android Shortcuts/Widget, ProGuard & CI Gate verified', () => {
    localStorage.setItem('study_srs_cards_v1', JSON.stringify([
      { id: 'c1', dueDate: '2026-12-09' },
      { id: 'c2', dueDate: '2026-12-10' }
    ]));
    localStorage.setItem('study_streak_count', '12');

    const payload = window.LM_Notifications.buildNativeSyncPayload();
    const srsRem = payload.reminders.find(r => r.id.startsWith('study_srs_due_'));
    const streakRem = payload.reminders.find(r => r.id.startsWith('study_streak_'));
    assert(srsRem && srsRem.route === './study/index.html#srs', 'Study SRS reminder must sync with deep route');
    assert(streakRem && streakRem.title.includes('12-Day'), 'Study streak reminder must include active streak');

    assert(fs.existsSync(path.resolve(ROOT, 'assets/vendor/pdf.min.js')), 'Offline pdf.min.js must be bundled');
    assert(fs.existsSync(path.resolve(ROOT, 'assets/vendor/pdf.worker.min.js')), 'Offline pdf.worker.min.js must be bundled');
    assert(fs.existsSync(path.resolve(ROOT, 'android/app/src/main/res/xml/shortcuts.xml')), 'Android shortcuts.xml required');
    assert(fs.existsSync(path.resolve(ROOT, 'android/app/src/main/java/com/jeeva/ledgermate/LedgerMateDuesWidget.java')), 'Android Home Widget required');
    const gradle = fs.readFileSync(path.resolve(ROOT, 'android/app/build.gradle'), 'utf8');
    assert(gradle.includes('minifyEnabled true'), 'R8 minifyEnabled must be active in release build');
    const deployYml = fs.readFileSync(path.resolve(ROOT, '.github/workflows/deploy.yml'), 'utf8');
    assert(deployYml.includes('run_all_tests.js'), 'CI workflow must run regression test gate before deploy');
  });

  suite.summary();
})();
