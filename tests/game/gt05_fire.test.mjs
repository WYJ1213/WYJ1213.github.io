// GT5 (G3) firing and hits: guns, soft lock, torpedoes, planes, radar (plan 2.2, 2.3, 3.2). ASCII-only.
// Skill numbers that are not in SHIP_SPECS come from plan 3.2 and are named constants below.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { E, inp, ship, spec, isolate, setIslands, pin, refill, findMatch, reds, hitEvents, eventsOf, vis, polarFrom, DEG, safeTargetMatch, worstFrameDamage } from './helpers/scenario.mjs';
import { rectIsland } from './helpers/geom.mjs';

// Plan 3.2 (not exported by the engine). C plan v3.1 (C1.6, C1.7): planes every 8 s (was 12); radar 750 / 9 s /
// 20 s (was 600 / 3 s / 15 s).
const TORP = { count: 3, fanDeg: 8, speed: 160, range: 450, damage: 15, cooldown: 8 };
const PLANES = { count: 3, period: 8, bombDamage: 8 };
const RADAR = { seconds: 9, radius: 750, cooldown: 20 };

const P0 = { x: 400, y: 450 };
const FAR = { x: 1560, y: 860 };
const frames = (sec) => Math.round(sec / E.DT);

// Player + one gun-less red ship (CV or SS) pinned far away, no islands, nobody else.
function quiet(playerClass) {
  const { state: st } = findMatch({ playerClass, difficulty: 'recruit' }, (s) => reds(s).some((r) => E.SHIP_SPECS[r.cls].gun === null));
  const guard = reds(st).find((r) => E.SHIP_SPECS[r.cls].gun === null);
  isolate(st, [0, guard.id]);
  setIslands(st, []);
  return { st, p: ship(st, 0), guard };
}

