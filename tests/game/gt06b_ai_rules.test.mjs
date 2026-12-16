// GT6 supplement (plan v9, A segment): D4 sweep center after the player sinks, and the D5 AI rules that can
// be built directly: target choice (v8: nearest seen enemy for all difficulties), retreat, reaction delay, fire only in range,
// keep distance (DD/CA/BB), CV behind the centroid, SS closing in, teammates use officer. ASCII-only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { E, inp, ship, isolate, setIslands, pin, pinPos, refill, findMatch, reds, greens, hitEvents, eventsOf, vis, worstFrameDamage, polarFrom, DEG } from './helpers/scenario.mjs';
import { mulberry32Ref } from './helpers/geom.mjs';
import { rectIsland, bearing, wrapAngle } from './helpers/geom.mjs';

const frames = (sec) => Math.round(sec / E.DT);
const det = (cls) => E.SHIP_SPECS[cls].detectRange;
const gunOf = (s) => E.SHIP_SPECS[s.cls].gun;
const noRadar = (s) => E.SHIP_SPECS[s.cls].special !== 'radar';
const KEEP = { DD: 0.5, CA: 0.7, BB: 0.85 };
const other = (team) => (team === 'green' ? 'red' : 'green');
const aiShips = (st, team) => st.ships.filter((s) => s.team === team && !s.isPlayer);
const deg = (r) => (r * 180) / Math.PI;

// ---------------- D4 ----------------

test('GT6 D4: after the player sinks, the green sweep turns around the living ship with the lowest id', () => {
  const d = 430;
  // B0 (R1): the green lineup is fixed with teammates (ship 1 is an SS: detectRange 0 < d - 10, and it can
  // neither shoot nor launch at 430), and the test asserts that nobody fires, launches or sends planes, so
  // the targets are seen only by the sweep. Only the red lineup comes from the seed search.
  const pred = (s) => det(ship(s, 1).cls) < d - 10 && reds(s).filter((r) => noRadar(r) && det(r.cls) >= d + 10).length >= 2;
  const { state: st } = findMatch({ playerClass: 'DD', difficulty: 'recruit', teammates: ['SS', 'CA', 'BB'] }, pred);
  assert.equal(ship(st, 1).cls, 'SS', 'precondition: ship 1 is the SS given in teammates');
  const [X, Y] = reds(st).filter((r) => noRadar(r) && det(r.cls) >= d + 10);
  isolate(st, [0, 1, 2, X.id, Y.id]);
  setIslands(st, []);
  const p = ship(st, 0);
  p.x = 300;
  p.y = 450;
  p.alive = false;
  p.hp = 0;
  const S1 = { x: 600, y: 450 };
  const S2 = { x: 100, y: 800 };
  // v10: the pair is turned by 7.3 deg so that no target bearing falls on a multiple of the per-frame sweep
  // step (2 deg): a bearing exactly on a step boundary is swept or missed depending on float rounding.
  const PX = polarFrom(S1, 7.3 * DEG, d);
  const PY = polarFrom(S1, (7.3 - 90) * DEG, d);
  let fx = -1;
  let fy = -1;
  for (let f = 0; f < frames(E.SWEEP_PERIOD) * 2 + 10 && (fx < 0 || fy < 0); f++) {
    pin(ship(st, 1), S1.x, S1.y);
    pin(ship(st, 2), S2.x, S2.y);
    pin(X, PX.x, PX.y);
    pin(Y, PY.x, PY.y);
    E.step(st, null);
    assert.equal(st.result, null);
    const shots = st.events.filter((e) => e && ['fire', 'torpedo', 'planes'].includes(e.type)).map((e) => e.type);
    assert.deepEqual(shots, [], `frame ${f}: precondition: nobody fires, launches or sends planes (a shot reveals the shooter)`);
    if (fx < 0 && vis(st, 'green', X.id) === 1) fx = f;
    if (fy < 0 && vis(st, 'green', Y.id) === 1) fy = f;
  }
  assert.ok(fx >= 0 && fy >= 0, 'targets never swept');
  const P = frames(E.SWEEP_PERIOD);
  const dlt = (((fy - fx) % P) + P) % P;
  // Bearings from ship 1 differ by 90 deg -> P/4 or 3P/4; from ship 2 or the dead player they differ by ~37 or ~55 deg.
  // ship 1 is the only green ship within detectRange of X and Y (ship 2 and the dead player are > 900 away).
  assert.ok(Math.abs(dlt - P / 4) <= 1 || Math.abs(dlt - (3 * P) / 4) <= 1, `sweep timing gap ${dlt} frames: sweep is not centered on ship 1 (expected ${P / 4} or ${(3 * P) / 4})`);
});

// ---------------- D5 target choice ----------------

