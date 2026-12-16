// Stage C2, plan C v3.9 C2.11: a tap on the touch fire key auto-aims. ASCII-only.
// Tap (down / up at the key centre, no hold, no move): if autoTarget(state, 0) has a target, fireAt = its aimPoint
// (shells replayed within 1e-6 rad); without a target, the remembered aim as before (bow while following, else
// getAim().angle; 1e-6 rad). Long press / drag unchanged: a still 300 ms hold releases along the current aim even
// with a target in the cone (the target is placed > 46 CSS px from the aim line so the C2.4 snap cannot apply).
// Synthetic pointers (both engines, see helpers/c2.mjs) plus a CDP real-touch tap on Chromium.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDebug, closeAll, naval, getState, sleep, E, touchScreen, CDP_SKIP } from './helpers/browser.mjs';
import { centreOf, seaPoint } from './helpers/touch.mjs';
import { installC2, installSyn, syn, shellProblems, input, makeSeen, parkReds, canvasBox, toLocal, dist } from './helpers/c2.mjs';

const EXACT = 1e-6;
const RANGE = E.SHIP_SPECS.DD.gun.range;
const FIRE = 'button[data-touch-fire]';
const R0 = Math.round;
const along = (s, a) => ({ x: s.ships[0].x + Math.cos(a) * RANGE, y: s.ships[0].y + Math.sin(a) * RANGE });

async function setup() {
  const o = await openDebug({ seed: 5, ship: 'DD', difficulty: 'recruit' }, { size: { width: 812, height: 375 }, touch: true });
  await naval(o.page, 'freeze');
  await installC2(o.page);
  await installSyn(o.page);
  o.fire = await centreOf(o.page, FIRE);
  if (!o.fire) { await closeAll(o.context); throw new Error(`${FIRE} missing`); }
  await parkReds(o.page);
  await naval(o.page, 'placeShip', 0, 700, 300);
  return o;
}
async function reloadOut(page) {
  for (let i = 0; i < 60; i++) { if ((await getState(page)).ships[0].reload === 0) return; await naval(page, 'advance', 5); }
  throw new Error('setup: reload never finished');
}
// One red ship seen and placed at `bearing` (relative to the bow) and `distance` from the player; autoTarget must pick it.
async function target(page, bearing = 1.05, distance = 260) {
  const s0 = await getState(page);
  const red = s0.ships.find((q) => q.team === 'red' && q.alive);
  await makeSeen(page, [red.id]);
  await naval(page, 'placeShip', 0, 700, 300);
  const s1 = await getState(page);
  const p = s1.ships[0];
  await naval(page, 'placeShip', red.id, p.x + Math.cos(p.heading + bearing) * distance, p.y + Math.sin(p.heading + bearing) * distance);
  const s = await getState(page);
  if (E.autoTarget(s, 0) !== red.id) throw new Error(`setup: autoTarget ${E.autoTarget(s, 0)}, expected ${red.id}`);
  return { s, id: red.id };
}
const tap = async (page, id, c) => { await syn(page, 'down', id, R0(c.x), R0(c.y)); await syn(page, 'up', id, R0(c.x), R0(c.y)); };

