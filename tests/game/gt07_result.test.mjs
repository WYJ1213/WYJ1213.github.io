// GT7 (G2) win/loss/draw: plan D6, 2.2 step/endMatch. ASCII-only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { E, inp, ship, greens, reds, eventsOf } from './helpers/scenario.mjs';

const sink = (s) => {
  s.alive = false;
  s.hp = 0;
};
const endEvents = (st) => eventsOf(st, 'end');

function checkEnd(st, winner, reason) {
  assert.deepEqual({ winner: st.result?.winner, reason: st.result?.reason }, { winner, reason });
  const ev = endEvents(st);
  assert.equal(ev.length, 1, 'exactly one end event in the frame that ends the match');
  assert.equal(ev[0].winner, winner);
  assert.equal(ev[0].reason, reason);
}

test('GT7 elimination: all red sunk -> green wins; all green sunk -> red wins; both sides sunk in the same frame -> draw', () => {
  for (const playerClass of ['DD', null]) {
    let st = E.createMatch({ seed: 21, playerClass, difficulty: 'officer' });
    E.step(st, null);
    reds(st).forEach(sink);
    E.step(st, null);
    checkEnd(st, 'green', 'elimination');

    st = E.createMatch({ seed: 22, playerClass, difficulty: 'officer' });
    E.step(st, null);
    greens(st).forEach(sink);
    E.step(st, null);
    checkEnd(st, 'red', 'elimination');

    st = E.createMatch({ seed: 23, playerClass, difficulty: 'officer' });
    E.step(st, null);
    st.ships.forEach(sink);
    E.step(st, null);
    checkEnd(st, 'draw', 'elimination');
  }
});

// Put the match one frame before the end of time, set hp, then step once.
function timeoutWith(seed, setHp) {
  const st = E.createMatch({ seed, playerClass: 'CA', difficulty: 'officer' });
  const last = Math.round(E.MATCH_SECONDS / E.DT) - 1;
  st.tick = last;
  st.timeLeft = E.MATCH_SECONDS - last * E.DT;
  setHp(st);
  E.step(st, null);
  return st;
}
const maxSum = (ships) => ships.reduce((a, s) => a + E.SHIP_SPECS[s.cls].maxHp, 0);

test('GT7 timeout: higher remaining hp ratio wins; equal ratio (or |diff| < 1e-9) is a draw; 1e-9 threshold both sides', () => {
  let st = timeoutWith(31, (s) => {
    reds(s)[0].hp = E.SHIP_SPECS[reds(s)[0].cls].maxHp / 2;
  });
  checkEnd(st, 'green', 'timeout');

  st = timeoutWith(32, (s) => {
    greens(s)[1].hp = E.SHIP_SPECS[greens(s)[1].cls].maxHp - 1;
  });
  checkEnd(st, 'red', 'timeout');

  st = timeoutWith(33, (s) => {
    sink(greens(s)[2]);
  });
  checkEnd(st, 'red', 'timeout');

  st = timeoutWith(34, () => {});
  checkEnd(st, 'draw', 'timeout');

  // Same ratio built from different hp sums: green and red each lose half of their total max hp.
  st = timeoutWith(35, (s) => {
    for (const team of [greens(s), reds(s)]) {
      const half = maxSum(team) / 2;
      let left = half;
      for (const sh of team) {
        const take = Math.min(left, E.SHIP_SPECS[sh.cls].maxHp - 1);
        sh.hp = E.SHIP_SPECS[sh.cls].maxHp - take;
        left -= take;
      }
      assert.ok(Math.abs(left) < 1e-12, 'scenario setup');
    }
  });
  checkEnd(st, 'draw', 'timeout');

  // Difference 0.25e-9 of the ratio -> draw; 4e-9 -> the higher side wins.
  st = timeoutWith(36, (s) => {
    const g = greens(s);
    g[0].hp = E.SHIP_SPECS[g[0].cls].maxHp - 0.25e-9 * maxSum(g);
  });
  checkEnd(st, 'draw', 'timeout');
  st = timeoutWith(37, (s) => {
    const g = greens(s);
    g[0].hp = E.SHIP_SPECS[g[0].cls].maxHp - 4e-9 * maxSum(g);
  });
  checkEnd(st, 'red', 'timeout');
});