// V and T (AI, same team); enemies N and L, L with less hp than N (L at maxHp - 1, N full).
// Phase 1 (300 frames): only L is seen (N waits unseen far away), so T, 120 from L, engages L.
// Phase 2 (900 frames): N appears 120 from V. lIn: L inside V's gun range (Dl = range - 80) or outside it
// (Dl = range + 60). N is out of T's range (T's range <= V's). Returns V's hits on N and L in phase 2
// (from 120 frames after N appears, so shells fired before the switch have landed).
// Layout: N (200, 330) - V (200, 450) ... L (200 + Dl, 450) - T (320 + Dl, 450); N hidden at (1550, 50).
function focusScenario({ playerClass, difficulty, team, lIn }) {
  const pick = (s) => {
    const sh = aiShips(s, team).filter((x) => gunOf(x) && gunOf(x).range >= 260 && gunOf(x).range <= 660);
    const op = aiShips(s, other(team));
    for (const V of sh) for (const T of sh) {
      if (T === V || !gunOf(T) || gunOf(T).range > gunOf(V).range) continue;
      for (const N of op) for (const L of op) {
        if (N === L || !gunOf(N)) continue;
        const mN = E.SHIP_SPECS[N.cls].maxHp;
        const mL = E.SHIP_SPECS[L.cls].maxHp;
        if (mL > mN) continue;
        if (worstFrameDamage(V.cls) + worstFrameDamage(T.cls) >= mL - 1) continue;
        if (worstFrameDamage(N.cls) + worstFrameDamage(L.cls) >= Math.min(E.SHIP_SPECS[V.cls].maxHp, E.SHIP_SPECS[T.cls].maxHp)) continue;
        return [V, T, N, L];
      }
    }
    return null;
  };
  const { state: st } = findMatch({ playerClass, difficulty }, (s) => pick(s) !== null, 1, 20000);
  const [V, T, N, L] = pick(st);
  const keep = [V.id, T.id, N.id, L.id];
  if (playerClass !== null) keep.push(0);
  isolate(st, keep);
  setIslands(st, []);
  const r = gunOf(V).range;
  const Dl = lIn ? r - 80 : r + 60;
  const PV = { x: 200, y: 450 };
  const PN = { x: 200, y: 330 };
  const HIDE = { x: 1550, y: 50 };
  const PL = { x: 200 + Dl, y: 450 };
  const PT = { x: 320 + Dl, y: 450 };
  assert.ok(Math.hypot(PT.x - PN.x, PT.y - PN.y) > gunOf(T).range + 20, 'precondition: N out of T range');
  let hN = 0;
  let hL = 0;
  for (let f = 0; f < 1200; f++) {
    const n = f < 300 ? HIDE : PN;
    pin(V, PV.x, PV.y);
    pin(T, PT.x, PT.y);
    pin(N, n.x, n.y);
    pin(L, PL.x, PL.y);
    refill(V);
    refill(T);
    refill(N);
    refill(L, E.SHIP_SPECS[L.cls].maxHp - 1);
    if (playerClass !== null && team === 'green') {
      pin(ship(st, 0), 1500, 850);
      refill(ship(st, 0));
    }
    E.step(st, null);
    if (f === 299) {
      assert.equal(vis(st, team, N.id), 0, 'precondition: N must be unseen in phase 1');
      assert.equal(vis(st, team, L.id), 1, 'precondition: L must be seen in phase 1');
    }
    if (f >= 420) {
      hN += hitEvents(st, (e) => e.sourceId === V.id && e.targetId === N.id).length;
      hL += hitEvents(st, (e) => e.sourceId === V.id && e.targetId === L.id).length;
    }
  }
  return { hN, hL, cls: `${V.cls}->${N.cls}/${L.cls}` };
}

// Plan v8: focus fire is cancelled (focusFire false for all three difficulties); a veteran, like recruit and
// officer, fires at the nearest seen enemy, also while a teammate is engaging a damaged enemy.
for (const [lIn, where] of [[true, 'inside'], [false, 'outside']]) {
  test(`GT6 D5 veteran (v8): fires at the nearest seen enemy although the team engages a damaged enemy ${where} its range`, () => {
    const r = focusScenario({ playerClass: null, difficulty: 'veteran', team: 'red', lIn });
    assert.ok(r.hN >= 1, `veteran never hit the nearest enemy (${r.cls})`);
    assert.equal(r.hL, 0, `veteran focused the damaged target the team is engaging (${r.cls})`);
  });
}

for (const difficulty of ['recruit', 'officer']) {
  test(`GT6 D5 ${difficulty}: fires at the nearest seen enemy, not at the team's damaged target`, () => {
    const r = focusScenario({ playerClass: null, difficulty, team: 'red', lIn: true });
    assert.ok(r.hN >= 1, `${difficulty} never hit the nearest enemy (${r.cls})`);
    assert.equal(r.hL, 0, `${difficulty} focused the damaged target (${r.cls})`);
  });
}

test('GT6 D5 teammates use officer: in a veteran player match an AI teammate fires at the nearest enemy (no focus fire)', () => {
  const r = focusScenario({ playerClass: 'BB', difficulty: 'veteran', team: 'green', lIn: true });
  assert.ok(r.hN >= 1, `teammate never hit the nearest enemy (${r.cls})`);
  assert.equal(r.hL, 0, `teammate focused like a veteran (${r.cls})`);
});

// ---------------- D5 retreat ----------------

// R (AI) faces a seen enemy E to the east (beyond R's keep distance, behind a wall so nobody can hit anyone);
// its two teammates sit west around C = (300, 450). Returns |final heading - bearing to C| in degrees.
function retreatScenario({ playerClass, difficulty, team, frac, nearC, dC }) {
  const pick = (s) => {
    const R = aiShips(s, team).find((x) => KEEP[x.cls]);
    if (!R) return null;
    // Teammates: for the green team of a player match the player is one of them.
    const mates = s.ships.filter((x) => x.team === team && x !== R).sort((x, y) => (y.isPlayer ? 1 : 0) - (x.isPlayer ? 1 : 0));
    const En = s.ships.find((x) => x.team === other(team) && E.SHIP_SPECS[x.cls].special !== 'planes');
    return mates.length >= 2 && En ? [R, mates[0], mates[1], En] : null;
  };
  const { state: st } = findMatch({ playerClass, difficulty }, (s) => pick(s) !== null);
  const [R, M1, M2, En] = pick(st);
  isolate(st, [R.id, M1.id, M2.id, En.id]);
  const C = { x: 300, y: 450 };
  // dC (v10): R sits dC east of the centroid C; otherwise 100 (nearC) or 500.
  const R0 = dC !== undefined ? { x: 300 + dC, y: 450 } : nearC ? { x: 400, y: 450 } : { x: 800, y: 450 };
  const DE = KEEP[R.cls] * gunOf(R).range + 80;
  const PE = { x: R0.x + DE, y: R0.y };
  setIslands(st, [rectIsland(R0.x + DE / 2 - 5, R0.y - 100, R0.x + DE / 2 + 5, R0.y + 100)]);
  R.heading = Math.PI / 2;
  const hp = frac * E.SHIP_SPECS[R.cls].maxHp;
  for (let f = 0; f < 300; f++) {
    pinPos(R, R0.x, R0.y);
    refill(R, hp);
    pin(M1, C.x, C.y - 50);
    pin(M2, C.x, C.y + 50);
    refill(M1);
    refill(M2);
    pin(En, PE.x, PE.y);
    refill(En);
    En.revealedUntil = 1e9;
    E.step(st, null);
  }
  assert.equal(vis(st, team, En.id), 1, 'precondition: the enemy must be seen');
  return { err: Math.abs(deg(wrapAngle(R.heading - bearing(R0, C)))), cls: R.cls };
}

