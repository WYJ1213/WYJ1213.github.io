// GT1 (G2) determinism, plus the plan 2.1/2.2 API shape every other GT relies on.
// Plan v5 A segment. ASCII-only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { E, inp } from './helpers/scenario.mjs';
import { mulberry32Ref } from './helpers/geom.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const CLASSES = ['DD', 'CA', 'BB', null];
const DIFFS = ['recruit', 'officer', 'veteran'];

test('GT1 api: engine exports the functions named in plan 2.2', () => {
  for (const name of ['createRng', 'createMatch', 'step', 'generateLineup', 'generateIslands', 'visibility', 'aiInput', 'scoreFor', 'applyResult', 'parseRecords', 'ladderDifficulty', 'endMatch']) {
    assert.equal(typeof E[name], 'function', `${name} must be an exported function`);
  }
});

test('GT1 api: fixed constants equal plan 2.1/2.2', () => {
  assert.equal(E.ENGINE_MARKER, 'naval-engine-v1');
  assert.equal(E.DT, 1 / 60);
  assert.equal(E.WORLD_W, 1600);
  assert.equal(E.WORLD_H, 900);
  assert.equal(E.MATCH_SECONDS, 240);
  assert.equal(E.TEAM_SIZE, 4);
  assert.equal(E.TEAM_BUDGET, 12);
  assert.equal(E.CLOSE_RANGE, 130);
  assert.equal(E.SWEEP_PERIOD, 3);
  assert.equal(E.FADE_SECONDS, 2.5);
  assert.equal(E.FIRE_REVEAL_SECONDS, 3);
  assert.deepEqual([...E.GEARS], [-0.25, 0, 0.5, 1]);
  assert.deepEqual({ ...E.SINK_POINTS }, { DD: 100, CA: 150, SS: 150, CV: 200, BB: 250 });
});

test('GT1 api: SHIP_SPECS and DIFFICULTY have the plan 2.2 / 3.1 / 3.3 shape (values are tunable, not checked)', () => {
  assert.deepEqual(Object.keys(E.SHIP_SPECS).sort(), ['BB', 'CA', 'CV', 'DD', 'SS']);
  const specials = { DD: 'torpedo', CA: 'radar', BB: null, CV: 'planes', SS: 'subTorpedo' };
  for (const [cls, sp] of Object.entries(E.SHIP_SPECS)) {
    for (const f of ['points', 'maxHp', 'maxSpeed', 'accel', 'turnRate', 'radius', 'detectRange']) {
      assert.ok(typeof sp[f] === 'number' && Number.isFinite(sp[f]) && sp[f] >= 0, `${cls}.${f} must be a finite number >= 0`);
    }
    assert.equal(sp.special, specials[cls], `${cls}.special`);
    if (cls === 'CV' || cls === 'SS') assert.equal(sp.gun, null, `${cls}.gun must be null`);
    else {
      assert.ok(sp.gun && typeof sp.gun === 'object', `${cls}.gun must be an object`);
      for (const f of ['shells', 'reload', 'range', 'damage', 'shellSpeed', 'spread']) {
        assert.ok(typeof sp.gun[f] === 'number' && Number.isFinite(sp.gun[f]) && sp.gun[f] >= 0, `${cls}.gun.${f}`);
      }
    }
  }
  assert.deepEqual(Object.keys(E.DIFFICULTY).sort(), ['officer', 'recruit', 'veteran']);
  for (const [k, d] of Object.entries(E.DIFFICULTY)) {
    assert.equal(typeof d.reaction, 'number', `${k}.reaction`);
    assert.equal(typeof d.spreadMul, 'number', `${k}.spreadMul`);
    assert.equal(typeof d.retreats, 'boolean', `${k}.retreats`);
    assert.equal(typeof d.focusFire, 'boolean', `${k}.focusFire`);
  }
});

