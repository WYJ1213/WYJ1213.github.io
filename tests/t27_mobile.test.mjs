// T27 mobile (plan v2-6 T27 row, user 2026-12-15 "mobile adaptation"). Phone contexts: isMobile, hasTouch,
// deviceScaleFactor 3. The same options are used for the 768x1024 tablet viewport (TEST_RECORD I19).
// (1) 5 pages x the M3 device table (34 sizes): no horizontal scroll; the 4 nav links visible (T2 rule 4).
// (2) 5 pages x the M3 device table: every visible a / button box >= 24 x 24 px, except inline text links (parent <p>
//     with text on both sides). M3: width < 1024 isMobile + hasTouch (+ deviceScaleFactor 3), width >= 1024 hasTouch only.
// (3) 375x812 taps with page.tap(): Off duty radar chibi, console card -> /harbour/, nav Contact -> /contact/,
//     Contact copy success (T15 (1)) by tap.
// (4) 375x812: no svg[data-viola]; no carrier button (R18); radar canvas width <= 750; home porthole top >= bottom of the
//     last a[data-cta]; T6 first-screen rule.
// (5) 812x375: h1 visible; 0 pageerror; home scrolls down to footer#contact (only the home page has a footer, 4.2).
// (9) plan rows M2 and M3: 5 pages x the M3 device table: at every stop (each half viewport height, last stop at the
//     bottom) 4 samples of documentElement.scrollWidth about 300 ms apart (M3 allows 4 instead of 8) are all <= the
//     viewport width, and after scrollTo(50, scrollY) scrollX is 0 (instant scrolling, read 100 ms later; I31).
// (10) review round 2 row V4: 5 pages x the M3 device table: no word inside a visible h1, h2 or h3 is split across
//     lines. A word is a maximal run of letters, digits and apostrophes inside one text node (I33); its
//     Range.getClientRects() (non-empty rects) must all lie on one line (tops within 2 px). Review round 3 row W2:
//     every non-empty text rect of the heading lies horizontally inside its content box (+/- 1 px; the vertical
//     direction is not checked, plan correction after W2), and for a heading inside a
//     section head (`.sh` or header[data-section-head]) no text rect overlaps a `.chibi` / button[data-chibi] or a
//     [data-badge] in the same head (I37).
// Items (1), (2), (9) and (10) run 8 tests at a time (describe concurrency), each in its own browser context.
import { test, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeSite, loadCopy, PAGES, FIVE_PAGES, waitForJsReady, pollUntil, sleep } from './helpers/site.mjs';

const copy = loadCopy();
const site = makeSite();
after(() => site.close());

const MOBILE = { isMobile: true, hasTouch: true, deviceScaleFactor: 3 };
const PORTRAIT = { width: 375, height: 812 };
const LANDSCAPE = { width: 812, height: 375 };
const TABLET = { width: 768, height: 1024 };
const vpName = (vp) => `${vp.width}x${vp.height}`;
// Plan row M3 device table (34 sizes, CSS px), in the plan's order.
const DEVICE_TABLE = [
  [320, 568], [360, 800], [375, 667], [375, 812], [390, 844], [402, 874], [412, 915], [420, 912], [430, 932], [440, 956], [466, 678],
  [344, 882], [411, 900], [425, 949], [437, 944],
  [791, 820], [813, 747], [875, 971],
  [667, 375], [812, 375], [956, 440], [890, 626], [626, 890],
  [507, 1133], [744, 1133], [768, 1024], [820, 1180], [834, 1210], [1024, 1366], [1032, 1376],
  [1133, 744], [1180, 820], [1210, 834], [1376, 1032],
].map(([width, height]) => ({ width, height }));
const DEVICE_CONCURRENCY = 8;
const kindOf = (vp) => (vp.width < 1024 ? 'mobile' : 'touch');

// M3: width < 1024 -> phone/tablet context (isMobile, hasTouch, deviceScaleFactor 3); >= 1024 -> hasTouch only.
function openDevice(path, viewport) {
  return viewport.width < 1024 ? openMobile(path, viewport) : site.open({ path, viewport, contextOptions: { hasTouch: true } });
}

