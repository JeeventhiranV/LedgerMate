// StudySync.js — Supabase ↔ localStorage sync for study progress
// Load order: supabase CDN → supabase-config.js → auth-guard.js → THIS FILE
// Exposes: window.StudySync

var StudySync = (function () {
  var _cachedUid = null;

  function _uid() {
    if (_cachedUid) return Promise.resolve(_cachedUid);
    if (typeof _supabase === 'undefined' || !_supabase || !_supabase.auth) return Promise.resolve(null);
    return _supabase.auth.getSession().then(function (r) {
      _cachedUid = r.data && r.data.session ? r.data.session.user.id : null;
      return _cachedUid;
    }).catch(function () { return null; });
  }

  // ── Relative time helper ───────────────────────────────────────────────
  function ago(ts) {
    if (!ts) return '';
    var diff = Date.now() - new Date(ts).getTime();
    var m = Math.floor(diff / 60000);
    if (m < 1)  return 'just now';
    if (m < 60) return m + 'm ago';
    var h = Math.floor(m / 60);
    if (h < 24) return h + 'h ago';
    var d = Math.floor(h / 24);
    if (d === 1) return 'yesterday';
    if (d < 7)  return d + 'd ago';
    if (d < 30) return Math.floor(d / 7) + 'w ago';
    return Math.floor(d / 30) + 'mo ago';
  }

  // ── Load all items for a module from Supabase ──────────────────────────
  // Returns { status, favs, notes, timestamps } or null on error.
  function load(module) {
    return _uid().then(function (uid) {
      if (!uid) return null;
      return _supabase
        .from('study_progress')
        .select('item_id, status, is_fav, note, status_changed_at')
        .eq('user_id', uid)
        .eq('module', module)
        .then(function (res) {
          if (res.error) return null;
          var status = {}, favs = new Set(), notes = {}, timestamps = {};
          (res.data || []).forEach(function (row) {
            if (row.status)            status[row.item_id]     = row.status;
            if (row.is_fav)            favs.add(row.item_id);
            if (row.note)              notes[row.item_id]      = row.note;
            if (row.status_changed_at) timestamps[row.item_id] = row.status_changed_at;
          });
          return { status: status, favs: favs, notes: notes, timestamps: timestamps };
        });
    }).catch(function () { return null; });
  }

  // ── Load all modules at once (for dashboard) ───────────────────────────
  // Returns { byModule:{module:{done,inprog,last}}, streak, recent, rawProgress } or null.
  function loadAll() {
    return _uid().then(function (uid) {
      if (!uid) return null;
      return Promise.all([
        _supabase.from('study_progress')
          .select('module, item_id, status, is_fav, status_changed_at')
          .eq('user_id', uid)
          .order('status_changed_at', { ascending: false }),
        _supabase.from('study_streak')
          .select('last_date, streak, longest')
          .eq('user_id', uid)
          .single()
      ]).then(function (results) {
        var prog = results[0], st = results[1];
        if (prog.error) return null;

        var byModule = {};
        (prog.data || []).forEach(function (row) {
          var m = byModule[row.module] || (byModule[row.module] = { done: 0, inprog: 0, last: null });
          if (row.status === 'done')       m.done++;
          if (row.status === 'inprogress') m.inprog++;
          if (row.status_changed_at && (!m.last || row.status_changed_at > m.last))
            m.last = row.status_changed_at;
        });

        var streakData = (!st.error && st.data) ? st.data : null;
        var recent = (prog.data || []).filter(function (r) { return !!r.status; }).slice(0, 12);

        return { byModule: byModule, streak: streakData, recent: recent, rawProgress: prog.data || [] };
      });
    }).catch(function () { return null; });
  }

  // ── Fire-and-forget upsert ─────────────────────────────────────────────
  // NOTE: Supabase postgrest-js uses a lazy promise — the HTTP request is only
  // sent when .then() is called. Without it the upsert is silently discarded.
  function _upsert(module, itemId, patch) {
    _uid().then(function (uid) {
      if (!uid) return;
      _supabase.from('study_progress').upsert(
        Object.assign(
          { user_id: uid, module: module, item_id: String(itemId), updated_at: new Date().toISOString() },
          patch
        ),
        { onConflict: 'user_id,module,item_id' }
      ).then(function (res) {
        if (res.error) {
          console.warn('[StudySync] upsert error:', res.error.message, res.error);
          if (window.LMToast) LMToast.err('Sync failed — check connection');
        }
      });
    }).catch(function () {});
  }

  function _localDateISO(d) {
    var dt = d ? new Date(d) : new Date();
    var y = dt.getFullYear();
    var m = String(dt.getMonth() + 1).padStart(2, '0');
    var day = String(dt.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function touchStreakToday() {
    try {
      var today = _localDateISO();
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('study_last_completed_date', today);
        var st = {};
        try { st = JSON.parse(localStorage.getItem('prep_streak_v1') || '{}') || {}; } catch (e) {}
        if (st.date === today) return;
        var yest = _localDateISO(new Date(Date.now() - 86400000));
        var twoDaysAgo = _localDateISO(new Date(Date.now() - 2 * 86400000));
        var nextStreak = Number(st.streak || 0);
        if (st.date === yest) {
          nextStreak = Math.max(1, nextStreak + 1);
        } else if (st.date === twoDaysAgo && Number(localStorage.getItem('study_streak_freezes_v1') || 0) > 0) {
          // Consume 1 freeze token to protect missed single day
          var left = Math.max(0, Number(localStorage.getItem('study_streak_freezes_v1') || 1) - 1);
          localStorage.setItem('study_streak_freezes_v1', String(left));
          nextStreak = Math.max(1, nextStreak + 1);
        } else {
          nextStreak = 1;
        }
        var nextLongest = Math.max(Number(st.longest || 0), nextStreak);
        // Earn 1 freeze token every 7-day milestone (max 2 stored)
        if (nextStreak > 0 && nextStreak % 7 === 0) {
          var curFreezes = Number(localStorage.getItem('study_streak_freezes_v1') || 0);
          if (curFreezes < 2) localStorage.setItem('study_streak_freezes_v1', String(curFreezes + 1));
        }
        localStorage.setItem('prep_streak_v1', JSON.stringify({ date: today, streak: nextStreak, longest: nextLongest }));
        if (typeof _supabase !== 'undefined' && _supabase) saveStreak(today, nextStreak, nextLongest);
      }
    } catch (e) {}
  }

  // ── Public write API ───────────────────────────────────────────────────

  function saveStatus(module, itemId, val) {
    try {
      if (typeof localStorage !== 'undefined') {
        var tsMap = {};
        try { tsMap = JSON.parse(localStorage.getItem('study_local_ts_v1') || '{}') || {}; } catch (e) { tsMap = {}; }
        var tsKey = module + ':' + itemId;
        if (val) {
          tsMap[tsKey] = new Date().toISOString();
        } else {
          delete tsMap[tsKey];
        }
        localStorage.setItem('study_local_ts_v1', JSON.stringify(tsMap));
      }
    } catch (e) {}

    if (val === 'done' || val === 'completed') {
      touchStreakToday();
    }

    _upsert(module, itemId, {
      status: val || null,
      status_changed_at: val ? new Date().toISOString() : null
    });

    try {
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
        window.dispatchEvent(new CustomEvent('lm_study_progress_updated', {
          detail: { module: module, itemId: itemId, status: val || null }
        }));
      }
    } catch (e) {}
  }

  function saveFav(module, itemId, isFav) {
    _upsert(module, itemId, { is_fav: !!isFav });
  }

  var _noteTimers = {};
  function saveNote(module, itemId, text) {
    var k = module + ':' + itemId;
    clearTimeout(_noteTimers[k]);
    _noteTimers[k] = setTimeout(function () {
      _upsert(module, itemId, { note: text || null });
    }, 600);
  }

  // ── Streak ─────────────────────────────────────────────────────────────

  function loadStreak() {
    return _uid().then(function (uid) {
      if (!uid) return null;
      return _supabase
        .from('study_streak')
        .select('last_date, streak, longest')
        .eq('user_id', uid)
        .single()
        .then(function (res) {
          if (res.error || !res.data) return null;
          return { date: res.data.last_date, streak: res.data.streak, longest: res.data.longest };
        });
    }).catch(function () { return null; });
  }

  function saveStreak(date, streak, longest) {
    _uid().then(function (uid) {
      if (!uid) return;
      _supabase.from('study_streak').upsert(
        { user_id: uid, last_date: date, streak: streak, longest: longest, updated_at: new Date().toISOString() },
        { onConflict: 'user_id' }
      ).then(function (res) {
        if (res.error) {
          console.warn('[StudySync] streak upsert error:', res.error.message, res.error);
          if (window.LMToast) LMToast.err('Sync failed — check connection');
        }
      });
    }).catch(function () {});
  }

  // ── Quiz & Assessment Attempts ────────────────────────────────────────
  function saveQuizAttempt(attempt) {
    return _uid().then(function (uid) {
      if (!uid) return null;
      return _supabase.from('study_quiz_attempts').insert({
        user_id: uid,
        module: attempt.module || 'mixed',
        topic: attempt.topic || 'General',
        score: attempt.score || 0,
        total_questions: attempt.total_questions || 10,
        time_taken_seconds: attempt.time_taken_seconds || 0,
        details: attempt.details || {}
      }).then(function (res) {
        if (res.error) {
          console.warn('[StudySync] Quiz attempt save error:', res.error.message);
        }
        return res;
      });
    }).catch(function () { return null; });
  }

  function loadQuizHistory() {
    return _uid().then(function (uid) {
      if (!uid) return [];
      return _supabase.from('study_quiz_attempts')
        .select('*')
        .eq('user_id', uid)
        .order('created_at', { ascending: false })
        .limit(20)
        .then(function (res) {
          return (res && !res.error && res.data) ? res.data : [];
        });
    }).catch(function () { return []; });
  }

  // ── Weak Topics & Revision Analytics ──────────────────────────────────
  function getWeakTopics(byModule, moduleTotals) {
    var recommendations = [];
    var modules = moduleTotals || [
      { id: 'java', label: 'Java & Spring', total: 120 },
      { id: 'dsacode', label: 'DSA Codebase', total: 171 },
      { id: 'lld', label: 'System Design', total: 85 },
      { id: 'react', label: 'React & Frontend', total: 31 },
      { id: 'hr', label: 'HR Behavioral', total: 48 },
      { id: 'ipk', label: 'PDF Library', total: 83 }
    ];

    modules.forEach(function (m) {
      var d = (byModule && (byModule[m.id] || (m.id === 'dsa' ? byModule.dsacode : null))) || { done: 0, inprog: 0, last: null };
      var pct = m.total > 0 ? Math.round((d.done / m.total) * 100) : 0;
      var daysSinceReview = 999;
      if (d.last) {
        daysSinceReview = Math.floor((Date.now() - new Date(d.last).getTime()) / (1000 * 60 * 60 * 24));
      }

      if (pct < 60 || daysSinceReview >= 3) {
        recommendations.push({
          id: m.id,
          label: m.label,
          done: d.done,
          total: m.total,
          pct: pct,
          daysSinceReview: daysSinceReview === 999 ? 'Not started' : daysSinceReview + 'd ago',
          urgency: pct === 0 ? 'High' : daysSinceReview >= 7 ? 'Critical' : 'Medium'
        });
      }
    });

    return recommendations.sort(function (a, b) {
      return a.pct - b.pct;
    });
  }

  // ── Phase 2: Unified Cloud State Bag Sync (Zero Schema Migration) ─────
  var CLOUD_KEYS = [
    'study_srs_cards_v1',
    'study_srs_history_v1',
    'study_mistake_vault_v1',
    'study_custom_playlists_v1',
    'study_interviews_v1',
    'study_ai_interview_history_v1',
    'study_pdf_reading_state_v1',
    'study_streak_freezes_v1',
    'sr_favorites_v1',
    'lm_module_status_v1',
    'lm_study_push_prefs',
    'sr_daily_target',
    'sr_wk_goal'
  ];
  var CLOUD_META_KEY = 'study_cloud_meta_v1';
  var _cloudPushTimer = null;
  var _cloudSyncInFlight = false;

  function _lsGetJson(k, fallback) {
    try {
      if (typeof localStorage === 'undefined') return fallback;
      var raw = localStorage.getItem(k);
      if (raw === null || raw === undefined) return fallback;
      if (k === 'sr_daily_target' || k === 'sr_wk_goal') {
        var n = parseInt(raw, 10);
        return isNaN(n) ? fallback : n;
      }
      return JSON.parse(raw);
    } catch (e) {
      return fallback;
    }
  }

  function _lsSetJson(k, val) {
    try {
      if (typeof localStorage === 'undefined') return;
      if (k === 'sr_daily_target' || k === 'sr_wk_goal') {
        localStorage.setItem(k, String(val));
      } else {
        localStorage.setItem(k, JSON.stringify(val));
      }
    } catch (e) {}
  }

  function _getCloudMeta() {
    var m = _lsGetJson(CLOUD_META_KEY, {});
    return (m && typeof m === 'object' && !Array.isArray(m)) ? m : {};
  }

  function _setCloudMeta(m) {
    _lsSetJson(CLOUD_META_KEY, m || {});
  }

  function _mergeArrayByKey(localArr, remoteArr, idFn) {
    var outMap = {};
    var order = [];
    function putItem(item) {
      if (!item || typeof item !== 'object') return;
      var key = idFn(item);
      if (!key) return;
      if (!outMap[key]) {
        outMap[key] = item;
        order.push(key);
      } else {
        var prevTs = Date.parse(outMap[key].updatedAt || outMap[key].createdAt || outMap[key].date || 0) || 0;
        var nextTs = Date.parse(item.updatedAt || item.createdAt || item.date || 0) || 0;
        if (nextTs >= prevTs) {
          outMap[key] = Object.assign({}, outMap[key], item);
        }
      }
    }
    (Array.isArray(remoteArr) ? remoteArr : []).forEach(putItem);
    (Array.isArray(localArr) ? localArr : []).forEach(putItem);
    return order.map(function (k) { return outMap[k]; });
  }

  function getCloudBagSnapshot() {
    var meta = _getCloudMeta();
    var bag = { _version: 1, _updatedAt: meta._updatedAt || new Date().toISOString(), keys: {} };
    CLOUD_KEYS.forEach(function (k) {
      var val = _lsGetJson(k, undefined);
      if (val !== undefined && val !== null) {
        bag.keys[k] = {
          value: val,
          updatedAt: meta[k] || bag._updatedAt
        };
      }
    });
    return bag;
  }

  function mergeRemoteCloudState(remoteBag) {
    if (!remoteBag || typeof remoteBag !== 'object') return { merged: false };
    var remoteKeys = remoteBag.keys && typeof remoteBag.keys === 'object' ? remoteBag.keys : remoteBag;
    var localMeta = _getCloudMeta();
    var changedKeys = [];

    CLOUD_KEYS.forEach(function (k) {
      var entry = remoteKeys[k];
      if (entry === undefined || entry === null) return;
      var remoteVal = (entry && typeof entry === 'object' && Object.prototype.hasOwnProperty.call(entry, 'value'))
        ? entry.value
        : entry;
      var remoteTs = (entry && entry.updatedAt) || remoteBag._updatedAt || '1970-01-01T00:00:00.000Z';
      var localVal = _lsGetJson(k, undefined);

      if (localVal === undefined || localVal === null) {
        _lsSetJson(k, remoteVal);
        localMeta[k] = remoteTs;
        changedKeys.push(k);
        return;
      }

      if (k === 'study_srs_cards_v1' || k === 'study_mistake_vault_v1' || k === 'study_custom_playlists_v1' || k === 'study_interviews_v1') {
        var mergedArr = _mergeArrayByKey(localVal, remoteVal, function (it) {
          return it.id || it.q || it.name || it.title;
        });
        _lsSetJson(k, mergedArr);
        localMeta[k] = new Date().toISOString();
        changedKeys.push(k);
      } else if (k === 'sr_favorites_v1') {
        var setMap = {};
        var unionArr = [];
        (Array.isArray(remoteVal) ? remoteVal : []).concat(Array.isArray(localVal) ? localVal : []).forEach(function (id) {
          if (id && !setMap[id]) { setMap[id] = true; unionArr.push(id); }
        });
        _lsSetJson(k, unionArr);
        changedKeys.push(k);
      } else if (k === 'study_pdf_reading_state_v1') {
        var mergedPdf = Object.assign({}, remoteVal || {});
        if (localVal && typeof localVal === 'object') {
          Object.keys(localVal).forEach(function (u) {
            var rRec = mergedPdf[u];
            var lRec = localVal[u];
            if (!rRec || (Date.parse(lRec.updatedAt || 0) >= Date.parse(rRec.updatedAt || 0))) {
              mergedPdf[u] = lRec;
            }
          });
        }
        _lsSetJson(k, mergedPdf);
        changedKeys.push(k);
      } else if (k === 'lm_module_status_v1' || k === 'lm_study_push_prefs') {
        var lTs = Date.parse(localMeta[k] || 0) || 0;
        var rTs = Date.parse(remoteTs || 0) || 0;
        var mergedObj = rTs > lTs
          ? Object.assign({}, localVal || {}, remoteVal || {})
          : Object.assign({}, remoteVal || {}, localVal || {});
        _lsSetJson(k, mergedObj);
        localMeta[k] = new Date(Math.max(lTs, rTs) || Date.now()).toISOString();
        changedKeys.push(k);
      } else if (k === 'sr_daily_target' || k === 'sr_wk_goal') {
        var lt = Date.parse(localMeta[k] || 0) || 0;
        var rt = Date.parse(remoteTs || 0) || 0;
        if (rt > lt && remoteVal) {
          _lsSetJson(k, remoteVal);
          localMeta[k] = remoteTs;
          changedKeys.push(k);
        }
      }
    });

    _setCloudMeta(localMeta);

    if (changedKeys.length) {
      try {
        if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
          window.dispatchEvent(new CustomEvent('lm_study_cloud_synced', { detail: { keys: changedKeys } }));
        }
      } catch (e) {}
    }
    return { merged: true, changedKeys: changedKeys };
  }

  function _pushCloudBagNow() {
    if (typeof _supabase === 'undefined' || !_supabase) return Promise.resolve(false);
    return _uid().then(function (uid) {
      if (!uid) return false;
      var snapshot = getCloudBagSnapshot();
      return _supabase.from('study_user_preferences')
        .select('widget_order')
        .eq('user_id', uid)
        .maybeSingle()
        .then(function (res) {
          var existingOrder = (res && res.data && res.data.widget_order && typeof res.data.widget_order === 'object')
            ? Object.assign({}, res.data.widget_order)
            : {};
          existingOrder.study_cloud_state = snapshot;
          return _supabase.from('study_user_preferences').upsert({
            user_id: uid,
            widget_order: existingOrder,
            updated_at: new Date().toISOString()
          }, { onConflict: 'user_id' });
        })
        .then(function (upRes) {
          return !(upRes && upRes.error);
        })
        .catch(function () { return false; });
    }).catch(function () { return false; });
  }

  function saveCloudKey(lsKey, parsedVal) {
    if (CLOUD_KEYS.indexOf(lsKey) !== -1 && parsedVal !== undefined) {
      _lsSetJson(lsKey, parsedVal);
    }
    var meta = _getCloudMeta();
    var now = new Date().toISOString();
    meta[lsKey] = now;
    meta._updatedAt = now;
    _setCloudMeta(meta);

    clearTimeout(_cloudPushTimer);
    _cloudPushTimer = setTimeout(function () {
      _pushCloudBagNow();
    }, 700);
  }

  function flushOfflineQuizAttempts() {
    if (typeof _supabase === 'undefined' || !_supabase || typeof localStorage === 'undefined') {
      return Promise.resolve(0);
    }
    var hist = _lsGetJson('lm_quiz_history_v1', []);
    if (!Array.isArray(hist) || !hist.length) return Promise.resolve(0);
    var pendingIdx = [];
    hist.forEach(function (item, idx) {
      if (item && !item._synced) pendingIdx.push(idx);
    });
    if (!pendingIdx.length) return Promise.resolve(0);

    return _uid().then(function (uid) {
      if (!uid) return 0;
      var rows = pendingIdx.map(function (idx) {
        var it = hist[idx];
        return {
          user_id: uid,
          module: it.module || it.topic || 'mixed',
          topic: it.topic || it.module || 'General',
          score: it.score || 0,
          total_questions: it.total_questions || it.total || 10,
          time_taken_seconds: it.time_taken_seconds || 0,
          details: Object.assign({ percentage: it.pct }, it.details || {})
        };
      });
      return _supabase.from('study_quiz_attempts').insert(rows).then(function (res) {
        if (!res || !res.error) {
          pendingIdx.forEach(function (idx) {
            hist[idx]._synced = true;
          });
          _lsSetJson('lm_quiz_history_v1', hist);
          return rows.length;
        }
        return 0;
      }).catch(function () { return 0; });
    }).catch(function () { return 0; });
  }

  function syncCloudState() {
    if (_cloudSyncInFlight) return Promise.resolve({ skipped: true });
    if (typeof _supabase === 'undefined' || !_supabase) return Promise.resolve({ offline: true });
    _cloudSyncInFlight = true;
    return _uid().then(function (uid) {
      if (!uid) {
        _cloudSyncInFlight = false;
        return { unauthenticated: true };
      }
      return _supabase.from('study_user_preferences')
        .select('widget_order')
        .eq('user_id', uid)
        .maybeSingle()
        .then(function (res) {
          var remoteBag = res && res.data && res.data.widget_order ? res.data.widget_order.study_cloud_state : null;
          var mergeRes = remoteBag ? mergeRemoteCloudState(remoteBag) : { merged: false };
          return _pushCloudBagNow().then(function (pushed) {
            return flushOfflineQuizAttempts().then(function (flushedCount) {
              _cloudSyncInFlight = false;
              return { merged: mergeRes.merged, pushed: pushed, flushedQuizzes: flushedCount };
            });
          });
        })
        .catch(function () {
          _cloudSyncInFlight = false;
          return { error: true };
        });
    }).catch(function () {
      _cloudSyncInFlight = false;
      return { error: true };
    });
  }

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('online', function () {
      syncCloudState();
    });
    if (typeof document !== 'undefined' && document.readyState !== 'loading') {
      setTimeout(syncCloudState, 800);
    } else if (typeof document !== 'undefined') {
      document.addEventListener('DOMContentLoaded', function () {
        setTimeout(syncCloudState, 800);
      });
    }
  }

  // ── TAT label injection ────────────────────────────────────────────────
  // Call after DB sync + DOM restore to stamp relative timestamps on status buttons.
  // selector: CSS selector for each question's action container element
  // getTs: fn(el) → ISO timestamp string or undefined
  (function _injectTatStyles() {
    if (typeof document === 'undefined' || !document.head) return;
    var s = document.createElement('style');
    s.textContent = '.tat-lbl{display:inline-block;font-size:10px;font-family:"JetBrains Mono",monospace;color:var(--text3,#8891b8);background:rgba(100,116,139,.1);border-radius:4px;padding:1px 6px;white-space:nowrap;margin-left:6px;vertical-align:middle;letter-spacing:.02em}';
    document.head.appendChild(s);
  })();

  return {
    load: load,
    loadAll: loadAll,
    saveStatus: saveStatus,
    saveFav: saveFav,
    saveNote: saveNote,
    loadStreak: loadStreak,
    saveStreak: saveStreak,
    saveQuizAttempt: saveQuizAttempt,
    loadQuizHistory: loadQuizHistory,
    getWeakTopics: getWeakTopics,
    touchStreakToday: touchStreakToday,
    saveCloudKey: saveCloudKey,
    syncCloudState: syncCloudState,
    mergeRemoteCloudState: mergeRemoteCloudState,
    getCloudBagSnapshot: getCloudBagSnapshot,
    flushOfflineQuizAttempts: flushOfflineQuizAttempts,
    ago: ago
  };
}());
if (typeof window !== 'undefined' && !window.StudySync) window.StudySync = StudySync;
if (typeof module === 'object' && module.exports) module.exports = StudySync;
