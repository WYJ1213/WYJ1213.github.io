// T25 in-site navigation (plan v2-6 T25 row; D11, D12). Open / and only click nav links: Home -> Contact -> Resume ->
// Harbour -> Home, no reload, no goto. A token stored on window before the first click must survive every step
// (proves there was no full page load). Each step waits until the URL path and the main id are the target's.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { makeSite, PAGES, waitForJsReady, sleep, pollUntil } from './helpers/site.mjs';

const site = makeSite();
after(() => site.close());

const STEPS = ['contact', 'resume', 'harbour', 'home'];
const radar = (page, opts = {}) => page.evaluate((o) => window.__radar(o), opts);
const near = (a, b) => typeof a === 'number' && Math.abs(a - b) <= 2;

async function go(page, key) {
  await page.click(`nav[data-nav] a[data-nav-link="${key}"]`, { timeout: 5000 });
  const ok = await pollUntil(page, ({ p, m }) => location.pathname === p && document.querySelector('main') && document.querySelector('main').id === m, { p: PAGES[key].path, m: PAGES[key].main }, { timeout: 10000, interval: 50 });
  assert.ok(ok, `after clicking ${key}: path ${await page.evaluate(() => location.pathname)}, main#${await page.evaluate(() => (document.querySelector('main') || {}).id)}`);
  assert.equal(await page.evaluate(() => window.__t25token), 'kept', `${key}: the page was reloaded (window token lost)`);
}

