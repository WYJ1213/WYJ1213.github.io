// GT4 (G3, G5) movement: gears, speed, turning, islands, world edge, ship overlap. ASCII-only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { E, inp, ship, spec, isolate, setIslands, pin, refill, findMatch } from './helpers/scenario.mjs';
import { mulberry32Ref, wrapAngle, strictlyInside, islandCircle, bearing } from './helpers/geom.mjs';

const EPS = 1e-9;
const FAR = { x: 1560, y: 860 };

// Player (id 0) plus one red ship pinned in a far corner so the match cannot end; no islands.
function openWater(playerClass, seed = 1) {
  const st = E.createMatch({ seed, playerClass, difficulty: 'recruit' });
  isolate(st, [0, 4]);
  setIslands(st, []);
  return st;
}

const between = (v, a, b) => v >= Math.min(a, b) - EPS && v <= Math.max(a, b) + EPS;

test('GT4 gear: starts at 2, +1/-1 moves one gear per step, clamped to 0..3, 0 keeps it', () => {
  const st = openWater('DD');
  const p = ship(st, 0);
  assert.equal(p.gear, 2);
  const seq = [[1, 3], [1, 3], [0, 3], [-1, 2], [-1, 1], [-1, 0], [-1, 0], [-1, 0], [0, 0], [1, 1], [1, 2]];
  for (const [g, want] of seq) {
    pin(ship(st, 4), FAR.x, FAR.y);
    p.x = 800;
    p.y = 450;
    E.step(st, inp({ gear: g }));
    assert.equal(p.gear, want, `after gear input ${g}`);
  }
});

test('GT4 speed: approaches GEARS[gear]*maxSpeed, never overshoots, |dv| <= accel*DT per frame, then holds (each player class, each gear)', () => {
  for (const cls of ['DD', 'CA', 'BB']) {
    for (const g of [0, 1, 2, 3]) {
      const st = openWater(cls);
      const p = ship(st, 0);
      const sp = spec(p);
      const target = E.GEARS[g] * sp.maxSpeed;
      const n = Math.ceil((sp.maxSpeed * 1.5) / sp.accel / E.DT) + 30;
      let pending = g - 2;
      for (let f = 0; f < n; f++) {
        pin(ship(st, 4), FAR.x, FAR.y);
        p.x = 800;
        p.y = 450;
        refill(p);
        const v0 = p.speed;
        const g0 = p.gear;
        const gi = pending > 0 ? 1 : pending < 0 ? -1 : 0;
        pending -= gi;
        E.step(st, inp({ gear: gi }));
        const v1 = p.speed;
        assert.ok(Math.abs(v1 - v0) <= sp.accel * E.DT + EPS, `${cls} gear ${g} frame ${f}: |dv| ${Math.abs(v1 - v0)} > accel*DT`);
        const tNew = E.GEARS[p.gear] * sp.maxSpeed;
        const tOld = E.GEARS[g0] * sp.maxSpeed;
        assert.ok(between(v1, v0, tNew) || between(v1, v0, tOld), `${cls} gear ${g} frame ${f}: speed ${v0} -> ${v1} not toward target ${tNew}`);
      }
      assert.equal(p.gear, g);
      assert.ok(Math.abs(p.speed - target) <= 1e-6, `${cls} gear ${g}: speed ${p.speed} did not reach ${target}`);
    }
  }
});

test('GT4 turning: rudder +1 turns clockwise (heading up), -1 counter-clockwise, 0 keeps heading; |dheading| <= turnRate*DT', () => {
  for (const cls of ['DD', 'CA', 'BB']) {
    const st = openWater(cls);
    const p = ship(st, 0);
    const sp = spec(p);
    const phases = [[0, 120, 0], [1, 60, 1], [-1, 60, -1], [0, 30, 0]];
    let first = true;
    for (const [rudder, frames, sign] of phases) {
      let total = 0;
      for (let f = 0; f < frames; f++) {
        pin(ship(st, 4), FAR.x, FAR.y);
        p.x = 800;
        p.y = 450;
        const h0 = p.heading;
        E.step(st, inp({ rudder, gear: first ? 1 : 0 }));
        first = false;
        const d = wrapAngle(p.heading - h0);
        total += d;
        assert.ok(Math.abs(d) <= sp.turnRate * E.DT + EPS, `${cls} rudder ${rudder}: |dheading| ${Math.abs(d)} > turnRate*DT`);
        if (sign === 0) assert.ok(Math.abs(d) <= 1e-12, `${cls} rudder 0: heading changed by ${d}`);
        if (sign > 0) assert.ok(d >= -1e-12, `${cls} rudder +1: heading decreased by ${d}`);
        if (sign < 0) assert.ok(d <= 1e-12, `${cls} rudder -1: heading increased by ${d}`);
      }
      if (sign > 0) assert.ok(total > 0, `${cls}: rudder +1 did not turn clockwise`);
      if (sign < 0) assert.ok(total < 0, `${cls}: rudder -1 did not turn counter-clockwise`);
    }
  }
});