const retreatCases = [
  ['red officer, hp 25%', { playerClass: null, difficulty: 'officer', team: 'red', frac: 0.25 }, true],
  ['red veteran, hp 25%', { playerClass: null, difficulty: 'veteran', team: 'red', frac: 0.25 }, true],
  ['red officer, hp 29%', { playerClass: null, difficulty: 'officer', team: 'red', frac: 0.29 }, true],
  ['red officer, hp 31%', { playerClass: null, difficulty: 'officer', team: 'red', frac: 0.31 }, false],
  ['red recruit (retreats false), hp 25%', { playerClass: null, difficulty: 'recruit', team: 'red', frac: 0.25 }, false],
  ['red officer, hp 25%, already within 150 of the centroid', { playerClass: null, difficulty: 'officer', team: 'red', frac: 0.25, nearC: true }, false],
  // v10 (B3), tightened in B0 (R4) from 200 / 120 to 160 / 140: the "back within 150 of the centroid" distance
  // itself: 160 away still retreats, 140 away engages.
  ['red officer, hp 25%, 160 from the centroid (B0)', { playerClass: null, difficulty: 'officer', team: 'red', frac: 0.25, dC: 160 }, true],
  ['red veteran, hp 25%, 160 from the centroid (B0)', { playerClass: null, difficulty: 'veteran', team: 'red', frac: 0.25, dC: 160 }, true],
  ['red officer, hp 25%, 140 from the centroid (B0)', { playerClass: null, difficulty: 'officer', team: 'red', frac: 0.25, dC: 140 }, false],
  ['red veteran, hp 25%, 140 from the centroid (B0)', { playerClass: null, difficulty: 'veteran', team: 'red', frac: 0.25, dC: 140 }, false],
  ['green teammate in a recruit player match (uses officer), hp 25%', { playerClass: 'BB', difficulty: 'recruit', team: 'green', frac: 0.25 }, true],
];
for (const [name, opts, retreats] of retreatCases) {
  test(`GT6 D5 retreat: ${name} -> ${retreats ? 'heads to the teammates centroid' : 'keeps engaging (not toward the centroid)'}`, () => {
    const r = retreatScenario(opts);
    if (retreats) assert.ok(r.err < 25, `${r.cls}: heading is ${r.err.toFixed(1)} deg off the centroid`);
    else assert.ok(r.err > 45, `${r.cls}: heading ${r.err.toFixed(1)} deg off the centroid, looks like a retreat`);
  });
}

// ---------------- D5 reaction, range ----------------

// Red gun ship G (no radar) pinned at distance D from the player DD; the player is unseen until it fires.
function gunnerMatch(D, seedFrom = 1) {
  const ok = (r) => noRadar(r) && gunOf(r) && gunOf(r).range >= Math.min(D + 20, 1e9);
  return (difficulty) => {
    const { state: st } = findMatch({ playerClass: 'DD', difficulty }, (s) => reds(s).some(ok), seedFrom);
    const G = reds(st).find(ok);
    isolate(st, [0, G.id]);
    setIslands(st, []);
    return { st, p: ship(st, 0), G };
  };
}

for (const difficulty of ['recruit', 'officer', 'veteran']) {
  test(`GT6 D5 reaction (${difficulty}): first shot at a newly seen enemy comes DIFFICULTY.reaction s later (+ up to two 15-frame decisions)`, () => {
    const D = Math.max(det('DD'), E.CLOSE_RANGE) + 70;
    const { st, p, G } = gunnerMatch(D)(difficulty);
    const PP = { x: 1100, y: 750 - D };
    const GP = { x: 1100, y: 750 };
    let F = -1;
    let Fa = -1;
    for (let f = 0; f < 600 && Fa < 0; f++) {
      pin(p, PP.x, PP.y, 0);
      refill(p);
      pin(G, GP.x, GP.y);
      const sf = st.stats.shotsFired;
      const want = f >= 300 && F < 0;
      E.step(st, want ? inp({ fireAt: { x: PP.x, y: 20 } }) : null);
      if (want && st.stats.shotsFired > sf) F = f;
      else if (eventsOf(st, 'fire').length) {
        assert.ok(F >= 0, `frame ${f}: AI fired before the player was ever seen`);
        Fa = f;
      }
    }
    assert.ok(F >= 0 && Fa >= 0, 'no reaction measured');
    const R = Math.round(E.DIFFICULTY[difficulty].reaction / E.DT);
    const delay = Fa - F;
    assert.ok(delay >= R - 1 && delay <= R + 31, `first AI shot ${delay} frames after the enemy was seen; reaction ${R} frames`);
  });
}

test('GT6 D5 AI fires only within gun range: a seen enemy 50 beyond range draws no fire; control 60 inside range does', () => {
  const ok = (r) => noRadar(r) && gunOf(r) && gunOf(r).range >= Math.max(det('DD'), E.CLOSE_RANGE) + 80;
  for (const inside of [false, true]) {
    const { state: st } = findMatch({ playerClass: 'DD', difficulty: 'officer' }, (s) => reds(s).some(ok));
    const G = reds(st).find(ok);
    isolate(st, [0, G.id]);
    setIslands(st, []);
    const p = ship(st, 0);
    const range = gunOf(G).range;
    const D = inside ? range - 60 : range + 50;
    const PP = { x: 800, y: 800 };
    const GP = { x: 800, y: 800 - D };
    let aiFire = 0;
    for (let f = 0; f < 600; f++) {
      if (!p.alive || st.result) {
        assert.ok(inside, 'player sunk by an enemy out of range');
        break;
      }
      pin(p, PP.x, PP.y, 0);
      refill(p);
      pin(G, GP.x, GP.y);
      const sf = st.stats.shotsFired;
      E.step(st, inp({ fireAt: { x: PP.x + 300, y: PP.y } }));
      const mine = st.stats.shotsFired > sf ? 1 : 0;
      aiFire += Math.max(0, eventsOf(st, 'fire').length - mine);
      if (!inside) assert.equal(vis(st, 'green', G.id), 0, `frame ${f}: the out-of-range AI revealed itself (fired?)`);
    }
    if (inside) assert.ok(aiFire >= 1, 'control: AI never fired at a seen enemy inside its range');
    else assert.equal(aiFire, 0, 'AI fired at an enemy beyond its gun range');
  }
});

