// C plan v3.1, section 2 (C1): values and exports the plan fixes exactly, and the initial values of the new
// Ship fields. C1.1 speed table, C1.2 maxHp formula, C1.3 DIFFICULTY params and recruit spreadMul, C1.4
// probeUntil / patrolDir, C1.5 BB fan gun, C1.6 carrier numbers, C1.7 RADAR, C1.8 DD_TORPEDO, C1.9 functions.
// Values the developer tunes (k in C1.2) are not fixed here. ASCII-only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { E, inp } from './helpers/scenario.mjs';

const CLASSES = ['DD', 'CA', 'BB', 'CV', 'SS'];
// Baseline b2c2625 values (A/B plan) the C plan keeps or scales.
const ORIG_HP = { DD: 90, CA: 150, BB: 240, CV: 120, SS: 60 };
const ORIG_ACCEL = { DD: 60, CA: 45, BB: 30, CV: 30, SS: 30 };
const ORIG_TURN = { DD: 1.6, CA: 1.1, BB: 0.7, CV: 0.7, SS: 1 };

export function needExport(name, kind, item) {
  const v = E[name];
  if (kind === 'function') assert.equal(typeof v, 'function', `engine.ts must export function ${name} (C plan ${item}); it is missing`);
  else assert.ok(v !== null && typeof v === 'object', `engine.ts must export object ${name} (C plan ${item}); it is missing`);
  return v;
}

test('C1.1 maxSpeed table DD 90, CA 71, BB 53, CV 49, SS 45; accel and turnRate unchanged', () => {
  const want = { DD: 90, CA: 71, BB: 53, CV: 49, SS: 45 };
  for (const c of CLASSES) {
    assert.equal(E.SHIP_SPECS[c].maxSpeed, want[c], `${c}.maxSpeed (C1.1 table)`);
    assert.equal(E.SHIP_SPECS[c].accel, ORIG_ACCEL[c], `${c}.accel must stay ${ORIG_ACCEL[c]} (C1.1)`);
    assert.equal(E.SHIP_SPECS[c].turnRate, ORIG_TURN[c], `${c}.turnRate must stay ${ORIG_TURN[c]} (C1.1)`);
  }
});

test('C1.1 no AI ship ever goes faster than the new maxSpeed (watch matches, every frame)', () => {
  const want = { DD: 90, CA: 71, BB: 53, CV: 49, SS: 45 };
  const bad = [];
  for (const [seed, difficulty] of [[1, 'officer'], [2, 'recruit'], [3, 'veteran'], [4, 'officer']]) {
    const st = E.createMatch({ seed, playerClass: null, difficulty });
    for (let f = 0; f < 3600 && !st.result; f++) {
      E.step(st, null);
      for (const s of st.ships) if (s.alive && Math.abs(s.speed) > want[s.cls] + 1e-9) bad.push(`seed ${seed} tick ${st.tick} ship ${s.id} ${s.cls} speed ${s.speed.toFixed(2)}`);
      if (bad.length > 5) break;
    }
  }
  assert.deepEqual(bad.slice(0, 5), []);
});

test('C1.2 maxHp = max(1, round(original maxHp x k)) with one common k in (0, 1] for all five classes; a match starts at full hp', () => {
  // Interval of k for each class: round(o * k) = h  <=>  k in [(h - 0.5) / o, (h + 0.5) / o); with the max(1, .)
  // floor, h = 1 also allows any smaller k > 0. (Math.round rounds .5 up.)
  let lo = 0; // max of the closed lower ends
  let hi = Infinity; // min of the open upper ends
  const rows = [];
  for (const c of CLASSES) {
    const h = E.SHIP_SPECS[c].maxHp;
    const o = ORIG_HP[c];
    assert.ok(Number.isInteger(h) && h >= 1, `${c}.maxHp ${h} must be an integer >= 1 (C1.2 formula)`);
    const a = h === 1 ? 0 : (h - 0.5) / o;
    const b = (h + 0.5) / o;
    rows.push(`${c} ${o} -> ${h}: k in [${a.toFixed(5)}, ${b.toFixed(5)})`);
    lo = Math.max(lo, a);
    hi = Math.min(hi, b);
  }
  // k must also lie in (0, 1]: some k with max(lo, tiny) <= k < hi and k <= 1.
  const ok = lo < hi && lo <= 1 && hi > 0;
  assert.ok(ok, `no common k in (0, 1] fits all classes: ${rows.join('; ')}`);
  for (const seed of [1, 2, 3]) {
    const st = E.createMatch({ seed, playerClass: 'DD', difficulty: 'officer' });
    for (const s of st.ships) assert.equal(s.hp, E.SHIP_SPECS[s.cls].maxHp, `seed ${seed} ship ${s.id}: starts below maxHp`);
  }
});

