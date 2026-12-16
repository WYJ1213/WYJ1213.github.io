// C plan v3.1, C1.4: opening probe period (unit tests; the statistics over officer seeds 1-100 are in gt09).
// Probe lines: green x = 640, red x = 960. While now < probeUntil an AI ship whose course would cross its line
// within the look-ahead distance cruises along the line north or south (patrolDir), turning only in the
// boundary bands y <= 150 (moving up -> down) and y >= 750 (moving down -> up). The acceptance margin is 30
// beyond the line (green x <= 670, red x >= 930). Priority: islands > retreat > CV fall-back > probe line >
// normal course. The player is never restricted; firing and skills go on during the probe period. ASCII-only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { E, inp, ship, isolate, setIslands, pin, refill, findMatch, reds, greens, eventsOf } from './helpers/scenario.mjs';

const LIMIT = { green: 670, red: 930 };

function needProbe(s) {
  assert.ok(typeof s.probeUntil === 'number' && Number.isFinite(s.probeUntil) && s.probeUntil > 0, `ship ${s.id}: Ship.probeUntil must be a positive number (C1.4), got ${s.probeUntil}`);
  assert.ok(s.patrolDir === 1 || s.patrolDir === -1, `ship ${s.id}: Ship.patrolDir must be +1 or -1 (C1.4), got ${s.patrolDir}`);
}

// One AI ship of class cls (team `team`) alone with the player; the player is parked far away in a corner of
// the other half and is never seen (no target), so course() heads for the far side and would cross the line.
function lone(cls, team, difficulty = 'officer') {
  const side = team === 'red' ? reds : (s) => greens(s).filter((g) => !g.isPlayer);
  const { state: st } = findMatch({ playerClass: 'DD', difficulty }, (s) => side(s).some((r) => r.cls === cls), 1, 20000);
  const R = side(st).find((r) => r.cls === cls);
  const keep = [0, R.id];
  // Green AI ships need an enemy alive for the match to go on: keep one red ship parked far away too.
  let F = null;
  if (team === 'green') {
    F = reds(st)[0];
    keep.push(F.id);
  }
  isolate(st, keep);
  setIslands(st, []);
  return { st, p: ship(st, 0), R, F };
}

// Drives the lone ship from (x0, y0), heading h0, gear 2 at half speed, for `seconds`; returns per-frame records.
function cruise({ cls, team, x0, y0, h0, seconds, playerAt, keepVisible = false }) {
  const { st, p, R, F } = lone(cls, team);
  needProbe(R);
  R.x = x0;
  R.y = y0;
  R.heading = h0;
  R.gear = 2;
  R.speed = 0.5 * E.SHIP_SPECS[cls].maxSpeed;
  // The ship is moved away from its spawn row, so patrolDir is set to the value the C1.4 rule gives for y0.
  R.patrolDir = y0 < 450 ? -1 : 1;
  const recs = [];
  for (let f = 0; f < Math.round(seconds / E.DT) && !st.result; f++) {
    pin(p, playerAt.x, playerAt.y, 0);
    refill(p);
    if (keepVisible) p.revealedUntil = 1e9;
    if (F) pin(F, 1560, 40);
    refill(R);
    const yPre = R.y;
    const dirPre = R.patrolDir;
    E.step(st, null);
    recs.push({ tick: st.tick, now: st.tick * E.DT, x: R.x, y: R.y, yPre, dirPre, dir: R.patrolDir, heading: R.heading, fired: eventsOf(st, 'fire').some((e) => e.sourceId === R.id) });
  }
  return { recs, R, st };
}

const CASES = [
  // [class, team, x0, h0]: 40 inside the own line, heading straight at it, the far side as the course goal.
  ['DD', 'red', 1000, Math.PI], ['CA', 'red', 1000, Math.PI], ['BB', 'red', 1000, Math.PI], ['SS', 'red', 1000, Math.PI],
  ['DD', 'green', 600, 0], ['CA', 'green', 600, 0], ['BB', 'green', 600, 0],
];

for (const [cls, team, x0, h0] of CASES) {
  for (const y0 of [300, 600]) {
    test(`C1.4 ${team} ${cls} starting 40 inside its probe line at y ${y0}, heading for it: stays within 30 of the line and cruises along it (north first when y < 450) until probeUntil or the first boundary band; crosses after the probe period`, () => {
      const playerAt = team === 'red' ? { x: 60, y: 860 } : { x: 1540, y: 860 };
      const { recs, R } = cruise({ cls, team, x0, y0, h0, seconds: R_SECONDS(cls), playerAt });
      const probe = R.probeUntil;
      // Window: probe period up to the first frame in a boundary band (a U-turn there is not covered by the
      // course look-ahead rule; the gt09 statistics cover the whole period).
      const band = recs.findIndex((r) => r.y <= 150 || r.y >= 750);
      const win = recs.filter((r, i) => r.now < probe && (band < 0 || i < band));
      assert.ok(win.length > 100, `precondition: only ${win.length} probe frames before a boundary band`);
      const over = win.find((r) => (team === 'green' ? r.x > LIMIT.green : r.x < LIMIT.red));
      assert.equal(over, undefined, over && `tick ${over.tick} (now ${over.now.toFixed(2)} < probeUntil ${probe.toFixed(2)}): x ${over.x.toFixed(1)} beyond the line + 30`);
      // Along the line: the ship gets at least 100 north or south of its start inside the window.
      const far = Math.max(...win.map((r) => Math.abs(r.y - y0)));
      assert.ok(far >= 100, `in the probe window the ship got only ${far.toFixed(1)} north or south of its start (cruising along the line expected)`);
      // The north-south leg follows the initial patrolDir (-1 north for y < 450, +1 south otherwise): the first time
      // the ship is 100 north or south of its start it is on the patrolDir side. (v24.2: was the first 20. Since
      // v3.4 the turn toward patrolDir takes the side away from the line direction, so a ship whose heading has
      // drifted a little to the other side of the line direction before the look-ahead reaches the line first
      // swings up to about two turning radii (<= ~90 here) the other way.)
      const want = y0 < 450 ? -1 : 1;
      const firstLeg = win.find((r) => Math.abs(r.y - y0) >= 100);
      assert.ok(firstLeg && Math.sign(firstLeg.y - y0) === want, `first 100 of north-south motion went ${firstLeg && firstLeg.y < y0 ? 'north' : 'south'}, patrolDir started at ${want}`);
      const after = recs.filter((r) => r.now >= probe);
      assert.ok(after.some((r) => (team === 'green' ? r.x > LIMIT.green : r.x < LIMIT.red)), `after probeUntil ${probe.toFixed(2)} the ship never crossed (last x ${recs[recs.length - 1].x.toFixed(1)})`);
    });
  }
}