// ---------------- D5 distance rules ----------------

// v9 round 3: BB added (0.85 x range); the BB case puts the player at x 600 so the start point stays inside the world.
// Tolerance tightened from max(60, 25%) to max(60, 15%) so that a BB keeping 0.6 x range fails.
for (const [cls, px] of [['DD', 800], ['CA', 800], ['BB', 600]]) {
  test(`GT6 D5 ${cls} keeps about ${KEEP[cls]} x gun range from its target (mean of the last 10 s, tolerance max(60, 15%))`, () => {
    const { state: st } = findMatch({ playerClass: 'BB', difficulty: 'officer' }, (s) => reds(s).some((r) => r.cls === cls));
    const R = reds(st).find((r) => r.cls === cls);
    isolate(st, [0, R.id]);
    setIslands(st, []);
    const p = ship(st, 0);
    const keep = KEEP[cls] * gunOf(R).range;
    const PP = { x: px, y: 450 };
    R.x = PP.x + 1.4 * keep;
    R.y = PP.y;
    R.heading = Math.PI;
    const ds = [];
    for (let f = 0; f < frames(25); f++) {
      pin(p, PP.x, PP.y, 0);
      refill(p);
      p.revealedUntil = 1e9;
      refill(R);
      E.step(st, null);
      ds.push(Math.hypot(R.x - PP.x, R.y - PP.y));
    }
    const last = ds.slice(-frames(10));
    const mean = last.reduce((a, b) => a + b, 0) / last.length;
    assert.ok(Math.abs(mean - keep) <= Math.max(60, 0.15 * keep), `${cls}: mean distance ${mean.toFixed(1)}, keep ${keep.toFixed(1)}`);
  });
}

// v10 (B7): the centroid includes the CV itself (plan D5, v10 note). With M1, M2 pinned around Cm the CV's
// own position moves the centroid: 200 behind the full centroid means the CV sits 300 east of Cm.
// B0 (R4): tightened. The CV stops somewhere inside a holding band around its point, so one run from one side
// is biased (A engine: 191 when it comes from the centroid side, 204 from beyond). The test now runs from both
// sides (CV starting 100 and 500 east of Cm) and requires the average of the two means within 12 of 200, and
// each run within 30. A engine: 197.5; "175 behind" gives 180.0 and "225 behind" 221.6.
function cvBehindRun(startX) {
  const ok = (s) => reds(s).some((r) => E.SHIP_SPECS[r.cls].special === 'planes') && reds(s).length >= 3;
  const { state: st } = findMatch({ playerClass: 'BB', difficulty: 'officer' }, ok);
  const cv = reds(st).find((r) => E.SHIP_SPECS[r.cls].special === 'planes');
  const [M1, M2] = reds(st).filter((r) => r !== cv);
  isolate(st, [0, cv.id, M1.id, M2.id]);
  setIslands(st, []);
  const p = ship(st, 0);
  const Cm = { x: 900, y: 450 };
  cv.x = startX;
  cv.y = 450;
  const xs = [];
  const ds = [];
  for (let f = 0; f < frames(25); f++) {
    pin(p, 150, 450, 0);
    refill(p);
    p.revealedUntil = 1e9;
    pin(M1, Cm.x, Cm.y - 100);
    pin(M2, Cm.x, Cm.y + 100);
    refill(M1);
    refill(M2);
    refill(cv);
    E.step(st, null);
    xs.push(cv.x);
    // Centroid of the whole red team (M1, M2 and the CV).
    const cx = (M1.x + M2.x + cv.x) / 3;
    const cy = (M1.y + M2.y + cv.y) / 3;
    ds.push(Math.hypot(cv.x - cx, cv.y - cy));
  }
  const n = frames(10);
  return { mx: xs.slice(-n).reduce((a, b) => a + b, 0) / n, md: ds.slice(-n).reduce((a, b) => a + b, 0) / n, Cm };
}

test('GT6 D5 CV stays about 200 behind its team centroid (centroid includes the CV, v10; away from the enemy; B0: from both sides, average within 12)', () => {
  const runs = [cvBehindRun(1000), cvBehindRun(1400)];
  for (const [i, r] of runs.entries()) {
    assert.ok(Math.abs(r.md - 200) <= 30, `run ${i}: CV mean distance to the team centroid (CV included) ${r.md.toFixed(1)}, plan 200`);
    assert.ok(r.mx > r.Cm.x + 100, `run ${i}: CV is not behind the centroid (mean x ${r.mx.toFixed(1)}, centroid x ${r.Cm.x}, enemy to the west)`);
  }
  const avg = (runs[0].md + runs[1].md) / 2;
  assert.ok(Math.abs(avg - 200) <= 12, `CV distance to the team centroid, average of both sides ${avg.toFixed(1)} (${runs.map((r) => r.md.toFixed(1)).join(', ')}), plan 200`);
});

test('GT6 D5 SS closes in on its target and launches only within torpedo range 400', () => {
  const { state: st } = findMatch({ playerClass: 'BB', difficulty: 'officer' }, (s) => reds(s).some((r) => r.cls === 'SS'));
  const ss = reds(st).find((r) => r.cls === 'SS');
  isolate(st, [0, ss.id]);
  setIslands(st, []);
  const p = ship(st, 0);
  const PP = { x: 500, y: 450 };
  ss.x = 1100;
  ss.y = 450;
  ss.heading = Math.PI;
  let launches = 0;
  let minD = Infinity;
  for (let f = 0; f < frames(30); f++) {
    pin(p, PP.x, PP.y, 0);
    refill(p);
    p.revealedUntil = 1e9;
    refill(ss);
    const d0 = Math.hypot(ss.x - PP.x, ss.y - PP.y);
    const n0 = st.torpedoes.length;
    E.step(st, null);
    const d1 = Math.hypot(ss.x - PP.x, ss.y - PP.y);
    minD = Math.min(minD, d1);
    if (st.torpedoes.length > n0) {
      launches++;
      assert.ok(Math.min(d0, d1) <= 400 + 1, `SS launched at distance ${d0.toFixed(1)} (> 400)`);
    }
  }
  assert.ok(minD <= 400, `SS never closed within 400 (min ${minD.toFixed(1)})`);
  assert.ok(launches >= 1, 'SS never launched');
});

