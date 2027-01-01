/**
 * LedgerMate Service Worker – Offline-First PWA
 * ─────────────────────────────────────────────────────────────
 * Strategy:
 *  • HTML pages                        → Network-First (always fresh; cache = offline fallback)
 *  • Static assets (CSS/JS/fonts)     → Cache-First with background revalidate
 *  • API / network requests           → Network-First
 *  • Unmatched offline fallback       → cached index.html
 * ─────────────────────────────────────────────────────────────
 */
const CACHE_VERSION = 'lm-v2.63.0';
const CACHE_STATIC  = `${CACHE_VERSION}-static`;
const CACHE_STUDY_PDFS = 'lm-study-pdfs-v1';

/* Critical shell & auth assets pre-cached synchronously during install (< 400ms) */
const CRITICAL_ASSETS = [
  './',
  './index.html',
  './login.html',
  './manifest.json',
  './assets/icons/favicon.ico',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './src/styles/design-tokens.css',
  './src/styles/common.css',
  './src/styles/auth.css',
  './src/styles/style.css',
  './src/styles/android-redesign.css',
  './src/styles/icon-animations.css',
  './assets/vendor/supabase.min.js',
  './assets/vendor/chart.umd.min.js',
  './src/scripts/Core/AssetLoader.js',
  './src/scripts/Core/IconSystem.js',
  './src/scripts/Core/AppBus.js',
  './src/scripts/Core/LedgerDB.js',
  './src/scripts/Auth/AuthManager.js',
  './src/scripts/Common.js'
];