function R_SECONDS(cls) {
  // probe period (<= 12 s for DD, <= 20 s otherwise) plus time to reach and cross the line afterwards
  return cls === 'DD' ? 26 : cls === 'BB' || cls === 'SS' ? 44 : 38;
}

test('C1.4 patrolDir changes only by the band rule: -1 -> +1 only when y <= 150, +1 -> -1 only when y >= 750 (y before the step); spawn rows 150 / 750 included; no flip-flop in a band', () => {
  let flips = 0;
  for (const [y0, dir0] of [[140, -1], [140, 1], [150, -1], [760, 1], [760, -1], [750, 1], [300, -1], [600, 1]]) {
    for (const cls of ['DD', 'BB']) {
      const { st, p, R } = lone(cls, 'red');
      needProbe(R);
      R.x = 985;
      R.y = y0;
      R.heading = Math.PI;
      R.gear = 2;
      R.speed = 0.5 * E.SHIP_SPECS[cls].maxSpeed;
      R.patrolDir = dir0;
      let prev = dir0;
      let caseFlips = 0;
      let bandChanges = 0;
      let inBandSince = null;
      for (let f = 0; f < 60 * 8 && !st.result && st.tick * E.DT < R.probeUntil; f++) {
        pin(p, 60, 860, 0);
        refill(p);
        refill(R);
        const yPre = R.y;
        E.step(st, null);
        const d = R.patrolDir;
        assert.ok(d === 1 || d === -1, `patrolDir ${d}`);
        if (d !== prev) {
          flips++;
          caseFlips++;
          // y of the decision: before the step (one frame of motion, <= 1.5, allowed either way).
          const ok = (prev === -1 && d === 1 && Math.min(yPre, R.y) <= 150) || (prev === 1 && d === -1 && Math.max(yPre, R.y) >= 750);
          assert.ok(ok, `${cls} start y ${y0} dir ${dir0}: tick ${st.tick} patrolDir ${prev} -> ${d} at y ${yPre.toFixed(2)} (allowed: -1 -> +1 at y <= 150, +1 -> -1 at y >= 750)`);
          // No flip-flop: once turned in a band it must not turn back while still in that band.
          if (inBandSince !== null) bandChanges++;
          inBandSince = yPre;
        }
        if (inBandSince !== null && yPre > 150 && yPre < 750) inBandSince = null;
        prev = d;
      }
      assert.ok(bandChanges === 0, `${cls} start y ${y0} dir ${dir0}: patrolDir turned back inside the same band`);
      if ((y0 <= 150 && dir0 === -1) || (y0 >= 750 && dir0 === 1)) assert.ok(caseFlips >= 1, `${cls} start y ${y0} moving ${dir0 < 0 ? 'up' : 'down'} in the band: patrolDir never turned`);
    }
  }
  assert.ok(flips >= 4, `only ${flips} patrolDir changes observed`);
});

test('C1.4 a ship in a boundary band already patrolling away from the edge keeps its direction over several decisions (y 100 moving down, y 800 moving up)', () => {
  for (const [y0, dir0] of [[100, 1], [800, -1]]) {
    const { st, p, R } = lone('BB', 'red');
    needProbe(R);
    R.x = 975;
    R.y = y0;
    R.heading = dir0 > 0 ? Math.PI / 2 : -Math.PI / 2;
    R.gear = 1;
    R.speed = 0;
    R.patrolDir = dir0;
    const dirs = [];
    for (let f = 0; f < 90; f++) {
      pin(p, 60, 860, 0);
      refill(p);
      refill(R);
      E.step(st, null);
      dirs.push(R.patrolDir);
    }
    assert.ok(R.y <= 150 || R.y >= 750, `precondition: still in the band after 90 frames (y ${R.y.toFixed(1)})`);
    assert.deepEqual([...new Set(dirs)], [dir0], `y ${y0}: patrolDir changed while patrolling away from the edge`);
  }
});

