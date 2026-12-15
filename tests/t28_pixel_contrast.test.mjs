// T28 real-pixel contrast (plan v2-6 row C4, user request 2026-12-15 09:08; robustness rules from the coordinator
// message of the same day). 1280x800 and 375x812, normal motion (no reducedMotion), the four pages and the 404 page.
// The page is walked screen by screen. Review round 2 (V2): the scroll step is viewport height - nav height - 32 px so
// consecutive screens overlap; the last screen is aligned to the bottom.
// On every screen:
//   1. after scrolling, wait 600 ms (the C2 radar opacity transition is 0.4 s);
//   2. record the 4.5 check objects (elements that directly hold a visible, non-empty text node; same rule as T7,
//      without the svg[data-crest] text) with their computed colour and content box (border box minus border and
//      padding), clipped to the viewport and to a fixed/sticky nav band at the top or bottom;
//   3. make all text transparent (color, -webkit-text-fill-color, text-shadow, text-decoration colour, svg text fill);
//   4. take 12 screenshots 600 ms apart (review round 2, V1; was 4 x 700 ms); then remove the transparent style again.
// Sampling bounds (planner fix after the developer's round-4 build, 2026-12-15): the content box is converted to device
// pixels with left/top rounded up and right/bottom rounded down, then inset by 1 px on every side; rows and columns
// are taken from [top, bottom) and [left, right); a box that becomes empty is skipped. (Before the fix, rounding a
// fractional box outward sampled the 1 px border-bottom row of an inline-block link; see TEST_RECORD.)
// For every element and frame: sample every 2nd pixel inside those bounds, compute the WCAG relative luminance of
// each pixel, take the 5th and the 95th percentile pixels (nearest rank; V3: the 5th covers dark text on light fills),
// composite the text colour over each and keep the lower contrast. The lowest value over the 12 frames (and over all
// screens where the element was measured) must be >= 4.5. Page tests run 3 at a time (describe concurrency).
// Not checked (plan C4): [data-morse-letter] and their descendants, [data-chibi-*] overlays (any element inside an
// element that has an attribute whose name starts with "data-chibi-"), text inside nav. Elements whose content box is
// under 4 px high (before or after clipping) are ignored (coordinator). The failure message lists the worst element of
// the page first, then up to 9 more.
import { test, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeSite, PAGES, FIVE_PAGES, waitForJsReady, sleep } from './helpers/site.mjs';

const site = makeSite();
after(() => site.close());

const VIEWPORTS = [{ width: 1280, height: 800 }, { width: 375, height: 812 }];
const FRAMES = 12;
const FRAME_GAP = 600;
const NAV_OVERLAP = 32;
const PAGE_CONCURRENCY = 3;
const SETTLE = 600;
const MIN_RATIO = 4.5;
const MIN_HEIGHT = 4;
const STEP = 2;

