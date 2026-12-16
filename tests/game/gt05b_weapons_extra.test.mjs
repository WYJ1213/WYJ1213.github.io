// GT5 supplement (plan v9, A segment): soft lock (2.3), friendly fire, torpedo/island, SS torpedoes,
// planes, bombs and AA (3.2, D4). Skill numbers come from plan 3.2 (not exported). ASCII-only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { E, inp, ship, spec, isolate, setIslands, pin, refill, findMatch, reds, greens, hitEvents, eventsOf, vis, polarFrom, DEG, worstFrameDamage, safeTargetMatch } from './helpers/scenario.mjs';
import { rectIsland } from './helpers/geom.mjs';

const SS_T = { count: 2, speed: 140, range: 400, damage: 15, cooldown: 10 };
// C plan v3.1 C1.6: planes fly at 240 (was 200) and come every 8 s (was 12).
const PLANES = { count: 3, speed: 240, period: 8, bombDamage: 8, bombRadius: 30, aaRadius: 110, aaPerSecond: 0.35 };
const P0 = { x: 400, y: 450 };
const frames = (sec) => Math.round(sec / E.DT);
const det = (cls) => E.SHIP_SPECS[cls].detectRange;
const noRadar = (r) => E.SHIP_SPECS[r.cls].special !== 'radar';

// First n seeds whose watch/player match satisfies pred.
function findMatches(opts, pred, n) {
  const out = [];
  let from = 1;
  while (out.length < n) {
    const m = findMatch(opts, pred, from, 20000);
    out.push(m);
    from = m.seed + 1;
  }
  return out;
}

// Triangle wave between lo and hi at speed v (units/s); returns { y, dir }.
function bounce(t, lo, hi, v) {
  const span = hi - lo;
  const s = (t * v) % (2 * span);
  return s < span ? { y: lo + s, dir: 1 } : { y: hi - (s - span), dir: -1 };
}

// ---------------- soft lock (2.3) ----------------

test('GT5 soft lock: an enemy in range and in the cone but NOT seen is not targeted (first volley, 12 matches)', () => {
  const sp = E.SHIP_SPECS.BB;
  assert.ok(sp.gun.range > sp.detectRange + 20, 'precondition: BB gun range must exceed its detectRange');
  const d = (sp.detectRange + sp.gun.range) / 2;
  const life = Math.ceil(sp.gun.range / sp.gun.shellSpeed / E.DT) + 3;
  let ssHits = 0;
  for (const { state: st, seed } of findMatches({ playerClass: 'BB', difficulty: 'recruit' }, (s) => reds(s).some((r) => r.cls === 'SS'), 12)) {
    const ss = reds(st).find((r) => r.cls === 'SS');
    isolate(st, [0, ss.id]);
    setIslands(st, []);
    const p = ship(st, 0);
    const sp0 = polarFrom(P0, 30 * DEG, d);
    let F = -1;
    for (let f = 0; f < frames(sp.gun.reload) + life + 5 && (F < 0 || f <= F + life); f++) {
      pin(p, P0.x, P0.y, 0);
      refill(p);
      pin(ss, sp0.x, sp0.y);
      refill(ss);
      const before = vis(st, 'green', ss.id);
      const sf = st.stats.shotsFired;
      E.step(st, F < 0 ? inp({ fireForward: true }) : null);
      if (F < 0 && st.stats.shotsFired > sf) {
        F = f;
        assert.equal(before, 0, `seed ${seed}: precondition, SS must be unseen when the volley is fired`);
      }
      ssHits += hitEvents(st, (e) => e.sourceId === 0 && e.targetId === ss.id).length;
    }
    assert.ok(F >= 0, `seed ${seed}: no volley`);
  }
  assert.equal(ssHits, 0, 'soft lock aimed at an enemy that was not seen');
});

test('GT5 soft lock: a seen enemy in the cone but beyond gun range is ignored; the volley goes along the bow (12 matches)', () => {
  const g = E.SHIP_SPECS.DD.gun;
  const pdet = det('DD');
  const dT = g.range + 40;
  const dW = (Math.max(pdet, E.CLOSE_RANGE) + g.range) / 2;
  assert.ok(dW > pdet + 5 && dW < g.range - 5, 'precondition: room between DD detectRange and gun range');
  const isT = (r) => noRadar(r) && det(r.cls) >= dT + 5;
  const isW = (r) => det(r.cls) < dW - 5;
  const life = Math.ceil(g.range / g.shellSpeed / E.DT) + 3;
  let volleysHittingW = 0;
  for (const { state: st, seed } of findMatches({ playerClass: 'DD', difficulty: 'recruit' }, (s) => reds(s).some(isT) && reds(s).some(isW), 12)) {
    const T = reds(st).find(isT);
    const W = reds(st).find((r) => isW(r) && r.id !== T.id);
    isolate(st, [0, T.id, W.id]);
    setIslands(st, []);
    const p = ship(st, 0);
    const tp = polarFrom(P0, 30 * DEG, dT);
    const wp = { x: P0.x + dW, y: P0.y };
    let F = -1;
    let wHit = 0;
    let fire = false;
    for (let f = 0; f < frames(12) && (F < 0 || f <= F + life); f++) {
      pin(p, P0.x, P0.y, 0);
      refill(p);
      pin(T, tp.x, tp.y);
      pin(W, wp.x, wp.y);
      refill(W);
      if (!fire && F < 0 && vis(st, 'green', T.id) > 0 && vis(st, 'green', W.id) === 0) fire = true;
      const sf = st.stats.shotsFired;
      E.step(st, fire && F < 0 ? inp({ fireForward: true }) : null);
      if (fire && F < 0 && st.stats.shotsFired > sf) F = f;
      wHit += hitEvents(st, (e) => e.sourceId === 0 && e.targetId === W.id).length;
      assert.deepEqual(hitEvents(st, (e) => e.sourceId === 0 && e.targetId === T.id), [], 'out-of-range target hit');
    }
    assert.ok(F >= 0, `seed ${seed}: T never seen / no volley`);
    if (wHit > 0) volleysHittingW++;
  }
  assert.ok(volleysHittingW >= 1, 'no bow volley ever hit the ship straight ahead: the volley did not go along the bow');
});

