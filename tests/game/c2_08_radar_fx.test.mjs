// Stage C2, plan C v3.9 C2.6 (radar effects) with the C2.0 visibility rule. ASCII-only.
// Own CA radar (activated with setInput special; offset = ticks since the frame of the radar event):
//   radarWave k (0, 1, 2) present only for offsets in [180k, 180k + 48) (0, 3, 6 s; 0.8 s to RADAR.range), checked
//   at 1 / 24 / 46, 180 / 200 / 226, 360 / 380 / 406 (present) and 50 / 100 / 175 / 232 / 300 / 412 / 500 (absent);
//   r grows within a wave, <= range (CSS px) + 0.5, <= 10 % of it at offset 1 and >= 80 % at 46 (and 226, 406);
//   alpha in (0, 1] and falls within a wave; centre within 0.8 s of travel of the ship.
//   radarRange and radarIcon present at offsets < 540 (9 s: checked at 538) and absent at 541; range circle on the
//   ship (0.5 px) with r = RADAR.range in CSS px (0.5 px) and alpha > 0; icon above the ship (y smaller, centre
//   within 30 px) with a turning angle (different at offsets 1 and 24).
// Colour: render.ts holds the constant #FFD166 (plan: palette constant with a comment).
// Enemy CA (fully visible, offsets 1 and 24): wave and range alpha = half the own ones at the same offsets (1e-6).
// Enemy CA hidden during its radar (visibility 0): none of its radar items; seen again inside the third wave
// window (v26.3; it stays visible until about 5.5 s after the shot it fires with the radar): range and wave 2 drawn
// (the remaining time, not a restart).
// Sinking: when the own CA sinks during its radar, its radar items are gone on that frame.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { openDebug, closeAll, naval, getState, E } from './helpers/browser.mjs';
import { ROOT } from '../helpers/site.mjs';
import { advanceDraw, currentDraw, items, canvasBox, toLocal, dist, installC2, radarEvents, FREEZE_AT_START, sinkPlayer, parkReds } from './helpers/c2.mjs';

const RANGE = E.RADAR.range;
const forShip = (d, type, id) => items(d, type).filter((x) => x.shipId === id);

async function openFrozen(ship, seed = 5) {
  const o = await openDebug({ seed, ship, difficulty: 'recruit' }, { initScript: FREEZE_AT_START });
  await naval(o.page, 'freeze');
  await installC2(o.page);
  return o;
}
// Activate the own radar; returns the tick of the radar event.
async function ownRadar(page) {
  await naval(page, 'setInput', { gear: 0, rudder: 0, fireAt: null, fireForward: false, special: true });
  await naval(page, 'advance', 1);
  await naval(page, 'setInput', null);
  const s = await getState(page);
  if (radarEvents(s, 0) !== 1) throw new Error(`setup: no radar event (${JSON.stringify(s.events)})`);
  return s.tick;
}

test('C2.6 render.ts holds the radar colour #FFD166 as a constant', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src', 'game', 'render.ts'), 'utf8');
  assert.ok(/#FFD166/i.test(src), 'render.ts has no #FFD166 (C2.6 radar colour constant)');
});

