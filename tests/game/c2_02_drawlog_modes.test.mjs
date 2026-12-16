// Stage C2, plan C v3.9 section 4 (__naval.drawLog contract) and C2.0 (input source). ASCII-only.
// drawLog: a function of the test build's window.__naval returning { drawId, tick, items } of the last real draw;
// drawId grows with every draw, tick is the game tick of that draw; items only of the eight plan types with their
// fields; canvas-local CSS px; null after leaving the match. Frozen: a mouse move redraws.
// Input source (C2.0): last input wins, not the device. Start without a mouse move over the canvas = keyboard mode
// (rings 28 px right-up of the own ship, no reticle); mouse move = mouse mode (reticle at the pointer, rings on it,
// canvas cursor none); touch pointer = touch mode (no reticle, no plaque); J / U with the mouse still for 3 s =
// keyboard mode; mouse leaving the canvas hides the reticle; Set sail by touch = touch mode.
// "28 px right-up" is read as (+28, -28) or 28 px along the 45 degree up-right diagonal (both accepted, 1.5 px).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDebug, openGame, closeAll, naval, getState, rootFocus, waitPhase, ensureLaunched, devUrl, sleep, E, touchScreen } from './helpers/browser.mjs';
import { clicks, ACT } from './helpers/menu.mjs';
import {
  drawLog, drawAfter, redraw, advanceDraw, items, types, snapshotProblems, canvasBox, toLocal, installC2, installSyn, syn,
} from './helpers/c2.mjs';

async function frozen(ship = 'DD', opts = {}) {
  const o = await openDebug({ seed: 5, ship, difficulty: 'recruit' }, opts);
  await naval(o.page, 'freeze');
  await rootFocus(o.page);
  await installC2(o.page);
  return o;
}
const ringOffsetOk = (dx, dy) => (Math.abs(dx - 28) <= 1.5 && Math.abs(dy + 28) <= 1.5) || (Math.abs(dx - 19.799) <= 1.5 && Math.abs(dy + 19.799) <= 1.5);
function keyboardModeProblems(d, s, box, label) {
  const out = [];
  if (items(d, 'reticle').length) out.push(`${label}: reticle drawn in keyboard mode ${JSON.stringify(items(d, 'reticle'))}`);
  const ship = toLocal(box, s.ships[0]);
  const rings = [...items(d, 'reloadRing'), ...(s.ships[0].cls === 'BB' ? [] : items(d, 'specialRing'))];
  if (items(d, 'reloadRing').length !== 1) out.push(`${label}: ${items(d, 'reloadRing').length} reloadRing items, expected 1`);
  if (s.ships[0].cls !== 'BB' && items(d, 'specialRing').length !== 1) out.push(`${label}: ${items(d, 'specialRing').length} specialRing items, expected 1`);
  for (const r of rings) if (!ringOffsetOk(r.x - ship.x, r.y - ship.y)) out.push(`${label}: ${r.type} centre offset (${(r.x - ship.x).toFixed(1)}, ${(r.y - ship.y).toFixed(1)}) from the own ship, expected 28 px right-up`);
  return out;
}
function mouseModeProblems(d, local, label) {
  const out = [];
  const rt = items(d, 'reticle');
  if (rt.length !== 1) return [`${label}: ${rt.length} reticle items in mouse mode, expected 1`];
  if (Math.abs(rt[0].x - local.x) > 1 || Math.abs(rt[0].y - local.y) > 1) out.push(`${label}: reticle at (${rt[0].x.toFixed(1)}, ${rt[0].y.toFixed(1)}), pointer at canvas (${local.x.toFixed(1)}, ${local.y.toFixed(1)})`);
  if (rt[0].mode !== 'gun') out.push(`${label}: reticle mode ${rt[0].mode}`);
  for (const r of [...items(d, 'reloadRing'), ...items(d, 'specialRing')]) if (Math.abs(r.x - rt[0].x) > 0.5 || Math.abs(r.y - rt[0].y) > 0.5) out.push(`${label}: ${r.type} not centred on the reticle`);
  if (items(d, 'reloadRing').length !== 1) out.push(`${label}: ${items(d, 'reloadRing').length} reloadRing items in mouse mode`);
  return out;
}
// A canvas point (client px, integers) in the open sea area: centre of the canvas, 20 % up.
async function seaClient(page) {
  const box = await canvasBox(page);
  const x = Math.round(box.left + box.width * 0.5);
  const y = Math.round(box.top + box.height * 0.35);
  const ok = await page.evaluate(([px, py]) => document.elementFromPoint(px, py) === document.querySelector('canvas[data-naval-canvas]'), [x, y]);
  if (!ok) throw new Error(`setup: canvas point (${x}, ${y}) is covered`);
  return { x, y, box, local: { x: x - box.left, y: y - box.top } };
}
const plaqueShown = (page) => page.evaluate(() => window.__c2.plaques().length);

