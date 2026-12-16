// Stage C2, plan C v3.12, review item "thresholds near the boundary" (v27). ASCII-only.
// Snap radius 40 CSS px (C2.4): click / sea point 38 px -> snaps, 42 px -> does not. Click: from the diamond (along
//   hull -> diamond, beyond the diamond) and from the hull (behind it), the other distance >= 50 px; the rounded client
//   point is checked to be within 0.8 px of 38 / 42 (setup). Sizes 1440x900 DPR 1 and 1280x800 DPR 2 (CSS px, not
//   backing-store px). Touch fire-key drag (812x375 touch, synthetic): the diamond 38 / 42 px from the aim segment,
//   about 60 px ahead of the ship; the drag angle is fixed before the drag from the rounded start / end points; the
//   distance is checked (setup, 0.8 px) for both the rounded down point and the exact key centre as the drag origin.
// Special key 12 px (C2.5): finger moved 10 px (also a wiggle 6 / 10 / 4 px) and released -> tap (bow, no target);
//   moved 14 px and released there -> along centre -> finger; pressed 10 px off centre without moving -> tap; pressed
//   14 px off centre without moving -> along centre -> finger. Offsets are along the vertical axis from the rounded
//   key centre (at most 0.71 px from the exact centre), so 10 px stays <= 10.71 and 14 px stays >= 13.29.
// 200 ms (C2.5; C2.11 fire key): U, the right button (real input) and the touch fire key (synthetic) held 180 ms ->
//   tap; 230 ms -> hold. The gap is read from the page's own event timeStamps (window capture listeners; the
//   synthetic events carry their creation time); jitter margin: a "180 ms" try whose measured gap is >= 192 ms is
//   repeated (up to 4 tries; the threshold keeps 8 ms of room for an implementation that reads performance.now() in its
//   handlers instead of timeStamp), and the 230 ms gap is checked to be >= 222 ms (sleep never returns early; 22 ms of
//   room above the threshold). Tap vs hold are told apart by direction: U / right in mouse mode with the pointer off the
//   bow and no target (tap -> bow, hold -> pointer); touch fire key with a target 60 deg off the bow (tap -> its
//   aimPoint, still hold -> current aim along the bow, C2.12).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDebug, closeAll, naval, getState, rootFocus, sleep, E } from './helpers/browser.mjs';
import { centreOf } from './helpers/touch.mjs';
import {
  canvasBox, boxUnchanged, toLocal, toClient, clientToWorld, dist, makeSeen, placeLeadAt, parkReds, installC2, installSyn, syn,
  shellProblems, torpedoProblems, input, torpedoEvents,
} from './helpers/c2.mjs';

const EXACT = 1e-6;
const R0 = Math.round;
const bearing = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);

async function frozen(ship, opts = {}) {
  const o = await openDebug({ seed: 5, ship, difficulty: 'recruit' }, opts);
  await naval(o.page, 'freeze');
  if (!opts.touch) await rootFocus(o.page);
  await installC2(o.page);
  if (opts.touch) await installSyn(o.page);
  return o;
}
async function ready(page, at, what = ['reload', 'specialCd']) {
  for (let i = 0; i < 100; i++) {
    const s = await getState(page);
    if (!s.ships[0].alive) throw new Error('setup: the player was sunk');
    if (what.every((k) => s.ships[0][k] === 0)) return s;
    await parkReds(page);
    await naval(page, 'placeShip', 0, at.x, at.y);
    await naval(page, 'advance', 10);
  }
  throw new Error('setup: cooldown never finished');
}

