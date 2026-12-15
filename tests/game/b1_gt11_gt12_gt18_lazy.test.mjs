// Stage B1: GT11 lazy loading (G1), GT12 size budget (G12), GT18 production page (G1). ASCII-only.
// Entry pages (B plan 4.10, v20): /harbour/ of the test build (GT11 / GT12) and /harbour/ of the production build
// out/ (GT18), replacing /naval-dev/ and /naval-dev/prod/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { openGame, closeAll, DEV, PROD, E, sleep, timeGroup, pollUntil } from './helpers/browser.mjs';
import { A_SCALARS } from './helpers/copy_expected.mjs';

const MARKER = E.ENGINE_MARKER;
// GAME_COPY.help contains U+00B7; a bundle may keep it raw or escape it.
const HELP_FORMS = ['\u00b7', '\\xb7', '\\xB7', '\\u00b7', '\\u00B7'].map((d) => A_SCALARS.help.split('\u00b7').join(d));
const hasHelp = (body) => HELP_FORMS.some((h) => body.includes(h));

function isJs(resp) {
  const ct = (resp.headers()['content-type'] || '').toLowerCase();
  return ct.includes('javascript') || /\.m?js(\?|$)/.test(resp.url());
}

// Records every request time and every JS response body (by URL, first one kept).
function recorder(page) {
  const rec = { last: Date.now(), pending: 0, js: new Map() };
  page.on('request', () => { rec.last = Date.now(); rec.pending++; });
  const done = () => { rec.last = Date.now(); rec.pending = Math.max(0, rec.pending - 1); };
  page.on('requestfinished', done);
  page.on('requestfailed', done);
  page.on('response', (resp) => {
    if (!isJs(resp) || rec.js.has(resp.url())) return;
    rec.js.set(resp.url(), resp.body().then((b) => b, () => Buffer.alloc(0)));
  });
  return rec;
}

// Wait until no request started or finished for `quiet` ms (max `max` ms).
async function waitQuiet(rec, quiet = 1000, max = 15000) {
  const t0 = Date.now();
  for (;;) {
    if (rec.pending === 0 && Date.now() - rec.last >= quiet) return true;
    if (Date.now() - t0 > max) return false;
    await sleep(50);
  }
}

async function bodies(rec, urls) {
  const out = [];
  for (const u of urls) out.push({ url: u, body: await rec.js.get(u) });
  return out;
}

let capture = null;
// One capture for GT11 and GT12 (main plan GT12: "the same capture"). Fresh context, recorder attached before navigation.
function devCapture() {
  if (!capture) {
    capture = timeGroup('b1 GT11/GT12 capture', async () => {
      let rec;
      const o = await openGame({ path: DEV, beforeGoto: (page) => { rec = recorder(page); } });
      const { page, context, errors } = o;
      try {
        const q1 = await waitQuiet(rec);
        const before = [...rec.js.keys()];
        const pre = await bodies(rec, before);
        const info = { rootBefore: await page.evaluate(() => !!document.querySelector('[data-naval-game]')), launchCount: await page.locator('button[data-action="launch"]').count() };
        let after = [];
        let menu = false;
        let q2 = false;
        if (info.launchCount === 1) {
          await page.locator('button[data-action="launch"]').click();
          menu = await pollUntil(page, () => { const r = document.querySelector('[data-naval-game]'); return !!r && r.getAttribute('data-phase') === 'menu'; }, null, { timeout: 10000, interval: 20 });
          q2 = await waitQuiet(rec);
          after = await bodies(rec, [...rec.js.keys()].filter((u) => !before.includes(u)));
        }
        return { q1, q2, pre, after, menu, errors, ...info };
      } finally {
        await closeAll(context);
      }
    });
  }
  return capture;
}

