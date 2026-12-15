// B0 (R4): AI rules from D5 checked closer to their thresholds. ASCII-only.
// - Follow distance: a teammate that is among the two nearest to the player heads for the player when it is 370
//   away (> 350) and keeps cruising toward the red spawn centre when it is 330 away (in 300-350).
// - SS launches only at a target it can see: a red SS 300 from an unseen green SS never launches; once that
//   target is revealed it does. And at the edge: when the target fades out between two AI decisions, a held
//   "launch" decision must not fire at a target whose visibility has reached 0.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { E, ship, isolate, setIslands, pin, pinPos, refill, findMatch, reds, vis, eventsOf, polarFrom, DEG } from './helpers/scenario.mjs';
import { bearing, wrapAngle, mulberry32Ref } from './helpers/geom.mjs';

const frames = (sec) => Math.round(sec / E.DT);
const deg = (r) => (r * 180) / Math.PI;
const RED_SPAWN = { x: (1360 + 1520) / 2, y: (150 + 750) / 2 };

for (const [dA, follows] of [[370, true], [330, false]]) {
  test(`B0 R4 D5 follow distance: the nearest teammate ${dA} from the player ${follows ? 'heads for the player (> 350)' : 'keeps cruising to the red spawn (<= 350)'}`, () => {
    // Green lineup fixed with teammates (no radar, no planes); the red ship is parked far away and never seen.
    const ok = (s) => reds(s).some((r) => !['CA', 'CV'].includes(r.cls));
    const { state: st } = findMatch({ playerClass: 'DD', difficulty: 'officer', teammates: ['BB', 'BB', 'DD'] }, ok, 1, 20000);
    const red = reds(st).find((r) => !['CA', 'CV'].includes(r.cls));
    isolate(st, [0, 1, 2, 3, red.id]);
    setIslands(st, []);
    const p = ship(st, 0);
    const P = { x: 200, y: 450 };
    const T = [polarFrom(P, -80 * DEG, dA), { x: 700, y: 750 }, { x: 900, y: 150 }];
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
    const offP = Math.abs(deg(wrapAngle(ts[0].heading - bearing(T[0], P))));
    const offS = Math.abs(deg(wrapAngle(ts[0].heading - bearing(T[0], RED_SPAWN))));
    assert.ok(Math.abs(deg(wrapAngle(bearing(T[0], P) - bearing(T[0], RED_SPAWN)))) > 60, 'precondition: the two headings differ');
    if (follows) assert.ok(offP < 20, `teammate ${dA} from the player: heading ${offP.toFixed(1)} deg off the player`);
    else assert.ok(offS < 20 && offP > 45, `teammate ${dA} from the player should cruise to the red spawn: off spawn ${offS.toFixed(1)}, off player ${offP.toFixed(1)}`);
  });
}

test('B0 R4 D5 SS launches only at a seen target: 300 from an unseen green SS it never launches in 10 s; once the target is revealed it launches', () => {
  // Green lineup fixed: ship 1 is an SS (detectRange 0: unseen unless within CLOSE_RANGE or after launching).
  const { state: st } = findMatch({ playerClass: 'BB', difficulty: 'officer', teammates: ['SS', 'DD', 'CA'] }, (s) => reds(s).some((r) => r.cls === 'SS'), 1, 20000);
  const T = ship(st, 1);
  assert.equal(T.cls, 'SS', 'precondition: ship 1 is the SS given in teammates');
  const R = reds(st).find((r) => r.cls === 'SS');
  isolate(st, [0, 1, R.id]);
  setIslands(st, []);
  const p = ship(st, 0);
  const RP = { x: 1150, y: 600 };
  const TP = polarFrom(RP, 197.3 * DEG, 300);
  let before = 0;
  let after = 0;
  for (let f = 0; f < frames(20); f++) {
    const reveal = f >= frames(10);
    pin(p, 100, 100, 0);
    refill(p);
    pin(T, TP.x, TP.y);
    refill(T);
    if (reveal) T.revealedUntil = 1e9;
    pin(R, RP.x, RP.y);
    refill(R);
    const seen = vis(st, 'red', T.id);
    const c0 = R.specialCd;
    E.step(st, null);
    const launched = R.specialCd > c0 + 1e-9;
    if (!reveal) {
      assert.equal(seen, 0, `frame ${f}: precondition: the target must be unseen by red before it is revealed`);
      assert.equal(vis(st, 'red', 0), 0, `frame ${f}: precondition: the player must stay unseen`);
      if (launched) before++;
    } else if (launched) after++;
  }
  assert.equal(before, 0, `the SS launched ${before} times at a target it could not see`);
  assert.ok(after >= 1, 'control: the SS never launched at the revealed target 300 away');
});

// Edge case: the target is the player DD (no input, never fires) 390 from the red SS: inside torpedo range 400,
// beyond the DD's detectRange 380, so red sees it only when the test reveals it. Each cycle reveals it for one
// frame and lets it fade out (FADE_SECONDS). The red SS's cooldown is set so that it ends at a random frame
// between 10 frames before and 16 frames after the fade reaches 0 (seeded); the cycle length (181 frames) is not
// a multiple of the 15-frame decision interval, so the decision phase moves through every offset. Some held
// decisions taken while the target was still faintly visible thus come due just after it became invisible.
// Every launch must happen while the target's visibility to red is > 0 (read after the step; the launch does
// not change the target's visibility).
test('B0 R4 D5 SS never launches at a target whose visibility has dropped to 0, even inside a held decision (300 cycles, seeded)', () => {
  const { state: st } = findMatch({ playerClass: 'DD', difficulty: 'officer' }, (s) => reds(s).some((r) => r.cls === 'SS'), 1, 20000);
  const R = reds(st).find((r) => r.cls === 'SS');
  isolate(st, [0, R.id]);
  setIslands(st, []);
  const p = ship(st, 0);
  const P = { x: 500, y: 450 };
  const RP = polarFrom(P, 17.3 * DEG, 390);
  assert.ok(390 > E.SHIP_SPECS.DD.detectRange && 390 > E.CLOSE_RANGE);
  const fade = Math.round(E.FADE_SECONDS / E.DT);
  const rng = mulberry32Ref(20261215);
  let launches = 0;
  let late = 0;
  const cycles = 300;
  for (let c = 0; c < cycles && !st.result; c++) {
    for (let k = 0; k < fade + 31 && !st.result; k++) {
      pin(p, P.x, P.y, 0);
      refill(p);
      pin(R, RP.x, RP.y);
      refill(R);
      if (k === 0) {
        p.revealedUntil = (st.tick + 1.5) * E.DT; // revealed on the next frame only, then it fades
        R.specialCd = (fade - 10 + Math.floor(rng.next() * 27)) * E.DT;
      }
      const c0 = R.specialCd;
      E.step(st, null);
      assert.equal(eventsOf(st, 'fire').length, 0, 'precondition: nobody fires');
      if (R.specialCd > c0 + 1e-9) {
        launches++;
        const v = vis(st, 'red', 0);
        assert.ok(v > 0, `cycle ${c} frame ${k}: the SS launched while its target's visibility was ${v}`);
        if (v < 0.1) late++;
      }
    }
  }
  assert.ok(launches >= 20, `only ${launches} launches in ${cycles} cycles`);
  assert.ok(late >= 5, `only ${late} launches near the end of the fade (${launches} launches): the edge was not exercised`);
});
