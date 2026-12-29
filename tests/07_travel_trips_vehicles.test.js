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
require(path.resolve(ROOT, 'src/scripts/Modules/Trips/TripUI.js'));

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

  await suite.it('TripService: updateTrip preserves companion contact, UPI, and share metadata', async () => {
    const trip = await window.LM_TripService.createTrip({
      name: 'Kerala Roadtrip',
      destination: 'Munnar, Kerala',
      startDate: '2026-12-10',
      endDate: '2026-12-13',
      persons: [
        { id: 'p_me', name: 'Jeeva', phone: '+91 9000011111', upiId: 'jeeva@okicici', isMainUser: true, defaultShare: 1.5 },
        { id: 'p2', name: 'Arun', phone: '+91 9000022222', upiId: 'arun@oksbi' }
      ]
    });

    await window.LM_TripService.updateTrip(trip.id, {
      notes: 'Carry rain jackets',
      persons: [
        { id: 'p_me', name: 'Jeeva' },
        { id: 'p2', name: 'Arun' }
      ]
    });

    const updated = window.LM_TripService.getTrip(trip.id);
    assert.strictEqual(updated.persons[0].upiId, 'jeeva@okicici', 'UPI ID must be preserved on updateTrip');
    assert.strictEqual(updated.persons[0].phone, '+91 9000011111', 'Phone must be preserved on updateTrip');
    assert.strictEqual(updated.persons[0].isMainUser, true, 'isMainUser must be preserved on updateTrip');
    assert.strictEqual(updated.persons[0].defaultShare, 1.5, 'defaultShare must be preserved on updateTrip');
    assert.strictEqual(updated.persons[1].upiId, 'arun@oksbi', 'Companion UPI ID must be preserved');
  });

  await suite.it('TripService: generateWhatsAppText, iCalendar, CSV, and .lm_trip export include all trip details without missing data', async () => {
    const veh = await window.LM_VehicleService.saveVehicle({
      id: 'veh_share_test',
      name: 'Hyundai Creta',
      regNumber: 'TN-01-XY-7777',
      type: 'car',
      currentOdometer: 25000
    });

    const trip = await window.LM_TripService.createTrip({
      name: 'Bali Complete Audit Trip',
      destination: 'Ubud & Seminyak, Bali',
      startDate: '2026-12-20',
      endDate: '2026-12-23',
      status: 'booked',
      travelMode: 'flight',
      budgetCap: 80000,
      currency: 'IDR',
      exchangeRate: 0.0055,
      notes: 'Keep passport copies ready; check-in 2 PM',
      vehicleId: veh.id,
      startOdometer: 25000,
      endOdometer: 25420,
      persons: [
        { id: 'p_me', name: 'Jeeva', phone: '9876543210', upiId: 'jeeva@upi', isMainUser: true },
        { id: 'p2', name: 'Meera', phone: '9876500000', upiId: 'meera@oksbi' }
      ]
    });

    const plan = await window.LM_TripService.addPlanItem(trip.id, {
      dayNumber: 1,
      timeSlot: 'morning',
      time: '09:30',
      title: 'Tegalalang Rice Terrace',
      category: 'Sightseeing',
      location: 'Ubud, Gianyar',
      mapUrl: 'https://maps.google.com/?q=-8.4312,115.2793',
      bookingRef: 'BKG-UBUD-99',
      status: 'booked',
      estimatedCost: 4000,
      notes: 'Arrive early before tour buses'
    });

    await window.LM_TripService.addPlanExpense(trip.id, plan.id, {
      title: 'Entry & Swing Tickets',
      localAmount: 600000,
      currency: 'IDR',
      exchangeRate: 0.0055,
      paidBy: 'p_me',
      sharedWith: ['p_me', 'p2'],
      paymentMethod: 'Credit Card',
      receiptUrl: 'data:image/png;base64,iVBORw0KGgo='
    });

    await window.LM_TripService.addGeneralExpense(trip.id, {
      title: 'Airport Transfer Cab',
      amount: 1700,
      category: 'Transit',
      paidBy: 'p_me',
      sharedWith: ['p_me', 'p2'],
      splitType: 'exact',
      splitDetails: { p_me: 1000, p2: 700 },
      paymentMethod: 'Cash'
    });

    await window.LM_TripService.addWishlistItem(trip.id, {
      title: 'Finns Beach Club',
      category: 'Food',
      location: 'Canggu',
      sourceUrl: 'https://instagram.com/reel/abc123',
      priority: 'must_do',
      estimatedCost: 5000,
      notes: 'Sunset daybed reservation'
    });

    await window.LM_TripService.addPackingItem(trip.id, { item: 'Universal Power Adapter', category: 'electronics', packed: true });
    await window.LM_TripService.addPackingItem(trip.id, { item: 'Reef-Safe Sunscreen', category: 'toiletries', packed: false });

    await window.LM_TripService.addDocument(trip.id, {
      title: 'Garuda Flight Ticket',
      type: 'flight',
      refCode: 'PNR-GA882',
      notes: 'Terminal 3, Seat 12A',
      attachmentUrl: 'data:application/pdf;base64,JVBERi0xLjQ='
    });

    // Full mode check
    const fullText = window.LM_TripService.generateWhatsAppText(trip.id, { mode: 'full' });
    assert(fullText.includes('Bali Complete Audit Trip'), 'Full text must include trip name');
    assert(fullText.includes('Keep passport copies ready'), 'Full text must include trip notes');
    assert(fullText.includes('Hyundai Creta') && fullText.includes('420 km'), 'Full text must include vehicle and distance');
    assert(fullText.includes('IDR'), 'Full text must include currency');
    assert(fullText.includes('80,000'), 'Full text must include target budget');
    assert(fullText.includes('5,000'), 'Full text must include total spent (3300 + 1700)');
    assert(fullText.includes('Exact (Jeeva:'), 'Full text must include split breakdown');
    assert(fullText.includes('BKG-UBUD-99'), 'Full text must include plan bookingRef');
    assert(fullText.includes('Ubud, Gianyar'), 'Full text must include plan location');
    assert(fullText.includes('Finns Beach Club'), 'Full text must include wishlist items');
    assert(fullText.includes('Universal Power Adapter'), 'Full text must include packing list items');
    assert(fullText.includes('PNR-GA882'), 'Full text must include document ref codes');
    assert(fullText.includes('[Attached Offline PDF]'), 'Full text must summarize data URI attachments cleanly without base64 bloat');
    assert(!fullText.includes('JVBERi0xLjQ='), 'Full text must not dump raw base64');

    // Itinerary mode check
    const itinText = window.LM_TripService.generateWhatsAppText(trip.id, { mode: 'itinerary_only' });
    assert(itinText.includes('Tegalalang Rice Terrace'), 'Itinerary mode must include plans');
    assert(itinText.includes('BKG-UBUD-99'), 'Itinerary mode must include bookingRef');
    assert(itinText.includes('PNR-GA882'), 'Itinerary mode must include booking documents');
    assert(itinText.includes('Finns Beach Club'), 'Itinerary mode must include wishlist ideas');

    // Packing & Docs mode check
    const packDocsText = window.LM_TripService.generateWhatsAppText(trip.id, { mode: 'packing_docs' });
    assert(packDocsText.includes('Reef-Safe Sunscreen'), 'Packing & Docs mode must include packing items');
    assert(packDocsText.includes('Garuda Flight Ticket'), 'Packing & Docs mode must include documents');

    // Person settlement message check
    const meeraMsg = window.LM_TripService.generatePersonSettlementWhatsAppMessage(trip.id, 'p2');
    assert(meeraMsg.includes('Meera'), 'Person message must address companion');
    assert(meeraMsg.includes('Meera%20to%20Jeeva'), 'Person UPI link must include fromNameHint');
    assert(meeraMsg.includes('Airport Transfer Cab'), 'Person message must include itemized expense breakdown');

    // iCalendar check
    const ics = window.LM_TripService.generateICalendar(trip.id);
    assert(ics.includes('trip_overview_' + trip.id), 'ICS must include trip overview VEVENT');
    assert(ics.includes('Tegalalang Rice Terrace'), 'ICS must include plan event');
    assert(ics.includes('BKG-UBUD-99'), 'ICS must include bookingRef');
    assert(ics.includes('PNR-GA882'), 'ICS must include document event');
    assert(ics.includes('DTEND;VALUE=DATE:20261224'), 'ICS trip overview must use exclusive DTEND (+1 day)');

    // CSV check
    const csv = window.LM_TripService.generateExpensesCSV(trip.id);
    assert(csv.includes('Entry & Swing Tickets') && csv.includes('Credit Card') && csv.includes('Exact ('), 'CSV must include full expense columns');

    // Export/Import package check
    const pkgStr = window.LM_TripService.exportTripPackage(trip.id, { includeLedgerLinks: false });
    const pkg = JSON.parse(pkgStr);
    assert.strictEqual(pkg.trip.vehicleInfo.name, 'Hyundai Creta', 'Export package must include vehicleInfo snapshot');
    const imported = await window.LM_TripService.importTripPackage(pkgStr);
    assert.strictEqual(imported.wishlist.length, 1, 'Imported trip must preserve wishlist');
    assert.strictEqual(imported.packingList.length, 2, 'Imported trip must preserve packingList');
    assert.strictEqual(imported.documents.length, 1, 'Imported trip must preserve documents');
    assert.strictEqual(imported.plans[0].expenses.length, 1, 'Imported trip must preserve plan expenses');

    // TripUI Printable Statement DOM check (ensuring ₹0 bug is fixed & all sections present)
    window.LM_TripUI.openPrintableStatementModal(trip.id);
    const stmtOverlay = document.getElementById('tp_statementModalOverlay');
    assert(stmtOverlay && stmtOverlay.innerHTML.includes('tp_printable_statement_content'), 'Printable statement modal content must render');
    assert(stmtOverlay.innerHTML.includes('80,000'), 'Printable statement must show real Target Budget (not ₹0)');
    assert(stmtOverlay.innerHTML.includes('5,000'), 'Printable statement must show real Total Spent (not ₹0)');
    assert(stmtOverlay.innerHTML.includes('Finns Beach Club'), 'Printable statement must include Wishlist section');
    assert(stmtOverlay.innerHTML.includes('Universal Power Adapter'), 'Printable statement must include Packing Checklist');
    assert(stmtOverlay.innerHTML.includes('PNR-GA882'), 'Printable statement must include Document Locker');
    assert(stmtOverlay.innerHTML.includes('Hyundai Creta'), 'Printable statement must include Vehicle info');
    assert(stmtOverlay.innerHTML.includes('Keep passport copies ready'), 'Printable statement must include Trip notes');
    stmtOverlay.remove();

    // TripUI WhatsApp Share Modal & Export Hub DOM checks
    window.LM_TripUI.openWhatsAppShareModal(trip.id);
    const waOverlay = document.getElementById('tp_waShareModalOverlay');
    assert(waOverlay && waOverlay.innerHTML.includes('tp_wamode_pack'), 'WhatsApp modal must include Packing, Docs & Ideas mode');
    waOverlay.remove();

    window.LM_TripUI.exportTripModal(trip.id);
    const expOverlay = document.getElementById('tp_exportModalOverlay');
    assert(expOverlay && expOverlay.innerHTML.includes('_downloadExpensesCSV') && expOverlay.innerHTML.includes('_downloadTripPackage'), 'Export modal must include .lm_trip, CSV, TXT, ICS, PDF & WhatsApp options');
    expOverlay.remove();
  });

  // ── Phase 1: Editing, Default Share, Wishlist Filters & Analytics ───────
  await suite.it('Phase 1: supports editing plan & general expenses, defaultShare ratios, wishlist filtering/sorting, and analytics expense details', async () => {
    const trip = await window.LM_TripService.createTrip({
      name: 'Coorg Coffee Trail',
      destination: 'Madikeri, Coorg',
      startDate: '2026-12-10',
      endDate: '2026-12-12',
      persons: [
        { id: 'p_me', name: 'Jeeva', defaultShare: 2 },
        { id: 'p2', name: 'Ananya', defaultShare: 1 }
      ]
    });

    const plan = await window.LM_TripService.addPlanItem(trip.id, {
      title: 'Coffee Estate Tour',
      dayNumber: 1,
      category: 'Activity',
      estimatedCost: 2000
    });

    const pExp = await window.LM_TripService.addPlanExpense(trip.id, plan.id, {
      title: 'Tour Tickets',
      amount: 1500,
      paidBy: 'p_me',
      sharedWith: ['p_me', 'p2']
    });

    await window.LM_TripService.updatePlanExpense(trip.id, plan.id, pExp.id, {
      title: 'VIP Estate Tour & Tasting',
      amount: 3000,
      paymentMethod: 'Credit Card',
      splitType: 'shares',
      splitDetails: { p_me: 2, p2: 1 }
    });

    const updatedTrip = window.LM_TripService.getTrip(trip.id);
    assert.strictEqual(updatedTrip.plans[0].expenses[0].title, 'VIP Estate Tour & Tasting');
    assert.strictEqual(updatedTrip.plans[0].expenses[0].amount, 3000);
    assert.strictEqual(window.LM_TripService.getPersonFinancials(trip.id, 'p_me').totalShare, 2000);
    assert.strictEqual(window.LM_TripService.getPersonFinancials(trip.id, 'p2').totalShare, 1000);

    const gExp = await window.LM_TripService.addGeneralExpense(trip.id, {
      title: 'Highway Toll',
      amount: 300,
      date: '2026-12-10',
      paidBy: 'p2'
    });
    await window.LM_TripService.updateGeneralExpense(trip.id, gExp.id, {
      title: 'FASTag & Snacks',
      amount: 600,
      date: '2026-12-11',
      receiptUrl: 'data:image/png;base64,AAAA'
    });
    assert.strictEqual(updatedTrip.expenses[0].title, 'FASTag & Snacks');
    assert.strictEqual(updatedTrip.expenses[0].date, '2026-12-11');

    // Pre-filled Edit Modals + defaultShare attributes
    window.LM_TripUI.openPlanExpenseModal(trip.id, plan.id, pExp.id);
    const pOverlay = document.getElementById('tp_planExpModalOverlay');
    assert(pOverlay && pOverlay.innerHTML.includes('VIP Estate Tour &amp; Tasting'), 'Plan expense edit modal must pre-fill title');
    assert(pOverlay.innerHTML.includes('data-default-share="2"'), 'Split inputs must expose companion defaultShare');
    pOverlay.remove();

    window.LM_TripUI.openGeneralExpenseModal(trip.id, gExp.id);
    const gOverlay = document.getElementById('tp_genExpModalOverlay');
    assert(gOverlay && gOverlay.innerHTML.includes('tp_gexp_date') && gOverlay.innerHTML.includes('FASTag &amp; Snacks'), 'General expense edit modal must render date input and pre-fill values');
    gOverlay.remove();

    // Wishlist filtering & sorting
    await window.LM_TripService.addWishlistItem(trip.id, { title: 'Abbey Falls', category: 'Sightseeing', priority: 'must_do', estimatedCost: 200 });
    await window.LM_TripService.addWishlistItem(trip.id, { title: 'Raja Seat Cafe', category: 'Food', priority: 'backup', estimatedCost: 900 });

    const wishContainer = document.createElement('div');
    window.LM_TripUI.activeTripId = trip.id;
    window.LM_TripUI.wishlistPriorityFilter = 'must_do';
    window.LM_TripUI.renderWishlistTab(updatedTrip, wishContainer);
    assert(wishContainer.innerHTML.includes('Abbey Falls') && !wishContainer.innerHTML.includes('Raja Seat Cafe'), 'Wishlist priority filter must show matching items only');
    window.LM_TripUI.wishlistPriorityFilter = 'all';

    // Analytics general expenses display
    const analyticsContainer = document.createElement('div');
    window.LM_TripUI.renderAnalyticsTab(updatedTrip, analyticsContainer);
    assert(analyticsContainer.innerHTML.includes('Paid by') && analyticsContainer.innerHTML.includes('📎 Bill') && analyticsContainer.innerHTML.includes('openGeneralExpenseModal'), 'Analytics tab must display payer, split info, receipt button, and edit button for general expenses');
  });

  // ── Phase 2: Date Mapping, Schedule Conflicts & Doc Event Dates ─────────
  await suite.it('Phase 2: shifts plan dates on trip update, detects schedule time/transit conflicts, and maps doc eventDate/eventTime to iCal', async () => {
    const trip = await window.LM_TripService.createTrip({
      name: 'Mysore & Bangalore Day Plan',
      startDate: '2026-12-15',
      endDate: '2026-12-17'
    });

    const p1 = await window.LM_TripService.addPlanItem(trip.id, {
      title: 'Bangalore Palace',
      dayNumber: 1,
      time: '09:00',
      lat: 12.9988,
      lng: 77.5921
    });

    const p2 = await window.LM_TripService.addPlanItem(trip.id, {
      title: 'Bannerghatta Park',
      dayNumber: 1,
      time: '09:40', // ~22 km away (~38m transit + 20m buffer > 40m gap) -> tight_buffer!
      lat: 12.8009,
      lng: 77.5777
    });

    const p3 = await window.LM_TripService.addPlanItem(trip.id, {
      title: 'Lalbagh Stop',
      dayNumber: 1,
      time: '09:50', // 10 mins after Bannerghatta -> overlap!
      lat: 12.9507,
      lng: 77.5848
    });

    assert.strictEqual(p1.date, '2026-12-15', 'Plan date must auto-compute from trip startDate');

    // Shift trip startDate -> plan dates auto-update
    await window.LM_TripService.updateTrip(trip.id, { startDate: '2026-12-20', endDate: '2026-12-22' });
    const shifted = window.LM_TripService.getTrip(trip.id);
    assert.strictEqual(shifted.plans[0].date, '2026-12-20', 'Plan date must shift when trip startDate updates');

    // Conflict detection
    const conflicts = window.LM_TripService.detectDayScheduleConflicts(trip.id, 1);
    assert(conflicts.some(c => c.type === 'tight_buffer'), 'Must detect tight travel buffer between distant stops');
    assert(conflicts.some(c => c.type === 'overlap'), 'Must detect overlapping plan times');

    // Itinerary tab renders timing alert
    const itinContainer = document.createElement('div');
    window.LM_TripUI.renderItineraryTab(shifted, itinContainer);
    assert(itinContainer.innerHTML.includes('Schedule Timing Alert'), 'Itinerary UI must surface schedule timing alerts');

    // Document eventDate / eventTime / linkedPlanId in iCal & Statement
    await window.LM_TripService.addDocument(trip.id, {
      title: 'Return Flight BLR-MAA',
      type: 'flight',
      refCode: '6E-441',
      eventDate: '2026-12-22',
      eventTime: '18:30',
      linkedPlanId: p1.id
    });

    const ics = window.LM_TripService.generateICalendar(trip.id);
    assert(ics.includes('DTSTART:20261222T183000'), 'iCalendar must place document on its exact eventDate and eventTime');

    const waText = window.LM_TripService.generateWhatsAppText(trip.id, { mode: 'full' });
    assert(waText.includes('2026-12-22 18:30') && waText.includes('Bangalore Palace'), 'WhatsApp full export must include document eventDate/Time and linked plan');
  });

  // ── Phase 3: ReceiptVault Resolution, PDF Button & Merge Import ─────────
  await suite.it('Phase 3: resolves ReceiptVault snapshots on export, supports PDF modal download, and merges .lm_trip packages non-destructively', async () => {
    window.LM_ReceiptVault = {
      getReceipts: async () => [
        { id: 'rcpt_vault_99', fileUrl: 'https://cdn.example.com/receipts/rcpt_99.webp' }
      ]
    };

    const baseTrip = await window.LM_TripService.createTrip({
      name: 'Pondicherry Group Trip',
      startDate: '2026-12-26',
      endDate: '2026-12-28',
      persons: [
        { id: 'p_me', name: 'Jeeva' },
        { id: 'p2', name: 'Karthik' }
      ]
    });

    await window.LM_TripService.addPlanItem(baseTrip.id, { title: 'Promenade Walk', dayNumber: 1 });
    await window.LM_TripService.addGeneralExpense(baseTrip.id, {
      title: 'French Cafe Brunch',
      amount: 1200,
      date: '2026-12-26',
      paidBy: 'p_me',
      receiptId: 'rcpt_vault_99'
    });
    await window.LM_TripService.addPackingItem(baseTrip.id, { item: 'Sunglasses', category: 'gear', packed: false });

    const exportedPkgStr = await window.LM_TripService.exportTripPackageAsync(baseTrip.id);
    const exportedPkg = JSON.parse(exportedPkgStr);
    assert.strictEqual(exportedPkg.trip.expenses[0].receiptUrl, 'https://cdn.example.com/receipts/rcpt_99.webp', 'exportTripPackageAsync must resolve ReceiptVault receiptId into receiptUrl');

    // Companion adds a new person, new plan, new wishlist, marks Sunglasses packed, and adds new expense
    const companionPayload = {
      trip: {
        name: 'Pondicherry Group Trip',
        persons: [
          { id: 'c_1', name: 'Jeeva' },
          { id: 'c_2', name: 'Vikram', upiId: 'vikram@upi' }
        ],
        plans: [
          { id: 'cp_1', dayNumber: 1, title: 'Promenade Walk', expenses: [{ id: 'ce_1', title: 'Gelato', amount: 400, date: '2026-12-26', paidBy: 'c_2' }] },
          { id: 'cp_2', dayNumber: 2, title: 'Auroville Visit', expenses: [] }
        ],
        expenses: [
          { id: 'cg_1', title: 'French Cafe Brunch', amount: 1200, date: '2026-12-26', paidBy: 'c_1' },
          { id: 'cg_2', title: 'Scooter Rental', amount: 900, date: '2026-12-27', paidBy: 'c_2' }
        ],
        wishlist: [{ id: 'cw_1', title: 'Serenity Beach', category: 'Sightseeing' }],
        packingList: [
          { id: 'cpk_1', item: 'Sunglasses', category: 'gear', packed: true },
          { id: 'cpk_2', item: 'Power Bank', category: 'electronics', packed: false }
        ],
        documents: [{ id: 'cd_1', title: 'Villa Booking', type: 'hotel', refCode: 'PONDY-77' }]
      }
    };

    const merged = await window.LM_TripService.importTripPackage(companionPayload, { mode: 'merge', targetTripId: baseTrip.id });
    assert.strictEqual(merged.id, baseTrip.id, 'Merge import must update target trip in place');
    assert.strictEqual(merged.persons.length, 3, 'Merge must add Vikram without duplicating Jeeva');
    assert.strictEqual(merged.plans.length, 2, 'Merge must add Auroville Visit without duplicating Promenade Walk');
    assert.strictEqual(merged.plans[0].expenses.length, 1, 'Merge must add Gelato expense under Promenade Walk');
    assert.strictEqual(merged.expenses.length, 2, 'Merge must add Scooter Rental without duplicating French Cafe Brunch');
    assert.strictEqual(merged.wishlist.length, 1, 'Merge must add wishlist items');
    assert.strictEqual(merged.packingList.length, 2, 'Merge must add Power Bank without duplicating Sunglasses');
    assert.strictEqual(merged.packingList[0].packed, true, 'Merge must preserve packed=true state');
    assert.strictEqual(merged.documents.length, 1, 'Merge must add documents');

    // UI checks for PDF button and Import Merge selector
    window.LM_TripUI.openPrintableStatementModal(baseTrip.id);
    const stmtOverlay = document.getElementById('tp_statementModalOverlay');
    assert(stmtOverlay && stmtOverlay.innerHTML.includes('_downloadStatementPDF'), 'Printable statement modal must include Download PDF button');
    stmtOverlay.remove();

    window.LM_TripUI.openImportTripModal();
    const impOverlay = document.getElementById('tp_importModalOverlay');
    assert(impOverlay && impOverlay.innerHTML.includes('tp_import_mode') && impOverlay.innerHTML.includes('value="merge"'), 'Import modal must include Merge into Existing Trip option');
    impOverlay.remove();
  });

  // ── Accommodations & Hotel Stays Full Integration Tests ─────────────────
  await suite.it('Accommodations: manages hotel details, split payments, financials, sharing (WhatsApp/PDF/iCal/CSV), merge import, and UI without double-counting', async () => {
    const trip = await window.LM_TripService.createTrip({
      name: 'Ooty Hill Retreat',
      destination: 'Ooty, Tamil Nadu',
      startDate: '2026-12-20',
      endDate: '2026-12-23',
      budgetCap: 50000,
      persons: [
        { id: 'p_me', name: 'Jeeva', upiId: 'jeeva@upi' },
        { id: 'p2', name: 'Surya', upiId: 'surya@oksbi' }
      ]
    });

    // Reject checkOutDate < checkInDate
    let dateErr = false;
    try {
      await window.LM_TripService.addAccommodation(trip.id, {
        name: 'Invalid Stay',
        checkInDate: '2026-12-22',
        checkOutDate: '2026-12-20'
      });
    } catch (e) {
      dateErr = true;
    }
    assert(dateErr, 'Must reject check-out date earlier than check-in date');

    // Add hotel stay with all fields
    const stay = await window.LM_TripService.addAccommodation(trip.id, {
      name: 'Savoy Heritage Resort',
      propertyType: 'resort',
      checkInDate: '2026-12-20',
      checkOutDate: '2026-12-23',
      checkInTime: '14:00',
      checkOutTime: '11:00',
      address: '77 Sylks Road, Ooty',
      mapUrl: 'https://www.google.com/maps/@11.4102,76.6950,15z',
      phone: '+91 98400 12345',
      alternatePhone: '0423-2225500',
      contactName: 'Ramesh (Front Desk)',
      bookingRef: 'SAV-OOTY-552',
      roomDetails: '2 Heritage Cottages',
      mealPlan: 'breakfast',
      status: 'booked',
      totalAmount: 18000,
      attachmentUrl: 'https://bookings.example.com/savoy-552.pdf',
      notes: 'Free early check-in requested; campfire at 8 PM'
    });

    assert.strictEqual(stay.nights, 3, 'Nights must auto-calculate to 3');
    assert.strictEqual(stay.pricePerNight, 6000, 'Per night must calculate to 6000');
    assert.strictEqual(stay.lat, 11.4102, 'Coordinates must extract from Google Maps URL');

    // Log partial payment split equally between Jeeva & Surya
    const pay1 = await window.LM_TripService.addAccommodationExpense(trip.id, stay.id, {
      title: 'Hotel Advance 50%',
      amount: 9000,
      date: '2026-12-10',
      paidBy: 'p_me',
      sharedWith: ['p_me', 'p2'],
      paymentMethod: 'Credit Card'
    });

    // Update stay payment
    await window.LM_TripService.updateAccommodationExpense(trip.id, stay.id, pay1.id, {
      amount: 10000
    });

    const af = window.LM_TripService.getAccommodationFinancials(trip.id, stay.id);
    assert.strictEqual(af.paidTotal, 10000);
    assert.strictEqual(af.balanceDue, 8000);
    assert.strictEqual(af.paymentStatus, 'partial');

    // Financial rollup must NOT double-count totalAmount + paidTotal in actuals
    const fin = window.LM_TripService.getTripFinancials(trip.id);
    assert.strictEqual(fin.totalPlannedCost, 18000, 'Planned cost must include hotel totalAmount (18,000)');
    assert.strictEqual(fin.totalActualExpenses, 10000, 'Actual spent must include only logged stay payments (10,000), not double-count');
    assert.strictEqual(fin.accommodationStats.balanceDue, 8000);

    // Split & settlement math
    const settlements = window.LM_TripService.calculateSettlements(trip.id);
    assert.strictEqual(settlements.length, 1);
    assert.strictEqual(settlements[0].fromId, 'p2');
    assert.strictEqual(settlements[0].toId, 'p_me');
    assert.strictEqual(settlements[0].amount, 5000);

    // Safety guard on deletePerson when person paid an accommodation expense
    let delGuard = false;
    try {
      await window.LM_TripService.deletePerson(trip.id, 'p_me');
    } catch (e) {
      delGuard = true;
    }
    assert(delGuard, 'Cannot remove companion who paid an accommodation expense');

    // Day lookup
    const day2Stays = window.LM_TripService.getAccommodationForDay(trip.id, 2);
    assert.strictEqual(day2Stays.length, 1);
    assert.strictEqual(day2Stays[0].name, 'Savoy Heritage Resort');

    // WhatsApp all modes include hotel details
    const fullWa = window.LM_TripService.generateWhatsAppText(trip.id, { mode: 'full' });
    assert(fullWa.includes('Savoy Heritage Resort') && fullWa.includes('+91 98400 12345') && fullWa.includes('SAV-OOTY-552') && fullWa.includes('18,000') && fullWa.includes('Due: *₹8,000*'), 'Full WhatsApp share must contain all hotel details');

    const itinWa = window.LM_TripService.generateWhatsAppText(trip.id, { mode: 'itinerary_only' });
    assert(itinWa.includes('Savoy Heritage Resort') && itinWa.includes('14:00') && itinWa.includes('11:00') && itinWa.includes('+91 98400 12345'), 'Itinerary WhatsApp share must include hotel check-in/out & mobile');

    // Printable/PDF statement DOM includes hotel table
    window.LM_TripUI.openPrintableStatementModal(trip.id);
    const stmtOverlay = document.getElementById('tp_statementModalOverlay');
    assert(stmtOverlay && stmtOverlay.innerHTML.includes('Accommodations &amp; Hotel Bookings') && stmtOverlay.innerHTML.includes('Savoy Heritage Resort') && stmtOverlay.innerHTML.includes('+91 98400 12345') && stmtOverlay.innerHTML.includes('SAV-OOTY-552'), 'Printable/PDF statement must include full hotel details');
    stmtOverlay.remove();

    // iCalendar includes Check-In and Check-Out VEVENTs
    const ics = window.LM_TripService.generateICalendar(trip.id);
    assert(ics.includes('stay_in_' + stay.id) && ics.includes('DTSTART:20261220T140000'), 'ICS must include hotel check-in event');
    assert(ics.includes('stay_out_' + stay.id) && ics.includes('DTSTART:20261223T110000'), 'ICS must include hotel check-out event');

    // CSV includes stay expense
    const csv = window.LM_TripService.generateExpensesCSV(trip.id);
    assert(csv.includes('accommodation') && csv.includes('Hotel Advance 50%'), 'CSV must include accommodation expenses');

    // Export / Merge Import / Duplicate preserve accommodations
    const pkgStr = window.LM_TripService.exportTripPackage(trip.id);
    const importedNew = await window.LM_TripService.importTripPackage(pkgStr);
    assert.strictEqual(importedNew.accommodations.length, 1, 'Imported trip must preserve accommodations');
    assert.strictEqual(importedNew.accommodations[0].phone, '+91 98400 12345');

    const cloned = await window.LM_TripService.duplicateTrip(trip.id, { newName: 'Ooty 2027', resetExpenses: true });
    assert.strictEqual(cloned.accommodations.length, 1, 'Duplicate trip must preserve accommodations');
    assert.strictEqual(cloned.accommodations[0].expenses.length, 0, 'Duplicate with resetExpenses must clear stay expenses');

    // Merge mode adds new stay without duplicating existing stay
    await window.LM_TripService.importTripPackage({
      trip: {
        name: 'Ooty Hill Retreat',
        accommodations: [
          { name: 'Savoy Heritage Resort', checkInDate: '2026-12-20', checkOutDate: '2026-12-23', expenses: [{ title: 'Final Balance', amount: 8000, date: '2026-12-23', paidBy: 'p2' }] },
          { name: 'Coonoor Tea Bungalow', checkInDate: '2026-12-23', checkOutDate: '2026-12-24', totalAmount: 6000, phone: '+91 90000 33333' }
        ]
      }
    }, { mode: 'merge', targetTripId: trip.id });

    const mergedTrip = window.LM_TripService.getTrip(trip.id);
    assert.strictEqual(mergedTrip.accommodations.length, 2, 'Merge import must add new stay and merge payment into existing stay');
    assert.strictEqual(mergedTrip.accommodations[0].expenses.length, 2, 'Merge import must add Final Balance payment to existing stay');

    // UI Stays Tab, Modal, and Itinerary Stay Banner
    const staysCont = document.createElement('div');
    window.LM_TripUI.renderStaysTab(mergedTrip, staysCont);
    assert(staysCont.innerHTML.includes('Savoy Heritage Resort') && staysCont.innerHTML.includes('Coonoor Tea Bungalow') && staysCont.innerHTML.includes('tel:+91 98400 12345'), 'Stays tab must render stay cards with call & map links');

    window.LM_TripUI.openAddStayModal(trip.id, stay.id);
    const stayModal = document.getElementById('tp_stayModalOverlay');
    assert(stayModal && stayModal.innerHTML.includes('Savoy Heritage Resort') && stayModal.innerHTML.includes('SAV-OOTY-552'), 'Edit stay modal must pre-fill hotel details');
    stayModal.remove();

    const itinCont = document.createElement('div');
    window.LM_TripUI.renderItineraryTab(mergedTrip, itinCont);
    assert(itinCont.innerHTML.includes('Stay: Savoy Heritage Resort'), 'Itinerary tab must display active stay banner even before plans are added');

    await window.LM_TripService.addPlanItem(trip.id, { title: 'Botanical Gardens', dayNumber: 1, time: '10:00' });
    const itinContWithPlan = document.createElement('div');
    window.LM_TripUI.renderItineraryTab(window.LM_TripService.getTrip(trip.id), itinContWithPlan);
    assert(itinContWithPlan.innerHTML.includes('Check-In: Savoy Heritage Resort'), 'Itinerary tab must display day-level Check-In stay banner alongside plans');
  });

  // ── Split Tab Add Option, Selective Split, Timestamps & Calculation Parity ─
  await suite.it('Split Module: adds split expenses with date/time timestamps, selective persons, penny-exact parity, and partial settlement handling', async () => {
    const trip = await window.LM_TripService.createTrip({
      name: 'Pondy Split Audit',
      destination: 'Pondicherry',
      startDate: '2026-12-01',
      endDate: '2026-12-03',
      persons: [
        { id: 'p_me', name: 'Jeeva', isMainUser: true, upiId: 'jeeva@upi' },
        { id: 'p2', name: 'Arjun', upiId: 'arjun@upi' },
        { id: 'p3', name: 'Kiran', upiId: 'kiran@upi' }
      ]
    });

    // 1. Non-divisible equal split (₹100 among 3 persons -> sum must equal 100.00 exactly, zero penny drift)
    const exp1 = await window.LM_TripService.addGeneralExpense(trip.id, {
      title: 'Tea & Snacks',
      amount: 100,
      date: '2026-12-01',
      time: '09:15',
      paidBy: 'p_me',
      sharedWith: ['p_me', 'p2', 'p3'],
      splitType: 'equal',
      paymentMethod: 'UPI'
    });
    assert.strictEqual(exp1.time, '09:15', 'General/Split expense must persist time');
    assert(exp1.createdAt && exp1.updatedAt, 'Expense must log createdAt and updatedAt timestamps');

    const pfMe1 = window.LM_TripService.getPersonFinancials(trip.id, 'p_me');
    const pfP2_1 = window.LM_TripService.getPersonFinancials(trip.id, 'p2');
    const pfP3_1 = window.LM_TripService.getPersonFinancials(trip.id, 'p3');
    const sumShares1 = Math.round((pfMe1.totalShare + pfP2_1.totalShare + pfP3_1.totalShare) * 100) / 100;
    assert.strictEqual(sumShares1, 100, 'Sum of split shares must equal ₹100.00 exactly with zero penny loss');

    // 2. Selective split (only Jeeva and Arjun, excluding Kiran)
    await window.LM_TripService.addGeneralExpense(trip.id, {
      title: 'Scooter Fuel',
      amount: 600,
      date: '2026-12-01',
      time: '14:30',
      paidBy: 'p2',
      sharedWith: ['p_me', 'p2'],
      splitType: 'equal',
      paymentMethod: 'Cash'
    });

    // 3. Weighted shares on subset (only p2 and p3 in shares 2:1 -> 400 and 200, Jeeva excluded even if splitDetails had key)
    await window.LM_TripService.addGeneralExpense(trip.id, {
      title: 'Kayaking',
      amount: 600,
      date: '2026-12-02',
      time: '11:00',
      paidBy: 'p3',
      sharedWith: ['p2', 'p3'],
      splitType: 'shares',
      splitDetails: { p_me: 1, p2: 2, p3: 1 }
    });

    // Verify full module math reconciliation across all 3 travelers
    const finMe = window.LM_TripService.getPersonFinancials(trip.id, 'p_me');
    const finArjun = window.LM_TripService.getPersonFinancials(trip.id, 'p2');
    const finKiran = window.LM_TripService.getPersonFinancials(trip.id, 'p3');
    const totalPaid = Math.round((finMe.paidTotal + finArjun.paidTotal + finKiran.paidTotal) * 100) / 100;
    const totalShare = Math.round((finMe.shareTotal + finArjun.shareTotal + finKiran.shareTotal) * 100) / 100;
    const netSum = Math.round((finMe.netBalance + finArjun.netBalance + finKiran.netBalance) * 100) / 100;

    assert.strictEqual(totalPaid, 1300, 'Total paid across travelers must equal ₹1300');
    assert.strictEqual(totalShare, 1300, 'Total share across travelers must equal ₹1300');
    assert.strictEqual(netSum, 0, 'Sum of net balances across all travelers must equal 0');
    // Kiran: paid 600, share = 33.33 (Tea) + 0 (Scooter) + 200 (Kayaking) = 233.33 -> net +366.67
    assert.strictEqual(finKiran.shareTotal, 233.33);
    assert.strictEqual(finKiran.netBalance, 366.67);

    // 4. Settlement & subsequent expense (must become 'partial', NOT stay falsely 'settled')
    const trip2 = await window.LM_TripService.createTrip({
      name: 'Settlement Drift Check',
      startDate: '2026-12-05',
      endDate: '2026-12-06',
      persons: [
        { id: 'u1', name: 'Jeeva', isMainUser: true },
        { id: 'u2', name: 'Ravi' }
      ]
    });
    await window.LM_TripService.addGeneralExpense(trip2.id, {
      title: 'Cab Day 1',
      amount: 1000,
      paidBy: 'u1',
      sharedWith: ['u1', 'u2']
    });
    await window.LM_TripService.updateSettlementPayment(trip2.id, 'u2', 'u1', 500);
    let settles = window.LM_TripService.calculateSettlements(trip2.id);
    assert.strictEqual(settles[0].status, 'settled', '₹500 settlement must be marked settled');

    // Add another ₹400 expense split equally (Ravi now owes ₹700 total -> ₹200 remaining)
    await window.LM_TripService.addGeneralExpense(trip2.id, {
      title: 'Lunch Day 2',
      amount: 400,
      paidBy: 'u1',
      sharedWith: ['u1', 'u2']
    });
    settles = window.LM_TripService.calculateSettlements(trip2.id);
    assert.strictEqual(settles[0].status, 'partial', 'Adding new expense after settlement must reveal partial remaining balance');
    assert.strictEqual(settles[0].remainingAmount, 200, 'Remaining unpaid settlement must be ₹200');

    // Incremental settlement completes remaining ₹200
    await window.LM_TripService.updateSettlementPayment(trip2.id, 'u2', 'u1', 200, { incremental: true });
    settles = window.LM_TripService.calculateSettlements(trip2.id);
    assert.strictEqual(settles[0].status, 'settled', 'Incremental payment must settle full ₹700 balance');

    // 5. Split Tab UI & Modal checks: Add Split Expense button, default all checked, time input, logged history
    const splitCont = document.createElement('div');
    window.LM_TripUI.activeTripId = trip.id;
    window.LM_TripUI.renderSplitTab(window.LM_TripService.getTrip(trip.id), splitCont);
    assert(splitCont.innerHTML.includes('openSplitExpenseModal'), 'Split tab must provide Add Split Expense action');
    assert(splitCont.innerHTML.includes('Logged Payments &amp; Split Breakdown'), 'Split tab must display Logged Payments & Split Breakdown');
    assert(splitCont.innerHTML.includes('09:15') && splitCont.innerHTML.includes('14:30'), 'Split tab log must display expense timestamps');
    assert(splitCont.innerHTML.includes('Math balanced'), 'Split tab must verify group math balance');

    window.LM_TripUI.openSplitExpenseModal(trip.id);
    const splitModal = document.getElementById('tp_genExpModalOverlay');
    assert(splitModal, 'openSplitExpenseModal must open expense modal');
    assert(splitModal.innerHTML.includes('tp_gexp_date') && splitModal.innerHTML.includes('tp_gexp_time'), 'Split modal must include date and time inputs');
    assert(splitModal.innerHTML.includes('3/3 selected'), 'By default all 3 travelers must be selected');
    assert(splitModal.innerHTML.includes('_toggleAllSplitMembers'), 'Split modal must include All/None quick selection toggles');
    splitModal.remove();
  });

  await suite.it('Split Share & PDF: clearly reports who needs to pay whom, partial dues, UPI/phone, and per-person splits', async () => {
    const trip = await window.LM_TripService.createTrip({
      name: 'Coorg Roadtrip',
      destination: 'Coorg',
      startDate: '2026-12-06',
      endDate: '2026-12-08',
      persons: [
        { id: 'c1', name: 'Jeeva', phone: '9876543210', upiId: 'jeeva@okaxis', isMainUser: true },
        { id: 'c2', name: 'Arjun', phone: '9123456789', upiId: 'arjun@ybl' },
        { id: 'c3', name: 'Kiran' }
      ]
    });

    await window.LM_TripService.addGeneralExpense(trip.id, {
      title: 'Homestay',
      amount: 3000,
      date: '2026-12-06',
      time: '12:00',
      paidBy: 'c1',
      sharedWith: ['c1', 'c2', 'c3']
    });
    await window.LM_TripService.updateSettlementPayment(trip.id, 'c2', 'c1', 400);

    const settles = window.LM_TripService.calculateSettlements(trip.id);
    const arjunDebt = settles.find(s => s.fromId === 'c2');
    assert(arjunDebt, 'Arjun settlement row must exist');
    assert.strictEqual(arjunDebt.status, 'partial');
    assert.strictEqual(arjunDebt.remainingAmount, 600);
    assert.strictEqual(arjunDebt.toUpiId, 'jeeva@okaxis', 'Settlement must include creditor UPI ID');
    assert.strictEqual(arjunDebt.toPhone, '9876543210', 'Settlement must include creditor phone');

    const groupShare = window.LM_TripService.generateWhatsAppText(trip.id, { mode: 'settlement_only' });
    assert(groupShare.includes('WHO NEEDS TO PAY WHOM'), 'Group share text must have explicit Who Needs to Pay Whom section');
    assert(groupShare.includes('*Arjun* needs to pay *₹600* to *Jeeva*'), 'Group share text must highlight Arjun remaining ₹600 due to Jeeva');
    assert(groupShare.includes('jeeva@okaxis'), 'Group share text must show payee UPI ID');
    assert(groupShare.includes('PARTIAL: Paid ₹400 of ₹1,000'), 'Group share text must show partial payment breakdown');

    const arjunMsg = window.LM_TripService.generatePersonSettlementWhatsAppMessage(trip.id, 'c2');
    assert(arjunMsg.includes('WHO YOU NEED TO PAY'), 'Person share message must include Who You Need To Pay');
    assert(arjunMsg.includes('Pay *₹600* to *Jeeva*'), 'Person share message must request remaining ₹600');
    assert(arjunMsg.includes('https://') && arjunMsg.includes('pay=upi') && arjunMsg.includes('am=600'), 'Shared pay link must be clickable https:// URL with remaining ₹600');
    assert(arjunMsg.includes('Your Share: ₹1,000'), 'Itemized breakdown must show person exact share');

    // Verify URL normalization & clickable links in Share modal preview + Trip Route links
    assert.strictEqual(
      window.LM_TripService.getMapsUrl({ mapUrl: 'maps.app.goo.gl/abc123' }),
      'https://maps.app.goo.gl/abc123',
      'Maps URLs without protocol must normalize to https://'
    );
    await window.LM_TripService.addPlanItem(trip.id, {
      title: 'Abbey Falls',
      dayNumber: 1,
      location: 'Madikeri',
      mapUrl: 'maps.app.goo.gl/abbey'
    });
    const fullShare = window.LM_TripService.generateWhatsAppText(trip.id, { mode: 'full' });
    assert(fullShare.includes('Full Trip Google Maps Route'), 'Full share text must include multi-stop Google Maps route');
    assert(fullShare.includes('https://maps.app.goo.gl/abbey'), 'Plan map link must be normalized to https://');

    // Split Tab UI: Verify Split PDF button & rich settlement card
    const splitCont = document.createElement('div');
    window.LM_TripUI.renderSplitTab(window.LM_TripService.getTrip(trip.id), splitCont);
    assert(splitCont.innerHTML.includes('Split PDF'), 'Split tab must offer direct Split PDF button');
    assert(splitCont.innerHTML.includes('needs to pay'), 'Settlement card must clearly display needs to pay');
    assert(splitCont.innerHTML.includes('jeeva@okaxis'), 'Settlement card must surface creditor UPI ID');
    assert(splitCont.innerHTML.includes('Remind'), 'Settlement card must include Remind debtor button');

    // Share Modal UI: Verify recipient switcher, Split PDF shortcut & rendered clickable hyperlinks
    window.LM_TripUI.openWhatsAppShareModal(trip.id, { mode: 'settlement_only' });
    const shareModal = document.getElementById('tp_waShareModalOverlay');
    assert(shareModal, 'Share modal must open');
    assert(shareModal.innerHTML.includes('tp-wa-person-strip'), 'Share modal must include recipient switcher strip');
    assert(shareModal.innerHTML.includes('Split PDF'), 'Share modal must link to Split PDF');
    assert(shareModal.innerHTML.includes('tp_wa_rendered_preview'), 'Share modal must include clickable links preview container');
    const previewHtml = window.LM_TripUI._formatSharePreviewHtml(fullShare);
    assert(previewHtml.includes('<a href="https://') && previewHtml.includes('tp-share-clickable-link'), 'Share modal formatter must convert URLs into clickable <a> hyperlinks');
    shareModal.remove();

    // Printable / PDF Modal: Verify Splits focus mode renders detailed tables & Share PDF action
    window.LM_TripUI.openPrintableStatementModal(trip.id, { focus: 'splits' });
    const stmtModal = document.getElementById('tp_statementModalOverlay');
    assert(stmtModal, 'Statement modal must open');
    assert(stmtModal.innerHTML.includes('Who Needs to Pay Whom'), 'PDF statement must include Who Needs to Pay Whom section');
    assert(stmtModal.innerHTML.includes('GROUP TOTALS:'), 'PDF statement must show GROUP TOTALS reconciliation row');
    assert(stmtModal.innerHTML.includes('Partial: ₹400 paid'), 'PDF statement must show partial settlement details');
    assert(stmtModal.innerHTML.includes('jeeva@okaxis'), 'PDF statement must display creditor UPI ID');
    assert(stmtModal.innerHTML.includes('_shareStatementPDF'), 'PDF statement modal must include Share PDF button');
    stmtModal.remove();
  });

  await suite.it('Vector PDF Export & Neat WhatsApp Compact Format: generates valid PDF without html2canvas and keeps WhatsApp text clean', async () => {
    const trip = await window.LM_TripService.createTrip({
      name: 'Munnar Tea Escape',
      destination: 'Munnar, Kerala',
      startDate: '2026-12-26',
      endDate: '2026-12-28',
      budgetCap: 25000,
      notes: 'Carry warm jackets for morning mist',
      persons: [
        { id: 'm1', name: 'Jeeva', phone: '9876543210', upiId: 'jeeva@upi', isMainUser: true },
        { id: 'm2', name: 'Divya', phone: '9988776655', upiId: 'divya@oksbi' },
        { id: 'm3', name: 'Suresh' }
      ]
    });

    await window.LM_TripService.addAccommodation(trip.id, {
      name: 'Tea County Resort',
      checkInDate: '2026-12-26',
      checkOutDate: '2026-12-28',
      phone: '04865-230460',
      bookingRef: 'TCR-882',
      totalAmount: 9000
    });
    await window.LM_TripService.addPlanItem(trip.id, {
      dayNumber: 1,
      time: '09:00',
      title: 'Eravikulam National Park',
      location: 'Rajamalai',
      estimatedCost: 1500
    });
    await window.LM_TripService.addGeneralExpense(trip.id, {
      title: 'Resort & Cab Advance',
      amount: 6000,
      date: '2026-12-26',
      time: '10:30',
      paidBy: 'm1',
      sharedWith: ['m1', 'm2', 'm3']
    });
    await window.LM_TripService.addPackingItem(trip.id, { item: 'Sweater', category: 'clothing', packed: true });
    await window.LM_TripService.addDocument(trip.id, { title: 'Resort Voucher', type: 'hotel', refCode: 'TCR-882' });

    // 1. Neat & simple WhatsApp text (no heavy divider bars or corporate jargon)
    const cleanGroupMsg = window.LM_TripService.generateWhatsAppText(trip.id, { mode: 'settlement_only' });
    assert(!cleanGroupMsg.includes('━━━━'), 'WhatsApp text must not contain heavy divider bars');
    assert(!cleanGroupMsg.includes('Executive Travel & Financial Audit Report'), 'WhatsApp text must avoid corporate jargon');
    assert(cleanGroupMsg.includes('*WHO NEEDS TO PAY WHOM*') && cleanGroupMsg.includes('*EACH PERSON SUMMARY*'), 'WhatsApp split message must use clear plain-language sections');
    assert(cleanGroupMsg.includes('Equal (All 3 · ₹2,000 each)'), 'Equal splits must be summarized cleanly without repeating every member');

    // 2. Compact WhatsApp mode hides itemized expenses & long pay links
    const compactMsg = window.LM_TripService.generateWhatsAppText(trip.id, { mode: 'settlement_only', compact: true });
    assert(compactMsg.includes('*Divya* needs to pay *₹2,000* to *Jeeva*'), 'Compact WhatsApp message must retain exact payment instructions');
    assert(compactMsg.includes('UPI: jeeva@upi'), 'Compact WhatsApp message must keep UPI ID');
    assert(!compactMsg.includes('pay=upi'), 'Compact WhatsApp message must omit long query URLs');
    assert(!compactMsg.includes('*EXPENSES ('), 'Compact WhatsApp message must omit itemized expense dump');

    // Share modal includes Short & Neat compact toggle
    window.LM_TripUI.openWhatsAppShareModal(trip.id, { mode: 'settlement_only' });
    const shareOv = document.getElementById('tp_waShareModalOverlay');
    assert(shareOv && shareOv.innerHTML.includes('tp_wa_compact_btn'), 'Share modal must expose Short & Neat toggle');
    window.LM_TripUI._toggleCompactShare(trip.id);
    const previewVal = document.getElementById('tp_wa_preview_box')?.value || '';
    assert(!previewVal.includes('pay=upi'), 'Toggling Short & Neat must update preview to compact output');
    shareOv.remove();

    // 3. Real jsPDF Vector PDF generation (no html2canvas required)
    const fs = require('fs');
    const path = require('path');
    const prevJsPdf = window.jspdf;
    const prevHtml2Canvas = window.html2canvas;
    const prevAndroid = window.AndroidBridge;
    try {
      const jspdfLib = require(path.resolve(__dirname, '../assets/vendor/jspdf.umd.min.js'));
      window.jspdf = jspdfLib;
      delete window.html2canvas; // Prove PDF export works 100% without html2canvas

      const fullDoc = window.LM_TripUI._buildTripPdfDoc(trip.id, 'full');
      assert(fullDoc, '_buildTripPdfDoc must build full PDF using jsPDF');
      const fullRaw = fullDoc.output();
      assert(fullRaw.startsWith('%PDF-'), 'Full PDF output must be a valid %PDF document');
      assert(fullRaw.includes('Munnar Tea Escape') && fullRaw.includes('Rs. 6,000'), 'Full PDF must contain trip title and sanitized Rs. currency amounts');
      assert(!fullRaw.includes('₹'), 'PDF output must not contain raw unrenderable ₹ glyph');

      const splitDoc = window.LM_TripUI._buildTripPdfDoc(trip.id, 'splits');
      assert(splitDoc, '_buildTripPdfDoc must build splits PDF using jsPDF');
      const splitRaw = splitDoc.output();
      assert(splitRaw.startsWith('%PDF-') && splitRaw.includes('SPLIT & SETTLEMENT STATEMENT'), 'Splits PDF must be a valid %PDF settlement statement');

      // Verify AndroidBridge.saveExportFile delivery path on APK
      let bridgedFile = null;
      window.AndroidBridge = {
        saveExportFile: (b64, fileName, mime, shareSheet, cbId) => {
          bridgedFile = { b64Len: (b64 || '').length, fileName, mime, shareSheet };
          if (cbId && typeof window[cbId] === 'function') {
            window[cbId](JSON.stringify({ status: 'success', fileName }));
          }
        }
      };
      await window.LM_TripUI._downloadStatementPDF(trip.id, 'splits');
      assert(bridgedFile && bridgedFile.b64Len > 500 && bridgedFile.fileName === 'Munnar_Tea_Escape_split_settlements.pdf' && bridgedFile.mime === 'application/pdf', 'PDF download must deliver valid base64 PDF to AndroidBridge.saveExportFile');
    } finally {
      window.jspdf = prevJsPdf;
      window.html2canvas = prevHtml2Canvas;
      window.AndroidBridge = prevAndroid;
    }

    // 4. Android MainActivity.java must expose DownloadListener, saveExportFile & printCurrentPage
    const mainJava = fs.readFileSync(path.resolve(__dirname, '../android/app/src/main/java/com/jeeva/ledgermate/MainActivity.java'), 'utf8');
    assert(mainJava.includes('setDownloadListener') && mainJava.includes('saveExportFile') && mainJava.includes('printCurrentPage'), 'Android MainActivity.java must handle blob downloads, native export saving, and WebView printing');
  });

  await suite.it('Mobile Comfort, Plain UI, Touch Reordering & UPI Safety Guard: works cleanly across devices', async () => {
    // 1. Empty trip shows Quick Start 3-step guide + clean workspace header with More menu
    const freshTrip = await window.LM_TripService.createTrip({
      name: 'Hampi Heritage Walk',
      destination: 'Hampi',
      startDate: '2026-12-28',
      endDate: '2026-12-30',
      persons: [
        { id: 'h1', name: 'Me', isMainUser: true },
        { id: 'h2', name: 'Vikram' } // Intentionally no upiId
      ]
    });

    const wsCont = document.createElement('div');
    window.LM_TripUI.activeTripId = freshTrip.id;
    window.LM_TripUI.renderTripWorkspace(freshTrip.id, wsCont);
    assert(wsCont.innerHTML.includes('Quick Start') && wsCont.innerHTML.includes('tp_more_dropdown'), 'Workspace must show Quick Start on fresh trip and group secondary actions into More menu');
    assert(wsCont.innerHTML.includes('Budget Left'), 'KPIs must use plain-language labels');

    // 2. Touch reordering (movePlanOrder up/down)
    const p1 = await window.LM_TripService.addPlanItem(freshTrip.id, { title: 'Virupaksha Temple', dayNumber: 1 });
    const p2 = await window.LM_TripService.addPlanItem(freshTrip.id, { title: 'Vittala Temple', dayNumber: 1 });
    const movedUp = await window.LM_TripService.movePlanOrder(freshTrip.id, p2.id, 'up');
    assert.strictEqual(movedUp, true, 'movePlanOrder must swap plan up');
    const reordered = window.LM_TripService.getTrip(freshTrip.id).plans;
    assert.strictEqual(reordered[0].id, p2.id, 'Vittala Temple must now be first on Day 1');

    const itinCont = document.createElement('div');
    window.LM_TripUI.renderItineraryTab(window.LM_TripService.getTrip(freshTrip.id), itinCont);
    assert(itinCont.innerHTML.includes('_movePlanStep') && itinCont.innerHTML.includes('Optimize Order'), 'Itinerary tab must render touch ▲/▼ reorder buttons and Optimize Order');

    // 3. Analytics mobile cards + responsive modals
    const anaCont = document.createElement('div');
    window.LM_TripUI.renderAnalyticsTab(window.LM_TripService.getTrip(freshTrip.id), anaCont);
    assert(anaCont.innerHTML.includes('tp-mobile-variance-cards') && anaCont.innerHTML.includes('Plan Cost Breakdown'), 'Analytics must render mobile variance cards alongside table');

    window.LM_TripUI.openAddTripModal();
    const tripMdl = document.getElementById('tp_tripModalOverlay');
    assert(tripMdl && tripMdl.innerHTML.includes('tp-optional-details'), 'Add Trip modal must group advanced fields under More Options');
    tripMdl.remove();

    window.LM_TripUI.openAddPlanModal(freshTrip.id);
    const planMdl = document.getElementById('tp_planModalOverlay');
    assert(planMdl && planMdl.innerHTML.includes('tp-modal-box') && planMdl.innerHTML.includes('tp-modal-scroll-body'), 'Add Plan modal must use responsive scrollable modal wrapper');
    planMdl.remove();

    // 4. UPI Safety Guard when payee has no upiId (never fallback to trip.settle@upi or payee@upi)
    await window.LM_TripService.addGeneralExpense(freshTrip.id, {
      title: 'Auto Rickshaw',
      amount: 400,
      paidBy: 'h2',
      sharedWith: ['h1', 'h2']
    });
    const noUpiUrl = window.LM_TripService.getUpiIntentUrl(freshTrip.id, 'h2', 200, freshTrip.name, 'h1');
    assert.strictEqual(noUpiUrl, '', 'getUpiIntentUrl must return empty string when payee has no UPI ID instead of dummy VPA');

    const splitCont = document.createElement('div');
    window.LM_TripUI.renderSplitTab(window.LM_TripService.getTrip(freshTrip.id), splitCont);
    assert(splitCont.innerHTML.includes('Add UPI ID') && !splitCont.innerHTML.includes('trip.settle@upi'), 'Split card must prompt to Add UPI ID when missing instead of fake VPA');

    window.LM_TripUI.openUpiQrModal('Me', 'Vikram', 200, freshTrip.name, freshTrip.id, 'h2');
    const qrModal = document.getElementById('tp_upiQrModalOverlay');
    assert(qrModal && qrModal.innerHTML.includes('UPI ID Needed') && !qrModal.innerHTML.includes('payee@upi'), 'QR modal must ask to add UPI ID rather than rendering fake payee@upi QR');
    qrModal.remove();
  });

  await suite.it('Partial Settlement & Collection: installment tracking, progress bar, modal chips, and single-entry undo', async () => {
    const ledgerTxs = [];
    const revertedTxIds = [];
    const prevInterlink = window.LM_InterlinkEngine;
    window.LM_InterlinkEngine = {
      recordInterlinkedTx: async (params) => {
        const tx = { id: `tx_ps_${ledgerTxs.length + 1}`, ...params };
        ledgerTxs.push(tx);
        return tx;
      },
      revertInterlinkedTx: async (txId) => {
        revertedTxIds.push(txId);
      }
    };

    try {
      const trip = await window.LM_TripService.createTrip({
        name: 'Coorg Coffee Break',
        startDate: '2026-12-28',
        endDate: '2026-12-30',
        persons: [
          { id: 'c_me', name: 'Jeeva', isMainUser: true, upiId: 'jeeva@upi' },
          { id: 'c_bob', name: 'Bob', phone: '9876543210' }
        ]
      });

      // Jeeva pays ₹2,000 shared equally -> Bob owes Jeeva ₹1,000
      await window.LM_TripService.addGeneralExpense(trip.id, {
        title: 'Homestay',
        amount: 2000,
        paidBy: 'c_me',
        sharedWith: ['c_me', 'c_bob']
      });

      const splitBefore = document.createElement('div');
      window.LM_TripUI.renderSplitTab(window.LM_TripService.getTrip(trip.id), splitBefore);
      assert(splitBefore.innerHTML.includes('Part Collect') && splitBefore.innerHTML.includes('Collect Full'), 'Split card must expose both Part Collect and Collect Full choices');

      // Partial collection modal inspection
      window.LM_TripUI.openPartialSettlementModal(trip.id, 'c_bob', 'c_me');
      const psModal = document.getElementById('tp_partialSettleOverlay');
      assert(psModal && psModal.innerHTML.includes('Partial Collection') && psModal.innerHTML.includes('data-ps-amt='), 'Partial modal must render Partial Collection title and quick percentage chips');
      psModal.remove();

      // Step 1: Collect ₹400 partial out of ₹1,000
      await window.LM_TripService.updateSettlementPayment(trip.id, 'c_bob', 'c_me', 400, {
        incremental: true,
        totalExpected: 1000,
        date: '2026-12-29',
        paymentMode: 'UPI',
        note: 'First GPay part',
        linkToCentralLedger: true,
        account: 'HDFC'
      });

      let computed = window.LM_TripService.calculateSettlements(trip.id);
      assert.strictEqual(computed[0].status, 'partial', 'First ₹400 out of ₹1,000 must stay partial');
      assert.strictEqual(computed[0].settledAmount, 400);
      assert.strictEqual(computed[0].remainingAmount, 600);
      assert.strictEqual(computed[0].payments.length, 1);

      const splitPartial = document.createElement('div');
      window.LM_TripUI.renderSplitTab(window.LM_TripService.getTrip(trip.id), splitPartial);
      assert(splitPartial.innerHTML.includes('PARTIAL COLLECTED') && splitPartial.innerHTML.includes('tp-settlement-prog') && splitPartial.innerHTML.includes('deleteSettlementInstallment'), 'Partial split card must display PARTIAL COLLECTED badge, progress bar & installment undo chip');

      // Step 2: Collect remaining ₹600 -> fully settled
      await window.LM_TripService.updateSettlementPayment(trip.id, 'c_bob', 'c_me', 600, {
        incremental: true,
        totalExpected: 1000,
        date: '2026-12-30',
        paymentMode: 'Cash',
        linkToCentralLedger: true,
        account: 'Cash'
      });
      computed = window.LM_TripService.calculateSettlements(trip.id);
      assert.strictEqual(computed[0].status, 'settled', 'Collecting remaining ₹600 must settle in full');
      assert.strictEqual(computed[0].settledAmount, 1000);
      assert.strictEqual(computed[0].remainingAmount, 0);
      assert.strictEqual(computed[0].payments.length, 2);
      assert.strictEqual(ledgerTxs.length, 2);

      // Step 3: Undo ONLY the second installment -> back to ₹400 partial & ₹600 remaining
      const secondId = computed[0].payments[1].id;
      await window.LM_TripService.deleteSettlementInstallment(trip.id, 'c_bob', 'c_me', secondId);
      computed = window.LM_TripService.calculateSettlements(trip.id);
      assert.strictEqual(computed[0].status, 'partial');
      assert.strictEqual(computed[0].settledAmount, 400);
      assert.strictEqual(computed[0].remainingAmount, 600);
      assert.strictEqual(revertedTxIds.length, 1);

      // Step 4: Full resetSettlementPayment reverts remaining first tx too
      await window.LM_TripService.resetSettlementPayment(trip.id, 'c_bob', 'c_me');
      computed = window.LM_TripService.calculateSettlements(trip.id);
      assert.strictEqual(computed[0].status, 'pending');
      assert.strictEqual(revertedTxIds.length, 2, 'Resetting settlement must revert all linked installment transactions');
    } finally {
      window.LM_InterlinkEngine = prevInterlink;
    }
  });

  await suite.it('Traveler Directory & Personal Balances: live sync with partial/full settlements, flipped expenses & WhatsApp/PDF', async () => {
    const trip = await window.LM_TripService.createTrip({
      name: 'Munnar Sync Check',
      startDate: '2026-12-28',
      endDate: '2026-12-30',
      persons: [
        { id: 'ms_me', name: 'Jeeva', isMainUser: true },
        { id: 'ms_bob', name: 'Bob' }
      ]
    });

    // 1. Jeeva pays ₹2,000 shared 50/50 -> Jeeva +₹1,000, Bob -₹1,000
    await window.LM_TripService.addGeneralExpense(trip.id, {
      title: 'Cottage',
      amount: 2000,
      paidBy: 'ms_me',
      sharedWith: ['ms_me', 'ms_bob']
    });

    // 2. Partial collection ₹400 -> Traveler Directory updates live to +₹600 / -₹600 with settled pill
    await window.LM_TripService.updateSettlementPayment(trip.id, 'ms_bob', 'ms_me', 400, {
      incremental: true,
      totalExpected: 1000
    });
    let pfMe = window.LM_TripService.getPersonFinancials(trip.id, 'ms_me');
    let pfBob = window.LM_TripService.getPersonFinancials(trip.id, 'ms_bob');
    assert.strictEqual(pfMe.rawNetBalance, 1000);
    assert.strictEqual(pfMe.settledReceived, 400);
    assert.strictEqual(pfMe.netBalance, 600, 'Jeeva netBalance must drop to ₹600 after ₹400 partial collection');
    assert.strictEqual(pfBob.settledPaid, 400);
    assert.strictEqual(pfBob.netBalance, -600, 'Bob netBalance must update to -₹600 after ₹400 partial payment');

    const splitDirEl = document.createElement('div');
    window.LM_TripUI.renderSplitTab(window.LM_TripService.getTrip(trip.id), splitDirEl);
    assert(splitDirEl.innerHTML.includes('+₹600 (Gets back)') && splitDirEl.innerHTML.includes('-₹600 (Owes group)'), 'Traveler Directory must show live +₹600 and -₹600 balances');
    assert(splitDirEl.innerHTML.includes('Collected ₹400') && splitDirEl.innerHTML.includes('Settled paid ₹400'), 'Traveler cards must show settled transfer pills');

    // Companion with recorded settlement cannot be accidentally deleted
    let delErr = null;
    try {
      await window.LM_TripService.deletePerson(trip.id, 'ms_bob');
    } catch (e) { delErr = e; }
    assert(delErr && delErr.message.includes('recorded settlement'), 'deletePerson must block removing companion with active settlement');

    // 3. markAllSettled settles remaining ₹600 while preserving prior payments[], and updates Directory + WhatsApp to ₹0 Settled
    await window.LM_TripService.markAllSettled(trip.id);
    const curTrip = window.LM_TripService.getTrip(trip.id);
    assert.strictEqual(curTrip.settlements[0].payments.length, 1, 'markAllSettled must preserve prior installment log');

    pfMe = window.LM_TripService.getPersonFinancials(trip.id, 'ms_me');
    pfBob = window.LM_TripService.getPersonFinancials(trip.id, 'ms_bob');
    assert.strictEqual(pfMe.netBalance, 0, 'Jeeva balance must become ₹0 after full settlement');
    assert.strictEqual(pfBob.netBalance, 0, 'Bob balance must become ₹0 after full settlement');

    const splitSettledEl = document.createElement('div');
    window.LM_TripUI.renderSplitTab(curTrip, splitSettledEl);
    assert(splitSettledEl.innerHTML.includes('₹0 (Settled)'), 'Traveler Directory must display ₹0 (Settled) after settling');

    const waBob = window.LM_TripService.generatePersonSettlementWhatsAppMessage(trip.id, 'ms_bob');
    assert(waBob.includes('All settled (₹0)'), 'WhatsApp summary must report All settled (₹0) after full settlement');

    // 4. Post-settlement direction flip: Bob now pays ₹3,000 hotel shared 50/50 -> Jeeva owes Bob ₹1,500
    await window.LM_TripService.addGeneralExpense(trip.id, {
      title: 'Luxury Hotel',
      amount: 3000,
      paidBy: 'ms_bob',
      sharedWith: ['ms_me', 'ms_bob']
    });
    const flipped = window.LM_TripService.calculateSettlements(trip.id);
    const pendingFlip = flipped.find(s => s.status !== 'settled');
    assert(pendingFlip && pendingFlip.fromId === 'ms_me' && pendingFlip.toId === 'ms_bob' && pendingFlip.remainingAmount === 1500, 'Post-settlement hotel expense must accurately flip debt to Jeeva -> Bob ₹1,500');

    // 5. Full Settlement Modal (no native confirm) + Undo All Settled + Traveler Filter
    window.LM_TripUI.openPartialSettlementModal(trip.id, 'ms_me', 'ms_bob', { fullMode: true });
    const fullSettleMdl = document.getElementById('tp_partialSettleOverlay');
    assert(fullSettleMdl && fullSettleMdl.innerHTML.includes('Full Settlement') && fullSettleMdl.innerHTML.includes('value="1500"'), 'Full mode modal must prefill full balance with account picker');
    fullSettleMdl.remove();

    // Tap-a-traveler filter shows filter banner
    window.LM_TripUI.splitPersonFilter = 'ms_bob';
    const filteredSplitEl = document.createElement('div');
    window.LM_TripUI.renderSplitTab(window.LM_TripService.getTrip(trip.id), filteredSplitEl);
    assert(filteredSplitEl.innerHTML.includes('tp-person-filter-banner') && filteredSplitEl.innerHTML.includes('Filtered by Bob'), 'Traveler filter must show active filter banner');
    window.LM_TripUI.splitPersonFilter = null;

    // Undo All Settled button appears when all settled & resetAllSettlements clears all
    await window.LM_TripService.markAllSettled(trip.id);
    const undoBtnEl = document.createElement('div');
    window.LM_TripUI.renderSplitTab(window.LM_TripService.getTrip(trip.id), undoBtnEl);
    assert(undoBtnEl.innerHTML.includes('Undo All Settled'), 'Header must switch to Undo All Settled when all debts are cleared');

    await window.LM_TripService.resetAllSettlements(trip.id);
    assert.strictEqual(window.LM_TripService.getTrip(trip.id).settlements.length, 0, 'resetAllSettlements must clear all settlements');
  });

  suite.summary();
})();
