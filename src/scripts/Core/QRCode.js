/**
 * LedgerMate – QRCode.js
 * ─────────────────────────────────────────────────────────────
 * Offline-First Client-Side QR Code Generator.
 * 100% Zero-Network, Pure Vanilla JavaScript implementation.
 * Generates crisp SVG and HTML5 Canvas QR codes for UPI payments,
 * TOTP MFA authentication, and secure offline pairing.
 *
 * Exposes: window.LM_QRCode
 * ─────────────────────────────────────────────────────────────
 */

(function () {
  'use strict';

  // Galois Field GF(2^8) math & Reed-Solomon polynomials
  const EXP_TABLE = new Uint8Array(256);
  const LOG_TABLE = new Uint8Array(256);

  (function initGF() {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      EXP_TABLE[i] = x;
      LOG_TABLE[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    EXP_TABLE[255] = EXP_TABLE[0];
  })();

  function gfMul(x, y) {
    if (x === 0 || y === 0) return 0;
    return EXP_TABLE[(LOG_TABLE[x] + LOG_TABLE[y]) % 255];
  }

  function rsGeneratorPoly(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i++) {
      const next = new Array(poly.length + 1).fill(0);
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= gfMul(poly[j], EXP_TABLE[i]);
        next[j + 1] ^= poly[j];
      }
      poly = next;
    }
    return poly;
  }

  function rsCalculateECC(data, eccLength) {
    const gen = rsGeneratorPoly(eccLength);
    const result = new Array(eccLength).fill(0);
    for (let i = 0; i < data.length; i++) {
      const factor = data[i] ^ result[0];
      result.shift();
      result.push(0);
      if (factor !== 0) {
        for (let j = 0; j < eccLength; j++) {
          result[j] ^= gfMul(gen[j], factor);
        }
      }
    }
    return result;
  }

  // Version capacities and ECC block specifications (Versions 1-10, Mode: Byte, ECL: M)
  // Format: [totalCodewords, dataCodewords, ecCodewordsPerBlock, numBlocksGroup1, dataCodewordsGroup1, numBlocksGroup2, dataCodewordsGroup2]
  const VERSION_SPECS_M = [
    null,
    [26, 16, 10, 1, 16, 0, 0],   // V1: 21x21, max 14 bytes
    [44, 28, 16, 1, 28, 0, 0],   // V2: 25x25, max 26 bytes
    [70, 44, 26, 1, 44, 0, 0],   // V3: 29x29, max 42 bytes
    [100, 64, 18, 2, 32, 0, 0],  // V4: 33x33, max 62 bytes
    [134, 86, 24, 2, 43, 0, 0],  // V5: 37x37, max 84 bytes
    [172, 108, 16, 4, 27, 0, 0], // V6: 41x41, max 106 bytes
    [196, 124, 18, 4, 31, 0, 0], // V7: 45x45, max 122 bytes
    [242, 154, 22, 2, 38, 2, 39],// V8: 49x49, max 152 bytes
    [292, 182, 22, 3, 36, 2, 37],// V9: 53x53, max 180 bytes
    [346, 216, 26, 4, 40, 1, 41] // V10: 57x57, max 213 bytes
  ];

  const ALIGNMENT_PATTERN_POS = [
    [],
    [],
    [6, 18],
    [6, 22],
    [6, 26],
    [6, 30],
    [6, 34],
    [6, 22, 38],
    [6, 24, 42],
    [6, 26, 46],
    [6, 28, 50]
  ];

  // Format info mask for ECL M (00) with BCH (15, 5) code
  const FORMAT_INFO_M = [
    0x5412, 0x5125, 0x5e7c, 0x5b4b, 0x45f9, 0x40ce, 0x4f97, 0x4aa0
  ];

  function encodeUtf8(str) {
    const bytes = [];
    for (let i = 0; i < str.length; i++) {
      let code = str.charCodeAt(i);
      if (code < 0x80) {
        bytes.push(code);
      } else if (code < 0x800) {
        bytes.push(0xc0 | (code >> 6));
        bytes.push(0x80 | (code & 0x3f));
      } else {
        bytes.push(0xe0 | (code >> 12));
        bytes.push(0x80 | ((code >> 6) & 0x3f));
        bytes.push(0x80 | (code & 0x3f));
      }
    }
    return bytes;
  }

  function pickVersion(dataLength) {
    for (let v = 1; v <= 10; v++) {
      const spec = VERSION_SPECS_M[v];
      if (spec && dataLength <= spec[1] - 3) return v; // 3 bytes overhead for mode + length
    }
    return 10;
  }

  class BitBuffer {
    constructor() {
      this.buffer = [];
      this.length = 0;
    }
    put(val, bits) {
      for (let i = bits - 1; i >= 0; i--) {
        this.buffer.push((val >> i) & 1);
        this.length++;
      }
    }
    getBytes() {
      const bytes = [];
      for (let i = 0; i < this.buffer.length; i += 8) {
        let b = 0;
        for (let j = 0; j < 8; j++) {
          if (i + j < this.buffer.length) {
            b = (b << 1) | this.buffer[i + j];
          } else {
            b = b << 1;
          }
        }
        bytes.push(b);
      }
      return bytes;
    }
  }

  function createQRCodeMatrix(text) {
    const rawBytes = encodeUtf8(String(text || ''));
    const version = pickVersion(rawBytes.length);
    const spec = VERSION_SPECS_M[version];
    const totalDataBytes = spec[1];
    const size = 21 + (version - 1) * 4;

    // 1. Pack BitBuffer with Byte Mode (0100)
    const bb = new BitBuffer();
    bb.put(0x4, 4); // Byte mode
    bb.put(rawBytes.length, version <= 9 ? 8 : 16); // Character count indicator
    for (let i = 0; i < rawBytes.length; i++) {
      bb.put(rawBytes[i], 8);
    }

    // Terminator (up to 4 zeroes)
    const paddingBits = Math.min(4, totalDataBytes * 8 - bb.length);
    if (paddingBits > 0) bb.put(0, paddingBits);

    // Pad to byte boundary
    if (bb.length % 8 !== 0) {
      bb.put(0, 8 - (bb.length % 8));
    }

    // Pad bytes 0xEC, 0x11
    const dataBytes = bb.getBytes();
    const padPatterns = [0xec, 0x11];
    let padIdx = 0;
    while (dataBytes.length < totalDataBytes) {
      dataBytes.push(padPatterns[padIdx % 2]);
      padIdx++;
    }

    // 2. Error Correction Codewords interleaving
    const numBlocks1 = spec[3];
    const dataPerBlock1 = spec[4];
    const numBlocks2 = spec[5];
    const dataPerBlock2 = spec[6];
    const ecPerBlock = spec[2];

    const dataBlocks = [];
    const ecBlocks = [];
    let byteOffset = 0;

    for (let b = 0; b < numBlocks1; b++) {
      const blockData = dataBytes.slice(byteOffset, byteOffset + dataPerBlock1);
      byteOffset += dataPerBlock1;
      dataBlocks.push(blockData);
      ecBlocks.push(rsCalculateECC(blockData, ecPerBlock));
    }

    for (let b = 0; b < numBlocks2; b++) {
      const blockData = dataBytes.slice(byteOffset, byteOffset + dataPerBlock2);
      byteOffset += dataPerBlock2;
      dataBlocks.push(blockData);
      ecBlocks.push(rsCalculateECC(blockData, ecPerBlock));
    }

    // Interleave data codewords
    const interleaved = [];
    const maxDataLen = Math.max(dataPerBlock1, dataPerBlock2);
    for (let i = 0; i < maxDataLen; i++) {
      for (let b = 0; b < dataBlocks.length; b++) {
        if (i < dataBlocks[b].length) {
          interleaved.push(dataBlocks[b][i]);
        }
      }
    }

    // Interleave EC codewords
    for (let i = 0; i < ecPerBlock; i++) {
      for (let b = 0; b < ecBlocks.length; b++) {
        interleaved.push(ecBlocks[b][i]);
      }
    }

    // Convert interleaved codewords to bit stream
    const finalBits = [];
    for (let i = 0; i < interleaved.length; i++) {
      for (let bit = 7; bit >= 0; bit--) {
        finalBits.push((interleaved[i] >> bit) & 1);
      }
    }

    // 3. Initialize Matrix & Function Patterns
    // null: unallocated, 0: light, 1: dark, 2: reserved function pattern
    const matrix = Array.from({ length: size }, () => new Array(size).fill(null));
    const isReserved = Array.from({ length: size }, () => new Array(size).fill(false));

    function setFunctionModule(r, c, val) {
      if (r >= 0 && r < size && c >= 0 && c < size) {
        matrix[r][c] = val;
        isReserved[r][c] = true;
      }
    }

    // Finder Patterns (7x7) + Separator
    function addFinderPattern(startR, startC) {
      for (let r = -1; r <= 7; r++) {
        for (let c = -1; c <= 7; c++) {
          const row = startR + r;
          const col = startC + c;
          if (row < 0 || row >= size || col < 0 || col >= size) continue;
          if (r >= 0 && r <= 6 && c >= 0 && c <= 6) {
            if (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4)) {
              setFunctionModule(row, col, 1);
            } else {
              setFunctionModule(row, col, 0);
            }
          } else {
            setFunctionModule(row, col, 0); // Separator
          }
        }
      }
    }

    addFinderPattern(0, 0);
    addFinderPattern(0, size - 7);
    addFinderPattern(size - 7, 0);

    // Timing Patterns along row 6 & col 6
    for (let i = 8; i < size - 8; i++) {
      const val = i % 2 === 0 ? 1 : 0;
      if (!isReserved[6][i]) setFunctionModule(6, i, val);
      if (!isReserved[i][6]) setFunctionModule(i, 6, val);
    }

    // Alignment Patterns
    const alignCoords = ALIGNMENT_PATTERN_POS[version] || [];
    for (let r = 0; r < alignCoords.length; r++) {
      for (let c = 0; c < alignCoords.length; c++) {
        const ar = alignCoords[r];
        const ac = alignCoords[c];
        if (isReserved[ar][ac]) continue;
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            const isDark = Math.max(Math.abs(dy), Math.abs(dx)) !== 1;
            setFunctionModule(ar + dy, ac + dx, isDark ? 1 : 0);
          }
        }
      }
    }

    // Dark Module at (4 * V + 9, 8)
    setFunctionModule(size - 8, 8, 1);

    // Reserve Format Information areas
    for (let i = 0; i < 9; i++) {
      if (!isReserved[8][i]) isReserved[8][i] = true;
      if (!isReserved[i][8]) isReserved[i][8] = true;
    }
    for (let i = 0; i < 8; i++) {
      if (!isReserved[8][size - 1 - i]) isReserved[8][size - 1 - i] = true;
      if (!isReserved[size - 1 - i][8]) isReserved[size - 1 - i][8] = true;
    }

    // 4. Place Data Bits with standard Mask Pattern 0: (row + col) % 2 === 0
    let bitIdx = 0;
    let right = size - 1;
    let upward = true;

    while (right > 0) {
      if (right === 6) right--; // Skip vertical timing pattern column
      const cols = [right, right - 1];

      const rows = [];
      if (upward) {
        for (let r = size - 1; r >= 0; r--) rows.push(r);
      } else {
        for (let r = 0; r < size; r++) rows.push(r);
      }

      for (let idx = 0; idx < rows.length; idx++) {
        const r = rows[idx];
        for (let c of cols) {
          if (!isReserved[r][c]) {
            let bit = bitIdx < finalBits.length ? finalBits[bitIdx++] : 0;
            // Apply Mask 0: (row + col) % 2 == 0
            if ((r + c) % 2 === 0) bit ^= 1;
            matrix[r][c] = bit;
          }
        }
      }
      upward = !upward;
      right -= 2;
    }

    // 5. Write Format Information (ECL: M, Mask: 0 -> Format Info Code)
    const formatBits = FORMAT_INFO_M[0];
    const formatPositionsTopLeft = [
      [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
      [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]
    ];
    const formatPositionsOther = [
      [size - 1, 8], [size - 2, 8], [size - 3, 8], [size - 4, 8], [size - 5, 8], [size - 6, 8], [size - 7, 8],
      [8, size - 8], [8, size - 7], [8, size - 6], [8, size - 5], [8, size - 4], [8, size - 3], [8, size - 2], [8, size - 1]
    ];

    for (let i = 0; i < 15; i++) {
      const bit = (formatBits >> i) & 1;
      const [r1, c1] = formatPositionsTopLeft[i];
      matrix[r1][c1] = bit;
      const [r2, c2] = formatPositionsOther[i];
      matrix[r2][c2] = bit;
    }

    return matrix;
  }

  // ── PUBLIC EXPORT API ──────────────────────────────────────────
  const QRCodeModule = {
    /**
     * Generates a 2D matrix of modules (1 = dark, 0 = light).
     */
    getMatrix: function (text) {
      return createQRCodeMatrix(text);
    },

    /**
     * Generates an offline SVG representation of the QR code.
     * @param {string} text - The URL or payment string to encode
     * @param {Object} options - { size, margin, darkColor, lightColor }
     * @returns {string} Inline SVG string
     */
    generateSvg: function (text, options = {}) {
      const matrix = createQRCodeMatrix(text);
      const modCount = matrix.length;
      const margin = options.margin !== undefined ? options.margin : 2;
      const viewBoxSize = modCount + margin * 2;
      const sizePx = options.size || 200;
      const darkColor = options.darkColor || '#000000';
      const lightColor = options.lightColor || '#ffffff';

      let rects = '';
      for (let r = 0; r < modCount; r++) {
        for (let c = 0; c < modCount; c++) {
          if (matrix[r][c] === 1) {
            rects += `<rect x="${c + margin}" y="${r + margin}" width="1" height="1" fill="${darkColor}"/>`;
          }
        }
      }

      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewBoxSize} ${viewBoxSize}" width="${sizePx}" height="${sizePx}" shape-rendering="crispEdges">
        <rect width="${viewBoxSize}" height="${viewBoxSize}" fill="${lightColor}"/>
        ${rects}
      </svg>`;
    },

    /**
     * Draws the QR code directly onto an existing HTML5 Canvas element.
     * @param {HTMLCanvasElement} canvas
     * @param {string} text
     * @param {Object} options - { margin, darkColor, lightColor }
     */
    drawToCanvas: function (canvas, text, options = {}) {
      if (!canvas || typeof canvas.getContext !== 'function') return false;
      const matrix = createQRCodeMatrix(text);
      const modCount = matrix.length;
      const margin = options.margin !== undefined ? options.margin : 2;
      const totalMods = modCount + margin * 2;

      const width = canvas.width || 220;
      const height = canvas.height || 220;
      const ctx = canvas.getContext('2d');

      const modWidth = width / totalMods;
      const modHeight = height / totalMods;

      ctx.fillStyle = options.lightColor || '#ffffff';
      ctx.fillRect(0, 0, width, height);

      ctx.fillStyle = options.darkColor || '#000000';
      for (let r = 0; r < modCount; r++) {
        for (let c = 0; c < modCount; c++) {
          if (matrix[r][c] === 1) {
            ctx.fillRect(
              Math.floor((c + margin) * modWidth),
              Math.floor((r + margin) * modHeight),
              Math.ceil(modWidth),
              Math.ceil(modHeight)
            );
          }
        }
      }
      return true;
    }
  };

  if (typeof window !== 'undefined') {
    window.LM_QRCode = QRCodeModule;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = QRCodeModule;
  }
})();
