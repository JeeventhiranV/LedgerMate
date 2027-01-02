/* ============================================================
   Wealth Module — LedgerMate (Enhanced + Loans Analytics)
   Tabs: Assets | Liabilities | Loans | Net Worth | Allocation
   ============================================================ */

// ─── Asset Category Mapping ───────────────────────────────────
const ASSET_CATEGORIES = {
  Equity:           { icon: '📈', color: '#3b82f6', types: ['STOCK','SIP_EQUITY','MF_EQUITY','MUTUAL_FUND'] },
  Debt:             { icon: '🏦', color: '#10b981', types: ['FD','RD','SIP_DEBT','MF_DEBT','BOND'] },
  'Real Estate':    { icon: '🏠', color: '#f59e0b', types: ['REAL_ESTATE','PROPERTY'] },
  Commodities:      { icon: '🪙', color: '#d97706', types: ['GOLD','SILVER','PHYSICAL','COMMODITY'] },
  'Cash & Savings': { icon: '💵', color: '#8b5cf6', types: ['CASH','SAVINGS','LIQUID','EPF','PPF'] },
};

const DEFAULT_ALLOCATION = [
  { id: 'alloc_equity',        category: 'Equity',           target: 55 },
  { id: 'alloc_debt',          category: 'Debt',             target: 20 },
  { id: 'alloc_realestate',    category: 'Real Estate',      target: 10 },
  { id: 'alloc_commodities',   category: 'Commodities',      target: 10 },
  { id: 'alloc_cash',          category: 'Cash & Savings',   target:  5 },
];

const LIABILITY_TYPES = ['Home Loan','Car Loan','Personal Loan','Education Loan',
                         'Business Loan','Gold Loan','Credit Card','Other'];

// ─── Helper: asset category ───────────────────────────────────
function getAssetCategory(inv) {
  if (!inv) return 'Commodities';
  const t   = (inv.type || '').toUpperCase();
  const sub = (inv.subType || inv.category || '').toLowerCase();
  if (['GOLD','SILVER','PHYSICAL','COMMODITY'].includes(t))   return 'Commodities';
  if (['REAL_ESTATE','PROPERTY'].includes(t))                 return 'Real Estate';
  if (['FD','RD','BOND'].includes(t))                         return 'Debt';
  if (['STOCK','MUTUAL_FUND'].includes(t))                    return 'Equity';
  if (t === 'SIP') return sub.includes('debt') ? 'Debt' : 'Equity';
  if (['CASH','SAVINGS','LIQUID','EPF','PPF'].includes(t))    return 'Cash & Savings';
  return inv.wealthCategory || 'Commodities';
}

function isAssetClosedOrMatured(inv) {
  if (!inv) return false;
  const status = String(inv.status || '').toLowerCase().trim();
  if (['closed', 'matured', 'liquidated', 'redeemed', 'completed', 'inactive', 'sold', 'exited'].includes(status)) {
    return true;
  }
  if (inv.isClosed === true || inv.closed === true || inv.isMatured === true || inv.matured === true) {
    return true;
  }
  let matDate = inv.maturityDate;
  if (!matDate && inv.startDate && inv.tenureMonths) {
    const start = new Date(inv.startDate);
    if (!isNaN(start.getTime())) {
      start.setMonth(start.getMonth() + toNum(inv.tenureMonths));
      matDate = start.toISOString().split('T')[0];
    }
  }
  if (matDate) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const mat = new Date(matDate);
    if (!isNaN(mat.getTime()) && mat < today) {
      return true;
    }
  }
  return false;
}

// ─── Financial Calculation Engine ─────────────────────────────────
function _getCompoundingFrequency(freq) {
  switch ((freq || '').toLowerCase()) {
    case 'monthly': return 12;
    case 'quarterly': return 4;
    case 'half-yearly': return 2;
    case 'yearly': return 1;
    default: return 4; // default Indian bank FD = quarterly compounding
  }
}

function calculateAssetMaturityValue(inv) {
  if (!inv) return 0;
  if (window.LM_InvestmentsUI && typeof window.LM_InvestmentsUI.calculateMaturity === 'function') {
    const m = window.LM_InvestmentsUI.calculateMaturity(inv);
    if (m > 0) return m;
  }
  const t = (inv.type || '').toUpperCase();
  const P = toNum(inv.principal || inv.amount);
  const r = toNum(inv.rate || inv.sipReturn || inv.interestRate || 0) / 100;
  const months = Math.max(0, toNum(inv.tenureMonths));
  const tenureYears = months / 12;
  const add = toNum(inv.additionalDeposit || inv.sipMonthly);

  if (t === 'FD') {
    const n = _getCompoundingFrequency(inv.compounding || 'quarterly');
    const effYears = tenureYears > 0 ? tenureYears : 1;
    const effRate = r > 0 ? r : 0.07;
    const matFD = P * Math.pow(1 + effRate / n, n * effYears);
    return Number(matFD.toFixed(2));
  }

  if (t === 'RD') {
    const nRD = 12;
    const deposit = add > 0 ? add : P;
    if (deposit <= 0) return 0;
    const effMonths = months > 0 ? months : 12;
    const effRate = (r > 0 ? r : 0.07) / nRD;
    const matRD = deposit * ((Math.pow(1 + effRate, effMonths) - 1) / effRate) * (1 + effRate);
    return Number(matRD.toFixed(2));
  }

  if (t === 'SIP') {
    const qty = toNum(inv.qty || inv.stockQty);
    const curPrice = toNum(inv.currentPrice || inv.ltp || inv.stockCurrentPrice);
    const buyPrice = toNum(inv.buyPrice || inv.avgCost || inv.stockBuyPrice);
    if (qty > 0 && (curPrice > 0 || buyPrice > 0)) {
      return Number((qty * (curPrice > 0 ? curPrice : buyPrice)).toFixed(2));
    }
    const sip = toNum(inv.sipMonthly || add || P);
    const expRet = r > 0 ? r : 0.12;
    const i = expRet / 12;
    const effMonths = months > 0 ? months : 12;
    if (sip <= 0) return P > 0 ? P : 0;
    const fv = sip * ((Math.pow(1 + i, effMonths) - 1) / i) * (1 + i);
    const lump = P > 0 && add > 0 ? P * Math.pow(1 + expRet, effMonths / 12) : 0;
    return Number((fv + lump).toFixed(2));
  }

  if (['GOLD','SILVER','PHYSICAL','COMMODITY','SGB'].includes(t)) {
    const grams = toNum(inv.goldGrams || inv.qty || 1);
    const buyPrice = toNum(inv.stockBuyPrice || inv.buyPrice || inv.avgCost || inv.principal || 6500);
    const curPrice = toNum(inv.stockCurrentPrice || inv.currentPrice || inv.ltp || buyPrice);
    let goldVal = grams * (curPrice > 0 ? curPrice : buyPrice);
    if (t === 'SGB' && tenureYears > 0) {
      goldVal += (grams * buyPrice * 0.025 * tenureYears);
    }
    return Number(goldVal.toFixed(2));
  }

  if (['PPF','EPF','NPS'].includes(t)) {
    const annual = toNum(inv.additionalDeposit || inv.principal);
    const ratePPF = r > 0 ? r : 0.071;
    const effYears = tenureYears > 0 ? Math.ceil(tenureYears) : 1;
    let fvPPF = P;
    for (let y = 1; y <= effYears; y++) {
      fvPPF = (fvPPF + annual) * (1 + ratePPF);
    }
    return Number(fvPPF.toFixed(2));
  }

  if (['STOCK','MUTUAL_FUND'].includes(t)) {
    const qty = toNum(inv.stockQty || inv.qty);
    const cur = toNum(inv.stockCurrentPrice || inv.currentPrice || inv.ltp);
    const buy = toNum(inv.stockBuyPrice || inv.buyPrice || inv.avgCost);
    if (qty > 0) {
      return Number((qty * (cur > 0 ? cur : buy)).toFixed(2));
    }
    if (cur > 0 && buy > 0 && P > 0) {
      return Number((P * (cur / buy)).toFixed(2));
    }
    return toNum(inv.currentValue || P);
  }

  if (inv.currentValue) return toNum(inv.currentValue);
  const defVal = P * (1 + (r > 0 ? r : 0.06) * (tenureYears > 0 ? tenureYears : 1));
  return Number(defVal.toFixed(2));
}

// ─── Current value (Today's Market / Accrued value — never future maturity projections) ─────
function getAssetCurrentValue(inv) {
  if (!inv || isAssetClosedOrMatured(inv)) return 0;
  const t = (inv.type || '').toUpperCase();
  const qty = toNum(inv.qty || inv.stockQty || inv.goldGrams || 0);
  let curPrice = toNum(inv.currentPrice || inv.ltp || inv.stockCurrentPrice || inv.nav || 0);
  const buyPrice = toNum(inv.buyPrice || inv.avgCost || inv.stockBuyPrice || 0);

  // Auto-apply live Gold rate if cached & Gold/SGB unit quantity exists
  if ((t === 'GOLD' || t === 'SGB') && qty > 0 && curPrice <= 0 && typeof localStorage !== 'undefined') {
    const liveGold = toNum(localStorage.getItem('lm_live_gold_24k') || localStorage.getItem('lm_live_gold_rate'));
    if (liveGold > 0) curPrice = liveGold;
  }

  // Qty-based price tracking (Stocks, Gold, Silver, Commodity, MF if units given)
  if (qty > 0 && (curPrice > 0 || buyPrice > 0)) {
    return Number((qty * (curPrice > 0 ? curPrice : buyPrice)).toFixed(2));
  }

  if (['REAL_ESTATE', 'PROPERTY', 'CASH'].includes(t)) {
    return toNum(inv.currentValue || inv.currentPrice || inv.buyPrice || inv.principal || inv.amount || 0);
  }

  if (inv.currentValue && toNum(inv.currentValue) > 0) {
    return toNum(inv.currentValue);
  }

  // Compute invested capital + accrued interest TO DATE (not future maturity)
  if (window.LM_InvestmentsUI && typeof window.LM_InvestmentsUI.calculateInvestedSoFar === 'function') {
    const invToDate = toNum(window.LM_InvestmentsUI.calculateInvestedSoFar(inv));
    const intToDate = typeof window.LM_InvestmentsUI.calculateInterestSoFar === 'function'
      ? toNum(window.LM_InvestmentsUI.calculateInterestSoFar(inv))
      : 0;
    if (invToDate + intToDate > 0) return Number((invToDate + intToDate).toFixed(2));
  }

  return toNum(inv.principal || inv.amount || 0);
}

// ─── Invested amount (Excludes closed/matured FDs) ─────────────────
function getAssetInvestedAmount(inv) {
  if (!inv || isAssetClosedOrMatured(inv)) return 0;
  if (window.LM_InvestmentsUI && typeof window.LM_InvestmentsUI.calculateInvestedSoFar === 'function') {
    const invAmt = window.LM_InvestmentsUI.calculateInvestedSoFar(inv);
    if (invAmt > 0) return invAmt;
  }
  const t = (inv.type || '').toUpperCase();
  const qty = toNum(inv.qty || inv.stockQty || 0);
  const buyPrice = toNum(inv.buyPrice || inv.avgCost || inv.stockBuyPrice || 0);
  const P = toNum(inv.principal || inv.amount || 0);
  const add = toNum(inv.additionalDeposit || inv.sipMonthly || 0);
  const months = toNum(inv.tenureMonths || 0);

  if (qty > 0 && buyPrice > 0) {
    return Number((qty * buyPrice).toFixed(2));
  }
  if (t === 'FD') return P;
  if (t === 'RD') return (add > 0 ? add : P) * (months > 0 ? months : 1);
  if (t === 'SIP') {
    const sip = toNum(inv.sipMonthly || add || P);
    return (sip * (months > 0 ? months : 1)) + (add > 0 && P > 0 ? P : 0);
  }
  if (['PPF', 'EPF', 'NPS'].includes(t)) {
    return P + (add * ((months > 0 ? months : 12) / 12));
  }
  if (['GOLD','SILVER','PHYSICAL','COMMODITY','SGB'].includes(t)) {
    const grams = toNum(inv.goldGrams || inv.qty || 1);
    return Number((grams * (buyPrice > 0 ? buyPrice : (P > 0 ? P : 6500))).toFixed(2));
  }
  if (['REAL_ESTATE','PROPERTY'].includes(t)) {
    return toNum(inv.buyPrice || inv.principal || inv.amount || 0);
  }
  return P > 0 ? P : toNum(inv.buyPrice || 0);
}

function getAssetCategoryFromType(type) {
  for (const [cat, info] of Object.entries(ASSET_CATEGORIES)) if (info.types.includes(type)) return cat;
  if (['GOLD','SILVER','PHYSICAL','COMMODITY','SGB'].includes(type)) return 'Commodities';
  if (['FD','RD','BOND','BONDS','EPF'].includes(type))                 return 'Debt';
  if (['STOCK','SIP','MUTUAL_FUND'].includes(type))            return 'Equity';
  if (['REAL_ESTATE','PROPERTY'].includes(type))               return 'Real Estate';
  return 'Cash & Savings';
}

// ─── Date Parsing Helpers (Timezone-safe local midnight) ───────────
function _parseLocalDateYMD(dateStr) {
  if (!dateStr) return null;
  const s = String(dateStr).trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) {
    const dt = new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10));
    dt.setHours(0, 0, 0, 0);
    return isNaN(dt.getTime()) ? null : dt;
  }
  const dt = new Date(s);
  if (isNaN(dt.getTime())) return null;
  dt.setHours(0, 0, 0, 0);
  return dt;
}

function _addMonthsSafeYMD(dateStr, monthsToAdd = 1) {
  const base = _parseLocalDateYMD(dateStr) || new Date();
  const y = base.getFullYear();
  const m = base.getMonth();
  const d = base.getDate();
  const targetYM = new Date(y, m + monthsToAdd, 1);
  const lastDay = new Date(targetYM.getFullYear(), targetYM.getMonth() + 1, 0).getDate();
  const finalDt = new Date(targetYM.getFullYear(), targetYM.getMonth(), Math.min(d, lastDay));
  return `${finalDt.getFullYear()}-${String(finalDt.getMonth() + 1).padStart(2, '0')}-${String(finalDt.getDate()).padStart(2, '0')}`;
}

// ─── Loan Financial & Interest Calculation Engine (Interest-First Waterfall) ───
function getLoanFinancialDetails(loan, asOfDate = new Date()) {
  if (!loan) {
    return {
      principal: 0,
      interestRate: 0,
      totalRepaid: 0,
      principalPaid: 0,
      interestPaid: 0,
      remainingPrincipal: 0,
      accruedInterest: 0,
      unpaidInterest: 0,
      totalBalance: 0,
      isSettled: false,
      isOverdue: false,
      daysElapsed: 0,
      repaymentsCount: 0
    };
  }

  const principal = toNum(loan.amount || loan.principal || 0);
  const rate = toNum(loan.interestRate || loan.rate || 0);
  const repayments = Array.isArray(loan.repayments) ? loan.repayments : [];

  let totalRepaid = repayments.reduce((s, r) => s + toNum(r.amount || 0), 0);
  if (repayments.length === 0 && (loan.collected === true || toNum(loan.collectedAmount) > 0)) {
    totalRepaid = toNum(loan.collectedAmount || (loan.collected ? principal : 0));
  }

  const start = _parseLocalDateYMD(loan.startDate || loan.createdAt || loan.date) || _parseLocalDateYMD(new Date().toISOString().slice(0, 10));
  const today = _parseLocalDateYMD(asOfDate instanceof Date ? `${asOfDate.getFullYear()}-${String(asOfDate.getMonth() + 1).padStart(2, '0')}-${String(asOfDate.getDate()).padStart(2, '0')}` : asOfDate) || new Date();
  today.setHours(0, 0, 0, 0);

  const diffMs = Math.max(0, today - start);
  const daysElapsed = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  let accruedInterest = 0;
  let interestPaid = 0;
  let principalPaid = 0;
  let remainingPrincipal = principal;
  let unpaidInterest = 0;

  if (repayments.length === 0) {
    if (rate > 0 && principal > 0) {
      accruedInterest = Number((principal * (rate / 100) * (daysElapsed / 365)).toFixed(2));
    }
    if (loan.collected) {
      principalPaid = principal;
      interestPaid = accruedInterest;
      remainingPrincipal = 0;
      unpaidInterest = 0;
    } else if (totalRepaid > 0) {
      interestPaid = Math.min(totalRepaid, accruedInterest);
      principalPaid = Math.min(principal, Math.max(0, totalRepaid - interestPaid));
      remainingPrincipal = Math.max(0, principal - principalPaid);
      unpaidInterest = Math.max(0, accruedInterest - interestPaid);
    } else {
      remainingPrincipal = principal;
      unpaidInterest = accruedInterest;
    }
  } else {
    // Chronological Interest-First Reducing Balance Waterfall
    let curPrincipal = principal;
    let curUnpaidInt = 0;
    let lastDate = new Date(start);
    let totalCalculatedInterest = 0;

    const sortedRepayments = [...repayments].sort((a, b) => {
      const da = _parseLocalDateYMD(a.date) || lastDate;
      const db = _parseLocalDateYMD(b.date) || lastDate;
      return da - db;
    });

    for (const rep of sortedRepayments) {
      const repDate = _parseLocalDateYMD(rep.date) || lastDate;
      const segmentDays = Math.max(0, Math.floor((repDate - lastDate) / (1000 * 60 * 60 * 24)));
      if (rate > 0 && curPrincipal > 0 && segmentDays > 0) {
        const segInt = curPrincipal * (rate / 100) * (segmentDays / 365);
        totalCalculatedInterest += segInt;
        curUnpaidInt += segInt;
      }

      const amt = toNum(rep.amount || 0);
      let repIntPaid = 0;
      let repPrinPaid = 0;
      if (rep.interestPaid !== undefined && rep.principalPaid !== undefined) {
        repIntPaid = toNum(rep.interestPaid);
        repPrinPaid = toNum(rep.principalPaid);
      } else {
        // Interest-first waterfall: pay accrued unpaid interest before reducing principal
        repIntPaid = Math.min(amt, curUnpaidInt);
        repPrinPaid = Math.min(curPrincipal, Math.max(0, amt - repIntPaid));
      }

      interestPaid += repIntPaid;
      principalPaid += repPrinPaid;
      curUnpaidInt = Math.max(0, curUnpaidInt - repIntPaid);
      curPrincipal = Math.max(0, curPrincipal - repPrinPaid);
      lastDate = repDate > lastDate ? repDate : lastDate;
    }

    const finalDays = Math.max(0, Math.floor((today - lastDate) / (1000 * 60 * 60 * 24)));
    if (rate > 0 && curPrincipal > 0 && finalDays > 0) {
      const tailInt = curPrincipal * (rate / 100) * (finalDays / 365);
      totalCalculatedInterest += tailInt;
      curUnpaidInt += tailInt;
    }

    accruedInterest = Number(totalCalculatedInterest.toFixed(2));
    interestPaid = Number(interestPaid.toFixed(2));
    principalPaid = Number(principalPaid.toFixed(2));
    remainingPrincipal = Number(Math.max(0, curPrincipal).toFixed(2));
    unpaidInterest = Number(Math.max(0, curUnpaidInt).toFixed(2));
  }

  let totalBalance = Number(Math.max(0, remainingPrincipal + unpaidInterest).toFixed(2));

  const isSettled = loan.collected === true || (principal > 0 && totalBalance <= 0.5);
  if (isSettled) {
    totalBalance = 0;
  }

  let isOverdue = false;
  if (!isSettled && loan.dueDate) {
    const due = _parseLocalDateYMD(loan.dueDate);
    if (due && due < today) {
      isOverdue = true;
    }
  }

  return {
    principal,
    interestRate: rate,
    totalRepaid: Number(totalRepaid.toFixed(2)),
    principalPaid,
    interestPaid,
    remainingPrincipal,
    accruedInterest,
    unpaidInterest,
    totalBalance,
    isSettled,
    isOverdue,
    daysElapsed,
    repaymentsCount: repayments.length
  };
}

// ─── Totals (Upgraded with personal loans, interest & stock portfolio without double counting STOCK) ──────────
function getTotalAssets() {
  const hasStockSvc = !!(window.LM_StockPortfolioService && typeof window.LM_StockPortfolioService.getPortfolioSummary === 'function');
  let stockVal = 0;
  if (hasStockSvc) {
    try {
      const summary = window.LM_StockPortfolioService.getPortfolioSummary();
      stockVal = toNum(summary?.totalCurrentValue || 0);
    } catch(e) {}
  }

  const investments = (state.investments || []).reduce((s, a) => {
    if (hasStockSvc && String(a.type || '').toUpperCase() === 'STOCK' && stockVal > 0) return s;
    return s + getAssetCurrentValue(a);
  }, 0);

  // Active FD/RD Tracker entries (separate store from state.investments)
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const fdRdAssets = (Array.isArray(state.fd_rd) ? state.fd_rd : []).reduce((s, item) => {
    if (!item) return s;
    if (item.maturityDate) {
      const mDt = new Date(item.maturityDate);
      if (!isNaN(mDt.getTime()) && mDt < todayStart) return s;
    }
    return s + toNum(item.currentValue || item.amount || item.principal || 0);
  }, 0);

  // Money OWED TO you (given loans not yet collected, including accrued interest)
  const givenOutstanding = (state.loans || [])
    .filter(l => l.type === 'given')
    .reduce((s, l) => s + getLoanFinancialDetails(l).totalBalance, 0);

  // Liquid bank/cash balance (reusing getAccountSummaries if present)
  let liquidCash = 0;
  if (typeof getAccountSummaries === 'function') {
    try {
      const acctMap = getAccountSummaries();
      liquidCash = Object.values(acctMap || {}).reduce((s, a) => s + toNum(a?.balance || 0), 0);
    } catch (e) {}
  }

  return liquidCash + investments + fdRdAssets + givenOutstanding + stockVal;
}

function getTotalLiabilities() {
  const emiLiabilities = (state.emi_loans || []).reduce((s, l) => s + toNum(l.outstanding || 0), 0);
  // Money YOU OWE (taken loans not yet collected, including accrued interest)
  const takenOutstanding = (state.loans || [])
    .filter(l => l.type === 'taken')
    .reduce((s, l) => s + getLoanFinancialDetails(l).totalBalance, 0);

  let ccOutstanding = 0;
  if (window.LM_CreditCardsService && typeof window.LM_CreditCardsService.getTotalOutstandingDue === 'function') {
    try {
      ccOutstanding = toNum(window.LM_CreditCardsService.getTotalOutstandingDue() || 0);
    } catch(e) {}
  } else if (Array.isArray(state.credit_cards)) {
    ccOutstanding = state.credit_cards.reduce((s, c) => s + toNum(c.current_due || 0), 0);
  }

  return emiLiabilities + takenOutstanding + ccOutstanding;
}

function getNetWorth() {
  return getTotalAssets() - getTotalLiabilities();
}

// ─── Animated counter: smoothly counts from 0 to target ──
function wealthAnimateValue(el, target, dur = 700) {
  if (!el) return;
  const sign = target < 0 ? -1 : 1;
  const abs  = Math.abs(target);
  const fmt  = v => (v < 0 ? '-' : '') + '₹' + Math.round(Math.abs(v)).toLocaleString('en-IN');
  const start = performance.now();
  (function step(now) {
    const t    = Math.min((now - start) / dur, 1);
    const ease = 1 - Math.pow(1 - t, 3);
    el.textContent = fmt(sign * abs * ease);
    if (t < 1) requestAnimationFrame(step);
    else el.textContent = fmt(target);
  })(start);
}
/* ─────────────────────────────────────────────────────────────
   LOAN ANALYTICS HELPERS (reads state.loans from Common.js)
───────────────────────────────────────────────────────────── */
function buildLoanGroups() {
  const groups = {};
  (state.loans || []).forEach(l => {
    const key = `${l.person}__${l.type}`;
    if (!groups[key]) groups[key] = { person: l.person, type: l.type, loans: [], pendingAmt: 0, collectedAmt: 0, totalInterest: 0 };
    groups[key].loans.push(l);
    const fin = getLoanFinancialDetails(l);
    groups[key].collectedAmt += fin.totalRepaid;
    groups[key].pendingAmt   += fin.totalBalance;
    groups[key].totalInterest += fin.accruedInterest;
  });
  return Object.values(groups);
}

function getLoanSummary() {
  const loans = state.loans || [];
  let givenOut = 0;
  let takenOut = 0;
  let totalGiven = 0;
  let totalTaken = 0;
  let collectedGiven = 0;
  let collectedTaken = 0;
  let totalInterestGiven = 0;
  let totalInterestTaken = 0;
  const overdue = [];

  loans.forEach(l => {
    const fin = getLoanFinancialDetails(l);
    if (l.type === 'given') {
      totalGiven += fin.principal;
      collectedGiven += fin.totalRepaid;
      totalInterestGiven += fin.accruedInterest;
      if (!fin.isSettled) {
        givenOut += fin.totalBalance;
        if (fin.isOverdue) overdue.push(l);
      }
    } else {
      totalTaken += fin.principal;
      collectedTaken += fin.totalRepaid;
      totalInterestTaken += fin.accruedInterest;
      if (!fin.isSettled) {
        takenOut += fin.totalBalance;
        if (fin.isOverdue) overdue.push(l);
      }
    }
  });

  return {
    givenOut,
    takenOut,
    netBalance: givenOut - takenOut,
    totalGiven,
    totalTaken,
    collectedGiven,
    collectedTaken,
    totalInterestGiven,
    totalInterestTaken,
    overdue,
    totalLoans: loans.length
  };
}

/* ─────────────────────────────────────────────────────────────
   WEALTH PAGE
───────────────────────────────────────────────────────────── */
function showWealthPage() {
  const page = document.getElementById('page-wealth');
  if (!page) return;
  const currentTab = page.dataset.activeTab || 'assets';

  const nw        = getNetWorth();
  const assets    = getTotalAssets();
  const liabs     = getTotalLiabilities();
  const invested  = (state.investments||[]).reduce((s,a)=>s+getAssetInvestedAmount(a),0);
  const curVal    = (state.investments||[]).reduce((s,a)=>s+getAssetCurrentValue(a),0);
  const pnl       = curVal - invested;
  const pnlColor  = pnl >= 0 ? 'var(--emerald)' : 'var(--rose)';
  const nwColor   = nw  >= 0 ? 'var(--teal)'    : 'var(--rose)';

  page.innerHTML = `
    <div class="page-header fade-up fade-up-1">
      <div class="page-header-left lm-dup-page-title">
        <div class="page-greeting">Track your portfolio</div>
        <h1 class="page-title">Wealth <em>Manager</em></h1>
      </div>
      <div class="page-header-right">
        <div class="overview-quick-tools">
          <button class="overview-tool-btn privacy-toggle-btn" title="Toggle Balance Privacy (Stealth Mode)" onclick="window.LM_togglePrivacyMode()" aria-label="Privacy Mode">
            <span class="privacy-btn-icon">${document.body.classList.contains('privacy-mode') ? '🙈' : '👁️'}</span>
            <span class="overview-tool-label">Privacy</span>
            <div class="bpm-switch-pill ${document.body.classList.contains('privacy-mode') ? 'active' : ''}">
              <span class="bpm-switch-knob"></span>
              <span class="bpm-switch-label">${document.body.classList.contains('privacy-mode') ? 'ON' : 'OFF'}</span>
            </div>
          </button>
        </div>
        <button class="btn-secondary lm-desktop-only-action" style="padding:9px 14px;font-size:13px;display:inline-flex;align-items:center;gap:6px;"
                onclick="if(window.LM_AMFINavService)window.LM_AMFINavService.refreshAllMutualFunds();" title="Refresh Live AMFI India Mutual Fund NAVs">
          ⚡ Refresh NAVs
        </button>
        <button class="btn-submit lm-pressable" style="width:auto;padding:9px 18px;margin:0;font-size:13px;"
                onclick="openAddAssetModal()">+ Add Asset</button>
        <button class="btn-secondary lm-desktop-only-action" style="padding:9px 14px;font-size:13px;"
                onclick="exportWealthJSON()">📤 Export</button>
        <button type="button" class="btn-secondary lm-mobile-only-more lm-pressable" onclick="window.LM_openWealthMoreSheet && window.LM_openWealthMoreSheet()" aria-label="More Wealth Tools">⋮</button>
      </div>
    </div>

    <!-- Live KPI strip -->
    <div class="wealth-kpi-strip fade-up fade-up-2">
      <div class="wkpi stagger-1 ${nw<0?'live-glow-red':''}" onclick="switchWealthTab('networth')" style="cursor:pointer;">
        <div class="wkpi-label">Net Worth</div>
        <div class="wkpi-val ${nw<0?'live-glow-text-red':''}" id="wkpi-nw" style="color:${nwColor};">${fmtINR(nw)}</div>
        <div class="wkpi-sub">Assets − Liabilities</div>
      </div>
      <div class="wkpi stagger-2 live-glow-green" onclick="switchWealthTab('assets')" style="cursor:pointer;">
        <div class="wkpi-label">Total Assets</div>
        <div class="wkpi-val live-glow-text-green" style="color:var(--teal);" id="wkpi-assets">${fmtINR(assets)}</div>
        <div class="wkpi-sub">${(state.investments||[]).length} holdings</div>
      </div>
      <div class="wkpi stagger-3 ${liabs>0?'live-glow-red':''}" onclick="switchWealthTab('liabilities')" style="cursor:pointer;">
        <div class="wkpi-label">Liabilities</div>
        <div class="wkpi-val ${liabs>0?'live-glow-text-red':''}" style="color:${liabs>0?'var(--rose)':'var(--text-3)'};" id="wkpi-liabs">${fmtINR(liabs)}</div>
        <div class="wkpi-sub">${(state.emi_loans||[]).length} active loans</div>
      </div>
      <div class="wkpi stagger-4 ${pnl>=0?'live-glow-green':'live-glow-red'}" onclick="switchWealthTab('allocation')" style="cursor:pointer;">
        <div class="wkpi-label">P&amp;L (PROFIT &amp; LOSS)</div>
        <div class="wkpi-val ${pnl>=0?'live-glow-text-green':'live-glow-text-red'}" style="color:${pnlColor};" id="wkpi-pnl">${pnl>=0?'+':''}${fmtINR(pnl)}</div>
        <div class="wkpi-sub">${invested > 0 ? `${pnl>=0?'+':''}${((pnl/invested)*100).toFixed(1)}% return` : 'Unrealised'}</div>
      </div>
    </div>

    <div class="wealth-tabs fade-up fade-up-3">
      <button class="wealth-tab" onclick="switchWealthTab('assets')">${window.LM_Icons?.svg ? window.LM_Icons.svg('briefcase', { size: 13 }) : ''}<span>Assets</span></button>
      <button class="wealth-tab" onclick="switchWealthTab('liabilities')">${window.LM_Icons?.svg ? window.LM_Icons.svg('credit-card', { size: 13 }) : ''}<span>Liabilities</span></button>
      <button class="wealth-tab" onclick="switchWealthTab('loans')">${window.LM_Icons?.svg ? window.LM_Icons.svg('loans', { size: 13 }) : ''}<span>Loans</span></button>
      <button class="wealth-tab" onclick="switchWealthTab('networth')">${window.LM_Icons?.svg ? window.LM_Icons.svg('gem', { size: 13 }) : ''}<span>Net Worth</span></button>
      <button class="wealth-tab" onclick="switchWealthTab('allocation')">${window.LM_Icons?.svg ? window.LM_Icons.svg('pie-chart', { size: 13 }) : ''}<span>Allocation</span></button>
    </div>

    <div id="wealth-tab-content" class="fade-up fade-up-4"></div>
    <div id="wealthModals"></div>`;

  // Animate the KPI strip counters
  setTimeout(() => {
    wealthAnimateValue(document.getElementById('wkpi-nw'),     nw,     600);
    wealthAnimateValue(document.getElementById('wkpi-assets'), assets, 700);
    wealthAnimateValue(document.getElementById('wkpi-liabs'),  liabs,  800);
    wealthAnimateValue(document.getElementById('wkpi-pnl'),    pnl,    750);
  }, 80);

  switchWealthTab(currentTab);
}

function switchWealthTab(tab) {
  const page = document.getElementById('page-wealth');
  if (!page) return;
  page.dataset.activeTab = tab;
  updateFabVisibility(tab);
  const TAB_MAP = { assets:'Assets', liabilities:'Liabilities', loans:'Loans',
                    networth:'Net Worth', allocation:'Allocation' };
  page.querySelectorAll('.wealth-tab').forEach(b =>
    b.classList.toggle('active', b.textContent.trim() === (TAB_MAP[tab] || '')));

  const content = document.getElementById('wealth-tab-content');
  if (!content) return;

  // Slide-in animation on every tab switch
  content.classList.remove('tab-slide-in');
  void content.offsetWidth;
  content.classList.add('tab-slide-in');

  if (tab === 'assets')       renderWealthAssets(content);
  if (tab === 'liabilities')  renderWealthLiabilities(content);
  if (tab === 'loans')        renderWealthLoans(content);
  if (tab === 'networth')     renderWealthNetWorth(content);
  if (tab === 'allocation')   renderWealthAllocation(content);
}

