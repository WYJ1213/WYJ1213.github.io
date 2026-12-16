// T32 Resume and Contact fit on one screen (plan "Resume and Contact one screen", v1 plan, rows F1-F7, base bf331e2).
// ASCII only (tests/ must not contain CJK).
// Every case: load, html[data-js-ready="true"], document.fonts.ready, every img in main decoded, then 300 ms, then measure.
// Phone / tablet contexts: { isMobile: true, hasTouch: true, deviceScaleFactor: 2 }. Desktop contexts: viewport only.
//
// F1 one screen: /resume/ and /contact/ at the plan's phone portrait, iPad portrait and iPad landscape sizes:
//    documentElement.scrollHeight <= innerHeight + 1 (the message gives the overflow in px).
// F2 desktop unchanged: 1280x800, 1440x900, 1920x1080 (no isMobile / hasTouch): every element in main matching
//    MAIN_BLOCKS has the same visibility, rounded getBoundingClientRect (x, y, width, height) and computed font-size
//    as in tests/fixtures/t32_desktop_baseline.json (+/- 1 px). The fixture was generated on the base commit with
//      node tests/t32_fit_one_screen.test.mjs --write-baseline
//    (same measuring code as the test; never run this on a changed implementation).
// F3 font size: every visible element in main that directly holds non-empty text has computed font-size >= 13 px;
//    the only exception: its text is all upper case (text-transform uppercase, or letters with no lower case) and its
//    font-family contains "monospace" -> >= 11 px.
// F4 no overlap: the visible MAIN_BLOCKS elements do not intersect pairwise (an overlap of up to 1 px on either axis
//    is allowed; pairs where one contains the other in the DOM are not compared), and each has left >= -1 and
//    right <= innerWidth + 1.
// F5 iPad portrait fill: the lowest bottom edge (page coordinates, scrollY 0) of any visible element inside main is
//    >= 0.75 * innerHeight.
// F6 sizes that may scroll (320x568, 667x375, 844x390, 932x430): scrollWidth <= innerWidth + 1, F3 and F4.
// F7 contact links: inside main, exactly one link whose accessible name contains LinkedIn / GitHub / Resume; it is an
//    a.lk, visible, and points to the same place as before (linkedin.com/in/, github.com/, /resume/).
// X  extra checks beyond the plan's examples:
//    X1 seeded random sizes interpolated between neighbouring plan sizes (phone portrait, iPad portrait):
//       F1 + F3 + F4 + no horizontal overflow. Seed: env T32_SEED (default 20261216), printed in the test names.
//    X2 seeded random sizes 320-1199 wide, 360-1400 high (any orientation, phone/tablet context): F3 + F4 + no
//       horizontal overflow (no one-screen requirement).
//    X3 /contact/ with prefers-reduced-motion (the Morse line then shows the full code) at the 5 phone portrait
//       sizes: F1.
// Round 2 (plan section "round 1 review results and round 2 changes", rows R1, R3, R5, R6, coordinator round 2):
// F1b Safari visible sizes (browser bars subtracted) must fit one screen: the same F1 check at the listed phone and
//     iPad sizes (isMobile, hasTouch, dsf 2).
// X4  near-square portrait windows and a low landscape window (R3) must fit one screen: F1 check.
// C1  copy status (R5): navigator.clipboard.writeText is stubbed (addInitScript) to resolve or to reject; after a
//     click on "Copy address" the status text appears ("copied" on resolve, "selected" on reject: precondition).
//     While it shows: .cstat is visible with text; its box and its text box do not intersect any .mrow child by more
//     than 1 px on both axes; its box and its text box lie inside the .mail card (+/- 1 px); at the must-fit sizes
//     scrollHeight <= innerHeight + 1 as well.
// F7b phones: the LinkedIn / GitHub link cards keep the address text in their accessible name ("linkedin.com/in/",
//     "github.com/"), i.e. the address is at most visually hidden. iPad: the arrow svg at the right of each a.lk is
//     visible.
// W1  WebKit (playwright-core webkit, headless, launched the same way as tests/game/helpers/browser.mjs does for
//     NAVAL_BROWSER=webkit): F1 and F4 on both pages at 5 sizes. Not skipped: if WebKit cannot be launched the
//     tests fail with the launch error.
// Round 4 (plan section "round 2 review results and round 4 development changes", rows G1-G3, coordinator round 4):
// X5  seam regressions (isMobile, hasTouch, dsf 2): both pages fit one screen at the listed sizes; at the threshold
//     sizes 699x900, 700x900, 390x680, 390x681 and 1024x499 only "no horizontal overflow" is required.
// X6  grid sweep (Chromium, isMobile, hasTouch, dsf 2): phone portrait w 320-699 step 40, h 540-1000 step 40, w <= h;
//     tablet w 700-1400 step 80, h 500-1400 step 60. One context per page, resized with page.setViewportSize; after
//     each resize document.fonts.ready and 2 animation frames. Both pages: scrollHeight <= innerHeight + 1 and
//     scrollWidth <= innerWidth + 1. One test per page and group lists every failing size. X6 control: at 8 sample
//     sizes the resized context must measure the same as a fresh context (+/- 1 px), else the sweep is not valid.
// X7  vh fallback (static): every *.css in <dir>/_next/static/chunks/ that contains "#resume-page" or ".rgrid" is
//     parsed. For every declaration whose value uses svh (rules whose selectors all belong to another page's main,
//     #home-page / #harbour-page / #not-found-page, are left out and listed as diagnostics), each selector of that
//     rule must have, outside any @supports and under the same @media chain, an earlier declaration of the same
//     property whose value uses vh and no svh. <dir> is env T32_CSS_DIR (a directory laid out like out/), default out/.
import { test, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { webkit } from 'playwright-core';
import { makeSite, ROOT, OUT, PAGES, waitForJsReady, sleep, requireOut, startStaticServer, BROWSER_HELPERS } from './helpers/site.mjs';

const site = makeSite();
const FIXTURE = path.join(ROOT, 'tests', 'fixtures', 't32_desktop_baseline.json');
const PAGE_KEYS = ['resume', 'contact'];
const MOBILE = { isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const CONCURRENCY = 8;
const vpName = (vp) => `${vp.width}x${vp.height}`;
const sizes = (list) => list.map(([width, height]) => ({ width, height }));

// Plan F1.
const PHONE_PORTRAIT = sizes([[375, 667], [390, 844], [393, 852], [414, 896], [430, 932]]);
const IPAD_PORTRAIT = sizes([[768, 1024], [810, 1080], [820, 1180], [834, 1194], [1024, 1366]]);
const IPAD_LANDSCAPE = sizes([[1024, 768], [1180, 820], [1194, 834], [1366, 1024]]);
const F1_SIZES = [...PHONE_PORTRAIT, ...IPAD_PORTRAIT, ...IPAD_LANDSCAPE];
// Plan F2, F5, F6.
const DESKTOP = sizes([[1280, 800], [1440, 900], [1920, 1080]]);
const F5_SIZES = sizes([[768, 1024], [820, 1180], [834, 1194], [1024, 1366]]);
const F6_SIZES = sizes([[320, 568], [667, 375], [844, 390], [932, 430]]);
// Round 2 sizes (coordinator round 2, plan R1 / R3 / R5).
const F1B_SIZES = sizes([
  [375, 547], [390, 664], [393, 659], [428, 746], [430, 739],
  [768, 944], [810, 1000], [820, 1100], [834, 1114], [1024, 1286], [744, 1133], [744, 1053],
  [1024, 688], [1180, 740], [1194, 754], [1366, 944], [1133, 744], [1133, 664],
]);
const X4_SIZES = sizes([[700, 700], [700, 735], [750, 750], [750, 788], [800, 800], [800, 840], [884, 884], [1024, 600]]);
const C1_FIT = sizes([[375, 667], [375, 547], [390, 844], [768, 1024], [1180, 820], [1366, 1024]]);
const C1_SCROLL = sizes([[320, 568]]);
const F7B_PHONES = sizes([[320, 568], [375, 547], [375, 667], [430, 932]]);
const F7B_IPADS = sizes([[768, 1024], [1180, 820]]);
const W1_SIZES = sizes([[375, 667], [375, 547], [390, 664], [768, 1024], [1180, 820]]);
// Round 4 sizes (coordinator round 4, plan G1 / G2).
const X5_FIT = sizes([[680, 681], [660, 720], [690, 740], [660, 700], [550, 681], [580, 681], [699, 746], [760, 520],
  [1024, 520], [1024, 528], [780, 560], [720, 500], [700, 500], [1400, 520], [680, 700]]);
const X5_NOHSCROLL = sizes([[699, 900], [700, 900], [390, 680], [390, 681], [1024, 499]]);
const range = (a, b, step) => { const out = []; for (let v = a; v <= b; v += step) out.push(v); return out; };
const X6_PHONE = range(320, 699, 40).flatMap((w) => range(540, 1000, 40).filter((h) => w <= h).map((h) => ({ width: w, height: h })));
const X6_TABLET = range(700, 1400, 80).flatMap((w) => range(500, 1400, 60).map((h) => ({ width: w, height: h })));
const X6_CONTROL = sizes([[320, 540], [480, 700], [680, 1000], [640, 680], [700, 500], [1020, 680], [1340, 1400], [860, 1100]]);
const CSS_DIR = process.env.T32_CSS_DIR ? path.resolve(process.env.T32_CSS_DIR) : OUT;

// Plan F2 / F4 main blocks (PageHead badge, title, subtitle; preview; buttons; facts cards; chibi; mail card;
// lighthouse card; the three link cards; crew row).
const MAIN_BLOCKS = ['.badge', '.ph', '.sub', '.sheet-wrap', '.big', '.ghost', '.facts>div', '.chibi', '.mail', '.lamp', '.lk', '.crewrow'];

function openAt(key, viewport, { mobile = true, contextOptions = {} } = {}) {
  return site.open({ path: PAGES[key].path, viewport, contextOptions: { ...(mobile ? MOBILE : {}), ...contextOptions } });
}

async function settle(page) {
  await waitForJsReady(page, 10000);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.querySelectorAll('main img')].map((img) => (img.complete ? null : img.decode().catch(() => null))));
    window.scrollTo(0, 0);
  });
  await sleep(300);
}

