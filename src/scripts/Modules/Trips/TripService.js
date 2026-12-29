/**
 * LedgerMate – TripService.js
 * ──────────────────────────────────────────────────────────────────
 * Core service managing Trip Planner business logic & persistence:
 * 1. Trip CRUD & Lifecycle (Wishlist, Planning, Booked, Ongoing, Completed)
 * 2. Seen & Discovered Places Collector (Bucket List / Ideas from reels, blogs, maps)
 * 3. Day-by-Day & Stage Itinerary Plans
 * 4. Granular Per-Plan Expense Tracking (Estimated vs Actual, Variance Math)
 * 5. Interlinking with Central Ledger (Bank accounts, Credit cards)
 * 6. Minimum Cash-Flow Group Debt Simplification
 *
 * Exposes: window.LM_TripService
 * ──────────────────────────────────────────────────────────────────
 */

(function () {
  'use strict';

  const STORE_NAME = 'trips';

  function _getProfileId() {
    return window.LM_Auth?.getCurrentUserId?.() || 'default';
  }

  function _todayISO() {
    if (typeof window !== 'undefined' && window.DateUtils && typeof window.DateUtils.todayISO === 'function') {
      return window.DateUtils.todayISO();
    }
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function _nowTimeHHMM() {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function _generateId(prefix) {
    return (prefix || 'id') + '_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
  }

  function _round2(n) {
    return Math.round((Number(n) || 0) * 100) / 100;
  }

  function _fmtINR(num) {
    if (typeof fmtINR === 'function') return fmtINR(num);
    const n = Number(num) || 0;
    return '₹' + Math.round(n).toLocaleString('en-IN');
  }

  function _normalizePersonList(rawPersons, existingPersons = []) {
    const existingById = new Map();
    const existingByName = new Map();
    (existingPersons || []).forEach(ep => {
      if (!ep) return;
      if (ep.id) existingById.set(String(ep.id), ep);
      if (ep.name) existingByName.set(String(ep.name).trim().toLowerCase(), ep);
    });

    let list = [];
    if (Array.isArray(rawPersons)) {
      list = rawPersons.map((p, idx) => {
        if (typeof p === 'string') {
          const name = p.trim();
          if (!name) return null;
          const prev = existingByName.get(name.toLowerCase());
          return prev ? Object.assign({}, prev, { name }) : { id: 'p_' + (idx + 1), name };
        }
        if (p && typeof p === 'object' && p.name) {
          const name = String(p.name).trim();
          if (!name) return null;
          const pid = p.id || ('p_' + (idx + 1));
          const prev = (p.id && existingById.get(String(p.id))) || existingByName.get(name.toLowerCase()) || {};
          return Object.assign({}, prev, p, {
            id: prev.id || pid,
            name,
            phone: p.phone !== undefined ? String(p.phone).trim() : (prev.phone || ''),
            upiId: (p.upiId !== undefined || p.upi !== undefined) ? String(p.upiId || p.upi || '').trim() : (prev.upiId || ''),
            avatarEmoji: p.avatarEmoji || prev.avatarEmoji || '👤',
            defaultShare: p.defaultShare !== undefined ? (Number(p.defaultShare) || 1) : (prev.defaultShare || 1)
          });
        }
        return null;
      }).filter(Boolean);
    } else if (typeof rawPersons === 'string') {
      list = rawPersons.split(',').map((s, idx) => {
        const name = s.trim();
        if (!name) return null;
        const prev = existingByName.get(name.toLowerCase());
        return prev ? Object.assign({}, prev, { name }) : { id: 'p_' + (idx + 1), name };
      }).filter(Boolean);
    }

    return list.length ? list : [{ id: 'p1', name: 'You' }];
  }

  function _computeDayDateISO(startDate, dayNumber) {
    if (!startDate || typeof startDate !== 'string') return '';
    const match = startDate.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return '';
    const d = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    d.setUTCDate(d.getUTCDate() + Math.max(0, (Number(dayNumber) || 1) - 1));
    return d.toISOString().split('T')[0];
  }

  function _escapeICalText(str) {
    if (!str) return '';
    return String(str)
      .replace(/\\/g, '\\\\')
      .replace(/\r?\n/g, '\\n')
      .replace(/,/g, '\\,')
      .replace(/;/g, '\\;');
  }

  function _escapeCsvCell(val) {
    const s = val === null || val === undefined ? '' : String(val);
    if (/[",\r\n]/.test(s)) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  const DEFAULT_FX_RATES = {
    INR: 1.0,
    USD: 86.5,
    EUR: 92.0,
    GBP: 110.5,
    AED: 23.55,
    THB: 2.55,
    SGD: 65.2,
    JPY: 0.58,
    IDR: 0.0055,
    CAD: 63.8,
    AUD: 57.2
  };

  const CURRENCY_SYMBOLS = {
    INR: '₹',
    USD: '$',
    EUR: '€',
    GBP: '£',
    AED: 'AED ',
    THB: '฿',
    SGD: 'S$',
    JPY: '¥',
    IDR: 'Rp ',
    CAD: 'C$',
    AUD: 'A$'
  };

  try {
    if (typeof localStorage !== 'undefined') {
      const cachedFx = localStorage.getItem('lm_cached_fx_rates');
      if (cachedFx) {
        const parsed = JSON.parse(cachedFx);
        if (parsed && parsed.rates) Object.assign(DEFAULT_FX_RATES, parsed.rates);
      }
    }
  } catch (e) {}

  const WMO_WEATHER_MAP = {
    0: { emoji: '☀️', desc: 'Clear sky' },
    1: { emoji: '🌤️', desc: 'Mainly clear' },
    2: { emoji: '⛅', desc: 'Partly cloudy' },
    3: { emoji: '☁️', desc: 'Overcast' },
    45: { emoji: '🌫️', desc: 'Fog' },
    48: { emoji: '🌫️', desc: 'Depositing rime fog' },
    51: { emoji: '🌦️', desc: 'Light drizzle' },
    53: { emoji: '🌦️', desc: 'Moderate drizzle' },
    55: { emoji: '🌧️', desc: 'Dense drizzle' },
    61: { emoji: '🌧️', desc: 'Slight rain' },
    63: { emoji: '🌧️', desc: 'Moderate rain' },
    65: { emoji: '🌧️', desc: 'Heavy rain' },
    71: { emoji: '🌨️', desc: 'Slight snow' },
    73: { emoji: '🌨️', desc: 'Moderate snow' },
    75: { emoji: '❄️', desc: 'Heavy snow' },
    80: { emoji: '🌦️', desc: 'Rain showers' },
    81: { emoji: '🌧️', desc: 'Moderate rain showers' },
    82: { emoji: '⛈️', desc: 'Violent rain showers' },
    95: { emoji: '⛈️', desc: 'Thunderstorm' },
    96: { emoji: '⛈️', desc: 'Thunderstorm with hail' },
    99: { emoji: '⛈️', desc: 'Heavy thunderstorm' }
  };

  function _fmtCurrency(amount, currency = 'INR') {
    const curr = (currency || 'INR').toUpperCase();
    if (typeof window !== 'undefined' && window.LM_FX && typeof window.LM_FX.format === 'function') {
      try {
        return window.LM_FX.format(amount, curr);
      } catch (e) {}
    }
    const sym = CURRENCY_SYMBOLS[curr] || (curr + ' ');
    const n = Number(amount) || 0;
    if (curr === 'INR') {
      return _fmtINR(n);
    }
    return sym + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  const PACKING_PRESETS = {
    beach: [
      { item: 'Swimwear / Beach Outfits', category: 'clothing' },
      { item: 'Sunscreen Lotion (SPF 50+)', category: 'toiletries' },
      { item: 'Polarized Sunglasses', category: 'gear' },
      { item: 'Quick-Dry Beach Towel & Flip-Flops', category: 'clothing' },
      { item: 'Waterproof Phone Pouch', category: 'electronics' },
      { item: 'Aloe Vera / After-Sun Gel', category: 'toiletries' },
      { item: 'Sun Hat / Beach Cap', category: 'clothing' },
      { item: 'Power Bank & Water-Resistant Speaker', category: 'electronics' }
    ],
    trek: [
      { item: 'Trekking Boots & Extra Socks', category: 'clothing' },
      { item: 'Thermal Innerwear & Fleece Jacket', category: 'clothing' },
      { item: 'Waterproof Rain Poncho / Windcheater', category: 'gear' },
      { item: 'Headlamp & Spare Batteries', category: 'electronics' },
      { item: 'Hydration Flask & Water Purification Drops', category: 'gear' },
      { item: 'First Aid Kit & Blister Tape', category: 'medical' },
      { item: 'Energy Bars & Electrolyte Packets (ORS)', category: 'medical' },
      { item: 'Trekking Pole & Daypack', category: 'gear' }
    ],
    international: [
      { item: 'Passport & Physical Visa Copies', category: 'documents' },
      { item: 'Forex Multi-Currency Card & Local Cash', category: 'documents' },
      { item: 'Universal Travel Power Adapter', category: 'electronics' },
      { item: 'e-SIM / Roaming Package Setup', category: 'electronics' },
      { item: 'Travel Insurance Policy Copy', category: 'documents' },
      { item: 'Prescription Medicines with Doctor Note', category: 'medical' },
      { item: 'Noise-Cancelling Headphones', category: 'electronics' },
      { item: 'Memory Foam Neck Pillow', category: 'gear' }
    ],
    roadtrip: [
      { item: 'Driving License, Vehicle RC & Insurance', category: 'documents' },
      { item: 'Fastag Balance Recharged', category: 'documents' },
      { item: 'Tubeless Tyre Puncture Kit & Electric Pump', category: 'gear' },
      { item: 'Car Mobile Mount & Fast Car Charger', category: 'electronics' },
      { item: 'Thermos Flask & Roadside Snacks', category: 'gear' },
      { item: 'Motion Sickness / Vomistop Tablets', category: 'medical' },
      { item: 'Emergency High-Beam Torch & Jumper Cables', category: 'gear' }
    ],
    general: [
      { item: 'Daily Clothes & Undergarments', category: 'clothing' },
      { item: 'Toothbrush, Toothpaste & Floss', category: 'toiletries' },
      { item: 'Shampoo, Body Wash & Moisturizer', category: 'toiletries' },
      { item: 'Mobile Charger & Cables', category: 'electronics' },
      { item: 'Emergency Meds (Paracetamol, Antacid, Band-Aids)', category: 'medical' },
      { item: 'Government ID Proof (Aadhaar / Voter ID)', category: 'documents' },
      { item: 'Cash Wallet & Primary Credit Cards', category: 'documents' }
    ]
  };

  const TripService = {
    DEFAULT_FX_RATES: DEFAULT_FX_RATES,
    CURRENCY_SYMBOLS: CURRENCY_SYMBOLS,
    PACKING_PRESETS: PACKING_PRESETS,
    fmtCurrency: _fmtCurrency,
    // ─────────────────────────────────────────────────────────────
    // 1. STATE & PERSISTENCE
    // ─────────────────────────────────────────────────────────────
    getTrips: function () {
      if (typeof state === 'object' && Array.isArray(state.trips)) {
        return state.trips;
      }
      return [];
    },

    getTrip: function (tripId) {
      const trips = this.getTrips();
      return trips.find(t => String(t.id) === String(tripId)) || null;
    },

    getTripById: function (tripId) {
      return this.getTrip(tripId);
    },

    saveTripToDB: async function (trip) {
      if (!trip || !trip.id) throw new Error('[TripService] Invalid trip object');
      trip.updatedAt = new Date().toISOString();

      if (typeof put === 'function') {
        try {
          await put(STORE_NAME, trip);
        } catch (e) {
          console.warn('[TripService] IndexedDB put error:', e);
        }
      }

      // Update in-memory state
      if (typeof state === 'object') {
        if (!Array.isArray(state.trips)) state.trips = [];
        const idx = state.trips.findIndex(t => String(t.id) === String(trip.id));
        if (idx > -1) {
          state.trips[idx] = trip;
        } else {
          state.trips.push(trip);
        }
      }

      if (typeof autoBackup === 'function') {
        try { autoBackup(); } catch (e) {}
      }

      return trip;
    },

    deleteTripFromDB: async function (tripId) {
      // Roll back all linked ledger transactions across plans, stays, general expenses & settlements before deleting trip
      const trip = this.getTrip(tripId);
      if (trip && typeof window !== 'undefined' && window.LM_InterlinkEngine?.revertInterlinkedTx) {
        const linkedIds = [];
        (trip.plans || []).forEach(p => (p.expenses || []).forEach(e => { if (e && e.linkedTxId) linkedIds.push(e.linkedTxId); }));
        (trip.expenses || []).forEach(e => { if (e && e.linkedTxId) linkedIds.push(e.linkedTxId); });
        (trip.accommodations || trip.stays || []).forEach(s => (s.expenses || []).forEach(e => { if (e && e.linkedTxId) linkedIds.push(e.linkedTxId); }));
        (trip.settlements || []).forEach(st => { if (st && st.linkedTxId) linkedIds.push(st.linkedTxId); });
        for (const txId of Array.from(new Set(linkedIds))) {
          try { await window.LM_InterlinkEngine.revertInterlinkedTx(txId, true); } catch (e) {}
        }
      }

      if (typeof del === 'function') {
        try {
          await del(STORE_NAME, tripId);
        } catch (e) {
          console.warn('[TripService] IndexedDB del error:', e);
        }
      }

      if (typeof state === 'object' && Array.isArray(state.trips)) {
        state.trips = state.trips.filter(t => String(t.id) !== String(tripId));
      }

      if (typeof window !== 'undefined' && window.LM_Bus) {
        try { window.LM_Bus.emit('lm:data:changed', { store: 'trips', action: 'delete', id: tripId }); } catch (e) {}
      }

      if (typeof autoBackup === 'function') {
        try { autoBackup(); } catch (e) {}
      }
      return true;
    },

    // ─────────────────────────────────────────────────────────────
    // 2. TRIP CRUD
    // ─────────────────────────────────────────────────────────────
    createTrip: async function (data) {
      if (!data || !data.name) throw new Error('Trip name is required');
      const tripId = data.id || _generateId('trip');
      const now = new Date().toISOString();

      // Normalize persons while preserving phone, upiId, avatarEmoji, defaultShare, isMainUser
      const persons = _normalizePersonList(data.persons);

      const currency = (data.currency || 'INR').toUpperCase();
      const exchangeRate = Number(data.exchangeRate) || DEFAULT_FX_RATES[currency] || 1.0;

      const trip = {
        id: tripId,
        name: data.name.trim(),
        destination: (data.destination || '').trim(),
        startDate: data.startDate || _todayISO(),
        endDate: data.endDate || data.startDate || _todayISO(),
        status: data.status || 'planning', // 'wishlist' | 'planning' | 'booked' | 'ongoing' | 'completed'
        travelMode: data.travelMode || 'car', // 'car' | 'bike' | 'flight' | 'train' | 'bus' | 'mixed'
        budgetCap: _round2(data.budgetCap || 0),
        currency: currency,
        exchangeRate: exchangeRate,
        coverEmoji: data.coverEmoji || '✈️',
        notes: (data.notes || '').trim(),
        persons: persons,
        wishlist: Array.isArray(data.wishlist) ? data.wishlist : [],
        plans: Array.isArray(data.plans) ? data.plans : [],
        expenses: Array.isArray(data.expenses) ? data.expenses : [],
        settlements: Array.isArray(data.settlements) ? data.settlements : [],
        packingList: Array.isArray(data.packingList) ? data.packingList : [],
        documents: Array.isArray(data.documents) ? data.documents : [],
        accommodations: Array.isArray(data.accommodations) ? data.accommodations : [],
        vehicleId: data.vehicleId || null,
        startOdometer: data.startOdometer !== undefined && data.startOdometer !== null ? Number(data.startOdometer) : null,
        endOdometer: data.endOdometer !== undefined && data.endOdometer !== null ? Number(data.endOdometer) : null,
        completed: Boolean(data.completed),
        createdAt: now,
        updatedAt: now
      };

      await this.saveTripToDB(trip);
      return trip;
    },

    updateTrip: async function (tripId, updates, options = {}) {
      const trip = this.getTrip(tripId);
      if (!trip) throw new Error('Trip not found');

      const oldStartDate = trip.startDate;
      if (updates.name !== undefined) trip.name = updates.name.trim();
      if (updates.destination !== undefined) trip.destination = updates.destination.trim();
      if (updates.startDate !== undefined) trip.startDate = updates.startDate;
      if (updates.endDate !== undefined) trip.endDate = updates.endDate;
      if (updates.status !== undefined) trip.status = updates.status;
      if (updates.travelMode !== undefined) trip.travelMode = updates.travelMode;
      if (updates.budgetCap !== undefined) trip.budgetCap = _round2(updates.budgetCap);
      if (updates.currency !== undefined) trip.currency = updates.currency.toUpperCase();
      if (updates.exchangeRate !== undefined) trip.exchangeRate = Number(updates.exchangeRate) || 1.0;
      if (updates.coverEmoji !== undefined) trip.coverEmoji = updates.coverEmoji;
      if (updates.notes !== undefined) trip.notes = updates.notes.trim();
      if (updates.completed !== undefined) trip.completed = Boolean(updates.completed);
      if (updates.packingList !== undefined) trip.packingList = updates.packingList;
      if (updates.documents !== undefined) trip.documents = updates.documents;
      if (updates.vehicleId !== undefined) trip.vehicleId = updates.vehicleId;
      if (updates.startOdometer !== undefined) trip.startOdometer = updates.startOdometer !== null ? Number(updates.startOdometer) : null;
      if (updates.endOdometer !== undefined) trip.endOdometer = updates.endOdometer !== null ? Number(updates.endOdometer) : null;

      if (updates.persons !== undefined) {
        trip.persons = _normalizePersonList(updates.persons, trip.persons);
      }

      // Keep plan calendar dates aligned when startDate or endDate shifts
      if ((updates.startDate !== undefined || updates.endDate !== undefined) && Array.isArray(trip.plans) && trip.plans.length) {
        const totalDays = this.calculateTripDays(trip.startDate, trip.endDate);
        trip.plans.forEach(p => {
          const dNum = Number(p.dayNumber) || 1;
          if (options.clampDays && dNum > totalDays) {
            p.dayNumber = totalDays;
          }
          const prevAutoDate = _computeDayDateISO(oldStartDate, dNum);
          if (!p.date || p.date === prevAutoDate) {
            p.date = _computeDayDateISO(trip.startDate, Number(p.dayNumber) || 1) || p.date || '';
          }
        });
      }

      if (trip.vehicleId && trip.endOdometer !== null && trip.endOdometer !== undefined && typeof window !== 'undefined' && window.LM_VehicleService && typeof window.LM_VehicleService.updateOdometer === 'function') {
        try {
          await window.LM_VehicleService.updateOdometer(trip.vehicleId, trip.endOdometer);
        } catch (e) {
          console.warn('[TripService] VehicleService odometer sync warning:', e);
        }
      }

      await this.saveTripToDB(trip);
      return trip;
    },

    calculateTripDays: function (startDate, endDate) {
      if (!startDate || !endDate) return 1;
      const s = new Date(startDate);
      const e = new Date(endDate);
      if (isNaN(s.getTime()) || isNaN(e.getTime())) return 1;
      const diff = Math.ceil((e - s) / (1000 * 60 * 60 * 24)) + 1;
      return Math.max(1, diff);
    },

    // ─────────────────────────────────────────────────────────────
    // 2B. COMPANION / FRIEND MANAGEMENT ("Split with Friends")
    // ─────────────────────────────────────────────────────────────
    addPerson: async function (tripId, personData) {
      const trip = this.getTrip(tripId);
      if (!trip) throw new Error('Trip not found');
      if (!Array.isArray(trip.persons)) trip.persons = [];

      const name = (personData && (personData.name || personData.title || '')).trim();
      if (!name) throw new Error('Companion name is required');

      // Check if duplicate name
      const existing = trip.persons.find(p => p.name.toLowerCase() === name.toLowerCase());
      if (existing) return existing;

      const pid = personData.id || _generateId('p');
      const newPerson = {
        id: pid,
        name: name,
        phone: (personData.phone || '').trim(),
        upiId: (personData.upiId || personData.upi || '').trim(),
        avatarEmoji: personData.avatarEmoji || '👤',
        defaultShare: Number(personData.defaultShare) || 1
      };

      trip.persons.push(newPerson);
      await this.saveTripToDB(trip);
      return newPerson;
    },

    updatePerson: async function (tripId, personId, updates) {
      const trip = this.getTrip(tripId);
      if (!trip) throw new Error('Trip not found');
      if (!Array.isArray(trip.persons)) throw new Error('No persons found');

      const person = trip.persons.find(p => String(p.id) === String(personId));
      if (!person) throw new Error('Companion not found');

      if (updates.name !== undefined && updates.name.trim()) person.name = updates.name.trim();
      if (updates.phone !== undefined) person.phone = updates.phone.trim();
      if (updates.upiId !== undefined) person.upiId = updates.upiId.trim();
      if (updates.avatarEmoji !== undefined) person.avatarEmoji = updates.avatarEmoji;
      if (updates.defaultShare !== undefined) person.defaultShare = Math.max(0.1, Number(updates.defaultShare) || 1);

      await this.saveTripToDB(trip);
      return person;
    },

    deletePerson: async function (tripId, personId) {
      const trip = this.getTrip(tripId);
      if (!trip) throw new Error('Trip not found');
      if (!Array.isArray(trip.persons)) return false;

      // Safety check: ensure person is not the only traveler
      if (trip.persons.length <= 1) {
        throw new Error('Trip must have at least one traveler');
      }

      // Check if person has paid any expenses (plan, accommodation, general) or active settlements
      const allExpenses = this._getAllRawExpenseObjects(trip);

      const hasPaid = allExpenses.some(e => String(this._resolvePersonId(trip, e.paidBy)) === String(personId));
      if (hasPaid) {
        throw new Error('Cannot remove companion who has logged expenses. Reassign or delete their expenses first.');
      }

      const hasRecordedSettlement = (trip.settlements || []).some(s => {
        if (!s || s.status === 'uncollected') return false;
        const confirmed = Number(s.confirmedAmount ?? s.amount) || 0;
        if (confirmed <= 0.01) return false;
        const fId = String(this._resolvePersonId(trip, s.fromId || s.from));
        const tId = String(this._resolvePersonId(trip, s.toId || s.to));
        return fId === String(personId) || tId === String(personId);
      });
      if (hasRecordedSettlement) {
        throw new Error('Cannot remove companion with recorded settlement payments. Undo their settlements first.');
      }

      trip.persons = trip.persons.filter(p => String(p.id) !== String(personId));

      // Clean up split exclusions and shares for this person in existing expenses
      allExpenses.forEach(e => {
        if (Array.isArray(e.sharedWith)) {
          e.sharedWith = e.sharedWith.filter(id => String(id) !== String(personId));
        }
        if (Array.isArray(e.excludedMembers)) {
          e.excludedMembers = e.excludedMembers.filter(id => String(id) !== String(personId));
        }
        if (e.splitDetails && typeof e.splitDetails === 'object') {
          delete e.splitDetails[personId];
        }
      });

      // Remove from settlements if any
      if (Array.isArray(trip.settlements)) {
        trip.settlements = trip.settlements.filter(s =>
          String(s.from) !== String(personId) &&
          String(s.to) !== String(personId) &&
          String(s.fromId || '') !== String(personId) &&
          String(s.toId || '') !== String(personId)
        );
      }

      await this.saveTripToDB(trip);
      return true;
    },

    getPersonFinancials: function (tripId, personId) {
      const trip = this.getTrip(tripId);
      if (!trip) return { totalPaid: 0, paidTotal: 0, totalShare: 0, shareTotal: 0, rawNetBalance: 0, settledPaid: 0, settledReceived: 0, netBalance: 0, isOwed: false, owes: false, isEven: true, expensesCount: 0 };

      const allExpenses = this._getAllRawExpenseObjects(trip);

      let totalPaid = 0;
      let totalShare = 0;
      let count = 0;

      const resolvedPid = String(this._resolvePersonId(trip, personId));

      allExpenses.forEach(e => {
        const amt = Number(e.amount) || 0;
        const payerId = String(this._resolvePersonId(trip, e.paidBy));
        if (payerId === resolvedPid) {
          totalPaid += amt;
          count++;
        }

        const splits = this._computeExpenseSplits(trip, e);
        if (splits[resolvedPid] !== undefined) {
          totalShare += (Number(splits[resolvedPid]) || 0);
        }
      });

      let settledPaid = 0;
      let settledReceived = 0;
      (trip.settlements || []).forEach(s => {
        if (!s || (s.status !== 'collected' && s.status !== 'settled' && s.status !== 'partial')) return;
        const transferred = Number(s.confirmedAmount ?? s.amount) || 0;
        if (transferred <= 0.01) return;
        const fId = String(this._resolvePersonId(trip, s.fromId || s.from));
        const tId = String(this._resolvePersonId(trip, s.toId || s.to));
        if (fId === resolvedPid) settledPaid += transferred;
        if (tId === resolvedPid) settledReceived += transferred;
      });

      totalPaid = _round2(totalPaid);
      totalShare = _round2(totalShare);
      settledPaid = _round2(settledPaid);
      settledReceived = _round2(settledReceived);
      const rawNetBalance = _round2(totalPaid - totalShare);
      const netBalance = _round2(rawNetBalance + settledPaid - settledReceived);

      return {
        totalPaid: totalPaid,
        paidTotal: totalPaid,
        totalShare: totalShare,
        shareTotal: totalShare,
        rawNetBalance: rawNetBalance,
        settledPaid: settledPaid,
        settledReceived: settledReceived,
        netBalance: netBalance,
        isOwed: netBalance > 0.01,
        owes: netBalance < -0.01,
        isEven: Math.abs(netBalance) <= 0.01,
        expensesCount: count
      };
    },

    generatePersonSettlementWhatsAppMessage: function (tripId, personId, options = {}) {
      const trip = this.getTrip(tripId);
      if (!trip) return '';

      const persons = trip.persons || [];
      const person = persons.find(p => String(p.id) === String(personId));
      if (!person) return '';

      const compact = Boolean(options && options.compact);
      const pf = this.getPersonFinancials(tripId, personId);
      const settlements = this.calculateSettlements(tripId);
      const allExpenses = this._collectTripExpenses(trip);

      const resolveName = (pid) => this._resolvePersonName(trip, pid);
      const msgTs = (e) => [e.date || '—', e.time || ''].filter(Boolean).join(' ');
      const resolvePerson = (pid) => persons.find(p => String(p.id) === String(pid) || (p.name && p.name.toLowerCase() === String(pid).toLowerCase()));

      const debtsToPay = settlements.filter(s => String(s.fromId) === String(personId) || String(s.from) === String(person.name) || String(s.from) === String(personId));
      const creditsToReceive = settlements.filter(s => String(s.toId) === String(personId) || String(s.to) === String(person.name) || String(s.to) === String(personId));

      const pendingToPay = debtsToPay.reduce((sum, d) => sum + (d.status === 'settled' ? 0 : (Number(d.remainingAmount ?? d.amount) || 0)), 0);
      const pendingToReceive = creditsToReceive.reduce((sum, c) => sum + (c.status === 'settled' ? 0 : (Number(c.remainingAmount ?? c.amount) || 0)), 0);

      let msg = `Hi *${person.name}*,\n`;
      msg += `Here is your split summary for *${trip.name}*${trip.destination ? ` (${trip.destination})` : ''}:\n`;
      msg += `📅 ${trip.startDate || '?'} to ${trip.endDate || '?'}\n`;
      if (trip.currency && trip.currency !== 'INR') {
        msg += `💱 Currency: ${trip.currency} (1 = ₹${trip.exchangeRate || 1})\n`;
      }
      msg += `\n• You paid: *${_fmtINR(pf.totalPaid)}*\n`;
      msg += `• Your share: *${_fmtINR(pf.totalShare)}*\n`;
      if (pf.settledPaid > 0.01) {
        msg += `• Already settled (paid): *${_fmtINR(pf.settledPaid)}*\n`;
      }
      if (pf.settledReceived > 0.01) {
        msg += `• Already collected: *${_fmtINR(pf.settledReceived)}*\n`;
      }

      if (pf.netBalance > 0.01) {
        msg += `• *Remaining Balance: You get back ${_fmtINR(pf.netBalance)}*\n\n`;
        const pendingCredits = creditsToReceive.filter(c => c.status !== 'settled');
        const listToShow = pendingCredits.length ? creditsToReceive : [];
        if (listToShow.length) {
          msg += `*WHO NEEDS TO PAY YOU*\n`;
          listToShow.forEach((c, idx) => {
            const remAmt = Number(c.remainingAmount ?? c.amount) || 0;
            const settledAmt = Number(c.settledAmount) || 0;
            if (c.status === 'settled') {
              msg += `${idx + 1}. *${c.fromName}* paid *${_fmtINR(c.amount)}* to *You* ✅ Settled${c.settledAt ? ` (${String(c.settledAt).slice(0, 10)})` : ''}\n`;
            } else if (c.status === 'partial') {
              msg += `${idx + 1}. *${c.fromName}* needs to pay *${_fmtINR(remAmt)}* to *You*\n   (Partial: ${_fmtINR(settledAmt)} paid of ${_fmtINR(c.amount)})\n`;
            } else {
              msg += `${idx + 1}. *${c.fromName}* needs to pay *${_fmtINR(c.amount)}* to *You*\n`;
            }
          });
        }
      } else if (pf.netBalance < -0.01) {
        msg += `• *Remaining Balance: You owe ${_fmtINR(Math.abs(pf.netBalance))}*\n\n`;
        if (debtsToPay.length) {
          msg += `*WHO YOU NEED TO PAY*\n`;
          debtsToPay.forEach((d, idx) => {
            const toP = resolvePerson(d.toId || d.to);
            const remAmt = d.status === 'partial' ? (Number(d.remainingAmount) || 0) : (Number(d.amount) || 0);
            const settledAmt = Number(d.settledAmount) || 0;
            if (d.status === 'settled') {
              msg += `${idx + 1}. Paid *${_fmtINR(d.amount)}* to *${d.toName}* ✅ Settled${d.settledAt ? ` (${String(d.settledAt).slice(0, 10)})` : ''}\n`;
            } else if (d.status === 'partial') {
              msg += `${idx + 1}. Pay *${_fmtINR(remAmt)}* to *${d.toName}*\n   (Partial: ${_fmtINR(settledAmt)} paid of ${_fmtINR(d.amount)})\n`;
            } else {
              msg += `${idx + 1}. Pay *${_fmtINR(d.amount)}* to *${d.toName}*\n`;
            }
            if (d.status !== 'settled') {
              const contactBits = [toP?.upiId ? `UPI: ${toP.upiId}` : '', toP?.phone ? `Ph: ${toP.phone}` : ''].filter(Boolean).join(' | ');
              if (contactBits) msg += `   ${contactBits}\n`;
              if (!compact) {
                const payAmt = remAmt > 0 ? remAmt : d.amount;
                const payLink = this.getShareablePayUrl(tripId, d.toId || d.to, payAmt, trip.name, person.name);
                if (payLink) {
                  msg += `   Pay link (${_fmtINR(payAmt)}): ${payLink}\n`;
                }
              }
            }
          });
        }
      } else {
        msg += `• *Balance: All settled (₹0)* ✅\n`;
      }

      if (!compact) {
        const relevantExpenses = allExpenses.filter(e => {
          const isPayer = String(e.paidBy) === String(person.id) || String(e.paidBy).toLowerCase() === person.name.toLowerCase();
          const isShared = (e.sharedWithIds || []).some(id => String(id) === String(person.id)) ||
            (e.splitDetails && e.splitDetails[person.id] !== undefined);
          return isPayer || isShared;
        });

        if (relevantExpenses.length > 0) {
          msg += `\n*YOUR EXPENSES (${relevantExpenses.length})*\n`;
          relevantExpenses.forEach((e, idx) => {
            const fxStr = (e.currency && e.currency !== 'INR' && e.localAmount) ? ` (${_fmtCurrency(e.localAmount, e.currency)})` : '';
            const isPayer = String(e.paidBy) === String(person.id) || String(e.paidBy).toLowerCase() === person.name.toLowerCase();
            const myShare = _round2(Number((e.splitAmounts && e.splitAmounts[person.id]) || 0));
            const roleNote = `${isPayer ? 'You paid' : `Paid by ${resolveName(e.paidBy)}`} · Your Share: ${_fmtINR(myShare)}`;
            msg += `${idx + 1}. *${e.title}* — *${_fmtINR(e.amount)}*${fxStr} (${msgTs(e)})\n   ${roleNote}\n`;
          });
        }
      }

      msg += `\n_Shared from LedgerMate_`;
      return msg;
    },

    duplicateTrip: async function (tripId, options = {}) {
      const original = this.getTrip(tripId);
      if (!original) throw new Error('Trip not found');

      let newName = typeof options === 'string' ? options : (options && options.newName);
      let startDate = (options && options.startDate) || original.startDate;
      let endDate = (options && options.endDate) || original.endDate;
      let resetExpenses = (options && options.resetExpenses !== undefined) ? options.resetExpenses : true;
      let resetVisitStatus = (options && options.resetVisitStatus !== undefined) ? options.resetVisitStatus : true;

      const cloned = JSON.parse(JSON.stringify(original));
      const newTripId = _generateId('trip');
      const now = new Date().toISOString();

      cloned.id = newTripId;
      cloned.name = (newName && typeof newName === 'string' && newName.trim()) ? newName.trim() : `${original.name} (Copy)`;
      cloned.startDate = startDate;
      cloned.endDate = endDate;
      cloned.createdAt = now;
      cloned.updatedAt = now;
      cloned.completed = false;
      cloned.status = 'planning';

      if (resetExpenses) {
        cloned.expenses = [];
        cloned.settlements = [];
      }
      (cloned.plans || []).forEach(p => {
        p.id = _generateId('plan');
        if (resetExpenses) p.expenses = [];
        if (resetVisitStatus) p.status = 'planned';
      });
      (cloned.wishlist || []).forEach(w => {
        w.id = _generateId('wish');
        w.scheduledPlanId = null;
      });
      (cloned.documents || []).forEach(d => {
        d.id = _generateId('doc');
      });
      (cloned.accommodations || []).forEach(a => {
        a.id = _generateId('stay');
        if (resetExpenses) {
          a.expenses = [];
        } else {
          (a.expenses || []).forEach(e => {
            e.id = _generateId('sexp');
            delete e.linkedTxId;
          });
        }
      });

      await this.saveTripToDB(cloned);
      return cloned;
    },

    // ─────────────────────────────────────────────────────────────
    // 3. TIER 1: SEEN & DISCOVERED PLACES (WISHLIST COLLECTOR)
    // ─────────────────────────────────────────────────────────────
    addWishlistItem: async function (tripId, itemData) {
      const trip = this.getTrip(tripId);
      if (!trip) throw new Error('Trip not found');
      const title = (itemData && (itemData.title || itemData.placeName || itemData.name || '')).trim();
      if (!title) throw new Error('Spot/activity title is required');

      if (!Array.isArray(trip.wishlist)) trip.wishlist = [];

      const wishId = itemData.id || _generateId('wish');
      const wishItem = {
        id: wishId,
        title: title,
        category: itemData.category || 'Sightseeing', // 'Stay' | 'Food' | 'Activity' | 'Sightseeing' | 'Transit' | 'Shopping' | 'Other'
        location: (itemData.location || '').trim(),
        mapUrl: (itemData.mapUrl || itemData.mapsUrl || '').trim(),
        sourceUrl: (itemData.sourceUrl || itemData.inspirationUrl || '').trim(),
        sourcePlatform: (itemData.sourcePlatform || '').trim(),
        notes: (itemData.notes || '').trim(),
        estimatedCost: _round2(itemData.estimatedCost || 0),
        priority: itemData.priority || 'recommended', // 'must_do' | 'recommended' | 'backup'
        status: itemData.status || 'idea', // 'idea' | 'scheduled'
        scheduledPlanId: itemData.scheduledPlanId || null,
        createdAt: new Date().toISOString()
      };

      trip.wishlist.unshift(wishItem);
      await this.saveTripToDB(trip);
      return wishItem;
    },

    updateWishlistItem: async function (tripId, wishId, updates) {
      const trip = this.getTrip(tripId);
      if (!trip || !Array.isArray(trip.wishlist)) throw new Error('Trip or wishlist not found');

      const wish = trip.wishlist.find(w => String(w.id) === String(wishId));
      if (!wish) throw new Error('Wishlist item not found');

      if (updates.title !== undefined) wish.title = updates.title.trim();
      if (updates.category !== undefined) wish.category = updates.category;
      if (updates.location !== undefined) wish.location = updates.location.trim();
      if (updates.mapUrl !== undefined) wish.mapUrl = updates.mapUrl.trim();
      if (updates.sourceUrl !== undefined) wish.sourceUrl = updates.sourceUrl.trim();
      if (updates.notes !== undefined) wish.notes = updates.notes.trim();
      if (updates.estimatedCost !== undefined) wish.estimatedCost = _round2(updates.estimatedCost);
      if (updates.priority !== undefined) wish.priority = updates.priority;
      if (updates.status !== undefined) wish.status = updates.status;
      if (updates.scheduledPlanId !== undefined) wish.scheduledPlanId = updates.scheduledPlanId;

      await this.saveTripToDB(trip);
      return wish;
    },

    deleteWishlistItem: async function (tripId, wishId) {
      const trip = this.getTrip(tripId);
      if (!trip || !Array.isArray(trip.wishlist)) return false;

      trip.wishlist = trip.wishlist.filter(w => String(w.id) !== String(wishId));
      await this.saveTripToDB(trip);
      return true;
    },

    convertWishlistToPlan: async function (tripId, wishId, planOptions) {
      const trip = this.getTrip(tripId);
      if (!trip || !Array.isArray(trip.wishlist)) throw new Error('Trip not found');

      const wish = trip.wishlist.find(w => String(w.id) === String(wishId));
      if (!wish) throw new Error('Wishlist item not found');

      let mapUrl = (planOptions?.mapUrl || wish.mapUrl || '').trim();
      if (!mapUrl && wish.sourceUrl && (wish.sourceUrl.includes('google.com/maps') || wish.sourceUrl.includes('maps.app.goo.gl') || wish.sourceUrl.includes('goo.gl/maps'))) {
        mapUrl = wish.sourceUrl.trim();
      }

      const planData = {
        title: planOptions?.title || wish.title,
        category: planOptions?.category || wish.category,
        location: planOptions?.location || wish.location,
        mapUrl: mapUrl,
        notes: (planOptions?.notes || wish.notes) + (wish.sourceUrl && !planOptions?.notes ? `\n(Inspiration: ${wish.sourceUrl})` : ''),
        estimatedCost: planOptions?.estimatedCost !== undefined ? _round2(planOptions.estimatedCost) : wish.estimatedCost,
        dayNumber: planOptions?.dayNumber || 1,
        timeSlot: planOptions?.timeSlot || 'morning',
        time: planOptions?.time || '',
        date: planOptions?.date || '',
        status: planOptions?.status || 'planned'
      };

      const newPlan = await this.addPlanItem(tripId, planData);
      wish.status = 'scheduled';
      wish.scheduledPlanId = newPlan.id;

      await this.saveTripToDB(trip);
      return newPlan;
    },

    // ─────────────────────────────────────────────────────────────
    // 4. TIER 2: STRUCTURED ITINERARY PLANS
    // ─────────────────────────────────────────────────────────────
    addPlanItem: async function (tripId, planData) {
      const trip = this.getTrip(tripId);
      if (!trip) throw new Error('Trip not found');
      if (!planData || !planData.title) throw new Error('Plan title is required');

      if (!Array.isArray(trip.plans)) trip.plans = [];

      const planId = planData.id || _generateId('plan');
      let dayNum = Number(planData.dayNumber) || 1;
      let planDate = (planData.date || '').trim();
      if (planDate && !planData.dayNumber && trip.startDate) {
        const startMs = Date.parse(trip.startDate);
        const targetMs = Date.parse(planDate);
        if (!isNaN(startMs) && !isNaN(targetMs)) {
          dayNum = Math.max(1, Math.floor((targetMs - startMs) / 864e5) + 1);
        }
      }
      if (!planDate && trip.startDate) {
        planDate = _computeDayDateISO(trip.startDate, dayNum);
      }

      const planItem = {
        id: planId,
        dayNumber: dayNum,
        date: planDate,
        timeSlot: planData.timeSlot || 'all_day', // 'morning' | 'afternoon' | 'evening' | 'night' | 'all_day'
        time: planData.time || '',
        title: planData.title.trim(),
        category: planData.category || 'Activity', // 'Stay' | 'Food' | 'Activity' | 'Sightseeing' | 'Transit' | 'Shopping' | 'Other'
        location: (planData.location || '').trim(),
        mapUrl: (planData.mapUrl || planData.mapsUrl || planData.mapsLink || planData.mapLink || '').trim(),
        notes: (planData.notes || '').trim(),
        bookingRef: (planData.bookingRef || '').trim(),
        status: planData.status || 'planned', // 'planned' | 'booked' | 'completed'
        estimatedCost: _round2(planData.estimatedCost || 0),
        expenses: Array.isArray(planData.expenses) ? planData.expenses : []
      };
      if (planData.lat !== undefined && planData.lng !== undefined && planData.lat !== null && planData.lng !== null) {
        planItem.lat = Number(planData.lat);
        planItem.lng = Number(planData.lng);
      }

      trip.plans.push(planItem);
      // Sort plans by dayNumber then time
      trip.plans.sort((a, b) => {
        if (a.dayNumber !== b.dayNumber) return a.dayNumber - b.dayNumber;
        return (a.time || '99:99').localeCompare(b.time || '99:99');
      });

      await this.saveTripToDB(trip);
      return planItem;
    },

    updatePlanItem: async function (tripId, planId, updates) {
      const trip = this.getTrip(tripId);
      if (!trip || !Array.isArray(trip.plans)) throw new Error('Trip or plans not found');

      const plan = trip.plans.find(p => String(p.id) === String(planId));
      if (!plan) throw new Error('Plan item not found');

      const prevDay = Number(plan.dayNumber) || 1;
      if (updates.title !== undefined) plan.title = updates.title.trim();
      if (updates.dayNumber !== undefined) plan.dayNumber = Number(updates.dayNumber) || 1;
      if (updates.date !== undefined) {
        plan.date = updates.date;
        if (updates.date && updates.dayNumber === undefined && trip.startDate) {
          const startMs = Date.parse(trip.startDate);
          const targetMs = Date.parse(updates.date);
          if (!isNaN(startMs) && !isNaN(targetMs)) {
            plan.dayNumber = Math.max(1, Math.floor((targetMs - startMs) / 864e5) + 1);
          }
        }
      } else if (updates.dayNumber !== undefined && updates.dayNumber !== prevDay && trip.startDate) {
        plan.date = _computeDayDateISO(trip.startDate, plan.dayNumber);
      }
      if (updates.timeSlot !== undefined) plan.timeSlot = updates.timeSlot;
      if (updates.time !== undefined) plan.time = updates.time;
      if (updates.category !== undefined) plan.category = updates.category;
      if (updates.location !== undefined) plan.location = updates.location.trim();
      if (updates.mapUrl !== undefined || updates.mapsUrl !== undefined || updates.mapsLink !== undefined || updates.mapLink !== undefined) {
        plan.mapUrl = (updates.mapUrl || updates.mapsUrl || updates.mapsLink || updates.mapLink || '').trim();
      }
      if (updates.notes !== undefined) plan.notes = updates.notes.trim();
      if (updates.bookingRef !== undefined) plan.bookingRef = updates.bookingRef.trim();
      if (updates.status !== undefined) plan.status = updates.status;
      if (updates.estimatedCost !== undefined) plan.estimatedCost = _round2(updates.estimatedCost);
      if (updates.lat !== undefined) plan.lat = updates.lat !== null ? Number(updates.lat) : undefined;
      if (updates.lng !== undefined) plan.lng = updates.lng !== null ? Number(updates.lng) : undefined;

      trip.plans.sort((a, b) => {
        if (a.dayNumber !== b.dayNumber) return a.dayNumber - b.dayNumber;
        return (a.time || '99:99').localeCompare(b.time || '99:99');
      });

      await this.saveTripToDB(trip);
      return plan;
    },

    detectDayScheduleConflicts: function (tripId, dayNumber) {
      const trip = this.getTrip(tripId);
      if (!trip || !Array.isArray(trip.plans)) return [];
      const dNum = Number(dayNumber) || 1;

      const parseMins = (t) => {
        if (!t || !/^\d{1,2}:\d{2}$/.test(t.trim())) return null;
        const [hh, mm] = t.trim().split(':').map(Number);
        return (hh * 60) + mm;
      };

      const timedPlans = trip.plans
        .filter(p => (Number(p.dayNumber) || 1) === dNum)
        .map(p => ({ plan: p, mins: parseMins(p.time) }))
        .filter(item => item.mins !== null)
        .sort((a, b) => a.mins - b.mins);

      const conflicts = [];
      for (let i = 0; i < timedPlans.length - 1; i++) {
        const cur = timedPlans[i];
        const next = timedPlans[i + 1];
        const gapMins = next.mins - cur.mins;

        let transitMins = 0;
        const c1 = this.extractCoordinates(cur.plan);
        const c2 = this.extractCoordinates(next.plan);
        if (c1 && c2) {
          const distKm = this.calculateHaversineDistance(c1.lat, c1.lng, c2.lat, c2.lng);
          transitMins = Math.max(10, Math.round((distKm / 35) * 60));
        }

        if (gapMins < 30) {
          conflicts.push({
            type: 'overlap',
            dayNumber: dNum,
            planAId: cur.plan.id,
            planBId: next.plan.id,
            planATitle: cur.plan.title,
            planBTitle: next.plan.title,
            gapMinutes: gapMins,
            requiredMinutes: 30,
            message: `"${cur.plan.title}" (${cur.plan.time}) and "${next.plan.title}" (${next.plan.time}) are only ${gapMins}m apart`
          });
        } else if (transitMins > 0 && gapMins < (transitMins + 20)) {
          conflicts.push({
            type: 'tight_buffer',
            dayNumber: dNum,
            planAId: cur.plan.id,
            planBId: next.plan.id,
            planATitle: cur.plan.title,
            planBTitle: next.plan.title,
            gapMinutes: gapMins,
            requiredMinutes: transitMins + 20,
            message: `Tight travel buffer (${gapMins}m gap vs ~${transitMins}m transit) between "${cur.plan.title}" and "${next.plan.title}"`
          });
        }
      }
      return conflicts;
    },

    togglePlanStatus: async function (tripId, planId) {
      const trip = this.getTrip(tripId);
      if (!trip || !Array.isArray(trip.plans)) throw new Error('Trip or plans not found');

      const plan = trip.plans.find(p => String(p.id) === String(planId));
      if (!plan) throw new Error('Plan item not found');

      const isCompleted = plan.status === 'completed' || plan.status === 'visited';
      plan.status = isCompleted ? 'planned' : 'completed';

      await this.saveTripToDB(trip);
      return plan;
    },

    convertPlanToWishlist: async function (tripId, planId) {
      const trip = this.getTrip(tripId);
      if (!trip || !Array.isArray(trip.plans)) throw new Error('Trip or plans not found');

      const planIdx = trip.plans.findIndex(p => String(p.id) === String(planId));
      if (planIdx === -1) throw new Error('Plan item not found');

      const plan = trip.plans[planIdx];

      // Add to wishlist
      if (!Array.isArray(trip.wishlist)) trip.wishlist = [];
      const wishId = _generateId('wish');
      const wishItem = {
        id: wishId,
        title: plan.title,
        category: plan.category || 'Sightseeing',
        location: plan.location || '',
        mapUrl: plan.mapUrl || '',
        sourceUrl: '',
        sourcePlatform: '',
        notes: plan.notes || '',
        estimatedCost: plan.estimatedCost || 0,
        priority: 'medium',
        scheduledPlanId: null
      };

      trip.wishlist.push(wishItem);

      // Preserve any expenses logged under this plan by moving them to general expenses
      if (Array.isArray(plan.expenses) && plan.expenses.length > 0) {
        if (!Array.isArray(trip.expenses)) trip.expenses = [];
        plan.expenses.forEach(e => {
          e.title = `[From: ${plan.title}] ${e.title}`;
          trip.expenses.push(e);
        });
      }

      // Remove from plans
      trip.plans.splice(planIdx, 1);

      await this.saveTripToDB(trip);
      return wishItem;
    },

    getItineraryStats: function (tripId) {
      const trip = this.getTrip(tripId);
      if (!trip || !Array.isArray(trip.plans)) {
        return { total: 0, pending: 0, visited: 0, percent: 0, byDay: {} };
      }

      const total = trip.plans.length;
      let visited = 0;
      const byDay = {};

      trip.plans.forEach(p => {
        const d = Number(p.dayNumber) || 1;
        if (!byDay[d]) byDay[d] = { total: 0, pending: 0, visited: 0 };
        byDay[d].total++;

        const isDone = p.status === 'completed' || p.status === 'visited';
        if (isDone) {
          visited++;
          byDay[d].visited++;
        } else {
          byDay[d].pending++;
        }
      });

      const pending = total - visited;
      const percent = total > 0 ? Math.round((visited / total) * 100) : 0;

      return {
        total: total,
        pending: pending,
        visited: visited,
        percent: percent,
        byDay: byDay
      };
    },

    _normalizeWebUrl: function (rawUrl) {
      if (!rawUrl || typeof rawUrl !== 'string') return '';
      const trimmed = rawUrl.trim();
      if (!trimmed) return '';
      if (/^https?:\/\//i.test(trimmed)) return trimmed;
      if (/^(?:www\.|maps\.app\.goo\.gl\/|goo\.gl\/maps\/|(?:[a-z0-9-]+\.)?google\.com\/|instagram\.com\/|youtube\.com\/|youtu\.be\/|booking\.com\/|airbnb\.com\/|drive\.google\.com\/|wa\.me\/)/i.test(trimmed)) {
        return 'https://' + trimmed;
      }
      return '';
    },

    getMapsUrl: function (item) {
      if (!item) return '';
      // 1. Direct explicit map link (e.g. maps.app.goo.gl, goo.gl/maps, google.com/maps)
      const rawDirect = (item.mapUrl || item.mapsUrl || item.mapsLink || item.mapLink || '').trim();
      const normDirect = this._normalizeWebUrl(rawDirect);
      if (normDirect) {
        return normDirect;
      }
      // 2. If sourceUrl is a Google Maps link (e.g. from wishlist or inspiration)
      const normSrc = this._normalizeWebUrl(item.sourceUrl || item.url || '');
      if (normSrc && (normSrc.includes('google.com/maps') || normSrc.includes('maps.app.goo.gl') || normSrc.includes('goo.gl/maps'))) {
        return normSrc;
      }
      // 3. If location itself is a URL
      const loc = (item.location || '').trim();
      const normLoc = this._normalizeWebUrl(loc);
      if (normLoc) {
        return normLoc;
      }
      // 4. Construct Google Maps search query
      const query = (loc ? (loc + (item.title ? ' ' + item.title : '')) : (item.title || '')).trim();
      if (query) {
        return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
      }
      return '';
    },

    deletePlanItem: async function (tripId, planId, shouldRollbackTxs = false) {
      const trip = this.getTrip(tripId);
      if (!trip || !Array.isArray(trip.plans)) return false;

      const plan = trip.plans.find(p => String(p.id) === String(planId));
      if (plan && Array.isArray(plan.expenses) && shouldRollbackTxs) {
        for (const exp of plan.expenses) {
          if (exp.linkedTxId && window.LM_InterlinkEngine?.revertInterlinkedTx) {
            try {
              await window.LM_InterlinkEngine.revertInterlinkedTx(exp.linkedTxId, true);
            } catch (e) {
              console.warn('[TripService] Error rolling back linked tx:', e);
            }
          }
        }
      }

      trip.plans = trip.plans.filter(p => String(p.id) !== String(planId));
      await this.saveTripToDB(trip);
      return true;
    },

    // ─────────────────────────────────────────────────────────────
    // 5. GRANULAR PLAN EXPENSES & INTERLINKING
    // ─────────────────────────────────────────────────────────────
    addPlanExpense: async function (tripId, planId, expenseData, options = {}) {
      const trip = this.getTrip(tripId);
      if (!trip || !Array.isArray(trip.plans)) throw new Error('Trip not found');

      const plan = trip.plans.find(p => String(p.id) === String(planId));
      if (!plan) throw new Error('Plan item not found');

      const title = (expenseData && (expenseData.title || expenseData.description || expenseData.name || plan.title || 'Expense')).trim();
      // Multi-Currency & FX
      const expenseCurrency = (expenseData.currency || trip.currency || 'INR').toUpperCase();
      let exchangeRate = Number(expenseData.exchangeRate);
      if (!exchangeRate || exchangeRate <= 0) {
        exchangeRate = expenseCurrency === trip.currency ? (trip.exchangeRate || 1.0) : (DEFAULT_FX_RATES[expenseCurrency] || 1.0);
      }
      
      let localAmount = _round2(expenseData.localAmount !== undefined ? expenseData.localAmount : expenseData.amount);
      if (localAmount <= 0) throw new Error('Amount must be greater than zero');

      let amount = expenseCurrency === 'INR' ? localAmount : _round2(localAmount * exchangeRate);

      if (!Array.isArray(plan.expenses)) plan.expenses = [];

      const expId = expenseData.id || _generateId('pexp');
      let linkedTxId = null;

      const shouldLink = Boolean(options.linkToCentralLedger || expenseData.linkToCentralLedger);
      const chosenAccount = options.account || expenseData.paymentMode || expenseData.account || 'Bank';

      // Interlink with LedgerMate Central Bank / Cards if requested
      if (shouldLink && window.LM_InterlinkEngine && typeof window.LM_InterlinkEngine.recordInterlinkedTx === 'function') {
        try {
          const interlinkParams = {
            sourceModule: 'trips',
            refType: 'trip_expense',
            sourceId: plan.id,
            planId: plan.id,
            tripId: trip.id,
            entityName: `${trip.name} - ${plan.title}`,
            amount: amount,
            date: expenseData.date || _todayISO(),
            type: 'out',
            category: 'Travel',
            account: chosenAccount,
            note: `Trip: ${trip.name} · ${plan.title} · ${title}`,
            subDetails: {
              tripId: trip.id,
              tripName: trip.name,
              planId: plan.id,
              planTitle: plan.title,
              currency: expenseCurrency,
              localAmount: localAmount,
              paymentMethod: expenseData.paymentMethod || expenseData.paymentMode || 'UPI'
            }
          };

          const recordedTx = await window.LM_InterlinkEngine.recordInterlinkedTx(interlinkParams);
          if (recordedTx && recordedTx.id) {
            linkedTxId = recordedTx.id;
          }
        } catch (e) {
          console.warn('[TripService] Failed to record interlinked transaction:', e);
        }
      }

      function resolvePerson(identifier) {
        if (!identifier) return trip.persons[0]?.id || 'p1';
        const p = trip.persons.find(x => x.id === identifier || x.name === identifier || (x.name && x.name.toLowerCase() === String(identifier).toLowerCase()));
        return p ? p.id : identifier;
      }

      const rawShared = Array.isArray(expenseData.sharedWith) && expenseData.sharedWith.length
        ? expenseData.sharedWith
        : (Array.isArray(expenseData.splitBetween) && expenseData.splitBetween.length ? expenseData.splitBetween : trip.persons.map(p => p.id));

      const nowIso = new Date().toISOString();
      const expense = {
        id: expId,
        title: title,
        amount: amount,
        currency: expenseCurrency,
        localAmount: localAmount,
        exchangeRate: exchangeRate,
        receiptId: expenseData.receiptId || null,
        receiptUrl: expenseData.receiptUrl || null,
        date: expenseData.date || _todayISO(),
        time: expenseData.time || _nowTimeHHMM(),
        createdAt: expenseData.createdAt || nowIso,
        updatedAt: nowIso,
        paidBy: resolvePerson(expenseData.paidBy),
        sharedWith: Array.from(new Set(rawShared.map(resolvePerson))),
        paymentMethod: expenseData.paymentMethod || expenseData.paymentMode || 'Cash',
        category: expenseData.category || plan.category || 'General',
        splitType: expenseData.splitType || 'equal', // 'equal' | 'exact' | 'shares'
        splitDetails: (expenseData.splitDetails && typeof expenseData.splitDetails === 'object') ? expenseData.splitDetails : null,
        linkedTxId: linkedTxId
      };

      plan.expenses.push(expense);

      // Auto-sync fuel log to linked vehicle if applicable
      if ((expense.category === 'Fuel' || String(expense.category).toLowerCase() === 'transit' || options.syncFuelToVehicle) && trip.vehicleId) {
        try {
          await this.syncFuelExpenseToVehicle(tripId, expense);
        } catch (e) {
          console.warn('[TripService] Fuel sync error:', e);
        }
      }

      await this.saveTripToDB(trip);
      return expense;
    },

    _applyExpenseUpdates: function (trip, expense, updates, fallbackCategory = 'General') {
      const resolvePerson = (identifier) => {
        if (!identifier) return trip.persons[0]?.id || 'p1';
        const p = (trip.persons || []).find(x => x.id === identifier || x.name === identifier || (x.name && x.name.toLowerCase() === String(identifier).toLowerCase()));
        return p ? p.id : identifier;
      };

      if (updates.title !== undefined) expense.title = String(updates.title).trim() || expense.title;
      const expenseCurrency = (updates.currency || expense.currency || trip.currency || 'INR').toUpperCase();
      expense.currency = expenseCurrency;

      if (updates.exchangeRate !== undefined) {
        const rate = Number(updates.exchangeRate);
        if (rate > 0) expense.exchangeRate = rate;
      } else if (!expense.exchangeRate) {
        expense.exchangeRate = expenseCurrency === trip.currency ? (trip.exchangeRate || 1.0) : (DEFAULT_FX_RATES[expenseCurrency] || 1.0);
      }

      if (updates.localAmount !== undefined || updates.amount !== undefined) {
        let localAmt;
        let inrAmt;
        if (expenseCurrency === 'INR') {
          inrAmt = _round2(updates.amount !== undefined ? updates.amount : updates.localAmount);
          localAmt = inrAmt;
        } else {
          if (updates.localAmount !== undefined) {
            localAmt = _round2(updates.localAmount);
            inrAmt = updates.amount !== undefined ? _round2(updates.amount) : _round2(localAmt * (expense.exchangeRate || 1));
          } else {
            inrAmt = _round2(updates.amount);
            localAmt = _round2(inrAmt / (expense.exchangeRate || 1));
          }
        }
        if (inrAmt <= 0) throw new Error('Amount must be greater than zero');
        expense.localAmount = localAmt;
        expense.amount = inrAmt;
      }

      if (updates.date !== undefined) expense.date = updates.date || _todayISO();
      if (updates.time !== undefined) expense.time = updates.time || expense.time || _nowTimeHHMM();
      if (!expense.createdAt) expense.createdAt = new Date().toISOString();
      expense.updatedAt = new Date().toISOString();
      if (updates.paidBy !== undefined) expense.paidBy = resolvePerson(updates.paidBy);
      if (updates.paymentMethod !== undefined) expense.paymentMethod = updates.paymentMethod || 'Cash';
      if (updates.category !== undefined) expense.category = updates.category || fallbackCategory;
      if (updates.receiptUrl !== undefined) expense.receiptUrl = updates.receiptUrl || null;
      if (updates.receiptId !== undefined) expense.receiptId = updates.receiptId || null;
      if (updates.splitType !== undefined) {
        expense.splitType = updates.splitType || 'equal';
        if (expense.splitType === 'equal' && updates.splitDetails === undefined) {
          expense.splitDetails = null;
        }
      }
      if (updates.splitDetails !== undefined) {
        expense.splitDetails = (updates.splitDetails && typeof updates.splitDetails === 'object') ? updates.splitDetails : null;
      }
      if (Array.isArray(updates.sharedWith) && updates.sharedWith.length) {
        expense.sharedWith = Array.from(new Set(updates.sharedWith.map(resolvePerson)));
      }
      return expense;
    },

    _syncLinkedExpenseTx: async function (exp) {
      if (!exp || !exp.linkedTxId) return;
      try {
        const txs = (typeof state === 'object' && Array.isArray(state.transactions)) ? state.transactions : [];
        const tx = txs.find(t => String(t.id) === String(exp.linkedTxId));
        if (!tx) return;
        tx.amount = Number(exp.amount) || tx.amount;
        if (exp.date) tx.date = exp.date;
        if (exp.title) tx.note = exp.title;
        tx.modifiedAt = new Date().toISOString();
        if (typeof put === 'function') await put('transactions', tx);
      } catch (e) {
        console.warn('[TripService] Linked tx sync warning:', e);
      }
    },

    updatePlanExpense: async function (tripId, planId, expId, updates) {
      const trip = this.getTrip(tripId);
      if (!trip || !Array.isArray(trip.plans)) throw new Error('Trip or plans not found');

      const plan = trip.plans.find(p => String(p.id) === String(planId));
      if (!plan || !Array.isArray(plan.expenses)) throw new Error('Plan item not found');

      const exp = plan.expenses.find(e => String(e.id) === String(expId));
      if (!exp) throw new Error('Plan expense not found');

      this._applyExpenseUpdates(trip, exp, updates, plan.category || 'General');
      await this._syncLinkedExpenseTx(exp);
      await this.saveTripToDB(trip);
      return exp;
    },

    deletePlanExpense: async function (tripId, planId, expId, shouldRollbackTx = true) {
      const trip = this.getTrip(tripId);
      if (!trip || !Array.isArray(trip.plans)) return false;

      const plan = trip.plans.find(p => String(p.id) === String(planId));
      if (!plan || !Array.isArray(plan.expenses)) return false;

      const exp = plan.expenses.find(e => String(e.id) === String(expId));
      if (exp && exp.linkedTxId && shouldRollbackTx && window.LM_InterlinkEngine?.revertInterlinkedTx) {
        try {
          await window.LM_InterlinkEngine.revertInterlinkedTx(exp.linkedTxId, true);
        } catch (e) {
          console.warn('[TripService] Error rolling back linked tx:', e);
        }
      }

      plan.expenses = plan.expenses.filter(e => String(e.id) !== String(expId));
      await this.saveTripToDB(trip);
      return true;
    },

    getPlanFinancials: function (planOrTripId, maybePlanId) {
      let plan = planOrTripId;
      if (typeof planOrTripId === 'string' && maybePlanId) {
        const trip = this.getTrip(planOrTripId);
        plan = (trip?.plans || []).find(p => String(p.id) === String(maybePlanId));
      } else if (typeof planOrTripId === 'string' && !maybePlanId) {
        for (const t of this.getTrips()) {
          const found = (t.plans || []).find(p => String(p.id) === String(planOrTripId));
          if (found) { plan = found; break; }
        }
      }
      if (!plan) return { estimatedCost: 0, actualTotal: 0, variance: 0, isOverBudget: false, isUnderBudget: false, percentUsed: 0 };
      const estimated = Number(plan.estimatedCost) || 0;
      const actual = (plan.expenses || []).reduce((s, e) => s + (Number(e.amount) || 0), 0);
      const variance = _round2(estimated - actual); // positive = under budget / savings, negative = over budget
      const isOverBudget = estimated > 0 && actual > estimated;
      const isUnderBudget = estimated > 0 && actual > 0 && actual < estimated;
      const percentUsed = estimated > 0 ? Math.round((actual / estimated) * 100) : 0;

      return {
        estimatedCost: estimated,
        actualTotal: _round2(actual),
        variance: variance,
        isOverBudget: isOverBudget,
        isUnderBudget: isUnderBudget,
        percentUsed: percentUsed
      };
    },

    // ─────────────────────────────────────────────────────────────
    // 6. GENERAL TRIP EXPENSES
    // ─────────────────────────────────────────────────────────────
    addGeneralExpense: async function (tripId, expenseData, options = {}) {
      const trip = this.getTrip(tripId);
      if (!trip) throw new Error('Trip not found');

      const title = (expenseData && (expenseData.title || expenseData.description || expenseData.name || 'Trip Expense')).trim();
      
      // Multi-Currency & FX
      const expenseCurrency = (expenseData.currency || trip.currency || 'INR').toUpperCase();
      let exchangeRate = Number(expenseData.exchangeRate);
      if (!exchangeRate || exchangeRate <= 0) {
        exchangeRate = expenseCurrency === trip.currency ? (trip.exchangeRate || 1.0) : (DEFAULT_FX_RATES[expenseCurrency] || 1.0);
      }
      
      let localAmount = _round2(expenseData.localAmount !== undefined ? expenseData.localAmount : expenseData.amount);
      if (localAmount <= 0) throw new Error('Amount must be positive');

      let amount = expenseCurrency === 'INR' ? localAmount : _round2(localAmount * exchangeRate);

      if (!Array.isArray(trip.expenses)) trip.expenses = [];

      const expId = expenseData.id || _generateId('gexp');
      let linkedTxId = null;

      const shouldLink = Boolean(options.linkToCentralLedger || expenseData.linkToCentralLedger);
      const chosenAccount = options.account || expenseData.paymentMode || expenseData.account || 'Bank';

      if (shouldLink && window.LM_InterlinkEngine?.recordInterlinkedTx) {
        try {
          const recorded = await window.LM_InterlinkEngine.recordInterlinkedTx({
            sourceModule: 'trips',
            refType: 'trip_expense',
            amount: amount,
            date: expenseData.date || _todayISO(),
            type: 'out',
            category: 'Travel',
            account: chosenAccount,
            note: `Trip: ${trip.name} · ${title}`,
            subDetails: {
              tripId: trip.id,
              tripName: trip.name,
              currency: expenseCurrency,
              localAmount: localAmount
            }
          });
          if (recorded && recorded.id) linkedTxId = recorded.id;
        } catch (e) {
          console.warn('[TripService] Failed to record general expense interlink:', e);
        }
      }

      function resolvePerson(identifier) {
        if (!identifier) return trip.persons[0]?.id || 'p1';
        const p = trip.persons.find(x => x.id === identifier || x.name === identifier || (x.name && x.name.toLowerCase() === String(identifier).toLowerCase()));
        return p ? p.id : identifier;
      }

      const rawShared = Array.isArray(expenseData.sharedWith) && expenseData.sharedWith.length
        ? expenseData.sharedWith
        : (Array.isArray(expenseData.splitBetween) && expenseData.splitBetween.length ? expenseData.splitBetween : trip.persons.map(p => p.id));

      const nowIso = new Date().toISOString();
      const expense = {
        id: expId,
        title: title,
        amount: amount,
        currency: expenseCurrency,
        localAmount: localAmount,
        exchangeRate: exchangeRate,
        receiptId: expenseData.receiptId || null,
        receiptUrl: expenseData.receiptUrl || null,
        date: expenseData.date || _todayISO(),
        time: expenseData.time || _nowTimeHHMM(),
        createdAt: expenseData.createdAt || nowIso,
        updatedAt: nowIso,
        paidBy: resolvePerson(expenseData.paidBy),
        sharedWith: Array.from(new Set(rawShared.map(resolvePerson))),
        paymentMethod: expenseData.paymentMethod || expenseData.paymentMode || 'Cash',
        category: expenseData.category || 'General',
        splitType: expenseData.splitType || 'equal', // 'equal' | 'exact' | 'shares'
        splitDetails: (expenseData.splitDetails && typeof expenseData.splitDetails === 'object') ? expenseData.splitDetails : null,
        linkedTxId: linkedTxId
      };

      // Auto-sync fuel log to linked vehicle if applicable
      if ((expense.category === 'Fuel' || String(expense.category).toLowerCase() === 'transit' || options.syncFuelToVehicle) && trip.vehicleId) {
        try {
          await this.syncFuelExpenseToVehicle(tripId, expense);
        } catch (e) {
          console.warn('[TripService] Fuel sync error:', e);
        }
      }

      trip.expenses.push(expense);
      await this.saveTripToDB(trip);
      return expense;
    },

    updateGeneralExpense: async function (tripId, expId, updates) {
      const trip = this.getTrip(tripId);
      if (!trip || !Array.isArray(trip.expenses)) throw new Error('Trip or expenses not found');

      const exp = trip.expenses.find(e => String(e.id) === String(expId));
      if (!exp) throw new Error('General expense not found');

      this._applyExpenseUpdates(trip, exp, updates, 'General');
      await this._syncLinkedExpenseTx(exp);
      await this.saveTripToDB(trip);
      return exp;
    },

    deleteGeneralExpense: async function (tripId, expId, shouldRollbackTx = true) {
      const trip = this.getTrip(tripId);
      if (!trip || !Array.isArray(trip.expenses)) return false;

      const exp = trip.expenses.find(e => String(e.id) === String(expId));
      if (exp && exp.linkedTxId && shouldRollbackTx && window.LM_InterlinkEngine?.revertInterlinkedTx) {
        try {
          await window.LM_InterlinkEngine.revertInterlinkedTx(exp.linkedTxId, true);
        } catch (e) {
          console.warn('[TripService] Error rolling back linked tx:', e);
        }
      }

      trip.expenses = trip.expenses.filter(e => String(e.id) !== String(expId));
      await this.saveTripToDB(trip);
      return true;
    },

    // ─────────────────────────────────────────────────────────────
    // 7. COMPREHENSIVE TRIP FINANCIAL ROLLUP
    // ─────────────────────────────────────────────────────────────
    getTripFinancials: function (tripId) {
      const trip = this.getTrip(tripId);
      if (!trip) {
        return {
          budgetCap: 0,
          totalPlannedCost: 0,
          totalPlanExpenses: 0,
          totalGeneralExpenses: 0,
          totalActualExpenses: 0,
          remainingBudget: 0,
          plannedVariance: 0,
          budgetUsagePercent: 0,
          categoryBreakdown: {},
          dayBreakdown: {},
          planItemsCount: 0,
          wishlistCount: 0
        };
      }

      const budgetCap = Number(trip.budgetCap) || 0;
      let totalPlanned = 0;
      let totalPlanActual = 0;
      const categoryBreakdown = {};
      const dayBreakdown = {};

      const plans = Array.isArray(trip.plans) ? trip.plans : [];
      plans.forEach(plan => {
        const est = Number(plan.estimatedCost) || 0;
        totalPlanned += est;

        const actual = (plan.expenses || []).reduce((s, e) => s + (Number(e.amount) || 0), 0);
        totalPlanActual += actual;

        // Category breakdown
        const cat = plan.category || 'General';
        if (!categoryBreakdown[cat]) {
          categoryBreakdown[cat] = { planned: 0, actual: 0 };
        }
        categoryBreakdown[cat].planned += est;
        categoryBreakdown[cat].actual += actual;

        // Day breakdown
        const day = plan.dayNumber || 1;
        if (!dayBreakdown[day]) {
          dayBreakdown[day] = { planned: 0, actual: 0 };
        }
        dayBreakdown[day].planned += est;
        dayBreakdown[day].actual += actual;
      });

      const generalExpenses = Array.isArray(trip.expenses) ? trip.expenses : [];
      const totalGeneral = generalExpenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);

      // Add general expenses to category breakdown
      generalExpenses.forEach(e => {
        const cat = e.category || 'General';
        if (!categoryBreakdown[cat]) categoryBreakdown[cat] = { planned: 0, actual: 0 };
        categoryBreakdown[cat].actual += (Number(e.amount) || 0);
      });

      // Add accommodations (stays) planned commitments and actual logged payments
      const accommodations = Array.isArray(trip.accommodations) ? trip.accommodations : [];
      let totalAccomPlanned = 0;
      let totalAccomActual = 0;
      let totalStayNights = 0;
      accommodations.forEach(acc => {
        if (acc.status === 'cancelled') return;
        const est = Number(acc.totalAmount) || 0;
        const actual = (acc.expenses || []).reduce((s, e) => s + (Number(e.amount) || 0), 0);
        totalAccomPlanned += est;
        totalAccomActual += actual;
        totalStayNights += Number(acc.nights) || 0;
        if (!categoryBreakdown.Stay) categoryBreakdown.Stay = { planned: 0, actual: 0 };
        categoryBreakdown.Stay.planned += est;
        categoryBreakdown.Stay.actual += actual;
      });
      totalPlanned += totalAccomPlanned;

      const totalActual = totalPlanActual + totalAccomActual + totalGeneral;
      const targetBudget = budgetCap > 0 ? budgetCap : totalPlanned;
      const remainingBudget = _round2(targetBudget - totalActual);
      const plannedVariance = _round2(totalPlanned - (totalPlanActual + totalAccomActual));
      const usagePct = targetBudget > 0 ? _round2((totalActual / targetBudget) * 100) : 0;

      // Pacing & Burn Velocity
      const tripDays = this.calculateTripDays(trip.startDate, trip.endDate) || 1;
      const dailyBudgetCap = budgetCap > 0 ? _round2(budgetCap / tripDays) : (totalPlanned > 0 ? _round2(totalPlanned / tripDays) : 0);

      const now = new Date();
      const start = new Date(trip.startDate);
      const daysElapsed = Math.max(1, Math.min(tripDays, Math.ceil((now - start) / 864e5)));
      const avgDailySpend = _round2(totalActual / daysElapsed);
      const projectedTotal = _round2(avgDailySpend * tripDays);
      const pacingVariance = targetBudget > 0 ? _round2(targetBudget - projectedTotal) : 0;
      const pacingStatus = targetBudget > 0 ? (pacingVariance >= 0 ? 'on_track' : 'over_pacing') : 'unbudgeted';

      return {
        currency: trip.currency || 'INR',
        exchangeRate: trip.exchangeRate || 1.0,
        budgetCap: _round2(budgetCap),
        totalPlannedCost: _round2(totalPlanned),
        plannedTotal: _round2(totalPlanned),
        totalPlanExpenses: _round2(totalPlanActual),
        totalAccommodationCost: _round2(totalAccomPlanned),
        totalAccommodationExpenses: _round2(totalAccomActual),
        totalGeneralExpenses: _round2(totalGeneral),
        totalActualExpenses: _round2(totalActual),
        actualTotal: _round2(totalActual),
        remainingBudget: remainingBudget,
        plannedVariance: plannedVariance,
        variance: plannedVariance,
        budgetUsagePercent: usagePct,
        percentBudgetUsed: usagePct,
        tripDays: tripDays,
        dailyBudgetCap: dailyBudgetCap,
        daysElapsed: daysElapsed,
        avgDailySpend: avgDailySpend,
        projectedTotal: projectedTotal,
        pacingVariance: pacingVariance,
        pacingStatus: pacingStatus,
        categoryBreakdown: categoryBreakdown,
        dayBreakdown: dayBreakdown,
        planItemsCount: plans.length,
        wishlistCount: (trip.wishlist || []).length,
        documentsCount: (trip.documents || []).length,
        accommodationsCount: accommodations.length,
        accommodationStats: {
          count: accommodations.filter(a => a.status !== 'cancelled').length,
          totalNights: totalStayNights,
          totalCost: _round2(totalAccomPlanned),
          paidTotal: _round2(totalAccomActual),
          balanceDue: _round2(Math.max(0, totalAccomPlanned - totalAccomActual))
        },
        packingStats: this.getPackingStats(tripId)
      };
    },

    // ─────────────────────────────────────────────────────────────
    // 8. MINIMUM CASH FLOW GROUP DEBT SETTLEMENT
    // ─────────────────────────────────────────────────────────────
    calculateSettlements: function (tripId) {
      const trip = this.getTrip(tripId);
      if (!trip || !Array.isArray(trip.persons) || trip.persons.length === 0) return [];

      const persons = trip.persons;
      const totals = {};
      persons.forEach(p => totals[p.id] = 0);

      // Collect all expenses (plan expenses + accommodation expenses + general expenses)
      const allExpenses = this._getAllRawExpenseObjects(trip);

      allExpenses.forEach(e => {
        const amt = Number(e.amount) || 0;
        const splits = this._computeExpenseSplits(trip, e);
        Object.keys(splits).forEach(pid => {
          if (totals[pid] !== undefined) {
            totals[pid] -= (Number(splits[pid]) || 0);
          }
        });

        const payerId = this._resolvePersonId(trip, e.paidBy);
        if (totals[payerId] !== undefined) {
          totals[payerId] += amt;
        }
      });

      // Apply recorded settlements so remaining transfers reflect post-settlement balances & flipped directions
      const pairSettlementMap = {};
      const recordedTransfers = [];
      (trip.settlements || []).forEach(x => {
        if (!x || (x.status !== 'collected' && x.status !== 'settled' && x.status !== 'partial')) return;
        const fromPid = String(this._resolvePersonId(trip, x.fromId || x.from));
        const toPid = String(this._resolvePersonId(trip, x.toId || x.to));
        const confirmed = _round2(Number(x.confirmedAmount ?? x.amount) || 0);
        if (confirmed <= 0.01) return;
        if (totals[fromPid] !== undefined) totals[fromPid] += confirmed;
        if (totals[toPid] !== undefined) totals[toPid] -= confirmed;
        const key = `${fromPid}=>${toPid}`;
        pairSettlementMap[key] = { record: x, confirmed, used: false };
        recordedTransfers.push({ key, fromPid, toPid, record: x, confirmed });
      });

      const debtors = [];
      const creditors = [];

      persons.forEach(p => {
        const net = _round2(totals[p.id] || 0);
        if (net < -0.01) {
          debtors.push({ id: p.id, name: p.name, balance: -net });
        } else if (net > 0.01) {
          creditors.push({ id: p.id, name: p.name, balance: net });
        }
      });

      const payments = [];
      let i = 0, j = 0;
      while (i < debtors.length && j < creditors.length) {
        const d = debtors[i];
        const c = creditors[j];
        const remAmt = _round2(Math.min(d.balance, c.balance));
        const settlementId = `settle_${d.id}_${c.id}`;
        const key = `${d.id}=>${c.id}`;
        const matched = pairSettlementMap[key];
        const settledAmount = matched ? matched.confirmed : 0;
        if (matched) matched.used = true;
        const totalPairAmt = _round2(remAmt + settledAmount);

        const fromPerson = persons.find(p => String(p.id) === String(d.id));
        const toPerson = persons.find(p => String(p.id) === String(c.id));

        payments.push({
          id: matched?.record?.id || settlementId,
          from: d.name || d.id,
          to: c.name || c.id,
          fromId: d.id,
          toId: c.id,
          fromName: d.name,
          toName: c.name,
          fromPhone: (fromPerson && fromPerson.phone) || '',
          fromUpiId: (fromPerson && fromPerson.upiId) || '',
          toPhone: (toPerson && toPerson.phone) || '',
          toUpiId: (toPerson && toPerson.upiId) || '',
          amount: totalPairAmt,
          settledAmount: settledAmount,
          remainingAmount: remAmt,
          payments: Array.isArray(matched?.record?.payments) ? matched.record.payments.slice() : [],
          settledAt: matched?.record?.settledAt || null,
          upiUrl: this.getUpiIntentUrl(trip.id, c.id, remAmt, trip.name, d.name),
          status: settledAmount > 0.01 ? 'partial' : 'pending'
        });

        d.balance = _round2(d.balance - remAmt);
        c.balance = _round2(c.balance - remAmt);

        if (d.balance <= 0.01) i++;
        if (c.balance <= 0.01) j++;
      }

      // Preserve fully settled (or previously paid) transfers so Undo & audit trail remain visible
      recordedTransfers.forEach(({ key, fromPid, toPid, record, confirmed }) => {
        if (pairSettlementMap[key]?.used) return;
        const fromPerson = persons.find(p => String(p.id) === String(fromPid));
        const toPerson = persons.find(p => String(p.id) === String(toPid));
        if (!fromPerson || !toPerson) return;
        payments.push({
          id: record.id || `settle_${fromPerson.id}_${toPerson.id}`,
          from: fromPerson.name || fromPerson.id,
          to: toPerson.name || toPerson.id,
          fromId: fromPerson.id,
          toId: toPerson.id,
          fromName: fromPerson.name,
          toName: toPerson.name,
          fromPhone: fromPerson.phone || '',
          fromUpiId: fromPerson.upiId || '',
          toPhone: toPerson.phone || '',
          toUpiId: toPerson.upiId || '',
          amount: confirmed,
          settledAmount: confirmed,
          remainingAmount: 0,
          payments: Array.isArray(record.payments) ? record.payments.slice() : [],
          settledAt: record.settledAt || null,
          upiUrl: '',
          status: 'settled'
        });
      });

      return payments;
    },

    calculateGroupSettlement: function (tripId) {
      return this.calculateSettlements(tripId);
    },

    markSettlementPaid: async function (tripId, settlementIdOrFrom, toIdOrBool = true, options = {}) {
      const trip = this.getTrip(tripId);
      if (!trip) throw new Error('Trip not found');
      if (!Array.isArray(trip.settlements)) trip.settlements = [];

      const computed = this.calculateSettlements(tripId);
      const matchedComputed = computed.find(p =>
        p.id === settlementIdOrFrom ||
        (String(p.fromId) === String(settlementIdOrFrom) && String(p.toId) === String(toIdOrBool))
      );

      let item = trip.settlements.find(s =>
        s.id === settlementIdOrFrom ||
        (s.from === settlementIdOrFrom && s.to === toIdOrBool) ||
        (s.fromId === settlementIdOrFrom && s.toId === toIdOrBool)
      );
      if (!item) {
        const defAmt = matchedComputed ? matchedComputed.amount : 0;
        item = {
          id: matchedComputed ? matchedComputed.id : settlementIdOrFrom,
          from: matchedComputed ? matchedComputed.fromId : settlementIdOrFrom,
          to: matchedComputed ? matchedComputed.toId : toIdOrBool,
          fromId: matchedComputed ? matchedComputed.fromId : settlementIdOrFrom,
          toId: matchedComputed ? matchedComputed.toId : toIdOrBool,
          amount: defAmt,
          confirmedAmount: defAmt,
          status: 'collected',
          settledAt: new Date().toISOString()
        };
        trip.settlements.push(item);
      } else {
        item.status = 'collected';
        if ((!item.confirmedAmount || item.confirmedAmount <= 0) && matchedComputed) {
          item.amount = matchedComputed.amount;
          item.confirmedAmount = matchedComputed.amount;
        }
        item.settledAt = new Date().toISOString();
      }

      if (options.linkToCentralLedger && item.amount > 0) {
        await this.updateSettlementPayment(tripId, item.fromId || item.from, item.toId || item.to, item.amount, options);
        return true;
      }

      await this.saveTripToDB(trip);
      return true;
    },

    updateSettlementPayment: async function (tripId, fromId, toId, confirmedAmount, options = {}) {
      const trip = this.getTrip(tripId);
      if (!trip) throw new Error('Trip not found');

      if (!Array.isArray(trip.settlements)) trip.settlements = [];
      const computed = this.calculateSettlements(tripId);
      const matchedComputed = computed.find(p =>
        (String(p.fromId || p.from) === String(fromId) && String(p.toId || p.to) === String(toId)) ||
        (p.from === fromId && p.to === toId) ||
        (p.id === `settle_${fromId}_${toId}`)
      );

      let s = trip.settlements.find(x =>
        (x.from === fromId && x.to === toId) ||
        (x.fromId === fromId && x.toId === toId) ||
        (x.id === `settle_${fromId}_${toId}`)
      );
      const amtNum = _round2(Number(confirmedAmount) || 0);
      const expectedTotal = _round2(Math.max(
        Number(s?.amount) || 0,
        Number(options.totalExpected) || 0,
        matchedComputed ? (Number(matchedComputed.amount) || 0) : 0,
        amtNum
      ));

      if (!s) {
        s = {
          id: `settle_${fromId}_${toId}`,
          from: fromId,
          to: toId,
          fromId: fromId,
          toId: toId,
          amount: expectedTotal,
          confirmedAmount: 0,
          payments: [],
          status: 'uncollected'
        };
        trip.settlements.push(s);
      } else {
        s.amount = expectedTotal;
      }
      if (!Array.isArray(s.payments)) s.payments = [];

      if (options.incremental) {
        s.confirmedAmount = _round2((Number(s.confirmedAmount) || 0) + amtNum);
        if (s.confirmedAmount > s.amount) s.amount = s.confirmedAmount;
      } else {
        s.confirmedAmount = amtNum;
        if (!s.amount || amtNum > s.amount) s.amount = amtNum;
      }
      const isComplete = s.confirmedAmount >= (s.amount || amtNum) - 0.01;
      s.status = isComplete ? 'collected' : (s.confirmedAmount > 0.01 ? 'partial' : 'uncollected');
      s.settledAt = isComplete ? new Date().toISOString() : null;

      // Interlink with Central Ledger / Bank Account if requested
      let linkedTxId = null;
      if (options.linkToCentralLedger && amtNum > 0 && typeof window !== 'undefined' && window.LM_InterlinkEngine && typeof window.LM_InterlinkEngine.recordInterlinkedTx === 'function') {
        try {
          const fromPerson = (trip.persons || []).find(p => p.id === fromId || p.name === fromId);
          const toPerson = (trip.persons || []).find(p => p.id === toId || p.name === toId);
          const fromName = fromPerson ? fromPerson.name : fromId;
          const toName = toPerson ? toPerson.name : toId;

          const isMainPayer = Boolean(fromPerson?.isMainUser || fromId === 'p_me' || fromId === 'user_self');
          const isMainReceiver = Boolean(toPerson?.isMainUser || toId === 'p_me' || toId === 'user_self');

          // Record if main user is involved or if explicit recording requested
          if (isMainPayer || isMainReceiver || options.forceRecord) {
            const isRecovery = isMainReceiver;
            const chosenAccount = options.account || 'Bank';
            const interlinkParams = {
              sourceModule: 'trips',
              refType: 'trip_settlement',
              sourceId: s.id || `settle_${fromId}_${toId}`,
              tripId: trip.id,
              entityName: `${trip.name} - Settlement`,
              amount: amtNum,
              date: options.date || _todayISO(),
              type: isRecovery ? 'in' : 'out',
              category: 'Travel',
              account: chosenAccount,
              note: isRecovery
                ? `Trip Settlement: Received ₹${amtNum} from ${fromName} (${trip.name})`
                : `Trip Settlement: Paid ₹${amtNum} to ${toName} (${trip.name})`,
              subDetails: {
                tripId: trip.id,
                tripName: trip.name,
                fromName: fromName,
                toName: toName,
                settlementId: s.id,
                isRecovery: isRecovery,
                paymentMode: options.paymentMode || 'UPI'
              }
            };
            const rec = await window.LM_InterlinkEngine.recordInterlinkedTx(interlinkParams);
            if (rec && rec.id) {
              linkedTxId = rec.id;
              s.linkedTxId = rec.id;
            }
          }
        } catch (e) {
          console.warn('[TripService] Settlement interlink failed:', e);
        }
      }

      if (amtNum > 0) {
        const entry = {
          id: 'spay_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
          amount: amtNum,
          date: options.date || _todayISO(),
          account: options.linkToCentralLedger ? (options.account || 'Bank') : '',
          mode: options.paymentMode || 'UPI',
          note: (options.note || '').trim(),
          linkedTxId: linkedTxId,
          createdAt: new Date().toISOString()
        };
        if (options.incremental) {
          s.payments.push(entry);
        } else {
          s.payments = [entry];
        }
      }

      await this.saveTripToDB(trip);
      return s;
    },

    deleteSettlementInstallment: async function (tripId, fromId, toId, entryId) {
      const trip = this.getTrip(tripId);
      if (!trip) throw new Error('Trip not found');
      if (!Array.isArray(trip.settlements)) return false;

      const target = trip.settlements.find(x =>
        (x.from === fromId && x.to === toId) ||
        (x.fromId === fromId && x.toId === toId) ||
        (x.id === `settle_${fromId}_${toId}`)
      );
      if (!target || !Array.isArray(target.payments)) return false;

      const entry = target.payments.find(p => String(p.id) === String(entryId));
      if (!entry) return false;

      if (entry.linkedTxId && window.LM_InterlinkEngine?.revertInterlinkedTx) {
        try {
          await window.LM_InterlinkEngine.revertInterlinkedTx(entry.linkedTxId, true);
        } catch (e) {
          console.warn('[TripService] Error rolling back installment linked tx:', e);
        }
      }

      target.payments = target.payments.filter(p => String(p.id) !== String(entryId));
      target.confirmedAmount = _round2(Math.max(0, (Number(target.confirmedAmount) || 0) - (Number(entry.amount) || 0)));
      if (target.linkedTxId === entry.linkedTxId) {
        const lastWithTx = [...target.payments].reverse().find(p => p.linkedTxId);
        target.linkedTxId = lastWithTx ? lastWithTx.linkedTxId : null;
      }

      if (target.confirmedAmount <= 0.01 && target.payments.length === 0) {
        trip.settlements = trip.settlements.filter(x => x !== target);
      } else {
        target.settledAt = null;
        target.status = target.confirmedAmount >= (target.amount || 0) - 0.01 ? 'collected' : 'partial';
      }

      await this.saveTripToDB(trip);
      return true;
    },

    resetSettlementPayment: async function (tripId, fromId, toId) {
      const trip = this.getTrip(tripId);
      if (!trip) throw new Error('Trip not found');
      if (!Array.isArray(trip.settlements)) return false;

      const target = trip.settlements.find(x =>
        (x.from === fromId && x.to === toId) ||
        (x.fromId === fromId && x.toId === toId) ||
        (x.id === `settle_${fromId}_${toId}`)
      );
      if (target && window.LM_InterlinkEngine?.revertInterlinkedTx) {
        const txIds = new Set();
        if (target.linkedTxId) txIds.add(target.linkedTxId);
        (target.payments || []).forEach(p => { if (p && p.linkedTxId) txIds.add(p.linkedTxId); });
        for (const txId of txIds) {
          try {
            await window.LM_InterlinkEngine.revertInterlinkedTx(txId, true);
          } catch (e) {
            console.warn('[TripService] Error rolling back settlement linked tx:', e);
          }
        }
      }

      trip.settlements = trip.settlements.filter(x => x !== target);
      await this.saveTripToDB(trip);
      return true;
    },

    markAllSettled: async function (tripId) {
      const trip = this.getTrip(tripId);
      if (!trip) throw new Error('Trip not found');

      const nowIso = new Date().toISOString();
      const existingList = Array.isArray(trip.settlements) ? trip.settlements : [];
      const payments = this.calculateSettlements(tripId);
      trip.settlements = payments.map(p => {
        const prev = existingList.find(x =>
          x.id === p.id ||
          (String(x.fromId || x.from) === String(p.fromId) && String(x.toId || x.to) === String(p.toId))
        );
        return {
          id: p.id,
          from: p.from,
          to: p.to,
          fromId: p.fromId,
          toId: p.toId,
          amount: p.amount,
          confirmedAmount: p.amount,
          payments: Array.isArray(prev?.payments) ? prev.payments : (Array.isArray(p.payments) ? p.payments : []),
          linkedTxId: prev?.linkedTxId || null,
          status: 'collected',
          settledAt: prev?.settledAt || nowIso
        };
      });

      await this.saveTripToDB(trip);
      return trip.settlements;
    },

    resetAllSettlements: async function (tripId) {
      const trip = this.getTrip(tripId);
      if (!trip) throw new Error('Trip not found');
      if (!Array.isArray(trip.settlements) || trip.settlements.length === 0) return false;

      if (window.LM_InterlinkEngine?.revertInterlinkedTx) {
        const txIds = new Set();
        trip.settlements.forEach(st => {
          if (!st) return;
          if (st.linkedTxId) txIds.add(st.linkedTxId);
          (st.payments || []).forEach(p => { if (p && p.linkedTxId) txIds.add(p.linkedTxId); });
        });
        for (const txId of txIds) {
          try {
            await window.LM_InterlinkEngine.revertInterlinkedTx(txId, true);
          } catch (e) {
            console.warn('[TripService] Error rolling back group settlement tx:', e);
          }
        }
      }

      trip.settlements = [];
      await this.saveTripToDB(trip);
      return true;
    },

    getUpiIntentUrl: function (fromNameOrTripId, toNameOrId, amount, tripName = '', fromNameHint = '') {
      amount = _round2(amount);
      if (amount <= 0) return '';
      let toName = toNameOrId;
      let fromName = fromNameHint || fromNameOrTripId;
      let tName = tripName;

      // If first argument is a trip ID
      const trip = this.getTrip(fromNameOrTripId);
      let upiPa = '';
      if (trip) {
        tName = trip.name;
        const target = (trip.persons || []).find(p => p.id === toNameOrId || p.name === toNameOrId);
        if (target) {
          toName = target.name;
          if (target.upiId && target.upiId.trim()) upiPa = target.upiId.trim();
        }
        if (fromNameHint) {
          const fromP = (trip.persons || []).find(p => p.id === fromNameHint || p.name === fromNameHint);
          fromName = fromP ? fromP.name : fromNameHint;
        } else {
          fromName = 'Trip Partner';
        }
      } else if (typeof toNameOrId === 'string' && toNameOrId.includes('@')) {
        upiPa = toNameOrId.trim();
      }

      if (!upiPa) return '';

      const note = encodeURIComponent(`Settlement: ${tName || 'Trip'} - ${fromName} to ${toName}`);
      const cleanName = encodeURIComponent(toName || 'Trip Partner');
      return `upi://pay?pa=${upiPa}&pn=${cleanName}&am=${amount}&tn=${note}&cu=INR`;
    },

    getShareablePayUrl: function (fromNameOrTripId, toNameOrId, amount, tripName = '', fromNameHint = '') {
      amount = _round2(amount);
      if (amount <= 0) return '';
      let toName = toNameOrId;
      let fromName = fromNameHint || fromNameOrTripId;
      let tName = tripName;
      let upiPa = '';

      const trip = this.getTrip(fromNameOrTripId);
      if (trip) {
        tName = trip.name;
        const target = (trip.persons || []).find(p => String(p.id) === String(toNameOrId) || p.name === toNameOrId);
        if (target) {
          toName = target.name;
          if (target.upiId && target.upiId.trim()) upiPa = target.upiId.trim();
        }
        if (fromNameHint) {
          const fromP = (trip.persons || []).find(p => String(p.id) === String(fromNameHint) || p.name === fromNameHint);
          fromName = fromP ? fromP.name : fromNameHint;
        } else {
          fromName = 'Trip Partner';
        }
      } else if (typeof toNameOrId === 'string' && toNameOrId.includes('@')) {
        upiPa = toNameOrId.trim();
      }

      if (!upiPa) return '';

      let baseUrl = 'https://jeeventhiranv.github.io/LedgerMate/';
      try {
        if (typeof window !== 'undefined' && window.location && /^https:\/\//i.test(window.location.origin || '') && !/localhost|127\.0\.0\.1/i.test(window.location.origin)) {
          baseUrl = window.location.origin + (window.location.pathname || '/');
        }
      } catch (e) {}

      const noteText = `Settlement: ${tName || 'Trip'} - ${fromName} to ${toName}`;
      return `${baseUrl}?pay=upi&pa=${encodeURIComponent(upiPa)}&pn=${encodeURIComponent(toName || 'Trip Partner')}&am=${encodeURIComponent(String(amount))}&tn=${encodeURIComponent(noteText)}`;
    },

    // ─────────────────────────────────────────────────────────────
    // 9. MULTI-CURRENCY & FX ENGINE
    // ─────────────────────────────────────────────────────────────
    SUPPORTED_CURRENCIES: ['INR', 'USD', 'EUR', 'GBP', 'AED', 'THB', 'SGD', 'JPY', 'IDR', 'CAD', 'AUD', 'CHF'],

    convertCurrency: function (amount, fromCurrency, toCurrency = 'INR', customRate = null) {
      fromCurrency = (fromCurrency || 'INR').toUpperCase();
      toCurrency = (toCurrency || 'INR').toUpperCase();
      if (fromCurrency === toCurrency) return _round2(amount);

      if (customRate && customRate > 0) {
        if (toCurrency === 'INR') return _round2(amount * customRate);
        if (fromCurrency === 'INR') return _round2(amount / customRate);
      }

      // Check if enterprise LM_FX is available
      if (typeof window !== 'undefined' && window.LM_FX && typeof window.LM_FX.convert === 'function') {
        try {
          return _round2(window.LM_FX.convert(amount, fromCurrency, toCurrency));
        } catch (e) {}
      }

      const fromRate = DEFAULT_FX_RATES[fromCurrency] || 1.0;
      const toRate = DEFAULT_FX_RATES[toCurrency] || 1.0;

      const inrAmount = (Number(amount) || 0) * fromRate;
      return _round2(inrAmount / toRate);
    },

    setTripCurrency: async function (tripId, currency, exchangeRate = null) {
      const trip = this.getTrip(tripId);
      if (!trip) throw new Error('Trip not found');
      trip.currency = (currency || 'INR').toUpperCase();
      if (exchangeRate) {
        trip.exchangeRate = Number(exchangeRate);
      } else if (typeof window !== 'undefined' && window.LM_FX && typeof window.LM_FX.getRate === 'function') {
        trip.exchangeRate = window.LM_FX.getRate(trip.currency, 'INR');
      } else {
        trip.exchangeRate = DEFAULT_FX_RATES[trip.currency] || 1.0;
      }
      await this.saveTripToDB(trip);
      return trip;
    },

    // ─────────────────────────────────────────────────────────────
    // 10. PACKING CHECKLIST MANAGEMENT & PRESETS
    // ─────────────────────────────────────────────────────────────
    getPackingStats: function (tripId) {
      const trip = this.getTrip(tripId);
      if (!trip || !Array.isArray(trip.packingList)) {
        return { total: 0, packed: 0, pending: 0, percent: 0 };
      }
      const total = trip.packingList.length;
      const packed = trip.packingList.filter(i => i.packed).length;
      const pending = total - packed;
      const percent = total > 0 ? Math.round((packed / total) * 100) : 0;
      return { total, packed, pending, percent };
    },

    addPackingItem: async function (tripId, itemData) {
      const trip = this.getTrip(tripId);
      if (!trip) throw new Error('Trip not found');
      if (!itemData || !itemData.item) throw new Error('Item name is required');

      if (!Array.isArray(trip.packingList)) trip.packingList = [];

      const newItem = {
        id: itemData.id || _generateId('pack'),
        item: itemData.item.trim(),
        category: itemData.category || 'general', // 'clothing' | 'toiletries' | 'electronics' | 'documents' | 'medical' | 'gear'
        packed: Boolean(itemData.packed),
        createdAt: new Date().toISOString()
      };

      trip.packingList.push(newItem);
      await this.saveTripToDB(trip);
      return newItem;
    },

    togglePackingItem: async function (tripId, itemId) {
      const trip = this.getTrip(tripId);
      if (!trip || !Array.isArray(trip.packingList)) throw new Error('Trip or packing list not found');

      const item = trip.packingList.find(i => String(i.id) === String(itemId));
      if (!item) throw new Error('Packing item not found');

      item.packed = !item.packed;
      await this.saveTripToDB(trip);
      return item;
    },

    deletePackingItem: async function (tripId, itemId) {
      const trip = this.getTrip(tripId);
      if (!trip || !Array.isArray(trip.packingList)) return false;

      trip.packingList = trip.packingList.filter(i => String(i.id) !== String(itemId));
      await this.saveTripToDB(trip);
      return true;
    },

    populatePackingPreset: async function (tripId, presetKey = 'general') {
      const trip = this.getTrip(tripId);
      if (!trip) throw new Error('Trip not found');

      const presetItems = PACKING_PRESETS[presetKey] || PACKING_PRESETS.general;
      if (!Array.isArray(trip.packingList)) trip.packingList = [];

      let addedCount = 0;
      presetItems.forEach(p => {
        const exists = trip.packingList.some(existing => existing.item.toLowerCase() === p.item.toLowerCase());
        if (!exists) {
          trip.packingList.push({
            id: _generateId('pack'),
            item: p.item,
            category: p.category || 'general',
            packed: false,
            createdAt: new Date().toISOString()
          });
          addedCount++;
        }
      });

      await this.saveTripToDB(trip);
      return { addedCount, total: trip.packingList.length };
    },

    // ─────────────────────────────────────────────────────────────
    // 11. DIGITAL DOCUMENT LOCKER
    // ─────────────────────────────────────────────────────────────
    addDocument: async function (tripId, docData) {
      const trip = this.getTrip(tripId);
      if (!trip) throw new Error('Trip not found');
      if (!docData || !docData.title) throw new Error('Document title is required');

      if (!Array.isArray(trip.documents)) trip.documents = [];

      const doc = {
        id: docData.id || _generateId('doc'),
        title: docData.title.trim(),
        type: docData.type || 'other', // 'flight' | 'hotel' | 'visa' | 'insurance' | 'contact' | 'other'
        refCode: (docData.refCode || '').trim(),
        eventDate: (docData.eventDate || '').trim(),
        eventTime: (docData.eventTime || '').trim(),
        linkedPlanId: docData.linkedPlanId || null,
        notes: (docData.notes || '').trim(),
        attachmentUrl: docData.attachmentUrl || null,
        createdAt: new Date().toISOString()
      };

      trip.documents.push(doc);
      await this.saveTripToDB(trip);
      return doc;
    },

    updateDocument: async function (tripId, docId, updates) {
      const trip = this.getTrip(tripId);
      if (!trip || !Array.isArray(trip.documents)) throw new Error('Trip or documents not found');

      const doc = trip.documents.find(d => String(d.id) === String(docId));
      if (!doc) throw new Error('Document not found');

      if (updates.title !== undefined) doc.title = updates.title.trim();
      if (updates.type !== undefined) doc.type = updates.type;
      if (updates.refCode !== undefined) doc.refCode = updates.refCode.trim();
      if (updates.eventDate !== undefined) doc.eventDate = (updates.eventDate || '').trim();
      if (updates.eventTime !== undefined) doc.eventTime = (updates.eventTime || '').trim();
      if (updates.linkedPlanId !== undefined) doc.linkedPlanId = updates.linkedPlanId || null;
      if (updates.notes !== undefined) doc.notes = updates.notes.trim();
      if (updates.attachmentUrl !== undefined) doc.attachmentUrl = updates.attachmentUrl;

      await this.saveTripToDB(trip);
      return doc;
    },

    deleteDocument: async function (tripId, docId) {
      const trip = this.getTrip(tripId);
      if (!trip || !Array.isArray(trip.documents)) return false;

      trip.documents = trip.documents.filter(d => String(d.id) !== String(docId));
      await this.saveTripToDB(trip);
      return true;
    },

    // ─────────────────────────────────────────────────────────────
    // 11B. ACCOMMODATIONS & HOTEL STAY MANAGEMENT
    // ─────────────────────────────────────────────────────────────
    calculateNights: function (checkInDate, checkOutDate) {
      if (!checkInDate || !checkOutDate) return 1;
      const s = Date.parse(checkInDate);
      const e = Date.parse(checkOutDate);
      if (isNaN(s) || isNaN(e)) return 1;
      return Math.max(1, Math.round((e - s) / 864e5));
    },

    getAccommodationFinancials: function (stayOrTripId, maybeStayId) {
      let stay = stayOrTripId;
      if (typeof stayOrTripId === 'string' && maybeStayId) {
        const trip = this.getTrip(stayOrTripId);
        stay = (trip?.accommodations || []).find(a => String(a.id) === String(maybeStayId));
      }
      if (!stay) return { totalAmount: 0, paidTotal: 0, balanceDue: 0, paymentStatus: 'unpaid', nights: 1, perNight: 0 };
      const totalAmount = _round2(stay.totalAmount || 0);
      const paidTotal = _round2((stay.expenses || []).reduce((s, e) => s + (Number(e.amount) || 0), 0));
      const balanceDue = _round2(Math.max(0, totalAmount - paidTotal));
      let paymentStatus = 'unpaid';
      if (totalAmount > 0 && paidTotal >= totalAmount - 0.01) paymentStatus = 'paid';
      else if (paidTotal > 0) paymentStatus = 'partial';
      const nights = Number(stay.nights) || this.calculateNights(stay.checkInDate, stay.checkOutDate);
      const perNight = stay.pricePerNight ? _round2(stay.pricePerNight) : (nights > 0 ? _round2(totalAmount / nights) : 0);
      return { totalAmount, paidTotal, balanceDue, paymentStatus, nights, perNight };
    },

    addAccommodation: async function (tripId, stayData) {
      const trip = this.getTrip(tripId);
      if (!trip) throw new Error('Trip not found');
      const name = (stayData && (stayData.name || stayData.hotelName || stayData.title || '')).trim();
      if (!name) throw new Error('Hotel / accommodation name is required');

      if (!Array.isArray(trip.accommodations)) trip.accommodations = [];

      const checkInDate = (stayData.checkInDate || trip.startDate || _todayISO()).trim();
      const checkOutDate = (stayData.checkOutDate || trip.endDate || checkInDate).trim();
      if (checkInDate && checkOutDate && checkOutDate < checkInDate) {
        throw new Error('Check-out date cannot be before check-in date');
      }
      const nights = this.calculateNights(checkInDate, checkOutDate);

      const currency = (stayData.currency || trip.currency || 'INR').toUpperCase();
      let exchangeRate = Number(stayData.exchangeRate);
      if (!exchangeRate || exchangeRate <= 0) {
        exchangeRate = currency === trip.currency ? (trip.exchangeRate || 1.0) : (DEFAULT_FX_RATES[currency] || 1.0);
      }

      let localAmount = _round2(stayData.localAmount !== undefined && stayData.localAmount !== '' ? stayData.localAmount : (stayData.totalAmount || 0));
      let totalAmount = currency === 'INR'
        ? _round2(stayData.totalAmount !== undefined && stayData.totalAmount !== '' ? stayData.totalAmount : localAmount)
        : _round2(stayData.totalAmount !== undefined && stayData.totalAmount !== '' && stayData.localAmount === undefined
          ? stayData.totalAmount
          : localAmount * exchangeRate);
      if (totalAmount === 0 && Number(stayData.pricePerNight) > 0) {
        totalAmount = _round2(Number(stayData.pricePerNight) * nights);
        localAmount = currency === 'INR' ? totalAmount : _round2(totalAmount / exchangeRate);
      }
      const pricePerNight = stayData.pricePerNight ? _round2(stayData.pricePerNight) : (nights > 0 ? _round2(totalAmount / nights) : 0);

      const stay = {
        id: stayData.id || _generateId('stay'),
        name: name,
        propertyType: stayData.propertyType || 'hotel', // 'hotel' | 'resort' | 'homestay' | 'villa' | 'hostel' | 'other'
        checkInDate: checkInDate,
        checkOutDate: checkOutDate,
        checkInTime: (stayData.checkInTime || '14:00').trim(),
        checkOutTime: (stayData.checkOutTime || '11:00').trim(),
        nights: nights,
        address: (stayData.address || stayData.location || '').trim(),
        mapUrl: (stayData.mapUrl || stayData.mapsUrl || stayData.mapsLink || '').trim(),
        phone: (stayData.phone || stayData.mobile || stayData.mobileNo || '').trim(),
        alternatePhone: (stayData.alternatePhone || '').trim(),
        contactName: (stayData.contactName || stayData.hostName || '').trim(),
        bookingRef: (stayData.bookingRef || stayData.refCode || '').trim(),
        roomDetails: (stayData.roomDetails || '').trim(),
        mealPlan: stayData.mealPlan || 'room_only', // 'room_only' | 'breakfast' | 'half_board' | 'full_board' | 'all_inclusive'
        status: stayData.status || 'booked', // 'shortlisted' | 'booked' | 'checked_in' | 'checked_out' | 'cancelled'
        currency: currency,
        exchangeRate: exchangeRate,
        localAmount: localAmount,
        totalAmount: totalAmount,
        pricePerNight: pricePerNight,
        attachmentUrl: stayData.attachmentUrl || null,
        notes: (stayData.notes || '').trim(),
        expenses: Array.isArray(stayData.expenses) ? stayData.expenses : [],
        createdAt: new Date().toISOString()
      };

      const coords = this.extractCoordinates(stay) || (stayData.lat !== undefined && stayData.lng !== undefined ? { lat: Number(stayData.lat), lng: Number(stayData.lng) } : null);
      if (coords) {
        stay.lat = coords.lat;
        stay.lng = coords.lng;
      }

      trip.accommodations.push(stay);
      trip.accommodations.sort((a, b) => (a.checkInDate || '').localeCompare(b.checkInDate || ''));

      await this.saveTripToDB(trip);
      return stay;
    },

    updateAccommodation: async function (tripId, stayId, updates) {
      const trip = this.getTrip(tripId);
      if (!trip || !Array.isArray(trip.accommodations)) throw new Error('Trip or accommodations not found');

      const stay = trip.accommodations.find(a => String(a.id) === String(stayId));
      if (!stay) throw new Error('Accommodation not found');

      if (updates.name !== undefined) stay.name = updates.name.trim() || stay.name;
      if (updates.propertyType !== undefined) stay.propertyType = updates.propertyType;
      if (updates.checkInDate !== undefined) stay.checkInDate = updates.checkInDate;
      if (updates.checkOutDate !== undefined) stay.checkOutDate = updates.checkOutDate;
      if (stay.checkInDate && stay.checkOutDate && stay.checkOutDate < stay.checkInDate) {
        throw new Error('Check-out date cannot be before check-in date');
      }
      stay.nights = this.calculateNights(stay.checkInDate, stay.checkOutDate);

      if (updates.checkInTime !== undefined) stay.checkInTime = updates.checkInTime.trim();
      if (updates.checkOutTime !== undefined) stay.checkOutTime = updates.checkOutTime.trim();
      if (updates.address !== undefined) stay.address = updates.address.trim();
      if (updates.mapUrl !== undefined || updates.mapsUrl !== undefined) {
        stay.mapUrl = (updates.mapUrl !== undefined ? updates.mapUrl : updates.mapsUrl || '').trim();
      }
      if (updates.phone !== undefined || updates.mobile !== undefined) {
        stay.phone = (updates.phone !== undefined ? updates.phone : updates.mobile || '').trim();
      }
      if (updates.alternatePhone !== undefined) stay.alternatePhone = updates.alternatePhone.trim();
      if (updates.contactName !== undefined) stay.contactName = updates.contactName.trim();
      if (updates.bookingRef !== undefined) stay.bookingRef = updates.bookingRef.trim();
      if (updates.roomDetails !== undefined) stay.roomDetails = updates.roomDetails.trim();
      if (updates.mealPlan !== undefined) stay.mealPlan = updates.mealPlan;
      if (updates.status !== undefined) stay.status = updates.status;
      if (updates.currency !== undefined) stay.currency = updates.currency.toUpperCase();
      if (updates.exchangeRate !== undefined) stay.exchangeRate = Number(updates.exchangeRate) || stay.exchangeRate || 1;
      if (updates.localAmount !== undefined) stay.localAmount = _round2(updates.localAmount);
      if (updates.totalAmount !== undefined) stay.totalAmount = _round2(updates.totalAmount);
      if (updates.pricePerNight !== undefined) stay.pricePerNight = _round2(updates.pricePerNight);
      else if (stay.nights > 0) stay.pricePerNight = _round2((stay.totalAmount || 0) / stay.nights);
      if (updates.attachmentUrl !== undefined) stay.attachmentUrl = updates.attachmentUrl;
      if (updates.notes !== undefined) stay.notes = updates.notes.trim();

      const coords = this.extractCoordinates(stay);
      if (coords) {
        stay.lat = coords.lat;
        stay.lng = coords.lng;
      }

      trip.accommodations.sort((a, b) => (a.checkInDate || '').localeCompare(b.checkInDate || ''));
      await this.saveTripToDB(trip);
      return stay;
    },

    deleteAccommodation: async function (tripId, stayId, shouldRollbackTxs = true) {
      const trip = this.getTrip(tripId);
      if (!trip || !Array.isArray(trip.accommodations)) return false;

      const stay = trip.accommodations.find(a => String(a.id) === String(stayId));
      if (stay && Array.isArray(stay.expenses) && shouldRollbackTxs) {
        for (const exp of stay.expenses) {
          if (exp.linkedTxId && window.LM_InterlinkEngine?.revertInterlinkedTx) {
            try {
              await window.LM_InterlinkEngine.revertInterlinkedTx(exp.linkedTxId, true);
            } catch (e) {
              console.warn('[TripService] Error rolling back stay linked tx:', e);
            }
          }
        }
      }

      trip.accommodations = trip.accommodations.filter(a => String(a.id) !== String(stayId));
      await this.saveTripToDB(trip);
      return true;
    },

    addAccommodationExpense: async function (tripId, stayId, expenseData, options = {}) {
      const trip = this.getTrip(tripId);
      if (!trip || !Array.isArray(trip.accommodations)) throw new Error('Trip or accommodations not found');

      const stay = trip.accommodations.find(a => String(a.id) === String(stayId));
      if (!stay) throw new Error('Accommodation not found');

      const title = (expenseData && (expenseData.title || expenseData.description || `${stay.name} Payment`)).trim();
      const expenseCurrency = (expenseData.currency || stay.currency || trip.currency || 'INR').toUpperCase();
      let exchangeRate = Number(expenseData.exchangeRate);
      if (!exchangeRate || exchangeRate <= 0) {
        exchangeRate = expenseCurrency === trip.currency ? (trip.exchangeRate || 1.0) : (DEFAULT_FX_RATES[expenseCurrency] || 1.0);
      }

      const localAmount = _round2(expenseData.localAmount !== undefined ? expenseData.localAmount : expenseData.amount);
      if (localAmount <= 0) throw new Error('Amount must be greater than zero');
      const amount = expenseCurrency === 'INR' ? localAmount : _round2(localAmount * exchangeRate);

      if (!Array.isArray(stay.expenses)) stay.expenses = [];
      const expId = expenseData.id || _generateId('sexp');
      let linkedTxId = null;

      const shouldLink = Boolean(options.linkToCentralLedger || expenseData.linkToCentralLedger);
      const chosenAccount = options.account || expenseData.paymentMode || expenseData.account || 'Bank';

      if (shouldLink && window.LM_InterlinkEngine?.recordInterlinkedTx) {
        try {
          const recorded = await window.LM_InterlinkEngine.recordInterlinkedTx({
            sourceModule: 'trips',
            refType: 'trip_expense',
            sourceId: stay.id,
            tripId: trip.id,
            entityName: `${trip.name} - ${stay.name}`,
            amount: amount,
            date: expenseData.date || stay.checkInDate || _todayISO(),
            type: 'out',
            category: 'Travel',
            account: chosenAccount,
            note: `Trip Stay: ${trip.name} · ${stay.name} · ${title}`,
            subDetails: {
              tripId: trip.id,
              tripName: trip.name,
              stayId: stay.id,
              stayName: stay.name,
              currency: expenseCurrency,
              localAmount: localAmount
            }
          });
          if (recorded && recorded.id) linkedTxId = recorded.id;
        } catch (e) {
          console.warn('[TripService] Failed to record stay expense interlink:', e);
        }
      }

      const resolvePerson = (identifier) => {
        if (!identifier) return trip.persons[0]?.id || 'p1';
        const p = (trip.persons || []).find(x => x.id === identifier || x.name === identifier || (x.name && x.name.toLowerCase() === String(identifier).toLowerCase()));
        return p ? p.id : identifier;
      };

      const rawShared = Array.isArray(expenseData.sharedWith) && expenseData.sharedWith.length
        ? expenseData.sharedWith
        : (Array.isArray(expenseData.splitBetween) && expenseData.splitBetween.length ? expenseData.splitBetween : (trip.persons || []).map(p => p.id));

      const nowIso = new Date().toISOString();
      const expense = {
        id: expId,
        title: title,
        amount: amount,
        currency: expenseCurrency,
        localAmount: localAmount,
        exchangeRate: exchangeRate,
        receiptId: expenseData.receiptId || null,
        receiptUrl: expenseData.receiptUrl || null,
        date: expenseData.date || stay.checkInDate || _todayISO(),
        time: expenseData.time || _nowTimeHHMM(),
        createdAt: expenseData.createdAt || nowIso,
        updatedAt: nowIso,
        paidBy: resolvePerson(expenseData.paidBy),
        sharedWith: Array.from(new Set(rawShared.map(resolvePerson))),
        paymentMethod: expenseData.paymentMethod || expenseData.paymentMode || 'UPI',
        category: 'Stay',
        splitType: expenseData.splitType || 'equal',
        splitDetails: (expenseData.splitDetails && typeof expenseData.splitDetails === 'object') ? expenseData.splitDetails : null,
        linkedTxId: linkedTxId
      };

      stay.expenses.push(expense);
      await this.saveTripToDB(trip);
      return expense;
    },

    updateAccommodationExpense: async function (tripId, stayId, expId, updates) {
      const trip = this.getTrip(tripId);
      if (!trip || !Array.isArray(trip.accommodations)) throw new Error('Trip or accommodations not found');

      const stay = trip.accommodations.find(a => String(a.id) === String(stayId));
      if (!stay || !Array.isArray(stay.expenses)) throw new Error('Accommodation not found');

      const exp = stay.expenses.find(e => String(e.id) === String(expId));
      if (!exp) throw new Error('Stay expense not found');

      this._applyExpenseUpdates(trip, exp, updates, 'Stay');
      await this._syncLinkedExpenseTx(exp);
      await this.saveTripToDB(trip);
      return exp;
    },

    deleteAccommodationExpense: async function (tripId, stayId, expId, shouldRollbackTx = true) {
      const trip = this.getTrip(tripId);
      if (!trip || !Array.isArray(trip.accommodations)) return false;

      const stay = trip.accommodations.find(a => String(a.id) === String(stayId));
      if (!stay || !Array.isArray(stay.expenses)) return false;

      const exp = stay.expenses.find(e => String(e.id) === String(expId));
      if (exp && exp.linkedTxId && shouldRollbackTx && window.LM_InterlinkEngine?.revertInterlinkedTx) {
        try {
          await window.LM_InterlinkEngine.revertInterlinkedTx(exp.linkedTxId, true);
        } catch (e) {
          console.warn('[TripService] Error rolling back stay linked tx:', e);
        }
      }

      stay.expenses = stay.expenses.filter(e => String(e.id) !== String(expId));
      await this.saveTripToDB(trip);
      return true;
    },

    getAccommodationForDate: function (tripId, dateStr) {
      const trip = this.getTrip(tripId);
      if (!trip || !Array.isArray(trip.accommodations) || !dateStr) return [];
      return trip.accommodations.filter(a => {
        if (a.status === 'cancelled' || !a.checkInDate) return false;
        const end = a.checkOutDate || a.checkInDate;
        return a.checkInDate <= dateStr && dateStr <= end;
      });
    },

    getAccommodationForDay: function (tripId, dayNumber) {
      const trip = this.getTrip(tripId);
      if (!trip || !trip.startDate) return [];
      const dateStr = _computeDayDateISO(trip.startDate, dayNumber);
      return this.getAccommodationForDate(tripId, dateStr);
    },

    // ─────────────────────────────────────────────────────────────
    // 12. VEHICLE FLEET & ROAD TRIP SYNC
    // ─────────────────────────────────────────────────────────────
    linkVehicle: async function (tripId, vehicleId, startOdo = null) {
      const trip = this.getTrip(tripId);
      if (!trip) throw new Error('Trip not found');
      trip.vehicleId = vehicleId;
      if (startOdo !== null) trip.startOdometer = Number(startOdo);
      await this.saveTripToDB(trip);
      return trip;
    },

    updateOdometer: async function (tripId, startOdo, endOdo) {
      const trip = this.getTrip(tripId);
      if (!trip) throw new Error('Trip not found');
      if (startOdo !== undefined) trip.startOdometer = startOdo !== null ? Number(startOdo) : null;
      if (endOdo !== undefined) {
        trip.endOdometer = endOdo !== null ? Number(endOdo) : null;
        if (trip.vehicleId && trip.endOdometer !== null && typeof window !== 'undefined' && window.LM_VehicleService && typeof window.LM_VehicleService.updateOdometer === 'function') {
          try {
            await window.LM_VehicleService.updateOdometer(trip.vehicleId, trip.endOdometer);
          } catch (e) {
            console.warn('[TripService] VehicleService odometer sync warning:', e);
          }
        }
      }
      await this.saveTripToDB(trip);
      return trip;
    },

    syncFuelExpenseToVehicle: async function (tripId, fuelExpenseData) {
      const trip = this.getTrip(tripId);
      if (!trip || !trip.vehicleId) return null;
      if (window.LM_VehicleService && typeof window.LM_VehicleService.addFuelLog === 'function') {
        try {
          return await window.LM_VehicleService.addFuelLog(trip.vehicleId, {
            date: fuelExpenseData.date || _todayISO(),
            amount: fuelExpenseData.amount,
            odometer: fuelExpenseData.odometer || trip.startOdometer || 0,
            liters: fuelExpenseData.liters || 0,
            pricePerLiter: fuelExpenseData.pricePerLiter || 0,
            fuelType: fuelExpenseData.fuelType || 'Petrol',
            fuelStation: fuelExpenseData.fuelStation || (trip.destination + ' Fuel Station'),
            notes: `Auto-synced from trip: ${trip.name}`
          });
        } catch (e) {
          console.warn('[TripService] Fuel log auto-sync error:', e);
        }
      }
      return null;
    },

    // ─────────────────────────────────────────────────────────────
    // 13. EXPORT & SHARE SUMMARY (SHARED HELPERS + REPORTS)
    // ─────────────────────────────────────────────────────────────
    _resolvePersonId: function (trip, identifier) {
      const persons = (trip && Array.isArray(trip.persons)) ? trip.persons : [];
      if (!identifier) return persons[0]?.id || 'p1';
      const idStr = String(identifier);
      const low = idStr.trim().toLowerCase();
      const found = persons.find(p =>
        String(p.id) === idStr ||
        (p.name && p.name.trim().toLowerCase() === low)
      );
      return found ? found.id : idStr;
    },

    _computeExpenseSplits: function (trip, expense) {
      const shares = {};
      if (!trip || !expense) return shares;
      const persons = Array.isArray(trip.persons) ? trip.persons : [];
      if (!persons.length) return shares;

      persons.forEach(p => { shares[p.id] = 0; });
      const amt = _round2(Number(expense.amount) || 0);
      if (amt <= 0) return shares;

      const validIds = new Set(persons.map(p => String(p.id)));
      const rawSharedList = (Array.isArray(expense.sharedWith) && expense.sharedWith.length)
        ? expense.sharedWith
        : (Array.isArray(expense.splitBetween) && expense.splitBetween.length ? expense.splitBetween : persons.map(p => p.id));

      const sharedUnique = [];
      const seen = new Set();
      rawSharedList.forEach(id => {
        const pid = this._resolvePersonId(trip, id);
        if (validIds.has(String(pid)) && !seen.has(String(pid))) {
          seen.add(String(pid));
          sharedUnique.push(pid);
        }
      });
      const participants = sharedUnique.length ? sharedUnique : persons.map(p => p.id);

      const allocateEqual = (memberIds, totalAmount) => {
        const totalPaise = Math.round(totalAmount * 100);
        const count = memberIds.length || 1;
        const base = Math.floor(totalPaise / count);
        const rem = totalPaise - base * count;
        memberIds.forEach((pid, idx) => {
          const paise = base + (idx < rem ? 1 : 0);
          shares[pid] = _round2((shares[pid] || 0) + paise / 100);
        });
      };

      if (expense.splitType === 'exact' && expense.splitDetails && typeof expense.splitDetails === 'object') {
        let matched = false;
        Object.keys(expense.splitDetails).forEach(k => {
          const pid = this._resolvePersonId(trip, k);
          if (validIds.has(String(pid))) {
            const val = _round2(Math.max(0, Number(expense.splitDetails[k]) || 0));
            shares[pid] = _round2((shares[pid] || 0) + val);
            if (val > 0) matched = true;
          }
        });
        if (!matched) allocateEqual(participants, amt);
        return shares;
      }

      if (expense.splitType === 'shares' && expense.splitDetails && typeof expense.splitDetails === 'object') {
        const weights = [];
        let totalShares = 0;
        const hasExplicitSharedWith = Array.isArray(expense.sharedWith) && expense.sharedWith.length > 0;
        const allowedSet = hasExplicitSharedWith ? new Set(participants.map(String)) : null;

        Object.keys(expense.splitDetails).forEach(k => {
          const pid = this._resolvePersonId(trip, k);
          if (!validIds.has(String(pid))) return;
          if (allowedSet && !allowedSet.has(String(pid))) return;
          const w = Math.max(0, Number(expense.splitDetails[k]) || 0);
          if (w > 0) {
            weights.push({ pid, w });
            totalShares += w;
          }
        });

        if (totalShares <= 0 && allowedSet) {
          Object.keys(expense.splitDetails).forEach(k => {
            const pid = this._resolvePersonId(trip, k);
            if (!validIds.has(String(pid))) return;
            const w = Math.max(0, Number(expense.splitDetails[k]) || 0);
            if (w > 0) {
              weights.push({ pid, w });
              totalShares += w;
            }
          });
        }

        if (totalShares > 0) {
          const totalPaise = Math.round(amt * 100);
          const rawAlloc = weights.map(item => {
            const exact = (totalPaise * item.w) / totalShares;
            const floored = Math.floor(exact);
            return { pid: item.pid, floored, rem: exact - floored };
          });
          const assigned = rawAlloc.reduce((s, x) => s + x.floored, 0);
          const diff = totalPaise - assigned;
          if (diff > 0) {
            const byRem = rawAlloc.slice().sort((a, b) => b.rem - a.rem);
            for (let idx = 0; idx < diff && idx < byRem.length; idx++) {
              byRem[idx].floored += 1;
            }
          }
          rawAlloc.forEach(item => {
            shares[item.pid] = _round2((shares[item.pid] || 0) + item.floored / 100);
          });
        } else {
          allocateEqual(participants, amt);
        }
        return shares;
      }

      allocateEqual(participants, amt);
      return shares;
    },

    _getAllRawExpenseObjects: function (trip) {
      const all = [];
      if (!trip) return all;
      (trip.plans || []).forEach(p => (p.expenses || []).forEach(e => all.push(e)));
      (trip.accommodations || []).forEach(a => (a.expenses || []).forEach(e => all.push(e)));
      (trip.expenses || []).forEach(e => all.push(e));
      return all;
    },

    _resolvePersonName: function (trip, pid) {
      const persons = (trip && trip.persons) || [];
      if (!pid) return persons[0]?.name || 'Partner';
      const found = persons.find(p => String(p.id) === String(pid) || (p.name && p.name.toLowerCase() === String(pid).toLowerCase()));
      return found ? found.name : String(pid);
    },

    _formatSplitSummary: function (trip, expense) {
      const persons = (trip && trip.persons) || [];
      const resolveName = (pid) => this._resolvePersonName(trip, pid);
      const splits = this._computeExpenseSplits(trip, expense);
      const activeIds = Object.keys(splits).filter(pid => (Number(splits[pid]) || 0) > 0);

      const activePairs = activeIds.map(pid => `${resolveName(pid)}: ${_fmtINR(splits[pid])}`);

      if (expense.splitType === 'exact' && expense.splitDetails && typeof expense.splitDetails === 'object') {
        const parts = Object.entries(expense.splitDetails)
          .filter(([, val]) => Number(val) > 0)
          .map(([k, val]) => `${resolveName(k)}: ${_fmtINR(val)}`);
        return parts.length ? `Exact (${parts.join(', ')})` : 'Exact split';
      }
      if (expense.splitType === 'shares' && expense.splitDetails && typeof expense.splitDetails === 'object') {
        const parts = activeIds
          .map(pid => `${resolveName(pid)}: ${expense.splitDetails[pid] ?? 1}x (${_fmtINR(splits[pid])})`);
        return parts.length ? `Shares (${parts.join(', ')})` : 'By shares';
      }
      if (persons.length > 0 && activeIds.length >= persons.length) {
        const firstVal = Number(splits[activeIds[0]]) || 0;
        const allSame = activeIds.every(pid => Math.abs((Number(splits[pid]) || 0) - firstVal) <= 0.05);
        if (allSame && firstVal > 0) {
          return `Equal (All ${persons.length} · ${_fmtINR(firstVal)} each)`;
        }
        return `Equal (All ${persons.length}${activePairs.length ? ` · ${activePairs.join(', ')}` : ''})`;
      }
      if (activeIds.length > 1) {
        const firstVal = Number(splits[activeIds[0]]) || 0;
        const allSame = activeIds.every(pid => Math.abs((Number(splits[pid]) || 0) - firstVal) <= 0.05);
        if (allSame && firstVal > 0) {
          return `Equal (${activeIds.map(resolveName).join(', ')} · ${_fmtINR(firstVal)} each)`;
        }
      }
      return activePairs.length ? `Equal (${activePairs.join(', ')})` : 'Equal split';
    },

    _collectTripExpenses: function (trip) {
      if (!trip) return [];
      const persons = trip.persons || [];
      const all = [];

      const pushExp = (e, sourceLabel, sourceId, planTitle, fallbackCat, fallbackDate) => {
        const splits = this._computeExpenseSplits(trip, e);
        const sharedIds = Object.keys(splits).filter(pid => (Number(splits[pid]) || 0) > 0);
        const fallbackShared = (Array.isArray(e.sharedWith) && e.sharedWith.length
          ? e.sharedWith
          : (Array.isArray(e.splitBetween) && e.splitBetween.length ? e.splitBetween : persons.map(p => p.id))
        ).map(String);
        const finalSharedIds = sharedIds.length ? sharedIds : fallbackShared;

        all.push({
          id: e.id,
          source: sourceLabel,
          sourceId: sourceId || null,
          planTitle: planTitle || '',
          title: planTitle ? `${planTitle} · ${e.title || 'Expense'}` : (e.title || 'General Expense'),
          rawTitle: e.title || 'Expense',
          amount: Number(e.amount) || 0,
          currency: e.currency || trip.currency || 'INR',
          localAmount: e.localAmount,
          exchangeRate: e.exchangeRate,
          paidBy: e.paidBy,
          paidByName: this._resolvePersonName(trip, e.paidBy),
          paymentMethod: e.paymentMethod || 'Cash',
          category: e.category || fallbackCat || 'General',
          date: e.date || fallbackDate || trip.startDate || '',
          time: e.time || '',
          createdAt: e.createdAt || '',
          updatedAt: e.updatedAt || '',
          splitType: e.splitType || 'equal',
          splitDetails: e.splitDetails || null,
          splitAmounts: splits,
          sharedWithIds: finalSharedIds,
          sharedWithNames: finalSharedIds.map(id => this._resolvePersonName(trip, id)),
          splitSummary: this._formatSplitSummary(trip, e),
          hasReceipt: Boolean(e.receiptUrl || e.receiptId),
          receiptUrl: e.receiptUrl || null,
          linkedTxId: e.linkedTxId || null
        });
      };

      (trip.plans || []).forEach(p => {
        const pDate = p.date || _computeDayDateISO(trip.startDate, p.dayNumber);
        (p.expenses || []).forEach(e => pushExp(e, 'plan', p.id, p.title, p.category, pDate));
      });
      (trip.accommodations || []).forEach(a => {
        (a.expenses || []).forEach(e => pushExp(e, 'accommodation', a.id, `🏨 ${a.name}`, 'Stay', a.checkInDate));
      });
      (trip.expenses || []).forEach(e => pushExp(e, 'general', null, '', 'General', trip.startDate));

      all.sort((a, b) => {
        const dCmp = (a.date || '').localeCompare(b.date || '');
        if (dCmp !== 0) return dCmp;
        const tCmp = (a.time || '').localeCompare(b.time || '');
        if (tCmp !== 0) return tCmp;
        return (a.createdAt || '').localeCompare(b.createdAt || '');
      });
      return all;
    },

    _getVehicleDisplayInfo: function (trip) {
      if (!trip) return null;
      let veh = trip.vehicleInfo || null;
      if (!veh && trip.vehicleId && typeof window !== 'undefined' && window.LM_VehicleService && typeof window.LM_VehicleService.getVehicleById === 'function') {
        const v = window.LM_VehicleService.getVehicleById(trip.vehicleId);
        if (v) veh = { name: v.name || 'Vehicle', regNumber: v.regNumber || '', type: v.type || '' };
      }
      const hasOdo = (trip.startOdometer !== null && trip.startOdometer !== undefined) || (trip.endOdometer !== null && trip.endOdometer !== undefined);
      if (!veh && !trip.vehicleId && !hasOdo) return null;

      const startOdo = (trip.startOdometer !== null && trip.startOdometer !== undefined) ? Number(trip.startOdometer) : null;
      const endOdo = (trip.endOdometer !== null && trip.endOdometer !== undefined) ? Number(trip.endOdometer) : null;
      const distanceKm = (startOdo !== null && endOdo !== null && endOdo >= startOdo) ? (endOdo - startOdo) : null;

      return {
        vehicleId: trip.vehicleId || null,
        name: veh?.name || (trip.vehicleId ? `Vehicle (${trip.vehicleId})` : 'Road Trip Odometer'),
        regNumber: veh?.regNumber || '',
        type: veh?.type || '',
        startOdometer: startOdo,
        endOdometer: endOdo,
        distanceKm: distanceKm
      };
    },

    _formatAttachmentDisplay: function (attachmentUrl) {
      if (!attachmentUrl || typeof attachmentUrl !== 'string') return '';
      const trimmed = attachmentUrl.trim();
      if (trimmed.startsWith('data:')) {
        if (trimmed.startsWith('data:application/pdf')) return '📄 [Attached Offline PDF]';
        if (trimmed.startsWith('data:image/')) return '🖼️ [Attached Offline Image]';
        return '📎 [Attached Offline File]';
      }
      return this._normalizeWebUrl(trimmed) || trimmed;
    },

    computeDayDate: function (startDate, dayNumber) {
      return _computeDayDateISO(startDate, dayNumber);
    },

    generateExpensesCSV: function (tripId) {
      const trip = this.getTrip(tripId);
      if (!trip) return '';
      const expenses = this._collectTripExpenses(trip);
      const headers = ['Date', 'Time', 'Source', 'Plan', 'Title', 'Category', 'Amount (INR)', 'Currency', 'Local Amount', 'Paid By', 'Payment Method', 'Split Type', 'Split Breakdown', 'Has Receipt'];
      const rows = [headers.map(_escapeCsvCell).join(',')];
      expenses.forEach(e => {
        rows.push([
          e.date,
          e.time || '',
          e.source,
          e.planTitle,
          e.rawTitle,
          e.category,
          e.amount,
          e.currency || 'INR',
          e.localAmount !== undefined && e.localAmount !== null ? e.localAmount : e.amount,
          e.paidByName,
          e.paymentMethod,
          e.splitType,
          e.splitSummary,
          e.hasReceipt ? 'Yes' : 'No'
        ].map(_escapeCsvCell).join(','));
      });
      return rows.join('\r\n');
    },

    generateWhatsAppText: function (tripId, options = {}) {
      const trip = this.getTrip(tripId);
      if (!trip) return '';

      if (options && options.personId) {
        return this.generatePersonSettlementWhatsAppMessage(tripId, options.personId, options);
      }

      const mode = (options && options.mode) ? options.mode : 'full'; // 'full' | 'settlement_only' | 'itinerary_only' | 'packing_docs'
      const compact = Boolean(options && options.compact);
      const fin = this.getTripFinancials(tripId);
      const days = this.calculateTripDays(trip.startDate, trip.endDate);
      const persons = trip.persons || [];
      const settlements = this.calculateSettlements(tripId);
      const allExpenses = this._collectTripExpenses(trip);
      const plans = Array.isArray(trip.plans) ? trip.plans : [];
      const accommodations = Array.isArray(trip.accommodations) ? trip.accommodations : [];
      const wishlist = Array.isArray(trip.wishlist) ? trip.wishlist : [];
      const packingList = Array.isArray(trip.packingList) ? trip.packingList : [];
      const documents = Array.isArray(trip.documents) ? trip.documents : [];
      const vehicleInfo = this._getVehicleDisplayInfo(trip);
      const itinStats = this.getItineraryStats(tripId);
      const packStats = this.getPackingStats(tripId);

      const modeLabels = {
        car: 'Car', bike: 'Bike', flight: 'Flight',
        train: 'Train', bus: 'Bus', mixed: 'Multi-mode'
      };
      const slotLabels = {
        morning: 'Morning', afternoon: 'Afternoon', evening: 'Evening', night: 'Night', all_day: 'All Day'
      };
      const prioLabels = {
        must_do: 'Must Do', recommended: 'Recommended', backup: 'Backup'
      };
      const fullRouteUrl = plans.length > 0 ? this.buildMultiStopRouteUrl(plans) : '';

      const appendTripHeader = (subtitle) => {
        let h = `${trip.coverEmoji || '✈️'} *${trip.name}* — ${subtitle}\n`;
        h += `📅 ${trip.startDate || '?'} to ${trip.endDate || '?'} (${days} ${days === 1 ? 'Day' : 'Days'})`;
        if (trip.destination) h += ` · 📍 ${trip.destination}`;
        h += `\n`;
        if (persons.length > 0) {
          h += `👥 ${persons.map(p => p.name).join(', ')}\n`;
        }
        if (!compact && mode === 'full') {
          h += `🚦 Travel: ${modeLabels[trip.travelMode] || trip.travelMode || 'Trip'} (${(trip.status || 'planning').toUpperCase()})\n`;
        }
        if (trip.currency && trip.currency !== 'INR') {
          h += `💱 Currency: ${trip.currency} (1 ${trip.currency} = ₹${trip.exchangeRate || 1})\n`;
        }
        if (vehicleInfo && (mode === 'full' || mode === 'itinerary_only')) {
          let vLine = `🚗 Vehicle: ${vehicleInfo.name}${vehicleInfo.regNumber ? ` (${vehicleInfo.regNumber})` : ''}`;
          if (vehicleInfo.startOdometer !== null || vehicleInfo.endOdometer !== null) {
            vLine += ` · Odo: ${vehicleInfo.startOdometer ?? '?'} → ${vehicleInfo.endOdometer ?? '?'} km`;
            if (vehicleInfo.distanceKm !== null) vLine += ` (${vehicleInfo.distanceKm} km)`;
          }
          h += `${vLine}\n`;
        }
        if (fullRouteUrl && mode !== 'settlement_only' && !compact) {
          h += `🧭 Full Trip Google Maps Route: ${fullRouteUrl}\n`;
        }
        if (trip.notes && !compact) {
          h += `📝 Note: ${trip.notes}\n`;
        }
        h += `\n`;
        return h;
      };

      const appendPersonBalancesSection = () => {
        if (!persons.length) return '';
        let s = `*EACH PERSON SUMMARY*\n`;
        persons.forEach(p => {
          const pf = this.getPersonFinancials(tripId, p.id);
          let balText = 'Settled (₹0)';
          if (pf.netBalance > 0.01) balText = `*Gets back ${_fmtINR(pf.netBalance)}*`;
          else if (pf.netBalance < -0.01) balText = `*Needs to pay ${_fmtINR(Math.abs(pf.netBalance))}*`;
          const settledBits = [
            pf.settledPaid > 0.01 ? `Settled paid ${_fmtINR(pf.settledPaid)}` : '',
            pf.settledReceived > 0.01 ? `Collected ${_fmtINR(pf.settledReceived)}` : ''
          ].filter(Boolean).join(', ');
          s += `• *${p.name}*: Paid ${_fmtINR(pf.totalPaid)} | Share ${_fmtINR(pf.totalShare)}${settledBits ? ` | ${settledBits}` : ''} → ${balText}\n`;
        });
        s += `\n`;
        return s;
      };

      const appendSettlementsSection = (includeUpi) => {
        let s = '';
        if (settlements.length > 0) {
          const pendingTransfers = settlements.filter(st => st.status !== 'settled');
          const settledTransfers = settlements.filter(st => st.status === 'settled');
          const totalPendingAmt = pendingTransfers.reduce((acc, st) => acc + (Number(st.remainingAmount ?? st.amount) || 0), 0);

          s += `*WHO NEEDS TO PAY WHOM*\n`;
          if (pendingTransfers.length > 0) {
            s += `Pending: ${pendingTransfers.length} payment${pendingTransfers.length === 1 ? '' : 's'} (Total ${_fmtINR(totalPendingAmt)})`;
          } else {
            s += `All settled!`;
          }
          if (settledTransfers.length > 0) s += ` · ${settledTransfers.length} settled`;
          s += `\n\n`;

          settlements.forEach((st, idx) => {
            const remAmt = st.status === 'partial' ? (Number(st.remainingAmount) || 0) : (Number(st.amount) || 0);
            const settledAmt = Number(st.settledAmount) || 0;
            const contactBits = [st.toUpiId ? `UPI: ${st.toUpiId}` : '', st.toPhone ? `Ph: ${st.toPhone}` : ''].filter(Boolean).join(' | ');

            if (st.status === 'settled') {
              s += `${idx + 1}. *${st.fromName}* paid *${_fmtINR(st.amount)}* to *${st.toName}* ✅ Settled${st.settledAt ? ` (${String(st.settledAt).slice(0, 10)})` : ''}\n`;
            } else if (st.status === 'partial') {
              s += `${idx + 1}. *${st.fromName}* needs to pay *${_fmtINR(remAmt)}* to *${st.toName}*\n`;
              s += `   [PARTIAL: Paid ${_fmtINR(settledAmt)} of ${_fmtINR(st.amount)}]\n`;
            } else {
              s += `${idx + 1}. *${st.fromName}* needs to pay *${_fmtINR(st.amount)}* to *${st.toName}*\n`;
            }
            if (st.status !== 'settled' && contactBits) {
              s += `   ${contactBits}\n`;
            }
            if (includeUpi && !compact && st.status !== 'settled') {
              const payAmt = remAmt > 0 ? remAmt : st.amount;
              const sharePayUrl = this.getShareablePayUrl(tripId, st.toId || st.to, payAmt, trip.name, st.fromName);
              if (sharePayUrl) {
                s += `   Pay link (${_fmtINR(payAmt)}): ${sharePayUrl}\n`;
              }
            }
          });
        } else {
          s += `*WHO NEEDS TO PAY WHOM*\n🎉 Everyone is even — no pending payments!\n`;
        }
        s += `\n`;
        return s;
      };

      const appendItemizedExpensesSection = () => {
        if (compact) return '';
        if (!allExpenses.length) return `*EXPENSES*\nNo expenses added yet.\n\n`;
        let s = `*EXPENSES (${allExpenses.length})*\n`;
        allExpenses.forEach((e, idx) => {
          const fxStr = (e.currency && e.currency !== 'INR' && e.localAmount) ? ` (${_fmtCurrency(e.localAmount, e.currency)})` : '';
          const receiptStr = e.hasReceipt ? ' 📎' : '';
          const dtStr = [e.date || '', e.time || ''].filter(Boolean).join(' ');
          s += `${idx + 1}. *${e.title}* — *${_fmtINR(e.amount)}*${fxStr}${receiptStr}${dtStr ? ` (${dtStr})` : ''}\n`;
          s += `   Paid by ${e.paidByName} (${e.paymentMethod}) · ${e.splitSummary}\n`;
        });
        s += `\n`;
        return s;
      };

      const appendAccommodationsSection = (includeFinancials) => {
        if (!accommodations.length) return `*HOTELS & STAYS*\nNo stays added yet.\n\n`;
        let s = `*HOTELS & STAYS (${accommodations.length})*\n`;
        const mealLabels = {
          room_only: 'Room Only', breakfast: 'Breakfast', half_board: 'Half Board',
          full_board: 'Full Board', all_inclusive: 'All Inclusive'
        };
        accommodations.forEach((acc, idx) => {
          const af = this.getAccommodationFinancials(acc);
          const fxTotal = (acc.currency && acc.currency !== 'INR' && acc.localAmount) ? ` (${_fmtCurrency(acc.localAmount, acc.currency)})` : '';
          s += `${idx + 1}. *${acc.name}* (${af.nights} ${af.nights === 1 ? 'Night' : 'Nights'})\n`;
          s += `   Check-in: ${acc.checkInDate || '?'} (${acc.checkInTime || '14:00'}) · Check-out: ${acc.checkOutDate || '?'} (${acc.checkOutTime || '11:00'})\n`;
          if (acc.phone) s += `   Ph: ${acc.phone}${acc.alternatePhone ? ` / ${acc.alternatePhone}` : ''}${acc.contactName ? ` (${acc.contactName})` : ''}\n`;
          if (acc.address) s += `   Address: ${acc.address}\n`;
          if (acc.bookingRef) s += `   Booking Ref: ${acc.bookingRef}\n`;
          if (acc.roomDetails || acc.mealPlan) {
            s += `   Room: ${acc.roomDetails || 'Standard'} · ${mealLabels[acc.mealPlan] || acc.mealPlan || 'Room Only'}\n`;
          }
          if (includeFinancials || af.totalAmount > 0) {
            s += `   Cost: *${_fmtINR(af.totalAmount)}*${fxTotal}`;
            if (includeFinancials) {
              s += ` · Paid: ${_fmtINR(af.paidTotal)} · Due: *${_fmtINR(af.balanceDue)}*`;
            }
            s += `\n`;
          }
          if (!compact) {
            const stayMapUrl = this.getMapsUrl({ mapUrl: acc.mapUrl, location: acc.address, title: acc.name, lat: acc.lat, lng: acc.lng });
            if (stayMapUrl) s += `   Map: ${stayMapUrl}\n`;
            if (acc.attachmentUrl) s += `   Voucher: ${this._formatAttachmentDisplay(acc.attachmentUrl)}\n`;
          }
          if (acc.notes) s += `   Note: ${acc.notes}\n`;
        });
        s += `\n`;
        return s;
      };

      const appendItinerarySection = (includeFinancials) => {
        let s = `*ITINERARY PLAN* (${itinStats.visited}/${itinStats.total} done)\n`;
        if (!plans.length) {
          s += `No plans added yet.\n\n`;
          return s;
        }
        const dayGroups = new Map();
        plans.forEach(pl => {
          const dNum = pl.dayNumber || 1;
          if (!dayGroups.has(dNum)) dayGroups.set(dNum, []);
          dayGroups.get(dNum).push(pl);
        });

        let curDay = -1;
        plans.forEach(plan => {
          const dNum = plan.dayNumber || 1;
          if (dNum !== curDay) {
            curDay = dNum;
            const dDate = plan.date || _computeDayDateISO(trip.startDate, dNum);
            s += `\n📅 *Day ${curDay}${dDate ? ` (${dDate})` : ''}*\n`;
            if (!compact) {
              const dayRouteUrl = this.buildMultiStopRouteUrl(dayGroups.get(dNum) || []);
              if (dayRouteUrl) s += `   Route Map: ${dayRouteUrl}\n`;
            }
          }
          const isDone = plan.status === 'completed' || plan.status === 'visited';
          const statusMark = isDone ? '✅' : (plan.status === 'booked' ? '🎫' : '•');
          const slotStr = plan.timeSlot ? (slotLabels[plan.timeSlot] || plan.timeSlot) : '';
          const timeParts = [plan.time || '', slotStr].filter(Boolean).join(' · ');
          s += `${statusMark} *${plan.title}*${timeParts ? ` (${timeParts})` : ''}\n`;
          if (plan.location) s += `   Location: ${plan.location}\n`;
          if (plan.bookingRef) s += `   Ref: ${plan.bookingRef}\n`;
          if (includeFinancials) {
            const pf = this.getPlanFinancials(plan);
            if (pf.estimatedCost > 0 || pf.actualTotal > 0) {
              s += `   Est: ${_fmtINR(pf.estimatedCost)} · Spent: *${_fmtINR(pf.actualTotal)}*\n`;
            }
          } else if (Number(plan.estimatedCost) > 0) {
            s += `   Est: ${_fmtINR(plan.estimatedCost)}\n`;
          }
          if (!compact) {
            const planMapUrl = this.getMapsUrl(plan);
            if (planMapUrl) s += `   Map: ${planMapUrl}\n`;
          }
          if (plan.notes) s += `   Note: ${plan.notes}\n`;
        });
        s += `\n`;
        return s;
      };

      const appendWishlistSection = () => {
        if (!wishlist.length) return `*PLACES & IDEAS*\nNo saved ideas yet.\n\n`;
        let s = `*PLACES & IDEAS (${wishlist.length})*\n`;
        wishlist.forEach((w, idx) => {
          const prio = prioLabels[w.priority] || 'Recommended';
          s += `${idx + 1}. *${w.title}* (${prio})${w.location ? ` · ${w.location}` : ''}\n`;
          if (!compact) {
            const wMapUrl = this.getMapsUrl(w);
            if (wMapUrl) s += `   Map: ${wMapUrl}\n`;
            const cleanSourceUrl = this._normalizeWebUrl(w.sourceUrl);
            if (cleanSourceUrl && cleanSourceUrl !== wMapUrl) s += `   Link: ${cleanSourceUrl}\n`;
          }
          if (Number(w.estimatedCost) > 0) s += `   Est: ${_fmtINR(w.estimatedCost)}\n`;
          if (w.notes) s += `   Note: ${w.notes}\n`;
        });
        s += `\n`;
        return s;
      };

      const appendPackingSection = () => {
        if (!packingList.length) return `*PACKING LIST*\nNo items added yet.\n\n`;
        let s = `*PACKING LIST* (${packStats.packed}/${packStats.total} packed)\n`;
        packingList.forEach(item => {
          s += `${item.packed ? '✅' : '⬜'} ${item.item}\n`;
        });
        s += `\n`;
        return s;
      };

      const appendDocumentsSection = () => {
        if (!documents.length) return `*BOOKINGS & DOCUMENTS*\nNo documents saved yet.\n\n`;
        let s = `*BOOKINGS & DOCUMENTS (${documents.length})*\n`;
        documents.forEach((doc, idx) => {
          s += `${idx + 1}. *${doc.title}*`;
          if (doc.refCode) s += ` · Ref: ${doc.refCode}`;
          if (doc.eventDate) s += ` · ${doc.eventDate}${doc.eventTime ? ` ${doc.eventTime}` : ''}`;
          s += `\n`;
          if (doc.linkedPlanId) {
            const lp = plans.find(p => String(p.id) === String(doc.linkedPlanId));
            if (lp) s += `   For: ${lp.title} (Day ${lp.dayNumber || 1})\n`;
          }
          if (doc.notes) s += `   Note: ${doc.notes}\n`;
          if (doc.attachmentUrl) s += `   File: ${this._formatAttachmentDisplay(doc.attachmentUrl)}\n`;
        });
        s += `\n`;
        return s;
      };

      if (mode === 'settlement_only') {
        let text = appendTripHeader('Expense Split');
        text += `💰 Total Spent: *${_fmtINR(fin.totalActualExpenses)}* (${allExpenses.length} expense${allExpenses.length === 1 ? '' : 's'})\n\n`;
        text += appendSettlementsSection(true);
        text += appendPersonBalancesSection();
        text += appendItemizedExpensesSection();
        text += `_Shared from LedgerMate_`;
        return text;
      }

      if (mode === 'itinerary_only') {
        let text = appendTripHeader('Trip Plan & Stays');
        if (accommodations.length > 0) text += appendAccommodationsSection(false);
        text += appendItinerarySection(false);
        if (documents.length > 0 && !compact) text += appendDocumentsSection();
        if (wishlist.length > 0 && !compact) text += appendWishlistSection();
        text += `_Shared from LedgerMate_`;
        return text;
      }

      if (mode === 'packing_docs') {
        let text = appendTripHeader('Packing & Bookings');
        if (accommodations.length > 0) text += appendAccommodationsSection(false);
        text += appendPackingSection();
        text += appendDocumentsSection();
        if (wishlist.length > 0 && !compact) text += appendWishlistSection();
        text += `_Shared from LedgerMate_`;
        return text;
      }

      // Default: Mode 'full' — complete trip details, formatted cleanly without jargon or clutter
      let text = appendTripHeader('Trip Summary');
      text += `*SPENDING OVERVIEW*\n`;
      if (fin.budgetCap > 0) text += `• Budget: ${_fmtINR(fin.budgetCap)}\n`;
      text += `• Total Spent: *${_fmtINR(fin.totalActualExpenses)}*\n`;
      if (fin.budgetCap > 0) {
        text += `• Balance: ${fin.remainingBudget >= 0 ? `*${_fmtINR(fin.remainingBudget)} left*` : `*${_fmtINR(Math.abs(fin.remainingBudget))} over*`} (${fin.budgetUsagePercent}% used)\n`;
      }
      if (!compact && fin.categoryBreakdown && Object.keys(fin.categoryBreakdown).length > 0) {
        const catStr = Object.keys(fin.categoryBreakdown)
          .filter(cat => (fin.categoryBreakdown[cat].actual || 0) > 0)
          .map(cat => `${cat}: ${_fmtINR(fin.categoryBreakdown[cat].actual || 0)}`)
          .join(' · ');
        if (catStr) text += `• By Category: ${catStr}\n`;
      }
      text += `\n`;

      text += appendSettlementsSection(true);
      text += appendPersonBalancesSection();
      text += appendItemizedExpensesSection();
      if (accommodations.length > 0) text += appendAccommodationsSection(true);
      if (plans.length > 0) text += appendItinerarySection(true);
      if (!compact && wishlist.length > 0) text += appendWishlistSection();
      if (!compact && packingList.length > 0) text += appendPackingSection();
      if (!compact && documents.length > 0) text += appendDocumentsSection();

      text += `_Shared from LedgerMate_`;
      return text;
    },

    // ─────────────────────────────────────────────────────────────
    // 14. ICALENDAR (.ICS) GENERATOR
    // ─────────────────────────────────────────────────────────────
    generateICalendar: function (tripId) {
      const trip = this.getTrip(tripId);
      if (!trip) return '';

      const nowUtc = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
      const cleanTripName = _escapeICalText(trip.name || 'Trip');
      const lines = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//LedgerMate//Trip Planner//EN',
        'CALSCALE:GREGORIAN',
        'METHOD:PUBLISH',
        `X-WR-CALNAME:${cleanTripName}`,
        'X-WR-TIMEZONE:Asia/Kolkata'
      ];

      function formatIcalDate(dateStr, timeStr) {
        if (!dateStr) return '';
        const cleanDate = dateStr.replace(/-/g, '');
        if (timeStr && /^\d{2}:\d{2}$/.test(timeStr)) {
          const cleanTime = timeStr.replace(':', '') + '00';
          return `${cleanDate}T${cleanTime}`;
        }
        return `${cleanDate}`;
      }

      function addMinutes(dateStr, timeStr, mins) {
        const d = new Date(dateStr + (timeStr ? `T${timeStr}:00` : 'T10:00:00'));
        d.setMinutes(d.getMinutes() + mins);
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        const h = String(d.getHours()).padStart(2, '0');
        const min = String(d.getMinutes()).padStart(2, '0');
        return `${y}${m}${day}T${h}${min}00`;
      }

      const tripStartDate = trip.startDate || _todayISO();
      const tripEndDate = trip.endDate || tripStartDate;
      const tripDays = this.calculateTripDays(tripStartDate, tripEndDate);
      const exclusiveEnd = _computeDayDateISO(tripEndDate, 2) || tripEndDate;
      const travelers = (trip.persons || []).map(p => p.name).join(', ');
      const fin = this.getTripFinancials(tripId);
      const packStats = this.getPackingStats(tripId);

      // Trip Overview all-day spanning event
      let overviewDesc = `Destination: ${trip.destination || 'Unspecified'}\nStatus: ${trip.status || 'planning'}\nTravel Mode: ${trip.travelMode || 'car'}\nTravelers: ${travelers}\nBudget: ${_fmtINR(fin.budgetCap || fin.totalPlannedCost)} · Spent: ${_fmtINR(fin.totalActualExpenses)}\nPacking: ${packStats.packed}/${packStats.total}`;
      if (trip.notes) overviewDesc += `\nNotes: ${trip.notes}`;
      lines.push('BEGIN:VEVENT');
      lines.push(`UID:trip_overview_${trip.id}@ledgermate`);
      lines.push(`DTSTAMP:${nowUtc}`);
      lines.push(`DTSTART;VALUE=DATE:${tripStartDate.replace(/-/g, '')}`);
      lines.push(`DTEND;VALUE=DATE:${exclusiveEnd.replace(/-/g, '')}`);
      lines.push(`SUMMARY:${_escapeICalText(`${trip.coverEmoji || '✈️'} ${trip.name} (${tripDays} Days)`)}`);
      lines.push(`DESCRIPTION:${_escapeICalText(overviewDesc)}`);
      if (trip.destination) lines.push(`LOCATION:${_escapeICalText(trip.destination)}`);
      lines.push('END:VEVENT');

      // Add Plans
      (trip.plans || []).forEach(p => {
        const dayNum = Number(p.dayNumber) || 1;
        const planDate = (p.date && /^\d{4}-\d{2}-\d{2}$/.test(p.date))
          ? p.date
          : (_computeDayDateISO(tripStartDate, dayNum) || tripStartDate);

        const hasTime = Boolean(p.time && /^\d{2}:\d{2}$/.test(p.time));
        const dtStart = hasTime ? formatIcalDate(planDate, p.time) : formatIcalDate(planDate);
        const dtEnd = hasTime ? addMinutes(planDate, p.time, 120) : formatIcalDate(_computeDayDateISO(planDate, 2) || planDate);

        const mapUrl = this.getMapsUrl(p);
        const pf = this.getPlanFinancials(p);
        let desc = `Day ${dayNum} (${p.timeSlot || 'all_day'}) · Status: ${p.status || 'planned'}\nCategory: ${p.category || 'Activity'}\nEstimated Cost: ${_fmtINR(pf.estimatedCost)} · Actual Spent: ${_fmtINR(pf.actualTotal)}`;
        if (p.bookingRef) desc += `\nBooking Ref: ${p.bookingRef}`;
        if (p.notes) desc += `\nNotes: ${p.notes}`;
        if (mapUrl) desc += `\nMaps Link: ${mapUrl}`;

        lines.push('BEGIN:VEVENT');
        lines.push(`UID:plan_${p.id}_${trip.id}@ledgermate`);
        lines.push(`DTSTAMP:${nowUtc}`);
        if (hasTime) {
          lines.push(`DTSTART:${dtStart}`);
          lines.push(`DTEND:${dtEnd}`);
        } else {
          lines.push(`DTSTART;VALUE=DATE:${dtStart}`);
          lines.push(`DTEND;VALUE=DATE:${dtEnd}`);
        }
        lines.push(`SUMMARY:${_escapeICalText(`${p.title || 'Plan'} [${p.category || 'Plan'}]`)}`);
        if (desc) lines.push(`DESCRIPTION:${_escapeICalText(desc)}`);
        if (p.location) lines.push(`LOCATION:${_escapeICalText(p.location)}`);
        if (mapUrl) lines.push(`URL:${mapUrl}`);

        // 1-hour alarm before activity
        lines.push('BEGIN:VALARM');
        lines.push('TRIGGER:-PT60M');
        lines.push('ACTION:DISPLAY');
        lines.push(`DESCRIPTION:${_escapeICalText(`Reminder: ${p.title} in 1 hour`)}`);
        lines.push('END:VALARM');

        lines.push('END:VEVENT');
      });

      // Add all Documents & Bookings on their eventDate/eventTime (falling back to tripStartDate)
      const docTypeIcons = {
        flight: '✈️ Flight', hotel: '🏨 Hotel', ticket: '🎟️ Ticket', visa: '🛂 Visa',
        insurance: '🛡️ Insurance', rental: '🚗 Rental', contact: '📞 Contact', other: '📄 Doc'
      };
      (trip.documents || []).forEach(doc => {
        const dDate = (doc.eventDate && /^\d{4}-\d{2}-\d{2}$/.test(doc.eventDate)) ? doc.eventDate : tripStartDate;
        const hasDocTime = Boolean(doc.eventTime && /^\d{2}:\d{2}$/.test(doc.eventTime));
        const docEnd = _computeDayDateISO(dDate, 2) || dDate;
        let dDesc = `Type: ${doc.type || 'other'}\nRef Code: ${doc.refCode || 'N/A'}`;
        if (doc.notes) dDesc += `\nNotes: ${doc.notes}`;
        if (doc.attachmentUrl) dDesc += `\nAttachment: ${this._formatAttachmentDisplay(doc.attachmentUrl)}`;

        lines.push('BEGIN:VEVENT');
        lines.push(`UID:doc_${doc.id}_${trip.id}@ledgermate`);
        lines.push(`DTSTAMP:${nowUtc}`);
        if (hasDocTime) {
          lines.push(`DTSTART:${formatIcalDate(dDate, doc.eventTime)}`);
          lines.push(`DTEND:${addMinutes(dDate, doc.eventTime, 60)}`);
        } else {
          lines.push(`DTSTART;VALUE=DATE:${dDate.replace(/-/g, '')}`);
          lines.push(`DTEND;VALUE=DATE:${docEnd.replace(/-/g, '')}`);
        }
        lines.push(`SUMMARY:${_escapeICalText(`${docTypeIcons[doc.type] || '📄 Doc'}: ${doc.title || 'Booking'}${doc.refCode ? ` (Ref: ${doc.refCode})` : ''}`)}`);
        lines.push(`DESCRIPTION:${_escapeICalText(dDesc)}`);
        if (doc.attachmentUrl && /^https?:\/\//i.test(doc.attachmentUrl)) {
          lines.push(`URL:${doc.attachmentUrl.trim()}`);
        }
        lines.push('END:VEVENT');
      });

      // Add Accommodation Check-In & Check-Out events
      (trip.accommodations || []).forEach(acc => {
        if (acc.status === 'cancelled') return;
        const af = this.getAccommodationFinancials(acc);
        const mapUrl = this.getMapsUrl({ mapUrl: acc.mapUrl, location: acc.address, title: acc.name, lat: acc.lat, lng: acc.lng });
        const baseDesc = [
          `Hotel: ${acc.name} (${acc.propertyType || 'hotel'})`,
          `Stay: ${acc.checkInDate || '?'} to ${acc.checkOutDate || '?'} (${af.nights} nights)`,
          acc.phone ? `Mobile: ${acc.phone}` : '',
          acc.bookingRef ? `Booking Ref: ${acc.bookingRef}` : '',
          acc.roomDetails ? `Room: ${acc.roomDetails}` : '',
          `Total: ${_fmtINR(af.totalAmount)} · Paid: ${_fmtINR(af.paidTotal)} · Due: ${_fmtINR(af.balanceDue)}`,
          acc.notes ? `Notes: ${acc.notes}` : '',
          mapUrl ? `Maps: ${mapUrl}` : ''
        ].filter(Boolean).join('\n');

        if (acc.checkInDate && /^\d{4}-\d{2}-\d{2}$/.test(acc.checkInDate)) {
          const ciTime = (acc.checkInTime && /^\d{2}:\d{2}$/.test(acc.checkInTime)) ? acc.checkInTime : '14:00';
          lines.push('BEGIN:VEVENT');
          lines.push(`UID:stay_in_${acc.id}_${trip.id}@ledgermate`);
          lines.push(`DTSTAMP:${nowUtc}`);
          lines.push(`DTSTART:${formatIcalDate(acc.checkInDate, ciTime)}`);
          lines.push(`DTEND:${addMinutes(acc.checkInDate, ciTime, 60)}`);
          lines.push(`SUMMARY:${_escapeICalText(`🏨 Check-In: ${acc.name}${acc.bookingRef ? ` (${acc.bookingRef})` : ''}`)}`);
          lines.push(`DESCRIPTION:${_escapeICalText(baseDesc)}`);
          if (acc.address) lines.push(`LOCATION:${_escapeICalText(acc.address)}`);
          if (mapUrl) lines.push(`URL:${mapUrl}`);
          lines.push('BEGIN:VALARM');
          lines.push('TRIGGER:-PT60M');
          lines.push('ACTION:DISPLAY');
          lines.push(`DESCRIPTION:${_escapeICalText(`Hotel Check-In: ${acc.name} in 1 hour`)}`);
          lines.push('END:VALARM');
          lines.push('END:VEVENT');
        }

        if (acc.checkOutDate && /^\d{4}-\d{2}-\d{2}$/.test(acc.checkOutDate)) {
          const coTime = (acc.checkOutTime && /^\d{2}:\d{2}$/.test(acc.checkOutTime)) ? acc.checkOutTime : '11:00';
          lines.push('BEGIN:VEVENT');
          lines.push(`UID:stay_out_${acc.id}_${trip.id}@ledgermate`);
          lines.push(`DTSTAMP:${nowUtc}`);
          lines.push(`DTSTART:${formatIcalDate(acc.checkOutDate, coTime)}`);
          lines.push(`DTEND:${addMinutes(acc.checkOutDate, coTime, 60)}`);
          lines.push(`SUMMARY:${_escapeICalText(`🧳 Check-Out: ${acc.name}`)}`);
          lines.push(`DESCRIPTION:${_escapeICalText(baseDesc)}`);
          if (acc.address) lines.push(`LOCATION:${_escapeICalText(acc.address)}`);
          if (mapUrl) lines.push(`URL:${mapUrl}`);
          lines.push('BEGIN:VALARM');
          lines.push('TRIGGER:-PT60M');
          lines.push('ACTION:DISPLAY');
          lines.push(`DESCRIPTION:${_escapeICalText(`Hotel Check-Out: ${acc.name} in 1 hour`)}`);
          lines.push('END:VALARM');
          lines.push('END:VEVENT');
        }
      });

      lines.push('END:VCALENDAR');
      return lines.join('\r\n');
    },

    // ─────────────────────────────────────────────────────────────
    // 15. LIVE WEATHER FORECAST (OPEN-METEO)
    // ─────────────────────────────────────────────────────────────
    _weatherCache: {},

    fetchWeatherForecast: async function (destination) {
      if (!destination || typeof destination !== 'string') return null;
      const key = destination.trim().toLowerCase();
      const now = Date.now();

      if (this._weatherCache[key] && (now - this._weatherCache[key].timestamp < 3 * 3600 * 1000)) {
        return this._weatherCache[key].data;
      }

      if (typeof fetch === 'undefined') return null;

      try {
        const geoRes = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(destination.trim())}&count=1&language=en&format=json`);
        if (!geoRes.ok) return null;
        const geoData = await geoRes.json();
        if (!geoData.results || !geoData.results.length) return null;

        const loc = geoData.results[0];
        const lat = loc.latitude;
        const lon = loc.longitude;

        const weatherRes = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=weathercode,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto`);
        if (!weatherRes.ok) return null;
        const wData = await weatherRes.json();
        if (!wData.daily || !Array.isArray(wData.daily.time)) return null;

        const forecastMap = {};
        wData.daily.time.forEach((dateStr, idx) => {
          const code = wData.daily.weathercode?.[idx] ?? 0;
          const info = WMO_WEATHER_MAP[code] || { emoji: '⛅', desc: 'Partly cloudy' };
          forecastMap[dateStr] = {
            date: dateStr,
            code: code,
            emoji: info.emoji,
            desc: info.desc,
            tempMax: Math.round(wData.daily.temperature_2m_max?.[idx] ?? 28),
            tempMin: Math.round(wData.daily.temperature_2m_min?.[idx] ?? 20),
            rainProb: wData.daily.precipitation_probability_max?.[idx] ?? 0
          };
        });

        this._weatherCache[key] = {
          timestamp: now,
          data: forecastMap
        };

        return forecastMap;
      } catch (e) {
        console.warn('[TripService] Weather fetch failed:', e);
        return null;
      }
    },

    // ─────────────────────────────────────────────────────────────
    // 16. DASHBOARD ACTIVE / UPCOMING TRIP TELEMETRY
    // ─────────────────────────────────────────────────────────────
    getActiveOrUpcomingTrip: function () {
      const trips = this.getTrips();
      if (!trips.length) return null;
      const today = new Date().toISOString().split('T')[0];

      // 1. Actively ongoing trip
      const active = trips.find(t => t.startDate && t.endDate && t.startDate <= today && t.endDate >= today);
      if (active) {
        const startD = new Date(active.startDate);
        const curD = new Date(today);
        const dayNum = Math.min(this.calculateTripDays(active.startDate, active.endDate), Math.max(1, Math.ceil((curD - startD) / 864e5) + 1));
        return { trip: active, status: 'active', currentDay: dayNum, daysUntil: 0 };
      }

      // 2. Upcoming trip within next 7 days
      const upcoming = trips
        .filter(t => t.startDate && t.startDate > today)
        .sort((a, b) => a.startDate.localeCompare(b.startDate))[0];

      if (upcoming) {
        const diffDays = Math.ceil((new Date(upcoming.startDate) - new Date(today)) / (864e5));
        if (diffDays <= 7) {
          return { trip: upcoming, status: 'upcoming', currentDay: 0, daysUntil: diffDays };
        }
      }

      return null;
    },

    // ─────────────────────────────────────────────────────────────
    // 17. PORTABLE TRIP PACKAGE EXPORT & IMPORT (.LM_TRIP)
    // ─────────────────────────────────────────────────────────────
    resolveTripReceipts: async function (tripId) {
      const trip = this.getTrip(tripId);
      if (!trip) return {};
      const resolvedMap = {};
      if (typeof window === 'undefined' || !window.LM_ReceiptVault || typeof window.LM_ReceiptVault.getReceipts !== 'function') {
        return resolvedMap;
      }
      try {
        const receipts = await window.LM_ReceiptVault.getReceipts();
        if (!Array.isArray(receipts) || !receipts.length) return resolvedMap;
        const byId = new Map();
        receipts.forEach(r => {
          if (!r) return;
          const id = r.id || r.receipt_id;
          const url = r.fileUrl || r.file_url || r.localBlobUrl || r.dataUrl || null;
          if (id && url) byId.set(String(id), url);
        });

        const patchExpense = (e) => {
          if (e && e.receiptId && !e.receiptUrl && byId.has(String(e.receiptId))) {
            const url = byId.get(String(e.receiptId));
            resolvedMap[e.receiptId] = url;
            e.receiptUrl = url;
          }
        };
        (trip.plans || []).forEach(p => (p.expenses || []).forEach(patchExpense));
        (trip.accommodations || []).forEach(a => (a.expenses || []).forEach(patchExpense));
        (trip.expenses || []).forEach(patchExpense);
      } catch (e) {
        console.warn('[TripService] ReceiptVault resolution warning:', e);
      }
      return resolvedMap;
    },

    exportTripPackageAsync: async function (tripId, options = {}) {
      await this.resolveTripReceipts(tripId);
      return this.exportTripPackage(tripId, options);
    },

    exportTripPackage: function (tripId, options = {}) {
      const trip = this.getTrip(tripId);
      if (!trip) throw new Error('Trip not found');

      const clone = JSON.parse(JSON.stringify(trip));
      delete clone._itineraryBackup;

      const vehInfo = this._getVehicleDisplayInfo(trip);
      if (vehInfo) {
        clone.vehicleInfo = {
          name: vehInfo.name,
          regNumber: vehInfo.regNumber,
          type: vehInfo.type
        };
      }

      if (!options.includeLedgerLinks) {
        (clone.plans || []).forEach(p => {
          (p.expenses || []).forEach(e => {
            delete e.linkedTxId;
          });
        });
        (clone.accommodations || []).forEach(a => {
          (a.expenses || []).forEach(e => {
            delete e.linkedTxId;
          });
        });
        (clone.expenses || []).forEach(e => {
          delete e.linkedTxId;
        });
        (clone.settlements || []).forEach(s => {
          delete s.linkedTxId;
        });
      }

      return JSON.stringify({
        format: 'ledgermate_trip_v1',
        version: '2.1',
        exportedAt: new Date().toISOString(),
        trip: clone
      }, null, 2);
    },

    _mergeImportedTripIntoTarget: async function (targetTrip, importedTrip) {
      const personIdMap = new Map();
      if (!Array.isArray(targetTrip.persons)) targetTrip.persons = [];

      (importedTrip.persons || []).forEach(impP => {
        if (!impP || !impP.name) return;
        const existing = targetTrip.persons.find(tp =>
          String(tp.id) === String(impP.id) ||
          (tp.name && tp.name.trim().toLowerCase() === String(impP.name).trim().toLowerCase())
        );
        if (existing) {
          personIdMap.set(String(impP.id), existing.id);
          if (!existing.phone && impP.phone) existing.phone = impP.phone;
          if (!existing.upiId && impP.upiId) existing.upiId = impP.upiId;
        } else {
          const newPid = _generateId('p');
          personIdMap.set(String(impP.id), newPid);
          targetTrip.persons.push(Object.assign({}, impP, { id: newPid }));
        }
      });

      const remapPid = (pid) => personIdMap.get(String(pid)) || pid;
      const remapExpense = (exp, prefix) => {
        const clone = JSON.parse(JSON.stringify(exp));
        clone.id = _generateId(prefix);
        delete clone.linkedTxId;
        clone.paidBy = remapPid(clone.paidBy);
        if (Array.isArray(clone.sharedWith)) clone.sharedWith = clone.sharedWith.map(remapPid);
        if (clone.splitDetails && typeof clone.splitDetails === 'object') {
          const mapped = {};
          Object.entries(clone.splitDetails).forEach(([k, v]) => { mapped[remapPid(k)] = v; });
          clone.splitDetails = mapped;
        }
        return clone;
      };

      const expKey = (e) => `${(e.title || '').trim().toLowerCase()}|${Number(e.amount) || 0}|${e.date || ''}`;

      // Merge plans & nested expenses
      if (!Array.isArray(targetTrip.plans)) targetTrip.plans = [];
      const planIdMap = {};
      (importedTrip.plans || []).forEach(impPlan => {
        const existingPlan = targetTrip.plans.find(tp =>
          (Number(tp.dayNumber) || 1) === (Number(impPlan.dayNumber) || 1) &&
          (tp.title || '').trim().toLowerCase() === (impPlan.title || '').trim().toLowerCase()
        );
        if (existingPlan) {
          planIdMap[impPlan.id] = existingPlan.id;
          if (!Array.isArray(existingPlan.expenses)) existingPlan.expenses = [];
          const existingKeys = new Set(existingPlan.expenses.map(expKey));
          (impPlan.expenses || []).forEach(e => {
            if (!existingKeys.has(expKey(e))) {
              existingPlan.expenses.push(remapExpense(e, 'pexp'));
            }
          });
        } else {
          const clonedPlan = JSON.parse(JSON.stringify(impPlan));
          const oldId = clonedPlan.id;
          clonedPlan.id = _generateId('plan');
          planIdMap[oldId] = clonedPlan.id;
          clonedPlan.expenses = (clonedPlan.expenses || []).map(e => remapExpense(e, 'pexp'));
          targetTrip.plans.push(clonedPlan);
        }
      });
      targetTrip.plans.sort((a, b) => {
        if ((a.dayNumber || 1) !== (b.dayNumber || 1)) return (a.dayNumber || 1) - (b.dayNumber || 1);
        return (a.time || '99:99').localeCompare(b.time || '99:99');
      });

      // Merge general expenses
      if (!Array.isArray(targetTrip.expenses)) targetTrip.expenses = [];
      const genKeys = new Set(targetTrip.expenses.map(expKey));
      (importedTrip.expenses || []).forEach(e => {
        if (!genKeys.has(expKey(e))) {
          targetTrip.expenses.push(remapExpense(e, 'gexp'));
        }
      });

      // Merge wishlist
      if (!Array.isArray(targetTrip.wishlist)) targetTrip.wishlist = [];
      const wishTitles = new Set(targetTrip.wishlist.map(w => (w.title || '').trim().toLowerCase()));
      (importedTrip.wishlist || []).forEach(w => {
        const key = (w.title || '').trim().toLowerCase();
        if (key && !wishTitles.has(key)) {
          const cw = JSON.parse(JSON.stringify(w));
          cw.id = _generateId('wish');
          if (cw.scheduledPlanId && planIdMap[cw.scheduledPlanId]) cw.scheduledPlanId = planIdMap[cw.scheduledPlanId];
          targetTrip.wishlist.push(cw);
          wishTitles.add(key);
        }
      });

      // Merge packingList
      if (!Array.isArray(targetTrip.packingList)) targetTrip.packingList = [];
      (importedTrip.packingList || []).forEach(item => {
        const key = (item.item || '').trim().toLowerCase();
        if (!key) return;
        const existingItem = targetTrip.packingList.find(p => (p.item || '').trim().toLowerCase() === key);
        if (existingItem) {
          existingItem.packed = Boolean(existingItem.packed || item.packed);
        } else {
          targetTrip.packingList.push(Object.assign({}, item, { id: _generateId('pack') }));
        }
      });

      // Merge documents
      if (!Array.isArray(targetTrip.documents)) targetTrip.documents = [];
      const docKey = (d) => `${(d.title || '').trim().toLowerCase()}|${(d.refCode || '').trim().toLowerCase()}`;
      const existingDocs = new Set(targetTrip.documents.map(docKey));
      (importedTrip.documents || []).forEach(d => {
        if (!existingDocs.has(docKey(d))) {
          const cd = JSON.parse(JSON.stringify(d));
          cd.id = _generateId('doc');
          if (cd.linkedPlanId && planIdMap[cd.linkedPlanId]) cd.linkedPlanId = planIdMap[cd.linkedPlanId];
          targetTrip.documents.push(cd);
          existingDocs.add(docKey(d));
        }
      });

      if (importedTrip.notes && !targetTrip.notes) {
        targetTrip.notes = importedTrip.notes;
      }

      // Merge accommodations & stay expenses
      if (!Array.isArray(targetTrip.accommodations)) targetTrip.accommodations = [];
      (importedTrip.accommodations || []).forEach(impStay => {
        const stayName = (impStay.name || '').trim().toLowerCase();
        const existingStay = targetTrip.accommodations.find(a =>
          (a.name || '').trim().toLowerCase() === stayName &&
          (a.checkInDate || '') === (impStay.checkInDate || '')
        );
        if (existingStay) {
          if (!Array.isArray(existingStay.expenses)) existingStay.expenses = [];
          const existingKeys = new Set(existingStay.expenses.map(expKey));
          (impStay.expenses || []).forEach(e => {
            if (!existingKeys.has(expKey(e))) {
              existingStay.expenses.push(remapExpense(e, 'sexp'));
            }
          });
        } else {
          const clonedStay = JSON.parse(JSON.stringify(impStay));
          clonedStay.id = _generateId('stay');
          clonedStay.expenses = (clonedStay.expenses || []).map(e => remapExpense(e, 'sexp'));
          targetTrip.accommodations.push(clonedStay);
        }
      });
      targetTrip.accommodations.sort((a, b) => (a.checkInDate || '').localeCompare(b.checkInDate || ''));

      await this.saveTripToDB(targetTrip);
      return targetTrip;
    },

    importTripPackage: async function (rawContent, options = {}) {
      let payload;
      if (typeof rawContent === 'string') {
        payload = JSON.parse(rawContent);
      } else {
        payload = rawContent;
      }

      const importedTrip = payload.trip || payload;
      if (!importedTrip || !importedTrip.name) {
        throw new Error('Invalid trip package payload');
      }

      if (options && options.mode === 'merge' && options.targetTripId) {
        const target = this.getTrip(options.targetTripId);
        if (!target) throw new Error('Target trip for merge not found');
        return this._mergeImportedTripIntoTarget(target, importedTrip);
      }

      const newTripId = _generateId('trip');
      importedTrip.id = newTripId;
      importedTrip.name = (importedTrip.name + ' (Imported)').trim();
      importedTrip.currency = (importedTrip.currency || 'INR').toUpperCase();
      importedTrip.exchangeRate = Number(importedTrip.exchangeRate) || DEFAULT_FX_RATES[importedTrip.currency] || 1.0;
      importedTrip.status = importedTrip.status || 'planning';
      importedTrip.persons = _normalizePersonList(importedTrip.persons);
      importedTrip.plans = Array.isArray(importedTrip.plans) ? importedTrip.plans : [];
      importedTrip.wishlist = Array.isArray(importedTrip.wishlist) ? importedTrip.wishlist : [];
      importedTrip.documents = Array.isArray(importedTrip.documents) ? importedTrip.documents : [];
      importedTrip.packingList = Array.isArray(importedTrip.packingList) ? importedTrip.packingList : [];
      importedTrip.expenses = Array.isArray(importedTrip.expenses) ? importedTrip.expenses : [];
      importedTrip.settlements = Array.isArray(importedTrip.settlements) ? importedTrip.settlements : [];
      importedTrip.accommodations = Array.isArray(importedTrip.accommodations) ? importedTrip.accommodations : [];
      delete importedTrip._itineraryBackup;
      importedTrip.createdAt = new Date().toISOString();
      importedTrip.updatedAt = new Date().toISOString();

      const planIdMap = {};
      importedTrip.plans.forEach(p => {
        const oldId = p.id;
        p.id = _generateId('plan');
        planIdMap[oldId] = p.id;
        if (!Array.isArray(p.expenses)) p.expenses = [];
        p.expenses.forEach(e => {
          e.id = _generateId('pexp');
          delete e.linkedTxId;
        });
      });

      importedTrip.wishlist.forEach(w => {
        w.id = _generateId('wish');
        if (w.scheduledPlanId && planIdMap[w.scheduledPlanId]) {
          w.scheduledPlanId = planIdMap[w.scheduledPlanId];
        }
      });

      importedTrip.documents.forEach(d => {
        d.id = _generateId('doc');
        if (d.linkedPlanId && planIdMap[d.linkedPlanId]) {
          d.linkedPlanId = planIdMap[d.linkedPlanId];
        }
      });

      importedTrip.packingList.forEach(item => {
        item.id = _generateId('pack');
      });

      importedTrip.expenses.forEach(e => {
        e.id = _generateId('gexp');
        delete e.linkedTxId;
      });

      importedTrip.settlements.forEach(s => {
        delete s.linkedTxId;
      });

      importedTrip.accommodations.forEach(a => {
        a.id = _generateId('stay');
        if (!Array.isArray(a.expenses)) a.expenses = [];
        a.expenses.forEach(e => {
          e.id = _generateId('sexp');
          delete e.linkedTxId;
        });
      });

      const trips = this.getTrips();
      trips.unshift(importedTrip);
      await this.saveTripToDB(importedTrip);
      return importedTrip;
    },

    // ─────────────────────────────────────────────────────────────
    // 18. LIVE FX EXCHANGE RATES REFRESH
    // ─────────────────────────────────────────────────────────────
    fetchLiveFXRates: async function (baseCurrency = 'INR') {
      if (typeof window !== 'undefined' && window.LM_FX && typeof window.LM_FX.fetchLiveRates === 'function') {
        try {
          const fxRates = await window.LM_FX.fetchLiveRates();
          if (fxRates) {
            Object.assign(DEFAULT_FX_RATES, fxRates);
            return { success: true, rates: DEFAULT_FX_RATES, source: 'LM_FX' };
          }
        } catch (e) {
          console.warn('[TripService] LM_FX live rates fetch error:', e);
        }
      }
      if (typeof fetch === 'undefined') return { success: false, rates: DEFAULT_FX_RATES };
      try {
        const res = await fetch(`https://api.frankfurter.app/latest?from=INR`);
        if (!res.ok) throw new Error('FX API returned ' + res.status);
        const data = await res.json();
        if (data && data.rates) {
          Object.keys(DEFAULT_FX_RATES).forEach(curr => {
            if (data.rates[curr] && data.rates[curr] > 0) {
              DEFAULT_FX_RATES[curr] = _round2(1 / data.rates[curr]);
            }
          });
          try {
            if (typeof localStorage !== 'undefined') {
              localStorage.setItem('lm_cached_fx_rates', JSON.stringify({
                timestamp: Date.now(),
                rates: DEFAULT_FX_RATES
              }));
            }
          } catch (e) {}
          return { success: true, rates: DEFAULT_FX_RATES, date: data.date };
        }
      } catch (e) {
        console.warn('[TripService] Live FX fetch error, using default/cached rates:', e);
      }
      return { success: false, rates: DEFAULT_FX_RATES };
    },

    // ─────────────────────────────────────────────────────────────
    // 19. NEAREST NEIGHBOR ROUTE OPTIMIZER & MAPS COORDINATE SEQUENCING
    // ─────────────────────────────────────────────────────────────
    _geoCoordsCache: {},

    extractCoordinates: function (item) {
      if (!item) return null;
      // 1. Direct lat/lng numeric properties on item
      if (typeof item === 'object') {
        const directLat = Number(item.lat ?? item.latitude);
        const directLng = Number(item.lng ?? item.longitude ?? item.lon);
        if (!isNaN(directLat) && !isNaN(directLng) && Math.abs(directLat) <= 90 && Math.abs(directLng) <= 180 && (directLat !== 0 || directLng !== 0)) {
          return { lat: directLat, lng: directLng };
        }
      }

      // 2. Candidate strings to search for coordinates
      const candidates = [];
      if (typeof item === 'string') {
        candidates.push(item);
      } else if (typeof item === 'object') {
        ['mapUrl', 'mapsUrl', 'mapsLink', 'mapLink', 'sourceUrl', 'url', 'location'].forEach(k => {
          if (item[k] && typeof item[k] === 'string') candidates.push(item[k]);
        });
      }

      for (const text of candidates) {
        if (!text || typeof text !== 'string') continue;
        const trimmed = text.trim();

        // Pattern A: @lat,lng (e.g. google.com/maps/@15.549112,73.753544,15z)
        const matchAt = trimmed.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
        if (matchAt) {
          const lat = parseFloat(matchAt[1]);
          const lng = parseFloat(matchAt[2]);
          if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng };
        }

        // Pattern B: ?q=lat,lng or &q=lat,lng or ?query=lat,lng or ?ll=lat,lng
        const matchQ = trimmed.match(/[?&](?:q|query|ll|center|destination|origin)=(-?\d+\.\d+),(-?\d+\.\d+)/i);
        if (matchQ) {
          const lat = parseFloat(matchQ[1]);
          const lng = parseFloat(matchQ[2]);
          if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng };
        }

        // Pattern C: /dir/.../lat,lng or /search/.../lat,lng or /place/lat,lng
        const matchDir = trimmed.match(/\/(?:dir|search|place|maps)\/.*?(-?\d+\.\d+),(-?\d+\.\d+)/i);
        if (matchDir) {
          const lat = parseFloat(matchDir[1]);
          const lng = parseFloat(matchDir[2]);
          if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng };
        }

        // Pattern D: Raw comma-separated coordinates, e.g. "15.549112, 73.753544" or "15.549112,73.753544"
        const matchRaw = trimmed.match(/^[-+]?([1-8]?\d(?:\.\d+)?|90(?:\.0+)?),\s*[-+]?(180(?:\.0+)?|(?:1[0-7]\d|\d{1,2})(?:\.\d+)?)$/);
        if (matchRaw) {
          const lat = parseFloat(matchRaw[1]);
          const lng = parseFloat(matchRaw[2]);
          if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng };
        }
      }

      return null;
    },

    resolvePlanCoordinates: async function (plan, tripDestination = '') {
      if (!plan) return null;
      // 1. Check if already extracted
      const extracted = this.extractCoordinates(plan);
      if (extracted) {
        plan.lat = extracted.lat;
        plan.lng = extracted.lng;
        return extracted;
      }

      // 2. Location name or title for geocoding lookup
      const placeName = (plan.location && !/^https?:\/\//i.test(plan.location)) ? plan.location : plan.title;
      if (!placeName || typeof placeName !== 'string') return null;

      const cacheKey = (placeName + '|' + (tripDestination || '')).toLowerCase().trim();
      if (this._geoCoordsCache[cacheKey]) {
        plan.lat = this._geoCoordsCache[cacheKey].lat;
        plan.lng = this._geoCoordsCache[cacheKey].lng;
        return this._geoCoordsCache[cacheKey];
      }

      // Check localStorage cache if available
      try {
        if (typeof localStorage !== 'undefined') {
          const savedCache = localStorage.getItem('lm_geo_coords_cache');
          if (savedCache) {
            const parsed = JSON.parse(savedCache);
            if (parsed && parsed[cacheKey]) {
              this._geoCoordsCache[cacheKey] = parsed[cacheKey];
              plan.lat = parsed[cacheKey].lat;
              plan.lng = parsed[cacheKey].lng;
              return parsed[cacheKey];
            }
          }
        }
      } catch (e) {}

      // 3. Geocode with Open-Meteo or Nominatim
      if (typeof fetch === 'undefined') return null;

      try {
        const query = (tripDestination && !placeName.toLowerCase().includes(tripDestination.toLowerCase()))
          ? `${placeName}, ${tripDestination}`
          : placeName;
        const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=1&language=en&format=json`);
        if (res.ok) {
          const data = await res.json();
          if (data && data.results && data.results.length > 0) {
            const coords = { lat: Number(data.results[0].latitude), lng: Number(data.results[0].longitude) };
            this._geoCoordsCache[cacheKey] = coords;
            plan.lat = coords.lat;
            plan.lng = coords.lng;
            this._persistGeoCache();
            return coords;
          }
        }
      } catch (e) {
        console.warn('[TripService] Open-Meteo geocoding fallback failed:', e);
      }

      // Secondary fallback: OpenStreetMap Nominatim
      try {
        const query = (tripDestination && !placeName.toLowerCase().includes(tripDestination.toLowerCase()))
          ? `${placeName}, ${tripDestination}`
          : placeName;
        const res = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=1`, {
          headers: {
            'Accept': 'application/json',
            'User-Agent': 'LedgerMate-TravelPlanner/2.32 (https://github.com/LedgerMate)'
          }
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data) && data.length > 0) {
            const coords = { lat: parseFloat(data[0].lat), lng: parseFloat(data[0].lon) };
            this._geoCoordsCache[cacheKey] = coords;
            plan.lat = coords.lat;
            plan.lng = coords.lng;
            this._persistGeoCache();
            return coords;
          }
        }
      } catch (e) {
        console.warn('[TripService] Nominatim geocoding fallback failed:', e);
      }

      return null;
    },

    _persistGeoCache: function () {
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('lm_geo_coords_cache', JSON.stringify(this._geoCoordsCache));
        }
      } catch (e) {}
    },

    calculateHaversineDistance: function (lat1, lon1, lat2, lon2) {
      if (lat1 === lat2 && lon1 === lon2) return 0;
      const R = 6371; // Earth's radius in km
      const dLat = (lat2 - lat1) * Math.PI / 180;
      const dLon = (lon2 - lon1) * Math.PI / 180;
      const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
                Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
                Math.sin(dLon / 2) * Math.sin(dLon / 2);
      const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      return Math.round(R * c * 100) / 100;
    },

    calculateRouteTotalDistance: function (plans) {
      if (!Array.isArray(plans) || plans.length < 2) {
        return { totalKm: 0, legs: [] };
      }
      let totalKm = 0;
      const legs = [];

      for (let i = 0; i < plans.length - 1; i++) {
        const p1 = plans[i];
        const p2 = plans[i + 1];
        const c1 = this.extractCoordinates(p1);
        const c2 = this.extractCoordinates(p2);

        if (c1 && c2) {
          const d = this.calculateHaversineDistance(c1.lat, c1.lng, c2.lat, c2.lng);
          totalKm += d;
          legs.push({
            fromIndex: i,
            toIndex: i + 1,
            fromTitle: p1.title,
            toTitle: p2.title,
            distanceKm: d,
            estMinutes: Math.max(5, Math.round((d / 35) * 60))
          });
        }
      }

      return {
        totalKm: Math.round(totalKm * 100) / 100,
        legs: legs
      };
    },

    buildMultiStopRouteUrl: function (plans) {
      if (!Array.isArray(plans) || plans.length === 0) return '';

      const stops = [];
      for (const p of plans) {
        if (!p) continue;

        // 1. Check coordinates first (most accurate and universally supported across mobile & desktop)
        const coords = this.extractCoordinates(p);
        if (coords && coords.lat && coords.lng) {
          stops.push(`${coords.lat},${coords.lng}`);
          continue;
        }

        // 2. Location name or title (strictly non-URL to prevent malformed queries)
        let loc = '';
        if (typeof p === 'string') {
          loc = p.trim();
        } else if (typeof p === 'object') {
          if (p.location && typeof p.location === 'string' && !/^https?:\/\//i.test(p.location.trim())) {
            loc = p.location.trim();
          } else if (p.title && typeof p.title === 'string') {
            loc = p.title.trim();
          }
        }

        if (loc) {
          loc = loc.replace(/^https?:\/\/\S+/gi, '').replace(/[\r\n]+/g, ' ').trim();
          if (loc) stops.push(loc);
        }
      }

      if (stops.length === 0) return '';

      // Single stop -> Search view
      if (stops.length === 1) {
        return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(stops[0])}`;
      }

      // 2 stops -> Direct origin and destination
      const origin = stops[0];
      const destination = stops[stops.length - 1];

      if (stops.length === 2) {
        return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(destination)}&travelmode=driving`;
      }

      // 3 or more stops -> Cross-platform universal Google Maps URL with waypoints
      // Google Maps URLs API supports up to 9 intermediate waypoints
      const intermediate = stops.slice(1, -1).slice(0, 9);
      const waypointsParam = intermediate.join('|');

      return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(destination)}&waypoints=${encodeURIComponent(waypointsParam)}&travelmode=driving`;
    },

    optimizeDayItineraryRoute: async function (tripId, dayNumber, options = {}) {
      const trip = this.getTrip(tripId);
      if (!trip) throw new Error('Trip not found');

      const dNum = Number(dayNumber);
      const allPlans = trip.plans || [];
      const dayPlans = allPlans.filter(p => (p.dayNumber || p.day || 1) === dNum);

      if (dayPlans.length === 0) {
        return {
          canOptimize: false,
          reason: 'No plans found for Day ' + dNum,
          dayNumber: dNum,
          originalPlans: [],
          optimizedPlans: [],
          distanceBefore: 0,
          distanceAfter: 0,
          distanceSaved: 0,
          timeSavedMinutes: 0
        };
      }

      // Resolve coordinates for all day plans
      for (const p of dayPlans) {
        await this.resolvePlanCoordinates(p, trip.destination);
      }

      const withCoords = [];
      const withoutCoords = [];
      dayPlans.forEach(p => {
        const c = this.extractCoordinates(p);
        if (c) {
          withCoords.push({ plan: p, coords: c });
        } else {
          withoutCoords.push(p);
        }
      });

      if (withCoords.length < 2) {
        const origDistance = this.calculateRouteTotalDistance(dayPlans).totalKm;
        return {
          canOptimize: false,
          reason: 'At least 2 plans need map links or recognizable locations to calculate nearest route',
          dayNumber: dNum,
          originalPlans: dayPlans,
          optimizedPlans: dayPlans,
          distanceBefore: origDistance,
          distanceAfter: origDistance,
          distanceSaved: 0,
          timeSavedMinutes: 0
        };
      }

      // Pick start plan
      let startIdx = 0;
      if (options.startPlanId) {
        const foundIdx = withCoords.findIndex(item => String(item.plan.id) === String(options.startPlanId));
        if (foundIdx !== -1) startIdx = foundIdx;
      } else {
        // Look for stay/hotel category in day plans, else fallback to active accommodation for that day
        const stayIdx = withCoords.findIndex(item => {
          const cat = (item.plan.category || '').toLowerCase();
          const title = (item.plan.title || '').toLowerCase();
          return cat === 'stay' || cat === 'hotel' || title.includes('hotel') || title.includes('resort');
        });
        if (stayIdx !== -1) {
          startIdx = stayIdx;
        } else {
          const dayStays = this.getAccommodationForDay(tripId, dNum);
          if (dayStays.length > 0) {
            const stayCoords = this.extractCoordinates(dayStays[0]);
            if (stayCoords) {
              let bestDist = Infinity;
              withCoords.forEach((wc, idx) => {
                const dist = this.calculateHaversineDistance(stayCoords.lat, stayCoords.lng, wc.coords.lat, wc.coords.lng);
                if (dist < bestDist) {
                  bestDist = dist;
                  startIdx = idx;
                }
              });
            }
          }
        }
      }

      // Nearest Neighbor Greedy Selection
      const unvisited = [...withCoords];
      const startNode = unvisited.splice(startIdx, 1)[0];
      const orderedNodes = [startNode];

      while (unvisited.length > 0) {
        const current = orderedNodes[orderedNodes.length - 1];
        let nearestIdx = 0;
        let minDistance = Infinity;

        for (let i = 0; i < unvisited.length; i++) {
          const candidate = unvisited[i];
          const dist = this.calculateHaversineDistance(
            current.coords.lat,
            current.coords.lng,
            candidate.coords.lat,
            candidate.coords.lng
          );
          if (dist < minDistance) {
            minDistance = dist;
            nearestIdx = i;
          }
        }

        orderedNodes.push(unvisited.splice(nearestIdx, 1)[0]);
      }

      // 2-Opt Refinement Pass to untangle any crossed edges
      if (orderedNodes.length >= 4) {
        let improved = true;
        let iter = 0;
        while (improved && iter < 50) {
          improved = false;
          iter++;
          for (let i = 1; i < orderedNodes.length - 1; i++) {
            for (let k = i + 1; k < orderedNodes.length; k++) {
              const pA = orderedNodes[i - 1].coords;
              const pB = orderedNodes[i].coords;
              const pC = orderedNodes[k].coords;
              const pD = (k + 1 < orderedNodes.length) ? orderedNodes[k + 1].coords : null;

              const curDist = this.calculateHaversineDistance(pA.lat, pA.lng, pB.lat, pB.lng) +
                (pD ? this.calculateHaversineDistance(pC.lat, pC.lng, pD.lat, pD.lng) : 0);
              const newDist = this.calculateHaversineDistance(pA.lat, pA.lng, pC.lat, pC.lng) +
                (pD ? this.calculateHaversineDistance(pB.lat, pB.lng, pD.lat, pD.lng) : 0);

              if (newDist < curDist - 0.05) { // At least 50m improvement
                const segment = orderedNodes.slice(i, k + 1).reverse();
                orderedNodes.splice(i, segment.length, ...segment);
                improved = true;
                break;
              }
            }
            if (improved) break;
          }
        }
      }

      // Combine optimized stops + non-geocoded stops (kept at the end)
      const optimizedPlans = orderedNodes.map(item => item.plan).concat(withoutCoords);

      const beforeMetrics = this.calculateRouteTotalDistance(dayPlans);
      const afterMetrics = this.calculateRouteTotalDistance(optimizedPlans);

      const distanceSaved = Math.max(0, Math.round((beforeMetrics.totalKm - afterMetrics.totalKm) * 100) / 100);
      const timeSavedMinutes = Math.max(0, Math.round((distanceSaved / 35) * 60));

      // Build Cross-Platform Universal Google Maps Multi-stop directions URL
      const googleMapsDirUrl = this.buildMultiStopRouteUrl(optimizedPlans);

      return {
        success: true,
        canOptimize: true,
        dayNumber: dNum,
        originalPlans: dayPlans,
        optimizedPlans: optimizedPlans,
        distanceBefore: beforeMetrics.totalKm,
        distanceAfter: afterMetrics.totalKm,
        distanceSaved: distanceSaved,
        timeSavedMinutes: timeSavedMinutes,
        legsBefore: beforeMetrics.legs,
        legsAfter: afterMetrics.legs,
        googleMapsDirUrl: googleMapsDirUrl,
        stopsCount: optimizedPlans.length,
        geocodedCount: withCoords.length
      };
    },

    applyOptimizedDayRoute: async function (tripId, dayNumber, orderedPlanIds, options = {}) {
      const trip = this.getTrip(tripId);
      if (!trip) throw new Error('Trip not found');

      const dNum = Number(dayNumber);
      trip.plans = trip.plans || [];

      // Save backup for 1-click revert
      trip._itineraryBackup = {
        dayNumber: dNum,
        timestamp: Date.now(),
        plans: JSON.parse(JSON.stringify(trip.plans))
      };

      // Collect day plans and other plans
      const dayPlans = trip.plans.filter(p => (p.dayNumber || p.day || 1) === dNum);
      const otherPlans = trip.plans.filter(p => (p.dayNumber || p.day || 1) !== dNum);

      // Map day plans by id
      const planMap = new Map();
      dayPlans.forEach(p => planMap.set(String(p.id), p));

      const reorderedDayPlans = [];
      const seenIds = new Set();

      (orderedPlanIds || []).forEach(id => {
        const sId = String(id);
        if (planMap.has(sId)) {
          reorderedDayPlans.push(planMap.get(sId));
          seenIds.add(sId);
        }
      });

      // Add any remaining day plans that weren't in orderedPlanIds
      dayPlans.forEach(p => {
        if (!seenIds.has(String(p.id))) {
          reorderedDayPlans.push(p);
        }
      });

      // Optionally re-assign chronological sequential times if options.rescheduleTimes !== false
      if (options.rescheduleTimes !== false && reorderedDayPlans.length > 0) {
        let currentTimeMinutes = 9 * 60 + 30; // default 09:30 AM
        const firstTime = reorderedDayPlans[0].time;
        if (firstTime && /^\d{2}:\d{2}$/.test(firstTime)) {
          const [hh, mm] = firstTime.split(':').map(Number);
          currentTimeMinutes = hh * 60 + mm;
        }

        reorderedDayPlans.forEach((plan, idx) => {
          if (idx === 0) {
            const h = String(Math.floor(currentTimeMinutes / 60) % 24).padStart(2, '0');
            const m = String(currentTimeMinutes % 60).padStart(2, '0');
            plan.time = `${h}:${m}`;
          } else {
            const prevPlan = reorderedDayPlans[idx - 1];
            let transitMins = 30;
            const c1 = this.extractCoordinates(prevPlan);
            const c2 = this.extractCoordinates(plan);
            if (c1 && c2) {
              const dist = this.calculateHaversineDistance(c1.lat, c1.lng, c2.lat, c2.lng);
              transitMins = Math.max(15, Math.round((dist / 35) * 60));
            }
            const visitMins = (plan.category === 'Stay' || plan.category === 'Hotel') ? 60 : 90;
            currentTimeMinutes += (transitMins + visitMins);
            const h = String(Math.floor(currentTimeMinutes / 60) % 24).padStart(2, '0');
            const m = String(currentTimeMinutes % 60).padStart(2, '0');
            plan.time = `${h}:${m}`;
          }
        });
      }

      // Update trip.plans with reordered day plans
      trip.plans = [...otherPlans, ...reorderedDayPlans];
      trip.updatedAt = new Date().toISOString();

      await this.saveTripToDB(trip);
      return {
        success: true,
        trip: trip,
        reorderedCount: reorderedDayPlans.length
      };
    },

    revertOptimizedDayRoute: async function (tripId) {
      const trip = this.getTrip(tripId);
      if (!trip) throw new Error('Trip not found');

      if (!trip._itineraryBackup || !Array.isArray(trip._itineraryBackup.plans)) {
        return { success: false, reason: 'No previous route backup available to revert' };
      }

      trip.plans = trip._itineraryBackup.plans;
      delete trip._itineraryBackup;
      trip.updatedAt = new Date().toISOString();

      await this.saveTripToDB(trip);
      return { success: true, trip };
    },

    movePlanOrder: async function (tripId, planId, direction = 'up') {
      const trip = this.getTrip(tripId);
      if (!trip) throw new Error('Trip not found');
      const plans = Array.isArray(trip.plans) ? trip.plans : [];
      const idx = plans.findIndex(p => String(p.id) === String(planId));
      if (idx < 0) return false;
      const targetDay = plans[idx].dayNumber || 1;
      const dayIndices = [];
      plans.forEach((p, i) => {
        if ((p.dayNumber || 1) === targetDay) dayIndices.push(i);
      });
      const posInDay = dayIndices.indexOf(idx);
      const swapPos = direction === 'down' ? posInDay + 1 : posInDay - 1;
      if (swapPos < 0 || swapPos >= dayIndices.length) return false;
      const swapIdx = dayIndices[swapPos];
      const temp = plans[idx];
      plans[idx] = plans[swapIdx];
      plans[swapIdx] = temp;
      trip.updatedAt = new Date().toISOString();
      await this.saveTripToDB(trip);
      return true;
    },

    WMO_WEATHER_MAP: WMO_WEATHER_MAP
  };

  window.LM_TripService = TripService;
})();
