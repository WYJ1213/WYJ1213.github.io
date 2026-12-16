// B plan 4.9 item 3 (review round 2) and re-review gaps (a) fixed aim and (b) tighter 12 px / 16 px boundaries, on
// the fire key. Interaction subset, DD, seed 6, frozen pages, CDP touch (Chromium only; CDP_SKIP on WebKit; the
// WebKit share is in b3_webkit_synthetic_pointer). ASCII-only.
// Fire direction: Node replay of the same state and RNG (as in b3_review1_fire). Shots along the current aim are
// compared within 1e-6 rad; shots along a finger direction within atan(1 px / finger distance from the key centre).
// Item 3: a MutationObserver logs every data-aiming value on the fire key during a press. Press 1: touch down,
//   wait until data-aiming is "true" (the 200 ms timer), then touch moves 2 / 4 / 6 px from the touch-down point
//   whose CDP timestamps are 50 / 100 / 150 ms after the touch-down (events stamped before the timer fired, as
//   coalesced or queued input can be), then plain moves, two frames, release. Press 2: moves of 1-3 px every ~10
//   ms from the touch-down for 400 ms (crossing the timer). In both, once "true" is logged, no "false" may follow
//   before the release (logged with the release time).
// Gap a: drag from the centre 40 px towards -135 deg and release: fires, getAim follow false at about -135 deg
//   (finger tolerance); that angle is FIX. Then a quick tap at the centre, a quick tap landing 17 px right of the
//   centre and sliding 4 px inwards, and a still hold of 300 ms 30 px below the centre: each fires along FIX
//   (1e-6 rad) and getAim stays {angle FIX (1e-6), follow false}.
// Gap b: touch down 20 px left of the centre and move 11 px up (in 5.5 px steps): tap (fires along the bow, follow
//   true); 13 px up: aiming, getAim = finger direction, release fires along it. After dragging 50 px out, release
//   15 px from the centre: no shot, aim unchanged; release 17 px from the centre: fires along the 17 px direction.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { openDebug, closeAll, naval, getState, touchScreen, sizeName, replay, wrapAngle, sleep, IDLE, E, CDP_SKIP, IS_WEBKIT } from './helpers/browser.mjs';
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
  if (!IS_WEBKIT) o.cdp = await o.context.newCDPSession(o.page);
  return o;
}
async function teardown(o) {
  await o.touch.detach();
  if (o.cdp) await o.cdp.detach().catch(() => {});
  await closeAll(o.context);
}
// Raw CDP touch with an explicit timestamp (seconds since the epoch).
const rawTouch = (cdp, type, points, timestamp) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((p) => ({ x: p.x, y: p.y, id: 0, radiusX: 1, radiusY: 1, force: 1 })), ...(timestamp ? { timestamp } : {}) });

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
const aimSame = (a, want) => a && a.follow === want.follow && Math.abs(wrapAngle(a.angle - want.angle)) <= EXACT;

// data-aiming log: [value, ms since start]; 'release' marks the touch end.
const logStart = (page) => page.evaluate((s) => {
  const b = window.__gh.root().querySelector(s);
  const t0 = performance.now();
  window.__aimLog17 = [[b.getAttribute('data-aiming'), 0]];
  if (window.__aimObs17) window.__aimObs17.disconnect();
  window.__aimObs17 = new MutationObserver(() => window.__aimLog17.push([b.getAttribute('data-aiming'), Math.round(performance.now() - t0)]));
  window.__aimObs17.observe(b, { attributes: true, attributeFilter: ['data-aiming'] });
}, FIRE);
const logMark = (page, what) => page.evaluate((w) => window.__aimLog17.push([w, -1]), what);
const logRead = (page) => page.evaluate(() => window.__aimLog17.slice());
function regress(log) {
  let on = false;
  for (const [v] of log) {
    if (v === 'release') return null;
    if (v === 'true') on = true;
    else if (on && v === 'false') return JSON.stringify(log);
  }
  return null;
}

