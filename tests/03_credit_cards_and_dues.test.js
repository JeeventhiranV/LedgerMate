/**
 * Test Suite 03: Credit Cards, Grace Period Arbitrage, and Unified Dues Timeline
 * Validates CreditCardsService, CardOptimizer, and UnifiedDuesTimeline.
 */
const path = require('path');
const { TestSuite, setupMockBrowser, assert } = require('./test_helper');

const suite = new TestSuite('03: Credit Cards, Grace Period Arbitrage, and Unified Dues Timeline');
const ROOT = path.resolve(__dirname, '..');

// Setup mock browser environment
setupMockBrowser();

// Provide state object on window
window.state = {
  credit_cards: [],
  reminders: [],
  loans: [],
  transactions: []
};

// Load modules
require(path.resolve(ROOT, 'src/scripts/Core/CurrencyFormatter.js'));
require(path.resolve(ROOT, 'src/scripts/Core/DateUtils.js'));
require(path.resolve(ROOT, 'src/scripts/Core/AppBus.js'));
require(path.resolve(ROOT, 'src/scripts/Modules/CreditCards/CreditCardsService.js'));
require(path.resolve(ROOT, 'src/scripts/Modules/CreditCards/CardOptimizer.js'));
require(path.resolve(ROOT, 'src/scripts/Modules/UnifiedDuesTimeline.js'));

