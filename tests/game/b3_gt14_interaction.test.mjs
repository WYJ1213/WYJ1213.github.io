// Stage B3, GT14 interaction subset (B plan v4 section 5: 568x320, 667x375, 812x375, 932x430, 1024x768,
// 1366x1024) with real CDP touch events (Input.dispatchTouchEvent), the rotate-by-origin table (section 4) and
// GT17 active events on rotate. All pages are frozen; results are compared with engine.step replays. ASCII-only.
// v15: whole-state replay comparisons use helpers/approx.mjs (non-integer numbers within 1e-6, everything else
// exact): the bundled browser engine and Node's engine.ts can differ in the last bit of a float.
// Joystick (B plan section 4.4, replaces the D12 gear rule): R = half the width of the [data-touch-joystick] box
// (measured; 60 px today), push amount a = finger distance from the centre / R; push direction = wanted heading
// (screen and world y both point down). Gears are engine gears: GEARS = [-0.25, 0, 0.5, 1], 0 reverse, 1 stop,
// 2 half, 3 full (B plan 4.4 as corrected 14:05 UTC): a < 0.15 -> gear 1 (stop) and no rudder; a < 0.33 -> gear 1,
// turning in place toward the push; a < 0.70 -> gear 2; else gear 3; no reverse from the joystick; releasing keeps
// the gear. data-gear on the joystick = the gear it asks for, kept after release.
// The knob centre follows the finger up to 0.8R. The knob is `[data-touch-knob]` inside the joystick (B plan 4.6).
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openGame, openDebug, closeAll, devUrl, naval, getState, waitPhase, ensureLaunched, touchScreen, sizeName, readRecords, replay, wrapAngle, sleep, CDP_SKIP } from './helpers/browser.mjs';
import { INTERACTION, SIZE_CONCURRENCY } from './helpers/devices.mjs';
import { touchControls, controlProblems, layerButtonProblems, rootStyle, seaPoint, centreOf } from './helpers/touch.mjs';
import { readPanel, gearRowProblems } from './helpers/panel.mjs';
import { B2_HUD } from './helpers/copy_expected.mjs';
import { assertStateNear } from './helpers/approx.mjs';


function wall(name) {
  let t0 = 0;
  before(() => { t0 = performance.now(); });
  after(() => console.log(`[timing] ${name}: ${((performance.now() - t0) / 1000).toFixed(1)} s wall`));
}

async function setup(size, params = {}, opts = {}) {
  const o = await openDebug({ seed: 6, ship: 'DD', ...params }, { size, touch: true, ...opts });
  await naval(o.page, 'freeze');
  o.touch = await touchScreen(o.context, o.page);
  o.stick = await centreOf(o.page, '[data-touch-joystick]');
  if (!o.stick) {
    await closeAll(o.context);
    throw new Error('[data-touch-joystick] missing');
  }
  return o;
}

// c = centreOf('[data-touch-joystick]') (x, y, w, h); R = c.w / 2 (B plan 4.4).
const push = (c, angle, amount) => ({ x: c.x + Math.cos(angle) * amount * (c.w / 2), y: c.y + Math.sin(angle) * amount * (c.w / 2) });
const dataGear = (page) => page.evaluate(() => { const j = window.__gh.root().querySelector('[data-touch-joystick]'); return j ? j.getAttribute('data-gear') : 'no joystick'; });
// data-gear may be set by an asynchronous render: poll up to 1 s for the wanted value, return the last value seen.
// v16 (review gap f): after the last touch move of a held drag, wait two animation frames (pointer moves are
// delivered per frame) and then for data-gear to show the wanted gear, so advance() sees the full push.
async function settleGear(page, want) {
  await page.evaluate(async () => { await window.__gh.frame(); await window.__gh.frame(); });
  return gearAfter(page, want);
}
async function gearAfter(page, want) {
  let v = await dataGear(page);
  for (let i = 0; i < 50 && v !== want; i++) { await sleep(20); v = await dataGear(page); }
  return v;
}