test('C2.6 [1280x800 mouse, CA] own radar: three waves at 0, 3 and 6 s growing to the radar range in 0.8 s and fading; range circle and turning icon for 9 s; nothing after', async () => {
  const { page, context } = await openFrozen('CA');
  try {
    const box = await canvasBox(page);
    const R = RANGE * box.ux;
    const T = await ownRadar(page);
    const offsets = [1, 24, 46, 50, 100, 175, 180, 200, 226, 232, 300, 360, 380, 406, 412, 500, 538, 541];
    const waveOf = (o) => (o % 180 < 48 && o < 540 ? Math.floor(o / 180) : null);
    const p = [];
    const prev = {};
    let icon1 = null;
    for (const off of offsets) {
      const s0 = await getState(page);
      const { s, d } = await advanceDraw(page, T + off - s0.tick);
      const ship = toLocal(box, s.ships[0]);
      const w = forShip(d, 'radarWave', 0);
      const want = waveOf(off);
      if (want === null && w.length) p.push(`offset ${off}: wave drawn ${JSON.stringify(w)}`);
      if (want !== null) {
        if (w.length !== 1 || w[0].wave !== want) p.push(`offset ${off}: waves ${JSON.stringify(w)}, expected wave ${want}`);
        else {
          const x = w[0];
          if (x.r > R + 0.5) p.push(`offset ${off}: wave r ${x.r.toFixed(1)} > range ${R.toFixed(1)}`);
          if (off % 180 === 1 && x.r > 0.1 * R) p.push(`offset ${off}: wave r ${x.r.toFixed(1)} > 10 % of the range at its start`);
          if (off % 180 === 46 && x.r < 0.8 * R) p.push(`offset ${off}: wave r ${x.r.toFixed(1)} < 80 % of the range near 0.8 s`);
          if (!(x.alpha > 0 && x.alpha <= 1)) p.push(`offset ${off}: wave alpha ${x.alpha}`);
          const pv = prev[want];
          if (pv && !(x.r > pv.r && x.alpha < pv.alpha)) p.push(`offset ${off}: wave ${want} r ${pv.r.toFixed(1)} -> ${x.r.toFixed(1)}, alpha ${pv.alpha} -> ${x.alpha} (must grow and fade)`);
          if (dist(x, ship) > E.SHIP_SPECS.CA.maxSpeed * 0.8 * box.ux + 1) p.push(`offset ${off}: wave centre ${dist(x, ship).toFixed(1)} px from the ship`);
          prev[want] = x;
        }
      }
      const rg = forShip(d, 'radarRange', 0);
      const ic = forShip(d, 'radarIcon', 0);
      if (off < 540) {
        if (rg.length !== 1) p.push(`offset ${off}: ${rg.length} radarRange items`);
        else {
          if (dist(rg[0], ship) > 0.5 || Math.abs(rg[0].r - R) > 0.5 || !(rg[0].alpha > 0)) p.push(`offset ${off}: radarRange ${JSON.stringify(rg[0])}, ship ${JSON.stringify(ship)}, range ${R.toFixed(1)}`);
        }
        if (ic.length !== 1) p.push(`offset ${off}: ${ic.length} radarIcon items`);
        else {
          if (!(ic[0].y < ship.y) || dist(ic[0], ship) > 30) p.push(`offset ${off}: radarIcon at ${JSON.stringify(ic[0])} not just above the ship ${JSON.stringify(ship)}`);
          if (off === 1) icon1 = ic[0].angle;
          if (off === 24 && icon1 !== null && Math.abs(ic[0].angle - icon1) < 1e-6) p.push('radarIcon angle did not turn between offsets 1 and 24');
        }
      } else if (rg.length || ic.length || w.length) p.push(`offset ${off}: radar items after 9 s ${JSON.stringify([...rg, ...ic, ...w])}`);
    }
    assert.deepEqual(p.slice(0, 15), [], `${p.length} problems`);
  } finally {
    await closeAll(context);
  }
});

