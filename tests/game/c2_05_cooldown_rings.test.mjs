// Stage C2, plan C v3.9 C2.3 (cooldown on the reticle / by the ship) and the readiness rule. ASCII-only.
// - reloadRing.fraction = 1 - reload / gun.reload of the same tick (1e-6); end - start = fraction x 2 pi (clockwise
//   positive, 1e-6). specialRing (DD, CA; none on BB): fraction = 1 - specialCd / SPECIAL_COOLDOWN, ready is
//   specialCd === 0 (not a rounded progress), radius smaller than the reload ring (thinner inner ring).
// - Reticle flash: from the tick the reload reaches 0, scale > 1 for less than 250 ms of game time, peak 1.3
//   (max in [1.25, 1.3]), never above 1.3; scale 1 while reloading and from 16 ticks after; game time: frozen for
//   400 ms of wall time, a redraw keeps the flash scale.
// - Readiness one tick before the special is ready (specialCd = 1/60 s, rounded progress 100): specialRing.ready
//   false, own-panel [data-hud="special"] data-ready "false" and touch special key data-ready "false"; one frame
//   later all "true" (plan "C2 changes to existing tests": B rounded readiness).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDebug, closeAll, naval, getState, rootFocus, sleep, E } from './helpers/browser.mjs';
import { drawLog, redraw, advanceDraw, items, canvasBox, installC2, TAU, DT } from './helpers/c2.mjs';

async function frozen(ship, opts = {}) {
  const o = await openDebug({ seed: 5, ship, difficulty: 'recruit' }, opts);
  await naval(o.page, 'freeze');
  if (!opts.touch) await rootFocus(o.page);
  await installC2(o.page);
  return o;
}
async function mouseOnSea(page) {
  const box = await canvasBox(page);
  const x = Math.round(box.left + box.width * 0.5);
  const y = Math.round(box.top + box.height * 0.35);
  await redraw(page, () => page.mouse.move(x, y), 'mouse move');
  return { x, y };
}
function ringProblems(r, fraction, label) {
  const out = [];
  if (!r) return [`${label}: missing`];
  if (Math.abs(r.fraction - fraction) > 1e-6) out.push(`${label}: fraction ${r.fraction}, expected ${fraction}`);
  if (Math.abs((r.end - r.start) - r.fraction * TAU) > 1e-6) out.push(`${label}: end - start ${(r.end - r.start).toFixed(6)}, expected fraction x 2 pi ${(r.fraction * TAU).toFixed(6)}`);
  return out;
}

for (const ship of ['DD', 'BB']) {
  test(`C2.3 [1280x800 mouse, ${ship}] reload ring follows reload every tick after J; ${ship === 'BB' ? 'no special ring' : 'special ring inside it'}; the reticle flashes to 1.3 within 250 ms of game time after the reload ends and is 1 otherwise; the flash holds while frozen`, async () => {
    const { page, context } = await frozen(ship);
    try {
      await mouseOnSea(page);
      const gun = E.SHIP_SPECS[ship].gun;
      await page.keyboard.press('j');
      let { s, d } = await advanceDraw(page, 1);
      assert.ok(s.ships[0].reload > 0, 'setup: J did not fire');
      const p = [];
      let done = null;
      const scales = [];
      for (let i = 0; i < 200; i++) {
        const rel = items(d, 'reloadRing')[0];
        p.push(...ringProblems(rel, 1 - s.ships[0].reload / gun.reload, `tick ${s.tick} reloadRing`));
        const sp = items(d, 'specialRing');
        if (ship === 'BB' && sp.length) p.push(`tick ${s.tick}: specialRing drawn for a BB`);
        if (ship !== 'BB' && (sp.length !== 1 || !(sp[0].r < rel.r))) p.push(`tick ${s.tick}: special ring ${JSON.stringify(sp)} not one ring inside the reload ring (r ${rel && rel.r})`);
        const rt = items(d, 'reticle')[0];
        if (!rt) { p.push(`tick ${s.tick}: no reticle`); break; }
        if (done === null && s.ships[0].reload === 0) done = s.tick;
        if (done === null && Math.abs(rt.scale - 1) > 1e-9) p.push(`tick ${s.tick}: reticle scale ${rt.scale} while reloading`);
        if (done !== null) scales.push([s.tick - done, rt.scale]);
        if (done !== null && s.tick - done === 5) {
          // Frozen for 400 ms of wall time: a redraw must keep the flash (game time, C2.0).
          const before = rt.scale;
          await sleep(400);
          const d2 = await redraw(page, () => page.mouse.move(640, 300), 'mouse move during the flash');
          const after = items(d2, 'reticle')[0];
          if (!after || Math.abs(after.scale - before) > 1e-9) p.push(`flash changed while frozen: ${before} -> ${after && after.scale}`);
          await page.mouse.move(640, 280);
        }
        if (done !== null && s.tick - done >= 24) break;
        ({ s, d } = await advanceDraw(page, 1));
      }
      assert.ok(done !== null, 'setup: reload never reached 0');
      const win = scales.filter(([k]) => k < 15).map(([, v]) => v);
      const late = scales.filter(([k]) => k >= 16);
      const peak = Math.max(...win);
      if (!(peak >= 1.25 && peak <= 1.3 + 1e-9)) p.push(`flash peak ${peak} not in [1.25, 1.3] (scales ${JSON.stringify(scales)})`);
      if (win.some((v) => v < 1 - 1e-9 || v > 1.3 + 1e-9)) p.push(`flash scales outside [1, 1.3]: ${JSON.stringify(win)}`);
      if (late.some(([, v]) => Math.abs(v - 1) > 1e-9)) p.push(`scale not back to 1 from 16 ticks after the reload: ${JSON.stringify(late)}`);
      assert.deepEqual(p.slice(0, 15), [], `${p.length} problems`);
    } finally {
      await closeAll(context);
    }
  });
}