// C plan v3.1 C1.9: the nearest enemy is locked; at equal distance the smaller angle wins, then the smaller id.
// The two targets are now placed exactly 100 away (integer offsets (96, 28) = 16.26 deg and (80, 60) = 36.87 deg),
// so their distances are equal bit for bit (the old 20 / 40 deg points at 120 differed in the last bits).
test('GT5 soft lock (C1.9): of two seen enemies at exactly equal distance (16 and 37 deg) the one with the smaller angle is targeted; at equal distance and equal angle the smaller id', () => {
  const hp = E.SHIP_SPECS.BB.maxHp;
  const pair = (s) => {
    // B0 (R1): both targets must survive a full BB volley in one frame, since they are only refilled between steps.
    const c = reds(s).filter((r) => r.cls !== 'DD' && E.SHIP_SPECS[r.cls].maxHp > E.SHIP_SPECS.BB.gun.shells * E.SHIP_SPECS.BB.gun.damage);
    for (let i = 0; i < c.length; i++) for (let j = 0; j < c.length; j++) if (i !== j && worstFrameDamage(c[i].cls) + worstFrameDamage(c[j].cls) < hp) return [c[i], c[j]];
    return null;
  };
  const run = (offA, offB) => {
    const { state: st } = findMatch({ playerClass: 'BB', difficulty: 'recruit' }, (s) => pair(s) !== null);
    const [A, B] = pair(st);
    isolate(st, [0, A.id, B.id]);
    setIslands(st, []);
    const p = ship(st, 0);
    const pa = { x: P0.x + offA[0], y: P0.y + offA[1] };
    const pb = { x: P0.x + offB[0], y: P0.y + offB[1] };
    let hitA = 0;
    let hitB = 0;
    for (let f = 0; f < frames(E.SHIP_SPECS.BB.gun.reload) * 4 + 60; f++) {
      pin(p, P0.x, P0.y, 0);
      refill(p);
      pin(A, pa.x, pa.y);
      refill(A);
      pin(B, pb.x, pb.y);
      refill(B);
      E.step(st, inp({ fireForward: true }));
      hitA += hitEvents(st, (e) => e.sourceId === 0 && e.targetId === A.id).length;
      hitB += hitEvents(st, (e) => e.sourceId === 0 && e.targetId === B.id).length;
    }
    return { A, B, hitA, hitB };
  };
  for (const [a16, a37] of [[[96, 28], [80, 60]], [[96, -28], [80, -60]]]) {
    const { hitA, hitB } = run(a16, a37);
    assert.ok(hitA >= 1, `${JSON.stringify(a16)} (16 deg) target never hit`);
    assert.equal(hitB, 0, `${JSON.stringify(a37)} (37 deg) target was hit although the 16 deg one is as near and has the smaller angle`);
  }
  // Mirror pair: equal distance 100 and equal angle 37 deg either side -> the smaller id.
  const { A, B, hitA, hitB } = run([80, 60], [80, -60]);
  const [lo, hiS] = A.id < B.id ? [hitA, hitB] : [hitB, hitA];
  assert.ok(lo >= 1, 'equal distance and angle: the smaller id was never hit');
  assert.equal(hiS, 0, 'equal distance and angle: the larger id was hit');
  assert.equal(typeof E.autoTarget, 'function', 'engine.ts must export autoTarget (C1.9)');
});

// v9 round 3: the assertion is a hit fraction, so that a soft lock without lead (aims at the current
// position, lateral miss ~60 at 320) cannot pass. The target is kept visible (revealedUntil) so every
// volley is a soft-locked one; it crosses at 80 u/s between y 100 and 800 (8.75 s per leg).
test('GT5 soft lock: a target crossing at 80 u/s, 320 ahead, is hit by at least 40% of the shells (lead, first-order intercept)', () => {
  const hp = E.SHIP_SPECS.CA.maxHp;
  const ok = (r) => r.cls !== 'SS' && worstFrameDamage(r.cls) < hp;
  const { state: st } = findMatch({ playerClass: 'CA', difficulty: 'recruit' }, (s) => reds(s).some(ok));
  const T = reds(st).find(ok);
  isolate(st, [0, T.id]);
  setIslands(st, []);
  const p = ship(st, 0);
  let hits = 0;
  let shells = 0;
  for (let f = 0; f < frames(40); f++) {
    const b = bounce(f * E.DT, 100, 800, 80);
    pin(p, P0.x, P0.y, 0);
    refill(p);
    T.x = P0.x + 320;
    T.y = b.y;
    T.heading = b.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    T.speed = 80;
    T.revealedUntil = 1e9;
    refill(T);
    const sf = st.stats.shotsFired;
    E.step(st, inp({ fireForward: true }));
    shells += st.stats.shotsFired - sf;
    hits += hitEvents(st, (e) => e.sourceId === 0 && e.targetId === T.id).length;
  }
  assert.ok(shells >= 30, `only ${shells} shells`);
  assert.ok(hits / shells >= 0.4, `${hits} of ${shells} shells hit a crossing target (no lead?)`);
});

