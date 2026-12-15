// T19 radar background (plan v2-6 T19 row; D12). Real time; pixels are compared through an FNV-1a hash of
// canvas.toDataURL() (window.__radar in helpers/site.mjs). Centre rules (D12): home = centre of [data-porthole],
// vertical max(porthole centre y - scrollY, 50% of viewport height); other pages (72% width, 50% height);
// viewport width < 820: (50%, 45%). Tolerance +/- 2 px. Hidden state is simulated as the plan says: visibilityState /
// hidden overridden on the document instance with Object.defineProperty, then a visibilitychange event.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { makeSite, PAGES, FIVE_PAGES, waitForJsReady, sleep } from './helpers/site.mjs';

const site = makeSite();
after(() => site.close());

const radar = (page, opts = {}) => page.evaluate((o) => window.__radar(o), opts);
const near = (a, b) => typeof a === 'number' && Math.abs(a - b) <= 2;

async function framesGrow(page, ms = 1000) {
  const r0 = await radar(page);
  const t0 = Date.now();
  let r = r0;
  while (Date.now() - t0 < ms) {
    await sleep(50);
    r = await radar(page);
    if (typeof r.frames === 'number' && typeof r0.frames === 'number' && r.frames > r0.frames) return { ok: true, r0, r };
  }
  return { ok: false, r0, r };
}

async function pixelsChange(page, ms = 2000, against = null) {
  const hashes = [];
  const t0 = Date.now();
  for (let i = 0; i < 5; i++) {
    const r = await radar(page, { pixels: true });
    hashes.push(r.hash);
    if (new Set(hashes).size > 1 || (against && r.hash !== against)) return { ok: true, hashes };
    if (i < 4) await sleep(Math.max(0, 500 * (i + 1) - (Date.now() - t0)));
  }
  return { ok: new Set(hashes).size > 1, hashes };
}

async function centreMatches(page, want, ms = 1500) {
  const t0 = Date.now();
  let r;
  do {
    r = await radar(page);
    const w = typeof want === 'function' ? await want() : want;
    if (near(r.cx, w.x) && near(r.cy, w.y)) return { ok: true, r, w };
    if (Date.now() - t0 > ms) return { ok: false, r, w };
    await sleep(50);
  } while (true);
}

const portholeCentre = (page) => page.evaluate(() => {
  const p = document.querySelector('[data-porthole]');
  if (!p) return null;
  const b = p.getBoundingClientRect();
  return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
});

test('T19 [/ 1280x800] running: data-state "running", data-frames grows within 1 s, at least two different frames among 5 samples taken 500 ms apart, canvas width <= 2 x viewport width', async () => {
  const { page, context } = await site.open({});
  try {
    await waitForJsReady(page);
    const r = await radar(page);
    assert.equal(r.count, 1, `canvas[data-radar] count ${r.count}`);
    assert.equal(r.state, 'running', `data-state ${JSON.stringify(r.state)}`);
    const g = await framesGrow(page);
    assert.ok(g.ok, `data-frames did not grow within 1 s (${g.r0.frames} -> ${g.r.frames})`);
    const px = await pixelsChange(page);
    assert.ok(px.ok, `5 samples over 2 s were all identical (${px.hashes[0]})`);
    const vw = await page.evaluate(() => window.innerWidth);
    assert.ok(r.width <= vw * 2, `canvas width ${r.width} > 2 x ${vw}`);
  } finally {
    await context.close();
  }
});

test('T19 [/ 1280x800] 30 s of running produce 0 pageerror events', { timeout: 90000 }, async () => {
  const errors = [];
  const { page, context } = await site.open({ onPage: (p) => p.on('pageerror', (e) => errors.push(String(e && e.message ? e.message : e))) });
  try {
    await waitForJsReady(page);
    await sleep(30000);
    assert.equal((await radar(page)).state, 'running');
    assert.deepEqual(errors, [], `pageerror x${errors.length}`);
  } finally {
    await context.close();
  }
});

const setVisibility = (page, hidden) => page.evaluate((h) => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
  document.dispatchEvent(new Event('visibilitychange'));
}, hidden);

test('T19 [/ 1280x800] hidden: data-state "paused", frames and pixels unchanged for 1 s; visible again: "running", frames grow within 1 s, pixels change within 2 s', async () => {
  const { page, context } = await site.open({});
  try {
    await waitForJsReady(page);
    await sleep(300);
    await setVisibility(page, true);
    const t0 = Date.now();
    let r = await radar(page);
    while (r.state !== 'paused' && Date.now() - t0 < 1000) { await sleep(25); r = await radar(page); }
    assert.equal(r.state, 'paused', 'data-state after hiding');
    await sleep(100);
    const p0 = await radar(page, { pixels: true });
    await sleep(1000);
    const p1 = await radar(page, { pixels: true });
    assert.equal(p1.frames, p0.frames, 'data-frames changed while hidden');
    assert.equal(p1.hash, p0.hash, 'canvas pixels changed while hidden');
    assert.equal(p1.state, 'paused');
    await setVisibility(page, false);
    const t1 = Date.now();
    r = await radar(page);
    while (r.state !== 'running' && Date.now() - t1 < 1000) { await sleep(25); r = await radar(page); }
    assert.equal(r.state, 'running', 'data-state after showing again');
    const g = await framesGrow(page);
    assert.ok(g.ok, `data-frames did not grow within 1 s after resuming (${g.r0.frames} -> ${g.r.frames})`);
    const px = await pixelsChange(page, 2000, p1.hash);
    assert.ok(px.ok, 'canvas pixels did not change within 2 s after resuming');
  } finally {
    await context.close();
  }
});