test('C2.11 [812x375 touch, DD, synthetic pointer] fire key tap with a target in the cone fires at its aimPoint; with the remembered (fixed) aim set by a sea tap it still fires at the aimPoint', async () => {
  const { page, context, fire, errors } = await setup();
  try {
    const p = [];
    let { s, id } = await target(page);
    await tap(page, 31, fire);
    await naval(page, 'advance', 1);
    p.push(...shellProblems(s, await getState(page), input({ fireAt: E.aimPoint(s, 0, id) }), EXACT, 'tap with a target (follow aim)'));
    // Set a fixed aim with a sea tap away from the target (sea point; no snap: far from the diamond and the hull).
    await reloadOut(page);
    const box = await canvasBox(page);
    ({ s } = await target(page));
    // A sea point 250 world units from the player, 70 deg to the other side of the bow; on the canvas and uncovered.
    const h = s.ships[0].heading - 1.2;
    const W = { x: s.ships[0].x + Math.cos(h) * 250, y: s.ships[0].y + Math.sin(h) * 250 };
    const L = toLocal(box, W);
    const sea = { x: R0(box.left + L.x), y: R0(box.top + L.y) };
    const free = await page.evaluate(([x, y]) => document.elementFromPoint(x, y) === document.querySelector('canvas[data-naval-canvas]'), [sea.x, sea.y]);
    assert.ok(free, `setup: sea point ${JSON.stringify(sea)} is not on an uncovered part of the canvas`);
    const D = toLocal(box, E.aimPoint(s, 0, id));
    const S = toLocal(box, s.ships[id]);
    assert.ok(dist(L, D) >= 60 && dist(L, S) >= 60, `setup: sea point ${JSON.stringify(L)} near the target`);
    await tap(page, 32, sea);
    await naval(page, 'advance', 1);
    const a = await naval(page, 'getAim');
    assert.ok(a && a.follow === false, `setup: getAim after a sea tap ${JSON.stringify(a)}`);
    await reloadOut(page);
    ({ s } = await target(page));
    await tap(page, 33, fire);
    await naval(page, 'advance', 1);
    p.push(...shellProblems(s, await getState(page), input({ fireAt: E.aimPoint(s, 0, id) }), EXACT, 'tap with a target (fixed aim)'));
    assert.deepEqual(p, []);
    assert.deepEqual(errors, []);
  } finally {
    await closeAll(context);
  }
});

test('C2.11 [812x375 touch, DD, synthetic pointer] fire key tap without a target: along the bow while following; along the remembered angle after a sea tap (unchanged behaviour)', async () => {
  const { page, context, fire } = await setup();
  try {
    const p = [];
    let s = await getState(page);
    assert.equal(E.autoTarget(s, 0), -1, 'setup: a target exists');
    await tap(page, 41, fire);
    await naval(page, 'advance', 1);
    p.push(...shellProblems(s, await getState(page), input({ fireAt: along(s, s.ships[0].heading) }), EXACT, 'tap, follow aim'));
    await reloadOut(page);
    const sea = await seaPoint(page);
    await tap(page, 42, sea);
    await naval(page, 'advance', 1);
    await reloadOut(page);
    const a = await naval(page, 'getAim');
    assert.ok(a && a.follow === false, `setup: getAim after a sea tap ${JSON.stringify(a)}`);
    s = await getState(page);
    assert.equal(E.autoTarget(s, 0), -1, 'setup: a target exists');
    await tap(page, 43, fire);
    await naval(page, 'advance', 1);
    p.push(...shellProblems(s, await getState(page), input({ fireAt: along(s, a.angle) }), EXACT, 'tap, fixed aim'));
    assert.deepEqual(p, []);
  } finally {
    await closeAll(context);
  }
});

test('C2.11 [812x375 touch, DD, synthetic pointer] a still 300 ms hold with a target 60 deg off the bow fires along the current aim (bow), not at the target', async () => {
  const { page, context, fire } = await setup();
  try {
    const { s, id } = await target(page, 1.05, 260);
    const box = await canvasBox(page);
    const D = toLocal(box, E.aimPoint(s, 0, id));
    const S = toLocal(box, s.ships[0]);
    const h = s.ships[0].heading;
    const perp = Math.abs(-(D.x - S.x) * Math.sin(h) + (D.y - S.y) * Math.cos(h));
    assert.ok(perp >= 46, `setup: diamond only ${perp.toFixed(1)} px from the bow line`);
    await syn(page, 'down', 51, R0(fire.x), R0(fire.y));
    await sleep(300);
    await syn(page, 'up', 51, R0(fire.x), R0(fire.y));
    await naval(page, 'advance', 1);
    assert.deepEqual(shellProblems(s, await getState(page), input({ fireAt: along(s, h) }), EXACT, 'still hold'), []);
  } finally {
    await closeAll(context);
  }
});

test('C2.11 [812x375 touch, DD, CDP real touch] fire key tap with a target fires at its aimPoint', { skip: CDP_SKIP }, async () => {
  const { page, context, fire } = await setup();
  const touch = await touchScreen(context, page);
  try {
    const { s, id } = await target(page);
    await touch.tap({ x: fire.x, y: fire.y, id: 0 });
    await naval(page, 'advance', 1);
    assert.deepEqual(shellProblems(s, await getState(page), input({ fireAt: E.aimPoint(s, 0, id) }), EXACT, 'CDP tap with a target'), []);
  } finally {
    await touch.detach();
    await closeAll(context);
  }
});