// ======================= plan v9, round 3 =======================

const RED_SPAWN = { x: (1360 + 1520) / 2, y: (150 + 750) / 2 };

// Case "spawn": enemy west of the CV, the spawn centre east and 740 from the enemy: the CV must end near its
// spawn centre and >= 400 from the enemy. Case "keep": the enemy sits 140 from the CV's spawn centre, so
// going home would close in; the CV must never run in closer than 300 (turning takes time) and must stay
// >= 400 (minus 15) from it over the last 15 s.
for (const [name, PP, CV0, h0] of [['spawn', { x: 700, y: 450 }, { x: 900, y: 450 }, 0], ['keep', { x: 1300, y: 450 }, { x: 800, y: 450 }, Math.PI]]) {
  test(`GT6 D5 (v9, new) a CV left alone falls back toward its own spawn centre and stays >= 400 from the nearest seen enemy (${name})`, () => {
    const { state: st } = findMatch({ playerClass: 'BB', difficulty: 'officer' }, (s) => reds(s).some((r) => E.SHIP_SPECS[r.cls].special === 'planes'));
    const cv = reds(st).find((r) => E.SHIP_SPECS[r.cls].special === 'planes');
    isolate(st, [0, cv.id]);
    setIslands(st, []);
    const p = ship(st, 0);
    cv.x = CV0.x;
    cv.y = CV0.y;
    cv.heading = h0;
    const ds = [];
    const toSpawn = [];
    for (let f = 0; f < frames(30); f++) {
      pin(p, PP.x, PP.y, 0);
      p.revealedUntil = 1e9;
      refill(p);
      refill(cv);
      E.step(st, null);
      ds.push(Math.hypot(cv.x - PP.x, cv.y - PP.y));
      toSpawn.push(Math.hypot(cv.x - RED_SPAWN.x, cv.y - RED_SPAWN.y));
    }
    const d0 = Math.hypot(CV0.x - PP.x, CV0.y - PP.y);
    const minAll = Math.min(...ds);
    if (name === 'spawn') {
      const minLate = Math.min(...ds.slice(frames(12)));
      const meanSpawn = toSpawn.slice(-frames(5)).reduce((a, b) => a + b, 0) / frames(5);
      assert.ok(minAll >= d0 - 10, `CV closed in to ${minAll.toFixed(1)} from the enemy (started at ${d0})`);
      assert.ok(minLate >= 385, `after 12 s the CV came within ${minLate.toFixed(1)} of the enemy (keep >= 400)`);
      // B0 (R4): 150 -> 40 (the fallback point is the spawn centre itself; A engine: 11.9).
      assert.ok(meanSpawn <= 40, `CV mean distance to its spawn centre over the last 5 s: ${meanSpawn.toFixed(1)}`);
    } else {
      const minLate = Math.min(...ds.slice(frames(15)));
      assert.ok(minAll >= 300, `CV ran in to ${minAll.toFixed(1)} of the enemy sitting near its spawn centre`);
      assert.ok(minLate >= 385, `over the last 15 s the CV came within ${minLate.toFixed(1)} of the enemy (keep >= 400)`);
    }
  });
}

// C plan v3.1 C1.3 (v3.1 addition): the AI DD now holds after firing (rudder 0 and gear toward index 1 on every
// frame of a hold). A frame is under the hold override when now < holdUntil as it was BEFORE that step (the
// firing frame writes holdUntil but its movement input was made before the shot, so the hold counts from the
// next frame), unless that step ended the hold early (holdUntil set to now). The 15-frame phase check is kept
// unchanged for rudder changes between two frames that are both outside the override; changes at the frame a
// hold starts to apply or stops applying are left out. New per-frame checks: the first frame of a hold has
// rudder 0; in a hold the gear moves one step toward index 1 every frame; after a natural or early end the
// rudder is the cached decision again. The scene runs 1800 frames (was 900) so that at least 8 rudder changes
// still fall outside holds (the non-vacuity threshold is unchanged).
test('GT6 D5 AI decides every 15 frames: the rudder (read from per-frame heading changes) only changes on one 15-frame phase (frames outside C1.3 holds); hold frames follow the per-frame override', () => {
  const { state: st } = findMatch({ playerClass: 'BB', difficulty: 'officer' }, (s) => reds(s).some((r) => r.cls === 'DD'));
  const R = reds(st).find((r) => r.cls === 'DD');
  isolate(st, [0, R.id]);
  setIslands(st, []);
  const p = ship(st, 0);
  const RP = { x: 800, y: 450 };
  const rng = mulberry32Ref(4242);
  const tr = E.SHIP_SPECS.DD.turnRate * E.DT;
  let target = RP;
  const rud = [];
  const held = []; // override in effect on this frame
  const recs = [];
  let prevH = R.heading;
  for (let f = 0; f < 1800; f++) {
    if (f % 7 === 0) target = polarFrom(RP, rng.next() * 2 * Math.PI, 400);
    pin(p, target.x, target.y, 0);
    p.revealedUntil = 1e9;
    refill(p);
    pinPos(R, RP.x, RP.y);
    refill(R);
    prevH = R.heading;
    const h0 = R.holdUntil;
    const g0 = R.gear;
    E.step(st, null);
    const now = st.tick * E.DT;
    const k = wrapAngle(R.heading - prevH) / tr;
    const r = Math.round(k);
    assert.ok(Math.abs(k - r) < 0.05 && Math.abs(r) <= 1, `frame ${f}: heading change ${k.toFixed(3)} x turnRate*DT is not a rudder of -1, 0 or 1`);
    const early = typeof h0 === 'number' && R.holdUntil < h0 - 1e-12;
    const inHold = typeof h0 === 'number' && now < h0 - 1e-9 && !early;
    rud.push(r);
    held.push(inHold);
    recs.push({ f, r, g0, g1: R.gear, inHold, early, decRudder: R.decision.rudder });
  }
  const changes = [];
  for (let f = 1; f < rud.length; f++) if (rud[f] !== rud[f - 1] && !held[f] && !held[f - 1]) changes.push(f);
  assert.ok(changes.length >= 8, `only ${changes.length} rudder changes outside holds; the scenario does not exercise decisions`);
  const phases = [...new Set(changes.map((f) => f % 15))];
  assert.equal(phases.length, 1, `rudder changed on frames with different phases mod 15 (outside holds): ${changes.slice(0, 12).join(',')}`);
  // C1.3 per-frame checks.
  let starts = 0;
  let ends = 0;
  for (let i = 0; i < recs.length; i++) {
    const x = recs[i];
    if (x.inHold) {
      if (i > 0 && !recs[i - 1].inHold) {
        starts++;
        assert.equal(x.r, 0, `frame ${x.f}: first frame of a hold has rudder ${x.r}`);
      }
      assert.equal(x.r, 0, `frame ${x.f}: rudder ${x.r} in a hold`);
      assert.equal(x.g1, x.g0 + Math.sign(1 - x.g0), `frame ${x.f}: gear ${x.g0} -> ${x.g1} in a hold; must step toward index 1`);
    } else {
      if (i > 0 && recs[i - 1].inHold) ends++;
      assert.equal(x.r, Math.sign(x.decRudder), `frame ${x.f}: rudder ${x.r} outside a hold, cached decision ${x.decRudder}`);
    }
  }
  assert.ok(starts >= 5 && ends >= 5, `the 30 s scene must contain holds (C1.3 Ship.holdUntil ${typeof R.holdUntil}): ${starts} hold starts, ${ends} ends`);
});

