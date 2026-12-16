// Stage C2, plan C v3.9 C2.4 (lead diamonds, click snap, touch drag snap, Aim assist switch) and the C2.0
// visibility rule (only visibility(state, 'green') > 0 counts; the render's fading contact memory does not).
// Expectations come from the engine on getState(): diamonds = alive red ships with visibility > 0 inside the player's
// gun range, each at aimPoint(state, 0, id) in canvas-local CSS px (0.5 px); the dashed line joins the diamond and
// the ship (one end within 12 px of the diamond, the other within 20 px of the ship, both within 1 px of the line).
// Snap (Aim assist On): a click / sea tap picks, among visible in-range enemies, the one with the smallest
// min(distance to its diamond, distance to its ship) if <= 40 CSS px (ties: smaller id) and fires at its aimPoint;
// a touch fire-key drag picks the enemy whose diamond is nearest the aim segment (ship -> range), ignoring enemies
// with a negative projection (behind), if <= 40 CSS px. Shots are checked by replaying the state read before the
// input with the expected fireAt (headings within 1e-6 rad for aimPoint, half a CSS pixel for a click point).
// Geometry uses margins: snap cases at <= 30 px, no-snap cases at >= 46 px.
// Aim assist: a menu button whose text contains "Aim assist"; its state is aria-pressed, else aria-checked, else
// the text On / Off; default On; persisted under localStorage "naval-aim-assist"; storage read failure, write
// failure and an unreadable value mean On (no pageerror). Off: no diamonds and no snap; J still fires.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDebug, openGame, closeAll, naval, getState, rootFocus, waitPhase, ensureLaunched, devUrl, E, sleep } from './helpers/browser.mjs';
import { clicks, ACT } from './helpers/menu.mjs';
import { centreOf } from './helpers/touch.mjs';
import {
  advanceDraw, items, canvasBox, toLocal, toClient, clientToWorld, dist, diamondTargets, makeSeen, placeLeadAt, parkReds,
  installC2, installSyn, syn, shellProblems, input, AIM_KEY, angleOff,
} from './helpers/c2.mjs';
import { loadGameCopy, stringLeaves } from './helpers/copy_expected.mjs';

const EXACT = 1e-6;

async function frozen(ship, extra = {}, opts = {}) {
  const o = await openDebug({ seed: 5, ship, difficulty: 'recruit', ...extra }, opts);
  await naval(o.page, 'freeze');
  if (!opts.touch) await rootFocus(o.page);
  await installC2(o.page);
  return o;
}
async function reloadOut(page) {
  for (let i = 0; i < 60; i++) {
    const s = await getState(page);
    if (s.ships[0].reload === 0) return;
    await naval(page, 'advance', 5);
  }
  throw new Error('setup: reload never finished');
}
function diamondProblems(d, s, box, label) {
  const out = [];
  const want = diamondTargets(s);
  const got = items(d, 'diamond');
  const ids = got.map((x) => x.targetId).sort((a, b) => a - b);
  if (JSON.stringify(ids) !== JSON.stringify(want)) out.push(`${label}: diamond targets ${JSON.stringify(ids)}, expected ${JSON.stringify(want)} (visibility ${JSON.stringify([...E.visibility(s, 'green')].filter(([k]) => s.ships[k].team === 'red'))})`);
  for (const g of got) {
    const a = E.aimPoint(s, 0, g.targetId);
    if (!a) continue;
    const L = toLocal(box, a);
    const S = toLocal(box, s.ships[g.targetId]);
    if (dist(g, L) > 0.5) out.push(`${label}: diamond ${g.targetId} at (${g.x.toFixed(2)}, ${g.y.toFixed(2)}), aimPoint at (${L.x.toFixed(2)}, ${L.y.toFixed(2)})`);
    const ends = [g.lineFrom, g.lineTo];
    const ok = (dEnd, sEnd) => dist(dEnd, L) <= 12 && dist(sEnd, S) <= 20;
    if (!(ok(ends[0], ends[1]) || ok(ends[1], ends[0]))) out.push(`${label}: diamond ${g.targetId} line ${JSON.stringify(ends)} does not join the diamond ${JSON.stringify(L)} and the ship ${JSON.stringify(S)}`);
    const len = dist(L, S);
    if (len > 2) for (const e of ends) {
      const cross = Math.abs((S.x - L.x) * (e.y - L.y) - (S.y - L.y) * (e.x - L.x)) / len;
      if (cross > 1) out.push(`${label}: diamond ${g.targetId} line end ${JSON.stringify(e)} is ${cross.toFixed(2)} px off the diamond-ship line`);
    }
  }
  return out;
}

