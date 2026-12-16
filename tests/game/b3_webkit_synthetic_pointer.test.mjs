// Stage B3, WebKit-only supplement (v13): joystick / fire key logic driven by SYNTHETIC pointer events, because
// WebKit has no CDP touch and Playwright's WebKit touchscreen only taps. Runs when NAVAL_BROWSER=webkit; on
// Chromium it is skipped unless NAVAL_SYNTHETIC_CONTROL=1 (control run: the same harness on the engine where the
// real-touch tests also run, to tell a harness problem from a WebKit problem). ASCII-only.
//
// How: page.evaluate creates PointerEvent objects (pointerType "touch", a fixed pointerId per finger, clientX/Y)
// and dispatches them on document.elementFromPoint(x, y) for pointerdown, and on the capturing element (else the
// element under the point) for pointermove / pointerup / pointercancel. Measured on this machine (WebKit 27.2 and
// Chrome 159): synthetic pointer events reach listeners with isTrusted false; element.setPointerCapture(id) throws
// NotFoundError for a synthetic pointerId; `new Touch(...)` is an illegal constructor in this WebKit build, so
// TouchEvent-based handlers cannot be driven at all. The harness therefore wraps setPointerCapture /
// hasPointerCapture / releasePointerCapture: the real call is tried first, a NotFoundError is replaced by a
// recorded capture; after pointerup / pointercancel the recorded capture is released and lostpointercapture is
// dispatched (the order browsers use).
//
// What this proves: in WebKit's JS and CSS engines, the pointer handlers of the joystick and fire key compute the
// gear thresholds (B plan 4.4), the knob offset cap 0.8R, tap vs aim (< 200 ms and < 12 px), the aim angle, the
// cancel zone and two pointers at once (4.6), and the 4.7 pressed opacity, from layout values WebKit computed
// (getBoundingClientRect, elementFromPoint).
// What it does NOT prove: anything about real touches. No trusted events (handlers that check isTrusted would
// reject them), no browser hit-testing of a finger (touch radius, slop), no touch-action, scrolling, zoom or
// gesture handling, no real pointer capture or implicit release, no pointer/touch/mouse/click event sequence the
// browser generates, no timing or coalescing of real input, nothing about iOS Safari (this is macOS WebKit with
// hasTouch, not iOS). It assumes the controls listen to pointer events (B plan 4.6: "tracked by its own
// pointerId", pointercancel / lostpointercapture); an implementation that uses touch events for the joystick
// (allowed by D12) fails these tests for that reason, which is not a WebKit fault.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { openDebug, closeAll, naval, getState, sizeName, replay, wrapAngle, sleep, IDLE, E, IS_WEBKIT } from './helpers/browser.mjs';
import { centreOf } from './helpers/touch.mjs';
import { tapAim } from './helpers/c2.mjs';

const RUN = IS_WEBKIT || process.env.NAVAL_SYNTHETIC_CONTROL === '1';
const SKIP = RUN ? false : 'WebKit-only synthetic pointer supplement (set NAVAL_SYNTHETIC_CONTROL=1 for a Chromium control run)';
const SIZES = [{ width: 812, height: 375 }, { width: 568, height: 320 }];
const STICK = '[data-touch-joystick]';
const FIRE = 'button[data-touch-fire]';
const TOL = (3 * Math.PI) / 180; // getAim angle checks
const EXACT = 1e-6; // v16 (gap h): shots along the bow
const fingerTol = (d) => Math.atan2(1, d); // v16: shots along a finger direction (WebKit rounds clientX/Y to integers)
const RANGE = E.SHIP_SPECS.DD.gun.range;

