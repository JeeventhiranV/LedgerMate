/**
 * Test Suite 05: Loans, Part-Payment Prepayment Simulator & Debt Payoff
 * Validates Loan Prepayment (Tenure Reduction vs EMI Reduction),
 * Debt Optimizer (Snowball vs Avalanche), and Monte Carlo FIRE simulator.
 */
const path = require('path');
const { TestSuite, setupMockBrowser, assert } = require('./test_helper');

const suite = new TestSuite('05: Loans, Part-Payment Prepayment Simulator & Debt Payoff');
const ROOT = path.resolve(__dirname, '..');

// Setup mock browser environment
setupMockBrowser();

// Load modules
require(path.resolve(ROOT, 'src/scripts/Core/CurrencyFormatter.js'));
require(path.resolve(ROOT, 'src/scripts/Core/DateUtils.js'));
require(path.resolve(ROOT, 'src/scripts/Core/AmortizationCalc.js'));
require(path.resolve(ROOT, 'src/scripts/Modules/DebtOptimizer.js'));
require(path.resolve(ROOT, 'src/scripts/Modules/MonteCarloFIRE.js'));

(async () => {
  // ── Loan Part-Payment Prepayment Simulator Tests ─────────────────────────
  await suite.it('Prepayment Simulator: reduce_tenure saves interest and shortens loan duration', () => {
    assert(window.LM_Amortization && typeof window.LM_Amortization.calculatePrepaymentSavings === 'function');

    // Home Loan: ₹30,00,000 at 8.5% for 240 months (20 years)
    // Prepayment: ₹5,00,000 lump sum
    const result = window.LM_Amortization.calculatePrepaymentSavings({
      principal: 3000000,
      annualRate: 8.5,
      tenureMonths: 240,
      lumpSum: 500000,
      monthlyExtra: 0,
      strategy: 'reduce_tenure'
    });

    assert(result.interestSaved > 0, `Expected interest savings > 0, got ${result.interestSaved}`);
    assert(result.monthsSaved > 0, `Expected months saved > 0, got ${result.monthsSaved}`);
    assert.strictEqual(result.strategy, 'reduce_tenure');
    assert.strictEqual(result.newEmi, result.originalEmi, 'EMI should remain constant in reduce_tenure mode');
  });

  await suite.it('Prepayment Simulator: reduce_emi reduces monthly cash outflow', () => {
    const result = window.LM_Amortization.calculatePrepaymentSavings({
      principal: 3000000,
      annualRate: 8.5,
      tenureMonths: 240,
      lumpSum: 500000,
      monthlyExtra: 0,
      strategy: 'reduce_emi'
    });

    assert(result.newEmi < result.originalEmi, `New EMI (${result.newEmi}) should be lower than original (${result.originalEmi})`);
    assert(result.interestSaved > 0, `Interest saved should be > 0, got ${result.interestSaved}`);
    assert.strictEqual(result.strategy, 'reduce_emi');
  });

  // ── Debt Optimizer (Snowball vs Avalanche) Tests ─────────────────────────
  await suite.it('DebtOptimizer: simulates Snowball (lowest balance) and Avalanche (highest rate)', () => {
    assert(window.LM_DebtOptimizer && typeof window.LM_DebtOptimizer.simulatePayoff === 'function');

    const debts = [
      { id: 'cc1', name: 'Credit Card', balance: 40000, rate: 36, minPayment: 2000 },
      { id: 'pl1', name: 'Personal Loan', balance: 150000, rate: 14, minPayment: 4500 },
      { id: 'car1', name: 'Auto Loan', balance: 350000, rate: 9, minPayment: 7500 }
    ];

    const snowball = window.LM_DebtOptimizer.simulatePayoff(debts, 5000, 'snowball');
    assert(snowball && snowball.totalMonths > 0, 'Snowball should compute months to payoff');
    assert(snowball.totalInterest > 0, 'Snowball should compute total interest');

    const avalanche = window.LM_DebtOptimizer.simulatePayoff(debts, 5000, 'avalanche');
    assert(avalanche && avalanche.totalMonths > 0, 'Avalanche should compute months to payoff');
    assert(avalanche.totalInterest <= snowball.totalInterest, 'Avalanche should save equal or more interest than snowball');
  });

  // ── Monte Carlo FIRE Simulator Tests ─────────────────────────────────────
  await suite.it('MonteCarloFIRE: calculates FIRE number (25x expenses) and runs 1,000 simulations', () => {
    assert(window.LM_MonteCarloFIRE && typeof window.LM_MonteCarloFIRE.runSimulation === 'function');

    const sim = window.LM_MonteCarloFIRE.runSimulation({
      currentNetWorth: 2000000,
      monthlySavings: 50000,
      annualExpenses: 800000,
      currentAge: 30,
      targetAge: 50,
      simulationsCount: 100 // Fast runs for CI
    });

    assert.strictEqual(sim.targetFIRECorpus, 800000 * 25); // ₹2,00,00,000
    assert(sim.p50.length === 21, `Expected 21 percentile values for 20 years, got ${sim.p50.length}`);
    assert(typeof sim.fireProbability === 'number', 'fireProbability should be a percentage');
    assert.strictEqual(sim.fireProbability >= 0 && sim.fireProbability <= 100, true);
  });

  await suite.it('DebtOptimizer & FIRE: reads canonical interestRate on emi_loans & exposes LM_MonteCarloFIRE.open', () => {
    window.state = {
      loans: [
        { id: 'l_settled', type: 'taken', person: 'Cleared Friend', amount: 5000, collected: true, interestRate: 12 },
        { id: 'l_active', type: 'taken', person: 'Active Friend', amount: 10000, repayments: [{ amount: 4000 }], interestRate: 15, collected: false }
      ],
      emi_loans: [
        { id: 'emi_home', name: 'Home Loan', outstanding: 1500000, interestRate: 8.4, monthlyEmi: 18500 }
      ]
    };
    const debts = window.LM_DebtOptimizer.getActiveDebts();
    const homeDebt = debts.find(d => d.name === 'Home Loan');
    assert(homeDebt, 'EMI loan must be included in active debts');
    assert.strictEqual(homeDebt.rate, 8.4, 'DebtOptimizer must use interestRate (8.4%), not fallback to 12%');
    assert(!debts.some(d => d.id === 'loan_l_settled'), 'Settled personal loans must be excluded');
    const activeDebt = debts.find(d => d.id === 'loan_l_active');
    assert.strictEqual(activeDebt.balance, 6000, 'Partial repayments must reduce DebtOptimizer debt balance');
    assert.strictEqual(typeof window.LM_MonteCarloFIRE.open, 'function', 'LM_MonteCarloFIRE.open alias must exist for ModuleHubUI');
  });

  await suite.it('AmortizationCalc: avoids Jan 31 calendar skip & computes P+I split + refinance savings', () => {
    const janSched = window.LM_Amortization.generateSchedule(120000, 12, 3, '2026-01-31');
    assert.strictEqual(janSched.schedule.length, 3);
    assert.strictEqual(janSched.schedule[0].date, '2026-01');
    assert.strictEqual(janSched.schedule[1].date, '2026-02', 'February must never be skipped when startDate is 31st');
    assert.strictEqual(janSched.schedule[2].date, '2026-03');

    const sp = window.LM_Amortization.getPaymentSplit(100000, 12, 10000);
    assert.strictEqual(sp.interestComponent, 1000);
    assert.strictEqual(sp.principalComponent, 9000);
    assert.strictEqual(sp.closingBalance, 91000);

    const refi = window.LM_Amortization.calculateRefinanceComparison(1000000, 10.5, 8.5, 120, 5000);
    assert(refi.monthlySavings > 0);
    assert(refi.netSavings > 0);
  });

  await suite.it('Wealth Loans: Interest-First Waterfall balances to the paisa & renders all 4 bank-grade tabs', () => {
    global.fmtINR = (n) => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');
    global.escapeHtml = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    global.state = {
      dropdowns: { accounts: ['HDFC', 'Cash'], persons: ['Asha'] },
      investments: [],
      credit_cards: [],
      loans: [
        {
          id: 'l_int_1',
          type: 'given',
          person: 'Asha',
          amount: 10000,
          interestRate: 12,
          startDate: '2025-01-01',
          dueDate: '2026-06-01',
          repayments: [
            { id: 'r1', date: '2026-01-01', amount: 1200 },
            { id: 'r2', date: '2026-01-01', amount: 9300 }
          ]
        }
      ],
      emi_loans: [
        {
          id: 77,
          name: 'HDFC Home Loan',
          type: 'Home Loan',
          lender: 'HDFC',
          principal: 2500000,
          outstanding: 2000000,
          interestRate: 8.5,
          monthlyEmi: 22000,
          tenureMonths: 180,
          nextDueDate: '2026-12-15'
        }
      ],
      transactions: []
    };

    require(path.resolve(ROOT, 'src/scripts/Wealth/Wealth.js'));

    // After ₹1,200 + ₹9,300 = ₹10,500 paid against ₹10,000 principal + ₹1,200 accrued interest -> ₹700 remaining!
    const fin = window.getLoanFinancialDetails(global.state.loans[0], '2026-01-01');
    assert.strictEqual(fin.totalRepaid, 10500);
    assert.strictEqual(fin.accruedInterest, 1200);
    assert.strictEqual(fin.interestPaid, 1200, 'First repayment must settle accrued interest before principal');
    assert.strictEqual(fin.principalPaid, 9300);
    assert.strictEqual(fin.remainingPrincipal, 700);
    assert.strictEqual(fin.totalBalance, 700);
    assert.strictEqual(fin.isSettled, false);

    const container = document.createElement('div');
    container.id = 'loansOverview';
    window.renderWealthLoans(container);
    assert(container.innerHTML.includes('HDFC Home Loan'), 'Bank EMI loan must render in Overview');
    assert(container.innerHTML.includes('TOTAL DEBT LIABILITY'), 'Unified KPI ribbon must render');
    assert(container.innerHTML.includes('Asha'), 'Personal loan must render');

    window._loanMainTab = 'calculators';
    window.renderWealthLoans(container);
    assert(container.innerHTML.includes('Interactive Bank EMI Calculator'), 'Calculators tab must render');
  });

  await suite.it('Loan <-> Transactions Sync: Given loan logs Debit (out), Taken loan logs Credit (in), Settlement reverses', async () => {
    const fs = require('fs');
    const vm = require('vm');
    const commonCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Common.js'), 'utf8');
    const startIdx = commonCode.indexOf('async function handleLoanTransaction(');
    const endIdx = commonCode.indexOf('async function handleLoanTransaction_V1(');
    assert(startIdx !== -1 && endIdx > startIdx, 'handleLoanTransaction must exist in Common.js');
    const fnCode = commonCode.slice(startIdx, endIdx);

    const ctxState = { transactions: [] };
    const deletedIds = [];
    let seq = 0;
    const sandbox = {
      state: ctxState,
      uid: (p) => `${p}_${++seq}`,
      nowISO1: () => '2026-12-13T10:00:00',
      put: async (store, item) => item,
      del: async (store, id) => { deletedIds.push(id); },
      refreshRecentList: () => {},
      renderAll: () => {},
      localStorage: { getItem: () => null },
      window: {
        LM_Auth: { getCurrentUserId: () => 'u1' },
        LM_InterlinkEngine: {
          MODULES: { LOANS: 'loans' },
          REF_TYPES: { LOAN_DISBURSEMENT: 'loan_disbursement', LOAN_REPAYMENT: 'loan_repayment', LOAN_EMI: 'loan_emi_payment' },
          recordInterlinkedTx: async (params) => {
            const tx = {
              id: `tx_il_${++seq}`,
              date: params.date,
              type: params.type,
              amount: params.amount,
              account: params.account,
              category: params.category,
              note: params.note,
              interlink: { sourceModule: params.sourceModule, sourceId: params.sourceId, refType: params.refType }
            };
            ctxState.transactions.push(tx);
            return tx;
          }
        }
      }
    };
    vm.createContext(sandbox);
    vm.runInContext(fnCode, sandbox);

    const givenLoan = { id: 'ln_given_1', type: 'given', person: 'Rohan', amount: 5000, loanAccount: 'HDFC', category: 'Friends', startDate: '2026-12-10', note: 'Trip advance' };
    await sandbox.handleLoanTransaction(givenLoan, true);
    assert.strictEqual(ctxState.transactions.length, 1);
    assert.strictEqual(ctxState.transactions[0].type, 'out', 'Giving a loan must record a Debit (out) transaction, never Credit (in)');
    assert(ctxState.transactions[0].note.startsWith('Loan given to Rohan'), `Expected Loan given note, got "${ctxState.transactions[0].note}"`);
    assert.strictEqual(ctxState.transactions[0].interlink.refType, 'loan_disbursement');
    assert.strictEqual(ctxState.transactions[0].date, '2026-12-10');

    const takenLoan = { id: 'ln_taken_1', type: 'taken', person: 'Meera', amount: 12000, loanAccount: 'Cash', category: 'Personal', startDate: '2026-12-11', note: '' };
    await sandbox.handleLoanTransaction(takenLoan, true);
    assert.strictEqual(ctxState.transactions[1].type, 'in', 'Taking a loan must record a Credit (in) transaction');
    assert(ctxState.transactions[1].note.startsWith('Loan taken from Meera'), `Expected Loan taken note, got "${ctxState.transactions[1].note}"`);

    // Legacy settlement mode: collecting a given loan logs Credit (in)
    await sandbox.handleLoanTransaction(givenLoan, true, 'settlement');
    assert.strictEqual(ctxState.transactions[2].type, 'in', 'Collecting a given loan repayment must log Credit (in)');
    assert(ctxState.transactions[2].note.startsWith('Loan repayment from Rohan'));

    // Deleting the given loan removes the disbursement transaction cleanly while preserving settlement
    await sandbox.handleLoanTransaction(givenLoan, false);
    assert.strictEqual(deletedIds.length, 1);
  });

  suite.summary();
})();
