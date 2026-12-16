// Stage C2, plan C v3.9 C2.5 (DD torpedo aim: tap / hold, fan, desktop U / E / right button, touch special key,
// atomicity) with the C2.0 clean-up rows for Esc. ASCII-only.
// Fan item torpedoFan: centred on the own ship (0.5 px), r = DD_TORPEDO.range in CSS px (0.5 px), end - start =
// 2 x spacingDegrees + 4 deg (1e-6), centre halfway (1e-6). Fan direction: keyboard mode -> bearing to the
// autoTarget torpedo lead point (aimPoint with DD_TORPEDO.speed), bow without a target (2e-3 rad: the page may work
// in screen space); mouse mode -> bearing ship -> pointer (1 px over the distance); touch key -> centre -> finger.
// Release fires one volley on the next frame (replay with specialAt; tolerance as for the direction). A tap
// (< 200 ms; touch: never 12 px from the touch-down point) fires at the autoTarget torpedo lead point (1e-6) or the
// bow, and never shows a fan. Hold thresholds are tested at 90 ms (tap) and 320 ms (hold) of wall time.
// Touch key cases use synthetic pointer events (both engines, see helpers/c2.mjs); a CDP real-touch tap and drag
// run on Chromium only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDebug, closeAll, naval, getState, rootFocus, waitPhase, sleep, E, touchScreen, CDP_SKIP } from './helpers/browser.mjs';
import { centreOf } from './helpers/touch.mjs';
import {
  drawLog, redraw, advanceDraw, currentDraw, items, canvasBox, toLocal, clientToWorld, dist, angleOff, wrap, torpedoTapAt,
  makeSeen, parkReds, installC2, installSyn, syn, torpedoProblems, shellProblems, input, torpedoEvents, fireEvents, radarEvents, FAN_WIDTH,
} from './helpers/c2.mjs';

const EXACT = 1e-6;
const SCREEN = 2e-3;
const FAN_R = E.DD_TORPEDO.range;

async function frozen(ship = 'DD', opts = {}) {
  const o = await openDebug({ seed: 5, ship, difficulty: 'recruit' }, opts);
  await naval(o.page, 'freeze');
  if (!opts.touch) await rootFocus(o.page);
  await installC2(o.page);
  return o;
}
function fanProblems(d, s, box, wantAngle, tol, label) {
  const f = items(d, 'torpedoFan');
  if (f.length !== 1) return [`${label}: ${f.length} torpedoFan items, expected 1`];
  const out = [];
  const F = f[0];
  const S = toLocal(box, s.ships[0]);
  if (dist(F, S) > 0.5) out.push(`${label}: fan at (${F.x.toFixed(2)}, ${F.y.toFixed(2)}), ship at (${S.x.toFixed(2)}, ${S.y.toFixed(2)})`);
  if (Math.abs(F.r - FAN_R * box.ux) > 0.5) out.push(`${label}: fan r ${F.r.toFixed(2)}, expected ${(FAN_R * box.ux).toFixed(2)}`);
  if (Math.abs(F.end - F.start - FAN_WIDTH) > 1e-6) out.push(`${label}: fan width ${(F.end - F.start).toFixed(6)}, expected ${FAN_WIDTH.toFixed(6)}`);
  if (angleOff(F.center, F.start + (F.end - F.start) / 2) > 1e-6) out.push(`${label}: centre ${F.center} not halfway between start and end`);
  if (wantAngle !== null && angleOff(F.center, wantAngle) > tol) out.push(`${label}: fan centre ${F.center.toFixed(5)}, expected ${wantAngle.toFixed(5)}`);
  return out;
}
const far = (s, angle) => ({ x: s.ships[0].x + Math.cos(angle) * 300, y: s.ships[0].y + Math.sin(angle) * 300 });
const bearing = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
// v26.3: while waiting, every 10 ticks the red ships are parked again (parkReds) and the player is put back where it
// was when the wait began, so the wait does not depend on the player surviving (the engine skips cooldowns of sunk
// ships; C1 lowered hp). Fails with a setup message if the player is sunk anyway.
async function cooldownOut(page) {
  const p0 = (await getState(page)).ships[0];
  for (let i = 0; i < 100; i++) {
    const s = await getState(page);
    if (!s.ships[0].alive) throw new Error(`setup: the player was sunk while waiting for the special cooldown (tick ${s.tick})`);
    if (s.ships[0].specialCd === 0) return s;
    await parkReds(page);
    await naval(page, 'placeShip', 0, p0.x, p0.y);
    await naval(page, 'advance', 10);
  }
  throw new Error('setup: special cooldown never finished');
}
async function enemyAhead(page, ahead = 300) {
  const s0 = await getState(page);
  const red = s0.ships.find((q) => q.team === 'red' && q.alive);
  await parkReds(page, [red.id]);
  await makeSeen(page, red.id);
  const s1 = await getState(page);
  const p = s1.ships[0];
  await naval(page, 'placeShip', red.id, p.x + Math.cos(p.heading + 0.3) * ahead, p.y + Math.sin(p.heading + 0.3) * ahead);
  const s = await getState(page);
  if (E.autoTarget(s, 0) !== red.id) throw new Error(`setup: autoTarget ${E.autoTarget(s, 0)}, expected ${red.id}`);
  return { s, id: red.id };
}

