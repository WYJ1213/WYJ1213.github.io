// C plan v3.1, C1.3: AI holds the ship after firing (unit tests; the statistics are in gt09).
// Observed only through documented state: Ship.holdUntil / holdReadyAt (new), gear, heading (rudder =
// heading change / (turnRate * DT)), reload (jumps up when the ship fires), decision / decisionTick (the cached
// AI decision and the frame it was made). "now" of a step = state.tick * DT after the step.
// A frame is "in a hold" when now < holdUntil as it was BEFORE the step (a hold written on the firing frame
// takes effect from the next frame), unless that very step ended the hold early (holdUntil set to now).
// ASCII-only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { E, inp, ship, isolate, setIslands, pin, pinPos, refill, findMatch, reds } from './helpers/scenario.mjs';
import { rectIsland, wrapAngle } from './helpers/geom.mjs';

const DIFFS = ['recruit', 'officer', 'veteran'];
const HOLD = { recruit: 5, officer: 2.5, veteran: 1.2 }; // plan C1.3 (v3.7: recruit 5, was 4)
const RELOAD_MUL = { recruit: 1.4, officer: 1, veteran: 1 }; // plan C1.3
const EPS = 1e-9;
const clampGear = (g) => Math.max(0, Math.min(3, g));

function scene({ cls, difficulty, playerClass = 'BB', withMate = false }) {
  const pred = (s) => reds(s).some((r) => r.cls === cls) && (!withMate || reds(s).filter((r) => r.cls !== cls).length >= 1);
  const { state: st } = findMatch({ playerClass, difficulty }, pred);
  const R = reds(st).find((r) => r.cls === cls);
  const M = withMate ? reds(st).find((r) => r.cls !== cls) : null;
  isolate(st, [0, R.id, ...(M ? [M.id] : [])]);
  setIslands(st, []);
  return { st, p: ship(st, 0), R, M };
}

// One step with full bookkeeping for ship R. `before(st)` positions the scene; returns the frame record.
function stepRec(st, R, input, before) {
  before(st);
  const pre = {
    gear: R.gear, heading: R.heading, hold: R.holdUntil, ready: R.holdReadyAt, reload: R.reload,
    preview: E.aiInput(st, R.id, st.difficulty),
  };
  E.step(st, input);
  const now = st.tick * E.DT;
  const k = wrapAngle(R.heading - pre.heading) / (E.SHIP_SPECS[R.cls].turnRate * E.DT);
  const rud = Math.round(k);
  assert.ok(Math.abs(k - rud) < 0.05 && Math.abs(rud) <= 1, `tick ${st.tick}: heading change ${k.toFixed(3)} x turnRate*DT is not a rudder`);
  return {
    tick: st.tick, now, pre, rud, gear: R.gear, hold: R.holdUntil, ready: R.holdReadyAt,
    fired: R.reload > pre.reload + EPS, reload: R.reload,
    decRudder: R.decision.rudder, decGear: R.decision.gear, fresh: R.decisionTick === st.tick,
  };
}

function fieldsOrFail(R) {
  assert.equal(typeof R.holdUntil, 'number', `Ship.holdUntil missing (C1.3), got ${R.holdUntil}`);
  assert.equal(typeof R.holdReadyAt, 'number', `Ship.holdReadyAt missing (C1.3), got ${R.holdReadyAt}`);
}

