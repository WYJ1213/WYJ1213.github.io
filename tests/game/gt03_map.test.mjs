// GT3 (G2) map generation and spawn positions: plan 2.2 generateIslands, D2. ASCII-only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { E, greens, reds } from './helpers/scenario.mjs';
import { convexClockwiseProblem, islandCircle, polygonDistance, strictlyInside, wrapAngle, concyclicCircle } from './helpers/geom.mjs';

function islandProblems(islands) {
  const p = [];
  if (!Array.isArray(islands)) return ['islands is not an array'];
  if (islands.length < 3 || islands.length > 5) p.push(`island count ${islands.length}`);
  const circles = [];
  islands.forEach((isl, i) => {
    const pts = isl && isl.points;
    if (!Array.isArray(pts)) {
      p.push(`island ${i}: no points array`);
      return;
    }
    if (pts.length < 5 || pts.length > 8) p.push(`island ${i}: ${pts.length} vertices`);
    const cv = convexClockwiseProblem(pts);
    if (cv) p.push(`island ${i}: ${cv}`);
    const c = islandCircle(pts);
    circles.push(c);
    if (!(c.r >= 45 - 1e-6 && c.r <= 110 + 1e-6)) p.push(`island ${i}: circumscribed radius ${c.r.toFixed(3)} outside [45,110]`);
    for (const v of pts) if (!(v.x >= 320 - 1e-9 && v.x <= 1280 + 1e-9)) p.push(`island ${i}: vertex x ${v.x} outside [320,1280]`);
  });
  for (let i = 0; i < islands.length; i++) {
    for (let j = i + 1; j < islands.length; j++) {
      const A = islands[i]?.points;
      const B = islands[j]?.points;
      if (!Array.isArray(A) || !Array.isArray(B)) continue;
      const d = polygonDistance(A, B);
      if (d < 80 - 1e-6) p.push(`islands ${i},${j}: polygon gap ${d.toFixed(3)} < 80`);
      const ca = concyclicCircle(A);
      const cb = concyclicCircle(B);
      if (ca && cb) {
        const gap = Math.hypot(ca.x - cb.x, ca.y - cb.y) - ca.r - cb.r;
        if (gap < 80 - 1e-6) p.push(`islands ${i},${j}: circumcircle gap ${gap.toFixed(3)} < 80`);
      }
    }
  }
  return p;
}

test('GT3 generateIslands: 1000 seeds: 3-5 convex clockwise islands, 5-8 vertices, radius 45-110, x in [320,1280], gaps >= 80', () => {
  const problems = [];
  for (let seed = 1; seed <= 1000 && problems.length < 20; seed++) {
    for (const p of islandProblems(E.generateIslands(E.createRng(seed)))) problems.push(`seed ${seed}: ${p}`);
  }
  assert.deepEqual(problems.slice(0, 20), []);
});

test('GT3 generateIslands: same rng seed -> same islands', () => {
  for (let seed = 1; seed <= 50; seed++) assert.deepStrictEqual(E.generateIslands(E.createRng(seed)), E.generateIslands(E.createRng(seed)));
});

test('GT3 createMatch islands: 1000 seeds, same island rules', () => {
  const problems = [];
  for (let seed = 1; seed <= 1000 && problems.length < 20; seed++) {
    const st = E.createMatch({ seed, playerClass: null, difficulty: 'officer' });
    for (const p of islandProblems(st.islands)) problems.push(`seed ${seed}: ${p}`);
  }
  assert.deepEqual(problems.slice(0, 20), []);
});

test('GT3 spawn (D2): 1000 seeds x {DD, CA, BB, watch}: green x in [80,240] heading 0, red x in [1360,1520] heading pi, y exactly 150/350/550/750 in id order (B0 R8), gear 2, full hp, not inside an island', () => {
  const problems = [];
  for (let seed = 1; seed <= 1000 && problems.length < 20; seed++) {
    for (const playerClass of ['DD', 'CA', 'BB', null]) {
      const st = E.createMatch({ seed, playerClass, difficulty: 'recruit' });
      const tag = `seed ${seed} ${playerClass}`;
      for (const [team, ships, x0, x1, h] of [['green', greens(st), 80, 240, 0], ['red', reds(st), 1360, 1520, Math.PI]]) {
        for (const s of ships) {
          if (!(s.x >= x0 && s.x <= x1)) problems.push(`${tag} ${team} ship ${s.id}: x ${s.x}`);
          if (!(s.y >= 150 && s.y <= 750)) problems.push(`${tag} ${team} ship ${s.id}: y ${s.y}`);
          if (Math.abs(wrapAngle(s.heading - h)) > 1e-9) problems.push(`${tag} ${team} ship ${s.id}: heading ${s.heading}`);
          if (s.gear !== 2) problems.push(`${tag} ${team} ship ${s.id}: gear ${s.gear}`);
          if (s.alive !== true || s.hp !== E.SHIP_SPECS[s.cls].maxHp) problems.push(`${tag} ${team} ship ${s.id}: alive ${s.alive} hp ${s.hp}`);
          if (s.team !== team) problems.push(`${tag} ship ${s.id}: team ${s.team}`);
          for (const isl of st.islands) if (strictlyInside(s, isl.points)) problems.push(`${tag} ship ${s.id} spawns inside an island`);
        }
        const ys = ships.map((s) => s.y);
        // B0 (R8): exactly 150, 350, 550, 750 in id order (planner kept the A behaviour; D2 states it).
        if (JSON.stringify(ys) !== JSON.stringify([150, 350, 550, 750])) problems.push(`${tag} ${team}: spawn y ${ys}, expected 150,350,550,750 in id order`);
      }
    }
  }
  assert.deepEqual(problems.slice(0, 20), []);
});