/* ─────────────────────────────────────────────────────────────
   TAB 1 — ASSETS
───────────────────────────────────────────────────────────── */
function renderWealthAssets(container) {
  const rawAssets    = state.investments || [];
  const assets       = [...rawAssets].sort((a, b) => {
    const aClosed = isAssetClosedOrMatured(a);
    const bClosed = isAssetClosedOrMatured(b);
    if (!aClosed && bClosed) return -1;
    if (aClosed && !bClosed) return 1;

    // Within active: highest value first
    const valA = getAssetCurrentValue(a);
    const valB = getAssetCurrentValue(b);
    if (valA !== valB) return valB - valA;
    return new Date(b.date || b.startDate || b.purchaseDate || 0) - new Date(a.date || a.startDate || a.purchaseDate || 0);
  });

  const totalInvested = rawAssets.reduce((s,a)=>s+getAssetInvestedAmount(a),0);
  const totalCurrent  = rawAssets.reduce((s,a)=>s+getAssetCurrentValue(a),0);
  const totalPnL      = totalCurrent - totalInvested;
  const pnlPct        = totalInvested > 0 ? ((totalPnL/totalInvested)*100).toFixed(1) : 0;
  const pnlColor      = totalPnL >= 0 ? 'var(--emerald)' : 'var(--rose)';
  const xirrRate      = typeof getPortfolioXIRR === 'function' ? getPortfolioXIRR() : null;
  const xirrDisplay   = xirrRate !== null && isFinite(xirrRate) ? (xirrRate * 100).toFixed(1) + '%' : '—';

  const givenOutstanding = (state.loans || []).filter(l => l.type === 'given' && !l.collected).reduce((s,l)=>s+toNum(l.amount),0);
  const takenOutstanding = (state.loans || []).filter(l => l.type === 'taken' && !l.collected).reduce((s,l)=>s+toNum(l.amount),0);
  const emiLiabilities = (state.emi_loans || []).reduce((s,l)=>s+toNum(l.outstanding||0),0);

  let stockSummary = null;
  if (window.LM_StockPortfolioService && typeof window.LM_StockPortfolioService.getPortfolioSummary === 'function') {
    try { stockSummary = window.LM_StockPortfolioService.getPortfolioSummary(); } catch(e){}
  }
  const stockVal = Number(stockSummary?.totalCurrentValue || 0);
  const stockCount = Number(stockSummary?.holdingsCount || 0);
  const stockPnL = Number(stockSummary?.totalPnL || 0);
  const stockPnLPct = Number(stockSummary?.totalPnLPercentage || 0);

  const summaryBar = `
    <div class="chart-card" style="margin-bottom:16px;">
      <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(130px, 1fr));gap:12px;margin-top:16px;padding-top:16px;border-top:1px solid var(--border);">
        <div>
          <div class="kpi-label">INVESTMENTS</div>
          <div style="font-family:var(--font-m);font-size:14px;font-weight:600;color:var(--emerald);">
            ${fmtINR(totalCurrent)}
          </div>
          <div style="font-size:11px;color:${pnlColor};font-weight:600;margin-top:2px;">
            ${totalPnL>=0?'+':''}${fmtINR(totalPnL)} (${totalPnL>=0?'+':''}${pnlPct}%)
          </div>
        </div>
        <div>
          <div class="kpi-label">INDIAN STOCKS</div>
          <div style="font-family:var(--font-m);font-size:14px;font-weight:600;color:${stockVal>0?'var(--teal)':'var(--text-3)'};">
            ${fmtINR(stockVal)} <span style="font-size:10px;font-weight:normal;opacity:0.8;">(${stockCount})</span>
          </div>
          ${stockCount > 0 ? `<div style="font-size:11px;color:${stockPnL>=0?'var(--emerald)':'var(--rose)'};font-weight:600;margin-top:2px;">${stockPnL>=0?'+':''}${fmtINR(stockPnL)} (${stockPnL>=0?'+':''}${stockPnLPct}%)</div>` : ''}
        </div>
        <div>
          <div class="kpi-label">GIVEN LOANS</div>
          <div style="font-family:var(--font-m);font-size:14px;font-weight:600;color:${givenOutstanding>=0?'var(--teal)':'var(--text-3)'};">
            ${fmtINR(givenOutstanding)}
          </div>
        </div>
        <div>
          <div class="kpi-label">EMI + TAKEN LOANS</div>
          <div style="font-family:var(--font-m);font-size:14px;font-weight:600;color:${emiLiabilities+takenOutstanding>0?'var(--rose)':'var(--text-3)'};">
            ${fmtINR(emiLiabilities)} + ${fmtINR(takenOutstanding)}
          </div>
        </div>
        <div>
          <div class="kpi-label">XIRR (RETURN)</div>
          <div style="font-family:var(--font-m);font-size:14px;font-weight:600;color:var(--violet);" title="Internal Rate of Return — time-weighted">
            ${xirrDisplay} p.a.
          </div>
        </div>
      </div>
    </div>`;

  const stockSpotlight = `
    <div class="chart-card" style="margin-bottom:16px;background:linear-gradient(135deg, rgba(6,182,212,0.08), rgba(99,102,241,0.06));border:1px solid rgba(6,182,212,0.25);display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;padding:14px 18px;">
      <div style="display:flex;align-items:center;gap:12px;">
        <span style="font-size:24px;">📈</span>
        <div>
          <div style="font-weight:700;font-size:14px;color:var(--text-1);">Indian Stock Portfolio</div>
          <div style="font-size:12px;color:var(--text-3);">
            ${stockCount > 0 ? `${stockCount} Holdings · Value: <b style="color:var(--teal);">${fmtINR(stockVal)}</b> · P&L: <b style="color:${stockPnL>=0?'var(--emerald)':'var(--rose)'};">${stockPnL>=0?'+':''}${fmtINR(stockPnL)} (${stockPnL>=0?'+':''}${stockPnLPct}%)</b>` : 'Real-time live NSE/BSE stock tracking and analytics'}
          </div>
        </div>
      </div>
      <button class="btn-submit" style="width:auto;padding:8px 16px;font-size:12px;margin:0;" onclick="showPage('stocks')">
        ${stockCount > 0 ? 'Manage Stocks →' : '+ Open Stock Tracker'}
      </button>
    </div>`;

  if (assets.length === 0 && stockCount === 0) {
    container.innerHTML = summaryBar + stockSpotlight + `
      <div class="empty-state">
        <div class="empty-state-icon">🏦</div>
        <div class="empty-state-text">No assets yet</div>
        <div class="empty-state-sub">Add your first asset to start tracking</div>
        <button class="btn-submit" style="width:auto;padding:10px 24px;margin-top:16px;"
                onclick="openAddAssetModal()">+ Add Asset</button>
      </div>`;
    return;
  }

  const rows = assets.map(a => {
    const isClosed = isAssetClosedOrMatured(a);
    const cat      = getAssetCategory(a);
    const catInfo  = ASSET_CATEGORIES[cat] || { icon: '💼', color: 'var(--teal)' };
    const invested = getAssetInvestedAmount(a);
    const curVal   = getAssetCurrentValue(a);
    const historicalInvested = toNum(a.buyPrice || a.principal || a.amount || 0) || (window.LM_InvestmentsUI?.calculateHistoricalInvested ? window.LM_InvestmentsUI.calculateHistoricalInvested(a) : 0);
    const historicalCurrent = toNum(a.currentValue || calculateAssetMaturityValue(Object.assign({}, a, { status: 'active', isClosed: false, isMatured: false })) || historicalInvested);
    const pnl      = isClosed ? (historicalCurrent - historicalInvested) : (curVal - invested);
    const pct      = totalCurrent > 0 ? ((curVal/totalCurrent)*100).toFixed(1) : 0;
    const qty      = toNum(a.qty || a.stockQty || 0);
    const avgCost  = toNum(a.buyPrice || a.avgCost || a.stockBuyPrice || 0);
    const ltp      = toNum(a.currentPrice || a.ltp || a.stockCurrentPrice || avgCost);
    const t        = (a.type||'').toUpperCase();
    const isQtyType = ['GOLD','SILVER','PHYSICAL','COMMODITY','STOCK','SIP','MUTUAL_FUND'].includes(t);
    const qtyDisp  = isQtyType && qty > 0 ? qty.toFixed(qty < 10 ? 3 : 2) : '—';
    const avgDisp  = avgCost > 0 ? fmtINR(avgCost) : (isQtyType ? '—' : fmtINR(isClosed ? historicalInvested : invested));
    const ltpDisp  = ltp > 0    ? fmtINR(ltp)      : (isQtyType ? '—' : fmtINR(isClosed ? historicalCurrent : curVal));
    const pnlInvPct = (isClosed ? historicalInvested : invested) > 0 ? ((pnl/(isClosed ? historicalInvested : invested))*100).toFixed(1) : 0;

    return `
      <tr class="wealth-row ${isClosed ? 'wealth-row-closed' : ''}" data-id="${a.id}" data-cat="${cat}" style="${isClosed ? 'opacity:0.85;background:rgba(244,63,94,0.02);' : ''}">
        <td>
          <div style="display:flex;align-items:center;gap:10px;">
            <span style="font-size:18px;">${catInfo.icon}</span>
            <div>
              <div class="list-item-name" style="margin:0;display:flex;align-items:center;gap:6px;">
                ${a.name||'Asset'}
                ${isClosed ? '<span style="background:rgba(244,63,94,0.15);color:#f43f5e;border:1px solid rgba(244,63,94,0.35);padding:1px 6px;border-radius:4px;font-size:10px;font-weight:700;">🔒 Matured / Closed</span>' : ''}
              </div>
              <div class="list-item-sub" style="margin:0;">${a.subType||cat} · ${a.institution || a.bank || (a.type==='FD'||a.type==='RD'?'Bank Deposit':'Asset')}</div>
            </div>
          </div>
        </td>
        <td class="wealth-td-mono">${qtyDisp}</td>
        <td class="wealth-td-mono">${avgDisp}</td>
        <td class="wealth-td-mono">${ltpDisp}</td>
        <td class="wealth-td-mono">
          ${isClosed 
            ? `<span style="text-decoration:line-through;color:var(--text-3);">${fmtINR(historicalInvested)}</span> <span style="font-size:10px;color:#f43f5e;font-weight:700;">(₹0 Active)</span>` 
            : fmtINR(invested)}
        </td>
        <td class="wealth-td-mono" style="color:${isClosed ? 'var(--text-2)' : 'var(--teal)'};">
          ${isClosed ? `${fmtINR(historicalCurrent > 0 ? historicalCurrent : historicalInvested)} <span style="font-size:10px;color:var(--text-3);">(Matured)</span>` : fmtINR(curVal)}
        </td>
        <td class="wealth-td-mono" style="color:${pnl>=0?'var(--emerald)':'var(--rose)'};">
          ${pnl>=0?'<span class="live-arrow-up">▲</span> +':'<span class="live-arrow-down">▼</span> '}${fmtINR(pnl)}<br>
          <span style="font-size:10px;opacity:0.8;">${pnl>=0?'+':''}${pnlInvPct}%</span>
        </td>
        <td class="wealth-td-mono">${pct}%</td>
        <td>
          <div style="display:flex;gap:4px;">
            <button class="section-action" onclick="openEditAssetModal('${a.id}')"
                    style="padding:4px 8px;" title="Edit">✏️</button>
            <button class="section-action" onclick="deleteAsset('${a.id}')"
                    style="padding:4px 8px;color:var(--rose);" title="Delete">🗑️</button>
          </div>
        </td>
      </tr>`;
  }).join('');

  // Category composition bar data
  const catTotals = {};
  rawAssets.forEach(a => {
    const c = getAssetCategory(a);
    catTotals[c] = (catTotals[c] || 0) + getAssetCurrentValue(a);
  });
  const compSegs = Object.entries(catTotals)
    .sort((a,b)=>b[1]-a[1])
    .map(([c, v]) => {
      const pct = totalCurrent > 0 ? ((v/totalCurrent)*100).toFixed(1) : 0;
      const col = (ASSET_CATEGORIES[c]||{color:'#888'}).color;
      return `<div class="cat-comp-seg" title="${c}: ${pct}%" style="width:${pct}%;background:${col};"></div>`;
    }).join('');

  const compLegend = Object.entries(catTotals)
    .sort((a,b)=>b[1]-a[1])
    .map(([c, v]) => {
      const pct = totalCurrent > 0 ? ((v/totalCurrent)*100).toFixed(1) : 0;
      const col = (ASSET_CATEGORIES[c]||{color:'#888'}).color;
      const ic  = (ASSET_CATEGORIES[c]||{icon:'💼'}).icon;
      return `<div style="display:flex;align-items:center;gap:5px;font-size:11px;">
        <span style="width:8px;height:8px;border-radius:50%;background:${col};display:inline-block;flex-shrink:0;"></span>
        <span style="color:var(--text-2);">${ic} ${c}</span>
        <span style="font-family:var(--font-m);color:var(--text-3);">${pct}%</span>
      </div>`;
    }).join('');

  // Mobile card view
  const mobileCards = assets.map((a, i) => {
    const isClosed = isAssetClosedOrMatured(a);
    const cat      = getAssetCategory(a);
    const catInfo  = ASSET_CATEGORIES[cat] || { icon: '💼', color: 'var(--teal)' };
    const invested = getAssetInvestedAmount(a);
    const curVal   = getAssetCurrentValue(a);
    const historicalInvested = toNum(a.buyPrice || a.principal || a.amount || 0) || (window.LM_InvestmentsUI?.calculateHistoricalInvested ? window.LM_InvestmentsUI.calculateHistoricalInvested(a) : 0);
    const historicalCurrent = toNum(a.currentValue || calculateAssetMaturityValue(Object.assign({}, a, { status: 'active', isClosed: false, isMatured: false })) || historicalInvested);
    const pnl      = isClosed ? (historicalCurrent - historicalInvested) : (curVal - invested);
    const pct      = totalCurrent > 0 ? ((curVal/totalCurrent)*100).toFixed(1) : 0;
    const pnlInvPct = (isClosed ? historicalInvested : invested) > 0 ? ((pnl/(isClosed ? historicalInvested : invested))*100).toFixed(1) : 0;
    const staggerCls = `s${Math.min(i+1,5)}`;
    return `
      <div class="wealth-mob-card ${staggerCls} ${isClosed ? 'wealth-mob-card-closed' : ''}" data-id="${a.id}" data-cat="${cat}" style="${isClosed ? 'opacity:0.88;border-color:rgba(244,63,94,0.3);background:rgba(244,63,94,0.02);' : ''}">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;">
          <div style="display:flex;align-items:center;gap:10px;">
            <span style="font-size:22px;line-height:1;">${catInfo.icon}</span>
            <div>
              <div class="list-item-name" style="margin:0;display:flex;align-items:center;gap:6px;">
                ${a.name||'Asset'}
                ${isClosed ? '<span style="background:rgba(244,63,94,0.15);color:#f43f5e;border:1px solid rgba(244,63,94,0.35);padding:1px 5px;border-radius:4px;font-size:9px;font-weight:700;">🔒 Closed</span>' : ''}
              </div>
              <div class="list-item-sub" style="margin:0;">${a.subType||cat}</div>
            </div>
          </div>
          <div style="text-align:right;">
            <div style="font-family:var(--font-m);font-size:14px;font-weight:700;color:${isClosed ? 'var(--text-2)' : 'var(--teal)'};">${fmtINR(isClosed ? (historicalCurrent > 0 ? historicalCurrent : historicalInvested) : curVal)}</div>
            <div style="font-size:11px;color:${pnl>=0?'var(--emerald)':'var(--rose)'};display:inline-flex;align-items:center;gap:3px;">${pnl>=0?'<span class="live-arrow-up">▲</span> +':'<span class="live-arrow-down">▼</span> '}${fmtINR(pnl)} (${pnl>=0?'+':''}${pnlInvPct}%)</div>
          </div>
        </div>
        <div style="display:flex;justify-content:space-between;margin-top:10px;padding-top:8px;border-top:1px solid var(--border);font-size:11px;color:var(--text-3);">
          <span>Invested: <b style="color:var(--text-2);">${isClosed ? `<span style="text-decoration:line-through;">${fmtINR(historicalInvested)}</span> (Closed)` : fmtINR(invested)}</b></span>
          <span>Alloc: <b style="color:var(--text-2);">${pct}%</b></span>
          <div style="display:flex;gap:4px;">
            <button class="section-action" onclick="openEditAssetModal('${a.id}')" style="padding:4px 8px;" title="Edit">✏️</button>
            <button class="section-action" onclick="deleteAsset('${a.id}')" style="padding:4px 8px;color:var(--rose);" title="Delete">🗑️</button>
          </div>
        </div>
      </div>`;
  }).join('');

  container.innerHTML = summaryBar + stockSpotlight + `
    <!-- Category composition bar -->
    <div class="chart-card" style="margin-bottom:16px;padding:14px 16px;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
        <span style="font-size:11px;font-weight:600;color:var(--text-3);text-transform:uppercase;letter-spacing:.8px;">Portfolio Composition</span>
        <span style="font-size:11px;font-family:var(--font-m);color:var(--text-3);">${assets.length} holdings · ${fmtINR(totalCurrent)}</span>
      </div>
      <div class="cat-comp-bar" id="catCompBar">${compSegs}</div>
      <div style="display:flex;flex-wrap:wrap;gap:10px 16px;margin-top:4px;">${compLegend}</div>
    </div>

    <!-- Desktop table -->
    <div class="tx-card wealth-table-scroll" style="overflow-x:auto;">
      <div class="section-heading">
        <div class="section-title"><span class="dot"></span>Holdings</div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <input id="assetSearch" class="form-input" style="width:160px;padding:7px 10px;font-size:12px;"
                 placeholder="🔍 Search..." oninput="filterWealthAssets()">
          <select id="assetCatFilter" class="form-input" style="width:140px;padding:7px 10px;font-size:12px;"
                  onchange="filterWealthAssets()">
            <option value="all">All Categories</option>
            ${Object.keys(ASSET_CATEGORIES).map(c=>`<option value="${c}">${c}</option>`).join('')}
          </select>
        </div>
      </div>
      <table class="wealth-table">
        <thead>
          <tr>
            <th>NAME</th><th>QTY</th><th>AVG. COST</th><th>LTP</th>
            <th>INVESTED</th><th>CUR. VAL ↓</th><th>P&amp;L</th><th>% ALLOC</th><th></th>
          </tr>
        </thead>
        <tbody id="assetsTableBody">${rows}</tbody>
      </table>
      <div style="text-align:right;padding:10px 0 0;font-size:12px;color:var(--text-3);
                  font-family:var(--font-m);">${assets.length} asset${assets.length!==1?'s':''}</div>
    </div>

    <!-- Mobile card view -->
    <div class="wealth-mob-cards" style="display:none;">
      <div style="display:flex;gap:8px;align-items:center;margin-bottom:10px;flex-wrap:wrap;">
        <input id="assetSearchMob" class="form-input" style="flex:1;min-width:120px;padding:7px 10px;font-size:12px;"
               placeholder="🔍 Search..." oninput="filterWealthAssetsMob()">
      </div>
      <div id="assetsMobList">${mobileCards}</div>
    </div>`;
}

function filterWealthAssets() {
  const search = (document.getElementById('assetSearch')?.value||'').toLowerCase();
  const cat    = document.getElementById('assetCatFilter')?.value || 'all';
  document.querySelectorAll('#assetsTableBody .wealth-row').forEach(row => {
    const rowCat  = row.dataset.cat || '';
    const rowName = row.querySelector('.list-item-name')?.textContent.toLowerCase() || '';
    const catOk   = cat === 'all' || rowCat === cat;
    const srchOk  = !search || rowName.includes(search);
    row.style.display = (catOk && srchOk) ? '' : 'none';
  });
}

function filterWealthAssetsMob() {
  const search = (document.getElementById('assetSearchMob')?.value||'').toLowerCase();
  document.querySelectorAll('#assetsMobList .wealth-mob-card').forEach(card => {
    const name = card.querySelector('.list-item-name')?.textContent.toLowerCase() || '';
    card.style.display = (!search || name.includes(search)) ? '' : 'none';
  });
}

/* ─────────────────────────────────────────────────────────────
   TAB 2 — LIABILITIES (EMI / Formal Loans)
───────────────────────────────────────────────────────────── */
function renderWealthLiabilities(container) {
  const loans            = state.emi_loans || [];
  const totalOutst       = getTotalLiabilities();
  const totalAssets      = getTotalAssets();
  const debtRatio        = totalAssets > 0 ? ((totalOutst / totalAssets) * 100).toFixed(1) : 0;
  const personalTaken    = (state.loans || []).filter(l => l.type === 'taken' && !l.collected);
  const ccCards          = (window.LM_CreditCardsService?.getAllCards?.() || state.credit_cards || []);
  const ccDueTotal       = ccCards.reduce((s, c) => s + toNum(c.current_due || 0), 0);

  const totalItemCount = loans.length + personalTaken.length + ccCards.length;

  if (totalItemCount === 0) {
    container.innerHTML = `
      <div class="chart-card" style="text-align:center;margin-bottom:16px;">
        <div style="font-family:var(--font-m);font-size:28px;font-weight:600;color:var(--emerald);">₹0</div>
        <div class="kpi-label" style="margin-top:4px;">TOTAL LIABILITIES</div>
        <div style="font-size:12px;color:var(--text-3);margin-top:4px;">0 active obligations</div>
      </div>
      <div class="empty-state">
        <div class="empty-state-icon">✅</div>
        <div class="empty-state-text">No active liabilities!</div>
        <div class="empty-state-sub">Excellent — you are completely debt-free. You can track loans or add credit cards anytime.</div>
        <div style="display:flex;gap:10px;justify-content:center;margin-top:16px;">
          <button class="btn-submit" style="width:auto;padding:10px 20px;" onclick="openAddLiabilityModal()">+ Add Loan</button>
          <button class="btn-submit" style="width:auto;padding:10px 20px;background:var(--teal);" onclick="showPage('credit-cards')">💳 Credit Cards</button>
        </div>
      </div>`;
    return;
  }

  const emiCardsHtml = loans.map(l => {
    const pct = totalOutst > 0 ? ((toNum(l.outstanding) / totalOutst) * 100).toFixed(1) : 0;
    const emi = toNum(l.monthlyEmi);
    return `
      <div class="list-item" style="flex-direction:column;align-items:stretch;gap:8px;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <div style="display:flex;align-items:center;gap:10px;">
            <div class="kpi-icon" style="background:rgba(251,113,133,0.12);font-size:18px;">🏦</div>
            <div>
              <div class="list-item-name">${escapeHtml(l.name || 'Loan')}</div>
              <div class="list-item-sub">${escapeHtml(l.type || 'Loan')}${l.lender ? ' · ' + escapeHtml(l.lender) : ''}${l.accountNo ? ' · #' + escapeHtml(l.accountNo) : ''}</div>
            </div>
          </div>
          <div style="text-align:right;">
            <div style="font-family:var(--font-m);font-size:15px;font-weight:600;color:var(--rose);">${fmtINR(l.outstanding)}</div>
            <div style="font-size:11px;color:var(--text-3);">${pct}% of total</div>
          </div>
        </div>
        <div class="lm-grid-3" style="gap:8px;padding:8px 0;border-top:1px solid var(--border);">
          <div><div class="kpi-label">INTEREST</div><div style="font-size:13px;font-family:var(--font-m);">${toNum(l.interestRate)}%</div></div>
          <div><div class="kpi-label">EMI</div><div style="font-size:13px;font-family:var(--font-m);">${emi > 0 ? fmtINR(emi) : '—'}</div></div>
          <div><div class="kpi-label">STARTED</div><div style="font-size:13px;font-family:var(--font-m);">${l.startDate || '—'}</div></div>
        </div>
        ${l.collateral ? `<div style="font-size:11px;color:var(--text-3);">Collateral: ${escapeHtml(l.collateral)}</div>` : ''}
        ${l.notes ? `<div style="font-size:11px;color:var(--text-3);">${escapeHtml(l.notes)}</div>` : ''}
      <div style="display:flex;gap:8px;justify-content:flex-end;">
        <button class="section-action" onclick="openLoanScheduleModal('${l.id}')" style="padding:5px 10px;color:#38bdf8;" title="View Amortization Schedule">📅 Schedule</button>
        <button class="section-action" onclick="openLoanPrepaymentModal('${l.id}')" style="padding:5px 10px;color:var(--teal);" title="Simulate Part-Payment & Interest Savings">🧮 Prepay Sim</button>
        <button class="section-action" onclick="openEditLiabilityModal('${l.id}')" style="padding:5px 10px;">✏️ Edit</button>
        <button class="section-action" onclick="deleteLiability('${l.id}')" style="padding:5px 10px;color:var(--rose);">🗑️ Delete</button>
      </div>
      </div>`;
  }).join('');

  container.innerHTML = `
    <div class="lm-grid-3" style="gap:12px;margin-bottom:16px;">
      <div class="kpi-card rose">
        <div class="kpi-label">TOTAL LIABILITIES</div>
        <div class="kpi-value" style="color:var(--rose);">${fmtINR(totalOutst)}</div>
        <div class="kpi-change">${totalItemCount} active obligation${totalItemCount !== 1 ? 's' : ''}</div>
      </div>
      <div class="kpi-card violet">
        <div class="kpi-label">DEBT RATIO</div>
        <div class="kpi-value" style="color:var(--violet);">${debtRatio}%</div>
        <div class="kpi-change">of total assets</div>
      </div>
      <div class="kpi-card emerald">
        <div class="kpi-label">NET WORTH</div>
        <div class="kpi-value" style="color:var(--emerald);">${fmtINR(getNetWorth())}</div>
        <div class="kpi-change">Assets − Liabilities</div>
      </div>
    </div>

    <!-- Active Credit Cards Section -->
    ${ccCards.length > 0 ? `
      <div class="section-heading" style="margin-top:16px;">
        <div class="section-title"><span class="dot" style="background:var(--gold)"></span>Credit Cards (${ccCards.length})</div>
        <button class="section-action" onclick="showPage('credit-cards')">Manage Cards →</button>
      </div>
      <div class="tx-card" style="margin-bottom:20px;">
        ${ccCards.map(c => `
          <div class="list-item">
            <div class="tx-icon expense">💳</div>
            <div>
              <div class="list-item-name">${escapeHtml(c.card_name || 'Card')} <span style="font-size:11px;color:var(--text-3); font-weight:normal;">(${escapeHtml(c.bank_name || '')} ••${escapeHtml(c.last_4_digits || '0000')})</span></div>
              <div class="list-item-sub">Due: ${c.due_day ? c.due_day + 'th of month' : 'N/A'} · Limit: ${fmtINR(c.credit_limit || 0)}</div>
            </div>
            <div style="text-align:right;">
              <div class="list-item-amount" style="color:${toNum(c.current_due) > 0 ? 'var(--rose)' : 'var(--emerald)'};">${fmtINR(c.current_due || 0)}</div>
              <div style="font-size:11px;color:var(--text-3);">${toNum(c.current_due) > 0 ? 'Outstanding' : 'Cleared'}</div>
            </div>
          </div>
        `).join('')}
      </div>
    ` : ''}

    <!-- Personal Loans Taken Section -->
    ${personalTaken.length > 0 ? `
      <div class="section-heading" style="margin-top:16px;">
        <div class="section-title"><span class="dot" style="background:var(--rose)"></span>Personal Loans (Taken) (${personalTaken.length})</div>
        <button class="section-action" onclick="setTimeout(()=>showPage('loans'),150)">Manage →</button>
      </div>
      <div class="tx-card" style="margin-bottom:20px;">
        ${personalTaken.map(l => `
          <div class="list-item">
            <div class="tx-icon expense">📥</div>
            <div>
              <div class="list-item-name">${escapeHtml(l.person)}</div>
              <div class="list-item-sub">Due: ${l.dueDate || 'N/A'} · ${escapeHtml(l.category || 'Loan')}</div>
            </div>
            <div class="list-item-amount" style="color:var(--rose);">${fmtINR(l.amount)}</div>
          </div>
        `).join('')}
      </div>
    ` : ''}

    <!-- Formal Loans Section -->
    <div class="section-heading">
      <div class="section-title"><span class="dot" style="background:var(--rose)"></span>Active Loans (${loans.length})</div>
      <button class="section-action" onclick="openAddLiabilityModal()">+ Add Loan</button>
    </div>
    <div class="tx-card">
      ${loans.length > 0 ? emiCardsHtml : '<div style="padding:16px;text-align:center;color:var(--text-3);font-size:13px;">No active formal/bank loans.</div>'}
    </div>
  `;
}

/* ─────────────────────────────────────────────────────────────
   TAB 3 — LOANS (Personal Given / Taken Analytics & Management)
───────────────────────────────────────────────────────────── */
// Global UI State for Loans
window._loanActiveSubtab = window._loanActiveSubtab || 'all'; // 'all' | 'given' | 'taken' | 'overdue' | 'settled'
window._loanSearchQuery = window._loanSearchQuery || '';
window._loanMainTab = window._loanMainTab || 'overview'; // 'overview' | 'emi' | 'personal' | 'calculators'
window._loanActiveSubtab = window._loanActiveSubtab || 'all'; // 'all' | 'given' | 'taken' | 'overdue' | 'settled'
window._loanSearchQuery = window._loanSearchQuery || '';
window._loanViewMode = window._loanViewMode || 'cards'; // 'cards' | 'people'

function _computeLoanPortfolioMetrics(loans, emiLoans, personalSummary) {
  const today = _parseLocalDateYMD(new Date().toISOString().slice(0, 10)) || new Date();
  let totalEmiOutstanding = 0;
  let totalEmiPrincipal = 0;
  let totalMonthlyEmi = 0;
  let weightedRateNum = 0;
  let weightedRateDen = 0;
  const dueSoonEmis = [];

  for (const el of emiLoans) {
    const out = toNum(el.outstanding ?? el.remainingAmount ?? 0);
    const orig = Math.max(out, toNum(el.principal || out));
    const rate = toNum(el.interestRate ?? el.rate ?? 0);
    const emi = toNum(el.monthlyEmi ?? el.emiAmount ?? el.emi ?? 0);

    totalEmiOutstanding += out;
    totalEmiPrincipal += orig;
    if (out > 0) {
      totalMonthlyEmi += emi;
      weightedRateNum += out * rate;
      weightedRateDen += out;

      const dueStr = el.nextDueDate || el.dueDate;
      if (dueStr) {
        const d = _parseLocalDateYMD(dueStr);
        if (d) {
          const days = Math.round((d - today) / 86400000);
          if (days <= 7) {
            dueSoonEmis.push({ loan: el, days, dueStr });
          }
        }
      }
    }
  }

  // Personal taken also counts toward debt portfolio weighted rate
  for (const l of loans) {
    if (l.type === 'taken') {
      const fin = getLoanFinancialDetails(l);
      if (!fin.isSettled && fin.totalBalance > 0) {
        weightedRateNum += fin.totalBalance * fin.interestRate;
        weightedRateDen += fin.totalBalance;
      }
    }
  }

  const totalDebtLiability = totalEmiOutstanding + personalSummary.takenOut;
  const totalReceivable = personalSummary.givenOut;
  const netBorrowingPosition = totalReceivable - totalDebtLiability;
  const weightedAvgRate = weightedRateDen > 0 ? Number((weightedRateNum / weightedRateDen).toFixed(2)) : 0;

  return {
    totalEmiOutstanding,
    totalEmiPrincipal,
    totalMonthlyEmi,
    totalDebtLiability,
    totalReceivable,
    netBorrowingPosition,
    weightedAvgRate,
    dueSoonEmis
  };
}

