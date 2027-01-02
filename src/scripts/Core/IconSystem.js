/**
 * LedgerMate – Enterprise 3D Glossy Clay / Fluent Sticker Icon System
 * Renders solid, multi-layered 3D clay sticker vector icons with top-left
 * specular gloss highlights, warm tactile depth, and zero neon wireframes.
 * Exposes: window.LM_Icons = { svg, badge, hydrate, meta, list }
 */
(function () {
  'use strict';

  var BRAND_SVG_BODY =
    '<defs>' +
      '<linearGradient id="lmBrandGrad" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">' +
        '<stop offset="0%" stop-color="#0B3B8C"/>' +
        '<stop offset="100%" stop-color="#0F5CE8"/>' +
      '</linearGradient>' +
    '</defs>' +
    '<rect x="2" y="2" width="20" height="20" rx="6" fill="url(#lmBrandGrad)"/>' +
    '<rect x="5.5" y="13.5" width="3" height="5" rx="1" fill="#22D3EE"/>' +
    '<rect x="10.5" y="10.5" width="3" height="8" rx="1" fill="#10B981"/>' +
    '<rect x="15.5" y="7.5" width="3" height="11" rx="1" fill="#93C5FD"/>' +
    '<path d="M5 12c3.5-.4 7.5-2.2 11.4-5.5l-1.4-.9 4.5-1.3-1.3 4.4-1.2-.8C13 11.4 8.8 13.2 5 13.2z" fill="#ffffff"/>';

  /* 3D Glossy Clay Palettes: top highlight, solid clay midtone, bottom depth, warm partner accent */
  var PALETTE = {
    teal:    { hi: '#5eead4', mid: '#14b8a6', lo: '#0f766e', b1: '#7dd3fc', b2: '#0284c7', rim: '#ccfbf1' },
    cyan:    { hi: '#7dd3fc', mid: '#0ea5e9', lo: '#0369a1', b1: '#6ee7b7', b2: '#059669', rim: '#e0f2fe' },
    sky:     { hi: '#93c5fd', mid: '#3b82f6', lo: '#1d4ed8', b1: '#c4b5fd', b2: '#7c3aed', rim: '#dbeafe' },
    blue:    { hi: '#93c5fd', mid: '#2563eb', lo: '#1e40af', b1: '#7dd3fc', b2: '#0284c7', rim: '#dbeafe' },
    indigo:  { hi: '#a5b4fc', mid: '#6366f1', lo: '#4338ca', b1: '#7dd3fc', b2: '#0284c7', rim: '#e0e7ff' },
    violet:  { hi: '#d8b4fe', mid: '#a855f7', lo: '#6b21a8', b1: '#f9a8d4', b2: '#db2777', rim: '#f3e8ff' },
    emerald: { hi: '#6ee7b7', mid: '#10b981', lo: '#047857', b1: '#fde68a', b2: '#d97706', rim: '#d1fae5' },
    amber:   { hi: '#fde68a', mid: '#f59e0b', lo: '#b45309', b1: '#6ee7b7', b2: '#059669', rim: '#fef3c7' },
    rose:    { hi: '#fda4af', mid: '#f43f5e', lo: '#be123c', b1: '#fde68a', b2: '#d97706', rim: '#ffe4e6' },
    pink:    { hi: '#f9a8d4', mid: '#ec4899', lo: '#be185d', b1: '#c4b5fd', b2: '#7c3aed', rim: '#fce7f3' }
  };

  function _buildDefs(tone, p) {
    var gid = 'lms_' + tone;
    return '<defs>' +
      '<linearGradient id="' + gid + '_a" x1="3" y1="2" x2="21" y2="22" gradientUnits="userSpaceOnUse">' +
        '<stop offset="0%" stop-color="' + p.hi + '"/>' +
        '<stop offset="52%" stop-color="' + p.mid + '"/>' +
        '<stop offset="100%" stop-color="' + p.lo + '"/>' +
      '</linearGradient>' +
      '<linearGradient id="' + gid + '_b" x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse">' +
        '<stop offset="0%" stop-color="' + p.b1 + '"/>' +
        '<stop offset="100%" stop-color="' + p.b2 + '"/>' +
      '</linearGradient>' +
      '<linearGradient id="lms_cream" x1="4" y1="3" x2="20" y2="21" gradientUnits="userSpaceOnUse">' +
        '<stop offset="0%" stop-color="#f8fafc"/>' +
        '<stop offset="55%" stop-color="#cbd5e1"/>' +
        '<stop offset="100%" stop-color="#94a3b8"/>' +
      '</linearGradient>' +
      '<linearGradient id="lms_gold" x1="4" y1="3" x2="20" y2="21" gradientUnits="userSpaceOnUse">' +
        '<stop offset="0%" stop-color="#fef08a"/>' +
        '<stop offset="50%" stop-color="#f59e0b"/>' +
        '<stop offset="100%" stop-color="#b45309"/>' +
      '</linearGradient>' +
      '<linearGradient id="lms_gloss" x1="4" y1="2" x2="18" y2="14" gradientUnits="userSpaceOnUse">' +
        '<stop offset="0%" stop-color="#ffffff" stop-opacity="0.56"/>' +
        '<stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>' +
      '</linearGradient>' +
      '<linearGradient id="lms_slate" x1="4" y1="3" x2="20" y2="21" gradientUnits="userSpaceOnUse">' +
        '<stop offset="0%" stop-color="#475569"/>' +
        '<stop offset="100%" stop-color="#1e293b"/>' +
      '</linearGradient>' +
    '</defs>';
  }

  /* 3D Glossy Clay Sticker Shapes */
  function _shape(type, tone, p) {
    var A = 'url(#lms_' + tone + '_a)';
    var B = 'url(#lms_' + tone + '_b)';
    var C = 'url(#lms_cream)';
    var G = 'url(#lms_gold)';
    var SH = 'url(#lms_gloss)';
    var S = 'url(#lms_slate)';
    var RIM = 'rgba(15,23,42,0.18)';

    switch (type) {
      case 'dashboard':
        return '<rect x="2.5" y="2.5" width="8.5" height="8.5" rx="2.8" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.6"/>' +
               '<rect x="13" y="2.5" width="8.5" height="5.5" rx="2.4" fill="' + B + '" stroke="' + RIM + '" stroke-width="0.6"/>' +
               '<rect x="13" y="9.8" width="8.5" height="11.7" rx="2.8" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.6"/>' +
               '<rect x="2.5" y="13" width="8.5" height="8.5" rx="2.8" fill="' + G + '" stroke="' + RIM + '" stroke-width="0.6"/>' +
               '<rect x="3.4" y="3.3" width="6.5" height="3" rx="1.5" fill="' + SH + '"/>';

      case 'transactions':
        return '<circle cx="12" cy="12" r="9.6" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.8"/>' +
               '<ellipse cx="12" cy="7.2" rx="6.4" ry="3.4" fill="' + SH + '"/>' +
               '<path class="ico-arr-r" d="M7 9.6h8.2l-2.1-2.1" fill="none" stroke="#ffffff" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>' +
               '<path class="ico-arr-l" d="M17 14.4H8.8l2.1 2.1" fill="none" stroke="' + G + '" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>';

      case 'analytics':
        return '<rect x="2.5" y="18.6" width="19" height="2.6" rx="1.3" fill="' + S + '"/>' +
               '<rect x="3.5" y="11.5" width="4.4" height="7.5" rx="1.8" fill="' + B + '" stroke="' + RIM + '" stroke-width="0.5"/>' +
               '<rect x="9.8" y="7.5" width="4.4" height="11.5" rx="1.8" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.5"/>' +
               '<rect x="16.1" y="3.8" width="4.4" height="15.2" rx="1.8" fill="' + G + '" stroke="' + RIM + '" stroke-width="0.5"/>' +
               '<path d="M4.2 8.2l5.2-3.2 4.3 1.5 6.1-3.8" fill="none" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>';

      case 'trending-up':
        return '<rect x="2.5" y="3" width="19" height="18" rx="4.5" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7"/>' +
               '<rect x="3.5" y="3.8" width="17" height="7.5" rx="3.5" fill="' + SH + '"/>' +
               '<path d="M5.5 16l4.8-4.8 3.2 3.2 5-5" fill="none" stroke="#ffffff" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>' +
               '<path d="M14.5 9.2H18.8v4.3" fill="none" stroke="#fde047" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>';

      case 'modules':
      case 'layout-grid':
        return '<rect x="2.8" y="2.8" width="8.2" height="8.2" rx="2.8" fill="' + B + '" stroke="' + RIM + '" stroke-width="0.6"/>' +
               '<rect x="13" y="2.8" width="8.2" height="8.2" rx="2.8" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.6"/>' +
               '<rect x="2.8" y="13" width="8.2" height="8.2" rx="2.8" fill="' + C + '" stroke="' + RIM + '" stroke-width="0.6"/>' +
               '<rect x="13" y="13" width="8.2" height="8.2" rx="2.8" fill="' + G + '" stroke="' + RIM + '" stroke-width="0.6"/>' +
               '<rect x="3.6" y="3.5" width="6" height="2.6" rx="1.2" fill="' + SH + '"/>' +
               '<rect x="13.8" y="3.5" width="6" height="2.6" rx="1.2" fill="' + SH + '"/>';

      case 'list':
        return '<rect x="2.6" y="3" width="18.8" height="18" rx="4.5" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7"/>' +
               '<circle cx="7" cy="8.2" r="1.4" fill="#fde047"/><rect x="10.2" y="7" width="8" height="2.4" rx="1.2" fill="' + C + '"/>' +
               '<circle cx="7" cy="12" r="1.4" fill="#ffffff"/><rect x="10.2" y="10.8" width="8" height="2.4" rx="1.2" fill="' + C + '"/>' +
               '<circle cx="7" cy="15.8" r="1.4" fill="#fde047"/><rect x="10.2" y="14.6" width="6" height="2.4" rx="1.2" fill="' + C + '"/>';

      case 'loans':
        return '<path d="M4 13.5c0 2.1 2.9 3.6 6.4 3.6s6.4-1.5 6.4-3.6v2.8c0 2.1-2.9 3.6-6.4 3.6S4 18.4 4 16.3v-2.8z" fill="' + G + '" stroke="' + RIM + '" stroke-width="0.5"/>' +
               '<path d="M4 9.5c0 2.1 2.9 3.6 6.4 3.6s6.4-1.5 6.4-3.6v3.2c0 2.1-2.9 3.6-6.4 3.6S4 14.8 4 12.7V9.5z" fill="' + G + '" stroke="' + RIM + '" stroke-width="0.5"/>' +
               '<ellipse cx="10.4" cy="9.2" rx="6.4" ry="3.2" fill="#fde047" stroke="#ffffff" stroke-opacity="0.5" stroke-width="0.6"/>' +
               '<circle cx="17.2" cy="15.6" r="4.6" fill="' + B + '" stroke="#ffffff" stroke-width="1"/>' +
               '<path d="M15.4 15.6h3.6M17.2 13.8v3.6" stroke="#ffffff" stroke-width="1.9" stroke-linecap="round"/>';

      case 'handshake':
        return '<circle cx="12" cy="12" r="9.6" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7"/>' +
               '<ellipse cx="12" cy="7" rx="6" ry="3" fill="' + SH + '"/>' +
               '<path d="M6.2 11.4l3.3-3.2c.7-.6 1.7-.7 2.4-.1l.6.5 1.4-1c.8-.6 1.9-.5 2.6.2l1.8 1.9-2.8 4.4-4-2-1.8 1.9-3.5-2.6z" fill="' + C + '"/>' +
               '<path d="M9.5 16.2l2.6 1.6 3.8-3.4" fill="none" stroke="' + G + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>';

      case 'credit-card':
        return '<rect x="2.2" y="4.5" width="19.6" height="15" rx="3.5" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7"/>' +
               '<rect x="2.6" y="4.8" width="18.8" height="5.5" rx="3" fill="' + SH + '"/>' +
               '<rect x="2.2" y="8.4" width="19.6" height="3.2" fill="' + S + '"/>' +
               '<rect x="4.8" y="13.4" width="4.8" height="3.2" rx="1" fill="' + G + '"/>' +
               '<rect x="11.8" y="14.2" width="6.8" height="2" rx="1" fill="' + C + '"/>';

      case 'wallet':
        return '<path d="M5.2 6.2l10.8-2.6c1.1-.3 2.1.5 2.1 1.6v1.2H5.2z" fill="' + B + '"/>' +
               '<rect x="2.5" y="5.8" width="17.8" height="14" rx="3.6" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7"/>' +
               '<rect x="3.4" y="6.6" width="16" height="5.5" rx="2.6" fill="' + SH + '"/>' +
               '<rect x="13.8" y="10.2" width="7.8" height="5.2" rx="2" fill="' + C + '" stroke="rgba(15,23,42,0.18)" stroke-width="0.6"/>' +
               '<circle cx="17" cy="12.8" r="1.4" fill="' + G + '"/>';

      case 'landmark':
        return '<path d="M2.6 9.5L12 3.2l9.4 6.3H2.6z" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7" stroke-linejoin="round"/>' +
               '<rect x="5" y="10" width="2.8" height="7.4" rx="1.2" fill="' + C + '"/>' +
               '<rect x="10.6" y="10" width="2.8" height="7.4" rx="1.2" fill="' + C + '"/>' +
               '<rect x="16.2" y="10" width="2.8" height="7.4" rx="1.2" fill="' + C + '"/>' +
               '<rect x="2.6" y="17.6" width="18.8" height="3.2" rx="1.5" fill="' + G + '" stroke="' + RIM + '" stroke-width="0.5"/>';

      case 'building':
        return '<rect x="3.6" y="3.2" width="11.2" height="17.6" rx="2.4" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7"/>' +
               '<rect x="14.2" y="8.8" width="6.2" height="12" rx="2" fill="' + B + '" stroke="' + RIM + '" stroke-width="0.6"/>' +
               '<rect x="6" y="6" width="2.6" height="2.6" rx="0.7" fill="' + C + '"/><rect x="10" y="6" width="2.6" height="2.6" rx="0.7" fill="' + G + '"/>' +
               '<rect x="6" y="10.4" width="2.6" height="2.6" rx="0.7" fill="' + C + '"/><rect x="10" y="10.4" width="2.6" height="2.6" rx="0.7" fill="' + C + '"/>' +
               '<rect x="7.8" y="15.4" width="3" height="5.4" rx="1" fill="' + S + '"/>';

      case 'target':
        return '<circle cx="12" cy="12" r="9.6" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.8"/>' +
               '<circle cx="12" cy="12" r="6.2" fill="' + C + '"/>' +
               '<circle cx="12" cy="12" r="3.4" fill="' + A + '"/>' +
               '<circle cx="12" cy="12" r="1.4" fill="#fde047"/>';

      case 'repeat':
      case 'refresh-cw':
        return '<circle cx="12" cy="12" r="9.5" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7"/>' +
               '<ellipse cx="12" cy="7" rx="6.2" ry="3.2" fill="' + SH + '"/>' +
               '<path d="M16.5 6.8l2.2 2.2-2.2 2.2" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
               '<path d="M6.8 11.4A5.4 5.4 0 0 1 17.8 9" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round"/>' +
               '<path d="M7.5 17.2L5.3 15l2.2-2.2" fill="none" stroke="' + G + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
               '<path d="M17.2 12.6A5.4 5.4 0 0 1 6.2 15" fill="none" stroke="' + G + '" stroke-width="2" stroke-linecap="round"/>';

      case 'file-text':
      case 'template':
      case 'file-spreadsheet':
      case 'note':
        return '<path d="M5.2 2.8h9.2l4.8 4.8v12.2a2.2 2.2 0 0 1-2.2 2.2H5.2A2.2 2.2 0 0 1 3 19.8V5A2.2 2.2 0 0 1 5.2 2.8z" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7"/>' +
               '<path d="M14.4 2.8v4.8h4.8z" fill="' + B + '"/>' +
               '<rect x="6.5" y="10.2" width="9" height="2.2" rx="1.1" fill="' + C + '"/>' +
               '<rect x="6.5" y="14.2" width="6.5" height="2.2" rx="1.1" fill="' + G + '"/>';

      case 'receipt':
        return '<path d="M4.8 3h14.4v18l-2.4-1.8-2.4 1.8-2.4-1.8-2.4 1.8-2.4-1.8L4.8 21V3z" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7" stroke-linejoin="round"/>' +
               '<rect x="5.6" y="3.8" width="12.8" height="4.8" rx="1.5" fill="' + SH + '"/>' +
               '<rect x="7.6" y="7.5" width="8.8" height="2.1" rx="1" fill="' + C + '"/>' +
               '<rect x="7.6" y="11.4" width="8.8" height="2.1" rx="1" fill="' + C + '"/>' +
               '<rect x="7.6" y="15.1" width="5.4" height="2.1" rx="1" fill="' + G + '"/>';

      case 'percent':
        return '<circle cx="12" cy="12" r="9.6" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.8"/>' +
               '<ellipse cx="12" cy="7" rx="6.2" ry="3.2" fill="' + SH + '"/>' +
               '<line x1="8.2" y1="15.8" x2="15.8" y2="8.2" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round"/>' +
               '<circle cx="8.8" cy="8.8" r="2" fill="' + G + '" stroke="#ffffff" stroke-width="0.6"/>' +
               '<circle cx="15.2" cy="15.2" r="2" fill="' + C + '"/>';

      case 'briefcase':
        return '<path d="M8.4 6.8V5a1.8 1.8 0 0 1 1.8-1.8h3.6A1.8 1.8 0 0 1 15.6 5v1.8" fill="none" stroke="' + B + '" stroke-width="2.2"/>' +
               '<rect x="2.6" y="6.6" width="18.8" height="14" rx="3.4" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7"/>' +
               '<path d="M2.6 11.4h18.8" stroke="rgba(15,23,42,0.28)" stroke-width="1.8"/>' +
               '<rect x="10" y="10" width="4" height="3.6" rx="1.2" fill="' + G + '" stroke="#ffffff" stroke-width="0.6"/>';

      case 'gem':
        return '<polygon points="6.2,3.8 17.8,3.8 21.4,9.8 12,20.8 2.6,9.8" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7" stroke-linejoin="round"/>' +
               '<polygon points="6.2,3.8 17.8,3.8 14.5,9.8 9.5,9.8" fill="' + SH + '"/>' +
               '<polygon points="9.5,9.8 14.5,9.8 12,20.8" fill="' + B + '" opacity="0.65"/>';

      case 'shield':
      case 'shield-check':
        return '<path d="M12 2.4l8 3.4v5.8c0 5-3.4 9.1-8 10.2-4.6-1.1-8-5.2-8-10.2V5.8L12 2.4z" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.8" stroke-linejoin="round"/>' +
               '<path d="M5 6.4L12 3.4l7 3v4.2c-4.5 1-9.5 1-14 0V6.4z" fill="' + SH + '"/>' +
               '<path d="M8.5 12.2l2.4 2.4 4.8-4.8" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>';

      case 'lock':
        return '<path d="M7.8 10.5V7.6a4.2 4.2 0 0 1 8.4 0v2.9" fill="none" stroke="' + C + '" stroke-width="2.4" stroke-linecap="round"/>' +
               '<rect x="4.2" y="10" width="15.6" height="11" rx="3.2" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7"/>' +
               '<rect x="5.2" y="10.8" width="13.6" height="4" rx="2" fill="' + SH + '"/>' +
               '<circle cx="12" cy="15.2" r="2" fill="' + G + '"/>';

      case 'coins':
        return '<ellipse cx="9.6" cy="15.4" rx="6" ry="2.8" fill="' + G + '" stroke="' + RIM + '" stroke-width="0.5"/>' +
               '<ellipse cx="9.6" cy="12.2" rx="6" ry="2.8" fill="' + G + '" stroke="' + RIM + '" stroke-width="0.5"/>' +
               '<ellipse cx="9.6" cy="9" rx="6" ry="2.8" fill="#fef08a" stroke="#ffffff" stroke-width="0.6"/>' +
               '<circle cx="16.4" cy="15" r="4.6" fill="' + B + '" stroke="#ffffff" stroke-width="0.9"/>' +
               '<text x="16.4" y="17.1" text-anchor="middle" font-size="6.4" font-weight="800" fill="#ffffff">₹</text>';

      case 'plane':
        return '<circle cx="12" cy="12" r="9.6" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7"/>' +
               '<ellipse cx="12" cy="7" rx="6" ry="3" fill="' + SH + '"/>' +
               '<path d="M18.4 7.2l-5.6 2.2-4.4-3.6-1.3 1 3.3 3.7-3.1 1.3-1.6-.8-.9.9 2.3 1.9.8 2.6 1.1-.6.6-2 3.8-1.5 1.9 4.4 1.2-.8-.5-5.1 2.4-3.6z" fill="' + C + '"/>';

      case 'bike':
        return '<circle cx="6.2" cy="16.2" r="3.6" fill="' + S + '" stroke="' + C + '" stroke-width="1.2"/>' +
               '<circle cx="17.8" cy="16.2" r="3.6" fill="' + S + '" stroke="' + C + '" stroke-width="1.2"/>' +
               '<path d="M6.2 16.2l4.2-6.8h4.2l3.2 6.8M10.4 9.4L8.6 6.8H6.8M14 9.4l1.5-2.6h2.2" fill="none" stroke="' + A + '" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>';

      case 'book':
        return '<path d="M3 5.4A2.6 2.6 0 0 1 5.6 2.8h5.9v17.4H5.6A2.6 2.6 0 0 0 3 22V5.4z" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.6"/>' +
               '<path d="M21 5.4a2.6 2.6 0 0 0-2.6-2.6h-5.9v17.4h5.9A2.6 2.6 0 0 1 21 22V5.4z" fill="' + B + '" stroke="' + RIM + '" stroke-width="0.6"/>' +
               '<rect x="5" y="7" width="4.2" height="1.8" rx="0.9" fill="' + C + '"/>' +
               '<rect x="14.8" y="7" width="4.2" height="1.8" rx="0.9" fill="' + C + '"/>';

      case 'search':
        return '<path d="M15.6 15.6l5 5" stroke="' + B + '" stroke-width="3.2" stroke-linecap="round"/>' +
               '<circle cx="10.8" cy="10.8" r="7.2" fill="' + A + '" stroke="' + C + '" stroke-width="1.3"/>' +
               '<ellipse cx="9.6" cy="8.4" rx="3.8" ry="2.1" transform="rotate(-25 9.6 8.4)" fill="' + SH + '"/>';

      case 'bell':
        return '<path d="M18.2 9a6.2 6.2 0 0 0-12.4 0c0 6-2.8 7.8-2.8 7.8h18S18.2 15 18.2 9z" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7" stroke-linejoin="round"/>' +
               '<circle cx="12" cy="19.5" r="2.2" fill="' + G + '"/>' +
               '<circle cx="17.8" cy="5.8" r="2.6" fill="#f43f5e" stroke="#ffffff" stroke-width="0.8"/>';

      case 'cloud':
        return '<path d="M6.8 18.6h10.8a4.3 4.3 0 0 0 .8-8.5 5.9 5.9 0 0 0-11.3-1.4A4.4 4.4 0 0 0 6.8 18.6z" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.8"/>' +
               '<ellipse cx="11.5" cy="9.2" rx="4.8" ry="2.2" fill="' + SH + '"/>' +
               '<path d="M9.4 13.8l2 2 3.8-3.8" fill="none" stroke="#ffffff" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>';

      case 'eye':
        return '<path d="M2.2 12s3.8-6.6 9.8-6.6S21.8 12 21.8 12s-3.8 6.6-9.8 6.6S2.2 12 2.2 12z" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7"/>' +
               '<circle cx="12" cy="12" r="4.2" fill="' + C + '"/>' +
               '<circle cx="12" cy="12" r="2.1" fill="' + S + '"/>' +
               '<circle cx="13" cy="11" r="0.8" fill="#ffffff"/>';

      case 'mic':
        return '<rect x="8.2" y="2.6" width="7.6" height="12" rx="3.8" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7"/>' +
               '<rect x="9.4" y="3.6" width="3" height="6" rx="1.5" fill="' + SH + '"/>' +
               '<path d="M5.4 11.4a6.6 6.6 0 0 0 13.2 0M12 18v3.2M8.8 21.2h6.4" fill="none" stroke="' + C + '" stroke-width="2.1" stroke-linecap="round"/>';

      case 'plus':
        return '<circle cx="12" cy="12" r="9.6" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.8"/>' +
               '<ellipse cx="12" cy="7" rx="6" ry="3" fill="' + SH + '"/>' +
               '<path d="M12 7.2v9.6M7.2 12h9.6" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round"/>';

      case 'more':
        return '<rect x="2.2" y="6.8" width="19.6" height="10.4" rx="5.2" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7"/>' +
               '<circle cx="6.8" cy="12" r="1.8" fill="#ffffff"/>' +
               '<circle cx="12" cy="12" r="1.8" fill="#fde047"/>' +
               '<circle cx="17.2" cy="12" r="1.8" fill="#ffffff"/>';

      case 'menu':
        return '<rect class="ico-m1" x="2.8" y="4.2" width="18.4" height="4.2" rx="2.1" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.6"/>' +
               '<rect class="ico-m2" x="2.8" y="10" width="18.4" height="4.2" rx="2.1" fill="' + B + '" stroke="' + RIM + '" stroke-width="0.6"/>' +
               '<rect class="ico-m3" x="2.8" y="15.8" width="13.5" height="4.2" rx="2.1" fill="' + G + '" stroke="' + RIM + '" stroke-width="0.6"/>';

      case 'edit':
      case 'pencil':
        return '<path d="M15.4 3.4l5.2 5.2L9.2 20H4v-5.2L15.4 3.4z" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7" stroke-linejoin="round"/>' +
               '<path d="M13.2 5.6l5.2 5.2" stroke="' + G + '" stroke-width="2.6"/>' +
               '<path d="M4 16.5L7.5 20H4v-3.5z" fill="' + C + '"/>';

      case 'user':
        return '<circle cx="12" cy="12" r="9.6" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7"/>' +
               '<ellipse cx="12" cy="6.6" rx="5.8" ry="2.8" fill="' + SH + '"/>' +
               '<circle cx="12" cy="9.1" r="3.1" fill="' + C + '"/>' +
               '<path d="M6.4 18.6c0-3 2.5-4.8 5.6-4.8s5.6 1.8 5.6 4.8" fill="' + C + '" stroke-linecap="round"/>';

      case 'key':
        return '<circle cx="8.2" cy="14.2" r="4.8" fill="' + G + '" stroke="' + RIM + '" stroke-width="0.8"/>' +
               '<circle cx="8.2" cy="14.2" r="1.7" fill="' + S + '"/>' +
               '<path d="M11.6 10.8L19.6 3.8M16.2 6.8l2.5 2.5M18.6 4.6l2.2 2.2" stroke="' + G + '" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>';

      case 'scissors':
        return '<circle cx="6.5" cy="7" r="3.2" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7"/>' +
               '<circle cx="6.5" cy="17" r="3.2" fill="' + B + '" stroke="' + RIM + '" stroke-width="0.7"/>' +
               '<path d="M8.8 8.4L20.5 17.6M8.8 15.6L20.5 6.4" stroke="' + C + '" stroke-width="2.3" stroke-linecap="round"/>';

      case 'trash':
        return '<rect x="8.5" y="3" width="7" height="2.6" rx="1.2" fill="' + B + '"/>' +
               '<rect x="4" y="5.2" width="16" height="3" rx="1.4" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.6"/>' +
               '<path d="M6 8.2l1.2 11.4A2.2 2.2 0 0 0 9.4 21.5h5.2a2.2 2.2 0 0 0 2.2-1.9L18 8.2H6z" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7"/>' +
               '<path d="M10 11.2v6.6M14 11.2v6.6" stroke="' + C + '" stroke-width="1.8" stroke-linecap="round"/>';

      case 'settings':
        return '<circle cx="12" cy="12" r="9.4" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.8"/>' +
               '<ellipse cx="12" cy="6.8" rx="5.8" ry="2.8" fill="' + SH + '"/>' +
               '<circle cx="12" cy="12" r="4.4" fill="' + C + '"/>' +
               '<circle cx="12" cy="12" r="2" fill="' + B + '"/>';

      case 'zap':
        return '<polygon points="13.5,2.2 4.5,13.6 11.4,13.6 10.4,21.8 19.6,10.2 12.6,10.2" fill="' + G + '" stroke="' + RIM + '" stroke-width="0.8" stroke-linejoin="round"/>';

      case 'calculator':
        return '<rect x="4.6" y="2.6" width="14.8" height="18.8" rx="3.4" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7"/>' +
               '<rect x="7" y="5.2" width="10" height="4" rx="1.3" fill="' + C + '"/>' +
               '<circle cx="8.6" cy="12.6" r="1.4" fill="' + C + '"/><circle cx="12" cy="12.6" r="1.4" fill="' + C + '"/><circle cx="15.4" cy="12.6" r="1.4" fill="' + G + '"/>' +
               '<circle cx="8.6" cy="16.8" r="1.4" fill="' + C + '"/><circle cx="12" cy="16.8" r="1.4" fill="' + C + '"/><circle cx="15.4" cy="16.8" r="1.4" fill="' + B + '"/>';

      case 'calendar':
      case 'calendar-check':
      case 'calendar-clock':
        return '<rect x="2.8" y="4.5" width="18.4" height="16.6" rx="3.6" fill="' + C + '" stroke="rgba(15,23,42,0.12)" stroke-width="0.6"/>' +
               '<path d="M2.8 8.1a3.6 3.6 0 0 1 3.6-3.6h11.2a3.6 3.6 0 0 1 3.6 3.6V10H2.8V8.1z" fill="' + A + '"/>' +
               '<rect x="7" y="2.5" width="2.4" height="4" rx="1.2" fill="' + B + '"/>' +
               '<rect x="14.6" y="2.5" width="2.4" height="4" rx="1.2" fill="' + B + '"/>' +
               (type === 'calendar-check'
                 ? '<path d="M8.6 15.2l2.2 2.2 4.6-4.6" fill="none" stroke="' + A + '" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>'
                 : '<circle cx="12" cy="15.2" r="2.8" fill="' + G + '"/>');

      case 'scale':
        return '<circle cx="12" cy="12" r="9.6" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7"/>' +
               '<path d="M12 6.2v12M8.2 18.2h7.6M5.8 9.2h12.4" stroke="' + C + '" stroke-width="2" stroke-linecap="round"/>' +
               '<path d="M5.8 9.2L3.6 14h4.4L5.8 9.2zM18.2 9.2L16 14h4.4l-2.2-4.8z" fill="' + G + '"/>';

      case 'award':
      case 'trophy':
        return '<path d="M8.2 13.8L6.5 21.5l5.5-2.8 5.5 2.8-1.7-7.7" fill="' + B + '" stroke="' + RIM + '" stroke-width="0.6" stroke-linejoin="round"/>' +
               '<circle cx="12" cy="9.2" r="6.4" fill="' + G + '" stroke="#ffffff" stroke-width="0.8"/>' +
               '<circle cx="12" cy="9.2" r="3" fill="' + C + '"/>';

      case 'package':
      case 'layers':
        return '<polygon points="12,2.6 20.8,7.6 20.8,16.4 12,21.4 3.2,16.4 3.2,7.6" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7" stroke-linejoin="round"/>' +
               '<polygon points="12,2.6 20.8,7.6 12,12.6 3.2,7.6" fill="' + SH + '"/>' +
               '<path d="M3.6 7.8l8.4 4.8 8.4-4.8M12 12.6v8.6" stroke="#ffffff" stroke-opacity="0.7" stroke-width="1.6"/>';

      case 'pie-chart':
        return '<circle cx="12" cy="12" r="9.4" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7"/>' +
               '<path d="M12 2.6A9.4 9.4 0 0 1 21.4 12H12V2.6z" fill="' + G + '" stroke="#ffffff" stroke-width="0.8" stroke-linejoin="round"/>' +
               '<ellipse cx="10" cy="7.5" rx="4.2" ry="2" fill="' + SH + '"/>';

      case 'sliders':
        return '<rect x="2.6" y="3" width="18.8" height="18" rx="4.5" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7"/>' +
               '<path d="M6 8h12M6 12h12M6 16h12" stroke="#ffffff" stroke-opacity="0.75" stroke-width="1.8" stroke-linecap="round"/>' +
               '<circle cx="9.5" cy="8" r="2.2" fill="' + G + '" stroke="#ffffff" stroke-width="0.6"/>' +
               '<circle cx="15" cy="12" r="2.2" fill="' + C + '"/>' +
               '<circle cx="10.5" cy="16" r="2.2" fill="' + B + '" stroke="#ffffff" stroke-width="0.6"/>';

      case 'tag':
        return '<path d="M3.6 11.8V5.6a2 2 0 0 1 2-2h6.2l8.6 8.6-6.2 6.2-10.6-6.6z" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7" stroke-linejoin="round"/>' +
               '<circle cx="8.2" cy="8.2" r="1.8" fill="' + G + '" stroke="#ffffff" stroke-width="0.6"/>';

      case 'check':
      case 'check-circle':
        return '<circle cx="12" cy="12" r="9.6" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.8"/>' +
               '<ellipse cx="12" cy="7" rx="6" ry="3" fill="' + SH + '"/>' +
               '<path d="M7.8 12.4l2.8 2.8 5.6-5.6" fill="none" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>';

      case 'clock':
      case 'timer':
        return '<rect x="9.5" y="2" width="5" height="2" rx="1" fill="' + B + '"/>' +
               '<circle cx="12" cy="13" r="8.6" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.8"/>' +
               '<circle cx="12" cy="13" r="6" fill="' + C + '"/>' +
               '<path d="M12 9.2V13l2.8 1.6" fill="none" stroke="' + S + '" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>';

      case 'star':
        return '<polygon points="12,2.4 15,8.6 21.8,9.6 16.9,14.4 18,21.2 12,18 6,21.2 7.1,14.4 2.2,9.6 9,8.6" fill="' + G + '" stroke="' + RIM + '" stroke-width="0.8" stroke-linejoin="round"/>';

      case 'flame':
        return '<path d="M12.6 2.4s5.6 4.2 5.6 9.8a6.2 6.2 0 1 1-12.4 0c0-3 1.8-5.4 1.8-5.4s1 2.2 2.6 2.2c1.4 0 2.4-2.6 2.4-6.6z" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7" stroke-linejoin="round"/>' +
               '<path d="M12.2 11.2s2.4 1.8 2.4 4.2a2.6 2.6 0 1 1-5.2 0c0-1.6 1.2-3 2.8-4.2z" fill="' + G + '"/>';

      case 'sparkles':
        return '<path d="M12 2.4l2.2 5.8L20 10.4l-5.8 2.2L12 18.4l-2.2-5.8L4 10.4l5.8-2.2L12 2.4z" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7" stroke-linejoin="round"/>' +
               '<circle cx="19" cy="5.2" r="2" fill="' + G + '"/><circle cx="5.4" cy="18.6" r="1.8" fill="' + B + '"/>';

      case 'git-branch':
        return '<circle cx="12" cy="12" r="9.6" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7"/>' +
               '<path d="M7.8 8.2v7.6M16.2 9.4c0 2.8-2.6 4.2-8.4 4.2" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round"/>' +
               '<circle cx="7.8" cy="7.5" r="2" fill="' + G + '"/><circle cx="16.2" cy="8.5" r="2" fill="' + C + '"/><circle cx="7.8" cy="16.8" r="2" fill="' + C + '"/>';

      case 'compass':
        return '<circle cx="12" cy="12" r="9.6" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.8"/>' +
               '<circle cx="12" cy="12" r="6.4" fill="' + C + '"/>' +
               '<polygon points="15.8,8.2 13.6,13.6 8.2,15.8 10.4,10.4" fill="' + A + '"/>' +
               '<circle cx="12" cy="12" r="1.2" fill="' + G + '"/>';

      case 'globe':
        return '<circle cx="12" cy="12" r="9.6" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.8"/>' +
               '<ellipse cx="12" cy="12" rx="4.4" ry="9.2" fill="none" stroke="#ffffff" stroke-opacity="0.75" stroke-width="1.5"/>' +
               '<path d="M3 12h18M4.8 7.6h14.4M4.8 16.4h14.4" stroke="#ffffff" stroke-opacity="0.75" stroke-width="1.4"/>';

      case 'command':
        return '<rect x="2.6" y="2.6" width="18.8" height="18.8" rx="4.8" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7"/>' +
               '<path d="M16 6.2a2 2 0 0 0-2 2v7.6a2 2 0 1 0 2-2H8a2 2 0 1 0 2 2V8.2a2 2 0 1 0-2 2h8a2 2 0 0 0 0-4z" fill="none" stroke="#ffffff" stroke-width="1.8"/>';

      case 'upload':
        return '<circle cx="12" cy="12" r="9.6" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7"/>' +
               '<path d="M12 16V7.5M8.5 10.8L12 7.2l3.5 3.6M7.8 17.4h8.4" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>';

      case 'download':
        return '<circle cx="12" cy="12" r="9.6" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7"/>' +
               '<path d="M12 6.8v8.4M8.5 12l3.5 3.6 3.5-3.6M7.8 17.6h8.4" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>';

      case 'minimize':
        return '<circle cx="12" cy="12" r="9.6" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7"/>' +
               '<path d="M6.2 13.6h4.2v4.2M17.8 10.4h-4.2V6.2M13.6 10.4l4.5-4.5M10.4 13.6l-4.5 4.5" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>';

      case 'smartphone':
        return '<rect x="6" y="2.4" width="12" height="19.2" rx="3.2" fill="' + S + '" stroke="' + RIM + '" stroke-width="0.7"/>' +
               '<rect x="7.5" y="4.2" width="9" height="14" rx="1.6" fill="' + A + '"/>' +
               '<rect x="8.2" y="4.8" width="7.6" height="5" rx="1.2" fill="' + SH + '"/>' +
               '<circle cx="12" cy="19.9" r="1" fill="' + C + '"/>';

      case 'users':
        return '<circle cx="9.2" cy="8.2" r="3.6" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7"/>' +
               '<path d="M3 19.6c0-3.4 2.8-5.6 6.2-5.6s6.2 2.2 6.2 5.6z" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7"/>' +
               '<circle cx="16.4" cy="9.2" r="2.8" fill="' + B + '"/>' +
               '<path d="M16.2 14.6c2.6.4 4.8 2 4.8 4.8h-4.8z" fill="' + B + '"/>';

      case 'share':
        return '<circle cx="12" cy="12" r="9.6" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7"/>' +
               '<path d="M8.8 12l6.4-3.6M8.8 12l6.4 3.6" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round"/>' +
               '<circle cx="7.4" cy="12" r="2.1" fill="' + G + '" stroke="#ffffff" stroke-width="0.6"/>' +
               '<circle cx="16.2" cy="7.8" r="2.1" fill="' + C + '"/>' +
               '<circle cx="16.2" cy="16.2" r="2.1" fill="' + C + '"/>';

      case 'sun-moon':
        return '<circle cx="12" cy="12" r="5.6" fill="' + G + '" stroke="#ffffff" stroke-width="0.8"/>' +
               '<path d="M12 2.2v2.2M12 19.6v2.2M4.4 12H2.2M21.8 12h-2.2M5.4 5.4l1.6 1.6M17 17l1.6 1.6M18.6 5.4L17 7M7 17l-1.6 1.6" stroke="' + G + '" stroke-width="2.1" stroke-linecap="round"/>';

      case 'info':
        return '<circle cx="12" cy="12" r="9.6" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.8"/>' +
               '<ellipse cx="12" cy="7" rx="6" ry="3" fill="' + SH + '"/>' +
               '<circle cx="12" cy="8.2" r="1.35" fill="#ffffff"/>' +
               '<path d="M12 11.4v5.6" fill="none" stroke="#ffffff" stroke-width="2.3" stroke-linecap="round"/>';

      case 'help-circle':
        return '<circle cx="12" cy="12" r="9.6" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.8"/>' +
               '<ellipse cx="12" cy="7" rx="6" ry="3" fill="' + SH + '"/>' +
               '<path d="M9.4 9.2a2.7 2.7 0 0 1 5.2.9c0 1.8-2.6 2.3-2.6 4" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round"/>' +
               '<circle cx="12" cy="17.2" r="1.4" fill="#fde047"/>';

      case 'message-square':
        return '<path d="M3.4 5.6A2.8 2.8 0 0 1 6.2 2.8h11.6a2.8 2.8 0 0 1 2.8 2.8v9a2.8 2.8 0 0 1-2.8 2.8H9.2L4.2 21.2v-3.8H6.2A2.8 2.8 0 0 1 3.4 14.6v-9z" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7" stroke-linejoin="round"/>' +
               '<rect x="7.8" y="7.6" width="8.4" height="2" rx="1" fill="' + C + '"/>' +
               '<rect x="7.8" y="11.4" width="5.4" height="2" rx="1" fill="' + G + '"/>';

      case 'log-out':
        return '<circle cx="12" cy="12" r="9.6" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7"/>' +
               '<path d="M10.5 7.4H7.8a1.4 1.4 0 0 0-1.4 1.4v6.4a1.4 1.4 0 0 0 1.4 1.4h2.7M10.5 12h7.4M15.4 9.5L18 12l-2.6 2.5" fill="none" stroke="#ffffff" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>';

      case 'chevron-right':
        return '<circle cx="12" cy="12" r="9.2" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.6"/>' +
               '<path d="M10 7.6L14.8 12 10 16.4" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>';

      case 'chevrons-up-down':
        return '<path d="M7.5 9.2L12 4.8l4.5 4.4M7.5 14.8L12 19.2l4.5-4.4" fill="none" stroke="' + C + '" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>';

      case 'arrow-up-right':
        return '<circle cx="12" cy="12" r="9.6" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.8"/>' +
               '<path d="M8.6 15.4l6.8-6.8M10 8.2h5.8V14" fill="none" stroke="#ffffff" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>';

      case 'arrow-down-left':
        return '<circle cx="12" cy="12" r="9.6" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.8"/>' +
               '<path d="M15.4 8.6l-6.8 6.8M14 15.8H8.2V10" fill="none" stroke="#ffffff" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>';

      case 'alert-triangle':
        return '<path d="M12 2.8L21.5 19.8H2.5L12 2.8z" fill="' + G + '" stroke="' + RIM + '" stroke-width="0.8" stroke-linejoin="round"/>' +
               '<rect x="10.9" y="8.6" width="2.2" height="5.6" rx="1.1" fill="' + S + '"/>' +
               '<circle cx="12" cy="16.8" r="1.3" fill="' + S + '"/>';

      case 'map':
        return '<polygon points="2.8,5.6 8.8,3 15.2,5.6 21.2,3 21.2,18.4 15.2,21 8.8,18.4 2.8,21" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7" stroke-linejoin="round"/>' +
               '<polygon points="8.8,3 15.2,5.6 15.2,21 8.8,18.4" fill="' + B + '" opacity="0.65"/>' +
               '<circle cx="15.2" cy="10.5" r="2.6" fill="' + G + '" stroke="#ffffff" stroke-width="0.8"/>';

      case 'hotel':
        return '<rect x="3" y="3.6" width="18" height="17.2" rx="3" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7"/>' +
               '<rect x="6.5" y="7" width="3.2" height="2.8" rx="0.8" fill="' + C + '"/><rect x="14.3" y="7" width="3.2" height="2.8" rx="0.8" fill="' + C + '"/>' +
               '<rect x="6.5" y="11.6" width="3.2" height="2.8" rx="0.8" fill="' + G + '"/><rect x="14.3" y="11.6" width="3.2" height="2.8" rx="0.8" fill="' + C + '"/>' +
               '<rect x="9.6" y="16.2" width="4.8" height="4.6" rx="1" fill="' + S + '"/>';

      case 'lightbulb':
        return '<path d="M12 2.4a6.4 6.4 0 0 0-3.8 11.6c.7.6 1.1 1.4 1.2 2.3h5.2c.1-.9.5-1.7 1.2-2.3A6.4 6.4 0 0 0 12 2.4z" fill="' + G + '" stroke="' + RIM + '" stroke-width="0.8"/>' +
               '<rect x="9.2" y="17.2" width="5.6" height="2.2" rx="1.1" fill="' + C + '"/>' +
               '<rect x="10.2" y="20" width="3.6" height="1.8" rx="0.9" fill="' + S + '"/>';

      case 'luggage':
        return '<path d="M9.4 6.2V4.2A1.4 1.4 0 0 1 10.8 2.8h2.4a1.4 1.4 0 0 1 1.4 1.4v2" fill="none" stroke="' + S + '" stroke-width="2.2"/>' +
               '<rect x="5.6" y="6" width="12.8" height="14.6" rx="3.2" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7"/>' +
               '<rect x="9" y="9.4" width="2" height="8" rx="1" fill="' + C + '"/><rect x="13" y="9.4" width="2" height="8" rx="1" fill="' + G + '"/>';

      case 'coffee':
        return '<path d="M4.2 8.8h12.2v5.8a5.4 5.4 0 0 1-5.4 5.4H9.6a5.4 5.4 0 0 1-5.4-5.4V8.8z" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7"/>' +
               '<path d="M16.4 10.2h2a2.4 2.4 0 0 1 0 4.8h-2" fill="none" stroke="' + C + '" stroke-width="2.1"/>' +
               '<path d="M8.2 3.8c0 1.4 1.2 1.8 1.2 3.2M12.4 3.8c0 1.4 1.2 1.8 1.2 3.2" fill="none" stroke="' + G + '" stroke-width="1.8" stroke-linecap="round"/>';

      case 'cpu':
        return '<path d="M9 2.6v3M15 2.6v3M9 18.4v3M15 18.4v3M2.6 9h3M2.6 15h3M18.4 9h3M18.4 15h3" stroke="' + B + '" stroke-width="2" stroke-linecap="round"/>' +
               '<rect x="5.4" y="5.4" width="13.2" height="13.2" rx="3" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7"/>' +
               '<rect x="8.8" y="8.8" width="6.4" height="6.4" rx="1.6" fill="' + G + '" stroke="#ffffff" stroke-width="0.6"/>';

      case 'code':
        return '<rect x="2.4" y="3.8" width="19.2" height="16.4" rx="3.8" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7"/>' +
               '<rect x="3.4" y="4.8" width="17.2" height="6" rx="2.6" fill="' + SH + '"/>' +
               '<path d="M9 9.4L6.2 12 9 14.6M15 9.4l2.8 2.6L15 14.6M13 8.4l-2 7.2" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>';

      case 'atom':
        return '<circle cx="12" cy="12" r="2.6" fill="' + G + '" stroke="#ffffff" stroke-width="0.6"/>' +
               '<ellipse cx="12" cy="12" rx="9.2" ry="3.8" transform="rotate(35 12 12)" fill="none" stroke="' + A + '" stroke-width="2.1"/>' +
               '<ellipse cx="12" cy="12" rx="9.2" ry="3.8" transform="rotate(-35 12 12)" fill="none" stroke="' + B + '" stroke-width="2.1"/>';

      case 'brain':
        return '<path d="M9.5 4A3.5 3.5 0 0 0 6 7.5a3.2 3.2 0 0 0-2.4 3.2c0 1.3.7 2.4 1.6 3a3.5 3.5 0 0 0 2.2 6h4.2V4H9.5z" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7"/>' +
               '<path d="M14.5 4A3.5 3.5 0 0 1 18 7.5a3.2 3.2 0 0 1 2.4 3.2c0 1.3-.7 2.4-1.6 3a3.5 3.5 0 0 1-2.2 6h-4.2V4h2.1z" fill="' + B + '" stroke="' + RIM + '" stroke-width="0.7"/>';

      case 'bot':
        return '<path d="M12 3v3.5" stroke="' + G + '" stroke-width="2.2" stroke-linecap="round"/>' +
               '<circle cx="12" cy="2.6" r="1.4" fill="' + G + '"/>' +
               '<rect x="4" y="6.4" width="16" height="13.4" rx="4.2" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7"/>' +
               '<rect x="7" y="10" width="10" height="4.8" rx="2.4" fill="' + S + '"/>' +
               '<circle cx="9.6" cy="12.4" r="1.3" fill="' + C + '"/><circle cx="14.4" cy="12.4" r="1.3" fill="' + G + '"/>';

      case 'scan':
        return '<rect x="3.5" y="3.5" width="17" height="17" rx="4.2" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7"/>' +
               '<path d="M6.8 9V7.6A1.2 1.2 0 0 1 8 6.4h1.4M14.6 6.4H16a1.2 1.2 0 0 1 1.2 1.2V9M17.2 15v1.4A1.2 1.2 0 0 1 16 17.6h-1.4M9.4 17.6H8a1.2 1.2 0 0 1-1.2-1.2V15" fill="none" stroke="#ffffff" stroke-width="1.9" stroke-linecap="round"/>' +
               '<rect x="6" y="11" width="12" height="2" rx="1" fill="' + G + '"/>';

      case 'dice':
        return '<rect x="3.4" y="3.4" width="17.2" height="17.2" rx="4.4" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.8"/>' +
               '<rect x="4.4" y="4.2" width="15.2" height="6.5" rx="3.2" fill="' + SH + '"/>' +
               '<circle cx="8.2" cy="8.2" r="1.4" fill="#ffffff"/><circle cx="15.8" cy="8.2" r="1.4" fill="' + G + '"/>' +
               '<circle cx="12" cy="12" r="1.5" fill="#ffffff"/><circle cx="8.2" cy="15.8" r="1.4" fill="' + G + '"/><circle cx="15.8" cy="15.8" r="1.4" fill="#ffffff"/>';

      default:
        return '<circle cx="12" cy="12" r="9.2" fill="' + A + '" stroke="' + RIM + '" stroke-width="0.7"/>' +
               '<circle cx="12" cy="12" r="3.4" fill="' + C + '"/>';
    }
  }

  /* Semantic tone + tactile kinetic choreography for every icon */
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
    'share':            { tone: 'blue',    anim: 'float' },
    'sun-moon':         { tone: 'amber',   anim: 'gear' },
    'info':             { tone: 'sky',     anim: 'float' },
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

  /* Crisp Android Vector Outline Paths (stroke="currentColor" — razor sharp on Navy, Cobalt & Light surfaces) */
  function _outlineShape(type) {
    var sw = 'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"';
    switch (type) {
      case 'menu':
        return '<path d="M4 6h16M4 12h16M4 18h16" ' + sw + '/>';
      case 'search':
        return '<circle cx="11" cy="11" r="7" ' + sw + '/><path d="m20 20-3.5-3.5" ' + sw + '/>';
      case 'bell':
        return '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" ' + sw + '/><path d="M13.73 21a2 2 0 0 1-3.46 0" ' + sw + '/>';
      case 'sliders':
        return '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6" ' + sw + '/>';
      case 'calendar':
      case 'calendar-check':
      case 'calendar-clock':
        return '<rect x="3" y="4" width="18" height="18" rx="2" ' + sw + '/><path d="M16 2v4M8 2v4M3 10h18" ' + sw + '/>' + (type === 'calendar-check' ? '<path d="m9 16 2 2 4-4" ' + sw + '/>' : '');
      case 'trending-up':
        return '<polyline points="22 7 13.5 15.5 8.5 10.5 2 17" ' + sw + '/><polyline points="16 7 22 7 22 13" ' + sw + '/>';
      case 'dashboard':
        return '<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" ' + sw + '/><polyline points="9 22 9 12 15 12 15 22" ' + sw + '/>';
      case 'transactions':
        return '<path d="M8 7h12m0 0-4-4m4 4-4 4m-8 6H4m0 0 4 4m-4-4 4-4" ' + sw + '/>';
      case 'modules':
      case 'layout-grid':
        return '<rect x="3" y="3" width="7" height="7" rx="1.5" ' + sw + '/><rect x="14" y="3" width="7" height="7" rx="1.5" ' + sw + '/><rect x="3" y="14" width="7" height="7" rx="1.5" ' + sw + '/><rect x="14" y="14" width="7" height="7" rx="1.5" ' + sw + '/>';
      case 'loans':
      case 'landmark':
        return '<line x1="3" y1="22" x2="21" y2="22" ' + sw + '/><line x1="6" y1="18" x2="6" y2="11" ' + sw + '/><line x1="10" y1="18" x2="10" y2="11" ' + sw + '/><line x1="14" y1="18" x2="14" y2="11" ' + sw + '/><line x1="18" y1="18" x2="18" y2="11" ' + sw + '/><polygon points="12 2 20 7 4 7" ' + sw + '/>';
      case 'plus':
        return '<path d="M12 5v14M5 12h14" ' + sw + '/>';
      case 'more':
        return '<circle cx="12" cy="5" r="1.5" fill="currentColor"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><circle cx="12" cy="19" r="1.5" fill="currentColor"/>';
      case 'arrow-up-right':
        return '<line x1="7" y1="17" x2="17" y2="7" ' + sw + '/><polyline points="7 7 17 7 17 17" ' + sw + '/>';
      case 'arrow-down-left':
        return '<line x1="17" y1="7" x2="7" y2="17" ' + sw + '/><polyline points="17 17 7 17 7 7" ' + sw + '/>';
      case 'wallet':
        return '<path d="M21 12V7H5a2 2 0 0 1 0-4h14v4" ' + sw + '/><path d="M3 5v14a2 2 0 0 0 2 2h16v-5" ' + sw + '/><path d="M18 12a2 2 0 0 0 0 4h4v-4Z" ' + sw + '/>';
      case 'pie-chart':
      case 'analytics':
        return '<path d="M21.21 15.89A10 10 0 1 1 8 2.83" ' + sw + '/><path d="M22 12A10 10 0 0 0 12 2v10z" ' + sw + '/>';
      case 'eye':
        return '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" ' + sw + '/><circle cx="12" cy="12" r="3" ' + sw + '/>';
      case 'lock':
        return '<rect x="3" y="11" width="18" height="11" rx="2" ' + sw + '/><path d="M7 11V7a5 5 0 0 1 10 0v4" ' + sw + '/>';
      case 'mic':
        return '<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" ' + sw + '/><path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v3M8 22h8" ' + sw + '/>';
      case 'repeat':
      case 'refresh-cw':
        return '<polyline points="17 1 21 5 17 9" ' + sw + '/><path d="M3 11V9a4 4 0 0 1 4-4h14" ' + sw + '/><polyline points="7 23 3 19 7 15" ' + sw + '/><path d="M21 13v2a4 4 0 0 1-4 4H3" ' + sw + '/>';
      case 'bike':
        return '<circle cx="5.5" cy="17.5" r="3.5" ' + sw + '/><circle cx="18.5" cy="17.5" r="3.5" ' + sw + '/><path d="M15 6a1 1 0 1 0 0-2 1 1 0 0 0 0 2zm-3 11.5V14l-3-3 4-3 2 3h2" ' + sw + '/>';
      case 'percent':
        return '<line x1="19" y1="5" x2="5" y2="19" ' + sw + '/><circle cx="6.5" cy="6.5" r="2.5" ' + sw + '/><circle cx="17.5" cy="17.5" r="2.5" ' + sw + '/>';
      case 'shield':
      case 'shield-check':
        return '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" ' + sw + '/>' + (type === 'shield-check' ? '<path d="m9 12 2 2 4-4" ' + sw + '/>' : '');
      case 'chevron-right':
        return '<polyline points="9 18 15 12 9 6" ' + sw + '/>';
      case 'sun-moon':
        return '<circle cx="12" cy="12" r="4" ' + sw + '/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" ' + sw + '/>';
      case 'cloud':
        return '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z" ' + sw + '/>';
      case 'info':
        return '<circle cx="12" cy="12" r="10" ' + sw + '/><line x1="12" y1="16" x2="12" y2="12" ' + sw + '/><circle cx="12" cy="8" r="1" fill="currentColor"/>';
      case 'help-circle':
        return '<circle cx="12" cy="12" r="10" ' + sw + '/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" ' + sw + '/><circle cx="12" cy="17" r="1" fill="currentColor"/>';
      case 'message-square':
        return '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" ' + sw + '/>';
      case 'log-out':
        return '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" ' + sw + '/><polyline points="16 17 21 12 16 7" ' + sw + '/><line x1="21" y1="12" x2="9" y2="12" ' + sw + '/>';
      case 'user':
        return '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" ' + sw + '/><circle cx="12" cy="7" r="4" ' + sw + '/>';
      case 'key':
        return '<circle cx="7.5" cy="15.5" r="5.5" ' + sw + '/><path d="m21 2-9.6 9.6M15.5 7.5l3 3L22 7l-3-3" ' + sw + '/>';
      case 'smartphone':
        return '<rect x="5" y="2" width="14" height="20" rx="2" ' + sw + '/><line x1="12" y1="18" x2="12.01" y2="18" ' + sw + '/>';
      case 'package':
      case 'layers':
        return '<path d="m16.5 9.4-9-5.19M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" ' + sw + '/><polyline points="3.27 6.96 12 12.01 20.73 6.96" ' + sw + '/><line x1="12" y1="22.08" x2="12" y2="12" ' + sw + '/>';
      case 'upload':
        return '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" ' + sw + '/><polyline points="17 8 12 3 7 8" ' + sw + '/><line x1="12" y1="3" x2="12" y2="15" ' + sw + '/>';
      case 'download':
        return '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" ' + sw + '/><polyline points="7 10 12 15 17 10" ' + sw + '/><line x1="12" y1="15" x2="12" y2="3" ' + sw + '/>';
      case 'trash':
        return '<polyline points="3 6 5 6 21 6" ' + sw + '/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" ' + sw + '/>';
      case 'settings':
        return '<circle cx="12" cy="12" r="3" ' + sw + '/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" ' + sw + '/>';
      case 'book':
        return '<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" ' + sw + '/>';
      case 'zap':
        return '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" ' + sw + '/>';
      case 'award':
        return '<circle cx="12" cy="8" r="7" ' + sw + '/><polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88" ' + sw + '/>';
      case 'check':
      case 'check-circle':
        return '<polyline points="20 6 9 17 4 12" ' + sw + '/>';
      case 'list':
        return '<line x1="8" y1="6" x2="21" y2="6" ' + sw + '/><line x1="8" y1="12" x2="21" y2="12" ' + sw + '/><line x1="8" y1="18" x2="21" y2="18" ' + sw + '/><line x1="3" y1="6" x2="3.01" y2="6" ' + sw + '/><line x1="3" y1="12" x2="3.01" y2="12" ' + sw + '/><line x1="3" y1="18" x2="3.01" y2="18" ' + sw + '/>';
      case 'tag':
        return '<path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" ' + sw + '/><line x1="7" y1="7" x2="7.01" y2="7" ' + sw + '/>';
      case 'edit':
        return '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" ' + sw + '/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" ' + sw + '/>';
      case 'credit-card':
        return '<rect x="1" y="4" width="22" height="16" rx="2" ' + sw + '/><line x1="1" y1="10" x2="23" y2="10" ' + sw + '/>';
      case 'share':
        return '<circle cx="18" cy="5" r="3" ' + sw + '/><circle cx="6" cy="12" r="3" ' + sw + '/><circle cx="18" cy="19" r="3" ' + sw + '/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49" ' + sw + '/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49" ' + sw + '/>';
      default:
        return null;
    }
  }

  function svg(name, opts) {
    opts = opts || {};
    var m = meta(name);
    var anim = opts.anim || m.anim;
    var tone = (opts.tone && PALETTE[opts.tone]) ? opts.tone : m.tone;
    var size = Number(opts.size) || 18;
    var aria = opts.label ? 'aria-label="' + String(opts.label).replace(/"/g, '&quot;') + '"' : 'aria-hidden="true"';

    if (name === 'brand') {
      var bCls = 'lm-ico lm-ico-color lm-anim-' + anim + (tone ? ' lm-tone-' + tone : '') + (opts.className ? ' ' + opts.className : '');
      return '<svg class="' + bCls + '" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" ' + aria + '>' + BRAND_SVG_BODY + '</svg>';
    }

    if (opts.variant === 'outline') {
      var outBody = _outlineShape(name);
      if (outBody) {
        var oCls = 'lm-ico lm-ico-outline' + (opts.className ? ' ' + opts.className : '');
        return '<svg class="' + oCls + '" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" ' + aria + '>' + outBody + '</svg>';
      }
    }

    if (!META[name]) return '';
    var p = PALETTE[tone] || PALETTE.teal;
    var cls = 'lm-ico lm-ico-color lm-ico-duotone lm-ico-clay lm-anim-' + anim + (tone ? ' lm-tone-' + tone : '') + (opts.className ? ' ' + opts.className : '');
    return '<svg class="' + cls + '" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" shape-rendering="geometricPrecision" ' + aria + '>' + _buildDefs(tone, p) + _shape(name, tone, p) + '</svg>';
  }

  function badge(name, opts) {
    opts = opts || {};
    var m = meta(name);
    var tone = opts.tone || m.tone;
    var anim = opts.anim || m.anim;
    var badgeClass = 'lm-ico-badge lm-sticker-badge lm-tone-' + tone + ' lm-anim-host lm-anim-' + anim + (opts.badgeClass ? ' ' + opts.badgeClass : '');
    var iconHtml = svg(name, opts);
    if (!iconHtml) return '';
    return '<span class="' + badgeClass + '">' + iconHtml + '</span>';
  }

  function _shouldUseOutline(el) {
    if (!el || !el.closest) return false;
    if (el.hasAttribute('data-lm-outline')) return true;
    return !!el.closest(
      '#topbar, #bottomNav, #fabAddTx, #dashHeroPrivacyBtn, ' +
      '.lm-pulse-ico, .lm-qa-circle-ref, .lm-settings-row-ico, .lm-settings-chevron, .lm-prof-settings-ico-btn, ' +
      '#lmHomeMobileSearchStrip, .lm-eco-pill, .tx-quick-chip, .lm-drawer-dark-row, .lm-settings-logout-btn, #mobileBackBtn, #menuBtn, .topbar-quick-search'
    );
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
      var useOutline = _shouldUseOutline(el);
      var html = svg(name, { size: size, tone: tone, anim: anim, variant: useOutline ? 'outline' : undefined });
      if (html) {
        el.innerHTML = html;
        if (!useOutline && tone) el.classList.add('lm-tone-' + tone);
        var wantsSticker = !useOutline && (
          el.classList.contains('nav-icon') ||
          el.classList.contains('sidebar-nav-group-icon') ||
          el.classList.contains('sidebar-nav-subitem-icon') ||
          el.classList.contains('lm-menu-ico') ||
          el.classList.contains('lm-ico-badge')
        );
        if (wantsSticker) {
          el.classList.add('lm-anim-host', 'lm-anim-' + anim, 'lm-sticker-badge');
        }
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
