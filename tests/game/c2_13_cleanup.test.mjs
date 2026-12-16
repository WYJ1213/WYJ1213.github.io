// Stage C2, plan C v3.9 C2.0 clean-up rules: per-pointer cancel, lostpointercapture after a normal release, lost
// capture without a release, global clean-up (blur, rotate), player sunk, watch mode. ASCII-only.
// Four required multi-finger cases (synthetic pointers, both engines; the harness of helpers/c2.mjs records
// setPointerCapture for synthetic ids and dispatches lostpointercapture):
//   1 joystick held (gear 3) + a DD special-key gesture cancelled (pointercancel): joystick still held (data-gear 3,
//     a later push to 0.1 gives gear 1), no torpedo;
//   2 DD special aiming (dragged 40 px) + a fire-key gesture cancelled: releasing the special fires one volley
//     along the drag on the next frame;
//   3 normal pointerup on the fire key followed by lostpointercapture: exactly one shot on the next frame, none on
//     the frame after;
//   4 capture lost while the special key is still down (dragged, no pointerup): no volley on the next frames, and a
//     later pointerup fires nothing.
// When the page did not take pointer capture, lostpointercapture is dispatched on the key element itself.
// Chromium real-touch variant (CDP): joystick finger held while a second finger drags the special key and lifts:
//   one volley, joystick still held.
// Global clean-up: window blur while U is held (mouse) -> no fan afterwards and the later keyup fires nothing;
//   rotate to portrait and back while the touch special key is held -> paused, after Continue no fan, the later
//   pointerup fires nothing.
// Player sunk (seed 5 CA / DD, frozen from tick 0, kept among the red ships): on the sinking frame no reticle,
//   reloadRing, specialRing, diamond or torpedoFan item (a U hold and the pointer on the canvas before); the HUD time
//   stays shown and Esc still pauses.
// Watch match (1280x800 mouse): pointer on the canvas, J and U pressed: no reticle, ring, diamond or fan items, no
//   key plaque, no pageerror.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDebug, openGame, closeAll, naval, getState, rootFocus, waitPhase, ensureLaunched, devUrl, sleep, E, touchScreen, CDP_SKIP } from './helpers/browser.mjs';
import { centreOf } from './helpers/touch.mjs';
import { clicks, ACT } from './helpers/menu.mjs';
import {
  installC2, installSyn, syn, items, currentDraw, advanceDraw, drawLog, torpedoProblems, input, torpedoEvents, fireEvents, parkReds,
  canvasBox, FREEZE_AT_START, sinkPlayer,
} from './helpers/c2.mjs';

const STICK = '[data-touch-joystick]';
const FIRE = 'button[data-touch-fire]';
const SPECIAL = 'button[data-touch-special]';
const R0 = Math.round;
const PLAYER_ONLY = ['reticle', 'reloadRing', 'specialRing', 'diamond', 'torpedoFan'];
const far = (s, a) => ({ x: s.ships[0].x + Math.cos(a) * 300, y: s.ships[0].y + Math.sin(a) * 300 });

async function touchSetup(ship = 'DD') {
  const o = await openDebug({ seed: 5, ship, difficulty: 'recruit' }, { size: { width: 812, height: 375 }, touch: true });
  await naval(o.page, 'freeze');
  await installC2(o.page);
  await installSyn(o.page);
  await parkReds(o.page);
  await naval(o.page, 'placeShip', 0, 700, 300);
  o.stick = await centreOf(o.page, STICK);
  o.fire = await centreOf(o.page, FIRE);
  o.special = await centreOf(o.page, SPECIAL);
  if (!o.stick || !o.fire || !o.special) { await closeAll(o.context); throw new Error('setup: touch keys missing'); }
  return o;
}
const gear = (page) => page.evaluate((s) => window.__gh.root().querySelector(s).getAttribute('data-gear'), STICK);
async function gearAfter(page, want) {
  let g = await gear(page);
  for (const t0 = Date.now(); g !== want && Date.now() - t0 < 1000;) { await sleep(20); g = await gear(page); }
  return g;
}
// lostpointercapture for pointer id: through the harness when the page captured it, else on the element itself.
const lose = (page, id, sel) => page.evaluate(([i, s]) => {
  if (window.__syn.lose(i)) return 'captured';
  window.__gh.root().querySelector(s).dispatchEvent(new PointerEvent('lostpointercapture', { pointerId: i, pointerType: 'touch', bubbles: true, composed: true }));
  return 'dispatched';
}, [id, sel]);

