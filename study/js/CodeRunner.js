/**
 * LedgerMate Study Hub – CodeRunner.js
 * ─────────────────────────────────────────────────────────────
 * In-Browser Interactive DSA Code Execution Sandbox & Playground
 * Runs JavaScript DSA test cases, captures console output, and measures execution time.
 * Exposes: window.StudyCodeRunner
 * ─────────────────────────────────────────────────────────────
 */
(function () {
  'use strict';

  var SAMPLE_PROBLEMS = [
    {
      title: 'Two Sum',
      difficulty: 'Easy',
      desc: 'Given an array of integers nums and an integer target, return indices of the two numbers such that they add up to target.',
      starterCode: `/**
 * @param {number[]} nums
 * @param {number} target
 * @return {number[]}
 */
function twoSum(nums, target) {
  const map = new Map();
  for (let i = 0; i < nums.length; i++) {
    const complement = target - nums[i];
    if (map.has(complement)) {
      return [map.get(complement), i];
    }
    map.set(nums[i], i);
  }
  return [];
}

// Test assertions
console.log("Test 1 [2,7,11,15], target=9 ->", JSON.stringify(twoSum([2,7,11,15], 9)));
console.log("Test 2 [3,2,4], target=6 ->", JSON.stringify(twoSum([3,2,4], 6)));
`
    },
    {
      title: 'Valid Parentheses',
      difficulty: 'Easy',
      desc: 'Given a string s containing just the characters "(", ")", "{", "}", "[" and "]", determine if the input string is valid.',
      starterCode: `/**
 * @param {string} s
 * @return {boolean}
 */
function isValid(s) {
  const stack = [];
  const map = { ')': '(', '}': '{', ']': '[' };
  for (const ch of s) {
    if (ch === '(' || ch === '{' || ch === '[') {
      stack.push(ch);
    } else {
      if (stack.pop() !== map[ch]) return false;
    }
  }
  return stack.length === 0;
}

console.log("Test '()[]{}' ->", isValid("()[]{}"));
console.log("Test '(]' ->", isValid("(]"));
`
    },
    {
      title: 'Reverse Linked List',
      difficulty: 'Easy',
      desc: 'Given the head of a singly linked list, reverse the list, and return the reversed list.',
      starterCode: `class ListNode {
  constructor(val = 0, next = null) {
    this.val = val;
    this.next = next;
  }
}

function reverseList(head) {
  let prev = null;
  let curr = head;
  while (curr) {
    let next = curr.next;
    curr.next = prev;
    prev = curr;
    curr = next;
  }
  return prev;
}

// Helper: [1 -> 2 -> 3]
const list = new ListNode(1, new ListNode(2, new ListNode(3)));
const rev = reverseList(list);
console.log("Reversed head val:", rev.val, "next:", rev.next.val);
`
    }
  ];

  function _escCr(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function showRunnerModal(problemIdx = 0) {
    var existing = document.getElementById('study-code-runner-modal');
    if (existing) existing.remove();

    var currentProblem = SAMPLE_PROBLEMS[problemIdx] || SAMPLE_PROBLEMS[0];

    var modal = document.createElement('div');
    modal.id = 'study-code-runner-modal';
    modal.className = 'modal-overlay show';
    modal.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,.85);z-index:99999;display:flex;align-items:center;justify-content:center;padding:12px;backdrop-filter:blur(6px);font-family:Inter,sans-serif;color:#e8eaf6;';

    modal.innerHTML = `
      <style>
        .study-cr-split {
          display: grid;
          grid-template-columns: 1.2fr 1fr;
          flex: 1;
          overflow: hidden;
        }
        @media (max-width: 768px) {
          .study-cr-split {
            grid-template-columns: 1fr !important;
            grid-template-rows: 1.2fr 1fr !important;
          }
        }
      </style>
      <div style="background:#151922;border:1px solid #262f45;border-radius:18px;max-width:920px;width:100%;height:88vh;max-height:800px;display:flex;flex-direction:column;box-shadow:0 24px 60px rgba(0,0,0,.8);overflow:hidden;">
        <!-- Header -->
        <div style="padding:12px 18px;border-bottom:1px solid #262f45;display:flex;justify-content:space-between;align-items:center;background:#111420;flex-wrap:wrap;gap:8px;">
          <div style="display:flex;align-items:center;gap:10px;">
            <span style="font-size:18px;">💻</span>
            <select id="study-cr-prob-select" style="background:#1a2030;border:1px solid #2d3650;color:#e8eaf6;border-radius:6px;padding:5px 10px;font-size:12px;font-weight:600;max-width:240px;">
              ${SAMPLE_PROBLEMS.map((p, i) => `<option value="${i}" ${i === problemIdx ? 'selected' : ''}>${_escCr(p.title)} (${_escCr(p.difficulty)})</option>`).join('')}
            </select>
          </div>
          <button id="study-cr-close" aria-label="Close code runner" style="background:none;border:none;color:#8896b8;font-size:22px;cursor:pointer;">&times;</button>
        </div>

        <!-- Problem Description Bar -->
        <div style="padding:8px 18px;background:rgba(255,255,255,0.02);border-bottom:1px solid #262f45;font-size:11px;color:#8896b8;line-height:1.4;">
          <strong style="color:#e8eaf6;">Problem:</strong> ${_escCr(currentProblem.desc)}
        </div>

        <!-- Editor & Console Split Body (Responsive) -->
        <div class="study-cr-split">
          <!-- Editor Pane -->
          <div style="display:flex;flex-direction:column;border-right:1px solid #262f45;background:#0d111a;min-height:160px;">
            <div style="padding:6px 14px;border-bottom:1px solid #262f45;font-size:11px;color:#8896b8;display:flex;justify-content:space-between;align-items:center;">
              <span>${_escCr((currentProblem.language || 'JavaScript').toUpperCase())} Sandbox</span>
              <button id="study-cr-reset" style="background:none;border:none;color:#4f8ef7;font-size:11px;cursor:pointer;">Reset Code</button>
            </div>
            <textarea id="study-cr-editor" style="flex:1;background:transparent;border:none;color:#e8eaf6;padding:12px;font-family:'JetBrains Mono',monospace;font-size:12px;line-height:1.5;outline:none;resize:none;tab-size:2;">${_escCr(currentProblem.starterCode)}</textarea>
          </div>

          <!-- Console & Output Pane -->
          <div style="display:flex;flex-direction:column;background:#0a0c12;min-height:140px;">
            <div style="padding:6px 14px;border-bottom:1px solid #262f45;font-size:11px;color:#8896b8;display:flex;justify-content:space-between;align-items:center;">
              <span>Execution Output</span>
              <span id="study-cr-time" style="color:#10b981;font-weight:600;"></span>
            </div>
            <div id="study-cr-output" style="flex:1;padding:12px;overflow-y:auto;font-family:'JetBrains Mono',monospace;font-size:12px;color:#a0aec0;white-space:pre-wrap;line-height:1.5;-webkit-overflow-scrolling:touch;">Click "Run Code" to execute.</div>
          </div>
        </div>

        <!-- Footer Actions -->
        <div style="padding:12px 20px;border-top:1px solid #262f45;background:#111420;display:flex;justify-content:space-between;align-items:center;">
          <div style="font-size:11px;color:#8896b8;">Executes in a secure isolated in-browser context.</div>
          <button id="study-cr-run" style="padding:9px 24px;background:linear-gradient(135deg,#10b981,#3b82f6);border:none;border-radius:8px;color:#fff;font-weight:700;font-size:13px;cursor:pointer;display:flex;align-items:center;gap:6px;box-shadow:0 4px 14px rgba(16,185,129,0.3);">
            <span>▶</span> Run Code
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    var _activeWorker = null;
    function _cleanupWorker() {
      if (_activeWorker) {
        try { _activeWorker.terminate(); } catch (_) {}
        _activeWorker = null;
      }
    }

    var closeBtn = document.getElementById('study-cr-close');
    if (closeBtn) closeBtn.onclick = () => { _cleanupWorker(); modal.remove(); };

    var editor = document.getElementById('study-cr-editor');
    var output = document.getElementById('study-cr-output');
    var timeEl = document.getElementById('study-cr-time');
    var probSelect = document.getElementById('study-cr-prob-select');

    if (probSelect) {
      probSelect.onchange = function () {
        var idx = parseInt(this.value, 10);
        showRunnerModal(idx);
      };
    }

    var resetBtn = document.getElementById('study-cr-reset');
    if (resetBtn) {
      resetBtn.onclick = function () {
        if (editor) editor.value = currentProblem.starterCode;
        if (output) output.textContent = 'Code reset to starter template.';
      };
    }

    // Code execution runner
    var runBtn = document.getElementById('study-cr-run');
    if (runBtn) {
      runBtn.onclick = function () {
      var code = editor.value;
      output.innerHTML = '';
      timeEl.textContent = '';

      if (currentProblem.language && currentProblem.language !== 'javascript' && currentProblem.language !== 'js') {
        timeEl.textContent = `ℹ️ ${_escCr(currentProblem.language.toUpperCase())}`;
        output.innerHTML = `<div style="color:#38bdf8;margin-bottom:8px;"><strong>ℹ️ ${_escCr(currentProblem.language.toUpperCase())} Code Snippet</strong></div><div style="color:#8a93b5;margin-bottom:8px;">Browser executes JavaScript inside an isolated Web Worker. Inspect logic or test with JavaScript code.</div><div style="color:#10b981;">Lines: ${code.split('\n').length} | Characters: ${code.length}</div>`;
        return;
      }

      if (typeof Worker === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
        output.innerHTML = '<div style="color:#f43f5e;">⚠️ Isolated Web Worker execution is unavailable in this environment.</div>';
        return;
      }

      _cleanupWorker();
      var workerSrc = [
        '"use strict";',
        'try { self.fetch = undefined; self.XMLHttpRequest = undefined; self.WebSocket = undefined; self.EventSource = undefined; self.importScripts = undefined; } catch(_) {}',
        'self.onmessage = function(ev) {',
        '  var logs = [];',
        '  var fmt = function(a) {',
        '    if (typeof a === "object" && a !== null) { try { return JSON.stringify(a, null, 2); } catch(_) { return String(a); } }',
        '    return String(a);',
        '  };',
        '  var safeConsole = {',
        '    log: function() { logs.push(Array.prototype.slice.call(arguments).map(fmt).join(" ")); },',
        '    info: function() { logs.push(Array.prototype.slice.call(arguments).map(fmt).join(" ")); },',
        '    error: function() { logs.push("❌ " + Array.prototype.slice.call(arguments).map(fmt).join(" ")); },',
        '    warn: function() { logs.push("⚠️ " + Array.prototype.slice.call(arguments).map(fmt).join(" ")); }',
        '  };',
        '  var t0 = performance.now();',
        '  try {',
        '    var fn = new Function("console", "window", "document", "localStorage", "sessionStorage", "indexedDB", String(ev.data || ""));',
        '    fn(safeConsole, undefined, undefined, undefined, undefined, undefined);',
        '    self.postMessage({ ok: true, logs: logs, elapsed: (performance.now() - t0).toFixed(2) });',
        '  } catch (err) {',
        '    self.postMessage({ ok: false, error: (err && (err.stack || err.message)) || String(err), elapsed: (performance.now() - t0).toFixed(2) });',
        '  }',
        '};'
      ].join('\n');

      var blobUrl = URL.createObjectURL(new Blob([workerSrc], { type: 'application/javascript' }));
      var worker = new Worker(blobUrl);
      _activeWorker = worker;
      URL.revokeObjectURL(blobUrl);

      output.innerHTML = '<div style="color:#38bdf8;">⏳ Executing in isolated sandbox…</div>';
      var timeoutId = setTimeout(function () {
        if (_activeWorker === worker) {
          _cleanupWorker();
          timeEl.textContent = '⏱️ Timeout (3.0s)';
          output.innerHTML = '<div style="color:#f43f5e;font-weight:600;">Execution aborted: exceeded 3000ms limit (possible infinite loop).</div>';
        }
      }, 3000);

      worker.onmessage = function (ev) {
        clearTimeout(timeoutId);
        if (_activeWorker === worker) _cleanupWorker();
        var d = ev.data || {};
        if (d.ok) {
          timeEl.textContent = `⚡ ${d.elapsed} ms`;
          var logs = Array.isArray(d.logs) ? d.logs : [];
          if (logs.length) {
            output.innerHTML = logs.map(l => `<div style="margin-bottom:4px;color:${String(l).startsWith('❌') ? '#f43f5e' : '#10b981'}">${_escCr(l)}</div>`).join('');
          } else {
            output.innerHTML = '<div style="color:#10b981;">✅ Code executed successfully in sandbox (no console output produced).</div>';
          }
        } else {
          timeEl.textContent = `❌ ${d.elapsed} ms`;
          output.innerHTML = `<div style="color:#f43f5e;font-weight:600;">Runtime Error:</div><div style="color:#f43f5e;">${_escCr(d.error)}</div>`;
        }
      };

      worker.onerror = function (errEv) {
        clearTimeout(timeoutId);
        if (_activeWorker === worker) _cleanupWorker();
        timeEl.textContent = '❌ Syntax/Sandbox Error';
        output.innerHTML = `<div style="color:#f43f5e;font-weight:600;">Runtime Error:</div><div style="color:#f43f5e;">${_escCr(errEv.message || 'Execution error')}</div>`;
      };

      worker.postMessage(code);
    };
  }
}

  function openWithCode(opts) {
    if (!opts) return showRunnerModal(0);
    var title = opts.title || 'Code Playground Snippet';
    var code = opts.code || '';
    var language = (opts.language || 'javascript').toLowerCase();
    var desc = opts.desc || (language === 'javascript' ? 'JavaScript interactive execution sandbox' : `Code snippet (${language.toUpperCase()})`);

    var existingIdx = SAMPLE_PROBLEMS.findIndex(function (p) { return p.title === title; });
    var customProblem = {
      title: title,
      difficulty: opts.difficulty || (language === 'javascript' ? 'Playground' : language.toUpperCase()),
      desc: desc,
      starterCode: code,
      language: language
    };

    if (existingIdx >= 0) {
      SAMPLE_PROBLEMS[existingIdx] = customProblem;
      showRunnerModal(existingIdx);
    } else {
      SAMPLE_PROBLEMS.unshift(customProblem);
      showRunnerModal(0);
    }
  }

  window.StudyCodeRunner = {
    showModal: showRunnerModal,
    openWithCode: openWithCode,
    getProblems: () => SAMPLE_PROBLEMS
  };

  console.log('[StudyHub] CodeRunner module initialized.');
})();