// WCAG 2 relative luminance of an sRGB colour given as 0..255 channels.
export function luminance(r, g, b) {
  const f = (c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
export function contrast(l1, l2) {
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}
// Nearest-rank percentile index for n sorted values (p in 0..1).
export const percentileIndex = (n, p) => Math.max(0, Math.min(n - 1, Math.ceil(p * n) - 1));
// Device-pixel sampling bounds of a CSS-pixel box [x0, y0, x1, y1]: { left, top, right, bottom } with right/bottom
// exclusive, or null when empty.
export function sampleBounds(box, scale = 1, inset = 1) {
  const left = Math.ceil(box[0] * scale) + inset;
  const top = Math.ceil(box[1] * scale) + inset;
  const right = Math.floor(box[2] * scale) - inset;
  const bottom = Math.floor(box[3] * scale) - inset;
  return right > left && bottom > top ? { left, top, right, bottom } : null;
}
// Sampled row (or column) indexes from `from` (inclusive) to `to` (exclusive) every `step`.
export const sampleIndexes = (from, to, step) => { const out = []; for (let v = from; v < to; v += step) out.push(v); return out; };
// V3: contrast against the 5th and the 95th percentile background pixels; the lower one counts.
export function pairContrast(fg, p5, p95) {
  const c5 = textContrast(fg, p5);
  const c95 = textContrast(fg, p95);
  return c5 <= c95 ? { ratio: c5, which: 'p5', px: p5 } : { ratio: c95, which: 'p95', px: p95 };
}
// V2: screen tops for a page of `total` px with viewport height `vh` and nav height `navH`.
export function screenTops(total, vh, navH, overlap = 32) {
  const max = Math.max(0, total - vh);
  const step = Math.max(1, vh - navH - overlap);
  const ys = [];
  for (let y = 0; y < max; y += step) ys.push(Math.round(y));
  ys.push(max);
  return [...new Set(ys)];
}
// Contrast of a text colour [r, g, b, a] against one background pixel [r, g, b] (text composited over the pixel).
export function textContrast(fg, px) {
  const a = fg[3];
  const c = [0, 1, 2].map((k) => a * fg[k] + (1 - a) * px[k]);
  return contrast(luminance(c[0], c[1], c[2]), luminance(px[0], px[1], px[2]));
}

test('T28 helper: luminance, contrast, nearest-rank percentile and text compositing on known values', () => {
  assert.ok(Math.abs(luminance(255, 255, 255) - 1) < 1e-12);
  assert.equal(luminance(0, 0, 0), 0);
  assert.ok(Math.abs(contrast(1, 0) - 21) < 1e-12);
  assert.ok(Math.abs(textContrast([118, 118, 118, 1], [255, 255, 255]) - 4.54) < 0.01, 'grey #767676 on white is about 4.54');
  assert.equal(percentileIndex(100, 0.95), 94);
  assert.equal(percentileIndex(1, 0.95), 0);
  assert.equal(percentileIndex(20, 0.95), 18);
  assert.ok(Math.abs(textContrast([255, 255, 255, 0], [10, 20, 30]) - 1) < 1e-12, 'fully transparent text has contrast 1');
  assert.equal(percentileIndex(100, 0.05), 4);
  assert.equal(percentileIndex(20, 0.05), 0);
});

test('T28 helper (V3): dark text on a light fill with a dark area fails through the 5th percentile; light text on dark through the 95th', () => {
  const dark = [11, 23, 38, 1];
  const r = pairContrast(dark, [15, 34, 54], [234, 243, 251]);
  assert.equal(r.which, 'p5');
  assert.ok(r.ratio < 4.5, `ratio ${r.ratio}`);
  const ok = pairContrast(dark, [220, 230, 240], [234, 243, 251]);
  assert.ok(ok.ratio >= 4.5 && ok.which === 'p5');
  const light = pairContrast([180, 198, 216, 1], [11, 23, 38], [75, 128, 161]);
  assert.equal(light.which, 'p95');
});

test('T28 helper (V2): screen tops overlap by nav height + 32 px and the last screen ends at the bottom', () => {
  assert.deepEqual(screenTops(3000, 800, 60), [0, 708, 1416, 2124, 2200]);
  assert.deepEqual(screenTops(700, 800, 60), [0]);
  const t = screenTops(9000, 812, 56);
  for (let k = 1; k < t.length; k++) assert.ok(t[k] - t[k - 1] <= 812 - 56 - 32);
  assert.equal(t[t.length - 1], 9000 - 812);
});

test('T28 helper: sampling bounds round inward and inset 1 px, so a border row just below a fractional content box is never sampled', () => {
  // content box top 48.1, height 26 (bottom 74.1); the 1 px border-bottom occupies 74.1..75.1, i.e. device row 74.
  const b = sampleBounds([10.4, 48.1, 60.7, 74.1]);
  assert.deepEqual(b, { left: 12, top: 50, right: 59, bottom: 73 });
  const rows = sampleIndexes(b.top, b.bottom, 1);
  assert.equal(rows[0], 50);
  assert.equal(rows[rows.length - 1], 72);
  assert.ok(!rows.includes(74) && !rows.includes(73) && !rows.includes(49), 'border row 74, the inset rows 73 and 49 excluded');
  assert.deepEqual(sampleIndexes(b.top, b.bottom, 2).slice(0, 3), [50, 52, 54]);
  assert.deepEqual(sampleBounds([10, 20, 30, 40]), { left: 11, top: 21, right: 29, bottom: 39 }, 'integer box: inset only');
  assert.deepEqual(sampleBounds([0, 0, 50, 40], 2), { left: 1, top: 1, right: 99, bottom: 79 }, 'device scale 2');
  assert.equal(sampleBounds([10, 20.5, 30, 22.9]), null, 'box that becomes empty after rounding and inset');
  assert.equal(sampleBounds([10, 20, 11.5, 40]), null, 'too narrow');
});

// In-page: check objects on the current screen. Returns [{ key, path, text, color: [r,g,b,a], box: [x0,y0,x1,y1] }].
function screenItems(minH) {
  const cv = document.createElement('canvas');
  cv.width = 1; cv.height = 1;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  const toRGBA = (css) => {
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = '#000';
    ctx.fillStyle = css;
    ctx.fillRect(0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], d[3] / 255];
  };
  const chibiOverlay = (el) => {
    for (let e = el; e; e = e.parentElement) if ([...e.attributes].some((a) => a.name.startsWith('data-chibi-'))) return true;
    return false;
  };
  let top = 0;
  let bottom = innerHeight;
  const nav = document.querySelector('nav[data-nav]');
  if (nav) {
    const pos = getComputedStyle(nav).position;
    const b = nav.getBoundingClientRect();
    if ((pos === 'fixed' || pos === 'sticky') && b.height > 0) {
      if (b.top <= 1 && b.bottom > top) top = b.bottom;
      else if (b.bottom >= innerHeight - 1 && b.top < bottom) bottom = b.top;
    }
  }
  const els = new Set();
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const p = n.parentElement;
    if (!window.__norm(n.data) || !p || p.closest('script,style,noscript,template')) continue;
    if (p.closest('svg[data-crest] text') || p.closest('[data-morse-letter]') || p.closest('nav') || chibiOverlay(p)) continue;
    if (window.__visible(p)) els.add(p);
  }
  const out = [];
  for (const el of els) {
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const n = (v) => parseFloat(v) || 0;
    const x0 = r.left + n(s.borderLeftWidth) + n(s.paddingLeft);
    const x1 = r.right - n(s.borderRightWidth) - n(s.paddingRight);
    const y0 = r.top + n(s.borderTopWidth) + n(s.paddingTop);
    const y1 = r.bottom - n(s.borderBottomWidth) - n(s.paddingBottom);
    if (y1 - y0 < minH || x1 - x0 < 1) continue;
    const c = [Math.max(0, x0), Math.max(top, y0), Math.min(innerWidth, x1), Math.min(bottom, y1)];
    if (c[3] - c[1] < minH || c[2] - c[0] < 1) continue;
    const path = window.__path(el);
    const text = window.__norm(el.textContent).slice(0, 50);
    out.push({ key: `${path} ${text}`, path, text, color: toRGBA(s.color), colorCss: s.color, box: c });
  }
  return out;
}