// ---------------- shells, torpedoes ----------------

test('GT5 shells pass friendly ships without damaging them (ally between the player and the target)', () => {
  const ok = (s) => {
    const ally = ship(s, 1);
    const lim = Math.min(E.SHIP_SPECS.CA.maxHp, E.SHIP_SPECS[ally.cls].maxHp);
    return reds(s).some((r) => worstFrameDamage(r.cls) < lim);
  };
  const { state: st } = findMatch({ playerClass: 'CA', difficulty: 'recruit' }, ok);
  const ally = ship(st, 1);
  const lim = Math.min(E.SHIP_SPECS.CA.maxHp, E.SHIP_SPECS[ally.cls].maxHp);
  const t = reds(st).find((r) => worstFrameDamage(r.cls) < lim);
  isolate(st, [0, 1, t.id]);
  setIslands(st, []);
  const p = ship(st, 0);
  let fired = 0;
  for (let f = 0; f < frames(E.SHIP_SPECS.CA.gun.reload) * 8; f++) {
    pin(p, P0.x, P0.y, 0);
    refill(p);
    pin(ally, P0.x + 100, P0.y);
    refill(ally);
    pin(t, P0.x + 220, P0.y);
    refill(t);
    const sf = st.stats.shotsFired;
    E.step(st, inp({ fireAt: { x: P0.x + 220, y: P0.y } }));
    fired += st.stats.shotsFired - sf;
    assert.deepEqual(hitEvents(st, (e) => e.sourceId === 0 && e.targetId === ally.id), [], `frame ${f}: own shell damaged a friendly ship`);
  }
  assert.ok(fired > 0);
});

test('GT5 torpedoes that reach an island disappear there', () => {
  const { state: st } = findMatch({ playerClass: 'DD', difficulty: 'recruit' }, () => true);
  const rs = reds(st);
  isolate(st, [0, ...rs.map((r) => r.id)]);
  const P1 = { x: 800, y: 450 };
  setIslands(st, [rectIsland(900, 380, 910, 520)]);
  const parks = [{ x: 60, y: 60 }, { x: 60, y: 840 }, { x: 1540, y: 60 }, { x: 1540, y: 840 }];
  const p = ship(st, 0);
  let L = -1;
  const counts = [];
  for (let f = 0; f < frames(9) && (L < 0 || f < L + 60); f++) {
    pin(p, P1.x, P1.y, 0);
    refill(p);
    rs.forEach((r, i) => pin(r, parks[i].x, parks[i].y));
    const n0 = st.torpedoes.length;
    E.step(st, inp({ special: L < 0 }));
    if (L < 0 && st.torpedoes.length > n0) L = f;
    counts.push(st.torpedoes.length);
  }
  assert.ok(L >= 0, 'no launch');
  const k = Math.ceil(110 / 160 / E.DT) + 3;
  assert.equal(counts[L], 3, 'torpedoes in the water right after the launch');
  assert.equal(counts[L + k], 0, `torpedoes still running ${k} frames after launch, island is 110 ahead`);
});

// SS (AI) shoots at the player BB; only the SS can launch torpedoes in these scenarios. Plan v9: the two
// torpedoes go +-4 deg either side of the lead direction; at 150 both lines pass within 10.5 of the aim
// point, inside a BB (radius 15).
function ssScenario(seedFrom = 1) {
  const { state: st } = findMatch({ playerClass: 'BB', difficulty: 'officer' }, (s) => reds(s).some((r) => r.cls === 'SS'), seedFrom);
  const ss = reds(st).find((r) => r.cls === 'SS');
  isolate(st, [0, ss.id]);
  setIslands(st, []);
  return { st, p: ship(st, 0), ss };
}
const SS_D = 150;

test('GT5 SS torpedoes (AI): 2 per launch, 15 damage, travel at 140, cooldown 10 s (gap within one AI decision)', () => {
  const { st, p, ss } = ssScenario();
  const PP = { x: 500, y: 450 };
  const SP = { x: PP.x + SS_D, y: 450 };
  const launches = [];
  const hits = [];
  for (let f = 0; f < frames(40); f++) {
    pin(p, PP.x, PP.y, 0);
    refill(p);
    p.revealedUntil = 1e9; // always seen by red (D4), so the sweep gap does not delay launches
    pin(ss, SP.x, SP.y);
    refill(ss);
    const n0 = st.torpedoes.length;
    E.step(st, null);
    if (st.torpedoes.length > n0) {
      assert.equal(st.torpedoes.length - n0, SS_T.count, `frame ${f}: SS launch added ${st.torpedoes.length - n0}`);
      launches.push(f);
    }
    for (const e of hitEvents(st, (e) => e.sourceId === ss.id)) {
      assert.equal(e.targetId, 0);
      assert.equal(e.damage, SS_T.damage, 'SS torpedo damage');
      hits.push(f);
    }
  }
  assert.ok(launches.length >= 3, `only ${launches.length} SS launches in 40 s at a seen BB ${SS_D} away`);
  for (let i = 1; i < launches.length; i++) {
    const gap = launches[i] - launches[i - 1];
    assert.ok(gap >= frames(SS_T.cooldown) - 1 && gap <= frames(SS_T.cooldown) + 17, `SS launch gap ${gap} frames, cooldown ${frames(SS_T.cooldown)}`);
  }
  const L = launches[0];
  const first = hits.find((h) => h >= L);
  assert.ok(first !== undefined, `SS torpedoes never hit a stationary BB ${SS_D} away`);
  const expect = (SS_D - E.SHIP_SPECS.BB.radius) / SS_T.speed / E.DT;
  assert.ok(first - L >= expect - 6 && first - L <= expect + 4, `SS torpedo hit at +${first - L} frames, expected ~${expect.toFixed(1)} (speed ${SS_T.speed})`);
});

