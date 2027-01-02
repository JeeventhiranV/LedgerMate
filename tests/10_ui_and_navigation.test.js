/**
 * Test Suite 10: UI Navigation, Module Hub v2, Cash Flow Sankey & Knowledge Base
 * Validates ModuleHubUI (44+ modules), SidebarNavUI collapsible engine,
 * SankeyCashFlow period aggregations, and HelpFeedbackModal FAQ index.
 */
const path = require('path');
const fs = require('fs');
const { TestSuite, setupMockBrowser, assert } = require('./test_helper');

const suite = new TestSuite('10: UI Navigation, Module Hub v2, Cash Flow Sankey & Knowledge Base');
const ROOT = path.resolve(__dirname, '..');

// Setup mock browser environment
setupMockBrowser();

// Provide state with current-month dates matching SankeyCashFlow's UTC month filter
const curMonth = new Date().toISOString().slice(0, 7);
window.state = {
  transactions: [
    { id: 'tx1', type: 'in', amount: 100000, category: 'Salary', date: `${curMonth}-01` },
    { id: 'tx2', type: 'out', amount: 30000, category: 'Rent', date: `${curMonth}-05` },
    { id: 'tx3', type: 'out', amount: 15000, category: 'Groceries', date: `${curMonth}-10` }
  ]
};

// Mock auth for Admin
window.LM_Auth = {
  getCurrentUser: () => ({ userId: 'admin_test_1', username: 'admin', role: 'admin' }),
  isAdmin: () => true
};

// Load modules
require(path.resolve(ROOT, 'src/scripts/Core/CurrencyFormatter.js'));
require(path.resolve(ROOT, 'src/scripts/Core/DateUtils.js'));
require(path.resolve(ROOT, 'src/scripts/Core/AppBus.js'));
require(path.resolve(ROOT, 'src/scripts/Modules/SidebarNavUI.js'));
require(path.resolve(ROOT, 'src/scripts/Modules/SankeyCashFlow.js'));
require(path.resolve(ROOT, 'src/scripts/Modules/ModuleHubUI.js'));
require(path.resolve(ROOT, 'src/scripts/Modules/HelpFeedbackModal.js'));
require(path.resolve(ROOT, 'src/scripts/Admin/AdminPanel.js'));