const HIDE_CSS = '*, *::before, *::after { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; text-decoration-color: transparent !important; caret-color: transparent !important; } svg text, svg tspan { fill: transparent !important; stroke: transparent !important; }';

// In the analysis page: decode one PNG (base64); for every item return its 5th and 95th percentile pixels.
async function measure({ b64, items, vw, step }) { // items carry `bounds` from sampleBounds() at scale 1
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
  const cv = new OffscreenCanvas(bmp.width, bmp.height);
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0);
  const data = ctx.getImageData(0, 0, bmp.width, bmp.height).data;
  if (bmp.width !== vw) return [{ error: `screenshot width ${bmp.width} != viewport width ${vw} (bounds assume device scale 1)` }];
  const lin = (c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  const lum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const res = [];
  for (const it of items) {
    const px = [];
    const bd = it.bounds;
    for (let y = bd.top; y < Math.min(bmp.height, bd.bottom); y += step) {
      for (let x = bd.left; x < Math.min(bmp.width, bd.right); x += step) {
        const o = (y * bmp.width + x) * 4;
        px.push([lum(data[o], data[o + 1], data[o + 2]), data[o], data[o + 1], data[o + 2]]);
      }
    }
    if (!px.length) continue;
    px.sort((a, b) => a[0] - b[0]);
    const at = (q) => px[Math.max(0, Math.min(px.length - 1, Math.ceil(q * px.length) - 1))];
    const p5 = at(0.05);
    const p95 = at(0.95);
    res.push({ key: it.key, p5: [p5[1], p5[2], p5[3]], p95: [p95[1], p95[2], p95[3]], samples: px.length });
  }
  return res;
}