function openMobile(path, viewport, extra = {}) {
  const errors = [];
  return site.open({
    path,
    viewport,
    contextOptions: { ...MOBILE, ...(extra.contextOptions || {}) },
    beforeGoto: async (p) => { p.on('pageerror', (e) => errors.push(String(e && e.message ? e.message : e))); },
  }).then((r) => ({ ...r, errors }));
}

// (1)
describe('T27 (1) M3 device table', { concurrency: DEVICE_CONCURRENCY }, () => {
for (const vp of DEVICE_TABLE) for (const key of FIVE_PAGES) {
  test(`T27 (1) [${PAGES[key].path} ${vpName(vp)} ${kindOf(vp)}] no horizontal scroll, the 4 nav links visible (no collapsed menu), and every visible text element, a, button and img has its box within [-1, innerWidth + 1] (R14, V11)`, async () => {
    const { page, context } = await openDevice(PAGES[key].path, vp);
    try {
      await waitForJsReady(page, 5000).catch(() => {});
      const r = await page.evaluate(() => ({
        sw: document.documentElement.scrollWidth,
        cw: document.documentElement.clientWidth,
        links: [...document.querySelectorAll('nav[data-nav] a[data-nav-link]')].map((a) => [a.getAttribute('data-nav-link'), window.__visible(a)]),
        // Review row R14: boxes of visible text elements (directly holding non-empty text) and of visible a / button,
        // except [data-chibi-plane] and canvas subtrees (TEST_RECORD I28).
        outside: (() => {
          const els = new Set();
          const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          for (let n = w.nextNode(); n; n = w.nextNode()) {
            const p = n.parentElement;
            if (p && window.__norm(n.data) && !p.closest('script,style,noscript,template')) els.add(p);
          }
          for (const e of document.querySelectorAll('a, button, img')) els.add(e); // img added by review round 2 (V11)
          const out = [];
          for (const e of els) {
            if (e.closest('[data-chibi-plane], canvas') || !window.__visible(e)) continue;
            const b = e.getBoundingClientRect();
            if (b.width === 0 && b.height === 0) continue;
            if (b.left < -1 || b.right > innerWidth + 1) out.push(`${window.__path(e)} ${JSON.stringify(window.__norm(e.textContent).slice(0, 40))}: left ${b.left.toFixed(1)}, right ${b.right.toFixed(1)}, innerWidth ${innerWidth}`);
          }
          return out;
        })(),
      }));
      assert.ok(r.sw <= r.cw, `scrollWidth ${r.sw} > clientWidth ${r.cw}`);
      assert.deepEqual(r.links, copy.nav.links.map((l) => [l.key, true]), 'nav links (key, visible)');
      assert.deepEqual(r.outside, [], `boxes outside [-1, innerWidth + 1]:\n${r.outside.slice(0, 10).join('\n')}`);
    } finally {
      await context.close();
    }
  });
}
});

// (2)
export function targetProblems(items) {
  return items.filter((t) => !t.inlineText && (t.w < 24 - 1e-3 || t.h < 24 - 1e-3)).map((t) => `${t.path} ${JSON.stringify(t.text)}: ${t.w.toFixed(1)} x ${t.h.toFixed(1)}`);
}

test('T27 helper: target-size rule on examples', () => {
  const T = (w, h, inlineText = false) => ({ w, h, inlineText, path: 'x', text: 't' });
  assert.deepEqual(targetProblems([T(24, 24), T(44, 30), T(10, 10, true)]), []);
  assert.equal(targetProblems([T(23.9, 30), T(30, 20)]).length, 2);
});

function targets() {
  const out = [];
  for (const el of document.querySelectorAll('a, button')) {
    if (!window.__visible(el)) continue;
    const r = el.getBoundingClientRect();
    let inlineText = false;
    const p = el.parentElement;
    if (p && p.tagName === 'P') {
      const before = document.createRange();
      before.setStart(p, 0);
      before.setEndBefore(el);
      const afterR = document.createRange();
      afterR.setStartAfter(el);
      afterR.setEnd(p, p.childNodes.length);
      inlineText = before.toString().trim() !== '' && afterR.toString().trim() !== '';
    }
    out.push({ path: window.__path(el), text: window.__norm(el.textContent).slice(0, 40), w: r.width, h: r.height, inlineText });
  }
  return out;
}