test('GT4 position: moves along heading (0 = +x, pi/2 = +y, y down) by speed*DT per frame in open water', () => {
  for (const [h, sx, sy, dirx, diry] of [[0, 300, 450, 1, 0], [Math.PI / 2, 800, 150, 0, 1], [Math.PI, 1300, 450, -1, 0], [-Math.PI / 2, 800, 750, 0, -1]]) {
    const st = openWater('CA');
    const p = ship(st, 0);
    p.x = sx;
    p.y = sy;
    p.heading = h;
    let moved = 0;
    for (let f = 0; f < 90; f++) {
      pin(ship(st, 4), FAR.x, FAR.y);
      const x0 = p.x;
      const y0 = p.y;
      const v0 = p.speed;
      E.step(st, inp({ gear: f === 0 ? 1 : 0 }));
      const dx = p.x - x0;
      const dy = p.y - y0;
      const along = dx * dirx + dy * diry;
      const across = Math.abs(dx * diry - dy * dirx);
      assert.ok(across <= 1e-6, `heading ${h}: sideways drift ${across}`);
      const lo = Math.min(Math.abs(v0), Math.abs(p.speed)) * E.DT;
      const hi = Math.max(Math.abs(v0), Math.abs(p.speed)) * E.DT;
      assert.ok(Math.abs(along) >= lo - 1e-6 && Math.abs(along) <= hi + 1e-6, `heading ${h} frame ${f}: moved ${along}, speed ${v0} -> ${p.speed}`);
      if (p.speed > 0) assert.ok(along >= -1e-9, `heading ${h}: moved backwards while speed > 0`);
      moved += along;
    }
    assert.ok(moved > 10, `heading ${h}: moved only ${moved}`);
  }
});

// Per-frame invariants for every alive ship (plan GT4).
function checkFrame(st, before, problems, tag) {
  const alive = st.ships.filter((s) => s.alive);
  for (const s of alive) {
    const sp = E.SHIP_SPECS[s.cls];
    if (!(s.x >= 0 && s.x <= E.WORLD_W && s.y >= 0 && s.y <= E.WORLD_H)) problems.push(`${tag} ship ${s.id} outside world (${s.x}, ${s.y})`);
    for (const isl of st.islands) if (strictlyInside(s, isl.points)) problems.push(`${tag} ship ${s.id} inside an island at (${s.x}, ${s.y})`);
    if (![0, 1, 2, 3].includes(s.gear)) problems.push(`${tag} ship ${s.id} gear ${s.gear}`);
    if (!(s.hp <= sp.maxHp)) problems.push(`${tag} ship ${s.id} hp ${s.hp} > maxHp`);
    const b = before.get(s.id);
    if (b && b.alive) {
      if (Math.abs(s.speed - b.speed) > sp.accel * E.DT + EPS) problems.push(`${tag} ship ${s.id} |dv| ${Math.abs(s.speed - b.speed)}`);
      const tNew = E.GEARS[s.gear] * sp.maxSpeed;
      const tOld = E.GEARS[b.gear] * sp.maxSpeed;
      if (!(between(s.speed, b.speed, tNew) || between(s.speed, b.speed, tOld))) problems.push(`${tag} ship ${s.id} speed ${b.speed} -> ${s.speed} not toward target`);
      if (Math.abs(wrapAngle(s.heading - b.heading)) > sp.turnRate * E.DT + EPS) problems.push(`${tag} ship ${s.id} |dheading| ${Math.abs(wrapAngle(s.heading - b.heading))}`);
    }
  }
  for (let i = 0; i < alive.length; i++) {
    for (let j = i + 1; j < alive.length; j++) {
      const a = alive[i];
      const c = alive[j];
      const overlap = E.SHIP_SPECS[a.cls].radius + E.SHIP_SPECS[c.cls].radius - Math.hypot(a.x - c.x, a.y - c.y);
      if (overlap > 1 + 1e-9) problems.push(`${tag} ships ${a.id},${c.id} overlap ${overlap.toFixed(3)}`);
    }
  }
}

function snapshot(st) {
  return new Map(st.ships.map((s) => [s.id, { alive: s.alive, speed: s.speed, gear: s.gear, heading: s.heading }]));
}