for (const target of [false, true]) {
  test(`C2.5 [1280x800 mouse, DD, keyboard mode${target ? ', target ahead' : ', no target'}] U held 320 ms shows the fan aimed at ${target ? 'the autoTarget torpedo lead point' : 'the bow'}; the release fires one volley that way; a 90 ms tap shows no fan and fires the same way`, async () => {
    const { page, context } = await frozen('DD');
    try {
      const box = await canvasBox(page);
      if (!target) await parkReds(page);
      let s = target ? (await enemyAhead(page)).s : await getState(page);
      const at = target ? torpedoTapAt(s) : null;
      // Tap.
      await page.keyboard.down('u');
      await sleep(90);
      await page.keyboard.up('u');
      let d = (await currentDraw(page)).d;
      assert.deepEqual(items(d, 'torpedoFan'), [], 'a tap drew a fan');
      await naval(page, 'advance', 1);
      let after = await getState(page);
      assert.deepEqual(torpedoProblems(s, after, input({ special: true, specialAt: at }), EXACT, 'tap'), []);
      assert.deepEqual(items((await currentDraw(page)).d, 'torpedoFan'), [], 'fan after the tap');
      // Hold (enemies parked during the cooldown so that the player is not sunk).
      await parkReds(page);
      s = await cooldownOut(page);
      if (target) s = (await enemyAhead(page)).s;
      const want2 = target ? bearing(s.ships[0], torpedoTapAt(s)) : s.ships[0].heading;
      const d0 = await drawLog(page);
      await page.keyboard.down('u');
      await sleep(320);
      d = await drawLog(page);
      assert.ok(d && d.drawId !== d0.drawId, 'the start of the hold aim did not redraw (plan section 4)');
      const p = fanProblems(d, s, box, want2, SCREEN, 'U held 320 ms');
      d = await redraw(page, () => page.keyboard.up('u'), 'the U release');
      if (items(d, 'torpedoFan').length) p.push('fan still drawn after the release');
      await naval(page, 'advance', 1);
      after = await getState(page);
      p.push(...torpedoProblems(s, after, input({ special: true, specialAt: far(s, want2) }), SCREEN, 'hold release'));
      await naval(page, 'advance', 1);
      if (torpedoEvents(await getState(page))) p.push('a second volley on the frame after the release');
      assert.deepEqual(p, []);
    } finally {
      await closeAll(context);
    }
  });
}

