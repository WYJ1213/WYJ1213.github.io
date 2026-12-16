// Stage B1, GT13 keyboard (G5) with the B plan v4 section 5 additions, D10, D11. ASCII-only.
// Page: /harbour/?seed=7&ship=DD&launch=1&debug=1 of the test build (v20; was /naval-dev/), then __naval.freeze().
// Exactness: the page must drive engine.step, so after advance(n) the state equals a Node-side replay of the
// state read before (getState) with the expected inputs (D11: one-shot inputs consumed by the next step only).
// v15: compared with helpers/approx.mjs (non-integer numbers within 1e-6, everything else exact): the bundled
// browser engine and Node's engine.ts can differ in the last bit of a float.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDebug, closeAll, naval, getState, rootFocus, waitPhase, phase, E, IDLE, timeGroup, sleep, pollUntil, TAB_KEY } from './helpers/browser.mjs';
import { assertStateNear } from './helpers/approx.mjs';
import { torpedoTapAt } from './helpers/c2.mjs';

const OPEN = { seed: 7, ship: 'DD' };
const inp = (o) => ({ ...IDLE, ...o });

async function frozen() {
  const o = await openDebug(OPEN);
  await naval(o.page, 'freeze');
  await rootFocus(o.page);
  return o;
}

// Replay: first frame with `first` input, the remaining frames with `rest` (default null).
function expectAfter(s0, frames, first, rest = null) {
  const s = structuredClone(s0);
  for (let i = 0; i < frames; i++) E.step(s, i === 0 ? first : rest);
  return s;
}

async function advanceAndCompare(page, s0, frames, first, rest, label) {
  await naval(page, 'advance', frames);
  const got = await getState(page);
  const want = expectAfter(s0, frames, first, rest);
  assertStateNear(got, want, `${label}: state after advance(${frames}) differs from engine.step replay`);
  return got;
}

test('B1 GT13 gear (W/S, B plan additions): start gear 2; S + advance(15) -> 1; W + advance(15) -> 2; repeat keydown W does not shift; W then Esc/Esc (pause, resume) + advance(15) keeps the gear; W -> 3', async () => {
  const { page, context, errors } = await frozen();
  try {
    let s = await getState(page);
    assert.equal(s.ships[0].gear, 2, 'start gear');
    await page.keyboard.press('s');
    s = await advanceAndCompare(page, s, 15, inp({ gear: -1 }), null, 'S once');
    assert.equal(s.ships[0].gear, 1, 'gear after S + advance(15)');
    await page.keyboard.press('w');
    s = await advanceAndCompare(page, s, 15, inp({ gear: 1 }), null, 'W once');
    assert.equal(s.ships[0].gear, 2, 'gear after W + advance(15)');
    // repeat: a held key repeats (Playwright sends repeat: true for a second down) and a synthetic repeat event.
    await page.keyboard.down('w');
    s = await advanceAndCompare(page, s, 15, inp({ gear: 1 }), null, 'W down (first keydown)');
    assert.equal(s.ships[0].gear, 3, 'gear after the first W keydown');
    await page.keyboard.press('s');
    s = await advanceAndCompare(page, s, 15, inp({ gear: -1 }), null, 'S once (back to 2)');
    await page.keyboard.down('w'); // still held: repeat = true
    await page.evaluate(() => window.__gh.root().dispatchEvent(new KeyboardEvent('keydown', { key: 'w', code: 'KeyW', repeat: true, bubbles: true, cancelable: true })));
    s = await advanceAndCompare(page, s, 15, null, null, 'repeat W keydowns');
    assert.equal(s.ships[0].gear, 2, 'gear after repeat W keydowns (must not shift)');
    await page.keyboard.up('w');
    // One-shot cleared on pause: W, no step, Esc (paused), Esc (playing), advance(15).
    await page.keyboard.press('w');
    await page.keyboard.press('Escape');
    await waitPhase(page, 'paused', 3000);
    await page.keyboard.press('Escape');
    await waitPhase(page, 'playing', 3000);
    s = await advanceAndCompare(page, s, 15, null, null, 'W before pause (one-shot must be cleared)');
    assert.equal(s.ships[0].gear, 2, 'gear after W, Esc, Esc, advance(15)');
    // Arrow keys: ArrowDown / ArrowUp are the same as S / W.
    await page.keyboard.press('ArrowDown');
    s = await advanceAndCompare(page, s, 15, inp({ gear: -1 }), null, 'ArrowDown');
    await page.keyboard.press('ArrowUp');
    s = await advanceAndCompare(page, s, 15, inp({ gear: 1 }), null, 'ArrowUp');
    assert.deepEqual(errors, []);
  } finally {
    await closeAll(context);
  }
});

