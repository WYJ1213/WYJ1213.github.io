// B0 (R4): the hit test uses the ship radius (plan 2.2 / 3.2: segment against the circle of radius `radius`).
// Torpedoes fly straight (no spread), so the miss distance is exact: the player DD (heading 0) launches its
// fan (-8, 0, +8 deg) at a still red ship 400 ahead whose centre is r - 0.2 or r + 0.2 off the middle torpedo's
// line (both sides). r - 0.2: exactly one torpedo hits; r + 0.2: none. The side torpedoes pass > 40 away.
// Targets: DD, CA, CV and SS (radius 11, 13, 15, 10); a red BB is left out because its volley (3 x 10) can
// sink the refilled player DD (30 hp) in one frame (the others deal at most one gun volley plus one torpedo per
// frame at 400: a DD's or SS's own fan is > 25 wide there). ASCII-only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { E, inp, ship, isolate, setIslands, pin, refill, findMatch, reds, hitEvents } from './helpers/scenario.mjs';

const P0 = { x: 300, y: 450 };
const D = 400;
const TORP = { range: 450, speed: 160, fanDeg: 8 }; // plan 3.2

for (const cls of ['DD', 'CA', 'CV', 'SS']) {
  test(`B0 R4 hit radius (${cls}, radius ${E.SHIP_SPECS[cls].radius}): a torpedo passing radius - 0.2 from the centre hits, radius + 0.2 misses (both sides)`, () => {
    const r = E.SHIP_SPECS[cls].radius;
    assert.ok(D < TORP.range && D * Math.tan((TORP.fanDeg * Math.PI) / 180) - r - 0.2 > 40);
    for (const side of [1, -1]) {
      for (const [off, want] of [[r - 0.2, 1], [r + 0.2, 0]]) {
        const { state: st } = findMatch({ playerClass: 'DD', difficulty: 'recruit' }, (s) => reds(s).some((x) => x.cls === cls));
        const t = reds(st).find((x) => x.cls === cls);
        isolate(st, [0, t.id]);
        setIslands(st, []);
        const p = ship(st, 0);
        const tp = { x: P0.x + D, y: P0.y + side * off };
        let hits = 0;
        const N = Math.ceil(D / TORP.speed / E.DT) + 30;
        for (let f = 0; f < N; f++) {
          pin(p, P0.x, P0.y, 0);
          refill(p);
          pin(t, tp.x, tp.y);
          refill(t);
          E.step(st, f === 0 ? inp({ special: true }) : null);
          if (f === 0) assert.ok(st.torpedoes.length >= 3, 'precondition: the player launched its torpedoes');
          hits += hitEvents(st, (e) => e.sourceId === 0 && e.targetId === t.id).length;
        }
        assert.equal(hits, want, `${cls} centre ${(side * off).toFixed(1)} off the torpedo line (radius ${r}): ${hits} torpedo hits, expected ${want}`);
      }
    }
  });
}