test('C2.5 [1280x800 mouse, DD, mouse mode] U held: the fan follows the pointer, the reticle is in torpedo mode; release fires toward the pointer; the reticle is back in gun mode', async () => {
  const { page, context } = await frozen('DD');
  try {
    const box = await canvasBox(page);
    await parkReds(page);
    await naval(page, 'placeShip', 0, 800, 450);
    const s = await getState(page);
    const pts = [{ x: Math.round(box.left + box.width * 0.7), y: Math.round(box.top + box.height * 0.3) }, { x: Math.round(box.left + box.width * 0.3), y: Math.round(box.top + box.height * 0.65) }];
    await redraw(page, () => page.mouse.move(pts[0].x, pts[0].y), 'mouse move');
    await page.keyboard.down('u');
    await sleep(320);
    const p = [];
    for (const c of pts) {
      const d = await redraw(page, () => page.mouse.move(c.x, c.y + 1).then(() => page.mouse.move(c.x, c.y)), 'mouse move while aiming');
      const w = clientToWorld(box, c);
      p.push(...fanProblems(d, s, box, bearing(s.ships[0], w), Math.atan2(1, dist(c, { x: box.left + s.ships[0].x * box.ux, y: box.top + s.ships[0].y * box.uy })), `pointer at ${c.x}, ${c.y}`));
      const rt = items(d, 'reticle');
      if (rt.length !== 1 || rt[0].mode !== 'torpedo') p.push(`reticle while aiming: ${JSON.stringify(rt)}`);
    }
    const d = await redraw(page, () => page.keyboard.up('u'), 'the U release');
    const rt = items(d, 'reticle');
    if (rt.length !== 1 || rt[0].mode !== 'gun') p.push(`reticle after the release: ${JSON.stringify(rt)}`);
    await naval(page, 'advance', 1);
    const last = clientToWorld(box, pts[1]);
    p.push(...torpedoProblems(s, await getState(page), input({ special: true, specialAt: last }), Math.atan2(1, dist(s.ships[0], last) * box.ux), 'release toward the pointer'));
    assert.deepEqual(p, []);
  } finally {
    await closeAll(context);
  }
});

test('C2.5 / C2.0 [1280x800 mouse, DD] Esc while U is held: paused, the aim is cancelled (no fan after Continue), no torpedo and no cooldown used; the U keyup after Continue fires nothing', async () => {
  const { page, context } = await frozen('DD');
  try {
    await page.keyboard.down('u');
    await sleep(320);
    let { d } = await currentDraw(page);
    assert.equal(items(d, 'torpedoFan').length, 1, 'setup: fan while U is held');
    await page.keyboard.press('Escape');
    await waitPhase(page, 'paused', 3000);
    await page.locator('[data-pause] button[data-action="resume"]').click();
    await waitPhase(page, 'playing', 3000);
    await rootFocus(page);
    let s;
    ({ s, d } = await advanceDraw(page, 1));
    assert.deepEqual(items(d, 'torpedoFan'), [], 'fan after Continue');
    await page.keyboard.up('u');
    await naval(page, 'advance', 2);
    s = await getState(page);
    assert.equal(s.ships[0].specialCd, 0, 'cooldown used');
    assert.equal(s.torpedoes.filter((t) => t.sourceId === 0).length, 0, 'torpedoes fired');
  } finally {
    await closeAll(context);
  }
});

test('C2.5 [1280x800 mouse, DD] pressing U, E or the right button while cooling: no fan, no torpedo, and nothing fires when the cooldown ends', async () => {
  const { page, context } = await frozen('DD');
  try {
    await page.keyboard.press('u');
    await naval(page, 'advance', 1);
    let s = await getState(page);
    assert.ok(s.ships[0].specialCd > 0, 'a U tap on a ready DD did not fire (C2.1 / C2.5)');
    const box = await canvasBox(page);
    const c = { x: Math.round(box.left + box.width * 0.5), y: Math.round(box.top + box.height * 0.3) };
    await page.mouse.move(c.x, c.y);
    for (const k of ['u', 'e']) {
      await page.keyboard.down(k);
      await sleep(260);
      const { d } = await currentDraw(page);
      assert.deepEqual(items(d, 'torpedoFan'), [], `fan while cooling (${k} held)`);
      await page.keyboard.up(k);
    }
    await page.mouse.down({ button: 'right' });
    await sleep(260);
    assert.deepEqual(items((await currentDraw(page)).d, 'torpedoFan'), [], 'fan while cooling (right button held)');
    await page.mouse.up({ button: 'right' });
    let n = 0;
    for (let i = 0; i < 60; i++) {
      await naval(page, 'advance', 10);
      s = await getState(page);
      n += torpedoEvents(s);
    }
    assert.equal(n, 0, 'torpedo volleys after the cooldown (a press while cooling must not be stored)');
  } finally {
    await closeAll(context);
  }
});

