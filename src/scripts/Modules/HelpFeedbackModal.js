/**
 * LedgerMate & Study Hub – HelpFeedbackModal.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Centralized Knowledge Base & Interactive FAQ + Reviews, Suggestions & Complaints
 * - High-performance glassmorphism centered popup with dual-tab interface.
 * - Module-wise static FAQ covering Transactions, Loans, Wealth, Stocks, Gold,
 *   Credit Cards, Bill Splitter, OCR, FIRE Simulator, Zero-Knowledge Crypto, Study Hub.
 * - Database-backed Reviews, Suggestions, and Complaints with full nested replies.
 * ─────────────────────────────────────────────────────────────────────────────
 */

(function () {
  'use strict';

  let _activeModal = null;
  let _activeTab = 'faq'; // 'faq' | 'feedback'
  let _selectedCategory = 'all';
  let _feedbackFilter = 'all';
  let _searchQuery = '';
  let _cachedFeedbackList = [];
  let _cachedCommentsMap = {};
  let _loadingFeedback = false;

  // ── Static Module-Wise FAQs ─────────────────────────────────────────────────
  const FAQ_MODULES = [
    {
      id: 'navigation_ui',
      name: 'Android Navigation, Dashboard & Hub',
      icon: '📱',
      color: '#0f5ce8',
      badge: 'App Guide',
      questions: [
        {
          q: 'How do Bottom Navigation, Expandable + FAB, and the Android Top Bar work?',
          a: 'Use the persistent 5-tab bottom bar to jump between **Home**, **Activity** (Transactions ledger), **Investments** (Stocks & Wealth), **Loans**, and **More** (Full Tools Directory). Tap the floating **+** FAB button to expand 5 direct creation actions: **Add Transaction**, **Add Loan**, **Add Trip**, **Add Investment**, and **Add Reminder**. In the Royal Navy top bar, access **Study Hub**, **Global Omnisearch** (`Ctrl+K`), **Notifications**, **Profile**, or the **Back arrow** to return cleanly without losing context.'
        },
        {
          q: 'Where can I find the Dropdown Manager to edit accounts, categories, or loan contacts?',
          a: 'Open **More → Banking, Cards & Debt → Dropdown Manager** (also accessible via **Settings → Customization & Automation → Dropdown Manager** or Omnisearch `Ctrl+K` → "Dropdown"). There you can add, rename, delete, set opening balances for bank accounts, and mark any item as ⭐ **Default** for Accounts, Categories, Persons (Loan contacts), and Recurrence types.'
        },
        {
          q: 'How do Daily Financial Wisdom Quotes, Spendable vs Net Worth toggle, and Stealth Mask work?',
          a: 'Each day you open the **Home** dashboard, LedgerMate highlights a curated quote from our built-in **100 Daily Financial Wisdom** collection. In the Hero Balance card, switch seamlessly between **Spendable Cash** and **Net Worth**, tap **Hide / Show** to blur sensitive balances in public, and customize visible dashboard cards from **Settings → Customize Dashboard Cards**.'
        },
        {
          q: 'Why do modules open as dedicated screens instead of overlapping popups?',
          a: 'LedgerMate uses a native Android single-page screen architecture: tools like **Budgets**, **Bill Reminders**, **Dropdown Manager**, **Monthly Report Card**, **Portfolio P&L Breakdown**, **Credentials Vault**, **Notifications**, **Help & FAQ**, **Profile**, and **Settings** render as full screens with top back navigation and clean scroll-to-top resets.'
        }
      ]
    },
    {
      id: 'transactions',
      name: 'Transactions, Budgets & Cash Flow',
      icon: '💸',
      color: '#10b981',
      badge: 'Core Ledger',
      questions: [
        {
          q: 'How do I add and categorize Income, Expenses, and Transfers?',
          a: 'Tap the expandable **+** FAB button → **Add Transaction** (or press `N` on keyboard). Choose **Expense**, **Income**, or **Transfer**, pick your account, category (pre-filled from **Dropdown Manager** defaults), and amount. Transfers shift balances across accounts cleanly without inflating income or expense totals.'
        },
        {
          q: 'How do Rollover Budgets and Category Limits work?',
          a: 'Open **More → Banking, Cards & Debt → Budgets & Limits**. Set monthly spending caps per category and toggle **Rollover: ON / OFF**. Unspent budget surplus automatically carries forward into next month\'s allowance alongside visual threshold alerts.'
        },
        {
          q: 'How does the Auto-Categorization Rules Engine work?',
          a: 'Whenever you add entries or import bank statements, **Settings → Auto-Categorization Rules** matches merchant keywords (like "Swiggy", "Uber", "Netflix") and assigns categories, tags, and accounts automatically.'
        },
        {
          q: 'How do Bank CSV Reconciliation, Account Book Reconcile, and Cash Flow Calendar work?',
          a: '- **CSV / Bank Import**: Upload CSV or PDF bank statements under **More → Travel, Tools & Import → CSV / Bank Import** for 2-pass duplicate-safe reconciliation.\n- **Reconcile Account Balance**: Compare LedgerMate\'s running total against your bank closing statement and post adjustment entries.\n- **Cash Flow Calendar & Heatmap**: View 30-day forward projected balance dips, scheduled dues, and the Daily Spending Heatmap.'
        }
      ]
    },
    {
      id: 'loans',
      name: 'Loans, EMIs & Debt Payoff',
      icon: '🏦',
      color: '#3b82f6',
      badge: 'Debt Analytics',
      questions: [
        {
          q: 'How do I track Borrowed Loans, Personal Lending, and EMIs?',
          a: 'Open the **Loans** bottom tab (or **+** FAB → **Add Loan**) to record Bank/Home/Vehicle EMIs or personal lending/borrowing by contact (`Persons` synced with **Dropdown Manager**). View progress bars, upcoming EMIs, and filter settled vs active loans effortlessly on mobile.'
        },
        {
          q: 'Can I record Partial Repayments & Prepayment Simulations?',
          a: 'Yes! Log full EMIs or **partial collections / part-payments** on any loan record, or open **EMI Calculator** and **Debt Optimizer** under **More → Banking, Cards & Debt** to compare **Reduce Tenure** vs **Reduce EMI** savings.'
        },
        {
          q: 'What is the difference between Debt Avalanche and Debt Snowball?',
          a: 'Under **Debt Payoff Engine** and **Debt Optimizer**, **Avalanche** targets the highest interest rate loans first to minimize total interest cost, whereas **Snowball** clears the smallest balances first for faster momentum and freed monthly cashflow.'
        }
      ]
    },
    {
      id: 'wealth',
      name: 'Wealth, Protection & Runway',
      icon: '📊',
      color: '#8b5cf6',
      badge: 'Net Worth & Safety',
      questions: [
        {
          q: 'How is total Net Worth calculated and tracked over time?',
          a: 'Net Worth combines Bank Accounts, Cash, Indian/US Stocks, Mutual Funds, FDs/RDs, Gold & Silver Bullion, and Real Estate minus active Loans and Credit Card dues. Monthly Net Worth snapshots power historical trend charts automatically.'
        },
        {
          q: 'How do Protection Vault (Insurance & Family ICE) and Warranties/Refunds work?',
          a: 'Open **More → Wealth, Goals & Protection → Insurance & ICE Vault** to audit Term/Health insurance adequacy against income, track renewal premiums, and store nominee & In-Case-of-Emergency dossiers. Use **Warranties & Refunds** to track return windows, product warranties, and pending UPI/card refunds.'
        },
        {
          q: 'What does the 24-Month Runway & Life-Event Simulator do?',
          a: 'Open **Runway Simulator** in **More** to stress-test major life purchases, EMIs, sabbaticals, or upskilling ROI across a 24-month liquidity timeline alongside your **Emergency Runway** buffer and **Savings Goals**.'
        },
        {
          q: 'How does AMFI India Live NAV Auto-Refresh work for Mutual Funds?',
          a: 'Enter any 6-digit **AMFI Scheme Code** when adding Mutual Funds or SIPs and tap **Fetch** to sync official NAVs from `api.mfapi.in` with 24-hour local offline caching.'
        }
      ]
    },
    {
      id: 'stocks',
      name: 'Stock Portfolio, CAS Import & Tax',
      icon: '📈',
      color: '#f59e0b',
      badge: 'Equities & Tax',
      questions: [
        {
          q: 'Where do live NSE/BSE and US stock prices come from?',
          a: 'Quotes pull live NSE/BSE (`.NS`/`.BO`) and US ticker pricing with intraday percentage movement, day range, and Realized vs Unrealized P&L breakdown in the **Investments** tab and **Portfolio P&L Breakdown** page.'
        },
        {
          q: 'How does Broker CAS / Tradebook / Form 26AS Importer work?',
          a: 'Open **More → Wealth, Goals & Protection → Broker CAS / 26AS Import** to parse Zerodha, Groww, CDSL CAS statements, or Form 26AS tax credit exports directly on-device without uploading raw broker passwords.'
        },
        {
          q: 'How does the Indian Tax & Capital Gains Harvester help?',
          a: 'Open **Tax Planner & Capital Gains Harvester** under **More → Business & Tax** to compare **Old vs New Tax Regime**, track STCG/LTCG limits, and spot year-end ₹1.25L LTCG tax-harvesting opportunities.'
        }
      ]
    },
    {
      id: 'gold',
      name: 'Gold & Silver Bullion Rates',
      icon: '🪙',
      color: '#eab308',
      badge: 'Live Bullion',
      questions: [
        {
          q: 'How are 24K, 22K, 18K Gold and 999 Silver prices computed?',
          a: 'Rates combine multi-tier global spot bullion feeds with live USD/INR FX plus standard Indian landed duty & GST multipliers, calibrated across major Indian cities (Chennai, Mumbai, Delhi, Bengaluru, Hyderabad, Kolkata, Ahmedabad, Pune, Jaipur, Kochi).'
        },
        {
          q: 'How does gold/silver jewelry vs digital bullion sync with Net Worth?',
          a: 'Record holdings in grams or sovereigns under **Gold & Silver Rates**. Daily market valuation updates flow straight into your Assets total on Home and Wealth.'
        }
      ]
    },
    {
      id: 'credit_cards',
      name: 'Credit Cards, Grace Window & Simulator',
      icon: '💳',
      color: '#06b6d4',
      badge: 'Card Optimizer',
      questions: [
        {
          q: 'How does the 50-day Grace Period & Reward Optimizer work?',
          a: 'Set each card\'s statement date and due date to see exact remaining interest-free days today, utilization ratio vs the recommended 30% threshold, and the best card per spend category.'
        },
        {
          q: 'What does the Credit Card Spend Simulator do?',
          a: 'Before making a high-value purchase, open **Spend Simulator** from the Credit Cards screen or Omnisearch (`Ctrl+K`) to preview utilization score impact, reward points earned, and bill due cycle timing.'
        },
        {
          q: 'How do 1-Tap Bill Payments & Card Payment History work?',
          a: 'Tap **Pay** on any due card bill to lower card outstanding, log the transaction inside your chosen bank account without duplicate entries, and preserve a dedicated **Payment History** audit log.'
        }
      ]
    },
    {
      id: 'trips_splitter',
      name: 'Trip Planner, Bill Splitter & Receipt OCR',
      icon: '✈️',
      color: '#ec4899',
      badge: 'Group & OCR',
      questions: [
        {
          q: 'How do Partial Payments, Collections & Traveller Balances work in Trip Planner?',
          a: 'Inside **Trip Planner** (**More → Travel, Tools & Import → Trip Planner** or **+** FAB → **Add Trip**), every member\'s paid share and **partial collections / partial settlements** update live in the **Traveller Directory & Personal Balances** summary. Both simplified settlement charts and individual dues recalculate accurately after each partial payment.'
        },
        {
          q: 'How do Print/PDF Export and WhatsApp Summaries work for Trips?',
          a: 'Trip Planner generates a clean, mobile-readable **WhatsApp / Text settlement summary** showing only who owes whom clearly without technical jargon, plus an offline-safe structured **Print / PDF Itinerary & Settlement** report.'
        },
        {
          q: 'How do Bill Splitter, UPI Deep Links (`upi://pay`), and Receipt OCR / Vault work?',
          a: '- **Bill Splitter**: Minimizes total transfers via debt-graph simplification and creates 1-tap `upi://pay` settlement links.\n- **Receipt OCR & Receipts Vault**: Extract merchant, date, and totals from bill photos, compress media into lightweight WebP files, and browse stored receipts anytime under **Receipts Vault**.'
        }
      ]
    },
    {
      id: 'business_khata',
      name: 'Business Hub & WhatsApp Digital Khata',
      icon: '💼',
      color: '#0ea5e9',
      badge: 'MSME & Invoicing',
      questions: [
        {
          q: 'How do I manage separate Businesses, Customer Udhar/Jama, and GST?',
          a: 'Under **More → Business & Tax → Business Hub**, create multiple business profiles, log sales/operating expenses, monitor Profit Margin, and track customer/supplier **Udhar (To Receive)** vs **Jama (To Pay)** ledgers separately from personal accounts.'
        },
        {
          q: 'How do WhatsApp Digital Khata payment reminders work?',
          a: 'Tap **Send WhatsApp Reminder** on any customer due to share a clean statement breakdown with a pre-filled `upi://pay` payment link for GPay, PhonePe, Paytm, or BHIM UPI.'
        }
      ]
    },
    {
      id: 'reports_analytics',
      name: 'Audit Reports, General Ledger & FIRE',
      icon: '📑',
      color: '#6366f1',
      badge: 'Reports & Sim',
      questions: [
        {
          q: 'What is included in CA Audit Pack & Double-Entry General Ledger?',
          a: '**CA Audit Pack** generates auditor-ready Balance Sheets, P&L Statements, Capital Gains, and Cash Flow PDFs. **General Ledger** verifies double-entry Debits = Credits integrity and Trial Balance across every account.'
        },
        {
          q: 'Which analytics screens can I inspect from More → Reports?',
          a: 'Access **Monthly Report Card**, **Portfolio P&L Breakdown**, **Cashflow Sankey** (with SVG & PNG export), **Daily Spend Heatmap**, **Cash Flow Calendar**, **FY Annual Summary**, **Month vs Month Variance**, **What-If Simulator**, and the **1,000-Trial Monte Carlo FIRE Simulator**.'
        }
      ]
    },
    {
      id: 'security_sync',
      name: 'Security, Settings, Sync & Privacy',
      icon: '🔒',
      color: '#0284c7',
      badge: 'Zero-Knowledge',
      questions: [
        {
          q: 'How are Settings and Profile organized?',
          a: '**Profile** shows your identity, stats, and cloud sign-in summary with a top-right Settings shortcut. **Settings** organizes dedicated full pages for **Appearance (Light / Dark theme)**, **PIN Lock & Biometrics + Zero-Knowledge E2EE**, **Notifications**, **Ledger Preferences & Auto-Tag Rules**, **Cloud Sync & Vault Health**, **Export & Backup**, **Dropdown Manager**, **Help & Feedback**, and **About LedgerMate**.'
        },
        {
          q: 'How does Master PBKDF2 + AES-256-GCM Zero-Knowledge Encryption work?',
          a: 'Sensitive credentials (in **Credentials Vault** & **Quick Notes**) and encrypted cloud sync payloads use PBKDF2 key derivation + AES-256-GCM on-device encryption before reaching Supabase cloud storage.'
        },
        {
          q: 'How does Biometric Unlock, Delta Sync & Multi-Tenant Privacy work?',
          a: 'Enable **Fingerprint / Face ID** and 4-digit PIN lock inside Settings. Cloud backup uses Gzip-compressed delta sync with Sync Health telemetry, backed by **IndexedDB v21+** and strict user-account isolation on shared devices.'
        }
      ]
    },
    {
      id: 'study_hub',
      name: 'Study Hub, 3D Flashcards & Career Prep',
      icon: '🎓',
      color: '#2563eb',
      badge: 'Prep OS',
      questions: [
        {
          q: 'How do I switch smoothly between Finance and Study Hub?',
          a: 'Tap the **Study** book icon next to Search in the top app bar on any Finance screen to launch **Study Hub**. Study Hub shares the same Royal Navy Material 3 design language, Light/Dark theme sync, and a one-tap **Finance** switcher back to your ledger.'
        },
        {
          q: 'What tools are inside Study Hub?',
          a: 'Includes **3D SM-2 Spaced Repetition Flashcards**, **Live JS/Java Code Runner**, **Gemini AI Interview Coach**, **DSA & System Design Prep Hubs**, **Daily Learning & Interview Trackers**, **Mistake Vault**, **Playlists**, **Zen Pomodoro Timer**, and **Live Study Rooms**.'
        }
      ]
    },
    {
      id: 'android_updates',
      name: 'Android APK, App Shortcuts & Backups',
      icon: '📦',
      color: '#059669',
      badge: 'Native APK',
      questions: [
        {
          q: 'How do Android App Shortcuts, Back Button, and In-App Updater work?',
          a: 'Long-press the LedgerMate launcher icon for shortcuts (**Quick Add**, **Scan Receipt**, **Split Bill**, **Credit Cards**, **Study Hub**). Android hardware Back closes open menus/overlays cleanly and steps back through page history before exiting. Releases auto-check newer GitHub APKs directly.'
        },
        {
          q: 'How do automated local SAF folder backups work on Android?',
          a: 'Under **Settings → Data & Cloud Backup**, pick any Storage Access Framework folder (Google Drive, Downloads, SD Card) for automatic JSON/AES encrypted local backups alongside manual JSON/CSV exports.'
        }
      ]
    }
  ];

  // ── Database Interaction for Reviews / Feedback ─────────────────────────────
  function getSupabaseClient() {
    return (typeof window._supabase !== 'undefined' && window._supabase) ? window._supabase : null;
  }

  function getUserInfo() {
    let uid = 'guest_' + Math.random().toString(36).substring(2, 9);
    let name = 'Guest User';
    let email = '';

    if (window.LM_Auth && typeof window.LM_Auth.getCurrentUser === 'function') {
      const u = window.LM_Auth.getCurrentUser();
      if (u) {
        uid = u.userId || u.id || uid;
        name = u.displayName || u.username || name;
        email = u.email || '';
      }
    }
    return { uid, name, email };
  }

  async function fetchFeedbackListFromDB() {
    _loadingFeedback = true;
    const sb = getSupabaseClient();
    if (sb) {
      try {
        const { data, error } = await sb
          .from('user_feedback')
          .select('*')
          .order('created_at', { ascending: false });

        if (!error && Array.isArray(data)) {
          _cachedFeedbackList = data;
          localStorage.setItem('lm_cached_feedback_feed', JSON.stringify(data));
          _loadingFeedback = false;
          return data;
        }
      } catch (e) {
        console.warn('[HelpFeedback] Supabase feedback fetch error (using local cache):', e);
      }
    }

    // LocalStorage Fallback
    try {
      const local = JSON.parse(localStorage.getItem('lm_local_feedback_v1') || '[]');
      const cached = JSON.parse(localStorage.getItem('lm_cached_feedback_feed') || '[]');
      const merged = [...local, ...cached];
      // Deduplicate by ID
      const seen = new Set();
      _cachedFeedbackList = merged.filter(item => {
        if (!item || !item.id || seen.has(item.id)) return false;
        seen.add(item.id);
        return true;
      });
    } catch (e) {
      _cachedFeedbackList = [];
    }
    _loadingFeedback = false;
    return _cachedFeedbackList;
  }

  async function fetchCommentsForFeedback(feedbackId) {
    if (!feedbackId) return [];
    const sb = getSupabaseClient();
    if (sb) {
      try {
        const { data, error } = await sb
          .from('feedback_comments')
          .select('*')
          .eq('feedback_id', feedbackId)
          .order('created_at', { ascending: true });

        if (!error && Array.isArray(data)) {
          _cachedCommentsMap[feedbackId] = data;
          return data;
        }
      } catch (e) {
        console.warn('[HelpFeedback] Fetch comments error:', e);
      }
    }

    // LocalStorage fallback for comments
    try {
      const allLocal = JSON.parse(localStorage.getItem('lm_local_feedback_comments_v1') || '[]');
      const filtered = allLocal.filter(c => c.feedback_id === feedbackId);
      _cachedCommentsMap[feedbackId] = filtered;
      return filtered;
    } catch (e) {
      return [];
    }
  }

  async function submitFeedbackToDB(feedbackObj) {
    const sb = getSupabaseClient();
    let savedObj = {
      id: 'fb_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
      ...feedbackObj,
      upvotes: 0,
      upvoted_by: [],
      status: 'open',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    if (sb) {
      try {
        const { data, error } = await sb
          .from('user_feedback')
          .insert([feedbackObj])
          .select()
          .single();

        if (!error && data) {
          savedObj = data;
        }
      } catch (e) {
        console.warn('[HelpFeedback] Supabase submit error (saving locally):', e);
      }
    }

    // Also persist to local list for offline instant access
    try {
      const local = JSON.parse(localStorage.getItem('lm_local_feedback_v1') || '[]');
      local.unshift(savedObj);
      localStorage.setItem('lm_local_feedback_v1', JSON.stringify(local));
    } catch (e) {}

    _cachedFeedbackList.unshift(savedObj);
    return savedObj;
  }

  async function submitCommentToDB(feedbackId, commentText) {
    const user = getUserInfo();
    const isAdm = window.LM_Auth && typeof window.LM_Auth.isAdmin === 'function' ? window.LM_Auth.isAdmin() : false;

    const newComment = {
      feedback_id: feedbackId,
      user_id: user.uid,
      user_name: user.name,
      user_email: user.email,
      comment_text: commentText.trim(),
      is_official_reply: isAdm,
      created_at: new Date().toISOString()
    };

    const sb = getSupabaseClient();
    let savedComment = {
      id: 'cm_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      ...newComment
    };

    if (sb) {
      try {
        const { data, error } = await sb
          .from('feedback_comments')
          .insert([newComment])
          .select()
          .single();

        if (!error && data) savedComment = data;
      } catch (e) {
        console.warn('[HelpFeedback] Comment submit error:', e);
      }
    }

    // Save locally
    try {
      const allLocal = JSON.parse(localStorage.getItem('lm_local_feedback_comments_v1') || '[]');
      allLocal.push(savedComment);
      localStorage.setItem('lm_local_feedback_comments_v1', JSON.stringify(allLocal));
    } catch (e) {}

    if (!_cachedCommentsMap[feedbackId]) _cachedCommentsMap[feedbackId] = [];
    _cachedCommentsMap[feedbackId].push(savedComment);
    return savedComment;
  }

  async function toggleUpvoteFeedback(feedbackId) {
    const user = getUserInfo();
    const item = _cachedFeedbackList.find(x => x.id === feedbackId);
    if (!item) return;

    item.upvoted_by = Array.isArray(item.upvoted_by) ? item.upvoted_by : [];
    const hasUpvoted = item.upvoted_by.includes(user.uid);

    if (hasUpvoted) {
      item.upvoted_by = item.upvoted_by.filter(id => id !== user.uid);
      item.upvotes = Math.max(0, (item.upvotes || 1) - 1);
    } else {
      item.upvoted_by.push(user.uid);
      item.upvotes = (item.upvotes || 0) + 1;
    }

    const sb = getSupabaseClient();
    if (sb) {
      try {
        const rpcRes = await sb.rpc('toggle_feedback_upvote', { p_feedback_id: feedbackId });
        if (rpcRes && !rpcRes.error && Array.isArray(rpcRes.data) && rpcRes.data[0]) {
          item.upvotes = rpcRes.data[0].upvotes;
          item.upvoted_by = rpcRes.data[0].upvoted_by;
        } else if (rpcRes && rpcRes.error) {
          // Fallback for older DB instances without RPC (only works for author/admin)
          await sb
            .from('user_feedback')
            .update({ upvotes: item.upvotes, upvoted_by: item.upvoted_by, updated_at: new Date().toISOString() })
            .eq('id', feedbackId);
        }
      } catch (e) {}
    }

    // Update local cache
    try {
      localStorage.setItem('lm_cached_feedback_feed', JSON.stringify(_cachedFeedbackList));
      const local = JSON.parse(localStorage.getItem('lm_local_feedback_v1') || '[]');
      const lIdx = local.findIndex(x => x.id === feedbackId);
      if (lIdx >= 0) {
        local[lIdx].upvotes = item.upvotes;
        local[lIdx].upvoted_by = item.upvoted_by;
        localStorage.setItem('lm_local_feedback_v1', JSON.stringify(local));
      }
    } catch (e) {}
  }

  // ── Modal Styles ─────────────────────────────────────────────────────────────
  function injectStyles() {
    if (document.getElementById('lm-help-feedback-modal-styles')) return;
    const style = document.createElement('style');
    style.id = 'lm-help-feedback-modal-styles';
    style.textContent = `
      .lm-help-overlay {
        position: fixed !important;
        inset: 0 !important;
        z-index: var(--lm-z-modal, 400) !important;
        display: flex !important;
        align-items: center !important;
        justify-content: center !important;
        padding: 16px !important;
        background: rgba(8, 20, 48, 0.72) !important;
        backdrop-filter: blur(12px) !important;
        -webkit-backdrop-filter: blur(12px) !important;
        box-sizing: border-box !important;
        animation: lmHelpFadeIn 0.2s cubic-bezier(0.16, 1, 0.3, 1) forwards !important;
      }
      .lm-help-card {
        position: relative !important;
        width: 100% !important;
        max-width: 880px !important;
        max-height: 90vh !important;
        background: var(--lm-m3-surface, #ffffff) !important;
        border: 1px solid var(--lm-m3-divider, rgba(15, 23, 42, 0.11)) !important;
        border-radius: 22px !important;
        box-shadow: 0 20px 50px rgba(11, 59, 140, 0.22) !important;
        color: var(--text, #0f172a) !important;
        font-family: var(--lm-font-sans, 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif) !important;
        display: flex !important;
        flex-direction: column !important;
        overflow: hidden !important;
        animation: lmHelpSlideUp 0.24s cubic-bezier(0.16, 1, 0.3, 1) forwards !important;
      }
      .lm-help-card.lm-help-page-mode {
        max-width: 100% !important;
        max-height: none !important;
        border: none !important;
        background: transparent !important;
        box-shadow: none !important;
        border-radius: 0 !important;
        animation: none !important;
        overflow: visible !important;
      }
      .lm-help-hero {
        background: linear-gradient(135deg, var(--lm-navy, #0b3b8c) 0%, var(--lm-navy-card, #1152c4) 100%) !important;
        color: #ffffff !important;
        border-radius: 20px !important;
        padding: 18px 18px 16px !important;
        box-shadow: 0 8px 24px rgba(11, 59, 140, 0.22) !important;
        margin-bottom: 14px !important;
      }
      .lm-help-topbar {
        display: flex !important;
        align-items: center !important;
        justify-content: space-between !important;
        gap: 12px !important;
        flex-wrap: wrap !important;
      }
      .lm-help-brand {
        display: flex !important;
        align-items: center !important;
        gap: 12px !important;
        min-width: 0 !important;
        flex: 1 !important;
      }
      .lm-help-brand-icon {
        width: 42px !important;
        height: 42px !important;
        flex-shrink: 0 !important;
        border-radius: 13px !important;
        background: rgba(255, 255, 255, 0.16) !important;
        border: 1px solid rgba(255, 255, 255, 0.22) !important;
        color: #ffffff !important;
        display: flex !important;
        align-items: center !important;
        justify-content: center !important;
      }
      .lm-help-title {
        margin: 0 !important;
        font-size: 16.5px !important;
        font-weight: 800 !important;
        letter-spacing: -0.25px !important;
        color: #ffffff !important;
      }
      .lm-help-subtitle {
        margin: 2px 0 0 !important;
        font-size: 12px !important;
        color: rgba(255, 255, 255, 0.8) !important;
      }
      .lm-help-close {
        width: 34px !important;
        height: 34px !important;
        border-radius: 50% !important;
        border: 1px solid rgba(255, 255, 255, 0.22) !important;
        background: rgba(255, 255, 255, 0.12) !important;
        color: #ffffff !important;
        font-size: 14px !important;
        font-weight: 700 !important;
        display: flex !important;
        align-items: center !important;
        justify-content: center !important;
        cursor: pointer !important;
      }
      .lm-help-stats-badge {
        display: inline-flex !important;
        align-items: center !important;
        gap: 6px !important;
        padding: 5px 10px !important;
        border-radius: 999px !important;
        background: rgba(255, 255, 255, 0.14) !important;
        border: 1px solid rgba(255, 255, 255, 0.2) !important;
        color: #ffffff !important;
        font-size: 11px !important;
        font-weight: 700 !important;
        white-space: nowrap !important;
      }
      .lm-help-tabs {
        display: grid !important;
        grid-template-columns: 1fr 1fr !important;
        gap: 6px !important;
        padding: 5px !important;
        margin-top: 14px !important;
        border-radius: 14px !important;
        background: rgba(8, 25, 65, 0.38) !important;
        border: 1px solid rgba(255, 255, 255, 0.14) !important;
      }
      .lm-help-tab-btn {
        padding: 9px 12px !important;
        border-radius: 10px !important;
        background: transparent !important;
        border: none !important;
        color: rgba(255, 255, 255, 0.82) !important;
        font-size: 13px !important;
        font-weight: 700 !important;
        cursor: pointer !important;
        display: inline-flex !important;
        align-items: center !important;
        justify-content: center !important;
        gap: 7px !important;
        transition: all 0.18s ease !important;
        min-height: 40px !important;
      }
      .lm-help-tab-btn:hover {
        color: #ffffff !important;
        background: rgba(255, 255, 255, 0.08) !important;
      }
      .lm-help-tab-btn.active {
        color: var(--lm-navy, #0b3b8c) !important;
        background: #ffffff !important;
        box-shadow: 0 2px 8px rgba(8, 20, 48, 0.2) !important;
      }
      .lm-help-content {
        flex: 1 !important;
        overflow-y: auto !important;
        padding: 0 !important;
        box-sizing: border-box !important;
      }
      .lm-help-card:not(.lm-help-page-mode) .lm-help-hero {
        border-radius: 0 !important;
        margin-bottom: 0 !important;
      }
      .lm-help-card:not(.lm-help-page-mode) .lm-help-content {
        padding: 16px 20px !important;
      }
      .lm-help-search-row {
        margin-bottom: 12px !important;
        position: relative !important;
      }
      .lm-help-search-input {
        width: 100% !important;
        min-height: 44px !important;
        padding: 10px 38px 10px 42px !important;
        border-radius: 14px !important;
        background: var(--lm-m3-surface, #ffffff) !important;
        border: 1px solid var(--lm-m3-divider, rgba(15, 23, 42, 0.14)) !important;
        color: var(--text, #0f172a) !important;
        font-size: 13.5px !important;
        box-sizing: border-box !important;
        outline: none !important;
        transition: border-color 0.2s, box-shadow 0.2s !important;
      }
      .lm-help-search-input::placeholder {
        color: var(--lm-input-placeholder, #64748b) !important;
      }
      .lm-help-search-input:focus {
        border-color: var(--lm-cobalt, #0f5ce8) !important;
        box-shadow: 0 0 0 3px var(--lm-cobalt-soft, rgba(15, 92, 232, 0.14)) !important;
      }
      .lm-help-search-icon {
        position: absolute !important;
        left: 14px !important;
        top: 50% !important;
        transform: translateY(-50%) !important;
        color: var(--text-3, #64748b) !important;
        pointer-events: none !important;
        display: inline-flex !important;
        align-items: center !important;
        z-index: 2 !important;
      }
      .lm-help-search-clear {
        position: absolute !important;
        right: 10px !important;
        top: 50% !important;
        transform: translateY(-50%) !important;
        width: 26px !important;
        height: 26px !important;
        border-radius: 50% !important;
        border: none !important;
        background: var(--lm-m3-surface-high, #e9eff8) !important;
        color: var(--text-2, #334155) !important;
        font-size: 12px !important;
        font-weight: 700 !important;
        cursor: pointer !important;
        display: inline-flex !important;
        align-items: center !important;
        justify-content: center !important;
      }
      .lm-help-pills-row {
        display: flex !important;
        flex-direction: row !important;
        flex-wrap: nowrap !important;
        align-items: center !important;
        justify-content: flex-start !important;
        gap: 8px !important;
        overflow-x: auto !important;
        overflow-y: hidden !important;
        -webkit-overflow-scrolling: touch !important;
        padding: 2px 2px 10px 2px !important;
        margin: 0 0 10px 0 !important;
        scrollbar-width: none !important;
        width: 100% !important;
        box-sizing: border-box !important;
      }
      .lm-help-pills-row::-webkit-scrollbar {
        display: none !important;
      }
      .lm-help-pill {
        flex: 0 0 auto !important;
        display: inline-flex !important;
        align-items: center !important;
        justify-content: center !important;
        gap: 6px !important;
        padding: 7px 13px !important;
        min-height: 34px !important;
        border-radius: 999px !important;
        font-size: 12.5px !important;
        font-weight: 700 !important;
        line-height: 1.2 !important;
        background: var(--lm-m3-surface, #ffffff) !important;
        border: 1px solid var(--lm-m3-divider, rgba(15, 23, 42, 0.14)) !important;
        color: var(--text-2, #334155) !important;
        cursor: pointer !important;
        white-space: nowrap !important;
        transition: all 0.18s ease !important;
        box-sizing: border-box !important;
      }
      .lm-help-pill:hover {
        border-color: var(--lm-cobalt, #0f5ce8) !important;
        color: var(--lm-cobalt, #0f5ce8) !important;
      }
      .lm-help-pill.active {
        background: var(--lm-cobalt, #0f5ce8) !important;
        color: #ffffff !important;
        border-color: var(--lm-cobalt, #0f5ce8) !important;
        box-shadow: 0 4px 12px rgba(15, 92, 232, 0.24) !important;
      }
      .lm-faq-meta-bar {
        display: flex !important;
        align-items: center !important;
        justify-content: space-between !important;
        gap: 10px !important;
        margin-bottom: 10px !important;
        font-size: 12px !important;
        color: var(--text-3, #475569) !important;
      }
      .lm-faq-toggle-all {
        border: none !important;
        background: transparent !important;
        color: var(--lm-cobalt, #0f5ce8) !important;
        font-size: 12px !important;
        font-weight: 700 !important;
        cursor: pointer !important;
        padding: 4px 6px !important;
      }
      .lm-faq-group {
        margin-bottom: 18px !important;
        width: 100% !important;
        box-sizing: border-box !important;
      }
      .lm-faq-group-header {
        display: flex !important;
        align-items: center !important;
        gap: 8px !important;
        margin: 8px 0 10px 2px !important;
        flex-wrap: wrap !important;
      }
      .lm-faq-group-ico {
        width: 28px !important;
        height: 28px !important;
        border-radius: 9px !important;
        display: inline-flex !important;
        align-items: center !important;
        justify-content: center !important;
        font-size: 15px !important;
        flex-shrink: 0 !important;
      }
      .lm-faq-group-title {
        margin: 0 !important;
        font-size: 14px !important;
        font-weight: 800 !important;
        color: var(--text, #0f172a) !important;
        line-height: 1.3 !important;
      }
      .lm-faq-badge {
        font-size: 10.5px !important;
        padding: 3px 9px !important;
        border-radius: 999px !important;
        background: var(--lm-m3-surface-high, #e9eff8) !important;
        color: var(--lm-cobalt, #0f5ce8) !important;
        font-weight: 700 !important;
        line-height: 1.1 !important;
      }
      .lm-faq-item {
        background: var(--lm-m3-surface, #ffffff) !important;
        border: 1px solid var(--lm-m3-divider, rgba(15, 23, 42, 0.11)) !important;
        border-radius: 16px !important;
        margin-bottom: 8px !important;
        overflow: hidden !important;
        transition: border-color 0.2s, box-shadow 0.2s !important;
        box-shadow: 0 2px 8px rgba(15, 23, 42, 0.04) !important;
      }
      .lm-faq-item.open {
        border-color: rgba(15, 92, 232, 0.35) !important;
        box-shadow: 0 4px 14px rgba(15, 92, 232, 0.08) !important;
      }
      .lm-faq-question-row {
        padding: 14px 16px !important;
        display: flex !important;
        align-items: center !important;
        justify-content: space-between !important;
        cursor: pointer !important;
        font-size: 13.5px !important;
        font-weight: 700 !important;
        color: var(--text, #0f172a) !important;
        gap: 12px !important;
        width: 100% !important;
        box-sizing: border-box !important;
        background: transparent !important;
        border: none !important;
        text-align: left !important;
        line-height: 1.4 !important;
        min-height: 48px !important;
      }
      .lm-faq-question-row:hover {
        background: var(--lm-m3-surface-high, #f1f5f9) !important;
      }
      .lm-faq-arrow {
        color: var(--text-3, #64748b) !important;
        transition: transform 0.22s ease, color 0.2s ease !important;
        flex-shrink: 0 !important;
        display: inline-flex !important;
        align-items: center !important;
      }
      .lm-faq-item.open .lm-faq-arrow {
        transform: rotate(180deg) !important;
        color: var(--lm-cobalt, #0f5ce8) !important;
      }
      .lm-faq-answer {
        display: none !important;
        padding: 12px 16px 15px !important;
        font-size: 13px !important;
        line-height: 1.65 !important;
        color: var(--text-2, #334155) !important;
        border-top: 1px solid var(--lm-m3-divider, rgba(15, 23, 42, 0.08)) !important;
        background: var(--lm-m3-canvas, #f8fafc) !important;
        box-sizing: border-box !important;
      }
      .lm-faq-item.open .lm-faq-answer {
        display: block !important;
        animation: lmHelpFadeIn 0.18s ease !important;
      }
      .lm-faq-answer code {
        background: var(--lm-cobalt-soft, rgba(15, 92, 232, 0.12)) !important;
        color: var(--lm-cobalt, #0f5ce8) !important;
        padding: 1px 6px !important;
        border-radius: 5px !important;
        font-family: var(--lm-font-mono, monospace) !important;
        font-size: 12px !important;
        font-weight: 600 !important;
      }
      .lm-faq-list {
        margin: 6px 0 2px !important;
        padding-left: 18px !important;
      }
      .lm-faq-list li {
        margin-bottom: 5px !important;
      }
      .lm-help-empty {
        text-align: center !important;
        padding: 36px 18px !important;
        background: var(--lm-m3-surface, #ffffff) !important;
        border: 1px dashed var(--lm-m3-divider, rgba(15, 23, 42, 0.16)) !important;
        border-radius: 18px !important;
        color: var(--text-3, #64748b) !important;
      }
      .lm-help-empty-title {
        font-size: 15px !important;
        font-weight: 800 !important;
        color: var(--text, #0f172a) !important;
        margin-bottom: 6px !important;
      }

      /* Feedback Form & Thread Styles */
      .lm-fb-new-card {
        background: var(--lm-m3-surface, #ffffff) !important;
        border: 1px solid var(--lm-m3-divider, rgba(15, 23, 42, 0.12)) !important;
        border-radius: 18px !important;
        padding: 16px !important;
        margin-bottom: 18px !important;
        box-shadow: 0 2px 10px rgba(15, 23, 42, 0.04) !important;
      }
      .lm-fb-section-heading {
        margin: 0 0 12px !important;
        font-size: 14.5px !important;
        font-weight: 800 !important;
        color: var(--text, #0f172a) !important;
      }
      .lm-fb-label {
        font-size: 12px !important;
        color: var(--text-3, #475569) !important;
        font-weight: 700 !important;
        margin-bottom: 5px !important;
        display: block !important;
      }
      .lm-fb-cat-select {
        display: flex !important;
        gap: 7px !important;
        flex-wrap: wrap !important;
        margin-bottom: 14px !important;
      }
      .lm-fb-type-btn {
        padding: 7px 12px !important;
        border-radius: 10px !important;
        font-size: 12px !important;
        font-weight: 700 !important;
        min-height: 36px !important;
        border: 1px solid var(--lm-m3-divider, rgba(15, 23, 42, 0.14)) !important;
        background: var(--lm-m3-surface-high, #f1f5f9) !important;
        color: var(--text-2, #334155) !important;
        cursor: pointer !important;
        transition: all 0.18s ease !important;
      }
      .lm-fb-type-btn.active {
        background: var(--lm-cobalt, #0f5ce8) !important;
        color: #ffffff !important;
        border-color: var(--lm-cobalt, #0f5ce8) !important;
        box-shadow: 0 3px 10px rgba(15, 92, 232, 0.25) !important;
      }
      .lm-fb-stars-row {
        display: inline-flex !important;
        align-items: center !important;
        gap: 6px !important;
        padding: 6px 10px !important;
        border-radius: 12px !important;
        background: var(--lm-m3-surface-high, #f1f5f9) !important;
        font-size: 21px !important;
        cursor: pointer !important;
      }
      .lm-fb-input, .lm-fb-textarea {
        width: 100% !important;
        padding: 11px 14px !important;
        border-radius: 12px !important;
        background: var(--input-bg, #ffffff) !important;
        border: 1px solid var(--input-border, #cbd5e1) !important;
        color: var(--input-text, #0f172a) !important;
        font-size: 13px !important;
        margin-bottom: 12px !important;
        box-sizing: border-box !important;
        outline: none !important;
        font-family: inherit !important;
      }
      .lm-fb-textarea {
        min-height: 88px !important;
        resize: vertical !important;
      }
      .lm-fb-input:focus, .lm-fb-textarea:focus {
        border-color: var(--lm-cobalt, #0f5ce8) !important;
        box-shadow: 0 0 0 3px var(--lm-cobalt-soft, rgba(15, 92, 232, 0.14)) !important;
      }
      .lm-fb-submit-btn {
        padding: 10px 18px !important;
        min-height: 42px !important;
        border-radius: 12px !important;
        background: linear-gradient(135deg, var(--lm-cobalt, #0f5ce8) 0%, var(--lm-navy, #0b3b8c) 100%) !important;
        border: none !important;
        color: #ffffff !important;
        font-size: 13px !important;
        font-weight: 700 !important;
        cursor: pointer !important;
        display: inline-flex !important;
        align-items: center !important;
        justify-content: center !important;
        gap: 6px !important;
        box-shadow: 0 4px 14px rgba(15, 92, 232, 0.25) !important;
      }
      .lm-fb-feed-header {
        display: flex !important;
        align-items: center !important;
        justify-content: space-between !important;
        margin-bottom: 12px !important;
        flex-wrap: wrap !important;
        gap: 8px !important;
      }
      .lm-fb-filter-scroll {
        display: flex !important;
        gap: 6px !important;
        overflow-x: auto !important;
        max-width: 100% !important;
        scrollbar-width: none !important;
      }
      .lm-fb-item-card {
        background: var(--lm-m3-surface, #ffffff) !important;
        border: 1px solid var(--lm-m3-divider, rgba(15, 23, 42, 0.11)) !important;
        border-radius: 18px !important;
        padding: 16px !important;
        margin-bottom: 12px !important;
        box-shadow: 0 2px 8px rgba(15, 23, 42, 0.04) !important;
      }
      .lm-fb-item-header {
        display: flex !important;
        align-items: center !important;
        justify-content: space-between !important;
        gap: 8px !important;
        flex-wrap: wrap !important;
        margin-bottom: 8px !important;
      }
      .lm-fb-user-badge {
        display: flex !important;
        align-items: center !important;
        gap: 10px !important;
      }
      .lm-fb-user-avatar {
        width: 32px !important;
        height: 32px !important;
        border-radius: 50% !important;
        background: linear-gradient(135deg, var(--lm-cobalt, #0f5ce8) 0%, var(--lm-violet, #7c3aed) 100%) !important;
        color: #ffffff !important;
        font-size: 13px !important;
        font-weight: 800 !important;
        display: flex !important;
        align-items: center !important;
        justify-content: center !important;
      }
      .lm-fb-user-name {
        font-size: 13px !important;
        font-weight: 700 !important;
        color: var(--text, #0f172a) !important;
      }
      .lm-fb-meta-sub {
        font-size: 11px !important;
        color: var(--text-3, #64748b) !important;
      }
      .lm-fb-type-chip {
        color: var(--lm-cobalt, #0f5ce8) !important;
        font-weight: 700 !important;
      }
      .lm-fb-status-pill {
        font-size: 10.5px !important;
        padding: 2px 8px !important;
        border-radius: 999px !important;
        font-weight: 700 !important;
        background: var(--lm-cobalt-soft, rgba(15, 92, 232, 0.12)) !important;
        color: var(--lm-cobalt, #0f5ce8) !important;
        border: 1px solid rgba(15, 92, 232, 0.25) !important;
        text-transform: uppercase !important;
      }
      .lm-fb-item-title {
        margin: 6px 0 4px !important;
        font-size: 14.5px !important;
        font-weight: 800 !important;
        color: var(--text, #0f172a) !important;
      }
      .lm-fb-item-desc {
        margin: 0 0 12px !important;
        font-size: 13px !important;
        color: var(--text-2, #334155) !important;
        line-height: 1.55 !important;
        white-space: pre-wrap !important;
      }
      .lm-fb-comments-box {
        margin-top: 12px !important;
        padding-top: 12px !important;
        border-top: 1px solid var(--lm-m3-divider, rgba(15, 23, 42, 0.08)) !important;
      }
      .lm-fb-comment-bubble {
        background: var(--lm-m3-surface-high, #f1f5f9) !important;
        border: 1px solid var(--lm-m3-divider, rgba(15, 23, 42, 0.08)) !important;
        border-radius: 12px !important;
        padding: 10px 12px !important;
        margin-bottom: 8px !important;
        font-size: 12.5px !important;
      }
      .lm-fb-comment-bubble.admin-reply {
        background: var(--lm-cobalt-soft, rgba(15, 92, 232, 0.1)) !important;
        border-color: rgba(15, 92, 232, 0.28) !important;
      }
      @keyframes lmHelpFadeIn {
        0% { opacity: 0; }
        100% { opacity: 1; }
      }
      @keyframes lmHelpSlideUp {
        0% { opacity: 0; transform: translateY(16px) scale(0.97); }
        100% { opacity: 1; transform: translateY(0) scale(1); }
      }
      @media (max-width: 640px) {
        .lm-help-overlay {
          align-items: flex-end !important;
          padding: 0 !important;
        }
        .lm-help-card:not(.lm-help-page-mode) {
          max-width: 100% !important;
          max-height: 92dvh !important;
          border-radius: 22px 22px 0 0 !important;
          padding-bottom: env(safe-area-inset-bottom, 12px) !important;
        }
        .lm-help-hero {
          padding: 15px 14px 13px !important;
          border-radius: 18px !important;
        }
        .lm-help-tabs {
          gap: 4px !important;
        }
        .lm-help-tab-btn {
          font-size: 12px !important;
          padding: 8px 6px !important;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function _escHelp(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function _helpSvg(name, size) {
    if (window.LM_Icons?.svg) return window.LM_Icons.svg(name, { size: size || 16 });
    const px = size || 16;
    if (name === 'search') return `<svg width="${px}" height="${px}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>`;
    if (name === 'chevron-down') return `<svg width="${px}" height="${px}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>`;
    if (name === 'book') return `<svg width="${px}" height="${px}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>`;
    return `<svg width="${px}" height="${px}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>`;
  }

  const totalFaqCount = FAQ_MODULES.reduce((sum, m) => sum + m.questions.length, 0);

  // ── Render Modal UI / Native Page ──────────────────────────────────────────
  function renderModalUI() {
    if (_activeModal) {
      try {
        if (_activeModal.id === 'lmHelpFeedbackModal') _activeModal.remove();
        else _activeModal.innerHTML = '';
      } catch (e) {}
      _activeModal = null;
    }

    injectStyles();

    const pageHost = document.getElementById('helpFeedbackPageContent');
    const isPageMode = !!(pageHost && typeof window.LM_mountToolPage === 'function');

    const cardMarkup = `
      <div class="lm-help-card${isPageMode ? ' lm-help-page-mode' : ''}" id="lmHelpCard">
        <div class="lm-help-hero">
          <div class="lm-help-topbar">
            <div class="lm-help-brand">
              <div class="lm-help-brand-icon">${_helpSvg('book', 20)}</div>
              <div>
                <h3 class="lm-help-title">Knowledge Base &amp; Feedback</h3>
                <p class="lm-help-subtitle">LedgerMate Finance &amp; Study Guides</p>
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:8px;">
              <span class="lm-help-stats-badge">${FAQ_MODULES.length} Modules · ${totalFaqCount} Guides</span>
              ${isPageMode ? '' : '<button type="button" class="lm-help-close" id="lmHelpCloseBtn" aria-label="Close" title="Close">✕</button>'}
            </div>
          </div>

          <div class="lm-help-tabs" role="tablist">
            <button type="button" class="lm-help-tab-btn ${_activeTab === 'faq' ? 'active' : ''}" id="lmTabFaqBtn" role="tab" aria-selected="${_activeTab === 'faq'}">
              ${_helpSvg('book', 15)} <span>Help &amp; FAQ</span>
            </button>
            <button type="button" class="lm-help-tab-btn ${_activeTab === 'feedback' ? 'active' : ''}" id="lmTabFeedbackBtn" role="tab" aria-selected="${_activeTab === 'feedback'}">
              ${_helpSvg('message-square', 15)} <span>Reviews &amp; Ideas</span>
            </button>
          </div>
        </div>

        <div class="lm-help-content" id="lmHelpContent">
          <!-- Dynamic Content Rendered Here -->
        </div>
      </div>
    `;

    let rootEl;
    if (isPageMode) {
      window.LM_mountToolPage('help-feedback', pageHost, `<div class="lm-tool-page-wrap">${cardMarkup}</div>`, {
        title: _activeTab === 'feedback' ? 'Feedback & Reviews' : 'Help & FAQ',
        sub: 'Knowledge base & discussions',
        subpage: true
      });
      rootEl = pageHost;
      _activeModal = pageHost;
    } else {
      const overlay = document.createElement('div');
      overlay.className = 'lm-help-overlay';
      overlay.id = 'lmHelpFeedbackModal';
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      overlay.innerHTML = cardMarkup;
      document.body.appendChild(overlay);
      rootEl = overlay;
      _activeModal = overlay;
      overlay.querySelector('#lmHelpCard').addEventListener('click', e => e.stopPropagation());
      overlay.querySelector('#lmHelpCloseBtn')?.addEventListener('click', closeModal);
      overlay.addEventListener('click', closeModal);
    }

    rootEl.querySelector('#lmTabFaqBtn').addEventListener('click', () => {
      _activeTab = 'faq';
      renderModalUI();
    });
    rootEl.querySelector('#lmTabFeedbackBtn').addEventListener('click', () => {
      _activeTab = 'feedback';
      renderModalUI();
    });

    if (_activeTab === 'faq') {
      renderFAQTab();
    } else {
      renderFeedbackTab();
    }
  }

  function closeModal() {
    if (_activeModal) {
      try {
        if (_activeModal.id === 'lmHelpFeedbackModal') _activeModal.remove();
        else if (window._currentActivePage === 'help-feedback' && typeof window.showPage === 'function') window.showPage('settings');
      } catch (e) {}
      _activeModal = null;
    }
  }

  // ── Render FAQ Tab ───────────────────────────────────────────────────────────
  function renderFAQTab() {
    const container = document.getElementById('lmHelpContent');
    if (!container) return;

    let searchInput = container.querySelector('#lmFaqSearchInput');
    let pillsRow = container.querySelector('.lm-help-pills-row');
    let accordionList = container.querySelector('#lmFaqAccordionList');

    if (!searchInput || !pillsRow || !accordionList) {
      container.innerHTML = `
        <div class="lm-help-search-row">
          <span class="lm-help-search-icon">${_helpSvg('search', 16)}</span>
          <input type="text" class="lm-help-search-input" id="lmFaqSearchInput" placeholder="Search FAQs (e.g. Dropdown Manager, Trips, Partial, FAB, FIRE...)" value="${_escHelp(_searchQuery)}">
          <button type="button" class="lm-help-search-clear" id="lmFaqClearSearchBtn" aria-label="Clear search" style="display:${_searchQuery ? 'inline-flex' : 'none'};">✕</button>
        </div>

        <div class="lm-help-pills-row" id="lmHelpPillsRow">
          <button type="button" class="lm-help-pill ${_selectedCategory === 'all' ? 'active' : ''}" data-cat="all">All (${FAQ_MODULES.length})</button>
          ${FAQ_MODULES.map(m => `
            <button type="button" class="lm-help-pill ${_selectedCategory === m.id ? 'active' : ''}" data-cat="${m.id}">
              <span>${m.icon}</span> <span>${_escHelp(m.name.split(',')[0])}</span>
            </button>
          `).join('')}
        </div>

        <div class="lm-faq-meta-bar" id="lmFaqMetaBar">
          <span id="lmFaqMatchCount">Showing all guides</span>
          <button type="button" class="lm-faq-toggle-all" id="lmFaqExpandAllBtn">Expand All</button>
        </div>

        <div id="lmFaqAccordionList" style="width:100%;box-sizing:border-box;"></div>
      `;

      searchInput = container.querySelector('#lmFaqSearchInput');
      pillsRow = container.querySelector('.lm-help-pills-row');
      accordionList = container.querySelector('#lmFaqAccordionList');
      const clearBtn = container.querySelector('#lmFaqClearSearchBtn');
      const expandAllBtn = container.querySelector('#lmFaqExpandAllBtn');

      searchInput.addEventListener('input', (e) => {
        _searchQuery = e.target.value;
        if (clearBtn) clearBtn.style.display = _searchQuery ? 'inline-flex' : 'none';
        updateFAQListOnly();
      });

      if (clearBtn) {
        clearBtn.addEventListener('click', () => {
          _searchQuery = '';
          searchInput.value = '';
          clearBtn.style.display = 'none';
          updateFAQListOnly();
          searchInput.focus();
        });
      }

      if (expandAllBtn) {
        expandAllBtn.addEventListener('click', () => {
          const items = accordionList.querySelectorAll('.lm-faq-item');
          const anyClosed = Array.prototype.some.call(items, el => !el.classList.contains('open'));
          items.forEach(el => el.classList.toggle('open', anyClosed));
          expandAllBtn.textContent = anyClosed ? 'Collapse All' : 'Expand All';
        });
      }

      pillsRow.querySelectorAll('.lm-help-pill').forEach(btn => {
        btn.addEventListener('click', () => {
          _selectedCategory = btn.getAttribute('data-cat');
          pillsRow.querySelectorAll('.lm-help-pill').forEach(b => b.classList.remove('active'));
          btn.classList.add('active');
          updateFAQListOnly();
        });
      });
    }

    updateFAQListOnly();
  }

  function updateFAQListOnly() {
    const accordionList = document.getElementById('lmFaqAccordionList');
    const countLabel = document.getElementById('lmFaqMatchCount');
    const expandAllBtn = document.getElementById('lmFaqExpandAllBtn');
    if (!accordionList) return;

    let filteredModules = FAQ_MODULES;
    if (_selectedCategory !== 'all') {
      filteredModules = FAQ_MODULES.filter(m => m.id === _selectedCategory);
    }

    const qLower = _searchQuery.toLowerCase().trim();
    let totalRendered = 0;

    const html = filteredModules.map(mod => {
      const matchedQuestions = mod.questions.filter(item => {
        if (!qLower) return true;
        return item.q.toLowerCase().includes(qLower) || item.a.toLowerCase().includes(qLower) || mod.name.toLowerCase().includes(qLower);
      });

      if (matchedQuestions.length === 0) return '';
      totalRendered += matchedQuestions.length;

      return `
        <div class="lm-faq-group">
          <div class="lm-faq-group-header">
            <span class="lm-faq-group-ico" style="background:${mod.color}1a;color:${mod.color};">${mod.icon}</span>
            <h4 class="lm-faq-group-title">${_escHelp(mod.name)}</h4>
            <span class="lm-faq-badge">${_escHelp(mod.badge)}</span>
          </div>

          ${matchedQuestions.map((qItem, idx) => `
            <div class="lm-faq-item${qLower ? ' open' : ''}" id="faq_${mod.id}_${idx}">
              <button type="button" class="lm-faq-question-row" onclick="this.parentElement.classList.toggle('open')">
                <span>${_escHelp(qItem.q)}</span>
                <span class="lm-faq-arrow">${_helpSvg('chevron-down', 16)}</span>
              </button>
              <div class="lm-faq-answer">
                ${formatMarkdown(qItem.a)}
              </div>
            </div>
          `).join('')}
        </div>
      `;
    }).join('');

    if (countLabel) {
      countLabel.textContent = `${totalRendered} ${totalRendered === 1 ? 'guide' : 'guides'} ${qLower ? 'matched' : 'available'}`;
    }
    if (expandAllBtn) {
      expandAllBtn.style.display = totalRendered > 0 ? 'inline-block' : 'none';
      expandAllBtn.textContent = qLower ? 'Collapse All' : 'Expand All';
    }

    if (totalRendered === 0) {
      accordionList.innerHTML = `
        <div class="lm-help-empty">
          <div style="font-size:32px;margin-bottom:8px;">🔍</div>
          <div class="lm-help-empty-title">No guides found</div>
          <div style="font-size:13px;">No FAQ matches "${_escHelp(_searchQuery)}". Try selecting "All" or clearing search.</div>
        </div>
      `;
    } else {
      accordionList.innerHTML = html;
    }
  }

  function formatMarkdown(txt) {
    if (!txt) return '';
    const formatInline = (line) => _escHelp(line)
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/`(.*?)`/g, '<code>$1</code>');

    const lines = String(txt).split('\n');
    let out = '';
    let inList = false;
    lines.forEach(raw => {
      const line = raw.trim();
      if (line.startsWith('- ')) {
        if (!inList) { out += '<ul class="lm-faq-list">'; inList = true; }
        out += `<li>${formatInline(line.slice(2))}</li>`;
      } else {
        if (inList) { out += '</ul>'; inList = false; }
        if (line) out += `<p style="margin:0 0 6px;">${formatInline(line)}</p>`;
      }
    });
    if (inList) out += '</ul>';
    return out;
  }

  // ── Render Feedback Tab ──────────────────────────────────────────────────────
  let _selectedFeedbackRating = 5;
  let _selectedFeedbackType = 'review';

  async function renderFeedbackTab() {
    const container = document.getElementById('lmHelpContent');
    if (!container) return;

    container.innerHTML = `
      <div class="lm-fb-new-card">
        <h4 class="lm-fb-section-heading">✍️ Share a Review, Idea or Bug Report</h4>

        <div class="lm-fb-cat-select">
          <button type="button" class="lm-fb-type-btn ${_selectedFeedbackType === 'review' ? 'active' : ''}" data-type="review">⭐ Review</button>
          <button type="button" class="lm-fb-type-btn ${_selectedFeedbackType === 'suggestion' ? 'active' : ''}" data-type="suggestion">💡 Suggestion</button>
          <button type="button" class="lm-fb-type-btn ${_selectedFeedbackType === 'complaint' ? 'active' : ''}" data-type="complaint">⚠️ Issue</button>
          <button type="button" class="lm-fb-type-btn ${_selectedFeedbackType === 'bug_report' ? 'active' : ''}" data-type="bug_report">🐛 Bug</button>
          <button type="button" class="lm-fb-type-btn ${_selectedFeedbackType === 'feature_request' ? 'active' : ''}" data-type="feature_request">✨ Feature Request</button>
        </div>

        <div style="display:flex;align-items:flex-end;gap:12px;margin-bottom:12px;flex-wrap:wrap;">
          <div>
            <span class="lm-fb-label">Rating</span>
            <div class="lm-fb-stars-row" id="lmFbStarsRow">
              ${[1, 2, 3, 4, 5].map(n => `
                <span data-star="${n}" style="color:${n <= _selectedFeedbackRating ? '#f59e0b' : '#94a3b8'};">★</span>
              `).join('')}
            </div>
          </div>

          <div style="flex:1;min-width:190px;">
            <span class="lm-fb-label">Related Module</span>
            <select class="lm-fb-input" id="lmFbModuleSelect" style="margin-bottom:0;">
              <option value="general">🌟 General &amp; Navigation</option>
              <option value="transactions">💸 Transactions &amp; Budgets</option>
              <option value="loans">🏦 Loans &amp; EMIs</option>
              <option value="wealth">📊 Wealth &amp; Protection</option>
              <option value="stocks">📈 Stocks &amp; Tax Harvester</option>
              <option value="gold">🪙 Gold &amp; Bullion</option>
              <option value="credit_cards">💳 Credit Cards &amp; Simulator</option>
              <option value="trips_splitter">✈️ Trip Planner &amp; Splitter</option>
              <option value="receipt_ocr">📸 Receipt OCR &amp; Vault</option>
              <option value="fire_simulator">🎲 FIRE &amp; Runway Simulators</option>
              <option value="dropdown_manager">🔽 Dropdown Manager</option>
              <option value="study_hub">🎓 Study Hub &amp; Prep</option>
              <option value="security_sync">🔒 Security &amp; Cloud Sync</option>
            </select>
          </div>
        </div>

        <input type="text" class="lm-fb-input" id="lmFbTitleInput" placeholder="Subject (e.g. Suggestion for Trip PDF layout or Credit Card alerts)" required>
        <textarea class="lm-fb-textarea" id="lmFbDescInput" placeholder="Describe your feedback, suggestion, or issue in detail..." required></textarea>

        <div style="display:flex;justify-content:flex-end;">
          <button type="button" class="lm-fb-submit-btn lm-pressable" id="lmFbSubmitBtn">
            <span>Submit Feedback</span>
          </button>
        </div>
      </div>

      <!-- Feed Filter Row -->
      <div class="lm-fb-feed-header">
        <h4 class="lm-fb-section-heading" style="margin:0;">💬 Community Feedback &amp; Discussion</h4>
        <div class="lm-fb-filter-scroll">
          <button type="button" class="lm-help-pill ${_feedbackFilter === 'all' ? 'active' : ''}" data-fbfilter="all">All</button>
          <button type="button" class="lm-help-pill ${_feedbackFilter === 'review' ? 'active' : ''}" data-fbfilter="review">Reviews</button>
          <button type="button" class="lm-help-pill ${_feedbackFilter === 'suggestion' ? 'active' : ''}" data-fbfilter="suggestion">Ideas</button>
          <button type="button" class="lm-help-pill ${_feedbackFilter === 'complaint' ? 'active' : ''}" data-fbfilter="complaint">Issues</button>
        </div>
      </div>

      <div id="lmFbFeedList">
        <div style="text-align:center;padding:24px;color:var(--text-3, #64748b);">Loading community tickets...</div>
      </div>
    `;

    // Wire up Form Events
    container.querySelectorAll('.lm-fb-cat-select button').forEach(btn => {
      btn.addEventListener('click', () => {
        _selectedFeedbackType = btn.getAttribute('data-type');
        container.querySelectorAll('.lm-fb-cat-select button').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    container.querySelectorAll('#lmFbStarsRow span').forEach(star => {
      star.addEventListener('click', () => {
        _selectedFeedbackRating = parseInt(star.getAttribute('data-star'), 10);
        container.querySelectorAll('#lmFbStarsRow span').forEach((s, idx) => {
          s.style.color = (idx + 1 <= _selectedFeedbackRating) ? '#f59e0b' : '#64748b';
        });
      });
    });

    container.querySelectorAll('[data-fbfilter]').forEach(btn => {
      btn.addEventListener('click', () => {
        _feedbackFilter = btn.getAttribute('data-fbfilter');
        container.querySelectorAll('[data-fbfilter]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        renderFeedbackFeed();
      });
    });

    const submitBtn = container.querySelector('#lmFbSubmitBtn');
    submitBtn.addEventListener('click', async () => {
      const title = container.querySelector('#lmFbTitleInput').value.trim();
      const desc = container.querySelector('#lmFbDescInput').value.trim();
      const moduleVal = container.querySelector('#lmFbModuleSelect').value;

      if (!title || !desc) {
        if (typeof showToast === 'function') showToast('Please enter both title and description.', 'warning');
        return;
      }

      submitBtn.disabled = true;
      submitBtn.textContent = 'Submitting...';

      const user = getUserInfo();
      const appVer = window.LM_DEPLOY_ID || 'v1.0.292';

      await submitFeedbackToDB({
        user_id: user.uid,
        user_name: user.name,
        user_email: user.email,
        category: _selectedFeedbackType,
        module: moduleVal,
        rating: _selectedFeedbackRating,
        title: title,
        description: desc,
        app_version: appVer,
        device_info: navigator.userAgent.substring(0, 100)
      });

      if (typeof showToast === 'function') showToast('🎉 Thank you! Feedback submitted successfully.', 'success');
      container.querySelector('#lmFbTitleInput').value = '';
      container.querySelector('#lmFbDescInput').value = '';
      submitBtn.disabled = false;
      submitBtn.innerHTML = '<span>🚀</span> Submit Feedback';
      renderFeedbackFeed();
    });

    // Fetch and display feed
    await fetchFeedbackListFromDB();
    renderFeedbackFeed();
  }

  async function renderFeedbackFeed() {
    const feedContainer = document.getElementById('lmFbFeedList');
    if (!feedContainer) return;

    let items = _cachedFeedbackList;
    if (_feedbackFilter !== 'all') {
      items = items.filter(x => x.category === _feedbackFilter);
    }

    if (items.length === 0) {
      feedContainer.innerHTML = `
        <div class="lm-help-empty">
          <div style="font-size:28px;margin-bottom:8px;">💡</div>
          <p style="margin:0;font-size:13.5px;font-weight:700;color:var(--text, #0f172a);">No feedback tickets found for this filter.</p>
          <p style="margin:4px 0 0;font-size:12px;color:var(--text-3, #64748b);">Be the first to share your review, idea, or suggestion above!</p>
        </div>
      `;
      return;
    }

    const typeIcons = {
      review: '⭐ Review',
      suggestion: '💡 Suggestion',
      complaint: '⚠️ Issue',
      bug_report: '🐛 Bug',
      feature_request: '✨ Feature Request'
    };

    feedContainer.innerHTML = items.map(item => {
      const safeName = _escHelp(item.user_name || 'Anonymous');
      const initial = (item.user_name || 'U').charAt(0).toUpperCase();
      const stars = '★'.repeat(item.rating || 5) + '☆'.repeat(Math.max(0, 5 - (item.rating || 5)));
      const dateStr = item.created_at ? new Date(item.created_at).toLocaleDateString('en-IN', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Recently';

      return `
        <div class="lm-fb-item-card" id="fb_card_${_escHelp(item.id)}">
          <div class="lm-fb-item-header">
            <div class="lm-fb-user-badge">
              <div class="lm-fb-user-avatar">${_escHelp(initial)}</div>
              <div>
                <div class="lm-fb-user-name">${safeName}</div>
                <div class="lm-fb-meta-sub">${dateStr} · <span class="lm-fb-type-chip">${typeIcons[item.category] || _escHelp(item.category)}</span></div>
              </div>
            </div>

            <div style="display:flex;align-items:center;gap:8px;">
              <span style="color:#f59e0b;font-size:13px;letter-spacing:1px;">${stars}</span>
              <span class="lm-fb-status-pill">${_escHelp(item.status || 'open')}</span>
            </div>
          </div>

          <h4 class="lm-fb-item-title">${_escHelp(item.title)}</h4>
          <p class="lm-fb-item-desc">${_escHelp(item.description)}</p>

          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" class="lm-help-pill" onclick="window.LM_HelpModal.upvoteFeedback('${_escHelp(item.id)}')" title="Upvote / Helpful">
                <span>👍</span> <span>${item.upvotes || 0}</span>
              </button>
              <button type="button" class="lm-help-pill" onclick="window.LM_HelpModal.toggleComments('${_escHelp(item.id)}')">
                <span>💬</span> <span>Replies</span>
              </button>
            </div>
            <span class="lm-fb-meta-sub">Module: ${_escHelp(item.module || 'General')}</span>
          </div>

          <!-- Comments Thread Container -->
          <div class="lm-fb-comments-box" id="fb_comments_${_escHelp(item.id)}" style="display:none;">
            <div id="fb_comments_list_${_escHelp(item.id)}" style="margin-bottom:10px;">
              <div style="font-size:12px;color:var(--text-3, #64748b);">Loading replies...</div>
            </div>

            <div style="display:flex;gap:8px;">
              <input type="text" class="lm-fb-input" id="fb_reply_input_${_escHelp(item.id)}" placeholder="Write a reply or comment..." onkeydown="if(event.key==='Enter'){event.preventDefault();window.LM_HelpModal.postComment('${_escHelp(item.id)}');}" style="margin-bottom:0;padding:8px 12px;font-size:12px;">
              <button type="button" class="lm-fb-submit-btn" style="padding:8px 14px;font-size:12px;min-height:36px;" onclick="window.LM_HelpModal.postComment('${_escHelp(item.id)}')">
                Reply
              </button>
            </div>
          </div>
        </div>
      `;
    }).join('');
  }

  // ── Comments Handling ────────────────────────────────────────────────────────
  async function toggleComments(feedbackId) {
    const box = document.getElementById(`fb_comments_${feedbackId}`);
    if (!box) return;
    const isHidden = (box.style.display === 'none' || !box.style.display);
    box.style.display = isHidden ? 'block' : 'none';

    if (isHidden) {
      await loadCommentsUI(feedbackId);
    }
  }

  async function loadCommentsUI(feedbackId) {
    const listEl = document.getElementById(`fb_comments_list_${feedbackId}`);
    if (!listEl) return;

    const comments = await fetchCommentsForFeedback(feedbackId);
    if (comments.length === 0) {
      listEl.innerHTML = '<div style="font-size:12px;color:var(--text-3, #64748b);font-style:italic;">No replies yet. Be the first to reply!</div>';
      return;
    }

    listEl.innerHTML = comments.map(c => {
      const isAdmin = c.is_official_reply === true;
      const cDate = c.created_at ? new Date(c.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', month: 'short', day: 'numeric' }) : '';

      return `
        <div class="lm-fb-comment-bubble ${isAdmin ? 'admin-reply' : ''}">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:4px;">
            <div style="display:flex;align-items:center;gap:6px;">
              <strong style="color:var(--text, #0f172a);font-size:12px;">${_escHelp(c.user_name || 'User')}</strong>
              ${isAdmin ? '<span style="font-size:10px;padding:1px 7px;border-radius:999px;background:var(--lm-cobalt, #0f5ce8);color:#ffffff;font-weight:700;">Official Admin</span>' : ''}
            </div>
            <span style="font-size:10.5px;color:var(--text-3, #64748b);">${cDate}</span>
          </div>
          <div style="color:var(--text-2, #334155);line-height:1.45;">${_escHelp(c.comment_text)}</div>
        </div>
      `;
    }).join('');
  }

  async function postComment(feedbackId) {
    const input = document.getElementById(`fb_reply_input_${feedbackId}`);
    if (!input || !input.value.trim()) return;

    const text = input.value.trim();
    input.value = '';

    await submitCommentToDB(feedbackId, text);
    if (typeof showToast === 'function') showToast('Reply posted!', 'info');
    await loadCommentsUI(feedbackId);
  }

  // ── Public API ───────────────────────────────────────────────────────────────
  const HelpModalAPI = {
    open: function (tab) {
      _activeTab = tab === 'feedback' ? 'feedback' : 'faq';
      renderModalUI();
    },
    openFAQ: function (category) {
      _activeTab = 'faq';
      if (category) _selectedCategory = category;
      renderModalUI();
    },
    openFeedback: function () {
      _activeTab = 'feedback';
      renderModalUI();
    },
    close: closeModal,
    toggleComments: toggleComments,
    postComment: postComment,
    upvoteFeedback: async function (feedbackId) {
      await toggleUpvoteFeedback(feedbackId);
      renderFeedbackFeed();
    }
  };

  window.LM_HelpModal = HelpModalAPI;
  window.HelpFeedbackModal = HelpModalAPI;

})();
