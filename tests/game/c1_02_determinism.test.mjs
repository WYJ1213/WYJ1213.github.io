// C plan v3.1, C1.0: the three determinism rules.
//  1. Initialisation unchanged: lineup, map, spawn points and the main random stream state after createMatch
//     equal the baseline b2c2625 (fixture tests/game/fixtures/c1_init_b2c2625.json, generated from the baseline
//     source; command in the fixture generator header and in the test record v24). The new random numbers
//     (probe period, hold length) never draw from the main stream, also during step.
//  2. The new version replays: same seed and same input -> identical state including the new fields, also with
//     aiInput() queries inserted anywhere; the state (new fields included) is plain data (structuredClone-able,
//     no functions or objects with hidden state), so a cloned state continues identically.
//  3. Player DD torpedo direction is backward compatible: no specialAt, specialAt: null and the old bow
//     direction give the same torpedoes from the same pre-launch state.
// ASCII-only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { E, inp, ship, isolate, setIslands, pin, pinPos, refill, findMatch, reds } from './helpers/scenario.mjs';
import { mulberry32Ref, wrapAngle } from './helpers/geom.mjs';
import { approxDiffs } from './helpers/approx.mjs';
import { projectInit } from './fixtures/c1_init_projection.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = JSON.parse(fs.readFileSync(path.join(HERE, 'fixtures', 'c1_init_b2c2625.json'), 'utf8'));
const digest = (v) => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 16);
const DEG = Math.PI / 180;
const usedDifficulty = (st, s) => (s.team === 'green' ? 'officer' : st.difficulty);
const NEW_FIELDS = ['holdUntil', 'holdReadyAt', 'probeUntil', 'patrolDir'];

test('C1.0 rule 1: createMatch gives the baseline lineup, islands, spawn points and main rng state (fixture from b2c2625: 3784 configurations incl. custom rosters and odd seeds)', () => {
  assert.equal(FIXTURE.base, 'b2c2625');
  assert.ok(FIXTURE.hashed.length >= 3700, 'fixture incomplete');
  const bad = [];
  for (const [seed, playerClass, difficulty, teammates, want] of FIXTURE.hashed) {
    const opts = teammates ? { seed, playerClass, difficulty, teammates } : { seed, playerClass, difficulty };
    const got = digest(projectInit(E.createMatch(opts)));
    if (got !== want) bad.push(JSON.stringify(opts));
    if (bad.length >= 10) break;
  }
  assert.deepEqual(bad, [], 'initial lineup / islands / spawns / main rng differ from the baseline for these configurations');
  for (const { opts, init } of FIXTURE.full) {
    const d = approxDiffs(projectInit(E.createMatch(opts)), init, { tol: 0 });
    assert.deepEqual(d, [], `${JSON.stringify(opts)}: differs from the baseline`);
  }
});

// Number of main-stream draws between two rng states (the main stream is the mulberry32 counter, GT1:
// every draw adds 0x6d2b79f5). Returns -1 when no count up to `max` explains the change.
function draws(r0, r1, max = 400) {
  let r = r0 | 0;
  for (let n = 0; n <= max; n++) {
    if (r === (r1 | 0)) return n;
    r = (r + 0x6d2b79f5) | 0;
  }
  return -1;
}