function _buildEmiCardHtml(el, metricsTotalDebt) {
  const out = toNum(el.outstanding ?? el.remainingAmount ?? 0);
  const orig = Math.max(out, toNum(el.principal || out));
  const paidOff = Math.max(0, orig - out);
  const paidPct = orig > 0 ? Math.min(100, Math.round((paidOff / orig) * 100)) : 0;
  const rate = toNum(el.interestRate ?? el.rate ?? 0);
  const emi = toNum(el.monthlyEmi ?? el.emiAmount ?? el.emi ?? 0);
  const tenure = parseInt(el.tenureMonths || 0, 10);
  const dueStr = el.nextDueDate || el.dueDate || '';

  const today = _parseLocalDateYMD(new Date().toISOString().slice(0, 10)) || new Date();
  let duePillHtml = '';
  if (out <= 0) {
    duePillHtml = `<span class="emi-due-pill settled">✅ Paid Off</span>`;
  } else if (dueStr) {
    const dueDt = _parseLocalDateYMD(dueStr);
    if (dueDt) {
      const days = Math.round((dueDt - today) / 86400000);
      if (days < 0) duePillHtml = `<span class="emi-due-pill overdue">⚠️ ${Math.abs(days)}d overdue</span>`;
      else if (days === 0) duePillHtml = `<span class="emi-due-pill soon">⏳ Due Today</span>`;
      else if (days <= 7) duePillHtml = `<span class="emi-due-pill soon">⏳ Due in ${days}d</span>`;
      else duePillHtml = `<span class="emi-due-pill ok">📅 Due ${escapeHtml(dueStr)}</span>`;
    }
  }

  const sharePct = metricsTotalDebt > 0 ? Math.round((out / metricsTotalDebt) * 100) : 0;
  const monthlyIntEst = Number(((out * (rate / 100)) / 12).toFixed(0));
  const emiPaidCount = Array.isArray(el.emiHistory) ? el.emiHistory.length : 0;
  const tenureFriendly = tenure > 0
    ? (tenure >= 12 ? `${Math.floor(tenure / 12)}y${tenure % 12 ? ` ${tenure % 12}m` : ''} (${tenure} mo)` : `${tenure} mo`)
    : '—';

  return `
    <div class="emi-enterprise-card ${out <= 0 ? 'settled' : ''}">
      <div class="emi-card-top">
        <div class="emi-card-id">
          <div class="emi-card-icon">🏦</div>
          <div style="min-width:0;">
            <div class="emi-card-title">${escapeHtml(el.name || 'EMI Loan')}</div>
            <div class="emi-card-sub">
              <span>${escapeHtml(el.type || 'Loan')}</span>
              ${el.lender ? `<span>· ${escapeHtml(el.lender)}</span>` : ''}
              ${el.accountNo ? `<span>· #${escapeHtml(el.accountNo)}</span>` : ''}
            </div>
          </div>
        </div>
        <div style="text-align:right;flex-shrink:0;">
          <div class="emi-card-bal" style="color:${out <= 0 ? 'var(--emerald)' : 'var(--rose)'};">${fmtINR(out)}</div>
          <div class="emi-card-share">${out > 0 && sharePct > 0 ? `${sharePct}% of total debt` : (out <= 0 ? 'Closed ✓' : 'Amount left')}</div>
        </div>
      </div>

      <div class="emi-progress-block">
        <div class="emi-progress-meta">
          <span>Paid off ${fmtINR(paidOff)} of ${fmtINR(orig)}</span>
          <span style="font-weight:700;color:var(--teal);">${paidPct}% cleared</span>
        </div>
        <div class="emi-progress-track">
          <div class="emi-progress-fill" style="width:${paidPct}%;"></div>
        </div>
      </div>

      <div class="emi-metrics-strip">
        <div>
          <span class="emi-m-lbl">Monthly EMI</span>
          <span class="emi-m-val">${emi > 0 ? fmtINR(emi) : '—'}</span>
        </div>
        <div>
          <span class="emi-m-lbl">Interest Rate</span>
          <span class="emi-m-val">${rate}% <small style="color:var(--text-3);">(~${fmtINR(monthlyIntEst)}/mo)</small></span>
        </div>
        <div>
          <span class="emi-m-lbl">Time Left</span>
          <span class="emi-m-val">${tenureFriendly}</span>
        </div>
        <div style="display:flex;align-items:center;justify-content:flex-end;">
          ${duePillHtml}
        </div>
      </div>

      <div class="emi-card-actions">
        ${out > 0 ? `<button type="button" class="emi-act-btn emi-act-pay" onclick="openPayEmiModal('${escapeHtml(String(el.id))}')">💳 Pay EMI</button>` : ''}
        <button type="button" class="emi-act-btn" onclick="openLoanScheduleModal('${escapeHtml(String(el.id))}')">📅 Schedule${emiPaidCount > 0 ? ` (${emiPaidCount})` : ''}</button>
        ${out > 0 ? `<button type="button" class="emi-act-btn" onclick="openLoanPrepaymentModal('${escapeHtml(String(el.id))}')">🧮 Save Interest</button>` : ''}
        <button type="button" class="emi-act-btn" onclick="openEditLiabilityModal('${escapeHtml(String(el.id))}')">✏️ Edit</button>
        <button type="button" class="emi-act-btn emi-act-del" onclick="deleteLiability('${escapeHtml(String(el.id))}')" title="Delete EMI Loan">🗑️</button>
      </div>
    </div>
  `;
}

function _buildLoanWhatsAppHref(phone, message) {
  const digits = String(phone || '').replace(/\D/g, '');
  const normalized = digits.length === 10 ? `91${digits}` : (digits.length > 10 && digits.length <= 15 ? digits : '');
  const encoded = encodeURIComponent(message);
  return normalized ? `https://wa.me/${normalized}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

function _buildPersonalSectionBodyHtml(loans, activeSubtab, searchQuery, viewMode) {
  let filteredLoans = loans.filter(l => {
    const fin = getLoanFinancialDetails(l);
    if (activeSubtab === 'given' && (l.type !== 'given' || fin.isSettled)) return false;
    if (activeSubtab === 'taken' && (l.type !== 'taken' || fin.isSettled)) return false;
    if (activeSubtab === 'overdue' && (!fin.isOverdue || fin.isSettled)) return false;
    if (activeSubtab === 'settled' && !fin.isSettled) return false;
    return true;
  });

  if (searchQuery) {
    filteredLoans = filteredLoans.filter(l =>
      (l.person || '').toLowerCase().includes(searchQuery) ||
      (l.category || '').toLowerCase().includes(searchQuery) ||
      (l.note || '').toLowerCase().includes(searchQuery) ||
      (l.loanAccount || '').toLowerCase().includes(searchQuery)
    );
  }

  filteredLoans.sort((a, b) => {
    const finA = getLoanFinancialDetails(a);
    const finB = getLoanFinancialDetails(b);
    if (!finA.isSettled && finB.isSettled) return -1;
    if (finA.isSettled && !finB.isSettled) return 1;
    if (!finA.isSettled && !finB.isSettled) {
      if (finA.isOverdue && !finB.isOverdue) return -1;
      if (!finA.isOverdue && finB.isOverdue) return 1;
      const dA = _parseLocalDateYMD(a.dueDate);
      const dB = _parseLocalDateYMD(b.dueDate);
      if (dA && dB) return dA - dB;
    }
    return (Date.parse(b.createdAt || b.startDate || 0) || 0) - (Date.parse(a.createdAt || a.startDate || 0) || 0);
  });

  if (viewMode === 'cards') {
    if (filteredLoans.length === 0) {
      return `
        <div class="tx-card" style="padding:32px 16px;text-align:center;color:var(--text-3);">
          <div style="font-size:30px;margin-bottom:6px;">🤝</div>
          <div style="font-size:14px;font-weight:600;color:var(--text-2);">${loans.length === 0 ? 'No Personal / Friend Loans Yet' : 'No matching personal loans'}</div>
          <div style="font-size:12px;margin:4px auto 12px;max-width:360px;">${loans.length === 0 ? 'Record money lent to or borrowed from friends & family with partial repayments & WhatsApp reminders.' : 'Try changing the subtab or clearing your search query.'}</div>
          ${loans.length === 0 ? `<button type="button" class="lm-btn lm-btn-primary" onclick="openAddLoanModal()">+ Add Personal Loan</button>` : ''}
        </div>`;
    }

    const today = _parseLocalDateYMD(new Date().toISOString().slice(0, 10)) || new Date();
    const cardsHtml = filteredLoans.map(l => {
      const fin = getLoanFinancialDetails(l);
      const isGiven = l.type === 'given';
      const totalTarget = fin.principal + fin.accruedInterest;
      const progressPct = totalTarget > 0 ? Math.min(100, Math.round((fin.totalRepaid / totalTarget) * 100)) : (fin.isSettled ? 100 : 0);
      const isExpanded = window._expandedLoanIds && window._expandedLoanIds.has(l.id);

      let dueStatusHtml = '';
      if (fin.isSettled) {
        dueStatusHtml = `<span style="font-size:11px;font-weight:600;color:var(--emerald);">Settled</span>`;
      } else if (l.dueDate) {
        const due = _parseLocalDateYMD(l.dueDate);
        if (due) {
          const days = Math.round((due - today) / 86400000);
          if (days < 0) dueStatusHtml = `<span style="color:var(--rose);font-weight:700;font-size:11px;">⚠️ ${Math.abs(days)}d overdue</span>`;
          else if (days === 0) dueStatusHtml = `<span style="color:var(--gold);font-weight:700;font-size:11px;">⏳ Due Today</span>`;
          else dueStatusHtml = `<span style="color:var(--text-3);font-size:11px;">Due in ${days}d</span>`;
        }
      }

      const repayments = Array.isArray(l.repayments) ? l.repayments : [];
      const repaymentsHtml = repayments.length > 0 ? repayments.map((r) => `
        <div style="display:flex;align-items:center;justify-content:space-between;padding:6px 0;border-bottom:1px solid rgba(255,255,255,0.05);font-size:11.5px;">
          <div>
            <span style="font-weight:600;color:var(--text);font-family:var(--font-m);">${escapeHtml(r.date || 'N/A')}</span>
            <span style="color:var(--text-3);margin-left:6px;">· ${escapeHtml(r.account || 'Cash')}</span>
            ${r.note ? `<span style="color:var(--text-3);margin-left:6px;font-style:italic;">"${escapeHtml(r.note)}"</span>` : ''}
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            <span style="font-family:var(--font-m);font-weight:700;color:var(--emerald);">+${fmtINR(r.amount)}</span>
            <button onclick="deleteLoanRepayment('${escapeHtml(String(l.id))}', '${escapeHtml(String(r.id))}')" title="Delete this payment entry" style="background:none;border:none;color:var(--rose);cursor:pointer;font-size:12px;padding:0 2px;">🗑️</button>
          </div>
        </div>
      `).join('') : '<div style="font-size:11px;color:var(--text-3);font-style:italic;padding:6px 0;">No partial repayments recorded yet.</div>';

      return `
        <div class="compact-loan-card ${fin.isSettled ? 'settled' : ''} ${fin.isOverdue && !fin.isSettled ? 'overdue' : ''} ${isExpanded ? 'expanded' : ''}" id="loan_card_${escapeHtml(String(l.id))}">
          <div class="compact-loan-head" onclick="toggleLoanExpand('${escapeHtml(String(l.id))}')">
            <div class="compact-loan-left">
              <div class="compact-loan-avatar ${isGiven ? 'given' : 'taken'}">
                ${escapeHtml((l.person || '?').charAt(0).toUpperCase())}
              </div>
              <div class="compact-loan-meta">
                <div class="compact-loan-name-row">
                  <span class="compact-loan-name">${escapeHtml(l.person || 'Unknown')}</span>
                  <span class="loan-badge ${isGiven ? 'badge-given' : 'badge-taken'}">${isGiven ? '💸 I Lent' : '📥 I Borrowed'}</span>
                  ${fin.interestRate > 0 ? `<span class="compact-loan-int-badge">${fin.interestRate}% p.a.</span>` : ''}
                </div>
                <div class="compact-loan-sub">
                  <span>${escapeHtml(l.category || 'Personal')}</span>
                  <span>·</span>
                  <span>${escapeHtml(l.loanAccount || 'Cash')}</span>
                  ${l.dueDate ? `<span>· Due ${escapeHtml(l.dueDate)}</span>` : ''}
                </div>
              </div>
            </div>

            <div class="compact-loan-center">
              <div class="compact-loan-prog-wrap">
                <div class="compact-loan-prog-bar" style="width:${progressPct}%;background:${isGiven ? 'linear-gradient(90deg, #10b981, #14b8a6)' : 'linear-gradient(90deg, #f43f5e, #fb7185)'};"></div>
              </div>
              <div class="compact-loan-prog-txt">
                ${progressPct}% repaid (${fmtINR(fin.totalRepaid)} / ${fmtINR(totalTarget)})
              </div>
            </div>

            <div class="compact-loan-right">
              <div class="compact-loan-bal" style="color:${fin.isSettled ? 'var(--text-3)' : (isGiven ? 'var(--emerald)' : 'var(--rose)')};">
                ${fmtINR(fin.totalBalance)}
              </div>
              <div class="compact-loan-status">
                ${fin.isSettled ? dueStatusHtml : `<span style="color:var(--text-3);">${isGiven ? 'To collect' : 'To pay'}</span> · ${dueStatusHtml}`}
              </div>
            </div>

            ${!fin.isSettled ? `
              <div class="compact-loan-quick" onclick="event.stopPropagation()">
                <button type="button" class="loan-quick-pill ${isGiven ? 'collect' : 'pay'}" onclick="openRepayLoanModal('${escapeHtml(String(l.id))}')" title="${isGiven ? 'Record money received' : 'Record payment made'}">${isGiven ? 'Collect' : 'Pay'}</button>
              </div>
            ` : ''}

            <span class="compact-loan-chevron ${isExpanded ? 'expanded' : ''}" title="Tap for payment history &amp; options">❯</span>
          </div>

          ${isExpanded ? `
            <div class="compact-loan-drawer">
              <div class="compact-loan-stats">
                <div class="compact-loan-stat-item">
                  <span class="compact-loan-stat-lbl">Loan Amount</span>
                  <span class="compact-loan-stat-val">${fmtINR(fin.principal)}</span>
                </div>
                <div class="compact-loan-stat-item">
                  <span class="compact-loan-stat-lbl">Interest Added</span>
                  <span class="compact-loan-stat-val ${fin.accruedInterest > 0 ? 'gold' : ''}">
                    ${fin.accruedInterest > 0 ? `+${fmtINR(fin.accruedInterest)} (${fin.interestRate}%)` : '₹0 (No interest)'}
                  </span>
                </div>
                <div class="compact-loan-stat-item">
                  <span class="compact-loan-stat-lbl">Remaining Balance</span>
                  <span class="compact-loan-stat-val">${fmtINR(fin.remainingPrincipal)}${fin.unpaidInterest > 0 ? ` + ${fmtINR(fin.unpaidInterest)} int.` : ''}</span>
                </div>
                <div class="compact-loan-stat-item">
                  <span class="compact-loan-stat-lbl">Already Repaid</span>
                  <span class="compact-loan-stat-val" style="color:var(--emerald);">${fmtINR(fin.totalRepaid)}</span>
                </div>
              </div>

              ${l.note ? `
                <div style="font-size:12px;color:var(--text-2);margin-bottom:12px;padding:6px 10px;background:rgba(255,255,255,0.03);border-radius:8px;border:1px solid var(--border);">
                  📝 <em>${escapeHtml(l.note)}</em>
                </div>
              ` : ''}

              <div style="margin-bottom:12px;">
                <div style="font-size:11px;font-weight:700;color:var(--text-3);text-transform:uppercase;margin-bottom:6px;display:flex;justify-content:space-between;align-items:center;">
                  <span>📜 Payment History</span>
                  <span>${fin.repaymentsCount} payment${fin.repaymentsCount === 1 ? '' : 's'}</span>
                </div>
                <div class="loan-history-list" style="background:var(--bg3);border-radius:8px;padding:8px 10px;max-height:160px;overflow-y:auto;border:1px solid var(--border);">
                  ${repaymentsHtml}
                </div>
              </div>

              <div class="compact-loan-actions">
                <div style="display:flex;gap:8px;flex-wrap:wrap;">
                  ${!fin.isSettled ? `
                    <button onclick="openRepayLoanModal('${escapeHtml(String(l.id))}')" style="background:${isGiven ? 'var(--emerald)' : '#3b82f6'};color:#000;border:none;border-radius:8px;padding:6px 14px;font-size:11.5px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:4px;">
                      💳 ${isGiven ? 'Record Collection' : 'Record Payment'}
                    </button>
                    ${!isGiven && l.upiId ? `<button onclick="openLoanUpiPayModal('${escapeHtml(String(l.id))}')" style="background:rgba(0,212,180,0.14);color:var(--teal);border:1px solid rgba(0,212,180,0.38);border-radius:8px;padding:6px 12px;font-size:11.5px;font-weight:700;cursor:pointer;" title="Pay ${escapeHtml(l.person || '')} via UPI or QR">⚡ Pay UPI</button>` : ''}
                    <button onclick="sendLoanWhatsAppReminder('${escapeHtml(String(l.id))}')" style="background:rgba(16,185,129,0.14);color:#10b981;border:1px solid rgba(16,185,129,0.35);border-radius:8px;padding:6px 12px;font-size:11.5px;font-weight:600;cursor:pointer;" title="Message via WhatsApp">📲 ${isGiven ? 'WhatsApp Remind' : 'Message'}</button>
                  ` : `
                    <button onclick="reopenLoanById('${escapeHtml(String(l.id))}')" style="background:var(--bg3);color:var(--text-2);border:1px solid var(--border);border-radius:8px;padding:6px 12px;font-size:11.5px;font-weight:600;cursor:pointer;">
                      🔄 Reopen Loan
                    </button>
                  `}
                  <button onclick="openEditLoanModalById('${escapeHtml(String(l.id))}')" style="background:var(--bg3);color:var(--text-2);border:1px solid var(--border);border-radius:8px;padding:6px 12px;font-size:11.5px;font-weight:600;cursor:pointer;">
                    ✏️ Edit
                  </button>
                </div>
                <button onclick="deleteLoanById('${escapeHtml(String(l.id))}')" title="Delete Loan" style="background:rgba(239,68,68,0.1);color:var(--rose);border:1px solid rgba(239,68,68,0.25);border-radius:8px;padding:6px 12px;font-size:11.5px;cursor:pointer;">
                  🗑️ Delete
                </button>
              </div>
            </div>
          ` : ''}
        </div>
      `;
    }).join('');

    return `<div class="compact-loans-list">${cardsHtml}</div>`;
  }

  // By-Person Net Summary View
  const groups = buildLoanGroups();
  const byPerson = {};
  groups.forEach(g => {
    if (!byPerson[g.person]) byPerson[g.person] = { given: 0, taken: 0, givenInterest: 0, takenInterest: 0, givenColl: 0, takenColl: 0, loans: [] };
    if (g.type === 'given') {
      byPerson[g.person].given += g.pendingAmt;
      byPerson[g.person].givenColl += g.collectedAmt;
      byPerson[g.person].givenInterest += g.totalInterest;
    } else {
      byPerson[g.person].taken += g.pendingAmt;
      byPerson[g.person].takenColl += g.collectedAmt;
      byPerson[g.person].takenInterest += g.totalInterest;
    }
    byPerson[g.person].loans.push(...g.loans);
  });

  let personEntries = Object.entries(byPerson);
  if (searchQuery) {
    personEntries = personEntries.filter(([p]) => p.toLowerCase().includes(searchQuery));
  }
  personEntries.sort((a, b) => (b[1].given + b[1].taken) - (a[1].given + a[1].taken));

  const personViewData = personEntries.map(([person, d]) => {
    const net = d.given - d.taken;
    const netColor2 = net > 0 ? 'var(--emerald)' : net < 0 ? 'var(--rose)' : 'var(--text-3)';
    const netLabel2 = net > 0 ? `You get ${fmtINR(net)}` : net < 0 ? `You owe ${fmtINR(Math.abs(net))}` : 'Settled';
    const overdueCount = d.loans.filter(l => {
      const fin = getLoanFinancialDetails(l);
      return !fin.isSettled && fin.isOverdue;
    }).length;

    const personLoanDetails = d.loans.map(l => {
      const fin = getLoanFinancialDetails(l);
      return `
        <div class="loan-detail-item" style="display:flex;align-items:center;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--border);gap:8px;flex-wrap:wrap;">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span style="font-size:14px;">${l.type === 'given' ? '💸' : '📥'}</span>
            <div>
              <div style="font-size:12.5px;font-weight:600;color:${l.type === 'given' ? 'var(--emerald)' : 'var(--rose)'};">
                ${l.type === 'given' ? 'Given' : 'Taken'}: ${fmtINR(fin.principal)}
                ${fin.interestRate > 0 ? `<span style="font-size:10px;color:var(--gold);margin-left:4px;">(${fin.interestRate}% · +${fmtINR(fin.accruedInterest)})</span>` : ''}
              </div>
              <div style="font-size:11px;color:var(--text-3);">
                Due: ${escapeHtml(l.dueDate || 'N/A')} · Bal: <strong>${fmtINR(fin.totalBalance)}</strong> · ${escapeHtml(l.category || 'Personal')}
                ${fin.isOverdue && !fin.isSettled ? '<span style="color:var(--rose);font-weight:700;"> · OVERDUE</span>' : ''}
                ${fin.isSettled ? '<span style="color:var(--emerald);"> · SETTLED</span>' : ''}
              </div>
            </div>
          </div>
          <div style="display:flex;gap:6px;">
            ${!fin.isSettled ? `<button onclick="openRepayLoanModal('${escapeHtml(String(l.id))}')" style="background:${l.type==='given'?'var(--emerald)':'#3b82f6'};color:#000;border:none;border-radius:6px;padding:3px 8px;font-size:11px;font-weight:600;cursor:pointer;">💳 Pay</button>` : ''}
            <button onclick="openEditLoanModalById('${escapeHtml(String(l.id))}')" style="background:#3b82f6;border:none;border-radius:6px;padding:3px 8px;font-size:11px;color:white;cursor:pointer;">✏️</button>
            <button onclick="deleteLoanById('${escapeHtml(String(l.id))}')" style="background:#ef4444;border:none;border-radius:6px;padding:3px 8px;font-size:11px;color:white;cursor:pointer;">🗑️</button>
          </div>
        </div>
      `;
    }).join('');

    const cleanPersonId = person.replace(/[^a-zA-Z0-9]/g, '_');
    return { person, d, net, netColor2, netLabel2, overdueCount, personLoanDetails, cleanPersonId };
  });

  const personRows = personViewData.map(({ person, d, net, netColor2, netLabel2, overdueCount, personLoanDetails, cleanPersonId }) => `
      <tr style="cursor:pointer;" onclick="togglePersonLoans('person_${cleanPersonId}')">
        <td>
          <div style="display:flex;align-items:center;gap:10px;">
            <div style="width:34px;height:34px;border-radius:50%;background:var(--surface);display:flex;align-items:center;justify-content:center;font-size:14px;font-weight:700;">
              ${escapeHtml(person.charAt(0).toUpperCase())}
            </div>
            <div>
              <div class="list-item-name" style="margin:0;font-weight:600;">${escapeHtml(person)}</div>
              <div class="list-item-sub" style="margin:0;font-size:11px;color:var(--text-3);">${d.loans.length} loan${d.loans.length !== 1 ? 's' : ''}
                ${overdueCount ? `<span style="color:var(--rose);font-weight:700;"> · ${overdueCount} overdue</span>` : ''}
              </div>
            </div>
          </div>
        </td>
        <td class="wealth-td-mono" style="color:var(--emerald);">
          ${d.given > 0 ? fmtINR(d.given) : '—'}
          ${d.givenColl > 0 ? `<br><span style="font-size:10px;color:var(--text-3);">+${fmtINR(d.givenColl)} coll.</span>` : ''}
        </td>
        <td class="wealth-td-mono" style="color:var(--rose);">
          ${d.taken > 0 ? fmtINR(d.taken) : '—'}
          ${d.takenColl > 0 ? `<br><span style="font-size:10px;color:var(--text-3);">+${fmtINR(d.takenColl)} repaid</span>` : ''}
        </td>
        <td class="wealth-td-mono" style="color:${netColor2};font-weight:700;">${netLabel2}</td>
        <td>
          <div style="display:flex;align-items:center;gap:8px;justify-content:flex-end;">
            ${net !== 0 ? `<button type="button" onclick="event.stopPropagation();sendPersonNetWhatsApp('${escapeHtml(person)}', ${d.given}, ${d.taken})" title="Share Net Balance Summary via WhatsApp" style="background:rgba(16,185,129,0.12);border:1px solid rgba(16,185,129,0.3);color:#10b981;border-radius:6px;padding:3px 8px;font-size:11px;cursor:pointer;">📲</button>` : ''}
            <span id="person_${cleanPersonId}_icon" style="color:var(--text-3);">▼</span>
          </div>
        </td>
      </tr>
      <tr id="person_${cleanPersonId}" style="display:none;">
        <td colspan="5" style="padding:0 0 10px 44px;">
          <div style="border-left:2px solid var(--border);padding-left:12px;">
            ${personLoanDetails || '<div class="text-slate-500 italic text-sm p-2">No loans for this person</div>'}
          </div>
        </td>
      </tr>
    `).join('');

  const personMobileCards = personViewData.map(({ person, d, net, netColor2, netLabel2, overdueCount, personLoanDetails, cleanPersonId }) => `
    <div class="loan-person-mob-card">
      <div class="loan-person-mob-head" onclick="togglePersonLoans('mob_person_${cleanPersonId}')">
        <div style="display:flex;align-items:center;gap:10px;min-width:0;">
          <div class="compact-loan-avatar ${net >= 0 ? 'given' : 'taken'}">${escapeHtml(person.charAt(0).toUpperCase())}</div>
          <div style="min-width:0;">
            <div style="font-weight:700;font-size:14px;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(person)}</div>
            <div style="font-size:11px;color:var(--text-3);">${d.loans.length} loan${d.loans.length !== 1 ? 's' : ''}${overdueCount ? ` · <span style="color:var(--rose);font-weight:700;">${overdueCount} overdue</span>` : ''}</div>
          </div>
        </div>
        <div style="text-align:right;flex-shrink:0;">
          <div style="font-family:var(--font-m);font-weight:800;font-size:13.5px;color:${netColor2};">${netLabel2}</div>
          <div style="font-size:10.5px;color:var(--text-3);">
            ${d.given > 0 ? `Lent ${fmtINR(d.given)}` : ''}${d.given > 0 && d.taken > 0 ? ' · ' : ''}${d.taken > 0 ? `Owe ${fmtINR(d.taken)}` : ''}
          </div>
        </div>
      </div>
      <div class="loan-person-mob-actions">
        ${net !== 0 ? `<button type="button" onclick="sendPersonNetWhatsApp('${escapeHtml(person)}', ${d.given}, ${d.taken})" class="loan-quick-pill collect">📲 Share Summary</button>` : '<span></span>'}
        <button type="button" onclick="togglePersonLoans('mob_person_${cleanPersonId}')" class="loan-quick-pill neutral">View Loans <span id="mob_person_${cleanPersonId}_icon">▼</span></button>
      </div>
      <div id="mob_person_${cleanPersonId}" style="display:none;border-top:1px solid var(--border);margin-top:8px;padding-top:6px;">
        ${personLoanDetails || '<div style="font-size:12px;color:var(--text-3);padding:6px 0;">No loans for this person</div>'}
      </div>
    </div>
  `).join('');

  return `
    <div class="tx-card loan-person-desktop-wrap" style="overflow-x:auto;">
      <table class="wealth-table">
        <thead>
          <tr>
            <th>PERSON</th>
            <th style="color:var(--emerald);">YOU GET BACK (LENT)</th>
            <th style="color:var(--rose);">YOU OWE (BORROWED)</th>
            <th>NET BALANCE</th>
            <th></th>
          </tr>
        </thead>
        <tbody id="loanPersonBody">${personRows || '<tr><td colspan="5" style="text-align:center;padding:20px;color:var(--text-3);">No person records found</td></tr>'}</tbody>
      </table>
    </div>
    <div class="loan-person-mobile-cards">
      ${personMobileCards || '<div class="tx-card" style="text-align:center;padding:20px;color:var(--text-3);">No person records found</div>'}
    </div>
  `;
}

function _buildLoanCalculatorsHtml() {
  return `
    <div class="loan-calc-studio">
      <div class="tx-card" style="padding:16px 18px;">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:14px;">
          <div>
            <h3 style="margin:0;font-size:15px;font-weight:700;color:var(--text);">🧮 Interactive Bank EMI Calculator</h3>
            <p style="margin:2px 0 0;font-size:11.5px;color:var(--text-3);">Test monthly EMI &amp; interest burden before taking a loan</p>
          </div>
          ${window.LM_DebtOptimizer ? `<button type="button" class="section-action" onclick="window.showPage ? window.showPage('debt-optimizer') : window.LM_DebtOptimizer.showModal()" style="padding:6px 12px;color:var(--lm-cobalt,#0f5ce8);border-color:rgba(15,92,232,0.35);">🎯 Launch Debt Optimizer</button>` : ''}
        </div>
        <div class="lm-grid-3" style="gap:10px;margin-bottom:14px;">
          <div>
            <label class="loan-form-label">LOAN AMOUNT (₹)</label>
            <input type="number" id="calcEmiPrin" class="form-input" value="1000000" min="1000" step="10000" oninput="window.recalcLoanStudio()" />
          </div>
          <div>
            <label class="loan-form-label">INTEREST RATE (% P.A.)</label>
            <input type="number" id="calcEmiRate" class="form-input" value="8.75" min="0" max="50" step="0.1" oninput="window.recalcLoanStudio()" />
          </div>
          <div>
            <label class="loan-form-label">TENURE (MONTHS)</label>
            <input type="number" id="calcEmiTenure" class="form-input" value="120" min="1" max="480" step="6" oninput="window.recalcLoanStudio()" />
          </div>
        </div>
        <div id="calcEmiLiveOut" style="background:var(--bg3);border:1px solid var(--border);border-radius:12px;padding:14px;"></div>
        <div style="display:flex;justify-content:flex-end;margin-top:12px;">
          <button type="button" class="lm-btn lm-btn-primary" onclick="window.createEmiLoanFromCalc()">🏦 Save as Active EMI Loan →</button>
        </div>
      </div>

      <div class="tx-card" style="padding:16px 18px;">
        <h3 style="margin:0 0 4px;font-size:15px;font-weight:700;color:var(--text);">⚡ Refinance / Rate-Drop Simulator</h3>
        <p style="margin:0 0 14px;font-size:11.5px;color:var(--text-3);">See how much you save by shifting an existing loan to a lower interest rate</p>
        <div class="lm-grid-2" style="gap:10px;margin-bottom:12px;">
          <div>
            <label class="loan-form-label">OUTSTANDING BAL (₹)</label>
            <input type="number" id="calcRefiBal" class="form-input" value="1500000" min="1000" step="10000" oninput="window.recalcLoanStudio()" />
          </div>
          <div>
            <label class="loan-form-label">REMAINING MONTHS</label>
            <input type="number" id="calcRefiTenure" class="form-input" value="120" min="1" max="420" oninput="window.recalcLoanStudio()" />
          </div>
          <div>
            <label class="loan-form-label">CURRENT RATE (%)</label>
            <input type="number" id="calcRefiCurR" class="form-input" value="9.5" step="0.1" oninput="window.recalcLoanStudio()" />
          </div>
          <div>
            <label class="loan-form-label">NEW OFFER RATE (%)</label>
            <input type="number" id="calcRefiNewR" class="form-input" value="8.35" step="0.1" oninput="window.recalcLoanStudio()" />
          </div>
        </div>
        <div id="calcRefiLiveOut" style="background:var(--bg3);border:1px solid var(--border);border-radius:12px;padding:14px;"></div>
      </div>
    </div>`;
}

// ------------------------------------------------------------
// 1. RENDER WEALTH LOANS (Bank-Grade Unified Loan Command Center)
// ------------------------------------------------------------
function renderWealthLoans(container) {
  if (!container) return;
  const loans = state.loans || [];
  const emiLoans = state.emi_loans || [];
  const s = getLoanSummary();
  const pm = _computeLoanPortfolioMetrics(loans, emiLoans, s);

  const activeMainTab = window._loanMainTab || 'overview';
  const activeSubtab = window._loanActiveSubtab || 'all';
  const searchQuery = (window._loanSearchQuery || '').trim().toLowerCase();
  const viewMode = window._loanViewMode || 'cards';

  const allCount = loans.length;
  const givenCount = loans.filter(l => l.type === 'given' && !getLoanFinancialDetails(l).isSettled).length;
  const takenCount = loans.filter(l => l.type === 'taken' && !getLoanFinancialDetails(l).isSettled).length;
  const overdueCount = loans.filter(l => {
    const fin = getLoanFinancialDetails(l);
    return fin.isOverdue && !fin.isSettled;
  }).length;
  const settledCount = loans.filter(l => getLoanFinancialDetails(l).isSettled).length;

  const netColor = pm.netBorrowingPosition >= 0 ? 'var(--emerald)' : 'var(--rose)';
  const netLabel = pm.netBorrowingPosition > 0 ? 'You get more' : pm.netBorrowingPosition < 0 ? 'You owe more' : 'All even';
  const collectedPct = s.totalGiven > 0 ? Math.round((s.collectedGiven / s.totalGiven) * 100) : 0;
  const urgentCount = s.overdue.length + pm.dueSoonEmis.length;

  const _wIco = (n, fb) => (window.LM_Icons?.svg ? window.LM_Icons.svg(n, { size: 14 }) : fb);
  const topActionBarHtml = `
    <div class="loan-command-header">
      <div class="loan-workspace-tabs" role="tablist">
        <button type="button" class="loan-ws-tab ${activeMainTab === 'overview' ? 'active' : ''}" onclick="setLoanMainTab('overview')">${_wIco('analytics', '📊')}<span>Overview</span></button>
        <button type="button" class="loan-ws-tab ${activeMainTab === 'emi' ? 'active' : ''}" onclick="setLoanMainTab('emi')">${_wIco('landmark', '🏦')}<span>Bank &amp; EMI (${emiLoans.length})</span></button>
        <button type="button" class="loan-ws-tab ${activeMainTab === 'personal' ? 'active' : ''}" onclick="setLoanMainTab('personal')">${_wIco('loans', '🤝')}<span>Friends &amp; Personal (${loans.length})</span></button>
        <button type="button" class="loan-ws-tab ${activeMainTab === 'calculators' ? 'active' : ''}" onclick="setLoanMainTab('calculators')">${_wIco('calculator', '🧮')}<span>EMI Tools</span></button>
      </div>
      <div class="loan-command-actions">
        <button type="button" class="lm-btn lm-btn-secondary" style="padding:7px 12px;font-size:12px;" onclick="openAddLiabilityModal()">${_wIco('landmark', '🏦')}<span>+ Bank EMI</span></button>
        <button type="button" class="lm-btn lm-btn-primary" style="padding:7px 12px;font-size:12px;" onclick="openAddLoanModal()">${_wIco('loans', '🤝')}<span>+ Friend Loan</span></button>
        ${window.LM_DebtOptimizer ? `<button type="button" class="lm-btn lm-btn-secondary lm-desktop-only-action" style="padding:7px 11px;font-size:12px;color:var(--lm-cobalt,#0f5ce8);border-color:rgba(15,92,232,0.35);" onclick="window.showPage ? window.showPage('debt-optimizer') : window.LM_DebtOptimizer.showModal()">${_wIco('compass', '🎯')}<span>Payoff Plan</span></button>` : ''}
        ${(loans.length + emiLoans.length) > 0 ? `<button type="button" class="lm-btn lm-btn-secondary lm-desktop-only-action" style="padding:7px 11px;font-size:12px;" onclick="exportLoansCSV()" title="Download loans summary as CSV">${_wIco('download', '📥')}<span>Export CSV</span></button>` : ''}
        <button type="button" class="lm-btn lm-btn-secondary lm-mobile-only-more lm-pressable" onclick="window.LM_openLoansMoreSheet && window.LM_openLoansMoreSheet()" aria-label="More Loan Tools" style="padding:7px 11px;font-size:14px;">⋮</button>
      </div>
    </div>`;

  const kpiRibbonHtml = `
    <div class="loan-kpi-grid">
      <div class="kpi-card rose" style="border-radius:12px;padding:11px 14px;background:var(--surface);border:1px solid var(--border);">
        <div style="font-size:10.5px;font-weight:700;color:var(--text-3);display:flex;justify-content:space-between;gap:4px;">
          <span>🏦 TOTAL DEBT LIABILITY</span>
          ${pm.totalMonthlyEmi > 0 ? `<span style="color:var(--rose);">${fmtINR(pm.totalMonthlyEmi)}/mo</span>` : ''}
        </div>
        <div style="color:var(--rose);font-size:clamp(16px,2vw,20px);font-weight:800;margin:3px 0;font-family:var(--font-m);">${fmtINR(pm.totalDebtLiability)}</div>
        <div style="font-size:10.5px;color:var(--text-3);">Money you owe · EMI ${fmtINR(pm.totalEmiOutstanding)} + Borrowed ${fmtINR(s.takenOut)}</div>
      </div>

      <div class="kpi-card emerald" style="border-radius:12px;padding:11px 14px;background:var(--surface);border:1px solid var(--border);">
        <div style="font-size:10.5px;font-weight:700;color:var(--text-3);display:flex;justify-content:space-between;gap:4px;">
          <span>💸 MONEY TO COLLECT</span>
          <span style="color:var(--emerald);">${collectedPct}% received</span>
        </div>
        <div style="color:var(--emerald);font-size:clamp(16px,2vw,20px);font-weight:800;margin:3px 0;font-family:var(--font-m);">${fmtINR(pm.totalReceivable)}</div>
        <div style="font-size:10.5px;color:var(--text-3);">Lent out: ${fmtINR(s.totalGiven)}${s.totalInterestGiven > 0 ? ` · +${fmtINR(s.totalInterestGiven)} Int` : ''}</div>
      </div>

      <div class="kpi-card teal" style="border-radius:12px;padding:11px 14px;background:var(--surface);border:1px solid var(--border);">
        <div style="font-size:10.5px;font-weight:700;color:var(--text-3);display:flex;justify-content:space-between;gap:4px;">
          <span>⚖️ NET LOAN BALANCE</span>
          <span style="color:${netColor};">${netLabel}</span>
        </div>
        <div style="color:${netColor};font-size:clamp(16px,2vw,20px);font-weight:800;margin:3px 0;font-family:var(--font-m);">${pm.netBorrowingPosition >= 0 ? '+' : ''}${fmtINR(pm.netBorrowingPosition)}</div>
        <div style="font-size:10.5px;color:var(--text-3);">${pm.weightedAvgRate > 0 ? `Avg loan rate: ${pm.weightedAvgRate}% p.a.` : 'What you get minus what you owe'}</div>
      </div>

      <div class="kpi-card ${urgentCount > 0 ? 'gold' : ''}" style="border-radius:12px;padding:11px 14px;background:var(--surface);border:1px solid var(--border);">
        <div style="font-size:10.5px;font-weight:700;color:var(--text-3);display:flex;justify-content:space-between;gap:4px;">
          <span>🔔 DUES &amp; REMINDERS</span>
          <span style="color:${urgentCount > 0 ? 'var(--gold)' : 'var(--emerald)'};">${urgentCount > 0 ? `${urgentCount} need action` : 'All on track'}</span>
        </div>
        <div style="color:${s.overdue.length > 0 ? 'var(--rose)' : 'var(--text)'};font-size:clamp(16px,2vw,20px);font-weight:800;margin:3px 0;font-family:var(--font-m);">${s.overdue.length} overdue · ${pm.dueSoonEmis.length} due ≤7d</div>
        <div style="font-size:10.5px;color:var(--text-3);">${emiLoans.length} Bank EMI · ${loans.length} Friend/Personal</div>
      </div>
    </div>`;

  const alertsBanner = (s.overdue.length || pm.dueSoonEmis.length) ? `
    <div class="loan-overdue-banner" style="background:rgba(251,113,133,0.1);border:1px solid rgba(251,113,133,0.32);border-radius:12px;padding:11px 14px;margin-bottom:14px;font-size:12.5px;color:var(--rose);display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
        <span style="font-size:17px;">⚠️</span>
        <div>
          ${s.overdue.length ? `<strong>${s.overdue.length} overdue personal loan${s.overdue.length !== 1 ? 's' : ''}</strong> (${s.overdue.slice(0, 3).map(l => `${escapeHtml(l.person)} ${fmtINR(getLoanFinancialDetails(l).totalBalance)}`).join(', ')})` : ''}
          ${s.overdue.length && pm.dueSoonEmis.length ? ' · ' : ''}
          ${pm.dueSoonEmis.length ? `<strong>${pm.dueSoonEmis.length} EMI${pm.dueSoonEmis.length !== 1 ? 's' : ''} due soon</strong>` : ''}
        </div>
      </div>
      ${s.overdue.length ? `<button type="button" class="loan-filter-pill" style="background:rgba(251,113,133,0.2);color:var(--rose);border:1px solid rgba(251,113,133,0.4);border-radius:8px;padding:4px 10px;font-size:11px;font-weight:600;cursor:pointer;" onclick="setLoanMainTab('personal');setLoanSubtab('overdue')">Review Overdue →</button>` : ''}
    </div>` : '';

  const emiCardsSection = `
    <div id="emiLoansSection" style="margin-bottom:18px;">
      <div class="section-heading" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
        <div class="section-title"><span class="dot" style="background:#38bdf8;"></span>🏦 Bank &amp; EMI Loans (${emiLoans.length})${pm.totalEmiOutstanding > 0 ? ` · <span style="color:var(--rose);font-family:var(--font-m);">${fmtINR(pm.totalEmiOutstanding)}</span>` : ''}</div>
        <button type="button" class="section-action" onclick="openAddLiabilityModal()" style="padding:5px 12px;">+ Add Bank EMI</button>
      </div>
      ${emiLoans.length > 0
        ? `<div id="emiLoansList" class="emi-cards-grid">${emiLoans.map(el => _buildEmiCardHtml(el, pm.totalDebtLiability)).join('')}</div>`
        : `<div class="tx-card" style="padding:18px;text-align:center;color:var(--text-3);font-size:12.5px;">No bank EMIs added yet. Add a Home, Car, Education, or Personal loan to track monthly payments &amp; interest savings.</div>`}
    </div>`;

  const personalHeaderControls = `
    <div class="section-heading" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
      <div class="section-title"><span class="dot" style="background:var(--emerald);"></span>🤝 Friends &amp; Personal Loans (${loans.length})</div>
      <button type="button" class="section-action" onclick="openAddLoanModal()" style="padding:5px 12px;">+ Add Friend Loan</button>
    </div>
    <div class="loan-nav-bar" style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:14px;flex-wrap:wrap;">
      <div class="loan-subtabs-scroll" style="display:flex;align-items:center;gap:6px;overflow-x:auto;flex-wrap:nowrap;padding-bottom:4px;max-width:100%;-webkit-overflow-scrolling:touch;">
        <button class="loan-tab-btn ${activeSubtab === 'all' ? 'active' : ''}" onclick="setLoanSubtab('all')">${window.LM_Icons?.svg ? window.LM_Icons.svg('layout-grid', { size: 13 }) : ''} All <span class="loan-badge">${allCount}</span></button>
        <button class="loan-tab-btn ${activeSubtab === 'given' ? 'active' : ''}" onclick="setLoanSubtab('given')">${window.LM_Icons?.svg ? window.LM_Icons.svg('arrow-up-right', { size: 13 }) : '💸'} I Lent <span class="loan-badge">${givenCount}</span></button>
        <button class="loan-tab-btn ${activeSubtab === 'taken' ? 'active' : ''}" onclick="setLoanSubtab('taken')">${window.LM_Icons?.svg ? window.LM_Icons.svg('arrow-down-left', { size: 13 }) : '📥'} I Borrowed <span class="loan-badge">${takenCount}</span></button>
        <button class="loan-tab-btn ${activeSubtab === 'overdue' ? 'active' : ''}" onclick="setLoanSubtab('overdue')">${window.LM_Icons?.svg ? window.LM_Icons.svg('alert-triangle', { size: 13 }) : '⚠️'} Overdue <span class="loan-badge ${overdueCount > 0 ? 'badge-warn' : ''}">${overdueCount}</span></button>
        <button class="loan-tab-btn ${activeSubtab === 'settled' ? 'active' : ''}" onclick="setLoanSubtab('settled')">${window.LM_Icons?.svg ? window.LM_Icons.svg('check-circle', { size: 13 }) : '✅'} Settled <span class="loan-badge">${settledCount}</span></button>
      </div>
      <div class="loan-controls-wrap" style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;flex-grow:1;justify-content:flex-end;">
        <div class="loan-search-wrap" style="position:relative;min-width:180px;flex:1;max-width:280px;">
          <span style="position:absolute;left:10px;top:50%;transform:translateY(-50%);color:var(--text-3);font-size:12px;pointer-events:none;">🔍</span>
          <input type="text" id="loanSearchInput" class="loan-search-input" placeholder="Search friend or note..." value="${escapeHtml(window._loanSearchQuery || '')}" oninput="handleLoanSearch(this.value)" style="width:100%;padding:6px 28px 6px 30px;font-size:12px;border-radius:10px;border:1px solid var(--border);background:var(--bg3);color:var(--text);" />
          ${window._loanSearchQuery ? `<button type="button" onclick="handleLoanSearch('', true)" style="position:absolute;right:8px;top:50%;transform:translateY(-50%);background:none;border:none;color:var(--text-3);font-size:14px;cursor:pointer;">×</button>` : ''}
        </div>
        <div class="loan-view-toggle" style="display:inline-flex;background:var(--bg3);padding:3px;border-radius:10px;border:1px solid var(--border);">
          <button class="loan-view-btn ${viewMode === 'cards' ? 'active' : ''}" onclick="setLoanViewMode('cards')" style="padding:4px 10px;border-radius:7px;border:none;font-size:12px;font-weight:600;cursor:pointer;background:${viewMode === 'cards' ? 'var(--teal)' : 'transparent'};color:${viewMode === 'cards' ? '#000' : 'var(--text-3)'};">📇 Cards</button>
          <button class="loan-view-btn ${viewMode === 'people' ? 'active' : ''}" onclick="setLoanViewMode('people')" style="padding:4px 10px;border-radius:7px;border:none;font-size:12px;font-weight:600;cursor:pointer;background:${viewMode === 'people' ? 'var(--teal)' : 'transparent'};color:${viewMode === 'people' ? '#000' : 'var(--text-3)'};">👥 By Person</button>
        </div>
      </div>
    </div>`;

  const personalBodyHtml = `<div id="loanPersonalBodyWrap">${_buildPersonalSectionBodyHtml(loans, activeSubtab, searchQuery, viewMode)}</div>`;

  const emptyGuideHtml = (emiLoans.length === 0 && loans.length === 0) ? `
    <div class="loan-welcome-guide">
      <div class="loan-guide-head">
        <h3>Start tracking your loans in 10 seconds</h3>
        <p>Pick the type of loan you want to record:</p>
      </div>
      <div class="loan-guide-cards">
        <div class="loan-guide-card">
          <div class="loan-guide-ico">🏦</div>
          <div class="loan-guide-title">Bank / EMI Loan</div>
          <div class="loan-guide-desc">Home, Car, Education, or Personal bank loan with fixed monthly EMIs and interest schedule.</div>
          <button type="button" class="lm-btn lm-btn-secondary" style="width:100%;" onclick="openAddLiabilityModal()">+ Add Bank EMI Loan</button>
        </div>
        <div class="loan-guide-card">
          <div class="loan-guide-ico">🤝</div>
          <div class="loan-guide-title">Friend / Personal Loan</div>
          <div class="loan-guide-desc">Money you lent or borrowed from friends &amp; family — with partial payments and WhatsApp reminders.</div>
          <button type="button" class="lm-btn lm-btn-primary" style="width:100%;" onclick="openAddLoanModal()">+ Add Friend Loan</button>
        </div>
      </div>
    </div>` : '';

  let workspaceHtml = '';
  if (activeMainTab === 'emi') {
    workspaceHtml = emiCardsSection;
  } else if (activeMainTab === 'personal') {
    workspaceHtml = personalHeaderControls + personalBodyHtml;
  } else if (activeMainTab === 'calculators') {
    workspaceHtml = _buildLoanCalculatorsHtml();
  } else {
    workspaceHtml = alertsBanner + (emptyGuideHtml || (emiCardsSection + personalHeaderControls + personalBodyHtml));
  }

  container.innerHTML = `
    ${topActionBarHtml}
    ${kpiRibbonHtml}
    ${workspaceHtml}
  `;

  if (activeMainTab === 'calculators' && typeof window.recalcLoanStudio === 'function') {
    window.recalcLoanStudio();
  }
  ensureFAB();
}

// ------------------------------------------------------------
// 2. LOAN NAVIGATION & FILTER HELPERS
// ------------------------------------------------------------
function setLoanMainTab(tab) {
  window._loanMainTab = tab || 'overview';
  const wealthContainer = document.querySelector('#wealth-tab-content') || document.querySelector('#loansOverview');
  if (wealthContainer) renderWealthLoans(wealthContainer);
}

function setLoanSubtab(subtab) {
  window._loanActiveSubtab = subtab;
  const wealthContainer = document.querySelector('#wealth-tab-content') || document.querySelector('#loansOverview');
  if (wealthContainer) renderWealthLoans(wealthContainer);
}

function handleLoanSearch(val, forceFull = false) {
  window._loanSearchQuery = val || '';
  const bodyWrap = document.getElementById('loanPersonalBodyWrap');
  if (bodyWrap && !forceFull) {
    // Focus-safe partial DOM update: keeps input focus & mobile keyboard open!
    bodyWrap.innerHTML = _buildPersonalSectionBodyHtml(
      state.loans || [],
      window._loanActiveSubtab || 'all',
      (window._loanSearchQuery || '').trim().toLowerCase(),
      window._loanViewMode || 'cards'
    );
    return;
  }
  const wealthContainer = document.querySelector('#wealth-tab-content') || document.querySelector('#loansOverview');
  if (wealthContainer) renderWealthLoans(wealthContainer);
}

function setLoanViewMode(mode) {
  window._loanViewMode = mode;
  const wealthContainer = document.querySelector('#wealth-tab-content') || document.querySelector('#loansOverview');
  if (wealthContainer) renderWealthLoans(wealthContainer);
}

function toggleLoanExpand(loanId) {
  if (!loanId) return;
  window._expandedLoanIds = window._expandedLoanIds || new Set();
  if (window._expandedLoanIds.has(loanId)) {
    window._expandedLoanIds.delete(loanId);
  } else {
    window._expandedLoanIds.add(loanId);
  }
  const bodyWrap = document.getElementById('loanPersonalBodyWrap');
  if (bodyWrap) {
    bodyWrap.innerHTML = _buildPersonalSectionBodyHtml(
      state.loans || [],
      window._loanActiveSubtab || 'all',
      (window._loanSearchQuery || '').trim().toLowerCase(),
      window._loanViewMode || 'cards'
    );
    return;
  }
  const wealthContainer = document.querySelector('#wealth-tab-content') || document.querySelector('#loansOverview');
  if (wealthContainer) renderWealthLoans(wealthContainer);
}
window.toggleLoanExpand = toggleLoanExpand;

window.recalcLoanStudio = function () {
  const prin = parseFloat(document.getElementById('calcEmiPrin')?.value) || 0;
  const rate = parseFloat(document.getElementById('calcEmiRate')?.value) || 0;
  const tenure = parseInt(document.getElementById('calcEmiTenure')?.value, 10) || 0;
  const emiOut = document.getElementById('calcEmiLiveOut');
  if (emiOut && window.LM_Amortization) {
    const sched = window.LM_Amortization.generateSchedule(prin, rate, tenure);
    const totalPay = sched.totalPayment || (prin + sched.totalInterest);
    const intPct = totalPay > 0 ? Math.round((sched.totalInterest / totalPay) * 100) : 0;
    emiOut.innerHTML = `
      <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;text-align:center;">
        <div>
          <div style="font-size:10px;color:var(--text-3);text-transform:uppercase;">Monthly EMI</div>
          <div style="font-size:16px;font-weight:800;color:var(--teal);font-family:var(--font-m);margin-top:2px;">${fmtINR(sched.emi)}</div>
        </div>
        <div>
          <div style="font-size:10px;color:var(--text-3);text-transform:uppercase;">Total Interest (${intPct}%)</div>
          <div style="font-size:16px;font-weight:800;color:var(--gold);font-family:var(--font-m);margin-top:2px;">${fmtINR(sched.totalInterest)}</div>
        </div>
        <div>
          <div style="font-size:10px;color:var(--text-3);text-transform:uppercase;">Total Payable</div>
          <div style="font-size:16px;font-weight:800;color:var(--text);font-family:var(--font-m);margin-top:2px;">${fmtINR(totalPay)}</div>
        </div>
      </div>
      <div style="height:6px;background:rgba(16,185,129,0.28);border-radius:99px;overflow:hidden;margin-top:10px;">
        <div style="height:100%;width:${intPct}%;background:var(--gold);border-radius:99px;"></div>
      </div>
      <div style="display:flex;justify-content:space-between;font-size:10.5px;color:var(--text-3);margin-top:4px;">
        <span>🟢 Principal (${100 - intPct}%)</span><span>🟡 Interest (${intPct}%)</span>
      </div>`;
  }

  const rBal = parseFloat(document.getElementById('calcRefiBal')?.value) || 0;
  const rTen = parseInt(document.getElementById('calcRefiTenure')?.value, 10) || 0;
  const rCur = parseFloat(document.getElementById('calcRefiCurR')?.value) || 0;
  const rNew = parseFloat(document.getElementById('calcRefiNewR')?.value) || 0;
  const refiOut = document.getElementById('calcRefiLiveOut');
  if (refiOut && window.LM_Amortization?.calculateRefinanceComparison) {
    const cmp = window.LM_Amortization.calculateRefinanceComparison(rBal, rCur, rNew, rTen);
    refiOut.innerHTML = `
      <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;text-align:center;">
        <div>
          <div style="font-size:10px;color:var(--text-3);text-transform:uppercase;">New EMI</div>
          <div style="font-size:15px;font-weight:800;color:var(--teal);font-family:var(--font-m);">${fmtINR(cmp.newEmi)}</div>
        </div>
        <div>
          <div style="font-size:10px;color:var(--text-3);text-transform:uppercase;">Monthly Savings</div>
          <div style="font-size:15px;font-weight:800;color:var(--emerald);font-family:var(--font-m);">${cmp.monthlySavings >= 0 ? '+' : ''}${fmtINR(cmp.monthlySavings)}</div>
        </div>
        <div>
          <div style="font-size:10px;color:var(--text-3);text-transform:uppercase;">Total Interest Saved</div>
          <div style="font-size:15px;font-weight:800;color:var(--emerald);font-family:var(--font-m);">${fmtINR(cmp.grossInterestSaved)}</div>
        </div>
      </div>`;
  }
};

window.createEmiLoanFromCalc = function () {
  const p = parseFloat(document.getElementById('calcEmiPrin')?.value) || 0;
  const r = parseFloat(document.getElementById('calcEmiRate')?.value) || 0;
  const n = parseInt(document.getElementById('calcEmiTenure')?.value, 10) || 60;
  const emi = window.LM_Amortization ? window.LM_Amortization.calculateEMI(p, r, n) : 0;
  openAddLiabilityModal({ principal: p, outstanding: p, interestRate: r, tenureMonths: n, monthlyEmi: emi });
};

window.sendPersonNetWhatsApp = function (person, givenAmt, takenAmt) {
  const net = givenAmt - takenAmt;
  const summaryLine = net > 0
    ? `Net balance to receive: ${fmtINR(net)} (Lent ${fmtINR(givenAmt)} − Borrowed ${fmtINR(takenAmt)})`
    : `Net balance to pay: ${fmtINR(Math.abs(net))} (Borrowed ${fmtINR(takenAmt)} − Lent ${fmtINR(givenAmt)})`;
  const msg = `Hi ${person}, quick loan summary: ${summaryLine}. Let me know once convenient. Thanks!`;
  const matchingLoan = (state.loans || []).find(l => (l.person || '').trim().toLowerCase() === String(person || '').trim().toLowerCase() && l.phone);
  window.open(_buildLoanWhatsAppHref(matchingLoan?.phone || '', msg), '_blank', 'noopener');
};

window.exportLoansCSV = function () {
  const rows = [];
  const safeCsv = typeof window._csvSafeVal === 'function' ? window._csvSafeVal : (v => String(v == null ? '' : v));
  (state.emi_loans || []).forEach(e => {
    rows.push({
      Category: 'Bank / EMI Loan',
      NameOrPerson: safeCsv(e.name || 'EMI Loan'),
      Type: safeCsv(e.type || 'Loan'),
      LenderOrAccount: safeCsv(e.lender || ''),
      Principal: toNum(e.principal || e.outstanding || 0),
      Outstanding: toNum(e.outstanding ?? e.remainingAmount ?? 0),
      InterestRatePct: toNum(e.interestRate || 0),
      MonthlyEMI: toNum(e.monthlyEmi || 0),
      DueDate: safeCsv(e.nextDueDate || e.dueDate || ''),
      Status: toNum(e.outstanding || 0) <= 0 ? 'Closed' : 'Active'
    });
  });
  (state.loans || []).forEach(l => {
    const fin = getLoanFinancialDetails(l);
    rows.push({
      Category: 'Personal / P2P',
      NameOrPerson: safeCsv(l.person || ''),
      Type: l.type === 'given' ? 'I Lent' : 'I Borrowed',
      LenderOrAccount: safeCsv(l.loanAccount || 'Cash'),
      Principal: fin.principal,
      Outstanding: fin.totalBalance,
      InterestRatePct: fin.interestRate,
      MonthlyEMI: 0,
      DueDate: safeCsv(l.dueDate || ''),
      Status: fin.isSettled ? 'Settled' : (fin.isOverdue ? 'Overdue' : 'Active')
    });
  });
  const csv = typeof arrayToCSV === 'function' && rows.length
    ? arrayToCSV(rows)
    : 'Category,NameOrPerson,Type,LenderOrAccount,Principal,Outstanding,InterestRatePct,MonthlyEMI,DueDate,Status\n';
  const filename = `loans-portfolio-${new Date().toISOString().slice(0, 10)}.csv`;
  if (window.AndroidBridge && typeof window.AndroidBridge.saveExportFile === 'function') {
    try {
      window.AndroidBridge.saveExportFile(filename, 'text/csv', csv);
      if (typeof showToast === 'function') showToast(`Exported ${rows.length} loan record(s) to CSV`, 'success');
      return;
    } catch (_) {}
  }
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 4000);
  if (typeof showToast === 'function') showToast(`Exported ${rows.length} loan record(s) to CSV`, 'success');
};