test('C2.4 / C2.0 [1280x800 mouse, CA] diamonds: exactly the visible in-range enemies at their aimPoint, with a line to the ship; a fading enemy (0 < visibility < 1) keeps its diamond; at visibility 0 (the render still fades its contact) it has none', async () => {
  const { page, context } = await frozen('CA');
  try {
    const box = await canvasBox(page);
    let s = await getState(page);
    const red = s.ships.find((q) => q.team === 'red' && q.alive && ['DD', 'CA', 'SS'].includes(q.cls));
    assert.ok(red, 'setup: no red DD, CA or SS in this lineup');
    await parkReds(page, [red.id]);
    const P = { x: 800, y: 450 };
    await naval(page, 'placeShip', 0, P.x, P.y);
    await makeSeen(page, red.id, P);
    const p = [];
    let fading = 0, gone = 0, goneSince = null;
    for (let i = 0; i < 40; i++) {
      await naval(page, 'placeShip', 0, P.x, P.y);
      await naval(page, 'placeShip', red.id, P.x + 500, P.y);
      const r = await advanceDraw(page, 10);
      s = r.s;
      const v = E.visibility(s, 'green').get(red.id) || 0;
      if (v > 0 && v < 1) fading++;
      if (v === 0) { gone++; if (goneSince === null) goneSince = s.tick; }
      p.push(...diamondProblems(r.d, s, box, `tick ${s.tick} (enemy ${red.id} visibility ${v.toFixed(3)})`));
      if (goneSince !== null && s.tick - goneSince >= 60) break;
    }
    assert.ok(fading >= 3, `setup: only ${fading} samples with the enemy fading (0 < visibility < 1)`);
    assert.ok(gone >= 3, `setup: only ${gone} samples with the enemy at visibility 0`);
    assert.deepEqual(p.slice(0, 12), [], `${p.length} problems`);
  } finally {
    await closeAll(context);
  }
});

// ---------- mouse click snap ----------
// Player CA at (800, 450); n red ships brought up to speed far away, then seen next to the player; the rest parked.
async function clickSetup(page, n) {
  const s0 = await getState(page);
  const reds = s0.ships.filter((q) => q.team === 'red' && q.alive).slice(0, n);
  await parkReds(page, reds.map((q) => q.id));
  // Let the enemies pick up speed so that their lead points sit away from the hulls.
  await naval(page, 'advance', 150);
  await naval(page, 'placeShip', 0, 800, 450);
  await makeSeen(page, reds.map((q) => q.id), { x: 800, y: 450 });
  await naval(page, 'placeShip', 0, 800, 450);
  return reds.map((q) => q.id);
}
// Before every click: gun reloaded, enemies seen again on the last step (placed next to the player for one step).
async function refresh(page, ids) {
  await reloadOut(page);
  await naval(page, 'placeShip', 0, 800, 450);
  await makeSeen(page, ids, { x: 800, y: 450 });
  await naval(page, 'placeShip', 0, 800, 450);
}
async function clickAndCheck(page, box, client, fireAt, tol, label) {
  const before = await getState(page);
  if (!before.ships[0].alive) throw new Error(`setup (${label}): the player ship was sunk`);
  await page.mouse.click(client.x, client.y);
  await naval(page, 'advance', 1);
  const after = await getState(page);
  return shellProblems(before, after, input({ fireAt }), tol, label);
}
const pxTol = (box, s, world) => Math.atan2(0.5 / box.ux, Math.max(1, dist(s.ships[0], world)));
const roundC = (c) => ({ x: Math.round(c.x), y: Math.round(c.y) });
const leadGeom = (box, s, id) => {
  const D = toClient(box, E.aimPoint(s, 0, id));
  const S = toClient(box, s.ships[id]);
  const off = dist(D, S);
  return { D, S, off, u: off > 0 ? { x: (D.x - S.x) / off, y: (D.y - S.y) / off } : { x: 1, y: 0 } };
};
// Place enemy `id` around (x, y) so that its lead point is >= 18 px from its hull (tries a few spots).
async function placeWithLead(page, box, id, spots) {
  for (const [x, y] of spots) {
    await naval(page, 'placeShip', id, x, y);
    const s = await getState(page);
    const g = leadGeom(box, s, id);
    if (g.off >= 18) return { s, g };
  }
  const s = await getState(page);
  throw new Error(`setup: lead point of enemy ${id} stays within 18 px of its hull (${leadGeom(box, s, id).off.toFixed(1)} px; speed ${s.ships[id].speed.toFixed(1)})`);
}
const SPOTS = [[1180, 380], [1180, 520], [800, 100], [800, 800], [430, 450]];

