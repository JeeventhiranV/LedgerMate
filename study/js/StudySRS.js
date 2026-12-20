/**
 * LedgerMate Study Hub – StudySRS.js
 * ─────────────────────────────────────────────────────────────
 * Spaced Repetition System (SRS) using the SuperMemo-2 (SM-2) Algorithm.
 * Schedules questions for memory retention based on user recall grade (1-4).
 * Exposes: window.StudySRS
 * ─────────────────────────────────────────────────────────────
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'study_srs_cards_v1';
  var HISTORY_KEY = 'study_srs_history_v1';

  function _localDateISO(d) {
    var dt = d ? new Date(d) : new Date();
    var p = function (n) { return String(n).padStart(2, '0'); };
    return dt.getFullYear() + '-' + p(dt.getMonth() + 1) + '-' + p(dt.getDate());
  }

  function _getHistory() {
    try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]') || []; }
    catch (e) { return []; }
  }

  function _appendReviewLog(card, grade) {
    try {
      var hist = _getHistory();
      hist.push({
        id: card.id,
        module: card.module || 'general',
        grade: grade,
        date: _localDateISO(),
        ts: new Date().toISOString()
      });
      if (hist.length > 1000) hist = hist.slice(-1000);
      localStorage.setItem(HISTORY_KEY, JSON.stringify(hist));
      if (window.StudySync && typeof window.StudySync.saveCloudKey === 'function') {
        window.StudySync.saveCloudKey(HISTORY_KEY, hist);
      }
    } catch (e) {}
  }

  function getReviewStats() {
    var hist = _getHistory();
    var cards = getCards();
    var today = _localDateISO();
    var total = hist.length;
    var passed = hist.filter(function (h) { return Number(h.grade) >= 3; }).length;
    var retentionPct = total > 0 ? Math.round((passed / total) * 100) : 100;
    var lapses = hist.filter(function (h) { return Number(h.grade) === 1; }).length;
    var reviewedToday = hist.filter(function (h) { return h.date === today; }).length;
    var forecast7d = 0;
    var d7 = new Date();
    d7.setDate(d7.getDate() + 7);
    var d7Str = _localDateISO(d7);
    cards.forEach(function (c) {
      if (!c.dueDate || (c.dueDate >= today && c.dueDate <= d7Str)) forecast7d++;
    });
    return { totalReviews: total, reviewedToday: reviewedToday, retentionPct: retentionPct, lapses: lapses, totalCards: cards.length, forecast7d: forecast7d };
  }

  /*
   * SuperMemo-2 (SM-2) algorithm:
   * EF' = EF + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))
   * EF min = 1.3
   * Intervals:
   * - rep 1: 1 day
   * - rep 2: 6 days
   * - rep n: I(n-1) * EF
   */
  function calculateNextReview(card, qualityGrade) {
    var ef = card.ef || 2.5;
    var rep = card.repetition || 0;
    var interval = card.interval || 0;

    // Quality: 1=Again (failed), 2=Hard, 3=Good, 4=Easy (mapped to 1-5 scale)
    var q = qualityGrade === 1 ? 1 : qualityGrade === 2 ? 3 : qualityGrade === 3 ? 4 : 5;

    if (q >= 3) {
      if (rep === 0) {
        interval = 1;
      } else if (rep === 1) {
        interval = 6;
      } else {
        interval = Math.round(interval * ef);
      }
      rep++;
    } else {
      rep = 0;
      interval = 1;
    }

    ef = ef + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02));
    if (ef < 1.3) ef = 1.3;

    var nextDate = new Date();
    nextDate.setDate(nextDate.getDate() + interval);

    return {
      id: card.id,
      module: card.module,
      question: card.question,
      answer: card.answer,
      ef: Number(ef.toFixed(2)),
      repetition: rep,
      interval: interval,
      dueDate: _localDateISO(nextDate),
      lastReviewed: new Date().toISOString()
    };
  }

  function getCards() {
    try {
      var saved = localStorage.getItem(STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  }

  function saveCards(cards) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cards));
      if (window.StudySync && typeof window.StudySync.saveCloudKey === 'function') {
        window.StudySync.saveCloudKey(STORAGE_KEY, cards);
      }
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
        window.dispatchEvent(new CustomEvent('lm_srs_updated', { detail: { total: cards.length } }));
      }
    } catch (e) {}
  }

  function getDueCards() {
    var today = _localDateISO();
    var cards = getCards();
    return cards.filter(c => !c.dueDate || c.dueDate <= today);
  }

  function getCombinedDueCount() {
    var srsDue = getDueCards().length;
    var mvDue = 0;
    try {
      if (window.StudyMistakeVault && typeof window.StudyMistakeVault.getStats === 'function') {
        mvDue = Number(window.StudyMistakeVault.getStats().dueCount) || 0;
      }
    } catch (e) {}
    return { srsDue: srsDue, mistakeDue: mvDue, totalDue: srsDue + mvDue };
  }

  // Seed standard flashcards from prep modules if empty
  function seedDefaultFlashcards() {
    var existing = getCards();
    if (existing.length) return existing;

    var initial = [
      { id: 'srs_1', module: 'java', question: 'What is the difference between Comparable and Comparator in Java?', answer: 'Comparable provides a single natural sorting order via compareTo(Object). Comparator provides multiple custom sorting sequences via compare(Object, Object) in a separate class or lambda.', ef: 2.5, repetition: 0, interval: 0, dueDate: _localDateISO() },
      { id: 'srs_2', module: 'dsa', question: 'How do you detect a cycle in a Linked List in O(1) space?', answer: "Use Floyd's Cycle-Finding Algorithm (Fast & Slow Pointers). Slow moves 1 step, Fast moves 2 steps. If they meet, a cycle exists.", ef: 2.5, repetition: 0, interval: 0, dueDate: _localDateISO() },
      { id: 'srs_3', module: 'react', question: 'What is the difference between useMemo and useCallback?', answer: 'useMemo returns a memoized VALUE (result of a function). useCallback returns a memoized CALLBACK FUNCTION instance across re-renders.', ef: 2.5, repetition: 0, interval: 0, dueDate: _localDateISO() },
      { id: 'srs_4', module: 'java', question: 'How does HashMap handle collisions internally in Java 8+?', answer: 'Uses separate chaining with LinkedLists. When bucket size exceeds 8 (TREEIFY_THRESHOLD) and capacity >= 64, the linked list converts into a Red-Black Balanced Binary Search Tree (O(log N) lookup).', ef: 2.5, repetition: 0, interval: 0, dueDate: _localDateISO() },
      { id: 'srs_5', module: 'systemdesign', question: 'Explain CAP theorem in distributed systems.', answer: 'A distributed system can guarantee at most 2 out of 3: Consistency (every read gets latest write), Availability (every request receives a non-error response), and Partition Tolerance (system continues functioning despite network drops).', ef: 2.5, repetition: 0, interval: 0, dueDate: _localDateISO() }
    ];

    saveCards(initial);
    return initial;
  }

  // Update Topbar Flashcards button counter (unified with Mistake Vault due count)
  function updateTopbarBadge() {
    if (typeof document === 'undefined') return;
    var counts = getCombinedDueCount();
    var count = counts.totalDue;
    var srsBtns = document.querySelectorAll('.btn-srs, .study-srs-btn, #srsBtn, [data-srs-badge]');
    srsBtns.forEach(function (btn) {
      var lbl = btn.querySelector('.tool-lbl');
      if (lbl) {
        lbl.textContent = count > 0 ? `Flashcards (${count})` : 'Flashcards';
      } else {
        var badge = btn.querySelector('.srs-due-badge');
        if (count > 0) {
          if (!badge) {
            badge = document.createElement('span');
            badge.className = 'srs-due-badge';
            badge.style.cssText = 'background:#f43f5e;color:#fff;font-size:9px;font-weight:800;padding:1px 5px;border-radius:10px;margin-left:4px;line-height:1.2;';
            btn.appendChild(badge);
          }
          badge.textContent = count;
        } else if (badge) {
          badge.remove();
        }
      }
      if (count > 0) {
        btn.style.boxShadow = '0 0 10px rgba(139,92,246,0.35)';
        btn.title = counts.srsDue + ' SRS flashcards + ' + counts.mistakeDue + ' mistake reviews due';
      } else {
        btn.style.boxShadow = 'none';
      }
    });
  }

  // Add a new flashcard to deck
  function addCard(modKey, question, answer) {
    if (!question || !answer) return false;
    var allCards = getCards();
    var newCard = {
      id: 'srs_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      module: modKey || 'general',
      question: question.trim(),
      answer: answer.trim(),
      ef: 2.5,
      repetition: 0,
      interval: 0,
      dueDate: _localDateISO(),
      createdAt: new Date().toISOString()
    };
    allCards.push(newCard);
    saveCards(allCards);
    updateTopbarBadge();
    if (window.LMToast) window.LMToast.show('Added to Spaced Repetition deck! 🧠', 'success');
    return newCard;
  }

  // Flashcard Review Interactive Modal
  function showSRSModal() {
    var existing = document.getElementById('study-srs-modal');
    if (existing) existing.remove();

    seedDefaultFlashcards();
    var dueCards = getDueCards();
    var currentIdx = 0;
    var isFlipped = false;

    var modal = document.createElement('div');
    modal.id = 'study-srs-modal';
    modal.className = 'modal-overlay show';
    modal.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,.82);z-index:99999;display:flex;align-items:center;justify-content:center;padding:14px;backdrop-filter:blur(8px);font-family:Inter,sans-serif;color:#e8eaf6;';

    function closeModal() {
      window.removeEventListener('keydown', handleKeyDown);
      modal.remove();
      updateTopbarBadge();
    }

    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        closeModal();
      } else if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        if (!isFlipped) {
          isFlipped = true;
          renderCardView();
        }
      } else if (isFlipped && ['1', '2', '3', '4'].includes(e.key)) {
        var grade = parseInt(e.key, 10);
        rateCard(grade);
      }
    }

    window.addEventListener('keydown', handleKeyDown);

    function rateCard(grade) {
      if (!dueCards[currentIdx]) return;
      var card = dueCards[currentIdx];
      var updated = calculateNextReview(card, grade);

      var allCards = getCards();
      var targetIdx = allCards.findIndex(c => c.id === card.id);
      if (targetIdx >= 0) {
        allCards[targetIdx] = updated;
      } else {
        allCards.push(updated);
      }
      saveCards(allCards);
      _appendReviewLog(card, grade);

      currentIdx++;
      isFlipped = false;
      renderCardView();
    }

    function renderCardView() {
      if (!dueCards.length || currentIdx >= dueCards.length) {
        modal.innerHTML = `
          <div style="background:#151922;border:1px solid #262f45;border-radius:18px;max-width:520px;width:100%;padding:34px 22px;text-align:center;box-shadow:0 24px 60px rgba(0,0,0,.75);">
            <div style="font-size:46px;margin-bottom:12px;">🎉</div>
            <h3 style="font-size:18px;font-weight:700;color:#10b981;">All Caught Up!</h3>
            <p style="font-size:12.5px;color:#8896b8;margin:8px 0 22px;line-height:1.55;">You have completed all scheduled flashcards for today. Great job boosting long-term memory retention!</p>
            <button id="study-srs-done-btn" style="padding:10px 24px;background:linear-gradient(135deg,#10b981,#3b82f6);border:none;border-radius:10px;color:#fff;font-weight:700;font-size:13px;cursor:pointer;box-shadow:0 4px 14px rgba(16,185,129,0.3);">Close</button>
          </div>
        `;
        document.getElementById('study-srs-done-btn').onclick = closeModal;
        updateTopbarBadge();
        return;
      }

      var card = dueCards[currentIdx];

      modal.innerHTML = `
        <div style="background:#151922;border:1px solid #262f45;border-radius:18px;max-width:620px;width:100%;max-height:88vh;display:flex;flex-direction:column;box-shadow:0 24px 60px rgba(0,0,0,.75);overflow:hidden;">
          <div style="padding:14px 18px;border-bottom:1px solid #262f45;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <div style="display:flex;align-items:center;gap:8px;">
              <span style="font-size:16px;">🧠</span>
              <span style="font-size:13px;font-weight:700;letter-spacing:-0.2px;">Spaced Flashcards</span>
              <span style="font-size:10px;background:rgba(139,92,246,0.15);color:#a78bfa;border:1px solid rgba(139,92,246,0.3);padding:2px 7px;border-radius:6px;font-weight:700;">${currentIdx + 1} / ${dueCards.length}</span>
              <span style="font-size:9.5px;color:#8896b8;text-transform:uppercase;font-weight:600;letter-spacing:0.5px;">[${card.module || 'General'}]</span>
            </div>
            <button id="study-srs-close" style="background:none;border:none;color:#8896b8;font-size:22px;cursor:pointer;line-height:1;">&times;</button>
          </div>

          <!-- 3D Perspective Flip Scene -->
          <div class="srs-card-3d-scene" style="perspective:1000px;padding:16px 18px;min-height:260px;flex:1;display:flex;align-items:center;justify-content:center;-webkit-overflow-scrolling:touch;">
            <div id="study-srs-card-3d" class="srs-card-3d-inner${isFlipped ? ' is-flipped' : ''}" style="position:relative;width:100%;min-height:220px;cursor:pointer;">
              <!-- Front Face (Question) -->
              <div class="srs-card-front" style="position:absolute;inset:0;backface-visibility:hidden;-webkit-backface-visibility:hidden;background:rgba(255,255,255,0.025);border:1px solid #2d3650;border-radius:14px;padding:22px;display:flex;flex-direction:column;justify-content:center;text-align:center;box-shadow:0 8px 24px rgba(0,0,0,0.4);">
                <div style="font-size:10px;text-transform:uppercase;color:#8896b8;letter-spacing:1px;font-weight:700;margin-bottom:12px;">❓ QUESTION (Tap card or Spacebar to flip)</div>
                <div style="font-size:15px;line-height:1.6;font-weight:600;color:#f1f5f9;">${card.question}</div>
                <div style="margin-top:16px;font-size:11px;color:#4f8ef7;font-weight:500;">Tap anywhere or press Spacebar to reveal answer ➔</div>
              </div>

              <!-- Back Face (Answer) -->
              <div class="srs-card-back" style="position:absolute;inset:0;backface-visibility:hidden;-webkit-backface-visibility:hidden;background:rgba(16,185,129,0.06);border:1px solid rgba(16,185,129,0.35);border-radius:14px;padding:22px;display:flex;flex-direction:column;justify-content:center;text-align:center;transform:rotateY(180deg);-webkit-transform:rotateY(180deg);box-shadow:0 8px 24px rgba(16,185,129,0.15);">
                <div style="font-size:10px;text-transform:uppercase;color:#10b981;letter-spacing:1px;font-weight:700;margin-bottom:12px;">💡 ANSWER & EXPLANATION</div>
                <div style="font-size:14.5px;line-height:1.6;color:#f1f5f9;">${card.answer}</div>
              </div>
            </div>
          </div>

          <div id="study-srs-footer" style="padding:12px 18px;border-top:1px solid #262f45;background:#111420;display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;"></div>
        </div>
      `;

      document.getElementById('study-srs-close').onclick = closeModal;

      function syncFlipAndFooter() {
        var cardNode = document.getElementById('study-srs-card-3d');
        var footerEl = document.getElementById('study-srs-footer');
        if (cardNode) cardNode.classList.toggle('is-flipped', isFlipped);
        if (!footerEl) return;
        footerEl.innerHTML = !isFlipped ? `
          <button id="study-srs-flip-btn" style="width:100%;padding:10px;background:linear-gradient(135deg,#4f8ef7,#8b5cf6);border:none;border-radius:9px;color:#fff;font-weight:700;font-size:13px;cursor:pointer;">🔄 3D Flip Card (Space)</button>
        ` : `
          <button class="study-srs-rate" data-grade="1" style="flex:1;min-width:65px;padding:9px 4px;background:rgba(244,63,94,0.15);border:1px solid rgba(244,63,94,0.4);border-radius:8px;color:#f43f5e;font-weight:700;font-size:11px;cursor:pointer;">1: Again</button>
          <button class="study-srs-rate" data-grade="2" style="flex:1;min-width:65px;padding:9px 4px;background:rgba(245,158,11,0.15);border:1px solid rgba(245,158,11,0.4);border-radius:8px;color:#f59e0b;font-weight:700;font-size:11px;cursor:pointer;">2: Hard</button>
          <button class="study-srs-rate" data-grade="3" style="flex:1;min-width:65px;padding:9px 4px;background:rgba(59,130,246,0.15);border:1px solid rgba(59,130,246,0.4);border-radius:8px;color:#3b82f6;font-weight:700;font-size:11px;cursor:pointer;">3: Good</button>
          <button class="study-srs-rate" data-grade="4" style="flex:1;min-width:65px;padding:9px 4px;background:rgba(16,185,129,0.15);border:1px solid rgba(16,185,129,0.4);border-radius:8px;color:#10b981;font-weight:700;font-size:11px;cursor:pointer;">4: Easy</button>
        `;
        var fBtn = document.getElementById('study-srs-flip-btn');
        if (fBtn) {
          fBtn.onclick = () => {
            isFlipped = true;
            syncFlipAndFooter();
          };
        }
        footerEl.querySelectorAll('.study-srs-rate').forEach(btn => {
          btn.onclick = function () {
            var grade = parseInt(this.dataset.grade, 10);
            rateCard(grade);
          };
        });
      }

      var cardEl = document.getElementById('study-srs-card-3d');
      if (cardEl) {
        cardEl.onclick = () => {
          isFlipped = !isFlipped;
          syncFlipAndFooter();
        };
      }
      syncFlipAndFooter();
    }

    document.body.appendChild(modal);
    renderCardView();
  }

  // Initial badge update on load
  if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', function () {
      seedDefaultFlashcards();
      updateTopbarBadge();
    });
  }
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('lm_mistake_vault_updated', updateTopbarBadge);
    window.addEventListener('lm_study_cloud_synced', updateTopbarBadge);
  }

  window.StudySRS = {
    getDueCards: getDueCards,
    getCombinedDueCount: getCombinedDueCount,
    getReviewStats: getReviewStats,
    getCards: getCards,
    addCard: addCard,
    showModal: showSRSModal,
    seedDefaults: seedDefaultFlashcards,
    updateTopbarBadge: updateTopbarBadge
  };

  console.log('[StudyHub] StudySRS Spaced Repetition module initialized.');
})();
