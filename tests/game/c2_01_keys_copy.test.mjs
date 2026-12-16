// Stage C2, plan C v3.9 C2.1 (desktop keys), C2.5 special keys (tap), C2.11 copy. ASCII-only.
// Pages: /harbour/?seed=..&ship=..&difficulty=recruit&launch=1&debug=1 of the test build, frozen, root focused.
// Every key check compares the page state after advance(n) with a Node replay (engine.step) of the state read
// before, with the expected input (numbers within 1e-6, helpers/approx.mjs):
// - J = fireForward (C1.9 auto-aim is inside the engine); Space = J (hidden alias).
// - U tap (< 200 ms) on a ready DD = special with specialAt = aimPoint(autoTarget, DD_TORPEDO.speed), or no
//   specialAt (bow) without a target (C2.5 table row 1); E and a right-click tap on the canvas are the same.
// - CA: U keydown fires the radar on the next frame while U is still held (C2.5 "CA tap or hold").
// - BB: U does nothing (no event, no pageerror).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDebug, closeAll, naval, getState, rootFocus, E, sleep } from './helpers/browser.mjs';
import { assertStateNear } from './helpers/approx.mjs';
import { loadGameCopy } from './helpers/copy_expected.mjs';
import { C2_HELP, C2_TOUCH_HELP, input, torpedoTapAt, makeSeen, parkReds, canvasBox, toClient, torpedoEvents, radarEvents, fireEvents } from './helpers/c2.mjs';

async function frozen(ship, extra = {}, opts = {}) {
  const o = await openDebug({ seed: 5, ship, difficulty: 'recruit', ...extra }, opts);
  await naval(o.page, 'freeze');
  await rootFocus(o.page);
  return o;
}
function replay(s0, frames, first, rest = null) {
  const s = structuredClone(s0);
  for (let i = 0; i < frames; i++) E.step(s, i === 0 ? first : rest);
  return s;
}
async function check(page, s0, frames, first, label) {
  await naval(page, 'advance', frames);
  const got = await getState(page);
  assertStateNear(got, replay(s0, frames, first), `${label}: state after advance(${frames}) differs from the replay`);
  return got;
}
// An enemy straight ahead of the player at `ahead` units, visible (seen on the last step); the other reds parked.
async function enemyAhead(page, ahead = 300) {
  const s0 = await getState(page);
  const red = s0.ships.find((q) => q.team === 'red' && q.alive);
  await parkReds(page, [red.id]);
  await makeSeen(page, red.id);
  const s1 = await getState(page);
  const p = s1.ships[0];
  await naval(page, 'placeShip', red.id, p.x + Math.cos(p.heading) * ahead, p.y + Math.sin(p.heading) * ahead);
  const s = await getState(page);
  if (E.autoTarget(s, 0) !== red.id) throw new Error(`setup: autoTarget is ${E.autoTarget(s, 0)}, expected the enemy ${red.id} placed ${ahead} ahead`);
  return { s, id: red.id };
}

test('C2.1 GAME_COPY.help is the plan text (J auto-aim, U or right-click special; no Space, no E)', async () => {
  const C = await loadGameCopy();
  assert.equal(C.help, C2_HELP);
});

test('C2.11 GAME_COPY.touchHelp is the plan text (fire button: tap to auto-aim, hold to aim)', async () => {
  const C = await loadGameCopy();
  assert.equal(C.touchHelp, C2_TOUCH_HELP);
});

test('C2.1 [1280x800 mouse, DD] J -> fireForward on the next frame; Space is the same (hidden alias); each consumed by one step', async () => {
  const { page, context, errors } = await frozen('DD');
  try {
    let s = await getState(page);
    await page.keyboard.press('j');
    s = await check(page, s, 1, input({ fireForward: true }), 'J');
    assert.equal(fireEvents(s), 1, `fire events after J: ${JSON.stringify(s.events)}`);
    for (let i = 0; i < 80 && s.ships[0].reload > 0; i++) { await naval(page, 'advance', 1); s = await getState(page); }
    await page.keyboard.press(' ');
    s = await check(page, s, 1, input({ fireForward: true }), 'Space');
    s = await check(page, s, 1, null, 'frame after Space (nothing pending)');
    assert.deepEqual(errors, []);
  } finally {
    await closeAll(context);
  }
});

