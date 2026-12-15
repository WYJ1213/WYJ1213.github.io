// Stage B3, B plan section 4.7 (14:50 UTC) touch controls: idle opacity, pressed opacity, dodge when a ship is
// under a key, reduced motion and the placeShip debug call. Interaction subset (all landscape), DD, seed 6, frozen
// pages; every placeShip is followed by one advance(1) (1 frame; a DD moves about 1 map unit = under 1 px) so an
// implementation that only updates on a step or only in the render loop both refresh. ASCII-only.
// Opacity is the effective opacity of the element (its computed opacity times that of every ancestor), polled
// because of the about 120 ms / 600 ms transitions. Tolerances from the plan: 0.5 +- 0.05 idle, 0.25 +- 0.05 dodge,
// 1 (>= 0.95) pressed.
// Screen <-> map: world = (screen - canvas rect left/top) / getRenderInfo().unitPx (same scale on both axes,
// GB4); every placement is read back from getState() and its screen distance to the key centre is recomputed.
// Before each check all 8 ships are moved to a row around the viewport centre that is more than (key radius + 12
// + 8) px from every key, so no ship (player, friend or visible enemy) is near a key; the check fails at setup
// otherwise.
// Key circles: radius = half the element width (joystick, fire); the special key's dodge circle is not used here
// (box 56, drawn circle 52/48 has no selector), only its centre (a friend placed on it).
// At sizes where the fire key is not over the map (the 16:9 canvas ends above it, e.g. 1366x1024) the fire dodge
// checks are skipped with the measured geometry in the skip message; the friend check on the special key runs.
// Pressed checks need CDP touch (Chromium only, CDP_SKIP on WebKit).
// v16 (review gap a): an enemy with visibility 0 (engine.visibility from getState(), as the page would draw it)
// under the fire key leaves data-dodge "false" (5 reads over about 0.5 s); after it has been swept (visibility
// >= 0.5, the player moved within detection range but outside every key's band) the fire key dodges.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { openDebug, openGame, closeAll, devUrl, naval, getState, ensureLaunched, touchScreen, sizeName, sleep, CDP_SKIP, PROD, E } from './helpers/browser.mjs';
import { INTERACTION, SIZE_CONCURRENCY } from './helpers/devices.mjs';

const SELS = { joystick: '[data-touch-joystick]', fire: 'button[data-touch-fire]', special: 'button[data-touch-special]', pause: 'button[data-action="pause"]' };
const DIM = ['joystick', 'fire', 'special'];
const MARGIN = 12;
const near = (v, want, tol) => typeof v === 'number' && Math.abs(v - want) <= tol;

// Geometry: canvas rect, unitPx, key centres and radii.
async function geom(page) {
  const info = await naval(page, 'getRenderInfo');
  const g = await page.evaluate((sels) => {
    const root = window.__gh.root();
    const c = document.querySelector('canvas[data-naval-canvas]');
    const keys = {};
    for (const [k, s] of Object.entries(sels)) {
      const e = root.querySelector(s);
      if (!e) continue;
      const r = e.getBoundingClientRect();
      keys[k] = { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2, rect: { left: r.left, top: r.top, width: r.width, height: r.height } };
    }
    const cr = c && c.getBoundingClientRect();
    return { canvas: cr && { left: cr.left, top: cr.top, right: cr.right, bottom: cr.bottom, width: cr.width, height: cr.height }, keys, vw: innerWidth, vh: innerHeight };
  }, SELS);
  if (!g.canvas) throw new Error('canvas[data-naval-canvas] missing');
  for (const k of DIM) if (!g.keys[k]) throw new Error(`${SELS[k]} missing`);
  if (!info || typeof info.unitPx !== 'number' || !(info.unitPx > 0)) throw new Error(`getRenderInfo() returned ${JSON.stringify(info)}`);
  return { ...g, u: info.unitPx };
}
const toWorld = (G, p) => ({ x: (p.x - G.canvas.left) / G.u, y: (p.y - G.canvas.top) / G.u });
const toScreen = (G, w) => ({ x: G.canvas.left + w.x * G.u, y: G.canvas.top + w.y * G.u });
// Map points are kept PAD units inside the map: the engine clamps a ship to [radius, size - radius] on a step
// (DD radius 11).
const PAD = 15;
const onMap = (w, pad = PAD) => w.x >= pad && w.x <= 1600 - pad && w.y >= pad && w.y <= 900 - pad;