test('C2.4 [1440x900 mouse, CA] click snap: 28 px beyond the diamond (>= 46 px from the hull) -> aimPoint; 28 px behind the hull (>= 46 px from the diamond) -> aimPoint', async () => {
  const { page, context, errors } = await frozen('CA', {}, { size: { width: 1440, height: 900 } });
  try {
    const box = await canvasBox(page);
    const [a] = await clickSetup(page, 1);
    const p = [];
    let { s, g } = await placeWithLead(page, box, a, SPOTS);
    let c = roundC({ x: g.D.x + g.u.x * 28, y: g.D.y + g.u.y * 28 });
    assert.ok(dist(c, g.D) <= 30 && dist(c, g.S) >= 46, `setup (a): ${dist(c, g.D).toFixed(1)} / ${dist(c, g.S).toFixed(1)} px`);
    p.push(...(await clickAndCheck(page, box, c, E.aimPoint(s, 0, a), EXACT, '(a) near the diamond')));
    await refresh(page, [a]);
    ({ s, g } = await placeWithLead(page, box, a, SPOTS));
    c = roundC({ x: g.S.x - g.u.x * 28, y: g.S.y - g.u.y * 28 });
    assert.ok(dist(c, g.S) <= 30 && dist(c, g.D) >= 46, `setup (b): ${dist(c, g.S).toFixed(1)} / ${dist(c, g.D).toFixed(1)} px`);
    p.push(...(await clickAndCheck(page, box, c, E.aimPoint(s, 0, a), EXACT, '(b) near the hull')));
    assert.deepEqual(p, []);
    assert.deepEqual(errors, []);
  } finally {
    await closeAll(context);
  }
});

test('C2.4 / C2.0 [1440x900 mouse, CA] no snap: a click >= 46 px from both the diamond and the hull fires at the click point; a click on an enemy at visibility 0 fires at the click point; a later click on a visible hull snaps', async () => {
  const { page, context, errors } = await frozen('CA', {}, { size: { width: 1440, height: 900 } });
  try {
    const box = await canvasBox(page);
    const ids = await clickSetup(page, 2);
    const [a, b] = ids;
    const p = [];
    let { s, g } = await placeWithLead(page, box, a, SPOTS);
    const mid = { x: (g.D.x + g.S.x) / 2, y: (g.D.y + g.S.y) / 2 };
    let c = roundC({ x: mid.x - g.u.y * 50, y: mid.y + g.u.x * 50 });
    assert.ok(dist(c, g.S) >= 46 && dist(c, g.D) >= 46, `setup (c): ${dist(c, g.S).toFixed(1)} / ${dist(c, g.D).toFixed(1)} px`);
    let w = clientToWorld(box, c);
    p.push(...(await clickAndCheck(page, box, c, w, pxTol(box, s, w), '(c) 46 px away: no snap')));
    // Enemy b out of sight long enough for visibility 0, then put under the click (no step).
    await naval(page, 'placeShip', b, 1550, 870);
    for (let i = 0; i < 25; i++) {
      await naval(page, 'placeShip', b, 1550, 870);
      await naval(page, 'advance', 10);
      s = await getState(page);
      if ((E.visibility(s, 'green').get(b) || 0) === 0 && s.ships[0].reload === 0) break;
    }
    assert.equal(E.visibility(s, 'green').get(b) || 0, 0, 'setup (f): enemy b never reached visibility 0');
    await naval(page, 'placeShip', 0, 800, 450);
    await naval(page, 'placeShip', b, 1050, 330);
    s = await getState(page);
    c = roundC(toClient(box, s.ships[b]));
    w = clientToWorld(box, c);
    p.push(...(await clickAndCheck(page, box, c, w, pxTol(box, s, w), '(f) enemy at visibility 0 under the click')));
    // Positive control in the same page: seen again, a click on its hull snaps.
    await refresh(page, [b]);
    await naval(page, 'placeShip', b, 1050, 330);
    s = await getState(page);
    c = roundC(toClient(box, s.ships[b]));
    p.push(...(await clickAndCheck(page, box, c, E.aimPoint(s, 0, b), EXACT, 'visible again: click on the hull')));
    assert.deepEqual(p, []);
    assert.deepEqual(errors, []);
  } finally {
    await closeAll(context);
  }
});