test('T19 [/ 1280x800] centre: at the top (data-cx, data-cy) = (porthole centre x, max(porthole centre y, 400)) +/- 2; scrolled to the bottom data-cy = 400 +/- 2', async () => {
  const { page, context } = await site.open({});
  try {
    await waitForJsReady(page);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    const pc = await portholeCentre(page);
    assert.notEqual(pc, null, '[data-porthole] not found');
    const top = await centreMatches(page, async () => { const c = await portholeCentre(page); return { x: c.x, y: Math.max(c.y, 400) }; });
    assert.ok(top.ok, `top: data-cx/cy (${top.r.cx}, ${top.r.cy}), expected (${top.w.x.toFixed(1)}, ${top.w.y.toFixed(1)})`);
    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
    const t0 = Date.now();
    let r = await radar(page);
    while (!near(r.cy, 400) && Date.now() - t0 < 1500) { await sleep(50); r = await radar(page); }
    assert.ok(near(r.cy, 400), `bottom: data-cy ${r.cy}, expected 400`);
  } finally {
    await context.close();
  }
});

for (const key of ['resume', 'contact', 'harbour', 'notFound']) {
  test(`T19 [${PAGES[key].path} 1280x800] centre (data-cx, data-cy) = (922, 400) +/- 2 (72%, 50%)`, async () => {
    const { page, context } = await site.open({ path: PAGES[key].path });
    try {
      await waitForJsReady(page);
      const m = await centreMatches(page, { x: 922, y: 400 });
      assert.ok(m.ok, `data-cx/cy (${m.r.cx}, ${m.r.cy}), expected (922, 400)`);
    } finally {
      await context.close();
    }
  });
}

for (const key of FIVE_PAGES) {
  test(`T19 [${PAGES[key].path} 375x812] centre (data-cx, data-cy) = (188, 365) +/- 2 (50%, 45%)`, async () => {
    const { page, context } = await site.open({ path: PAGES[key].path, viewport: { width: 375, height: 812 } });
    try {
      await waitForJsReady(page);
      const m = await centreMatches(page, { x: 188, y: 365 });
      assert.ok(m.ok, `data-cx/cy (${m.r.cx}, ${m.r.cy}), expected (188, 365)`);
    } finally {
      await context.close();
    }
  });
}

test('T19 [/ reduce] static: data-state "static"; idle 2 s: data-frames and pixels unchanged; scroll to bottom and resize to 375x812: at most one redraw per scroll/resize event, then idle again, centre follows the rules', async () => {
  const { page, context } = await site.open({ contextOptions: { reducedMotion: 'reduce' } });
  try {
    await waitForJsReady(page);
    await sleep(300);
    const a = await radar(page, { pixels: true });
    assert.equal(a.count, 1, `canvas[data-radar] count ${a.count}`);
    assert.equal(a.state, 'static', `data-state ${JSON.stringify(a.state)}`);
    assert.equal(typeof a.frames, 'number', 'data-frames missing');
    await sleep(2000);
    const b = await radar(page, { pixels: true });
    assert.equal(b.frames, a.frames, 'data-frames changed while idle');
    assert.equal(b.hash, a.hash, 'pixels changed while idle');
    await page.evaluate(() => {
      window.__ev = 0;
      window.addEventListener('scroll', () => { window.__ev++; }, true);
      window.addEventListener('resize', () => { window.__ev++; });
    });
    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
    await sleep(1000);
    const c = await radar(page, { pixels: true });
    const ev1 = await page.evaluate(() => window.__ev);
    assert.ok(c.frames - b.frames <= ev1, `scroll: ${c.frames - b.frames} redraws for ${ev1} scroll/resize events`);
    assert.equal(c.state, 'static');
    assert.ok(near(c.cy, 400), `bottom: data-cy ${c.cy}, expected 400`);
    await sleep(1000);
    const c2 = await radar(page, { pixels: true });
    assert.equal(c2.frames, c.frames, 'data-frames kept changing after the scroll (drawing loop?)');
    assert.equal(c2.hash, c.hash, 'pixels kept changing after the scroll');
    await page.setViewportSize({ width: 375, height: 812 });
    await sleep(1000);
    const d = await radar(page, { pixels: true });
    const ev2 = await page.evaluate(() => window.__ev);
    assert.ok(d.frames - c2.frames <= ev2 - ev1, `resize: ${d.frames - c2.frames} redraws for ${ev2 - ev1} scroll/resize events`);
    assert.equal(d.state, 'static');
    assert.ok(near(d.cx, 188) && near(d.cy, 365), `after resize: data-cx/cy (${d.cx}, ${d.cy}), expected (188, 365)`);
    await sleep(1000);
    const d2 = await radar(page, { pixels: true });
    assert.equal(d2.frames, d.frames, 'data-frames kept changing after the resize');
    assert.equal(d2.hash, d.hash, 'pixels kept changing after the resize');
  } finally {
    await context.close();
  }
});

