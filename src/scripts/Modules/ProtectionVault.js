/**
 * LedgerMate – ProtectionVault.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Insurance Policy & Family Nominee / Emergency ICE Dossier +
 * Product Warranty, Return Window & Pending Refund Tracker.
 * Persists safely inside synced user store `essentials_settings` + localStorage cache.
 * Exposes: window.LM_ProtectionVault (and CommonJS module.exports)
 * ─────────────────────────────────────────────────────────────────────────────
 */
(function () {
  'use strict';

  var SETTINGS_KEY = 'lm_protection_vault_v1';

  function _esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function _fmtINR(n) {
    return '₹' + Math.round(Number(n || 0)).toLocaleString('en-IN');
  }

  function _uidPrefix() {
    var uid = (typeof window !== 'undefined' && window.LM_Auth && typeof window.LM_Auth.getCurrentUserId === 'function')
      ? window.LM_Auth.getCurrentUserId()
      : 'guest';
    return 'lm_u_' + uid + '_';
  }

  function _readVaultData() {
    var fallback = { policies: [], nominees: [], warranties: [] };
    try {
      if (typeof window !== 'undefined' && window.state && window.state.essentials_settings && window.state.essentials_settings[SETTINGS_KEY]) {
        var parsedSt = typeof window.state.essentials_settings[SETTINGS_KEY] === 'string'
          ? JSON.parse(window.state.essentials_settings[SETTINGS_KEY])
          : window.state.essentials_settings[SETTINGS_KEY];
        if (parsedSt && typeof parsedSt === 'object') {
          return {
            policies: Array.isArray(parsedSt.policies) ? parsedSt.policies : [],
            nominees: Array.isArray(parsedSt.nominees) ? parsedSt.nominees : [],
            warranties: Array.isArray(parsedSt.warranties) ? parsedSt.warranties : []
          };
        }
      }
      if (typeof localStorage !== 'undefined') {
        var raw = localStorage.getItem(_uidPrefix() + SETTINGS_KEY);
        if (raw) {
          var p = JSON.parse(raw);
          return {
            policies: Array.isArray(p.policies) ? p.policies : [],
            nominees: Array.isArray(p.nominees) ? p.nominees : [],
            warranties: Array.isArray(p.warranties) ? p.warranties : []
          };
        }
      }
    } catch (e) {}
    return fallback;
  }

  async function _saveVaultData(data) {
    var payload = {
      policies: Array.isArray(data.policies) ? data.policies : [],
      nominees: Array.isArray(data.nominees) ? data.nominees : [],
      warranties: Array.isArray(data.warranties) ? data.warranties : [],
      updatedAt: new Date().toISOString()
    };
    try {
      if (typeof window !== 'undefined' && window.state) {
        window.state.essentials_settings = window.state.essentials_settings || {};
        window.state.essentials_settings[SETTINGS_KEY] = payload;
      }
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(_uidPrefix() + SETTINGS_KEY, JSON.stringify(payload));
      }
      if (typeof window !== 'undefined' && typeof window.put === 'function') {
        await window.put('essentials_settings', {
          id: 'es_' + SETTINGS_KEY,
          key: SETTINGS_KEY,
          value: payload,
          updatedAt: payload.updatedAt
        });
      }
      if (typeof window !== 'undefined' && typeof window.autoBackup === 'function') window.autoBackup();
    } catch (e) {}
    return payload;
  }

  function computeInsuranceAdequacy(policies, annualIncomeOverride) {
    var list = Array.isArray(policies) ? policies : _readVaultData().policies;
    var annualIncome = Number(annualIncomeOverride || 0);
    if (!annualIncome && typeof window !== 'undefined' && window.state && Array.isArray(window.state.transactions)) {
      var cutoff = new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10);
      annualIncome = window.state.transactions
        .filter(function (t) { return t && !t.deleted && (t.type === 'in' || t.type === 'income') && String(t.date || '') >= cutoff; })
        .reduce(function (s, t) { return s + Number(t.amount || 0); }, 0);
    }
    var recommendedTerm = Math.max(2500000, Math.round(annualIncome * 12));
    var recommendedHealth = 1000000; // ₹10L family baseline
    var termSum = 0;
    var healthSum = 0;
    var totalAnnualPremium = 0;

    list.forEach(function (p) {
      var cover = Number(p.sumAssured || 0);
      var prem = Number(p.premium || 0);
      totalAnnualPremium += prem;
      var k = String(p.type || '').toLowerCase();
      if (k.indexOf('term') !== -1 || k.indexOf('life') !== -1) termSum += cover;
      else if (k.indexOf('health') !== -1 || k.indexOf('mediclaim') !== -1 || k.indexOf('critical') !== -1) healthSum += cover;
    });

    var termPct = recommendedTerm > 0 ? Math.min(100, Math.round((termSum / recommendedTerm) * 100)) : 0;
    var healthPct = recommendedHealth > 0 ? Math.min(100, Math.round((healthSum / recommendedHealth) * 100)) : 0;
    return {
      termCover: termSum,
      recommendedTerm: recommendedTerm,
      termCoveragePct: termPct,
      termGap: Math.max(0, recommendedTerm - termSum),
      healthCover: healthSum,
      recommendedHealth: recommendedHealth,
      healthCoveragePct: healthPct,
      healthGap: Math.max(0, recommendedHealth - healthSum),
      totalAnnualPremium: Math.round(totalAnnualPremium)
    };
  }

  async function addPolicy(policy) {
    var v = _readVaultData();
    var entry = {
      id: policy.id || ('pol_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)),
      type: String(policy.type || 'Term Life').trim(),
      insurer: String(policy.insurer || '').trim(),
      policyNumber: String(policy.policyNumber || '').trim(),
      sumAssured: Math.max(0, Number(policy.sumAssured || 0)),
      premium: Math.max(0, Number(policy.premium || 0)),
      renewalDate: String(policy.renewalDate || '').slice(0, 10),
      nominee: String(policy.nominee || '').trim()
    };
    v.policies.push(entry);
    await _saveVaultData(v);

    // Sync renewal reminder into Notifications when due date supplied
    if (entry.renewalDate && typeof window !== 'undefined' && typeof window.put === 'function' && window.state && Array.isArray(window.state.reminders)) {
      try {
        var rem = {
          id: 'rem_ins_' + entry.id,
          title: '🛡️ ' + entry.insurer + ' ' + entry.type + ' Renewal',
          amount: entry.premium,
          dueDate: entry.renewalDate,
          time: '09:00',
          category: 'Insurance',
          priority: 'high',
          recurrence: 'yearly',
          autoRepeat: true,
          route: './?route=dashboard'
        };
        await window.put('reminders', rem);
        window.state.reminders.push(rem);
      } catch (e) {}
    }
    return entry;
  }

  async function deletePolicy(id) {
    var v = _readVaultData();
    v.policies = v.policies.filter(function (p) { return p.id !== id; });
    await _saveVaultData(v);
  }

  async function addNominee(nom) {
    var v = _readVaultData();
    var entry = {
      id: nom.id || ('nom_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)),
      name: String(nom.name || '').trim(),
      relation: String(nom.relation || 'Spouse / Family').trim(),
      sharePct: Math.min(100, Math.max(1, Number(nom.sharePct || 100))),
      assetScope: String(nom.assetScope || 'All Bank / Demat / Policies').trim(),
      contact: String(nom.contact || '').trim()
    };
    v.nominees.push(entry);
    await _saveVaultData(v);
    return entry;
  }

  async function deleteNominee(id) {
    var v = _readVaultData();
    v.nominees = v.nominees.filter(function (n) { return n.id !== id; });
    await _saveVaultData(v);
  }

  async function addWarrantyRefund(item) {
    var v = _readVaultData();
    var entry = {
      id: item.id || ('wr_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)),
      kind: String(item.kind || 'warranty'), // 'warranty' | 'return' | 'refund'
      title: String(item.title || '').trim(),
      merchant: String(item.merchant || '').trim(),
      amount: Math.max(0, Number(item.amount || 0)),
      expiryDate: String(item.expiryDate || '').slice(0, 10),
      status: item.kind === 'refund' ? (item.status || 'Pending') : 'Active',
      notes: String(item.notes || '').trim()
    };
    v.warranties.push(entry);
    await _saveVaultData(v);
    return entry;
  }

  async function markRefundReceived(id) {
    var v = _readVaultData();
    var found = v.warranties.find(function (w) { return w.id === id; });
    if (!found) return null;
    found.status = 'Received';
    found.resolvedAt = new Date().toISOString();
    await _saveVaultData(v);
    return found;
  }

  async function deleteWarrantyRefund(id) {
    var v = _readVaultData();
    v.warranties = v.warranties.filter(function (w) { return w.id !== id; });
    await _saveVaultData(v);
  }

  function printEmergencyICEDossier() {
    if (typeof window === 'undefined') return;
    var v = _readVaultData();
    var st = window.state || {};
    var accs = Array.isArray(st.accountProfiles) ? st.accountProfiles : [];
    var win = window.open('', '_blank');
    if (!win) {
      if (typeof window.showToast === 'function') window.showToast('Popup blocked — allow popups to print Emergency ICE Dossier.', 'warning');
      return;
    }
    win.document.write(`<!DOCTYPE html><html><head><title>LedgerMate Emergency ICE Family Dossier</title>
      <style>body{font-family:system-ui,-apple-system,sans-serif;padding:28px;color:#0f172a}h1{margin:0 0 6px}h2{margin:20px 0 8px;border-bottom:1px solid #cbd5e1;padding-bottom:4px;font-size:15px}table{width:100%;border-collapse:collapse;font-size:12.5px}th,td{padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:left}@media print{button{display:none}}</style>
      </head><body>
      <h1>🛡️ Family Emergency &amp; ICE Financial Dossier</h1>
      <div style="font-size:12px;color:#475569;">Generated from LedgerMate · ${new Date().toLocaleDateString()} · Store securely offline for family access</div>
      <h2>Insurance Policies (${v.policies.length})</h2>
      <table><tr><th>Type</th><th>Insurer</th><th>Policy #</th><th>Cover</th><th>Nominee</th><th>Renewal</th></tr>
      ${v.policies.map(function (p) { return '<tr><td>' + _esc(p.type) + '</td><td>' + _esc(p.insurer) + '</td><td>' + _esc(p.policyNumber || '—') + '</td><td>' + _fmtINR(p.sumAssured) + '</td><td>' + _esc(p.nominee || '—') + '</td><td>' + _esc(p.renewalDate || '—') + '</td></tr>'; }).join('') || '<tr><td colspan="6">No policies logged yet</td></tr>'}
      </table>
      <h2>Registered Nominees (${v.nominees.length})</h2>
      <table><tr><th>Name</th><th>Relation</th><th>Share</th><th>Scope / Assets</th><th>Contact</th></tr>
      ${v.nominees.map(function (n) { return '<tr><td>' + _esc(n.name) + '</td><td>' + _esc(n.relation) + '</td><td>' + _esc(n.sharePct) + '%</td><td>' + _esc(n.assetScope) + '</td><td>' + _esc(n.contact || '—') + '</td></tr>'; }).join('') || '<tr><td colspan="5">No nominees added yet</td></tr>'}
      </table>
      <h2>Tracked Bank &amp; Demat Accounts (${accs.length})</h2>
      <table><tr><th>Account</th><th>Type</th></tr>
      ${accs.map(function (a) { return '<tr><td>' + _esc(a.name || a.account || a.id) + '</td><td>' + _esc(a.type || 'Bank') + '</td></tr>'; }).join('') || '<tr><td colspan="2">Configured in Account Profiles</td></tr>'}
      </table>
      <div style="margin-top:20px;"><button onclick="window.print()" style="padding:8px 16px;background:#0f172a;color:#fff;border:none;border-radius:6px;cursor:pointer;">🖨️ Print ICE Dossier</button></div>
      </body></html>`);
    win.document.close();
  }

  function openModal(initialTab) {
    if (typeof document === 'undefined') return;
    var existing = document.getElementById('lm-protection-modal');
    if (existing) existing.remove();
    var activeTab = initialTab === 'warranty' ? 'warranty' : 'insurance';

    var overlay = document.createElement('div');
    overlay.id = 'lm-protection-modal';
    overlay.className = 'modal-overlay show';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(4,7,18,0.82);backdrop-filter:blur(8px);z-index:10040;display:flex;align-items:center;justify-content:center;padding:14px;';

    function render() {
      var data = _readVaultData();
      var adeq = computeInsuranceAdequacy(data.policies);
      var pendingRefunds = data.warranties.filter(function (w) { return w.kind === 'refund' && w.status !== 'Received'; });
      var pendingRefundSum = pendingRefunds.reduce(function (s, w) { return s + Number(w.amount || 0); }, 0);

      overlay.innerHTML = `
        <div class="modal" style="max-width:820px;width:100%;max-height:90vh;display:flex;flex-direction:column;background:var(--bg2,#0f172a);border:1px solid var(--border,rgba(255,255,255,0.12));border-radius:18px;overflow:hidden;">
          <div style="padding:16px 20px;border-bottom:1px solid var(--border,rgba(255,255,255,0.1));display:flex;justify-content:space-between;align-items:center;gap:10px;">
            <div>
              <h3 style="margin:0;font-size:16px;font-weight:800;color:var(--text,#f8fafc);">🛡️ Protection, ICE Nominee &amp; Warranty Vault</h3>
              <div style="font-size:11.5px;color:var(--text-3,#94a3b8);margin-top:2px;">Term/Health adequacy check, nominee registry, return deadlines &amp; pending refunds</div>
            </div>
            <button type="button" id="lmPvClose" style="background:none;border:none;color:var(--text-3,#94a3b8);font-size:22px;cursor:pointer;">&times;</button>
          </div>
          <div style="display:flex;gap:8px;padding:10px 20px;border-bottom:1px solid var(--border,rgba(255,255,255,0.08));">
            <button type="button" data-pv-tab="insurance" style="padding:6px 14px;border-radius:8px;font-size:12px;font-weight:700;cursor:pointer;border:1px solid ${activeTab === 'insurance' ? 'rgba(20,184,166,0.45)' : 'var(--border)'};background:${activeTab === 'insurance' ? 'rgba(20,184,166,0.16)' : 'transparent'};color:${activeTab === 'insurance' ? '#14b8a6' : 'var(--text-2)'};">🛡️ Insurance &amp; ICE (${data.policies.length})</button>
            <button type="button" data-pv-tab="warranty" style="padding:6px 14px;border-radius:8px;font-size:12px;font-weight:700;cursor:pointer;border:1px solid ${activeTab === 'warranty' ? 'rgba(20,184,166,0.45)' : 'var(--border)'};background:${activeTab === 'warranty' ? 'rgba(20,184,166,0.16)' : 'transparent'};color:${activeTab === 'warranty' ? '#14b8a6' : 'var(--text-2)'};">🧾 Warranties &amp; Refunds (${data.warranties.length})</button>
          </div>
          <div id="lmPvBody" style="padding:16px 20px;overflow-y:auto;flex:1;">
            ${activeTab === 'insurance' ? `
              <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;margin-bottom:14px;">
                <div style="padding:12px;border-radius:12px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.08);">
                  <div style="font-size:11px;color:var(--text-3);">Term Life Cover (${adeq.termCoveragePct}% of 12× goal)</div>
                  <div style="font-size:17px;font-weight:800;color:#14b8a6;">${_fmtINR(adeq.termCover)}</div>
                  <div style="font-size:11px;color:var(--text-3);">Gap: ${_fmtINR(adeq.termGap)}</div>
                </div>
                <div style="padding:12px;border-radius:12px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.08);">
                  <div style="font-size:11px;color:var(--text-3);">Health Cover (${adeq.healthCoveragePct}% of ₹10L baseline)</div>
                  <div style="font-size:17px;font-weight:800;color:#38bdf8;">${_fmtINR(adeq.healthCover)}</div>
                  <div style="font-size:11px;color:var(--text-3);">Annual Premiums: ${_fmtINR(adeq.totalAnnualPremium)}</div>
                </div>
                <div style="padding:12px;border-radius:12px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.08);display:flex;align-items:center;justify-content:space-between;">
                  <div><div style="font-size:11px;color:var(--text-3);">Nominees Listed</div><div style="font-size:17px;font-weight:800;">${data.nominees.length}</div></div>
                  <button type="button" id="lmPvPrintIce" style="padding:7px 11px;border-radius:8px;border:1px solid rgba(20,184,166,0.4);background:rgba(20,184,166,0.14);color:#14b8a6;font-size:11.5px;font-weight:700;cursor:pointer;">🖨️ ICE Dossier</button>
                </div>
              </div>
              <form id="lmPvPolForm" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(125px,1fr));gap:8px;margin-bottom:14px;padding:12px;border-radius:12px;background:rgba(255,255,255,0.025);border:1px solid rgba(255,255,255,0.08);">
                <select id="pvPolType" class="form-input"><option>Term Life</option><option>Health / Floater</option><option>Critical Illness</option><option>Accident</option><option>Home / Gadget</option></select>
                <input id="pvPolInsurer" class="form-input" placeholder="Insurer (HDFC Ergo…)" required />
                <input id="pvPolCover" type="number" class="form-input" placeholder="Cover (₹)" required min="1" />
                <input id="pvPolPrem" type="number" class="form-input" placeholder="Annual Prem (₹)" min="0" />
                <input id="pvPolDate" type="date" class="form-input" title="Renewal Date" />
                <input id="pvPolNom" class="form-input" placeholder="Nominee" />
                <button type="submit" class="btn-submit" style="padding:8px 12px;">+ Add Policy</button>
              </form>
              <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:14px;">
                ${data.policies.map(function (p) {
                  return '<div style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-radius:10px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.07);">' +
                    '<div><div style="font-weight:700;font-size:13px;">' + _esc(p.type) + ' · ' + _esc(p.insurer) + '</div>' +
                    '<div style="font-size:11px;color:var(--text-3);">Cover: ' + _fmtINR(p.sumAssured) + ' · Prem: ' + _fmtINR(p.premium) + '/yr' + (p.renewalDate ? ' · Renews ' + _esc(p.renewalDate) : '') + (p.nominee ? ' · Nominee: ' + _esc(p.nominee) : '') + '</div></div>' +
                    '<button type="button" data-del-pol="' + _esc(p.id) + '" style="background:none;border:none;color:#fb7185;cursor:pointer;font-size:14px;">🗑️</button></div>';
                }).join('') || '<div style="text-align:center;color:var(--text-3);font-size:12px;padding:12px;">No insurance policies recorded yet.</div>'}
              </div>
              <form id="lmPvNomForm" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;margin-bottom:10px;">
                <input id="pvNomName" class="form-input" placeholder="Nominee Name*" required />
                <input id="pvNomRel" class="form-input" placeholder="Relation (Spouse…)" />
                <input id="pvNomShare" type="number" class="form-input" value="100" min="1" max="100" placeholder="Share %" />
                <input id="pvNomScope" class="form-input" placeholder="Scope (All Banks/Demat)" />
                <button type="submit" class="btn-secondary" style="padding:8px 10px;">+ Add Nominee</button>
              </form>
              <div style="display:flex;flex-wrap:wrap;gap:6px;">
                ${data.nominees.map(function (n) {
                  return '<span style="display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:99px;background:rgba(56,189,248,0.12);border:1px solid rgba(56,189,248,0.3);font-size:11.5px;">' +
                    '👤 ' + _esc(n.name) + ' (' + _esc(n.relation) + ' · ' + _esc(n.sharePct) + '%)' +
                    '<button type="button" data-del-nom="' + _esc(n.id) + '" style="background:none;border:none;color:#fb7185;cursor:pointer;">×</button></span>';
                }).join('')}
              </div>
            ` : `
              <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 14px;border-radius:10px;background:rgba(245,158,11,0.1);border:1px solid rgba(245,158,11,0.3);margin-bottom:12px;">
                <span style="font-size:12px;font-weight:700;color:#fbbf24;">⏳ Pending Refunds Awaiting Credit: ${pendingRefunds.length} (${_fmtINR(pendingRefundSum)})</span>
              </div>
              <form id="lmPvWrForm" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(125px,1fr));gap:8px;margin-bottom:14px;padding:12px;border-radius:12px;background:rgba(255,255,255,0.025);border:1px solid rgba(255,255,255,0.08);">
                <select id="pvWrKind" class="form-input"><option value="warranty">Product Warranty</option><option value="return">Return Window</option><option value="refund">Pending Refund</option></select>
                <input id="pvWrTitle" class="form-input" placeholder="Item / Order*" required />
                <input id="pvWrMerch" class="form-input" placeholder="Merchant (Amazon…)" />
                <input id="pvWrAmt" type="number" class="form-input" placeholder="Amount (₹)" min="0" />
                <input id="pvWrDate" type="date" class="form-input" title="Expiry / Expected Date" />
                <button type="submit" class="btn-submit" style="padding:8px 12px;">+ Save Tracker</button>
              </form>
              <div style="display:flex;flex-direction:column;gap:8px;">
                ${data.warranties.map(function (w) {
                  var isPendRef = w.kind === 'refund' && w.status !== 'Received';
                  return '<div style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-radius:10px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.07);gap:10px;">' +
                    '<div><div style="font-weight:700;font-size:13px;">' + (w.kind === 'refund' ? '💸' : w.kind === 'return' ? '📦' : '🛡️') + ' ' + _esc(w.title) + ' <span style="font-size:11px;color:#14b8a6;">[' + _esc(w.status) + ']</span></div>' +
                    '<div style="font-size:11px;color:var(--text-3);">' + _esc(w.merchant || 'Merchant') + ' · ' + _fmtINR(w.amount) + (w.expiryDate ? ' · Due/Exp ' + _esc(w.expiryDate) : '') + '</div></div>' +
                    '<div style="display:flex;gap:6px;align-items:center;">' +
                    (isPendRef ? '<button type="button" data-recv-wr="' + _esc(w.id) + '" style="padding:4px 8px;border-radius:6px;border:1px solid rgba(16,185,129,0.4);background:rgba(16,185,129,0.16);color:#34d399;font-size:11px;font-weight:700;cursor:pointer;">✓ Received</button>' : '') +
                    '<button type="button" data-del-wr="' + _esc(w.id) + '" style="background:none;border:none;color:#fb7185;cursor:pointer;">🗑️</button></div></div>';
                }).join('') || '<div style="text-align:center;color:var(--text-3);font-size:12px;padding:12px;">No warranties, return windows, or pending refunds tracked yet.</div>'}
              </div>
            `}
          </div>
        </div>
      `;

      document.getElementById('lmPvClose').onclick = function () { overlay.remove(); };
      overlay.querySelectorAll('[data-pv-tab]').forEach(function (b) {
        b.onclick = function () { activeTab = b.dataset.pvTab; render(); };
      });
      var printBtn = document.getElementById('lmPvPrintIce');
      if (printBtn) printBtn.onclick = printEmergencyICEDossier;

      var polForm = document.getElementById('lmPvPolForm');
      if (polForm) {
        polForm.onsubmit = async function (e) {
          e.preventDefault();
          await addPolicy({
            type: document.getElementById('pvPolType').value,
            insurer: document.getElementById('pvPolInsurer').value,
            sumAssured: document.getElementById('pvPolCover').value,
            premium: document.getElementById('pvPolPrem').value,
            renewalDate: document.getElementById('pvPolDate').value,
            nominee: document.getElementById('pvPolNom').value
          });
          render();
        };
      }
      var nomForm = document.getElementById('lmPvNomForm');
      if (nomForm) {
        nomForm.onsubmit = async function (e) {
          e.preventDefault();
          await addNominee({
            name: document.getElementById('pvNomName').value,
            relation: document.getElementById('pvNomRel').value,
            sharePct: document.getElementById('pvNomShare').value,
            assetScope: document.getElementById('pvNomScope').value
          });
          render();
        };
      }
      var wrForm = document.getElementById('lmPvWrForm');
      if (wrForm) {
        wrForm.onsubmit = async function (e) {
          e.preventDefault();
          await addWarrantyRefund({
            kind: document.getElementById('pvWrKind').value,
            title: document.getElementById('pvWrTitle').value,
            merchant: document.getElementById('pvWrMerch').value,
            amount: document.getElementById('pvWrAmt').value,
            expiryDate: document.getElementById('pvWrDate').value
          });
          render();
        };
      }
      overlay.querySelectorAll('[data-del-pol]').forEach(function (b) {
        b.onclick = async function () { await deletePolicy(b.dataset.delPol); render(); };
      });
      overlay.querySelectorAll('[data-del-nom]').forEach(function (b) {
        b.onclick = async function () { await deleteNominee(b.dataset.delNom); render(); };
      });
      overlay.querySelectorAll('[data-recv-wr]').forEach(function (b) {
        b.onclick = async function () { await markRefundReceived(b.dataset.recvWr); render(); };
      });
      overlay.querySelectorAll('[data-del-wr]').forEach(function (b) {
        b.onclick = async function () { await deleteWarrantyRefund(b.dataset.delWr); render(); };
      });
    }

    overlay.onclick = function (e) { if (e.target === overlay) overlay.remove(); };
    document.body.appendChild(overlay);
    render();
  }

  var api = {
    getData: _readVaultData,
    computeInsuranceAdequacy: computeInsuranceAdequacy,
    addPolicy: addPolicy,
    deletePolicy: deletePolicy,
    addNominee: addNominee,
    deleteNominee: deleteNominee,
    addWarrantyRefund: addWarrantyRefund,
    markRefundReceived: markRefundReceived,
    deleteWarrantyRefund: deleteWarrantyRefund,
    printEmergencyICEDossier: printEmergencyICEDossier,
    openModal: openModal
  };

  if (typeof window !== 'undefined') window.LM_ProtectionVault = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  console.log('[LM] ProtectionVault (Insurance ICE + Warranty/Refunds) initialized.');
})();
