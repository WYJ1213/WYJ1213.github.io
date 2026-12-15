// Stage B3, GT14 layout over the device table (B plan v4 sections 4 and 5), touch contexts (width < 1024:
// isMobile + hasTouch; >= 1024: hasTouch). Sizes run in parallel pages. ASCII-only.
// Landscape: playing fills the viewport (position fixed), joystick / special (>= 56) / pause in the viewport, >= 44,
//   not covered (elementFromPoint); root touch-action none while playing, not none on the pause and end layers;
//   pause and end layer buttons >= 44 inside the viewport; text >= 12 px; no horizontal scroll.
// Portrait: the menu becomes rotate with a Watch button (>= 44, in the viewport); tapping it starts a watch match
//   (playing, hint gone, canvas and pause key in the viewport, no isPlayer ship); end layer buttons in the viewport.
// Representative portrait sizes: frozen watch, rotate twice -> state unchanged, no rotate; then runs on; forced end ->
//   end layer in the viewport, Play again watches again, records unchanged.
// Mouse contexts: data-touch false, never rotate, 16:9 canvas.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, openDebug, closeAll, devUrl, naval, getState, waitPhase, ensureLaunched, horizontalScrollProblems, touchScreen, sizeName, readRecords, pollUntil } from './helpers/browser.mjs';
import { DEVICES, LANDSCAPE, PORTRAIT, PORTRAIT_REPRESENTATIVE, SIZE_CONCURRENCY } from './helpers/devices.mjs';
import { touchControls, controlProblems, layerButtonProblems, smallText, rootStyle, centreOf } from './helpers/touch.mjs';

function wall(name) {
  let t0 = 0;
  before(() => { t0 = performance.now(); });
  after(() => console.log(`[timing] ${name}: ${((performance.now() - t0) / 1000).toFixed(1)} s wall`));
}

async function tapSel(page, context, sel) {
  const c = await centreOf(page, sel);
  if (!c) throw new Error(`${sel} missing`);
  const t = await touchScreen(context, page);
  await t.tap({ x: c.x, y: c.y, id: 0 });
  await t.detach();
}

describe('B3 GT14 layout, landscape touch sizes (play)', { concurrency: SIZE_CONCURRENCY }, () => {
  wall('b3 GT14 layout landscape');
  for (const size of LANDSCAPE) {
    it(`B3 GT14 [${sizeName(size)} touch] playing fills the viewport; controls >= 44 (special >= 56), inside and not covered; touch-action none; pause / end layers usable; no horizontal scroll`, async () => {
      const { page, context, errors } = await openDebug({ seed: 3, ship: 'DD' }, { size, touch: true });
      try {
        await naval(page, 'freeze');
        const p = [];
        const rs = await rootStyle(page);
        if (rs.touch !== 'true') p.push(`data-touch ${rs.touch}`);
        if (rs.position !== 'fixed') p.push(`root position ${rs.position}`);
        const r = rs.rect;
        if (Math.abs(r.left) > 1 || Math.abs(r.top) > 1 || Math.abs(r.right - rs.vw) > 1 || Math.abs(r.bottom - rs.vh) > 1) p.push(`root box ${JSON.stringify(r)} does not fill ${rs.vw} x ${rs.vh}`);
        if (rs.touchAction !== 'none') p.push(`root touch-action ${rs.touchAction} while playing`);
        p.push(...controlProblems(await touchControls(page)));
        const canvas = await page.evaluate(() => { const c = document.querySelector('canvas[data-naval-canvas]'); return c && window.__gh.inViewport(window.__gh.rect(c), 1); });
        if (!canvas) p.push('canvas missing or not inside the viewport');
        p.push(...(await smallText(page)).map((x) => `text < 12px: ${x}`));
        p.push(...(await horizontalScrollProblems(page)));
        await tapSel(page, context, 'button[data-action="pause"]');
        await waitPhase(page, 'paused', 3000);
        p.push(...(await layerButtonProblems(page, '[data-pause]')));
        if ((await rootStyle(page)).touchAction === 'none') p.push('root touch-action none on the pause layer (B plan: pan-y)');
        await tapSel(page, context, '[data-pause] button[data-action="resume"]');
        await waitPhase(page, 'playing', 3000);
        await naval(page, 'forceResult', 'green');
        await waitPhase(page, 'over', 3000);
        p.push(...(await layerButtonProblems(page, '[data-over]')));
        if ((await rootStyle(page)).touchAction === 'none') p.push('root touch-action none on the end layer (B plan: pan-y)');
        p.push(...(await horizontalScrollProblems(page, 2)));
        assert.deepEqual(p, []);
        assert.deepEqual(errors, [], 'pageerror');
      } finally {
        await closeAll(context);
      }
    });
  }
});