test('C2.6 / C2.0 [1280x800 mouse] enemy CA radar: wave and range alpha are half the own ones; hidden (visibility 0) during its radar -> nothing drawn; seen again inside the third wave -> range and wave 2 drawn', async () => {
  // Own reference alphas at offsets 1 and 24.
  const own = {};
  let o = await openFrozen('CA');
  try {
    const T = await ownRadar(o.page);
    for (const off of [1, 24]) {
      const s0 = await getState(o.page);
      const { d } = await advanceDraw(o.page, T + off - s0.tick);
      own[off] = { wave: forShip(d, 'radarWave', 0)[0], range: forShip(d, 'radarRange', 0)[0] };
    }
  } finally {
    await closeAll(o.context);
  }
  assert.ok(own[1].wave && own[24].wave && own[1].range, `setup: own radar items ${JSON.stringify(own)}`);
  o = await openFrozen('DD');
  const { page } = o;
  try {
    let s = await getState(page);
    const ca = s.ships.find((q) => q.team === 'red' && q.cls === 'CA');
    assert.ok(ca, 'setup: seed 5 has no red CA');
    await parkReds(page, [ca.id]);
    await naval(page, 'placeShip', ca.id, 800, 450);
    // Keep the player next to the CA until it uses its radar.
    let T = null;
    for (let i = 0; i < 900 && T === null; i++) {
      s = await getState(page);
      await naval(page, 'placeShip', 0, s.ships[ca.id].x - 90, s.ships[ca.id].y);
      await naval(page, 'advance', 1);
      s = await getState(page);
      if (!s.ships[0].alive) break;
      if (radarEvents(s, ca.id)) T = s.tick;
    }
    assert.ok(T !== null, 'setup: the red CA never used its radar next to the player');
    const p = [];
    const stay = async () => { const st = await getState(page); await naval(page, 'placeShip', 0, st.ships[ca.id].x - 90, st.ships[ca.id].y); };
    for (const off of [1, 24]) {
      while ((await getState(page)).tick < T + off - 1) { await stay(); await naval(page, 'advance', 1); }
      await stay();
      const r = await advanceDraw(page, 1);
      assert.equal(E.visibility(r.s, 'green').get(ca.id), 1, `setup: red CA not fully visible at offset ${off}`);
      const w = forShip(r.d, 'radarWave', ca.id)[0];
      const rg = forShip(r.d, 'radarRange', ca.id)[0];
      if (!w || Math.abs(w.alpha - own[off].wave.alpha / 2) > 1e-6) p.push(`offset ${off}: enemy wave ${JSON.stringify(w)}, own alpha ${own[off].wave.alpha}`);
      if (!rg || Math.abs(rg.alpha - own[off].range.alpha / 2) > 1e-6) p.push(`offset ${off}: enemy range ${JSON.stringify(rg)}, own alpha ${own[off].range.alpha}`);
    }
    // Hide it: far from every green ship, re-placed every 5 ticks.
    const corner = (st) => {
      const greens = st.ships.filter((q) => q.team === 'green' && q.alive);
      const cs = [[1560, 40], [1560, 860], [40, 40], [40, 860], [800, 40], [800, 860]];
      return cs.map(([x, y]) => ({ x, y, m: Math.min(...greens.map((g) => Math.hypot(g.x - x, g.y - y))) })).sort((a, b) => b.m - a.m)[0];
    };
    let hidden = 0;
    // v26.3: the red CA fires on its radar frame; the 3 s firing exposure plus the 2.5 s fade keep it visible until
    // about offset 330, so it is hidden until offset 365 and seen again in the third wave's window (360-407).
    while ((await getState(page)).tick < T + 365) {
      const st = await getState(page);
      const c = corner(st);
      if (c.m < 600) throw new Error(`setup: no corner 600 away from the green ships (best ${c.m.toFixed(0)})`);
      await naval(page, 'placeShip', ca.id, c.x, c.y);
      const r = await advanceDraw(page, 5);
      const v = E.visibility(r.s, 'green').get(ca.id) || 0;
      const any = [...forShip(r.d, 'radarWave', ca.id), ...forShip(r.d, 'radarRange', ca.id), ...forShip(r.d, 'radarIcon', ca.id)];
      if (v === 0) { hidden++; if (any.length) p.push(`offset ${r.s.tick - T}: enemy CA at visibility 0 but radar items drawn ${JSON.stringify(any)}`); }
      else if (!forShip(r.d, 'radarRange', ca.id).length) p.push(`offset ${r.s.tick - T}: enemy CA visible (${v.toFixed(2)}) during its radar but no range drawn`);
    }
    assert.ok(hidden >= 2, `setup: the red CA reached visibility 0 in only ${hidden} samples`);
    // Seen again at offset ~ 366 (wave 2 window 360-407).
    const st = await getState(page);
    await naval(page, 'placeShip', ca.id, st.ships[0].x + 90, st.ships[0].y);
    const r = await advanceDraw(page, 1);
    const off = r.s.tick - T;
    assert.ok(off > 360 && off < 406, `setup: offset ${off}`);
    assert.ok((E.visibility(r.s, 'green').get(ca.id) || 0) > 0, 'setup: red CA not visible again');
    const w = forShip(r.d, 'radarWave', ca.id);
    if (w.length !== 1 || w[0].wave !== 2) p.push(`seen again at offset ${off}: waves ${JSON.stringify(w)}, expected wave 2 (remaining time)`);
    if (forShip(r.d, 'radarRange', ca.id).length !== 1) p.push(`seen again at offset ${off}: no radar range`);
    assert.deepEqual(p, []);
  } finally {
    await closeAll(o.context);
  }
});

test('C2.6 [1280x800 mouse, CA, seed 5 frozen from tick 0] the own CA sinks during its radar: its radar items are gone on the sinking frame', async () => {
  const { page, context } = await openFrozen('CA');
  try {
    await naval(page, 'advance', 30);
    const T = await ownRadar(page);
    let seenBefore = false;
    const sunk = await sinkPlayer(page, 535, 10, async () => {
      if (!seenBefore) {
        const d = await page.evaluate(() => window.__naval.drawLog());
        if (d && d.items.some((x) => x.type === 'radarRange' && x.shipId === 0)) seenBefore = true;
      }
    });
    assert.ok(seenBefore, 'the own radar range was never drawn before the sinking');
    assert.ok(sunk, `setup: the player CA was not sunk within 9 s of its radar (from tick ${T})`);
    const { d } = await currentDraw(page);
    const left = d.items.filter((x) => /^radar/.test(x.type) && x.shipId === 0);
    assert.deepEqual(left, [], 'radar items of the sunk own CA');
  } finally {
    await closeAll(context);
  }
});