test('GT5 SS torpedoes run out at range 400 (count back to 0 after 400/140 s)', () => {
  const { st, p, ss } = ssScenario();
  const SP = { x: 650, y: 450 };
  let L = -1;
  const counts = [];
  for (let f = 0; f < frames(30) && (L < 0 || f < L + 200); f++) {
    if (L < 0) pin(p, SP.x - SS_D, 450, 0);
    else pin(p, 100, 100, 0);
    refill(p);
    pin(ss, SP.x, SP.y);
    const n0 = st.torpedoes.length;
    E.step(st, null);
    if (L < 0 && st.torpedoes.length > n0) L = f;
    counts.push(st.torpedoes.length);
  }
  assert.ok(L >= 0, 'no SS launch');
  const life = SS_T.range / SS_T.speed / E.DT;
  assert.equal(counts[L + Math.floor(life) - 3], SS_T.count, 'SS torpedoes vanished before reaching range 400');
  assert.equal(counts[L + Math.ceil(life) + 3], 0, 'SS torpedoes still running after range/speed');
});

// v9 round 3: counted per launch, so that aiming at the current position (lateral miss ~60) cannot pass.
// The target crosses 150 away between y 300 and 600 (distance <= 180, both +-4 deg torpedoes within 12.6
// of the aim point) and stays visible (revealedUntil).
test('GT5 SS torpedoes lead a target crossing at 60 u/s 150 away: at least half of the launches hit', () => {
  const { st, p, ss } = ssScenario();
  const SP = { x: 900, y: 450 };
  const launches = [];
  const hitFrames = [];
  for (let f = 0; f < frames(100); f++) {
    const b = bounce(f * E.DT, 300, 600, 60);
    p.x = SP.x - SS_D;
    p.y = b.y;
    p.heading = b.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    p.speed = 60;
    p.revealedUntil = 1e9;
    refill(p);
    pin(ss, SP.x, SP.y);
    const n0 = st.torpedoes.length;
    E.step(st, null);
    if (st.torpedoes.length > n0) launches.push(f);
    if (hitEvents(st, (e) => e.sourceId === ss.id && e.targetId === 0).length) hitFrames.push(f);
  }
  const flight = Math.ceil(SS_T.range / SS_T.speed / E.DT);
  const done = launches.filter((L) => L + flight < frames(100));
  const hit = done.filter((L) => hitFrames.some((h) => h >= L && h <= L + flight));
  assert.ok(done.length >= 6, `only ${done.length} complete launches`);
  assert.ok(hit.length / done.length >= 0.5, `${hit.length} of ${done.length} SS launches hit a crossing target (no lead?)`);
});

// ---------------- planes ----------------

function carrier(opts = {}) {
  const pred = (s) => reds(s).some((r) => E.SHIP_SPECS[r.cls].special === 'planes') && (!opts.allies || opts.allies(s));
  const { state: st, seed } = findMatch({ playerClass: 'BB', difficulty: 'officer' }, pred, opts.from || 1, 20000);
  const cv = reds(st).find((r) => E.SHIP_SPECS[r.cls].special === 'planes');
  const keepIds = typeof opts.keep === 'function' ? opts.keep(st, cv) : opts.keep || [];
  isolate(st, [0, cv.id, ...keepIds]);
  setIslands(st, []);
  return { st, p: ship(st, 0), cv, seed };
}

// B0 (R4): the target is now kept revealed and asserted visible to red every frame (before, it was seen only by
// the red sweep and faded between sweeps), so the wave gap measures the cooldown alone. C1.6: period 8 s.
test('GT5 planes: launching reveals the CV for FIRE_REVEAL_SECONDS (D4); waves ~8 s apart (C1.6) while the target stays seen', () => {
  const { st, p, cv } = carrier();
  const C = { x: 1300, y: 450 };
  const dist = (det('CV') + det('BB')) / 2;
  assert.ok(det('BB') > det('CV') + 10, 'precondition: BB detectRange > CV detectRange');
  const A = { x: C.x - dist, y: C.y };
  const waves = [];
  const vc = [];
  for (let f = 0; f < frames(62); f++) {
    pin(p, A.x, A.y, 0);
    refill(p);
    p.revealedUntil = 1e9;
    pin(cv, C.x, C.y);
    refill(cv);
    const n0 = st.planes.length;
    E.step(st, null);
    assert.equal(vis(st, 'red', 0), 1, `frame ${f}: precondition: the target must stay visible to red`);
    if (st.planes.length > n0) waves.push(f);
    vc.push(vis(st, 'green', cv.id));
  }
  assert.ok(waves.length >= 3, `only ${waves.length} waves in 62 s`);
  for (let f = 0; f < waves[0]; f++) assert.equal(vc[f], 0, `frame ${f}: CV (beyond its detectRange) seen before launching`);
  for (const L of waves) for (let f = L; f <= Math.min(L + frames(E.FIRE_REVEAL_SECONDS) - 3, vc.length - 1); f++) assert.equal(vc[f], 1, `frame ${f} (+${f - L}): CV not revealed after launching planes`);
  for (let i = 1; i < waves.length; i++) {
    const gap = waves[i] - waves[i - 1];
    assert.ok(gap >= frames(PLANES.period) - 1 && gap <= frames(PLANES.period) + 17, `plane waves ${gap} frames apart, period ${frames(PLANES.period)}`);
  }
});