describe('B3 4.9 / review round 2 fire key rules (DD, frozen, CDP touch)', { concurrency: SIZE_CONCURRENCY }, () => {
  for (const size of INTERACTION) {
    const n = sizeName(size);

    it(`B3 4.9 item 3 [${n}] once data-aiming is "true" in a press it stays "true" until the release (moves stamped before the timer; dense small moves across the timer)`, { skip: CDP_SKIP }, async () => {
      const o = await setup(size);
      const { page, fire, cdp } = o;
      try {
        // Press 1: timer, then moves stamped 50 / 100 / 150 ms after the touch-down.
        const down = off(fire, 0, 10);
        await logStart(page);
        const ts0 = Date.now() / 1000;
        await rawTouch(cdp, 'touchStart', [down], ts0);
        let st = await aiming(page);
        for (const t0 = Date.now(); st !== 'true' && Date.now() - t0 < 1500;) { await sleep(20); st = await aiming(page); }
        assert.equal(st, 'true', 'setup: data-aiming never became "true" while holding (4.6: 200 ms timer)');
        for (const [k, dt] of [[2, 0.05], [4, 0.1], [6, 0.15]]) await rawTouch(cdp, 'touchMove', [off(down, k, 0)], ts0 + dt);
        await frames(page);
        for (const k of [5, 3]) await rawTouch(cdp, 'touchMove', [off(down, k, 0)]);
        await frames(page);
        await logMark(page, 'release');
        await rawTouch(cdp, 'touchEnd', []);
        await frames(page);
        let log = await logRead(page);
        assert.ok(log.some((x) => x[0] === 'true'), `setup: log ${JSON.stringify(log)}`);
        assert.equal(regress(log), null, 'press 1: data-aiming went back to "false" before the release (B plan 4.9 item 3)');
        await naval(page, 'advance', 1);
        await reloadOut(page);
        // Press 2: 1-3 px moves every ~10 ms for 400 ms from the touch-down.
        await logStart(page);
        await rawTouch(cdp, 'touchStart', [down]);
        const t1 = Date.now();
        for (let i = 0; Date.now() - t1 < 400; i++) {
          await rawTouch(cdp, 'touchMove', [off(down, 1 + (i % 3), 0)]);
          await sleep(10);
        }
        await frames(page);
        await logMark(page, 'release');
        await rawTouch(cdp, 'touchEnd', []);
        await frames(page);
        log = await logRead(page);
        assert.ok(log.some((x) => x[0] === 'true'), `setup (press 2): never aiming in 400 ms, log ${JSON.stringify(log)}`);
        assert.equal(regress(log), null, 'press 2: data-aiming went back to "false" before the release (B plan 4.9 item 3)');
      } finally {
        await teardown(o);
      }
    });

    it(`B3 review gap a [${n}] from a FIXED aim (-135 deg): a quick tap, a tap landing at 17 px sliding inwards, and a still 300 ms hold all fire along the fixed aim (1e-6 rad); getAim stays {fixed angle, follow false}`, { skip: CDP_SKIP }, async () => {
      const o = await setup(size);
      const { page, touch, fire } = o;
      try {
        const A = (-3 * Math.PI) / 4;
        await touch.start([{ ...fire, id: 0 }]);
        for (let i = 1; i <= 8; i++) await touch.move([{ ...off(fire, Math.cos(A) * 5 * i, Math.sin(A) * 5 * i), id: 0 }]);
        await frames(page);
        await touch.end();
        await frames(page);
        await naval(page, 'advance', 1);
        const fix = await aim(page);
        assert.ok(fix && fix.follow === false && Math.abs(wrapAngle(fix.angle - A)) <= fingerTol(40) + 1e-9, `setup: getAim after the 40 px drag towards -135 deg ${JSON.stringify(fix)}`);
        const want = { angle: fix.angle, follow: false };
        // v26 (C2.11): the two quick taps are taps (auto-aim when there is a target); the still hold is not.
        const presses = [
          ['a quick tap at the centre', true, async () => { await touch.start([{ ...fire, id: 0 }]); await touch.end(); }],
          ['a quick tap landing 17 px right of the centre, sliding 4 px inwards', true, async () => { await touch.start([{ ...off(fire, 17, 0), id: 0 }]); await touch.move([{ ...off(fire, 15, 0), id: 0 }]); await touch.move([{ ...off(fire, 13, 0), id: 0 }]); await touch.end(); }],
          ['a still 300 ms hold 30 px below the centre', false, async () => { await touch.start([{ ...off(fire, 0, 30), id: 0 }]); await sleep(300); await touch.end(); }],
        ];
        for (const [what, isTap, press] of presses) {
          await reloadOut(page);
          const before = await getState(page);
          await press();
          await frames(page);
          const p = await fireCheck(page, before, isTap ? tapAim(before, want.angle) : want.angle, EXACT);
          assert.deepEqual(p, [], `${what} from a fixed aim: must fire along the fixed aim ${want.angle} (B plan 4.8 items 1 and 2)`);
          const a = await aim(page);
          assert.ok(aimSame(a, want), `getAim after ${what}: ${JSON.stringify(a)}, expected ${JSON.stringify(want)} (the press without a drag must not change the aim)`);
        }
      } finally {
        await teardown(o);
      }
    });

    it(`B3 review gap b [${n}] 11 px from the touch-down point is a tap, 13 px aims; after leaving, a release 15 px from the centre cancels and 17 px fires`, { skip: CDP_SKIP }, async () => {
      const o = await setup(size);
      const { page, touch, fire } = o;
      try {
        const down = off(fire, -20, 0);
        let before = await getState(page);
        await touch.start([{ ...down, id: 0 }]);
        await touch.move([{ ...off(down, 0, -5.5), id: 0 }]);
        await touch.move([{ ...off(down, 0, -11), id: 0 }]);
        await frames(page);
        await touch.end();
        await frames(page);
        let p = await fireCheck(page, before, tapAim(before, before.ships[0].heading), EXACT); // v26: C2.11
        assert.deepEqual(p, [], 'moved 11 px from the touch-down point: not a drag, must fire along the bow (12 px rule; v26: or at the autoTarget aimPoint)');
        assert.equal((await aim(page)).follow, true, 'getAim().follow after the 11 px press');
        await reloadOut(page);
        before = await getState(page);
        await touch.start([{ ...down, id: 0 }]);
        await touch.move([{ ...off(down, 0, -6.5), id: 0 }]);
        await touch.move([{ ...off(down, 0, -13), id: 0 }]);
        await frames(page);
        const st = await aiming(page);
        const a13 = await aim(page);
        await touch.end();
        await frames(page);
        const want = Math.atan2(-13, -20);
        const tol = fingerTol(Math.hypot(20, 13));
        assert.equal(st, 'true', 'data-aiming after a 13 px move (>= 12 px starts aiming)');
        assert.ok(a13 && a13.aiming === true && Math.abs(wrapAngle(a13.angle - want)) <= tol, `getAim after a 13 px move: ${JSON.stringify(a13)}, expected ${want.toFixed(4)}`);
        p = await fireCheck(page, before, want, tol);
        assert.deepEqual(p, [], 'release after the 13 px move');
        await reloadOut(page);
        const a0 = await aim(page);
        for (const [r, fires] of [[15, false], [17, true]]) {
          before = await getState(page);
          await touch.start([{ ...fire, id: 0 }]);
          for (let i = 1; i <= 5; i++) await touch.move([{ ...off(fire, 0, -10 * i), id: 0 }]);
          await touch.move([{ ...off(fire, -r, 0), id: 0 }]);
          await frames(page);
          await touch.end();
          await frames(page);
          if (!fires) {
            await naval(page, 'advance', 1);
            const s = await getState(page);
            assert.ok(!firedNow(s) && s.ships[0].reload === 0, `released ${r} px from the centre after leaving the zone: fired (cancel zone < 16 px)`);
            const a1 = await aim(page);
            assert.ok(aimSame(a1, a0), `aim after the cancelled press: ${JSON.stringify(a1)}, before ${JSON.stringify(a0)}`);
          } else {
            p = await fireCheck(page, before, Math.PI, fingerTol(r));
            assert.deepEqual(p, [], `released ${r} px from the centre after leaving the zone: must fire along that direction (outside the 16 px zone)`);
          }
        }
      } finally {
        await teardown(o);
      }
    });
  }
});