// Checks every frame of a run against the C1.3 rules (no early-end source exists in these scenes).
function checkRun(recs, hs, tag) {
  const n = { starts: 0, active: 0, inHoldFires: 0, gapFires: 0, naturalEnds: 0, freeFrames: 0 };
  let prevActive = false;
  for (const r of recs) {
    const w = `${tag} tick ${r.tick}`;
    const pending = r.now < r.pre.hold - EPS;
    assert.ok(!(r.hold < r.pre.hold - EPS), `${w}: hold ended early (${r.pre.hold} -> ${r.hold}) although no early-end condition holds in this scene`);
    // Rudder / gear: override inside a hold, cached decision outside (gear only on decision frames).
    if (pending) {
      n.active++;
      assert.equal(r.rud, 0, `${w}: rudder ${r.rud} inside a hold (holdUntil ${r.pre.hold}, now ${r.now})`);
      assert.equal(r.gear, r.pre.gear + Math.sign(1 - r.pre.gear), `${w}: gear ${r.pre.gear} -> ${r.gear} inside a hold; must step toward index 1`);
    } else {
      n.freeFrames++;
      if (prevActive) n.naturalEnds++;
      assert.equal(r.rud, Math.sign(r.decRudder), `${w}: rudder ${r.rud} outside a hold, cached decision says ${r.decRudder}`);
      assert.equal(r.gear, clampGear(r.pre.gear + (r.fresh ? Math.sign(r.decGear) : 0)), `${w}: gear ${r.pre.gear} -> ${r.gear} outside a hold (decision frame ${r.fresh}, decision gear ${r.decGear})`);
    }
    prevActive = pending;
    // aiInput preview = the input the step used (rudder, gear, and fire intent when the gun was ready).
    assert.equal(Math.sign(r.pre.preview.rudder), r.rud, `${w}: aiInput rudder ${r.pre.preview.rudder}, step used ${r.rud}`);
    assert.equal(clampGear(r.pre.gear + Math.sign(r.pre.preview.gear)), r.gear, `${w}: aiInput gear ${r.pre.preview.gear} does not explain ${r.pre.gear} -> ${r.gear}`);
    const wants = !!r.pre.preview.fireAt || !!r.pre.preview.fireForward;
    if (r.fired) assert.ok(wants, `${w}: fired although aiInput said no fire`);
    // Hold bookkeeping.
    if (r.fired && !pending && r.now >= r.pre.ready - EPS) {
      n.starts++;
      assert.ok(r.hold >= r.now + 0.7 * hs - EPS && r.hold <= r.now + 1.3 * hs + EPS, `${w}: new holdUntil ${r.hold}, expected now + holdSeconds x [0.7, 1.3] = [${(r.now + 0.7 * hs).toFixed(4)}, ${(r.now + 1.3 * hs).toFixed(4)}]`);
      assert.ok(Math.abs(r.ready - (r.hold + hs)) < 1e-7, `${w}: holdReadyAt ${r.ready}, expected holdUntil + holdSeconds = ${r.hold + hs}`);
    } else {
      if (r.fired && pending) n.inHoldFires++;
      if (r.fired && !pending) n.gapFires++;
      assert.equal(r.hold, r.pre.hold, `${w}: holdUntil changed ${r.pre.hold} -> ${r.hold} (fired ${r.fired}, in hold ${pending}, now ${r.now}, holdReadyAt ${r.pre.ready})`);
      assert.equal(r.ready, r.pre.ready, `${w}: holdReadyAt changed ${r.pre.ready} -> ${r.ready}`);
    }
  }
  return n;
}