// (7) plan v2-6 review row R2 (D12 addition): ships are respawned only when the width changes or the height changes by
// more than 120 px; the canvas carries data-respawns (number of spawns, 1 after the first one).
test('T19 (7) [/ 1280x800] data-respawns is 1 after start; viewport height 800 -> 720 keeps it; width 1280 -> 1100 adds 1 (R2)', async () => {
  const { page, context } = await site.open({});
  try {
    await waitForJsReady(page);
    const get = () => page.evaluate(() => { const c = document.querySelector('canvas[data-radar]'); return c ? c.getAttribute('data-respawns') : 'no canvas'; });
    assert.equal(await get(), '1', 'data-respawns after start');
    await page.setViewportSize({ width: 1280, height: 720 });
    await sleep(800);
    assert.equal(await get(), '1', 'data-respawns after the height changed by 80 px');
    await page.setViewportSize({ width: 1100, height: 720 });
    let v = null;
    const t0 = Date.now();
    do { v = await get(); if (v === '2') break; await sleep(50); } while (Date.now() - t0 < 1500);
    assert.equal(v, '2', 'data-respawns after the width changed');
    await sleep(500);
    assert.equal(await get(), '2', 'data-respawns 500 ms later (exactly one respawn for one width change)');
  } finally {
    await context.close();
  }
});

// (7) review round 2 row V5: the 120 px threshold itself. Fresh page per case at 1280x800.
for (const [h, want] of [[690, '1'], [650, '2']]) {
  test(`T19 (7) V5 [/ 1280x800] viewport height 800 -> ${h} (${800 - h} px): data-respawns ${want === '1' ? 'stays 1' : 'becomes 2'}`, async () => {
    const { page, context } = await site.open({});
    try {
      await waitForJsReady(page);
      const get = () => page.evaluate(() => { const c = document.querySelector('canvas[data-radar]'); return c ? c.getAttribute('data-respawns') : 'no canvas'; });
      assert.equal(await get(), '1', 'data-respawns after start');
      await page.setViewportSize({ width: 1280, height: h });
      let v = null;
      const t0 = Date.now();
      do { v = await get(); if (v === want && want !== '1') break; await sleep(50); } while (Date.now() - t0 < 1500);
      assert.equal(v, want, `data-respawns after the height changed to ${h}`);
      await sleep(300);
      assert.equal(await get(), want, `data-respawns 300 ms later`);
    } finally {
      await context.close();
    }
  });
}

// (8) user request 2026-12-15 09:08 (plan row C2): the radar dims in the content area. Home 1280x800: 1 s after
// scrolling to #experience the computed canvas opacity is 0.5..0.6; 1 s after scrolling back to the top it is 1.
// Pages without a hero stay at 1 (checked at the top and 1 s after scrolling to the bottom).
const canvasOpacity = (page) => page.evaluate(() => { const c = document.querySelector('canvas[data-radar]'); return c ? Number(getComputedStyle(c).opacity) : null; });
test('T19 (8) [/ 1280x800] C2: canvas[data-radar] opacity 0.5-0.6 one second after scrolling to #experience, 1 one second after scrolling back to the top', async () => {
  const { page, context } = await site.open({});
  try {
    await waitForJsReady(page);
    assert.equal(await canvasOpacity(page), 1, 'opacity at the top before scrolling');
    const found = await page.evaluate(() => { const e = document.querySelector('#experience'); if (!e) return false; e.scrollIntoView({ block: 'start', behavior: 'instant' }); return true; });
    assert.ok(found, 'no #experience');
    await sleep(1000);
    const dim = await canvasOpacity(page);
    assert.ok(dim >= 0.5 && dim <= 0.6, `opacity at #experience ${dim} (scrollY ${await page.evaluate(() => scrollY)})`);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await sleep(1000);
    assert.equal(await canvasOpacity(page), 1, 'opacity back at the top');
  } finally {
    await context.close();
  }
});
for (const key of ['resume', 'contact', 'harbour', 'notFound']) {
  test(`T19 (8) [${PAGES[key].path} 1280x800] C2: page without a hero, canvas[data-radar] opacity stays 1 (top, and 1 s after scrolling to the bottom)`, async () => {
    const { page, context } = await site.open({ path: PAGES[key].path });
    try {
      await waitForJsReady(page);
      assert.equal(await canvasOpacity(page), 1, 'opacity at the top');
      await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
      await sleep(1000);
      assert.equal(await canvasOpacity(page), 1, `opacity at the bottom (scrollY ${await page.evaluate(() => scrollY)})`);
    } finally {
      await context.close();
    }
  });
}
