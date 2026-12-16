// Stage B3, B plan section 4.6 fire button behaviour, interaction subset, DD (gun range 420), frozen pages.
// ASCII-only. Thresholds from the plan: tap < 200 ms and < 12 px; aiming after >= 200 ms or >= 12 px; cancel zone
// < 16 px from the fire key centre, armed only after the finger has left it during the press (14:10 UTC); a still
// hold-release fires along the current aim; angles within 3 degrees. Screen and map directions agree (y down).
// Fire direction: the shells the page fires are compared with a Node replay of the same state using the expected
// fireAt = ship position + direction x range. The RNG is part of the state, so both sides draw the same gun spread
// noise and the shell headings differ only by the direction the page used; v16: checked within 1e-6 rad for shots
// along the bow or the current aim, and within atan(1 px / drag distance) for a drag direction (was 3 degrees).
// getAim() (debug) = { angle, follow, aiming }. Tap tests and the sea tap run on WebKit (touchscreen.tap); hold and
// drag tests need CDP touch and are skipped on WebKit (CDP_SKIP).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { openDebug, closeAll, naval, getState, touchScreen, sizeName, replay, wrapAngle, sleep, IDLE, E, CDP_SKIP } from './helpers/browser.mjs';
import { INTERACTION, SIZE_CONCURRENCY } from './helpers/devices.mjs';
import { centreOf, seaPoint } from './helpers/touch.mjs';
import { tapAim } from './helpers/c2.mjs';

const TOL = (3 * Math.PI) / 180; // getAim angle checks
// v16 (review gap h): shots along the bow / current aim within 1e-6 rad; shots along a finger direction within
// atan(1 px / finger distance from the key centre) (touch points may be rounded to whole CSS pixels).
const EXACT = 1e-6;
const fingerTol = (d) => Math.atan2(1, d);
const RANGE = E.SHIP_SPECS.DD.gun.range;
const FIRE = 'button[data-touch-fire]';
const angleOff = (a, b) => Math.abs(wrapAngle(a - b));
const at = (c, angle, dist) => ({ x: c.x + Math.cos(angle) * dist, y: c.y + Math.sin(angle) * dist });

async function setup(size) {
  const o = await openDebug({ seed: 6, ship: 'DD' }, { size, touch: true });
  await naval(o.page, 'freeze');
  o.touch = await touchScreen(o.context, o.page);
  o.fire = await centreOf(o.page, FIRE);
  if (!o.fire) {
    await o.touch.detach();
    await closeAll(o.context);
    throw new Error(`${FIRE} missing (B plan 4.6)`);
  }
  return o;
}
const aim = (page) => naval(page, 'getAim');
const fireAttr = (page) => page.evaluate((s) => { const f = window.__gh.root().querySelector(s); return f && { ready: f.getAttribute('data-ready'), aiming: f.getAttribute('data-aiming') }; }, FIRE);
const firedNow = (s) => s.events.some((e) => e.type === 'fire' && e.sourceId === 0);

// Advance one frame and compare the player's new shells with a replay that fires at `angle`.
// v26 (C plan v3.9 C2.11): `angle` may also be a fireAt point (a tap with a target fires at autoTarget's aimPoint;
// helpers/c2.mjs tapAim returns that point, or the angle when there is no target).
async function fireCheck(page, before, angle, tol) {
  const p = before.ships[0];
  const fireAt = typeof angle === 'number' ? { x: p.x + Math.cos(angle) * RANGE, y: p.y + Math.sin(angle) * RANGE } : angle;
  await naval(page, 'advance', 1);
  const s = await getState(page);
  const want = replay(before, 1, { ...IDLE, fireAt });
  const got = s.shells.filter((x) => x.sourceId === 0);
  const exp = want.shells.filter((x) => x.sourceId === 0);
  const out = [];
  if (!firedNow(s)) out.push('no fire event from the player');
  if (got.length !== exp.length) out.push(`${got.length} player shells, replay has ${exp.length}`);
  else got.forEach((g, i) => { if (angleOff(g.heading, exp[i].heading) > tol) out.push(`shell ${i} heading ${g.heading}, replay ${exp[i].heading} (aim ${angle}), off by ${angleOff(g.heading, exp[i].heading).toExponential(2)} > ${tol.toExponential(2)} rad`); });
  return { s, problems: out };
}

