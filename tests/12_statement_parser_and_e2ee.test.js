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
    assert(txs[0].name.includes('UPI/7788990011/ZOMATO@HDFC'), 'Continuation line must attach to transaction narration');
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