test('GT1 api (plan 2.1): engine.ts and copy.ts import nothing', () => {
  for (const rel of ['src/game/engine.ts', 'src/game/copy.ts']) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    const bad = [];
    if (/^\s*import[\s{*'"]/m.test(src)) bad.push('import statement');
    if (/\bimport\s*\(/.test(src)) bad.push('dynamic import()');
    if (/\brequire\s*\(/.test(src)) bad.push('require()');
    if (/^\s*export\s[^;]*?\bfrom\s*['"]/m.test(src)) bad.push('re-export from another module');
    assert.deepEqual(bad, [], `${rel} must not import anything`);
  }
});

test('GT1 createRng: first 5 values stable per seed and equal to reference mulberry32; next() in [0,1)', () => {
  const seeds = [0, 1, 2, 7, 42, 12345, 123456789, 2 ** 31 - 1, 2 ** 32 - 1];
  for (const seed of seeds) {
    const a = E.createRng(seed);
    const b = E.createRng(seed);
    const ref = mulberry32Ref(seed);
    const va = [];
    const vb = [];
    const vr = [];
    for (let i = 0; i < 5; i++) {
      va.push(a.next());
      vb.push(b.next());
      vr.push(ref.next());
    }
    assert.deepEqual(va, vb, `seed ${seed}: two generators with the same seed differ`);
    assert.deepEqual(va, vr, `seed ${seed}: not the reference mulberry32 sequence`);
    const c = E.createRng(seed);
    for (let i = 0; i < 20000; i++) {
      const v = c.next();
      assert.ok(v >= 0 && v < 1, `seed ${seed}: value ${v} outside [0,1)`);
    }
  }
});

test('GT1 createMatch: same opts -> deep-equal states; initial fields per plan 2.2', () => {
  for (let seed = 1; seed <= 25; seed++) {
    for (const playerClass of CLASSES) {
      for (const difficulty of DIFFS) {
        const opts = { seed, playerClass, difficulty };
        const a = E.createMatch(opts);
        const b = E.createMatch({ ...opts });
        assert.deepStrictEqual(a, b, `createMatch not deterministic for ${JSON.stringify(opts)}`);
        assert.equal(a.tick, 0);
        assert.equal(a.timeLeft, E.MATCH_SECONDS);
        assert.equal(a.result, null);
        assert.ok(Array.isArray(a.events), 'events must be an array');
        assert.ok(Array.isArray(a.ships) && a.ships.length === 8, 'ships must be an array of 8');
        for (const k of ['shells', 'torpedoes', 'planes', 'islands']) assert.ok(Array.isArray(a[k]), `${k} must be an array`);
        assert.equal(a.shells.length + a.torpedoes.length + a.planes.length, 0, 'nothing in flight at tick 0');
        assert.deepEqual({ playerDamage: a.stats.playerDamage, playerSinks: [...a.stats.playerSinks], shotsFired: a.stats.shotsFired, shotsHit: a.stats.shotsHit }, { playerDamage: 0, playerSinks: [], shotsFired: 0, shotsHit: 0 });
      }
    }
  }
});

// Seeded random player input sequence (independent generator so the engine rng is untouched).
function inputSeq(seed, n) {
  const r = mulberry32Ref(seed ^ 0x5eed);
  const seq = [];
  for (let i = 0; i < n; i++) {
    const roll = r.next();
    if (roll < 0.15) seq.push(null);
    else {
      seq.push(inp({
        gear: r.next() < 0.05 ? (r.next() < 0.5 ? -1 : 1) : 0,
        rudder: [-1, 0, 1][Math.floor(r.next() * 3)],
        fireAt: r.next() < 0.1 ? { x: r.next() * 1600, y: r.next() * 900 } : null,
        fireForward: r.next() < 0.05,
        special: r.next() < 0.02,
      }));
    }
  }
  return seq;
}

test('GT1 step: same seed and same input sequence -> deep-equal state after 600 frames (also when interleaved with another match)', () => {
  for (const seed of [3, 11, 2024]) {
    for (const playerClass of CLASSES) {
      const opts = { seed, playerClass, difficulty: 'veteran' };
      const seq = inputSeq(seed, 600);
      const a = E.createMatch(opts);
      for (let i = 0; i < 600; i++) {
        const r = E.step(a, seq[i]);
        assert.equal(r, a, 'step must return the same state object');
        if (a.result) break;
      }
      // b and an unrelated match c are stepped alternately: shared hidden state would break equality.
      const b = E.createMatch(opts);
      const c = E.createMatch({ seed: seed + 1, playerClass: 'BB', difficulty: 'recruit' });
      for (let i = 0; i < 600; i++) {
        E.step(c, inputSeq(seed + 7, 1)[0]);
        E.step(b, seq[i]);
        if (b.result) break;
      }
      assert.deepStrictEqual(b, a, `seed ${seed} playerClass ${playerClass}: replay differs`);
    }
  }
});

test('GT1 step: tick advances by 1 per call and timeLeft = MATCH_SECONDS - tick*DT', () => {
  const s = E.createMatch({ seed: 5, playerClass: 'CA', difficulty: 'officer' });
  for (let i = 1; i <= 900 && !s.result; i++) {
    E.step(s, null);
    assert.equal(s.tick, i);
    assert.ok(Math.abs(s.timeLeft - (E.MATCH_SECONDS - i * E.DT)) < 1e-6, `tick ${i}: timeLeft ${s.timeLeft}`);
  }
});

// Plan v7 (new behaviour): validTeammates is an additional export (plan 2.2, generateLineup entry).
test('GT1 api (v7): engine exports validTeammates', () => {
  assert.equal(typeof E.validTeammates, 'function', 'engine must export function validTeammates (plan v7)');
});

// ---------------- plan v9 (new behaviour) ----------------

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

function scribble(r) {
  if (!r || typeof r !== 'object') return;
  if (r.fireAt && typeof r.fireAt === 'object') r.fireAt.x = -12345;
  r.rudder = 1;
  r.gear = 1;
  r.fireAt = { x: 1, y: 1 };
  r.fireForward = true;
  r.special = true;
}

test('GT1 (v9) aiInput is read-only: calling it (before the first step, between steps, every frame) and editing its result never changes the state', () => {
  for (const [opts, useInput] of [[{ seed: 11, playerClass: 'DD', difficulty: 'veteran' }, true], [{ seed: 12, playerClass: null, difficulty: 'recruit' }, false], [{ seed: 13, playerClass: 'CA', difficulty: 'officer' }, true]]) {
    const seq = inputSeq(opts.seed, 600);
    const a = E.createMatch(opts);
    const b = E.createMatch(opts);
    const poke = () => {
      for (const s of a.ships) {
        if (!s.alive || s.isPlayer) continue;
        for (const d of DIFFS) scribble(E.aiInput(a, s.id, d));
      }
    };
    poke();
    assert.deepStrictEqual(a, b, `${JSON.stringify(opts)}: aiInput before the first step changed the state`);
    for (let i = 0; i < 600 && !a.result; i++) {
      poke();
      E.step(a, useInput ? seq[i] : null);
      E.step(b, useInput ? seq[i] : null);
      poke();
      if (i % 50 === 49) assert.deepStrictEqual(a, b, `${JSON.stringify(opts)}: states differ after ${i + 1} frames`);
    }
    assert.deepStrictEqual(a, b, `${JSON.stringify(opts)}: states differ at the end`);
  }
});

function runPair(opts, n, rawAt, normAt) {
  const a = E.createMatch(opts);
  const b = E.createMatch(opts);
  for (let i = 0; i < n && !a.result; i++) {
    E.step(a, rawAt(i));
    E.step(b, normAt(i));
    const bad = findNaN(a);
    assert.equal(bad, null, `frame ${i}: NaN at ${bad}`);
    assert.deepStrictEqual(a, b, `frame ${i}: guarded input differs from its normalized form`);
  }
}

test('GT1 (v9) step input guard: missing fields = no-op, gear/rudder use only their sign, non-finite numbers count as 0, no NaN', () => {
  const opts = { seed: 21, playerClass: 'DD', difficulty: 'recruit' };
  runPair(opts, 240, () => ({}), () => inp());
  runPair(opts, 240, () => ({ rudder: 1 }), () => inp({ rudder: 1 }));
  runPair(opts, 240, (i) => ({ fireForward: i % 90 === 5 }), (i) => inp({ fireForward: i % 90 === 5 }));
  runPair(opts, 240, (i) => inp({ rudder: i % 60 < 30 ? 3 : -2.5 }), (i) => inp({ rudder: i % 60 < 30 ? 1 : -1 }));
  runPair(opts, 240, (i) => inp({ rudder: 0.25, gear: i % 40 === 0 ? 4 : i % 40 === 20 ? -7 : 0 }), (i) => inp({ rudder: 1, gear: i % 40 === 0 ? 1 : i % 40 === 20 ? -1 : 0 }));
  const nonFinite = [NaN, Infinity, -Infinity];
  runPair(opts, 240, (i) => inp({ rudder: nonFinite[i % 3], gear: nonFinite[(i + 1) % 3] }), () => inp());
  // fireAt with non-finite coordinates: the plan only says such numbers count as 0; check that no NaN leaks in.
  const st = E.createMatch(opts);
  for (let i = 0; i < 120; i++) {
    E.step(st, inp({ fireAt: { x: NaN, y: Infinity } }));
    const bad = findNaN(st);
    assert.equal(bad, null, `fireAt with non-finite coordinates, frame ${i}: NaN at ${bad}`);
  }
});

test('GT1 (v9) createMatch rejects a difficulty other than recruit/officer/veteran with RangeError', () => {
  for (const difficulty of ['ladder', 'hard', undefined, null, 'Veteran', '']) {
    for (const playerClass of ['DD', null]) {
      assert.throws(() => E.createMatch({ seed: 1, playerClass, difficulty }), RangeError, `difficulty ${JSON.stringify(difficulty)}`);
    }
  }
});

function deepFrozenProblems(v, path) {
  if (!v || typeof v !== 'object') return [];
  const out = Object.isFrozen(v) ? [] : [`${path} is not frozen`];
  for (const [k, x] of Object.entries(v)) out.push(...deepFrozenProblems(x, `${path}.${k}`));
  return out;
}

test('GT1 (v9) SHIP_SPECS, DIFFICULTY and GEARS are deep-frozen (writes fail, values unchanged)', () => {
  const problems = [
    ...deepFrozenProblems(E.SHIP_SPECS, 'SHIP_SPECS'),
    ...deepFrozenProblems(E.DIFFICULTY, 'DIFFICULTY'),
    ...deepFrozenProblems(E.GEARS, 'GEARS'),
  ];
  assert.deepEqual(problems, []);
  const before = JSON.stringify([E.SHIP_SPECS, E.DIFFICULTY, E.GEARS]);
  const tries = [
    () => { E.SHIP_SPECS.DD.maxHp = 999; },
    () => { E.SHIP_SPECS.BB.gun.range = 1; },
    () => { E.SHIP_SPECS.XX = {}; },
    () => { E.DIFFICULTY.veteran.reaction = 0; },
    () => { E.GEARS[0] = 5; },
    () => { E.GEARS.push(2); },
  ];
  for (const t of tries) {
    try {
      t();
    } catch {
      // strict-mode TypeError is an accepted outcome
    }
  }
  assert.equal(JSON.stringify([E.SHIP_SPECS, E.DIFFICULTY, E.GEARS]), before, 'a write changed a constant');
});
