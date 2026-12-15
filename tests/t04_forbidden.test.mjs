// T4 (A4): forbidden content, per plan v6 "T4 scan rules".
// Forbidden terms are read at run time from $FORBIDDEN_TERMS_FILE and are never printed (only term indexes).
// This file is ASCII-only (plan v6: tests/ must not contain CJK); CJK test inputs are built with String.fromCodePoint.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeSite, ROOT, OUT, SRC, listFiles, requireOut, loadCopy, allExpectedLines, repoTextFiles } from './helpers/site.mjs';
import {
  findPhoneAddress, countPhoneAddress, findCJK, findCJKForFile, isFrameworkJs, loadForbiddenTerms, findForbidden,
  htmlHumanText, htmlHrefs, hasTelLink, hrefProtocolOk,
} from './helpers/scan.mjs';

const site = makeSite();
after(() => site.close());

const OUT_EXTS = new Set(['.html', '.txt', '.js', '.css', '.json', '.xml', '.webmanifest']);

function outFiles() {
  requireOut();
  return listFiles(OUT).filter((f) => OUT_EXTS.has(path.extname(f).toLowerCase())).map((f) => ({ label: `out/${f}`, abs: path.join(OUT, f) }));
}
function outHtmlFiles() {
  requireOut();
  return listFiles(OUT).filter((f) => f.toLowerCase().endsWith('.html')).map((f) => ({ label: `out/${f}`, abs: path.join(OUT, f) }));
}
function srcFiles() {
  return listFiles(SRC).map((f) => ({ label: `src/${f}`, abs: path.join(SRC, f) }));
}
// Plan v6 phone/address source (5): every file under public/ except .jpg .ico .pdf; binary .png and .woff2 also
// excluded (user-approved T4 change, 2026-12-15 08:40: PNGs are pinned by sha256 in T18 / T14, fonts in T26).
export function isPublicHumanFile(rel) {
  return !/\.(jpg|ico|pdf|png|woff2)$/i.test(rel);
}
function publicFiles() {
  const d = path.join(ROOT, 'public');
  return listFiles(d).filter(isPublicHumanFile).map((f) => ({ label: `public/${f}`, abs: path.join(d, f) }));
}
const read = (f) => fs.readFileSync(f.abs, 'utf8');

// Plan v6: out/ build files plus every repository text file. "Repository text files" = git-tracked files
// plus untracked files that are not git-ignored (so the untracked tests/ in the tester worktree, and files a
// developer has not committed yet, are scanned exactly as they will be after commit); package-lock.json and
// files containing a NUL byte are excluded.
const SCOPES = [
  ['out/ (.html .txt .js .css .json .xml .webmanifest)', outFiles],
  ['repository text files (git-tracked + untracked-not-ignored, excl. package-lock.json and binaries)', repoTextFiles],
];

// ---------- forbidden terms ----------
test('T4 FORBIDDEN_TERMS_FILE is set and readable (missing => fail, not skip)', () => {
  const terms = loadForbiddenTerms();
  assert.ok(terms.length > 0);
});

for (const [name, files] of SCOPES) {
  test(`T4 forbidden terms: 0 hits in ${name}`, () => {
    const terms = loadForbiddenTerms();
    const hits = [];
    for (const f of files()) for (const h of findForbidden(read(f), terms)) hits.push(`${f.label}: term #${h.termIndex} x${h.count}`);
    assert.equal(hits.length, 0, 'forbidden-term hits (term text withheld):\n' + hits.join('\n'));
  });
}

// ---------- CJK ----------
for (const [name, files] of SCOPES) {
  test(`T4 CJK characters: 0 hits in ${name} (out/_next/**/*.js checked for Han ideographs only)`, () => {
    const hits = [];
    for (const f of files()) {
      const idx = findCJKForFile(f.label, read(f));
      if (idx.length) hits.push(`${f.label}: ${idx.length} CJK chars (first at offset ${idx[0]})`);
    }
    assert.equal(hits.length, 0, 'CJK hits:\n' + hits.join('\n'));
  });
}