// ---------- click snap 38 / 42 ----------
const SPOTS = [[1180, 380], [1180, 520], [800, 100], [800, 800], [430, 450]];
const leadGeom = (box, s, id) => {
  const D = toClient(box, E.aimPoint(s, 0, id));
  const S = toClient(box, s.ships[id]);
  const off = dist(D, S);
  return { D, S, off, u: off > 0 ? { x: (D.x - S.x) / off, y: (D.y - S.y) / off } : { x: 1, y: 0 } };
};
for (const [size, dpr] of [[{ width: 1440, height: 900 }, 1], [{ width: 1280, height: 800 }, 2]]) {
  test(`C2.4 [${size.width}x${size.height} mouse DPR ${dpr}, CA] click snap boundary: 38 px from the diamond or the hull snaps to aimPoint; 42 px from both does not`, async () => {
    const { page, context, errors } = await frozen('CA', { size, dpr });
    try {
      const box = await canvasBox(page);
      const s0 = await getState(page);
      const id = s0.ships.find((q) => q.team === 'red' && q.alive).id;
      await parkReds(page, [id]);
      await naval(page, 'advance', 150);
      const P = { x: 800, y: 450 };
      const p = [];
      for (const [from, px] of [['diamond', 38], ['diamond', 42], ['hull', 38], ['hull', 42]]) {
        await ready(page, P, ['reload']);
        await naval(page, 'placeShip', 0, P.x, P.y);
        await makeSeen(page, [id], P);
        await naval(page, 'placeShip', 0, P.x, P.y);
        let s = null, g = null;
        for (const [x, y] of SPOTS) {
          await naval(page, 'placeShip', id, x, y);
          s = await getState(page);
          g = leadGeom(box, s, id);
          if (g.off >= 14) break;
        }
        assert.ok(g.off >= 14, `setup: lead point only ${g.off.toFixed(1)} px from the hull`);
        const c = from === 'diamond' ? { x: R0(g.D.x + g.u.x * px), y: R0(g.D.y + g.u.y * px) } : { x: R0(g.S.x - g.u.x * px), y: R0(g.S.y - g.u.y * px) };
        const near = Math.min(dist(c, g.D), dist(c, g.S));
        assert.ok(Math.abs(near - px) <= 0.8 && Math.max(dist(c, g.D), dist(c, g.S)) >= 50, `setup (${from} ${px}): distances ${dist(c, g.D).toFixed(2)} / ${dist(c, g.S).toFixed(2)}`);
        const w = clientToWorld(box, c);
        const want = px === 38 ? E.aimPoint(s, 0, id) : w;
        const tol = px === 38 ? EXACT : Math.atan2(0.5 / box.ux, dist(s.ships[0], w));
        await boxUnchanged(page, box, `${from} ${px}`);
        await page.mouse.click(c.x, c.y);
        await naval(page, 'advance', 1);
        p.push(...shellProblems(s, await getState(page), input({ fireAt: want }), tol, `${px} px from the ${from} (${near.toFixed(2)} px)`));
      }
      assert.deepEqual(p, []);
      assert.deepEqual(errors, []);
    } finally {
      await closeAll(context);
    }
  });
}

// ---------- touch drag snap 38 / 42 ----------
test('C2.4 [812x375 touch, DD, synthetic pointers] fire-key drag snap boundary: a diamond 38 px from the aim segment snaps to aimPoint; 42 px fires along the drag', async () => {
  const { page, context, errors } = await frozen('DD', { size: { width: 812, height: 375 }, touch: true });
  try {
    const box = await canvasBox(page);
    const fire = await centreOf(page, 'button[data-touch-fire]');
    assert.ok(fire, 'setup: fire key missing');
    const start = { x: R0(fire.x), y: R0(fire.y) };
    // Drag 80 px toward the canvas centre (up-left from the key).
    const toward = Math.atan2(box.top + box.height * 0.4 - start.y, box.left + box.width * 0.5 - start.x);
    const end = { x: R0(start.x + Math.cos(toward) * 80), y: R0(start.y + Math.sin(toward) * 80) };
    const A = Math.atan2(end.y - start.y, end.x - start.x);
    const A2 = Math.atan2(end.y - fire.y, end.x - fire.x);
    const s0 = await getState(page);
    const id = s0.ships.find((q) => q.team === 'red' && q.alive).id;
    await parkReds(page, [id]);
    await naval(page, 'advance', 150);
    const P = { x: 900, y: 520 };
    const R = E.SHIP_SPECS.DD.gun.range;
    const p = [];
    for (const px of [38, 42]) {
      await ready(page, P, ['reload']);
      await naval(page, 'placeShip', 0, P.x, P.y);
      await makeSeen(page, [id], P);
      await naval(page, 'placeShip', 0, P.x, P.y);
      let s = await getState(page);
      const sp = { x: s.ships[0].x + Math.cos(A) * 120 - Math.sin(A) * (px / box.ux), y: s.ships[0].y + Math.sin(A) * 120 + Math.cos(A) * (px / box.ux) };
      ({ s } = await placeLeadAt(page, id, sp));
      const D = toLocal(box, E.aimPoint(s, 0, id));
      const S = toLocal(box, s.ships[0]);
      for (const a of [A, A2]) {
        const t = (D.x - S.x) * Math.cos(a) + (D.y - S.y) * Math.sin(a);
        const d = Math.abs(-(D.x - S.x) * Math.sin(a) + (D.y - S.y) * Math.cos(a));
        assert.ok(t > 20 && Math.abs(d - px) <= 0.8, `setup (${px}): projection ${t.toFixed(1)}, distance ${d.toFixed(2)} for drag angle ${a.toFixed(4)}`);
      }
      await syn(page, 'down', 21, start.x, start.y);
      for (let k = 1; k <= 4; k++) await syn(page, 'move', 21, R0(start.x + ((end.x - start.x) * k) / 4), R0(start.y + ((end.y - start.y) * k) / 4));
      await sleep(250);
      await syn(page, 'up', 21, end.x, end.y);
      await naval(page, 'advance', 1);
      const want = px === 38 ? E.aimPoint(s, 0, id) : { x: s.ships[0].x + Math.cos(A) * R, y: s.ships[0].y + Math.sin(A) * R };
      p.push(...shellProblems(s, await getState(page), input({ fireAt: want }), px === 38 ? EXACT : Math.atan2(1, 80), `diamond ${px} px from the aim segment`));
    }
    assert.deepEqual(p, []);
    assert.deepEqual(errors, []);
  } finally {
    await closeAll(context);
  }
});

