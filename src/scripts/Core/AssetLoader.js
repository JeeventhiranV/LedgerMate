/**
 * LedgerMate – Lazy On-Demand Asset Loader (AssetLoader.js)
 * ─────────────────────────────────────────────────────────────────────────────
 * Defers heavy optional vendor libraries (jsPDF 354KB, html2canvas 195KB)
 * until the user actually invokes a PDF export, cutting initial cold-start
 * parse/download overhead by >540 KB while preserving offline SW caching.
 * Exposes: window.LM_Assets
 * ─────────────────────────────────────────────────────────────────────────────
 */
(function (global) {
  'use strict';

  var _inflight = new Map();

  function loadScript(src) {
    if (!src) return Promise.reject(new Error('Invalid script URL'));
    if (typeof document === 'undefined') return Promise.resolve(false);
    if (_inflight.has(src)) return _inflight.get(src);

    var existing = document.querySelector('script[src="' + src + '"]');
    if (existing && existing.dataset && existing.dataset.lmLoaded === '1') {
      return Promise.resolve(true);
    }

    var p = new Promise(function (resolve, reject) {
      var s = existing || document.createElement('script');
      s.async = true;
      s.src = src;
      s.onload = function () {
        if (s.dataset) s.dataset.lmLoaded = '1';
        resolve(true);
      };
      s.onerror = function () {
        _inflight.delete(src);
        reject(new Error('Failed to load vendor script: ' + src));
      };
      if (!existing) {
        (document.head || document.body || document.documentElement).appendChild(s);
      }
    });

    _inflight.set(src, p);
    return p;
  }

  async function ensurePdfExportLibs() {
    var tasks = [];
    if (typeof global.jspdf === 'undefined' || !global.jspdf || !global.jspdf.jsPDF) {
      tasks.push(loadScript('./assets/vendor/jspdf.umd.min.js'));
    }
    if (typeof global.html2canvas !== 'function') {
      tasks.push(loadScript('./assets/vendor/html2canvas.min.js'));
    }
    if (tasks.length > 0) {
      await Promise.all(tasks);
    }
    return !!(global.jspdf && global.jspdf.jsPDF);
  }

  async function ensureChartJs() {
    if (typeof global.Chart !== 'undefined') return true;
    await loadScript('./assets/vendor/chart.umd.min.js');
    return typeof global.Chart !== 'undefined';
  }

  global.LM_Assets = {
    loadScript: loadScript,
    ensurePdfExportLibs: ensurePdfExportLibs,
    ensureChartJs: ensureChartJs
  };
})(typeof window !== 'undefined' ? window : globalThis);