// placeShip(id, world) then one frame; returns the ship's screen position read back from getState().
async function place(page, G, id, w) {
  await naval(page, 'placeShip', id, w.x, w.y);
  const s0 = (await getState(page)).ships.find((x) => x.id === id);
  if (!s0 || Math.abs(s0.x - w.x) > 1 || Math.abs(s0.y - w.y) > 1) throw new Error(`placeShip(${id}, ${w.x.toFixed(1)}, ${w.y.toFixed(1)}) left the ship at ${s0 ? `(${s0.x.toFixed(1)}, ${s0.y.toFixed(1)})` : 'nowhere'} (4.7 debug)`);
  await naval(page, 'advance', 1);
  const s = (await getState(page)).ships.find((x) => x.id === id);
  return toScreen(G, s);
}

// Move every ship to a row around the viewport centre, away from all keys (radius + 12 + 8 px).
async function clearKeys(page, G) {
  const ships = (await getState(page)).ships;
  const c = toWorld(G, { x: G.vw / 2, y: G.vh / 2 });
  const slots = ships.map((s, i) => ({ id: s.id, x: c.x + (i - (ships.length - 1) / 2) * 40, y: c.y }));
  for (const sl of slots) await naval(page, 'placeShip', sl.id, sl.x, sl.y);
  await naval(page, 'advance', 1);
  const after = (await getState(page)).ships;
  for (const s of after) {
    const p = toScreen(G, s);
    for (const [k, key] of Object.entries(G.keys)) {
      const d = Math.hypot(p.x - key.x, p.y - key.y);
      if (d <= key.r + MARGIN + 8) throw new Error(`setup: ship ${s.id} at screen (${p.x.toFixed(1)}, ${p.y.toFixed(1)}) is ${d.toFixed(1)} px from the ${k} centre (radius ${key.r})`);
    }
  }
  return slots;
}

async function read(page) {
  return page.evaluate((sels) => {
    const root = window.__gh.root();
    const out = {};
    for (const [k, s] of Object.entries(sels)) {
      const e = root.querySelector(s);
      if (!e) { out[k] = null; continue; }
      let eff = 1;
      for (let n = e; n && n.nodeType === 1; n = n.parentElement) eff *= parseFloat(getComputedStyle(n).opacity);
      out[k] = { dodge: e.getAttribute('data-dodge'), pressed: e.getAttribute('data-pressed'), own: parseFloat(getComputedStyle(e).opacity), eff: Math.round(eff * 1000) / 1000 };
    }
    return out;
  }, SELS);
}
const fmt = (r) => Object.entries(r).map(([k, v]) => `${k}: ${v ? `opacity ${v.eff} (own ${v.own}), data-dodge ${JSON.stringify(v.dodge)}, data-pressed ${JSON.stringify(v.pressed)}` : 'missing'}`).join('; ');

// Poll until pred(read) holds; returns the last read and whether it held.
async function until(page, pred, timeout = 3000) {
  const t0 = Date.now();
  let r;
  for (;;) {
    r = await read(page);
    if (pred(r)) return { ok: true, r };
    if (Date.now() - t0 > timeout) return { ok: false, r };
    await sleep(40);
  }
}
const idleOk = (v) => v && v.dodge === 'false' && near(v.eff, 0.5, 0.05);
const dodgeOk = (v) => v && v.dodge === 'true' && near(v.eff, 0.25, 0.05);
const pressedOk = (v) => v && v.pressed === 'true' && v.eff >= 0.95;

async function setup(size, opts = {}) {
  const o = await openDebug({ seed: 6, ship: 'DD' }, { size, touch: true, ...opts });
  try {
    await naval(o.page, 'freeze');
    o.G = await geom(o.page);
    o.slots = await clearKeys(o.page, o.G);
    o.touch = await touchScreen(o.context, o.page);
  } catch (e) {
    await closeAll(o.context);
    throw e;
  }
  return o;
}