function toggleLoanHistory(loanId) {
  const el = document.getElementById(`loan_history_${loanId}`);
  if (el) {
    el.style.display = el.style.display === 'none' ? 'block' : 'none';
  }
}

// ------------------------------------------------------------
// 3. MODAL INTERACTIVE CONTROLS FOR ADD / EDIT LOAN
// ------------------------------------------------------------
function selectLoanModalType(type, prefix = '') {
  const typeInput = document.getElementById(prefix + 'loanTypePopup') || document.getElementById(prefix + 'edit_loanTypePopup');
  if (typeInput) typeInput.value = type;

  const cardGiven = document.getElementById(prefix + 'loanTypeCard_given');
  const cardTaken = document.getElementById(prefix + 'loanTypeCard_taken');
  if (cardGiven && cardTaken) {
    cardGiven.classList.toggle('active', type === 'given');
    cardTaken.classList.toggle('active', type === 'taken');
  }

  const iconEl = document.getElementById(prefix + 'loanModalHeaderIcon');
  if (iconEl) iconEl.textContent = type === 'given' ? '💸' : '📥';

  const txHintEl = document.getElementById(prefix + 'loanTxLedgerHint');
  if (txHintEl) {
    txHintEl.textContent = type === 'given'
      ? 'Logs Debit (−) outflow in Transactions Ledger'
      : 'Logs Credit (+) inflow in Transactions Ledger';
  }

  updateLoanFormState(prefix);
}

function toggleLoanContactChip(person, prefix = '') {
  const wrap = document.getElementById(prefix + 'loanContactChipsWrap');
  if (!wrap) return;
  const chip = wrap.querySelector(`.loan-contact-chip[data-person="${CSS.escape(person)}"]`);
  if (chip) {
    chip.classList.toggle('active');
  }
  updateLoanFormState(prefix);
}

function filterLoanContactChips(prefix = '') {
  const searchInput = document.getElementById(prefix + 'loanContactSearchInput');
  const q = (searchInput ? searchInput.value : '').toLowerCase().trim();
  const wrap = document.getElementById(prefix + 'loanContactChipsWrap');
  if (!wrap) return;
  wrap.querySelectorAll('.loan-contact-chip').forEach(chip => {
    const name = (chip.getAttribute('data-person') || '').toLowerCase();
    chip.style.display = !q || name.includes(q) ? 'inline-flex' : 'none';
  });
}

function handleLoanContactInputKeydown(e, prefix = '') {
  if (e.key === 'Enter') {
    e.preventDefault();
    addNewContactChipFromInput(prefix);
  }
}

async function addNewContactChipFromInput(prefix = '') {
  const searchInput = document.getElementById(prefix + 'loanContactSearchInput');
  const name = (searchInput ? searchInput.value : '').trim();
  if (!name) return;

  const wrap = document.getElementById(prefix + 'loanContactChipsWrap');
  if (!wrap) return;

  let chip = wrap.querySelector(`.loan-contact-chip[data-person="${CSS.escape(name)}"]`);
  if (!chip) {
    chip = document.createElement('div');
    chip.className = 'loan-contact-chip active';
    chip.setAttribute('data-person', name);
    chip.onclick = () => toggleLoanContactChip(name, prefix);
    chip.innerHTML = `
      <span class="loan-contact-avatar">${name.charAt(0).toUpperCase()}</span>
      <span class="loan-contact-name">${escapeHtml(name)}</span>
      <span class="loan-contact-check">✓</span>
    `;
    wrap.prepend(chip);

    state.dropdowns.persons = state.dropdowns.persons || [];
    if (!state.dropdowns.persons.includes(name)) {
      state.dropdowns.persons.push(name);
      if (typeof put === 'function') await put('dropdowns', state.dropdowns);
    }
  } else {
    chip.classList.add('active');
    chip.style.display = 'inline-flex';
  }

  if (searchInput) searchInput.value = '';
  filterLoanContactChips(prefix);
  updateLoanFormState(prefix);
}

function addLoanAmountPreset(delta, prefix = '') {
  const input = document.getElementById(prefix + 'loanAmountPopup') || document.getElementById(prefix + 'editLoanAmount');
  if (!input) return;
  const current = toNum(input.value);
  input.value = (current + delta).toFixed(2);
  updateLoanFormState(prefix);
}

function setLoanRatePreset(rate, prefix = '') {
  const input = document.getElementById(prefix + 'loanInterestRate') || document.getElementById(prefix + 'edit_loanInterestRate');
  if (input) {
    input.value = rate > 0 ? rate : '';
  }
  const presetContainer = document.getElementById(prefix + 'loanRatePresets') || document.getElementById(prefix + 'edit_loanRatePresets');
  if (presetContainer) {
    presetContainer.querySelectorAll('.loan-chip-btn').forEach(btn => {
      const btnRate = parseFloat(btn.getAttribute('data-rate'));
      btn.classList.toggle('active', btnRate === rate);
    });
  }
  updateLoanFormState(prefix);
}

function setLoanTenurePreset(days, prefix = '') {
  const startInput = document.getElementById(prefix + 'loanStartDate') || document.getElementById(prefix + 'edit_loanStartDate');
  const dueInput = document.getElementById(prefix + 'loanDueDatePopup') || document.getElementById(prefix + 'editLoanDueDate');
  
  let start = new Date(startInput && startInput.value ? startInput.value : Date.now());
  if (isNaN(start.getTime())) start = new Date();
  
  const due = new Date(start);
  due.setDate(due.getDate() + days);
  
  if (dueInput) {
    dueInput.value = due.toISOString().split('T')[0];
  }
  
  const tenureContainer = document.getElementById(prefix + 'loanTenurePresets') || document.getElementById(prefix + 'edit_loanTenurePresets');
  if (tenureContainer) {
    tenureContainer.querySelectorAll('.loan-chip-btn').forEach(btn => {
      const btnDays = parseInt(btn.getAttribute('data-days'), 10);
      btn.classList.toggle('active', btnDays === days);
    });
  }
  
  updateLoanFormState(prefix);
}

function toggleLoanAdvancedOptions(prefix = '') {
  const body = document.getElementById(prefix + 'loanAdvancedBody') || document.getElementById(prefix + 'edit_loanAdvancedBody');
  const icon = document.getElementById(prefix + 'loanAdvancedIcon') || document.getElementById(prefix + 'edit_loanAdvancedIcon');
  if (!body) return;
  const isHidden = body.style.display === 'none';
  body.style.display = isHidden ? 'block' : 'none';
  if (icon) icon.textContent = isHidden ? '▲' : '▼';
}

function updateLoanFormState(prefix = '') {
  const amountInput = document.getElementById(prefix + 'loanAmountPopup') || document.getElementById(prefix + 'editLoanAmount');
  const rateInput = document.getElementById(prefix + 'loanInterestRate') || document.getElementById(prefix + 'edit_loanInterestRate');
  const startInput = document.getElementById(prefix + 'loanStartDate') || document.getElementById(prefix + 'edit_loanStartDate');
  const dueInput = document.getElementById(prefix + 'loanDueDatePopup') || document.getElementById(prefix + 'editLoanDueDate');
  const typeInput = document.getElementById(prefix + 'loanTypePopup') || document.getElementById(prefix + 'edit_loanTypePopup');
  const previewBox = document.getElementById(prefix + 'loanInterestPreviewBox') || document.getElementById(prefix + 'edit_loanInterestPreviewBox');
  const splitIndicator = document.getElementById(prefix + 'loanSplitIndicator');
  const countLabel = document.getElementById(prefix + 'loanPersonSelectedCount');
  const daysBadge = document.getElementById(prefix + 'loanDaysBadge') || document.getElementById(prefix + 'edit_loanDaysBadge');
  const submitBtnText = document.getElementById(prefix + 'loanSubmitBtnText') || document.getElementById(prefix + 'edit_loanSubmitBtnText');

  const P = toNum(amountInput ? amountInput.value : 0);
  const r = toNum(rateInput ? rateInput.value : 0);
  const type = typeInput ? typeInput.value : 'given';
  const isGiven = type === 'given';

  const wrap = document.getElementById(prefix + 'loanContactChipsWrap');
  const selectedChips = wrap ? wrap.querySelectorAll('.loan-contact-chip.active') : [];
  const selectedCount = selectedChips.length;

  if (countLabel) {
    countLabel.textContent = selectedCount === 0 ? '0 selected' : `${selectedCount} contact${selectedCount > 1 ? 's' : ''} selected`;
    countLabel.style.color = selectedCount > 0 ? 'var(--teal)' : 'var(--text-3)';
  }

  if (splitIndicator) {
    if (selectedCount > 1 && P > 0) {
      const splitVal = (P / selectedCount).toFixed(2);
      splitIndicator.style.display = 'block';
      splitIndicator.innerHTML = `👥 Split between <strong>${selectedCount} people</strong>: <span style="color:var(--emerald);font-weight:700;">${fmtINR(splitVal)} each</span>`;
    } else {
      splitIndicator.style.display = 'none';
    }
  }

  let tenureDays = 0;
  const startVal = startInput ? startInput.value : '';
  const dueVal = dueInput ? dueInput.value : '';
  if (startVal && dueVal) {
    const s = new Date(startVal);
    const d = new Date(dueVal);
    if (!isNaN(s.getTime()) && !isNaN(d.getTime())) {
      s.setHours(0,0,0,0);
      d.setHours(0,0,0,0);
      tenureDays = Math.round((d - s) / (1000 * 60 * 60 * 24));
    }
  }

  if (daysBadge) {
    if (tenureDays > 0) {
      daysBadge.style.display = 'inline-flex';
      daysBadge.style.background = 'rgba(20, 184, 166, 0.12)';
      daysBadge.style.color = 'var(--teal)';
      daysBadge.textContent = `⏳ ${tenureDays} days`;
    } else if (tenureDays === 0 && startVal && dueVal) {
      daysBadge.style.display = 'inline-flex';
      daysBadge.style.background = 'rgba(234, 179, 8, 0.12)';
      daysBadge.style.color = 'var(--gold)';
      daysBadge.textContent = '⏳ Due Today';
    } else if (tenureDays < 0) {
      daysBadge.style.display = 'inline-flex';
      daysBadge.style.background = 'rgba(251, 113, 133, 0.12)';
      daysBadge.style.color = 'var(--rose)';
      daysBadge.textContent = `⚠️ ${Math.abs(tenureDays)}d past due`;
    } else {
      daysBadge.style.display = 'none';
    }
  }

  if (previewBox) {
    if (P > 0 && r > 0) {
      previewBox.style.display = 'block';
      const monthlyInt = (P * (r / 100)) / 12;
      const annualInt = P * (r / 100);
      const tenureInt = tenureDays > 0 ? P * (r / 100) * (tenureDays / 365) : annualInt;
      const totalPayable = P + tenureInt;

      previewBox.innerHTML = `
        <div class="loan-calc-container">
          <div class="loan-calc-header">
            <span class="loan-calc-badge">✨ ${r}% p.a. Simple Interest</span>
            <span style="font-size:11px;color:var(--text-3);">${tenureDays > 0 ? `${tenureDays} days tenure` : 'Annual estimate'}</span>
          </div>
          <div class="loan-calc-grid">
            <div class="loan-calc-tile">
              <span class="loan-calc-tile-label">Monthly Interest</span>
              <span class="loan-calc-tile-val">${fmtINR(monthlyInt)} <small>/mo</small></span>
            </div>
            <div class="loan-calc-tile">
              <span class="loan-calc-tile-label">Annual Interest</span>
              <span class="loan-calc-tile-val">${fmtINR(annualInt)} <small>/yr</small></span>
            </div>
            <div class="loan-calc-tile">
              <span class="loan-calc-tile-label">Interest to Due Date</span>
              <span class="loan-calc-tile-val" style="color:var(--gold);">+${fmtINR(tenureInt)}</span>
            </div>
            <div class="loan-calc-tile highlight">
              <span class="loan-calc-tile-label">Total ${isGiven ? 'Receivable' : 'Repayable'}</span>
              <span class="loan-calc-tile-val" style="color:var(--emerald);font-size:14.5px;">${fmtINR(totalPayable)}</span>
            </div>
          </div>
          <div class="loan-calc-footer">
            <span>Principal: <strong>${fmtINR(P)}</strong></span>
            <span>+</span>
            <span>Interest: <strong>${fmtINR(tenureInt)}</strong></span>
            <span>=</span>
            <span style="color:var(--emerald);font-weight:700;">${fmtINR(totalPayable)}</span>
          </div>
        </div>
      `;
    } else {
      previewBox.style.display = 'none';
    }
  }

  if (submitBtnText) {
    if (prefix.includes('edit')) {
      submitBtnText.textContent = `💾 Save Changes ${P > 0 ? '· ' + fmtINR(P) : ''}`;
    } else {
      submitBtnText.textContent = isGiven
        ? `💸 Record Lent Money ${P > 0 ? '· ' + fmtINR(P) : ''}`
        : `📥 Record Borrowed Money ${P > 0 ? '· ' + fmtINR(P) : ''}`;
    }
  }
}

function updateLoanLiveInterestPreview(prefix = '') {
  return updateLoanFormState(prefix);
}