// The player (target) is seen at A, then an island is put between the carrier and A. Once the player's
// visibility has faded to 0 (its last seen position is A) and no plane is in the air, the player moves
// away unseen. Later waves can only aim at A. Allies, if any, are parked far away until then.
function lastSeenRun(withAllies) {
  // B0 (R1): allies must not be carriers (their planes would count in st.planes and fly at the red CV), and must
  // survive a whole wave of bombs in one frame (3 x 8; an SS has 20 hp) since they are only refilled between steps.
  const ally = (cls) => det(cls) < 530 && E.SHIP_SPECS[cls].special !== 'planes' && E.SHIP_SPECS[cls].maxHp > PLANES.count * PLANES.bombDamage;
  const lowDet = (s) => [1, 2].every((id) => ally(ship(s, id).cls));
  const { st, p, cv } = withAllies ? carrier({ allies: lowDet, keep: [1, 2] }) : carrier();
  const C = { x: 1300, y: 450 };
  const A = { x: 760, y: 450 };
  const B = { x: 150, y: 100 };
  const wall = rectIsland(1025, 350, 1035, 550);
  const gs = withAllies ? [ship(st, 1), ship(st, 2)] : [];
  const parks = [{ x: 100, y: 850 }, { x: 250, y: 850 }];
  let phase = 0;
  let P2 = -1;
  const rec = [];
  for (let f = 0; f < frames(64); f++) {
    if (phase < 2) pin(p, A.x, A.y, 0);
    else pin(p, B.x, B.y, 0);
    refill(p);
    gs.forEach((g, i) => {
      if (phase === 2) pin(g, A.x, A.y + 80 * i);
      else pin(g, parks[i].x, parks[i].y);
      refill(g);
    });
    pin(cv, C.x, C.y);
    refill(cv);
    const n0 = st.planes.length;
    E.step(st, null);
    const launched = st.planes.length > n0;
    rec.push({ phase, launched, planes: st.planes.length, bombs: eventsOf(st, 'bomb').length, hpP: p.hp, hpG: gs.map((g) => g.hp) });
    if (phase === 0 && launched) {
      phase = 1;
      setIslands(st, [wall]);
    } else if (phase === 1 && vis(st, 'red', 0) === 0 && st.planes.length === 0) {
      phase = 2;
      P2 = f + 1;
    }
  }
  assert.ok(P2 > 0, 'scenario did not reach the hidden phase (first wave or fade missing)');
  return { rec, P2, D: Math.hypot(A.x - C.x, A.y - C.y), gs, st };
}

test('GT5 planes: fly at 240 (C1.6) to the target point, drop, fly back to the carrier and vanish (no AA in reach)', () => {
  const { rec, P2, D } = lastSeenRun(false);
  const L = rec.findIndex((r, f) => f >= P2 && r.launched);
  assert.ok(L >= 0, 'no wave after the target was hidden');
  const tOut = D / PLANES.speed / E.DT;
  const firstBomb = rec.findIndex((r, f) => f >= L && r.bombs > 0);
  assert.ok(firstBomb >= 0, 'no bomb dropped');
  assert.ok(firstBomb - L >= tOut - 5 && firstBomb - L <= tOut + 5, `first bomb at +${firstBomb - L} frames, expected ~${tOut.toFixed(1)} (speed ${PLANES.speed})`);
  for (let f = L; f < L + 2 * tOut - 8; f++) assert.equal(rec[f].planes, PLANES.count, `frame +${f - L}: planes lost although no ship is near them`);
  assert.equal(rec[Math.ceil(L + 2 * tOut + 8)].planes, 0, 'planes did not vanish after flying back to the carrier');
});

test('GT5 planes: waves keep coming at the last seen position after the target left vision; bomb radius 30 (ship there hit by every bomb, ship 80 away never)', () => {
  const { rec, P2, gs } = lastSeenRun(true);
  const [g1, g2] = gs;
  let waves = 0;
  let dmg = 0;
  for (let f = P2; f < rec.length; f++) {
    const r = rec[f];
    if (r.launched) waves++;
    assert.equal(r.hpP, E.SHIP_SPECS.BB.maxHp, `frame ${f}: player hit after moving away unseen`);
    assert.equal(r.hpG[1], E.SHIP_SPECS[g2.cls].maxHp, `frame ${f}: ship 80 from the last seen position was bombed`);
    const drop = E.SHIP_SPECS[g1.cls].maxHp - r.hpG[0];
    assert.equal(drop, PLANES.bombDamage * r.bombs, `frame ${f}: ship at the last seen position lost ${drop} with ${r.bombs} bomb events`);
    dmg += drop;
  }
  assert.ok(waves >= 2, `only ${waves} waves after the target left vision (planes need only a last seen position)`);
  assert.ok(dmg >= PLANES.bombDamage, 'no bomb landed on the last seen position');
});