// ---------- special key 12 px ----------
test('C2.5 [812x375 touch, DD, synthetic pointer] special key 12 px boundary: moved 10 px (and a 6 / 10 / 4 px wiggle) then released = tap (bow); moved 14 px = fires centre -> finger; pressed 10 px off centre = tap; pressed 14 px off centre = fires centre -> finger', async () => {
  const { page, context, errors } = await frozen('DD', { size: { width: 812, height: 375 }, touch: true });
  try {
    const sp = await centreOf(page, 'button[data-touch-special]');
    assert.ok(sp, 'setup: special key missing');
    const c = { x: R0(sp.x), y: R0(sp.y) };
    const P = { x: 700, y: 300 };
    const up = -Math.PI / 2;
    const p = [];
    const cases = [
      ['moved 10 px', [0, 10], 'tap'],
      ['wiggle 6 / 10 / 4 px', [0, 6, 10, 4], 'tap'],
      ['moved 14 px', [0, 14], 'aim'],
      ['pressed 10 px off centre', [10], 'tap'],
      ['pressed 14 px off centre', [14], 'aim'],
    ];
    let id = 60;
    for (const [label, path, kind] of cases) {
      await ready(page, P, ['specialCd']);
      await naval(page, 'placeShip', 0, P.x, P.y);
      const s = await getState(page);
      id++;
      await syn(page, 'down', id, c.x, c.y - path[0]);
      for (const dy of path.slice(1)) await syn(page, 'move', id, c.x, c.y - dy);
      const last = path[path.length - 1];
      await syn(page, 'up', id, c.x, c.y - last);
      await naval(page, 'advance', 1);
      const after = await getState(page);
      if (kind === 'tap') p.push(...torpedoProblems(s, after, input({ special: true, specialAt: null }), EXACT, `${label}: tap along the bow`));
      else p.push(...torpedoProblems(s, after, input({ special: true, specialAt: { x: s.ships[0].x + Math.cos(up) * 300, y: s.ships[0].y + Math.sin(up) * 300 } }), Math.atan2(1, last) + 1e-3, `${label}: along centre -> finger (up)`));
      if (torpedoEvents(after) !== 1) p.push(`${label}: ${torpedoEvents(after)} volleys`);
    }
    assert.deepEqual(p, []);
    assert.deepEqual(errors, []);
  } finally {
    await closeAll(context);
  }
});

// ---------- 200 ms ----------
const GAP = `(() => {
  if (window.__gap) return;
  const g = { d: null, u: null };
  const on = (t, f) => window.addEventListener(t, f, true);
  on('keydown', (e) => { if (e.key.toLowerCase() === 'u' && !e.repeat) g.d = e.timeStamp; });
  on('keyup', (e) => { if (e.key.toLowerCase() === 'u') g.u = e.timeStamp; });
  on('pointerdown', (e) => { g.d = e.timeStamp; });
  on('pointerup', (e) => { g.u = e.timeStamp; });
  window.__gap = g;
})();`;
const gapOf = (page) => page.evaluate(() => window.__gap.u - window.__gap.d);

