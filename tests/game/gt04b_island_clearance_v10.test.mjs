// GT4 supplement (plan v10, A segment, reviewer item B9): radius is the collision radius (plan 2.2), so a ship's
// centre never comes closer than radius - 1 to an island boundary (GT4 already checks "not inside"). ASCII-only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { E, inp } from './helpers/scenario.mjs';
import { mulberry32Ref, distToBoundary, pointInPolygon } from './helpers/geom.mjs';

test('GT4 (v10) every alive ship, every frame: centre outside every island and >= radius - 1 from its boundary (random player input, watch matches, seeded)', () => {
  const problems = [];
  let checks = 0;
  let close = 0;
  for (const playerClass of ['DD', 'CA', 'BB', null]) {
    for (const seed of [2, 5, 77]) {
      const st = E.createMatch({ seed, playerClass, difficulty: 'officer' });
      const r = mulberry32Ref(seed * 53 + 11);
      let rudder = 0;
      for (let f = 0; f < 3000 && !st.result && problems.length < 20; f++) {
        if (f % 25 === 0) rudder = [-1, 0, 1][Math.floor(r.next() * 3)];
        E.step(st, playerClass ? inp({ rudder, gear: f % 150 === 0 ? 1 : 0, fireForward: r.next() < 0.03 }) : null);
        for (const s of st.ships) {
          if (!s.alive) continue;
          const rad = E.SHIP_SPECS[s.cls].radius;
          for (const isl of st.islands) {
            const d = distToBoundary(s, isl.points);
            checks++;
            if (d < rad + 10) close++;
            if (pointInPolygon(s, isl.points) || d < rad - 1) problems.push(`${playerClass} seed ${seed} tick ${st.tick} ship ${s.id} (${s.cls}): centre ${pointInPolygon(s, isl.points) ? 'inside' : `${d.toFixed(2)} from`} an island, radius ${rad}`);
          }
        }
      }
    }
  }
  assert.deepEqual(problems.slice(0, 20), []);
  assert.ok(close >= 50, `only ${close} ship-island pairs came within radius + 10 (${checks} checks): the scan says little`);
});
