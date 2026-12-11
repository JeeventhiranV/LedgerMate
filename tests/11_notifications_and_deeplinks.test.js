/**
 * Test Suite 11: Deep-Link Router, Notifications Sync & Native Offline Action Reconciliation
 * Validates DeepLinkRouter URL/hash/cold-start parsing, Loans/Budgets/CreditCards routing,
 * budget 'out' transaction aggregation, cross-module native payload sync (vehicles, EMIs,
 * subscriptions, trips), and offline shade Mark Done / Snooze 1h reconciliation.
 */
const path = require('path');
const fs = require('fs');
const { TestSuite, setupMockBrowser, assert } = require('./test_helper');

const suite = new TestSuite('11: Deep-Link Router, Notifications Sync & Android Bridge');
const ROOT = path.resolve(__dirname, '..');

setupMockBrowser();

// Ensure window.location, Event listeners & AppBus mocks work before loading modules
global.window.location = new URL('https://jeeventhiranv.github.io/LedgerMate/?route=credit-cards&id=cc_hdfc_1&act=pay');
const listeners = {};
global.window.addEventListener = (ev, cb) => {
  listeners[ev] = listeners[ev] || [];
  listeners[ev].push(cb);
};
global.document.addEventListener = (ev, cb) => {
  listeners['doc:' + ev] = listeners['doc:' + ev] || [];
  listeners['doc:' + ev].push(cb);
};

// Mock DateUtils, CurrencyFormatter, IndexedDB helpers, & UI hooks
global.DateUtils = {
  todayISO: () => '2026-12-10'
};
global.fmtINR = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');
global.showToast = () => {};
global.autoBackup = () => {};
const dbPuts = [];
global.put = async (store, obj) => { dbPuts.push({ store, obj }); return obj.id; };
global.getAll = async (store) => (global.state[store] || []);
global.del = async () => {};

const pageCalls = [];
let budgetModalOpened = false;
let payModalCardId = null;
let vehicleOpenedId = null;
let tripOpenedId = null;

global.window.showPage = (page) => { pageCalls.push(page); };
global.window.showBudgetsModal = () => { budgetModalOpened = true; };
global.window.LM_CreditCardsUI = {
  openPayModal: (id) => { payModalCardId = id; },
  showPayBillModal: (id) => { payModalCardId = id; }
};
global.window.LM_VehicleUI = { setActiveVehicle: (id) => { vehicleOpenedId = id; } };
global.window.LM_TripUI = { openTrip: (id) => { tripOpenedId = id; } };
global.window.LM_CreditCardsService = {
  getDueCountdown: () => ({ daysUntilDue: 2, nextDueDate: '2026-12-12' })
};

let nativeSyncedPayload = null;
let queuedNativeActions = [
  { type: 'mark_done', id: 'rem_done_1', timestamp: Date.parse('2026-12-10T10:30:00Z') },
  { type: 'snooze_1h', id: 'rem_snz_2', timestamp: Date.parse('2026-12-10T11:30:00') }
];

global.window.AndroidBridge = {
  syncRemindersToNative: (json) => { nativeSyncedPayload = JSON.parse(json); },
  consumePendingNativeActions: () => {
    const out = JSON.stringify(queuedNativeActions);
    queuedNativeActions = [];
    return out;
  },
  getNotificationDiagnostics: () => JSON.stringify({
    postNotificationsGranted: true,
    exactAlarmAllowed: true,
    batteryOptimizationIgnored: true,
    scheduledExactAlarms: 3
  })
};

