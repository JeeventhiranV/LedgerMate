/**
 * LedgerMate – Progressive First-Time Onboarding Wizard (OnboardingWizard.js)
 * ─────────────────────────────────────────────────────────────────────────────
 * Displays a compact, dismissible 3-step quick-start card on the Dashboard ONLY
 * for new/empty workspaces, helping first-time users set balances, import their
 * first bank statement or credit card, and activate sync & reminders.
 * Auto-hides permanently once all 3 steps are done or the user dismisses it.
 *
 * Exposes: window.LM_OnboardingWizard
 * ─────────────────────────────────────────────────────────────────────────────
 */
(function (global) {
  'use strict';

  function _dismissKey() {
    var uid = global.LM_Auth?.getCurrentUserId?.() || 'default';
    return 'lm_u_' + uid + '_onboarding_dismissed_v1';
  }

  function isDismissed() {
    try {
      return localStorage.getItem(_dismissKey()) === '1';
    } catch (e) {
      return false;
    }
  }

  function dismiss() {
    try {
      localStorage.setItem(_dismissKey(), '1');
    } catch (e) {}
    var wrap = document.getElementById('dashOnboardingWrap');
    if (wrap) {
      wrap.style.display = 'none';
      wrap.innerHTML = '';
    }
  }

  function evaluateProgress() {
    var s = global.state || {};
    var txCount = Array.isArray(s.transactions) ? s.transactions.length : 0;
    var cardsCount = Array.isArray(s.credit_cards) ? s.credit_cards.length : 0;
    var remCount = Array.isArray(s.reminders) ? s.reminders.length : 0;
    var syncStats = (global.LM_CloudSync && typeof global.LM_CloudSync.getSyncStats === 'function')
      ? global.LM_CloudSync.getSyncStats()
      : {};
    var hasSynced = Number(syncStats.lastSyncMs || 0) > 0;

    var step1Done = txCount >= 1;
    var step2Done = cardsCount >= 1 || txCount >= 5;
    var step3Done = hasSynced || remCount >= 1;
    var completedCount = (step1Done ? 1 : 0) + (step2Done ? 1 : 0) + (step3Done ? 1 : 0);

    return {
      completedCount: completedCount,
      allDone: completedCount === 3,
      steps: [
        {
          id: 'tx',
          done: step1Done,
          icon: '💳',
          title: 'Log Opening Balance or First Transaction',
          sub: 'Track your real-time bank & cash balances',
          cta: step1Done ? 'Done' : '+ Add Entry',
          action: "if(typeof openAddTransactionModal==='function')openAddTransactionModal({type:'in'});"
        },
        {
          id: 'import',
          done: step2Done,
          icon: '📄',
          title: 'Import Bank Statement or Add Credit Card',
          sub: 'Auto-parse PDF/CSV/Excel statements or track card dues',
          cta: step2Done ? 'Done' : 'Import / Cards',
          action: "if(window.LM_StatementParser?.openStatementModal){window.LM_StatementParser.openStatementModal();}else if(typeof openStatementImportModal==='function'){openStatementImportModal();}else if(typeof showPage==='function'){showPage('credit-cards');}"
        },
        {
          id: 'sync',
          done: step3Done,
          icon: '☁️',
          title: 'Verify Cloud Sync & Due Reminders',
          sub: 'Back up encrypted data across mobile & desktop',
          cta: step3Done ? 'Done' : 'Check Sync',
          action: "if(window.LM_SyncHealthModal?.open){window.LM_SyncHealthModal.open();}else if(typeof showRemindersModal==='function'){showRemindersModal();}"
        }
      ]
    };
  }

  function render(containerId) {
    if (typeof document === 'undefined') return;
    var wrap = document.getElementById(containerId || 'dashOnboardingWrap');
    if (!wrap) return;

    if (isDismissed()) {
      wrap.style.display = 'none';
      wrap.innerHTML = '';
      return;
    }

    var prog = evaluateProgress();
    if (prog.allDone) {
      if (global.LM_Celebrate && typeof global.LM_Celebrate.burst === 'function') {
        global.LM_Celebrate.burst(wrap);
      }
      dismiss();
      return;
    }

    var pct = Math.round((prog.completedCount / 3) * 100);
    wrap.style.display = 'block';
    wrap.innerHTML = '' +
      '<div class="card lm-onboarding-card" style="padding:16px 18px;border:1px solid rgba(0,212,180,0.28);background:linear-gradient(135deg,rgba(15,23,42,0.92),rgba(13,34,48,0.85));border-radius:16px;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:12px;">' +
          '<div>' +
            '<div style="font-size:13.5px;font-weight:800;color:var(--text,#f8fafc);display:flex;align-items:center;gap:8px;">' +
              '<span>🚀 Quick Start Setup</span>' +
              '<span style="font-size:11px;padding:2px 8px;border-radius:99px;background:rgba(0,212,180,0.16);color:#00d4b4;font-weight:700;">' + prog.completedCount + '/3 Done (' + pct + '%)</span>' +
            '</div>' +
            '<div style="font-size:11.5px;color:var(--text-3,#94a3b8);margin-top:2px;">Complete these 3 steps to unlock full cashflow &amp; due intelligence</div>' +
          '</div>' +
          '<button type="button" onclick="window.LM_OnboardingWizard.dismiss()" style="background:transparent;border:1px solid rgba(255,255,255,0.14);color:var(--text-3,#94a3b8);border-radius:8px;padding:4px 10px;font-size:11px;cursor:pointer;">Dismiss</button>' +
        '</div>' +
        '<div style="height:4px;background:rgba(255,255,255,0.08);border-radius:99px;overflow:hidden;margin-bottom:12px;">' +
          '<div style="height:100%;width:' + pct + '%;background:linear-gradient(90deg,#00d4b4,#3b82f6);transition:width .3s ease;"></div>' +
        '</div>' +
        '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;">' +
          prog.steps.map(function (st) {
            return '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;border-radius:12px;background:rgba(255,255,255,0.04);border:1px solid ' + (st.done ? 'rgba(16,185,129,0.35)' : 'rgba(255,255,255,0.08)') + ';">' +
              '<div style="min-width:0;">' +
                '<div style="font-size:12.5px;font-weight:700;color:' + (st.done ? '#10b981' : 'var(--text,#f8fafc)') + ';display:flex;align-items:center;gap:6px;">' +
                  '<span>' + (st.done ? '✅' : st.icon) + '</span><span>' + st.title + '</span>' +
                '</div>' +
                '<div style="font-size:11px;color:var(--text-3,#94a3b8);margin-top:2px;">' + st.sub + '</div>' +
              '</div>' +
              (st.done
                ? '<span style="font-size:11px;color:#10b981;font-weight:700;flex-shrink:0;">Done</span>'
                : '<button type="button" onclick="' + st.action + '" style="flex-shrink:0;padding:6px 10px;border-radius:8px;border:1px solid rgba(0,212,180,0.4);background:rgba(0,212,180,0.14);color:#00d4b4;font-size:11px;font-weight:700;cursor:pointer;">' + st.cta + '</button>') +
            '</div>';
          }).join('') +
        '</div>' +
      '</div>';
  }

  global.LM_OnboardingWizard = {
    render: render,
    dismiss: dismiss,
    isDismissed: isDismissed,
    evaluateProgress: evaluateProgress
  };

  if (global.LM_Bus && typeof global.LM_Bus.on === 'function') {
    global.LM_Bus.on('lm:app:ready', function () { render(); });
    global.LM_Bus.on('lm:data:changed', function () { setTimeout(render, 250); });
    global.LM_Bus.on('lm:cloud:saved', function () { setTimeout(render, 250); });
  }
})(typeof window !== 'undefined' ? window : globalThis);
