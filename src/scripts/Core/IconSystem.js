/**
 * LedgerMate – Full-Color Multi-Gradient Vector Image Icon System
 * Zero network dependencies, CSP-compliant, vivid multi-tone layered artwork
 * adaptive across dark/light themes (never monochrome black & white outlines).
 * Exposes: window.LM_Icons = { svg, badge, hydrate, meta, list }
 */
(function () {
  'use strict';

  var GRADS = {
    lmBrandGrad: [['0%', '#10b981'], ['50%', '#06d6a0'], ['100%', '#38bdf8']],
    lmGTeal:     [['0%', '#5eead4'], ['100%', '#0d9488']],
    lmGCyan:     [['0%', '#67e8f9'], ['100%', '#0284c7']],
    lmGSky:      [['0%', '#7dd3fc'], ['100%', '#0369a1']],
    lmGBlue:     [['0%', '#93c5fd'], ['100%', '#2563eb']],
    lmGIndigo:   [['0%', '#a5b4fc'], ['100%', '#4338ca']],
    lmGViolet:   [['0%', '#d8b4fe'], ['100%', '#7c3aed']],
    lmGEmerald:  [['0%', '#6ee7b7'], ['100%', '#059669']],
    lmGAmber:    [['0%', '#fde047'], ['100%', '#d97706']],
    lmGGold:     [['0%', '#fef08a'], ['55%', '#f59e0b'], ['100%', '#b45309']],
    lmGRose:     [['0%', '#fda4af'], ['100%', '#e11d48']],
    lmGPink:     [['0%', '#f9a8d4'], ['100%', '#db2777']],
    lmGSlate:    [['0%', '#e2e8f0'], ['100%', '#475569']]
  };

  var ICONS = {
    'brand': '<rect x="2.5" y="2.5" width="19" height="19" rx="5.5" fill="url(#lmBrandGrad)"/><path d="M7.5 7.5v9h9" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><rect x="10.8" y="10.5" width="2" height="3.2" rx="0.8" fill="#fef08a"/><rect x="13.6" y="8.8" width="2" height="4.9" rx="0.8" fill="#fde047"/><rect x="16.4" y="6.8" width="2" height="6.9" rx="0.8" fill="#ffffff"/>',

    'dashboard': '<rect class="ico-t1" x="3" y="3" width="8" height="10" rx="2" fill="url(#lmGTeal)"/><rect class="ico-t2" x="13" y="3" width="8" height="6" rx="2" fill="url(#lmGAmber)"/><rect class="ico-t3" x="13" y="11" width="8" height="10" rx="2" fill="url(#lmGIndigo)"/><rect class="ico-t4" x="3" y="15" width="8" height="6" rx="2" fill="url(#lmGCyan)"/><circle cx="7" cy="7" r="1.4" fill="#ffffff" opacity="0.85"/>',

    'transactions': '<g class="ico-arr-r"><rect x="3" y="5.5" width="13.5" height="3" rx="1.5" fill="url(#lmGEmerald)"/><path d="m14.5 2.5 5.5 4.5-5.5 4.5z" fill="url(#lmGCyan)"/></g><g class="ico-arr-l"><rect x="7.5" y="15.5" width="13.5" height="3" rx="1.5" fill="url(#lmGRose)"/><path d="m9.5 12.5-5.5 4.5 5.5 4.5z" fill="url(#lmGAmber)"/></g>',

    'analytics': '<rect x="2.5" y="2.5" width="19" height="19" rx="4" fill="url(#lmGIndigo)" fill-opacity="0.22" stroke="url(#lmGIndigo)" stroke-width="1.4"/><rect x="6" y="13" width="3" height="5.5" rx="1" fill="url(#lmGCyan)"/><rect x="10.5" y="10" width="3" height="8.5" rx="1" fill="url(#lmGTeal)"/><rect x="15" y="6.5" width="3" height="12" rx="1" fill="url(#lmGAmber)"/><path class="ico-line" d="M6.5 11.5 11.5 7.5 16.5 5" fill="none" stroke="#fde047" stroke-width="1.9" stroke-linecap="round"/><circle cx="16.5" cy="5" r="1.7" fill="#fef08a"/>',

    'trending-up': '<path d="M2 18.5 8.5 11.5 13.5 16 21.5 6.5V19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2.5z" fill="url(#lmGEmerald)" fill-opacity="0.32"/><polyline class="ico-line" points="2 17 8.5 10.5 13.5 15 21 6.5" fill="none" stroke="url(#lmGEmerald)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M16.5 6h5v5l-5-5z" fill="url(#lmGAmber)"/><circle cx="8.5" cy="10.5" r="1.7" fill="#fde047"/>',

    'modules': '<rect class="ico-t1" x="3" y="3" width="8" height="8" rx="2.2" fill="url(#lmGTeal)"/><rect class="ico-t2" x="13" y="3" width="8" height="8" rx="2.2" fill="url(#lmGViolet)"/><rect class="ico-t3" x="13" y="13" width="8" height="8" rx="2.2" fill="url(#lmGAmber)"/><rect class="ico-t4" x="3" y="13" width="8" height="8" rx="2.2" fill="url(#lmGCyan)"/><circle cx="7" cy="7" r="1.2" fill="#fff" opacity="0.8"/><circle cx="17" cy="7" r="1.2" fill="#fff" opacity="0.8"/><circle cx="17" cy="17" r="1.2" fill="#fff" opacity="0.8"/><circle cx="7" cy="17" r="1.2" fill="#fff" opacity="0.8"/>',

    'layout-grid': '<rect x="3" y="3" width="8" height="8" rx="2" fill="url(#lmGCyan)"/><rect x="13" y="3" width="8" height="8" rx="2" fill="url(#lmGBlue)"/><rect x="13" y="13" width="8" height="8" rx="2" fill="url(#lmGIndigo)"/><rect x="3" y="13" width="8" height="8" rx="2" fill="url(#lmGTeal)"/>',

    'list': '<circle cx="4.5" cy="6.5" r="1.8" fill="url(#lmGTeal)"/><rect x="8" y="5" width="13" height="3" rx="1.5" fill="url(#lmGCyan)"/><circle cx="4.5" cy="12" r="1.8" fill="url(#lmGAmber)"/><rect x="8" y="10.5" width="13" height="3" rx="1.5" fill="url(#lmGBlue)"/><circle cx="4.5" cy="17.5" r="1.8" fill="url(#lmGViolet)"/><rect x="8" y="16" width="13" height="3" rx="1.5" fill="url(#lmGIndigo)"/>',

    'loans': '<circle cx="6.5" cy="5.5" r="3.3" fill="url(#lmGGold)" stroke="#fde047" stroke-width="0.9"/><circle cx="16.2" cy="8.2" r="3.2" fill="url(#lmGEmerald)" stroke="#a7f3d0" stroke-width="0.9"/><path d="M16.2 6.8v2.8M15 8.2h2.4" stroke="#ffffff" stroke-width="1.3" stroke-linecap="round"/><path d="M2.5 16.2 6.8 20.5 12 18.8h4.5c1 0 2-.5 2.7-1.2l3.3-3.4a1.6 1.6 0 0 0-2.2-2.3l-3.4 3.1H13a1.4 1.4 0 1 0 0-2.8h-2.8c-.8 0-1.5.3-2 .8L2.5 16.2z" fill="url(#lmGAmber)"/>',

    'handshake': '<path d="m2 13.5 4.8 4.8 4.4-4.4 1.8 1.8a2.2 2.2 0 0 0 3.1 0l4.9-4.9L16 5.5l-4 3.5-3.8-3.8-6.2 8.3z" fill="url(#lmGEmerald)"/><path d="M13 7.5 18 3l4 4-4.8 4.8a2 2 0 0 1-2.8 0L13 10.4z" fill="url(#lmGGold)"/><circle cx="7" cy="12" r="1.2" fill="#fef08a"/>',

    'credit-card': '<rect x="2" y="4.5" width="20" height="15" rx="3" fill="url(#lmGIndigo)"/><rect x="2" y="8" width="20" height="3" fill="#1e1b4b" opacity="0.72"/><rect x="5" y="13" width="4.5" height="3.2" rx="0.8" fill="url(#lmGGold)"/><rect x="13.5" y="14" width="5.5" height="1.8" rx="0.9" fill="#67e8f9"/>',

    'wallet': '<rect x="2.5" y="6" width="18" height="14.5" rx="3" fill="url(#lmGTeal)"/><path d="M4.5 6V4.5A1.5 1.5 0 0 1 6 3h11.5a1.5 1.5 0 0 1 1.5 1.5V6H4.5z" fill="url(#lmGEmerald)"/><rect x="14.5" y="10.8" width="7" height="5" rx="1.6" fill="url(#lmGGold)"/><circle cx="17.5" cy="13.3" r="1.2" fill="#ffffff"/>',

    'landmark': '<polygon points="12 2.2 21.5 7.5 2.5 7.5" fill="url(#lmGGold)"/><rect x="3.5" y="7.5" width="17" height="2" rx="0.7" fill="url(#lmGAmber)"/><rect x="5" y="9.5" width="2.5" height="8.5" rx="0.6" fill="url(#lmGSky)"/><rect x="10.75" y="9.5" width="2.5" height="8.5" rx="0.6" fill="url(#lmGSky)"/><rect x="16.5" y="9.5" width="2.5" height="8.5" rx="0.6" fill="url(#lmGSky)"/><rect x="2.5" y="18.2" width="19" height="2.8" rx="1" fill="url(#lmGGold)"/>',

    'building': '<rect x="6" y="2.5" width="12" height="19" rx="2" fill="url(#lmGBlue)"/><rect x="2" y="10.5" width="4" height="11" rx="1" fill="url(#lmGCyan)"/><rect x="18" y="8" width="4" height="13.5" rx="1" fill="url(#lmGIndigo)"/><rect x="8.5" y="5.5" width="2.5" height="2.5" rx="0.5" fill="#fde047"/><rect x="13" y="5.5" width="2.5" height="2.5" rx="0.5" fill="#fde047"/><rect x="8.5" y="10" width="2.5" height="2.5" rx="0.5" fill="#fef08a"/><rect x="13" y="10" width="2.5" height="2.5" rx="0.5" fill="#ffffff"/><rect x="10.2" y="16" width="3.6" height="5.5" rx="0.8" fill="#0f172a"/>',

    'target': '<circle cx="12" cy="12" r="9.8" fill="url(#lmGRose)"/><circle cx="12" cy="12" r="6.4" fill="#ffffff"/><circle cx="12" cy="12" r="3.5" fill="url(#lmGRose)"/><circle cx="12" cy="12" r="1.5" fill="url(#lmGGold)"/>',

    'repeat': '<path d="M3.5 11.5A4.5 4.5 0 0 1 8 7h8.5V4.5L21 8.5l-4.5 4V10H8a1.5 1.5 0 0 0-1.5 1.5v1h-3v-1z" fill="url(#lmGCyan)"/><path d="M20.5 12.5A4.5 4.5 0 0 1 16 17H7.5v2.5L3 15.5l4.5-4V14H16a1.5 1.5 0 0 0 1.5-1.5v-1h3v1z" fill="url(#lmGEmerald)"/>',

    'refresh-cw': '<path d="M12 4a8 8 0 0 1 6.7 3.6L21 5.2v6h-6l2.1-2.1A5.2 5.2 0 0 0 6.8 11H4A8 8 0 0 1 12 4z" fill="url(#lmGCyan)"/><path d="M12 20a8 8 0 0 1-6.7-3.6L3 18.8v-6h6l-2.1 2.1A5.2 5.2 0 0 0 17.2 13H20a8 8 0 0 1-8 7z" fill="url(#lmGTeal)"/>',

    'file-text': '<path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" fill="url(#lmGBlue)"/><path d="M14.5 2v5.5H20L14.5 2z" fill="#bfdbfe"/><rect x="7.5" y="10" width="9" height="1.8" rx="0.9" fill="#ffffff"/><rect x="7.5" y="13.5" width="9" height="1.8" rx="0.9" fill="#e0f2fe"/><rect x="7.5" y="17" width="6" height="1.8" rx="0.9" fill="#fde047"/>',

    'template': '<path d="M6 4h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" fill="url(#lmGTeal)"/><rect x="8" y="2" width="8" height="4" rx="1.2" fill="url(#lmGGold)"/><path d="M12 10v6M9 13h6" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round"/>',

    'receipt': '<path d="M4.5 2.5h15v19l-2.5-1.5-2.5 1.5-2.5-1.5-2.5 1.5-2.5-1.5-2.5 1.5v-19z" fill="url(#lmGEmerald)"/><circle cx="12" cy="11.5" r="4.5" fill="url(#lmGGold)"/><path d="M10.5 10h3M10.5 12h3M12 10c1 0 1.2 1.8.2 2l1.3 1.5" stroke="#ffffff" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>',

    'percent': '<circle cx="12" cy="12" r="9.5" fill="url(#lmGAmber)"/><line x1="16.2" y1="7.8" x2="7.8" y2="16.2" stroke="#ffffff" stroke-width="2.3" stroke-linecap="round"/><circle cx="8.5" cy="8.5" r="2" fill="#ffffff"/><circle cx="15.5" cy="15.5" r="2" fill="#fef08a"/>',

    'file-spreadsheet': '<path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" fill="url(#lmGViolet)"/><path d="M14.5 2v5.5H20L14.5 2z" fill="#f3e8ff"/><rect x="7" y="10.5" width="4" height="2.6" rx="0.6" fill="#6ee7b7"/><rect x="13" y="10.5" width="4" height="2.6" rx="0.6" fill="#fde047"/><rect x="7" y="15" width="4" height="2.6" rx="0.6" fill="#67e8f9"/><rect x="13" y="15" width="4" height="2.6" rx="0.6" fill="#fda4af"/>',

    'briefcase': '<path d="M8.5 6V4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v2" fill="none" stroke="url(#lmGGold)" stroke-width="2.2"/><rect x="2.5" y="6" width="19" height="14.5" rx="3" fill="url(#lmGIndigo)"/><path d="M2.5 11.5h19v2h-19z" fill="#312e81" opacity="0.5"/><rect x="10" y="10" width="4" height="3.5" rx="1" fill="url(#lmGGold)"/>',

    'gem': '<polygon points="6.5 3 17.5 3 21.8 9.2 12 21.2 2.2 9.2" fill="url(#lmGCyan)"/><polygon points="12 3 17.5 3 15.2 9.2 8.8 9.2" fill="#a5f3fc" opacity="0.8"/><polygon points="2.2 9.2 8.8 9.2 12 21.2" fill="#0284c7" opacity="0.45"/><polygon points="15.2 9.2 21.8 9.2 12 21.2" fill="#0369a1" opacity="0.35"/>',

    'shield': '<path d="M12 2.2 4 5.5v6.2c0 5.1 3.4 8.7 8 10.1 4.6-1.4 8-5 8-10.1V5.5L12 2.2z" fill="url(#lmGEmerald)"/><path d="M12 4.3v15.4c3.3-1.2 5.7-4 5.7-8.1V6.8L12 4.3z" fill="#047857" opacity="0.35"/>',

    'shield-check': '<path d="M12 2.2 4 5.5v6.2c0 5.1 3.4 8.7 8 10.1 4.6-1.4 8-5 8-10.1V5.5L12 2.2z" fill="url(#lmGEmerald)"/><path d="m8.6 12 2.3 2.4 4.8-5" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',

    'lock': '<path d="M7.5 11V7a4.5 4.5 0 0 1 9 0v4" fill="none" stroke="url(#lmGSlate)" stroke-width="2.6" stroke-linecap="round"/><rect x="4" y="10.5" width="16" height="11" rx="3" fill="url(#lmGGold)"/><circle cx="12" cy="15.2" r="1.7" fill="#78350f"/><path d="M12 16.5v2" stroke="#78350f" stroke-width="1.8" stroke-linecap="round"/>',

    'coins': '<circle cx="8.8" cy="8.8" r="6" fill="url(#lmGGold)" stroke="#fef08a" stroke-width="1"/><circle cx="15.2" cy="15.2" r="6" fill="url(#lmGAmber)" stroke="#fde68a" stroke-width="1"/><path d="M7.5 6.8h2.6M7.5 8.8h2.6M8.8 6.8c.9 0 1.1 1.7.1 2l1.4 1.7" stroke="#ffffff" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>',

    'plane': '<path d="M21 3c-1.1-.5-3 .1-4.6 1.7L12.8 8.3 4.8 6.4l-1.5 1.5L9.5 12l-2.6 2.8H4l-1.2 1.2 3.1 2 2 3.1L9.2 20v-2.9l2.8-2.6 4.1 6.2 1.5-1.5-1.9-8 3.6-3.6C20.9 6 21.5 4.1 21 3z" fill="url(#lmGSky)"/><polygon points="12.8 8.3 17.5 3.8 19.6 5.9 15.7 11.2" fill="#fde047" opacity="0.85"/>',

    'bike': '<circle cx="6" cy="17" r="3.8" fill="none" stroke="url(#lmGCyan)" stroke-width="2.2"/><circle cx="18" cy="17" r="3.8" fill="none" stroke="url(#lmGCyan)" stroke-width="2.2"/><circle cx="6" cy="17" r="1.4" fill="#fde047"/><circle cx="18" cy="17" r="1.4" fill="#fde047"/><path d="M6 17 10 10.5h4.5l3.5 6.5M10 10.5 8.5 7.5h2.5M14.5 10.5l-2 6.5" fill="none" stroke="url(#lmGEmerald)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="15.5" cy="5.5" r="1.6" fill="url(#lmGGold)"/>',

    'book': '<path d="M2 4.5A1.5 1.5 0 0 1 3.5 3H9a3 3 0 0 1 3 3v15a3 3 0 0 0-3-3H3.5A1.5 1.5 0 0 1 2 16.5v-12z" fill="url(#lmGViolet)"/><path d="M22 4.5A1.5 1.5 0 0 0 20.5 3H15a3 3 0 0 0-3 3v15a3 3 0 0 1 3-3h5.5A1.5 1.5 0 0 0 22 16.5v-12z" fill="url(#lmGCyan)"/><path d="M5 7h3.5M5 10.5h3.5M15.5 7H19M15.5 10.5H19" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round"/>',

    'search': '<circle cx="10.5" cy="10.5" r="7" fill="url(#lmGCyan)" fill-opacity="0.28" stroke="url(#lmGCyan)" stroke-width="2.3"/><path d="m15.8 15.8 5.2 5.2" stroke="url(#lmGAmber)" stroke-width="3" stroke-linecap="round"/><path d="M7.5 8.5a3.5 3.5 0 0 1 4-1" fill="none" stroke="#ffffff" stroke-width="1.5" stroke-linecap="round"/>',

    'bell': '<path class="ico-bell-body" d="M6 9a6 6 0 0 1 12 0c0 5.5 2.5 7.5 2.5 8.5H3.5C3.5 16.5 6 14.5 6 9z" fill="url(#lmGGold)"/><circle class="ico-bell-clapper" cx="12" cy="20" r="2.2" fill="url(#lmGRose)"/><path d="M9.5 6.5A3.2 3.2 0 0 1 13 5" fill="none" stroke="#ffffff" stroke-width="1.5" stroke-linecap="round"/>',

    'cloud': '<path d="M17.5 19H7.5a5.5 5.5 0 0 1-.8-10.9A6.5 6.5 0 0 1 19 9.8a4.6 4.6 0 0 1-1.5 9.2z" fill="url(#lmGSky)"/><path d="M10.5 13.5 12 12l1.5 1.5M12 12v4" fill="none" stroke="#ffffff" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',

    'eye': '<path d="M2 12s3.8-6.8 10-6.8S22 12 22 12s-3.8 6.8-10 6.8S2 12 2 12z" fill="url(#lmGCyan)" fill-opacity="0.3" stroke="url(#lmGCyan)" stroke-width="1.8"/><circle cx="12" cy="12" r="3.8" fill="url(#lmGViolet)"/><circle cx="12" cy="12" r="1.5" fill="#ffffff"/><circle cx="13.2" cy="10.8" r="0.8" fill="#67e8f9"/>',

    'mic': '<rect x="8.5" y="2.2" width="7" height="11.5" rx="3.5" fill="url(#lmGRose)"/><path d="M5.5 10.5a6.5 6.5 0 0 0 13 0" fill="none" stroke="url(#lmGPink)" stroke-width="2.1" stroke-linecap="round"/><path d="M12 17v4.5M8.5 21.5h7" stroke="url(#lmGAmber)" stroke-width="2.1" stroke-linecap="round"/>',

    'plus': '<circle cx="12" cy="12" r="9.5" fill="url(#lmGTeal)"/><path d="M12 7v10M7 12h10" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round"/>',

    'more': '<circle cx="5.5" cy="12" r="2.3" fill="url(#lmGTeal)"/><circle cx="12" cy="12" r="2.3" fill="url(#lmGCyan)"/><circle cx="18.5" cy="12" r="2.3" fill="url(#lmGViolet)"/>',

    'menu': '<rect class="ico-m1" x="3.5" y="5" width="17" height="3" rx="1.5" fill="url(#lmGTeal)"/><rect class="ico-m2" x="3.5" y="10.5" width="12.5" height="3" rx="1.5" fill="url(#lmGAmber)"/><rect class="ico-m3" x="3.5" y="16" width="17" height="3" rx="1.5" fill="url(#lmGCyan)"/>',

    'pencil': '<path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8.2 17.8l-4.2 1.2 1.2-4.2L16.5 3.5z" fill="url(#lmGAmber)"/><path d="m14.8 5.2 3 3 1.7-1.7a2.1 2.1 0 0 0-3-3l-1.7 1.7z" fill="url(#lmGRose)"/><polygon points="4 19 7.2 18.1 4.9 15.8" fill="#fef08a"/>',

    'scissors': '<circle cx="6.2" cy="6.2" r="3" fill="none" stroke="url(#lmGRose)" stroke-width="2.2"/><circle cx="6.2" cy="17.8" r="3" fill="none" stroke="url(#lmGViolet)" stroke-width="2.2"/><path d="M8.5 8.5 20 19.5M20 4.5 8.5 15.5" stroke="url(#lmGCyan)" stroke-width="2.2" stroke-linecap="round"/><circle cx="12.5" cy="12" r="1.4" fill="#fde047"/>',

    'trash': '<path d="M8.5 4.5V3a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v1.5" fill="none" stroke="url(#lmGAmber)" stroke-width="1.9"/><rect x="3" y="4.5" width="18" height="2.6" rx="1.2" fill="url(#lmGAmber)"/><path d="M5.5 7.5h13l-1 13a2 2 0 0 1-2 1.8h-7a2 2 0 0 1-2-1.8l-1-13z" fill="url(#lmGRose)"/><path d="M9.8 11v7M14.2 11v7" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round"/>',

    'settings': '<path d="M12 2.2 14 4l2.6-.5 1 2.4 2.4 1-.5 2.6 1.8 2-1.8 2 .5 2.6-2.4 1-1 2.4L14 20l-2 1.8L10 20l-2.6.5-1-2.4-2.4-1 .5-2.6-1.8-2 1.8-2-.5-2.6 2.4-1 1-2.4L10 4l2-1.8z" fill="url(#lmGBlue)"/><circle cx="12" cy="12" r="4" fill="url(#lmGGold)"/><circle cx="12" cy="12" r="1.6" fill="#0f172a"/>',

    'zap': '<polygon points="13.5 2 4 13.8 11.5 13.8 10 22 20 10.2 12.5 10.2 13.5 2" fill="url(#lmGGold)" stroke="#fef08a" stroke-width="0.8" stroke-linejoin="round"/>',

    'calculator': '<rect x="4" y="2" width="16" height="20" rx="3" fill="url(#lmGIndigo)"/><rect x="6.5" y="4.5" width="11" height="4.2" rx="1" fill="#67e8f9"/><circle cx="8" cy="12" r="1.2" fill="#fde047"/><circle cx="12" cy="12" r="1.2" fill="#ffffff"/><circle cx="16" cy="12" r="1.2" fill="#6ee7b7"/><circle cx="8" cy="15.5" r="1.2" fill="#ffffff"/><circle cx="12" cy="15.5" r="1.2" fill="#ffffff"/><rect x="14.8" y="14.3" width="2.5" height="5" rx="1" fill="url(#lmGAmber)"/><circle cx="8" cy="18.8" r="1.2" fill="#fda4af"/><circle cx="12" cy="18.8" r="1.2" fill="#ffffff"/>',

    'calendar': '<rect x="3" y="4.5" width="18" height="17" rx="3" fill="url(#lmGSky)"/><path d="M3 7.5A3 3 0 0 1 6 4.5h12a3 3 0 0 1 3 3V10H3V7.5z" fill="url(#lmGRose)"/><path d="M8 2.5v3.5M16 2.5v3.5" stroke="#fde047" stroke-width="2.2" stroke-linecap="round"/><rect x="7" y="12.5" width="3" height="2.5" rx="0.6" fill="#ffffff"/><rect x="12" y="12.5" width="3" height="2.5" rx="0.6" fill="#fef08a"/>',

    'calendar-check': '<rect x="3" y="4.5" width="18" height="17" rx="3" fill="url(#lmGEmerald)"/><path d="M3 7.5A3 3 0 0 1 6 4.5h12a3 3 0 0 1 3 3V10H3V7.5z" fill="url(#lmGRose)"/><path d="M8 2.5v3.5M16 2.5v3.5" stroke="#fde047" stroke-width="2.2" stroke-linecap="round"/><path d="m8.8 15.5 2.2 2.2 4.5-4.5" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',

    'calendar-clock': '<rect x="3" y="4.5" width="15.5" height="16" rx="2.8" fill="url(#lmGCyan)"/><path d="M3 7.3A2.8 2.8 0 0 1 5.8 4.5h9.9a2.8 2.8 0 0 1 2.8 2.8V9.5H3V7.3z" fill="url(#lmGBlue)"/><path d="M7.5 2.5v3M14 2.5v3" stroke="#fde047" stroke-width="2" stroke-linecap="round"/><circle cx="16.5" cy="16.5" r="5.3" fill="url(#lmGAmber)" stroke="#ffffff" stroke-width="1.2"/><path d="M16.5 14v2.8l1.8 1.2" fill="none" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round"/>',

    'scale': '<path d="M12 3v17.5M7 20.5h10" stroke="url(#lmGGold)" stroke-width="2.2" stroke-linecap="round"/><path d="M4 7.5c2 0 5-1 8-2 3 1 6 2 8 2" fill="none" stroke="url(#lmGAmber)" stroke-width="2" stroke-linecap="round"/><path d="m2.5 15 2.7-6.5L8 15a3.2 3.2 0 0 1-5.5 0z" fill="url(#lmGCyan)"/><path d="m16 15 2.8-6.5L21.5 15a3.2 3.2 0 0 1-5.5 0z" fill="url(#lmGViolet)"/>',

    'award': '<polygon points="9 13 6.5 22 12 19 17.5 22 15 13" fill="url(#lmGRose)"/><circle cx="12" cy="8.5" r="6.2" fill="url(#lmGGold)"/><circle cx="12" cy="8.5" r="3" fill="#fef08a"/>',

    'trophy': '<path d="M6 4h12v5.5a6 6 0 0 1-12 0V4z" fill="url(#lmGGold)"/><path d="M6 6H3.8a1.8 1.8 0 0 0 0 3.6H6M18 6h2.2a1.8 1.8 0 0 1 0 3.6H18" fill="none" stroke="url(#lmGAmber)" stroke-width="2"/><path d="M12 15.5v4.5M7.5 20.5h9" stroke="url(#lmGAmber)" stroke-width="2.4" stroke-linecap="round"/><polygon points="12 6.2 12.9 8 14.8 8.3 13.4 9.7 13.7 11.6 12 10.7 10.3 11.6 10.6 9.7 9.2 8.3 11.1 8" fill="#ffffff"/>',

    'package': '<polygon points="12 2.2 21 6.8 12 11.4 3 6.8" fill="url(#lmGAmber)"/><polygon points="3 6.8 12 11.4 12 21.5 3 16.8" fill="url(#lmGGold)"/><polygon points="21 6.8 12 11.4 12 21.5 21 16.8" fill="url(#lmGIndigo)"/><path d="M7.5 4.5 16.5 9.1" stroke="#67e8f9" stroke-width="2" stroke-linecap="round"/>',

    'pie-chart': '<path d="M12.8 2.2A9.8 9.8 0 0 1 21.8 11.2h-9v-9z" fill="url(#lmGAmber)"/><path d="M11 3.8A9.5 9.5 0 1 0 20.5 14H11V3.8z" fill="url(#lmGTeal)"/><path d="M13 14h7.3a9.4 9.4 0 0 1-5.2 6.8L13 14z" fill="url(#lmGViolet)"/>',

    'note': '<path d="M15 2.5H5a2 2 0 0 0-2 2v15a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-11L15 2.5z" fill="url(#lmGAmber)"/><path d="M15 2.5v6h6l-6-6z" fill="#fef08a"/><rect x="7" y="11" width="10" height="2" rx="1" fill="#ffffff"/><rect x="7" y="15" width="7" height="2" rx="1" fill="#ffffff" opacity="0.88"/>',

    'sliders': '<path d="M4 20.5v-5M4 11.5v-8M12 20.5v-7M12 9.5v-6M20 20.5v-4M20 12.5v-9" stroke="url(#lmGSlate)" stroke-width="2.2" stroke-linecap="round"/><circle cx="4" cy="13.5" r="2.5" fill="url(#lmGTeal)"/><circle cx="12" cy="11.5" r="2.5" fill="url(#lmGAmber)"/><circle cx="20" cy="14.5" r="2.5" fill="url(#lmGIndigo)"/>',

    'tag': '<path d="M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4l-8.7-8.7z" fill="url(#lmGPink)"/><circle cx="7.4" cy="7.4" r="1.8" fill="#ffffff"/><path d="m11 13 3.5-3.5" stroke="#fde047" stroke-width="1.8" stroke-linecap="round"/>',

    'check': '<circle cx="12" cy="12" r="9.5" fill="url(#lmGEmerald)"/><path d="m8 12.2 2.8 2.8 5.6-6" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',

    'clock': '<circle cx="12" cy="12" r="9.5" fill="url(#lmGAmber)"/><circle cx="12" cy="12" r="7" fill="#0f172a" fill-opacity="0.2"/><path d="M12 7v5l3.5 2" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="12" cy="12" r="1.3" fill="#fef08a"/>',

    'star': '<polygon points="12 2.2 15.1 8.4 22 9.4 17 14.2 18.2 21 12 17.8 5.8 21 7 14.2 2 9.4 8.9 8.4" fill="url(#lmGGold)" stroke="#fef08a" stroke-width="0.9" stroke-linejoin="round"/>',

    'flame': '<path d="M12.4 2c-.6 3.5-4.4 5.8-4.4 9.2 0 2.5 1.8 4.4 4 4.8-1.1-.8-1.6-2-1.2-3.4.5-1.4 1.8-2.4 2.7-3.6 1.2 1.8 2.8 3.6 2.5 6-.3 1.7-1.4 3.2-2.8 4.2 3.3-.6 6-3.6 6-7.4C19.2 6.8 14.8 4.2 12.4 2z" fill="url(#lmGRose)"/><path d="M12 21.5a6.8 6.8 0 0 1-6.8-6.8c0-3.2 2.2-5.7 5-8 0 2.5 1.3 4.2 2.8 5.6 1.2 1.1 2 2.5 1.9 4.2a4 4 0 0 1-2.9 5z" fill="url(#lmGAmber)"/>',

    'sparkles': '<path d="M10.5 3.5 12.4 8.6 17.5 10.5 12.4 12.4 10.5 17.5 8.6 12.4 3.5 10.5 8.6 8.6 10.5 3.5z" fill="url(#lmGViolet)"/><path d="M18.5 3.5 19.3 5.7 21.5 6.5 19.3 7.3 18.5 9.5 17.7 7.3 15.5 6.5 17.7 5.7 18.5 3.5z" fill="url(#lmGGold)"/><circle cx="17.5" cy="18" r="2" fill="url(#lmGCyan)"/>',

    'git-branch': '<path d="M6 6v12M18 8.5A6.5 6.5 0 0 1 8 15" fill="none" stroke="url(#lmGTeal)" stroke-width="2.2" stroke-linecap="round"/><circle cx="6" cy="5.5" r="2.8" fill="url(#lmGCyan)"/><circle cx="18" cy="6.5" r="2.8" fill="url(#lmGAmber)"/><circle cx="6" cy="18.5" r="2.8" fill="url(#lmGEmerald)"/>',

    'compass': '<circle cx="12" cy="12" r="9.5" fill="url(#lmGEmerald)"/><circle cx="12" cy="12" r="6.8" fill="#0f172a" fill-opacity="0.28"/><polygon points="16.2 7.8 13.8 13.8 10.2 10.2" fill="url(#lmGRose)"/><polygon points="7.8 16.2 10.2 10.2 13.8 13.8" fill="#ffffff"/>',

    'globe': '<circle cx="12" cy="12" r="9.5" fill="url(#lmGSky)"/><path d="M8.5 5.2c1.2 1.2 1.8 2.8.8 4.2-.8 1-2.5 1.2-3 2.6-.5 1.3.7 2.8 1.5 3.8.5.7.5 1.8.2 2.7a9.5 9.5 0 0 0 8.5-1.5c-.5-1.5-2-2.2-2.5-3.6-.5-1.4.8-2.8 2-3.5 1.1-.6 2.5-.5 3.4-1.2A9.5 9.5 0 0 0 8.5 5.2z" fill="url(#lmGEmerald)"/>',

    'command': '<path d="M15 6v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3V6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3z" fill="none" stroke="url(#lmGViolet)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="12" cy="12" r="1.5" fill="#fde047"/>',

    'upload': '<rect x="3" y="15" width="18" height="6" rx="2" fill="url(#lmGTeal)"/><path d="M12 3.2 17.2 8.5H14v6h-4v-6H6.8L12 3.2z" fill="url(#lmGAmber)"/>',

    'download': '<rect x="3" y="15" width="18" height="6" rx="2" fill="url(#lmGEmerald)"/><path d="M12 14.5 6.8 9.2H10v-6h4v6h3.2L12 14.5z" fill="url(#lmGCyan)"/>',

    'minimize': '<path d="M8 3.5v3a1.5 1.5 0 0 1-1.5 1.5h-3M20.5 8h-3A1.5 1.5 0 0 1 16 6.5v-3" fill="none" stroke="url(#lmGPink)" stroke-width="2.4" stroke-linecap="round"/><path d="M3.5 16h3A1.5 1.5 0 0 1 8 17.5v3M16 20.5v-3a1.5 1.5 0 0 1 1.5-1.5h3" fill="none" stroke="url(#lmGCyan)" stroke-width="2.4" stroke-linecap="round"/>',

    'smartphone': '<rect x="5" y="2" width="14" height="20" rx="3" fill="url(#lmGSky)"/><rect x="7" y="4.5" width="10" height="12.5" rx="1.2" fill="#0f172a" fill-opacity="0.35"/><circle cx="12" cy="19.2" r="1.2" fill="#fde047"/>',

    'users': '<circle cx="9" cy="7.5" r="3.6" fill="url(#lmGPink)"/><path d="M2.5 20.5v-2a4.5 4.5 0 0 1 4.5-4.5h4a4.5 4.5 0 0 1 4.5 4.5v2H2.5z" fill="url(#lmGViolet)"/><circle cx="16.8" cy="8.2" r="2.8" fill="url(#lmGAmber)"/><path d="M16.5 14.2a4.3 4.3 0 0 1 5 4.3v2h-4.2" fill="url(#lmGAmber)"/>',

    'sun-moon': '<circle cx="12" cy="12" r="4.8" fill="url(#lmGGold)"/><path d="M12 2.2v2.2M12 19.6v2.2M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.2 12h2.2M19.6 12h2.2M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6" stroke="url(#lmGAmber)" stroke-width="2.1" stroke-linecap="round"/>',

    'help-circle': '<circle cx="12" cy="12" r="9.5" fill="url(#lmGSky)"/><path d="M9.3 9.2a2.8 2.8 0 0 1 5.4.9c0 1.8-2.7 2.5-2.7 3.8" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="17.2" r="1.3" fill="#fde047"/>',

    'message-square': '<path d="M20.5 4.5a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H7l-4.5 3.5V6.5a2 2 0 0 1 2-2h16z" fill="url(#lmGEmerald)"/><circle cx="8" cy="11.5" r="1.3" fill="#ffffff"/><circle cx="12" cy="11.5" r="1.3" fill="#ffffff"/><circle cx="16" cy="11.5" r="1.3" fill="#fef08a"/>',

    'log-out': '<path d="M10 3.5H5.5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2H10" fill="none" stroke="url(#lmGRose)" stroke-width="2.4" stroke-linecap="round"/><path d="M16 7.5 21 12l-5 4.5v-3H9v-3h7v-3z" fill="url(#lmGAmber)"/>',

    'chevron-right': '<path d="m9 18 6-6-6-6" fill="none" stroke="url(#lmGTeal)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',

    'chevrons-up-down': '<path d="m7 9 5-5 5 5" fill="none" stroke="url(#lmGCyan)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="m7 15 5 5 5-5" fill="none" stroke="url(#lmGTeal)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',

    'arrow-up-right': '<path d="M7 17 17 7M9 7h8v8" fill="none" stroke="url(#lmGRose)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>',

    'arrow-down-left': '<path d="M17 7 7 17M15 17H7V9" fill="none" stroke="url(#lmGEmerald)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>',

    'alert-triangle': '<path d="M10.4 3.4a1.8 1.8 0 0 1 3.2 0l8 14.5A1.8 1.8 0 0 1 20 20.5H4a1.8 1.8 0 0 1-1.6-2.6l8-14.5z" fill="url(#lmGAmber)"/><path d="M12 9v4.5" stroke="#ffffff" stroke-width="2.3" stroke-linecap="round"/><circle cx="12" cy="17" r="1.3" fill="#ffffff"/>',

    'check-circle': '<circle cx="12" cy="12" r="9.5" fill="url(#lmGEmerald)"/><path d="m8.2 12.2 2.6 2.6 5.4-5.6" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',

    'map': '<polygon points="2.5 6.2 8.8 3.2 15.2 6.2 21.5 3.2 21.5 17.8 15.2 20.8 8.8 17.8 2.5 20.8" fill="url(#lmGTeal)"/><polygon points="8.8 3.2 15.2 6.2 15.2 20.8 8.8 17.8" fill="url(#lmGSky)"/><circle cx="15" cy="10" r="2.2" fill="url(#lmGRose)"/>',

    'hotel': '<rect x="4" y="2.5" width="16" height="19" rx="2.5" fill="url(#lmGIndigo)"/><rect x="7" y="5.5" width="2.5" height="2.2" rx="0.5" fill="#fde047"/><rect x="11" y="5.5" width="2.5" height="2.2" rx="0.5" fill="#fde047"/><rect x="15" y="5.5" width="2.5" height="2.2" rx="0.5" fill="#fde047"/><rect x="7" y="9.8" width="2.5" height="2.2" rx="0.5" fill="#67e8f9"/><rect x="11" y="9.8" width="2.5" height="2.2" rx="0.5" fill="#67e8f9"/><rect x="15" y="9.8" width="2.5" height="2.2" rx="0.5" fill="#67e8f9"/><path d="M9 21.5v-5a3 3 0 0 1 6 0v5H9z" fill="url(#lmGGold)"/>',

    'lightbulb': '<path d="M12 2.5a6.5 6.5 0 0 0-4.2 11.4c.7.6 1.2 1.4 1.3 2.3h5.8c.1-.9.6-1.7 1.3-2.3A6.5 6.5 0 0 0 12 2.5z" fill="url(#lmGGold)"/><rect x="9" y="17.2" width="6" height="2" rx="0.8" fill="url(#lmGSlate)"/><rect x="10" y="20" width="4" height="1.8" rx="0.8" fill="url(#lmGSlate)"/>',

    'luggage': '<path d="M9.5 6V3.5A1.5 1.5 0 0 1 11 2h2a1.5 1.5 0 0 1 1.5 1.5V6" fill="none" stroke="url(#lmGSlate)" stroke-width="2.2"/><rect x="5.5" y="6" width="13" height="14" rx="2.8" fill="url(#lmGCyan)"/><rect x="8.5" y="8.5" width="7" height="2" rx="1" fill="url(#lmGGold)"/><circle cx="8.5" cy="20.5" r="1.5" fill="#f59e0b"/><circle cx="15.5" cy="20.5" r="1.5" fill="#f59e0b"/>',

    'coffee': '<path d="M3.5 8.5h13.5v7.5a4.8 4.8 0 0 1-4.8 4.8H8.3a4.8 4.8 0 0 1-4.8-4.8V8.5z" fill="url(#lmGAmber)"/><path d="M17 9.5h2a2.5 2.5 0 0 1 0 5h-2" fill="none" stroke="url(#lmGGold)" stroke-width="2.2"/><path d="M6.5 3.2v2.6M10.2 2.5v3.3M13.8 3.2v2.6" stroke="#fde047" stroke-width="1.8" stroke-linecap="round"/>',

    'cpu': '<path d="M9 2v2.5M15 2v2.5M9 19.5V22M15 19.5V22M2 9h2.5M2 15h2.5M19.5 9H22M19.5 15H22" stroke="url(#lmGGold)" stroke-width="2.1" stroke-linecap="round"/><rect x="4.5" y="4.5" width="15" height="15" rx="3" fill="url(#lmGViolet)"/><rect x="8.5" y="8.5" width="7" height="7" rx="1.5" fill="url(#lmGCyan)"/>',

    'code': '<path d="m8 6.5-5.5 5.5 5.5 5.5" fill="none" stroke="url(#lmGCyan)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/><path d="m16 6.5 5.5 5.5-5.5 5.5" fill="none" stroke="url(#lmGBlue)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/><path d="m13.5 5-3 14" stroke="url(#lmGAmber)" stroke-width="2.2" stroke-linecap="round"/>',

    'layers': '<polygon points="12 2.5 21.5 7 12 11.5 2.5 7" fill="url(#lmGEmerald)"/><path d="m3.5 12 8.5 4.2 8.5-4.2" fill="none" stroke="url(#lmGCyan)" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/><path d="m3.5 16.8 8.5 4.2 8.5-4.2" fill="none" stroke="url(#lmGViolet)" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>',

    'atom': '<ellipse cx="12" cy="12" rx="9.5" ry="4.2" transform="rotate(45 12 12)" fill="none" stroke="url(#lmGCyan)" stroke-width="2"/><ellipse cx="12" cy="12" rx="9.5" ry="4.2" transform="rotate(-45 12 12)" fill="none" stroke="url(#lmGBlue)" stroke-width="2"/><circle cx="12" cy="12" r="2.6" fill="url(#lmGGold)"/>',

    'brain': '<path d="M12 4.5a3.2 3.2 0 0 0-6.2.4 3.8 3.8 0 0 0-2.5 5.5 3.8 3.8 0 0 0 .5 6.2A3.8 3.8 0 0 0 12 18V4.5z" fill="url(#lmGPink)"/><path d="M12 4.5a3.2 3.2 0 0 1 6.2.4 3.8 3.8 0 0 1 2.5 5.5 3.8 3.8 0 0 1-.5 6.2A3.8 3.8 0 0 1 12 18V4.5z" fill="url(#lmGViolet)"/><path d="M12 5v13M8.5 9.5c1 0 1.8.8 1.8 1.8M15.5 9.5c-1 0-1.8.8-1.8 1.8" fill="none" stroke="#ffffff" stroke-width="1.4" stroke-linecap="round" opacity="0.8"/>',

    'bot': '<path d="M12 7.5V4H9" fill="none" stroke="url(#lmGCyan)" stroke-width="2" stroke-linecap="round"/><circle cx="9" cy="4" r="1.4" fill="#fde047"/><rect x="4" y="7.5" width="16" height="12.5" rx="3.2" fill="url(#lmGPink)"/><rect x="1.5" y="11.5" width="2.5" height="4.5" rx="1" fill="url(#lmGCyan)"/><rect x="20" y="11.5" width="2.5" height="4.5" rx="1" fill="url(#lmGCyan)"/><circle cx="9.2" cy="13.5" r="1.7" fill="#ffffff"/><circle cx="14.8" cy="13.5" r="1.7" fill="#ffffff"/><rect x="9.5" y="16.8" width="5" height="1.3" rx="0.6" fill="#fef08a"/>',

    'timer': '<rect x="9.2" y="2" width="5.6" height="2.4" rx="1" fill="url(#lmGGold)"/><circle cx="12" cy="13.5" r="8.2" fill="url(#lmGCyan)"/><circle cx="12" cy="13.5" r="5.6" fill="#0f172a" fill-opacity="0.28"/><path d="M12 13.5 15.2 10.3" stroke="#fde047" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="13.5" r="1.4" fill="#ffffff"/>'
  };

  /* Semantic tone + GPU kinetic choreography for every icon */
  var META = {
    'brand':            { tone: 'teal',    anim: 'spark' },
    'dashboard':        { tone: 'teal',    anim: 'grid' },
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
    'timer':            { tone: 'cyan',    anim: 'float' }
  };

  function _buildDefs(body) {
    var used = {};
    var m;
    var re = /url\(#([a-zA-Z0-9_-]+)\)/g;
    while ((m = re.exec(body)) !== null) {
      used[m[1]] = true;
    }
    var keys = Object.keys(used);
    if (!keys.length) return '';
    var out = '<defs>';
    for (var i = 0; i < keys.length; i++) {
      var id = keys[i];
      var stops = GRADS[id];
      if (!stops) continue;
      out += '<linearGradient id="' + id + '" x1="0" y1="0" x2="24" y2="24" gradientUnits="userSpaceOnUse">';
      for (var j = 0; j < stops.length; j++) {
        out += '<stop offset="' + stops[j][0] + '" stop-color="' + stops[j][1] + '"/>';
      }
      out += '</linearGradient>';
    }
    return out + '</defs>';
  }

  function meta(name) {
    return META[name] || { tone: 'teal', anim: 'float' };
  }

  function svg(name, opts) {
    var body = ICONS[name];
    if (!body) return '';
    opts = opts || {};
    var m = meta(name);
    var anim = opts.anim || m.anim;
    var tone = opts.tone || m.tone;
    var size = Number(opts.size) || 18;
    var cls = 'lm-ico lm-ico-color lm-anim-' + anim + (tone ? ' lm-tone-' + tone : '') + (opts.className ? ' ' + opts.className : '');
    var aria = opts.label ? 'aria-label="' + String(opts.label).replace(/"/g, '&quot;') + '"' : 'aria-hidden="true"';
    var defs = _buildDefs(body);
    return '<svg class="' + cls + '" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" ' + aria + '>' + defs + body + '</svg>';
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
      if (!name || !ICONS[name]) return;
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
    return Object.keys(ICONS);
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