test('C1.3 hold rules every frame (DD, CA, BB x recruit, officer, veteran, 40 s each): a volley with now >= holdReadyAt starts a hold of holdSeconds x [0.7, 1.3] from the next frame; holdReadyAt = holdUntil + holdSeconds; in a hold rudder 0 and gear steps toward index 1 while the gun keeps firing without refreshing the hold; outside it the cached decision drives (gear only on decision frames); aiInput agrees', () => {
  const tot = { starts: 0, active: 0, inHoldFires: 0, gapFires: 0, naturalEnds: 0 };
  for (const cls of ['DD', 'CA', 'BB']) {
    for (const difficulty of DIFFS) {
      const { st, p, R } = scene({ cls, difficulty });
      fieldsOrFail(R);
      const g = E.SHIP_SPECS[cls].gun;
      const P = { x: 600, y: 450 };
      const RP = { x: 600 + Math.min(420, g.range - 40), y: 450 };
      const recs = [];
      for (let f = 0; f < 60 * 40 && !st.result; f++) {
        recs.push(stepRec(st, R, null, () => {
          pin(p, P.x, P.y, 0);
          p.revealedUntil = 1e9;
          refill(p);
          pinPos(R, RP.x, RP.y);
          refill(R);
          R.probeUntil = 0;
        }));
      }
      const n = checkRun(recs, HOLD[difficulty], `${cls} ${difficulty}`);
      assert.ok(n.starts >= 2, `${cls} ${difficulty}: only ${n.starts} holds started in 40 s of firing`);
      for (const k of Object.keys(tot)) tot[k] += n[k];
    }
  }
  assert.ok(tot.active >= 500 && tot.naturalEnds >= 10, `not enough hold frames / natural ends: ${JSON.stringify(tot)}`);
  assert.ok(tot.inHoldFires >= 5, `no volley fired inside a hold (the gun must keep firing while holding): ${JSON.stringify(tot)}`);
  assert.ok(tot.gapFires >= 5, `no volley between holdUntil and holdReadyAt (the cooldown between holds was not exercised): ${JSON.stringify(tot)}`);
});

test('C1.3 only AI gun ships hold: the player (firing all the time) and every CV / SS keep holdUntil = holdReadyAt = 0; AI gun ships of both teams do hold', () => {
  const held = { green: 0, red: 0 };
  for (const [seed, playerClass, difficulty] of [[1, null, 'officer'], [2, null, 'recruit'], [3, 'BB', 'veteran'], [4, 'DD', 'officer'], [5, 'CA', 'recruit'], [6, null, 'veteran']]) {
    const st = E.createMatch({ seed, playerClass, difficulty });
    for (let f = 0; f < 3600 && !st.result; f++) {
      E.step(st, playerClass ? inp({ fireForward: true, rudder: f % 200 < 100 ? 1 : 0 }) : null);
      for (const s of st.ships) {
        if (s.isPlayer || !E.SHIP_SPECS[s.cls].gun) {
          assert.equal(s.holdUntil, 0, `seed ${seed} tick ${st.tick} ship ${s.id} (${s.cls}${s.isPlayer ? ', player' : ''}): holdUntil ${s.holdUntil}, must stay 0`);
          assert.equal(s.holdReadyAt, 0, `seed ${seed} tick ${st.tick} ship ${s.id}: holdReadyAt ${s.holdReadyAt}, must stay 0`);
        } else if (s.holdUntil > st.tick * E.DT) held[s.team]++;
      }
    }
  }
  assert.ok(held.green > 0 && held.red > 0, `AI gun ships of both teams must hold: ship-frames in a hold ${JSON.stringify(held)}`);
});

