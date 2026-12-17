/**
 * LedgerMate – Enterprise Multi-Tone Color Vector Icon System
 * Renders razor-sharp, layered full-color fintech SVG vector icons across every
 * menu, bottom bar, tab, quick action, button, and card at any DPI.
 * Exposes: window.LM_Icons = { svg, badge, hydrate, meta, list }
 */
(function () {
  'use strict';

  var BRAND_SVG_BODY =
    '<defs><linearGradient id="lmBrandGrad" x1="0" y1="0" x2="24" y2="24" gradientUnits="userSpaceOnUse">' +
      '<stop offset="0%" stop-color="#10b981"/>' +
      '<stop offset="50%" stop-color="#06d6a0"/>' +
      '<stop offset="100%" stop-color="#38bdf8"/>' +
    '</linearGradient></defs>' +
    '<rect x="2.5" y="2.5" width="19" height="19" rx="5.5" fill="url(#lmBrandGrad)"/>' +
    '<path d="M7.5 7.5v9h9" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<rect x="10.8" y="10.5" width="2" height="3.2" rx="0.8" fill="#fef08a"/>' +
    '<rect x="13.6" y="8.8" width="2" height="4.9" rx="0.8" fill="#fde047"/>' +
    '<rect x="16.4" y="6.8" width="2" height="6.9" rx="0.8" fill="#ffffff"/>';

  /* Multi-tone vibrant fintech color tokens (never flat black/white) */
  var PALETTE = {
    teal:    { a: '#00d4b4', b: '#38bdf8', hi: '#a7f3d0', bg: 'rgba(0,212,180,0.22)' },
    cyan:    { a: '#38bdf8', b: '#10b981', hi: '#bae6fd', bg: 'rgba(56,189,248,0.22)' },
    sky:     { a: '#0ea5e9', b: '#a78bfa', hi: '#e0f2fe', bg: 'rgba(14,165,233,0.22)' },
    blue:    { a: '#60a5fa', b: '#38bdf8', hi: '#dbeafe', bg: 'rgba(96,165,250,0.22)' },
    indigo:  { a: '#818cf8', b: '#38bdf8', hi: '#e0e7ff', bg: 'rgba(129,140,248,0.22)' },
    violet:  { a: '#a78bfa', b: '#ec4899', hi: '#ede9fe', bg: 'rgba(167,139,250,0.22)' },
    emerald: { a: '#10b981', b: '#fbbf24', hi: '#bbf7d0', bg: 'rgba(16,185,129,0.22)' },
    amber:   { a: '#f59e0b', b: '#10b981', hi: '#fde68a', bg: 'rgba(245,158,11,0.24)' },
    rose:    { a: '#f43f5e', b: '#f59e0b', hi: '#fecdd3', bg: 'rgba(244,63,94,0.22)' },
    pink:    { a: '#ec4899', b: '#a78bfa', hi: '#fbcfe8', bg: 'rgba(236,72,153,0.22)' }
  };

  /* Helper builders producing layered multi-color vector paths */
  function _shape(type, p) {
    var a = p.a, b = p.b, hi = p.hi, bg = p.bg;
    switch (type) {
      case 'dashboard':
        return '<rect x="3" y="3" width="8" height="8" rx="2.4" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8"/>' +
               '<rect x="13" y="3" width="8" height="5" rx="2" fill="rgba(56,189,248,0.26)" stroke="' + b + '" stroke-width="1.8"/>' +
               '<rect x="13" y="10" width="8" height="11" rx="2.4" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8"/>' +
               '<rect x="3" y="13" width="8" height="8" rx="2.4" fill="rgba(245,158,11,0.24)" stroke="#f59e0b" stroke-width="1.8"/>';

      case 'transactions':
        return '<circle cx="12" cy="12" r="9.2" fill="' + bg + '" stroke="' + a + '" stroke-width="1.6" stroke-opacity="0.65"/>' +
               '<path d="M7 9.5h9.5l-2.6-2.6" fill="none" stroke="' + a + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
               '<path d="M17 14.5H7.5l2.6 2.6" fill="none" stroke="' + b + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>';

      case 'analytics':
        return '<rect x="3.5" y="12.5" width="3.8" height="8" rx="1.4" fill="rgba(56,189,248,0.32)" stroke="#38bdf8" stroke-width="1.6"/>' +
               '<rect x="10.1" y="8.5" width="3.8" height="12" rx="1.4" fill="' + bg + '" stroke="' + a + '" stroke-width="1.6"/>' +
               '<rect x="16.7" y="4.5" width="3.8" height="16" rx="1.4" fill="rgba(16,185,129,0.32)" stroke="#10b981" stroke-width="1.6"/>' +
               '<path d="M4.5 9.2l5-3.4 4.2 1.8 5.8-4.4" fill="none" stroke="#fbbf24" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>';

      case 'trending-up':
        return '<path d="M3 17l6-6 4 4 8-8v11H3z" fill="' + bg + '" stroke="none"/>' +
               '<path d="M3 17l6-6 4 4 8-8" fill="none" stroke="' + a + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
               '<path d="M15.5 7H21v5.5" fill="none" stroke="#fbbf24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>';

      case 'modules':
      case 'layout-grid':
        return '<rect x="3" y="3" width="7.8" height="7.8" rx="2.3" fill="rgba(56,189,248,0.28)" stroke="#38bdf8" stroke-width="1.8"/>' +
               '<rect x="13.2" y="3" width="7.8" height="7.8" rx="2.3" fill="rgba(167,139,250,0.3)" stroke="#a78bfa" stroke-width="1.8"/>' +
               '<rect x="3" y="13.2" width="7.8" height="7.8" rx="2.3" fill="rgba(16,185,129,0.28)" stroke="#10b981" stroke-width="1.8"/>' +
               '<rect x="13.2" y="13.2" width="7.8" height="7.8" rx="2.3" fill="rgba(245,158,11,0.28)" stroke="#f59e0b" stroke-width="1.8"/>';

      case 'loans':
        return '<ellipse cx="10" cy="7.5" rx="6" ry="2.6" fill="rgba(251,191,36,0.32)" stroke="#f59e0b" stroke-width="1.7"/>' +
               '<path d="M4 7.5v9c0 1.4 2.7 2.6 6 2.6s6-1.2 6-2.6v-9" fill="' + bg + '" stroke="#f59e0b" stroke-width="1.7"/>' +
               '<path d="M4 12c0 1.4 2.7 2.6 6 2.6s6-1.2 6-2.6" fill="none" stroke="#fbbf24" stroke-width="1.5"/>' +
               '<circle cx="17.5" cy="15.5" r="4.2" fill="#0d1526" stroke="#10b981" stroke-width="1.7"/>' +
               '<path d="M16 15.5h3M17.5 14v3" stroke="#10b981" stroke-width="1.7" stroke-linecap="round"/>';

      case 'handshake':
        return '<path d="M3 11l4.5-4.5c.8-.8 2-.9 2.9-.2L12 7.5l2.1-1.4c.9-.6 2.1-.5 2.9.3L21 10.5l-3.2 4.5-4.8-2.2-2 2.2-5-2.5L3 11z" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8" stroke-linejoin="round"/>' +
               '<path d="M8.5 16.5l3 2 4.5-4" fill="none" stroke="' + b + '" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>';

      case 'credit-card':
        return '<rect x="2.2" y="4.8" width="19.6" height="14.4" rx="3" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8"/>' +
               '<path d="M2.5 9.6h19" stroke="' + b + '" stroke-width="2.2"/>' +
               '<rect x="5.2" y="13" width="4.2" height="2.8" rx="0.8" fill="#fbbf24"/>' +
               '<line x1="12.5" y1="14.4" x2="18.2" y2="14.4" stroke="' + hi + '" stroke-width="1.8" stroke-linecap="round"/>';

      case 'wallet':
        return '<rect x="2.8" y="5.5" width="17.6" height="13.5" rx="3" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8"/>' +
               '<path d="M5 5.5l11-2.2c.8-.2 1.5.4 1.5 1.2v1" fill="none" stroke="' + b + '" stroke-width="1.7" stroke-linecap="round"/>' +
               '<rect x="14.2" y="10.2" width="7" height="4.4" rx="1.6" fill="#0d1526" stroke="' + b + '" stroke-width="1.7"/>' +
               '<circle cx="17.2" cy="12.4" r="1" fill="#fbbf24"/>';

      case 'landmark':
        return '<path d="M3 9l9-5.5L21 9H3z" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8" stroke-linejoin="round"/>' +
               '<path d="M6 10v7.5M10 10v7.5M14 10v7.5M18 10v7.5" stroke="' + b + '" stroke-width="1.9" stroke-linecap="round"/>' +
               '<rect x="3" y="18" width="18" height="2.6" rx="1.2" fill="rgba(245,158,11,0.3)" stroke="' + a + '" stroke-width="1.6"/>';

      case 'building':
        return '<rect x="4" y="3.5" width="10.5" height="17" rx="1.8" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8"/>' +
               '<rect x="14.5" y="9" width="5.5" height="11.5" rx="1.4" fill="rgba(56,189,248,0.22)" stroke="' + b + '" stroke-width="1.7"/>' +
               '<path d="M7.5 7.5h3.5M7.5 11.5h3.5M7.5 15.5h3.5" stroke="' + hi + '" stroke-width="1.7" stroke-linecap="round"/>';

      case 'target':
        return '<circle cx="12" cy="12" r="9" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8"/>' +
               '<circle cx="12" cy="12" r="5" fill="rgba(245,158,11,0.22)" stroke="' + b + '" stroke-width="1.7"/>' +
               '<circle cx="12" cy="12" r="1.8" fill="#fbbf24"/>';

      case 'repeat':
      case 'refresh-cw':
        return '<path d="M17.5 4.5l2.5 2.5-2.5 2.5" fill="none" stroke="' + b + '" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>' +
               '<path d="M4.5 11.5A7.2 7.2 0 0 1 19 7" fill="none" stroke="' + a + '" stroke-width="1.9" stroke-linecap="round"/>' +
               '<path d="M6.5 19.5L4 17l2.5-2.5" fill="none" stroke="' + a + '" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>' +
               '<path d="M19.5 12.5A7.2 7.2 0 0 1 5 17" fill="none" stroke="' + b + '" stroke-width="1.9" stroke-linecap="round"/>';

      case 'file-text':
      case 'template':
      case 'file-spreadsheet':
      case 'note':
        return '<path d="M6 3.2h8.5L19 7.7v12.5a1.8 1.8 0 0 1-1.8 1.8H6a1.8 1.8 0 0 1-1.8-1.8V5A1.8 1.8 0 0 1 6 3.2z" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8" stroke-linejoin="round"/>' +
               '<path d="M14.2 3.5v4.5h4.5" fill="none" stroke="' + b + '" stroke-width="1.7" stroke-linejoin="round"/>' +
               '<path d="M8 12h8M8 15.8h5.5" stroke="' + b + '" stroke-width="1.8" stroke-linecap="round"/>';

      case 'receipt':
        return '<path d="M5 3.5h14v17l-2.3-1.6-2.3 1.6-2.4-1.6-2.4 1.6-2.3-1.6L5 20.5v-17z" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8" stroke-linejoin="round"/>' +
               '<path d="M8.5 8.5h7M8.5 12h7M8.5 15.5h4.5" stroke="' + b + '" stroke-width="1.8" stroke-linecap="round"/>';

      case 'percent':
        return '<circle cx="12" cy="12" r="9.2" fill="' + bg + '" stroke="' + a + '" stroke-width="1.7"/>' +
               '<line x1="8.5" y1="15.5" x2="15.5" y2="8.5" stroke="' + b + '" stroke-width="2" stroke-linecap="round"/>' +
               '<circle cx="9" cy="9" r="1.5" fill="#fbbf24"/><circle cx="15" cy="15" r="1.5" fill="' + a + '"/>';

      case 'briefcase':
        return '<rect x="3" y="7" width="18" height="13" rx="2.6" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8"/>' +
               '<path d="M8.5 7V5.2A1.7 1.7 0 0 1 10.2 3.5h3.6a1.7 1.7 0 0 1 1.7 1.7V7" fill="none" stroke="' + b + '" stroke-width="1.8"/>' +
               '<path d="M3 12.2h18" stroke="' + b + '" stroke-width="1.6"/>' +
               '<rect x="10.5" y="11" width="3" height="2.6" rx="0.8" fill="#fbbf24"/>';

      case 'gem':
        return '<polygon points="6.5,4 17.5,4 21,9.5 12,20.5 3,9.5" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8" stroke-linejoin="round"/>' +
               '<path d="M3 9.5h18M7.5 4l2.5 5.5L12 20.5l2-11L16.5 4" fill="none" stroke="' + b + '" stroke-width="1.5" stroke-linejoin="round"/>';

      case 'shield':
      case 'shield-check':
        return '<path d="M12 2.8l7.5 3.2v5.4c0 4.8-3.2 8.7-7.5 9.8-4.3-1.1-7.5-5-7.5-9.8V6L12 2.8z" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8" stroke-linejoin="round"/>' +
               '<path d="M8.8 12.2l2.2 2.2 4.4-4.4" fill="none" stroke="' + b + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>';

      case 'lock':
        return '<rect x="4.5" y="10.5" width="15" height="10" rx="2.6" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8"/>' +
               '<path d="M7.8 10.5V7.6a4.2 4.2 0 0 1 8.4 0v2.9" fill="none" stroke="' + b + '" stroke-width="1.9" stroke-linecap="round"/>' +
               '<circle cx="12" cy="15.4" r="1.4" fill="#fbbf24"/>';

      case 'coins':
        return '<ellipse cx="9.5" cy="9.5" rx="5.8" ry="2.8" fill="rgba(245,158,11,0.35)" stroke="#f59e0b" stroke-width="1.7"/>' +
               '<path d="M3.7 9.5v5.5c0 1.5 2.6 2.8 5.8 2.8s5.8-1.3 5.8-2.8V9.5" fill="' + bg + '" stroke="#f59e0b" stroke-width="1.7"/>' +
               '<circle cx="16.8" cy="14.5" r="4.2" fill="rgba(16,185,129,0.28)" stroke="#10b981" stroke-width="1.7"/>';

      case 'plane':
        return '<path d="M21 5.5l-8.2 3.2L6.5 4 4.8 5.4l4.6 5.2L5 12.4l-2.2-1.1-1.3 1.2 3.3 2.7 1.2 3.8 1.5-.8.8-2.9 5.5-2.2 2.7 6.3 1.7-1.1-.8-7.4L21 5.5z" fill="' + bg + '" stroke="' + a + '" stroke-width="1.6" stroke-linejoin="round"/>';

      case 'bike':
        return '<circle cx="6.2" cy="16" r="3.4" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8"/>' +
               '<circle cx="17.8" cy="16" r="3.4" fill="' + bg + '" stroke="' + b + '" stroke-width="1.8"/>' +
               '<path d="M6.2 16l4-6.5h4.2l3.4 6.5M10.2 9.5L8.6 7H6.8M14 9.5l1.5-2.5h2" fill="none" stroke="' + a + '" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>';

      case 'book':
        return '<path d="M3.5 5.5A2.5 2.5 0 0 1 6 3h5.5v16.5H6a2.5 2.5 0 0 0-2.5 2.5V5.5z" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8" stroke-linejoin="round"/>' +
               '<path d="M20.5 5.5A2.5 2.5 0 0 0 18 3h-6.5v16.5H18a2.5 2.5 0 0 1 2.5 2.5V5.5z" fill="rgba(56,189,248,0.22)" stroke="' + b + '" stroke-width="1.8" stroke-linejoin="round"/>';

      case 'search':
        return '<circle cx="10.8" cy="10.8" r="6.8" fill="' + bg + '" stroke="' + a + '" stroke-width="1.9"/>' +
               '<path d="M8.5 8.5a3.5 3.5 0 0 1 4.2-.3" fill="none" stroke="' + hi + '" stroke-width="1.6" stroke-linecap="round"/>' +
               '<path d="M16 16l4.6 4.6" stroke="' + b + '" stroke-width="2.3" stroke-linecap="round"/>';

      case 'bell':
        return '<path d="M18 8.5a6 6 0 0 0-12 0c0 6.5-2.8 8-2.8 8h17.6S18 15 18 8.5z" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8" stroke-linejoin="round"/>' +
               '<path d="M10.2 19.5a2 2 0 0 0 3.6 0" fill="none" stroke="' + b + '" stroke-width="1.9" stroke-linecap="round"/>' +
               '<circle cx="17.5" cy="5.5" r="2.2" fill="#f43f5e"/>';

      case 'cloud':
        return '<path d="M7.2 18.2h10.2a4.1 4.1 0 0 0 .8-8.1 5.6 5.6 0 0 0-10.8-1.3A4.2 4.2 0 0 0 7.2 18.2z" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8" stroke-linejoin="round"/>' +
               '<path d="M9.5 14l2 2 3.5-3.5" fill="none" stroke="' + b + '" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>';

      case 'eye':
        return '<path d="M2.5 12s3.5-6.2 9.5-6.2 9.5 6.2 9.5 6.2-3.5 6.2-9.5 6.2S2.5 12 2.5 12z" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8" stroke-linejoin="round"/>' +
               '<circle cx="12" cy="12" r="2.8" fill="' + b + '" stroke="' + hi + '" stroke-width="1.4"/>';

      case 'mic':
        return '<rect x="8.8" y="3" width="6.4" height="10.8" rx="3.2" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8"/>' +
               '<path d="M5.5 11.2a6.5 6.5 0 0 0 13 0M12 17.8V21M9 21h6" fill="none" stroke="' + b + '" stroke-width="1.8" stroke-linecap="round"/>';

      case 'plus':
        return '<circle cx="12" cy="12" r="9.2" fill="' + bg + '" stroke="' + a + '" stroke-width="1.7"/>' +
               '<path d="M12 7.5v9M7.5 12h9" stroke="' + hi + '" stroke-width="2.1" stroke-linecap="round"/>';

      case 'more':
        return '<circle cx="5.5" cy="12" r="2" fill="' + a + '"/><circle cx="12" cy="12" r="2" fill="' + b + '"/><circle cx="18.5" cy="12" r="2" fill="#f59e0b"/>';

      case 'menu':
        return '<rect x="3" y="4" width="18" height="4" rx="1.6" fill="' + bg + '" stroke="' + a + '" stroke-width="1.6"/>' +
               '<path d="M4.5 12h15M4.5 17.5h10.5" stroke="' + b + '" stroke-width="2" stroke-linecap="round"/>';

      case 'edit':
      case 'pencil':
        return '<path d="M15.8 3.8l4.4 4.4L8.5 19.8H4v-4.4L15.8 3.8z" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8" stroke-linejoin="round"/>' +
               '<path d="M13.5 6.2l4.3 4.3" stroke="' + b + '" stroke-width="1.7"/>';

      case 'user':
        return '<circle cx="12" cy="8.2" r="3.8" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8"/>' +
               '<path d="M4.8 20c0-3.5 3.2-5.6 7.2-5.6s7.2 2.1 7.2 5.6" fill="' + bg + '" stroke="' + b + '" stroke-width="1.8" stroke-linecap="round"/>';

      case 'key':
        return '<circle cx="8.2" cy="14.2" r="4.2" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8"/>' +
               '<circle cx="8.2" cy="14.2" r="1.4" fill="#fbbf24"/>' +
               '<path d="M11.6 11.4L19.5 4.5M16.4 7.2l2.3 2.3M18.6 5.3l2 2" stroke="' + b + '" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>';

      case 'scissors':
        return '<circle cx="6.5" cy="7" r="2.6" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8"/>' +
               '<circle cx="6.5" cy="17" r="2.6" fill="' + bg + '" stroke="' + b + '" stroke-width="1.8"/>' +
               '<path d="M8.7 8.5L20 17.5M8.7 15.5L20 6.5" stroke="' + a + '" stroke-width="1.8" stroke-linecap="round"/>';

      case 'trash':
        return '<path d="M4.5 7h15M9 7V4.5h6V7" stroke="' + b + '" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>' +
               '<path d="M6.5 7l1 12.2a1.8 1.8 0 0 0 1.8 1.6h5.4a1.8 1.8 0 0 0 1.8-1.6L17.5 7H6.5z" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8" stroke-linejoin="round"/>';

      case 'settings':
        return '<circle cx="12" cy="12" r="8.8" fill="' + bg + '" stroke="' + a + '" stroke-width="1.6" stroke-dasharray="3.2 2.1"/>' +
               '<circle cx="12" cy="12" r="3.4" fill="rgba(56,189,248,0.28)" stroke="' + b + '" stroke-width="1.8"/>';

      case 'zap':
        return '<polygon points="13.2,2.5 4.8,13.5 11.5,13.5 10.6,21.5 19.2,10.2 12.5,10.2" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8" stroke-linejoin="round"/>';

      case 'calculator':
        return '<rect x="5" y="3" width="14" height="18" rx="2.6" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8"/>' +
               '<rect x="7.8" y="5.8" width="8.4" height="3.2" rx="1" fill="rgba(56,189,248,0.35)" stroke="' + b + '" stroke-width="1.4"/>' +
               '<circle cx="8.8" cy="12.6" r="1.1" fill="' + hi + '"/><circle cx="12" cy="12.6" r="1.1" fill="' + hi + '"/><circle cx="15.2" cy="12.6" r="1.1" fill="#fbbf24"/>' +
               '<circle cx="8.8" cy="16.4" r="1.1" fill="' + hi + '"/><circle cx="12" cy="16.4" r="1.1" fill="' + hi + '"/><circle cx="15.2" cy="16.4" r="1.1" fill="' + b + '"/>';

      case 'calendar':
      case 'calendar-check':
      case 'calendar-clock':
        return '<rect x="3.2" y="4.8" width="17.6" height="15.8" rx="2.8" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8"/>' +
               '<path d="M3.5 9.5h17M8 3v3.2M16 3v3.2" stroke="' + b + '" stroke-width="1.8" stroke-linecap="round"/>' +
               (type === 'calendar-check'
                 ? '<path d="M8.8 14.6l2.1 2.1 4.2-4.2" fill="none" stroke="' + hi + '" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>'
                 : '<circle cx="12" cy="14.8" r="2.6" fill="none" stroke="' + hi + '" stroke-width="1.6"/>');

      case 'scale':
        return '<path d="M12 4v16M7.5 20h9M4.5 8h15" stroke="' + a + '" stroke-width="1.8" stroke-linecap="round"/>' +
               '<path d="M4.5 8l-2.5 5.5h5L4.5 8zM19.5 8l-2.5 5.5h5L19.5 8z" fill="' + bg + '" stroke="' + b + '" stroke-width="1.6" stroke-linejoin="round"/>';

      case 'award':
      case 'trophy':
        return '<circle cx="12" cy="9.2" r="5.8" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8"/>' +
               '<path d="M8.5 14.2L7 21l5-2.6L17 21l-1.5-6.8" fill="rgba(56,189,248,0.2)" stroke="' + b + '" stroke-width="1.7" stroke-linejoin="round"/>' +
               '<circle cx="12" cy="9.2" r="2" fill="#fbbf24"/>';

      case 'package':
      case 'layers':
        return '<polygon points="12,3 20.5,7.8 20.5,16.2 12,21 3.5,16.2 3.5,7.8" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8" stroke-linejoin="round"/>' +
               '<path d="M3.8 8l8.2 4.6L20.2 8M12 12.6V21" stroke="' + b + '" stroke-width="1.6" stroke-linecap="round"/>';

      case 'pie-chart':
        return '<path d="M12 3a9 9 0 1 0 9 9h-9V3z" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8" stroke-linejoin="round"/>' +
               '<path d="M14.2 3.3A8.8 8.8 0 0 1 20.7 9.8h-6.5V3.3z" fill="rgba(245,158,11,0.35)" stroke="#f59e0b" stroke-width="1.7" stroke-linejoin="round"/>';

      case 'sliders':
        return '<path d="M4 6.5h16M4 12h16M4 17.5h16" stroke="' + a + '" stroke-width="1.8" stroke-linecap="round"/>' +
               '<circle cx="9" cy="6.5" r="2.2" fill="#0d1526" stroke="' + b + '" stroke-width="1.8"/>' +
               '<circle cx="15.5" cy="12" r="2.2" fill="#0d1526" stroke="#fbbf24" stroke-width="1.8"/>' +
               '<circle cx="10.5" cy="17.5" r="2.2" fill="#0d1526" stroke="' + a + '" stroke-width="1.8"/>';

      case 'tag':
        return '<path d="M4 11.8V5.6A1.6 1.6 0 0 1 5.6 4h6.2l8.2 8.2-6.2 6.2L4 11.8z" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8" stroke-linejoin="round"/>' +
               '<circle cx="8.2" cy="8.2" r="1.4" fill="#fbbf24"/>';

      case 'check':
      case 'check-circle':
        return '<circle cx="12" cy="12" r="9.2" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8"/>' +
               '<path d="M8.2 12.4l2.5 2.5 5.2-5.2" fill="none" stroke="' + hi + '" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>';

      case 'clock':
      case 'timer':
        return '<circle cx="12" cy="12.5" r="8.5" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8"/>' +
               '<path d="M12 7.8v4.8l3.2 1.8M9.5 2.8h5" stroke="' + b + '" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>';

      case 'star':
        return '<polygon points="12,3 14.9,8.8 21.2,9.7 16.6,14.2 17.7,20.5 12,17.5 6.3,20.5 7.4,14.2 2.8,9.7 9.1,8.8" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8" stroke-linejoin="round"/>';

      case 'flame':
        return '<path d="M12.4 2.8s4.8 3.8 4.8 8.7a5.2 5.2 0 1 1-10.4 0c0-2.6 1.6-4.7 1.6-4.7s.8 1.9 2.2 1.9c1.2 0 1.8-2.2 1.8-5.9z" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8" stroke-linejoin="round"/>';

      case 'sparkles':
        return '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" fill="' + bg + '" stroke="' + a + '" stroke-width="1.7" stroke-linejoin="round"/>' +
               '<circle cx="18.5" cy="5.5" r="1.5" fill="#fbbf24"/><circle cx="6" cy="18.5" r="1.4" fill="' + b + '"/>';

      case 'git-branch':
        return '<circle cx="6.5" cy="6" r="2.4" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8"/>' +
               '<circle cx="17.5" cy="7.5" r="2.4" fill="rgba(56,189,248,0.28)" stroke="' + b + '" stroke-width="1.8"/>' +
               '<circle cx="6.5" cy="18" r="2.4" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8"/>' +
               '<path d="M6.5 8.4v7.2M17.5 9.9c0 3.2-3 4.6-11 4.6" fill="none" stroke="' + b + '" stroke-width="1.8" stroke-linecap="round"/>';

      case 'compass':
        return '<circle cx="12" cy="12" r="9.2" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8"/>' +
               '<polygon points="15.5,8.5 13.4,13.4 8.5,15.5 10.6,10.6" fill="rgba(245,158,11,0.35)" stroke="' + b + '" stroke-width="1.7" stroke-linejoin="round"/>';

      case 'globe':
        return '<circle cx="12" cy="12" r="9.2" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8"/>' +
               '<ellipse cx="12" cy="12" rx="4.2" ry="9" fill="none" stroke="' + b + '" stroke-width="1.5"/>' +
               '<path d="M3.2 12h17.6M5 7.5h14M5 16.5h14" stroke="' + a + '" stroke-width="1.4"/>';

      case 'command':
        return '<path d="M18 3a3 3 0 0 0-3 3v12a3 3 0 0 0 3 3 3 3 0 0 0 3-3 3 3 0 0 0-3-3H6a3 3 0 0 0-3 3 3 3 0 0 0 3 3 3 3 0 0 0 3-3V6a3 3 0 0 0-3-3 3 3 0 0 0-3 3 3 3 0 0 0 3 3h12a3 3 0 0 0 3-3 3 3 0 0 0-3-3z" fill="none" stroke="' + a + '" stroke-width="1.8"/>';

      case 'upload':
        return '<path d="M4.5 16v2.2A2.3 2.3 0 0 0 6.8 20.5h10.4a2.3 2.3 0 0 0 2.3-2.3V16" fill="none" stroke="' + b + '" stroke-width="1.8" stroke-linecap="round"/>' +
               '<path d="M12 15V4.5M8 8.2L12 4l4 4.2" fill="none" stroke="' + a + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>';

      case 'download':
        return '<path d="M4.5 16v2.2A2.3 2.3 0 0 0 6.8 20.5h10.4a2.3 2.3 0 0 0 2.3-2.3V16" fill="none" stroke="' + b + '" stroke-width="1.8" stroke-linecap="round"/>' +
               '<path d="M12 4.5V15M8 11.2L12 15.5l4-4.3" fill="none" stroke="' + a + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>';

      case 'minimize':
        return '<path d="M4 14h6v6M20 10h-6V4M14 10l6.5-6.5M10 14l-6.5 6.5" fill="none" stroke="' + a + '" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>';

      case 'smartphone':
        return '<rect x="6.5" y="2.8" width="11" height="18.4" rx="2.6" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8"/>' +
               '<path d="M10.2 5.5h3.6M11.5 18.2h1" stroke="' + b + '" stroke-width="1.8" stroke-linecap="round"/>';

      case 'users':
        return '<circle cx="9.2" cy="8.2" r="3.4" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8"/>' +
               '<path d="M3.5 19.2c0-3 2.5-5 5.7-5s5.7 2 5.7 5" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8" stroke-linecap="round"/>' +
               '<circle cx="16.4" cy="9" r="2.6" fill="rgba(56,189,248,0.22)" stroke="' + b + '" stroke-width="1.6"/>' +
               '<path d="M16.2 14.5c2.4.4 4.3 2 4.3 4.5" fill="none" stroke="' + b + '" stroke-width="1.6" stroke-linecap="round"/>';

      case 'sun-moon':
        return '<circle cx="12" cy="12" r="5" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8"/>' +
               '<path d="M12 2.5v2M12 19.5v2M4.5 12h-2M21.5 12h-2M5.4 5.4l1.4 1.4M17.2 17.2l1.4 1.4M18.6 5.4l-1.4 1.4M6.8 17.2l-1.4 1.4" stroke="' + b + '" stroke-width="1.7" stroke-linecap="round"/>';

      case 'help-circle':
        return '<circle cx="12" cy="12" r="9.2" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8"/>' +
               '<path d="M9.4 9.2a2.7 2.7 0 0 1 5.2.9c0 1.8-2.6 2.3-2.6 4" fill="none" stroke="' + hi + '" stroke-width="1.8" stroke-linecap="round"/>' +
               '<circle cx="12" cy="17.2" r="1.1" fill="#fbbf24"/>';

      case 'message-square':
        return '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v9A2.5 2.5 0 0 1 17.5 17H9.2L4.5 20.8V14.5A2.5 2.5 0 0 1 4 14.5v-9z" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8" stroke-linejoin="round"/>' +
               '<path d="M8.5 8.8h7M8.5 12.2h4.8" stroke="' + b + '" stroke-width="1.8" stroke-linecap="round"/>';

      case 'log-out':
        return '<path d="M10 4H6.2A2.2 2.2 0 0 0 4 6.2v11.6A2.2 2.2 0 0 0 6.2 20H10" fill="none" stroke="' + b + '" stroke-width="1.9" stroke-linecap="round"/>' +
               '<path d="M9 12h11M16.2 8.2L20 12l-3.8 3.8" fill="none" stroke="' + a + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>';

      case 'chevron-right':
        return '<path d="M9 6.5l5.5 5.5L9 17.5" fill="none" stroke="' + a + '" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>';

      case 'chevrons-up-down':
        return '<path d="M8 9l4-4 4 4M8 15l4 4 4-4" fill="none" stroke="' + a + '" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>';

      case 'arrow-up-right':
        return '<circle cx="12" cy="12" r="9.2" fill="' + bg + '" stroke="' + a + '" stroke-width="1.6"/>' +
               '<path d="M8.8 15.2l6.4-6.4M10 8.5h5.5V14" fill="none" stroke="' + hi + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>';

      case 'arrow-down-left':
        return '<circle cx="12" cy="12" r="9.2" fill="' + bg + '" stroke="' + a + '" stroke-width="1.6"/>' +
               '<path d="M15.2 8.8l-6.4 6.4M14 15.5H8.5V10" fill="none" stroke="' + hi + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>';

      case 'alert-triangle':
        return '<path d="M12 3.5L21 19.2H3L12 3.5z" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8" stroke-linejoin="round"/>' +
               '<path d="M12 9.5v4.5" stroke="' + hi + '" stroke-width="2" stroke-linecap="round"/>' +
               '<circle cx="12" cy="16.8" r="1.1" fill="#f43f5e"/>';

      case 'map':
        return '<polygon points="3,6 9,3.5 15,6 21,3.5 21,18 15,20.5 9,18 3,20.5" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8" stroke-linejoin="round"/>' +
               '<path d="M9 3.5V18M15 6v14.5" stroke="' + b + '" stroke-width="1.6"/>';

      case 'hotel':
        return '<rect x="3.5" y="4" width="17" height="16" rx="2.2" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8"/>' +
               '<path d="M7.5 8.5h2.5M14 8.5h2.5M7.5 12.5h2.5M14 12.5h2.5M10 20v-4h4v4" stroke="' + b + '" stroke-width="1.7" stroke-linecap="round"/>';

      case 'lightbulb':
        return '<path d="M9 17.5h6M10 20.5h4M12 3a6 6 0 0 0-3.5 10.9c.7.6 1 1.3 1 2.1h5c0-.8.3-1.5 1-2.1A6 6 0 0 0 12 3z" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8" stroke-linejoin="round"/>';

      case 'luggage':
        return '<rect x="6" y="6.5" width="12" height="13.5" rx="2.6" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8"/>' +
               '<path d="M9.5 6.5V4.2A1.2 1.2 0 0 1 10.7 3h2.6a1.2 1.2 0 0 1 1.2 1.2v2.3M10 10.5v6M14 10.5v6" stroke="' + b + '" stroke-width="1.7" stroke-linecap="round"/>';

      case 'coffee':
        return '<path d="M4.5 9h12v5.5a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5V9z" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8"/>' +
               '<path d="M16.5 10.2h1.8a2.2 2.2 0 0 1 0 4.4h-1.8M8 4.2c0 1.4 1.2 1.8 1.2 3M12.2 4.2c0 1.4 1.2 1.8 1.2 3" fill="none" stroke="' + b + '" stroke-width="1.6" stroke-linecap="round"/>';

      case 'cpu':
        return '<rect x="6" y="6" width="12" height="12" rx="2.4" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8"/>' +
               '<rect x="9.5" y="9.5" width="5" height="5" rx="1" fill="rgba(56,189,248,0.4)" stroke="' + b + '" stroke-width="1.5"/>' +
               '<path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3" stroke="' + a + '" stroke-width="1.7" stroke-linecap="round"/>';

      case 'code':
        return '<rect x="2.8" y="4.2" width="18.4" height="15.6" rx="3" fill="' + bg + '" stroke="' + a + '" stroke-width="1.7"/>' +
               '<path d="M9.2 9.5L6.5 12l2.7 2.5M14.8 9.5l2.7 2.5-2.7 2.5M12.8 8.5l-1.6 7" fill="none" stroke="' + b + '" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>';

      case 'atom':
        return '<circle cx="12" cy="12" r="2" fill="#fbbf24"/>' +
               '<ellipse cx="12" cy="12" rx="9" ry="3.8" transform="rotate(35 12 12)" fill="none" stroke="' + a + '" stroke-width="1.6"/>' +
               '<ellipse cx="12" cy="12" rx="9" ry="3.8" transform="rotate(-35 12 12)" fill="none" stroke="' + b + '" stroke-width="1.6"/>';

      case 'brain':
        return '<path d="M9.5 4.2A3.3 3.3 0 0 0 6.2 7.5a3 3 0 0 0-2.2 3c0 1.2.6 2.2 1.5 2.7a3.3 3.3 0 0 0 2 5.8h4V4.2h-2z" fill="' + bg + '" stroke="' + a + '" stroke-width="1.7"/>' +
               '<path d="M14.5 4.2a3.3 3.3 0 0 1 3.3 3.3 3 3 0 0 1 2.2 3c0 1.2-.6 2.2-1.5 2.7a3.3 3.3 0 0 1-2 5.8h-4V4.2h2z" fill="rgba(56,189,248,0.2)" stroke="' + b + '" stroke-width="1.7"/>';

      case 'bot':
        return '<rect x="4.5" y="7" width="15" height="12" rx="3.4" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8"/>' +
               '<path d="M12 3.5V7M9.2 12.2h.01M14.8 12.2h.01" stroke="' + hi + '" stroke-width="2.2" stroke-linecap="round"/>' +
               '<path d="M9.5 15.8h5" stroke="' + b + '" stroke-width="1.7" stroke-linecap="round"/>';

      case 'scan':
        return '<path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5A1.5 1.5 0 0 1 18.5 20H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16" fill="none" stroke="' + a + '" stroke-width="1.9" stroke-linecap="round"/>' +
               '<line x1="6" y1="12" x2="18" y2="12" stroke="#10b981" stroke-width="2" stroke-linecap="round"/>';

      case 'dice':
        return '<rect x="3.8" y="3.8" width="16.4" height="16.4" rx="3.5" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8"/>' +
               '<circle cx="8.5" cy="8.5" r="1.2" fill="#fbbf24"/><circle cx="15.5" cy="8.5" r="1.2" fill="' + hi + '"/>' +
               '<circle cx="12" cy="12" r="1.3" fill="' + b + '"/><circle cx="8.5" cy="15.5" r="1.2" fill="' + hi + '"/><circle cx="15.5" cy="15.5" r="1.2" fill="#fbbf24"/>';

      default:
        return '<circle cx="12" cy="12" r="8.5" fill="' + bg + '" stroke="' + a + '" stroke-width="1.8"/>' +
               '<circle cx="12" cy="12" r="2.8" fill="' + b + '"/>';
    }
  }

  /* Semantic tone + GPU kinetic choreography for every icon */
  var META = {
    'brand':            { tone: 'teal',    anim: 'spark' },
    'dashboard':        { tone: 'teal',    anim: 'float' },
    'transactions':     { tone: 'cyan',    anim: 'flow' },
    'analytics':        { tone: 'indigo',  anim: 'chart' },
    'trending-up':      { tone: 'emerald', anim: 'chart' },
    'modules':          { tone: 'violet',  anim: 'grid' },
    'layout-grid':      { tone: 'cyan',    anim: 'grid' },
    'list':             { tone: 'blue',    anim: 'slide' },
    'loans':            { tone: 'amber',   anim: 'float' },
    'handshake':        { tone: 'emerald', anim: 'float' },
    'credit-card':      { tone: 'indigo',  anim: 'float' },
    'wallet':           { tone: 'teal',    anim: 'float' },
    'landmark':         { tone: 'amber',   anim: 'float' },
    'building':         { tone: 'blue',    anim: 'float' },
    'target':           { tone: 'rose',    anim: 'spark' },
    'repeat':           { tone: 'cyan',    anim: 'cycle' },
    'refresh-cw':       { tone: 'cyan',    anim: 'cycle' },
    'file-text':        { tone: 'blue',    anim: 'float' },
    'template':         { tone: 'teal',    anim: 'float' },
    'receipt':          { tone: 'emerald', anim: 'float' },
    'percent':          { tone: 'amber',   anim: 'spark' },
    'file-spreadsheet': { tone: 'violet',  anim: 'float' },
    'briefcase':        { tone: 'indigo',  anim: 'float' },
    'gem':              { tone: 'cyan',    anim: 'spark' },
    'shield':           { tone: 'emerald', anim: 'shield' },
    'shield-check':     { tone: 'emerald', anim: 'shield' },
    'lock':             { tone: 'amber',   anim: 'shield' },
    'coins':            { tone: 'amber',   anim: 'spark' },
    'plane':            { tone: 'sky',     anim: 'fly' },
    'bike':             { tone: 'emerald', anim: 'ride' },
    'book':             { tone: 'violet',  anim: 'float' },
    'search':           { tone: 'cyan',    anim: 'zoom' },
    'bell':             { tone: 'amber',   anim: 'ring' },
    'cloud':            { tone: 'sky',     anim: 'float' },
    'eye':              { tone: 'violet',  anim: 'shield' },
    'mic':              { tone: 'rose',    anim: 'spark' },
    'plus':             { tone: 'teal',    anim: 'spark' },
    'more':             { tone: 'blue',    anim: 'grid' },
    'menu':             { tone: 'teal',    anim: 'slide' },
    'pencil':           { tone: 'amber',   anim: 'slide' },
    'edit':             { tone: 'cyan',    anim: 'slide' },
    'user':             { tone: 'indigo',  anim: 'float' },
    'key':              { tone: 'amber',   anim: 'spark' },
    'scissors':         { tone: 'violet',  anim: 'slide' },
    'trash':            { tone: 'rose',    anim: 'warn' },
    'settings':         { tone: 'blue',    anim: 'gear' },
    'zap':              { tone: 'amber',   anim: 'spark' },
    'calculator':       { tone: 'indigo',  anim: 'float' },
    'calendar':         { tone: 'sky',     anim: 'float' },
    'calendar-check':   { tone: 'emerald', anim: 'float' },
    'calendar-clock':   { tone: 'cyan',    anim: 'float' },
    'scale':            { tone: 'violet',  anim: 'float' },
    'award':            { tone: 'amber',   anim: 'spark' },
    'trophy':           { tone: 'amber',   anim: 'spark' },
    'package':          { tone: 'indigo',  anim: 'float' },
    'pie-chart':        { tone: 'teal',    anim: 'chart' },
    'note':             { tone: 'amber',   anim: 'float' },
    'sliders':          { tone: 'indigo',  anim: 'gear' },
    'tag':              { tone: 'pink',    anim: 'float' },
    'check':            { tone: 'emerald', anim: 'spark' },
    'clock':            { tone: 'amber',   anim: 'float' },
    'star':             { tone: 'amber',   anim: 'spark' },
    'flame':            { tone: 'rose',    anim: 'spark' },
    'sparkles':         { tone: 'violet',  anim: 'spark' },
    'git-branch':       { tone: 'teal',    anim: 'flow' },
    'compass':          { tone: 'emerald', anim: 'gear' },
    'globe':            { tone: 'sky',     anim: 'cycle' },
    'command':          { tone: 'violet',  anim: 'zoom' },
    'upload':           { tone: 'teal',    anim: 'float' },
    'download':         { tone: 'emerald', anim: 'float' },
    'minimize':         { tone: 'pink',    anim: 'zoom' },
    'smartphone':       { tone: 'sky',     anim: 'float' },
    'users':            { tone: 'pink',    anim: 'float' },
    'sun-moon':         { tone: 'amber',   anim: 'gear' },
    'help-circle':      { tone: 'sky',     anim: 'float' },
    'message-square':   { tone: 'emerald', anim: 'float' },
    'log-out':          { tone: 'rose',    anim: 'warn' },
    'chevron-right':    { tone: 'teal',    anim: 'slide' },
    'chevrons-up-down': { tone: 'cyan',    anim: 'slide' },
    'arrow-up-right':   { tone: 'rose',    anim: 'fly' },
    'arrow-down-left':  { tone: 'emerald', anim: 'float' },
    'alert-triangle':   { tone: 'amber',   anim: 'warn' },
    'check-circle':     { tone: 'emerald', anim: 'spark' },
    'map':              { tone: 'teal',    anim: 'float' },
    'hotel':            { tone: 'indigo',  anim: 'float' },
    'lightbulb':        { tone: 'amber',   anim: 'spark' },
    'luggage':          { tone: 'cyan',    anim: 'float' },
    'coffee':           { tone: 'amber',   anim: 'float' },
    'cpu':              { tone: 'violet',  anim: 'grid' },
    'code':             { tone: 'blue',    anim: 'slide' },
    'layers':           { tone: 'emerald', anim: 'float' },
    'atom':             { tone: 'cyan',    anim: 'cycle' },
    'brain':            { tone: 'violet',  anim: 'spark' },
    'bot':              { tone: 'pink',    anim: 'spark' },
    'timer':            { tone: 'cyan',    anim: 'float' },
    'scan':             { tone: 'emerald', anim: 'spark' },
    'dice':             { tone: 'violet',  anim: 'spark' }
  };

  function meta(name) {
    return META[name] || { tone: 'teal', anim: 'float' };
  }

  function svg(name, opts) {
    opts = opts || {};
    var m = meta(name);
    var anim = opts.anim || m.anim;
    var tone = opts.tone || m.tone;
    var size = Number(opts.size) || 18;
    var aria = opts.label ? 'aria-label="' + String(opts.label).replace(/"/g, '&quot;') + '"' : 'aria-hidden="true"';

    if (name === 'brand') {
      var bCls = 'lm-ico lm-ico-color lm-anim-' + anim + (tone ? ' lm-tone-' + tone : '') + (opts.className ? ' ' + opts.className : '');
      return '<svg class="' + bCls + '" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" ' + aria + '>' + BRAND_SVG_BODY + '</svg>';
    }

    if (!META[name]) return '';
    var p = PALETTE[tone] || PALETTE.teal;
    var cls = 'lm-ico lm-ico-color lm-ico-duotone lm-anim-' + anim + (tone ? ' lm-tone-' + tone : '') + (opts.className ? ' ' + opts.className : '');
    return '<svg class="' + cls + '" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" shape-rendering="geometricPrecision" ' + aria + '>' + _shape(name, p) + '</svg>';
  }

  function badge(name, opts) {
    opts = opts || {};
    var m = meta(name);
    var tone = opts.tone || m.tone;
    var anim = opts.anim || m.anim;
    var badgeClass = 'lm-ico-badge lm-tone-' + tone + ' lm-anim-host lm-anim-' + anim + (opts.badgeClass ? ' ' + opts.badgeClass : '');
    var iconHtml = svg(name, opts);
    if (!iconHtml) return '';
    return '<span class="' + badgeClass + '">' + iconHtml + '</span>';
  }

  function hydrate(root) {
    if (typeof document === 'undefined') return 0;
    var scope = root || document;
    var nodes = scope.querySelectorAll('[data-lm-icon]');
    var count = 0;
    nodes.forEach(function (el) {
      var name = el.getAttribute('data-lm-icon');
      if (!name || (name !== 'brand' && !META[name])) return;
      var m = meta(name);
      var tone = el.getAttribute('data-tone') || m.tone;
      var anim = el.getAttribute('data-anim') || m.anim;
      var size = Number(el.getAttribute('data-size')) || 18;
      var html = svg(name, { size: size, tone: tone, anim: anim });
      if (html) {
        el.innerHTML = html;
        if (tone) el.classList.add('lm-tone-' + tone);
        if (anim) el.classList.add('lm-anim-host', 'lm-anim-' + anim);
        el.removeAttribute('data-lm-icon');
        count++;
      }
    });
    return count;
  }

  function list() {
    return Object.keys(META);
  }

  if (typeof window !== 'undefined') {
    window.LM_Icons = {
      svg: svg,
      badge: badge,
      hydrate: hydrate,
      meta: meta,
      list: list
    };
    if (typeof document !== 'undefined') {
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () {
          hydrate(document);
        });
      } else {
        hydrate(document);
      }
    }
  }
})();