test('T4 repository file list includes the test files themselves (tests/ is scanned whether or not it is committed yet)', () => {
  const labels = repoTextFiles().map((f) => f.label);
  for (const f of ['tests/t04_forbidden.test.mjs', 'tests/helpers/scan.mjs', 'tests/fixtures/copy.json']) assert.ok(labels.includes(f), `${f} not in the scanned list`);
  assert.ok(!labels.includes('package-lock.json'), 'package-lock.json must be excluded');
  assert.ok(!labels.some((l) => l.startsWith('node_modules/') || l.startsWith('out/') || l.startsWith('.next/')), 'git-ignored files must not be listed');
});

// ---------- phone / address on human-written text ----------
function phoneAddressProblems(label, text) {
  const r = findPhoneAddress(text);
  return [...r.phones.map((h) => `${label}: phone-like ${JSON.stringify(h.text)}`), ...r.addresses.map((h) => `${label}: address-like ${JSON.stringify(h.text)}`)];
}

test('T4 phone/address (1): rendered document.body.innerText has 0 hits', async () => {
  const { page, context } = await site.open({ viewport: { width: 1280, height: 800 } });
  try {
    const text = await page.evaluate(() => document.body.innerText);
    const p = phoneAddressProblems('innerText', text);
    assert.deepEqual(p, [], p.join('\n'));
  } finally {
    await context.close();
  }
});

test('T4 phone/address (2): out/**/*.html text outside tags/script/style + alt/title/aria-label/meta content has 0 hits', () => {
  const p = [];
  for (const f of outHtmlFiles()) p.push(...phoneAddressProblems(f.label, htmlHumanText(read(f))));
  assert.deepEqual(p, [], p.join('\n'));
});

test('T4 phone/address (3): every file under src/ has 0 hits', () => {
  const p = [];
  for (const f of srcFiles()) p.push(...phoneAddressProblems(f.label, read(f)));
  assert.deepEqual(p, [], p.join('\n'));
});

test('T4 phone/address (4): README.md has 0 hits', () => {
  const f = path.join(ROOT, 'README.md');
  assert.ok(fs.existsSync(f), 'README.md missing');
  const p = phoneAddressProblems('README.md', fs.readFileSync(f, 'utf8'));
  assert.deepEqual(p, [], p.join('\n'));
});

test('T4 phone/address (5, plan v6; .png .woff2 excluded, user-approved 2026-12-15): every file under public/ except .jpg .ico .pdf .png .woff2 has 0 hits', () => {
  const p = [];
  for (const f of publicFiles()) p.push(...phoneAddressProblems(f.label, read(f)));
  assert.deepEqual(p, [], p.join('\n'));
});

test('T4 phone/address (6, plan v6): every href value in out/**/*.html has 0 hits', () => {
  const p = [];
  for (const f of outHtmlFiles()) for (const h of htmlHrefs(read(f))) p.push(...phoneAddressProblems(`${f.label} href=${JSON.stringify(h)}`, h));
  assert.deepEqual(p, [], p.join('\n'));
});

test('T4 no href="tel:" in out/**/*.html', () => {
  const bad = outHtmlFiles().filter((f) => hasTelLink(read(f))).map((f) => f.label);
  assert.deepEqual(bad, []);
});

test('T4 (plan v6) every href in out/**/*.html starts with "/", "#", "https://" or "mailto:"', () => {
  const bad = [];
  for (const f of outHtmlFiles()) for (const h of htmlHrefs(read(f))) if (!hrefProtocolOk(h)) bad.push(`${f.label}: ${JSON.stringify(h)}`);
  assert.deepEqual(bad, [], bad.join('\n'));
});

// ---------- scanner self-checks: the plan's positive / negative examples (do not depend on the site) ----------
const POSITIVE = [
  '(416) 5550199', '416 5550199', '416-5550199', '416-555-0199', '(416) 555-0199', '+1 416 555 0199',
  'Call 416-555-0199.', 'Call (416) 555-0199.', '+1 416 555 0199.', '4165550199', '+86 138 0013 8000',
  '13800138000', '138 0013 8000', '123 Main Street', 'M5S 1A1', 'Toronto, ON M5S 1A1',
];
const NEGATIVE = [
  'now()+500', 'currentTime + 250', '20/20', '550/550', '977K', '1,000+', '99.17%', 'Sep 2025 – Feb 2027',
  '2,078 files', '10 runs of 20K days', 'APS360_2024_Winter_Project', '1.41%', '8.34%', '2026-12-14',
];

