/**
 * LedgerMate – MasterCrypto.js
 * ─────────────────────────────────────────────────────────────
 * Zero-Knowledge Client-Side Master Encryption (E2EE).
 * Utilizes the Web Crypto API:
 *   • PBKDF2 (100,000 rounds, SHA-256) for Key Derivation from User PIN / Password
 *   • AES-256-GCM (12-byte random IV, 128-bit authentication tag) for Encryption
 *
 * Ensures plaintext passwords, credentials, and private notes NEVER touch the
 * Supabase cloud or network unencrypted.
 * Exposes: window.LM_MasterCrypto
 * ─────────────────────────────────────────────────────────────
 */
(function () {
  'use strict';

  var _masterKey = null;
  var _activeSalt = null;

  // Derive AES-256-GCM CryptoKey using PBKDF2
  async function deriveKeyFromSecret(secretText, saltBytes) {
    var enc = new TextEncoder();
    var keyMaterial = await crypto.subtle.importKey(
      'raw',
      enc.encode(secretText),
      { name: 'PBKDF2' },
      false,
      ['deriveKey']
    );

    return crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: saltBytes,
        iterations: 100000,
        hash: 'SHA-256'
      },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  var _autoLockTimer = null;
  var AUTO_LOCK_MS = 15 * 60 * 1000; // 15 minutes of inactivity

  function resetAutoLock() {
    if (_autoLockTimer) clearTimeout(_autoLockTimer);
    if (_masterKey) {
      _autoLockTimer = setTimeout(function () {
        lockVault(false);
        console.log('[MasterCrypto] 🔒 Vault automatically locked due to inactivity.');
      }, AUTO_LOCK_MS);
    }
  }

  function lockVault(isManual) {
    var wasUnlocked = !!_masterKey;
    _masterKey = null;
    if (_autoLockTimer) {
      clearTimeout(_autoLockTimer);
      _autoLockTimer = null;
    }
    if (wasUnlocked && typeof window !== 'undefined' && window.LM_Bus && typeof window.LM_Bus.emit === 'function') {
      try {
        window.LM_Bus.emit('lm:crypto:locked', { reason: isManual ? 'manual' : 'auto-lock' });
      } catch (e) {}
    }
  }

  /**
   * Initialize master encryption with user password or PIN
   */
  async function initMasterKey(passphraseOrPin, userSaltHex) {
    if (!passphraseOrPin) return false;

    var saltBytes;
    if (userSaltHex) {
      saltBytes = new Uint8Array(userSaltHex.match(/.{1,2}/g).map(byte => parseInt(byte, 16)));
    } else {
      saltBytes = crypto.getRandomValues(new Uint8Array(16));
    }

    _activeSalt = Array.from(saltBytes).map(b => b.toString(16).padStart(2, '0')).join('');
    _masterKey = await deriveKeyFromSecret(passphraseOrPin, saltBytes);
    resetAutoLock();
    console.log('[MasterCrypto] 🔐 Zero-Knowledge encryption engine initialized (AES-256-GCM).');
    return { success: true, salt: _activeSalt };
  }

  /**
   * Encrypt plaintext string into AES-256-GCM ciphertext package
   * @param {string} plaintext
   * @returns {Promise<{_e2ee: boolean, iv: string, ciphertext: string, salt: string}>}
   */
  function _bytesToBase64(uint8) {
    var bin = '';
    var chunkSize = 0x8000;
    for (var i = 0; i < uint8.length; i += chunkSize) {
      bin += String.fromCharCode.apply(null, uint8.subarray(i, i + chunkSize));
    }
    return btoa(bin);
  }

  function _base64ToBytes(b64) {
    var bin = atob(String(b64 || ''));
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  }

  async function encryptText(plaintext) {
    if (!_masterKey) {
      throw new Error('[MasterCrypto] Vault is locked — cannot encrypt plaintext without master key.');
    }
    resetAutoLock();
    try {
      var enc = new TextEncoder();
      var iv = crypto.getRandomValues(new Uint8Array(12)); // 96-bit IV for AES-GCM
      var encryptedBuffer = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv: iv },
        _masterKey,
        enc.encode(plaintext)
      );

      var ciphertextBytes = new Uint8Array(encryptedBuffer);

      return {
        _e2ee: true,
        v: 1,
        salt: _activeSalt,
        iv: _bytesToBase64(iv),
        data: _bytesToBase64(ciphertextBytes)
      };
    } catch (err) {
      console.error('[MasterCrypto] Encryption failed:', err);
      throw err;
    }
  }

  /**
   * Decrypt AES-256-GCM ciphertext package back to plaintext string
   * @param {Object|string} encryptedPackage
   * @returns {Promise<string>}
   */
  async function decryptText(encryptedPackage) {
    if (!encryptedPackage || typeof encryptedPackage !== 'object' || !encryptedPackage._e2ee) {
      return typeof encryptedPackage === 'string' ? encryptedPackage : JSON.stringify(encryptedPackage);
    }
    if (!_masterKey) {
      console.warn('[MasterCrypto] Cannot decrypt: Master key is locked');
      return '[Locked Vault Record]';
    }
    resetAutoLock();
    try {
      var ivBytes = _base64ToBytes(encryptedPackage.iv);
      var dataBytes = _base64ToBytes(encryptedPackage.data);

      var decryptedBuffer = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: ivBytes },
        _masterKey,
        dataBytes
      );

      var dec = new TextDecoder();
      return dec.decode(decryptedBuffer);
    } catch (err) {
      console.error('[MasterCrypto] Decryption failed (invalid key / corrupted ciphertext):', err);
      return '[Decryption Error]';
    }
  }

  window.LM_MasterCrypto = {
    initMasterKey,
    encryptText,
    decryptText,
    lockVault,
    isUnlocked: () => !!_masterKey,
    getSalt: () => _activeSalt
  };

  console.log('[LM] MasterCrypto module loaded.');
})();
