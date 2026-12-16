// C plan v3.1: C1.5 BB fan gun, C1.6 carrier (planes 240, cooldown 8), C1.7 cruiser radar (750 / 9 s / 20 s,
// AI uses it within 750), C1.8 player DD torpedo direction (specialAt). ASCII-only.
// Shell and torpedo directions are read from state.shells / state.torpedoes (heading) right after the step
// that fires; the shells of one volley are the last ones of that source in the array, in firing order
// ("shell i" of C1.5 = the i-th shell the volley adds).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { E, inp, ship, isolate, setIslands, pin, refill, findMatch, reds, eventsOf, vis, DEG } from './helpers/scenario.mjs';
import { bearing, wrapAngle } from './helpers/geom.mjs';

const frames = (sec) => Math.round(sec / E.DT);

// Player of class cls with one gun-less red ship parked far away (nobody else, no islands).
function quiet(cls, from = 1) {
  const { state: st, seed } = findMatch({ playerClass: cls, difficulty: 'recruit' }, (s) => reds(s).some((r) => E.SHIP_SPECS[r.cls].gun === null), from);
  const guard = reds(st).find((r) => E.SHIP_SPECS[r.cls].gun === null);
  isolate(st, [0, guard.id]);
  setIslands(st, []);
  return { st, p: ship(st, 0), guard, seed };
}

// Collects the player's volleys at a fixed aim point: list of new-shell arrays (push order).
function playerVolleys(cls, n, aimAngle) {
  const vols = [];
  let from = 1;
  while (vols.length < n) {
    const { st, p, guard, seed } = quiet(cls, from);
    from = seed + 1;
    const P = { x: 800, y: 450 };
    const aim = { x: P.x + 300 * Math.cos(aimAngle), y: P.y + 300 * Math.sin(aimAngle) };
    for (let f = 0; f < frames(220) && vols.length < n && !st.result; f++) {
      pin(guard, 1560, 860);
      pin(p, P.x, P.y, 0.3);
      refill(p);
      const sf = st.stats.shotsFired;
      E.step(st, inp({ fireAt: aim }));
      if (st.stats.shotsFired > sf) {
        const mine = st.shells.filter((s) => s.sourceId === 0);
        const k = E.SHIP_SPECS[cls].gun.shells;
        vols.push({ dir: bearing(P, aim), shells: mine.slice(-k) });
      }
    }
  }
  return vols;
}

test('C1.5 BB volley: 5 shells of 8 damage; shell i flies at aim + (i - 2) x fan/4 (fan 8 deg) plus Gaussian scatter with sd = gun.spread (player, 240 volleys: per-shell mean offset within 0.35 deg, residual sd within 15%)', () => {
  const g = E.SHIP_SPECS.BB.gun;
  assert.equal(g.shells, 5, 'precondition: BB.gun.shells must be 5 (C1.5)');
  const vols = playerVolleys('BB', 240, 0.7);
  const res = [[], [], [], [], []];
  for (const v of vols) {
    assert.equal(v.shells.length, 5);
    v.shells.forEach((s, i) => {
      assert.equal(s.damage, 8, 'BB shell damage (C1.5)');
      res[i].push(wrapAngle(s.heading - v.dir - (i - 2) * (8 / 4) * DEG));
    });
  }
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  for (let i = 0; i < 5; i++) {
    assert.ok(Math.abs(mean(res[i])) < 0.35 * DEG, `shell ${i}: mean offset from aim + ${(i - 2) * 2} deg is ${(mean(res[i]) / DEG).toFixed(3)} deg`);
  }
  const all = res.flat();
  const sd = Math.sqrt(all.reduce((a, x) => a + x * x, 0) / all.length);
  assert.ok(Math.abs(sd / g.spread - 1) <= 0.15, `residual sd ${sd.toFixed(5)} rad after removing the fan, gun.spread ${g.spread}`);
});

test('C1.5 DD and CA keep a single aim line (fan 0): every shell of a volley scatters around the aim point itself (player, 150 volleys each)', () => {
  for (const cls of ['DD', 'CA']) {
    const g = E.SHIP_SPECS[cls].gun;
    const vols = playerVolleys(cls, 150, -1.1);
    const res = Array.from({ length: g.shells }, () => []);
    for (const v of vols) v.shells.forEach((s, i) => res[i].push(wrapAngle(s.heading - v.dir)));
    for (let i = 0; i < g.shells; i++) {
      const m = res[i].reduce((a, b) => a + b, 0) / res[i].length;
      assert.ok(Math.abs(m) < 4 * g.spread / Math.sqrt(res[i].length), `${cls} shell ${i}: mean offset ${(m / DEG).toFixed(3)} deg from the aim line`);
    }
  }
});