// ------------------------------------------------------------
// 4. MODAL: RECORD REPAYMENT / PARTIAL COLLECTION
// ------------------------------------------------------------
function openRepayLoanModal(loanId) {
  const loan = (state.loans || []).find(l => String(l.id) === String(loanId));
  if (!loan) {
    if (typeof showToast === 'function') showToast('Loan not found', 'error');
    return;
  }

  const fin = getLoanFinancialDetails(loan);
  const loanAccounts = state.dropdowns.accounts || ['Cash', 'Bank Account'];
  const todayStr = nowISO1().split('T')[0];
  const isGiven = loan.type === 'given';
  const typeLabel = isGiven ? '💸 Given (Lent)' : '📥 Taken (Borrowed)';
  const actionName = isGiven ? 'Collect Repayment' : 'Make Repayment';

  const modalHtml = `
    <div class="modal-overlay show" id="repayLoanModalOverlay">
      <div class="modal loan-modal-box">
        <div class="loan-modal-header">
          <div class="loan-modal-header-icon">${isGiven ? '💸' : '📥'}</div>
          <div class="loan-modal-header-text">
            <h3 class="loan-modal-title">💳 ${actionName}</h3>
            <p class="loan-modal-subtitle">Record partial or full repayment on reducing balance</p>
          </div>
          <button type="button" class="loan-modal-close-btn" onclick="closeRepayLoanModal()">×</button>
        </div>
        <div class="modal-body loan-modal-body">
          <!-- Loan Info Strip -->
          <div style="background:var(--bg3);border:1px solid var(--border);border-radius:14px;padding:14px 16px;margin-bottom:16px;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
              <div style="font-weight:700;font-size:15px;color:var(--text);display:flex;align-items:center;gap:8px;">
                <span>${escapeHtml(loan.person)}</span>
                <span class="loan-badge ${isGiven ? 'badge-given' : 'badge-taken'}">${typeLabel}</span>
              </div>
              <span style="font-size:12px;color:var(--text-3);">${loan.dueDate ? `Due: ${loan.dueDate}` : ''}</span>
            </div>
            <div class="lm-grid-3" style="gap:8px;font-size:12px;">
              <div>
                <div style="color:var(--text-3);font-size:10px;text-transform:uppercase;">Principal</div>
                <div style="font-weight:600;color:var(--text);">${fmtINR(fin.principal)}</div>
              </div>
              <div>
                <div style="color:var(--text-3);font-size:10px;text-transform:uppercase;">Interest (${fin.interestRate}% p.a.)</div>
                <div style="font-weight:600;color:var(--gold);">+${fmtINR(fin.accruedInterest)}</div>
              </div>
              <div>
                <div style="color:var(--text-3);font-size:10px;text-transform:uppercase;">Repaid So Far</div>
                <div style="font-weight:600;color:var(--emerald);">${fmtINR(fin.totalRepaid)}</div>
              </div>
            </div>
            <div style="margin-top:10px;padding-top:8px;border-top:1px dashed var(--border);display:flex;justify-content:space-between;align-items:center;">
              <span style="font-size:12px;font-weight:600;color:var(--text-2);">Outstanding Balance:</span>
              <span style="font-family:var(--font-m);font-size:18px;font-weight:800;color:${isGiven ? 'var(--emerald)' : 'var(--rose)'};">${fmtINR(fin.totalBalance)}</span>
            </div>
          </div>

          <form id="repayLoanForm" class="space-y-4">
            <!-- Quick Preset Buttons -->
            <div>
              <label class="loan-form-label mb-1.5 block">QUICK AMOUNTS</label>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button type="button" class="loan-preset-btn" onclick="setRepayAmount(${fin.totalBalance})">Full (₹${fin.totalBalance.toFixed(0)})</button>
                ${fin.unpaidInterest > 0 ? `<button type="button" class="loan-preset-btn" onclick="setRepayAmount(${fin.unpaidInterest})">Interest (₹${fin.unpaidInterest.toFixed(0)})</button>` : ''}
                ${fin.totalBalance > 100 ? `<button type="button" class="loan-preset-btn" onclick="setRepayAmount(${Math.round(fin.totalBalance / 2)})">50% (₹${Math.round(fin.totalBalance / 2)})</button>` : ''}
              </div>
            </div>

            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="loan-form-label block mb-1">REPAYMENT AMOUNT (₹) *</label>
                <input id="repayAmount" type="number" min="0.01" step="0.01" value="${fin.totalBalance > 0 ? fin.totalBalance : ''}" required class="loan-input font-bold" oninput="handleRepayAmountChange(${fin.totalBalance})" />
              </div>
              <div>
                <label class="loan-form-label block mb-1">PAYMENT DATE *</label>
                <input id="repayDate" type="date" value="${todayStr}" required class="loan-input" />
              </div>
            </div>

            <div>
              <label class="loan-form-label block mb-1">PAYMENT ACCOUNT</label>
              <select id="repayAccount" class="loan-select">
                ${loanAccounts.map(a => `<option value="${escapeHtml(a)}" ${loan.loanAccount === a ? 'selected' : ''}>🏦 ${escapeHtml(a)}</option>`).join('')}
              </select>
            </div>

            <div>
              <label class="loan-form-label block mb-1">NOTE / REMARKS</label>
              <input id="repayNote" placeholder="e.g. Partial collection via UPI / Cash" class="loan-input" />
            </div>

            <div class="space-y-2 pt-2 border-t border-[var(--border)]">
              <label class="loan-toggle-label">
                <input type="checkbox" id="repayRecordTx" class="loan-toggle-input" checked />
                <span class="loan-toggle-switch"></span>
                <span class="loan-toggle-text">
                  <strong>💰 Record transaction in Ledger</strong>
                  <small style="color:var(--text-3);display:block;">${isGiven ? 'Income / Cash In' : 'Expense / Cash Out'}</small>
                </span>
              </label>
              <label class="loan-toggle-label">
                <input type="checkbox" id="repayMarkSettled" class="loan-toggle-input" ${fin.totalBalance <= 0.5 ? 'checked' : ''} />
                <span class="loan-toggle-switch"></span>
                <span class="loan-toggle-text">
                  <strong>✅ Mark Loan as Fully Settled</strong>
                  <small style="color:var(--text-3);display:block;">Closes the loan if balance is cleared</small>
                </span>
              </label>
            </div>

            <div class="loan-modal-footer">
              <button type="button" class="loan-btn-cancel" onclick="closeRepayLoanModal()">Cancel</button>
              <button type="submit" class="loan-btn-submit">
                💾 Record Repayment
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  `;

  let modalContainer = document.getElementById('globalModals');
  if (!modalContainer) {
    modalContainer = document.createElement('div');
    modalContainer.id = 'globalModals';
    document.body.appendChild(modalContainer);
  }
  modalContainer.innerHTML = modalHtml;

  // Submit handler
  document.getElementById('repayLoanForm').onsubmit = async (e) => {
    e.preventDefault();
    const repAmount = Number(document.getElementById('repayAmount').value);
    const repDate = document.getElementById('repayDate').value || todayStr;
    const repAccount = document.getElementById('repayAccount').value || 'Cash';
    const repNote = document.getElementById('repayNote').value.trim();
    const recordTx = document.getElementById('repayRecordTx').checked;
    const markSettled = document.getElementById('repayMarkSettled').checked;

    if (!repAmount || repAmount <= 0) {
      if (typeof showToast === 'function') showToast('Please enter a valid amount', 'error');
      return;
    }

    if (!Array.isArray(loan.repayments)) loan.repayments = [];

    const newRep = {
      id: uid('rep'),
      date: repDate,
      amount: repAmount,
      account: repAccount,
      note: repNote,
      createdAt: nowISO1()
    };
    loan.repayments.push(newRep);

    // Recalculate financial status
    const wasSettled = Boolean(loan.collected);
    const updatedFin = getLoanFinancialDetails(loan);
    if (markSettled || updatedFin.totalBalance <= 0.5) {
      loan.collected = true;
      loan.collectedAt = nowISO1();
    } else {
      loan.collected = false;
    }

    // Record transaction & store linkedTxId for clean reversal if repayment is deleted
    if (recordTx) {
      const txId = await recordLoanRepaymentTransaction(loan, newRep);
      if (txId) newRep.linkedTxId = txId;
    }

    await put('loans', loan);

    // Keep linked initial disbursement transaction in sync if user changed type, amount, account, date or category
    if (Array.isArray(state.transactions)) {
      const linkedTx = state.transactions.find(t =>
        !t.deleted &&
        t.interlink &&
        t.interlink.sourceModule === 'loans' &&
        String(t.interlink.sourceId) === String(loan.id) &&
        (!Array.isArray(loan.repayments) || !loan.repayments.some(r => String(r.linkedTxId) === String(t.id))) &&
        (t.interlink.refType === 'loan_disbursement' || (/^Loan (from|to|given to|taken from) /.test(String(t.note || ''))))
      );
      if (linkedTx) {
        const isGiven = loan.type === 'given';
        linkedTx.type = isGiven ? 'out' : 'in';
        linkedTx.amount = Number(loan.amount) || linkedTx.amount;
        linkedTx.account = loan.loanAccount || linkedTx.account || 'Cash';
        linkedTx.category = loan.category || linkedTx.category || 'Loans';
        linkedTx.date = loan.startDate || linkedTx.date;
        linkedTx.note = `Loan ${isGiven ? 'given to' : 'taken from'} ${loan.person}${loan.note ? `: ${loan.note}` : ''}`;
        linkedTx.interlink.refType = 'loan_disbursement';
        linkedTx.updatedAt = new Date().toISOString();
        try { await put('transactions', linkedTx); } catch (e) {}
      }
    }
    if (typeof autoBackup === 'function') autoBackup();
    if (typeof showToast === 'function') showToast(`Recorded repayment of ${fmtINR(repAmount)}!`, 'success');
    closeRepayLoanModal();

    const wealthContainer = document.querySelector('#wealth-tab-content') || document.querySelector('#loansOverview');
    if (wealthContainer && typeof renderWealthLoans === 'function') renderWealthLoans(wealthContainer);
    if (typeof renderAll === 'function') renderAll();
    if (!wasSettled && loan.collected && typeof window !== 'undefined' && window.LM_Celebrate?.burst) {
      window.LM_Celebrate.burst(document.getElementById('loan_card_' + loan.id) || wealthContainer);
    }
  };
}

function setRepayAmount(amt) {
  const input = document.getElementById('repayAmount');
  if (input) {
    input.value = Number(amt).toFixed(2);
    input.dispatchEvent(new Event('input'));
  }
}

function handleRepayAmountChange(totalBal) {
  const input = document.getElementById('repayAmount');
  const checkbox = document.getElementById('repayMarkSettled');
  if (input && checkbox) {
    const val = Number(input.value) || 0;
    checkbox.checked = val >= (totalBal - 0.5);
  }
}

function closeRepayLoanModal() {
  const overlay = document.getElementById('repayLoanModalOverlay');
  if (overlay) overlay.classList.remove('show');
  setTimeout(() => {
    const container = document.getElementById('globalModals');
    if (container) container.innerHTML = '';
  }, 200);
}

// Record repayment in main transactions ledger
async function recordLoanRepaymentTransaction(loan, repayment) {
  if (!repayment || !loan) return;
  const isGiven = loan.type === 'given';
  const tx = {
    id: uid('tx'),
    date: repayment.date || nowISO1().split('T')[0],
    type: isGiven ? 'in' : 'out', // Given collected = cash in, Taken paid = cash out
    amount: repayment.amount,
    account: repayment.account || loan.loanAccount || 'Cash',
    category: loan.category || 'Loan Repayment',
    recurrence: '',
    note: `Loan repayment ${isGiven ? 'from' : 'to'} ${loan.person}${repayment.note ? `: ${repayment.note}` : ''}`,
    interlink: {
      sourceModule: 'loans',
      sourceId: loan.id,
      refType: window.LM_InterlinkEngine?.REF_TYPES?.LOAN_REPAYMENT || 'loan_repayment',
      entityName: loan.person || 'Loan'
    },
    createdAt: nowISO1()
  };
  if (typeof put === 'function') await put('transactions', tx);
  if (Array.isArray(state.transactions)) state.transactions.push(tx);
  if (typeof refreshRecentList === 'function') refreshRecentList();
  if (typeof renderAll === 'function') renderAll();
  return tx.id;
}

async function _wealthConfirm(message, title = 'Confirm Action', danger = true) {
  try {
    if (typeof window !== 'undefined' && window.LM_Haptic?.warning && danger) window.LM_Haptic.warning();
  } catch (_) {}
  if (typeof window !== 'undefined' && window.LM_Dialog && typeof window.LM_Dialog.confirm === 'function') {
    return Boolean(await window.LM_Dialog.confirm(message, { title, confirmText: danger ? 'Delete' : 'Confirm', danger }));
  }
  return typeof confirm === 'function' ? Boolean(confirm(message)) : true;
}

// Delete repayment record (+ reverse linked transaction if present)
async function deleteLoanRepayment(loanId, repId) {
  const loan = (state.loans || []).find(l => String(l.id) === String(loanId));
  if (!loan || !Array.isArray(loan.repayments)) return;
  if (!(await _wealthConfirm('Delete this repayment record and revert any linked transaction?', 'Delete Repayment'))) return;

  const targetRep = loan.repayments.find(r => String(r.id) === String(repId));
  loan.repayments = loan.repayments.filter(r => String(r.id) !== String(repId));
  const updatedFin = getLoanFinancialDetails(loan);
  loan.collected = updatedFin.totalBalance <= 0.5;
  if (!loan.collected) loan.collectedAt = null;

  if (targetRep && targetRep.linkedTxId) {
    if (typeof del === 'function') { try { await del('transactions', targetRep.linkedTxId); } catch (e) {} }
    if (Array.isArray(state.transactions)) {
      state.transactions = state.transactions.filter(t => String(t.id) !== String(targetRep.linkedTxId));
    }
  }

  await put('loans', loan);
  if (typeof autoBackup === 'function') autoBackup();
  if (typeof refreshRecentList === 'function') refreshRecentList();
  if (typeof showToast === 'function') showToast('Repayment record & linked entry deleted', 'info');

  const wealthContainer = document.querySelector('#wealth-tab-content') || document.querySelector('#loansOverview');
  if (wealthContainer && typeof renderWealthLoans === 'function') renderWealthLoans(wealthContainer);
}

// ------------------------------------------------------------
// 5. LOAN CRUD HELPERS (Delete / Reopen / By-ID)
// ------------------------------------------------------------
async function deleteLoanById(loanId) {
  const loan = (state.loans || []).find(l => String(l.id) === String(loanId));
  if (!loan) return;
  if (!(await _wealthConfirm(`Delete loan for ${loan.person} and its linked payment entries?`, 'Delete Personal Loan'))) return;

  await del('loans', loan.id);
  state.loans = state.loans.filter(l => l.id !== loan.id);

  // Delete linked repayment transactions before removing loan
  if (Array.isArray(loan.repayments) && loan.repayments.length) {
    const repTxIds = loan.repayments.map(r => r && r.linkedTxId).filter(Boolean);
    for (const txId of repTxIds) {
      if (typeof del === 'function') {
        try { await del('transactions', txId); } catch (_) {}
      }
    }
    if (repTxIds.length && Array.isArray(state.transactions)) {
      const repSet = new Set(repTxIds.map(String));
      state.transactions = state.transactions.filter(t => !repSet.has(String(t.id)));
    }
  }

  // delete linked reminders
  const linkedReminders = (state.reminders || []).filter(r => r.title?.includes(loan.person) && r.dueDate === loan.dueDate);
  for (const r of linkedReminders) await del('reminders', r.id);
  state.reminders = (state.reminders || []).filter(r => !linkedReminders.includes(r));

  if (typeof handleLoanTransaction === 'function') await handleLoanTransaction(loan, false);
  if (typeof autoBackup === 'function') autoBackup();
  if (typeof showToast === 'function') showToast('Loan deleted', 'success');

  const wealthContainer = document.querySelector('#wealth-tab-content') || document.querySelector('#loansOverview');
  if (wealthContainer && typeof renderWealthLoans === 'function') renderWealthLoans(wealthContainer);
  if (typeof renderAll === 'function') renderAll();
}

async function reopenLoanById(loanId) {
  const loan = (state.loans || []).find(l => String(l.id) === String(loanId));
  if (!loan) return;
  loan.collected = false;
  loan.collectedAt = null;
  const finAfter = getLoanFinancialDetails(loan);
  if (finAfter.isSettled) {
    if (!window._expandedLoanIds) window._expandedLoanIds = new Set();
    window._expandedLoanIds.add(loan.id);
    await put('loans', loan);
    if (typeof showToast === 'function') {
      showToast('Payments already cover the full balance — remove a payment in History to reopen this loan', 'info');
    }
  } else {
    await put('loans', loan);
    if (typeof autoBackup === 'function') autoBackup();
    if (typeof showToast === 'function') showToast('Loan marked as active ⏳', 'info');
  }

  const wealthContainer = document.querySelector('#wealth-tab-content') || document.querySelector('#loansOverview');
  if (wealthContainer && typeof renderWealthLoans === 'function') renderWealthLoans(wealthContainer);
}

function openEditLoanModalById(loanId) {
  const loan = (state.loans || []).find(l => String(l.id) === String(loanId));
  if (!loan) return;
  openEditLoanModal(loan);
}

// ------------------------------------------------------------
// 6. MODAL: ADD LOAN (Next-Gen Interactive UI)
// ------------------------------------------------------------
function openAddLoanModal(prefill = {}) {
  ensureDropdownKey('persons');
  ensureDropdownKey('categories');
  ensureDropdownKey('recurrences');
  ensureDropdownKey('loanCategories');

  const preType = prefill.type === 'taken' ? 'taken' : 'given';
  const prePerson = String(prefill.person || '').trim();
  const preAmount = prefill.amount != null && Number(prefill.amount) > 0 ? Number(prefill.amount) : '';
  const preRate = prefill.interestRate != null && Number(prefill.interestRate) > 0 ? Number(prefill.interestRate) : '';
  const preStart = prefill.startDate || nowISO1().split('T')[0];
  const defaultDue = new Date();
  defaultDue.setDate(defaultDue.getDate() + 30);
  const preDue = prefill.dueDate || defaultDue.toISOString().split('T')[0];
  const preAccount = prefill.loanAccount || '';
  const preCategory = prefill.category || 'Personal';
  const preNote = prefill.note || '';
  const prePhone = prefill.phone || '';
  const preUpiId = prefill.upiId || '';

  const basePersons = state.dropdowns.persons || [];
  const persons = prePerson && !basePersons.includes(prePerson) ? [prePerson, ...basePersons] : basePersons;
  const loanAccounts = state.dropdowns.accounts || ['Cash', 'Bank Account'];
  if (preAccount && !loanAccounts.includes(preAccount)) loanAccounts.unshift(preAccount);
  const recurrences = (state.dropdowns.recurrences && state.dropdowns.recurrences.length)
    ? state.dropdowns.recurrences : ['None', 'daily', 'weekly', 'monthly', 'yearly'];
  const todayStr = preStart;
  const defaultDueStr = preDue;

  const modalHtml = `
    <div class="modal-overlay show" id="addLoanModalOverlay">
      <div class="modal loan-modal-box">
        <!-- Header -->
        <div class="loan-modal-header">
          <div class="loan-modal-header-icon" id="loanModalHeaderIcon">${preType === 'taken' ? '📥' : '💸'}</div>
          <div class="loan-modal-header-text">
            <h3 class="loan-modal-title">Add Friend / Personal Loan</h3>
            <p class="loan-modal-subtitle">Record money you lent or borrowed, track partial repayments &amp; reminders</p>
          </div>
          <button type="button" class="loan-modal-close-btn" onclick="closeAddLoanModal()">×</button>
        </div>

        <div class="modal-body loan-modal-body">
          <form id="addLoanFormPopup" class="space-y-4">
            <!-- 1. Hero Type Selector -->
            <div class="loan-type-grid">
              <div class="loan-type-card ${preType === 'given' ? 'active' : ''}" id="loanTypeCard_given" onclick="selectLoanModalType('given', '')">
                <div class="loan-type-card-radio"></div>
                <div class="loan-type-card-icon">💸</div>
                <div class="loan-type-card-info">
                  <div class="loan-type-card-title">I Lent Money</div>
                  <div class="loan-type-card-sub">Someone will pay you back</div>
                </div>
              </div>
              <div class="loan-type-card ${preType === 'taken' ? 'active' : ''}" id="loanTypeCard_taken" onclick="selectLoanModalType('taken', '')">
                <div class="loan-type-card-radio"></div>
                <div class="loan-type-card-icon">📥</div>
                <div class="loan-type-card-info">
                  <div class="loan-type-card-title">I Borrowed Money</div>
                  <div class="loan-type-card-sub">You need to pay this back</div>
                </div>
              </div>
            </div>
            <input type="hidden" id="loanTypePopup" value="${preType}" />

            <!-- 2. Contact Selection -->
            <div class="loan-form-section">
              <div class="loan-section-header">
                <label class="loan-form-label">WHO IS THIS WITH? *</label>
                <span class="loan-section-hint" id="loanPersonSelectedCount">${prePerson ? '1 selected' : '0 selected'}</span>
              </div>
              
              <div class="loan-contact-input-wrap">
                <span class="loan-contact-search-icon">🔍</span>
                <input type="text" id="loanContactSearchInput" class="loan-contact-search-input" placeholder="Search contact or type new name..." oninput="filterLoanContactChips('')" onkeydown="handleLoanContactInputKeydown(event, '')" />
                <button type="button" class="loan-add-contact-pill-btn" onclick="addNewContactChipFromInput('')">+ Add</button>
              </div>

              <div class="loan-contact-chips-wrap" id="loanContactChipsWrap">
                ${persons.map(p => `
                  <div class="loan-contact-chip ${prePerson && p === prePerson ? 'active' : ''}" data-person="${escapeHtml(p)}" onclick="toggleLoanContactChip('${escapeHtml(p)}', '')">
                    <span class="loan-contact-avatar">${(p || '?').charAt(0).toUpperCase()}</span>
                    <span class="loan-contact-name">${escapeHtml(p)}</span>
                    <span class="loan-contact-check">✓</span>
                  </div>
                `).join('')}
              </div>

              <div id="loanSplitIndicator" class="loan-split-indicator" style="display:none;"></div>
            </div>

            <!-- 3. Principal Amount & Quick Presets -->
            <div class="loan-form-section">
              <label class="loan-form-label">AMOUNT (₹) *</label>
              <div class="loan-amount-input-wrap">
                <span class="loan-currency-symbol">₹</span>
                <input id="loanAmountPopup" type="number" min="1" step="0.01" placeholder="0.00" value="${preAmount}" required class="loan-amount-input" oninput="updateLoanFormState('')" />
              </div>
              
              <div class="loan-amount-presets">
                <button type="button" class="loan-chip-btn" onclick="addLoanAmountPreset(1000, '')">+₹1K</button>
                <button type="button" class="loan-chip-btn" onclick="addLoanAmountPreset(5000, '')">+₹5K</button>
                <button type="button" class="loan-chip-btn" onclick="addLoanAmountPreset(10000, '')">+₹10K</button>
                <button type="button" class="loan-chip-btn" onclick="addLoanAmountPreset(25000, '')">+₹25K</button>
                <button type="button" class="loan-chip-btn" onclick="addLoanAmountPreset(50000, '')">+₹50K</button>
                <button type="button" class="loan-chip-btn" onclick="addLoanAmountPreset(100000, '')">+₹1L</button>
              </div>
            </div>

            <!-- 4. Interest Rate & Live Preview -->
            <div class="loan-form-section">
              <div class="loan-section-header">
                <label class="loan-form-label">INTEREST RATE (% PER YEAR)</label>
                <span class="loan-section-hint">Optional · Default 0%</span>
              </div>
              
              <div class="loan-interest-input-wrap">
                <input id="loanInterestRate" type="number" min="0" max="100" step="0.01" placeholder="0.00" value="${preRate}" class="loan-rate-input" oninput="updateLoanFormState('')" />
                <span class="loan-rate-unit">% p.a.</span>
              </div>

              <div class="loan-rate-presets" id="loanRatePresets">
                <button type="button" class="loan-chip-btn ${!preRate ? 'active' : ''}" data-rate="0" onclick="setLoanRatePreset(0, '')">0% (No Interest)</button>
                <button type="button" class="loan-chip-btn ${preRate === 6 ? 'active' : ''}" data-rate="6" onclick="setLoanRatePreset(6, '')">6%</button>
                <button type="button" class="loan-chip-btn ${preRate === 10 ? 'active' : ''}" data-rate="10" onclick="setLoanRatePreset(10, '')">10%</button>
                <button type="button" class="loan-chip-btn ${preRate === 12 ? 'active' : ''}" data-rate="12" onclick="setLoanRatePreset(12, '')">12%</button>
                <button type="button" class="loan-chip-btn ${preRate === 18 ? 'active' : ''}" data-rate="18" onclick="setLoanRatePreset(18, '')">18%</button>
                <button type="button" class="loan-chip-btn ${preRate === 24 ? 'active' : ''}" data-rate="24" onclick="setLoanRatePreset(24, '')">24%</button>
              </div>

              <div id="loanInterestPreviewBox" class="loan-calculation-card" style="display:none;"></div>
            </div>

            <!-- 5. Timeline (Start & Due Date) -->
            <div class="loan-form-section">
              <div class="loan-dates-grid lm-grid-2" style="gap:12px;">
                <div>
                  <label class="loan-form-label">START DATE</label>
                  <input id="loanStartDate" type="date" value="${escapeHtml(todayStr)}" class="loan-input" oninput="updateLoanFormState('')" />
                </div>
                <div>
                  <label class="loan-form-label">RETURN / DUE DATE *</label>
                  <input id="loanDueDatePopup" type="date" value="${escapeHtml(defaultDueStr)}" required class="loan-input" oninput="updateLoanFormState('')" />
                </div>
              </div>

              <div class="loan-tenure-presets" id="loanTenurePresets">
                <span style="font-size:11px;color:var(--text-3);align-self:center;">Quick Due:</span>
                <button type="button" class="loan-chip-btn" data-days="15" onclick="setLoanTenurePreset(15, '')">15d</button>
                <button type="button" class="loan-chip-btn active" data-days="30" onclick="setLoanTenurePreset(30, '')">1 Mo</button>
                <button type="button" class="loan-chip-btn" data-days="90" onclick="setLoanTenurePreset(90, '')">3 Mo</button>
                <button type="button" class="loan-chip-btn" data-days="180" onclick="setLoanTenurePreset(180, '')">6 Mo</button>
                <button type="button" class="loan-chip-btn" data-days="365" onclick="setLoanTenurePreset(365, '')">1 Yr</button>
                <span id="loanDaysBadge" class="loan-days-badge" style="display:none;"></span>
              </div>
            </div>

            <!-- 6. Account & Category -->
            <div class="loan-form-section lm-grid-2" style="gap:12px;">
              <div>
                <label class="loan-form-label">ACCOUNT USED</label>
                <select id="loanAccountPopup" class="loan-select">
                  ${loanAccounts.map(a => `<option value="${escapeHtml(a)}" ${preAccount === a ? 'selected' : ''}>🏦 ${escapeHtml(a)}</option>`).join('')}
                </select>
              </div>
              <div>
                <label class="loan-form-label">CATEGORY</label>
                <select id="loanCategoryPopup" class="loan-select">
                  ${['Personal', 'Friends', 'Family', 'Business', 'Emergency', 'Rent', 'Travel', 'Shopping', 'Education', 'Medical', 'Other'].map(c => `
                    <option value="${c}" ${preCategory === c ? 'selected' : ''}>🏷️ ${c}</option>
                  `).join('')}
                </select>
              </div>
            </div>

            <!-- 7. Note, WhatsApp Phone & Optional UPI ID -->
            <div class="loan-form-section">
              <div style="margin-bottom:10px;">
                <label class="loan-form-label">NOTE / PURPOSE (OPTIONAL)</label>
                <input id="loanNotePopup" value="${escapeHtml(preNote)}" placeholder="e.g. Travel split, Emergency..." class="loan-input" />
              </div>
              <div class="lm-grid-2" style="gap:12px;">
                <div>
                  <label class="loan-form-label">WHATSAPP PHONE (OPTIONAL)</label>
                  <input id="loanPhonePopup" type="tel" value="${escapeHtml(prePhone)}" placeholder="10-digit number for reminders" class="loan-input" />
                </div>
                <div>
                  <label class="loan-form-label">UPI ID / VPA (OPTIONAL)</label>
                  <input id="loanUpiPopup" value="${escapeHtml(preUpiId)}" placeholder="e.g. friend@oksbi" class="loan-input" />
                </div>
              </div>
            </div>

            <!-- 8. Advanced Settings (Recurrence, Reminders, Ledger) -->
            <div class="loan-advanced-box">
              <div class="loan-advanced-header" onclick="toggleLoanAdvancedOptions('')">
                <span class="loan-advanced-title">⚙️ More Settings (Recurrence, Reminders &amp; Ledger)</span>
                <span class="loan-advanced-icon" id="loanAdvancedIcon">▼</span>
              </div>
              <div class="loan-advanced-body" id="loanAdvancedBody" style="display:none;">
                <div style="margin-bottom:12px;">
                  <label class="loan-form-label">RECURRENCE</label>
                  <select id="loanRecurrencePopup" class="loan-select">
                    ${recurrences.map(r => `<option value="${r.toLowerCase()}" ${r.toLowerCase() === 'none' ? 'selected' : ''}>${r}</option>`).join('')}
                  </select>
                </div>
                
                <div style="display:flex;flex-direction:column;gap:10px;">
                  <label class="loan-toggle-label">
                    <input type="checkbox" id="addReminderPopup" class="loan-toggle-input" />
                    <span class="loan-toggle-switch"></span>
                    <span class="loan-toggle-text">
                      <strong>🔔 Create Calendar Reminder</strong>
                      <small style="color:var(--text-3);display:block;">Alert me before due date</small>
                    </span>
                  </label>
                  
                  <label class="loan-toggle-label">
                    <input type="checkbox" id="AddTransactionPopup" class="loan-toggle-input" checked />
                    <span class="loan-toggle-switch"></span>
                    <span class="loan-toggle-text">
                      <strong>💰 Record in Transactions Ledger</strong>
                      <small id="loanTxLedgerHint" style="color:var(--text-3);display:block;">Logs Debit (−) outflow in Transactions Ledger</small>
                    </span>
                  </label>
                </div>
              </div>
            </div>

            <!-- Modal Footer -->
            <div class="loan-modal-footer">
              <button type="button" class="loan-btn-cancel" onclick="closeAddLoanModal()">Cancel</button>
              <button type="submit" id="loanSubmitBtn" class="loan-btn-submit">
                <span id="loanSubmitBtnText">➕ Save Loan</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  `;

  let container = document.getElementById('globalModals');
  if (!container) {
    container = document.createElement('div');
    container.id = 'globalModals';
    document.body.appendChild(container);
  }
  container.innerHTML = modalHtml;

  // Trigger initial form state calculation
  updateLoanFormState('');

  // Submit Handler
  const addFormEl = document.getElementById('addLoanFormPopup');
  if (addFormEl) addFormEl.onsubmit = async (e) => {
    e.preventDefault();
    const type = document.getElementById('loanTypePopup').value;
    const chipsWrap = document.getElementById('loanContactChipsWrap');
    let selectedPersons = Array.from(chipsWrap ? chipsWrap.querySelectorAll('.loan-contact-chip.active') : []).map(el => el.getAttribute('data-person'));

    const amount = Number(document.getElementById('loanAmountPopup').value);
    const interestRate = Number(document.getElementById('loanInterestRate').value) || 0;
    const startDate = document.getElementById('loanStartDate').value || todayStr;
    const dueDate = document.getElementById('loanDueDatePopup').value;
    const note = document.getElementById('loanNotePopup').value.trim();
    const phone = (document.getElementById('loanPhonePopup')?.value || '').trim();
    const upiId = (document.getElementById('loanUpiPopup')?.value || '').trim();
    const category = document.getElementById('loanCategoryPopup').value || 'Loan';
    const loanAccount = document.getElementById('loanAccountPopup').value || 'Cash';
    const recurrence = document.getElementById('loanRecurrencePopup').value || 'None';
    const addReminder = document.getElementById('addReminderPopup').checked;
    const addTransaction = document.getElementById('AddTransactionPopup').checked;

    if (!selectedPersons.length) {
      if (typeof showToast === 'function') showToast('Please select at least one contact/person', 'error');
      return;
    }
    if (!amount || amount <= 0) {
      if (typeof showToast === 'function') showToast('Please enter a valid loan amount', 'error');
      return;
    }
    if (!dueDate) {
      if (typeof showToast === 'function') showToast('Please select a due date', 'error');
      return;
    }

    const splitAmount = Number((amount / selectedPersons.length).toFixed(2));
    for (const person of selectedPersons) {
      const candidate = {
        person,
        type,
        amount: splitAmount,
        interestRate,
        startDate,
        dueDate,
        note,
        phone,
        upiId,
        category,
        recurrence,
        loanAccount,
        addTransaction,
        repayments: []
      };
      const key = loanKey(candidate);
      const exists = (state.loans || []).some(l => loanKey(l) === key);
      if (exists) continue;

      const newLoan = {
        id: uid('loan'),
        seriesId: recurrence && recurrence !== 'None' ? uid('series') : null,
        ...candidate,
        collected: false,
        createdAt: nowISO1(),
        completedLog: []
      };
      await put('loans', newLoan);
      if (!Array.isArray(state.loans)) state.loans = [];
      state.loans.push(newLoan);

      if (typeof handleLoanTransaction === 'function') await handleLoanTransaction(newLoan, addTransaction);

      if (addReminder) {
        const rem = {
          id: uid('rem'),
          title: `Loan due: ${person}`,
          dueDate,
          note: `Loan of ${fmtINR(splitAmount)} due for ${person}${interestRate > 0 ? ` (${interestRate}% interest)` : ''}`,
          recurrence,
          completed: false,
          completedLog: []
        };
        await put('reminders', rem);
        if (!Array.isArray(state.reminders)) state.reminders = [];
        state.reminders.push(rem);
      }
    }

    if (typeof handleRecurringLoans === 'function') await handleRecurringLoans();
    if (typeof autoBackup === 'function') autoBackup();
    if (typeof showToast === 'function') showToast(`Successfully added ${selectedPersons.length > 1 ? selectedPersons.length + ' loans' : 'loan'}!`, 'success');
    const scrollPos = window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0;
    closeAddLoanModal();

    const wealthContainer = document.querySelector('#wealth-tab-content') || document.querySelector('#loansOverview');
    if (wealthContainer && typeof renderWealthLoans === 'function') renderWealthLoans(wealthContainer);
    if (typeof renderAll === 'function') renderAll();

    if (scrollPos > 0) {
      requestAnimationFrame(() => { window.scrollTo({ top: scrollPos, behavior: 'instant' }); });
      setTimeout(() => { window.scrollTo({ top: scrollPos, behavior: 'instant' }); }, 50);
      setTimeout(() => { window.scrollTo({ top: scrollPos, behavior: 'instant' }); }, 150);
    }
  };
}

function closeAddLoanModal() {
  const overlay = document.getElementById('addLoanModalOverlay');
  if (overlay) overlay.classList.remove('show');
  setTimeout(() => {
    const container = document.getElementById('globalModals');
    if (container) container.innerHTML = '';
  }, 200);
}

