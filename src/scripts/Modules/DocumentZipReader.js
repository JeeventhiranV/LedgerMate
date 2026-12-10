/**
 * LedgerMate – DocumentZipReader.js
 * ─────────────────────────────────────────────────────────────────────────────
 * 100% Client-Side, Dependency-Free ZIP / Office Open XML & HTML-XLS Extractor.
 * Uses native DecompressionStream('deflate-raw') in browser/WebView (with Node
 * zlib fallback for tests) to parse:
 *   • Word Documents (.docx) -> word/document.xml tables & paragraphs
 *   • Excel Workbooks (.xlsx) -> xl/sharedStrings.xml + xl/worksheets/sheet*.xml
 *   • Bank HTML/XML Statements saved with .xls / .htm / .html extensions
 * Exposes: window.LM_DocumentZipReader
 * ─────────────────────────────────────────────────────────────────────────────
 */
(function () {
  'use strict';

  function _decodeEntities(str) {
    return String(str || '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&#(\d+);/g, function (_, dec) { return String.fromCharCode(Number(dec)); })
      .replace(/&#x([0-9a-fA-F]+);/g, function (_, hex) { return String.fromCharCode(parseInt(hex, 16)); });
  }

  function _stripTags(xml) {
    return _decodeEntities(String(xml || '').replace(/<[^>]+>/g, ' '))
      .replace(/\s+/g, ' ')
      .trim();
  }

  async function _inflateRaw(compressedBytes) {
    if (typeof require === 'function') {
      try {
        var zlib = require('zlib');
        if (zlib && typeof zlib.inflateRawSync === 'function') {
          return new Uint8Array(zlib.inflateRawSync(Buffer.from(compressedBytes)));
        }
      } catch (nodeErr) {}
    }
    if (typeof DecompressionStream !== 'undefined' && typeof Blob !== 'undefined' && typeof Response !== 'undefined') {
      var stream = new Blob([compressedBytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      var buf = await new Response(stream).arrayBuffer();
      return new Uint8Array(buf);
    }
    throw new Error('Deflate decompression is not supported in this runtime.');
  }

  /**
   * Reads a ZIP ArrayBuffer / Uint8Array and returns a Map of filename -> Uint8Array.
   * Uses the End-of-Central-Directory record so data-descriptor entries (bit 3) decode accurately.
   */
  async function unzipEntries(buffer) {
    var bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    if (bytes.length < 22 || bytes[0] !== 0x50 || bytes[1] !== 0x4B) {
      throw new Error('Not a valid ZIP / Office Open XML file.');
    }

    var view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

    // Find End of Central Directory signature 0x06054b50 from tail
    var eocdOffset = -1;
    var minOffset = Math.max(0, bytes.length - 65557);
    for (var i = bytes.length - 22; i >= minOffset; i--) {
      if (bytes[i] === 0x50 && bytes[i + 1] === 0x4B && bytes[i + 2] === 0x05 && bytes[i + 3] === 0x06) {
        eocdOffset = i;
        break;
      }
    }
    if (eocdOffset === -1) {
      throw new Error('Corrupted ZIP directory header.');
    }

    var totalEntries = view.getUint16(eocdOffset + 10, true);
    var cdOffset = view.getUint32(eocdOffset + 16, true);
    var entries = Object.create(null);
    var decoder = new TextDecoder('utf-8');

    var ptr = cdOffset;
    for (var n = 0; n < totalEntries && ptr + 46 <= bytes.length; n++) {
      if (view.getUint32(ptr, true) !== 0x02014b50) break;

      var method = view.getUint16(ptr + 10, true);
      var compSize = view.getUint32(ptr + 20, true);
      var nameLen = view.getUint16(ptr + 28, true);
      var extraLen = view.getUint16(ptr + 30, true);
      var commentLen = view.getUint16(ptr + 32, true);
      var localHeaderOffset = view.getUint32(ptr + 42, true);

      var fileName = decoder.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));
      ptr += 46 + nameLen + extraLen + commentLen;

      if (fileName.endsWith('/') || localHeaderOffset + 30 > bytes.length) continue;

      var lfhNameLen = view.getUint16(localHeaderOffset + 26, true);
      var lfhExtraLen = view.getUint16(localHeaderOffset + 28, true);
      var dataStart = localHeaderOffset + 30 + lfhNameLen + lfhExtraLen;
      if (dataStart + compSize > bytes.length) continue;

      var slice = bytes.subarray(dataStart, dataStart + compSize);
      if (method === 0) {
        entries[fileName] = slice;
      } else if (method === 8) {
        try {
          entries[fileName] = await _inflateRaw(slice);
        } catch (e) {
          // Skip unreadable optional entry
        }
      }
    }

    return entries;
  }

  /**
   * Extract structured rows & text lines from a Word (.docx) document.
   * Extracts table rows (<w:tr>/<w:tc>) as arrays AND non-table paragraphs (<w:p>).
   */
  async function extractDocxRows(arrayBuffer) {
    var entries = await unzipEntries(arrayBuffer);
    var docBytes = entries['word/document.xml'];
    if (!docBytes) {
      throw new Error('Could not locate word/document.xml inside .docx package.');
    }

    var xml = new TextDecoder('utf-8').decode(docBytes);
    var tableRows = [];
    var textLines = [];

    // 1. Parse all tables (<w:tr> rows and <w:tc> cells)
    var trMatches = xml.match(/<w:tr\b[^>]*>[\s\S]*?<\/w:tr>/g) || [];
    for (var i = 0; i < trMatches.length; i++) {
      var trXml = trMatches[i];
      var tcMatches = trXml.match(/<w:tc\b[^>]*>[\s\S]*?<\/w:tc>/g) || [];
      var rowCells = tcMatches.map(function (cellXml) {
        var paras = cellXml.match(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/g);
        if (paras && paras.length) {
          return paras.map(_stripTags).filter(Boolean).join(' ').trim();
        }
        return _stripTags(cellXml);
      });
      if (rowCells.some(Boolean)) {
        tableRows.push(rowCells);
        textLines.push(rowCells.filter(Boolean).join(' '));
      }
    }

    // 2. Also collect standalone paragraphs outside tables (or if no tables)
    var xmlNoTables = xml.replace(/<w:tbl\b[^>]*>[\s\S]*?<\/w:tbl>/g, '');
    var pMatches = xmlNoTables.match(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/g) || [];
    for (var j = 0; j < pMatches.length; j++) {
      var line = _stripTags(pMatches[j]);
      if (line) textLines.push(line);
    }

    return {
      rows: tableRows,
      lines: textLines,
      fullText: textLines.join('\n')
    };
  }

  function _colLettersToIndex(ref) {
    var letters = String(ref || '').replace(/[^A-Z]/gi, '').toUpperCase();
    var idx = 0;
    for (var i = 0; i < letters.length; i++) {
      idx = idx * 26 + (letters.charCodeAt(i) - 64);
    }
    return Math.max(0, idx - 1);
  }

  function _excelSerialToISO(serial) {
    var n = Number(serial);
    if (!Number.isFinite(n) || n < 20000 || n > 80000) return String(serial);
    // Excel epoch starts 1899-12-30 (accounting for 1900 leap year bug)
    var ms = Math.round((n - 25569) * 86400 * 1000);
    var d = new Date(ms);
    if (isNaN(d.getTime())) return String(serial);
    return d.toISOString().slice(0, 10);
  }

  /**
   * Extract spreadsheet rows from an Excel (.xlsx) workbook.
   */
  async function extractXlsxRows(arrayBuffer) {
    var entries = await unzipEntries(arrayBuffer);
    var decoder = new TextDecoder('utf-8');

    var sharedStrings = [];
    if (entries['xl/sharedStrings.xml']) {
      var ssXml = decoder.decode(entries['xl/sharedStrings.xml']);
      var siList = ssXml.match(/<si\b[^>]*>[\s\S]*?<\/si>/g) || [];
      sharedStrings = siList.map(function (si) {
        var tList = si.match(/<t\b[^>]*>[\s\S]*?<\/t>/g) || [];
        return tList.map(_stripTags).join('');
      });
    }

    // Pick first available sheet XML
    var sheetKeys = Object.keys(entries)
      .filter(function (k) { return /^xl\/worksheets\/sheet\d+\.xml$/i.test(k); })
      .sort();
    if (!sheetKeys.length) {
      throw new Error('No worksheets found inside .xlsx file.');
    }

    var sheetXml = decoder.decode(entries[sheetKeys[0]]);
    var rowTags = sheetXml.match(/<row\b[^>]*>[\s\S]*?<\/row>/g) || [];
    var rows = [];
    var dateCols = new Set();

    for (var r = 0; r < rowTags.length; r++) {
      var cells = [];
      var cRegex = /<c\b([^>]*)>([\s\S]*?)<\/c>/g;
      var m;
      while ((m = cRegex.exec(rowTags[r])) !== null) {
        var attrs = m[1];
        var inner = m[2];
        var refMatch = attrs.match(/\br="([A-Z]+\d+)"/i);
        var typeMatch = attrs.match(/\bt="([^"]+)"/i);
        var colIdx = refMatch ? _colLettersToIndex(refMatch[1]) : cells.length;
        var cellType = typeMatch ? typeMatch[1] : '';

        var val = '';
        if (cellType === 'inlineStr') {
          val = _stripTags(inner);
        } else {
          var vMatch = inner.match(/<v\b[^>]*>([\s\S]*?)<\/v>/);
          var rawVal = vMatch ? _decodeEntities(vMatch[1].trim()) : '';
          if (cellType === 's') {
            val = sharedStrings[Number(rawVal)] !== undefined ? sharedStrings[Number(rawVal)] : '';
          } else {
            val = rawVal;
          }
        }

        // Convert Excel serial dates once date column header is detected
        if (dateCols.has(colIdx) && /^\d{5}(\.\d+)?$/.test(val)) {
          val = _excelSerialToISO(val);
        }

        while (cells.length <= colIdx) cells.push('');
        cells[colIdx] = String(val || '').trim();
      }

      // Detect header row date columns for subsequent Excel serial numbers
      if (dateCols.size === 0 && cells.some(function (c) { return /date|txn/i.test(c); })) {
        cells.forEach(function (c, idx) {
          if (/date/i.test(c)) dateCols.add(idx);
        });
      }

      if (cells.some(Boolean)) {
        rows.push(cells);
      }
    }

    return {
      rows: rows,
      fullText: rows.map(function (r) { return r.join(' '); }).join('\n')
    };
  }

  /**
   * Extract table rows from HTML/XML bank exports (commonly saved as .xls).
   */
  function extractHtmlTableRows(htmlText) {
    var text = String(htmlText || '');
    var rows = [];
    var trMatches = text.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi) || [];
    for (var i = 0; i < trMatches.length; i++) {
      var cellMatches = trMatches[i].match(/<(?:td|th)\b[^>]*>[\s\S]*?<\/(?:td|th)>/gi) || [];
      var row = cellMatches.map(_stripTags);
      if (row.some(Boolean)) rows.push(row);
    }
    return {
      rows: rows,
      fullText: rows.map(function (r) { return r.join(' '); }).join('\n')
    };
  }

  var DocumentZipReader = {
    unzipEntries: unzipEntries,
    extractDocxRows: extractDocxRows,
    extractXlsxRows: extractXlsxRows,
    extractHtmlTableRows: extractHtmlTableRows
  };

  if (typeof window !== 'undefined') {
    window.LM_DocumentZipReader = DocumentZipReader;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = DocumentZipReader;
  }
})();
