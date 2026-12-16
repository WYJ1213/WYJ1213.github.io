// GT6 supplement (plan v10, A segment): AI rules from D5 that earlier tests checked only loosely.
// Keep distance by an approach/retreat scan, DD AI torpedoes, and a sunk enemy is no longer a target. ASCII-only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { E, inp, ship, isolate, setIslands, pin, pinPos, refill, findMatch, reds, greens, worstFrameDamage, polarFrom, DEG } from './helpers/scenario.mjs';
import { bearing } from './helpers/geom.mjs';

const frames = (sec) => Math.round(sec / E.DT);
const KEEP = { DD: 0.5, CA: 0.7, BB: 0.85 };
const TORP_RANGE = 450; // plan 3.2

// ---------------- keep distance (D5) ----------------
// The AI ship R is held at distance r from the target (the player, pinned and revealed) with pinPos, so it
// keeps steering and changing gear but cannot move; it starts beam-on (heading 90 deg off the target) at half
// speed. After 7 s its approach rate v_a = speed * cos(heading - bearing(R -> target)) / maxSpeed, averaged
// over the last 0.5 s, says what it wants: > 0.2 approach, < -0.2 open the range, otherwise hold (circle).
// r is scanned from 0.6 to 1.4 x keep in steps of 1% of gun range. The keep distance estimate is the middle
// between the largest r where R opens the range and the smallest r where it approaches (a symmetric hold band
// of any width gives the keep distance itself). Tolerance 2% of gun range + half a step; on the tester stub
// the estimate is exact for hold bands of +-15, +-30 and +-45. Assumption (plan gives no tolerance or hold
// band): the hold band is symmetric around the keep distance.
// C plan v3.4 (list of existing tests to change, v3.4 addition): since C1.3 the AI stops after firing (rudder 0, gear toward
// index 1), so the approach rate is averaged only over frames NOT under the hold override: the last W such frames
// up to 7 s. As in gt06b, a frame is under the override when now < holdUntil as it was before that step (the
// firing frame writes holdUntil but its movement was decided before the shot) and the step did not end the hold
// early. Without holds (no Ship.holdUntil) this is the old window, the last 0.5 s. Other assertions unchanged.
function wants(cls, r, difficulty) {
  const { state: st } = findMatch({ playerClass: 'BB', difficulty }, (s) => reds(s).some((x) => x.cls === cls));
  const R = reds(st).find((x) => x.cls === cls);
  isolate(st, [0, R.id]);
  setIslands(st, []);
  const p = ship(st, 0);
  const PP = { x: 450, y: 450 };
  const RP = polarFrom(PP, 3.7 * DEG, r);
  const b = bearing(RP, PP);
  R.x = RP.x;
  R.y = RP.y;
  R.heading = b + Math.PI / 2;
  R.gear = 2;
  R.speed = 0.5 * E.SHIP_SPECS[cls].maxSpeed;
  R.probeUntil = 0; // proposal: keep distance is measured without the C1.4 probe line
  const N = frames(7);
  const W = frames(0.5);
  const free = []; // approach rate on frames not under the hold override
  for (let f = 0; f < N; f++) {
    pin(p, PP.x, PP.y, 0);
    refill(p);
    p.revealedUntil = 1e9;
    pinPos(R, RP.x, RP.y);
    refill(R);
    const h0 = R.holdUntil;
    E.step(st, null);
    const now = st.tick * E.DT;
    const early = typeof h0 === 'number' && R.holdUntil < h0 - 1e-12;
    const inHold = typeof h0 === 'number' && now < h0 - 1e-9 && !early;
    if (!inHold) free.push((R.speed * Math.cos(R.heading - b)) / E.SHIP_SPECS[cls].maxSpeed);
  }
  assert.ok(free.length >= W, `${cls} at ${r.toFixed(1)}: only ${free.length} of ${N} frames outside holds (need ${W})`);
  const acc = free.slice(-W).reduce((a, x) => a + x, 0) / W;
  return acc > 0.2 ? 1 : acc < -0.2 ? -1 : 0;
}

for (const cls of ['DD', 'CA', 'BB']) {
  test(`GT6 (v10) D5 ${cls} keep distance = ${KEEP[cls]} x gun range: middle of the hold band from an approach/retreat scan (tolerance 2% of range)`, () => {
    const range = E.SHIP_SPECS[cls].gun.range;
    const keep = KEEP[cls] * range;
    const step = 0.01 * range;
    const rows = [];
    for (let r = 0.6 * keep; r <= 1.4 * keep + 1e-9; r += step) rows.push([r, wants(cls, r, 'officer')]);
    const pattern = rows.map(([, w]) => (w > 0 ? '+' : w < 0 ? '-' : '0')).join('');
    const opens = rows.filter(([, w]) => w < 0).map(([r]) => r);
    const closes = rows.filter(([, w]) => w > 0).map(([r]) => r);
    assert.ok(opens.length && closes.length, `${cls}: scan ${pattern} (- opens, 0 holds, + approaches) has no open or no approach side`);
    const lastOpen = Math.max(...opens);
    const firstClose = Math.min(...closes);
    assert.ok(lastOpen < firstClose, `${cls}: opens the range at ${lastOpen.toFixed(1)} but approaches at ${firstClose.toFixed(1)} (scan ${pattern})`);
    const est = (lastOpen + firstClose) / 2;
    assert.ok(Math.abs(est - keep) <= 0.02 * range + step / 2, `${cls}: keep distance estimate ${est.toFixed(1)}, plan ${keep.toFixed(1)} (scan ${pattern}, from ${rows[0][0].toFixed(1)} by ${step.toFixed(1)})`);
  });
}