// ---------- in-page measurements (run with page.evaluate) ----------

const MEASURE_ONE_SCREEN = () => ({
  sh: document.documentElement.scrollHeight,
  sw: document.documentElement.scrollWidth,
  ih: innerHeight,
  iw: innerWidth,
});

const MEASURE_BLOCKS = ([mainId, selectors]) => {
  window.scrollTo(0, 0);
  const main = document.getElementById(mainId);
  if (!main) return { error: `main#${mainId} not found` };
  const out = [];
  for (const sel of selectors) {
    [...main.querySelectorAll(sel)].forEach((el, i) => {
      const r = el.getBoundingClientRect();
      out.push({
        sel, i, vis: window.__visible(el),
        x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height),
        fs: parseFloat(getComputedStyle(el).fontSize),
      });
    });
  }
  return { blocks: out };
};

const MEASURE_FONTS = (mainId) => {
  const main = document.getElementById(mainId);
  if (!main) return { error: `main#${mainId} not found` };
  const els = new Map();
  const w = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const p = n.parentElement;
    if (!p || p.closest('script,style,noscript,template')) continue;
    const t = window.__norm(n.data);
    if (!t) continue;
    els.set(p, (els.get(p) ? els.get(p) + ' ' : '') + t);
  }
  const rows = [];
  for (const [el, text] of els) {
    if (!window.__visible(el)) continue;
    const cs = getComputedStyle(el);
    const fs = parseFloat(cs.fontSize);
    const hasLetters = /\p{L}/u.test(text);
    const upper = cs.textTransform === 'uppercase' || (hasLetters && text === text.toUpperCase() && text !== text.toLowerCase());
    const mono = /monospace/i.test(cs.fontFamily);
    const min = upper && mono ? 11 : 13;
    rows.push({ path: window.__path(el), text: text.slice(0, 40), fs, min, upper, mono, ok: fs >= min });
  }
  return { rows };
};

const MEASURE_OVERLAP = ([mainId, selectors]) => {
  const main = document.getElementById(mainId);
  if (!main) return { error: `main#${mainId} not found` };
  const seen = new Set();
  const items = [];
  for (const sel of selectors) {
    [...main.querySelectorAll(sel)].forEach((el, i) => {
      if (seen.has(el) || !window.__visible(el)) return;
      seen.add(el);
      const r = el.getBoundingClientRect();
      items.push({ el, label: `${sel}[${i}]`, l: r.left, t: r.top, r: r.right, b: r.bottom });
    });
  }
  const overlaps = [];
  for (let a = 0; a < items.length; a++) {
    for (let b = a + 1; b < items.length; b++) {
      const A = items[a], B = items[b];
      if (A.el.contains(B.el) || B.el.contains(A.el)) continue;
      const ox = Math.min(A.r, B.r) - Math.max(A.l, B.l);
      const oy = Math.min(A.b, B.b) - Math.max(A.t, B.t);
      if (ox > 1 && oy > 1) overlaps.push(`${A.label} x ${B.label} overlap ${ox.toFixed(1)}x${oy.toFixed(1)} px`);
    }
  }
  const outside = items.filter((it) => it.l < -1 || it.r > innerWidth + 1)
    .map((it) => `${it.label} left ${it.l.toFixed(1)} right ${it.r.toFixed(1)} (innerWidth ${innerWidth})`);
  return { count: items.length, labels: items.map((it) => it.label), overlaps, outside };
};

