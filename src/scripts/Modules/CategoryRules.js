/**
 * LedgerMate – CategoryRules.js
 * ─────────────────────────────────────────────────────────────
 * Auto-Categorization & Smart Rule Engine with Keyword/Regex
 * pattern matching and auto-learning from manual transaction edits.
 * Exposes: window.LM_CategoryRules
 * ─────────────────────────────────────────────────────────────
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'category_rules_v1';

  var DEFAULT_RULES = [
    { pattern: 'swiggy|zomato|mcdonalds|kfc|starbucks|dominos|burger|pizza|diner|restaurant|cafe', category: 'Food & Dining', type: 'out' },
    { pattern: 'blinkit|zepto|instamart|dmart|bigbasket|supermarket|grocery|nature basket', category: 'Groceries', type: 'out' },
    { pattern: 'uber|ola|rapido|petrol|diesel|fuel|shell|bpcl|hpcl|metro|irctc|flight|indigo', category: 'Transport & Fuel', type: 'out' },
    { pattern: 'amazon|flipkart|myntra|ajio|zara|h&m|nykaa|croma|reliance digital', category: 'Shopping', type: 'out' },
    { pattern: 'netflix|spotify|youtube|hotstar|prime video|apple|icloud|playstation|steam', category: 'Subscriptions', type: 'out' },
    { pattern: 'electricity|bescom|tneb|airtel|jio|vodafone|wifi|broadband|gas|water bill', category: 'Bills & Utilities', type: 'out' },
    { pattern: 'pharmacy|apollo|medplus|hospital|clinic|doctor|dentist|practo|1mg', category: 'Healthcare', type: 'out' },
    { pattern: 'zerodha|groww|kuvera|coin|sip|mutual fund|nse|bse|upstox|indmoney', category: 'Investments', type: 'out' },
    { pattern: 'salary|payroll|stipend|bonus|employer|credited by', category: 'Salary', type: 'in' },
    { pattern: 'dividend|interest|cashback|reward|refund', category: 'Interest & Rewards', type: 'in' }
  ];

  var _cachedRules = null;

  function getRules() {
    if (_cachedRules && Array.isArray(_cachedRules) && _cachedRules.length) {
      return _cachedRules;
    }
    if (typeof window.LM_lsGet === 'function') {
      var saved = window.LM_lsGet(STORAGE_KEY, null);
      if (saved && Array.isArray(saved) && saved.length) {
        _cachedRules = saved;
        return saved;
      }
    }
    _cachedRules = DEFAULT_RULES.slice();
    return _cachedRules;
  }

  function saveRules(rules) {
    _cachedRules = Array.isArray(rules) ? rules.slice() : [];
    if (typeof window.LM_lsSet === 'function') {
      window.LM_lsSet(STORAGE_KEY, rules);
    } else {
      try { localStorage.setItem('lm_' + STORAGE_KEY, JSON.stringify(rules)); } catch (e) {}
    }
    // Also mirror to IndexedDB store
    var uid = window.LM_Auth?.getCurrentUserId?.() || 'default';
    if (typeof window.put === 'function' && window.db && window.db.objectStoreNames.contains('category_rules_store')) {
      window.put('category_rules_store', {
        id: 'rules_' + uid,
        profile: uid,
        rules: rules,
        updatedAt: new Date().toISOString()
      }).catch(function (e) {});
    }
  }

  function _isSafeRegex(pat) {
    if (!pat || typeof pat !== 'string' || pat.length > 400) return false;
    // Block nested quantifiers like (a+)+, (.*)*, ([a-z]+){2,} that cause ReDoS
    if (/\([^)]*[+*][^)]*\)[+*{]/.test(pat)) return false;
    return true;
  }

  // Suggest category for a given payee description and type
  function suggestCategory(desc, txType) {
    if (!desc) return txType === 'in' ? 'Salary' : 'Other';
    var text = String(desc).trim().slice(0, 500).toLowerCase();
    var rules = getRules();

    for (var i = 0; i < rules.length; i++) {
      var r = rules[i];
      if (!r || !r.pattern) continue;
      if (r.type && txType && r.type !== txType) continue;
      if (_isSafeRegex(r.pattern)) {
        try {
          var re = new RegExp(r.pattern, 'i');
          if (re.test(text)) {
            return r.category;
          }
          continue;
        } catch (e) {}
      }
      var tokens = String(r.pattern).split('|');
      for (var j = 0; j < tokens.length; j++) {
        var tok = tokens[j].trim().toLowerCase();
        if (tok && text.includes(tok)) return r.category;
      }
    }

    return txType === 'in' ? 'Salary' : 'Other';
  }

  // Learn from a manual transaction entry: auto-register rule if repeated
  function learnFromTransaction(name, category, txType) {
    if (!name || !category || category === 'Other') return;
    var cleanName = name.trim().toLowerCase().replace(/[^a-z0-9 ]/g, '').trim();
    if (cleanName.length < 3) return;

    var rules = getRules();
    var existing = rules.find(r => r.category.toLowerCase() === category.toLowerCase() && (r.type === txType || !r.type));

    if (existing) {
      var patterns = existing.pattern.split('|').map(p => p.trim().toLowerCase());
      if (!patterns.includes(cleanName)) {
        existing.pattern += '|' + cleanName;
        saveRules(rules);
        console.log(`[CategoryRules] Learned new pattern "${cleanName}" -> ${category}`);
      }
    } else {
      rules.push({ pattern: cleanName, category: category, type: txType || 'out' });
      saveRules(rules);
      console.log(`[CategoryRules] Created new rule "${cleanName}" -> ${category}`);
    }
  }

  // Add rule manually
  function addRule(pattern, category, type) {
    if (!pattern || !category) return;
    var rules = getRules();
    rules.unshift({ pattern: pattern.trim(), category: category.trim(), type: type || 'out' });
    saveRules(rules);
  }

  // Delete rule
  function deleteRule(idx) {
    var rules = getRules();
    if (idx >= 0 && idx < rules.length) {
      rules.splice(idx, 1);
      saveRules(rules);
    }
  }

  // Show UI Manager Modal
  function showRulesModal() {
    var existing = document.getElementById('lm-cat-rules-modal');
    if (existing) existing.remove();

    var rules = getRules();
    var pageHost = document.getElementById('categoryRulesPageContent');
    var isPageMode = !!(pageHost && typeof window.LM_mountToolPage === 'function');
    var modal = isPageMode ? pageHost : document.createElement('div');
    if (!isPageMode) {
      modal.id = 'lm-cat-rules-modal';
      modal.className = 'modal-overlay show';
      modal.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,.75);z-index:9999;display:flex;align-items:center;justify-content:center;padding:12px;backdrop-filter:blur(4px);';
    }

    function renderContent() {
      var markup = `
        <div class="${isPageMode ? 'lm-tool-page-wrap' : ''}" style="${isPageMode ? '' : 'background:var(--lm-m3-surface);border:1px solid var(--lm-m3-divider);border-radius:16px;max-width:680px;width:100%;max-height:85vh;display:flex;flex-direction:column;color:var(--text);'}">
          <div class="${isPageMode ? 'lm-tool-top-head' : ''}" style="${isPageMode ? '' : 'padding:14px 18px;border-bottom:1px solid var(--lm-m3-divider);display:flex;justify-content:space-between;align-items:center;'}">
            <div>
              <h3 class="lm-tool-title">🏷️ Auto-Categorization Rules</h3>
              <p class="lm-tool-sub">Transactions matching these keywords or regex patterns will be auto-categorized.</p>
            </div>
            ${isPageMode ? '<button id="lm-rule-reset" class="lm-tool-btn-ghost">Reset Defaults</button>' : '<button id="lm-cat-close" style="background:none;border:none;color:var(--text-3);font-size:22px;cursor:pointer;">&times;</button>'}
          </div>

          <div class="${isPageMode ? 'lm-tool-card' : ''}" style="${isPageMode ? 'display:flex;flex-wrap:wrap;gap:8px;align-items:center;' : 'padding:12px 18px;border-bottom:1px solid var(--lm-m3-divider);display:flex;flex-wrap:wrap;gap:8px;align-items:center;'}">
            <input type="text" id="lm-rule-pattern" placeholder="Pattern (e.g. uber|ola|fuel)" class="form-input" style="flex:2;min-width:140px;padding:8px 10px;font-size:12.5px;"/>
            <input type="text" id="lm-rule-category" placeholder="Category" class="form-input" style="flex:1.5;min-width:120px;padding:8px 10px;font-size:12.5px;"/>
            <select id="lm-rule-type" class="form-input" style="flex:1;min-width:95px;padding:8px;font-size:12.5px;">
              <option value="out">Expense</option>
              <option value="in">Income</option>
            </select>
            <button id="lm-rule-add" class="lm-tool-btn-primary">+ Add</button>
          </div>

          <div class="${isPageMode ? 'lm-tool-card' : ''}" style="${isPageMode ? '' : 'flex:1;overflow-y:auto;padding:12px 18px;'}">
            <div style="display:flex;flex-direction:column;gap:8px;">
              ${rules.map((r, i) => `
                <div class="lm-tool-card-muted" style="display:flex;align-items:center;justify-content:space-between;font-size:12px;flex-wrap:wrap;gap:6px;">
                  <div style="flex:1;min-width:180px;overflow:hidden;">
                    <div style="font-family:monospace;color:var(--lm-cobalt,#0f5ce8);font-size:12px;font-weight:700;word-break:break-all;">${r.pattern}</div>
                    <div style="color:var(--text-3);font-size:11px;margin-top:2px;">Assigns to: <strong style="color:var(--text);">${r.category}</strong> (${r.type === 'in' ? 'Income' : 'Expense'})</div>
                  </div>
                  <button class="lm-rule-del" data-idx="${i}" style="background:none;border:none;color:#e11d48;font-size:15px;cursor:pointer;padding:4px;" title="Delete Rule">🗑️</button>
                </div>
              `).join('')}
            </div>
          </div>

          ${isPageMode ? '' : '<div style="padding:14px 24px;border-top:1px solid var(--lm-m3-divider);display:flex;justify-content:space-between;align-items:center;"><button id="lm-rule-reset" class="lm-tool-btn-ghost">Reset Defaults</button><button id="lm-rule-done" class="lm-tool-btn-primary">Done</button></div>'}
        </div>
      `;

      if (isPageMode) {
        window.LM_mountToolPage('category-rules', modal, markup, {
          title: 'Category Rules',
          sub: rules.length + ' auto-tagging rules',
          subpage: true
        });
      } else {
        modal.innerHTML = markup;
        if (!modal.parentElement) document.body.appendChild(modal);
      }

      var closeBtn = document.getElementById('lm-cat-close');
      var doneBtn = document.getElementById('lm-rule-done');
      if (closeBtn) closeBtn.onclick = () => modal.remove();
      if (doneBtn) doneBtn.onclick = () => modal.remove();

      document.getElementById('lm-rule-add').onclick = function () {
        var pat = document.getElementById('lm-rule-pattern').value.trim();
        var cat = document.getElementById('lm-rule-category').value.trim();
        var typ = document.getElementById('lm-rule-type').value;
        if (!pat || !cat) {
          if (typeof showToast === 'function') showToast('Please enter both pattern and category.', 'warning');
          return;
        }
        addRule(pat, cat, typ);
        rules = getRules();
        renderContent();
      };

      document.getElementById('lm-rule-reset').onclick = function () {
        saveRules(DEFAULT_RULES.slice());
        rules = getRules();
        renderContent();
        if (typeof showToast === 'function') showToast('Reset rules to default presets.', 'info');
      };

      modal.querySelectorAll('.lm-rule-del').forEach(btn => {
        btn.onclick = function () {
          var idx = parseInt(this.dataset.idx, 10);
          deleteRule(idx);
          rules = getRules();
          renderContent();
        };
      });
    }

    renderContent();
  }

  window.LM_CategoryRules = {
    getRules: getRules,
    saveRules: saveRules,
    suggestCategory: suggestCategory,
    categorize: suggestCategory,
    learnFromTransaction: learnFromTransaction,
    addRule: addRule,
    deleteRule: deleteRule,
    showRulesModal: showRulesModal
  };

  console.log('[LM] CategoryRules module initialized.');
})();
