// C plan v3.1, C1.9: J auto-aim. autoTarget(state, shooterId) returns the id J would lock (or -1): among the
// enemies within +-90 deg of the bow, within gun range and visible now (opacity > 0), the nearest; ties by
// the smaller angle off the bow, then the smaller id. aimPoint(state, shooterId, targetId, speed?) returns
// the lead point (default speed: the shooter's shell speed); null when the shooter or target does not exist,
// is sunk or the target is not visible, or when a gun-less shooter gets no speed. Both are pure.
// fireForward fires at aimPoint of autoTarget, or along the bow when it is -1.
// The random scan compares autoTarget with a reference written from the plan text (visibility through the
// public visibility()), and checks aimPoint by the intercept property |P - S| = speed * t, P = T + V * t.
// Seed of the scan: 20261215 (mulberry32). ASCII-only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { E, inp, ship, isolate, setIslands, pin, refill, findMatch, reds, hitEvents, worstFrameDamage, playerVolley, DEG } from './helpers/scenario.mjs';
import { mulberry32Ref, wrapAngle, bearing } from './helpers/geom.mjs';

function fns() {
  assert.equal(typeof E.autoTarget, 'function', 'engine.ts must export autoTarget (C1.9); it is missing');
  assert.equal(typeof E.aimPoint, 'function', 'engine.ts must export aimPoint (C1.9); it is missing');
  return { autoTarget: E.autoTarget, aimPoint: E.aimPoint };
}

const P0 = { x: 400, y: 450 };

// Player of class cls and n red ships that cannot sink the refilled player in one frame and survive the
// player's volley; islands removed, everyone else sunk.
function arena(cls, n, extra = () => true) {
  const okR = (r) => worstFrameDamage(r.cls) < E.SHIP_SPECS[cls].maxHp && E.SHIP_SPECS[r.cls].maxHp > playerVolley(cls) && extra(r);
  const { state: st } = findMatch({ playerClass: cls, difficulty: 'recruit' }, (s) => reds(s).filter(okR).length >= n, 1, 20000);
  const rs = reds(st).filter(okR).slice(0, n);
  isolate(st, [0, ...rs.map((r) => r.id)]);
  setIslands(st, []);
  return { st, p: ship(st, 0), rs };
}

// Place ship s at P0 + (dx, dy) and keep it seen by green for the rest of the test.
function placeSeen(s, dx, dy) {
  pin(s, P0.x + dx, P0.y + dy);
  s.revealedUntil = 1e9;
  refill(s);
}

// One step so that revealedUntil turns into visibility; positions re-pinned afterwards.
function settle(st, p, place) {
  pin(p, P0.x, P0.y, 0);
  place();
  E.step(st, null);
  pin(p, P0.x, P0.y, 0);
  place();
}

test('C1.9 autoTarget picks the nearest enemy in the +-90 deg cone: a near one 75 deg off the bow beats a far one 10 deg off (DD, CA, BB)', () => {
  const { autoTarget } = fns();
  for (const cls of ['DD', 'CA', 'BB']) {
    const { st, p, rs } = arena(cls, 2);
    const [A, B] = rs;
    const place = () => {
      placeSeen(A, 120 * Math.cos(75 * DEG), 120 * Math.sin(75 * DEG));
      placeSeen(B, 300 * Math.cos(10 * DEG), 300 * Math.sin(10 * DEG));
    };
    settle(st, p, place);
    assert.equal(autoTarget(st, 0), A.id, `${cls}: near target at 75 deg must win over the far one at 10 deg`);
    // Swap: the near one at 10 deg, the far one at 75 deg.
    placeSeen(A, 300 * Math.cos(75 * DEG), 300 * Math.sin(75 * DEG));
    placeSeen(B, 120 * Math.cos(10 * DEG), 120 * Math.sin(10 * DEG));
    assert.equal(autoTarget(st, 0), B.id, `${cls}: swapped scene`);
  }
});

test('C1.9 ties: equal distance -> smaller angle off the bow; equal distance and equal angle -> smaller id (exact distances 100)', () => {
  const { autoTarget } = fns();
  const { st, p, rs } = arena('CA', 2);
  const [A, B] = rs;
  // (96, 28) is 16.26 deg off the bow, (80, 60) 36.87 deg; both exactly 100 away.
  settle(st, p, () => { placeSeen(A, 80, 60); placeSeen(B, 96, -28); });
  assert.equal(autoTarget(st, 0), B.id, 'equal distance: the smaller angle must win');
  placeSeen(A, 96, 28);
  placeSeen(B, 80, -60);
  assert.equal(autoTarget(st, 0), A.id, 'equal distance (mirrored): the smaller angle must win');
  placeSeen(A, 80, 60);
  placeSeen(B, 80, -60);
  assert.equal(autoTarget(st, 0), Math.min(A.id, B.id), 'equal distance and angle: the smaller id must win');
  placeSeen(A, 80, -60);
  placeSeen(B, 80, 60);
  assert.equal(autoTarget(st, 0), Math.min(A.id, B.id), 'equal distance and angle (sides swapped): the smaller id must win');
});