test('C2.4 [1440x900 mouse, CA] two candidates: the nearer one wins even with the larger id; both stacked exactly under the click (distance 0) -> the smaller id', async () => {
  const { page, context, errors } = await frozen('CA', {}, { size: { width: 1440, height: 900 } });
  try {
    const box = await canvasBox(page);
    const ids = await clickSetup(page, 2);
    const hi = Math.max(...ids), lo = Math.min(...ids);
    const p = [];
    const cc = roundC(toClient(box, { x: 1080, y: 520 }));
    const wc = clientToWorld(box, cc);
    let s = null;
    let ok = false;
    const dmin = (st, id) => Math.min(dist(cc, toClient(box, st.ships[id])), dist(cc, toClient(box, E.aimPoint(st, 0, id))));
    for (const ang of [0, Math.PI / 2, Math.PI, -Math.PI / 2, Math.PI / 4, -3 * Math.PI / 4]) {
      await naval(page, 'placeShip', hi, wc.x + (Math.cos(ang) * 12) / box.ux, wc.y + (Math.sin(ang) * 12) / box.uy);
      await naval(page, 'placeShip', lo, wc.x - (Math.cos(ang) * 28) / box.ux, wc.y - (Math.sin(ang) * 28) / box.uy);
      s = await getState(page);
      if (dmin(s, hi) <= 13 && dmin(s, lo) >= 17 && dmin(s, lo) <= 30) { ok = true; break; }
    }
    assert.ok(ok, `setup (d): distances ${dmin(s, hi).toFixed(1)} / ${dmin(s, lo).toFixed(1)}`);
    p.push(...(await clickAndCheck(page, box, cc, E.aimPoint(s, 0, hi), EXACT, '(d) nearer candidate (larger id)')));
    await refresh(page, ids);
    await naval(page, 'placeShip', hi, wc.x, wc.y);
    await naval(page, 'placeShip', lo, wc.x, wc.y);
    s = await getState(page);
    p.push(...(await clickAndCheck(page, box, cc, E.aimPoint(s, 0, lo), EXACT, '(e) tie at distance 0 -> smaller id')));
    assert.deepEqual(p, []);
    assert.deepEqual(errors, []);
  } finally {
    await closeAll(context);
  }
});

// ---------- touch fire-key drag snap (synthetic pointers, both engines) ----------
// Drag the fire key from its centre 60 px toward `angle` (screen), hold 250 ms, release there.
async function dragFire(page, fire, angle) {
  const end = { x: Math.round(fire.x + Math.cos(angle) * 60), y: Math.round(fire.y + Math.sin(angle) * 60) };
  await syn(page, 'down', 21, Math.round(fire.x), Math.round(fire.y));
  for (let k = 1; k <= 4; k++) await syn(page, 'move', 21, Math.round(fire.x + ((end.x - fire.x) * k) / 4), Math.round(fire.y + ((end.y - fire.y) * k) / 4));
  await sleep(250);
  await syn(page, 'up', 21, end.x, end.y);
  return Math.atan2(end.y - Math.round(fire.y), end.x - Math.round(fire.x));
}
async function touchSetup(page, n) {
  const s0 = await getState(page);
  const reds = s0.ships.filter((q) => q.team === 'red' && q.alive).slice(0, n).map((q) => q.id);
  await parkReds(page, reds);
  await naval(page, 'advance', 150);
  // Player in the upper middle (clear of the keys), heading kept.
  await naval(page, 'placeShip', 0, 700, 300);
  await makeSeen(page, reds, { x: 700, y: 300 });
  await naval(page, 'placeShip', 0, 700, 300);
  return reds;
}
const ANGLE = (20 * Math.PI) / 180; // aim a little below the horizon, to the right