describe('B3 GT14 layout, portrait touch sizes (rotate, then watch)', { concurrency: SIZE_CONCURRENCY }, () => {
  wall('b3 GT14 layout portrait');
  for (const size of PORTRAIT) {
    it(`B3 GT14 [${sizeName(size)} touch] menu -> rotate with a Watch button (>= 44, inside); tapping Watch starts a watch match (hint gone, canvas and pause key inside, no isPlayer); end layer inside; no horizontal scroll`, async () => {
      const { page, context, errors } = await openGame({ path: devUrl({ seed: 3, launch: 1, debug: 1 }), size, touch: true });
      try {
        await ensureLaunched(page);
        await waitPhase(page, 'rotate', 5000);
        const p = [];
        const rs = await rootStyle(page);
        if (rs.touch !== 'true') p.push(`data-touch ${rs.touch}`);
        if (rs.touchAction === 'none') p.push('root touch-action none in rotate (B plan: pan-y)');
        const hint = await page.evaluate(() => {
          const h = window.__gh.root().querySelector('[data-rotate-hint]');
          return h && { visible: window.__gh.visible(h), watch: h.querySelectorAll('button[data-action="watch"]').length };
        });
        if (!hint || !hint.visible) p.push('[data-rotate-hint] missing or not visible');
        else if (hint.watch !== 1) p.push(`[data-rotate-hint] has ${hint.watch} Watch buttons`);
        p.push(...(await layerButtonProblems(page, '[data-rotate-hint]')));
        p.push(...(await horizontalScrollProblems(page)));
        assert.deepEqual(p, [], 'rotate screen');
        await tapSel(page, context, '[data-rotate-hint] button[data-action="watch"]');
        await waitPhase(page, 'playing', 5000);
        await naval(page, 'freeze');
        const q = [];
        const gone = await page.evaluate(() => [...document.querySelectorAll('[data-rotate-hint]')].every((e) => !window.__gh.visible(e)));
        if (!gone) q.push('[data-rotate-hint] still visible during the watch match');
        const canvas = await page.evaluate(() => { const c = document.querySelector('canvas[data-naval-canvas]'); return c && window.__gh.visible(c) && window.__gh.inViewport(window.__gh.rect(c), 1); });
        if (!canvas) q.push('canvas missing or not inside the viewport');
        q.push(...controlProblems(await touchControls(page), ['pause']));
        const s = await getState(page);
        if (s.ships.some((x) => x.isPlayer)) q.push('a ship has isPlayer in the watch match');
        q.push(...(await horizontalScrollProblems(page, 2)));
        await naval(page, 'forceResult', 'red');
        await waitPhase(page, 'over', 3000);
        q.push(...(await layerButtonProblems(page, '[data-over]')));
        assert.deepEqual(q, [], 'watch match');
        assert.deepEqual(errors, [], 'pageerror');
      } finally {
        await closeAll(context);
      }
    });
  }
});