// ------------------------------------------------------------
// 7. MODAL: EDIT LOAN (Next-Gen Interactive UI)
// ------------------------------------------------------------
function openEditLoanModal(loan, onSaveCallback) {
  const persons = state.dropdowns.persons || [];
  const categories = state.dropdowns.categories || [];
  const loanAccounts = state.dropdowns.accounts || ['Cash', 'Bank Account'];
  const recurrences = (state.dropdowns.recurrences && state.dropdowns.recurrences.length)
    ? state.dropdowns.recurrences : ['None', 'daily', 'weekly', 'monthly', 'yearly'];
  const startVal = loan.startDate || (loan.createdAt ? loan.createdAt.split('T')[0] : '');

  const editModalHtml = `
    <div class="modal-overlay show" id="editLoanModalOverlay">
      <div class="modal loan-modal-box">
        <!-- Header -->
        <div class="loan-modal-header">
          <div class="loan-modal-header-icon" id="edit_loanModalHeaderIcon">${loan.type === 'given' ? '💸' : '📥'}</div>
          <div class="loan-modal-header-text">
            <h3 class="loan-modal-title">Edit Personal Loan</h3>
            <p class="loan-modal-subtitle">Modify loan details, terms, interest rate, or due date</p>
          </div>
          <button type="button" class="loan-modal-close-btn" onclick="closeEditLoanModal()">×</button>
        </div>

        <div class="modal-body loan-modal-body">
          <form id="editLoanFormPopup" class="space-y-4">
            <!-- 1. Hero Type Selector -->
            <div class="loan-type-grid">
              <div class="loan-type-card ${loan.type === 'given' ? 'active' : ''}" id="edit_loanTypeCard_given" onclick="selectLoanModalType('given', 'edit_')">
                <div class="loan-type-card-radio"></div>
                <div class="loan-type-card-icon">💸</div>
                <div class="loan-type-card-info">
                  <div class="loan-type-card-title">I Gave (Lent)</div>
                  <div class="loan-type-card-sub">You will receive this back</div>
                </div>
              </div>
              <div class="loan-type-card ${loan.type === 'taken' ? 'active' : ''}" id="edit_loanTypeCard_taken" onclick="selectLoanModalType('taken', 'edit_')">
                <div class="loan-type-card-radio"></div>
                <div class="loan-type-card-icon">📥</div>
                <div class="loan-type-card-info">
                  <div class="loan-type-card-title">I Took (Borrowed)</div>
                  <div class="loan-type-card-sub">You need to repay this</div>
                </div>
              </div>
            </div>
            <input type="hidden" id="edit_loanTypePopup" value="${loan.type}" />

            <!-- 2. Person Selector -->
            <div class="loan-form-section">
              <label class="loan-form-label">PERSON NAME *</label>
              <input id="editLoanPerson" list="editLoanPersonList" value="${escapeHtml(loan.person || '')}" class="loan-input" required placeholder="Type or pick contact..." />
              <datalist id="editLoanPersonList">
                ${persons.map(p => `<option value="${escapeHtml(p)}"></option>`).join('')}
              </datalist>
            </div>

            <!-- 3. Principal Amount & Presets -->
            <div class="loan-form-section">
              <label class="loan-form-label">PRINCIPAL AMOUNT (₹) *</label>
              <div class="loan-amount-input-wrap">
                <span class="loan-currency-symbol">₹</span>
                <input id="editLoanAmount" type="number" min="1" step="0.01" value="${loan.amount}" required class="loan-amount-input" oninput="updateLoanFormState('edit_')" />
              </div>
              <div class="loan-amount-presets">
                <button type="button" class="loan-chip-btn" onclick="addLoanAmountPreset(1000, 'edit_')">+₹1K</button>
                <button type="button" class="loan-chip-btn" onclick="addLoanAmountPreset(5000, 'edit_')">+₹5K</button>
                <button type="button" class="loan-chip-btn" onclick="addLoanAmountPreset(10000, 'edit_')">+₹10K</button>
                <button type="button" class="loan-chip-btn" onclick="addLoanAmountPreset(25000, 'edit_')">+₹25K</button>
                <button type="button" class="loan-chip-btn" onclick="addLoanAmountPreset(50000, 'edit_')">+₹50K</button>
              </div>
            </div>

            <!-- 4. Interest Rate & Live Preview -->
            <div class="loan-form-section">
              <div class="loan-section-header">
                <label class="loan-form-label">INTEREST RATE (% P.A.)</label>
                <span class="loan-section-hint">Default 0%</span>
              </div>
              <div class="loan-interest-input-wrap">
                <input id="edit_loanInterestRate" type="number" min="0" max="100" step="0.01" placeholder="0.00" value="${loan.interestRate || ''}" class="loan-rate-input" oninput="updateLoanFormState('edit_')" />
                <span class="loan-rate-unit">% p.a.</span>
              </div>
              <div class="loan-rate-presets" id="edit_loanRatePresets">
                <button type="button" class="loan-chip-btn ${!loan.interestRate ? 'active' : ''}" data-rate="0" onclick="setLoanRatePreset(0, 'edit_')">0% (Interest-Free)</button>
                <button type="button" class="loan-chip-btn ${loan.interestRate === 6 ? 'active' : ''}" data-rate="6" onclick="setLoanRatePreset(6, 'edit_')">6%</button>
                <button type="button" class="loan-chip-btn ${loan.interestRate === 10 ? 'active' : ''}" data-rate="10" onclick="setLoanRatePreset(10, 'edit_')">10%</button>
                <button type="button" class="loan-chip-btn ${loan.interestRate === 12 ? 'active' : ''}" data-rate="12" onclick="setLoanRatePreset(12, 'edit_')">12%</button>
                <button type="button" class="loan-chip-btn ${loan.interestRate === 18 ? 'active' : ''}" data-rate="18" onclick="setLoanRatePreset(18, 'edit_')">18%</button>
                <button type="button" class="loan-chip-btn ${loan.interestRate === 24 ? 'active' : ''}" data-rate="24" onclick="setLoanRatePreset(24, 'edit_')">24%</button>
              </div>
              <div id="edit_loanInterestPreviewBox" class="loan-calculation-card" style="display:none;"></div>
            </div>

            <!-- 5. Dates -->
            <div class="loan-form-section">
              <div class="lm-grid-2" style="gap:12px;">
                <div>
                  <label class="loan-form-label">START DATE</label>
                  <input id="edit_loanStartDate" type="date" value="${startVal}" class="loan-input" oninput="updateLoanFormState('edit_')" />
                </div>
                <div>
                  <label class="loan-form-label">DUE DATE *</label>
                  <input id="editLoanDueDate" type="date" value="${loan.dueDate || ''}" required class="loan-input" oninput="updateLoanFormState('edit_')" />
                </div>
              </div>
              <div class="loan-tenure-presets" id="edit_loanTenurePresets">
                <span style="font-size:11px;color:var(--text-3);align-self:center;">Quick Due:</span>
                <button type="button" class="loan-chip-btn" data-days="15" onclick="setLoanTenurePreset(15, 'edit_')">15d</button>
                <button type="button" class="loan-chip-btn" data-days="30" onclick="setLoanTenurePreset(30, 'edit_')">1 Mo</button>
                <button type="button" class="loan-chip-btn" data-days="90" onclick="setLoanTenurePreset(90, 'edit_')">3 Mo</button>
                <button type="button" class="loan-chip-btn" data-days="180" onclick="setLoanTenurePreset(180, 'edit_')">6 Mo</button>
                <button type="button" class="loan-chip-btn" data-days="365" onclick="setLoanTenurePreset(365, 'edit_')">1 Yr</button>
                <span id="edit_loanDaysBadge" class="loan-days-badge" style="display:none;"></span>
              </div>
            </div>

            <!-- 6. Account & Category -->
            <div class="loan-form-section lm-grid-2" style="gap:12px;">
              <div>
                <label class="loan-form-label">PAYMENT ACCOUNT</label>
                <select id="editLoanAccount" class="loan-select">
                  ${loanAccounts.map(a => `<option value="${escapeHtml(a)}" ${loan.loanAccount === a ? 'selected' : ''}>🏦 ${escapeHtml(a)}</option>`).join('')}
                </select>
              </div>
              <div>
                <label class="loan-form-label">CATEGORY</label>
                <select id="editLoanCategory" class="loan-select">
                  ${['Personal', 'Friends', 'Family', 'Business', 'Emergency', 'Rent', 'Travel', 'Shopping', 'Education', 'Medical', 'Other'].map(c => `
                    <option value="${c}" ${loan.category === c ? 'selected' : ''}>🏷️ ${c}</option>
                  `).join('')}
                </select>
              </div>
            </div>

            <!-- 7. Note, Phone & UPI ID -->
            <div class="loan-form-section">
              <div style="margin-bottom:10px;">
                <label class="loan-form-label">NOTE / PURPOSE</label>
                <input id="editLoanNote" value="${escapeHtml(loan.note || '')}" class="loan-input" />
              </div>
              <div class="lm-grid-2" style="gap:12px;">
                <div>
                  <label class="loan-form-label">WHATSAPP PHONE (OPTIONAL)</label>
                  <input id="editLoanPhone" type="tel" value="${escapeHtml(loan.phone || '')}" placeholder="10-digit number" class="loan-input" />
                </div>
                <div>
                  <label class="loan-form-label">UPI ID / VPA (OPTIONAL)</label>
                  <input id="editLoanUpi" value="${escapeHtml(loan.upiId || '')}" placeholder="e.g. friend@oksbi" class="loan-input" />
                </div>
              </div>
            </div>

            <!-- 8. Advanced & Settlement -->
            <div class="loan-advanced-box">
              <div class="loan-advanced-header" onclick="toggleLoanAdvancedOptions('edit_')">
                <span class="loan-advanced-title">⚙️ Recurrence &amp; Settlement Status</span>
                <span class="loan-advanced-icon" id="edit_loanAdvancedIcon">▼</span>
              </div>
              <div class="loan-advanced-body" id="edit_loanAdvancedBody" style="display:none;">
                <div style="margin-bottom:12px;">
                  <label class="loan-form-label">RECURRENCE</label>
                  <select id="editLoanRecurrence" class="loan-select">
                    ${recurrences.map(r => `<option value="${r.toLowerCase()}" ${loan.recurrence === r.toLowerCase() ? 'selected' : ''}>${r}</option>`).join('')}
                  </select>
                </div>
                
                ${loan.recurrence && loan.recurrence !== 'None' ? `
                  <div style="margin-bottom:12px;">
                    <label class="loan-form-label">SERIES SCOPE</label>
                    <select id="editScope" class="loan-select">
                      <option value="this">Only This Loan</option>
                      <option value="future">This and Future Loans</option>
                      <option value="all">All Loans in Series</option>
                    </select>
                  </div>
                ` : ''}

                <label class="loan-toggle-label">
                  <input type="checkbox" id="editLoanCollected" class="loan-toggle-input" ${loan.collected ? 'checked' : ''} />
                  <span class="loan-toggle-switch"></span>
                  <span class="loan-toggle-text">
                    <strong>✅ Mark as Fully Settled / Collected</strong>
                    <small style="color:var(--text-3);display:block;">Closes the loan and zeros outstanding balance</small>
                  </span>
                </label>
              </div>
            </div>

            <!-- Modal Footer -->
            <div class="loan-modal-footer">
              <button type="button" class="loan-btn-cancel" onclick="closeEditLoanModal()">Cancel</button>
              <button type="submit" id="edit_loanSubmitBtn" class="loan-btn-submit">
                <span id="edit_loanSubmitBtnText">💾 Save Changes</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  `;

  let container = document.getElementById('globalModals');
  if (!container) {
    container = document.createElement('div');
    container.id = 'globalModals';
    document.body.appendChild(container);
  }
  container.innerHTML = editModalHtml;

  // Initial calculation
  updateLoanFormState('edit_');

  document.getElementById('editLoanFormPopup').onsubmit = async (e) => {
    e.preventDefault();
    const type = document.getElementById('edit_loanTypePopup')?.value || loan.type || 'given';
    const person = (document.getElementById('editLoanPerson')?.value || loan.person || '').trim();
    const amount = Number(document.getElementById('editLoanAmount')?.value) || Number(loan.amount || 0);
    const interestRate = Number(document.getElementById('edit_loanInterestRate')?.value) || 0;
    const startDate = document.getElementById('edit_loanStartDate')?.value || loan.startDate || '';
    const dueDate = document.getElementById('editLoanDueDate')?.value || loan.dueDate || '';
    const note = (document.getElementById('editLoanNote')?.value || '').trim();
    const phone = (document.getElementById('editLoanPhone')?.value || '').trim();
    const upiId = (document.getElementById('editLoanUpi')?.value || '').trim();
    const category = document.getElementById('editLoanCategory')?.value || 'Loan';
    const recurrence = document.getElementById('editLoanRecurrence')?.value || 'None';
    const collected = document.getElementById('editLoanCollected')?.checked || false;
    const loanAccount = document.getElementById('editLoanAccount')?.value || 'Cash';

    const updates = {
      type: type,
      person: person,
      amount: amount,
      principal: amount,
      interestRate: interestRate,
      startDate: startDate,
      dueDate: dueDate,
      note: note,
      phone: phone,
      upiId: upiId,
      category: category,
      recurrence: recurrence,
      collected: collected,
      loanAccount: loanAccount,
      modifiedAt: nowISO1()
    };

    if (collected) {
      updates.collectedAt = loan.collectedAt || nowISO1();
    } else {
      updates.collectedAt = null;
    }

    Object.assign(loan, updates);
    if (updates.recurrence && updates.recurrence !== 'None' && !loan.seriesId) loan.seriesId = uid('series');
    if (!updates.recurrence || updates.recurrence === 'None') loan.seriesId = null;

    if (Array.isArray(state.loans)) {
      const idx = state.loans.findIndex(l => String(l.id) === String(loan.id));
      if (idx !== -1) {
        state.loans[idx] = loan;
      } else {
        state.loans.push(loan);
      }
    }

    await put('loans', loan);

    // Keep linked initial disbursement transaction in sync if user changed type, amount, account, date or category
    if (Array.isArray(state.transactions)) {
      const linkedTx = state.transactions.find(t =>
        !t.deleted &&
        t.interlink &&
        t.interlink.sourceModule === 'loans' &&
        String(t.interlink.sourceId) === String(loan.id) &&
        (!Array.isArray(loan.repayments) || !loan.repayments.some(r => String(r.linkedTxId) === String(t.id))) &&
        (t.interlink.refType === 'loan_disbursement' || (/^Loan (from|to|given to|taken from) /.test(String(t.note || ''))))
      );
      if (linkedTx) {
        const isGiven = loan.type === 'given';
        linkedTx.type = isGiven ? 'out' : 'in';
        linkedTx.amount = Number(loan.amount) || linkedTx.amount;
        linkedTx.account = loan.loanAccount || linkedTx.account || 'Cash';
        linkedTx.category = loan.category || linkedTx.category || 'Loans';
        linkedTx.date = loan.startDate || linkedTx.date;
        linkedTx.note = `Loan ${isGiven ? 'given to' : 'taken from'} ${loan.person}${loan.note ? `: ${loan.note}` : ''}`;
        linkedTx.interlink.refType = 'loan_disbursement';
        linkedTx.updatedAt = new Date().toISOString();
        try { await put('transactions', linkedTx); } catch (e) {}
      }
    }

    if (typeof autoBackup === 'function') autoBackup();
    if (typeof showToast === 'function') showToast('✅ Loan details updated successfully', 'success');
    const scrollPos = window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0;
    closeEditLoanModal();

    if (onSaveCallback) onSaveCallback();
    else {
      const wealthContainer = document.querySelector('#wealth-tab-content') || document.querySelector('#loansOverview');
      if (wealthContainer && typeof renderWealthLoans === 'function') renderWealthLoans(wealthContainer);
    }
    if (typeof renderAll === 'function') renderAll();

    if (scrollPos > 0) {
      requestAnimationFrame(() => { window.scrollTo({ top: scrollPos, behavior: 'instant' }); });
      setTimeout(() => { window.scrollTo({ top: scrollPos, behavior: 'instant' }); }, 50);
      setTimeout(() => { window.scrollTo({ top: scrollPos, behavior: 'instant' }); }, 150);
    }
  };
}

function closeEditLoanModal() {
  const overlay = document.getElementById('editLoanModalOverlay');
  if (overlay) overlay.classList.remove('show');
  setTimeout(() => {
    const container = document.getElementById('globalModals');
    if (container) container.innerHTML = '';
  }, 200);
}

// ------------------------------------------------------------
// 8. HELPER: Floating Action Button
// ------------------------------------------------------------
function ensureFAB() {
  const isLoansPage = typeof window !== 'undefined' && (window._currentActivePage === 'loans' || window.LM_getActivePage?.() === 'loans');
  const existing = document.getElementById('wealthLoansFAB');
  if (existing) {
    existing.style.display = isLoansPage ? 'flex' : 'none';
    return;
  }
  const fab = document.createElement('button');
  fab.id = 'wealthLoansFAB';
  fab.innerHTML = '+';
  fab.title = 'Add Personal Loan';
  fab.style.display = isLoansPage ? 'flex' : 'none';
  fab.style.alignItems = 'center';
  fab.style.justifyContent = 'center';
  fab.style.position = 'fixed';
  fab.style.bottom = '5rem';
  fab.style.right = '16px';
  fab.style.width = '52px';
  fab.style.height = '52px';
  fab.style.borderRadius = '50%';
  fab.style.backgroundColor = '#10b981';
  fab.style.color = 'white';
  fab.style.fontSize = '26px';
  fab.style.fontWeight = 'normal';
  fab.style.lineHeight = '1';
  fab.style.border = 'none';
  fab.style.boxShadow = '0 4px 12px rgba(0,0,0,0.25)';
  fab.style.zIndex = '999';
  fab.style.cursor = 'pointer';
  fab.onclick = () => openAddLoanModal();
  document.body.appendChild(fab);
}

// ------------------------------------------------------------
// 9. UTILITY: loanKey (for duplicate detection)
// ------------------------------------------------------------
function loanKey(loan) {
  return `${loan.person}|${loan.type}|${loan.amount}|${loan.dueDate}|${loan.category || ''}`;
}

// ------------------------------------------------------------
// 10. ACCORDION TOGGLE (for per‑person expandable rows)
// ------------------------------------------------------------
function togglePersonLoans(rowId) {
  const row = document.getElementById(rowId);
  const icon = document.getElementById(rowId + '_icon');
  if (!row) return;
  const visible = row.style.display !== 'none';
  row.style.display = visible ? 'none' : '';
  if (icon) icon.textContent = visible ? '▼' : '▲';
}

/* ─────────────────────────────────────────────────────────────
   TAB 4 — NET WORTH
───────────────────────────────────────────────────────────── */
function renderWealthNetWorth(container) {
  const nw         = getNetWorth();
  const assets     = getTotalAssets();
  const liabilities= getTotalLiabilities();
  const snapshots  = (state.net_worth_snapshots||[]).sort((a,b)=>new Date(a.date)-new Date(b.date));
  const lastSnap   = snapshots[snapshots.length-1];
  const change     = lastSnap ? nw - toNum(lastSnap.netWorth) : 0;

  // Also include personal loan net balance in display
  const loanSummary  = getLoanSummary();
  const personalNet  = loanSummary.netBalance; // +ve = owed to you, -ve = you owe

  const chartLabels  = snapshots.map(s=>s.date.slice(5));
  const chartData    = snapshots.map(s=>s.netWorth);

  const snapshotList = snapshots.length === 0
    ? `<div class="empty-state" style="padding:32px;">
        <div class="empty-state-icon">📸</div>
        <div class="empty-state-text">No snapshots yet</div>
        <div class="empty-state-sub">Snapshots record your net worth over time so you can track growth.</div>
       </div>`
    : `<div class="tx-list">`
      + [...snapshots].reverse().map(s => {
          const d = s.change||0;
          return `<div class="list-item">
            <div class="tx-icon ${d>=0?'income':'expense'}">${d>=0?'📈':'📉'}</div>
            <div class="list-item-info">
              <div class="list-item-name">${s.date}</div>
              <div class="list-item-sub">Assets: ${fmtINR(s.assets)} · Liabilities: ${fmtINR(s.liabilities)}</div>
            </div>
            <div style="text-align:right;">
              <div class="list-item-amount" style="color:${s.netWorth>=0?'var(--teal)':'var(--rose)'};">${fmtINR(s.netWorth)}</div>
              ${d!==0?`<div style="font-size:11px;color:${d>=0?'var(--emerald)':'var(--rose)'};display:inline-flex;align-items:center;gap:2px;">${d>=0?'<span class="live-arrow-up">▲</span> +':'<span class="live-arrow-down">▼</span> '}${fmtINR(d)}</div>`:''}
            </div>
            <button onclick="deleteNetWorthSnapshot('${s.id}')"
                    style="background:none;border:none;cursor:pointer;color:var(--text-3);padding:4px;margin-left:4px;">×</button>
          </div>`;
        }).join('')
      + `</div>`;

  // Net worth as % of FI target (25× annual expense) for ring
  const annualExp = (DataEngine?.getTransactionAverages?.()?.avgExpense || 0) * 12;
  const fiTarget  = annualExp > 0 ? annualExp * 25 : 0;
  const fiPct     = fiTarget > 0 ? Math.min(100, (nw / fiTarget) * 100) : 0;
  const ringR     = 42, ringC = 50, ringCirc = 2 * Math.PI * ringR;
  const ringOffset = ringCirc * (1 - fiPct / 100);
  const ringColor  = nw >= 0 ? 'var(--teal)' : 'var(--rose)';

  container.innerHTML = `
    <div class="chart-card" style="margin-bottom:16px;">
      <div style="display:flex;align-items:center;gap:20px;flex-wrap:wrap;justify-content:center;">
        <!-- Animated SVG ring -->
        <div style="position:relative;flex-shrink:0;">
          <svg class="nw-ring" width="100" height="100" viewBox="0 0 100 100">
            <circle class="nw-ring-track" cx="${ringC}" cy="${ringC}" r="${ringR}" stroke-width="8"/>
            <circle class="nw-ring-fill" id="nwRingFill"
              cx="${ringC}" cy="${ringC}" r="${ringR}" stroke-width="8"
              stroke="${ringColor}"
              stroke-dasharray="${ringCirc}"
              stroke-dashoffset="${ringCirc}"/>
          </svg>
          <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;">
            <span style="font-family:var(--font-m);font-size:13px;font-weight:700;color:${ringColor};">${fiPct.toFixed(0)}%</span>
            <span style="font-size:9px;color:var(--text-3);">to FI</span>
          </div>
        </div>
        <div style="text-align:center;flex:1;min-width:160px;">
          <div class="kpi-label" style="margin-bottom:6px;">YOUR CURRENT NET WORTH</div>
          <div class="score-reveal" style="font-family:var(--font-m);font-size:clamp(24px,4vw,36px);font-weight:700;color:${nw>=0?'var(--teal)':'var(--rose)'};" id="nwBigVal">${fmtINR(nw)}</div>
          ${change!==0?`<div style="margin-top:6px;font-size:13px;color:${change>=0?'var(--emerald)':'var(--rose)'};">
            ${change>=0?'↑':'↓'} ${fmtINR(Math.abs(change))} from last snapshot</div>`:''}
          ${fiTarget>0?`<div style="font-size:11px;color:var(--text-3);margin-top:4px;">FI Target: ${fmtINR(fiTarget)}</div>`:''}
        </div>
      </div>
      <div class="lm-grid-3" style="gap:12px;margin-top:16px;
                  padding-top:16px;border-top:1px solid var(--border);">
        <div class="card-enter ce-1">
          <div class="kpi-label">ASSETS</div>
          <div style="font-family:var(--font-m);font-size:16px;font-weight:600;color:var(--emerald);" id="nwAssetVal">${fmtINR(assets)}</div>
        </div>
        <div class="card-enter ce-2">
          <div class="kpi-label">LIABILITIES</div>
          <div style="font-family:var(--font-m);font-size:16px;font-weight:600;color:${liabilities>0?'var(--rose)':'var(--text-3)'};" id="nwLiabVal">${fmtINR(liabilities)}</div>
        </div>
        <div class="card-enter ce-3">
          <div class="kpi-label">PERSONAL LOANS NET</div>
          <div style="font-family:var(--font-m);font-size:16px;font-weight:600;color:${personalNet>=0?'var(--emerald)':'var(--rose)'};" id="nwLoanVal">
            ${personalNet>=0?'+':''}${fmtINR(personalNet)}
          </div>
        </div>
      </div>
    </div>

    ${snapshots.length > 1 ? `
    <div class="chart-card" style="margin-bottom:16px;">
      <div class="chart-card-title"><span style="color:var(--teal)">●</span> Net Worth History</div>
      <div class="chart-wrap" style="height:180px;"><canvas id="nwHistoryChart"></canvas></div>
    </div>` : ''}

    <div class="section-heading">
      <div class="section-title"><span class="dot" style="background:var(--teal)"></span>Snapshots</div>
      <button class="btn-submit" style="width:auto;padding:8px 16px;margin:0;font-size:12px;"
              onclick="takeNetWorthSnapshot()">📸 Take Snapshot</button>
    </div>
    <div class="tx-card">${snapshotList}</div>`;

  // Animate ring + counters
  setTimeout(() => {
    const ring = document.getElementById('nwRingFill');
    if (ring) ring.style.strokeDashoffset = String(ringOffset);
    wealthAnimateValue(document.getElementById('nwBigVal'),  nw,          900);
    wealthAnimateValue(document.getElementById('nwAssetVal'), assets,     700);
    wealthAnimateValue(document.getElementById('nwLiabVal'),  liabilities, 800);
    wealthAnimateValue(document.getElementById('nwLoanVal'),  personalNet, 750);
  }, 60);

  if (snapshots.length > 1) {
    setTimeout(() => {
      const ctx = document.getElementById('nwHistoryChart');
      if (!ctx || typeof Chart === 'undefined') return;
      if (typeof Chart.getChart === 'function') {
        const existing = Chart.getChart(ctx);
        if (existing) { try { existing.destroy(); } catch(e){} }
      }
      if (window._nwHistoryChartInstance && typeof window._nwHistoryChartInstance.destroy === 'function') {
        try { window._nwHistoryChartInstance.destroy(); } catch(e){}
        window._nwHistoryChartInstance = null;
      }
      const tcNW = window.LM_getChartThemeColors ? window.LM_getChartThemeColors() : { tick: '#475569', grid: 'rgba(15,23,42,0.08)' };
      window._nwHistoryChartInstance = new Chart(ctx, {
        type: 'line',
        data: { labels: chartLabels, datasets: [{
          label: 'Net Worth', data: chartData,
          borderColor: tcNW.isLight ? '#0f5ce8' : 'rgba(0,212,180,1)', backgroundColor: tcNW.isLight ? 'rgba(15,92,232,0.10)' : 'rgba(0,212,180,0.1)',
          borderWidth: 2, fill: true, tension: 0.4, pointRadius: 4,
          pointBackgroundColor: tcNW.isLight ? '#0f5ce8' : 'rgba(0,212,180,1)'
        }]},
        options: {
          responsive: true, maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: { grid:{display:false}, ticks:{color: tcNW.tick, font:{size:10}} },
            y: { grid:{color: tcNW.grid},
                 ticks:{color: tcNW.tick, font:{size:10}, callback: v => '₹'+(v>=100000?(v/100000).toFixed(1)+'L':v>=1000?(v/1000).toFixed(0)+'K':v)}}
          }
        }
      });
    }, 50);
  }
}

async function takeNetWorthSnapshot() {
  const nw   = getNetWorth();
  const snaps = state.net_worth_snapshots||[];
  const last  = snaps[snaps.length-1];
  const snap  = {
    date: nowISO(), netWorth: nw,
    assets: getTotalAssets(), liabilities: getTotalLiabilities(),
    change: last ? nw - toNum(last.netWorth) : 0
  };
  try {
    const id = await put('net_worth_snapshots', snap);
    snap.id = id;
    state.net_worth_snapshots = [...snaps, snap];
    showToast('✅ Snapshot saved!', 'success');
    switchWealthTab('networth');
  } catch(e) { showToast('❌ Failed to save snapshot', 'error'); }
}

async function deleteNetWorthSnapshot(id) {
  if (!(await _wealthConfirm('Delete this Net Worth snapshot?', 'Delete Snapshot'))) return;
  try {
    await del('net_worth_snapshots', Number(id));
    state.net_worth_snapshots = state.net_worth_snapshots.filter(s=>String(s.id)!==String(id));
    showToast('Snapshot deleted','info');
    switchWealthTab('networth');
  } catch(e) { showToast('Failed to delete','error'); }
}

/* ─────────────────────────────────────────────────────────────
   TAB 5 — ALLOCATION
───────────────────────────────────────────────────────────── */
async function ensureAllocationTargets() {
  if (!state.allocation_targets || !state.allocation_targets.length) {
    const saved = await getAll('allocation_targets');
    if (!saved.length) {
      for (const d of DEFAULT_ALLOCATION) await put('allocation_targets', d);
      state.allocation_targets = [...DEFAULT_ALLOCATION];
    } else {
      state.allocation_targets = saved;
    }
  }
}

function renderWealthAllocation(container) {
  ensureAllocationTargets().then(() => _doRenderAllocation(container));
}

function computeRebalancePlan(freshCash, targets, actualMap) {
  const surplus = Math.max(0, Number(freshCash) || 0);
  const tgtList = Array.isArray(targets) && targets.length ? targets : DEFAULT_ALLOCATION;
  const act = actualMap || {};
  const currentTotal = tgtList.reduce((s, t) => s + (Number(act[t.category]) || 0), 0);
  const postTotal = currentTotal + surplus;

  // Tax-aware fresh-cash allocation fills underweight buckets proportionally first
  const rawDeltas = tgtList.map(t => {
    const curAmt = Number(act[t.category]) || 0;
    const idealAmt = (postTotal * (Number(t.target) || 0)) / 100;
    const diff = idealAmt - curAmt;
    return { category: t.category, targetPct: t.target, curAmt, idealAmt, diff };
  });

  if (surplus > 0) {
    const underweights = rawDeltas.filter(d => d.diff > 0);
    const totalNeed = underweights.reduce((s, d) => s + d.diff, 0);
    return rawDeltas.map(d => {
      const allocate = (totalNeed > 0 && d.diff > 0) ? Math.round((d.diff / totalNeed) * surplus) : 0;
      return {
        category: d.category,
        targetPct: d.targetPct,
        curAmt: Math.round(d.curAmt),
        idealAmt: Math.round(d.idealAmt),
        action: allocate > 0 ? 'BUY' : 'HOLD',
        amount: allocate
      };
    });
  }

  return rawDeltas.map(d => ({
    category: d.category,
    targetPct: d.targetPct,
    curAmt: Math.round(d.curAmt),
    idealAmt: Math.round(d.idealAmt),
    action: d.diff > 500 ? 'BUY' : d.diff < -500 ? 'SELL (Check STCG/LTCG)' : 'ON TRACK',
    amount: Math.round(Math.abs(d.diff))
  }));
}
if (typeof window !== 'undefined') window.LM_computeRebalancePlan = computeRebalancePlan;

function _doRenderAllocation(container) {
  const targets     = state.allocation_targets.length ? state.allocation_targets : DEFAULT_ALLOCATION;
  const assets      = state.investments||[];
  const actual      = {};
  assets.forEach(a => { const c = getAssetCategory(a); actual[c] = (actual[c]||0) + getAssetCurrentValue(a); });
  if (typeof window !== 'undefined' && window.LM_StockPortfolioService?.getPortfolioSummary) {
    try {
      const stkVal = Number(window.LM_StockPortfolioService.getPortfolioSummary().currentPortfolioValue || 0);
      if (stkVal > 0 && !assets.some(a => String(a.id || '').startsWith('stk_sync_'))) {
        actual['Equity'] = (actual['Equity'] || 0) + stkVal;
      }
    } catch (e) {}
  }
  const totalCurrent = Object.values(actual).reduce((s, v) => s + v, 0) || getTotalAssets();

  const barSegments = targets.map(t =>
    `<div style="flex:${t.target};background:${(ASSET_CATEGORIES[t.category]||{color:'#888'}).color};height:100%;"></div>`
  ).join('');

  const rows = targets.map(t => {
    const catInfo   = ASSET_CATEGORIES[t.category]||{icon:'💼',color:'#888'};
    const actualAmt = actual[t.category]||0;
    const actualPct = totalCurrent > 0 ? ((actualAmt/totalCurrent)*100).toFixed(0) : 0;
    const tgtAmt    = totalCurrent * t.target / 100;
    const gapPct    = toNum(actualPct) - t.target;
    const gapAmt    = actualAmt - tgtAmt;
    const action    = gapAmt < -1000
      ? `<span style="color:var(--emerald);font-size:12px;cursor:pointer;" onclick="openAddAssetModal()">Add ${fmtINR(Math.abs(gapAmt))}</span>`
      : gapAmt > 1000
      ? `<span style="color:var(--rose);font-size:12px;">Reduce ${fmtINR(gapAmt)}</span>`
      : `<span style="color:var(--text-3);font-size:12px;">On track</span>`;
    return `
      <tr>
        <td><div style="display:flex;align-items:center;gap:8px;">
          <div style="width:10px;height:10px;border-radius:2px;background:${catInfo.color};flex-shrink:0;"></div>
          <span style="font-size:13px;font-weight:600;">${t.category}</span>
        </div></td>
        <td class="wealth-td-mono">${actualPct}%</td>
        <td class="wealth-td-mono">${fmtINR(actualAmt)}</td>
        <td class="wealth-td-mono">${t.target}%</td>
        <td class="wealth-td-mono">${fmtINR(tgtAmt)}</td>
        <td class="wealth-td-mono">
          <span style="display:inline-block;padding:2px 8px;border-radius:99px;font-size:11px;
            background:${Math.abs(gapPct)<=5?'rgba(52,211,153,0.12)':gapPct<0?'rgba(96,165,250,0.12)':'rgba(251,113,133,0.12)'};
            color:${Math.abs(gapPct)<=5?'var(--emerald)':gapPct<0?'var(--blue, #3b82f6)':'var(--rose)'};">
            ${gapPct>0?'+':''}${gapPct}%
          </span>
        </td>
        <td>${action}</td>
      </tr>`;
  }).join('');

  const sipItems = state.sip_plan||[];
  const chartLabels = targets.map(t=>t.category);
  const chartData   = targets.map(t=>actual[t.category]||0);
  const chartColors = targets.map(t=>(ASSET_CATEGORIES[t.category]||{color:'#888'}).color);

  container.innerHTML = `
    <div class="two-col" style="margin-bottom:16px;">
      <div class="chart-card">
        <div class="chart-card-title">
          <span style="color:var(--gold)">●</span> Target Allocation
          <button class="section-action" onclick="openEditAllocationModal()" style="margin-left:auto;font-size:11px;">✏️ Edit</button>
        </div>
        <div style="display:flex;height:10px;border-radius:99px;overflow:hidden;gap:1px;margin-bottom:8px;">${barSegments}</div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          ${targets.map(t=>`<div style="display:flex;align-items:center;gap:4px;font-size:11px;">
            <span style="width:8px;height:8px;border-radius:50%;background:${(ASSET_CATEGORIES[t.category]||{color:'#888'}).color};display:inline-block;"></span>
            ${t.category} ${t.target}%</div>`).join('')}
        </div>
      </div>
      <div class="chart-card" style="display:flex;flex-direction:column;align-items:center;">
        <div class="chart-card-title" style="width:100%"><span style="color:var(--gold)">●</span> Current Allocation</div>
        ${totalCurrent > 0
          ? `<div class="chart-wrap" style="height:160px;width:100%;max-width:220px;"><canvas id="allocDoughnut"></canvas></div>`
          : `<div class="empty-state" style="padding:24px;"><div class="empty-state-icon">🥧</div><div class="empty-state-text">No assets yet</div></div>`}
      </div>
    </div>

    <div class="chart-card" style="margin-bottom:16px;overflow-x:auto;">
      <div class="section-heading"><div class="section-title"><span class="dot"></span>Target vs Actual</div></div>
      <table class="wealth-table">
        <thead>
          <tr><th>CATEGORY</th><th>ACTUAL</th><th>CUR VAL</th><th>TARGET</th><th>TGT VAL</th><th>GAP</th><th>ACTION</th></tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>

    <div class="chart-card" style="margin-bottom:16px;">
      <div class="section-heading" style="margin-bottom:10px;">
        <div class="section-title"><span class="dot" style="background:var(--teal)"></span>⚖️ Tax-Aware Rebalance Planner</div>
        <div style="display:flex;align-items:center;gap:8px;">
          <label style="font-size:11px;color:var(--text-3);" for="rebalFreshInput">Fresh Cash (₹)</label>
          <input id="rebalFreshInput" type="number" min="0" value="25000" class="form-input" style="width:110px;padding:5px 8px;font-size:12px;" />
        </div>
      </div>
      <div id="rebalPlanOutput" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:8px;"></div>
    </div>

    <div class="section-heading">
      <div class="section-title"><span class="dot" style="background:var(--violet)"></span>Monthly SIP Plan</div>
      <button class="section-action" onclick="openAddSIPModal()">+ Add Instrument</button>
    </div>
    <div class="chart-card" id="sipPlanContainer">
      ${sipItems.length === 0
        ? `<div class="empty-state" style="padding:24px;"><div class="empty-state-icon">💰</div>
           <div class="empty-state-text">No monthly SIP plan yet</div>
           <button class="btn-submit" style="width:auto;margin-top:12px;" onclick="openAddSIPModal()">+ Add Instrument</button></div>`
        : renderSIPList(sipItems)}
    </div>`;

  if (totalCurrent > 0) {
    setTimeout(() => {
      const ctx = document.getElementById('allocDoughnut');
      if (!ctx || typeof Chart === 'undefined') return;
      if (typeof Chart.getChart === 'function') {
        const existing = Chart.getChart(ctx);
        if (existing) { try { existing.destroy(); } catch(e){} }
      }
      if (window._allocDoughnutChartInstance && typeof window._allocDoughnutChartInstance.destroy === 'function') {
        try { window._allocDoughnutChartInstance.destroy(); } catch(e){}
        window._allocDoughnutChartInstance = null;
      }
      window._allocDoughnutChartInstance = new Chart(ctx, {
        type: 'doughnut',
        data: { labels: chartLabels, datasets: [{ data: chartData, backgroundColor: chartColors, borderWidth: 2, borderColor: 'transparent' }] },
        options: { responsive:true, maintainAspectRatio:false, cutout:'65%',
                   plugins: { legend:{display:false}, tooltip:{callbacks:{label:c=>` ${c.label}: ${fmtINR(c.raw)}`}} } }
      });
    }, 50);
  }

  const renderRebalCards = () => {
    const inp = document.getElementById('rebalFreshInput');
    const out = document.getElementById('rebalPlanOutput');
    if (!out) return;
    const plan = computeRebalancePlan(inp ? inp.value : 25000, targets, actual);
    out.innerHTML = plan.map(p => {
      const col = p.action === 'BUY' ? 'var(--emerald)' : p.action.startsWith('SELL') ? 'var(--gold)' : 'var(--text-3)';
      return `<div style="padding:10px;border-radius:10px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.07);">
        <div style="font-size:12px;font-weight:700;">${p.category} (${p.targetPct}%)</div>
        <div style="font-size:14px;font-weight:800;color:${col};margin-top:4px;">${p.action}${p.amount > 0 ? ': ' + fmtINR(p.amount) : ''}</div>
      </div>`;
    }).join('');
  };
  renderRebalCards();
  document.getElementById('rebalFreshInput')?.addEventListener('input', renderRebalCards);
}

function renderSIPList(sipItems) {
  const total = sipItems.reduce((s,i)=>s+toNum(i.monthlyAmount),0);
  return `<div style="margin-bottom:12px;font-size:12px;">Total monthly investment:
    <strong style="color:var(--teal);">${fmtINR(total)}</strong></div>
    ${sipItems.map(item=>`
      <div class="list-item" style="justify-content:space-between;">
        <div style="display:flex;align-items:center;gap:10px;">
          <div style="width:8px;height:8px;border-radius:50%;background:${(ASSET_CATEGORIES[item.category]||{color:'#888'}).color};flex-shrink:0;"></div>
          <div><div class="list-item-name">${item.name}</div><div class="list-item-sub">${item.category} · ${item.percentage||0}%</div></div>
        </div>
        <div style="display:flex;align-items:center;gap:8px;">
          <div class="list-item-amount" style="color:var(--teal);">${fmtINR(item.monthlyAmount)}</div>
          <button onclick="deleteSIPItem('${item.id}')" style="background:none;border:none;cursor:pointer;color:var(--text-3);padding:4px;">×</button>
        </div>
      </div>`).join('')}`;
}

