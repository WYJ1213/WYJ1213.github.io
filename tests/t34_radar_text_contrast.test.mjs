// T28 samples real animation frames and can miss a bright ship passing behind text.
// T34 forces selected fills to cover the viewport, then applies T28's selection,
// clipping and pixel contrast rules. Keep these local so importing T28 cannot register its tests.
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { makeSite, PAGES, FIVE_PAGES, waitForJsReady, sleep } from './helpers/site.mjs';

const site = makeSite();
after(() => site.close());
const sizes = [[1280, 800], [375, 667], [844, 390], [768, 1024]];

function floodShips(colors) {
  window.shipFills = 0;
  const original = CanvasRenderingContext2D.prototype.fill;
  CanvasRenderingContext2D.prototype.fill = function (...args) {
    if (this.canvas.matches('[data-naval-canvas]') || !colors.includes(this.fillStyle))
      return original.apply(this, args);
    this.save();
    try {
      this.resetTransform();
      this.globalAlpha = 1;
      this.shadowColor = 'transparent';
      this.shadowBlur = 0;
      this.fillRect(0, 0, this.canvas.width, this.canvas.height);
      window.shipFills++;
    } finally {
      this.restore();
    }
  };
}

// Use the actual radar pixels before CSS opacity. Dense screens may have no distant point.
function distantPixel(colors) {
  const targets = colors.map(color => parseInt(color.slice(1), 16));
  const canvas = document.querySelector('canvas[data-radar]');
  const { width, height } = canvas;
  const data = canvas.getContext('2d').getImageData(0, 0, width, height).data;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const boxes = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (window.__norm(n.data) && window.__visible(n.parentElement))
      boxes.push(n.parentElement.getBoundingClientRect());
  }
  let hasSpace = false;
  for (let y = 0; y < height; y += 4) {
    for (let x = 0; x < width; x += 4) {
      const px = x + 0.5, py = y + 0.5;
      if (boxes.some(r => Math.hypot(Math.max(r.left - px, 0, px - r.right),
        Math.max(r.top - py, 0, py - r.bottom)) <= 60)) continue;
      hasSpace = true;
      const i = (y * width + x) * 4;
      const rgb = data[i] * 65536 + data[i + 1] * 256 + data[i + 2];
      if (data[i + 3] === 255 && targets.includes(rgb)) return true;
    }
  }
  return hasSpace ? false : null;
}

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
    out.push({ path, text, color: toRGBA(s.color), box: c });
  }
  return out;
}

const HIDE_CSS = '*, *::before, *::after { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; text-decoration-color: transparent !important; caret-color: transparent !important; } svg text, svg tspan { fill: transparent !important; stroke: transparent !important; }';

async function measure({ png, items }) {
  const bytes = Uint8Array.from(atob(png), c => c.charCodeAt(0));
  const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
  if (bmp.width !== innerWidth || bmp.height !== innerHeight) throw new Error('Expected device scale 1');
  const ctx = new OffscreenCanvas(bmp.width, bmp.height).getContext('2d');
  ctx.drawImage(bmp, 0, 0);
  const data = ctx.getImageData(0, 0, bmp.width, bmp.height).data;
  bmp.close();
  const linear = c => c / 255 <= 0.03928 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4;
  const lum = (r, g, b) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  const results = [];
  for (const { box: [left, top, right, bottom], color, path, text } of items) {
    const samples = [];
    for (let y = Math.ceil(top) + 1; y < Math.floor(bottom) - 1; y += 2) {
      for (let x = Math.ceil(left) + 1; x < Math.floor(right) - 1; x += 2) {
        const i = (y * innerWidth + x) * 4;
        samples.push({ i, l: lum(data[i], data[i + 1], data[i + 2]) });
      }
    }
    if (!samples.length) continue;
    samples.sort((a, b) => a.l - b.l);
    const contrast = q => {
      const { i, l } = samples[Math.ceil(q * samples.length) - 1];
      const foreground = lum(...[0, 1, 2].map(k => color[k] * color[3] + data[i + k] * (1 - color[3])));
      return (Math.max(l, foreground) + 0.05) / (Math.min(l, foreground) + 0.05);
    };
    results.push({ path, text, ratio: Math.min(contrast(0.05), contrast(0.95)) });
  }
  return results;
}

function screenTops() {
  const nav = document.querySelector('nav[data-nav]')?.getBoundingClientRect().height ?? 0;
  const step = Math.max(1, innerHeight - nav - 32);
  const last = Math.max(0, document.documentElement.scrollHeight - innerHeight);
  const tops = new Set();
  for (let y = 0; y < last; y += step) tops.add(Math.round(y));
  return [...tops.add(last)];
}