// Centres of the joystick's descendants (the knob candidates), relative to the joystick box centre.
async function knobCandidates(page) {
  return page.evaluate(() => {
    const j = window.__gh.root().querySelector('[data-touch-joystick]');
    const jr = j.getBoundingClientRect();
    const cx = jr.left + jr.width / 2;
    const cy = jr.top + jr.height / 2;
    const list = [...j.querySelectorAll('[data-touch-knob]')]; // B plan 4.6 names the knob
    return list.map((e) => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2 - cx, y: r.top + r.height / 2 - cy, w: r.width }; });
  });
}
// Read the candidates until two reads 60 ms apart agree (CSS transitions), at most 1.5 s.
async function settledKnobs(page) {
  let prev = await knobCandidates(page);
  for (let i = 0; i < 25; i++) {
    await sleep(60);
    const cur = await knobCandidates(page);
    if (JSON.stringify(cur) === JSON.stringify(prev)) return cur;
    prev = cur;
  }
  return prev;
}
const offsets = (rest, now) => now.map((p, i) => (rest[i] ? Math.hypot(p.x - rest[i].x, p.y - rest[i].y) : 0));

describe('B3 GT14 interaction subset (CDP touch)', { concurrency: SIZE_CONCURRENCY }, () => {
  wall('b3 GT14 interaction');
  for (const size of INTERACTION) {
    const n = sizeName(size);

    it(`B3 GT14 [${n}] joystick: push down (heading pi/2) at 0.9 -> turns toward it, gear 3; release keeps the gear and stops turning; pushes of 0.2 / 0.5 -> gear 1 / 2`, { skip: CDP_SKIP }, async () => {
      const { page, context, touch, stick } = await setup(size);
      try {
        const s0 = await getState(page);
        const h0 = s0.ships[0].heading;
        assert.ok(Math.abs(h0) < 1e-9, `setup: start heading ${h0}`);
        await touch.drag(stick, push(stick, Math.PI / 2, 0.9), { hold: true });
        await settleGear(page, '3');
        await naval(page, 'advance', 30);
        let s = await getState(page);
        const h1 = s.ships[0].heading;
        assert.ok(h1 > h0 + 0.1 && h1 <= Math.PI / 2 + 0.05, `heading ${h0} -> ${h1} (toward pi/2 clockwise)`);
        assert.equal(s.ships[0].gear, 3, 'gear with a 0.9 push');
        await touch.end();
        const sr = await getState(page);
        await naval(page, 'advance', 30);
        s = await getState(page);
        assertStateNear(s, replay(sr, 30, null), 'after release: no input left (gear kept, no turn)');
        for (const [amount, gear] of [[0.2, 1], [0.5, 2], [0.9, 3]]) {
          const dir = s.ships[0].heading;
          await touch.drag(stick, push(stick, dir, amount), { hold: true });
          await settleGear(page, String(gear));
          await naval(page, 'advance', 30);
          await touch.end();
          s = await getState(page);
          assert.equal(s.ships[0].gear, gear, `gear with a ${amount} push along the heading`);
          assert.ok(Math.abs(wrapAngle(s.ships[0].heading - dir)) < 0.1, `a push along the heading turned the ship by ${wrapAngle(s.ships[0].heading - dir)}`);
        }
      } finally {
        await touch.detach();
        await closeAll(context);
      }
    });

    it(`B3 GT14 / 4.4 review gap f [${n}] joystick thresholds: pushes of 0.13 / 0.17 / 0.31 / 0.35 / 0.68 / 0.72 -> gear 1 no rudder / 1 turning / 1 turning / 2 / 2 / 3 (pushes straight up or down, alternating)`, { skip: CDP_SKIP }, async () => {
      const { page, context, touch, stick } = await setup(size);
      try {
        const problems = [];
        const cases = [[0.13, 1, false], [0.17, 1, true], [0.31, 1, true], [0.35, 2, null], [0.68, 2, null], [0.72, 3, null]];
        for (const [k, [a, gear, turns]] of cases.entries()) {
          const dir = k % 2 ? -Math.PI / 2 : Math.PI / 2; // screen down / up; the start heading is 0
          await touch.drag(stick, push(stick, dir, a), { hold: true });
          const g = await settleGear(page, String(gear));
          const s0 = await getState(page);
          await naval(page, 'advance', 10);
          const s1 = await getState(page);
          await touch.end();
          await sleep(60);
          const dh = wrapAngle(s1.ships[0].heading - s0.ships[0].heading);
          if (g !== String(gear)) problems.push(`a = ${a}: data-gear ${JSON.stringify(g)}, expected ${gear}`);
          if (s1.ships[0].gear !== gear) problems.push(`a = ${a}: ship gear ${s1.ships[0].gear}, expected ${gear}`);
          if (turns === false && Math.abs(dh) > 1e-9) problems.push(`a = ${a}: turned ${dh.toFixed(4)} rad (below 0.15 there is no rudder)`);
          if (turns === true && !(Math.sign(dh) === Math.sign(dir) && Math.abs(dh) > 0.05)) problems.push(`a = ${a}: turned ${dh.toFixed(4)} rad in 10 frames, expected a turn toward ${dir > 0 ? 'down (+)' : 'up (-)'} (0.15 <= a < 0.33 turns in place)`);
        }
        assert.deepEqual(problems, []);
      } finally {
        await touch.detach();
        await closeAll(context);
      }
    });

    it(`B3 GT14 / 4.4 [${n}] joystick: a = 0.1 -> gear 1 (stop) and no rudder; a = 0.2 to the side -> gear 1 turning in place; data-gear follows pushes of 0.1 / 0.2 / 0.5 / 0.9 / 0.1 as 1 / 1 / 2 / 3 / 1 and is kept after each release; panel gear row follows the ship gear`, { skip: CDP_SKIP }, async () => {
      const { page, context, touch, stick } = await setup(size);
      try {
        const problems = [];
        let s = await getState(page);
        const side = s.ships[0].heading + Math.PI / 2; // a push to the side: any rudder would show up
        await touch.drag(stick, push(stick, side, 0.1), { hold: true });
        await naval(page, 'advance', 60);
        s = await getState(page);
        assert.equal(s.ships[0].gear, 1, 'gear with a 0.1 push (B plan 4.4 corrected: a < 0.15 -> gear 1, stop)');
        assert.ok(Math.abs(wrapAngle(s.ships[0].heading - (side - Math.PI / 2))) < 1e-9, `a 0.1 push to the side turned the ship: ${side - Math.PI / 2} -> ${s.ships[0].heading} (the dead zone must not steer)`);
        const g0 = await gearAfter(page, '1');
        if (g0 !== '1') problems.push(`0.1 held: data-gear ${JSON.stringify(g0)}, expected 1`);
        await touch.end();
        await sleep(100);
        const g0r = await gearAfter(page, '1');
        if (g0r !== '1') problems.push(`0.1 released: data-gear ${JSON.stringify(g0r)}, expected 1`);
        // a = 0.2 to the side: still gear 1 (stop), but the ship turns in place toward the push.
        const h0 = (await getState(page)).ships[0].heading;
        await touch.drag(stick, push(stick, h0 + Math.PI / 2, 0.2), { hold: true });
        await naval(page, 'advance', 30);
        await touch.end();
        s = await getState(page);
        assert.equal(s.ships[0].gear, 1, 'gear with a 0.2 side push');
        const turned = wrapAngle(s.ships[0].heading - h0);
        assert.ok(turned > 0.1 && turned <= Math.PI / 2 + 0.05, `a 0.2 push to the side must turn in place toward it: heading ${h0} -> ${s.ships[0].heading}`);
        for (const [amount, gear] of [[0.2, '1'], [0.5, '2'], [0.9, '3'], [0.1, '1']]) {
          const dir = (await getState(page)).ships[0].heading;
          await touch.drag(stick, push(stick, dir, amount), { hold: true });
          const held = await gearAfter(page, gear);
          await naval(page, 'advance', 30);
          await touch.end();
          await sleep(100);
          const released = await gearAfter(page, gear);
          s = await getState(page);
          if (held !== gear) problems.push(`${amount} held: data-gear ${JSON.stringify(held)}, expected ${gear}`);
          if (released !== gear) problems.push(`${amount} released: data-gear ${JSON.stringify(released)}, expected ${gear} (kept after release)`);
          if (String(s.ships[0].gear) !== gear) problems.push(`${amount}: ship gear ${s.ships[0].gear}, expected ${gear}`);
          problems.push(...gearRowProblems((await readPanel(page)).gear, s.ships[0].gear, B2_HUD.speed).map((x) => `${amount}: gear row: ${x}`));
        }
        assert.deepEqual(problems, []);
      } finally {
        await touch.detach();
        await closeAll(context);
      }
    });

    it(`B3 GT14 / 4.4 [${n}] joystick knob: centre offset >= 0.7R at a = 0.75, <= 0.8R + 1 px at a = 0.9 and a = 1.2`, { skip: CDP_SKIP }, async () => {
      const { page, context, touch, stick } = await setup(size);
      try {
        const R = stick.w / 2;
        const dir = -Math.PI / 4; // up and right: stays inside the viewport for every size
        const rest = await settledKnobs(page);
        assert.equal(rest.length, 1, '[data-touch-knob] inside [data-touch-joystick] (B plan 4.6)');
        await touch.drag(stick, push(stick, dir, 0.75), { hold: true });
        const at75 = offsets(rest, await settledKnobs(page));
        const k = at75.indexOf(Math.max(...at75));
        assert.ok(at75[k] >= 0.7 * R, `knob offset at a = 0.75: ${at75[k].toFixed(1)} px < 0.7R = ${(0.7 * R).toFixed(1)} px (R ${R})`);
        for (const a of [0.9, 1.2]) {
          await touch.move([{ ...push(stick, dir, a), id: 0 }]);
          const off = offsets(rest, await settledKnobs(page))[k];
          assert.ok(off <= 0.8 * R + 1, `knob offset at a = ${a}: ${off.toFixed(1)} px > 0.8R + 1 = ${(0.8 * R + 1).toFixed(1)} px`);
        }
        await touch.end();
      } finally {
        await touch.detach();
        await closeAll(context);
      }
    });

    it(`B3 GT14 [${n}] tap on the sea fires (fire event on the next step); one finger on the stick and a second tapping the sea work together; touchCancel leaves no input`, { skip: CDP_SKIP }, async () => {
      const { page, context, touch, stick } = await setup(size);
      try {
        const sea = await seaPoint(page);
        assert.ok(sea, 'no uncovered canvas point');
        await touch.tap({ ...sea, id: 1 });
        await naval(page, 'advance', 1);
        let s = await getState(page);
        assert.ok(s.events.some((e) => e.type === 'fire' && e.sourceId === 0), `tap on the sea: events ${JSON.stringify(s.events)}`);
        await naval(page, 'advance', 120); // reload
        // Two fingers: stick held down-right, second finger taps the sea.
        const target = push(stick, Math.PI / 2, 0.9);
        await touch.drag(stick, target, { hold: true, id: 0 });
        await touch.start([{ ...target, id: 0 }, { ...sea, id: 1 }]);
        await touch.release([{ ...sea, id: 1 }]); // lifts finger 1 only (v10: touchEnd with the point; a touchMove without it did not lift it)
        const h0 = (await getState(page)).ships[0].heading;
        await naval(page, 'advance', 1);
        s = await getState(page);
        assert.ok(s.events.some((e) => e.type === 'fire' && e.sourceId === 0), `second finger tap while steering: events ${JSON.stringify(s.events)}`);
        await naval(page, 'advance', 29);
        s = await getState(page);
        assert.ok(s.ships[0].heading > h0 + 0.05, `stick still steering after the second finger lifted: ${h0} -> ${s.ships[0].heading}`);
        // touchCancel while the stick is held: nothing remains.
        await touch.cancel();
        const sc = await getState(page);
        await naval(page, 'advance', 30);
        assertStateNear(await getState(page), replay(sc, 30, null), 'input left after touchcancel');
      } finally {
        await touch.detach();
        await closeAll(context);
      }
    });

    it(`B3 GT14 [${n}] pause key (touch) -> paused; Resume -> playing; GT17 events true, false, true`, async () => {
      const { page, context, touch } = await setup(size);
      try {
        const p = await centreOf(page, 'button[data-action="pause"]');
        assert.ok(p, 'button[data-action="pause"] missing');
        await touch.tap({ x: p.x, y: p.y, id: 0 });
        await waitPhase(page, 'paused', 3000);
        const r = await centreOf(page, '[data-pause] button[data-action="resume"]');
        await touch.tap({ x: r.x, y: r.y, id: 0 });
        await waitPhase(page, 'playing', 3000);
        assert.deepEqual(await page.evaluate(() => window.__activeLog.slice()), [true, false, true]);
      } finally {
        await touch.detach();
        await closeAll(context);
      }
    });

    it(`B3 GT14 / D10 [${n}] rotate while playing: rotate without a Watch button, state and records unchanged, advance ignored; back to landscape -> paused with controls inside; Resume continues; GT17 true, false, true`, async () => {
      const { page, context, touch } = await setup(size);
      try {
        await naval(page, 'advance', 30);
        const s0 = await getState(page);
        const rec0 = await readRecords(page);
        await page.setViewportSize({ width: size.height, height: size.width });
        await waitPhase(page, 'rotate', 3000);
        const hint = await page.evaluate(() => {
          const h = window.__gh.root().querySelector('[data-rotate-hint]');
          return { visible: !!h && window.__gh.visible(h), watch: document.querySelectorAll('[data-rotate-hint] button[data-action="watch"]').length };
        });
        assert.deepEqual(hint, { visible: true, watch: 0 }, 'rotate hint during a match: visible, no Watch button');
        await naval(page, 'advance', 10);
        assert.deepEqual(await getState(page), s0, 'state changed in rotate');
        assert.deepEqual(await page.evaluate(() => window.__activeLog.slice()), [true, false], 'events on entering rotate');
        await page.setViewportSize({ width: size.width, height: size.height });
        await waitPhase(page, 'paused', 3000);
        assert.deepEqual(await getState(page), s0, 'state changed by turning back');
        assert.equal(await readRecords(page), rec0, 'records changed');
        assert.deepEqual(await layerButtonProblems(page, '[data-pause]'), []);
        const r = await centreOf(page, '[data-pause] button[data-action="resume"]');
        await touch.tap({ x: r.x, y: r.y, id: 0 });
        await waitPhase(page, 'playing', 3000);
        assert.deepEqual(controlProblems(await touchControls(page)), [], 'controls after turning back');
        await naval(page, 'advance', 5);
        assertStateNear(await getState(page), replay(s0, 5, null), 'match continues from the same state');
        assert.deepEqual(await page.evaluate(() => window.__activeLog.slice()), [true, false, true]);
      } finally {
        await touch.detach();
        await closeAll(context);
      }
    });

    it(`B3 GT14 / D10 [${n}] rotate from paused: no extra active event; back -> paused; rotate from the menu shows Watch and returns to the menu`, async () => {
      const { page, context, touch } = await setup(size);
      try {
        const p = await centreOf(page, 'button[data-action="pause"]');
        await touch.tap({ x: p.x, y: p.y, id: 0 });
        await waitPhase(page, 'paused', 3000);
        await page.setViewportSize({ width: size.height, height: size.width });
        await waitPhase(page, 'rotate', 3000);
        await page.setViewportSize({ width: size.width, height: size.height });
        await waitPhase(page, 'paused', 3000);
        assert.deepEqual(await page.evaluate(() => window.__activeLog.slice()), [true, false], 'events (paused -> rotate -> paused)');
      } finally {
        await touch.detach();
        await closeAll(context);
      }
      const o = await openGame({ path: devUrl({ seed: 6, launch: 1, debug: 1 }), size, touch: true });
      try {
        await ensureLaunched(o.page);
        await waitPhase(o.page, 'menu', 5000);
        const rs = await rootStyle(o.page);
        assert.notEqual(rs.touchAction, 'none', 'root touch-action none in the menu (B plan: pan-y)');
        await o.page.setViewportSize({ width: size.height, height: size.width });
        await waitPhase(o.page, 'rotate', 3000);
        assert.equal(await o.page.evaluate(() => document.querySelectorAll('[data-rotate-hint] button[data-action="watch"]').length), 1, 'Watch button in the rotate hint from the menu');
        await o.page.setViewportSize({ width: size.width, height: size.height });
        await waitPhase(o.page, 'menu', 3000);
        assert.deepEqual(await o.page.evaluate(() => window.__activeLog.slice()), [], 'menu rotate must not send active events');
      } finally {
        await closeAll(o.context);
      }
    });
  }
});