test('C2.5 atomicity [1280x800 mouse, DD, frozen, advance(1) per frame] U held + J -> guns on that frame, no torpedo; U release -> exactly one volley on the next frame; a duplicated keyup adds nothing; Space and a left click while U is held also fire the guns only', async () => {
  const { page, context } = await frozen('DD');
  try {
    await parkReds(page);
    const box = await canvasBox(page);
    let s = await getState(page);
    await page.keyboard.down('u');
    await sleep(260);
    await page.keyboard.press('j');
    await naval(page, 'advance', 1);
    let after = await getState(page);
    const p = [];
    if (fireEvents(after) !== 1 || torpedoEvents(after) !== 0) p.push(`frame with U held + J: fire ${fireEvents(after)}, torpedo ${torpedoEvents(after)}`);
    s = after;
    await page.keyboard.up('u');
    await page.evaluate(() => window.__gh.root().dispatchEvent(new KeyboardEvent('keyup', { key: 'u', code: 'KeyU', bubbles: true, cancelable: true })));
    await naval(page, 'advance', 1);
    after = await getState(page);
    if (torpedoEvents(after) !== 1) p.push(`frame after the U release: ${torpedoEvents(after)} volleys`);
    p.push(...torpedoProblems(s, after, input({ special: true, specialAt: far(s, s.ships[0].heading) }), SCREEN, 'U release (keyboard mode, no target)'));
    await naval(page, 'advance', 1);
    if (torpedoEvents(await getState(page))) p.push('a second volley one frame later');
    // Space and a left click while U is held (cooling now: the U hold itself is ignored).
    s = await cooldownOut(page);
    for (let i = 0; i < 80 && s.ships[0].reload > 0; i++) { await naval(page, 'advance', 1); s = await getState(page); }
    await page.keyboard.down('u');
    await sleep(260);
    await page.keyboard.press(' ');
    await naval(page, 'advance', 1);
    after = await getState(page);
    if (fireEvents(after) !== 1 || torpedoEvents(after) !== 0) p.push(`U held + Space: fire ${fireEvents(after)}, torpedo ${torpedoEvents(after)}`);
    for (let i = 0; i < 80 && after.ships[0].reload > 0; i++) { await naval(page, 'advance', 1); after = await getState(page); }
    s = after;
    const c = { x: Math.round(box.left + box.width * 0.5), y: Math.round(box.top + box.height * 0.3) };
    await page.mouse.click(c.x, c.y);
    await naval(page, 'advance', 1);
    after = await getState(page);
    p.push(...shellProblems(s, after, input({ fireAt: clientToWorld(box, c) }), Math.atan2(0.5, 200), 'left click while U is held'));
    if (torpedoEvents(after)) p.push('left click while U held fired torpedoes');
    s = after;
    await page.keyboard.up('u');
    await naval(page, 'advance', 1);
    after = await getState(page);
    if (torpedoEvents(after) !== 1) p.push(`U release after Space and click: ${torpedoEvents(after)} volleys`);
    assert.deepEqual(p, []);
  } finally {
    await closeAll(context);
  }
});