async function check(key, [width, height], mode = 'static', colors = ['#6bffa8', '#ff6b6b']) {
  const { page, context } = await site.open({
    path: PAGES[key].path, viewport: { width, height },
    contextOptions: { reducedMotion: mode === 'animated' ? 'no-preference' : 'reduce', deviceScaleFactor: 1 },
    beforeGoto: p => p.addInitScript(floodShips, colors),
  });
  try {
    await waitForJsReady(page);
    await page.evaluate(async () => { await document.fonts.ready; });
    let before = 0;
    if (mode === 'navigate') {
      await page.waitForFunction(() => window.shipFills > 0);
      before = await page.evaluate(() => {
        window.sameDocument = true;
        return window.shipFills;
      });
      await page.locator('nav a[href="/resume/"]').click();
      await page.waitForURL('**/resume/');
      await page.locator('#resume-page').waitFor();
      assert.equal(await page.evaluate(() => window.sameDocument), true, 'Resume navigation reloaded the page');
      await page.evaluate(async () => { await document.fonts.ready; });
    }
    const tops = mode === 'static' ? await page.evaluate(screenTops) : [0];
    let measured = 0, distant = false;
    for (const top of tops) {
      if (top) {
        before = await page.evaluate(y => {
          const count = window.shipFills;
          window.scrollTo({ top: y, behavior: 'instant' });
          return count;
        }, top);
      }
      await sleep(600);
      if (mode === 'animated') {
        before = await page.evaluate(() => window.shipFills);
        await page.waitForFunction(count => window.shipFills > count, before, { timeout: 30000 });
      }
      assert.ok(await page.evaluate(() => window.shipFills) > before,
        `Precondition failed: no new fill (${colors}) at scrollY ${top}`);
      const found = await page.evaluate(distantPixel, colors);
      assert.notEqual(found, false, `No full-strength color (${colors}) in available space at scrollY ${top}`);
      if (found) distant = true;
      const items = await page.evaluate(screenItems, 4);
      const style = await page.addStyleTag({ content: HIDE_CSS });
      let png;
      try {
        png = (await page.screenshot()).toString('base64');
      } finally {
        await style.evaluate(el => el.remove());
      }
      const results = await page.evaluate(measure, { png, items });
      measured += results.length;
      for (const { ratio, path, text } of results)
        assert.ok(ratio >= 4.5, `Contrast ${ratio} below 4.5 at scrollY ${top}: ${path} "${text}"`);
    }
    assert.ok(measured, 'No contrast targets measured');
    assert.ok(distant, `Precondition failed: no unmodified pixel (${colors}) over 60px from all text on any screen`);
  } finally {
    await context.close();
  }
}

describe('T34 radar contrast under full-strength ship fills', { concurrency: 3 }, () => {
  for (const key of FIVE_PAGES) {
    for (const size of sizes)
      test(`${PAGES[key].path} ${size.join('x')} reduced motion`, () => check(key, size));
  }
  test('Home with normal motion', () => check('home', sizes[0], 'animated'));
  test('Home to Resume without reload under reduced motion', () => check('home', sizes[0], 'navigate'));
});

test('T34 Home contrast under full-strength sweep trail fills', () =>
  check('home', sizes[0], 'animated', ['#3fb8ff']));

test('T34 Home redraws the static radar after late web fonts load', async () => {
  const { page, context } = await site.open({
    path: '/', viewport: { width: 1280, height: 800 },
    contextOptions: { reducedMotion: 'reduce', deviceScaleFactor: 1 },
    beforeGoto: async p => {
      await p.route('**/*.woff2', async route => {
        await sleep(1500);
        await route.continue();
      });
      await p.addInitScript(() => {
        // Navigation may finish after the fonts arrive. Observe frames from the start.
        new MutationObserver(records => {
          if (records.some(r => r.target.matches('canvas[data-radar]'))) {
            window.firstRadarFontStatus ??= document.fonts.status;
            window.lastRadarFontStatus = document.fonts.status;
          }
        }).observe(document, { subtree: true, attributeFilter: ['data-frames'] });
      });
    },
  });
  try {
    await waitForJsReady(page);
    await page.evaluate(async () => { await document.fonts.ready; });
    await sleep(200);
    assert.equal(await page.evaluate(() => window.firstRadarFontStatus), 'loading',
      'Precondition failed: expected fonts to be loading on the first radar frame');
    assert.equal(await page.evaluate(() => window.lastRadarFontStatus), 'loaded',
      'No static radar frame after font loading finished');
    const { redrawn, identical } = await page.evaluate(() => {
      const canvas = document.querySelector('canvas[data-radar]');
      const frames = Number(canvas.dataset.frames);
      const before = canvas.toDataURL();
      window.dispatchEvent(new Event('resize'));
      return { redrawn: Number(canvas.dataset.frames) > frames, identical: before === canvas.toDataURL() };
    });
    assert.ok(redrawn, 'Precondition failed: resize did not redraw the radar');
    assert.ok(identical, 'Static radar pixels changed on same-size resize after fonts loaded');
  } finally {
    await context.close();
  }
});
