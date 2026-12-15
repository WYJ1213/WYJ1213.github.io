// T26 self-hosted Libre Baskerville (plan v2-6 T26 row, section 1 hashes, D16).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { makeSite, ROOT, OUT, listFiles, requireOut } from './helpers/site.mjs';

const site = makeSite();
after(() => site.close());

const FONTS = {
  'libre-baskerville-latin-400-normal.woff2': '3eb80fbca70498126925ce16ff5c20b2fa35e67ae7123ddb46302d2778dfbf0e',
  'libre-baskerville-latin-400-italic.woff2': 'efb7e5f4376a557314f5bb9f5197ef837d86c0ab38e1a50a0ff5c60c3400c629',
  'libre-baskerville-latin-700-normal.woff2': '96fa63376eed93029fa2514a02f5cb80276b016e239426858787de6e794d8619',
  'OFL.txt': '8490e863633e537100d6d18755d994ea30b0b44741876a17809d28becf45ce11', // copy of LICENSE
};
// D16: weight and style of each face.
const FACES = {
  'libre-baskerville-latin-400-normal.woff2': { weight: '400', style: 'normal' },
  'libre-baskerville-latin-400-italic.woff2': { weight: '400', style: 'italic' },
  'libre-baskerville-latin-700-normal.woff2': { weight: '700', style: 'normal' },
};
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

for (const [label, dir, needOut] of [['public/fonts', path.join(ROOT, 'public', 'fonts'), false], ['out/fonts', path.join(OUT, 'fonts'), true]]) {
  test(`T26 ${label}/ holds exactly the three woff2 files and OFL.txt with the plan's sha256`, () => {
    if (needOut) requireOut();
    assert.deepEqual(listFiles(dir), Object.keys(FONTS).sort(), `${label}/ file list`);
    const bad = Object.entries(FONTS).filter(([f, h]) => sha(path.join(dir, f)) !== h).map(([f]) => f);
    assert.deepEqual(bad, [], 'sha256 mismatch');
  });
}

// Parse @font-face blocks out of CSS text (comments removed).
export function fontFaces(css) {
  const out = [];
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of text.matchAll(/@font-face\s*\{([^}]*)\}/g)) {
    const decl = {};
    for (const d of m[1].split(';')) {
      const i = d.indexOf(':');
      if (i > 0) decl[d.slice(0, i).trim().toLowerCase()] = d.slice(i + 1).trim();
    }
    out.push(decl);
  }
  return out;
}

test('T26 helper: @font-face parser on an example', () => {
  const f = fontFaces('/* x */@font-face{font-family:"Libre Baskerville";font-style:italic;font-weight:400;font-display:swap;src:url(/fonts/a.woff2)format("woff2")}a{b:c}');
  assert.deepEqual(f, [{ 'font-family': '"Libre Baskerville"', 'font-style': 'italic', 'font-weight': '400', 'font-display': 'swap', src: 'url(/fonts/a.woff2)format("woff2")' }]);
});

test('T26 built CSS has exactly three @font-face rules for "Libre Baskerville", their src pointing to the three /fonts/ files (D16: 400 normal, 400 italic, 700 normal, font-display swap, woff2)', () => {
  requireOut();
  const cssFiles = listFiles(OUT).filter((f) => f.endsWith('.css'));
  const faces = cssFiles.flatMap((f) => fontFaces(fs.readFileSync(path.join(OUT, f), 'utf8')))
    .filter((d) => /^["']?Libre Baskerville["']?$/.test(d['font-family'] || ''));
  assert.equal(faces.length, 3, `@font-face rules for Libre Baskerville in ${cssFiles.length} CSS files: ${faces.length}`);
  const bad = [];
  const seen = new Set();
  for (const d of faces) {
    const urls = [...(d.src || '').matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)].map((m) => m[1]);
    const file = Object.keys(FACES).find((f) => urls.length === 1 && urls[0] === `/fonts/${f}`);
    if (!file) { bad.push(`src ${d.src} does not point to exactly one of the /fonts/*.woff2 files`); continue; }
    seen.add(file);
    const w = (d['font-weight'] || '400').replace(/^normal$/, '400').replace(/^bold$/, '700');
    const s = d['font-style'] || 'normal';
    if (w !== FACES[file].weight || s !== FACES[file].style) bad.push(`${file}: font-weight ${d['font-weight']}, font-style ${d['font-style']}`);
    if (d['font-display'] !== 'swap') bad.push(`${file}: font-display ${d['font-display']}`);
    if (!/format\(\s*["']woff2["']\s*\)/.test(d.src)) bad.push(`${file}: no format("woff2")`);
  }
  if (seen.size !== 3) bad.push(`files covered: ${JSON.stringify([...seen])}`);
  assert.deepEqual(bad, [], bad.join('\n'));
});

test('T26 [/ 1280x800] after document.fonts.ready: check("700 16px Libre Baskerville") and check("italic 400 16px Libre Baskerville") are true, the faces are loaded from this site, h1 font-family starts with "Libre Baskerville", no font request leaves the site', async () => {
  const requests = [];
  const { page, context, url } = await site.open({ onPage: (p) => p.on('request', (r) => requests.push({ url: r.url(), type: r.resourceType() })) });
  try {
    await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
    const r = await page.evaluate(async () => {
      await document.fonts.ready;
      const faces = [...document.fonts].filter((f) => f.family.replace(/["']/g, '') === 'Libre Baskerville').map((f) => ({ weight: f.weight, style: f.style, status: f.status }));
      return {
        bold: document.fonts.check('700 16px "Libre Baskerville"'),
        italic: document.fonts.check('italic 400 16px "Libre Baskerville"'),
        faces,
        h1: [...document.querySelectorAll('h1')].map((h) => getComputedStyle(h).fontFamily),
      };
    });
    assert.ok(r.faces.length >= 3, `document.fonts has ${r.faces.length} Libre Baskerville faces (the check() calls would be vacuous without them)`);
    assert.ok(r.bold, 'document.fonts.check(\'700 16px "Libre Baskerville"\') is false');
    assert.ok(r.italic, 'document.fonts.check(\'italic 400 16px "Libre Baskerville"\') is false');
    assert.equal(r.h1.length, 1, 'h1 count');
    assert.ok(r.h1[0].startsWith('"Libre Baskerville"'), `h1 font-family ${r.h1[0]}`);
    const fontReqs = requests.filter((q) => q.type === 'font' || /\.(woff2?|ttf|otf|eot)(\?|$)/i.test(q.url));
    const outside = fontReqs.filter((q) => !q.url.startsWith(url + '/'));
    assert.deepEqual(outside, [], 'font requests outside the site');
    assert.ok(fontReqs.some((q) => /\/fonts\/libre-baskerville-latin-700-normal\.woff2$/.test(q.url)), `the 700 face was not requested from /fonts/ (font requests: ${JSON.stringify(fontReqs.map((q) => q.url))})`);
  } finally {
    await context.close();
  }
});