for (const how of ['U', 'right button']) {
  test(`C2.5 [1280x800 mouse, DD] ${how} 200 ms boundary: held 180 ms = tap (bow, no target); held 230 ms = hold (toward the pointer in mouse mode)`, async () => {
    const { page, context, errors } = await frozen('DD');
    try {
      await page.evaluate(GAP);
      const box = await canvasBox(page);
      const P = { x: 800, y: 450 };
      const c = { x: R0(box.left + box.width * 0.62), y: R0(box.top + box.height * 0.25) };
      const w = clientToWorld(box, c);
      const down = how === 'U' ? () => page.keyboard.down('u') : () => page.mouse.down({ button: 'right' });
      const up = how === 'U' ? () => page.keyboard.up('u') : () => page.mouse.up({ button: 'right' });
      const p = [];
      for (const ms of [180, 230]) {
        let gap = null;
        for (let tries = 0; tries < 4; tries++) {
          await ready(page, P, ['specialCd']);
          await naval(page, 'placeShip', 0, P.x, P.y);
          await page.mouse.move(c.x, c.y + 1);
          await page.mouse.move(c.x, c.y);
          const s = await getState(page);
          await down();
          await sleep(ms);
          await up();
          await boxUnchanged(page, box, `${how} ${ms} ms`);
          gap = await gapOf(page);
          if (ms === 180 && gap >= 192) { await naval(page, 'advance', 1); continue; }
          await naval(page, 'advance', 1);
          const after = await getState(page);
          if (ms === 180) p.push(...torpedoProblems(s, after, input({ special: true, specialAt: null }), EXACT, `${how} held ${gap.toFixed(1)} ms: tap along the bow`));
          else {
            if (gap < 222) throw new Error(`setup: hold gap ${gap} ms`);
            p.push(...torpedoProblems(s, after, input({ special: true, specialAt: w }), Math.atan2(1, dist(c, toClient(box, s.ships[0]))), `${how} held ${gap.toFixed(1)} ms: toward the pointer`));
          }
          gap = -1;
          break;
        }
        assert.equal(gap, -1, `setup: a 180 ms press measured >= 192 ms in 4 tries (last ${gap} ms)`);
      }
      assert.deepEqual(p, []);
      assert.deepEqual(errors, []);
    } finally {
      await closeAll(context);
    }
  });
}

test('C2.11 / C2.5 [812x375 touch, DD, synthetic pointer] fire key 200 ms boundary: held still 180 ms = tap (target aimPoint); held still 230 ms = hold (current aim along the bow)', async () => {
  const { page, context, errors } = await frozen('DD', { size: { width: 812, height: 375 }, touch: true });
  try {
    await page.evaluate(GAP);
    const fire = await centreOf(page, 'button[data-touch-fire]');
    assert.ok(fire, 'setup: fire key missing');
    const P = { x: 700, y: 300 };
    const R = E.SHIP_SPECS.DD.gun.range;
    const s0 = await getState(page);
    const red = s0.ships.find((q) => q.team === 'red' && q.alive).id;
    const p = [];
    let id = 80;
    for (const ms of [180, 230]) {
      let gap = null;
      for (let tries = 0; tries < 4; tries++) {
        await ready(page, P, ['reload']);
        await parkReds(page, [red]);
        await naval(page, 'placeShip', 0, P.x, P.y);
        await makeSeen(page, [red], P);
        await naval(page, 'placeShip', 0, P.x, P.y);
        const h = (await getState(page)).ships[0].heading;
        await naval(page, 'placeShip', red, P.x + Math.cos(h + 1.05) * 260, P.y + Math.sin(h + 1.05) * 260);
        const s = await getState(page);
        assert.equal(E.autoTarget(s, 0), red, 'setup: autoTarget');
        id++;
        await syn(page, 'down', id, R0(fire.x), R0(fire.y));
        await sleep(ms);
        await syn(page, 'up', id, R0(fire.x), R0(fire.y));
        gap = await gapOf(page);
        await naval(page, 'advance', 1);
        if (ms === 180 && gap >= 192) continue;
        const after = await getState(page);
        if (ms === 180) p.push(...shellProblems(s, after, input({ fireAt: E.aimPoint(s, 0, red) }), EXACT, `held ${gap.toFixed(1)} ms: tap -> aimPoint`));
        else {
          if (gap < 222) throw new Error(`setup: hold gap ${gap} ms`);
          p.push(...shellProblems(s, after, input({ fireAt: { x: s.ships[0].x + Math.cos(h) * R, y: s.ships[0].y + Math.sin(h) * R } }), EXACT, `held ${gap.toFixed(1)} ms: still hold -> along the bow`));
        }
        gap = -1;
        break;
      }
      assert.equal(gap, -1, `setup: a 180 ms press measured >= 192 ms in 4 tries (last ${gap} ms)`);
    }
    assert.deepEqual(p, []);
    assert.deepEqual(errors, []);
  } finally {
    await closeAll(context);
  }
});
