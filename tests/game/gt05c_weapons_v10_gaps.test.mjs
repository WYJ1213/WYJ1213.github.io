// GT5 supplement (plan v10, A segment): gaps found by reviewer mutation checks. Player torpedoes are not in the
// accuracy stats (D7), player gun dispersion = spread (2.2, 3.1), planes go for the nearest seen enemy (3.2),
// AA radius 110 from both sides (3.2), and a ship sinks exactly when its hp reaches 0. ASCII-only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { E, inp, ship, spec, isolate, setIslands, pin, refill, findMatch, reds, greens, hitEvents, eventsOf, vis, polarFrom, DEG, worstFrameDamage, safeTargetMatch } from './helpers/scenario.mjs';

const PLANES = { count: 3, speed: 240, bombRadius: 30, aaRadius: 110 }; // plan 3.2; C plan v3.1 C1.6: speed 240 (was 200)
const TORP = { damage: 15 }; // plan 3.2
const P0 = { x: 400, y: 450 };
const frames = (sec) => Math.round(sec / E.DT);

// ---------------- D7: accuracy counts shells only ----------------
test('GT5 (v10) player torpedo hits are not counted in stats.shotsHit (and torpedoes are not shotsFired); playerDamage still counts them', () => {
  const { st, t } = safeTargetMatch('DD');
  isolate(st, [0, t.id]);
  setIslands(st, []);
  const p = ship(st, 0);
  const tp = polarFrom(P0, 0, 200);
  let launches = 0;
  let hits = 0;
  let dmg = 0;
  for (let f = 0; f < frames(20); f++) {
    pin(p, P0.x, P0.y, 0);
    refill(p);
    pin(t, tp.x, tp.y);
    refill(t);
    const c0 = p.specialCd;
    E.step(st, inp({ special: true }));
    if (p.specialCd > c0 + 1e-9) launches++;
    const mine = hitEvents(st, (e) => e.sourceId === 0);
    for (const e of mine) assert.equal(e.damage, TORP.damage, 'player hit that is not a torpedo hit');
    hits += mine.length;
    dmg += mine.reduce((a, e) => a + e.damage, 0);
  }
  assert.ok(launches >= 2 && hits >= 2, `precondition: ${launches} launches, ${hits} torpedo hits`);
  assert.equal(st.stats.shotsFired, 0, 'torpedoes counted as shots fired');
  assert.equal(st.stats.shotsHit, 0, 'torpedo hits counted in stats.shotsHit (accuracy is shells only)');
  assert.equal(st.stats.playerDamage, dmg, 'torpedo damage missing from stats.playerDamage');
});