test('C1.3 DIFFICULTY gains holdSeconds (recruit 5, officer 2.5, veteran 1.2) and reloadMul (recruit 1.4, others 1); recruit spreadMul is 2.0', () => {
  const hold = { recruit: 5, officer: 2.5, veteran: 1.2 }; // plan v3.7: recruit 5 (was 4)
  const mul = { recruit: 1.4, officer: 1, veteran: 1 };
  for (const d of ['recruit', 'officer', 'veteran']) {
    assert.equal(E.DIFFICULTY[d].holdSeconds, hold[d], `DIFFICULTY.${d}.holdSeconds (C1.3)`);
    assert.equal(E.DIFFICULTY[d].reloadMul, mul[d], `DIFFICULTY.${d}.reloadMul (C1.3)`);
  }
  assert.equal(E.DIFFICULTY.recruit.spreadMul, 2.0, 'DIFFICULTY.recruit.spreadMul (C1.3: 1.6 -> 2.0)');
  assert.ok(Object.isFrozen(E.DIFFICULTY.recruit), 'DIFFICULTY must stay deep-frozen');
});

test('C1.5 BB gun shells 5, damage 8, fan 8 (degrees); DD and CA guns have fan 0; CV and SS still have no gun', () => {
  const g = E.SHIP_SPECS.BB.gun;
  assert.equal(g.shells, 5, 'BB.gun.shells (C1.5)');
  assert.equal(g.damage, 8, 'BB.gun.damage (C1.5)');
  assert.equal(g.fan, 8, 'BB.gun.fan in degrees (C1.5)');
  for (const c of ['DD', 'CA']) assert.equal(E.SHIP_SPECS[c].gun.fan, 0, `${c}.gun.fan must be 0 (C1.5: every gun has fan)`);
  for (const c of ['CV', 'SS']) assert.equal(E.SHIP_SPECS[c].gun, null, `${c}.gun`);
});

test('C1.6 / C1.7 SPECIAL_COOLDOWN = { torpedo: 8, radar: 20, planes: 8, subTorpedo: 10 }', () => {
  assert.deepEqual({ ...E.SPECIAL_COOLDOWN }, { torpedo: 8, radar: 20, planes: 8, subTorpedo: 10 });
});

test('C1.7 engine exports RADAR = { range: 750, duration: 9, cooldown: 20, pulseEvery: 3 } and its cooldown is the SPECIAL_COOLDOWN entry', () => {
  const R = needExport('RADAR', 'object', 'C1.7');
  assert.deepEqual({ ...R }, { range: 750, duration: 9, cooldown: 20, pulseEvery: 3 });
  assert.equal(R.cooldown, E.SPECIAL_COOLDOWN.radar);
});

test('C1.8 engine exports DD_TORPEDO = { count: 3, speed: 160, range: 450, spacingDegrees: 8 } (the numbers the DD torpedo uses, plan 3.2)', () => {
  const T = needExport('DD_TORPEDO', 'object', 'C1.8');
  assert.deepEqual({ ...T }, { count: 3, speed: 160, range: 450, spacingDegrees: 8 });
});

test('C1.9 engine exports the pure functions autoTarget(state, shooterId) and aimPoint(state, shooterId, targetId, speed?)', () => {
  needExport('autoTarget', 'function', 'C1.9');
  needExport('aimPoint', 'function', 'C1.9');
});