test('C2.4 [812x375 touch, DD, synthetic pointers] fire-key drag snap: a diamond 20 px from the aim segment -> aimPoint; 55 px -> along the drag; 25 px behind the ship on the line -> along the drag; two diamonds 8 and 24 px off -> the nearer (larger id)', async () => {
  const { page, context, errors } = await frozen('DD', {}, { size: { width: 812, height: 375 }, touch: true });
  try {
    await installSyn(page);
    const box = await canvasBox(page);
    const fire = await centreOf(page, 'button[data-touch-fire]');
    assert.ok(fire, 'setup: fire key missing');
    const ids = await touchSetup(page, 2);
    const [a, b] = ids;
    const p = [];
    const R = E.SHIP_SPECS.DD.gun.range;
    // Target point for a diamond: `along` world units ahead on the drag line, `perp` CSS px to its side (+ = clockwise).
    const spot = (s, along, perpPx) => ({
      x: s.ships[0].x + Math.cos(ANGLE) * along - Math.sin(ANGLE) * (perpPx / box.ux),
      y: s.ships[0].y + Math.sin(ANGLE) * along + Math.cos(ANGLE) * (perpPx / box.ux),
    });
    const perpOf = (s, id) => {
      const D = toLocal(box, E.aimPoint(s, 0, id));
      const S = toLocal(box, s.ships[0]);
      const t = (D.x - S.x) * Math.cos(ANGLE) + (D.y - S.y) * Math.sin(ANGLE);
      return { t, d: Math.abs(-(D.x - S.x) * Math.sin(ANGLE) + (D.y - S.y) * Math.cos(ANGLE)) };
    };
    const fresh = async () => {
      await reloadOut(page);
      await naval(page, 'placeShip', 0, 700, 300);
      await makeSeen(page, ids, { x: 700, y: 300 });
      await naval(page, 'placeShip', 0, 700, 300);
      await naval(page, 'placeShip', b, 1500, 880);
    };
    const run = async (label, wantId) => {
      const before = await getState(page);
      const ang = await dragFire(page, fire, ANGLE);
      await naval(page, 'advance', 1);
      const after = await getState(page);
      const fireAt = wantId === null ? { x: before.ships[0].x + Math.cos(ang) * R, y: before.ships[0].y + Math.sin(ang) * R } : E.aimPoint(before, 0, wantId);
      p.push(...shellProblems(before, after, input({ fireAt }), wantId === null ? Math.atan2(1, 60) : EXACT, label));
    };
    // (a) 20 px off the segment -> snap.
    await fresh();
    let s = await getState(page);
    ({ s } = await placeLeadAt(page, a, spot(s, 250, 20)));
    let g = perpOf(s, a);
    assert.ok(g.t > 0 && g.d <= 30, `setup (a): projection ${g.t.toFixed(1)}, distance ${g.d.toFixed(1)}`);
    await run('(a) 20 px from the segment', a);
    // (b) 55 px off -> no snap.
    await fresh();
    s = await getState(page);
    ({ s } = await placeLeadAt(page, a, spot(s, 250, 55)));
    g = perpOf(s, a);
    assert.ok(g.d >= 46, `setup (b): distance ${g.d.toFixed(1)}`);
    await run('(b) 55 px from the segment', null);
    // (c) behind the ship, on the line: projection negative, 25 px from the ship -> no snap.
    await fresh();
    s = await getState(page);
    ({ s } = await placeLeadAt(page, a, { x: s.ships[0].x - Math.cos(ANGLE) * (25 / box.ux), y: s.ships[0].y - Math.sin(ANGLE) * (25 / box.ux) }));
    g = perpOf(s, a);
    assert.ok(g.t < -15 && g.d <= 3, `setup (c): projection ${g.t.toFixed(1)}, distance ${g.d.toFixed(1)}`);
    await run('(c) behind the ship', null);
    // (d) two diamonds: the larger id 8 px off, the smaller 24 px off -> the larger id.
    const hi = Math.max(a, b), lo = Math.min(a, b);
    await fresh();
    s = await getState(page);
    await placeLeadAt(page, hi, spot(s, 200, 8));
    ({ s } = await placeLeadAt(page, lo, spot(s, 300, -24)));
    const gh = perpOf(s, hi), gl = perpOf(s, lo);
    assert.ok(gh.d <= 10 && gl.d >= 20 && gl.d <= 30, `setup (d): ${gh.d.toFixed(1)} / ${gl.d.toFixed(1)}`);
    await run('(d) nearer diamond (larger id)', hi);
    assert.deepEqual(p, []);
    assert.deepEqual(errors, []);
  } finally {
    await closeAll(context);
  }
});