for (const cls of ['DD', 'CA', 'BB']) {
  test(`GT5 gun ${cls}: each volley adds gun.shells shells (stats.shotsFired, shells array, fire event); fire while reloading is ignored; period = reload; shells end at range`, () => {
    const { st, p, guard } = quiet(cls);
    const g = spec(p).gun;
    const period = frames(g.reload);
    const life = g.range / g.shellSpeed / E.DT;
    const aim = { x: P0.x + g.range, y: P0.y };
    const volleys = [];
    const shellCount = [];
    for (let f = 0; f < period * 3 + 10; f++) {
      pin(guard, FAR.x, FAR.y);
      pin(p, P0.x, P0.y, 0);
      refill(p);
      const sf0 = st.stats.shotsFired;
      E.step(st, inp({ fireAt: aim }));
      const d = st.stats.shotsFired - sf0;
      if (d !== 0) {
        assert.equal(d, g.shells, `frame ${f}: shotsFired grew by ${d}`);
        assert.ok(eventsOf(st, 'fire').length >= 1, `frame ${f}: no fire event`);
        if (life + 1 < period) assert.equal(st.shells.length, g.shells, `frame ${f}: shells in flight right after a volley`);
        volleys.push(f);
      }
      shellCount.push(st.shells.length);
    }
    assert.ok(volleys.length >= 3, `only ${volleys.length} volleys in ${period * 3 + 10} frames of holding fire`);
    assert.ok(volleys[0] <= period + 2, `first volley at frame ${volleys[0]}`);
    for (let i = 1; i < volleys.length; i++) {
      const gap = volleys[i] - volleys[i - 1];
      assert.ok(Math.abs(gap - period) <= 1, `volley gap ${gap} frames, reload is ${period} frames`);
    }
    if (Math.ceil(life) + 2 < period - 1) {
      const v = volleys[0];
      assert.equal(shellCount[v + Math.floor(life) - 2], g.shells, `shells gone before reaching range (frame +${Math.floor(life) - 2})`);
      assert.equal(shellCount[v + Math.ceil(life) + 2], 0, `shells still flying after range/shellSpeed (frame +${Math.ceil(life) + 2})`);
    }
  });

  test(`GT5 gun ${cls}: stationary target straight ahead at 150: every hit is a hit event from ship 0 for gun.damage, target hp drops by exactly that, stats agree`, () => {
    const { st, t } = safeTargetMatch(cls);
    isolate(st, [0, t.id]);
    setIslands(st, []);
    const p = ship(st, 0);
    const g = spec(p).gun;
    const tp = { x: P0.x + 150, y: P0.y };
    let hits = 0;
    let dmg = 0;
    for (let f = 0; f < frames(g.reload) * 12; f++) {
      pin(p, P0.x, P0.y, 0);
      pin(t, tp.x, tp.y);
      refill(p);
      refill(t);
      E.step(st, inp({ fireAt: tp }));
      const mine = hitEvents(st, (e) => e.sourceId === 0);
      const onT = hitEvents(st, (e) => e.targetId === t.id);
      for (const e of mine) {
        assert.equal(e.targetId, t.id, 'hit on an unexpected ship');
        assert.equal(e.damage, g.damage, 'hit damage != gun.damage');
      }
      const sum = onT.reduce((a, e) => a + e.damage, 0);
      assert.equal(spec(t).maxHp - t.hp, sum, `frame ${f}: target hp drop != sum of hit events`);
      hits += mine.length;
      dmg += mine.reduce((a, e) => a + e.damage, 0);
    }
    assert.ok(hits >= 1, 'no hit on a stationary target 150 ahead in 12 volleys');
    assert.equal(st.stats.shotsHit, hits, 'stats.shotsHit != number of player hit events');
    assert.equal(st.stats.playerDamage, dmg, 'stats.playerDamage != sum of player hit damage');
  });

  test(`GT5 gun ${cls}: a target just beyond gun range is never hit`, () => {
    const { st, t } = safeTargetMatch(cls);
    isolate(st, [0, t.id]);
    setIslands(st, []);
    const p = ship(st, 0);
    const g = spec(p).gun;
    const tp = { x: P0.x + g.range + spec(t).radius + 25, y: P0.y };
    let fired = 0;
    for (let f = 0; f < frames(g.reload) * 10; f++) {
      pin(p, P0.x, P0.y, 0);
      pin(t, tp.x, tp.y);
      refill(p);
      const sf = st.stats.shotsFired;
      E.step(st, inp({ fireAt: tp }));
      fired += st.stats.shotsFired - sf;
      assert.deepEqual(hitEvents(st, (e) => e.sourceId === 0), [], `frame ${f}: out-of-range target was hit`);
    }
    assert.ok(fired > 0, 'player never fired');
  });

  test(`GT5 gun ${cls}: shells that reach an island disappear there`, () => {
    const { st, p, guard } = quiet(cls);
    const g = spec(p).gun;
    setIslands(st, [rectIsland(480, 380, 490, 520)]);
    const life = g.range / g.shellSpeed / E.DT;
    const toWall = Math.ceil(90 / g.shellSpeed / E.DT) + 3;
    assert.ok(toWall < life - 3, 'precondition: wall must be well inside gun range');
    const aim = { x: P0.x + g.range, y: P0.y };
    const counts = [];
    const volleys = [];
    for (let f = 0; f < frames(g.reload) * 3; f++) {
      pin(guard, FAR.x, FAR.y);
      pin(p, P0.x, P0.y, 0);
      refill(p);
      const sf = st.stats.shotsFired;
      E.step(st, inp({ fireAt: aim }));
      if (st.stats.shotsFired > sf) volleys.push(f);
      counts.push(st.shells.length);
    }
    assert.ok(volleys.length >= 1, 'player never fired');
    for (const v of volleys) if (v + toWall < counts.length) assert.equal(counts[v + toWall], 0, `volley at ${v}: shells still flying ${toWall} frames later (wall is 90 away)`);
  });

  // C plan v3.1 C1.9: the cone is +-90 deg (was +-60), so 70 and 85 deg are now locked and 100 deg is not.
  test(`GT5 soft lock ${cls} (2.3, C1.9): fireForward hits a seen enemy 50, 70 or 85 deg off the bow, not one 100 deg off; with no target it still fires`, () => {
    for (const [deg, expectHit] of [[50, true], [-50, true], [70, true], [85, true], [-85, true], [100, false], [-100, false]]) {
      const { st, t } = safeTargetMatch(cls);
      isolate(st, [0, t.id]);
      setIslands(st, []);
      const p = ship(st, 0);
      const g = spec(p).gun;
      const tp = polarFrom(P0, deg * DEG, 120);
      let hits = 0;
      let fired = 0;
      for (let f = 0; f < frames(g.reload) * 8; f++) {
        pin(p, P0.x, P0.y, 0);
        pin(t, tp.x, tp.y);
        refill(p);
        refill(t);
        const sf = st.stats.shotsFired;
        E.step(st, inp({ fireForward: true }));
        fired += st.stats.shotsFired - sf;
        hits += hitEvents(st, (e) => e.sourceId === 0 && e.targetId === t.id).length;
      }
      assert.ok(vis(st, 'green', t.id) > 0, 'precondition: target within CLOSE_RANGE must be visible');
      assert.ok(fired > 0, `${deg} deg: never fired`);
      if (expectHit) assert.ok(hits >= 1, `${deg} deg: soft lock never hit the target`);
      else assert.equal(hits, 0, `${deg} deg: target outside the 90 deg cone was hit`);
    }
    const { st, p, guard } = quiet(cls);
    let fired = 0;
    for (let f = 0; f < frames(spec(p).gun.reload) + 3; f++) {
      pin(guard, FAR.x, FAR.y);
      pin(p, P0.x, P0.y, 0);
      const sf = st.stats.shotsFired;
      E.step(st, inp({ fireForward: true }));
      fired += st.stats.shotsFired - sf;
    }
    assert.ok(fired >= spec(p).gun.shells, 'fireForward with no target did not fire');
  });

  // C plan v3.1 C1.9 (new scenario): nearest wins, not the smallest angle. Near target 75 deg off the bow at 120,
  // far target 10 deg off at 300 (kept revealed); both seen, both in gun range.
  test(`GT5 soft lock ${cls} (C1.9): of two seen enemies the nearer one (120 away, 75 deg off) is targeted, not the farther one with the smaller angle (300 away, 10 deg off)`, () => {
    const hpP = E.SHIP_SPECS[cls].maxHp;
    const vol = E.SHIP_SPECS[cls].gun.shells * E.SHIP_SPECS[cls].gun.damage;
    const okR = (r) => E.SHIP_SPECS[r.cls].maxHp > vol;
    const pair = (s) => {
      const c = reds(s).filter(okR);
      for (let i = 0; i < c.length; i++) for (let j = 0; j < c.length; j++) if (i !== j && worstFrameDamage(c[i].cls) + worstFrameDamage(c[j].cls) < hpP) return [c[i], c[j]];
      return null;
    };
    const { state: st } = findMatch({ playerClass: cls, difficulty: 'recruit' }, (s) => pair(s) !== null);
    const [A, B] = pair(st);
    isolate(st, [0, A.id, B.id]);
    setIslands(st, []);
    const p = ship(st, 0);
    const pa = polarFrom(P0, 75 * DEG, 120);
    const pb = polarFrom(P0, 10 * DEG, 300);
    let hitA = 0;
    let hitB = 0;
    for (let f = 0; f < frames(spec(p).gun.reload) * 6 + 30; f++) {
      pin(p, P0.x, P0.y, 0);
      refill(p);
      pin(A, pa.x, pa.y);
      refill(A);
      pin(B, pb.x, pb.y);
      B.revealedUntil = 1e9;
      refill(B);
      E.step(st, inp({ fireForward: true }));
      hitA += hitEvents(st, (e) => e.sourceId === 0 && e.targetId === A.id).length;
      hitB += hitEvents(st, (e) => e.sourceId === 0 && e.targetId === B.id).length;
    }
    assert.ok(hitA >= 1, 'the nearer target (75 deg off) was never hit');
    assert.equal(hitB, 0, 'the farther target with the smaller angle was hit; the nearer one must be locked');
  });
}