global.state = {
  transactions: [
    { id: 't1', type: 'out', amount: 4500, category: 'Dining', date: '2026-12-05' },
    { id: 't2', type: 'in', amount: 50000, category: 'Dining', date: '2026-12-06' }
  ],
  budgets: [
    { id: 'b1', month: '2026-12', category: 'Dining', limit: 5000 }
  ],
  credit_cards: [
    { id: 'cc_hdfc_1', card_name: 'Millennia', bank_name: 'HDFC', current_due: 12400 }
  ],
  loans: [
    { id: 'loan_1', type: 'borrowed', personName: 'Arun', remainingAmount: 5000, dueDate: '2026-12-11', status: 'pending' }
  ],
  emi_loans: [
    { id: 'emi_1', name: 'Car Loan', lender: 'SBI', outstanding: 240000, monthlyEmi: 9200, nextDueDate: '2026-12-13' }
  ],
  subscriptions: [
    { id: 'sub_1', name: 'Netflix', amount: 649, dueDate: '2026-12-12' }
  ],
  vehicles: [
    { id: 'veh_1', name: 'Honda City', insuranceExpiry: '2026-12-15', pucExpiry: '2026-12-14' }
  ],
  trips: [
    { id: 'trip_1', name: 'Coorg Weekend', startDate: '2026-12-11' }
  ],
  reminders: [
    { id: 'rem_done_1', title: 'Electricity Bill', dueDate: '2026-12-10', time: '14:00', leadMinutes: 15, completed: false },
    { id: 'rem_snz_2', title: 'Water Bill', dueDate: '2026-12-10', time: '10:30', leadMinutes: 0, completed: false }
  ]
};

require(path.resolve(ROOT, 'src/scripts/Core/AppBus.js'));
require(path.resolve(ROOT, 'src/scripts/Common/DeepLinkRouter.js'));
require(path.resolve(ROOT, 'src/scripts/Common/Notifications.js'));

