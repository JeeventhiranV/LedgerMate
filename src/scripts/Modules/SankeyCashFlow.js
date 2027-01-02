/**
 * LedgerMate – SankeyCashFlow.js
 * ─────────────────────────────────────────────────────────────
 * Interactive Cash Flow Sankey Visualizer with dynamic period
 * filtering (This Month, Last 3 Months, YTD, All-Time) and
 * vector SVG / high-res PNG export engine.
 * Exposes: window.LM_Sankey, window.openSankeyModal
 * ─────────────────────────────────────────────────────────────
 */
(function () {
  'use strict';

  var activePeriod = 'current_month';

  function calculateFlowData(periodKey) {
    var txs = (window.state && window.state.transactions) ? window.state.transactions : [];
    var now = new Date();
    var curMonth = now.toISOString().slice(0, 7);
    var key = periodKey || 'current_month';

    if (key === 'current_month' || /^\d{4}-\d{2}$/.test(key)) {
      var targetMonth = key === 'current_month' ? curMonth : key;
      txs = txs.filter(function (t) { return (t.date || '').startsWith(targetMonth); });
    } else if (key === 'last_3_months') {
      var d90 = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      txs = txs.filter(function (t) { return (t.date || '') >= d90; });
    } else if (key === 'ytd') {
      var startOfYear = now.getFullYear() + '-01-01';
      txs = txs.filter(function (t) { return (t.date || '') >= startOfYear; });
    } // else 'all_time': keep all

    var incomeSources = {};
    var expenseCategories = {};
    var totalIncome = 0;
    var totalExpense = 0;

    txs.forEach(function (t) {
      var amt = parseFloat(t.amount) || 0;
      if (amt <= 0) return;
      var cat = t.category || 'Other';

      if (t.type === 'in' || t.type === 'income') {
        totalIncome += amt;
        incomeSources[cat] = (incomeSources[cat] || 0) + amt;
      } else if (t.type === 'out' || t.type === 'expense' || !t.type) {
        totalExpense += amt;
        expenseCategories[cat] = (expenseCategories[cat] || 0) + amt;
      }
    });

    if (totalIncome === 0 && totalExpense === 0) {
      // Demo fallback if no transactions in selected period
      return {
        isEmpty: true,
        period: key,
        totalIncome: 100000,
        totalExpense: 65000,
        netSavings: 35000,
        incomeSources: { 'Salary': 90000, 'Investments': 10000 },
        needsTotal: 40000,
        wantsTotal: 25000,
        detailedNeeds: { 'Rent': 25000, 'Groceries': 15000 },
        detailedWants: { 'Dining': 15000, 'Shopping': 10000 }
      };
    }

    var needsCats = ['Bills & Utilities', 'Bills', 'Groceries', 'Rent', 'Healthcare', 'Transport & Fuel', 'Education'];
    var wantsCats = ['Food & Dining', 'Food', 'Shopping', 'Entertainment', 'Subscriptions', 'Travel', 'Personal Care'];

    var needsTotal = 0, wantsTotal = 0, otherExpense = 0;
    var detailedNeeds = {}, detailedWants = {};

    Object.keys(expenseCategories).forEach(function (c) {
      var val = expenseCategories[c];
      if (needsCats.some(function (nc) { return c.toLowerCase().includes(nc.toLowerCase()); })) {
        needsTotal += val;
        detailedNeeds[c] = val;
      } else if (wantsCats.some(function (wc) { return c.toLowerCase().includes(wc.toLowerCase()); })) {
        wantsTotal += val;
        detailedWants[c] = val;
      } else {
        otherExpense += val;
        detailedWants[c] = val;
      }
    });

    var netSavings = Math.max(0, totalIncome - totalExpense);

    return {
      isEmpty: false,
      period: key,
      totalIncome: totalIncome,
      totalExpense: totalExpense,
      netSavings: netSavings,
      incomeSources: incomeSources,
      needsTotal: needsTotal,
      wantsTotal: wantsTotal + otherExpense,
      detailedNeeds: detailedNeeds,
      detailedWants: detailedWants
    };
  }

  function exportSankeySVG(containerId) {
    var svg = document.querySelector('#' + containerId + ' svg');
    if (!svg) return;
    try {
      var serializer = new XMLSerializer();
      var source = serializer.serializeToString(svg);
      var blob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'LedgerMate-CashFlow-Sankey-' + activePeriod + '.svg';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      if (typeof showToast === 'function') showToast('✅ Sankey SVG exported!', 'success');
    } catch (e) {
      if (typeof showToast === 'function') showToast('Export failed: ' + e.message, 'error');
    }
  }

  function exportSankeyPNG(containerId) {
    var svg = document.querySelector('#' + containerId + ' svg');
    if (!svg) return;
    try {
      var serializer = new XMLSerializer();
      var source = serializer.serializeToString(svg);
      var img = new Image();
      var svgBlob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });
      var url = URL.createObjectURL(svgBlob);
      img.onload = function () {
        var canvas = document.createElement('canvas');
        canvas.width = 1520;
        canvas.height = 640;
        var ctx = canvas.getContext('2d');
        ctx.fillStyle = '#11151f';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        var pngUrl = canvas.toDataURL('image/png');
        var a = document.createElement('a');
        a.href = pngUrl;
        a.download = 'LedgerMate-CashFlow-Sankey-' + activePeriod + '.png';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        if (typeof showToast === 'function') showToast('✅ Sankey PNG exported!', 'success');
      };
      img.src = url;
    } catch (e) {
      if (typeof showToast === 'function') showToast('Export failed: ' + e.message, 'error');
    }
  }

  function renderSankeySVG(containerId, periodKey) {
    var container = document.getElementById(containerId);
    if (!container) return;

    activePeriod = periodKey || activePeriod || 'current_month';
    var data = calculateFlowData(activePeriod);

    var fmt = function (v) {
      if (typeof window.fmtINR === 'function') return window.fmtINR(v);
      return '₹' + Math.round(v).toLocaleString('en-IN');
    };

    var periodLabels = {
      'current_month': 'This Month',
      'last_3_months': 'Last 3 Months',
      'ytd': 'Year to Date',
      'all_time': 'All Time'
    };

    var periodBtnsHtml = Object.keys(periodLabels).map(function (k) {
      var isActive = (activePeriod === k);
      var activeStyle = isActive
        ? 'background:var(--teal,#00d4b4);color:#0a0e17;font-weight:700;border-color:transparent;'
        : 'background:rgba(255,255,255,0.05);color:var(--text2,#8896b8);border:1px solid rgba(255,255,255,0.1);';
      return '<button class="lm-sankey-period-btn" data-period="' + k + '" style="padding:5px 12px;border-radius:20px;font-size:12px;cursor:pointer;transition:all 0.15s;' + activeStyle + '">' + periodLabels[k] + '</button>';
    }).join(' ');

    var totalIn = Math.max(1, Number(data.totalIncome) || 1);
    var srcEntries = Object.entries(data.incomeSources || {}).sort(function (a, b) { return b[1] - a[1]; });
    var primaryLabel = srcEntries[0] ? srcEntries[0][0] : 'Primary Inflow';
    var primaryAmt = srcEntries[0] ? srcEntries[0][1] : totalIn * 0.85;
    var secondaryAmt = srcEntries.length > 1
      ? srcEntries.slice(1).reduce(function (s, e) { return s + (Number(e[1]) || 0); }, 0)
      : Math.max(0, totalIn - primaryAmt);
    var secondaryLabel = srcEntries.length === 2 ? srcEntries[1][0] : 'Other Inflows';

    var scaleWidth = function (val) {
      return Math.max(4, Math.min(34, Math.round((Math.max(0, Number(val) || 0) / totalIn) * 44)));
    };
    var wIn1 = scaleWidth(primaryAmt);
    var wIn2 = scaleWidth(secondaryAmt);
    var wNeeds = scaleWidth(data.needsTotal || 0);
    var wWants = scaleWidth(data.wantsTotal || 0);
    var wSave = scaleWidth(data.netSavings || 0);
    var escSvg = function (s) { return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); };

    container.innerHTML = `
      <div style="background:var(--card,#151922);border:1px solid var(--border,#262f45);border-radius:14px;padding:20px;color:var(--text,#e8eaf6);">
        <!-- Top Toolbar: Period Filtering & Export Options -->
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;flex-wrap:wrap;gap:12px;">
          <div>
            <h4 style="font-size:15px;font-weight:700;display:flex;align-items:center;gap:6px;margin:0 0 4px 0;">🌊 Cash Flow Sankey Diagram</h4>
            <p style="font-size:11px;color:var(--text2,#8896b8);margin:0;">Visualize money flow from income sources into essential needs, discretionary wants, and savings.</p>
          </div>

          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <div style="display:flex;gap:4px;background:rgba(0,0,0,0.25);padding:3px;border-radius:24px;">
              ${periodBtnsHtml}
            </div>
            <div style="display:flex;gap:6px;">
              <button id="lm-sankey-exp-svg" class="btn-secondary" style="padding:5px 10px;font-size:11px;border-radius:6px;display:inline-flex;align-items:center;gap:4px;" title="Export as Vector SVG">
                📥 SVG
              </button>
              <button id="lm-sankey-exp-png" class="btn-secondary" style="padding:5px 10px;font-size:11px;border-radius:6px;display:inline-flex;align-items:center;gap:4px;" title="Export as High-Res PNG">
                📷 PNG
              </button>
            </div>
          </div>
        </div>

        <!-- Metric Badges -->
        <div style="display:flex;gap:14px;font-size:12px;margin-bottom:16px;padding-bottom:12px;border-bottom:1px solid rgba(255,255,255,0.05);flex-wrap:wrap;">
          <span style="color:#10b981;font-weight:600;">● Total Inflow: ${fmt(data.totalIncome)}</span>
          <span style="color:#f43f5e;font-weight:600;">● Total Outflow: ${fmt(data.totalExpense)}</span>
          <span style="color:#00d4b4;font-weight:600;">● Net Savings: ${fmt(data.netSavings)}</span>
          ${data.isEmpty ? '<span style="color:#f59e0b;font-size:11px;font-style:italic;">(Sample demonstration preview – log transactions to populate real figures)</span>' : ''}
        </div>

        <svg viewBox="0 0 760 320" style="width:100%;height:auto;overflow:visible;font-family:var(--lm-font-sans,sans-serif);">
          <defs>
            <linearGradient id="grad-in-mid" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stop-color="#10b981" stop-opacity="0.45"/>
              <stop offset="100%" stop-color="#4f8ef7" stop-opacity="0.45"/>
            </linearGradient>
            <linearGradient id="grad-mid-needs" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stop-color="#4f8ef7" stop-opacity="0.45"/>
              <stop offset="100%" stop-color="#f59e0b" stop-opacity="0.45"/>
            </linearGradient>
            <linearGradient id="grad-mid-wants" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stop-color="#4f8ef7" stop-opacity="0.45"/>
              <stop offset="100%" stop-color="#f43f5e" stop-opacity="0.45"/>
            </linearGradient>
            <linearGradient id="grad-mid-save" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stop-color="#4f8ef7" stop-opacity="0.45"/>
              <stop offset="100%" stop-color="#00d4b4" stop-opacity="0.45"/>
            </linearGradient>
          </defs>

          <!-- Paths / Proportional Ribbons -->
          <path id="flow-path-in1" d="M 120 70 C 220 70, 220 150, 320 150" fill="none" stroke="rgba(16, 185, 129, 0.36)" stroke-width="${wIn1}" stroke-linecap="round"/>
          <path id="flow-path-in2" d="M 120 180 C 220 180, 220 165, 320 165" fill="none" stroke="rgba(16, 185, 129, 0.28)" stroke-width="${wIn2}" stroke-linecap="round"/>

          <path id="flow-path-needs" d="M 370 132 C 460 132, 460 72, 560 72" fill="none" stroke="rgba(245, 158, 11, 0.36)" stroke-width="${wNeeds}" stroke-linecap="round"/>
          <path id="flow-path-wants" d="M 370 160 C 460 160, 460 185, 560 185" fill="none" stroke="rgba(244, 63, 94, 0.36)" stroke-width="${wWants}" stroke-linecap="round"/>
          <path id="flow-path-save" d="M 370 187 C 460 187, 460 282, 560 282" fill="none" stroke="rgba(0, 212, 180, 0.38)" stroke-width="${wSave}" stroke-linecap="round"/>

          <!-- Glowing Energy Particle Streams -->
          <circle r="4" fill="#10b981" filter="drop-shadow(0 0 8px #10b981)">
            <animateMotion dur="2.2s" repeatCount="indefinite" path="M 120 70 C 220 70, 220 150, 320 150"/>
          </circle>
          <circle r="3.5" fill="#10b981" filter="drop-shadow(0 0 6px #10b981)">
            <animateMotion dur="2.5s" repeatCount="indefinite" path="M 120 180 C 220 180, 220 165, 320 165"/>
          </circle>
          <circle r="4.5" fill="#f59e0b" filter="drop-shadow(0 0 8px #f59e0b)">
            <animateMotion dur="2.4s" repeatCount="indefinite" path="M 370 132 C 460 132, 460 72, 560 72"/>
          </circle>
          <circle r="4.5" fill="#f43f5e" filter="drop-shadow(0 0 8px #f43f5e)">
            <animateMotion dur="2.1s" repeatCount="indefinite" path="M 370 160 C 460 160, 460 185, 560 185"/>
          </circle>
          <circle r="5" fill="#00d4b4" filter="drop-shadow(0 0 10px #00d4b4)">
            <animateMotion dur="1.9s" repeatCount="indefinite" path="M 370 187 C 460 187, 460 282, 560 282"/>
          </circle>

          <!-- Level 1 Nodes: Inflow Sources -->
          <g transform="translate(10, 45)">
            <rect width="120" height="50" rx="8" fill="#152620" stroke="#10b981" stroke-width="1.5"/>
            <text x="10" y="22" font-size="10.5" font-weight="600" fill="#10b981">${escSvg(primaryLabel.slice(0, 15))}</text>
            <text x="10" y="38" font-size="12" font-weight="700" fill="#ffffff">${fmt(primaryAmt)}</text>
          </g>
          <g transform="translate(10, 155)">
            <rect width="120" height="50" rx="8" fill="#152620" stroke="#10b981" stroke-width="1.5"/>
            <text x="10" y="22" font-size="10.5" font-weight="600" fill="#10b981">${escSvg(secondaryLabel.slice(0, 15))}</text>
            <text x="10" y="38" font-size="12" font-weight="700" fill="#ffffff">${fmt(secondaryAmt)}</text>
          </g>

          <!-- Level 2 Node: Total Flow Hub -->
          <g transform="translate(290, 105)">
            <rect width="100" height="110" rx="10" fill="#18253d" stroke="#4f8ef7" stroke-width="2"/>
            <text x="12" y="35" font-size="11" font-weight="600" fill="#4f8ef7">TOTAL INFLOW</text>
            <text x="12" y="58" font-size="14" font-weight="700" fill="#ffffff">${fmt(data.totalIncome)}</text>
            <text x="12" y="85" font-size="10" fill="#8896b8">100% Capital</text>
          </g>

          <!-- Level 3 Nodes: Allocations -->
          <g transform="translate(560, 35)">
            <rect width="180" height="55" rx="8" fill="#2d2215" stroke="#f59e0b" stroke-width="1.5"/>
            <text x="12" y="22" font-size="11" font-weight="600" fill="#f59e0b">🛡️ Essential Needs</text>
            <text x="12" y="42" font-size="13" font-weight="700" fill="#ffffff">${fmt(data.needsTotal || data.totalExpense * 0.5)}</text>
          </g>

          <g transform="translate(560, 145)">
            <rect width="180" height="55" rx="8" fill="#2d151c" stroke="#f43f5e" stroke-width="1.5"/>
            <text x="12" y="22" font-size="11" font-weight="600" fill="#f43f5e">🎉 Lifestyle & Wants</text>
            <text x="12" y="42" font-size="13" font-weight="700" fill="#ffffff">${fmt(data.wantsTotal || data.totalExpense * 0.3)}</text>
          </g>

          <g transform="translate(560, 245)">
            <rect width="180" height="55" rx="8" fill="#102a28" stroke="#00d4b4" stroke-width="1.5"/>
            <text x="12" y="22" font-size="11" font-weight="600" fill="#00d4b4">💰 Net Savings / Wealth</text>
            <text x="12" y="42" font-size="13" font-weight="700" fill="#ffffff">${fmt(data.netSavings || data.totalIncome * 0.2)}</text>
          </g>
        </svg>
      </div>
    `;

    // Bind period button clicks
    container.querySelectorAll('.lm-sankey-period-btn').forEach(function (btn) {
      btn.onclick = function () {
        var p = btn.getAttribute('data-period');
        renderSankeySVG(containerId, p);
      };
    });

    // Bind export button clicks
    var btnSvg = container.querySelector('#lm-sankey-exp-svg');
    if (btnSvg) btnSvg.onclick = function () { exportSankeySVG(containerId); };

    var btnPng = container.querySelector('#lm-sankey-exp-png');
    if (btnPng) btnPng.onclick = function () { exportSankeyPNG(containerId); };
  }

  function showSankeyModal() {
    var existing = document.getElementById('lm-sankey-modal');
    if (existing) existing.remove();
    var pageHost = document.getElementById('sankeyPageContent');
    var isPageMode = !!(pageHost && typeof window.LM_mountToolPage === 'function');

    var inner = `
      <div class="${isPageMode ? 'lm-tool-page-wrap' : 'modal-box glass'}" style="${isPageMode ? '' : 'background:var(--lm-m3-surface);border:1px solid var(--lm-m3-divider);border-radius:18px;max-width:860px;width:96%;max-height:90vh;display:flex;flex-direction:column;color:var(--text);'}">
        <div class="${isPageMode ? 'lm-tool-top-head' : ''}" style="${isPageMode ? '' : 'padding:14px 20px;border-bottom:1px solid var(--lm-m3-divider);display:flex;justify-content:space-between;align-items:center;'}">
          <div>
            <h3 class="lm-tool-title">🌊 Cash Flow Sankey Visualizer</h3>
            <p class="lm-tool-sub">Trace how monthly income distributes across categories, bills &amp; savings</p>
          </div>
          ${isPageMode ? '' : '<button id="lm-sankey-close" style="background:none;border:none;color:var(--text-3);font-size:24px;cursor:pointer;line-height:1;" title="Close">&times;</button>'}
        </div>
        <div id="lm-sankey-body" class="${isPageMode ? 'lm-tool-card' : ''}" style="${isPageMode ? 'overflow-x:auto;' : 'padding:16px 20px;overflow-y:auto;overflow-x:auto;-webkit-overflow-scrolling:touch;'}"></div>
      </div>
    `;

    if (isPageMode) {
      window.LM_mountToolPage('sankey', pageHost, inner, {
        title: 'Cashflow Sankey',
        sub: 'Income-to-expense flow map',
        subpage: true
      });
    } else {
      var modal = document.createElement('div');
      modal.id = 'lm-sankey-modal';
      modal.className = 'modal-overlay show';
      modal.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,.82);z-index:99999;display:flex;align-items:center;justify-content:center;padding:12px;backdrop-filter:blur(6px);';
      modal.innerHTML = inner;
      document.body.appendChild(modal);
      if (window.LM_hideBottomNav) window.LM_hideBottomNav();
      function closeModal() {
        modal.remove();
        if (window.LM_syncModalState) window.LM_syncModalState();
      }
      document.getElementById('lm-sankey-close').onclick = closeModal;
      modal.onclick = function (e) { if (e.target === modal) closeModal(); };
    }

    renderSankeySVG('lm-sankey-body', activePeriod || 'current_month');
  }

  window.LM_Sankey = {
    render: renderSankeySVG,
    showModal: showSankeyModal,
    calculateFlowData: calculateFlowData,
    exportSVG: exportSankeySVG,
    exportPNG: exportSankeyPNG
  };
  window.openSankeyModal = showSankeyModal;
  window.LM_openCashFlowVisualizer = showSankeyModal;

  console.log('[LM] SankeyCashFlow module initialized with period filtering & SVG/PNG export.');
})();