// Torpedo fan: one red target per run, placed beyond the player's detectRange (so it cannot see the
// player before the launch) and chosen so it cannot kill the player in one frame.
// Near-miss bearings 2.5 deg either side of +-8 (lateral miss >= 18 at 420 > any ship radius) pin the fan
// angle to 8 deg within about +-0.5 deg.
const NEAR = 2.5;
for (const [deg, expect] of [[-TORP.fanDeg, 1], [0, 1], [TORP.fanDeg, 1], [3 * TORP.fanDeg, 0], [-3 * TORP.fanDeg, 0],
  [TORP.fanDeg - NEAR, 0], [TORP.fanDeg + NEAR, 0], [-(TORP.fanDeg - NEAR), 0], [-(TORP.fanDeg + NEAR), 0]]) {
  test(`GT5 torpedoes (DD): first launch adds 3 torpedoes; a target at ${deg} deg is hit ${expect ? 'by exactly one' : 'by none'} (fan -8/0/+8), 15 damage, speed 160`, () => {
    const { st, t } = safeTargetMatch('DD');
    isolate(st, [0, t.id]);
    setIslands(st, []);
    const p = ship(st, 0);
    const d = Math.min(TORP.range - 30, Math.max(E.SHIP_SPECS.DD.detectRange, E.CLOSE_RANGE) + 40);
    const tp = polarFrom(P0, deg * DEG, d);
    let L = -1;
    const hits = [];
    for (let f = 0; f < frames(TORP.cooldown) + 10 && (L < 0 || f <= L + Math.ceil(TORP.range / TORP.speed / E.DT) + 5); f++) {
      pin(p, P0.x, P0.y, 0);
      refill(p);
      pin(t, tp.x, tp.y);
      refill(t);
      const n0 = st.torpedoes.length;
      E.step(st, inp({ special: L < 0 }));
      if (L < 0 && st.torpedoes.length > n0) {
        assert.equal(st.torpedoes.length - n0, TORP.count, `launch added ${st.torpedoes.length - n0} torpedoes`);
        L = f;
      }
      for (const e of hitEvents(st, (e) => e.sourceId === 0)) {
        assert.equal(e.targetId, t.id, 'hit on an unexpected ship');
        assert.equal(e.damage, TORP.damage, 'torpedo hit damage');
        hits.push(f);
      }
    }
    assert.ok(L >= 0 && L <= frames(TORP.cooldown) + 2, `first launch at frame ${L}`);
    assert.equal(hits.length, expect, `target at ${deg} deg, distance ${d}: ${hits.length} torpedo hits`);
    if (expect) {
      const lo = L + Math.floor((d - 60) / TORP.speed / E.DT);
      const hi = L + Math.ceil(d / TORP.speed / E.DT) + 3;
      assert.ok(hits[0] >= lo && hits[0] <= hi, `hit at frame ${hits[0]}, expected ${lo}..${hi} (speed ${TORP.speed})`);
    }
  });
}