// ---------------- C1.6 ----------------

function carrierScene() {
  const { state: st } = findMatch({ playerClass: 'BB', difficulty: 'officer' }, (s) => reds(s).some((r) => r.cls === 'CV'));
  const cv = reds(st).find((r) => r.cls === 'CV');
  isolate(st, [0, cv.id]);
  setIslands(st, []);
  return { st, p: ship(st, 0), cv };
}

test('C1.6 planes fly at 240 (displacement 240 x DT per frame on the way out), a wave is 3 planes, the carrier cooldown after a launch is 8 s', () => {
  const { st, p, cv } = carrierScene();
  let launched = -1;
  const steps = [];
  let cd = null;
  for (let f = 0; f < frames(30) && steps.length < 60; f++) {
    pin(p, 700, 450, 0);
    p.revealedUntil = 1e9;
    refill(p);
    pin(cv, 1300, 450);
    refill(cv);
    const before = st.planes.map((q) => ({ x: q.x, y: q.y, returning: q.returning }));
    const n0 = st.planes.length;
    const c0 = cv.specialCd;
    E.step(st, null);
    if (launched < 0 && st.planes.length > n0) {
      launched = st.tick;
      assert.equal(st.planes.length - n0, 3, 'planes per wave');
      assert.ok(cv.specialCd > c0, 'precondition: cooldown set on launch');
      cd = cv.specialCd;
      assert.ok(eventsOf(st, 'planes').length === 1, 'planes event');
      continue;
    }
    if (launched > 0 && before.length === st.planes.length) {
      for (let i = 0; i < before.length; i++) {
        if (before[i].returning || st.planes[i].returning) continue;
        steps.push(Math.hypot(st.planes[i].x - before[i].x, st.planes[i].y - before[i].y));
      }
    }
  }
  assert.ok(launched > 0, 'no wave launched within 30 s');
  assert.ok(Math.abs(cd - 8) < 1e-9, `carrier specialCd right after the launch ${cd}, expected 8`);
  assert.ok(steps.length >= 30, `only ${steps.length} outbound plane steps measured`);
  for (const d of steps) assert.ok(Math.abs(d - 240 * E.DT) < 1e-6, `outbound plane moved ${d} in one frame, expected ${240 * E.DT}`);
});

// ---------------- C1.7 ----------------

test('C1.7 player CA radar: radarUntil = now + 9 s, specialCd 20 s, radar event; an enemy 748 away is shown for the 9 s, one 752 away is not', () => {
  const noRadar = (s) => reds(s).filter((r) => E.SHIP_SPECS[r.cls].special !== 'radar');
  const { state: st } = findMatch({ playerClass: 'CA', difficulty: 'recruit' }, (s) => noRadar(s).length >= 2);
  const [a, b] = noRadar(st);
  isolate(st, [0, a.id, b.id]);
  setIslands(st, []);
  const p = ship(st, 0);
  const PP = { x: 400, y: 100 };
  let F = -1;
  const va = [];
  const vb = [];
  for (let f = 0; f < frames(12); f++) {
    pin(p, PP.x, PP.y, 0);
    pin(a, PP.x + 748, PP.y);
    pin(b, PP.x, PP.y + 752);
    E.step(st, inp({ special: F < 0 }));
    if (F < 0 && eventsOf(st, 'radar').some((e) => e.sourceId === 0)) {
      F = st.tick;
      assert.ok(Math.abs(p.radarUntil - (st.tick * E.DT + 9)) < 1e-9, `radarUntil ${p.radarUntil}, expected now + 9 = ${st.tick * E.DT + 9}`);
      assert.ok(Math.abs(p.specialCd - 20) < 1e-9, `specialCd after the pulse ${p.specialCd}, expected 20`);
    }
    if (F > 0) {
      va.push(vis(st, 'green', a.id));
      vb.push(vis(st, 'green', b.id));
    }
  }
  assert.ok(F > 0, 'no radar pulse');
  for (let i = 0; i < frames(9) - 2; i++) assert.equal(va[i], 1, `+${i} frames: enemy 748 away not shown during the 9 s pulse`);
  assert.ok(vb.every((v) => v === 0), 'enemy 752 away was shown');
});