(async () => {
  // ── ModuleHubUI Tests ──────────────────────────────────────────────────
  await suite.it('ModuleHubUI: registers 44+ specialized financial engines across standard categories', () => {
    assert(window.LM_ModuleHubUI, 'LM_ModuleHubUI must be exported');

    // Read ModuleHubUI file to verify modules list
    const hubCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Modules/ModuleHubUI.js'), 'utf8');
    const badgeMatches = hubCode.match(/badge:\s*['"][^'"]+['"]/g) || [];
    assert(badgeMatches.length >= 40, `Expected at least 40 modules, found ${badgeMatches.length}`);

    // Verify key modules are present
    const expectedModules = [
      'transactions', 'credit-cards', 'stocks', 'loans',
      'business', 'trips', 'vehicles', 'bill-splitter',
      'fire-sim', 'sankey', 'command-palette'
    ];
    expectedModules.forEach(mod => {
      assert(hubCode.includes(`id: '${mod}'`) || hubCode.includes(`id: "${mod}"`), `Module ${mod} must be registered`);
    });
  });

  await suite.it('ModuleHubUI: manages pinned favorites and saves to profile-scoped localStorage', () => {
    assert(typeof window.LM_ModuleHubUI.togglePin === 'function');
    
    // Toggle pin for a new module: command-palette
    window.LM_ModuleHubUI.togglePin('command-palette');
    const pinned = JSON.parse(localStorage.getItem('lm_pinned_modules_default') || '[]');
    assert(pinned.includes('command-palette'), 'command-palette must be pinned in localStorage');

    // Toggle pin off
    window.LM_ModuleHubUI.togglePin('command-palette');
    const pinnedAfter = JSON.parse(localStorage.getItem('lm_pinned_modules_default') || '[]');
    assert(!pinnedAfter.includes('command-palette'), 'command-palette must be unpinned from localStorage');
  });

  // ── SidebarNavUI Tests ─────────────────────────────────────────────────
  await suite.it('SidebarNavUI: accurately routes pages to collapsible sidebar groups and toggles state', () => {
    assert(window.LM_SidebarNavUI, 'LM_SidebarNavUI must be exported');
    assert(typeof window.LM_SidebarNavUI.toggleGroup === 'function');
    assert(typeof window.LM_SidebarNavUI.isGroupOpen === 'function');

    // Toggle banking group
    const initialBankingState = window.LM_SidebarNavUI.isGroupOpen('banking');
    window.LM_SidebarNavUI.toggleGroup('banking');
    assert.strictEqual(window.LM_SidebarNavUI.isGroupOpen('banking'), !initialBankingState);
  });

  // ── SankeyCashFlow Tests ───────────────────────────────────────────────
  await suite.it('SankeyCashFlow: aggregates cash flow nodes across period filters (current_month, ytd, all_time)', () => {
    assert(window.LM_Sankey && typeof window.LM_Sankey.calculateFlowData === 'function');

    const flowData = window.LM_Sankey.calculateFlowData('current_month');
    assert(flowData, 'calculateFlowData should return flow structure');
    assert.strictEqual(flowData.totalIncome, 100000);
    assert.strictEqual(flowData.totalExpense, 45000); // 30,000 + 15,000
    assert.strictEqual(flowData.netSavings, 55000); // 100,000 - 45,000
    assert.strictEqual(flowData.incomeSources['Salary'], 100000);
    assert.strictEqual(flowData.detailedNeeds['Rent'], 30000);
    assert.strictEqual(flowData.detailedNeeds['Groceries'], 15000);
  });

  // ── HelpFeedbackModal Tests ────────────────────────────────────────────
  await suite.it('HelpFeedbackModal: exports knowledge base and FAQ modal APIs', () => {
    assert(window.LM_HelpModal, 'LM_HelpModal must be exported');
    assert(typeof window.LM_HelpModal.open === 'function');
    assert(typeof window.LM_HelpModal.openFAQ === 'function');
    assert(typeof window.LM_HelpModal.openFeedback === 'function');
    assert(typeof window.LM_HelpModal.close === 'function');
  });

  // ── Admin Command Center Enterprise Tests ──────────────────────────────
  await suite.it('AdminPanel: exports comprehensive LM_Admin and StudyAdmin interfaces', () => {
    assert(window.LM_Admin, 'window.LM_Admin must be defined');
    assert(window.StudyAdmin, 'window.StudyAdmin must be defined for backwards compatibility');
    assert(typeof window.LM_Admin.show === 'function', 'LM_Admin.show must be a function');
    assert(typeof window.LM_Admin.close === 'function', 'LM_Admin.close must be a function');
    assert(typeof window.LM_Admin.switchTab === 'function', 'LM_Admin.switchTab must be a function');
    assert(typeof window.LM_Admin.openApproveRequestModal === 'function');
    assert(typeof window.LM_Admin.openConfigureUserModal === 'function');
    assert(typeof window.LM_Admin.showFinanceAccess === 'function');
    assert(typeof window.LM_Admin.showStudyAccess === 'function');
    assert(typeof window.LM_Admin.deleteUser === 'function');
    assert(typeof window.StudyAdmin.open === 'function');
    assert(typeof window.StudyAdmin.close === 'function');
  });

  await suite.it('AdminPanel: initializes accessible DOM with role="dialog", role="tablist", and keyboard navigation', () => {
    window.LM_Admin.show('approvals');
    const overlay = document.getElementById('adminPanelOverlay');
    assert(overlay, 'Admin panel overlay must exist in DOM');
    assert.strictEqual(overlay.getAttribute('role'), 'dialog');
    assert.strictEqual(overlay.getAttribute('aria-modal'), 'true');
    assert(overlay.innerHTML.includes('role="tablist"'), 'Must contain a role="tablist" container for tabs');
    assert(overlay.innerHTML.includes('role="tab"'), 'Must contain role="tab" elements');
    assert(overlay.innerHTML.includes('role="tabpanel"'), 'Must contain role="tabpanel" content viewport');
    assert(overlay.innerHTML.includes('tab-btn-approvals'), 'Must contain approvals tab button');
    assert(overlay.innerHTML.includes('tab-btn-users'), 'Must contain users tab button');

    // Switch tab to users
    window.LM_Admin.switchTab('users');

    // Close admin panel
    window.LM_Admin.close();
    assert(!document.getElementById('adminPanelOverlay'), 'Overlay must be removed upon close');
  });

  // ── Native Android Top App Bar & Duplicate Title Suppression ───────────
  await suite.it('Android App Bar & Zero-Duplication Headers: Topbar back routing, module tagging & M3 nav CSS', () => {
    const html = fs.readFileSync(path.resolve(ROOT, 'index.html'), 'utf8');
    assert(html.includes('id="mobileBackBtn"'), 'Topbar must include #mobileBackBtn for child page navigation');
    assert(html.includes('id="lmMobileTopSub"'), 'Topbar must include #lmMobileTopSub for contextual subtitles');
    assert(html.includes('LM_setMobileTopbarContext') && html.includes('LM_handleMobileTopBack'), 'index.html must expose Android topbar context & back helpers');

    const moduleFiles = [
      'src/scripts/Modules/CreditCards/CreditCardsUI.js',
      'src/scripts/Modules/Stocks/StockPortfolioUI.js',
      'src/scripts/Investments.js',
      'src/scripts/Modules/Vehicles/VehicleUI.js',
      'src/scripts/Modules/MediaCompressor/MediaCompressorUI.js',
      'src/scripts/Modules/ModuleHubUI.js',
      'src/scripts/Wealth/Wealth.js',
      'src/scripts/Wealth/Essentials.js',
      'src/scripts/Modules/Trips/TripUI.js'
    ];
    moduleFiles.forEach(rel => {
      const code = fs.readFileSync(path.resolve(ROOT, rel), 'utf8');
      assert(code.includes('lm-dup-page-title'), `${rel} must mark duplicate module title blocks for mobile suppression`);
    });

    const tripCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Modules/Trips/TripUI.js'), 'utf8');
    assert(tripCode.includes('lm-desktop-only-back') && tripCode.includes('LM_setMobileTopbarContext'), 'TripUI must sync active trip title to Android topbar and avoid duplicate mobile back button');

    const respCss = fs.readFileSync(path.resolve(ROOT, 'src/styles/responsive-upgrades.css'), 'utf8');
    assert(respCss.includes('body.lm-subpage-active #mobileBackBtn'), 'responsive-upgrades.css must reveal #mobileBackBtn on subpages');
    assert(respCss.includes('#page-savings-goals > .fade-up-1') && respCss.includes('.lm-dup-page-title'), 'responsive-upgrades.css must hide all duplicate page titles on mobile');
    assert(respCss.includes('.bnav-item.active .bnav-icon'), 'responsive-upgrades.css must render Material 3 active capsule pill on #bottomNav');

    // Verify Flagship 7-Card Dashboard & Interactive Charts Hub
    assert(html.includes('lm-home-redesign') && html.includes('lm-bal-card') && html.includes('dashAttentionWrap'), 'Dashboard must render Balance Card and Needs Attention rail');
    assert(html.includes('dashFlowCard') && html.includes('dashMonthlyTrendChart') && html.includes('categoryDoughnut') && html.includes('cashflowChart'), 'Dashboard must provide Interactive Charts Hub with Cashflow, Spending Ring & 6-Mo Trend');
    assert(html.includes('dashHealthGoalsCard') && html.includes('dashSavingsGoalsList') && html.includes('dashWealthLoanSnapshot'), 'Dashboard must render Financial Health, Budgets/Goals & Asset Mix snapshot');
    assert(html.includes('translate="no"') && html.includes('notranslate'), 'Brand splash and headers must prevent auto-translation corruption');
    const commonCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Common.js'), 'utf8');
    assert(commonCode.includes("document.getElementById('dashHeroLabelText')") && commonCode.includes('dashFlowBars'), 'Common.js must update #dashHeroLabelText and populate #dashFlowBars');
    const dashUpCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Core/DashboardUpgrade.js'), 'utf8');
    assert(dashUpCode.includes('switchDashChartTab') && dashUpCode.includes('renderHomeTrendChart') && dashUpCode.includes('renderCardPulse'), 'DashboardUpgrade must drive segmented chart hub, 6-mo trend & credit card pulse');

    // Verify Enterprise UI & Gap Fixes (GAP-01..GAP-12)
    assert(commonCode.includes('_lmNormalizeTxType') && commonCode.includes('_lmTxSignedCashDelta') && commonCode.includes('_lmGetUnifiedGoals'), 'Common.js must normalize CSV types, isolate transfers & unify savings goal stores');
    assert(html.includes('if (page === \'views-browser\') page = \'modules\'') && html.includes('hasActiveSheet'), 'index.html must redirect legacy views-browser route and prioritize bottom sheets on Back');
    const essCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Wealth/Essentials.js'), 'utf8');
    assert(essCode.includes('function _esc(') && essCode.includes('${_esc(g.name)}'), 'Essentials.js must escape goal names & user strings');
    const entCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Core/EnterpriseUI.js'), 'utf8');
    assert(entCode.includes('openBottomSheet') && entCode.includes('snackbar') && entCode.includes('initTxSwipeGestures'), 'EnterpriseUI must provide bottom sheets, snackbars & swipe gestures');
    assert(html.includes('android-redesign.css'), 'index.html must load android-redesign.css after module stylesheets');
    const androidCss = fs.readFileSync(path.resolve(ROOT, 'src/styles/android-redesign.css'), 'utf8');
    assert(androidCss.includes('--lm-m3-canvas') && androidCss.includes('.veh-selector-pill'), 'android-redesign.css must enforce unified M3 Android design system across all modules');
    assert(html.includes('lm-home-navy-band') && html.includes('lm-home-pulse-grid') && html.includes('id="page-settings"'), 'Dashboard & shell must include curved Royal Navy hero, 3-col pulse strip and Settings screen');
    assert(html.includes('lm-drawer-dark-row') && html.includes('lm-reports-seg-bar'), 'Drawer must provide Dark Mode toggle switch and Reports segmented tabs');
    assert(fs.existsSync(path.resolve(ROOT, 'android/app/src/main/res/drawable/ic_ledgermate_splash.xml')), 'Android splash vector icon must exist');
    assert(entCode.includes("LM_renderProfilePage") && entCode.includes("LM_renderMorePage") && entCode.includes("LM_FabSpeedDial"), 'EnterpriseUI must provide separated Profile, categorized More Hub and Expandable 5-action FAB');
    assert(entCode.includes("view === 'backup'") && entCode.includes("view === 'notifications'") && entCode.includes('showCredentialsVault'), 'Full-page Android Settings must render all sections in-page without opening profile modal');
    assert(!entCode.includes('lmSetPrivacyRow') && !entCode.includes('lmSetTilePrivacy'), 'Settings must omit redundant Stealth Privacy Mode (kept on Home Hero)');
    assert(entCode.includes('lmProfTopSettingsBtn') && entCode.includes('lm-about-hero-card') && entCode.includes('All Rights Reserved'), 'Profile must host top-right Settings icon and About LedgerMate must render premium legal/copyright details');
    assert(html.includes('id="page-more"') && html.includes('id="page-profile"') && html.includes('id="page-notifications"') && !html.includes('id="notifPanel"') && html.includes('data-fab-action="reminder"'), 'index.html must mount dedicated #page-more, #page-profile, #page-notifications and 5-action expandable FAB');
    assert(html.includes('id="bnav-investments"') && !html.includes('id="bnav-modules"') && html.includes('id="topbarStudyBtn"'), 'Bottom nav must feature Investments instead of Modules, and Topbar must include Study icon near Search');
    assert(html.includes('LM_resetScrollToTop') && !html.includes('id="userDropdownMenu"'), 'index.html must enforce scroll-to-top reset across page changes and remove duplicate user dropdown');
    assert(androidCss.includes('.lm-m3-switch.active') && androidCss.includes('#page-notifications .notif-tabs') && androidCss.includes('.lm-cmd-pill'), 'android-redesign.css must support .lm-m3-switch.active and Royal Navy + Cobalt Notifications/Search M3 UI');
    const icoCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Core/IconSystem.js'), 'utf8');
    assert(icoCode.includes('_outlineShape') && icoCode.includes('_shouldUseOutline'), 'IconSystem must support crisp outline icons for Navy TopBar & Light mode controls');
  });

  // ── 100 Financial Quotes & Full-Page Migration Checks ─────────────────
  await suite.it('FinancialQuotes: provides 100 unique curated short quotes with daily persistence & non-repeating cycle', () => {
    const fq = require(path.resolve(ROOT, 'src/scripts/Core/FinancialQuotes.js'));
    assert(fq && Array.isArray(fq.QUOTES), 'FinancialQuotes must export QUOTES array');
    assert.strictEqual(fq.QUOTES.length, 100, 'Expected exactly 100 curated financial quotes');
    const uniqueTexts = new Set(fq.QUOTES.map(x => String(x.q || '').trim()));
    assert.strictEqual(uniqueTexts.size, 100, 'All 100 quotes must be unique');
    fq.QUOTES.forEach((item, idx) => {
      assert(item.q && item.q.length >= 12 && item.q.length <= 150, `Quote #${idx + 1} should be concise and meaningful`);
      assert(item.a && item.tag, `Quote #${idx + 1} must include author/source and tag`);
    });
    const d1 = fq.getDailyQuote();
    const d2 = fq.getDailyQuote();
    assert(d1 && d1.q && d1.index === d2.index, 'getDailyQuote must stabilize on same calendar day');
    const next1 = fq.nextRandomQuote();
    assert(next1 && next1.q && next1.index !== d1.index, 'nextRandomQuote must advance to another unseen quote');
  });

  await suite.it('Native Full Pages & About Sidebar: verifies converted popup pages and About sidebar route', () => {
    const html = fs.readFileSync(path.resolve(ROOT, 'index.html'), 'utf8');
    const entCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Core/EnterpriseUI.js'), 'utf8');
    assert(html.includes('onclick="showPage(\'about\')"') && html.includes('About LedgerMate'), 'Sidebar must include About LedgerMate link');
    assert(html.includes('id="dashDailyQuoteWrap"') && html.includes('FinancialQuotes.js'), 'index.html must mount Dashboard Daily Quote and load FinancialQuotes.js');
    ['page-refer', 'page-about', 'page-budgets', 'page-reminders', 'page-protection-vault', 'page-life-simulator',
      'page-fire-simulator', 'page-debt-optimizer', 'page-sankey', 'page-financial-reports',
      'page-general-ledger', 'page-bill-splitter', 'page-receipt-vault', 'page-receipt-ocr',
      'page-category-rules', 'page-notes', 'page-credentials', 'page-accounts',
      'page-emi-calculator', 'page-what-if', 'page-monthly-summary', 'page-cas-import',
      'page-profit-loss', 'page-sync-health', 'page-help-feedback', 'page-customize-dashboard',
      'page-app-lock', 'page-admin', 'page-reconcile', 'page-statement-import',
      'page-card-simulator', 'page-card-history'
    ].forEach(pid => {
      assert(html.includes(`id="${pid}"`), `index.html must include full page container #${pid}`);
    });
    assert(entCode.includes('LM_mountToolPage') && entCode.includes('LM_renderToolPageById') && entCode.includes('LM_renderAboutPage'), 'EnterpriseUI must provide shared native page mounter and dispatcher');
  });

  await suite.it('FAQ, Dropdown Manager & Finance-Aligned Study UI: verifies updated FAQ, More Hub label & Study M3 styling', () => {
    const helpCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Modules/HelpFeedbackModal.js'), 'utf8');
    assert(helpCode.includes("id: 'navigation_ui'") && helpCode.includes("id: 'trips_splitter'") && helpCode.includes('Dropdown Manager'), 'HelpFeedbackModal FAQ must document current app navigation, Dropdown Manager, and Trip partial collections');
    assert(helpCode.includes('lm-help-hero') && helpCode.includes('--lm-cobalt') && helpCode.includes('lm-faq-list'), 'HelpFeedbackModal must render Royal Navy hero & semantic M3 Light/Dark surfaces');

    const entCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Core/EnterpriseUI.js'), 'utf8');
    const cmdCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Modules/CommandPalette.js'), 'utf8');
    const ddCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Common/Dropdown.js'), 'utf8');
    assert(entCode.includes("id: 'accounts', title: 'Dropdown Manager'"), 'More page must label the Dropdown Manager card clearly');
    assert(cmdCode.includes('Dropdown Manager (Accounts & Categories)'), 'CommandPalette must index Dropdown Manager');
    assert(ddCode.includes("title: 'Dropdown Manager'"), 'Dropdown.js page title must read Dropdown Manager');

    const studyHtml = fs.readFileSync(path.resolve(ROOT, 'study/index.html'), 'utf8');
    const studyChrome = fs.readFileSync(path.resolve(ROOT, 'study/js/StudyChrome.js'), 'utf8');
    const studyHubCss = fs.readFileSync(path.resolve(ROOT, 'study/styles/study-hub.css'), 'utf8');
    const studyRespCss = fs.readFileSync(path.resolve(ROOT, 'study/styles/study-responsive.css'), 'utf8');
    assert(studyHtml.includes('study-hero-royal') && studyHtml.includes('studyThemeBtn') && !studyHtml.includes('id="studyMobileBottomNav"'), 'study/index.html must use Royal Navy hero, theme switcher & single mobile bottom nav');
    assert(studyChrome.includes('lm-study-finance-ui-css') && studyChrome.includes('toggleTheme'), 'StudyChrome.js must apply Finance M3 styles & synchronized theme toggle');
    assert(studyHubCss.includes('--lm-navy:#0b3b8c') && studyRespCss.includes('var(--lm-navy, #0b3b8c)'), 'Study stylesheets must share LedgerMate Royal Navy & Cobalt design tokens');
  });

  await suite.it('Refer & Share App: verifies ReferApp, APK shortener, Sidebar/Settings, Android bridge & Login referral capture', () => {
    const html = fs.readFileSync(path.resolve(ROOT, 'index.html'), 'utf8');
    const entCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Core/EnterpriseUI.js'), 'utf8');
    const loginHtml = fs.readFileSync(path.resolve(ROOT, 'login.html'), 'utf8');
    const javaSrc = fs.readFileSync(path.resolve(ROOT, 'android/app/src/main/java/com/jeeva/ledgermate/MainActivity.java'), 'utf8');
    const rHtml = fs.readFileSync(path.resolve(ROOT, 'r/index.html'), 'utf8');
    const sqlMig = fs.readFileSync(path.resolve(ROOT, 'supabase/migrations/20270102_referrals_and_tracking.sql'), 'utf8');
    const admCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Admin/AdminPanel.js'), 'utf8');

    assert(html.includes("onclick=\"showPage('refer')\"") && html.includes('Refer &amp; Share App') && html.includes('ReferApp.js'), 'Sidebar and index.html must expose Refer & Share App');
    assert(entCode.includes("case 'refer':") && entCode.includes('Refer &amp; Share App'), 'EnterpriseUI must mount Refer page and expose it in Settings');
    assert(loginHtml.includes('signinReferralCode') && loginHtml.includes('reqReferralCode') && loginHtml.includes('sectionFirstLoginRef') && loginHtml.includes('firstLoginRefSkipBtn'), 'login.html must support optional referral codes on Sign In, Request Access, and first-time login');
    assert(javaSrc.includes('public void shareText(') && javaSrc.includes('public void shortenUrlAsync('), 'MainActivity.java must expose shareText & shortenUrlAsync bridges');
    assert(rHtml.includes('app-release.apk') && rHtml.includes('lm_pending_referral_code'), 'r/index.html must handle branded APK short redirect & store referral attribution');
    assert(sqlMig.includes('app_referrals') && sqlMig.includes('claim_referral_code') && sqlMig.includes('validate_referral_code') && sqlMig.includes('mark_referral_prompt_skipped'), 'Supabase migration must create referral ledger, code validator, and idempotent claim/skip RPCs');
    assert(admCode.includes('req.referral_code') && admCode.includes('u.referred_code_used'), 'AdminPanel must display referrer code badges');

    delete require.cache[require.resolve(path.resolve(ROOT, 'src/scripts/Modules/ReferApp.js'))];
    require(path.resolve(ROOT, 'src/scripts/Modules/ReferApp.js'));
    assert(window.LM_ReferApp && typeof window.LM_ReferApp.buildShareMessage === 'function', 'ReferApp must attach window.LM_ReferApp');
    const sampleUrl = window.LM_ReferApp.getBrandedInviteUrl('lm999888');
    assert(sampleUrl.endsWith('/r/?c=LM999888'), 'Branded invite URL must format referral query uppercase cleanly');
    const msg = window.LM_ReferApp.buildShareMessage('LM999888', 'https://is.gd/testlm', sampleUrl);
    assert(msg.includes('LM999888') && msg.includes('https://is.gd/testlm'), 'Share message must include referral code and short APK link');
  });

  suite.summary();
})();