(async () => {
  await suite.it('DeepLinkRouter: captures cold-start query route before app finishes booting', async () => {
    assert(window.LM_DeepLink, 'LM_DeepLink must be exported');
    assert.strictEqual(window.LM_DeepLink.hasPending(), true, 'Cold-start ?route=credit-cards must queue pending');

    const consumed = window.LM_DeepLink.consumePending();
    assert.strictEqual(consumed, true, 'consumePending should execute queued route');
    assert.strictEqual(pageCalls[pageCalls.length - 1], 'credit-cards', 'Should route to credit-cards');

    await new Promise(r => setTimeout(r, 260));
    assert.strictEqual(payModalCardId, 'cc_hdfc_1', 'act=pay should open card payment modal for cc_hdfc_1');
  });

  await suite.it('DeepLinkRouter: normalizes loans, budgets, vehicles & trips routes accurately', async () => {
    const parsedLoan = window.LM_DeepLink.parseRouteInput('./?route=loans&id=l1&tab=emi#page-loans');
    assert.strictEqual(parsedLoan.page, 'loans');
    assert.strictEqual(parsedLoan.tab, 'emi');

    const parsedHash = window.LM_DeepLink.parseRouteInput('./#page-credit-cards');
    assert.strictEqual(parsedHash.page, 'credit-cards');

    window.LM_DeepLink.navigate('./?route=budgets&category=Dining');
    await new Promise(r => setTimeout(r, 200));
    assert.strictEqual(budgetModalOpened, true, 'Budgets deep link should open Budgets modal via Dashboard');

    window.LM_DeepLink.navigate('./?route=vehicles&id=veh_1#page-vehicles');
    await new Promise(r => setTimeout(r, 260));
    assert.strictEqual(vehicleOpenedId, 'veh_1', 'Vehicles route should activate veh_1');

    window.LM_DeepLink.navigate('./?route=trips&id=trip_1#page-trips');
    await new Promise(r => setTimeout(r, 260));
    assert.strictEqual(tripOpenedId, 'trip_1', 'Trips route should open trip_1');
  });

  await suite.it('Notifications: builds cross-module native sync payload using "out" expenses and b.limit', () => {
    assert(window.LM_Notifications, 'LM_Notifications must be exported');
    window.LM_Notifications.syncRemindersToNative();

    assert(nativeSyncedPayload, 'AndroidBridge.syncRemindersToNative must be called');
    assert.strictEqual(nativeSyncedPayload.budgets.length, 1, 'Dining 90% budget (4500/5000) must be included');
    assert.strictEqual(nativeSyncedPayload.budgets[0].pct, 90, 'Must count "out" tx only (4500/5000 = 90%, ignoring "in")');
    assert.strictEqual(nativeSyncedPayload.creditCards.length, 1);
    assert.strictEqual(nativeSyncedPayload.creditCards[0].balance, 12400);
    assert.strictEqual(nativeSyncedPayload.emiLoans.length, 1);
    assert.strictEqual(nativeSyncedPayload.subscriptions.length, 1);
    assert.strictEqual(nativeSyncedPayload.vehicles.length, 2, 'Should include insurance and PUC expiry');
    assert.strictEqual(nativeSyncedPayload.trips.length, 1);

    const r1 = nativeSyncedPayload.reminders.find(r => r.id === 'rem_done_1');
    assert(r1, 'Active reminder must be included');
    assert.strictEqual(r1.time, '14:00');
    assert.strictEqual(r1.leadMinutes, 15);
  });

  await suite.it('Notifications: reconciles offline Android shade Mark Done & Snooze 1h back into state', async () => {
    await window.LM_Notifications.reconcilePendingNativeActions();

    const remDone = global.state.reminders.find(r => r.id === 'rem_done_1');
    const remSnooze = global.state.reminders.find(r => r.id === 'rem_snz_2');
    assert.strictEqual(remDone.completed, true, 'Mark Done from native shade must mark reminder completed');
    assert.strictEqual(remSnooze.dueDate, '2026-12-10');
    assert.strictEqual(remSnooze.time, '11:30', 'Snooze 1h must update reminder time to 11:30');
    assert(dbPuts.length >= 2, 'Reconciled changes must persist to IndexedDB via put()');
  });

  await suite.it('Android Manifest & Java Architecture: exact-alarm & notification action receivers registered', () => {
    const manifest = fs.readFileSync(path.resolve(ROOT, 'android/app/src/main/AndroidManifest.xml'), 'utf8');
    assert(manifest.includes('com.jeeva.ledgermate') || manifest.includes('.ExactAlarmReceiver'));
    assert(manifest.includes('.ExactAlarmReceiver'), 'ExactAlarmReceiver must be declared in AndroidManifest.xml');
    assert(manifest.includes('.NotificationActionReceiver'), 'NotificationActionReceiver must be declared in AndroidManifest.xml');
    assert(manifest.includes('android.intent.action.TIMEZONE_CHANGED'), 'TIMEZONE_CHANGED receiver filter required');
    assert(manifest.includes('SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED'), 'Exact alarm permission change filter required');
  });

  await suite.it('Notifications & Java: checkAllNotifications survives due loan, syncs Khata/Trip milestones, and avoids tag reqCode collisions', async () => {
    global.db = {};
    global.LM_Auth = { isLoggedIn: () => true, getCurrentUserId: () => 'default' };
    global.getAll = async () => global.state.reminders || [];
    global.state.loans = [
      { id: 'ln_due_1', type: 'given', person: 'Vikram', amount: 3000, dueDate: '2026-12-10', collected: false }
    ];
    global.state.business_transactions = [
      { id: 'kh_1', type: 'credit', partyName: 'Ramesh Traders', amount: 8500, dueDate: '2099-01-15', status: 'pending' }
    ];
    global.state.trips[0].accommodations = [
      { id: 'st_1', name: 'Evolve Back', checkInDate: '2099-02-10', checkInTime: '14:00' }
    ];

    // Must not throw ReferenceError: loan is not defined when loan is due/overdue
    await window.LM_Notifications.checkAllNotifications();
    assert(nativeSyncedPayload && Array.isArray(nativeSyncedPayload.reminders), 'Native sync must still complete when loans are due');
    assert(nativeSyncedPayload.reminders.some(r => r.id === 'khata_due_kh_1'), 'Khata due milestone must sync to native alarms');
    assert(nativeSyncedPayload.reminders.some(r => String(r.id).startsWith('trip_stay_trip_1')), 'Trip hotel check-in must sync to native alarms');

    const schedJava = fs.readFileSync(path.resolve(ROOT, 'android/app/src/main/java/com/jeeva/ledgermate/NotificationScheduler.java'), 'utf8');
    assert(schedJava.includes('uniqueKey.hashCode()'), 'Android alarm reqCode must hash uniqueKey, not shared tag');
  });

  await suite.it('Notifications Enterprise: buildUnifiedAlertItems aggregates cross-module alerts accurately', () => {
    const todayStr = global.DateUtils.todayISO();
    global.state.credit_cards = [{ id: 'cc_1', card_name: 'Regalia', bank_name: 'HDFC', current_due: 9500 }];
    global.state.loans = [{ id: 'ln_1', type: 'taken', person: 'Rahul', amount: 4000, dueDate: todayStr, collected: false }];
    global.state.emi_loans = [{ id: 'emi_1', name: 'Bike EMI', lender: 'IDFC', outstanding: 50000, monthlyEmi: 4200, nextDueDate: todayStr }];
    global.state.budgets = [{ id: 'b_1', month: todayStr.slice(0, 7), category: 'Dining', limit: 5000 }];
    global.state.transactions = [{ id: 'tx_1', type: 'out', amount: 4600, category: 'Dining', date: todayStr }];
    global.state.business_transactions = [{ id: 'kh_2', type: 'debit', partyName: 'Vikram Agencies', amount: 2500, dueDate: todayStr, status: 'pending' }];
    global.state.subscriptions = [{ id: 'sub_2', name: 'Prime', amount: 299, dueDate: todayStr }];

    const items = window.LM_Notifications.buildUnifiedAlertItems();
    const types = new Set(items.map(i => i.moduleType));
    assert(types.has('credit card'), 'Unified feed must include credit card dues');
    assert(types.has('loan'), 'Unified feed must include personal loans / EMIs');
    assert(types.has('budget'), 'Unified feed must include >=85% budget warnings');
    assert(types.has('business'), 'Unified feed must include Khata dues');
    assert(types.has('subscription'), 'Unified feed must include upcoming subscriptions');
  });

  await suite.it('Notifications Enterprise: 1-Tap Pay logs tx, completes reminder & advances monthly without UTC drift', async () => {
    global.window.LM_Dialog = { confirm: async () => true };
    global.uid = (p) => `${p}_${Math.random().toString(36).slice(2, 7)}`;
    const todayStr = global.DateUtils.todayISO(); // 2026-12-10

    const rem = {
      id: 'rem_rent_1',
      title: 'House Rent',
      amount: 18000,
      account: 'HDFC',
      category: 'Rent',
      tag: 'Bills',
      dueDate: '2026-12-10',
      time: '09:00',
      recurrence: 'monthly',
      autoRepeat: true,
      completed: false
    };
    global.state.reminders = [rem];
    const txBefore = global.state.transactions.length;

    await window.LM_Notifications.payAndCompleteReminder('rem_rent_1');

    assert.strictEqual(rem.completed, true, 'Paid reminder must be marked completed');
    assert.strictEqual(global.state.transactions.length, txBefore + 1, '1-Tap Pay must record an expense transaction');
    const createdTx = global.state.transactions[global.state.transactions.length - 1];
    assert.strictEqual(createdTx.amount, 18000);
    assert.strictEqual(createdTx.type, 'out');
    assert.strictEqual(createdTx.account, 'HDFC');

    const nextCycle = global.state.reminders.find(r => r.id !== 'rem_rent_1' && r.title === 'House Rent');
    assert(nextCycle, 'Auto-repeat monthly reminder must generate next cycle');
    assert.strictEqual(nextCycle.dueDate, '2027-01-10', `Monthly recurrence must land on exact 2027-01-10 without UTC -1d drift, got ${nextCycle.dueDate}`);
    assert.strictEqual(nextCycle.completed, false);
  });

  await suite.it('Notifications Enterprise: snooze presets & Quiet Hours preferences persist accurately', async () => {
    const rem = { id: 'rem_snz_preset', title: 'Gas Bill', dueDate: '2026-12-10', time: '10:00', completed: false };
    global.state.reminders.push(rem);

    await window.LM_Notifications.snoozeReminderByPreset('rem_snz_preset', 'tomorrow9');
    assert.strictEqual(rem.time, '09:00', 'tomorrow9 snooze must set reminder time to 09:00');
    assert(rem.dueDate > '2026-12-10', 'tomorrow9 snooze must advance dueDate to tomorrow');

    const saved = await window.LM_Notifications.saveNotifPrefs({ quietStart: 22, quietEnd: 7, defaultLeadMinutes: 60 });
    assert.strictEqual(saved.defaultLeadMinutes, 60);
    const loaded = window.LM_Notifications.getNotifPrefs();
    assert.strictEqual(loaded.quietStart, 22);
    assert.strictEqual(loaded.defaultLeadMinutes, 60);
  });

  suite.summary();
})();
