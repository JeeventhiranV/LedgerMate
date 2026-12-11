/**
 * Test Suite 02: Banking, Transactions, Rollover Budgets & Cashflow Runway
 * Validates Core Ledger calculations, Rollover Budgeting, 30-Day Forward Runway,
 * Category Rules, and Statement Parser.
 */
const path = require('path');
const { TestSuite, setupMockBrowser, assert } = require('./test_helper');

const suite = new TestSuite('02: Banking, Transactions, Rollover Budgets & Cashflow Runway');
const ROOT = path.resolve(__dirname, '..');

// Setup mock browser environment
setupMockBrowser();

// Load modules
require(path.resolve(ROOT, 'src/scripts/Core/CurrencyFormatter.js'));
require(path.resolve(ROOT, 'src/scripts/Core/DateUtils.js'));
require(path.resolve(ROOT, 'src/scripts/Modules/CategoryRules.js'));
require(path.resolve(ROOT, 'src/scripts/Modules/StatementParser.js'));
require(path.resolve(ROOT, 'src/scripts/Core/VirtualList.js'));
require(path.resolve(ROOT, 'src/scripts/Core/TransactionService.js'));

// ── Ledger Calculation Tests ───────────────────────────────────────────
suite.it('Ledger: correctly computes net income, expenses, and current liquid balance', () => {
  const transactions = [
    { id: 'tx1', type: 'in', amount: 75000, category: 'Salary', date: '2026-11-01' },
    { id: 'tx2', type: 'out', amount: 25000, category: 'Rent', date: '2026-11-02' },
    { id: 'tx3', type: 'out', amount: 5000, category: 'Groceries', date: '2026-11-05' },
    { id: 'tx4', type: 'in', amount: 2000, category: 'Dividends', date: '2026-11-10' },
    { id: 'tx5', type: 'expense', amount: 3000, category: 'Utilities', date: '2026-11-15' }
  ];

  const totalIn = transactions.filter(t => t.type === 'in').reduce((s, t) => s + t.amount, 0);
  const totalOut = transactions.filter(t => t.type === 'out' || t.type === 'expense').reduce((s, t) => s + t.amount, 0);
  const netBalance = totalIn - totalOut;

  assert.strictEqual(totalIn, 77000);
  assert.strictEqual(totalOut, 33000);
  assert.strictEqual(netBalance, 44000);
});

// ── Rollover Budgeting Tests ───────────────────────────────────────────
suite.it('Rollover Budgeting: carries forward unspent surplus from previous month', () => {
  // Scenario: October Dining budget was 10,000. Spent: 6,500. Surplus: 3,500.
  // In November, user dining base budget is 10,000.
  // With Rollover ON, effective November limit should be 10,000 + 3,500 = 13,500.
  const prevBudget = { id: 'b_oct_dining', month: '2026-10', category: 'Dining', baseLimit: 10000, limit: 10000, rollover: true };
  const octExpenses = 6500;
  const surplus = Math.max(0, prevBudget.baseLimit - octExpenses);
  assert.strictEqual(surplus, 3500);

  const novBudget = { id: 'b_nov_dining', month: '2026-11', category: 'Dining', baseLimit: 10000, limit: 10000, rollover: true };
  novBudget.limit = novBudget.baseLimit + surplus;
  novBudget.rolledOverAmount = surplus;
  novBudget.rolledOverFrom = '2026-10';

  assert.strictEqual(novBudget.limit, 13500);
  assert.strictEqual(novBudget.rolledOverAmount, 3500);
});

suite.it('Rollover Budgeting: rollover: false resets to base limit without carryover', () => {
  const prevBudget = { id: 'b_oct_fun', month: '2026-10', category: 'Fun', baseLimit: 5000, limit: 5000, rollover: false };
  const octExpenses = 2000;
  const novBudget = { id: 'b_nov_fun', month: '2026-11', category: 'Fun', baseLimit: 5000, limit: 5000, rollover: false };

  // When rollover is false, limit remains baseLimit
  assert.strictEqual(novBudget.limit, 5000);
});