const STATIC_ASSETS = [
  './',
  './index.html',
  './login.html',
  './widget.html',
  './manifest.json',

  /* Icons / PWA */
  './assets/icons/favicon.ico',
  './assets/icons/icon-192.png',
  './assets/icons/icon-study-192.png',
  './assets/icons/icon-512.png',

  /* Stylesheets (complete set matching index.html) */
  './src/styles/design-tokens.css',
  './src/styles/style.css',
  './src/styles/common.css',
  './src/styles/Notes.css',
  './src/styles/auth.css',
  './src/styles/responsive-upgrades.css',
  './src/styles/stocks.css',
  './src/styles/credit-cards.css',
  './src/styles/investments.css',
  './src/styles/trip-planner.css',
  './src/styles/business.css',
  './src/styles/module-hub.css',
  './src/styles/android-redesign.css',
  './src/styles/icon-animations.css',
  './src/styles/android-redesign.css',

  /* Third-party libs */
  './assets/vendor/supabase.min.js',
  './assets/vendor/chart.umd.min.js',
  './assets/vendor/jspdf.umd.min.js',
  './assets/vendor/html2canvas.min.js',
  './assets/vendor/drive.min.js',
  './assets/vendor/pdf.min.js',
  './assets/vendor/pdf.worker.min.js',

  /* Core JS */
  './src/scripts/Core/AssetLoader.js',
  './src/scripts/Core/StorageMaintenance.js',
  './src/scripts/Core/IconSystem.js',
  './src/scripts/Core/AppBus.js',
  './src/scripts/Core/CurrencyFormatter.js',
  './src/scripts/Core/DateUtils.js',
  './src/scripts/Core/AmortizationCalc.js',
  './src/scripts/Core/VirtualList.js',
  './src/scripts/Core/TransactionService.js',
  './src/scripts/Core/BudgetService.js',
  './src/scripts/Core/ReconciliationEngine.js',
  './src/scripts/Core/FXRateService.js',
  './src/scripts/Core/GeneralLedger.js',
  './src/scripts/Core/FinancialReportingEngine.js',
  './src/scripts/Core/InterlinkEngine.js',
  './src/scripts/Core/DashboardUpgrade.js',
  './src/scripts/Core/LedgerDB.js',
  './src/scripts/Core/EnterpriseUI.js',
  './src/scripts/Core/QRCode.js',
  './src/scripts/Common/ModalScrollGuard.js',
  './src/scripts/Common/ModalController.js',
  './src/scripts/Auth/AuthManager.js',
  './src/scripts/Auth/UserStore.js',
  './src/scripts/Auth/StorePatch.js',
  './src/scripts/Auth/Biometrics.js',
  './src/scripts/Auth/MasterCrypto.js',
  './src/scripts/Admin/AdminPanel.js',
  './study/topic.html',
  './study/js/StudyCustomWorkspace.js',
  './study/js/StudyTopicPage.js',
  './study/js/StudyFileViewer.js',
  './study/js/StudyMistakeVault.js',
  './study/js/StudyPlaylists.js',
  './study/js/StudySearchIndex.js',
  './study/js/StudySpotlight.js',
  './study/js/StudyZenMode.js',
  './study/js/LiveStudyRoom.js',
  './study/styles/dsa.css',
  './study/styles/study-responsive.css',
  './study/styles/study-workspace.css',
  './src/scripts/CloudSync.js',
  './src/scripts/pwa-install.js',
  './src/scripts/Common/DeepLinkRouter.js',
  './src/scripts/Modules/DocumentZipReader.js',
  './src/scripts/pwa-push.js',
  './src/scripts/Common/CsvHelper.js',
  './src/scripts/Common/SidebarController.js',
  './src/scripts/Common.js',
  './src/scripts/Common/SharedToast.js',
  './src/scripts/Common/BankProfileModal.js',
  './src/scripts/Common/LocalBackupService.js',
  './src/scripts/Common/HapticFeedback.js',
  './src/scripts/Common/SyncHealthModal.js',
  './src/scripts/Wealth/Wealth.js',
  './src/scripts/Wealth/Essentials.js',
  './src/scripts/Investments.js',
  './src/scripts/Charts/Doughnut.js',
  './src/scripts/SpeechText/VoiceText.js',
  './src/scripts/Common/Notifications.js',
  './src/scripts/Common/AppUpdateService.js',
  './src/scripts/Common/Drive.js',
  './src/scripts/Common/GoldRateFetch.js',
  './src/scripts/Common/AMFINavService.js',
  './src/scripts/Common/TripPlanner.js',
  './src/scripts/Common/Dropdown.js',
  './src/scripts/Common/MonthlySummary.js',
  './src/scripts/Common/Cred.js',
  './src/scripts/Common/Notes.js',
  './src/scripts/Common/Search.js',

  /* Upgraded & Domain Modules */
  './src/scripts/Modules/PDFStatementParser.js',
  './src/scripts/Modules/StatementParser.js',
  './src/scripts/Modules/TaxIntelligence.js',
  './src/scripts/Modules/CategoryRules.js',
  './src/scripts/Modules/LiveMarket.js',
  './src/scripts/Modules/DebtOptimizer.js',
  './src/scripts/Modules/SankeyCashFlow.js',
  './src/scripts/Modules/SpendingHeatmap.js',
  './src/scripts/Modules/CommandPalette.js',
  './src/scripts/Modules/Stocks/StockRegistry.js',
  './src/scripts/Modules/Stocks/StockCalculations.js',
  './src/scripts/Modules/Stocks/MarketDataService.js',
  './src/scripts/Modules/Stocks/StockPortfolioService.js',
  './src/scripts/Modules/Stocks/StockPortfolioUI.js',
  './src/scripts/Modules/Stocks/BrokerCASImporter.js',
  './src/scripts/Modules/CreditCards/CreditCardsService.js',
  './src/scripts/Modules/CreditCards/CreditCardsUI.js',
  './src/scripts/Modules/CreditCards/CardOptimizer.js',
  './src/scripts/Modules/Vehicles/VehicleService.js',
  './src/scripts/Modules/Vehicles/VehicleUI.js',
  './src/scripts/Modules/Business/BusinessService.js',
  './src/scripts/Modules/Business/BusinessUI.js',
  './src/scripts/Modules/Trips/TripService.js',
  './src/scripts/Modules/Trips/TripUI.js',
  './src/scripts/Modules/MediaCompressor/MediaCompressorService.js',
  './src/scripts/Modules/MediaCompressor/MediaCompressorUI.js',
  './src/scripts/Modules/ModuleHubUI.js',
  './src/scripts/Modules/SidebarNavUI.js',
  './src/scripts/Modules/SmartQuickAdd.js',
  './src/scripts/Modules/SafeToSpendWidget.js',
  './src/scripts/Modules/BestCardEngine.js',
  './src/scripts/Modules/UnifiedDuesTimeline.js',
  './src/scripts/Modules/OnboardingWizard.js',
  './src/scripts/Modules/ReceiptVault.js',
  './src/scripts/Modules/ReceiptOCR.js',
  './src/scripts/Modules/BillSplitter.js',
  './src/scripts/Modules/MonteCarloFIRE.js',
  './src/scripts/Modules/FinanceAskAI.js',
  './src/scripts/Modules/ProtectionVault.js',
  './src/scripts/Modules/LifeEventSimulator.js',
  './src/scripts/Modules/HelpFeedbackModal.js',

  /* Auth (config excluded — see note below) */
  './auth/auth-guard.js',

  /* ── Study Module ─────────────────────────────────── */
  './study/index.html',
  './study/login.html',

  /* Study prep pages */
  './study/prep/DSA-Prep-Hub.html',
  './study/prep/DSA_CodeBase.html',
  './study/prep/DSA_SystemDesign.html',
  './study/prep/Java-Prep-kit.html',
  './study/prep/React-Prep.html',
  './study/prep/HR-Questions.html',
  './study/prep/Interview-Prep-Kit.html',
  './study/prep/Interview-Tracker.html',
  './study/prep/Daily-Learning-Tracker.html',
  './study/prep/Quick-Links-Manager.html',

  /* Study JS */
  './study/js/StudyTimer.js',
  './study/js/StudySync.js',
  './study/js/StudyQuizEngine.js',
  './study/js/StudySRS.js',
  './study/js/CodeRunner.js',
  './study/js/AIInterviewHelper.js',
  './study/js/dsa-answers.js',
  './study/js/dsa-systemdesign-content.js',
  './study/js/study-features.js',
  './study/js/community-hub.js',
  './study/js/lm-toast.js',
  './study/js/pwa-push.js',
  './study/js/StudyChrome.js',

  /* Study styles */
  './study/styles/Preparation.css',
  './study/styles/study-hub.css',

  /* Study data */
  './study/data/pdfs.json',

  /* NOTE: auth/supabase-config.js is intentionally excluded —
     it contains credentials and is generated fresh on each deploy.
     community-hub.js realtime channels are network-only by design. */
];