test('C1.0 rule 1: the new random numbers (hold length) never draw from the main stream: a frame that starts a hold draws exactly as many main numbers as a frame that fires the same volley inside a hold', () => {
  // A red AI gun ship fires at the revealed player BB; nothing else in the match uses randomness
  // (no carriers, no planes in the air, no player shots).
  for (const cls of ['DD', 'CA', 'BB']) {
    const { state: st } = findMatch({ playerClass: 'BB', difficulty: 'officer' }, (s) => reds(s).some((r) => r.cls === cls));
    const R = reds(st).find((r) => r.cls === cls);
    isolate(st, [0, R.id]);
    setIslands(st, []);
    const p = ship(st, 0);
    const g = E.SHIP_SPECS[cls].gun;
    const P = { x: 600, y: 450 };
    const RP = { x: 600 + Math.min(400, g.range - 30), y: 450 };
    const byKind = { start: new Set(), inHold: new Set(), free: new Set(), none: new Set() };
    let starts = 0;
    for (let f = 0; f < 60 * 40 && !st.result; f++) {
      pin(p, P.x, P.y, 0);
      p.revealedUntil = 1e9;
      refill(p);
      pinPos(R, RP.x, RP.y);
      refill(R);
      R.probeUntil = 0;
      const r0 = st.rng;
      const h0 = R.holdUntil;
      const reload0 = R.reload;
      E.step(st, null);
      const now = st.tick * E.DT;
      const n = draws(r0, st.rng);
      assert.ok(n >= 0, `${cls} tick ${st.tick}: main rng moved in a way no number of draws explains`);
      const fired = R.reload > reload0 + 1e-9;
      const started = typeof R.holdUntil === 'number' && R.holdUntil !== h0 && R.holdUntil > now;
      if (started) starts++;
      const kind = !fired ? 'none' : started ? 'start' : h0 > now ? 'inHold' : 'free';
      byKind[kind].add(n);
    }
    assert.ok(starts >= 3, `${cls}: only ${starts} holds started in 40 s (Ship.holdUntil ${typeof R.holdUntil}); the check needs holds (C1.3)`);
    assert.deepEqual([...byKind.none], [0], `${cls}: frames without a volley drew main numbers ${[...byKind.none]}`);
    const fire = new Set([...byKind.inHold, ...byKind.free]);
    assert.equal(fire.size, 1, `${cls}: volleys draw different numbers of main draws ${[...fire]}`);
    assert.deepEqual([...byKind.start], [...fire], `${cls}: a volley that starts a hold draws ${[...byKind.start]} main numbers, other volleys ${[...fire]}`);
  }
});

// Seeded player input with the new specialAt field (valid points, null, absent).
function playerInput(r, f) {
  const k = r.next();
  const specialAt = k < 0.3 ? { x: r.next() * 1600, y: r.next() * 900 } : k < 0.6 ? null : undefined;
  const o = inp({
    rudder: [-1, 0, 1][Math.floor(r.next() * 3)],
    gear: f % 90 === 0 ? (r.next() < 0.6 ? 1 : -1) : 0,
    fireForward: r.next() < 0.06,
    fireAt: r.next() < 0.04 ? { x: r.next() * 1600, y: r.next() * 900 } : null,
    special: r.next() < 0.02,
  });
  if (specialAt !== undefined) o.specialAt = specialAt;
  return o;
}

const CASES = [
  { seed: 5, playerClass: null, difficulty: 'officer' },
  { seed: 9, playerClass: null, difficulty: 'recruit' },
  { seed: 12, playerClass: 'DD', difficulty: 'veteran' },
  { seed: 31, playerClass: 'CA', difficulty: 'officer' },
  { seed: 44, playerClass: 'BB', difficulty: 'recruit' },
];

// Plain data only: numbers, strings, booleans, null, plain objects and arrays (no functions, Maps, class instances).
function notPlain(v, p) {
  if (v === null || ['number', 'string', 'boolean'].includes(typeof v)) return null;
  if (typeof v !== 'object') return `${p}: ${typeof v}`;
  const proto = Object.getPrototypeOf(v);
  if (Array.isArray(v)) {
    for (let i = 0; i < v.length; i++) {
      const b = notPlain(v[i], `${p}[${i}]`);
      if (b) return b;
    }
    return null;
  }
  if (proto !== Object.prototype && proto !== null) return `${p}: object with prototype ${proto && proto.constructor && proto.constructor.name}`;
  for (const [k, x] of Object.entries(v)) {
    const b = notPlain(x, `${p}.${k}`);
    if (b) return b;
  }
  return null;
}

