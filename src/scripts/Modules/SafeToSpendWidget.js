/**
 * LedgerMate – SafeToSpendWidget.js
 * ─────────────────────────────────────────────────────────────────────────────
 * "Safe to Spend" True Liquidity & Daily Burn Rate Cockpit.
 * Computes:
 *   Safe to Spend = (Liquid Bank & Cash Balances) - (Pending CC Bills + Dues in 15d)
 * ─────────────────────────────────────────────────────────────────────────────
 */

(function () {
  'use strict';

  function calculateLiquidity() {
    // 2. Collect active credit cards (used both for ccDues and to avoid double-counting card swipes against liquid bank cash)
    let ccDues = 0;
    const cards = (window.state && Array.isArray(window.state.credit_cards) && window.state.credit_cards.length > 0)
      ? window.state.credit_cards
      : ((window.LM_CreditCardsService && typeof window.LM_CreditCardsService.getAllCards === 'function')
        ? window.LM_CreditCardsService.getAllCards()
        : (Array.isArray(window.state?.creditCards) ? window.state.creditCards : []));
    const cardNameTokens = new Set();
    for (const c of cards) {
      if (c && c.is_active !== false) {
        ccDues += (parseFloat(c.current_due) || parseFloat(c.currentBalance) || parseFloat(c.statementDue) || 0);
        const cn = String(c.card_name || c.name || '').toLowerCase().trim();
        const bn = String(c.bank_name || '').toLowerCase().trim();
        if (cn) cardNameTokens.add(cn);
        if (bn && cn) cardNameTokens.add((bn + ' ' + cn).trim());
      }
    }

    const _isCreditCardSpendTx = (t) => {
      if (!t || (t.type !== 'out' && t.type !== 'expense')) return false;
      if (t.interlink && t.interlink.sourceModule === 'credit_cards' && (t.interlink.refType === 'card_swipe_purchase' || t.interlink.refType === 'card_swipe')) return true;
      if (t.interlink && (t.interlink.refType === 'card_bill_payment' || t.interlink.refType === 'card_bill')) return false;
      const cat = String(t.category || '').toLowerCase();
      if (cat.includes('credit card payment') || cat === 'card bill') return false;
      const acc = String(t.account || '').toLowerCase().trim();
      if (t.cardId && acc !== 'bank') return true;
      return acc && (acc.includes('credit card') || cardNameTokens.has(acc));
    };

    // 1. Calculate liquid bank & cash balances (transfers neutral; unpaid credit card swipes belong in ccDues, not deducted twice)
    const txs = (window.state && Array.isArray(window.state.transactions)) ? window.state.transactions : [];
    let liquidCash = 0;
    for (const t of txs) {
      const amt = parseFloat(t.amount) || 0;
      if (t.type === 'in' || t.type === 'income') liquidCash += amt;
      else if ((t.type === 'out' || t.type === 'expense') && !_isCreditCardSpendTx(t)) liquidCash -= amt;
    }

    // 3. Calculate upcoming commitments in next 15 days
    let upcomingDues = 0;
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const future15 = new Date(todayStart.getTime() + 15 * 24 * 60 * 60 * 1000);

    const _parseDue = (v) => {
      if (!v) return null;
      const s = String(v);
      const d = s.includes('T') ? new Date(s) : new Date(s.slice(0, 10) + 'T00:00:00');
      return isNaN(d.getTime()) ? null : d;
    };

    // From reminders (check both completed & paid flags; skip rem_cc_* already reflected in ccDues)
    const reminders = (window.state && Array.isArray(window.state.reminders)) ? window.state.reminders : [];
    for (const r of reminders) {
      if (String(r.id || '').startsWith('rem_cc_')) continue;
      if (!(r.completed || r.paid) && r.dueDate) {
        const d = _parseDue(r.dueDate);
        if (d && d >= todayStart && d <= future15) {
          upcomingDues += (parseFloat(r.amount) || 0);
        }
      }
    }

    // From loans & EMIs (EMIs + Wealth personal loans due)
    const loans = (window.state && Array.isArray(window.state.loans)) ? window.state.loans : [];
    for (const l of loans) {
      const dueStr = l.nextDueDate || l.dueDate;
      const rem = parseFloat(l.pendingAmount ?? l.remainingAmount ?? (!l.collected ? l.amount : 0)) || 0;
      if ((!l.type || l.type === 'taken') && rem > 0 && dueStr) {
        const d = _parseDue(dueStr);
        if (d && d >= todayStart && d <= future15) {
          upcomingDues += (parseFloat(l.emiAmount) || rem || 0);
        }
      }
    }
    const emiLoans = (window.state && Array.isArray(window.state.emi_loans)) ? window.state.emi_loans : [];
    for (const el of emiLoans) {
      const rem = parseFloat(el.outstanding ?? el.remainingAmount ?? el.pendingAmount ?? 0);
      const dueStr = el.nextDueDate || el.dueDate;
      if (rem > 0 && dueStr) {
        const d = _parseDue(dueStr);
        if (d && d >= todayStart && d <= future15) {
          upcomingDues += (parseFloat(el.monthlyEmi || el.emiAmount || el.emi) || rem || 0);
        }
      }
    }

    const totalLiabilities = ccDues + upcomingDues;
    const safeToSpend = liquidCash - totalLiabilities;

    // Days remaining in month
    const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const daysLeft = Math.max(1, endOfMonth - now.getDate());
    const dailySafeBudget = safeToSpend > 0 ? (safeToSpend / daysLeft) : 0;

    let status = 'safe';
    if (safeToSpend < 0) status = 'danger';
    else if (safeToSpend < 10000) status = 'warning';

    return {
      liquidCash,
      ccDues,
      upcomingDues,
      totalLiabilities,
      safeToSpend,
      daysLeft,
      dailySafeBudget,
      status
    };
  }

  function render(targetContainerId = 'safeToSpendWidgetWrap') {
    let wrap = document.getElementById(targetContainerId);
    const whiteSheet = document.querySelector('#page-dashboard .lm-home-white-sheet');
    if (!wrap) {
      const parent = document.getElementById('dashboardTopMetrics') || whiteSheet || document.querySelector('.dash-summary-grid') || document.getElementById('page-dashboard');
      if (!parent) return;
      wrap = document.createElement('div');
      wrap.id = targetContainerId;
      wrap.style.marginBottom = '10px';
      if (whiteSheet && parent === whiteSheet) {
        const anchor = whiteSheet.querySelector('.lm-home-quick-box') || whiteSheet.querySelector('.lm-home-pulse-grid');
        if (anchor && anchor.nextSibling) whiteSheet.insertBefore(wrap, anchor.nextSibling);
        else whiteSheet.appendChild(wrap);
      } else {
        parent.prepend(wrap);
      }
    }

    const data = calculateLiquidity();
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';

    let statusBadgeColor = isDark ? '#34d399' : '#059669';
    let statusBadgeBg = isDark ? 'rgba(16,185,129,0.16)' : '#dcfce7';
    let statusLabel = 'Healthy Liquidity';
    if (data.status === 'warning') {
      statusBadgeColor = isDark ? '#fbbf24' : '#b45309';
      statusBadgeBg = isDark ? 'rgba(245,158,11,0.16)' : '#fef3c7';
      statusLabel = 'Tight Margin';
    } else if (data.status === 'danger') {
      statusBadgeColor = isDark ? '#fb7185' : '#e11d48';
      statusBadgeBg = isDark ? 'rgba(244,63,94,0.16)' : '#fee2e2';
      statusLabel = 'Deficit Warning';
    }

    const fmt = (v) => '₹' + Math.abs(Math.round(v)).toLocaleString('en-IN');

    wrap.innerHTML = `
      <div class="safe-to-spend-card" style="background:var(--lm-m3-surface,var(--bg2));border:1px solid var(--border);border-radius:16px;padding:14px 16px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;box-shadow:var(--lm-m3-shadow,0 2px 8px rgba(15,23,42,0.06));">
        <div style="display:flex;align-items:center;gap:12px;">
          <div style="width:40px;height:40px;border-radius:12px;background:${isDark ? 'rgba(59,130,246,0.16)' : '#dbeafe'};color:${isDark ? '#60a5fa' : '#0f5ce8'};display:flex;align-items:center;justify-content:center;flex-shrink:0;">
            ${window.LM_Icons?.svg ? window.LM_Icons.svg('shield-check', { size: 20 }) : '🛡️'}
          </div>
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span style="font-size:11px;font-weight:700;color:var(--text-3);text-transform:uppercase;letter-spacing:0.04em;">Safe To Spend</span>
              <span style="font-size:11px;font-weight:700;padding:2px 8px;border-radius:999px;background:${statusBadgeBg};color:${statusBadgeColor};">${statusLabel}</span>
            </div>
            <div class="tabular-nums" style="font-size:21px;font-weight:800;color:${data.safeToSpend >= 0 ? 'var(--text)' : (isDark ? '#fb7185' : '#e11d48')};margin-top:2px;">
              ${data.safeToSpend < 0 ? '-' : ''}${fmt(data.safeToSpend)}
            </div>
          </div>
        </div>

        <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;">
          <div style="text-align:right;">
            <div style="font-size:11px;color:var(--text-3);">Daily Limit</div>
            <div class="tabular-nums" style="font-size:13.5px;font-weight:800;color:${isDark ? '#38bdf8' : '#0f5ce8'};">${fmt(data.dailySafeBudget)} / day</div>
            <div style="font-size:10px;color:var(--text-3);">${data.daysLeft}d left</div>
          </div>
          <div style="width:1px;height:32px;background:var(--border);"></div>
          <div style="text-align:right;">
            <div style="font-size:11px;color:var(--text-3);">15d Dues</div>
            <div class="tabular-nums" style="font-size:13.5px;font-weight:800;color:${isDark ? '#fb7185' : '#e11d48'};">${fmt(data.totalLiabilities)}</div>
            <div style="font-size:10px;color:var(--text-3);">Cards &amp; EMIs</div>
          </div>
        </div>
      </div>
    `;
  }

  window.LM_SafeToSpend = {
    calculate: calculateLiquidity,
    render: render
  };

  // Auto-render on bus events
  if (window.LM_Bus) {
    LM_Bus.on('lm:data:changed', function () {
      setTimeout(render, 300);
    });
  }

})();
