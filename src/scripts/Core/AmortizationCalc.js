/**
 * LedgerMate – AmortizationCalc.js
 * ─────────────────────────────────────────────────────────────
 * Bank-grade Loan Amortization, Part-Payment Prepayment & Refinance Simulator.
 * Computes exact monthly EMI, amortization breakdowns, monthly P+I split,
 * tenure reduction, interest savings, and refinance rate-drop comparison.
 * Exposes: window.LM_Amortization, window.calculateEMI
 * ─────────────────────────────────────────────────────────────
 */
(function () {
  'use strict';

  function calculateEMI(principal, annualRate, tenureMonths) {
    var p = parseFloat(principal) || 0;
    var r = (parseFloat(annualRate) || 0) / 12 / 100;
    var n = parseInt(tenureMonths, 10) || 0;

    if (p <= 0 || n <= 0) return 0;
    if (r === 0) return Number((p / n).toFixed(2));

    var pow = Math.pow(1 + r, n);
    var emi = p * r * pow / (pow - 1);
    return Number(emi.toFixed(2));
  }

  function _resolveStartYM(startDate) {
    var now = new Date();
    var y = now.getFullYear();
    var m = now.getMonth() + 1;
    if (typeof startDate === 'string' && /^\d{4}-\d{2}/.test(startDate)) {
      var sy = parseInt(startDate.slice(0, 4), 10);
      var sm = parseInt(startDate.slice(5, 7), 10);
      if (sy > 1900 && sm >= 1 && sm <= 12) {
        y = sy;
        m = sm;
      }
    }
    return { y: y, m: m };
  }

  function _formatStepYM(startYM, offsetMonths) {
    var totalMonths = (startYM.y * 12 + (startYM.m - 1)) + offsetMonths;
    var y = Math.floor(totalMonths / 12);
    var m = (totalMonths % 12) + 1;
    return y + '-' + (m < 10 ? '0' + m : '' + m);
  }

  function generateSchedule(principal, annualRate, tenureMonths, startDate) {
    var p = parseFloat(principal) || 0;
    var r = (parseFloat(annualRate) || 0) / 12 / 100;
    var n = parseInt(tenureMonths, 10) || 0;
    var emi = calculateEMI(p, annualRate, n);

    var balance = p;
    var schedule = [];
    var totalInterest = 0;
    var startYM = _resolveStartYM(startDate);

    for (var m = 1; m <= n; m++) {
      var interest = balance * r;
      var principalPortion = Math.min(balance, emi - interest);
      if (m === n || balance - principalPortion <= 0.05) {
        principalPortion = balance;
      }
      balance = Math.max(0, balance - principalPortion);
      totalInterest += interest;

      schedule.push({
        month: m,
        date: _formatStepYM(startYM, m - 1),
        emi: Number((principalPortion + interest).toFixed(2)),
        principal: Number(principalPortion.toFixed(2)),
        interest: Number(interest.toFixed(2)),
        balance: Number(balance.toFixed(2))
      });

      if (balance <= 0) break;
    }

    return {
      emi: emi,
      totalPayment: Number((p + totalInterest).toFixed(2)),
      totalInterest: Number(totalInterest.toFixed(2)),
      schedule: schedule
    };
  }

  function getPaymentSplit(outstanding, annualRate, monthlyEmi) {
    var p = Math.max(0, parseFloat(outstanding) || 0);
    var r = (parseFloat(annualRate) || 0) / 12 / 100;
    var emi = Math.max(0, parseFloat(monthlyEmi) || 0);
    if (p <= 0 || emi <= 0) {
      return { interestComponent: 0, principalComponent: 0, closingBalance: p };
    }
    var interest = Number((p * r).toFixed(2));
    var principalPaid = Math.min(p, Math.max(0, Number((emi - interest).toFixed(2))));
    var closingBalance = Number(Math.max(0, p - principalPaid).toFixed(2));
    return {
      interestComponent: interest,
      principalComponent: Number(principalPaid.toFixed(2)),
      closingBalance: closingBalance
    };
  }

  function calculateRefinanceComparison(outstanding, currentRate, newRate, remainingMonths, processingFee = 0) {
    var p = parseFloat(outstanding) || 0;
    var curR = parseFloat(currentRate) || 0;
    var nextR = parseFloat(newRate) || 0;
    var n = parseInt(remainingMonths, 10) || 0;
    var fee = parseFloat(processingFee) || 0;

    if (p <= 0 || n <= 0) {
      return { currentEmi: 0, newEmi: 0, monthlySavings: 0, grossInterestSaved: 0, netSavings: 0 };
    }

    var curSched = generateSchedule(p, curR, n);
    var newSched = generateSchedule(p, nextR, n);
    var grossInterestSaved = Math.max(0, curSched.totalInterest - newSched.totalInterest);
    var netSavings = grossInterestSaved - fee;

    return {
      currentEmi: curSched.emi,
      newEmi: newSched.emi,
      monthlySavings: Number((curSched.emi - newSched.emi).toFixed(2)),
      currentTotalInterest: curSched.totalInterest,
      newTotalInterest: newSched.totalInterest,
      grossInterestSaved: Number(grossInterestSaved.toFixed(2)),
      netSavings: Number(netSavings.toFixed(2))
    };
  }

  function calculatePrepaymentSavings(params) {
    var p = parseFloat(params.principal) || 0;
    var annualRate = parseFloat(params.annualRate) || 0;
    var n = parseInt(params.tenureMonths, 10) || 0;
    var lumpSum = parseFloat(params.lumpSum) || 0;
    var monthlyExtra = parseFloat(params.monthlyExtra) || 0;
    var strategy = params.strategy || 'reduce_tenure';

    var r = annualRate / 12 / 100;
    var originalEmi = calculateEMI(p, annualRate, n);
    var originalBaseline = generateSchedule(p, annualRate, n);
    var originalTotalInterest = originalBaseline.totalInterest;

    if (p <= 0 || n <= 0 || (lumpSum <= 0 && monthlyExtra <= 0)) {
      return {
        originalEmi: originalEmi,
        originalInterest: originalTotalInterest,
        originalTenure: n,
        newEmi: originalEmi,
        newInterest: originalTotalInterest,
        newTenure: n,
        interestSaved: 0,
        monthsSaved: 0,
        strategy: strategy
      };
    }

    var adjPrincipal = Math.max(0, p - lumpSum);

    if (strategy === 'reduce_emi') {
      var newEmi = calculateEMI(adjPrincipal, annualRate, n);
      var newBaseline = generateSchedule(adjPrincipal, annualRate, n);
      var interestSaved = Math.max(0, originalTotalInterest - newBaseline.totalInterest);

      return {
        originalEmi: originalEmi,
        originalInterest: originalTotalInterest,
        originalTenure: n,
        newEmi: newEmi,
        newInterest: newBaseline.totalInterest,
        newTenure: n,
        interestSaved: Number(interestSaved.toFixed(2)),
        monthlySavings: Number((originalEmi - newEmi).toFixed(2)),
        monthsSaved: 0,
        strategy: strategy
      };
    } else {
      var effPayment = originalEmi + monthlyExtra;
      var curBal = adjPrincipal;
      var newMonths = 0;
      var newTotalInterest = 0;

      while (curBal > 0 && newMonths < 600) {
        newMonths++;
        var monthlyInterest = curBal * r;
        newTotalInterest += monthlyInterest;
        var pPaid = effPayment - monthlyInterest;

        if (pPaid <= 0 && monthlyExtra <= 0 && adjPrincipal > 0) {
          // Guard against non-amortizing loops when EMI < monthly interest
          newMonths = n;
          break;
        }
        if (pPaid >= curBal) {
          curBal = 0;
          break;
        } else {
          curBal -= pPaid;
        }
      }

      var monthsSaved = Math.max(0, n - newMonths);
      var interestSavedTenure = Math.max(0, originalTotalInterest - newTotalInterest);

      return {
        originalEmi: originalEmi,
        originalInterest: originalTotalInterest,
        originalTenure: n,
        newEmi: originalEmi,
        newInterest: Number(newTotalInterest.toFixed(2)),
        newTenure: newMonths,
        interestSaved: Number(interestSavedTenure.toFixed(2)),
        monthsSaved: monthsSaved,
        strategy: strategy
      };
    }
  }

  var AmortizationModule = {
    calculateEMI: calculateEMI,
    generateSchedule: generateSchedule,
    getPaymentSplit: getPaymentSplit,
    calculateRefinanceComparison: calculateRefinanceComparison,
    calculatePrepaymentSavings: calculatePrepaymentSavings
  };

  if (typeof window !== 'undefined') {
    window.LM_Amortization = AmortizationModule;
    if (typeof window.calculateEMI !== 'function') {
      window.calculateEMI = calculateEMI;
    }
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = AmortizationModule;
  }
})();
