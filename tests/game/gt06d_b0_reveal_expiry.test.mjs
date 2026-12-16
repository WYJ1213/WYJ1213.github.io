// B0 regression test R3 (plan B, section 1.1): a firing reveal and a radar pulse last exactly
// FIRE_REVEAL_SECONDS (3 s = 180 frames) / the radar duration (C plan v3.1 C1.7: 9 s = 540 frames; was 3 s)
// from the frame F they take effect, for every start frame.
// F = state.tick after the step that fires (or pulses). Expected, with every other source of visibility
// excluded: visibility 1 after the steps that end on ticks F .. F+179; on tick F+180 the reveal is no longer
// refreshed and visibility is 1 - DT/FADE_SECONDS (tolerance 1e-9); on tick F+181 it is 1 - 2*DT/FADE_SECONDS
// (normal fading, D4). Start frames are scanned one by one: the scenario state is copied, its tick (and
// timeLeft) set to F - 1, and then stepped frame by frame. All F with F + 181 <= 14400 are checked in full
// (this includes the start frames where a direct floating point comparison is off by one frame); later F
// only up to the end of the match. ASCII-only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { E, ship, isolate, setIslands, pin, refill, findMatch, reds, greens, vis } from './helpers/scenario.mjs';

const N = Math.round(E.FIRE_REVEAL_SECONDS / E.DT);
const RADAR_FRAMES = Math.round(9 / E.DT); // C plan v3.1 C1.7: radar pulse lasts 9 s (plan 3.2 had 3 s)
const LAST = Math.round(E.MATCH_SECONDS / E.DT);
const DECAY = E.DT / E.FADE_SECONDS;

// Steps `template` copies for every start frame F in [1, LAST]; `fire(st)` is the input of the first step,
// `seen(st)` the visibility under test, `hold(st)` pins the scenario before every step. Returns the problems.
function scan(template, frames, fire, seen, hold) {
  const problems = [];
  let fullChecks = 0;
  for (let F = 1; F <= LAST && problems.length < 10; F++) {
    const st = structuredClone(template);
    st.tick = F - 1;
    st.timeLeft = E.MATCH_SECONDS - st.tick * E.DT;
    for (let k = 0; k <= frames + 1; k++) {
      hold(st);
      E.step(st, k === 0 ? fire(st) : null);
      if (st.tick !== F + k) {
        assert.ok(st.result, `F ${F}: tick ${st.tick} without a result`);
        break;
      }
      const v = seen(st);
      const want = k < frames ? 1 : 1 - (k - frames + 1) * DECAY;
      if (!(Math.abs(v - want) <= 1e-9)) {
        problems.push(`F ${F}: visibility ${v} on tick F+${k}, expected ${want}`);
        break;
      }
      if (k === frames + 1) fullChecks++;
      if (st.result) break;
    }
  }
  return { problems, fullChecks };
}

test('B0 R3 a firing reveal lasts exactly FIRE_REVEAL_SECONDS (180 frames) for every start frame F, then fades by DT/FADE_SECONDS per frame', () => {
  // Player DD at (200, 200) fires once at an empty point; the only other ship, a red BB, sits at (1450, 800),
  // far beyond the DD's detectRange and CLOSE_RANGE and far beyond its own gun range, with no islands.
  const { state: st } = findMatch({ playerClass: 'DD', difficulty: 'officer' }, (s) => reds(s).some((r) => r.cls === 'BB'));
  const R = reds(st).find((r) => r.cls === 'BB');
  isolate(st, [0, R.id]);
  setIslands(st, []);
  const P = { x: 200, y: 200 };
  const RP = { x: 1450, y: 800 };
  assert.ok(Math.hypot(P.x - RP.x, P.y - RP.y) > Math.max(E.SHIP_SPECS.DD.detectRange, E.CLOSE_RANGE, E.SHIP_SPECS.BB.gun.range) + 100);
  const hold = (s) => {
    const p = ship(s, 0);
    pin(p, P.x, P.y, 0);
    refill(p);
    const r = ship(s, R.id);
    pin(r, RP.x, RP.y);
    refill(r);
  };
  hold(st);
  const fire = () => ({ gear: 0, rudder: 0, fireAt: { x: P.x, y: P.y - 150 }, fireForward: false, special: false });
  const { problems, fullChecks } = scan(st, N, fire, (s) => vis(s, 'red', 0), hold);
  assert.deepEqual(problems, []);
  assert.equal(fullChecks, LAST - N - 1, 'every start frame with F + 181 <= 14400 must be checked in full');
});

test('B0 R3 (C1.7) a radar pulse lasts exactly 9 s (540 frames) for every start frame F, then the target fades by DT/FADE_SECONDS per frame', () => {
  // Player CA at (300, 450) pulses once; a red SS (detectRange 0: seen only within CLOSE_RANGE, by radar or
  // after it launches) sits 450 away, inside the radar range (750 since C1.7) and beyond its torpedo range 400.
  // The SS never launches (asserted), so the pulse is the only way to see it.
  const { state: st } = findMatch({ playerClass: 'CA', difficulty: 'officer' }, (s) => reds(s).some((r) => r.cls === 'SS'));
  const S = reds(st).find((r) => r.cls === 'SS');
  isolate(st, [0, S.id]);
  setIslands(st, []);
  const P = { x: 300, y: 450 };
  const SP = { x: 300 + 450 * Math.cos(0.3), y: 450 + 450 * Math.sin(0.3) };
  const hold = (s) => {
    const p = ship(s, 0);
    pin(p, P.x, P.y, 0);
    refill(p);
    const r = ship(s, S.id);
    pin(r, SP.x, SP.y);
    refill(r);
    assert.equal(s.torpedoes.length, 0, 'precondition: the SS never launches');
  };
  hold(st);
  const fire = () => ({ gear: 0, rudder: 0, fireAt: null, fireForward: false, special: true });
  const { problems, fullChecks } = scan(st, RADAR_FRAMES, fire, (s) => vis(s, 'green', S.id), hold);
  assert.deepEqual(problems, []);
  assert.equal(fullChecks, LAST - RADAR_FRAMES - 1, `every start frame with F + ${RADAR_FRAMES + 1} <= 14400 must be checked in full`);
});

test('B0 R3 control: without the shot or the pulse the scenario ships stay unseen (no other visibility source)', () => {
  for (const [playerClass, cls, team, P, Q] of [['DD', 'BB', 'red', { x: 200, y: 200 }, { x: 1450, y: 800 }], ['CA', 'SS', 'green', { x: 300, y: 450 }, { x: 300 + 450 * Math.cos(0.3), y: 450 + 450 * Math.sin(0.3) }]]) {
    const { state: st } = findMatch({ playerClass, difficulty: 'officer' }, (s) => reds(s).some((r) => r.cls === cls));
    const R = reds(st).find((r) => r.cls === cls);
    isolate(st, [0, R.id]);
    setIslands(st, []);
    const watched = team === 'red' ? 0 : R.id;
    for (let f = 0; f < 600; f++) {
      pin(ship(st, 0), P.x, P.y, 0);
      pin(R, Q.x, Q.y);
      E.step(st, null);
      assert.equal(vis(st, team, watched), 0, `${playerClass}/${cls} frame ${f}: seen without a shot or pulse`);
    }
    assert.ok(greens(st).length >= 1);
  }
});