for (const s of POSITIVE) {
  test(`T4 scanner positive example is detected: ${JSON.stringify(s)}`, () => {
    assert.ok(countPhoneAddress(s) >= 1, `not detected: ${JSON.stringify(s)}`);
  });
}

test('T4 scanner: "416-555-0199 416-555-0199" counts as exactly 2 hits', () => {
  const r = findPhoneAddress('416-555-0199 416-555-0199');
  assert.equal(r.phones.length, 2);
  assert.equal(r.addresses.length, 0);
});

for (const s of NEGATIVE) {
  test(`T4 scanner negative example is not detected: ${JSON.stringify(s)}`, () => {
    assert.equal(countPhoneAddress(s), 0, `false positive: ${JSON.stringify(findPhoneAddress(s))}`);
  });
}

test('T4 scanner: one phone number matched by several rules counts once (overlap merge)', () => {
  for (const s of ['+1 416 555 0199', '4165550199', '13800138000', '+86 138 0013 8000']) {
    assert.equal(findPhoneAddress(s).phones.length, 1, s);
  }
});

// ---------- beyond the plan's examples: seeded random property checks ----------
// mulberry32 PRNG; seed recorded here so failures reproduce.
const SEED = 20261214;
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test(`T4 property (seed ${SEED}): random phone numbers in common formats are each counted exactly once`, () => {
  const r = rng(SEED);
  const int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
  const digits = (k) => Array.from({ length: k }, () => int(0, 9)).join('');
  const pick = (arr) => arr[int(0, arr.length - 1)];
  const formats = [
    (a, b, c) => `(${a}) ${b}-${c}`, (a, b, c) => `${a}-${b}-${c}`, (a, b, c) => `${a}.${b}.${c}`, (a, b, c) => `${a} ${b} ${c}`,
    (a, b, c) => `+1 ${a} ${b} ${c}`, (a, b, c) => `1-${a}-${b}-${c}`, (a, b, c) => `${a}${b}${c}`, (a, b, c) => `(${a}) ${b}${c}`,
    (a, b, c) => `${a} ${b}${c}`, (a, b, c) => `+1 (${a}) ${b}-${c}`,
  ];
  const failures = [];
  for (let k = 0; k < 400; k++) {
    let num;
    const kind = int(0, 2);
    if (kind === 0) num = pick(formats)(`${int(2, 9)}${digits(2)}`, digits(3), digits(4));
    else if (kind === 1) num = `1${int(3, 9)}${digits(1)}${pick(['', ' ', '-'])}${digits(4)}${pick(['', ' ', '-'])}${digits(4)}`;
    else {
      const groups = [];
      let left = int(8, 12);
      while (left > 0) { const g = Math.min(left, int(2, 4)); groups.push(digits(g)); left -= g; }
      num = `+${int(2, 99)} ${groups.join(pick([' ', '-']))}`;
    }
    const text = `${pick(['Call', 'Phone:', 'reach me at', 'Tel'])} ${num}${pick(['', '.', ',', ';', ')', ' today'])}`;
    const n = findPhoneAddress(text).phones.length;
    if (n !== 1) failures.push(`${JSON.stringify(text)} -> ${n}`);
  }
  assert.deepEqual(failures, [], `seed ${SEED}`);
});

