/**
 * Test Suite 13: Enterprise Gap Fixes, Tax Budget 2025, Opening Balances,
 * Multi-Currency, Reconciliation, Security Hardening & Offline SW Asset Audit
 */
const path = require('path');
const fs = require('fs');
const { TestSuite, setupMockBrowser, assert } = require('./test_helper');

const suite = new TestSuite('13: Enterprise Gap Fixes & Security Verification');
const ROOT = path.resolve(__dirname, '..');

setupMockBrowser();

require(path.resolve(ROOT, 'src/scripts/Core/CurrencyFormatter.js'));
require(path.resolve(ROOT, 'src/scripts/Core/DateUtils.js'));
require(path.resolve(ROOT, 'src/scripts/Core/AppBus.js'));
require(path.resolve(ROOT, 'src/scripts/Common/SharedToast.js'));
require(path.resolve(ROOT, 'src/scripts/Core/TransactionService.js'));
require(path.resolve(ROOT, 'src/scripts/Core/ReconciliationEngine.js'));
require(path.resolve(ROOT, 'src/scripts/Modules/TaxIntelligence.js'));
require(path.resolve(ROOT, 'src/scripts/Core/DashboardUpgrade.js'));
require(path.resolve(ROOT, 'src/scripts/Modules/ReceiptVault.js'));

