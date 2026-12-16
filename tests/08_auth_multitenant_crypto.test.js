/**
 * Test Suite 08: Authentication, Multi-Tenant Profile Isolation & MasterCrypto E2EE
 * Validates MasterCrypto (PBKDF2/AES-GCM), StorePatch Profile Isolation, and Unassigned Record Claiming.
 */
const path = require('path');
const nodeCrypto = require('crypto');
const { TestSuite, setupMockBrowser, assert } = require('./test_helper');

const suite = new TestSuite('08: Authentication, Multi-Tenant Profile Isolation & MasterCrypto E2EE');
const ROOT = path.resolve(__dirname, '..');

// Setup mock browser environment
setupMockBrowser();

// Ensure Web Crypto API is available in Node
if (!global.crypto || !global.crypto.subtle) {
  global.crypto = nodeCrypto.webcrypto;
}
if (typeof global.btoa === 'undefined') {
  global.btoa = (str) => Buffer.from(str, 'binary').toString('base64');
}
if (typeof global.atob === 'undefined') {
  global.atob = (b64) => Buffer.from(b64, 'base64').toString('binary');
}

// Mock LM_Auth
let currentProfileId = 'user_alice_123';
window.LM_Auth = {
  getCurrentUserId: () => currentProfileId,
  getCurrentUser: () => ({ id: currentProfileId, email: 'alice@example.com' }),
  isAdmin: () => false
};

// Load modules
require(path.resolve(ROOT, 'src/scripts/Core/CurrencyFormatter.js'));
require(path.resolve(ROOT, 'src/scripts/Core/DateUtils.js'));
require(path.resolve(ROOT, 'src/scripts/Auth/MasterCrypto.js'));
require(path.resolve(ROOT, 'src/scripts/Auth/StorePatch.js'));