// C plan v3.1 C1.5: the BB fires a fan, so the hit rate no longer measures the scatter. The fan base angle is
// taken off first: right after each AI volley, shell i (state.shells, firing order) minus the aim direction (the
// still target's bearing; no lead needed) minus (i - 2) x fan/4 is the Gaussian part. Its sd per difficulty is
// compared exactly as before: officer sd vs spread x 1 within 25%, recruit/officer and veteran/officer ratios vs
// the DIFFICULTY.spreadMul ratios within 25% (C1.3: recruit spreadMul 2.0, so recruit:officer:veteran = 2.0:1:0.6).
test('GT6 D5 spreadMul: an AI BB firing at a still target 600 away scatters with sd ~ spread x spreadMul after the C1.5 fan base angle is taken off (recruit:officer:veteran = 2.0:1:0.6)', () => {
  const D = 600;
  const sigma = {};
  const g0 = E.SHIP_SPECS.BB.gun;
  assert.equal(g0.fan, 8, 'precondition: BB.gun.fan must be 8 deg (C1.5)');
  for (const difficulty of ['recruit', 'officer', 'veteran']) {
    const res = [];
    let from = 1;
    for (let m = 0; m < 2; m++) {
      const { state: st, seed } = findMatch({ playerClass: 'BB', difficulty }, (s) => reds(s).some((r) => r.cls === 'BB'), from);
      from = seed + 1;
      const G = reds(st).find((r) => r.cls === 'BB');
      isolate(st, [0, G.id]);
      setIslands(st, []);
      const p = ship(st, 0);
      const g = gunOf(G);
      const N = frames(230);
      for (let f = 0; f < N && !st.result; f++) {
        pin(p, 400, 450, 0);
        p.revealedUntil = 1e9;
        refill(p);
        pin(G, 400 + D, 450);
        refill(G);
        const r0 = G.reload;
        E.step(st, null);
        if (!(G.reload > r0 + 1e-9)) continue;
        const aim = Math.atan2(450 - 450, 400 - (400 + D));
        const vol = st.shells.filter((x) => x.sourceId === G.id).slice(-g.shells);
        assert.equal(vol.length, g.shells, 'precondition: a whole volley in state.shells');
        vol.forEach((x, i) => {
          let d = x.heading - aim - (i - (g.shells - 1) / 2) * (g.fan / (g.shells - 1)) * DEG;
          d -= 2 * Math.PI * Math.round(d / (2 * Math.PI));
          res.push(d);
        });
      }
    }
    assert.ok(res.length >= 200, `${difficulty}: only ${res.length} shells`);
    sigma[difficulty] = Math.sqrt(res.reduce((a, x) => a + x * x, 0) / res.length);
  }
  const base = E.SHIP_SPECS.BB.gun.spread;
  const ratio = (d) => sigma[d] / sigma.officer;
  const msg = `estimated sd (rad): ${JSON.stringify(sigma)}`;
  assert.ok(Math.abs(sigma.officer / (base * E.DIFFICULTY.officer.spreadMul) - 1) <= 0.25, `officer sd vs spread x 1.0; ${msg}`);
  const want = (d) => E.DIFFICULTY[d].spreadMul / E.DIFFICULTY.officer.spreadMul;
  for (const d of ['recruit', 'veteran']) assert.ok(Math.abs(ratio(d) / want(d) - 1) <= 0.25, `${d}/officer sd ratio ${ratio(d).toFixed(2)}, plan ${want(d)}; ${msg}`);
});

test('GT6 D5 teammates: with all three cruising > 350 from the player, only the nearest two head for the player', () => {
  const ok = (s) => [1, 2, 3].every((id) => !['CA', 'CV'].includes(ship(s, id).cls)) && reds(s).some((r) => !['CA', 'CV'].includes(r.cls));
  const { state: st } = findMatch({ playerClass: 'DD', difficulty: 'officer' }, ok, 1, 20000);
  const red = reds(st).find((r) => !['CA', 'CV'].includes(r.cls));
  isolate(st, [0, 1, 2, 3, red.id]);
  setIslands(st, []);
  const p = ship(st, 0);
  const P = { x: 200, y: 450 };
  const T = [{ x: 200, y: 50 }, { x: 700, y: 750 }, { x: 900, y: 150 }];
  const ts = [1, 2, 3].map((id) => ship(st, id));
  ts.forEach((t) => {
    t.heading = 0;
  });
  for (let f = 0; f < frames(8); f++) {
    pin(p, P.x, P.y, 0);
    refill(p);
    ts.forEach((t, i) => {
      pinPos(t, T[i].x, T[i].y);
      refill(t);
    });
    pin(red, 1560, 860);
    E.step(st, null);
    assert.equal(vis(st, 'green', red.id), 0, 'precondition: no enemy seen (cruise)');
  }
  const off = (t, i, to) => Math.abs(deg(wrapAngle(t.heading - bearing(T[i], to))));
  assert.ok(off(ts[0], 0, P) < 20, `nearest teammate (400 away) heading is ${off(ts[0], 0, P).toFixed(1)} deg off the player`);
  assert.ok(off(ts[1], 1, P) < 20, `second teammate (583 away) heading is ${off(ts[1], 1, P).toFixed(1)} deg off the player`);
  assert.ok(off(ts[2], 2, RED_SPAWN) < 20 && off(ts[2], 2, P) > 45, `third teammate (762 away) should cruise to the red spawn centre: off spawn ${off(ts[2], 2, RED_SPAWN).toFixed(1)}, off player ${off(ts[2], 2, P).toFixed(1)}`);
});