test('C1.9 exclusions: behind the beam (> 90 deg), beyond gun range, not visible, sunk, own team -> not locked; with nothing left autoTarget is -1', () => {
  const { autoTarget } = fns();
  for (const cls of ['DD', 'CA', 'BB']) {
    const g = E.SHIP_SPECS[cls].gun;
    const { st, p, rs } = arena(cls, 2);
    const [A, B] = rs;
    // A behind the beam and close, B the only valid one.
    settle(st, p, () => { placeSeen(A, -60, 20); placeSeen(B, g.range - 20, 0); });
    assert.equal(autoTarget(st, 0), B.id, `${cls}: enemy 60 away behind the beam must be skipped`);
    // B just beyond gun range.
    placeSeen(B, g.range + 15, 0);
    assert.equal(autoTarget(st, 0), -1, `${cls}: enemy beyond gun range (and one behind) -> -1`);
    // Own team is never a target: a teammate straight ahead.
    const mate = st.ships.find((x) => x.team === 'green' && x.id !== 0);
    mate.alive = true;
    mate.hp = E.SHIP_SPECS[mate.cls].maxHp;
    pin(mate, P0.x + 50, P0.y);
    assert.equal(autoTarget(st, 0), -1, `${cls}: a teammate ahead was locked`);
    mate.alive = false;
    mate.hp = 0;
    // Sunk.
    placeSeen(B, 100, 0);
    assert.equal(autoTarget(st, 0), B.id);
    B.alive = false;
    B.hp = 0;
    assert.equal(autoTarget(st, 0), -1, `${cls}: a sunk enemy was locked`);
    // Not visible: a red SS (detectRange 0: cannot see the player, so it never fires or reveals itself) in gun
    // range, beyond the player's detectRange and CLOSE_RANGE, never revealed.
    const { state: st2 } = findMatch({ playerClass: cls, difficulty: 'recruit' }, (s) => reds(s).some((r) => r.cls === 'SS'));
    const C = reds(st2).find((r) => r.cls === 'SS');
    isolate(st2, [0, C.id]);
    setIslands(st2, []);
    const p2 = ship(st2, 0);
    const d = Math.min(g.range - 10, E.SHIP_SPECS[cls].detectRange + 30);
    assert.ok(d > E.SHIP_SPECS[cls].detectRange && d > E.CLOSE_RANGE, 'precondition: room between detectRange and gun range');
    for (let f = 0; f < 60 * 4; f++) {
      pin(p2, P0.x, P0.y, 0);
      pin(C, P0.x + d, P0.y);
      E.step(st2, null);
    }
    pin(C, P0.x + d, P0.y);
    assert.equal(E.visibility(st2, 'green').get(C.id), 0, 'precondition: the SS is not visible');
    assert.equal(autoTarget(st2, 0), -1, `${cls}: an enemy in range but not visible was locked`);
  }
});

test('C1.9 cone boundary for a red shooter too: autoTarget works from any ship id (red AI ship locks the player at 89 deg, not at 91 deg)', () => {
  const { autoTarget } = fns();
  const { st, p, rs } = arena('BB', 1, (r) => E.SHIP_SPECS[r.cls].gun !== null);
  const [R] = rs;
  for (const [deg, want] of [[89, 0], [91, -1], [-89, 0], [-91, -1]]) {
    pin(R, 800, 450, Math.PI);
    refill(R);
    const a = Math.PI + deg * DEG;
    pin(p, 800 + 100 * Math.cos(a), 450 + 100 * Math.sin(a), 0);
    p.revealedUntil = 1e9;
    refill(p);
    E.step(st, null);
    pin(R, 800, 450, Math.PI);
    pin(p, 800 + 100 * Math.cos(a), 450 + 100 * Math.sin(a), 0);
    assert.ok(E.visibility(st, 'red').get(0) > 0, 'precondition: the player is visible to red');
    assert.equal(autoTarget(st, R.id), want, `red shooter, player ${deg} deg off the bow`);
  }
});

// Reference from the plan text.
function refAutoTarget(st, id) {
  const s = st.ships[id];
  const g = E.SHIP_SPECS[s.cls].gun;
  if (!s.alive || !g) return -1;
  const v = E.visibility(st, s.team);
  const cand = [];
  for (const q of st.ships) {
    if (!q.alive || q.team === s.team || !(v.get(q.id) > 0)) continue;
    const d = Math.hypot(q.x - s.x, q.y - s.y);
    const a = Math.abs(wrapAngle(bearing(s, q) - s.heading));
    if (d > g.range || a > Math.PI / 2) continue;
    cand.push({ id: q.id, d, a });
  }
  cand.sort((x, y) => x.d - y.d || x.a - y.a || x.id - y.id);
  return cand.length ? cand[0].id : -1;
}

