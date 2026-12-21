/**
 * LedgerMate – LifeEventSimulator.js
 * ─────────────────────────────────────────────────────────────────────────────
 * 1) "What-If" Cashflow & Life Event Runway Simulator (12-60 months)
 * 2) Study Hub <-> Finance Career & Upskilling ROI Bridge
 * Exposes: window.LM_LifeSimulator (and CommonJS module.exports)
 * ─────────────────────────────────────────────────────────────────────────────
 */
(function () {
  'use strict';

  function _esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function _fmtINR(n) {
    return '₹' + Math.round(Number(n || 0)).toLocaleString('en-IN');
  }

  function deriveBaselineFromState(stateOverride) {
    var st = stateOverride || (typeof window !== 'undefined' && window.state ? window.state : {});
    var txs = Array.isArray(st.transactions) ? st.transactions.filter(function (t) { return t && !t.deleted; }) : [];
    var cutoff = new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10);
    var inSum = 0;
    var outSum = 0;
    txs.forEach(function (t) {
      if (String(t.date || '') < cutoff) return;
      if (t.type === 'in' || t.type === 'income') inSum += Number(t.amount || 0);
      else if (t.type === 'out' || t.type === 'expense') outSum += Number(t.amount || 0);
    });
    var monthlyIncome = inSum > 0 ? Math.round(inSum / 3) : 100000;
    var monthlyExpense = outSum > 0 ? Math.round(outSum / 3) : 45000;

    var monthlyEmi = (Array.isArray(st.emiLoans) ? st.emiLoans : [])
      .filter(function (e) { return e && !e.deleted && !e.closed; })
      .reduce(function (s, e) { return s + Number(e.emiAmount || e.emi || 0); }, 0);
    var monthlySip = (Array.isArray(st.sip_plan) ? st.sip_plan : [])
      .filter(function (sp) { return sp && !sp.deleted && sp.active !== false; })
      .reduce(function (s, sp) { return s + Number(sp.amount || sp.monthlyAmount || 0); }, 0);

    var startingCash = 250000;
    if (typeof window !== 'undefined' && typeof window.calculateKPIs === 'function') {
      try { startingCash = Math.max(0, Number(window.calculateKPIs().balance || 0)); } catch (e) {}
    }

    return {
      startingCash: Math.round(startingCash),
      monthlyIncome: monthlyIncome,
      monthlyExpense: monthlyExpense,
      monthlyEmi: Math.round(monthlyEmi),
      monthlySip: Math.round(monthlySip)
    };
  }

  /**
   * Simulate cashflow over N months with custom life events.
   */
  function simulateCashflowRunway(config) {
    var cfg = config || {};
    var months = Math.min(60, Math.max(6, Number(cfg.months || 24)));
    var cash = Number(cfg.startingCash || 0);
    var baseInc = Number(cfg.monthlyIncome || 0);
    var baseExp = Number(cfg.monthlyExpense || 0);
    var baseEmi = Number(cfg.monthlyEmi || 0);
    var baseSip = Number(cfg.monthlySip || 0);

    var sabStart = Number(cfg.sabbaticalStartMonth || 0);
    var sabMonths = Math.max(0, Number(cfg.sabbaticalDuration || 0));
    var sabEnd = sabStart > 0 ? sabStart + sabMonths - 1 : 0;

    var purchaseMonth = Number(cfg.oneTimeMonth || 0);
    var purchaseAmt = Math.max(0, Number(cfg.oneTimeAmount || 0));
    var newMonthlyEmi = Math.max(0, Number(cfg.newMonthlyEmi || 0));
    var hikeMonth = Number(cfg.hikeMonth || 0);
    var hikePct = Number(cfg.hikePct || 0);

    var timeline = [];
    var lowestCash = cash;
    var negativeMonths = 0;
    var firstShortfallMonth = null;

    for (var m = 1; m <= months; m++) {
      var inc = baseInc;
      if (hikeMonth > 0 && m >= hikeMonth && hikePct > 0) {
        inc = Math.round(inc * (1 + hikePct / 100));
      }
      if (sabStart > 0 && m >= sabStart && m <= sabEnd) {
        inc = 0; // Salary paused during sabbatical
      }

      var emi = baseEmi + (purchaseMonth > 0 && m >= purchaseMonth ? newMonthlyEmi : 0);
      var lumpSum = (purchaseMonth > 0 && m === purchaseMonth) ? purchaseAmt : 0;
      var sip = (sabStart > 0 && m >= sabStart && m <= sabEnd) ? 0 : baseSip; // pause discretionary SIPs during sabbatical

      var totalOut = baseExp + emi + sip + lumpSum;
      var net = inc - totalOut;
      cash = Math.round(cash + net);
      if (cash < lowestCash) lowestCash = cash;
      if (cash < 0) {
        negativeMonths++;
        if (firstShortfallMonth === null) firstShortfallMonth = m;
      }

      timeline.push({
        month: m,
        income: Math.round(inc),
        outflow: Math.round(totalOut),
        netCashflow: Math.round(net),
        closingCash: cash,
        lumpSum: Math.round(lumpSum),
        isSabbatical: sabStart > 0 && m >= sabStart && m <= sabEnd
      });
    }

    return {
      months: months,
      startingCash: Math.round(Number(cfg.startingCash || 0)),
      endingCash: cash,
      lowestCash: Math.round(lowestCash),
      negativeMonths: negativeMonths,
      firstShortfallMonth: firstShortfallMonth,
      timeline: timeline
    };
  }

  /**
   * Bridge Finance upskilling expenses with Study Hub study hours & interview offers.
   */
  function computeCareerROI(stateOverride) {
    var st = stateOverride || (typeof window !== 'undefined' && window.state ? window.state : {});
    var txs = Array.isArray(st.transactions) ? st.transactions.filter(function (t) { return t && !t.deleted; }) : [];
    var eduSpend = 0;
    var eduCount = 0;
    txs.forEach(function (t) {
      var isOut = t.type === 'out' || t.type === 'expense';
      if (!isOut) return;
      var hay = ((t.category || '') + ' ' + (t.note || '') + ' ' + (t.name || '')).toLowerCase();
      if (/\b(course|udemy|coursera|cert|certification|education|upskill|bootcamp|exam|interview|book|tuition)\b/.test(hay)) {
        eduSpend += Number(t.amount || 0);
        eduCount++;
      }
    });

    var studyHours = 0;
    var interviewsPracticed = 0;
    try {
      if (typeof localStorage !== 'undefined') {
        var timerRaw = localStorage.getItem('study_daily_sessions_v1') || localStorage.getItem('study_sessions_v1');
        if (timerRaw) {
          var parsed = JSON.parse(timerRaw);
          if (Array.isArray(parsed)) {
            studyHours = parsed.reduce(function (s, x) { return s + (Number(x.durationSecs || x.seconds || 0) / 3600); }, 0);
          } else if (parsed && typeof parsed === 'object') {
            Object.values(parsed).forEach(function (secs) { studyHours += (Number(secs || 0) / 3600); });
          }
        }
        var ivRaw = localStorage.getItem('study_ai_interview_history_v1');
        if (ivRaw) {
          var iv = JSON.parse(ivRaw);
          if (Array.isArray(iv)) interviewsPracticed = iv.length;
        }
      }
    } catch (e) {}

    studyHours = Math.round(studyHours * 10) / 10;
    var costPerHour = studyHours > 0 ? Math.round(eduSpend / studyHours) : 0;
    return {
      upskillingSpend: Math.round(eduSpend),
      expenseCount: eduCount,
      studyHours: studyHours,
      interviewsPracticed: interviewsPracticed,
      costPerStudyHour: costPerHour
    };
  }

  function openModal(defaultTab) {
    if (typeof document === 'undefined') return;
    var old = document.getElementById('lm-life-sim-modal');
    if (old) old.remove();

    var base = deriveBaselineFromState();
    var roi = computeCareerROI();
    var activeTab = defaultTab === 'roi' ? 'roi' : 'runway';

    var overlay = document.createElement('div');
    overlay.id = 'lm-life-sim-modal';
    overlay.className = 'modal-overlay show';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(4,7,18,0.82);backdrop-filter:blur(8px);z-index:10045;display:flex;align-items:center;justify-content:center;padding:14px;';

    overlay.innerHTML = `
      <div class="modal" style="max-width:820px;width:100%;max-height:90vh;display:flex;flex-direction:column;background:var(--bg2,#0f172a);border:1px solid var(--border,rgba(255,255,255,0.12));border-radius:18px;overflow:hidden;">
        <div style="padding:16px 20px;border-bottom:1px solid var(--border,rgba(255,255,255,0.1));display:flex;justify-content:space-between;align-items:center;">
          <div>
            <h3 style="margin:0;font-size:16px;font-weight:800;color:var(--text,#f8fafc);">🔮 Life-Event Runway Simulator &amp; Career ROI</h3>
            <div style="font-size:11.5px;color:var(--text-3,#94a3b8);margin-top:2px;">Test big purchases, sabbaticals &amp; salary hikes over real balances · Study Hub Upskilling ROI</div>
          </div>
          <button type="button" id="lmSimClose" style="background:none;border:none;color:var(--text-3);font-size:22px;cursor:pointer;">&times;</button>
        </div>
        <div style="display:flex;gap:8px;padding:10px 20px;border-bottom:1px solid var(--border,rgba(255,255,255,0.08));">
          <button type="button" id="lmSimTabRunway" style="padding:6px 14px;border-radius:8px;font-size:12px;font-weight:700;cursor:pointer;">🔮 What-If Runway</button>
          <button type="button" id="lmSimTabRoi" style="padding:6px 14px;border-radius:8px;font-size:12px;font-weight:700;cursor:pointer;">🎓 Career &amp; Study ROI</button>
        </div>
        <div id="lmSimRunwayPane" style="padding:16px 20px;overflow-y:auto;flex:1;display:${activeTab === 'runway' ? 'block' : 'none'};">
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:8px;margin-bottom:12px;">
            <div><label class="form-label">Starting Cash (₹)</label><input id="simCash" type="number" class="form-input" value="${base.startingCash}" /></div>
            <div><label class="form-label">Monthly Income (₹)</label><input id="simInc" type="number" class="form-input" value="${base.monthlyIncome}" /></div>
            <div><label class="form-label">Monthly Expense (₹)</label><input id="simExp" type="number" class="form-input" value="${base.monthlyExpense}" /></div>
            <div><label class="form-label">One-Time Spend (₹)</label><input id="simOneAmt" type="number" class="form-input" value="200000" /></div>
            <div><label class="form-label">At Month #</label><input id="simOneMo" type="number" class="form-input" value="4" min="0" max="60" /></div>
            <div><label class="form-label">New EMI (₹/mo)</label><input id="simNewEmi" type="number" class="form-input" value="0" min="0" /></div>
            <div><label class="form-label">Sabbatical Mo #</label><input id="simSabMo" type="number" class="form-input" value="0" min="0" max="60" /></div>
            <div><label class="form-label">Sabbatical Dur (mo)</label><input id="simSabDur" type="number" class="form-input" value="0" min="0" max="24" /></div>
          </div>
          <div id="simSummaryHost" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;margin-bottom:12px;"></div>
          <div id="simTableHost" style="max-height:240px;overflow-y:auto;border:1px solid rgba(255,255,255,0.08);border-radius:10px;"></div>
        </div>
        <div id="lmSimRoiPane" style="padding:16px 20px;overflow-y:auto;flex:1;display:${activeTab === 'roi' ? 'block' : 'none'};">
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;margin-bottom:14px;">
            <div style="padding:14px;border-radius:12px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.08);">
              <div style="font-size:11px;color:var(--text-3);">Upskilling Spend (${roi.expenseCount} txns)</div>
              <div style="font-size:18px;font-weight:800;color:#fb7185;">${_fmtINR(roi.upskillingSpend)}</div>
            </div>
            <div style="padding:14px;border-radius:12px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.08);">
              <div style="font-size:11px;color:var(--text-3);">Study Hours Logged</div>
              <div style="font-size:18px;font-weight:800;color:#14b8a6;">${roi.studyHours} hrs</div>
            </div>
            <div style="padding:14px;border-radius:12px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.08);">
              <div style="font-size:11px;color:var(--text-3);">AI Mock Interviews Completed</div>
              <div style="font-size:18px;font-weight:800;color:#a855f7;">${roi.interviewsPracticed}</div>
            </div>
          </div>
          <div style="padding:12px 14px;border-radius:12px;background:rgba(20,184,166,0.08);border:1px solid rgba(20,184,166,0.28);font-size:12.5px;line-height:1.6;">
            <strong>Payback Benchmark:</strong> Effective cost per focused study hour is <strong>${_fmtINR(roi.costPerStudyHour)}/hr</strong>. Tag transactions with keywords like <code>course</code>, <code>cert</code>, <code>bootcamp</code>, or <code>education</code> to track career investments alongside Study Hub sessions.
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);
    document.getElementById('lmSimClose').onclick = function () { overlay.remove(); };
    overlay.onclick = function (e) { if (e.target === overlay) overlay.remove(); };

    function syncTabs() {
      var bRun = document.getElementById('lmSimTabRunway');
      var bRoi = document.getElementById('lmSimTabRoi');
      document.getElementById('lmSimRunwayPane').style.display = activeTab === 'runway' ? 'block' : 'none';
      document.getElementById('lmSimRoiPane').style.display = activeTab === 'roi' ? 'block' : 'none';
      [bRun, bRoi].forEach(function (btn, idx) {
        var on = (idx === 0 && activeTab === 'runway') || (idx === 1 && activeTab === 'roi');
        btn.style.border = on ? '1px solid rgba(20,184,166,0.45)' : '1px solid rgba(255,255,255,0.12)';
        btn.style.background = on ? 'rgba(20,184,166,0.16)' : 'transparent';
        btn.style.color = on ? '#14b8a6' : 'var(--text-2,#cbd5e1)';
      });
    }

    function updateSim() {
      var sim = simulateCashflowRunway({
        months: 24,
        startingCash: document.getElementById('simCash').value,
        monthlyIncome: document.getElementById('simInc').value,
        monthlyExpense: document.getElementById('simExp').value,
        monthlyEmi: base.monthlyEmi,
        monthlySip: base.monthlySip,
        oneTimeAmount: document.getElementById('simOneAmt').value,
        oneTimeMonth: document.getElementById('simOneMo').value,
        newMonthlyEmi: document.getElementById('simNewEmi').value,
        sabbaticalStartMonth: document.getElementById('simSabMo').value,
        sabbaticalDuration: document.getElementById('simSabDur').value
      });

      document.getElementById('simSummaryHost').innerHTML = `
        <div style="padding:10px;border-radius:10px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.08);">
          <div style="font-size:11px;color:var(--text-3);">24-Month Ending Cash</div>
          <div style="font-size:16px;font-weight:800;color:${sim.endingCash >= 0 ? '#10b981' : '#f43f5e'};">${_fmtINR(sim.endingCash)}</div>
        </div>
        <div style="padding:10px;border-radius:10px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.08);">
          <div style="font-size:11px;color:var(--text-3);">Lowest Trough Cash</div>
          <div style="font-size:16px;font-weight:800;color:${sim.lowestCash >= 0 ? '#38bdf8' : '#f43f5e'};">${_fmtINR(sim.lowestCash)}</div>
        </div>
        <div style="padding:10px;border-radius:10px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.08);">
          <div style="font-size:11px;color:var(--text-3);">Runway Status</div>
          <div style="font-size:14px;font-weight:800;color:${sim.negativeMonths === 0 ? '#10b981' : '#fbbf24'};">${sim.negativeMonths === 0 ? '✅ Solvent all 24 mos' : ('⚠️ Deficit from Mo ' + sim.firstShortfallMonth)}</div>
        </div>
      `;

      document.getElementById('simTableHost').innerHTML = '<table style="width:100%;border-collapse:collapse;font-size:11.5px;">' +
        '<thead><tr style="background:rgba(255,255,255,0.04);text-align:left;color:var(--text-3);"><th style="padding:6px 8px;">Mo</th><th style="padding:6px 8px;text-align:right;">Income</th><th style="padding:6px 8px;text-align:right;">Outflow</th><th style="padding:6px 8px;text-align:right;">Closing Cash</th></tr></thead><tbody>' +
        sim.timeline.map(function (r) {
          return '<tr style="border-top:1px solid rgba(255,255,255,0.06);">' +
            '<td style="padding:5px 8px;">M' + r.month + (r.lumpSum > 0 ? ' 💸' : '') + (r.isSabbatical ? ' 🌴' : '') + '</td>' +
            '<td style="padding:5px 8px;text-align:right;">' + _fmtINR(r.income) + '</td>' +
            '<td style="padding:5px 8px;text-align:right;">' + _fmtINR(r.outflow) + '</td>' +
            '<td style="padding:5px 8px;text-align:right;font-weight:700;color:' + (r.closingCash >= 0 ? '#10b981' : '#fb7185') + ';">' + _fmtINR(r.closingCash) + '</td>' +
            '</tr>';
        }).join('') +
        '</tbody></table>';
    }

    document.getElementById('lmSimTabRunway').onclick = function () { activeTab = 'runway'; syncTabs(); };
    document.getElementById('lmSimTabRoi').onclick = function () { activeTab = 'roi'; syncTabs(); };
    ['simCash', 'simInc', 'simExp', 'simOneAmt', 'simOneMo', 'simNewEmi', 'simSabMo', 'simSabDur'].forEach(function (id) {
      document.getElementById(id)?.addEventListener('input', updateSim);
    });
    syncTabs();
    updateSim();
  }

  var api = {
    deriveBaselineFromState: deriveBaselineFromState,
    simulateCashflowRunway: simulateCashflowRunway,
    computeCareerROI: computeCareerROI,
    openModal: openModal
  };

  if (typeof window !== 'undefined') window.LM_LifeSimulator = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  console.log('[LM] LifeEventSimulator & Career ROI bridge ready.');
})();