test(`T4 property (seed ${SEED + 1}): random non-phone numerics (scores, percents, dates, counts) give 0 hits`, () => {
  const r = rng(SEED + 1);
  const int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
  const pick = (arr) => arr[int(0, arr.length - 1)];
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const gens = [
    () => `${int(0, 999)}/${int(1, 999)}`,
    () => `${int(0, 99)}.${String(int(0, 99)).padStart(2, '0')}%`,
    () => `${pick(MON)} ${int(1990, 2035)} – ${pick(MON)} ${int(1990, 2035)}`,
    () => `${int(1, 999)},${String(int(0, 999)).padStart(3, '0')}${pick(['+', ' files', ' days', ''])}`,
    () => `${int(1, 999)}K`,
    () => `${int(1990, 2035)}-${String(int(1, 12)).padStart(2, '0')}-${String(int(1, 28)).padStart(2, '0')}`,
    () => `now()+${int(0, 9999)}`,
    () => `currentTime + ${int(0, 9999)}`,
    () => `${int(1, 99)} runs of ${int(1, 99)}K days`,
    () => `${int(1, 9)}-${pick(['day', 'stage', 'person'])}`,
  ];
  const failures = [];
  for (let k = 0; k < 400; k++) {
    const text = `${pick(['reached', 'over', 'about', 'Sep'])} ${pick(gens)()}${pick(['', '.', ','])}`;
    const n = countPhoneAddress(text);
    if (n !== 0) failures.push(`${JSON.stringify(text)} -> ${JSON.stringify(findPhoneAddress(text))}`);
  }
  assert.deepEqual(failures, [], `seed ${SEED + 1}`);
});

test('T4 property: the whole site copy (fixture lines, tags, titles, meta) has 0 phone/address and 0 CJK hits', () => {
  const copy = loadCopy();
  const parts = [
    ...allExpectedLines(copy).map((x) => x.line),
    ...copy.projects.flatMap((p) => p.tags),
    ...copy.hero.buttons,
    ...Object.values(copy.sectionTitles),
    copy.meta.title,
    copy.meta.description,
  ];
  for (const joiner of ['\n', ' ']) {
    const text = parts.join(joiner);
    assert.equal(countPhoneAddress(text), 0, JSON.stringify(findPhoneAddress(text)));
    assert.deepEqual(findCJK(text), []);
  }
});

const cp = (n) => String.fromCodePoint(n);

test('T4 scanner: CJK class covers ideographs, CJK punctuation and full-width forms, not Latin punctuation used in the copy', () => {
  for (const code of [0x4e2d, 0x3400, 0x9fff, 0x3002, 0x3000, 0xff0c, 0xff08, 0xffef, 0x303f]) assert.equal(findCJK(`a${cp(code)}b`).length, 1, code.toString(16));
  for (const code of [0x2013, 0xb7, 0xa9, 0x7e, 0x2019, 0x22, 0x33ff, 0xa000, 0x2fff, 0xfeff, 0xfff0]) assert.equal(findCJK(`a${cp(code)}b`).length, 0, code.toString(16));
});

test('T4 scanner (plan v5/v6): out/_next/ JS is checked for Han only; every other file for the full CJK class', () => {
  const ideoSpace = `a${cp(0x3000)}b`;
  const cjkComma = `a${cp(0xff0c)}b`;
  const han = `a${cp(0x4e2d)}b`;
  for (const label of ['out/_next/static/chunks/abc123.js', 'out/_next/static/chunks/nested/x.JS']) {
    assert.ok(isFrameworkJs(label), label);
    assert.equal(findCJKForFile(label, ideoSpace).length, 0, `${label} U+3000`);
    assert.equal(findCJKForFile(label, cjkComma).length, 0, `${label} U+FF0C`);
    assert.equal(findCJKForFile(label, han).length, 1, `${label} U+4E2D`);
    assert.equal(findCJKForFile(label, `a${cp(0x3400)}b${cp(0x9fff)}c`).length, 2, `${label} Han range ends`);
  }
  for (const label of ['out/index.html', 'out/index.txt', 'out/_next/static/chunks/x.css', 'out/_next/static/x.json', 'out/app.js', 'src/content/site.ts', 'README.md', '.github/workflows/deploy.yml', 'out/_nextx/a.js', 'tests/t04_forbidden.test.mjs']) {
    assert.ok(!isFrameworkJs(label), label);
    assert.equal(findCJKForFile(label, ideoSpace).length, 1, `${label} U+3000`);
    assert.equal(findCJKForFile(label, cjkComma).length, 1, `${label} U+FF0C`);
    assert.equal(findCJKForFile(label, han).length, 1, `${label} U+4E2D`);
  }
});