describe('T27 (2) M3 device table', { concurrency: DEVICE_CONCURRENCY }, () => {
for (const vp of DEVICE_TABLE) for (const key of FIVE_PAGES) {
  test(`T27 (2) [${PAGES[key].path} ${vpName(vp)} ${kindOf(vp)}] every visible a and button is >= 24 x 24 px (inline text links in a <p> with text on both sides exempt)`, async () => {
    const { page, context } = await openDevice(PAGES[key].path, vp);
    try {
      await waitForJsReady(page, 5000).catch(() => {});
      const items = await page.evaluate(targets);
      assert.ok(items.length > 0, 'no visible a or button');
      const p = targetProblems(items);
      assert.deepEqual(p, [], p.join('\n'));
    } finally {
      await context.close();
    }
  });
}
});

// (3)
test('T27 (3) [/ 375x812 mobile] tap on the Off duty radar chibi sets data-action', async () => {
  const { page, context } = await openMobile('/', PORTRAIT);
  try {
    await waitForJsReady(page);
    const sel = '#off-duty button[data-chibi="radar"]';
    assert.equal(await page.locator(sel).count(), 1, `${sel} count`);
    await page.locator(sel).evaluate((b) => b.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await page.tap(sel, { timeout: 5000 });
    const a = await pollUntil(page, (s) => document.querySelector(s).getAttribute('data-action'), sel, { timeout: 1000, interval: 20 });
    assert.ok(a && copy.chibi.actions.includes(a), `data-action after tap: ${JSON.stringify(a)}`);
  } finally {
    await context.close();
  }
});

const tapNavTo = async (page, sel, wantPath, wantMain) => {
  await page.locator(sel).evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await page.tap(sel, { timeout: 5000 });
  const ok = await pollUntil(page, ({ p, m }) => location.pathname === p && !!document.querySelector(`main#${m}`), { p: wantPath, m: wantMain }, { timeout: 10000, interval: 50 });
  assert.ok(ok, `after tapping ${sel}: path ${await page.evaluate(() => location.pathname)}`);
};

test('T27 (3) [/ 375x812 mobile] tap on the console card a[data-console] goes to /harbour/', async () => {
  const { page, context } = await openMobile('/', PORTRAIT);
  try {
    await waitForJsReady(page, 5000).catch(() => {});
    assert.equal(await page.locator('a[data-console]').count(), 1, 'a[data-console] count');
    await tapNavTo(page, 'a[data-console]', '/harbour/', 'harbour-page');
  } finally {
    await context.close();
  }
});

test('T27 (3) [/ 375x812 mobile] tap on the nav link Contact goes to /contact/', async () => {
  const { page, context } = await openMobile('/', PORTRAIT);
  try {
    await waitForJsReady(page, 5000).catch(() => {});
    assert.equal(await page.locator('nav[data-nav] a[data-nav-link="contact"]').count(), 1, 'nav Contact link count');
    await tapNavTo(page, 'nav[data-nav] a[data-nav-link="contact"]', '/contact/', 'contact-page');
  } finally {
    await context.close();
  }
});

test(`T27 (3) [/contact/ 375x812 mobile] tap on Copy address (T15 (1) success scenario): status "${copy.contactPage.copySuccess}", clipboard is the address`, async () => {
  const { page, context, errors } = await openMobile('/contact/', PORTRAIT, { contextOptions: { permissions: ['clipboard-read', 'clipboard-write'] } });
  try {
    const ready = await pollUntil(page, () => document.documentElement.getAttribute('data-copy-ready') === 'true', null, { timeout: 10000 });
    assert.ok(ready, 'html[data-copy-ready="true"] did not appear within 10 s (plan v2-6 4.2)');
    await page.evaluate(() => navigator.clipboard.writeText('sentinel-0000'));
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), 'sentinel-0000', 'could not set the clipboard sentinel');
    await page.locator('button[data-copy-email]').evaluate((b) => b.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await page.tap('button[data-copy-email]', { timeout: 5000 });
    const shown = await pollUntil(page, (t) => { const s = document.querySelector('[data-copy-status]'); return s && s.textContent.trim() === t; }, copy.contactPage.copySuccess, { timeout: 1000, interval: 20 });
    assert.ok(shown, `status ${JSON.stringify(await page.evaluate(() => (document.querySelector('[data-copy-status]') || {}).textContent))} within 1 s`);
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), copy.contactPage.email, 'clipboard');
    assert.deepEqual(errors, [], 'pageerror');
  } finally {
    await context.close();
  }
});