test('C2.0 case 1 [812x375 touch, DD, synthetic] joystick held + special-key gesture cancelled: the joystick stays held and still steers; no torpedo', async () => {
  const { page, context, stick, special } = await touchSetup();
  try {
    const R = (await page.evaluate((s) => window.__gh.root().querySelector(s).getBoundingClientRect().width, STICK)) / 2;
    await syn(page, 'down', 1, R0(stick.x), R0(stick.y));
    await syn(page, 'move', 1, R0(stick.x), R0(stick.y - 0.9 * R));
    assert.equal(await gearAfter(page, '3'), '3', 'setup: joystick push 0.9');
    await syn(page, 'down', 2, R0(special.x), R0(special.y));
    await syn(page, 'move', 2, R0(special.x - 30), R0(special.y - 20));
    await syn(page, 'cancel', 2);
    await naval(page, 'advance', 2);
    const s = await getState(page);
    const p = [];
    if (s.torpedoes.some((t) => t.sourceId === 0) || s.ships[0].specialCd > 0) p.push('the cancelled special gesture fired');
    if ((await gear(page)) !== '3') p.push(`data-gear after the special cancel: ${await gear(page)}`);
    await syn(page, 'move', 1, R0(stick.x), R0(stick.y - 0.1 * R));
    if ((await gearAfter(page, '1')) !== '1') p.push('the joystick no longer steers after the special cancel (push 0.1 did not give gear 1)');
    await syn(page, 'up', 1, R0(stick.x), R0(stick.y - 0.1 * R));
    assert.deepEqual(p, []);
  } finally {
    await closeAll(context);
  }
});

test('C2.0 case 2 [812x375 touch, DD, synthetic] special aiming + fire-key gesture cancelled: the special release still fires one volley along its drag', async () => {
  const { page, context, fire, special } = await touchSetup();
  try {
    const ang = -2.3;
    const end = { x: R0(special.x + Math.cos(ang) * 40), y: R0(special.y + Math.sin(ang) * 40) };
    await syn(page, 'down', 3, R0(special.x), R0(special.y));
    for (let k = 1; k <= 4; k++) await syn(page, 'move', 3, R0(special.x + Math.cos(ang) * 10 * k), R0(special.y + Math.sin(ang) * 10 * k));
    await syn(page, 'down', 4, R0(fire.x), R0(fire.y));
    await syn(page, 'move', 4, R0(fire.x - 30), R0(fire.y - 30));
    await syn(page, 'cancel', 4);
    await naval(page, 'advance', 1);
    let s = await getState(page);
    assert.equal(fireEvents(s), 0, 'the cancelled fire gesture fired');
    await syn(page, 'up', 3, end.x, end.y);
    await naval(page, 'advance', 1);
    const after = await getState(page);
    const a = Math.atan2(end.y - R0(special.y), end.x - R0(special.x));
    const p = torpedoProblems(s, after, input({ special: true, specialAt: far(s, a) }), Math.atan2(1, 40), 'special release after the fire cancel');
    await naval(page, 'advance', 1);
    s = await getState(page);
    if (torpedoEvents(s)) p.push('a second volley');
    assert.deepEqual(p, []);
  } finally {
    await closeAll(context);
  }
});

test('C2.0 case 3 [812x375 touch, DD, synthetic] fire-key pointerup then lostpointercapture: exactly one shot on the next frame, none on the frame after', async () => {
  const { page, context, fire } = await touchSetup();
  try {
    await syn(page, 'down', 5, R0(fire.x), R0(fire.y));
    await syn(page, 'up', 5, R0(fire.x), R0(fire.y));
    await page.evaluate((s) => window.__gh.root().querySelector(s).dispatchEvent(new PointerEvent('lostpointercapture', { pointerId: 5, pointerType: 'touch', bubbles: true, composed: true })), FIRE);
    await naval(page, 'advance', 1);
    assert.equal(fireEvents(await getState(page)), 1, 'shots on the frame after the release');
    await naval(page, 'advance', 1);
    assert.equal(fireEvents(await getState(page)), 0, 'shots on the second frame');
  } finally {
    await closeAll(context);
  }
});