// ---------------- DD AI torpedoes (3.2, D5) ----------------
// A red DD AI (each difficulty) is held bow-on to the player BB, 300 away (inside torpedo range 450 and gun
// range), with the player revealed the whole time. Within 10 s (cooldown 8 s, reaction <= 0.8 s) it launches
// at least once; a launch is read from specialCd jumping up and 3 new torpedoes.
for (const difficulty of ['recruit', 'officer', 'veteran']) {
  test(`GT6 (v10) D5 AI DD (${difficulty}) launches torpedoes at a seen enemy straight ahead inside torpedo range`, () => {
    assert.ok(300 < TORP_RANGE);
    const { state: st } = findMatch({ playerClass: 'BB', difficulty }, (s) => reds(s).some((r) => r.cls === 'DD'));
    const R = reds(st).find((r) => r.cls === 'DD');
    isolate(st, [0, R.id]);
    setIslands(st, []);
    assert.ok(worstFrameDamage('DD') < E.SHIP_SPECS.BB.maxHp, 'precondition: the DD cannot sink the refilled player in one frame');
    const p = ship(st, 0);
    const PP = { x: 500, y: 430 };
    const RP = polarFrom(PP, 11.3 * DEG, 300);
    R.specialCd = 0;
    let launches = 0;
    for (let f = 0; f < frames(10); f++) {
      pin(p, PP.x, PP.y, 0);
      refill(p);
      p.revealedUntil = 1e9;
      pin(R, RP.x, RP.y, bearing(RP, PP));
      refill(R);
      const c0 = R.specialCd;
      const t0 = st.torpedoes.length;
      E.step(st, null);
      assert.equal(st.result, null);
      if (R.specialCd > c0 + 1e-9) {
        launches++;
        assert.ok(st.torpedoes.length >= t0 + 3, `frame ${f}: launch without 3 new torpedoes`);
      }
    }
    assert.ok(launches >= 1, 'the AI DD never launched torpedoes at a seen enemy 300 ahead');
  });
}

// ---------------- a sunk enemy is not a target (D4, D5) ----------------
// Red gun ship G (AI) and green teammate T 250 apart, T revealed; the player sits far away unseen. After 3 s
// (G has fired at T) T is sunk by writing alive = false, hp = 0. From 16 frames after the sink on (the held
// input of the last decision may still fire once), G's aiInput has no fireAt / fireForward and G never fires
// (reload never jumps), for 4 s, i.e. longer than the fade (FADE_SECONDS) of T's last visibility.
test('GT6 (v10) D5 an enemy that has sunk (still fading on the radar) is not fired at or aimed at by the AI', () => {
  const ok = (s) => {
    const G = reds(s).find((r) => E.SHIP_SPECS[r.cls].gun && E.SHIP_SPECS[r.cls].gun.range >= 300);
    const T = greens(s).find((g) => !g.isPlayer && worstFrameDamage(g.cls) < (G ? E.SHIP_SPECS[G.cls].maxHp : 0));
    return G && T ? { G, T } : null;
  };
  for (const difficulty of ['recruit', 'veteran']) {
    const { state: st } = findMatch({ playerClass: 'BB', difficulty }, (s) => ok(s) !== null);
    const { G, T } = ok(st);
    isolate(st, [0, G.id, T.id]);
    setIslands(st, []);
    const p = ship(st, 0);
    const GP = { x: 1200, y: 640 };
    const TP = polarFrom(GP, 201.7 * DEG, 250);
    let firedBefore = 0;
    let sinkAt = -1;
    for (let f = 0; f < frames(7); f++) {
      pin(p, 80, 80, 0);
      refill(p);
      pin(G, GP.x, GP.y);
      refill(G);
      if (f < frames(3)) {
        pin(T, TP.x, TP.y);
        refill(T);
        T.revealedUntil = 1e9;
      } else if (sinkAt < 0) {
        T.alive = false;
        T.hp = 0;
        sinkAt = f;
      }
      const late = sinkAt >= 0 && f - sinkAt >= 16;
      if (late) {
        const I = E.aiInput(st, G.id, difficulty);
        assert.ok(!I.fireAt && !I.fireForward, `frame ${f} (+${f - sinkAt} after the sink): aiInput still aims at ${JSON.stringify(I.fireAt)}`);
      }
      const r0 = G.reload;
      E.step(st, null);
      assert.equal(st.result, null, 'precondition: the match must go on (the player is alive)');
      assert.ok(p.alive, 'precondition: the player stays alive');
      const fired = G.reload > r0 + 1e-9;
      if (sinkAt < 0 && fired) firedBefore++;
      if (late) assert.ok(!fired, `frame ${f} (+${f - sinkAt} after the sink): G fired with no living enemy in sight`);
      if (late) assert.equal(E.visibility(st, 'red').has(p.id) ? E.visibility(st, 'red').get(p.id) : 0, 0, 'precondition: the player stays unseen');
    }
    assert.ok(firedBefore >= 1, `${difficulty}: precondition: G never fired at T while T was alive and seen`);
  }
});