// (4)
for (const key of FIVE_PAGES) {
  test(`T27 (4) [${PAGES[key].path} 375x812 mobile] no svg[data-viola]; no button[data-chibi="carrier"] in the DOM (R18); canvas[data-radar] width <= 750`, async () => {
    const { page, context } = await openMobile(PAGES[key].path, PORTRAIT);
    try {
      await waitForJsReady(page);
      await sleep(300);
      const r = await page.evaluate(() => ({
        viola: document.querySelectorAll('svg[data-viola]').length,
        carrier: [...document.querySelectorAll('button[data-chibi="carrier"]')].map((b) => getComputedStyle(b).display),
        canvas: [...document.querySelectorAll('canvas[data-radar]')].map((c) => c.width),
      }));
      assert.equal(r.viola, 0, 'svg[data-viola] count');
      assert.deepEqual(r.carrier, [], 'button[data-chibi="carrier"] present (R18, user-approved 2026-12-15 09:06: not rendered below 1024)');
      assert.equal(r.canvas.length, 1, 'canvas[data-radar] count');
      assert.ok(r.canvas[0] > 0 && r.canvas[0] <= 750, `canvas width ${r.canvas[0]} (expected 1..750)`);
    } finally {
      await context.close();
    }
  });
}

test('T27 (4) [/ 375x812 mobile] porthole below the CTAs (top >= bottom of the last a[data-cta]); T6 first screen: h1 and the 4 CTAs inside the viewport at scroll 0, visible, not overlapping', async () => {
  const { page, context } = await openMobile('/', PORTRAIT);
  try {
    await waitForJsReady(page, 5000).catch(() => {});
    await page.evaluate(() => window.scrollTo(0, 0));
    const m = await page.evaluate(() => {
      const de = document.documentElement;
      const box = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height, visible: window.__visible(el) }; };
      const hero = document.getElementById('hero');
      return {
        vw: de.clientWidth, vh: de.clientHeight, scrollY: window.scrollY,
        h1: [...document.querySelectorAll('h1')].map(box),
        ctas: hero ? [...hero.querySelectorAll('a[data-cta]')].map(box) : [],
        porthole: [...document.querySelectorAll('[data-porthole]')].map(box),
      };
    });
    const inside = (b) => b.width > 0 && b.height > 0 && b.left >= 0 && b.top >= 0 && b.right <= m.vw && b.bottom <= m.vh;
    assert.equal(m.scrollY, 0);
    assert.equal(m.h1.length, 1, 'h1 count');
    assert.equal(m.ctas.length, 4, 'a[data-cta] count in #hero');
    const p = [];
    for (const b of [m.h1[0], ...m.ctas]) {
      if (!inside(b)) p.push(`box ${JSON.stringify(b)} not inside ${m.vw}x${m.vh}`);
      if (!b.visible) p.push(`box ${JSON.stringify(b)} not visible`);
    }
    for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) {
      const A = m.ctas[a]; const B = m.ctas[b];
      if (A.left < B.right && B.left < A.right && A.top < B.bottom && B.top < A.bottom) p.push(`CTA ${a} overlaps CTA ${b}`);
    }
    assert.equal(m.porthole.length, 1, '[data-porthole] count');
    const lastBottom = Math.max(...m.ctas.map((c) => c.bottom));
    if (!(m.porthole[0].top >= lastBottom)) p.push(`porthole top ${m.porthole[0].top} < last CTA bottom ${lastBottom}`);
    assert.deepEqual(p, [], p.join('\n'));
  } finally {
    await context.close();
  }
});