test('C1.7 AI CA uses its radar on a seen enemy within 750 (720 away: pulse; 780 away: none)', () => {
  for (const [d, expect] of [[720, true], [780, false]]) {
    const { state: st } = findMatch({ playerClass: 'BB', difficulty: 'officer' }, (s) => reds(s).some((r) => r.cls === 'CA'));
    const R = reds(st).find((r) => r.cls === 'CA');
    isolate(st, [0, R.id]);
    setIslands(st, []);
    const p = ship(st, 0);
    let pulses = 0;
    for (let f = 0; f < frames(6); f++) {
      pin(p, 500, 450, 0);
      p.revealedUntil = 1e9;
      refill(p);
      pin(R, 500 + d, 450);
      R.probeUntil = 0;
      refill(R);
      E.step(st, null);
      pulses += eventsOf(st, 'radar').filter((e) => e.sourceId === R.id).length;
    }
    if (expect) assert.ok(pulses >= 1, `AI CA with a seen enemy ${d} away never used its radar`);
    else assert.equal(pulses, 0, `AI CA used its radar on an enemy ${d} away (> 750)`);
  }
});

// ---------------- C1.8 ----------------

function ddLaunch(specialAt, { heading = 0.4, omit = false } = {}) {
  const { st, p, guard } = quiet('DD');
  pin(guard, 1560, 860);
  pin(p, 600, 450, heading);
  const input = { gear: 0, rudder: 0, fireAt: null, fireForward: false, special: true };
  if (!omit) input.specialAt = specialAt;
  const n0 = st.torpedoes.length;
  E.step(st, input);
  return { st, p, torps: st.torpedoes.slice(n0).filter((t) => t.sourceId === 0) };
}

test('C1.8 player DD with a valid specialAt launches 3 torpedoes centred on bearing(ship, specialAt), 8 deg apart; with null it uses the bow', () => {
  const P = { x: 600, y: 450 };
  // v25: { x: 599.5, y: 450.25 } (0.56 from the centre) removed from this list; since plan v3.8 (C1.4b) a point
  // less than 1 from the ship centre fires along the bow (next test). { x: 598.5, y: 450.25 } (1.52 away) replaces it.
  for (const target of [{ x: 900, y: 450 }, { x: 600, y: 100 }, { x: 250, y: 700 }, { x: 598.5, y: 450.25 }, { x: 1600, y: 0 }, { x: -50, y: 2000 }]) {
    const { torps } = ddLaunch(target);
    assert.equal(torps.length, 3, `specialAt ${JSON.stringify(target)}: ${torps.length} torpedoes`);
    const c = Math.atan2(target.y - P.y, target.x - P.x);
    torps.forEach((t, i) => assert.ok(Math.abs(wrapAngle(t.heading - (c + (i - 1) * 8 * DEG))) < 1e-9, `specialAt ${JSON.stringify(target)}: torpedo ${i} heading ${t.heading}, expected ${c + (i - 1) * 8 * DEG}`));
  }
  const { torps } = ddLaunch(null, { heading: -2.2 });
  torps.forEach((t, i) => assert.ok(Math.abs(wrapAngle(t.heading - (-2.2 + (i - 1) * 8 * DEG))) < 1e-9, `specialAt null: torpedo ${i} not along the bow`));
});

// C plan v3.8 (C1.4b): a specialAt less than 1 from the ship centre fires along the bow (not due east): same state
// as specialAt null. Points 0, 0.3, 0.6 and 0.99 from the centre in several directions (one due east), bow 0.4 and
// -2.2 rad. Control: 1.5 and 5 away the bearing is used.
test('C1.8 (v3.8) a specialAt less than 1 from the ship centre launches along the bow (same state as specialAt null), not due east; 1.5 and 5 away the bearing is used', () => {
  const P = { x: 600, y: 450 };
  for (const heading of [0.4, -2.2]) {
    const ref = ddLaunch(null, { heading });
    for (const [d, a] of [[0, 0], [0.3, 0], [0.6, 2.0], [0.99, -1.1], [0.5, Math.PI]]) {
      const at = { x: P.x + d * Math.cos(a), y: P.y + d * Math.sin(a) };
      const got = ddLaunch(at, { heading });
      assert.equal(got.torps.length, 3, `specialAt ${d} from the centre: ${got.torps.length} torpedoes`);
      got.torps.forEach((t, i) => assert.ok(Math.abs(wrapAngle(t.heading - (heading + (i - 1) * 8 * DEG))) < 1e-9, `bow ${heading}, specialAt ${d} from the centre at ${a.toFixed(2)} rad: torpedo ${i} heading ${t.heading.toFixed(4)}, expected along the bow ${(heading + (i - 1) * 8 * DEG).toFixed(4)}`));
      assert.deepStrictEqual(got.st, ref.st, `bow ${heading}, specialAt ${d} from the centre: state differs from specialAt null`);
    }
    for (const d of [1.5, 5]) {
      const a = 2.0;
      const got = ddLaunch({ x: P.x + d * Math.cos(a), y: P.y + d * Math.sin(a) }, { heading });
      got.torps.forEach((t, i) => assert.ok(Math.abs(wrapAngle(t.heading - (a + (i - 1) * 8 * DEG))) < 1e-9, `bow ${heading}, specialAt ${d} away at ${a} rad: torpedo ${i} heading ${t.heading.toFixed(4)}, expected the bearing ${(a + (i - 1) * 8 * DEG).toFixed(4)}`));
    }
  }
});