// Use the special, then stop on the frame with one tick of cooldown left; returns { s, d } of that frame.
async function oneTickLeft(page, ship) {
  await naval(page, 'setInput', { gear: 0, rudder: 0, fireAt: null, fireForward: false, special: true });
  await naval(page, 'advance', 1);
  await naval(page, 'setInput', null);
  let s = await getState(page);
  if (!(s.ships[0].specialCd > 0)) throw new Error(`setup: ${ship} special not used`);
  await naval(page, 'advance', Math.round(s.ships[0].specialCd / DT) - 4);
  let d = null;
  for (let i = 0; i < 6; i++) {
    ({ s, d } = await advanceDraw(page, 1));
    if (s.ships[0].specialCd > 0 && s.ships[0].specialCd <= 1.5 * DT) return { s, d };
  }
  throw new Error(`setup: never stopped with one tick of cooldown left (specialCd ${s.ships[0].specialCd})`);
}
const readyAttrs = (page) => page.evaluate(() => {
  const r = window.__gh.root();
  const panel = r.querySelector('[data-hud="special"]');
  const key = r.querySelector('button[data-touch-special]');
  return { panel: panel ? panel.getAttribute('data-ready') : null, key: key ? key.getAttribute('data-ready') : null };
});

for (const ship of ['DD', 'CA']) {
  test(`C2.3 [1280x800 mouse, ${ship}] readiness is specialCd === 0: with one tick left (rounded progress 100) the special ring has ready false and the own-panel meter data-ready "false"; one frame later both say ready`, async () => {
    const { page, context } = await frozen(ship);
    try {
      const cd = E.SPECIAL_COOLDOWN[E.SHIP_SPECS[ship].special];
      let { s, d } = await oneTickLeft(page, ship);
      assert.equal(Math.round((1 - s.ships[0].specialCd / cd) * 100), 100, 'setup: rounded progress is 100 with one tick left');
      const sp = items(d, 'specialRing');
      assert.equal(sp.length, 1, `specialRing items ${JSON.stringify(sp)}`);
      assert.equal(sp[0].ready, false, 'specialRing.ready with one tick of cooldown left');
      assert.ok(Math.abs(sp[0].fraction - (1 - s.ships[0].specialCd / cd)) <= 1e-6, `specialRing.fraction ${sp[0].fraction}`);
      assert.equal((await readyAttrs(page)).panel, 'false', 'own-panel special data-ready with one tick left');
      ({ s, d } = await advanceDraw(page, 1));
      assert.equal(s.ships[0].specialCd, 0, 'setup: cooldown not finished');
      assert.equal(items(d, 'specialRing')[0].ready, true, 'specialRing.ready at specialCd 0');
      assert.equal(items(d, 'specialRing')[0].fraction, 1, 'specialRing.fraction at specialCd 0');
      assert.equal((await readyAttrs(page)).panel, 'true', 'own-panel special data-ready at specialCd 0');
    } finally {
      await closeAll(context);
    }
  });
}

test('C2.3 [812x375 touch, DD] touch special key data-ready is "false" with one tick of cooldown left and "true" at specialCd 0', async () => {
  const { page, context } = await openDebug({ seed: 5, ship: 'DD', difficulty: 'recruit' }, { size: { width: 812, height: 375 }, touch: true });
  try {
    await naval(page, 'freeze');
    await naval(page, 'setInput', { gear: 0, rudder: 0, fireAt: null, fireForward: false, special: true });
    await naval(page, 'advance', 1);
    await naval(page, 'setInput', null);
    let s = await getState(page);
    await naval(page, 'advance', Math.round(s.ships[0].specialCd / DT) - 4);
    for (let i = 0; i < 6; i++) {
      await naval(page, 'advance', 1);
      s = await getState(page);
      if (s.ships[0].specialCd > 0 && s.ships[0].specialCd <= 1.5 * DT) break;
    }
    assert.ok(s.ships[0].specialCd > 0 && s.ships[0].specialCd <= 1.5 * DT, `setup: specialCd ${s.ships[0].specialCd}`);
    assert.equal((await readyAttrs(page)).key, 'false', 'touch special data-ready with one tick left');
    await naval(page, 'advance', 1);
    assert.equal((await getState(page)).ships[0].specialCd, 0);
    assert.equal((await readyAttrs(page)).key, 'true', 'touch special data-ready at specialCd 0');
  } finally {
    await closeAll(context);
  }
});