// B0 (R4): sample raised from >= 1500 to >= 12000 planes and the band narrowed so that 30%/s and 40%/s fail.
// A plane is checked by the target's AA on about 110 / (speed * DT) frame steps before it drops (C1.6, speed 240:
// 27.5, band 27-29; was 33 at 200), +-1 for where the first step inside 110 falls; per-plane loss
// p(k) = 1 - 0.65^(k * DT). Tolerance: the k band plus 3.5 standard deviations. Expected rates at 240:
// 35%/s 0.176-0.188, 30%/s ~0.153, 40%/s ~0.212 (both alternatives stay outside the tolerance at 12000 planes).
test('GT5 planes: AA shoot-down rate matches 35%/s within 110 (>= 12000 planes, per-wave accounting, completed waves only; rejects 30%/s and 40%/s)', () => {
  const C = { x: 1300, y: 450 };
  const A = { x: 800, y: 450 };
  const D = Math.hypot(C.x - A.x, C.y - A.y);
  assert.ok(D <= det('BB'), 'precondition: the carrier must see the BB');
  let N = 0;
  let S = 0;
  let from = 1;
  for (let m = 0; m < 400 && N < 12000; m++) {
    const { st, p, cv, seed } = carrier({ from });
    from = seed + 1;
    const drops = [];
    const waves = [];
    let f = 0;
    for (; f < 14400 && !st.result; f++) {
      pin(p, A.x, A.y, 0);
      refill(p);
      pin(cv, C.x, C.y);
      refill(cv);
      const n0 = st.planes.length;
      E.step(st, null);
      if (st.planes.length > n0) waves.push(f);
      drops.push(E.SHIP_SPECS.BB.maxHp - p.hp);
    }
    const win = Math.ceil(D / PLANES.speed / E.DT) + 30;
    for (const L of waves) {
      if (L + win >= f) continue;
      let dmg = 0;
      for (let k = L; k <= L + win; k++) dmg += drops[k];
      assert.equal(dmg % PLANES.bombDamage, 0);
      const landed = dmg / PLANES.bombDamage;
      assert.ok(landed <= PLANES.count, `wave at ${L}: ${landed} bombs from ${PLANES.count} planes`);
      N += PLANES.count;
      S += PLANES.count - landed;
    }
  }
  const kMid = PLANES.aaRadius / (PLANES.speed * E.DT);
  const lo = 1 - Math.pow(1 - PLANES.aaPerSecond, (Math.round(kMid) - 1) * E.DT);
  const hi = 1 - Math.pow(1 - PLANES.aaPerSecond, (Math.round(kMid) + 1) * E.DT);
  const p0 = (lo + hi) / 2;
  const tol = 3.5 * Math.sqrt(N * p0 * (1 - p0)) + N * (hi - lo) / 2;
  assert.ok(N >= 12000, `only ${N} planes sampled`);
  assert.ok(Math.abs(S - p0 * N) <= tol, `${S} of ${N} planes shot down before dropping; expected ${(p0 * N).toFixed(1)} +- ${tol.toFixed(1)}`);
});

// ======================= plan v9, round 3 =======================

test('GT5 (v9, new) SS torpedoes: the pair goes +-4 deg either side of the aim line (witness 380 away hit at +-4, not at 0, +-1.5, +-6.5)', () => {
  const ok = (s) => reds(s).some((r) => r.cls === 'SS') && greens(s).some((g) => !g.isPlayer && g.cls === 'CA');
  const S = { x: 900, y: 450 };
  const PP = { x: S.x - 300, y: S.y };
  const flight = Math.ceil(SS_T.range / SS_T.speed / E.DT) + 3;
  for (const [deg, expectHit] of [[4, true], [-4, true], [0, false], [1.5, false], [-1.5, false], [6.5, false], [-6.5, false]]) {
    const { state: st } = findMatch({ playerClass: 'BB', difficulty: 'officer' }, ok);
    const ss = reds(st).find((r) => r.cls === 'SS');
    const w = greens(st).find((g) => !g.isPlayer && g.cls === 'CA');
    isolate(st, [0, ss.id, w.id]);
    setIslands(st, []);
    const p = ship(st, 0);
    const wp = polarFrom(S, Math.PI + deg * DEG, 380);
    let L = -1;
    let wHits = 0;
    let pHits = 0;
    for (let f = 0; f < frames(20) && (L < 0 || f <= L + flight); f++) {
      pin(p, PP.x, PP.y, 0);
      p.revealedUntil = 1e9;
      refill(p);
      pin(w, wp.x, wp.y);
      refill(w);
      pin(ss, S.x, S.y);
      refill(ss);
      const n0 = st.torpedoes.length;
      E.step(st, null);
      if (L < 0 && st.torpedoes.length > n0) L = f;
      if (L >= 0) {
        wHits += hitEvents(st, (e) => e.sourceId === ss.id && e.targetId === w.id).length;
        pHits += hitEvents(st, (e) => e.sourceId === ss.id && e.targetId === 0).length;
      }
    }
    assert.ok(L >= 0, `${deg} deg: no SS launch`);
    assert.equal(pHits, 0, `${deg} deg: the aim point (BB 300 away) was hit, so the torpedoes are not +-4 deg apart from it`);
    if (expectHit) assert.ok(wHits >= 1, `${deg} deg: witness on the +-4 deg line not hit`);
    else assert.equal(wHits, 0, `${deg} deg: witness off the +-4 deg lines was hit`);
  }
});