test('C1.3 hold length: holdUntil - now spreads over holdSeconds x [0.7, 1.3] (per-ship random, watch matches of every difficulty); holdReadyAt = holdUntil + holdSeconds; the first hold does not reuse the probe-period random number', () => {
  const us = [];
  let same = 0;
  let firsts = 0;
  for (let seed = 1; seed <= 18; seed++) {
    const difficulty = DIFFS[seed % 3];
    const st = E.createMatch({ seed, playerClass: null, difficulty });
    const seen = new Set();
    for (let f = 0; f < 4800 && !st.result; f++) {
      const h0 = st.ships.map((s) => s.holdUntil);
      E.step(st, null);
      const now = st.tick * E.DT;
      for (const s of st.ships) {
        if (s.holdUntil === h0[s.id] || !(s.holdUntil > now)) continue;
        const hs = HOLD[s.team === 'green' ? 'officer' : difficulty];
        const u = ((s.holdUntil - now) / hs - 0.7) / 0.6;
        assert.ok(u >= -1e-7 && u <= 1 + 1e-7, `seed ${seed} tick ${st.tick} ship ${s.id}: hold factor ${(0.7 + 0.6 * u).toFixed(4)} outside [0.7, 1.3]`);
        assert.ok(Math.abs(s.holdReadyAt - (s.holdUntil + hs)) < 1e-7, `seed ${seed} tick ${st.tick} ship ${s.id}: holdReadyAt != holdUntil + holdSeconds`);
        us.push(u);
        if (!seen.has(s.id)) {
          seen.add(s.id);
          firsts++;
          const [lo, hi] = s.cls === 'DD' ? [8, 12] : [12, 20];
          if (Math.abs((s.probeUntil - lo) / (hi - lo) - u) < 1e-9) same++;
        }
      }
    }
  }
  assert.ok(us.length >= 150, `only ${us.length} holds started`);
  const mean = us.reduce((a, b) => a + b, 0) / us.length;
  assert.ok(Math.min(...us) < 0.1 && Math.max(...us) > 0.9, `hold lengths do not spread over [0.7, 1.3] x holdSeconds: factor range [${(0.7 + 0.6 * Math.min(...us)).toFixed(3)}, ${(0.7 + 0.6 * Math.max(...us)).toFixed(3)}]`);
  assert.ok(mean > 0.35 && mean < 0.65, `mean hold factor ${(0.7 + 0.6 * mean).toFixed(3)} (u ${mean.toFixed(3)}) far from the middle of [0.7, 1.3]`);
  assert.ok(same <= firsts / 2, `${same} of ${firsts} first holds use exactly the probe-period random number (C1.0: different sequences)`);
});

test('C1.3 reloadMul: right after an AI volley reload = gun.reload x reloadMul (recruit 1.4, officer and veteran 1); the player and green AI ships in a recruit match keep x 1', () => {
  for (const cls of ['DD', 'CA', 'BB']) {
    for (const difficulty of DIFFS) {
      const { st, p, R } = scene({ cls, difficulty });
      const g = E.SHIP_SPECS[cls].gun;
      let got = null;
      for (let f = 0; f < 600 && got === null; f++) {
        pin(p, 600, 450, 0);
        p.revealedUntil = 1e9;
        refill(p);
        pinPos(R, 600 + Math.min(400, g.range - 40), 450);
        refill(R);
        const r0 = R.reload;
        E.step(st, null);
        if (R.reload > r0 + EPS) got = R.reload;
      }
      assert.ok(got !== null, `${cls} ${difficulty}: AI never fired`);
      assert.ok(Math.abs(got - g.reload * RELOAD_MUL[difficulty]) < 1e-9, `${cls} ${difficulty}: reload after a volley ${got}, expected ${g.reload} x ${RELOAD_MUL[difficulty]}`);
    }
  }
  // Player in a recruit match: x 1.
  for (const cls of ['DD', 'CA', 'BB']) {
    const st = E.createMatch({ seed: 3, playerClass: cls, difficulty: 'recruit' });
    const p = ship(st, 0);
    E.step(st, inp({ fireForward: true }));
    assert.ok(Math.abs(p.reload - E.SHIP_SPECS[cls].gun.reload) < 1e-9, `player ${cls} in a recruit match: reload ${p.reload}, expected ${E.SHIP_SPECS[cls].gun.reload}`);
  }
  // Green AI in a recruit watch match uses officer: x 1.
  let checked = 0;
  for (let seed = 1; seed <= 6 && checked < 3; seed++) {
    const st = E.createMatch({ seed, playerClass: null, difficulty: 'recruit' });
    for (let f = 0; f < 3600 && !st.result && checked < 3; f++) {
      const r0 = st.ships.map((s) => s.reload);
      E.step(st, null);
      for (const s of st.ships) {
        if (s.team !== 'green' || !(s.reload > r0[s.id] + EPS)) continue;
        assert.ok(Math.abs(s.reload - E.SHIP_SPECS[s.cls].gun.reload) < 1e-9, `seed ${seed}: green AI ${s.cls} reload ${s.reload}, expected x 1 (officer)`);
        checked++;
      }
    }
  }
  assert.ok(checked >= 3, 'no green AI volley observed');
});