test('C2.4 [812x375 touch, DD, synthetic pointer] a tap on the sea 20 px from a diamond snaps to aimPoint (sea taps follow the click rule)', async () => {
  const { page, context } = await frozen('DD', {}, { size: { width: 812, height: 375 }, touch: true });
  try {
    await installSyn(page);
    const box = await canvasBox(page);
    const [a] = await touchSetup(page, 1);
    await reloadOut(page);
    await naval(page, 'placeShip', 0, 700, 300);
    await makeSeen(page, [a], { x: 700, y: 300 });
    await naval(page, 'placeShip', 0, 700, 300);
    await naval(page, 'placeShip', a, 700 + 260, 300 + 40);
    const s = await getState(page);
    const D = toClient(box, E.aimPoint(s, 0, a));
    const S = toClient(box, s.ships[a]);
    const off = dist(D, S);
    const u = off > 1 ? { x: (D.x - S.x) / off, y: (D.y - S.y) / off } : { x: 0, y: -1 };
    const c = roundC({ x: D.x + u.x * 20, y: D.y + u.y * 20 });
    assert.ok(dist(c, D) <= 21, 'setup: tap point');
    const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y) === document.querySelector('canvas[data-naval-canvas]'), [c.x, c.y]);
    assert.ok(hit, 'setup: tap point is not on the canvas');
    await syn(page, 'down', 22, c.x, c.y);
    await syn(page, 'up', 22, c.x, c.y);
    await naval(page, 'advance', 1);
    assert.deepEqual(shellProblems(s, await getState(page), input({ fireAt: E.aimPoint(s, 0, a) }), EXACT, 'sea tap near a diamond'), []);
  } finally {
    await closeAll(context);
  }
});

// ---------- Aim assist switch ----------
const aimButton = (page) => page.evaluate(() => {
  const bs = [...window.__gh.root().querySelectorAll('button, [role="switch"], input[type="checkbox"]')].filter((b) => /Aim assist/.test(b.textContent || b.getAttribute('aria-label') || ''));
  if (bs.length !== 1) return { count: bs.length };
  const b = bs[0];
  const ap = b.getAttribute('aria-pressed');
  const ac = b.getAttribute('aria-checked');
  const t = (b.textContent || '').replace(/\s+/g, ' ');
  const on = ap !== null ? ap === 'true' : ac !== null ? ac === 'true' : /\bOff\b/.test(t) ? false : /\bOn\b/.test(t) ? true : null;
  b.setAttribute('data-c2-aim', '1');
  return { count: 1, on, text: t.trim() };
});
async function menuPage(storageScript = null, size = { width: 1280, height: 800 }) {
  const o = await openGame({ path: devUrl({ seed: 5, launch: 1, debug: 1 }), size, storage: storageScript });
  await ensureLaunched(o.page);
  await waitPhase(o.page, 'menu', 5000);
  await installC2(o.page);
  return o;
}

test('C2.4 GAME_COPY holds the Aim assist switch text', async () => {
  const C = await loadGameCopy();
  assert.ok(stringLeaves(C).some((t) => /Aim assist/.test(t)), 'no GAME_COPY text contains "Aim assist"');
});

