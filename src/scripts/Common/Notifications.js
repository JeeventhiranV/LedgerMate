/* ─────────────────────────────────────────────────────────────────────────────
   LedgerMate – Enterprise Notification & Reminder Command Center
   Features:
   - Unified Cross-Module Alert Feed (Reminders, Credit Cards, Loans/EMIs,
     Budgets, Vehicles, Business/Khata & Subscriptions)
   - Segmented Views: Actionable Inbox, Upcoming (30d), Completed, Preferences
   - Smart Lead-Time & Exact-Time Scheduling (respects time + leadMinutes + quietHours)
   - Flexible Snooze Presets (+1h, +3h, Tomorrow 9 AM, +3d, +7d) synced to Native
   - 1-Tap Pay & Complete Reminder (logs transaction, marks done, advances recurring)
   - Quick Templates & Deep-Link Route Picker inside Reminder Manager
   - Timezone-Safe Local Date Math (no UTC off-by-1 day shifts)
   - Non-Blocking Branded Confirmations (LM_Dialog) & XSS Escaping
   - Offline Android AlarmManager/WorkManager + Desktop/iOS Web Push Sync
   ───────────────────────────────────────────────────────────────────────────── */

(function () {
  if (!window.state) window.state = {};
  if (!Array.isArray(state.reminders)) state.reminders = [];

  const PREFS_LS_KEY = 'lm_notif_prefs_v1';
  const DEFAULT_PREFS = {
    quietStart: 22, // 10 PM
    quietEnd: 7,    // 7 AM
    urgentBypassQuiet: true,
    defaultLeadMinutes: 15,
    categories: {
      reminder: true,
      creditCard: true,
      loan: true,
      budget: true,
      vehicle: true,
      business: true,
      subscription: true,
      study: true
    }
  };

  let _activeTab = 'inbox'; // 'inbox' | 'upcoming' | 'done' | 'prefs'

  // --- Shared Local Helpers ---
  function _esc(s) {
    if (typeof escapeHtml === 'function') return escapeHtml(s);
    if (typeof escapeHTML === 'function') return escapeHTML(s);
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function _fmtMoney(n) {
    if (typeof fmtINR === 'function') return fmtINR(n);
    return '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');
  }

  function _todayISO() {
    if (typeof DateUtils !== 'undefined' && typeof DateUtils.todayISO === 'function') {
      return DateUtils.todayISO();
    }
    const d = new Date();
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function _toLocalYMD(dateObj) {
    const pad = n => String(n).padStart(2, '0');
    return `${dateObj.getFullYear()}-${pad(dateObj.getMonth() + 1)}-${pad(dateObj.getDate())}`;
  }

  function _toLocalHM(dateObj) {
    const pad = n => String(n).padStart(2, '0');
    return `${pad(dateObj.getHours())}:${pad(dateObj.getMinutes())}`;
  }

  function parseDateTime(dateStr, timeStr) {
    if (!dateStr) return null;
    const clean = String(dateStr).slice(0, 10);
    const parts = clean.split('-').map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) {
      const parsed = new Date(dateStr);
      return isNaN(parsed.getTime()) ? null : parsed;
    }
    const [h, m] = (timeStr && /^\d{1,2}:\d{2}/.test(timeStr))
      ? timeStr.split(':').map(Number)
      : [23, 59];
    const d = new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1, h || 0, m || 0, 0, 0);
    return isNaN(d.getTime()) ? null : d;
  }

  function getNotifPrefs() {
    const base = JSON.parse(JSON.stringify(DEFAULT_PREFS));
    try {
      const storedState = state.settings?.notifPrefs;
      if (storedState && typeof storedState === 'object') {
        Object.assign(base, storedState, {
          categories: Object.assign({}, base.categories, storedState.categories || {})
        });
        return base;
      }
      const raw = localStorage.getItem(PREFS_LS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        Object.assign(base, parsed, {
          categories: Object.assign({}, base.categories, parsed.categories || {})
        });
      }
    } catch (e) {}
    return base;
  }

  async function saveNotifPrefs(nextPrefs) {
    const merged = Object.assign({}, getNotifPrefs(), nextPrefs || {});
    try {
      localStorage.setItem(PREFS_LS_KEY, JSON.stringify(merged));
    } catch (e) {}
    state.settings = state.settings || {};
    state.settings.notifPrefs = merged;
    if (typeof window.settings === 'object' && window.settings !== null) {
      window.settings.notifPrefs = merged;
    }
    if (typeof saveSettings === 'function') {
      try { await saveSettings(); } catch (e) {}
    } else if (typeof put === 'function' && window.db) {
      try { await put('settings', { key: 'meta', value: state.settings }); } catch (e) {}
    }
    window.LM_CloudSync?.schedulePush?.('notif-prefs');
    return merged;
  }

  function _resolveReminderRoute(r) {
    if (!r) return './?route=notifications';
    if (r.route) return r.route;
    if (r.cardId) return './?route=credit-cards&id=' + encodeURIComponent(r.cardId) + '#page-credit-cards';
    if (r.vehicleId) return './?route=vehicles&id=' + encodeURIComponent(r.vehicleId) + '#page-vehicles';
    if (r.loanId) return './?route=loans&id=' + encodeURIComponent(r.loanId) + '#page-loans';
    if ((r.tag || '').toLowerCase() === 'credit card') return './#page-credit-cards';
    if ((r.tag || '').toLowerCase() === 'loan') return './?route=loans#page-loans';
    if ((r.tag || '').toLowerCase() === 'vehicle') return './?route=vehicles#page-vehicles';
    if ((r.tag || '').toLowerCase() === 'business' || (r.tag || '').toLowerCase() === 'khata') return './?route=business#page-business';
    if (r.id) return './?route=notifications&id=' + encodeURIComponent(r.id);
    return './?route=notifications';
  }

  // ========== UNIFIED CROSS-MODULE FEED AGGREGATOR ==========
  function buildUnifiedAlertItems() {
    const prefs = getNotifPrefs();
    const cats = prefs.categories || {};
    const now = new Date();
    const todayStr = _todayISO();
    const todayMidnight = parseDateTime(todayStr, '00:00');
    const items = [];
    const seenIds = new Set();

    // 1. Custom Reminders (and linked module reminders stored in state.reminders)
    (state.reminders || []).forEach(r => {
      if (!r || typeof r !== 'object') return;
      const tagLower = String(r.tag || 'reminder').toLowerCase();
      const moduleType =
        (tagLower === 'credit card' || r.cardId || String(r.id || '').startsWith('rem_cc_')) ? 'credit card' :
        (tagLower === 'vehicle' || r.vehicleId || String(r.id || '').startsWith('rem_veh_')) ? 'vehicle' :
        (tagLower === 'loan' || tagLower.includes('emi')) ? 'loan' :
        (tagLower === 'business' || tagLower === 'khata') ? 'business' :
        (tagLower === 'subscription') ? 'subscription' :
        'reminder';

      const dueDt = r.dueDate ? parseDateTime(r.dueDate, r.time || '23:59') : null;
      const dueDayStr = r.dueDate ? String(r.dueDate).slice(0, 10) : '';
      const completed = Boolean(r.completed || r.paid);
      const isOverdue = !completed && Boolean(dueDt && dueDt < now);
      const isDueToday = !completed && Boolean(dueDayStr && dueDayStr === todayStr);
      const leadMs = Math.max(0, Number(r.leadMinutes || 0)) * 60000;
      const inLeadWindow = !completed && dueDt && (now.getTime() >= (dueDt.getTime() - leadMs)) && dueDt >= now;
      const diffDays = (dueDayStr && todayMidnight)
        ? Math.round((parseDateTime(dueDayStr, '00:00') - todayMidnight) / 86400000)
        : 999;

      const cardId = r.cardId || (String(r.id || '').startsWith('rem_cc_') ? String(r.id).replace('rem_cc_', '') : '');
      const vehicleId = r.vehicleId || (String(r.id || '').startsWith('rem_veh_') ? String(r.id) : '');
      if (cardId) seenIds.add('cc:' + cardId);

      items.push({
        kind: 'reminder',
        moduleType,
        id: r.id,
        title: r.title || 'Reminder',
        tag: r.tag || 'Reminder',
        category: r.category || '',
        note: r.note || '',
        amount: Number(r.amount || 0) || 0,
        account: r.account || '',
        dueDate: dueDayStr,
        time: r.time || '',
        leadMinutes: Number(r.leadMinutes || 0) || 0,
        recurrence: r.recurrence || 'none',
        priority: r.priority || (isOverdue ? 'high' : 'medium'),
        completed,
        isOverdue,
        isDueToday,
        isUrgent: isOverdue || isDueToday || inLeadWindow || (r.priority === 'high' && diffDays <= 1),
        diffDays,
        sortTs: dueDt ? dueDt.getTime() : Number.MAX_SAFE_INTEGER,
        route: _resolveReminderRoute(r),
        cardId,
        vehicleId,
        lastSeen: r.lastSeen || null,
        raw: r
      });
    });

    // 2. Credit Cards (live dues not already tracked via linked reminder)
    if (cats.creditCard !== false) {
      const cards = window.LM_CreditCardsService?.getAllCards?.()
        || (Array.isArray(state.credit_cards) ? state.credit_cards : []);
      cards.forEach(c => {
        if (!c || c.is_active === false) return;
        const bal = Number(c.current_due ?? c.statementDue ?? c.currentBalance ?? 0);
        if (bal <= 0 || seenIds.has('cc:' + c.id)) return;
        const dueInfo = window.LM_CreditCardsService?.getDueCountdown?.(c) || {};
        const dueDate = (dueInfo.nextDueDate && dueInfo.nextDueDate !== 'N/A' && dueInfo.nextDueDate !== 'Cleared')
          ? String(dueInfo.nextDueDate).slice(0, 10)
          : '';
        if (!dueDate) return;
        const diffDays = typeof dueInfo.daysUntilDue === 'number'
          ? dueInfo.daysUntilDue
          : Math.round((parseDateTime(dueDate, '00:00') - todayMidnight) / 86400000);
        if (diffDays > 10) return;

        const isOverdue = diffDays < 0;
        const isDueToday = diffDays === 0;
        items.push({
          kind: 'virtual',
          moduleType: 'credit card',
          id: 'virt_cc_' + c.id,
          entityId: c.id,
          title: `${c.bank_name ? c.bank_name + ' ' : ''}${c.card_name || 'Credit Card'} Bill`,
          tag: 'Credit Card',
          category: 'Bill Due',
          note: isOverdue ? `${Math.abs(diffDays)}d overdue!` : isDueToday ? 'Due TODAY' : `Due in ${diffDays}d`,
          amount: bal,
          dueDate,
          time: '',
          priority: (isOverdue || diffDays <= 2) ? 'high' : 'medium',
          completed: false,
          isOverdue,
          isDueToday,
          isUrgent: isOverdue || diffDays <= 3,
          diffDays,
          sortTs: parseDateTime(dueDate, '09:00')?.getTime() || Date.now(),
          route: './?route=credit-cards&id=' + encodeURIComponent(c.id || '') + '&act=pay#page-credit-cards',
          cardId: c.id || ''
        });
      });
    }

    // 3. Personal Loans & Bank EMIs
    if (cats.loan !== false) {
      (state.loans || []).forEach(loan => {
        if (!loan || loan.collected || loan.status === 'settled' || !loan.dueDate) return;
        let bal = Number(loan.amount || loan.principal || 0);
        if (typeof window.getLoanFinancialDetails === 'function') {
          const fin = window.getLoanFinancialDetails(loan);
          if (fin.isSettled || fin.totalBalance <= 0) return;
          bal = fin.totalBalance;
        }
        const dueDate = String(loan.dueDate).slice(0, 10);
        const diffDays = Math.round((parseDateTime(dueDate, '00:00') - todayMidnight) / 86400000);
        if (diffDays > 7) return;
        const isOverdue = diffDays < 0;
        const isDueToday = diffDays === 0;
        const dir = loan.type === 'given' ? 'Collect from' : 'Repay to';
        items.push({
          kind: 'virtual',
          moduleType: 'loan',
          id: 'virt_loan_' + (loan.id || loan.person),
          title: `${dir} ${loan.person || loan.personName || 'Contact'}`,
          tag: 'Loan',
          category: loan.type === 'given' ? 'Receivable' : 'Payable',
          note: isOverdue ? `${Math.abs(diffDays)}d overdue` : isDueToday ? 'Due TODAY' : `Due in ${diffDays}d`,
          amount: bal,
          dueDate,
          time: '',
          priority: (isOverdue || diffDays <= 1) ? 'high' : 'medium',
          completed: false,
          isOverdue,
          isDueToday,
          isUrgent: isOverdue || diffDays <= 3,
          diffDays,
          sortTs: parseDateTime(dueDate, '09:00')?.getTime() || Date.now(),
          route: './?route=loans&id=' + encodeURIComponent(loan.id || '') + '&tab=personal#page-loans'
        });
      });

      (state.emi_loans || []).forEach(emi => {
        if (!emi) return;
        const rem = Number(emi.outstanding ?? emi.remainingAmount ?? emi.pendingAmount ?? 0);
        const dueDate = String(emi.nextDueDate || emi.dueDate || '').slice(0, 10);
        if (rem <= 0 || !dueDate) return;
        const diffDays = Math.round((parseDateTime(dueDate, '00:00') - todayMidnight) / 86400000);
        if (diffDays > 7) return;
        const isOverdue = diffDays < 0;
        const isDueToday = diffDays === 0;
        items.push({
          kind: 'virtual',
          moduleType: 'loan',
          id: 'virt_emi_' + (emi.id || emi.name),
          title: `${emi.name || 'EMI Loan'} Installment`,
          tag: 'EMI',
          category: emi.lender || 'Loan EMI',
          note: isOverdue ? `${Math.abs(diffDays)}d overdue` : isDueToday ? 'Due TODAY' : `Due in ${diffDays}d`,
          amount: Number(emi.monthlyEmi ?? emi.emiAmount ?? emi.emi ?? 0) || 0,
          dueDate,
          time: '',
          priority: (isOverdue || diffDays <= 2) ? 'high' : 'medium',
          completed: false,
          isOverdue,
          isDueToday,
          isUrgent: isOverdue || diffDays <= 3,
          diffDays,
          sortTs: parseDateTime(dueDate, '09:00')?.getTime() || Date.now(),
          route: './?route=loans&id=' + encodeURIComponent(emi.id || '') + '&tab=emi#page-loans'
        });
      });
    }

    // 4. Budget Alerts (>= 85% monthly spend)
    if (cats.budget !== false) {
      const currentMonth = todayStr.slice(0, 7);
      const budgets = Array.isArray(state.budgets) ? state.budgets.filter(b => b && b.month === currentMonth) : [];
      budgets.forEach(b => {
        const limit = Number(b.limit ?? b.amount ?? 0);
        if (limit <= 0) return;
        const spent = (state.transactions || [])
          .filter(t => (t.type === 'out' || t.type === 'expense') && t.date && String(t.date).startsWith(currentMonth) && t.category === b.category)
          .reduce((s, t) => s + (Number(t.amount) || 0), 0);
        const pct = Math.round((spent / limit) * 100);
        if (pct < 85) return;
        const exceeded = pct >= 100;
        items.push({
          kind: 'virtual',
          moduleType: 'budget',
          id: 'virt_bgt_' + (b.category || 'gen') + '_' + currentMonth,
          title: `${exceeded ? 'Budget Exceeded' : 'Budget Warning'}: ${b.category}`,
          tag: 'Budget',
          category: `${pct}% used`,
          note: `Spent ${_fmtMoney(spent)} of ${_fmtMoney(limit)} monthly cap`,
          amount: spent,
          dueDate: todayStr,
          time: '',
          priority: exceeded ? 'high' : 'medium',
          completed: false,
          isOverdue: exceeded,
          isDueToday: !exceeded,
          isUrgent: true,
          diffDays: exceeded ? -1 : 0,
          sortTs: now.getTime(),
          route: './?route=budgets&category=' + encodeURIComponent(b.category || '')
        });
      });
    }

    // 5. Business Khata Payables / Receivables
    if (cats.business !== false && Array.isArray(state.business_transactions)) {
      state.business_transactions.forEach(bt => {
        if (!bt || bt.status === 'settled' || !bt.dueDate) return;
        const dueDate = String(bt.dueDate).slice(0, 10);
        const diffDays = Math.round((parseDateTime(dueDate, '00:00') - todayMidnight) / 86400000);
        if (diffDays > 7) return;
        const isOverdue = diffDays < 0;
        items.push({
          kind: 'virtual',
          moduleType: 'business',
          id: 'virt_khata_' + (bt.id || dueDate),
          title: `${bt.type === 'credit' ? 'Khata Receivable' : 'Khata Payable'}: ${bt.partyName || 'Party'}`,
          tag: 'Khata',
          category: 'Business',
          note: bt.note || (isOverdue ? `${Math.abs(diffDays)}d overdue` : `Due in ${diffDays}d`),
          amount: Number(bt.amount || 0) || 0,
          dueDate,
          time: '',
          priority: (isOverdue || diffDays <= 1) ? 'high' : 'medium',
          completed: false,
          isOverdue,
          isDueToday: diffDays === 0,
          isUrgent: isOverdue || diffDays <= 2,
          diffDays,
          sortTs: parseDateTime(dueDate, '09:30')?.getTime() || Date.now(),
          route: './?route=business&tab=khata#page-business'
        });
      });
    }

    // 6. Subscriptions (due within 7 days)
    if (cats.subscription !== false && Array.isArray(state.subscriptions)) {
      state.subscriptions.forEach(sub => {
        if (!sub || sub.active === false) return;
        const dueDate = String(sub.nextBillingDate || sub.dueDate || '').slice(0, 10);
        if (!dueDate) return;
        const diffDays = Math.round((parseDateTime(dueDate, '00:00') - todayMidnight) / 86400000);
        if (diffDays > 7 || diffDays < -3) return;
        items.push({
          kind: 'virtual',
          moduleType: 'subscription',
          id: 'virt_sub_' + (sub.id || sub.name),
          title: `${sub.name || 'Subscription'} Renewal`,
          tag: 'Subscription',
          category: sub.cycle || 'Recurring',
          note: diffDays === 0 ? 'Renews TODAY' : diffDays < 0 ? `${Math.abs(diffDays)}d past renewal` : `Renews in ${diffDays}d`,
          amount: Number(sub.amount || 0) || 0,
          dueDate,
          time: '',
          priority: diffDays <= 1 ? 'high' : 'low',
          completed: false,
          isOverdue: diffDays < 0,
          isDueToday: diffDays === 0,
          isUrgent: diffDays <= 1,
          diffDays,
          sortTs: parseDateTime(dueDate, '09:00')?.getTime() || Date.now(),
          route: './?route=subscriptions#page-subscriptions'
        });
      });
    }

    // 7. Vehicles (Insurance / PUC / Service within 14d)
    if (cats.vehicle !== false && Array.isArray(state.vehicles)) {
      state.vehicles.forEach(v => {
        if (!v) return;
        const baseName = [v.make, v.model].filter(Boolean).join(' ') || v.name || 'Vehicle';
        [
          { field: v.insuranceExpiry, label: 'Insurance Expiry', idSuffix: 'ins' },
          { field: v.pucExpiry, label: 'PUC Renewal', idSuffix: 'puc' },
          { field: v.nextServiceDate, label: 'Periodic Service', idSuffix: 'srv' }
        ].forEach(check => {
          if (!check.field) return;
          const dueDate = String(check.field).slice(0, 10);
          const diffDays = Math.round((parseDateTime(dueDate, '00:00') - todayMidnight) / 86400000);
          if (diffDays > 14 || diffDays < -14) return;
          items.push({
            kind: 'virtual',
            moduleType: 'vehicle',
            id: `virt_veh_${check.idSuffix}_${v.id || baseName}`,
            title: `${baseName}: ${check.label}`,
            tag: 'Vehicle',
            category: 'Maintenance',
            note: diffDays < 0 ? `${Math.abs(diffDays)}d overdue` : diffDays === 0 ? 'Due TODAY' : `Due in ${diffDays}d`,
            amount: 0,
            dueDate,
            time: '',
            priority: diffDays <= 3 ? 'high' : 'medium',
            completed: false,
            isOverdue: diffDays < 0,
            isDueToday: diffDays === 0,
            isUrgent: diffDays <= 3,
            diffDays,
            sortTs: parseDateTime(dueDate, '09:00')?.getTime() || Date.now(),
            route: './?route=vehicles&id=' + encodeURIComponent(v.id || '') + '#page-vehicles',
            vehicleId: v.id || ''
          });
        });
      });
    }

    items.sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
      return a.sortTs - b.sortTs;
    });

    return items;
  }

  // Update badge count with actionable count (not noisy months-away items)
  function updateNotifCountBadge() {
    const el = document.getElementById('notifCount');
    if (!el) return;
    const allItems = buildUnifiedAlertItems();
    const urgentCount = allItems.filter(it => !it.completed && it.isUrgent).length;
    el.textContent = urgentCount;
    el.style.display = urgentCount > 0 ? '' : 'none';
  }

  function _navigateAlertItem(item) {
    if (!item || !item.route) return;
    if (window.LM_DeepLink && typeof window.LM_DeepLink.navigate === 'function') {
      window.LM_DeepLink.navigate(item.route);
    } else if (item.cardId && window.LM_CreditCardsUI) {
      window.LM_CreditCardsUI.showPayBillModal(item.cardId);
    } else if (typeof window.showPage === 'function') {
      const m = String(item.route).match(/#page-([a-z0-9-]+)/i);
      if (m && m[1]) window.showPage(m[1]);
    }
  }

  function _renderPreferencesPane(listEl) {
    const prefs = getNotifPrefs();
    const hours = Array.from({ length: 24 }, (_, h) => {
      const lbl = `${String(h).padStart(2, '0')}:00`;
      return `<option value="${h}">${lbl}</option>`;
    }).join('');

    listEl.innerHTML = `
      <div class="notif-pref-card">
        <div style="font-weight:800;font-size:13px;color:var(--text);">🌙 Quiet Hours (Do Not Disturb)</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <div>
            <label style="font-size:11px;color:var(--text-3);display:block;margin-bottom:4px;">Silence From</label>
            <select id="npQuietStart" class="notif-select" style="width:100%;">${hours}</select>
          </div>
          <div>
            <label style="font-size:11px;color:var(--text-3);display:block;margin-bottom:4px;">Resume At</label>
            <select id="npQuietEnd" class="notif-select" style="width:100%;">${hours}</select>
          </div>
        </div>
        <label style="display:flex;align-items:center;gap:8px;cursor:pointer;color:var(--text-2);">
          <input type="checkbox" id="npUrgentBypass" ${prefs.urgentBypassQuiet ? 'checked' : ''} style="accent-color:var(--teal);" />
          Allow Overdue &amp; Exact-Time Alarms during Quiet Hours
        </label>
      </div>

      <div class="notif-pref-card" style="margin-top:8px;">
        <div style="font-weight:800;font-size:13px;color:var(--text);">⏰ Default Alert Lead Time</div>
        <select id="npLeadMin" class="notif-select" style="width:100%;">
          <option value="0" ${prefs.defaultLeadMinutes === 0 ? 'selected' : ''}>On time (exact minute)</option>
          <option value="15" ${prefs.defaultLeadMinutes === 15 ? 'selected' : ''}>15 minutes before due</option>
          <option value="60" ${prefs.defaultLeadMinutes === 60 ? 'selected' : ''}>1 hour before due</option>
          <option value="1440" ${prefs.defaultLeadMinutes === 1440 ? 'selected' : ''}>1 day before due</option>
        </select>
      </div>

      <div class="notif-pref-card" style="margin-top:8px;">
        <div style="font-weight:800;font-size:13px;color:var(--text);">📡 Alert Channels in Feed</div>
        ${[
          ['creditCard', '💳 Credit Card Statement Dues'],
          ['loan', '🤝 Personal Loans &amp; EMI Installments'],
          ['budget', '📊 Monthly Budget 85% / 100% Warnings'],
          ['business', '📒 Business Khata Due Invoices'],
          ['subscription', '🔁 Upcoming Subscription Renewals'],
          ['vehicle', '🏍️ Vehicle Insurance, PUC &amp; Service']
        ].map(([k, lbl]) => `
          <label style="display:flex;align-items:center;gap:8px;cursor:pointer;color:var(--text-2);">
            <input type="checkbox" class="npCatToggle" data-key="${k}" ${prefs.categories?.[k] !== false ? 'checked' : ''} style="accent-color:var(--teal);" />
            ${lbl}
          </label>
        `).join('')}
      </div>

      <button type="button" id="npSaveBtn" class="notif-action-btn primary" style="margin-top:10px;padding:10px;">
        💾 Save Alert Preferences
      </button>
    `;

    const qs = document.getElementById('npQuietStart');
    const qe = document.getElementById('npQuietEnd');
    if (qs) qs.value = String(prefs.quietStart);
    if (qe) qe.value = String(prefs.quietEnd);

    document.getElementById('npSaveBtn')?.addEventListener('click', async () => {
      const catMap = Object.assign({}, prefs.categories || {});
      listEl.querySelectorAll('.npCatToggle').forEach(cb => {
        catMap[cb.dataset.key] = Boolean(cb.checked);
      });
      await saveNotifPrefs({
        quietStart: Number(document.getElementById('npQuietStart')?.value ?? 22),
        quietEnd: Number(document.getElementById('npQuietEnd')?.value ?? 7),
        urgentBypassQuiet: Boolean(document.getElementById('npUrgentBypass')?.checked),
        defaultLeadMinutes: Number(document.getElementById('npLeadMin')?.value ?? 15),
        categories: catMap
      });
      showToast('✅ Notification preferences saved!', 'success');
      updateNotifCountBadge();
    });
  }

  // ========== RENDER NOTIFICATIONS ==========
  async function renderNotifications() {
    const listEl = document.getElementById('notifList');
    if (!listEl) return;

    try {
      const loaded = await getAll('reminders');
      if (Array.isArray(loaded)) state.reminders = loaded;
    } catch (e) { console.warn('Failed to load reminders', e); }

    // Highlight active tab button
    const tabBar = document.getElementById('notifTabBar');
    if (tabBar) {
      tabBar.querySelectorAll('.notif-tab').forEach(btn => {
        const active = btn.dataset.tab === _activeTab;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
      });
    }

    const filtersBar = document.getElementById('notifFiltersBar');
    const batchBar = document.getElementById('notifBatchBar');
    if (filtersBar) filtersBar.style.display = _activeTab === 'prefs' ? 'none' : 'flex';

    if (_activeTab === 'prefs') {
      if (batchBar) batchBar.style.display = 'none';
      _renderPreferencesPane(listEl);
      updateNotifCountBadge();
      return;
    }

    const typeFilter = (document.getElementById('notifTypeFilter')?.value || 'all').toLowerCase();
    const prFilter   = (document.getElementById('notifPriorityFilter')?.value || 'all').toLowerCase();
    const search     = (document.getElementById('notifSearch')?.value || '').toLowerCase().trim();

    const allItems = buildUnifiedAlertItems();

    // Tab slicing
    let tabItems = allItems;
    if (_activeTab === 'inbox') {
      tabItems = allItems.filter(it => !it.completed && (it.isUrgent || it.diffDays <= 3));
    } else if (_activeTab === 'upcoming') {
      tabItems = allItems.filter(it => !it.completed);
    } else if (_activeTab === 'done') {
      tabItems = allItems.filter(it => it.completed);
    }

    const filtered = tabItems.filter(it => {
      if (typeFilter !== 'all' && it.moduleType !== typeFilter) return false;
      if (prFilter !== 'all' && String(it.priority || 'medium').toLowerCase() !== prFilter) return false;
      if (search) {
        const hay = `${it.title} ${it.note} ${it.tag} ${it.category} ${it.dueDate}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    const PRIORITY_COLORS = { high: 'var(--rose)', medium: 'var(--gold)', low: 'var(--emerald)' };
    const PRIORITY_LABELS = { high: '🔴 High', medium: '🟡 Med', low: '🟢 Low' };

    const overdueCount = allItems.filter(it => !it.completed && it.isOverdue).length;
    const dueNowCount  = allItems.filter(it => !it.completed && it.isUrgent).length;
    const doneRemCount = (state.reminders || []).filter(r => r && r.completed).length;
    const exposureSum  = filtered.filter(it => !it.completed && it.amount > 0).reduce((s, it) => s + it.amount, 0);

    const summaryEl = document.getElementById('notifFilterSummary');
    if (summaryEl) {
      summaryEl.innerHTML = `<span style="color:var(--rose);font-weight:700;">${overdueCount} overdue</span> · ${dueNowCount} urgent · ${exposureSum > 0 ? _esc(_fmtMoney(exposureSum)) + ' due' : allItems.length + ' total'}`;
    }

    // Batch quick actions bar
    if (batchBar) {
      const overdueRemCount = (state.reminders || []).filter(r => !r.completed && r.dueDate && parseDateTime(r.dueDate, r.time || '23:59') < new Date()).length;
      if ((_activeTab === 'inbox' && overdueRemCount > 1) || (_activeTab === 'done' && doneRemCount > 0)) {
        batchBar.style.display = 'flex';
        batchBar.innerHTML = `
          <span style="color:var(--text-2);font-weight:600;">⚡ Quick Batch</span>
          <div style="display:flex;gap:6px;">
            ${(_activeTab === 'inbox' && overdueRemCount > 1) ? `<button type="button" class="nr-btn" id="nrSnoozeOverdueBtn">⏱ Snooze ${overdueRemCount} Overdue → Tomorrow 9 AM</button>` : ''}
            ${doneRemCount > 0 ? `<button type="button" class="nr-btn danger" id="nrClearDoneBtn">🧹 Clear ${doneRemCount} Completed</button>` : ''}
          </div>
        `;
      } else {
        batchBar.style.display = 'none';
      }
    }

    if (!filtered.length) {
      listEl.innerHTML = `
        <div class="nr-empty">
          <div style="font-size:36px;margin-bottom:8px;">${_activeTab === 'done' ? '📭' : '🔕'}</div>
          <div style="font-size:14px;font-weight:700;color:var(--text);margin-bottom:4px;">${_activeTab === 'inbox' ? 'Inbox clear!' : 'No items found'}</div>
          <div style="font-size:12px;">${_activeTab === 'inbox' ? 'No overdue or imminent dues right now. Check Upcoming to preview future bills.' : 'Try switching filters or add a new reminder.'}</div>
        </div>`;
      updateNotifCountBadge();
      return;
    }

    // Group chronological timeline sections
    const buckets = [
      { key: 'overdue', title: '🚨 Overdue Attention Needed', items: [] },
      { key: 'today', title: '⚡ Due Today', items: [] },
      { key: 'week', title: '📅 Coming Up This Week', items: [] },
      { key: 'later', title: '🗓️ Scheduled Later', items: [] },
      { key: 'done', title: '✅ Completed History', items: [] }
    ];
    filtered.forEach(it => {
      if (it.completed) buckets[4].items.push(it);
      else if (it.isOverdue) buckets[0].items.push(it);
      else if (it.isDueToday) buckets[1].items.push(it);
      else if (it.diffDays <= 7) buckets[2].items.push(it);
      else buckets[3].items.push(it);
    });

    const renderItemCard = (it) => {
      const accentColor = it.isOverdue ? 'var(--rose)' : it.isDueToday ? 'var(--gold)' : (it.priority === 'medium' ? 'var(--gold)' : it.priority === 'low' ? 'var(--emerald)' : 'var(--lm-cobalt, #0f5ce8)');
      const dueBadge = !it.dueDate ? '' : it.isOverdue
        ? `<span class="nr-badge overdue">Overdue</span>`
        : it.isDueToday ? `<span class="nr-badge today">Today</span>` : '';
      const dateStr = it.dueDate ? `${it.dueDate}${it.time ? ' ' + it.time : ''}` : '';

      if (it.kind === 'virtual') {
        return `
          <div class="nr-item nr-virtual" data-route="${_esc(it.route)}" data-card-id="${_esc(it.cardId || '')}" style="--accent:${accentColor};cursor:pointer;">
            <div class="nr-accent-bar"></div>
            <div class="nr-body">
              <div class="nr-top">
                <div class="nr-title-wrap">
                  <span class="nr-tag">${_esc(it.tag)}</span>
                  <span class="nr-title">${_esc(it.title)}</span>
                  ${dueBadge}
                </div>
                ${it.amount > 0 ? `<span class="nr-amount">${_esc(_fmtMoney(it.amount))}</span>` : `<span class="nr-priority" style="color:${accentColor}">${PRIORITY_LABELS[it.priority] || ''}</span>`}
              </div>
              <div class="nr-meta">
                ${dateStr ? `<span>📅 ${_esc(dateStr)}</span>` : ''}
                ${it.category ? `<span>🏷️ ${_esc(it.category)}</span>` : ''}
              </div>
              ${it.note ? `<div class="nr-note">${_esc(it.note)}</div>` : ''}
              <div class="nr-actions">
                <button type="button" class="nr-btn nr-cta-primary nrOpenRouteBtn" data-route="${_esc(it.route)}" data-card-id="${_esc(it.cardId || '')}">
                  ${it.cardId ? 'Pay Card →' : 'Open Module →'}
                </button>
              </div>
            </div>
          </div>
        `;
      }

      const r = it.raw;
      return `
        <div class="nr-item ${it.completed ? 'nr-done' : ''}" style="--accent:${accentColor}">
          <div class="nr-accent-bar"></div>
          <div class="nr-body">
            <div class="nr-top">
              <div class="nr-title-wrap">
                ${it.tag ? `<span class="nr-tag">${_esc(it.tag)}</span>` : ''}
                <span class="nr-title">${_esc(it.title)}</span>
                ${dueBadge}
              </div>
              ${it.amount > 0 ? `<span class="nr-amount">${_esc(_fmtMoney(it.amount))}</span>` : `<span class="nr-priority" style="color:${accentColor}">${PRIORITY_LABELS[it.priority] || ''}</span>`}
            </div>
            ${dateStr || it.category ? `<div class="nr-meta">
              ${dateStr ? `<span>📅 ${_esc(dateStr)}</span>` : ''}
              ${it.recurrence && it.recurrence !== 'none' ? `<span>🔁 ${_esc(it.recurrence)}</span>` : ''}
              ${it.category ? `<span>🏷️ ${_esc(it.category)}</span>` : ''}
            </div>` : ''}
            ${it.note ? `<div class="nr-note">${_esc(it.note)}</div>` : ''}
            <div class="nr-actions">
              ${it.cardId && !it.completed ? `
                <button type="button" class="nr-btn nr-cta-primary payCcBillBtn" data-card-id="${_esc(it.cardId)}">Pay Card Bill</button>
              ` : ''}
              ${(!it.cardId && it.amount > 0 && !it.completed) ? `
                <button type="button" class="nr-btn nr-cta-success payAndDoneBtn" data-id="${_esc(it.id)}" title="Create expense transaction & complete reminder">Pay &amp; Log</button>
              ` : ''}
              ${it.vehicleId && !it.completed ? `
                <button type="button" class="nr-btn nr-cta-primary nrOpenRouteBtn" data-route="./?route=vehicles&id=${_esc(it.vehicleId)}#page-vehicles">Open Vehicle</button>
              ` : ''}
              <button type="button" class="nr-btn markDone ${it.completed ? 'active' : ''}" data-id="${_esc(it.id)}">
                ${it.completed ? '↩ Undo' : '✓ Done'}
              </button>
              ${!it.completed ? `
                <div class="nr-snooze-wrap">
                  <button type="button" class="nr-btn snoozeMenuBtn" data-id="${_esc(it.id)}" title="Choose snooze duration">⏱ Snooze ▾</button>
                  <div class="nr-snooze-menu" style="display:none;" data-id="${_esc(it.id)}">
                    <button type="button" class="nr-snooze-opt" data-preset="1h">+1 Hour</button>
                    <button type="button" class="nr-snooze-opt" data-preset="3h">+3 Hours</button>
                    <button type="button" class="nr-snooze-opt" data-preset="tomorrow9">Tomorrow 9:00 AM</button>
                    <button type="button" class="nr-snooze-opt" data-preset="3d">+3 Days</button>
                    <button type="button" class="nr-snooze-opt" data-preset="7d">Next Week (+7d)</button>
                  </div>
                </div>
              ` : ''}
              ${r.route ? `<button type="button" class="nr-btn nrOpenRouteBtn" data-route="${_esc(r.route)}" title="Open linked screen">↗</button>` : ''}
              <button type="button" class="nr-btn editRem" data-id="${_esc(it.id)}" title="Edit" aria-label="Edit reminder">${window.LM_Icons?.svg ? window.LM_Icons.svg('pencil', { size: 13 }) : '✏️'}</button>
              <button type="button" class="nr-btn danger delRem" data-id="${_esc(it.id)}" title="Delete" aria-label="Delete reminder">${window.LM_Icons?.svg ? window.LM_Icons.svg('trash', { size: 13 }) : '🗑️'}</button>
            </div>
          </div>
        </div>`;
    };

    listEl.innerHTML = buckets
      .filter(b => b.items.length > 0)
      .map(b => `
        <div class="nr-group-hdr"><span>${b.title}</span><span>${b.items.length}</span></div>
        ${b.items.map(renderItemCard).join('')}
      `)
      .join('');

    updateNotifCountBadge();

    // Wire events cleanly
    document.getElementById('nrSnoozeOverdueBtn')?.addEventListener('click', () => snoozeAllOverdue());
    document.getElementById('nrClearDoneBtn')?.addEventListener('click', () => clearCompletedReminders());

    listEl.querySelectorAll('.nr-virtual').forEach(card => {
      card.onclick = (e) => {
        if (e.target.closest('button')) return;
        const cardId = card.dataset.cardId;
        if (cardId && window.LM_CreditCardsUI) {
          window.LM_CreditCardsUI.showPayBillModal(cardId);
        } else {
          _navigateAlertItem({ route: card.dataset.route, cardId });
        }
      };
    });

    listEl.querySelectorAll('.nrOpenRouteBtn').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const cardId = btn.dataset.cardId;
        if (cardId && window.LM_CreditCardsUI) {
          window.LM_CreditCardsUI.showPayBillModal(cardId);
        } else {
          _navigateAlertItem({ route: btn.dataset.route, cardId });
        }
      };
    });

    listEl.querySelectorAll('.payCcBillBtn').forEach(btn => {
      btn.onclick = () => {
        window.LM_CreditCardsUI?.showPayBillModal?.(btn.dataset.cardId);
      };
    });

    listEl.querySelectorAll('.payAndDoneBtn').forEach(btn => {
      btn.onclick = () => payAndCompleteReminder(btn.dataset.id);
    });

    listEl.querySelectorAll('.markDone').forEach(btn => {
      btn.onclick = async () => { await toggleReminderCompleted(btn.dataset.id); };
    });

    listEl.querySelectorAll('.snoozeMenuBtn').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const menu = btn.parentElement?.querySelector('.nr-snooze-menu');
        listEl.querySelectorAll('.nr-snooze-menu').forEach(m => {
          if (m !== menu) m.style.display = 'none';
        });
        if (menu) menu.style.display = menu.style.display === 'flex' ? 'none' : 'flex';
      };
    });

    listEl.querySelectorAll('.nr-snooze-opt').forEach(opt => {
      opt.onclick = async (e) => {
        e.stopPropagation();
        const id = opt.closest('.nr-snooze-menu')?.dataset.id;
        const preset = opt.dataset.preset;
        if (id && preset) await snoozeReminderByPreset(id, preset);
      };
    });

    listEl.querySelectorAll('.editRem').forEach(btn => {
      btn.onclick = () => openEditReminderModal(btn.dataset.id);
    });

    listEl.querySelectorAll('.delRem').forEach(btn => {
      btn.onclick = () => deleteReminderWithConfirm(btn.dataset.id, false);
    });
  }

  async function deleteReminderWithConfirm(id, reopenModal) {
    const ok = window.LM_Dialog?.confirm
      ? await window.LM_Dialog.confirm('Delete this reminder permanently?', { title: 'Delete Reminder', confirmText: 'Delete', danger: true })
      : confirm('Delete this reminder?');
    if (!ok) return;
    await del('reminders', id);
    state.reminders = (state.reminders || []).filter(r => String(r.id) !== String(id));
    autoBackup();
    syncRemindersToNative();
    showToast('Reminder deleted', 'success');
    renderNotifications();
    if (reopenModal) showRemindersModal();
  }

  function closeNotifPanel() {
    if (window._currentActivePage === 'notifications') {
      if (typeof window.LM_handleMobileTopBack === 'function') {
        window.LM_handleMobileTopBack();
      } else if (typeof window.showPage === 'function') {
        window.showPage('dashboard');
      }
    }
  }

  function toggleNotifPanel(forceTab) {
    if (forceTab) _activeTab = forceTab;
    if (!forceTab && window._currentActivePage === 'notifications') {
      closeNotifPanel();
      return;
    }
    if (typeof window.showPage === 'function') {
      window.showPage('notifications');
    } else {
      renderNotifications();
      renderNativeHealthBanner();
    }
  }

  // Mark all seen
  async function markAllNotificationsSeen() {
    const nowIso = new Date().toISOString();
    for (const r of (state.reminders || [])) {
      r.lastSeen = nowIso;
      await put('reminders', r);
    }
    showToast('Marked all notifications as seen', 'info');
    renderNotifications();
  }

  // 1-Tap Pay & Log Expense Transaction directly from Reminder
  async function payAndCompleteReminder(id) {
    const rem = (state.reminders || []).find(r => String(r.id) === String(id));
    if (!rem) return;
    const remIdStr = String(rem.id || '');

    // Route Statement Day reminders to statement confirmation modal
    if (remIdStr.startsWith('rem_cc_stmt_') && rem.cardId) {
      if (window.LM_CreditCardsUI && typeof window.LM_CreditCardsUI.openCloseStatementModal === 'function') {
        window.LM_CreditCardsUI.openCloseStatementModal(rem.cardId);
      } else if (typeof showPage === 'function') {
        showPage('credit-cards');
      }
      return;
    }

    // Route Credit Card Payment Due / CIBIL alerts through CreditCardsService.payCardBill so due balance & history stay accurate
    if ((remIdStr.startsWith('rem_cc_') || remIdStr.startsWith('rem_cc_cibil_')) && rem.cardId && window.LM_CreditCardsService?.payCardBill) {
      const card = window.LM_CreditCardsService.getCardById?.(rem.cardId);
      const amt = Number(rem.amount || card?.statement_due || card?.current_due || 0);
      if (amt > 0) {
        const msg = `Pay "${rem.title}" for ${_fmtMoney(amt)} from ${rem.account || 'Bank'}? This will update your card balance & log a payment transaction.`;
        const ok = window.LM_Dialog?.confirm
          ? await window.LM_Dialog.confirm(msg, { title: 'Pay Credit Card Bill', confirmText: 'Pay Bill' })
          : confirm(msg);
        if (!ok) return;
        await window.LM_CreditCardsService.payCardBill({
          cardId: rem.cardId,
          amount: amt,
          paymentDate: _todayISO(),
          accountId: rem.account || (state.dropdowns?.accounts?.[0]) || 'Bank',
          recordAsTransaction: true
        });
        autoBackup();
        syncRemindersToNative();
        renderNotifications();
        if (typeof renderAll === 'function') renderAll();
        return;
      }
    }

    const amt = Number(rem.amount || 0);
    if (!(amt > 0)) {
      await toggleReminderCompleted(id);
      return;
    }

    const msg = `Pay "${rem.title}" for ${_fmtMoney(amt)} and record it as an expense in ${rem.account || 'Bank'}?`;
    const ok = window.LM_Dialog?.confirm
      ? await window.LM_Dialog.confirm(msg, { title: 'Pay & Log Reminder', confirmText: 'Pay & Complete' })
      : confirm(msg);
    if (!ok) return;

    const tx = {
      id: (typeof uid === 'function' ? uid('tx') : 'tx_' + Date.now()),
      date: _todayISO(),
      type: 'out',
      amount: amt,
      category: rem.category || rem.tag || 'Bills',
      account: rem.account || (state.dropdowns?.accounts?.[0]) || 'Bank',
      note: `${rem.title}${rem.note ? ' — ' + rem.note : ''}`,
      reminderId: rem.id,
      createdAt: new Date().toISOString(),
      modifiedAt: new Date().toISOString()
    };

    if (typeof put === 'function') await put('transactions', tx);
    state.transactions = state.transactions || [];
    state.transactions.push(tx);
    rem.linkedTransactionId = tx.id;

    await toggleReminderCompleted(id);
    if (window.LM_Bus) window.LM_Bus.emit('lm:tx:added', tx);
    if (typeof renderAll === 'function') renderAll();
    showToast(`💸 Paid ${_fmtMoney(amt)} & logged expense for "${rem.title}"`, 'success');
  }

  // Toggle completed (plus advance next recurring occurrence safely!)
  async function toggleReminderCompleted(id) {
    const rem = (state.reminders || []).find(r => String(r.id) === String(id));
    if (!rem) return;
    rem.completed = !rem.completed;
    rem.paid = !!rem.completed;
    rem.completedAt = rem.completed ? new Date().toISOString() : null;

    if (rem.completed && rem.id) {
      const remIdStr = String(rem.id);
      if (rem.dueDate) rem.completedCycleDate = String(rem.dueDate).slice(0, 10);
      if (remIdStr.startsWith('rem_veh_oil_') && window.LM_VehicleService?.completeMaintenanceReminder) {
        try { await window.LM_VehicleService.completeMaintenanceReminder(rem.vehicleId || remIdStr.replace('rem_veh_oil_', ''), 'oil'); } catch (e) {}
      } else if (remIdStr.startsWith('rem_veh_srv_') && window.LM_VehicleService?.completeMaintenanceReminder) {
        try { await window.LM_VehicleService.completeMaintenanceReminder(rem.vehicleId || remIdStr.replace('rem_veh_srv_', ''), 'service'); } catch (e) {}
      }
      if (rem.autoRepeat && rem.recurrence && rem.recurrence !== 'none') {
        await handleRecurringForReminder(rem);
      }
    } else if (!rem.completed) {
      delete rem.completedCycleDate;
    }

    await put('reminders', rem);
    autoBackup();
    syncRemindersToNative();
    renderNotifications();
    showToast(rem.completed ? 'Marked done' : 'Marked pending', 'success');
  }

  // Snooze (local timezone safe)
  async function snoozeReminder(id, days = 1) {
    const rem = (state.reminders || []).find(r => String(r.id) === String(id));
    if (!rem) return;
    try {
      const baseStr = (rem.dueDate && /^\d{4}-\d{2}-\d{2}/.test(rem.dueDate))
        ? rem.dueDate.slice(0, 10)
        : _todayISO();
      const parts = baseStr.split('-').map(Number);
      const d = new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1);
      d.setDate(d.getDate() + Number(days));
      rem.dueDate = _toLocalYMD(d);
      rem.userCustomized = true;
      rem.lastSnoozedAt = new Date().toISOString();
      delete rem.lastAlerted;
      await put('reminders', rem);
      autoBackup();
      syncRemindersToNative();
      renderNotifications();
      showToast(`Snoozed ${rem.title} by ${days} day(s)`, 'info');
    } catch (e) {
      showToast('Failed to snooze', 'error');
    }
  }

  async function snoozeReminderByPreset(id, preset) {
    const rem = (state.reminders || []).find(r => String(r.id) === String(id));
    if (!rem) return;
    const now = new Date();
    let label = '';
    if (preset === '1h') {
      const target = new Date(now.getTime() + 3600000);
      rem.dueDate = _toLocalYMD(target);
      rem.time = _toLocalHM(target);
      rem.leadMinutes = 0;
      label = '+1 hour';
    } else if (preset === '3h') {
      const target = new Date(now.getTime() + 3 * 3600000);
      rem.dueDate = _toLocalYMD(target);
      rem.time = _toLocalHM(target);
      rem.leadMinutes = 0;
      label = '+3 hours';
    } else if (preset === 'tomorrow9') {
      const target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 9, 0, 0);
      rem.dueDate = _toLocalYMD(target);
      rem.time = '09:00';
      label = 'tomorrow 9:00 AM';
    } else if (preset === '3d') {
      return snoozeReminder(id, 3);
    } else if (preset === '7d') {
      return snoozeReminder(id, 7);
    } else {
      return snoozeReminder(id, 1);
    }
    rem.userCustomized = true;
    rem.lastSnoozedAt = new Date().toISOString();
    delete rem.lastAlerted;
    await put('reminders', rem);
    autoBackup();
    syncRemindersToNative();
    renderNotifications();
    showToast(`⏱ Snoozed "${rem.title}" until ${label}`, 'info');
  }

  async function snoozeAllOverdue() {
    const now = new Date();
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 9, 0, 0);
    const tomorrowYMD = _toLocalYMD(tomorrow);
    let moved = 0;
    for (const r of (state.reminders || [])) {
      if (!r || r.completed || !r.dueDate) continue;
      const dt = parseDateTime(r.dueDate, r.time || '23:59');
      if (dt && dt < now) {
        r.dueDate = tomorrowYMD;
        if (!r.time) r.time = '09:00';
        delete r.lastAlerted;
        await put('reminders', r);
        moved++;
      }
    }
    if (moved > 0) {
      autoBackup();
      syncRemindersToNative();
      renderNotifications();
      showToast(`⏱ Snoozed ${moved} overdue reminder(s) to Tomorrow 9 AM`, 'success');
    }
  }

  async function clearCompletedReminders() {
    const done = (state.reminders || []).filter(r => r && r.completed);
    if (!done.length) return;
    const ok = window.LM_Dialog?.confirm
      ? await window.LM_Dialog.confirm(`Remove all ${done.length} completed reminder(s) from history?`, { title: 'Clear Completed', confirmText: 'Clear All', danger: true })
      : confirm(`Remove ${done.length} completed reminder(s)?`);
    if (!ok) return;
    for (const r of done) {
      await del('reminders', r.id);
    }
    state.reminders = (state.reminders || []).filter(r => !r || !r.completed);
    autoBackup();
    syncRemindersToNative();
    renderNotifications();
    showToast(`🧹 Cleared ${done.length} completed reminder(s)`, 'success');
  }

  // Open edit modal for a single reminder
  function openEditReminderModal(id) {
    const r = (state.reminders || []).find(x => String(x.id) === String(id));
    showRemindersModal(r);
  }

  // ========== SHOW REMINDERS MODAL ==========
  async function showRemindersModal(prefill = null) {
    try {
      const loaded = await getAll('reminders');
      if (Array.isArray(loaded)) state.reminders = loaded;
    } catch (e) {}

    const prefs = getNotifPrefs();
    const reminders = (state.reminders || []).slice().sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      const da = parseDateTime(a.dueDate, a.time) || new Date('2100-01-01');
      const db = parseDateTime(b.dueDate, b.time) || new Date('2100-01-01');
      return da - db;
    });

    const now = new Date();
    const overdueCount   = reminders.filter(r => !r.completed && parseDateTime(r.dueDate, r.time) < now).length;
    const upcomingCount  = reminders.filter(r => !r.completed && parseDateTime(r.dueDate, r.time) >= now).length;
    const completedCount = reminders.filter(r => r.completed).length;

    const accounts = (state.dropdowns && Array.isArray(state.dropdowns.accounts) && state.dropdowns.accounts.length)
      ? state.dropdowns.accounts
      : ['Bank', 'Cash', 'Savings'];

    const listHtml = reminders.length ? reminders.map(r => {
      const p = r.priority || 'medium';
      const dueDateObj = parseDateTime(r.dueDate, r.time);
      const isOverdue  = !r.completed && dueDateObj && dueDateObj < now;
      const accentColor = isOverdue ? 'var(--rose)' : p === 'high' ? 'var(--rose)' : p === 'low' ? 'var(--emerald)' : 'var(--gold)';
      const cardId = r.cardId || (r.id && String(r.id).startsWith('rem_cc_') ? String(r.id).replace('rem_cc_', '') : null);

      return `
        <div class="rm-item ${r.completed ? 'rm-done' : ''}" style="--accent:${accentColor}">
          <div class="rm-accent"></div>
          <div class="rm-content">
            <div class="rm-row">
              <span class="rm-title">${r.tag ? `<span class="nr-tag">${_esc(r.tag)}</span> ` : ''}${_esc(r.title)}</span>
              ${Number(r.amount) > 0 ? `<span class="nr-amount">${_esc(_fmtMoney(r.amount))}</span>` : `<span class="rm-pri" style="color:${accentColor}">${p.charAt(0).toUpperCase() + p.slice(1)}</span>`}
            </div>
            ${r.dueDate ? `<div class="rm-date">📅 ${_esc(r.dueDate)}${r.time ? ' · ' + _esc(r.time) : ''}${r.category ? ' · ' + _esc(r.category) : ''}${isOverdue ? ' <span style="color:var(--rose);font-weight:700;">· Overdue</span>' : ''}</div>` : ''}
            ${r.note ? `<div class="rm-note">${_esc(r.note)}</div>` : ''}
            <div class="rm-btns">
              ${cardId && !r.completed ? `<button type="button" class="rm-btn payCcBillBtn" data-card-id="${_esc(cardId)}" style="background:var(--teal);color:#fff;border-color:var(--teal);font-weight:600;">💳 Pay</button>` : ''}
              ${(!cardId && Number(r.amount) > 0 && !r.completed) ? `<button type="button" class="rm-btn payAndDoneBtn" data-id="${_esc(r.id)}" style="background:rgba(16,185,129,0.16);color:#10b981;border-color:rgba(16,185,129,0.35);font-weight:700;">💸 Pay</button>` : ''}
              <button type="button" class="rm-btn markDone ${r.completed ? 'active' : ''}" data-id="${_esc(r.id)}">${r.completed ? '↩ Undo' : '✓ Done'}</button>
              <button type="button" class="rm-btn snoozeBtn" data-id="${_esc(r.id)}">⏱ Snooze</button>
              <button type="button" class="rm-btn editRem" data-id="${_esc(r.id)}">✏️ Edit</button>
              <button type="button" class="rm-btn danger delRem" data-id="${_esc(r.id)}">🗑️</button>
            </div>
          </div>
        </div>`;
    }).join('') : `<div class="nr-empty" style="padding:20px 0;"><div style="font-size:30px">🔕</div><div>No reminders yet</div></div>`;

    const pre = prefill || {};
    const defaultLead = pre.leadMinutes != null ? Number(pre.leadMinutes) : Number(prefs.defaultLeadMinutes || 15);
    const formTitle = pre.id ? '✏️ Edit Reminder' : '➕ New Reminder';
    const tplHtml = !pre.id ? `
      <div class="rem-tpl-chips">
        <button type="button" class="rem-tpl-chip" data-title="Electricity Bill" data-tag="Bills" data-cat="Utilities" data-recur="monthly">⚡ Electricity</button>
        <button type="button" class="rem-tpl-chip" data-title="House Rent" data-tag="Bills" data-cat="Rent" data-recur="monthly">🏠 Rent</button>
        <button type="button" class="rem-tpl-chip" data-title="Credit Card Bill" data-tag="Credit Card" data-cat="Credit Card" data-recur="monthly" data-route="./?route=credit-cards#page-credit-cards">💳 Card Bill</button>
        <button type="button" class="rem-tpl-chip" data-title="SIP / Investment" data-tag="General" data-cat="Investment" data-recur="monthly" data-route="./?route=investments#page-investments">📈 SIP</button>
        <button type="button" class="rem-tpl-chip" data-title="Broadband / Recharge" data-tag="Bills" data-cat="Utilities" data-recur="monthly">📶 Broadband</button>
      </div>
    ` : '';

    const addForm = `
      <div style="font-size:14px;font-weight:700;color:var(--text);margin-bottom:8px;">${formTitle}</div>
      ${tplHtml}
      <form id="addReminderForm">
        <div class="rem-form-grid">
          <div class="rem-field rem-field-2">
            <label class="form-label">Title *</label>
            <input id="remTitle" class="form-input" required placeholder="e.g. Pay electricity bill" value="${_esc(pre.title || '')}">
          </div>
          <div class="rem-field">
            <label class="form-label">Amount (₹ optional)</label>
            <input id="remAmount" class="form-input" type="number" step="0.01" min="0" placeholder="0" value="${pre.amount ? Number(pre.amount) : ''}">
          </div>
          <div class="rem-field">
            <label class="form-label">Payment Account</label>
            <select id="remAccount" class="form-input">
              ${accounts.map(a => `<option value="${_esc(a)}" ${pre.account === a ? 'selected' : ''}>${_esc(a)}</option>`).join('')}
            </select>
          </div>
          <div class="rem-field">
            <label class="form-label">Tag</label>
            <select id="remTag" class="form-input">
              <option ${!pre.tag || pre.tag === 'General' ? 'selected' : ''}>General</option>
              <option ${pre.tag === 'Credit Card' ? 'selected' : ''}>Credit Card</option>
              <option ${pre.tag === 'Bills' ? 'selected' : ''}>Bills</option>
              <option ${pre.tag === 'Loan' ? 'selected' : ''}>Loan</option>
              <option ${pre.tag === 'Personal' ? 'selected' : ''}>Personal</option>
            </select>
          </div>
          <div class="rem-field">
            <label class="form-label">Open Screen on Tap</label>
            <select id="remRoute" class="form-input">
              <option value="" ${!pre.route ? 'selected' : ''}>Notifications Drawer</option>
              <option value="./?route=transactions#page-transactions" ${pre.route?.includes('transactions') ? 'selected' : ''}>Transactions</option>
              <option value="./?route=credit-cards#page-credit-cards" ${pre.route?.includes('credit-cards') ? 'selected' : ''}>Credit Cards</option>
              <option value="./?route=loans#page-loans" ${pre.route?.includes('loans') ? 'selected' : ''}>Loans</option>
              <option value="./?route=investments#page-investments" ${pre.route?.includes('investments') ? 'selected' : ''}>Investments</option>
              <option value="./?route=business#page-business" ${pre.route?.includes('business') ? 'selected' : ''}>Business &amp; Khata</option>
            </select>
          </div>
          <div class="rem-field">
            <label class="form-label">Due Date *</label>
            <input id="remDate" class="form-input" type="date" required value="${pre.dueDate || _todayISO()}">
          </div>
          <div class="rem-field">
            <label class="form-label">Time</label>
            <input id="remTime" class="form-input" type="time" value="${pre.time || '09:00'}">
          </div>
          <div class="rem-field">
            <label class="form-label">Alert Timing</label>
            <select id="remLeadMinutes" class="form-input">
              <option value="0" ${defaultLead === 0 ? 'selected' : ''}>On time</option>
              <option value="15" ${defaultLead === 15 ? 'selected' : ''}>15 min before</option>
              <option value="60" ${defaultLead === 60 ? 'selected' : ''}>1 hour before</option>
              <option value="1440" ${defaultLead === 1440 ? 'selected' : ''}>1 day before</option>
            </select>
          </div>
          <div class="rem-field">
            <label class="form-label">Priority</label>
            <select id="remPriority" class="form-input">
              <option value="high" ${pre.priority === 'high' ? 'selected' : ''}>🔴 High</option>
              <option value="medium" ${!pre.priority || pre.priority === 'medium' ? 'selected' : ''}>🟡 Medium</option>
              <option value="low" ${pre.priority === 'low' ? 'selected' : ''}>🟢 Low</option>
            </select>
          </div>
          <div class="rem-field">
            <label class="form-label">Category</label>
            <input id="remCategory" class="form-input" placeholder="e.g. Bills" value="${_esc(pre.category || '')}">
          </div>
          <div class="rem-field">
            <label class="form-label">Repeat</label>
            <select id="remRecurrence" class="form-input">
              <option value="none" ${!pre.recurrence || pre.recurrence === 'none' ? 'selected' : ''}>No repeat</option>
              <option value="daily" ${pre.recurrence === 'daily' ? 'selected' : ''}>Daily</option>
              <option value="weekly" ${pre.recurrence === 'weekly' ? 'selected' : ''}>Weekly</option>
              <option value="monthly" ${pre.recurrence === 'monthly' ? 'selected' : ''}>Monthly</option>
              <option value="yearly" ${pre.recurrence === 'yearly' ? 'selected' : ''}>Yearly</option>
            </select>
          </div>
          <div class="rem-field rem-field-2" style="flex-direction:row;align-items:center;padding-top:4px;">
            <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:13px;color:var(--text-2);">
              <input type="checkbox" id="remAutoRepeat" ${pre.autoRepeat !== false ? 'checked' : ''} style="width:16px;height:16px;accent-color:var(--teal);">
              Auto-schedule next cycle when recurring
            </label>
          </div>
          <div class="rem-field rem-field-2">
            <label class="form-label">Note</label>
            <textarea id="remNote" class="form-input form-textarea" placeholder="Optional note…">${_esc(pre.note || '')}</textarea>
          </div>
        </div>
        <div style="display:flex;gap:8px;margin-top:14px;">
          <button type="submit" class="btn-submit" style="flex:1;">${pre.id ? 'Update' : 'Save'} Reminder</button>
          <button id="cancelRemBtn" type="button" class="btn-cancel" style="flex:0 0 auto;padding:0 20px;">Cancel</button>
        </div>
      </form>`;

    const modalContent = `
      <div class="lm-tool-page-wrap">
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;">
          <div style="background:rgba(251,113,133,0.1);border:1px solid rgba(251,113,133,0.22);border-radius:14px;padding:10px;text-align:center;">
            <div style="font-size:22px;font-weight:800;color:var(--rose);font-family:var(--font-m);">${overdueCount}</div>
            <div style="font-size:10px;color:var(--text-3);font-weight:700;text-transform:uppercase;">Overdue</div>
          </div>
          <div style="background:rgba(251,191,36,0.1);border:1px solid rgba(251,191,36,0.22);border-radius:14px;padding:10px;text-align:center;">
            <div style="font-size:22px;font-weight:800;color:var(--gold);font-family:var(--font-m);">${upcomingCount}</div>
            <div style="font-size:10px;color:var(--text-3);font-weight:700;text-transform:uppercase;">Upcoming</div>
          </div>
          <div style="background:rgba(52,211,153,0.1);border:1px solid rgba(52,211,153,0.22);border-radius:14px;padding:10px;text-align:center;">
            <div style="font-size:22px;font-weight:800;color:var(--emerald);font-family:var(--font-m);">${completedCount}</div>
            <div style="font-size:10px;color:var(--text-3);font-weight:700;text-transform:uppercase;">Completed</div>
          </div>
        </div>
        <div class="lm-tool-card" style="display:flex;flex-direction:column;gap:8px;">${listHtml}</div>
        <div class="lm-tool-card">${addForm}</div>
      </div>`;

    const host = document.getElementById('remindersPageContent');
    if (host && typeof window.LM_mountToolPage === 'function') {
      window.LM_mountToolPage('reminders', host, modalContent, {
        title: 'Reminder Command Center',
        sub: `${overdueCount} overdue · ${upcomingCount} upcoming`,
        subpage: true
      });
    } else {
      showSimpleModal('⏰ Reminder Command Center', modalContent);
    }

    document.getElementById('cancelRemBtn')?.addEventListener('click', () => {
      if (host && typeof window.LM_mountToolPage === 'function') {
        if (pre && pre.id) showRemindersModal(null);
        else window.showPage?.('notifications');
      } else {
        document.getElementById('modals').innerHTML = '';
        renderNotifications();
      }
    });

    const modalBody = host || document.querySelector('.modal-body') || document.body;
    modalBody.querySelectorAll('.rem-tpl-chip').forEach(chip => {
      chip.onclick = () => {
        if (document.getElementById('remTitle')) document.getElementById('remTitle').value = chip.dataset.title || '';
        if (document.getElementById('remTag')) document.getElementById('remTag').value = chip.dataset.tag || 'General';
        if (document.getElementById('remCategory')) document.getElementById('remCategory').value = chip.dataset.cat || '';
        if (document.getElementById('remRecurrence')) document.getElementById('remRecurrence').value = chip.dataset.recur || 'none';
        if (document.getElementById('remRoute') && chip.dataset.route) document.getElementById('remRoute').value = chip.dataset.route;
        document.getElementById('remAmount')?.focus();
      };
    });

    document.getElementById('addReminderForm')?.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const id = pre.id || uid('rem');
      const obj = {
        id,
        title: document.getElementById('remTitle').value.trim(),
        amount: parseFloat(document.getElementById('remAmount')?.value || '0') || 0,
        account: document.getElementById('remAccount')?.value || '',
        dueDate: document.getElementById('remDate').value,
        time: document.getElementById('remTime').value || null,
        leadMinutes: Number(document.getElementById('remLeadMinutes')?.value || 0),
        priority: document.getElementById('remPriority').value,
        tag: document.getElementById('remTag').value,
        category: document.getElementById('remCategory').value || '',
        route: document.getElementById('remRoute')?.value || '',
        linkedTransactionId: pre.linkedTransactionId || null,
        recurrence: document.getElementById('remRecurrence').value,
        autoRepeat: Boolean(document.getElementById('remAutoRepeat')?.checked),
        note: document.getElementById('remNote').value || '',
        completed: pre && pre.id ? (pre.completed || false) : false,
        paid: pre && pre.id ? !!(pre.completed || pre.paid) : false,
        lastAlerted: null,
        createdAt: pre && pre.createdAt ? pre.createdAt : new Date().toISOString()
      };
      await put('reminders', obj);
      state.reminders = (state.reminders || []).filter(r => String(r.id) !== String(id));
      state.reminders.push(obj);
      await handleRecurringForReminder(obj);
      autoBackup();
      syncRemindersToNative();
      showToast('Reminder saved', 'success');
      renderNotifications();
      if (host && typeof window.LM_mountToolPage === 'function') {
        showRemindersModal(null);
      } else {
        document.getElementById('modalCloseBtn')?.click?.();
      }
    });

    modalBody.querySelectorAll('.payCcBillBtn').forEach(b => b.onclick = () => {
      if (!host) document.getElementById('modalCloseBtn')?.click?.();
      window.LM_CreditCardsUI?.showPayBillModal?.(b.dataset.cardId);
    });
    modalBody.querySelectorAll('.payAndDoneBtn').forEach(b => b.onclick = async () => {
      await payAndCompleteReminder(b.dataset.id);
      showRemindersModal();
    });
    modalBody.querySelectorAll('.markDone').forEach(b => b.onclick = async () => { await toggleReminderCompleted(b.dataset.id); showRemindersModal(); });
    modalBody.querySelectorAll('.snoozeBtn').forEach(b => b.onclick = async () => { await snoozeReminder(b.dataset.id, 1); showRemindersModal(); });
    modalBody.querySelectorAll('.editRem').forEach(b => b.onclick = () => openEditReminderModal(b.dataset.id));
    modalBody.querySelectorAll('.delRem').forEach(b => b.onclick = () => deleteReminderWithConfirm(b.dataset.id, true));
  }

  // Timezone-safe Local Date Recurring Advance (fixes UTC .toISOString() -1d drift)
  async function handleRecurringForReminder(rem) {
    if (!rem || !rem.autoRepeat || !rem.recurrence || rem.recurrence === 'none' || !rem.dueDate) return;
    const parts = String(rem.dueDate).slice(0, 10).split('-').map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return;
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    switch (rem.recurrence) {
      case 'daily': d.setDate(d.getDate() + 1); break;
      case 'weekly': d.setDate(d.getDate() + 7); break;
      case 'monthly': {
        const origDay = d.getDate();
        d.setDate(1);
        d.setMonth(d.getMonth() + 1);
        const maxDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
        d.setDate(Math.min(origDay, maxDay));
        break;
      }
      case 'yearly': d.setFullYear(d.getFullYear() + 1); break;
      default: return;
    }
    const nextDate = _toLocalYMD(d);
    const exists = (state.reminders || []).some(r =>
      r && r.title === rem.title && String(r.dueDate || '').slice(0, 10) === nextDate && r.recurrence === rem.recurrence
    );
    if (!exists) {
      const newRem = {
        ...rem,
        id: uid('rem'),
        dueDate: nextDate,
        completed: false,
        paid: false,
        completedAt: null,
        createdAt: new Date().toISOString(),
        lastAlerted: null
      };
      await put('reminders', newRem);
      state.reminders.push(newRem);
    }
  }

  // ========== CRITICAL: Canonical Alert Cooldown & Quiet Hours Gating ==========
  const DEFAULT_COOLDOWN_MS = 6 * 60 * 60 * 1000;

  function canAlertTag(tag, cooldownMs = DEFAULT_COOLDOWN_MS) {
    if (!tag) return true;
    try {
      const last = localStorage.getItem(`lm_alert_${tag}`);
      if (!last) return true;
      return (Date.now() - parseInt(last, 10)) > cooldownMs;
    } catch (e) { return true; }
  }

  function markAlertTag(tag) {
    if (!tag) return;
    try { localStorage.setItem(`lm_alert_${tag}`, Date.now().toString()); } catch (e) {}
  }

  function isAllowedAlertTime(isUrgent = false) {
    const prefs = getNotifPrefs();
    if (isUrgent && prefs.urgentBypassQuiet !== false) return true;
    const hour = new Date().getHours();
    const qs = Number(prefs.quietStart ?? 22);
    const qe = Number(prefs.quietEnd ?? 7);
    if (qs === qe) return true;
    const inQuiet = qs > qe ? (hour >= qs || hour < qe) : (hour >= qs && hour < qe);
    return !inQuiet;
  }

  function sendBrowserNotification(title, message, opts) {
    if (window.LMPush) {
      LMPush.notify(title, message, opts || {});
      return;
    }
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    navigator.serviceWorker.ready.then(function (reg) {
      reg.showNotification(title, {
        body : message,
        icon : './assets/icons/icon-512.png',
        badge: './assets/icons/icon-512.png',
        tag  : (opts && opts.tag) || 'lm-notif',
        vibrate: [200, 100, 200],
        data : { url: (opts && opts.url) || './' }
      });
    }).catch(function () { new Notification(title, { body: message }); });
  }

  function enableNotifications() {
    if (window.LMPush) {
      LMPush.request();
      return;
    }
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission().then(permission => {
        if (permission === 'granted') console.log('Notifications enabled.');
      });
    }
  }

  async function scheduleLocalNotification(timestamp, title, body, opts = {}) {
    if (!('serviceWorker' in navigator)) return false;
    try {
      const reg    = await navigator.serviceWorker.ready;
      const target = reg.active || reg.installing || reg.waiting;
      if (!target) return false;
      target.postMessage({
        type     : 'schedule-notification',
        timestamp: timestamp,
        title    : title,
        body     : body,
        tag      : opts.tag  || 'lm-notif',
        url      : opts.url  || './'
      });
      return true;
    } catch (e) { return false; }
  }

  // ========== CHECK ALL NOTIFICATIONS (Realtime Engine) ==========
  let _isCheckingNotifs = false;
  async function checkAllNotifications() {
    if (_isCheckingNotifs) return;
    if (window.LM_Auth && !window.LM_Auth.isLoggedIn()) return;
    if (!window.db) {
      setTimeout(checkAllNotifications, 1000);
      return;
    }

    _isCheckingNotifs = true;
    try {
      if (window.LM_CreditCardsService && typeof window.LM_CreditCardsService.syncReminders === 'function') {
        try { await window.LM_CreditCardsService.syncReminders(); }
        catch (e) { console.warn('Notifications: syncReminders failed', e); }
      }

      try {
        const result = await getAll('reminders');
        state.reminders = Array.isArray(result) ? result.filter(r => r && typeof r === 'object') : [];
      } catch (e) {
        console.warn('Notifications: DB read failed, retrying in 5s', e);
        setTimeout(checkAllNotifications, 5000);
        return;
      }

      const now = new Date();
      const nowMs = now.getTime();
      const notifications = [];

      // 1. User Reminders (Exact trigger time + leadMinutes aware!)
      for (const r of state.reminders) {
        if (r.completed) continue;
        const tagLower = (r.tag || '').toLowerCase();
        const titleLower = (r.title || '').toLowerCase();
        if (tagLower === 'loan' || titleLower.startsWith('loan due:') || titleLower.startsWith('loan:')) continue;

        const dueDateObj = parseDateTime(r.dueDate, r.time || '09:00');
        if (!dueDateObj) continue;

        const leadMs = Math.max(0, Number(r.leadMinutes || 0)) * 60000;
        const triggerMs = dueDateObj.getTime() - leadMs;
        const isOverdue = dueDateObj.getTime() < nowMs;
        const triggerReached = nowMs >= triggerMs;
        if (!isOverdue && !triggerReached) continue;

        const canonicalTag = `lm_rem_${r.id}_${r.dueDate}_${r.time || ''}`;
        if (canAlertTag(canonicalTag, 8 * 60 * 60 * 1000)) {
          const label = isOverdue ? '🚨 Overdue' : (nowMs < dueDateObj.getTime() ? '⏰ Upcoming Soon' : '🔔 Due Now');
          const timePart = r.time ? ` at ${r.time}` : '';
          const amtPart = Number(r.amount) > 0 ? ` · ${_fmtMoney(r.amount)}` : '';
          const msg = `${label}: ${r.title}${amtPart} • ${r.dueDate}${timePart}`;

          notifications.push({
            title    : isOverdue ? 'Reminder Overdue!' : 'Reminder Alert',
            message  : msg,
            type     : isOverdue ? 'error' : 'warning',
            tag      : canonicalTag,
            url      : _resolveReminderRoute(r),
            isOverdue,
            isUrgent : true,
            timestamp: dueDateObj.getTime()
          });

          markAlertTag(canonicalTag);
          r.lastAlerted = new Date().toISOString();
          await put('reminders', r);
        }
      }

      // 2. Loans, Credit Cards & Budgets alerts via Unified Engine
      const unified = buildUnifiedAlertItems();
      unified.forEach(item => {
        if (item.kind !== 'virtual' || item.completed || !item.isUrgent) return;
        let canonicalTag = '';
        let cooldownMs = 8 * 60 * 60 * 1000;
        if (item.moduleType === 'budget') {
          canonicalTag = item.id + '_' + (item.isOverdue ? '100' : '85');
          cooldownMs = 24 * 60 * 60 * 1000;
        } else {
          canonicalTag = `${item.id}_${item.dueDate || _todayISO()}`;
        }
        if (!canAlertTag(canonicalTag, cooldownMs)) return;

        const amtPart = item.amount > 0 ? ` · ${_fmtMoney(item.amount)}` : '';
        notifications.push({
          title    : item.isOverdue ? `🚨 ${item.title}` : `⚠️ ${item.title}`,
          message  : `${item.note}${amtPart}`,
          type     : item.isOverdue ? 'error' : 'warning',
          tag      : canonicalTag,
          url      : item.route || './?route=notifications',
          isOverdue: item.isOverdue,
          isUrgent : item.isOverdue || item.isDueToday,
          timestamp: item.sortTs
        });
        markAlertTag(canonicalTag);
      });

      // 3. Bridge urgent Study Hub alerts (upcoming interviews <= 1d, SRS/Mistake due queue)
      try {
        var studySnapRaw = typeof localStorage !== 'undefined' ? localStorage.getItem('lm_study_push_snapshot') : null;
        if (studySnapRaw) {
          var studySnap = JSON.parse(studySnapRaw);
          if (studySnap && Array.isArray(studySnap.upcomingInterviews)) {
            studySnap.upcomingInterviews.forEach(function (iv) {
              if (!iv || iv.daysLeft > 1) return;
              var ivTag = 'lm_study_iv_' + (iv.id || iv.name) + '_' + (iv.date || _todayISO());
              if (!canAlertTag(ivTag, 12 * 60 * 60 * 1000)) return;
              var when = iv.daysLeft === 0 ? 'TODAY' : 'Tomorrow';
              notifications.push({
                title: '📅 Interview ' + when + ': ' + (iv.name || 'Technical'),
                message: (iv.round ? iv.round + ' · ' : '') + 'Tap to open Study Hub',
                type: iv.daysLeft === 0 ? 'error' : 'warning',
                tag: ivTag,
                url: './study/index.html',
                isOverdue: iv.daysLeft === 0,
                isUrgent: true,
                timestamp: Date.now()
              });
              markAlertTag(ivTag);
            });
          }
          if (studySnap && Number(studySnap.totalDue) >= 5) {
            var srsTag = 'lm_study_srs_' + _todayISO();
            if (canAlertTag(srsTag, 24 * 60 * 60 * 1000)) {
              notifications.push({
                title: '🧠 ' + studySnap.totalDue + ' Study Cards Due',
                message: (studySnap.srsDue || 0) + ' flashcards + ' + (studySnap.mistakeDue || 0) + ' weak-spot reviews queued.',
                type: 'info',
                tag: srsTag,
                url: './study/index.html',
                isOverdue: false,
                isUrgent: false,
                timestamp: Date.now()
              });
              markAlertTag(srsTag);
            }
          }
        }
      } catch (e) {}

      // 4. Sync active dues to Native AndroidBridge
      syncRemindersToNative();

      // 5. Process & Dispatch Alerts (respecting Quiet Hours)
      function processNotifications() {
        enableNotifications();
        const batch = notifications.splice(0, 2);
        batch.forEach((n) => {
          showToast(n.message, n.type);
          if (!isAllowedAlertTime(n.isUrgent)) return;
          const pushTag = n.tag || 'lm-notif';
          sendBrowserNotification(n.title, n.message, { tag: pushTag, url: n.url || './' });
          if (n.timestamp && n.timestamp > Date.now() + 15000) {
            scheduleLocalNotification(n.timestamp, n.title, n.message, { tag: pushTag, url: n.url || './' });
          }
        });
        if (notifications.length > 0) setTimeout(processNotifications, 3500);
      }

      if (notifications.length > 0) processNotifications();
      renderNotifications();
    } finally {
      _isCheckingNotifs = false;
    }
  }

  function debounce(fn, ms) {
    let t;
    return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
  }

  const throttledCheckNotifications = debounce(checkAllNotifications, 300);

  // ========== INIT & REALTIME LISTENERS ==========
  if (!window.__notifInit) {
    window.__notifInit = true;

    window.toggleNotifPanel        = toggleNotifPanel;
    window.closeNotifPanel         = closeNotifPanel;
    window.renderNotifications     = renderNotifications;
    window.showRemindersModal      = showRemindersModal;
    window.snoozeReminder          = snoozeReminder;
    window.toggleReminderCompleted = toggleReminderCompleted;
    window.checkAllNotifications   = checkAllNotifications;
    window.syncRemindersToNative   = syncRemindersToNative;

    const bell = document.getElementById('notifBell');
    if (bell) bell.onclick = (e) => { e.stopPropagation(); toggleNotifPanel(); };

    document.getElementById('markAllRead')?.addEventListener('click', markAllNotificationsSeen);
    document.getElementById('openRemindersBtn')?.addEventListener('click', () => {
      showRemindersModal();
    });

    document.getElementById('notifTabBar')?.querySelectorAll('.notif-tab').forEach(btn => {
      btn.addEventListener('click', () => {
        _activeTab = btn.dataset.tab || 'inbox';
        renderNotifications();
      });
    });

    document.getElementById('notifTypeFilter')?.addEventListener('change', renderNotifications);
    document.getElementById('notifPriorityFilter')?.addEventListener('change', renderNotifications);
    document.getElementById('notifSearch')?.addEventListener('input', debounce(renderNotifications, 200));
    document.getElementById('testNotifBtn')?.addEventListener('click', () => triggerSelfTestNotification());

    document.addEventListener('lm:app:ready', () => {
      reconcilePendingNativeActions().then(() => {
        throttledCheckNotifications();
        syncRemindersToNative();
        renderNativeHealthBanner();
      });
    });

    setInterval(throttledCheckNotifications, 5 * 60 * 1000);

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        reconcilePendingNativeActions().then(() => {
          throttledCheckNotifications();
          renderNativeHealthBanner();
        });
      } else {
        syncRemindersToNative();
      }
    });
    window.addEventListener('focus', () => throttledCheckNotifications());

    const debouncedNativeSync = debounce(() => syncRemindersToNative(), 450);

    if (window.LM_Bus) {
      LM_Bus.on('lm:cloud:synced', () => { throttledCheckNotifications(); debouncedNativeSync(); });
      LM_Bus.on('lm:tx:added', () => { throttledCheckNotifications(); debouncedNativeSync(); });
      LM_Bus.on('lm:tx:deleted', () => { throttledCheckNotifications(); debouncedNativeSync(); });
      LM_Bus.on('lm:cc:paid', () => { throttledCheckNotifications(); debouncedNativeSync(); });
      LM_Bus.on('lm:card:updated', () => { throttledCheckNotifications(); debouncedNativeSync(); });
      LM_Bus.on('lm:loan:updated', () => { throttledCheckNotifications(); debouncedNativeSync(); });
      LM_Bus.on('lm:budget:updated', () => { throttledCheckNotifications(); debouncedNativeSync(); });
      LM_Bus.on('lm:data:changed', () => debouncedNativeSync());
    }
  }

  function buildNativeSyncPayload() {
    const now = new Date();
    const currentMonth = _todayISO().slice(0, 7);

    const compiledBudgets = (Array.isArray(state.budgets) ? state.budgets.filter(b => b.month === currentMonth) : []).map(b => {
      const limit = Number(b.limit ?? b.amount ?? 0);
      const spent = (state.transactions || [])
        .filter(t => (t.type === 'out' || t.type === 'expense') && t.date && t.date.startsWith(currentMonth) && t.category === b.category)
        .reduce((sum, t) => sum + Number(t.amount || 0), 0);
      const pct = limit > 0 ? Math.round((spent / limit) * 100) : 0;
      return { category: b.category, pct, spent, limit, month: currentMonth };
    }).filter(b => b.limit > 0 && b.pct >= 85);

    const cardsList = Array.isArray(state.credit_cards) ? state.credit_cards : [];
    const svc = window.LM_CreditCardsService;
    const allCardsMeta = cardsList.filter(c => c && c.is_active !== false).map(card => {
      const brk = svc?.getDueBreakdown ? svc.getDueBreakdown(card) : {
        totalDue: Number(card.current_due ?? card.outstanding ?? card.currentBalance ?? 0),
        statementDue: Number(card.statement_due ?? card.current_due ?? 0),
        unbilledSpend: Number(card.unbilled_spend ?? 0),
        payableDue: Number(card.statement_due ?? card.current_due ?? 0)
      };
      const dueInfo = svc?.getDueCountdown ? svc.getDueCountdown(card) : {};
      const stmtInfo = svc?.getStatementCountdown ? svc.getStatementCountdown(card) : {};
      const bal = brk.payableDue > 0 ? brk.payableDue : (brk.unbilledSpend > 0 ? 0 : brk.totalDue);
      const limit = Math.max(0, Number(card.credit_limit || 0));
      const utilPct = limit > 0 ? Math.round((brk.totalDue / limit) * 100) : 0;
      const alertCfg = card.alert_settings || {};
      return {
        id: card.id || '',
        reminderId: 'rem_cc_' + (card.id || ''),
        stmtReminderId: 'rem_cc_stmt_' + (card.id || ''),
        name: ((card.bank_name ? card.bank_name + ' ' : '') + (card.card_name || card.name || 'Credit Card')).trim(),
        card_name: card.card_name || 'Credit Card',
        bank_name: card.bank_name || 'Bank',
        balance: bal,
        statementDue: brk.statementDue,
        unbilledSpend: brk.unbilledSpend,
        current_due: brk.totalDue,
        utilizationPct: utilPct,
        autopay: !!card.autopay_enabled,
        statementAlert: alertCfg.statementAlert !== false,
        preStatementUtilAlert: alertCfg.preStatementUtilAlert !== false,
        utilThresholdPct: Number(alertCfg.utilThresholdPct || 30),
        dueDate: (dueInfo.nextDueDate && dueInfo.nextDueDate !== 'N/A' && dueInfo.nextDueDate !== 'Cleared') ? dueInfo.nextDueDate : '',
        daysUntilDue: dueInfo.daysUntilDue ?? 999,
        nextDueDate: dueInfo.nextDueDate || '',
        upcomingDueDate: dueInfo.upcomingDueDate || '',
        nextStatementDate: (stmtInfo.nextStatementDate && stmtInfo.nextStatementDate !== 'N/A') ? stmtInfo.nextStatementDate : '',
        daysUntilStatement: stmtInfo.daysUntilStatement ?? null,
        statementClosedToday: !!(card.last_statement_closed_at && stmtInfo.nextStatementDate && card.last_statement_closed_at >= stmtInfo.nextStatementDate)
      };
    });
    const compiledCards = allCardsMeta.filter(c => c.balance > 0 && c.dueDate);
    const compiledCardCycles = allCardsMeta.filter(c => c.nextStatementDate);

    const compiledLoans = (Array.isArray(state.loans) ? state.loans : [])
      .filter(l => l.type !== 'lent' && l.status !== 'settled' && (l.dueDate || l.nextDueDate))
      .map(l => ({
        id: l.id || '',
        person: l.personName || l.person || l.borrower || 'Contact',
        remaining: Number(l.remainingAmount ?? l.pendingAmount ?? l.amount ?? 0),
        dueDate: String(l.dueDate || l.nextDueDate || '').slice(0, 10),
        status: l.status || 'pending'
      }))
      .filter(l => l.remaining > 0 && l.dueDate);

    const compiledEmis = (Array.isArray(state.emi_loans) ? state.emi_loans : [])
      .filter(e => Number(e.outstanding ?? e.remaining ?? 0) > 0 && (e.nextDueDate || e.dueDate))
      .map(e => ({
        id: e.id || '',
        name: e.name || 'EMI Loan',
        lender: e.lender || '',
        emiAmount: Number(e.monthlyEmi ?? e.emiAmount ?? e.emi ?? 0),
        nextDueDate: String(e.nextDueDate || e.dueDate || '').slice(0, 10)
      }));

    const compiledSubs = (Array.isArray(state.subscriptions) ? state.subscriptions : [])
      .filter(s => s.dueDate || s.nextBillingDate)
      .map(s => ({
        id: s.id || '',
        name: s.name || 'Subscription',
        amount: Number(s.amount || 0),
        nextBillingDate: String(s.nextBillingDate || s.dueDate || '').slice(0, 10)
      }));

    const compiledVehicles = (Array.isArray(state.vehicles) ? state.vehicles : []).flatMap(v => {
      const alerts = [];
      const baseName = [v.make, v.model].filter(Boolean).join(' ') || v.name || 'Vehicle';
      if (v.insuranceExpiry) alerts.push({ id: v.id, name: baseName, alertTitle: 'Insurance Renewal', dueDate: String(v.insuranceExpiry).slice(0, 10) });
      if (v.pucExpiry) alerts.push({ id: v.id, name: baseName, alertTitle: 'PUC Renewal', dueDate: String(v.pucExpiry).slice(0, 10) });
      if (v.nextServiceDate) alerts.push({ id: v.id, name: baseName, alertTitle: 'Periodic Service Due', dueDate: String(v.nextServiceDate).slice(0, 10) });
      return alerts;
    });

    const compiledTrips = (Array.isArray(state.trips) ? state.trips : [])
      .filter(t => t.startDate)
      .map(t => ({
        id: t.id || '',
        name: t.name || t.title || 'Trip',
        startDate: String(t.startDate).slice(0, 10)
      }));

    const compiledReminders = (Array.isArray(state.reminders) ? state.reminders : [])
      .filter(r => !(r.completed || r.paid) && r.dueDate)
      .map(r => ({
        id: r.id || '',
        title: r.title || 'Reminder',
        note: (Number(r.amount) > 0 ? _fmtMoney(r.amount) + (r.note ? ' · ' + r.note : '') : (r.note || '')),
        dueDate: r.dueDate,
        time: r.time || '',
        leadMinutes: Number(r.leadMinutes || 0),
        priority: r.priority || 'high',
        category: r.category || r.tag || 'reminder',
        recurrence: r.recurrence || 'none',
        cardId: r.cardId || '',
        vehicleId: r.vehicleId || '',
        tag: r.tag || '',
        route: _resolveReminderRoute(r)
      }));

    const moduleMilestones = [];
    try {
      const todayISO = _todayISO();
      const bizTxs = Array.isArray(state.business_transactions) ? state.business_transactions : [];
      bizTxs.forEach(bt => {
        if (!bt || bt.status === 'settled' || !bt.dueDate) return;
        const dueStr = String(bt.dueDate).slice(0, 10);
        if (dueStr < todayISO) return;
        moduleMilestones.push({
          id: 'khata_due_' + (bt.id || dueStr),
          title: (bt.type === 'credit' ? '📒 Khata Receivable Due: ' : '📒 Khata Payable Due: ') + (bt.partyName || 'Party'),
          note: '₹' + Number(bt.amount || 0).toLocaleString('en-IN') + (bt.note ? ' · ' + bt.note : ''),
          dueDate: dueStr,
          time: '09:30',
          leadMinutes: 0,
          priority: 'high',
          category: 'business',
          recurrence: 'none',
          tag: 'Khata',
          route: './?route=business&tab=khata#page-business'
        });
      });

      (Array.isArray(state.trips) ? state.trips : []).forEach(tr => {
        if (!tr || !tr.id) return;
        (tr.accommodations || tr.stays || []).forEach(st => {
          const checkIn = String(st.checkInDate || '').slice(0, 10);
          if (checkIn && checkIn >= todayISO) {
            moduleMilestones.push({
              id: 'trip_stay_' + tr.id + '_' + (st.id || checkIn),
              title: '🏨 Check-in: ' + (st.name || tr.name || 'Trip Stay'),
              note: (tr.name || 'Trip') + (st.checkInTime ? ' at ' + st.checkInTime : ''),
              dueDate: checkIn,
              time: (st.checkInTime && /^\d{2}:\d{2}/.test(st.checkInTime)) ? st.checkInTime.slice(0, 5) : '10:00',
              leadMinutes: 120,
              priority: 'medium',
              category: 'trips',
              recurrence: 'none',
              tag: 'Trip',
              route: './?route=trips&id=' + encodeURIComponent(tr.id) + '#page-trips'
            });
          }
        });
      });
    } catch (e) {}

    const studyReminders = [];
    try {
      const todayISO = _todayISO();
      const studyPrefsRaw = localStorage.getItem('lm_study_push_prefs') || localStorage.getItem('lm_push_prefs');
      const studyPrefs = studyPrefsRaw ? JSON.parse(studyPrefsRaw) : { enabled: true, hour: 20, minute: 0, srsAlert: true, streakAlert: true };
      const studyTime = String(studyPrefs.hour != null ? studyPrefs.hour : 20).padStart(2, '0') + ':' + String(studyPrefs.minute != null ? studyPrefs.minute : 0).padStart(2, '0');

      const srsRaw = localStorage.getItem('study_srs_cards_v1');
      if (srsRaw && studyPrefs.srsAlert !== false) {
        const srsCards = JSON.parse(srsRaw);
        const dueCount = Array.isArray(srsCards)
          ? srsCards.filter(c => c && c.dueDate && String(c.dueDate).slice(0, 10) <= todayISO).length
          : 0;
        if (dueCount > 0) {
          studyReminders.push({
            id: 'study_srs_due_' + todayISO,
            title: '🧠 ' + dueCount + ' Study Flashcard' + (dueCount > 1 ? 's' : '') + ' Due',
            note: 'Open Study Hub spaced repetition to keep concepts sharp.',
            dueDate: todayISO,
            time: studyTime,
            leadMinutes: 0,
            priority: 'normal',
            category: 'study',
            recurrence: 'none',
            tag: 'Study SRS',
            route: './study/index.html#srs'
          });
        }
      }

      const streakCount = Number(localStorage.getItem('study_streak_count') || 0);
      if (streakCount > 0 && studyPrefs.streakAlert !== false) {
        const streakHour = Math.min(23, Number(studyPrefs.hour != null ? studyPrefs.hour : 20));
        const streakMin = Math.min(59, Number(studyPrefs.minute != null ? studyPrefs.minute : 0) + 15);
        const streakTime = String(streakHour).padStart(2, '0') + ':' + String(streakMin >= 60 ? 45 : streakMin).padStart(2, '0');
        studyReminders.push({
          id: 'study_streak_' + todayISO,
          title: '🔥 Protect Your ' + streakCount + '-Day Study Streak',
          note: 'Review 1 topic or quiz question in Study Hub today.',
          dueDate: todayISO,
          time: streakTime,
          leadMinutes: 0,
          priority: 'normal',
          category: 'study',
          recurrence: 'daily',
          tag: 'Study Streak',
          route: './study/index.html'
        });
      }
    } catch (e) {}

    return {
      reminders: compiledReminders.concat(moduleMilestones).concat(studyReminders),
      creditCards: compiledCards,
      cardCycles: compiledCardCycles,
      loans: compiledLoans,
      emiLoans: compiledEmis,
      budgets: compiledBudgets,
      subscriptions: compiledSubs,
      vehicles: compiledVehicles,
      trips: compiledTrips
    };
  }

  let _lastNativeSyncJson = '';
  function syncRemindersToNative() {
    try {
      const payload = buildNativeSyncPayload();
      const serialized = JSON.stringify(payload);
      if (serialized === _lastNativeSyncJson) {
        renderNativeHealthBanner();
        return;
      }
      _lastNativeSyncJson = serialized;
      if (window.AndroidBridge && typeof window.AndroidBridge.syncRemindersToNative === 'function') {
        window.AndroidBridge.syncRemindersToNative(serialized);
      } else if (window.LMPush && typeof window.LMPush.syncScheduledReminders === 'function') {
        window.LMPush.syncScheduledReminders(payload.reminders);
      }
      renderNativeHealthBanner();
    } catch (e) {
      console.warn('Native background sync failed:', e);
    }
  }

  async function reconcilePendingNativeActions() {
    if (!window.AndroidBridge || typeof window.AndroidBridge.consumePendingNativeActions !== 'function') return;
    try {
      const raw = window.AndroidBridge.consumePendingNativeActions();
      if (!raw || raw === '[]') return;
      const actions = JSON.parse(raw);
      if (!Array.isArray(actions) || !actions.length) return;

      let changed = false;
      for (const act of actions) {
        if (!act || !act.id) continue;
        const actIdStr = String(act.id);
        let rem = (state.reminders || []).find(r => String(r.id) === actIdStr);
        if (!rem) {
          rem = (state.reminders || []).find(r => String(r.id) === 'rem_cc_' + actIdStr || String(r.id) === 'rem_cc_stmt_' + actIdStr);
        }
        if (!rem) continue;

        if (act.type === 'mark_done' && !rem.completed) {
          rem.completed = true;
          rem.paid = true;
          rem.completedAt = new Date(act.timestamp || Date.now()).toISOString();
          if (rem.dueDate) rem.completedCycleDate = String(rem.dueDate).slice(0, 10);
          const remIdStr = String(rem.id || '');
          if (remIdStr.startsWith('rem_cc_') && !remIdStr.startsWith('rem_cc_stmt_') && !remIdStr.startsWith('rem_cc_cibil_') && rem.cardId && window.LM_CreditCardsService?.payCardBill) {
            try {
              const cardObj = window.LM_CreditCardsService.getCardById?.(rem.cardId);
              const payAmt = Number(rem.amount || cardObj?.statement_due || cardObj?.current_due || 0);
              if (payAmt > 0) {
                await window.LM_CreditCardsService.payCardBill({
                  cardId: rem.cardId,
                  amount: payAmt,
                  paymentDate: _todayISO(),
                  accountId: rem.account || (state.dropdowns?.accounts?.[0]) || 'Bank',
                  recordAsTransaction: true
                });
              }
            } catch (e) {}
          } else if (remIdStr.startsWith('rem_veh_oil_') && window.LM_VehicleService?.completeMaintenanceReminder) {
            try { await window.LM_VehicleService.completeMaintenanceReminder(rem.vehicleId || remIdStr.replace('rem_veh_oil_', ''), 'oil'); } catch (e) {}
          } else if (remIdStr.startsWith('rem_veh_srv_') && window.LM_VehicleService?.completeMaintenanceReminder) {
            try { await window.LM_VehicleService.completeMaintenanceReminder(rem.vehicleId || remIdStr.replace('rem_veh_srv_', ''), 'service'); } catch (e) {}
          }
          if (rem.autoRepeat && rem.recurrence && rem.recurrence !== 'none') {
            await handleRecurringForReminder(rem);
          }
          await put('reminders', rem);
          changed = true;
        } else if (act.type === 'snooze_1h' && act.timestamp) {
          const snoozeDt = new Date(act.timestamp);
          rem.dueDate = _toLocalYMD(snoozeDt);
          rem.time = _toLocalHM(snoozeDt);
          rem.userCustomized = true;
          rem.lastSnoozedAt = new Date().toISOString();
          delete rem.lastAlerted;
          await put('reminders', rem);
          changed = true;
        }
      }

      if (changed) {
        autoBackup();
        syncRemindersToNative();
        updateNotifCountBadge();
        renderNotifications();
      }
    } catch (e) {}
    reconcileCapturedUpiDrafts();
  }

  function reconcileCapturedUpiDrafts() {
    if (!window.AndroidBridge || typeof window.AndroidBridge.consumeCapturedUpiDrafts !== 'function') return;
    try {
      const raw = window.AndroidBridge.consumeCapturedUpiDrafts();
      if (!raw || raw === '[]') return;
      const incoming = JSON.parse(raw);
      if (!Array.isArray(incoming) || !incoming.length) return;
      const qKey = 'lm_pending_upi_drafts';
      const existing = JSON.parse(localStorage.getItem(qKey) || '[]') || [];
      const merged = existing.concat(incoming).slice(-25);
      localStorage.setItem(qKey, JSON.stringify(merged));
      const latest = incoming[incoming.length - 1];
      if (typeof window.showUndoToast === 'function' || typeof window.LMToast?.showWithAction === 'function') {
        const showFn = window.LMToast?.showWithAction || ((msg, lbl, cb) => window.showUndoToast(msg, cb, 7000));
        showFn(
          `📲 Captured ${incoming.length} UPI alert(s) (Latest: ₹${latest.amount} ${latest.note})`,
          '➕ Add Now',
          async () => {
            const drafts = JSON.parse(localStorage.getItem(qKey) || '[]') || [];
            if (!drafts.length || typeof window.put !== 'function') return;
            for (const d of drafts) {
              const cat = window.LM_CategoryRules?.suggestCategory?.(d.note, d.type) || 'Other';
              const tx = {
                id: 'upi_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
                type: d.type === 'in' ? 'in' : 'out',
                amount: Number(d.amount || 0),
                account: 'Bank',
                category: cat,
                date: new Date(d.capturedAt || Date.now()).toISOString().slice(0, 10),
                note: (d.note || 'UPI Alert') + ' [Auto-UPI]',
                updatedAt: new Date().toISOString()
              };
              await window.put('transactions', tx);
              if (window.state && Array.isArray(window.state.transactions)) window.state.transactions.push(tx);
            }
            localStorage.removeItem(qKey);
            if (typeof window.renderAll === 'function') window.renderAll();
            if (typeof window.showToast === 'function') window.showToast(`✅ Added ${drafts.length} UPI transaction(s)!`, 'success');
          },
          7000
        );
      }
    } catch (e) {}
  }

  function renderNativeHealthBanner() {
    const banner = document.getElementById('notifNativeHealthBanner');
    if (!banner) return;
    if (!window.AndroidBridge || typeof window.AndroidBridge.getNotificationDiagnostics !== 'function') {
      banner.style.display = 'none';
      return;
    }
    try {
      const diag = JSON.parse(window.AndroidBridge.getNotificationDiagnostics() || '{}');
      const issues = [];
      if (diag.postNotificationsGranted === false) {
        issues.push('<button type="button" class="nr-btn" id="fixPostPermBtn" style="border-color:var(--rose);color:var(--rose);">Enable Notifications</button>');
      }
      if (diag.exactAlarmAllowed === false) {
        issues.push('<button type="button" class="nr-btn" id="fixExactAlarmBtn" style="border-color:var(--gold);color:var(--gold);">Allow Exact Alarms</button>');
      }
      if (diag.batteryOptimizationIgnored === false) {
        issues.push('<button type="button" class="nr-btn" id="fixBatteryOptBtn" style="border-color:var(--gold);color:var(--gold);">Unrestricted Battery</button>');
      }

      const listenerGranted = typeof window.AndroidBridge.isNotificationListenerGranted === 'function'
        ? window.AndroidBridge.isNotificationListenerGranted()
        : false;
      const upiEnabled = typeof window.AndroidBridge.isUpiCaptureEnabled === 'function'
        ? window.AndroidBridge.isUpiCaptureEnabled()
        : false;
      const upiPill = !listenerGranted
        ? '<button type="button" class="nr-btn" id="upiAccessBtn" style="border-color:#38bdf8;color:#38bdf8;">📲 Enable UPI Capture</button>'
        : `<button type="button" class="nr-btn" id="upiToggleBtn" style="border-color:${upiEnabled ? 'var(--emerald)' : 'var(--border)'};color:${upiEnabled ? 'var(--emerald)' : 'var(--text-2)'};">${upiEnabled ? '📲 UPI Capture: ON' : '📲 UPI Capture: OFF'}</button>`;

      banner.style.display = 'block';
      if (!issues.length) {
        banner.innerHTML = `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;color:var(--emerald,#34d399);">
          <span>✅ Android Exact Alarms Ready · <strong>${Number(diag.scheduledExactAlarms || 0)}</strong> upcoming alarm(s) armed</span>
          ${upiPill}
        </div>`;
      } else {
        banner.innerHTML = `<div style="display:flex;flex-direction:column;gap:6px;">
          <div style="color:var(--gold,#fbbf24);font-weight:600;">⚡ Enable permissions so reminders fire even when closed:</div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;">${issues.join('')}${upiPill}</div>
        </div>`;
        document.getElementById('fixPostPermBtn')?.addEventListener('click', () => window.AndroidBridge.openAppNotificationSettings());
        document.getElementById('fixExactAlarmBtn')?.addEventListener('click', () => window.AndroidBridge.openExactAlarmSettings());
        document.getElementById('fixBatteryOptBtn')?.addEventListener('click', () => window.AndroidBridge.openBatteryOptimizationSettings());
      }
      document.getElementById('upiAccessBtn')?.addEventListener('click', () => {
        window.AndroidBridge.setUpiCaptureEnabled?.(true);
        window.AndroidBridge.openNotificationListenerSettings?.();
      });
      document.getElementById('upiToggleBtn')?.addEventListener('click', () => {
        window.AndroidBridge.setUpiCaptureEnabled?.(!upiEnabled);
        renderNativeHealthBanner();
      });
    } catch (e) {
      banner.style.display = 'none';
    }
  }

  function triggerSelfTestNotification() {
    if (window.AndroidBridge && typeof window.AndroidBridge.scheduleTestNotification === 'function') {
      window.AndroidBridge.scheduleTestNotification(
        5,
        'LedgerMate Deep-Link Test',
        'Opening Credit Cards directly — tap to verify screen routing!',
        './?route=credit-cards#page-credit-cards'
      );
      showToast?.('⏰ Native test alert armed for 5s! Close/minimize app to test.', 'success');
      return;
    }
    sendBrowserNotification('LedgerMate Test Notification', 'Tap to open Reminders directly!', {
      tag: 'lm-web-test-' + Date.now(),
      url: './?route=notifications'
    });
    showToast?.('🔔 Test notification dispatched!', 'success');
  }

  window.LM_Notifications = {
    buildUnifiedAlertItems,
    buildNativeSyncPayload,
    syncRemindersToNative,
    reconcilePendingNativeActions,
    triggerSelfTestNotification,
    checkAllNotifications,
    renderNotifications,
    showRemindersModal,
    getNotifPrefs,
    saveNotifPrefs,
    isAllowedAlertTime,
    payAndCompleteReminder,
    snoozeReminder,
    snoozeReminderByPreset,
    snoozeAllOverdue,
    clearCompletedReminders,
    handleRecurringForReminder,
    toggleReminderCompleted
  };
})();
