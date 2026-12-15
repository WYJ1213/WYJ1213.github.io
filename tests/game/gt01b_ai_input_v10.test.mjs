// GT1 supplement (plan v10, A segment): aiInput(state, id, d) returns the input the next step really uses
// for that ship (plan 2.2, v10), and rejects a bad shipId or difficulty with RangeError. ASCII-only.
//
// How "the input step really uses" is observed (only documented Ship fields are read):
// - gear: after the step, ship.gear = clamp(gear before + sign(input.gear), 0, 3) (PlayerInput.gear is a change);
// - rudder: heading change / (turnRate * DT) is the rudder (-1, 0, 1); checked only for ships that are clear of
//   islands, other ships and the world edge before and after the step (a collision could move the ship);
// - fire: ship.reload jumps up only when the ship fires. A jump without fireAt/fireForward in the input is a
//   mismatch; fireAt/fireForward with reload already 0 before the step and no jump is a mismatch;
// - special: ship.specialCd jumps up only when the skill is used. A jump without input.special is a mismatch;
//   for DD (torpedo) and CA (radar), which need no target, special with specialCd already 0 and no jump is a mismatch.
// The difficulty passed is the one step uses for that ship (plan 3.3): AI teammates and all green ships in a
// watch match use officer, red ships use the match difficulty.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { E, inp, ship } from './helpers/scenario.mjs';
import { mulberry32Ref, wrapAngle, distToBoundary, pointInPolygon } from './helpers/geom.mjs';

const DIFFS = ['recruit', 'officer', 'veteran'];
const usedDifficulty = (st, s) => (s.team === 'green' ? 'officer' : st.difficulty);

function nearContact(st, s) {
  const r = E.SHIP_SPECS[s.cls].radius;
  const m = r + 3;
  if (s.x < m || s.y < m || s.x > E.WORLD_W - m || s.y > E.WORLD_H - m) return true;
  for (const isl of st.islands) if (pointInPolygon(s, isl.points) || distToBoundary(s, isl.points) < m) return true;
  for (const o of st.ships) if (o !== s && o.alive && Math.hypot(o.x - s.x, o.y - s.y) < r + E.SHIP_SPECS[o.cls].radius + 3) return true;
  return false;
}

const sameInput = (a, b) =>
  Math.sign(a.gear) === Math.sign(b.gear) &&
  Math.sign(a.rudder) === Math.sign(b.rudder) &&
  !!a.fireForward === !!b.fireForward &&
  !!a.special === !!b.special &&
  (a.fireAt === null) === (b.fireAt === null) &&
  (a.fireAt === null || (a.fireAt.x === b.fireAt.x && a.fireAt.y === b.fireAt.y));

// Random player input (seeded) so that matches with a player differ from pure AI matches.
function playerInput(r, f) {
  return inp({
    rudder: [-1, 0, 1][Math.floor(r.next() * 3)],
    gear: f % 120 === 0 ? (r.next() < 0.6 ? 1 : -1) : 0,
    fireForward: r.next() < 0.05,
    special: r.next() < 0.01,
  });
}

const CASES = [
  { seed: 3, playerClass: null, difficulty: 'officer' },
  { seed: 21, playerClass: null, difficulty: 'veteran' },
  { seed: 5, playerClass: 'DD', difficulty: 'veteran' },
  { seed: 8, playerClass: 'CA', difficulty: 'recruit' },
  { seed: 13, playerClass: 'BB', difficulty: 'officer' },
];