// Red ships parked more than any gun range away; the player at P1 fires torpedoes along +x.
const P1 = { x: 800, y: 450 };
const PARKS = [{ x: 60, y: 60 }, { x: 60, y: 840 }, { x: 1540, y: 60 }, { x: 1540, y: 840 }];

test('GT5 torpedoes (DD): cooldown 8 s between launches; each launch adds 3; they run out at range 450 (450/160 s)', () => {
  const { state: st } = findMatch({ playerClass: 'DD', difficulty: 'recruit' }, () => true);
  const rs = reds(st);
  isolate(st, [0, ...rs.map((r) => r.id)]);
  setIslands(st, []);
  const p = ship(st, 0);
  const counts = [];
  const launches = [];
  for (let f = 0; f < frames(TORP.cooldown) * 2 + 20 && launches.length < 2; f++) {
    pin(p, P1.x, P1.y, 0);
    refill(p);
    rs.forEach((r, i) => pin(r, PARKS[i].x, PARKS[i].y));
    const n0 = st.torpedoes.length;
    E.step(st, inp({ special: true }));
    if (st.torpedoes.length > n0) {
      assert.equal(st.torpedoes.length - n0, TORP.count, `frame ${f}: launch added ${st.torpedoes.length - n0}`);
      launches.push(f);
    }
    counts.push(st.torpedoes.length);
  }
  assert.equal(launches.length, 2, `launches at ${launches} while holding special`);
  assert.ok(launches[0] <= frames(TORP.cooldown) + 2, `first launch at frame ${launches[0]}`);
  assert.ok(Math.abs(launches[1] - launches[0] - frames(TORP.cooldown)) <= 1, `launch gap ${launches[1] - launches[0]} frames`);
  const L = launches[0];
  const life = TORP.range / TORP.speed / E.DT;
  assert.equal(counts[L + Math.floor(life) - 2], TORP.count, 'torpedoes vanished before reaching range');
  assert.equal(counts[L + Math.ceil(life) + 2], 0, 'torpedoes still running after range/speed');
});