const HARNESS = () => {
  if (window.__syn) return;
  const cap = new Map();
  const pending = new Set();
  const P = Element.prototype;
  const orig = { set: P.setPointerCapture, has: P.hasPointerCapture, rel: P.releasePointerCapture };
  P.setPointerCapture = function (id) {
    try { return orig.set.call(this, id); } catch (e) { if (!e || e.name !== 'NotFoundError') throw e; }
    cap.set(id, this);
    pending.add(id);
  };
  P.hasPointerCapture = function (id) { return cap.get(id) === this || orig.has.call(this, id); };
  P.releasePointerCapture = function (id) {
    if (cap.get(id) === this) { cap.delete(id); pending.delete(id); this.dispatchEvent(new PointerEvent('lostpointercapture', { pointerId: id, pointerType: 'touch', bubbles: true, composed: true })); return; }
    try { return orig.rel.call(this, id); } catch (e) { if (!e || e.name !== 'NotFoundError') throw e; }
  };
  const down = new Map();
  const init = (id, x, y, extra) => ({ pointerId: id, pointerType: 'touch', isPrimary: down.size === 0 || [...down.keys()][0] === id, clientX: x, clientY: y, screenX: x, screenY: y, width: 1, height: 1, pressure: 0.5, bubbles: true, cancelable: true, composed: true, view: window, ...extra });
  const fire = (t, type, id, x, y, extra) => {
    if (pending.has(id) && cap.get(id)) { pending.delete(id); cap.get(id).dispatchEvent(new PointerEvent('gotpointercapture', { pointerId: id, pointerType: 'touch', bubbles: true, composed: true })); }
    t.dispatchEvent(new PointerEvent(type, init(id, x, y, extra)));
  };
  const target = (id, x, y) => cap.get(id) || document.elementFromPoint(x, y) || document.body;
  const end = (type, id, x, y) => {
    const t = target(id, x, y);
    fire(t, type, id, x, y, { button: 0, buttons: 0, pressure: 0 });
    down.delete(id);
    const c = cap.get(id);
    if (c) { cap.delete(id); c.dispatchEvent(new PointerEvent('lostpointercapture', { pointerId: id, pointerType: 'touch', bubbles: true, composed: true })); }
    return t;
  };
  window.__syn = {
    down(id, x, y) { const t = document.elementFromPoint(x, y); down.set(id, { x, y }); fire(t, 'pointerdown', id, x, y, { button: 0, buttons: 1 }); return t ? t.tagName + (t.getAttributeNames().filter((a) => a.startsWith('data-touch')).join(',') ? '[' + t.getAttributeNames().filter((a) => a.startsWith('data-touch')).join(',') + ']' : '') : null; },
    move(id, x, y) { down.set(id, { x, y }); fire(target(id, x, y), 'pointermove', id, x, y, { button: -1, buttons: 1 }); },
    up(id, x, y) { end('pointerup', id, x, y); },
    cancel(id) { const p = down.get(id) || { x: 0, y: 0 }; end('pointercancel', id, p.x, p.y); },
    captured(id) { const c = cap.get(id); return c ? c.tagName : null; },
  };
};