test('B1 GT13 rudder: hold D, advance(30) turns clockwise (heading increases); after release advance(30) does not turn; ArrowLeft turns the other way', async () => {
  const { page, context } = await frozen();
  try {
    let s = await getState(page);
    const h0 = s.ships[0].heading;
    await page.keyboard.down('d');
    s = await advanceAndCompare(page, s, 30, inp({ rudder: 1 }), inp({ rudder: 1 }), 'D held');
    assert.ok(E.SHIP_SPECS.DD.turnRate > 0 && s.ships[0].heading > h0, `heading ${h0} -> ${s.ships[0].heading}`);
    await page.keyboard.up('d');
    const h1 = s.ships[0].heading;
    s = await advanceAndCompare(page, s, 30, null, null, 'D released');
    assert.equal(s.ships[0].heading, h1, 'heading changed after release');
    await page.keyboard.down('ArrowLeft');
    s = await advanceAndCompare(page, s, 10, inp({ rudder: -1 }), inp({ rudder: -1 }), 'ArrowLeft held');
    await page.keyboard.up('ArrowLeft');
  } finally {
    await closeAll(context);
  }
});

// v26 (C plan v3.9 C2.1 / C2.5): E is the hidden alternate of U; a quick E press is a tap, which aims the torpedoes at
// autoTarget's torpedo lead point (specialAt; null = bow when there is no target).
test('B1 GT13 Space -> fire event (fireForward), E -> torpedo event (DD special, tap: specialAt = torpedo lead point or bow); each consumed by one step', async () => {
  const { page, context } = await frozen();
  try {
    let s = await getState(page);
    await page.keyboard.press(' ');
    s = await advanceAndCompare(page, s, 1, inp({ fireForward: true }), null, 'Space');
    assert.ok(s.events.some((e) => e.type === 'fire' && e.sourceId === 0), `events after Space: ${JSON.stringify(s.events)}`);
    await page.keyboard.press('e');
    s = await advanceAndCompare(page, s, 1, inp({ special: true, specialAt: torpedoTapAt(s) }), null, 'E');
    assert.ok(s.events.some((e) => e.type === 'torpedo' && e.sourceId === 0), `events after E: ${JSON.stringify(s.events)}`);
    s = await advanceAndCompare(page, s, 1, null, null, 'next frame (nothing pending)');
  } finally {
    await closeAll(context);
  }
});

test('B1 GT13 hold D, the root loses focus, advance(30): no turn (held input cleared)', async () => {
  const { page, context } = await frozen();
  try {
    await page.keyboard.down('d');
    let s = await getState(page);
    s = await advanceAndCompare(page, s, 5, inp({ rudder: 1 }), inp({ rudder: 1 }), 'D held');
    await page.evaluate(() => window.__gh.root().blur());
    assert.equal(await page.evaluate(() => window.__gh.root().contains(document.activeElement)), false, 'focus still inside the root');
    s = await advanceAndCompare(page, s, 30, null, null, 'after blur');
    await page.keyboard.up('d');
  } finally {
    await closeAll(context);
  }
});

test('B1 GT13 Esc -> paused, advance does nothing, Esc -> playing; P does the same; [data-pause] has Resume and Back to menu', async () => {
  const { page, context } = await frozen();
  try {
    const s0 = await getState(page);
    for (const key of ['Escape', 'p']) {
      await page.keyboard.press(key);
      await waitPhase(page, 'paused', 3000);
      const pause = await page.evaluate(() => {
        const p = document.querySelector('[data-pause]');
        return { visible: window.__gh.visible(p), resume: !!(p && p.querySelector('button[data-action="resume"]')), quit: !!(p && p.querySelector('button[data-action="quit"]')) };
      });
      assert.deepEqual(pause, { visible: true, resume: true, quit: true }, `[data-pause] after ${key}`);
      await naval(page, 'advance', 10);
      assert.deepEqual(await getState(page), s0, `advance changed the state while paused (${key})`);
      await page.keyboard.press(key);
      await waitPhase(page, 'playing', 3000);
    }
    assert.equal(await page.evaluate(() => window.__gh.visible(document.querySelector('[data-pause]'))), false, '[data-pause] still visible while playing');
  } finally {
    await closeAll(context);
  }
});

test('B1 GT13 pause layer: Space on the focused Resume button activates it (not intercepted); Back to menu returns to the menu', async () => {
  const { page, context } = await frozen();
  try {
    await page.keyboard.press('Escape');
    await waitPhase(page, 'paused', 3000);
    await page.locator('[data-pause] button[data-action="resume"]').focus();
    await page.keyboard.press(' ');
    await waitPhase(page, 'playing', 3000);
    await rootFocus(page);
    await page.keyboard.press('Escape');
    await waitPhase(page, 'paused', 3000);
    await page.locator('[data-pause] button[data-action="quit"]').click();
    await waitPhase(page, 'menu', 3000);
  } finally {
    await closeAll(context);
  }
});

