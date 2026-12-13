/**
 * LedgerMate – Colorful Emoji Menu & Module Icon System
 * Keeps the official LedgerMate gradient brand mark ('brand') while rendering
 * vibrant, intuitive, full-color emoji icons across every menu, tab, button, and card.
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

  var EMOJIS = {
    'dashboard':        '🏠',
    'transactions':     '💸',
    'analytics':        '📈',
    'trending-up':      '💹',
    'modules':          '🧩',
    'layout-grid':      '💠',
    'list':             '📋',
    'loans':            '💰',
    'handshake':        '🤝',
    'credit-card':      '💳',
    'wallet':           '👛',
    'landmark':         '🏦',
    'building':         '🏢',
    'target':           '🎯',
    'repeat':           '🔄',
    'refresh-cw':       '🔄',
    'file-text':        '📄',
    'template':         '🧾',
    'receipt':          '🧾',
    'percent':          '🧮',
    'file-spreadsheet': '📑',
    'briefcase':        '💼',
    'gem':              '💎',
    'shield':           '🛡️',
    'shield-check':     '🛡️',
    'lock':             '🔒',
    'coins':            '🪙',
    'plane':            '✈️',
    'bike':             '🏍️',
    'book':             '📚',
    'search':           '🔍',
    'bell':             '🔔',
    'cloud':            '☁️',
    'eye':              '👁️',
    'mic':              '🎙️',
    'plus':             '➕',
    'more':             '⋯',
    'menu':             '🗂️',
    'pencil':           '✏️',
    'scissors':         '✂️',
    'trash':            '🗑️',
    'settings':         '⚙️',
    'zap':              '⚡',
    'calculator':       '🧮',
    'calendar':         '📅',
    'calendar-check':   '🗓️',
    'calendar-clock':   '⏰',
    'scale':            '⚖️',
    'award':            '🏅',
    'trophy':           '🏆',
    'package':          '📦',
    'pie-chart':        '📊',
    'note':             '📝',
    'sliders':          '🎛️',
    'tag':              '🏷️',
    'check':            '✅',
    'clock':            '🕒',
    'star':             '⭐',
    'flame':            '🔥',
    'sparkles':         '✨',
    'git-branch':       '🔀',
    'compass':          '🧭',
    'globe':            '🌐',
    'command':          '⌨️',
    'upload':           '📤',
    'download':         '📲',
    'minimize':         '🗜️',
    'smartphone':       '📱',
    'users':            '👥',
    'sun-moon':         '🌗',
    'help-circle':      '❓',
    'message-square':   '💬',
    'log-out':          '🚪',
    'chevron-right':    '▸',
    'chevrons-up-down': '↕️',
    'arrow-up-right':   '↗️',
    'arrow-down-left':  '↙️',
    'alert-triangle':   '⚠️',
    'check-circle':     '✅',
    'map':              '🗺️',
    'hotel':            '🏨',
    'lightbulb':        '💡',
    'luggage':          '🎒',
    'coffee':           '☕',
    'cpu':              '🖥️',
    'code':             '💻',
    'layers':           '📑',
    'atom':             '⚛️',
    'brain':            '🧠',
    'bot':              '🤖',
    'timer':            '⏱️'
  };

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

    var emoji = EMOJIS[name];
    if (!emoji) return '';
    var fontPx = Math.max(11, Math.round(size * 0.96));
    var eCls = 'lm-ico lm-ico-emoji lm-anim-' + anim + (tone ? ' lm-tone-' + tone : '') + (opts.className ? ' ' + opts.className : '');
    return '<span class="' + eCls + '" role="img" style="font-size:' + fontPx + 'px;line-height:1;" ' + aria + '>' + emoji + '</span>';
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
      if (!name || (name !== 'brand' && !EMOJIS[name])) return;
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
    return ['brand'].concat(Object.keys(EMOJIS));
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