test('C1.8 an invalid specialAt (non-finite or non-number x / y, missing coordinate, not an object) counts as null: same state as specialAt null', () => {
  const invalid = [{ x: NaN, y: 3 }, { x: 3, y: Infinity }, { x: -Infinity, y: 0 }, { x: 5 }, { y: 5 }, { x: '5', y: '7' }, { x: null, y: 3 }, { x: undefined, y: 2 }, 'abc', 42, true, []];
  const ref = ddLaunch(null);
  for (const v of invalid) {
    const got = ddLaunch(v);
    assert.equal(got.torps.length, 3);
    assert.deepStrictEqual(got.st, ref.st, `specialAt ${String(JSON.stringify(v))}: state differs from specialAt null`);
  }
});

test('C1.8 specialAt alone does nothing: no special -> no torpedoes; it never fires the gun; a CA radar and a BB ignore it', () => {
  {
    const { st, guard } = quiet('DD');
    pin(guard, 1560, 860);
    E.step(st, { gear: 0, rudder: 0, fireAt: null, fireForward: false, special: false, specialAt: { x: 900, y: 450 } });
    assert.equal(st.torpedoes.length, 0, 'torpedoes without special');
    assert.equal(st.shells.length, 0, 'shells from specialAt');
    assert.equal(st.stats.shotsFired, 0);
  }
  for (const cls of ['CA', 'BB']) {
    const a = quiet(cls);
    const b = quiet(cls);
    E.step(a.st, { gear: 0, rudder: 0, fireAt: null, fireForward: false, special: true, specialAt: { x: 100, y: 100 } });
    E.step(b.st, { gear: 0, rudder: 0, fireAt: null, fireForward: false, special: true, specialAt: null });
    assert.deepStrictEqual(a.st, b.st, `${cls}: specialAt changed the result of special`);
  }
});

test('C1.8 the AI does not use specialAt: aiInput gives no point there, and AI DD torpedoes leave along the bow (watch matches)', () => {
  let launches = 0;
  for (let seed = 1; seed <= 12 && launches < 8; seed++) {
    const st = E.createMatch({ seed, playerClass: null, difficulty: 'officer' });
    for (let f = 0; f < 4000 && !st.result && launches < 8; f++) {
      const pre = st.ships.map((s) => ({ h: s.heading, i: s.alive ? E.aiInput(st, s.id, s.team === 'green' ? 'officer' : st.difficulty) : null }));
      for (const x of pre) if (x.i) assert.ok(x.i.specialAt === undefined || x.i.specialAt === null, `aiInput gives specialAt ${JSON.stringify(x.i.specialAt)}`);
      const n0 = st.torpedoes.length;
      E.step(st, null);
      const fresh = st.torpedoes.slice(n0);
      for (const id of new Set(fresh.map((t) => t.sourceId))) {
        const s = ship(st, id);
        if (s.cls !== 'DD') continue;
        const mine = fresh.filter((t) => t.sourceId === id);
        mine.forEach((t, i) => assert.ok(Math.abs(wrapAngle(t.heading - (pre[id].h + (i - 1) * 8 * DEG))) < 1e-9, `seed ${seed} tick ${st.tick}: AI DD ${id} torpedo ${i} not along its bow`));
        launches++;
      }
    }
  }
  assert.ok(launches >= 3, `only ${launches} AI DD launches observed`);
});