test('B1 GT13 R restarts the same ship: from the end layer and from the pause layer (new match, result null, player DD)', async () => {
  const { page, context } = await frozen();
  try {
    await naval(page, 'advance', 100);
    await naval(page, 'forceResult', 'red');
    await waitPhase(page, 'over', 3000);
    await rootFocus(page);
    await page.keyboard.press('r');
    await waitPhase(page, 'playing', 3000);
    let s = await getState(page);
    assert.equal(s.result, null, 'result after R on the end layer');
    assert.ok(s.tick < 100, `tick ${s.tick}: not a new match`);
    assert.deepEqual([s.ships[0].cls, s.ships[0].isPlayer], ['DD', true], 'player ship after R');
    await naval(page, 'freeze');
    await naval(page, 'advance', 100);
    await rootFocus(page);
    await page.keyboard.press('Escape');
    await waitPhase(page, 'paused', 3000);
    await rootFocus(page);
    await page.keyboard.press('r');
    await waitPhase(page, 'playing', 3000);
    s = await getState(page);
    assert.ok(s.tick < 100 && s.result === null, `R while paused: tick ${s.tick}, result ${JSON.stringify(s.result)}`);
    assert.deepEqual([s.ships[0].cls, s.ships[0].isPlayer], ['DD', true]);
  } finally {
    await closeAll(context);
  }
});