const MEASURE_FILL = (mainId) => {
  window.scrollTo(0, 0);
  const main = document.getElementById(mainId);
  if (!main) return { error: `main#${mainId} not found` };
  let bottom = -Infinity, who = null;
  for (const el of main.querySelectorAll('*')) {
    if (!window.__visible(el)) continue;
    const b = el.getBoundingClientRect().bottom + scrollY;
    if (b > bottom) { bottom = b; who = window.__path(el); }
  }
  return { bottom, who, ih: innerHeight };
};

// ---------- shared check bodies ----------

async function checkOneScreen(page, label) {
  const m = await page.evaluate(MEASURE_ONE_SCREEN);
  assert.ok(m.sh <= m.ih + 1,
    `F1 ${label}: scrollHeight ${m.sh} > innerHeight ${m.ih} + 1, over by ${m.sh - m.ih} px (innerWidth ${m.iw})`);
}

async function checkNoHScroll(page, label) {
  const m = await page.evaluate(MEASURE_ONE_SCREEN);
  assert.ok(m.sw <= m.iw + 1, `no horizontal overflow ${label}: scrollWidth ${m.sw} > innerWidth ${m.iw} + 1`);
}

async function checkFonts(page, key, label) {
  const r = await page.evaluate(MEASURE_FONTS, PAGES[key].main);
  assert.ok(!r.error, r.error);
  assert.ok(r.rows.length > 0, `F3 ${label}: precondition: no visible text found in main#${PAGES[key].main}`);
  const bad = r.rows.filter((x) => !x.ok);
  assert.equal(bad.length, 0, `F3 ${label}: ${bad.length} visible text element(s) below the minimum: ` +
    bad.map((x) => `${x.path} "${x.text}" ${x.fs}px < ${x.min}px (upper ${x.upper}, mono ${x.mono})`).join('; '));
}

async function checkOverlap(page, key, label) {
  const r = await page.evaluate(MEASURE_OVERLAP, [PAGES[key].main, MAIN_BLOCKS]);
  assert.ok(!r.error, r.error);
  assert.ok(r.count >= 4, `F4 ${label}: precondition: only ${r.count} visible main blocks found (${r.labels.join(' ')})`);
  assert.equal(r.overlaps.length, 0, `F4 ${label}: ${r.overlaps.length} overlapping pair(s): ${r.overlaps.join('; ')}`);
  assert.equal(r.outside.length, 0, `F4 ${label}: ${r.outside.length} block(s) outside the viewport width: ${r.outside.join('; ')}`);
}

// ---------- seeded random sizes (X1, X2) ----------

const SEED = Number.isFinite(Number(process.env.T32_SEED)) && process.env.T32_SEED !== undefined && process.env.T32_SEED !== ''
  ? Number(process.env.T32_SEED) >>> 0 : 20261216;