test('GT7 player sunk: match continues, player input is ignored, and a green team win is still a green win', () => {
  const st = E.createMatch({ seed: 41, playerClass: 'BB', difficulty: 'recruit' });
  E.step(st, null);
  const p = ship(st, 0);
  sink(p);
  const g0 = p.gear;
  const fired0 = st.stats.shotsFired;
  for (let i = 0; i < 120; i++) {
    E.step(st, inp({ gear: 1, rudder: 1, fireAt: { x: 800, y: 450 }, fireForward: true, special: true }));
    assert.equal(st.result, null, 'match ended although green still has ships');
  }
  assert.equal(st.tick, 121);
  assert.equal(p.gear, g0, 'sunk player gear changed');
  assert.equal(st.stats.shotsFired, fired0, 'sunk player fired');
  assert.ok(greens(st).some((s) => s.alive), 'precondition: some green alive');
  reds(st).forEach(sink);
  E.step(st, null);
  checkEnd(st, 'green', 'elimination');
});

function twinAfterEnd(seed, end) {
  const a = E.createMatch({ seed, playerClass: 'DD', difficulty: 'veteran' });
  const b = E.createMatch({ seed, playerClass: 'DD', difficulty: 'veteran' });
  for (const s of [a, b]) {
    for (let i = 0; i < 30; i++) E.step(s, null);
    end(s);
  }
  return [a, b];
}

test('GT7 after result is set, step changes nothing (compared with an identical twin), also with player input', () => {
  const ends = [
    (s) => {
      reds(s).forEach(sink);
      E.step(s, null);
    },
    (s) => E.endMatch(s, 'red', 'forced'),
  ];
  for (const end of ends) {
    const [a, b] = twinAfterEnd(51, end);
    assert.notEqual(a.result, null);
    for (let i = 0; i < 50; i++) E.step(a, i % 2 ? null : inp({ gear: 1, rudder: -1, fireAt: { x: 1, y: 1 }, fireForward: true, special: true }));
    assert.deepStrictEqual(a, b, 'state changed after the result was set');
  }
});

test('GT7 endMatch: sets result and one end event; a second call (other winner) does nothing', () => {
  for (const w of ['green', 'red', 'draw']) {
    const st = E.createMatch({ seed: 61, playerClass: 'CA', difficulty: 'officer' });
    for (let i = 0; i < 10; i++) E.step(st, null);
    E.endMatch(st, w, 'forced');
    checkEnd(st, w, 'forced');
    const other = w === 'green' ? 'red' : 'green';
    E.endMatch(st, other, 'forced');
    E.endMatch(st, other, 'elimination');
    checkEnd(st, w, 'forced');
  }
});

test('GT7 natural matches (watch, 4 seeds): end within 14400 frames, exactly one end event, result consistent with the final state', () => {
  for (const [seed, diff] of [[1, 'officer'], [2, 'recruit'], [3, 'veteran'], [4, 'officer']]) {
    const st = E.createMatch({ seed, playerClass: null, difficulty: diff });
    let ends = 0;
    let f = 0;
    while (!st.result && f < 14400) {
      E.step(st, null);
      f++;
      ends += endEvents(st).length;
    }
    assert.notEqual(st.result, null, `seed ${seed}: no result after ${f} frames`);
    assert.equal(ends, 1, `seed ${seed}: ${ends} end events`);
    const ev = endEvents(st)[0];
    assert.deepEqual({ winner: ev.winner, reason: ev.reason }, { winner: st.result.winner, reason: st.result.reason });
    const gAlive = greens(st).some((s) => s.alive);
    const rAlive = reds(st).some((s) => s.alive);
    if (st.result.reason === 'elimination') {
      if (st.result.winner === 'green') assert.ok(gAlive && !rAlive, `seed ${seed}: elimination green but alive ${gAlive}/${rAlive}`);
      if (st.result.winner === 'red') assert.ok(rAlive && !gAlive, `seed ${seed}: elimination red but alive ${gAlive}/${rAlive}`);
      if (st.result.winner === 'draw') assert.ok(!rAlive && !gAlive, `seed ${seed}: elimination draw but alive ${gAlive}/${rAlive}`);
    } else {
      assert.equal(st.result.reason, 'timeout', `seed ${seed}: reason ${st.result.reason}`);
      assert.ok(st.timeLeft <= 1e-9, `seed ${seed}: timeout with timeLeft ${st.timeLeft}`);
      const ratio = (ships) => ships.reduce((a, s) => a + (s.alive ? s.hp : 0), 0) / maxSum(ships);
      const d = ratio(greens(st)) - ratio(reds(st));
      const want = Math.abs(d) < 1e-9 ? 'draw' : d > 0 ? 'green' : 'red';
      assert.equal(st.result.winner, want, `seed ${seed}: timeout winner`);
    }
    for (let i = 0; i < 5; i++) E.step(st, null);
    assert.equal(st.tick, f, 'tick moved after the end');
  }
});