test('C2 section 4 [1280x800 mouse, DD] drawLog is a function returning { drawId, tick, items } with the eight item types; tick = state tick after advance; drawId grows; a frozen mouse move redraws; null after Back to menu', async () => {
  const { page, context, errors } = await frozen('DD');
  try {
    const t = await page.evaluate(() => typeof (window.__naval && window.__naval.drawLog));
    assert.equal(t, 'function', 'window.__naval.drawLog must be a function in the test build (plan section 4)');
    const d0 = await drawLog(page);
    assert.deepEqual(snapshotProblems(d0), []);
    const { s, d } = await advanceDraw(page, 3);
    assert.deepEqual(snapshotProblems(d), []);
    assert.equal(d.tick, s.tick, 'drawLog().tick must be the game tick of the draw');
    assert.ok(d.drawId > d0.drawId, `drawId ${d0.drawId} -> ${d.drawId} after advance(3)`);
    const sea = await seaClient(page);
    const d2 = await redraw(page, () => page.mouse.move(sea.x, sea.y), 'a frozen mouse move');
    assert.ok(d2.drawId > d.drawId, 'a mouse move while frozen must redraw');
    assert.equal(d2.tick, s.tick, 'a redraw without advance keeps the tick');
    assert.deepEqual(snapshotProblems(d2), []);
    await page.keyboard.press('Escape');
    await waitPhase(page, 'paused', 3000);
    await clicks(page, [`[data-pause] ${ACT('quit')}`]);
    await waitPhase(page, 'menu', 3000);
    assert.equal(await drawLog(page), null, 'drawLog() after leaving the match must be null');
    assert.deepEqual(errors, []);
  } finally {
    await closeAll(context);
  }
});

test('C2.0 / C2.3 [1280x800 mouse, DD] start without a mouse move = keyboard mode (rings by the ship, no reticle); mouse over the canvas = mouse mode (reticle at the pointer, rings on it, cursor none); leaving the canvas hides the reticle; a touch pointer = touch mode (no reticle, no plaque); a mouse move = mouse mode again', async () => {
  const { page, context } = await frozen('DD');
  try {
    const box = await canvasBox(page);
    let { s, d } = await advanceDraw(page, 1);
    assert.deepEqual(keyboardModeProblems(d, s, box, 'start'), []);
    assert.equal(await plaqueShown(page), 1, 'keyboard mode at the start: the key plaque is shown');
    const sea = await seaClient(page);
    d = await redraw(page, () => page.mouse.move(sea.x, sea.y), 'mouse move');
    assert.deepEqual(mouseModeProblems(d, sea.local, 'mouse move'), []);
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('canvas[data-naval-canvas]')).cursor), 'none', 'canvas cursor in mouse mode (C2.3)');
    const sea2 = { x: sea.x + 40, y: sea.y + 25 };
    d = await redraw(page, () => page.mouse.move(sea2.x, sea2.y), 'second mouse move');
    assert.deepEqual(mouseModeProblems(d, { x: sea2.x - box.left, y: sea2.y - box.top }, 'second mouse move'), []);
    // Leave the canvas (top-left corner of the page, outside the game).
    await page.mouse.move(3, 3);
    ({ d } = await advanceDraw(page, 1));
    assert.equal(items(d, 'reticle').length, 0, 'reticle still drawn after the mouse left the canvas');
    // Touch pointer on the canvas (synthetic, pointerType touch).
    await page.mouse.move(sea.x, sea.y);
    await installSyn(page);
    await syn(page, 'down', 31, sea.x, sea.y + 30);
    await syn(page, 'up', 31, sea.x, sea.y + 30);
    ({ d } = await advanceDraw(page, 1));
    assert.equal(items(d, 'reticle').length, 0, `touch mode: reticle drawn (${JSON.stringify(items(d, 'reticle'))})`);
    assert.equal(await plaqueShown(page), 0, 'touch mode: the key plaque must not show');
    d = await redraw(page, () => page.mouse.move(sea.x - 30, sea.y + 10), 'mouse move after touch');
    assert.deepEqual(mouseModeProblems(d, { x: sea.x - 30 - box.left, y: sea.y + 10 - box.top }, 'mouse again'), []);
    assert.equal(await plaqueShown(page), 1, 'mouse mode: the key plaque is shown again');
  } finally {
    await closeAll(context);
  }
});