/* ── Install: fast pre-cache of critical boot shell & immediate activation ── */
self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_STATIC)
      .then(cache =>
        Promise.allSettled(
          CRITICAL_ASSETS.map(url =>
            fetch(url)
              .then(res => { if (res && res.ok) return cache.put(url, res); })
              .catch(err => console.warn('[SW] Critical pre-cache skipped:', url, err))
          )
        )
      )
      .catch(err => console.warn('[SW] Pre-cache failed:', err))
  );
});

/* ── Activate: purge stale caches, claim clients & background-warm remaining assets ── */
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys
          .filter(k => k.startsWith('lm-') && k !== CACHE_STATIC && k !== CACHE_STUDY_PDFS)
          .map(k => {
            console.log('[SW] Deleting old cache:', k);
            return caches.delete(k);
          })
      ))
      .then(() => clients.claim())
      .then(() => {
        /* Warm non-critical assets asynchronously after claim so boot bandwidth is never starved */
        setTimeout(() => {
          caches.open(CACHE_STATIC).then(async cache => {
            const remaining = STATIC_ASSETS.filter(u => !CRITICAL_ASSETS.includes(u) && !u.endsWith('.apk'));
            const CHUNK = 4;
            for (let i = 0; i < remaining.length; i += CHUNK) {
              const batch = remaining.slice(i, i + CHUNK);
              await Promise.allSettled(
                batch.map(async url => {
                  const hit = await cache.match(url);
                  if (hit) return;
                  const res = await fetch(url).catch(() => null);
                  if (res && res.ok) await cache.put(url, res);
                })
              );
            }
          }).catch(() => {});
        }, 2500);
      })
  );
});

/* Helper: fetch with strict timeout so slow cellular connections never freeze app startup */
function fetchWithTimeout(request, options, timeoutMs) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  const reqOpts = controller ? Object.assign({}, options || {}, { signal: controller.signal }) : (options || {});
  return fetch(request, reqOpts).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

