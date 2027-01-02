/**
 * LedgerMate – DebtOptimizer.js
 * ─────────────────────────────────────────────────────────────
 * Interactive Debt Snowball vs. Avalanche Payoff Simulator
 * Calculates optimal payoff schedule, months saved, and total interest saved.
 * Exposes: window.LM_DebtOptimizer
 * ─────────────────────────────────────────────────────────────
 */
(function () {
  'use strict';

  function getActiveDebts() {
    var rawLoans = (window.state && window.state.loans) ? window.state.loans : [];
    var emiLoans = (window.state && window.state.emi_loans) ? window.state.emi_loans : [];

    var debts = [];

    rawLoans.forEach(function (l, idx) {
      if (!l || l.collected === true || l.type === 'given') return;
      var bal = parseFloat(l.balance ?? l.amount) || 0;
      if (typeof window !== 'undefined' && typeof window.getLoanFinancialDetails === 'function') {
        var fin = window.getLoanFinancialDetails(l);
        if (fin.isSettled || fin.totalBalance <= 0) return;
        bal = fin.totalBalance;
      } else if (Array.isArray(l.repayments) && l.repayments.length) {
        var rep = l.repayments.reduce(function (s, r) { return s + (parseFloat(r.amount) || 0); }, 0);
        bal = Math.max(0, bal - rep);
      }
      if (bal > 0) {
        debts.push({
          id: 'loan_' + (l.id || idx),
          name: l.person || l.name || 'Personal Loan',
          balance: bal,
          rate: parseFloat(l.interestRate ?? l.rate) || 10,
          minPayment: parseFloat(l.minPayment || l.monthlyPayment || l.monthlyEmi) || Math.max(500, bal * 0.03)
        });
      }
    });

    emiLoans.forEach(function (e, idx) {
      if (!e) return;
      var bal = parseFloat(e.outstanding ?? e.remainingAmount ?? e.principal) || 0;
      if (bal > 0) {
        var rate = parseFloat(e.interestRate ?? e.annualRate ?? e.rate);
        debts.push({
          id: 'emi_' + (e.id || idx),
          name: e.loanName || e.name || 'EMI Loan',
          balance: bal,
          rate: Number.isFinite(rate) ? rate : 12,
          minPayment: parseFloat(e.monthlyEmi || e.emiAmount || e.emi) || (bal * 0.04)
        });
      }
    });

    var cards = (window.LM_CreditCardsService && typeof window.LM_CreditCardsService.getAllCards === 'function')
      ? window.LM_CreditCardsService.getAllCards()
      : ((window.state && Array.isArray(window.state.credit_cards)) ? window.state.credit_cards : []);
    cards.forEach(function (c, idx) {
      if (!c || c.is_active === false) return;
      var bal = parseFloat(c.current_due ?? c.outstandingBalance ?? c.totalDue) || 0;
      if (bal > 0) {
        var apr = parseFloat(c.apr ?? c.interestRate) || 36;
        var minDue = parseFloat(c.minimum_due) || Math.max(500, Math.round(bal * 0.05));
        debts.push({
          id: 'cc_' + (c.id || idx),
          name: ((c.bank_name ? c.bank_name + ' ' : '') + (c.card_name || c.name || 'Credit Card')).trim(),
          balance: bal,
          rate: apr,
          minPayment: minDue
        });
      }
    });

    if (!debts.length) {
      // Demo defaults
      return [
        { id: 'd1', name: 'Credit Card Balance', balance: 45000, rate: 36, minPayment: 2500 },
        { id: 'd2', name: 'Personal Loan', balance: 120000, rate: 14.5, minPayment: 4200 },
        { id: 'd3', name: 'Car Loan', balance: 280000, rate: 9.2, minPayment: 6800 }
      ];
    }

    return debts;
  }

  // Simulate payoff timeline using specified strategy
  function simulatePayoff(debts, extraMonthlyPayment, strategy) {
    // Clone debts
    var list = debts.map(d => ({
      id: d.id,
      name: d.name,
      balance: d.balance,
      rate: d.rate,
      minPayment: d.minPayment,
      monthlyRate: (d.rate / 100) / 12,
      totalInterest: 0,
      paidOffMonth: 0
    }));

    // Strategy sorting
    if (strategy === 'snowball') {
      // Lowest balance first
      list.sort((a, b) => a.balance - b.balance);
    } else if (strategy === 'avalanche') {
      // Highest interest rate first
      list.sort((a, b) => b.rate - a.rate);
    }

    var month = 0;
    var maxMonths = 360; // 30 yr cap
    var totalInterestAll = 0;
    var monthlySchedule = [];

    while (list.some(d => d.balance > 0.5) && month < maxMonths) {
      month++;

      // Roll freed-up minimum payments from previously paid-off debts into this month's extra budget
      var freedMinimums = 0;
      list.forEach(function (d) {
        if (d.paidOffMonth > 0 && d.paidOffMonth < month) {
          freedMinimums += d.minPayment;
        }
      });
      var availableExtra = Math.max(0, Number(extraMonthlyPayment || 0)) + freedMinimums;

      // 1. Apply monthly interest & pay minimums
      list.forEach(function (d) {
        if (d.balance <= 0) return;
        var interest = d.balance * d.monthlyRate;
        d.totalInterest += interest;
        totalInterestAll += interest;
        d.balance += interest;

        var payment = Math.min(d.balance, d.minPayment);
        d.balance -= payment;
        if (d.balance <= 0.5 && d.paidOffMonth === 0) {
          d.paidOffMonth = month;
          d.balance = 0;
        }
      });

      // 2. Waterfall extra payment + rolled-over minimums across prioritized active debts
      for (var ti = 0; ti < list.length && availableExtra > 0.01; ti++) {
        var target = list[ti];
        if (!target || target.balance <= 0) continue;
        var extraPay = Math.min(target.balance, availableExtra);
        target.balance -= extraPay;
        availableExtra -= extraPay;
        if (target.balance <= 0.5 && target.paidOffMonth === 0) {
          target.paidOffMonth = month;
          target.balance = 0;
        }
      }
    }

    return {
      strategy: strategy,
      totalMonths: month,
      totalInterest: totalInterestAll,
      debtResults: list
    };
  }

  function showSimulatorModal() {
    var existing = document.getElementById('lm-debt-modal');
    if (existing) existing.remove();

    var debts = getActiveDebts();
    var extraPayment = 5000;
    var pageHost = document.getElementById('debtOptimizerPageContent');
    var isPageMode = !!(pageHost && typeof window.LM_mountToolPage === 'function');

    var modal = isPageMode ? pageHost : document.createElement('div');
    if (!isPageMode) {
      modal.id = 'lm-debt-modal';
      modal.className = 'modal-overlay show';
      modal.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,.8);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px;backdrop-filter:blur(4px);';
    }

    function renderUI() {
      var snowball = simulatePayoff(debts, extraPayment, 'snowball');
      var avalanche = simulatePayoff(debts, extraPayment, 'avalanche');
      var baseline = simulatePayoff(debts, 0, 'snowball');

      var interestSaved = baseline.totalInterest - avalanche.totalInterest;
      var monthsSaved = baseline.totalMonths - avalanche.totalMonths;

      var fmt = (v) => '₹' + Math.round(v).toLocaleString('en-IN');
      var esc = (s) => (typeof window !== 'undefined' && typeof window.escapeHtml === 'function')
        ? window.escapeHtml(s)
        : String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

      var markup = `
        <div class="${isPageMode ? 'lm-tool-page-wrap' : ''}" style="${isPageMode ? '' : 'background:var(--lm-m3-surface);border:1px solid var(--lm-m3-divider);border-radius:16px;max-width:760px;width:100%;max-height:88vh;display:flex;flex-direction:column;color:var(--text);'}">
          <div class="${isPageMode ? 'lm-tool-top-head' : ''}" style="${isPageMode ? '' : 'padding:16px 20px;border-bottom:1px solid var(--lm-m3-divider);display:flex;justify-content:space-between;align-items:center;'}">
            <div>
              <h3 class="lm-tool-title">🎯 Debt Payoff Optimizer</h3>
              <p class="lm-tool-sub">Compare Debt Snowball vs. Debt Avalanche strategies to eliminate debt faster.</p>
            </div>
            ${isPageMode ? '' : '<button id="lm-debt-close" style="background:none;border:none;color:var(--text-3);font-size:22px;cursor:pointer;">&times;</button>'}
          </div>

          <!-- Controls -->
          <div class="${isPageMode ? 'lm-tool-card' : ''}" style="${isPageMode ? 'display:flex;align-items:center;gap:14px;flex-wrap:wrap;' : 'padding:14px 20px;border-bottom:1px solid var(--lm-m3-divider);display:flex;align-items:center;gap:14px;flex-wrap:wrap;'}">
            <label style="font-size:13px;font-weight:700;color:var(--text);">Extra Monthly Contribution:</label>
            <div style="display:flex;align-items:center;gap:10px;flex:1;min-width:200px;">
              <input type="range" id="lm-debt-slider" min="0" max="50000" step="1000" value="${extraPayment}" style="flex:1;max-width:260px;cursor:pointer;accent-color:var(--lm-cobalt,#0f5ce8);"/>
              <strong id="lm-debt-extra-val" style="color:#0d9488;font-size:13.5px;white-space:nowrap;">${fmt(extraPayment)}/mo</strong>
            </div>
          </div>

          <!-- Comparison Cards -->
          <div class="lm-tool-kpi-grid" style="${isPageMode ? '' : 'padding:16px 20px;'}">
            <div class="lm-tool-kpi" style="border-color:rgba(15,92,232,0.35);">
              <div style="font-size:11px;font-weight:800;color:var(--lm-cobalt,#0f5ce8);letter-spacing:0.4px;">❄️ DEBT SNOWBALL</div>
              <div style="font-size:11px;color:var(--text-3);margin-top:2px;">Lowest balance first (Behavioral wins)</div>
              <div style="margin-top:10px;">
                <div style="font-size:20px;font-weight:800;color:var(--text);">${snowball.totalMonths} months</div>
                <div style="font-size:11.5px;color:var(--text-2);margin-top:2px;">Total Interest: <strong style="color:#e11d48;">${fmt(snowball.totalInterest)}</strong></div>
              </div>
            </div>

            <div class="lm-tool-kpi" style="border-color:rgba(16,185,129,0.4);">
              <div style="font-size:11px;font-weight:800;color:#0d9488;letter-spacing:0.4px;">⚡ DEBT AVALANCHE (Optimal)</div>
              <div style="font-size:11px;color:var(--text-3);margin-top:2px;">Highest interest rate first (Saves most money)</div>
              <div style="margin-top:10px;">
                <div style="font-size:20px;font-weight:800;color:var(--text);">${avalanche.totalMonths} months</div>
                <div style="font-size:11.5px;color:var(--text-2);margin-top:2px;">Total Interest: <strong style="color:#059669;">${fmt(avalanche.totalInterest)}</strong></div>
              </div>
            </div>
          </div>

          <div style="padding:12px 14px;background:rgba(16,185,129,0.1);border:1px solid rgba(16,185,129,0.3);border-radius:12px;font-size:12.5px;color:#059669;line-height:1.45;${isPageMode ? '' : 'margin:0 20px;'}">
            🎉 By contributing <strong>${fmt(extraPayment)}/mo extra</strong> with Avalanche, you become debt-free <strong>${monthsSaved} months earlier</strong> and save <strong>${fmt(interestSaved)}</strong> in interest!
          </div>

          <div class="${isPageMode ? 'lm-tool-card' : ''}" style="${isPageMode ? '' : 'flex:1;overflow-y:auto;padding:14px 20px;'}">
            <h4 style="font-size:13px;font-weight:800;margin:0 0 10px;color:var(--text);">Your Active Debt Portfolio (${debts.length})</h4>
            <div style="display:flex;flex-direction:column;gap:8px;">
              ${debts.map(d => `
                <div class="lm-tool-card-muted" style="display:flex;justify-content:space-between;align-items:center;font-size:12px;flex-wrap:wrap;gap:6px;">
                  <div>
                    <strong style="color:var(--text);">${esc(d.name)}</strong>
                    <div style="font-size:11px;color:var(--text-3);margin-top:2px;">Interest: ${d.rate}% p.a. · Min: ${fmt(d.minPayment)}/mo</div>
                  </div>
                  <div style="font-weight:800;color:#e11d48;font-size:13px;">${fmt(d.balance)}</div>
                </div>
              `).join('') || '<div style="text-align:center;color:var(--text-3);font-size:12.5px;padding:12px;">No active loans or credit card debt detected.</div>'}
            </div>
          </div>
        </div>
      `;

      if (isPageMode) {
        window.LM_mountToolPage('debt-optimizer', modal, markup, {
          title: 'Debt Optimizer',
          sub: 'Snowball vs Avalanche engine',
          subpage: true
        });
      } else {
        modal.innerHTML = markup;
        if (!modal.parentElement) document.body.appendChild(modal);
      }
      var closeBtn = document.getElementById('lm-debt-close');
      if (closeBtn) closeBtn.onclick = () => modal.remove();

      var slider = document.getElementById('lm-debt-slider');
      slider.oninput = function () {
        extraPayment = parseFloat(this.value) || 0;
        document.getElementById('lm-debt-extra-val').textContent = fmt(extraPayment) + '/mo';
      };
      slider.onchange = function () {
        renderUI();
      };
    }

    renderUI();
  }

  window.LM_DebtOptimizer = {
    simulate: simulatePayoff,
    simulatePayoff: simulatePayoff,
    showModal: showSimulatorModal,
    showSimulatorModal: showSimulatorModal,
    getActiveDebts: getActiveDebts
  };

  console.log('[LM] DebtOptimizer module initialized.');
})();