test('C2.1 [1280x800 mouse] root focused: keydowns of J and U (and Space, E) are defaultPrevented; with focus outside the root they are not and do nothing', async () => {
  const { page, context } = await frozen('DD');
  try {
    await page.evaluate(() => { window.__kd = []; window.addEventListener('keydown', (e) => window.__kd.push([e.key, e.defaultPrevented])); });
    for (const k of ['j', 'u', ' ', 'e']) await page.keyboard.press(k);
    const kd = await page.evaluate(() => window.__kd);
    assert.deepEqual(kd.filter((x) => !x[1]), [], `not prevented with the root focused: ${JSON.stringify(kd)}`);
    await naval(page, 'advance', 1);
    await page.evaluate(() => {
      const d = document.createElement('div');
      d.id = 'c2-outside';
      d.tabIndex = 0;
      document.body.appendChild(d);
      d.focus();
      window.__kd = [];
    });
    const s0 = await getState(page);
    for (const k of ['j', 'u']) await page.keyboard.press(k);
    const kd2 = await page.evaluate(() => window.__kd);
    assert.deepEqual(kd2.filter((x) => x[1]), [], `prevented with focus outside the root: ${JSON.stringify(kd2)}`);
    await check(page, s0, 1, null, 'J and U pressed outside the root');
  } finally {
    await closeAll(context);
  }
});

for (const [name, how] of [['U', 'u'], ['E (hidden alias)', 'e'], ['right-click on the canvas', 'right']]) {
  test(`C2.1 / C2.5 [1280x800 mouse, DD ready] a ${name} tap fires one torpedo volley on the next frame: toward the autoTarget torpedo lead point with a target, along the bow without one; nothing on the frame after`, async () => {
    const { page, context, errors } = await frozen('DD');
    try {
      const tap = async () => {
        if (how === 'right') {
          const box = await canvasBox(page);
          const s = await getState(page);
          // A sea point away from the ships: the canvas centre shifted up, clear of the HUD.
          const c = toClient(box, { x: s.ships[0].x, y: Math.max(120, s.ships[0].y - 150) });
          await page.mouse.move(c.x, c.y);
          await page.mouse.down({ button: 'right' });
          await page.mouse.up({ button: 'right' });
        } else await page.keyboard.press(how);
      };
      // Without a target (enemies far away and not visible).
      await parkReds(page);
      let s = await getState(page);
      assert.equal(E.autoTarget(s, 0), -1, 'setup: autoTarget must be -1 at the start');
      await tap();
      s = await check(page, s, 1, input({ special: true }), `${name} tap without a target`);
      assert.equal(torpedoEvents(s), 1, `torpedo events after the tap: ${JSON.stringify(s.events)}`);
      s = await check(page, s, 1, null, `frame after the ${name} tap`);
      // Cooldown over, then with a target straight ahead.
      for (let i = 0; i < 60 && s.ships[0].specialCd > 0; i++) { await naval(page, 'advance', 10); s = await getState(page); }
      assert.equal(s.ships[0].specialCd, 0, 'setup: torpedo cooldown did not finish');
      const t = await enemyAhead(page, 300);
      const at = torpedoTapAt(t.s);
      assert.ok(at, 'setup: no torpedo lead point for the target');
      await rootFocus(page);
      await tap();
      s = await check(page, t.s, 1, input({ special: true, specialAt: at }), `${name} tap with a target`);
      assert.equal(torpedoEvents(s), 1);
      assert.deepEqual(errors, []);
    } finally {
      await closeAll(context);
    }
  });
}

test('C2.5 [1280x800 mouse, CA] U keydown fires the radar on the next frame while U is still held; the keyup adds nothing', async () => {
  const { page, context } = await frozen('CA');
  try {
    let s = await getState(page);
    await page.keyboard.down('u');
    s = await check(page, s, 1, input({ special: true }), 'U down (CA)');
    assert.equal(radarEvents(s, 0), 1, `radar events: ${JSON.stringify(s.events)}`);
    await sleep(250);
    await page.keyboard.up('u');
    s = await check(page, s, 2, null, 'after U up (CA)');
  } finally {
    await closeAll(context);
  }
});

test('C2.5 [1280x800 mouse, BB] U tap, U hold and a right-click do nothing (no special input, no pageerror); J still fires', async () => {
  const { page, context, errors } = await frozen('BB');
  try {
    let s = await getState(page);
    await page.keyboard.press('u');
    await page.keyboard.down('u');
    await sleep(260);
    await page.keyboard.up('u');
    s = await check(page, s, 2, null, 'U on a BB');
    await page.keyboard.press('j');
    s = await check(page, s, 1, input({ fireForward: true }), 'J on a BB');
    assert.equal(fireEvents(s), 1);
    assert.deepEqual(errors, []);
  } finally {
    await closeAll(context);
  }
});