// ---------------- early end ----------------

// Runs the scene until R starts a hold, then calls `trigger(st, rec)` before every following step for up to
// `maxAfter` frames. Returns the hold start record, the frame records after it and the tick of an early end
// (holdUntil set to now before its natural end), or -1.
function earlyEndRun({ cls, difficulty, playerClass = 'BB', withMate = false, P, RP, trigger, input = () => null, maxAfter = 200, mateAt }) {
  const { st, p, R, M } = scene({ cls, difficulty, playerClass, withMate });
  fieldsOrFail(R);
  const place = () => {
    pin(p, P.x, P.y, P.h ?? 0);
    p.revealedUntil = 1e9;
    refill(p);
    pinPos(R, RP.x, RP.y);
    R.probeUntil = 0;
    if (M) {
      pin(M, mateAt.x, mateAt.y);
      refill(M);
    }
  };
  let start = null;
  for (let f = 0; f < 60 * 30 && !st.result && !start; f++) {
    const r = stepRec(st, R, null, () => {
      place();
      refill(R);
    });
    if (r.fired && r.hold > r.now) start = r;
  }
  assert.ok(start, `${cls} ${difficulty}: no hold started within 30 s`);
  const recs = [];
  let early = -1;
  for (let k = 0; k < maxAfter && !st.result; k++) {
    const r = stepRec(st, R, input(st, k, R), (s) => {
      place();
      trigger(s, R, k);
    });
    recs.push(r);
    if (early < 0 && r.hold < start.hold - EPS) {
      early = r.tick;
      assert.ok(Math.abs(r.hold - r.now) < 1e-9, `tick ${r.tick}: early end must set holdUntil to now (${r.now}), got ${r.hold}`);
    }
    if (r.now >= start.hold && early < 0) break;
  }
  return { start, recs, early, st, R, p };
}

const RETREAT_SCENE = { cls: 'CA', withMate: true, P: { x: 600, y: 450 }, RP: { x: 1000, y: 450 }, mateAt: { x: 1500, y: 80 } };

// C plan v3.8 (C1.4b): early-end conditions are checked on EVERY frame: the hold ends on the first frame the
// condition holds and the next frame is no longer under the override. The early-end tests below therefore require
// the end on the first step after the condition is created (v24: within 15 / 16 frames).
test('C1.3 early end on retreat (course() line 371: retreats, hp < 30% maxHp, > 150 from the teammates centroid): officer ends the hold on the first frame (C1.4b); controls: recruit (no retreat) and officer at 50% hp hold to the natural end', () => {
  const low = (frac) => (s, R) => refill(R, Math.max(1, Math.floor(E.SHIP_SPECS.CA.maxHp * frac)));
  const a = earlyEndRun({ ...RETREAT_SCENE, difficulty: 'officer', trigger: low(0.2) });
  assert.ok(a.early >= 0, `officer CA at 20% hp, 622 from its teammate: hold not ended early (start tick ${a.start.tick}, holdUntil ${a.start.hold})`);
  assert.equal(a.early - a.start.tick, 1, `retreat early end ${a.early - a.start.tick} frames after the hp drop; C1.4b: on the first frame (1)`);
  for (const r of a.recs) {
    if (r.tick < a.early) assert.equal(r.rud, 0, `tick ${r.tick}: rudder ${r.rud} in the hold before the early end`);
    if (r.tick > a.early) assert.equal(r.rud, Math.sign(r.decRudder), `tick ${r.tick}: after the early end the cached decision must drive the rudder`);
  }
  const b = earlyEndRun({ ...RETREAT_SCENE, difficulty: 'recruit', trigger: low(0.2) });
  assert.equal(b.early, -1, `recruit (retreats false) ended its hold early at tick ${b.early}`);
  const c = earlyEndRun({ ...RETREAT_SCENE, difficulty: 'officer', trigger: low(0.5) });
  assert.equal(c.early, -1, `officer at 50% hp ended its hold early at tick ${c.early}`);
});