// A map point for the player ship near the fire key centre: the centre itself, or (when the centre is off the
// map) the nearest on-map point; null when that is not within radius + 12 - 4 px of the centre.
function underFire(G) {
  const f = G.keys.fire;
  const w = toWorld(G, f);
  const cw = { x: Math.min(1600 - PAD, Math.max(PAD, w.x)), y: Math.min(900 - PAD, Math.max(PAD, w.y)) };
  const p = toScreen(G, cw);
  const d = Math.hypot(p.x - f.x, p.y - f.y);
  return d <= f.r + MARGIN - 4 ? { w: cw, d } : { w: null, d };
}
const geomNote = (G) => `fire centre (${G.keys.fire.x.toFixed(1)}, ${G.keys.fire.y.toFixed(1)}) r ${G.keys.fire.r}, canvas ${G.canvas.left.toFixed(1)}..${G.canvas.right.toFixed(1)} x ${G.canvas.top.toFixed(1)}..${G.canvas.bottom.toFixed(1)}, unitPx ${G.u.toFixed(4)}`;

describe('B3 4.7 touch key opacity and dodge, interaction subset (DD, frozen)', { concurrency: SIZE_CONCURRENCY }, () => {
  for (const size of INTERACTION) {
    const n = sizeName(size);

    it(`B3 4.7 [${n}] idle (no ship near a key): joystick / fire / special data-dodge "false" and opacity 0.5 +- 0.05; pause key not dimmed (opacity >= 0.9) and not dodging`, async () => {
      const { page, context, touch } = await setup(size);
      try {
        const { ok, r } = await until(page, (x) => DIM.every((k) => idleOk(x[k])));
        assert.ok(ok, `after 3 s: ${fmt(r)}`);
        assert.ok(r.pause && r.pause.eff >= 0.9 && r.pause.dodge !== 'true', `pause key: ${fmt({ pause: r.pause })} (4.7: the pause key is unchanged)`);
      } finally {
        await touch.detach();
        await closeAll(context);
      }
    });

    it(`B3 4.7 [${n}] dodge: placeShip the player under the fire key -> fire data-dodge "true", opacity 0.25 +- 0.05, joystick / special stay "false" / 0.5; fire key box, hit test and tap unchanged; moved away -> "false" / 0.5`, async (t) => {
      const { page, context, touch, G, slots } = await setup(size);
      try {
        const target = underFire(G);
        if (!target.w) {
          t.skip(`fire key not over the map at this size (${geomNote(G)}; nearest map point ${target.d.toFixed(1)} px from the centre)`);
          return;
        }
        const p = await place(page, G, 0, target.w);
        const d = Math.hypot(p.x - G.keys.fire.x, p.y - G.keys.fire.y);
        const a = await until(page, (x) => dodgeOk(x.fire) && idleOk(x.joystick) && idleOk(x.special));
        assert.ok(a.ok, `player at screen (${p.x.toFixed(1)}, ${p.y.toFixed(1)}), ${d.toFixed(1)} px from the fire centre (radius ${G.keys.fire.r}): ${fmt(a.r)}`);
        // Only opacity changes: same box, the centre still hits the key, a tap still fires.
        const now = await page.evaluate((s) => {
          const e = window.__gh.root().querySelector(s);
          const r = e.getBoundingClientRect();
          const cx = r.left + r.width / 2;
          const cy = r.top + r.height / 2;
          const hit = document.elementFromPoint(cx, cy);
          return { rect: { left: r.left, top: r.top, width: r.width, height: r.height }, hits: !!hit && (hit === e || e.contains(hit)), pe: getComputedStyle(e).pointerEvents };
        }, SELS.fire);
        for (const k of ['left', 'top', 'width', 'height']) assert.ok(Math.abs(now.rect[k] - G.keys.fire.rect[k]) <= 0.5, `fire key box changed while dodging: ${JSON.stringify(now.rect)} vs ${JSON.stringify(G.keys.fire.rect)}`);
        assert.ok(now.hits && now.pe !== 'none', `fire key centre while dodging: elementFromPoint hits the key ${now.hits}, pointer-events ${now.pe}`);
        const before = await getState(page);
        assert.equal(before.ships[0].reload, 0, 'setup: reload not 0');
        await touch.tap({ x: G.keys.fire.x, y: G.keys.fire.y });
        await sleep(60);
        await naval(page, 'advance', 1);
        const s = await getState(page);
        assert.ok(s.events.some((e) => e.type === 'fire' && e.sourceId === 0), 'a tap on the dodging fire key did not fire (4.7: touch areas unaffected)');
        // Move away.
        const home = slots.find((x) => x.id === 0);
        await place(page, G, 0, home);
        const b = await until(page, (x) => DIM.every((k) => idleOk(x[k])));
        assert.ok(b.ok, `after moving the player away: ${fmt(b.r)}`);
      } finally {
        await touch.detach();
        await closeAll(context);
      }
    });

    it(`B3 4.7 [${n}] dodge margin: player ship centre (radius + 8) px above the fire centre (inside the 12 px band) -> "true"; (radius + 20) px above -> "false"; a friend on the special key centre -> special "true"`, async (t) => {
      const { page, context, touch, G, slots } = await setup(size);
      try {
        const f = G.keys.fire;
        const inW = toWorld(G, { x: f.x, y: f.y - (f.r + MARGIN - 4) });
        const outW = toWorld(G, { x: f.x, y: f.y - (f.r + MARGIN + 8) });
        if (onMap(inW) && onMap(outW)) {
          let p = await place(page, G, 0, inW);
          let a = await until(page, (x) => dodgeOk(x.fire));
          assert.ok(a.ok, `player ${(f.y - p.y).toFixed(1)} px above the fire centre (radius ${f.r}, band to ${f.r + MARGIN}): ${fmt({ fire: a.r.fire })}`);
          p = await place(page, G, 0, outW);
          a = await until(page, (x) => idleOk(x.fire));
          assert.ok(a.ok, `player ${(f.y - p.y).toFixed(1)} px above the fire centre (radius ${f.r}, band to ${f.r + MARGIN}): ${fmt({ fire: a.r.fire })}`);
          await place(page, G, 0, slots.find((x) => x.id === 0));
        } else {
          t.diagnostic(`fire margin points off the map at this size (${geomNote(G)}); margin part not run`);
        }
        const st = await getState(page);
        const friend = st.ships.find((s) => s.team === st.ships[0].team && s.id !== 0 && s.alive);
        assert.ok(friend, 'setup: no living friend');
        const sw = toWorld(G, G.keys.special);
        assert.ok(onMap(sw), `special key centre is off the map (${JSON.stringify(sw)})`);
        await place(page, G, friend.id, sw);
        const b = await until(page, (x) => dodgeOk(x.special) && idleOk(x.joystick));
        assert.ok(b.ok, `friend ${friend.id} on the special key centre: ${fmt(b.r)}`);
        if (!onMap(inW) || !onMap(outW)) t.skip(`fire margin points off the map (${geomNote(G)}); only the friend / special part ran`);
      } finally {
        await touch.detach();
        await closeAll(context);
      }
    });

    it(`B3 4.7 / review gap a [${n}] an enemy with visibility 0 under the fire key does not make it dodge; once the enemy is visible (>= 0.5) the fire key dodges`, async (t) => {
      const { page, context, touch, G } = await setup(size);
      try {
        const target = underFire(G);
        if (!target.w) {
          t.skip(`fire key not over the map at this size (${geomNote(G)})`);
          return;
        }
        // Reds far from every green (top right of the map, > 560 from the green row), then wait until one has
        // visibility 0 (a sweep during setup may have seen them).
        const vis = (st, id) => E.visibility(st, 'green').get(id) || 0;
        let st = await getState(page);
        const reds = st.ships.filter((x) => x.team === 'red' && x.alive).map((x) => x.id);
        let red = null;
        for (let k = 0; k < 12 && red === null; k++) {
          for (const [i, id] of reds.entries()) await naval(page, 'placeShip', id, 1480 - 40 * i, 60);
          await naval(page, 'advance', k ? 30 : 1);
          st = await getState(page);
          red = reds.find((id) => vis(st, id) === 0) ?? null;
        }
        assert.ok(red !== null, `setup: no red ship with visibility 0 (${reds.map((id) => `${id}: ${vis(st, id)}`).join(', ')})`);
        await place(page, G, red, target.w);
        st = await getState(page);
        assert.equal(vis(st, red), 0, `setup: red ${red} became visible under the fire key`);
        for (let i = 0; i < 5; i++) {
          const r = await read(page);
          assert.equal(r.fire && r.fire.dodge, 'false', `hidden red ${red} under the fire key (visibility 0): ${fmt({ fire: r.fire })} (B plan 4.7 / 4.8 item 9: hidden enemies do not trigger a dodge)`);
          await sleep(100);
        }
        // Bring the player within detection range, left of the fire key and outside every key's band.
        const f = G.keys.fire;
        const pw = toWorld(G, { x: f.x - (f.r + MARGIN + 60), y: f.y });
        let seen = 0;
        for (let k = 0; k < 80 && seen < 0.5; k++) {
          await naval(page, 'placeShip', 0, pw.x, pw.y);
          await naval(page, 'placeShip', red, target.w.x, target.w.y);
          await naval(page, 'advance', 5);
          await naval(page, 'placeShip', red, target.w.x, target.w.y);
          await naval(page, 'placeShip', 0, pw.x, pw.y);
          seen = vis(await getState(page), red);
        }
        assert.ok(seen >= 0.5, `setup: red ${red} never became visible (visibility ${seen}) with the player ${Math.round(Math.hypot(pw.x - target.w.x, pw.y - target.w.y))} map units away`);
        await naval(page, 'advance', 1);
        await naval(page, 'placeShip', red, target.w.x, target.w.y);
        await naval(page, 'placeShip', 0, pw.x, pw.y);
        const b = await until(page, (x) => dodgeOk(x.fire));
        assert.ok(b.ok, `visible red ${red} under the fire key: ${fmt({ fire: b.r.fire })}`);
      } finally {
        await touch.detach();
        await closeAll(context);
      }
    });

    it(`B3 4.7 [${n}] pressed (CDP touch): a finger on the joystick / fire / special -> data-pressed "true" and opacity 1; after release back to 0.5; pressed wins over dodge (fire key under the player: 1 while held, 0.25 after release)`, { skip: CDP_SKIP }, async (t) => {
      const { page, context, touch, G } = await setup(size);
      try {
        for (const k of DIM) {
          const c = G.keys[k];
          await touch.start([{ x: c.x, y: c.y, id: 0 }]);
          const a = await until(page, (x) => pressedOk(x[k]), 2000);
          await touch.end();
          assert.ok(a.ok, `${k} held: ${fmt({ [k]: a.r[k] })}`);
          const b = await until(page, (x) => x[k] && x[k].pressed !== 'true' && idleOk(x[k]), 3000);
          assert.ok(b.ok, `${k} released: ${fmt({ [k]: b.r[k] })}`);
        }
        const target = underFire(G);
        if (!target.w) {
          t.skip(`pressed-over-dodge part not run: fire key not over the map (${geomNote(G)})`);
          return;
        }
        await place(page, G, 0, target.w);
        const d0 = await until(page, (x) => dodgeOk(x.fire));
        assert.ok(d0.ok, `fire key under the player: ${fmt({ fire: d0.r.fire })}`);
        await touch.start([{ x: G.keys.fire.x, y: G.keys.fire.y, id: 0 }]);
        const a = await until(page, (x) => pressedOk(x.fire), 2000);
        await touch.end();
        assert.ok(a.ok, `fire held while a ship is under it (pressed wins): ${fmt({ fire: a.r.fire })}`);
        const b = await until(page, (x) => x.fire && x.fire.pressed !== 'true' && dodgeOk(x.fire), 3000);
        assert.ok(b.ok, `fire released, ship still under it: ${fmt({ fire: b.r.fire })}`);
      } finally {
        await touch.detach();
        await closeAll(context);
      }
    });
  }
});

