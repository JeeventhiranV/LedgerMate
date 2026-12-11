/**
 * LedgerMate – UnifiedDuesTimeline.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Unified Upcoming Dues & Financial Commitments Timeline.
 * Aggregates credit card bills, loan EMIs, and utility reminders with 1-tap payment logging.
 * ─────────────────────────────────────────────────────────────────────────────
 */

(function () {
  'use strict';

  function getUpcomingDues(daysAhead = 30) {
    const list = [];
    const now = new Date();
    const cutoff = new Date(now.getTime() + daysAhead * 24 * 60 * 60 * 1000);

    // 1. Credit Cards Statement Dues (prefer live state.credit_cards, fallback to service)
    const stateCards = (window.state && Array.isArray(window.state.credit_cards) && window.state.credit_cards.length > 0)
      ? window.state.credit_cards
      : null;
    const cards = stateCards
      || ((window.LM_CreditCardsService && typeof window.LM_CreditCardsService.getAllCards === 'function')
        ? window.LM_CreditCardsService.getAllCards()
        : (Array.isArray(window.state?.creditCards) ? window.state.creditCards : []));
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    for (const c of cards) {
      if (c && c.is_active === false) continue;
      const dueAmt = parseFloat(c.current_due) || parseFloat(c.statementDue) || parseFloat(c.currentBalance) || 0;
      if (dueAmt > 0) {
        let dueDate = null;
        if (c.paymentDueDate) {
          dueDate = new Date(c.paymentDueDate);
        } else {
          // Estimate due date based on due_day / dueDay
          const dueDay = parseInt(c.due_day || c.dueDay || c.dueDate || 5, 10);
          dueDate = new Date(now.getFullYear(), now.getMonth(), dueDay);
          if (dueDate < todayStart) {
            dueDate = new Date(now.getFullYear(), now.getMonth() + 1, dueDay);
          }
        }
        const cardTitle = ((c.bank_name ? c.bank_name + ' ' : '') + (c.card_name || c.name || 'Credit Card')).trim();
        if (dueDate <= cutoff) {
          list.push({
            id: 'cc_' + (c.id || cardTitle),
            type: 'Credit Card',
            title: cardTitle + ' Bill Due',
            amount: dueAmt,
            dueDate: dueDate.toISOString(),
            icon: '💳',
            raw: c
          });
        }
      }
    }

    const _parseDueDate = (v) => {
      if (!v) return null;
      const s = String(v);
      const d = s.includes('T') ? new Date(s) : new Date(s.slice(0, 10) + 'T00:00:00');
      return isNaN(d.getTime()) ? null : d;
    };

    // 2. Reminders (unified completed || paid schema)
    const reminders = (window.state && Array.isArray(window.state.reminders)) ? window.state.reminders : [];
    for (const r of reminders) {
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

    const confirmMsg = `Mark "${item.title}" for ₹${item.amount.toLocaleString('en-IN')} as Paid and create transaction?`;
    const confirmed = window.LM_Dialog?.confirm
      ? await window.LM_Dialog.confirm(confirmMsg, { title: 'Confirm Due Payment', confirmText: 'Mark Paid & Log' })
      : confirm(confirmMsg);
    if (!confirmed) return;

    try {
      // 1. Create Transaction
      const newTx = {
        id: 'tx_due_' + Date.now(),
        title: item.title,
        amount: item.amount,
        type: 'out',
        category: item.type === 'Credit Card' ? 'Credit Card' : (item.type === 'Loan EMI' ? 'Loan / EMI' : 'Utilities'),
        mode: item.type === 'Credit Card' ? 'Bank Transfer' : 'UPI',
        date: (window.DateUtils && typeof window.DateUtils.todayISO === 'function')
          ? window.DateUtils.todayISO()
          : (new Date().getFullYear() + '-' + String(new Date().getMonth() + 1).padStart(2, '0') + '-' + String(new Date().getDate()).padStart(2, '0')),
        notes: `Paid via Unified Dues Timeline (${item.type})`
      };

      if (typeof window.put === 'function') {
        await window.put('transactions', newTx);
      }
      if (window.state && Array.isArray(window.state.transactions)) {
        window.state.transactions.unshift(newTx);
      }

      // 2. Mark Reminder / Card paid (sync both paid & completed flags)
      if ((item.id && String(item.id).startsWith('rem_')) && item.raw) {
        item.raw.paid = true;
        item.raw.completed = true;
        item.raw.completedAt = new Date().toISOString();
        if (typeof window.put === 'function') await window.put('reminders', item.raw);
        if (typeof window.syncRemindersToNative === 'function') window.syncRemindersToNative();
      } else if (item.type === 'Credit Card' && item.raw) {
        if (window.LM_CreditCardsService && typeof window.LM_CreditCardsService.payCardBill === 'function') {
          await window.LM_CreditCardsService.payCardBill({
            cardId: item.raw.id,
            amount: item.amount,
            paymentDate: (window.DateUtils && typeof window.DateUtils.todayISO === 'function')
              ? window.DateUtils.todayISO()
              : (new Date().getFullYear() + '-' + String(new Date().getMonth() + 1).padStart(2, '0') + '-' + String(new Date().getDate()).padStart(2, '0')),
            accountId: 'Bank',
            recordAsTransaction: false
          });
        }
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
            <div style="font-size:14px;font-weight:700;color:var(--text,#f8fafc);">₹${Math.round(d.amount).toLocaleString('en-IN')}</div>
            <button type="button" class="btn-submit" onclick="window.LM_UnifiedDues.settle('${_esc(d.id)}')" style="padding:5px 10px;font-size:11px;border-radius:8px;background:rgba(16,185,129,0.15);color:#10b981;border:1px solid rgba(16,185,129,0.3);cursor:pointer;font-weight:600;">
              Pay Now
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