test('C2.0 [1280x800 mouse, DD] J right after a mouse move keeps mouse mode; J after the mouse stayed still for 3 s switches to keyboard mode; the same for U', async () => {
  const { page, context } = await frozen('DD');
  try {
    const box = await canvasBox(page);
    for (const key of ['j', 'u']) {
      const sea = await seaClient(page);
      let d = await redraw(page, () => page.mouse.move(sea.x + (key === 'u' ? 12 : 0), sea.y), 'mouse move');
      const local = { x: sea.x + (key === 'u' ? 12 : 0) - box.left, y: sea.y - box.top };
      assert.deepEqual(mouseModeProblems(d, local, `${key} setup`), []);
      await page.keyboard.press(key);
      ({ d } = await advanceDraw(page, 1));
      assert.deepEqual(mouseModeProblems(d, local, `${key} pressed right after the mouse move`), []);
      await sleep(3300);
      await naval(page, 'advance', 200);
      await page.keyboard.press(key);
      let s;
      ({ s, d } = await advanceDraw(page, 1));
      assert.deepEqual(keyboardModeProblems(d, s, box, `${key} after 3.3 s without mouse movement`), []);
    }
  } finally {
    await closeAll(context);
  }
});

test('C2.0 [1280x800 mouse] Set sail by a (synthetic) touch tap starts in touch mode (no reticle, no key plaque); Set sail by Enter starts in keyboard mode (plaque, rings by the ship)', async () => {
  const o = await openGame({ path: devUrl({ seed: 5, launch: 1, debug: 1 }) });
  try {
    await ensureLaunched(o.page);
    await waitPhase(o.page, 'menu', 5000);
    await installSyn(o.page);
    await installC2(o.page);
    const c = await o.page.evaluate(() => { const b = window.__gh.root().querySelector('button[data-action="start"]'); b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; });
    await syn(o.page, 'down', 41, c.x, c.y);
    await syn(o.page, 'up', 41, c.x, c.y);
    await o.page.evaluate(() => window.__gh.root().querySelector('button[data-action="start"]').click());
    await waitPhase(o.page, 'playing', 5000);
    await naval(o.page, 'freeze');
    let { d } = await advanceDraw(o.page, 1);
    assert.equal(items(d, 'reticle').length, 0, 'touch start: reticle drawn');
    assert.equal(await plaqueShown(o.page), 0, 'touch start: the key plaque must not show (touch mode)');
    // Back to the menu, start with Enter on the focused Set sail.
    await rootFocus(o.page);
    await o.page.keyboard.press('Escape');
    await waitPhase(o.page, 'paused', 3000);
    await clicks(o.page, [`[data-pause] ${ACT('quit')}`]);
    await waitPhase(o.page, 'menu', 3000);
    await o.page.evaluate(() => window.__gh.root().querySelector('button[data-action="start"]').focus());
    await o.page.keyboard.press('Enter');
    await waitPhase(o.page, 'playing', 5000);
    await naval(o.page, 'freeze');
    const box = await canvasBox(o.page);
    let s;
    ({ s, d } = await advanceDraw(o.page, 1));
    assert.deepEqual(keyboardModeProblems(d, s, box, 'Enter start'), []);
    assert.equal(await plaqueShown(o.page), 1, 'keyboard start: the key plaque is shown');
  } finally {
    await closeAll(o.context);
  }
});

test('C2.0 [812x375 touch] Set sail tapped (touch screen tap) starts in touch mode: no reticle, no key plaque, no keyboard rings by the ship', async () => {
  const o = await openGame({ path: devUrl({ seed: 5, launch: 1, debug: 1 }), size: { width: 812, height: 375 }, touch: true });
  const touch = await touchScreen(o.context, o.page);
  try {
    await ensureLaunched(o.page);
    await waitPhase(o.page, 'menu', 5000);
    await installC2(o.page);
    const c = await o.page.evaluate(() => { const b = window.__gh.root().querySelector('button[data-action="start"]'); b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await touch.tap({ x: c.x, y: c.y, id: 0 });
    await waitPhase(o.page, 'playing', 5000);
    await naval(o.page, 'freeze');
    const box = await canvasBox(o.page);
    const { s, d } = await advanceDraw(o.page, 1);
    assert.equal(items(d, 'reticle').length, 0, 'touch start: reticle drawn');
    assert.equal(await plaqueShown(o.page), 0, 'touch start: key plaque shown');
    const ship = toLocal(box, s.ships[0]);
    const byShip = [...items(d, 'reloadRing'), ...items(d, 'specialRing')].filter((r) => Math.hypot(r.x - ship.x, r.y - ship.y) < 45);
    assert.deepEqual(byShip, [], `touch start: keyboard-mode rings by the ship (types ${JSON.stringify(types(d))})`);
  } finally {
    await touch.detach();
    await closeAll(o.context);
  }
});