async function expectedCentre(page, key, narrow) {
  if (narrow) return { x: 188, y: 365 };
  if (key !== 'home') return { x: 922, y: 400 };
  const c = await page.evaluate(() => { const p = document.querySelector('[data-porthole]'); if (!p) return null; const b = p.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
  return c ? { x: c.x, y: Math.max(c.y, 400) } : { x: NaN, y: NaN };
}

async function centreOk(page, key, narrow) {
  const t0 = Date.now();
  let r;
  let w;
  do {
    r = await radar(page);
    w = await expectedCentre(page, key, narrow);
    if (near(r.cx, w.x) && near(r.cy, w.y)) return { ok: true, r, w };
    await sleep(50);
  } while (Date.now() - t0 < 1500);
  return { ok: false, r, w };
}

test('T25 [1280x800] Home -> Contact -> Resume -> Harbour -> Home by nav clicks: one radar "running" with the right centre and growing frames, right aria-current, one svg[data-viola], 0 pageerror; back home: bottom data-cy 400, a chibi click still plays', async () => {
  const errors = [];
  const { page, context } = await site.open({ onPage: (p) => p.on('pageerror', (e) => errors.push(String(e && e.message ? e.message : e))) });
  try {
    await waitForJsReady(page);
    await page.evaluate(() => { window.__t25token = 'kept'; });
    for (const key of STEPS) {
      await go(page, key);
      const r = await radar(page);
      assert.equal(r.count, 1, `${key}: canvas[data-radar] count ${r.count}`);
      const st = await pollUntil(page, () => (document.querySelector('canvas[data-radar]') || {}).getAttribute?.('data-state') === 'running', null, { timeout: 1000 });
      assert.ok(st, `${key}: data-state ${JSON.stringify((await radar(page)).state)}, expected "running"`);
      const c = await centreOk(page, key, false);
      assert.ok(c.ok, `${key}: data-cx/cy (${c.r.cx}, ${c.r.cy}), expected (${c.w.x}, ${c.w.y})`);
      const f0 = (await radar(page)).frames;
      const grew = await pollUntil(page, (f) => { const x = document.querySelector('canvas[data-radar]'); return x && Number(x.getAttribute('data-frames')) > f; }, f0, { timeout: 1000, interval: 50 });
      assert.ok(grew, `${key}: data-frames did not grow within 1 s (${f0})`);
      const nav = await page.evaluate(() => [...document.querySelectorAll('nav[data-nav] a[data-nav-link][aria-current="page"]')].map((a) => a.getAttribute('data-nav-link')));
      assert.deepEqual(nav, [PAGES[key].nav], `${key}: aria-current`);
      assert.equal(await page.evaluate(() => document.querySelectorAll('svg[data-viola]').length), 1, `${key}: svg[data-viola] count`);
      assert.deepEqual(errors, [], `${key}: pageerror x${errors.length}`);
    }
    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
    const bottom = await pollUntil(page, () => { const x = document.querySelector('canvas[data-radar]'); return x && Math.abs(Number(x.getAttribute('data-cy')) - 400) <= 2; }, null, { timeout: 1500, interval: 50 });
    assert.ok(bottom, `home bottom: data-cy ${(await radar(page)).cy}, expected 400`);
    await page.locator('#off-duty button[data-chibi]').first().click({ timeout: 5000 });
    const a = await pollUntil(page, () => { const b = document.querySelector('#off-duty button[data-chibi]'); return b && b.getAttribute('data-action'); }, null, { timeout: 1000, interval: 20 });
    assert.ok(a, 'after navigating back home a chibi click did not set data-action');
    assert.deepEqual(errors, [], `pageerror x${errors.length}`);
  } finally {
    await context.close();
  }
});

test('T25 [375x812 reduce] same path: every step data-state "static", non-transparent pixels, centre (188, 365) +/- 2, no reload', async () => {
  const errors = [];
  const { page, context } = await site.open({ viewport: { width: 375, height: 812 }, contextOptions: { reducedMotion: 'reduce' }, onPage: (p) => p.on('pageerror', (e) => errors.push(String(e && e.message ? e.message : e))) });
  try {
    await waitForJsReady(page);
    await page.evaluate(() => { window.__t25token = 'kept'; });
    for (const key of STEPS) {
      await go(page, key);
      const st = await pollUntil(page, () => (document.querySelector('canvas[data-radar]') || {}).getAttribute?.('data-state') === 'static', null, { timeout: 1000 });
      const r = await radar(page, { opaque: true });
      assert.equal(r.count, 1, `${key}: canvas[data-radar] count ${r.count}`);
      assert.ok(st, `${key}: data-state ${JSON.stringify(r.state)}, expected "static"`);
      assert.ok(r.opaque, `${key}: canvas has no non-transparent pixel`);
      const c = await centreOk(page, key, true);
      assert.ok(c.ok, `${key}: data-cx/cy (${c.r.cx}, ${c.r.cy}), expected (188, 365)`);
      const nav = await page.evaluate(() => [...document.querySelectorAll('nav[data-nav] a[data-nav-link][aria-current="page"]')].map((a) => a.getAttribute('data-nav-link')));
      assert.deepEqual(nav, [PAGES[key].nav], `${key}: aria-current`);
    }
    assert.deepEqual(errors, [], `pageerror x${errors.length}`);
  } finally {
    await context.close();
  }
});

// Review row R15 (plan v2-6): 1280x800 with reduced motion. The page stays at scroll 0 throughout, so the only redraw
// trigger is the navigation itself (D12): data-frames must grow by exactly 1 per navigation (read 500 ms after the
// target main appeared), and the centre switches between the home rule (porthole centre, y = max(centre y, 400)) and
// (922, 400) on /contact/.
test('T25 (R15) [1280x800 reduce] / -> /contact/ -> / by nav clicks at scroll 0: data-state "static", centre porthole -> (922, 400) -> porthole (+/- 2), data-frames +1 per navigation, no reload', async () => {
  const errors = [];
  const { page, context } = await site.open({ viewport: { width: 1280, height: 800 }, contextOptions: { reducedMotion: 'reduce' }, onPage: (p) => p.on('pageerror', (e) => errors.push(String(e && e.message ? e.message : e))) });
  try {
    await waitForJsReady(page);
    await sleep(500);
    await page.evaluate(() => { window.__t25token = 'kept'; });
    let r0 = await radar(page);
    assert.equal(r0.state, 'static', `start: data-state ${JSON.stringify(r0.state)}`);
    const c0 = await centreOk(page, 'home', false);
    assert.ok(c0.ok, `start: data-cx/cy (${c0.r.cx}, ${c0.r.cy}), expected (${c0.w.x}, ${c0.w.y})`);
    r0 = await radar(page);
    for (const key of ['contact', 'home']) {
      await go(page, key);
      await sleep(500);
      const r = await radar(page);
      assert.equal(r.state, 'static', `${key}: data-state ${JSON.stringify(r.state)}`);
      assert.equal(await page.evaluate(() => scrollY), 0, `${key}: scrollY`);
      const c = await centreOk(page, key, false);
      assert.ok(c.ok, `${key}: data-cx/cy (${c.r.cx}, ${c.r.cy}), expected (${c.w.x}, ${c.w.y})`);
      assert.equal(r.frames, r0.frames + 1, `${key}: data-frames ${r0.frames} -> ${r.frames}, expected +1`);
      r0 = r;
    }
    assert.deepEqual(errors, [], `pageerror x${errors.length}`);
  } finally {
    await context.close();
  }
});