test('C1.3 early end when an island lies within 60 + radius ahead of the ship centre (DD, officer), on the first frame (C1.4b); controls: island 95+ ahead and island behind do not end the hold', () => {
  const run = (x0, x1) => earlyEndRun({
    cls: 'DD', difficulty: 'officer', P: { x: 600, y: 450 }, RP: { x: 1000, y: 450 },
    trigger: (s, R, k) => {
      if (k === 0) {
        R.heading = 0;
        setIslands(s, [rectIsland(1000 + x0, 410, 1000 + x1, 490)]);
      }
    },
  });
  const ahead = run(35, 150);
  assert.ok(ahead.early >= 0, 'island 35-150 ahead (inside 60 + 11) did not end the hold');
  assert.equal(ahead.early - ahead.start.tick, 1, `island early end ${ahead.early - ahead.start.tick} frames after the island appeared; C1.4b: on the first frame (1)`);
  for (const r of ahead.recs) if (r.tick > ahead.early) assert.equal(r.rud, Math.sign(r.decRudder), `tick ${r.tick}: after the early end the cached decision must drive the rudder`);
  const far = run(95, 200);
  assert.equal(far.early, -1, `island 95-200 ahead (beyond 60 + 11) ended the hold at tick ${far.early}`);
  const behind = run(-150, -35);
  assert.equal(behind.early, -1, `island behind the ship ended the hold at tick ${behind.early}`);
});

test('C1.3 early end on an enemy torpedo expected within 3 s and <= radius + 20: the player launches on a frame where the holding red CA (acting later) decides; that frame keeps the hold and matches aiInput; the hold ends on the next frame (C1.4b). Controls: torpedoes away or 150 to the side', () => {
  const run = (P, launch) => earlyEndRun({
    cls: 'CA', difficulty: 'officer', playerClass: 'DD', P, RP: { x: 1000, y: 450 },
    trigger: () => {},
    input: (st, k, R) => {
      if (launch.done || !launch.on) return null;
      // Launch on a step where R's decision is fresh (R acts after the player in that step).
      if (st.tick + 1 - R.decisionTick >= 15) {
        launch.done = true;
        launch.tick = st.tick + 1;
        launch.n0 = st.torpedoes.length;
        return inp({ special: true });
      }
      return null;
    },
  });
  const L = { on: true, done: false };
  const a = run({ x: 700, y: 450, h: 0 }, L);
  assert.ok(L.done, 'precondition: the player never launched');
  const rl = a.recs.find((r) => r.tick === L.tick);
  assert.ok(rl, 'precondition: launch frame recorded');
  assert.equal(rl.hold, a.start.hold, `launch frame ${L.tick}: the hold changed (${a.start.hold} -> ${rl.hold}) because of torpedoes launched in the same frame`);
  assert.equal(rl.rud, 0, `launch frame ${L.tick}: rudder ${rl.rud}, hold override expected (aiInput preview ${JSON.stringify(rl.pre.preview)})`);
  assert.equal(Math.sign(rl.pre.preview.rudder), rl.rud, 'launch frame: aiInput rudder differs from the step');
  assert.equal(clampGear(rl.pre.gear + Math.sign(rl.pre.preview.gear)), rl.gear, 'launch frame: aiInput gear differs from the step');
  assert.equal(a.early, L.tick + 1, `torpedoes heading straight at the CA (300 away): early end at tick ${a.early}, launch at ${L.tick}; C1.4b: the next frame`);
  for (const r of a.recs) if (r.tick > a.early) assert.equal(r.rud, Math.sign(r.decRudder), `tick ${r.tick}: after the early end the cached decision must drive the rudder`);
  for (const r of a.recs) {
    assert.equal(Math.sign(r.pre.preview.rudder), r.rud, `tick ${r.tick}: aiInput rudder ${r.pre.preview.rudder} != step ${r.rud}`);
    assert.equal(clampGear(r.pre.gear + Math.sign(r.pre.preview.gear)), r.gear, `tick ${r.tick}: aiInput gear differs from the step`);
  }
  for (const [P, what] of [[{ x: 700, y: 450, h: Math.PI }, 'away'], [{ x: 700, y: 600, h: 0 }, '150 to the side']]) {
    const C = { on: true, done: false };
    const c = run(P, C);
    assert.ok(C.done, `control ${what}: never launched`);
    assert.equal(c.early, -1, `control ${what}: torpedoes that never come within radius + 20 ended the hold at tick ${c.early}`);
  }
});