test('C1.0 rule 2: same seed and input replay to identical states including the new Ship fields; aiInput() queries inserted anywhere change nothing; a structuredClone of the state mid-match continues identically', () => {
  let holdsSeen = 0;
  for (const opts of CASES) {
    const a = E.createMatch(opts);
    const b = E.createMatch(opts);
    const ra = mulberry32Ref(opts.seed * 31 + 7);
    const rb = mulberry32Ref(opts.seed * 31 + 7);
    const rq = mulberry32Ref(opts.seed * 131 + 3);
    let c = null;
    let rc = null;
    for (let f = 0; f < 4200 && !a.result; f++) {
      if (f === 1500) {
        c = structuredClone(a);
        rc = mulberry32Ref(0);
        // replay the input generator up to here
        rc = mulberry32Ref(opts.seed * 31 + 7);
        for (let g = 0; g < 1500; g++) playerInput(rc, g);
      }
      if (rq.next() < 0.35) {
        for (const s of b.ships) E.aiInput(b, s.id, usedDifficulty(b, s));
      }
      const ia = opts.playerClass ? playerInput(ra, f) : null;
      const ib = opts.playerClass ? playerInput(rb, f) : null;
      E.step(a, ia);
      E.step(b, ib);
      if (c) E.step(c, opts.playerClass ? playerInput(rc, f) : null);
      for (const s of a.ships) if (typeof s.holdUntil === 'number' && s.holdUntil > 0 && s.holdUntil > a.tick * E.DT) holdsSeen++;
      if (f % 300 === 0 || a.result) {
        assert.deepStrictEqual(b, a, `${JSON.stringify(opts)} frame ${f}: replay with aiInput queries differs`);
        if (c) assert.deepStrictEqual(c, a, `${JSON.stringify(opts)} frame ${f}: structuredClone continuation differs`);
      }
    }
    assert.deepStrictEqual(b, a, `${JSON.stringify(opts)}: final states differ`);
    for (const s of a.ships) {
      for (const k of NEW_FIELDS) assert.ok(typeof s[k] === 'number' && Number.isFinite(s[k]), `${JSON.stringify(opts)} ship ${s.id}: Ship.${k} must be a finite number (C1.3/C1.4), got ${s[k]}`);
      assert.equal(notPlain(s, `ship ${s.id}`), null, 'Ship must hold plain data only (C1.0 rule 1: no functions or stateful objects)');
    }
  }
  assert.ok(holdsSeen > 100, `replays never had a ship holding (${holdsSeen} ship-frames); the new fields were not exercised`);
});

test('C1.0 rule 2: aiInput() is a preview: it never changes the state, also while ships hold or patrol (new counters advance only in step)', () => {
  const st = E.createMatch({ seed: 77, playerClass: null, difficulty: 'veteran' });
  let checked = 0;
  for (let f = 0; f < 3000 && !st.result; f++) {
    if (f % 7 === 0) {
      const before = structuredClone(st);
      for (const s of st.ships) {
        E.aiInput(st, s.id, usedDifficulty(st, s));
        E.aiInput(st, s.id, usedDifficulty(st, s));
      }
      assert.deepStrictEqual(st, before, `frame ${f}: aiInput changed the state`);
      if (st.ships.some((s) => s.holdUntil > st.tick * E.DT)) checked++;
    }
    E.step(st, null);
  }
  assert.ok(checked >= 20, `aiInput was checked on only ${checked} frames with a ship holding (C1.3 holds needed)`);
});

test('C1.0 rule 3: from the same pre-launch state, a player DD launch without specialAt, with specialAt: null and the old bow direction give the same torpedoes and the same state', () => {
  let launches = 0;
  for (const seed of [2, 6, 19, 23, 40]) {
    const st = E.createMatch({ seed, playerClass: 'DD', difficulty: 'officer' });
    const r = mulberry32Ref(seed);
    for (let f = 0; f < 900 && !st.result; f++) {
      const p = ship(st, 0);
      if (p.alive && p.specialCd === 0 && f % 37 === 11) {
        const A = structuredClone(st);
        const B = structuredClone(st);
        const h0 = p.heading;
        const n0 = A.torpedoes.length;
        E.step(A, { gear: 0, rudder: 0, fireAt: null, fireForward: false, special: true });
        E.step(B, { gear: 0, rudder: 0, fireAt: null, fireForward: false, special: true, specialAt: null });
        assert.deepStrictEqual(B, A, `seed ${seed} frame ${f}: specialAt: null differs from no specialAt`);
        const mine = A.torpedoes.slice(n0).filter((t) => t.sourceId === 0);
        assert.equal(mine.length, 3, `seed ${seed} frame ${f}: launch made ${mine.length} player torpedoes`);
        mine.forEach((t, i) => {
          const want = h0 + (i - 1) * 8 * DEG;
          assert.ok(Math.abs(wrapAngle(t.heading - want)) < 1e-9, `seed ${seed} frame ${f}: torpedo ${i} heading ${t.heading}, old bow rule gives ${want}`);
        });
        launches++;
      }
      E.step(st, inp({ rudder: [-1, 0, 1][Math.floor(r.next() * 3)], gear: f % 120 === 0 ? 1 : 0 }));
    }
  }
  assert.ok(launches >= 10, `only ${launches} launches compared`);
});