for (const first of ['u', 'right']) {
  test(`C2.5 [1280x800 mouse, DD] U and the right button interleaved, ${first === 'u' ? 'U' : 'right'} first: only the first one counts (its release fires one volley; the other's press and release are ignored)`, async () => {
    const { page, context } = await frozen('DD');
    try {
      await parkReds(page);
      const box = await canvasBox(page);
      const c = { x: Math.round(box.left + box.width * 0.62), y: Math.round(box.top + box.height * 0.3) };
      await page.mouse.move(c.x, c.y);
      const s = await getState(page);
      const down = { u: () => page.keyboard.down('u'), right: () => page.mouse.down({ button: 'right' }) };
      const up = { u: () => page.keyboard.up('u'), right: () => page.mouse.up({ button: 'right' }) };
      const second = first === 'u' ? 'right' : 'u';
      await down[first]();
      await sleep(260);
      await down[second]();
      await sleep(60);
      await up[first]();
      await naval(page, 'advance', 1);
      let after = await getState(page);
      const p = [];
      if (torpedoEvents(after) !== 1) p.push(`after the first key's release: ${torpedoEvents(after)} volleys`);
      p.push(...torpedoProblems(s, after, input({ special: true, specialAt: clientToWorld(box, c) }), Math.atan2(1, 150), 'first key release (mouse mode: toward the pointer)'));
      await up[second]();
      await naval(page, 'advance', 1);
      after = await getState(page);
      if (torpedoEvents(after)) p.push('the second key fired');
      assert.deepEqual(p, []);
    } finally {
      await closeAll(context);
    }
  });
}

test('C2.5 [1280x800 mouse, DD] right button: pressed on the canvas and released outside the game it still fires (pointer capture); contextmenu is prevented on the canvas while playing and not in the menu', async () => {
  const { page, context } = await frozen('DD');
  try {
    await parkReds(page);
    const box = await canvasBox(page);
    await page.evaluate(() => { window.__cm = []; window.addEventListener('contextmenu', (e) => window.__cm.push([e.target === document.querySelector('canvas[data-naval-canvas]'), window.__gh.root().contains(e.target), e.defaultPrevented])); });
    const c = { x: Math.round(box.left + box.width * 0.62), y: Math.round(box.top + box.height * 0.3) };
    await page.mouse.move(c.x, c.y);
    const s = await getState(page);
    await page.mouse.down({ button: 'right' });
    await sleep(260);
    await page.mouse.move(c.x, c.y + 20);
    await page.mouse.move(4, 4, { steps: 4 });
    await page.mouse.up({ button: 'right' });
    await naval(page, 'advance', 1);
    const after = await getState(page);
    assert.equal(torpedoEvents(after), 1, 'release outside the game: no volley (pointer capture missing?)');
    const cm = await page.evaluate(() => window.__cm);
    const onCanvas = cm.filter((x) => x[0]);
    assert.ok(onCanvas.length >= 1 && onCanvas.every((x) => x[2] === true), `contextmenu on the canvas while playing must be prevented: ${JSON.stringify(cm)}`);
    await rootFocus(page);
    await page.keyboard.press('Escape');
    await waitPhase(page, 'paused', 3000);
    await page.locator('[data-pause] button[data-action="quit"]').click();
    await waitPhase(page, 'menu', 3000);
    await page.evaluate(() => { window.__cm = []; });
    const m = await page.evaluate(() => { const r = window.__gh.root().querySelector('h2').getBoundingClientRect(); return { x: r.left + 5, y: r.top + r.height / 2 }; });
    await page.mouse.click(m.x, m.y, { button: 'right' });
    const cm2 = await page.evaluate(() => window.__cm);
    assert.ok(cm2.length >= 1 && cm2.every((x) => x[2] === false), `contextmenu in the menu must not be prevented: ${JSON.stringify(cm2)}`);
    assert.ok(s.tick >= 0);
  } finally {
    await closeAll(context);
  }
});

// ---------- touch special key ----------
async function touchKeys(page) {
  const sp = await centreOf(page, 'button[data-touch-special]');
  if (!sp) throw new Error('setup: button[data-touch-special] missing');
  return sp;
}
const R0 = (v) => Math.round(v);

