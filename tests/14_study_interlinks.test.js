/**
 * Test Suite 14: Study Hub End-to-End Interlinks, Cloud State Sync,
 * Offline PDF/Timer/Recall Unification & Prep Page Shared Chrome
 */
const path = require('path');
const fs = require('fs');
const vm = require('vm');
const { TestSuite, setupMockBrowser, assert } = require('./test_helper');

const suite = new TestSuite('14: Study Hub Interlinks & Cloud Sync');
const ROOT = path.resolve(__dirname, '..');

setupMockBrowser();

// Load Study modules cleanly into mock browser global
window.StudySync = require(path.resolve(ROOT, 'study/js/StudySync.js'));
require(path.resolve(ROOT, 'study/js/StudyTimer.js'));
require(path.resolve(ROOT, 'study/js/StudyQuizEngine.js'));
window.StudyMistakeVault = require(path.resolve(ROOT, 'study/js/StudyMistakeVault.js'));
require(path.resolve(ROOT, 'study/js/StudySRS.js'));
window.StudyPlaylists = require(path.resolve(ROOT, 'study/js/StudyPlaylists.js'));
require(path.resolve(ROOT, 'study/js/StudySearchIndex.js'));
require(path.resolve(ROOT, 'study/js/StudyFileViewer.js'));
window.AIInterviewHelper = require(path.resolve(ROOT, 'study/js/AIInterviewHelper.js'));
require(path.resolve(ROOT, 'study/js/pwa-push.js'));
require(path.resolve(ROOT, 'study/js/StudyChrome.js'));