test('GT4 random-input fuzz (seeded): every alive ship every frame stays in the world, out of islands, gear 0..3, speed/turn limits, overlap <= 1', () => {
  const problems = [];
  for (const playerClass of ['DD', 'CA', 'BB', null]) {
    for (const seed of [1, 2, 3, 99]) {
      const st = E.createMatch({ seed, playerClass, difficulty: 'veteran' });
      const r = mulberry32Ref(seed * 31 + 7);
      let rudder = 0;
      for (let f = 0; f < 2400 && !st.result && problems.length < 20; f++) {
        if (f % 20 === 0) rudder = [-1, 0, 1][Math.floor(r.next() * 3)];
        const input = inp({
          rudder,
          gear: f % 90 === 0 ? (r.next() < 0.5 ? -1 : 1) : 0,
          fireAt: r.next() < 0.05 ? { x: r.next() * E.WORLD_W, y: r.next() * E.WORLD_H } : null,
          fireForward: r.next() < 0.03,
          special: r.next() < 0.01,
        });
        const before = snapshot(st);
        E.step(st, input);
        checkFrame(st, before, problems, `${playerClass} seed ${seed} tick ${st.tick}`);
      }
    }
  }
  assert.deepEqual(problems.slice(0, 20), []);
});

test('GT4 driving straight at an island from 8 directions: center never inside, invariants hold', () => {
  const problems = [];
  for (const seed of [4, 5, 6]) {
    for (let k = 0; k < 8; k++) {
      const st = openWater('DD', seed);
      const base = E.createMatch({ seed, playerClass: 'DD', difficulty: 'recruit' });
      setIslands(st, base.islands);
      const c = islandCircle(st.islands[0].points);
      const ang = (k * Math.PI) / 4;
      const p = ship(st, 0);
      p.x = Math.min(E.WORLD_W - 20, Math.max(20, c.x + Math.cos(ang) * (c.r + 60)));
      p.y = Math.min(E.WORLD_H - 20, Math.max(20, c.y + Math.sin(ang) * (c.r + 60)));
      p.heading = bearing(p, c);
      for (let f = 0; f < 400 && !st.result && problems.length < 20; f++) {
        pin(ship(st, 4), FAR.x, FAR.y);
        refill(p);
        const before = snapshot(st);
        E.step(st, inp({ gear: f === 0 ? 1 : 0 }));
        checkFrame(st, before, problems, `seed ${seed} dir ${k} frame ${f}`);
      }
    }
  }
  assert.deepEqual(problems.slice(0, 20), []);
});

test('GT4 driving straight at each world edge at full speed: center stays inside the world', () => {
  const problems = [];
  for (const [x, y, h, fx, fy] of [[60, 450, Math.PI, 1560, 860], [800, 40, -Math.PI / 2, 1560, 860], [1540, 450, 0, 40, 860], [800, 860, Math.PI / 2, 1560, 40]]) {
    const st = openWater('DD');
    const p = ship(st, 0);
    p.x = x;
    p.y = y;
    p.heading = h;
    for (let f = 0; f < 600 && !st.result && problems.length < 20; f++) {
      pin(ship(st, 4), fx, fy);
      refill(p);
      const before = snapshot(st);
      E.step(st, inp({ gear: f === 0 ? 1 : 0 }));
      checkFrame(st, before, problems, `edge heading ${h} frame ${f}`);
    }
  }
  assert.deepEqual(problems.slice(0, 20), []);
});

test('GT4 ramming: the player chases the nearest enemy at full speed for 900 frames; no two ships overlap by more than 1', () => {
  const problems = [];
  for (const seed of [8, 9]) {
    const { state: st } = findMatch({ playerClass: 'DD', difficulty: 'recruit' }, () => true, seed, seed);
    setIslands(st, []);
    const p = ship(st, 0);
    for (let f = 0; f < 900 && !st.result && problems.length < 20; f++) {
      if (p.alive) refill(p);
      const enemies = st.ships.filter((s) => s.team === 'red' && s.alive);
      let rudder = 0;
      if (enemies.length) {
        const t = enemies.reduce((a, b) => (Math.hypot(a.x - p.x, a.y - p.y) <= Math.hypot(b.x - p.x, b.y - p.y) ? a : b));
        const d = wrapAngle(bearing(p, t) - p.heading);
        rudder = d > 0.02 ? 1 : d < -0.02 ? -1 : 0;
      }
      const before = snapshot(st);
      E.step(st, inp({ gear: f === 0 ? 1 : 0, rudder }));
      checkFrame(st, before, problems, `chase seed ${seed} frame ${f}`);
    }
  }
  assert.deepEqual(problems.slice(0, 20), []);
});