test('T4 scanner (plan v6): href whitelist, href extraction and public/ file selection', () => {
  for (const ok of ['/', '/Yanjie_Wen_Resume.pdf', '#top', 'https://github.com/WYJ1213', 'mailto:someone@example.com', '//cdn.example.com/x.css']) assert.ok(hrefProtocolOk(ok), ok);
  for (const bad of ['sms:+14165550199', 'tel:4165550199', 'http://example.com', 'javascript:void(0)', 'ftp://x', '', 'data:text/html,x', 'HTTPS://x', ' https://x', 'about:blank']) assert.ok(!hrefProtocolOk(bad), bad);
  const html = '<html><head><link rel="icon" href="/favicon.ico"><script>var s = "<a href=\'sms:1\'>";</script></head>'
    + '<body><a href="sms:+14165550199">x</a><a data-x=1 href=\'mailto:a@b.c\'>m</a><a href="/a?x=1&amp;y=2">y</a></body></html>';
  assert.deepEqual(htmlHrefs(html), ['/favicon.ico', 'sms:+14165550199', 'mailto:a@b.c', '/a?x=1&y=2']);
  assert.equal(findPhoneAddress(htmlHrefs(html)[1]).phones.length, 1, 'phone inside an sms: href is found');
  for (const keep of ['humans.txt', '.nojekyll', 'robots.txt', 'a/b.svg', 'site.webmanifest']) assert.ok(isPublicHumanFile(keep), keep);
  for (const skip of ['headshot_800.jpg', 'favicon.ico', 'Yanjie_Wen_Resume.pdf', 'X.JPG', 'chibi/intel-sleepy.png', 'resume-preview.PNG', 'fonts/libre-baskerville-latin-400-normal.woff2']) assert.ok(!isPublicHumanFile(skip), skip);
  for (const keep of ['fonts/OFL.txt', 'a.png.txt', 'x.woff']) assert.ok(isPublicHumanFile(keep), keep);
});

test('T4 scanner (user-approved 2026-12-15, narrowed by R12): the postal-code rule skips only 6/8-digit hex colours after "#" and still finds postal codes', () => {
  for (const s of ['#B9C8D8', 'color: #B9C8D8;', 'fill="#E8D6B8"', 'stop-color:#D9C8A4', '#B9C8D8FF', 'a{color:#B9C8D8}']) assert.equal(findPhoneAddress(s).addresses.length, 0, `false positive: ${s}`);
  for (const s of ['M5S 1A1', 'M5S1A1', 'color: B9C8D8', 'Toronto, ON M5S-1A1', 'Unit #M5S 1A1', '#M5S1A1', '#M5S-1A1', '#B9C 8D8']) assert.equal(findPhoneAddress(s).addresses.length, 1, `not found: ${s}`);
});

test('T4 scanner: html human-text extraction drops script/style/tags and keeps alt/title/aria-label/meta content', () => {
  const html = '<html><head><meta name="d" content="m 416-555-0199"><style>.a{width:4165550199px}</style></head>'
    + '<body><script>var x="4165550199";</script><p title="t">Hi <b>there</b></p><img alt="A &amp; B" src="/x.jpg"><a aria-label="L">x</a></body></html>';
  const t = htmlHumanText(html);
  assert.ok(t.includes('Hi') && t.includes('there'));
  assert.ok(t.includes('A & B') && t.includes('\nt') && t.includes('L') && t.includes('m 416-555-0199'));
  assert.ok(!t.includes('var x') && !t.includes('width'));
  assert.equal(findPhoneAddress(t).phones.length, 1, 'only the meta content number should remain');
  assert.ok(hasTelLink('<a href="tel:+14165550199">x</a>'));
  assert.ok(!hasTelLink('<a href="mailto:a@b.c">x</a>'));
});

test('T4 scanner: forbidden-term matching is case-insensitive substring and reports only indexes', () => {
  const hits = findForbidden('Alpha beta GAMMA gammaray', ['gamma', 'delta', 'ALPHA']);
  assert.deepEqual(hits, [{ termIndex: 1, count: 2 }, { termIndex: 3, count: 1 }]);
  assert.throws(() => loadForbiddenTerms({}), /not set/);
  assert.throws(() => loadForbiddenTerms({ FORBIDDEN_TERMS_FILE: path.join(ROOT, 'tests', 'fixtures', 'does-not-exist.txt') }), /does not exist/);
});