function randomScene(r, seed) {
  const st = E.createMatch({ seed, playerClass: ['DD', 'CA', 'BB', null][seed % 4], difficulty: 'officer' });
  setIslands(st, []);
  st.tick = 600 + Math.floor(r.next() * 600);
  const nearSome = st.ships[Math.floor(r.next() * 8)];
  for (const s of st.ships) {
    // Half the ships cluster around one ship so that cones and ranges matter.
    const c = r.next() < 0.5 ? { x: nearSome.x, y: nearSome.y } : { x: 800, y: 450 };
    s.x = Math.max(20, Math.min(1580, c.x + (r.next() - 0.5) * 900));
    s.y = Math.max(20, Math.min(880, c.y + (r.next() - 0.5) * 700));
    s.heading = (r.next() * 2 - 1) * Math.PI;
    s.speed = (r.next() * 1.25 - 0.25) * E.SHIP_SPECS[s.cls].maxSpeed;
    s.alive = r.next() < 0.85;
    s.hp = s.alive ? Math.max(1, Math.round(E.SHIP_SPECS[s.cls].maxHp * r.next())) : 0;
    // Sight history: never seen, seen now, fading, faded out.
    const k = Math.floor(r.next() * 4);
    s.seenTick = k === 0 ? -1 : k === 1 ? st.tick : k === 2 ? st.tick - Math.floor(r.next() * 140) : st.tick - 200;
  }
  return st;
}

test('C1.9 random scan (2000 scenes, seed 20261215): autoTarget equals the plan reference for every gun ship; aimPoint satisfies the intercept property; both leave the state untouched', () => {
  const { autoTarget, aimPoint } = fns();
  const r = mulberry32Ref(20261215);
  let locks = 0;
  let aims = 0;
  for (let n = 0; n < 2000; n++) {
    const st = randomScene(r, 1 + (n % 400));
    const before = structuredClone(st);
    for (const s of st.ships) {
      if (!E.SHIP_SPECS[s.cls].gun || !s.alive) continue;
      const want = refAutoTarget(st, s.id);
      const got = autoTarget(st, s.id);
      assert.equal(got, want, `scene ${n} shooter ${s.id} (${s.cls}, ${s.team}): autoTarget ${got}, reference ${want}`);
      if (want >= 0) locks++;
      const v = E.visibility(st, s.team);
      for (const q of st.ships) {
        if (q.team === s.team) continue;
        const pt = aimPoint(st, s.id, q.id);
        if (!q.alive || !(v.get(q.id) > 0)) {
          assert.equal(pt, null, `scene ${n}: aimPoint(${s.id}, ${q.id}) for a ${q.alive ? 'hidden' : 'sunk'} target must be null`);
          continue;
        }
        for (const speed of [undefined, 160, 420]) {
          const P = speed === undefined ? pt : aimPoint(st, s.id, q.id, speed);
          const w = speed ?? E.SHIP_SPECS[s.cls].gun.shellSpeed;
          assert.ok(P && Number.isFinite(P.x) && Number.isFinite(P.y), `scene ${n}: aimPoint(${s.id}, ${q.id}, ${speed}) = ${JSON.stringify(P)}`);
          const vx = Math.cos(q.heading) * q.speed;
          const vy = Math.sin(q.heading) * q.speed;
          const t = Math.abs(q.speed) > 1e-9 ? ((P.x - q.x) * vx + (P.y - q.y) * vy) / (q.speed * q.speed) : Math.hypot(P.x - s.x, P.y - s.y) / w;
          const off = Math.hypot(q.x + vx * t - P.x, q.y + vy * t - P.y);
          const err = Math.abs(Math.hypot(P.x - s.x, P.y - s.y) - w * t);
          assert.ok(t >= -1e-9 && off < 1e-6 && err < 1e-6 * Math.max(1, w * t), `scene ${n}: aimPoint(${s.id}, ${q.id}, ${speed}) not an intercept point (t ${t}, off-track ${off}, range error ${err})`);
          aims++;
        }
      }
    }
    assert.deepStrictEqual(st, before, `scene ${n}: autoTarget / aimPoint changed the state`);
  }
  assert.ok(locks >= 1500 && aims >= 3000, `scan too thin: ${locks} locks, ${aims} aim points`);
});