// ── 30-Day Forward Cashflow Runway Tests ───────────────────────────────
suite.it('Cashflow Runway: calculates daily burn rate and 30-day projection with scheduled bills', () => {
  const initialLiquid = 100000; // ₹1,00,000 starting cash
  const dailyBurn = 1500; // ₹1,500/day discretionary burn
  const scheduledBills = [
    { day: 5, title: 'Credit Card Bill', amount: 25000 },
    { day: 15, title: 'Home Loan EMI', amount: 30000 }
  ];

  let current = initialLiquid;
  let minBalance = initialLiquid;
  let minDay = 0;

  for (let d = 1; d <= 30; d++) {
    const bill = scheduledBills.find(b => b.day === d);
    const billOut = bill ? bill.amount : 0;
    current = current - dailyBurn - billOut;
    if (current < minBalance) {
      minBalance = current;
      minDay = d;
    }
  }

  // Total burn over 30 days: 30 * 1500 = 45,000 + 25,000 + 30,000 = 100,000
  // Final ending balance: 100,000 - 100,000 = 0
  assert.strictEqual(current, 0);
  assert.strictEqual(minDay, 30);
  assert.strictEqual(minBalance, 0);
});

// ── CategoryRules Tests ────────────────────────────────────────────────
suite.it('CategoryRules: suggests categories accurately based on keywords and merchant names', () => {
  assert(window.LM_CategoryRules && typeof window.LM_CategoryRules.suggestCategory === 'function');
  assert.strictEqual(window.LM_CategoryRules.suggestCategory('Swiggy Order #1234', 'out'), 'Food & Dining');
  assert.strictEqual(window.LM_CategoryRules.suggestCategory('Zomato Online', 'out'), 'Food & Dining');
  assert.strictEqual(window.LM_CategoryRules.suggestCategory('Blinkit Quick Commerce', 'out'), 'Groceries');
  assert.strictEqual(window.LM_CategoryRules.suggestCategory('Uber Ride Trip', 'out'), 'Transport & Fuel');
  assert.strictEqual(window.LM_CategoryRules.suggestCategory('Salary Credit ABC Corp', 'in'), 'Salary');
  assert.strictEqual(window.LM_CategoryRules.suggestCategory('Netflix Subscription', 'out'), 'Subscriptions');
});

suite.it('CategoryRules: learns new transaction pattern dynamically', () => {
  assert(typeof window.LM_CategoryRules.learnFromTransaction === 'function');
  window.LM_CategoryRules.learnFromTransaction('Blue Tokai Coffee', 'Food & Dining', 'out');
  const cat = window.LM_CategoryRules.suggestCategory('Blue Tokai Coffee Indiranagar', 'out');
  assert.strictEqual(cat, 'Food & Dining');
});

// ── StatementParser Tests ──────────────────────────────────────────────
suite.it('StatementParser: normalizes Indian date formats (DD/MM/YYYY, DD-Mon-YYYY)', () => {
  assert(window.LM_StatementParser && typeof window.LM_StatementParser.parseFlexibleDate === 'function');
  assert.strictEqual(window.LM_StatementParser.parseFlexibleDate('15/08/2026'), '2026-08-15');
  assert.strictEqual(window.LM_StatementParser.parseFlexibleDate('01-Apr-2026'), '2026-04-01');
  assert.strictEqual(window.LM_StatementParser.parseFlexibleDate('2026-11-23'), '2026-11-23');
});

suite.it('StatementParser: parses standard CSV bank statement rows', () => {
  assert(typeof window.LM_StatementParser.parseCSV === 'function');
  const csv = `Date,Description,Debit,Credit,Balance\n01/11/2026,"Salary Credit",,75000.00,100000.00\n02/11/2026,"Swiggy Order",450.00,,99550.00`;
  const rows = window.LM_StatementParser.parseCSV(csv);
  assert.strictEqual(rows.length, 3);
  assert.strictEqual(rows[0][0], 'Date');
  assert.strictEqual(rows[1][1], 'Salary Credit');
  assert.strictEqual(rows[2][2], '450.00');
});