// Target first seen at A; an island is then put between the carrier and A. Options:
//  moveDuringFade: right after a sweep (visibility just below 1, no plane in the air) the target moves to
//    A2 while still visible (fading), so its last seen position must become A2 (B13);
//  otherwise it stays at A until its visibility is 0.
// Phase 2 (hidden, no plane in the air): the target is far away (B); `place(st, phase)` positions witnesses.
function hiddenRun({ withAllies, keepRed, moveDuringFade, place, seconds = 64 }) {
  // B0 (R1): allies must not be carriers (their planes would count in st.planes and fly at the red CV), and must
  // survive a whole wave of bombs in one frame (3 x 8; an SS has 20 hp) since they are only refilled between steps.
  const ally = (cls) => E.SHIP_SPECS[cls].detectRange < 530 && E.SHIP_SPECS[cls].special !== 'planes' && E.SHIP_SPECS[cls].maxHp > PLANES.count * PLANES.bombDamage;
  const lowDet = (s) => [1, 2].every((id) => ally(ship(s, id).cls));
  const pred = (s) => (!withAllies || lowDet(s)) && (!keepRed || reds(s).some((r) => E.SHIP_SPECS[r.cls].special !== 'planes' && E.SHIP_SPECS[r.cls].special !== 'radar'));
  const pickR = (s, cv) => reds(s).find((r) => r.id !== cv.id && E.SHIP_SPECS[r.cls].special !== 'radar');
  const { st, p, cv } = carrier({ allies: pred, keep: (s, cv) => [...(withAllies ? [1, 2] : []), ...(keepRed ? [pickR(s, cv).id] : [])] });
  const R = keepRed ? pickR(st, cv) : null;
  const C = { x: 1300, y: 450 };
  const A = { x: 760, y: 450 };
  const A2 = { x: 760, y: 600 };
  const B = { x: 150, y: 100 };
  const wall = rectIsland(1025, 300, 1035, 650);
  let phase = 0;
  let P2 = -1;
  let prevVis = 0;
  const rec = [];
  for (let f = 0; f < frames(seconds); f++) {
    const at = phase === 0 ? A : phase === 1 ? (moveDuringFade ? A2 : A) : B;
    pin(p, at.x, at.y, 0);
    refill(p);
    pin(cv, C.x, C.y);
    refill(cv);
    place(st, phase, { A, A2, R });
    const n0 = st.planes.length;
    E.step(st, null);
    const v = vis(st, 'red', 0);
    rec.push({ phase, launched: st.planes.length > n0, bombs: eventsOf(st, 'bomb').length, hp: st.ships.map((s) => s.hp) });
    if (phase === 0 && st.planes.length === 0 && prevVis === 1 && v < 1 && v > 0 && f > frames(14)) {
      phase = 1;
      setIslands(st, [wall]);
    } else if (phase === 1 && v === 0 && st.planes.length === 0) {
      phase = 2;
      P2 = f + 1;
    }
    prevVis = v;
  }
  assert.ok(P2 > 0, 'scenario did not reach the hidden phase');
  return { rec, P2, st, R };
}

test('GT5 (v9, new) bombs do not hurt friendly ships: a red ship sitting on the drop point never loses hp', () => {
  const parkR = { x: 1500, y: 850 };
  const { rec, P2, st, R } = hiddenRun({
    withAllies: false,
    keepRed: true,
    moveDuringFade: false,
    place: (s, phase, { A, R: r }) => {
      if (phase === 2) pin(r, A.x, A.y);
      else pin(r, parkR.x, parkR.y);
    },
  });
  let waves = 0;
  let bombs = 0;
  for (let f = P2; f < rec.length; f++) {
    if (rec[f].launched) waves++;
    bombs += rec[f].bombs;
    assert.equal(rec[f].hp[R.id], E.SHIP_SPECS[R.cls].maxHp, `frame ${f}: friendly ship at the drop point lost hp`);
  }
  assert.ok(R.alive && st.ships[R.id] === R);
  assert.ok(waves >= 2 && bombs >= 1, `only ${waves} waves / ${bombs} bombs on the drop point`);
});

test('GT5 (v9) last seen position = true position in the last frame with visibility > 0 (updated while fading, not only on the sweep frame)', () => {
  const { rec, P2, st } = hiddenRun({
    withAllies: true,
    keepRed: false,
    moveDuringFade: true,
    place: (s, phase, { A, A2 }) => {
      const g1 = ship(s, 1);
      const g2 = ship(s, 2);
      if (phase === 2) {
        pin(g1, A.x, A.y);
        pin(g2, A2.x, A2.y);
      } else {
        pin(g1, 100, 850);
        pin(g2, 250, 850);
      }
      refill(g1);
      refill(g2);
    },
  });
  const g1 = ship(st, 1);
  const g2 = ship(st, 2);
  let waves = 0;
  let dmgA2 = 0;
  for (let f = P2; f < rec.length; f++) {
    if (rec[f].launched) waves++;
    assert.equal(rec[f].hp[1], E.SHIP_SPECS[g1.cls].maxHp, `frame ${f}: bombs fell on the sweep-frame position A, not on the last seen position A2`);
    dmgA2 += E.SHIP_SPECS[g2.cls].maxHp - rec[f].hp[2];
  }
  assert.ok(waves >= 1, 'no wave after the target was hidden');
  assert.ok(dmgA2 >= PLANES.bombDamage, 'no bomb landed on the last seen position A2');
});

