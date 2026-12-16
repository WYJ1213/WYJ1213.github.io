// Stage C2, plan C v3.12 C2.13 (input source after a new match), C2.0 global clean-up on restart and on the result
// screen, C2.12 (key plaque hidden once the player sank). ASCII-only.
// New match (C2.13 second rule): R (from pause or the result screen), Play again and Set sail start a new match; a
//   mouse-mode player gets keyboard mode until the mouse moves on the canvas; a touch-mode player keeps touch mode.
//   Keyboard mode (C2.3 with C2.12): reloadRing and specialRing centred at (+28, -28) CSS px from the own ship (1.5 px),
//   no reticle, the canvas cursor is not "none". Touch mode: no reticle, no ring items, no key plaque.
//   To keep a stationary cursor from counting as a move, the mouse is moved out of the game (3, 3) before the restart
//   is triggered by keyboard, and right after the Play again click.
// Global clean-up (C2.0 table): U held with the fan shown, then pause + R, the result screen + R, or the result screen
//   + Play again: the new match draws no fan and the later U keyup fires nothing on the next three frames (the new
//   match starts with specialCd 0, checked).
// C2.12: on the frame the player sinks and after it, no key plaque (polled up to 1 s after the sinking frame).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDebug, closeAll, naval, getState, rootFocus, waitPhase, sleep } from './helpers/browser.mjs';
import { seaPoint } from './helpers/touch.mjs';
import {
  advanceDraw, redraw, currentDraw, items, canvasBox, toLocal, parkReds, installC2, torpedoEvents, FREEZE_AT_START, sinkPlayer,
} from './helpers/c2.mjs';

const R0 = Math.round;
const PLAY_AGAIN = '[data-over] button[data-action="play-again"]';

async function frozen(opts = {}) {
  const o = await openDebug({ seed: 5, ship: 'DD', difficulty: 'recruit' }, opts);
  await naval(o.page, 'freeze');
  if (!opts.touch) await rootFocus(o.page);
  await installC2(o.page);
  return o;
}
async function keyboardModeProblems(page, label) {
  const { s, d } = await advanceDraw(page, 1);
  const box = await canvasBox(page);
  const out = [];
  if (items(d, 'reticle').length) out.push(`${label}: reticle drawn`);
  const ship = toLocal(box, s.ships[0]);
  for (const type of ['reloadRing', 'specialRing']) {
    const r = items(d, type);
    if (r.length !== 1) { out.push(`${label}: ${r.length} ${type} items, expected 1`); continue; }
    if (Math.abs(r[0].x - ship.x - 28) > 1.5 || Math.abs(r[0].y - ship.y + 28) > 1.5) out.push(`${label}: ${type} at offset (${(r[0].x - ship.x).toFixed(1)}, ${(r[0].y - ship.y).toFixed(1)}), expected (+28, -28)`);
  }
  const cur = await page.evaluate(() => getComputedStyle(document.querySelector('canvas[data-naval-canvas]')).cursor);
  if (cur === 'none') out.push(`${label}: canvas cursor none (mouse mode kept)`);
  return out;
}
async function mouseMode(page) {
  const box = await canvasBox(page);
  const c = { x: R0(box.left + box.width * 0.5), y: R0(box.top + box.height * 0.35) };
  const d = await redraw(page, () => page.mouse.move(c.x, c.y + 1).then(() => page.mouse.move(c.x, c.y)), 'mouse move on the canvas');
  return items(d, 'reticle').length;
}
async function newMatch(page, how) {
  if (how === 'R from pause') {
    await rootFocus(page);
    await page.keyboard.press('Escape');
    await waitPhase(page, 'paused', 3000);
    await page.mouse.move(3, 3);
    await rootFocus(page);
    await page.keyboard.press('r');
  } else {
    await naval(page, 'forceResult', 'red');
    await waitPhase(page, 'over', 3000);
    if (how === 'R from the result screen') {
      await page.mouse.move(3, 3);
      await rootFocus(page);
      await page.keyboard.press('r');
    } else {
      await page.locator(PLAY_AGAIN).click();
      await page.mouse.move(3, 3);
    }
  }
  await waitPhase(page, 'playing', 5000);
  await naval(page, 'freeze');
  await rootFocus(page);
}

for (const how of ['R from pause', 'Play again']) {
  test(`C2.13 [1280x800 mouse, DD] after playing in mouse mode, a new match by ${how} starts in keyboard mode (rings at (+28, -28), no reticle, cursor not none); a mouse move on the canvas brings mouse mode back`, async () => {
    const { page, context, errors } = await frozen();
    try {
      assert.equal(await mouseMode(page), 1, 'setup: mouse mode (one reticle) before the new match');
      await newMatch(page, how);
      const p = await keyboardModeProblems(page, `after ${how}`);
      if ((await mouseMode(page)) !== 1) p.push('a mouse move on the canvas after the new match does not bring the reticle back');
      assert.deepEqual(p, []);
      assert.deepEqual(errors, []);
    } finally {
      await closeAll(context);
    }
  });
}