test('C2.5 [812x375 touch, DD, synthetic pointers] special key: press shows the fan at once; tap fires at the torpedo lead point / bow; drag beyond 12 px aims by centre -> finger and the release fires that way; drag out and back inside 12 px cancels (no torpedo, no cooldown); an off-centre short press fires centre -> finger; a press while cooling does nothing and is not stored', async () => {
  const { page, context } = await frozen('DD', { size: { width: 812, height: 375 }, touch: true });
  try {
    await installSyn(page);
    const box = await canvasBox(page);
    await parkReds(page);
    await naval(page, 'placeShip', 0, 700, 300);
    const sp = await touchKeys(page);
    const p = [];
    // Press: fan at once (no wait), then a quick release = tap along the bow.
    let s = await getState(page);
    let d = await redraw(page, () => syn(page, 'down', 51, R0(sp.x), R0(sp.y)), 'special key press');
    p.push(...fanProblems(d, s, box, null, SCREEN, 'just pressed'));
    await syn(page, 'up', 51, R0(sp.x), R0(sp.y));
    await naval(page, 'advance', 1);
    p.push(...torpedoProblems(s, await getState(page), input({ special: true, specialAt: null }), EXACT, 'tap (no target)'));
    // Drag 40 px toward -60 deg and release there.
    s = await cooldownOut(page);
    const ang = -Math.PI / 3;
    await syn(page, 'down', 52, R0(sp.x), R0(sp.y));
    for (let k = 1; k <= 4; k++) await syn(page, 'move', 52, R0(sp.x + Math.cos(ang) * 10 * k), R0(sp.y + Math.sin(ang) * 10 * k));
    const end = { x: R0(sp.x + Math.cos(ang) * 40), y: R0(sp.y + Math.sin(ang) * 40) };
    d = await redraw(page, () => syn(page, 'move', 52, end.x, end.y + 1).then(() => syn(page, 'move', 52, end.x, end.y)), 'drag move');
    const dragAng = Math.atan2(end.y - sp.y, end.x - sp.x);
    p.push(...fanProblems(d, s, box, dragAng, Math.atan2(1, 40), 'dragged 40 px'));
    await syn(page, 'up', 52, end.x, end.y);
    await naval(page, 'advance', 1);
    p.push(...torpedoProblems(s, await getState(page), input({ special: true, specialAt: far(s, dragAng) }), Math.atan2(1, 40), 'drag release'));
    // Out and back inside 12 px: cancel.
    s = await cooldownOut(page);
    await syn(page, 'down', 53, R0(sp.x), R0(sp.y));
    await syn(page, 'move', 53, R0(sp.x + 30), R0(sp.y));
    await syn(page, 'move', 53, R0(sp.x + 4), R0(sp.y));
    await syn(page, 'up', 53, R0(sp.x + 4), R0(sp.y));
    for (let i = 0; i < 2; i++) {
      await naval(page, 'advance', 1);
      const after = await getState(page);
      if (torpedoEvents(after) || after.ships[0].specialCd !== 0) p.push(`back inside 12 px: fired (frame ${i + 1}, specialCd ${after.ships[0].specialCd})`);
    }
    // Off-centre short press: down 18 px below-left of the centre, no move, release.
    s = await getState(page);
    const off = { x: R0(sp.x - 13), y: R0(sp.y + 13) };
    await syn(page, 'down', 54, off.x, off.y);
    await syn(page, 'up', 54, off.x, off.y);
    await naval(page, 'advance', 1);
    const offAng = Math.atan2(off.y - sp.y, off.x - sp.x);
    p.push(...torpedoProblems(s, await getState(page), input({ special: true, specialAt: far(s, offAng) }), Math.atan2(1, 18), 'off-centre short press'));
    // While cooling: no fan, nothing stored.
    await syn(page, 'down', 55, R0(sp.x), R0(sp.y));
    await sleep(100);
    d = (await currentDraw(page)).d;
    if (items(d, 'torpedoFan').length) p.push('fan while cooling');
    await syn(page, 'up', 55, R0(sp.x), R0(sp.y));
    let n = 0;
    for (let i = 0; i < 60; i++) { await naval(page, 'advance', 10); n += torpedoEvents(await getState(page)); }
    if (n) p.push(`${n} volleys after a press while cooling`);
    assert.deepEqual(p, []);
  } finally {
    await closeAll(context);
  }
});

