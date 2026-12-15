// Stage B1, GT16 (G10): 30 s of real-time play (not frozen) with no pageerror and no console error. Separate file so
// it runs in parallel with the other files. ASCII-only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDebug, closeAll, getState, rootFocus, sleep, timeGroup } from './helpers/browser.mjs';

test('B1 GT16 30 s real-time run (player DD, keys pressed now and then): 0 pageerror, the match advanced about 30 s', async () => {
  await timeGroup('b1 GT16 30 s run', async () => {
    const { page, context, errors } = await openDebug({ seed: 21, ship: 'DD' });
    const consoleErrors = [];
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
    try {
      await rootFocus(page);
      const t0 = (await getState(page)).tick;
      const keys = ['w', ' ', 'd', 'e', 'a', ' '];
      for (let i = 0; i < 30; i++) {
        await page.keyboard.press(keys[i % keys.length]);
        await sleep(1000);
      }
      const s = await getState(page);
      const ran = s.result ? true : s.tick - t0 >= 30 * 60 * 0.8;
      assert.ok(ran, `only ${s.tick - t0} ticks in 30 s (expected about 1800)`);
      assert.deepEqual(errors, [], 'pageerror');
      assert.deepEqual(consoleErrors, [], 'console errors');
    } finally {
      await closeAll(context);
    }
  });
});