/* ─────────────────────────────────────────────────────────────
   MODALS — Add/Edit Asset
───────────────────────────────────────────────────────────── */
function openAddAssetModal(prefill = {}) {
  const html = `
    <div class="modal-overlay show" id="addAssetOverlay">
      <div class="modal" style="max-width:560px;">
        <div class="modal-header">
          <h3 class="modal-title">➕ ${prefill.id?'Edit':'Add'} Asset</h3>
          <button class="modal-close" onclick="closeWealthModal('addAssetOverlay')">×</button>
        </div>
        <div class="modal-body">
          <form id="addAssetForm" class="space-y-4">
            <div class="grid-2">
              <div>
                <label class="form-label">ASSET NAME*</label>
                <input id="ast_name" class="form-input" value="${prefill.name||''}" required />
              </div>
              <div>
                <label class="form-label">TYPE*</label>
                <select id="ast_type" class="form-input" onchange="toggleAssetFields();updateAssetPreview()">
                  <option value="GOLD"        ${prefill.type==='GOLD'       ?'selected':''}>🪙 Gold (Physical)</option>
                  <option value="SILVER"      ${prefill.type==='SILVER'     ?'selected':''}>🥈 Silver</option>
                  <option value="STOCK"       ${prefill.type==='STOCK'      ?'selected':''}>📈 Stock</option>
                  <option value="MUTUAL_FUND" ${prefill.type==='MUTUAL_FUND'?'selected':''}>📊 Mutual Fund (Lumpsum)</option>
                  <option value="SIP"         ${prefill.type==='SIP'        ?'selected':''}>🔄 SIP / MF (SIP)</option>
                  <option value="FD"          ${prefill.type==='FD'         ?'selected':''}>🏦 Fixed Deposit</option>
                  <option value="RD"          ${prefill.type==='RD'         ?'selected':''}>📆 Recurring Deposit</option>
                  <option value="REAL_ESTATE" ${prefill.type==='REAL_ESTATE'?'selected':''}>🏠 Real Estate</option>
                  <option value="EPF"         ${prefill.type==='EPF'        ?'selected':''}>💰 EPF / PPF</option>
                  <option value="BOND"        ${prefill.type==='BOND'       ?'selected':''}>📜 Bond</option>
                  <option value="CASH"        ${prefill.type==='CASH'       ?'selected':''}>💵 Cash/Savings</option>
                </select>
              </div>
            </div>

            <div id="ast_qty_section" class="grid-2">
              <div>
                <label class="form-label">QUANTITY / UNITS</label>
                <input id="ast_qty" type="number" step="0.001" class="form-input"
                       value="${prefill.qty||''}" oninput="updateAssetPreview()" />
              </div>
              <div>
                <label class="form-label">BUY PRICE / AVG COST</label>
                <input id="ast_buyPrice" type="number" step="0.01" class="form-input"
                       value="${prefill.buyPrice||''}" oninput="updateAssetPreview()" />
              </div>
            </div>

            <div id="ast_cur_section" class="grid-2">
              <div>
                <label class="form-label">CURRENT PRICE (LTP)</label>
                <input id="ast_currentPrice" type="number" step="0.01" class="form-input"
                       value="${prefill.currentPrice||''}" oninput="updateAssetPreview()" />
              </div>
              <div>
                <label class="form-label">SUB-TYPE / LABEL</label>
                <input id="ast_subType" class="form-input" value="${prefill.subType||''}" />
              </div>
            </div>

            <!-- AMFI Live NAV Auto-Refresh for Mutual Funds & SIPs -->
            <div id="ast_amfi_section" class="grid-2" style="display:none;">
              <div>
                <label class="form-label">AMFI SCHEME CODE (LIVE NAV)</label>
                <div style="display:flex;gap:6px;">
                  <input id="ast_schemeCode" class="form-input" placeholder="e.g. 120503"
                         value="${prefill.schemeCode||prefill.amfiCode||''}" />
                  <button type="button" class="btn-secondary" style="padding:0 10px;font-size:12px;white-space:nowrap;"
                          onclick="fetchAssetLiveNav()">⚡ Fetch</button>
                </div>
              </div>
              <div>
                <label class="form-label">LAST NAV DATE</label>
                <input id="ast_navDate" class="form-input" value="${prefill.navDate||''}" readonly placeholder="Auto-populated" style="opacity:0.85;" />
              </div>
            </div>

            <div id="ast_principal_section" class="grid-2" style="display:none;">
              <div>
                <label class="form-label">PRINCIPAL AMOUNT</label>
                <input id="ast_principal" type="number" step="0.01" class="form-input" value="${prefill.principal||''}" />
              </div>
              <div>
                <label class="form-label">INTEREST RATE (%)</label>
                <input id="ast_rate" type="number" step="0.01" class="form-input" value="${prefill.rate||''}" />
              </div>
            </div>

            <div id="ast_tenure_section" class="grid-2" style="display:none;">
              <div>
                <label class="form-label">TENURE (MONTHS)</label>
                <input id="ast_tenure" type="number" class="form-input" value="${prefill.tenureMonths||''}" />
              </div>
              <div>
                <label class="form-label">START DATE</label>
                <input id="ast_startDate" type="date" class="form-input" value="${prefill.startDate||nowISO()}" />
              </div>
            </div>

            <!-- Live P&L Preview -->
            <div id="ast_preview" style="display:none;background:var(--bg3);border-radius:10px;padding:12px;">
              <div class="lm-grid-3" style="gap:8px;text-align:center;">
                <div><div class="kpi-label" style="font-size:9px;">INVESTED</div>
                  <div id="prev_invested" style="font-family:var(--font-m);font-size:13px;font-weight:600;"></div></div>
                <div><div class="kpi-label" style="font-size:9px;">CURRENT VALUE</div>
                  <div id="prev_current" style="font-family:var(--font-m);font-size:13px;font-weight:600;color:var(--teal);"></div></div>
                <div><div class="kpi-label" style="font-size:9px;">P&amp;L</div>
                  <div id="prev_pnl" style="font-family:var(--font-m);font-size:13px;font-weight:600;"></div></div>
              </div>
            </div>

            <div>
              <label class="form-label">NOTES (OPTIONAL)</label>
              <input id="ast_notes" class="form-input" value="${prefill.notes||''}" />
            </div>

            <div class="grid-2">
              <button type="submit" class="btn-submit">💾 Save Asset</button>
              <button type="button" class="btn-secondary" onclick="closeWealthModal('addAssetOverlay')">Cancel</button>
            </div>
          </form>
        </div>
      </div>
    </div>`;

  document.getElementById('wealthModals').innerHTML = html;
  toggleAssetFields();

  document.getElementById('addAssetForm').onsubmit = async (e) => {
    e.preventDefault();
    const type = document.getElementById('ast_type').value;
    const asset = {
      name:              document.getElementById('ast_name').value.trim(),
      type,
      subType:           document.getElementById('ast_subType').value.trim(),
      qty:               parseFloat(document.getElementById('ast_qty').value)||0,
      stockQty:          parseFloat(document.getElementById('ast_qty').value)||0,
      buyPrice:          parseFloat(document.getElementById('ast_buyPrice').value)||0,
      avgCost:           parseFloat(document.getElementById('ast_buyPrice').value)||0,
      stockBuyPrice:     parseFloat(document.getElementById('ast_buyPrice').value)||0,
      currentPrice:      parseFloat(document.getElementById('ast_currentPrice').value)||0,
      ltp:               parseFloat(document.getElementById('ast_currentPrice').value)||0,
      stockCurrentPrice: parseFloat(document.getElementById('ast_currentPrice').value)||0,
      principal:         parseFloat(document.getElementById('ast_principal').value)||0,
      rate:              parseFloat(document.getElementById('ast_rate').value)||0,
      tenureMonths:      parseInt(document.getElementById('ast_tenure').value)||0,
      startDate:         document.getElementById('ast_startDate').value,
      notes:             document.getElementById('ast_notes').value.trim(),
      schemeCode:        document.getElementById('ast_schemeCode')?.value.trim() || undefined,
      amfiCode:          document.getElementById('ast_schemeCode')?.value.trim() || undefined,
      navDate:           document.getElementById('ast_navDate')?.value || undefined,
      wealthCategory:    getAssetCategoryFromType(type),
      createdAt:         new Date().toISOString()
    };
    if (prefill.id) {
      asset.id = prefill.id;
      await put('investments', asset);
      state.investments = state.investments.map(i => i.id === asset.id ? asset : i);
      showToast('✅ Asset updated!', 'success');
    } else {
      const id = await put('investments', asset);
      asset.id = id;
      state.investments.push(asset);
      showToast('✅ Asset added!', 'success');
    }
    closeWealthModal('addAssetOverlay');
    switchWealthTab('assets');
  };
}

/* Live preview inside Add Asset modal */
function updateAssetPreview() {
  const type     = document.getElementById('ast_type')?.value||'';
  const qty      = parseFloat(document.getElementById('ast_qty')?.value)||0;
  const buyP     = parseFloat(document.getElementById('ast_buyPrice')?.value)||0;
  const curP     = parseFloat(document.getElementById('ast_currentPrice')?.value)||0;
  const preview  = document.getElementById('ast_preview');
  const isQtyType= ['STOCK','SIP','MUTUAL_FUND','GOLD','SILVER','PHYSICAL','COMMODITY'].includes(type);
  if (!preview) return;
  if (!isQtyType || qty === 0 || buyP === 0) { preview.style.display='none'; return; }
  const invested = qty * buyP;
  const current  = qty * (curP > 0 ? curP : buyP);
  const pnl      = current - invested;
  preview.style.display = '';
  document.getElementById('prev_invested').textContent = fmtINR(invested);
  document.getElementById('prev_current').textContent  = fmtINR(current);
  const pnlEl = document.getElementById('prev_pnl');
  pnlEl.textContent = (pnl>=0?'+':'') + fmtINR(pnl) + ' (' + (buyP>0?((pnl/invested)*100).toFixed(1):0) + '%)';
  pnlEl.style.color = pnl >= 0 ? 'var(--emerald)' : 'var(--rose)';
}

function toggleAssetFields() {
  const type = document.getElementById('ast_type')?.value;
  if (!type) return;
  const debtTypes = ['FD','RD','BOND','EPF'];
  const qtyS = document.getElementById('ast_qty_section');
  const priS = document.getElementById('ast_principal_section');
  const tenS = document.getElementById('ast_tenure_section');
  const curS = document.getElementById('ast_cur_section');
  const amfiS = document.getElementById('ast_amfi_section');
  if (amfiS) {
    amfiS.style.display = ['MUTUAL_FUND', 'SIP'].includes(type) ? '' : 'none';
  }
  if (debtTypes.includes(type)) {
    qtyS.style.display='none'; priS.style.display=''; tenS.style.display=''; curS.style.display='none';
  } else if (['REAL_ESTATE','CASH'].includes(type)) {
    qtyS.style.display='none'; priS.style.display=''; tenS.style.display='none'; curS.style.display='';
  } else {
    qtyS.style.display=''; priS.style.display='none'; tenS.style.display='none'; curS.style.display='';
  }
}

/* Handler for modal AMFI live NAV auto-fetch button */
window.fetchAssetLiveNav = async function () {
  const code = document.getElementById('ast_schemeCode')?.value.trim();
  if (!code) {
    if (typeof showToast === 'function') showToast('Please enter an AMFI Scheme Code', 'info');
    return;
  }
  if (!window.LM_AMFINavService) {
    if (typeof showToast === 'function') showToast('AMFI Service unavailable', 'error');
    return;
  }
  if (typeof showToast === 'function') showToast('Fetching live NAV...', 'info');
  const res = await window.LM_AMFINavService.fetchNav(code, true);
  if (res && res.nav > 0) {
    const curEl = document.getElementById('ast_currentPrice');
    const dateEl = document.getElementById('ast_navDate');
    const nameEl = document.getElementById('ast_name');
    if (curEl) curEl.value = res.nav;
    if (dateEl) dateEl.value = res.navDate || '';
    if (nameEl && !nameEl.value.trim() && res.schemeName) nameEl.value = res.schemeName;
    updateAssetPreview();
    if (typeof showToast === 'function') showToast(`✅ Live NAV: ₹${res.nav} (${res.navDate})`, 'success');
  } else {
    if (typeof showToast === 'function') showToast('Could not fetch NAV for scheme code ' + code, 'error');
  }
};

function openEditAssetModal(id) {
  const a = (state.investments||[]).find(a=>String(a.id)===String(id));
  if (a) openAddAssetModal(a);
}

async function deleteAsset(id) {
  if (!(await _wealthConfirm('Delete this asset from your Wealth portfolio?', 'Delete Asset'))) return;
  try {
    await del('investments', Number(id));
    state.investments = state.investments.filter(a=>String(a.id)!==String(id));
    showToast('Asset deleted','info');
    switchWealthTab('assets');
  } catch(e) { showToast('Failed to delete asset','error'); }
}

/* ─────────────────────────────────────────────────────────────
   MODAL — Add/Edit Liability (Bank / Formal EMI Loan)
───────────────────────────────────────────────────────────── */
function openAddLiabilityModal(prefill = {}) {
  const accounts = (state.dropdowns?.accounts || ['Bank Account', 'Cash']);
  const todayStr = new Date().toISOString().slice(0, 10);
  const nextDue = prefill.nextDueDate || prefill.dueDate || '';
  const hasExtraPrefill = Boolean(prefill.id && (prefill.principal || prefill.accountNo || prefill.collateral || prefill.notes));
  const html = `
    <div class="modal-overlay show" id="addLiabOverlay">
      <div class="modal loan-modal-box" style="max-width:560px;">
        <div class="loan-modal-header">
          <div class="loan-modal-header-icon">🏦</div>
          <div class="loan-modal-header-text">
            <h3 class="loan-modal-title">${prefill.id ? 'Edit' : 'Add'} Bank / EMI Loan</h3>
            <p class="loan-modal-subtitle">Track monthly EMIs, interest breakdown &amp; payoff schedule</p>
          </div>
          <button type="button" class="loan-modal-close-btn" onclick="closeWealthModal('addLiabOverlay')">×</button>
        </div>
        <div class="modal-body loan-modal-body">
          <form id="addLiabForm" class="space-y-4">
            <div><label class="form-label">Loan Name *</label>
              <input id="liab_name" class="form-input" placeholder="e.g. HDFC Home Loan" value="${escapeHtml(prefill.name || '')}" required /></div>
            <div class="grid-2">
              <div><label class="form-label">Loan Type *</label>
                <select id="liab_type" class="form-input">
                  ${LIABILITY_TYPES.map(t => `<option value="${escapeHtml(t)}" ${prefill.type === t ? 'selected' : ''}>${escapeHtml(t)}</option>`).join('')}
                </select></div>
              <div><label class="form-label">Bank / Lender</label>
                <input id="liab_lender" class="form-input" placeholder="e.g. HDFC / SBI" value="${escapeHtml(prefill.lender || '')}" /></div>
            </div>
            <div class="grid-2">
              <div><label class="form-label">Amount Left to Pay (₹) *</label>
                <input id="liab_outstanding" type="number" step="0.01" min="0" class="form-input" value="${prefill.outstanding ?? prefill.remainingAmount ?? ''}" required /></div>
              <div><label class="form-label">Interest Rate (% p.a.)</label>
                <input id="liab_rate" type="number" step="0.01" min="0" max="60" class="form-input" placeholder="e.g. 8.75" value="${prefill.interestRate ?? prefill.rate ?? ''}" /></div>
            </div>
            <div class="grid-2">
              <div><label class="form-label">Months Left (Tenure)</label>
                <input id="liab_tenure" type="number" min="1" max="480" class="form-input" placeholder="e.g. 60" value="${prefill.tenureMonths || ''}" /></div>
              <div><label class="form-label">Next EMI Due Date</label>
                <input id="liab_dueDate" type="date" class="form-input" value="${escapeHtml(nextDue || '')}" /></div>
            </div>
            <div>
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
                <label class="form-label" style="margin:0;">Monthly EMI Amount (₹)</label>
                <button type="button" id="liab_calc_emi_btn" class="section-action" style="padding:3px 10px;font-size:11px;color:var(--teal);">⚡ Calculate EMI</button>
              </div>
              <input id="liab_emi" type="number" step="0.01" min="0" class="form-input" placeholder="Auto-calculates from amount, rate &amp; months" value="${prefill.monthlyEmi ?? prefill.emiAmount ?? ''}" />
            </div>

            <details class="loan-more-details" ${hasExtraPrefill ? 'open' : ''}>
              <summary class="loan-more-summary">⚙️ More Details (Original Amount, Account No, Notes)</summary>
              <div class="loan-more-body space-y-4">
                <div class="grid-2">
                  <div><label class="form-label">Original Loan Amount (₹)</label>
                    <input id="liab_principal" type="number" step="0.01" class="form-input" value="${prefill.principal || ''}" /></div>
                  <div><label class="form-label">Start Date</label>
                    <input id="liab_startDate" type="date" class="form-input" value="${escapeHtml(prefill.startDate || '')}" /></div>
                </div>
                <div class="grid-2">
                  <div><label class="form-label">Loan Account No.</label>
                    <input id="liab_accountNo" class="form-input" placeholder="Optional" value="${escapeHtml(prefill.accountNo || '')}" /></div>
                  <div><label class="form-label">Auto-Debit Account</label>
                    <select id="liab_account" class="form-input">
                      ${accounts.map(a => `<option value="${escapeHtml(a)}" ${(prefill.paymentAccount || '') === a ? 'selected' : ''}>${escapeHtml(a)}</option>`).join('')}
                    </select></div>
                </div>
                <div class="grid-2">
                  <div><label class="form-label">Security / Collateral</label>
                    <input id="liab_collateral" class="form-input" placeholder="Optional" value="${escapeHtml(prefill.collateral || '')}" /></div>
                  <div><label class="form-label">Notes</label>
                    <input id="liab_notes" class="form-input" placeholder="Optional" value="${escapeHtml(prefill.notes || '')}" /></div>
                </div>
              </div>
            </details>

            <div class="loan-modal-footer">
              <button type="button" class="loan-btn-cancel" onclick="closeWealthModal('addLiabOverlay')">Cancel</button>
              <button type="submit" class="loan-btn-submit">💾 Save EMI Loan</button>
            </div>
          </form>
        </div>
      </div>
    </div>`;
  document.getElementById('wealthModals').innerHTML = html;

  const autoCalc = () => {
    const out = parseFloat(document.getElementById('liab_outstanding')?.value) || parseFloat(document.getElementById('liab_principal')?.value) || 0;
    const rate = parseFloat(document.getElementById('liab_rate')?.value) || 0;
    const tenure = parseInt(document.getElementById('liab_tenure')?.value, 10) || 0;
    if (out > 0 && tenure > 0 && window.LM_Amortization) {
      document.getElementById('liab_emi').value = window.LM_Amortization.calculateEMI(out, rate, tenure);
    } else if (typeof showToast === 'function') {
      showToast('Enter Outstanding/Principal and Tenure (months) to calculate EMI', 'info');
    }
  };
  document.getElementById('liab_calc_emi_btn').onclick = autoCalc;

  document.getElementById('addLiabForm').onsubmit = async (e) => {
    e.preventDefault();
    const outstandingVal = parseFloat(document.getElementById('liab_outstanding').value) || 0;
    const principalVal = parseFloat(document.getElementById('liab_principal').value) || outstandingVal;
    const rateVal = parseFloat(document.getElementById('liab_rate').value) || 0;
    const tenureVal = parseInt(document.getElementById('liab_tenure').value, 10) || 0;
    let emiVal = parseFloat(document.getElementById('liab_emi').value) || 0;
    if (emiVal <= 0 && outstandingVal > 0 && tenureVal > 0 && window.LM_Amortization) {
      emiVal = window.LM_Amortization.calculateEMI(outstandingVal, rateVal, tenureVal);
    }
    const dueStr = document.getElementById('liab_dueDate').value || '';

    const liab = Object.assign({}, prefill, {
      name:           document.getElementById('liab_name').value.trim(),
      type:           document.getElementById('liab_type').value,
      outstanding:    outstandingVal,
      remainingAmount: outstandingVal,
      interestRate:   rateVal,
      tenureMonths:   tenureVal || prefill.tenureMonths || 60,
      monthlyEmi:     emiVal,
      emiAmount:      emiVal,
      startDate:      document.getElementById('liab_startDate').value || prefill.startDate || todayStr,
      dueDate:        dueStr,
      nextDueDate:    dueStr,
      principal:      principalVal,
      lender:         document.getElementById('liab_lender').value.trim(),
      accountNo:      document.getElementById('liab_accountNo').value.trim(),
      paymentAccount: document.getElementById('liab_account')?.value || prefill.paymentAccount || 'Bank Account',
      collateral:     document.getElementById('liab_collateral').value.trim(),
      notes:          document.getElementById('liab_notes').value.trim(),
      createdAt:      prefill.createdAt || new Date().toISOString(),
      updatedAt:      new Date().toISOString()
    });

    if (prefill.id) {
      liab.id = prefill.id;
      await put('emi_loans', liab);
      state.emi_loans = (state.emi_loans || []).map(l => String(l.id) === String(liab.id) ? liab : l);
      showToast('✅ Bank EMI loan updated!', 'success');
    } else {
      const id = await put('emi_loans', liab);
      liab.id = id;
      state.emi_loans = [...(state.emi_loans || []), liab];
      showToast('✅ Bank EMI loan added!', 'success');
    }
    closeWealthModal('addLiabOverlay');
    if (document.getElementById('wealth-tab-content')) switchWealthTab('liabilities');
    const loEl = document.getElementById('loansOverview');
    if (loEl && typeof renderWealthLoans === 'function') renderWealthLoans(loEl);
    if (typeof renderAll === 'function') renderAll();
  };
}

// 1-Click Bank EMI Payment Modal with Principal / Interest Split & Ledger Sync
window.openPayEmiModal = function (loanId) {
  const loan = (state.emi_loans || []).find(l => String(l.id) === String(loanId));
  if (!loan) {
    if (typeof showToast === 'function') showToast('EMI Loan not found', 'error');
    return;
  }
  const out = toNum(loan.outstanding ?? loan.remainingAmount ?? 0);
  const rate = toNum(loan.interestRate ?? loan.rate ?? 0);
  const emi = toNum(loan.monthlyEmi ?? loan.emiAmount ?? loan.emi ?? 0) || Math.min(out, Math.round(out * 0.03));
  const split = window.LM_Amortization?.getPaymentSplit
    ? window.LM_Amortization.getPaymentSplit(out, rate, emi)
    : { interestComponent: 0, principalComponent: Math.min(out, emi), closingBalance: Math.max(0, out - emi) };

  const accounts = (state.dropdowns?.accounts || ['Bank Account', 'Cash']);
  const todayStr = new Date().toISOString().slice(0, 10);
  const defAcct = loan.paymentAccount || accounts[0] || 'Bank Account';

  const modalHtml = `
    <div class="modal-overlay show" id="payEmiOverlay">
      <div class="modal loan-modal-box" style="max-width:480px;">
        <div class="loan-modal-header">
          <div class="loan-modal-header-icon">💳</div>
          <div class="loan-modal-header-text">
            <h3 class="loan-modal-title">Pay Monthly EMI</h3>
            <p class="loan-modal-subtitle">${escapeHtml(loan.name || 'EMI Loan')}</p>
          </div>
          <button type="button" class="loan-modal-close-btn" onclick="closeWealthModal('payEmiOverlay')">×</button>
        </div>
        <div class="modal-body loan-modal-body">
          <div style="background:var(--bg3);border:1px solid var(--border);border-radius:12px;padding:12px 14px;margin-bottom:14px;">
            <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;text-align:center;">
              <div><div style="font-size:10px;color:var(--text-3);">BALANCE LEFT</div><div style="font-family:var(--font-m);font-weight:700;color:var(--rose);">${fmtINR(out)}</div></div>
              <div><div style="font-size:10px;color:var(--text-3);">GOES TO INTEREST</div><div id="emiPayIntPreview" style="font-family:var(--font-m);font-weight:700;color:var(--gold);">${fmtINR(split.interestComponent)}</div></div>
              <div><div style="font-size:10px;color:var(--text-3);">REDUCES LOAN BY</div><div id="emiPayPrinPreview" style="font-family:var(--font-m);font-weight:700;color:var(--emerald);">${fmtINR(split.principalComponent)}</div></div>
            </div>
          </div>
          <form id="payEmiForm" class="space-y-4">
            <div class="grid-2">
              <div><label class="form-label">EMI Amount (₹) *</label>
                <input id="payEmiAmt" type="number" step="0.01" min="1" class="form-input" value="${emi}" required /></div>
              <div><label class="form-label">Payment Date *</label>
                <input id="payEmiDate" type="date" class="form-input" value="${todayStr}" required /></div>
            </div>
            <div><label class="form-label">Paid From Account</label>
              <select id="payEmiAccount" class="form-input">
                ${accounts.map(a => `<option value="${escapeHtml(a)}" ${defAcct === a ? 'selected' : ''}>🏦 ${escapeHtml(a)}</option>`).join('')}
              </select></div>
            <label class="loan-toggle-label">
              <input type="checkbox" id="payEmiLogTx" class="loan-toggle-input" checked />
              <span class="loan-toggle-switch"></span>
              <span class="loan-toggle-text">
                <strong>💰 Also save as expense in Transactions</strong>
                <small style="color:var(--text-3);display:block;">Keeps your account balance &amp; spending log in sync</small>
              </span>
            </label>
            <div class="loan-modal-footer">
              <button type="button" class="loan-btn-cancel" onclick="closeWealthModal('payEmiOverlay')">Cancel</button>
              <button type="submit" class="loan-btn-submit">✅ Confirm Payment</button>
            </div>
          </form>
        </div>
      </div>
    </div>`;
  document.getElementById('wealthModals').innerHTML = modalHtml;

  const amtEl = document.getElementById('payEmiAmt');
  amtEl.oninput = () => {
    const val = parseFloat(amtEl.value) || 0;
    const sp = window.LM_Amortization?.getPaymentSplit
      ? window.LM_Amortization.getPaymentSplit(out, rate, val)
      : { interestComponent: 0, principalComponent: Math.min(out, val) };
    document.getElementById('emiPayIntPreview').textContent = fmtINR(sp.interestComponent);
    document.getElementById('emiPayPrinPreview').textContent = fmtINR(sp.principalComponent);
  };

  document.getElementById('payEmiForm').onsubmit = async (e) => {
    e.preventDefault();
    const val = parseFloat(amtEl.value) || 0;
    const payDate = document.getElementById('payEmiDate').value || todayStr;
    const acct = document.getElementById('payEmiAccount').value || 'Bank Account';
    const logTx = document.getElementById('payEmiLogTx').checked;
    if (val <= 0) return;

    const sp = window.LM_Amortization?.getPaymentSplit
      ? window.LM_Amortization.getPaymentSplit(out, rate, val)
      : { interestComponent: 0, principalComponent: Math.min(out, val), closingBalance: Math.max(0, out - val) };

    loan.outstanding = sp.closingBalance;
    loan.remainingAmount = sp.closingBalance;
    if (parseInt(loan.tenureMonths || 0, 10) > 0) {
      loan.tenureMonths = Math.max(0, parseInt(loan.tenureMonths, 10) - 1);
    }
    const baseDue = loan.nextDueDate || loan.dueDate || payDate;
    const nextDue = sp.closingBalance > 0 ? _addMonthsSafeYMD(baseDue, 1) : '';
    loan.nextDueDate = nextDue;
    loan.dueDate = nextDue;
    loan.updatedAt = new Date().toISOString();

    let linkedTxId = null;
    if (logTx && typeof put === 'function') {
      const tx = {
        id: typeof uid === 'function' ? uid('tx') : 'tx_' + Date.now(),
        date: payDate,
        type: 'out',
        amount: val,
        account: acct,
        category: 'EMI',
        recurrence: 'none',
        note: `EMI Payment: ${loan.name || 'Loan'} (Prin ${fmtINR(sp.principalComponent)}, Int ${fmtINR(sp.interestComponent)})`,
        interlink: {
          sourceModule: 'loans',
          sourceId: loan.id,
          refType: window.LM_InterlinkEngine?.REF_TYPES?.LOAN_EMI || 'loan_emi_payment',
          entityName: loan.name || 'EMI Loan'
        },
        createdAt: new Date().toISOString()
      };
      await put('transactions', tx);
      if (Array.isArray(state.transactions)) state.transactions.push(tx);
      linkedTxId = tx.id;
    }

    if (!Array.isArray(loan.emiHistory)) loan.emiHistory = [];
    loan.emiHistory.push({
      id: 'emi_' + Date.now(),
      date: payDate,
      amount: val,
      principalPaid: sp.principalComponent,
      interestPaid: sp.interestComponent,
      account: acct,
      linkedTxId
    });

    await put('emi_loans', loan);
    closeWealthModal('payEmiOverlay');
    if (typeof autoBackup === 'function') autoBackup();
    if (document.getElementById('wealth-tab-content')) switchWealthTab('liabilities');
    const loEl = document.getElementById('loansOverview');
    if (loEl && typeof renderWealthLoans === 'function') renderWealthLoans(loEl);
    if (typeof renderAll === 'function') renderAll();
    if (typeof showToast === 'function') {
      showToast(`✅ EMI Paid (${fmtINR(sp.principalComponent)} principal, ${fmtINR(sp.interestComponent)} interest)`, 'success');
    }
  };
};

// Friendly WhatsApp message for personal loans (reminder for lent, update for borrowed)
window.sendLoanWhatsAppReminder = function (loanId) {
  const loan = (state.loans || []).find(l => String(l.id) === String(loanId));
  if (!loan) return;
  const fin = getLoanFinancialDetails(loan);
  const dueStr = loan.dueDate ? ` (Due: ${loan.dueDate})` : '';
  const upiStr = loan.upiId ? ` · UPI: ${loan.upiId}` : '';
  const msg = loan.type === 'taken'
    ? `Hi ${loan.person || ''}, checking in on the ${fmtINR(fin.totalBalance)} I owe${dueStr}${loan.note ? ' — ' + loan.note : ''}${upiStr}. Will share shortly!`
    : `Hi ${loan.person || ''}, gentle reminder regarding ${fmtINR(fin.totalBalance)} balance${dueStr}${loan.note ? ' — ' + loan.note : ''}${upiStr}. Please share whenever convenient. Thanks!`;
  window.open(_buildLoanWhatsAppHref(loan.phone || '', msg), '_blank', 'noopener');
};

