#!/usr/bin/env node
/**
 * LedgerMate – Static Site Production Bundle & Minification Optimizer
 * Operates on the staged `_site/` directory before GitHub Pages upload:
 *  1) Concatenates & minifies deferred CSS stylesheets in exact <head> order -> dist/app.bundle.min.css
 *  2) Concatenates & minifies app <head> JS and <body> JS in exact document order ->
 *     dist/core.bundle.min.js & dist/app.bundle.min.js (using esbuild when installed,
 *     or lossless whitespace/comment compaction if esbuild is unavailable).
 *  3) Rewrites `_site/index.html` and updates `_site/service-worker.js` cache lists.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const siteDir = path.resolve(process.argv[2] || '_site');
const indexPath = path.join(siteDir, 'index.html');
const swPath = path.join(siteDir, 'service-worker.js');
const distDir = path.join(siteDir, 'dist');

let assetVer = '1';
if (fs.existsSync(swPath)) {
  const mVer = fs.readFileSync(swPath, 'utf8').match(/CACHE_VERSION\s*=\s*['"]([^'"]+)['"]/);
  if (mVer) assetVer = mVer[1];
}

if (!fs.existsSync(indexPath)) {
  console.error('Missing site index.html at:', indexPath);
  process.exit(1);
}

fs.mkdirSync(distDir, { recursive: true });

let esbuildBin = null;
try {
  const candidates = ['esbuild'];
  for (const c of candidates) {
    try {
      execFileSync(c, ['--version'], { stdio: 'ignore' });
      esbuildBin = c;
      break;
    } catch (_) {}
  }
} catch (_) {}

function minifyAsset(srcPath, loader) {
  if (esbuildBin) {
    try {
      return execFileSync(esbuildBin, [srcPath, `--loader=${loader}`, '--minify', '--charset=utf8'], {
        maxBuffer: 32 * 1024 * 1024
      }).toString('utf8');
    } catch (_) {}
  }
  const raw = fs.readFileSync(srcPath, 'utf8');
  if (loader === 'css') {
    return raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ').replace(/\s*([{}:;,])\s*/g, '$1');
  }
  return raw;
}

let html = fs.readFileSync(indexPath, 'utf8');
const headCloseIdx = html.indexOf('</head>');
if (headCloseIdx === -1) {
  throw new Error('Malformed index.html: missing </head>');
}

let headPart = html.slice(0, headCloseIdx);
let bodyPart = html.slice(headCloseIdx);