test('C1.4 priority: retreat beats the probe line (officer red CA at 20% hp, teammate centroid west of the line, may cross during the probe period); at full hp the same ship stays behind the line', () => {
  const pred = (s) => reds(s).some((r) => r.cls === 'CA') && reds(s).some((r) => r.cls !== 'CA' && r.cls !== 'CV');
  const results = {};
  for (const frac of [0.2, 1]) {
    const { state: st } = findMatch({ playerClass: 'DD', difficulty: 'officer' }, pred);
    const R = reds(st).find((r) => r.cls === 'CA');
    const M = reds(st).find((r) => r.cls !== 'CA' && r.cls !== 'CV');
    isolate(st, [0, R.id, M.id]);
    setIslands(st, []);
    const p = ship(st, 0);
    needProbe(R);
    R.x = 1000;
    R.y = 450;
    R.heading = Math.PI;
    let crossed = false;
    // 10 s: shorter than any CA probe period and too short for a U-turn at a boundary band.
    for (let f = 0; f < 60 * 10 && st.tick * E.DT < R.probeUntil; f++) {
      pin(p, 60, 860, 0);
      refill(p);
      pin(M, 600, 450);
      refill(M);
      refill(R, Math.max(1, Math.floor(E.SHIP_SPECS.CA.maxHp * frac)));
      E.step(st, null);
      if (R.x < LIMIT.red) crossed = true;
    }
    results[frac] = crossed;
  }
  assert.equal(results[0.2], true, 'retreating CA (20% hp, teammate at x 600) was held behind the probe line');
  assert.equal(results[1], false, 'CA at full hp crossed the probe line during the probe period');
});

test('C1.4 firing and skills go on during the probe period: a red DD and a red CA at the line fire (and the CA pulses its radar) at a revealed enemy across it before probeUntil', () => {
  for (const cls of ['DD', 'CA']) {
    const { st, p, R } = lone(cls, 'red');
    needProbe(R);
    R.x = 980;
    R.y = 450;
    R.heading = Math.PI;
    let fires = 0;
    let radar = 0;
    for (let f = 0; f < 60 * 8 && st.tick * E.DT < R.probeUntil; f++) {
      pin(p, 640, 450, 0);
      p.revealedUntil = 1e9;
      refill(p);
      refill(R);
      E.step(st, null);
      fires += eventsOf(st, 'fire').filter((e) => e.sourceId === R.id).length;
      radar += eventsOf(st, 'radar').filter((e) => e.sourceId === R.id).length;
    }
    assert.ok(fires >= 2, `${cls}: only ${fires} volleys during the probe period`);
    if (cls === 'CA') assert.ok(radar >= 1, 'CA: no radar pulse during the probe period');
  }
});

test('C1.4 the player is never restricted: a player DD at full speed crosses its probe line within the first 8 s', () => {
  const st = E.createMatch({ seed: 1, playerClass: 'DD', difficulty: 'officer' });
  const p = ship(st, 0);
  isolate(st, [0, 7]);
  setIslands(st, []);
  p.x = 560;
  p.y = 450;
  p.heading = 0;
  let crossedAt = -1;
  for (let f = 0; f < 60 * 8 && crossedAt < 0; f++) {
    pin(ship(st, 7), 1560, 860);
    E.step(st, inp({ gear: f < 2 ? 1 : 0 }));
    if (p.x > LIMIT.green) crossedAt = st.tick;
  }
  assert.ok(crossedAt > 0, `player DD never passed x ${LIMIT.green} (x ${p.x.toFixed(1)})`);
});

// ---------------- v3.4 additions ----------------

const LINE = { green: 640, red: 960 };
const beyondLine = (s) => (s.team === 'green' ? s.x > LINE.green : s.x < LINE.red);
const DEGR = Math.PI / 180;
const wrapA = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

// C plan v3.5 (C1.4 "ships already past the line"; v3.4 released any ship past the line, v3.5 only ships MORE than 30 past it):
// an AI ship whose centre is more than 30 past its own probe line (green x > 670, red x < 930) is not restricted on
// that frame and follows its normal course. Twin runs from the same state: in
// run A the ship keeps its probeUntil (now < probeUntil all along), in run B probeUntil is set to 0 (no probe
// period). Every frame both runs must give the same position, heading, speed and gear of every ship, and in run
// A the ship stays past the line (it is not pulled back). The normal course without a seen enemy heads for the
// far side, so a probe rule applied to this ship would turn it north or south and the twins would differ.
// Starts: 140 and 40 past the line (both beyond the 30 margin), heading for the far side.
test('C1.4 (v3.5) an AI ship more than 30 past its own probe line before probeUntil follows its normal course: same motion as with probeUntil = 0, never pulled back (DD, CA, BB; both teams; 140 and 40 past the line)', () => {
  let compared = 0;
  for (const team of ['red', 'green']) {
    for (const cls of ['DD', 'CA', 'BB']) {
      for (const past of [140, 40]) {
        const { st, R, F } = lone(cls, team);
        needProbe(R);
        R.x = team === 'red' ? LINE.red - past : LINE.green + past;
        R.y = 300;
        R.heading = team === 'red' ? Math.PI : 0;
        R.gear = 2;
        R.speed = 0.5 * E.SHIP_SPECS[cls].maxSpeed;
        const twin = structuredClone(st);
        const R2 = twin.ships[R.id];
        R2.probeUntil = 0;
        const playerAt = team === 'red' ? { x: 60, y: 860 } : { x: 1540, y: 860 };
        const run = (s, id) => {
          const q = s.ships[id];
          pin(s.ships[0], playerAt.x, playerAt.y, 0);
          refill(s.ships[0]);
          if (F) pin(s.ships[F.id], 1560, 40);
          refill(q);
          E.step(s, null);
        };
        const tag = `${team} ${cls} ${past} past the line`;
        for (let f = 0; f < 180; f++) {
          run(st, R.id);
          run(twin, R.id);
          assert.ok(st.tick * E.DT < R.probeUntil, `${tag}: precondition: still in the probe period`);
          for (let i = 0; i < st.ships.length; i++) {
            const a = st.ships[i];
            const b = twin.ships[i];
            const pa = [a.alive, a.x, a.y, a.heading, a.speed, a.gear];
            const pb = [b.alive, b.x, b.y, b.heading, b.speed, b.gear];
            assert.deepEqual(pa, pb, `${tag}: tick ${st.tick} ship ${i} differs from the run without a probe period`);
          }
          assert.ok(team === 'red' ? R.x < LIMIT.red : R.x > LIMIT.green, `${tag}: tick ${st.tick}: the ship came back to within 30 of its line (x ${R.x.toFixed(1)})`);
          compared++;
        }
      }
    }
  }
  assert.equal(compared, 2 * 3 * 2 * 180);
});

