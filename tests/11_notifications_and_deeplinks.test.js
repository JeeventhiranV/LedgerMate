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

  suite.summary();
})();