window.openLoanUpiPayModal = function (loanId) {
  const loan = (state.loans || []).find(l => String(l.id) === String(loanId));
  if (!loan) return;
  const fin = getLoanFinancialDetails(loan);
  const bal = Number((fin.totalBalance || 0).toFixed(2));
  const upi = (loan.upiId || '').trim();
  if (!upi || !upi.includes('@')) {
    if (typeof showToast === 'function') showToast('Add a valid UPI ID in Edit Loan to pay via UPI', 'info');
    if (typeof openEditLoanModalById === 'function') openEditLoanModalById(loanId);
    return;
  }
  const upiUri = `upi://pay?pa=${encodeURIComponent(upi)}&pn=${encodeURIComponent(loan.person || 'Contact')}&am=${encodeURIComponent(String(bal))}&cu=INR&tn=${encodeURIComponent(loan.note || 'Loan Repayment')}`;
  const qrSvg = window.LM_QRCode?.generateSVG ? window.LM_QRCode.generateSVG(upiUri, { size: 196 }) : '';
  const existing = document.getElementById('lm-loan-upi-modal');
  if (existing) existing.remove();
  const modal = document.createElement('div');
  modal.id = 'lm-loan-upi-modal';
  modal.className = 'modal-overlay show';
  modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.72);backdrop-filter:blur(6px);z-index:99999;display:flex;align-items:center;justify-content:center;padding:12px;';
  modal.innerHTML = `
    <div class="modal loan-modal-box" style="max-width:400px;">
      <div class="loan-modal-header">
        <div class="loan-modal-header-icon">⚡</div>
        <div class="loan-modal-header-text">
          <h3 class="loan-modal-title">Pay ${escapeHtml(loan.person || 'Lender')} via UPI</h3>
          <p class="loan-modal-subtitle">${escapeHtml(upi)}</p>
        </div>
        <button type="button" id="lmLoanUpiClose" class="loan-modal-close-btn">×</button>
      </div>
      <div class="modal-body loan-modal-body" style="text-align:center;">
        <div style="font-size:22px;font-weight:800;font-family:var(--font-m);color:var(--teal);margin-bottom:10px;">${fmtINR(bal)}</div>
        ${qrSvg ? `<div style="display:inline-block;background:#fff;padding:10px;border-radius:12px;margin-bottom:12px;">${qrSvg}</div>` : ''}
        <div class="loan-modal-footer" style="justify-content:center;">
          <a href="${escapeHtml(upiUri)}" class="loan-btn-submit" style="text-decoration:none;display:inline-flex;align-items:center;justify-content:center;">⚡ Open UPI App</a>
          <button type="button" id="lmLoanUpiDone" class="loan-btn-cancel">Close</button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  const closeUpi = () => modal.remove();
  const cBtn = document.getElementById('lmLoanUpiClose');
  const dBtn = document.getElementById('lmLoanUpiDone');
  if (cBtn) cBtn.onclick = closeUpi;
  if (dBtn) dBtn.onclick = closeUpi;
  modal.onclick = (e) => { if (e.target === modal) closeUpi(); };
};

// Undo / Delete a logged EMI Payment from emiHistory
window.deleteEmiPayment = async function (loanId, emiId) {
  const loan = (state.emi_loans || []).find(l => String(l.id) === String(loanId));
  if (!loan || !Array.isArray(loan.emiHistory)) return;
  const entry = loan.emiHistory.find(e => String(e.id) === String(emiId));
  if (!entry) return;

  const prinRevert = toNum(entry.principalPaid ?? entry.amount ?? 0);
  const curOut = toNum(loan.outstanding ?? loan.remainingAmount ?? 0);
  const restoredOut = Number((curOut + prinRevert).toFixed(2));
  loan.outstanding = restoredOut;
  loan.remainingAmount = restoredOut;
  loan.tenureMonths = Math.max(1, parseInt(loan.tenureMonths || 0, 10) + 1);
  loan.emiHistory = loan.emiHistory.filter(e => String(e.id) !== String(emiId));
  loan.updatedAt = new Date().toISOString();

  if (entry.linkedTxId) {
    try {
      if (typeof del === 'function') await del('transactions', entry.linkedTxId);
    } catch (_) {}
    if (Array.isArray(state.transactions)) {
      state.transactions = state.transactions.filter(t => String(t.id) !== String(entry.linkedTxId));
    }
  }
  await put('emi_loans', loan);
  if (typeof autoBackup === 'function') autoBackup();
  if (typeof showToast === 'function') showToast(`EMI entry removed & ${fmtINR(prinRevert)} restored to balance`, 'info');
  if (document.getElementById('lm-loan-sched-modal')) {
    window.openLoanScheduleModal(loanId, 'history');
  }
  if (document.getElementById('wealth-tab-content') && typeof switchWealthTab === 'function') switchWealthTab('liabilities');
  const loEl = document.getElementById('loansOverview');
  if (loEl && typeof renderWealthLoans === 'function') renderWealthLoans(loEl);
  if (typeof renderAll === 'function') renderAll();
};

// Month-by-month Amortization Schedule & Paid History Viewer Modal for EMI Loans
window.openLoanScheduleModal = function (loanId, initialTab = 'schedule') {
  const loan = (state.emi_loans || []).find(l => String(l.id) === String(loanId));
  if (!loan || !window.LM_Amortization) {
    if (typeof showToast === 'function') showToast('Loan schedule unavailable', 'error');
    return;
  }
  const p = parseFloat(loan.outstanding ?? loan.principal ?? 0);
  const r = parseFloat(loan.interestRate || loan.rate || 0);
  const tenure = parseInt(loan.tenureMonths || 60, 10);
  const sched = window.LM_Amortization.generateSchedule(p, r, tenure, loan.startDate);
  const historyList = Array.isArray(loan.emiHistory) ? [...loan.emiHistory].reverse() : [];
  const activeView = initialTab === 'history' ? 'history' : 'schedule';

  const existing = document.getElementById('lm-loan-sched-modal');
  if (existing) existing.remove();

  const modal = document.createElement('div');
  modal.id = 'lm-loan-sched-modal';
  modal.className = 'modal-overlay show';
  modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.72);backdrop-filter:blur(6px);z-index:99999;display:flex;align-items:center;justify-content:center;padding:12px;';

  const maxRows = 360;
  const shownRows = sched.schedule.slice(0, maxRows);
  const truncatedCount = Math.max(0, sched.schedule.length - shownRows.length);

  const historyHtml = historyList.length > 0
    ? historyList.map(h => `
      <div class="loan-emi-hist-row">
        <div>
          <div style="font-weight:700;color:var(--text);font-size:13px;">${escapeHtml(h.date || 'N/A')} · ${fmtINR(h.amount)}</div>
          <div style="font-size:11px;color:var(--text-3);margin-top:2px;">
            Principal: <b style="color:var(--emerald);">${fmtINR(h.principalPaid || 0)}</b> · Interest: <b style="color:var(--gold);">${fmtINR(h.interestPaid || 0)}</b> · ${escapeHtml(h.account || 'Bank')}
          </div>
        </div>
        <button type="button" class="emi-act-btn emi-act-del" onclick="deleteEmiPayment('${escapeHtml(String(loan.id))}', '${escapeHtml(String(h.id))}')" title="Undo this EMI payment">↩️ Undo</button>
      </div>
    `).join('')
    : '<div style="text-align:center;padding:28px 14px;color:var(--text-3);font-size:13px;">No EMI payments logged yet. Tap <strong>💳 Pay EMI</strong> on the loan card to record one.</div>';

  modal.innerHTML = `
    <div class="loan-schedule-modal">
      <div class="loan-schedule-header">
        <div>
          <h3 style="margin:0;font-size:16px;font-weight:700;color:var(--text);">📅 EMI Schedule &amp; History — ${escapeHtml(loan.name || 'EMI Loan')}</h3>
          <div style="font-size:11.5px;color:var(--text-3);margin-top:3px;">Monthly EMI: ${fmtINR(sched.emi)} · Total Future Interest: ${fmtINR(sched.totalInterest)} · ${sched.schedule.length} months left</div>
        </div>
        <button id="lm-sched-close" class="loan-modal-close-btn">×</button>
      </div>
      <div class="loan-schedule-tabs">
        <button type="button" id="lmSchedTabSchedule" class="loan-tab-btn ${activeView === 'schedule' ? 'active' : ''}">📊 Month-by-Month (${sched.schedule.length})</button>
        <button type="button" id="lmSchedTabHistory" class="loan-tab-btn ${activeView === 'history' ? 'active' : ''}">📜 Paid EMIs (${historyList.length})</button>
      </div>
      <div id="lmSchedBodySchedule" class="loan-schedule-body" style="display:${activeView === 'schedule' ? 'block' : 'none'};">
        <table class="loan-schedule-table">
          <thead>
            <tr>
              <th style="text-align:left;">Mo</th>
              <th style="text-align:left;">Month</th>
              <th>Principal</th>
              <th>Interest</th>
              <th>Balance</th>
            </tr>
          </thead>
          <tbody>
            ${shownRows.map(row => `
              <tr>
                <td style="text-align:left;color:var(--text-3);">#${row.month}</td>
                <td style="text-align:left;">${escapeHtml(row.date || '')}</td>
                <td style="color:var(--emerald);">${fmtINR(row.principal)}</td>
                <td style="color:var(--gold);">${fmtINR(row.interest)}</td>
                <td style="color:var(--text);font-weight:600;">${fmtINR(row.balance)}</td>
              </tr>
            `).join('') || '<tr><td colspan="5" style="text-align:center;padding:24px;color:var(--text-3);">Loan balance is zero — fully paid off!</td></tr>'}
          </tbody>
        </table>
        ${truncatedCount > 0 ? `<div style="text-align:center;padding:10px;font-size:11px;color:var(--text-3);">Showing first ${maxRows} months (${truncatedCount} more remaining).</div>` : ''}
      </div>
      <div id="lmSchedBodyHistory" class="loan-schedule-body" style="display:${activeView === 'history' ? 'block' : 'none'};">
        ${historyHtml}
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  const closeSched = () => modal.remove();
  const schedCloseBtn = document.getElementById('lm-sched-close');
  if (schedCloseBtn) schedCloseBtn.onclick = closeSched;
  modal.onclick = (e) => { if (e.target === modal) closeSched(); };
  const tabSchedBtn = document.getElementById('lmSchedTabSchedule');
  const tabHistBtn = document.getElementById('lmSchedTabHistory');
  const bodySchedEl = document.getElementById('lmSchedBodySchedule');
  const bodyHistEl = document.getElementById('lmSchedBodyHistory');
  if (tabSchedBtn && tabHistBtn && bodySchedEl && bodyHistEl) {
    tabSchedBtn.onclick = () => {
      tabSchedBtn.classList.add('active');
      tabHistBtn.classList.remove('active');
      bodySchedEl.style.display = 'block';
      bodyHistEl.style.display = 'none';
    };
    tabHistBtn.onclick = () => {
      tabHistBtn.classList.add('active');
      tabSchedBtn.classList.remove('active');
      bodyHistEl.style.display = 'block';
      bodySchedEl.style.display = 'none';
    };
  }
};

function openEditLiabilityModal(id) {
  const l = (state.emi_loans||[]).find(l=>String(l.id)===String(id));
  if (l) openAddLiabilityModal(l);
}

async function deleteLiability(id) {
  if (!(await _wealthConfirm('Delete this Bank / EMI loan and its linked EMI entries?', 'Delete EMI Loan'))) return;
  try {
    const existing = (state.emi_loans || []).find(l => String(l.id) === String(id));
    if (existing && Array.isArray(existing.emiHistory)) {
      const txIds = existing.emiHistory.map(e => e.linkedTxId).filter(Boolean);
      for (const txId of txIds) {
        try {
          if (typeof del === 'function') await del('transactions', txId);
        } catch (_) {}
      }
      if (txIds.length && Array.isArray(state.transactions)) {
        const txSet = new Set(txIds.map(String));
        state.transactions = state.transactions.filter(t => !txSet.has(String(t.id)));
      }
    }
    const rawKey = existing ? existing.id : (Number.isFinite(Number(id)) && String(Number(id)) === String(id) ? Number(id) : id);
    await del('emi_loans', rawKey);
    state.emi_loans = (state.emi_loans || []).filter(l => String(l.id) !== String(id));
    showToast('EMI Loan deleted', 'info');
    if (document.getElementById('wealth-tab-content')) switchWealthTab('liabilities');
    const loEl = document.getElementById('loansOverview');
    if (loEl && typeof renderWealthLoans === 'function') renderWealthLoans(loEl);
    if (typeof renderAll === 'function') renderAll();
  } catch (e) { showToast('Failed to delete EMI loan', 'error'); }
}

/* ─────────────────────────────────────────────────────────────
   MODAL — Loan Prepayment & Payoff Optimizer Simulator
───────────────────────────────────────────────────────────── */
window.openLoanPrepaymentModal = function (loanId) {
  const loan = (state.emi_loans || []).find(l => String(l.id) === String(loanId));
  if (!loan) {
    if (typeof showToast === 'function') showToast('Loan not found', 'error');
    return;
  }

  const p = parseFloat(loan.outstanding || loan.principal || 0);
  const r = parseFloat(loan.interestRate || loan.rate || 0);
  const tenure = parseInt(loan.tenureMonths || 60);
  const emi = parseFloat(loan.monthlyEmi || 0) || (window.LM_Amortization ? window.LM_Amortization.calculateEMI(p, r, tenure) : 0);

  const existing = document.getElementById('lm-prepay-modal');
  if (existing) existing.remove();

  const modal = document.createElement('div');
  modal.id = 'lm-prepay-modal';
  modal.className = 'modal-overlay show';
  modal.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,.82);z-index:99999;display:flex;align-items:center;justify-content:center;padding:12px;backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);';

  const preset10 = Math.max(1000, Math.round(p * 0.1));
  const preset25 = Math.max(1000, Math.round(p * 0.25));
  const preset50 = Math.max(1000, Math.round(p * 0.5));
  const presetFull = Math.round(p);

  modal.innerHTML = `
    <div class="modal-box lm-prepay-card loan-modal-box">
      <div class="loan-modal-header">
        <div class="loan-modal-header-icon">🧮</div>
        <div class="loan-modal-header-text">
          <h3 class="loan-modal-title">Extra Payment / Save Interest</h3>
          <p class="loan-modal-subtitle">See how an extra payment cuts interest &amp; finishes this loan faster</p>
        </div>
        <button id="lm-prepay-close" class="loan-modal-close-btn" title="Close">&times;</button>
      </div>
      <div class="modal-body loan-modal-body">
        <div style="background:var(--bg3);border:1px solid var(--border);border-radius:10px;padding:12px;margin-bottom:14px;">
          <div style="font-weight:700;font-size:14px;color:var(--text);">${escapeHtml(loan.name || 'Loan')}</div>
          <div class="lm-grid-3" style="gap:8px;margin-top:8px;font-size:12px;">
            <div><span style="color:var(--text-3);">Left to Pay:</span> <b style="color:var(--rose);">${fmtINR(p)}</b></div>
            <div><span style="color:var(--text-3);">Rate:</span> <b>${r}% p.a.</b></div>
            <div><span style="color:var(--text-3);">EMI:</span> <b>${fmtINR(emi)}</b></div>
          </div>
        </div>

        <div style="display:flex;flex-direction:column;gap:12px;">
          <div>
            <label class="form-label" style="font-size:11px;font-weight:700;letter-spacing:0.5px;color:var(--text-2);margin-bottom:4px;display:block;">EXTRA AMOUNT TO PAY NOW (₹)</label>
            <input id="sim_lumpSum" type="number" step="1000" min="1" max="${Math.ceil(p)}" class="form-input" placeholder="e.g. 50000" value="${Math.min(50000, Math.round(p * 0.2))}" style="width:100%;box-sizing:border-box;" />
            <div class="loan-amount-presets" style="margin-top:8px;">
              <button type="button" class="loan-chip-btn" data-prepay-amt="${Math.min(p, preset10)}">10% (${fmtINR(Math.min(p, preset10))})</button>
              <button type="button" class="loan-chip-btn" data-prepay-amt="${Math.min(p, preset25)}">25%</button>
              <button type="button" class="loan-chip-btn" data-prepay-amt="${Math.min(p, preset50)}">50%</button>
              <button type="button" class="loan-chip-btn" data-prepay-amt="${presetFull}">Pay in Full</button>
            </div>
          </div>

          <div>
            <label class="form-label" style="font-size:11px;font-weight:700;letter-spacing:0.5px;color:var(--text-2);margin-bottom:4px;display:block;">WHAT WOULD YOU LIKE TO REDUCE?</label>
            <select id="sim_strategy" class="form-input" style="width:100%;box-sizing:border-box;">
              <option value="reduce_tenure" selected>⚡ Finish Loan Faster (Keep same EMI, save maximum interest)</option>
              <option value="reduce_emi">📉 Lower Monthly EMI (Keep same end date, easier monthly budget)</option>
            </select>
          </div>

          <!-- Live Result Box -->
          <div id="sim_result_box" style="background:linear-gradient(135deg, rgba(0,212,180,0.08), rgba(79,142,247,0.06));border:1px solid rgba(0,212,180,0.25);border-radius:12px;padding:14px;margin-top:4px;">
            <!-- Rendered by updateSimResult() -->
          </div>

          <div class="loan-modal-footer">
            <button id="sim_cancel_btn" type="button" class="loan-btn-cancel">Close</button>
            <button id="sim_apply_btn" type="button" class="loan-btn-submit">✅ Apply Prepayment</button>
          </div>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(modal);
  if (window.LM_hideBottomNav) window.LM_hideBottomNav();

  function closeModal() {
    modal.remove();
    if (window.LM_syncModalState) window.LM_syncModalState();
  }

  const prepayCloseBtn = modal.querySelector('#lm-prepay-close');
  const prepayCancelBtn = modal.querySelector('#sim_cancel_btn');
  if (prepayCloseBtn) prepayCloseBtn.onclick = closeModal;
  if (prepayCancelBtn) prepayCancelBtn.onclick = closeModal;
  modal.onclick = function(e) { if (e.target === modal) closeModal(); };
  const presetBtns = modal.querySelectorAll('[data-prepay-amt]');
  if (presetBtns && typeof presetBtns.forEach === 'function') {
    presetBtns.forEach(btn => {
      btn.onclick = () => {
        const lumpEl = modal.querySelector('#sim_lumpSum');
        if (lumpEl) lumpEl.value = btn.getAttribute('data-prepay-amt');
        updateSimResult();
      };
    });
  }

  function updateSimResult() {
    const lumpEl = modal.querySelector('#sim_lumpSum');
    const stratEl = modal.querySelector('#sim_strategy');
    const resBox = modal.querySelector('#sim_result_box');
    if (!resBox) return;
    const rawLump = parseFloat(lumpEl?.value) || 0;
    const lump = Math.min(p, Math.max(0, rawLump));
    const strat = stratEl?.value || 'reduce_tenure';

    if (!window.LM_Amortization) {
      resBox.innerHTML = '<div style="color:var(--rose);">Amortization engine not loaded</div>';
      return;
    }

    const sim = window.LM_Amortization.calculatePrepaymentSavings({
      principal: p,
      annualRate: r,
      tenureMonths: tenure,
      lumpSum: lump,
      strategy: strat
    });

    if (strat === 'reduce_tenure') {
      resBox.innerHTML = `
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;text-align:center;">
          <div>
            <div style="font-size:11px;color:var(--text-3);">INTEREST YOU SAVE</div>
            <div style="font-size:18px;font-weight:700;color:var(--emerald);margin-top:2px;">${fmtINR(sim.interestSaved)}</div>
          </div>
          <div>
            <div style="font-size:11px;color:var(--text-3);">FINISH FASTER BY</div>
            <div style="font-size:18px;font-weight:700;color:var(--teal);margin-top:2px;">−${sim.monthsSaved} Months</div>
          </div>
        </div>
        <div style="margin-top:10px;font-size:12px;color:var(--text-2);text-align:center;line-height:1.4;">
          Paying <b>${fmtINR(lump)}</b> extra finishes your loan in <b>${sim.newTenure} months</b> instead of ${sim.originalTenure} months!
        </div>
      `;
    } else {
      resBox.innerHTML = `
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;text-align:center;">
          <div>
            <div style="font-size:11px;color:var(--text-3);">INTEREST YOU SAVE</div>
            <div style="font-size:18px;font-weight:700;color:var(--emerald);margin-top:2px;">${fmtINR(sim.interestSaved)}</div>
          </div>
          <div>
            <div style="font-size:11px;color:var(--text-3);">NEW MONTHLY EMI</div>
            <div style="font-size:18px;font-weight:700;color:var(--teal);margin-top:2px;">${fmtINR(sim.newEmi)}</div>
          </div>
        </div>
        <div style="margin-top:10px;font-size:12px;color:var(--text-2);text-align:center;line-height:1.4;">
          Frees up <b>${fmtINR(sim.monthlySavings)}</b> every month for the rest of your loan.
        </div>
      `;
    }
  }

  const simLumpEl = modal.querySelector('#sim_lumpSum');
  const simStratEl = modal.querySelector('#sim_strategy');
  const simApplyBtn = modal.querySelector('#sim_apply_btn');
  if (simLumpEl) simLumpEl.oninput = updateSimResult;
  if (simStratEl) simStratEl.onchange = updateSimResult;
  updateSimResult();

  if (simApplyBtn) simApplyBtn.onclick = async function() {
    const rawLump = parseFloat(modal.querySelector('#sim_lumpSum').value) || 0;
    const lump = Math.min(p, Math.max(0, rawLump));
    if (lump <= 0) {
      if (typeof showToast === 'function') showToast('Please enter a valid prepayment amount', 'error');
      return;
    }
    const strat = modal.querySelector('#sim_strategy').value;
    const sim = window.LM_Amortization.calculatePrepaymentSavings({
      principal: p,
      annualRate: r,
      tenureMonths: tenure,
      lumpSum: lump,
      strategy: strat
    });

    loan.outstanding = Math.max(0, Number((p - lump).toFixed(2)));
    loan.remainingAmount = loan.outstanding;
    if (strat === 'reduce_tenure') {
      loan.tenureMonths = sim.newTenure;
    } else {
      loan.monthlyEmi = sim.newEmi;
      loan.emiAmount = sim.newEmi;
    }
    if (!Array.isArray(loan.prepayments)) loan.prepayments = [];
    loan.prepayments.push({ date: new Date().toISOString().slice(0, 10), amount: lump, strategy: strat, interestSaved: sim.interestSaved });
    loan.updatedAt = new Date().toISOString();

    if (typeof put === 'function') {
      try { await put('emi_loans', loan); } catch(e) {}
    }
    if (typeof showToast === 'function') {
      showToast(`✅ Prepayment of ${fmtINR(lump)} applied! Saved ${fmtINR(sim.interestSaved)} in interest.`, 'success');
    }
    closeModal();
    if (document.getElementById('wealth-tab-content') && typeof switchWealthTab === 'function') switchWealthTab('liabilities');
    const loEl = document.getElementById('loansOverview');
    if (loEl && typeof renderWealthLoans === 'function') renderWealthLoans(loEl);
    if (typeof renderAll === 'function') renderAll();
  };
};

/* ─────────────────────────────────────────────────────────────
   MODAL — Edit Allocation Targets
───────────────────────────────────────────────────────────── */
function openEditAllocationModal() {
  const targets = state.allocation_targets.length ? state.allocation_targets : DEFAULT_ALLOCATION;
  const fields  = targets.map(t => `
    <div style="display:flex;align-items:center;gap:12px;margin-bottom:8px;">
      <div style="width:8px;height:8px;border-radius:50%;background:${(ASSET_CATEGORIES[t.category]||{color:'#888'}).color};flex-shrink:0;"></div>
      <label style="flex:1;font-size:13px;">${t.category}</label>
      <input type="number" min="0" max="100" class="form-input" style="width:80px;"
             value="${t.target}" data-cat="${t.category}" oninput="updateAllocTotal()" />
      <span style="font-size:12px;color:var(--text-3);">%</span>
    </div>`).join('');

  const html = `
    <div class="modal-overlay show" id="editAllocOverlay">
      <div class="modal" style="max-width:420px;">
        <div class="modal-header">
          <h3 class="modal-title">🎯 Edit Target Allocation</h3>
          <button class="modal-close" onclick="closeWealthModal('editAllocOverlay')">×</button>
        </div>
        <div class="modal-body">
          <div class="text-muted" style="font-size:12px;margin-bottom:16px;">Total must equal 100%</div>
          <div id="allocFields">${fields}</div>
          <div id="allocTotal" style="font-size:13px;margin:8px 0;font-weight:600;"></div>
          <div class="grid-2" style="margin-top:16px;">
            <button class="btn-submit" onclick="saveAllocationTargets()">💾 Save</button>
            <button class="btn-secondary" onclick="closeWealthModal('editAllocOverlay')">Cancel</button>
          </div>
        </div>
      </div>
    </div>`;
  document.getElementById('wealthModals').innerHTML = html;
  updateAllocTotal();
}

function updateAllocTotal() {
  const total = [...document.querySelectorAll('#allocFields input')].reduce((s,i)=>s+(parseFloat(i.value)||0),0);
  const el    = document.getElementById('allocTotal');
  if (!el) return;
  el.textContent = `Total: ${total}%`;
  el.style.color = Math.abs(total-100) < 0.1 ? 'var(--emerald)' : 'var(--rose)';
}

async function saveAllocationTargets() {
  const inputs = document.querySelectorAll('#allocFields input');
  const total  = [...inputs].reduce((s,i)=>s+(parseFloat(i.value)||0),0);
  if (Math.abs(total-100) > 0.1) { showToast('Total must be 100%','error'); return; }
  const newTargets = [...inputs].map(inp => ({
    id: 'alloc_' + inp.dataset.cat.replace(/\s/g,'').toLowerCase(),
    category: inp.dataset.cat,
    target: parseFloat(inp.value)||0
  }));
  for (const t of newTargets) await put('allocation_targets', t);
  state.allocation_targets = newTargets;
  closeWealthModal('editAllocOverlay');
  showToast('✅ Allocation targets saved!','success');
  switchWealthTab('allocation');
}

/* ─────────────────────────────────────────────────────────────
   MODAL — Add SIP Plan Instrument
───────────────────────────────────────────────────────────── */
function openAddSIPModal() {
  const html = `
    <div class="modal-overlay show" id="addSIPOverlay">
      <div class="modal" style="max-width:420px;">
        <div class="modal-header">
          <h3 class="modal-title">📅 Add SIP Instrument</h3>
          <button class="modal-close" onclick="closeWealthModal('addSIPOverlay')">×</button>
        </div>
        <div class="modal-body">
          <form id="sipForm" class="space-y-4">
            <div><label class="form-label">Instrument Name*</label>
              <input id="sip_name" class="form-input" required /></div>
            <div class="grid-2">
              <div><label class="form-label">Category*</label>
                <select id="sip_category" class="form-input">
                  ${Object.keys(ASSET_CATEGORIES).map(c=>`<option>${c}</option>`).join('')}
                </select></div>
              <div><label class="form-label">Monthly Amount (₹)*</label>
                <input id="sip_amount" type="number" step="0.01" class="form-input" required /></div>
            </div>
            <div><label class="form-label">% of Monthly Budget</label>
              <input id="sip_pct" type="number" step="0.1" class="form-input" placeholder="e.g. 30" /></div>
            <div class="grid-2">
              <button type="submit" class="btn-submit">➕ Add</button>
              <button type="button" class="btn-secondary" onclick="closeWealthModal('addSIPOverlay')">Cancel</button>
            </div>
          </form>
        </div>
      </div>
    </div>`;
  document.getElementById('wealthModals').innerHTML = html;
  document.getElementById('sipForm').onsubmit = async (e) => {
    e.preventDefault();
    const item = {
      name:         document.getElementById('sip_name').value.trim(),
      category:     document.getElementById('sip_category').value,
      monthlyAmount:parseFloat(document.getElementById('sip_amount').value)||0,
      percentage:   parseFloat(document.getElementById('sip_pct').value)||0
    };
    const id = await put('sip_plan', item);
    item.id = id;
    state.sip_plan = [...(state.sip_plan||[]), item];
    closeWealthModal('addSIPOverlay');
    showToast('✅ SIP instrument added!','success');
    switchWealthTab('allocation');
  };
}

async function deleteSIPItem(id) {
  if (!(await _wealthConfirm('Remove this SIP instrument from your plan?', 'Remove SIP'))) return;
  await del('sip_plan', Number(id));
  state.sip_plan = state.sip_plan.filter(i=>String(i.id)!==String(id));
  switchWealthTab('allocation');
}

/* ─────────────────────────────────────────────────────────────
   UTILITIES
───────────────────────────────────────────────────────────── */
function closeWealthModal(id) {
  const el = document.getElementById(id);
  if (el) { el.classList.remove('show'); setTimeout(()=>el.remove(),300); }
  const m = document.getElementById('wealthModals');
  if (m) m.innerHTML = '';
}

async function exportWealthJSON() {
  const data = {
    investments:          state.investments,
    emi_loans:            state.emi_loans,
    net_worth_snapshots:  state.net_worth_snapshots,
    allocation_targets:   state.allocation_targets,
    sip_plan:             state.sip_plan,
    exportedAt:           new Date().toISOString()
  };
  const blob = new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url; a.download = `wealth-export-${nowISO()}.json`; a.click();
  URL.revokeObjectURL(url);
  showToast('Wealth data exported!','success');
}

/* ─────────────────────────────────────────────────────────────
   DASHBOARD WEALTH WIDGET (renders into #dashWealthWidget)
───────────────────────────────────────────────────────────── */
function renderWealthDashboard() {
  const el = document.getElementById('dashWealthWidget');
  if (!el) return;
  const assets        = state.investments||[];
  const liabs         = state.emi_loans||[];
  const totalAssetVal = assets.reduce((s,a)=>s+getAssetCurrentValue(a),0);
  const totalInvested = assets.reduce((s,a)=>s+getAssetInvestedAmount(a),0);
  const totalLiab     = liabs.reduce((s,l)=>s+toNum(l.outstanding),0);
  const nw            = totalAssetVal - totalLiab;
  const totalPnL      = totalAssetVal - totalInvested;
  const pnlPct        = totalInvested>0?((totalPnL/totalInvested)*100).toFixed(1):0;
  const loanSum       = getLoanSummary();
  const catTotals     = {};
  assets.forEach(a => { const c=getAssetCategory(a); catTotals[c]=(catTotals[c]||0)+getAssetCurrentValue(a); });
  const catEntries    = Object.entries(catTotals).sort((a,b)=>b[1]-a[1]);
  const topHoldings   = [...assets].sort((a,b)=>getAssetCurrentValue(b)-getAssetCurrentValue(a)).slice(0,3);

  if (assets.length === 0 && liabs.length === 0) {
    el.innerHTML = `
      <div class="section-heading">
        <div class="section-title"><span class="dot" style="background:var(--violet)"></span>Wealth Overview</div>
        <button class="section-action" onclick="showPage('wealth')">View All →</button>
      </div>
      <div class="tx-card" style="text-align:center;padding:24px;">
        <div style="font-size:24px;margin-bottom:8px;">🏦</div>
        <div style="font-size:14px;color:var(--text-2);">No assets tracked yet</div>
        <button class="btn-submit" style="width:auto;padding:9px 20px;margin-top:12px;font-size:13px;"
                onclick="showPage('wealth')">Start Tracking</button>
      </div>`;
    return;
  }

  el.innerHTML = `
    <div class="section-heading">
      <div class="section-title"><span class="dot" style="background:var(--violet)"></span>Wealth Overview</div>
      <button class="section-action" onclick="showPage('wealth')">View All →</button>
    </div>
    <div class="kpi-grid lm-grid-3" style="margin-bottom:14px;">
      <div class="kpi-card blue" style="cursor:pointer;" onclick="showPage('wealth')">
        <div class="kpi-label">NET WORTH</div>
        <div class="kpi-value" style="color:${nw>=0?'var(--teal)':'var(--rose)'};font-size:clamp(13px,2vw,18px);">${fmtINR(nw)}</div>
        <div class="kpi-change">Assets − Liabilities</div>
      </div>
      <div class="kpi-card green" style="cursor:pointer;" onclick="showPage('wealth')">
        <div class="kpi-label">INVESTED</div>
        <div class="kpi-value" style="font-size:clamp(13px,2vw,18px);">${fmtINR(totalInvested)}</div>
        <div class="kpi-change" style="color:${totalPnL>=0?'var(--emerald)':'var(--rose)'};">
          P&L: ${totalPnL>=0?'+':''}${fmtINR(totalPnL)} (${pnlPct}%)
        </div>
      </div>
      <div class="kpi-card" style="cursor:pointer;" onclick="showPage('wealth');setTimeout(()=>switchWealthTab('loans'),150)">
        <div class="kpi-label">LOANS NET</div>
        <div class="kpi-value" style="color:${loanSum.netBalance>=0?'var(--emerald)':'var(--rose)'};font-size:clamp(13px,2vw,18px);">
          ${loanSum.netBalance>=0?'+':''}${fmtINR(loanSum.netBalance)}
        </div>
        <div class="kpi-change">${loanSum.overdue.length?`⚠️ ${loanSum.overdue.length} overdue`:'All clear'}</div>
      </div>
    </div>
    <div class="two-col">
      <div class="tx-card">
        <div class="section-heading" style="margin-bottom:10px;">
          <div class="section-title" style="font-size:12px;"><span class="dot" style="background:var(--teal)"></span>Top Holdings</div>
          <button class="section-action" onclick="showPage('wealth')">View all →</button>
        </div>
        ${topHoldings.length===0
          ? `<div style="text-align:center;padding:20px;color:var(--text-3);">No holdings yet</div>`
          : topHoldings.map(a => {
              const cat=getAssetCategory(a), curVal=getAssetCurrentValue(a), pnl=curVal-getAssetInvestedAmount(a);
              return `<div class="list-item" style="padding:10px 0;">
                <div style="font-size:18px;">${(ASSET_CATEGORIES[cat]||{icon:'💼'}).icon}</div>
                <div class="list-item-info">
                  <div class="list-item-name">${a.name||'Asset'}</div>
                  <div class="list-item-sub">${a.subType||cat}</div>
                </div>
                <div style="text-align:right;">
                  <div class="list-item-amount" style="color:var(--teal);">${fmtINR(curVal)}</div>
                  ${pnl!==0?`<div style="font-size:11px;color:${pnl>=0?'var(--emerald)':'var(--rose)'};">${pnl>=0?'+':''}${fmtINR(pnl)}</div>`:''}
                </div>
              </div>`;
            }).join('')}
      </div>
      <div class="tx-card">
        <div class="section-heading" style="margin-bottom:10px;">
          <div class="section-title" style="font-size:12px;"><span class="dot" style="background:var(--gold)"></span>Asset Allocation</div>
          <button class="section-action" onclick="showPage('wealth');setTimeout(()=>switchWealthTab('allocation'),150)">Rebalance →</button>
        </div>
        ${catEntries.length > 0
          ? `<div style="display:flex;align-items:center;gap:16px;flex-wrap:wrap;">
              <div style="width:100px;height:100px;flex-shrink:0;"><canvas id="dashAllocChart"></canvas></div>
              <div style="flex:1;min-width:120px;">
                ${catEntries.map(([cat,val])=>{
                  const pct=totalAssetVal>0?((val/totalAssetVal)*100).toFixed(0):0;
                  return `<div style="display:flex;justify-content:space-between;margin-bottom:6px;font-size:12px;">
                    <div><span style="width:8px;height:8px;border-radius:50%;background:${(ASSET_CATEGORIES[cat]||{color:'#888'}).color};display:inline-block;margin-right:6px;"></span>${cat}</div>
                    <span style="font-family:var(--font-m);">${pct}%</span>
                  </div>`;
                }).join('')}
              </div>
             </div>`
          : `<div style="text-align:center;padding:20px;color:var(--text-3);">No assets</div>`}
      </div>
    </div>`;

  if (catEntries.length > 0) {
    setTimeout(() => {
      const ctx = document.getElementById('dashAllocChart');
      if (!ctx || typeof Chart === 'undefined') return;
      if (typeof Chart.getChart === 'function') {
        const existing = Chart.getChart(ctx);
        if (existing) {
          try { existing.destroy(); } catch(e){}
        }
      }
      if (window._dashAllocChartInstance && typeof window._dashAllocChartInstance.destroy === 'function') {
        try { window._dashAllocChartInstance.destroy(); } catch(e){}
        window._dashAllocChartInstance = null;
      }
      window._dashAllocChartInstance = new Chart(ctx, {
        type: 'doughnut',
        data: { labels: catEntries.map(e=>e[0]), datasets: [{ data: catEntries.map(e=>e[1]), backgroundColor: catEntries.map(([c])=>(ASSET_CATEGORIES[c]||{color:'#888'}).color), borderWidth:2, borderColor:'transparent' }] },
        options: { responsive:true, maintainAspectRatio:true, cutout:'60%', plugins:{legend:{display:false},tooltip:{enabled:false}} }
      });
    }, 80);
  }
}

/* ─── Navigation helpers ──────────────────────────────────────*/
function switchToEssentialsGoal(goalId) {
  showPage('essentials');
  setTimeout(() => { switchEssentialsTab('goals'); if (goalId && typeof openUpdateGoalModal==='function') openUpdateGoalModal(goalId); }, 100);
}
function switchToEssentialsGoals() {
  showPage('essentials');
  setTimeout(() => { switchEssentialsTab('goals'); }, 100);
}

window.toNum = window.toNum || function(v) { const n=parseFloat(v); return isNaN(n)?0:n; };
window.renderWealthLoans = renderWealthLoans;
window.setLoanMainTab = setLoanMainTab;
window.setLoanSubtab = setLoanSubtab;
window.handleLoanSearch = handleLoanSearch;
window.setLoanViewMode = setLoanViewMode;
window.openAddLiabilityModal = openAddLiabilityModal;
window.openEditLiabilityModal = openEditLiabilityModal;
window.deleteLiability = deleteLiability;
window.openRepayLoanModal = openRepayLoanModal;
window.closeRepayLoanModal = closeRepayLoanModal;
window.setRepayAmount = setRepayAmount;
window.handleRepayAmountChange = handleRepayAmountChange;
window.deleteLoanRepayment = deleteLoanRepayment;
window.toggleLoanHistory = toggleLoanHistory;
window.deleteLoanById = deleteLoanById;
window.deleteEmiPayment = window.deleteEmiPayment;
window.reopenLoanById = reopenLoanById;
window.openEditLoanModalById = openEditLoanModalById;
window.openAddLoanModal = openAddLoanModal;
window.closeAddLoanModal = closeAddLoanModal;
window.openEditLoanModal = openEditLoanModal;
window.closeEditLoanModal = closeEditLoanModal;
window.updateLoanFormState = updateLoanFormState;
window.updateLoanLiveInterestPreview = updateLoanLiveInterestPreview;
window.getLoanFinancialDetails = getLoanFinancialDetails;
window.getLoanSummary = getLoanSummary;
window.buildLoanGroups = buildLoanGroups;
window.isAssetClosedOrMatured = isAssetClosedOrMatured;
window.getAssetCurrentValue = getAssetCurrentValue;
window.getAssetInvestedAmount = getAssetInvestedAmount;
window.calculateAssetMaturityValue = calculateAssetMaturityValue;
window.calculateMaturity = window.calculateMaturity || calculateAssetMaturityValue;
window.getAssetCategory = getAssetCategory;
window.getTotalAssets = getTotalAssets;
window.getTotalLiabilities = getTotalLiabilities;
window.getNetWorth = getNetWorth;
window.ASSET_CATEGORIES = ASSET_CATEGORIES;
window.LM_Wealth = {
  isAssetClosedOrMatured,
  getAssetCurrentValue,
  getAssetInvestedAmount,
  calculateAssetMaturityValue,
  getAssetCategory,
  getTotalAssets,
  getTotalLiabilities,
  getNetWorth,
  ASSET_CATEGORIES,
  getLoanFinancialDetails,
  getLoanSummary,
  buildLoanGroups,
  renderWealthLoans,
  openRepayLoanModal,
  openAddLoanModal,
  openEditLoanModal,
  deleteEmiPayment: (...args) => window.deleteEmiPayment?.(...args),
  updateLoanFormState,
  updateLoanLiveInterestPreview
};