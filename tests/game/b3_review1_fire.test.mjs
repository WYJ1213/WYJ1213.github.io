// B plan 4.8 items 1 and 2 (review round 1, Yanjie 16:09 UTC) and review gaps (b) cancel zone 16 px and (c) tap /
// aim boundary 12 px, on the fire key. Interaction subset, DD, seed 6, frozen pages, CDP touch (Chromium only;
// CDP_SKIP on WebKit). ASCII-only.
// Fire direction: as in b3_fire_button (Node replay of the same state and RNG, so only the direction differs).
// Tolerances (review gap h): a shot along the bow or along an earlier aim is compared within 1e-6 rad (a correct
// build gives float noise only); a shot along a finger direction within atan(1 px / finger distance from the key
// centre), which allows the touch point to be rounded to a whole CSS pixel.
// After the last touch move the test waits two animation frames (pointer moves are delivered per frame).
// 1: touch down 17 / 18 px from the centre, slide 4 px inwards, lift (about 100 ms): fires along the bow, follow true.
// 2: touch down 30 px below the centre, hold still 280 ms, lift: fires along the bow (the earlier aim), getAim angle
//    and follow unchanged; the same after holding 280 ms and then moving 8 px. Then touch down there again and move 30 px sideways (>= 12 px from the touch-down point):
//    getAim follows the finger relative to the centre; lift fires along it.
// b: drag out 50 px, come back to 14 px from the centre (cancel zone), lift: no shot, aim unchanged; drag out again,
//    come back to 18 px, lift: fires along the 18 px point's direction.
// c: touch down 20 px left of the centre, move 8 px up, lift: tap (fires along the bow, follow true, never aiming);
//    touch down there again, move 16 px up: aiming, getAim = finger direction from the centre; lift fires along it.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { openDebug, closeAll, naval, getState, touchScreen, sizeName, replay, wrapAngle, sleep, IDLE, E, CDP_SKIP } from './helpers/browser.mjs';
import { INTERACTION, SIZE_CONCURRENCY } from './helpers/devices.mjs';
import { centreOf } from './helpers/touch.mjs';
import { tapAim } from './helpers/c2.mjs';

const RANGE = E.SHIP_SPECS.DD.gun.range;
const EXACT = 1e-6;
const FIRE = 'button[data-touch-fire]';
const fingerTol = (d) => Math.atan2(1, d);
const off = (c, dx, dy) => ({ x: c.x + dx, y: c.y + dy });
const firedNow = (s) => s.events.some((e) => e.type === 'fire' && e.sourceId === 0);
const aim = (page) => naval(page, 'getAim');
const aiming = (page) => page.evaluate((s) => window.__gh.root().querySelector(s).getAttribute('data-aiming'), FIRE);
const frames = (page, n = 2) => page.evaluate(async (k) => { for (let i = 0; i < k; i++) await window.__gh.frame(); }, n);

async function setup(size) {
  const o = await openDebug({ seed: 6, ship: 'DD' }, { size, touch: true });
  await naval(o.page, 'freeze');
  o.touch = await touchScreen(o.context, o.page);
  o.fire = await centreOf(o.page, FIRE);
  if (!o.fire) {
    await o.touch.detach();
    await closeAll(o.context);
    throw new Error(`${FIRE} missing`);
  }
  return o;
}

// One frame; the player's new shells against a replay that fires at `angle`.
// v26 (C plan v3.9 C2.11): `angle` may also be a fireAt point (a tap with a target fires at autoTarget's aimPoint;
// helpers/c2.mjs tapAim returns that point, or the angle when there is no target).
async function fireCheck(page, before, angle, tol) {
  const p = before.ships[0];
  await naval(page, 'advance', 1);
  const s = await getState(page);
  const want = replay(before, 1, { ...IDLE, fireAt: typeof angle === 'number' ? { x: p.x + Math.cos(angle) * RANGE, y: p.y + Math.sin(angle) * RANGE } : angle });
  const got = s.shells.filter((x) => x.sourceId === 0);
  const exp = want.shells.filter((x) => x.sourceId === 0);
  const out = [];
  if (!firedNow(s)) out.push('no fire event from the player');
  else if (got.length !== exp.length) out.push(`${got.length} player shells, replay ${exp.length}`);
  else got.forEach((g, i) => { const d = Math.abs(wrapAngle(g.heading - exp[i].heading)); if (d > tol) out.push(`shell ${i} heading ${g.heading}, replay ${exp[i].heading} (aim ${angle}), off by ${d.toExponential(2)} rad > ${tol.toExponential(2)}`); });
  return out;
}
async function reloadOut(page) {
  for (let i = 0; i < 40; i++) {
    if ((await getState(page)).ships[0].reload === 0) return;
    await naval(page, 'advance', 10);
  }
  throw new Error('setup: reload never finished');
}