// ---------------- player gun dispersion ----------------
function erf(x) {
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return x >= 0 ? y : -y;
}
const phi = (z) => 0.5 * (1 + erf(z / Math.SQRT2));
function phiInv(p) {
  let lo = -10;
  let hi = 10;
  for (let i = 0; i < 100; i++) {
    const m = (lo + hi) / 2;
    if (phi(m) < p) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
}

// The player fires fireAt the centre of a still enemy D away (no lead needed). A shell hits when its angular
// error is below asin(r / D), so the hit rate gives the angular sd: sigma = asin(r / D) / PhiInv((1 + p) / 2).
// D = min(r / spread, 0.9 x range) puts the hit rate near 68%. Tolerance 25%, as for the AI spreadMul test.
// A match lasts MATCH_SECONDS, so the shells are collected over several matches (different seeds), each
// firing for 150 s and then waiting for the last shells to land. The target is always a red CA (same radius in
// every match; its worst one-frame damage is below every player class's maxHp, and the player is refilled).
// C plan v3.1 C1.5: the BB fires a fan (shell i at aim + (i - 2) x fan/4), so its hit rate no longer measures the
// scatter. For the BB the fan base angle is taken off first: right after each volley the direction of shell i
// (state.shells, firing order) minus aim minus its base angle is the Gaussian part; its sd must be gun.spread
// (>= 300 shells, same 25% tolerance). DD and CA (fan 0) keep the hit-rate method unchanged.
for (const cls of ['DD', 'CA']) {
  test(`GT5 (v10) player ${cls} gun dispersion: sd of the shell direction ~ gun.spread (from the hit rate on still targets, >= 300 shells, tolerance 25%)`, () => {
    const g = E.SHIP_SPECS[cls].gun;
    const safe = (x) => x.cls === 'CA';
    assert.ok(worstFrameDamage('CA') < E.SHIP_SPECS[cls].maxHp, 'precondition: a CA cannot sink the refilled player in one frame');
    let shells = 0;
    let hits = 0;
    let from = 1;
    let D = 0;
    let r = 0;
    while (shells < 300) {
      const { state: st, seed } = findMatch({ playerClass: cls, difficulty: 'recruit' }, (s) => reds(s).some(safe), from);
      from = seed + 1;
      const t = reds(st).find(safe);
      isolate(st, [0, t.id]);
      setIslands(st, []);
      const p = ship(st, 0);
      r = spec(t).radius;
      D = Math.min(r / g.spread, 0.9 * g.range);
      const tp = polarFrom(P0, 4.1 * DEG, D);
      const N = frames(150);
      const flight = Math.ceil(D / g.shellSpeed / E.DT) + 5;
      let mine = 0;
      for (let f = 0; f < N + flight; f++) {
        pin(p, P0.x, P0.y, 0);
        refill(p);
        pin(t, tp.x, tp.y);
        refill(t);
        E.step(st, f < N ? inp({ fireAt: { x: tp.x, y: tp.y } }) : null);
        assert.equal(st.result, null, 'precondition: the match must not end while measuring');
        mine += hitEvents(st, (e) => e.sourceId === 0 && e.targetId === t.id).length;
      }
      assert.equal(st.stats.shotsHit, mine, 'precondition: stats.shotsHit agrees with the hit events');
      shells += st.stats.shotsFired;
      hits += mine;
    }
    const pHit = Math.min(hits / shells, 0.999);
    const sigma = Math.asin(r / D) / phiInv((1 + pHit) / 2);
    assert.ok(Math.abs(sigma / g.spread - 1) <= 0.25, `${cls}: ${hits}/${shells} hits at ${D.toFixed(0)} -> sd ${sigma.toFixed(4)} rad, spread ${g.spread}`);
  });
}

test('GT5 (v10, C1.5) player BB gun dispersion: after taking off the fan base angle (i - 2) x fan/4, the sd of the shell direction ~ gun.spread (>= 300 shells, tolerance 25%)', () => {
  const g = E.SHIP_SPECS.BB.gun;
  assert.equal(g.fan, 8, 'precondition: BB.gun.fan must be 8 deg (C1.5)');
  const safe = (x) => x.cls === 'CA';
  assert.ok(worstFrameDamage('CA') < E.SHIP_SPECS.BB.maxHp, 'precondition: a CA cannot sink the refilled player in one frame');
  const res = [];
  let from = 1;
  while (res.length < 300) {
    const { state: st, seed } = findMatch({ playerClass: 'BB', difficulty: 'recruit' }, (s) => reds(s).some(safe), from);
    from = seed + 1;
    const t = reds(st).find(safe);
    isolate(st, [0, t.id]);
    setIslands(st, []);
    const p = ship(st, 0);
    const tp = polarFrom(P0, 4.1 * DEG, 0.9 * g.range);
    for (let f = 0; f < frames(150) && res.length < 300; f++) {
      pin(p, P0.x, P0.y, 0);
      refill(p);
      pin(t, tp.x, tp.y);
      refill(t);
      const sf = st.stats.shotsFired;
      E.step(st, inp({ fireAt: { x: tp.x, y: tp.y } }));
      assert.equal(st.result, null, 'precondition: the match must not end while measuring');
      if (st.stats.shotsFired === sf) continue;
      assert.equal(st.stats.shotsFired - sf, g.shells);
      const aim = Math.atan2(tp.y - P0.y, tp.x - P0.x);
      const vol = st.shells.filter((x) => x.sourceId === 0).slice(-g.shells);
      vol.forEach((x, i) => {
        let d = x.heading - aim - (i - (g.shells - 1) / 2) * (g.fan / (g.shells - 1)) * DEG;
        d -= 2 * Math.PI * Math.round(d / (2 * Math.PI));
        res.push(d);
      });
    }
  }
  const sigma = Math.sqrt(res.reduce((a, x) => a + x * x, 0) / res.length);
  assert.ok(Math.abs(sigma / g.spread - 1) <= 0.25, `BB: residual sd ${sigma.toFixed(4)} rad over ${res.length} shells, spread ${g.spread}`);
});

// ---------------- planes go for the nearest seen enemy ----------------
// Red CV (alone, pinned at C) sees two green ships, both revealed the whole time and pinned: one 350 away,
// one 500 away (run twice with the roles swapped between the player and a teammate). Every bomb falls within
// 30 of the nearer one, none within 30 of the farther one. The teammate is a CA or BB (no planes of its
// own, so every bomb event is a red bomb) whose worst one-frame damage is below the CV's maxHp (refilled).
test('GT5 (v10) planes fly to the nearest seen enemy: with seen enemies 350 and 500 from the carrier, all bombs land around the nearer one', () => {
  const ok = (s) => {
    const cv = reds(s).find((r) => E.SHIP_SPECS[r.cls].special === 'planes');
    // B0 (R1): CA or BB only (an SS, 20 hp, can be sunk by three bombs in one frame although it is refilled every step).
    const T = greens(s).find((g) => !g.isPlayer && ['CA', 'BB'].includes(g.cls) && worstFrameDamage(g.cls) < E.SHIP_SPECS.CV.maxHp);
    return cv && T ? { cv, T } : null;
  };
  const C = { x: 1300, y: 450 };
  for (const playerNear of [true, false]) {
    const { state: st } = findMatch({ playerClass: 'BB', difficulty: 'officer' }, (s) => ok(s) !== null, 1, 20000);
    const { cv, T } = ok(st);
    isolate(st, [0, cv.id, T.id]);
    setIslands(st, []);
    const p = ship(st, 0);
    const nearP = polarFrom(C, 183.3 * DEG, 350);
    const farP = polarFrom(C, 139.1 * DEG, 500);
    const [pP, tP] = playerNear ? [nearP, farP] : [farP, nearP];
    const bombs = [];
    for (let f = 0; f < frames(40); f++) {
      pin(p, pP.x, pP.y, 0);
      refill(p);
      p.revealedUntil = 1e9;
      pin(T, tP.x, tP.y);
      refill(T);
      T.revealedUntil = 1e9;
      pin(cv, C.x, C.y);
      refill(cv);
      E.step(st, null);
      assert.equal(st.result, null);
      for (const b of eventsOf(st, 'bomb')) bombs.push(b);
    }
    assert.ok(bombs.length >= 3, `${playerNear ? 'player' : 'teammate'} nearer: only ${bombs.length} bombs in 40 s`);
    for (const b of bombs) {
      const dn = Math.hypot(b.x - nearP.x, b.y - nearP.y);
      const df = Math.hypot(b.x - farP.x, b.y - farP.y);
      assert.ok(dn <= PLANES.bombRadius + 1, `${playerNear ? 'player' : 'teammate'} nearer: bomb at (${b.x.toFixed(1)}, ${b.y.toFixed(1)}) is ${dn.toFixed(1)} from the nearer enemy (${df.toFixed(1)} from the farther one)`);
    }
  }
});

// ---------------- AA radius 110 from both sides ----------------
// Red CV pinned at C = (1300, 450) sends planes at the player pinned at A = (540, 450) (revealed, the only seen
// enemy). A green SS (unseen: never within CLOSE_RANGE of a red ship, never launches, > 400 from the CV) sits
// at (820, 450 + d), d off the flight line. The planes pass it 480 / speed s after launch (2.0 s at 240, C1.6;
// 2.4 s at 200). Planes lost between 360 / speed and 600 / speed s after a launch (1.5-2.5 s at 240; was
// 1.8-3.0 s at 200) can only be shot down by the SS (they are > 110 from the SS outside that window and > 110
// from A inside it: at 600 / speed they are 160 from A). d = 100: some planes are lost over 15 waves (per plane
// about 18% at 35%/s over the 92-long chord); d = 120: none are.
function aaRun(d, from = 1) {
  const ok = (s) => reds(s).some((r) => E.SHIP_SPECS[r.cls].special === 'planes') && greens(s).some((g) => !g.isPlayer && g.cls === 'SS');
  const { state: st, seed } = findMatch({ playerClass: 'BB', difficulty: 'officer' }, ok, from, 20000);
  const cv = reds(st).find((r) => E.SHIP_SPECS[r.cls].special === 'planes');
  const ss = greens(st).find((g) => !g.isPlayer && g.cls === 'SS');
  isolate(st, [0, cv.id, ss.id]);
  setIslands(st, []);
  const p = ship(st, 0);
  const C = { x: 1300, y: 450 };
  const A = { x: 540, y: 450 };
  const SP = { x: 820, y: 450 + d };
  const w0 = frames(360 / PLANES.speed);
  const w1 = frames(600 / PLANES.speed);
  const counts = [];
  const launches = [];
  for (let f = 0; f < frames(15 * 12 + 6); f++) {
    pin(p, A.x, A.y, 0);
    refill(p);
    p.revealedUntil = 1e9;
    pin(cv, C.x, C.y);
    refill(cv);
    pin(ss, SP.x, SP.y);
    refill(ss);
    const n0 = st.planes.length;
    E.step(st, null);
    assert.equal(st.result, null);
    assert.equal(vis(st, 'red', ss.id), 0, `frame ${f}: precondition: the SS must stay unseen (else it becomes a target)`);
    assert.equal(eventsOf(st, 'torpedo').length, 0, `frame ${f}: precondition: nobody launches torpedoes`);
    if (st.planes.length > n0) launches.push(f);
    counts.push(st.planes.length);
  }
  let planes = 0;
  let lost = 0;
  for (const L of launches) {
    if (L + w1 >= counts.length) continue;
    for (let f = L + w0; f <= L + w1; f++) {
      assert.ok(!launches.includes(f), 'a new wave inside the measuring window');
      lost += Math.max(0, counts[f - 1] - counts[f]);
    }
    planes += PLANES.count;
  }
  return { planes, lost, waves: launches.length, seed };
}

// B0 (R4): tightened from 100 / 120 to 105 / 115, two matches each (at 105 a plane is within 110 for a 66-long
// chord, about 13% per plane, so 0 losses in >= 72 planes has probability < 1e-4).
function aaRuns(d) {
  const a = aaRun(d);
  const b = aaRun(d, a.seed + 1);
  return { planes: a.planes + b.planes, lost: a.lost + b.lost, waves: a.waves + b.waves };
}
test('GT5 (v10, B0) AA radius 110: a ship 105 off the flight line shoots planes down, one 115 off never does', () => {
  const near = aaRuns(105);
  const far = aaRuns(115);
  assert.ok(near.planes >= 72 && far.planes >= 72, `precondition: only ${near.planes} / ${far.planes} planes measured (${near.waves} / ${far.waves} waves)`);
  assert.ok(near.lost >= 1, `no plane lost passing 105 from a ship (${near.planes} planes): AA radius below 105?`);
  assert.equal(far.lost, 0, `${far.lost} of ${far.planes} planes lost passing 115 from a ship: AA radius above 110?`);
});

// ---------------- sinking exactly at hp 0 ----------------
// The player DD fires at a still enemy 150 ahead whose hp is set to h; after every frame the enemy is alive
// exactly while the summed damage of its hit events is below h, its hp is h minus that sum while alive, and
// the sunk event comes in the frame the sum reaches h.
test('GT5 (v10) a ship sinks exactly when its hp reaches 0: h = 1 x, 2 x and 2 x + 1 gun damage need 1, 2 and 3 hits', () => {
  const g = E.SHIP_SPECS.DD.gun;
  for (const [h, need] of [[g.damage, 1], [2 * g.damage, 2], [2 * g.damage + 1, 3]]) {
    const { st, t } = safeTargetMatch('DD', (r) => E.SHIP_SPECS[r.cls].maxHp >= h);
    isolate(st, [0, t.id]);
    setIslands(st, []);
    const p = ship(st, 0);
    const tp = polarFrom(P0, 2.9 * DEG, 150);
    t.hp = h;
    let sum = 0;
    let hits = 0;
    let sunkAt = -1;
    for (let f = 0; f < frames(g.reload) * 20 && sunkAt < 0; f++) {
      pin(p, P0.x, P0.y, 0);
      refill(p);
      pin(t, tp.x, tp.y);
      E.step(st, inp({ fireAt: { x: tp.x, y: tp.y } }));
      const on = hitEvents(st, (e) => e.targetId === t.id);
      sum += on.reduce((a, e) => a + e.damage, 0);
      hits += on.length;
      const sunk = eventsOf(st, 'sunk').filter((e) => e.targetId === t.id).length;
      if (sum < h) {
        assert.ok(t.alive, `h ${h}: sunk after ${sum} damage`);
        assert.equal(t.hp, h - sum, `h ${h}: hp ${t.hp} after ${sum} damage`);
        assert.equal(sunk, 0, `h ${h}: sunk event before hp reached 0`);
      } else {
        assert.equal(t.alive, false, `h ${h}: still alive after ${sum} damage`);
        assert.equal(sunk, 1, `h ${h}: no sunk event in the frame hp reached 0`);
        sunkAt = f;
      }
    }
    assert.ok(sunkAt >= 0, `h ${h}: never sunk`);
    assert.equal(hits, need, `h ${h}: sunk after ${hits} hits, expected ${need}`);
  }
});