function mulberry32(a) {
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function between(list, rnd) {
  const sorted = [...list].sort((p, q) => p.width - q.width || p.height - q.height);
  const k = Math.floor(rnd() * (sorted.length - 1));
  const a = sorted[k], b = sorted[k + 1], t = rnd();
  return { width: Math.round(a.width + t * (b.width - a.width)), height: Math.round(a.height + t * (b.height - a.height)) };
}
const rnd = mulberry32(SEED);
const X1_SIZES = [
  ...Array.from({ length: 4 }, () => between(PHONE_PORTRAIT, rnd)),
  ...Array.from({ length: 2 }, () => between(IPAD_PORTRAIT, rnd)),
];
const X2_SIZES = Array.from({ length: 4 }, () => ({ width: 320 + Math.floor(rnd() * 880), height: 360 + Math.floor(rnd() * 1041) }));

// ---------- F2 baseline fixture ----------

async function measureDesktop() {
  const result = {};
  for (const key of PAGE_KEYS) {
    for (const vp of DESKTOP) {
      const { page, context } = await openAt(key, vp, { mobile: false });
      try {
        await settle(page);
        const r = await page.evaluate(MEASURE_BLOCKS, [PAGES[key].main, MAIN_BLOCKS]);
        if (r.error) throw new Error(r.error);
        result[`${PAGES[key].path} ${vpName(vp)}`] = r.blocks;
      } finally {
        await context.close();
      }
    }
  }
  return result;
}

// ---------- round 2 helpers ----------

// W1: one static server + one WebKit per file, started lazily (same launch as tests/game/helpers/browser.mjs).
function makeWebkitSite() {
  let starting = null;
  return {
    get() {
      requireOut();
      if (!starting) {
        starting = (async () => {
          const server = await startStaticServer(OUT);
          let browser;
          try { browser = await webkit.launch({ headless: true }); } catch (e) {
            await server.close();
            throw new Error(`W1: WebKit could not be launched (playwright-core webkit, headless): ${e.message}`);
          }
          return { server, browser };
        })();
        starting.catch(() => { starting = null; });
      }
      return starting;
    },
    async open(key, viewport) {
      const { server, browser } = await this.get();
      const context = await browser.newContext({ viewport, colorScheme: 'light', ...MOBILE });
      const page = await context.newPage();
      try {
        const resp = await page.goto(server.url + PAGES[key].path, { waitUntil: 'load' });
        if (!resp || resp.status() !== 200) throw new Error(`GET ${PAGES[key].path} returned ${resp ? resp.status() : 'no response'}`);
        await page.evaluate(BROWSER_HELPERS);
      } catch (e) {
        await context.close();
        throw e;
      }
      return { page, context };
    },
    async close() {
      if (!starting) return;
      const p = starting; starting = null;
      let s;
      try { s = await p; } catch { return; }
      await s.browser.close().catch(() => {});
      await s.server.close();
    },
  };
}

// C1: replace navigator.clipboard.writeText before any page script runs.
const CLIPBOARD_STUB = (mode) => {
  const writeText = mode === 'resolve'
    ? () => Promise.resolve()
    : () => Promise.reject(new DOMException('denied by test stub', 'NotAllowedError'));
  const fake = { writeText };
  try { Object.defineProperty(Navigator.prototype, 'clipboard', { configurable: true, get: () => fake }); } catch { /* fall through */ }
  try { Object.defineProperty(navigator, 'clipboard', { configurable: true, get: () => fake }); } catch { /* fall through */ }
};

const MEASURE_COPY_STATUS = async () => {
  const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
  await frame(); await frame();
  const st = document.querySelector('main .mail .cstat') || document.querySelector('main [data-copy-status]');
  const mail = document.querySelector('main .mail');
  if (!st || !mail) return { error: `missing ${st ? '' : '.cstat '}${mail ? '' : '.mail'}`.trim() };
  const box = (r) => ({ l: r.left, t: r.top, r: r.right, b: r.bottom });
  const range = document.createRange();
  range.selectNodeContents(st);
  const text = window.__norm(st.textContent);
  return {
    text,
    vis: window.__visible(st),
    st: box(st.getBoundingClientRect()),
    txt: box(range.getBoundingClientRect()),
    mail: box(mail.getBoundingClientRect()),
    buttons: [...document.querySelectorAll('main .mrow > *')].filter((el) => window.__visible(el))
      .map((el) => ({ label: `${el.tagName.toLowerCase()}.${[...el.classList].join('.')} "${window.__norm(el.textContent)}"`, ...box(el.getBoundingClientRect()) })),
    sh: document.documentElement.scrollHeight, ih: innerHeight, iw: innerWidth,
  };
};

async function checkCopyStatus(key, vp, mode, mustFit) {
  const label = `[/contact/ ${vpName(vp)} clipboard ${mode}]`;
  const { page, context } = await site.open({
    path: PAGES[key].path, viewport: vp, contextOptions: MOBILE,
    beforeGoto: (pg) => pg.addInitScript(CLIPBOARD_STUB, mode),
  });
  try {
    await settle(page);
    const button = page.locator(`#${PAGES[key].main}`).getByRole('button', { name: 'Copy address' });
    assert.equal(await button.count(), 1, `C1 precondition ${label}: expected one "Copy address" button in main`);
    await button.click();
    const want = mode === 'resolve' ? /copied/i : /selected/i;
    const t0 = Date.now();
    let txt = '';
    while (Date.now() - t0 < 1500) {
      txt = await page.evaluate(() => { const s = document.querySelector('main [data-copy-status]'); return s ? window.__norm(s.textContent) : ''; });
      if (txt) break;
      await sleep(25);
    }
    assert.ok(want.test(txt), `C1 precondition ${label}: status text "${txt}" does not match ${want} within 1500 ms (clipboard stub not effective?)`);
    const m = await page.evaluate(MEASURE_COPY_STATUS);
    assert.ok(!m.error, `C1 ${label}: ${m.error}`);
    assert.ok(m.buttons.length >= 2, `C1 precondition ${label}: only ${m.buttons.length} visible .mrow children`);
    const problems = [];
    if (!m.text) problems.push('status has no text at measuring time');
    if (!m.vis) problems.push('.cstat not visible');
    const fmtBox = (b) => `[${b.l.toFixed(1)}, ${b.t.toFixed(1)}, ${b.r.toFixed(1)}, ${b.b.toFixed(1)}]`;
    for (const [name, b] of [['.cstat box', m.st], ['status text', m.txt]]) {
      if (b.l < m.mail.l - 1 || b.t < m.mail.t - 1 || b.r > m.mail.r + 1 || b.b > m.mail.b + 1) {
        problems.push(`${name} ${fmtBox(b)} not inside .mail ${fmtBox(m.mail)}`);
      }
      for (const btn of m.buttons) {
        const ox = Math.min(b.r, btn.r) - Math.max(b.l, btn.l);
        const oy = Math.min(b.b, btn.b) - Math.max(b.t, btn.t);
        if (ox > 1 && oy > 1) problems.push(`${name} ${fmtBox(b)} overlaps ${btn.label} ${fmtBox(btn)} by ${ox.toFixed(1)}x${oy.toFixed(1)} px`);
      }
    }
    if (mustFit && m.sh > m.ih + 1) problems.push(`F1 with status shown: scrollHeight ${m.sh} > innerHeight ${m.ih} + 1, over by ${m.sh - m.ih} px`);
    assert.equal(problems.length, 0, `C1 ${label}: ${problems.join('; ')}`);
  } finally {
    await context.close();
  }
}

// ---------- round 4 helpers ----------

// X6: resize an open page and wait for fonts and two animation frames, then measure.
async function resizeAndMeasure(page, vp) {
  await page.setViewportSize(vp);
  return page.evaluate(async () => {
    await document.fonts.ready;
    const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
    await frame(); await frame();
    window.scrollTo(0, 0);
    return { sh: document.documentElement.scrollHeight, sw: document.documentElement.scrollWidth, ih: innerHeight, iw: innerWidth };
  });
}

// X7: minimal CSS parser for minified build output. Returns declarations in source order with their selector list
// and the chain of enclosing at-rule preludes. Handles strings, comments, parentheses, nested style rules (&).
export function parseCssDeclarations(css) {
  const decls = [];
  let i = 0;
  const n = css.length;
  const skipComment = () => { if (css[i] === '/' && css[i + 1] === '*') { const e = css.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; return true; } return false; };
  // Read until one of the stop characters at depth 0 (outside strings / parentheses / brackets). Returns [text, stopChar].
  const readUntil = (stops) => {
    let out = '';
    let depth = 0;
    while (i < n) {
      if (skipComment()) continue;
      const c = css[i];
      if (c === '"' || c === "'") {
        let j = i + 1;
        while (j < n && css[j] !== c) j += css[j] === '\\' ? 2 : 1;
        out += css.slice(i, j + 1); i = j + 1; continue;
      }
      if (c === '\\') { out += css.slice(i, i + 2); i += 2; continue; }
      if (c === '(' || c === '[') depth += 1;
      else if (c === ')' || c === ']') depth -= 1;
      else if (depth === 0 && stops.includes(c)) return [out, c];
      out += c; i += 1;
    }
    return [out, ''];
  };
  const splitTop = (sel) => {
    const parts = []; let depth = 0; let cur = '';
    for (const c of sel) {
      if (c === '(' || c === '[') depth += 1;
      if (c === ')' || c === ']') depth -= 1;
      if (c === ',' && depth === 0) { parts.push(cur); cur = ''; } else cur += c;
    }
    parts.push(cur);
    return parts.map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
  };
  const combine = (parents, sels) => {
    if (!parents) return sels;
    const out = [];
    for (const p of parents) for (const s of sels) out.push(s.includes('&') ? s.replace(/&/g, p) : `${p} ${s}`);
    return out;
  };
  const GROUP = /^@(media|supports|layer|container|scope|starting-style|document)\b/i;
  // Parse the content of a block. `sels` is the selector list of the enclosing style rule (null at top level / in
  // grouping at-rules).
  const block = (chain, sels) => {
    for (;;) {
      while (i < n && /\s/.test(css[i])) i += 1;
      if (skipComment()) continue;
      if (i >= n) return;
      if (css[i] === '}') { i += 1; return; }
      const [text, stop] = readUntil(sels ? [';', '{', '}'] : [';', '{', '}']);
      const t = text.trim();
      if (stop === '{') {
        i += 1;
        if (t.startsWith('@')) {
          if (GROUP.test(t)) block([...chain, t.replace(/\s+/g, ' ')], sels);
          else block([...chain, t.replace(/\s+/g, ' ')], ['<' + t.split(/\s/)[0] + '>']);
        } else {
          block(chain, combine(sels, splitTop(t)));
        }
      } else {
        if (stop === ';') i += 1;
        if (sels && t && !t.startsWith('@')) {
          const k = t.indexOf(':');
          if (k > 0) decls.push({ sels, prop: t.slice(0, k).trim().toLowerCase(), value: t.slice(k + 1).trim(), chain, idx: decls.length });
        }
        if (stop === '}') { i += 1; return; }
        if (stop === '') return;
      }
    }
  };
  block([], null);
  return decls;
}

const SVH = /[\d.]svh\b/i;
const PLAIN_VH = /[\d.]vh\b/i;
const OTHER_PAGE = /^:?(?:is\()?#(home-page|harbour-page|not-found-page)\b/;
export function findMissingVhFallbacks(css) {
  const decls = parseCssDeclarations(css);
  const isSupports = (p) => /^@supports\b/i.test(p);
  const media = (d) => d.chain.filter((p) => !isSupports(p)).join(' >> ');
  const missing = [];
  const excluded = [];
  let checked = 0;
  for (const d of decls) {
    if (!SVH.test(d.value)) continue;
    if (d.sels.every((s) => OTHER_PAGE.test(s))) { excluded.push(`${d.sels.join(',')} { ${d.prop}: ${d.value} }`); continue; }
    checked += 1;
    for (const sel of d.sels) {
      const ok = decls.some((f) => f.idx < d.idx && f.prop === d.prop && f.sels.includes(sel) && !f.chain.some(isSupports)
        && media(f) === media(d) && PLAIN_VH.test(f.value) && !SVH.test(f.value));
      if (!ok) {
        const where = d.chain.length ? ` in ${d.chain.join(' >> ')}` : '';
        missing.push(`${sel} { ${d.prop}: ${d.value} }${where}`);
      }
    }
  }
  return { missing, excluded, checked, total: decls.length };
}

if (process.argv.includes('--write-baseline')) {
  // Fixture generation mode (plain `node`, not `node --test`): measure the current build and write the fixture.
  let base = 'unknown';
  try { base = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim(); } catch { /* keep unknown */ }
  try {
    const pages = await measureDesktop();
    const doc = {
      note: 'T32 F2 desktop baseline: rounded getBoundingClientRect and computed font-size of main blocks; generated by node tests/t32_fit_one_screen.test.mjs --write-baseline on the base commit',
      base, selectors: MAIN_BLOCKS, viewports: DESKTOP.map(vpName), pages,
    };
    fs.writeFileSync(FIXTURE, JSON.stringify(doc, null, 1) + '\n');
    console.log(`wrote ${FIXTURE} (base ${base})`);
  } finally {
    await site.close();
  }
} else {
  after(() => site.close());

  describe('T32 F1 one screen (phone portrait, iPad portrait and landscape)', { concurrency: CONCURRENCY }, () => {
    for (const key of PAGE_KEYS) for (const vp of F1_SIZES) {
      test(`T32 F1 [${PAGES[key].path} ${vpName(vp)}] scrollHeight <= innerHeight + 1`, async () => {
        const { page, context } = await openAt(key, vp);
        try {
          await settle(page);
          await checkOneScreen(page, `[${PAGES[key].path} ${vpName(vp)}]`);
        } finally {
          await context.close();
        }
      });
    }
  });

  describe('T32 F2 desktop layout unchanged against the base fixture', { concurrency: CONCURRENCY }, () => {
    for (const key of PAGE_KEYS) for (const vp of DESKTOP) {
      test(`T32 F2 [${PAGES[key].path} ${vpName(vp)}] main blocks: visibility, rect and font-size within 1 px of the base`, async () => {
        assert.ok(fs.existsSync(FIXTURE), `precondition: fixture ${FIXTURE} is missing`);
        const fixture = JSON.parse(fs.readFileSync(FIXTURE, 'utf8'));
        const expected = fixture.pages[`${PAGES[key].path} ${vpName(vp)}`];
        assert.ok(Array.isArray(expected) && expected.length > 0, `precondition: fixture has no entry for ${PAGES[key].path} ${vpName(vp)}`);
        const { page, context } = await openAt(key, vp, { mobile: false });
        try {
          await settle(page);
          const r = await page.evaluate(MEASURE_BLOCKS, [PAGES[key].main, MAIN_BLOCKS]);
          assert.ok(!r.error, r.error);
          const diffs = [];
          const id = (b) => `${b.sel}[${b.i}]`;
          const actual = new Map(r.blocks.map((b) => [id(b), b]));
          const exp = new Map(expected.map((b) => [id(b), b]));
          for (const k of actual.keys()) if (!exp.has(k)) diffs.push(`${k} is new (not in the base)`);
          for (const [k, e] of exp) {
            const a = actual.get(k);
            if (!a) { diffs.push(`${k} missing (base has it)`); continue; }
            if (a.vis !== e.vis) diffs.push(`${k} visible ${a.vis}, base ${e.vis}`);
            for (const f of ['x', 'y', 'w', 'h', 'fs']) {
              if (Math.abs(a[f] - e[f]) > 1) diffs.push(`${k} ${f} ${a[f]}, base ${e[f]}`);
            }
          }
          assert.equal(diffs.length, 0, `F2 [${PAGES[key].path} ${vpName(vp)}] ${diffs.length} difference(s) from the base: ${diffs.join('; ')}`);
        } finally {
          await context.close();
        }
      });
    }
  });

  describe('T32 F3 minimum font size', { concurrency: CONCURRENCY }, () => {
    for (const key of PAGE_KEYS) {
      for (const vp of F1_SIZES) {
        test(`T32 F3 [${PAGES[key].path} ${vpName(vp)} mobile] visible text >= 13 px (upper-case monospace >= 11 px)`, async () => {
          const { page, context } = await openAt(key, vp);
          try { await settle(page); await checkFonts(page, key, `[${PAGES[key].path} ${vpName(vp)}]`); } finally { await context.close(); }
        });
      }
      for (const vp of DESKTOP) {
        test(`T32 F3 [${PAGES[key].path} ${vpName(vp)} desktop] visible text >= 13 px (upper-case monospace >= 11 px)`, async () => {
          const { page, context } = await openAt(key, vp, { mobile: false });
          try { await settle(page); await checkFonts(page, key, `[${PAGES[key].path} ${vpName(vp)}]`); } finally { await context.close(); }
        });
      }
    }
  });

  describe('T32 F4 main blocks do not overlap and stay inside the viewport width', { concurrency: CONCURRENCY }, () => {
    for (const key of PAGE_KEYS) {
      for (const vp of F1_SIZES) {
        test(`T32 F4 [${PAGES[key].path} ${vpName(vp)} mobile] no overlapping main blocks, all within [-1, innerWidth + 1]`, async () => {
          const { page, context } = await openAt(key, vp);
          try { await settle(page); await checkOverlap(page, key, `[${PAGES[key].path} ${vpName(vp)}]`); } finally { await context.close(); }
        });
      }
      for (const vp of DESKTOP) {
        test(`T32 F4 [${PAGES[key].path} ${vpName(vp)} desktop] no overlapping main blocks, all within [-1, innerWidth + 1]`, async () => {
          const { page, context } = await openAt(key, vp, { mobile: false });
          try { await settle(page); await checkOverlap(page, key, `[${PAGES[key].path} ${vpName(vp)}]`); } finally { await context.close(); }
        });
      }
    }
  });

  describe('T32 F5 iPad portrait: content fills at least 75% of the viewport height', { concurrency: CONCURRENCY }, () => {
    for (const key of PAGE_KEYS) for (const vp of F5_SIZES) {
      test(`T32 F5 [${PAGES[key].path} ${vpName(vp)}] lowest visible element in main ends at >= 0.75 * innerHeight`, async () => {
        const { page, context } = await openAt(key, vp);
        try {
          await settle(page);
          const r = await page.evaluate(MEASURE_FILL, PAGES[key].main);
          assert.ok(!r.error, r.error);
          assert.ok(Number.isFinite(r.bottom), `F5 precondition: no visible element in main#${PAGES[key].main}`);
          assert.ok(r.bottom >= 0.75 * r.ih,
            `F5 [${PAGES[key].path} ${vpName(vp)}]: content bottom ${r.bottom.toFixed(1)} < 0.75 * innerHeight ${r.ih} = ${(0.75 * r.ih).toFixed(1)}, short by ${(0.75 * r.ih - r.bottom).toFixed(1)} px (lowest: ${r.who})`);
        } finally {
          await context.close();
        }
      });
    }
  });

  describe('T32 F6 sizes allowed to scroll: no horizontal overflow, F3, F4', { concurrency: CONCURRENCY }, () => {
    for (const key of PAGE_KEYS) for (const vp of F6_SIZES) {
      test(`T32 F6 [${PAGES[key].path} ${vpName(vp)}] no horizontal overflow, font sizes (F3), no overlap (F4)`, async () => {
        const { page, context } = await openAt(key, vp);
        try {
          await settle(page);
          const label = `[${PAGES[key].path} ${vpName(vp)}]`;
          await checkNoHScroll(page, `F6 ${label}`);
          await checkFonts(page, key, label);
          await checkOverlap(page, key, label);
        } finally {
          await context.close();
        }
      });
    }
  });

  const F7_CASES = [
    { vp: { width: 320, height: 568 }, mobile: true },
    { vp: { width: 375, height: 667 }, mobile: true },
    { vp: { width: 834, height: 1194 }, mobile: true },
    { vp: { width: 1180, height: 820 }, mobile: true },
    { vp: { width: 1280, height: 800 }, mobile: false },
  ];
  const F7_LINKS = [
    { name: /LinkedIn/, href: /^https:\/\/linkedin\.com\/in\// },
    { name: /GitHub/, href: /^https:\/\/github\.com\// },
    { name: /Resume/, href: /^\/resume\/?$/ },
  ];
  describe('T32 F7 contact link cards keep their accessible names', { concurrency: CONCURRENCY }, () => {
    for (const { vp, mobile } of F7_CASES) {
      test(`T32 F7 [/contact/ ${vpName(vp)} ${mobile ? 'mobile' : 'desktop'}] LinkedIn, GitHub, Resume links: one each in main, a.lk, visible, same target`, async () => {
        const { page, context } = await openAt('contact', vp, { mobile });
        try {
          await settle(page);
          const main = page.locator(`#${PAGES.contact.main}`);
          const problems = [];
          for (const { name, href } of F7_LINKS) {
            const link = main.getByRole('link', { name });
            const n = await link.count();
            if (n !== 1) { problems.push(`${name}: ${n} links in main (expected 1)`); continue; }
            const info = await link.evaluate((a) => ({ lk: a.classList.contains('lk'), href: a.getAttribute('href') }));
            if (!info.lk) problems.push(`${name}: the matching link is not a.lk`);
            if (!(await link.isVisible())) problems.push(`${name}: link not visible`);
            if (!href.test(info.href || '')) problems.push(`${name}: href ${info.href} does not match ${href}`);
          }
          assert.equal(problems.length, 0, `F7 [/contact/ ${vpName(vp)}]: ${problems.join('; ')}`);
        } finally {
          await context.close();
        }
      });
    }
  });

  describe(`T32 X1 seeded sizes between plan sizes (seed ${SEED}): F1, F3, F4, no horizontal overflow`, { concurrency: CONCURRENCY }, () => {
    for (const key of PAGE_KEYS) for (const vp of X1_SIZES) {
      test(`T32 X1 seed ${SEED} [${PAGES[key].path} ${vpName(vp)}] one screen, font sizes, no overlap, no horizontal overflow`, async () => {
        const { page, context } = await openAt(key, vp);
        try {
          await settle(page);
          const label = `[${PAGES[key].path} ${vpName(vp)} seed ${SEED}]`;
          await checkOneScreen(page, label);
          await checkNoHScroll(page, `X1 ${label}`);
          await checkFonts(page, key, label);
          await checkOverlap(page, key, label);
        } finally {
          await context.close();
        }
      });
    }
  });

  describe(`T32 X2 seeded random sizes 320-1199 wide (seed ${SEED}): F3, F4, no horizontal overflow`, { concurrency: CONCURRENCY }, () => {
    for (const key of PAGE_KEYS) for (const vp of X2_SIZES) {
      test(`T32 X2 seed ${SEED} [${PAGES[key].path} ${vpName(vp)}] font sizes, no overlap, no horizontal overflow`, async () => {
        const { page, context } = await openAt(key, vp);
        try {
          await settle(page);
          const label = `[${PAGES[key].path} ${vpName(vp)} seed ${SEED}]`;
          await checkNoHScroll(page, `X2 ${label}`);
          await checkFonts(page, key, label);
          await checkOverlap(page, key, label);
        } finally {
          await context.close();
        }
      });
    }
  });

  describe('T32 X3 /contact/ with reduced motion (full Morse line) still fits one screen on phones', { concurrency: CONCURRENCY }, () => {
    for (const vp of PHONE_PORTRAIT) {
      test(`T32 X3 [/contact/ ${vpName(vp)} reduced motion] scrollHeight <= innerHeight + 1`, async () => {
        const { page, context } = await openAt('contact', vp, { contextOptions: { reducedMotion: 'reduce' } });
        try {
          await settle(page);
          await checkOneScreen(page, `[/contact/ ${vpName(vp)} reduced motion]`);
        } finally {
          await context.close();
        }
      });
    }
  });

  // ---------- round 2 ----------

  describe('T32 F1b Safari visible sizes (browser bars subtracted) fit one screen', { concurrency: CONCURRENCY }, () => {
    for (const key of PAGE_KEYS) for (const vp of F1B_SIZES) {
      test(`T32 F1b [${PAGES[key].path} ${vpName(vp)}] scrollHeight <= innerHeight + 1`, async () => {
        const { page, context } = await openAt(key, vp);
        try {
          await settle(page);
          await checkOneScreen(page, `[${PAGES[key].path} ${vpName(vp)} Safari visible]`);
        } finally {
          await context.close();
        }
      });
    }
  });

  describe('T32 X4 near-square and low landscape windows fit one screen', { concurrency: CONCURRENCY }, () => {
    for (const key of PAGE_KEYS) for (const vp of X4_SIZES) {
      test(`T32 X4 [${PAGES[key].path} ${vpName(vp)}] scrollHeight <= innerHeight + 1`, async () => {
        const { page, context } = await openAt(key, vp);
        try {
          await settle(page);
          await checkOneScreen(page, `[${PAGES[key].path} ${vpName(vp)} X4]`);
        } finally {
          await context.close();
        }
      });
    }
  });

  describe('T32 C1 copy status: visible, inside the mail card, clear of the buttons, page still fits', { concurrency: CONCURRENCY }, () => {
    for (const mode of ['resolve', 'reject']) {
      for (const vp of C1_FIT) {
        test(`T32 C1 [/contact/ ${vpName(vp)} clipboard ${mode}] status visible with text, inside .mail, no overlap with .mrow buttons, scrollHeight <= innerHeight + 1`, async () => {
          await checkCopyStatus('contact', vp, mode, true);
        });
      }
      for (const vp of C1_SCROLL) {
        test(`T32 C1 [/contact/ ${vpName(vp)} clipboard ${mode}] status visible with text, inside .mail, no overlap with .mrow buttons (may scroll)`, async () => {
          await checkCopyStatus('contact', vp, mode, false);
        });
      }
    }
  });

  describe('T32 F7b link cards: address stays in the accessible name on phones, arrow visible on iPad', { concurrency: CONCURRENCY }, () => {
    const NAMES = [
      { label: 'LinkedIn', addr: /linkedin\.com\/in\//, href: /^https:\/\/linkedin\.com\/in\// },
      { label: 'GitHub', addr: /github\.com\//, href: /^https:\/\/github\.com\// },
    ];
    for (const vp of F7B_PHONES) {
      test(`T32 F7b [/contact/ ${vpName(vp)} mobile] LinkedIn / GitHub a.lk accessible names contain the address text`, async () => {
        const { page, context } = await openAt('contact', vp);
        try {
          await settle(page);
          const main = page.locator(`#${PAGES.contact.main}`);
          const problems = [];
          for (const { label, addr, href } of NAMES) {
            const link = main.getByRole('link', { name: addr });
            const n = await link.count();
            if (n !== 1) { problems.push(`${label}: ${n} links in main whose accessible name matches ${addr} (expected 1)`); continue; }
            const info = await link.evaluate((a) => ({ lk: a.classList.contains('lk'), href: a.getAttribute('href') }));
            if (!info.lk) problems.push(`${label}: the link whose name matches ${addr} is not a.lk`);
            if (!href.test(info.href || '')) problems.push(`${label}: href ${info.href} does not match ${href}`);
            const named = await main.getByRole('link', { name: new RegExp(label) }).count();
            if (named !== 1) problems.push(`${label}: ${named} links in main named ${label} (expected 1)`);
          }
          assert.equal(problems.length, 0, `F7b [/contact/ ${vpName(vp)}]: ${problems.join('; ')}`);
        } finally {
          await context.close();
        }
      });
    }
    for (const vp of F7B_IPADS) {
      test(`T32 F7b [/contact/ ${vpName(vp)} iPad] the arrow svg at the right of each a.lk is visible`, async () => {
        const { page, context } = await openAt('contact', vp);
        try {
          await settle(page);
          const r = await page.evaluate((id) => [...document.querySelectorAll(`#${id} a.lk`)].map((a) => {
            const svg = a.querySelector(':scope > svg:last-child');
            const name = window.__norm((a.querySelector('b') || a).textContent);
            if (!svg) return { name, ok: false, why: 'no svg:last-child' };
            const s = svg.getBoundingClientRect(), b = a.getBoundingClientRect();
            const inside = s.left >= b.left - 1 && s.right <= b.right + 1 && s.top >= b.top - 1 && s.bottom <= b.bottom + 1;
            return { name, ok: window.__visible(svg) && inside, why: `visible ${window.__visible(svg)}, inside the card ${inside}, size ${s.width.toFixed(1)}x${s.height.toFixed(1)}` };
          }), PAGES.contact.main);
          assert.equal(r.length, 3, `F7b precondition [/contact/ ${vpName(vp)}]: expected 3 a.lk, found ${r.length}`);
          const bad = r.filter((x) => !x.ok);
          assert.equal(bad.length, 0, `F7b [/contact/ ${vpName(vp)}]: arrow not visible on ${bad.map((x) => `${x.name} (${x.why})`).join('; ')}`);
        } finally {
          await context.close();
        }
      });
    }
  });

  const wk = makeWebkitSite();
  after(() => wk.close());
  describe('T32 W1 WebKit: one screen (F1) and no overlap (F4)', { concurrency: 4 }, () => {
    for (const key of PAGE_KEYS) for (const vp of W1_SIZES) {
      test(`T32 W1 [${PAGES[key].path} ${vpName(vp)} webkit] scrollHeight <= innerHeight + 1; main blocks do not overlap and stay inside the viewport width`, async () => {
        const { page, context } = await wk.open(key, vp);
        try {
          await settle(page);
          const label = `[${PAGES[key].path} ${vpName(vp)} webkit]`;
          let f1Err = null;
          try { await checkOneScreen(page, label); } catch (e) { f1Err = e; }
          await checkOverlap(page, key, label);
          if (f1Err) throw f1Err;
        } finally {
          await context.close();
        }
      });
    }
  });

  // ---------- round 4 ----------

  describe('T32 X5 seam regressions (G1 / G2): must fit one screen; threshold sizes: no horizontal overflow', { concurrency: CONCURRENCY }, () => {
    for (const key of PAGE_KEYS) {
      for (const vp of X5_FIT) {
        test(`T32 X5 [${PAGES[key].path} ${vpName(vp)}] scrollHeight <= innerHeight + 1`, async () => {
          const { page, context } = await openAt(key, vp);
          try {
            await settle(page);
            await checkOneScreen(page, `[${PAGES[key].path} ${vpName(vp)} X5]`);
          } finally {
            await context.close();
          }
        });
      }
      for (const vp of X5_NOHSCROLL) {
        test(`T32 X5 [${PAGES[key].path} ${vpName(vp)} threshold] no horizontal overflow (one screen not required)`, async () => {
          const { page, context } = await openAt(key, vp);
          try {
            await settle(page);
            await checkNoHScroll(page, `X5 [${PAGES[key].path} ${vpName(vp)}]`);
          } finally {
            await context.close();
          }
        });
      }
    }
  });

  describe('T32 X6 grid sweep (one context per page, setViewportSize)', { concurrency: 4 }, () => {
    for (const key of PAGE_KEYS) {
      test(`T32 X6 control [${PAGES[key].path}] resized context measures the same as a fresh context at ${X6_CONTROL.length} sizes (+/- 1 px)`, async () => {
        const first = X6_CONTROL[0];
        const { page, context } = await openAt(key, first);
        const diffs = [];
        try {
          await settle(page);
          for (const vp of X6_CONTROL.slice(1).concat([first])) {
            const a = await resizeAndMeasure(page, vp);
            const fresh = await openAt(key, vp);
            try {
              await settle(fresh.page);
              const b = await fresh.page.evaluate(MEASURE_ONE_SCREEN);
              for (const f of ['sh', 'sw', 'ih', 'iw']) if (Math.abs(a[f] - b[f]) > 1) diffs.push(`${vpName(vp)} ${f}: resized ${a[f]}, fresh ${b[f]}`);
            } finally {
              await fresh.context.close();
            }
          }
        } finally {
          await context.close();
        }
        assert.equal(diffs.length, 0, `X6 control [${PAGES[key].path}]: setViewportSize measurements differ from fresh contexts, the X6 sweep is not valid: ${diffs.join('; ')}`);
      });
      for (const [group, list] of [['phone portrait', X6_PHONE], ['tablet', X6_TABLET]]) {
        test(`T32 X6 [${PAGES[key].path} ${group}, ${list.length} sizes] every size: scrollHeight <= innerHeight + 1 and scrollWidth <= innerWidth + 1`, async (t) => {
          const { page, context } = await openAt(key, list[0]);
          const fails = [];
          try {
            await settle(page);
            for (const vp of list) {
              const m = await resizeAndMeasure(page, vp);
              const bad = [];
              if (m.ih !== vp.height || m.iw !== vp.width) bad.push(`precondition: innerWidth x innerHeight ${m.iw}x${m.ih}`);
              if (m.sh > m.ih + 1) bad.push(`over by ${m.sh - m.ih} px`);
              if (m.sw > m.iw + 1) bad.push(`horizontal overflow ${m.sw - m.iw} px`);
              if (bad.length) fails.push(`${vpName(vp)} ${bad.join(', ')}`);
            }
          } finally {
            await context.close();
          }
          t.diagnostic(`X6 [${PAGES[key].path} ${group}] ${list.length - fails.length}/${list.length} sizes pass`);
          assert.equal(fails.length, 0, `X6 [${PAGES[key].path} ${group}] ${fails.length} of ${list.length} sizes fail: ${fails.join('; ')}`);
        });
      }
    }
  });

  describe('T32 X7 vh fallback for every svh declaration in the built CSS (static)', () => {
    test(`T32 X7 [${path.relative(ROOT, CSS_DIR) || CSS_DIR}] each svh declaration has an earlier vh declaration (same selector, property and @media chain) outside @supports`, (t) => {
      const dir = path.join(CSS_DIR, '_next', 'static', 'chunks');
      assert.ok(fs.existsSync(dir), `X7 precondition: ${dir} does not exist (build first, or set T32_CSS_DIR to a directory laid out like out/)`);
      const files = fs.readdirSync(dir).filter((f) => f.endsWith('.css'))
        .map((f) => ({ f, css: fs.readFileSync(path.join(dir, f), 'utf8') }))
        .filter(({ css }) => css.includes('#resume-page') || css.includes('.rgrid'));
      assert.ok(files.length > 0, `X7 precondition: no css file in ${dir} contains "#resume-page" or ".rgrid"`);
      const problems = [];
      for (const { f, css } of files) {
        const r = findMissingVhFallbacks(css);
        t.diagnostic(`X7 ${f}: ${r.total} declarations, ${r.checked} with svh checked, ${r.excluded.length} left out (other pages): ${r.excluded.join(' | ') || 'none'}`);
        for (const m of r.missing) problems.push(`${f}: ${m}`);
      }
      assert.equal(problems.length, 0, `X7: ${problems.length} svh declaration(s) without a vh fallback outside @supports: ${problems.join('; ')}`);
    });

    test('T32 X7 self-check: the parser flags an svh-only declaration and accepts the usual fallback patterns', () => {
      const bad = findMissingVhFallbacks('@media (min-width:700px){#resume-page .rgrid{grid-template-columns:clamp(210px,77.3svh - 255.09px,46%) minmax(0,1fr)}}');
      assert.equal(bad.missing.length, 1, `expected 1 missing fallback, got ${JSON.stringify(bad)}`);
      const sameRule = findMissingVhFallbacks('.a{height:100vh;height:100svh}');
      assert.equal(sameRule.missing.length, 0, `same-rule fallback not accepted: ${JSON.stringify(sameRule)}`);
      const supports = findMissingVhFallbacks('@media (max-width:1199px){.a,.b{min-height:36vh}@supports (height:1svh){.a,.b{min-height:36svh}}}');
      assert.equal(supports.missing.length, 0, `@supports pattern not accepted: ${JSON.stringify(supports)}`);
      const otherMedia = findMissingVhFallbacks('.a{height:10vh}@media (max-width:600px){@supports (height:1svh){.a{height:10svh}}}');
      assert.equal(otherMedia.missing.length, 1, `fallback under a different @media chain wrongly accepted: ${JSON.stringify(otherMedia)}`);
      const after = findMissingVhFallbacks('@supports (height:1svh){.a{height:10svh}}.a{height:10vh}');
      assert.equal(after.missing.length, 1, `fallback after the svh declaration wrongly accepted: ${JSON.stringify(after)}`);
      const partial = findMissingVhFallbacks('.a{height:10vh}@supports (height:1svh){.a,.b{height:10svh}}');
      assert.deepEqual(partial.missing, ['.b { height: 10svh } in @supports (height:1svh)'], `per-selector check: ${JSON.stringify(partial)}`);
      const other = findMissingVhFallbacks('#not-found-page{min-height:calc(100svh - 100px)}');
      assert.equal(other.missing.length, 0, 'other-page rule should be left out');
      assert.equal(other.excluded.length, 1, 'other-page rule should be listed as left out');
      const str = findMissingVhFallbacks('.q:before{content:"a;b{c}"}.x{height:5vh}.x{height:5svh}');
      assert.equal(str.missing.length, 0, `string handling: ${JSON.stringify(str)}`);
    });
  });
}