test('C1.3 / C1.4 new Ship fields at createMatch: holdUntil 0, holdReadyAt 0; patrolDir -1 for y < 450 else +1; numbers on every ship', () => {
  for (let seed = 1; seed <= 40; seed++) {
    for (const playerClass of ['DD', 'CA', 'BB', null]) {
      const st = E.createMatch({ seed, playerClass, difficulty: 'officer' });
      for (const s of st.ships) {
        const tag = `seed ${seed} ${playerClass} ship ${s.id}`;
        assert.equal(s.holdUntil, 0, `${tag}: Ship.holdUntil must start at 0 (C1.3)`);
        assert.equal(s.holdReadyAt, 0, `${tag}: Ship.holdReadyAt must start at 0 (C1.3)`);
        assert.ok(typeof s.probeUntil === 'number' && Number.isFinite(s.probeUntil), `${tag}: Ship.probeUntil must be a finite number (C1.4), got ${s.probeUntil}`);
        if (!s.isPlayer) assert.equal(s.patrolDir, s.y < 450 ? -1 : 1, `${tag}: Ship.patrolDir at y ${s.y} (C1.4)`);
        else assert.ok(s.patrolDir === 1 || s.patrolDir === -1, `${tag}: Ship.patrolDir must be +1 or -1`);
      }
    }
  }
});

test('C1.4 probeUntil of AI ships: DD in [8, 12] s, other classes in [12, 20] s; spread over the range; ships of one match get different values', () => {
  const vals = { DD: [], other: [] };
  let matches = 0;
  let distinct = 0;
  for (let seed = 1; seed <= 300; seed++) {
    for (const playerClass of ['DD', null]) {
      const st = E.createMatch({ seed, playerClass, difficulty: ['recruit', 'officer', 'veteran'][seed % 3] });
      const ai = st.ships.filter((s) => !s.isPlayer);
      for (const s of ai) {
        const v = s.probeUntil;
        const tag = `seed ${seed} ship ${s.id} ${s.cls}: probeUntil ${v}`;
        assert.ok(typeof v === 'number' && Number.isFinite(v), `${tag} must be a finite number (C1.4)`);
        if (s.cls === 'DD') assert.ok(v >= 8 && v <= 12, `${tag} outside [8, 12]`);
        else assert.ok(v >= 12 && v <= 20, `${tag} outside [12, 20]`);
        (s.cls === 'DD' ? vals.DD : vals.other).push(v);
      }
      matches++;
      if (new Set(ai.map((s) => s.probeUntil)).size === ai.length) distinct++;
    }
  }
  const mm = (a) => [Math.min(...a), Math.max(...a)];
  const [dMin, dMax] = mm(vals.DD);
  const [oMin, oMax] = mm(vals.other);
  assert.ok(vals.DD.length >= 200 && dMin < 8.4 && dMax > 11.6, `DD probeUntil does not spread over [8, 12]: ${vals.DD.length} values in [${dMin}, ${dMax}]`);
  assert.ok(oMin < 12.8 && oMax > 19.2, `probeUntil of other classes does not spread over [12, 20]: [${oMin}, ${oMax}]`);
  assert.ok(distinct / matches >= 0.9, `only ${distinct} of ${matches} matches give every AI ship its own probeUntil (independent per-ship random)`);
});

test('C1.4 probeUntil and patrolDir do not depend on difficulty or on the player input; they never change while the match runs', () => {
  for (const seed of [5, 17, 99]) {
    const a = E.createMatch({ seed, playerClass: null, difficulty: 'recruit' });
    for (const s of a.ships) assert.ok(typeof s.probeUntil === 'number' && typeof s.patrolDir === 'number', `Ship.probeUntil / patrolDir missing (C1.4): ${s.probeUntil} / ${s.patrolDir}`);
    const b = E.createMatch({ seed, playerClass: null, difficulty: 'veteran' });
    assert.deepEqual(a.ships.map((s) => s.probeUntil), b.ships.map((s) => s.probeUntil), `seed ${seed}: probeUntil depends on difficulty`);
    const p0 = a.ships.map((s) => s.probeUntil);
    for (let f = 0; f < 1500 && !a.result; f++) {
      E.step(a, null);
      const now = a.ships.map((s) => s.probeUntil);
      assert.deepEqual(now, p0, `seed ${seed} tick ${a.tick}: probeUntil changed during the match`);
    }
  }
  const c = E.createMatch({ seed: 8, playerClass: 'CA', difficulty: 'officer' });
  const d = E.createMatch({ seed: 8, playerClass: 'CA', difficulty: 'officer' });
  E.step(c, inp({ rudder: 1, fireForward: true }));
  E.step(d, inp({ special: true }));
  assert.deepEqual(c.ships.map((s) => s.probeUntil), d.ships.map((s) => s.probeUntil), 'player input changed probeUntil');
});