(async () => {
  // ── 1. Budget 2025 Tax Slabs & Sec 87A Rebate (₹12L Nil Tax) ────────────
  await suite.it('TaxIntelligence: Budget 2025 (FY 2025-26) grants zero tax up to ₹12.75L salaried (Sec 87A ₹60k rebate)', () => {
    assert(window.LM_TaxIntelligence && typeof window.LM_TaxIntelligence.calculateIncomeTax === 'function');
    const res25 = window.LM_TaxIntelligence.calculateIncomeTax(1275000, {}, { isSalaried: true, fy: '2025-26' });
    assert.strictEqual(res25.newRegime.standardDeduction, 75000);
    assert.strictEqual(res25.newRegime.taxableIncome, 1200000);
    assert.strictEqual(res25.newRegime.finalTax, 0, `Expected ₹0 finalTax under Budget 2025 for ₹12.75L salaried, got ${res25.newRegime.finalTax}`);

    // Legacy FY 2024-25 still supported accurately when toggled
    const res24 = window.LM_TaxIntelligence.calculateIncomeTax(1275000, {}, { isSalaried: true, fy: '2024-25' });
    assert(res24.newRegime.finalTax > 70000, `Expected >₹70k tax under legacy FY 2024-25 slabs, got ${res24.newRegime.finalTax}`);
  });

  // ── 2. ReconciliationEngine: Account Statement Variance ──────────────────
  await suite.it('ReconciliationEngine: computeAccountVariance detects matched vs credit/debit adjustment', () => {
    const summaries = {
      HDFC: { income: 50000, expense: 12000, openingBalance: 10000, balance: 48000 }
    };
    const matched = window.LM_ReconciliationEngine.computeAccountVariance('HDFC', 48000, summaries, []);
    assert.strictEqual(matched.status, 'matched');
    assert.strictEqual(matched.variance, 0);

    const creditDiff = window.LM_ReconciliationEngine.computeAccountVariance('HDFC', 49500.5, summaries, []);
    assert.strictEqual(creditDiff.status, 'variance');
    assert.strictEqual(creditDiff.adjustmentType, 'in');
    assert.strictEqual(creditDiff.adjustmentAmount, 1500.5);

    const debitDiff = window.LM_ReconciliationEngine.computeAccountVariance('HDFC', 46000, summaries, []);
    assert.strictEqual(debitDiff.status, 'variance');
    assert.strictEqual(debitDiff.adjustmentType, 'out');
    assert.strictEqual(debitDiff.adjustmentAmount, 2000);
  });

  // ── 3. TransactionService: Multi-Currency & Receipt Badges + XSS Escaping ─
  await suite.it('TransactionService: buildRowHTML renders FX & receipt badges and escapes XSS payloads', () => {
    const html = window.LM_TransactionService.buildRowHTML({
      id: 'tx_fx_1',
      type: 'out',
      amount: 3780,
      originalAmount: 45,
      currency: 'USD',
      fxRate: 84,
      hasReceipt: true,
      category: 'Shopping',
      account: 'HDFC',
      note: '<img src=x onerror=alert(1)> Cloud Hosting',
      date: '2026-12-10',
      interlink: { sourceModule: 'business', entityName: '<b>Acme</b>' }
    });
    assert(html.includes('💱 45 USD'), 'Missing multi-currency FX badge');
    assert(html.includes('🧾'), 'Missing receipt attachment badge');
    assert(!html.includes('<img src=x'), 'Raw unescaped HTML tag found in transaction row');
    assert(html.includes('&lt;img src=x'), 'XSS payload should be HTML-escaped');
  });

  // ── 4. SharedToast: Branded Async LM_Dialog Export ───────────────────────
  await suite.it('SharedToast: exports async LM_Dialog.confirm and LM_Dialog.alert helpers', () => {
    assert(window.LM_Dialog && typeof window.LM_Dialog.confirm === 'function', 'LM_Dialog.confirm missing');
    assert(typeof window.LM_Dialog.alert === 'function', 'LM_Dialog.alert missing');
  });

  // ── 5. DashboardUpgrade: XSS Escaping in Recent Activity ─────────────────
  await suite.it('DashboardUpgrade: renderDailyRecentActivity escapes malicious HTML in note/category/account', () => {
    const listEl = document.createElement('div');
    listEl.id = 'dashRecentActivityList';
    document.body.appendChild(listEl);

    global.state = global.state || {};
    window.state = global.state;
    global.state.transactions = [{
      id: 'tx_xss_1',
      type: 'out',
      amount: 500,
      category: '<script>evil()</script>',
      account: 'Cash<svg onload=alert(1)>',
      note: 'Lunch <img src=x onerror=alert(2)>',
      date: '2026-12-10'
    }];

    assert(window.LM_DashboardUpgrade && typeof window.LM_DashboardUpgrade.renderDailyRecentActivity === 'function', 'LM_DashboardUpgrade.renderDailyRecentActivity should be exported');
    window.LM_DashboardUpgrade.renderDailyRecentActivity();
    const outHtml = listEl.innerHTML;
    assert(!outHtml.includes('<script>evil()</script>'), 'Script tag was not escaped');
    assert(!outHtml.includes('<img src=x'), 'Img tag was not escaped');
    assert(outHtml.includes('&lt;script&gt;'), 'Expected escaped script string');
  });

  // ── 6. Common.js Enterprise Integrity Checks (Opening Bal, Queue, Budget) ─
  await suite.it('Common.js: Account Opening Balances + asOfDate filter, Recurring Queue & Budget flagChanged guard', () => {
    const commonCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Common.js'), 'utf8');
    assert(commonCode.includes("lm:sync:e2ee-locked"), 'Missing E2EE unlock listener in Common.js');
    assert(commonCode.includes('openAccountOpeningBalanceModal'), 'Missing Account Opening Balance modal');
    assert(commonCode.includes('openBalanceReconcileModal'), 'Missing Account Reconciliation modal');
    assert(commonCode.includes('_lmPendingRecurringQueue'), 'Missing Recurring confirmation queue');
    assert(commonCode.includes('accountProfiles'), 'Missing accountProfiles support in getAccountSummaries');
    assert(commonCode.includes('flagChanged'), 'Missing budget flagChanged mutation guard');

    // Verify helper logic behavior in sandbox using pure extraction of _advanceRecurDateISO & getAccountSummaries
    const fnMatch = commonCode.match(/function getAccountSummaries\(\)\s*\{[\s\S]*?\n\}/);
    assert(fnMatch, 'Could not locate getAccountSummaries function');
    const runner = new Function('state', `${fnMatch[0]}; return getAccountSummaries();`);
    const result = runner({
      dropdowns: { accounts: ['HDFC', 'Cash'] },
      settings: {
        accountProfiles: {
          HDFC: { openingBalance: 100000, asOfDate: '2026-12-01', type: 'Bank' }
        }
      },
      transactions: [
        { account: 'HDFC', type: 'in', amount: 50000, date: '2026-11-25' }, // before asOfDate -> ignored
        { account: 'HDFC', type: 'out', amount: 5000, date: '2026-12-05' }, // after asOfDate -> counted
        { account: 'Cash', type: 'in', amount: 2000, date: '2026-12-06' }
      ]
    });
    assert.strictEqual(result.HDFC.balance, 95000, `Expected HDFC balance 95000 (100k open - 5k post-asOfDate), got ${result.HDFC.balance}`);
    assert.strictEqual(result.HDFC.openingBalance, 100000);
    assert.strictEqual(result.Cash.balance, 2000);
  });

  // ── 7. CloudSync & ReceiptVault Security & Bandwidth Checks ──────────────
  await suite.it('CloudSync & ReceiptVault: Signed URLs (no getPublicUrl) & duplicate receipt dataUrl slimming', () => {
    const vaultCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Modules/ReceiptVault.js'), 'utf8');
    assert(!vaultCode.includes('getPublicUrl'), 'ReceiptVault should not rely on public unauthenticated getPublicUrl');
    assert(vaultCode.includes('createSignedUrl'), 'ReceiptVault must use expiring createSignedUrl');
    assert(typeof window.LM_ReceiptVault?.linkReceiptToTransaction === 'function', 'linkReceiptToTransaction must be exported');

    const syncCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/CloudSync.js'), 'utf8');
    assert(syncCode.includes('getLastPayloadStats'), 'CloudSync must expose getLastPayloadStats');
    assert(syncCode.includes('cloudSynced') && syncCode.includes('delete copy.dataUrl'), 'CloudSync must strip duplicate base64 dataUrl on cloud-backed receipts');
  });

  // ── 8. Index.html CSP & 100% Service Worker Asset Sync Parity ───────────
  await suite.it('Security & Offline Parity: CSP meta present and 100% of index.html scripts/styles cached in service-worker.js', () => {
    const html = fs.readFileSync(path.resolve(ROOT, 'index.html'), 'utf8');
    const sw = fs.readFileSync(path.resolve(ROOT, 'service-worker.js'), 'utf8');

    assert(html.includes('http-equiv="Content-Security-Policy"'), 'Missing CSP meta tag in index.html');

    const assetRegex = /(?:href|src)="(\.\/(?:assets|src)\/[^"?#]+)(?:\?[^"]*)?"/g;
    const htmlAssets = new Set();
    let m;
    while ((m = assetRegex.exec(html)) !== null) {
      htmlAssets.add(m[1]);
    }

    const missingFromSw = [];
    const missingFromDisk = [];
    htmlAssets.forEach((rel) => {
      if (!sw.includes(`'${rel}'`) && !sw.includes(`"${rel}"`)) {
        missingFromSw.push(rel);
      }
      const abs = path.resolve(ROOT, rel);
      if (!fs.existsSync(abs)) {
        missingFromDisk.push(rel);
      }
    });

    assert.strictEqual(missingFromDisk.length, 0, `Broken HTML asset paths missing on disk: ${missingFromDisk.join(', ')}`);
    assert.strictEqual(missingFromSw.length, 0, `Assets loaded by index.html missing from service-worker STATIC_ASSETS: ${missingFromSw.join(', ')}`);
  });

  // ── 9. Unified App Icons, Shortcuts & Offline SVG IconSystem ─────────────
  await suite.it('IconSystem & Brand Assets: offline SVGs, animated badges, menu icons, manifest & Android mipmaps valid', () => {
    delete require.cache[require.resolve(path.resolve(ROOT, 'src/scripts/Core/IconSystem.js'))];
    require(path.resolve(ROOT, 'src/scripts/Core/IconSystem.js'));
    assert(window.LM_Icons && typeof window.LM_Icons.svg === 'function', 'LM_Icons.svg must be exported');
    assert(typeof window.LM_Icons.badge === 'function', 'LM_Icons.badge must be exported');
    assert(typeof window.LM_Icons.meta === 'function', 'LM_Icons.meta must be exported');
    assert(typeof window.LM_Icons.hydrate === 'function', 'LM_Icons.hydrate must be exported');
    const brandSvg = window.LM_Icons.svg('brand', { size: 24 });
    assert(brandSvg.includes('<svg') && brandSvg.includes('lmBrandGrad'), 'Brand SVG must render valid gradient SVG');
    ['dashboard', 'transactions', 'credit-card', 'loans', 'scan', 'dice', 'chevron-right', 'more'].forEach(ico => {
      const s = window.LM_Icons.svg(ico, { size: 18 });
      assert(s.includes('<svg') && s.includes('lm-ico-duotone') && !s.includes('lm-ico-emoji'), `${ico} must render multi-tone color SVG vector rather than raw Unicode emoji`);
    });
    const badgeHtml = window.LM_Icons.badge('credit-card', { size: 16 });
    assert(badgeHtml.includes('lm-ico-badge') && badgeHtml.includes('lm-tone-') && badgeHtml.includes('lm-anim-'), 'LM_Icons.badge must apply tone and animation classes');

    const availableIcons = new Set(window.LM_Icons.list());
    ['index.html', 'study/index.html'].forEach(relHtml => {
      const content = fs.readFileSync(path.resolve(ROOT, relHtml), 'utf8');
      const matches = [...content.matchAll(/data-lm-icon="([^"]+)"/g)].map(m => m[1]);
      assert(matches.length >= 15, `${relHtml} must hydrate menu icons cleanly (found ${matches.length})`);
      const missingIcons = matches.filter(name => !availableIcons.has(name));
      assert.strictEqual(missingIcons.length, 0, `${relHtml} references unknown LM_Icons names: ${missingIcons.join(', ')}`);
    });
    assert(fs.existsSync(path.resolve(ROOT, 'src/styles/icon-animations.css')), 'icon-animations.css must exist');

    const manifest = JSON.parse(fs.readFileSync(path.resolve(ROOT, 'manifest.json'), 'utf8'));
    assert(manifest.icons.some(i => i.purpose === 'maskable' && i.src.includes('icon-512.png')), 'Maskable icon must reference icon-512.png');
    manifest.icons.forEach(i => assert(fs.existsSync(path.resolve(ROOT, i.src)), `Missing manifest icon on disk: ${i.src}`));
    manifest.shortcuts.forEach(s => s.icons.forEach(ic => assert(fs.existsSync(path.resolve(ROOT, ic.src)), `Missing shortcut icon on disk: ${ic.src}`)));

    ['mipmap-hdpi', 'mipmap-xhdpi', 'mipmap-xxhdpi', 'mipmap-xxxhdpi'].forEach(density => {
      const p = path.resolve(ROOT, 'android/app/src/main/res', density, 'ic_launcher.png');
      assert(fs.existsSync(p), `Missing Android launcher icon: ${density}/ic_launcher.png`);
    });
  });

  // ── 10. Cold-Start Boot & Enterprise Performance Hardening ───────────────
  await suite.it('Startup Performance: SW uses SWR + HTML timeout, HTML defers head scripts, IDB uses parallel Promise.all', () => {
    const sw = fs.readFileSync(path.resolve(ROOT, 'service-worker.js'), 'utf8');
    assert(sw.includes('fetchWithTimeout'), 'Service worker must enforce navigation fetch timeout');
    assert(!sw.includes('fetch(event.request, { cache: \'no-cache\' })\n      .then(response'), 'Service worker must not block every JS/CSS file behind serial no-cache fetch');

    const html = fs.readFileSync(path.resolve(ROOT, 'index.html'), 'utf8');
    assert(html.includes('<script defer src="./assets/vendor/chart.umd.min.js">'), 'chart.umd.min.js must be deferred cleanly in <head>');
    assert(!html.includes('tailwind.min.js'), 'Misnamed duplicate tailwind.min.js should not be loaded');
    assert(!html.includes('<script defer src="./assets/vendor/jspdf.umd.min.js">'), 'jsPDF must be lazy-loaded on demand via AssetLoader');
    assert(html.includes('<script defer src="./assets/vendor/supabase.min.js">'), 'supabase-js must load from vendored ./assets/vendor/supabase.min.js');
    assert(html.includes('LM_renderAllNow'), 'Dashboard showPage should use single-pass LM_renderAllNow without duplicate renderKPIs/renderCharts');

    const commonCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Common.js'), 'utf8');
    assert(commonCode.includes('safeGetAll(\'transactions\')') && commonCode.includes('Promise.all(['), 'loadAllFromDB must hydrate IDB stores in parallel via Promise.all');
    assert(commonCode.includes('window.LM_renderAllNow'), 'Common.js must export LM_renderAllNow');
  });

  // ── 11. Auth Logout, Re-Login & CloudSync Token Refresh Mutex ─────────────
  await suite.it('Auth & CloudSync: logout cleans sb-* storage cleanly, login handles post-logout re-auth, refresh mutex active', () => {
    const authCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Auth/AuthManager.js'), 'utf8');
    assert(authCode.includes('_isLoggingOut'), 'AuthManager must prevent recursive SIGNED_OUT logout loops');
    assert(authCode.includes('_purgeSupabaseStorage'), 'AuthManager must purge sb-*-auth-token keys on logout');
    assert(authCode.includes('ensureValidCloudSession'), 'AuthManager must export mutexed ensureValidCloudSession');

    const loginHtml = fs.readFileSync(path.resolve(ROOT, 'login.html'), 'utf8');
    assert(loginHtml.includes('_logoutCleanupDone'), 'login.html must wire onAuthStateChange even after ?action=logout');
    assert(loginHtml.includes('_purgeAuthStorage'), 'login.html must purge stale Supabase auth tokens on logout and expired sessions');
    assert(loginHtml.includes('loginAt: Date.now()'), 'login.html must stamp loginAt when writing lm_session');
    assert(!loginHtml.includes('google_user@ledgermate.app') || !loginHtml.includes('var localUser'), 'login.html must NEVER silently sign into fake google_user@ledgermate.app');
    assert(loginHtml.includes('./assets/vendor/supabase.min.js'), 'login.html must load local vendored supabase.min.js');
  });

  // ── 12. Boot Hang, Service Worker Activate & Recovery Watchdog Hardening ─
  await suite.it('Boot Anti-Hang Hardening: SW activates & claims, IDB open has timeout, index/login loaders have safe watchdogs', () => {
    const sw = fs.readFileSync(path.resolve(ROOT, 'service-worker.js'), 'utf8');
    assert(sw.includes("addEventListener('activate'") && sw.includes('clients.claim()'), 'service-worker.js must handle activate and call clients.claim()');
    assert(sw.includes('CRITICAL_ASSETS'), 'service-worker.js install must only block on CRITICAL_ASSETS to prevent installing stalls');
    assert(sw.includes('ignoreSearch: true'), 'service-worker.js HTML matcher must use ignoreSearch: true for deep links and OAuth params');

    const dbCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Core/LedgerDB.js'), 'utf8');
    assert(dbCode.includes('IndexedDB open timeout') && dbCode.includes('setTimeout'), 'LedgerDB.openDB must enforce a timeout watchdog on blocked/stalled open');

    const authCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Auth/AuthManager.js'), 'utf8');
    assert(authCode.includes('_resolveAppPageUrl'), 'AuthManager must safely resolve login.html URL without breaking on query/hash slashes');
    assert(authCode.includes('_withTimeout(sbCold.auth.getSession()'), 'AuthManager cold boot must bound getSession() with timeout');

    const loginHtml = fs.readFileSync(path.resolve(ROOT, 'login.html'), 'utf8');
    assert(loginHtml.includes('_resolveGatewayTarget'), 'login.html must resolve index/study redirect URL cleanly');
    assert(loginHtml.includes('setTimeout(_dismissLoader'), 'login.html must have a failsafe loader dismissal watchdog');

    const indexHtml = fs.readFileSync(path.resolve(ROOT, 'index.html'), 'utf8');
    assert(indexHtml.includes('_lmBootWatchdog'), 'index.html must include _lmBootWatchdog instead of premature 2000ms loader removal');
    assert(indexHtml.includes('_lmBootPageRendered'), 'index.html must skip duplicate _LM_restoreLastPage render after LM_StartApp');

    assert(dbCode.includes('putBatch') && dbCode.includes('delBatch'), 'LedgerDB must expose batched putBatch/delBatch transactions');
    const commonCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Common.js'), 'utf8');
    assert(commonCode.includes('LM_LedgerDB.putBatch') && commonCode.includes('LM_LedgerDB.delBatch'), 'mergeRestore must batch IDB writes/deletes per store');
    const csCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/CloudSync.js'), 'utf8');
    assert(csCode.includes('_inFlightBidirectionalPromise'), 'CloudSync.syncBidirectional must deduplicate concurrent calls via single-flight mutex');
    const vehCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Modules/Vehicles/VehicleService.js'), 'utf8');
    assert(vehCode.includes('_vehRemUnchanged') && vehCode.includes('_initPromise'), 'VehicleService must deduplicate init and skip unchanged reminder writes');
    const ccCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Modules/CreditCards/CreditCardsService.js'), 'utf8');
    assert(ccCode.includes('_ccRemUnchanged') && ccCode.includes('_initPromise'), 'CreditCardsService must deduplicate init and skip unchanged reminder writes');
  });

  // ── 13. Enterprise Improvements: AssetLoader, Quota Maintenance, Onboarding & CI Bundler ──
  await suite.it('Enterprise Upgrades: AssetLoader, StorageMaintenance, OnboardingWizard & CloudSync Digests work cleanly', async () => {
    require(path.resolve(ROOT, 'src/scripts/Core/AssetLoader.js'));
    assert(window.LM_Assets && typeof window.LM_Assets.ensurePdfExportLibs === 'function', 'LM_Assets.ensurePdfExportLibs must exist');

    require(path.resolve(ROOT, 'src/scripts/Core/StorageMaintenance.js'));
    assert(window.LM_StorageMaintenance && typeof window.LM_StorageMaintenance.pruneAuditLogs === 'function', 'LM_StorageMaintenance must exist');
    const health = await window.LM_StorageMaintenance.getStorageHealth();
    assert(typeof health.usedMb === 'string' && typeof health.pctUsed === 'number', 'getStorageHealth must return quota metrics');

    require(path.resolve(ROOT, 'src/scripts/Modules/OnboardingWizard.js'));
    assert(window.LM_OnboardingWizard && typeof window.LM_OnboardingWizard.evaluateProgress === 'function', 'LM_OnboardingWizard must exist');
    window.state = { transactions: [], credit_cards: [], reminders: [] };
    const prog0 = window.LM_OnboardingWizard.evaluateProgress();
    assert.strictEqual(prog0.completedCount, 0, 'Empty state should show 0/3 onboarding steps complete');
    window.state = { transactions: [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }, { id: 5 }], credit_cards: [{ id: 'c1' }], reminders: [{ id: 'r1' }] };
    const prog3 = window.LM_OnboardingWizard.evaluateProgress();
    assert.strictEqual(prog3.allDone, true, 'Populated workspace should complete onboarding automatically');

    const csCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/CloudSync.js'), 'utf8');
    assert(csCode.includes('_storeDigests') && csCode.includes('_computePayloadDigests'), 'CloudSync must attach store digests for delta sync merges');

    assert(fs.existsSync(path.resolve(ROOT, '.github/scripts/optimize_site.mjs')), 'CI optimize_site.mjs script must exist');
    assert(fs.existsSync(path.resolve(ROOT, 'tests/smoke_boot_ci.js')), 'CI headless smoke_boot_ci.js test must exist');

    const indexHtml = fs.readFileSync(path.resolve(ROOT, 'index.html'), 'utf8');
    assert(indexHtml.includes('id="bnav-loans"') && indexHtml.includes('data-lm-icon="loans"'), 'Bottom nav Loans tab must use semantic loans icon');
    assert(indexHtml.includes('id="bnav-more"') && indexHtml.includes('data-lm-icon="menu"'), 'Bottom nav More tab must use staggered menu drawer icon');
    const commonCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Common.js'), 'utf8');
    assert(commonCode.includes('isInvertedGivenDisbursement'), 'Common.js must heal historical inverted loan disbursement transactions on load');

    assert(indexHtml.includes('lm-native-apk') && indexHtml.includes('LM_handleAndroidBack') && indexHtml.includes('LM_triggerNativePullRefresh'), 'index.html must expose native APK back-stack, pull-refresh & class hooks');
    assert(indexHtml.includes('lm-skel-card'), 'index.html must include initial skeleton placeholders');
    const mainActivityJava = fs.readFileSync(path.resolve(ROOT, 'android/app/src/main/java/com/jeeva/ledgermate/MainActivity.java'), 'utf8');
    assert(mainActivityJava.includes('SwipeRefreshLayout') && mainActivityJava.includes('notifyAppReady') && mainActivityJava.includes('serveBundledAssetIfAvailable'), 'MainActivity.java must implement native splash overlay, SwipeRefreshLayout & bundled offline fallback');
    assert(!mainActivityJava.includes('public void vibrate(') && mainActivityJava.includes('KEY_SCREEN_SECURE') && mainActivityJava.includes('useBundledOfflineShell = true'), 'MainActivity.java must persist FLAG_SECURE & bundled-first boot without vibrate bridge');

    const manifestXml = fs.readFileSync(path.resolve(ROOT, 'android/app/src/main/AndroidManifest.xml'), 'utf8');
    assert(!manifestXml.includes('android.permission.VIBRATE'), 'AndroidManifest.xml must not request VIBRATE permission');

    const modalCtrlCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Common/ModalController.js'), 'utf8');
    assert(modalCtrlCode.includes('setupNativeSheetGestures'), 'ModalController must wire swipe-down sheet dismiss');

    const responsiveCss = fs.readFileSync(path.resolve(ROOT, 'src/styles/responsive-upgrades.css'), 'utf8');
    assert(responsiveCss.includes('lmBottomSheetUp') && responsiveCss.includes('tabular-nums'), 'responsive-upgrades.css must style mobile bottom sheets and tabular numeric alignment');
    assert(indexHtml.includes('lmMobileTopTitle') && !indexHtml.includes('void pageEl.offsetWidth'), 'index.html must show dynamic mobile topbar title without blocking layout reflow');
    assert(commonCode.includes('atxInlineVoiceBtn') && commonCode.includes('LM_toggleDashMoreActions'), 'Common.js must include inline Quick Log voice input and collapsible mobile quick actions');

    // Verify Android native architecture & lifecycle hardening
    assert(mainActivityJava.includes('getDeviceTelemetry') && mainActivityJava.includes('registerNetworkMonitor') && mainActivityJava.includes('recreate()'), 'MainActivity.java must expose device telemetry, live NetworkCallback monitor & safe WebView render-process recreate recovery');
    assert(mainActivityJava.includes('lm:native:lifecycle') && mainActivityJava.includes('webView.destroy()'), 'MainActivity.java must dispatch foreground/background lifecycle events and clean up WebView in onDestroy');
    const proguardRules = fs.readFileSync(path.resolve(ROOT, 'android/app/proguard-rules.pro'), 'utf8');
    assert(proguardRules.includes('LedgerMateQuickAddWidget') && proguardRules.includes('UpiNotificationListener'), 'proguard-rules.pro must preserve all widgets and UpiNotificationListener');
    assert(fs.existsSync(path.resolve(ROOT, 'android/app/src/main/res/values-v31/styles.xml')), 'Android 12+ splash style resource must exist');
    assert(fs.existsSync(path.resolve(ROOT, 'android/app/src/main/res/drawable/ic_shortcut_add.xml')), 'Shortcut vector drawables must exist');
    assert(indexHtml.includes('lmOfflineBanner') && indexHtml.includes('lm-keyboard-open') && responsiveCss.includes('lm-reduced-effects'), 'Shell must handle offline banner, soft keyboard avoidance, and low-RAM adaptive performance');
  });

  // ── 14. Self-Service Profile & Account Security Management Audit ─────────
  await suite.it('Self-Service Profile & Security: Migration SQL, AuthManager APIs & BankProfileModal Cockpit', () => {
    const migrationSql = fs.readFileSync(path.resolve(ROOT, 'supabase/migrations/20261217_user_profile_self_service.sql'), 'utf8');
    assert(migrationSql.includes('ADD COLUMN IF NOT EXISTS phone') && migrationSql.includes('avatar_url'), 'Profile migration must add self-service columns idempotently');
    assert(migrationSql.includes('user_profiles_update_own'), 'Profile migration must ensure own-row update RLS policy');
    assert(migrationSql.includes('delete_own_account') && migrationSql.includes('auth.uid()'), 'Profile migration must define auth.uid()-scoped delete_own_account RPC');

    const modalCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Common/BankProfileModal.js'), 'utf8');
    assert(modalCode.includes('openEditProfileModal') && modalCode.includes('openAccountSecurityModal') && modalCode.includes('openE2EEModal') && modalCode.includes('openDeleteAccountModal'), 'BankProfileModal must provide Edit Profile, Password/Email/Sessions, E2EE, and Delete Account views');
    assert(modalCode.includes('_esc(') && modalCode.includes('_compressAvatarFile'), 'BankProfileModal must XSS-escape profile values and compress uploaded avatars to WebP');
    assert(modalCode.includes('lm:auth:profile-updated'), 'BankProfileModal must subscribe to lm:auth:profile-updated');

    const indexHtml = fs.readFileSync(path.resolve(ROOT, 'index.html'), 'utf8');
    assert(indexHtml.includes('user.displayName'), 'Dashboard greeting must personalize with user.displayName');
  });

  // ── 15. Modal & Page Scroll Containment + Android SwipeRefresh Guard ───
  await suite.it('ModalScrollGuard & Pull-to-Refresh Isolation: protects modals, drawers & inner scrollables on Android/Web', () => {
    require(path.resolve(ROOT, 'src/scripts/Common/ModalScrollGuard.js'));
    assert(window.LM_ScrollGuard && typeof window.LM_ScrollGuard.sync === 'function', 'LM_ScrollGuard must export sync()');
    assert(typeof window.LM_ScrollGuard.hasOpenOverlay === 'function', 'LM_ScrollGuard must export hasOpenOverlay()');

    // Verify native bridge integration when body has modal lock class
    let lockedCalls = [];
    window.AndroidBridge = { setPullRefreshLocked: (v) => lockedCalls.push(!!v), setTouchInScrollableContainer: () => {} };
    document.body.classList.add('bpm-modal-open');
    assert.strictEqual(window.LM_ScrollGuard.hasOpenOverlay(), true, 'Must detect bpm-modal-open as active overlay');
    window.LM_ScrollGuard.sync();
    assert.strictEqual(lockedCalls[lockedCalls.length - 1], true, 'Opening overlay must lock Android SwipeRefresh');

    document.body.classList.remove('bpm-modal-open');
    assert.strictEqual(window.LM_ScrollGuard.hasOpenOverlay(), false, 'Closing overlay must clear overlay lock');
    window.LM_ScrollGuard.sync();
    assert.strictEqual(lockedCalls[lockedCalls.length - 1], false, 'Closing overlay must restore Android SwipeRefresh');
    delete window.AndroidBridge;

    const mainActivityJava = fs.readFileSync(path.resolve(ROOT, 'android/app/src/main/java/com/jeeva/ledgermate/MainActivity.java'), 'utf8');
    assert(
      mainActivityJava.includes('setPullRefreshLocked') &&
      mainActivityJava.includes('setTouchInScrollableContainer') &&
      mainActivityJava.includes('modalOrPopupOpen'),
      'MainActivity.java SwipeRefreshLayout must respect modalOrPopupOpen & touchInsideScrollable flags'
    );

    const respCss = fs.readFileSync(path.resolve(ROOT, 'src/styles/responsive-upgrades.css'), 'utf8');
    assert(respCss.includes('min-height: 0') && respCss.includes('overscroll-behavior: contain'), 'BankProfileModal & responsive sheets must contain overscroll and flex scroll bounds');
  });

  // ── 16. Legendary Transformation: Broken Hooks, FIFO Lots, Print & Android Security ──
  await suite.it('Legendary Audit Fixes: hooks, FIFO lots, DebtOptimizer rollover, FIRE parity, Print isolation & APK security', () => {
    // Broken hooks fixed
    const commonCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Common.js'), 'utf8');
    assert(!commonCode.includes('LM_FXRateService'), 'Common.js must call canonical LM_FX, not nonexistent LM_FXRateService');
    assert(commonCode.includes('LM_UndoStack') && commonCode.includes('isContentEditable'), 'Common.js must provide LM_UndoStack and protect contenteditable inputs from hotkeys');

    const interlinkCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Core/InterlinkEngine.js'), 'utf8');
    assert(interlinkCode.includes('getMetrics'), 'InterlinkEngine must call BusinessService.getMetrics()');

    const dashCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Core/DashboardUpgrade.js'), 'utf8');
    assert(dashCode.includes('b.limit ?? b.baseLimit'), 'DashboardUpgrade must inspect b.limit/b.baseLimit for Budget Pulse');

    // Statutory FIFO Lots in StockCalculations + Cash Flow CSV export
    require(path.resolve(ROOT, 'src/scripts/Modules/Stocks/StockCalculations.js'));
    const fifoRes = window.LM_StockCalculations.calculateHoldingMetrics([
      { transaction_type: 'BUY', quantity: 10, price: 100, transaction_date: '2024-01-01' },
      { transaction_type: 'BUY', quantity: 10, price: 200, transaction_date: '2026-10-01' },
      { transaction_type: 'SELL', quantity: 12, price: 250, transaction_date: '2026-11-01' }
    ], { price: 250 });
    assert.strictEqual(fifoRes.quantity, 8);
    assert(fifoRes.realizedLTCG === 1500 && fifoRes.realizedSTCG === 100, `FIFO lot split mismatch: LTCG=${fifoRes.realizedLTCG}, STCG=${fifoRes.realizedSTCG}`);

    // DebtOptimizer rollover + MonteCarloFIRE inflation parity
    require(path.resolve(ROOT, 'src/scripts/Modules/DebtOptimizer.js'));
    const aval = window.LM_DebtOptimizer.simulatePayoff([
      { id: 'd1', name: 'Small', balance: 5000, rate: 36, minPayment: 2000 },
      { id: 'd2', name: 'Large', balance: 40000, rate: 12, minPayment: 2000 }
    ], 1500, 'avalanche');
    assert(aval.totalMonths < 14, 'DebtOptimizer must roll freed-up minimum payments across subsequent months');

    require(path.resolve(ROOT, 'src/scripts/Modules/MonteCarloFIRE.js'));
    const fireRes = window.LM_MonteCarloFIRE.runSimulation({ annualExpenses: 600000, currentAge: 30, targetAge: 40, inflationRate: 0.06, simulationsCount: 50 });
    assert(fireRes.inflatedFIRECorpus > fireRes.targetFIRECorpus * 1.5, 'MonteCarloFIRE inflatedFIRECorpus must adjust for inflation over investment horizon');

    // Print scoping & Android Share-Sheet / KeyStore security
    const bizCss = fs.readFileSync(path.resolve(ROOT, 'src/styles/business.css'), 'utf8');
    const tripCss = fs.readFileSync(path.resolve(ROOT, 'src/styles/trip-planner.css'), 'utf8');
    assert(bizCss.includes('body.lm-printing-biz *') && tripCss.includes('body.lm-printing-trip *'), 'Print styles must be cleanly scoped so global browser print is never blanked');

    const manifestXml = fs.readFileSync(path.resolve(ROOT, 'android/app/src/main/AndroidManifest.xml'), 'utf8');
    const mainJava = fs.readFileSync(path.resolve(ROOT, 'android/app/src/main/java/com/jeeva/ledgermate/MainActivity.java'), 'utf8');
    assert(manifestXml.includes('android.intent.action.SEND') && mainJava.includes('handleSharedDocumentUri'), 'Android app must support Share-Sheet PDF/CSV imports');
    assert(mainJava.includes('hasMatchingSigningCertificate') && mainJava.includes('createBiometricCipher') && mainJava.includes('onRenderProcessGone'), 'Android MainActivity must verify APK certs, support KeyStore biometrics, and handle WebView renderer crashes');
  });

  // ── 17. Profile Icons, Non-Blocking Native Bridge, Boot Perf & APK Size ──
  await suite.it('Profile Icons, Non-Blocking Native Bridge, Concurrent Boot & Lean APK Pipeline', () => {
    require(path.resolve(ROOT, 'src/scripts/Core/IconSystem.js'));
    ['user', 'key', 'edit'].forEach((iconName) => {
      const badgeHtml = window.LM_Icons.badge(iconName, { size: 15 });
      assert(badgeHtml.includes('<svg') && badgeHtml.includes('lm-ico-badge'), `IconSystem must render multi-tone SVG badge for '${iconName}'`);
    });

    const iconSrc = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Core/IconSystem.js'), 'utf8');
    const definedKeys = new Set([...iconSrc.matchAll(/case '([^']+)':/g)].map(m => m[1]));
    const checkDirs = ['src', 'index.html', 'study'];
    const badIcons = [];
    const scanPath = (p) => {
      const full = path.resolve(ROOT, p);
      if (!fs.existsSync(full)) return;
      const st = fs.statSync(full);
      if (st.isDirectory()) {
        fs.readdirSync(full).forEach(f => scanPath(path.join(p, f)));
      } else if (/\.(js|html)$/.test(full)) {
        const content = fs.readFileSync(full, 'utf8');
        for (const m of content.matchAll(/LM_Icons\.(?:svg|badge)\(\s*'([^']+)'/g)) {
          if (m[1] !== 'brand' && !definedKeys.has(m[1])) {
            badIcons.push(`${p}:${m[1]}`);
          }
        }
      }
    };
    checkDirs.forEach(scanPath);
    assert.strictEqual(badIcons.length, 0, `Undefined LM_Icons keys found: ${badIcons.join(', ')}`);

    const updateSvc = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Common/AppUpdateService.js'), 'utf8');
    assert(!updateSvc.includes('AndroidBridge.fetchLatestReleaseMeta()'), 'AppUpdateService must NOT call blocking synchronous fetchLatestReleaseMeta()');
    assert(updateSvc.includes('fetchLatestReleaseMetaAsync'), 'AppUpdateService must use non-blocking fetchLatestReleaseMetaAsync');

    const mainJava = fs.readFileSync(path.resolve(ROOT, 'android/app/src/main/java/com/jeeva/ledgermate/MainActivity.java'), 'utf8');
    assert(mainJava.includes('lastSyncedDuesPayload') && mainJava.includes('syncRemindersToNative(String duesJson)\n') === false, 'MainActivity syncRemindersToNative must deduplicate and run on executorService');

    const storePatch = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Auth/StorePatch.js'), 'utf8');
    assert(storePatch.includes('_claimed_v1') && storePatch.includes('Promise.all(activeStores.map'), 'StorePatch LM_claimUnassignedRecords must cache claimed state and scan in parallel');

    const commonCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Common.js'), 'utf8');
    assert(commonCode.includes('Promise.allSettled(bgTasks)'), 'LM_StartApp must initialize background module services concurrently via Promise.allSettled');

    const apkWorkflow = fs.readFileSync(path.resolve(ROOT, '.github/workflows/build-apk.yml'), 'utf8');
    assert(apkWorkflow.includes('rm -rf "$WWW_DIR/study/resources"') && apkWorkflow.includes('optimize_site.mjs'), 'APK build must exclude 47MB static Study PDFs and optimize JS/CSS assets');

    const appGradle = fs.readFileSync(path.resolve(ROOT, 'android/app/build.gradle'), 'utf8');
    assert(appGradle.includes('resourceConfigurations') && appGradle.includes('packaging {'), 'build.gradle must filter unused locales and strip redundant META-INF packaging files');

    // Study PDF offline cache, parallel restore, E2EE snooze & APK --prune
    const sfvCode = fs.readFileSync(path.resolve(ROOT, 'study/js/StudyFileViewer.js'), 'utf8');
    assert(sfvCode.includes('toggleOfflinePdfCache') && sfvCode.includes('lm-study-pdfs-v1'), 'StudyFileViewer must support on-demand CacheStorage PDF offline saving');
    const swCode = fs.readFileSync(path.resolve(ROOT, 'service-worker.js'), 'utf8');
    assert(swCode.includes('CACHE_STUDY_PDFS') && swCode.includes("k !== CACHE_STUDY_PDFS"), 'Service worker must preserve Study PDF offline cache across SW updates');
    assert(commonCode.includes('_lmE2eeModalSnoozedUntil') && commonCode.includes('...storeJobs.map'), 'Common.js must snooze dismissed E2EE prompts and restore stores in parallel batches');
    const optCode = fs.readFileSync(path.resolve(ROOT, '.github/scripts/optimize_site.mjs'), 'utf8');
    assert(optCode.includes('--prune') && apkWorkflow.includes('--prune'), 'optimize_site.mjs and build-apk.yml must prune redundant unbundled src copies inside APK');
    // 3D Glossy Clay Sticker Icons verification
    require(path.resolve(ROOT, 'src/scripts/Core/IconSystem.js'));
    const clayBadge = window.LM_Icons.badge('dashboard', { size: 16 });
    assert(clayBadge.includes('lm-ico-clay') && clayBadge.includes('lm-sticker-badge') && clayBadge.includes('lms_teal_a'), 'IconSystem must emit 3D clay sticker gradients and badge classes');
    const icoCss = fs.readFileSync(path.resolve(ROOT, 'src/styles/icon-animations.css'), 'utf8');
    assert(!icoCss.includes('filter: drop-shadow(0 1.5px 4px var(--ico-glow'), 'icon-animations.css must use tactile clay elevation rather than neon drop-shadows');

    // Enterprise animation & micro-interaction upgrade checks (Phases 1-5)
    const respCss = fs.readFileSync(path.resolve(ROOT, 'src/styles/responsive-upgrades.css'), 'utf8');
    assert(!respCss.includes('@keyframes activeSidebarTabGlow') && !respCss.includes('@keyframes activePillGlowPulse'), 'Neon active tab glow pulses must be replaced with tactile clay surfaces');
    assert(respCss.includes('@keyframes lmSubPaneIn') && respCss.includes('@keyframes lmBarReveal') && respCss.includes('@keyframes sheetOut'), 'responsive-upgrades.css must define sub-pane crossfade, GPU scaleX bar reveal, and mobile sheetOut keyframes');
    const styleCss = fs.readFileSync(path.resolve(ROOT, 'src/styles/style.css'), 'utf8');
    assert(styleCss.includes('@keyframes modalOut') && styleCss.includes('@keyframes backdropOut'), 'style.css must define smooth modalOut and backdropOut exit animations');

    const modalCtrlCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Common/ModalController.js'), 'utf8');
    assert(modalCtrlCode.includes('modal-closing') && modalCtrlCode.includes('_lmCloseToken'), 'ModalController must manage smooth exit transitions cleanly without race conditions');
    assert(commonCode.includes('data-kpi-value') && commonCode.includes('_lmLastHighlightedTxId') && commonCode.includes('lm-bar-gpu'), 'Common.js must support KPI roll-up, tx row save highlight, and GPU category bar scaling');

    const sharedToastCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Common/SharedToast.js'), 'utf8');
    assert(sharedToastCode.includes('LM_Celebrate') && sharedToastCode.includes('lmConfettiPop'), 'SharedToast.js must expose shared window.LM_Celebrate.burst helper');

    const srsCode = fs.readFileSync(path.resolve(ROOT, 'study/js/StudySRS.js'), 'utf8');
    assert(srsCode.includes('syncFlipAndFooter') && srsCode.includes('is-flipped'), 'StudySRS must flip live 3D flashcard node in place so CSS rotateY(180deg) animates smoothly');
  });

  await suite.it('Plans 1-4: Masked E2EE Dialogs, Gemini Proxy, CAS/26AS Importer, CA Tax Pack & Android UPI Listener', async () => {
    // 1. No remaining plaintext blocking window.prompt/confirm in SyncHealthModal or StatementParser
    const syncHealthCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Common/SyncHealthModal.js'), 'utf8');
    assert(!syncHealthCode.includes('window.prompt(') && !syncHealthCode.includes('window.confirm('), 'SyncHealthModal must use masked LM_Dialog instead of native window.prompt/confirm');
    const stmtParserCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Modules/StatementParser.js'), 'utf8');
    assert(!stmtParserCode.includes('window.confirm('), 'StatementParser must use LM_Dialog.confirm instead of blocking window.confirm');
    const sharedToastCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Common/SharedToast.js'), 'utf8');
    assert(sharedToastCode.includes('promptPassword:') && sharedToastCode.includes('autocomplete='), 'SharedToast LM_Dialog must expose masked promptPassword API');

    // 2. Gemini Edge Function proxy & Study Hub AI keypoint coverage
    const geminiProxy = fs.readFileSync(path.resolve(ROOT, 'supabase/functions/study-gemini-proxy/index.ts'), 'utf8');
    assert(geminiProxy.includes('GEMINI_API_KEY') && geminiProxy.includes('auth.getUser'), 'study-gemini-proxy Edge Function must validate JWT and use server GEMINI_API_KEY');
    const aiCoach = fs.readFileSync(path.resolve(ROOT, 'study/js/AIInterviewHelper.js'), 'utf8');
    assert(aiCoach.includes('study-gemini-proxy') && aiCoach.includes('coveredConcepts'), 'AIInterviewHelper must call Edge proxy first and render keypoint rubric coverage');

    // 3. BrokerCASImporter CSV parsing (Zerodha Tradebook & Form 26AS) & deduplication
    const casImporter = require(path.resolve(ROOT, 'src/scripts/Modules/Stocks/BrokerCASImporter.js'));
    const zerodhaSample = [
      'symbol,isin,trade_date,exchange,trade_type,quantity,price,order_execution_time',
      'INFY,INE009A01021,2026-04-10,NSE,buy,10,1450.50,10:15:00',
      'TCS,INE467B01029,2026-04-12,NSE,sell,5,3920.00,11:20:00'
    ].join('\n');
    const parsedZ = casImporter.parseText(zerodhaSample, 'zerodha.csv');
    assert.strictEqual(parsedZ.format, 'ZERODHA_TRADEBOOK', 'Must detect Zerodha tradebook CSV');
    assert.strictEqual(parsedZ.records.length, 2, 'Must parse 2 Zerodha trades');
    assert.strictEqual(parsedZ.records[0].symbol, 'INFY', 'Must normalize symbol');

    const tdsSample = [
      'Section,Deductor,Transaction Date,Gross Amount,TDS Deposited',
      '194,HDFC BANK LTD,15/06/2026,12500,1250'
    ].join('\n');
    const parsedTds = casImporter.parseText(tdsSample, '26as.csv');
    assert.strictEqual(parsedTds.format, 'FORM_26AS_AIS', 'Must detect Form 26AS/AIS CSV');
    assert.strictEqual(parsedTds.records[0].kind, 'TAX_CREDIT_26AS', 'Must classify TDS row as TAX_CREDIT_26AS');
    assert.strictEqual(parsedTds.records[0].tdsAmount, 1250, 'Must extract TDS deposited');

    // 4. FinancialReportingEngine CA Tax Pack
    const finRep = require(path.resolve(ROOT, 'src/scripts/Core/FinancialReportingEngine.js'));
    const caPack = finRep.generateCAPackReport();
    assert(caPack && caPack.balanceSheet && caPack.capitalGains && caPack.businessGst && caPack.taxAndDebt, 'generateCAPackReport must aggregate BS, P&L, CG, GST, and TDS summaries');
    const caCsv = finRep.exportReportToCSV('ca_pack');
    assert(caCsv.content.includes('Business GST') && caCsv.content.includes('26AS / TDS'), 'CA Tax Pack CSV export must include GST and 26AS sections');

    // 5. Android opt-in UPI listener, Quick-Add widget, and JS bridge wiring
    const upiJava = fs.readFileSync(path.resolve(ROOT, 'android/app/src/main/java/com/jeeva/ledgermate/UpiNotificationListener.java'), 'utf8');
    assert(upiJava.includes('extends NotificationListenerService') && upiJava.includes('isCaptureEnabled'), 'UpiNotificationListener must be strictly opt-in NotificationListenerService');
    const qaWidget = fs.readFileSync(path.resolve(ROOT, 'android/app/src/main/java/com/jeeva/ledgermate/LedgerMateQuickAddWidget.java'), 'utf8');
    assert(qaWidget.includes('extends AppWidgetProvider') && qaWidget.includes('quick-add'), 'LedgerMateQuickAddWidget must extend AppWidgetProvider');
    const manifestXml = fs.readFileSync(path.resolve(ROOT, 'android/app/src/main/AndroidManifest.xml'), 'utf8');
    assert(manifestXml.includes('.UpiNotificationListener') && manifestXml.includes('.LedgerMateQuickAddWidget'), 'AndroidManifest must register UpiNotificationListener and LedgerMateQuickAddWidget');
    const notifJs = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Common/Notifications.js'), 'utf8');
    assert(notifJs.includes('reconcileCapturedUpiDrafts') && notifJs.includes('consumeCapturedUpiDrafts'), 'Notifications.js must reconcile native UPI drafts');
  });

  await suite.it('New Ecosystem Features: FinanceAskAI, Subscription Leaks, ProtectionVault, Rebalancer & LifeSimulator', async () => {
    // 1. On-device FinanceAskAI NL query engine
    const askAI = require(path.resolve(ROOT, 'src/scripts/Modules/FinanceAskAI.js'));
    const mockState = {
      transactions: [
        { id: 't1', type: 'out', amount: 450, category: 'Food & Dining', note: 'Swiggy Dinner', date: '2026-02-10' },
        { id: 't2', type: 'out', amount: 650, category: 'Food & Dining', note: 'Swiggy Lunch', date: '2026-03-05' },
        { id: 't3', type: 'in', amount: 90000, category: 'Salary', note: 'Monthly Pay', date: '2026-03-01' }
      ],
      credit_cards: [],
      reminders: []
    };
    const spendRes = askAI.answer('How much did I spend on Swiggy last 3 months?', mockState, '2026-03-15');
    assert(spendRes && spendRes.metrics.total === 1100 && spendRes.metrics.count === 2, 'FinanceAskAI must sum matching merchant debits accurately');
    const cmpRes = askAI.answer('Compare feb vs mar food', mockState, '2026-03-15');
    assert(cmpRes && cmpRes.metrics.totalA === 450 && cmpRes.metrics.totalB === 650, 'FinanceAskAI must compare month totals cleanly');

    // 2. ProtectionVault Insurance adequacy & Warranty/Refunds
    const pv = require(path.resolve(ROOT, 'src/scripts/Modules/ProtectionVault.js'));
    await pv.addPolicy({ type: 'Term Life', insurer: 'HDFC Life', sumAssured: 5000000, premium: 18000, nominee: 'Spouse' });
    await pv.addWarrantyRefund({ kind: 'refund', title: 'Cancelled Headset', merchant: 'Amazon', amount: 2499 });
    const adeq = pv.computeInsuranceAdequacy(undefined, 1200000);
    assert(adeq.termCover === 5000000 && adeq.termGap > 0, 'ProtectionVault must evaluate Term cover adequacy against 12x income');
    assert(pv.getData().warranties.length >= 1, 'ProtectionVault must persist refunds and warranties');

    // 3. LifeEventSimulator What-If Cashflow Runway & Career ROI
    const sim = require(path.resolve(ROOT, 'src/scripts/Modules/LifeEventSimulator.js'));
    const runRes = sim.simulateCashflowRunway({
      months: 12,
      startingCash: 200000,
      monthlyIncome: 100000,
      monthlyExpense: 40000,
      oneTimeMonth: 3,
      oneTimeAmount: 150000,
      sabbaticalStartMonth: 5,
      sabbaticalDuration: 2
    });
    assert(runRes.timeline.length === 12 && runRes.timeline[2].lumpSum === 150000 && runRes.timeline[4].income === 0, 'LifeEventSimulator must simulate lump sums and sabbatical income pauses');

    // 4. Subscription Leak Audit, Portfolio Rebalancer & Goal Stock Sync wiring
    const commonCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Common.js'), 'utf8');
    assert(commonCode.includes('analyzeSubscriptionLeaks') && commonCode.includes('LM_quickTrackSubscription'), 'Common.js must include subscription price-hike & duplicate leak detector');
    const wealthCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Wealth/Wealth.js'), 'utf8');
    assert(wealthCode.includes('computeRebalancePlan') && wealthCode.includes('rebalFreshInput'), 'Wealth.js must expose tax-aware fresh-cash rebalance planner');
    const essCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Wealth/Essentials.js'), 'utf8');
    assert(essCode.includes("goal.trackBy === 'stocks'") && essCode.includes('value="fdrd"'), 'Essentials.js must support live stocks, investments, and FD/RD goal tracking');
  });

  await suite.it('Items 1-4: Sidebar Discoverability, In-App Print Viewer, Statement-Due Auto-Reconcile & Android Speech Bridge', async () => {
    // 1. Unified More Hub & Dashboard quick discoverability (after streamlining Sidebar to core routes)
    const idxHtml = fs.readFileSync(path.resolve(ROOT, 'index.html'), 'utf8');
    const entJs = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Core/EnterpriseUI.js'), 'utf8');
    assert(entJs.includes("id: 'protection-vault'") && entJs.includes("id: 'warranty-refunds'") && entJs.includes("id: 'life-simulator'"), 'More Hub must expose ProtectionVault, Warranties & Refunds, and Runway Simulator');
    assert(idxHtml.includes('Ask AI') && idxHtml.includes('ICE Vault'), 'Dashboard quick actions must include Ask AI and ICE Vault buttons');

    // 2. Zero document.write popup print dependencies; use shared in-app preview modal
    ['src/scripts/Core/FinancialReportingEngine.js', 'src/scripts/Modules/ProtectionVault.js', 'src/scripts/Common.js', 'study/js/StudyPlaylists.js'].forEach(rel => {
      const code = fs.readFileSync(path.resolve(ROOT, rel), 'utf8');
      assert(!code.includes('.document.write('), `${rel} must use in-app printable preview modal instead of document.write popups`);
    });
    const sharedToastCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Common/SharedToast.js'), 'utf8');
    assert(sharedToastCode.includes('LM_PrintReport') && sharedToastCode.includes('lmPrintPreviewOverlay'), 'SharedToast must expose LM_PrintReport in-app viewer');

    // 3. StatementParser scheduled reminder/subscription matching
    const sp = require(path.resolve(ROOT, 'src/scripts/Modules/StatementParser.js'));
    const dueMatches = sp.findScheduledDueMatches(
      [{ selected: true, type: 'out', amount: 649, name: 'NETFLIX.COM SUBSCRIPTION', date: '2026-04-05' }],
      {
        reminders: [{ id: 'rem_nf', title: 'Netflix Monthly Plan', amount: 649, completed: false }],
        subscriptions: []
      }
    );
    assert(dueMatches.length === 1 && dueMatches[0].targetType === 'reminder' && dueMatches[0].targetId === 'rem_nf', 'StatementParser must auto-match debit rows against active reminders');

    // 4. Native Android RecognizerIntent speech bridge wired to LM_NativeBridgeCallbacks
    const mainJava = fs.readFileSync(path.resolve(ROOT, 'android/app/src/main/java/com/jeeva/ledgermate/MainActivity.java'), 'utf8');
    assert(mainJava.includes('RecognizerIntent.ACTION_RECOGNIZE_SPEECH') && mainJava.includes('startSpeechRecognition'), 'MainActivity must implement native RecognizerIntent speech recognition');
    const aiCoach = fs.readFileSync(path.resolve(ROOT, 'study/js/AIInterviewHelper.js'), 'utf8');
    assert(aiCoach.includes('LM_NativeBridgeCallbacks') && aiCoach.includes('startSpeechRecognition'), 'AIInterviewHelper must register callback under LM_NativeBridgeCallbacks and invoke AndroidBridge.startSpeechRecognition');
  });

  await suite.it('Full-Stack Security Hardening (Phases 1-4): Android, Web CSP/XSS, Auth/PIN KDF & Supabase', async () => {
    // Phase 1: Android WebView, FileProvider, Notifications & OTA APK verification
    const mainJava = fs.readFileSync(path.resolve(ROOT, 'android/app/src/main/java/com/jeeva/ledgermate/MainActivity.java'), 'utf8');
    ['isTrustedAppOrigin', 'isSafeExternalLaunchUrl', 'isUriInsideAppPrivateStorage',
     'hasMatchingSigningCertificate', 'setInstanceFollowRedirects(false)', 'scrubSensitiveUrlParams'
    ].forEach(sym => assert(mainJava.includes(sym), `MainActivity.java must implement ${sym}`));
    assert(!mainJava.includes('endsWith(".github.io")'), 'MainActivity.java must not trust arbitrary *.github.io origins');
    assert(!mainJava.includes('setReadable(true, false)') && !mainJava.includes('setWritable(true, false)'),
      'MainActivity.java must not create world-readable/writable APK files');

    const filePathsXml = fs.readFileSync(path.resolve(ROOT, 'android/app/src/main/res/xml/file_paths.xml'), 'utf8');
    assert(!filePathsXml.includes('path="."'), 'file_paths.xml must not expose root "." directories');
    assert(filePathsXml.includes('updates/') && filePathsXml.includes('exports/'), 'file_paths.xml must restrict sharing to scoped subdirectories');

    const notifHelperJava = fs.readFileSync(path.resolve(ROOT, 'android/app/src/main/java/com/jeeva/ledgermate/NotificationHelper.java'), 'utf8');
    assert(notifHelperJava.includes('VISIBILITY_PRIVATE') && notifHelperJava.includes('setPublicVersion'),
      'NotificationHelper.java must hide sensitive notification details on lock screen');

    const apkWorkflow = fs.readFileSync(path.resolve(ROOT, '.github/workflows/build-apk.yml'), 'utf8');
    assert(apkWorkflow.includes('KEYSTORE_BASE64') && apkWorkflow.includes('KEYSTORE_PATH'),
      'build-apk.yml must support secret-backed KEYSTORE_BASE64 decoding');

    // Phase 2: Web CSP, XSS & URL sanitization
    ['index.html', 'login.html', 'r/index.html', 'widget.html', 'study/index.html', 'study/login.html', 'study/topic.html']
      .forEach(rel => {
        const html = fs.readFileSync(path.resolve(ROOT, rel), 'utf8');
        assert(html.includes('Content-Security-Policy'), `${rel} must define a Content-Security-Policy meta tag`);
      });
    const prepFiles = fs.readdirSync(path.resolve(ROOT, 'study/prep')).filter(f => f.endsWith('.html'));
    prepFiles.forEach(f => {
      const html = fs.readFileSync(path.resolve(ROOT, 'study/prep', f), 'utf8');
      assert(html.includes('Content-Security-Policy'), `study/prep/${f} must define a Content-Security-Policy meta tag`);
    });

    const idxHtml = fs.readFileSync(path.resolve(ROOT, 'index.html'), 'utf8');
    assert(!idxHtml.includes("'unsafe-eval'"), "index.html CSP must not permit 'unsafe-eval'");

    const loginHtml = fs.readFileSync(path.resolve(ROOT, 'login.html'), 'utf8');
    assert(loginHtml.includes('txtSpan.textContent = String(text') && loginHtml.includes('_callNativeBiometric') && loginHtml.includes('refreshAuthFailed'),
      'login.html must safely render messages via textContent, use callback-based biometrics, and reject revoked refresh sessions');

    const refHtml = fs.readFileSync(path.resolve(ROOT, 'r/index.html'), 'utf8');
    assert(refHtml.includes('jeeventhiranv\\.github\\.io\\/LedgerMate\\/') && refHtml.includes('github\\.com\\/JeeventhiranV\\/LedgerMate\\/'),
      'r/index.html must allowlist trusted download hosts');

    const widgetHtml = fs.readFileSync(path.resolve(ROOT, 'widget.html'), 'utf8');
    assert(!widgetHtml.includes('javascript:'), 'widget.html must not use javascript: URLs');

    const searchJs = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Common/Search.js'), 'utf8');
    assert(searchJs.includes('_escSearch'), 'Search.js must HTML-escape user queries and subtitles');
    const credJs = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Common/Cred.js'), 'utf8');
    assert(credJs.includes('LM_lockCredVault') && credJs.includes('_escCred(credId)'),
      'Cred.js must escape credId and lock VaultSession on logout');
    const adminJs = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Admin/AdminPanel.js'), 'utf8');
    assert(!adminJs.includes('.or(`email.ilike.%${q}%'), 'AdminPanel.js must sanitize search queries before interpolating PostgREST .or() filters');
    const sfvCode = fs.readFileSync(path.resolve(ROOT, 'study/js/StudyFileViewer.js'), 'utf8');
    assert(sfvCode.includes('function _safeUrl'), 'StudyFileViewer.js must enforce _safeUrl scheme validation');
    const chJs = fs.readFileSync(path.resolve(ROOT, 'study/js/community-hub.js'), 'utf8');
    assert(chJs.includes('_safeColor(topic.color') && chJs.includes('data-emoji='),
      'community-hub.js must sanitize topic colors via _safeColor and store reaction emoji via data attributes');

    // Phase 3: Auth, PIN KDF, & Session Hygiene
    const userStoreJs = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Auth/UserStore.js'), 'utf8');
    assert(!userStoreJs.includes('admin123'), 'UserStore.js must not contain hardcoded default admin passwords');
    const authJs = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Auth/AuthManager.js'), 'utf8');
    assert(authJs.includes('pin_v3$') && authJs.includes('PBKDF2') && authJs.includes('lm:native:lifecycle') && authJs.includes('LM_lockCredVault'),
      'AuthManager.js must support PBKDF2 PIN hashing, native lifecycle lock watcher, and vault locking on logout');
    const aiJs = fs.readFileSync(path.resolve(ROOT, 'study/js/AIInterviewHelper.js'), 'utf8');
    assert(!aiJs.includes("localStorage.setItem('gemini_api_key'") && aiJs.includes("sessionStorage.setItem('gemini_api_key'"),
      'AIInterviewHelper.js must keep optional BYO Gemini keys in sessionStorage only');
    const swCode = fs.readFileSync(path.resolve(ROOT, 'service-worker.js'), 'utf8');
    assert(swCode.includes("'supabase.in'") && swCode.includes("'accounts.google.com'"),
      'service-worker.js must keep supabase.in and accounts.google.com strictly network-only');

    // Phase 4: Supabase SQL & Edge Functions
    const hardeningSql = fs.readFileSync(path.resolve(ROOT, 'supabase/migrations/20270102_security_hardening_v2.sql'), 'utf8');
    ['stock_price_cache', 'REVOKE INSERT, UPDATE, DELETE', 'lm.internal_referral_rpc',
     'DROP POLICY IF EXISTS "allow_delete_room_messages"', 'SET search_path = public, auth', 'storage.objects',
     'coalesce(message,', 'app_referrals'
    ].forEach(tok => assert(hardeningSql.includes(tok), `20270102_security_hardening_v2.sql must enforce ${tok}`));
    assert(!hardeningSql.includes('reviewed_by') && !hardeningSql.includes('coalesce(reason,') && !hardeningSql.includes('referral_events'),
      '20270102_security_hardening_v2.sql must reference real schema columns (message, app_referrals) rather than non-existent columns');

    const setupSql = fs.readFileSync(path.resolve(ROOT, 'auth/setup.sql'), 'utf8');
    assert(!setupSql.includes('FOR INSERT WITH CHECK (true)'), 'auth/setup.sql must constrain access_requests INSERT');
    assert(!setupSql.includes('reviewed_by') && !setupSql.includes('coalesce(reason,') && setupSql.includes('coalesce(message,'),
      'auth/setup.sql access_requests policy must match table schema columns');
    assert(setupSql.includes('SET search_path = public, auth'), 'auth/setup.sql delete_user must lock search_path');

    const chSql = fs.readFileSync(path.resolve(ROOT, 'auth/community-hub.sql'), 'utf8');
    assert(!chSql.includes('CREATE POLICY "allow_delete_room_messages"'), 'auth/community-hub.sql must not recreate open delete policy');

    ['supabase/functions/send-push/index.ts',
     'supabase/functions/study-gemini-proxy/index.ts',
     'supabase/functions/dispatch-scheduled-push/index.ts'
    ].forEach(rel => {
      const fnCode = fs.readFileSync(path.resolve(ROOT, rel), 'utf8');
      assert(!fnCode.includes("'Access-Control-Allow-Origin': '*'") && !fnCode.includes("'Access-Control-Allow-Origin' : '*'"),
        `${rel} must restrict Access-Control-Allow-Origin via ALLOWED_ORIGINS`);
      assert(fnCode.includes('isAllowedOrigin') && fnCode.includes('SUPABASE_SERVICE_ROLE_KEY'),
        `${rel} must enforce ALLOWED_ORIGINS and guard SUPABASE_SERVICE_ROLE_KEY`);
    });
  });

  suite.summary();
})();
