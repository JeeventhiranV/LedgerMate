/**
 * LedgerMate – CreditCardsService.js
 * ─────────────────────────────────────────────────────────────
 * Credit Cards Service Layer.
 * Manages cards state, CRUD operations, statement & due date countdowns,
 * credit utilization metrics, bill payments, and cloud/IndexedDB persistence.
 * Exposes: window.LM_CreditCardsService
 * ─────────────────────────────────────────────────────────────
 */
(function () {
  'use strict';

  var _cards = [];
  var _isInitialized = false;
  var _initPromise = null;

  function _daysInMonth(year, monthZeroBased) {
    return new Date(year, monthZeroBased + 1, 0).getDate();
  }

  function _clampedDate(year, monthZeroBased, day) {
    // Adjust year/month automatically via Date(year, month, 1) before clamping day
    var anchor = new Date(year, monthZeroBased, 1);
    var y = anchor.getFullYear();
    var m = anchor.getMonth();
    var maxDay = _daysInMonth(y, m);
    var safeDay = Math.min(Math.max(1, parseInt(day, 10) || 1), maxDay);
    return new Date(y, m, safeDay);
  }

  function _toLocalYMD(dt) {
    if (!dt || isNaN(dt.getTime())) return '';
    return dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0');
  }

  function _defaultAlertSettings(card) {
    var existing = (card && card.alert_settings && typeof card.alert_settings === 'object') ? card.alert_settings : {};
    return {
      statementAlert: existing.statementAlert !== false,
      preStatementUtilAlert: existing.preStatementUtilAlert !== false,
      utilThresholdPct: Math.min(90, Math.max(10, parseInt(existing.utilThresholdPct, 10) || 30)),
      dueLeadDays: Array.isArray(existing.dueLeadDays) && existing.dueLeadDays.length ? existing.dueLeadDays : [3, 1, 0],
      alertTime: /^\d{2}:\d{2}$/.test(String(existing.alertTime || '')) ? String(existing.alertTime) : '09:30'
    };
  }

  function _ccRemUnchanged(a, b) {
    return !!a && !!b &&
      a.title === b.title &&
      a.dueDate === b.dueDate &&
      a.time === b.time &&
      Number(a.leadMinutes || 0) === Number(b.leadMinutes || 0) &&
      a.priority === b.priority &&
      a.note === b.note &&
      a.tag === b.tag &&
      !!a.completed === !!b.completed &&
      String(a.completedCycleDate || '') === String(b.completedCycleDate || '');
  }

  function _getProfileId() {
    return window.LM_Auth?.getCurrentUserId?.() || 'default';
  }

  function _generateId() {
    return 'cc_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
  }

  function _round2(n) {
    return Math.round((Number(n) || 0) * 100) / 100;
  }

  var CreditCardsService = {
    /**
     * Initialize service from IndexedDB or state cache
     */
    init: async function () {
      if (_initPromise) return _initPromise;
      _initPromise = (async function () {
        try {
          if (typeof window.getAll === 'function') {
            var loaded = await window.getAll('credit_cards');
            if (Array.isArray(loaded)) {
              _cards = loaded;
              if (typeof state === 'object') {
                state.credit_cards = _cards;
              }
            }
          } else if (typeof state === 'object' && Array.isArray(state.credit_cards)) {
            _cards = state.credit_cards;
          }
        } catch (err) {
          console.warn('[CreditCardsService] init error, falling back to state:', err);
          if (typeof state === 'object' && Array.isArray(state.credit_cards)) {
            _cards = state.credit_cards;
          }
        }
        _isInitialized = true;
        try {
          await CreditCardsService.syncReminders();
        } catch (e) {
          console.warn('[CreditCardsService] syncReminders error during init:', e);
        }
        return _cards;
      })();
      try { return await _initPromise; } finally { _initPromise = null; }
    },

    /**
     * Split card balance into Billed Statement Due (payable now) vs Unbilled Spend (next cycle)
     */
    getDueBreakdown: function (card) {
      if (!card) return { totalDue: 0, statementDue: 0, unbilledSpend: 0, payableDue: 0, isSplitConfigured: false };
      var rawStmt = card.statement_due !== undefined && card.statement_due !== null
        ? card.statement_due
        : (card.statementDue !== undefined && card.statementDue !== null ? card.statementDue : null);
      var rawUnbilled = card.unbilled_spend !== undefined && card.unbilled_spend !== null
        ? card.unbilled_spend
        : (card.unbilledSpend !== undefined && card.unbilledSpend !== null ? card.unbilledSpend : null);
      var totalDue = _round2(Number(card.current_due ?? card.currentDue ?? card.currentBalance ?? rawStmt ?? 0));
      var hasExplicitSplit = rawStmt !== null;
      var statementDue = hasExplicitSplit ? _round2(Math.max(0, Number(rawStmt || 0))) : totalDue;
      var unbilledSpend = hasExplicitSplit
        ? _round2(Math.max(0, rawUnbilled !== null ? Number(rawUnbilled || 0) : (totalDue - statementDue)))
        : _round2(Math.max(0, Number(rawUnbilled || 0)));

      if (!hasExplicitSplit && unbilledSpend > 0 && totalDue >= unbilledSpend) {
        statementDue = _round2(totalDue - unbilledSpend);
      }
      var payableDue = statementDue > 0 ? statementDue : 0;
      return {
        totalDue: totalDue,
        statementDue: statementDue,
        unbilledSpend: unbilledSpend,
        payableDue: payableDue,
        isSplitConfigured: hasExplicitSplit || unbilledSpend > 0
      };
    },

    /**
     * Get all credit cards that have pending dues (current_due > 0)
     */
    getPendingCards: function () {
      var self = this;
      return _cards.filter(function (c) {
        if (c && c.is_active === false) return false;
        return Number(c.current_due || 0) > 0;
      }).sort(function (a, b) {
        var dueA = self.getDueCountdown(a);
        var dueB = self.getDueCountdown(b);
        if (dueA.isOverdue && !dueB.isOverdue) return -1;
        if (!dueA.isOverdue && dueB.isOverdue) return 1;
        return (dueA.daysUntilDue || 999) - (dueB.daysUntilDue || 999);
      });
    },

    /**
     * Get pending summary metrics for dashboard and notifications
     */
    getPendingSummary: function () {
      var pendingCards = this.getPendingCards();
      var totalPendingDue = 0;
      var totalStatementDue = 0;
      var totalUnbilledSpend = 0;
      var totalMinDue = 0;
      var overdueCount = 0;
      var dueSoonCount = 0;
      var statementTodayCount = 0;
      var statementSoonCount = 0;
      var self = this;

      var payableCards = [];
      pendingCards.forEach(function (c) {
        var brk = self.getDueBreakdown(c);
        totalPendingDue += brk.totalDue;
        totalStatementDue += brk.statementDue;
        totalUnbilledSpend += brk.unbilledSpend;
        if (brk.payableDue > 0) {
          payableCards.push(c);
          totalMinDue += Number(c.min_due || Math.round(brk.payableDue * 0.05));
          var cd = self.getDueCountdown(c);
          if (cd.isOverdue) overdueCount++;
          else if (cd.isDueSoon || cd.isDueToday) dueSoonCount++;
        }
      });

      var activeCards = _cards.filter(function (c) { return c && c.is_active !== false; });
      var statementCards = [];
      activeCards.forEach(function (c) {
        var st = self.getStatementCountdown(c);
        if (st.isStatementToday) {
          statementTodayCount++;
          statementCards.push({ card: c, statement: st });
        } else if (st.isStatementSoon) {
          statementSoonCount++;
          statementCards.push({ card: c, statement: st });
        }
      });

      var earliestDueCard = payableCards[0] || pendingCards[0] || null;
      var earliestDueInfo = earliestDueCard ? this.getDueCountdown(earliestDueCard) : null;

      return {
        pendingCards: pendingCards,
        payableCards: payableCards,
        pendingCount: pendingCards.length,
        payableCount: payableCards.length,
        totalPendingDue: _round2(totalPendingDue),
        totalStatementDue: _round2(totalStatementDue),
        totalUnbilledSpend: _round2(totalUnbilledSpend),
        totalMinDue: _round2(totalMinDue),
        overdueCount: overdueCount,
        dueSoonCount: dueSoonCount,
        statementTodayCount: statementTodayCount,
        statementSoonCount: statementSoonCount,
        statementCards: statementCards,
        earliestDueCard: earliestDueCard,
        earliestDueInfo: earliestDueInfo,
        hasPendingDues: pendingCards.length > 0,
        hasPayableDues: payableCards.length > 0,
        hasUrgentDues: overdueCount > 0 || dueSoonCount > 0 || statementTodayCount > 0
      };
    },

    /**
     * Synchronize credit card payment due, statement generation, and CIBIL utilization reminders
     */
    syncReminders: async function () {
      if (!Array.isArray(_cards)) return [];
      var self = this;
      var existingReminders = [];
      if (typeof window.getAll === 'function') {
        try {
          var loaded = await window.getAll('reminders');
          if (Array.isArray(loaded)) existingReminders = loaded;
        } catch (e) {
          existingReminders = (typeof state === 'object' && Array.isArray(state.reminders)) ? state.reminders : [];
        }
      } else if (typeof state === 'object' && Array.isArray(state.reminders)) {
        existingReminders = state.reminders;
      }

      var remindersMap = new Map();
      existingReminders.forEach(function (r) {
        if (r && r.id) remindersMap.set(String(r.id), r);
      });

      var changed = false;
      var now = new Date();
      var todayYMD = _toLocalYMD(now);

      var upsertManagedReminder = async function (remId, nextRem, preserveSnooze) {
        var existing = remindersMap.get(remId);
        // Respect active snooze or user customization inside the same billing cycle
        if (existing) {
          var isSnoozedFuture = existing.dueDate && existing.dueDate > nextRem.dueDate && existing.lastSnoozedAt;
          if (preserveSnooze && (existing.userCustomized || isSnoozedFuture) && !existing.completed) {
            nextRem.dueDate = existing.dueDate;
            if (existing.time) nextRem.time = existing.time;
            if (existing.leadMinutes !== undefined) nextRem.leadMinutes = existing.leadMinutes;
            nextRem.userCustomized = !!existing.userCustomized;
            nextRem.lastSnoozedAt = existing.lastSnoozedAt;
          }
          // Preserve completion if completed for this exact cycle date
          if (existing.completed && existing.completedCycleDate && existing.completedCycleDate === nextRem.dueDate) {
            nextRem.completed = true;
            nextRem.paid = true;
            nextRem.completedAt = existing.completedAt || new Date().toISOString();
            nextRem.completedCycleDate = existing.completedCycleDate;
          }
        }
        if (!_ccRemUnchanged(existing, nextRem)) {
          nextRem.updatedAt = new Date().toISOString();
          remindersMap.set(remId, nextRem);
          if (typeof window.put === 'function') {
            try { await window.put('reminders', nextRem); } catch (e) {}
          }
          changed = true;
        } else {
          remindersMap.set(remId, existing);
        }
      };

      var closeManagedReminder = async function (remId, cycleDate) {
        var existingRem = remindersMap.get(remId);
        if (existingRem && !existingRem.completed) {
          existingRem.completed = true;
          existingRem.paid = true;
          existingRem.completedAt = new Date().toISOString();
          if (cycleDate) existingRem.completedCycleDate = cycleDate;
          remindersMap.set(remId, existingRem);
          if (typeof window.put === 'function') {
            try { await window.put('reminders', existingRem); } catch (e) {}
          }
          changed = true;
        }
      };

      for (var i = 0; i < _cards.length; i++) {
        var card = _cards[i];
        if (!card || card.id == null) continue;
        var isActive = card.is_active !== false;
        var alertCfg = _defaultAlertSettings(card);
        var cardLabel = (card.card_name || 'Card') + ' (' + (card.bank_name || 'Bank') + ')';
        var last4 = card.last_4_digits || '0000';
        var brk = self.getDueBreakdown(card);
        var limit = Math.max(0, Number(card.credit_limit || 0));
        var utilPct = limit > 0 ? Math.round((brk.totalDue / limit) * 100) : 0;

        // 1. Payment Due Reminder (rem_cc_<card.id>)
        var payRemId = 'rem_cc_' + card.id;
        var dueInfo = self.getDueCountdown(card);
        if (isActive && brk.payableDue > 0 && dueInfo.nextDueDate && dueInfo.nextDueDate !== 'N/A' && dueInfo.nextDueDate !== 'Cleared') {
          var priority = (dueInfo.isOverdue || dueInfo.isDueToday) ? 'high' : dueInfo.isDueSoon ? 'medium' : 'low';
          var minDueVal = Number(card.min_due) || Math.round(brk.payableDue * 0.05);
          var leadDaysArr = Array.isArray(alertCfg.dueLeadDays) ? alertCfg.dueLeadDays.slice().sort(function (a, b) { return b - a; }) : [3, 1, 0];
          // Pick next appropriate leadMinutes (if due > 3d ahead and user enabled 3d or 1d lead, notify ahead; otherwise fire on due day)
          var selectedLeadMin = 0;
          for (var ldi = 0; ldi < leadDaysArr.length; ldi++) {
            var ld = Number(leadDaysArr[ldi] || 0);
            if (ld > 0 && dueInfo.daysUntilDue >= ld) {
              selectedLeadMin = ld * 1440;
              break;
            }
          }
          var autopayNote = card.autopay_enabled ? ' • ⚡ Auto-Pay Enabled (verify bank balance)' : '';
          var existingPay = remindersMap.get(payRemId);
          await upsertManagedReminder(payRemId, {
            id: payRemId,
            cardId: card.id,
            title: '💳 Pay ' + cardLabel + ' Bill',
            dueDate: dueInfo.nextDueDate,
            time: alertCfg.alertTime,
            leadMinutes: selectedLeadMin,
            amount: brk.payableDue,
            account: (state?.dropdowns?.accounts?.[0]) || 'Bank',
            priority: priority,
            tag: 'Credit Card',
            category: 'Credit Card Payment',
            note: 'Statement Due: ₹' + Math.round(brk.payableDue).toLocaleString('en-IN') +
              ' (Min: ₹' + Math.round(minDueVal).toLocaleString('en-IN') + ')' +
              (brk.unbilledSpend > 0 ? ' · Unbilled: ₹' + Math.round(brk.unbilledSpend).toLocaleString('en-IN') : '') +
              ' • •••• ' + last4 + autopayNote,
            completed: false,
            paid: false,
            autoRepeat: false,
            recurrence: 'none',
            createdAt: existingPay?.createdAt || new Date().toISOString(),
            updatedAt: existingPay?.updatedAt || new Date().toISOString()
          }, true);
        } else {
          await closeManagedReminder(payRemId, dueInfo.upcomingDueDate || dueInfo.nextDueDate);
        }

        // 2. Statement Generation Date Reminder (rem_cc_stmt_<card.id>)
        var stmtRemId = 'rem_cc_stmt_' + card.id;
        var stmtInfo = self.getStatementCountdown(card);
        if (isActive && alertCfg.statementAlert && card.statement_day && stmtInfo.nextStatementDate && stmtInfo.nextStatementDate !== 'N/A') {
          var stmtClosedForCycle = card.last_statement_closed_at && stmtInfo.nextStatementDate && card.last_statement_closed_at >= stmtInfo.nextStatementDate;
          if (stmtClosedForCycle) {
            await closeManagedReminder(stmtRemId, stmtInfo.nextStatementDate);
          } else {
            var existingStmt = remindersMap.get(stmtRemId);
            await upsertManagedReminder(stmtRemId, {
              id: stmtRemId,
              cardId: card.id,
              title: '📄 ' + cardLabel + ' Statement Day',
              dueDate: stmtInfo.nextStatementDate,
              time: alertCfg.alertTime,
              leadMinutes: 0,
              amount: 0,
              priority: stmtInfo.isStatementToday ? 'high' : 'medium',
              tag: 'Card Statement',
              category: 'Credit Card Statement',
              note: (brk.unbilledSpend > 0
                ? 'Unbilled Spend: ₹' + Math.round(brk.unbilledSpend).toLocaleString('en-IN') + ' ready to bill — '
                : 'Statement generates on day ' + card.statement_day + ' — ') +
                'Confirm bill amount or import bank statement • •••• ' + last4,
              completed: false,
              paid: false,
              autoRepeat: false,
              recurrence: 'none',
              createdAt: existingStmt?.createdAt || new Date().toISOString(),
              updatedAt: existingStmt?.updatedAt || new Date().toISOString()
            }, true);
          }
        } else {
          await closeManagedReminder(stmtRemId, stmtInfo.nextStatementDate);
        }

        // 3. Pre-Statement CIBIL / Credit Utilization Alert (rem_cc_cibil_<card.id>)
        var cibilRemId = 'rem_cc_cibil_' + card.id;
        var utilLimit = alertCfg.utilThresholdPct || 30;
        if (isActive && alertCfg.preStatementUtilAlert && card.statement_day && limit > 0 && utilPct >= utilLimit && stmtInfo.daysUntilStatement !== null && stmtInfo.daysUntilStatement > 0) {
          var stmtDt = _clampedDate(
            parseInt(stmtInfo.nextStatementDate.slice(0, 4), 10),
            parseInt(stmtInfo.nextStatementDate.slice(5, 7), 10) - 1,
            parseInt(stmtInfo.nextStatementDate.slice(8, 10), 10)
          );
          var preStmtDt = new Date(stmtDt.getFullYear(), stmtDt.getMonth(), stmtDt.getDate() - 2);
          var preStmtYMD = _toLocalYMD(preStmtDt);
          if (preStmtYMD < todayYMD) preStmtYMD = todayYMD;
          var excessOver30 = Math.max(0, Math.round(brk.totalDue - (limit * (utilLimit / 100))));
          var existingCibil = remindersMap.get(cibilRemId);
          await upsertManagedReminder(cibilRemId, {
            id: cibilRemId,
            cardId: card.id,
            title: '⚠️ CIBIL Utilization Alert: ' + (card.card_name || 'Card') + ' at ' + utilPct + '%',
            dueDate: preStmtYMD,
            time: alertCfg.alertTime,
            leadMinutes: 0,
            amount: excessOver30,
            priority: utilPct >= 50 ? 'high' : 'medium',
            tag: 'CIBIL Alert',
            category: 'Credit Health',
            note: 'Statement generates ' + stmtInfo.nextStatementDate + '. Pay ₹' + excessOver30.toLocaleString('en-IN') + ' early to drop below ' + utilLimit + '% before bureau reporting.',
            completed: false,
            paid: false,
            autoRepeat: false,
            recurrence: 'none',
            createdAt: existingCibil?.createdAt || new Date().toISOString(),
            updatedAt: existingCibil?.updatedAt || new Date().toISOString()
          }, true);
        } else {
          await closeManagedReminder(cibilRemId, stmtInfo.nextStatementDate);
        }
      }

      var allReminders = Array.from(remindersMap.values());
      if (typeof state === 'object') {
        state.reminders = allReminders;
      }

      if (changed && window.LM_Bus) {
        window.LM_Bus.emit('lm:data:changed', { store: 'reminders' });
      }

      return allReminders;
    },

    /**
     * Get all credit cards sorted by urgency: Overdue -> Due Soon -> Utilization High-to-Low
     */
    getAllCards: function () {
      var self = this;
      return _cards.slice().sort(function (a, b) {
        var dueA = self.getDueCountdown(a);
        var dueB = self.getDueCountdown(b);

        // Overdue first
        if (dueA.isOverdue && !dueB.isOverdue) return -1;
        if (!dueA.isOverdue && dueB.isOverdue) return 1;

        // Due soon (< 5 days) next
        if (dueA.isDueSoon && !dueB.isDueSoon) return -1;
        if (!dueA.isDueSoon && dueB.isDueSoon) return 1;

        // Paid / no due cards last
        if (dueA.isPaid && !dueB.isPaid) return 1;
        if (!dueA.isPaid && dueB.isPaid) return -1;

        // Otherwise higher utilization first
        var utilA = (Number(a.current_due || 0) / Math.max(1, Number(a.credit_limit || 1)));
        var utilB = (Number(b.current_due || 0) / Math.max(1, Number(b.credit_limit || 1)));
        return utilB - utilA;
      });
    },

    /**
     * Get single card by ID
     */
    getCardById: function (id) {
      return _cards.find(function (c) { return String(c.id) === String(id); }) || null;
    },

    /**
     * Calculate Statement countdown, last statement date, and next statement date (short-month safe)
     */
    getStatementCountdown: function (card, refDate) {
      var rawStmtDay = card && (card.statement_day || card.statementDay || card.statementDate);
      if (!card || !rawStmtDay) {
        return {
          nextStatementDate: 'N/A',
          lastStatementDate: 'N/A',
          daysUntilStatement: null,
          isStatementToday: false,
          isStatementSoon: false,
          cycleProgressPct: 0
        };
      }

      var day = Math.min(31, Math.max(1, parseInt(rawStmtDay, 10) || 1));
      var now = refDate ? new Date(refDate) : new Date();
      var currentYear = now.getFullYear();
      var currentMonth = now.getMonth();
      var startOfToday = new Date(currentYear, currentMonth, now.getDate());

      var thisMonthStatement = _clampedDate(currentYear, currentMonth, day);
      var nextStatement;
      var lastStatement;

      if (startOfToday.getTime() <= thisMonthStatement.getTime()) {
        nextStatement = thisMonthStatement;
        lastStatement = _clampedDate(currentYear, currentMonth - 1, day);
      } else {
        lastStatement = thisMonthStatement;
        nextStatement = _clampedDate(currentYear, currentMonth + 1, day);
      }

      var msPerDay = 1000 * 60 * 60 * 24;
      var diffDays = Math.round((nextStatement.getTime() - startOfToday.getTime()) / msPerDay);
      var spanDays = Math.max(1, Math.round((nextStatement.getTime() - lastStatement.getTime()) / msPerDay));
      var elapsedDays = Math.max(0, Math.round((startOfToday.getTime() - lastStatement.getTime()) / msPerDay));
      var cycleProgressPct = Math.min(100, Math.max(4, Math.round((elapsedDays / spanDays) * 100)));

      return {
        nextStatementDate: _toLocalYMD(nextStatement),
        lastStatementDate: _toLocalYMD(lastStatement),
        daysUntilStatement: diffDays,
        isStatementToday: diffDays === 0,
        isStatementSoon: diffDays > 0 && diffDays <= 3,
        cycleProgressPct: cycleProgressPct
      };
    },

    /**
     * Compute true billing cycle progress & due marker percentages for card visual bar
     */
    getCycleTimeline: function (card, refDate) {
      var stmt = this.getStatementCountdown(card, refDate);
      var due = this.getDueCountdown(card, refDate);
      var now = refDate ? new Date(refDate) : new Date();
      var startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());

      var progressPct = stmt.cycleProgressPct || 10;
      var dueMarkerPct = null;

      if (stmt.lastStatementDate !== 'N/A' && stmt.nextStatementDate !== 'N/A' && due.upcomingDueDate && due.upcomingDueDate !== 'N/A') {
        var parseLocal = function (ymd) {
          var p = ymd.split('-');
          return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
        };
        var ls = parseLocal(stmt.lastStatementDate);
        var ns = parseLocal(stmt.nextStatementDate);
        var ud = parseLocal(due.upcomingDueDate);
        var span = Math.max(1, ns.getTime() - ls.getTime());
        progressPct = Math.min(100, Math.max(4, Math.round(((startOfToday.getTime() - ls.getTime()) / span) * 100)));
        if (ud >= ls && ud <= ns) {
          dueMarkerPct = Math.min(95, Math.max(8, Math.round(((ud.getTime() - ls.getTime()) / span) * 100)));
        }
      }

      return {
        progressPct: progressPct,
        dueMarkerPct: dueMarkerPct,
        statement: stmt,
        due: due
      };
    },

    /**
     * Calculate Payment Due countdown, overdue status, and upcoming schedule even when cleared
     */
    getDueCountdown: function (card, refDate) {
      var brk = this.getDueBreakdown(card);
      var hasAnyDue = brk.totalDue > 0;
      var hasPayableDue = brk.payableDue > 0;
      var isPaid = !hasPayableDue && !hasAnyDue;
      var rawDueDay = card && (card.due_day || card.dueDay || card.dueDate);

      if (!card || !rawDueDay) {
        return {
          nextDueDate: 'N/A',
          upcomingDueDate: 'N/A',
          daysUntilDue: 999,
          daysUntilUpcomingDue: null,
          isOverdue: false,
          isDueToday: false,
          isDueSoon: false,
          isPaid: !hasAnyDue,
          isUnbilledOnly: !hasPayableDue && hasAnyDue,
          statusText: !hasAnyDue ? 'No Due / Cleared' : (!hasPayableDue ? 'Unbilled Cycle Spend' : 'Due date not set')
        };
      }

      var day = Math.min(31, Math.max(1, parseInt(rawDueDay, 10) || 1));
      var now = refDate ? new Date(refDate) : new Date();
      var currentYear = now.getFullYear();
      var currentMonth = now.getMonth();
      var startOfToday = new Date(currentYear, currentMonth, now.getDate());
      var msPerDay = 1000 * 60 * 60 * 24;

      var thisMonthDue = _clampedDate(currentYear, currentMonth, day);
      var upcomingDue = (startOfToday.getTime() <= thisMonthDue.getTime())
        ? thisMonthDue
        : _clampedDate(currentYear, currentMonth + 1, day);
      var daysUntilUpcoming = Math.round((upcomingDue.getTime() - startOfToday.getTime()) / msPerDay);
      var upcomingDueYMD = _toLocalYMD(upcomingDue);

      // If user has ₹0 payable due (either all cleared OR only unbilled post-statement swipes)
      if (!hasPayableDue) {
        var unbilledDueDate = upcomingDue;
        if (hasAnyDue && brk.unbilledSpend > 0 && card.statement_day) {
          var sDay = Math.min(31, Math.max(1, parseInt(card.statement_day, 10) || 15));
          var stmtInfo = this.getStatementCountdown(card, now);
          if (stmtInfo.nextStatementDate !== 'N/A') {
            var sp = stmtInfo.nextStatementDate.split('-');
            unbilledDueDate = day > sDay
              ? _clampedDate(Number(sp[0]), Number(sp[1]) - 1, day)
              : _clampedDate(Number(sp[0]), Number(sp[1]), day);
          }
        }
        return {
          nextDueDate: isPaid ? 'Cleared' : _toLocalYMD(unbilledDueDate),
          upcomingDueDate: _toLocalYMD(unbilledDueDate),
          daysUntilDue: isPaid ? 999 : Math.round((unbilledDueDate.getTime() - startOfToday.getTime()) / msPerDay),
          daysUntilUpcomingDue: daysUntilUpcoming,
          isOverdue: false,
          isDueToday: false,
          isDueSoon: false,
          isPaid: isPaid,
          isUnbilledOnly: !isPaid,
          statusText: isPaid ? 'Cleared • Next due ' + upcomingDueYMD : 'Next Cycle • Due ' + _toLocalYMD(unbilledDueDate)
        };
      }

      // Active statement/payable due
      var dueDate;
      if (startOfToday.getTime() <= thisMonthDue.getTime()) {
        dueDate = thisMonthDue;
      } else {
        var daysPast = Math.round((startOfToday.getTime() - thisMonthDue.getTime()) / msPerDay);
        if (daysPast <= 25) {
          dueDate = thisMonthDue; // Overdue for current month
        } else {
          dueDate = _clampedDate(currentYear, currentMonth + 1, day);
        }
      }

      var diffDays = Math.round((dueDate.getTime() - startOfToday.getTime()) / msPerDay);
      var isOverdue = diffDays < 0;
      var isDueToday = diffDays === 0;
      var isDueSoon = diffDays > 0 && diffDays <= 5;

      var statusText = '';
      if (isOverdue) {
        statusText = Math.abs(diffDays) + 'd OVERDUE';
      } else if (isDueToday) {
        statusText = 'Due TODAY';
      } else if (diffDays === 1) {
        statusText = 'Due TOMORROW';
      } else {
        statusText = 'Due in ' + diffDays + ' days';
      }

      return {
        nextDueDate: _toLocalYMD(dueDate),
        upcomingDueDate: upcomingDueYMD,
        daysUntilDue: diffDays,
        daysUntilUpcomingDue: daysUntilUpcoming,
        isOverdue: isOverdue,
        isDueToday: isDueToday,
        isDueSoon: isDueSoon,
        isPaid: false,
        isUnbilledOnly: false,
        statusText: statusText
      };
    },

    /**
     * Add a new Credit Card
     */
    addCard: async function (data) {
      var limit = _round2(data.credit_limit || 0);
      var hasSplit = data.statement_due !== undefined || data.unbilled_spend !== undefined;
      var statementDue = hasSplit ? _round2(data.statement_due || 0) : _round2(data.current_due || 0);
      var unbilledSpend = _round2(data.unbilled_spend || 0);
      var due = hasSplit ? _round2(statementDue + unbilledSpend) : _round2(data.current_due || 0);
      var minDue = data.min_due !== undefined && data.min_due !== '' ? _round2(data.min_due) : Math.round(statementDue * 0.05);
      var avail = _round2(data.available_limit !== undefined ? data.available_limit : Math.max(0, limit - due));

      var perksList = [];
      if (Array.isArray(data.perks)) {
        perksList = data.perks;
      } else if (typeof data.perks === 'string' && data.perks.trim()) {
        perksList = data.perks.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
      }

      var newCard = {
        id: data.id || _generateId(),
        profile: _getProfileId(),
        card_name: (data.card_name || 'My Credit Card').trim(),
        bank_name: (data.bank_name || 'Bank').trim(),
        card_network: data.card_network || 'Visa',
        last_4_digits: String(data.last_4_digits || '0000').slice(-4),
        credit_limit: limit,
        available_limit: avail,
        current_due: due,
        statement_due: statementDue,
        unbilled_spend: unbilledSpend,
        min_due: minDue,
        statement_day: Math.min(31, Math.max(1, parseInt(data.statement_day, 10) || 15)),
        due_day: Math.min(31, Math.max(1, parseInt(data.due_day, 10) || 5)),
        autopay_enabled: !!data.autopay_enabled,
        alert_settings: _defaultAlertSettings(data),
        reward_points: Math.max(0, parseInt(data.reward_points, 10) || 0),
        annual_fee: _round2(data.annual_fee || 0),
        fee_waiver_target: _round2(data.fee_waiver_target || 0),
        expiry_date: (data.expiry_date || '').trim(),
        bank_helpline: (data.bank_helpline || '').trim(),
        color_theme: data.color_theme || 'theme-midnight',
        notes: (data.notes || '').trim(),
        cvv: (data.cvv || '').trim(),
        contactless_enabled: data.contactless_enabled !== false,
        international_enabled: !!data.international_enabled,
        lounge_total: parseInt(data.lounge_total, 10) || 0,
        lounge_used: parseInt(data.lounge_used, 10) || 0,
        milestone_target: _round2(data.milestone_target || 0),
        milestone_spent: _round2(data.milestone_spent || 0),
        milestone_reward: (data.milestone_reward || '').trim(),
        perks: perksList,
        payment_history: Array.isArray(data.payment_history) ? data.payment_history : [],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };

      if (typeof window.put === 'function') {
        try {
          await window.put('credit_cards', newCard);
        } catch (e) {
          console.warn('[CreditCardsService] put error:', e);
        }
      }

      var existingIdx = _cards.findIndex(function (c) { return String(c.id) === String(newCard.id); });
      if (existingIdx >= 0) {
        _cards[existingIdx] = newCard;
      } else {
        _cards.push(newCard);
      }
      if (typeof state === 'object') {
        state.credit_cards = _cards;
      }

      try {
        await this.syncReminders();
      } catch (e) {}

      if (window.LM_Bus) {
        window.LM_Bus.emit('lm:data:changed', { store: 'credit_cards' });
      }

      return newCard;
    },

    /**
     * Update an existing Credit Card
     */
    updateCard: async function (id, data) {
      var index = _cards.findIndex(function (c) { return String(c.id) === String(id); });
      if (index === -1) throw new Error('Card not found');

      var existing = _cards[index];
      var limit = data.credit_limit !== undefined ? _round2(data.credit_limit) : existing.credit_limit;
      var exBrk = this.getDueBreakdown(existing);
      var statementDue = data.statement_due !== undefined ? _round2(Math.max(0, data.statement_due)) : exBrk.statementDue;
      var unbilledSpend = data.unbilled_spend !== undefined ? _round2(Math.max(0, data.unbilled_spend)) : exBrk.unbilledSpend;
      var due;
      if (data.statement_due !== undefined || data.unbilled_spend !== undefined) {
        due = _round2(statementDue + unbilledSpend);
      } else if (data.current_due !== undefined) {
        due = _round2(Math.max(0, data.current_due));
        // If total current_due edited directly without specifying split, adjust statement_due cleanly
        statementDue = _round2(Math.max(0, due - unbilledSpend));
      } else {
        due = existing.current_due;
      }
      var minDue = data.min_due !== undefined ? _round2(data.min_due) : existing.min_due;
      var avail = data.available_limit !== undefined ? _round2(data.available_limit) : Math.max(0, _round2(limit - due));
      var alertSettings = data.alert_settings ? _defaultAlertSettings({ alert_settings: Object.assign({}, existing.alert_settings || {}, data.alert_settings) }) : _defaultAlertSettings(existing);

      var perksList = existing.perks || [];
      if (data.perks !== undefined) {
        if (Array.isArray(data.perks)) {
          perksList = data.perks;
        } else if (typeof data.perks === 'string') {
          perksList = data.perks.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
        }
      }

      var updated = Object.assign({}, existing, data, {
        credit_limit: limit,
        current_due: due,
        statement_due: statementDue,
        unbilled_spend: unbilledSpend,
        min_due: minDue,
        available_limit: avail,
        alert_settings: alertSettings,
        perks: perksList,
        payment_history: Array.isArray(data.payment_history) ? data.payment_history : (existing.payment_history || []),
        updated_at: new Date().toISOString()
      });

      if (typeof window.put === 'function') {
        try {
          await window.put('credit_cards', updated);
        } catch (e) {
          console.warn('[CreditCardsService] put update error:', e);
        }
      }

      _cards[index] = updated;
      if (typeof state === 'object') {
        state.credit_cards = _cards;
      }

      try {
        await this.syncReminders();
      } catch (e) {}

      if (window.LM_Bus) {
        window.LM_Bus.emit('lm:data:changed', { store: 'credit_cards' });
      }

      return updated;
    },

    /**
     * Delete a Credit Card
     */
    deleteCard: async function (id) {
      _cards = _cards.filter(function (c) { return String(c.id) !== String(id); });
      if (typeof state === 'object') {
        state.credit_cards = _cards;
      }

      var remIds = ['rem_cc_' + id, 'rem_cc_stmt_' + id, 'rem_cc_cibil_' + id];
      if (typeof window.del === 'function') {
        try {
          await window.del('credit_cards', id);
          for (var ri = 0; ri < remIds.length; ri++) {
            try { await window.del('reminders', remIds[ri]); } catch (re) {}
          }
        } catch (e) {
          console.warn('[CreditCardsService] del error:', e);
        }
      } else if (window.db) {
        try {
          var t = window.db.transaction('credit_cards', 'readwrite');
          t.objectStore('credit_cards').delete(id);
        } catch (e) {}
        try {
          var tr = window.db.transaction('reminders', 'readwrite');
          remIds.forEach(function (rId) { tr.objectStore('reminders').delete(rId); });
        } catch (e) {}
      }

      if (typeof state === 'object' && Array.isArray(state.reminders)) {
        state.reminders = state.reminders.filter(function (r) {
          return remIds.indexOf(String(r.id)) === -1 && String(r.cardId) !== String(id);
        });
      }

      if (window.LM_Bus) {
        window.LM_Bus.emit('lm:data:changed', { store: 'credit_cards' });
        window.LM_Bus.emit('lm:data:changed', { store: 'reminders' });
      }

      return true;
    },

    /**
     * Record a Credit Card Spend (defaults to unbilled_spend unless billed: true) & update milestone
     */
    recordCardSwipe: async function (cardId, spendAmount, options) {
      var card = this.getCardById(cardId);
      if (!card) return null;
      var amt = _round2(Math.max(0, Number(spendAmount) || 0));
      if (amt <= 0) return card;

      var brk = this.getDueBreakdown(card);
      var isBilled = !!(options && options.billed);
      var newStmtDue = isBilled ? _round2(brk.statementDue + amt) : brk.statementDue;
      var newUnbilled = isBilled ? brk.unbilledSpend : _round2(brk.unbilledSpend + amt);
      var newTotal = _round2(newStmtDue + newUnbilled);
      var newAvail = Math.max(0, _round2(Number(card.credit_limit || 0) - newTotal));
      var newMilestone = _round2(Number(card.milestone_spent || 0) + amt);

      return await this.updateCard(card.id, {
        statement_due: newStmtDue,
        unbilled_spend: newUnbilled,
        current_due: newTotal,
        available_limit: newAvail,
        milestone_spent: newMilestone
      });
    },

    /**
     * Close / Confirm Current Billing Statement Cycle: rolls unbilled_spend into billed statement_due
     */
    closeStatementCycle: async function (cardId, confirmedBillAmount, minDueOverride) {
      var card = this.getCardById(cardId);
      if (!card) throw new Error('Card not found');
      var brk = this.getDueBreakdown(card);
      var rolledTotal = _round2(brk.statementDue + brk.unbilledSpend);
      var finalBill = (confirmedBillAmount !== undefined && confirmedBillAmount !== null && confirmedBillAmount !== '')
        ? _round2(Math.max(0, Number(confirmedBillAmount)))
        : rolledTotal;
      var nextMinDue = (minDueOverride !== undefined && minDueOverride !== null && minDueOverride !== '')
        ? _round2(Math.max(0, Number(minDueOverride)))
        : (finalBill <= 0 ? 0 : Math.min(finalBill, _round2(finalBill * 0.05)));
      var closedYMD = _toLocalYMD(new Date());

      await this.updateCard(card.id, {
        statement_due: finalBill,
        unbilled_spend: 0,
        current_due: finalBill,
        min_due: nextMinDue,
        available_limit: Math.max(0, _round2(Number(card.credit_limit || 0) - finalBill)),
        last_statement_closed_at: closedYMD
      });

      if (window.LM_Bus) {
        window.LM_Bus.emit('lm:card:updated', { cardId: card.id, action: 'statement_closed' });
      }
      if (typeof showToast === 'function') {
        showToast('📄 Statement confirmed for ' + card.card_name + ': ₹' + finalBill.toLocaleString('en-IN'), 'success');
      }
      return this.getCardById(card.id);
    },

    /**
     * Pay Credit Card Bill
     * Optionally creates a transaction in 'transactions' store to deduct bank balance
     */
    payCardBill: async function (paymentInfo) {
      var cardId = paymentInfo.cardId;
      var amount = _round2(paymentInfo.amount || 0);
      var paymentDate = paymentInfo.paymentDate || _toLocalYMD(new Date());
      var accountId = paymentInfo.accountId || (state.dropdowns?.accounts?.[0] || 'Bank');
      var recordAsTransaction = paymentInfo.recordAsTransaction !== false;

      var card = this.getCardById(cardId);
      if (!card) throw new Error('Card not found for bill payment');
      if (amount <= 0) throw new Error('Payment amount must be greater than ₹0');

      var brk = this.getDueBreakdown(card);
      var payTowardsStmt = Math.min(brk.statementDue, amount);
      var remainder = _round2(amount - payTowardsStmt);
      var newStmtDue = _round2(Math.max(0, brk.statementDue - payTowardsStmt));
      var newUnbilled = _round2(Math.max(0, brk.unbilledSpend - remainder));
      var newDue = _round2(newStmtDue + newUnbilled);
      var newAvail = Math.max(0, _round2(Number(card.credit_limit || 0) - newDue));
      var newMinDue = newStmtDue <= 0 ? 0 : Math.min(newStmtDue, _round2(newStmtDue * 0.05));

      var history = Array.isArray(card.payment_history) ? card.payment_history.slice() : [];
      history.unshift({
        id: 'pay_' + Date.now(),
        date: paymentDate,
        amount: amount,
        accountId: accountId,
        remainingDue: newDue,
        remainingStatementDue: newStmtDue,
        timestamp: new Date().toISOString()
      });
      if (history.length > 20) history = history.slice(0, 20);

      await this.updateCard(card.id, {
        statement_due: newStmtDue,
        unbilled_spend: newUnbilled,
        current_due: newDue,
        available_limit: newAvail,
        min_due: newMinDue,
        payment_history: history
      });

      // Optionally record an expense or bill payment transaction
      if (recordAsTransaction) {
        if (window.LM_InterlinkEngine && typeof window.LM_InterlinkEngine.recordInterlinkedTx === 'function') {
          await window.LM_InterlinkEngine.recordInterlinkedTx({
            sourceModule: window.LM_InterlinkEngine.MODULES.CREDIT_CARDS,
            sourceId: card.id,
            refType: window.LM_InterlinkEngine.REF_TYPES.CARD_BILL,
            entityName: (card.card_name || 'Credit Card') + ' (•••• ' + (card.last_4_digits || '0000') + ')',
            date: paymentDate,
            type: 'out',
            amount: amount,
            category: 'Credit Card Payment',
            account: accountId,
            note: 'Credit Card Bill Payment - ' + (card.card_name || 'Card') + ' (•••• ' + (card.last_4_digits || '0000') + ')',
            extraData: { cardId: card.id, last4: card.last_4_digits, remainingDue: newDue }
          });
        } else {
          var tx = {
            id: typeof uid === 'function' ? uid('tx') : ('tx_' + Date.now()),
            date: paymentDate,
            type: 'out',
            amount: amount,
            category: 'Bills',
            account: accountId,
            note: 'Credit Card Bill Payment - ' + (card.card_name || 'Card') + ' (•••• ' + (card.last_4_digits || '0000') + ')',
            profile: _getProfileId(),
            createdAt: new Date().toISOString()
          };

          if (typeof window.put === 'function') {
            try { await window.put('transactions', tx); } catch (e) {}
          }
          if (typeof state === 'object' && Array.isArray(state.transactions)) {
            state.transactions.push(tx);
          }
          if (window.LM_Bus) window.LM_Bus.emit('lm:data:changed', { store: 'transactions' });
        }

        var _lmUid = window.LM_Auth?.getCurrentUserId() || 'default';
        var _activePage = localStorage.getItem('lm_u_' + _lmUid + '_lastPage') || localStorage.getItem('ledgerMate_lastPage') || 'credit-cards';
        if (_activePage === 'dashboard' && typeof renderAll === 'function') {
          renderAll();
        } else if (typeof refreshRecentList === 'function') {
          try { refreshRecentList(); } catch(e) {}
        }
      }

      if (typeof showToast === 'function') {
        showToast('✅ Bill payment of ₹' + amount.toLocaleString('en-IN') + ' recorded for ' + card.card_name, 'success');
      }

      if (window.LM_Bus) {
        window.LM_Bus.emit('lm:cc:paid', { cardId: card.id, amount: amount, remainingDue: newDue });
        window.LM_Bus.emit('lm:card:updated', { cardId: card.id, action: 'paid' });
      }

      return { success: true, remainingDue: newDue, card: this.getCardById(cardId) };
    },

    /**
     * Log an airport lounge visit on a credit card
     */
    logLoungeVisit: async function (cardId) {
      var card = this.getCardById(cardId);
      if (!card) return null;
      var total = parseInt(card.lounge_total, 10) || 0;
      var used = parseInt(card.lounge_used, 10) || 0;
      if (total > 0 && used >= total) {
        if (typeof showToast === 'function') showToast('⚠️ All ' + total + ' lounge visits already used for ' + card.card_name, 'warning');
        return card;
      }
      var newUsed = used + 1;
      await this.updateCard(cardId, { lounge_used: newUsed });
      if (typeof showToast === 'function') {
        showToast('✈️ Lounge visit logged! (' + newUsed + '/' + (total || '∞') + ' used)', 'success');
      }
      return this.getCardById(cardId);
    },

    /**
     * Reset lounge visits (e.g. at start of new quarter or year)
     */
    resetLoungeVisits: async function (cardId) {
      var card = this.getCardById(cardId);
      if (!card) return null;
      await this.updateCard(cardId, { lounge_used: 0 });
      if (typeof showToast === 'function') showToast('🔄 Lounge visits reset to 0 for ' + card.card_name, 'info');
      return this.getCardById(cardId);
    },

    /**
     * Update milestone progress
     */
    updateMilestoneProgress: async function (cardId, addedAmount) {
      var card = this.getCardById(cardId);
      if (!card) return null;
      var spent = _round2(Number(card.milestone_spent || 0) + Number(addedAmount || 0));
      await this.updateCard(cardId, { milestone_spent: spent });
      return this.getCardById(cardId);
    },

    /**
     * Get payment history for card
     */
    getCardPaymentHistory: function (cardId) {
      var card = this.getCardById(cardId);
      return (card && Array.isArray(card.payment_history)) ? card.payment_history : [];
    },

    /**
     * Find related transactions recorded in LedgerMate for this card
     */
    getCardTransactions: function (cardId) {
      var card = this.getCardById(cardId);
      if (!card) return [];
      var txs = (typeof state === 'object' && Array.isArray(state.transactions)) ? state.transactions : [];
      var last4 = card.last_4_digits || '';
      var cardName = (card.card_name || '').toLowerCase();
      var bankName = (card.bank_name || '').toLowerCase();

      return txs.filter(function (t) {
        if (!t) return false;
        var note = (t.note || '').toLowerCase();
        var account = (t.account || '').toLowerCase();
        if (last4 && (note.includes(last4) || account.includes(last4))) return true;
        if (cardName && (note.includes(cardName) || account.includes(cardName))) return true;
        if (t.cardId && String(t.cardId) === String(cardId)) return true;
        return false;
      }).sort(function (a, b) {
        return (b.date || '').localeCompare(a.date || '');
      });
    },

    /**
     * Real-time Spend Simulator: simulates spend and projects utilization, health, and grace impact
     */
    simulateSpend: function (cardId, spendAmount, category) {
      var card = this.getCardById(cardId);
      if (!card) return null;
      var amt = Number(spendAmount) || 0;
      var summary = this.getSummary();

      var curDue = Number(card.current_due || 0);
      var limit = Math.max(1, Number(card.credit_limit || 1));
      var newDue = curDue + amt;
      var curUtil = Math.round((curDue / limit) * 1000) / 10;
      var newUtil = Math.round((newDue / limit) * 1000) / 10;

      var newTotalDue = summary.totalCurrentDue + amt;
      var totalLimit = Math.max(1, summary.totalLimit);
      var curPortUtil = summary.utilizationPct;
      var newPortUtil = Math.round((newTotalDue / totalLimit) * 1000) / 10;

      var graceDays = 30;
      var rewardMultiplier = 1.0;
      var perkDesc = 'Standard Rewards';
      if (window.LM_CardOptimizer) {
        graceDays = window.LM_CardOptimizer.calculateRemainingGraceDays(card.statement_day, card.due_day);
        var rEval = window.LM_CardOptimizer.evaluateCardCategoryReward(card, category || 'Shopping');
        rewardMultiplier = rEval.multiplier;
        perkDesc = rEval.perkDesc;
      }

      var healthStatus = newPortUtil < 10 ? 'Excellent' : newPortUtil <= 30 ? 'Optimal' : newPortUtil <= 50 ? 'Caution' : 'Critical';
      var healthColor = newPortUtil <= 30 ? 'var(--emerald)' : newPortUtil <= 50 ? 'var(--gold)' : 'var(--rose)';

      return {
        card: card,
        spendAmount: amt,
        category: category || 'Shopping',
        currentCardUtil: curUtil,
        newCardUtil: newUtil,
        currentPortfolioUtil: curPortUtil,
        newPortfolioUtil: newPortUtil,
        graceDays: graceDays,
        rewardMultiplier: rewardMultiplier,
        perkDesc: perkDesc,
        projectedCashback: _round2(amt * (rewardMultiplier * 0.01)),
        healthStatus: healthStatus,
        healthColor: healthColor,
        isOverLimit: newDue > limit
      };
    },

    /**
     * Record payment shorthand
     */
    recordPayment: async function (cardId, amount, accountId) {
      await this.payCardBill({ cardId: cardId, amount: amount, accountId: accountId });
      return this.getCardById(cardId);
    },

    /**
     * Get Total Outstanding Due across all cards
     */
    getTotalOutstandingDue: function () {
      return _cards.reduce(function (sum, card) {
        return sum + (Number(card.current_due) || 0);
      }, 0);
    },

    /**
     * Get Summary Metrics across portfolio of credit cards
     */
    getSummary: function () {
      var self = this;
      var totalLimit = 0;
      var totalCurrentDue = 0;
      var totalMinDue = 0;
      var overdueCount = 0;
      var dueSoonCount = 0;

      _cards.forEach(function (c) {
        totalLimit += (Number(c.credit_limit) || 0);
        totalCurrentDue += (Number(c.current_due) || 0);
        totalMinDue += (Number(c.min_due) || 0);

        var countdown = self.getDueCountdown(c);
        if (countdown.isOverdue) overdueCount++;
        else if (countdown.isDueSoon || countdown.isDueToday) dueSoonCount++;
      });

      var totalAvailable = Math.max(0, totalLimit - totalCurrentDue);
      var utilizationPct = totalLimit > 0 ? Math.round((totalCurrentDue / totalLimit) * 1000) / 10 : 0;

      return {
        totalLimit: _round2(totalLimit),
        totalCurrentDue: _round2(totalCurrentDue),
        totalAvailable: _round2(totalAvailable),
        totalMinDue: _round2(totalMinDue),
        utilizationPct: utilizationPct,
        overdueCount: overdueCount,
        dueSoonCount: dueSoonCount,
        cardsCount: _cards.length
      };
    },

    /**
     * Export all credit cards data for JSON backup
     */
    exportData: function () {
      return _cards.slice();
    },

    /**
     * Import credit cards data from JSON backup
     */
    importData: async function (cardsArray) {
      if (!Array.isArray(cardsArray)) return;
      _cards = cardsArray.slice();
      if (typeof state === 'object') {
        state.credit_cards = _cards;
      }
      for (var i = 0; i < _cards.length; i++) {
        if (typeof window.put === 'function') {
          try {
            await window.put('credit_cards', _cards[i]);
          } catch (e) {}
        }
      }
      try {
        await this.syncReminders();
      } catch (e) {}
      if (window.LM_Bus && (!window.LM_CloudSync || !window.LM_CloudSync.isImporting || !window.LM_CloudSync.isImporting())) {
        window.LM_Bus.emit('lm:data:changed', { store: 'credit_cards' });
      }
    }
  };

  window.LM_CreditCardsService = CreditCardsService;

  // Auto-init on app ready
  document.addEventListener('lm:app:ready', function () {
    CreditCardsService.init();
  });

  // Re-sync on data changes
  if (window.LM_Bus) {
    window.LM_Bus.on('lm:data:changed', function (data) {
      if (data && data.store === 'credit_cards' && !_isInitialized) {
        CreditCardsService.init();
      }
    });
  }
})();