describe('T28 pages', { concurrency: PAGE_CONCURRENCY }, () => {
for (const key of FIVE_PAGES) {
  for (const vp of VIEWPORTS) {
    test(`T28 [${PAGES[key].path} ${vp.width}x${vp.height} normal motion] overlapping screens, text made transparent, ${FRAMES} frames ${FRAME_GAP} ms apart: for every 4.5 check object the lower of the 5th/95th-percentile background contrasts is >= ${MIN_RATIO} in every frame (plan C4, V1-V3)`, { timeout: 900000 }, async () => {
      const { page, context } = await site.open({ viewport: vp, path: PAGES[key].path });
      try {
        await waitForJsReady(page);
        await page.evaluate(() => document.fonts.ready.then(() => true));
        const ana = await context.newPage();
        await ana.goto('about:blank');
        const { total, vh, navH } = await page.evaluate(() => {
          const n = document.querySelector('nav[data-nav]');
          return { total: document.documentElement.scrollHeight, vh: innerHeight, navH: n ? n.getBoundingClientRect().height : 0 };
        });
        const screens = screenTops(total, vh, navH, NAV_OVERLAP);
        const worst = new Map();
        let measured = 0;
        for (const y of screens) {
          await page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), y);
          await sleep(SETTLE);
          const realY = await page.evaluate(() => scrollY);
          const items = (await page.evaluate(screenItems, MIN_HEIGHT))
            .map((it) => ({ ...it, bounds: sampleBounds(it.box) }))
            .filter((it) => it.bounds);
          if (!items.length) continue;
          await page.evaluate((css) => { const s = document.createElement('style'); s.id = '__t28hide'; s.textContent = css; document.head.appendChild(s); }, HIDE_CSS);
          const shots = [];
          const t0 = Date.now();
          try {
            for (let f = 0; f < FRAMES; f++) {
              const wait = t0 + f * FRAME_GAP - Date.now();
              if (wait > 0) await sleep(wait);
              shots.push((await page.screenshot({ type: 'png' })).toString('base64'));
            }
          } finally {
            await page.evaluate(() => { const s = document.getElementById('__t28hide'); if (s) s.remove(); });
          }
          for (const [f, b64] of shots.entries()) {
            const res = await ana.evaluate(measure, { b64, items, vw: vp.width, step: STEP });
            for (const r of res) {
              if (r.error) throw new Error(r.error);
              measured++;
              const it = items.find((i) => i.key === r.key);
              const c = pairContrast(it.color, r.p5, r.p95);
              const prev = worst.get(r.key);
              if (!prev || c.ratio < prev.ratio) worst.set(r.key, { ...c, samples: r.samples, path: it.path, text: it.text, colorCss: it.colorCss, frame: f, scrollY: realY });
            }
          }
        }
        assert.ok(measured > 0, 'no check object was measured');
        const bad = [...worst.values()].filter((w) => w.ratio < MIN_RATIO).sort((a, b) => a.ratio - b.ratio);
        const fmt = (w) => `${w.ratio.toFixed(2)} ${w.path} ${JSON.stringify(w.text)} (text ${w.colorCss}, ${w.which} background rgb(${w.px.join(', ')}), frame ${w.frame + 1}/${FRAMES}, scrollY ${w.scrollY}, ${w.samples} samples)`;
        assert.deepEqual(bad.map(fmt), [], `${bad.length} of ${worst.size} elements below ${MIN_RATIO}; worst first:\n${bad.slice(0, 10).map(fmt).join('\n')}`);
      } finally {
        await context.close();
      }
    });
  }
}
});
