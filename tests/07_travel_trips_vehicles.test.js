/**
 * Test Suite 07: Travel Trips, Vehicles Tracking & Bill Splitter
 * Validates TripService, VehicleService, and BillSplitter Debt Simplification.
 */
const path = require('path');
const { TestSuite, setupMockBrowser, assert } = require('./test_helper');

const suite = new TestSuite('07: Travel Trips, Vehicles Tracking & Bill Splitter');
const ROOT = path.resolve(__dirname, '..');

// Setup mock browser environment
setupMockBrowser();

// Provide state
window.state = {
  trips: [],
  vehicles: [],
  transactions: []
};

window.LM_InterlinkEngine = {
  recordInterlinkedTx: async function (params) {
    const tx = Object.assign({ id: 'tx_int_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4) }, params);
    window.state.transactions.push(tx);
    return tx;
  }
};

// Load modules
require(path.resolve(ROOT, 'src/scripts/Core/CurrencyFormatter.js'));
require(path.resolve(ROOT, 'src/scripts/Core/DateUtils.js'));
require(path.resolve(ROOT, 'src/scripts/Core/FXRateService.js'));
require(path.resolve(ROOT, 'src/scripts/Core/QRCode.js'));
require(path.resolve(ROOT, 'src/scripts/Modules/BillSplitter.js'));
require(path.resolve(ROOT, 'src/scripts/Modules/Vehicles/VehicleService.js'));
require(path.resolve(ROOT, 'src/scripts/Modules/Trips/TripService.js'));

(async () => {
  // ── BillSplitter Debt Simplification Tests ─────────────────────────────
  await suite.it('BillSplitter: reduces 3-party debt graph to minimum transactions', () => {
    assert(window.LM_BillSplitter && typeof window.LM_BillSplitter.simplifyDebts === 'function');

    // Scenario: Dinner bill total ₹3,000 split equally ₹1,000 each.
    // Rahul paid ₹3,000, Priya paid ₹0, Amit paid ₹0.
    const members = [
      { id: 'm1', name: 'Rahul', upi: 'rahul@upi', paid: 3000, share: 1000 },
      { id: 'm2', name: 'Priya', upi: 'priya@upi', paid: 0, share: 1000 },
      { id: 'm3', name: 'Amit', upi: 'amit@upi', paid: 0, share: 1000 }
    ];

    const settlements = window.LM_BillSplitter.simplifyDebts(members);
    assert.strictEqual(settlements.length, 2, 'Should require exactly 2 settlement transactions');
    
    // Priya pays Rahul ₹1,000
    const priyaToRahul = settlements.find(s => s.fromName === 'Priya' && s.toName === 'Rahul');
    assert(priyaToRahul, 'Priya must pay Rahul');
    assert.strictEqual(priyaToRahul.amount, 1000);
    assert(priyaToRahul.upiLink.includes('upi://pay?pa=rahul%40upi'), 'Should include valid UPI link for payee');
    assert(priyaToRahul.upiLink.includes('am=1000.00'), 'UPI link should specify ₹1000.00');

    // Amit pays Rahul ₹1,000
    const amitToRahul = settlements.find(s => s.fromName === 'Amit' && s.toName === 'Rahul');
    assert(amitToRahul, 'Amit must pay Rahul');
    assert.strictEqual(amitToRahul.amount, 1000);
  });

  await suite.it('BillSplitter: handles multi-payer transitive debt settlement (A owes B, B owes C)', () => {
    // Person 1 paid 500, share 200 (net: +300)
    // Person 2 paid 100, share 200 (net: -100)
    // Person 3 paid 0, share 200 (net: -200)
    const members = [
      { id: 'p1', name: 'Alice', upi: 'alice@upi', paid: 500, share: 200 },
      { id: 'p2', name: 'Bob', upi: 'bob@upi', paid: 100, share: 200 },
      { id: 'p3', name: 'Charlie', upi: 'charlie@upi', paid: 0, share: 200 }
    ];

    const settlements = window.LM_BillSplitter.simplifyDebts(members);
    assert.strictEqual(settlements.length, 2);
    const totalSettled = settlements.reduce((sum, s) => sum + s.amount, 0);
    assert.strictEqual(totalSettled, 300); // exactly matches Alice's net credit
  });

  // ── VehicleService Tests ───────────────────────────────────────────────
  await suite.it('VehicleService: manages vehicle records and provides benchmark maintenance intervals', async () => {
    assert(window.LM_VehicleService, 'LM_VehicleService must be exported');

    const presets = window.LM_VehicleService.getBenchmarkPresets();
    assert(presets.scooter, 'Scooter preset must exist');
    assert.strictEqual(presets.scooter.oilIntervalKm, 3000);
    assert.strictEqual(presets.scooter.avgMileageKmpl, 45);

    const vehicle = await window.LM_VehicleService.saveVehicle({
      id: 'veh_activa_6g',
      name: 'Honda Activa 6G',
      regNumber: 'KA-05-MM-1234',
      type: 'scooter',
      currentOdo: 12500,
      lastOilOdo: 10000
    });

    assert(vehicle, 'Saved vehicle should be returned');
    assert.strictEqual(vehicle.name, 'Honda Activa 6G');
    assert.strictEqual(vehicle.regNumber, 'KA-05-MM-1234');
  });

  // ── TripService Tests ──────────────────────────────────────────────────
  await suite.it('TripService: computes individual companion financials and net balances', () => {
    assert(window.LM_TripService, 'LM_TripService must be exported');

    // Register a mock trip in memory
    const mockTrip = {
      id: 'trip_goa_2026',
      title: 'Goa Weekend Getaway',
      persons: [
        { id: 'u1', name: 'Karthik' },
        { id: 'u2', name: 'Vignesh' }
      ],
      plans: [
        {
          id: 'plan_resort',
          title: 'Resort Stay',
          expenses: [
            {
              id: 'exp_hotel',
              amount: 8000,
              paidBy: 'u1',
              sharedWith: ['u1', 'u2'],
              splitType: 'equal'
            }
          ]
        }
      ]
    };

    window.state.trips = [mockTrip];

    // u1 paid 8000, share is 4000 -> netBalance = +4000 (isOwed)
    const karthikFin = window.LM_TripService.getPersonFinancials('trip_goa_2026', 'u1');
    assert.strictEqual(karthikFin.totalPaid, 8000);
    assert.strictEqual(karthikFin.totalShare, 4000);
    assert.strictEqual(karthikFin.netBalance, 4000);
    assert.strictEqual(karthikFin.isOwed, true);

    // u2 paid 0, share is 4000 -> netBalance = -4000 (owes)
    const vigneshFin = window.LM_TripService.getPersonFinancials('trip_goa_2026', 'u2');
    assert.strictEqual(vigneshFin.totalPaid, 0);
    assert.strictEqual(vigneshFin.totalShare, 4000);
    assert.strictEqual(vigneshFin.netBalance, -4000);
    assert.strictEqual(vigneshFin.owes, true);
  });

  // ── Vehicle Maintenance Reminders Completion Tests ──────────────────────
  await suite.it('VehicleService: preserves completed: true for oil change reminder across syncReminders', async () => {
    // 1. Setup a test vehicle with overdue oil change
    const vehId = 'veh_test_oil_' + Date.now();
    await window.LM_VehicleService.saveVehicle({
      id: vehId,
      name: 'Yamaha Aerox',
      regNumber: 'KA-01-EQ-9999',
      type: 'scooter',
      currentOdometer: 15000,
      oil: {
        lastChangedOdometer: 10000,
        recommendedIntervalKm: 3000,
        recommendedIntervalMonths: 3,
        lastChangedDate: '2025-01-01',
        oilType: 'scooter_4t',
        grade: '10W-30'
      }
    });

    // 2. Trigger syncReminders: should generate overdue reminder with completed: false
    let reminders = await window.LM_VehicleService.syncReminders();
    const oilRemId = 'rem_veh_oil_' + vehId;
    let oilRem = reminders.find(r => r.id === oilRemId);
    assert(oilRem, 'Oil change reminder must be generated');
    assert.strictEqual(oilRem.completed, false, 'Initial overdue reminder should have completed: false');

    // 3. Simulate user marking reminder as DONE
    oilRem.completed = true;
    oilRem.completedAt = new Date().toISOString();
    window.state.reminders = reminders;

    // 4. Trigger syncReminders again: MUST PRESERVE completed: true!
    let secondSync = await window.LM_VehicleService.syncReminders();
    let oilRemAfterSync = secondSync.find(r => r.id === oilRemId);
    assert(oilRemAfterSync, 'Oil reminder should still exist in reminders');
    assert.strictEqual(oilRemAfterSync.completed, true, 'Oil change reminder MUST preserve completed: true across sync cycles');

    // 5. Test completeMaintenanceReminder helper
    const baselineAdvanced = await window.LM_VehicleService.completeMaintenanceReminder(vehId, 'oil');
    assert.strictEqual(baselineAdvanced, true, 'completeMaintenanceReminder should succeed');
    const updatedVeh = window.LM_VehicleService.getVehicleById(vehId);
    assert.strictEqual(updatedVeh.oil.lastChangedOdometer, 15000, 'Last changed odometer must advance to current');
  });

  // ── Trip Modernization & Gap Closure Tests ─────────────────────────────
  await suite.it('TripService: creates, updates, and transitions trip lifecycle', async () => {
    const trip = await window.LM_TripService.createTrip({
      name: 'Shimla Winter Expedition',
      destination: 'Shimla, Himachal Pradesh',
      startDate: '2026-12-15',
      endDate: '2026-12-20',
      budgetCap: 45000,
      currency: 'INR',
      status: 'planning',
      persons: [
        { id: 'p_me', name: 'Jeeva', isMainUser: true, upiId: 'jeeva@upi' },
        { id: 'p2', name: 'Aakash', upiId: 'aakash@okaxis' }
      ]
    });

    assert(trip && trip.id, 'Trip should be created with an ID');
    assert.strictEqual(trip.status, 'planning');
    assert.strictEqual(window.LM_TripService.calculateTripDays(trip.startDate, trip.endDate), 6);

    // Transition status to booked -> ongoing -> completed
    const updated = await window.LM_TripService.updateTrip(trip.id, { status: 'ongoing' });
    assert.strictEqual(updated.status, 'ongoing');

    const completed = await window.LM_TripService.updateTrip(trip.id, { completed: true, status: 'completed' });
    assert.strictEqual(completed.completed, true);
    assert.strictEqual(completed.status, 'completed');
  });

  await suite.it('TripService: computes unequal splits (exact amounts & weighted shares) with debt graph reduction', async () => {
    const trip = await window.LM_TripService.createTrip({
      name: 'Manali Weekend',
      startDate: '2026-10-01',
      endDate: '2026-10-04',
      persons: [
        { id: 'u1', name: 'Rohan', upiId: 'rohan@upi' },
        { id: 'u2', name: 'Neha', upiId: 'neha@upi' },
        { id: 'u3', name: 'Kunal', upiId: 'kunal@upi' }
      ]
    });

    const plan = await window.LM_TripService.addPlanItem(trip.id, {
      title: 'Snow View Villa',
      dayNumber: 1,
      category: 'Stay',
      estimatedCost: 10000
    });

    await window.LM_TripService.addPlanExpense(trip.id, plan.id, {
      title: 'Villa Booking',
      amount: 10000,
      paidBy: 'u1',
      splitType: 'exact',
      splitDetails: {
        u1: 4000,
        u2: 3500,
        u3: 2500
      }
    });

    const rohanFin = window.LM_TripService.getPersonFinancials(trip.id, 'u1');
    assert.strictEqual(rohanFin.paidTotal, 10000);
    assert.strictEqual(rohanFin.shareTotal, 4000);
    assert.strictEqual(rohanFin.netBalance, 6000);

    const nehaFin = window.LM_TripService.getPersonFinancials(trip.id, 'u2');
    assert.strictEqual(nehaFin.netBalance, -3500);

    const kunalFin = window.LM_TripService.getPersonFinancials(trip.id, 'u3');
    assert.strictEqual(kunalFin.netBalance, -2500);

    const settlements = window.LM_TripService.calculateSettlements(trip.id);
    assert.strictEqual(settlements.length, 2);

    const nehaToRohan = settlements.find(s => s.fromId === 'u2' && s.toId === 'u1');
    assert(nehaToRohan, 'Neha must pay Rohan');
    assert.strictEqual(nehaToRohan.amount, 3500);

    const kunalToRohan = settlements.find(s => s.fromId === 'u3' && s.toId === 'u1');
    assert(kunalToRohan, 'Kunal must pay Rohan');
    assert.strictEqual(kunalToRohan.amount, 2500);
  });

  await suite.it('TripService: unifies multi-currency conversion with LM_FX engine', () => {
    assert(window.LM_FX, 'LM_FX must be loaded');

    const inrVal = window.LM_TripService.convertCurrency(100, 'USD', 'INR');
    assert(inrVal > 8000, '100 USD should be > 8000 INR');

    const eurVal = window.LM_TripService.convertCurrency(9180, 'INR', 'EUR');
    assert(eurVal > 90 && eurVal < 110, '9180 INR should be ~100 EUR');
  });

  await suite.it('TripService: computes Haversine distance and route optimization with 1-click revert', async () => {
    const trip = await window.LM_TripService.createTrip({
      name: 'Bangalore Heritage Walk',
      startDate: '2026-11-01',
      endDate: '2026-11-01',
      destination: 'Bangalore'
    });

    const p1 = await window.LM_TripService.addPlanItem(trip.id, {
      title: 'Bangalore Palace',
      dayNumber: 1,
      category: 'Sightseeing',
      lat: 12.9988,
      lng: 77.5921
    });

    const p2 = await window.LM_TripService.addPlanItem(trip.id, {
      title: 'Bannerghatta National Park',
      dayNumber: 1,
      category: 'Sightseeing',
      lat: 12.8009,
      lng: 77.5777
    });

    const p3 = await window.LM_TripService.addPlanItem(trip.id, {
      title: 'Cubbon Park',
      dayNumber: 1,
      category: 'Sightseeing',
      lat: 12.9763,
      lng: 77.5929
    });

    const optResult = await window.LM_TripService.optimizeDayItineraryRoute(trip.id, 1, { startPlanId: p1.id });
    assert(optResult.success, 'Optimization should succeed');
    assert.strictEqual(optResult.optimizedPlans[0].id, p1.id, 'First stop should be Bangalore Palace');
    assert.strictEqual(optResult.optimizedPlans[1].id, p3.id, 'Second stop should be Cubbon Park');
    assert.strictEqual(optResult.optimizedPlans[2].id, p2.id, 'Third stop should be Bannerghatta');

    await window.LM_TripService.applyOptimizedDayRoute(trip.id, 1, optResult.optimizedPlans.map(p => p.id));
    const updatedTrip = window.LM_TripService.getTrip(trip.id);
    assert.strictEqual(updatedTrip.plans[1].id, p3.id);

    const revertRes = await window.LM_TripService.revertOptimizedDayRoute(trip.id);
    assert(revertRes.success, 'Revert should succeed');
    assert.strictEqual(revertRes.trip.plans[1].id, p2.id, 'Reverted second stop should be Bannerghatta again');
  });

  await suite.it('TripService: generates packing checklist presets and calculates packed completion percentage', async () => {
    const trip = await window.LM_TripService.createTrip({
      name: 'Goa Beach Party',
      startDate: '2026-11-20',
      endDate: '2026-11-24'
    });

    await window.LM_TripService.populatePackingPreset(trip.id, 'beach');
    const stats = window.LM_TripService.getPackingStats(trip.id);
    assert(stats.total >= 8, 'Beach preset should have at least 8 items');
    assert.strictEqual(stats.packed, 0);
    assert.strictEqual(stats.percent, 0);

    const firstItem = trip.packingList[0];
    await window.LM_TripService.togglePackingItem(trip.id, firstItem.id);
    const updatedStats = window.LM_TripService.getPackingStats(trip.id);
    assert.strictEqual(updatedStats.packed, 1);
    assert(updatedStats.percent > 0);
  });

  await suite.it('TripService: synchronizes road trip odometer with VehicleService', async () => {
    const vehId = 'veh_trip_test_' + Date.now();
    await window.LM_VehicleService.saveVehicle({
      id: vehId,
      name: 'Royal Enfield Meteor 350',
      regNumber: 'KA-04-AB-1234',
      type: 'cruiser',
      currentOdometer: 10000
    });

    const trip = await window.LM_TripService.createTrip({
      name: 'Western Ghats Ride',
      startDate: '2026-09-01',
      endDate: '2026-09-05',
      vehicleId: vehId,
      startOdometer: 10000
    });

    await window.LM_TripService.updateOdometer(trip.id, 10000, 10850);

    const updatedVehicle = window.LM_VehicleService.getVehicleById(vehId);
    assert.strictEqual(updatedVehicle.currentOdometer, 10850, 'Vehicle odometer must advance to trip end odometer (10,850 km)');
  });

  await suite.it('LM_QRCode: encodes UPI intent URL with real companion VPA into offline SVG QR code', () => {
    assert(window.LM_QRCode && typeof window.LM_QRCode.generateSvg === 'function');

    const upiUrl = 'upi://pay?pa=rahul@oksbi&pn=Rahul%20Sharma&am=1500.00&tn=Goa%20Trip%20split&cu=INR';
    const svg = window.LM_QRCode.generateSvg(upiUrl, { size: 220 });

    assert(typeof svg === 'string', 'SVG should be a string');
    assert(svg.includes('<svg'), 'Should contain <svg tag');
    assert(svg.includes('viewBox="0 0'), 'Should have viewBox');
    assert(svg.includes('<rect'), 'Should contain matrix rect modules');
  });

  await suite.it('TripService: records double-entry settlement transaction when recovering companion debt', async () => {
    const trip = await window.LM_TripService.createTrip({
      name: 'Coorg Weekend',
      startDate: '2026-08-10',
      endDate: '2026-08-12',
      persons: [
        { id: 'p_me', name: 'Jeeva', isMainUser: true },
        { id: 'p_friend', name: 'Siddharth' }
      ]
    });

    const initTxCount = window.state.transactions.length;

    await window.LM_TripService.updateSettlementPayment(trip.id, 'p_friend', 'p_me', 2000, {
      linkToCentralLedger: true,
      account: 'Bank'
    });

    assert.strictEqual(window.state.transactions.length, initTxCount + 1, 'Should record 1 settlement transaction in ledger');
    const recordedTx = window.state.transactions[window.state.transactions.length - 1];
    assert.strictEqual(recordedTx.type, 'in', 'Receiving money from friend is incoming funds');
    assert.strictEqual(recordedTx.amount, 2000);
    assert.strictEqual(recordedTx.sourceModule, 'trips');
    assert.strictEqual(recordedTx.refType, 'trip_settlement');
  });

  suite.summary();
})();