describe('B3 GT14 portrait watch, representative sizes: rotating a watch match never enters rotate', { concurrency: 3 }, () => {
  wall('b3 GT14 portrait watch rotate');
  for (const size of PORTRAIT_REPRESENTATIVE) {
    it(`B3 GT14 [${sizeName(size)} touch] frozen watch: landscape and back keep the state and phase playing; unfreeze runs on; forced end shows the end layer inside the viewport; Play again watches again; records untouched`, async () => {
      const { page, context, errors } = await openGame({ path: devUrl({ seed: 8, launch: 1, debug: 1 }), size, touch: true });
      try {
        await ensureLaunched(page);
        await waitPhase(page, 'rotate', 5000);
        await tapSel(page, context, '[data-rotate-hint] button[data-action="watch"]');
        await waitPhase(page, 'playing', 5000);
        await naval(page, 'freeze');
        const s0 = await getState(page);
        await page.setViewportSize({ width: size.height, height: size.width });
        await page.evaluate(() => window.__gh.frame());
        await page.waitForTimeout(150);
        assert.equal(await page.evaluate(() => window.__gh.phase()), 'playing', 'phase after turning to landscape');
        await page.setViewportSize({ width: size.width, height: size.height });
        await page.evaluate(() => window.__gh.frame());
        await page.waitForTimeout(150);
        assert.equal(await page.evaluate(() => window.__gh.phase()), 'playing', 'phase after turning back to portrait');
        assert.deepEqual(await getState(page), s0, 'state changed by rotating a frozen watch match');
        await naval(page, 'unfreeze');
        const ran = await pollUntil(page, (t) => window.__naval.getState().tick >= t + 20, s0.tick, { timeout: 3000 });
        assert.ok(ran, 'watch match did not run on after unfreeze');
        await naval(page, 'freeze');
        await naval(page, 'forceResult', 'green');
        await waitPhase(page, 'over', 3000);
        assert.deepEqual(await layerButtonProblems(page, '[data-over]'), []);
        await tapSel(page, context, '[data-over] button[data-action="play-again"]');
        await waitPhase(page, 'playing', 5000);
        await naval(page, 'freeze');
        const s1 = await getState(page);
        assert.ok(s1.result === null && !s1.ships.some((x) => x.isPlayer), 'Play again after a watch match must start another watch match');
        assert.equal(await readRecords(page), null, 'records written by a watch match');
        assert.deepEqual(errors, []);
      } finally {
        await closeAll(context);
      }
    });
  }
});

describe('B3 GT14 mouse contexts: no rotate at any size, 16:9 canvas, no horizontal scroll', { concurrency: 3 }, () => {
  wall('b3 GT14 mouse');
  for (const size of [{ width: 375, height: 812 }, { width: 320, height: 568 }, { width: 768, height: 1024 }, { width: 1280, height: 800 }]) {
    it(`B3 GT14 [${sizeName(size)} mouse] data-touch false; menu (not rotate); Start plays in a 16:9 box`, async () => {
      const { page, context } = await openGame({ path: devUrl({ seed: 3, launch: 1, debug: 1 }), size, touch: false });
      try {
        await ensureLaunched(page);
        await waitPhase(page, 'menu', 5000);
        const rs = await rootStyle(page);
        assert.equal(rs.touch, 'false');
        assert.deepEqual(await horizontalScrollProblems(page, 2), []);
        await page.locator('button[data-action="start"]').click();
        await waitPhase(page, 'playing', 5000);
        const c = await page.evaluate(() => window.__gh.rect(document.querySelector('canvas[data-naval-canvas]')));
        assert.ok(Math.abs(c.width / c.height - 16 / 9) < 0.02, `canvas ${c.width} x ${c.height}`);
        assert.ok(c.left >= -0.5 && c.right <= size.width + 0.5, `canvas wider than the viewport: ${JSON.stringify(c)}`);
        assert.deepEqual(await horizontalScrollProblems(page, 2), []);
      } finally {
        await closeAll(context);
      }
    });
  }
});

// Guard: the device table is the 34 sizes of the website plan plus 568x320.
it('B3 device table: 35 sizes, 10 landscape and 25 portrait, widths 320-1376', () => {
  assert.equal(DEVICES.length, 35);
  assert.equal(new Set(DEVICES.map(sizeName)).size, 35);
  assert.deepEqual([LANDSCAPE.length, PORTRAIT.length], [10, 25]);
  assert.deepEqual([Math.min(...DEVICES.map((d) => d.width)), Math.max(...DEVICES.map((d) => d.width))], [320, 1376]);
});