const syn = (page, op, ...args) => page.evaluate(([o, a]) => window.__syn[o](...a), [op, args]);
// v26 (C plan v3.9 C2.4 / C2.11): move the red ships out of gun range (top-right corner of the map, no step) so a
// drag or hold cannot snap to a diamond and a tap has no target.
async function parkRedsFar(page) {
  const ships = (await getState(page)).ships.filter((x) => x.team === 'red' && x.alive);
  for (const [k, x] of ships.entries()) await naval(page, 'placeShip', x.id, 1560 - 30 * k, 40);
}
async function setup(size) {
  const o = await openDebug({ seed: 6, ship: 'DD' }, { size, touch: true });
  try {
    await naval(o.page, 'freeze');
    await o.page.evaluate(HARNESS);
    o.stick = await centreOf(o.page, STICK);
    o.fire = await centreOf(o.page, FIRE);
    if (!o.stick || !o.fire) throw new Error(`${o.stick ? '' : STICK} ${o.fire ? '' : FIRE} missing`);
    await clearKeys(o.page);
  } catch (e) {
    await closeAll(o.context);
    throw e;
  }
  return o;
}
// v16 (review gap g): green ships can start under the joystick (568x320), so every ship is first moved to a row
// around the viewport centre (placeShip + advance(1)); then no key may be dodging and the joystick opacity must
// have settled at 0.5 (two reads 60 ms apart within 0.005), else the setup fails.
async function clearKeys(page) {
  const info = await naval(page, 'getRenderInfo');
  const c = await page.evaluate(() => { const r = document.querySelector('canvas[data-naval-canvas]').getBoundingClientRect(); return { left: r.left, top: r.top, vw: innerWidth, vh: innerHeight }; });
  const ships = (await getState(page)).ships;
  const cx = (c.vw / 2 - c.left) / info.unitPx;
  const cy = (c.vh / 2 - c.top) / info.unitPx;
  for (const [i, x] of ships.entries()) await naval(page, 'placeShip', x.id, cx + (i - (ships.length - 1) / 2) * 40, cy);
  await naval(page, 'advance', 1);
  let last = null;
  for (const t0 = Date.now(); Date.now() - t0 < 3000;) {
    const r = await page.evaluate((sels) => sels.map((s) => { const e = window.__gh.root().querySelector(s); let eff = 1; for (let n = e; n && n.nodeType === 1; n = n.parentElement) eff *= parseFloat(getComputedStyle(n).opacity); return [e.getAttribute('data-dodge'), eff]; }), [STICK, FIRE, 'button[data-touch-special]']);
    if (r.every((x) => x[0] === 'false') && Math.abs(r[0][1] - 0.5) <= 0.05 && last && Math.abs(last - r[0][1]) <= 0.005) return;
    last = r[0][1];
    await sleep(60);
  }
  const r = await page.evaluate((sels) => sels.map((s) => window.__gh.root().querySelector(s).getAttribute('data-dodge')), [STICK, FIRE, 'button[data-touch-special]']);
  throw new Error(`setup: after moving the ships away, data-dodge (joystick, fire, special) ${JSON.stringify(r)}, joystick opacity ${last}`);
}
const attr = (page, sel, name) => page.evaluate(([s, n]) => { const e = window.__gh.root().querySelector(s); return e ? e.getAttribute(n) : 'missing'; }, [sel, name]);
async function attrAfter(page, sel, name, want, timeout = 1000) {
  let v = await attr(page, sel, name);
  for (const t0 = Date.now(); v !== want && Date.now() - t0 < timeout;) { await sleep(20); v = await attr(page, sel, name); }
  return v;
}
const effOpacity = (page, sel) => page.evaluate((s) => { let eff = 1; for (let n = window.__gh.root().querySelector(s); n && n.nodeType === 1; n = n.parentElement) eff *= parseFloat(getComputedStyle(n).opacity); return Math.round(eff * 1000) / 1000; }, sel);
async function opacityAfter(page, sel, pred, timeout = 3000) {
  let v = await effOpacity(page, sel);
  for (const t0 = Date.now(); !pred(v) && Date.now() - t0 < timeout;) { await sleep(40); v = await effOpacity(page, sel); }
  return v;
}
const knob = (page) => page.evaluate((s) => {
  const j = window.__gh.root().querySelector(s);
  const k = j && j.querySelector('[data-touch-knob]');
  if (!k) return null;
  const a = j.getBoundingClientRect();
  const b = k.getBoundingClientRect();
  return Math.hypot(b.left + b.width / 2 - (a.left + a.width / 2), b.top + b.height / 2 - (a.top + a.height / 2));
}, STICK);
// The knob may move with a CSS transition: read until two reads 60 ms apart agree (0.5 px), at most 1.5 s.
async function knobSettled(page) {
  let a = await knob(page);
  for (const t0 = Date.now(); Date.now() - t0 < 1500;) {
    await sleep(60);
    const b = await knob(page);
    if (a !== null && b !== null && Math.abs(a - b) <= 0.5) return b;
    a = b;
  }
  return a;
}
const firedNow = (s) => s.events.some((e) => e.type === 'fire' && e.sourceId === 0);
const at = (c, angle, d) => ({ x: c.x + Math.cos(angle) * d, y: c.y + Math.sin(angle) * d });