it('B3 GT14 / 4.4 [812x375 touch, prefers-reduced-motion: reduce] data-gear still follows pushes of 0.1 / 0.5 and is kept after release', { skip: CDP_SKIP }, async () => {
  const { page, context, touch, stick } = await setup({ width: 812, height: 375 }, {}, { reducedMotion: 'reduce' });
  try {
    assert.equal(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches), true, 'setup: reduced motion not emulated');
    const got = [];
    for (const amount of [0.1, 0.5]) {
      const dir = (await getState(page)).ships[0].heading;
      await touch.drag(stick, push(stick, dir, amount), { hold: true });
      const want = amount === 0.1 ? '1' : '2';
      got.push(await gearAfter(page, want));
      await touch.end();
      await sleep(100);
      got.push(await gearAfter(page, want));
    }
    assert.deepEqual(got, ['1', '1', '2', '2']);
  } finally {
    await touch.detach();
    await closeAll(context);
  }
});

it('B3 GT14 helper: joystick push geometry', () => {
  const c = { x: 100, y: 200, w: 120, h: 120 };
  const p = push(c, Math.PI / 2, 0.5);
  assert.ok(Math.abs(p.x - 100) < 1e-9 && Math.abs(p.y - 230) < 1e-9);
  void sleep;
});