// 1. Collect & bundle local stylesheets in exact document order
const cssMatches = [...headPart.matchAll(/^[ \t]*<link\s+rel="stylesheet"\s+href="(\.\/src\/styles\/[^"]+\.css)">\s*\r?\n?/gm)];
const bundledCssPaths = [];
if (cssMatches.length > 0) {
  let cssOut = '';
  for (const m of cssMatches) {
    const rel = m[1];
    const abs = path.join(siteDir, rel.replace(/^\.\//, ''));
    if (fs.existsSync(abs)) {
      cssOut += minifyAsset(abs, 'css') + '\n';
      bundledCssPaths.push(rel);
      headPart = headPart.replace(m[0], '');
    }
  }
  fs.writeFileSync(path.join(distDir, 'app.bundle.min.css'), cssOut, 'utf8');
  headPart = headPart.replace(
    /([ \t]*<script defer src="\.\/assets\/vendor\/)/,
    `  <link rel="stylesheet" href="./dist/app.bundle.min.css?v=${assetVer}">\n$1`
  );
}

// Helper to bundle deferred src/scripts/*.js in strict document order (keeping vendor & supabase-config untouched)
function bundleScriptGroup(sectionHtml, outName) {
  const re = /^[ \t]*<script\s+defer\s+src="(\.\/src\/scripts\/[^"]+\.js)"><\/script>\s*\r?\n?/gm;
  const matches = [...sectionHtml.matchAll(re)];
  if (matches.length === 0) return { html: sectionHtml, bundled: [] };

  let combined = '';
  const bundled = [];
  for (const m of matches) {
    const rel = m[1];
    const abs = path.join(siteDir, rel.replace(/^\.\//, ''));
    if (fs.existsSync(abs)) {
      combined += '\n;/* ' + rel + ' */\n' + fs.readFileSync(abs, 'utf8') + '\n;';
      bundled.push(rel);
    }
  }

  const outPath = path.join(distDir, outName);
  fs.writeFileSync(outPath, combined, 'utf8');
  const minified = minifyAsset(outPath, 'js');
  fs.writeFileSync(outPath, minified, 'utf8');

  let replaced = false;
  let updated = sectionHtml.replace(re, function (full, rel) {
    if (!bundled.includes(rel)) return full;
    if (!replaced) {
      replaced = true;
      return `  <script defer src="./dist/${outName}?v=${assetVer}"></script>\n`;
    }
    return '';
  });

  return { html: updated, bundled };
}

const headRes = bundleScriptGroup(headPart, 'core.bundle.min.js');
headPart = headRes.html;
const bodyRes = bundleScriptGroup(bodyPart, 'app.bundle.min.js');
bodyPart = bodyRes.html;

fs.writeFileSync(indexPath, headPart + bodyPart, 'utf8');

// 2. Keep service-worker.js aligned with bundled paths in _site
if (fs.existsSync(swPath)) {
  let sw = fs.readFileSync(swPath, 'utf8');
  const removedAssets = new Set([...bundledCssPaths, ...headRes.bundled, ...bodyRes.bundled]);
  for (const rel of removedAssets) {
    sw = sw.replace(new RegExp(`^\\s*['"]${rel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"],?\\s*\\r?\\n?`, 'gm'), '');
  }
  sw = sw.replace(
    "  './assets/icons/icon-512.png',",
    `  './assets/icons/icon-512.png',\n  './dist/app.bundle.min.css?v=${assetVer}',\n  './dist/core.bundle.min.js?v=${assetVer}',\n  './dist/app.bundle.min.js?v=${assetVer}',`
  );
  fs.writeFileSync(swPath, sw, 'utf8');
}

const rawBytes = [...bundledCssPaths, ...headRes.bundled, ...bodyRes.bundled]
  .map(r => fs.statSync(path.join(siteDir, r.replace(/^\.\//, ''))).size)
  .reduce((a, b) => a + b, 0);
const outBytes = ['app.bundle.min.css', 'core.bundle.min.js', 'app.bundle.min.js']
  .map(f => fs.existsSync(path.join(distDir, f)) ? fs.statSync(path.join(distDir, f)).size : 0)
  .reduce((a, b) => a + b, 0);

// 3. Optional --prune: remove unbundled src/scripts & src/styles copies that are NOT referenced elsewhere
let prunedCount = 0;
let prunedBytes = 0;
if (process.argv.includes('--prune')) {
  const otherContents = [];
  const collectRefs = (dir) => {
    if (!fs.existsSync(dir)) return;
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (ent.name === 'vendor' || ent.name === 'dist') continue;
        collectRefs(full);
      } else if (/\.(html|js)$/i.test(ent.name) && full !== indexPath) {
        try { otherContents.push(fs.readFileSync(full, 'utf8')); } catch (_) {}
      }
    }
  };
  collectRefs(siteDir);
  const allRefsText = otherContents.join('\n');

  for (const rel of [...bundledCssPaths, ...headRes.bundled, ...bodyRes.bundled]) {
    const cleanRel = rel.replace(/^\.\//, '');
    const fileName = path.basename(cleanRel);
    // Keep if any other HTML/JS file references this path or filename dynamically
    if (allRefsText.includes(cleanRel) || allRefsText.includes(fileName)) continue;
    const abs = path.join(siteDir, cleanRel);
    if (fs.existsSync(abs)) {
      prunedBytes += fs.statSync(abs).size;
      fs.unlinkSync(abs);
      prunedCount++;
    }
  }
}

console.log(`✅ Optimized _site bundle (${esbuildBin ? 'esbuild --minify' : 'concatenated'}): ${(rawBytes / 1024).toFixed(1)} KB -> ${(outBytes / 1024).toFixed(1)} KB across 3 bundles${prunedCount ? ` (pruned ${prunedCount} redundant files, saved ${(prunedBytes / 1024).toFixed(1)} KB)` : ''}`);
