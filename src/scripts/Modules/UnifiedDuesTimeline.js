/**
 * LedgerMate – UnifiedDuesTimeline.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Unified Upcoming Dues & Financial Commitments Timeline.
 * Aggregates credit card bills, loan EMIs, and utility reminders with 1-tap payment logging.
 * ─────────────────────────────────────────────────────────────────────────────
 */

(function () {
  'use strict';

  function _clampMonthDate(year, month, day) {
    const anchor = new Date(year, month, 1);
    const maxD = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0).getDate();
    return new Date(anchor.getFullYear(), anchor.getMonth(), Math.min(Math.max(1, parseInt(day, 10) || 1), maxD));
  }

  function getUpcomingDues(daysAhead = 30) {
    const list = [];
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const cutoff = new Date(todayStart.getTime() + daysAhead * 24 * 60 * 60 * 1000);
    const svc = window.LM_CreditCardsService;

    // 1. Credit Cards Statement Dues & Statement Generation Dates (prefer live state.credit_cards, fallback to service)
    const stateCards = (window.state && Array.isArray(window.state.credit_cards) && window.state.credit_cards.length > 0)
      ? window.state.credit_cards
      : null;
    const cards = stateCards
      || ((svc && typeof svc.getAllCards === 'function')
        ? svc.getAllCards()
        : (Array.isArray(window.state?.creditCards) ? window.state.creditCards : []));

    const coveredCardIds = new Set();
    for (const c of cards) {
      if (!c || c.is_active === false) continue;
      if (c.id) coveredCardIds.add(String(c.id));
      const brk = (svc && typeof svc.getDueBreakdown === 'function')
        ? svc.getDueBreakdown(c)
        : {
            totalDue: parseFloat(c.current_due) || parseFloat(c.statementDue) || parseFloat(c.currentBalance) || 0,
            statementDue: parseFloat(c.statement_due) || parseFloat(c.statementDue) || parseFloat(c.current_due) || parseFloat(c.currentBalance) || 0,
            unbilledSpend: parseFloat(c.unbilled_spend) || 0,
            payableDue: parseFloat(c.statement_due) || parseFloat(c.statementDue) || parseFloat(c.current_due) || parseFloat(c.currentBalance) || 0
          };
      const dueAmt = brk.payableDue > 0 ? brk.payableDue : (brk.unbilledSpend > 0 ? 0 : brk.totalDue);
      const cardTitle = ((c.bank_name ? c.bank_name + ' ' : '') + (c.card_name || c.name || 'Credit Card')).trim();

      if (dueAmt > 0) {
        let dueDate = null;
        if (c.paymentDueDate) {
          dueDate = new Date(c.paymentDueDate);
        } else if (svc && typeof svc.getDueCountdown === 'function') {
          const cd = svc.getDueCountdown(c);
          if (cd.nextDueDate && cd.nextDueDate !== 'N/A' && cd.nextDueDate !== 'Cleared') {
            const p = cd.nextDueDate.split('-').map(Number);
            dueDate = new Date(p[0], (p[1] || 1) - 1, p[2] || 1);
          }
        }
        if (!dueDate) {
          const dueDay = parseInt(c.due_day || c.dueDay || c.dueDate || 5, 10);
          const thisMonthDue = _clampMonthDate(now.getFullYear(), now.getMonth(), dueDay);
          const daysPast = Math.round((todayStart.getTime() - thisMonthDue.getTime()) / 86400000);
          if (todayStart <= thisMonthDue || (daysPast > 0 && daysPast <= 25)) {
            dueDate = thisMonthDue;
          } else {
            dueDate = _clampMonthDate(now.getFullYear(), now.getMonth() + 1, dueDay);
          }
        }
        if (dueDate && dueDate <= cutoff) {
          list.push({
            id: 'cc_' + (c.id || cardTitle),
            cardId: c.id || '',
            type: 'Credit Card',
            title: cardTitle + ' Bill Due' + (c.autopay_enabled ? ' ⚡AutoPay' : ''),
            amount: dueAmt,
            dueDate: dueDate.toISOString(),
            icon: '💳',
            raw: c
          });
        }
      }

      // Also surface upcoming Statement Generation Date if enabled
      const stmtDay = parseInt(c.statement_day || c.statementDay || c.statementDate || 0, 10);
      if (stmtDay > 0 && (!c.alert_settings || c.alert_settings.statementAlert !== false)) {
        let stmtDate = null;
        if (svc && typeof svc.getStatementCountdown === 'function') {
          const st = svc.getStatementCountdown(c);
          if (st.nextStatementDate && st.nextStatementDate !== 'N/A') {
            const sp = st.nextStatementDate.split('-').map(Number);
            stmtDate = new Date(sp[0], (sp[1] || 1) - 1, sp[2] || 1);
          }
        } else {
          const thisStmt = _clampMonthDate(now.getFullYear(), now.getMonth(), stmtDay);
          stmtDate = todayStart <= thisStmt ? thisStmt : _clampMonthDate(now.getFullYear(), now.getMonth() + 1, stmtDay);
        }
        if (stmtDate && stmtDate <= cutoff) {
          const stmtISO = stmtDate.getFullYear() + '-' + String(stmtDate.getMonth() + 1).padStart(2, '0') + '-' + String(stmtDate.getDate()).padStart(2, '0');
          if (!(c.last_statement_closed_at && c.last_statement_closed_at >= stmtISO)) {
            list.push({
              id: 'cc_stmt_' + (c.id || cardTitle),
              cardId: c.id || '',
              type: 'Card Statement',
              title: cardTitle + ' Statement Date',
              amount: brk.unbilledSpend || 0,
              dueDate: stmtDate.toISOString(),
              icon: '📄',
              raw: c
            });
          }
        }
      }
    }

    const _parseDueDate = (v) => {
      if (!v) return null;
      const s = String(v);
      const d = s.includes('T') ? new Date(s) : new Date(s.slice(0, 10) + 'T00:00:00');
      return isNaN(d.getTime()) ? null : d;
    };

    // 2. Reminders (unified completed || paid schema; dedupe rem_cc_* synced cards)
    const reminders = (window.state && Array.isArray(window.state.reminders)) ? window.state.reminders : [];
    for (const r of reminders) {
      const rId = String(r.id || '');
      if (rId.startsWith('rem_cc_') && (coveredCardIds.has(String(r.cardId || '')) || rId.startsWith('rem_cc_stmt_') || rId.startsWith('rem_cc_cibil_'))) {
        continue;
      }
      if (!(r.completed || r.paid) && r.dueDate) {
        const d = _parseDueDate(r.dueDate);
        if (d && d <= cutoff) {
          list.push({
            id: 'rem_' + r.id,
            type: r.tag || 'Bill / Utility',
            title: r.title || 'Bill Payment',
            amount: parseFloat(r.amount) || 0,
            dueDate: d.toISOString(),
            icon: '🔔',
            raw: r
          });
        }
      }
    }

    // 3. Personal & Formal EMI Loans
    const loans = (window.state && Array.isArray(window.state.loans)) ? window.state.loans : [];
    for (const l of loans) {
      if (l.type !== 'taken' || l.collected) continue;
      const dueStr = l.nextDueDate || l.dueDate;
      if (!dueStr) continue;
      let amt = parseFloat(l.emiAmount) || parseFloat(l.pendingAmount) || parseFloat(l.amount) || 0;
      if (typeof window.getLoanFinancialDetails === 'function') {
        const fin = window.getLoanFinancialDetails(l);
        if (fin.isSettled || fin.totalBalance <= 0) continue;
        amt = fin.totalBalance;
      }
      if (amt <= 0) continue;
      const d = _parseDueDate(dueStr);
      if (d && d <= cutoff) {
        list.push({
          id: 'loan_' + l.id,
          type: 'Loan / IOU',
          title: (l.person || l.borrower || 'Personal Loan') + ' Due',
          amount: amt,
          dueDate: d.toISOString(),
          icon: '🤝',
          raw: l
        });
      }
    }

    const emiLoans = (window.state && Array.isArray(window.state.emi_loans)) ? window.state.emi_loans : [];
    for (const el of emiLoans) {
      const rem = parseFloat(el.outstanding ?? el.remainingAmount ?? el.pendingAmount ?? 0);
      const dueStr = el.nextDueDate || el.dueDate;
      if (rem > 0 && dueStr) {
        const d = _parseDueDate(dueStr);
        if (d && d <= cutoff) {
          list.push({
            id: 'emi_' + el.id,
            type: 'Loan EMI',
            title: (el.name || 'EMI Loan') + ' EMI',
            amount: parseFloat(el.monthlyEmi || el.emiAmount || el.emi || rem) || 0,
            dueDate: d.toISOString(),
            icon: '🏦',
            raw: el
          });
        }
      }
    }

    // Sort chronologically
    list.sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate));
    return list;
  }

  async function settleDue(id) {
    const dues = getUpcomingDues(60);
    const item = dues.find(d => d.id === id);
    if (!item) return;

    // Statement date milestones open confirm/close modal directly
    if (item.type === 'Card Statement' && item.raw) {
      if (window.LM_CreditCardsUI && typeof window.LM_CreditCardsUI.openCloseStatementModal === 'function') {
        window.LM_CreditCardsUI.openCloseStatementModal(item.raw.id);
      } else if (typeof showPage === 'function') {
        showPage('credit-cards');
      }
      return;
    }

    const isCardItem = item.type === 'Credit Card' || (item.id && String(item.id).startsWith('rem_rem_cc_'));
    const confirmMsg = `Mark "${item.title}" for ₹${item.amount.toLocaleString('en-IN')} as Paid and create transaction?`;
    const confirmed = window.LM_Dialog?.confirm
      ? await window.LM_Dialog.confirm(confirmMsg, { title: 'Confirm Due Payment', confirmText: 'Mark Paid & Log' })
      : confirm(confirmMsg);
    if (!confirmed) return;

    try {
      const todayISO = (window.DateUtils && typeof window.DateUtils.todayISO === 'function')
        ? window.DateUtils.todayISO()
        : (new Date().getFullYear() + '-' + String(new Date().getMonth() + 1).padStart(2, '0') + '-' + String(new Date().getDate()).padStart(2, '0'));

      // Credit cards settle cleanly through CreditCardsService (updates statement_due, payment_history & logs interlinked tx)
      if (isCardItem) {
        const cardId = item.cardId || item.raw?.cardId || item.raw?.id || String(item.id).replace(/^rem_rem_cc_/, '').replace(/^cc_/, '');
        if (window.LM_CreditCardsService && typeof window.LM_CreditCardsService.payCardBill === 'function' && cardId) {
          await window.LM_CreditCardsService.payCardBill({
            cardId: cardId,
            amount: item.amount,
            paymentDate: todayISO,
            accountId: (window.state?.dropdowns?.accounts?.[0]) || 'Bank',
            recordAsTransaction: true
          });
          if (window.LM_Bus) LM_Bus.emit('lm:data:changed', { store: 'transactions' });
          if (typeof renderAll === 'function') renderAll();
          renderTimeline();
          return;
        }
      }

      // 1. Create Transaction for non-card items
      const newTx = {
        id: 'tx_due_' + Date.now(),
        title: item.title,
        amount: item.amount,
        type: 'out',
        category: item.type === 'Credit Card' ? 'Credit Card' : (item.type === 'Loan EMI' ? 'Loan / EMI' : 'Utilities'),
        mode: item.type === 'Credit Card' ? 'Bank Transfer' : 'UPI',
        date: todayISO,
        notes: `Paid via Unified Dues Timeline (${item.type})`
      };

      if (typeof window.put === 'function') {
        await window.put('transactions', newTx);
      }
      if (window.state && Array.isArray(window.state.transactions)) {
        window.state.transactions.unshift(newTx);
      }

      // 2. Mark Reminder paid (sync both paid & completed flags)
      if ((item.id && String(item.id).startsWith('rem_')) && item.raw) {
        item.raw.paid = true;
        item.raw.completed = true;
        item.raw.completedAt = new Date().toISOString();
        if (typeof window.put === 'function') await window.put('reminders', item.raw);
        if (typeof window.syncRemindersToNative === 'function') window.syncRemindersToNative();
      }

      if (typeof showToast === 'function') {
        showToast(`✅ "${item.title}" marked as paid & transaction logged!`, 'success');
      }

      if (window.LM_Bus) {
        LM_Bus.emit('lm:data:changed', { store: 'transactions' });
      }

      if (typeof renderAll === 'function') renderAll();
      renderTimeline();
    } catch (e) {
      if (typeof showToast === 'function') showToast('❌ Settle failed: ' + e.message, 'error');
    }
  }

  function renderTimeline(containerId = 'duesTimelineContainer') {
    let wrap = document.getElementById(containerId);
    if (!wrap) return;

    const dues = getUpcomingDues(21);
    if (!dues.length) {
      wrap.innerHTML = `
        <div style="padding:18px;text-align:center;color:var(--text-3,#94a3b8);font-size:12px;">
          🎉 No pending dues or bill commitments in the next 21 days!
        </div>
      `;
      return;
    }

    const _esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const todayMidnight = new Date();
    todayMidnight.setHours(0, 0, 0, 0);

    const html = dues.map(d => {
      const dateObj = new Date(d.dueDate);
      const dueMidnight = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate());
      const dateStr = dateObj.toLocaleDateString([], { month: 'short', day: 'numeric' });
      const isOverdue = dueMidnight < todayMidnight;
      return `
        <div style="display:flex;align-items:center;justify-content:space-between;padding:10px 14px;border-bottom:1px solid var(--border2,rgba(255,255,255,0.06));gap:10px;">
          <div style="display:flex;align-items:center;gap:10px;">
            <div style="font-size:18px;">${d.icon}</div>
            <div>
              <div style="font-size:13px;font-weight:600;color:var(--text,#f8fafc);">${_esc(d.title)}</div>
              <div style="font-size:11px;color:${isOverdue ? '#fb7185' : 'var(--text-3,#94a3b8)'};">
                ${isOverdue ? '⚠️ Overdue since ' : 'Due on '}${dateStr}
              </div>
            </div>
          </div>
          <div style="display:flex;align-items:center;gap:12px;">
            <div style="font-size:14px;font-weight:700;color:var(--text,#f8fafc);">${d.amount > 0 ? '₹' + Math.round(d.amount).toLocaleString('en-IN') : (d.type === 'Card Statement' ? 'Cycle Close' : '₹0')}</div>
            <button type="button" class="btn-submit" onclick="window.LM_UnifiedDues.settle('${_esc(d.id)}')" style="padding:5px 10px;font-size:11px;border-radius:8px;background:${d.type === 'Card Statement' ? 'rgba(56,189,248,0.15)' : 'rgba(16,185,129,0.15)'};color:${d.type === 'Card Statement' ? '#38bdf8' : '#10b981'};border:1px solid ${d.type === 'Card Statement' ? 'rgba(56,189,248,0.3)' : 'rgba(16,185,129,0.3)'};cursor:pointer;font-weight:600;">
              ${d.type === 'Card Statement' ? 'Confirm Bill' : 'Pay Now'}
            </button>
          </div>
        </div>
      `;
    }).join('');

    wrap.innerHTML = html;
  }

  window.LM_UnifiedDues = {
    getUpcomingDues,
    settle: settleDue,
    render: renderTimeline
  };
  window.LM_UnifiedDuesTimeline = window.LM_UnifiedDues;

  if (window.LM_Bus) {
    LM_Bus.on('lm:data:changed', function () {
      setTimeout(renderTimeline, 500);
    });
  }

})();
