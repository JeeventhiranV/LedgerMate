/**
 * LedgerMate – MonteCarloFIRE.js
 * ─────────────────────────────────────────────────────────────
 * Monte Carlo Net Worth & FIRE (Financial Independence) Simulator.
 * Runs 1,000 statistical market & inflation simulation paths to model
 * probabilistic wealth trajectories (10th, 50th, 90th percentile) and FIRE runway.
 * Exposes: window.LM_MonteCarloFIRE
 * ─────────────────────────────────────────────────────────────
 */
(function () {
  'use strict';

  // Standard Box-Muller transform for normal distribution random sampling
  function randomNormal(mean = 0, stdDev = 1) {
    let u1 = 0, u2 = 0;
    while (u1 === 0) u1 = Math.random();
    while (u2 === 0) u2 = Math.random();
    const z0 = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
    return z0 * stdDev + mean;
  }

  /**
   * Run Monte Carlo FIRE Simulation
   * @param {Object} params
   * @param {number} params.currentNetWorth - Current total wealth (₹)
   * @param {number} params.monthlySavings - Monthly SIP / savings (₹)
   * @param {number} params.annualExpenses - Annual living expenses (₹)
   * @param {number} params.currentAge - Current age in years
   * @param {number} params.targetAge - Retirement or target age
   * @param {number} params.expectedReturnMean - Mean annual equity return (default 0.12 = 12%)
   * @param {number} params.expectedReturnStdDev - Volatility standard deviation (default 0.16 = 16%)
   * @param {number} params.inflationRate - Expected inflation (default 0.06 = 6%)
   * @param {number} params.simulationsCount - Number of trials (default 1000)
   */
  function runSimulation({
    currentNetWorth = 1000000,
    monthlySavings = 30000,
    annualExpenses = 600000,
    currentAge = 25,
    targetAge = 50,
    expectedReturnMean = 0.12,
    expectedReturnStdDev = 0.15,
    inflationRate = 0.06,
    simulationsCount = 1000
  }) {
    const years = Math.max(1, targetAge - currentAge);
    const todayFIRECorpus = annualExpenses * 25;
    const futureTargetFIRECorpus = todayFIRECorpus * Math.pow(1 + inflationRate, years); // Inflation-adjusted FIRE target at retirement age

    const allPaths = []; // [simIndex][yearIndex]

    for (let sim = 0; sim < simulationsCount; sim++) {
      const path = [currentNetWorth];
      let balance = currentNetWorth;

      for (let y = 1; y <= years; y++) {
        // Sample random annual return from normal distribution
        const annualReturn = randomNormal(expectedReturnMean, expectedReturnStdDev);
        const annualSavings = monthlySavings * 12 * Math.pow(1 + inflationRate, y - 1);

        // Growth = (balance + annualSavings) * (1 + annualReturn)
        balance = Math.max(0, (balance + annualSavings) * (1 + annualReturn));
        path.push(Math.round(balance));
      }
      allPaths.push(path);
    }

    // Extract percentiles for each year (10th percentile = pessimistic, 50th = median, 90th = optimistic)
    const p10 = [];
    const p50 = [];
    const p90 = [];
    const labels = [];

    for (let y = 0; y <= years; y++) {
      labels.push(`Age ${currentAge + y}`);
      const valuesAtYear = allPaths.map(p => p[y]).sort((a, b) => a - b);
      p10.push(valuesAtYear[Math.floor(simulationsCount * 0.10)]);
      p50.push(valuesAtYear[Math.floor(simulationsCount * 0.50)]);
      p90.push(valuesAtYear[Math.floor(simulationsCount * 0.90)]);
    }

    const finalMedian = p50[p50.length - 1];
    const fireSuccessCount = allPaths.filter(p => p[p.length - 1] >= futureTargetFIRECorpus).length;
    const fireProbability = Math.round((fireSuccessCount / simulationsCount) * 100);

    return {
      labels,
      p10,
      p50,
      p90,
      targetFIRECorpus: Math.round(todayFIRECorpus),
      inflatedFIRECorpus: Math.round(futureTargetFIRECorpus),
      finalMedian,
      fireProbability,
      yearsToTarget: years
    };
  }

  /**
   * UI Modal for Interactive Monte Carlo FIRE Simulator
   */
  function openFIREModal() {
    const existing = document.getElementById('lm-fire-modal');
    if (existing) existing.remove();

    // Auto-calculate initial net worth from canonical Net Worth / Wealth / Stocks state
    let autoNetWorth = 500000;
    if (typeof window.getNetWorth === 'function') {
      try {
        const nw = window.getNetWorth();
        if (Number.isFinite(nw) && nw > 0) autoNetWorth = Math.round(nw);
      } catch (e) {}
    } else if (window.state) {
      const invTotal = (window.state.investments || []).reduce((sum, i) => sum + (parseFloat(i.currentValue || i.principal || i.amount) || 0), 0);
      const savTotal = (window.state.savings || []).reduce((sum, s) => sum + (parseFloat(s.current ?? s.amount) || 0), 0);
      const stockTotal = Number(window.LM_StockPortfolioService?.getPortfolioSummary?.()?.totalCurrentValue || 0);
      if (invTotal + savTotal + stockTotal > 0) autoNetWorth = Math.round(invTotal + savTotal + stockTotal);
    }

    const pageHost = document.getElementById('fireSimulatorPageContent');
    const isPageMode = !!(pageHost && typeof window.LM_mountToolPage === 'function');
    const modal = isPageMode ? pageHost : document.createElement('div');
    if (!isPageMode) {
      modal.id = 'lm-fire-modal';
      modal.className = 'modal-overlay show';
      modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.85);z-index:999999;display:flex;align-items:center;justify-content:center;padding:16px;backdrop-filter:blur(8px);';
    }

    const innerHtml = `
      <div class="${isPageMode ? 'lm-tool-page-wrap' : 'modal-box'}" style="${isPageMode ? '' : 'background:var(--lm-m3-surface);border:1px solid var(--lm-m3-divider);border-radius:20px;max-width:760px;width:100%;max-height:92vh;display:flex;flex-direction:column;overflow:hidden;color:var(--text);'}">
        <div class="${isPageMode ? 'lm-tool-top-head' : 'modal-header'}" style="${isPageMode ? '' : 'padding:16px 20px;border-bottom:1px solid var(--lm-m3-divider);display:flex;justify-content:space-between;align-items:center;'}">
          <div style="display:flex;align-items:center;gap:10px;">
            <span style="font-size:22px;">🎲</span>
            <div>
              <h2 class="lm-tool-title" style="font-size:16px;margin:0;">Monte Carlo Net Worth &amp; FIRE Simulator</h2>
              <p class="lm-tool-sub" style="margin:2px 0 0;">1,000 Statistical Economic Scenarios · Financial Independence Runway</p>
            </div>
          </div>
          ${isPageMode ? '' : '<button id="fireCloseBtn" style="background:none;border:none;color:var(--text-3);font-size:22px;cursor:pointer;">&times;</button>'}
        </div>

        <div class="${isPageMode ? 'lm-tool-card' : ''}" style="${isPageMode ? 'display:flex;flex-direction:column;gap:14px;' : 'padding:20px;overflow-y:auto;flex:1;display:flex;flex-direction:column;gap:16px;'}">
          <div class="lm-tool-form-grid lm-tool-card-muted">
            <div>
              <label class="form-label" style="font-size:11px;">Current Net Worth (₹)</label>
              <input type="number" id="fireNetWorth" value="${autoNetWorth}" class="form-input" style="font-weight:700;color:#059669;" />
            </div>
            <div>
              <label class="form-label" style="font-size:11px;">Monthly Savings (₹)</label>
              <input type="number" id="fireMonthlySavings" value="35000" class="form-input" style="font-weight:700;color:var(--lm-cobalt,#0f5ce8);" />
            </div>
            <div>
              <label class="form-label" style="font-size:11px;">Annual Expenses (₹)</label>
              <input type="number" id="fireAnnualExpenses" value="600000" class="form-input" style="font-weight:700;color:#d97706;" />
            </div>
            <div>
              <label class="form-label" style="font-size:11px;">Current Age / Target Age</label>
              <div style="display:flex;gap:6px;">
                <input type="number" id="fireAge" value="25" class="form-input" style="width:50%;" />
                <input type="number" id="fireTargetAge" value="48" class="form-input" style="width:50%;" />
              </div>
            </div>
          </div>

          <div class="lm-tool-kpi-grid">
            <div class="lm-tool-kpi" style="text-align:center;border-color:rgba(16,185,129,0.35);">
              <div class="lm-tool-kpi-lbl">FIRE Probability</div>
              <div id="fireProbValue" class="lm-tool-kpi-val" style="font-size:22px;color:#10b981;">88%</div>
            </div>
            <div class="lm-tool-kpi" style="text-align:center;border-color:rgba(15,92,232,0.3);">
              <div class="lm-tool-kpi-lbl">Median Net Worth (Age Target)</div>
              <div id="fireMedianValue" class="lm-tool-kpi-val" style="color:var(--lm-cobalt,#0f5ce8);">₹2.4 Cr</div>
            </div>
            <div class="lm-tool-kpi" style="text-align:center;border-color:rgba(245,158,11,0.35);">
              <div class="lm-tool-kpi-lbl">Required 25x Corpus</div>
              <div id="fireCorpusValue" class="lm-tool-kpi-val" style="color:#d97706;">₹1.5 Cr</div>
            </div>
          </div>

          <div class="lm-tool-card-muted" style="position:relative;height:240px;">
            <canvas id="fireChartCanvas" style="width:100%;height:100%;"></canvas>
          </div>

          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <div style="font-size:11px;color:var(--text-3);">
              🟢 90th %ile (Optimistic) · 🔵 50th %ile (Median) · 🔴 10th %ile (Market Bear)
            </div>
            <button id="fireRecalculateBtn" class="lm-tool-btn-primary">
              🔄 Re-run 1,000 Trials
            </button>
          </div>
        </div>
      </div>
    `;

    if (isPageMode) {
      window.LM_mountToolPage('fire-simulator', modal, innerHtml, {
        title: 'FIRE Simulator',
        sub: '1,000 Monte Carlo trials',
        subpage: true
      });
    } else {
      modal.innerHTML = innerHtml;
      document.body.appendChild(modal);
    }

    const closeBtn = document.getElementById('fireCloseBtn');
    const recalcBtn = document.getElementById('fireRecalculateBtn');
    if (closeBtn) closeBtn.onclick = () => modal.remove();

    function formatCrores(num) {
      if (num >= 10000000) return '₹' + (num / 10000000).toFixed(2) + ' Cr';
      if (num >= 100000) return '₹' + (num / 100000).toFixed(2) + ' L';
      return '₹' + num.toLocaleString('en-IN');
    }

    function drawSimulation() {
      const nw = parseFloat(document.getElementById('fireNetWorth').value) || 1000000;
      const sav = parseFloat(document.getElementById('fireMonthlySavings').value) || 30000;
      const exp = parseFloat(document.getElementById('fireAnnualExpenses').value) || 600000;
      const curAge = parseInt(document.getElementById('fireAge').value) || 25;
      const tgtAge = parseInt(document.getElementById('fireTargetAge').value) || 48;

      const res = runSimulation({
        currentNetWorth: nw,
        monthlySavings: sav,
        annualExpenses: exp,
        currentAge: curAge,
        targetAge: tgtAge
      });

      document.getElementById('fireProbValue').textContent = res.fireProbability + '%';
      document.getElementById('fireMedianValue').textContent = formatCrores(res.finalMedian);
      document.getElementById('fireCorpusValue').textContent = formatCrores(res.targetFIRECorpus);

      const canvas = document.getElementById('fireChartCanvas');
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      const dpr = window.devicePixelRatio || 1;
      const w = Math.max(240, (canvas.parentElement?.clientWidth || 320) - 24);
      const h = 216;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      canvas.style.width = w + 'px';
      canvas.style.height = h + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      ctx.clearRect(0, 0, w, h);

      const isLightFire = document.documentElement.getAttribute('data-theme') === 'light';
      const maxVal = Math.max(...res.p90, res.targetFIRECorpus * 1.2, 1000);
      const points = res.labels.length;

      function getX(idx) { return 40 + (idx / Math.max(1, points - 1)) * (w - 60); }
      function getY(val) { return h - 25 - (val / maxVal) * (h - 45); }

      // Gridlines
      ctx.strokeStyle = isLightFire ? 'rgba(15,23,42,0.1)' : 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      for (let g = 0; g < 4; g++) {
        const y = 20 + g * (h - 45) / 3;
        ctx.beginPath();
        ctx.moveTo(40, y);
        ctx.lineTo(w - 20, y);
        ctx.stroke();
      }

      // Draw P10-P90 Confidence Area
      ctx.fillStyle = 'rgba(79,142,247,0.12)';
      ctx.beginPath();
      res.p90.forEach((val, idx) => {
        if (idx === 0) ctx.moveTo(getX(idx), getY(val));
        else ctx.lineTo(getX(idx), getY(val));
      });
      for (let idx = points - 1; idx >= 0; idx--) {
        ctx.lineTo(getX(idx), getY(res.p10[idx]));
      }
      ctx.closePath();
      ctx.fill();

      // P90 Line
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 2;
      ctx.beginPath();
      res.p90.forEach((val, idx) => {
        if (idx === 0) ctx.moveTo(getX(idx), getY(val));
        else ctx.lineTo(getX(idx), getY(val));
      });
      ctx.stroke();

      // P50 Median Line
      ctx.strokeStyle = '#4f8ef7';
      ctx.lineWidth = 3;
      ctx.beginPath();
      res.p50.forEach((val, idx) => {
        if (idx === 0) ctx.moveTo(getX(idx), getY(val));
        else ctx.lineTo(getX(idx), getY(val));
      });
      ctx.stroke();

      // P10 Bear Line
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      res.p10.forEach((val, idx) => {
        if (idx === 0) ctx.moveTo(getX(idx), getY(val));
        else ctx.lineTo(getX(idx), getY(val));
      });
      ctx.stroke();

      // Target Corpus line (Dashed orange)
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(40, getY(res.targetFIRECorpus));
      ctx.lineTo(w - 20, getY(res.targetFIRECorpus));
      ctx.stroke();
      ctx.setLineDash([]);
    }

    setTimeout(drawSimulation, 100);
    recalcBtn.onclick = drawSimulation;
  }

  window.LM_MonteCarloFIRE = {
    runSimulation,
    openFIREModal,
    open: openFIREModal
  };

  console.log('[LM] MonteCarloFIRE simulation module ready.');
})();
