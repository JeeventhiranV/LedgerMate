/* =========================================================
   LedgerMate – TripPlanner.js (Backward-Compatible Bridge)
   =========================================================
   Legacy modal logic has been superseded by the full-featured
   Trip Workspace in LM_TripService and LM_TripUI.
   This bridge preserves backward compatibility for any existing
   caller of window.openTripPlanner and encapsulates utility methods.
   ========================================================= */

(function () {
  'use strict';

  // Ensure global collections exist safely
  if (typeof window !== 'undefined') {
    if (typeof window.state !== 'undefined') {
      if (!window.state.trips) window.state.trips = [];
      if (!window.state.routes) window.state.routes = [];
    }
  }

  /* ---------- TIME & DURATION UTILS ---------- */
  const TripTimeUtils = {
    parseTime: function (timeStr) {
      if (!timeStr) return 0;
      const [h, m] = timeStr.split(':').map(Number);
      return (h || 0) * 60 + (m || 0);
    },
    formatTime: function (minutes) {
      let m = minutes % (24 * 60);
      if (m < 0) m += 24 * 60;
      const h = Math.floor(m / 60), min = Math.floor(m % 60);
      return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
    },
    addMinutesToTime: function (timeStr, mins) {
      return this.formatTime(this.parseTime(timeStr) + (mins || 0));
    },
    timeDifferenceInMinutes: function (start, end) {
      let diff = this.parseTime(end) - this.parseTime(start);
      if (diff < 0) diff += 24 * 60;
      return diff;
    },
    formatDuration: function (mins) {
      const h = Math.floor(mins / 60), m = mins % 60;
      return h ? `${h}h ${m}m` : `${m}m`;
    },
    hoursToMinutes: function (h) {
      return Math.round((Number(h) || 0) * 60);
    },
    minutesToHours: function (m) {
      return (Number(m) || 0) / 60;
    },
    isTimeInRange: function (time, start, end) {
      const t = this.parseTime(time);
      const s = this.parseTime(start);
      const e = this.parseTime(end) + (this.parseTime(end) < s ? 24 * 60 : 0);
      return t >= s && t <= e;
    },
    getCurrentTime: function () {
      const d = new Date();
      return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    },
    parse12HourTime: function (str) {
      if (!str) return '00:00';
      const match = str.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
      if (!match) return '00:00';
      let h = parseInt(match[1]), m = parseInt(match[2]), p = match[3].toUpperCase();
      if (p === 'PM' && h !== 12) h += 12;
      if (p === 'AM' && h === 12) h = 0;
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    },
    format12HourTime: function (timeStr) {
      if (!timeStr) return '--:--';
      const [h24, m] = timeStr.split(':').map(Number);
      const p = (h24 || 0) >= 12 ? 'PM' : 'AM';
      let h12 = (h24 || 0) % 12 || 12;
      return `${h12}:${String(m || 0).padStart(2, '0')} ${p}`;
    },
    calculateTripDays: function (start, end) {
      if (window.LM_TripService && typeof window.LM_TripService.calculateTripDays === 'function') {
        return window.LM_TripService.calculateTripDays(start, end);
      }
      if (!start || !end) return 1;
      return Math.max(1, Math.ceil((new Date(end) - new Date(start)) / 864e5) + 1);
    },
    formatDate: function (iso) {
      if (!iso) return '-';
      const d = new Date(iso);
      if (isNaN(d.getTime())) return '-';
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    }
  };

  /* ---------- BACKWARD-COMPATIBLE ROUTING ---------- */
  async function openTripPlanner(tripId = null) {
    if (typeof showPage === 'function') {
      showPage('trips');
      if (tripId && window.LM_TripUI && typeof window.LM_TripUI.renderSelectedTrip === 'function') {
        window.LM_TripUI.renderSelectedTrip(tripId);
      } else if (window.LM_TripUI && typeof window.LM_TripUI.init === 'function') {
        window.LM_TripUI.init();
      }
      return;
    }

    if (window.LM_TripUI && typeof window.LM_TripUI.init === 'function') {
      window.LM_TripUI.init();
    }
  }

  // Export to window
  if (typeof window !== 'undefined') {
    window.openTripPlanner = openTripPlanner;
    window.LM_TripTimeUtils = TripTimeUtils;
    // Expose helpers safely if not already present
    if (typeof window.parseTime === 'undefined') window.parseTime = TripTimeUtils.parseTime.bind(TripTimeUtils);
    if (typeof window.formatTime === 'undefined') window.formatTime = TripTimeUtils.formatTime.bind(TripTimeUtils);
    if (typeof window.calculateTripDays === 'undefined') window.calculateTripDays = TripTimeUtils.calculateTripDays.bind(TripTimeUtils);
  }
})();