(async () => {
  // ── MasterCrypto E2EE Zero-Knowledge Encryption Tests ──────────────────
  await suite.it('MasterCrypto: derives AES-256-GCM key and performs E2EE encrypt/decrypt round-trip', async () => {
    assert(window.LM_MasterCrypto, 'LM_MasterCrypto must be exported');

    // 1. Initialize vault with user master passphrase
    const passphrase = 'UltraSecurePin9876!';
    const initRes = await window.LM_MasterCrypto.initMasterKey(passphrase);
    assert(initRes && initRes.salt, 'Should return salt during initialization');
    assert.strictEqual(window.LM_MasterCrypto.isUnlocked(), true);

    // 2. Encrypt sensitive financial note
    const sensitiveSecret = 'Bank Account ATM PIN: 4829, Locker Key: SafeBox-04';
    const encryptedPkg = await window.LM_MasterCrypto.encryptText(sensitiveSecret);

    assert(encryptedPkg && encryptedPkg._e2ee === true, 'Package must have _e2ee flag');
    assert(encryptedPkg.iv, 'Encrypted package must contain IV');
    assert(encryptedPkg.data, 'Encrypted package must contain ciphertext');
    assert(!encryptedPkg.data.includes('4829'), 'Plaintext must not be visible in ciphertext');

    // 3. Decrypt ciphertext back to plaintext
    const decrypted = await window.LM_MasterCrypto.decryptText(encryptedPkg);
    assert.strictEqual(decrypted, sensitiveSecret, 'Decrypted text must match original plaintext');
  });

  await suite.it('MasterCrypto: lockVault locks encryption and prevents unauthorized decryption', async () => {
    const sensitiveSecret = 'Secret Password XYZ';
    const encryptedPkg = await window.LM_MasterCrypto.encryptText(sensitiveSecret);

    // Lock vault
    window.LM_MasterCrypto.lockVault();
    assert.strictEqual(window.LM_MasterCrypto.isUnlocked(), false);

    const lockedResult = await window.LM_MasterCrypto.decryptText(encryptedPkg);
    assert.strictEqual(lockedResult, '[Locked Vault Record]');

    // Re-unlock with same passphrase & salt
    await window.LM_MasterCrypto.initMasterKey('UltraSecurePin9876!', window.LM_MasterCrypto.getSalt());
    const unlockedAgain = await window.LM_MasterCrypto.decryptText(encryptedPkg);
    assert.strictEqual(unlockedAgain, sensitiveSecret);
  });

  // ── StorePatch Scoped LocalStorage & Profile Isolation Tests ────────────
  await suite.it('StorePatch: isolates localStorage keys per active user profile', () => {
    assert(typeof window.LM_lsSet === 'function');
    assert(typeof window.LM_lsGet === 'function');

    // Alice stores a private setting
    currentProfileId = 'user_alice_123';
    window.LM_lsSet('dashboard_theme', 'theme-emerald');
    assert.strictEqual(window.LM_lsGet('dashboard_theme'), 'theme-emerald');

    // Bob logs in
    currentProfileId = 'user_bob_456';
    assert.strictEqual(window.LM_lsGet('dashboard_theme'), null, "Bob must not see Alice's scoped setting");

    // Bob sets his own setting
    window.LM_lsSet('dashboard_theme', 'theme-midnight');
    assert.strictEqual(window.LM_lsGet('dashboard_theme'), 'theme-midnight');

    // Switch back to Alice
    currentProfileId = 'user_alice_123';
    assert.strictEqual(window.LM_lsGet('dashboard_theme'), 'theme-emerald');
  });

  await suite.it('StorePatch: ensures all 24+ core stores are registered in isolation set', () => {
    // Read StorePatch code to verify registered stores
    const fs = require('fs');
    const storePatchCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Auth/StorePatch.js'), 'utf8');

    const criticalStores = [
      'transactions', 'budgets', 'loans', 'credit_cards',
      'vehicles', 'businesses', 'business_transactions',
      'stock_holdings', 'category_rules_store', 'bill_splits_store'
    ];

    criticalStores.forEach(s => {
      assert(storePatchCode.includes(`'${s}'`), `Store ${s} must be in USER_DATA_STORES`);
    });
  });

  await suite.it('LedgerDB + StorePatch: exposes get() and refreshes updatedAt on local edits while preserving during import', async () => {
    require(path.resolve(ROOT, 'src/scripts/Core/LedgerDB.js'));
    assert.strictEqual(typeof window.get, 'function', 'window.get must be exported by LedgerDB');
    assert.strictEqual(typeof window.LM_LedgerDB.get, 'function', 'LM_LedgerDB.get must exist');

    const stored = [];
    const pendingMarked = [];
    let importingFlag = false;
    window.getAll = async () => stored;
    window.put = async (storeName, obj) => { stored.push(obj); return obj.id; };
    window.del = async () => {};
    window._LM_StorePatchActive = false;
    window.LM_CloudSync = {
      isImporting: () => importingFlag,
      markStorePending: (s) => pendingMarked.push(s),
      removeTombstone: () => {}
    };
    window.LM_applyStorePatch();

    const oldTs = '2026-01-01T00:00:00.000Z';
    await window.put('transactions', { id: 'tx_1', amount: 100, updatedAt: oldTs });
    assert.notStrictEqual(stored[0].updatedAt, oldTs, 'Local edit must refresh stale updatedAt for LWW merge');
    assert(pendingMarked.includes('transactions'), 'Local edit must persist pending store even before upload');

    importingFlag = true;
    await window.put('transactions', { id: 'tx_2', amount: 200, updatedAt: oldTs });
    assert.strictEqual(stored[1].updatedAt, oldTs, 'Cloud import must preserve incoming updatedAt');
  });

  await suite.it('MasterCrypto: fails closed when locked and handles >75KB payloads without stack overflow', async () => {
    window.LM_MasterCrypto.lockVault();
    let threwLocked = false;
    try {
      await window.LM_MasterCrypto.encryptText('secret-should-not-leak');
    } catch (e) {
      threwLocked = true;
    }
    assert.strictEqual(threwLocked, true, 'encryptText must throw instead of returning plaintext when locked');

    await window.LM_MasterCrypto.initMasterKey('LargePayloadPass#2026');
    const largeText = 'LedgerMate_Record_0123456789_'.repeat(3000); // ~87 KB
    const pkg = await window.LM_MasterCrypto.encryptText(largeText);
    assert(pkg && pkg._e2ee === true, 'Large payload should encrypt');
    const back = await window.LM_MasterCrypto.decryptText(pkg);
    assert.strictEqual(back, largeText, 'Large payload decrypt round-trip must match');
  });

  await suite.it('LedgerDB: LM_resetDB clears cached openPromise and put/getAll reconnect cleanly', async () => {
    let openCalls = 0;
    const storeData = new Map();
    const fakeConn = {
      close: () => {},
      transaction: () => ({
        objectStore: () => ({
          put: (obj) => {
            const req = {};
            setTimeout(() => { storeData.set(obj.id || obj.key, obj); req.onsuccess && req.onsuccess(); }, 0);
            return req;
          },
          getAll: () => {
            const req = { result: Array.from(storeData.values()) };
            setTimeout(() => { req.onsuccess && req.onsuccess(); }, 0);
            return req;
          }
        }),
        set oncomplete(fn) { setTimeout(fn, 2); }
      })
    };
    const prevIndexedDB = global.indexedDB;
    global.indexedDB = {
      open: () => {
        openCalls++;
        const req = {};
        setTimeout(() => { req.onsuccess && req.onsuccess({ target: { result: fakeConn } }); }, 0);
        return req;
      }
    };
    try {
      await window.LM_LedgerDB.openDB();
      window.LM_LedgerDB.resetDB();
      // Calling put directly after resetDB must transparently re-open without throwing
      await window.LM_LedgerDB.put('dropdowns', { id: 'main', accounts: ['Bank'] });
      assert.strictEqual(openCalls, 2, 'resetDB must clear _openPromise so put() triggers a fresh openDB()');
      const items = await window.LM_LedgerDB.getAll('dropdowns');
      assert.strictEqual(items.length, 1, 'Item persisted across reconnect');
    } finally {
      global.indexedDB = prevIndexedDB;
      window.LM_LedgerDB.resetDB();
    }
  });

  await suite.it('AuthManager: disables inactivity auto-logout on Mobile/APK and preserves local session on offline SIGNED_OUT', () => {
    const fs = require('fs');
    const authCode = fs.readFileSync(path.resolve(ROOT, 'src/scripts/Auth/AuthManager.js'), 'utf8');
    assert(authCode.includes('_isMobileOrApk') && authCode.includes('if (_isMobileOrApk()) return null;'), 'AuthManager must suppress inactivity logout on mobile/APK');
    assert(authCode.includes('if (_isLoggingOut && isLoggedIn()) logout();'), 'AuthManager must not wipe local session on unsolicited Supabase SIGNED_OUT');
    assert(authCode.includes('ensureValidCloudSession(false).catch'), 'AuthManager must attempt silent cloud session recovery on reconnect/resume');

    const prevBridge = window.AndroidBridge;
    window.AndroidBridge = { isNativeApp: () => true };
    delete require.cache[require.resolve(path.resolve(ROOT, 'src/scripts/Auth/AuthManager.js'))];
    require(path.resolve(ROOT, 'src/scripts/Auth/AuthManager.js'));
    assert.strictEqual(window.LM_Auth.isMobileOrApk(), true, 'isMobileOrApk must detect native AndroidBridge');
    if (prevBridge === undefined) delete window.AndroidBridge;
    else window.AndroidBridge = prevBridge;
  });

  await suite.it('AuthManager Self-Service Profile: updateProfile validation, avatar sanitization, password strength & deleteMyAccount guards', async () => {
    // Prepare mock local session & UserStore
    const sessObj = { userId: 'u_prof_1', username: 'jeeva@example.com', displayName: 'Jeeva', role: 'user', loginAt: Date.now() };
    localStorage.setItem('lm_session', JSON.stringify(sessObj));
    require(path.resolve(ROOT, 'src/scripts/Auth/UserStore.js'));
    window.LM_UserStore.saveUsers([{ id: 'u_prof_1', username: 'jeeva@example.com', displayName: 'Jeeva', role: 'user', active: true }]);

    delete require.cache[require.resolve(path.resolve(ROOT, 'src/scripts/Auth/AuthManager.js'))];
    require(path.resolve(ROOT, 'src/scripts/Auth/AuthManager.js'));

    // Password strength rules
    assert.strictEqual(window.LM_Auth.validatePasswordStrength('short').valid, false);
    assert.strictEqual(window.LM_Auth.validatePasswordStrength('onlyletters').valid, false);
    const strong = window.LM_Auth.validatePasswordStrength('LedgerMate#2026');
    assert.strictEqual(strong.valid, true);
    assert(strong.score >= 4, 'Complex password must score Strong');

    // Empty displayName rejected
    let rejectedEmpty = false;
    try { await window.LM_Auth.updateProfile({ displayName: '   ' }); } catch (e) { rejectedEmpty = true; }
    assert.strictEqual(rejectedEmpty, true, 'Empty display name must throw');

    // Disallowed javascript: avatar URL rejected
    let rejectedBadAvatar = false;
    try { await window.LM_Auth.updateProfile({ displayName: 'Jeeva', avatarUrl: 'javascript:alert(1)' }); } catch (e) { rejectedBadAvatar = true; }
    assert.strictEqual(rejectedBadAvatar, true, 'Unsafe avatar URL scheme must be rejected');

    // Valid profile update persists cleanly into session & UserStore
    const updated = await window.LM_Auth.updateProfile({
      displayName: 'Jeeva V',
      phone: '+91 98765 00001',
      bio: 'Architecting wealth',
      avatarColor: 'emerald',
      preferredCurrency: 'USD',
      fyStartMonth: 1
    });
    assert.strictEqual(updated.displayName, 'Jeeva V');
    assert.strictEqual(updated.avatarColor, 'emerald');
    const savedSess = JSON.parse(localStorage.getItem('lm_session'));
    assert.strictEqual(savedSess.displayName, 'Jeeva V');
    assert.strictEqual(savedSess.phone, '+91 98765 00001');
    assert.strictEqual(savedSess.avatarColor, 'emerald');

    // Email validation
    let badEmailThrew = false;
    try { await window.LM_Auth.requestEmailChange('not-an-email'); } catch (e) { badEmailThrew = true; }
    assert.strictEqual(badEmailThrew, true, 'Invalid email must throw');

    // Delete account requires exact DELETE confirmation phrase
    let delGuard = false;
    try { await window.LM_Auth.deleteMyAccount({ confirmPhrase: 'WRONG' }); } catch (e) { delGuard = true; }
    assert.strictEqual(delGuard, true, 'deleteMyAccount must reject wrong confirmation phrase');

    localStorage.removeItem('lm_session');
  });

  suite.summary();
})();