// (5)
for (const key of FIVE_PAGES) {
  test(`T27 (5) [${PAGES[key].path} 812x375 mobile] h1 visible${key === 'home' ? ', the page scrolls down to footer#contact' : ''}, 0 pageerror`, async () => {
    const { page, context, errors } = await openMobile(PAGES[key].path, LANDSCAPE);
    try {
      await waitForJsReady(page, 5000).catch(() => {});
      const h1 = await page.evaluate(() => [...document.querySelectorAll('h1')].map((h) => window.__visible(h)));
      assert.deepEqual(h1, [true], 'h1 (count 1, visible)');
      if (key === 'home') {
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await sleep(300);
        const f = await page.evaluate(() => {
          const el = document.querySelector('footer#contact');
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return { top: r.top, bottom: r.bottom, vh: document.documentElement.clientHeight, scrollY: window.scrollY };
        });
        assert.ok(f, 'footer#contact missing');
        assert.ok(f.scrollY > 0, 'the page did not scroll');
        assert.ok(f.top < f.vh && f.bottom <= f.vh + 1, `footer box top ${f.top}, bottom ${f.bottom}, viewport height ${f.vh} after scrolling to the end`);
      }
      assert.deepEqual(errors, [], 'pageerror');
    } finally {
      await context.close();
    }
  });
}

// (9) plan rows M2 and M3: no horizontal scrolling at any time, anywhere on the page, on every device size.
const M2_SAMPLES = 4;
const M2_GAP = 300;
async function m2Check(key, vp) {
  const errors = [];
  const { page, context } = await openDevice(PAGES[key].path, vp);
  try {
    await waitForJsReady(page, 5000).catch(() => {});
    const max = await page.evaluate(() => Math.max(0, document.documentElement.scrollHeight - innerHeight));
    const stops = [];
    for (let y = 0; y < max; y += vp.height / 2) stops.push(Math.round(y));
    stops.push(max);
    for (const y of [...new Set(stops)]) {
      await page.evaluate((top) => window.scrollTo({ left: 0, top, behavior: 'instant' }), y);
      const widths = [];
      for (let k = 0; k < M2_SAMPLES; k++) {
        widths.push(await page.evaluate(() => document.documentElement.scrollWidth));
        if (k < M2_SAMPLES - 1) await sleep(M2_GAP);
      }
      const at = await page.evaluate(() => scrollY);
      if (widths.some((w) => w > vp.width)) errors.push(`scrollY ${at}: scrollWidth samples ${JSON.stringify(widths)} (> ${vp.width})`);
      await page.evaluate(() => window.scrollTo({ left: 50, top: scrollY, behavior: 'instant' }));
      await sleep(100);
      const sx = await page.evaluate(() => scrollX);
      if (sx !== 0) {
        errors.push(`scrollY ${at}: scrollX ${sx} after scrollTo(50, scrollY)`);
        await page.evaluate(() => window.scrollTo({ left: 0, top: scrollY, behavior: 'instant' }));
      }
    }
  } finally {
    await context.close();
  }
  return errors;
}
describe('T27 (9) M2/M3 no horizontal scrolling', { concurrency: DEVICE_CONCURRENCY }, () => {
  for (const vp of DEVICE_TABLE) for (const key of FIVE_PAGES) {
    test(`T27 (9) [${PAGES[key].path} ${vpName(vp)} ${kindOf(vp)}] at every half-screen stop: ${M2_SAMPLES} samples of scrollWidth about ${M2_GAP} ms apart <= ${vp.width}, and scrollTo(50, scrollY) leaves scrollX 0 (M2, M3)`, { timeout: 600000 }, async () => {
      const problems = await m2Check(key, vp);
      assert.deepEqual(problems, [], `${problems.length} problem(s):\n${problems.slice(0, 10).join('\n')}`);
    });
  }
});