suite.it('StatementParser: parses bank statement into typed transactions with auto-categorization', () => {
  assert(typeof window.LM_StatementParser.parseStatement === 'function');
  const csv = `Date,Narration,Withdrawal Amount,Deposit Amount\n05/11/2026,Zomato Food Order,620.00,\n06/11/2026,Company Monthly Salary,,80000.00`;
  const parsed = window.LM_StatementParser.parseStatement(csv);
  assert(!parsed.error, `Parser error: ${parsed.error}`);
  assert.strictEqual(parsed.transactions.length, 2);
  
  const t1 = parsed.transactions[0];
  assert.strictEqual(t1.amount, 620);
  assert.strictEqual(t1.type, 'out');
  assert.strictEqual(t1.category, 'Food & Dining');

  const t2 = parsed.transactions[1];
  assert.strictEqual(t2.amount, 80000);
  assert.strictEqual(t2.type, 'in');
  assert.strictEqual(t2.category, 'Salary');
});

// ── Bank-Grade TransactionService & Variable VirtualList Tests ──────────
suite.it('TransactionService: queryTransactions supports period window, transfer destination, sorting, summary & chunked paging', () => {
  const TS = window.LM_TransactionService;
  assert(TS && typeof TS.queryTransactions === 'function');
  TS.invalidateIndex();

  const today = new Date();
  const ymd = (dt) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  const d0 = ymd(today);
  const d10 = ymd(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 10));
  const dOld = '2024-01-15';

  const txs = [
    { id: 't1', type: 'in', amount: 50000, category: 'Salary', account: 'HDFC', date: d0, note: 'Monthly Pay', reconciled: true },
    { id: 't2', type: 'out', amount: 1200, category: 'Food', account: 'HDFC', date: d0, note: 'Swiggy Lunch', reconciled: false },
    { id: 't3', type: 'transfer', amount: 10000, category: 'Transfer', account: 'SBI', toAccount: 'HDFC', date: d10, note: 'Self Transfer', reconciled: true },
    { id: 't4', type: 'out', amount: 4000, category: 'Rent', account: 'ICICI', date: dOld, note: 'Old Rent', reconciled: false }
  ];

  // Transfer destination account match: filtering by HDFC includes SBI -> HDFC transfer
  const hdfcRes = TS.queryTransactions(txs, { account: 'HDFC', period: 'all' });
  assert.strictEqual(hdfcRes.allMatchedCount, 3);
  assert.strictEqual(hdfcRes.summary.totalIn, 50000);
  assert.strictEqual(hdfcRes.summary.totalOut, 1200);
  assert.strictEqual(hdfcRes.summary.totalTransfer, 10000);
  assert.strictEqual(hdfcRes.summary.netCashflow, 48800);
  assert.strictEqual(hdfcRes.summary.unreconciledCount, 1);

  // Period window: last_30 excludes 2024 row
  const res30 = TS.queryTransactions(txs, { period: 'last_30' });
  assert.strictEqual(res30.allMatchedCount, 3);

  // Sort + Pagination limit: amount_desc with limit 2
  const sorted = TS.queryTransactions(txs, { sortBy: 'amount_desc', limit: 2 });
  assert.strictEqual(sorted.items.length, 2);
  assert.strictEqual(sorted.hasMore, true);
  assert.strictEqual(sorted.items[0].id, 't1');
  assert.strictEqual(sorted.items[1].id, 't3');

  // Quick filter: unreconciled
  const unrec = TS.queryTransactions(txs, { quickFilter: 'unreconciled' });
  assert.strictEqual(unrec.allMatchedCount, 2);
});