// v26 (C plan v3.9 C2.1): j and u join the game keys.
const GAME_KEYS = [' ', 'w', 'a', 's', 'd', 'e', 'j', 'u', 'p', 'r', 'Escape', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
const RECORD_KEYDOWNS = `
  window.__kd = [];
  window.addEventListener('keydown', (e) => { window.__kd.push(e); });
`;

test('B1 GT13 focus outside the root: game keys are not prevented (defaultPrevented false) and do nothing (advance(1) equals a step without input)', async () => {
  const { page, context } = await frozen();
  try {
    await page.evaluate(RECORD_KEYDOWNS);
    await page.evaluate(() => {
      const d = document.createElement('div');
      d.id = 'gt13-outside-probe';
      d.tabIndex = 0;
      d.textContent = 'probe';
      document.body.appendChild(d);
      d.focus();
    });
    const s0 = await getState(page);
    for (const k of GAME_KEYS) await page.keyboard.press(k);
    const kd = await page.evaluate(() => window.__kd.map((e) => [e.key, e.defaultPrevented]));
    assert.equal(kd.length, GAME_KEYS.length, `recorded keydowns: ${JSON.stringify(kd)}`);
    assert.deepEqual(kd.filter((x) => x[1]), [], 'keydowns prevented while focus is outside the root');
    assert.equal(await phase(page), 'playing');
    await naval(page, 'advance', 1);
    assertStateNear(await getState(page), expectAfter(s0, 1, null), 'keys pressed outside the root changed the game');
  } finally {
    await closeAll(context);
  }
});

test('B1 D11 root focused: game keys (Space, arrows, W/A/S/D, E, and v26 J/U) are prevented', async () => {
  const { page, context } = await frozen();
  try {
    await page.evaluate(RECORD_KEYDOWNS);
    const keys = [' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'w', 'a', 's', 'd', 'e', 'j', 'u']; // v26: j, u (C2.1)
    for (const k of keys) await page.keyboard.press(k);
    const kd = await page.evaluate(() => window.__kd.map((e) => [e.key, e.defaultPrevented]));
    assert.deepEqual(kd.filter((x) => !x[1]), [], `not prevented with the root focused: ${JSON.stringify(kd)}`);
  } finally {
    await closeAll(context);
  }
});

test('B1 GT13 Tab moves focus out of the root (to an element after it)', async () => {
  const { page, context } = await frozen();
  try {
    await page.evaluate(() => {
      const b = document.createElement('button');
      b.id = 'gt13-after-probe';
      b.textContent = 'after';
      document.body.appendChild(b);
    });
    await rootFocus(page);
    let out = false;
    for (let i = 0; i < 60 && !out; i++) {
      await page.keyboard.press(TAB_KEY);
      out = await page.evaluate(() => document.activeElement && document.activeElement.id === 'gt13-after-probe');
    }
    assert.ok(out, 'Tab never reached the element after the game (focus trapped?)');
  } finally {
    await closeAll(context);
  }
});

test('B1 GT13 / D10 visibilitychange to hidden -> paused; window blur -> paused', async () => {
  const { page, context } = await frozen();
  try {
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitPhase(page, 'paused', 3000);
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await sleep(200);
    assert.equal(await phase(page), 'paused', 'visible again must not resume by itself (Resume is needed)');
    await page.locator('[data-pause] button[data-action="resume"]').click();
    await waitPhase(page, 'playing', 3000);
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await waitPhase(page, 'paused', 3000);
  } finally {
    await closeAll(context);
  }
});

test('B1 D11 clicking the canvas focuses the game and fires at that point (fire event on the next step)', async () => {
  const { page, context } = await frozen();
  try {
    await page.evaluate(() => {
      const d = document.createElement('div');
      d.id = 'gt13-outside-probe';
      d.tabIndex = 0;
      document.body.appendChild(d);
      d.focus();
    });
    const box = await page.evaluate(() => window.__gh.rect(document.querySelector('canvas[data-naval-canvas]')));
    // A point on the canvas that is not covered by HUD or hints.
    const pt = await page.evaluate((b) => {
      const c = document.querySelector('canvas[data-naval-canvas]');
      for (const fy of [0.5, 0.6, 0.4, 0.7, 0.3]) for (const fx of [0.5, 0.4, 0.6, 0.3, 0.7]) {
        const x = b.left + b.width * fx;
        const y = b.top + b.height * fy;
        if (document.elementFromPoint(x, y) === c) return { x, y };
      }
      return null;
    }, box);
    assert.ok(pt, 'no uncovered point on the canvas');
    await page.mouse.click(pt.x, pt.y);
    const focused = await page.evaluate(() => { const r = window.__gh.root(); const a = document.activeElement; return a === r || a === r.querySelector('canvas[data-naval-canvas]'); });
    assert.ok(focused, 'clicking the canvas must focus the root (or the canvas)');
    await naval(page, 'advance', 1);
    const s = await getState(page);
    assert.ok(s.events.some((e) => e.type === 'fire' && e.sourceId === 0), `events: ${JSON.stringify(s.events)}`);
  } finally {
    await closeAll(context);
  }
});

test('B1 2.4 debug API: getState is a deep copy; setInput overrides until null; freeze keeps data-phase; unfreeze advances data-tick', async () => {
  const { page, context } = await frozen();
  try {
    const s0 = await getState(page);
    await page.evaluate(() => { const s = window.__naval.getState(); s.tick = 99999; s.ships[0].x = -5; s.ships.pop(); });
    assert.deepEqual(await getState(page), s0, 'changing the getState() copy changed the game');
    const held = { gear: 0, rudder: 1, fireAt: null, fireForward: false, special: false };
    await naval(page, 'setInput', held);
    await naval(page, 'advance', 10);
    let s = await getState(page);
    assertStateNear(s, expectAfter(s0, 10, held, held), 'setInput: every frame uses the given input');
    await naval(page, 'setInput', null);
    await naval(page, 'advance', 5);
    assertStateNear(await getState(page), expectAfter(s, 5, null), 'setInput(null): back to (empty) keyboard input');
    s = await getState(page);
    assert.equal(await page.evaluate(() => Number(window.__gh.root().getAttribute('data-tick'))), s.tick, 'data-tick after advance');
    await sleep(300);
    assert.equal((await getState(page)).tick, s.tick, 'frozen game advanced by itself');
    assert.equal(await phase(page), 'playing', 'freeze must keep data-phase');
    await naval(page, 'unfreeze');
    const moved = await pollUntil(page, (t) => Number(window.__gh.root().getAttribute('data-tick')) >= t + 30, s.tick, { timeout: 3000 });
    assert.ok(moved, 'data-tick did not advance by 30 within 3 s after unfreeze');
  } finally {
    await closeAll(context);
  }
});

test('B1 2.4 forceResult only while playing: ignored while paused; first call wins; ignored on the end layer', async () => {
  await timeGroup('b1 forceResult', async () => {
    const { page, context } = await frozen();
    try {
      await page.keyboard.press('Escape');
      await waitPhase(page, 'paused', 3000);
      await naval(page, 'forceResult', 'green');
      assert.equal((await getState(page)).result, null, 'forceResult while paused must do nothing');
      assert.equal(await phase(page), 'paused');
      await page.keyboard.press('Escape');
      await waitPhase(page, 'playing', 3000);
      await naval(page, 'forceResult', 'red');
      await naval(page, 'forceResult', 'green');
      await waitPhase(page, 'over', 3000);
      const s = await getState(page);
      assert.deepEqual(s.result, { winner: 'red', reason: 'forced' });
      assert.equal(await page.evaluate(() => document.querySelector('[data-over]').getAttribute('data-result')), 'loss');
      await naval(page, 'advance', 30);
      assert.deepEqual(await getState(page), s, 'advance after the end changed the state');
    } finally {
      await closeAll(context);
    }
  });
});