// C plan v3.4 (C1.4 "turn direction"; unchanged in v3.5): when the ship turns toward the patrolDir heading it takes the side that does not
// sweep through the "toward the line" heading (red: west, pi; green: east, 0), even when that is the longer way.
// Scene: the ship 40 inside its line at full speed, no enemy seen, so the normal course heads straight for the far
// side and the look-ahead (>= 100 at full speed) reaches past the line from the first decision on. Its heading is
// 37 deg off the line direction on the side where the shorter turn toward patrolDir x pi/2 would sweep through
// the line direction (red: 143 deg with patrolDir -1, -143 deg with +1; green: 37 deg with -1, -37 deg with +1).
// For 45 frames (three decisions) the angle between heading and line direction must never drop below 37 deg
// (0.5 deg tolerance) and must grow by at least 10 deg. Only the start of the turn is checked: later the ship
// slows down and the look-ahead shrinks, which this test does not pin down.
test('C1.4 (v3.4) turning toward patrolDir takes the side away from the line direction, not the shorter side through it (DD, CA, BB; both teams; both patrolDir)', () => {
  for (const team of ['red', 'green']) {
    const lineDir = team === 'red' ? Math.PI : 0;
    const starts = team === 'red' ? [[143, -1], [-143, 1]] : [[37, -1], [-37, 1]];
    for (const cls of ['DD', 'CA', 'BB']) {
      for (const [hDeg, dir] of starts) {
        const { st, p, R, F } = lone(cls, team);
        needProbe(R);
        R.x = team === 'red' ? LINE.red + 40 : LINE.green - 40;
        R.y = 450;
        R.heading = hDeg * DEGR;
        R.gear = 3;
        R.speed = E.SHIP_SPECS[cls].maxSpeed;
        R.patrolDir = dir;
        const tag = `${team} ${cls} heading ${hDeg} deg, patrolDir ${dir}`;
        const off0 = Math.abs(wrapA(R.heading - lineDir));
        let off = off0;
        for (let f = 0; f < 45; f++) {
          pin(p, team === 'red' ? 60 : 1540, 860, 0);
          refill(p);
          if (F) pin(F, 1560, 40);
          refill(R);
          E.step(st, null);
          assert.ok(st.tick * E.DT < R.probeUntil, `${tag}: precondition: still in the probe period`);
          assert.ok(!beyondLine(R), `${tag}: precondition: tick ${st.tick} the ship is past its line (x ${R.x.toFixed(1)})`);
          assert.equal(R.patrolDir, dir, `${tag}: precondition: patrolDir changed away from the band`);
          off = Math.abs(wrapA(R.heading - lineDir));
          assert.ok(off >= off0 - 0.5 * DEGR, `${tag}: tick ${st.tick}: heading ${(R.heading / DEGR).toFixed(1)} deg turned toward the line direction (${(off / DEGR).toFixed(1)} deg off it, started ${(off0 / DEGR).toFixed(1)})`);
        }
        assert.ok(off >= off0 + 10 * DEGR, `${tag}: after 45 frames the heading is only ${(off / DEGR).toFixed(1)} deg off the line direction (started ${(off0 / DEGR).toFixed(1)}); the ship did not turn away from it`);
      }
    }
  }
});

// C plan v3.5 (C1.4 "ships already past the line"): a ship 30 or less past its own line is still restricted before probeUntil
// and is not let through. Starts 5, 15 and 25 past the line (DD, CA, BB; both teams), half speed, no enemy seen,
// so the normal course heads for the far side (straight across the line):
//  - cruising along the line, heading north with patrolDir -1 and south with patrolDir +1 (y 450);
//  - only at 5 past: heading 30 deg off north / south toward the far side (the turn back to north / south moves
//    the ship at most ~10 further out at these speeds; 25 past would not leave room for it).
// For 3 s (all inside the probe period, away from the boundary bands) the ship must stay within 30 of its line
// (red x >= 930, green x <= 670) on every frame; a ship released at once (the v3.4 rule) turns for the far side
// and is 30 past the line well within 3 s.
test('C1.4 (v3.5) an AI ship 5-25 past its own probe line before probeUntil is still restricted: it stays within 30 of the line for 3 s instead of running on (DD, CA, BB; both teams)', () => {
  let cases = 0;
  for (const team of ['red', 'green']) {
    const far = team === 'red' ? -1 : 1; // x direction of the far side
    for (const cls of ['DD', 'CA', 'BB']) {
      const starts = [];
      for (const past of [5, 15, 25]) for (const dir of [-1, 1]) starts.push([past, dir, dir * Math.PI / 2]);
      for (const dir of [-1, 1]) starts.push([5, dir, Math.atan2(dir, far * Math.tan(30 * DEGR))]);
      for (const [past, dir, h0] of starts) {
        const { st, p, R, F } = lone(cls, team);
        needProbe(R);
        R.x = team === 'red' ? LINE.red - past : LINE.green + past;
        R.y = 450;
        R.heading = h0;
        R.gear = 2;
        R.speed = 0.5 * E.SHIP_SPECS[cls].maxSpeed;
        R.patrolDir = dir;
        const tag = `${team} ${cls} ${past} past the line, heading ${(h0 / DEGR).toFixed(0)} deg, patrolDir ${dir}`;
        for (let f = 0; f < 180; f++) {
          pin(p, team === 'red' ? 60 : 1540, 860, 0);
          refill(p);
          if (F) pin(F, 1560, 40);
          refill(R);
          E.step(st, null);
          assert.ok(st.tick * E.DT < R.probeUntil, `${tag}: precondition: still in the probe period`);
          assert.ok(R.y > 150 && R.y < 750, `${tag}: precondition: tick ${st.tick} reached a boundary band (y ${R.y.toFixed(1)})`);
          const out = team === 'red' ? R.x < LIMIT.red : R.x > LIMIT.green;
          assert.ok(!out, `${tag}: tick ${st.tick}: x ${R.x.toFixed(1)} more than 30 past the line (let through)`);
        }
        cases++;
      }
    }
  }
  assert.equal(cases, 2 * 3 * 8);
});