test('GT6 D5 teammates use officer, not the match difficulty: in a veteran match a teammate first fires officer.reaction after the enemy appears (15 phases)', () => {
  const pick = (s) => {
    const G = greens(s).find((g) => !g.isPlayer && gunOf(g) && noRadar(g));
    const X = G && reds(s).find((r) => worstFrameDamage(r.cls) < E.SHIP_SPECS[G.cls].maxHp);
    return G && X ? [G, X] : null;
  };
  const R = Math.round(E.DIFFICULTY.officer.reaction / E.DT);
  const delays = [];
  for (let j = 0; j < 15; j++) {
    const { state: st } = findMatch({ playerClass: 'BB', difficulty: 'veteran' }, (s) => pick(s) !== null);
    const [G, X] = pick(st);
    isolate(st, [0, G.id, X.id]);
    setIslands(st, []);
    const p = ship(st, 0);
    const GP = { x: 400, y: 450 };
    const F = 60 + j;
    let fired = -1;
    for (let f = 0; f < F + 120 && fired < 0; f++) {
      pin(p, 100, 850, 0);
      refill(p);
      pin(G, GP.x, GP.y);
      refill(G);
      if (f < F) pin(X, 1560, 60);
      else pin(X, GP.x + 120, GP.y);
      refill(X);
      const r0 = G.reload;
      E.step(st, null);
      if (f < F) assert.equal(vis(st, 'green', X.id), 0, 'precondition: enemy unseen before it appears');
      if (G.reload > r0 + 1e-9) {
        assert.ok(f >= F, `frame ${f}: teammate fired before the enemy appeared`);
        fired = f;
      }
    }
    assert.ok(fired >= 0, `phase ${j}: teammate never fired`);
    delays.push(fired - F);
  }
  for (const d of delays) assert.ok(d >= R - 1 && d <= R + 31, `teammate first shot ${d} frames after the enemy appeared; officer reaction ${R} frames (all: ${delays.join(',')})`);
});

// First frames (after `from`) at which visibility of a and b jumps to 1; their gap mod the sweep period.
function sweepGap(st, team, a, b, from, run) {
  const P = frames(E.SWEEP_PERIOD);
  let fa = -1;
  let fb = -1;
  let va = vis(st, team, a);
  let vb = vis(st, team, b);
  for (let f = from; f < from + 2 * P + 5 && (fa < 0 || fb < 0); f++) {
    run(f);
    const na = vis(st, team, a);
    const nb = vis(st, team, b);
    if (fa < 0 && na === 1 && va < 1) fa = f;
    if (fb < 0 && nb === 1 && vb < 1) fb = f;
    va = na;
    vb = nb;
  }
  assert.ok(fa >= 0 && fb >= 0, 'targets never swept');
  return { gap: (((fb - fa) % P) + P) % P, end: Math.max(fa, fb) };
}
const gapIs = (gap, degs) => {
  const P = frames(E.SWEEP_PERIOD);
  const g1 = (degs / 360) * P;
  return Math.abs(gap - g1) <= 1.5 || Math.abs(gap - (P - g1)) <= 1.5;
};

test('GT6 D4 the green sweep turns around the flagship (the player), not around the teammate that is in range of the targets', () => {
  // B0 (R1): the green lineup is fixed with teammates so that O is an SS (detectRange 0 < 400; it can neither
  // shoot nor launch at 450), and the test asserts that nobody fires, launches or sends planes.
  const big = (r) => noRadar(r) && det(r.cls) >= 460;
  const ok = (s) => [1, 2, 3].some((id) => det(ship(s, id).cls) < 400) && reds(s).filter(big).length >= 2;
  const { state: st } = findMatch({ playerClass: 'DD', difficulty: 'recruit', teammates: ['SS', 'CA', 'BB'] }, ok);
  const O = ship(st, 1);
  assert.equal(O.cls, 'SS', 'precondition: ship 1 is the SS given in teammates');
  const [X, Y] = reds(st).filter(big);
  isolate(st, [0, O.id, X.id, Y.id]);
  setIslands(st, []);
  const p = ship(st, 0);
  const P = { x: 300, y: 450 };
  const OP = { x: 800, y: 450 };
  const XP = polarFrom(OP, -60 * DEG, 450);
  const YP = polarFrom(OP, 60 * DEG, 450);
  const { gap } = sweepGap(st, 'green', X.id, Y.id, 0, () => {
    pin(p, P.x, P.y, 0);
    pin(O, OP.x, OP.y);
    pin(X, XP.x, XP.y);
    pin(Y, YP.x, YP.y);
    E.step(st, null);
    const shots = st.events.filter((e) => e && ['fire', 'torpedo', 'planes'].includes(e.type)).map((e) => e.type);
    assert.deepEqual(shots, [], 'precondition: nobody fires, launches or sends planes (a shot reveals the shooter)');
  });
  const fromP = Math.abs(deg(wrapAngle(bearing(P, YP) - bearing(P, XP))));
  assert.ok(gapIs(gap, fromP), `sweep gap ${gap} frames: expected ${fromP.toFixed(1)} deg (around the player), not 120 deg (around the teammate)`);
});

