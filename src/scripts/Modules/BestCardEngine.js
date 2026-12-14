/**
 * LedgerMate – BestCardEngine.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Credit Card Grace Period & Cycle Optimizer.
 * Analyzes active cards and calculates which card provides the maximum
 * interest-free credit window starting today.
 * ─────────────────────────────────────────────────────────────────────────────
 */

(function () {
  'use strict';

  function _clampDate(year, month, day) {
    const anchor = new Date(year, month, 1);
    const maxD = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0).getDate();
    return new Date(anchor.getFullYear(), anchor.getMonth(), Math.min(Math.max(1, day), maxD));
  }

  function getBestCardToday() {
    const cards = (window.state && Array.isArray(window.state.credit_cards) && window.state.credit_cards.length > 0)
      ? window.state.credit_cards
      : ((window.LM_CreditCardsService && typeof window.LM_CreditCardsService.getAllCards === 'function')
          ? window.LM_CreditCardsService.getAllCards()
          : ((window.state && Array.isArray(window.state.creditCards)) ? window.state.creditCards : []));

    if (!cards || !cards.length) return null;

    const today = new Date();
    const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const activeCards = cards.filter(c => c && c.is_active !== false);
    if (!activeCards.length) return null;

    let bestCard = null;
    let maxGraceDays = -1;

    const evaluatedCards = activeCards.map(c => {
      const stmtDay = Math.min(31, Math.max(1, parseInt(c.statement_day || c.statementDate || c.statementDay || 15, 10) || 15));
      const fallbackDue = stmtDay > 10 ? stmtDay - 10 : stmtDay + 20;
      const dueDay = Math.min(31, Math.max(1, parseInt(c.due_day || c.dueDate || c.dueDay || fallbackDue, 10) || fallbackDue));

      let totalGraceDays = 0;
      if (window.LM_CardOptimizer && typeof window.LM_CardOptimizer.calculateRemainingGraceDays === 'function') {
        totalGraceDays = window.LM_CardOptimizer.calculateRemainingGraceDays(stmtDay, dueDay);
      } else {
        const thisStmt = _clampDate(today.getFullYear(), today.getMonth(), stmtDay);
        const targetStmt = today.getDate() <= thisStmt.getDate() ? thisStmt : _clampDate(today.getFullYear(), today.getMonth() + 1, stmtDay);
        const targetDue = dueDay > stmtDay
          ? _clampDate(targetStmt.getFullYear(), targetStmt.getMonth(), dueDay)
          : _clampDate(targetStmt.getFullYear(), targetStmt.getMonth() + 1, dueDay);
        totalGraceDays = Math.max(1, Math.round((targetDue.getTime() - startOfToday.getTime()) / 86400000));
      }

      if (totalGraceDays > maxGraceDays) {
        maxGraceDays = totalGraceDays;
        bestCard = {
          card: c,
          graceDays: totalGraceDays,
          nextStatementDay: stmtDay,
          nextDueDay: dueDay
        };
      }

      return {
        card: c,
        graceDays: totalGraceDays,
        nextStatementDay: stmtDay,
        nextDueDay: dueDay
      };
    });

    return {
      best: bestCard,
      all: evaluatedCards
    };
  }

  function render(containerId = 'bestCardBannerWrap') {
    let wrap = document.getElementById(containerId);
    if (!wrap) {
      const targetParent = document.getElementById('creditCardsContainer') || document.getElementById('ccSummarySection');
      if (!targetParent) return;
      wrap = document.createElement('div');
      wrap.id = containerId;
      wrap.style.marginBottom = '14px';
      targetParent.prepend(wrap);
    }

    const result = getBestCardToday();
    if (!result || !result.best) {
      wrap.innerHTML = '';
      return;
    }

    const { card, graceDays, nextStatementDay } = result.best;
    const bankPrefix = card.bank_name || card.bank || '';
    const cardName = card.card_name || card.name || card.cardName || 'Credit Card';
    const cardTitle = bankPrefix && !cardName.toLowerCase().includes(bankPrefix.toLowerCase())
      ? `${bankPrefix} ${cardName}`
      : cardName;
    const _esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

    wrap.innerHTML = `
      <div style="background:linear-gradient(135deg, rgba(16,185,129,0.1), rgba(6,182,212,0.06));border:1px solid rgba(16,185,129,0.25);border-radius:14px;padding:14px 18px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
        <div style="display:flex;align-items:center;gap:12px;">
          <div style="width:38px;height:38px;border-radius:10px;background:#10b981;color:#fff;display:flex;align-items:center;justify-content:center;font-size:18px;">💳</div>
          <div>
            <div style="display:flex;align-items:center;gap:6px;">
              <span style="font-size:11px;font-weight:700;color:#10b981;text-transform:uppercase;letter-spacing:0.5px;">Best Card To Use Today</span>
              <span style="font-size:10px;padding:1px 6px;border-radius:6px;background:rgba(16,185,129,0.2);color:#10b981;font-weight:600;">Max Grace</span>
            </div>
            <div style="font-size:14px;font-weight:700;color:var(--text,#f8fafc);margin-top:2px;">
              ${_esc(cardTitle)} — <span style="color:#00f0ff;">${graceDays} Days Interest-Free</span>
            </div>
          </div>
        </div>
        <div style="font-size:11px;color:var(--text-3,#94a3b8);text-align:right;">
          Statement closes on day <strong>${nextStatementDay}</strong>
        </div>
      </div>
    `;
  }

  window.LM_BestCardEngine = {
    getBestCardToday,
    render
  };

  if (window.LM_Bus) {
    LM_Bus.on('lm:data:changed', function () {
      setTimeout(render, 400);
    });
  }

})();