test('GT1 (v10) aiInput(state, id, d) equals the input the next step uses for that ship: every AI ship, every frame (including frames across decision boundaries)', () => {
  const bad = [];
  let changes = 0;
  let fires = 0;
  let skills = 0;
  let turnsChecked = 0;
  for (const opts of CASES) {
    const st = E.createMatch(opts);
    const r = mulberry32Ref(opts.seed * 977 + 1);
    const prevI = new Map();
    for (let f = 0; f < 3000 && !st.result && bad.length < 20; f++) {
      const pre = new Map();
      for (const s of st.ships) {
        if (!s.alive || s.isPlayer) continue;
        const I = E.aiInput(st, s.id, usedDifficulty(st, s));
        pre.set(s.id, { I, gear: s.gear, heading: s.heading, reload: s.reload, cd: s.specialCd, near: nearContact(st, s) });
      }
      E.step(st, opts.playerClass ? playerInput(r, f) : null);
      for (const [id, b] of pre) {
        const s = ship(st, id);
        if (!s.alive) continue;
        const where = `${JSON.stringify(opts)} tick ${st.tick - 1} ship ${id} (${s.cls}, ${s.team}) input ${JSON.stringify(b.I)}`;
        const p = prevI.get(id);
        if (p && !sameInput(p, b.I)) changes++;
        prevI.set(id, b.I);
        const g = Math.max(0, Math.min(3, b.gear + Math.sign(b.I.gear || 0)));
        if (s.gear !== g) bad.push(`${where}: gear ${b.gear} -> ${s.gear}, input says ${g}`);
        if (!b.near && !nearContact(st, s)) {
          const k = wrapAngle(s.heading - b.heading) / (E.SHIP_SPECS[s.cls].turnRate * E.DT);
          const rd = Math.round(k);
          turnsChecked++;
          if (Math.abs(k - rd) > 0.05 || rd !== Math.sign(b.I.rudder || 0)) bad.push(`${where}: turned ${k.toFixed(3)} x turnRate*DT, input rudder ${b.I.rudder}`);
        }
        const wantsFire = !!b.I.fireAt || !!b.I.fireForward;
        const fired = s.reload > b.reload + 1e-9;
        if (fired && !wantsFire) bad.push(`${where}: fired (reload ${b.reload} -> ${s.reload}) without fireAt/fireForward in the input`);
        if (!fired && wantsFire && E.SHIP_SPECS[s.cls].gun && b.reload <= 1e-9) bad.push(`${where}: gun ready and the input fires, but the ship did not fire`);
        if (fired && wantsFire) fires++;
        const used = s.specialCd > b.cd + 1e-9;
        if (used && !b.I.special) bad.push(`${where}: used its skill (specialCd ${b.cd} -> ${s.specialCd}) without special in the input`);
        if (!used && b.I.special && b.cd <= 1e-9 && ['torpedo', 'radar'].includes(E.SHIP_SPECS[s.cls].special)) bad.push(`${where}: skill ready and the input uses it, but it was not used`);
        if (used && b.I.special) skills++;
      }
    }
  }
  assert.deepEqual(bad.slice(0, 20), []);
  // Not vacuous: the inputs change often (decision boundaries), and fire, skill and turning checks really ran.
  assert.ok(changes >= 100, `only ${changes} input changes observed`);
  assert.ok(fires >= 50, `only ${fires} AI volleys matched`);
  assert.ok(skills >= 5, `only ${skills} AI skill uses matched`);
  assert.ok(turnsChecked >= 10000, `only ${turnsChecked} heading checks`);
});

test('GT1 (v10) aiInput rejects a shipId that is not an integer 0-7, or a bad difficulty, with RangeError; valid calls do not throw and nothing changes the state', () => {
  const a = E.createMatch({ seed: 4, playerClass: null, difficulty: 'officer' });
  const b = E.createMatch({ seed: 4, playerClass: null, difficulty: 'officer' });
  for (let i = 0; i < 30; i++) {
    E.step(a, null);
    E.step(b, null);
  }
  for (const id of [8, -1, 1.5, '3', NaN, Infinity, null, undefined, 7.000001]) {
    assert.throws(() => E.aiInput(a, id, 'officer'), RangeError, `shipId ${String(id)} (${typeof id}) must throw RangeError`);
  }
  for (const d of ['easy', 'Officer', '', null, undefined, 1, 'ladder']) {
    assert.throws(() => E.aiInput(a, 4, d), RangeError, `difficulty ${String(d)} must throw RangeError`);
  }
  for (let id = 0; id < 8; id++) for (const d of DIFFS) assert.doesNotThrow(() => E.aiInput(a, id, d), `aiInput(state, ${id}, ${d})`);
  assert.deepStrictEqual(a, b, 'aiInput calls (throwing or not) changed the state');
});