test('C1.9 aimPoint: default speed = shell speed; null for a missing / sunk shooter or target and for a gun-less shooter without speed; a gun-less shooter with a speed gets a point', () => {
  const { aimPoint } = fns();
  const { state: st } = findMatch({ playerClass: 'DD', difficulty: 'officer' }, (s) => s.ships.some((x) => x.team === 'green' && !E.SHIP_SPECS[x.cls].gun));
  setIslands(st, []);
  const p = ship(st, 0);
  const cv = st.ships.find((x) => x.team === 'green' && !E.SHIP_SPECS[x.cls].gun);
  const T = reds(st)[0];
  pin(p, 400, 450, 0);
  pin(cv, 300, 300, 0);
  pin(T, 600, 450, Math.PI / 2);
  T.speed = 40;
  T.revealedUntil = 1e9;
  E.step(st, null);
  pin(p, 400, 450, 0);
  pin(cv, 300, 300, 0);
  T.x = 600;
  T.y = 450;
  T.heading = Math.PI / 2;
  T.speed = 40;
  assert.ok(E.visibility(st, 'green').get(T.id) > 0, 'precondition: target visible');
  assert.deepEqual(aimPoint(st, 0, T.id), aimPoint(st, 0, T.id, E.SHIP_SPECS.DD.gun.shellSpeed), 'default speed must be the shell speed');
  const slow = aimPoint(st, 0, T.id, 160);
  const fast = aimPoint(st, 0, T.id);
  assert.ok(slow.y > fast.y + 1, `a slower projectile must lead more (torpedo ${JSON.stringify(slow)}, shell ${JSON.stringify(fast)})`);
  for (const bad of [-1, 8, 99, 1.5]) assert.equal(aimPoint(st, 0, bad), null, `target id ${bad}`);
  for (const bad of [-1, 8, 99]) assert.equal(aimPoint(st, bad, T.id), null, `shooter id ${bad}`);
  assert.equal(aimPoint(st, cv.id, T.id), null, 'gun-less shooter without speed');
  const c = aimPoint(st, cv.id, T.id, 160);
  assert.ok(c && Number.isFinite(c.x), 'gun-less shooter with speed 160 must get a point');
  p.alive = false;
  assert.equal(aimPoint(st, 0, T.id), null, 'sunk shooter');
  p.alive = true;
  T.alive = false;
  assert.equal(aimPoint(st, 0, T.id), null, 'sunk target');
});

test('C1.9 fireForward fires at aimPoint(autoTarget): a moving near target 75 deg off the bow is led and hit, a far one 10 deg off never; shell directions centre on the aim point (DD, BB centre shell)', () => {
  const { autoTarget, aimPoint } = fns();
  for (const cls of ['DD', 'BB']) {
    const { st, p, rs } = arena(cls, 2);
    const [A, B] = rs;
    const g = E.SHIP_SPECS[cls].gun;
    const mid = Math.floor(g.shells / 2);
    let hitsA = 0;
    let hitsB = 0;
    const res = [];
    for (let f = 0; f < 60 * 60 && !st.result; f++) {
      pin(p, P0.x, P0.y, 0);
      refill(p);
      // A crosses slowly 120 away at 75 deg (heading along the bearing + 90 deg), B parked 300 away at 10 deg.
      const a = { x: P0.x + 120 * Math.cos(75 * DEG), y: P0.y + 120 * Math.sin(75 * DEG) };
      A.x = a.x;
      A.y = a.y;
      A.heading = 165 * DEG;
      A.speed = 20;
      A.gear = 2;
      A.revealedUntil = 1e9;
      refill(A);
      placeSeen(B, 300 * Math.cos(10 * DEG), 300 * Math.sin(10 * DEG));
      const sf = st.stats.shotsFired;
      const tgt = st.tick > 0 ? autoTarget(st, 0) : -1;
      const aim = tgt >= 0 ? aimPoint(st, 0, tgt) : null;
      E.step(st, inp({ fireForward: true }));
      if (st.stats.shotsFired > sf && aim) {
        assert.equal(tgt, A.id, `${cls}: autoTarget before the volley`);
        const mine = st.shells.filter((s) => s.sourceId === 0).slice(-g.shells);
        res.push(wrapAngle(mine[mid].heading - bearing(P0, aim)));
      }
      hitsA += hitEvents(st, (e) => e.sourceId === 0 && e.targetId === A.id).length;
      hitsB += hitEvents(st, (e) => e.sourceId === 0 && e.targetId === B.id).length;
    }
    assert.ok(res.length >= 15, `${cls}: only ${res.length} volleys measured`);
    const m = res.reduce((x, y) => x + y, 0) / res.length;
    assert.ok(Math.abs(m) < 4 * g.spread / Math.sqrt(res.length), `${cls}: shells centre ${(m / DEG).toFixed(3)} deg off the aim point`);
    assert.ok(hitsA >= 1, `${cls}: near target never hit`);
    assert.equal(hitsB, 0, `${cls}: far target hit although the near one is locked`);
  }
});
