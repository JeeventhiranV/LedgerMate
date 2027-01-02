/* ════════════════════════════════════════════════════════════
   DROPDOWN MANAGER — Premium UI with Default Value Support
════════════════════════════════════════════════════════════ */

const DD_META = {
  accounts:    { label: 'Accounts',           icon: '🏦', ico: 'landmark', color: 'var(--blue)' },
  categories:  { label: 'Categories',         icon: '📂', ico: 'tag',      color: 'var(--violet)' },
  persons:     { label: 'Persons (Loans)',     icon: '👤', ico: 'users',    color: 'var(--teal)' },
  recurrences: { label: 'Recurrence Types',   icon: '🔁', ico: 'repeat',   color: 'var(--gold)' }
};

function renderDropdownManager() {
  const dv = state.dropdowns || { accounts: [], categories: [], persons: [], recurrences: [] };
  if (!dv.defaults) dv.defaults = {};

  const _escDd = (s) => (typeof escapeHtml === 'function')
    ? escapeHtml(s)
    : String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const makeSection = (arrKey) => {
    const meta  = DD_META[arrKey];
    const items = dv[arrKey] || [];
    const def   = dv.defaults[arrKey] || '';

    const rows = items.length
      ? items.map((item, idx) => {
          const isDefault = item === def;
          const prof = (arrKey === 'accounts' && state.settings?.accountProfiles) ? state.settings.accountProfiles[item] : null;
          const balHint = prof && Number(prof.openingBalance || 0) !== 0
            ? `<span style="font-size:10px;color:var(--teal);margin-left:6px;font-family:var(--font-m);">Open: ₹${Number(prof.openingBalance).toLocaleString('en-IN')}</span>`
            : '';
          return `
            <div class="dd-row" data-key="${arrKey}" data-idx="${idx}">
              <div class="dd-row-left">
                <span class="dd-row-text">${_escDd(item)}</span>
                ${isDefault ? `<span class="dd-default-badge">DEFAULT</span>` : ''}
                ${balHint}
              </div>
              <div class="dd-row-actions">
                ${arrKey === 'accounts' ? `<button class="dd-btn dd-acc-bal" data-account="${_escDd(item)}" title="Set Opening Balance & Account Type" style="font-size:11px;padding:2px 6px;">💰</button>` : ''}
                <button class="dd-btn dd-star ${isDefault ? 'active' : ''}"
                        data-key="${arrKey}" data-idx="${idx}"
                        title="${isDefault ? 'Remove default' : 'Set as default'}">
                  ${isDefault ? '⭐' : '☆'}
                </button>
                <button class="dd-btn dd-edit" data-key="${arrKey}" data-idx="${idx}" title="Rename">${window.LM_Icons?.svg ? window.LM_Icons.svg('pencil', { size: 13 }) : '✏️'}</button>
                <button class="dd-btn dd-del dd-del-btn" data-key="${arrKey}" data-idx="${idx}" title="Delete">${window.LM_Icons?.svg ? window.LM_Icons.svg('trash', { size: 13 }) : '🗑️'}</button>
              </div>
            </div>`;
        }).join('')
      : `<div class="dd-empty">No items yet — add your first below</div>`;

    return `
      <div class="dd-section">
        <div class="dd-section-header">
          <span class="dd-section-icon" style="background:${meta.color}20;color:${meta.color};">${window.LM_Icons?.svg ? window.LM_Icons.svg(meta.ico, { size: 15 }) : meta.icon}</span>
          <span class="dd-section-label">${meta.label}</span>
          <span class="dd-section-count">${items.length}</span>
        </div>
        ${def ? `<div class="dd-current-default">Default: <b>${_escDd(def)}</b> — auto-selected in new forms</div>` : ''}
        <div class="dd-rows">${rows}</div>
        <div class="dd-add-row">
          <input class="form-input dd-input" data-key="${arrKey}"
                 placeholder="Add new ${meta.label.toLowerCase()}…" autocomplete="off" />
          <button class="dd-btn-add addDd" data-key="${arrKey}">+ Add</button>
        </div>
      </div>`;
  };

  const html = `
    <div class="lm-tool-page-wrap">
      <div class="lm-tool-top-head">
        <div>
          <h2 class="lm-tool-title">🔽 Accounts, Categories &amp; People</h2>
          <p class="lm-tool-sub">Manage your bank accounts, spend categories, loan contacts &amp; defaults</p>
        </div>
      </div>
      <div class="lm-tool-card">
        <div class="dd-manager">
          <div class="dd-info-banner">
            <span style="color:var(--teal);">⭐</span>
            Mark an item as <b>Default</b> — it will be pre-selected when you add new transactions, loans, or reminders.
          </div>
          ${Object.keys(DD_META).map(k => makeSection(k)).join('')}
        </div>
      </div>
    </div>`;

  const host = document.getElementById('accountsPageContent');
  if (host && typeof window.LM_mountToolPage === 'function') {
    window.LM_mountToolPage('accounts', host, html, {
      title: 'Accounts & Categories',
      sub: 'Dropdowns & defaults',
      subpage: true
    });
  } else {
    showSimpleModal('🔽 Manage Dropdowns', html);
  }

  setTimeout(() => {
    /* ── Opening Balance button for accounts ── */
    document.querySelectorAll('.dd-acc-bal').forEach(btn => {
      btn.onclick = () => {
        if (typeof window.openAccountOpeningBalanceModal === 'function') {
          window.openAccountOpeningBalanceModal(btn.dataset.account);
        }
      };
    });

    /* ── Add ── */
    document.querySelectorAll('.addDd').forEach(btn => {
      btn.onclick = async () => {
        const key = btn.dataset.key;
        const ip  = btn.previousElementSibling;
        const v   = ip.value.trim();
        if (!v) return showToast('Enter a value first', 'error');
        state.dropdowns[key] = state.dropdowns[key] || [];
        if (state.dropdowns[key].includes(v)) return showToast('Already exists!', 'warning');
        state.dropdowns[key].push(v);
        await put('dropdowns', state.dropdowns);
        autoBackup();
        showToast(`"${v}" added`, 'success');
        renderDropdownManager();
      };
    });

    /* ── Add on Enter ── */
    document.querySelectorAll('.dd-input').forEach(ip => {
      ip.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') ip.nextElementSibling?.click();
      });
    });

    /* ── Set Default (star) ── */
    document.querySelectorAll('.dd-star').forEach(btn => {
      btn.onclick = async () => {
        const key  = btn.dataset.key;
        const idx  = Number(btn.dataset.idx);
        const item = state.dropdowns[key][idx];
        if (!state.dropdowns.defaults) state.dropdowns.defaults = {};
        // Toggle: if already default, clear it
        state.dropdowns.defaults[key] = (state.dropdowns.defaults[key] === item) ? '' : item;
        await put('dropdowns', state.dropdowns);
        autoBackup();
        const action = state.dropdowns.defaults[key] ? `"${item}" is now the default` : 'Default cleared';
        showToast(action, 'success');
        renderDropdownManager();
      };
    });

    /* ── Inline Edit (no prompt!) ── */
    document.querySelectorAll('.dd-edit').forEach(btn => {
      btn.onclick = () => {
        const key  = btn.dataset.key;
        const idx  = Number(btn.dataset.idx);
        const row  = btn.closest('.dd-row');
        const text = row.querySelector('.dd-row-text');
        const cur  = state.dropdowns[key][idx];

        // Replace text span with inline input
        const inp = document.createElement('input');
        inp.className = 'form-input dd-inline-input';
        inp.value = cur;
        inp.style.cssText = 'flex:1;padding:4px 8px;font-size:13px;height:30px;border-radius:6px;min-width:0;';
        text.replaceWith(inp);
        inp.focus();
        inp.select();

        // Replace edit btn with save btn
        btn.textContent = '💾';
        btn.title = 'Save';

        let _savingEdit = false;
        const saveEdit = async () => {
          if (_savingEdit) return;
          _savingEdit = true;
          const nv = inp.value.trim();
          if (!nv || nv === cur) { renderDropdownManager(); return; }
          if (state.dropdowns[key].includes(nv)) { showToast('Already exists!', 'warning'); renderDropdownManager(); return; }
          // Update default if it pointed to old value
          if (state.dropdowns.defaults?.[key] === cur) state.dropdowns.defaults[key] = nv;
          state.dropdowns[key][idx] = nv;
          await put('dropdowns', state.dropdowns);
          autoBackup();
          showToast(`Renamed to "${nv}"`, 'success');
          renderDropdownManager();
        };

        btn.onmousedown = (e) => { e.preventDefault(); };
        btn.onclick = saveEdit;
        inp.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') { e.preventDefault(); saveEdit(); }
          if (e.key === 'Escape') { _savingEdit = true; renderDropdownManager(); }
        });
        inp.addEventListener('blur', () => setTimeout(saveEdit, 150));
      };
    });

    /* ── Delete ── */
    document.querySelectorAll('.dd-del-btn').forEach(btn => {
      btn.onclick = async () => {
        const key  = btn.dataset.key;
        const idx  = Number(btn.dataset.idx);
        const item = state.dropdowns[key][idx];
        const ok = window.LM_Dialog?.confirm
          ? await window.LM_Dialog.confirm(`Delete "${item}"? This won't affect existing transactions.`, { title: 'Delete Option', confirmText: 'Delete', danger: true })
          : confirm(`Delete "${item}"? This won't affect existing transactions.`);
        if (!ok) return;
        // Clear default if it was this item
        if (state.dropdowns.defaults?.[key] === item) state.dropdowns.defaults[key] = '';
        state.dropdowns[key].splice(idx, 1);
        await put('dropdowns', state.dropdowns);
        autoBackup();
        showToast(`"${item}" deleted`, 'success');
        renderDropdownManager();
      };
    });
  }, 80);
}

document.addEventListener('DOMContentLoaded', () => {
  const btn = document.getElementById('openDropdownManagerBtn');
  if (btn) btn.onclick = () => renderDropdownManager();
});
window.renderDropdownManagerPage = renderDropdownManager;

/* ── Expose helper: get default value for a key ── */
function getDropdownDefault(key) {
  return state.dropdowns?.defaults?.[key] || state.dropdowns?.[key]?.[0] || '';
}
window.getDropdownDefault = getDropdownDefault;
