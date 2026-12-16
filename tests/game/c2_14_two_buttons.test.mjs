// Stage C2, plan C v3.12 C2.13 (review additions): real mouse two-button chords and the special aim when the pointer
// leaves the canvas. ASCII-only.
// Two buttons (C2.13 first rule): with one button held the browser reports the other button's press / release only as
// a pointermove whose `buttons` changes. Real mouse input (page.mouse.down / up with a button), not synthetic events.
//   right first: right held > 200 ms (fan shown), left pressed -> next frame exactly one gun shot (through the C2.4 snap:
//     a visible enemy whose hull is 20 px from the pointer -> fireAt = its aimPoint) and no torpedo; right released ->
//     next frame one volley toward the pointer (mouse mode hold, C2.5) and no fan; left released -> nothing on the next
//     three frames and no fan.
//   left first: left pressed -> next frame one gun shot (snap as above), no torpedo; right pressed and held > 200 ms ->
//     fan toward the pointer; right released -> one volley toward the pointer, no fan; left released -> nothing.
//   The torpedo expectation (toward the pointer) differs from a tap (autoTarget torpedo lead point of the enemy 20 px
//   off the pointer) by >= 0.04 rad; tolerance atan2(1 px, ship-pointer distance in px).
//   Sizes: 1280x800 at DPR 1 and DPR 2 (v27: mouse tests also at DPR 2).
// Pointer leaves the canvas (C2.13 third rule): mouse mode, U held > 200 ms, pointer moved inside the canvas and then
//   outside the game: the fan (next frame) and the release volley use the last pointer position inside the canvas, not
//   autoTarget / the bow and not the outside position.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDebug, closeAll, naval, getState, rootFocus, sleep, E } from './helpers/browser.mjs';
import {
  drawLog, advanceDraw, items, canvasBox, boxUnchanged, toLocal, clientToWorld, toClient, dist, angleOff, makeSeen, parkReds, installC2,
  torpedoProblems, shellProblems, input, torpedoEvents, fireEvents, FAN_WIDTH,
} from './helpers/c2.mjs';

const EXACT = 1e-6;
const R0 = Math.round;
const bearing = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);

async function frozen(dpr) {
  const o = await openDebug({ seed: 5, ship: 'DD', difficulty: 'recruit' }, { size: { width: 1280, height: 800 }, dpr });
  await naval(o.page, 'freeze');
  await rootFocus(o.page);
  await installC2(o.page);
  return o;
}
// Wait (wall time, frozen game) until a draw holds a torpedo fan; returns that draw or the last one.
async function waitFan(page, ms = 1200) {
  let d = await drawLog(page);
  for (const t0 = Date.now(); !(d && items(d, 'torpedoFan').length) && Date.now() - t0 < ms;) { await sleep(20); d = await drawLog(page); }
  return d;
}
// Player at (800, 450); one enemy seen and placed with its hull 20 px (CSS) from the pointer point c (client px),
// perpendicular to ship -> c. Returns { s, id, c, w }.
async function chordSetup(page, box) {
  await parkReds(page);
  for (let i = 0; i < 60; i++) {
    const q = (await getState(page)).ships[0];
    if (q.reload === 0 && q.specialCd === 0) break;
    await naval(page, 'placeShip', 0, 800, 450);
    await naval(page, 'advance', 10);
  }
  const s0 = await getState(page);
  const red = s0.ships.find((q) => q.team === 'red' && q.alive);
  await parkReds(page, [red.id]);
  await naval(page, 'placeShip', 0, 800, 450);
  await makeSeen(page, [red.id], { x: 800, y: 450 });
  await naval(page, 'placeShip', 0, 800, 450);
  const c = { x: R0(box.left + box.width * 0.68), y: R0(box.top + box.height * 0.28) };
  const w = clientToWorld(box, c);
  const p = (await getState(page)).ships[0];
  const a = bearing(p, w);
  await naval(page, 'placeShip', red.id, w.x - (Math.sin(a) * 20) / box.ux, w.y + (Math.cos(a) * 20) / box.uy);
  const s = await getState(page);
  if (!s.ships[0].alive || s.ships[0].reload !== 0 || s.ships[0].specialCd !== 0) throw new Error('setup: player not ready');
  const lead = E.aimPoint(s, 0, red.id, E.DD_TORPEDO.speed);
  if (E.autoTarget(s, 0) === red.id && lead && angleOff(bearing(p, lead), a) < 0.04) throw new Error('setup: tap and hold directions too close');
  return { s, id: red.id, c, w };
}