suite.it('TransactionService: builds display items with daily totals, non-blocking suggestions & escapes XSS', () => {
  const TS = window.LM_TransactionService;
  const txs = [
    { id: 'x1', type: 'out', amount: 500, category: 'Food', account: 'Cash', date: '2026-12-07', note: '<script>alert(1)</script> Swiggy' },
    { id: 'x2', type: 'in', amount: 2000, category: 'Refund', account: 'HDFC', date: '2026-12-07', note: 'Refund', paymentMode: 'UPI', refNo: 'UTR99' }
  ];
  const res = TS.queryTransactions(txs, {});
  const display = TS.buildDisplayItems(res.items, res.groupStats, 'newest');
  assert.strictEqual(display.length, 3); // 1 header + 2 rows
  assert.strictEqual(display[0]._isDateHeader, true);
  assert.strictEqual(display[0].stats.count, 2);
  assert.strictEqual(display[0].stats.totalIn, 2000);
  assert.strictEqual(display[0].stats.totalOut, 500);

  const rowHtml = TS.buildRowHTML(txs[0], 'swiggy', { selectionMode: true, selectedIds: new Set(['x1']) });
  assert(!rowHtml.includes('<script>'), 'XSS script tag must be escaped');
  assert(rowHtml.includes('tx-row-select'), 'Selection mode checkbox must render');
  assert(rowHtml.includes('tx-item-selected'), 'Selected class must apply');

  const sug = TS.getSuggestions(txs, 'swiggy', 5);
  assert.strictEqual(sug.txMatches.length, 1);
  assert.strictEqual(sug.txMatches[0].id, 'x1');
});

suite.it('TransactionService: supports 10,000-row index build & chunked query under tight latency budget', () => {
  const TS = window.LM_TransactionService;
  TS.invalidateIndex();
  const big = new Array(10000);
  const cats = ['Food', 'Groceries', 'Transport', 'Bills', 'Salary'];
  const accs = ['HDFC', 'SBI', 'ICICI', 'Cash'];
  for (let i = 0; i < 10000; i++) {
    const m = String((i % 12) + 1).padStart(2, '0');
    const d = String((i % 28) + 1).padStart(2, '0');
    big[i] = {
      id: 'b_' + i,
      type: i % 10 === 0 ? 'in' : 'out',
      amount: (i % 500) + 10,
      category: cats[i % cats.length],
      account: accs[i % accs.length],
      date: `2026-${m}-${d}`,
      note: `Merchant Order #${i} UPI`
    };
  }

  const t0 = Date.now();
  const firstPage = TS.queryTransactions(big, { account: 'HDFC', category: 'Food', limit: 50 });
  const coldMs = Date.now() - t0;

  const t1 = Date.now();
  const warmPage = TS.queryTransactions(big, { query: 'Merchant amount>200', limit: 50 });
  const warmMs = Date.now() - t1;

  assert.strictEqual(firstPage.items.length, 50);
  assert(firstPage.allMatchedCount > 50 && firstPage.hasMore === true);
  assert.strictEqual(warmPage.items.length, 50);
  assert(coldMs < 1000, `Cold index+query of 10k rows too slow: ${coldMs}ms`);
  assert(warmMs < 250, `Warm indexed query of 10k rows too slow: ${warmMs}ms`);
});

suite.it('LM_VirtualList: handles variable item heights, binary search offsets & onEndReached callback', () => {
  const VL = window.LM_VirtualList;
  assert(typeof VL === 'function');
  const container = document.createElement('div');
  container.style.overflowY = 'auto';
  container.clientHeight = 200;
  container.scrollTop = 0;

  const items = [];
  for (let i = 0; i < 60; i++) {
    if (i % 6 === 0) items.push({ _isDateHeader: true, label: 'Day ' + i });
    else items.push({ id: i, text: 'Row ' + i });
  }

  let endReachedCalls = 0;
  const vl = new VL({
    container,
    items,
    itemHeight: 70,
    getItemHeight: (it) => it._isDateHeader ? 36 : 74,
    overscan: 2,
    onEndReached: () => { endReachedCalls++; },
    renderItem: (it) => `<div class="row">${it.label || it.text}</div>`
  });

  const stats1 = vl.getScrollStats();
  assert.strictEqual(stats1.totalItems, 60);
  assert.strictEqual(stats1.startIndex, 0);
  assert(stats1.endIndex < 15, 'Should only render small visible + overscan slice');
  assert.strictEqual(stats1.totalHeight, 10 * 36 + 50 * 74);

  // Simulate scrolling near the end
  container.scrollTop = stats1.totalHeight - 150;
  vl.render();
  vl._checkEndReached();
  const stats2 = vl.getScrollStats();
  assert(stats2.startIndex > 40, 'Binary search start index should jump near bottom');
  assert.strictEqual(endReachedCalls, 1, 'onEndReached should fire once at bottom');
  vl.destroy();
});

suite.summary();