// C plan v3.7 (C1.4 "island avoidance in the probe period"): in the probe period an AI ship that is not released (not more than 30 past its
// line), not retreating and not a CV takes, of the two island tangents, the one toward its own side (the smaller
// dir x cos(angle), dir = +1 green, -1 red), not the one picked by its current heading.
// Scene (no enemy seen, full hp, probe period, no other island): the ship 80 or 100 inside its line at half
// speed; its normal course is straight at the far side (red 180 deg, green 0 deg), and the look-ahead does not
// reach the line from there. A regular octagon island (vertex radius 40) is put with its centre 122.4 from the
// ship, bearing -100 deg for red (-80 deg for green), so the gap is 82.4 and the tangent half-angle of the existing
// avoidance geometry is acos((82.4 - 65) / 100) = 80 deg: the tangents are -20 deg (own side) and 180 deg (enemy
// side) for red, -160 deg (own side) and 0 deg (enemy side) for green. The heading is -130 deg for red (-50 deg for
// green), 30 deg off the island bearing on the enemy-tangent side, so a choice by current heading takes the enemy
// tangent (red: turn toward 180, cos(heading) falls), the v3.7 choice the own tangent (red: turn toward -20,
// cos(heading) rises). Assertion: the first frame the heading changes (the first decision, within 15 frames) and
// the next 10 frames all turn toward the own side: cos(heading) rises for red and falls for green every frame.
test('C1.4 (v3.7) island avoidance in the probe period takes the tangent toward the own side, not the one picked by the current heading (DD, CA, BB; both teams; 80 and 100 inside the line)', () => {
  let checked = 0;
  for (const team of ['red', 'green']) {
    const own = team === 'red' ? 1 : -1; // sign of the change of cos(heading) that turns toward the own side
    for (const cls of ['DD', 'CA', 'BB']) {
      for (const inside of [80, 100]) {
        const { st, p, R, F } = lone(cls, team);
        needProbe(R);
        R.x = team === 'red' ? LINE.red + inside : LINE.green - inside;
        R.y = 450;
        const flip = (deg) => (team === 'red' ? deg : 180 - deg) * DEGR;
        R.heading = wrapA(flip(-130));
        R.gear = 2;
        R.speed = 0.5 * E.SHIP_SPECS[cls].maxSpeed;
        const tb = wrapA(flip(-100));
        const cx = R.x + 122.4 * Math.cos(tb);
        const cy = R.y + 122.4 * Math.sin(tb);
        const pts = [];
        for (let k = 0; k < 8; k++) pts.push({ x: cx + 40 * Math.cos((k * Math.PI) / 4), y: cy + 40 * Math.sin((k * Math.PI) / 4) });
        st.islands = [{ points: pts }];
        const tag = `${team} ${cls} ${inside} inside the line`;
        let first = -1;
        const dc = [];
        for (let f = 0; f < 15 + 11 && dc.length < 11; f++) {
          pin(p, team === 'red' ? 60 : 1540, 860, 0);
          refill(p);
          if (F) pin(F, 1560, 40);
          const h0 = R.heading;
          E.step(st, null);
          assert.ok(st.tick * E.DT < R.probeUntil, `${tag}: precondition: still in the probe period`);
          assert.equal(R.hp, E.SHIP_SPECS[cls].maxHp, `${tag}: precondition: full hp`);
          if (first < 0 && Math.abs(wrapA(R.heading - h0)) > 1e-9) first = f;
          if (first >= 0) dc.push(Math.cos(R.heading) - Math.cos(h0));
        }
        assert.ok(first >= 0 && first < 15, `${tag}: the heading never changed in the first 15 frames`);
        assert.equal(dc.length, 11, `${tag}: precondition: 11 frames observed from the first turn`);
        const bad = dc.findIndex((d) => !(own * d > 0));
        assert.equal(bad, -1, `${tag}: frame ${bad} after the first turn: cos(heading) changed by ${dc[bad] && dc[bad].toFixed(5)}; the ship turns toward the enemy-side tangent (own side needs ${own > 0 ? 'rising' : 'falling'} cos)`);
        checked++;
      }
    }
  }
  assert.equal(checked, 2 * 3 * 2);
});

// ---------------- v3.8 (review fixes) ----------------

const ownSign = (team) => (team === 'red' ? 1 : -1); // sign of d cos(heading) for a turn toward the own side
// Turning with rudder r at heading h changes cos(h) by about -sin(h) * r * turnRate * DT.
const turnsOwn = (team, h, r) => ownSign(team) * -Math.sin(h) * r > 0;
const lineDirOf = (team) => (team === 'red' ? Math.PI : 0); // heading straight at the line from the own side
const lookAhead = (cls, v) => {
  const sp = E.SHIP_SPECS[cls];
  const u = Math.max(0, v);
  return (u * u) / (2 * sp.accel) + u / sp.turnRate + u * 15 * E.DT;
};