test('GT5 torpedoes (DD): never damage a friendly ship in their path', () => {
  const { state: st } = findMatch({ playerClass: 'DD', difficulty: 'recruit' }, () => true);
  const rs = reds(st);
  isolate(st, [0, 1, ...rs.map((r) => r.id)]);
  setIslands(st, []);
  const p = ship(st, 0);
  const ally = ship(st, 1);
  let L = -1;
  for (let f = 0; f < frames(TORP.cooldown) + 250 && (L < 0 || f < L + 200); f++) {
    pin(p, P1.x, P1.y, 0);
    pin(ally, P1.x + 120, P1.y);
    refill(p);
    refill(ally);
    rs.forEach((r, i) => pin(r, PARKS[i].x, PARKS[i].y));
    const n0 = st.torpedoes.length;
    E.step(st, inp({ special: L < 0 }));
    if (L < 0 && st.torpedoes.length > n0) L = f;
    assert.deepEqual(hitEvents(st, (e) => e.sourceId === 0 && e.targetId === 1), [], `frame ${f}: own torpedo damaged a friendly ship`);
  }
  assert.ok(L >= 0, 'no launch');
});

function carrierMatch() {
  const { state: st } = findMatch({ playerClass: 'BB', difficulty: 'officer' }, (s) => reds(s).some((r) => E.SHIP_SPECS[r.cls].special === 'planes'));
  const cv = reds(st).find((r) => E.SHIP_SPECS[r.cls].special === 'planes');
  const guard = reds(st).find((r) => r.id !== cv.id);
  isolate(st, [0, cv.id, guard.id]);
  setIslands(st, []);
  return { st, p: ship(st, 0), cv, guard };
}

// B0 (R4): the target is kept revealed and asserted visible to red every frame, so the gap between waves can
// only come from the cooldown (8 s since C1.6; plus at most one AI decision), not from the target dropping out of sight.
test('GT5 planes (CV AI): waves of 3, 8 s apart (C1.6; within one AI decision) while the target stays visible, bombs deal 8 (180 s)', () => {
  const { st, p, cv, guard } = carrierMatch();
  const PP = { x: 700, y: 450 };
  const waves = [];
  let bombs = 0;
  let bombFramesWithoutEvent = 0;
  for (let f = 0; f < frames(180); f++) {
    pin(p, PP.x, PP.y, 0);
    refill(p);
    p.revealedUntil = 1e9;
    pin(cv, PP.x + 500, PP.y);
    pin(guard, 1560, 40);
    const n0 = st.planes.length;
    E.step(st, null);
    assert.equal(vis(st, 'red', 0), 1, `frame ${f}: precondition: the target must stay visible to red`);
    if (st.planes.length > n0) {
      assert.equal(st.planes.length - n0, PLANES.count, `frame ${f}: a wave added ${st.planes.length - n0} planes`);
      waves.push(f);
    }
    const drop = spec(p).maxHp - p.hp;
    assert.equal(drop % PLANES.bombDamage, 0, `frame ${f}: player hp dropped by ${drop}, not a multiple of the bomb damage`);
    if (drop > 0) {
      bombs += drop / PLANES.bombDamage;
      if (eventsOf(st, 'bomb').length === 0) bombFramesWithoutEvent++;
    }
  }
  assert.ok(waves.length >= 2, `only ${waves.length} plane waves in 180 s`);
  for (let i = 1; i < waves.length; i++) {
    const gap = waves[i] - waves[i - 1];
    assert.ok(gap >= frames(PLANES.period) - 1 && gap <= frames(PLANES.period) + 17, `waves ${gap} frames apart`);
  }
  assert.ok(bombs >= 1, 'no bomb ever hit the stationary, visible target');
  assert.equal(bombFramesWithoutEvent, 0, 'bomb damage without a bomb event');
});

