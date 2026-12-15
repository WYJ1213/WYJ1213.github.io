// Stage B1: GT16 accessibility (G10, B plan v4 section 5: Tab check limited to visible, enabled buttons) and
// GT17 events (G11, D15). The 30 s pageerror run is in b1_gt16_run30s.test.mjs. ASCII-only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDebug, closeAll, naval, rootFocus, waitPhase, sleep, tabReach } from './helpers/browser.mjs';

test('B1 GT16 reduced motion: data-reduced-motion="true"; root and canvas computed transform stay "none" over 30 animation frames while firing', async () => {
  const { page, context, errors } = await openDebug({ seed: 9, ship: 'BB' }, { reducedMotion: 'reduce' });
  try {
    assert.equal(await page.evaluate(() => window.__gh.root().getAttribute('data-reduced-motion')), 'true');
    await rootFocus(page);
    const bad = await page.evaluate(async () => {
      const r = window.__gh.root();
      const c = r.querySelector('canvas[data-naval-canvas]');
      const out = [];
      for (let f = 0; f < 30; f++) {
        if (f % 5 === 0) r.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true }));
        await new Promise((res) => requestAnimationFrame(res));
        for (const [n, e] of [['root', r], ['canvas', c]]) {
          const t = e ? getComputedStyle(e).transform : '(missing)';
          if (t !== 'none') out.push(`frame ${f} ${n}: ${t}`);
        }
      }
      return out;
    });
    assert.deepEqual(bad, []);
    assert.deepEqual(errors, []);
  } finally {
    await closeAll(context);
  }
});

test('B1 GT16 pause layer and end layer: every visible enabled button is reachable by Tab and has visible text or aria-label', async () => {
  const { page, context } = await openDebug({ seed: 9, ship: 'BB' });
  try {
    await naval(page, 'freeze');
    await rootFocus(page);
    await page.keyboard.press('Escape');
    await waitPhase(page, 'paused', 3000);
    let r = await tabReach(page);
    assert.ok(r.list.length >= 2, `paused: only ${r.list.length} visible enabled buttons`);
    assert.deepEqual(r.missing, [], 'paused: not reachable by Tab');
    assert.deepEqual(r.noName, [], 'paused: no text or aria-label');
    await page.locator('[data-pause] button[data-action="resume"]').click();
    await waitPhase(page, 'playing', 3000);
    await naval(page, 'forceResult', 'green');
    await waitPhase(page, 'over', 3000);
    r = await tabReach(page);
    assert.ok(r.list.length >= 2, `over: only ${r.list.length} visible enabled buttons`);
    assert.deepEqual(r.missing, [], 'over: not reachable by Tab');
    assert.deepEqual(r.noName, [], 'over: no text or aria-label');
  } finally {
    await closeAll(context);
  }
});

const activeLog = (page) => page.evaluate(() => window.__activeLog.slice());

test('B1 GT17 naval-game:active: start true, Esc false, resume true, end false; back to menu after a pause adds nothing new', async () => {
  const { page, context } = await openDebug({ seed: 1, ship: 'DD' });
  try {
    await naval(page, 'freeze');
    assert.deepEqual(await activeLog(page), [true], 'after the match started');
    await rootFocus(page);
    await page.keyboard.press('Escape');
    await waitPhase(page, 'paused', 3000);
    assert.deepEqual(await activeLog(page), [true, false], 'after Esc');
    await page.keyboard.press('Escape');
    await waitPhase(page, 'playing', 3000);
    assert.deepEqual(await activeLog(page), [true, false, true], 'after resume');
    await naval(page, 'forceResult', 'green');
    await waitPhase(page, 'over', 3000);
    await sleep(100);
    assert.deepEqual(await activeLog(page), [true, false, true, false], 'after the end');
  } finally {
    await closeAll(context);
  }
});

test('B1 GT17 / D15 naval-game:active false on quit to menu from playing-then-pause and on visibilitychange pause; true again on Play again', async () => {
  const { page, context } = await openDebug({ seed: 1, ship: 'DD' });
  try {
    await naval(page, 'freeze');
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitPhase(page, 'paused', 3000);
    assert.deepEqual(await activeLog(page), [true, false], 'visibilitychange pause');
    await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); });
    await page.locator('[data-pause] button[data-action="quit"]').click();
    await waitPhase(page, 'menu', 3000);
    await sleep(100);
    assert.deepEqual(await activeLog(page), [true, false], 'quit from paused (already inactive) must not add events');
  } finally {
    await closeAll(context);
  }
  const o = await openDebug({ seed: 1, ship: 'DD' });
  try {
    await naval(o.page, 'freeze');
    await naval(o.page, 'forceResult', 'red');
    await waitPhase(o.page, 'over', 3000);
    await o.page.locator('[data-over] button[data-action="play-again"]').click();
    await waitPhase(o.page, 'playing', 3000);
    assert.deepEqual(await activeLog(o.page), [true, false, true], 'play again');
  } finally {
    await closeAll(o.context);
  }
});