test('B1 GT11 /harbour/ (test build): before Launch no JS response holds ENGINE_MARKER or GAME_COPY.help; after Launch (menu) at least one new JS response holds each', async () => {
  const c = await devCapture();
  assert.ok(c.q1, 'the page did not go quiet (1 s without requests) within 15 s after load');
  assert.equal(c.rootBefore, false, '[data-naval-game] present before Launch (no launch parameter given)');
  assert.equal(c.launchCount, 1, 'button[data-action="launch"] count');
  assert.ok(c.pre.length > 0, 'no JS responses recorded before Launch (recorder not working?)');
  const preBad = c.pre.filter((r) => r.body.toString('utf8').includes(MARKER) || hasHelp(r.body.toString('utf8'))).map((r) => r.url);
  assert.deepEqual(preBad, [], 'JS loaded before Launch contains the engine marker or the help text');
  assert.ok(c.menu, 'after Launch [data-naval-game][data-phase="menu"] did not appear within 10 s');
  assert.ok(c.q2, 'no 1 s quiet period within 15 s after Launch');
  const withMarker = c.after.filter((r) => r.body.toString('utf8').includes(MARKER)).length;
  const withHelp = c.after.filter((r) => hasHelp(r.body.toString('utf8'))).length;
  assert.ok(withMarker >= 1, `no JS response after Launch contains ${MARKER} (${c.after.length} new JS responses)`);
  assert.ok(withHelp >= 1, `no JS response after Launch contains GAME_COPY.help (${c.after.length} new JS responses)`);
  assert.deepEqual(c.errors, [], 'pageerror');
});

test('B1 GT12 JS loaded after Launch: sum of gzip -9 sizes of each new JS response <= 61440 bytes', async () => {
  const c = await devCapture();
  assert.ok(c.menu, 'Launch did not reach the menu (see GT11)');
  assert.ok(c.after.length >= 1, 'no JS response after Launch');
  const sizes = c.after.map((r) => ({ url: r.url.replace(/^https?:\/\/[^/]+/, ''), gz: zlib.gzipSync(r.body, { level: 9 }).length }));
  const total = sizes.reduce((s, x) => s + x.gz, 0);
  console.log(`[GT12] ${sizes.length} JS responses after Launch, gzip -9 total ${total} bytes`);
  assert.ok(total <= 61440, `gzip total ${total} > 61440: ${sizes.map((s) => `${s.url} ${s.gz}`).join(', ')}`);
});

test('B1 GT18 production build /harbour/?seed=1&ship=DD&launch=1&debug=1: parameters ignored, no engine before Launch, no window.__naval; Launch shows the menu', async () => {
  await timeGroup('b1 GT18', async () => {
    let rec;
    const o = await openGame({ prod: true, path: `${PROD}?seed=1&ship=DD&launch=1&debug=1`, beforeGoto: (p) => { rec = recorder(p); } });
    const { page } = o;
    try {
      assert.ok(await waitQuiet(rec), 'not quiet within 15 s after load');
      const pre = await bodies(rec, [...rec.js.keys()]);
      const bad = pre.filter((r) => r.body.toString('utf8').includes(MARKER)).map((r) => r.url);
      assert.deepEqual(bad, [], 'JS with the engine marker loaded before Launch on the prod page');
      assert.equal(await page.evaluate(() => typeof window.__naval), 'undefined', 'window.__naval before Launch');
      assert.equal(await page.evaluate(() => document.querySelectorAll('[data-naval-game]').length), 0, '[data-naval-game] before Launch (launch=1 must be ignored)');
      assert.equal(await page.locator('button[data-action="launch"]').count(), 1, 'button[data-action="launch"] count');
      await page.locator('button[data-action="launch"]').click();
      const menu = await pollUntil(page, () => { const r = document.querySelector('[data-naval-game]'); return !!r && r.getAttribute('data-phase') === 'menu'; }, null, { timeout: 10000, interval: 20 });
      assert.ok(menu, `after Launch data-phase is ${JSON.stringify(await page.evaluate(() => { const r = document.querySelector('[data-naval-game]'); return r && r.getAttribute('data-phase'); }))}, expected "menu" (ship must be ignored)`);
      await sleep(500);
      assert.equal(await page.evaluate(() => document.querySelector('[data-naval-game]').getAttribute('data-phase')), 'menu', 'phase left the menu by itself');
      assert.equal(await page.evaluate(() => typeof window.__naval), 'undefined', 'window.__naval after Launch on the prod page');
    } finally {
      await closeAll(o.context);
    }
  });
});