test('C2.13 [812x375 touch, DD] after playing in touch mode, Play again by a touch tap and R on the result screen both keep touch mode (no reticle, no rings, no key plaque)', async () => {
  const { page, context, errors } = await frozen({ size: { width: 812, height: 375 }, touch: true });
  try {
    const sea = await seaPoint(page);
    assert.ok(sea, 'setup: no free sea point');
    await page.touchscreen.tap(R0(sea.x), R0(sea.y));
    const check = async (label) => {
      const { d } = await advanceDraw(page, 1);
      const out = [];
      for (const type of ['reticle', 'reloadRing', 'specialRing']) if (items(d, type).length) out.push(`${label}: ${items(d, type).length} ${type} items in touch mode`);
      if (await page.evaluate(() => window.__c2.plaques().length)) out.push(`${label}: key plaque shown in touch mode`);
      return out;
    };
    const p = await check('setup (touch tap on the sea)');
    await naval(page, 'forceResult', 'red');
    await waitPhase(page, 'over', 3000);
    const b = await page.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, PLAY_AGAIN);
    assert.ok(b, 'setup: Play again missing');
    await page.touchscreen.tap(R0(b.x), R0(b.y));
    await waitPhase(page, 'playing', 5000);
    await naval(page, 'freeze');
    p.push(...(await check('after a touch tap on Play again')));
    await naval(page, 'forceResult', 'red');
    await waitPhase(page, 'over', 3000);
    await rootFocus(page);
    await page.keyboard.press('r');
    await waitPhase(page, 'playing', 5000);
    await naval(page, 'freeze');
    p.push(...(await check('after R on the result screen')));
    assert.deepEqual(p, []);
    assert.deepEqual(errors, []);
  } finally {
    await closeAll(context);
  }
});

for (const how of ['R from pause', 'R from the result screen', 'Play again']) {
  test(`C2.0 global clean-up [1280x800 mouse, DD] U held with the fan shown, new match by ${how}: no fan in the new match; the later U keyup fires nothing`, async () => {
    const { page, context, errors } = await frozen();
    try {
      await parkReds(page);
      await page.keyboard.down('u');
      await sleep(320);
      assert.equal(items((await currentDraw(page)).d, 'torpedoFan').length, 1, 'setup: fan while U is held');
      await newMatch(page, how);
      const s0 = await getState(page);
      assert.equal(s0.ships[0].specialCd, 0, 'setup: the new match does not start with the special ready');
      await parkReds(page);
      const p = [];
      const { d } = await advanceDraw(page, 1);
      if (items(d, 'torpedoFan').length) p.push('fan drawn in the new match');
      await page.keyboard.up('u');
      for (let i = 0; i < 3; i++) {
        const r = await advanceDraw(page, 1);
        if (torpedoEvents(r.s)) p.push(`frame ${i + 1} after the keyup: ${torpedoEvents(r.s)} volleys`);
        if (items(r.d, 'torpedoFan').length) p.push(`frame ${i + 1} after the keyup: fan drawn`);
      }
      assert.deepEqual(p, []);
      assert.deepEqual(errors, []);
    } finally {
      await closeAll(context);
    }
  });
}

test('C2.12 [1280x800 mouse, DD, seed 5, frozen from tick 0] the key plaque is shown before and hidden once the player sank (and stays hidden)', async () => {
  const o = await openDebug({ seed: 5, ship: 'DD', difficulty: 'recruit' }, { initScript: FREEZE_AT_START });
  const { page, context, errors } = o;
  try {
    await naval(page, 'freeze');
    await rootFocus(page);
    await installC2(page);
    const box = await canvasBox(page);
    await page.mouse.move(R0(box.left + box.width * 0.5), R0(box.top + box.height * 0.3));
    assert.equal(await page.evaluate(() => window.__c2.plaques().length), 1, 'setup: key plaque shown in mouse mode before the sinking');
    const sunk = await sinkPlayer(page, 900, 10);
    assert.ok(sunk, 'setup: the player was not sunk within 15 s');
    let n = await page.evaluate(() => window.__c2.plaques().length);
    for (const t0 = Date.now(); n && Date.now() - t0 < 1000;) { await sleep(25); n = await page.evaluate(() => window.__c2.plaques().length); }
    assert.equal(n, 0, 'key plaque still shown 1 s after the sinking frame');
    if ((await page.evaluate(() => window.__gh.phase())) === 'playing') {
      await naval(page, 'advance', 30);
      await page.mouse.move(R0(box.left + box.width * 0.55), R0(box.top + box.height * 0.35));
      await sleep(100);
      assert.equal(await page.evaluate(() => window.__c2.plaques().length), 0, 'key plaque back 30 frames after the sinking (mouse moved)');
    }
    assert.deepEqual(errors, []);
  } finally {
    await closeAll(context);
  }
});