/* ── Fetch: Enterprise Offline-First SWR + Timed HTML Navigation ── */
self.addEventListener('fetch', event => {
  /* Only handle http/https GET requests; guard Chromium only-if-cached quirk */
  if (event.request.method !== 'GET') return;
  if (!event.request.url || !event.request.url.startsWith('http')) return;
  if (event.request.cache === 'only-if-cached' && event.request.mode !== 'same-origin') return;

  const url = new URL(event.request.url);

  /* Fast Stale-While-Revalidate for external jsDelivr vendor UMD bundles (e.g. Chart plugins) */
  if (url.origin !== self.location.origin) {
    if (url.hostname === 'cdn.jsdelivr.net' && /\.(js|css|json)(\?|$)/i.test(url.pathname)) {
      event.respondWith(
        caches.open(CACHE_STATIC).then(cache =>
          cache.match(event.request).then(cached => {
            const netUpdate = fetchWithTimeout(event.request, { mode: 'cors' }, 4000)
              .then(res => {
                if (res && res.ok && res.type !== 'opaqueredirect') cache.put(event.request, res.clone());
                return res;
              })
              .catch(() => cached || new Response('', { status: 504, statusText: 'Gateway Timeout' }));
            if (cached) {
              event.waitUntil(netUpdate);
              return cached;
            }
            return netUpdate;
          })
        )
      );
    }
    return;
  }

  /* supabase-config.js contains live credentials generated at deploy time — always fresh */
  if (url.pathname.endsWith('/auth/supabase-config.js')) return;

  /* version.json and APK files must never be cached by SW (Network-Only) */
  if (url.pathname.endsWith('/version.json') || url.pathname.endsWith('.apk')) return;

  /* External / network-only origins — never cache */
  const NETWORK_ONLY_HOSTS = [
    'supabase.co',
    'googleapis.com',
    'fonts.gstatic.com',
  ];
  if (NETWORK_ONLY_HOSTS.some(h => url.hostname.includes(h))) return;

  /* External API calls → network only */
  if (url.pathname.startsWith('/api/') || url.hostname.includes('gold')) return;

  /* HTML pages → Fast Network-First (1.2s timeout -> instant cache fallback + background refresh) */
  if (url.pathname === '/' || url.pathname.endsWith('/') || url.pathname.endsWith('.html')) {
    const canonicalHtmlKey = url.pathname.endsWith('/login.html') ? './login.html' : './index.html';
    event.respondWith(
      caches.open(CACHE_STATIC).then(cache =>
        cache.match(event.request, { ignoreSearch: true }).then(cached => {
          const networkPromise = fetchWithTimeout(event.request, { cache: 'no-cache' }, 1200)
            .then(response => {
              if (response && response.ok && response.type !== 'opaqueredirect') {
                cache.put(event.request, response.clone()).catch(() => {});
              }
              return response;
            });

          return networkPromise.catch(async () => {
            const fallbackHit = cached || await cache.match(canonicalHtmlKey) || await cache.match('./index.html');
            if (fallbackHit) {
              /* Complete background refresh for next load when initial 1.2s deadline timed out */
              event.waitUntil(
                fetch(event.request, { cache: 'no-cache' })
                  .then(r => { if (r && r.ok && r.type !== 'opaqueredirect') return cache.put(event.request, r); })
                  .catch(() => {})
              );
              return fallbackHit;
            }
            return fetch(event.request).catch(() => new Response('<!doctype html><html><body style="background:#070b14;color:#f8fafc;font-family:sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;text-align:center"><div><h2>Offline</h2><p>Unable to load page. <button onclick="location.reload()">Retry</button></p></div></body></html>', { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }));
          });
        })
      )
    );
    return;
  }

  /* Vendor Libs & Static Media → Cache-First */
  if (/\.pdf(\?|$)/i.test(url.pathname)) {
    event.respondWith(
      caches.open(CACHE_STUDY_PDFS).then(pdfCache =>
        pdfCache.match(event.request, { ignoreSearch: true }).then(hit => {
          if (hit) return hit;
          return fetch(event.request);
        })
      ).catch(() => fetch(event.request))
    );
    return;
  }

  const isVendorOrMedia = /\.(png|jpg|jpeg|svg|ico|webp|gif|woff|woff2|ttf|eot)$/i.test(url.pathname) ||
                          url.pathname.includes('/assets/vendor/');

  if (isVendorOrMedia) {
    event.respondWith(
      caches.match(event.request).then(cached => {
        if (cached) return cached;
        return fetch(event.request).then(response => {
          if (!response || !response.ok || response.type === 'opaqueredirect') return response;
          const toCache = response.clone();
          caches.open(CACHE_STATIC).then(c => c.put(event.request, toCache)).catch(() => {});
          return response;
        }).catch(() => new Response('', { status: 503, statusText: 'Offline' }));
      })
    );
    return;
  }

  /* Application Code (JS/CSS/JSON) → Stale-While-Revalidate (<3ms cached boot + background freshness) */
  event.respondWith(
    caches.open(CACHE_STATIC).then(cache =>
      cache.match(event.request).then(cached => {
        const revalidate = fetch(event.request, { cache: 'no-cache' })
          .then(response => {
            if (response && response.ok && response.type !== 'opaqueredirect') {
              cache.put(event.request, response.clone()).catch(() => {});
            }
            return response;
          })
          .catch(() => cached);

        if (cached) {
          event.waitUntil(revalidate);
          return cached;
        }
        return revalidate.then(res => res || new Response('Offline resource unavailable', { status: 503, statusText: 'Offline' }));
      })
    )
  );
});