(async () => {
  // ── CreditCardsService Tests ───────────────────────────────────────────
  await suite.it('CreditCardsService: initializes and handles addCard and card countdown', async () => {
    assert(window.LM_CreditCardsService, 'CreditCardsService must be exported');
    
    const testCard = {
      id: 'cc_hdfc_regalia',
      card_name: 'Regalia Gold',
      bank_name: 'HDFC Bank',
      credit_limit: 300000,
      current_due: 45000,
      statement_day: 15,
      due_day: 5,
      perks: ['Dining 5X', 'Flights 10X']
    };

    await window.LM_CreditCardsService.addCard(testCard);
    const retrieved = window.LM_CreditCardsService.getCardById('cc_hdfc_regalia');
    assert(retrieved, 'Card should be found by id');
    assert.strictEqual(retrieved.current_due, 45000);
    assert.strictEqual(retrieved.credit_limit, 300000);

    // Check utilization calculation
    const util = (retrieved.current_due / retrieved.credit_limit) * 100;
    assert.strictEqual(util, 15); // 15% utilization (safe threshold)

    // Due countdown check
    const countdown = window.LM_CreditCardsService.getDueCountdown(retrieved);
    assert(countdown.nextDueDate, 'Next due date should be calculated');
    assert(typeof countdown.daysUntilDue === 'number', 'Days until due should be a number');
  });

  await suite.it('CreditCardsService: getPendingCards filters only cards with outstanding dues', async () => {
    const paidCard = {
      id: 'cc_icici_amazon',
      card_name: 'Amazon Pay ICICI',
      bank_name: 'ICICI Bank',
      credit_limit: 150000,
      current_due: 0,
      due_day: 10
    };
    await window.LM_CreditCardsService.addCard(paidCard);

    const pending = window.LM_CreditCardsService.getPendingCards();
    assert(pending.some(c => c.id === 'cc_hdfc_regalia'), 'Card with 45000 due must be in pending');
    assert(!pending.some(c => c.id === 'cc_icici_amazon'), 'Card with 0 due must NOT be in pending');

    const summary = window.LM_CreditCardsService.getPendingSummary();
    assert.strictEqual(summary.pendingCount, 1);
    assert.strictEqual(summary.totalPendingDue, 45000);
  });

  // ── CardOptimizer Tests ────────────────────────────────────────────────
  await suite.it('CardOptimizer: computes interest-free grace days remaining up to 50 days', () => {
    assert(window.LM_CardOptimizer && typeof window.LM_CardOptimizer.calculateRemainingGraceDays === 'function');
    
    // Test grace days calculation
    const graceDays = window.LM_CardOptimizer.calculateRemainingGraceDays(15, 5);
    assert(typeof graceDays === 'number', 'Grace days should be a number');
    assert(graceDays >= 15 && graceDays <= 55, `Grace days ${graceDays} should be in realistic grace range`);
  });

  await suite.it('CardOptimizer: recommends best card for merchant category reward', () => {
    assert(typeof window.LM_CardOptimizer.getBestCardForCategory === 'function');
    
    const cards = [
      {
        id: 'c1',
        card_name: 'HDFC Millennia',
        notes: '5% cashback on Amazon, Flipkart, Myntra, Swiggy, Zomato',
        statement_day: 1,
        due_day: 20
      },
      {
        id: 'c2',
        card_name: 'SBI BPCL Octane',
        notes: '7.25% value back on BPCL fuel petrol pump stations',
        statement_day: 15,
        due_day: 5
      }
    ];

    const bestFood = window.LM_CardOptimizer.getBestCardForCategory('Dining', cards);
    assert(bestFood && bestFood.card, 'Should recommend a card for Dining');
    assert(bestFood.card.card_name.includes('Millennia'), 'Millennia should win for Dining/Swiggy');

    const bestFuel = window.LM_CardOptimizer.getBestCardForCategory('Fuel', cards);
    assert(bestFuel && bestFuel.card, 'Should recommend a card for Fuel');
    assert(bestFuel.card.card_name.includes('BPCL'), 'BPCL Octane should win for Fuel');
  });

  // ── UnifiedDuesTimeline Tests ──────────────────────────────────────────
  await suite.it('UnifiedDuesTimeline: aggregates upcoming dues across credit cards, reminders, and loans', () => {
    assert(window.LM_UnifiedDues && typeof window.LM_UnifiedDues.getUpcomingDues === 'function');
    
    window.state.credit_cards = [
      { id: 'c1', name: 'Axis Bank Atlas', statementDue: 18500, dueDay: 18 }
    ];
    window.state.reminders = [
      { id: 'r1', title: 'Airtel Broadband Fiber', amount: 1179, dueDate: new Date(Date.now() + 3 * 86400000).toISOString(), paid: false }
    ];

    const dues = window.LM_UnifiedDues.getUpcomingDues(30);
    assert(Array.isArray(dues), 'getUpcomingDues must return an array');
    assert(dues.length >= 2, `Expected at least 2 dues, got ${dues.length}`);
    
    const ccDue = dues.find(d => d.type === 'Credit Card');
    const remDue = dues.find(d => d.type.includes('Bill'));
    assert(ccDue && ccDue.amount === 18500, 'CC due should be 18500');
    assert(remDue && remDue.amount === 1179, 'Reminder due should be 1179');
  });

  await suite.it('FinancialReportingEngine: unifies canonical credit_cards, stock_holdings, emi_loans & given loans', () => {
    require(path.resolve(ROOT, 'src/scripts/Core/FinancialReportingEngine.js'));
    window.state = {
      transactions: [{ id: 't1', type: 'in', amount: 100000, account: 'Bank', date: '2026-06-01' }],
      savings: [{ id: 's1', amount: 25000 }],
      stock_holdings: [{ id: 'st1', symbol: 'TCS', quantity: 10, avg_price: 3500 }],
      investments: [],
      credit_cards: [{ id: 'c1', card_name: 'Regalia', current_due: 15000, is_active: true }],
      loans: [{ id: 'l1', type: 'given', pendingAmount: 10000 }],
      emi_loans: [{ id: 'e1', remainingAmount: 20000 }]
    };
    const bs = window.LM_FinancialReporting.generateBalanceSheetReport({ asOfDate: '2026-06-01' });
    assert(bs, 'Balance sheet must be generated');
    assert.strictEqual(bs.liabilities.totalCurrentLiabilities, 15000, 'Canonical current_due must count as CC liability');
    assert.strictEqual(bs.liabilities.totalNonCurrentLiabilities, 20000, 'emi_loans remainingAmount must count as loan liability');
    assert.strictEqual(bs.assets.nonCurrent[0].amount, 35000, 'Canonical stock_holdings must count toward stocks asset');
    assert.strictEqual(bs.assets.totalCurrentAssets, 110000, 'Liquid cash (100000) + given loan receivables (10000) must sum to 110000');
    assert.strictEqual(bs.isBalanced, true, 'Accounting equation A = L + E must hold');
  });

  await suite.it('BestCardEngine: evaluates canonical credit_cards (statement_day, due_day)', () => {
    require(path.resolve(ROOT, 'src/scripts/Modules/BestCardEngine.js'));
    window.state = {
      credit_cards: [
        { id: 'c_std', bank_name: 'HDFC', card_name: 'Millennia', statement_day: 15, due_day: 5, credit_limit: 200000, current_due: 0 }
      ]
    };
    const rec = window.LM_BestCardEngine.getBestCardToday();
    assert(rec && rec.best, 'BestCardEngine must recommend canonical credit card');
    assert.strictEqual(rec.best.nextStatementDay, 15, 'Canonical statement_day must be mapped');
    assert(rec.best.graceDays >= 1 && rec.best.graceDays <= 60, 'Calculated graceDays must be valid');
  });

  await suite.it('CreditCardsService: clamps 31st dates in short months & preserves upcoming schedule when cleared', () => {
    const svc = window.LM_CreditCardsService;
    const card31 = {
      id: 'c_feb_clamp',
      card_name: 'Feb Clamp Card',
      credit_limit: 100000,
      statement_due: 5000,
      current_due: 5000,
      statement_day: 31,
      due_day: 31
    };
    const febRef = new Date(2026, 1, 10); // Feb 10, 2026 (non-leap)
    const stmt = svc.getStatementCountdown(card31, febRef);
    const due = svc.getDueCountdown(card31, febRef);
    assert.strictEqual(stmt.nextStatementDate, '2026-02-28', 'Statement day 31 in Feb must clamp to Feb 28');
    assert.strictEqual(due.nextDueDate, '2026-02-28', 'Due day 31 in Feb must clamp to Feb 28');

    const clearedCard = { id: 'c_cleared', card_name: 'Cleared Card', credit_limit: 100000, current_due: 0, statement_due: 0, statement_day: 15, due_day: 31 };
    const clearedDue = svc.getDueCountdown(clearedCard, febRef);
    assert.strictEqual(clearedDue.isPaid, true, 'Zero balance card must be marked isPaid');
    assert.strictEqual(clearedDue.upcomingDueDate, '2026-02-28', 'Cleared card must still compute upcoming clamped due date');
  });

  await suite.it('CreditCardsService: syncs statement + payment + CIBIL alerts and preserves snooze', async () => {
    const svc = window.LM_CreditCardsService;
    window.state = { credit_cards: [], reminders: [], dropdowns: { accounts: ['HDFC Bank'] } };
    await svc.importData([
      {
        id: 'cc_cibil_test',
        card_name: 'Sapphiro',
        bank_name: 'ICICI',
        credit_limit: 100000,
        statement_due: 42000,
        unbilled_spend: 0,
        current_due: 42000, // 42% utilization >= 30% threshold
        statement_day: 25,
        due_day: 12,
        alert_settings: { statementAlert: true, preStatementUtilAlert: true, utilThresholdPct: 30, alertTime: '09:30' }
      },
      {
        id: 'cc_zero_test',
        card_name: 'Flipkart Axis',
        bank_name: 'Axis',
        credit_limit: 80000,
        statement_due: 0,
        current_due: 0,
        statement_day: 20,
        due_day: 10
      }
    ]);

    const payRem = window.state.reminders.find(r => r.id === 'rem_cc_cc_cibil_test');
    const stmtRemZero = window.state.reminders.find(r => r.id === 'rem_cc_stmt_cc_zero_test');
    const cibilRem = window.state.reminders.find(r => r.id === 'rem_cc_cibil_cc_cibil_test');
    assert(payRem && !payRem.completed, 'Active bill reminder must exist');
    assert(stmtRemZero && !stmtRemZero.completed, 'Statement date reminder must exist even when card balance is 0');
    assert(cibilRem && !cibilRem.completed, 'Pre-statement CIBIL alert must trigger when utilization >= 30%');

    // Simulate user snooze / customization
    payRem.dueDate = '2099-12-30';
    payRem.time = '18:45';
    payRem.userCustomized = true;
    payRem.lastSnoozedAt = new Date().toISOString();
    await svc.syncReminders();
    const afterSync = window.state.reminders.find(r => r.id === 'rem_cc_cc_cibil_test');
    assert.strictEqual(afterSync.dueDate, '2099-12-30', 'syncReminders must preserve user snoozed date');
    assert.strictEqual(afterSync.time, '18:45', 'syncReminders must preserve custom time');
  });

  await suite.it('CreditCardsService: separates unbilled swipes from billed statement due until cycle close', async () => {
    const svc = window.LM_CreditCardsService;
    window.state = { credit_cards: [], reminders: [], transactions: [], dropdowns: { accounts: ['SBI'] } };
    await svc.importData([
      {
        id: 'cc_split_test',
        card_name: 'Cashback SBI',
        bank_name: 'SBI',
        credit_limit: 200000,
        statement_due: 10000,
        unbilled_spend: 0,
        current_due: 10000,
        statement_day: 15,
        due_day: 5
      }
    ]);

    await svc.recordCardSwipe('cc_split_test', 4500, { billed: false });
    let card = svc.getCardById('cc_split_test');
    let brk = svc.getDueBreakdown(card);
    assert.strictEqual(brk.statementDue, 10000, 'Statement due stays 10000 after unbilled swipe');
    assert.strictEqual(brk.unbilledSpend, 4500, 'Unbilled spend increases to 4500');
    assert.strictEqual(card.current_due, 14500, 'Total current_due becomes 14500');
    assert.strictEqual(card.milestone_spent, 4500, 'Milestone spent increments on card swipe');

    await svc.payCardBill({ cardId: 'cc_split_test', amount: 10000, accountId: 'SBI', recordAsTransaction: false });
    card = svc.getCardById('cc_split_test');
    brk = svc.getDueBreakdown(card);
    assert.strictEqual(brk.statementDue, 0, 'Statement due clears to 0 when billed amount paid');
    assert.strictEqual(brk.unbilledSpend, 4500, 'Unbilled spend remains intact until next statement');

    await svc.closeStatementCycle('cc_split_test', 4500);
    card = svc.getCardById('cc_split_test');
    brk = svc.getDueBreakdown(card);
    assert.strictEqual(brk.statementDue, 4500, 'Closing cycle converts unbilled spend into billed statement due');
    assert.strictEqual(brk.unbilledSpend, 0, 'Unbilled spend resets to 0 on cycle close');
  });

  await suite.it('SafeToSpendWidget & UnifiedDuesTimeline: avoid CC double-counting and duplicate reminders', () => {
    require(path.resolve(ROOT, 'src/scripts/Modules/SafeToSpendWidget.js'));
    window.state = {
      transactions: [
        { id: 't_sal', type: 'in', amount: 50000, account: 'HDFC Bank', date: '2026-12-01' },
        { id: 't_cc', type: 'out', amount: 8000, account: 'HDFC Regalia', cardId: 'cc_1', interlink: { sourceModule: 'credit_cards', refType: 'card_swipe' }, date: '2026-12-05' }
      ],
      credit_cards: [
        { id: 'cc_1', bank_name: 'HDFC', card_name: 'Regalia', current_due: 8000, statement_due: 8000, due_day: 25, statement_day: 20, is_active: true }
      ],
      reminders: [
        { id: 'rem_cc_cc_1', cardId: 'cc_1', title: 'Pay Regalia', amount: 8000, dueDate: '2026-12-25', completed: false }
      ],
      loans: [],
      emi_loans: []
    };

    const liq = window.LM_SafeToSpend.calculate();
    assert.strictEqual(liq.liquidCash, 50000, 'Card swipe must NOT subtract from liquid bank cash');
    assert.strictEqual(liq.ccDues, 8000, 'Card liability must be 8000');
    assert.strictEqual(liq.safeToSpend, 42000, 'Safe-To-Spend must be 50000 - 8000 = 42000 (not double-subtracted 34000)');

    const dues = window.LM_UnifiedDues.getUpcomingDues(45);
    const cardBillEntries = dues.filter(d => d.type === 'Credit Card');
    assert.strictEqual(cardBillEntries.length, 1, 'UnifiedDuesTimeline must deduplicate cc_<id> vs rem_cc_<id>');
    assert(dues.some(d => d.type === 'Card Statement'), 'UnifiedDuesTimeline must surface upcoming Card Statement date');
  });

  suite.summary();
})();