test('C2.4 [1280x800 mouse] Aim assist: default On; clicking toggles Off and stores naval-aim-assist; a reload keeps Off; Off -> no diamonds and no click snap while J still fires; On again after a toggle and a reload', async () => {
  const o = await menuPage();
  try {
    let a = await aimButton(o.page);
    assert.equal(a.count, 1, 'one Aim assist control in the menu');
    assert.equal(a.on, true, `default state: ${JSON.stringify(a)}`);
    await o.page.click('[data-c2-aim]');
    a = await aimButton(o.page);
    assert.equal(a.on, false, 'after one click');
    const stored = await o.page.evaluate((k) => localStorage.getItem(k), AIM_KEY);
    assert.ok(stored !== null, `localStorage ${AIM_KEY} not written`);
    await o.page.reload({ waitUntil: 'load' });
    await ensureLaunched(o.page);
    await waitPhase(o.page, 'menu', 5000);
    await installC2(o.page);
    assert.equal((await aimButton(o.page)).on, false, 'Off after a reload');
    // A match with Aim assist Off.
    await clicks(o.page, [ACT('start')]);
    await waitPhase(o.page, 'playing', 5000);
    await naval(o.page, 'freeze');
    await rootFocus(o.page);
    const box = await canvasBox(o.page);
    const [id] = await clickSetup(o.page, 1);
    await naval(o.page, 'placeShip', id, 800 + 250, 450 + 60);
    await reloadOut(o.page);
    let { s, d } = await advanceDraw(o.page, 1);
    assert.ok(diamondTargets(s).includes(id), 'setup: the enemy is not a diamond candidate');
    assert.deepEqual(items(d, 'diamond'), [], 'diamonds drawn with Aim assist Off');
    const c = roundC(toClient(box, s.ships[id]));
    const w = clientToWorld(box, c);
    assert.deepEqual(await clickAndCheck(o.page, box, c, w, pxTol(box, s, w), 'Off: click on the hull'), []);
    await reloadOut(o.page);
    s = await getState(o.page);
    await o.page.keyboard.press('j');
    await naval(o.page, 'advance', 1);
    assert.deepEqual(shellProblems(s, await getState(o.page), input({ fireForward: true }), 1e-6, 'Off: J'), []);
    // Back to the menu, On again, reload keeps On.
    await o.page.keyboard.press('Escape');
    await waitPhase(o.page, 'paused', 3000);
    await clicks(o.page, [`[data-pause] ${ACT('quit')}`]);
    await waitPhase(o.page, 'menu', 3000);
    await aimButton(o.page);
    await o.page.click('[data-c2-aim]');
    assert.equal((await aimButton(o.page)).on, true, 'On after a second click');
    await o.page.reload({ waitUntil: 'load' });
    await ensureLaunched(o.page);
    await waitPhase(o.page, 'menu', 5000);
    await installC2(o.page);
    assert.equal((await aimButton(o.page)).on, true, 'On after a reload');
  } finally {
    await closeAll(o.context);
  }
});

const THROW_GET = `(() => { const g = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { if (k === '${AIM_KEY}') throw new Error('blocked'); return g.call(this, k); }; })();`;
const THROW_SET = `(() => { const s = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === '${AIM_KEY}') throw new Error('blocked'); return s.call(this, k, v); }; })();`;
const GARBAGE = `(() => { try { if (!sessionStorage.getItem('c2-g')) { localStorage.setItem('${AIM_KEY}', '%%garbage%%'); sessionStorage.setItem('c2-g', '1'); } } catch (e) {} })();`;
for (const [name, script] of [['getItem throws', THROW_GET], ['setItem throws', THROW_SET], ['an unreadable stored value', GARBAGE]]) {
  test(`C2.4 [1280x800 mouse] Aim assist with ${name}: the menu shows On, no pageerror; a click still toggles it to Off in memory`, async () => {
    const o = await menuPage(script);
    try {
      let a = await aimButton(o.page);
      assert.equal(a.count, 1, 'one Aim assist control in the menu');
      assert.equal(a.on, true, `state: ${JSON.stringify(a)}`);
      await o.page.click('[data-c2-aim]');
      await sleep(100);
      a = await aimButton(o.page);
      assert.equal(a.on, false, 'after a click');
      assert.deepEqual(o.errors, []);
    } finally {
      await closeAll(o.context);
    }
  });
}