/* ── Push: receive server-sent or local push ───────────────── */
self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) {}

  const title = data.title || 'LedgerMate Reminder';
  const opts  = {
    body    : data.body  || '',
    icon    : './assets/icons/icon-512.png',
    badge   : './assets/icons/icon-512.png',
    tag     : data.tag   || 'lm-push',
    renotify: true,
    vibrate : [200, 100, 200],
    data    : { url: data.url || './' },
    actions : data.actions || []
  };

  event.waitUntil(self.registration.showNotification(title, opts));
});

/* ── Notification click: focus or open the target URL ─────── */
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const rawTargetUrl = (event.notification.data && event.notification.data.url) || './';
  let targetUrl = './';
  try {
    const parsed = new URL(String(rawTargetUrl), self.location.origin);
    if (parsed.origin === self.location.origin && (parsed.protocol === 'https:' || parsed.protocol === 'http:')) {
      targetUrl = parsed.href;
    }
  } catch (e) {
    targetUrl = './';
  }
  
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async function (list) {
      for (const client of list) {
        if (client.url.includes(self.location.origin)) {
          if ('postMessage' in client) {
            try {
              client.postMessage({ type: 'LM_NOTIFICATION_NAVIGATE', url: targetUrl });
            } catch (_) {}
          }
          if ('focus' in client) {
            try { await client.focus(); } catch (_) {}
          }
          // Avoid full reload if warm SPA client already received deep-link route message;
          // only navigate if postMessage is unavailable or page isn't index.html.
          if (!('postMessage' in client) && 'navigate' in client) {
            return client.navigate(targetUrl);
          }
          return client;
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});

/* ── Message: schedule a delayed local notification ────────── */
const _scheduled = new Map();

self.addEventListener('message', event => {
  if (!event.data) return;

  if (event.data.type === 'schedule-notification') {
    const { title, body, timestamp, tag, url } = event.data;
    const delay = Math.max(0, timestamp - Date.now());
    const id    = tag || ('lm-sched-' + timestamp);

    /* Cancel any prior timer for the same tag */
    if (_scheduled.has(id)) clearTimeout(_scheduled.get(id));

    const timer = setTimeout(function () {
      _scheduled.delete(id);
      self.registration.showNotification(title || 'LedgerMate Reminder', {
        body    : body  || '',
        icon    : './assets/icons/icon-512.png',
        badge   : './assets/icons/icon-512.png',
        tag     : id,
        renotify: true,
        data    : { url: url || './' }
      });
    }, delay);

    _scheduled.set(id, timer);
  }

  if (event.data.type === 'cancel-notification') {
    const id = event.data.tag;
    if (_scheduled.has(id)) { clearTimeout(_scheduled.get(id)); _scheduled.delete(id); }
    self.registration.getNotifications({ tag: id }).then(ns => ns.forEach(n => n.close()));
  }

  if (event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }

  if (event.data.type === 'CLEAR_ALL_CACHES' || event.data.type === 'FORCE_PURGE_CACHE') {
    event.waitUntil(
      caches.keys().then(keys => {
        return Promise.all(keys.map(k => caches.delete(k)));
      }).then(() => {
        return self.skipWaiting();
      })
    );
  }
});