// Runs the lone ship and calls back on every frame whose AI decision was made in that step (decisionTick ===
// tick); `pre` is the ship before the step (the decision sees that x, speed and heading). Stops when cb returns true.
function decisions(st, p, R, F, team, frames, cb, playerAt = null) {
  for (let f = 0; f < frames; f++) {
    const pa = playerAt ? playerAt(R) : { x: team === 'red' ? 60 : 1540, y: 860 };
    pin(p, pa.x, pa.y, 0);
    refill(p);
    if (F) pin(F, 1560, 40);
    refill(R);
    const pre = { x: R.x, y: R.y, speed: R.speed, heading: R.heading };
    E.step(st, null);
    assert.ok(st.tick * E.DT < R.probeUntil, 'precondition: still in the probe period');
    if (R.decisionTick === st.tick && cb(pre, R.decision)) return;
  }
}

// C plan v3.8 item 1: the look-ahead is v^2 / (2 accel) + v / turnRate + v x 15 DT (v = max(0, speed) when the
// decision is made). The ship (DD, CA, BB, SS; both teams) heads straight at its line at y 450 with no enemy seen,
// so the normal course is exactly that heading (rudder 0) and only the probe rule can turn it (to north or south).
// (Green: the player is pinned 300 behind the ship on y 450, so the existing "head for a player more than 350
// away" rule stays off and the normal course is the far side, due east.)
// 24 start points 200-223 inside the line spread the decision frames over the threshold. At every decision frame
// until the first turn: distance to the line < look-ahead - 1 -> the decision turns (cruise), > look-ahead + 1
// -> rudder 0. Non-vacuity: per class and team at least one decision within 4.5 below and one within 4.5 above
// the threshold; the shorter look-aheads (half turn 0.785 v / turnRate: 4.8-12 less here; no v x 15 DT term:
// 5.6-22.5 less) put a turn-free decision into the band below.
test('C1.4 (v3.8) look-ahead = v^2/(2 accel) + v/turnRate + v x 15 DT: a ship heading straight at its line turns to cruise at the first decision whose distance is below it, never above it (DD, CA, BB, SS; both teams)', () => {
  for (const team of ['red', 'green']) {
    for (const cls of ['DD', 'CA', 'BB', 'SS']) {
      let below = 0;
      let above = 0;
      for (let j = 0; j < 24; j++) {
        const { st, p, R, F } = lone(cls, team);
        needProbe(R);
        R.x = team === 'red' ? LINE.red + 200 + j : LINE.green - 200 - j;
        R.y = 450;
        R.heading = lineDirOf(team);
        R.gear = 2;
        R.speed = 0.5 * E.SHIP_SPECS[cls].maxSpeed;
        let turned = false;
        decisions(st, p, R, F, team, 60 * 8, (pre, dec) => {
          const d = Math.abs(pre.x - LINE[team]);
          const A = lookAhead(cls, pre.speed);
          const tag = `${team} ${cls} start ${200 + j} inside: decision at distance ${d.toFixed(2)}, speed ${pre.speed.toFixed(2)}, look-ahead ${A.toFixed(2)}`;
          assert.ok(Math.abs(wrapA(pre.heading - lineDirOf(team))) < 1e-9, `${tag}: precondition: still heading straight at the line`);
          if (d < A - 1) {
            assert.notEqual(dec.rudder, 0, `${tag}: inside the look-ahead but the decision does not turn to cruise`);
            if (d > A - 4.5) below++;
            turned = true;
            return true;
          }
          if (d > A + 1) {
            assert.equal(dec.rudder, 0, `${tag}: beyond the look-ahead but the decision turns (rudder ${dec.rudder})`);
            if (d < A + 4.5) above++;
          }
          if (dec.rudder !== 0) {
            turned = true;
            return true;
          }
          return false;
        }, team === 'green' ? (q) => ({ x: q.x - 300, y: 450 }) : null);
        assert.ok(turned, `${team} ${cls} start ${200 + j}: never turned to cruise within 8 s`);
      }
      assert.ok(below >= 1 && above >= 1, `${team} ${cls}: decisions near the threshold: ${below} just below, ${above} just above (need 1 each)`);
    }
  }
});