// C plan v3.8 boundary checks of the early-end distances (2 conditions, 1 frame each, C1.4b):
//  - island: the DD (radius r from SHIP_SPECS) holds, heading 0, pinned; an island (80 high, 115 deep) is put with
//    its near edge 60 + r - 5 ahead of the centre -> the hold ends on the next frame; 60 + r + 5 ahead -> no end
//    within 60 frames. (The point and the segment reading of "within 60 + r ahead" agree for this island.)
//  - torpedo: an enemy (player) torpedo is written into state.torpedoes 300 west of the holding CA, heading east
//    (towards it, passing in 1.9 s < 3 s), with a side offset of r + 20 - 5 -> the hold ends on the next frame;
//    r + 20 + 7 -> no end within 60 frames.
test('C1.3 (v3.8) early-end distances: an island 60 + radius - 5 ahead ends the hold on the next frame, 60 + radius + 5 does not (DD); an enemy torpedo passing radius + 20 - 5 to the side ends it on the next frame, radius + 20 + 7 does not (CA)', () => {
  const rD = E.SHIP_SPECS.DD.radius;
  const isl = (edge) => earlyEndRun({
    cls: 'DD', difficulty: 'officer', P: { x: 600, y: 450 }, RP: { x: 1000, y: 450 }, maxAfter: 60,
    trigger: (s, R, k) => {
      if (k === 0) {
        R.heading = 0;
        setIslands(s, [rectIsland(1000 + edge, 410, 1000 + edge + 115, 490)]);
      }
    },
  });
  const inI = isl(60 + rD - 5);
  assert.equal(inI.early, inI.start.tick + 1, `island ${60 + rD - 5} ahead (inside 60 + ${rD}): early end at tick ${inI.early}, expected ${inI.start.tick + 1}`);
  const outI = isl(60 + rD + 5);
  assert.ok(outI.recs.length >= 30, 'precondition: the hold lasted at least 30 frames after the island appeared');
  assert.equal(outI.early, -1, `island ${60 + rD + 5} ahead (beyond 60 + ${rD}) ended the hold at tick ${outI.early}`);
  const rC = E.SHIP_SPECS.CA.radius;
  const torp = (off) => earlyEndRun({
    cls: 'CA', difficulty: 'officer', playerClass: 'DD', P: { x: 600, y: 450 }, RP: { x: 1000, y: 450 }, maxAfter: 60,
    trigger: (s, R, k) => {
      if (k === 0) s.torpedoes.push({ x: 700, y: 450 + off, sourceId: 0, heading: 0, speed: 160, remaining: 450, damage: 15 });
    },
  });
  const inT = torp(rC + 20 - 5);
  assert.equal(inT.early, inT.start.tick + 1, `torpedo passing ${rC + 15} to the side (<= ${rC} + 20): early end at tick ${inT.early}, expected ${inT.start.tick + 1}`);
  const outT = torp(rC + 20 + 7);
  assert.ok(outT.recs.length >= 30, 'precondition: the hold lasted at least 30 frames after the torpedo appeared');
  assert.equal(outT.early, -1, `torpedo passing ${rC + 27} to the side (> ${rC} + 20) ended the hold at tick ${outT.early}`);
});