describe('B3 4.8 / review round 1 fire key rules (DD, frozen, CDP touch)', { concurrency: SIZE_CONCURRENCY }, () => {
  for (const size of INTERACTION) {
    const n = sizeName(size);

    it(`B3 4.8 item 1 [${n}] a quick tap landing 17 or 18 px from the centre and sliding 4 px inwards fires along the bow (1e-6 rad); follow stays true`, { skip: CDP_SKIP }, async () => {
      const { page, context, touch, fire } = await setup(size);
      try {
        for (const r0 of [17, 18]) {
          await reloadOut(page);
          const before = await getState(page);
          const t0 = Date.now();
          await touch.start([{ ...off(fire, r0, 0), id: 0 }]);
          await touch.move([{ ...off(fire, r0 - 2, 0), id: 0 }]);
          await touch.move([{ ...off(fire, r0 - 4, 0), id: 0 }]);
          await touch.end();
          const ms = Date.now() - t0;
          await frames(page);
          const p = await fireCheck(page, before, tapAim(before, before.ships[0].heading), EXACT); // v26: C2.11
          assert.deepEqual(p, [], `tap at ${r0} px sliding to ${r0 - 4} px (${ms} ms; B plan 4.8 item 1: a quick tap always fires)`);
          const a = await aim(page);
          assert.equal(a.follow, true, `getAim().follow after the tap at ${r0} px`);
        }
      } finally {
        await touch.detach();
        await closeAll(context);
      }
    });

    it(`B3 4.8 item 2 [${n}] hold still 280 ms 30 px below the centre (also then moving 8 px): release fires along the earlier aim (1e-6 rad), getAim angle and follow unchanged; moving >= 12 px from the touch-down point then aims by finger vs centre`, { skip: CDP_SKIP }, async () => {
      const { page, context, touch, fire } = await setup(size);
      try {
        const a0 = await aim(page);
        let before = await getState(page);
        const down = off(fire, 0, 30);
        await touch.start([{ ...down, id: 0 }]);
        await sleep(280);
        await touch.end();
        await frames(page);
        let p = await fireCheck(page, before, before.ships[0].heading, EXACT);
        assert.deepEqual(p, [], 'still hold 30 px below the centre: must fire along the earlier aim, not the touch-down direction (B plan 4.8 item 2)');
        const a1 = await aim(page);
        assert.ok(a1.follow === a0.follow && Math.abs(wrapAngle(a1.angle - a0.angle)) <= EXACT, `getAim after a still hold: ${JSON.stringify(a1)}, before ${JSON.stringify(a0)}`);
        // Hold 280 ms, then move 8 px (< 12 px from the touch-down point): still the earlier aim.
        await reloadOut(page);
        before = await getState(page);
        await touch.start([{ ...down, id: 0 }]);
        await sleep(280);
        await touch.move([{ ...off(fire, 4, 30), id: 0 }]);
        await touch.move([{ ...off(fire, 8, 30), id: 0 }]);
        await frames(page);
        await touch.end();
        await frames(page);
        p = await fireCheck(page, before, before.ships[0].heading, EXACT);
        assert.deepEqual(p, [], 'hold 280 ms then move 8 px: must still fire along the earlier aim (B plan 4.8 item 2: under 12 px from the touch-down point)');
        const a1b = await aim(page);
        assert.ok(a1b.follow === a0.follow && Math.abs(wrapAngle(a1b.angle - a0.angle)) <= EXACT, `getAim after hold + 8 px: ${JSON.stringify(a1b)}, before ${JSON.stringify(a0)}`);
        await reloadOut(page);
        before = await getState(page);
        const to = off(fire, 30, 30);
        await touch.start([{ ...down, id: 0 }]);
        for (let i = 1; i <= 6; i++) await touch.move([{ ...off(fire, 5 * i, 30), id: 0 }]);
        await frames(page);
        const want = Math.atan2(30, 30);
        const tol = fingerTol(Math.hypot(30, 30));
        const a2 = await aim(page);
        assert.ok(a2.aiming === true && Math.abs(wrapAngle(a2.angle - want)) <= tol, `after moving 30 px from the touch-down point: getAim ${JSON.stringify(a2)}, expected ${want.toFixed(4)} (finger vs centre)`);
        await touch.end();
        await frames(page);
        p = await fireCheck(page, before, want, tol);
        assert.deepEqual(p, [], `release at ${JSON.stringify(to)}`);
      } finally {
        await touch.detach();
        await closeAll(context);
      }
    });

    it(`B3 review gap b [${n}] cancel zone is 16 px: after leaving it, back to 14 px -> release does not fire and the aim is unchanged; back to 18 px -> release fires along the 18 px direction`, { skip: CDP_SKIP }, async () => {
      const { page, context, touch, fire } = await setup(size);
      try {
        const a0 = await aim(page);
        await touch.start([{ ...fire, id: 0 }]);
        for (let i = 1; i <= 5; i++) await touch.move([{ ...off(fire, 0, -10 * i), id: 0 }]);
        await touch.move([{ ...off(fire, -14, 0), id: 0 }]);
        await frames(page);
        await touch.end();
        await frames(page);
        await naval(page, 'advance', 1);
        let s = await getState(page);
        assert.ok(!firedNow(s) && s.ships[0].reload === 0, 'released 14 px from the centre after leaving the zone: fired (cancel zone < 16 px)');
        const a1 = await aim(page);
        assert.ok(a1.follow === a0.follow && Math.abs(wrapAngle(a1.angle - a0.angle)) <= EXACT, `aim after the cancelled press: ${JSON.stringify(a1)}, before ${JSON.stringify(a0)}`);
        const before = await getState(page);
        await touch.start([{ ...fire, id: 0 }]);
        for (let i = 1; i <= 5; i++) await touch.move([{ ...off(fire, 0, -10 * i), id: 0 }]);
        await touch.move([{ ...off(fire, -18, 0), id: 0 }]);
        await frames(page);
        await touch.end();
        await frames(page);
        const p = await fireCheck(page, before, Math.PI, fingerTol(18));
        assert.deepEqual(p, [], 'released 18 px from the centre after leaving the zone: must fire along the 18 px direction (outside the 16 px zone)');
      } finally {
        await touch.detach();
        await closeAll(context);
      }
    });

    it(`B3 review gap c [${n}] tap / aim boundary is 12 px from the touch-down point: 8 px -> tap (fires along the bow, follow true, never aiming); 16 px -> aiming at the finger direction, release fires along it`, { skip: CDP_SKIP }, async () => {
      const { page, context, touch, fire } = await setup(size);
      try {
        const down = off(fire, -20, 0);
        let before = await getState(page);
        await touch.start([{ ...down, id: 0 }]);
        await touch.move([{ ...off(fire, -20, -4), id: 0 }]);
        await touch.move([{ ...off(fire, -20, -8), id: 0 }]);
        await frames(page);
        const mid = await aiming(page);
        await touch.end();
        await frames(page);
        let p = await fireCheck(page, before, tapAim(before, before.ships[0].heading), EXACT); // v26: C2.11
        assert.deepEqual(p, [], 'moved 8 px from the touch-down point: a tap must fire along the bow (v26: or at the autoTarget aimPoint)');
        const a = await aim(page);
        assert.equal(a.follow, true, 'getAim().follow after the 8 px tap');
        await reloadOut(page);
        before = await getState(page);
        await touch.start([{ ...down, id: 0 }]);
        for (let i = 1; i <= 4; i++) await touch.move([{ ...off(fire, -20, -4 * i), id: 0 }]);
        await frames(page);
        const want = Math.atan2(-16, -20);
        const tol = fingerTol(Math.hypot(20, 16));
        const st = await aiming(page);
        const a2 = await aim(page);
        await touch.end();
        await frames(page);
        assert.equal(st, 'true', `data-aiming after a 16 px move (8 px move showed ${mid})`);
        assert.ok(a2.aiming === true && Math.abs(wrapAngle(a2.angle - want)) <= tol, `getAim after a 16 px move: ${JSON.stringify(a2)}, expected ${want.toFixed(4)}`);
        p = await fireCheck(page, before, want, tol);
        assert.deepEqual(p, [], 'release after the 16 px move');
      } finally {
        await touch.detach();
        await closeAll(context);
      }
    });
  }
});