test('C2.0 case 4 [812x375 touch, DD, synthetic] special key dragged, capture lost without pointerup: no volley; the later pointerup fires nothing', async () => {
  const { page, context, special } = await touchSetup();
  try {
    await syn(page, 'down', 6, R0(special.x), R0(special.y));
    for (let k = 1; k <= 4; k++) await syn(page, 'move', 6, R0(special.x - 10 * k), R0(special.y - 8 * k));
    const how = await lose(page, 6, SPECIAL);
    let n = 0;
    for (let i = 0; i < 3; i++) { await naval(page, 'advance', 1); n += torpedoEvents(await getState(page)); }
    await syn(page, 'up', 6, R0(special.x - 40), R0(special.y - 32));
    for (let i = 0; i < 3; i++) { await naval(page, 'advance', 1); n += torpedoEvents(await getState(page)); }
    assert.equal(n, 0, `volleys after a lost capture (${how})`);
    assert.equal((await getState(page)).ships[0].specialCd, 0, 'cooldown used');
  } finally {
    await closeAll(context);
  }
});

test('C2.0 [812x375 touch, DD, CDP real touch] joystick finger held while a second finger drags the special key and lifts: one volley; the joystick stays held', { skip: CDP_SKIP }, async () => {
  const { page, context, stick, special } = await touchSetup();
  const touch = await touchScreen(context, page);
  try {
    const R = (await page.evaluate((s) => window.__gh.root().querySelector(s).getBoundingClientRect().width, STICK)) / 2;
    const st = { x: stick.x, y: stick.y - 0.9 * R, id: 0 };
    await touch.start([{ x: stick.x, y: stick.y, id: 0 }]);
    await touch.move([st]);
    assert.equal(await gearAfter(page, '3'), '3', 'setup: joystick push 0.9');
    const ang = -2.3;
    const steps = [1, 2, 3, 4].map((k) => ({ x: special.x + Math.cos(ang) * 10 * k, y: special.y + Math.sin(ang) * 10 * k, id: 1 }));
    await touch.start([st, { x: special.x, y: special.y, id: 1 }]);
    for (const q of steps) await touch.move([st, q]);
    const s = await getState(page);
    await touch.release([steps[3]]);
    await sleep(50);
    await naval(page, 'advance', 1);
    const after = await getState(page);
    const p = torpedoProblems(s, after, input({ special: true, specialAt: far(s, ang) }), Math.atan2(1.5, 40), 'CDP special drag with the joystick held');
    if ((await gear(page)) !== '3') p.push(`data-gear after the special finger lifted: ${await gear(page)}`);
    await touch.end();
    assert.deepEqual(p, []);
  } finally {
    await touch.detach();
    await closeAll(context);
  }
});

test('C2.0 global clean-up [1280x800 mouse, DD] window blur while U is held: no fan afterwards; the later keyup fires nothing', async () => {
  const o = await openDebug({ seed: 5, ship: 'DD', difficulty: 'recruit' });
  const { page, context } = o;
  try {
    await naval(page, 'freeze');
    await rootFocus(page);
    await installC2(page);
    await parkReds(page);
    await page.keyboard.down('u');
    await sleep(320);
    assert.equal(items((await currentDraw(page)).d, 'torpedoFan').length, 1, 'setup: fan while U is held');
    await page.evaluate(() => { window.__gh.root().blur(); window.dispatchEvent(new Event('blur')); });
    await sleep(100);
    if ((await page.evaluate(() => window.__gh.phase())) !== 'playing') {
      await page.locator('[data-pause] button[data-action="resume"]').click();
      await waitPhase(page, 'playing', 3000);
    }
    await rootFocus(page);
    const { d } = await advanceDraw(page, 1);
    assert.deepEqual(items(d, 'torpedoFan'), [], 'fan after blur');
    await page.keyboard.up('u');
    let n = 0;
    for (let i = 0; i < 3; i++) { await naval(page, 'advance', 1); n += torpedoEvents(await getState(page)); }
    assert.equal(n, 0, 'volleys after the keyup that followed a blur');
  } finally {
    await closeAll(context);
  }
});