// C plan v3.6 / v3.8 item 2: pull-back band. While cruising, a ship less than 15 inside its line (or up to 30 past
// it) steers patrolDir x 90 deg tilted 20 deg toward its own side (red: -70 / 70 deg, green: -110 / 110 deg); 15 or
// more inside there is no tilt. The ship sits at y 450 with no enemy seen (normal course straight across the line,
// so it cruises); checked at its first decision:
//  (a) 7 inside, heading exactly north / south -> it turns toward the own side;
//  (b) 7 inside, heading already at the tilted course -> rudder 0 (BB: steering dead band 5 deg pins the tilt
//      to 15-25 deg; CA 7.9 deg; DD 11.5 deg);
//  (c) 20 inside, heading exactly north / south -> rudder 0;
//  (d) 20 inside, heading at the tilted course -> it turns back toward north / south (not toward the own side).
//  (e) CA and BB from (a): while the decision distance is below 14 no decision turns away from the own side; the
//      first decision beyond 16 turns back toward north / south (the tilt is dropped).
test('C1.4 (v3.8) pull-back band: cruising less than 15 inside the line the course is tilted 20 deg toward the own side; 20 inside it is not; the tilt is dropped once the ship is beyond 15 (DD, CA, BB; both teams; both patrolDir)', () => {
  const first = (cls, team, inside, hDeg, dir) => {
    const { st, p, R, F } = lone(cls, team);
    needProbe(R);
    R.x = team === 'red' ? LINE.red + inside : LINE.green - inside;
    R.y = 450;
    R.heading = wrapA(hDeg * DEGR);
    R.gear = 2;
    R.speed = 0.5 * E.SHIP_SPECS[cls].maxSpeed;
    R.patrolDir = dir;
    let out = null;
    decisions(st, p, R, F, team, 15, (pre, dec) => {
      out = { d: Math.abs(pre.x - LINE[team]), h: pre.heading, r: dec.rudder };
      return true;
    });
    assert.ok(out, `${team} ${cls}: no decision within 15 frames`);
    return out;
  };
  for (const team of ['red', 'green']) {
    for (const cls of ['DD', 'CA', 'BB']) {
      for (const dir of [-1, 1]) {
        const ns = dir * 90;
        const tilt = team === 'red' ? dir * 70 : dir * 110;
        const tag = `${team} ${cls} patrolDir ${dir}`;
        const a = first(cls, team, 7, ns, dir);
        assert.ok(a.d > 4 && a.d < 13, `${tag} (a): precondition: decision ${a.d.toFixed(2)} inside`);
        assert.ok(a.r !== 0 && turnsOwn(team, a.h, a.r), `${tag} (a): 7 inside heading ${ns} deg: rudder ${a.r} does not turn toward the own side`);
        const b = first(cls, team, 7, tilt, dir);
        assert.ok(b.d > 4 && b.d < 13, `${tag} (b): precondition: decision ${b.d.toFixed(2)} inside`);
        assert.equal(b.r, 0, `${tag} (b): 7 inside heading ${tilt} deg (the tilted course): rudder ${b.r}`);
        const c = first(cls, team, 20, ns, dir);
        assert.ok(c.d > 17 && c.d < 30, `${tag} (c): precondition: decision ${c.d.toFixed(2)} inside`);
        assert.equal(c.r, 0, `${tag} (c): 20 inside heading ${ns} deg: rudder ${c.r} (no tilt expected)`);
        const d = first(cls, team, 20, tilt, dir);
        assert.ok(d.d > 17 && d.d < 30, `${tag} (d): precondition: decision ${d.d.toFixed(2)} inside`);
        assert.ok(d.r !== 0 && !turnsOwn(team, d.h, d.r), `${tag} (d): 20 inside heading ${tilt} deg: rudder ${d.r} does not turn back toward ${ns} deg`);
      }
    }
    for (const cls of ['CA', 'BB']) {
      for (const dir of [-1, 1]) {
        const tag = `${team} ${cls} patrolDir ${dir} (e)`;
        const { st, p, R, F } = lone(cls, team);
        needProbe(R);
        R.x = team === 'red' ? LINE.red + 7 : LINE.green - 7;
        R.y = 450;
        R.heading = dir * Math.PI / 2;
        R.gear = 2;
        R.speed = 0.5 * E.SHIP_SPECS[cls].maxSpeed;
        R.patrolDir = dir;
        let dropped = false;
        decisions(st, p, R, F, team, 60 * 4, (pre, dec) => {
          const dd = Math.abs(pre.x - LINE[team]);
          assert.ok(pre.y > 150 && pre.y < 750, `${tag}: precondition: reached a boundary band`);
          if (dd < 14) assert.ok(dec.rudder === 0 || turnsOwn(team, pre.heading, dec.rudder), `${tag}: ${dd.toFixed(2)} inside: a decision turns away from the own side`);
          if (dd > 16) {
            assert.ok(dec.rudder !== 0 && !turnsOwn(team, pre.heading, dec.rudder), `${tag}: first decision beyond 15 (${dd.toFixed(2)} inside, heading ${(pre.heading / DEGR).toFixed(1)} deg): rudder ${dec.rudder}, the tilt must be dropped`);
            dropped = true;
            return true;
          }
          return false;
        });
        assert.ok(dropped, `${tag}: never got beyond 15 inside within 4 s`);
      }
    }
  }
});

// C plan v3.8 (C1.4b): the CV is never restricted by the probe line, island rule included. Twin runs as above
// (probeUntil kept vs set to 0) must be identical frame by frame:
//  (1) the CV at y 450, 40 inside its line, heading across it, with a teammate pinned 660 beyond the line, so its
//      own course (behind the teammates' centroid) leads across the line; in run A it ends more than 30 past it.
//  (2) the v3.7 island scene (island tangent half-angle 80 deg, heading on the enemy-tangent side) with the CV
//      alone, 80 inside its line.
function cvScene(team, withMate) {
  const own = team === 'red' ? reds : (s) => greens(s).filter((g) => !g.isPlayer);
  const pred = (s) => own(s).some((r) => r.cls === 'CV') && (!withMate || own(s).some((r) => r.cls !== 'CV'));
  const { state: st } = findMatch({ playerClass: 'DD', difficulty: 'officer' }, pred, 1, 20000);
  const C = own(st).find((r) => r.cls === 'CV');
  const M = withMate ? own(st).find((r) => r.cls !== 'CV') : null;
  const keep = [0, C.id];
  if (M) keep.push(M.id);
  let F = null;
  if (team === 'green') {
    F = reds(st)[0];
    keep.push(F.id);
  }
  isolate(st, keep);
  setIslands(st, []);
  return { st, C, M, F };
}