it('B3 4.7 [812x375 touch, prefers-reduced-motion: reduce] idle 0.5 +- 0.05; no opacity transition on the three keys; dodge reaches 0.25 in the same frame data-dodge becomes "true", and 0.5 in the frame it becomes "false"', async () => {
  const { page, context, touch, G, slots } = await setup({ width: 812, height: 375 }, { reducedMotion: 'reduce' });
  try {
    assert.equal(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches), true, 'setup: reduced motion not emulated');
    const idle = await until(page, (x) => DIM.every((k) => idleOk(x[k])));
    assert.ok(idle.ok, `idle: ${fmt(idle.r)}`);
    const tr = await page.evaluate((sels) => {
      const out = {};
      for (const k of ['joystick', 'fire', 'special']) {
        const cs = getComputedStyle(window.__gh.root().querySelector(sels[k]));
        const props = cs.transitionProperty.split(',').map((s) => s.trim());
        const durs = cs.transitionDuration.split(',').map((s) => parseFloat(s) * (s.trim().endsWith('ms') ? 0.001 : 1));
        out[k] = props.map((p, i) => [p, durs[i % durs.length]]).filter(([p, d]) => (p === 'opacity' || p === 'all') && d > 0);
      }
      return out;
    }, SELS);
    for (const k of DIM) assert.deepEqual(tr[k], [], `${k}: opacity transition under reduced motion: ${JSON.stringify(tr[k])}`);
    const target = underFire(G);
    assert.ok(target.w, `fire key not over the map at 812x375 (${geomNote(G)})`);
    // placeShip + advance(1), then watch animation frames: the first frame with data-dodge "true" must already
    // show 0.25 (a transition would still be near 0.5).
    const flip = (w) => page.evaluate(([w, sel]) => new Promise((resolve) => {
      const e = window.__gh.root().querySelector(sel);
      const want = w.want;
      window.__naval.placeShip(0, w.x, w.y);
      window.__naval.advance(1);
      const t0 = performance.now();
      const look = () => {
        let eff = 1;
        for (let n = e; n && n.nodeType === 1; n = n.parentElement) eff *= parseFloat(getComputedStyle(n).opacity);
        const d = e.getAttribute('data-dodge');
        if (d === want) return resolve({ dodge: d, eff, ms: performance.now() - t0 });
        if (performance.now() - t0 > 3000) return resolve({ dodge: d, eff, timeout: true });
        requestAnimationFrame(look);
      };
      look();
    }), [w, SELS.fire]);
    const on = await flip({ ...target.w, want: 'true' });
    assert.ok(!on.timeout && near(on.eff, 0.25, 0.05), `first frame with data-dodge "true": ${JSON.stringify(on)}`);
    const home = slots.find((x) => x.id === 0);
    const off = await flip({ x: home.x, y: home.y, want: 'false' });
    assert.ok(!off.timeout && near(off.eff, 0.5, 0.05), `first frame with data-dodge "false": ${JSON.stringify(off)}`);
  } finally {
    await touch.detach();
    await closeAll(context);
  }
});

it('B3 4.7 placeShip exists only with debug=1: a function on /harbour/?debug=1 of the test build, absent there without debug and on /harbour/ of the production build (debug=1 ignored)', async () => {
  const d = await openDebug({ seed: 6, ship: 'DD' }, { size: { width: 812, height: 375 }, touch: true });
  try {
    assert.equal(await d.page.evaluate(() => typeof (window.__naval && window.__naval.placeShip)), 'function', 'debug page: window.__naval.placeShip');
  } finally {
    await closeAll(d.context);
  }
  for (const [path, prod] of [[devUrl({ launch: 1, seed: 6, ship: 'DD' }), false], [`${PROD}?seed=6&ship=DD&launch=1&debug=1`, true]]) {
    const o = await openGame({ path, prod, size: { width: 812, height: 375 }, touch: true });
    try {
      await ensureLaunched(o.page);
      await sleep(500);
      assert.equal(await o.page.evaluate(() => typeof (window.__naval && window.__naval.placeShip)), 'undefined', `${prod ? 'production' : 'test'} build ${path}: window.__naval.placeShip`);
    } finally {
      await closeAll(o.context);
    }
  }
});