test('GT5 (v9) bomb radius by bomb event coordinates: an enemy within 30 of a bomb loses 8 per such bomb, one farther away loses nothing', () => {
  const noBB = (s) => [1, 2, 3].every((id) => ship(s, id).cls !== 'BB');
  const C = { x: 1300, y: 450 };
  const A = { x: 760, y: 450 };
  const spots = [A, { x: A.x - 45, y: A.y }, { x: A.x, y: A.y + 45 }, { x: A.x, y: A.y - 45 }];
  let near = 0;
  let far = 0;
  let bombsSeen = 0;
  let from = 1;
  for (let m = 0; m < 3; m++) {
    const { st, cv, seed } = carrier({ allies: noBB, keep: [1, 2, 3], from });
    from = seed + 1;
    const gs = [0, 1, 2, 3].map((id) => ship(st, id));
    for (let f = 0; f < frames(200) && !st.result; f++) {
      gs.forEach((g, i) => {
        pin(g, spots[i].x, spots[i].y, i === 0 ? 0 : undefined);
        refill(g);
      });
      pin(cv, C.x, C.y);
      refill(cv);
      E.step(st, null);
      const bombs = eventsOf(st, 'bomb');
      for (const b of bombs) assert.ok(Number.isFinite(b.x) && Number.isFinite(b.y), 'bomb event without numeric x, y');
      bombsSeen += bombs.length;
      for (const g of gs) {
        const ds = bombs.map((b) => Math.hypot(b.x - g.x, b.y - g.y));
        if (ds.some((d) => Math.abs(d - 30) < 1e-6)) continue;
        const inR = ds.filter((d) => d <= 30).length;
        near += ds.filter((d) => d > 27 && d <= 30).length;
        far += ds.filter((d) => d > 30 && d < 33).length;
        assert.equal(E.SHIP_SPECS[g.cls].maxHp - g.hp, PLANES.bombDamage * inR, `frame ${f}: ship ${g.id} lost ${E.SHIP_SPECS[g.cls].maxHp - g.hp}, bombs within 30: ${inR} (distances ${ds.map((d) => d.toFixed(1))})`);
      }
    }
  }
  assert.ok(bombsSeen >= 30, `only ${bombsSeen} bombs`);
  assert.ok(near >= 3 && far >= 3, `boundary not exercised: ${near} bombs at 27-30, ${far} at 30-33`);
});

test('GT5 (v9) a ship sunk by the player torpedo is counted in stats.playerSinks (sunk event from the player)', () => {
  const { st, t } = safeTargetMatch('DD');
  const keep = reds(st).find((r) => r.id !== t.id);
  isolate(st, [0, t.id, keep.id]);
  setIslands(st, []);
  const p = ship(st, 0);
  const P1 = { x: 600, y: 450 };
  let sunk = null;
  for (let f = 0; f < frames(4) && !sunk; f++) {
    pin(p, P1.x, P1.y, 0);
    refill(p);
    pin(keep, 1560, 860);
    if (t.alive) {
      pin(t, P1.x + 200, P1.y);
      refill(t, 5);
    }
    E.step(st, inp({ special: f === 0 }));
    sunk = eventsOf(st, 'sunk').find((e) => e.targetId === t.id) || null;
  }
  assert.ok(sunk, 'target was not sunk by the torpedo');
  assert.equal(sunk.sourceId, 0);
  assert.equal(st.stats.shotsFired, 0);
  assert.deepEqual(st.stats.playerSinks, [t.cls]);
});

// C plan v3.1 C1.9 (v3.1 addition): cone boundary moves from +-60 to +-90 deg: 88 deg locked, 92 deg not; exactly
// 90 deg is checked with autoTarget() directly (target placed at (0, +-120) from the shooter, heading 0, so the
// angle is exactly pi/2).
test('GT5 (v9, C1.9) soft lock cone boundary: a seen enemy 88 deg off the bow is targeted, one 92 deg off is not; exactly 90 deg is locked by autoTarget (DD, CA, BB)', () => {
  assert.equal(typeof E.autoTarget, 'function', 'engine.ts must export autoTarget (C1.9)');
  for (const cls of ['DD', 'CA', 'BB']) {
    for (const sign of [1, -1]) {
      const { st, t } = safeTargetMatch(cls);
      isolate(st, [0, t.id]);
      setIslands(st, []);
      const p = ship(st, 0);
      pin(p, P0.x, P0.y, 0);
      pin(t, P0.x, P0.y + sign * 120);
      E.step(st, null);
      pin(p, P0.x, P0.y, 0);
      pin(t, P0.x, P0.y + sign * 120);
      assert.ok(vis(st, 'green', t.id) > 0, 'precondition: target within CLOSE_RANGE is visible');
      assert.equal(E.autoTarget(st, 0), t.id, `${cls}: enemy exactly ${sign * 90} deg off the bow must be locked`);
    }
    for (const [deg, expectHit] of [[88, true], [-88, true], [92, false], [-92, false]]) {
      const { st, t } = safeTargetMatch(cls);
      isolate(st, [0, t.id]);
      setIslands(st, []);
      const p = ship(st, 0);
      const g = spec(p).gun;
      const tp = polarFrom(P0, deg * DEG, 120);
      let hits = 0;
      for (let f = 0; f < frames(g.reload) * 6; f++) {
        pin(p, P0.x, P0.y, 0);
        pin(t, tp.x, tp.y);
        refill(p);
        refill(t);
        E.step(st, inp({ fireForward: true }));
        hits += hitEvents(st, (e) => e.sourceId === 0 && e.targetId === t.id).length;
      }
      if (expectHit) assert.ok(hits >= 1, `${cls} ${deg} deg: not targeted`);
      else assert.equal(hits, 0, `${cls} ${deg} deg: targeted although outside 90 deg`);
    }
  }
});