// Shells fired by the page on the next frame vs a replay that fires at `angle` (same RNG draw).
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
  else got.forEach((g, i) => { if (Math.abs(wrapAngle(g.heading - exp[i].heading)) > tol) out.push(`shell ${i} heading ${g.heading}, replay ${exp[i].heading.toFixed(4)}`); });
  return out;
}

describe('B3 WebKit synthetic pointer supplement (isTrusted false; not a real-touch test, see file header)', () => {
  for (const size of SIZES) {
    const n = sizeName(size);

    it(`B3 synthetic [${n}] joystick: pointerdown hits the joystick; pushes 0.5 / 0.9 -> data-gear 2 / 3, knob within 0.8R + 1; release keeps 3; push 0.1 -> 1; data-pressed "true" and opacity 1 while held, 0.5 +- 0.05 after`, { skip: SKIP }, async () => {
      const { page, context, stick } = await setup(size);
      try {
        const R = stick.w / 2;
        const hit = await syn(page, 'down', 1, stick.x, stick.y);
        assert.ok(hit && hit.includes('data-touch-joystick') || await page.evaluate(([x, y, s]) => window.__gh.root().querySelector(s).contains(document.elementFromPoint(x, y)), [stick.x, stick.y, STICK]), `pointerdown target at the joystick centre: ${hit}`);
        for (const [a, g] of [[0.5, '2'], [0.9, '3']]) {
          const p = at(stick, 0, a * R);
          await syn(page, 'move', 1, p.x, p.y);
          assert.equal(await attrAfter(page, STICK, 'data-gear', g), g, `push ${a}`);
          const k = await knobSettled(page);
          assert.ok(k !== null && k <= 0.8 * R + 1, `knob offset at push ${a}: ${k} (cap ${(0.8 * R).toFixed(1)})`);
        }
        assert.equal(await attrAfter(page, STICK, 'data-pressed', 'true'), 'true', 'joystick data-pressed while held (4.7)');
        const held = await opacityAfter(page, STICK, (v) => v >= 0.95);
        assert.ok(held >= 0.95, `joystick opacity while held ${held} (4.7)`);
        const p9 = at(stick, 0, 0.9 * R);
        await syn(page, 'up', 1, p9.x, p9.y);
        await sleep(100);
        assert.equal(await attr(page, STICK, 'data-gear'), '3', 'data-gear after release');
        const rel = await opacityAfter(page, STICK, (v) => Math.abs(v - 0.5) <= 0.05);
        assert.ok(Math.abs(rel - 0.5) <= 0.05, `joystick opacity after release ${rel} (4.7)`);
        await syn(page, 'down', 2, stick.x, stick.y);
        const p1 = at(stick, 0, 0.1 * R);
        await syn(page, 'move', 2, p1.x, p1.y);
        assert.equal(await attrAfter(page, STICK, 'data-gear', '1'), '1', 'push 0.1 (4.4: stop)');
        await syn(page, 'up', 2, p1.x, p1.y);
      } finally {
        await closeAll(context);
      }
    });

    it(`B3 synthetic [${n}] fire key: a tap (down/up at the centre, no move) fires along the bow (replayed shells within 3 deg); a 60 px drag aims (data-aiming "true", getAim angle within 3 deg) and the release fires that way`, { skip: SKIP }, async () => {
      const { page, context, fire } = await setup(size);
      try {
        let before = await getState(page);
        await syn(page, 'down', 1, fire.x, fire.y);
        await syn(page, 'up', 1, fire.x, fire.y);
        await sleep(50);
        let pr = await fireCheck(page, before, tapAim(before, before.ships[0].heading), EXACT); // v26: C2.11
        assert.deepEqual(pr, [], 'tap');
        for (let i = 0; i < 40 && (await getState(page)).ships[0].reload > 0; i++) await naval(page, 'advance', 10);
        await parkRedsFar(page); // v26: no C2.4 snap target for the drag below
        const ang = -2.2; // up and to the left of the fire key (stays inside the viewport)
        await syn(page, 'down', 2, fire.x, fire.y);
        for (let i = 1; i <= 6; i++) { const p = at(fire, ang, (60 * i) / 6); await syn(page, 'move', 2, p.x, p.y); }
        assert.equal(await attrAfter(page, FIRE, 'data-aiming', 'true'), 'true', 'data-aiming during the drag');
        const aim = await naval(page, 'getAim');
        assert.ok(aim && Math.abs(wrapAngle(aim.angle - ang)) <= TOL, `getAim during the drag ${JSON.stringify(aim)}, drag angle ${ang}`);
        before = await getState(page);
        const end = at(fire, ang, 60);
        await syn(page, 'up', 2, end.x, end.y);
        await sleep(50);
        pr = await fireCheck(page, before, ang, fingerTol(60));
        assert.deepEqual(pr, [], 'drag release');
        assert.equal(await attrAfter(page, FIRE, 'data-aiming', 'false'), 'false', 'data-aiming after release');
      } finally {
        await closeAll(context);
      }
    });

    it(`B3 synthetic [${n}] fire key: leave the cancel zone (40 px) and come back to 5 px -> release does not fire; pointercancel while aiming does not fire; data-aiming "false" after each`, { skip: SKIP }, async () => {
      const { page, context, fire } = await setup(size);
      try {
        const ang = -2.2;
        await syn(page, 'down', 1, fire.x, fire.y);
        for (let i = 1; i <= 4; i++) { const p = at(fire, ang, 10 * i); await syn(page, 'move', 1, p.x, p.y); }
        const back = at(fire, ang, 5);
        await syn(page, 'move', 1, back.x, back.y);
        await syn(page, 'up', 1, back.x, back.y);
        await sleep(50);
        await naval(page, 'advance', 1);
        assert.equal(firedNow(await getState(page)), false, 'released inside the cancel zone after leaving it: fired');
        assert.equal(await attrAfter(page, FIRE, 'data-aiming', 'false'), 'false', 'data-aiming after the cancelled release');
        await syn(page, 'down', 2, fire.x, fire.y);
        for (let i = 1; i <= 4; i++) { const p = at(fire, ang, 15 * i); await syn(page, 'move', 2, p.x, p.y); }
        assert.equal(await attrAfter(page, FIRE, 'data-aiming', 'true'), 'true', 'aiming before pointercancel');
        await syn(page, 'cancel', 2);
        await sleep(50);
        await naval(page, 'advance', 1);
        assert.equal(firedNow(await getState(page)), false, 'pointercancel while aiming: fired');
        assert.equal(await attrAfter(page, FIRE, 'data-aiming', 'false'), 'false', 'data-aiming after pointercancel');
      } finally {
        await closeAll(context);
      }
    });

    it(`B3 synthetic [${n}] two pointers: joystick held at 0.9 (data-gear 3) while a second pointer taps the fire key -> the player fires; the joystick knob stays out and data-gear stays 3 until its pointer lifts`, { skip: SKIP }, async () => {
      const { page, context, stick, fire } = await setup(size);
      try {
        const R = stick.w / 2;
        await syn(page, 'down', 11, stick.x, stick.y);
        const p = at(stick, -Math.PI / 2, 0.9 * R);
        await syn(page, 'move', 11, p.x, p.y);
        assert.equal(await attrAfter(page, STICK, 'data-gear', '3'), '3', 'joystick push 0.9');
        const before = await getState(page);
        await syn(page, 'down', 12, fire.x, fire.y);
        await syn(page, 'up', 12, fire.x, fire.y);
        await sleep(50);
        const pr = await fireCheck(page, before, tapAim(before, before.ships[0].heading), EXACT); // v26: C2.11
        assert.deepEqual(pr, [], 'fire tap with the joystick held');
        const k = await knobSettled(page);
        assert.ok(k !== null && k > 0.5 * R, `knob offset with the joystick still held: ${k}`);
        assert.equal(await attr(page, STICK, 'data-gear'), '3', 'data-gear with the joystick still held');
        await syn(page, 'up', 11, p.x, p.y);
      } finally {
        await closeAll(context);
      }
    });
    // v17 (review round 2, gap c): B plan 4.8 items 1 and 2 in WebKit. Integer offsets from the key centre
    // (WebKit rounds clientX/Y). The quick press (down, two moves, up) runs inside one page.evaluate.
    it(`B3 synthetic [${n}] 4.8 items 1 and 2: a quick press landing 17 px right of the centre and sliding 4 px inwards, and a still 280 ms hold 30 px below the centre, fire along the current aim (1e-6 rad), with a follow aim and with a fixed aim; getAim unchanged`, { skip: SKIP }, async () => {
      const { page, context, fire } = await setup(size);
      try {
        const reload = async () => { for (let i = 0; i < 40 && (await getState(page)).ships[0].reload > 0; i++) await naval(page, 'advance', 10); };
        const quick = (id) => page.evaluate(([i, x, y]) => { window.__syn.down(i, x + 17, y); window.__syn.move(i, x + 15, y); window.__syn.move(i, x + 13, y); window.__syn.up(i, x + 13, y); }, [id, fire.x, fire.y]);
        const hold = async (id) => { await syn(page, 'down', id, fire.x, fire.y + 30); await sleep(280); await syn(page, 'up', id, fire.x, fire.y + 30); };
        await parkRedsFar(page); // v26: no C2.4 snap target and no C2.11 tap target (this test is about the aim rules)
        let id = 10;
        for (const mode of ['follow', 'fixed']) {
          if (mode === 'fixed') {
            await reload();
            await syn(page, 'down', ++id, fire.x, fire.y);
            for (let i = 1; i <= 6; i++) { const p = at(fire, -2.2, 10 * i); await syn(page, 'move', id, p.x, p.y); }
            const e = at(fire, -2.2, 60);
            await syn(page, 'up', id, e.x, e.y);
            await sleep(50);
            await naval(page, 'advance', 1);
          }
          const a0 = await naval(page, 'getAim');
          if (mode === 'fixed') assert.ok(a0 && a0.follow === false && Math.abs(wrapAngle(a0.angle + 2.2)) <= fingerTol(60), `setup: getAim after the 60 px drag ${JSON.stringify(a0)}`);
          else assert.ok(a0 && a0.follow === true, `setup: follow aim ${JSON.stringify(a0)}`);
          for (const [what, press] of [['quick press at 17 px sliding to 13 px', quick], ['still 280 ms hold 30 px below the centre', hold]]) {
            await reload();
            const before = await getState(page);
            const want = mode === 'follow' ? before.ships[0].heading : a0.angle;
            await press(++id);
            await sleep(50);
            const pr = await fireCheck(page, before, want, EXACT);
            assert.deepEqual(pr, [], `${what} (${mode} aim): must fire along the current aim (B plan 4.8 items 1 and 2)`);
            const a = await naval(page, 'getAim');
            assert.ok(a && a.follow === a0.follow && Math.abs(wrapAngle(a.angle - a0.angle)) <= EXACT, `getAim after ${what} (${mode} aim): ${JSON.stringify(a)}, before ${JSON.stringify(a0)}`);
          }
        }
      } finally {
        await closeAll(context);
      }
    });
  }
});
