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
    for (let i = 0; i < 16; i++) {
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
    for (let i = 0; i < 20; i++) {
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
        if (window.showPage) window.showPage('settings');
        if (window.LM_renderSettingsPage) await window.LM_renderSettingsPage('main');
        await new Promise(function(r){ setTimeout(r, 80); });
        var setHost = document.getElementById('settingsPageContent');
        var setSvgs = setHost ? setHost.querySelectorAll('.lm-settings-row-ico svg').length : 0;
        var setOverflow = document.documentElement.scrollWidth - window.innerWidth;
        if (window.LM_renderSettingsPage) await window.LM_renderSettingsPage('profile');
        var hasProfForm = !!document.getElementById('lmSetProfileForm');
        if (window.LM_renderSettingsPage) await window.LM_renderSettingsPage('backup');
        var hasBackupBtn = !!document.getElementById('lmSetCloudNow');
        if (window.showPage) window.showPage('dashboard');
        if (window.LM_ProfileModal && typeof window.LM_ProfileModal.open === 'function') {
          window.LM_ProfileModal.open();
        }
        var modal = document.getElementById('bankProfileModal');
        var bpmAv = document.getElementById('bpmAvatar');
        var rowSvgs = modal ? modal.querySelectorAll('.bpm-row-icon svg').length : 0;
        if (window.LM_ProfileModal && typeof window.LM_ProfileModal.close === 'function') {
          window.LM_ProfileModal.close();
        }
        return { overflow: overflow, theme: theme, topbarBg: topbarBg, menuColor: menuColor, qaBg: qaBg, setSvgs: setSvgs, setOverflow: setOverflow, hasProfForm: hasProfForm, hasBackupBtn: hasBackupBtn, hasChip: !!chip, hasBpmAvatar: !!bpmAv, rowSvgs: rowSvgs };
      })()`
    }, 5000);
    const uiVal = uiCheck?.result?.result?.value;
    if (!uiVal || uiVal.overflow > 2 || uiVal.setOverflow > 2 || uiVal.theme !== 'light' || uiVal.menuColor !== 'rgb(255, 255, 255)' || uiVal.qaBg === 'rgb(255, 255, 255)' || uiVal.setSvgs < 8 || !uiVal.hasProfForm || !uiVal.hasBackupBtn || !uiVal.hasChip || !uiVal.hasBpmAvatar || uiVal.rowSvgs < 5) {
      throw new Error('Mobile layout / Light Mode icons / Full-Page Settings smoke check failed: ' + JSON.stringify(uiVal));
    }

    if (exceptions.length > 0) {
      throw new Error('Uncaught browser exceptions during CI smoke boot: ' + exceptions.join(' | '));
    }
    console.log('✅ Smoke 2 & 3 Passed (Authenticated dashboard, SW activated, mobile UI & Profile icons, 0 exceptions):', JSON.stringify({ ...authBoot, swStates, uiVal }));

    // 4. Interactive Headless E2E Flows (CA Tax Pack, CAS Importer, Masked LM_Dialog, Study 3D Flashcards)
    await cdp('Emulation.clearDeviceMetricsOverride', {}, 3000);
    const e2eFinance = await cdp('Runtime.evaluate', {
      awaitPromise: true,
      returnByValue: true,
      expression: `(async function(){
        var out = {};
        if (window.LM_FinancialReporting && typeof window.LM_FinancialReporting.showReportingModal === 'function') {
          window.LM_FinancialReporting.showReportingModal();
          var caTab = document.querySelector('#lm-reporting-modal .lm-rep-tab[data-tab="ca_pack"]');
          if (caTab) caTab.click();
          out.caText = (document.getElementById('lm-rep-body')?.textContent || '').includes('Business GST Summary');
          document.getElementById('lm-rep-close')?.click();
        }
        if (window.LM_BrokerCASImporter && typeof window.LM_BrokerCASImporter.showImportModal === 'function') {
          window.LM_BrokerCASImporter.showImportModal();
          var ta = document.getElementById('lmCasPasteInput');
          if (ta) ta.value = 'symbol,isin,trade_date,exchange,trade_type,quantity,price\\nINFY,INE009A01021,2026-04-10,NSE,buy,2,1500';
          document.getElementById('lmCasParseBtn')?.click();
          out.casRows = document.querySelectorAll('#lmCasTableHost .lm-cas-row-cb').length;
          document.getElementById('lmCasCloseBtn')?.click();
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
          out.pvModal = !!document.getElementById('lm-protection-modal');
          document.getElementById('lmPvClose')?.click();
          window.LM_LifeSimulator.openModal('runway');
          out.simModal = !!document.getElementById('lm-life-sim-modal');
          document.getElementById('lmSimClose')?.click();
        }
        if (window.LM_PrintReport && typeof window.LM_PrintReport.open === 'function') {
          window.LM_PrintReport.open({ title: 'CI Print Check', bodyHtml: '<p>Verified</p>' });
          out.printModal = !!document.getElementById('lmPrintPreviewOverlay');
          document.getElementById('lmPrtCloseBtn')?.click();
        }
        return out;
      })()`
    }, 5000);
    const fVal = e2eFinance?.result?.result?.value;
    if (!fVal || !fVal.caText || fVal.casRows !== 1 || !fVal.maskedDialog || !fVal.askAI || !fVal.pvModal || !fVal.simModal || !fVal.printModal) {
      throw new Error('Interactive Finance E2E flow check failed: ' + JSON.stringify(fVal));
    }

    // Study Hub 3D Flashcard E2E flip check
    await cdp('Page.navigate', { url: `http://127.0.0.1:${port}/study/index.html` }, 6000);
    let studyFlip = null;
    for (let i = 0; i < 16; i++) {
      await new Promise(r => setTimeout(r, 400));
      const r = await cdp('Runtime.evaluate', {
        returnByValue: true,
        expression: `(function(){
          if (!window.StudySRS || typeof window.StudySRS.showModal !== 'function') return null;
          window.StudySRS.showModal();
          var btn = document.getElementById('study-srs-flip-btn');
          var cardBefore = document.getElementById('study-srs-card-3d');
          var wasFlipped = cardBefore ? cardBefore.classList.contains('is-flipped') : null;
          if (btn) btn.click();
          var cardAfter = document.getElementById('study-srs-card-3d');
          var isFlippedNow = cardAfter ? cardAfter.classList.contains('is-flipped') : false;
          document.getElementById('study-srs-close')?.click();
          return { sameNode: cardBefore === cardAfter, wasFlipped: wasFlipped, isFlippedNow: isFlippedNow };
        })()`
      }, 2000);
      const v = r?.result?.result?.value;
      if (v) { studyFlip = v; break; }
    }
    if (!studyFlip || !studyFlip.sameNode || studyFlip.wasFlipped !== false || studyFlip.isFlippedNow !== true) {
      var debugLoc = await cdp('Runtime.evaluate', { returnByValue: true, expression: `({href:location.href, hasSrs:!!window.StudySRS, errCount:window.__lmErrs||0})` }, 2000);
      throw new Error('Study Hub 3D flashcard E2E check failed: ' + JSON.stringify(studyFlip) + ' diag=' + JSON.stringify(debugLoc?.result?.result?.value));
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