for (const dpr of [1, 2]) {
  for (const order of ['right first', 'left first']) {
    test(`C2.13 [1280x800 mouse DPR ${dpr}, DD, real mouse] two buttons, ${order}: the left press fires one snapped gun shot, the right hold > 200 ms aims the fan at the pointer, the right release fires one volley there, the fan is gone, the left release fires nothing`, async () => {
      const { page, context, errors } = await frozen(dpr);
      try {
        const box = await canvasBox(page);
        const { id, c, w } = await chordSetup(page, box);
        await page.mouse.move(c.x, c.y + 1);
        await page.mouse.move(c.x, c.y);
        const p = [];
        const ptTol = (s) => Math.atan2(1, dist(c, toClient(box, s.ships[0])));
        const fanOk = (d, s, label) => {
          const f = items(d, 'torpedoFan');
          if (f.length !== 1) { p.push(`${label}: ${f.length} torpedoFan items, expected 1`); return; }
          if (angleOff(f[0].center, bearing(toLocal(box, s.ships[0]), { x: c.x - box.left, y: c.y - box.top })) > ptTol(s) + 1e-3) p.push(`${label}: fan centre ${f[0].center.toFixed(4)} not toward the pointer`);
          if (Math.abs(f[0].end - f[0].start - FAN_WIDTH) > 1e-6) p.push(`${label}: fan width ${f[0].end - f[0].start}`);
        };
        const gunShot = async (label) => {
          const before = await getState(page);
          await naval(page, 'advance', 1);
          const after = await getState(page);
          p.push(...shellProblems(before, after, input({ fireAt: E.aimPoint(before, 0, id) }), EXACT, `${label}: gun shot (snapped to the enemy 20 px from the pointer)`));
          if (torpedoEvents(after)) p.push(`${label}: ${torpedoEvents(after)} torpedo volleys on the gun frame`);
        };
        if (order === 'right first') {
          await page.mouse.down({ button: 'right' });
          await sleep(260);
          fanOk(await waitFan(page), await getState(page), 'right held 260 ms');
          await page.mouse.down({ button: 'left' });
          await gunShot('left pressed while right held');
        } else {
          await page.mouse.down({ button: 'left' });
          await gunShot('left pressed');
          await page.mouse.down({ button: 'right' });
          await sleep(260);
          fanOk(await waitFan(page), await getState(page), 'right held 260 ms while left held');
        }
        await boxUnchanged(page, box, 'before the right release');
        const before = await getState(page);
        const d0 = await drawLog(page);
        await page.mouse.up({ button: 'right' });
        const { s: after, d } = await advanceDraw(page, 1);
        p.push(...torpedoProblems(before, after, input({ special: true, specialAt: w }), ptTol(before), 'right released (left still held): one volley toward the pointer'));
        if (fireEvents(after)) p.push(`right released: ${fireEvents(after)} gun shots`);
        if (items(d, 'torpedoFan').length) p.push('right released: the fan is still drawn');
        await page.mouse.up({ button: 'left' });
        for (let i = 0; i < 3; i++) {
          const r = await advanceDraw(page, 1);
          if (torpedoEvents(r.s) || fireEvents(r.s)) p.push(`left released, frame ${i + 1}: ${torpedoEvents(r.s)} volleys, ${fireEvents(r.s)} gun shots`);
          if (items(r.d, 'torpedoFan').length) p.push(`left released, frame ${i + 1}: fan drawn`);
        }
        assert.ok(d0, 'drawLog missing');
        assert.deepEqual(p, []);
        assert.deepEqual(errors, []);
      } finally {
        await closeAll(context);
      }
    });
  }
}

test('C2.13 [1280x800 mouse, DD] U held in mouse mode, pointer moved inside the canvas and then out of the game: the fan and the release volley use the last pointer position inside the canvas', async () => {
  const { page, context, errors } = await frozen(1);
  try {
    const box = await canvasBox(page);
    await parkReds(page);
    await naval(page, 'placeShip', 0, 800, 450);
    const c1 = { x: R0(box.left + box.width * 0.62), y: R0(box.top + box.height * 0.3) };
    const c2 = { x: R0(box.left + box.width * 0.66), y: R0(box.top + box.height * 0.78) };
    await page.mouse.move(c1.x, c1.y);
    await page.keyboard.down('u');
    await sleep(260);
    await page.mouse.move(c2.x, c2.y + 1);
    await page.mouse.move(c2.x, c2.y);
    await page.mouse.move(3, 3);
    const s0 = await getState(page);
    const w2 = clientToWorld(box, c2);
    const a2 = bearing(s0.ships[0], w2);
    const aOut = bearing(s0.ships[0], clientToWorld(box, { x: 3, y: 3 }));
    assert.ok(angleOff(a2, s0.ships[0].heading) > 0.5 && angleOff(a2, aOut) > 0.5, 'setup: directions not distinct');
    await boxUnchanged(page, box, 'pointer outside');
    const p = [];
    const { s: s1, d } = await advanceDraw(page, 1);
    const f = items(d, 'torpedoFan');
    const tol = (s) => Math.atan2(1, dist(c2, toClient(box, s.ships[0])));
    if (f.length !== 1) p.push(`pointer outside: ${f.length} torpedoFan items, expected 1 (aim still held)`);
    else if (angleOff(f[0].center, bearing(toLocal(box, s1.ships[0]), { x: c2.x - box.left, y: c2.y - box.top })) > tol(s1) + 1e-3) p.push(`pointer outside: fan centre ${f[0].center.toFixed(4)}, expected toward the last canvas position ${a2.toFixed(4)}`);
    await page.keyboard.up('u');
    await naval(page, 'advance', 1);
    p.push(...torpedoProblems(s1, await getState(page), input({ special: true, specialAt: w2 }), tol(s1), 'U released with the pointer outside'));
    assert.deepEqual(p, []);
    assert.deepEqual(errors, []);
  } finally {
    await closeAll(context);
  }
});