(async () => {
  // ── 1. Strict Syntax Validation for All Study JS Files ────────────────────
  await suite.it('All study/js/*.js files pass strict VM syntax check', () => {
    const studyJsDir = path.join(ROOT, 'study/js');
    const files = fs.readdirSync(studyJsDir).filter(f => f.endsWith('.js'));
    assert(files.length >= 15, `Expected >= 15 study JS files, found ${files.length}`);
    files.forEach(f => {
      const code = fs.readFileSync(path.join(studyJsDir, f), 'utf8');
      new vm.Script(code, { filename: 'study/js/' + f });
    });
  });

  // ── 2. Canonical Module Registries & Local Progress Keys in study/index.html
  await suite.it('study/index.html registries cover lld/dsacode/dsa_hub/ipk and read real localStorage keys', () => {
    const idxHtml = fs.readFileSync(path.join(ROOT, 'study/index.html'), 'utf8');
    ['lld', 'dsacode', 'dsa_hub', 'ipk', 'java', 'react', 'hr'].forEach(mod => {
      assert(idxHtml.includes(`'${mod}':`) || idxHtml.includes(`${mod}:`), `MOD registries missing ${mod}`);
    });
    [
      'java_prep_done_v1',
      'sd_done',
      'dsa_codebase_status_v1',
      'dsa_prep_done_v1',
      'react_prep_done_v1',
      'hr_questions_done_v1',
      'ipk_completed_v1'
    ].forEach(lsKey => {
      assert(idxHtml.includes(lsKey), `getLocalProgressData() missing real key ${lsKey}`);
    });
    assert(idxHtml.includes('s.dsacode'), 'DSA Master achievement must count dsacode/lld instead of dead s.dsa only');
    assert(idxHtml.includes('window.StudySpotlight && typeof window.StudySpotlight.open'), 'Ctrl+K handler should yield to StudySpotlight');
  });

  // ── 3. StudyQuizEngine: Topic Aliasing & IPK Bank ─────────────────────────
  await suite.it('StudyQuizEngine supports ipk bank and normalizes dsacode/dsa_hub aliases', () => {
    assert(window.StudyQuiz, 'window.StudyQuiz must be defined');
    assert(Array.isArray(window.StudyQuiz.QUESTION_BANK.ipk) && window.StudyQuiz.QUESTION_BANK.ipk.length >= 3, 'ipk question bank missing');
    assert.strictEqual(window.StudyQuiz.normalizeTopic('dsacode'), 'dsa');
    assert.strictEqual(window.StudyQuiz.normalizeTopic('dsa_hub'), 'dsa');
    assert.strictEqual(window.StudyQuiz.normalizeTopic('pdfs'), 'ipk');
  });

  // ── 4. StudySync Cloud State Bag Merge & Workspace Preservation ───────────
  await suite.it('StudySync.mergeRemoteCloudState merges local & remote SRS/Playlists/Interviews without data loss', () => {
    localStorage.setItem('study_srs_cards_v1', JSON.stringify([
      { id: 'c_local', module: 'java', question: 'Local Q', answer: 'Local A', updatedAt: '2026-01-02T00:00:00Z' }
    ]));
    localStorage.setItem('sr_favorites_v1', JSON.stringify(['java']));

    const res = window.StudySync.mergeRemoteCloudState({
      _updatedAt: '2026-01-03T00:00:00Z',
      keys: {
        study_srs_cards_v1: {
          value: [
            { id: 'c_remote', module: 'lld', question: 'Remote Q', answer: 'Remote A', updatedAt: '2026-01-03T00:00:00Z' }
          ],
          updatedAt: '2026-01-03T00:00:00Z'
        },
        sr_favorites_v1: {
          value: ['react'],
          updatedAt: '2026-01-03T00:00:00Z'
        },
        study_interviews_v1: {
          value: [{ id: 'iv_1', name: 'Acme', date: '2099-01-10', round: 'System Design' }],
          updatedAt: '2026-01-03T00:00:00Z'
        }
      }
    });

    assert(res.merged === true, 'mergeRemoteCloudState should merge');
    const mergedCards = JSON.parse(localStorage.getItem('study_srs_cards_v1'));
    assert(mergedCards.some(c => c.id === 'c_local') && mergedCards.some(c => c.id === 'c_remote'), 'Both local and remote SRS cards preserved');
    const favs = JSON.parse(localStorage.getItem('sr_favorites_v1'));
    assert(favs.includes('java') && favs.includes('react'), 'Favorites union preserved');
    const ints = JSON.parse(localStorage.getItem('study_interviews_v1'));
    assert.strictEqual(ints.length, 1);

    const snap = window.StudySync.getCloudBagSnapshot();
    assert(snap && snap.keys && snap.keys.study_srs_cards_v1, 'getCloudBagSnapshot must include SRS cards');

    const wsSrc = fs.readFileSync(path.join(ROOT, 'study/js/StudyCustomWorkspace.js'), 'utf8');
    assert(wsSrc.includes('nextOrder.study_cloud_state = cloudState'), 'StudyCustomWorkspace must preserve study_cloud_state in widget_order');
  });

  // ── 5. Timer ↔ Streak ↔ Session Unification ──────────────────────────────
  await suite.it('StudyTimer.recordExternalSession logs today totals and updates study_last_completed_date', () => {
    localStorage.removeItem('study_timer_daily_totals_v1');
    localStorage.removeItem('study_last_completed_date');
    window.StudyTimer.recordExternalSession({ topic: 'Graphs BFS', durationSeconds: 900, source: 'pomodoro' });
    assert(window.StudyTimer.getTodaySeconds() >= 900, 'Today total seconds must include recorded Pomodoro session');
    const lastDate = localStorage.getItem('study_last_completed_date');
    assert(/^\d{4}-\d{2}-\d{2}$/.test(lastDate || ''), 'study_last_completed_date must be updated to YYYY-MM-DD');
  });

  // ── 6. Recall Unification: Mistake Vault -> SRS & Combined Due Count ──────
  await suite.it('StudyMistakeVault.promoteToSRS promotes mistakes and StudySRS.getCombinedDueCount sums both', () => {
    localStorage.setItem('study_srs_cards_v1', JSON.stringify([
      { id: 's1', module: 'java', question: 'Q1', answer: 'A1', dueDate: '2020-01-01' }
    ]));
    localStorage.setItem('study_mistake_vault_v1', '[]');
    const logged = window.StudyMistakeVault.logMistake('lld', { q: 'CAP vs PACELC?', options: ['A', 'B'] }, 0, 1, 'PACELC adds latency trade-off');
    assert(logged && logged.id, 'Mistake entry should be created');

    const beforePromote = window.StudySRS.getCombinedDueCount();
    assert.strictEqual(beforePromote.srsDue, 1);
    assert.strictEqual(beforePromote.mistakeDue, 1);
    assert.strictEqual(beforePromote.totalDue, 2);

    const ok = window.StudyMistakeVault.promoteToSRS(logged.id);
    assert.strictEqual(ok, true, 'promoteToSRS should succeed');
    const afterPromote = window.StudySRS.getCards();
    assert(afterPromote.some(c => c.question === 'CAP vs PACELC?'), 'Promoted card must appear in SRS deck');
  });

  // ── 7. Offline PDF.js Vendor Priority & SearchIndex Dynamic Rebuild ────────
  await suite.it('StudyFileViewer prioritizes vendored pdf.min.js and StudySearchIndex indexes Workspace & SRS items', () => {
    const sfvSrc = fs.readFileSync(path.join(ROOT, 'study/js/StudyFileViewer.js'), 'utf8');
    assert(sfvSrc.includes("vendorBase + 'pdf.min.js'"), 'StudyFileViewer must prioritize vendored pdf.min.js');
    assert(sfvSrc.includes('addSrsCardFromCurrent'), 'StudyFileViewer must expose inline + SRS Card action');

    localStorage.setItem('study_custom_workspace_v1', JSON.stringify({
      domains: [{ id: 'dom_go', title: 'Golang Concurrency', description: 'Channels & Goroutines' }],
      categories: [{ id: 'cat_go', domain_id: 'dom_go', title: 'Core' }],
      topics: [{ id: 'top_chan', category_id: 'cat_go', title: 'Buffered Channels Select', difficulty: 'Intermediate', status: 'inprogress' }],
      materials: [{ id: 'mat_1', topic_id: 'top_chan', title: 'Select Pattern Notes', material_type: 'note', tags: ['golang'] }]
    }));
    const rebuilt = window.StudySearchIndex.rebuildIndex();
    assert(rebuilt.some(it => it.id === 'ws-dom-dom_go'), 'SearchIndex must index custom workspace domains');
    assert(rebuilt.some(it => it.id === 'ws-top-top_chan'), 'SearchIndex must index custom workspace topics');
    assert(rebuilt.some(it => it.title === 'CAP vs PACELC?'), 'SearchIndex must index SRS flashcards');
  });

  // ── 8. Shared StudyChrome Adoption, Service Worker & Notification Bridge ─
  await suite.it('All prep pages & topic.html include StudyChrome.js and Service Worker caches it', () => {
    const prepPages = fs.readdirSync(path.join(ROOT, 'study/prep')).filter(f => f.endsWith('.html'));
    assert.strictEqual(prepPages.length, 10, 'Expected 10 prep HTML pages');
    prepPages.forEach(page => {
      const html = fs.readFileSync(path.join(ROOT, 'study/prep', page), 'utf8');
      assert(html.includes('StudyChrome.js'), `${page} must include StudyChrome.js`);
    });
    const topicHtml = fs.readFileSync(path.join(ROOT, 'study/topic.html'), 'utf8');
    assert(topicHtml.includes('StudyChrome.js'), 'study/topic.html must include StudyChrome.js');

    const dsaHubHtml = fs.readFileSync(path.join(ROOT, 'study/prep/DSA-Prep-Hub.html'), 'utf8');
    assert(dsaHubHtml.includes("saveStatus('dsa_hub'"), 'DSA-Prep-Hub must sync completion to StudySync');

    const swSrc = fs.readFileSync(path.join(ROOT, 'service-worker.js'), 'utf8');
    assert(swSrc.includes("'./study/js/StudyChrome.js'"), 'service-worker.js must cache ./study/js/StudyChrome.js');

    // Notification snapshot bridge
    const tomorrow = new Date(Date.now() + 86400000).toISOString().split('T')[0];
    localStorage.setItem('study_interviews_v1', JSON.stringify([{ id: 'iv_t', name: 'Stripe', date: tomorrow, round: 'Architecture' }]));
    const snap = window.LMPush.publishSnapshot();
    assert(snap && snap.upcomingInterviews.length === 1, 'LMPush.publishSnapshot must record upcoming interviews');
    const storedSnap = JSON.parse(localStorage.getItem('lm_study_push_snapshot'));
    assert(storedSnap && storedSnap.totalDue >= 2, 'lm_study_push_snapshot must persist due counts for Notifications.js');

    const notifSrc = fs.readFileSync(path.join(ROOT, 'src/scripts/Common/Notifications.js'), 'utf8');
    assert(notifSrc.includes('lm_study_push_snapshot'), 'Notifications.js must bridge lm_study_push_snapshot');

    // SRS Review Analytics & Keypoint Interview Evaluation
    assert(typeof window.StudySRS.getReviewStats === 'function', 'StudySRS must expose getReviewStats()');
    const srsStats = window.StudySRS.getReviewStats();
    assert(typeof srsStats.retentionPct === 'number' && typeof srsStats.forecast7d === 'number', 'SRS analytics must track retentionPct & 7-day forecast');

    const syncSrc = fs.readFileSync(path.join(ROOT, 'study/js/StudySync.js'), 'utf8');
    assert(syncSrc.includes('study_srs_history_v1') && syncSrc.includes('study_ai_interview_history_v1') && syncSrc.includes('study_streak_freezes_v1'), 'StudySync CLOUD_KEYS must sync SRS history, AI interview history, and streak freeze tokens');

    const aiEval = window.AIInterviewHelper.evaluateResponseOffline(
      'How does Apache Kafka guarantee message ordering across distributed consumers?',
      'Kafka ensures ordering within partitions using a partition key and a single consumer per partition in a consumer group with offset tracking and clean rebalancing. As a result we achieved 99.9% ordering.',
      45
    );
    assert(Array.isArray(aiEval.coveredConcepts) && aiEval.coveredConcepts.length >= 3, 'AIInterviewHelper must evaluate technical idealKeypoints');
  });

  suite.summary();
})();
