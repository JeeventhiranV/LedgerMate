#!/usr/bin/env node
/**
 * LedgerMate – Headless Chromium Boot & Service Worker CI Smoke Test
 * Serves target site directory (`.`, `_site`, or CLI arg), boots Chromium via CDP,
 * verifies:
 *  1) index.html cold boot redirects cleanly to login.html & dismisses loader
 *  2) index.html authenticated boot completes LM_StartApp, shows #app, dismisses loader
 *  3) service-worker.js activates cleanly with 0 runtime JS exceptions
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const net = require('net');
const crypto = require('crypto');
const { spawn, execSync } = require('child_process');

const ROOT = path.resolve(process.argv[2] || process.env.SMOKE_DIR || '.');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml'
};

function findBrowser() {
  const explicit = process.env.CHROME_BIN;
  if (explicit && fs.existsSync(explicit)) return explicit;
  const candidates = [
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/snap/bin/chromium',
    '/usr/bin/brave-browser',
    '/usr/bin/microsoft-edge'
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  try {
    return execSync('which google-chrome google-chrome-stable chromium chromium-browser brave-browser 2>/dev/null | head -n 1', { encoding: 'utf8' }).trim();
  } catch (_) {
    return '';
  }
}

function httpRequestJson(port, reqPath, method = 'GET') {
  return new Promise((res, rej) => {
    const req = http.request({ hostname: '127.0.0.1', port, path: reqPath, method }, r => {
      let d = '';
      r.on('data', c => d += c);
      r.on('end', () => {
        try { res(JSON.parse(d)); } catch (e) { rej(e); }
      });
    });
    req.on('error', rej);
    req.setTimeout(1500, () => req.destroy(new Error('timeout')));
    req.end();
  });
}

async function launchChromeAndGetTarget(browserBin, userDir, headlessFlag) {
  let stderrTail = '';
  let exitedEarly = null;
  let boundPort = 0;

  const chrome = spawn(browserBin, [
    headlessFlag,
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu',
    '--disable-software-rasterizer',
    '--remote-debugging-port=0',
    '--remote-allow-origins=*',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--disable-extensions',
    '--mute-audio',
    '--window-size=1280,800',
    `--user-data-dir=${userDir}`,
    'about:blank'
  ], { stdio: ['ignore', 'ignore', 'pipe'] });

  chrome.stderr.on('data', chunk => {
    const txt = chunk.toString('utf8');
    stderrTail = (stderrTail + txt).slice(-2000);
    const m = txt.match(/DevTools listening on ws:\/\/[^:]+:(\d+)\//);
    if (m && !boundPort) boundPort = Number(m[1]);
  });
  chrome.on('exit', (code, signal) => {
    exitedEarly = `code=${code} signal=${signal}`;
  });

  const activePortFile = path.join(userDir, 'DevToolsActivePort');
  for (let i = 0; i < 75; i++) {
    if (exitedEarly) break;
    if (!boundPort && fs.existsSync(activePortFile)) {
      try {
        const firstLine = fs.readFileSync(activePortFile, 'utf8').split(/\r?\n/)[0].trim();
        if (/^\d+$/.test(firstLine)) boundPort = Number(firstLine);
      } catch {}
    }
    if (boundPort > 0) {
      try {
        let targets = await httpRequestJson(boundPort, '/json/list', 'GET');
        if (!Array.isArray(targets) || !targets.some(t => t.type === 'page' && t.webSocketDebuggerUrl)) {
          try {
            const created = await httpRequestJson(boundPort, '/json/new?about:blank', 'PUT');
            if (created && created.webSocketDebuggerUrl) targets = [created];
          } catch {
            try {
              const createdGet = await httpRequestJson(boundPort, '/json/new?about:blank', 'GET');
              if (createdGet && createdGet.webSocketDebuggerUrl) targets = [createdGet];
            } catch {}
          }
        }
        const pageTarget = Array.isArray(targets)
          ? (targets.find(t => t.type === 'page' && t.webSocketDebuggerUrl) || targets.find(t => t.webSocketDebuggerUrl))
          : null;
        if (pageTarget) return { chrome, pageTarget };
      } catch {}
    }
    await new Promise(r => setTimeout(r, 200));
  }

  try { chrome.kill('SIGKILL'); } catch {}
  throw new Error(`(${headlessFlag}) CDP unavailable${exitedEarly ? ' [exit ' + exitedEarly + ']' : ''}${stderrTail ? ': ' + stderrTail.trim() : ''}`);
}

function connectWs(wsUrl) {
  return new Promise((resolve, reject) => {
    const u = new URL(wsUrl);
    const sock = net.createConnection(Number(u.port), u.hostname, () => {
      sock.write(`GET ${u.pathname} HTTP/1.1\r\nHost: ${u.host}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${crypto.randomBytes(16).toString('base64')}\r\nSec-WebSocket-Version: 13\r\n\r\n`);
    });
    let upgraded = false;
    let buf = Buffer.alloc(0);
    const listeners = [];
    sock.on('data', chunk => {
      buf = Buffer.concat([buf, chunk]);
      if (!upgraded) {
        const idx = buf.indexOf('\r\n\r\n');
        if (idx === -1) return;
        upgraded = true;
        buf = buf.slice(idx + 4);
        resolve({
          send(obj) {
            const payload = Buffer.from(JSON.stringify(obj), 'utf8');
            const mask = crypto.randomBytes(4);
            const header = payload.length < 126
              ? Buffer.from([0x81, 0x80 | payload.length, mask[0], mask[1], mask[2], mask[3]])
              : (() => { const b = Buffer.alloc(8); b[0] = 0x81; b[1] = 0x80 | 126; b.writeUInt16BE(payload.length, 2); mask.copy(b, 4); return b; })();
            const masked = Buffer.alloc(payload.length);
            for (let i = 0; i < payload.length; i++) masked[i] = payload[i] ^ mask[i % 4];
            sock.write(Buffer.concat([header, masked]));
          },
          onMsg(fn) { listeners.push(fn); },
          close() { try { sock.destroy(); } catch {} }
        });
      }
      while (buf.length >= 2) {
        const b1 = buf[0], b2 = buf[1], masked = (b2 & 0x80) !== 0;
        let len = b2 & 0x7f, offset = 2;
        if (len === 126) { if (buf.length < 4) break; len = buf.readUInt16BE(2); offset = 4; }
        else if (len === 127) { if (buf.length < 10) break; len = Number(buf.readBigUInt64BE(2)); offset = 10; }
        if (masked) offset += 4;
        if (buf.length < offset + len) break;
        const payload = buf.slice(offset, offset + len);
        buf = buf.slice(offset + len);
        if ((b1 & 0x0f) === 0x08) { sock.end(); break; }
        if ((b1 & 0x0f) === 0x01) {
          try { const m = JSON.parse(payload.toString('utf8')); listeners.forEach(fn => fn(m)); } catch {}
        }
      }
    });
    sock.on('error', reject);
  });
}

(async () => {
  const browserBin = findBrowser();
  if (!browserBin) {
    console.warn('⚠️ No Chromium/Chrome binary found — skipping headless smoke test.');
    process.exit(0);
  }

  const server = http.createServer((req, res) => {
    const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
    let filePath = path.join(ROOT, urlPath === '/' ? 'index.html' : urlPath);
    if (!filePath.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
    if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) filePath = path.join(filePath, 'index.html');
    if (!fs.existsSync(filePath)) { res.writeHead(404); return res.end('Not found'); }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  });

  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const userDir = '/tmp/lm_ci_smoke_' + process.pid;
  fs.mkdirSync(userDir, { recursive: true });

  let chrome = null;
  let ws = null;
  try {
    let pageTarget = null;
    const launchErrors = [];
    for (const flag of ['--headless=new', '--headless']) {
      const attemptDir = path.join(userDir, flag.replace(/[^a-z0-9]/gi, '_'));
      fs.mkdirSync(attemptDir, { recursive: true });
      try {
        const res = await launchChromeAndGetTarget(browserBin, attemptDir, flag);
        chrome = res.chrome;
        pageTarget = res.pageTarget;
        break;
      } catch (e) {
        launchErrors.push(e.message);
      }
    }
    if (!pageTarget || !chrome) {
      throw new Error('Headless Chromium failed to expose CDP target -> ' + launchErrors.join(' | '));
    }

    ws = await connectWs(pageTarget.webSocketDebuggerUrl);
    let msgId = 0;
    const pending = new Map();
    const exceptions = [];
    ws.onMsg(m => {
      if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
      else if (m.method === 'Runtime.exceptionThrown') {
        exceptions.push(m.params.exceptionDetails.text + ' ' + (m.params.exceptionDetails.exception?.description || ''));
      }
    });
    function cdp(method, params = {}, ms = 8000) {
      return new Promise(res => {
        const id = ++msgId;
        const t = setTimeout(() => { pending.delete(id); res({ timeout: true }); }, ms);
        pending.set(id, v => { clearTimeout(t); res(v); });
        ws.send({ id, method, params });
      });
    }
    await cdp('Runtime.enable');
    await cdp('Page.enable');

    // 1. Cold boot -> redirect cleanly to login.html with loader dismissed
    await cdp('Page.navigate', { url: `http://127.0.0.1:${port}/index.html` }, 6000);
    let cold = null;
    for (let i = 0; i < 28; i++) {
      await new Promise(r => setTimeout(r, 500));
      const r = await cdp('Runtime.evaluate', {
        returnByValue: true,
        expression: `({path:location.pathname, loader:!!document.getElementById('lmPageLoader'), btn:!!document.getElementById('signinBtn')})`
      }, 2000);
      const v = r?.result?.result?.value;
      if (v && v.path.endsWith('/login.html') && !v.loader && v.btn) { cold = v; break; }
    }
    if (!cold) throw new Error('Cold boot failed to reach interactive /login.html with loader dismissed');
    console.log('✅ Smoke 1 Passed (Cold redirect to login.html):', JSON.stringify(cold));

    // 2. Authenticated boot -> #app visible, page rendered, loader gone, SW active
    await cdp('Runtime.evaluate', {
      expression: `localStorage.setItem('lm_sync_mode', 'offline'); localStorage.setItem('lm_session', JSON.stringify({userId:'ci_smoke_1',username:'ci@ledgermate.app',displayName:'CI User',role:'user',loginAt:Date.now()}));`
    });
    await cdp('Page.navigate', { url: `http://127.0.0.1:${port}/index.html` }, 6000);
    let authBoot = null;
    for (let i = 0; i < 36; i++) {
      await new Promise(r => setTimeout(r, 500));
      const r = await cdp('Runtime.evaluate', {
        returnByValue: true,
        expression: `({db:!!window.LM_DB_READY, app:document.getElementById('app')?.style.display, loader:!!document.getElementById('lmPageLoader'), page:window._currentActivePage, boot:!!window._lmBootPageRendered})`
      }, 2000);
      const v = r?.result?.result?.value;
      if (v && v.db && v.app === 'flex' && !v.loader && v.boot) { authBoot = v; break; }
    }
    if (!authBoot) throw new Error('Authenticated boot failed to render dashboard and dismiss loader');

    let swStates = [];
    for (let i = 0; i < 30; i++) {
      const swRegs = await cdp('Runtime.evaluate', {
        awaitPromise: true,
        returnByValue: true,
        expression: `navigator.serviceWorker.getRegistrations().then(rs => rs.map(r => r.active?.state || r.waiting?.state || r.installing?.state || 'none'))`
      }, 3000);
      swStates = swRegs?.result?.result?.value || [];
      if (swStates.includes('activated')) break;
      await new Promise(r => setTimeout(r, 400));
    }
    if (!swStates.includes('activated')) {
      throw new Error('Service Worker failed to reach activated state: ' + JSON.stringify(swStates));
    }

    // 3. Mobile viewport layout & Profile modal icon/avatar verification
    await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }, 3000);
    await new Promise(r => setTimeout(r, 300));
    const uiCheck = await cdp('Runtime.evaluate', {
      awaitPromise: true,
      returnByValue: true,
      expression: `(async function(){
        var overflow = document.documentElement.scrollWidth - window.innerWidth;
        var chip = document.getElementById('topbarUserChip');
        var theme = document.documentElement.getAttribute('data-theme');
        var topbar = document.getElementById('topbar');
        var topbarBg = topbar ? getComputedStyle(topbar).backgroundColor : '';
        var menuSvg = document.querySelector('#menuBtn svg');
        var menuColor = menuSvg ? getComputedStyle(menuSvg).color : '';
        var qa = document.querySelector('.lm-qa-add .lm-qa-circle-ref');
        var qaBg = qa ? getComputedStyle(qa).backgroundColor : '';

        // Dashboard hero position (ensure no huge blank top gap above navy band)
        var tbRect = topbar ? topbar.getBoundingClientRect() : { bottom: 0 };
        var navyBand = document.querySelector('.lm-home-navy-band');
        var heroGap = navyBand ? Math.round(navyBand.getBoundingClientRect().top - tbRect.bottom) : 0;

        // Round-trip navigation + More + Separated Profile + Settings + Topbar Icon Persistence
        if (window.showPage) window.showPage('trips');
        await new Promise(function(r){ setTimeout(r, 40); });
        if (window.showPage) window.showPage('more');
        if (window.LM_renderMorePage) await window.LM_renderMorePage();
        await new Promise(function(r){ setTimeout(r, 40); });
        var moreHost = document.getElementById('moreHubContent');
        var moreCards = moreHost ? moreHost.querySelectorAll('.lm-more-card-item').length : 0;
        var moreSvgs = moreHost ? moreHost.querySelectorAll('.lm-more-item-ico svg').length : 0;
        var moreOverflow = document.documentElement.scrollWidth - window.innerWidth;

        if (window.showPage) window.showPage('profile');
        if (window.LM_renderProfilePage) await window.LM_renderProfilePage('view');
        await new Promise(function(r){ setTimeout(r, 40); });
        var hasProfViewLogout = !!document.getElementById('lmProfLogoutBtn');
        var profHasDarkToggle = !!(document.getElementById('profilePageContent')?.textContent || '').includes('Dark Mode');
        if (window.LM_renderProfilePage) await window.LM_renderProfilePage('edit');
        await new Promise(function(r){ setTimeout(r, 40); });
        var hasProfForm = !!document.getElementById('lmProfEditForm');

        if (window.showPage) window.showPage('settings');
        if (window.LM_renderSettingsPage) await window.LM_renderSettingsPage('main');
        await new Promise(function(r){ setTimeout(r, 80); });
        var setHost = document.getElementById('settingsPageContent');
        var setSvgs = setHost ? setHost.querySelectorAll('.lm-settings-row-ico svg').length : 0;
        var setOverflow = document.documentElement.scrollWidth - window.innerWidth;
        if (window.LM_renderSettingsPage) await window.LM_renderSettingsPage('backup');
        await new Promise(function(r){ setTimeout(r, 40); });
        var hasBackupBtn = !!document.getElementById('lmSetCloudNow');

        // Return to Dashboard and verify TopAppBar right icons did NOT vanish
        if (window.showPage) window.showPage('dashboard');
        await new Promise(function(r){ setTimeout(r, 80); });
        var srchBox = document.querySelector('#topbar .srch-trigger-btn')?.getBoundingClientRect();
        var bellBox = document.getElementById('notifBell')?.getBoundingClientRect();
        var chipBox = document.getElementById('topbarUserChipWrap')?.getBoundingClientRect();
        var srchSvg = !!document.querySelector('#topbar .srch-trigger-btn svg');
        var bellSvg = !!document.querySelector('#topbar #notifBell svg');
        var topbarIconsOk = !!(srchBox && srchBox.width > 10 && bellBox && bellBox.width > 10 && chipBox && chipBox.width > 10 && srchSvg && bellSvg);

        // Expandable 5-action FAB (+) + Android Back dismissal
        var fabBtn = document.getElementById('fabAddTx');
        if (fabBtn) fabBtn.click();
        var fabMenu = document.getElementById('lmFabMenu');
        var fabOpened = !!(fabMenu && fabMenu.classList.contains('open'));
        var fabActionCount = fabMenu ? fabMenu.querySelectorAll('.lm-fab-action').length : 0;
        var fabLabelsOk = fabMenu ? Array.from(fabMenu.querySelectorAll('.lm-fab-action-label')).every(function(el){ return el.textContent.trim().length > 0; }) : false;
        var fabSvgs = fabMenu ? fabMenu.querySelectorAll('.lm-fab-action-ico svg').length : 0;
        var backRes = window.LM_handleAndroidBack ? window.LM_handleAndroidBack() : '';
        var fabClosedOnBack = !!(fabMenu && !fabMenu.classList.contains('open') && backRes === 'handled');

        // Dark Mode Semantic Tokens & Live Theme Switch Check
        if (window.toggleTheme) window.toggleTheme();
        await new Promise(function(r){ setTimeout(r, 50); });
        var darkTheme = document.documentElement.getAttribute('data-theme');
        var darkRootStyle = getComputedStyle(document.documentElement);
        var darkTextVar = darkRootStyle.getPropertyValue('--text').trim();
        var darkInputVar = darkRootStyle.getPropertyValue('--input-bg').trim();
        var darkChartColors = window.LM_getChartThemeColors ? window.LM_getChartThemeColors() : null;
        if (window.toggleTheme) window.toggleTheme();
        await new Promise(function(r){ setTimeout(r, 50); });
        var restoredTheme = document.documentElement.getAttribute('data-theme');
        var lightChartColors = window.LM_getChartThemeColors ? window.LM_getChartThemeColors() : null;

        if (window.LM_ProfileModal && typeof window.LM_ProfileModal.open === 'function') {
          window.LM_ProfileModal.open();
        }
        var modal = document.getElementById('bankProfileModal');
        var bpmAv = document.getElementById('bpmAvatar');
        var rowSvgs = modal ? modal.querySelectorAll('.bpm-row-icon svg').length : 0;
        if (window.LM_ProfileModal && typeof window.LM_ProfileModal.close === 'function') {
          window.LM_ProfileModal.close();
        }
        return {
          overflow: overflow, theme: theme, topbarBg: topbarBg, menuColor: menuColor, qaBg: qaBg,
          heroGap: heroGap, moreCards: moreCards, moreSvgs: moreSvgs, moreOverflow: moreOverflow,
          hasProfViewLogout: hasProfViewLogout, profHasDarkToggle: profHasDarkToggle, hasProfForm: hasProfForm,
          setSvgs: setSvgs, setOverflow: setOverflow, hasBackupBtn: hasBackupBtn,
          topbarIconsOk: topbarIconsOk, fabOpened: fabOpened, fabActionCount: fabActionCount,
          fabLabelsOk: fabLabelsOk, fabSvgs: fabSvgs, fabClosedOnBack: fabClosedOnBack,
          darkTheme: darkTheme, darkTextVar: darkTextVar, darkInputVar: darkInputVar,
          darkChartTick: darkChartColors?.tick || '', restoredTheme: restoredTheme,
          lightChartTick: lightChartColors?.tick || '',
          hasChip: !!chip, hasBpmAvatar: !!bpmAv, rowSvgs: rowSvgs
        };
      })()`
    }, 12000);
    const uiVal = uiCheck?.result?.result?.value;
    const uiErr = uiCheck?.result?.exceptionDetails?.exception?.description || uiCheck?.result?.result?.description || '';
    if (!uiVal || uiVal.overflow > 2 || uiVal.moreOverflow > 2 || uiVal.setOverflow > 2 ||
        uiVal.theme !== 'light' || uiVal.menuColor !== 'rgb(255, 255, 255)' ||
        uiVal.qaBg === 'rgb(255, 255, 255)' || uiVal.heroGap > 32 ||
        uiVal.moreCards < 18 || uiVal.moreSvgs < 18 ||
        !uiVal.hasProfViewLogout || uiVal.profHasDarkToggle || !uiVal.hasProfForm ||
        uiVal.setSvgs < 8 || !uiVal.hasBackupBtn || !uiVal.topbarIconsOk ||
        !uiVal.fabOpened || uiVal.fabActionCount !== 5 || !uiVal.fabLabelsOk || uiVal.fabSvgs < 5 || !uiVal.fabClosedOnBack ||
        uiVal.darkTheme !== 'dark' || uiVal.darkTextVar === '#0f172a' || uiVal.darkInputVar === '#ffffff' ||
        uiVal.restoredTheme !== 'light' || uiVal.darkChartTick === uiVal.lightChartTick ||
        !uiVal.hasChip || !uiVal.hasBpmAvatar || uiVal.rowSvgs < 5) {
      throw new Error('Mobile layout / Dark+Light tokens / TopBar / Profile+Settings+More / 5-Action FAB smoke check failed: ' + JSON.stringify(uiVal) + (uiErr ? ' | err=' + uiErr : '') + ' | ex=' + JSON.stringify(exceptions));
    }

    if (exceptions.length > 0) {
      throw new Error('Uncaught browser exceptions during CI smoke boot: ' + exceptions.join(' | '));
    }
    console.log('✅ Smoke 2 & 3 Passed (Authenticated dashboard, SW activated, mobile UI & Profile icons, 0 exceptions):', JSON.stringify({ ...authBoot, swStates, uiVal }));

    // 3b. Verify Real Pointer Taps under Slow Cloud Latency, 5 FAB Actions, Chart Tabs, 360px/768px/1280px
    await cdp('Emulation.setDeviceMetricsOverride', { width: 360, height: 780, deviceScaleFactor: 2, mobile: true }, 3000);
    await new Promise(r => setTimeout(r, 340));
    const tapCoords = (await cdp('Runtime.evaluate', {
      returnByValue: true,
      expression: `(function(){
        var origGetProf = window.LM_Auth && window.LM_Auth.getProfileDetails;
        if (window.LM_Auth) {
          window.LM_Auth._origGetProfTest = origGetProf;
          window.LM_Auth.getProfileDetails = function(){
            return new Promise(function(res){
              setTimeout(function(){ res({ displayName: 'CI User', email: 'ci@ledgermate.app' }); }, 3500);
            });
          };
        }
        function coords(sel){
          var el = document.querySelector(sel);
          if (!el) return null;
          var rc = el.getBoundingClientRect();
          var cx = rc.left + rc.width / 2, cy = rc.top + rc.height / 2;
          var hit = document.elementFromPoint(cx, cy);
          var svg = el.querySelector('svg');
          return {
            x: cx, y: cy, w: Math.round(rc.width), h: Math.round(rc.height),
            svgW: svg ? Math.round(svg.getBoundingClientRect().width) : 0,
            hitOk: !!(hit && (hit === el || el.contains(hit)))
          };
        }
        return {
          menu: coords('#menuBtn'),
          srch: coords('#topbar .srch-trigger-btn'),
          bell: coords('#notifBell'),
          prof: coords('#topbarUserChipWrap'),
          more: coords('#bnav-more'),
          fab: coords('#fabAddTx')
        };
      })()`
    }, 3000))?.result?.result?.value;
    if (!tapCoords || !tapCoords.menu?.hitOk || tapCoords.menu.svgW < 14 ||
        !tapCoords.srch?.hitOk || tapCoords.srch.svgW < 14 ||
        !tapCoords.bell?.hitOk || tapCoords.bell.svgW < 14 ||
        !tapCoords.prof?.hitOk || !tapCoords.more?.hitOk || !tapCoords.fab?.hitOk) {
      throw new Error('Topbar / BottomNav / FAB hit-target check failed at 360px: ' + JSON.stringify(tapCoords));
    }
    async function dispatchTap(pt) {
      await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: pt.x, y: pt.y, button: 'left', clickCount: 1 }, 2000);
      await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pt.x, y: pt.y, button: 'left', clickCount: 1 }, 2000);
    }
    // Tap + FAB at coordinates -> must open Speed-Dial menu immediately and visibly
    await dispatchTap(tapCoords.fab);
    await new Promise(r => setTimeout(r, 380));
    const fabTapRes = (await cdp('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        var m = document.getElementById('lmFabMenu');
        if (!m) return null;
        var itemStats = Array.from(m.querySelectorAll('.lm-fab-action')).map(function(a){
          var rc = a.getBoundingClientRect();
          return { op: getComputedStyle(a).opacity, w: Math.round(rc.width), h: Math.round(rc.height), top: Math.round(rc.top) };
        });
        return {
          open: m.classList.contains('open'),
          opac: getComputedStyle(m).opacity,
          itemsVisible: itemStats.length === 5 && itemStats.every(function(s){ return Number(s.op) >= 0.9 && s.w > 80 && s.top >= 0; }),
          itemStats: itemStats
        };
      })()`
    }, 2000))?.result?.result?.value;
    await dispatchTap(tapCoords.fab); // close via second tap
    await new Promise(r => setTimeout(r, 40));
    // Tap More at coordinates -> must render #page-more IMMEDIATELY even while getProfileDetails waits 3.5s
    await dispatchTap(tapCoords.more);
    const moreTapRes = (await cdp('Runtime.evaluate', {
      returnByValue: true,
      expression: `({ page: document.body.dataset.page, len: (document.getElementById('moreHubContent')?.innerHTML || '').length, cards: document.querySelectorAll('#moreHubContent .lm-more-card-item').length, vis: getComputedStyle(document.getElementById('page-more')).display, opac: getComputedStyle(document.getElementById('page-more')).opacity })`
    }, 2000))?.result?.result?.value;
    // Tap Profile Avatar at coordinates -> must open full-page #page-profile, NOT popup modal
    await dispatchTap(tapCoords.prof);
    const profTapRes = (await cdp('Runtime.evaluate', {
      returnByValue: true,
      expression: `({ page: document.body.dataset.page, bpmOpen: !!document.getElementById('bankProfileModal')?.classList.contains('open'), len: (document.getElementById('profilePageContent')?.innerHTML || '').length, wrapBg: getComputedStyle(document.getElementById('topbarUserChipWrap')).backgroundColor })`
    }, 2000))?.result?.result?.value;
    if (!fabTapRes || !fabTapRes.open || fabTapRes.opac !== '1' || !fabTapRes.itemsVisible ||
        !moreTapRes || moreTapRes.page !== 'more' || moreTapRes.cards < 18 || moreTapRes.vis !== 'block' || moreTapRes.opac !== '1' ||
        !profTapRes || profTapRes.page !== 'profile' || profTapRes.bpmOpen || profTapRes.len < 400 || profTapRes.wrapBg === 'rgb(255, 255, 255)') {
      throw new Error('Real coordinate tap failed (FAB / instant More / full-page Profile): ' + JSON.stringify({ fabTapRes, moreTapRes, profTapRes }));
    }
    await cdp('Runtime.evaluate', { expression: `if (window.LM_Auth && window.LM_Auth._origGetProfTest) window.LM_Auth.getProfileDetails = window.LM_Auth._origGetProfTest;` }, 2000);

    const smallMobCheck = await cdp('Runtime.evaluate', {
      awaitPromise: true,
      returnByValue: true,
      expression: `(async function(){
        var r = {};
        if (window.showPage) window.showPage('dashboard');
        await new Promise(function(res){ setTimeout(res, 220); });
        r.overflow360 = document.documentElement.scrollWidth - window.innerWidth;

        // Edge-to-edge full-bleed Dashboard check (no right gap, no top gap, single privacy label)
        var tb = document.getElementById('topbar')?.getBoundingClientRect();
        var nb = document.querySelector('#page-dashboard .lm-home-navy-band')?.getBoundingClientRect();
        var wsEl = document.querySelector('#page-dashboard .lm-home-white-sheet')?.getBoundingClientRect();
        r.topbarW = tb ? Math.round(tb.width) : 0;
        r.navyW = nb ? Math.round(nb.width) : 0;
        r.navyL = nb ? Math.round(nb.left) : -1;
        r.navyR = nb ? Math.round(nb.right) : 0;
        r.whiteW = wsEl ? Math.round(wsEl.width) : 0;
        r.whiteR = wsEl ? Math.round(wsEl.right) : 0;
        r.heroTopGap = (tb && nb) ? Math.round(nb.top - tb.bottom) : 99;
        var pShow = document.querySelector('#dashHeroPrivacyBtn .privacy-eye-show');
        var pMask = document.querySelector('#dashHeroPrivacyBtn .privacy-eye-mask');
        r.privacySingle = !!(pShow && pMask && getComputedStyle(pShow).display !== 'none' && getComputedStyle(pMask).display === 'none');

        // Quick Actions strip on mobile Dashboard
        document.querySelector('.lm-home-quick-box .lm-qa-add')?.click();
        await new Promise(function(res){ setTimeout(res, 60); });
        var txOvQuick = document.getElementById('addTxOverlay');
        var fabZ = parseInt(getComputedStyle(document.getElementById('fabAddTx')).zIndex || '0', 10) || 0;
        var txZ = txOvQuick ? (parseInt(getComputedStyle(txOvQuick).zIndex || '0', 10) || 0) : 0;
        r.qaAddTx = !!(txOvQuick && getComputedStyle(txOvQuick).display !== 'none' && txZ > fabZ);
        if (typeof window.closeAddTransactionModal === 'function') window.closeAddTransactionModal();
        else if (txOvQuick) txOvQuick.remove();

        document.querySelector('#page-dashboard .lm-home-quick-box .lm-home-text-btn')?.click();
        await new Promise(function(res){ setTimeout(res, 60); });
        r.qaMoreCards = document.querySelectorAll('#moreHubContent .lm-more-card-item').length;
        // Verify More Hub's Budgets card opens dedicated #page-budgets rather than a popup overlay
        document.querySelector('#moreHubContent .lm-more-card-item[data-more-id="budgets"]')?.click();
        await new Promise(function(res){ setTimeout(res, 150); });
        var bPage = document.getElementById('page-budgets');
        r.moreBudgetOpen = !!(bPage && getComputedStyle(bPage).display !== 'none' && document.getElementById('budgetsPageContent')?.children.length);
        if (window.showPage) window.showPage('dashboard');
        await new Promise(function(res){ setTimeout(res, 80); });

        // Dashboard charts switch & verify non-zero canvas sizing
        if (window.LM_DashboardUpgrade && window.LM_DashboardUpgrade.switchDashChartTab) {
          window.LM_DashboardUpgrade.switchDashChartTab('ring');
          await new Promise(function(res){ setTimeout(res, 120); });
          var dCanvas = document.getElementById('categoryDoughnut');
          r.spendW = dCanvas ? Math.round(dCanvas.getBoundingClientRect().width) : 0;
          window.LM_DashboardUpgrade.switchDashChartTab('trend');
          await new Promise(function(res){ setTimeout(res, 120); });
          var tCanvas = document.getElementById('dashMonthlyTrendChart');
          r.trendW = tCanvas ? Math.round(tCanvas.getBoundingClientRect().width) : 0;
          window.LM_DashboardUpgrade.switchDashChartTab('cashflow');
        }

        // 1) Transaction FAB action
        window.LM_FabSpeedDial.execute('transaction');
        await new Promise(function(res){ setTimeout(res, 50); });
        var txOv = document.getElementById('addTxOverlay');
        r.actTx = !!(txOv && getComputedStyle(txOv).display !== 'none');
        if (typeof window.closeAddTransactionModal === 'function') window.closeAddTransactionModal();
        else if (txOv) txOv.classList.remove('show');

        // 2) Loan FAB action -> sheet opens + opens Add Loan modal
        window.LM_FabSpeedDial.execute('loan');
        await new Promise(function(res){ setTimeout(res, 50); });
        var loanSheet = document.querySelector('.lm-m3-sheet .lm-action-sheet-item');
        r.actLoanSheet = !!loanSheet;
        if (loanSheet) loanSheet.click();
        await new Promise(function(res){ setTimeout(res, 90); });
        var loanOv = document.getElementById('addLoanModalOverlay');
        r.actLoanModal = !!loanOv;
        if (typeof window.closeAddLoanModal === 'function') window.closeAddLoanModal();
        else if (loanOv) loanOv.remove();

        // 3) Trip FAB action
        window.LM_FabSpeedDial.execute('trip');
        await new Promise(function(res){ setTimeout(res, 60); });
        var tripOv = document.getElementById('tp_tripModalOverlay');
        r.actTrip = !!tripOv;
        if (tripOv) tripOv.remove();

        // 4) Investment FAB action
        window.LM_FabSpeedDial.execute('investment');
        await new Promise(function(res){ setTimeout(res, 60); });
        var invOv = document.getElementById('invFormModal');
        r.actInv = !!invOv;
        if (window.LM_InvestmentsUI?.closeModal) window.LM_InvestmentsUI.closeModal();
        else if (invOv) invOv.remove();

        // 5) Reminder FAB action (mounts #page-reminders cleanly)
        window.LM_FabSpeedDial.execute('reminder');
        await new Promise(function(res){ setTimeout(res, 160); });
        var remForm = document.getElementById('addReminderForm');
        r.actRem = !!(remForm && document.getElementById('page-reminders')?.classList.contains('active-page'));
        document.querySelectorAll('.modal-overlay.show').forEach(function(m){ m.remove(); });
        if (window.showPage) window.showPage('dashboard');
        await new Promise(function(res){ setTimeout(res, 60); });
        return r;
      })()`
    }, 8000);
    const actVal = smallMobCheck?.result?.result?.value;
    if (!actVal || actVal.overflow360 > 2 || actVal.spendW < 80 || actVal.trendW < 80 ||
        actVal.topbarW !== 360 || actVal.navyL !== 0 || actVal.navyR !== 360 || actVal.navyW !== 360 ||
        actVal.whiteW !== 360 || actVal.whiteR !== 360 || actVal.heroTopGap > 2 ||
        !actVal.privacySingle || !actVal.qaAddTx || actVal.qaMoreCards < 18 || !actVal.moreBudgetOpen ||
        !actVal.actTx || !actVal.actLoanSheet || !actVal.actLoanModal || !actVal.actTrip || !actVal.actInv || !actVal.actRem) {
      throw new Error('5-Action FAB / Chart tab sizing / 360px full-bleed layout verification failed: ' + JSON.stringify(actVal));
    }

    // 3c. Verify Phases 1-5: Scroll-to-Top Reset, Investments Bnav, Unified More, Streamlined Sidebar, Study Topbar Icon, M3 Notif & Omnisearch, Zero Bottom Whitespace
    const phaseCheck = (await cdp('Runtime.evaluate', {
      awaitPromise: true,
      returnByValue: true,
      expression: `(async function(){
        var p = {};
        // 1. Settings Stealth Privacy removed, About LedgerMate icon visible & premium legal view, zero bottom whitespace
        window.showPage('settings');
        await new Promise(r => setTimeout(r, 90));
        p.noSettingsPrivacy = !document.getElementById('lmSetPrivacyRow') && !document.getElementById('lmSetTilePrivacy');
        p.mainPadBottom = getComputedStyle(document.getElementById('main')).paddingBottom;
        p.settingsMinH = getComputedStyle(document.getElementById('page-settings')).minHeight;
        var setWrap = document.querySelector('.lm-settings-wrap');
        p.settingsWrapPadB = setWrap ? getComputedStyle(setWrap).paddingBottom : null;
        var aboutRowBtn = Array.from(document.querySelectorAll('#page-settings .lm-settings-row')).find(b => b.textContent.includes('About LedgerMate'));
        p.aboutIconSvg = !!(aboutRowBtn && aboutRowBtn.querySelector('.lm-settings-row-ico svg'));
        aboutRowBtn?.click();
        await new Promise(r => setTimeout(r, 60));
        p.aboutPremiumOk = !!(document.querySelector('.lm-about-hero-card') && document.querySelector('.lm-about-legal-card')?.textContent?.includes('All Rights Reserved'));

        // 1b. Profile Page top-right Settings corner icon & removed bottom Settings row
        window.showPage('profile');
        await new Promise(r => setTimeout(r, 90));
        var profGear = document.getElementById('lmProfTopSettingsBtn');
        var heroRc = document.querySelector('.lm-prof-hero')?.getBoundingClientRect();
        var gearRc = profGear?.getBoundingClientRect();
        var hasBottomSettingsRow = Array.from(document.querySelectorAll('#page-profile .lm-settings-row-txt')).some(el => el.textContent.trim() === 'App Settings');
        p.profCornerGearOk = !!(profGear && profGear.querySelector('svg') && heroRc && gearRc && gearRc.top <= heroRc.top + 30 && gearRc.right >= heroRc.right - 30 && !hasBottomSettingsRow);

        // 2. Scroll to middle of Dashboard (verify Light mode scrolled topbar stays Navy) then switch page -> must reset scrollY === 0
        window.showPage('dashboard');
        await new Promise(r => setTimeout(r, 120));
        window.scrollTo({ top: 420, behavior: 'instant' });
        await new Promise(r => setTimeout(r, 80));
        var beforeScrollY = window.scrollY;
        var tbScrolled = document.getElementById('topbar');
        p.lightScrollTopbarNavy = getComputedStyle(tbScrolled).backgroundColor === 'rgb(11, 59, 140)';
        document.getElementById('bnav-more')?.click();
        await new Promise(r => setTimeout(r, 120));
        p.scrollBefore = Math.round(beforeScrollY);
        p.scrollAfterNavMore = Math.round(window.scrollY);
        p.moreCatChips = document.querySelectorAll('#lmMoreCatRail .lm-more-cat-chip').length;
        p.moreCardsTotal = document.querySelectorAll('#moreHubContent .lm-more-card-item').length;
        p.moreNoDupes = !document.querySelector('#moreHubContent [data-more-id="profile"], #moreHubContent [data-more-id="settings"], #moreHubContent [data-more-id="app-lock"], #moreHubContent [data-more-id="vault"], #moreHubContent [data-more-id="admin-center"], #moreHubContent [data-more-id="transactions"], #moreHubContent [data-more-id="investments"], #moreHubContent [data-more-id="loans"]');
        // Test mid-page scroll from More to Trips
        window.scrollTo({ top: 380, behavior: 'instant' });
        await new Promise(r => setTimeout(r, 40));
        document.querySelector('#moreHubContent .lm-more-card-item[data-more-page="trips"]')?.click();
        await new Promise(r => setTimeout(r, 120));
        p.scrollAfterTripNav = Math.round(window.scrollY);
        p.tripPageActive = document.body.dataset.page === 'trips';

        // 3. Bottom Nav Investments tab & legacy 'modules' redirect -> 'more'
        p.hasBnavInv = !!document.getElementById('bnav-investments') && !document.getElementById('bnav-modules');
        document.getElementById('bnav-investments')?.click();
        await new Promise(r => setTimeout(r, 90));
        p.invPageActive = document.body.dataset.page === 'investments' && !!document.getElementById('bnav-investments')?.classList.contains('active');
        window.showPage('modules');
        await new Promise(r => setTimeout(r, 60));
        p.modulesRedirectsToMore = document.body.dataset.page === 'more';

        // 4. Streamlined Sidebar & No Duplicate User Dropdown / Topbar Hub
        p.sidebarGroupsCount = document.querySelectorAll('#sidebar .sidebar-nav-group').length;
        p.noDupDropdown = !document.getElementById('userDropdownMenu') && !document.querySelector('.topbar-hub-btn');

        // 5. Study Hub Icon near Search on mobile
        var stBtn = document.getElementById('topbarStudyBtn');
        var srchBtn = document.querySelector('#topbar .srch-trigger-btn');
        var stRc = stBtn ? stBtn.getBoundingClientRect() : null;
        var srRc = srchBtn ? srchBtn.getBoundingClientRect() : null;
        p.studyIconMob = !!(stBtn && srRc && stRc && stRc.width >= 28 && stRc.height >= 28 && Math.round(stRc.right) <= Math.round(srRc.left) + 2 && stBtn.querySelector('svg'));

        // 6. Dedicated Notifications Full Page (replaces popup) + M3 Cobalt active tab
        document.getElementById('notifBell')?.click();
        await new Promise(r => setTimeout(r, 120));
        var notifPageEl = document.getElementById('page-notifications');
        var notifTabBg = getComputedStyle(document.querySelector('#page-notifications .notif-tab.active')).backgroundColor;
        p.notifPageOk = !!(document.body.dataset.page === 'notifications' && !document.getElementById('notifPanel') && notifPageEl && getComputedStyle(notifPageEl).display === 'block' && notifTabBg === 'rgb(15, 92, 232)');

        // 7. Redesigned M3 Omnisearch above FAB
        document.querySelector('#topbar .srch-trigger-btn')?.click();
        await new Promise(r => setTimeout(r, 90));
        var cmdOv = document.getElementById('lm-command-palette');
        var cmdZ = cmdOv ? parseInt(getComputedStyle(cmdOv).zIndex || '0', 10) : 0;
        var fabZ = parseInt(getComputedStyle(document.getElementById('fabAddTx')).zIndex || '0', 10);
        p.cmdRedesignOk = !!(cmdOv && getComputedStyle(cmdOv).display === 'flex' && cmdZ > fabZ && document.querySelector('#lm-command-palette .lm-cmd-prompt-chip') && getComputedStyle(document.querySelector('#lm-command-palette .lm-cmd-scope-chip.active')).backgroundColor === 'rgb(15, 92, 232)');
        window.LM_CommandPalette?.close();
        window.showPage('dashboard');
        await new Promise(r => setTimeout(r, 60));
        return p;
      })()`
    }, 8000))?.result?.result?.value;
    await cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false }, 3000);
    await new Promise(r => setTimeout(r, 80));
    const deskStudyCheck = (await cdp('Runtime.evaluate', {
      returnByValue: true,
      expression: `({ pillVis: getComputedStyle(document.querySelector('#topbar .topbar-switch-btn')).display !== 'none', iconHidden: getComputedStyle(document.getElementById('topbarStudyBtn')).display === 'none', deskMainPadB: getComputedStyle(document.getElementById('main')).paddingBottom })`
    }, 2000))?.result?.result?.value;
    if (!phaseCheck || !phaseCheck.noSettingsPrivacy || !phaseCheck.aboutIconSvg || !phaseCheck.aboutPremiumOk ||
        !phaseCheck.profCornerGearOk || !phaseCheck.lightScrollTopbarNavy ||
        phaseCheck.mainPadBottom !== '0px' || phaseCheck.settingsMinH !== '0px' ||
        parseFloat(phaseCheck.settingsWrapPadB || '99') > 8 || phaseCheck.scrollBefore < 200 || phaseCheck.scrollAfterNavMore !== 0 ||
        phaseCheck.scrollAfterTripNav !== 0 || !phaseCheck.tripPageActive || !phaseCheck.hasBnavInv || !phaseCheck.invPageActive ||
        !phaseCheck.modulesRedirectsToMore || phaseCheck.moreCatChips < 6 || phaseCheck.moreCardsTotal < 35 || !phaseCheck.moreNoDupes ||
        phaseCheck.sidebarGroupsCount !== 0 || !phaseCheck.noDupDropdown || !phaseCheck.studyIconMob ||
        !phaseCheck.notifPageOk || !phaseCheck.cmdRedesignOk ||
        !deskStudyCheck || !deskStudyCheck.pillVis || !deskStudyCheck.iconHidden || deskStudyCheck.deskMainPadB !== '0px') {
      throw new Error('Phases 1-5 live UI verification failed: ' + JSON.stringify({ phaseCheck, deskStudyCheck }));
    }
    console.log('✅ Smoke 3c Passed (Phases 1-5 M3 Navigation, Scroll Reset, Study Icon, Notif/Search & Zero Bottom Gap):', JSON.stringify({ phaseCheck, deskStudyCheck }));

    // 4. Interactive Headless E2E Flows (Desktop 1280x800 + CA Tax Pack, CAS Importer, Masked LM_Dialog, Study 3D Flashcards)
    await cdp('Emulation.clearDeviceMetricsOverride', {}, 3000);
    await cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false }, 3000);
    const desktopCheck = await cdp('Runtime.evaluate', {
      returnByValue: true,
      expression: `(function(){ return { overflow1280: document.documentElement.scrollWidth - window.innerWidth }; })()`
    }, 3000);
    if ((desktopCheck?.result?.result?.value?.overflow1280 ?? 99) > 2) {
      throw new Error('Desktop 1280x800 horizontal overflow detected: ' + JSON.stringify(desktopCheck?.result?.result?.value));
    }
    await cdp('Emulation.clearDeviceMetricsOverride', {}, 3000);
    console.log('✅ Smoke 3b Passed (All 5 FAB actions, Spend/Trend chart dimensions, 360px & 1280px 0 overflow):', JSON.stringify(actVal));
    const e2eFinance = await cdp('Runtime.evaluate', {
      awaitPromise: true,
      returnByValue: true,
      expression: `(async function(){
        var out = {};
        if (window.LM_FinancialReporting && typeof window.LM_FinancialReporting.showReportingModal === 'function') {
          window.LM_FinancialReporting.showReportingModal();
          var caTab = document.querySelector('#financialReportsPageContent .lm-rep-tab[data-tab="ca_pack"]') || document.querySelector('#lm-reporting-modal .lm-rep-tab[data-tab="ca_pack"]');
          if (caTab) caTab.click();
          out.caText = (document.getElementById('lm-rep-body')?.textContent || '').includes('Business GST Summary') && document.body.dataset.page === 'financial-reports';
        }
        if (window.LM_BrokerCASImporter && typeof window.LM_BrokerCASImporter.showImportModal === 'function') {
          window.LM_BrokerCASImporter.showImportModal();
          var ta = document.getElementById('lmCasPasteInput');
          if (ta) ta.value = 'symbol,isin,trade_date,exchange,trade_type,quantity,price\\nINFY,INE009A01021,2026-04-10,NSE,buy,2,1500';
          document.getElementById('lmCasParseBtn')?.click();
          out.casRows = document.querySelectorAll('#lmCasTableHost .lm-cas-row-cb').length;
          out.casPageOk = document.body.dataset.page === 'cas-import';
        }
        if (window.LM_Dialog && typeof window.LM_Dialog.promptPassword === 'function') {
          var pPromise = window.LM_Dialog.promptPassword('Test Vault', { confirmMatch: true });
          var inp = document.getElementById('lmDlgInput');
          var inp2 = document.getElementById('lmDlgInputConfirm');
          out.maskedDialog = !!(inp && inp.type === 'password' && inp2 && inp2.type === 'password');
          document.getElementById('lmDlgCancel')?.click();
          await pPromise;
        }
        if (window.LM_FinanceAskAI && window.LM_ProtectionVault && window.LM_LifeSimulator) {
          var aiAns = window.LM_FinanceAskAI.answer('What bills are due?');
          out.askAI = !!(aiAns && aiAns.intent === 'dues_summary');
          window.LM_ProtectionVault.openModal('insurance');
          out.pvModal = !!(document.getElementById('page-protection-vault')?.classList.contains('active-page') && document.getElementById('protectionVaultPageContent')?.children.length);
          window.LM_LifeSimulator.openModal('runway');
          out.simModal = !!(document.getElementById('page-life-simulator')?.classList.contains('active-page') && document.getElementById('lifeSimulatorPageContent')?.children.length);
        }
        // Verify Daily Quote on Dashboard & About page from Sidebar
        window.showPage('dashboard');
        await new Promise(r => setTimeout(r, 80));
        var q1 = document.querySelector('#dashDailyQuoteWrap .lm-quote-text')?.textContent || '';
        document.getElementById('lmDashQuoteNextBtn')?.click();
        var q2 = document.querySelector('#dashDailyQuoteWrap .lm-quote-text')?.textContent || '';
        out.dailyQuoteOk = !!(q1 && q2 && q1 !== q2);
        var sideAbout = Array.from(document.querySelectorAll('#sidebar .sidebar-nav-item')).find(b => b.textContent.includes('About LedgerMate'));
        sideAbout?.click();
        await new Promise(r => setTimeout(r, 60));
        out.sideAboutOk = !!(document.body.dataset.page === 'about' && document.getElementById('aboutPageContent')?.textContent?.includes('All Rights Reserved'));
        // Verify More Hub shows Dropdown Manager & Help/FAQ updated UI opens cleanly
        window.showPage('more');
        await new Promise(r => setTimeout(r, 60));
        out.moreDropdownOk = !!(document.getElementById('page-more')?.textContent?.includes('Dropdown Manager'));
        window.showPage('help-feedback');
        await new Promise(r => setTimeout(r, 80));
        out.helpFaqOk = !!(document.getElementById('helpFeedbackPageContent')?.querySelector('.lm-help-hero') && (document.getElementById('lmFaqAccordionList')?.textContent || '').includes('Dropdown Manager'));
        window.showPage('settings');
        await new Promise(r => setTimeout(r, 60));
        out.settingsReferOk = !!(document.getElementById('settingsPageContent')?.textContent?.includes('Refer & Share App'));
        window.showPage('refer');
        await new Promise(r => setTimeout(r, 80));
        var refHost = document.getElementById('referPageContent');
        out.referPageOk = !!(document.body.dataset.page === 'refer' && refHost?.querySelector('#lmMyRefCodeVal')?.textContent?.trim()?.length >= 4 && refHost?.querySelector('#lmShortApkUrlTxt')?.textContent?.includes('http') && refHost?.querySelector('#lmShareWhatsappBtn') && refHost?.querySelector('#lmShareAppsBtn') && refHost?.querySelector('#lmReferralsListHost'));
        window.showPage('dashboard');
        if (window.LM_PrintReport && typeof window.LM_PrintReport.open === 'function') {
          window.LM_PrintReport.open({ title: 'CI Print Check', bodyHtml: '<p>Verified</p>' });
          out.printModal = !!document.getElementById('lmPrintPreviewOverlay');
          document.getElementById('lmPrtCloseBtn')?.click();
        }
        // Verify Home Period Selector, Filter Drill-downs, & Net Worth Cold-Boot Parity
        window.showPage('dashboard');
        await new Promise(r => setTimeout(r, 80));
        window.setRange(7);
        out.periodSynced = !!(window.state?.timeRange === '7' && document.getElementById('lmHomePeriodLabel')?.textContent?.includes('7'));
        window.setRange(30);
        window.LM_filterTxByType('in');
        await new Promise(r => setTimeout(r, 90));
        out.pulseTypeFilterOk = window._lmTxQuickFilter === 'in';
        window.applyTxQuickFilter?.('all');
        window.showPage('dashboard');
        await new Promise(r => setTimeout(r, 60));

        // Seed 577 liquid + 60,000 stocks + 6,500 Gold (goldGrams) + 10,000 FD and verify initial boot Net Worth parity
        var curUid = window.LM_Auth?.getCurrentUserId?.() || 'default';
        localStorage.setItem('lm_u_' + curUid + '_stock_portfolio_data', JSON.stringify({
          portfolios: [{ id: 'p_ci', name: 'Main', is_default: true }],
          activePortfolioId: 'p_ci',
          holdings: [{ id: 'h_ci', portfolio_id: 'p_ci', symbol: 'INFY', company_name: 'Infosys', exchange: 'NSE' }],
          transactions: [{ id: 'stx_ci', holding_id: 'h_ci', portfolio_id: 'p_ci', transaction_type: 'BUY', quantity: 20, price: 3000, brokerage: 0, taxes: 0, transaction_date: '2026-01-10' }]
        }));
        localStorage.setItem('lm_hero_balance_mode', 'net_worth');
        localStorage.setItem('lm_u_' + curUid + '_lastPage', 'dashboard');
        await window.put?.('transactions', { id: 'tx_nw_577', type: 'in', amount: 577, category: 'Salary', account: 'Bank', date: new Date().toISOString().slice(0, 10) });
        await window.put?.('investments', { id: 'inv_nw_gold', type: 'GOLD', goldGrams: 1, stockBuyPrice: 6500, stockCurrentPrice: 6500 });
        await window.put?.('fd_rd', { id: 'fd_nw_10k', type: 'FD', bank: 'SBI', amount: 10000, rate: 7, tenureMonths: 12 });
        if (window.LM_StockPortfolioService?.importData) {
          // Ensure fresh in-memory empty state before simulating cold start
          window.LM_Bus?.emit?.('lm:auth:logout');
        }
        window.state.heroBalanceMode = 'net_worth';
        await window.LM_StartApp?.();
        await new Promise(r => setTimeout(r, 80));
        var heroNwAmt = Number(document.getElementById('dashHeroValue')?.dataset?.amount || 0);
        var wealthNw = typeof window.getNetWorth === 'function' ? Number(window.getNetWorth()) : 0;
        var bdNw = typeof window.LM_computeWealthBreakdown === 'function' ? Number(window.LM_computeWealthBreakdown().netWorth) : 0;
        out.nwParityOk = !!(heroNwAmt >= 70000 && Math.abs(heroNwAmt - wealthNw) < 1 && Math.abs(heroNwAmt - bdNw) < 1);
        out.heroNwAmt = heroNwAmt;
        out.wealthNw = wealthNw;
        localStorage.setItem('lm_hero_balance_mode', 'liquid');
        return out;
      })()`
    }, 12000);
    const fVal = e2eFinance?.result?.result?.value;
    if (!fVal || !fVal.caText || fVal.casRows !== 1 || !fVal.casPageOk || !fVal.maskedDialog || !fVal.askAI || !fVal.pvModal || !fVal.simModal || !fVal.dailyQuoteOk || !fVal.sideAboutOk || !fVal.moreDropdownOk || !fVal.helpFaqOk || !fVal.settingsReferOk || !fVal.referPageOk || !fVal.printModal || !fVal.periodSynced || !fVal.pulseTypeFilterOk || !fVal.nwParityOk) {
      throw new Error('Interactive Finance E2E flow check failed: ' + JSON.stringify(fVal));
    }

    // Short APK Redirect / Referral Landing route check
    await cdp('Page.navigate', { url: `http://127.0.0.1:${port}/r/?c=LM887766` }, 6000);
    let rv = null;
    for (let i = 0; i < 20; i++) {
      await new Promise(r => setTimeout(r, 250));
      const rCheck = await cdp('Runtime.evaluate', {
        returnByValue: true,
        expression: `(function(){
          if (document.readyState !== 'complete') return null;
          var box = document.getElementById('refBox');
          var code = document.getElementById('refCodeTxt')?.textContent || '';
          var apkHref = document.getElementById('apkDownloadBtn')?.getAttribute('href') || '';
          var webHref = document.getElementById('openWebBtn')?.getAttribute('href') || '';
          var stored = '';
          try { stored = localStorage.getItem('lm_pending_referral_code') || ''; } catch(_) {}
          return { shown: !!(box && box.classList.contains('show')), code: code, hasApk: apkHref.includes('.apk'), webPassRef: webHref.includes('ref=LM887766'), stored: stored };
        })()`
      }, 3000);
      const val = rCheck?.result?.result?.value;
      if (val) { rv = val; break; }
    }
    if (!rv || !rv.shown || rv.code !== 'LM887766' || !rv.hasApk || !rv.webPassRef || rv.stored !== 'LM887766') {
      throw new Error('Referral APK landing route /r/ check failed: ' + JSON.stringify(rv));
    }

    // Study Hub 3D Flashcard E2E flip check + Finance M3 UI + Mobile 360px Overflow + Theme Sync
    await cdp('Emulation.setDeviceMetricsOverride', { width: 360, height: 800, deviceScaleFactor: 2, mobile: true }, 3000);
    await cdp('Page.navigate', { url: `http://127.0.0.1:${port}/study/index.html` }, 6000);
    let studyFlip = null;
    for (let i = 0; i < 28; i++) {
      await new Promise(r => setTimeout(r, 400));
      const r = await cdp('Runtime.evaluate', {
        returnByValue: true,
        expression: `(function(){
          if (document.readyState !== 'complete' || !window.StudySRS || typeof window.StudySRS.showModal !== 'function' || !window.StudyChrome) return null;
          window.StudySRS.showModal();
          var btn = document.getElementById('study-srs-flip-btn');
          var cardBefore = document.getElementById('study-srs-card-3d');
          var wasFlipped = cardBefore ? cardBefore.classList.contains('is-flipped') : null;
          if (btn) btn.click();
          var cardAfter = document.getElementById('study-srs-card-3d');
          var isFlippedNow = cardAfter ? cardAfter.classList.contains('is-flipped') : false;
          document.getElementById('study-srs-close')?.click();
          var t1 = document.documentElement.getAttribute('data-theme');
          var t2 = window.StudyChrome && window.StudyChrome.toggleTheme ? window.StudyChrome.toggleTheme() : null;
          if (t1 && window.StudyChrome && window.StudyChrome.applyTheme) window.StudyChrome.applyTheme(t1);
          var hdr = document.querySelector('header.topbar');
          var hdrBg = hdr ? getComputedStyle(hdr).backgroundColor : '';
          var ov360 = document.documentElement.scrollWidth - window.innerWidth;
          return { sameNode: cardBefore === cardAfter, wasFlipped: wasFlipped, isFlippedNow: isFlippedNow, singleNav: !document.getElementById('studyMobileBottomNav') && !!document.getElementById('studyMobileBnav'), royalTopbar: !!hdrBg && hdrBg !== 'rgba(0, 0, 0, 0)', themeToggled: !!(t1 && t2 && t1 !== t2), ov360: ov360 };
        })()`
      }, 2000);
      const v = r?.result?.result?.value;
      if (v) { studyFlip = v; break; }
    }
    await cdp('Emulation.clearDeviceMetricsOverride', {}, 3000);
    if (!studyFlip || !studyFlip.sameNode || studyFlip.wasFlipped !== false || studyFlip.isFlippedNow !== true || !studyFlip.singleNav || !studyFlip.royalTopbar || !studyFlip.themeToggled || (studyFlip.ov360 ?? 99) > 2) {
      var debugLoc = await cdp('Runtime.evaluate', { returnByValue: true, expression: `({href:location.href, hasSrs:!!window.StudySRS, errCount:window.__lmErrs||0})` }, 2000);
      throw new Error('Study Hub 3D flashcard & UI E2E check failed: ' + JSON.stringify(studyFlip) + ' diag=' + JSON.stringify(debugLoc?.result?.result?.value));
    }
    if (exceptions.length > 0) {
      throw new Error('Uncaught browser exceptions during E2E flows: ' + exceptions.join(' | '));
    }
    console.log('✅ Smoke 4 Passed (E2E CA Tax Pack, CAS Importer, Masked Dialog, Study 3D Flashcards):', JSON.stringify({ finance: fVal, studyFlip }));
  } finally {
    if (ws) try { ws.close(); } catch {}
    if (chrome) try { chrome.kill('SIGKILL'); } catch {}
    try { server.closeAllConnections?.(); } catch {}
    server.close();
    try { fs.rmSync(userDir, { recursive: true, force: true }); } catch {}
  }
  process.exit(0);
})().catch(err => {
  console.error('❌ Headless Chromium Boot Smoke Failed:', err.message);
  process.exit(1);
});