test('C1.4 (v3.8) the CV is not restricted by the probe line, island rule included: same motion with probeUntil kept as with probeUntil = 0 (course across the line; island scene); both teams', () => {
  for (const team of ['red', 'green']) {
    for (const scene of ['across', 'island']) {
      const { st, C, M, F } = cvScene(team, scene === 'across');
      needProbe(C);
      const dirx = team === 'red' ? -1 : 1; // toward the enemy
      C.y = 450;
      C.gear = 2;
      C.speed = 0.5 * E.SHIP_SPECS.CV.maxSpeed;
      let mateAt = null;
      if (scene === 'across') {
        C.x = LINE[team] - dirx * 40;
        C.heading = lineDirOf(team);
        mateAt = { x: LINE[team] + dirx * 660, y: 450 };
      } else {
        C.x = LINE[team] - dirx * 80;
        const flip = (deg) => (team === 'red' ? deg : 180 - deg) * DEGR;
        C.heading = wrapA(flip(-130));
        const tb = wrapA(flip(-100));
        const cx = C.x + 122.4 * Math.cos(tb);
        const cy = C.y + 122.4 * Math.sin(tb);
        const pts = [];
        for (let k = 0; k < 8; k++) pts.push({ x: cx + 40 * Math.cos((k * Math.PI) / 4), y: cy + 40 * Math.sin((k * Math.PI) / 4) });
        st.islands = [{ points: pts }];
      }
      const twin = structuredClone(st);
      twin.ships[C.id].probeUntil = 0;
      const tag = `${team} CV ${scene}`;
      const frames = scene === 'across' ? 300 : 60;
      for (let f = 0; f < frames; f++) {
        for (const s of [st, twin]) {
          pin(s.ships[0], team === 'red' ? 60 : 1540, 860, 0);
          refill(s.ships[0]);
          if (F) pin(s.ships[F.id], 1560, 40);
          if (M) pin(s.ships[M.id], mateAt.x, mateAt.y);
          refill(s.ships[C.id]);
          E.step(s, null);
        }
        assert.ok(st.tick * E.DT < C.probeUntil, `${tag}: precondition: still in the probe period`);
        for (let i = 0; i < st.ships.length; i++) {
          const a = st.ships[i];
          const b = twin.ships[i];
          assert.deepEqual([a.alive, a.x, a.y, a.heading, a.speed, a.gear], [b.alive, b.x, b.y, b.heading, b.speed, b.gear], `${tag}: tick ${st.tick} ship ${i} differs from the run without a probe period`);
        }
      }
      if (scene === 'across') assert.ok(team === 'red' ? C.x < LIMIT.red : C.x > LIMIT.green, `${tag}: precondition: the CV course should take it more than 30 past the line (x ${C.x.toFixed(1)})`);
    }
  }
});

// C plan v3.8 (C1.4b): before the cruise turn the heading is normalised; a heading written outside [-pi, pi)
// gives exactly the same decisions as its wrapped value. Scenes of the v3.4 turn-direction test (40 inside, full
// speed, turn toward patrolDir would sweep through the line direction) plus green -7 / 7 rad (wrapped -41 / 41
// deg) with patrolDir +1 / -1. Raw headings: wrapped +- 2 pi and + 4 pi (and -7 / 7 as given). Twin runs (raw vs
// wrapped): aiInput before the first step is identical; for 30 frames the wrapped heading agrees within 1e-9,
// position within 1e-6, gear and the cached decision exactly.
test('C1.4 (v3.8) heading normalisation: a heading written outside [-pi, pi) (e.g. -7, 7, h +- 2 pi, h + 4 pi) gives the same aiInput, rudder, gear and motion as the wrapped heading in the cruise turn (DD, BB; both teams)', () => {
  const cases = [
    ['red', 143, -1], ['red', -143, 1], ['green', 37, -1], ['green', -37, 1],
  ];
  for (const cls of ['DD', 'BB']) {
    const list = [];
    for (const [team, hDeg, dir] of cases) {
      const w = wrapA(hDeg * DEGR);
      for (const raw of [w + 2 * Math.PI, w - 2 * Math.PI, w + 4 * Math.PI]) list.push([team, raw, dir]);
    }
    list.push(['green', -7, 1], ['green', 7, -1]);
    for (const [team, raw, dir] of list) {
      const { st, R, F } = lone(cls, team);
      needProbe(R);
      R.x = team === 'red' ? LINE.red + 40 : LINE.green - 40;
      R.y = 450;
      R.gear = 3;
      R.speed = E.SHIP_SPECS[cls].maxSpeed;
      R.patrolDir = dir;
      R.heading = wrapA(raw);
      const twin = structuredClone(st);
      R.heading = raw;
      const tag = `${team} ${cls} heading ${raw.toFixed(4)} (wrapped ${wrapA(raw).toFixed(4)}), patrolDir ${dir}`;
      assert.deepEqual(E.aiInput(st, R.id, st.difficulty), E.aiInput(twin, R.id, twin.difficulty), `${tag}: aiInput differs`);
      let turned = 0;
      for (let f = 0; f < 30; f++) {
        for (const s of [st, twin]) {
          pin(s.ships[0], team === 'red' ? 60 : 1540, 860, 0);
          refill(s.ships[0]);
          if (F) pin(s.ships[F.id], 1560, 40);
          refill(s.ships[R.id]);
          E.step(s, null);
        }
        const a = R;
        const b = twin.ships[R.id];
        assert.ok(Math.abs(wrapA(a.heading - b.heading)) < 1e-9, `${tag}: tick ${st.tick}: heading ${a.heading} vs ${b.heading}`);
        assert.ok(Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6, `${tag}: tick ${st.tick}: position differs`);
        assert.equal(a.gear, b.gear, `${tag}: tick ${st.tick}: gear ${a.gear} vs ${b.gear}`);
        assert.deepEqual(a.decision, b.decision, `${tag}: tick ${st.tick}: cached decision differs`);
        if (a.decision && a.decision.rudder !== 0) turned++;
      }
      assert.ok(turned > 0, `${tag}: precondition: the ship never turned (no cruise turn exercised)`);
    }
  }
});