// No ship may fire or launch during this test (a shot reveals the shooter, which keeps its visibility at 1
// and hides the sweep timing): the targets are the player BB (no input) and a green BB teammate; Rb is a red
// SS 500 from both targets (beyond its torpedo range 400, pinned, so it never launches); Ra is a CA or BB
// (no torpedoes, no planes) and sits ~890 from both targets (beyond every gun range). Targets are within their own
// detectRange (560) of Rb only, so they are swept only while the sweep turns around the current flagship.
test('GT6 D4 the red sweep turns around the living red ship with the lowest id, and around the next one after it sinks', () => {
  const ok = (s) => {
    const Y = [1, 2, 3].map((id) => ship(s, id)).find((g) => g.cls === 'BB');
    const rs = reds(s);
    const Rb = rs.find((r, i) => i > 0 && r.cls === 'SS');
    return Y && Rb && ['CA', 'BB'].includes(rs[0].cls) ? { Y, Ra: rs[0], Rb } : null;
  };
  const { state: st } = findMatch({ playerClass: 'BB', difficulty: 'recruit' }, (s) => ok(s) !== null, 1, 20000);
  const { Y, Ra, Rb } = ok(st);
  assert.ok(Ra.id < Rb.id);
  isolate(st, [0, Y.id, Ra.id, Rb.id]);
  setIslands(st, []);
  const p = ship(st, 0);
  const RbP = { x: 800, y: 450 };
  const RaP = { x: 300, y: 450 };
  const XP = polarFrom(RbP, -55 * DEG, 500);
  const YP = polarFrom(RbP, 55 * DEG, 500);
  const run = () => {
    pin(p, XP.x, XP.y, 0);
    refill(p);
    pin(Y, YP.x, YP.y);
    refill(Y);
    pin(Rb, RbP.x, RbP.y);
    refill(Rb);
    if (Ra.alive) {
      pin(Ra, RaP.x, RaP.y);
      refill(Ra);
    }
    E.step(st, null);
    assert.equal(st.result, null, 'match ended');
    assert.equal(st.events.filter((e) => e.type === 'fire' || e.type === 'torpedo' || e.type === 'planes').length, 0, 'precondition: nobody fires or launches');
  };
  const g1 = sweepGap(st, 'red', 0, Y.id, 0, run);
  const fromRa = Math.abs(deg(wrapAngle(bearing(RaP, YP) - bearing(RaP, XP))));
  assert.ok(gapIs(g1.gap, fromRa), `phase 1 sweep gap ${g1.gap}: expected ${fromRa.toFixed(1)} deg around the lowest-id red ship`);
  Ra.alive = false;
  Ra.hp = 0;
  const g2 = sweepGap(st, 'red', 0, Y.id, g1.end + 1, run);
  const fromRb = Math.abs(deg(wrapAngle(bearing(RbP, YP) - bearing(RbP, XP))));
  assert.ok(gapIs(g2.gap, fromRb), `phase 2 sweep gap ${g2.gap}: expected ${fromRb.toFixed(1)} deg around the next red ship after the first sank`);
});

test('GT6 D4 line of sight is checked from the ship in range: flagship blocked by an island, teammate in range with a clear line -> seen; both blocked -> unseen', () => {
  const big = (r) => noRadar(r) && det(r.cls) >= 460;
  const ok = (s) => [1, 2, 3].some((id) => det(ship(s, id).cls) < 400) && reds(s).some(big);
  for (const blockTeammate of [false, true]) {
    const { state: st } = findMatch({ playerClass: 'DD', difficulty: 'recruit' }, ok);
    const O = [1, 2, 3].map((id) => ship(st, id)).find((s) => det(s.cls) < 400);
    const X = reds(st).find(big);
    isolate(st, [0, O.id, X.id]);
    const walls = [rectIsland(290, 350, 300, 550)];
    if (blockTeammate) walls.push(rectIsland(720, 350, 730, 550));
    setIslands(st, walls);
    const p = ship(st, 0);
    let seen = 0;
    for (let f = 0; f < 2 * frames(E.SWEEP_PERIOD) + 5; f++) {
      pin(p, 100, 450, 0);
      pin(O, 500, 450);
      pin(X, 950, 450);
      E.step(st, null);
      seen = Math.max(seen, vis(st, 'green', X.id));
    }
    if (blockTeammate) assert.equal(seen, 0, 'seen although every ship in range has its line blocked');
    else assert.equal(seen, 1, 'not seen although the teammate in range has a clear line (line checked from the flagship?)');
  }
});

// Nobody can attack the red SS X: the green SS teammate O stays > 400 (its torpedo range) from X, the
// player CA has no input, and X (detectRange 0 for being seen; it cannot see O or the CA) never launches.
// Case "unseen": CA (200,450), O (600,450), X (1020,450): X is 420 from O (< 600) but 820 from the CA.
// Control: X (790,450), 590 from the CA; O moved to (600,850), 443 from X.
test('GT6 D4 radar range is measured from the CA itself: an SS 420 from a teammate but 820 from the CA stays unseen; control at 590 from the CA is seen', () => {
  const ok = (s) => [1, 2, 3].some((id) => ship(s, id).cls === 'SS') && reds(s).some((r) => r.cls === 'SS');
  for (const [XP, OP, expectSeen] of [[{ x: 1020, y: 450 }, { x: 600, y: 450 }, false], [{ x: 790, y: 450 }, { x: 600, y: 850 }, true]]) {
    const { state: st } = findMatch({ playerClass: 'CA', difficulty: 'recruit' }, ok);
    const O = [1, 2, 3].map((id) => ship(st, id)).find((s) => s.cls === 'SS');
    const X = reds(st).find((r) => r.cls === 'SS');
    isolate(st, [0, O.id, X.id]);
    setIslands(st, []);
    const p = ship(st, 0);
    let pulse = -1;
    let seen = 0;
    for (let f = 0; f < frames(4); f++) {
      pin(p, 200, 450, 0);
      refill(p);
      pin(O, OP.x, OP.y);
      refill(O);
      pin(X, XP.x, XP.y);
      refill(X);
      E.step(st, inp({ special: f === 5 }));
      assert.deepEqual(hitEvents(st), [], `frame ${f}: precondition, nobody may be hit`);
      if (pulse < 0 && eventsOf(st, 'radar').length) pulse = f;
      if (pulse >= 0 && f <= pulse + frames(3) - 3) seen = Math.max(seen, vis(st, 'green', X.id));
    }
    assert.ok(pulse >= 0, 'no radar pulse');
    if (expectSeen) assert.equal(seen, 1, 'control: SS 590 from the CA not shown by the pulse');
    else assert.equal(seen, 0, 'SS 820 from the CA (420 from a teammate) shown by the pulse');
  }
});