async function turnShip(page, by) {
  const h0 = (await getState(page)).ships[0].heading;
  await naval(page, 'setInput', { ...IDLE, rudder: 1 });
  let h = h0;
  for (let i = 0; i < 60 && angleOff(h, h0) < by; i++) {
    await naval(page, 'advance', 10);
    h = (await getState(page)).ships[0].heading;
  }
  await naval(page, 'setInput', null);
  return { h0, h };
}

async function reloadOut(page) {
  for (let i = 0; i < 40; i++) {
    if ((await getState(page)).ships[0].reload === 0) return;
    await naval(page, 'advance', 10);
  }
  throw new Error('setup: reload never finished');
}

describe('B3 4.6 fire button (DD), interaction subset', { concurrency: SIZE_CONCURRENCY }, () => {
  for (const size of INTERACTION) {
    const n = sizeName(size);

    it(`B3 4.6 [${n}] getAim follows the bow at first and turns with the ship; a tap fires along the bow (replayed shells within 3 deg), follow stays true; data-ready true -> false after firing -> true after reload; data-aiming false`, async () => {
      const { page, context, touch, fire } = await setup(size);
      try {
        let a = await aim(page);
        let s = await getState(page);
        assert.ok(a && a.follow === true && a.aiming === false && angleOff(a.angle, s.ships[0].heading) <= TOL, `start: getAim ${JSON.stringify(a)}, heading ${s.ships[0].heading}`);
        await turnShip(page, Math.PI / 4);
        s = await getState(page);
        a = await aim(page);
        assert.ok(a.follow === true && angleOff(a.angle, s.ships[0].heading) <= TOL, `after a turn: getAim ${JSON.stringify(a)}, heading ${s.ships[0].heading}`);
        assert.deepEqual(await fireAttr(page), { ready: 'true', aiming: 'false' });
        await touch.tap({ x: fire.x, y: fire.y, id: 0 });
        assert.equal((await fireAttr(page)).aiming, 'false', 'data-aiming after a tap');
        const r = await fireCheck(page, s, tapAim(s, s.ships[0].heading), EXACT); // v26: C2.11 tap auto-aims when there is a target
        assert.deepEqual(r.problems, []);
        a = await aim(page);
        assert.equal(a.follow, true, 'getAim().follow after a tap');
        assert.equal((await fireAttr(page)).ready, 'false', 'data-ready while reloading');
        await reloadOut(page);
        assert.equal((await fireAttr(page)).ready, 'true', 'data-ready after the reload');
      } finally {
        await touch.detach();
        await closeAll(context);
      }
    });

    it(`B3 4.6 [${n}] tap on the sea fires and sets the aim to the ship-to-point direction (3 deg); follow becomes false`, async () => {
      const { page, context, touch } = await setup(size);
      try {
        const sea = await seaPoint(page);
        assert.ok(sea, 'no uncovered canvas point');
        const s0 = await getState(page);
        const world = await page.evaluate(({ x, y }) => {
          const c = document.querySelector('canvas[data-naval-canvas]').getBoundingClientRect();
          return { x: ((x - c.left) / c.width) * 1600, y: ((y - c.top) / c.height) * 900 };
        }, sea);
        const want = Math.atan2(world.y - s0.ships[0].y, world.x - s0.ships[0].x);
        await touch.tap({ ...sea, id: 1 });
        await naval(page, 'advance', 1);
        assert.ok(firedNow(await getState(page)), 'tap on the sea did not fire');
        const a = await aim(page);
        assert.ok(a.follow === false && angleOff(a.angle, want) <= TOL, `getAim ${JSON.stringify(a)}, expected angle ${want.toFixed(4)} (sea point ${JSON.stringify(world)})`);
      } finally {
        await touch.detach();
        await closeAll(context);
      }
    });

    it(`B3 4.6 [${n}] drag from the fire key: data-aiming true and getAim angle = drag direction while held; release fires along it (3 deg), data-aiming false, follow false; turning the ship 90 deg keeps the angle`, { skip: CDP_SKIP }, async () => {
      const { page, context, touch, fire } = await setup(size);
      try {
        const dir = (-3 * Math.PI) / 4;
        const s0 = await getState(page);
        await touch.drag(fire, at(fire, dir, 50), { hold: true });
        assert.equal((await fireAttr(page)).aiming, 'true', 'data-aiming while dragging');
        let a = await aim(page);
        assert.ok(a.aiming === true && angleOff(a.angle, dir) <= TOL, `while held: getAim ${JSON.stringify(a)}, drag direction ${dir.toFixed(4)}`);
        await touch.end();
        assert.equal((await fireAttr(page)).aiming, 'false', 'data-aiming after release');
        const r = await fireCheck(page, s0, dir, fingerTol(50));
        assert.deepEqual(r.problems, []);
        a = await aim(page);
        assert.ok(a.follow === false && a.aiming === false && angleOff(a.angle, dir) <= TOL, `after release: getAim ${JSON.stringify(a)}`);
        const t = await turnShip(page, Math.PI / 2);
        assert.ok(angleOff(t.h, t.h0) >= Math.PI / 2 - 0.05, `setup: the ship turned only ${angleOff(t.h, t.h0).toFixed(3)} rad`);
        const a2 = await aim(page);
        assert.ok(Math.abs(wrapAngle(a2.angle - a.angle)) < 1e-6 && a2.follow === false, `after a 90 deg turn: getAim ${JSON.stringify(a2)}, before ${JSON.stringify(a)}`);
      } finally {
        await touch.detach();
        await closeAll(context);
      }
    });

    it(`B3 4.6 [${n}] touchCancel while aiming does not fire and restores the aim; hold without moving (350 ms) enters aiming, and its release fires along the current aim (replayed shells within 3 deg) with angle and follow unchanged (cancel zone not armed: the finger never left it)`, { skip: CDP_SKIP }, async () => {
      const { page, context, touch, fire } = await setup(size);
      try {
        // touchCancel while aiming at a direction: no fire, aim back to the value before the press.
        await touch.drag(fire, at(fire, -Math.PI / 2, 50), { hold: true });
        assert.equal((await aim(page)).aiming, true, 'setup: aiming');
        await touch.cancel();
        await naval(page, 'advance', 1);
        let s = await getState(page);
        assert.ok(!firedNow(s) && s.ships[0].reload === 0, 'touchCancel while aiming fired');
        let a = await aim(page);
        assert.ok(a.follow === true && a.aiming === false, `after touchCancel: getAim ${JSON.stringify(a)}`);
        assert.equal((await fireAttr(page)).aiming, 'false', 'data-aiming after touchCancel');
        // Hold still, then release: fires along the current (bow-following) aim; nothing about the aim changes.
        const before = await aim(page);
        await touch.start([{ x: fire.x, y: fire.y, id: 0 }]);
        await sleep(350);
        assert.equal((await fireAttr(page)).aiming, 'true', 'data-aiming after a 350 ms hold');
        assert.equal((await aim(page)).aiming, true, 'getAim().aiming after a 350 ms hold');
        await touch.end();
        s = await getState(page);
        const r = await fireCheck(page, s, s.ships[0].heading, EXACT);
        assert.deepEqual(r.problems, [], 'a still hold-release must fire along the current aim (B plan 4.6, 14:10 UTC)');
        a = await aim(page);
        assert.ok(a.follow === before.follow && a.aiming === false && angleOff(a.angle, before.angle) <= TOL, `after a still hold-release: getAim ${JSON.stringify(a)}, before ${JSON.stringify(before)}`);
        assert.equal((await fireAttr(page)).aiming, 'false');
      } finally {
        await touch.detach();
        await closeAll(context);
      }
    });

    it(`B3 4.6 [${n}] cancel zone after leaving it: drag out >= 16 px, come back inside 16 px -> the angle stops updating; release there does not fire and restores the earlier fixed aim`, { skip: CDP_SKIP }, async () => {
      const { page, context, touch, fire } = await setup(size);
      try {
        const first = (-3 * Math.PI) / 4;
        await touch.drag(fire, at(fire, first, 50));
        await naval(page, 'advance', 1);
        assert.ok(firedNow(await getState(page)), 'setup: the first aimed shot did not fire');
        await reloadOut(page);
        const up = -Math.PI / 2;
        await touch.drag(fire, at(fire, up, 50), { hold: true });
        await touch.move([{ ...at(fire, Math.PI, 8), id: 0 }]);
        await sleep(50);
        const held = await aim(page);
        assert.ok(angleOff(held.angle, up) <= TOL, `in the cancel zone the angle changed: ${JSON.stringify(held)}, last direction outside ${up.toFixed(4)}`);
        await touch.end();
        await naval(page, 'advance', 1);
        const s = await getState(page);
        assert.ok(!firedNow(s) && s.ships[0].reload === 0, 'release in the cancel zone fired');
        const a = await aim(page);
        assert.ok(a.follow === false && angleOff(a.angle, first) <= TOL, `after a cancelled aim: getAim ${JSON.stringify(a)}, expected the earlier ${first.toFixed(4)}`);
      } finally {
        await touch.detach();
        await closeAll(context);
      }
    });

    it(`B3 4.6 [${n}] while reloading a drag-release does not fire and is not queued, but the aim takes the new direction`, { skip: CDP_SKIP }, async () => {
      const { page, context, touch, fire } = await setup(size);
      try {
        await touch.tap({ x: fire.x, y: fire.y, id: 0 });
        await naval(page, 'advance', 1);
        assert.ok(firedNow(await getState(page)), 'setup: tap did not fire');
        const dir = -Math.PI / 4 - Math.PI / 2;
        await touch.drag(fire, at(fire, dir, 50));
        await naval(page, 'advance', 1);
        let s = await getState(page);
        assert.ok(!firedNow(s), 'fired while reloading');
        const a = await aim(page);
        assert.ok(a.follow === false && angleOff(a.angle, dir) <= TOL, `aim after a drag while reloading: ${JSON.stringify(a)}, expected ${dir.toFixed(4)}`);
        await reloadOut(page);
        await naval(page, 'advance', 2);
        s = await getState(page);
        assert.ok(!firedNow(s) && s.ships[0].reload === 0, 'a shot fired after the reload (queued input)');
      } finally {
        await touch.detach();
        await closeAll(context);
      }
    });

    it(`B3 4.6 [${n}] one finger on the joystick and one tapping the fire key: the shot fires while the ship keeps turning`, { skip: CDP_SKIP }, async () => {
      const { page, context, touch, fire } = await setup(size);
      try {
        const stick = await centreOf(page, '[data-touch-joystick]');
        const target = at(stick, Math.PI / 2, 0.9 * (stick.w / 2));
        await touch.drag(stick, target, { hold: true, id: 0 });
        await touch.start([{ ...target, id: 0 }, { x: fire.x, y: fire.y, id: 1 }]);
        await touch.release([{ x: fire.x, y: fire.y, id: 1 }]); // lifts finger 1 only (a tap on the fire key)
        const h0 = (await getState(page)).ships[0].heading;
        await naval(page, 'advance', 1);
        assert.ok(firedNow(await getState(page)), 'fire key tap with a finger on the joystick did not fire');
        await naval(page, 'advance', 29);
        const h1 = (await getState(page)).ships[0].heading;
        assert.ok(h1 > h0 + 0.05, `the joystick stopped steering: ${h0} -> ${h1}`);
        await touch.end();
      } finally {
        await touch.detach();
        await closeAll(context);
      }
    });
  }
});
