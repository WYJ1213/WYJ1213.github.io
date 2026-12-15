// B0 regression tests (plan B, section 1.1): R2 non-object step input, R5 teammates: null, R6 SINK_POINTS
// frozen, R7 every plane has its own objects. On the A engine (98ea206) these are expected to fail for the
// stated reason. ASCII-only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { E, ship, isolate, setIslands, pin, refill, findMatch, reds } from './helpers/scenario.mjs';

function findNaN(v, path = 'state', seen = new Set()) {
  if (typeof v === 'number') return Number.isNaN(v) ? path : null;
  if (!v || typeof v !== 'object' || seen.has(v)) return null;
  seen.add(v);
  for (const [k, x] of Object.entries(v)) {
    const r = findNaN(x, `${path}.${k}`, seen);
    if (r) return r;
  }
  return null;
}

// ---------------- R2 ----------------
// Any non-object input and null must give exactly the same step result. Arrays count as non-inputs as well.
const NON_INPUTS = [
  ['false', false],
  ['0', 0],
  ["''", ''],
  ['NaN', NaN],
  ['1', 1],
  ['-3.5', -3.5],
  ['true', true],
  ["'abc'", 'abc'],
  ["'1'", '1'],
  ['[]', []],
  ['[1, 2]', [1, 2]],
  ['undefined', undefined],
];

for (const [name, value] of NON_INPUTS) {
  test(`B0 R2 step(state, ${name}) gives exactly the same state as step(state, null), every frame for 300 frames (player DD and watch)`, () => {
    for (const playerClass of ['DD', null]) {
      const a = E.createMatch({ seed: 17, playerClass, difficulty: 'officer' });
      const b = E.createMatch({ seed: 17, playerClass, difficulty: 'officer' });
      for (let f = 0; f < 300 && !a.result; f++) {
        E.step(a, null);
        E.step(b, value);
        const nan = findNaN(b);
        assert.equal(nan, null, `${playerClass} frame ${f}: step(state, ${name}) produced NaN at ${nan}`);
        assert.deepStrictEqual(b, a, `${playerClass} frame ${f}: step(state, ${name}) differs from step(state, null)`);
      }
    }
  });
}

// ---------------- R5 ----------------
test('B0 R5 createMatch with teammates: null is the same as leaving teammates out (player classes and watch); it does not throw', () => {
  for (const playerClass of ['DD', 'CA', 'BB', null]) {
    for (const seed of [1, 2, 99]) {
      for (const difficulty of ['recruit', 'veteran']) {
        const want = E.createMatch({ seed, playerClass, difficulty });
        let got;
        assert.doesNotThrow(() => {
          got = E.createMatch({ seed, playerClass, difficulty, teammates: null });
        }, `createMatch(${JSON.stringify({ seed, playerClass, difficulty })}, teammates: null) threw`);
        assert.deepStrictEqual(got, want, `${playerClass} seed ${seed} ${difficulty}: teammates: null differs from no teammates`);
      }
    }
  }
});

// ---------------- R6 ----------------
test('B0 R6 SINK_POINTS is deep-frozen: frozen, writes and new keys fail, values unchanged', () => {
  const before = JSON.stringify(E.SINK_POINTS);
  assert.ok(Object.isFrozen(E.SINK_POINTS), 'SINK_POINTS is not frozen');
  for (const v of Object.values(E.SINK_POINTS)) if (v && typeof v === 'object') assert.ok(Object.isFrozen(v), 'a nested SINK_POINTS value is not frozen');
  // Only reached when frozen, so a failing engine is never mutated by this test.
  assert.throws(() => {
    E.SINK_POINTS.DD = 9999;
  }, TypeError, 'writing SINK_POINTS.DD did not throw (module code is strict mode)');
  assert.throws(() => {
    E.SINK_POINTS.XX = 1;
  }, TypeError, 'adding a key to SINK_POINTS did not throw');
  assert.equal(JSON.stringify(E.SINK_POINTS), before, 'SINK_POINTS changed');
});

// ---------------- R7 ----------------
// Red CV (alone on its team, pinned) sends waves at the player (pinned, revealed). Whenever planes are in the
// air, no two planes share any object (any nested object reachable from a plane, compared by identity).
// A JSON deep copy of the state taken mid-flight then behaves exactly like the original for 20 s.
function objectsOf(v, out = new Set()) {
  if (!v || typeof v !== 'object' || out.has(v)) return out;
  out.add(v);
  for (const x of Object.values(v)) objectsOf(x, out);
  return out;
}

test('B0 R7 no two planes share an object (each plane has its own destination), and a JSON deep copy of a state with planes in the air behaves the same', () => {
  const { state: st } = findMatch({ playerClass: 'BB', difficulty: 'officer' }, (s) => reds(s).some((r) => E.SHIP_SPECS[r.cls].special === 'planes'));
  const cv = reds(st).find((r) => E.SHIP_SPECS[r.cls].special === 'planes');
  isolate(st, [0, cv.id]);
  setIslands(st, []);
  const p = ship(st, 0);
  const hold = (s) => {
    const pp = ship(s, 0);
    const c = ship(s, cv.id);
    pin(pp, 800, 450, 0);
    refill(pp);
    pp.revealedUntil = 1e9;
    pin(c, 1300, 450);
    refill(c);
  };
  let checked = 0;
  let copied = null;
  let twin = null;
  for (let f = 0; f < 60 * 40 && !st.result; f++) {
    hold(st);
    E.step(st, null);
    if (st.planes.length >= 2) {
      checked++;
      const sets = st.planes.map((pl) => objectsOf(pl));
      for (let i = 0; i < sets.length; i++) {
        for (let j = i + 1; j < sets.length; j++) {
          for (const o of sets[i]) {
            if (o !== st.planes[i] && sets[j].has(o)) assert.fail(`frame ${f}: planes ${i} and ${j} share the object ${JSON.stringify(o)}`);
          }
        }
      }
      if (!copied) {
        copied = JSON.parse(JSON.stringify(st));
        twin = st;
        break;
      }
    }
  }
  assert.ok(checked >= 1 && copied, 'precondition: no wave of planes was launched in 40 s');
  // Compare the JSON copy with the original from here on.
  const a = twin;
  const b = copied;
  assert.deepStrictEqual(b, JSON.parse(JSON.stringify(a)));
  for (let f = 0; f < 60 * 20 && !a.result; f++) {
    hold(a);
    hold(b);
    E.step(a, null);
    E.step(b, null);
    assert.deepStrictEqual(JSON.parse(JSON.stringify(b)), JSON.parse(JSON.stringify(a)), `frame ${f} after the copy: the JSON copy diverged`);
  }
  assert.ok(p.alive);
});
