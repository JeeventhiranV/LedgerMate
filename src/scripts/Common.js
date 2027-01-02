let transactions = []; // All transactions will be stored here
const fmtINR = (v) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Math.round(v) || 0);
if (typeof window !== 'undefined') window.fmtINR = fmtINR;

/* Micro-haptics helper – delegates to resilient LM_Haptic engine */
const LM_Haptic = (typeof window !== 'undefined' && window.LM_Haptic) ? window.LM_Haptic : {
  light: function () { return false; },
  medium: function () { return false; },
  heavy: function () { return false; },
  selection: function () { return false; },
  success: function () { return false; },
  warning: function () { return false; },
  error: function () { return false; },
  vibrate: function () { return false; },
  impact: function () { return false; },
  notification: function () { return false; },
  click: function () { return false; }
};
if (typeof window !== 'undefined') window.LM_Haptic = LM_Haptic;

const nowISO = () => new Date().toISOString().slice(0,10);
const uid = (prefix='id') => prefix + '_' + Math.random().toString(36).slice(2,9);

/* CSV Processing – delegates to LM_CsvHelper */
const parseCSV = function(text) {
  if (typeof window !== 'undefined' && window.LM_CsvHelper && typeof window.LM_CsvHelper.parseCSV === 'function') {
    return window.LM_CsvHelper.parseCSV(text);
  }
  return [];
};
const arrayToCSV = function(rows) {
  if (typeof window !== 'undefined' && window.LM_CsvHelper && typeof window.LM_CsvHelper.arrayToCSV === 'function') {
    return window.LM_CsvHelper.arrayToCSV(rows);
  }
  return '';
};
if (typeof window !== 'undefined') {
  window.parseCSV = parseCSV;
  window.arrayToCSV = arrayToCSV;
}

/* Core IndexedDB Storage Engine – delegates to LM_LedgerDB */
let db = (typeof window !== 'undefined' && window.db) ? window.db : null;

const openDB = async function() {
  if (typeof window !== 'undefined' && window.LM_LedgerDB && typeof window.LM_LedgerDB.openDB === 'function') {
    db = await window.LM_LedgerDB.openDB();
    window.db = db;
    return db;
  }
  return null;
};

const tx = function(store, mode) {
  if (typeof window !== 'undefined' && window.LM_LedgerDB && typeof window.LM_LedgerDB.tx === 'function') {
    return window.LM_LedgerDB.tx(store, mode);
  }
  var targetDb = db || (typeof window !== 'undefined' ? window.db : null);
  if (!targetDb) throw new Error('[LM] IndexedDB not ready – openDB() not yet called');
  return targetDb.transaction(store, mode || 'readonly').objectStore(store);
};

const rawGet = async function(storeName, key) {
  if (typeof window !== 'undefined' && window.LM_LedgerDB && typeof window.LM_LedgerDB.get === 'function') {
    return window.LM_LedgerDB.get(storeName, key);
  }
  var targetDb = db || (typeof window !== 'undefined' ? window.db : null);
  if (!targetDb || key === undefined || key === null) return null;
  return new Promise((res, rej) => {
    try {
      const store = tx(storeName);
      const req = store.get(key);
      req.onsuccess = () => res(req.result || null);
      req.onerror = () => rej(req.error);
    } catch(e) { rej(e); }
  });
};

const rawGetAll = async function(storeName) {
  if (typeof window !== 'undefined' && window.LM_LedgerDB && typeof window.LM_LedgerDB.getAll === 'function') {
    return window.LM_LedgerDB.getAll(storeName);
  }
  var targetDb = db || (typeof window !== 'undefined' ? window.db : null);
  if (!targetDb) return [];
  return new Promise((res, rej) => {
    try {
      const store = tx(storeName);
      const req = store.getAll();
      req.onsuccess = () => res(req.result || []);
      req.onerror = () => rej(req.error);
    } catch(e) { rej(e); }
  });
};

const rawPut = async function(storeName, obj) {
  if (typeof window !== 'undefined' && window.LM_LedgerDB && typeof window.LM_LedgerDB.put === 'function') {
    return window.LM_LedgerDB.put(storeName, obj);
  }
  var targetDb = db || (typeof window !== 'undefined' ? window.db : null);
  if (!targetDb) throw new Error('[LM] IndexedDB not ready');
  return new Promise((res, rej) => {
    try {
      const t = targetDb.transaction(storeName, 'readwrite');
      const s = t.objectStore(storeName);
      const req = s.put(obj);
      req.onsuccess = () => res(req.result);
      req.onerror = () => rej(req.error);
    } catch(e) { rej(e); }
  });
};

const rawDel = async function(storeName, key) {
  if (typeof window !== 'undefined' && window.LM_LedgerDB && typeof window.LM_LedgerDB.del === 'function') {
    return window.LM_LedgerDB.del(storeName, key);
  }
  var targetDb = db || (typeof window !== 'undefined' ? window.db : null);
  if (!targetDb) throw new Error('[LM] IndexedDB not ready');
  return new Promise((res, rej) => {
    try {
      const t = targetDb.transaction(storeName, 'readwrite');
      const s = t.objectStore(storeName);
      const req = s.delete(key);
      req.onsuccess = () => res();
      req.onerror = () => rej(req.error);
    } catch(e) { rej(e); }
  });
};

const get = async function(storeName, key) {
  if (typeof window !== 'undefined' && window.get && window.get !== get && window.get !== rawGet) {
    return window.get(storeName, key);
  }
  return rawGet(storeName, key);
};

const getAll = async function(storeName) {
  if (typeof window !== 'undefined' && window.getAll && window.getAll !== getAll && window.getAll !== rawGetAll) {
    return window.getAll(storeName);
  }
  return rawGetAll(storeName);
};

const put = async function(storeName, obj) {
  if (typeof window !== 'undefined' && window.put && window.put !== put && window.put !== rawPut) {
    return window.put(storeName, obj);
  }
  return rawPut(storeName, obj);
};

const del = async function(storeName, key) {
  if (typeof window !== 'undefined' && window.del && window.del !== del && window.del !== rawDel) {
    return window.del(storeName, key);
  }
  return rawDel(storeName, key);
};

if (typeof window !== 'undefined') {
  window.openDB = openDB;
  window.tx = tx;
  if (!window._LM_StorePatchActive) {
    window.get = rawGet;
    window.getAll = rawGetAll;
    window.put = rawPut;
    window.del = rawDel;
  }
  window.LM_resetDB = function() {
    if (window.LM_LedgerDB && typeof window.LM_LedgerDB.resetDB === 'function') {
      window.LM_LedgerDB.resetDB();
    }
    db = null;
    window.db = null;
    window.LM_DB_READY = false;
  };
}

// ----------------------------
// App State
// ----------------------------
let state = {
  transactions: [],
  budgets: [],
  loans: [],
  reminders: [],
  dropdowns: [],
  settings: {},
  users: [],
  savings: [],
  investments: [],
  dataFolderHandle: null,
  trips: [],
  routes: [],
  credentials: [],
  trip_routes: [],
  audit_logs: [],
  note_folders: [],
  note_attachments: [],
  note_versions: [],
  notes: [],
  emi_loans: [],
  net_worth_snapshots: [],
  allocation_targets: [],
  sip_plan: [],
  essentials_settings: {},
  savings_goals: [],
  subscriptions: [],
  fd_rd: [],
  tx_templates: [],
  dashboard_config: {},
  credit_cards: [],
  vehicles: [],
  receipt_attachments: [],
  businesses: [],
  business_transactions: [],
  timeRange: 30,
  customRange: { start: '', end: '' }
};
window.state = state;

// Charts
let cashflowChart=null, doughnutChart=null, budgetChart=null;
async function seedDefaults(){
  // ensure dropdowns exist
  const ds = await getAll('dropdowns');
  if (ds.length===0){
    const defaultDropdowns = {
      id:'main',
      accounts:['Cash','Bank'],
      categories:['Food','Transport','Bills','Shopping','Salary','Other'],
      persons:[],
      reminderTypes:['Bill','Loan','Other'],
      recurrences:['None','Daily','Weekly','Monthly','Yearly'] 
    };
    await put('dropdowns', defaultDropdowns);
  }
  // settings defaults — seeded per user so each user gets independent defaults
  const seedUserId = window.LM_Auth?.getCurrentUserId?.() || 'default';
  const seedKey    = `${seedUserId}_appSettings`;
  const settingsAll = await getAll('settings');
  const hasUserSettings = settingsAll.find(x => x.key === seedKey);
  if (!hasUserSettings) {
    /* Inherit from legacy shared key if present, else start fresh */
    const legacyRec = settingsAll.find(x => x.key === 'appSettings') ||
                      settingsAll.find(x => x.key === 'meta');
    const defaultSettings = legacyRec?.value || { theme: 'light', kpiRange: 30, currency: 'INR' };
    await put('settings', { key: seedKey, value: defaultSettings });
  }
}

async function loadAllFromDB(){
  const hasStore = (name) => !db || !db.objectStoreNames || db.objectStoreNames.contains(name);
  const safeGetAll = async (name) => {
    if (!hasStore(name)) return [];
    try {
      const rows = await getAll(name);
      return Array.isArray(rows) ? rows : [];
    } catch (e) {
      return [];
    }
  };

  // Enterprise Parallel IndexedDB Hydration (single concurrent Promise.all wave vs 28+ serial waits)
  const [
    transactions, budgets, loans, reminders, dd, settingsAll,
    users, savings, investments, trips, routes, credentials,
    noteFolders, noteAttachments, noteVersions, notes, auditLogs,
    emiLoans, netWorthSnapshots, allocationTargets, sipPlan, esAll,
    savingsGoals, subscriptions, fdRd, txTemplates, dc,
    creditCards, vehicles, receiptAttachments, businesses, businessTxs
  ] = await Promise.all([
    safeGetAll('transactions'),
    safeGetAll('budgets'),
    safeGetAll('loans'),
    safeGetAll('reminders'),
    safeGetAll('dropdowns'),
    safeGetAll('settings'),
    safeGetAll('users'),
    safeGetAll('savings'),
    safeGetAll('investments'),
    safeGetAll('trips'),
    safeGetAll('trip_routes'),
    safeGetAll('credentials'),
    safeGetAll('note_folders'),
    safeGetAll('note_attachments'),
    safeGetAll('note_versions'),
    safeGetAll('notes'),
    safeGetAll('audit_logs'),
    safeGetAll('emi_loans'),
    safeGetAll('net_worth_snapshots'),
    safeGetAll('allocation_targets'),
    safeGetAll('sip_plan'),
    safeGetAll('essentials_settings'),
    safeGetAll('savings_goals'),
    safeGetAll('subscriptions'),
    safeGetAll('fd_rd'),
    safeGetAll('tx_templates'),
    safeGetAll('dashboard_config'),
    safeGetAll('credit_cards'),
    safeGetAll('vehicles'),
    safeGetAll('receipt_attachments'),
    safeGetAll('businesses'),
    safeGetAll('business_transactions')
  ]);

  state.transactions = transactions;
  state.budgets = budgets;
  state.loans = loans;
  state.reminders = reminders;

  // One-time safe heal: older handleLoanTransaction wrote inverted type:'in' + "Loan from ..." when a 'given' loan was disbursed.
  // Legitimate repayments have "Loan repayment from ..." or a matching loan.repayments[i].linkedTxId; never touch those.
  if (Array.isArray(transactions) && Array.isArray(loans) && loans.length > 0) {
    const loanById = new Map(loans.map(l => [String(l.id), l]));
    for (const tx of transactions) {
      if (!tx || tx.deleted || !tx.interlink) continue;
      if (tx.interlink.sourceModule !== 'loans' || !tx.interlink.sourceId) continue;
      const matchedLoan = loanById.get(String(tx.interlink.sourceId));
      if (!matchedLoan) continue;
      const isLinkedRepayment = Array.isArray(matchedLoan.repayments) &&
        matchedLoan.repayments.some(r => String(r.linkedTxId) === String(tx.id));
      if (isLinkedRepayment) continue;

      const noteStr = String(tx.note || '');
      const isInvertedGivenDisbursement =
        matchedLoan.type === 'given' &&
        tx.type === 'in' &&
        noteStr.startsWith('Loan from ') &&
        !noteStr.startsWith('Loan repayment');

      const isInvertedTakenDisbursement =
        matchedLoan.type === 'taken' &&
        tx.type === 'out' &&
        noteStr.startsWith('Loan to ') &&
        !noteStr.startsWith('Loan repayment');

      if (isInvertedGivenDisbursement || isInvertedTakenDisbursement) {
        tx.type = matchedLoan.type === 'given' ? 'out' : 'in';
        tx.interlink.refType = 'loan_disbursement';
        tx.note = matchedLoan.type === 'given'
          ? `Loan given to ${matchedLoan.person}${matchedLoan.note ? `: ${matchedLoan.note}` : ''}`
          : `Loan taken from ${matchedLoan.person}${matchedLoan.note ? `: ${matchedLoan.note}` : ''}`;
        tx.updatedAt = new Date().toISOString();
        try { await put('transactions', tx); } catch (e) {}
      }
    }
  }
  state.dropdowns = dd.length
    ? autoSortDropdowns(dd[0])
    : { id: 'main', accounts: [], categories: [], persons: [], reminderTypes: [], recurrences: [] };

  const userId = window.LM_Auth?.getCurrentUserId?.() || 'default';
  const userSettingsKey = `${userId}_appSettings`;

  const userRec = settingsAll.find(x => x.key === userSettingsKey);
  const legacyAppRec = settingsAll.find(x => x.key === 'appSettings');
  const legacyMetaRec = settingsAll.find(x => x.key === 'meta');

  let lsSettings = null;
  try {
    const raw = localStorage.getItem(`lm_u_${userId}_appSettings`);
    if (raw) lsSettings = JSON.parse(raw);
  } catch {}

  const loadedSettings = userRec?.value || lsSettings || legacyAppRec?.value || legacyMetaRec?.value || {};

  if (!userRec && (legacyAppRec || legacyMetaRec)) {
    try {
      const t = db.transaction(['settings'], 'readwrite').objectStore('settings');
      t.put({ key: userSettingsKey, value: loadedSettings });
    } catch {}
  }

  state.settings = loadedSettings;
  settings = { ...loadedSettings };

  const theme = settings.theme || 'light';
  document.documentElement.setAttribute('data-theme', theme);
  document.body.setAttribute('data-theme', theme);
  function updateThemeIconElements(themeVal) {
    const iconValue = themeVal === 'dark' ? '🌙' : '☀️';
    ['themeIcon', 'themeBtn'].forEach(id => {
      const el = document.getElementById(id);
      if (!el) return;
      const emojiSpan = el.querySelector('.theme-emoji');
      const label = el.querySelector('.overview-tool-label');
      if (emojiSpan) {
        emojiSpan.textContent = iconValue;
      } else if (label) {
        el.innerHTML = `<span class="theme-emoji">${iconValue}</span> <span class="overview-tool-label">Theme</span>`;
      } else {
        el.textContent = iconValue;
      }
    });
    const drawerSwitch = document.getElementById('drawerDarkModeSwitch');
    if (drawerSwitch) drawerSwitch.classList.toggle('active', themeVal === 'dark');
    const appVal = document.getElementById('lmSettingsAppearanceVal');
    if (appVal) appVal.textContent = themeVal === 'dark' ? 'Dark' : 'Light';
    const metaTc = document.querySelector('meta[name="theme-color"]');
    if (metaTc) metaTc.setAttribute('content', themeVal === 'dark' ? '#091e4a' : '#0b3b8c');
  }
  window.updateThemeIconElements = updateThemeIconElements;
  updateThemeIconElements(theme);

  state.users = users;
  state.savings = savings;
  state.investments = investments;
  state.trips = trips;
  state.routes = routes;
  state.credentials = credentials;
  state.note_folders = noteFolders;
  state.note_attachments = noteAttachments;
  state.note_versions = noteVersions;
  state.notes = notes;
  state.audit_logs = auditLogs;
  state.emi_loans = emiLoans;
  state.net_worth_snapshots = netWorthSnapshots;
  state.allocation_targets = allocationTargets;
  state.sip_plan = sipPlan;
  state.essentials_settings = esAll.reduce((acc, x) => ({ ...acc, [x.key]: x.value }), {});
  state.savings_goals = savingsGoals;
  state.subscriptions = subscriptions;
  state.fd_rd = fdRd;
  state.tx_templates = txTemplates;
  state.dashboard_config = dc[0] || { id: 'main', widgets: null };
  state.credit_cards = creditCards;
  state.vehicles = vehicles;
  state.receipt_attachments = receiptAttachments;
  state.businesses = businesses;
  state.business_transactions = businessTxs;

  const fh = settingsAll.find(x => x.key === `${userId}_dataFolderHandle` || x.key === 'dataFolderHandle');
  if (fh) state.dataFolderHandle = fh.value;
}
if (typeof window !== 'undefined') {
  window.loadAllFromDB = loadAllFromDB;
  window.LM_refreshAllUIAfterSync = async function (opts) {
    if (!(opts && opts.skipDbReload)) {
      try { await loadAllFromDB(); } catch (e) {}
    }
    const uid = window.LM_Auth?.getCurrentUserId?.() || 'guest';
    try { if (window.LM_StockPortfolioService?.init) await window.LM_StockPortfolioService.init(uid); } catch (e) {}
    try { if (window.LM_CreditCardsService?.init) await window.LM_CreditCardsService.init(); } catch (e) {}
    try { if (window.LM_VehicleService?.init) await window.LM_VehicleService.init(); } catch (e) {}
    try { if (window.LM_BusinessService?.init) await window.LM_BusinessService.init(); } catch (e) {}
    try { renderAll(); } catch (e) {}

    const curPage = window.LM_getActivePage ? window.LM_getActivePage() : 'dashboard';
    try {
      if (curPage === 'trips' && window.LM_TripUI?.init) window.LM_TripUI.init();
      else if (curPage === 'credit-cards' && window.LM_CreditCardsUI?.init) window.LM_CreditCardsUI.init();
      else if (curPage === 'vehicles' && (window.LM_VehicleUI?.init || window.LM_VehicleUI?.render)) {
        if (window.LM_VehicleUI.init) window.LM_VehicleUI.init();
        else window.LM_VehicleUI.render();
      }
      else if (curPage === 'stocks' && window.LM_StockPortfolioUI?.init) window.LM_StockPortfolioUI.init();
      else if (curPage === 'business' && window.LM_BusinessUI?.init) window.LM_BusinessUI.init();
      else if (curPage === 'investments' && window.LM_InvestmentsUI?.render) window.LM_InvestmentsUI.render();
      else if (curPage === 'wealth' && typeof showWealthPage === 'function') showWealthPage();
      else if (curPage === 'essentials' && typeof showEssentialsPage === 'function') showEssentialsPage();
      else if (curPage === 'savings-goals' && typeof renderSavingsGoals === 'function') renderSavingsGoals();
      else if (curPage === 'subscriptions' && typeof renderSubscriptionPage === 'function') renderSubscriptionPage();
      else if (curPage === 'tax-planner' && typeof showTaxPage === 'function') showTaxPage();
      else if (window.LM_BusinessUI?.render) window.LM_BusinessUI.render();
    } catch (e) {
      console.warn('[LM] Refresh active page post-sync error:', e);
    }
  };
}
function autoSortDropdowns(data) {
  // Check if the object exists
  if (!data || typeof data !== 'object') return data;

  // Loop through all keys dynamically
  Object.keys(data).forEach(key => {
    const value = data[key];
    // Sort only if the value is an array of strings
    if (Array.isArray(value)) {
      data[key] = [...value].sort((a, b) => 
        String(a).localeCompare(String(b), undefined, { sensitivity: 'base' })
      );
    }
  });

  return data;
}

// ----------------------------
// UI Bindings
// ----------------------------
// File Import Handler & Universal Decompression
// ----------------------------
async function isGzipData(file) {
  if (!file) return false;
  const lowerName = (file.name || '').toLowerCase();
  if (lowerName.endsWith('.gz') || lowerName.endsWith('.gzip') || file.type === 'application/gzip' || file.type === 'application/x-gzip') {
    return true;
  }
  // Check 2-byte GZIP magic header: 0x1f, 0x8b
  try {
    if (typeof file.slice === 'function') {
      const slice = file.slice(0, 2);
      const buf = await slice.arrayBuffer();
      const bytes = new Uint8Array(buf);
      return bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
    }
  } catch {}
  return false;
}

async function decompressGzip(file) {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('GZIP decompression not supported in this browser/device.');
  }
  const ds = new DecompressionStream('gzip');
  let stream;
  if (typeof file.stream === 'function') {
    stream = file.stream();
  } else {
    stream = new Response(file).body;
  }
  const decompressedStream = stream.pipeThrough(ds);
  return await new Response(decompressedStream).text();
}

async function readFileTextOrGzip(file) {
  if (!file) return '';
  const isGz = await isGzipData(file);
  if (isGz) {
    try {
      return await decompressGzip(file);
    } catch (decompErr) {
      console.warn('[LM] GZIP decompression failed, attempting raw text read:', decompErr);
      try {
        return await file.text();
      } catch {
        throw decompErr;
      }
    }
  }
  return await file.text();
}
window.LM_readFileTextOrGzip = readFileTextOrGzip;
window.LM_isGzipData = isGzipData;

window.importData = async function(e) {
  const file = e?.target?.files?.[0];
  if (!file) return;
  try {
    const txt = await readFileTextOrGzip(file);
    const lowerName = (file.name || '').toLowerCase();
    if (lowerName.endsWith('.csv') || lowerName.endsWith('.csv.gz')) {
      await importCSVText(txt);
    } else {
      await fullImportJSONText(txt, 'Manual');
    }
  } catch(err) {
    console.error('[LM] importData error:', err);
    if (typeof showToast === 'function') showToast('❌ Import error: ' + (err?.message || err), 'error');
  } finally {
    if (e.target) e.target.value = '';
  }
};

function bindUI(){
  const btnSetFolder = document.getElementById('btnSetFolder');
  if (btnSetFolder) btnSetFolder.onclick = setDataFolder;

  const btnFullExport = document.getElementById('btnFullExport');
  if (btnFullExport) btnFullExport.onclick = fullExport;

  /* Import – bind to the correct file input ID (#importFile in HTML) */
  const importFileEl = document.getElementById('importFile') || document.getElementById('fileImport');
  const btnImport = document.getElementById('btnImport');
  if (btnImport) btnImport.onclick = () => importFileEl?.click();
  if (importFileEl && !importFileEl.dataset.bound) {
    importFileEl.dataset.bound = '1';
    importFileEl.addEventListener('change', window.importData);
  }

  const fabAddTx = document.getElementById('fabAddTx');
  if (fabAddTx && !window.LM_FabSpeedDial?.isDelegated) {
    fabAddTx.onclick = () => {
      if (window.LM_FabSpeedDial && typeof window.LM_FabSpeedDial.toggle === 'function') {
        window.LM_FabSpeedDial.toggle();
      } else {
        openAddTransactionModal();
      }
    };
  }

  // Global keyboard shortcuts (guards contenteditable + modifiers; supports Ctrl+Z Undo & ? Guide)
  window.LM_UndoStack = window.LM_UndoStack || {
    _undo: [],
    _redo: [],
    push(entry) {
      if (!entry || typeof entry.undo !== 'function') return;
      this._undo.push(entry);
      if (this._undo.length > 20) this._undo.shift();
      this._redo = [];
    },
    async undo() {
      const cmd = this._undo.pop();
      if (!cmd) {
        if (typeof showToast === 'function') showToast('Nothing to undo', 'info', 1600);
        return false;
      }
      await cmd.undo();
      if (typeof cmd.redo === 'function') this._redo.push(cmd);
      if (typeof showToast === 'function') showToast('↩️ Undid: ' + (cmd.label || 'last action'), 'info', 2200);
      return true;
    },
    async redo() {
      const cmd = this._redo.pop();
      if (!cmd || typeof cmd.redo !== 'function') return false;
      await cmd.redo();
      this._undo.push(cmd);
      if (typeof showToast === 'function') showToast('↪️ Redid: ' + (cmd.label || 'action'), 'info', 2200);
      return true;
    }
  };

  window.LM_showShortcutGuide = function () {
    showSimpleModal('⌨️ Keyboard Shortcuts', `
      <div style="display:grid;gap:8px;font-size:13px;">
        <div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border);"><span>Command Palette / Search</span><kbd style="padding:2px 8px;border-radius:6px;background:var(--surface);">⌘K / Ctrl+K</kbd></div>
        <div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border);"><span>Add Transaction</span><kbd style="padding:2px 8px;border-radius:6px;background:var(--surface);">N</kbd></div>
        <div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border);"><span>Filter Transactions / Search</span><kbd style="padding:2px 8px;border-radius:6px;background:var(--surface);">/ or F</kbd></div>
        <div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border);"><span>Dashboard · Transactions · Modules</span><kbd style="padding:2px 8px;border-radius:6px;background:var(--surface);">D · T · M</kbd></div>
        <div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border);"><span>Privacy Mask Toggle</span><kbd style="padding:2px 8px;border-radius:6px;background:var(--surface);">Shift+P</kbd></div>
        <div style="display:flex;justify-content:space-between;padding:6px 0;"><span>Undo / Redo</span><kbd style="padding:2px 8px;border-radius:6px;background:var(--surface);">Ctrl+Z / Ctrl+Y</kbd></div>
      </div>
    `);
  };

  document.addEventListener('keydown', (e) => {
    const active = document.activeElement;
    const tag = active?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || active?.isContentEditable) return;

    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      window.LM_UndoStack.undo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
      e.preventDefault();
      window.LM_UndoStack.redo();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    if (e.key === 'n' || e.key === 'N') { e.preventDefault(); openAddTransactionModal(); }
    if (e.key === 'f' || (e.key === '/' && !window.openSearch)) { e.preventDefault(); document.getElementById('searchTx')?.focus(); }
    if (e.key === 'd') { e.preventDefault(); showPage('dashboard'); }
    if (e.key === 't') { e.preventDefault(); showPage('transactions'); }
    if (e.key === 'm') { e.preventDefault(); showPage('more'); }
    if (e.key === '?') { e.preventDefault(); window.LM_showShortcutGuide(); }
  });

  const searchTx = document.getElementById('searchTx');
  if (searchTx) {
    searchTx.oninput = () => {
      if (typeof window._lmScheduleTxSearch === 'function') {
        window._lmScheduleTxSearch();
      } else {
        refreshRecentList();
      }
    };
  }

  const openBudgets = document.getElementById('openBudgets');
  if (openBudgets) openBudgets.onclick = showBudgetsModal;
  const openBudgets1 = document.getElementById('openBudgets1');
  if (openBudgets1) openBudgets1.onclick = showBudgetsModal; 
  
  const invBtn = document.getElementById('openInvestments');
  if (invBtn) invBtn.onclick = () => showPage('investments');

  const accFilter = document.getElementById('accountFilter');
  if (accFilter) {
    accFilter.onchange = () => {
      if (window._lmTxLedgerState) window._lmTxLedgerState.visibleLimit = window._lmTxLedgerState.pageSize || 50;
      refreshRecentList();
    };
  }

  const clearData = document.getElementById('clearData');
  if (clearData) clearData.addEventListener('click', clearAllData);

  const openTripPlannerBtn = document.getElementById("openTripPlannerBtn");
  if (openTripPlannerBtn) openTripPlannerBtn.onclick = () => (typeof showPage === 'function' ? showPage('trips') : openTripPlanner());

  // file import input
  if (!document.getElementById('fileImport')) {
    const fi = document.createElement('input');
    fi.type = 'file';
    fi.accept = '.json,.csv,.gz,.gzip,.json.gz,application/json,text/csv,application/gzip,application/x-gzip,application/octet-stream,*/*';
    fi.id = 'fileImport';
    fi.style.display = 'none';
    fi.onchange = async(e)=>{
      const f = e.target.files[0];
      if (!f) return;
      try {
        const txt = await readFileTextOrGzip(f);
        const lowerName = (f.name || '').toLowerCase();
        if (lowerName.endsWith('.csv') || lowerName.endsWith('.csv.gz')) await smartImportCSV(txt);
        else await fullImportJSONText(txt);
      } catch (err) {
        if (typeof showToast === 'function') showToast('❌ Import error: ' + (err?.message || err), 'error');
      } finally {
        e.target.value = '';
      }
    };
    document.body.appendChild(fi);
  }
}
 
// --- Modal implementations --- for Quick Actions
function showTransactionsModal() {
  const allTxs = Array.isArray(state.transactions) ? state.transactions : [];
  const cap = 150;
  const txs = (window.LM_TransactionService && typeof window.LM_TransactionService.queryTransactions === 'function')
    ? window.LM_TransactionService.queryTransactions(allTxs, { limit: cap }).items
    : allTxs.slice().sort((a, b) => (Date.parse(b.createdAt || b.date) || 0) - (Date.parse(a.createdAt || a.date) || 0)).slice(0, cap);

  const rows = txs.map(t =>
    `<tr>
      <td class="p-1">${escapeHtml(t.date || '')}</td>
      <td class="p-1">${escapeHtml(t.category || '')}</td>
      <td class="p-1">${escapeHtml(t.account || '')}</td>
      <td class="p-1">${t.type === 'in' ? '+' : ''}${escapeHtml(fmtINR(t.amount))}</td>
      <td class="p-1">${escapeHtml(t.note || '')}</td>
    </tr>`
  ).join('');
  const banner = allTxs.length > cap
    ? `<div style="font-size:11.5px;color:var(--text-3);margin-bottom:8px;">Showing latest ${cap} of ${allTxs.length.toLocaleString('en-IN')} transactions. Use <b>Master Transactions Ledger</b> for full search &amp; period filtering.</div>`
    : '';
  showSimpleModal('All Transactions', `${banner}<table class="w-full text-xs"><tr><th>Date</th><th>Category</th><th>Account</th><th>Amount</th><th>Note</th></tr>${rows || '<tr><td colspan=5>No transactions</td></tr>'}</table>`);
}
async function showBudgetsModal() {
  const month = new Date().toISOString().slice(0, 7);

  // Refresh state
  state.budgets = await getAll('budgets');
  state.transactions = await getAll('transactions');

  const rows = (state.budgets || [])
    .filter(b => b.month === month)
    .map(b => {
      const spent = (state.transactions || [])
        .filter(t => t.category === b.category && t.date?.slice(0, 7) === month)
        .reduce((sum, t) => sum + (t.amount || 0), 0);

      const percentSpent = Math.min((spent / b.limit) * 100, 100);
      const alertPercent = b.alertThreshold ? b.alertThreshold * 100 : 80;
      const overAlert = percentSpent >= alertPercent;
      const progressBg = overAlert ? '#ef4444' : '#10b981';

      const rolloverBadge = b.rollover
        ? `<button type="button" class="toggleRollover lm-tool-btn-ghost" style="padding:3px 9px;min-height:24px;font-size:11px;color:#059669;border-color:rgba(16,185,129,0.4);" data-id="${b.id}" title="Click to toggle rollover">🔄 Rollover ON</button>`
        : `<button type="button" class="toggleRollover lm-tool-btn-ghost" style="padding:3px 9px;min-height:24px;font-size:11px;" data-id="${b.id}" title="Click to toggle rollover">Rollover OFF</button>`;

      const rolloverExtra = (b.rollover && b.rolledOverAmount > 0)
        ? ` <span style="font-size:11px;color:#059669;font-weight:600;">(incl. ${fmtINR(b.rolledOverAmount)} rolled over)</span>`
        : '';

      return `
        <div class="lm-tool-card-muted" style="display:flex;flex-direction:column;gap:8px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
            <div style="min-width:0;">
              <div style="font-weight:700;color:var(--text);display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <span>${b.category}</span>
                ${rolloverBadge}
              </div>
              <div style="font-size:12px;color:var(--text-3);margin-top:3px;">
                Limit: ${fmtINR(b.limit)}${rolloverExtra} • Alert: ${alertPercent}%
              </div>
            </div>
            <div style="display:flex;gap:6px;flex-shrink:0;">
              <button type="button" class="editBudget lm-tool-btn-ghost" style="padding:6px 10px;min-height:32px;" data-id="${b.id}">✏️</button>
              <button type="button" class="delBudget lm-tool-btn-ghost" style="padding:6px 10px;min-height:32px;color:#e11d48;border-color:rgba(244,63,94,0.35);" data-id="${b.id}">🗑️</button>
            </div>
          </div>
          <div style="width:100%;height:8px;border-radius:999px;background:var(--lm-m3-divider,rgba(148,163,184,0.28));overflow:hidden;">
            <div style="height:100%;border-radius:999px;background:${progressBg};width:${percentSpent}%;transition:width 0.3s;"></div>
          </div>
          <div style="font-size:12px;color:var(--text-2);font-weight:600;">${fmtINR(spent)} spent • ${Math.round(percentSpent)}%</div>
        </div>
      `;
    }).join('') || `<div style="text-align:center;color:var(--text-3);font-size:13px;padding:18px 8px;">No budgets set for ${month}. Add one below!</div>`;

  const unusedCats = state.dropdowns.categories.filter(cat => !state.budgets.some(b => b.category === cat && b.month === month));
  let addForm = '';
  if (unusedCats.length) {
    addForm = `
      <form id="addBudgetForm" class="lm-tool-card" style="display:flex;flex-direction:column;gap:10px;margin-top:4px;">
        <div style="font-size:13.5px;font-weight:800;color:var(--text);">Add Monthly Category Budget</div>
        <div class="lm-tool-form-grid">
          <select id="budgetCat" class="form-input" style="padding:9px 10px;">
            ${unusedCats.map(c => `<option>${c}</option>`).join('')}
          </select>
          <input id="budgetLimit" type="number" min="1" placeholder="Limit ₹" class="form-input" style="padding:9px 10px;" required/>
          <input id="budgetAlert" type="number" min="1" max="100" placeholder="Alert %" class="form-input" style="padding:9px 10px;" value="80" required/>
        </div>
        <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;color:var(--text-2);">
          <input type="checkbox" id="budgetRollover" style="width:16px;height:16px;accent-color:var(--lm-cobalt,#0f5ce8);">
          <span>Rollover unspent budget to next month</span>
        </label>
        <button class="lm-tool-btn-primary" type="submit">➕ Add Budget</button>
      </form>
    `;
  }

  const pageHtml = `
    <div class="lm-tool-page-wrap">
      <div class="lm-tool-top-head">
        <div>
          <h2 class="lm-tool-title">📊 Budgets &amp; Spending Caps</h2>
          <p class="lm-tool-sub">Track category limits, rollover buffers &amp; threshold alerts for ${month}</p>
        </div>
      </div>
      <div class="lm-tool-card" style="display:flex;flex-direction:column;gap:10px;">
        ${rows}
      </div>
      ${addForm}
    </div>
  `;

  const host = document.getElementById('budgetsPageContent');
  if (host && typeof window.LM_mountToolPage === 'function') {
    window.LM_mountToolPage('budgets', host, pageHtml, {
      title: 'Budgets & Limits',
      sub: 'Month ' + month,
      subpage: true
    });
  } else {
    showSimpleModal(
      '📊 Budgets (This Month)',
      `<div class="space-y-3">${rows}${addForm}</div>`
    );
  }

  // Add new budget
  if (addForm) {
    document.getElementById('addBudgetForm').onsubmit = async e => {
      e.preventDefault();
      const cat = document.getElementById('budgetCat').value;
      const limit = Number(document.getElementById('budgetLimit').value);
      const alertThreshold = Number(document.getElementById('budgetAlert').value)/100;
      const rollover = document.getElementById('budgetRollover')?.checked || false;
      const budget = { id: uid('budget'), month, category: cat, baseLimit: limit, limit, alertThreshold, rollover };
      await put('budgets', budget);
      state.budgets.push(budget);
      autoBackup();
      showBudgetsModal();
      showToast('Budget added!', 'success');
      renderBudgetOverview();
    };
  }

  // Edit & Delete handlers
  document.querySelectorAll('.editBudget').forEach(btn => {
    btn.onclick = async () => {
      const id = btn.dataset.id;
      const budget = state.budgets.find(b => b.id === id);
      if (!budget) return;

      const newLimit = prompt(`Edit limit for ${budget.category}:`, budget.baseLimit || budget.limit);
      if (!newLimit) return;
      const newAlert = prompt(`Edit alert % for ${budget.category}:`, budget.alertThreshold*100);
      if (!newAlert) return;

      const base = Number(newLimit);
      budget.baseLimit = base;
      budget.limit = base + (budget.rolledOverAmount || 0);
      budget.alertThreshold = Number(newAlert)/100;
      await put('budgets', budget);
      showBudgetsModal();
      showToast('Budget updated!', 'success');
      renderBudgetOverview();
    };
  });

  // Toggle Rollover handler
  document.querySelectorAll('.toggleRollover').forEach(btn => {
    btn.onclick = async () => {
      const id = btn.dataset.id;
      const budget = state.budgets.find(b => b.id === id);
      if (!budget) return;
      budget.rollover = !budget.rollover;
      if (budget.rollover && !budget.baseLimit) {
        budget.baseLimit = budget.limit;
      }
      await put('budgets', budget);
      autoBackup();
      showBudgetsModal();
      showToast(`Rollover ${budget.rollover ? 'enabled' : 'disabled'} for ${budget.category}!`, 'info');
      renderBudgetOverview();
    };
  });

  document.querySelectorAll('.delBudget').forEach(btn => {
    btn.onclick = async () => {
      const id = btn.dataset.id;
      if (!confirm('Delete this budget?')) return;
      await del('budgets', id);
      state.budgets = state.budgets.filter(b => b.id !== id);
      autoBackup();
      showBudgetsModal();
      renderBudgetOverview();
      showToast('Budget deleted!', 'success');
    };
  });
}
function renderBudgetModalList() {
  const wrap = document.getElementById('budgetList');
  if (!wrap) return;
  const month = new Date().toISOString().slice(0,7);
  const monthBudgets = state.budgets.filter(b=>b.month===month);
  if (!monthBudgets.length) { wrap.innerHTML = '<div class="empty-state" style="padding:16px"><div class="empty-state-icon">🎯</div><div class="empty-state-text">No budgets for this month</div></div>'; return; }
  const actuals = window.LM_BudgetService
    ? window.LM_BudgetService.getCategoryActuals(month, state.transactions)
    : null;
  wrap.innerHTML = monthBudgets.map(b => {
    const actual = actuals ? (actuals[b.category] || 0) : state.transactions.filter(t=>t.type==='out'&&t.category===b.category&&t.date.startsWith(month)).reduce((s,t)=>s+(+t.amount||0),0);
    const status = window.LM_BudgetService ? window.LM_BudgetService.getBudgetStatus(b, actual) : null;
    const rawPct = status ? status.rawPct : (b.limit>0?Math.round((actual/b.limit)*100):0);
    const pct = status ? status.pct : Math.min(rawPct,100);
    const cls = status ? status.cls : (rawPct>=100?'over':pct>90?'danger':pct>70?'warning':'safe');
    return `<div class="list-item" style="flex-direction:column; align-items:stretch;">
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <div><div class="list-item-name">${b.category}</div><div class="list-item-sub">${fmtINR(actual)} / ${fmtINR(b.limit)} (${rawPct}%)</div></div>
        <button class="btn-danger" style="font-size:11px; padding:4px 8px;" onclick="deleteBudget('${b.id}')">✕</button>
      </div>
      <div class="budget-bar-bg" style="margin-top:6px;"><div class="budget-bar-fill ${cls}" style="width:${pct}%"></div></div>
    </div>`;
  }).join('');
}
/* ─────────────────────────────────────────────
   MODALS (Delegated to LM_ModalController)
───────────────────────────────────────────── */
function openModal(id) {
  if (typeof window !== 'undefined' && window.LM_ModalController) {
    return window.LM_ModalController.open(id);
  }
  const el = document.getElementById(id);
  if (el) el.classList.add('show');
  if (id==='budgetModal') { renderBudgetModalList(); }
  if (id==='loanModal') { renderLoanList(); }
  if (id==='goalModal') { renderGoalList(); }
  if (id==='investModal') { renderInvestList(); }
}
function closeModal(id) {
  if (typeof window !== 'undefined' && window.LM_ModalController) {
    return window.LM_ModalController.close(id);
  }
  if (!id) {
    const openModals = document.querySelectorAll('.modal-overlay.show, .stock-modal-backdrop.open');
    openModals.forEach(m => m.classList.remove('show', 'open'));
    return;
  }
  const el = document.getElementById(id);
  if (el) el.classList.remove('show', 'open');
}

window.openModal = openModal;
window.closeModal = closeModal;

/**
 * Global Screen & Scroll State Preservation Helper
 * Captures active screen and scroll offset before data/view mutations,
 * executes the given callback, and restores exact viewing position.
 */
window.LM_preserveScreenState = function(fn) {
  const scrollPos = window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0;
  const _navEpoch = window._lmNavEpoch || 0;
  const userId = window.LM_Auth?.getCurrentUserId() || 'default';
  const activePage = localStorage.getItem(`lm_u_${userId}_lastPage`) || localStorage.getItem('ledgerMate_lastPage') || 'dashboard';

  let result;
  if (typeof fn === 'function') {
    result = fn(activePage, scrollPos);
  }

  // Ensure active page stays visible (only if no navigation occurred inside fn)
  if ((window._lmNavEpoch || 0) !== _navEpoch) return result;
  const activePageEl = document.getElementById('page-' + activePage);
  if (activePageEl && activePageEl.style.display === 'none') {
    document.querySelectorAll('[id^="page-"]').forEach(p => p.style.display = 'none');
    activePageEl.style.display = 'block';
  }

  // Restore scroll position
  if (scrollPos > 0) {
    const restore = () => {
      if ((window._lmNavEpoch || 0) !== _navEpoch) return;
      window.scrollTo({ top: scrollPos, behavior: 'instant' });
      document.documentElement.scrollTop = scrollPos;
      document.body.scrollTop = scrollPos;
    };
    requestAnimationFrame(restore);
    setTimeout(restore, 50);
    setTimeout(restore, 150);
    setTimeout(restore, 300);
  }

  return result;
};

// Close modal on overlay click
document.querySelectorAll('.modal-overlay').forEach(el => {
  el.addEventListener('click', e => { if(e.target===el) el.classList.remove('show'); });
});
// ---------- Recurring / series helpers ----------

// Create a canonical key to prevent duplicates
function loanKey(l) {
  return `${l.person}__${l.type}__${l.dueDate}__${Number(l.amount)}__${(l.category||'Loan')}__${l.recurrence||''}`;
}

// Roll forward a date by recurrence
function advanceDate(dateStr, recurrence) {
  const d = new Date(dateStr);
  switch ((recurrence || '').toLowerCase()) {
    case 'daily': d.setDate(d.getDate() + 1); break;
    case 'weekly': d.setDate(d.getDate() + 7); break;
    case 'monthly': d.setMonth(d.getMonth() + 1); break;
    case 'yearly': d.setFullYear(d.getFullYear() + 1); break;
    default: return null;
  }
  return d.toISOString().split('T')[0];
}

// Ensure array exists in dropdowns
function ensureDropdownKey(key) {
  state.dropdowns = state.dropdowns || {};
  if (!Array.isArray(state.dropdowns[key])) state.dropdowns[key] = [];
}

// ---------- Transaction sync (uses loan.category) ----------
// mode: 'disbursement' (initial loan creation: given => Debit/'out', taken => Credit/'in')
//    or 'settlement'   (repayment/collection:  given => Credit/'in', taken => Debit/'out')
async function handleLoanTransaction(loan, shouldAdd, mode = 'disbursement') {
  const isGiven = loan.type === 'given';
  const isSettlement = mode === 'settlement';

  // Cashflow direction:
  // - Creating/giving a loan ('given', disbursement)  => cash leaves wallet => 'out' (Debit)
  // - Creating/taking a loan ('taken', disbursement)  => cash enters wallet => 'in'  (Credit)
  // - Settling a given loan ('given', settlement)     => cash returns        => 'in'  (Credit)
  // - Settling a taken loan ('taken', settlement)     => cash paid back      => 'out' (Debit)
  const txType = isSettlement
    ? (isGiven ? 'in' : 'out')
    : (isGiven ? 'out' : 'in');

  const transactionNote = isSettlement
    ? `Loan repayment ${isGiven ? 'from' : 'to'} ${loan.person}${loan.note ? `: ${loan.note}` : ''}`
    : `Loan ${isGiven ? 'given to' : 'taken from'} ${loan.person}${loan.note ? `: ${loan.note}` : ''}`;

  const legacyInvertedNote = `Loan ${isGiven ? 'from' : 'to'} ${loan.person}${loan.note ? `: ${loan.note}` : ''}`;
  const txDate = loan.startDate || nowISO1().split('T')[0];

  if (shouldAdd) {
    if (window.LM_InterlinkEngine && typeof window.LM_InterlinkEngine.recordInterlinkedTx === 'function') {
      const refType = isSettlement
        ? (isGiven ? window.LM_InterlinkEngine.REF_TYPES.LOAN_REPAYMENT : window.LM_InterlinkEngine.REF_TYPES.LOAN_EMI)
        : window.LM_InterlinkEngine.REF_TYPES.LOAN_DISBURSEMENT;
      await window.LM_InterlinkEngine.recordInterlinkedTx({
        sourceModule: window.LM_InterlinkEngine.MODULES.LOANS,
        sourceId: loan.id,
        refType: refType,
        entityName: 'Loan: ' + (loan.person || 'Person'),
        date: txDate,
        type: txType,
        amount: loan.amount,
        account: loan.loanAccount || 'Cash',
        category: loan.category || 'Loans',
        note: transactionNote,
        extraData: { loanId: loan.id, person: loan.person, loanType: loan.type, mode: mode }
      });
    } else {
      const transaction = {
        id: uid('tx'),
        date: txDate,
        type: txType,
        amount: loan.amount,
        account: loan.loanAccount || 'Cash',
        category: loan.category || 'Loan',
        recurrence: '',
        note: transactionNote,
        createdAt: nowISO1()
      };
      await put('transactions', transaction);
      state.transactions.push(transaction);
    }
  } else {
    const idx = state.transactions.findIndex(t =>
      (t.interlink && String(t.interlink.sourceId) === String(loan.id) &&
        (!isSettlement || t.interlink.refType !== 'loan_disbursement') &&
        !(Array.isArray(loan.repayments) && loan.repayments.some(r => String(r.linkedTxId) === String(t.id)))) ||
      ((t.note === transactionNote || t.note === legacyInvertedNote) &&
        Number(t.amount) === Number(loan.amount) &&
        (t.category || 'Loan') === (loan.category || 'Loan'))
    );
    if (idx !== -1) {
      const id = state.transactions[idx].id;
      await del('transactions', id);
      state.transactions.splice(idx, 1);
    }
  }

  try { refreshRecentList(); } catch(e) {}
  const _lmUid = window.LM_Auth?.getCurrentUserId() || 'default';
  const _activePage = localStorage.getItem(`lm_u_${_lmUid}_lastPage`) || localStorage.getItem('ledgerMate_lastPage') || 'dashboard';
  if (_activePage === 'dashboard' && typeof renderAll === 'function') {
    renderAll();
  }
}

async function handleLoanTransaction_V1(loan, shouldAdd) {
  const isGiven = loan.type === 'given';
  const transactionNote = `Loan ${isGiven ? 'given to' : 'taken from'} ${loan.person}${loan.note ? `: ${loan.note}` : ''}`;
  const legacyInvertedNote = `Loan ${isGiven ? 'from' : 'to'} ${loan.person}${loan.note ? `: ${loan.note}` : ''}`;
  const txDate = loan.startDate || nowISO1().split('T')[0];

  if (shouldAdd) {
    const transaction = {
      id: uid('tx'),
      date: txDate,
      type: isGiven ? 'out' : 'in',
      amount: loan.amount,
      account: loan.loanAccount || 'Cash',
      category: loan.category || 'Loan',
      recurrence: '',
      note: transactionNote,
      createdAt: nowISO1()
    };
    await put('transactions', transaction);
    state.transactions.push(transaction);
  } else {
    const idx = state.transactions.findIndex(t =>
      (t.note === transactionNote || t.note === legacyInvertedNote) &&
      Number(t.amount) === Number(loan.amount) &&
      (t.category || 'Loan') === (loan.category || 'Loan')
    );
    if (idx !== -1) {
      const id = state.transactions[idx].id;
      await del('transactions', id);
      state.transactions.splice(idx, 1);
    }
  }
  refreshRecentList();
  renderAll();
}

// ---------- Reminder helper (remove loan reminders matching loan) ----------
async function removeLoanReminders({ person, dueDate, amount }) {
  state.reminders = state.reminders || [];
  const toRemove = state.reminders.filter(r =>
    r.title && r.title.includes(person) && r.dueDate === dueDate &&
    (r.note || '').includes(fmtINR(amount))
  );
  for (const r of toRemove) {
    await del('reminders', r.id);
    state.reminders = state.reminders.filter(x => x.id !== r.id);
  }
}

// ---------- Recurring/backfill generator ----------
async function handleRecurringLoans() {
  // Walk through loans that have recurrence and ensure missing instances exist
  const today = new Date().toISOString().split('T')[0];
  // Use a snapshot array because we'll push to state.loans while iterating
  const loansSnapshot = (state.loans || []).slice();

  for (const baseLoan of loansSnapshot) {
    if (!baseLoan.recurrence || baseLoan.recurrence === 'None' || !baseLoan.dueDate) continue;

    // ensure seriesId exists on the base loan
    if (!baseLoan.seriesId) {
      baseLoan.seriesId = uid('series');
      await put('loans', baseLoan);
      // update state.loans item (baseLoan is reference so it's updated)
    }

    // Start from the loan's dueDate and advance until >= today
    let lastDue = new Date(baseLoan.dueDate);
    // If lastDue is in the future, we still want to ensure there are not missing earlier ones only when needed.
    // We'll generate successive instances up to and including today (backfill), and one future instance optionally.
    // Loop limit to prevent infinite loop
    let loopGuard = 0;
    while (new Date(lastDue.toISOString().split('T')[0]) <= new Date(today) && loopGuard < 3650) {
      loopGuard++;
      // compute next occurrence
      const nextDateStr = advanceDate(lastDue.toISOString().split('T')[0], baseLoan.recurrence);
      if (!nextDateStr) break;
      // Build candidate loan for nextDate
      const candidateKey = `${baseLoan.person}__${baseLoan.type}__${nextDateStr}__${Number(baseLoan.amount)}__${(baseLoan.category||'Loan')}__${baseLoan.recurrence||''}`;
      const exists = (state.loans || []).some(l => loanKey(l) === candidateKey);
      if (!exists) {
        const newLoan = {
          id: uid('loan'),
          seriesId: baseLoan.seriesId,
          person: baseLoan.person,
          type: baseLoan.type,
          amount: baseLoan.amount,
          category: baseLoan.category || 'Loan',
          dueDate: nextDateStr,
          note: baseLoan.note || '',
          recurrence: baseLoan.recurrence,
          collected: false,
          createdAt: nowISO1()
        };
        await put('loans', newLoan);
        state.loans.push(newLoan);

        // If original series/items had a reminder for each instance, create one too
        const hasReminder = state.reminders && state.reminders.some(r =>
          r.title && r.title.includes(baseLoan.person) && r.dueDate === baseLoan.dueDate
        );
        if (hasReminder) {
          const rem = {
            id: uid('rem'),
            title: `Loan due: ${newLoan.person}`,
            dueDate: newLoan.dueDate,
            note: `Loan of ${fmtINR(newLoan.amount)} due for ${newLoan.person}`,
            completed: false
          };
          await put('reminders', rem);
          state.reminders.push(rem);
        }
      }
      // advance lastDue to nextDate for next loop iteration
      lastDue = new Date(nextDateStr);
      // continue until we've caught up with today
    }
    // optionally, ensure one future instance exists (next after today)
    const afterToday = advanceDate(today, baseLoan.recurrence);
    if (afterToday) {
      const futureKey = `${baseLoan.person}__${baseLoan.type}__${afterToday}__${Number(baseLoan.amount)}__${(baseLoan.category||'Loan')}__${baseLoan.recurrence||''}`;
      const futureExists = (state.loans || []).some(l => loanKey(l) === futureKey);
      if (!futureExists) {
        const futureLoan = {
          id: uid('loan'),
          seriesId: baseLoan.seriesId,
          person: baseLoan.person,
          type: baseLoan.type,
          amount: baseLoan.amount,
          category: baseLoan.category || 'Loan',
          dueDate: afterToday,
          note: baseLoan.note || '',
          recurrence: baseLoan.recurrence,
          collected: false,
          createdAt: nowISO1()
        };
        await put('loans', futureLoan);
        state.loans.push(futureLoan);
      }
    }
  }
  // After modifications, refresh UI/state upstream
  autoBackup();
  renderNotifications();
}

// ---------- Edit-apply helper: scope = 'this' | 'future' | 'all' ----------
async function applyLoanEdit(loan, updates, scope = 'this') {
  if (scope === 'this' || !loan.seriesId) {
    Object.assign(loan, updates);
    await put('loans', loan);
  } else if (scope === 'future') {
    const baseDate = new Date(loan.dueDate);
    const futureLoans = state.loans.filter(l => l.seriesId === loan.seriesId && new Date(l.dueDate) >= baseDate);
    for (const l of futureLoans) {
      Object.assign(l, updates);
      await put('loans', l);
    }
  } else if (scope === 'all') {
    const allLoans = state.loans.filter(l => l.seriesId === loan.seriesId);
    for (const l of allLoans) {
      Object.assign(l, updates);
      await put('loans', l);
    }
  }

  // If collected state changed, ensure transaction sync
  if (updates.hasOwnProperty('collected')) {
    // For the scope above, re-sync transactions per loan
    const affected = scope === 'this' || !loan.seriesId ? [loan] : state.loans.filter(l => l.seriesId === loan.seriesId && (scope === 'all' || new Date(l.dueDate) >= new Date(loan.dueDate)));
    for (const a of affected) {
      // remove duplicates then add if collected
      if (a.collected) {
        await handleLoanTransaction(a, true, 'settlement');
      } else {
        await handleLoanTransaction(a, false, 'settlement');
      }
    }
  }

  await autoBackup();
  showToast('Loan(s) updated!', 'success');
  showLoansModal();
}
// ---------- Full UI: showLoansModal (Add/Edit/Delete/Mark + recurrence display) ----------
/* ============================================================
   Loans Module – LedgerMate
   Modern, responsive, popup add form
   ============================================================ */

// Helper to escape HTML
function escapeHtml(str) {
  if (!str) return '';
  return String(str).replace(/[&<>"']/g, function(m) {
    if (m === '&') return '&amp;';
    if (m === '<') return '&lt;';
    if (m === '>') return '&gt;';
    if (m === '"') return '&quot;';
    if (m === "'") return '&#39;';
    return m;
  });
}

// Main function to display loans overview
function showLoansModal(prefill = {}) {
  ensureDropdownKey('persons');
  ensureDropdownKey('categories');
  ensureDropdownKey('recurrences');
  ensureDropdownKey('loanCategories');

  // ----- Group loans by person + type -----
  const grouped = {};
  (state.loans || []).forEach(l => {
    const key = `${l.person}__${l.type}`;
    if (!grouped[key]) {
      grouped[key] = {
        person: l.person,
        type: l.type,
        loans: [],
        total: 0,
        pendingTotal: 0,
        collectedTotal: 0
      };
    }
    grouped[key].loans.push(l);
    const signedAmount = (l.type === 'given' ? -1 : 1) * Number(l.amount);
    grouped[key].total += signedAmount;
    if (l.collected) grouped[key].collectedTotal += signedAmount;
    else grouped[key].pendingTotal += signedAmount;
  });

  // Calculate totals
  let totalGiven = 0, totalTaken = 0, totalOutstanding = 0;
  Object.values(grouped).forEach(group => {
    if (group.type === 'given') {
      totalGiven += Math.abs(group.total);
      totalOutstanding += group.total;
    } else {
      totalTaken += Math.abs(group.total);
      totalOutstanding += group.total;
    }
  });

  // Sort groups: pending first, then by earliest due date
  const sortedGroups = Object.values(grouped).sort((a, b) => {
    const aPending = a.loans.filter(l => !l.collected);
    const bPending = b.loans.filter(l => !l.collected);
    const aDate = aPending.length ? new Date(aPending[0].dueDate || '2100-01-01') : new Date('2100-01-01');
    const bDate = bPending.length ? new Date(bPending[0].dueDate || '2100-01-01') : new Date('2100-01-01');
    if (aPending.length && !bPending.length) return -1;
    if (!aPending.length && bPending.length) return 1;
    return aDate - bDate;
  });

  // ----- Build loan row HTML (compact on mobile) -----
  const buildLoanHtml = l => {
    const isOverdue = !l.collected && l.dueDate && new Date(l.dueDate) < new Date();
    const overdueClass = isOverdue ? 'border-l-4 border-l-rose-500 bg-rose-500/5' : '';
    const loanAmountColor = l.type === 'given' ? 'text-rose-400' : 'text-emerald-400';
    const loanSign = l.type === 'given' ? '-' : '+';
    const recurrenceLabel = l.recurrence && l.recurrence !== 'None' ? `🔁 ${l.recurrence}` : '';

    return `
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl glass border ${overdueClass} transition-all hover:shadow-md loan-card">
        <div class="flex-1 min-w-0">
          <div class="flex flex-wrap gap-x-2 gap-y-1 text-xs text-slate-400 mb-0.5">
            <span>📅 ${l.dueDate || 'N/A'}</span>
            ${l.collected ? `<span>✅ Collected</span>` : ''}
            ${recurrenceLabel ? `<span class="px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-400 text-xs">${recurrenceLabel}</span>` : ''}
            ${isOverdue ? `<span class="px-1.5 py-0.5 rounded-full bg-rose-500/20 text-rose-400 text-xs">⚠️ Overdue</span>` : ''}
          </div>
          <div class="text-base sm:text-lg font-semibold ${loanAmountColor} truncate">
            ${loanSign}${fmtINR(l.amount)}
            <span class="text-xs text-slate-500 font-normal ml-1">${l.note || ''}</span>
          </div>
          ${l.category ? `<div class="text-xs text-slate-500 mt-0.5">🏷️ ${l.category}</div>` : ''}
        </div>
        <div class="flex items-center gap-1 flex-shrink-0 self-end sm:self-auto">
          <button class="editLoan px-2 py-1 rounded-lg text-xs font-medium bg-sky-500 hover:bg-sky-600 text-white transition" data-id="${l.id}">✏️</button>
          <button class="markCollected px-2 py-1 rounded-lg text-xs font-medium ${l.collected ? 'bg-emerald-500 hover:bg-emerald-600' : 'bg-amber-500 hover:bg-amber-600 text-black'} transition" data-id="${l.id}">${l.collected ? '✅' : '⏳'}</button>
          <button class="delLoan px-2 py-1 rounded-lg text-xs font-medium bg-rose-500 hover:bg-rose-600 text-white transition" data-id="${l.id}">🗑️</button>
        </div>
      </div>
    `;
  };

  // ----- Build each group card -----
  const rows = sortedGroups.map(group => {
    const typeLabel = group.type === 'given' ? '💸 Given' : '📥 Taken';
    const pendingLoans = group.loans.filter(l => !l.collected);
    const collectedLoans = group.loans.filter(l => l.collected);
    const pendingTotalAbs = Math.abs(group.pendingTotal);
    const collectedTotalAbs = Math.abs(group.collectedTotal);
    const totalSum = pendingTotalAbs + collectedTotalAbs;
    const collectedPercent = totalSum ? (collectedTotalAbs / totalSum) * 100 : 0;

    const pendingHtml = pendingLoans.map(buildLoanHtml).join('');
    const collectedHtml = collectedLoans.map(buildLoanHtml).join('');

    const collectedSection = collectedLoans.length ? `
      <div class="mt-2">
        <button class="toggleCollected text-xs text-slate-400 hover:text-slate-200 transition flex items-center gap-1"
          data-person="${group.person}" data-type="${group.type}">
          📋 View ${collectedLoans.length} collected
        </button>
        <div class="collectedList hidden mt-2 space-y-2">${collectedHtml}</div>
      </div>` : '';

    return `
      <div class="mb-4 p-3 rounded-xl glass shadow-sm border border-[var(--border)] hover:border-[var(--border-h)] transition-all loan-card">
        <div class="flex flex-wrap sm:flex-nowrap justify-between items-start gap-2 mb-2 loan-group-header">
          <div class="flex-1 min-w-0">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="text-base sm:text-lg font-semibold">${escapeHtml(group.person || 'Unknown')}</span>
              <span class="text-xs px-1.5 py-0.5 rounded-full bg-[var(--bg3)] border border-[var(--border)]">${typeLabel}</span>
            </div>
            <div class="flex flex-wrap items-center gap-2 mt-1 text-xs">
              <span class="text-rose-400">⏳ ${fmtINR(pendingTotalAbs)}</span>
              <span class="text-emerald-400">✅ ${fmtINR(collectedTotalAbs)}</span>
            </div>
            ${totalSum > 0 ? `
              <div class="w-full max-w-[200px] mt-1 h-1.5 bg-[var(--bg3)] rounded-full overflow-hidden">
                <div class="h-full bg-gradient-to-r from-emerald-500 to-teal-400 rounded-full transition-all duration-500" style="width: ${collectedPercent}%"></div>
              </div>
            ` : ''}
          </div>
          <button class="delLoanGroup px-2 py-1 rounded-lg text-xs font-medium bg-rose-500 hover:bg-rose-600 text-white transition flex-shrink-0" data-person="${group.person}" data-type="${group.type}">🗑️ All</button>
        </div>
        <div class="space-y-2">${pendingHtml || '<div class="text-xs text-slate-500 italic p-2 text-center">✨ No pending loans</div>'}</div>
        ${collectedSection}
      </div>
    `;
  }).join('') || `<div class="text-center text-slate-500 py-6 glass rounded-xl">✨ No loans added yet. Tap + to create one.</div>`;

  // ----- Summary Cards -----
  const summaryHtml = `
    <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-6">
      <div class="glass rounded-xl p-3 text-center border border-[var(--border)] loan-summary-card">
        <div class="text-2xl sm:text-3xl mb-1">💸</div>
        <div class="text-xs text-slate-400 uppercase">Given</div>
        <div class="text-xl sm:text-2xl font-bold text-rose-400">-${fmtINR(totalGiven)}</div>
      </div>
      <div class="glass rounded-xl p-3 text-center border border-[var(--border)] loan-summary-card">
        <div class="text-2xl sm:text-3xl mb-1">📥</div>
        <div class="text-xs text-slate-400 uppercase">Taken</div>
        <div class="text-xl sm:text-2xl font-bold text-emerald-400">+${fmtINR(totalTaken)}</div>
      </div>
      <div class="glass rounded-xl p-3 text-center border border-[var(--border)] loan-summary-card">
        <div class="text-2xl sm:text-3xl mb-1">⚖️</div>
        <div class="text-xs text-slate-400 uppercase">Outstanding</div>
        <div class="text-xl sm:text-2xl font-bold ${totalOutstanding >= 0 ? 'text-emerald-400' : 'text-rose-400'}">
          ${totalOutstanding >= 0 ? '+' : ''}${fmtINR(totalOutstanding)}
        </div>
      </div>
    </div>
  `;

  // ----- Main content (no form) -----
  const mainContent = `
    ${summaryHtml}
    <div id="loanList" class="space-y-3">${rows}</div>
  `;

  renderLoansPage(mainContent);

  // Remove any legacy floating loan FAB (Add Loan is accessible in header + Expandable + FAB)
  const existingFab = document.getElementById('openAddLoanModalBtn');
  if (existingFab) existingFab.remove();

  // ----- Attach event delegation for loan actions -----
  attachLoanEvents();

  // ----- Recurring loans -----
  handleRecurringLoans().catch(err => console.error('recurring error', err));
}

// ----- Open Add Loan Modal (popup) -----
function openAddLoanModal(prefill = {}) {
  const persons = state.dropdowns.persons || [];
  const categories = state.dropdowns.categories || [];
  const loanAccount = state.dropdowns.accounts || [];
  const recurrences = (state.dropdowns.recurrences && state.dropdowns.recurrences.length)
    ? state.dropdowns.recurrences
    : ['None', 'daily', 'weekly', 'monthly', 'yearly'];

  const modalHtml = `
    <div class="modal-overlay show" id="addLoanModalOverlay">
      <div class="modal" style="max-width: 500px;">
        <div class="modal-header">
          <h3 class="modal-title">➕ Add New Loan</h3>
          <button class="modal-close" onclick="closeAddLoanModal()">×</button>
        </div>
        <div class="modal-body">
          <form id="addLoanFormPopup" class="space-y-4">
            <div class="flex gap-2">
              <button type="button" class="type-btn given flex-1 py-2 rounded-md text-sm font-semibold border border-[var(--border)] bg-emerald-500/20 text-emerald-400 border-emerald-500/50" data-type="given">💸 Given</button>
              <button type="button" class="type-btn taken flex-1 py-2 rounded-md text-sm font-semibold border border-[var(--border)] text-slate-400" data-type="taken">📥 Taken</button>
            </div>
            <input type="hidden" id="loanTypePopup" value="given" />

            <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label class="text-xs text-slate-400 font-semibold uppercase mb-1 block">Person(s)</label>
                <div id="loanPersonCheckboxesPopup" class="max-h-48 overflow-y-auto p-2 rounded-lg border border-[var(--border)] bg-[var(--bg3)] space-y-1">
                  ${persons.map(p => `<label class="flex items-center gap-2 text-sm"><input type="checkbox" value="${p}" class="personCheckbox"> ${p}</label>`).join('')}
                </div>
              </div>
              <div>
                <label class="text-xs text-slate-400 font-semibold uppercase mb-1 block">Account</label>
                <select id="loanAccountPopup" class="w-full p-2 rounded-lg border border-[var(--border)] bg-[var(--bg3)] text-sm">
                  ${loanAccount.map(a => `<option value="${a}">${a}</option>`).join('')}
                </select>
              </div>
            </div>

            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="text-xs text-slate-400 font-semibold uppercase mb-1 block">Amount (₹)</label>
                <input id="loanAmountPopup" type="number" min="1" step="0.01" placeholder="0.00" required class="w-full p-2 rounded-lg border border-[var(--border)] bg-[var(--bg3)] text-sm" />
              </div>
              <div>
                <label class="text-xs text-slate-400 font-semibold uppercase mb-1 block">Due Date</label>
                <input id="loanDueDatePopup" type="date" required class="w-full p-2 rounded-lg border border-[var(--border)] bg-[var(--bg3)] text-sm" />
              </div>
            </div>

            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="text-xs text-slate-400 font-semibold uppercase mb-1 block">Category</label>
                <select id="loanCategoryPopup" required class="w-full p-2 rounded-lg border border-[var(--border)] bg-[var(--bg3)] text-sm">
                  ${categories.map(c => `<option value="${c}">${c}</option>`).join('')}
                </select>
              </div>
              <div>
                <label class="text-xs text-slate-400 font-semibold uppercase mb-1 block">Recurrence</label>
                <select id="loanRecurrencePopup" required class="w-full p-2 rounded-lg border border-[var(--border)] bg-[var(--bg3)] text-sm">
                  ${recurrences.map(r => `<option value="${r.toLowerCase()}" ${r.toLowerCase() === 'none' ? 'selected' : ''}>${r}</option>`).join('')}
                </select>
              </div>
            </div>

            <div>
              <label class="text-xs text-slate-400 font-semibold uppercase mb-1 block">Note</label>
              <input id="loanNotePopup" placeholder="What's this for?" class="w-full p-2 rounded-lg border border-[var(--border)] bg-[var(--bg3)] text-sm" />
            </div>

            <div class="flex flex-wrap gap-3">
              <label class="flex items-center gap-1 text-xs"><input type="checkbox" id="addReminderPopup" /> 🔔 Reminder</label>
              <label class="flex items-center gap-1 text-xs"><input type="checkbox" id="AddTransactionPopup" checked /> 💰 Add transaction</label>
            </div>

            <button type="submit" class="w-full py-2 rounded-lg bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-900 font-semibold text-sm transition shadow-md">➕ Add Loan</button>
          </form>
        </div>
      </div>
    </div>
  `;

  let container = document.getElementById('globalModals');
  if (!container) {
    container = document.createElement('div');
    container.id = 'globalModals';
    document.body.appendChild(container);
  }
  container.innerHTML = modalHtml;

  // Type toggle inside modal
  document.querySelectorAll('#addLoanModalOverlay .type-btn').forEach(btn => {
    btn.onclick = () => {
      const type = btn.dataset.type;
      document.getElementById('loanTypePopup').value = type;
      document.querySelectorAll('#addLoanModalOverlay .type-btn').forEach(b => {
        b.classList.remove('bg-emerald-500/20', 'text-emerald-400', 'border-emerald-500/50');
        b.classList.add('text-slate-400');
      });
      btn.classList.add('bg-emerald-500/20', 'text-emerald-400', 'border-emerald-500/50');
    };
  });

  // Submit handler
  document.getElementById('addLoanFormPopup').onsubmit = async (e) => {
    e.preventDefault();
    const type = document.getElementById('loanTypePopup').value;
    const selectedPersons = Array.from(document.querySelectorAll('#loanPersonCheckboxesPopup .personCheckbox:checked')).map(cb => cb.value);
    const amount = Number(document.getElementById('loanAmountPopup').value);
    const dueDate = document.getElementById('loanDueDatePopup').value;
    const note = document.getElementById('loanNotePopup').value.trim();
    const category = document.getElementById('loanCategoryPopup').value || 'Loan';
    const loanAccount = document.getElementById('loanAccountPopup').value || 'Cash';
    const recurrence = document.getElementById('loanRecurrencePopup').value || 'None';
    const addReminder = document.getElementById('addReminderPopup').checked;
    const addTransaction = document.getElementById('AddTransactionPopup').checked;

    if (!selectedPersons.length || !amount || !dueDate) {
      showToast('Select person(s), amount and due date', 'error');
      return;
    }

    const splitAmount = Number((amount / selectedPersons.length).toFixed(2));
    for (const person of selectedPersons) {
      const candidate = { person, type, amount: splitAmount, dueDate, note, category, recurrence, loanAccount, addTransaction };
      const key = loanKey(candidate);
      const exists = (state.loans || []).some(l => loanKey(l) === key);
      if (exists) continue;

      const newLoan = {
        id: uid('loan'),
        seriesId: recurrence && recurrence !== 'None' ? uid('series') : null,
        ...candidate,
        collected: false,
        createdAt: nowISO1(),
        completedLog: []
      };
      await put('loans', newLoan);
      state.loans.push(newLoan);
      await handleLoanTransaction_V1(newLoan, addTransaction);
      if (addReminder) {
        const rem = {
          id: uid('rem'),
          title: `Loan due: ${person}`,
          dueDate,
          note: `Loan of ${fmtINR(splitAmount)} due for ${person}`,
          recurrence,
          completed: false,
          completedLog: []
        };
        await put('reminders', rem);
        state.reminders.push(rem);
      }
    }
    await handleRecurringLoans();
    autoBackup();
    showToast('Loan(s) added!', 'success');
    const scrollPos = window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0;
    const _navEpoch = window._lmNavEpoch || 0;
    closeAddLoanModal();
    const loanContainer = document.querySelector('#loansOverview') || document.querySelector('#wealth-tab-content');
    if (loanContainer && typeof renderWealthLoans === 'function') {
      renderWealthLoans(loanContainer);
    } else if (typeof showLoansModal === 'function') {
      showLoansModal();
    }
    if (scrollPos > 0) {
      const restore = () => { if ((window._lmNavEpoch || 0) === _navEpoch) window.scrollTo({ top: scrollPos, behavior: 'instant' }); };
      requestAnimationFrame(restore);
      setTimeout(restore, 50);
      setTimeout(restore, 150);
    }
  };
}

function closeAddLoanModal() {
  const overlay = document.getElementById('addLoanModalOverlay');
  if (overlay) overlay.classList.remove('show');
  setTimeout(() => {
    const container = document.getElementById('globalModals');
    if (container) container.innerHTML = '';
  }, 200);
}

// ----- Event delegation for loan actions (edit, delete, mark, delete group) -----
function attachLoanEvents() {
  const loanList = document.getElementById('loanList');
  if (!loanList) return;

  loanList.onclick = async (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const id = btn.dataset.id;
    const loan = id ? state.loans.find(l => String(l.id) === String(id)) : null;

    // Delete single
    if (btn.classList.contains('delLoan')) {
      if (!confirm('Delete this loan?')) return;
      await del('loans', id);
      state.loans = state.loans.filter(l => l.id !== id);
      if (loan) {
        const toDeleteReminders = state.reminders.filter(r => r.title && r.title.includes(loan.person) && r.dueDate === loan.dueDate);
        for (const r of toDeleteReminders) await del('reminders', r.id);
        state.reminders = state.reminders.filter(r => !toDeleteReminders.includes(r));
        await handleLoanTransaction(loan, false);
      }
      autoBackup();
      showToast('Loan deleted', 'success');
      showLoansModal();
      return;
    }

    // Mark collected
    if (btn.classList.contains('markCollected') && loan) {
      loan.collected = !loan.collected;
      loan.collectedAt = loan.collected ? nowISO1() : null;
      await put('loans', loan);
      if (loan.collected) await handleLoanTransaction(loan, true, 'settlement');
      else await handleLoanTransaction(loan, false, 'settlement');
      autoBackup();
      renderNotifications();
      showToast(loan.collected ? 'Collected ✅' : 'Pending ⏳', 'info');
      showLoansModal();
      return;
    }

    // Edit loan – open edit modal (original logic)
    if (btn.classList.contains('editLoan') && loan) {
      openEditLoanModal(loan);
      return;
    }

    // Delete group
    if (btn.classList.contains('delLoanGroup')) {
      const person = btn.dataset.person;
      const type = btn.dataset.type;
      if (!confirm(`Delete ALL ${type} loans for ${person}?`)) return;
      const toDelete = state.loans.filter(l => l.person === person && l.type === type);
      for (const delLoan of toDelete) {
        await del('loans', delLoan.id);
        const rems = state.reminders.filter(r => r.title && r.title.includes(delLoan.person) && r.dueDate === delLoan.dueDate);
        for (const r of rems) await del('reminders', r.id);
        state.reminders = state.reminders.filter(r => !rems.includes(r));
        await handleLoanTransaction(delLoan, false);
      }
      state.loans = state.loans.filter(l => !(l.person === person && l.type === type));
      autoBackup();
      showToast(`All ${type} loans for ${person} deleted`, 'success');
      showLoansModal();
      return;
    }
  };

  // Toggle collected sections
  document.querySelectorAll('.toggleCollected').forEach(btn => {
    btn.removeEventListener('click', toggleCollectedHandler);
    btn.addEventListener('click', toggleCollectedHandler);
  });
}

function toggleCollectedHandler(e) {
  const btn = e.currentTarget;
  const parent = btn.closest('.glass');
  const list = parent?.querySelector('.collectedList');
  if (list) {
    const isHidden = list.classList.contains('hidden');
    list.classList.toggle('hidden', !isHidden);
    btn.innerHTML = isHidden ? '▲ Hide collected' : `📋 View ${list.children.length} collected`;
  }
}

// ----- Edit Loan Modal (unchanged from original, but must be defined) -----
function openEditLoanModal(loan) {
  const persons = state.dropdowns.persons || [];
  const categories = state.dropdowns.categories || [];
  const loanAccounts = state.dropdowns.accounts || [];
  const recurrences = (state.dropdowns.recurrences && state.dropdowns.recurrences.length)
    ? state.dropdowns.recurrences
    : ['None', 'daily', 'weekly', 'monthly', 'yearly'];

  const editModalHtml = `
    <div class="modal-overlay show" id="editLoanModalOverlay">
      <div class="modal" style="max-width: 500px;">
        <div class="modal-header">
          <h3 class="modal-title">✏️ Edit Loan</h3>
          <button class="modal-close" onclick="closeEditLoanModal()">×</button>
        </div>
        <div class="modal-body">
          <form id="editLoanFormPopup" class="space-y-4">
            <div class="flex gap-2">
              <button type="button" class="edit-type-btn given flex-1 py-2 rounded-md text-sm font-semibold border border-[var(--border)] ${loan.type === 'given' ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/50' : 'text-slate-400'}" data-type="given">💸 Given</button>
              <button type="button" class="edit-type-btn taken flex-1 py-2 rounded-md text-sm font-semibold border border-[var(--border)] ${loan.type === 'taken' ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/50' : 'text-slate-400'}" data-type="taken">📥 Taken</button>
            </div>
            <input type="hidden" id="editLoanType" value="${loan.type}" />

            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="text-xs text-slate-400 font-semibold uppercase mb-1 block">Person</label>
                <select id="editLoanPerson" class="w-full p-2 rounded-lg border border-[var(--border)] bg-[var(--bg3)] text-sm">
                  ${persons.map(p => `<option value="${p}" ${loan.person === p ? 'selected' : ''}>${p}</option>`).join('')}
                </select>
              </div>
              <div>
                <label class="text-xs text-slate-400 font-semibold uppercase mb-1 block">Account</label>
                <select id="editLoanAccount" class="w-full p-2 rounded-lg border border-[var(--border)] bg-[var(--bg3)] text-sm">
                  ${loanAccounts.map(a => `<option value="${a}" ${loan.loanAccount === a ? 'selected' : ''}>${a}</option>`).join('')}
                </select>
              </div>
            </div>

            <div>
              <label class="text-xs text-slate-400 font-semibold uppercase mb-1 block">Amount (₹)</label>
              <input id="editLoanAmount" type="number" min="1" step="0.01" value="${loan.amount}" required class="w-full p-2 rounded-lg border border-[var(--border)] bg-[var(--bg3)] text-sm" />
            </div>

            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="text-xs text-slate-400 font-semibold uppercase mb-1 block">Due Date</label>
                <input id="editLoanDueDate" type="date" value="${loan.dueDate}" required class="w-full p-2 rounded-lg border border-[var(--border)] bg-[var(--bg3)] text-sm" />
              </div>
              <div>
                <label class="text-xs text-slate-400 font-semibold uppercase mb-1 block">Category</label>
                <select id="editLoanCategory" required class="w-full p-2 rounded-lg border border-[var(--border)] bg-[var(--bg3)] text-sm">
                  ${categories.map(c => `<option value="${c}" ${loan.category === c ? 'selected' : ''}>${c}</option>`).join('')}
                </select>
              </div>
            </div>

            <div>
              <label class="text-xs text-slate-400 font-semibold uppercase mb-1 block">Note</label>
              <input id="editLoanNote" value="${loan.note || ''}" class="w-full p-2 rounded-lg border border-[var(--border)] bg-[var(--bg3)] text-sm" />
            </div>

            <div>
              <label class="text-xs text-slate-400 font-semibold uppercase mb-1 block">Recurrence</label>
              <select id="editLoanRecurrence" required class="w-full p-2 rounded-lg border border-[var(--border)] bg-[var(--bg3)] text-sm">
                ${recurrences.map(r => `<option value="${r.toLowerCase()}" ${loan.recurrence === r.toLowerCase() ? 'selected' : ''}>${r}</option>`).join('')}
              </select>
            </div>

            ${loan.recurrence && loan.recurrence !== 'None' ? `
              <div>
                <label class="text-xs text-slate-400 font-semibold uppercase mb-1 block">Scope</label>
                <select id="editScope" class="w-full p-2 rounded-lg border border-[var(--border)] bg-[var(--bg3)] text-sm">
                  <option value="this">Only This Loan</option>
                  <option value="future">This and Future Loans</option>
                  <option value="all">All Loans in Series</option>
                </select>
              </div>
            ` : ''}

            <label class="flex items-center gap-2 text-xs cursor-pointer">
              <input type="checkbox" id="editLoanCollected" ${loan.collected ? 'checked' : ''} /> Collected
            </label>

            <button type="submit" class="w-full py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-900 font-semibold text-sm transition">💾 Save</button>
          </form>
        </div>
      </div>
    </div>
  `;

  let container = document.getElementById('globalModals');
  if (!container) {
    container = document.createElement('div');
    container.id = 'globalModals';
    document.body.appendChild(container);
  }
  container.innerHTML = editModalHtml;

  // Type toggle in edit modal
  document.querySelectorAll('#editLoanModalOverlay .edit-type-btn').forEach(btn => {
    btn.onclick = () => {
      const type = btn.dataset.type;
      document.getElementById('editLoanType').value = type;
      document.querySelectorAll('#editLoanModalOverlay .edit-type-btn').forEach(b => {
        b.classList.remove('bg-emerald-500/20', 'text-emerald-400', 'border-emerald-500/50');
        b.classList.add('text-slate-400');
      });
      btn.classList.add('bg-emerald-500/20', 'text-emerald-400', 'border-emerald-500/50');
    };
  });

  // Submit edit
  document.getElementById('editLoanFormPopup').onsubmit = async (e) => {
    e.preventDefault();
    const updates = {
      type: document.getElementById('editLoanType').value,
      person: document.getElementById('editLoanPerson').value,
      amount: Number(document.getElementById('editLoanAmount').value),
      dueDate: document.getElementById('editLoanDueDate').value,
      note: document.getElementById('editLoanNote').value,
      category: document.getElementById('editLoanCategory').value || 'Loan',
      recurrence: document.getElementById('editLoanRecurrence').value || 'None',
      collected: document.getElementById('editLoanCollected').checked,
      modifiedAt: nowISO1(),
      loanAccount: document.getElementById('editLoanAccount').value || 'Cash'
    };
    const scope = document.getElementById('editScope') ? document.getElementById('editScope').value : 'this';

    if (loan.recurrence !== updates.recurrence) {
      if (updates.recurrence && updates.recurrence !== 'None' && !loan.seriesId) loan.seriesId = uid('series');
      if (!updates.recurrence || updates.recurrence === 'None') loan.seriesId = null;
    }

    await applyLoanEdit(loan, updates, scope);
    closeEditLoanModal();
    showToast('Loan updated', 'success');
    showLoansModal();
  };
}

function closeEditLoanModal() {
  const overlay = document.getElementById('editLoanModalOverlay');
  if (overlay) overlay.classList.remove('show');
  setTimeout(() => {
    const container = document.getElementById('globalModals');
    if (container) container.innerHTML = '';
  }, 200);
}

// ----- Responsive CSS (add to your global styles) -----
const loansResponsiveCSS = `
@media (max-width: 640px) {
  .loan-card { padding: 0.5rem !important; }
  .loan-card .text-base { font-size: 0.875rem !important; }
  .loan-card .text-xs { font-size: 0.65rem !important; }
  .loan-card button { padding: 0.2rem 0.4rem !important; font-size: 0.65rem !important; }
  .loan-summary-card { padding: 0.5rem !important; }
  .loan-summary-card .text-2xl { font-size: 1.25rem !important; }
  .loan-summary-card .text-xl { font-size: 1rem !important; }
  .loan-group-header .text-base { font-size: 0.875rem !important; }
  .loan-group-header .gap-2 { gap: 0.25rem !important; }
  #openAddLoanModalBtn {
  position: fixed !important;
  bottom: 5rem !important;
  right: 1rem !important;
  z-index: 9999 !important;
}
}
`;
if (!document.getElementById('loansResponsiveCSS')) {
  const style = document.createElement('style');
  style.id = 'loansResponsiveCSS';
  style.textContent = loansResponsiveCSS;
  document.head.appendChild(style);
}
// The renderLoansPage function remains unchanged (assumed to exist)
function renderLoansPage(content) {
  const page = document.getElementById('loansOverview');
  if (page) {
    page.innerHTML = `
      <div class="loan-page-enter animate-fadeIn">
        ${content}
      </div>
    `;
  }
}

//  Helper for browser notifications
function sendBrowserNotification(title, message) {
  if (Notification.permission === 'granted') {
    navigator.serviceWorker.ready.then(registration => {
      registration.showNotification(title, {
        body: message,
        icon: './assets/icons/icon-512.png'
      });
    });
  }
}
//  Ask for permission once
function enableNotifications() {
  if ('Notification' in window && Notification.permission === 'default') {
    Notification.requestPermission().then(permission => {
      if (permission === 'granted') {
        console.log('Notifications enabled.');
      }
    });
  }
}
// Simple accessible modal utility (with Escape, ARIA dialog role & overscroll lock)
function showSimpleModal(title, html) {
  const modals = document.getElementById('modals');
  if (!modals) return;

  const escClose = () => {
    modals.innerHTML = '';
    document.removeEventListener('keydown', onKey);
    window.LM_ScrollGuard?.sync?.();
  };
  const onKey = (e) => {
    if (e.key === 'Escape') escClose();
  };
  document.addEventListener('keydown', onKey);

  modals.innerHTML = `
    <div class="lm-subsheet-overlay" role="dialog" aria-modal="true" style="
      position: fixed;
      inset: 0;
      z-index: var(--lm-z-modal, 400);
      overscroll-behavior: contain;
    ">
      <div
        style="
          position:absolute;
          inset:0;
          background:rgba(0,0,0,0.68);
          backdrop-filter:blur(8px);
        "
        data-simple-backdrop="1">
      </div>
      <div
        style="
          position: fixed !important;
          top: 50% !important;
          left: 50% !important;
          transform: translate(-50%, -50%) !important;
          width: 92% !important;
          max-width: 600px !important;
          z-index: calc(var(--lm-z-modal, 400) + 1) !important;
          overscroll-behavior: contain;
        "
        class="modal glass rounded-2xl p-4 shadow-lg">
        <div class="modal-header" style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
          <h3 class="modal-title">${title}</h3>
          <button type="button" class="modal-close" aria-label="Close modal" data-simple-close="1">&times;</button>
        </div>
        <div class="modal-body" style="max-height:72vh; overflow:auto; overscroll-behavior:contain;">
          ${html}
        </div>
      </div>
    </div>
  `;
  modals.querySelectorAll('[data-simple-backdrop], [data-simple-close]').forEach(el => {
    el.addEventListener('click', escClose);
  });
  window.LM_ScrollGuard?.sync?.();
}

function closeSimpleModal() {
  const modals = document.getElementById('modals');
  if (modals) modals.innerHTML = '';
}

// ----------------------------
// Renderers
// ----------------------------
let _renderAllTimer = null;
function renderAll(){
  /* Debounce: collapse rapid successive calls into one 60ms render */
  if (_renderAllTimer) { clearTimeout(_renderAllTimer); }
  _renderAllTimer = setTimeout(_doRenderAll, 60);
}
if (typeof window !== 'undefined') {
  window.renderAll = renderAll;
  window.LM_renderAllNow = function () {
    if (_renderAllTimer) { clearTimeout(_renderAllTimer); _renderAllTimer = null; }
    _doRenderAll();
  };
}
window.LM_getActivePage = function() {
  if (typeof window !== 'undefined' && window._currentActivePage) return window._currentActivePage;
  const activeEl = typeof document !== 'undefined' ? document.querySelector('[id^="page-"].active-page') : null;
  if (activeEl && activeEl.id) return activeEl.id.replace('page-', '');
  const _lmUid = (typeof window !== 'undefined' && window.LM_Auth?.getCurrentUserId) ? window.LM_Auth.getCurrentUserId() : 'default';
  return (typeof localStorage !== 'undefined' ? (localStorage.getItem(`lm_u_${_lmUid}_lastPage`) || localStorage.getItem('ledgerMate_lastPage')) : null) || 'dashboard';
};

function _doRenderAll(){
  _renderAllTimer = null;
  try { window.LM_TransactionService?.invalidateIndex?.(); } catch (e) {}
  renderDropdowns();
  checkBudgetAlerts();
  try { if (typeof window._renderRecurringQueueBanner === 'function') window._renderRecurringQueueBanner(); } catch (e) {}

  const curPage = window.LM_getActivePage ? window.LM_getActivePage() : 'dashboard';

  // Only render dashboard-specific DOM trees if the user is currently on the dashboard
  if (curPage === 'dashboard') {
    renderKPIs(); /* renderKPIs already invokes renderHeroCard() cleanly — no duplicate hero render */
    renderCharts();
    window._lmTxListDirty = true;
    renderHeatmap();
    renderBudgetOverview();
    renderDashboardCreditCardReminders();
    try { renderDashboardVehicleAlerts(); } catch (e) {}
    try { window.LM_InterlinkEngine?.renderDashboardInterlinkAnalysis(); } catch(e) {}
    try {
      if (window.LM_DashboardUpgrade) {
        if (!window.LM_DashboardUpgrade._initDone && typeof window.LM_DashboardUpgrade.init === 'function') {
          window.LM_DashboardUpgrade._initDone = true;
          window.LM_DashboardUpgrade.init();
        } else if (typeof window.LM_DashboardUpgrade.refresh === 'function') {
          window.LM_DashboardUpgrade.refresh();
        }
      }
    } catch(e) {}
    try { applyDashboardConfig(); } catch(e) {}
  } else if (curPage === 'transactions') {
    refreshRecentList(true);
  } else {
    window._lmTxListDirty = true;
  }
}

function renderDropdowns(){
  const esc = typeof escapeHtml === 'function' ? escapeHtml : (s => String(s == null ? '' : s));
  const sel = document.getElementById('accountFilter');
  if (sel) {
    const prevVal = sel.value || 'all';
    const configured = (state.dropdowns?.accounts || []);
    const indexed = (window.LM_TransactionService?.getFacets?.(state.transactions || [])?.accounts) || [];
    const accounts = Array.from(new Set(configured.concat(indexed))).filter(Boolean);
    sel.innerHTML = '<option value="all">All Accounts</option>' +
      accounts.map(a => `<option value="${esc(a)}">${esc(a)}</option>`).join('');
    if (prevVal && (prevVal === 'all' || accounts.includes(prevVal))) {
      sel.value = prevVal;
    } else {
      sel.value = 'all';
    }
  }

  const catSel = document.getElementById('txCatFilter');
  if (catSel) {
    const prevCat = catSel.value || 'all';
    const cfgCats = (state.dropdowns?.categories || []);
    const idxCats = (window.LM_TransactionService?.getFacets?.(state.transactions || [])?.categories) || [];
    const cats = Array.from(new Set(cfgCats.concat(idxCats))).filter(Boolean).sort((a, b) => a.localeCompare(b));
    catSel.innerHTML = '<option value="all">All Categories</option>' +
      cats.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
    if (prevCat && (prevCat === 'all' || cats.includes(prevCat))) {
      catSel.value = prevCat;
    } else {
      catSel.value = 'all';
    }
  }
}
function parseKpiRange(){
  const el = document.getElementById('kpiRange');
  if (!el) return 30;
  const v = el.value;
  if (v==='custom'){
    const from = document.getElementById('customFrom')?.value;
    const to   = document.getElementById('customTo')?.value;
    if (!from||!to) return 30;
    const diff = (new Date(to)-new Date(from))/(24*3600*1000)+1;
    return Math.max(1,Math.floor(diff));
  }
  return Number(v);
}

function renderCharts(){
  renderCashflow();
  renderDoughnut();
  renderBudgetChart();
}

/**
 * Syncs global Chart.js defaults & active charts with the active Light/Dark theme.
 * @param {string} [theme]
 */
window.LM_getChartThemeColors = function(theme) {
  const activeTheme = theme || document.documentElement.getAttribute('data-theme') || 'light';
  const isLight = activeTheme === 'light';
  return {
    isLight,
    textColor: isLight ? '#334155' : '#cbd5e1',
    tick: isLight ? '#475569' : '#cbd5e1',
    legend: isLight ? '#1e293b' : '#e2e8f0',
    grid: isLight ? 'rgba(15, 23, 42, 0.08)' : 'rgba(255, 255, 255, 0.07)',
    emptyRing: isLight ? 'rgba(15, 23, 42, 0.10)' : 'rgba(255, 255, 255, 0.08)',
    tipBg: isLight ? 'rgba(15, 23, 42, 0.94)' : 'rgba(11, 15, 31, 0.96)',
    tipTitle: '#38bdf8',
    tipBody: '#f8fafc',
    tipBorder: isLight ? 'rgba(15, 23, 42, 0.18)' : 'rgba(148, 163, 184, 0.22)'
  };
};

window.LM_applyChartTheme = function(theme) {
  if (typeof Chart === 'undefined') return;
  const tc = window.LM_getChartThemeColors(theme);
  const textColor = tc.textColor;
  const gridColor = tc.grid;

  if (!window._lmChartThemePluginRegistered && typeof Chart.register === 'function') {
    window._lmChartThemePluginRegistered = true;
    try {
      Chart.register({
        id: 'lmAutoThemeSync',
        beforeUpdate: function(chart) {
          try {
            const cur = window.LM_getChartThemeColors();
            if (chart && chart.config && chart.config.type === 'doughnut' && chart.data && Array.isArray(chart.data.datasets)) {
              chart.data.datasets.forEach(function(ds) {
                if (ds && Array.isArray(ds.backgroundColor) && ds.backgroundColor.length === 1 &&
                    typeof ds.backgroundColor[0] === 'string' &&
                    (ds.backgroundColor[0].indexOf('255,255,255,0.08') !== -1 || ds.backgroundColor[0].indexOf('255, 255, 255, 0.08') !== -1 || ds.backgroundColor[0].indexOf('15, 23, 42, 0.10') !== -1)) {
                  ds.backgroundColor = [cur.emptyRing];
                }
              });
            }
          } catch (_) {}
        }
      });
    } catch (_) {}
  }

  if (Chart.defaults) {
    Chart.defaults.color = textColor;
    Chart.defaults.borderColor = gridColor;
    if (Chart.defaults.plugins) {
      if (Chart.defaults.plugins.legend && Chart.defaults.plugins.legend.labels) {
        Chart.defaults.plugins.legend.labels.color = tc.legend;
      }
      if (Chart.defaults.plugins.tooltip) {
        Chart.defaults.plugins.tooltip.backgroundColor = tc.tipBg;
        Chart.defaults.plugins.tooltip.titleColor = tc.tipTitle;
        Chart.defaults.plugins.tooltip.bodyColor = tc.tipBody;
      }
    }
  }
  if (Chart.instances) {
    Object.values(Chart.instances).forEach(function(inst) {
      try {
        if (inst && inst.options) {
          if (inst.options.scales) {
            Object.values(inst.options.scales).forEach(function(sc) {
              if (!sc) return;
              if (sc.ticks) sc.ticks.color = tc.tick;
              if (sc.grid) sc.grid.color = gridColor;
            });
          }
          if (inst.options.plugins && inst.options.plugins.legend && inst.options.plugins.legend.labels) {
            inst.options.plugins.legend.labels.color = tc.legend;
          }
          inst.update('none');
        }
      } catch (e) {}
    });
  }
};
window.LM_applyChartTheme();

window.LM_setCashflowMode = function(mode) {
  state.cashflowMode = mode;
  const btnBal = document.getElementById('btnCfBalance');
  const btnInOut = document.getElementById('btnCfInOut');
  if (btnBal) btnBal.classList.toggle('active', mode === 'balance');
  if (btnInOut) btnInOut.classList.toggle('active', mode === 'inout');
  renderCashflow();
};

function _buildDailyTxBuckets(txList) {
  const buckets = new Map();
  if (!Array.isArray(txList)) return buckets;
  for (let i = 0; i < txList.length; i++) {
    const t = txList[i];
    if (!t || !t.date) continue;
    let key = typeof t.date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(t.date) ? t.date.slice(0, 10) : '';
    if (!key) {
      const pd = new Date(t.date);
      if (isNaN(pd.getTime())) continue;
      key = pd.getFullYear() + '-' + String(pd.getMonth() + 1).padStart(2, '0') + '-' + String(pd.getDate()).padStart(2, '0');
    }
    let entry = buckets.get(key);
    if (!entry) { entry = { in: 0, out: 0 }; buckets.set(key, entry); }
    const amt = Number(t.amount || 0);
    if (t.type === 'in' || t.type === 'income') entry.in += amt;
    else if (t.type === 'out' || t.type === 'expense') entry.out += amt;
  }
  return buckets;
}

function _localDateISO(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function renderCashflow(){
  if (typeof Chart === 'undefined') return;
  const mode = state.cashflowMode || 'inout';
  const btnBal = document.getElementById('btnCfBalance');
  const btnInOut = document.getElementById('btnCfInOut');
  if (btnBal) btnBal.classList.toggle('active', mode === 'balance');
  if (btnInOut) btnInOut.classList.toggle('active', mode === 'inout');
  const ctx = document.getElementById('cashflowChart')?.getContext('2d');
  if (!ctx) return;

  if (cashflowChart instanceof Chart) {
    cashflowChart.destroy();
    cashflowChart = null;
  }

  const buckets = _buildDailyTxBuckets(state.transactions || []);

  if (mode === 'inout') {
    // 30 days Inflow vs Outflow grouped bars (O(N + 30))
    const days = 30;
    const labels = [];
    const incomes = [];
    const expenses = [];
    const now = new Date();

    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      labels.push(d.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' }));
      const b = buckets.get(_localDateISO(d));
      incomes.push(b ? b.in : 0);
      expenses.push(b ? b.out : 0);
    }

    const tc = window.LM_getChartThemeColors ? window.LM_getChartThemeColors() : { tick: '#475569', legend: '#1e293b', grid: 'rgba(15,23,42,0.08)', tipBg: 'rgba(15,23,42,0.94)', tipTitle: '#38bdf8', tipBody: '#f8fafc', tipBorder: 'rgba(15,23,42,0.18)' };
    cashflowChart = new Chart(ctx, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: 'Inflow',
            data: incomes,
            backgroundColor: 'rgba(16, 185, 129, 0.85)',
            borderRadius: 4,
            maxBarThickness: 10
          },
          {
            label: 'Outflow',
            data: expenses,
            backgroundColor: 'rgba(244, 63, 94, 0.85)',
            borderRadius: 4,
            maxBarThickness: 10
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'top',
            align: 'end',
            labels: {
              boxWidth: 8,
              padding: 8,
              color: tc.legend,
              font: { size: 10.5, family: 'Inter, sans-serif' }
            }
          },
          tooltip: {
            backgroundColor: tc.tipBg,
            titleColor: tc.tipTitle,
            bodyColor: tc.tipBody,
            borderColor: tc.tipBorder,
            borderWidth: 1,
            padding: 8,
            cornerRadius: 8,
            callbacks: {
              label: c => ` ${c.dataset.label}: ${typeof fmtINR === 'function' ? fmtINR(c.raw) : ('₹' + c.raw.toLocaleString('en-IN'))}`
            }
          }
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: tc.tick, font: { size: 10 }, maxTicksLimit: 10 } },
          y: {
            grid: { color: tc.grid },
            ticks: {
              color: tc.tick,
              font: { size: 10 },
              callback: v => typeof fmtINR === 'function' ? fmtINR(v) : ('₹' + v)
            }
          }
        }
      }
    });

  } else {
    // 90 days running balance curve (O(N + 90))
    const days = 90;
    const labels = [];
    const data = [];
    let running = 0;
    const now = new Date();
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      labels.push(d.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' }));
      const b = buckets.get(_localDateISO(d));
      if (b) running += (b.in - b.out);
      data.push(running);
    }

    const grad = ctx.createLinearGradient(0, 0, 0, 240);
    grad.addColorStop(0, 'rgba(0, 212, 180, 0.22)');
    grad.addColorStop(1, 'rgba(0, 212, 180, 0.0)');

    const tcLine = window.LM_getChartThemeColors ? window.LM_getChartThemeColors() : { tick: '#475569', grid: 'rgba(15,23,42,0.08)', tipBg: 'rgba(15,23,42,0.94)', tipTitle: '#38bdf8', tipBody: '#f8fafc', tipBorder: 'rgba(15,23,42,0.18)' };
    cashflowChart = new Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets: [{
          label: 'Net Balance',
          data,
          borderColor: '#00d4b4',
          borderWidth: 2.2,
          backgroundColor: grad,
          tension: 0.35,
          fill: true,
          pointRadius: 0,
          pointHoverRadius: 4,
          pointHoverBackgroundColor: '#00d4b4',
          pointHoverBorderColor: '#ffffff'
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { intersect: false, mode: 'index' },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: tcLine.tipBg,
            titleColor: tcLine.tipTitle,
            bodyColor: tcLine.tipBody,
            borderColor: tcLine.tipBorder,
            borderWidth: 1,
            padding: 8,
            cornerRadius: 8,
            callbacks: {
              label: c => ` Balance: ${typeof fmtINR === 'function' ? fmtINR(c.raw) : ('₹' + c.raw.toLocaleString('en-IN'))}`
            }
          }
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: tcLine.tick, font: { size: 10 }, maxTicksLimit: 12 } },
          y: {
            grid: { color: tcLine.grid },
            ticks: {
              color: tcLine.tick,
              font: { size: 10 },
              callback: v => typeof fmtINR === 'function' ? fmtINR(v) : ('₹' + v)
            }
          }
        }
      }
    });
  }
} 

 function renderBudgetChart(){
  const month = new Date().toISOString().slice(0,7);

  const limits = {};
  state.budgets
    .filter(b => b.month === month)
    .forEach(b => limits[b.category] = b.limit);

  const actual = {};

  state.transactions.forEach(t => {
    if (!t || !t.date || typeof t.date !== "string") return;  // <-- safety fix

    if (t.date.startsWith(month) && t.type === 'out') {
      actual[t.category] = (actual[t.category] || 0) + Number(t.amount);
    }
  });

  const cats = Array.from(new Set([...Object.keys(limits), ...Object.keys(actual)]));

  const dataLimit = cats.map(c => limits[c] || 0);
  const dataActual = cats.map(c => actual[c] || 0);
  const canvas = document.getElementById('budgetChart');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  try {
    const existing = typeof Chart.getChart === 'function' ? Chart.getChart(canvas) : null;
    if (existing) existing.destroy();
  } catch (e) {}
  if (budgetChart instanceof Chart) {
    budgetChart.destroy();
    budgetChart = null;
  }

  const tcB = window.LM_getChartThemeColors ? window.LM_getChartThemeColors() : { tick: '#475569', legend: '#1e293b', grid: 'rgba(15,23,42,0.08)', tipBg: 'rgba(15,23,42,0.94)', tipTitle: '#38bdf8', tipBody: '#f8fafc', tipBorder: 'rgba(15,23,42,0.18)' };
  budgetChart = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: cats,
      datasets: [
        { label: 'Limit', data: dataLimit, backgroundColor: tcB.isLight ? 'rgba(99,102,241,0.38)' : 'rgba(99,102,241,0.35)', borderRadius: 6, maxBarThickness: 36 },
        { label: 'Actual', data: dataActual, backgroundColor: tcB.isLight ? '#4f46e5' : 'rgba(167,139,250,0.92)', borderRadius: 6, maxBarThickness: 36 }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'top',
          align: 'end',
          labels: {
            boxWidth: 10,
            padding: 12,
            color: tcB.legend,
            font: { size: 11, family: 'Inter, sans-serif' }
          }
        },
        tooltip: {
          backgroundColor: tcB.tipBg,
          titleColor: tcB.tipTitle,
          bodyColor: tcB.tipBody,
          borderColor: tcB.tipBorder,
          borderWidth: 1,
          padding: 8,
          cornerRadius: 8,
          callbacks: {
            label: function(context) {
              return ' ' + context.dataset.label + ': ₹' + Number(context.raw || 0).toLocaleString('en-IN');
            }
          }
        }
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: { color: tcB.tick, font: { size: 11 } }
        },
        y: {
          grid: { color: tcB.grid },
          ticks: {
            color: tcB.tick,
            font: { size: 10 },
            callback: v => '₹' + Number(v).toLocaleString('en-IN')
          }
        }
      }
    }
  });
}

function renderHeatmap() {
  const grid = document.getElementById('heatmap');
  if (!grid) return;
  const buckets = _buildDailyTxBuckets(state.transactions || []);
  const frag = document.createDocumentFragment();
  const days = 30;
  const now = new Date();

  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const b = buckets.get(_localDateISO(d));
    const total = b ? b.out : 0;

    const intensity = Math.min(1, total / 1000);
    const bg = `rgba(99, 102, 241, ${0.1 + intensity * 0.7})`;

    const el = document.createElement('div');
    el.className = 'heatmap-cell';
    el.style.background = bg;
    el.title = `${d.toLocaleDateString('en-IN', {day:'numeric',month:'short'})}: ₹${total.toLocaleString('en-IN')}`;

    frag.appendChild(el);
  }
  grid.innerHTML = '';
  grid.appendChild(frag);
}

window._lmTxQuickFilter = 'all';
window._lmTxLedgerState = {
  pageSize: 50,
  visibleLimit: 50,
  period: 'all',
  dateFrom: '',
  dateTo: '',
  category: 'all',
  sortBy: 'newest',
  selectionMode: false,
  selectedIds: new Set(),
  lastMatchedItems: [],
  lastAllMatchedCount: 0,
  initializedControls: false,
  autoPeriodInitialized: false
};

window.applyTxQuickFilter = function(filter) {
  window._lmTxQuickFilter = filter || 'all';
  if (window._lmTxLedgerState) {
    window._lmTxLedgerState.visibleLimit = window._lmTxLedgerState.pageSize || 50;
  }
  document.querySelectorAll('.tx-quick-chip').forEach(c => {
    c.classList.toggle('active', c.dataset.filter === window._lmTxQuickFilter);
  });
  refreshRecentList(true);
};

async function handleDeleteTx(id) {
  if (!id) return;
  try { window.LM_Haptic?.warning(); } catch (err) {}

  // Interlink reversal check
  if (window.LM_InterlinkEngine && typeof window.LM_InterlinkEngine.checkLinkedReversal === 'function') {
    const linkedTx = await window.LM_InterlinkEngine.checkLinkedReversal(id);
    if (linkedTx && linkedTx.interlink) {
      const mod = (linkedTx.interlink.sourceModule || 'linked module').toUpperCase();
      const entity = linkedTx.interlink.entityName ? ` (${linkedTx.interlink.entityName})` : '';
      const confirmMsg = `This transaction is interlinked with ${mod}${entity}.\n\nDo you want to delete this transaction AND roll back the source balance/status?\n\nClick [OK] to delete & roll back source\nClick [Cancel] to abort.`;
      if (!confirm(confirmMsg)) return;
      try {
        await window.LM_InterlinkEngine.revertInterlinkedTx(id, true);
        renderAll();
        autoBackup();
        try { window.LM_Haptic?.success(); } catch (err) {}
        showToast('Interlinked transaction deleted and source rolled back!', 'success');
        return;
      } catch (revErr) {
        console.warn('[LM] Revert interlink error:', revErr);
      }
    }
  }

  if (opts?.skipConfirm !== true && isInterlinked) {
    const okConfirm = window.LM_Dialog?.confirm
      ? await window.LM_Dialog.confirm('Delete this transaction?', { title: 'Delete Transaction', confirmText: 'Delete', danger: true })
      : confirm('Are you sure you want to delete this transaction?');
    if (!okConfirm) return;
  }
  try {
    const deletedTx = (state.transactions || []).find((x) => x.id === id);
    await del('transactions', id);
    state.transactions = state.transactions.filter((x) => x.id !== id);
    if (window._lmTxLedgerState?.selectedIds) window._lmTxLedgerState.selectedIds.delete(id);
    renderAll();
    autoBackup();

    const restoreFn = async () => {
      try {
        await put('transactions', deletedTx);
        state.transactions.push(deletedTx);
        if (window.LM_CloudSync && typeof window.LM_CloudSync.removeTombstone === 'function') {
          window.LM_CloudSync.removeTombstone('transactions', deletedTx.id);
        }
        renderAll();
        autoBackup();
        if (window.LM_EnterpriseUI?.snackbar) window.LM_EnterpriseUI.snackbar('Transaction restored', { tone: 'success' });
        else if (window.showToast) window.showToast('Transaction restored!', 'success');
      } catch (restoreErr) {
        console.error('[LM] Failed to undo transaction delete:', restoreErr);
        if (window.showToast) window.showToast('Failed to restore transaction', 'error');
      }
    };

    if (deletedTx && window.LM_EnterpriseUI?.snackbar) {
      window.LM_EnterpriseUI.snackbar('Transaction deleted', { actionLabel: 'UNDO', onAction: restoreFn, duration: 5200 });
    } else if (typeof window.showUndoToast === 'function' && deletedTx) {
      window.showUndoToast('Transaction deleted', restoreFn, 6000);
    } else {
      showToast('Transaction deleted!', 'success');
    }
  } catch (err) {
    showToast('Failed to delete transaction', 'error');
  }
}

function _updateTxBulkBar() {
  const st = window._lmTxLedgerState;
  const bar = document.getElementById('txBulkActionBar');
  const toggleBtn = document.getElementById('txBulkToggleBtn');
  const countEl = document.getElementById('txBulkCountLabel');
  if (toggleBtn) {
    toggleBtn.classList.toggle('active', Boolean(st.selectionMode));
    toggleBtn.textContent = st.selectionMode ? '✕ Done Select' : '☑️ Select';
  }
  if (!bar) return;
  bar.style.display = st.selectionMode ? 'flex' : 'none';
  if (countEl) {
    countEl.textContent = `${st.selectedIds.size} selected`;
  }
}

function openInspectTransactionModal(id) {
  const t = (state.transactions || []).find(x => String(x.id) === String(id));
  if (!t) return;
  const esc = typeof escapeHtml === 'function' ? escapeHtml : (s => String(s == null ? '' : s));
  const normType = t.type === 'expense' ? 'out' : (t.type === 'income' ? 'in' : (t.type || 'out'));
  const typeLabel = normType === 'in' ? '💰 Income' : normType === 'transfer' ? '🔄 Transfer' : '💸 Expense';
  const amtSign = normType === 'in' ? '+' : normType === 'transfer' ? '⇄ ' : '−';
  const amtColor = normType === 'in' ? 'var(--emerald)' : normType === 'transfer' ? '#38bdf8' : 'var(--rose)';
  const acctText = normType === 'transfer' && (t.toAccount || t.transferTo)
    ? `${esc(t.account || '—')} → ${esc(t.toAccount || t.transferTo)}`
    : esc(t.account || '—');

  const metaRow = (label, val) => val
    ? `<div style="display:flex;justify-content:space-between;gap:12px;padding:8px 0;border-bottom:1px solid var(--border);font-size:12.5px;"><span style="color:var(--text-3);">${label}</span><span style="color:var(--text);font-weight:600;text-align:right;word-break:break-word;">${val}</span></div>`
    : '';

  const html = `
    <div style="display:flex;flex-direction:column;gap:12px;">
      <div style="padding:14px;border-radius:14px;background:var(--surface);border:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;gap:10px;">
        <div>
          <div style="font-size:11px;color:var(--text-3);margin-bottom:2px;">${typeLabel} · ${esc(t.category || 'Uncategorized')}</div>
          <div style="font-size:15px;font-weight:700;color:var(--text);">${esc(t.note || '(No Note)')}</div>
        </div>
        <div style="font-family:var(--font-m);font-size:18px;font-weight:800;color:${amtColor};white-space:nowrap;">${amtSign}${esc(fmtINR(t.amount))}</div>
      </div>
      <div>
        ${metaRow('Date', esc(t.date || '—'))}
        ${metaRow('Account', acctText)}
        ${(t.currency && t.currency !== 'INR') ? metaRow('Original Currency', `${esc(t.originalAmount || '')} ${esc(t.currency)}${t.fxRate ? ` (1 ${esc(t.currency)} ≈ ₹${esc(t.fxRate)})` : ''}`) : ''}
        ${metaRow('Payment Mode', esc(t.paymentMode || ''))}
        ${metaRow('UTR / Ref #', t.refNo ? `<span style="font-family:var(--font-m);">${esc(t.refNo)}</span>` : '')}
        ${metaRow('Tags', esc(t.tags || ''))}
        ${metaRow('Recurrence', t.recurrence && t.recurrence !== 'none' && t.recurrence !== 'None' ? esc(t.recurrence) : '')}
        ${metaRow('Reconciled', t.reconciled ? '<span style="color:var(--emerald);">✓ Verified with Statement</span>' : '<span style="color:var(--text-3);">Unreconciled</span>')}
        ${t.interlink?.sourceModule ? metaRow('Source Module', esc(`${t.interlink.sourceModule}${t.interlink.entityName ? ' · ' + t.interlink.entityName : ''}`)) : ''}
      </div>
      <div id="inspectReceiptsBox" style="padding:10px;border-radius:10px;background:var(--bg3);border:1px solid var(--border);font-size:12px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <span style="font-weight:600;color:var(--text-2);">🧾 Attached Receipts</span>
          <button type="button" id="inspectAttachRcptBtn" class="lm-btn lm-btn-secondary" style="padding:4px 10px;font-size:11px;">📎 Attach Receipt</button>
        </div>
        <div id="inspectReceiptsList" style="margin-top:8px;color:var(--text-3);font-size:11px;">Checking vault…</div>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:8px;padding-top:4px;">
        <button type="button" id="inspectToggleRecBtn" class="lm-btn lm-btn-secondary" style="flex:1;min-width:120px;">${t.reconciled ? 'Mark Unreconciled' : '✓ Mark Reconciled'}</button>
        <button type="button" id="inspectDupBtn" class="lm-btn lm-btn-secondary" style="flex:1;min-width:110px;">⧉ Duplicate</button>
        <button type="button" id="inspectEditBtn" class="lm-btn lm-btn-primary" style="flex:1;min-width:100px;">✏️ Edit</button>
        <button type="button" id="inspectSplitBtn" class="lm-btn lm-btn-secondary" style="flex:1;min-width:95px;">✂️ Split</button>
        <button type="button" id="inspectDelBtn" class="lm-btn lm-btn-secondary" style="color:var(--rose);border-color:rgba(244,63,94,0.35);">🗑️ Delete</button>
      </div>
    </div>`;

  showSimpleModal('Transaction Details', html);
  const closeSimple = () => {
    const ov = document.getElementById('simpleModalOverlay') || document.querySelector('.modal-overlay.show');
    if (ov) ov.querySelector('.modal-close')?.click?.();
  };

  setTimeout(() => {
    // Load attached receipts asynchronously
    (async () => {
      const listBox = document.getElementById('inspectReceiptsList');
      if (!listBox) return;
      if (!window.LM_ReceiptVault?.getReceiptsForTransaction) {
        listBox.textContent = 'Receipt Vault unavailable.';
        return;
      }
      const matches = await window.LM_ReceiptVault.getReceiptsForTransaction(t.id);
      if (!matches.length) {
        listBox.textContent = 'No receipt photo linked yet.';
        return;
      }
      const urls = await Promise.all(matches.map(r => window.LM_ReceiptVault.resolveReceiptUrl ? window.LM_ReceiptVault.resolveReceiptUrl(r) : (r.dataUrl || r.signedUrl || '')));
      listBox.innerHTML = `<div style="display:flex;gap:8px;flex-wrap:wrap;">${matches.map((r, i) => {
        const src = urls[i] || '';
        return src
          ? `<a href="${esc(src)}" target="_blank" rel="noopener" style="display:block;border:1px solid var(--border);border-radius:8px;overflow:hidden;"><img src="${esc(src)}" alt="Receipt" style="width:68px;height:68px;object-fit:cover;display:block;" /></a>`
          : `<span class="tx-badge-auto">🧾 ${esc(r.fileName || 'Receipt')}</span>`;
      }).join('')}</div>`;
    })();

    const attachBtn = document.getElementById('inspectAttachRcptBtn');
    if (attachBtn) {
      attachBtn.onclick = () => {
        if (!window.LM_ReceiptOCR?.openReceiptScannerModal) {
          showToast('Receipt scanner module not loaded', 'warning');
          return;
        }
        window.LM_ReceiptOCR.openReceiptScannerModal(async (data) => {
          if (data?.receiptId && window.LM_ReceiptVault?.linkReceiptToTransaction) {
            await window.LM_ReceiptVault.linkReceiptToTransaction(data.receiptId, t.id);
            t.hasReceipt = true;
            t.receiptId = data.receiptId;
            await put('transactions', t);
            renderAll();
            openInspectTransactionModal(t.id);
            showToast('🧾 Receipt attached to transaction', 'success');
          }
        });
      };
    }

    const recBtn = document.getElementById('inspectToggleRecBtn');
    if (recBtn) {
      recBtn.onclick = async () => {
        t.reconciled = !t.reconciled;
        t.modifiedAt = nowISO1();
        await put('transactions', t);
        closeSimple();
        renderAll();
        autoBackup();
        showToast(t.reconciled ? 'Marked reconciled' : 'Marked unreconciled', 'success');
      };
    }
    const dupBtn = document.getElementById('inspectDupBtn');
    if (dupBtn) {
      dupBtn.onclick = () => {
        closeSimple();
        openAddTransactionModal({
          type: normType,
          amount: t.amount,
          category: t.category,
          account: t.account,
          toAccount: t.toAccount,
          note: t.note,
          date: nowISO()
        });
      };
    }
    const editBtn = document.getElementById('inspectEditBtn');
    if (editBtn) editBtn.onclick = () => { closeSimple(); openEditTransactionModal(t.id); };
    const splitBtn = document.getElementById('inspectSplitBtn');
    if (splitBtn) splitBtn.onclick = () => { closeSimple(); if (typeof openSplitModal === 'function') openSplitModal(t.id); };
    const delBtn = document.getElementById('inspectDelBtn');
    if (delBtn) delBtn.onclick = () => { closeSimple(); handleDeleteTx(t.id); };
  }, 20);
}
window.openInspectTransactionModal = openInspectTransactionModal;

function _attachTxListDelegation(listEl) {
  if (!listEl || listEl._lmDelegated) return;
  listEl._lmDelegated = true;

  listEl.addEventListener('change', (e) => {
    const cb = e.target.closest('.tx-row-select');
    if (!cb) return;
    const id = cb.dataset.id;
    const st = window._lmTxLedgerState;
    if (!id || !st) return;
    if (cb.checked) st.selectedIds.add(id);
    else st.selectedIds.delete(id);
    const row = cb.closest('.tx-item');
    if (row) row.classList.toggle('tx-item-selected', cb.checked);
    _updateTxBulkBar();
  });

  listEl.addEventListener('click', (e) => {
    const delBtn = e.target.closest('.delTx');
    if (delBtn) {
      e.stopPropagation();
      handleDeleteTx(delBtn.dataset.id);
      return;
    }

    const editBtn = e.target.closest('.editTx');
    if (editBtn) {
      e.stopPropagation();
      openEditTransactionModal(editBtn.dataset.id);
      return;
    }

    const splitBtn = e.target.closest('.splitTx');
    if (splitBtn) {
      e.stopPropagation();
      openSplitModal(splitBtn.dataset.id);
      return;
    }

    const badge = e.target.closest('.tx-badge-interlink');
    if (badge) {
      e.stopPropagation();
      const target = badge.dataset.mod;
      if (target && typeof showPage === 'function') {
        showPage(target);
      }
      return;
    }

    if (e.target.closest('.tx-select-wrap')) return;

    const inspectEl = e.target.closest('.tx-left[data-inspect-id]');
    if (inspectEl) {
      const id = inspectEl.dataset.inspectId;
      if (window._lmTxLedgerState?.selectionMode) {
        const cb = inspectEl.closest('.tx-item')?.querySelector('.tx-row-select');
        if (cb) {
          cb.checked = !cb.checked;
          cb.dispatchEvent(new Event('change', { bubbles: true }));
        }
        return;
      }
      openInspectTransactionModal(id);
    }
  });
}

function _resetTxLedgerFilters() {
  const st = window._lmTxLedgerState;
  st.period = 'all';
  st.dateFrom = '';
  st.dateTo = '';
  st.category = 'all';
  st.sortBy = 'newest';
  st.visibleLimit = st.pageSize;
  window._lmTxQuickFilter = 'all';

  const periodEl = document.getElementById('txPeriodFilter');
  const accEl = document.getElementById('accountFilter');
  const catEl = document.getElementById('txCatFilter');
  const sortEl = document.getElementById('txSortSelect');
  const searchEl = document.getElementById('searchTx');
  const customRow = document.getElementById('txCustomDateRow');
  const clearBtn = document.getElementById('txSearchClearBtn');

  if (periodEl) periodEl.value = 'all';
  if (accEl) accEl.value = 'all';
  if (catEl) catEl.value = 'all';
  if (sortEl) sortEl.value = 'newest';
  if (searchEl) searchEl.value = '';
  if (customRow) customRow.style.display = 'none';
  if (clearBtn) clearBtn.style.display = 'none';
  document.querySelectorAll('.tx-quick-chip').forEach(c => c.classList.toggle('active', c.dataset.filter === 'all'));
  refreshRecentList(true);
}

function _initTxLedgerControls() {
  const st = window._lmTxLedgerState;
  if (st.initializedControls) return;
  const pageEl = document.getElementById('page-transactions');
  if (!pageEl) return;
  st.initializedControls = true;

  const periodEl = document.getElementById('txPeriodFilter');
  const customRow = document.getElementById('txCustomDateRow');
  const applyCustomBtn = document.getElementById('txApplyCustomDateBtn');
  const catEl = document.getElementById('txCatFilter');
  const sortEl = document.getElementById('txSortSelect');
  const bulkBtn = document.getElementById('txBulkToggleBtn');
  const clearBtn = document.getElementById('txSearchClearBtn');
  const resetBtn = document.getElementById('txResetFiltersBtn');
  const searchEl = document.getElementById('searchTx');

  if (periodEl) {
    periodEl.onchange = () => {
      st.period = periodEl.value || 'all';
      st.visibleLimit = st.pageSize;
      if (customRow) customRow.style.display = st.period === 'custom' ? 'flex' : 'none';
      if (st.period !== 'custom') refreshRecentList(true);
    };
  }
  if (applyCustomBtn) {
    applyCustomBtn.onclick = () => {
      st.dateFrom = document.getElementById('txDateFrom')?.value || '';
      st.dateTo = document.getElementById('txDateTo')?.value || '';
      st.visibleLimit = st.pageSize;
      refreshRecentList(true);
    };
  }
  if (catEl) {
    catEl.onchange = () => {
      st.category = catEl.value || 'all';
      st.visibleLimit = st.pageSize;
      refreshRecentList(true);
    };
  }
  if (sortEl) {
    sortEl.onchange = () => {
      st.sortBy = sortEl.value || 'newest';
      refreshRecentList(true);
    };
  }
  if (bulkBtn) {
    bulkBtn.onclick = () => {
      st.selectionMode = !st.selectionMode;
      if (!st.selectionMode) st.selectedIds.clear();
      _updateTxBulkBar();
      refreshRecentList(true);
    };
  }
  if (clearBtn && searchEl) {
    clearBtn.onclick = () => {
      searchEl.value = '';
      clearBtn.style.display = 'none';
      document.getElementById('searchSuggestions')?.classList.add('hidden');
      st.visibleLimit = st.pageSize;
      refreshRecentList(true);
      searchEl.focus();
    };
  }
  if (resetBtn) {
    resetBtn.onclick = _resetTxLedgerFilters;
  }

  // Bulk toolbar buttons
  document.getElementById('txBulkSelLoadedBtn')?.addEventListener('click', () => {
    (st.lastMatchedItems || []).forEach(t => st.selectedIds.add(t.id));
    _updateTxBulkBar();
    refreshRecentList(true);
  });
  document.getElementById('txBulkClearSelBtn')?.addEventListener('click', () => {
    st.selectedIds.clear();
    _updateTxBulkBar();
    refreshRecentList(true);
  });
  document.getElementById('txBulkReconcileBtn')?.addEventListener('click', async () => {
    const ids = Array.from(st.selectedIds);
    if (!ids.length) { showToast('Select at least one transaction', 'info'); return; }
    const count = await window.LM_TransactionService.bulkUpdate(ids, { reconciled: true });
    st.selectedIds.clear();
    renderAll();
    autoBackup();
    showToast(`✓ Marked ${count} transaction${count === 1 ? '' : 's'} as reconciled`, 'success');
  });
  document.getElementById('txBulkCategoryBtn')?.addEventListener('click', () => {
    const ids = Array.from(st.selectedIds);
    if (!ids.length) { showToast('Select at least one transaction', 'info'); return; }
    const cats = (state.dropdowns?.categories || ['Food', 'Groceries', 'Transport', 'Bills', 'Shopping', 'Other']);
    const esc = typeof escapeHtml === 'function' ? escapeHtml : (s => String(s == null ? '' : s));
    showSimpleModal('Set Category for ' + ids.length + ' Transactions', `
      <div style="display:flex;flex-direction:column;gap:12px;">
        <select id="lmBulkCatPick" class="form-input">${cats.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('')}</select>
        <button type="button" id="lmBulkCatSaveBtn" class="lm-btn lm-btn-primary">Apply Category</button>
      </div>
    `);
    setTimeout(() => {
      const btn = document.getElementById('lmBulkCatSaveBtn');
      if (btn) btn.onclick = async () => {
        const picked = document.getElementById('lmBulkCatPick')?.value;
        if (!picked) return;
        const count = await window.LM_TransactionService.bulkUpdate(ids, { category: picked });
        document.querySelector('.modal-overlay.show .modal-close')?.click();
        st.selectedIds.clear();
        renderAll();
        autoBackup();
        showToast(`Updated category to ${picked} for ${count} row(s)`, 'success');
      };
    }, 20);
  });
  document.getElementById('txBulkExportBtn')?.addEventListener('click', () => {
    const ids = st.selectedIds;
    const subset = ids.size > 0
      ? (state.transactions || []).filter(t => ids.has(t.id))
      : st.lastMatchedItems;
    exportTransactionsCSV(subset, ids.size > 0 ? 'transactions-selected' : 'transactions-filtered');
  });
  document.getElementById('txBulkDeleteBtn')?.addEventListener('click', async () => {
    const ids = Array.from(st.selectedIds);
    if (!ids.length) { showToast('Select at least one transaction', 'info'); return; }
    const okDel = window.LM_Dialog?.confirm
      ? await window.LM_Dialog.confirm(`Delete ${ids.length} selected transaction${ids.length === 1 ? '' : 's'}?`, { title: 'Delete Selected', confirmText: 'Delete All', danger: true })
      : confirm(`Delete ${ids.length} selected transaction${ids.length === 1 ? '' : 's'}?`);
    if (!okDel) return;
    const removed = await window.LM_TransactionService.bulkDelete(ids);
    state.transactions = (state.transactions || []).filter(t => !st.selectedIds.has(t.id));
    st.selectedIds.clear();
    renderAll();
    autoBackup();
    if (typeof window.showUndoToast === 'function' && removed.length) {
      window.showUndoToast(`Deleted ${removed.length} transactions`, async () => {
        for (const item of removed) {
          await put('transactions', item);
          state.transactions.push(item);
          if (window.LM_CloudSync?.removeTombstone) window.LM_CloudSync.removeTombstone('transactions', item.id);
        }
        window.LM_TransactionService?.invalidateIndex();
        renderAll();
        autoBackup();
        showToast(`Restored ${removed.length} transactions`, 'success');
      }, 6000);
    } else {
      showToast(`Deleted ${removed.length} transactions`, 'success');
    }
  });
}

function _renderTxSummaryStrip(summary, totalDatasetCount) {
  const stripEl = document.getElementById('txLedgerSummaryStrip');
  if (!stripEl) return;
  const esc = typeof escapeHtml === 'function' ? escapeHtml : (s => String(s == null ? '' : s));
  const net = summary.netCashflow || 0;
  const netCls = net >= 0 ? 'in' : 'out';
  const netSign = net >= 0 ? '+' : '−';
  stripEl.innerHTML = `
    <div class="tx-sum-pill">
      <span class="tx-sum-label">Matched Inflow</span>
      <span class="tx-sum-val in">+${esc(fmtINR(summary.totalIn || 0))}</span>
      <span class="tx-sum-sub">${summary.matchedCount.toLocaleString('en-IN')} matched</span>
    </div>
    <div class="tx-sum-pill">
      <span class="tx-sum-label">Matched Outflow</span>
      <span class="tx-sum-val out">−${esc(fmtINR(summary.totalOut || 0))}</span>
      <span class="tx-sum-sub">${summary.unreconciledCount.toLocaleString('en-IN')} unreconciled</span>
    </div>
    <div class="tx-sum-pill">
      <span class="tx-sum-label">Transfers</span>
      <span class="tx-sum-val transfer">⇄ ${esc(fmtINR(summary.totalTransfer || 0))}</span>
      <span class="tx-sum-sub">${totalDatasetCount.toLocaleString('en-IN')} total stored</span>
    </div>
    <div class="tx-sum-pill">
      <span class="tx-sum-label">Net Cashflow</span>
      <span class="tx-sum-val ${netCls}">${netSign}${esc(fmtINR(Math.abs(net)))}</span>
      <span class="tx-sum-sub">${net >= 0 ? 'Surplus' : 'Net Spend'}</span>
    </div>
  `;
}

function _renderTxLedgerFooter(loadedCount, matchedCount, totalDatasetCount, hasMore, listEl) {
  const footerEl = document.getElementById('txLedgerFooter');
  if (!footerEl) return;
  if (matchedCount === 0) {
    footerEl.innerHTML = `<span>0 of ${totalDatasetCount.toLocaleString('en-IN')} total transactions</span>`;
    return;
  }

  const remaining = Math.max(0, matchedCount - loadedCount);
  const nextStep = Math.min(window._lmTxLedgerState.pageSize || 50, remaining);
  footerEl.innerHTML = `
    <span>Showing <strong>${loadedCount.toLocaleString('en-IN')}</strong> of <strong>${matchedCount.toLocaleString('en-IN')}</strong> matched${matchedCount < totalDatasetCount ? ` (${totalDatasetCount.toLocaleString('en-IN')} total)` : ''}</span>
    <div class="tx-footer-actions">
      ${hasMore ? `<button type="button" id="txLoadMoreBtn" class="lm-btn lm-btn-secondary" style="padding:6px 12px;font-size:12px;">+ Load Next ${nextStep}</button>` : ''}
      ${remaining > nextStep ? `<button type="button" id="txLoadAllBtn" class="lm-btn lm-btn-secondary" style="padding:6px 10px;font-size:12px;">Load All (${matchedCount})</button>` : ''}
      ${loadedCount > 20 ? `<button type="button" id="txScrollTopBtn" class="lm-btn lm-btn-secondary" style="padding:6px 10px;font-size:12px;">↑ Top</button>` : ''}
    </div>
  `;

  const loadBtn = document.getElementById('txLoadMoreBtn');
  if (loadBtn) {
    loadBtn.onclick = () => {
      window._lmTxLedgerState.visibleLimit += (window._lmTxLedgerState.pageSize || 50);
      refreshRecentList(true);
    };
  }
  const loadAllBtn = document.getElementById('txLoadAllBtn');
  if (loadAllBtn) {
    loadAllBtn.onclick = () => {
      window._lmTxLedgerState.visibleLimit = matchedCount;
      refreshRecentList(true);
    };
  }
  const topBtn = document.getElementById('txScrollTopBtn');
  if (topBtn) {
    topBtn.onclick = () => {
      if (window._lmRecentListVirtual) window._lmRecentListVirtual.scrollToIndex(0);
      else if (listEl) listEl.scrollTo({ top: 0, behavior: 'smooth' });
    };
  }
}

function refreshRecentList(force = false) {
  const searchEl = document.getElementById('searchTx');
  const listEl   = document.getElementById('recentList');
  const accEl    = document.getElementById('accountFilter');
  const catEl    = document.getElementById('txCatFilter');
  const periodEl = document.getElementById('txPeriodFilter');
  const sortEl   = document.getElementById('txSortSelect');
  if (!listEl) return;

  // Defer DOM work if Transactions page is currently hidden and not forced
  const pageTxEl = document.getElementById('page-transactions');
  if (!force && pageTxEl && pageTxEl.style.display === 'none') {
    window._lmTxListDirty = true;
    return;
  }
  window._lmTxListDirty = false;

  _initTxLedgerControls();
  _attachTxListDelegation(listEl);

  const st = window._lmTxLedgerState;
  const allTxs = Array.isArray(state.transactions) ? state.transactions : [];

  // Adaptive default period on first visit with large dataset (>250 txs): keep initial view crisp
  if (!st.autoPeriodInitialized && allTxs.length > 250 && periodEl && periodEl.value === 'all' && !searchEl?.value) {
    st.autoPeriodInitialized = true;
    st.period = 'last_90';
    periodEl.value = 'last_90';
  } else {
    st.autoPeriodInitialized = true;
  }

  const q   = searchEl?.value?.toLowerCase?.()?.trim() || '';
  const acc = accEl?.value || 'all';
  const cat = catEl?.value || st.category || 'all';
  const sortBy = sortEl?.value || st.sortBy || 'newest';
  const period = periodEl?.value || st.period || 'all';
  st.period = period;
  st.category = cat;
  st.sortBy = sortBy;

  const clearBtn = document.getElementById('txSearchClearBtn');
  if (clearBtn) clearBtn.style.display = q ? 'flex' : 'none';

  const hasCustomFilter = Boolean(q || acc !== 'all' || cat !== 'all' || period !== 'all' || (window._lmTxQuickFilter && window._lmTxQuickFilter !== 'all'));
  const resetBtn = document.getElementById('txResetFiltersBtn');
  if (resetBtn) resetBtn.style.display = hasCustomFilter ? 'inline-flex' : 'none';

  // Auto-expand search across All History if user actively queries while narrowed by default window? No, keep explicit or fallback cleanly; allow TransactionService query
  let queryRes;
  if (window.LM_TransactionService && typeof window.LM_TransactionService.queryTransactions === 'function') {
    queryRes = window.LM_TransactionService.queryTransactions(allTxs, {
      query: q,
      account: acc,
      quickFilter: window._lmTxQuickFilter,
      category: cat,
      period,
      dateFrom: st.dateFrom,
      dateTo: st.dateTo,
      sortBy,
      limit: st.visibleLimit
    });
  } else {
    const sliced = allTxs.slice(0, st.visibleLimit);
    queryRes = {
      items: sliced,
      allMatchedCount: allTxs.length,
      totalDatasetCount: allTxs.length,
      summary: { totalIn: 0, totalOut: 0, totalTransfer: 0, netCashflow: 0, matchedCount: allTxs.length, unreconciledCount: 0 },
      groupStats: {},
      hasMore: sliced.length < allTxs.length
    };
  }

  const items = queryRes.items;
  st.lastMatchedItems = items;
  st.lastAllMatchedCount = queryRes.allMatchedCount;

  _renderTxSummaryStrip(queryRes.summary, queryRes.totalDatasetCount);
  _renderTxLedgerFooter(items.length, queryRes.allMatchedCount, queryRes.totalDatasetCount, queryRes.hasMore, listEl);
  _updateTxBulkBar();
  if (typeof window._renderRecurringQueueBanner === 'function') window._renderRecurringQueueBanner();

  if (items.length === 0) {
    if (window._lmRecentListVirtual) {
      window._lmRecentListVirtual.destroy();
      window._lmRecentListVirtual = null;
    }
    const hint = (period !== 'all' && allTxs.length > 0)
      ? `<div style="margin-top:8px;"><button type="button" class="lm-btn lm-btn-secondary" style="font-size:12px;" onclick="document.getElementById('txPeriodFilter').value='all';document.getElementById('txPeriodFilter').dispatchEvent(new Event('change'));">Switch to All History (${allTxs.length.toLocaleString('en-IN')} txs)</button></div>`
      : '';
    listEl.innerHTML = `<div class="tx-empty-msg">📋 No transactions match these filters${hint}</div>`;
    return;
  }

  const displayItems = window.LM_TransactionService?.buildDisplayItems
    ? window.LM_TransactionService.buildDisplayItems(items, queryRes.groupStats, sortBy)
    : items;

  const rowOpts = {
    selectionMode: st.selectionMode,
    selectedIds: st.selectedIds
  };

    // Virtualized scrolling for lists (> 20 display items) with heterogeneous row heights
    const _highlightRecentTx = () => {
      const hid = typeof window !== 'undefined' ? window._lmLastHighlightedTxId : null;
      if (!hid || !listEl) return;
      window._lmLastHighlightedTxId = null;
      const safeId = (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') ? CSS.escape(String(hid)) : String(hid).replace(/"/g, '\\"');
      const rowEl = listEl.querySelector('.tx-item[data-id="' + safeId + '"]');
      if (rowEl) {
        rowEl.classList.remove('lm-tx-flash');
        void rowEl.offsetWidth;
        rowEl.classList.add('lm-tx-flash');
        setTimeout(() => rowEl.classList.remove('lm-tx-flash'), 1450);
      }
    };
  if (window.LM_VirtualList && displayItems.length > 20) {
    if (listEl && listEl.style) {
      listEl.style.overflowAnchor = 'none';
      listEl.style.scrollBehavior = 'auto';
    }

    if (window._lmRecentListVirtual && window._lmRecentListVirtual.container === listEl) {
      window._lmRecentListVirtual.onEndReached = null;
      window._lmRecentListVirtual.getItemHeight = (item) => item._isDateHeader ? 32 : 64;
      window._lmRecentListVirtual.renderItem = (item) => {
        if (item._isDateHeader) {
          return window.LM_TransactionService?.buildDateHeaderNode
            ? window.LM_TransactionService.buildDateHeaderNode(item)
            : `<div class="tx-date-separator"><span class="tx-date-badge">${item.label}</span></div>`;
        }
        return window.LM_TransactionService ? window.LM_TransactionService.buildRowHTML(item, q, rowOpts) : '';
      };
      window._lmRecentListVirtual.updateItems(displayItems);
    } else {
      if (window._lmRecentListVirtual) window._lmRecentListVirtual.destroy();
      window._lmRecentListVirtual = new window.LM_VirtualList({
        container: listEl,
        items: displayItems,
        itemHeight: 64,
        getItemHeight: (item) => item._isDateHeader ? 32 : 64,
        overscan: 6,
        renderItem: (item) => {
          if (item._isDateHeader) {
            return window.LM_TransactionService?.buildDateHeaderNode
              ? window.LM_TransactionService.buildDateHeaderNode(item)
              : `<div class="tx-date-separator"><span class="tx-date-badge">${item.label}</span></div>`;
          }
          if (window.LM_TransactionService) {
            return window.LM_TransactionService.buildRowHTML(item, q, rowOpts);
          }
          return '';
        }
      });
    }
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(_highlightRecentTx);
    return;
  }

  if (window._lmRecentListVirtual) {
    window._lmRecentListVirtual.destroy();
    window._lmRecentListVirtual = null;
  }
  listEl.innerHTML = '';
  const frag = document.createDocumentFragment();
  displayItems.forEach(item => {
    if (item._isDateHeader) {
      if (window.LM_TransactionService?.buildDateHeaderNode) {
        frag.appendChild(window.LM_TransactionService.buildDateHeaderNode(item));
      } else {
        const sep = document.createElement('div');
        sep.className = 'tx-date-separator';
        sep.innerHTML = `<span class="tx-date-badge">${item.label}</span>`;
        frag.appendChild(sep);
      }
    } else if (window.LM_TransactionService) {
      const rowHTML = window.LM_TransactionService.buildRowHTML(item, q, rowOpts);
      const temp = document.createElement('div');
      temp.innerHTML = rowHTML;
      frag.appendChild(temp.firstElementChild || temp);
    }
  });
  listEl.appendChild(frag);
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(_highlightRecentTx);
}
if (typeof window !== 'undefined') window.refreshRecentList = refreshRecentList;
function openEditTransactionModal(id) {
  const t = state.transactions.find(x => x.id === id);
  if (!t) return;

  // Use dynamic recurrences from state if available, else fallback
  const recurrences = (state.dropdowns.recurrences && state.dropdowns.recurrences.length)
    ? state.dropdowns.recurrences
    : ['None','daily','weekly','monthly','yearly'];

  const modalHTML = `
    <div class="modal-overlay" id="editTxOverlay">
      <div class="modal" style="max-width:600px;">
        <div class="modal-header">
          <h3 class="modal-title text-lg font-semibold flex items-center gap-2">✏️ Edit Transaction</h3>
          <button id="editCloseBtn" class="modal-close text-2xl leading-none">×</button>
        </div>
        <div class="modal-body">
          <form id="editTxForm" class="space-y-4">
            <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label class="form-label">Date</label>
                <input id="tx_date" type="date" value="${t.date}" class="form-input" required />
              </div>
              <div>
                <label class="form-label">Type</label>
                <select id="tx_type" class="form-input">
                  <option value="out" ${t.type === 'out' ? 'selected' : ''}>💸 Expense</option>
                  <option value="in"  ${t.type === 'in'  ? 'selected' : ''}>💰 Income</option>
                  <option value="transfer" ${t.type === 'transfer' ? 'selected' : ''}>🔄 Transfer</option>
                </select>
              </div>
              <div>
                <label class="form-label">Amount</label>
                <input id="tx_amount" type="number" step="0.01" min="0.01"
                  value="${t.amount}"
                  class="form-input"
                  placeholder="0.00" required />
              </div>
              <div>
                <label class="form-label">Account</label>
                <select id="tx_account" class="form-input">
                  ${(() => {
                    const opts = Array.from(new Set([t.account].concat(state.dropdowns.accounts || []))).filter(Boolean);
                    return opts.map(a => `<option value="${escapeHtml(a)}" ${a === t.account ? 'selected' : ''}>${escapeHtml(a)}</option>`).join('');
                  })()}
                </select>
              </div>
              <div id="tx_toAccount_wrap" style="display:${t.type === 'transfer' ? 'block' : 'none'};">
                <label class="form-label">To Account (Destination)</label>
                <select id="tx_toAccount" class="form-input">
                  ${(() => {
                    const curTo = t.toAccount || t.transferTo || '';
                    const opts = Array.from(new Set([curTo].concat(state.dropdowns.accounts || []))).filter(Boolean);
                    return '<option value="">— Select destination —</option>' + opts.map(a => `<option value="${escapeHtml(a)}" ${a === curTo ? 'selected' : ''}>${escapeHtml(a)}</option>`).join('');
                  })()}
                </select>
              </div>
              <div>
                <label class="form-label">Category</label>
                <select id="tx_category" class="form-input">
                  ${(() => {
                    const opts = Array.from(new Set([t.category].concat(state.dropdowns.categories || []))).filter(Boolean);
                    return opts.map(c => `<option value="${escapeHtml(c)}" ${c === t.category ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('');
                  })()}
                </select>
              </div>
              <div>
                <label class="form-label">Recurrence</label>
                <select id="tx_recurrence" class="form-input">
                  ${recurrences.map(r => {
                    const val = r.toLowerCase();
                    const sel = (t.recurrence || 'none') === val ? 'selected' : '';
                    return `<option value="${escapeHtml(val)}" ${sel}>${escapeHtml(r)}</option>`;
                  }).join('')}
                </select>
              </div>
            </div>
            <div>
              <label class="form-label">Note</label>
              <input id="tx_note"
                value="${escapeHtml(t.note || '')}"
                class="form-input"
                placeholder="Optional note" />
            </div>
            <div class="flex flex-col sm:flex-row gap-3 pt-4 border-t border-[var(--border)]">
              <button type="submit" class="btn-submit flex-1">💾 Update</button>
              <button type="button" id="editCancelBtn" class="btn-secondary flex-1">Cancel</button>
            </div>
          </form>
        </div>
      </div>
    </div>
  `;

  const modals = document.getElementById('modals');
  modals.innerHTML = modalHTML;

  // Show the overlay
  setTimeout(() => {
    const overlay = document.getElementById('editTxOverlay');
    if (overlay) overlay.classList.add('show');
  }, 10);

  const closeModal = () => {
    const overlay = document.getElementById('editTxOverlay');
    if (overlay) {
      overlay.classList.remove('show');
      setTimeout(() => overlay.remove(), 300);
    }
  };

  // Close events
  document.getElementById('editCloseBtn').onclick = closeModal;
  document.getElementById('editCancelBtn').onclick = closeModal;
  document.getElementById('editTxOverlay').onclick = (e) => {
    if (e.target.id === 'editTxOverlay') closeModal();
  };
  document.getElementById('tx_type').onchange = function () {
    const w = document.getElementById('tx_toAccount_wrap');
    if (w) w.style.display = this.value === 'transfer' ? 'block' : 'none';
  };

  // Submit handler
  document.getElementById('editTxForm').onsubmit = async (e) => {
    e.preventDefault();
    t.date = document.getElementById('tx_date').value;
    t.type = document.getElementById('tx_type').value;
    t.amount = Number(document.getElementById('tx_amount').value || 0);
    t.account = document.getElementById('tx_account').value;
    if (t.type === 'transfer') {
      t.toAccount = document.getElementById('tx_toAccount')?.value || 'Bank';
    } else {
      delete t.toAccount;
    }
    t.category = document.getElementById('tx_category').value;
    t.recurrence = document.getElementById('tx_recurrence').value;
    t.note = document.getElementById('tx_note').value || '';
    t.modifiedAt = nowISO1();
    t.Modified = t.modifiedAt;

    if (t.note && t.category && window.LM_CategoryRules?.learnFromTransaction) {
      try { window.LM_CategoryRules.learnFromTransaction(t.note, t.category, t.type); } catch (_) {}
    }

    try {
      await put('transactions', t);
      if (typeof window !== 'undefined') window._lmLastHighlightedTxId = t.id;
      renderAll();
      closeModal();
      autoBackup();
      showToast('Transaction updated!', 'success');
    } catch (e) {
      showToast('Failed to update transaction', 'error');
    }
  };
}
// ----------------------------
// --- Toast Notification Utility ---
// ----------------------------
const toastQueue = []; // Queue for pending toasts
let activeToasts = 0;  // Count active toasts
const MAX_TOASTS = 2;  //  Max toasts visible at a time

function showToast(message, type = 'info', duration = 3000) {
  if (window.LMToast && typeof window.LMToast.show === 'function') {
    return window.LMToast.show(message, type, duration);
  }
  /* Ensure container exists */
  let container = document.getElementById('toastContainer');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toastContainer';
    document.body.appendChild(container);
  }

  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.innerHTML = `<span>${message}</span>`;

  container.appendChild(toast);

  /* Animate in */
  requestAnimationFrame(() => toast.classList.add('show'));

  /* Auto-remove */
  const remove = () => {
    toast.classList.add('toast-out');
    setTimeout(() => { if (toast.parentNode) toast.parentNode.removeChild(toast); }, 250);
  };
  const timer = setTimeout(remove, duration);
  toast.addEventListener('click', () => { clearTimeout(timer); remove(); });
}
function processToastQueue() {} /* no-op – kept for backward compat */

// ----------------------------
// Transaction modals
// ----------------------------
function openAddTransactionModal(prefill = {}) {
  const id = uid('tx');
  const today = prefill.date || nowISO();

  // Auto-apply default template when opening with no explicit prefill
  const hasPrefill = !!(prefill.type || prefill.amount || prefill.category);
  if (!hasPrefill) {
    const defTplId = state.settings?.defaultTemplateId;
    if (defTplId) {
      const defTpl = (state.tx_templates || []).find(t => Number(t.id) === Number(defTplId));
      if (defTpl) {
        prefill.type      = defTpl.type;
        prefill.amount    = defTpl.amount;
        prefill.category  = defTpl.category;
        prefill.account   = defTpl.account;
        prefill.note      = defTpl.note || '';
      }
    }
  }

  // Apply dropdown defaults when not prefilling
  const defAcct = getDropdownDefault('accounts');
  const defCat  = getDropdownDefault('categories');
  const defRecur = getDropdownDefault('recurrences');
  prefill.account    = prefill.account    || defAcct || 'Cash';
  prefill.category   = prefill.category   || defCat  || 'Food';
  prefill.recurrence = prefill.recurrence || defRecur || 'None';

  ensureDropdownKey('recurrences');
  const recurrences = state.dropdowns.recurrences || ['None','Daily','Weekly','Monthly','Yearly'];
  const accounts    = state.dropdowns.accounts    || ['Cash'];
  const categories  = state.dropdowns.categories  || ['Food','Other'];
  const templates   = state.tx_templates || [];

  // Quick-amount chips
  const amtChips = [100, 500, 1000, 2000, 5000, 10000];

  // Category icon map
  const CAT_ICONS = {
    food:'🍔', groceries:'🛒', transport:'🚗', travel:'✈️',
    entertainment:'🎬', shopping:'🛍️', bills:'💡', health:'🏥',
    salary:'💼', rent:'🏠', education:'📚', finance:'📈', other:'📌'
  };
  const getCatIcon = c => CAT_ICONS[c?.toLowerCase()] || '📌';

  const modalHTML = `
    <div class="modal-overlay atx-focus-overlay" id="addTxOverlay">
      <div class="modal atx-modal">
        <div class="modal-header">
          <div style="display:flex;align-items:center;gap:8px;">
            <button type="button" id="cancelTx" class="atx-header-btn" aria-label="Back" title="Close (Esc)">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5"/><path d="M12 19l-7-7 7-7"/></svg>
            </button>
            <div class="modal-title" style="font-size:16px;">Add Transaction</div>
          </div>
          <button type="button" id="atxHeaderSaveBtn" class="atx-header-btn" aria-label="Save Transaction" title="Save Transaction">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>
          </button>
        </div>
        <div class="modal-body">
          <form id="txForm" autocomplete="off">

            <!-- TYPE TOGGLE -->
            <div class="atx-type-toggle" id="atxTypeToggle">
              <button type="button" class="atx-type-btn expense ${(!prefill.type || prefill.type==='out') ? 'active' : ''}" data-val="out">Expense</button>
              <button type="button" class="atx-type-btn income ${prefill.type==='in' ? 'active' : ''}" data-val="in">Income</button>
              <button type="button" class="atx-type-btn transfer ${prefill.type==='transfer' ? 'active' : ''}" data-val="transfer">Transfer</button>
            </div>
            <input type="hidden" id="tx_type" value="${prefill.type || 'out'}">

            <!-- AMOUNT + MULTI-CURRENCY -->
            <div class="atx-amount-wrap" style="display:flex;align-items:center;gap:6px;">
              <select id="tx_currency" aria-label="Currency" style="background:var(--bg3);border:1px solid var(--border);border-radius:10px;padding:6px 8px;color:var(--lm-cobalt,#0f5ce8);font-weight:700;font-size:12px;cursor:pointer;">
                <option value="INR" selected>₹ INR</option>
                <option value="USD">$ USD</option>
                <option value="EUR">€ EUR</option>
                <option value="GBP">£ GBP</option>
                <option value="AED">د.إ AED</option>
                <option value="SGD">S$ SGD</option>
              </select>
              <input id="tx_amount" type="number" step="0.01" min="0.01" inputmode="decimal"
                     class="atx-amount-input" placeholder="0.00"
                     value="${prefill.amount || ''}" required autofocus style="flex:1;" />
              <button type="button" class="atx-chip" title="Voice Entry" aria-label="Voice Entry" style="flex-shrink:0;padding:7px 10px;" onclick="document.getElementById('voiceTxBtn')?.click()">🎙️</button>
            </div>
            <div id="atxFxPreview" style="display:none;font-size:11px;color:var(--lm-cobalt,#0f5ce8);margin:-4px 0 8px;font-family:var(--font-m);"></div>

            <!-- Quick chips -->
            <div class="atx-chips">
              ${amtChips.map(v => `<button type="button" class="atx-chip" data-amt="${v}">+${v >= 1000 ? (v/1000)+'k' : v}</button>`).join('')}
              <button type="button" class="atx-chip atx-chip-op" data-op="double" title="Multiply amount by 2">×2</button>
              <button type="button" class="atx-chip atx-chip-op" data-op="half" title="Divide amount by 2">÷2</button>
              <button type="button" class="atx-chip atx-chip-clear" id="atxClearAmt">✕ Clear</button>
            </div>

            <!-- CATEGORY PICKER CARD -->
            <div class="atx-picker-card">
              <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">
                <label class="form-label" style="margin:0;">Category
                  ${defCat ? `<span class="dd-default-badge" style="margin-left:4px;">DEFAULT</span>` : ''}
                </label>
                <span id="atxSelectedCatText" style="font-size:12.5px;font-weight:700;color:var(--lm-cobalt,#0f5ce8);">${getCatIcon(prefill.category)} ${escapeHtml(prefill.category)} ›</span>
              </div>
              <div class="atx-cat-grid" id="atxCatGrid">
                ${categories.map(c => `
                  <button type="button" class="atx-cat-chip ${c === prefill.category ? 'active' : ''}" data-cat="${c}">
                    <span>${getCatIcon(c)}</span>
                    <span class="atx-cat-label">${c}</span>
                  </button>`).join('')}
              </div>
              <input type="hidden" id="tx_category" value="${prefill.category}">
            </div>

            <!-- DATE + ACCOUNT + TEMPLATE CARD -->
            <div class="atx-picker-card">
              <div class="atx-row">
                <div class="atx-field">
                  <label class="form-label">Date</label>
                  <input id="tx_date" type="date" value="${today}" class="form-input" required />
                </div>
                <div class="atx-field">
                  <label class="form-label">Account
                    ${defAcct ? `<span class="dd-default-badge" style="margin-left:4px;">DEFAULT</span>` : ''}
                  </label>
                  <select id="tx_account" class="form-input">
                    ${accounts.map(a => `<option value="${escapeHtml(a)}" ${a === prefill.account ? 'selected' : ''}>${escapeHtml(a)}</option>`).join('')}
                  </select>
                </div>
              </div>
              <div id="atxToAccountWrap" class="atx-field" style="display:${prefill.type === 'transfer' ? 'block' : 'none'};margin-top:10px;">
                <label class="form-label">To Account (Destination)</label>
                <select id="tx_toAccount" class="form-input">
                  ${accounts.map((a, idx) => `<option value="${escapeHtml(a)}" ${a === (prefill.toAccount || accounts[idx > 0 ? 1 : 0]) ? 'selected' : ''}>${escapeHtml(a)}</option>`).join('')}
                </select>
              </div>
              ${templates.length ? `
              <div class="atx-tpl-select-wrap" style="margin-top:10px;margin-bottom:0;">
                <label>📋 Quick Template</label>
                <select class="atx-tpl-select" id="atxTplSelect" onchange="if(this.value) applyTplToForm(Number(this.value))">
                  <option value="">— select to apply —</option>
                  ${templates.map(t => `<option value="${t.id}">${t.type==='in'?'📈':'💸'} ${t.name}${Number(t.id)===Number(state.settings?.defaultTemplateId)?' ⭐':''}</option>`).join('')}
                </select>
              </div>` : ''}
            </div>

            <!-- NOTES & RECURRENCE CARD -->
            <div class="atx-picker-card">
              <div class="atx-row">
                <div class="atx-field">
                  <label class="form-label">Notes (Optional)</label>
                  <div class="atx-note-wrap">
                    <input id="tx_note" class="form-input" placeholder="What was this for?"
                           value="${escapeHtml(prefill.note || '')}" />
                    <button type="button" class="atx-voice-btn" id="atxInlineVoiceBtn" title="Voice input (say amount &amp; note)" aria-label="Voice input">🎙️</button>
                  </div>
                </div>
                <div class="atx-field">
                  <label class="form-label">Recurrence</label>
                  <select id="tx_recurrence" class="form-input">
                    ${recurrences.map(r => {
                      const val = r.toLowerCase();
                      return `<option value="${val}" ${val === (prefill.recurrence||'none').toLowerCase() ? 'selected' : ''}>${r}</option>`;
                    }).join('')}
                  </select>
                </div>
              </div>
            </div>

            <!-- SAVE CTA -->
            <button type="submit" class="btn-submit atx-save-cta">
              Save Transaction
            </button>
          </form>
        </div>
      </div>
    </div>
  `;

  const modals = document.getElementById('modals');
  modals.innerHTML = modalHTML;

  // Show the overlay by adding the 'show' class
  setTimeout(() => {
    const overlay = document.getElementById('addTxOverlay');
    if (overlay) overlay.classList.add('show');
    if (window.LM_SmartQuickAdd && typeof window.LM_SmartQuickAdd.injectQuickAddBar === 'function') {
      try { window.LM_SmartQuickAdd.injectQuickAddBar(); } catch(e) {}
    }
  }, 10);

  const closeModal = () => {
    const overlay = document.getElementById('addTxOverlay');
    if (overlay) {
      overlay.classList.remove('show');
      setTimeout(() => overlay.remove(), 300);
    }
  };

  const hdrSaveBtn = document.getElementById('atxHeaderSaveBtn');
  if (hdrSaveBtn) hdrSaveBtn.onclick = () => document.getElementById('txForm')?.requestSubmit();
  document.getElementById('cancelTx').onclick = closeModal;
  document.getElementById('addTxOverlay').onclick = (e) => {
    if (e.target.id === 'addTxOverlay') closeModal();
  };

  // Keyboard: Esc to close
  const _escHandler = (e) => { if (e.key === 'Escape') { closeModal(); document.removeEventListener('keydown', _escHandler); } };
  document.addEventListener('keydown', _escHandler);

  // Type toggle
  document.querySelectorAll('.atx-type-btn').forEach(btn => {
    btn.onclick = () => {
      try { window.LM_Haptic?.selection?.(); } catch (_) {}
      document.querySelectorAll('.atx-type-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById('tx_type').value = btn.dataset.val;
      const toWrap = document.getElementById('atxToAccountWrap');
      if (toWrap) toWrap.style.display = btn.dataset.val === 'transfer' ? 'block' : 'none';
    };
  });

  // Live CategoryRules suggestion as user types note
  const noteInputEl = document.getElementById('tx_note');
  let _catManuallyPicked = !!prefill.category;
  if (noteInputEl) {
    noteInputEl.addEventListener('blur', () => {
      if (_catManuallyPicked || !window.LM_CategoryRules?.suggestCategory) return;
      const suggested = window.LM_CategoryRules.suggestCategory(noteInputEl.value, document.getElementById('tx_type')?.value || 'out');
      if (suggested && suggested !== 'Other') {
        const matchChip = Array.from(document.querySelectorAll('.atx-cat-chip')).find(c =>
          (c.dataset.cat || '').toLowerCase() === suggested.toLowerCase() || suggested.toLowerCase().includes((c.dataset.cat || '').toLowerCase())
        );
        if (matchChip) {
          document.querySelectorAll('.atx-cat-chip').forEach(c => c.classList.remove('active'));
          matchChip.classList.add('active');
          document.getElementById('tx_category').value = matchChip.dataset.cat;
        }
      }
    });
  }

  // Quick-amount & multiplier chips
  document.querySelectorAll('.atx-chip[data-amt]').forEach(chip => {
    chip.onclick = () => {
      try { window.LM_Haptic?.selection?.(); } catch (_) {}
      const inp = document.getElementById('tx_amount');
      inp.value = (parseFloat(inp.value) || 0) + parseFloat(chip.dataset.amt);
    };
  });
  document.querySelectorAll('.atx-chip[data-op]').forEach(chip => {
    chip.onclick = () => {
      try { window.LM_Haptic?.selection?.(); } catch (_) {}
      const inp = document.getElementById('tx_amount');
      const cur = parseFloat(inp?.value);
      if (!inp || !isFinite(cur) || cur <= 0) return;
      const next = chip.dataset.op === 'double' ? cur * 2 : cur / 2;
      inp.value = Number(next.toFixed(2));
    };
  });
  const clearBtn = document.getElementById('atxClearAmt');
  if (clearBtn) clearBtn.onclick = () => {
    try { window.LM_Haptic?.selection?.(); } catch (_) {}
    document.getElementById('tx_amount').value = '';
  };
  const inlineVoiceBtn = document.getElementById('atxInlineVoiceBtn');
  if (inlineVoiceBtn) {
    inlineVoiceBtn.onclick = () => {
      try { window.LM_Haptic?.selection?.(); } catch (_) {}
      if (typeof voiceAddTransaction === 'function') voiceAddTransaction({ inPlace: true });
    };
  }

  // Category grid
  document.querySelectorAll('.atx-cat-chip').forEach(chip => {
    chip.onclick = () => {
      try { window.LM_Haptic?.selection?.(); } catch (_) {}
      _catManuallyPicked = true;
      document.querySelectorAll('.atx-cat-chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      document.getElementById('tx_category').value = chip.dataset.cat;
      const selLbl = document.getElementById('atxSelectedCatText');
      if (selLbl) selLbl.textContent = `${getCatIcon(chip.dataset.cat)} ${chip.dataset.cat} ›`;
    };
  });

  // Currency FX live preview
  const _fxConvertToINR = (amt, cur) => {
    if (!cur || cur === 'INR' || !amt) return { inr: amt, rate: 1 };
    if (window.LM_FX && typeof window.LM_FX.convert === 'function') {
      try {
        const res = window.LM_FX.convert(amt, cur, 'INR');
        const val = typeof res === 'number' ? res : Number(res?.converted || res?.amount || 0);
        if (val > 0) return { inr: Number(val.toFixed(2)), rate: Number((val / amt).toFixed(4)) };
      } catch (e) {}
    }
    const fallbackRates = { USD: 85, EUR: 90, GBP: 108, AED: 23.1, SGD: 63.5 };
    const rate = fallbackRates[cur] || 1;
    return { inr: Number((amt * rate).toFixed(2)), rate };
  };
  const _updateFxPreview = () => {
    const cur = document.getElementById('tx_currency')?.value || 'INR';
    const rawAmt = parseFloat(document.getElementById('tx_amount')?.value || 0);
    const prevEl = document.getElementById('atxFxPreview');
    if (!prevEl) return;
    if (cur === 'INR' || !rawAmt || rawAmt <= 0) {
      prevEl.style.display = 'none';
      return;
    }
    const conv = _fxConvertToINR(rawAmt, cur);
    prevEl.style.display = 'block';
    prevEl.textContent = `💱 Converted to Ledger Base: ${fmtINR(conv.inr)} (1 ${cur} ≈ ₹${conv.rate})`;
  };
  document.getElementById('tx_currency')?.addEventListener('change', _updateFxPreview);
  document.getElementById('tx_amount')?.addEventListener('input', _updateFxPreview);

  document.getElementById('txForm').onsubmit = async (e) => {
    e.preventDefault();
    const rawAmount = Number(document.getElementById('tx_amount').value || 0);
    if (!rawAmount || rawAmount <= 0) {
      document.getElementById('tx_amount').classList.add('input-error');
      showToast('Enter a valid amount', 'error');
      return;
    }
    const selCurrency = document.getElementById('tx_currency')?.value || 'INR';
    const fxConv = _fxConvertToINR(rawAmount, selCurrency);
    const amount = selCurrency === 'INR' ? rawAmount : fxConv.inr;
    const txTypeVal = document.getElementById('tx_type').value;
    const txObj = {
      id,
      date: document.getElementById('tx_date').value,
      type: txTypeVal,
      amount,
      currency:   selCurrency,
      originalAmount: selCurrency !== 'INR' ? rawAmount : undefined,
      fxRate:     selCurrency !== 'INR' ? fxConv.rate : undefined,
      receiptId:  prefill.receiptId || undefined,
      hasReceipt: Boolean(prefill.receiptId),
      account:    document.getElementById('tx_account').value,
      toAccount:  txTypeVal === 'transfer' ? (document.getElementById('tx_toAccount')?.value || '') : undefined,
      category:   document.getElementById('tx_category').value,
      recurrence: document.getElementById('tx_recurrence').value,
      note:       document.getElementById('tx_note').value.trim() || '',
      createdAt:  nowISO1()
    };

    if (txObj.note && txObj.category && window.LM_CategoryRules?.learnFromTransaction) {
      try { window.LM_CategoryRules.learnFromTransaction(txObj.note, txObj.category, txObj.type); } catch (_) {}
    }

    // If recurring, also add to recurringTransactions store
    if (txObj.recurrence && txObj.recurrence !== 'none') {
      await put('recurringTransactions', { ...txObj, id: uid('rec'), originalTxId: txObj.id });
    }

    // Interlink credit card swipe/purchase if an expense is charged to a Credit Card account
    if (txObj.type === 'out' && window.LM_CreditCardsService && typeof window.LM_CreditCardsService.getAllCards === 'function') {
      try {
        const cards = window.LM_CreditCardsService.getAllCards();
        const accLower = (txObj.account || '').toLowerCase().trim();
        const matchedCard = cards.find(c => {
          if (txObj.cardId && String(c.id) === String(txObj.cardId)) return true;
          const cardName = (c.card_name || c.name || '').toLowerCase().trim();
          const bankName = (c.bank_name || '').toLowerCase().trim();
          const fullName = ((bankName ? bankName + ' ' : '') + cardName).trim();
          if (fullName && accLower === fullName) return true;
          if (cardName && accLower === cardName) return true;
          if (cardName && accLower.includes(cardName)) return true;
          return false;
        }) || (cards.filter(c => c.bank_name && accLower.includes(c.bank_name.toLowerCase().trim())).length === 1
          ? cards.find(c => c.bank_name && accLower.includes(c.bank_name.toLowerCase().trim()))
          : null);
        if (matchedCard) {
          const cardTitle = ((matchedCard.bank_name ? matchedCard.bank_name + ' ' : '') + (matchedCard.card_name || matchedCard.name || 'Card')).trim();
          txObj.cardId = matchedCard.id;
          txObj.interlink = {
            sourceModule: 'credit_cards',
            sourceId: matchedCard.id,
            refType: window.LM_InterlinkEngine?.REF_TYPES?.CARD_SWIPE || 'card_swipe_purchase',
            entityName: cardTitle,
            subDetails: { account: txObj.account },
            timestamp: new Date().toISOString()
          };
          if (typeof window.LM_CreditCardsService.recordCardSwipe === 'function') {
            await window.LM_CreditCardsService.recordCardSwipe(matchedCard.id, txObj.amount, { billed: false });
          } else {
            const newDue = (Number(matchedCard.current_due) || 0) + Number(txObj.amount || 0);
            const newAvail = Math.max(0, (Number(matchedCard.credit_limit) || 0) - newDue);
            await window.LM_CreditCardsService.updateCard(matchedCard.id, {
              current_due: newDue,
              available_limit: newAvail
            });
          }
        }
      } catch (ccErr) {
        console.warn('[LM] Credit card swipe interlink error:', ccErr);
      }
    }

    try {
      const scrollPos = window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0;
      const _navEpoch = window._lmNavEpoch || 0;
      const _lmUid = window.LM_Auth?.getCurrentUserId() || 'default';
      const _activePage = localStorage.getItem(`lm_u_${_lmUid}_lastPage`) || localStorage.getItem('ledgerMate_lastPage') || 'dashboard';

      await put('transactions', txObj);
      state.transactions.push(txObj);
      if (typeof window !== 'undefined') window._lmLastHighlightedTxId = txObj.id;
      if (txObj.receiptId && window.LM_ReceiptVault?.linkReceiptToTransaction) {
        try { await window.LM_ReceiptVault.linkReceiptToTransaction(txObj.receiptId, txObj.id); } catch (_) {}
      }

      // Close modal safely
      if (typeof closeModal === 'function') {
        try { closeModal('addTxOverlay'); } catch(e) {}
      }
      const overlay = document.getElementById('addTxOverlay');
      if (overlay) {
        overlay.classList.remove('show');
        setTimeout(() => overlay.remove(), 250);
      }

      // Targeted refresh — only render dashboard items if user is on dashboard
      if (_activePage === 'dashboard') {
        try { renderKPIs(); } catch(e) {}
        try { renderBudgetOverview(); } catch(e) {}
        try { renderHeatmap(); } catch(e) {}
      }
      // Always refresh recent transaction list if DOM is present
      try { refreshRecentList(); } catch(e) {}

      autoBackup();
      const amtStr = fmtINR(amount);
      showToast(`${txObj.type === 'in' ? '💰 Income' : '💸 Expense'} ${amtStr} saved`, 'success');

      // Preserve active screen & exact scroll position
      const activeEl = document.getElementById('page-' + _activePage);
      if (activeEl && activeEl.style.display === 'none') {
        document.querySelectorAll('[id^="page-"]').forEach(p => p.style.display = 'none');
        activeEl.style.display = 'block';
      }
      if (scrollPos > 0) {
        const restore = () => { if ((window._lmNavEpoch || 0) === _navEpoch) window.scrollTo({ top: scrollPos, behavior: 'instant' }); };
        requestAnimationFrame(restore);
        setTimeout(restore, 50);
        setTimeout(restore, 150);
      }
    } catch (err) {
      console.error('[AddTransaction] Error:', err);
      showToast('Failed to save transaction', 'error');
    }
  };
}


// ----------------------------
// Dropdown Manager
// ----------------------------

// ...existing code...
let dropdownManagerMinimized = true;
let recentTxMinimized = false;
let dashboardsMinimized = true; 

// ----------------------------
// Budgets & Alerts
// ----------------------------
async function setBudgetForMonth(category, month, limit, threshold=0.8){
  const b = { id: uid('budget'), category, month, limit:Number(limit), alertThreshold:threshold };
  await put('budgets', b); state.budgets.push(b); renderAll(); autoBackup();
}

async function checkBudgetAlerts() {
  try {
    // 1️⃣ Load budgets & transactions from DB
    const budgets = await getAll('budgets') || [];
    const transactions = await getAll('transactions') || [];
    const today = new Date();
    const DAYS_BEFORE_END_ALERT = 2; // configurable

    const triggeredAlerts = [];

    for (let budget of budgets) {
      if (!budget || typeof budget !== 'object') continue;

      const alertThresholdPercent = budget.alertThreshold ? budget.alertThreshold * 100 : 80; // per budget
      const { id, category, limit, month } = budget; // only destructure what you need
if (!limit) continue;

// compute startDate and endDate dynamically if missing
const startDate = budget.startDate || `${month}-01`;
const endDate = budget.endDate || new Date(new Date(month + '-01').getFullYear(), 
                                           new Date(month + '-01').getMonth() + 1, 0)
                                      .toISOString().slice(0, 10);

// calculate spent (only expenses, not income/transfers)
const spent = transactions
  .filter(t => {
    if (!t.date || !t.amount || t.type !== 'out') return false;

    // string comparison works for YYYY-MM-DD format
    return t.category === category &&
           t.date >= startDate &&
           t.date <= endDate;
  })
  .reduce((sum, t) => sum + Number(t.amount || 0), 0);



      const percentUsed = (spent / limit) * 100;
      const end = new Date(endDate);
      const daysLeft = Math.ceil((end - today) / (1000 * 60 * 60 * 24));
      let flagChanged = false;

      // 🔔 Threshold alert
      if (percentUsed >= alertThresholdPercent && !budget.alertedThreshold) {
        showToast(`⚠️ ${category} budget used ${percentUsed.toFixed(1)}%`, "warning");
        triggeredAlerts.push({
          type: "budget",
          level: "warning",
          title: `${category} budget nearing limit`,
          message: `You've used ${percentUsed.toFixed(1)}% of your ${fmtINR(limit)} budget.`,
          category
        });
        budget.alertedThreshold = true;
        flagChanged = true;
      }

      // ❌ Over 100% critical alert
      if (percentUsed >= 100 && !budget.alertedExceeded) {
        showToast(`🚨 ${category} budget exceeded!`, "error");
        triggeredAlerts.push({
          type: "budget",
          level: "critical",
          title: `${category} budget exceeded`,
          message: `You spent ${fmtINR(spent)} of ${fmtINR(limit)}.`,
          category
        });
        budget.alertedExceeded = true;
        budget.exceeded = true;
        flagChanged = true;
      }

      // ⏱️ Budget period ending soon
      if (daysLeft <= DAYS_BEFORE_END_ALERT && daysLeft >= 0 && !budget.alertedPeriodEnd) {
        showToast(`📅 ${category} budget period ends in ${daysLeft} day(s)!`, "info");
        triggeredAlerts.push({
          type: "budget",
          level: "info",
          title: `${category} period ending`,
          message: `${daysLeft} day(s) left until this budget resets.`,
          category
        });
        budget.alertedPeriodEnd = true;
        flagChanged = true;
      }

      // Persist ONLY if alert flags actually mutated (prevents sync churn on read renders)
      if (flagChanged) {
        await put('budgets', budget);
      }
    }

    // 3️⃣ Push alerts to reminders
    if (triggeredAlerts.length > 0) {
      const reminders = await getAll('reminders') || [];
      triggeredAlerts.forEach(alert => {
        reminders.push({
          id: uid('alert'),
          title: alert.title,
          note: alert.message,
          tag: 'Budget',
          category: alert.category,
          priority: alert.level === 'critical' ? 'high' : 'medium',
          dueDate: today.toISOString().slice(0, 10),
          completed: false,
          createdAt: today.toISOString()
        });
      });

      // Save reminders
      for (let r of reminders) await put('reminders', r);
      state.reminders = reminders;
      renderNotifications();
    }

  } catch (err) {
    console.warn("❌ Error in checkBudgetAlerts:", err);
  }
}

// ----------------------------
// Full Export / Import (JSON) - bit-perfect
// ----------------------------
function safeFileTS() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}
async function ensureDirPermission(dirHandle) {
  const perm = await dirHandle.queryPermission({ mode: 'readwrite' });
  if (perm === 'granted') return true;

  const req = await dirHandle.requestPermission({ mode: 'readwrite' });
  return req === 'granted';
}
async function fullExport() {
  const txt = await FinalJson();
  const fileTS = safeFileTS();

  // Try folder write
  if (state.dataFolderHandle && window.showDirectoryPicker) {
    try {
      const dir = state.dataFolderHandle;

      const ok = await ensureDirPermission(dir);
      if (!ok) throw new Error('No folder permission');

      // Timestamped backup
      const fh = await dir.getFileHandle(
        `ledger-backup-${fileTS}.json`,
        { create: true }
      );
      const writable = await fh.createWritable();
      await writable.write(txt);
      await writable.close();

      // Latest snapshot
      const fh1 = await dir.getFileHandle(
        `ledger-backup.json`,
        { create: true }
      );
      const writable1 = await fh1.createWritable();
      await writable1.write(txt);
      await writable1.close();

      showToast('Backup written to selected folder', 'success');
      return;
    } catch (err) {
      console.warn('Folder write failed, fallback to download', err);
    }
  }

  // Fallback download
  const blob = new Blob([txt], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ledger-backup-${fileTS}.json`;
  a.click();
  URL.revokeObjectURL(url);
}


async function fullImportJSONText(txt, source = "Unknown"){
  if (!txt || typeof txt !== 'string' || !txt.trim()) {
    showToast('❌ Import error: Empty or invalid file content', 'error');
    return false;
  }

  let data;
  try {
    data = JSON.parse(txt);
  } catch (parseErr) {
    console.error('[LM] JSON Parse error during import:', parseErr);
    showToast('❌ Import error: Not a valid JSON file', 'error');
    return false;
  }

  if (!data || typeof data !== 'object') {
    showToast('❌ Import error: Invalid backup data structure', 'error');
    return false;
  }

  try {
    /* 1. Clear only the current user's data */
    try {
      await clearAllStores();
    } catch (clearErr) {
      console.warn('[LM] Warning during clearAllStores:', clearErr);
    }

    /* 2. Isolated parallel helper for list stores: preserves StorePatch hooks while batching writes */
    const safePutList = async (storeName, list) => {
      if (!Array.isArray(list) || list.length === 0) return 0;
      const valid = list.filter(item => item && typeof item === 'object');
      if (!valid.length) return 0;
      let count = 0;
      const CHUNK = 100;
      for (let i = 0; i < valid.length; i += CHUNK) {
        const res = await Promise.allSettled(valid.slice(i, i + CHUNK).map(item => put(storeName, item)));
        res.forEach((r, idx) => {
          if (r.status === 'fulfilled') count++;
          else console.warn(`[LM] Failed importing record into ${storeName}:`, r.reason, valid[i + idx]);
        });
      }
      return count;
    };

    /* 3-6, 8-10b. Core & Domain Stores imported concurrently */
    const routesList = Array.isArray(data.routes) ? data.routes : (Array.isArray(data.trip_routes) ? data.trip_routes : []);
    const storeJobs = [
      ['transactions', data.transactions],
      ['budgets', data.budgets],
      ['loans', data.loans],
      ['reminders', data.reminders],
      ['users', data.users],
      ['savings', data.savings],
      ['investments', data.investments],
      ['recurringTransactions', data.recurringTransactions],
      ['trips', data.trips],
      ['trip_routes', routesList],
      ['credentials', data.credentials],
      ['notes', data.notes],
      ['note_folders', data.note_folders],
      ['note_attachments', data.note_attachments],
      ['note_versions', data.note_versions],
      ['audit_logs', data.audit_logs || data.auditLog],
      ['emi_loans', data.emi_loans],
      ['net_worth_snapshots', data.net_worth_snapshots],
      ['allocation_targets', data.allocation_targets],
      ['sip_plan', data.sip_plan],
      ['savings_goals', data.savings_goals],
      ['subscriptions', data.subscriptions],
      ['fd_rd', data.fd_rd],
      ['tx_templates', data.tx_templates],
      ['credit_cards', data.credit_cards],
      ['vehicles', data.vehicles],
      ['receipt_attachments', data.receipt_attachments],
      ['businesses', data.businesses],
      ['business_transactions', data.business_transactions]
    ];

    const singletonJobs = [];
    if (data.dropdowns && typeof data.dropdowns === 'object') {
      singletonJobs.push(put('dropdowns', data.dropdowns).catch(e => console.warn('[LM] Error importing dropdowns:', e)));
    }
    if (data.settings && typeof data.settings === 'object') {
      singletonJobs.push(put('settings', { key: 'meta', value: data.settings }).catch(e => console.warn('[LM] Error importing settings:', e)));
    }
    if (data.dashboard_config && typeof data.dashboard_config === 'object') {
      singletonJobs.push(put('dashboard_config', data.dashboard_config).catch(e => console.warn('[LM] Error importing dashboard_config:', e)));
    }
    if (data.essentials_settings && typeof data.essentials_settings === 'object') {
      for (const [key, value] of Object.entries(data.essentials_settings)) {
        singletonJobs.push(put('essentials_settings', { key, value }).catch(e => console.warn('[LM] Error importing essentials_settings:', e)));
      }
    }

    await Promise.allSettled([
      ...storeJobs.map(([name, rows]) => safePutList(name, rows).catch(e => console.warn(`[LM] Error importing ${name}:`, e))),
      ...singletonJobs
    ]);

    /* Service Hooks hydrated after stores finish */
    if (Array.isArray(data.credit_cards) && window.LM_CreditCardsService && typeof window.LM_CreditCardsService.importData === 'function') {
      try { await window.LM_CreditCardsService.importData(data.credit_cards); } catch (e) { console.warn('[LM] Error hydrating credit cards:', e); }
    }
    if (Array.isArray(data.vehicles) && window.LM_VehicleService && typeof window.LM_VehicleService.importData === 'function') {
      try { await window.LM_VehicleService.importData(data.vehicles); } catch (e) { console.warn('[LM] Error hydrating vehicles:', e); }
    }
    if (window.LM_BusinessService && typeof window.LM_BusinessService.importData === 'function') {
      try {
        await window.LM_BusinessService.importData(data.businesses || [], data.business_transactions || []);
      } catch(e) {
        console.warn('[LM] Error hydrating BusinessService from imported payload:', e);
      }
    }

    const currentUid = window.LM_Auth?.getCurrentUserId?.() || 'default';

    /* 11. Bill Splitter with Module Hook */
    if (Array.isArray(data.bill_splits)) {
      try {
        if (window.LM_BillSplitter && typeof window.LM_BillSplitter.importData === 'function') {
          window.LM_BillSplitter.importData(data.bill_splits);
        } else {
          if (currentUid) localStorage.setItem(`lm_u_${currentUid}_bill_splits_v1`, JSON.stringify(data.bill_splits));
          localStorage.setItem('lm_bill_splits_v1', JSON.stringify(data.bill_splits));
        }
      } catch(e) {
        console.warn('[LM] Error restoring bill splits:', e);
      }
    }

    /* 12. Study Hub & Prep Data */
    if (data.study_data && typeof data.study_data === 'object') {
      try {
        if (data.study_data.custom_workspace) {
          localStorage.setItem('lm_study_custom_workspace_v2', JSON.stringify(data.study_data.custom_workspace));
        }
        if (data.study_data.user_prefs) {
          localStorage.setItem('lm_study_user_prefs_v2', JSON.stringify(data.study_data.user_prefs));
        }
        if (data.study_data.tombstones) {
          localStorage.setItem('lm_study_deleted_tombstones_v2', JSON.stringify(data.study_data.tombstones));
        }
        if (data.study_data.progress) {
          localStorage.setItem('study_progress_v1', JSON.stringify(data.study_data.progress));
        }
        if (data.study_data.streak) {
          localStorage.setItem('prep_streak_v1', JSON.stringify(data.study_data.streak));
        }
        if (data.study_data.quiz_history) {
          localStorage.setItem('lm_quiz_history_v1', JSON.stringify(data.study_data.quiz_history));
        }
        if (data.study_data.srs_cards) {
          localStorage.setItem('study_srs_cards_v1', JSON.stringify(data.study_data.srs_cards));
        }
        if (data.study_data.timer_logs) {
          localStorage.setItem('study_timer_logs', JSON.stringify(data.study_data.timer_logs));
        }
      } catch(e) {
        console.warn('[LM] Error restoring study hub data:', e);
      }
    }

    /* 13. User Reviews & Local Feedback */
    if (data.user_feedback && typeof data.user_feedback === 'object') {
      try {
        if (Array.isArray(data.user_feedback.items)) {
          localStorage.setItem('lm_local_feedback_v1', JSON.stringify(data.user_feedback.items));
        }
        if (Array.isArray(data.user_feedback.comments)) {
          localStorage.setItem('lm_local_feedback_comments_v1', JSON.stringify(data.user_feedback.comments));
        }
      } catch(e) {
        console.warn('[LM] Error restoring user feedback:', e);
      }
    }

    /* 14. Activity Logs */
    if (Array.isArray(data.activity_logs) && data.activity_logs.length > 0) {
      try {
        localStorage.setItem('lm_activity_log', JSON.stringify(data.activity_logs));
      } catch(e) {
        console.warn('[LM] Error restoring activity logs:', e);
      }
    }

    /* 15. appSettings / Theme */
    if (data.appSettings && typeof data.appSettings === 'object') {
      try {
        Object.assign(settings, data.appSettings);
        localStorage.setItem('appSettings', JSON.stringify(settings));
        if (currentUid) localStorage.setItem(`lm_u_${currentUid}_appSettings`, JSON.stringify(settings));
        const theme = settings.theme || 'light';
        document.documentElement.setAttribute('data-theme', theme);
        document.body.setAttribute('data-theme', theme);
        try { window.AndroidBridge?.setSystemBarTheme?.(theme === 'dark'); } catch (e) {}
        if (typeof updateThemeIconElements === 'function') updateThemeIconElements(theme);
      } catch(e) {
        console.warn('[LM] Error restoring app settings / theme:', e);
      }
    }

    /* 16. Stock Portfolio Data */
    if (data.stock_portfolio_data) {
      try {
        localStorage.setItem(`lm_u_${currentUid}_stock_portfolio_data`, JSON.stringify(data.stock_portfolio_data));
        if (window.LM_StockPortfolioService && typeof window.LM_StockPortfolioService.importData === 'function') {
          await window.LM_StockPortfolioService.importData(data.stock_portfolio_data);
        }
      } catch(e) {
        console.warn('[LM] Error restoring stock portfolio data:', e);
      }
    }

    /* 17. Category Rules */
    if (Array.isArray(data.category_rules)) {
      try {
        if (window.LM_CategoryRules && typeof window.LM_CategoryRules.saveRules === 'function') {
          window.LM_CategoryRules.saveRules(data.category_rules);
        } else {
          localStorage.setItem(`lm_u_${currentUid}_category_rules_v1`, JSON.stringify(data.category_rules));
        }
      } catch(e) {
        console.warn('[LM] Error restoring category rules:', e);
      }
    }

    /* 18. Custom Stocks */
    if (Array.isArray(data.custom_stocks)) {
      try {
        if (window.LM_StockRegistry && typeof window.LM_StockRegistry.importCustomStocks === 'function') {
          window.LM_StockRegistry.importCustomStocks(data.custom_stocks);
        } else {
          localStorage.setItem('lm_custom_stocks', JSON.stringify(data.custom_stocks));
        }
      } catch(e) {
        console.warn('[LM] Error restoring custom stocks:', e);
      }
    }

    /* 19. Emergency Fund & Gold Data */
    if (data.emergency_fund) {
      try { localStorage.setItem(`lm_u_${currentUid}_ef`, JSON.stringify(data.emergency_fund)); } catch(e){}
    }
    if (data.gold_data) {
      try { localStorage.setItem(`lm_u_${currentUid}_gold_data`, JSON.stringify(data.gold_data)); } catch(e){}
    }

    /* 20. Refresh in-memory state & re-render */
    if (source !== "Drive" && source !== "CloudSync"){
      try {
        await loadAllFromDB();
      } catch (loadErr) {
        console.warn('[LM] loadAllFromDB post-import error:', loadErr);
      }
      try {
        if (typeof renderAll === 'function') renderAll();
      } catch (renderErr) {
        console.warn('[LM] renderAll post-import error:', renderErr);
      }
      showToast('✅ Import complete! All data restored.', 'success');
    } else {
      try {
        await loadAllFromDB();
      } catch (loadErr) {
        console.warn('[LM] loadAllFromDB post-sync error:', loadErr);
      }
      try {
        if (typeof renderAll === 'function') renderAll();
      } catch (renderErr) {
        console.warn('[LM] renderAll post-sync error:', renderErr);
      }
    }

    /* 21. CRITICAL: Persist newly imported data to Supabase Cloud */
    if (window.LM_CloudSync && source !== 'CloudSync' && source !== 'Drive') {
      try {
        await window.LM_CloudSync.save();
        console.log('[LM] Imported data synced to Supabase cloud successfully');
      } catch(syncErr) {
        console.warn('[LM] Cloud sync after import failed:', syncErr);
      }
    }

    if (window.LM_Bus) {
      try {
        if (source !== 'CloudSync') {
          window.LM_Bus.emit('lm:data:changed');
        }
        window.LM_Bus.emit('lm:import:complete', { source });
      } catch(e) {}
    }

    return true;
  } catch(err) {
    console.error('[LM] Critical import error:', err);
    showToast('❌ Import failed: ' + err.message, 'error');
    return false;
  }
}

async function clearAllStores(){
  const profileId = window.LM_Auth?.getCurrentUserId?.() || null;
  const stores = [
    'transactions','budgets','loans','reminders','savings','investments',
    'trips','trip_routes','credentials','audit_logs','notes','note_folders',
    'note_attachments','note_versions','emi_loans','net_worth_snapshots',
    'allocation_targets','sip_plan','essentials_settings','credit_cards',
    'savings_goals','subscriptions','fd_rd','tx_templates','dashboard_config',
    'recurringTransactions','vehicles','receipt_attachments',
    'businesses','business_transactions'
  ];

  for (const s of stores){
    if (!db || !db.objectStoreNames.contains(s)) continue;
    if (profileId) {
      /* Delete only current user's records */
      await new Promise((res, rej) => {
        const t   = db.transaction(s, 'readwrite');
        const sto = t.objectStore(s);
        const req = sto.openCursor();
        req.onsuccess = (e) => {
          const cursor = e.target.result;
          if (cursor) {
            if (!cursor.value.profile || cursor.value.profile === profileId) cursor.delete();
            cursor.continue();
          } else { res(); }
        };
        req.onerror = () => rej(req.error);
        t.oncomplete = res;
      });
    } else {
      /* Legacy: clear whole store */
      await new Promise((res, rej) => {
        const t = db.transaction(s, 'readwrite');
        const r = t.objectStore(s).clear();
        r.onsuccess = res; r.onerror = rej;
      });
    }
  }

  /* Also clear shared stores (dropdowns, settings) if needed */
  for (const s of ['dropdowns', 'settings']){
    if (!db || !db.objectStoreNames.contains(s)) continue;
    await new Promise((res, rej) => {
      const t = db.transaction(s, 'readwrite');
      const r = t.objectStore(s).clear();
      r.onsuccess = res; r.onerror = rej;
    });
  }
}

// ----------------------------
// CSV import/export
// ----------------------------
// Normalize parseCSV output whether it returns object rows (CsvHelper) or 2D array rows (StatementParser)
function _normalizeCsvParsedTo2D(txt) {
  const parsed = parseCSV(txt);
  if (!Array.isArray(parsed) || !parsed.length) return [];
  if (Array.isArray(parsed[0])) return parsed;
  const headers = Object.keys(parsed[0]);
  const out = [headers];
  parsed.forEach(obj => out.push(headers.map(h => obj && obj[h] != null ? String(obj[h]) : '')));
  return out;
}

function _csvSafeVal(v) {
  const s = v == null ? '' : String(v);
  return /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
}

function _lmNormalizeTxType(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return 'out';
  if (/^(transfer|xfer|self[\s_-]?transfer|contra)$/.test(s)) return 'transfer';
  if (/^(in|income|cr|credit|deposit|received|salary|refund|cashback)$/.test(s) ||
      /\b(credit|cr|income|deposit|refund|salary|cashback)\b/.test(s)) return 'in';
  return 'out';
}
function _lmTxSignedCashDelta(t) {
  if (!t || t.type === 'transfer') return 0;
  const amt = Number(t.amount) || 0;
  return (t.type === 'in' || t.type === 'income') ? amt : -amt;
}
function _lmIsExpenseTx(t) {
  return !!t && (t.type === 'out' || t.type === 'expense');
}
window.LM_normalizeCsvTxType = _lmNormalizeTxType;
window.LM_txSignedCashDelta = _lmTxSignedCashDelta;

async function importCSVText(txt){
  const rows = _normalizeCsvParsedTo2D(txt);
  if (rows.length < 2) { showToast('No data rows in CSV', 'warning'); return; }
  const header = rows.shift().map(h => String(h || '').trim());
  const map = header.reduce((m,h,i)=>(m[h]=i,m),{});
  const imported = [];
  for (const r of rows){
    if (!Array.isArray(r) || (r.length===1 && String(r[0]||'').trim()==='')) continue;
    const amt = Number(String(r[map['amount']] || '0').replace(/[^0-9.-]/g, ''));
    if (!amt || amt <= 0) continue;
    const t = {
      id: uid('tx'),
      date: r[map['date']]||nowISO(),
      type: _lmNormalizeTxType(r[map['type']]),
      amount: Math.abs(amt),
      category: r[map['category']]||'Other',
      account: r[map['account']]||state.dropdowns.accounts[0]||'Cash',
      toAccount: r[map['toAccount']] || undefined,
      note: r[map['note']]||'',
      createdAt: nowISO1()
    };
    await put('transactions', t); state.transactions.push(t); imported.push(t);
  }
  renderAll(); autoBackup();
  showToast('Imported '+imported.length+' rows', 'success');
}

async function exportTransactionsCSV(customTxList = null, filePrefix = 'transactions'){
  let sourceList = Array.isArray(customTxList) ? customTxList : null;
  if (!sourceList) {
    const st = window._lmTxLedgerState;
    const isTxPage = window.LM_getActivePage?.() === 'transactions';
    const hasFilter = isTxPage && (
      (document.getElementById('searchTx')?.value?.trim()) ||
      (document.getElementById('accountFilter')?.value && document.getElementById('accountFilter').value !== 'all') ||
      (st?.category && st.category !== 'all') ||
      (st?.period && st.period !== 'all') ||
      (window._lmTxQuickFilter && window._lmTxQuickFilter !== 'all')
    );
    if (hasFilter && window.LM_TransactionService?.queryTransactions) {
      sourceList = window.LM_TransactionService.queryTransactions(state.transactions || [], {
        query: document.getElementById('searchTx')?.value?.trim() || '',
        account: document.getElementById('accountFilter')?.value || 'all',
        quickFilter: window._lmTxQuickFilter || 'all',
        category: st?.category || 'all',
        period: st?.period || 'all',
        dateFrom: st?.dateFrom || '',
        dateTo: st?.dateTo || '',
        sortBy: st?.sortBy || 'newest'
      }).items;
      filePrefix = 'transactions-filtered';
    } else {
      sourceList = Array.isArray(state.transactions) ? state.transactions : [];
    }
  }

  const rowObjects = sourceList.map(t => ({
    date: _csvSafeVal(t.date || ''),
    type: _csvSafeVal(t.type || 'out'),
    amount: Number(t.amount || 0),
    category: _csvSafeVal(t.category || ''),
    account: _csvSafeVal(t.account || ''),
    toAccount: _csvSafeVal(t.toAccount || ''),
    paymentMode: _csvSafeVal(t.paymentMode || ''),
    refNo: _csvSafeVal(t.refNo || ''),
    tags: _csvSafeVal(t.tags || ''),
    reconciled: t.reconciled ? 'yes' : 'no',
    note: _csvSafeVal(t.note || '')
  }));
  const txt = rowObjects.length ? arrayToCSV(rowObjects) : 'date,type,amount,category,account,toAccount,paymentMode,refNo,tags,reconciled,note\n';
  const fname = `${filePrefix}-${nowISO()}.csv`;
  if (state.dataFolderHandle && window.showDirectoryPicker){
    try{ const fh = await state.dataFolderHandle.getFileHandle(fname, {create:true}); const w = await fh.createWritable(); await w.write(txt); await w.close(); showToast(`Exported ${rowObjects.length} rows to CSV`, 'success'); return; }catch(e){ console.warn(e); }
  }
  const blob = new Blob([txt],{type:'text/csv'}); const url = URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download=fname; a.click(); URL.revokeObjectURL(url);
  showToast(`Exported ${rowObjects.length} row${rowObjects.length === 1 ? '' : 's'} to CSV`, 'success');
}
window.exportTransactionsCSV = exportTransactionsCSV;
 
const BACKUP_SCHEMA_VERSION = 1;            // bump when shape changes
const BACKUP_INTERVAL_MS   = 1 * 60 * 1000; // scheduled backup every 5 min
const BACKUP_RETENTION     = 50;            // keep last N rolling backups
const BACKUP_DIR_OPFS      = 'ledgermate/backups'; // Origin Private FS dir
const BACKUP_BASENAME      = 'ledger-backup';      // filename prefix

// ---- Helpers: pack & validate ----
function packSnapshot(metaExtra = {}) {
  return {
    _type: 'LedgerMateBackup',
    _schema: BACKUP_SCHEMA_VERSION,
    _createdAt: new Date().toISOString(),
    _app: { name: 'LedgerMate', version: '1.0' },
    ...metaExtra,
    transactions: state.transactions || [],
    budgets:      state.budgets || [],
    loans:        state.loans || [],
    reminders:    state.reminders || [],
    dropdowns:    state.dropdowns || {},
    settings:     state.settings || {},
    users:        state.users || [],
    savings:      state.savings || [],
    investments:  state.investments || [],
    trips:        state.trips || [],
    routes:      state.routes || [],
    credentials:  state.credentials || [],
    audit_logs:   state.audit_logs || [],
    notes:        state.notes || [],
    note_folders: state.note_folders || [],
    note_attachments: state.note_attachments || [],
    note_versions: state.note_versions || [],
    emi_loans: state.emi_loans || [],
    net_worth_snapshots: state.net_worth_snapshots || [],
    allocation_targets: state.allocation_targets || [],
    sip_plan: state.sip_plan || [],
    essentials_settings: state.essentials_settings || {},
    savings_goals: state.savings_goals || [],
    subscriptions: state.subscriptions || [],
    fd_rd:         state.fd_rd || [],
    tx_templates:  state.tx_templates || [],
    dashboard_config: state.dashboard_config || {},
    credit_cards: state.credit_cards || [],
    vehicles: state.vehicles || [],
    receipt_attachments: state.receipt_attachments || [],
    businesses: (function(){
      try {
        if (window.LM_BusinessService && typeof window.LM_BusinessService.exportBusinesses === 'function') {
          return window.LM_BusinessService.exportBusinesses();
        }
        return state.businesses || [];
      } catch(e) { return state.businesses || []; }
    })(),
    business_transactions: (function(){
      try {
        if (window.LM_BusinessService && typeof window.LM_BusinessService.exportTransactions === 'function') {
          return window.LM_BusinessService.exportTransactions();
        }
        return state.business_transactions || [];
      } catch(e) { return state.business_transactions || []; }
    })()
  };
}

function validateSnapshot(payload) {
  /* Accept both the strict packSnapshot format (_type:'LedgerMateBackup')
     and the looser FinalJson / AdminPanel export format. */
  if (!payload || typeof payload !== 'object') return false;

  /* Strict format (auto-backup / packSnapshot) */
  if (payload._type === 'LedgerMateBackup') {
    return typeof payload._schema === 'number';
  }

  /* Loose format (FinalJson / AdminPanel export / user manual export / partial backups) */
  return Boolean(
    Array.isArray(payload.transactions)        ||
    Array.isArray(payload.budgets)             ||
    Array.isArray(payload.savings)             ||
    Array.isArray(payload.investments)         ||
    Array.isArray(payload.loans)               ||
    Array.isArray(payload.reminders)           ||
    Array.isArray(payload.vehicles)            ||
    Array.isArray(payload.credit_cards)        ||
    Array.isArray(payload.businesses)          ||
    Array.isArray(payload.business_transactions) ||
    Array.isArray(payload.notes)               ||
    Array.isArray(payload.credentials)         ||
    Array.isArray(payload.trips)               ||
    Array.isArray(payload.bill_splits)         ||
    Array.isArray(payload.emi_loans)           ||
    Array.isArray(payload.subscriptions)       ||
    Array.isArray(payload.savings_goals)       ||
    Array.isArray(payload.fd_rd)               ||
    Array.isArray(payload.receipt_attachments) ||
    (payload.study_data && typeof payload.study_data === 'object') ||
    (payload.stock_portfolio_data && typeof payload.stock_portfolio_data === 'object') ||
    (payload.appSettings && typeof payload.appSettings === 'object') ||
    (payload.meta && typeof payload.meta === 'object')
  );
}
 
// Upserts by `id` when present; otherwise appends. Never clears stores.
async function mergeRestore(payload) {
  if (!validateSnapshot(payload)) throw new Error('Invalid or unrecognised backup format.');
  if (!db) throw new Error('Database not ready. Please log in first.');

  const parseTs = (val) => {
    if (!val) return 0;
    const ms = new Date(val).getTime();
    return Number.isFinite(ms) ? ms : 0;
  };
  const pendingList = (window.LM_CloudSync && typeof window.LM_CloudSync.getPendingQueue === 'function')
    ? (window.LM_CloudSync.getPendingQueue() || [])
    : [];
  const pendingSet = new Set(pendingList);
  let preservedLocalCount = 0;
  const preservedStores = new Set();
  const conflicts = [];
  const normalizeForDiff = (obj) => {
    try {
      return JSON.stringify(obj, (k, v) => (k === 'updatedAt' || k === 'createdAt' ? undefined : v));
    } catch (e) { return ''; }
  };

  const isImp = (window.LM_CloudSync && typeof window.LM_CloudSync.isImporting === 'function')
    ? window.LM_CloudSync.isImporting()
    : false;
  const curProfile = (window.LM_Auth && typeof window.LM_Auth.getCurrentUserId === 'function')
    ? window.LM_Auth.getCurrentUserId()
    : 'default';

  const remoteDigests = (payload._storeDigests && typeof payload._storeDigests === 'object') ? payload._storeDigests : null;
  const localDigests = (window.LM_CloudSync && typeof window.LM_CloudSync.getStoreDigests === 'function')
    ? (window.LM_CloudSync.getStoreDigests() || {})
    : {};

  /* High-speed batched store merge: delta-digest skip + 1 read + 1 batch write tx per store */
  const upsertList = async (store, arr) => {
    if (!Array.isArray(arr) || !arr.length) return;
    if (db && db.objectStoreNames && !db.objectStoreNames.contains(store)) return;
    if (remoteDigests && remoteDigests[store] && localDigests[store] === remoteDigests[store] && !pendingSet.has(store)) {
      return;
    }
    let existingMap = new Map();
    if (typeof getAll === 'function') {
      try {
        const allExisting = await getAll(store);
        if (Array.isArray(allExisting)) {
          for (const ex of allExisting) {
            if (ex && ex.id != null) existingMap.set(String(ex.id), ex);
          }
        }
      } catch (_) {}
    }

    const toPut = [];
    const nowIso = new Date().toISOString();
    for (const rawItem of arr) {
      if (!rawItem || typeof rawItem !== 'object') continue;
      let item = rawItem;
      if (item.id != null) {
        const existing = existingMap.get(String(item.id));
        if (existing) {
          const existingTs = parseTs(existing.updatedAt);
          const remoteTs = parseTs(item.updatedAt);
          const localWins = existingTs > remoteTs || (existingTs === 0 && remoteTs === 0 && pendingSet.has(store));
          const isGenuineDivergence = (existingTs !== remoteTs || pendingSet.has(store)) && normalizeForDiff(existing) !== normalizeForDiff(item);
          if (isGenuineDivergence && conflicts.length < 50) {
            conflicts.push({
              store,
              id: String(item.id),
              localRecord: existing,
              remoteRecord: item,
              winner: localWins ? 'local' : 'remote',
              detectedAt: nowIso
            });
          }
          if (localWins) {
            preservedLocalCount++;
            preservedStores.add(store);
            continue;
          }
        }
      } else {
        item = { id: uid(store.slice(0, 3)), ...item };
      }

      if (!item.profile || item.profile === 'default' || item.profile === 'guest') {
        if (curProfile && curProfile !== 'default') {
          item = { ...item, profile: curProfile };
        } else if (!item.profile) {
          item = { ...item, profile: 'default' };
        }
      }
      if (!isImp || !item.updatedAt) {
        item = { ...item, updatedAt: item.updatedAt || nowIso };
      }
      toPut.push(item);
    }

    if (!toPut.length) return;
    try {
      if (window.LM_LedgerDB && typeof window.LM_LedgerDB.putBatch === 'function') {
        await window.LM_LedgerDB.putBatch(store, toPut);
        if (!isImp && window.LM_CloudSync && typeof window.LM_CloudSync.removeTombstone === 'function') {
          for (const it of toPut) {
            if (it && it.id != null) window.LM_CloudSync.removeTombstone(store, it.id);
          }
        }
      } else {
        for (const it of toPut) await put(store, it);
      }
    } catch (e) {
      console.warn(`[mergeRestore] Batch write fallback for ${store}:`, e);
      for (const it of toPut) {
        try { await put(store, it); } catch (_) {}
      }
    }
  };

  /* ── Prune Deleted Items via Tombstones (Zero Data Loss, batched by store) ── */
  if (Array.isArray(payload._tombstones) && payload._tombstones.length) {
    const tombByStore = new Map();
    for (const t of payload._tombstones) {
      if (t && t.store && t.id != null && db && db.objectStoreNames.contains(t.store)) {
        if (!tombByStore.has(t.store)) tombByStore.set(t.store, []);
        tombByStore.get(t.store).push(t);
      }
    }
    for (const [store, tList] of tombByStore.entries()) {
      try {
        const existingMap = new Map();
        if (typeof getAll === 'function') {
          const rows = await getAll(store);
          if (Array.isArray(rows)) rows.forEach(r => { if (r && r.id != null) existingMap.set(String(r.id), r); });
        }
        const toDelete = [];
        for (const t of tList) {
          const existing = existingMap.get(String(t.id));
          if (existing && parseTs(existing.updatedAt) > parseTs(t.deletedAt)) {
            preservedLocalCount++;
            preservedStores.add(store);
            continue;
          }
          toDelete.push(t.id);
        }
        if (toDelete.length) {
          if (window.LM_LedgerDB && typeof window.LM_LedgerDB.delBatch === 'function') {
            await window.LM_LedgerDB.delBatch(store, toDelete);
          } else if (typeof del === 'function') {
            for (const k of toDelete) await del(store, k);
          }
        }
      } catch (e) {}
    }
  }

  await upsertList('transactions',        payload.transactions || []);
  await upsertList('budgets',             payload.budgets || []);
  await upsertList('loans',               payload.loans || []);
  await upsertList('reminders',           payload.reminders || []);
  if (payload.dropdowns && typeof payload.dropdowns === 'object') {
    try {
      const existingDdList = await getAll('dropdowns');
      const localDd = (Array.isArray(existingDdList) && existingDdList[0]) ? existingDdList[0] : {};
      const unionArr = (a, b) => Array.from(new Set([...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]));
      const mergedDd = {
        ...localDd,
        ...payload.dropdowns,
        id: payload.dropdowns.id || localDd.id || 'main',
        accounts: unionArr(localDd.accounts, payload.dropdowns.accounts),
        categories: unionArr(localDd.categories, payload.dropdowns.categories),
        persons: unionArr(localDd.persons, payload.dropdowns.persons),
        reminderTypes: unionArr(localDd.reminderTypes, payload.dropdowns.reminderTypes),
        recurrences: unionArr(localDd.recurrences, payload.dropdowns.recurrences)
      };
      await put('dropdowns', mergedDd);
    } catch (e) {
      await put('dropdowns', { id: 'main', ...payload.dropdowns });
    }
  }
  if (payload.settings && typeof payload.settings === 'object')
    await put('settings', { key: 'meta', value: payload.settings });
  await upsertList('users',               payload.users || []);
  await upsertList('savings',             payload.savings || []);
  await upsertList('investments',         payload.investments || []);
  await upsertList('trips',               payload.trips || []);
  await upsertList('trip_routes',         payload.routes || payload.trip_routes || []);
  await upsertList('credentials',         payload.credentials || []);
  await upsertList('notes',               payload.notes || []);
  await upsertList('note_folders',        payload.note_folders || []);
  await upsertList('note_attachments',    payload.note_attachments || []);
  await upsertList('note_versions',       payload.note_versions || []);
  await upsertList('audit_logs',          payload.audit_logs || []);
  await upsertList('emi_loans',           payload.emi_loans || []);
  await upsertList('net_worth_snapshots', payload.net_worth_snapshots || []);
  await upsertList('allocation_targets',  payload.allocation_targets || []);
  await upsertList('sip_plan',            payload.sip_plan || []);
  await upsertList('savings_goals',       payload.savings_goals || []);
  await upsertList('subscriptions',       payload.subscriptions || []);
  await upsertList('fd_rd',               payload.fd_rd || []);
  await upsertList('tx_templates',        payload.tx_templates || []);
  await upsertList('recurringTransactions', payload.recurringTransactions || []);

  if (payload.dashboard_config && typeof payload.dashboard_config === 'object') {
    try { await put('dashboard_config', payload.dashboard_config); } catch(e){}
  }

  if (payload.essentials_settings && typeof payload.essentials_settings === 'object') {
    for (const [key, value] of Object.entries(payload.essentials_settings)) {
      try { await put('essentials_settings', { key, value }); } catch {}
    }
  }

  /* ── Restore appSettings / theme ────────────────────── */
  if (payload.appSettings && typeof payload.appSettings === 'object') {
    const uidForMode = window.LM_Auth?.getCurrentUserId?.();
    const localExplicitMode = (uidForMode && localStorage.getItem(`lm_u_${uidForMode}_sync_mode`)) || localStorage.getItem('lm_sync_mode');
    Object.assign(settings, payload.appSettings);
    if (localExplicitMode === 'cloud' || localExplicitMode === 'offline') {
      settings.syncMode = localExplicitMode;
    }
    localStorage.setItem('appSettings', JSON.stringify(settings));
    if (uidForMode) localStorage.setItem(`lm_u_${uidForMode}_appSettings`, JSON.stringify(settings));
    const theme = settings.theme || 'light';
    document.documentElement.setAttribute('data-theme', theme);
    document.body.setAttribute('data-theme', theme);
    try { window.AndroidBridge?.setSystemBarTheme?.(theme === 'dark'); } catch (e) {}
    if (typeof updateThemeIconElements === 'function') updateThemeIconElements(theme);
  }

  /* ── Restore Stock Portfolio Data ───────────────────── */
  if (payload.stock_portfolio_data && typeof payload.stock_portfolio_data === 'object') {
    try {
      const uid = window.LM_Auth?.getCurrentUserId?.() || 'guest';
      localStorage.setItem(`lm_u_${uid}_stock_portfolio_data`, JSON.stringify(payload.stock_portfolio_data));
      if (window.LM_StockPortfolioService && typeof window.LM_StockPortfolioService.importData === 'function') {
        await window.LM_StockPortfolioService.importData(payload.stock_portfolio_data);
      }
    } catch(e) {
      console.warn('[LM] Error merging stock portfolio data:', e);
    }
  }

  /* ── Restore Credit Cards Data (already merged via upsertList above; re-init service cache without double-writing) ── */
  await upsertList('credit_cards', payload.credit_cards || []);
  if (Array.isArray(payload.credit_cards) && window.LM_CreditCardsService && typeof window.LM_CreditCardsService.init === 'function') {
    try {
      await window.LM_CreditCardsService.init();
    } catch(e) {
      console.warn('[LM] Error refreshing credit cards data:', e);
    }
  }

  /* ── Restore Category Rules ───────────────────────── */
  if (Array.isArray(payload.category_rules)) {
    if (window.LM_CategoryRules && typeof window.LM_CategoryRules.saveRules === 'function') {
      window.LM_CategoryRules.saveRules(payload.category_rules);
    } else {
      const uid = window.LM_Auth?.getCurrentUserId?.() || 'default';
      localStorage.setItem(`lm_u_${uid}_category_rules_v1`, JSON.stringify(payload.category_rules));
    }
  }

  /* ── Restore Custom Stocks ────────────────────────── */
  if (Array.isArray(payload.custom_stocks)) {
    if (window.LM_StockRegistry && typeof window.LM_StockRegistry.importCustomStocks === 'function') {
      window.LM_StockRegistry.importCustomStocks(payload.custom_stocks);
    } else {
      try { localStorage.setItem('lm_custom_stocks', JSON.stringify(payload.custom_stocks)); } catch(e){}
    }
  }

  /* ── Restore Emergency Fund & Gold Data ───────────── */
  const currentUid = window.LM_Auth?.getCurrentUserId?.() || 'default';
  if (payload.emergency_fund) {
    try { localStorage.setItem(`lm_u_${currentUid}_ef`, JSON.stringify(payload.emergency_fund)); } catch(e){}
  }
  if (payload.gold_data) {
    try { localStorage.setItem(`lm_u_${currentUid}_gold_data`, JSON.stringify(payload.gold_data)); } catch(e){}
  }

  /* ── Restore Vehicles & Maintenance Data (already merged via upsertList above; re-init service cache without double-writing) ── */
  await upsertList('vehicles', payload.vehicles || []);
  if (Array.isArray(payload.vehicles) && window.LM_VehicleService && typeof window.LM_VehicleService.init === 'function') {
    try {
      await window.LM_VehicleService.init();
    } catch(e) {
      console.warn('[LM] Error refreshing vehicles data:', e);
    }
  }

  /* ── Restore Business Hub Data (already merged via upsertList above) ── */
  await upsertList('businesses', payload.businesses || []);
  await upsertList('business_transactions', payload.business_transactions || []);
  if (window.LM_BusinessService && typeof window.LM_BusinessService.init === 'function') {
    try {
      await window.LM_BusinessService.init();
    } catch(e) {
      console.warn('[LM] Error refreshing business data:', e);
    }
  }

  /* ── Restore Bill Splits ──────────────────────────── */
  if (Array.isArray(payload.bill_splits)) {
    try {
      if (window.LM_BillSplitter && typeof window.LM_BillSplitter.importData === 'function') {
        window.LM_BillSplitter.importData(payload.bill_splits);
      } else {
        if (currentUid) localStorage.setItem(`lm_u_${currentUid}_bill_splits_v1`, JSON.stringify(payload.bill_splits));
        localStorage.setItem('lm_bill_splits_v1', JSON.stringify(payload.bill_splits));
      }
    } catch(e) {
      console.warn('[LM] Error merging bill splits:', e);
    }
  }

  /* ── Restore Receipt Attachments ──────────────────── */
  await upsertList('receipt_attachments', payload.receipt_attachments || []);

  /* ── Restore Study Hub Data ───────────────────────── */
  if (payload.study_data && typeof payload.study_data === 'object') {
    try {
      if (payload.study_data.custom_workspace) {
        localStorage.setItem('lm_study_custom_workspace_v2', JSON.stringify(payload.study_data.custom_workspace));
      }
      if (payload.study_data.user_prefs) {
        localStorage.setItem('lm_study_user_prefs_v2', JSON.stringify(payload.study_data.user_prefs));
      }
      if (payload.study_data.tombstones) {
        localStorage.setItem('lm_study_deleted_tombstones_v2', JSON.stringify(payload.study_data.tombstones));
      }
      if (payload.study_data.progress) {
        localStorage.setItem('study_progress_v1', JSON.stringify(payload.study_data.progress));
      }
      if (payload.study_data.streak) {
        localStorage.setItem('prep_streak_v1', JSON.stringify(payload.study_data.streak));
      }
      if (payload.study_data.quiz_history) {
        localStorage.setItem('lm_quiz_history_v1', JSON.stringify(payload.study_data.quiz_history));
      }
      if (payload.study_data.srs_cards) {
        localStorage.setItem('study_srs_cards_v1', JSON.stringify(payload.study_data.srs_cards));
      }
      if (payload.study_data.timer_logs) {
        localStorage.setItem('study_timer_logs', JSON.stringify(payload.study_data.timer_logs));
      }
    } catch(e) {
      console.warn('[LM] Error merging study data:', e);
    }
  }

  /* ── Restore User Feedback ────────────────────────── */
  if (payload.user_feedback && typeof payload.user_feedback === 'object') {
    try {
      if (Array.isArray(payload.user_feedback.items)) {
        localStorage.setItem('lm_local_feedback_v1', JSON.stringify(payload.user_feedback.items));
      }
      if (Array.isArray(payload.user_feedback.comments)) {
        localStorage.setItem('lm_local_feedback_comments_v1', JSON.stringify(payload.user_feedback.comments));
      }
    } catch(e) {
      console.warn('[LM] Error merging user feedback:', e);
    }
  }

  /* ── Restore Activity Logs ────────────────────────── */
  if (Array.isArray(payload.activity_logs) && payload.activity_logs.length > 0) {
    try {
      localStorage.setItem('lm_activity_log', JSON.stringify(payload.activity_logs));
    } catch(e) {}
  }

  /* ── Refresh in-memory state ─────────────────────────── */
  if (db) await loadAllFromDB();

  /* ── Persist to CloudSync if available ───────────────── */
  if (window.LM_CloudSync && (!window.LM_CloudSync.isImporting || !window.LM_CloudSync.isImporting())) {
    try {
      await window.LM_CloudSync.save();
    } catch(e) {
      console.warn('[LM] Cloud sync after mergeRestore failed:', e);
    }
  }
  if (window.LM_Bus && (!window.LM_CloudSync || !window.LM_CloudSync.isImporting || !window.LM_CloudSync.isImporting())) {
    window.LM_Bus.emit('lm:data:changed');
  }
  if (conflicts.length && window.LM_CloudSync && typeof window.LM_CloudSync.recordConflicts === 'function') {
    window.LM_CloudSync.recordConflicts(conflicts);
  }
  return {
    ok: true,
    preservedLocalCount,
    preservedStores: Array.from(preservedStores),
    conflicts
  };
}

// ---- Write targets ----
// 1) Multi-Location: OPFS (no prompt)
async function writeToOPFS(text, timestamp) {
  if (!('storage' in navigator) || !navigator.storage.getDirectory) return false;
  try {
    const root = await navigator.storage.getDirectory();
    const folder = await root.getDirectoryHandle('ledgermate_backups', { create:true });
    const fh = await folder.getFileHandle('latest.json', { create:true }); // always overwrite
    const w = await fh.createWritable();
    await w.write(text);
    await w.close();
    return true;
  } catch (e) {
    console.warn('OPFS backup failed', e);
    return false;
  }
}

// 2) Multi-Location: user-selected folder (File System Access API)
async function writeToFolder(text) {
  if (!(state.dataFolderHandle && window.showDirectoryPicker)) return false; // existing handle is restored in your app
  try {
    const name = `${BACKUP_BASENAME}.json`; // stable rolling file
    const fh = await state.dataFolderHandle.getFileHandle(name, { create: true });
    const w  = await fh.createWritable();
    await w.write(text); await w.close();
    return true;
  } catch (e) {
    console.warn('Folder backup failed', e);
    return false;
  }
}

// 3) Fallback: IndexedDB (settings)
async function writeToIndexedDB(payload) {
  await put('settings', { key: 'lastAutoBackup', value: payload });
  // keep a small rolling list of timestamps for retention visibility
  const historyKey = 'autoBackupHistory';
  const metaHist = (state.settings && state.settings[historyKey]) || [];
  const next = [...metaHist, payload._createdAt].slice(-BACKUP_RETENTION);
  state.settings[historyKey] = next;
  await put('settings', { key: 'meta', value: state.settings });
  return true;
}

// ---- Public entry: autoBackup() ----
let autoBackupTimer = null;
async function performBackup() {
  const snapshot = packSnapshot({ meta: { reason: 'scheduled|event' } });
  if (!validateSnapshot(snapshot)) return;

  const txt = JSON.stringify(snapshot);

  // try all locations; we consider success if at least one succeeds
  const ts = snapshot._createdAt.replace(/[^0-9A-Za-z-_]/g, '-');

  const r1 = await writeToFolder(txt);
//  const r2 = await writeToOPFS(txt, ts);
  const r3 = await writeToIndexedDB(snapshot);

  if (window.LM_LocalBackup) {
    try {
      window.LM_LocalBackup.performBackup({ silent: true });
    } catch (e) {}
  }

  if (r1 || r3) {
    console.log('✅ Backup complete', { folder: r1, idb: r3 });
  } else {
    console.warn('❌ Backup failed: no location succeeded');
  }
}

// keep your existing call sites working
function autoBackup() {
  if (autoBackupTimer) clearTimeout(autoBackupTimer);
  autoBackupTimer = setTimeout(performBackup, 3000);
}

// ---- Scheduled 5-minute backups ----
let backupIntervalHandle = null;
function startBackupSchedule() {
  if (backupIntervalHandle) clearInterval(backupIntervalHandle);
  backupIntervalHandle = setInterval(performBackup, BACKUP_INTERVAL_MS);
}

// ---- Auto-restore on start (non-destructive merge) ----
async function tryAutoRestoreOnStart() {
  // 1) Prefer folder file if handle exists
  if (state.dataFolderHandle && window.showDirectoryPicker) {
    try {
      const fh = await state.dataFolderHandle.getFileHandle(`${BACKUP_BASENAME}.json`, { create: false });
      const file = await fh.getFile();
      const text = await file.text();
      const data = JSON.parse(text);
      if (validateSnapshot(data)) {
        await mergeRestore(data);
        console.log('🔄 Restored from folder backup');
        return true;
      }
    } catch (_) {}
  }
  // 2) Try OPFS (newest file)
  if ('storage' in navigator && navigator.storage.getDirectory) {
    try {
      const root = await navigator.storage.getDirectory();
      const parts = BACKUP_DIR_OPFS.split('/');
      let dir = root;
      for (const p of parts) dir = await dir.getDirectoryHandle(p, { create: true });
      const files = [];
      for await (const entry of dir.values()) {
        if (entry.kind === 'file' && entry.name.startsWith(BACKUP_BASENAME)) files.push(entry);
      }
      files.sort((a,b)=> a.name.localeCompare(b.name)); // newest last
      const last = files[files.length-1];
      if (last) {
        const f = await last.getFile();
        const text = await f.text();
        const data = JSON.parse(text);
        if (validateSnapshot(data)) {
          await mergeRestore(data);
          console.log('🔄 Restored from OPFS backup');
          return true;
        }
      }
    } catch (_) {}
  }
  // 3) Fallback: IndexedDB snapshot
  try {
    const last = (state.settings && state.settings.lastAutoBackup) || null;
    if (last && validateSnapshot(last)) {
      await mergeRestore(last);
      console.log('🔄 Restored from IndexedDB backup');
      return true;
    }
  } catch (_) {}
  return false;
}

// ----------------------------
// Set Data Folder (Native SAF + File System Access API)
// ----------------------------
async function setDataFolder(){
  if (window.LM_LocalBackup) {
    try {
      await window.LM_LocalBackup.selectFolder();
      return;
    } catch (e) {
      console.warn('LocalBackup selectFolder:', e);
      return;
    }
  }
  if (!window.showDirectoryPicker){
    if (window.LM_Dialog?.alert) await window.LM_Dialog.alert('Directory access is not supported in this browser.', 'Local Folder Backup');
    else showToast('Directory access not supported in this browser.', 'warning');
    return;
  }
  try{
    const dir = await window.showDirectoryPicker();
    state.dataFolderHandle = dir;
    await put('settings', {key:'dataFolderHandle', value:dir});
    document.getElementById('folderLabel').innerText = '✔';
  }catch(err){ console.warn(err); }
}

async function tryAutoLoadFolder(){
  if (!state.dataFolderHandle) return;
  try{
    const dir = state.dataFolderHandle; const files = [];
    for await (const entry of dir.values()){ if (entry.kind==='file' && (entry.name.endsWith('.json'))) files.push(entry); }
    if (!files.length) return;
    files.sort((a,b)=> (a.getFile ? 0:0)); // best-effort
    // pick newest by name (fallback)
    const candidate = files[files.length-1];
    const f = await candidate.getFile(); const txt = await f.text();
    if (candidate.name.endsWith('.csv')) await smartImportCSV(txt); else await fullImportJSONText(txt);
    document.getElementById('folderLabel').innerText = ` ${candidate.name}`;
  }catch(err){ console.warn('auto load folder failed', err); }
}

// ----------------------------
// Encryption helpers (Web Crypto)
// ----------------------------
async function deriveKeyFromPassphrase(passphrase, salt){
  const enc = new TextEncoder(); const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2', salt:enc.encode(salt), iterations:100000, hash:'SHA-256'}, keyMaterial, {name:'AES-GCM', length:256}, false, ['encrypt','decrypt']);
}
async function encryptJSON(obj, passphrase){
  const salt = uid('salt'); const key = await deriveKeyFromPassphrase(passphrase, salt); const iv = crypto.getRandomValues(new Uint8Array(12)); const enc = new TextEncoder(); const ct = await crypto.subtle.encrypt({name:'AES-GCM', iv}, key, enc.encode(JSON.stringify(obj))); return {salt, iv:Array.from(iv), ct:Array.from(new Uint8Array(ct))};
}
async function decryptJSON(payload, passphrase){
  const {salt, iv, ct} = payload; const key = await deriveKeyFromPassphrase(passphrase, salt); const dec = await crypto.subtle.decrypt({name:'AES-GCM', iv:new Uint8Array(iv)}, key, new Uint8Array(ct)); return JSON.parse(new TextDecoder().decode(dec));
}

// ----------------------------
// Live Intelligence Helpers (Category Rules / OCR / Voice / E2EE Unlock / Account Profiles / Reconcile)
// ----------------------------
async function aiCategorizeTransaction(tx){
  const text = `${tx?.note || ''} ${tx?.category || ''}`.trim();
  if (window.LM_CategoryRules && typeof window.LM_CategoryRules.apply === 'function') {
    const matched = window.LM_CategoryRules.apply(text);
    if (matched && matched.category) return matched.category;
  }
  const lower = text.toLowerCase();
  const rules = {
    'Food': ['restaurant','dinner','lunch','cafe','swiggy','zomato','coffee'],
    'Transport': ['uber','taxi','bus','train','metro','ola','fuel','petrol'],
    'Salary': ['salary','payroll','stipend','bonus'],
    'Bills & Utilities': ['electricity','water','broadband','jio','airtel','recharge'],
    'Shopping': ['amazon','flipkart','myntra','mall','store']
  };
  for (const k in rules) {
    for (const kw of rules[k]) {
      if (lower.includes(kw)) return k;
    }
  }
  return tx?.category || 'Other';
}

async function ocrScanReceipt(fileOrImage){
  if (window.LM_ReceiptOCR && typeof window.LM_ReceiptOCR.openModal === 'function') {
    window.LM_ReceiptOCR.openModal();
    if (fileOrImage && typeof window.LM_ReceiptOCR.handleFile === 'function') {
      await window.LM_ReceiptOCR.handleFile(fileOrImage);
    }
    return;
  }
  showToast('AI Receipt Scanner is loading — please try again shortly.', 'warning');
}

async function voiceAddTransaction(opts = {}){
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    if (window.LM_Dialog?.alert) await window.LM_Dialog.alert('Speech recognition is not supported in this browser.', 'Voice Input');
    else showToast('Speech recognition not supported in this browser.', 'warning');
    return;
  }
  if (!opts?.inPlace && !document.getElementById('addTxOverlay') && typeof openAddTransactionModal === 'function') {
    openAddTransactionModal();
  }
  try {
    const rec = new SpeechRec();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = async (ev) => {
      const transcript = ev?.results?.[0]?.[0]?.transcript || '';
      if (!transcript) return;
      const amtMatch = transcript.match(/(\d+(?:[.,]\d+)?)/);
      const amount = amtMatch ? parseFloat(amtMatch[1].replace(/,/g, '')) : '';
      const noteEl = document.getElementById('tx_note');
      const amtEl = document.getElementById('tx_amount');
      const catEl = document.getElementById('tx_category');
      if (amtEl && amount) amtEl.value = amount;
      if (noteEl) noteEl.value = transcript;
      const suggestedCat = await aiCategorizeTransaction({ note: transcript, category: catEl?.value || '' });
      if (catEl && suggestedCat) {
        const opt = Array.from(catEl.options || []).find(o => o.value.toLowerCase() === suggestedCat.toLowerCase());
        if (opt) catEl.value = opt.value;
      }
      showToast('🎙️ Captured voice entry: "' + transcript + '"', 'success');
    };
    rec.onerror = (err) => {
      showToast('Voice input error: ' + (err?.error || 'stopped'), 'warning');
    };
    rec.start();
    showToast('🎙️ Listening… speak e.g. "Spent 450 on Swiggy lunch"', 'info');
  } catch (e) {
    showToast('Unable to start microphone: ' + e.message, 'error');
  }
}

/* ── #1 Zero-Knowledge E2EE Cloud Unlock Modal ───────────────────── */
function openE2eeUnlockModal(detail) {
  if (typeof document === 'undefined') return;
  const existing = document.getElementById('lmE2eeUnlockOverlay');
  if (existing) existing.remove();

  const overlay = document.createElement('div');
  overlay.id = 'lmE2eeUnlockOverlay';
  overlay.className = 'modal-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.style.cssText = 'position:fixed;inset:0;z-index:10050;background:rgba(2,6,23,0.86);backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;padding:16px;';
  overlay.innerHTML = `
    <div style="width:100%;max-width:440px;background:var(--surface,#0f172a);border:1px solid var(--border,rgba(255,255,255,0.14));border-radius:16px;padding:22px;box-shadow:0 24px 60px rgba(0,0,0,0.6);">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
        <h3 style="margin:0;font-size:17px;font-weight:800;color:var(--text-1,#f8fafc);">🔐 Unlock Encrypted Cloud Sync</h3>
        <button type="button" id="e2eeUnlockCloseBtn" style="background:transparent;border:none;color:var(--text-2);font-size:20px;cursor:pointer;">✕</button>
      </div>
      <p style="margin:0 0 14px;font-size:13px;line-height:1.5;color:var(--text-2,#94a3b8);">
        Your cloud vault uses <strong>Zero-Knowledge End-to-End Encryption</strong>. Enter your Master Passphrase or Vault PIN to decrypt and restore your synced data on this device.
      </p>
      <div style="margin-bottom:12px;">
        <label style="display:block;font-size:11px;font-weight:700;text-transform:uppercase;color:var(--text-2);margin-bottom:6px;">Master Passphrase / Vault PIN</label>
        <input id="e2eePassphraseInput" type="password" autocomplete="current-password" placeholder="Enter your vault passphrase…"
          style="width:100%;box-sizing:border-box;padding:10px 12px;border-radius:10px;border:1px solid var(--border,rgba(255,255,255,0.16));background:var(--surface-2,#1e293b);color:var(--text-1,#f8fafc);font-size:14px;" />
      </div>
      <div id="e2eeUnlockErr" style="display:none;color:#fb7185;font-size:12px;margin-bottom:10px;"></div>
      <div style="display:flex;justify-content:flex-end;gap:10px;">
        <button type="button" id="e2eeUnlockLaterBtn" class="btn ghost">Later</button>
        <button type="button" id="e2eeUnlockSubmitBtn" class="btn primary">🔓 Unlock &amp; Sync</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  const inputEl = document.getElementById('e2eePassphraseInput');
  const errEl = document.getElementById('e2eeUnlockErr');
  const submitBtn = document.getElementById('e2eeUnlockSubmitBtn');
  setTimeout(() => inputEl?.focus(), 40);

  const close = () => {
    overlay.remove();
    try { window.LM_ScrollGuard?.sync?.(); } catch (e) {}
  };
  const snoozeAndClose = () => {
    window._lmE2eeModalSnoozedUntil = Date.now() + (30 * 60 * 1000);
    close();
    try { window.showToast?.('🔐 Cloud E2EE sync paused — tap Cloud Sync in Profile anytime to unlock.', 'info'); } catch (e) {}
  };
  document.getElementById('e2eeUnlockCloseBtn').onclick = snoozeAndClose;
  document.getElementById('e2eeUnlockLaterBtn').onclick = snoozeAndClose;
  try { window.LM_ScrollGuard?.sync?.(); } catch (e) {}

  const doUnlock = async () => {
    const pass = (inputEl?.value || '').trim();
    if (!pass) {
      errEl.textContent = 'Please enter your passphrase.';
      errEl.style.display = 'block';
      return;
    }
    errEl.style.display = 'none';
    submitBtn.disabled = true;
    submitBtn.textContent = '⏳ Decrypting…';
    try {
      const ok = await window.LM_CloudSync?.unlockE2EE?.(pass, detail?.salt || detail?.e2ee_salt);
      if (!ok) throw new Error('Passphrase incorrect or vault key derivation failed.');
      window._lmE2eeModalSnoozedUntil = 0;
      await window.LM_CloudSync?.load?.({ force: true });
      if (typeof window.LM_refreshAllUIAfterSync === 'function') await window.LM_refreshAllUIAfterSync();
      close();
      showToast('🔓 Zero-Knowledge Vault unlocked & synced!', 'success');
    } catch (err) {
      errEl.textContent = err?.message || 'Decryption failed — verify your passphrase.';
      errEl.style.display = 'block';
      submitBtn.disabled = false;
      submitBtn.textContent = '🔓 Unlock & Sync';
    }
  };
  submitBtn.onclick = doUnlock;
  inputEl?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); doUnlock(); }
    if (e.key === 'Escape') { e.preventDefault(); snoozeAndClose(); }
  });
}
window.openE2eeUnlockModal = openE2eeUnlockModal;

if (typeof window !== 'undefined' && window.LM_Bus && !window._lmE2eeBusWired) {
  window._lmE2eeBusWired = true;
  window.LM_Bus.on('lm:sync:e2ee-locked', (detail) => {
    if (detail && !detail.manual && window._lmE2eeModalSnoozedUntil && Date.now() < window._lmE2eeModalSnoozedUntil) {
      return;
    }
    openE2eeUnlockModal(detail || {});
  });
}

/* ── #10 Account Opening Balance & Profile Page Section ────────────── */
function openAccountOpeningBalanceModal(accountName) {
  const esc = typeof escapeHTML === 'function' ? escapeHTML : (s => String(s || ''));
  const acc = String(accountName || '').trim();
  if (!acc) return;
  const profiles = (state.settings && state.settings.accountProfiles) || {};
  const existing = profiles[acc] || { openingBalance: 0, asOfDate: '', type: '' };

  const formHtml = `
    <div class="lm-tool-page-wrap">
      <div class="lm-tool-top-head">
        <div>
          <h2 class="lm-tool-title">💰 Account Profile: ${esc(acc)}</h2>
          <p class="lm-tool-sub">Set an Opening Balance and optional As-Of Date so LedgerMate mirrors your real passbook balance.</p>
        </div>
        <button type="button" id="accProfCancel" class="lm-tool-btn-ghost">‹ Back to Reconcile</button>
      </div>
      <div class="lm-tool-card" style="display:flex;flex-direction:column;gap:12px;">
        <div>
          <label class="form-label">Opening Balance (₹)</label>
          <input id="accProfOpeningBal" class="form-input" type="number" step="0.01" value="${Number(existing.openingBalance || 0)}" placeholder="0.00" />
        </div>
        <div>
          <label class="form-label">Opening Balance As-Of Date (optional)</label>
          <input id="accProfAsOfDate" class="form-input" type="date" value="${esc(existing.asOfDate || '')}" />
          <div style="font-size:11.5px;color:var(--text-3);margin-top:4px;">Transactions recorded strictly before this date are ignored in balance roll-ups to prevent double-counting.</div>
        </div>
        <div>
          <label class="form-label">Account Type</label>
          <select id="accProfType" class="form-input">
            <option value="">Auto-detect</option>
            ${['Bank', 'Savings', 'Cash', 'Credit Card', 'Wallet', 'Demat'].map(t => `<option value="${t}" ${existing.type === t ? 'selected' : ''}>${t}</option>`).join('')}
          </select>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:6px;">
          <button type="button" id="accProfSave" class="lm-tool-btn-primary">💾 Save Profile</button>
        </div>
      </div>
    </div>
  `;

  const bindHandlers = () => {
    document.getElementById('accProfCancel')?.addEventListener('click', () => {
      openBalanceReconcileModal(acc);
    });
    document.getElementById('accProfSave')?.addEventListener('click', async () => {
      const openingBalance = parseFloat(document.getElementById('accProfOpeningBal')?.value || '0') || 0;
      const asOfDate = (document.getElementById('accProfAsOfDate')?.value || '').trim();
      const type = (document.getElementById('accProfType')?.value || '').trim();
      state.settings = state.settings || {};
      state.settings.accountProfiles = { ...(state.settings.accountProfiles || {}) };
      state.settings.accountProfiles[acc] = { openingBalance, asOfDate, type, updatedAt: new Date().toISOString() };
      settings.accountProfiles = state.settings.accountProfiles;
      await saveSettings();
      window.LM_CloudSync?.schedulePush?.('account-profile');
      renderAll();
      if (typeof renderDropdownManager === 'function') renderDropdownManager();
      showToast(`✅ Updated opening balance for ${acc}`, 'success');
      openBalanceReconcileModal(acc);
    });
  };

  const host = document.getElementById('reconcilePageContent');
  if (host && typeof window.LM_mountToolPage === 'function') {
    window.LM_mountToolPage('reconcile', host, formHtml, {
      title: 'Account Opening Balance',
      sub: acc,
      subpage: true
    });
    bindHandlers();
  } else if (typeof openModal === 'function') {
    openModal(`💰 Account Profile: ${esc(acc)}`, formHtml, bindHandlers);
  }
}
window.openAccountOpeningBalanceModal = openAccountOpeningBalanceModal;

/* ── #13 Account Balance Reconciliation Page ───────────────────────── */
function openBalanceReconcileModal(preselectAccount) {
  const esc = typeof escapeHTML === 'function' ? escapeHTML : (s => String(s || ''));
  const summaries = getAccountSummaries();
  const accounts = Object.keys(summaries);
  if (!accounts.length) {
    const host = document.getElementById('reconcilePageContent');
    if (host && typeof window.LM_mountToolPage === 'function') {
      window.LM_mountToolPage('reconcile', host, '<div class="lm-tool-page-wrap"><div class="lm-tool-card" style="text-align:center;color:var(--text-3);">No accounts found yet. Add an account or transaction first.</div></div>', {
        title: 'Reconcile Balance',
        subpage: true
      });
    } else {
      showToast('No accounts found to reconcile.', 'warning');
    }
    return;
  }
  const initialAcc = (preselectAccount && summaries[preselectAccount]) ? preselectAccount : accounts[0];

  const pageHtml = `
    <div class="lm-tool-page-wrap">
      <div class="lm-tool-top-head">
        <div>
          <h2 class="lm-tool-title">⚖️ Account Balance Reconciliation</h2>
          <p class="lm-tool-sub">Compare LedgerMate's book balance against your actual bank/passbook statement closing balance and post a one-click reconciliation adjustment if needed.</p>
        </div>
      </div>
      <div class="lm-tool-card" style="display:flex;flex-direction:column;gap:12px;">
        <div>
          <label class="form-label">Select Account</label>
          <select id="recAccountSelect" class="form-input">
            ${accounts.map(a => `<option value="${esc(a)}" ${a === initialAcc ? 'selected' : ''}>${esc(a)} (${fmtINR(summaries[a].balance || 0)})</option>`).join('')}
          </select>
        </div>
        <div>
          <label class="form-label">Actual Statement Closing Balance (₹)</label>
          <input id="recStmtBalance" class="form-input" type="number" step="0.01" placeholder="Enter balance shown on bank statement…" />
        </div>
        <div id="recResultBox" class="lm-tool-card-muted" style="font-size:13px;"></div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-top:4px;">
          <button type="button" id="recEditOpeningBtn" class="lm-tool-btn-ghost">💰 Edit Opening Balance</button>
          <button type="button" id="recPostAdjBtn" class="lm-tool-btn-primary" disabled>⚖️ Post Adjustment</button>
        </div>
      </div>
    </div>
  `;

  const bindRecHandlers = () => {
    const accEl = document.getElementById('recAccountSelect');
    const balEl = document.getElementById('recStmtBalance');
    const resEl = document.getElementById('recResultBox');
    const postBtn = document.getElementById('recPostAdjBtn');
    let lastCalc = null;

    const recalc = () => {
      const acc = accEl?.value || initialAcc;
      const raw = balEl?.value;
      if (raw === '' || raw == null || isNaN(parseFloat(raw))) {
        const bookBal = Number(summaries[acc]?.balance || 0);
        resEl.innerHTML = `<div>Book Balance: <strong>${esc(fmtINR(bookBal))}</strong></div><div style="color:var(--text-3);margin-top:4px;">Enter your bank statement balance above to compute variance.</div>`;
        postBtn.disabled = true;
        lastCalc = null;
        return;
      }
      const stmtBal = parseFloat(raw);
      if (window.LM_ReconciliationEngine && typeof window.LM_ReconciliationEngine.computeAccountVariance === 'function') {
        lastCalc = window.LM_ReconciliationEngine.computeAccountVariance(acc, stmtBal, summaries, state.transactions || []);
      } else {
        const bookBal = Number(summaries[acc]?.balance || 0);
        const variance = Math.round((stmtBal - bookBal) * 100) / 100;
        lastCalc = { account: acc, bookBalance: bookBal, statementBalance: stmtBal, variance, adjustmentType: variance >= 0 ? 'in' : 'out', adjustmentAmount: Math.abs(variance), status: Math.abs(variance) < 0.01 ? 'matched' : 'variance' };
      }

      const color = lastCalc.status === 'matched' ? '#10b981' : '#f59e0b';
      const label = lastCalc.status === 'matched'
        ? '✅ Perfectly Reconciled (₹0 variance)'
        : `${lastCalc.variance > 0 ? '📈 Unrecorded Credit' : '📉 Unrecorded Debit'}: ${fmtINR(lastCalc.adjustmentAmount)}`;
      resEl.innerHTML = `
        <div style="display:flex;justify-content:space-between;margin-bottom:4px;"><span>LedgerMate Book Balance:</span><strong>${esc(fmtINR(lastCalc.bookBalance))}</strong></div>
        <div style="display:flex;justify-content:space-between;margin-bottom:6px;"><span>Statement Closing Balance:</span><strong>${esc(fmtINR(lastCalc.statementBalance))}</strong></div>
        <div style="padding-top:6px;border-top:1px solid var(--lm-m3-divider);font-weight:700;color:${color};">${esc(label)}</div>
      `;
      postBtn.disabled = lastCalc.status === 'matched';
    };

    accEl?.addEventListener('change', recalc);
    balEl?.addEventListener('input', recalc);
    recalc();

    document.getElementById('recEditOpeningBtn')?.addEventListener('click', () => {
      const targetAcc = accEl?.value || initialAcc;
      openAccountOpeningBalanceModal(targetAcc);
    });
    postBtn?.addEventListener('click', async () => {
      if (!lastCalc || lastCalc.status === 'matched') return;
      const adjTx = {
        id: uid('tx'),
        date: nowISO(),
        type: lastCalc.adjustmentType,
        amount: lastCalc.adjustmentAmount,
        category: 'Adjustment',
        account: lastCalc.account,
        note: `⚖️ Balance Reconciliation Adjustment (${lastCalc.bookBalance} -> ${lastCalc.statementBalance})`,
        createdAt: nowISO1(),
        modifiedAt: nowISO1()
      };
      await put('transactions', adjTx);
      state.transactions.push(adjTx);
      renderAll();
      autoBackup();
      openBalanceReconcileModal(lastCalc.account);
      showToast(`✅ Posted reconciliation ${lastCalc.adjustmentType === 'in' ? 'credit' : 'debit'} of ${fmtINR(lastCalc.adjustmentAmount)} for ${lastCalc.account}`, 'success');
    });
  };

  const host = document.getElementById('reconcilePageContent');
  if (host && typeof window.LM_mountToolPage === 'function') {
    window.LM_mountToolPage('reconcile', host, pageHtml, {
      title: 'Reconcile Balance',
      sub: 'Compare Ledger vs Bank',
      subpage: true
    });
    bindRecHandlers();
  } else {
    openModal('⚖️ Account Balance Reconciliation', pageHtml, bindRecHandlers);
  }
}
window.openBalanceReconcileModal = openBalanceReconcileModal;

// ----------------------------
// Misc helpers
// ----------------------------
async function saveSettings(){
  const merged = { ...(state.settings || {}), ...settings };
  state.settings = merged;
  settings = merged;
  if (db) {
    try {
      await put('settings', { key:'meta',        value: merged });
      await put('settings', { key:'appSettings', value: merged });
    } catch(e) { console.warn('[LM] saveSettings failed:', e); }
  }
  localStorage.setItem('appSettings', JSON.stringify(merged));
  const uid = window.LM_Auth?.getCurrentUserId?.();
  if (uid) localStorage.setItem(`lm_u_${uid}_appSettings`, JSON.stringify(merged));
}


function onKpiRangeChange(e) {
  const v = e.target.value;
  const cf = document.getElementById('customFrom');
  const ct = document.getElementById('customTo');
  if (v === 'custom') {
    cf.classList.remove('hidden');
    ct.classList.remove('hidden');
  } else {
    cf.classList.add('hidden');
    ct.classList.add('hidden');
  }
  // Re-render KPIs based on current state.transactions and selected range
  renderKPIs();
}
 
 function toggleTheme() {
  /* Read from documentElement (html) — always the authoritative source */
  const currentTheme = document.documentElement.getAttribute('data-theme') ||
                       document.body.getAttribute('data-theme') || 'light';
  const newTheme = currentTheme === 'dark' ? 'light' : 'dark';

  /* Apply immediately to both html and body */
  document.documentElement.setAttribute('data-theme', newTheme);
  document.body.setAttribute('data-theme', newTheme);
  document.documentElement.classList.toggle('dark', newTheme === 'dark');
  document.documentElement.classList.toggle('dark-theme', newTheme === 'dark');
  document.body.classList.toggle('dark', newTheme === 'dark');
  document.body.classList.toggle('dark-theme', newTheme === 'dark');
  try { window.AndroidBridge?.setSystemBarTheme?.(newTheme === 'dark'); } catch (e) {}

  /* Keep BOTH settings objects & localStorage theme keys in sync */
  settings.theme = newTheme;
  if (window.state) state.settings = { ...(state.settings || {}), theme: newTheme };
  ['ledgerMate_theme', 'prep_theme', 'sr_theme', 'dsa_theme', 'ql_theme', 'react_prep_theme', 'theme'].forEach(k => {
    try { localStorage.setItem(k, newTheme); } catch (_) {}
  });

  /* Update icon */
  if (typeof updateThemeIconElements === 'function') {
    updateThemeIconElements(newTheme);
  } else {
    const iconValue = newTheme === 'dark' ? '🌙' : '☀️';
    ['themeIcon','themeBtn'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.textContent = iconValue;
    });
  }

  saveSettingsToStore();
  if (typeof window.LM_applyChartTheme === 'function') window.LM_applyChartTheme(newTheme);
  if (window.LM_Bus && typeof window.LM_Bus.emit === 'function') {
    window.LM_Bus.emit('lm:theme:changed', { theme: newTheme });
  }
  if (typeof renderCashflow === 'function') renderCashflow();
  if (typeof renderDoughnut === 'function') renderDoughnut();
  if (typeof renderBudgetChart === 'function') renderBudgetChart();
  if (typeof renderMonthlyBarChart === 'function') renderMonthlyBarChart();
  if (window.LM_DashboardUpgrade) {
    if (typeof window.LM_DashboardUpgrade.refresh === 'function') window.LM_DashboardUpgrade.refresh();
    else if (typeof window.LM_DashboardUpgrade.render === 'function') window.LM_DashboardUpgrade.render();
  }
  if (window._currentActivePage === 'settings' && typeof window.LM_renderSettingsPage === 'function') {
    window.LM_renderSettingsPage(window._lmSettingsView || 'main');
  } else if (window._currentActivePage === 'more' && typeof window.LM_renderMorePage === 'function') {
    window.LM_renderMorePage();
  }
}

/* ═══════════════════════════════════════════════
   STEALTH PRIVACY MODE (BALANCE MASKING)
═══════════════════════════════════════════════ */
function updatePrivacyButtonsUI(isPrivacy) {
  const btns = document.querySelectorAll('.privacy-toggle-btn, #btnPrivacyToggle');
  const icon = isPrivacy ? '🙈' : '👁️';
  btns.forEach(btn => {
    if (btn) {
      const label = btn.querySelector('.overview-tool-label');
      if (label || btn.classList.contains('overview-tool-btn')) {
        btn.innerHTML = `
          <span class="privacy-btn-icon">${icon}</span>
          <span class="overview-tool-label">Privacy</span>
          <div class="bpm-switch-pill ${isPrivacy ? 'active' : ''}">
            <span class="bpm-switch-knob"></span>
            <span class="bpm-switch-label">${isPrivacy ? 'ON' : 'OFF'}</span>
          </div>
        `;
      } else {
        btn.textContent = icon;
      }
      btn.title = isPrivacy ? 'Stealth Mode Active (Balances Masked)' : 'Toggle Balance Privacy (Stealth Mode)';
      btn.setAttribute('aria-pressed', isPrivacy ? 'true' : 'false');
    }
  });

  if (typeof window.LM_Bus !== 'undefined' && window.LM_Bus.emit) {
    window.LM_Bus.emit('lm:privacy:changed', { isPrivacy });
  }
}

window.LM_togglePrivacyMode = function() {
  const isPrivacy = document.body.classList.toggle('privacy-mode');
  try { window.LM_Haptic?.light(); } catch (e) {}
  updatePrivacyButtonsUI(isPrivacy);
  localStorage.setItem('lm_privacy_mode', isPrivacy ? '1' : '0');

  // Sync with native Android screenshot protection
  try {
    if (window.AndroidBridge && typeof window.AndroidBridge.setScreenSecurityEnabled === 'function') {
      const appLock = window.LM_Auth?.isAppLockEnabled?.() || false;
      window.AndroidBridge.setScreenSecurityEnabled(isPrivacy || appLock);
    }
  } catch (e) {}

  if (typeof showToast === 'function') {
    showToast(isPrivacy ? '🙈 Stealth Mode: Balances Masked' : '👁️ Balance Privacy Disabled', 'info', 2200);
  }
};

// Initialize Stealth Privacy State on Startup
(function initPrivacyState() {
  const isPrivacy = localStorage.getItem('lm_privacy_mode') === '1';
  if (isPrivacy) {
    document.body.classList.add('privacy-mode');
  }
  const updateIcon = () => {
    updatePrivacyButtonsUI(isPrivacy);
    try {
      const appLock = window.LM_Auth?.isAppLockEnabled?.() || false;
      window.AndroidBridge?.setScreenSecurityEnabled?.(Boolean(isPrivacy || appLock));
    } catch (_) {}
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', updateIcon);
  } else {
    updateIcon();
  }
})();

window.LM_toggleDashMoreActions = function () {
  const wrap = document.getElementById('dashQuickActionsWrap');
  const btn = document.getElementById('dashMoreToolsBtn');
  const lbl = document.getElementById('dashMoreToolsLabel');
  if (!wrap) return;
  const expanded = wrap.classList.toggle('lm-expanded');
  if (btn) btn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
  if (lbl) lbl.textContent = expanded ? 'Less' : 'More (6)';
  try { window.LM_Haptic?.selection?.(); } catch (_) {}
};

function saveSettingsToStore() {
  const merged = { ...(state.settings || {}), ...settings, theme: settings.theme || state.settings?.theme || 'light' };

  /* Determine current user — fall back to 'default' for single-user mode */
  const userId = window.LM_Auth?.getCurrentUserId?.() || 'default';
  const idbKey = `${userId}_appSettings`;

  /* Write to IDB under user-scoped key so each user has independent settings */
  if (db) {
    try {
      const t = db.transaction(['settings'], 'readwrite').objectStore('settings');
      t.put({ key: idbKey, value: merged });
    } catch (e) {
      console.warn('[LM] saveSettingsToStore IDB write failed:', e);
    }
  }

  /* Write ONLY to per-user localStorage key — never to the global bare key */
  localStorage.setItem(`lm_u_${userId}_appSettings`, JSON.stringify(merged));

  /* Keep state.settings current */
  if (window.state) state.settings = merged;
  settings = merged;
}
async function clearAllData() {
  if (!db) {
    console.error("Database not initialized.");
    return;
  }
  autoBackup();
  const ok1 = window.LM_Dialog?.confirm
    ? await window.LM_Dialog.confirm('This will permanently delete YOUR financial data on this account.', { title: 'Clear All Data', confirmText: 'Continue' })
    : confirm('This will permanently delete YOUR financial data. Are you sure?');
  if (!ok1) return;
  const ok2 = window.LM_Dialog?.confirm
    ? await window.LM_Dialog.confirm('Last chance! All local records and cloud tombstones will be erased. Proceed?', { title: 'Confirm Permanent Erase', confirmText: 'Erase Everything' })
    : confirm('Last chance! This cannot be undone.');
  if (!ok2) return;

  const profileId = window.LM_Auth?.getCurrentUserId() || null;
  const userDataStores = [
    'transactions', 'budgets', 'loans', 'reminders', 'savings',
    'investments', 'recurringTransactions', 'audit_logs', 'auditLog',
    'trips', 'trip_routes', 'credentials', 'notes', 'note_versions',
    'note_attachments', 'note_folders', 'emi_loans', 'net_worth_snapshots',
    'allocation_targets', 'sip_plan', 'credit_cards', 'vehicles',
    'receipt_attachments', 'businesses', 'business_transactions',
    'stock_holdings', 'stock_portfolios', 'stock_transactions',
    'category_rules_store', 'bill_splits_store', 'savings_goals',
    'subscriptions', 'fd_rd', 'tx_templates', 'dashboard_config'
  ];

  if (profileId) {
    /* Delete only current user's records & emit tombstones so cloud sync honors deletion */
    userDataStores.forEach(storeName => {
      if (!db.objectStoreNames.contains(storeName)) return;
      const txn = db.transaction(storeName, 'readwrite');
      const store = txn.objectStore(storeName);
      const req = store.openCursor();
      req.onsuccess = (e) => {
        const cursor = e.target.result;
        if (cursor) {
          const val = cursor.value;
          if (!val?.profile || val.profile === profileId) {
            if (val && val.id != null && window.LM_CloudSync?.addTombstone) {
              window.LM_CloudSync.addTombstone(storeName, val.id);
            }
            cursor.delete();
          }
          cursor.continue();
        }
      };
    });
    Object.keys(localStorage).filter(k => k.startsWith(`lm_u_${profileId}_`))
      .forEach(k => localStorage.removeItem(k));
  } else {
    Array.from(db.objectStoreNames).forEach(storeName => {
      const txn = db.transaction(storeName, 'readwrite');
      txn.objectStore(storeName).clear();
    });
  }

  userDataStores.forEach(k => {
    if (Array.isArray(state[k])) state[k] = [];
  });
  state.users = [];
  state.notifications = [];
  state.rewards = [];
  state.routes = [];
  state.essentials_settings = {};
  renderAll();
  showToast('Your data cleared', 'success');
}
// --- Recurring Transactions Engine (Exact schedule advancement, zero daily duplication) ---
function _advanceRecurDateISO(dateStr, freq) {
  const parts = String(dateStr || '').slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return null;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  const f = String(freq || '').toLowerCase();
  if (f === 'daily') d.setDate(d.getDate() + 1);
  else if (f === 'weekly') d.setDate(d.getDate() + 7);
  else if (f === 'monthly') {
    const day = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + 1);
    const maxDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(day, maxDay));
  } else if (f === 'yearly') {
    d.setFullYear(d.getFullYear() + 1);
  } else {
    return null;
  }
  const pad = n => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

function processRecurringTransactions() {
  const today = nowISO();
  const originDates = new Set(
    (state.transactions || [])
      .filter(x => x && x.recurringOrigin && x.date)
      .map(x => `${x.recurringOrigin}__${x.date}`)
  );
  const skippedKeys = new Set(Array.isArray(state.settings?.skippedRecurringOccurrences) ? state.settings.skippedRecurringOccurrences : []);
  const autoPost = state.settings?.autoPostRecurring === true;
  const pendingQueue = [];
  let autoAddedTotal = 0;

  const seenRecurringIds = new Set();
  const recurringSources = [];
  (state.transactions || []).forEach(t => {
    if (!t || !t.recurrence || !t.id || t.recurringOrigin) return;
    seenRecurringIds.add(String(t.id));
    recurringSources.push({ src: t, store: 'transactions' });
  });
  (state.recurringTransactions || []).forEach(rt => {
    if (!rt || !rt.recurrence || !rt.id) return;
    if (rt.originalTxId && seenRecurringIds.has(String(rt.originalTxId))) return;
    recurringSources.push({ src: rt, store: 'recurringTransactions' });
  });

  recurringSources.forEach(({ src: t, store: srcStore }) => {
    const freq = String(t.recurrence).toLowerCase();
    if (freq === 'none' || !['daily', 'weekly', 'monthly', 'yearly'].includes(freq)) return;

    let cursor = t.lastProcessedDate || t.date;
    if (!cursor) return;
    let nextDate = _advanceRecurDateISO(cursor, freq);
    let added = 0;
    let steps = 0;

    while (nextDate && nextDate <= today && steps < 24) {
      const occKey = `${t.id}__${nextDate}`;
      if (!originDates.has(occKey) && !skippedKeys.has(occKey)) {
        if (autoPost) {
          const newTx = {
            ...t,
            id: uid('tx'),
            date: nextDate,
            recurringOrigin: t.id,
            createdAt: nowISO1(),
            modifiedAt: nowISO1()
          };
          delete newTx.recurrence;
          delete newTx.lastProcessedDate;
          originDates.add(occKey);
          state.transactions.push(newTx);
          put('transactions', newTx).catch(() => {});
          t.lastProcessedDate = nextDate;
          added++;
          autoAddedTotal++;
        } else {
          pendingQueue.push({
            occKey,
            originTxId: t.id,
            date: nextDate,
            type: t.type || 'out',
            amount: Number(t.amount || 0),
            category: t.category || 'Other',
            account: t.account || 'Cash',
            note: t.note || 'Recurring entry',
            recurrence: freq
          });
        }
      } else if (autoPost) {
        t.lastProcessedDate = nextDate;
      }
      steps++;
      nextDate = _advanceRecurDateISO(nextDate, freq);
    }

    if (added > 0) {
      put(srcStore, t).catch(() => {});
    }
  });

  window._lmPendingRecurringQueue = pendingQueue;

  if (autoAddedTotal > 0) {
    renderAll();
    autoBackup();
    showToast(`Recurring transaction added (${autoAddedTotal}x)!`, 'info');
  }
  if (typeof window._renderRecurringQueueBanner === 'function') {
    window._renderRecurringQueueBanner();
  }
}

window._renderRecurringQueueBanner = function () {
  if (typeof document === 'undefined') return;
  const banner = document.getElementById('txRecurringQueueBanner');
  if (!banner) return;
  const queue = Array.isArray(window._lmPendingRecurringQueue) ? window._lmPendingRecurringQueue : [];
  const autoPost = state.settings?.autoPostRecurring === true;
  if (!queue.length) {
    banner.style.display = 'none';
    banner.innerHTML = '';
    return;
  }
  const esc = typeof escapeHTML === 'function' ? escapeHTML : (s => String(s || ''));
  const totalDue = queue.reduce((s, q) => s + Number(q.amount || 0), 0);
  banner.style.display = 'block';
  banner.innerHTML = `
    <div style="margin-bottom:14px;padding:14px 16px;border-radius:14px;background:rgba(56,189,248,0.08);border:1px solid rgba(56,189,248,0.28);">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
        <div>
          <strong style="font-size:14px;color:var(--text-1);">🔁 ${queue.length} Due Recurring Transaction${queue.length > 1 ? 's' : ''} Pending Confirmation</strong>
          <div style="font-size:12px;color:var(--text-2);margin-top:2px;">Total due: <strong>${esc(fmtINR(totalDue))}</strong> • Review before posting to ledger</div>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <label style="display:flex;align-items:center;gap:6px;font-size:11.5px;color:var(--text-2);cursor:pointer;">
            <input type="checkbox" ${autoPost ? 'checked' : ''} onchange="window.toggleAutoPostRecurring?.()" /> Auto-Post Future Bills
          </label>
          <button type="button" class="btn primary" style="padding:6px 12px;font-size:12px;" onclick="window.confirmAllPendingRecurring?.()">✓ Post All (${queue.length})</button>
        </div>
      </div>
      <div style="display:flex;flex-direction:column;gap:6px;max-height:190px;overflow-y:auto;">
        ${queue.slice(0, 8).map((item, idx) => `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:8px 10px;border-radius:10px;background:rgba(15,23,42,0.55);border:1px solid rgba(255,255,255,0.07);font-size:12.5px;">
            <div style="min-width:0;">
              <strong style="color:var(--text-1);">${esc(item.note)}</strong>
              <span style="color:var(--text-3);margin-left:6px;">${esc(item.category)} • ${esc(item.account)} • ${esc(item.date)} (${esc(item.recurrence)})</span>
            </div>
            <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
              <strong style="color:${item.type === 'in' ? 'var(--teal)' : 'var(--rose)'};">${item.type === 'in' ? '+' : '-'}${esc(fmtINR(item.amount))}</strong>
              <button type="button" class="btn primary" style="padding:4px 9px;font-size:11px;" onclick="window.confirmPendingRecurring?.(${idx})">Post</button>
              <button type="button" class="btn ghost" style="padding:4px 8px;font-size:11px;" onclick="window.skipPendingRecurring?.(${idx})">Skip</button>
            </div>
          </div>
        `).join('')}
      </div>
    </div>
  `;
};

window.confirmPendingRecurring = async function (idx) {
  const queue = window._lmPendingRecurringQueue || [];
  const item = queue[idx];
  if (!item) return;
  const origin = (state.transactions || []).find(x => x && x.id === item.originTxId);
  const newTx = {
    ...(origin || {}),
    id: uid('tx'),
    date: item.date,
    type: item.type,
    amount: item.amount,
    category: item.category,
    account: item.account,
    note: item.note,
    recurringOrigin: item.originTxId,
    createdAt: nowISO1(),
    modifiedAt: nowISO1()
  };
  delete newTx.recurrence;
  delete newTx.lastProcessedDate;
  await put('transactions', newTx);
  state.transactions.push(newTx);
  if (origin) {
    origin.lastProcessedDate = item.date;
    await put('transactions', origin).catch(() => {});
  }
  queue.splice(idx, 1);
  renderAll();
  autoBackup();
  window._renderRecurringQueueBanner?.();
  showToast(`✅ Posted recurring entry: ${item.note}`, 'success');
};

window.confirmAllPendingRecurring = async function () {
  const queue = (window._lmPendingRecurringQueue || []).slice();
  if (!queue.length) return;
  for (let i = 0; i < queue.length; i++) {
    const item = queue[i];
    const origin = (state.transactions || []).find(x => x && x.id === item.originTxId);
    const newTx = {
      ...(origin || {}),
      id: uid('tx'),
      date: item.date,
      type: item.type,
      amount: item.amount,
      category: item.category,
      account: item.account,
      note: item.note,
      recurringOrigin: item.originTxId,
      createdAt: nowISO1(),
      modifiedAt: nowISO1()
    };
    delete newTx.recurrence;
    delete newTx.lastProcessedDate;
    await put('transactions', newTx);
    state.transactions.push(newTx);
    if (origin && (!origin.lastProcessedDate || origin.lastProcessedDate < item.date)) {
      origin.lastProcessedDate = item.date;
      await put('transactions', origin).catch(() => {});
    }
  }
  window._lmPendingRecurringQueue = [];
  renderAll();
  autoBackup();
  window._renderRecurringQueueBanner?.();
  showToast(`✅ Posted ${queue.length} recurring transaction${queue.length > 1 ? 's' : ''}!`, 'success');
};

window.skipPendingRecurring = async function (idx) {
  const queue = window._lmPendingRecurringQueue || [];
  const item = queue[idx];
  if (!item) return;
  state.settings = state.settings || {};
  const list = Array.isArray(state.settings.skippedRecurringOccurrences) ? state.settings.skippedRecurringOccurrences : [];
  if (!list.includes(item.occKey)) list.push(item.occKey);
  state.settings.skippedRecurringOccurrences = list.slice(-200);
  settings.skippedRecurringOccurrences = state.settings.skippedRecurringOccurrences;
  await saveSettings();
  queue.splice(idx, 1);
  window._renderRecurringQueueBanner?.();
  showToast(`Skipped ${item.note} (${item.date})`, 'info');
};

window.toggleAutoPostRecurring = async function () {
  state.settings = state.settings || {};
  state.settings.autoPostRecurring = !state.settings.autoPostRecurring;
  settings.autoPostRecurring = state.settings.autoPostRecurring;
  await saveSettings();
  showToast(state.settings.autoPostRecurring ? '🔁 Auto-Post enabled for recurring bills' : '👁️ Confirmation Queue enabled for recurring bills', 'info');
  processRecurringTransactions();
};
function nowISO1() {
  return new Date().toISOString(); //  full ISO with time
}
const searchInput = document.getElementById('searchTx');
const suggestionsBox = document.getElementById('searchSuggestions');
let activeIndex = -1;
let _txSearchDebounceTimer = null;

function _lmScheduleTxSearch() {
  if (_txSearchDebounceTimer) clearTimeout(_txSearchDebounceTimer);
  const qNow = searchInput?.value?.trim?.() || '';
  const clearBtn = document.getElementById('txSearchClearBtn');
  if (clearBtn) clearBtn.style.display = qNow ? 'flex' : 'none';

  _txSearchDebounceTimer = setTimeout(() => {
    _txSearchDebounceTimer = null;
    if (window._lmTxLedgerState) {
      window._lmTxLedgerState.visibleLimit = window._lmTxLedgerState.pageSize || 50;
    }
    refreshRecentList(true);
    if (document.activeElement === searchInput) {
      updateSuggestions();
    }
  }, 140);
}
window._lmScheduleTxSearch = _lmScheduleTxSearch;

function updateSuggestions() {
  if (!searchInput || !suggestionsBox) return;
  const q = searchInput.value.toLowerCase().trim();
  if (!q) {
    suggestionsBox.classList.add('hidden');
    return;
  }

  const esc = typeof escapeHtml === 'function' ? escapeHtml : (s => String(s == null ? '' : s));
  let suggestions = [];
  let txMatches = [];

  if (window.LM_TransactionService && typeof window.LM_TransactionService.getSuggestions === 'function') {
    const res = window.LM_TransactionService.getSuggestions(state.transactions || [], q, 5);
    suggestions = res.suggestions;
    txMatches = res.txMatches;
  }

  if (!suggestions.length && !txMatches.length) {
    suggestionsBox.classList.add('hidden');
    return;
  }

  suggestionsBox.innerHTML = `
    ${suggestions.map((s, i) => `
      <div class="suggestion" data-index="${i}" data-text="${esc(s.text)}">
        <div class="suggestion-keyword">
          <span>🔍</span>
          <span>${esc(s.text)}</span>
        </div>
      </div>
    `).join('')}
    ${txMatches.map((t, i) => `
      <div class="suggestion" data-index="${suggestions.length + i}" data-text="${esc(t.note || t.category || '')}">
        <div class="suggestion-tx-title">
          <span>${esc(t.note || '(No Note)')}</span>
          <span class="${t.type === 'in' ? 'suggestion-tx-amount-in' : 'suggestion-tx-amount-out'}">
            ${t.type === 'in' ? '+' : '-'}${esc(fmtINR(t.amount))}
          </span>
        </div>
        <div class="suggestion-tx-meta">
          <span>${esc(t.category || 'Uncategorized')}</span>
          <span>•</span>
          <span>${esc(t.account || 'Account')}</span>
          <span>•</span>
          <span>${esc(t.date || '')}</span>
        </div>
      </div>
    `).join('')}
  `;
  suggestionsBox.classList.remove('hidden');
  activeIndex = -1;

  suggestionsBox.querySelectorAll('.suggestion').forEach(el => {
    el.onclick = () => selectSuggestion(el.dataset.text);
  });
}

function selectSuggestion(text) {
  if (!searchInput) return;
  searchInput.value = text;
  if (suggestionsBox) suggestionsBox.classList.add('hidden');
  if (window._lmTxLedgerState) window._lmTxLedgerState.visibleLimit = window._lmTxLedgerState.pageSize || 50;
  refreshRecentList(true);
}

function highlightSuggestion(index) {
  if (!suggestionsBox) return;
  const items = suggestionsBox.querySelectorAll('.suggestion');
  items.forEach((el, i) => {
    el.classList.toggle('active', i === index);
  });
}

if (searchInput) {
  searchInput.addEventListener('keydown', (e) => {
    const items = suggestionsBox ? suggestionsBox.querySelectorAll('.suggestion') : [];
    if (!items.length) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      activeIndex = (activeIndex + 1) % items.length;
      highlightSuggestion(activeIndex);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      activeIndex = (activeIndex - 1 + items.length) % items.length;
      highlightSuggestion(activeIndex);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (activeIndex >= 0 && items[activeIndex]) {
        selectSuggestion(items[activeIndex].dataset.text);
      }
    } else if (e.key === 'Escape') {
      suggestionsBox?.classList.add('hidden');
    }
  });

  searchInput.addEventListener('focus', () => {
    if (searchInput.value.trim().length > 0) updateSuggestions();
  });
  searchInput.addEventListener('blur', () => setTimeout(() => suggestionsBox?.classList.add('hidden'), 200));
}

function getAccountSummaries() {
  const summaries = {};
  const profiles = (state.settings && state.settings.accountProfiles) || {};

  const ensureAcc = (name) => {
    const k = String(name || 'Cash').trim() || 'Cash';
    if (!summaries[k]) {
      const prof = profiles[k] || {};
      const openBal = Number(prof.openingBalance || 0) || 0;
      summaries[k] = {
        income: 0,
        expense: 0,
        openingBalance: openBal,
        asOfDate: prof.asOfDate || '',
        typeOverride: prof.type || '',
        balance: openBal
      };
    }
    return summaries[k];
  };

  // Pre-fill configured accounts from dropdowns + profile entries
  const configuredAccounts = (state.dropdowns && Array.isArray(state.dropdowns.accounts))
    ? state.dropdowns.accounts
    : ['Cash', 'Bank', 'Savings'];

  configuredAccounts.forEach(acc => {
    if (acc && typeof acc === 'string' && acc.trim()) ensureAcc(acc.trim());
  });
  Object.keys(profiles).forEach(acc => {
    if (acc && acc.trim()) ensureAcc(acc.trim());
  });

  const txs = Array.isArray(state.transactions) ? state.transactions : [];
  txs.forEach(t => {
    const rawAccount = (t.account || t.accountName || 'Cash').trim();
    const srcSummary = ensureAcc(rawAccount);
    const txDate = String(t.date || '').slice(0, 10);

    const amt = parseFloat(String(t.amount || 0).replace(/,/g, '')) || 0;
    const type = String(t.type || '').toLowerCase();

    const applyToSrc = !(srcSummary.asOfDate && txDate && txDate < srcSummary.asOfDate);

    // Credits / Incomes / Deposits
    if (type === 'in' || type === 'income' || type === 'credit' || type === 'cr' || type === 'deposit') {
      if (applyToSrc) {
        srcSummary.income += amt;
        srcSummary.balance += amt;
      }
    }
    // Debits / Expenses / Withdrawals
    else if (type === 'out' || type === 'expense' || type === 'debit' || type === 'dr' || type === 'withdraw' || type === 'withdrawal') {
      if (applyToSrc) {
        srcSummary.expense += amt;
        srcSummary.balance -= amt;
      }
    }
    // Transfers (debit source account, credit destination account)
    else if (type === 'transfer') {
      if (applyToSrc) {
        srcSummary.expense += amt;
        srcSummary.balance -= amt;
      }
      const destAccount = (t.toAccount || t.transferTo || '').trim();
      if (destAccount) {
        const destSummary = ensureAcc(destAccount);
        const applyToDest = !(destSummary.asOfDate && txDate && txDate < destSummary.asOfDate);
        if (applyToDest) {
          destSummary.income += amt;
          destSummary.balance += amt;
        }
      }
    }
  });

  return summaries;
}

function renderAccountSummaries() {
  const summaries = getAccountSummaries();
  const container = document.getElementById('accountSummaries');
  if (!container) return;
  container.innerHTML = '';

  const accounts = Object.keys(summaries);
  if (!accounts.length) {
    container.innerHTML = `
      <div style="grid-column:1/-1;text-align:center;padding:24px;color:var(--text-3);font-size:13px;">
        No account data found. Add transactions to see account balances.
      </div>
    `;
    return;
  }

  const totalPositive = Math.max(1, accounts.reduce((s, a) => s + Math.max(0, Number(summaries[a].balance || 0)), 0));

  function getAccountMeta(accName, overrideType) {
    const n = (accName || '').toLowerCase();
    let icon = '💼';
    let type = overrideType || 'Account';
    if (n.includes('hdfc') || n.includes('icici') || n.includes('kotak')) icon = '🏛️';
    else if (n.includes('sbi') || n.includes('axis') || n.includes('bank')) icon = '🏦';
    else if (n.includes('cash') || n.includes('wallet') || n.includes('paytm')) icon = '💵';
    else if (n.includes('credit') || n.includes('card')) icon = '💳';
    else if (n.includes('zerodha') || n.includes('groww') || n.includes('demat') || n.includes('stock')) icon = '📈';

    if (!overrideType) {
      if (n.includes('hdfc') || n.includes('sbi') || n.includes('icici') || n.includes('axis') || n.includes('kotak') || n.includes('bank')) type = 'Bank';
      else if (n.includes('cash') || n.includes('wallet') || n.includes('paytm')) type = 'Cash';
      else if (n.includes('credit') || n.includes('card')) type = 'Card';
      else if (n.includes('zerodha') || n.includes('groww') || n.includes('demat') || n.includes('stock')) type = 'Demat';
    }
    return { icon, type };
  }

  for (const account of accounts) {
    const summary = summaries[account];
    const { icon, type } = getAccountMeta(account, summary.typeOverride);
    const balance = Number(summary.balance || 0);
    const openingBal = Number(summary.openingBalance || 0);
    const sharePct = totalPositive > 0
      ? Math.min(100, Math.max(0, Math.round((Math.max(0, balance) / totalPositive) * 100)))
      : 0;
    const safeAccount = (typeof escapeHTML === 'function' ? escapeHTML(account) : account).replace(/'/g, "\\'");

    const card = document.createElement('div');
    card.className = 'acc-tile-card';
    card.title = `View all transactions for ${account}`;
    card.onclick = () => window.LM_filterTxByAccount(account);

    card.innerHTML = `
      <div class="acc-tile-top">
        <div class="acc-tile-info">
          <div class="acc-tile-icon">${icon}</div>
          <div class="acc-tile-name">${typeof escapeHTML === 'function' ? escapeHTML(account) : account}</div>
        </div>
        <div style="display:flex;align-items:center;gap:6px;">
          <button type="button" class="acc-tile-edit-bal" onclick="event.stopPropagation(); window.openAccountOpeningBalanceModal?.('${safeAccount}')" title="Set Opening Balance for ${typeof escapeHTML === 'function' ? escapeHTML(account) : account}" style="background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.12);border-radius:6px;padding:2px 6px;font-size:11px;cursor:pointer;color:var(--text-2);">💰</button>
          <span class="acc-tile-badge">${typeof escapeHTML === 'function' ? escapeHTML(type) : type}</span>
        </div>
      </div>

      <div class="acc-tile-bal acc-bal" data-amount="${balance}" style="color:${balance >= 0 ? 'var(--teal)' : 'var(--rose)'};">
        ${typeof fmtINR === 'function' ? fmtINR(balance) : ('₹' + balance.toLocaleString('en-IN'))}
      </div>
      ${openingBal !== 0 ? `<div style="font-size:10.5px;color:var(--text-3);margin:-2px 0 6px;">Open: ${typeof fmtINR === 'function' ? fmtINR(openingBal) : ('₹' + openingBal)}${summary.asOfDate ? ' · as of ' + (typeof escapeHTML === 'function' ? escapeHTML(summary.asOfDate) : summary.asOfDate) : ''}</div>` : ''}

      <div class="acc-tile-bar-wrap" title="${sharePct}% of liquid assets">
        <div class="acc-tile-bar-fill" style="width:${sharePct}%;"></div>
      </div>

      <div class="acc-tile-chips">
        <span class="chip income" onclick="event.stopPropagation(); window.LM_filterTxByAccountAndType('${safeAccount}', 'in')" style="cursor:pointer; padding:3px 8px; font-size:11px;" title="View credits for ${typeof escapeHTML === 'function' ? escapeHTML(account) : account}">
          + <span class="acc-bal" data-amount="${summary.income}">${typeof fmtINR === 'function' ? fmtINR(summary.income) : ('₹' + summary.income)}</span>
        </span>
        <span class="chip expense" onclick="event.stopPropagation(); window.LM_filterTxByAccountAndType('${safeAccount}', 'out')" style="cursor:pointer; padding:3px 8px; font-size:11px;" title="View debits for ${typeof escapeHTML === 'function' ? escapeHTML(account) : account}">
          - <span class="acc-bal" data-amount="${summary.expense}">${typeof fmtINR === 'function' ? fmtINR(summary.expense) : ('₹' + summary.expense)}</span>
        </span>
      </div>
    `;

    container.appendChild(card);
  }
}
// ====================== STEP 7: Sync Drive to IndexedDB ======================
async function syncDriveToIndexedDB(driveData) {
  try {
    console.log("🔄 Syncing Drive data to IndexedDB...");

    const dbStores = Array.from(db.objectStoreNames); // existing IDB stores

    for (const store of Object.keys(driveData)) {

      // ⚠️ Skip unknown / missing stores
      if (!dbStores.includes(store)) {
        console.warn(`⛔ Skipping unknown store: ${store}`);
        continue;
      }

      // ⚠️ Skip settings if you don't want to overwrite local settings
      if (store === "settings") continue;

      await put(store, driveData[store]);
    }

    console.log("✅ Drive data synced to IndexedDB");

  } catch (err) {
    console.error("❌ Sync failed:", err);
  }
}
async function FinalJson(){
  const userId = window.LM_Auth?.getCurrentUserId?.() || 'default';
  const readStoreOrState = async (storeName, fallback) => {
    try {
      if (typeof getAll === 'function' && window.db && window.db.objectStoreNames.contains(storeName)) {
        const rows = await getAll(storeName);
        if (Array.isArray(rows)) return rows;
      }
    } catch (e) {}
    return fallback;
  };

  const [
    transactionsDb, budgetsDb, loansDb, remindersDb, dropdownsDb,
    usersDb, savingsDb, investmentsDb, tripsDb, tripRoutesDb,
    credentialsDb, notesDb, noteFoldersDb, noteAttachmentsDb, noteVersionsDb,
    emiLoansDb, netWorthDb, allocationDb, sipPlanDb, essentialsDb,
    savingsGoalsDb, subscriptionsDb, fdRdDb, txTemplatesDb, dashboardConfigDb,
    recurringDb, auditLogsDb, creditCardsDb, vehiclesDb, businessesDb,
    businessTxDb, receiptAttachmentsDb
  ] = await Promise.all([
    readStoreOrState('transactions', state.transactions || []),
    readStoreOrState('budgets', state.budgets || []),
    readStoreOrState('loans', state.loans || []),
    readStoreOrState('reminders', state.reminders || []),
    readStoreOrState('dropdowns', null),
    readStoreOrState('users', state.users || []),
    readStoreOrState('savings', state.savings || []),
    readStoreOrState('investments', state.investments || []),
    readStoreOrState('trips', state.trips || []),
    readStoreOrState('trip_routes', state.routes || state.trip_routes || []),
    readStoreOrState('credentials', state.credentials || []),
    readStoreOrState('notes', state.notes || []),
    readStoreOrState('note_folders', state.note_folders || []),
    readStoreOrState('note_attachments', state.note_attachments || []),
    readStoreOrState('note_versions', state.note_versions || []),
    readStoreOrState('emi_loans', state.emi_loans || []),
    readStoreOrState('net_worth_snapshots', state.net_worth_snapshots || []),
    readStoreOrState('allocation_targets', state.allocation_targets || []),
    readStoreOrState('sip_plan', state.sip_plan || []),
    readStoreOrState('essentials_settings', null),
    readStoreOrState('savings_goals', state.savings_goals || []),
    readStoreOrState('subscriptions', state.subscriptions || []),
    readStoreOrState('fd_rd', state.fd_rd || []),
    readStoreOrState('tx_templates', state.tx_templates || []),
    readStoreOrState('dashboard_config', null),
    readStoreOrState('recurringTransactions', []),
    readStoreOrState('audit_logs', state.audit_logs || []),
    readStoreOrState('credit_cards', state.credit_cards || []),
    readStoreOrState('vehicles', state.vehicles || []),
    readStoreOrState('businesses', state.businesses || []),
    readStoreOrState('business_transactions', state.business_transactions || []),
    readStoreOrState('receipt_attachments', state.receipt_attachments || [])
  ]);

  const dropdownsResolved = (Array.isArray(dropdownsDb) && dropdownsDb[0])
    ? dropdownsDb[0]
    : (state.dropdowns || {});
  const essentialsResolved = Array.isArray(essentialsDb) && essentialsDb.length > 0
    ? essentialsDb.reduce((acc, x) => (x && x.key ? { ...acc, [x.key]: x.value } : acc), {})
    : (state.essentials_settings || {});
  const dashboardConfigResolved = (Array.isArray(dashboardConfigDb) && dashboardConfigDb[0])
    ? dashboardConfigDb[0]
    : (state.dashboard_config || {});

  const payload = {
    transactions       : transactionsDb,
    budgets            : budgetsDb,
    loans              : loansDb,
    reminders          : remindersDb,
    dropdowns          : dropdownsResolved,
    settings           : state.settings || {},
    appSettings        : settings,       /* theme + kpiRange */
    users              : usersDb,
    savings            : savingsDb,
    investments        : investmentsDb,
    trips              : tripsDb,
    routes             : tripRoutesDb,
    credentials        : credentialsDb,
    notes              : notesDb,
    note_folders       : noteFoldersDb,
    note_attachments   : noteAttachmentsDb,
    note_versions      : noteVersionsDb,
    emi_loans          : emiLoansDb,
    net_worth_snapshots: netWorthDb,
    allocation_targets : allocationDb,
    sip_plan           : sipPlanDb,
    essentials_settings: essentialsResolved,
    savings_goals      : savingsGoalsDb,
    subscriptions      : subscriptionsDb,
    fd_rd              : fdRdDb,
    tx_templates       : txTemplatesDb,
    dashboard_config   : dashboardConfigResolved,
    recurringTransactions: recurringDb,
    audit_logs         : auditLogsDb,
    stock_portfolio_data: (function(){
      try {
        if (window.LM_StockPortfolioService && typeof window.LM_StockPortfolioService.exportData === 'function') {
          return window.LM_StockPortfolioService.exportData();
        }
        var raw = localStorage.getItem('lm_u_' + (userId || 'guest') + '_stock_portfolio_data');
        return raw ? JSON.parse(raw) : null;
      } catch(e) { return null; }
    })(),
    credit_cards: (function(){
      try {
        if (Array.isArray(creditCardsDb) && creditCardsDb.length > 0) return creditCardsDb;
        if (window.LM_CreditCardsService && typeof window.LM_CreditCardsService.exportData === 'function') {
          return window.LM_CreditCardsService.exportData();
        }
        return state.credit_cards || [];
      } catch(e) { return state.credit_cards || []; }
    })(),
    vehicles: (function(){
      try {
        if (Array.isArray(vehiclesDb) && vehiclesDb.length > 0) return vehiclesDb;
        if (window.LM_VehicleService && typeof window.LM_VehicleService.exportData === 'function') {
          var vList = window.LM_VehicleService.exportData();
          if (Array.isArray(vList) && vList.length > 0) return vList;
        }
        return state.vehicles || [];
      } catch(e) { return state.vehicles || []; }
    })(),
    businesses: (function(){
      try {
        if (Array.isArray(businessesDb) && businessesDb.length > 0) return businessesDb;
        if (window.LM_BusinessService && typeof window.LM_BusinessService.exportBusinesses === 'function') {
          return window.LM_BusinessService.exportBusinesses();
        }
        return state.businesses || [];
      } catch(e) { return state.businesses || []; }
    })(),
    business_transactions: (function(){
      try {
        if (Array.isArray(businessTxDb) && businessTxDb.length > 0) return businessTxDb;
        if (window.LM_BusinessService && typeof window.LM_BusinessService.exportTransactions === 'function') {
          return window.LM_BusinessService.exportTransactions();
        }
        return state.business_transactions || [];
      } catch(e) { return state.business_transactions || []; }
    })(),
    category_rules: (function(){
      try {
        if (window.LM_CategoryRules && typeof window.LM_CategoryRules.getRules === 'function') {
          return window.LM_CategoryRules.getRules();
        }
        var r = localStorage.getItem('lm_u_' + userId + '_category_rules_v1') || localStorage.getItem('category_rules_v1');
        return r ? JSON.parse(r) : [];
      } catch(e) { return []; }
    })(),
    custom_stocks: (function(){
      try {
        if (window.LM_StockRegistry && typeof window.LM_StockRegistry.getCustomStocks === 'function') {
          return window.LM_StockRegistry.getCustomStocks();
        }
        var s = localStorage.getItem('lm_custom_stocks');
        return s ? JSON.parse(s) : [];
      } catch(e) { return []; }
    })(),
    emergency_fund: (function(){
      try {
        var ef = localStorage.getItem('lm_u_' + userId + '_ef') || localStorage.getItem('lm_emergency_fund');
        return ef ? JSON.parse(ef) : null;
      } catch(e) { return null; }
    })(),
    gold_data: (function(){
      try {
        var gd = localStorage.getItem('lm_u_' + userId + '_gold_data') || localStorage.getItem('lm_gold_data');
        return gd ? JSON.parse(gd) : null;
      } catch(e) { return null; }
    })(),
    bill_splits: (function(){
      try {
        if (window.LM_BillSplitter && typeof window.LM_BillSplitter.exportData === 'function') {
          return window.LM_BillSplitter.exportData();
        }
        var raw = (userId ? localStorage.getItem('lm_u_' + userId + '_bill_splits_v1') : null) || localStorage.getItem('lm_bill_splits_v1');
        return raw ? JSON.parse(raw) : [];
      } catch(e) { return []; }
    })(),
    receipt_attachments: (function(){
      try {
        if (Array.isArray(receiptAttachmentsDb) && receiptAttachmentsDb.length > 0) return receiptAttachmentsDb;
        if (Array.isArray(state.receipt_attachments) && state.receipt_attachments.length > 0) return state.receipt_attachments;
        if (window.state && Array.isArray(window.state.receipt_attachments) && window.state.receipt_attachments.length > 0) return window.state.receipt_attachments;
        return state.receipt_attachments || [];
      } catch(e) { return []; }
    })(),
    study_data: (function(){
      try {
        var customWs = localStorage.getItem('lm_study_custom_workspace_v2');
        var userPrefs = localStorage.getItem('lm_study_user_prefs_v2');
        var tombstones = localStorage.getItem('lm_study_deleted_tombstones_v2');
        var progress = localStorage.getItem('study_progress_v1');
        var streak = localStorage.getItem('prep_streak_v1');
        var quizHist = localStorage.getItem('lm_quiz_history_v1');
        var srsCards = localStorage.getItem('study_srs_cards_v1');
        var timerLogs = localStorage.getItem('study_timer_logs');

        if (!customWs && !progress && !streak && !quizHist && !srsCards && !timerLogs) {
          return null;
        }

        return {
          custom_workspace: customWs ? JSON.parse(customWs) : null,
          user_prefs: userPrefs ? JSON.parse(userPrefs) : null,
          tombstones: tombstones ? JSON.parse(tombstones) : null,
          progress: progress ? JSON.parse(progress) : null,
          streak: streak ? JSON.parse(streak) : null,
          quiz_history: quizHist ? JSON.parse(quizHist) : null,
          srs_cards: srsCards ? JSON.parse(srsCards) : null,
          timer_logs: timerLogs ? JSON.parse(timerLogs) : null
        };
      } catch(e) { return null; }
    })(),
    user_feedback: (function(){
      try {
        var fb = localStorage.getItem('lm_local_feedback_v1');
        var com = localStorage.getItem('lm_local_feedback_comments_v1');
        if (!fb && !com) return null;
        return {
          items: fb ? JSON.parse(fb) : [],
          comments: com ? JSON.parse(com) : []
        };
      } catch(e) { return null; }
    })(),
    activity_logs: (function(){
      try {
        var raw = localStorage.getItem('lm_activity_log');
        return raw ? JSON.parse(raw) : [];
      } catch(e) { return []; }
    })(),
    _tombstones: (function(){
      try {
        if (window.LM_CloudSync && typeof window.LM_CloudSync.getTombstones === 'function') {
          return window.LM_CloudSync.getTombstones();
        }
        var raw = localStorage.getItem('lm_deleted_tombstones_v1');
        return raw ? JSON.parse(raw) : [];
      } catch(e) { return []; }
    })(),
    _clientId: (function(){
      try {
        if (window.LM_CloudSync && typeof window.LM_CloudSync.getClientSessionId === 'function') {
          return window.LM_CloudSync.getClientSessionId();
        }
        return sessionStorage.getItem('lm_client_session_id') || 'client_default';
      } catch(e) { return 'client_default'; }
    })(),
    meta: {
      exportedAt   : new Date().toISOString(),
      exportedBy   : window.LM_Auth?.getCurrentUser?.()?.username || 'user',
      profileId    : userId,
      version      : '2.0'
    }
  };
  return JSON.stringify(payload, null, 2);
}

async function migrateLocalStorageStoresToIndexedDB() {
  try {
    const userId = window.LM_Auth?.getCurrentUserId?.() || 'default';
    if (!window.db) return;

    // 1. Stock holdings migration
    if (window.db.objectStoreNames.contains('stock_holdings')) {
      const existing = await getAll('stock_holdings');
      if (!existing || existing.length === 0) {
        const rawStock = localStorage.getItem(`lm_u_${userId}_stock_portfolio_data`) ||
                         localStorage.getItem('stock_portfolio_data') ||
                         localStorage.getItem('lm_u_guest_stock_portfolio_data');
        if (rawStock) {
          try {
            const parsed = JSON.parse(rawStock);
            const doc = {
              id: 'stk_' + userId,
              profile: userId,
              user_id: userId,
              portfolios: parsed.portfolios || [],
              activePortfolioId: parsed.activePortfolioId || null,
              holdings: parsed.holdings || [],
              transactions: parsed.transactions || [],
              updated_at: new Date().toISOString()
            };
            await put('stock_holdings', doc);
            console.log('✅ Migrated stock portfolio data from localStorage into IndexedDB stock_holdings');
          } catch(e) {}
        }
      }
    }

    // 2. Category rules migration
    if (window.db.objectStoreNames.contains('category_rules_store')) {
      const existingRules = await getAll('category_rules_store');
      if (!existingRules || existingRules.length === 0) {
        const rawRules = localStorage.getItem(`lm_u_${userId}_category_rules_v1`) ||
                         localStorage.getItem('category_rules_v1') ||
                         localStorage.getItem('lm_category_rules_v1');
        if (rawRules) {
          try {
            const rules = JSON.parse(rawRules);
            if (Array.isArray(rules) && rules.length > 0) {
              await put('category_rules_store', {
                id: 'rules_' + userId,
                profile: userId,
                rules: rules,
                updatedAt: new Date().toISOString()
              });
              console.log('✅ Migrated category rules from localStorage into IndexedDB category_rules_store');
            }
          } catch(e) {}
        }
      }
    }

    // 3. Bill splits migration
    if (window.db.objectStoreNames.contains('bill_splits_store')) {
      const existingSplits = await getAll('bill_splits_store');
      if (!existingSplits || existingSplits.length === 0) {
        const rawSplits = localStorage.getItem(`lm_u_${userId}_bill_splits_v1`) ||
                          localStorage.getItem('lm_bill_splits_v1') ||
                          localStorage.getItem('bill_splits_v1');
        if (rawSplits) {
          try {
            const splits = JSON.parse(rawSplits);
            if (Array.isArray(splits) && splits.length > 0) {
              await put('bill_splits_store', {
                id: 'splits_' + userId,
                profile: userId,
                groups: splits,
                updatedAt: new Date().toISOString()
              });
              console.log('✅ Migrated bill splits from localStorage into IndexedDB bill_splits_store');
            }
          } catch(e) {}
        }
      }
    }
  } catch(err) {
    console.warn('[LM] LocalStorage to IndexedDB migration notice:', err);
  }
}
window.migrateLocalStorageStoresToIndexedDB = migrateLocalStorageStoresToIndexedDB;

// ----------------------------
// Start
// ----------------------------
//init();
/* ─── LM_StartApp: called by AuthManager after login ─── */
window.LM_StartApp = async function LM_StartApp() {
  // Re-apply store patches after DB is open
  if (typeof window.LM_applyStorePatch === 'function') window.LM_applyStorePatch();

  let dbOk = true;
  try {
    // 1. Instant local IndexedDB open & hydration (< 50ms) with timeout/error recovery
    await openDB();
    try { await seedDefaults(); } catch (seedErr) { console.warn('⚠️ seedDefaults warning:', seedErr); }
    await loadAllFromDB();
    const uidHydrate = window.LM_Auth?.getCurrentUserId?.() || 'guest';
    await Promise.race([
      Promise.resolve().then(() => window.LM_StockPortfolioService?.hydrateLocal?.(uidHydrate)),
      new Promise(r => setTimeout(r, 180))
    ]).catch(() => {});
    try { await migrateLocalStorageStoresToIndexedDB(); } catch (migErr) { console.warn('⚠️ migration warning:', migErr); }
  } catch (err) {
    dbOk = false;
    console.error("❌ Failed to open / load IndexedDB (activating safe recovery fallback):", err);
    try {
      const rawFallback = localStorage.getItem(STORE_KEY);
      if (rawFallback) {
        const parsed = JSON.parse(rawFallback);
        if (parsed && typeof parsed === 'object') Object.assign(state, parsed);
      }
    } catch (_) {}
  }

  try {
    // 2. Initialize sidebar navigation + deep links BEFORE single-pass showPage() (eliminates duplicate render)
    if (window.LM_ModuleHubUI && typeof window.LM_ModuleHubUI.syncSidebarPinned === 'function') {
      try { window.LM_ModuleHubUI.syncSidebarPinned(); } catch (e) {}
    }
    if (window.LM_SidebarNav && typeof window.LM_SidebarNav.init === 'function') {
      try { window.LM_SidebarNav.init(); } catch (e) {}
    }
    if (window.LM_DeepLink && typeof window.LM_DeepLink.markReady === 'function') {
      try { window.LM_DeepLink.markReady(); } catch (e) {}
    }

    // 3. Immediate Single-Pass UI Render & Target Page Display
    const userId = window.LM_Auth?.getCurrentUserId() || 'default';
    const uKey = `lm_u_${userId}_lastPage`;
    const targetPage = localStorage.getItem(uKey) || localStorage.getItem('ledgerMate_lastPage') || 'dashboard';

    bindUI();
    setGreeting();

    if (window.LM_DeepLink && window.LM_DeepLink.hasPending()) {
      window.LM_DeepLink.consumePending();
    } else if (typeof showPage === 'function') {
      showPage(targetPage);
    } else if (typeof renderAll === "function") {
      renderAll();
    }
    window._lmBootPageRendered = true;

    // 4. Dismiss startup loader immediately
    const loader = document.getElementById('lmPageLoader');
    if (loader && !loader.classList.contains('lm-loader-hidden')) {
      loader.classList.add('lm-loader-hidden');
      setTimeout(() => {
        if (loader && loader.parentNode) loader.parentNode.removeChild(loader);
      }, 400);
    }

    if (!dbOk && typeof showToast === 'function') {
      showToast('⚠️ Local storage busy — loaded recovery view cleanly.', 'warning');
    }

    // 5. Mark DB as ready (if opened) & notify listeners
    window.LM_DB_READY = dbOk;
    if (window.LM_Bus) {
      if (!window._lmDashStockBusBound) {
        window._lmDashStockBusBound = true;
        const _refreshDashboardValuations = () => {
          if ((window.LM_getActivePage?.() || 'dashboard') === 'dashboard') {
            if (typeof window.renderAll === 'function') window.renderAll();
          }
        };
        LM_Bus.on('lm:stocks:ready', _refreshDashboardValuations);
        LM_Bus.on('lm:stocks:changed', _refreshDashboardValuations);
        LM_Bus.on('lm:stocks:quotes_updated', _refreshDashboardValuations);
      }
      LM_Bus.emit('lm:app:ready', { user: window.LM_Auth?.getCurrentUser() });
      LM_Bus.emit('lm:auth:login', { user: window.LM_Auth?.getCurrentUser() });
    }

    if (typeof window.LM_updateTopbarSyncButton === 'function') {
      window.LM_updateTopbarSyncButton();
    }

    // 5. Non-blocking Background Services (Concurrent Init + SWR CloudSync + Deferred Schedulers)
    setTimeout(async () => {
      // Auto-claim any unassigned or guest records into authenticated profile (fast cached check)
      const curUid = window.LM_Auth?.getCurrentUserId();
      if (curUid && curUid !== 'default' && curUid !== 'guest' && typeof window.LM_claimUnassignedRecords === 'function') {
        try {
          const claimed = await window.LM_claimUnassignedRecords(curUid);
          if (claimed > 0) {
            await loadAllFromDB();
            renderAll();
            if (window.LM_CloudSync && typeof window.LM_CloudSync.markStorePending === 'function') {
              window.LM_CloudSync.markStorePending('transactions');
            }
          }
        } catch (e) {}
      }

      // Initialize auto-save / event listeners immediately
      if (window.LM_CloudSync && typeof window.LM_CloudSync.startAutoSave === 'function') {
        try {
          window.LM_CloudSync.startAutoSave(60000);
        } catch (e) {
          console.warn('[LM] startAutoSave init error:', e);
        }
      }

      const syncMode = (typeof window.LM_CloudSync?.getSyncMode === 'function')
        ? window.LM_CloudSync.getSyncMode()
        : (localStorage.getItem('lm_sync_mode') || 'cloud');

      // Run independent domain service initializations + CloudSync concurrently without serial blocking
      const bgTasks = [];

      if (syncMode === 'cloud' && window.LM_CloudSync && (typeof navigator === 'undefined' || navigator.onLine)) {
        bgTasks.push((async () => {
          try {
            if (window.LM_Auth && typeof window.LM_Auth.ensureValidCloudSession === 'function') {
              await window.LM_Auth.ensureValidCloudSession(false);
            }
            if (typeof window.LM_CloudSync.syncBidirectional === 'function') {
              await window.LM_CloudSync.syncBidirectional({ forcePull: false });
            } else if (typeof window.LM_CloudSync.checkAndSyncBackground === 'function') {
              await window.LM_CloudSync.checkAndSyncBackground();
            }
          } catch (e) {
            console.warn('[LM] Background cloud sync check error:', e);
          }
        })());
      }

      if (window.LM_StockPortfolioService) {
        bgTasks.push(window.LM_StockPortfolioService.init(curUid || 'guest').catch(e => {
          console.warn('[LM] StockPortfolioService auto-init error:', e);
        }));
      }
      if (window.LM_CreditCardsService) {
        bgTasks.push(window.LM_CreditCardsService.init().catch(e => {
          console.warn('[LM] CreditCardsService auto-init error:', e);
        }));
      }
      if (window.LM_VehicleService) {
        bgTasks.push(window.LM_VehicleService.init().catch(e => {
          console.warn('[LM] VehicleService auto-init error:', e);
        }));
      }
      if (window.LM_BusinessService) {
        bgTasks.push(window.LM_BusinessService.init().catch(e => {
          console.warn('[LM] BusinessService auto-init error:', e);
        }));
      }

      await Promise.allSettled(bgTasks);

      // Refresh Home dashboard or active page once background services (Stocks/CC/Vehicle/Business/CloudSync) settle
      try {
        const activePg = window.LM_getActivePage ? window.LM_getActivePage() : 'dashboard';
        if (activePg === 'dashboard') {
          if (typeof window.LM_renderAllNow === 'function') window.LM_renderAllNow();
          else if (typeof renderAll === 'function') renderAll();
        } else if (typeof window.LM_refreshAllUIAfterSync === 'function') {
          window.LM_refreshAllUIAfterSync({ skipDbReload: true });
        }
      } catch (refErr) {
        console.warn('[LM] Post-bgTasks dashboard refresh notice:', refErr);
      }

      // Defer non-urgent background schedulers & alert checks cleanly after services settle
      const _runSchedulers = () => {
        try {
          startBackupSchedule();
          processRecurringTransactions();
          if (!window._lmRecurIntervalSet) {
            window._lmRecurIntervalSet = true;
            setInterval(processRecurringTransactions, 60 * 60 * 1000);
          }
          autoNetWorthSnapshot();
          checkLowBalanceAlert();
          checkSpendingAnomalyAlerts();
          checkBudgetRollover();
          schedulePushNotifications();

          if (window.LM_LocalBackup) {
            window.LM_LocalBackup.startAutoBackup(10 * 60 * 1000);
          }

          if (typeof window.checkAllNotifications === 'function') {
            window.checkAllNotifications();
          }
        } catch (schErr) {
          console.warn('[LM] Background scheduler error:', schErr);
        }
      };

      if (typeof requestIdleCallback === 'function') {
        requestIdleCallback(_runSchedulers, { timeout: 1200 });
      } else {
        setTimeout(_runSchedulers, 100);
      }
    }, 150);

  } catch (err) {
    console.error('Startup render error:', err);
  }
}; /* end LM_StartApp */

/* ─── Last-page restore (runs after LM_StartApp completes) ─── */
window._LM_restoreLastPage = function() {
  const userId   = window.LM_Auth?.getCurrentUserId() || 'default';
  const uKey     = `lm_u_${userId}_lastPage`;
  const lastPage = localStorage.getItem(uKey) || localStorage.getItem('ledgerMate_lastPage') || 'dashboard';
  if (window.LM_ModuleHubUI && typeof window.LM_ModuleHubUI.syncSidebarPinned === 'function') {
    try { window.LM_ModuleHubUI.syncSidebarPinned(); } catch (e) {}
  }
  if (window.LM_SidebarNav && typeof window.LM_SidebarNav.init === 'function') {
    try { window.LM_SidebarNav.init(); } catch (e) {}
  }
  if (window.LM_DeepLink) {
    if (typeof window.LM_DeepLink.markReady === 'function') window.LM_DeepLink.markReady();
    if (window.LM_DeepLink.hasPending()) {
      window.LM_DeepLink.consumePending();
      return;
    }
  }
  if (typeof showPage === 'function') showPage(lastPage);
};

document.addEventListener("DOMContentLoaded", () => {
  const yearEl = document.getElementById("year");
  if (yearEl) yearEl.textContent = new Date().getFullYear();

  const helpModal = document.getElementById("helpModal");
  const closeHelpModal = document.getElementById("closeHelpModal");
  const closeHelpBtn = document.getElementById("closeHelpBtn");

  // Open Help & Knowledge Base Page
  document.getElementById("openHelpBtn")?.addEventListener("click", () => {
    if (typeof window.showPage === "function") {
      window._lmHelpTab = "faq";
      window.showPage("help-feedback");
    } else if (window.LM_HelpModal?.openFAQ) {
      window.LM_HelpModal.openFAQ();
    }
  });

  // Close modal
  closeHelpModal?.addEventListener("click", () => {
    if (helpModal) {
      helpModal.classList.add("hidden");
      helpModal.classList.remove("flex");
    }
  });
  closeHelpBtn?.addEventListener("click", () => {
    if (helpModal) {
      helpModal.classList.add("hidden");
      helpModal.classList.remove("flex");
    }
  });

  // Close modal when clicking outside the content
  helpModal?.addEventListener("click", (e) => {
    if (e.target === helpModal) {
      helpModal.classList.add("hidden");
      helpModal.classList.remove("flex");
    }
  });
});

/* =========================
   SAFETY HELPERS
   ========================= */
function calcGrowthRate(current, previous) {
  if (previous === 0) return current === 0 ? 0 : 100;
  return ((current - previous) / Math.abs(previous)) * 100;
}

function daysAgoISO(n) {
  var d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

/* =========================
   SUM, GROUP, FILTER
   ========================= */
function sumBy(arr, key) {
  return (arr || []).reduce((s, x) => {
    const v = parseFloat(x[key]);
    return s + (Number.isFinite(v) ? v : 0);
  }, 0);
}

function groupBy(arr, key) {
  return arr.reduce((grp, x) => {
    let v = x[key] || "Unspecified";
    if (!grp[v]) grp[v] = [];
    grp[v].push(x);
    return grp;
  }, {});
}
function filterByRange(transactions, startDate, endDate) {
  const s = new Date(startDate);
  const e = new Date(endDate);

  s.setHours(0, 0, 0, 0);
  e.setHours(23, 59, 59, 999);

  return transactions.filter(t => {
    const d = new Date(t.date);
    return d >= s && d <= e;
  });
}

/* =========================
   FIXED FORECAST LOGIC (ACCURATE)
   ========================= */

function calcMonthlyForecast(expenseList) {
  if (!expenseList || !expenseList.length) return 0;

  // Use last 90 days of expenses
  const sorted = [...expenseList].sort((a, b) => new Date(a.date) - new Date(b.date));
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - 90);
  const recent = sorted.filter(t => new Date(t.date) >= cutoff);
  if (!recent.length) return 0;

  const total = sumBy(recent, 'amount');
  // Divide by actual day span, not transaction count
  const firstDay = new Date(recent[0].date);
  const lastDay  = new Date(recent[recent.length - 1].date);
  const spanDays = Math.max(1, Math.floor((lastDay - firstDay) / 86400000) + 1);
  const avgDaily = total / spanDays;

  return Math.round(avgDaily * 30);
}

/* =========================
   KPI CALCULATION
   ========================= */
function calculateKPIs(customTx, customDays) {
  const today = new Date();
  let startDate, endDate = today;
  let days = customDays !== undefined ? (customDays === 'all' ? 'all' : parseInt(customDays)) : (state?.timeRange ? (state.timeRange === 'all' ? 'all' : parseInt(state.timeRange)) : 30);

  if (days === 'all' || state?.timeRange === 'all') {
    startDate = new Date(0);
    days = 99999;
  } else if (state?.timeRange === "custom" && state?.customRange?.start && state?.customRange?.end) {
    startDate = new Date(state.customRange.start);
    endDate = new Date(state.customRange.end);
    days = Math.max(1, Math.floor((endDate - startDate) / 86400000) + 1);
  } else {
    if (!days || isNaN(days) || days <= 0) days = 30;
    startDate = new Date();
    startDate.setDate(today.getDate() - days + 1);
  }

  const txList = Array.isArray(customTx) ? customTx : (state?.transactions || []);
  const rangeTx = filterByRange([...txList], startDate, endDate);

  const isIn  = (t) => t.type === 'in'  || t.type === 'income';
  const isOut = (t) => t.type === 'out' || t.type === 'expense';

  const income  = sumBy(rangeTx.filter(isIn),  'amount');
  const expense = sumBy(rangeTx.filter(isOut), 'amount');

  const balance = txList.reduce((s, t) => {
    const amt = parseFloat(t.amount) || 0;
    return s + (isIn(t) ? amt : isOut(t) ? -amt : 0);
  }, 0);

  const profitLoss = income - expense;

  /* Stock Portfolio Returns (Realized + Unrealized) */
  let stockPL = 0;
  let stockInvested = 0;
  let stockCurrentVal = 0;
  let stockUnrealizedPL = 0;
  let stockRealizedPL = 0;
  let stockCount = 0;
  if (window.LM_StockPortfolioService && typeof window.LM_StockPortfolioService.getPortfolioSummary === 'function') {
    try {
      const spSummary = window.LM_StockPortfolioService.getPortfolioSummary();
      if (spSummary) {
        stockPL = Number(spSummary.totalPortfolioPL) || 0;
        stockInvested = Number(spSummary.totalInvested) || 0;
        stockCurrentVal = Number(spSummary.currentPortfolioValue) || 0;
        stockUnrealizedPL = Number(spSummary.totalUnrealizedPL) || 0;
        stockRealizedPL = Number(spSummary.totalRealizedPL) || 0;
        stockCount = Number(spSummary.totalHoldingsCount) || 0;
      }
    } catch(e) {
      console.warn('Error reading stock portfolio summary in calculateKPIs:', e);
    }
  }

window.LM_isClosedOrMatured = function(inv) {
  if (!inv) return false;
  const status = String(inv.status || '').toLowerCase().trim();
  if (['closed', 'matured', 'liquidated', 'redeemed', 'completed', 'inactive', 'sold', 'exited'].includes(status)) {
    return true;
  }
  if (inv.isClosed === true || inv.closed === true || inv.isMatured === true || inv.matured === true) {
    return true;
  }
  let matDate = inv.maturityDate;
  if (!matDate && inv.startDate && inv.tenureMonths) {
    const start = new Date(inv.startDate);
    if (!isNaN(start.getTime())) {
      start.setMonth(start.getMonth() + (parseInt(inv.tenureMonths, 10) || 0));
      matDate = start.toISOString().split('T')[0];
    }
  }
  if (matDate) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const mat = new Date(matDate);
    if (!isNaN(mat.getTime()) && mat < today) {
      return true;
    }
  }
  return false;
};

  /* Wealth & Other Investments Returns */
  let investmentPL = 0;
  let investmentInvested = 0;
  let investmentCurrentVal = 0;
  if (Array.isArray(state.investments) && state.investments.length > 0) {
    state.investments.forEach(inv => {
      if (window.LM_isClosedOrMatured(inv)) return; // Exclude closed/matured investments
      const cur = typeof getAssetCurrentValue === 'function' ? getAssetCurrentValue(inv) : (parseFloat(inv.currentValue || inv.amount || 0) || 0);
      const invAmt = typeof getAssetInvestedAmount === 'function' ? getAssetInvestedAmount(inv) : (parseFloat(inv.buyPrice || inv.principal || inv.amount || 0) || 0);
      investmentInvested += invAmt;
      investmentCurrentVal += cur;
      investmentPL += (cur - invAmt);
    });
  }

  /* Total Financial Net Gain = Operating Cashflow + Stock Portfolio + Asset Gains */
  const totalNetGain = Math.round((profitLoss + stockPL + investmentPL) * 100) / 100;

  /* Growth calculation */
  let prevStart = new Date(startDate);
  prevStart.setDate(prevStart.getDate() - days);

  let prevEnd = new Date(startDate);
  prevEnd.setDate(prevEnd.getDate() - 1);

  const prevTx = filterByRange([...state.transactions], prevStart, prevEnd);

  const prevIncome  = sumBy(prevTx.filter(isIn),  'amount');
  const prevExpense = sumBy(prevTx.filter(isOut), 'amount');

  const incomeGrowth = calcGrowthRate(income, prevIncome);
  const expenseGrowth = calcGrowthRate(expense, prevExpense);

  /* Categories */
  const catGroup = groupBy(rangeTx.filter(isOut), 'category');
  const topCategories = Object.entries(catGroup)
    .map(([k, v]) => ({ category: k, amount: sumBy(v, "amount") }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 5);

  /* Avg */
  const avgDailyIncome = days > 0 ? income / days : 0;
  const avgDailyExpense = days > 0 ? expense / days : 0;

  const savingsRate = income ? (((income - expense) / income) * 100).toFixed(1) : 0;

  /* FIXED FORECAST */
  const recentExpenses = state.transactions.filter((t) => t.type === "out");
  const expenseForecast = calcMonthlyForecast(recentExpenses);

  return {
    balance,
    income,
    expense,
    profitLoss,
    stockPL,
    stockInvested,
    stockCurrentVal,
    stockUnrealizedPL,
    stockRealizedPL,
    stockCount,
    investmentPL,
    investmentInvested,
    investmentCurrentVal,
    totalNetGain,
    incomeGrowth,
    expenseGrowth,
    topCategories,
    avgDailyIncome,
    avgDailyExpense,
    savingsRate,
    expenseForecast,
    days,
  };
}

/* ============================================================
   👑 EXECUTIVE MASTER FINANCIAL HERO CARD & TELEMETRY
   ============================================================ */
let _heroSparkChart = null;

window.LM_setHeroMode = function(mode) {
  state.heroBalanceMode = mode;
  try { localStorage.setItem('lm_hero_balance_mode', mode); } catch (e) {}
  const btnNw = document.getElementById('btnHeroNetWorth');
  const btnLiq = document.getElementById('btnHeroLiquid');
  if (btnNw) btnNw.classList.toggle('active', mode === 'net_worth');
  if (btnLiq) btnLiq.classList.toggle('active', mode === 'liquid');
  renderHeroCard();
};

function renderHeroSparkline() {
  const canvas = document.getElementById('dashHeroSparklineCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (_heroSparkChart instanceof Chart) {
    _heroSparkChart.destroy();
    _heroSparkChart = null;
  }

  // 14 days mini trend
  const days = 14;
  const values = [];
  let running = 0;
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i);
    const dayTx = (state.transactions || []).filter(t => t && t.date && new Date(t.date).toDateString() === d.toDateString());
    dayTx.forEach(t => running += _lmTxSignedCashDelta(t));
    values.push(running);
  }

  const isPositive = (values[values.length - 1] || 0) >= (values[0] || 0);
  const strokeColor = isPositive ? '#00d4b4' : '#f43f5e';
  const fillColor = isPositive ? 'rgba(0, 212, 180, 0.12)' : 'rgba(244, 63, 94, 0.12)';

  _heroSparkChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels: values.map((_, i) => i),
      datasets: [{
        data: values,
        borderColor: strokeColor,
        borderWidth: 2,
        backgroundColor: fillColor,
        fill: true,
        tension: 0.4,
        pointRadius: 0
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { enabled: false } },
      scales: { x: { display: false }, y: { display: false } },
      animation: { duration: 400 }
    }
  });
}

window.LM_computeWealthBreakdown = function LM_computeWealthBreakdown() {
  // 1. Liquid Bank & Cash Balances
  const summaries = typeof getAccountSummaries === 'function' ? getAccountSummaries() : {};
  let liquidBalance = 0;
  Object.values(summaries).forEach(acc => {
    liquidBalance += Number(acc.balance || 0);
  });

  // 2. Stock Portfolio Valuation
  let stockAssets = 0;
  if (window.LM_StockPortfolioService && typeof window.LM_StockPortfolioService.getPortfolioSummary === 'function') {
    try {
      const summary = window.LM_StockPortfolioService.getPortfolioSummary();
      stockAssets = Number(summary?.totalCurrentValue ?? summary?.currentPortfolioValue ?? 0) || 0;
    } catch (e) {}
  }

  // 3. Wealth & Other Investments (canonical via getAssetCurrentValue when available)
  const investments = Array.isArray(state.investments) ? state.investments : [];
  let wealthAssets = 0;
  let fdMfTotal = 0;
  let goldOtherTotal = 0;

  investments.forEach(a => {
    if (!a) return;
    const isClosed = (typeof window.LM_isClosedOrMatured === 'function' && window.LM_isClosedOrMatured(a)) ||
                     (typeof isAssetClosedOrMatured === 'function' && isAssetClosedOrMatured(a)) ||
                     a.status === 'closed' || a.status === 'matured' || a.isClosed || a.closed;
    if (isClosed) return;

    const t = String(a.type || '').toUpperCase();
    // Avoid double-counting legacy STOCK rows when StockPortfolioService already tracks holdings
    if (t === 'STOCK' && stockAssets > 0) return;

    let val = 0;
    if (typeof window.getAssetCurrentValue === 'function') {
      val = Number(window.getAssetCurrentValue(a)) || 0;
    } else {
      const qty  = parseFloat(a.qty || a.stockQty || a.goldGrams || 0) || 0;
      const buyP = parseFloat(a.buyPrice || a.avgCost || a.stockBuyPrice || 0) || 0;
      const curP = parseFloat(a.currentPrice || a.ltp || a.stockCurrentPrice || a.nav || buyP) || 0;
      if (qty > 0 && curP > 0) {
        val = qty * curP;
      } else if (parseFloat(a.currentValue) > 0) {
        val = parseFloat(a.currentValue) || 0;
      } else {
        val = parseFloat(a.principal || a.amount || a.additionalDeposit || 0) || 0;
      }
    }

    wealthAssets += val;
    if (t === 'GOLD' || t === 'SILVER' || t === 'PHYSICAL' || t === 'SGB') goldOtherTotal += val;
    else fdMfTotal += val;
  });

  // 3b. Active FD/RD Tracker entries (separate store from state.investments)
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const fdRdList = Array.isArray(state.fd_rd) ? state.fd_rd : [];
  let fdRdAssets = 0;
  fdRdList.forEach(item => {
    if (!item) return;
    if (item.maturityDate) {
      const mDt = new Date(item.maturityDate);
      if (!isNaN(mDt.getTime()) && mDt < todayStart) return;
    }
    const val = parseFloat(item.currentValue || item.amount || item.principal || 0) || 0;
    fdRdAssets += val;
    fdMfTotal += val;
  });

  // 4. Personal Loans (Given = receivable asset, Taken = liability) & Credit Cards
  const loansList = Array.isArray(state.loans) ? state.loans : [];
  let givenLoans = 0;
  let takenLoans = 0;
  loansList.forEach(l => {
    if (!l || l.collected || l.status === 'settled') return;
    const bal = (typeof window.getLoanFinancialDetails === 'function')
      ? (Number(window.getLoanFinancialDetails(l).totalBalance) || 0)
      : (parseFloat(l.pendingAmount ?? l.remainingAmount ?? l.amount) || 0);
    if (l.type === 'given') givenLoans += bal;
    else takenLoans += bal;
  });

  const emiLoans = Array.isArray(state.emi_loans) ? state.emi_loans : [];
  const emiLiabs = emiLoans.reduce((s, l) => s + (parseFloat(l.outstanding ?? l.remainingAmount) || 0), 0);

  let ccDues = 0;
  if (window.LM_CreditCardsService && typeof window.LM_CreditCardsService.getTotalOutstandingDue === 'function') {
    try { ccDues = Number(window.LM_CreditCardsService.getTotalOutstandingDue() || 0) || 0; } catch (e) {}
  } else if (Array.isArray(state.credit_cards)) {
    ccDues = state.credit_cards.reduce((s, c) => s + (c && c.is_active !== false ? (parseFloat(c.current_due) || 0) : 0), 0);
  }

  const totalAssets = liquidBalance + stockAssets + wealthAssets + fdRdAssets + givenLoans;
  const totalLiabilities = emiLiabs + takenLoans + ccDues;
  const netWorth = totalAssets - totalLiabilities;

  return {
    summaries,
    liquidBalance,
    stockAssets,
    wealthAssets: wealthAssets + fdRdAssets,
    fdMfTotal,
    goldOtherTotal,
    givenLoans,
    emiLiabs,
    takenLoans,
    ccDues,
    totalAssets,
    totalLiabilities,
    netWorth
  };
};

function renderHeroCard() {
  const heroCard = document.getElementById('dashHeroCard');
  if (!heroCard) return;

  let mode = state.heroBalanceMode;
  if (!mode) {
    try { mode = localStorage.getItem('lm_hero_balance_mode'); } catch (e) {}
    mode = mode || 'liquid';
    state.heroBalanceMode = mode;
  }

  // Sync mode buttons
  const btnNw = document.getElementById('btnHeroNetWorth');
  const btnLiq = document.getElementById('btnHeroLiquid');
  if (btnNw) btnNw.classList.toggle('active', mode === 'net_worth');
  if (btnLiq) btnLiq.classList.toggle('active', mode === 'liquid');

  const bd = window.LM_computeWealthBreakdown();
  const summaries = bd.summaries;
  const liquidBalance = bd.liquidBalance;
  const stockAssets = bd.stockAssets;
  const wealthAssets = bd.wealthAssets;
  const liabsVal = bd.totalLiabilities;
  const totalAssets = bd.totalAssets;
  const netWorth = bd.netWorth;

  // 6. Month-over-Month Delta
  const now = new Date();
  const curMonth = now.toISOString().slice(0, 7);
  const prevDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevMonth = prevDate.toISOString().slice(0, 7);

  const curTx = (state.transactions || []).filter(t => (t.date || '').startsWith(curMonth));
  const prevTx = (state.transactions || []).filter(t => (t.date || '').startsWith(prevMonth));

  const curNet = curTx.reduce((s, t) => s + _lmTxSignedCashDelta(t), 0);
  const prevNet = prevTx.reduce((s, t) => s + _lmTxSignedCashDelta(t), 0);

  const delta = curNet - prevNet;
  const pct = prevNet !== 0 ? ((delta / Math.abs(prevNet)) * 100).toFixed(1) : (curNet > 0 ? '+100' : '0.0');

  // Update Growth Pill
  const pillEl = document.getElementById('dashHeroGrowthPill');
  const iconEl = document.getElementById('dashHeroGrowthIcon');
  const txtEl = document.getElementById('dashHeroGrowthText');
  if (pillEl && txtEl) {
    pillEl.className = 'dash-growth-pill ' + (delta >= 0 ? 'up' : 'down');
    if (iconEl) iconEl.textContent = delta >= 0 ? '▲' : '▼';
    txtEl.textContent = `${delta >= 0 ? '+' : ''}${typeof fmtINR === 'function' ? fmtINR(Math.abs(delta)) : ('₹' + Math.abs(delta))} (${pct}%) MoM`;
  }

  // Update Hero Value & Label (preserve nested #dashHeroPrivacyBtn)
  const lblTextEl = document.getElementById('dashHeroLabelText');
  const lblEl = document.getElementById('dashHeroLabel');
  const valEl = document.getElementById('dashHeroValue');
  const subEl = document.getElementById('dashHeroSub');
  const targetVal = mode === 'liquid' ? liquidBalance : netWorth;

  if (lblTextEl) {
    lblTextEl.textContent = mode === 'liquid' ? 'SPENDABLE CASH' : 'TOTAL NET WORTH';
  } else if (lblEl) {
    lblEl.textContent = mode === 'liquid' ? 'SPENDABLE CASH' : 'TOTAL NET WORTH';
  }
  if (valEl) {
    valEl.dataset.amount = targetVal;
    valEl.style.color = targetVal >= 0 ? 'var(--teal)' : 'var(--rose)';
    if (typeof window.LM_animateValue === 'function') {
      const curParsed = parseFloat(valEl.dataset.curVal || '0');
      window.LM_animateValue(valEl, curParsed, targetVal, 600, true);
      valEl.dataset.curVal = targetVal;
    } else {
      valEl.textContent = typeof fmtINR === 'function' ? fmtINR(targetVal) : ('₹' + targetVal);
    }
  }

  if (subEl) {
    if (mode === 'liquid') {
      const accCount = Object.keys(summaries).length;
      subEl.textContent = `Liquid assets across ${accCount} accounts and cash reserves`;
    } else {
      subEl.innerHTML = `Assets (${typeof fmtINR === 'function' ? fmtINR(totalAssets) : ('₹' + totalAssets)}) − Debt (${typeof fmtINR === 'function' ? fmtINR(liabsVal) : ('₹' + liabsVal)})`;
    }
  }

  // Update Telemetry strip
  const telemLiq = document.getElementById('dashTelemLiquid');
  const telemStk = document.getElementById('dashTelemStocks');
  const telemAst = document.getElementById('dashTelemAssets');
  const telemLiab = document.getElementById('dashTelemLiabs');

  if (telemLiq) { telemLiq.textContent = typeof fmtINR === 'function' ? fmtINR(liquidBalance) : ('₹' + liquidBalance); telemLiq.dataset.amount = liquidBalance; }
  if (telemStk) { telemStk.textContent = typeof fmtINR === 'function' ? fmtINR(stockAssets) : ('₹' + stockAssets); telemStk.dataset.amount = stockAssets; }
  if (telemAst) { telemAst.textContent = typeof fmtINR === 'function' ? fmtINR(wealthAssets) : ('₹' + wealthAssets); telemAst.dataset.amount = wealthAssets; }
  if (telemLiab) { telemLiab.textContent = typeof fmtINR === 'function' ? fmtINR(liabsVal) : ('₹' + liabsVal); telemLiab.dataset.amount = liabsVal; }

  // Render inline sparkline
  try { renderHeroSparkline(); } catch (e) { console.warn('[LM] renderHeroSparkline error:', e); }
}

/* =========================
   RENDER KPI (ULTRA-COMPACT & INTERACTIVE)
   ========================= */
function kpiCard(title, value, sub, type, valueColor, onclickAttr) {
  const typeMap = {
    blue: "teal",
    green: "emerald",
    red: "rose",
    purple: "violet",
    teal: "teal"
  };

  const cls = typeMap[type] || "teal";
  const isGreen = (type === "green" || cls === "emerald" || valueColor === 'var(--emerald)');
  const isRed = (type === "red" || cls === "rose" || valueColor === 'var(--rose)' || valueColor === 'var(--stock-red)');
  const clickHandler = onclickAttr ? `onclick="${onclickAttr}" style="cursor:pointer;" title="Click to view details"` : '';

  let liveArrow = '';
  let liveBadge = '';
  let glowClass = '';
  let textGlowClass = '';
  let microBar = '';

  if (isGreen) {
    liveArrow = `<span class="live-arrow-stream" title="Live inflow / Gain"></span>`;
    liveBadge = `<span class="live-pulse-badge"><span class="live-radar-dot"></span> LIVE</span>`;
    glowClass = 'live-glow-green';
    textGlowClass = 'live-glow-text-green';
    microBar = `<div class="kpi-micro-track"><div class="kpi-micro-bar" style="width:75%; background:linear-gradient(90deg, var(--emerald), var(--teal));"></div></div>`;
  } else if (isRed) {
    liveArrow = `<span class="live-arrow-stream-down" title="Live outflow / Loss"></span>`;
    liveBadge = `<span class="live-pulse-badge-red"><span class="live-radar-dot-red"></span> LIVE</span>`;
    glowClass = 'live-glow-red';
    textGlowClass = 'live-glow-text-red';
    microBar = `<div class="kpi-micro-track"><div class="kpi-micro-bar" style="width:65%; background:linear-gradient(90deg, var(--rose), #ef4444);"></div></div>`;
  } else if (cls === 'violet') {
    microBar = `<div class="kpi-micro-track"><div class="kpi-micro-bar" style="width:80%; background:linear-gradient(90deg, var(--violet), #a855f7);"></div></div>`;
  } else {
    microBar = `<div class="kpi-micro-track"><div class="kpi-micro-bar" style="width:100%; background:linear-gradient(90deg, var(--teal), var(--emerald));"></div></div>`;
  }

  return `
    <div class="kpi-card ${cls} ${glowClass}" ${clickHandler}>
      <div style="display:flex;align-items:center;justify-content:space-between;width:100%;margin-bottom:4px;">
        <div style="display:flex;align-items:center;gap:6px;min-width:0;">
          <div class="kpi-icon ${cls}">
            ${getKpiIcon(title)}
          </div>
          <div class="kpi-label" style="margin-bottom:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${title}</div>
        </div>
        ${liveBadge}
      </div>
      <div class="kpi-value animate-in ${textGlowClass}" style="color:${valueColor || 'var(--text)'};display:flex;align-items:center;gap:4px;">
        ${liveArrow}<span data-kpi-value="${title}">${value}</span>
      </div>
      <div class="kpi-sub">${sub}</div>
      ${microBar}
    </div>
  `;
}

function getKpiIcon(title) {
  switch (title) {
    case "Balance": return "💼";
    case "Income": return "📈";
    case "Expense": return "📉";
    case "Profit/Loss": return "💰";
    case "Forecast": return "🔮";
    default: return "📊";
  }
}

/* =========================
   RENDER DASHBOARD
   ========================= */

function renderKPIs() {
  try { renderHeroCard(); } catch (e) { console.warn('[LM] renderHeroCard error:', e); }
  const k = calculateKPIs();
  // Sync Reference Home Greeting, Period Chip & 3-Column Financial Pulse Strip
  try {
    let usr = null;
    try { usr = window.LM_Auth?.getCurrentUser?.() || JSON.parse(localStorage.getItem('lm_session') || 'null'); } catch (_) {}
    const dispName = (usr && (usr.displayName || usr.name)) || (state.settings && state.settings.userName) || '';
    const greetNameEl = document.getElementById('lmHomeGreetingName');
    if (greetNameEl && dispName) greetNameEl.textContent = String(dispName).trim().split(' ')[0];
    const perLblEl = document.getElementById('lmHomePeriodLabel');
    if (perLblEl) {
      const pMap = { 7: 'Last 7 Days', 30: 'This Month', 90: 'Quarter (90d)', 365: 'This Year' };
      perLblEl.textContent = pMap[k.days] || (k.days + ' Days');
    }
    const pulseInEl = document.getElementById('lmPulseInVal');
    const pulseOutEl = document.getElementById('lmPulseOutVal');
    const pulseSavEl = document.getElementById('lmPulseSavVal');
    if (pulseInEl) { pulseInEl.textContent = fmtINR(k.income || 0); pulseInEl.dataset.amount = k.income || 0; }
    if (pulseOutEl) { pulseOutEl.textContent = fmtINR(k.expense || 0); pulseOutEl.dataset.amount = k.expense || 0; }
    if (pulseSavEl) {
      pulseSavEl.textContent = fmtINR(k.profitLoss || 0);
      pulseSavEl.dataset.amount = k.profitLoss || 0;
      pulseSavEl.style.color = (k.profitLoss || 0) >= 0 ? 'var(--emerald)' : 'var(--rose)';
    }
  } catch (_) {}
  const row = document.getElementById("kpiCards");
  const balanceColor    = k.balance    >= 0 ? 'var(--teal)'    : 'var(--rose)';
  const profitColor     = k.profitLoss >= 0 ? 'var(--emerald)' : 'var(--rose)';
  const profitType      = k.profitLoss >= 0 ? 'green'          : 'red';

  // Live indicator bar above KPIs
  const liveBar = document.getElementById("dashLiveBar");
  if (liveBar) {
    const now = new Date();
    const ts  = now.toLocaleTimeString('en-IN', { hour:'2-digit', minute:'2-digit' });
    liveBar.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;padding:6px 12px;background:var(--bg2);border-radius:12px;border:1px solid var(--border);box-shadow:0 0 12px rgba(16,185,129,0.08);">
        <div class="rt-live" style="display:flex;align-items:center;gap:7px;"><span class="live-radar-dot"></span><span style="font-weight:700;letter-spacing:0.3px;">Real-time dashboard</span></div>
        <span style="font-size:11px;color:var(--text-3);font-family:var(--font-m);"><span class="live-arrow-up">▲</span> Updated ${ts} · ${k.days}d window · ${(state.transactions||[]).length} txns</span>
      </div>`;
  }

  // Exact P&L subtitle with net gain indication
  const hasInvestments = (k.stockPL !== 0 || k.investmentPL !== 0);
  const plSub = hasInvestments
    ? `Net Gain: ${fmtINR(k.totalNetGain)} 🔍`
    : `${k.savingsRate}% saved · Details 🔍`;

  // Populate clean-slate Money Flow card
  const flowBarsEl = document.getElementById('dashFlowBars');
  const flowLblEl = document.getElementById('dashFlowPeriodLabel');
  if (flowLblEl) {
    flowLblEl.textContent = k.days >= 365 ? 'Last 12 months' : `Last ${k.days} days`;
  }
  if (flowBarsEl) {
    const maxFlow = Math.max(1, k.income || 0, k.expense || 0);
    const inPct = Math.round(((k.income || 0) / maxFlow) * 100);
    const outPct = Math.round(((k.expense || 0) / maxFlow) * 100);
    const saved = k.profitLoss || 0;
    const savedColor = saved >= 0 ? 'var(--emerald)' : 'var(--rose)';
    flowBarsEl.innerHTML = `
      <div class="lm-flow-grid">
        <div class="lm-flow-col" onclick="window.LM_filterTxByType('in')" title="View earned transactions">
          <div class="lm-flow-col-top">
            <span class="lm-flow-col-lbl">Earned</span>
            <span class="lm-flow-col-val tabular-nums" data-amount="${Math.round(k.income || 0)}" style="color:var(--emerald);">${fmtINR(k.income)}</span>
          </div>
          <div class="lm-flow-track"><div class="lm-flow-fill is-in" style="width:${inPct}%;"></div></div>
        </div>
        <div class="lm-flow-col" onclick="window.LM_filterTxByType('out')" title="View expenses">
          <div class="lm-flow-col-top">
            <span class="lm-flow-col-lbl">Spent</span>
            <span class="lm-flow-col-val tabular-nums" data-amount="${Math.round(k.expense || 0)}" style="color:var(--rose);">${fmtINR(k.expense)}</span>
          </div>
          <div class="lm-flow-track"><div class="lm-flow-fill is-out" style="width:${outPct}%;"></div></div>
        </div>
      </div>
      <div class="lm-flow-net-row" onclick="window.openProfitLossBreakdownModal?.()" title="View cashflow & P&L breakdown">
        <span>${saved >= 0 ? 'Saved' : 'Net Deficit'}: <strong class="tabular-nums" data-amount="${Math.round(saved)}" style="color:${savedColor};">${fmtINR(Math.abs(saved))}</strong></span>
        <span class="lm-flow-rate-pill">${k.savingsRate || 0}% saved</span>
      </div>`;
  }

  if (row) {
    row.innerHTML = `
  ${kpiCard("Balance",     fmtINR(k.balance),            "All accounts · View txns", "blue",     balanceColor, "window.LM_filterTxByAccount('ALL')")}
  ${kpiCard("Income",      fmtINR(k.income),             k.days + " days · Filter",   "green",    'var(--emerald)', "window.LM_filterTxByType('in')")}
  ${kpiCard("Expense",     fmtINR(k.expense),            k.days + " days · Filter",   "red",      'var(--rose)', "window.LM_filterTxByType('out')")}
  ${kpiCard("Profit/Loss", fmtINR(k.profitLoss),         plSub,                      profitType, profitColor, "window.openProfitLossBreakdownModal()")}
  ${kpiCard("Forecast",    fmtINR(k.expenseForecast),    "Next 30 days · Summary",    "teal",     'var(--gold)', "showPage('monthly-summary')")}
`;

    const nextKpis = { Balance: k.balance, Income: k.income, Expense: k.expense, 'Profit/Loss': k.profitLoss, Forecast: k.expenseForecast };
    const prevKpis = row._lmPrevKpis || null;
    row._lmPrevKpis = nextKpis;
    const reducedMotion = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reducedMotion && typeof window !== 'undefined' && typeof window.LM_animateValue === 'function' && typeof requestAnimationFrame === 'function') {
      Object.keys(nextKpis).forEach((key) => {
        const targetVal = Number(nextKpis[key]) || 0;
        const startVal = prevKpis ? (Number(prevKpis[key]) || 0) : (targetVal !== 0 ? Math.round(targetVal * 0.78) : 0);
        if (startVal !== targetVal) {
          const spanEl = row.querySelector('[data-kpi-value="' + key + '"]');
          if (spanEl) window.LM_animateValue(spanEl, startVal, targetVal, prevKpis ? 480 : 580, true);
        }
      });
    }
  }

  /* Top Categories (clean 4-row breakdown on Home) */
const topCatEl = document.getElementById("topCategories");
const colors = [
  "#38bdf8", // sky
  "#10b981", // emerald
  "#f59e0b", // amber
  "#f43f5e", // rose
  "#a855f7", // purple
];

let index = 0;

if (topCatEl) {
  const topList = (k.topCategories || []).slice(0, 4);
  if (!topList.length) {
    topCatEl.innerHTML = `<div class="lm-home-empty-note">No expenses logged for this period yet.</div>`;
  } else {
    topCatEl.innerHTML = topList
      .map(cat => {
        const color   = colors[index++ % colors.length];
        const amount  = cat.amount;
        const percent = k.expense > 0 ? ((amount / k.expense) * 100).toFixed(0) : '0';
        const safeCatAttr = escapeHtml(cat.category).replace(/'/g, "\\'");

        return `
          <div class="lm-flow-cat-row"
               onclick="window.LM_filterTxByCategory('${safeCatAttr}')"
               title="View ${escapeHtml(cat.category)} transactions">
            <div class="lm-flow-cat-meta">
              <span class="lm-flow-cat-name">
                <i class="lm-flow-cat-dot" style="background:${color};"></i>
                ${escapeHtml(cat.category)}
              </span>
              <span class="lm-flow-cat-amt tabular-nums" data-amount="${Math.round(amount || 0)}">${fmtINR(amount)} <em>${percent}%</em></span>
            </div>
            <div class="lm-flow-cat-bar-bg">
              <div class="anim-bar lm-bar-gpu lm-flow-cat-bar"
                   data-bar-pct="${percent}"
                   style="width:${percent}%; transform:scaleX(0); transform-origin:left center; transition:transform 0.45s cubic-bezier(0.16, 1, 0.3, 1); background:${color};">
              </div>
            </div>
          </div>
        `;
      }).join("");

    const _animateBars = () => {
      topCatEl.querySelectorAll('[data-bar-pct]').forEach(b => {
        b.style.transform = 'scaleX(1)';
      });
    };
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => requestAnimationFrame(_animateBars));
    } else {
      setTimeout(_animateBars, 80);
    }
  }
}

  const _setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.innerText = val; };
  _setTxt("forecastExpense", fmtINR(k.expenseForecast));
  _setTxt("forecastIncome", fmtINR(k.expenseForecast / 0.8));
  _setTxt("totalTx", state.transactions.length);
  _setTxt("avgDailyIncome", fmtINR(k.avgDailyIncome));
  _setTxt("avgDailyExpense", fmtINR(k.avgDailyExpense));
  _setTxt("savingsRate", k.savingsRate + "%");
  renderAccountSummaries();

  /* New dashboard widgets */
  try { renderHealthScore(); } catch (e) { console.warn('[LM] renderHealthScore:', e); }
  try { renderNWSparkline(); } catch (e) { console.warn('[LM] NW sparkline:', e); }
  try { renderMoMWidget(); } catch (e) { console.warn('[LM] renderMoMWidget:', e); }
  try { renderDashboardCreditCardReminders(); } catch (e) { console.warn('[LM] cc reminders widget:', e); }
  try { renderDashboardVehicleAlerts(); } catch (e) { console.warn('[LM] vehicle widget:', e); }
  try {
    if (typeof renderWealthDashboard === 'function') renderWealthDashboard();
    else renderDashboardWealthWidget();
  } catch (e) { console.warn('[LM] wealth widget:', e); }
  try { if (window.LM_SafeToSpend && typeof window.LM_SafeToSpend.render === 'function') window.LM_SafeToSpend.render(); } catch (e) { console.warn('[LM] safe to spend widget:', e); }
  try { if (window.LM_BestCardEngine && typeof window.LM_BestCardEngine.render === 'function') window.LM_BestCardEngine.render(); } catch (e) { console.warn('[LM] best card engine:', e); }
  try { if (window.LM_UnifiedDues && typeof window.LM_UnifiedDues.render === 'function') window.LM_UnifiedDues.render(); } catch (e) { console.warn('[LM] unified dues timeline:', e); }
}

/* ============================================================
   DASHBOARD INTERACTIVE NAVIGATION & DRILL-DOWN FILTERS
   ============================================================ */
window.LM_filterTxByType = function (type) {
  showPage('transactions');
  setTimeout(() => {
    const searchEl = document.getElementById('searchTx');
    if (searchEl) searchEl.value = '';
    const accEl = document.getElementById('accountFilter');
    if (accEl) { accEl.value = 'all'; accEl.dispatchEvent(new Event('change', { bubbles: true })); }
    const catEl = document.getElementById('txCatFilter');
    if (catEl) { catEl.value = 'all'; catEl.dispatchEvent(new Event('change', { bubbles: true })); }
    if (window._lmTxLedgerState) window._lmTxLedgerState.category = 'all';
    const qf = (!type || type === 'ALL' || type === 'all')
      ? 'all'
      : ((type === 'in' || type === 'income') ? 'in' : (type === 'transfer' ? 'transfer' : 'out'));
    if (typeof window.applyTxQuickFilter === 'function') {
      window.applyTxQuickFilter(qf);
    } else {
      window._lmTxQuickFilter = qf;
      if (typeof refreshRecentList === 'function') refreshRecentList(true);
    }
  }, 60);
};

window.LM_filterTxByAccount = function (account) {
  showPage('transactions');
  setTimeout(() => {
    const searchEl = document.getElementById('searchTx');
    if (searchEl) searchEl.value = '';
    const catEl = document.getElementById('txCatFilter');
    if (catEl) { catEl.value = 'all'; catEl.dispatchEvent(new Event('change', { bubbles: true })); }
    if (window._lmTxLedgerState) window._lmTxLedgerState.category = 'all';
    const accEl = document.getElementById('accountFilter');
    if (accEl) {
      accEl.value = (account && account !== 'ALL') ? account : 'all';
      accEl.dispatchEvent(new Event('change', { bubbles: true }));
    }
    if (typeof window.applyTxQuickFilter === 'function') window.applyTxQuickFilter('all');
    else if (typeof refreshRecentList === 'function') refreshRecentList(true);
  }, 60);
};

window.LM_filterTxByAccountAndType = function (account, type) {
  showPage('transactions');
  setTimeout(() => {
    const searchEl = document.getElementById('searchTx');
    if (searchEl) searchEl.value = '';
    const catEl = document.getElementById('txCatFilter');
    if (catEl) { catEl.value = 'all'; catEl.dispatchEvent(new Event('change', { bubbles: true })); }
    if (window._lmTxLedgerState) window._lmTxLedgerState.category = 'all';
    const accEl = document.getElementById('accountFilter');
    if (accEl) {
      accEl.value = (account && account !== 'ALL') ? account : 'all';
      accEl.dispatchEvent(new Event('change', { bubbles: true }));
    }
    const qf = (!type || type === 'ALL' || type === 'all')
      ? 'all'
      : ((type === 'in' || type === 'income') ? 'in' : 'out');
    if (typeof window.applyTxQuickFilter === 'function') window.applyTxQuickFilter(qf);
    else {
      window._lmTxQuickFilter = qf;
      if (typeof refreshRecentList === 'function') refreshRecentList(true);
    }
  }, 60);
};

window.LM_filterTxByCategory = function (category) {
  showPage('transactions');
  setTimeout(() => {
    const searchEl = document.getElementById('searchTx');
    if (searchEl) searchEl.value = '';
    const accEl = document.getElementById('accountFilter');
    if (accEl) { accEl.value = 'all'; accEl.dispatchEvent(new Event('change', { bubbles: true })); }
    window._lmTxQuickFilter = 'all';
    document.querySelectorAll('.tx-quick-chip').forEach(c => c.classList.toggle('active', c.dataset.filter === 'all'));
    const catEl = document.getElementById('txCatFilter');
    if (catEl) {
      catEl.value = category || 'all';
      catEl.dispatchEvent(new Event('change', { bubbles: true }));
    }
    if (window._lmTxLedgerState) window._lmTxLedgerState.category = category || 'all';
    if (typeof refreshRecentList === 'function') refreshRecentList(true);
  }, 60);
};

/* ============================================================
   PROFIT & LOSS BREAKDOWN MODAL (EXACT FINANCIAL ANALYSIS)
   ============================================================ */
window.openProfitLossBreakdownModal = function () {
  const k = calculateKPIs();
  const netColor = k.totalNetGain >= 0 ? 'var(--emerald)' : 'var(--rose)';
  const netIcon = k.totalNetGain >= 0 ? '▲' : '▼';
  const cashflowColor = k.profitLoss >= 0 ? 'var(--emerald)' : 'var(--rose)';
  const stockColor = k.stockPL >= 0 ? 'var(--emerald)' : 'var(--rose)';
  const investColor = k.investmentPL >= 0 ? 'var(--emerald)' : 'var(--rose)';

  const bodyHtml = `
    <div class="lm-tool-page-wrap">
      <div class="lm-tool-top-head">
        <div>
          <h2 class="lm-tool-title">📊 Profit &amp; Loss Financial Analysis</h2>
          <p class="lm-tool-sub">Comprehensive breakdown of Cashflow, Stocks, and Wealth Returns (${k.days} days window)</p>
        </div>
      </div>

      <div class="lm-tool-card" style="background: linear-gradient(135deg, rgba(16, 185, 129, 0.12), rgba(59, 130, 246, 0.10)); border: 1px solid ${netColor}; text-align: center;">
        <div style="font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-3);">Total Financial Net Gain</div>
        <div style="font-size: 2.1rem; font-weight: 800; color: ${netColor}; margin: 6px 0; font-family: var(--font-m, monospace);">
          ${netIcon} ${fmtINR(Math.abs(k.totalNetGain))}
        </div>
        <div style="font-size: 12.5px; color: var(--text-2);">
          Operating Cashflow (${fmtINR(k.profitLoss)}) + Stocks (${fmtINR(k.stockPL)}) + Assets (${fmtINR(k.investmentPL)})
        </div>
      </div>

      <div class="lm-tool-card">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
          <span style="font-weight: 700; font-size: 14.5px; color: var(--text);">💵 Operating Cashflow (Income &amp; Expenses)</span>
          <span style="font-weight: 800; color: ${cashflowColor}; font-size: 15px;">${fmtINR(k.profitLoss)}</span>
        </div>
        <div class="lm-tool-kpi-grid" style="margin-bottom: 10px;">
          <div class="lm-tool-kpi"><div class="lm-tool-kpi-lbl">Total Income</div><div class="lm-tool-kpi-val" style="color: var(--emerald);">${fmtINR(k.income)}</div></div>
          <div class="lm-tool-kpi"><div class="lm-tool-kpi-lbl">Total Expense</div><div class="lm-tool-kpi-val" style="color: var(--rose);">${fmtINR(k.expense)}</div></div>
          <div class="lm-tool-kpi"><div class="lm-tool-kpi-lbl">Savings Rate</div><div class="lm-tool-kpi-val" style="color: var(--lm-cobalt,#0f5ce8);">${k.savingsRate}%</div></div>
        </div>
        <button type="button" onclick="window.closeProfitLossModal(); showPage('transactions');" class="lm-tool-btn-ghost">View Cashflow Transactions →</button>
      </div>

      <div class="lm-tool-card">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
          <span style="font-weight: 700; font-size: 14.5px; color: var(--text);">📈 Indian Stock Portfolio (${k.stockCount} holdings)</span>
          <span style="font-weight: 800; color: ${stockColor}; font-size: 15px;">${fmtINR(k.stockPL)}</span>
        </div>
        <div class="lm-tool-kpi-grid" style="margin-bottom: 10px;">
          <div class="lm-tool-kpi"><div class="lm-tool-kpi-lbl">Invested</div><div class="lm-tool-kpi-val">${fmtINR(k.stockInvested)}</div></div>
          <div class="lm-tool-kpi"><div class="lm-tool-kpi-lbl">Current Value</div><div class="lm-tool-kpi-val">${fmtINR(k.stockCurrentVal)}</div></div>
          <div class="lm-tool-kpi"><div class="lm-tool-kpi-lbl">Unrealized P&amp;L</div><div class="lm-tool-kpi-val" style="color: ${k.stockUnrealizedPL >= 0 ? 'var(--emerald)' : 'var(--rose)'};">${fmtINR(k.stockUnrealizedPL)}</div></div>
        </div>
        <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
          <span style="font-size: 12px; color: var(--text-3);">Realized Gains: <strong>${fmtINR(k.stockRealizedPL)}</strong></span>
          <button type="button" onclick="window.closeProfitLossModal(); showPage('stocks');" class="lm-tool-btn-ghost">Open Stock Portfolio →</button>
        </div>
      </div>

      <div class="lm-tool-card">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
          <span style="font-weight: 700; font-size: 14.5px; color: var(--text);">💎 Wealth &amp; Other Investments (${(state.investments||[]).length} items)</span>
          <span style="font-weight: 800; color: ${investColor}; font-size: 15px;">${fmtINR(k.investmentPL)}</span>
        </div>
        <div class="lm-tool-kpi-grid" style="margin-bottom: 10px;">
          <div class="lm-tool-kpi"><div class="lm-tool-kpi-lbl">Invested Basis</div><div class="lm-tool-kpi-val">${fmtINR(k.investmentInvested)}</div></div>
          <div class="lm-tool-kpi"><div class="lm-tool-kpi-lbl">Current Valuation</div><div class="lm-tool-kpi-val">${fmtINR(k.investmentCurrentVal)}</div></div>
          <div class="lm-tool-kpi"><div class="lm-tool-kpi-lbl">Net Valuation Gain</div><div class="lm-tool-kpi-val" style="color: ${investColor};">${fmtINR(k.investmentPL)}</div></div>
        </div>
        <button type="button" onclick="window.closeProfitLossModal(); showPage('wealth');" class="lm-tool-btn-ghost">Open Wealth &amp; Net Worth →</button>
      </div>
    </div>
  `;

  const host = document.getElementById('profitLossPageContent');
  if (host && typeof window.LM_mountToolPage === 'function') {
    window.LM_mountToolPage('profit-loss', host, bodyHtml, {
      title: 'Profit & Loss Analysis',
      sub: k.days + ' days window',
      subpage: true
    });
    return;
  }

  let modalEl = document.getElementById('profitLossModal');
  if (!modalEl) {
    modalEl = document.createElement('div');
    modalEl.id = 'profitLossModal';
    modalEl.className = 'modal-overlay';
    document.body.appendChild(modalEl);
    modalEl.addEventListener('click', (e) => {
      if (e.target === modalEl) window.closeProfitLossModal();
    });
  }
  modalEl.innerHTML = `<div class="modal-box glass" style="max-width:640px;width:95%;max-height:90vh;overflow-y:auto;padding:24px;border-radius:18px;">${bodyHtml}</div>`;
  modalEl.classList.add('show');
  modalEl.style.display = 'flex';
};

window.closeProfitLossModal = function () {
  const modalEl = document.getElementById('profitLossModal');
  if (modalEl) {
    modalEl.classList.remove('show');
    modalEl.style.display = 'none';
  }
};

/* Close P&L modal on ESC key */
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    window.closeProfitLossModal?.();
  }
});

/* =========================
   Button Theme Fix
   ========================= */
function setTimeRange(range) {
  const cleanRange = String(range || '30');
  state.timeRange = cleanRange;
  state.settings = state.settings || {};
  if (cleanRange !== 'custom') {
    state.settings.range = isNaN(Number(cleanRange)) ? cleanRange : Number(cleanRange);
  }

  ["7","30","90","365","custom"].forEach(r => {
    const btn = document.getElementById("btn-" + r);
    if (!btn) return;
    const isActive = (r === cleanRange);
    btn.classList.toggle("active", isActive);
    btn.style.color = isActive ? "#fff" : "var(--input-text)";
    btn.style.border = isActive ? "none" : "1px solid var(--input-border)";
  });

  const customInputs = document.getElementById("customRangeInputs");
  if (customInputs) customInputs.style.display = cleanRange === "custom" ? "grid" : "none";

  const lblMap = { '7': 'Last 7 Days', '30': 'This Month', '90': 'Quarter (90d)', '365': 'This Year', 'custom': 'Custom' };
  const perLblEl = document.getElementById('lmHomePeriodLabel');
  if (perLblEl) perLblEl.textContent = lblMap[cleanRange] || (cleanRange + ' Days');

  renderKPIs();
  try { if (typeof renderCashflow === 'function') renderCashflow(); } catch (_) {}
  try { if (typeof renderDoughnut === 'function') renderDoughnut(); } catch (_) {}
  try { window.LM_DashboardUpgrade?.refresh?.(); } catch (_) {}
}

/* =========================
   INIT
   ========================= */

document.addEventListener("DOMContentLoaded", function () {
  const cs = document.getElementById("customStart");
  if (cs) {
    cs.onchange = function (e) {
      if (!state.customRange) state.customRange = { start: '', end: '' };
      state.customRange.start = e.target.value;
      if (state.customRange.end) renderKPIs();
    };
  }

  const ce = document.getElementById("customEnd");
  if (ce) {
    ce.onchange = function (e) {
      if (!state.customRange) state.customRange = { start: '', end: '' };
      state.customRange.end = e.target.value;
      if (state.customRange.start) renderKPIs();
    };
  }

  const ranges = ["7", "30", "90", "365", "custom"];

  ranges.forEach(r => {
    const btn = document.getElementById("btn-" + r);
    if (btn) {
      btn.addEventListener("click", function () {
        setTimeRange(r);
      });
    }
  });
});
async function loadSettings() {
  /* Guard: DB not open yet → resolve immediately, theme comes from localStorage */
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const t   = db.transaction(['settings'], 'readonly');
      const s   = t.objectStore('settings');
      const req = s.get('appSettings');
      req.onsuccess = () => {
        if (req.result && req.result.value) settings = req.result.value;
        resolve();
      };
      req.onerror = () => resolve();
    } catch (e) {
      /* IDB not ready – resolve silently */
      resolve();
    }
  });
}

document.addEventListener('DOMContentLoaded', () => {
  /* Apply theme synchronously from best available source */
  let loaded = {};
  try {
    /* 1. Try user-scoped key first (most recent save) */
    const uid = window.LM_Auth?.getCurrentUserId?.();
    if (uid && uid !== 'default') {
      const raw = localStorage.getItem(`lm_u_${uid}_appSettings`);
      if (raw) loaded = JSON.parse(raw);
    }
    /* 2. Fallback to shared appSettings */
    if (!loaded.theme) {
      const raw = localStorage.getItem('appSettings');
      if (raw) loaded = JSON.parse(raw);
    }
  } catch {}

  /* Merge into module-level settings */
  settings = { ...loaded };

  /* Apply theme to BOTH html and body */
  const theme = settings.theme || 'light';
  document.documentElement.setAttribute('data-theme', theme);
  document.body.setAttribute('data-theme', theme);
  try { window.AndroidBridge?.setSystemBarTheme?.(theme === 'dark'); } catch (e) {}
  const dSw = document.getElementById('drawerDarkModeSwitch');
  if (dSw) dSw.classList.toggle('active', theme === 'dark');

  /* Sync icon */
  if (typeof updateThemeIconElements === 'function') {
    updateThemeIconElements(theme);
  } else {
    const iconValue = theme === 'dark' ? '🌙' : '☀️';
    const icon = document.getElementById('themeIcon');
    if (icon) icon.textContent = iconValue;
  }
});


function renderBudgetOverview() {
  const wrap = document.getElementById('budgetOverview');
  if (!wrap) return;
  const month = new Date().toISOString().slice(0,7);
  const monthBudgets = state.budgets.filter(b=>b.month===month);
  if (!monthBudgets.length) {
    wrap.innerHTML = '<div class="empty-state" style="padding:24px"><div class="empty-state-icon">🎯</div><div class="empty-state-text">No budgets set for this month. <button style="color:var(--teal);background:none;border:none;cursor:pointer;font-size:13px;" onclick="showBudgetsModal();">Add one →</button></div></div>';
    return;
  }
  const actuals = window.LM_BudgetService
    ? window.LM_BudgetService.getCategoryActuals(month, state.transactions)
    : null;
  wrap.innerHTML = monthBudgets.map(b => {
    const actual = actuals ? (actuals[b.category] || 0) : state.transactions.filter(t=>t.type==='out'&&t.category===b.category&&t.date.startsWith(month)).reduce((s,t)=>s+(+t.amount||0),0);
    const status = window.LM_BudgetService ? window.LM_BudgetService.getBudgetStatus(b, actual) : null;
    const rawPct = status ? status.rawPct : (b.limit > 0 ? Math.round((actual/b.limit)*100) : 0);
    const pct = status ? status.pct : Math.min(rawPct, 100);
    const cls = status ? status.cls : (rawPct >= 100 ? 'over' : pct > 90 ? 'danger' : pct > 70 ? 'warning' : 'safe');
    const pctLabel = rawPct > 100 ? `<span style="color:var(--rose);font-weight:700;font-size:11px;">+${rawPct-100}% over</span>` : `${rawPct}%`;
    const rolloverTag = b.rollover ? `<span title="Rollover Active" style="font-size:10px;padding:1px 5px;border-radius:4px;background:rgba(16,185,129,0.15);color:#10b981;border:1px solid rgba(16,185,129,0.3);margin-left:5px;font-weight:600;">🔄 Rollover</span>` : '';
    return `<div class="budget-item">
      <div class="budget-item-header">
        <span class="budget-item-name">${b.category}${rolloverTag}</span>
        <span class="budget-item-amounts">${fmtINR(actual)} / ${fmtINR(b.limit)} &nbsp;${pctLabel}</span>
      </div>
      <div class="budget-bar-bg"><div class="budget-bar-fill ${cls}" style="width:${pct}%"></div></div>
    </div>`;
  }).join('');
}

/* ─────────────────────────────────────────────
   SIDEBAR (Delegated to LM_SidebarController)
───────────────────────────────────────────── */
const toggleSidebar = (typeof window !== 'undefined' && window.toggleSidebar) ? window.toggleSidebar : function() {
  if (typeof window !== 'undefined' && window.LM_SidebarController) {
    return window.LM_SidebarController.toggleSidebar();
  }
};
const closeSidebar = (typeof window !== 'undefined' && window.closeSidebar) ? window.closeSidebar : function() {
  if (typeof window !== 'undefined' && window.LM_SidebarController) {
    return window.LM_SidebarController.closeSidebar();
  }
};

window.toggleSidebar = toggleSidebar;
window.closeSidebar = closeSidebar;

const _bottomNavEl = document.getElementById('bottomNav');
if (_bottomNavEl && !window.LM_BnavDelegated) {
  _bottomNavEl.addEventListener('click', function(e) {
    const btn = e.target.closest('.bnav-item');
    if (!btn) return;

    const page = btn.id.replace('bnav-', '');

    // Option 1: "More" opens dedicated full-screen categorized Android More Hub (#page-more)
    if (page === 'more') {
      document.querySelectorAll('.bnav-item').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      showPage('more');
      return;
    }

    // Update bottom-nav active state immediately
    document.querySelectorAll('.bnav-item').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');

    // Now switch the page
    try { window.LM_Haptic?.selection?.(); } catch (_) {}
    showPage(page);
  });
}

// ── Dashboard Credit Card Bill Reminders Widget ──────────────
function renderDashboardCreditCardReminders() {
  if (window.LM_CreditCardsUI && typeof window.LM_CreditCardsUI.renderDashboardWidget === 'function') {
    try {
      window.LM_CreditCardsUI.renderDashboardWidget();
      window.LM_CreditCardsUI.renderUrgentBanner();
    } catch (e) {
      console.warn('[LM] renderDashboardCreditCardReminders error:', e);
    }
  }
}
window.renderDashboardCreditCardReminders = renderDashboardCreditCardReminders;

// ── Dashboard Vehicle Maintenance Alerts Widget ──────────────
function renderDashboardVehicleAlerts() {
  if (window.LM_VehicleUI && typeof window.LM_VehicleUI.renderDashboardWidget === 'function') {
    try {
      window.LM_VehicleUI.renderDashboardWidget();
    } catch (e) {
      console.warn('[LM] renderDashboardVehicleAlerts error:', e);
    }
  }
}
window.renderDashboardVehicleAlerts = renderDashboardVehicleAlerts;

// ── Dashboard Wealth Summary Widget ──────────────────────────
function renderDashboardWealthWidget() {
  const wrap = document.getElementById('dashWealthWidget');
  if (!wrap) return;

  const investments = state.investments || [];
  const emiLoans    = state.emi_loans   || [];

  let stockInvested = 0;
  let stockAssets = 0;
  if (window.LM_StockPortfolioService && typeof window.LM_StockPortfolioService.getPortfolioSummary === 'function') {
    try {
      const summary = window.LM_StockPortfolioService.getPortfolioSummary();
      stockInvested = Number(summary?.totalInvested) || 0;
      stockAssets = Number(summary?.totalCurrentValue) || 0;
    } catch(e) {}
  }

  const activeInvestments = investments.filter(a => {
    if (typeof window.LM_isClosedOrMatured === 'function') return !window.LM_isClosedOrMatured(a);
    if (typeof isAssetClosedOrMatured === 'function') return !isAssetClosedOrMatured(a);
    if (a.status === 'closed' || a.status === 'matured' || a.isClosed || a.closed) return false;
    return true;
  });

  const totalAssets      = activeInvestments.reduce((s,a) => {
    const qty    = parseFloat(a.qty || a.stockQty || 0) || 0;
    const buyP   = parseFloat(a.buyPrice || a.avgCost || a.stockBuyPrice || 0) || 0;
    const curP   = parseFloat(a.currentPrice || a.ltp || a.stockCurrentPrice || buyP) || 0;
    const t      = (a.type || '').toUpperCase();
    const simple = ['GOLD','SILVER','PHYSICAL','COMMODITY','STOCK'];
    if (simple.includes(t)) return s + qty * (curP || buyP);
    return s + (parseFloat(a.principal || a.currentValue || a.amount || 0) || 0);
  }, 0) + stockAssets;
  const totalLiabilities = emiLoans.reduce((s,l) => s + (parseFloat(l.outstanding) || 0), 0);
  const netWorth         = totalAssets - totalLiabilities;
  const invested         = activeInvestments.reduce((s,a) => {
    const qty  = parseFloat(a.qty || a.stockQty || 0) || 0;
    const buyP = parseFloat(a.buyPrice || a.avgCost || a.stockBuyPrice || 0) || 0;
    const t    = (a.type || '').toUpperCase();
    const simple = ['GOLD','SILVER','PHYSICAL','COMMODITY','STOCK'];
    if (simple.includes(t)) return s + qty * buyP;
    return s + (parseFloat(a.principal || a.amount || 0) || 0);
  }, 0) + stockInvested;
  const pnl  = totalAssets - invested;
  const pnlP = invested > 0 ? ((pnl / invested) * 100).toFixed(1) : 0;

  if (investments.length === 0 && emiLoans.length === 0 && stockAssets === 0) {
    wrap.innerHTML = `
      <div class="chart-card" style="text-align:center;padding:24px;">
        <div style="font-size:28px;margin-bottom:8px;">💼</div>
        <div style="font-size:14px;color:var(--text-3);margin-bottom:12px;">No wealth data yet</div>
        <button class="btn-submit" style="width:auto;padding:8px 20px;margin:0;font-size:13px;" onclick="showPage('wealth')">Set Up Wealth →</button>
      </div>`;
    return;
  }

  wrap.innerHTML = `
    <div class="chart-card">
      <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:14px;margin-bottom:14px;">
        <div>
          <div class="kpi-label">NET WORTH</div>
          <div class="${netWorth<0?'live-glow-text-red':''}" style="font-family:var(--font-m);font-size:clamp(18px,3vw,24px);font-weight:700;color:${netWorth>=0?'var(--teal)':'var(--rose)'};display:flex;align-items:center;gap:4px;">${netWorth<0?'<span class="live-arrow-down">▼</span> ':''}${fmtINR(netWorth)}</div>
        </div>
        <div>
          <div class="kpi-label">ASSETS</div>
          <div class="live-glow-text-green" style="font-family:var(--font-m);font-size:clamp(18px,3vw,24px);font-weight:700;color:var(--emerald);display:flex;align-items:center;gap:4px;"><span class="live-arrow-up">▲</span> ${fmtINR(totalAssets)}</div>
        </div>
        <div>
          <div class="kpi-label">P&amp;L</div>
          <div class="${pnl>=0?'live-glow-text-green':'live-glow-text-red'}" style="font-family:var(--font-m);font-size:16px;font-weight:600;color:${pnl>=0?'var(--emerald)':'var(--rose)'};display:flex;align-items:center;gap:4px;">${pnl>=0?'<span class="live-arrow-up">▲</span> +':'<span class="live-arrow-down">▼</span> '}${fmtINR(pnl)} <span style="font-size:11px;">(${pnlP}%)</span></div>
        </div>
        <div>
          <div class="kpi-label">LIABILITIES</div>
          <div class="${totalLiabilities>0?'live-glow-text-red':''}" style="font-family:var(--font-m);font-size:16px;font-weight:600;color:${totalLiabilities>0?'var(--rose)':'var(--text-3)'};display:flex;align-items:center;gap:4px;">${totalLiabilities>0?'<span class="live-arrow-down">▼</span> ':''}${fmtINR(totalLiabilities)}</div>
        </div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="section-action" onclick="showPage('wealth')">📊 View Wealth →</button>
        <button class="section-action" onclick="showPage('stocks')">📈 Stocks →</button>
        <button class="section-action" onclick="showPage('essentials')">🛡️ Health Check →</button>
      </div>
    </div>`;
}

/* ════════════════════════════════════════════════════════════
   PHASE 2A – FINANCIAL HEALTH SCORE
════════════════════════════════════════════════════════════ */
function calculateFinancialHealth() {
  const k = calculateKPIs();
  const month = new Date().toISOString().slice(0, 7);

  // 1. Savings Rate (0–30 pts)
  let savingsRate = parseFloat(k.savingsRate) || 0;
  let monthlyIncome = (k.avgDailyIncome || 0) * 30;

  // Fallback to all-time / multi-month income run-rate if current window has no income
  if (monthlyIncome <= 0 && state.transactions && state.transactions.length > 0) {
    const allIncomes = state.transactions.filter(t => t.type === 'in' || t.type === 'income');
    if (allIncomes.length > 0) {
      const sumInc = allIncomes.reduce((s, t) => s + (parseFloat(t.amount) || 0), 0);
      const firstDate = new Date(allIncomes[allIncomes.length - 1].date || allIncomes[allIncomes.length - 1].createdAt || Date.now());
      const monthsSpanned = Math.max(1, (Date.now() - firstDate.getTime()) / (30 * 86400000));
      monthlyIncome = sumInc / monthsSpanned;
      if (savingsRate <= 0) {
        const sumOut = state.transactions.filter(t => t.type === 'out').reduce((s, t) => s + (parseFloat(t.amount) || 0), 0);
        const monthlyOut = sumOut / monthsSpanned;
        savingsRate = monthlyIncome > 0 ? Math.max(0, parseFloat((((monthlyIncome - monthlyOut) / monthlyIncome) * 100).toFixed(1))) : 0;
      }
    }
  }
  if (monthlyIncome <= 0 && state.essentials_settings && state.essentials_settings.monthlyIncome) {
    monthlyIncome = parseFloat(state.essentials_settings.monthlyIncome) || 0;
  }

  const savingsPts = savingsRate >= 30 ? 30 : savingsRate >= 20 ? 25 : savingsRate >= 10 ? 18 : savingsRate > 0 ? 12 : 0;

  // 2. Debt-to-Income / Debt Service Ratio (0–25 pts)
  let totalDebt = 0;
  let monthlyDebtService = 0;

  // EMI loans (Wealth module)
  (state.emi_loans || []).forEach(l => {
    const out = parseFloat(l.outstanding || l.remainingAmount || 0) || 0;
    totalDebt += out;
    const emi = parseFloat(l.emi || l.monthlyEmi || 0) || (out > 0 ? out / Math.max(1, (l.tenureMonths || 12)) : 0);
    monthlyDebtService += emi;
  });

  // Loans & EMIs module
  (state.loans || []).forEach(l => {
    const out = parseFloat(l.remainingAmount !== undefined ? l.remainingAmount : l.amount) || 0;
    totalDebt += out;
    const emi = parseFloat(l.emi || l.monthlyEmi || 0) || (out > 0 ? out / Math.max(1, (l.tenureMonths || 12)) : 0);
    monthlyDebtService += emi;
  });

  // Credit card current obligations (minimum ~5% monthly service)
  (state.credit_cards || []).forEach(c => {
    const due = parseFloat(c.current_due || 0) || 0;
    totalDebt += due;
    monthlyDebtService += Math.round(due * 0.05);
  });

  let debtPts = 25;
  let dtiPct = 0;
  if (totalDebt === 0) {
    debtPts = 25;
    dtiPct = 0;
  } else if (monthlyIncome > 0) {
    const dti = monthlyDebtService / monthlyIncome;
    dtiPct = Math.round(dti * 100);
    debtPts = dti <= 0.20 ? 25 : dti <= 0.35 ? 20 : dti <= 0.50 ? 14 : 6;
  } else {
    // If income is not yet specified, judge by debt magnitude
    debtPts = totalDebt <= 50000 ? 22 : totalDebt <= 200000 ? 18 : 12;
  }

  // 3. Emergency Fund – Liquid Reserves (0–25 pts)
  let totalLiquidSavings = 0;

  // A: Liquid Bank Accounts & Cash Wallets
  if (typeof getAccountSummaries === 'function') {
    const accs = getAccountSummaries();
    Object.keys(accs).forEach(a => {
      const b = Number(accs[a].balance || 0);
      if (b > 0) totalLiquidSavings += b;
    });
  } else if (Array.isArray(state.accounts)) {
    state.accounts.forEach(a => {
      const b = Number(a.balance || 0);
      if (b > 0) totalLiquidSavings += b;
    });
  }

  // B: Liquid & Deposit Investments (FDs, RDs, Liquid Funds, Cash)
  (state.investments || []).forEach(inv => {
    if (typeof window.LM_isClosedOrMatured === 'function' && window.LM_isClosedOrMatured(inv)) return;
    const t = (inv.type || '').toUpperCase();
    const cat = (inv.wealthCategory || '').toLowerCase();
    if (['FD', 'RD', 'CASH', 'SAVINGS', 'LIQUID', 'EMERGENCY_FUND'].includes(t) || cat.includes('cash') || cat.includes('liquid') || cat.includes('deposit')) {
      const cur = typeof getAssetCurrentValue === 'function' ? getAssetCurrentValue(inv) : (parseFloat(inv.currentValue || inv.amount || 0) || 0);
      totalLiquidSavings += cur;
    }
  });

  // C: Savings Goals Store
  (state.savings || []).forEach(x => {
    totalLiquidSavings += (parseFloat(x.amount || x.balance || 0) || 0);
  });

  const monthlyExpense = (k.avgDailyExpense * 30) || 0;
  let emergencyPts = 0;
  let monthsCovered = 0;
  if (monthlyExpense > 0) {
    monthsCovered = totalLiquidSavings / monthlyExpense;
    emergencyPts = monthsCovered >= 6 ? 25 : monthsCovered >= 3 ? 20 : monthsCovered >= 1 ? 14 : monthsCovered > 0 ? 8 : 0;
  } else if (totalLiquidSavings > 0) {
    emergencyPts = 25;
    monthsCovered = 12;
  }

  // 4. Budget Adherence & Spending Discipline (0–20 pts)
  const monthBudgets = (state.budgets || []).filter(b => b.month === month);
  let budgetPts = 15;
  let budgetStatus = 'On Track';
  if (monthBudgets.length > 0) {
    const onTrack = monthBudgets.filter(b => {
      const actual = (state.transactions || [])
        .filter(t => t.type === 'out' && t.category === b.category && (t.date || '').startsWith(month))
        .reduce((s, t) => s + (+t.amount || 0), 0);
      return actual <= b.limit;
    }).length;
    budgetPts = Math.round((onTrack / monthBudgets.length) * 20);
    budgetStatus = budgetPts >= 16 ? 'On Track' : budgetPts >= 10 ? 'Moderate' : 'Over Budget';
  } else if (monthlyIncome > 0 && monthlyExpense > 0) {
    // Reward disciplined spending within reasonable % of income
    const ratio = monthlyExpense / monthlyIncome;
    if (ratio <= 0.50) { budgetPts = 20; budgetStatus = 'Disciplined (≤50%)'; }
    else if (ratio <= 0.70) { budgetPts = 18; budgetStatus = 'Balanced (≤70%)'; }
    else if (ratio <= 0.90) { budgetPts = 15; budgetStatus = 'Within Means'; }
    else if (ratio <= 1.00) { budgetPts = 12; budgetStatus = 'Break-even'; }
    else { budgetPts = 6; budgetStatus = 'Deficit Spending'; }
  }

  const score = Math.min(100, Math.max(0, Math.round(savingsPts + debtPts + emergencyPts + budgetPts)));
  const grade = score >= 80 ? 'Excellent' : score >= 60 ? 'Good' : score >= 40 ? 'Fair' : 'Needs Work';
  const color = score >= 80 ? 'var(--emerald)' : score >= 60 ? 'var(--teal)' : score >= 40 ? 'var(--gold)' : 'var(--rose)';

  return {
    score, grade, color,
    savingsPts, debtPts, emergencyPts, budgetPts,
    savingsRate, dtiPct, monthsCovered,
    totalDebt, totalSavings: totalLiquidSavings,
    monthlyExpense, monthlyIncome, budgetStatus
  };
}

function renderHealthScore() {
  const wrap = document.getElementById('healthScoreWidget');
  if (!wrap) return;
  const h = calculateFinancialHealth();
  const R = 52;
  const C = 2 * Math.PI * R;
  const offset = C - (h.score / 100) * C;

  let tipText = '';
  if (h.savingsPts < 20) {
    tipText = '💡 Tip: Boost savings rate above 20% to reach an Excellent financial health tier.';
  } else if (h.debtPts < 18) {
    tipText = '💡 Tip: Pay down outstanding loans or credit debt to significantly enhance debt-to-income score.';
  } else if (h.emergencyPts < 18) {
    tipText = '💡 Tip: Build an emergency buffer covering 3–6 months of basic expenses for total peace of mind.';
  } else if (h.budgetPts < 15) {
    tipText = '💡 Tip: Keep spending strictly within monthly category budgets to protect your cash reserves.';
  } else {
    tipText = '🎉 Excellent habits! Your savings rate, low liabilities, and budget adherence are at peak levels.';
  }

  const fmt = (n) => typeof fmtINR === 'function' ? fmtINR(n) : ('₹' + Math.round(n).toLocaleString('en-IN'));

  wrap.innerHTML = `
    <div class="lm-health-inner">
      <div class="lm-health-ring-box">
        <svg width="116" height="116" style="transform:rotate(-90deg);">
          <circle cx="58" cy="58" r="${R}" fill="none" stroke="var(--bg3)" stroke-width="10"/>
          <circle cx="58" cy="58" r="${R}" fill="none" stroke="${h.color}" stroke-width="10"
            stroke-dasharray="${C.toFixed(2)}" stroke-dashoffset="${offset.toFixed(2)}"
            stroke-linecap="round" style="transition:stroke-dashoffset 0.9s ease;"/>
        </svg>
        <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;">
          <div class="tabular-nums" style="font-size:25px;font-weight:800;color:${h.color};line-height:1;">${h.score}</div>
          <div style="font-size:10.5px;color:var(--text-3);font-weight:600;margin-top:2px;">${h.grade}</div>
        </div>
      </div>

      <div style="flex:1;min-width:170px;">
        ${_healthBar('Savings Rate', h.savingsPts, 30, h.savingsRate + '%')}
        ${_healthBar('Debt Ratio', h.debtPts, 25, h.totalDebt > 0 ? (h.dtiPct > 0 ? h.dtiPct + '% DTI' : fmt(h.totalDebt) + ' debt') : 'Debt-free')}
        ${_healthBar('Runway', h.emergencyPts, 25, h.totalSavings > 0 ? (h.monthsCovered > 0 ? h.monthsCovered.toFixed(1) + ' mo' : fmt(h.totalSavings)) : 'No buffer')}
        ${_healthBar('Budgets', h.budgetPts, 20, h.budgetStatus || (h.budgetPts >= 16 ? 'On Track' : h.budgetPts >= 10 ? 'Moderate' : 'Over Budget'))}
      </div>
    </div>
    <div class="lm-health-tip">${tipText}</div>`;
}

function _healthBar(label, pts, max, detail) {
  const pct = max > 0 ? Math.round((pts / max) * 100) : 0;
  const color = pct >= 80 ? 'var(--emerald)' : pct >= 55 ? 'var(--teal)' : pct >= 35 ? 'var(--gold)' : 'var(--rose)';
  return `
    <div style="margin-bottom:10px;">
      <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:3px;">
        <span style="color:var(--text-2);">${label}</span>
        <span style="color:${color};font-family:var(--font-m);font-weight:600;">${pts}/${max} · ${detail}</span>
      </div>
      <div style="height:5px;background:var(--bg3);border-radius:3px;overflow:hidden;">
        <div style="height:100%;width:${pct}%;background:${color};border-radius:3px;transition:width 0.8s ease;"></div>
      </div>
    </div>`;
}

/* ════════════════════════════════════════════════════════════
   PHASE 2E – MONTH-OVER-MONTH ANALYTICS
════════════════════════════════════════════════════════════ */
function renderMoMWidget() {
  const wrap = document.getElementById('momWidget');
  if (!wrap) return;

  const now = new Date();
  const curMonth = now.toISOString().slice(0, 7);
  const prevDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevMonth = prevDate.toISOString().slice(0, 7);

  const curTx  = (state.transactions || []).filter(t => (t.date || '').startsWith(curMonth));
  const prevTx = (state.transactions || []).filter(t => (t.date || '').startsWith(prevMonth));

  const curIncome  = curTx.filter(t => t.type === 'in').reduce((s, t) => s + (+t.amount || 0), 0);
  const curExpense = curTx.filter(t => t.type === 'out').reduce((s, t) => s + (+t.amount || 0), 0);
  const prevIncome  = prevTx.filter(t => t.type === 'in').reduce((s, t) => s + (+t.amount || 0), 0);
  const prevExpense = prevTx.filter(t => t.type === 'out').reduce((s, t) => s + (+t.amount || 0), 0);

  function momPct(cur, prev) {
    if (!prev) return cur > 0 ? '+100%' : '—';
    const d = ((cur - prev) / prev * 100);
    return (d >= 0 ? '+' : '') + d.toFixed(1) + '%';
  }
  function momColor(cur, prev, lowerIsBetter) {
    if (!prev) return 'var(--text-3)';
    return lowerIsBetter
      ? (cur <= prev ? 'var(--emerald)' : 'var(--rose)')
      : (cur >= prev ? 'var(--emerald)' : 'var(--rose)');
  }

  // Per-category comparison (top 5 expense cats)
  const curCats  = {};
  const prevCats = {};
  curTx.filter(t => t.type === 'out').forEach(t => { curCats[t.category] = (curCats[t.category] || 0) + (+t.amount || 0); });
  prevTx.filter(t => t.type === 'out').forEach(t => { prevCats[t.category] = (prevCats[t.category] || 0) + (+t.amount || 0); });
  const allCats = [...new Set([...Object.keys(curCats), ...Object.keys(prevCats)])];
  const topCats = allCats.sort((a, b) => (curCats[b] || 0) - (curCats[a] || 0)).slice(0, 5);

  if (!curTx.length && !prevTx.length) {
    wrap.innerHTML = `<div class="chart-card" style="text-align:center;padding:20px;color:var(--text-3);font-size:13px;">No transactions yet to compare.</div>`;
    return;
  }

  const prevLabel = prevDate.toLocaleString('default', { month: 'short' });
  const curLabel  = now.toLocaleString('default', { month: 'short' });

  wrap.innerHTML = `
    <div class="chart-card" style="padding:16px;">
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:14px;">
        <div style="background:var(--bg3);border-radius:10px;padding:12px;">
          <div style="font-size:11px;color:var(--text-3);margin-bottom:4px;">Income ${curLabel} vs ${prevLabel}</div>
          <div style="font-family:var(--font-m);font-size:18px;font-weight:700;color:var(--emerald);">${fmtINR(curIncome)}</div>
          <div style="font-size:12px;color:${momColor(curIncome, prevIncome, false)};">${momPct(curIncome, prevIncome)} <span style="color:var(--text-3);">prev ${fmtINR(prevIncome)}</span></div>
        </div>
        <div style="background:var(--bg3);border-radius:10px;padding:12px;">
          <div style="font-size:11px;color:var(--text-3);margin-bottom:4px;">Expense ${curLabel} vs ${prevLabel}</div>
          <div style="font-family:var(--font-m);font-size:18px;font-weight:700;color:var(--rose);">${fmtINR(curExpense)}</div>
          <div style="font-size:12px;color:${momColor(curExpense, prevExpense, true)};">${momPct(curExpense, prevExpense)} <span style="color:var(--text-3);">prev ${fmtINR(prevExpense)}</span></div>
        </div>
      </div>
      ${topCats.length ? `
      <div style="font-size:11px;font-weight:600;color:var(--text-3);margin-bottom:8px;letter-spacing:.5px;">TOP CATEGORIES</div>
      ${topCats.map(cat => {
        const cur = curCats[cat] || 0;
        const prev = prevCats[cat] || 0;
        const pct = momPct(cur, prev);
        const col = momColor(cur, prev, true);
        return `<div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px solid var(--bg3);">
          <span style="font-size:13px;color:var(--text-2);">${cat}</span>
          <div style="text-align:right;">
            <span style="font-family:var(--font-m);font-size:13px;color:var(--text);">${fmtINR(cur)}</span>
            <span style="font-size:11px;color:${col};margin-left:6px;">${pct}</span>
          </div>
        </div>`;
      }).join('')}` : ''}
    </div>`;
}

/* ════════════════════════════════════════════════════════════
   PHASE 2C – SAVINGS GOALS TRACKER
════════════════════════════════════════════════════════════ */
let _sgRows = []; // cached for CSV import flow

async function renderSavingsGoals() {
  const wrap = document.getElementById('savingsGoalsList');
  if (!wrap) return;
  _sgRows = await getAll('savings_goals');
  if (!_sgRows.length) {
    wrap.innerHTML = `
      <div class="chart-card" style="text-align:center;padding:32px;">
        <div style="font-size:36px;margin-bottom:8px;">🎯</div>
        <div style="font-size:14px;color:var(--text-3);margin-bottom:16px;">No savings goals yet.</div>
        <button class="btn-submit" style="width:auto;padding:8px 24px;margin:0;" onclick="openSavingsGoalModal()">Create First Goal</button>
      </div>`;
    return;
  }
  wrap.innerHTML = _sgRows.map(g => _sgGoalCard(g)).join('');
}

function _sgGoalCard(g) {
  const target  = parseFloat(g.target) || 0;
  const current = parseFloat(g.current) || 0;
  const pct     = target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0;
  const color   = pct >= 100 ? 'var(--emerald)' : pct >= 60 ? 'var(--teal)' : pct >= 30 ? 'var(--gold)' : 'var(--rose)';
  const remaining = Math.max(0, target - current);

  let projectedLabel = '';
  if (g.monthly > 0 && remaining > 0) {
    const monthsLeft = Math.ceil(remaining / g.monthly);
    const projDate = new Date();
    projDate.setMonth(projDate.getMonth() + monthsLeft);
    projectedLabel = `Projected: ${projDate.toLocaleDateString('default', { month: 'short', year: 'numeric' })}`;
  }

  let deadlineWarning = '';
  if (g.deadline) {
    const daysLeft = Math.ceil((new Date(g.deadline) - new Date()) / 86400000);
    if (daysLeft < 0) deadlineWarning = `<span style="color:var(--rose);font-size:11px;">⚠ Overdue by ${Math.abs(daysLeft)}d</span>`;
    else if (daysLeft <= 30) deadlineWarning = `<span style="color:var(--gold);font-size:11px;">⏳ ${daysLeft}d left</span>`;
  }

  return `
    <div class="chart-card" style="padding:16px;margin-bottom:12px;">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:10px;">
        <div>
          <div style="font-weight:600;font-size:15px;color:var(--text);">${g.name || 'Goal'}</div>
          ${g.category ? `<div style="font-size:11px;color:var(--text-3);">${g.category}</div>` : ''}
        </div>
        <div style="display:flex;gap:8px;align-items:center;">
          ${deadlineWarning}
          <button class="section-action" onclick="openSavingsGoalModal(${g.id})">Edit</button>
          <button class="section-action" style="color:var(--rose);" onclick="deleteSavingsGoal(${g.id})">Del</button>
        </div>
      </div>
      <div style="display:flex;justify-content:space-between;font-size:13px;color:var(--text-2);margin-bottom:6px;">
        <span>${fmtINR(current)} saved</span>
        <span style="color:${color};font-weight:600;">${pct}% · ${fmtINR(target)} target</span>
      </div>
      <div style="height:8px;background:var(--bg3);border-radius:4px;overflow:hidden;margin-bottom:8px;">
        <div style="height:100%;width:${pct}%;background:${color};border-radius:4px;transition:width 0.8s;"></div>
      </div>
      <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--text-3);">
        <span>${remaining > 0 ? fmtINR(remaining) + ' remaining' : '🎉 Goal reached!'}</span>
        <span>${projectedLabel}${g.monthly > 0 ? ' · ' + fmtINR(g.monthly) + '/mo' : ''}</span>
      </div>
    </div>`;
}

function openSavingsGoalModal(id) {
  const modal = document.getElementById('savingsGoalModal');
  if (!modal) return;
  document.getElementById('sgEditId').value = '';
  document.getElementById('sgName').value = '';
  document.getElementById('sgTarget').value = '';
  document.getElementById('sgCurrent').value = '';
  document.getElementById('sgDeadline').value = '';
  document.getElementById('sgMonthly').value = '';
  document.getElementById('sgCategory').value = '';

  if (id) {
    const g = _sgRows.find(r => r.id === id);
    if (g) {
      document.getElementById('sgEditId').value = g.id;
      document.getElementById('sgName').value = g.name || '';
      document.getElementById('sgTarget').value = g.target || '';
      document.getElementById('sgCurrent').value = g.current || '';
      document.getElementById('sgDeadline').value = g.deadline || '';
      document.getElementById('sgMonthly').value = g.monthly || '';
      document.getElementById('sgCategory').value = g.category || '';
    }
  }
  modal.style.display = 'flex';
}

function closeSavingsGoalModal() {
  const modal = document.getElementById('savingsGoalModal');
  if (modal) modal.style.display = 'none';
}

function _lmGetUnifiedGoals() {
  const byKey = new Map();
  const listA = Array.isArray(state.savings_goals) ? state.savings_goals : [];
  const listB = Array.isArray(state.savings) ? state.savings : [];
  [...listA, ...listB].forEach(g => {
    if (!g) return;
    const key = g.id != null ? String(g.id) : String(g.name || '').toLowerCase();
    const prev = byKey.get(key);
    const curVal = Number(g.current ?? g.amount ?? g.saved ?? g.balance ?? 0) || 0;
    const merged = {
      ...(prev || {}),
      ...g,
      current: prev ? Math.max(Number(prev.current) || 0, curVal) : curVal
    };
    byKey.set(key, merged);
  });
  return Array.from(byKey.values());
}
window.LM_getUnifiedGoals = _lmGetUnifiedGoals;

async function _lmSyncGoalStores(source, payload) {
  try {
    if (source === 'delete' && payload && payload.id != null) {
      const targetId = String(payload.id);
      state.savings = (state.savings || []).filter(x => String(x.id) !== targetId);
      state.savings_goals = (state.savings_goals || []).filter(x => String(x.id) !== targetId);
    } else if (payload && payload.id != null) {
      const norm = {
        ...payload,
        current: Number(payload.current ?? payload.amount ?? payload.saved ?? payload.balance ?? 0) || 0
      };
      const upsert = (arr) => {
        const list = Array.isArray(arr) ? arr.slice() : [];
        const idx = list.findIndex(x => String(x.id) === String(norm.id));
        if (idx >= 0) list[idx] = { ...list[idx], ...norm };
        else list.push(norm);
        return list;
      };
      state.savings_goals = upsert(state.savings_goals);
      state.savings = upsert(state.savings);
    }
    if (window.LM_DashboardUpgrade && typeof window.LM_DashboardUpgrade.renderSavingsGoalsWidget === 'function') {
      window.LM_DashboardUpgrade.renderSavingsGoalsWidget();
    }
  } catch (e) { console.warn('[LM] Goal store sync warning:', e); }
}
window.LM_syncGoalStores = _lmSyncGoalStores;

async function saveSavingsGoal() {
  const name    = document.getElementById('sgName').value.trim();
  const target  = parseFloat(document.getElementById('sgTarget').value) || 0;
  const current = parseFloat(document.getElementById('sgCurrent').value) || 0;
  const deadline = document.getElementById('sgDeadline').value;
  const monthly  = parseFloat(document.getElementById('sgMonthly').value) || 0;
  const category = document.getElementById('sgCategory').value.trim();
  const editId   = document.getElementById('sgEditId').value;

  if (!name || !target) { showToast('Name and target amount are required.', 'warning'); return; }

  const record = { name, target, current, deadline, monthly, category, createdAt: new Date().toISOString() };
  if (editId) record.id = /^\d+$/.test(String(editId)) ? parseInt(editId, 10) : editId;

  const savedId = await put('savings_goals', record);
  if (!record.id && savedId != null) record.id = savedId;
  await _lmSyncGoalStores('savings_goals', record);
  closeSavingsGoalModal();
  showToast(editId ? 'Goal updated!' : 'Goal created!', 'success');
  renderSavingsGoals();
}

async function deleteSavingsGoal(id) {
  const ok = window.LM_Dialog?.confirm
    ? await window.LM_Dialog.confirm('Delete this savings goal?', { title: 'Delete Goal', confirmText: 'Delete', danger: true })
    : confirm('Delete this savings goal?');
  if (!ok) return;
  await del('savings_goals', id);
  state.savings_goals = (state.savings_goals || []).filter(g => String(g.id) !== String(id));
  if (typeof window.LM_syncGoalStores === 'function') await window.LM_syncGoalStores('delete', { id });
  if (window.LM_EnterpriseUI?.snackbar) window.LM_EnterpriseUI.snackbar('Goal deleted', { tone: 'info' });
  else showToast('Goal deleted.', 'info');
  renderSavingsGoals();
}

/* ════════════════════════════════════════════════════════════
   PHASE 2G – CSV SMART IMPORT (column mapper)
════════════════════════════════════════════════════════════ */
let _csvImportRows = [];
let _csvImportHeaders = [];

function openCsvImportModal(csvText) {
  const rows = _normalizeCsvParsedTo2D(csvText);
  if (rows.length < 2) { showToast('Empty or invalid CSV.', 'warning'); return; }
  _csvImportHeaders = rows[0].map(h => String(h || '').trim());
  _csvImportRows = rows.slice(1).filter(r => Array.isArray(r) && r.some(c => String(c || '').trim()));

  const LM_FIELDS = ['date', 'type', 'amount', 'category', 'account', 'note'];
  const guesses = {};
  LM_FIELDS.forEach(f => {
    const hit = _csvImportHeaders.findIndex(h => h.toLowerCase().includes(f));
    guesses[f] = hit >= 0 ? _csvImportHeaders[hit] : '';
  });

  const mapper = document.getElementById('csvColumnMapper');
  if (!mapper) return;
  mapper.innerHTML = LM_FIELDS.map(f => `
    <div class="form-group" style="margin-bottom:8px;">
      <label class="form-label" style="font-size:12px;">${f.toUpperCase()}</label>
      <select id="csv_map_${f}" class="form-input" style="font-size:12px;">
        <option value="">(skip)</option>
        ${_csvImportHeaders.map(h => `<option value="${h}" ${guesses[f] === h ? 'selected' : ''}>${h}</option>`).join('')}
      </select>
    </div>`).join('');

  const preview = document.getElementById('csvPreview');
  if (preview) preview.textContent = `${_csvImportRows.length} rows found · first row: ${_csvImportRows[0]?.join(', ') || ''}`;
  const confirmBtn = document.getElementById('csvConfirmImportBtn');
  if (confirmBtn) confirmBtn.style.display = '';

  const pageEl = document.getElementById('page-statement-import');
  if (pageEl && typeof window.showPage === 'function' && window._currentActivePage !== 'statement-import' && window._lmRenderingPage !== 'statement-import') {
    window._lmJustMountedPage = 'statement-import';
    window.showPage('statement-import');
  } else {
    const legacy = document.getElementById('csvImportModal');
    if (legacy) legacy.style.display = 'flex';
  }
}

function closeCsvImportModal() {
  const confirmBtn = document.getElementById('csvConfirmImportBtn');
  if (confirmBtn) confirmBtn.style.display = 'none';
  const mapper = document.getElementById('csvColumnMapper');
  if (mapper) mapper.innerHTML = '';
  const modal = document.getElementById('csvImportModal');
  if (modal) modal.style.display = 'none';
  if (window._currentActivePage === 'statement-import' && typeof window.showPage === 'function') {
    window.showPage('transactions');
  }
}

async function confirmCsvImport() {
  const LM_FIELDS = ['date', 'type', 'amount', 'category', 'account', 'note'];
  const colMap = {};
  LM_FIELDS.forEach(f => {
    const sel = document.getElementById(`csv_map_${f}`);
    if (sel && sel.value) colMap[f] = _csvImportHeaders.indexOf(sel.value);
    else colMap[f] = -1;
  });

  const imported = [];
  for (const row of _csvImportRows) {
    const get = (f) => colMap[f] >= 0 ? (row[colMap[f]] || '').trim() : '';
    const type = _lmNormalizeTxType(get('type'));
    const amount = parseFloat(get('amount').replace(/[^0-9.]/g, '')) || 0;
    if (!amount) continue;
    const t = {
      id: uid('tx'),
      date: get('date') || nowISO(),
      type,
      amount,
      category: get('category') || merchantToCategory(get('note') || get('account')) || 'Other',
      account: get('account') || (state.dropdowns?.accounts?.[0] || 'Cash'),
      note: get('note') || '',
      createdAt: new Date().toISOString()
    };
    await put('transactions', t);
    state.transactions.push(t);
    imported.push(t);
  }
  closeCsvImportModal();
  renderAll();
  autoBackup();
  showToast(`Imported ${imported.length} transactions.`, 'success');
}

/* ════════════════════════════════════════════════════════════
   SMART CSV IMPORT – route non-standard CSVs to column mapper
════════════════════════════════════════════════════════════ */
async function smartImportCSV(txt) {
  const rows = _normalizeCsvParsedTo2D(txt);
  if (!rows.length) return;
  const headers = rows[0].map(h => String(h || '').trim().toLowerCase());
  const LM_STANDARD = ['date', 'type', 'amount', 'category', 'account', 'note'];
  const isStandard = LM_STANDARD.every(f => headers.some(h => h === f || h.includes(f)));
  if (isStandard) {
    return importCSVText(txt);
  }
  openCsvImportModal(txt);
}

/* ════════════════════════════════════════════════════════════
   AUTO NET WORTH SNAPSHOT – once per day on app start
════════════════════════════════════════════════════════════ */
function autoNetWorthSnapshot() {
  setTimeout(async () => {
    try {
      const snaps = state.net_worth_snapshots || [];
      const lastSnap = snaps[snaps.length - 1];
      const today = nowISO();
      if (!lastSnap || lastSnap.date !== today) {
        if (typeof takeNetWorthSnapshot === 'function') {
          await takeNetWorthSnapshot();
          console.log('[LM] Auto net worth snapshot taken for', today);
        }
      }
    } catch (e) { console.warn('[LM] Auto net worth snapshot failed:', e); }
  }, 2500);
}

/* ════════════════════════════════════════════════════════════
   LOW BALANCE ALERT – warn when account balance drops below threshold
════════════════════════════════════════════════════════════ */
function checkLowBalanceAlert() {
  try {
    const threshold = parseFloat(state.settings?.lowBalanceThreshold || 0);
    if (!threshold || threshold <= 0) return;

    const txs = state.transactions || [];
    const accounts = [...new Set(txs.map(t => t.account).filter(Boolean))];

    accounts.forEach(acct => {
      const bal = txs.reduce((sum, t) => {
        if (t.account !== acct) return sum;
        return (t.type === 'in' || t.type === 'income') ? sum + parseFloat(t.amount || 0)
             : (t.type === 'out' || t.type === 'expense') ? sum - parseFloat(t.amount || 0)
             : sum;
      }, 0);
      if (bal < threshold) {
        const fmt = n => '₹' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 0 });
        showToast(`Low balance: "${acct}" has ${fmt(bal)} (threshold: ${fmt(threshold)})`, 'warning');
      }
    });
  } catch (e) { console.warn('[LM] Low balance check failed:', e); }
}

/* ════════════════════════════════════════════════════════════
   SPENDING ANOMALY ALERTS – flag unusual category spikes
════════════════════════════════════════════════════════════ */
function checkSpendingAnomalyAlerts() {
  try {
    if (state.settings?.anomalyAlertsEnabled === false) return;
    const txs = state.transactions || [];
    if (txs.length < 10) return; // not enough data

    const now = new Date();
    const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    // Build per-category monthly totals (last 6 months)
    const catMonthly = {};
    txs.filter(t => t.type === 'out' || t.type === 'expense').forEach(t => {
      const m = (t.date || '').slice(0, 7);
      const cat = t.category || 'Uncategorized';
      if (!catMonthly[cat]) catMonthly[cat] = {};
      catMonthly[cat][m] = (catMonthly[cat][m] || 0) + parseFloat(t.amount || 0);
    });

    const anomalies = [];
    Object.entries(catMonthly).forEach(([cat, months]) => {
      const current = months[thisMonth] || 0;
      if (!current) return;
      const history = Object.entries(months)
        .filter(([m]) => m < thisMonth)
        .map(([, v]) => v);
      if (history.length < 2) return;
      const avg = history.reduce((a, b) => a + b, 0) / history.length;
      if (avg > 0 && current > avg * 1.8) {
        anomalies.push({ cat, current, avg, pct: Math.round((current / avg - 1) * 100) });
      }
    });

    if (anomalies.length === 0) return;

    // Show top anomaly as toast
    anomalies.sort((a, b) => b.pct - a.pct);
    const top = anomalies[0];
    const fmt = n => '₹' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 0 });
    showToast(
      `Spending spike: "${top.cat}" is ${fmt(top.current)} this month (+${top.pct}% vs avg ${fmt(top.avg)})`,
      'warning'
    );

    if (anomalies.length > 1) {
      setTimeout(() => {
        anomalies.slice(1, 3).forEach((a, i) => {
          setTimeout(() => {
            showToast(`High spend: "${a.cat}" up ${a.pct}% vs monthly average`, 'warning');
          }, i * 1500);
        });
      }, 2000);
    }
  } catch (e) { console.warn('[LM] Spending anomaly check failed:', e); }
}

/* ════════════════════════════════════════════════════════════
   PREFERENCES MODAL – sync mode, local backup, alert thresholds, session timeout
════════════════════════════════════════════════════════════ */
async function openPreferencesModal() {
  if (typeof window.showPage === 'function' && typeof window.LM_renderSettingsPage === 'function') {
    window.showPage('settings');
    window.LM_renderSettingsPage('preferences');
    return;
  }
  const s = state.settings || {};
  const el = document.getElementById('preferencesModal');
  if (!el) return;

  // Sync Mode
  const curSyncMode = (typeof window.LM_CloudSync?.getSyncMode === 'function')
    ? window.LM_CloudSync.getSyncMode()
    : (localStorage.getItem('lm_sync_mode') || s.syncMode || 'cloud');
  const cloudRadio = document.getElementById('prefSyncModeCloud');
  const offlineRadio = document.getElementById('prefSyncModeOffline');
  if (cloudRadio && offlineRadio) {
    if (curSyncMode === 'offline') {
      offlineRadio.checked = true;
    } else {
      cloudRadio.checked = true;
    }
  }

  // Local Backup
  const autoLocal = (typeof window.LM_LocalBackup?.isLocalBackupEnabled === 'function')
    ? window.LM_LocalBackup.isLocalBackupEnabled()
    : (localStorage.getItem('lm_local_backup_enabled') === 'true' || !!s.autoLocalBackupEnabled);
  const autoLocalEl = document.getElementById('prefAutoLocalBackup');
  if (autoLocalEl) autoLocalEl.checked = autoLocal;

  // Update folder status display
  if (window.LM_LocalBackup) {
    try {
      const info = await window.LM_LocalBackup.getFolderInfo();
      const statusEl = document.getElementById('prefLocalFolderStatus');
      const btnText = document.getElementById('prefLocalFolderBtnText');
      if (statusEl) {
        if (info.configured && info.folderName) {
          statusEl.textContent = 'Active Folder: ' + info.folderName;
          if (btnText) btnText.textContent = 'Change Folder';
        } else {
          statusEl.textContent = 'No local backup folder configured.';
          if (btnText) btnText.textContent = 'Choose Backup Folder';
        }
      }
    } catch (e) {}
  }

  const threshold = document.getElementById('prefLowBalanceThreshold');
  const anomaly   = document.getElementById('prefAnomalyAlerts');
  const timeout   = document.getElementById('prefSessionTimeout');

  if (threshold) threshold.value = s.lowBalanceThreshold || 0;
  if (anomaly)   anomaly.checked = s.anomalyAlertsEnabled !== false;
  if (timeout) {
    const mins = s.sessionTimeoutMins ?? 30;
    timeout.value = [30, 60, 120, 0].includes(+mins) ? String(mins) : '30';
  }
  el.style.display = 'flex';
}

function closePreferencesModal() {
  const el = document.getElementById('preferencesModal');
  if (el) el.style.display = 'none';
}

async function savePreferences() {
  // Sync mode
  const offlineRadio = document.getElementById('prefSyncModeOffline');
  const selectedSyncMode = (offlineRadio && offlineRadio.checked) ? 'offline' : 'cloud';
  if (window.LM_CloudSync?.setSyncMode) {
    window.LM_CloudSync.setSyncMode(selectedSyncMode);
  } else {
    try { localStorage.setItem('lm_sync_mode', selectedSyncMode); } catch (e) {}
  }

  // Local Backup
  const autoLocalEl = document.getElementById('prefAutoLocalBackup');
  const autoLocal = autoLocalEl ? autoLocalEl.checked : false;
  if (window.LM_LocalBackup?.setLocalBackupEnabled) {
    window.LM_LocalBackup.setLocalBackupEnabled(autoLocal);
  } else {
    try { localStorage.setItem('lm_local_backup_enabled', String(autoLocal)); } catch (e) {}
  }

  const threshold = parseFloat(document.getElementById('prefLowBalanceThreshold')?.value || 0);
  const anomaly   = document.getElementById('prefAnomalyAlerts')?.checked !== false;
  const timeoutMins = parseInt(document.getElementById('prefSessionTimeout')?.value || 30);

  state.settings = {
    ...(state.settings || {}),
    syncMode: selectedSyncMode,
    autoLocalBackupEnabled: autoLocal,
    lowBalanceThreshold: isNaN(threshold) ? 0 : threshold,
    anomalyAlertsEnabled: anomaly,
    sessionTimeoutMins: timeoutMins
  };
  settings = { ...settings, ...state.settings };
  await saveSettingsToStore();

  // Apply new session timeout immediately
  if (window.LM_Auth?.startInactivityWatcher) {
    // Re-define INACTIVITY_MS via override approach
    window._LM_InactivityOverride = timeoutMins > 0 ? timeoutMins * 60 * 1000 : null;
    window.LM_Auth.resetInactivityTimer();
  }

  closePreferencesModal();
  showToast('Preferences and sync settings saved.', 'success');
}

/* ══════════════════════════════════════════════════════════════
   TAX ESTIMATOR — India FY 2024-25 Old vs New Regime
══════════════════════════════════════════════════════════════ */
function showTaxPage() {
  if (window.LM_TaxIntelligence && typeof window.LM_TaxIntelligence.renderTaxPlannerUI === 'function') {
    window.LM_TaxIntelligence.renderTaxPlannerUI('taxPlannerContent');
    return;
  }
  const el = document.getElementById('taxPlannerContent');
  if (!el) return;

  const now = new Date();
  const fy = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  const fyStart = `${fy}-04-01`, fyEnd = `${fy + 1}-03-31`;
  const annualIncome = state.transactions
    .filter(t => t.type === 'income' || t.type === 'in')
    .filter(t => t.date >= fyStart && t.date <= fyEnd)
    .reduce((s, t) => s + parseFloat(t.amount || 0), 0);

  el.innerHTML = `
    <div class="tx-card" style="margin-bottom:16px;">
      <div class="section-heading"><div class="section-title"><span class="dot" style="background:var(--gold)"></span>Income &amp; Deductions (FY ${fy}-${fy+1})</div></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
        <div>
          <label class="form-label">Annual Income (₹)</label>
          <input type="number" id="taxIncome" class="form-input" value="${Math.round(annualIncome)}" oninput="calcTax()" placeholder="Gross annual income">
        </div>
        <div>
          <label class="form-label">Age Group</label>
          <select id="taxAge" class="form-input" onchange="calcTax()">
            <option value="below60">Below 60</option>
            <option value="senior">60-79 (Senior)</option>
            <option value="super">80+ (Super Senior)</option>
          </select>
        </div>
        <div>
          <label class="form-label">80C Investments (max ₹1,50,000)</label>
          <input type="number" id="tax80C" class="form-input" value="0" oninput="calcTax()" placeholder="PPF, ELSS, LIC, PF…">
        </div>
        <div>
          <label class="form-label">80D Health Insurance (₹)</label>
          <input type="number" id="tax80D" class="form-input" value="0" oninput="calcTax()" placeholder="Medical insurance premium">
        </div>
        <div>
          <label class="form-label">HRA Exemption (₹)</label>
          <input type="number" id="taxHRA" class="form-input" value="0" oninput="calcTax()" placeholder="If applicable">
        </div>
        <div>
          <label class="form-label">Other Deductions (₹)</label>
          <input type="number" id="taxOther" class="form-input" value="0" oninput="calcTax()" placeholder="80E, 80G, NPS…">
        </div>
      </div>
    </div>
    <div id="taxResult"></div>
  `;
  calcTax();
}

function calcTax() {
  const income = parseFloat(document.getElementById('taxIncome')?.value || 0);
  const age    = document.getElementById('taxAge')?.value || 'below60';
  const c80C   = Math.min(parseFloat(document.getElementById('tax80C')?.value || 0), 150000);
  const c80D   = Math.min(parseFloat(document.getElementById('tax80D')?.value || 0), age === 'senior' || age === 'super' ? 50000 : 25000);
  const hra    = parseFloat(document.getElementById('taxHRA')?.value || 0);
  const other  = parseFloat(document.getElementById('taxOther')?.value || 0);

  // Old Regime
  const stdOld     = 50000;
  const taxableOld = Math.max(0, income - stdOld - c80C - c80D - hra - other);
  const oldTax     = _computeOldRegimeTax(taxableOld, age);
  const oldRebate  = income <= 500000 ? Math.min(oldTax, 12500) : 0;
  const oldAfterR  = Math.max(0, oldTax - oldRebate);
  const oldSurcharge = _getSurcharge(oldAfterR, income);
  const oldCess    = (oldAfterR + oldSurcharge) * 0.04;
  const oldFinal   = oldAfterR + oldSurcharge + oldCess;
  const oldEffRate = income > 0 ? (oldFinal / income * 100).toFixed(1) : '0.0';

  // New Regime 2024-25
  const stdNew     = 75000;
  const taxableNew = Math.max(0, income - stdNew);
  const newTax     = _computeNewRegimeTax(taxableNew);
  const newRebate  = income <= 700000 ? Math.min(newTax, 25000) : 0;
  const newAfterR  = Math.max(0, newTax - newRebate);
  const newSurcharge = _getSurcharge(newAfterR, income);
  const newCess    = (newAfterR + newSurcharge) * 0.04;
  const newFinal   = newAfterR + newSurcharge + newCess;
  const newEffRate = income > 0 ? (newFinal / income * 100).toFixed(1) : '0.0';

  const savings = oldFinal - newFinal;
  const better  = savings > 100 ? 'new' : savings < -100 ? 'old' : 'same';

  const headroom80C = Math.max(0, 150000 - c80C);

  const res = document.getElementById('taxResult');
  if (!res) return;
  res.innerHTML = `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:16px;">
      <div class="tx-card" style="${better==='old'?'border:2px solid var(--emerald);':''}">
        <div class="section-heading"><div class="section-title" style="font-size:14px;">📘 Old Regime</div></div>
        <div style="font-size:12px;color:var(--text-3);margin-bottom:8px;">Taxable: <b style="color:var(--text)">${fmtINR(taxableOld)}</b> | Std Deduction: ₹50,000</div>
        ${_taxBreakdown(oldTax, oldRebate, oldSurcharge, oldCess, oldFinal, oldEffRate)}
        ${better==='old'?`<div style="margin-top:8px;padding:6px 10px;background:rgba(52,211,153,0.12);border-radius:8px;font-size:12px;color:var(--emerald);font-weight:600;">✓ Better — save ${fmtINR(Math.abs(savings))}</div>`:''}
      </div>
      <div class="tx-card" style="${better==='new'?'border:2px solid var(--emerald);':''}">
        <div class="section-heading"><div class="section-title" style="font-size:14px;">📗 New Regime</div></div>
        <div style="font-size:12px;color:var(--text-3);margin-bottom:8px;">Taxable: <b style="color:var(--text)">${fmtINR(taxableNew)}</b> | Std Deduction: ₹75,000</div>
        ${_taxBreakdown(newTax, newRebate, newSurcharge, newCess, newFinal, newEffRate)}
        ${better==='new'?`<div style="margin-top:8px;padding:6px 10px;background:rgba(52,211,153,0.12);border-radius:8px;font-size:12px;color:var(--emerald);font-weight:600;">✓ Better — save ${fmtINR(Math.abs(savings))}</div>`:''}
        ${better==='same'?`<div style="margin-top:8px;padding:6px 10px;background:rgba(251,191,36,0.12);border-radius:8px;font-size:12px;color:var(--gold);">Both regimes give similar tax</div>`:''}
      </div>
    </div>
    <div class="tx-card" style="margin-bottom:16px;">
      <div class="section-heading"><div class="section-title"><span class="dot" style="background:var(--violet)"></span>80C Headroom &amp; Advice</div></div>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;text-align:center;">
        <div style="padding:12px;background:var(--bg3);border-radius:10px;">
          <div style="font-size:12px;color:var(--text-3);">80C Headroom</div>
          <div style="font-size:18px;font-weight:700;color:var(--teal)">${fmtINR(headroom80C)}</div>
          <div style="font-size:11px;color:var(--text-3);">more can be invested</div>
        </div>
        <div style="padding:12px;background:var(--bg3);border-radius:10px;">
          <div style="font-size:12px;color:var(--text-3);">Max Old-Regime Saving</div>
          <div style="font-size:18px;font-weight:700;color:var(--emerald)">${fmtINR(headroom80C * 0.3)}</div>
          <div style="font-size:11px;color:var(--text-3);">at 30% slab</div>
        </div>
        <div style="padding:12px;background:var(--bg3);border-radius:10px;">
          <div style="font-size:12px;color:var(--text-3);">Monthly Tax (Old)</div>
          <div style="font-size:18px;font-weight:700;color:var(--rose)">${fmtINR(oldFinal / 12)}</div>
          <div style="font-size:11px;color:var(--text-3);">advance tax per month</div>
        </div>
      </div>
    </div>
  `;
}

function _taxBreakdown(tax, rebate, surcharge, cess, total, effRate) {
  return `
    <div style="font-size:12px;color:var(--text-2);display:flex;flex-direction:column;gap:5px;">
      <div style="display:flex;justify-content:space-between;"><span>Income Tax</span><span>${fmtINR(tax)}</span></div>
      ${rebate > 0 ? `<div style="display:flex;justify-content:space-between;color:var(--emerald);"><span>87A Rebate</span><span>−${fmtINR(rebate)}</span></div>` : ''}
      ${surcharge > 0 ? `<div style="display:flex;justify-content:space-between;"><span>Surcharge</span><span>${fmtINR(surcharge)}</span></div>` : ''}
      <div style="display:flex;justify-content:space-between;"><span>4% Cess</span><span>${fmtINR(cess)}</span></div>
      <div style="display:flex;justify-content:space-between;font-weight:700;border-top:1px solid var(--border);padding-top:5px;margin-top:2px;">
        <span>Total Tax</span><span style="color:var(--rose);font-size:14px;">${fmtINR(total)}</span>
      </div>
      <div style="display:flex;justify-content:space-between;color:var(--text-3);font-size:11px;">
        <span>Effective Rate</span><span>${effRate}%</span>
      </div>
    </div>`;
}

function _computeOldRegimeTax(income, age) {
  const exempt = age === 'super' ? 500000 : age === 'senior' ? 300000 : 250000;
  if (income <= exempt) return 0;
  let tax = 0;
  const bands = [[exempt, 500000, 0.05], [500000, 1000000, 0.20], [1000000, Infinity, 0.30]];
  for (const [lo, hi, rate] of bands) {
    if (income > lo) tax += (Math.min(income, hi) - lo) * rate;
  }
  return tax;
}

function _computeNewRegimeTax(income) {
  if (income <= 300000) return 0;
  let tax = 0;
  const bands = [
    [300000, 700000, 0.05], [700000, 1000000, 0.10],
    [1000000, 1200000, 0.15], [1200000, 1500000, 0.20],
    [1500000, Infinity, 0.30]
  ];
  for (const [lo, hi, rate] of bands) {
    if (income > lo) tax += (Math.min(income, hi) - lo) * rate;
  }
  return tax;
}

function _getSurcharge(tax, income) {
  if (income <= 5000000) return 0;
  if (income <= 10000000) return tax * 0.10;
  if (income <= 20000000) return tax * 0.15;
  if (income <= 50000000) return tax * 0.25;
  return tax * 0.37;
}

/* ══════════════════════════════════════════════════════════════
   SUBSCRIPTION TRACKER
══════════════════════════════════════════════════════════════ */
function analyzeSubscriptionLeaks() {
  const txs = (state.transactions || []).filter(t => t && !t.deleted && (t.type === 'expense' || t.type === 'out'));
  const groups = {};
  txs.forEach(t => {
    const label = String(t.note || t.category || '').trim();
    if (!label) return;
    const key = label.toLowerCase().replace(/\s+/g, ' ').slice(0, 40);
    if (!groups[key]) groups[key] = { label, category: t.category || 'Subscriptions', items: [] };
    groups[key].items.push({ date: String(t.date || '').slice(0, 10), amount: parseFloat(t.amount || 0) });
  });

  const priceHikes = [];
  const duplicates = [];
  for (const g of Object.values(groups)) {
    if (g.items.length < 2) continue;
    g.items.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const latest = g.items[g.items.length - 1];
    const prior = g.items.slice(0, -1).map(x => x.amount).sort((a, b) => a - b);
    const medianPrior = prior[Math.floor(prior.length / 2)] || 0;
    if (medianPrior > 0 && latest.amount > medianPrior * 1.05 && g.items.length >= 2) {
      priceHikes.push({
        label: g.label,
        prevAmount: Math.round(medianPrior),
        newAmount: Math.round(latest.amount),
        pctJump: Math.round(((latest.amount - medianPrior) / medianPrior) * 100)
      });
    }
    for (let i = 1; i < g.items.length; i++) {
      const prev = g.items[i - 1];
      const cur = g.items[i];
      if (!prev.date || !cur.date) continue;
      const diffDays = Math.abs((new Date(cur.date) - new Date(prev.date)) / 86400000);
      if (diffDays <= 6 && Math.abs(cur.amount - prev.amount) < 1 && cur.amount > 50) {
        duplicates.push({ label: g.label, amount: Math.round(cur.amount), dates: `${prev.date} & ${cur.date}` });
        break;
      }
    }
  }
  return { priceHikes: priceHikes.slice(0, 5), duplicates: duplicates.slice(0, 5) };
}

function renderSubscriptionPage() {
  const el = document.getElementById('subscriptionsContent');
  if (!el) return;

  const manual = state.subscriptions || [];
  const detected = detectSubscriptions();
  const leaks = analyzeSubscriptionLeaks();
  const toMonthly = (s) => {
    if (s.cycle === 'yearly') return s.amount / 12;
    if (s.cycle === 'quarterly') return s.amount / 3;
    if (s.cycle === 'weekly') return s.amount * 4.33;
    return s.amount;
  };
  const totalMonthly = manual.reduce((sum, s) => sum + toMonthly(s), 0)
                     + detected.reduce((sum, s) => sum + s.amount, 0);
  const estAnnualSwitchSavings = Math.round(totalMonthly * 12 * 0.16);

  const manualHTML = manual.length
    ? manual.map(s => `
      <div class="list-item">
        <div class="tx-icon" style="background:rgba(96,165,250,0.15);color:var(--blue);font-size:18px;">🔄</div>
        <div class="list-item-info">
          <div class="list-item-name">${escapeHtml(s.name)}</div>
          <div class="list-item-sub">${escapeHtml(s.category || '')} · ${escapeHtml(s.cycle)} · Next: ${escapeHtml(s.dueDate || '—')}</div>
        </div>
        <div style="display:flex;align-items:center;gap:8px;">
          <div class="list-item-amount" style="color:var(--rose);">−${fmtINR(s.amount)}</div>
          <button style="background:none;border:none;color:var(--text-3);cursor:pointer;font-size:16px;" onclick="deleteSubscription('${escapeHtml(s.id)}')">🗑️</button>
          <button style="background:none;border:none;color:var(--text-3);cursor:pointer;font-size:16px;" onclick="editSubscription('${escapeHtml(s.id)}')">✏️</button>
        </div>
      </div>`).join('')
    : '<div style="padding:16px;text-align:center;color:var(--text-3);font-size:13px;">No manual subscriptions. Add one above.</div>';

  const detectedHTML = detected.length
    ? detected.map((s, idx) => `
      <div class="list-item">
        <div class="tx-icon" style="background:rgba(167,139,250,0.15);color:var(--violet);font-size:18px;">📡</div>
        <div class="list-item-info">
          <div class="list-item-name">${escapeHtml(s.note || s.category)}</div>
          <div class="list-item-sub">Auto-detected · ${s.count} months · Avg ${fmtINR(s.amount)}/mo</div>
        </div>
        <div style="display:flex;align-items:center;gap:8px;">
          <div class="list-item-amount" style="color:var(--rose);">−${fmtINR(s.amount)}</div>
          <button type="button" class="section-action" data-track-sub="${idx}" onclick="window.LM_quickTrackSubscription && window.LM_quickTrackSubscription('${escapeHtml(String(s.note || s.category).replace(/'/g, ''))}', ${s.amount}, '${escapeHtml(String(s.category || 'Subscriptions').replace(/'/g, ''))}')">+ Track</button>
        </div>
      </div>`).join('')
    : '<div style="padding:16px;text-align:center;color:var(--text-3);font-size:13px;">No recurring patterns detected yet.</div>';

  const leakAlertsHTML = (leaks.priceHikes.length || leaks.duplicates.length)
    ? `<div class="tx-card" style="margin-bottom:12px;border:1px solid rgba(245,158,11,0.35);">
        <div class="section-heading"><div class="section-title"><span class="dot" style="background:var(--gold)"></span>🔍 Leak &amp; Price-Hike Audit</div></div>
        ${leaks.priceHikes.map(h => `<div class="list-item"><div class="tx-icon" style="background:rgba(245,158,11,0.15);color:var(--gold);font-size:16px;">📈</div><div class="list-item-info"><div class="list-item-name">${escapeHtml(h.label)} (+${h.pctJump}% hike)</div><div class="list-item-sub">Jumped from ${fmtINR(h.prevAmount)} to ${fmtINR(h.newAmount)}</div></div></div>`).join('')}
        ${leaks.duplicates.map(d => `<div class="list-item"><div class="tx-icon" style="background:rgba(244,63,94,0.15);color:var(--rose);font-size:16px;">⚠️</div><div class="list-item-info"><div class="list-item-name">${escapeHtml(d.label)} (Possible Duplicate)</div><div class="list-item-sub">${fmtINR(d.amount)} charged closely on ${escapeHtml(d.dates)}</div></div></div>`).join('')}
      </div>`
    : '';

  el.innerHTML = `
    <div class="tx-card" style="margin-bottom:12px;text-align:center;padding:20px;">
      <div style="font-size:12px;color:var(--text-3);text-transform:uppercase;letter-spacing:1px;">Total Monthly Subscriptions</div>
      <div style="font-size:32px;font-weight:800;color:var(--rose);margin:6px 0;">${fmtINR(totalMonthly)}</div>
      <div style="font-size:13px;color:var(--text-3);">≈ ${fmtINR(totalMonthly * 12)} / year${estAnnualSwitchSavings > 0 ? ` · Est. ${fmtINR(estAnnualSwitchSavings)}/yr saved switching monthly→annual` : ''}</div>
    </div>
    ${leakAlertsHTML}
    <div class="tx-card" style="margin-bottom:12px;">
      <div class="section-heading"><div class="section-title"><span class="dot" style="background:var(--blue)"></span>Manual Subscriptions</div></div>
      ${manualHTML}
    </div>
    <div class="tx-card">
      <div class="section-heading"><div class="section-title"><span class="dot" style="background:var(--violet)"></span>Auto-Detected Recurring</div></div>
      ${detectedHTML}
    </div>`;
}

if (typeof window !== 'undefined') {
  window.LM_analyzeSubscriptionLeaks = analyzeSubscriptionLeaks;
  window.LM_quickTrackSubscription = async function (name, amount, category) {
    const sub = { id: uid('sub'), name, amount: Number(amount) || 0, cycle: 'monthly', category: category || 'Subscriptions', dueDate: nowISO1(), active: true };
    await put('subscriptions', sub);
    state.subscriptions = [...(state.subscriptions || []), sub];
    renderSubscriptionPage();
    showToast('✅ Tracked recurring subscription: ' + name, 'success');
  };
}

function detectSubscriptions() {
  const txs = state.transactions.filter(t => t.type === 'expense' || t.type === 'out');
  const groups = {};
  txs.forEach(t => {
    const key = `${(t.note || '').toLowerCase().trim()}|${t.category}`;
    if (!key.replace(/\|/, '').trim()) return;
    if (!groups[key]) groups[key] = { note: t.note, category: t.category, months: {}, amounts: [] };
    const month = (t.date || '').slice(0, 7);
    if (!groups[key].months[month]) { groups[key].months[month] = 0; }
    groups[key].months[month] += parseFloat(t.amount || 0);
    groups[key].amounts.push(parseFloat(t.amount || 0));
  });

  const recurring = [];
  for (const [, g] of Object.entries(groups)) {
    const monthKeys = Object.keys(g.months);
    if (monthKeys.length < 2) continue;
    const amounts = Object.values(g.months);
    const avg = amounts.reduce((a, b) => a + b, 0) / amounts.length;
    const variance = amounts.every(a => Math.abs(a - avg) / avg < 0.2);
    if (variance) recurring.push({ note: g.note, category: g.category, amount: Math.round(avg), count: monthKeys.length });
  }
  return recurring.sort((a, b) => b.amount - a.amount).slice(0, 15);
}

function openAddSubscriptionModal(id) {
  const modal = document.getElementById('addSubscriptionModal');
  if (!modal) return;
  document.getElementById('subEditId').value = id || '';
  if (id) {
    const s = (state.subscriptions || []).find(x => x.id === id);
    if (s) {
      document.getElementById('subName').value = s.name || '';
      document.getElementById('subAmount').value = s.amount || '';
      document.getElementById('subCycle').value = s.cycle || 'monthly';
      document.getElementById('subCategory').value = s.category || '';
      document.getElementById('subDueDate').value = s.dueDate || '';
    }
  } else {
    ['subName','subAmount','subCategory','subDueDate'].forEach(id => { const el=document.getElementById(id); if(el) el.value=''; });
    document.getElementById('subCycle').value = 'monthly';
  }
  modal.style.display = 'flex';
}
function closeAddSubscriptionModal() {
  const m = document.getElementById('addSubscriptionModal');
  if (m) m.style.display = 'none';
}
function editSubscription(id) { openAddSubscriptionModal(id); }
async function saveSubscription() {
  const name = document.getElementById('subName')?.value.trim();
  if (!name) { showToast('Enter subscription name', 'error'); return; }
  const editId = document.getElementById('subEditId')?.value;
  const sub = {
    id: editId || uid('sub'),
    name,
    amount: parseFloat(document.getElementById('subAmount')?.value || 0),
    cycle: document.getElementById('subCycle')?.value || 'monthly',
    category: document.getElementById('subCategory')?.value.trim() || '',
    dueDate: document.getElementById('subDueDate')?.value || '',
    createdAt: new Date().toISOString()
  };
  await put('subscriptions', sub);
  if (editId) {
    state.subscriptions = state.subscriptions.map(s => s.id === editId ? sub : s);
  } else {
    state.subscriptions = [...(state.subscriptions || []), sub];
  }
  closeAddSubscriptionModal();
  renderSubscriptionPage();
  showToast('Subscription saved.', 'success');
}
async function deleteSubscription(id) {
  if (!confirm('Delete this subscription?')) return;
  await del('subscriptions', id);
  state.subscriptions = (state.subscriptions || []).filter(s => s.id !== id);
  renderSubscriptionPage();
  showToast('Deleted.', 'success');
}

/* ══════════════════════════════════════════════════════════════
   SPLIT TRANSACTIONS
══════════════════════════════════════════════════════════════ */
let _splitTxId = null;

function openSplitModal(txId) {
  const t = state.transactions.find(x => x.id === txId);
  if (!t) return;
  _splitTxId = txId;

  const info = document.getElementById('splitTxInfo');
  if (info) info.innerHTML = `Splitting: <b>${t.note || t.category}</b> — <b style="color:var(--rose)">${fmtINR(t.amount)}</b> on ${t.date}`;

  const rows = document.getElementById('splitRows');
  if (rows) {
    rows.innerHTML = '';
    addSplitRow(t.category, t.amount / 2);
    addSplitRow('', t.amount / 2);
  }
  updateSplitBalance();

  const m = document.getElementById('splitTxModal');
  if (m) m.style.display = 'flex';
}

function closeSplitModal() {
  const m = document.getElementById('splitTxModal');
  if (m) m.style.display = 'none';
  _splitTxId = null;
}

function addSplitRow(cat = '', amt = '') {
  const rows = document.getElementById('splitRows');
  if (!rows) return;
  const i = rows.children.length;
  const div = document.createElement('div');
  div.style.cssText = 'display:grid;grid-template-columns:1fr 1fr auto;gap:8px;align-items:center;';
  div.innerHTML = `
    <input type="text" class="form-input split-cat" placeholder="Category" value="${cat}" oninput="updateSplitBalance()">
    <input type="number" class="form-input split-amt" placeholder="Amount" value="${amt ? +amt.toFixed(2) : ''}" step="0.01" oninput="updateSplitBalance()">
    <button style="background:none;border:none;color:var(--rose);cursor:pointer;font-size:18px;" onclick="this.closest('div').remove();updateSplitBalance()">×</button>`;
  rows.appendChild(div);
}

function updateSplitBalance() {
  const t = _splitTxId ? state.transactions.find(x => x.id === _splitTxId) : null;
  if (!t) return;
  const total = parseFloat(t.amount) || 0;
  const assigned = [...document.querySelectorAll('.split-amt')]
    .reduce((s, el) => s + (parseFloat(el.value) || 0), 0);
  const remaining = total - assigned;
  const info = document.getElementById('splitBalanceInfo');
  if (info) info.innerHTML = `Assigned: <b>${fmtINR(assigned)}</b> | Remaining: <b style="color:${Math.abs(remaining) < 0.01 ? 'var(--emerald)' : 'var(--rose)'}">${fmtINR(remaining)}</b>`;
}

async function saveSplitTransaction() {
  const t = _splitTxId ? state.transactions.find(x => x.id === _splitTxId) : null;
  if (!t) return;

  const cats = [...document.querySelectorAll('.split-cat')].map(el => el.value.trim());
  const amts = [...document.querySelectorAll('.split-amt')].map(el => parseFloat(el.value) || 0);
  const total = amts.reduce((a, b) => a + b, 0);

  if (Math.abs(total - parseFloat(t.amount)) > 0.01) {
    showToast('Split amounts must equal the original total.', 'error'); return;
  }
  if (cats.some(c => !c)) { showToast('Fill all category fields.', 'error'); return; }

  // Delete original
  await del('transactions', t.id);
  state.transactions = state.transactions.filter(x => x.id !== t.id);

  // Create split entries
  for (let i = 0; i < cats.length; i++) {
    const newTx = { ...t, id: uid('tx'), category: cats[i], amount: amts[i], note: `${t.note || ''} [split]`.trim(), splitFrom: t.id, createdAt: new Date().toISOString() };
    await put('transactions', newTx);
    state.transactions.push(newTx);
  }

  closeSplitModal();
  renderAll();
  autoBackup();
  showToast(`Split into ${cats.length} transactions.`, 'success');
}

/* ══════════════════════════════════════════════════════════════
   BUDGET ROLLOVER — carry unspent budget to next month
══════════════════════════════════════════════════════════════ */
async function checkBudgetRollover() {
  try {
    const budgets = state.budgets || [];
    if (!budgets.length) return;
    const now = new Date();
    const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const prevDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const prevMonth = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;
    const lastRollover = state.settings?.lastBudgetRollover;
    if (lastRollover === thisMonth) return; // already done this month

    let rolled = 0;
    // Find all rollover-enabled budgets from previous month
    const prevBudgets = budgets.filter(b => b.month === prevMonth && b.rollover);

    for (const pb of prevBudgets) {
      const base = pb.baseLimit || pb.limit || 0;
      const spent = (state.transactions || [])
        .filter(t => (t.type === 'expense' || t.type === 'out') && t.category === pb.category && (t.date || '').startsWith(prevMonth))
        .reduce((s, t) => s + parseFloat(t.amount || 0), 0);
      const unspent = Math.max(0, base - spent);

      // Check if current month already has a budget for this category
      const currBudget = (state.budgets || []).find(b => b.month === thisMonth && b.category === pb.category);
      if (currBudget) {
        if (currBudget.rolledOverFrom !== prevMonth && unspent > 0) {
          const currBase = currBudget.baseLimit || currBudget.limit;
          currBudget.baseLimit = currBase;
          currBudget.limit = currBase + unspent;
          currBudget.rolledOverAmount = unspent;
          currBudget.rolledOverFrom = prevMonth;
          currBudget.rollover = true;
          await put('budgets', currBudget);
          rolled++;
        }
      } else {
        // Auto-create envelope for thisMonth carrying forward base limit + unspent
        const newBudget = {
          id: typeof uid === 'function' ? uid('budget') : ('budget_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5)),
          month: thisMonth,
          category: pb.category,
          baseLimit: base,
          limit: base + unspent,
          alertThreshold: pb.alertThreshold || 0.8,
          rollover: true,
          rolledOverAmount: unspent,
          rolledOverFrom: prevMonth,
          profile: pb.profile || (window.LM_Auth?.getCurrentUserId() || 'default')
        };
        await put('budgets', newBudget);
        state.budgets.push(newBudget);
        rolled++;
      }
    }

    state.settings = { ...(state.settings || {}), lastBudgetRollover: thisMonth };
    await saveSettingsToStore();
    if (rolled > 0) {
      showToast(`Budget rollover: ${rolled} categories carried forward to ${thisMonth}.`, 'success');
      renderBudgetOverview();
    }
  } catch (e) { console.warn('[LM] Budget rollover failed:', e); }
}

/* ══════════════════════════════════════════════════════════════
   XIRR — Time-weighted portfolio return (Newton-Raphson)
══════════════════════════════════════════════════════════════ */
function calcXIRR(cashflows, dates, guess = 0.1) {
  if (!cashflows || cashflows.length < 2) return null;
  const t0 = dates[0];
  const yrs = dates.map(d => (d - t0) / (365.25 * 86400000));

  function npv(r) {
    return cashflows.reduce((s, cf, i) => s + cf / Math.pow(1 + r, yrs[i]), 0);
  }
  function dnpv(r) {
    return cashflows.reduce((s, cf, i) => s - yrs[i] * cf / Math.pow(1 + r, yrs[i] + 1), 0);
  }

  let r = guess;
  for (let i = 0; i < 200; i++) {
    const n = npv(r), dn = dnpv(r);
    if (Math.abs(dn) < 1e-12) break;
    const nr = r - n / dn;
    if (Math.abs(nr - r) < 1e-8) return nr;
    r = nr;
    if (r < -1) r = -0.99;
  }
  return r;
}

function getPortfolioXIRR() {
  const investments = (state.investments || []).filter(inv => {
    if (typeof window.LM_isClosedOrMatured === 'function') return !window.LM_isClosedOrMatured(inv);
    if (typeof isAssetClosedOrMatured === 'function') return !isAssetClosedOrMatured(inv);
    return true;
  });
  if (!investments.length) return null;
  const flows = [], dates = [];
  investments.forEach(inv => {
    const amt = parseFloat(inv.amount || inv.invested || 0);
    const date = new Date(inv.date || inv.purchaseDate || inv.startDate || Date.now());
    if (!amt) return;
    flows.push(-amt); dates.push(date);
  });
  // Current value as final cashflow (today)
  const currentValue = investments.reduce((s, inv) => {
    if (typeof getAssetCurrentValue === 'function') return s + getAssetCurrentValue(inv);
    return s + parseFloat(inv.currentValue || inv.amount || 0);
  }, 0);
  if (currentValue > 0) { flows.push(currentValue); dates.push(new Date()); }
  if (flows.length < 2) return null;
  try { return calcXIRR(flows, dates); } catch { return null; }
}

/* ══════════════════════════════════════════════════════════════
   NET WORTH SPARKLINE — mini trend chart on dashboard
══════════════════════════════════════════════════════════════ */
let _nwSparkChart = null;

function renderNWSparkline() {
  const wrap = document.getElementById('nwSparklineWidget');
  if (!wrap) return;
  const snaps = (state.net_worth_snapshots || []).sort((a, b) => (a.date || '') > (b.date || '') ? 1 : -1);

  if (snaps.length < 2) {
    wrap.innerHTML = `<div class="tx-card" style="text-align:center;padding:20px;color:var(--text-3);font-size:13px;">
      Take your first net worth snapshot in the Wealth module to see trends here.</div>`;
    return;
  }

  const labels = snaps.map(s => s.date?.slice(5) || '');
  const values = snaps.map(s => s.netWorth || 0);
  const latest = values[values.length - 1];
  const prev   = values[values.length - 2];
  const delta  = latest - prev;
  const pct    = prev !== 0 ? ((delta / Math.abs(prev)) * 100).toFixed(1) : '0.0';

  wrap.innerHTML = `
    <div class="tx-card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
        <div>
          <div style="font-size:22px;font-weight:800;color:${latest>=0?'var(--teal)':'var(--rose)'}">${fmtINR(latest)}</div>
          <div style="font-size:12px;color:${delta>=0?'var(--emerald)':'var(--rose)'}">${delta>=0?'▲':'▼'} ${fmtINR(Math.abs(delta))} (${pct}%) vs last snapshot</div>
        </div>
        <div style="font-size:11px;color:var(--text-3);">${snaps.length} snapshots</div>
      </div>
      <div style="height:80px;"><canvas id="nwSparkCanvas"></canvas></div>
    </div>`;

  requestAnimationFrame(() => {
    const ctx = document.getElementById('nwSparkCanvas');
    if (!ctx) return;
    if (_nwSparkChart) { _nwSparkChart.destroy(); _nwSparkChart = null; }
    const colors = getChartColors();
    _nwSparkChart = new Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets: [{
          data: values,
          borderColor: latest >= 0 ? colors.teal : colors.rose,
          backgroundColor: latest >= 0 ? 'rgba(0,212,180,0.1)' : 'rgba(251,113,133,0.1)',
          fill: true, tension: 0.4, pointRadius: 3, borderWidth: 2
        }]
      },
      options: {
        responsive: true, maintainAspectRatio: false, animation: { duration: 600 },
        plugins: { legend: { display: false }, tooltip: {
          callbacks: { label: ctx => fmtINR(ctx.parsed.y) }
        }},
        scales: {
          x: { display: false },
          y: { display: false }
        }
      }
    });
  });
}

/* ══════════════════════════════════════════════════════════════
   WHAT-IF SIMULATOR
══════════════════════════════════════════════════════════════ */
function openWhatIfModal() {
  const now = new Date();
  const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const monthIncome  = state.transactions.filter(t => (t.type === 'income' || t.type === 'in') && (t.date||'').startsWith(thisMonth)).reduce((s,t) => s + parseFloat(t.amount||0), 0);
  const monthExpense = state.transactions.filter(t => (t.type === 'expense' || t.type === 'out') && (t.date||'').startsWith(thisMonth)).reduce((s,t) => s + parseFloat(t.amount||0), 0);
  const monthlySavings = Math.max(0, monthIncome - monthExpense);

  const el = document.getElementById('wiCurrentSavings');
  if (el && !el.value) el.value = Math.round(monthlySavings);
  if (document.getElementById('page-what-if') && typeof window.showPage === 'function' && window._currentActivePage !== 'what-if' && window._lmRenderingPage !== 'what-if') {
    window._lmJustMountedPage = 'what-if';
    window.showPage('what-if');
  }
  calcWhatIf();
}

function closeWhatIfModal() {
  if (window._currentActivePage === 'what-if' && typeof window.showPage === 'function') {
    window.showPage('more');
  }
}

function calcWhatIf() {
  const current  = parseFloat(document.getElementById('wiCurrentSavings')?.value || 0);
  const extra    = parseFloat(document.getElementById('wiExtra')?.value || 0);
  const years    = parseFloat(document.getElementById('wiYears')?.value || 20);
  const rate     = parseFloat(document.getElementById('wiReturn')?.value || 12) / 100 / 12;
  const months   = years * 12;

  const fv = (pmt, r, n) => r === 0 ? pmt * n : pmt * (Math.pow(1 + r, n) - 1) / r;
  const corpusCurrent = fv(current, rate, months);
  const corpusExtra   = fv(extra, rate, months);
  const corpusTotal   = fv(current + extra, rate, months);
  const gain          = corpusExtra;

  const res = document.getElementById('whatIfResult');
  if (!res) return;
  res.innerHTML = `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:12px;">
      <div style="padding:14px;background:var(--bg3);border-radius:12px;text-align:center;">
        <div style="font-size:11px;color:var(--text-3);text-transform:uppercase;letter-spacing:1px;">Current Path</div>
        <div style="font-size:22px;font-weight:800;color:var(--teal);margin:6px 0;">${fmtINR(corpusCurrent)}</div>
        <div style="font-size:11px;color:var(--text-3);">in ${years} years</div>
      </div>
      <div style="padding:14px;background:var(--bg3);border-radius:12px;text-align:center;border:2px solid var(--emerald);">
        <div style="font-size:11px;color:var(--text-3);text-transform:uppercase;letter-spacing:1px;">With Extra ₹${Number(extra).toLocaleString('en-IN')}/mo</div>
        <div style="font-size:22px;font-weight:800;color:var(--emerald);margin:6px 0;">${fmtINR(corpusTotal)}</div>
        <div style="font-size:11px;color:var(--emerald);">+${fmtINR(gain)} extra</div>
      </div>
    </div>
    <div style="margin-top:12px;padding:12px;background:rgba(167,139,250,0.1);border-radius:10px;font-size:13px;color:var(--text-2);">
      Saving ${fmtINR(extra)} more per month at ${(parseFloat(document.getElementById('wiReturn')?.value||12))}% p.a.
      adds <b style="color:var(--violet)">${fmtINR(gain)}</b> to your corpus over ${years} years.
      That's <b>${(gain/(extra||1)/months).toFixed(0)}×</b> your extra investment.
    </div>`;
}

/* ══════════════════════════════════════════════════════════════
   FINANCIAL YEAR SUMMARY (Apr–Mar) with PDF export
══════════════════════════════════════════════════════════════ */
function renderFYSummary() {
  const el = document.getElementById('fySummaryContent');
  if (!el) return;

  const now = new Date();
  const fy  = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  const fyStart = `${fy}-04-01`, fyEnd = `${fy + 1}-03-31`;

  const txs   = state.transactions.filter(t => t.date >= fyStart && t.date <= fyEnd);
  const income  = txs.filter(t => t.type === 'income' || t.type === 'in').reduce((s, t) => s + parseFloat(t.amount || 0), 0);
  const expense = txs.filter(t => t.type === 'expense' || t.type === 'out').reduce((s, t) => s + parseFloat(t.amount || 0), 0);
  const savings = income - expense;
  const savRate = income > 0 ? (savings / income * 100).toFixed(1) : '0.0';

  // Category breakdown
  const catMap = {};
  txs.filter(t => t.type === 'expense' || t.type === 'out').forEach(t => {
    catMap[t.category || 'Other'] = (catMap[t.category || 'Other'] || 0) + parseFloat(t.amount || 0);
  });
  const topCats = Object.entries(catMap).sort((a, b) => b[1] - a[1]).slice(0, 8);

  // Monthly breakdown
  const monthMap = {};
  for (let m = 0; m < 12; m++) {
    const d = new Date(fy, 3 + m, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = d.toLocaleString('en-IN', { month: 'short', year: '2-digit' });
    const mInc = txs.filter(t => (t.type==='income'||t.type==='in') && (t.date||'').startsWith(key)).reduce((s,t) => s+parseFloat(t.amount||0), 0);
    const mExp = txs.filter(t => (t.type==='expense'||t.type==='out') && (t.date||'').startsWith(key)).reduce((s,t) => s+parseFloat(t.amount||0), 0);
    monthMap[label] = { inc: mInc, exp: mExp };
  }

  el.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
      <div style="font-size:15px;font-weight:600;color:var(--text);">FY ${fy}–${fy+1} (Apr ${fy} – Mar ${fy+1})</div>
      <button class="section-action" onclick="exportFYSummaryPDF()">📄 Export PDF</button>
    </div>
    <div class="kpi-grid" style="margin-bottom:16px;" id="fySummaryKPIs">
      <div class="kpi-card green"><div class="kpi-label">TOTAL INCOME</div><div class="kpi-value" style="color:var(--emerald)">${fmtINR(income)}</div></div>
      <div class="kpi-card" style="background:rgba(251,113,133,0.08)"><div class="kpi-label">TOTAL EXPENSE</div><div class="kpi-value" style="color:var(--rose)">${fmtINR(expense)}</div></div>
      <div class="kpi-card blue"><div class="kpi-label">NET SAVINGS</div><div class="kpi-value" style="color:${savings>=0?'var(--teal)':'var(--rose)'}">${fmtINR(savings)}</div></div>
      <div class="kpi-card"><div class="kpi-label">SAVINGS RATE</div><div class="kpi-value" style="color:var(--violet)">${savRate}%</div></div>
    </div>
    <div class="two-col" style="margin-bottom:16px;">
      <div class="tx-card">
        <div class="section-heading"><div class="section-title"><span class="dot" style="background:var(--rose)"></span>Top Expense Categories</div></div>
        ${topCats.map(([cat, amt]) => `
          <div class="list-item" style="padding:8px 0;">
            <div class="list-item-info"><div class="list-item-name">${cat}</div></div>
            <div style="display:flex;align-items:center;gap:8px;">
              <div style="width:80px;height:6px;border-radius:3px;background:var(--bg3);overflow:hidden;"><div style="height:100%;width:${Math.min(100,(amt/expense*100))}%;background:var(--rose);border-radius:3px;"></div></div>
              <div class="list-item-amount" style="color:var(--rose)">${fmtINR(amt)}</div>
            </div>
          </div>`).join('')}
      </div>
      <div class="tx-card">
        <div class="section-heading"><div class="section-title"><span class="dot" style="background:var(--blue)"></span>Monthly Overview</div></div>
        <div style="overflow-x:auto;">
          ${Object.entries(monthMap).map(([label, d]) => `
            <div class="list-item" style="padding:6px 0;">
              <div style="width:50px;font-size:12px;color:var(--text-3);">${label}</div>
              <div style="flex:1;display:flex;flex-direction:column;gap:2px;">
                <div style="height:5px;border-radius:3px;background:rgba(52,211,153,0.2);overflow:hidden;"><div style="height:100%;width:${income>0?Math.min(100,d.inc/income*800)+'%':'0'};background:var(--emerald);border-radius:3px;"></div></div>
                <div style="height:5px;border-radius:3px;background:rgba(251,113,133,0.2);overflow:hidden;"><div style="height:100%;width:${expense>0?Math.min(100,d.exp/expense*800)+'%':'0'};background:var(--rose);border-radius:3px;"></div></div>
              </div>
              <div style="text-align:right;font-size:11px;width:70px;color:${d.inc-d.exp>=0?'var(--emerald)':'var(--rose)'};">${fmtINR(d.inc-d.exp)}</div>
            </div>`).join('')}
        </div>
      </div>
    </div>
    <div class="tx-card">
      <div class="section-heading"><div class="section-title"><span class="dot" style="background:var(--violet)"></span>Transaction Count: ${txs.length} transactions</div></div>
      <div style="font-size:13px;color:var(--text-2);display:flex;gap:20px;flex-wrap:wrap;padding:8px 0;">
        <span>Income transactions: <b>${txs.filter(t=>t.type==='income'||t.type==='in').length}</b></span>
        <span>Expense transactions: <b>${txs.filter(t=>t.type==='expense'||t.type==='out').length}</b></span>
        <span>Largest expense: <b style="color:var(--rose)">${fmtINR(Math.max(0,...txs.filter(t=>t.type==='expense'||t.type==='out').map(t=>parseFloat(t.amount||0))))}</b></span>
      </div>
    </div>`;
}

function exportFYSummaryPDF() {
  const el = document.getElementById('fySummaryContent');
  if (!el) return;
  const now = new Date();
  const fy  = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  const bodyHtml = `
    <style>
      .fy-h1{font-size:20px;margin:0 0 4px;color:#0f172a}
      .fy-sub{font-size:12.5px;color:#475569;margin-bottom:16px}
      #lmPrintSheet table{width:100%;border-collapse:collapse;margin-bottom:16px}
      #lmPrintSheet th,#lmPrintSheet td{border:1px solid #cbd5e1;padding:7px 10px;text-align:left;font-size:12.5px;color:#0f172a}
      #lmPrintSheet th{background:#f1f5f9;font-weight:700}
    </style>
    <h1 class="fy-h1">LedgerMate — Financial Year Summary</h1>
    <div class="fy-sub">FY ${fy}–${fy+1} | Generated ${new Date().toLocaleDateString('en-IN', {day:'numeric',month:'long',year:'numeric'})}</div>
    ${el.innerHTML}`;
  if (window.LM_PrintReport && typeof window.LM_PrintReport.open === 'function') {
    window.LM_PrintReport.open({
      title: `FY ${fy}-${fy+1} Summary`,
      bodyHtml,
      fileName: `LedgerMate_FY_${fy}_${fy+1}.html`
    });
  }
}

/* ══════════════════════════════════════════════════════════════
   EMI PRE-QUALIFIER
══════════════════════════════════════════════════════════════ */
function openEMIModal() {
  const now = new Date();
  const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const mInc = state.transactions.filter(t => (t.type==='income'||t.type==='in') && (t.date||'').startsWith(thisMonth))
               .reduce((s,t) => s + parseFloat(t.amount||0), 0);
  const el = document.getElementById('emiIncome');
  if (el && !el.value) el.value = Math.round(mInc) || '';
  if (document.getElementById('page-emi-calculator') && typeof window.showPage === 'function' && window._currentActivePage !== 'emi-calculator' && window._lmRenderingPage !== 'emi-calculator') {
    window._lmJustMountedPage = 'emi-calculator';
    window.showPage('emi-calculator');
  }
  calcEMIPreview();
}
function closeEMIModal() {
  if (window._currentActivePage === 'emi-calculator' && typeof window.showPage === 'function') {
    window.showPage('more');
  }
}
function calcEMIPreview() {
  const P = parseFloat(document.getElementById('emiAmount')?.value || 0);
  const r = parseFloat(document.getElementById('emiRate')?.value || 0) / 100 / 12;
  const n = parseInt(document.getElementById('emiTenure')?.value || 0);
  const income = parseFloat(document.getElementById('emiIncome')?.value || 0);
  const res = document.getElementById('emiResult');
  if (!res || !P || !n) {
    if (res) res.innerHTML = '<div class="lm-tool-card-muted" style="font-size:13px;color:var(--text-3);text-align:center;">Enter Loan Amount, Interest Rate &amp; Tenure above to compute monthly EMI and affordability.</div>';
    return;
  }

  const emi = r === 0 ? P / n : P * r * Math.pow(1 + r, n) / (Math.pow(1 + r, n) - 1);
  const totalPay = emi * n;
  const totalInt = totalPay - P;
  const dti = income > 0 ? (emi / income * 100).toFixed(1) : null;
  const affordable = !dti || parseFloat(dti) <= 40;

  res.innerHTML = `
    <div class="kpi-grid" style="grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:12px;">
      <div style="padding:12px;background:var(--bg3);border-radius:10px;text-align:center;">
        <div style="font-size:11px;color:var(--text-3);">Monthly EMI</div>
        <div style="font-size:20px;font-weight:800;color:var(--teal);">${fmtINR(Math.round(emi))}</div>
      </div>
      <div style="padding:12px;background:var(--bg3);border-radius:10px;text-align:center;">
        <div style="font-size:11px;color:var(--text-3);">Total Interest</div>
        <div style="font-size:20px;font-weight:800;color:var(--rose);">${fmtINR(Math.round(totalInt))}</div>
      </div>
      <div style="padding:12px;background:var(--bg3);border-radius:10px;text-align:center;">
        <div style="font-size:11px;color:var(--text-3);">Total Payable</div>
        <div style="font-size:20px;font-weight:800;color:var(--violet);">${fmtINR(Math.round(totalPay))}</div>
      </div>
    </div>
    ${dti ? `
    <div style="padding:12px;background:${affordable?'rgba(52,211,153,0.1)':'rgba(251,113,133,0.1)'};border-radius:10px;font-size:13px;">
      <b>Debt-to-Income Ratio: ${dti}%</b> of monthly income
      <div style="margin-top:4px;color:${affordable?'var(--emerald)':'var(--rose)'};">
        ${affordable ? '✓ Within healthy range (≤40%). This loan looks manageable.' : '⚠ Exceeds 40% of income. Consider a smaller loan or longer tenure.'}
      </div>
    </div>` : ''}`;
}

/* ══════════════════════════════════════════════════════════════
   SPENDING HEATMAP — compact, fully responsive
══════════════════════════════════════════════════════════════ */
function renderFullSpendingHeatmap() {
  const el = document.getElementById('spendingHeatmapContent');
  if (!el) return;

  const WEEKS = 16; // ~4 months — fits any screen without scroll
  const BG = ['var(--bg3)','rgba(251,113,133,0.18)','rgba(251,113,133,0.38)','rgba(251,113,133,0.58)','rgba(251,113,133,0.78)','var(--rose)'];
  const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const DOW = ['M','T','W','T','F','S','S'];

  const txs = state.transactions.filter(t => t.type === 'expense' || t.type === 'out');
  const dailyMap = {};
  txs.forEach(t => { dailyMap[t.date] = (dailyMap[t.date] || 0) + parseFloat(t.amount || 0); });

  const today = new Date();
  const start = new Date(today);
  start.setDate(start.getDate() - (WEEKS * 7 - 1));
  while (start.getDay() !== 1) start.setDate(start.getDate() - 1); // align to Mon

  const allVals = Object.values(dailyMap).filter(v => v > 0);
  const sorted = allVals.slice().sort((a,b) => a - b);
  const p75 = sorted[Math.floor(sorted.length * 0.75)] || 1;
  const getLevel = v => {
    if (!v) return 0;
    if (v < p75 * 0.2) return 1;
    if (v < p75 * 0.45) return 2;
    if (v < p75 * 0.7) return 3;
    if (v < p75) return 4;
    return 5;
  };

  // Build week columns
  const weeks = [];
  let cur = new Date(start), week = [];
  while (cur <= today) {
    const ds = cur.toISOString().slice(0,10);
    const val = dailyMap[ds] || 0;
    week.push({ date: ds, val, level: getLevel(val) });
    if (cur.getDay() === 0) { weeks.push(week); week = []; }
    cur.setDate(cur.getDate() + 1);
  }
  if (week.length) weeks.push(week);

  // Month change labels
  const monthLabels = weeks.map((wk, i) => {
    const m = new Date(wk[0]?.date).getMonth();
    const prev = i > 0 ? new Date(weeks[i-1][0]?.date).getMonth() : -1;
    return m !== prev ? MON[m] : '';
  });

  // Stats
  const totalSpend = Object.values(dailyMap).reduce((a,b) => a+b, 0);
  const activeDays = allVals.length;
  const avgDay = activeDays ? totalSpend / activeDays : 0;
  const peak = Object.entries(dailyMap).sort((a,b) => b[1]-a[1])[0];

  // Month-wise bar summary (last 4 months)
  const monthSummary = [];
  for (let i = 3; i >= 0; i--) {
    const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
    const key = d.toISOString().slice(0,7);
    const label = MON[d.getMonth()];
    const total = txs.filter(t => t.date?.startsWith(key)).reduce((s,t) => s + parseFloat(t.amount||0), 0);
    monthSummary.push({ label, total });
  }
  const maxMonth = Math.max(...monthSummary.map(m => m.total), 1);

  el.innerHTML = `
    <!-- Stats row -->
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:14px;">
      <div class="hm-stat"><div class="hm-stat-val" style="color:var(--rose)">${fmtINR(totalSpend)}</div><div class="hm-stat-lbl">4-MONTH SPEND</div></div>
      <div class="hm-stat"><div class="hm-stat-val" style="color:var(--gold)">${fmtINR(Math.round(avgDay))}</div><div class="hm-stat-lbl">AVG / DAY</div></div>
      <div class="hm-stat"><div class="hm-stat-val" style="color:var(--violet)">${peak ? fmtINR(peak[1]) : '—'}</div><div class="hm-stat-lbl">PEAK DAY</div></div>
    </div>

    <!-- Month bar summary -->
    <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-bottom:14px;">
      ${monthSummary.map(m => {
        const pct = maxMonth > 0 ? Math.round((m.total/maxMonth)*100) : 0;
        return `<div style="background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:8px 8px 6px;text-align:center;">
          <div style="height:36px;display:flex;align-items:flex-end;justify-content:center;margin-bottom:4px;">
            <div style="width:20px;border-radius:4px 4px 0 0;background:linear-gradient(to top,var(--rose),rgba(251,113,133,0.4));height:${Math.max(pct,4)}%;min-height:3px;transition:height 0.6s;"></div>
          </div>
          <div style="font-size:10px;font-weight:700;color:var(--text-3);">${m.label}</div>
          <div style="font-size:11px;font-weight:600;color:var(--text);font-family:var(--font-m);">${m.total > 0 ? fmtINR(Math.round(m.total)) : '—'}</div>
        </div>`;
      }).join('')}
    </div>

    <!-- Heatmap grid -->
    <div style="background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:12px 10px 10px;">
      <div style="display:flex;gap:0;align-items:flex-start;">
        <!-- Day labels -->
        <div style="display:flex;flex-direction:column;gap:2px;padding-top:18px;margin-right:4px;flex-shrink:0;">
          ${DOW.map(d=>`<div style="height:var(--hm-cell);line-height:var(--hm-cell);font-size:9px;color:var(--text-3);width:12px;text-align:center;">${d}</div>`).join('')}
        </div>
        <!-- Week columns -->
        <div style="flex:1;min-width:0;">
          <div style="display:grid;grid-template-columns:repeat(${weeks.length},1fr);gap:2px;margin-bottom:3px;">
            ${monthLabels.map(l=>`<div style="font-size:9px;color:var(--text-3);text-align:center;overflow:hidden;">${l}</div>`).join('')}
          </div>
          <div style="display:grid;grid-template-columns:repeat(${weeks.length},1fr);gap:2px;">
            ${weeks.map(wk => `
              <div style="display:flex;flex-direction:column;gap:2px;">
                ${wk.map(day => `
                  <div title="${day.date}${day.val ? ': ' + fmtINR(day.val) : ''}"
                       style="aspect-ratio:1;border-radius:2px;background:${BG[day.level]};cursor:${day.val?'pointer':'default'};"></div>`).join('')}
              </div>`).join('')}
          </div>
        </div>
      </div>
      <!-- Legend -->
      <div style="display:flex;align-items:center;gap:4px;margin-top:8px;font-size:10px;color:var(--text-3);">
        <span>Less</span>
        ${BG.map(bg=>`<div style="width:10px;height:10px;border-radius:2px;background:${bg};"></div>`).join('')}
        <span>More</span>
        ${peak ? `<span style="margin-left:auto;color:var(--text-3);">Peak: ${peak[0]}</span>` : ''}
      </div>
    </div>`;
}

/* ══════════════════════════════════════════════════════════════
   MERCHANT AUTO-CATEGORIZE — used in CSV import
══════════════════════════════════════════════════════════════ */
const MERCHANT_PATTERNS = [
  { pattern: /swiggy|zomato|dominos|pizza|mcdonald|kfc|starbucks|café|cafe|restaurant|biryani|dhaba|foodpanda/i, category: 'Food' },
  { pattern: /uber|ola|rapido|redbus|makemytrip|irctc|indigo|spicejet|goibibo|airline|metro|bus|taxi|auto/i, category: 'Transport' },
  { pattern: /netflix|amazon prime|hotstar|disney|spotify|youtube|apple music|zee5|sonyliv|jiocinema/i, category: 'Entertainment' },
  { pattern: /amazon|flipkart|myntra|meesho|nykaa|ajio|snapdeal|shop|mall|store|market/i, category: 'Shopping' },
  { pattern: /electricity|water|gas\s|bescom|tneb|jiofiber|airtel|bsnl|vodafone|vi\s|recharge|broadband|internet|bill\s/i, category: 'Bills' },
  { pattern: /gym|fitness|cult\.fit|healthifyme|apollo|hospital|clinic|pharmacy|medical|doctor|health/i, category: 'Health' },
  { pattern: /hotel|oyo|booking\.com|airbnb|resort|vacation|holiday|tour/i, category: 'Travel' },
  { pattern: /salary|payroll|stipend|wage|bonus|incentive/i, category: 'Salary' },
  { pattern: /emi|loan|mortgage|insurance|premium|lic|hdfc life|sbi life/i, category: 'Finance' },
  { pattern: /school|college|university|tuition|course|udemy|coursera|education|book/i, category: 'Education' },
  { pattern: /rent|pg\s|hostel|housing/i, category: 'Rent' },
  { pattern: /grocery|supermarket|bigbasket|blinkit|zepto|dmart|reliance fresh|vegetables|fruits/i, category: 'Groceries' },
];

function merchantToCategory(text) {
  if (!text) return null;
  for (const { pattern, category } of MERCHANT_PATTERNS) {
    if (pattern.test(text)) return category;
  }
  return null;
}

/* ══════════════════════════════════════════════════════════════
   LINKED GOALS TO BUDGET CATEGORIES
══════════════════════════════════════════════════════════════ */
function getGoalLinkedProgress(goal) {
  if (!goal.linkedCategory) return null;
  const now = new Date();
  const startDate = goal.createdAt ? goal.createdAt.slice(0, 10) : '2000-01-01';
  const saved = state.transactions
    .filter(t => (t.type === 'income' || t.type === 'in') && t.category === goal.linkedCategory && t.date >= startDate)
    .reduce((s, t) => s + parseFloat(t.amount || 0), 0);
  return saved;
}

// Patch openSavingsGoalModal to add linked category field
const _origOpenSavingsGoalModal = window.openSavingsGoalModal;
window.openSavingsGoalModal = function(id) {
  if (typeof _origOpenSavingsGoalModal === 'function') _origOpenSavingsGoalModal(id);
  // Inject linked category field if not present
  setTimeout(() => {
    const modal = document.getElementById('savingsGoalModal');
    if (!modal || modal.querySelector('#sgLinkedCategory')) return;
    const btn = modal.querySelector('.btn-submit');
    if (!btn) return;
    const div = document.createElement('div');
    div.className = 'form-group';
    div.innerHTML = `
      <label class="form-label">Link to Income Category (optional)</label>
      <input type="text" id="sgLinkedCategory" class="form-input"
             placeholder="e.g. Salary — auto-tracks contributions">`;
    btn.before(div);
    if (id) {
      const g = (state.savings_goals || []).find(x => x.id == id);
      if (g?.linkedCategory) document.getElementById('sgLinkedCategory').value = g.linkedCategory;
    }
  }, 50);
};

// Patch saveSavingsGoal to persist linkedCategory
const _origSaveSavingsGoal = window.saveSavingsGoal;
window.saveSavingsGoal = async function() {
  const linked = document.getElementById('sgLinkedCategory')?.value.trim() || null;
  if (typeof _origSaveSavingsGoal === 'function') await _origSaveSavingsGoal();
  // Update last saved goal with linkedCategory
  if (linked) {
    const goals = await (window.getAll ? getAll('savings_goals') : Promise.resolve(state.savings_goals || []));
    const last  = goals[goals.length - 1];
    if (last) {
      const updated = { ...last, linkedCategory: linked };
      await put('savings_goals', updated);
      state.savings_goals = state.savings_goals.map(g => g.id === updated.id ? updated : g);
    }
  }
};

/* ══════════════════════════════════════════════════════════════
   PUSH NOTIFICATIONS — bill due date reminders
══════════════════════════════════════════════════════════════ */
async function requestNotificationPermission() {
  if (!('Notification' in window)) return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission !== 'denied') {
    const p = await Notification.requestPermission();
    return p === 'granted';
  }
  return false;
}

function schedulePushNotifications() {
  if (typeof window.checkAllNotifications === 'function') {
    window.checkAllNotifications();
    return;
  }
  if (!('Notification' in window) || Notification.permission !== 'granted') {
    requestNotificationPermission();
  }
}

function checkBillNotifications() {
  try {
    const today = nowISO();
    const in3days = new Date(); in3days.setDate(in3days.getDate() + 3);
    const in3 = in3days.toISOString().slice(0, 10);

    // Loan due dates
    (state.loans || []).forEach(loan => {
      if (!loan.dueDate || loan.dueDate > in3 || loan.dueDate < today) return;
      if (loan.collected) return;
      let bal = Number(loan.amount || loan.principal || 0);
      if (typeof window.getLoanFinancialDetails === 'function') {
        const fin = window.getLoanFinancialDetails(loan);
        if (fin.isSettled || fin.totalBalance <= 0) return;
        bal = fin.totalBalance;
      }
      const key = `lm_notif_loan_${loan.id}_${loan.dueDate}`;
      if (localStorage.getItem(key)) return;
      new Notification('LedgerMate — Loan Due', {
        body: `"${loan.person || loan.description || loan.name || 'Loan'}" is due on ${loan.dueDate}. Remaining: ${fmtINR(bal)}`,
        icon: '/favicon.ico'
      });
      localStorage.setItem(key, '1');
    });

    // Reminder due dates
    (state.reminders || []).forEach(rem => {
      if (!rem.date || rem.date > in3 || rem.date < today) return;
      const key = `lm_notif_rem_${rem.id}_${rem.date}`;
      if (localStorage.getItem(key)) return;
      new Notification('LedgerMate — Reminder', {
        body: `${rem.title || rem.description || 'Reminder'} on ${rem.date}`,
        icon: '/favicon.ico'
      });
      localStorage.setItem(key, '1');
    });

    // Subscription due dates
    (state.subscriptions || []).forEach(sub => {
      if (!sub.dueDate || sub.dueDate > in3 || sub.dueDate < today) return;
      const key = `lm_notif_sub_${sub.id}_${sub.dueDate}`;
      if (localStorage.getItem(key)) return;
      new Notification('LedgerMate — Subscription Due', {
        body: `"${sub.name}" charges ${fmtINR(sub.amount)} on ${sub.dueDate}`,
        icon: '/favicon.ico'
      });
      localStorage.setItem(key, '1');
    });
  } catch (e) { console.warn('[LM] Push notification error:', e); }
}

/* Expose XIRR and other utilities globally */
window.calcXIRR        = calcXIRR;
window.getPortfolioXIRR = getPortfolioXIRR;
window.merchantToCategory = merchantToCategory;

/* ══════════════════════════════════════════════════════════════
   VIEWS BROWSER — lists all files in /views/ folder
   ➜ To add a new file: push an entry to VIEWS_FILES below.
══════════════════════════════════════════════════════════════ */
const VIEWS_FILES = [
  {
    file: 'views/Preparation/DSA-Prep-Hub.html',
    title: 'DSA Master Preparation Hub',
    description: '200+ DSA questions across 15 categories with approach guides, complexity analysis, and persistent progress tracking for FAANG & MNC interviews.',
    icon: '🧠',
    tags: ['DSA', 'Algorithms', 'FAANG', 'Interview'],
    color: 'var(--teal)'
  },
  {
    file: 'views/Preparation/Java-Prep-kit.html',
    title: 'Java Interview Prep Kit',
    description: 'Core Java concepts, OOP, Collections, Streams, Multithreading, Spring Boot, and common interview Q&A.',
    icon: '☕',
    tags: ['Java', 'Interview', 'Backend'],
    color: 'var(--gold)'
  }
  // Add more entries here as you drop files into /views/
];

function renderViewsBrowser() {
  const el = document.getElementById('viewsBrowserContent');
  if (!el) return;

  if (!VIEWS_FILES.length) {
    el.innerHTML = (window.LM_EnterpriseUI && typeof window.LM_EnterpriseUI.renderEmptyState === 'function')
      ? window.LM_EnterpriseUI.renderEmptyState({
          emoji: '📚',
          title: 'Learning Resources Live in Study Hub',
          subtitle: 'Access interactive DSA, Java, React, System Design & SRS flashcards in the Study Hub.',
          ctaLabel: 'Open Study Hub →',
          onclick: "window.location.href='./study/index.html'"
        })
      : `<div style="text-align:center;padding:48px 24px;"><button class="lm-btn lm-btn-primary" onclick="window.location.href='./study/index.html'">Open Study Hub →</button></div>`;
    return;
  }

  el.innerHTML = `
    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:14px;">
      ${VIEWS_FILES.map((f, i) => `
        <div class="vb-card fade-up fade-up-${Math.min(i+1,5)}" onclick="window.open('${f.file}', '_self')" title="Open ${f.title}">
          <div class="vb-card-icon" style="background:${f.color}18;color:${f.color};">${f.icon}</div>
          <div class="vb-card-body">
            <div class="vb-card-title">${f.title}</div>
            <div class="vb-card-desc">${f.description}</div>
            <div class="vb-card-tags">
              ${f.tags.map(t => `<span class="vb-tag">${t}</span>`).join('')}
            </div>
          </div>
          <div class="vb-card-arrow">↗</div>
        </div>
      `).join('')}
    </div>
    <div style="margin-top:20px;padding:12px 16px;background:var(--surface);border:1px solid var(--border);border-radius:10px;font-size:12px;color:var(--text-3);">
      💡 To add more resources: drop an HTML file into the <code style="background:var(--bg3);padding:1px 5px;border-radius:4px;">views/</code> folder and add an entry to <code style="background:var(--bg3);padding:1px 5px;border-radius:4px;">VIEWS_FILES</code> in <code style="background:var(--bg3);padding:1px 5px;border-radius:4px;">js/Common.js</code>
    </div>`;
}

/* ══════════════════════════════════════════════════════════════
   CASH FLOW CALENDAR
══════════════════════════════════════════════════════════════ */
let _cfcYear  = new Date().getFullYear();
let _cfcMonth = new Date().getMonth(); // 0-indexed

function _calculateCashflowForecast(days = 30) {
  const today = new Date();
  const todayISO = today.toISOString().slice(0, 10);
  
  // Starting liquid cash from transactions (transfers net to 0 across all accounts)
  let currentLiquid = (state.transactions || []).reduce((sum, t) => sum + _lmTxSignedCashDelta(t), 0);

  // Trailing 30d discretionary burn rate (exclude internal transfers)
  const thirtyDaysAgo = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const past30Expenses = (state.transactions || [])
    .filter(t => _lmIsExpenseTx(t) && t.date >= thirtyDaysAgo && t.date <= todayISO)
    .reduce((s, t) => s + (parseFloat(t.amount) || 0), 0);
  const dailyBurn = Math.max(0, Math.round(past30Expenses / 30));

  // Upcoming scheduled commitments
  const scheduleMap = {}; // dateISO -> array of { type, title, amount, id }
  
  const _fmtLocalYMD = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const _clampMonthDate = (y, m, day) => {
    const a = new Date(y, m, 1);
    const maxD = new Date(a.getFullYear(), a.getMonth() + 1, 0).getDate();
    return new Date(a.getFullYear(), a.getMonth(), Math.min(Math.max(1, parseInt(day, 10) || 1), maxD));
  };

  // 1. Credit Cards (Payment Due + Statement Generation)
  (state.credit_cards || []).forEach(c => {
    if (c && c.is_active === false) return;
    const due = Number(c.statement_due ?? c.current_due ?? 0);
    if (due > 0 && c.due_day) {
      let dDate = _clampMonthDate(today.getFullYear(), today.getMonth(), c.due_day);
      if (dDate < today) dDate = _clampMonthDate(today.getFullYear(), today.getMonth() + 1, c.due_day);
      const ds = _fmtLocalYMD(dDate);
      if (!scheduleMap[ds]) scheduleMap[ds] = [];
      scheduleMap[ds].push({ type: 'Credit Card', title: `${c.card_name || c.name || 'Card'} Bill Due`, amount: due, id: c.id });
    }
    if (c.statement_day) {
      let sDate = _clampMonthDate(today.getFullYear(), today.getMonth(), c.statement_day);
      if (sDate < today) sDate = _clampMonthDate(today.getFullYear(), today.getMonth() + 1, c.statement_day);
      const ss = _fmtLocalYMD(sDate);
      if (!scheduleMap[ss]) scheduleMap[ss] = [];
      scheduleMap[ss].push({ type: 'Card Statement', title: `${c.card_name || c.name || 'Card'} Statement Closes`, amount: Number(c.unbilled_spend || 0), id: 'stmt_' + c.id });
    }
  });

  // 2. Loans EMIs
  (state.loans || []).forEach(l => {
    if (l.type === 'taken' && l.pendingAmount > 0 && l.nextDueDate) {
      const ds = String(l.nextDueDate).slice(0, 10);
      const emi = parseFloat(l.emiAmount) || parseFloat(l.pendingAmount) || 0;
      if (emi > 0) {
        if (!scheduleMap[ds]) scheduleMap[ds] = [];
        scheduleMap[ds].push({ type: 'Loan EMI', title: `${l.borrower || 'Loan'} EMI Due`, amount: emi, id: l.id });
      }
    }
  });

  // 3. Reminders
  (state.reminders || []).forEach(r => {
    if (String(r.id || '').startsWith('rem_cc_')) return;
    const remDate = r.dueDate || r.date;
    if (!(r.paid || r.completed) && remDate) {
      const ds = String(remDate).slice(0, 10);
      const amt = parseFloat(r.amount) || 0;
      if (amt > 0) {
        if (!scheduleMap[ds]) scheduleMap[ds] = [];
        scheduleMap[ds].push({ type: 'Bill', title: r.title || 'Bill Due', amount: amt, id: r.id });
      }
    }
  });

  // Build 30-day timeline points
  const points = [];
  let runningBal = currentLiquid;
  let minBal = currentLiquid;
  let minDate = todayISO;
  let totalScheduledOut = 0;

  for (let i = 0; i < days; i++) {
    const curDate = new Date(today.getTime() + i * 86400000);
    const ds = curDate.toISOString().slice(0, 10);
    const dayCommitments = scheduleMap[ds] || [];
    const dayOut = dayCommitments.reduce((s, c) => s + c.amount, 0);

    totalScheduledOut += dayOut;
    runningBal = runningBal - dayOut - (i > 0 ? dailyBurn : 0);

    if (runningBal < minBal) {
      minBal = runningBal;
      minDate = ds;
    }

    points.push({
      dayIndex: i,
      date: ds,
      balance: Math.round(runningBal),
      commitments: dayCommitments,
      dayOut
    });
  }

  return {
    startingLiquid: Math.round(currentLiquid),
    dailyBurn,
    totalScheduledOut: Math.round(totalScheduledOut),
    minBalance: Math.round(minBal),
    minDate,
    endBalance: Math.round(runningBal),
    points,
    scheduleMap
  };
}

function renderCashFlowCalendar(year, month) {
  if (year  !== undefined) _cfcYear  = year;
  if (month !== undefined) _cfcMonth = month;

  const el = document.getElementById('cashFlowCalendarContent');
  if (!el) return;

  const MON_NAMES = ['January','February','March','April','May','June',
                     'July','August','September','October','November','December'];
  const DOW = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];

  const y = _cfcYear, m = _cfcMonth;
  const monthKey = `${y}-${String(m+1).padStart(2,'0')}`;

  // Build daily aggregates
  const txs = state.transactions.filter(t => t.date && t.date.startsWith(monthKey));
  const dayMap = {}; // date → { income, expense }
  txs.forEach(t => {
    if (!dayMap[t.date]) dayMap[t.date] = { income: 0, expense: 0 };
    const amt = parseFloat(t.amount) || 0;
    if (t.type === 'in' || t.type === 'income') dayMap[t.date].income += amt;
    else if (_lmIsExpenseTx(t)) dayMap[t.date].expense += amt;
  });

  const forecast = _calculateCashflowForecast(30);

  // Calendar grid — weeks start Monday
  const firstDay = new Date(y, m, 1);
  const lastDay  = new Date(y, m + 1, 0);
  const startDow = (firstDay.getDay() + 6) % 7; // Mon=0
  const totalDays = lastDay.getDate();

  // Month summary stats
  const totIncome  = txs.filter(t => t.type === 'in' || t.type === 'income').reduce((s,t) => s + parseFloat(t.amount||0), 0);
  const totExpense = txs.filter(t => _lmIsExpenseTx(t)).reduce((s,t) => s + parseFloat(t.amount||0), 0);
  const netFlow    = totIncome - totExpense;
  const activeDays = Object.keys(dayMap).length;

  // Top category this month
  const catMap = {};
  txs.filter(t => _lmIsExpenseTx(t)).forEach(t => {
    catMap[t.category || 'Other'] = (catMap[t.category || 'Other'] || 0) + parseFloat(t.amount||0);
  });
  const topCat = Object.entries(catMap).sort((a,b) => b[1]-a[1])[0];

  // Build calendar cells
  let cells = '';
  // Empty lead cells
  for (let i = 0; i < startDow; i++) {
    cells += `<div class="cfc-cell cfc-empty"></div>`;
  }

  for (let d = 1; d <= totalDays; d++) {
    const ds   = `${monthKey}-${String(d).padStart(2,'0')}`;
    const data = dayMap[ds];
    const isToday = ds === new Date().toISOString().slice(0,10);
    const net  = data ? data.income - data.expense : 0;
    const hasData = !!data;
    const dayScheduled = forecast.scheduleMap[ds] || [];
    const scheduledDueAmt = dayScheduled.reduce((s, c) => s + c.amount, 0);

    let cls = 'cfc-cell';
    if (isToday)       cls += ' cfc-today';
    if (!hasData && !dayScheduled.length) cls += ' cfc-nodata';
    else if (net > 0)  cls += ' cfc-income';
    else if (net < 0)  cls += ' cfc-expense';
    else if (dayScheduled.length) cls += ' cfc-neutral';
    else               cls += ' cfc-neutral';

    const bar = hasData ? (() => {
      const maxVal = Math.max(data.income, data.expense, 1);
      const iPct   = Math.round((data.income  / maxVal) * 100);
      const ePct   = Math.round((data.expense / maxVal) * 100);
      return `<div class="cfc-bars">
        ${data.income  > 0 ? `<div class="cfc-bar-i" style="height:${iPct}%"></div>` : ''}
        ${data.expense > 0 ? `<div class="cfc-bar-e" style="height:${ePct}%"></div>` : ''}
      </div>`;
    })() : '';

    const amtLabel = hasData
      ? `<div class="cfc-amt">${net >= 0 ? '+' : ''}${Math.abs(net) >= 1000 ? (Math.abs(net)/1000).toFixed(1)+'k' : Math.round(Math.abs(net))}</div>`
      : '';

    const scheduledBadge = scheduledDueAmt > 0
      ? `<div style="font-size:9px;background:rgba(239,68,68,0.2);color:#ef4444;border-radius:4px;padding:1px 3px;margin-top:2px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">🚨 ${fmtINR(scheduledDueAmt)}</div>`
      : '';

    cells += `
      <div class="${cls}" onclick="cfcDayDrill('${ds}')" title="${ds}${data ? ': +'+fmtINR(data.income)+' / -'+fmtINR(data.expense) : ''}${scheduledDueAmt ? ' | Scheduled Dues: ' + fmtINR(scheduledDueAmt) : ''}">
        <div class="cfc-day-num">${d}</div>
        ${bar}
        ${amtLabel}
        ${scheduledBadge}
      </div>`;
  }

  // Calculate SVG projection sparkline
  const minB = Math.min(...forecast.points.map(p => p.balance), 0);
  const maxB = Math.max(...forecast.points.map(p => p.balance), forecast.startingLiquid, 1000);
  const rangeB = maxB - minB || 1;
  const svgW = 500;
  const svgH = 80;
  const pad = 10;
  const usableH = svgH - pad * 2;
  const usableW = svgW - pad * 2;

  const polyPoints = forecast.points.map((p, idx) => {
    const x = pad + (idx / (forecast.points.length - 1)) * usableW;
    const y = pad + (1 - (p.balance - minB) / rangeB) * usableH;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');

  const statusColor = forecast.minBalance < 0 ? 'var(--rose)' : forecast.minBalance < 15000 ? '#f59e0b' : 'var(--emerald)';
  const statusLabel = forecast.minBalance < 0 ? '⚠️ Projected Overdraft Risk' : forecast.minBalance < 15000 ? '⚡ Tight Liquidity Buffer' : '🛡️ Safe Cashflow Runway';

  el.innerHTML = `
    <!-- 30-Day Forward Cashflow Runway & Projection Curve Banner -->
    <div style="background:var(--card-bg, #111424);border:1px solid var(--border,#262f45);border-radius:16px;padding:18px 20px;margin-bottom:18px;box-shadow:0 12px 30px rgba(0,0,0,0.25);">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;flex-wrap:wrap;gap:8px;">
        <div>
          <h3 style="margin:0;font-size:15px;font-weight:700;color:var(--text);display:flex;align-items:center;gap:8px;">
            <span>📈 30-Day Projected Cashflow Runway</span>
            <span style="font-size:11px;font-weight:600;padding:2px 8px;border-radius:6px;background:rgba(255,255,255,0.06);color:${statusColor};border:1px solid ${statusColor};">
              ${statusLabel}
            </span>
          </h3>
          <p style="margin:2px 0 0;font-size:12px;color:var(--text-3);">Forward bank balance projection factoring upcoming EMIs, credit card bills, and daily burn rate</p>
        </div>
        <div style="font-size:12px;color:var(--text-2);text-align:right;">
          <span>Daily Discretionary Burn: <strong>${fmtINR(forecast.dailyBurn)}/day</strong></span>
        </div>
      </div>

      <!-- Forecast Metrics Grid -->
      <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(130px, 1fr));gap:10px;margin-bottom:14px;">
        <div style="background:rgba(255,255,255,0.02);border:1px solid var(--border);border-radius:10px;padding:10px 12px;">
          <div style="font-size:11px;color:var(--text-3);">Current Liquid Balance</div>
          <div style="font-size:16px;font-weight:700;color:var(--text);margin-top:2px;">${fmtINR(forecast.startingLiquid)}</div>
        </div>
        <div style="background:rgba(255,255,255,0.02);border:1px solid var(--border);border-radius:10px;padding:10px 12px;">
          <div style="font-size:11px;color:var(--text-3);">30d Scheduled Dues</div>
          <div style="font-size:16px;font-weight:700;color:var(--rose);margin-top:2px;">−${fmtINR(forecast.totalScheduledOut)}</div>
        </div>
        <div style="background:rgba(255,255,255,0.02);border:1px solid var(--border);border-radius:10px;padding:10px 12px;">
          <div style="font-size:11px;color:var(--text-3);">Lowest Projected Dip</div>
          <div style="font-size:16px;font-weight:700;color:${statusColor};margin-top:2px;">${fmtINR(forecast.minBalance)}</div>
          <div style="font-size:10px;color:var(--text-3);">On ${forecast.minDate}</div>
        </div>
        <div style="background:rgba(255,255,255,0.02);border:1px solid var(--border);border-radius:10px;padding:10px 12px;">
          <div style="font-size:11px;color:var(--text-3);">End of 30d Projection</div>
          <div style="font-size:16px;font-weight:700;color:${forecast.endBalance>=0?'var(--teal)':'var(--rose)'};margin-top:2px;">${fmtINR(forecast.endBalance)}</div>
        </div>
      </div>

      <!-- Projection Sparkline Curve -->
      <div style="width:100%;height:85px;background:rgba(0,0,0,0.25);border-radius:10px;padding:4px 8px;border:1px solid rgba(255,255,255,0.05);overflow:hidden;">
        <svg viewBox="0 0 ${svgW} ${svgH}" style="width:100%;height:100%;overflow:visible;">
          <polyline fill="none" stroke="${statusColor}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" points="${polyPoints}"/>
        </svg>
      </div>
    </div>

    <!-- Stats strip -->
    <div class="cfc-stats">
      <div class="cfc-stat">
        <div class="cfc-stat-val" style="color:var(--emerald)">${fmtINR(totIncome)}</div>
        <div class="cfc-stat-lbl">Income</div>
      </div>
      <div class="cfc-stat">
        <div class="cfc-stat-val" style="color:var(--rose)">${fmtINR(totExpense)}</div>
        <div class="cfc-stat-lbl">Expense</div>
      </div>
      <div class="cfc-stat">
        <div class="cfc-stat-val" style="color:${netFlow>=0?'var(--teal)':'var(--rose)'}">${netFlow>=0?'+':''}${fmtINR(netFlow)}</div>
        <div class="cfc-stat-lbl">Net Flow</div>
      </div>
      <div class="cfc-stat">
        <div class="cfc-stat-val" style="color:var(--violet)">${activeDays}</div>
        <div class="cfc-stat-lbl">Active Days</div>
      </div>
    </div>

    <!-- Month nav + calendar -->
    <div class="cfc-card">
      <div class="cfc-nav">
        <button class="cfc-nav-btn" onclick="renderCashFlowCalendar(${m===0?y-1:y},${m===0?11:m-1})">‹</button>
        <span class="cfc-nav-title">${MON_NAMES[m]} ${y}</span>
        <button class="cfc-nav-btn" onclick="renderCashFlowCalendar(${m===11?y+1:y},${m===11?0:m+1})">›</button>
      </div>

      <!-- Day-of-week headers -->
      <div class="cfc-dow-row">
        ${DOW.map(d => `<div class="cfc-dow">${d}</div>`).join('')}
      </div>

      <!-- Calendar grid -->
      <div class="cfc-grid">
        ${cells}
      </div>

      <!-- Legend -->
      <div class="cfc-legend">
        <span class="cfc-legend-dot" style="background:var(--emerald)"></span> Income &nbsp;
        <span class="cfc-legend-dot" style="background:var(--rose)"></span> Expense &nbsp;
        <span class="cfc-legend-dot" style="background:var(--bg3);border:1px solid var(--border)"></span> No activity &nbsp;
        <span style="color:#ef4444;font-size:11px;font-weight:700;">🚨 Scheduled Dues</span>
        ${topCat ? `&nbsp;· Top: <b>${topCat[0]}</b> ${fmtINR(topCat[1])}` : ''}
      </div>
    </div>`;
}

function cfcDayDrill(dateStr) {
  const modal = document.getElementById('cfcDayModal');
  const title = document.getElementById('cfcDayTitle');
  const body  = document.getElementById('cfcDayBody');
  if (!modal) return;

  const txs = state.transactions.filter(t => t.date === dateStr)
    .sort((a,b) => new Date(b.createdAt||b.date) - new Date(a.createdAt||a.date));

  const forecast = _calculateCashflowForecast(60);
  const scheduled = forecast.scheduleMap[dateStr] || [];

  const d = new Date(dateStr);
  title.textContent = `📅 ${d.toLocaleDateString('en-IN', {weekday:'long', day:'numeric', month:'long', year:'numeric'})}`;

  let scheduledHtml = '';
  if (scheduled.length > 0) {
    scheduledHtml = `
      <div style="margin-bottom:14px;background:rgba(239,68,68,0.08);border:1px solid rgba(239,68,68,0.25);border-radius:10px;padding:10px 12px;">
        <div style="font-size:12px;font-weight:700;color:var(--rose);margin-bottom:6px;">⚠️ Scheduled Commitments on this Day:</div>
        ${scheduled.map(s => `
          <div style="display:flex;justify-content:space-between;align-items:center;padding:4px 0;border-bottom:1px solid rgba(255,255,255,0.05);font-size:12px;">
            <div>
              <strong style="color:var(--text);">${s.title}</strong>
              <span style="color:var(--text-3);font-size:11px;"> · ${s.type}</span>
            </div>
            <div style="font-weight:700;color:var(--rose);">${fmtINR(s.amount)}</div>
          </div>
        `).join('')}
      </div>
    `;
  }

  if (!txs.length && !scheduled.length) {
    body.innerHTML = '<div style="text-align:center;padding:24px;color:var(--text-3);">No transactions or scheduled commitments on this day</div>';
  } else {
    const totIn  = txs.filter(t => t.type === 'in' || t.type === 'income').reduce((s,t)=>s+parseFloat(t.amount||0),0);
    const totOut = txs.filter(t => _lmIsExpenseTx(t)).reduce((s,t)=>s+parseFloat(t.amount||0),0);
    body.innerHTML = `
      ${scheduledHtml}
      ${txs.length > 0 ? `
        <div style="display:flex;gap:8px;margin-bottom:12px;">
          <div style="flex:1;background:rgba(52,211,153,0.1);border:1px solid rgba(52,211,153,0.2);border-radius:8px;padding:8px;text-align:center;">
            <div style="font-size:13px;font-weight:700;color:var(--emerald)">${fmtINR(totIn)}</div>
            <div style="font-size:10px;color:var(--text-3)">Income</div>
          </div>
          <div style="flex:1;background:rgba(251,113,133,0.1);border:1px solid rgba(251,113,133,0.2);border-radius:8px;padding:8px;text-align:center;">
            <div style="font-size:13px;font-weight:700;color:var(--rose)">${fmtINR(totOut)}</div>
            <div style="font-size:10px;color:var(--text-3)">Expense</div>
          </div>
        </div>
        ${txs.map(t => `
          <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--border);">
            <div>
              <div style="font-size:13px;font-weight:600;color:var(--text)">${t.note || '(No note)'}</div>
              <div style="font-size:11px;color:var(--text-3)">${t.category || '—'} · ${t.account || '—'}</div>
            </div>
            <div style="font-size:13px;font-weight:700;font-family:var(--font-m);color:${t.type==='in'?'var(--emerald)':'var(--rose)'}">
              ${t.type==='in'?'+':'−'}${fmtINR(t.amount)}
            </div>
          </div>`).join('')}
      ` : '<div style="text-align:center;padding:12px;color:var(--text-3);font-size:12px;">No historical transactions logged on this day</div>'}
    `;
  }
  modal.style.display = 'flex';
}

/* ══════════════════════════════════════════════════════════════
   DEBT PAYOFF PLANNER — Snowball & Avalanche
══════════════════════════════════════════════════════════════ */
let _debtStrategy = 'avalanche'; // 'avalanche' | 'snowball'

function renderDebtPayoffPlanner() {
  const el = document.getElementById('debtPayoffContent');
  if (!el) return;

  const loans = (state.loans || []).filter(l => {
    const paid = (state.transactions || [])
      .filter(t => (t.note||'').toLowerCase().includes((l.person||'').toLowerCase()) && t.type !== 'in')
      .reduce((s,t) => s + parseFloat(t.amount||0), 0);
    return (parseFloat(l.amount||0) - paid) > 0;
  });

  if (!loans.length) {
    el.innerHTML = `<div style="text-align:center;padding:48px 24px;">
      <div style="font-size:48px;margin-bottom:12px;">🎉</div>
      <div style="font-size:18px;font-weight:700;color:var(--text);margin-bottom:8px;">No active loans!</div>
      <div style="color:var(--text-3);font-size:14px;">Add loans in the Loans module to use the planner.</div>
    </div>`;
    return;
  }

  // Build debt objects with remaining balance
  const debts = loans.map(l => {
    const paid = (state.transactions || [])
      .filter(t => (t.note||'').toLowerCase().includes((l.person||'').toLowerCase()) && t.type !== 'in')
      .reduce((s,t) => s + parseFloat(t.amount||0), 0);
    const balance = Math.max(0, parseFloat(l.amount||0) - paid);
    const rate    = parseFloat(l.interestRate || l.interest || 0) / 100 / 12; // monthly
    const minPay  = rate > 0
      ? Math.ceil(balance * rate / (1 - Math.pow(1+rate, -36))) // 3yr default term
      : Math.ceil(balance / 24);
    return { name: l.person || `Loan ${l.id}`, balance, rate, minPay: Math.max(minPay, 100), origBalance: parseFloat(l.amount||0) };
  });

  const totalDebt    = debts.reduce((s,d) => s+d.balance, 0);
  const totalMinPay  = debts.reduce((s,d) => s+d.minPay, 0);

  // Read extra payment from state or default
  const extra = parseFloat(el.dataset.extra || 0);
  const totalPay = totalMinPay + extra;

  el.innerHTML = `
    <!-- Summary stats -->
    <div class="dp-stats">
      <div class="dp-stat"><div class="dp-stat-val" style="color:var(--rose)">${fmtINR(totalDebt)}</div><div class="dp-stat-lbl">Total Debt</div></div>
      <div class="dp-stat"><div class="dp-stat-val" style="color:var(--gold)">${fmtINR(totalMinPay)}</div><div class="dp-stat-lbl">Min / Month</div></div>
      <div class="dp-stat"><div class="dp-stat-val" style="color:var(--teal)">${debts.length}</div><div class="dp-stat-lbl">Loans</div></div>
    </div>

    <!-- Controls -->
    <div class="dp-controls">
      <div style="display:flex;flex-direction:column;gap:4px;flex:1;">
        <label class="form-label">Extra Monthly Payment (₹)</label>
        <input type="number" id="dpExtra" class="form-input" value="${extra}" min="0" step="100"
               placeholder="0" onchange="document.getElementById('debtPayoffContent').dataset.extra=this.value;renderDebtPayoffPlanner()">
      </div>
      <div style="display:flex;flex-direction:column;gap:4px;">
        <label class="form-label">Strategy</label>
        <div class="dp-strategy-toggle">
          <button class="dp-strat-btn ${_debtStrategy==='avalanche'?'active':''}" onclick="_debtStrategy='avalanche';renderDebtPayoffPlanner()">
            🔥 Avalanche<span class="dp-strat-sub">Highest interest first</span>
          </button>
          <button class="dp-strat-btn ${_debtStrategy==='snowball'?'active':''}" onclick="_debtStrategy='snowball';renderDebtPayoffPlanner()">
            ⛄ Snowball<span class="dp-strat-sub">Smallest balance first</span>
          </button>
        </div>
      </div>
    </div>

    <!-- Comparison: min-only vs with strategy -->
    ${_buildDebtComparison(debts, totalMinPay, extra)}

    <!-- Debt list with payoff bars -->
    <div class="dp-debt-list">
      ${debts.map(d => _buildDebtCard(d, totalDebt)).join('')}
    </div>

    <!-- Month-by-month schedule (first 12 months) -->
    ${_buildPayoffSchedule(debts, totalMinPay, extra)}
  `;
}

function _buildDebtComparison(debts, minPay, extra) {
  const calcPayoff = (dList, totalPay, strategy) => {
    let ds = dList.map(d => ({...d}));
    let months = 0, totalInterest = 0;
    const maxMonths = 600;
    while (ds.some(d => d.balance > 0) && months < maxMonths) {
      months++;
      // Sort by strategy
      const active = ds.filter(d => d.balance > 0);
      if (strategy === 'avalanche') active.sort((a,b) => b.rate - a.rate);
      else active.sort((a,b) => a.balance - b.balance);

      let available = totalPay;
      // Pay minimums on all
      ds.forEach(d => {
        if (d.balance <= 0) return;
        const interest = d.balance * d.rate;
        totalInterest += interest;
        d.balance += interest;
        const pay = Math.min(d.minPay, d.balance);
        d.balance -= pay;
        available -= pay;
      });
      // Apply extra to priority debt
      if (active.length && available > 0) {
        const target = active[0];
        const d = ds.find(x => x.name === target.name);
        if (d) {
          const pay = Math.min(available, d.balance);
          d.balance -= pay;
          if (d.balance < 0.01) d.balance = 0;
        }
      }
    }
    return { months, totalInterest };
  };

  const minOnly   = calcPayoff(debts, minPay, _debtStrategy);
  const withExtra = extra > 0 ? calcPayoff(debts, minPay + extra, _debtStrategy) : null;

  const fmtMonths = m => m >= 12 ? `${Math.floor(m/12)}y ${m%12}m` : `${m}m`;

  return `
    <div class="dp-comparison">
      <div class="dp-cmp-card">
        <div class="dp-cmp-label">Minimum Only</div>
        <div class="dp-cmp-val" style="color:var(--rose)">${fmtMonths(minOnly.months)}</div>
        <div class="dp-cmp-sub">Payoff time</div>
        <div class="dp-cmp-interest">Interest: ${fmtINR(Math.round(minOnly.totalInterest))}</div>
      </div>
      ${withExtra ? `
      <div class="dp-cmp-arrow">→</div>
      <div class="dp-cmp-card dp-cmp-better">
        <div class="dp-cmp-label">${_debtStrategy === 'avalanche' ? '🔥 Avalanche' : '⛄ Snowball'} + ${fmtINR(extra)}/mo</div>
        <div class="dp-cmp-val" style="color:var(--emerald)">${fmtMonths(withExtra.months)}</div>
        <div class="dp-cmp-sub">Payoff time</div>
        <div class="dp-cmp-interest">Interest: ${fmtINR(Math.round(withExtra.totalInterest))}</div>
        <div class="dp-cmp-saved">Save ${fmtINR(Math.round(minOnly.totalInterest - withExtra.totalInterest))} &amp; ${minOnly.months - withExtra.months} months</div>
      </div>` : `
      <div class="dp-cmp-hint">👆 Add extra payment to see savings</div>`}
    </div>`;
}

function _buildDebtCard(d, totalDebt) {
  const paidPct = Math.round(((d.origBalance - d.balance) / d.origBalance) * 100);
  const annualRate = (d.rate * 12 * 100).toFixed(1);
  return `
    <div class="dp-debt-card">
      <div class="dp-debt-header">
        <div>
          <div class="dp-debt-name">${d.name}</div>
          <div class="dp-debt-meta">${annualRate}% p.a. · Min ₹${Math.round(d.minPay).toLocaleString('en-IN')}/mo</div>
        </div>
        <div style="text-align:right;">
          <div class="dp-debt-balance">${fmtINR(d.balance)}</div>
          <div class="dp-debt-meta">${paidPct}% paid</div>
        </div>
      </div>
      <div class="dp-debt-bar-wrap">
        <div class="dp-debt-bar-fill" style="width:${paidPct}%"></div>
      </div>
    </div>`;
}

function _buildPayoffSchedule(debts, minPay, extra) {
  const totalPay = minPay + extra;
  let ds = debts.map(d => ({...d}));
  const rows = [];
  const maxRows = 24;

  for (let m = 1; m <= maxRows && ds.some(d => d.balance > 0); m++) {
    const active = ds.filter(d => d.balance > 0);
    if (_debtStrategy === 'avalanche') active.sort((a,b) => b.rate - a.rate);
    else active.sort((a,b) => a.balance - b.balance);

    let available = totalPay;
    let interestThisMonth = 0;
    let paidThisMonth = 0;

    ds.forEach(d => {
      if (d.balance <= 0) return;
      const interest = d.balance * d.rate;
      interestThisMonth += interest;
      d.balance += interest;
      const pay = Math.min(d.minPay, d.balance);
      d.balance = Math.max(0, d.balance - pay);
      paidThisMonth += pay;
      available -= pay;
    });

    if (active.length && available > 0) {
      const tgt = ds.find(x => x.name === active[0].name && x.balance > 0);
      if (tgt) {
        const pay = Math.min(available, tgt.balance);
        tgt.balance = Math.max(0, tgt.balance - pay);
        paidThisMonth += pay;
      }
    }

    const remaining = ds.reduce((s,d) => s+d.balance, 0);
    const d = new Date(); d.setMonth(d.getMonth() + m);
    rows.push({ month: d.toLocaleDateString('en-IN',{month:'short',year:'numeric'}), paid: paidThisMonth, interest: interestThisMonth, remaining });
  }

  if (!rows.length) return '';

  return `
    <div style="margin-top:16px;">
      <div style="font-size:13px;font-weight:700;color:var(--text);margin-bottom:8px;">📋 Payoff Schedule (next ${rows.length} months)</div>
      <div style="overflow-x:auto;border-radius:10px;border:1px solid var(--border);">
        <table style="width:100%;border-collapse:collapse;font-size:12px;">
          <thead>
            <tr style="background:var(--bg3);color:var(--text-3);">
              <th style="padding:8px 10px;text-align:left;font-weight:600;">Month</th>
              <th style="padding:8px 10px;text-align:right;font-weight:600;">Paid</th>
              <th style="padding:8px 10px;text-align:right;font-weight:600;">Interest</th>
              <th style="padding:8px 10px;text-align:right;font-weight:600;">Remaining</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map((r,i) => `
              <tr style="border-top:1px solid var(--border);background:${i%2===0?'transparent':'rgba(255,255,255,0.02)'}">
                <td style="padding:7px 10px;color:var(--text-2)">${r.month}</td>
                <td style="padding:7px 10px;text-align:right;color:var(--emerald);font-family:var(--font-m)">${fmtINR(Math.round(r.paid))}</td>
                <td style="padding:7px 10px;text-align:right;color:var(--rose);font-family:var(--font-m)">${fmtINR(Math.round(r.interest))}</td>
                <td style="padding:7px 10px;text-align:right;font-family:var(--font-m);font-weight:600;color:${r.remaining<1?'var(--emerald)':'var(--text)'}">${r.remaining < 1 ? '✅ Paid off' : fmtINR(Math.round(r.remaining))}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>`;
}

/* ══════════════════════════════════════════════════════════════
   HOME SCREEN WIDGET — open standalone widget page
══════════════════════════════════════════════════════════════ */
function openWidgetPage() {
  window.open('widget.html', '_blank');
}

/* ══════════════════════════════════════════════════════════════
   FD / RD TRACKER
══════════════════════════════════════════════════════════════ */
function renderFDRDPage() {
  const el = document.getElementById('fdrdContent');
  if (!el) return;

  const items = state.fd_rd || [];
  const today = new Date();

  const calcMaturity = (item) => {
    const p = parseFloat(item.amount || 0);
    const r = parseFloat(item.rate || 0) / 100;
    const months = parseInt(item.tenureMonths || 12);
    if (item.type === 'RD') {
      const monthlyRate = r / 12;
      return p * months + p * months * (months + 1) / 2 * monthlyRate / 12;
    }
    if (item.payout === 'cumulative') return p * Math.pow(1 + r / 4, 4 * months / 12);
    return p + (p * r * months / 12);
  };

  const daysLeft = (matDate) => {
    const diff = new Date(matDate) - today;
    return Math.ceil(diff / 86400000);
  };

  const totalInvested = items.reduce((s, i) => s + parseFloat(i.amount || 0), 0);
  const totalMaturity = items.reduce((s, i) => s + calcMaturity(i), 0);
  const maturing30    = items.filter(i => { const d = daysLeft(i.maturityDate); return d > 0 && d <= 30; }).length;

  el.innerHTML = `
    <div class="fdrd-stats">
      <div class="fdrd-stat"><div class="fdrd-stat-val" style="color:var(--teal)">${fmtINR(totalInvested)}</div><div class="fdrd-stat-lbl">Total Invested</div></div>
      <div class="fdrd-stat"><div class="fdrd-stat-val" style="color:var(--emerald)">${fmtINR(Math.round(totalMaturity))}</div><div class="fdrd-stat-lbl">At Maturity</div></div>
      <div class="fdrd-stat"><div class="fdrd-stat-val" style="color:var(--gold)">${fmtINR(Math.round(totalMaturity - totalInvested))}</div><div class="fdrd-stat-lbl">Total Interest</div></div>
      <div class="fdrd-stat"><div class="fdrd-stat-val" style="color:${maturing30>0?'var(--rose)':'var(--text-3)'}">${maturing30}</div><div class="fdrd-stat-lbl">Maturing in 30d</div></div>
    </div>

    <div style="display:flex;justify-content:flex-end;margin-bottom:12px;">
      <button class="btn-submit" style="padding:9px 20px;font-size:13px;" onclick="openFDRDModal()">+ Add FD / RD</button>
    </div>

    ${!items.length ? `<div style="text-align:center;padding:48px;color:var(--text-3);">
      <div style="font-size:40px;margin-bottom:12px;">🏦</div>
      <div style="font-size:16px;font-weight:700;color:var(--text);margin-bottom:6px;">No deposits yet</div>
      <div style="font-size:13px;">Track your Fixed Deposits and Recurring Deposits here.</div>
    </div>` : `
    <div style="display:flex;flex-direction:column;gap:10px;">
      ${items.map(item => {
        const mat = calcMaturity(item);
        const interest = mat - parseFloat(item.amount || 0);
        const dl = daysLeft(item.maturityDate);
        const pct = Math.max(0, Math.min(100, Math.round((1 - dl / parseInt(item.tenureMonths || 12) / 30) * 100)));
        const urgency = dl <= 0 ? 'over' : dl <= 7 ? 'danger' : dl <= 30 ? 'warning' : 'safe';
        const urgencyColor = { over:'var(--text-3)', danger:'var(--rose)', warning:'var(--gold)', safe:'var(--emerald)' }[urgency];
        return `<div class="fdrd-card">
          <div class="fdrd-card-header">
            <div>
              <div class="fdrd-card-badge ${item.type==='FD'?'fd':'rd'}">${item.type}</div>
              <div class="fdrd-card-name">${item.bank || 'Bank'}</div>
              <div class="fdrd-card-meta">${item.rate}% p.a. · ${item.tenureMonths}m · ${item.payout||'Cumulative'}</div>
            </div>
            <div style="text-align:right;">
              <div class="fdrd-card-amount">${fmtINR(Math.round(mat))}</div>
              <div style="font-size:11px;color:var(--text-3);">Principal: ${fmtINR(item.amount)}</div>
              <div style="font-size:11px;color:var(--gold);">+${fmtINR(Math.round(interest))} interest</div>
            </div>
          </div>
          <div class="fdrd-bar-wrap"><div class="fdrd-bar-fill budget-bar-fill ${urgency}" style="width:${pct}%"></div></div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px;">
            <span style="font-size:11px;color:var(--text-3);">Matures: ${item.maturityDate}</span>
            <span style="font-size:11px;font-weight:700;color:${urgencyColor};">${dl <= 0 ? 'Matured' : dl === 1 ? 'Tomorrow!' : dl + ' days left'}</span>
          </div>
          <div style="display:flex;gap:6px;margin-top:8px;justify-content:flex-end;">
            <button class="btn-cancel" style="padding:4px 12px;font-size:11px;" onclick="editFDRD(${item.id})">Edit</button>
            <button class="btn-cancel" style="padding:4px 12px;font-size:11px;color:var(--rose);" onclick="deleteFDRD(${item.id})">Delete</button>
          </div>
        </div>`;
      }).join('')}
    </div>`}`;
}

function openFDRDModal(existing) {
  const isEdit = !!existing;
  showSimpleModal((isEdit ? '✏️ Edit' : '➕ Add') + ' FD / RD', `
    <div style="display:flex;flex-direction:column;gap:12px;padding:4px;">
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
        <div><label class="form-label">Type</label>
          <select id="fdrdType" class="form-input">
            <option value="FD" ${existing?.type==='FD'?'selected':''}>FD (Fixed Deposit)</option>
            <option value="RD" ${existing?.type==='RD'?'selected':''}>RD (Recurring Deposit)</option>
          </select></div>
        <div><label class="form-label">Bank / Institution</label>
          <input id="fdrdBank" class="form-input" placeholder="e.g. SBI, HDFC" value="${existing?.bank||''}"></div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
        <div><label class="form-label">Amount (₹)</label>
          <input id="fdrdAmount" class="form-input" type="number" placeholder="100000" value="${existing?.amount||''}"></div>
        <div><label class="form-label">Interest Rate (% p.a.)</label>
          <input id="fdrdRate" class="form-input" type="number" step="0.1" placeholder="7.5" value="${existing?.rate||''}"></div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
        <div><label class="form-label">Tenure (months)</label>
          <input id="fdrdTenure" class="form-input" type="number" placeholder="12" value="${existing?.tenureMonths||12}"></div>
        <div><label class="form-label">Start Date</label>
          <input id="fdrdStart" class="form-input" type="date" value="${existing?.startDate||nowISO()}"></div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
        <div><label class="form-label">Maturity Date</label>
          <input id="fdrdMaturity" class="form-input" type="date" value="${existing?.maturityDate||''}"></div>
        <div><label class="form-label">Payout Type</label>
          <select id="fdrdPayout" class="form-input">
            <option value="cumulative" ${existing?.payout==='cumulative'?'selected':''}>Cumulative</option>
            <option value="monthly"    ${existing?.payout==='monthly'?'selected':''}>Monthly</option>
            <option value="quarterly"  ${existing?.payout==='quarterly'?'selected':''}>Quarterly</option>
          </select></div>
      </div>
      <div><label class="form-label">Notes</label>
        <input id="fdrdNotes" class="form-input" placeholder="Account number, nominee, etc." value="${existing?.notes||''}"></div>
      <button class="btn-submit" onclick="saveFDRD(${existing?.id||'null'})" style="margin-top:4px;">${isEdit?'Update':'Save'} Deposit</button>
    </div>`);

  // Auto-calculate maturity date from start + tenure
  setTimeout(() => {
    const startEl = document.getElementById('fdrdStart');
    const tenureEl = document.getElementById('fdrdTenure');
    const matEl = document.getElementById('fdrdMaturity');
    const calcMat = () => {
      const s = startEl?.value; const t = parseInt(tenureEl?.value);
      if (s && t) { const d = new Date(s); d.setMonth(d.getMonth() + t); matEl.value = d.toISOString().slice(0,10); }
    };
    startEl?.addEventListener('change', calcMat);
    tenureEl?.addEventListener('input', calcMat);
    if (!existing) calcMat();
  }, 80);
}

async function saveFDRD(id) {
  const item = {
    type:         document.getElementById('fdrdType')?.value,
    bank:         document.getElementById('fdrdBank')?.value?.trim(),
    amount:       parseFloat(document.getElementById('fdrdAmount')?.value) || 0,
    rate:         parseFloat(document.getElementById('fdrdRate')?.value) || 0,
    tenureMonths: parseInt(document.getElementById('fdrdTenure')?.value) || 12,
    startDate:    document.getElementById('fdrdStart')?.value,
    maturityDate: document.getElementById('fdrdMaturity')?.value,
    payout:       document.getElementById('fdrdPayout')?.value,
    notes:        document.getElementById('fdrdNotes')?.value?.trim()
  };
  if (!item.amount || !item.bank) { showToast('Fill bank and amount', 'error'); return; }
  if (id && id !== 'null') {
    item.id = id;
    await put('fd_rd', item);
    state.fd_rd = state.fd_rd.map(x => x.id === id ? { ...x, ...item } : x);
  } else {
    const saved = await put('fd_rd', item);
    item.id = saved;
    state.fd_rd.push(item);
  }
  autoBackup();
  closeSimpleModal();
  renderFDRDPage();
  showToast('Deposit saved!', 'success');
}

function editFDRD(id) { openFDRDModal(state.fd_rd.find(x => x.id === id)); }

async function deleteFDRD(id) {
  if (!confirm('Delete this deposit?')) return;
  await del('fd_rd', id);
  state.fd_rd = state.fd_rd.filter(x => x.id !== id);
  renderFDRDPage();
  showToast('Deleted', 'success');
}

/* ══════════════════════════════════════════════════════════════
   TRANSACTION TEMPLATES
══════════════════════════════════════════════════════════════ */
function renderTemplatesPage() {
  const el = document.getElementById('templatesContent');
  if (!el) return;
  const tpls = state.tx_templates || [];
  const defId = Number(state.settings?.defaultTemplateId || 0);

  el.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;flex-wrap:wrap;gap:8px;">
      <div style="font-size:13px;color:var(--text-3);">${tpls.length} template${tpls.length!==1?'s':''} · Tap to use instantly</div>
      <button class="btn-submit" style="padding:9px 20px;font-size:13px;" onclick="openTemplateModal()">+ New Template</button>
    </div>
    ${defId ? `<div style="font-size:12px;color:var(--gold);margin-bottom:12px;">⭐ Default template auto-fills the Add Transaction form on open</div>` : `<div style="font-size:12px;color:var(--text-3);margin-bottom:12px;">⭐ Set a default template to auto-fill the Add Transaction form when you open it</div>`}
    ${!tpls.length ? `<div style="text-align:center;padding:48px;color:var(--text-3);">
      <div style="font-size:40px;margin-bottom:12px;">📋</div>
      <div style="font-size:16px;font-weight:700;color:var(--text);margin-bottom:6px;">No templates yet</div>
      <div style="font-size:13px;">Save your frequent transactions as templates for one-tap entry.</div>
    </div>` : `
    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:10px;">
      ${tpls.map(t => {
        const typeCls  = t.type === 'in' ? 'income' : 'expense';
        const sign     = t.type === 'in' ? '+' : '−';
        const isDefTpl = Number(t.id) === defId;
        return `<div class="tpl-card${isDefTpl?' is-default':''}" onclick="useTemplate(${t.id})">
          <div class="tpl-card-top">
            <div class="tpl-icon ${typeCls}">${t.type==='in'?'📈':'💸'}</div>
            <div style="flex:1;min-width:0;">
              <div class="tpl-name" style="display:flex;align-items:center;gap:5px;">
                ${t.name}
                ${isDefTpl ? `<span class="tpl-default-badge">⭐ Default</span>` : ''}
              </div>
              <div class="tpl-meta">${t.category||'—'} · ${t.account||'—'}</div>
            </div>
            <div class="tpl-amount ${typeCls}">${sign}${fmtINR(t.amount)}</div>
          </div>
          ${t.note ? `<div class="tpl-note">${t.note}</div>` : ''}
          <div class="tpl-actions">
            <button onclick="event.stopPropagation();openTemplateModal(${t.id})" class="tpl-btn">✏️ Edit</button>
            <button onclick="event.stopPropagation();setDefaultTemplate(${t.id})" class="tpl-btn${isDefTpl?' default-btn':''}">${isDefTpl?'★ Default':'☆ Set Default'}</button>
            <button onclick="event.stopPropagation();deleteTemplate(${t.id})" class="tpl-btn" style="color:var(--rose);">🗑️ Delete</button>
          </div>
        </div>`;
      }).join('')}
    </div>`}`;
}

function openTemplateModal(id) {
  const ex = id ? state.tx_templates.find(t => t.id === id) : null;
  const cats = state.dropdowns?.categories || ['Food','Transport','Bills','Shopping','Other'];
  const accs = state.dropdowns?.accounts   || ['Cash','Bank'];
  showSimpleModal((ex ? '✏️ Edit' : '➕ New') + ' Template', `
    <div style="display:flex;flex-direction:column;gap:12px;padding:4px;">
      <div><label class="form-label">Template Name</label>
        <input id="tplName" class="form-input" placeholder="e.g. Monthly Rent" value="${ex?.name||''}"></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
        <div><label class="form-label">Type</label>
          <select id="tplType" class="form-input">
            <option value="out" ${ex?.type==='out'||!ex?'selected':''}>Expense</option>
            <option value="in"  ${ex?.type==='in'?'selected':''}>Income</option>
          </select></div>
        <div><label class="form-label">Amount (₹)</label>
          <input id="tplAmount" class="form-input" type="number" placeholder="0" value="${ex?.amount||''}"></div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
        <div><label class="form-label">Category</label>
          <select id="tplCategory" class="form-input">${cats.map(c=>`<option ${ex?.category===c?'selected':''}>${c}</option>`).join('')}</select></div>
        <div><label class="form-label">Account</label>
          <select id="tplAccount" class="form-input">${accs.map(a=>`<option ${ex?.account===a?'selected':''}>${a}</option>`).join('')}</select></div>
      </div>
      <div><label class="form-label">Default Note</label>
        <input id="tplNote" class="form-input" placeholder="Optional note" value="${ex?.note||''}"></div>
      <button class="btn-submit" onclick="saveTemplate(${ex?.id??'null'})" style="margin-top:4px;">${ex?'Update':'Save'} Template</button>
    </div>`);
}

async function saveTemplate(id) {
  const tpl = {
    name:     document.getElementById('tplName')?.value?.trim(),
    type:     document.getElementById('tplType')?.value,
    amount:   parseFloat(document.getElementById('tplAmount')?.value) || 0,
    category: document.getElementById('tplCategory')?.value,
    account:  document.getElementById('tplAccount')?.value,
    note:     document.getElementById('tplNote')?.value?.trim()
  };
  if (!tpl.name) { showToast('Enter a template name', 'error'); return; }
  try {
    if (id != null && id !== 'null') {
      tpl.id = id;
      await put('tx_templates', tpl);
      state.tx_templates = state.tx_templates.map(x => x.id === id ? { ...x, ...tpl } : x);
    } else {
      const sid = await put('tx_templates', tpl);
      tpl.id = sid;
      state.tx_templates.push(tpl);
    }
  } catch (e) {
    console.error('[saveTemplate]', e);
    showToast('Failed to save template', 'error');
    return;
  }
  autoBackup(); closeSimpleModal(); renderTemplatesPage();
  showToast('Template saved!', 'success');
}

function useTemplate(id) {
  const tpl = state.tx_templates.find(t => t.id === id);
  if (!tpl) return;
  openAddTransactionModal({ type: tpl.type, amount: tpl.amount, category: tpl.category, account: tpl.account, note: tpl.note });
}

function applyTplToForm(id) {
  // Normalize: IDs from onclick are numbers; IDB may return numbers too — force match
  const numId = Number(id);
  const tpl = (state.tx_templates || []).find(t => Number(t.id) === numId);
  if (!tpl) { showToast('Template not found', 'error'); return; }

  // type toggle
  document.querySelectorAll('#atxTypeToggle .atx-type-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.val === tpl.type);
  });
  const txTypeEl = document.getElementById('tx_type');
  if (txTypeEl) txTypeEl.value = tpl.type || 'out';

  // amount
  const amtEl = document.getElementById('tx_amount');
  if (amtEl) {
    amtEl.value = tpl.amount || '';
    amtEl.classList.remove('input-error');
    amtEl.dispatchEvent(new Event('input'));
  }

  // account
  const accEl = document.getElementById('tx_account');
  if (accEl && tpl.account) accEl.value = tpl.account;

  // category chips
  document.querySelectorAll('#atxCatGrid .atx-cat-chip').forEach(c => {
    const matches = c.dataset.cat === tpl.category;
    c.classList.toggle('active', matches);
  });
  const catEl = document.getElementById('tx_category');
  if (catEl) catEl.value = tpl.category || '';

  // note
  const noteEl = document.getElementById('tx_note');
  if (noteEl) noteEl.value = tpl.note || '';

  // reset the selector back to placeholder so user sees it was applied
  const selEl = document.getElementById('atxTplSelect');
  if (selEl) selEl.value = '';

  // focus amount for quick editing
  if (amtEl) amtEl.focus();

  showToast(`"${tpl.name}" applied`, 'success');
}

function editTemplate(id) { openTemplateModal(id); }

async function deleteTemplate(id) {
  if (!confirm('Delete this template?')) return;
  await del('tx_templates', id);
  state.tx_templates = state.tx_templates.filter(x => x.id !== id);
  // clear default if it was this template
  if (Number(state.settings?.defaultTemplateId) === Number(id)) {
    state.settings.defaultTemplateId = null;
    saveSettingsToStore();
  }
  renderTemplatesPage();
  showToast('Deleted', 'success');
}

function setDefaultTemplate(id) {
  const numId  = Number(id);
  const curDef = Number(state.settings?.defaultTemplateId || 0);
  // toggle off if clicking the current default
  const newDef = curDef === numId ? null : numId;
  state.settings = { ...(state.settings || {}), defaultTemplateId: newDef };
  saveSettingsToStore();
  renderTemplatesPage();
  const tpl = (state.tx_templates || []).find(t => Number(t.id) === numId);
  showToast(newDef ? `"${tpl?.name}" set as default template` : 'Default template cleared', 'success');
}

/* ══════════════════════════════════════════════════════════════
   MONTH vs MONTH COMPARISON
══════════════════════════════════════════════════════════════ */
let _mvm = { y0: new Date().getFullYear(), m0: new Date().getMonth() };

function renderMonthComparison() {
  const el = document.getElementById('monthCompContent');
  if (!el) return;

  const { y0, m0 } = _mvm;
  const months = [
    { year: y0, month: m0 },
    { year: m0 === 0 ? y0-1 : y0, month: m0 === 0 ? 11 : m0-1 },
    { year: m0 <= 1 ? y0-1 : y0, month: m0 <= 1 ? m0+10 : m0-2 }
  ];
  const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

  const getMonthData = ({year, month}) => {
    const key = `${year}-${String(month+1).padStart(2,'0')}`;
    const txs = state.transactions.filter(t => t.date?.startsWith(key));
    const income  = txs.filter(t=>t.type==='in').reduce((s,t)=>s+parseFloat(t.amount||0),0);
    const expense = txs.filter(t=>t.type!=='in').reduce((s,t)=>s+parseFloat(t.amount||0),0);
    const cats = {};
    txs.filter(t=>t.type!=='in').forEach(t => { cats[t.category||'Other'] = (cats[t.category||'Other']||0)+parseFloat(t.amount||0); });
    return { key, label: `${MON[month]} ${year}`, income, expense, net: income-expense, cats };
  };

  const data = months.map(getMonthData);
  const cur = data[0], prev = data[1], prev2 = data[2];

  // All categories across 3 months
  const allCats = [...new Set([...Object.keys(cur.cats), ...Object.keys(prev.cats), ...Object.keys(prev2.cats)])].sort();

  const delta = (a, b) => {
    if (!b) return '';
    const d = a - b;
    const pct = b > 0 ? Math.round((d/b)*100) : 0;
    const color = d > 0 ? 'var(--rose)' : 'var(--emerald)';
    return `<span style="font-size:10px;color:${color};font-weight:700;">${d>0?'▲':'▼'}${Math.abs(pct)}%</span>`;
  };

  el.innerHTML = `
    <!-- Month selector -->
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:16px;flex-wrap:wrap;">
      <button class="cfc-nav-btn" onclick="_mvm.m0=${m0===0?11:m0-1};_mvm.y0=${m0===0?y0-1:y0};renderMonthComparison()">‹</button>
      <span style="font-size:15px;font-weight:700;color:var(--text);">Comparing from <em>${cur.label}</em></span>
      <button class="cfc-nav-btn" onclick="_mvm.m0=${m0===11?0:m0+1};_mvm.y0=${m0===11?y0+1:y0};renderMonthComparison()" ${`${y0}-${String(m0+1).padStart(2,'0')}` >= new Date().toISOString().slice(0,7) ? 'disabled style="opacity:0.3"':''}>›</button>
    </div>

    <!-- Summary cards -->
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:16px;">
      ${data.map((d,i) => `<div style="background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:12px;${i===0?'border-color:var(--teal);':''}">
        <div style="font-size:11px;font-weight:700;color:${i===0?'var(--teal)':'var(--text-3)'};margin-bottom:6px;">${d.label}${i===0?' (Current)':''}</div>
        <div style="font-size:11px;color:var(--emerald);font-family:var(--font-m);">+${fmtINR(d.income)}</div>
        <div style="font-size:11px;color:var(--rose);font-family:var(--font-m);">−${fmtINR(d.expense)}</div>
        <div style="font-size:13px;font-weight:700;color:${d.net>=0?'var(--teal)':'var(--rose)'};margin-top:4px;font-family:var(--font-m);">${d.net>=0?'+':''}${fmtINR(d.net)}</div>
      </div>`).join('')}
    </div>

    <!-- Category table -->
    <div style="background:var(--surface);border:1px solid var(--border);border-radius:14px;overflow:hidden;">
      <div style="overflow-x:auto;">
        <table style="width:100%;border-collapse:collapse;font-size:12px;">
          <thead>
            <tr style="background:var(--bg3);">
              <th style="padding:10px 12px;text-align:left;color:var(--text-3);font-weight:700;">Category</th>
              ${data.map((d,i) => `<th style="padding:10px 12px;text-align:right;color:${i===0?'var(--teal)':'var(--text-3)'};font-weight:700;">${d.label}</th>`).join('')}
              <th style="padding:10px 12px;text-align:right;color:var(--text-3);font-weight:700;">vs Last</th>
            </tr>
          </thead>
          <tbody>
            ${allCats.map((cat,i) => `
              <tr style="border-top:1px solid var(--border);background:${i%2?'rgba(255,255,255,0.01)':'transparent'}">
                <td style="padding:8px 12px;color:var(--text-2);font-weight:600;">${cat}</td>
                ${data.map(d => `<td style="padding:8px 12px;text-align:right;font-family:var(--font-m);color:${d.cats[cat]>0?'var(--rose)':'var(--text-3)'};">${d.cats[cat]?fmtINR(d.cats[cat]):'—'}</td>`).join('')}
                <td style="padding:8px 12px;text-align:right;">${delta(cur.cats[cat]||0, prev.cats[cat]||0)}</td>
              </tr>`).join('')}
            <tr style="border-top:2px solid var(--border);background:var(--bg3);font-weight:700;">
              <td style="padding:10px 12px;color:var(--text);">Total Expense</td>
              ${data.map(d => `<td style="padding:10px 12px;text-align:right;font-family:var(--font-m);color:var(--rose);">${fmtINR(d.expense)}</td>`).join('')}
              <td style="padding:10px 12px;text-align:right;">${delta(cur.expense, prev.expense)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>`;
}

/* ══════════════════════════════════════════════════════════════
   EMERGENCY FUND TRACKER
══════════════════════════════════════════════════════════════ */
function renderEmergencyFund() {
  const el = document.getElementById('emergencyFundContent');
  if (!el) return;

  const efKey = `lm_u_${window.LM_Auth?.getCurrentUserId?.()||'default'}_ef`;
  const ef = JSON.parse(localStorage.getItem(efKey) || '{"target_months":6,"saved":0}');

  const last3Months = [0,1,2].map(i => {
    const d = new Date(); d.setMonth(d.getMonth() - i);
    const key = d.toISOString().slice(0,7);
    return state.transactions.filter(t => t.type !== 'in' && t.date?.startsWith(key))
      .reduce((s,t) => s + parseFloat(t.amount||0), 0);
  });
  const avgMonthlyExpense = last3Months.reduce((a,b)=>a+b,0) / 3;
  const target = avgMonthlyExpense * ef.target_months;
  const saved  = parseFloat(ef.saved || 0);
  const pct    = target > 0 ? Math.min(100, Math.round((saved / target) * 100)) : 0;
  const monthsCovered = avgMonthlyExpense > 0 ? (saved / avgMonthlyExpense).toFixed(1) : '∞';

  const ringSize = 140;
  const r = 54, cx = 70, cy = 70;
  const circumference = 2 * Math.PI * r;
  const dash = (pct / 100) * circumference;

  el.innerHTML = `
    <!-- SVG progress ring -->
    <div style="display:flex;flex-direction:column;align-items:center;margin-bottom:20px;">
      <svg width="${ringSize}" height="${ringSize}" style="transform:rotate(-90deg);">
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--bg3)" stroke-width="12"/>
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="none"
          stroke="${pct>=100?'var(--emerald)':pct>=50?'var(--teal)':'var(--gold)'}"
          stroke-width="12" stroke-linecap="round"
          stroke-dasharray="${dash} ${circumference}"
          style="transition:stroke-dasharray 1s cubic-bezier(.4,0,.2,1);"/>
      </svg>
      <div style="margin-top:-${ringSize/2+16}px;text-align:center;position:relative;z-index:1;">
        <div style="font-size:26px;font-weight:800;font-family:var(--font-m);color:var(--text);">${pct}%</div>
        <div style="font-size:11px;color:var(--text-3);font-weight:700;">FUNDED</div>
      </div>
      <div style="height:${ringSize/2+4}px;"></div>
    </div>

    <!-- Stats -->
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:16px;">
      <div class="fdrd-stat"><div class="fdrd-stat-val" style="color:var(--teal)">${fmtINR(Math.round(saved))}</div><div class="fdrd-stat-lbl">Saved</div></div>
      <div class="fdrd-stat"><div class="fdrd-stat-val" style="color:var(--gold)">${fmtINR(Math.round(target))}</div><div class="fdrd-stat-lbl">${ef.target_months}M Target</div></div>
      <div class="fdrd-stat"><div class="fdrd-stat-val" style="color:var(--emerald)">${monthsCovered}</div><div class="fdrd-stat-lbl">Months Covered</div></div>
    </div>

    <!-- Settings -->
    <div style="background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:16px;">
      <div style="font-size:13px;font-weight:700;color:var(--text);margin-bottom:12px;">Emergency Fund Settings</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">
        <div><label class="form-label">Target (months of expenses)</label>
          <select id="efMonths" class="form-input" onchange="saveEFSettings()">
            ${[3,6,9,12].map(m=>`<option value="${m}" ${ef.target_months==m?'selected':''}>${m} months</option>`).join('')}
          </select></div>
        <div><label class="form-label">Amount Saved (₹)</label>
          <input id="efSaved" class="form-input" type="number" value="${saved}" onchange="saveEFSettings()" placeholder="0"></div>
      </div>
      <div style="font-size:12px;color:var(--text-3);line-height:1.6;">
        Avg monthly expense (last 3 months): <strong style="color:var(--text)">${fmtINR(Math.round(avgMonthlyExpense))}</strong><br>
        Remaining to goal: <strong style="color:${target-saved>0?'var(--rose)':'var(--emerald)'}">
          ${target-saved > 0 ? fmtINR(Math.round(target-saved)) : '🎉 Goal reached!'}
        </strong>
      </div>
    </div>`;
}

function saveEFSettings() {
  const efKey = `lm_u_${window.LM_Auth?.getCurrentUserId?.()||'default'}_ef`;
  const ef = {
    target_months: parseInt(document.getElementById('efMonths')?.value || 6),
    saved: parseFloat(document.getElementById('efSaved')?.value || 0)
  };
  localStorage.setItem(efKey, JSON.stringify(ef));
  renderEmergencyFund();
}

/* ══════════════════════════════════════════════════════════════
   WEALTH & GOALS EXTRAS — Milestones, Gold, Loan vs Invest, Retirement
══════════════════════════════════════════════════════════════ */
const NW_MILESTONES = [
  { label: '₹1 Lakh',   value: 100000,    icon: '🥉' },
  { label: '₹5 Lakh',   value: 500000,    icon: '🥈' },
  { label: '₹10 Lakh',  value: 1000000,   icon: '🥇' },
  { label: '₹25 Lakh',  value: 2500000,   icon: '💎' },
  { label: '₹50 Lakh',  value: 5000000,   icon: '🏆' },
  { label: '₹1 Crore',  value: 10000000,  icon: '🚀' },
  { label: '₹5 Crore',  value: 50000000,  icon: '⭐' },
];

function renderWealthGoalsPage() {
  const el = document.getElementById('wealthGoalsContent');
  if (!el) return;

  const totalAssets = (state.investments||[]).filter(i => {
    if (typeof window !== 'undefined' && typeof window.LM_isClosedOrMatured === 'function') {
      return !window.LM_isClosedOrMatured(i);
    }
    if (typeof isAssetClosedOrMatured === 'function') return !isAssetClosedOrMatured(i);
    return true;
  }).reduce((s,i) => {
    const val = typeof getAssetCurrentValue === 'function' ? getAssetCurrentValue(i) : parseFloat(i.currentValue||i.amount||0);
    return s + (val || 0);
  }, 0);
  const totalLoans  = (state.loans||[]).reduce((s,l) => s + parseFloat(l.amount||0), 0);
  const netWorth    = totalAssets - totalLoans;

  // Gold tracker
  const gKey = `lm_u_${window.LM_Auth?.getCurrentUserId?.()||'default'}_gold`;
  const liveGoldRate = parseFloat(localStorage.getItem('lm_live_gold_rate') || '13141');
  const goldData = JSON.parse(localStorage.getItem(gKey) || JSON.stringify({ grams: 0, price: liveGoldRate }));
  if (!goldData.price || goldData.price < 5000) {
    goldData.price = liveGoldRate;
  }

  el.innerHTML = `
    <!-- Net Worth Milestones -->
    <div class="wg-section">
      <div class="wg-section-title">🏆 Net Worth Milestones</div>
      <div style="font-size:13px;color:var(--text-3);margin-bottom:12px;">Current Net Worth: <strong style="color:var(--text);font-family:var(--font-m);">${fmtINR(Math.round(netWorth))}</strong></div>
      <div style="display:flex;flex-direction:column;gap:8px;">
        ${NW_MILESTONES.map(m => {
          const achieved = netWorth >= m.value;
          const pct = Math.min(100, Math.round((netWorth / m.value) * 100));
          return `<div style="display:flex;align-items:center;gap:10px;padding:10px 12px;background:${achieved?'rgba(52,211,153,0.08)':'var(--surface)'};border:1px solid ${achieved?'rgba(52,211,153,0.3)':'var(--border)'};border-radius:10px;">
            <span style="font-size:22px;">${m.icon}</span>
            <div style="flex:1;">
              <div style="display:flex;justify-content:space-between;margin-bottom:4px;">
                <span style="font-size:13px;font-weight:600;color:${achieved?'var(--emerald)':'var(--text)'};">${m.label}</span>
                <span style="font-size:11px;color:${achieved?'var(--emerald)':'var(--text-3)'};">${achieved?'✅ Achieved!':pct+'%'}</span>
              </div>
              <div style="height:4px;background:var(--bg3);border-radius:99px;"><div style="height:100%;width:${pct}%;background:${achieved?'var(--emerald)':'var(--teal)'};border-radius:99px;transition:width 0.8s;"></div></div>
            </div>
          </div>`;
        }).join('')}
      </div>
    </div>

    <!-- Gold Tracker -->
    <div class="wg-section">
      <div class="wg-section-title">🪙 Gold Tracker</div>
      <div style="grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;display:grid;">
        <div><label class="form-label">Gold Held (grams)</label>
          <input id="goldGrams" class="form-input" type="number" step="0.1" value="${goldData.grams}" placeholder="0" onchange="updateGold()"></div>
        <div><label class="form-label">Price per gram (₹)</label>
          <input id="goldPrice" class="form-input" type="number" value="${goldData.price}" placeholder="${liveGoldRate}" onchange="updateGold()"></div>
      </div>
      <div id="goldResult" style="background:rgba(251,191,36,0.08);border:1px solid rgba(251,191,36,0.2);border-radius:10px;padding:12px;text-align:center;">
        <div style="font-size:22px;font-weight:800;font-family:var(--font-m);color:var(--gold);">${fmtINR(Math.round(goldData.grams * goldData.price))}</div>
        <div style="font-size:11px;color:var(--text-3);">Current Gold Value (${goldData.grams}g × ₹${goldData.price}/g)</div>
      </div>
    </div>

    <!-- Loan vs Invest Calculator -->
    <div class="wg-section">
      <div class="wg-section-title">⚖️ Loan vs Invest Calculator</div>
      <div style="font-size:12px;color:var(--text-3);margin-bottom:12px;">Should you prepay your loan or invest that amount?</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">
        <div><label class="form-label">Loan Interest Rate (% p.a.)</label>
          <input id="lviLoanRate" class="form-input" type="number" step="0.1" placeholder="8.5" oninput="calcLoanVsInvest()"></div>
        <div><label class="form-label">Expected Investment Return (% p.a.)</label>
          <input id="lviInvReturn" class="form-input" type="number" step="0.1" placeholder="12" oninput="calcLoanVsInvest()"></div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">
        <div><label class="form-label">Amount to Deploy (₹)</label>
          <input id="lviAmount" class="form-input" type="number" placeholder="50000" oninput="calcLoanVsInvest()"></div>
        <div><label class="form-label">Horizon (years)</label>
          <input id="lviYears" class="form-input" type="number" placeholder="5" oninput="calcLoanVsInvest()"></div>
      </div>
      <div id="lviResult"></div>
    </div>

    <!-- Retirement Calculator -->
    <div class="wg-section">
      <div class="wg-section-title">🏖️ Retirement Calculator</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">
        <div><label class="form-label">Current Age</label>
          <input id="retAge" class="form-input" type="number" placeholder="30" oninput="calcRetirement()"></div>
        <div><label class="form-label">Retirement Age</label>
          <input id="retRetAge" class="form-input" type="number" placeholder="60" oninput="calcRetirement()"></div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">
        <div><label class="form-label">Monthly Savings (₹)</label>
          <input id="retSaving" class="form-input" type="number" placeholder="20000" oninput="calcRetirement()"></div>
        <div><label class="form-label">Expected Return (% p.a.)</label>
          <input id="retReturn" class="form-input" type="number" step="0.1" placeholder="12" oninput="calcRetirement()"></div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">
        <div><label class="form-label">Monthly Expense in Retirement (₹)</label>
          <input id="retExpense" class="form-input" type="number" placeholder="50000" oninput="calcRetirement()"></div>
        <div><label class="form-label">Inflation Rate (% p.a.)</label>
          <input id="retInflation" class="form-input" type="number" step="0.1" placeholder="6" oninput="calcRetirement()"></div>
      </div>
      <div id="retResult"></div>
    </div>`;
}

function updateGold() {
  const grams = parseFloat(document.getElementById('goldGrams')?.value || 0);
  const liveGoldRate = parseFloat(localStorage.getItem('lm_live_gold_rate') || '13141');
  const price  = parseFloat(document.getElementById('goldPrice')?.value || liveGoldRate);
  const gKey   = `lm_u_${window.LM_Auth?.getCurrentUserId?.()||'default'}_gold`;
  localStorage.setItem(gKey, JSON.stringify({ grams, price }));
  const res = document.getElementById('goldResult');
  if (res) {
    res.innerHTML = `<div style="font-size:22px;font-weight:800;font-family:var(--font-m);color:var(--gold);">${fmtINR(Math.round(grams*price))}</div>
      <div style="font-size:11px;color:var(--text-3);">Current Gold Value (${grams}g × ₹${price}/g)</div>`;
  }
}

function calcLoanVsInvest() {
  const lRate  = parseFloat(document.getElementById('lviLoanRate')?.value) / 100;
  const iRate  = parseFloat(document.getElementById('lviInvReturn')?.value) / 100;
  const amt    = parseFloat(document.getElementById('lviAmount')?.value);
  const years  = parseFloat(document.getElementById('lviYears')?.value);
  const res    = document.getElementById('lviResult');
  if (!res || !lRate || !iRate || !amt || !years) { if(res) res.innerHTML=''; return; }

  const interestSaved = amt * lRate * years; // simplified linear interest saved
  const investGain    = amt * (Math.pow(1 + iRate, years) - 1);
  const winner = investGain > interestSaved ? 'invest' : 'prepay';
  const advantage = Math.abs(investGain - interestSaved);

  res.innerHTML = `<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:4px;">
    <div style="background:rgba(251,113,133,0.08);border:1px solid rgba(251,113,133,0.2);border-radius:10px;padding:12px;text-align:center;">
      <div style="font-size:11px;font-weight:700;color:var(--text-3);margin-bottom:4px;">PREPAY LOAN</div>
      <div style="font-size:18px;font-weight:800;color:var(--rose);font-family:var(--font-m);">${fmtINR(Math.round(interestSaved))}</div>
      <div style="font-size:10px;color:var(--text-3);">Interest saved</div>
    </div>
    <div style="background:rgba(52,211,153,0.08);border:1px solid rgba(52,211,153,0.2);border-radius:10px;padding:12px;text-align:center;">
      <div style="font-size:11px;font-weight:700;color:var(--text-3);margin-bottom:4px;">INVEST</div>
      <div style="font-size:18px;font-weight:800;color:var(--emerald);font-family:var(--font-m);">${fmtINR(Math.round(investGain))}</div>
      <div style="font-size:10px;color:var(--text-3);">Investment gain</div>
    </div>
  </div>
  <div style="margin-top:10px;padding:10px 14px;background:${winner==='invest'?'rgba(52,211,153,0.08)':'rgba(96,165,250,0.08)'};border-radius:10px;border:1px solid ${winner==='invest'?'rgba(52,211,153,0.2)':'rgba(96,165,250,0.2)'};font-size:13px;font-weight:700;color:${winner==='invest'?'var(--emerald)':'var(--blue)'};">
    💡 ${winner==='invest'?'Investing wins':'Prepaying wins'} by ${fmtINR(Math.round(advantage))} over ${years} years.
  </div>`;
}

function calcRetirement() {
  const age     = parseInt(document.getElementById('retAge')?.value);
  const retAge  = parseInt(document.getElementById('retRetAge')?.value);
  const saving  = parseFloat(document.getElementById('retSaving')?.value);
  const ret     = parseFloat(document.getElementById('retReturn')?.value) / 100 / 12;
  const expense = parseFloat(document.getElementById('retExpense')?.value);
  const infl    = parseFloat(document.getElementById('retInflation')?.value) / 100;
  const res     = document.getElementById('retResult');
  if (!res || !age || !retAge || !saving || !ret || !expense) { if(res) res.innerHTML=''; return; }

  const years = retAge - age;
  const months = years * 12;
  // Future value of monthly savings
  const corpus = saving * (Math.pow(1 + ret, months) - 1) / ret;
  // Corpus needed (25x annual expense adjusted for inflation — 4% SWR)
  const futureExpense = expense * Math.pow(1 + infl, years);
  const corpusNeeded  = futureExpense * 12 * 25;
  const shortfall     = corpusNeeded - corpus;
  const extraNeeded   = shortfall > 0 && months > 0
    ? Math.round(shortfall * ret / (Math.pow(1 + ret, months) - 1))
    : 0;

  res.innerHTML = `<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:12px;">
    <div class="fdrd-stat"><div class="fdrd-stat-val" style="color:var(--teal)">${fmtINR(Math.round(corpus))}</div><div class="fdrd-stat-lbl">Projected Corpus</div></div>
    <div class="fdrd-stat"><div class="fdrd-stat-val" style="color:var(--violet)">${fmtINR(Math.round(corpusNeeded))}</div><div class="fdrd-stat-lbl">Corpus Needed</div></div>
    <div class="fdrd-stat"><div class="fdrd-stat-val" style="color:var(--gold)">${fmtINR(Math.round(futureExpense))}</div><div class="fdrd-stat-lbl">Monthly Expense at ${retAge}</div></div>
    <div class="fdrd-stat"><div class="fdrd-stat-val" style="color:${shortfall<=0?'var(--emerald)':'var(--rose)'};">${shortfall<=0?'🎉 On Track!':fmtINR(extraNeeded)+'/mo more'}</div><div class="fdrd-stat-lbl">${shortfall<=0?'':'Extra Needed'}</div></div>
  </div>`;
}

/* ══════════════════════════════════════════════════════════════
   CUSTOM DASHBOARD — widget visibility toggle
══════════════════════════════════════════════════════════════ */
const DASHBOARD_WIDGETS = [
  { id: 'dashHeroCard',                label: 'Hero Balance & Net Worth',    icon: '👑' },
  { id: 'dashQuickActionsWrap',        label: 'Desktop Hero Shortcuts',      icon: '⚡' },
  { id: 'lmHomeMobileSearchStrip',     label: 'Search & Voice Entry Bar',    icon: '🔍' },
  { id: 'dashDailyQuoteWrap',          label: 'Daily Financial Wisdom Quote',icon: '💡' },
  { id: 'dashAttentionSection',        label: 'Needs Attention & Card Pulse',icon: '🔔' },
  { id: 'dashRecentActivitySection',   label: 'Recent Transactions',         icon: '📝' },
  { id: 'dashFlowCard',                label: 'Money Flow & Charts Hub',     icon: '📈' },
  { id: 'dashHealthGoalsCard',         label: 'Health, Budgets & Goals',     icon: '🎯' },
  { id: 'dashAccountSummariesSection', label: 'Your Accounts Strip',         icon: '💼' },
  { id: 'dashWealthLoanSnapshot',      label: 'Portfolio Mix & Loans',       icon: '💎' },
  { id: 'dashEcoFooter',               label: 'Quick Module Pills',          icon: '🧭' }
];

function openDashboardCustomizer() {
  const cfg = state.dashboard_config?.widgets || {};
  const listHtml = `
    <div style="display:flex;flex-direction:column;gap:8px;">
      ${DASHBOARD_WIDGETS.map(w => {
        const visible = cfg[w.id] !== false;
        return `<label class="lm-tool-card-muted" style="display:flex;align-items:center;gap:12px;cursor:pointer;">
          <span style="font-size:20px;">${w.icon}</span>
          <span style="flex:1;font-size:13.5px;font-weight:700;color:var(--text);">${w.label}</span>
          <input type="checkbox" id="dw_${w.id}" ${visible?'checked':''} onchange="toggleDashWidget('${w.id}',this.checked)"
            style="width:18px;height:18px;accent-color:var(--lm-cobalt,#0f5ce8);cursor:pointer;">
        </label>`;
      }).join('')}
    </div>`;

  const host = document.getElementById('customizeDashboardPageContent');
  if (host && typeof window.LM_mountToolPage === 'function') {
    window.LM_mountToolPage('customize-dashboard', host, `
      <div class="lm-tool-page-wrap">
        <div class="lm-tool-top-head">
          <div>
            <h2 class="lm-tool-title">🎛️ Customize Dashboard</h2>
            <p class="lm-tool-sub">Toggle dashboard widgets on or off. Changes apply immediately.</p>
          </div>
          <button type="button" class="lm-tool-btn-primary" onclick="showPage('dashboard')">View Home</button>
        </div>
        ${listHtml}
      </div>
    `, { title: 'Customize Dashboard', sub: 'Home layout', subpage: true });
    return;
  }

  showSimpleModal('🎛️ Customize Dashboard', `
    <div style="display:flex;flex-direction:column;gap:6px;padding:4px;">
      <div style="font-size:12px;color:var(--text-3);margin-bottom:6px;">Toggle widgets on or off. Changes take effect immediately.</div>
      ${listHtml}
    </div>`);
}

async function toggleDashWidget(id, visible) {
  if (!state.dashboard_config) state.dashboard_config = { id: 'main', widgets: {} };
  if (!state.dashboard_config.widgets) state.dashboard_config.widgets = {};
  state.dashboard_config.widgets[id] = visible;
  await put('dashboard_config', state.dashboard_config);
  applyDashboardConfig();
}

function applyDashboardConfig() {
  const cfg = state.dashboard_config?.widgets || {};
  DASHBOARD_WIDGETS.forEach(w => {
    const el = document.getElementById(w.id) || document.querySelector(`.${w.id}`);
    if (!el) return;
    const visible = cfg[w.id] !== false;
    let target;
    if (['kpiCards', 'dashHeroCard', 'dashQuickActionsWrap', 'dashDailyQuoteWrap', 'dashAttentionSection', 'dashRecentActivitySection', 'dashFlowCard', 'dashHealthGoalsCard', 'dashAccountSummariesSection', 'dashWealthLoanSnapshot', 'dashEcoFooter', 'lmHomeMobileSearchStrip'].includes(w.id)) {
      target = el;
    } else if (w.id === 'recentList') {
      target = el.closest('#recentTxSection') || el;
    } else {
      target = el.closest('.fade-up') || el.closest('.card') || el;
    }
    // Strict Guard: NEVER mutate page containers or document.body
    if (target && target.id && target.id.startsWith('page-')) {
      target = el; // Fall back to element itself if closest section resolved to page container
    }
    if (target && target !== document.body && !target.id?.startsWith('page-')) {
      target.style.display = visible ? '' : 'none';
    }
  });
  try { window.LM_DashboardUpgrade?.applyViewFilter(); } catch(e) {}
}

/* ══════════════════════════════════════════════════════════════
   FINTECH ANIMATIONS & MOTION ENGINE SUITE
   ══════════════════════════════════════════════════════════════ */

/**
 * 1. Smooth Spring Number Counting / Odometer Animation
 */
window.LM_animateValue = function(element, startVal, endVal, duration = 800, isCurrency = true, prefix = '') {
  if (!element) return;
  if (element._lmAnimRafId && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(element._lmAnimRafId);
    element._lmAnimRafId = 0;
  }
  const start = Number(startVal) || 0;
  const end = Number(endVal) || 0;
  if (start === end) {
    element.textContent = isCurrency ? fmtINR(end) : (prefix + end.toLocaleString('en-IN'));
    return;
  }

  const startTime = performance.now();
  element.classList.add('kpi-animating');

  function update(currentTime) {
    const elapsed = currentTime - startTime;
    const progress = Math.min(elapsed / duration, 1);

    // Ease-out cubic formula
    const easeOut = 1 - Math.pow(1 - progress, 3);
    const current = start + (end - start) * easeOut;

    element.textContent = isCurrency ? fmtINR(Math.round(current)) : (prefix + Math.round(current).toLocaleString('en-IN'));

    if (progress < 1) {
      element._lmAnimRafId = requestAnimationFrame(update);
    } else {
      element._lmAnimRafId = 0;
      element.textContent = isCurrency ? fmtINR(end) : (prefix + end.toLocaleString('en-IN'));
      setTimeout(() => element.classList.remove('kpi-animating'), 300);

      // Flash green or red based on delta
      if (end > start) {
        window.LM_flashPrice(element, true);
      } else if (end < start) {
        window.LM_flashPrice(element, false);
      }
    }
  }

  element._lmAnimRafId = requestAnimationFrame(update);
};

/**
 * 2. Real-Time Price Highlight Flasher
 */
window.LM_flashPrice = function(element, isPositive) {
  if (!element) return;
  const cls = isPositive ? 'price-tick-up' : 'price-tick-down';
  element.classList.remove('price-tick-up', 'price-tick-down');
  void element.offsetWidth; // Trigger DOM reflow
  element.classList.add(cls);
  setTimeout(() => element.classList.remove(cls), 1300);
};

/**
 * 3. Lightweight Canvas Confetti / Fireworks Particle Emitter
 */
window.LM_triggerConfetti = function(originX, originY) {
  try {
    let canvas = document.getElementById('lm-confetti-canvas');
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.id = 'lm-confetti-canvas';
      document.body.appendChild(canvas);
    }
    const ctx = canvas.getContext('2d');
    const width = (canvas.width = window.innerWidth);
    const height = (canvas.height = window.innerHeight);

    const x = originX !== undefined ? originX : width / 2;
    const y = originY !== undefined ? originY : height / 3;

    const colors = ['#00d4b4', '#10b981', '#00f0ff', '#8b5cf6', '#f59e0b', '#ec4899'];
    const particles = [];
    const count = 75;

    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5);
      const speed = Math.random() * 8 + 4;
      particles.push({
        x: x,
        y: y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 3,
        size: Math.random() * 7 + 4,
        color: colors[Math.floor(Math.random() * colors.length)],
        rotation: Math.random() * 360,
        rotSpeed: (Math.random() - 0.5) * 12,
        opacity: 1,
        gravity: 0.22,
        drag: 0.96
      });
    }

    let animId;
    function renderParticles() {
      ctx.clearRect(0, 0, width, height);
      let alive = false;

      particles.forEach(p => {
        p.vx *= p.drag;
        p.vy = p.vy * p.drag + p.gravity;
        p.x += p.vx;
        p.y += p.vy;
        p.rotation += p.rotSpeed;
        p.opacity -= 0.014;

        if (p.opacity > 0) {
          alive = true;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate((p.rotation * Math.PI) / 180);
          ctx.globalAlpha = Math.max(0, p.opacity);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
          ctx.restore();
        }
      });

      if (alive) {
        animId = requestAnimationFrame(renderParticles);
      } else {
        cancelAnimationFrame(animId);
        ctx.clearRect(0, 0, width, height);
      }
    }

    renderParticles();
  } catch (err) {
    console.warn('Confetti error:', err);
  }
};

/**
 * 4. Credit Cards 3D Interactive Cursor-Tracking Physics & Holographic Glare
 */
window.LM_attachCardPhysics = function() {
  const cards = document.querySelectorAll('.cc-card-art, .cc-flipper-target');
  cards.forEach(card => {
    if (card._hasPhysicsAttached) return;
    card._hasPhysicsAttached = true;

    function applyTilt(clientX, clientY) {
      const rect = card.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      
      const centerX = rect.width / 2;
      const centerY = rect.height / 2;
      
      const rotateX = ((y - centerY) / centerY) * -12;
      let rotateY = ((x - centerX) / centerX) * 14;

      const isFlipped = card.closest('.cc-flip-container')?.classList.contains('flipped') || card.classList.contains('is-flipped');
      if (isFlipped) {
        rotateY += 180;
      }

      card.style.transform = `perspective(1200px) rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg) scale3d(1.025, 1.025, 1.025)`;
      card.style.setProperty('--glare-x', `${(x / rect.width) * 100}%`);
      card.style.setProperty('--glare-y', `${(y / rect.height) * 100}%`);
      card.style.setProperty('--glare-opacity', '0.55');
    }

    function resetTilt() {
      const isFlipped = card.closest('.cc-flip-container')?.classList.contains('flipped') || card.classList.contains('is-flipped');
      card.style.transform = isFlipped ? 'perspective(1200px) rotateX(0deg) rotateY(180deg) scale3d(1, 1, 1)' : 'perspective(1200px) rotateX(0deg) rotateY(0deg) scale3d(1, 1, 1)';
      card.style.setProperty('--glare-opacity', '0');
    }

    // Pointer / Mouse events
    card.addEventListener('mousemove', e => {
      applyTilt(e.clientX, e.clientY);
    });

    card.addEventListener('mouseleave', () => {
      resetTilt();
    });

    // Touch events for mobile tactile sensation
    card.addEventListener('touchmove', e => {
      if (e.touches && e.touches[0]) {
        applyTilt(e.touches[0].clientX, e.touches[0].clientY);
      }
    }, { passive: true });

    card.addEventListener('touchend', () => {
      resetTilt();
    }, { passive: true });

    card.addEventListener('touchcancel', () => {
      resetTilt();
    }, { passive: true });
  });
};

/**
 * 5. Mobile Bottom Sheet Gesture Drag-to-Dismiss Physics
 */
window.LM_initBottomSheetGestures = function() {
  document.addEventListener('touchstart', e => {
    if (window.innerWidth > 768) return;
    if (e.target && e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
    const modalBox = e.target.closest('.modal-box, .modal-content, .bnav-sheet');
    if (!modalBox) return;

    function _hasScrolledAncestor() {
      let node = e.target;
      while (node && node !== document.body) {
        if (node.scrollTop > 1) return true;
        if (node === modalBox) break;
        node = node.parentElement;
      }
      return modalBox.scrollTop > 1;
    }

    if (_hasScrolledAncestor()) return;

    let startY = e.touches[0].clientY;
    let currentY = startY;
    let isDragging = false;

    function onTouchMove(moveEvent) {
      currentY = moveEvent.touches[0].clientY;
      const deltaY = currentY - startY;

      if (deltaY > 14 && !_hasScrolledAncestor()) {
        isDragging = true;
        modalBox.closest('.modal, .modal-overlay')?.classList.add('bottom-sheet-dragging');
        modalBox.style.transform = `translateY(${deltaY}px)`;
        modalBox.style.opacity = `${Math.max(0.4, 1 - deltaY / 400)}`;
      }
    }

    function onTouchEnd() {
      document.removeEventListener('touchmove', onTouchMove);
      document.removeEventListener('touchend', onTouchEnd);

      const deltaY = currentY - startY;
      modalBox.closest('.modal, .modal-overlay')?.classList.remove('bottom-sheet-dragging');
      modalBox.style.transform = '';
      modalBox.style.opacity = '';

      if (isDragging && deltaY > 120) {
        // Dismiss modal
        const closeBtn = modalBox.querySelector('.modal-close, button[onclick*="closeModal"], button[onclick*="hideModal"]');
        if (closeBtn) closeBtn.click();
        else {
          const overlay = modalBox.closest('.modal, .modal-overlay');
          if (overlay) {
            overlay.classList.remove('open', 'show');
            overlay.style.display = 'none';
          }
        }
      }
    }

    document.addEventListener('touchmove', onTouchMove, { passive: true });
    document.addEventListener('touchend', onTouchEnd);
  }, { passive: true });
};

/**
 * 6. Command Palette Gliding Highlight
 */
window.LM_initPaletteGlidingCursor = function() {
  const palette = document.querySelector('#cmdPalette, #quickSearchModal, .cmd-palette-box');
  if (!palette) return;

  let glidingHighlight = palette.querySelector('.palette-gliding-highlight');
  if (!glidingHighlight) {
    glidingHighlight = document.createElement('div');
    glidingHighlight.className = 'palette-gliding-highlight';
    glidingHighlight.style.opacity = '0';
    const listContainer = palette.querySelector('.cmd-palette-list, #quickSearchResults');
    if (listContainer) {
      listContainer.style.position = 'relative';
      listContainer.insertBefore(glidingHighlight, listContainer.firstChild);
    }
  }

  palette.addEventListener('mouseover', e => {
    const item = e.target.closest('.cmd-item, .search-result-item');
    if (item && glidingHighlight) {
      glidingHighlight.style.top = `${item.offsetTop}px`;
      glidingHighlight.style.height = `${item.offsetHeight}px`;
      glidingHighlight.style.opacity = '1';
    }
  });

  palette.addEventListener('mouseleave', () => {
    if (glidingHighlight) glidingHighlight.style.opacity = '0';
  });
};

// Initialize mobile gestures & card physics on DOM Ready
document.addEventListener('DOMContentLoaded', () => {
  window.LM_initBottomSheetGestures?.();
});

/**
 * 7. Global Bottom Nav Helper (Non-blocking lightweight controls)
 */
window.LM_hideBottomNav = function() {
  const bnav = document.getElementById('bottomNav');
  if (bnav) bnav.style.display = 'none';
};

window.LM_showBottomNav = function() {
  const bnav = document.getElementById('bottomNav');
  if (bnav) bnav.style.display = '';
};

window.LM_syncModalState = function() {};
window.LM_initModalObserver = function() {};

// Global Financial Helpers
if (typeof window !== 'undefined') {
  window.fmtINR = fmtINR;
  window.calculateKPIs = calculateKPIs;
  window.calcGrowthRate = calcGrowthRate;
  window.filterByRange = filterByRange;
  window.calcXIRR = calcXIRR;
  window.getPortfolioXIRR = getPortfolioXIRR;
}