// (10) review round 2 row V4: headings never break inside a word.
function splitWords() {
  const out = [];
  for (const h of document.querySelectorAll('h1, h2, h3')) {
    if (!window.__visible(h)) continue;
    const w = document.createTreeWalker(h, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      for (const m of n.data.matchAll(/[\p{L}\p{N}'\u2019]+/gu)) {
        const r = document.createRange();
        r.setStart(n, m.index);
        r.setEnd(n, m.index + m[0].length);
        const rects = [...r.getClientRects()].filter((b) => b.width > 0 && b.height > 0);
        const tops = [];
        for (const b of rects) if (!tops.some((t) => Math.abs(t - b.top) <= 2)) tops.push(b.top);
        if (tops.length > 1) out.push(`${window.__path(h)}: "${m[0]}" on ${tops.length} lines (tops ${tops.map((t) => t.toFixed(1)).join(', ')})`);
      }
    }
  }
  return out;
}
// W2: text rects of every visible heading inside its content box, and clear of the chibi and badge of its head.
function headingSpill() {
  const out = [];
  const n = (v) => parseFloat(v) || 0;
  for (const h of document.querySelectorAll('h1, h2, h3')) {
    if (!window.__visible(h)) continue;
    const s = getComputedStyle(h);
    const b = h.getBoundingClientRect();
    const box = {
      left: b.left + n(s.borderLeftWidth) + n(s.paddingLeft), right: b.right - n(s.borderRightWidth) - n(s.paddingRight),
      top: b.top + n(s.borderTopWidth) + n(s.paddingTop), bottom: b.bottom - n(s.borderBottomWidth) - n(s.paddingBottom),
    };
    const head = h.closest('.sh, header[data-section-head]');
    const others = head ? [...head.querySelectorAll('.chibi, button[data-chibi], [data-badge]')].filter((e) => !e.contains(h) && window.__visible(e)) : [];
    const w = document.createTreeWalker(h, NodeFilter.SHOW_TEXT);
    for (let t = w.nextNode(); t; t = w.nextNode()) {
      if (!t.data.trim()) continue;
      const r = document.createRange();
      r.selectNodeContents(t);
      for (const q of r.getClientRects()) {
        if (!(q.width > 0 && q.height > 0)) continue;
        const where = `${window.__path(h)} ${JSON.stringify(window.__norm(h.textContent).slice(0, 30))}`;
        // Horizontal only (plan correction after W2): glyph boxes may stick out above/below a tight line-height.
        if (q.left < box.left - 1 || q.right > box.right + 1) {
          out.push(`${where}: text rect x [${q.left.toFixed(1)}, ${q.right.toFixed(1)}] outside the content box x [${box.left.toFixed(1)}, ${box.right.toFixed(1)}]`);
        }
        for (const o of others) {
          const ob = o.getBoundingClientRect();
          const ix = Math.min(q.right, ob.right) - Math.max(q.left, ob.left);
          const iy = Math.min(q.bottom, ob.bottom) - Math.max(q.top, ob.top);
          if (ix > 0 && iy > 0) out.push(`${where}: text rect overlaps ${window.__path(o)} by ${ix.toFixed(1)} x ${iy.toFixed(1)} px`);
        }
      }
    }
  }
  return out;
}
describe('T27 (10) V4 headings do not break inside words', { concurrency: DEVICE_CONCURRENCY }, () => {
  for (const vp of DEVICE_TABLE) for (const key of FIVE_PAGES) {
    test(`T27 (10) [${PAGES[key].path} ${vpName(vp)} ${kindOf(vp)}] no word inside a visible h1, h2 or h3 is split across lines (V4); heading text stays horizontally inside the heading content box and clear of the chibi and badge of its section head (W2)`, async () => {
      const { page, context } = await openDevice(PAGES[key].path, vp);
      try {
        await waitForJsReady(page, 5000).catch(() => {});
        await page.evaluate(() => document.fonts.ready.then(() => true));
        const n = await page.evaluate(() => [...document.querySelectorAll('h1, h2, h3')].filter((h) => window.__visible(h)).length);
        assert.ok(n > 0, 'no visible h1, h2 or h3');
        const bad = [...(await page.evaluate(splitWords)), ...(await page.evaluate(headingSpill))];
        assert.deepEqual(bad, [], bad.slice(0, 10).join('\n'));
      } finally {
        await context.close();
      }
    });
  }
});
