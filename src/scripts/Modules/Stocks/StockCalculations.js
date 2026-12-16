/**
 * LedgerMate – StockCalculations.js
 * ─────────────────────────────────────────────────────────────
 * Financial Calculation Engine for Indian Stock Portfolio.
 * Implements Weighted Average Cost Basis, Realized/Unrealized P&L,
 * Day Change Aggregation, and Indian Currency (INR) Formatting.
 * Exposes: window.LM_StockCalculations
 * ─────────────────────────────────────────────────────────────
 */
(function () {
  'use strict';

  // ── Precision & Math Helpers ─────────────────────────────────
  function round2(val) {
    var n = Number(val);
    if (!Number.isFinite(n)) return 0;
    return Math.round((n + Number.EPSILON) * 100) / 100;
  }

  function round4(val) {
    var n = Number(val);
    if (!Number.isFinite(n)) return 0;
    return Math.round((n + Number.EPSILON) * 10000) / 10000;
  }

  /**
   * Format numbers to standard Indian Rupee representation (e.g. ₹2,50,000.00)
   */
  function formatINR(amount, options) {
    var num = Number(amount);
    if (!Number.isFinite(num)) num = 0;

    var opts = options || {};
    var showSign = opts.showSign || false;
    var hideSymbol = opts.hideSymbol || false;
    var decimals = typeof opts.decimals === 'number' ? opts.decimals : 2;

    var isNegative = num < 0;
    var isPositive = num > 0;
    var absVal = Math.abs(num);

    // Indian numbering format conversion
    var fixed = absVal.toFixed(decimals);
    var parts = fixed.split('.');
    var intPart = parts[0];
    var decPart = parts.length > 1 ? '.' + parts[1] : '';

    var lastThree = intPart.substring(intPart.length - 3);
    var otherNumbers = intPart.substring(0, intPart.length - 3);
    if (otherNumbers !== '') {
      lastThree = ',' + lastThree;
    }
    var formattedInt = otherNumbers.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + lastThree;
    var formattedNumber = formattedInt + decPart;

    var symbol = hideSymbol ? '' : '₹';
    var signPrefix = '';
    if (isNegative) {
      signPrefix = '-';
    } else if (isPositive && showSign) {
      signPrefix = '+';
    }

    return signPrefix + symbol + formattedNumber;
  }

  /**
   * Format percentage with +/- sign (e.g. +8.45% or -2.10%)
   */
  function formatPercent(pct, options) {
    var num = Number(pct);
    if (!Number.isFinite(num)) num = 0;
    var opts = options || {};
    var decimals = typeof opts.decimals === 'number' ? opts.decimals : 2;
    var sign = num > 0 ? '+' : '';
    return sign + num.toFixed(decimals) + '%';
  }

  /**
   * Format Quantity
   */
  function formatQty(qty) {
    var num = Number(qty);
    if (!Number.isFinite(num)) return '0';
    if (Math.floor(num) === num) return num.toString();
    return num.toFixed(2);
  }

  /**
   * Calculate Weighted Average Cost Basis and Performance for a single stock holding
   * from its chronological BUY & SELL transaction history.
   *
   * @param {Array} transactions List of transaction objects
   * @param {Object} marketQuote Quote object { price, previous_close, change, change_percent }
   * @returns {Object} Calculated holding metrics
   */
  function calculateHoldingMetrics(transactions, marketQuote) {
    var txList = (transactions || []).slice().sort(function (a, b) {
      var dateA = new Date(a.transaction_date || a.created_at || 0).getTime();
      var dateB = new Date(b.transaction_date || b.created_at || 0).getTime();
      if (dateA !== dateB) return dateA - dateB;
      var crA = a.created_at ? new Date(a.created_at).getTime() : 0;
      var crB = b.created_at ? new Date(b.created_at).getTime() : 0;
      if (crA !== crB) return crA - crB;
      var tA = (a.transaction_type || a.type || 'BUY').toUpperCase() === 'BUY' ? 0 : 1;
      var tB = (b.transaction_type || b.type || 'BUY').toUpperCase() === 'BUY' ? 0 : 1;
      return tA - tB;
    });

    var qty = 0;
    var invested = 0;
    var weightedAvgBuyPrice = 0;
    var realizedPL = 0;
    var realizedSTCG = 0;
    var realizedLTCG = 0;
    var totalBoughtQty = 0;
    var totalSoldQty = 0;
    var totalBrokerage = 0;
    var totalTaxes = 0;
    var fifoLots = []; // Statutory FIFO lot queue [{ dateMs, qty, unitCost }]

    txList.forEach(function (tx) {
      var txType = (tx.transaction_type || tx.type || 'BUY').toUpperCase();
      var txQty = Math.max(0, Number(tx.quantity) || 0);
      var txPrice = Math.max(0, Number(tx.price) || 0);
      var brokerage = Math.max(0, Number(tx.brokerage) || 0);
      var taxes = Math.max(0, Number(tx.taxes) || 0);
      var charges = brokerage + taxes;
      var txDateMs = new Date(tx.transaction_date || tx.created_at || 0).getTime() || Date.now();

      totalBrokerage += brokerage;
      totalTaxes += taxes;

      if (txType === 'BUY' && txQty > 0) {
        var totalCost = (txQty * txPrice) + charges;
        var unitCost = totalCost / txQty;
        fifoLots.push({ dateMs: txDateMs, qty: txQty, unitCost: unitCost });
        qty += txQty;
        invested += totalCost;
        totalBoughtQty += txQty;
      } else if (txType === 'SELL' && txQty > 0) {
        var effectiveSellQty = Math.min(qty, txQty);
        var remToConsume = effectiveSellQty;
        var fifoCostOfSold = 0;
        var sellChargesPerShare = effectiveSellQty > 0 ? (charges / effectiveSellQty) : 0;

        while (remToConsume > 1e-8 && fifoLots.length > 0) {
          var lot = fifoLots[0];
          var take = Math.min(lot.qty, remToConsume);
          var lotCost = take * lot.unitCost;
          var lotRev = (take * txPrice) - (take * sellChargesPerShare);
          var lotGain = lotRev - lotCost;
          var holdDays = Math.max(0, Math.floor((txDateMs - lot.dateMs) / 86400000));
          if (holdDays >= 365) realizedLTCG += lotGain;
          else realizedSTCG += lotGain;

          fifoCostOfSold += lotCost;
          lot.qty -= take;
          remToConsume -= take;
          if (lot.qty <= 1e-8) fifoLots.shift();
        }

        var grossRevenue = effectiveSellQty * txPrice;
        var txGain = grossRevenue - fifoCostOfSold - charges;
        realizedPL += txGain;
        qty = Math.max(0, qty - effectiveSellQty);
        invested = fifoLots.reduce(function (s, l) { return s + (l.qty * l.unitCost); }, 0);
        totalSoldQty += effectiveSellQty;
      }
      weightedAvgBuyPrice = qty > 0 ? (invested / qty) : 0;
    });

    qty = round4(qty);
    invested = round2(invested);
    weightedAvgBuyPrice = round2(weightedAvgBuyPrice);
    realizedPL = round2(realizedPL);
    realizedSTCG = round2(realizedSTCG);
    realizedLTCG = round2(realizedLTCG);

    // Current Market Price evaluation
    var currentPrice = null;
    var previousClose = null;
    var dayChange = 0;
    var dayChangePct = 0;
    var hasLivePrice = false;
    var isLive = false;
    var marketStatus = 'OFFLINE';

    if (marketQuote && typeof marketQuote.price === 'number' && marketQuote.price > 0) {
      currentPrice = round2(marketQuote.price);
      hasLivePrice = true;
      isLive = marketQuote.isLive === true;
      marketStatus = marketQuote.market_status || (isLive ? 'LIVE' : 'LAST_BUY');

      if (typeof marketQuote.previous_close === 'number' && marketQuote.previous_close > 0) {
        previousClose = round2(marketQuote.previous_close);
      }
      if (typeof marketQuote.change === 'number') {
        dayChange = round2(marketQuote.change);
      } else if (previousClose) {
        dayChange = round2(currentPrice - previousClose);
      }
      if (typeof marketQuote.change_percent === 'number') {
        dayChangePct = round2(marketQuote.change_percent);
      } else if (previousClose && previousClose > 0) {
        dayChangePct = round2((dayChange / previousClose) * 100);
      }
    } else if (weightedAvgBuyPrice > 0) {
      // Safe fallback: use purchase price
      currentPrice = weightedAvgBuyPrice;
      hasLivePrice = false;
      isLive = false;
      marketStatus = 'LAST_BUY';
    }

    var currentValue = currentPrice !== null ? round2(qty * currentPrice) : invested;
    var unrealizedPL = currentPrice !== null ? round2(currentValue - invested) : 0;
    var unrealizedPLPct = invested > 0 ? round2((unrealizedPL / invested) * 100) : 0;
    var totalPL = round2(realizedPL + unrealizedPL);
    var dayChangeTotal = round2(qty * dayChange);

    return {
      quantity: qty,
      totalQuantity: qty,
      averageBuyPrice: weightedAvgBuyPrice,
      avgBuyPrice: weightedAvgBuyPrice,
      investedAmount: invested,
      totalInvested: invested,
      currentPrice: currentPrice,
      previousClose: previousClose,
      currentValue: currentValue,
      hasLivePrice: hasLivePrice,
      isLive: isLive,
      marketStatus: marketStatus,
      dayChange: dayChange,
      dayChangePct: dayChangePct,
      dayChangeTotal: dayChangeTotal,
      unrealizedPL: unrealizedPL,
      unrealizedProfit: unrealizedPL,
      unrealizedPLPct: unrealizedPLPct,
      unrealizedProfitPercent: unrealizedPLPct,
      realizedPL: realizedPL,
      realizedProfit: realizedPL,
      realizedSTCG: realizedSTCG,
      realizedLTCG: realizedLTCG,
      totalPL: totalPL,
      totalBoughtQty: round4(totalBoughtQty),
      totalSoldQty: round4(totalSoldQty),
      totalBrokerage: round2(totalBrokerage),
      totalTaxes: round2(totalTaxes),
      transactionCount: txList.length,
      isOpen: qty > 0
    };
  }

  /**
   * Aggregate Portfolio-level metrics across all active and historical holdings
   *
   * @param {Array} holdingsWithMetrics List of holdings enriched with metrics
   * @param {Number} [extraRealizedPnL] Optional realized PnL total from closed trades
   * @returns {Object} Portfolio summary metrics
   */
  function calculatePortfolioSummary(holdingsWithMetrics, extraRealizedPnL) {
    var totalInvested = 0;
    var currentPortfolioValue = 0;
    var totalUnrealizedPL = 0;
    var totalRealizedPL = Number(extraRealizedPnL) || 0;
    var todayChangeAmount = 0;
    var totalHoldingsCount = 0;
    var profitableCount = 0;
    var lossCount = 0;
    var breakEvenCount = 0;

    var openHoldings = [];
    var sectorMap = {};

    (holdingsWithMetrics || []).forEach(function (h) {
      var m = h.metrics ? h.metrics : h;
      totalRealizedPL += (m.realizedPL || m.realizedProfit || 0);

      var isOpen = m.isOpen !== undefined ? m.isOpen : ((m.quantity || m.totalQuantity || m.investedAmount || m.totalInvested || 0) > 0);
      if (isOpen) {
        totalHoldingsCount++;
        var invAmt = (m.investedAmount !== undefined ? m.investedAmount : (m.totalInvested || 0));
        var curVal = (m.currentValue !== undefined ? m.currentValue : invAmt);
        var unPL = (m.unrealizedPL !== undefined ? m.unrealizedPL : (m.unrealizedProfit !== undefined ? m.unrealizedProfit : (curVal - invAmt)));
        var dayChg = (m.dayChangeTotal !== undefined ? m.dayChangeTotal : (m.dayChange || 0));

        totalInvested += invAmt;
        currentPortfolioValue += curVal;
        totalUnrealizedPL += unPL;
        todayChangeAmount += dayChg;

        if (unPL > 0) {
          profitableCount++;
        } else if (unPL < 0) {
          lossCount++;
        } else {
          breakEvenCount++;
        }

        openHoldings.push(h);

        var sec = h.sector || 'General';
        if (!sectorMap[sec]) {
          sectorMap[sec] = { sector: sec, value: 0, invested: 0, holdingsCount: 0 };
        }
        sectorMap[sec].value += curVal;
        sectorMap[sec].invested += invAmt;
        sectorMap[sec].holdingsCount++;
      }
    });

    totalInvested = round2(totalInvested);
    currentPortfolioValue = round2(currentPortfolioValue);
    totalUnrealizedPL = round2(totalUnrealizedPL);
    totalRealizedPL = round2(totalRealizedPL);
    var totalPortfolioPL = round2(totalUnrealizedPL + totalRealizedPL);

    var totalReturnPct = totalInvested > 0 ? round2((totalUnrealizedPL / totalInvested) * 100) : 0;
    var prevDayValue = currentPortfolioValue - todayChangeAmount;
    var todayChangePct = prevDayValue > 0 ? round2((todayChangeAmount / prevDayValue) * 100) : 0;

    // Top performers analysis
    var bestPerformer = null;
    var worstPerformer = null;
    var highestAllocation = null;
    var largestGain = null;
    var largestLoss = null;

    if (openHoldings.length > 0) {
      var sortedByReturn = openHoldings.slice().sort(function (a, b) {
        var aM = a.metrics || a;
        var bM = b.metrics || b;
        return (bM.unrealizedPLPct || bM.unrealizedProfitPercent || 0) - (aM.unrealizedPLPct || aM.unrealizedProfitPercent || 0);
      });
      bestPerformer = sortedByReturn[0];
      worstPerformer = sortedByReturn[sortedByReturn.length - 1];

      var sortedByValue = openHoldings.slice().sort(function (a, b) {
        var aM = a.metrics || a;
        var bM = b.metrics || b;
        return (bM.currentValue || 0) - (aM.currentValue || 0);
      });
      highestAllocation = sortedByValue[0];

      var sortedByPL = openHoldings.slice().sort(function (a, b) {
        var aM = a.metrics || a;
        var bM = b.metrics || b;
        return (bM.unrealizedPL || bM.unrealizedProfit || 0) - (aM.unrealizedPL || aM.unrealizedProfit || 0);
      });
      largestGain = sortedByPL[0];
      largestLoss = sortedByPL[sortedByPL.length - 1];
    }

    // Convert sector map to sorted array with percentage allocation
    var sectorAllocation = Object.keys(sectorMap).map(function (k) {
      var s = sectorMap[k];
      s.value = round2(s.value);
      s.invested = round2(s.invested);
      s.percentage = currentPortfolioValue > 0 ? round2((s.value / currentPortfolioValue) * 100) : 0;
      return s;
    }).sort(function (a, b) {
      return b.value - a.value;
    });

    return {
      totalInvested: totalInvested,
      currentPortfolioValue: currentPortfolioValue,
      totalCurrentValue: currentPortfolioValue,
      totalUnrealizedPL: totalUnrealizedPL,
      totalUnrealizedPnL: totalUnrealizedPL,
      totalUnrealizedPnLPct: totalReturnPct,
      totalRealizedPL: totalRealizedPL,
      totalRealizedPnL: totalRealizedPL,
      totalPortfolioPL: totalPortfolioPL,
      totalPnL: totalPortfolioPL,
      totalReturnPct: totalReturnPct,
      todayChangeAmount: round2(todayChangeAmount),
      totalDayChange: round2(todayChangeAmount),
      todayChangePct: todayChangePct,
      totalHoldingsCount: totalHoldingsCount,
      profitableCount: profitableCount,
      lossCount: lossCount,
      breakEvenCount: breakEvenCount,
      sectorAllocation: sectorAllocation,
      bestPerformer: bestPerformer,
      worstPerformer: worstPerformer,
      highestAllocation: highestAllocation,
      largestGain: largestGain,
      largestLoss: largestLoss
    };
  }

  var LM_StockCalculations = {
    round2: round2,
    round4: round4,
    formatINR: formatINR,
    formatPercent: formatPercent,
    formatQty: formatQty,
    calculateHoldingMetrics: calculateHoldingMetrics,
    calculatePortfolioSummary: calculatePortfolioSummary
  };

  window.LM_StockCalculations = LM_StockCalculations;
})();