test('GT5 planes: when the carrier sinks, its planes disappear at once', () => {
  const { st, p, cv, guard } = carrierMatch();
  let launched = false;
  for (let f = 0; f < frames(40) && !launched; f++) {
    pin(p, 700, 450, 0);
    refill(p);
    pin(cv, 1200, 450);
    pin(guard, 1560, 40);
    E.step(st, null);
    launched = st.planes.length > 0;
  }
  assert.ok(launched, 'no planes launched within 40 s');
  cv.alive = false;
  cv.hp = 0;
  E.step(st, null);
  assert.equal(st.result, null, 'precondition: match goes on (guard alive)');
  assert.equal(st.planes.length, 0, 'planes still flying after their carrier sank');
});

// C plan v3.1 C1.7: range 750, 9 s, cooldown 20 s; the scene moves to (400, 100) so both targets stay on the map:
// A at (1148, 100) is 748 away, B at (400, 852) is 752 away.
test('GT5 radar (CA): pulse shows an enemy at 748 for 9 s, one at 752 stays unseen, cooldown 20 s', () => {
  // Two red ships without their own radar, so every radar event comes from the player.
  const noRadar = (s) => reds(s).filter((r) => E.SHIP_SPECS[r.cls].special !== 'radar');
  const { state: st } = findMatch({ playerClass: 'CA', difficulty: 'recruit' }, (s) => noRadar(s).length >= 2);
  const [a, b] = noRadar(st);
  isolate(st, [0, a.id, b.id]);
  setIslands(st, []);
  const p = ship(st, 0);
  const maxDet = Math.max(...Object.values(E.SHIP_SPECS).map((s) => s.detectRange), E.CLOSE_RANGE);
  assert.ok(maxDet < RADAR.radius - 4, 'precondition: some detectRange >= radar radius; scenario impossible');
  const dIn = RADAR.radius - 2;
  const PP = { x: 400, y: 100 };
  const A = { x: PP.x + dIn, y: PP.y };
  const B = { x: PP.x, y: PP.y + RADAR.radius + 2 };
  const va = [];
  const vb = [];
  const starts = [];
  let prevRadar = false;
  for (let f = 0; f < frames(RADAR.cooldown) * 2 + frames(RADAR.seconds) + 20; f++) {
    pin(p, PP.x, PP.y, 0);
    pin(a, A.x, A.y);
    pin(b, B.x, B.y);
    E.step(st, inp({ special: true }));
    const r = eventsOf(st, 'radar').length > 0;
    if (r && !prevRadar) starts.push(f);
    prevRadar = r;
    va.push(vis(st, 'green', a.id));
    vb.push(vis(st, 'green', b.id));
    if (starts.length >= 2) break;
  }
  assert.ok(starts.length >= 1, 'no radar event while holding special');
  const f1 = starts[0];
  assert.ok(f1 <= frames(RADAR.cooldown) + 2, `first radar at frame ${f1}`);
  for (let f = 0; f < f1; f++) assert.equal(va[f], 0, `frame ${f}: enemy at ${dIn.toFixed(1)} visible before the radar`);
  for (let f = f1; f <= f1 + frames(RADAR.seconds) - 3; f++) assert.equal(va[f], 1, `frame ${f}: enemy inside ${RADAR.radius} not visible during the pulse`);
  for (let f = 0; f < vb.length; f++) assert.equal(vb[f], 0, `frame ${f}: enemy at ${RADAR.radius + 2} became visible`);
  const after = f1 + frames(RADAR.seconds) + frames(E.FADE_SECONDS) + 3;
  if (after < va.length) assert.equal(va[after], 0, `enemy still visible ${after - f1} frames after the pulse`);
  assert.equal(starts.length, 2, 'no second radar pulse after the cooldown');
  assert.ok(Math.abs(starts[1] - f1 - frames(RADAR.cooldown)) <= 1, `radar pulses ${starts[1] - f1} frames apart`);
});
