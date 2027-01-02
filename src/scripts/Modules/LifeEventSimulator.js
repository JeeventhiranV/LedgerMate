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
    var pageHost = document.getElementById('lifeSimulatorPageContent');
    var isPageMode = !!(pageHost && typeof window.LM_mountToolPage === 'function');

    var overlay = isPageMode ? pageHost : document.createElement('div');
    if (!isPageMode) {
      overlay.id = 'lm-life-sim-modal';
      overlay.className = 'modal-overlay show';
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      overlay.style.cssText = 'position:fixed;inset:0;background:rgba(4,7,18,0.82);backdrop-filter:blur(8px);z-index:10045;display:flex;align-items:center;justify-content:center;padding:14px;';
    }

    var innerHtml = `
      <div class="${isPageMode ? 'lm-tool-page-wrap' : 'modal'}" style="${isPageMode ? '' : 'max-width:820px;width:100%;max-height:90vh;display:flex;flex-direction:column;background:var(--lm-m3-surface);border:1px solid var(--lm-m3-divider);border-radius:18px;overflow:hidden;'}">
        <div class="${isPageMode ? 'lm-tool-top-head' : ''}" style="${isPageMode ? '' : 'padding:16px 20px;border-bottom:1px solid var(--lm-m3-divider);display:flex;justify-content:space-between;align-items:center;'}">
          <div>
            <h3 class="lm-tool-title">🔮 Life-Event Runway Simulator &amp; Career ROI</h3>
            <div class="lm-tool-sub">Test big purchases, sabbaticals &amp; salary hikes over real balances · Study Hub Upskilling ROI</div>
          </div>
          ${isPageMode ? '' : '<button type="button" id="lmSimClose" style="background:none;border:none;color:var(--text-3);font-size:22px;cursor:pointer;">&times;</button>'}
        </div>
        <div class="lm-tool-tabs" style="${isPageMode ? '' : 'padding:10px 20px;border-bottom:1px solid var(--lm-m3-divider);'}">
          <button type="button" id="lmSimTabRunway" class="lm-tool-tab">🔮 What-If Runway</button>
          <button type="button" id="lmSimTabRoi" class="lm-tool-tab">🎓 Career &amp; Study ROI</button>
        </div>
        <div id="lmSimRunwayPane" class="${isPageMode ? 'lm-tool-card' : ''}" style="${isPageMode ? '' : 'padding:16px 20px;overflow-y:auto;flex:1;'}display:${activeTab === 'runway' ? 'block' : 'none'};">
          <div class="lm-tool-form-grid" style="margin-bottom:12px;">
            <div><label class="form-label">Starting Cash (₹)</label><input id="simCash" type="number" class="form-input" value="${base.startingCash}" /></div>
            <div><label class="form-label">Monthly Income (₹)</label><input id="simInc" type="number" class="form-input" value="${base.monthlyIncome}" /></div>
            <div><label class="form-label">Monthly Expense (₹)</label><input id="simExp" type="number" class="form-input" value="${base.monthlyExpense}" /></div>
            <div><label class="form-label">One-Time Spend (₹)</label><input id="simOneAmt" type="number" class="form-input" value="200000" /></div>
            <div><label class="form-label">At Month #</label><input id="simOneMo" type="number" class="form-input" value="4" min="0" max="60" /></div>
            <div><label class="form-label">New EMI (₹/mo)</label><input id="simNewEmi" type="number" class="form-input" value="0" min="0" /></div>
            <div><label class="form-label">Sabbatical Mo #</label><input id="simSabMo" type="number" class="form-input" value="0" min="0" max="60" /></div>
            <div><label class="form-label">Sabbatical Dur (mo)</label><input id="simSabDur" type="number" class="form-input" value="0" min="0" max="24" /></div>
          </div>
          <div id="simSummaryHost" class="lm-tool-kpi-grid" style="margin-bottom:12px;"></div>
          <div id="simTableHost" style="max-height:300px;overflow-y:auto;border:1px solid var(--lm-m3-divider);border-radius:12px;"></div>
        </div>
        <div id="lmSimRoiPane" class="${isPageMode ? 'lm-tool-card' : ''}" style="${isPageMode ? '' : 'padding:16px 20px;overflow-y:auto;flex:1;'}display:${activeTab === 'roi' ? 'block' : 'none'};">
          <div class="lm-tool-kpi-grid" style="margin-bottom:14px;">
            <div class="lm-tool-kpi">
              <div class="lm-tool-kpi-lbl">Upskilling Spend (${roi.expenseCount} txns)</div>
              <div class="lm-tool-kpi-val" style="color:#e11d48;">${_fmtINR(roi.upskillingSpend)}</div>
            </div>
            <div class="lm-tool-kpi">
              <div class="lm-tool-kpi-lbl">Study Hours Logged</div>
              <div class="lm-tool-kpi-val" style="color:#0d9488;">${roi.studyHours} hrs</div>
            </div>
            <div class="lm-tool-kpi">
              <div class="lm-tool-kpi-lbl">AI Mock Interviews Completed</div>
              <div class="lm-tool-kpi-val" style="color:#7e22ce;">${roi.interviewsPracticed}</div>
            </div>
          </div>
          <div style="padding:12px 14px;border-radius:12px;background:rgba(20,184,166,0.08);border:1px solid rgba(20,184,166,0.28);font-size:12.5px;line-height:1.6;color:var(--text);">
            <strong>Payback Benchmark:</strong> Effective cost per focused study hour is <strong>${_fmtINR(roi.costPerStudyHour)}/hr</strong>. Tag transactions with keywords like <code>course</code>, <code>cert</code>, <code>bootcamp</code>, or <code>education</code> to track career investments alongside Study Hub sessions.
          </div>
        </div>
      </div>
    `;

    if (isPageMode) {
      window.LM_mountToolPage('life-simulator', overlay, innerHtml, {
        title: 'Runway & Career ROI',
        sub: '24-month cashflow simulator',
        subpage: true
      });
    } else {
      overlay.innerHTML = innerHtml;
      document.body.appendChild(overlay);
      overlay.onclick = function (e) { if (e.target === overlay) overlay.remove(); };
    }
    var closeBtn = document.getElementById('lmSimClose');
    if (closeBtn) closeBtn.onclick = function () { overlay.remove(); };

    function syncTabs() {
      var bRun = document.getElementById('lmSimTabRunway');
      var bRoi = document.getElementById('lmSimTabRoi');
      document.getElementById('lmSimRunwayPane').style.display = activeTab === 'runway' ? 'block' : 'none';
      document.getElementById('lmSimRoiPane').style.display = activeTab === 'roi' ? 'block' : 'none';
      if (bRun) bRun.classList.toggle('active', activeTab === 'runway');
      if (bRoi) bRoi.classList.toggle('active', activeTab === 'roi');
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
        <div class="lm-tool-kpi">
          <div class="lm-tool-kpi-lbl">24-Month Ending Cash</div>
          <div class="lm-tool-kpi-val" style="color:${sim.endingCash >= 0 ? '#10b981' : '#e11d48'};">${_fmtINR(sim.endingCash)}</div>
        </div>
        <div class="lm-tool-kpi">
          <div class="lm-tool-kpi-lbl">Lowest Trough Cash</div>
          <div class="lm-tool-kpi-val" style="color:${sim.lowestCash >= 0 ? 'var(--lm-cobalt,#0f5ce8)' : '#e11d48'};">${_fmtINR(sim.lowestCash)}</div>
        </div>
        <div class="lm-tool-kpi">
          <div class="lm-tool-kpi-lbl">Runway Status</div>
          <div class="lm-tool-kpi-val" style="font-size:14px;color:${sim.negativeMonths === 0 ? '#10b981' : '#d97706'};">${sim.negativeMonths === 0 ? '✅ Solvent all 24 mos' : ('⚠️ Deficit from Mo ' + sim.firstShortfallMonth)}</div>
        </div>
      `;

      document.getElementById('simTableHost').innerHTML = '<table>' +
        '<thead><tr><th>Mo</th><th style="text-align:right;">Income</th><th style="text-align:right;">Outflow</th><th style="text-align:right;">Closing Cash</th></tr></thead><tbody>' +
        sim.timeline.map(function (r) {
          return '<tr>' +
            '<td>M' + r.month + (r.lumpSum > 0 ? ' 💸' : '') + (r.isSabbatical ? ' 🌴' : '') + '</td>' +
            '<td style="text-align:right;">' + _fmtINR(r.income) + '</td>' +
            '<td style="text-align:right;">' + _fmtINR(r.outflow) + '</td>' +
            '<td style="text-align:right;font-weight:700;color:' + (r.closingCash >= 0 ? '#10b981' : '#e11d48') + ';">' + _fmtINR(r.closingCash) + '</td>' +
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