test('C2.0 global clean-up [812x375 touch, DD, synthetic] rotate to portrait and back while the special key is held: paused; after Continue no fan; the later pointerup fires nothing', async () => {
  const { page, context, special } = await touchSetup();
  try {
    await syn(page, 'down', 7, R0(special.x), R0(special.y));
    await syn(page, 'move', 7, R0(special.x - 30), R0(special.y - 30));
    assert.equal(items((await currentDraw(page)).d, 'torpedoFan').length, 1, 'setup: fan while the special key is held');
    await page.setViewportSize({ width: 375, height: 812 });
    await waitPhase(page, 'rotate', 3000);
    await page.setViewportSize({ width: 812, height: 375 });
    await waitPhase(page, 'paused', 3000);
    await clicks(page, [`[data-pause] ${ACT('resume')}`]);
    await waitPhase(page, 'playing', 3000);
    const { d } = await advanceDraw(page, 1);
    assert.deepEqual(items(d, 'torpedoFan'), [], 'fan after rotate and Continue');
    await syn(page, 'up', 7, R0(special.x - 30), R0(special.y - 30));
    let n = 0;
    for (let i = 0; i < 3; i++) { await naval(page, 'advance', 1); n += torpedoEvents(await getState(page)); }
    assert.equal(n, 0, 'volleys after the pointerup that followed a rotate');
  } finally {
    await closeAll(context);
  }
});

test('C2.0 player sunk [1280x800 mouse, DD, seed 5, frozen from tick 0] with U held and the pointer on the canvas: no player-only items on the sinking frame; HUD time shown; Esc pauses', async () => {
  const o = await openDebug({ seed: 5, ship: 'DD', difficulty: 'recruit' }, { initScript: FREEZE_AT_START });
  const { page, context, errors } = o;
  try {
    await naval(page, 'freeze');
    await rootFocus(page);
    await installC2(page);
    const box = await canvasBox(page);
    await page.mouse.move(R0(box.left + box.width * 0.5), R0(box.top + box.height * 0.3));
    await page.keyboard.down('u');
    await sleep(320);
    let before = null;
    const sunk = await sinkPlayer(page, 900, 10, async () => { if (!before) { const d = await drawLog(page); if (d && items(d, 'reticle').length) before = d; } });
    assert.ok(before, 'the reticle was never drawn before the sinking');
    assert.ok(sunk, 'setup: the player was not sunk within 15 s');
    const { d } = await currentDraw(page);
    const left = d.items.filter((x) => PLAYER_ONLY.includes(x.type));
    const p = [];
    if (left.length) p.push(`player-only items on the sinking frame: ${JSON.stringify(left.map((x) => x.type))}`);
    await page.keyboard.up('u');
    const hud = await page.evaluate(() => { const t = document.querySelector('[data-hud="time"]'); return !!t && window.__c2.shown(t); });
    if (!hud) p.push('HUD time not shown after the sinking');
    await rootFocus(page);
    await page.keyboard.press('Escape');
    await waitPhase(page, 'paused', 3000);
    assert.deepEqual(p, []);
    assert.deepEqual(errors, []);
  } finally {
    await closeAll(context);
  }
});

test('C2.0 watch match [1280x800 mouse] pointer on the canvas, J and U pressed: no player-only items, no key plaque, no pageerror', async () => {
  const o = await openGame({ path: devUrl({ seed: 5, launch: 1, debug: 1 }), size: { width: 1280, height: 800 } });
  const { page, context, errors } = o;
  try {
    await ensureLaunched(page);
    await waitPhase(page, 'menu', 5000);
    await clicks(page, [ACT('watch')]);
    await waitPhase(page, 'playing', 5000);
    await naval(page, 'freeze');
    await installC2(page);
    await rootFocus(page);
    const box = await canvasBox(page);
    await page.mouse.move(R0(box.left + box.width * 0.4), R0(box.top + box.height * 0.4));
    await page.mouse.move(R0(box.left + box.width * 0.5), R0(box.top + box.height * 0.5));
    await page.keyboard.press('j');
    await page.keyboard.down('u');
    await sleep(320);
    const { d } = await advanceDraw(page, 1);
    await page.keyboard.up('u');
    const left = d.items.filter((x) => PLAYER_ONLY.includes(x.type));
    assert.deepEqual(left.map((x) => x.type), [], 'player-only items in a watch match');
    assert.equal(await page.evaluate(() => window.__c2.plaques().length), 0, 'key plaque in a watch match');
    assert.deepEqual(errors, []);
  } finally {
    await closeAll(context);
  }
});