test('C2.5 [812x375 touch, DD, synthetic pointer] special key tap with a target ahead fires at the autoTarget torpedo lead point; [CA] a press fires the radar at once and draws no fan', async () => {
  let o = await frozen('DD', { size: { width: 812, height: 375 }, touch: true });
  try {
    await installSyn(o.page);
    const sp = await touchKeys(o.page);
    const { s } = await enemyAhead(o.page);
    await syn(o.page, 'down', 56, R0(sp.x), R0(sp.y));
    await syn(o.page, 'up', 56, R0(sp.x), R0(sp.y));
    await naval(o.page, 'advance', 1);
    assert.deepEqual(torpedoProblems(s, await getState(o.page), input({ special: true, specialAt: torpedoTapAt(s) }), EXACT, 'tap with a target'), []);
  } finally {
    await closeAll(o.context);
  }
  o = await frozen('CA', { size: { width: 812, height: 375 }, touch: true });
  try {
    await installSyn(o.page);
    const sp = await touchKeys(o.page);
    const s = await getState(o.page);
    const d0 = await drawLog(o.page);
    await syn(o.page, 'down', 57, R0(sp.x), R0(sp.y));
    await naval(o.page, 'advance', 1);
    const after = await getState(o.page);
    assert.equal(radarEvents(after, 0), 1, 'CA press: no radar on the next frame');
    assert.ok(after.tick === s.tick + 1);
    assert.deepEqual(items((await currentDraw(o.page)).d, 'torpedoFan'), [], 'CA: fan drawn');
    await syn(o.page, 'up', 57, R0(sp.x), R0(sp.y));
    await naval(o.page, 'advance', 1);
    assert.equal(radarEvents(await getState(o.page), 0), 0, 'CA release fired again');
    assert.ok(d0);
  } finally {
    await closeAll(o.context);
  }
});

test('C2.5 [812x375 touch, DD, CDP real touch] special key tap fires along the bow on the next frame; a 50 px drag shows the fan along the drag and fires that way on release', { skip: CDP_SKIP }, async () => {
  const { page, context } = await frozen('DD', { size: { width: 812, height: 375 }, touch: true });
  const touch = await touchScreen(context, page);
  try {
    const box = await canvasBox(page);
    await parkReds(page);
    await naval(page, 'placeShip', 0, 700, 300);
    const sp = await touchKeys(page);
    let s = await getState(page);
    await touch.tap({ x: sp.x, y: sp.y, id: 0 });
    await naval(page, 'advance', 1);
    assert.deepEqual(torpedoProblems(s, await getState(page), input({ special: true, specialAt: null }), EXACT, 'CDP tap'), []);
    s = await cooldownOut(page);
    const ang = -2.4;
    const end = { x: sp.x + Math.cos(ang) * 50, y: sp.y + Math.sin(ang) * 50 };
    await touch.drag({ x: sp.x, y: sp.y }, end, { steps: 6, hold: true });
    await sleep(120);
    const { d } = await currentDraw(page);
    assert.deepEqual(fanProblems(d, s, box, ang, Math.atan2(1, 50), 'CDP drag'), []);
    await touch.end();
    await naval(page, 'advance', 1);
    assert.deepEqual(torpedoProblems(s, await getState(page), input({ special: true, specialAt: far(s, ang) }), Math.atan2(1.5, 50), 'CDP drag release'), []);
  } finally {
    await touch.detach();
    await closeAll(context);
  }
});

// wrap is imported for callers that extend this file; keep the linter quiet.
void wrap;
